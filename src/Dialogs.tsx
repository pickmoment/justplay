import { useEffect, useRef, useState } from 'react'
import {
  X,
  Trash2,
  FolderOpen,
  Music2,
  FileJson,
  AudioLines,
  Download,
  Import,
  Plus,
  Copy,
  Check,
  Play,
} from 'lucide-react'
import { readFile, exportFile } from './files'
import { listProjects, deleteProject } from './projectStore'
import { type Track, type Note, type Project, tracks, audible } from './types'
import { nameOf, labels, colors, clamp, resizeProject, emptyProject, demoProject, uid } from './project'
import type { Studio } from './studio'
import { drumGain, drumNames as names } from './drums'
import { Slider } from './Timeline'
import { NoteSound } from './SoundPicker'
import { soundStyle } from './keyboardSounds'

const titles = {
  library: '내 프로젝트',
  timing: '템포와 마디',
  snap: '박자 보정',
  export: '내보내기',
  help: 'JustPlay 사용법',
  rename: '프로젝트 이름',
  new: '새 프로젝트',
  edit: '노트 편집',
  manage: '트랙 편집',
}
export type Panel = keyof typeof titles
type Props = {
  studio: Studio
  panel: Panel
  install?: () => void
  close: () => void
  note?: Note
  edit: (note: Note) => void
  track: Track
  show: (panel: Panel) => void
  midi: { connected: boolean; available: boolean; devices: string[]; toggle: () => Promise<void> }
}

