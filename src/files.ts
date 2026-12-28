import { readMidi, writeMidi } from './midi'
import { Engine } from './audio'
import type { DrumVolumes } from './drums'
import { keyboardSound, soundProgram } from './keyboardSounds'
import { emptyProject, uid } from './project'
import { audible, position, tracks, type Mixer, type Note, type Project, type Track } from './types'

const databaseName = 'justplay'
const projectsStore = 'projects'
const currentKey = 'justplay.currentProject'
let databasePromise: Promise<IDBDatabase> | undefined
let currentId: string | null = null

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(projectsStore, { keyPath: 'id' })
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('다른 JustPlay 탭을 닫은 후 다시 시도해 주세요.'))
    request.onsuccess = () => {
      const database = request.result
      if (databasePromise !== opening) {
        database.close()
        return
      }
      const reset = () => {
        if (databasePromise === opening) databasePromise = undefined
      }
      database.onclose = reset
      database.onversionchange = () => {
        database.close()
        reset()
      }
      resolve(database)
    }
  })
  databasePromise = opening
  void opening.catch(() => {
    if (databasePromise === opening) databasePromise = undefined
  })
  return opening
}

async function transact<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(projectsStore, mode)
    const request = run(transaction.objectStore(projectsStore))
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () =>
      reject(transaction.error ?? request.error ?? new Error('프로젝트를 저장할 수 없습니다.'))
  })
}

export async function saveProject(project: Project): Promise<void> {
  await transact('readwrite', (store) => store.put(project))
}

export function getProject(id: string): Promise<Project | undefined> {
  return transact('readonly', (store) => store.get(id))
}

export async function listProjects(): Promise<Project[]> {
  const projects = await transact<Project[]>('readonly', (store) => store.getAll())
  return projects.sort((a, b) => b.updated - a.updated)
}

export async function deleteProject(id: string): Promise<void> {
  await transact('readwrite', (store) => store.delete(id))
}

export function saveCurrent(id: string): void {
  currentId = id
  try {
    localStorage.setItem(currentKey, id)
  } catch {
    /* Keep the current project for this session. */
  }
}

