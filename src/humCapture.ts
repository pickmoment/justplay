import { frameMs, voicePitch, type PitchFrame } from './humming'

export const maxHumSeconds = 60

// Read short windows only. No microphone audio is routed to the speakers or stored.
export async function captureHum(signal: AbortSignal, frame: (sample: PitchFrame) => void, finish: () => void) {
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext)
    throw Error('마이크를 사용할 수 없어요. HTTPS로 접속하고 브라우저의 마이크 지원을 확인하세요.')
  const context = new AudioContext()
  let stream: MediaStream | undefined
  let timer: number | undefined
  let timeout: number | undefined
  function release() {
    window.clearInterval(timer)
    window.clearTimeout(timeout)
    stream?.getTracks().forEach((track) => track.stop())
    if (context.state !== 'closed') void context.close().catch(() => {})
  }
  signal.addEventListener('abort', release, { once: true })
  try {
    const running = context.resume().catch(() => {})
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
    // Permission can arrive after the editor has closed.
    if (signal.aborted) return release()
    timeout = window.setTimeout(finish, maxHumSeconds * 1000)
    stream.getAudioTracks()[0].addEventListener('ended', finish, { signal })
    await running
    if (signal.aborted) return
    if (context.state !== 'running') throw Error('오디오를 시작하지 못했어요. 다시 시도하세요.')
    const mic = context.createMediaStreamSource(stream)
    const analyser = context.createAnalyser()
    analyser.fftSize = 2 ** Math.ceil(Math.log2(context.sampleRate * 0.044))
    mic.connect(analyser)
    const samples = new Float32Array(analyser.fftSize)
    const start = context.currentTime
    frame({ time: 0, midi: null })
    timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples)
      frame({ time: context.currentTime - start, midi: voicePitch(samples, context.sampleRate) })
    }, frameMs)
  } catch (error) {
    signal.removeEventListener('abort', release)
    release()
    if (error instanceof DOMException) {
      if (error.name === 'NotAllowedError')
        throw Error('마이크 권한이 필요해요. 브라우저의 사이트 설정에서 마이크를 허용해 주세요.')
      throw Error('마이크를 열지 못했어요. 연결 상태와 다른 앱에서 사용 중인지 확인하세요.')
    }
    throw error
  }
}