function Library({ studio, close, show }: Props) {
  const [all, set] = useState<Project[]>([])
  const [error, fail] = useState('')
  const [remove, confirm] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const current = studio.snapshot().project
  useEffect(() => {
    studio
      .flush()
      .then(listProjects)
      .then(set)
      .catch(() => fail('브라우저 저장소를 열 수 없습니다.'))
  }, [studio])
  async function open(p: Project) {
    await studio.open(p)
    close()
  }
  return (
    <>
      <div className="buttons">
        <button className="primary" onClick={() => show('new')}>
          <Plus size={16} />새 프로젝트
        </button>
        <button onClick={() => input.current?.click()}>
          <Import size={16} />
          파일 가져오기
        </button>
        <input
          ref={input}
          type="file"
          hidden
          accept=".json,.mid,.midi"
          onChange={async (e) => {
            const f = e.currentTarget.files?.[0]
            if (!f) return
            e.currentTarget.value = ''
            try {
              await open(await readFile(f))
            } catch (err) {
              fail((err as Error).message)
            }
          }}
        />
      </div>
      <p>이 브라우저에 자동 저장됩니다. MIDI와 JustPlay JSON 파일을 가져올 수 있어요.</p>
      {error && <p role="alert">{error}</p>}
      {all.map((p) => (
        <div className="item" key={p.id}>
          <button onClick={() => open(p)}>
            <FolderOpen size={19} />
            <span>
              {p.name}
              <small>
                {p.bars}마디 · {p.bpm} BPM · {new Date(p.updated).toLocaleDateString('ko')}
              </small>
            </span>
          </button>
          {p.id === current.id ? (
            <Check color="var(--lime)" size={18} />
          ) : remove === p.id ? (
            <>
              <button
                className="danger"
                onClick={async () => {
                  try {
                    await deleteProject(p.id)
                    set(await listProjects())
                  } catch {
                    fail('삭제에 실패했습니다.')
                  }
                }}
              >
                삭제
              </button>
              <button onClick={() => confirm('')}>취소</button>
            </>
          ) : (
            <button className="icon" aria-label={p.name + ' 삭제'} onClick={() => confirm(p.id)}>
              <Trash2 size={16} />
            </button>
          )}
        </div>
      ))}
      <div className="buttons bottom">
        <button onClick={() => open({ ...current, id: uid(), name: current.name + ' 복사본' })}>
          <Copy size={15} />
          현재 곡 복제
        </button>
        <button onClick={() => open(demoProject())}>
          <Music2 size={15} />
          예시 곡 추가
        </button>
      </div>
    </>
  )
}
function Export({ studio, close }: Props) {
  const { project: p, volume } = studio.snapshot()
  const [busy, set] = useState(false)
  const [error, fail] = useState('')
  async function save(format: 'wav' | 'mid' | 'json') {
    set(true)
    fail('')
    try {
      if (
        format !== 'json' &&
        (!p.notes.some(
          (n) =>
            audible(p.mixer, n.track) &&
            p.mixer[n.track].volume &&
            n.velocity &&
            (format !== 'wav' || n.track !== 'drums' || drumGain(studio.drumMix.levels, n.midi)),
        ) ||
          (format === 'wav' && !volume))
      )
        throw new Error('소리가 나는 트랙이 없습니다. 녹음과 볼륨을 확인하세요.')
      const data = await exportFile(p, format, volume, studio.drumMix.levels)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(data)
      link.download = p.name + '.' + format
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      close()
    } catch (err) {
      fail((err as Error).message)
      set(false)
    }
  }
  return (
    <>
      <p>
        {p.name} · {p.bars}마디 · {p.notes.length}개 노트
      </p>
      {(
        [
          ['wav', AudioLines, 'WAV 오디오', '현재 믹스를 한 번 재생한 스테레오 음원'],
          ['mid', Music2, 'MIDI', '박자 보정을 적용한 악기별 노트와 볼륨'],
          ['json', FileJson, 'JustPlay 프로젝트', '원본 노트와 모든 트랙 설정을 보관하는 JSON'],
        ] as const
      ).map(([format, Icon, title, desc]) => (
        <div className="item" key={format}>
          <button disabled={busy} onClick={() => save(format)}>
            <Icon size={21} />
            <span>
              {title}
              <small>{desc}</small>
            </span>
            <Download size={17} />
          </button>
        </div>
      ))}
      {busy && <p role="status">파일을 만드는 중입니다…</p>}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
function Editor({ studio, note, close }: Props) {
  const { project: p } = studio.snapshot()
  const exists = p.notes.some((k) => k.id === note!.id)
  const [n, set] = useState(() =>
    !exists && note!.track === 'piano'
      ? { ...note!, style: soundStyle(studio.snapshot().keyboard.main) }
      : note!,
  )
  const change = (patch: Partial<Note>) => set({ ...n, ...patch })
  const save = () => {
    studio.change({ ...p, notes: exists ? p.notes.map((k) => (k.id === n.id ? n : k)) : [...p.notes, n] })
    close()
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="buttons">
        <b style={{ color: colors[n.track] }}>
          {labels[n.track]} · {exists ? '녹음된 음' : '새 노트'}
        </b>
        <button
          type="button"
          onClick={() => {
            const stop = studio.perform(n.track, n.midi, n.velocity, n.style)
            setTimeout(stop, Math.min(1600, (n.duration * 60000) / p.bpm))
          }}
        >
          <Play size={14} />
          미리 듣기
        </button>
      </div>
      {n.track === 'piano' && (
        <label>
          음색
          <NoteSound style={n.style} change={(style) => change({ style })} />
        </label>
      )}
      <label>
        음높이
        <select value={n.midi} onChange={(e) => change({ midi: +e.target.value })}>
          {(n.track === 'drums'
            ? [...new Set([...Object.keys(names).map(Number), n.midi])]
            : Array.from({ length: 128 }, (_, i) => i)
          ).map((m) => (
            <option key={m} value={m}>
              {(n.track === 'drums' && names[m]) || nameOf(m)}
            </option>
          ))}
        </select>
      </label>
      <label>
        시작 마디
        <input
          type="number"
          min={1}
          max={p.bars}
          value={Math.floor(n.start / 4) + 1}
          onChange={(e) => change({ start: (clamp(+e.target.value, 1, p.bars) - 1) * 4 + (n.start % 4) })}
        />
      </label>
      <label>
        마디 안의 박자
        <input
          type="number"
          required
          step="any"
          min="1"
          max="4.99999"
          defaultValue={Math.min(4.99999, +((n.start % 4) + 1).toFixed(5))}
          onChange={(e) =>
            change({ start: Math.floor(n.start / 4) * 4 + clamp(+e.target.value - 1, 0, 3.99999) })
          }
        />
      </label>
      {n.track !== 'drums' && (
        <label>
          길이 (박)
          <input
            type="number"
            required
            step="any"
            min=".01"
            max={p.bars * 4}
            defaultValue={clamp(+n.duration.toFixed(4), 0.01, p.bars * 4)}
            onChange={(e) => change({ duration: clamp(+e.target.value, 0.01, p.bars * 4) })}
          />
        </label>
      )}
      <label>
        세기 {Math.round(n.velocity * 100)}%{' '}
        <Slider name="노트 세기" value={n.velocity} set={(v) => change({ velocity: v })} />
      </label>
      <div className="buttons bottom">
        {exists && (
          <button
            className="danger"
            type="button"
            onClick={() => {
              studio.change({ ...p, notes: p.notes.filter((k) => k.id !== n.id) })
              close()
            }}
          >
            <Trash2 size={15} />
            노트 삭제
          </button>
        )}
        <button className="primary" type="submit">
          {exists ? '변경 사항 적용' : '노트 추가'}
        </button>
      </div>
    </form>
  )
}
function Manage({ studio, track, close, edit }: Props) {
  const { project: p } = studio.snapshot()
  const [t, set] = useState(track),
    [shift, transpose] = useState(0)
  const notes = p.notes.filter((n) => n.track === t).sort((a, b) => a.start - b.start || a.midi - b.midi)
  const [destination, move] = useState<Track>(track)
  const change = (notes: Note[]) => {
    studio.change({ ...p, notes })
    close()
  }
  return (
    <>
      <label>
        트랙
        <select
          value={t}
          onChange={(e) => {
            const target = e.target.value as Track
            set(target)
            move(target)
            transpose(0)
          }}
        >
          {tracks.map((t) => (
            <option key={t} value={t}>
              {labels[t]}
            </option>
          ))}
        </select>
      </label>
      <label>
        노트 편집
        <select
          value=""
          onChange={(e) => {
            const selected = notes.find((n) => n.id === e.target.value)
            edit(
              selected ?? {
                id: uid(),
                track: t,
                midi: t === 'drums' ? 36 : t === 'bass' ? 40 : t === 'guitar' ? 52 : 60,
                start: Math.floor(studio.beat * 4) / 4,
                duration: t === 'drums' ? 0.15 : 0.5,
                velocity: 0.75,
              },
            )
          }}
        >
          <option disabled value="">
            노트 {notes.length}개
          </option>
          <option value="add">＋ 현재 위치에 추가</option>
          {notes.map((n) => (
            <option value={n.id} key={n.id}>
              {Math.floor(n.start / 4) + 1}마디 · {((n.start % 4) + 1).toFixed(2)}박 · {nameOf(n.midi)}
            </option>
          ))}
        </select>
      </label>
      <label>
        볼륨 {Math.round(p.mixer[t].volume * 100)}%
        <Slider
          name="트랙 볼륨"
          value={p.mixer[t].volume}
          set={(volume) =>
            studio.change({ ...p, mixer: { ...p.mixer, [t]: { ...p.mixer[t], volume } } }, false)
          }
        />
      </label>
      {t !== 'drums' && (
        <label>
          연주 악기
          <select value={destination} onChange={(e) => move(e.target.value as Track)}>
            {tracks
              .filter((k) => k !== 'drums')
              .map((k) => (
                <option key={k} value={k}>
                  {labels[k]}
                </option>
              ))}
          </select>
        </label>
      )}
      {t !== 'drums' && (
        <label>
          이조 (반음)
          <input
            type="number"
            min="-24"
            max="24"
            value={shift}
            onChange={(e) => transpose(clamp(Math.round(+e.target.value), -24, 24))}
          />
        </label>
      )}
      <p>
        {destination === t
          ? '타임라인의 노트를 눌러 수정하거나 빈 곳을 눌러 추가하세요. 트랙 비우기는 실행 취소할 수 있어요.'
          : labels[t] + ' 노트를 ' + labels[destination] + ' 트랙으로 옮깁니다. 기존 노트와 함께 재생됩니다.'}
      </p>
      <div className="buttons bottom">
        <button
          className="danger"
          disabled={!notes.length}
          onClick={() => change(p.notes.filter((n) => n.track !== t))}
        >
          트랙 비우기
        </button>
        {t !== 'drums' && (
          <button
            className="primary"
            disabled={!notes.length || (!shift && destination === t)}
            onClick={() =>
              change(
                p.notes.map((n) =>
                  n.track === t
                    ? {
                        ...n,
                        track: destination,
                        style: destination === t ? n.style : undefined,
                        midi: clamp(n.midi + shift, 0, 127),
                      }
                    : n,
                ),
              )
            }
          >
            변경 사항 적용
          </button>
        )}
      </div>
    </>
  )
}
export function Dialog(props: Props) {
  const { studio, panel, close, midi } = props
  const [connectionError, error] = useState(false)
  const p = studio.snapshot().project
  const ref = useRef<HTMLDialogElement>(null)
  const [bpm, tempo] = useState(p.bpm),
    [bars, length] = useState(p.bars),
    [snap, adjust] = useState(p.quantize)
  const [name, set] = useState(panel === 'new' ? '새 프로젝트' : p.name)
  const [beatTimes, tap] = useState<number[]>([])
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      aria-labelledby="dialog-title"
    >
      <div className="sheet">
        <div className="sheet-head">
          <h2 id="dialog-title">{titles[panel]}</h2>
          <button className="icon" title="닫기" aria-label="닫기" onClick={close}>
            <X size={21} />
          </button>
        </div>
        {panel === 'library' ? (
          <Library {...props} />
        ) : panel === 'export' ? (
          <Export {...props} />
        ) : panel === 'manage' ? (
          <Manage {...props} />
        ) : panel === 'edit' ? (
          <Editor {...props} />
        ) : panel === 'help' ? (
          <div className="help">
            <h3>키보드와 터치</h3>
            <p>
              패드에 표시된 키로 연주하세요. Shift와 함께 누르면 강하게 소리가 납니다. 터치는 위쪽이 더 강하고,
              여러 손가락으로 동시에 연주할 수 있어요.
            </p>
            <h3>전체 화면</h3>
            <p>
              악기를 고른 뒤 전체 화면을 누르면 상단바가 사라지고 연주 공간이 넓어집니다. 오른쪽 위 빨간 원으로
              녹음하세요. 전체 화면 종료 버튼이나 Esc로 돌아와도 녹음과 재생은 계속됩니다.
            </p>
            {!studio.snapshot().inStudio && (
              <>
                <h3>연주 화면에서 녹음하기</h3>
                <p>
                  상단 녹음을 누르고 네 박을 센 뒤 시작 표시부터 연주하세요. 클릭과 기존 드럼 반주는 녹음에
                  들어가지 않습니다. 같은 버튼을 다시 누르거나 64마디가 끝나면 내 프로젝트에 새 곡으로 저장되고
                  MIDI 편집창이 열립니다.
                </p>
                <p>
                  음 막대를 좌우로 끌어 옮기고 양 끝의 흰 손잡이로 길이를 바꾸세요. 위치 화살표와 길이
                  버튼으로도 조절할 수 있습니다. 간격을 자유로 바꾸면 눈금 사이로 옮길 수 있어요. 들어본 뒤 저장
                  후 닫기를 누르거나 MIDI 파일로 내려받을 수 있습니다.
                </p>
                <h3>메트로놈</h3>
                <p>
                  상단 볼륨 옆 메트로놈을 켜면 네 박자 중 첫 박을 높게 들려줍니다. 드럼은 T로도 켜고 끌 수
                  있어요. BPM 숫자를 눌러 40~240 사이로 맞추세요. 다른 악기는 메트로놈을 켜면 연주 영역 아래에
                  BPM이 표시됩니다.
                </p>
              </>
            )}
            {props.track === 'piano' && (
              <>
                <h3>건반 음색</h3>
                <p>
                  연주 방식 왼쪽에서 음색을 눌러 미리 듣고 적용하세요. 왼손 음색은 3단 연주의 왼손과 코드 반주에
                  적용됩니다. 양손 같은 음색으로 다시 합칠 수 있습니다.
                </p>
                <p>
                  명상 음색은 건반을 누르고 있는 동안 울림이 이어지고, 손을 떼면 서서히 잦아듭니다. 기본 음색을
                  핸드팬으로, 왼손 음색을 명상 패드로 골라 보세요.
                </p>
                {!studio.snapshot().inStudio && (
                  <>
                    <h3>건반으로 채보하기</h3>
                    <p>
                      상단 채보를 누르고 원하는 음을 찾아 기록 또는 Enter를 누르세요. 여러 건반을 함께 누르면
                      화음이 됩니다. 손을 떼어도 마지막 음이나 화음이 남아 같은 음을 여러 번 기록할 수 있어요.
                    </p>
                    <p>
                      자동 감지는 건반을 누른 시간을 채보 BPM에 맞춰 음표로 바꿉니다. 화음은 손가락마다 길이를
                      따로 잽니다. 점음표도 쓰려면 자동+점음표를, 일정한 길이로 기록하려면 원하는 음표를
                      고르세요. 메트로놈도 채보 중에는 이 BPM을 따릅니다.
                    </p>
                    <p>
                      Shift + Enter는 쉼표, Backspace는 기록 취소, Ctrl + Enter는 재생과 정지입니다. 텍스트를
                      수정한 뒤 Esc로 건반에 돌아오세요. 채보 종료를 누르면 내 연습곡에 저장하거나 나중에 이어
                      쓸 수 있습니다.
                    </p>
                    <h3>따라 치기</h3>
                    <p>
                      단계별 연습곡을 고르거나 텍스트로 만들기에서 직접 음표를 입력하세요. 도 레 미 도 | 미 파
                      솔 - 처럼 쓰고 미리 듣기로 확인하세요. MIDI 파일도 내 연습곡에 저장할 수 있습니다. 곡은
                      지금 사용하는 브라우저에만 저장됩니다.
                    </p>
                    <p>
                      허밍 채보에서 마이크 시작을 누르고 멜로디를 부르거나 화음을 연주해 보세요. 동시에 최대
                      4음까지 인식합니다. 채보 끝내기를 누르면 피아노로 미리 듣고 멜로디 칸에 넣을 수 있습니다.
                      소리는 이 기기에서만 분석합니다.
                    </p>
                    <p>
                      암기 모드를 켜면 힌트가 사라집니다. 틀린 건반은 빨간색, 눌러야 할 건반은 연두색으로
                      표시됩니다. 맞게 치면 힌트가 다시 사라집니다.
                    </p>
                    <p>
                      연두색 건반을 누르세요. 하늘색 원이 다음 음을 알려 줍니다. 연두색 건반에 원이 있으면 같은
                      건반을 한 번 더 누르세요. 화음은 한 음씩 눌러도 됩니다. 듣기는 곡 전체를 한 번 재생합니다.
                      중간에 멈춰도 연습하던 곳에서 이어갈 수 있어요. 곡 이름을 누르면 다른 곡을 고를 수
                      있습니다.
                    </p>
                  </>
                )}
                <h3>코드 + 멜로디</h3>
                <p>
                  G로 코드 유지를 켜고 박자에 맞춰 숫자 2나 다음 버튼을 눌러 보세요. 기본 진행은 C → G → Am →
                  F입니다. 보라색 표시가 있는 패드가 다음 코드입니다. 가운데줄과 윗줄로 멜로디를 연주하세요.
                </p>
                <p>
                  아래줄 Z X C V로 네 코드를 직접 연주해도 다음 순서가 이어집니다. M , . / 키에는 기본으로 Dm Em
                  D E가 배정됩니다. 코드 편집에서 진행을 고르거나 각 키의 코드를 바꿔 저장할 수 있습니다.
                </p>
                <p>
                  양손 분리에서는 왼손으로 코드 12개를 연주합니다. C 메이저에서 오른손 아랫줄 M , . / 키는 낮은
                  파·솔·라·시, J K L ; U I O P 키는 도부터 높은 도까지입니다. H와 옥타브 이동은 멜로디에만
                  적용됩니다.
                </p>
                <h3>코드 반주 방식</h3>
                <p>
                  건반 아래에서 아르페지오, 발라드, 왈츠를 고르고 코드 키나 패드를 길게 누르세요. 숫자 2나 다음
                  버튼도 같은 방식으로 쓸 수 있습니다. G로 손을 떼도 반복하고, 다른 코드를 치면 새 코드의 첫
                  음부터 시작합니다. 기본 화음으로 돌아가면 모든 음을 동시에 칩니다.
                </p>
                <p>
                  아르페지오와 발라드는 반 박마다 한 음씩, 왈츠는 세 박에 걸쳐 낮은 음 한 번과 화음 두 번을
                  연주합니다. 자유 연주에서는 드럼과 템포를 공유하고 녹음실에서는 곡의 BPM을 따릅니다.
                </p>
                <h3>3단 연주와 건반</h3>
                <p>
                  처음에는 3단 연주의 양손 분리로 시작합니다. C 메이저에서 M , . / → J K L ; 순서로 도부터 높은
                  도까지 연주해 보세요. 양손 분리를 끄면 A S D F → J K L ; 순서입니다. Space는 페달입니다. 이
                  브라우저에서 악기별로 마지막에 고른 연주 방식을 기억합니다.
                </p>
                <p>
                  숫자 3·4와 8·9·0은 중간 옥타브의 검은건반입니다. C 메이저에서 A + 4 + J를 함께 누르면
                  도·미♭·솔(Cm)이 울립니다. 터치로도 검은건반과 흰건반을 함께 누를 수 있습니다.
                </p>
                <p>
                  왼손으로 G를 누르면 오른손으로 새로 치는 음이 반음 올라갑니다. 오른손으로 H를 누르면 왼손 음이
                  반음 올라갑니다. 양손을 올리려면 G와 H를 함께 누르거나 숫자 1을 누르세요. 위쪽 ♭와 ♯는 양손에
                  고정됩니다. 숫자열 검은건반은 옥타브만 따라갑니다.
                </p>
                <p>
                  T로 한 옥타브 내리고 Y로 올립니다. B를 누르면 기본 옥타브로 돌아옵니다. 건반 배열에서는
                  쉼표(,), 마침표(.), 슬래시(/)를 같은 순서로 사용하세요. 화면에서는 옥타브 막대를 누르거나
                  좌우로 쓸어 보세요. 이미 누른 음은 그대로 이어집니다.
                </p>
                <p>
                  잠깐만 바꾸려면 왼쪽 Alt(낮게)나 오른쪽 Alt(높게)를 누른 채 연주하세요. 한영 전환과 겹치면
                  페달 옆 설정에서 방향키로 바꿀 수 있습니다.
                </p>
              </>
            )}
            {props.track === 'guitar' && (
              <>
                <h3>기타 리듬과 멜로디</h3>
                <p>
                  왼손 버튼을 켜면 Q W E R, A S D F, Z X C V 세 줄로 코드 12개를 고릅니다. 오른손으로 J와 K를
                  눌러 다운·업 스트로크를 치고 L로 아르페지오를 연주하세요. 기본 모드에서는 C V B N으로 추가
                  코드를 고르고 Z와 X로 다운·업을 칩니다.
                </p>
                <p>
                  스트럼에서는 A S D F로 코드를 고르고 ↓ ↑로 줄을 쓸어 보세요. ←는 가장 낮은 음, →는 높은 세
                  음입니다. 숫자 1~6은 한 줄씩 울립니다. 원터치에서는 코드를 고르는 즉시 소리가 납니다.
                </p>
                <p>
                  기본은 다운·업 키나 화면 패드를 누를 때마다 한 번씩 연주합니다. 7th 옆 연주 설정에서 자동
                  스트로크를 켜고 리듬을 선택한 뒤 적용하세요. 키나 패드를 누르고 있는 동안 반복합니다. ×는
                  뮤트, ♩는 베이스음입니다.
                </p>
                <p>
                  연주 설정의 박자별 강약에서 1·3박, 2·4박, 엇박 강조 등을 고르세요. 숫자와 & 칸을 누르면 반
                  박씩 약·중·강을 바꿀 수 있습니다. 반복 중에도 Shift를 누르거나 패드를 위로 밀면 강해집니다.
                </p>
                <p>
                  L이나 아르페지오 버튼을 짧게 누르면 한 음씩 연주하고, 길게 누르면 반복합니다. 도중에 코드를
                  바꿔도 울리던 줄의 여운과 박자가 이어집니다. 연주 설정에서 패턴과 음 간격을 고르세요.
                </p>
                <p>
                  손가락으로 줄을 빠르게 쓸수록 소리가 커집니다. 컷이나 Space로 울림을 끊고, 누른 채 짧게
                  연주하세요. 7th 옆 설정에서 코드를 바꾸고 카포로 음높이를 옮길 수 있습니다.
                </p>
                <p>
                  지판에서는 피아노처럼 F와 J에 검지를 두고 한 손으로 네 프렛씩 연주하세요. 왼손은
                  <kbd>1234</kbd> <kbd>QWER</kbd> <kbd>ASDF</kbd> <kbd>ZXCV</kbd>, 오른손은
                  <kbd>7890</kbd> <kbd>UIOP</kbd> <kbd>JKL;</kbd> <kbd>M,./</kbd> 키를 씁니다.
                </p>
                <p>
                  G는 1번 줄 쪽으로, H는 6번 줄 쪽으로 한 줄씩 옮깁니다. 5로 1~4번 줄과 3~6번 줄을 바로
                  전환합니다. T·Y 또는 대괄호 키로 프렛을 옮기고 B로 개방현 위치에 돌아갑니다. 같은 줄의 두
                  프렛을 겹쳐 누르거나 옆으로 밀면 음이 이어집니다.
                </p>
              </>
            )}
            {props.track === 'drums' && (
              <>
                <h3>양손으로 드럼 연주하기</h3>
                <p>
                  믹서에서 킥, 스네어 등 소리별 볼륨을 0~150%로 조절하세요. 이름을 누르면 녹음에 남지 않는 미리
                  듣기가 되고, 수치를 누르면 해당 소리가 100%로 돌아갑니다.
                </p>
                {!studio.snapshot().inStudio && (
                  <>
                    <p>
                      루프를 켜고 1·2·4마디 중 길이를 고르세요. 첫 타격을 선택하면 처음 친 음이 1박이 됩니다.
                      자동 시작은 쌓기를 켜는 즉시 진행되어 첫 박을 쉬어도 됩니다. 재생 중에는 현재 박자에
                      그대로 쌓입니다.
                    </p>
                    <p>
                      첫 바퀴에 V를 길게 눌러 하이햇을 채우고 다음 바퀴마다 킥과 스네어를 더해 보세요. B로
                      쌓기를 끄면 새 타격이 담기지 않습니다. P는 재생과 정지, Z는 마지막 한 겹 또는 비우기
                      취소입니다.
                    </p>
                    <p>
                      루프의 편집을 누르면 마디와 겹을 골라 타격을 고칠 수 있어요. 빈칸을 눌러 추가하거나 색이
                      있는 칸을 눌러 위치와 강약을 바꾸세요. 박자 보정을 끄면 타이밍도 미세하게 조절할 수
                      있어요.
                    </p>
                    <p>
                      편집표에서 방향키로 이동하고 Enter나 Space로 입력하세요. 겹친 칸에서는 같은 키로 타격을
                      골라 Delete나 Backspace로 한 타씩 지울 수 있습니다.
                    </p>
                    <p>
                      다른 악기를 선택하면 드럼이 반주로 이어집니다. 새로고침 전에 루프의 저장 버튼을 누르면
                      녹음실의 내 프로젝트에 새 곡으로 남습니다.
                    </p>
                  </>
                )}
                <p>
                  왼손 D로 킥, F로 스네어를 치면서 오른손 J로 하이햇을 쳐 보세요. 엄지로 Space를 눌러 킥을 칠
                  수도 있어요. K로 하이햇을 열고 L로 페달을 밟거나 J로 닫으면 울림이 멎습니다.
                </p>
                <p>
                  V를 누르고 있으면 8분음표 하이햇, N을 누르고 있으면 16분음표 스네어 롤이 이어집니다. 짧게
                  누르면 한 번씩 칩니다. 녹음실에서는 곡의 템포를 따릅니다.
                </p>
                <p>
                  C는 작은 소리로 치는 고스트 노트, M은 약한 타격을 먼저 넣는 플램입니다. S는 림클릭, X는 강한
                  림샷입니다. W → E → R로 톰을 내려가며 친 뒤 U로 크래시를 쳐 보세요.
                </p>
                <p>한 손 모드에서는 Q W E R과 A S D F로 기본 패드 8개를 연주합니다.</p>
              </>
            )}
            <h3>한 파트씩 녹음하기</h3>
            <p>
              상단의 녹음실에서 새 프로젝트를 만들고 빨간 녹음 버튼을 누르세요. 첫 음을 연주하면 시작됩니다.
              재생 중에 녹음을 켜도 됩니다. 한 번 더 누르면 녹음이 끝나고 연주는 반복됩니다.
            </p>
            <h3>합주와 편집</h3>
            <p>
              M은 음소거, S는 솔로입니다. 마디 눈금을 누르면 이동합니다. 노트를 눌러 수정하고 빈 곳에 새 음을
              넣으세요. Ctrl 또는 ⌘ + Z로 한 번의 녹음을 취소합니다.
            </p>
            <h3>따라 연주</h3>
            <p>
              학사모 버튼으로 선택한 악기의 자동 재생을 끄고 다음 음을 보며 연습하세요. 입력한 음이 기준
              시점에서 0.18초 이내면 맞은 것으로 셉니다. 녹음을 켜면 연습이 끝납니다.
            </p>
            <h3>MIDI 키보드</h3>
            {midi.available ? (
              <>
                <p>
                  {midi.connected
                    ? midi.devices.join(', ') || '기기 연결을 기다리고 있습니다.'
                    : '연결한 기기의 건반과 서스테인 페달로 선택한 악기를 연주할 수 있습니다.'}
                </p>
                <div className="buttons">
                  <button
                    onClick={() => {
                      error(false)
                      midi.toggle().catch(() => error(true))
                    }}
                  >
                    {midi.connected ? 'MIDI 연결 해제' : 'MIDI 키보드 연결'}
                  </button>
                </div>
                {connectionError && (
                  <p role="alert">연결할 수 없습니다. 브라우저에서 MIDI 기기 권한을 확인하세요.</p>
                )}
              </>
            ) : (
              <p>이 환경에서는 외부 MIDI 입력을 지원하지 않습니다.</p>
            )}
            <h3>설치와 저장</h3>
            {props.install && (
              <div className="buttons">
                <button onClick={props.install}>
                  <Download size={16} />앱 설치
                </button>
              </div>
            )}
            <p>
              브라우저의 앱 설치 또는 홈 화면에 추가를 사용하세요. 음원까지 처음 한 번 내려받으면 오프라인으로
              연주할 수 있습니다. 곡은 이 기기에 저장되므로 중요한 곡은 JSON으로 백업하세요.
            </p>
            <a href="./sounds/LICENSE.txt" target="_blank" rel="noreferrer">
              악기 샘플 출처와 라이선스 ↗
            </a>
          </div>
        ) : panel === 'snap' ? (
          <>
            <label>
              보정 강도 {Math.round(snap * 100)}%<Slider name="보정 강도" value={snap} set={adjust} />
            </label>
            <div className="buttons">
              {[0, 0.5, 1].map((v) => (
                <button aria-pressed={snap === v} key={v} onClick={() => adjust(v)}>
                  {v === 0 ? '원래대로' : v === 1 ? '정확하게' : '부드럽게'}
                </button>
              ))}
            </div>
            <p>노트 시작을 가까운 16분음표로 옮겨 재생합니다. 원래 연주한 타이밍은 보존됩니다.</p>
            <button
              className="primary full"
              onClick={() => {
                studio.change({ ...p, quantize: snap })
                close()
              }}
            >
              적용
            </button>
          </>
        ) : panel === 'timing' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              studio.change({ ...resizeProject(p, bars), bpm })
              close()
            }}
          >
            <label>
              템포 (BPM)
              <input
                type="number"
                required
                min={40}
                max={240}
                step=".01"
                value={bpm || ''}
                onChange={(e) => tempo(+e.target.value)}
              />
            </label>
            <div className="buttons">
              {[-5, -1, 1, 5].map((v) => (
                <button type="button" key={v} onClick={() => tempo(clamp(bpm + v, 40, 240))}>
                  {v > 0 ? '+' : ''}
                  {v}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  const now = performance.now(),
                    seq = [...beatTimes.filter((t) => now - t < 4000), now].slice(-5)
                  tap(seq)
                  if (seq.length > 1)
                    tempo(clamp(Math.round((60000 * (seq.length - 1)) / (now - seq[0])), 40, 240))
                }}
              >
                탭 템포
              </button>
            </div>
            <label>
              마디 수 (4/4)
              <input
                type="number"
                required
                min={1}
                max={64}
                value={bars || ''}
                onChange={(e) => length(+e.target.value)}
              />
            </label>
            {bars < p.bars && <p role="alert">범위 밖 노트가 삭제됩니다. 실행 취소로 되돌릴 수 있어요.</p>}
            <button className="primary full">적용</button>
          </form>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!name.trim()) return
              if (panel === 'new') await studio.open(emptyProject(name.trim()))
              else studio.change({ ...p, name: name.trim() })
              close()
            }}
          >
            <input
              className="name-field"
              aria-label="프로젝트 이름"
              maxLength={64}
              autoFocus
              value={name}
              onFocus={(e) => e.target.select()}
              onChange={(e) => set(e.target.value)}
            />
            {panel === 'new' && <p>현재 곡은 내 프로젝트에 남아 있습니다.</p>}
            <button disabled={!name.trim()} className="primary full">
              {panel === 'new' ? '만들기' : '저장'}
            </button>
          </form>
        )}
      </div>
    </dialog>
  )
}