export function getCurrent(): string | null {
  if (currentId) return currentId
  try {
    return localStorage.getItem(currentKey)
  } catch {
    return null
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function between(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

const invalidProject = () => new Error('JustPlay 프로젝트 JSON 파일을 선택해 주세요.')

function readNote(value: unknown, beats: number): Note {
  if (!object(value)) throw invalidProject()
  const { id, track, midi, start, duration, velocity, style } = value
  if (
    typeof id !== 'string' ||
    !id ||
    !tracks.includes(track as Track) ||
    !between(midi, 0, 127) ||
    !Number.isInteger(midi) ||
    !between(start, 0, beats) ||
    start === beats ||
    !between(duration, 0, 256) ||
    duration === 0 ||
    !between(velocity, 0, 1) ||
    (style !== undefined && typeof style !== 'string')
  )
    throw invalidProject()
  return {
    id,
    track: track as Track,
    midi,
    start,
    duration,
    velocity,
    ...(style === undefined ? {} : { style }),
  }
}

function readMixer(value: unknown): Mixer {
  if (!object(value)) throw invalidProject()
  const mixer = {} as Mixer
  for (const track of tracks) {
    const settings = value[track]
    if (
      !object(settings) ||
      !between(settings.volume, 0, 1) ||
      typeof settings.muted !== 'boolean' ||
      typeof settings.solo !== 'boolean'
    )
      throw invalidProject()
    mixer[track] = { volume: settings.volume, muted: settings.muted, solo: settings.solo }
  }
  return mixer
}

function readJson(data: string): Project {
  let value: unknown
  try {
    value = JSON.parse(data)
  } catch {
    throw invalidProject()
  }
  if (!object(value)) throw invalidProject()
  const { version, id, name, bpm, bars, notes, mixer, quantize, updated } = value
  if (
    (version !== undefined && version !== 1) ||
    typeof id !== 'string' ||
    !id ||
    typeof name !== 'string' ||
    !name.trim() ||
    !between(bpm, 40, 240) ||
    !between(bars, 1, 64) ||
    !Number.isInteger(bars) ||
    !between(quantize, 0, 1) ||
    !between(updated, 0, Number.MAX_SAFE_INTEGER) ||
    !Array.isArray(notes)
  )
    throw invalidProject()
  const parsedNotes = notes.map((note) => readNote(note, bars * 4))
  if (new Set(parsedNotes.map((note) => note.id)).size !== parsedNotes.length) throw invalidProject()
  return {
    id: uid(),
    name: name.trim(),
    bpm,
    bars,
    notes: parsedNotes,
    mixer: readMixer(mixer),
    quantize,
    updated: Date.now(),
  }
}

export async function readFile(file: File): Promise<Project> {
  const signature = await file.slice(0, 4).text()
  if (signature !== 'MThd' && !/\.midi?$/i.test(file.name)) return readJson(await file.text())

  const midi = readMidi(await file.arrayBuffer())
  const project = emptyProject(midi.name || file.name.replace(/\.midi?$/i, '').trim() || '가져온 프로젝트')
  for (const track of tracks) {
    project.mixer[track].volume = midi.volumes[track] ?? project.mixer[track].volume
  }
  return { ...project, bpm: midi.bpm, bars: midi.bars, notes: midi.notes }
}

function encodeWav(audio: AudioBuffer): Blob {
  const channels = audio.numberOfChannels
  const frames = audio.length
  const blockAlign = channels * 2
  const payloadBytes = frames * blockAlign
  const wav = new ArrayBuffer(44 + payloadBytes)
  const view = new DataView(wav)
  view.setUint32(0, 0x52494646) // RIFF
  view.setUint32(4, 36 + payloadBytes, true)
  view.setUint32(8, 0x57415645) // WAVE
  view.setUint32(12, 0x666d7420) // fmt (with trailing space)
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, audio.sampleRate, true)
  view.setUint32(28, audio.sampleRate * blockAlign, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, 16, true)
  view.setUint32(36, 0x64617461) // data
  view.setUint32(40, payloadBytes, true)

  for (let channel = 0; channel < channels; channel++) {
    const samples = audio.getChannelData(channel)
    let offset = 44 + channel * 2
    for (const sample of samples) {
      const clipped = Math.min(1, Math.max(-1, sample))
      view.setInt16(offset, Math.round(clipped * (clipped < 0 ? 32768 : 32767)), true)
      offset += blockAlign
    }
  }
  return new Blob([wav], { type: 'audio/wav' })
}

async function writeWav(project: Project, master: number, drumVolumes: DrumVolumes): Promise<Blob> {
  if (typeof OfflineAudioContext === 'undefined') throw new Error('이 브라우저에서는 WAV로 내보낼 수 없습니다.')
  const secondsPerBeat = 60 / project.bpm
  const loopEnd = project.bars * 4 * secondsPerBeat
  const notes = project.notes
    .filter((note) => note.velocity > 0 && audible(project.mixer, note.track))
    .map((note) => ({ ...note, time: position(note, project) * secondsPerBeat }))
    .sort((a, b) => a.time - b.time)
  let renderSeconds = loopEnd
  for (const note of notes) {
    const tail = note.track === 'piano' ? keyboardSound(soundProgram(note.style)).release * 7 : 0.46
    const end =
      note.track === 'drums'
        ? note.time + ([49, 51, 52, 53, 55, 57, 59].includes(note.midi) ? 3.65 : 1.6)
        : Math.min(loopEnd, Math.max(note.time + 0.031, note.time + note.duration * secondsPerBeat)) + tail
    renderSeconds = Math.max(renderSeconds, end)
  }
  const sampleRate = 44100
  const context = new OfflineAudioContext(2, Math.ceil(renderSeconds * sampleRate), sampleRate)
  const engine = new Engine(context, drumVolumes)
  await engine.load().catch(() => {
    /* Engine can render with synthesized voices. */
  })
  engine.setMixer(project.mixer)
  engine.setMaster(master)
  for (const { track, midi, velocity, time, duration, style } of notes) {
    engine.play(track, midi, velocity, time, Math.min(duration * secondsPerBeat, loopEnd - time), style)
  }
  return encodeWav(await context.startRendering())
}

export async function exportFile(
  project: Project,
  format: 'json' | 'mid' | 'wav',
  master = 1,
  drumVolumes: DrumVolumes = {},
): Promise<Blob> {
  if (format === 'json')
    return new Blob([JSON.stringify({ ...project, version: 1 }, null, 2)], { type: 'application/json' })
  if (format === 'mid') return writeMidi(project)
  return writeWav(project, master, drumVolumes)
}
