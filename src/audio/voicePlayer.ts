import type { Clip, Speech } from '../broadcast/speech.ts'

const VOICE = {
  /** 番組の進行からこの秒数ずれたら、合わせ直す */
  drift: 0.18,
  /** 読み始めるこの秒数前から、鳴らす時刻を予約する。映像の切り替わりで画面が止まっても、文の頭が欠けない */
  ahead: 0.6,
  /** 途中で止めるとき、プツッと鳴らないように消す秒数 */
  release: 0.03,
  folder: `${import.meta.env.BASE_URL}audio/voices/`,
} as const

interface Playing {
  clip: Clip
  reversed: boolean
  source: AudioBufferSourceNode
  envelope: GainNode
  /** 音声の頭に当たる、AudioContext の時刻 */
  origin: number
}

export interface VoicePlayer {
  /** これから流れうる音声を読み込んでおく。一覧にないものは手放す */
  prepare(clips: readonly Clip[]): void
  /** 番組の進行に合わせて鳴らす。null なら止める。reversed は逆再生 */
  follow(speech: Speech | null, reversed: boolean): void
  /** 番組の進行と関係なく、一度だけ鳴らす。output は後から足した経路で、鳴り終えたら ended を呼ぶ */
  playOnce(clip: Clip, output: AudioNode, delay: number, ended: () => void): void
}

/** 読み上げの音声の読み込みと再生。output は TV のスピーカーの手前。 */
export function createVoicePlayer(context: AudioContext, output: AudioNode): VoicePlayer {
  /** 読み込み中は null */
  const buffers = new Map<string, AudioBuffer | null>()
  const reversals = new Map<string, AudioBuffer>()
  let playing: Playing | null = null

  const load = async (file: string): Promise<void> => {
    buffers.set(file, null)
    const response = await fetch(`${VOICE.folder}${file}.mp3`)
    if (!response.ok) throw new Error(`${response.status} ${response.url}`)
    const buffer = await context.decodeAudioData(await response.arrayBuffer())
    // 待つ間に番組が替わっていたら、捨てる
    if (buffers.has(file)) buffers.set(file, buffer)
  }

  const reverse = (file: string, buffer: AudioBuffer): AudioBuffer => {
    const known = reversals.get(file)
    if (known) return known
    const reversed = context.createBuffer(1, buffer.length, buffer.sampleRate)
    reversed.getChannelData(0).set(buffer.getChannelData(0).slice().reverse())
    reversals.set(file, reversed)
    return reversed
  }

  const stop = (): void => {
    if (!playing) return
    const { source, envelope } = playing
    envelope.gain.cancelScheduledValues(context.currentTime)
    envelope.gain.setTargetAtTime(0, context.currentTime, VOICE.release / 3)
    source.stop(context.currentTime + VOICE.release)
    playing = null
  }

  return {
    prepare(clips) {
      const wanted = new Set(clips.map(({ file }) => file))
      for (const file of buffers.keys()) {
        if (wanted.has(file)) continue
        buffers.delete(file)
        reversals.delete(file)
      }
      for (const file of wanted) {
        if (!buffers.has(file)) load(file).catch((error: unknown) => console.error(`読み上げの音声を読み込めませんでした: ${file}`, error))
      }
    },
    follow(speech, reversed) {
      // 止まっている間は時計が進まず、ずれを測れない
      if (context.state !== 'running') return
      const buffer = speech && buffers.get(speech.clip.file)
      if (!speech || !buffer || speech.seconds < -VOICE.ahead || speech.seconds >= buffer.duration) {
        stop()
        return
      }
      const now = context.currentTime
      const { clip, seconds } = speech
      if (playing && playing.clip === clip && playing.reversed === reversed && Math.abs(now - playing.origin - seconds) < VOICE.drift) return
      stop()
      const source = context.createBufferSource()
      source.buffer = reversed ? reverse(clip.file, buffer) : buffer
      const envelope = context.createGain()
      // 途中から鳴らすときも、プツッと鳴らないようにする
      const at = now + Math.max(-seconds, 0)
      envelope.gain.setValueAtTime(0, at)
      envelope.gain.linearRampToValueAtTime(1, at + 0.008)
      source.connect(envelope).connect(output)
      source.onended = () => {
        source.disconnect()
        envelope.disconnect()
      }
      source.start(at, Math.max(seconds, 0))
      playing = { clip, reversed, source, envelope, origin: now - seconds }
    },
    playOnce(clip, output, delay, ended) {
      const buffer = buffers.get(clip.file)
      if (!buffer) {
        ended()
        return
      }
      const source = context.createBufferSource()
      source.buffer = buffer
      source.connect(output)
      source.onended = ended
      source.start(context.currentTime + delay)
    },
  }
}
