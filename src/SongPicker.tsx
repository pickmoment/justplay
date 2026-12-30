import { useEffect, useRef, useState } from 'react'
import { ChevronRight, FileMusic, Import, Pencil, Plus, Trash2, X } from 'lucide-react'
import { exampleLesson, lesson, type Lesson } from './pianoLesson'
import { readPerformance } from './midi'
import { practiceSongs, practiceProject, practiceStages } from './practiceSongs'
import { LessonEditor, SongDialog, type PersonalSong } from './LessonEditor'
import { createStore } from './indexedStore'
import { parseMelody, scoreMeter } from './lessonText'
import { uid } from './project'
import type { Studio } from './studio'

const library = createStore<PersonalSong>('justplay.lessons', 'songs')

export function SongPicker({
  studio,
  choose,
  close,
}: {
  studio: Studio
  choose: (song: Lesson) => void
  close: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [songs, setSongs] = useState<PersonalSong[]>([])
  const [draft, edit] = useState<{ song: PersonalSong; midi?: Lesson }>()
  const [deleting, confirmDelete] = useState('')
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    library.list().then(setSongs, () => fail('이 브라우저의 연습곡을 불러오지 못했어요.'))
    return () => {
      mounted.current = false
    }
  }, [])

  async function open(song: PersonalSong, editing = false) {
    fail('')
    confirmDelete('')
    setBusy(true)
    try {
      if ('file' in song.source) {
        const midi = lesson(song.name, readPerformance(await song.source.file.arrayBuffer()))
        if (!mounted.current) return
        if (editing) edit({ song, midi })
        else choose(midi)
      } else if (editing) edit({ song })
      else choose(lesson(song.name, parseMelody(song.source)))
    } catch (e) {
      fail(e instanceof Error ? e.message : '곡을 열 수 없어요.')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: string) {
    setBusy(true)
    try {
      await library.remove(id)
      setSongs((items) => items.filter((s) => s.id !== id))
      confirmDelete('')
    } catch {
      fail('연습곡을 삭제하지 못했어요.')
    } finally {
      setBusy(false)
    }
  }
  if (draft)
    return (
      <LessonEditor
        initial={draft.song}
        midi={draft.midi}
        studio={studio}
        choose={choose}
        back={() => edit(undefined)}
        save={async (song) => {
          await library.save(song)
          setSongs((items) => [song, ...items.filter((s) => s.id !== song.id)])
          fail('')
        }}
      />
    )
  return (
    <SongDialog close={close}>
      <div className="sheet-head">
        <h2 id="lesson-title">피아노 따라 치기</h2>
        <button className="icon" aria-label="닫기" onClick={close}>
          <X size={20} />
        </button>
      </div>
      <div className="buttons add-song">
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            open(
              { id: uid(), name: '', updated: 0, source: { text: '', bpm: 90, beats: 4, division: 4 } },
              true,
            )
          }
        >
          <Plus size={17} />
          텍스트로 만들기
        </button>
        <button disabled={busy} onClick={() => input.current?.click()}>
          <Import size={16} /> MIDI 가져오기
        </button>
      </div>
      <input
        ref={input}
        type="file"
        hidden
        accept=".mid,.midi"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file)
            void open(
              {
                id: uid(),
                name: file.name.replace(/\.midi?$/i, '').slice(0, 100),
                updated: 0,
                source: { file },
              },
              true,
            )
        }}
      />
      {error && <p role="alert">{error}</p>}
      <h3>
        내 연습곡 <small>{songs.length}</small>
      </h3>
      {!songs.length && (
        <p className="library-empty">직접 입력한 멜로디와 MIDI 파일을 이 브라우저에 저장해 연습하세요.</p>
      )}
      {songs.map((song) => (
        <div className="item personal-song" key={song.id}>
          <button disabled={busy || deleting === song.id} onClick={() => open(song)}>
            <FileMusic size={18} />
            <span>
              {song.name}
              <small>
                {'file' in song.source
                  ? 'MIDI'
                  : `텍스트 · ${scoreMeter(song.source).label} · ${song.source.bpm} BPM`}
              </small>
            </span>
          </button>
          {deleting === song.id ? (
            <div className="buttons">
              <button disabled={busy} onClick={() => confirmDelete('')}>
                취소
              </button>
              <button disabled={busy} className="danger" onClick={() => remove(song.id)}>
                삭제
              </button>
            </div>
          ) : (
            <>
              <button
                disabled={busy}
                className="icon"
                aria-label={song.name + ' 편집'}
                onClick={() => open(song, true)}
              >
                <Pencil size={16} />
              </button>
              <button
                disabled={busy}
                className="icon"
                aria-label={song.name + ' 삭제'}
                onClick={() => confirmDelete(song.id)}
              >
                <Trash2 size={16} />
              </button>
            </>
          )}
        </div>
      ))}
      <h3>단계별 연습곡</h3>
      {practiceSongs.map((song) => (
        <div className="item built-in" key={song.name}>
          <button disabled={busy} onClick={() => choose(exampleLesson(practiceProject(song)))}>
            <b>{song.stage + 1}단계</b>
            <span>
              {song.name}
              <small>
                {practiceStages[song.stage]} · {song.focus}
              </small>
            </span>
            <small>{song.bpm} BPM</small>
            <ChevronRight size={15} />
          </button>
        </div>
      ))}
    </SongDialog>
  )
}
