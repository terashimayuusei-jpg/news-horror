import { type Atmosphere, TIMELINE } from '../anomaly/escalation.ts'
import { ANCHOR_MOTION } from '../broadcast/broadcastConfig.ts'
import { audioMeter, speechLevel } from '../broadcast/tvCanvas.ts'
import type { GameEvent, GameState } from '../core/gameState.ts'

/** 音量の調整値。0 でそれぞれ無音。 */
export const SOUND = {
  master: 0.8,
  /** 部屋の空気・冷蔵庫の唸り */
  roomTone: 0.16,
  fridge: 0.012,
  /** キャスターの声と、音声異変の歪み */
  voice: 0.32,
  distortion: 0.2,
  drone: 0.09,
  /** 受信途絶の砂嵐 */
  static: 0.05,
  /** 効果音全体 */
  effects: 0.9,
  /** 侵食で部屋に残る音 */
  heartbeat: 0.32,
  surroundHum: 0.07,
  /** 遠方被害の後に聞こえるサイレン */
  siren: 0.02,
} as const

/** 声に聞こえるための母音の共鳴（Hz）。あ・い・う・え・お */
const VOWELS = [
  [730, 1090, 2440],
  [270, 2290, 3010],
  [300, 1200, 2240],
  [530, 1840, 2480],
  [500, 840, 2410],
] as const

export interface SoundManager {
  /** distorted は音声異変を放送中かどうか */
  update(elapsedSeconds: number, state: Readonly<GameState>, atmosphere: Atmosphere, distorted: boolean): void
  play(event: GameEvent, state: Readonly<GameState>): void
  dispose(): void
}

function random01(n: number): number {
  const v = Math.sin(n * 78.233) * 43758.5453
  return v - Math.floor(v)
}

interface ToneOptions {
  type?: OscillatorType
  from: number
  to?: number
  delay?: number
  attack?: number
  seconds: number
  gain: number
  pan?: number
  /** 指定するとこの周波数より上を削る */
  lowpass?: number
}

interface BurstOptions {
  filter: BiquadFilterType
  from: number
  to?: number
  q?: number
  delay?: number
  attack?: number
  seconds: number
  gain: number
  pan?: number
}

type Graph = ReturnType<typeof createGraph>

/** 音の経路を組む。AudioContext はユーザー操作の後に作ったものを渡す。 */
function createGraph(context: AudioContext) {
  const gain = (value: number, output: AudioNode): GainNode => {
    const node = context.createGain()
    node.gain.value = value
    node.connect(output)
    return node
  }
  const filter = (type: BiquadFilterType, frequency: number, q: number, output: AudioNode): BiquadFilterNode => {
    const node = context.createBiquadFilter()
    node.type = type
    node.frequency.value = frequency
    node.Q.value = q
    node.connect(output)
    return node
  }
  const panner = (pan: number, output: AudioNode): StereoPannerNode => {
    const node = context.createStereoPanner()
    node.pan.value = pan
    node.connect(output)
    return node
  }
  const oscillator = (type: OscillatorType, frequency: number, output: AudioNode | AudioParam): OscillatorNode => {
    const node = context.createOscillator()
    node.type = type
    node.frequency.value = frequency
    if (output instanceof AudioParam) node.connect(output)
    else node.connect(output)
    node.start()
    return node
  }
  const buffer = (seconds: number, channels: number, fill: (data: Float32Array) => void): AudioBuffer => {
    const result = context.createBuffer(channels, Math.floor(seconds * context.sampleRate), context.sampleRate)
    for (let c = 0; c < channels; c++) fill(result.getChannelData(c))
    return result
  }
  const loop = (source: AudioBuffer, output: AudioNode): void => {
    const node = context.createBufferSource()
    node.buffer = source
    node.loop = true
    node.connect(output)
    node.start()
  }

  const white = buffer(3, 1, (data) => {
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  })

  const limiter = context.createDynamicsCompressor()
  limiter.connect(context.destination)
  const master = gain(SOUND.master, limiter)

  // 狭い部屋の短い残響。効果音と遠くの音に薄く足す
  const reverb = context.createConvolver()
  reverb.buffer = buffer(1.4, 2, (data) => {
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3.5
  })
  reverb.connect(gain(0.35, master))

  // 環境音
  const room = gain(SOUND.roomTone, master)
  loop(white, filter('lowpass', 140, 0.3, room))
  const fridge = gain(SOUND.fridge, master)
  oscillator('sine', 50, fridge)
  oscillator('triangle', 100.4, fridge)

  // TV のスピーカー。小さな筐体らしく高低を削る
  const tv = gain(1, filter('highpass', 170, 0.5, filter('lowpass', 5200, 0.5, master)))

  const voice = gain(0, tv)
  const formants = [1, 0.55, 0.28].map((level, i) => filter('bandpass', VOWELS[0][i], 8 - i, gain(level * 3, voice)))
  const throat = context.createOscillator()
  throat.type = 'sawtooth'
  throat.frequency.value = 118
  for (const formant of formants) throat.connect(formant)
  throat.start()
  const breath = gain(0, tv)
  loop(white, filter('highpass', 3200, 0.5, breath))

  // 音声異変: 変調した鋸波を歪ませた逆再生風の声と、金属的な唸り
  const distortion = gain(0, tv)
  const shaper = context.createWaveShaper()
  const curve = new Float32Array(1024)
  for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(((i / (curve.length - 1)) * 2 - 1) * 9)
  shaper.curve = curve
  shaper.connect(filter('bandpass', 900, 0.6, distortion))
  const ring = gain(0, shaper)
  const reversed = oscillator('sawtooth', 74, ring)
  loop(white, filter('bandpass', 1700, 3, gain(0.5, ring)))
  oscillator('sine', 313, ring.gain)
  const drone = gain(0, tv)
  for (const frequency of [183, 261.7, 431.1, 632.9]) oscillator('triangle', frequency, drone)

  const snow = gain(0, tv)
  loop(white, filter('highpass', 900, 0.5, snow))

  // 部屋に残る異常
  const hum = gain(0, master)
  oscillator('sawtooth', 55, filter('lowpass', 210, 2, panner(-0.9, hum)))
  oscillator('sawtooth', 57.3, filter('lowpass', 210, 2, panner(0.9, hum)))
  const siren = gain(0, reverb)
  const sirenTone = oscillator('triangle', 420, filter('lowpass', 620, 0.7, siren))

  // 効果音。リトライ時に鳴り残らないよう、すべて控えておく
  const effects = gain(SOUND.effects, master)
  effects.connect(reverb)
  const active = new Set<AudioScheduledSourceNode>()
  const playOnce = (
    source: AudioScheduledSourceNode,
    input: AudioNode,
    tail: AudioNode[],
    envelope: GainNode,
    { delay = 0, attack = 0.005, seconds, gain: peak }: { delay?: number; attack?: number; seconds: number; gain: number },
  ): void => {
    const at = context.currentTime + delay
    envelope.gain.setValueAtTime(0.0001, at)
    envelope.gain.linearRampToValueAtTime(peak, at + attack)
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(seconds, attack + 0.01))
    source.connect(input)
    source.start(at)
    source.stop(at + seconds + 0.05)
    active.add(source)
    source.onended = () => {
      active.delete(source)
      for (const node of [source, ...tail]) node.disconnect()
    }
  }
  const tone = (options: ToneOptions): void => {
    const { type = 'sine', from, to = from, delay = 0, seconds, pan = 0, lowpass = 12000 } = options
    const at = context.currentTime + delay
    const source = context.createOscillator()
    source.type = type
    source.frequency.setValueAtTime(from, at)
    source.frequency.exponentialRampToValueAtTime(to, at + seconds)
    const output = panner(pan, effects)
    const envelope = gain(0, output)
    const tilt = filter('lowpass', lowpass, 0.7, envelope)
    playOnce(source, tilt, [tilt, envelope, output], envelope, options)
  }
  const burst = (options: BurstOptions): void => {
    const { from, to = from, q = 1, delay = 0, seconds, pan = 0 } = options
    const at = context.currentTime + delay
    const source = context.createBufferSource()
    source.buffer = white
    source.loop = true
    const output = panner(pan, effects)
    const envelope = gain(0, output)
    const band = filter(options.filter, from, q, envelope)
    band.frequency.setValueAtTime(from, at)
    band.frequency.exponentialRampToValueAtTime(to, at + seconds)
    playOnce(source, band, [band, envelope, output], envelope, options)
  }
  const stopEffects = (): void => {
    for (const source of active) source.stop()
  }

  return {
    context, room, tv, voice, formants, throat, breath, distortion, reversed, drone, snow, hum, siren, sirenTone,
    tone, burst, stopEffects,
  }
}

/** 値を滑らかに変える。毎フレーム呼んでもプツ音が出ない。 */
function glide(graph: Graph, param: AudioParam, value: number, seconds = 0.015): void {
  param.setTargetAtTime(value, graph.context.currentTime, seconds)
}

function heartbeat({ tone }: Graph, gain: number, delay = 0): void {
  tone({ from: 62, to: 38, seconds: 0.2, gain, delay })
  tone({ from: 54, to: 34, seconds: 0.24, gain: gain * 0.7, delay: delay + 0.27 })
}

function click({ burst, tone }: Graph, delay: number, gain: number): void {
  burst({ filter: 'bandpass', from: 2600, q: 2, seconds: 0.035, gain, delay })
  tone({ type: 'triangle', from: 320, to: 180, seconds: 0.06, gain: gain * 0.5, delay })
}

function playWindowIntruder(graph: Graph): void {
  const { tone, burst } = graph
  const { bangs, shatter, land, settle, rise, stand, aware, lunge, blackout } = TIMELINE.windowIntruder
  // 窓は右手にある
  const pan = 0.6
  for (const delay of bangs) {
    tone({ from: 130, to: 58, seconds: 0.22, gain: 0.8, delay, pan })
    burst({ filter: 'bandpass', from: 1900, to: 1100, q: 6, seconds: 0.16, gain: 0.5, delay, pan })
  }
  // ガラスが割れ、破片が床へ散らばる
  burst({ filter: 'highpass', from: 2200, seconds: 0.5, attack: 0.002, gain: 0.9, delay: shatter, pan })
  burst({ filter: 'bandpass', from: 5200, to: 3000, q: 1.5, seconds: 0.9, attack: 0.002, gain: 0.7, delay: shatter + 0.02, pan })
  for (let i = 0; i < 22; i++) {
    const from = 2400 + random01(i) * 5200
    tone({ type: 'triangle', from, to: from * 0.96, seconds: 0.1 + random01(i * 5) * 0.2, gain: 0.09, delay: shatter + 0.12 + random01(i * 3) * 0.95, pan: random01(i * 9) })
  }
  // 床へ落ち、転がって止まる
  for (const [i, delay] of [land, land + 0.3, land + 0.58, settle - 0.1].entries()) {
    tone({ from: 105 - i * 9, to: 34, seconds: 0.32, gain: 1 - i * 0.18, delay, pan: pan - i * 0.18 })
    burst({ filter: 'lowpass', from: 900, to: 220, seconds: 0.26, gain: 0.5 - i * 0.08, delay, pan: pan - i * 0.18 })
  }
  // 明滅の接触音と、関節を鳴らしながら立ち上がる音
  for (let at = settle, i = 0; at < stand; at += 0.24 + random01(i) * 0.3, i++) {
    burst({ filter: 'bandpass', from: 3400, q: 3, seconds: 0.03, gain: 0.22, delay: at })
    tone({ type: 'sawtooth', from: 100, seconds: 0.12, gain: 0.05, delay: at, lowpass: 1500 })
  }
  for (let i = 0; i < 13; i++) {
    const delay = rise + ((stand - rise) * (i + random01(i) * 0.7)) / 13
    burst({ filter: 'bandpass', from: 1500 + random01(i * 3) * 1300, to: 700, q: 7, attack: 0.001, seconds: 0.05, gain: 0.9, delay })
  }
  const climb = stand - rise
  tone({ type: 'sawtooth', from: 44, to: 92, attack: climb * 0.8, seconds: climb + 0.3, gain: 0.42, delay: rise, lowpass: 480 })
  tone({ type: 'sawtooth', from: 47, to: 97, attack: climb * 0.8, seconds: climb + 0.3, gain: 0.34, delay: rise, lowpass: 480 })
  burst({ filter: 'bandpass', from: 300, to: 900, q: 2, attack: climb * 0.85, seconds: climb + 0.2, gain: 0.45, delay: rise })
  // 立ちきると静まり、目が合った瞬間だけ短く息を吸う
  burst({ filter: 'bandpass', from: 600, to: 1700, q: 2.5, attack: 0.45, seconds: 0.6, gain: 0.4, delay: aware + 0.1 })
  // 飛びかかる瞬間は、溜めずに最大の音で始める
  const scream = blackout - lunge + 0.12
  for (const [from, to] of [[620, 1480], [655, 1390], [311, 742]] as const) {
    tone({ type: 'sawtooth', from, to, attack: 0.012, seconds: scream * 2, gain: 0.42, delay: lunge, lowpass: 5200 })
  }
  burst({ filter: 'bandpass', from: 1500, to: 3400, q: 0.6, attack: 0.008, seconds: scream * 2, gain: 1, delay: lunge })
  tone({ from: 95, to: 30, seconds: 0.7, gain: 1, delay: lunge })
  tone({ from: 80, to: 26, seconds: 0.9, gain: 1, delay: blackout })
}

function playDoorIntruder(graph: Graph): void {
  const { tone, burst } = graph
  const { unlock, open, enter, lunge, blackout } = TIMELINE.doorIntruder
  // 玄関のドアを引っ掻く
  for (let i = 0; i < 9; i++) {
    const delay = 0.1 + i * 0.35 + random01(i) * 0.12
    burst({ filter: 'bandpass', from: 2300 - random01(i * 3) * 700, to: 900, q: 5, attack: 0.05, seconds: 0.24, gain: 0.5, delay })
  }
  // 解錠し、蝶番を軋ませて開く
  click(graph, unlock, 0.9)
  click(graph, unlock + 0.13, 0.7)
  tone({ type: 'sawtooth', from: 58, to: 103, seconds: 1.5, attack: 0.3, gain: 0.2, delay: open, lowpass: 1400 })
  tone({ type: 'sawtooth', from: 311, to: 402, seconds: 1.3, attack: 0.5, gain: 0.05, delay: open + 0.1, lowpass: 1800 })
  // 引きずる足音
  for (let at = enter; at < lunge; at += 0.6) {
    tone({ from: 85, to: 42, seconds: 0.18, gain: 0.6, delay: at })
    burst({ filter: 'lowpass', from: 700, to: 300, attack: 0.1, seconds: 0.34, gain: 0.16, delay: at + 0.2 })
  }
  tone({ type: 'sawtooth', from: 41, to: 47, seconds: blackout - enter, attack: 1.5, gain: 0.25, delay: enter, lowpass: 260 })
  // 飛びかかる
  tone({ type: 'sawtooth', from: 240, to: 910, seconds: blackout - lunge + 0.1, attack: 0.1, gain: 0.3, delay: lunge, lowpass: 3600 })
  tone({ type: 'sawtooth', from: 257, to: 1190, seconds: blackout - lunge + 0.1, attack: 0.1, gain: 0.25, delay: lunge, lowpass: 3600 })
  burst({ filter: 'bandpass', from: 900, to: 2600, attack: 0.2, seconds: blackout - lunge + 0.1, gain: 0.5, delay: lunge })
  tone({ from: 90, to: 28, seconds: 0.8, gain: 1, delay: blackout })
}

function playTvShadow(graph: Graph): void {
  const { tone, burst } = graph
  const { lost, rise, reach, blackout } = TIMELINE.tvShadow
  tone({ type: 'sawtooth', from: 420, to: 32, seconds: 1.6, gain: 0.25, delay: lost, lowpass: 1500 })
  click(graph, rise + 0.6, 0.8)
  tone({ type: 'sawtooth', from: 34, to: 49, seconds: blackout - rise, attack: 3, gain: 0.45, delay: rise, lowpass: 240 })
  for (const pan of [-0.8, 0.8]) {
    burst({ filter: 'bandpass', from: 1500 + pan * 400, to: 700, q: 6, attack: 2, seconds: blackout - rise - 0.4, gain: 0.5, delay: rise + 0.4, pan })
  }
  tone({ type: 'sawtooth', from: 130, to: 780, seconds: blackout - reach, attack: 1, gain: 0.22, delay: reach, lowpass: 2600 })
  tone({ from: 80, to: 25, seconds: 1, gain: 1, delay: blackout })
}

function playErosionEnd(graph: Graph): void {
  const { blackout } = TIMELINE.erosion
  // 心拍が早まり、部屋が迫ってくる
  for (let at = 0, gap = 0.95; at < blackout; at += gap, gap = Math.max(gap * 0.86, 0.45)) {
    heartbeat(graph, 0.7, at)
  }
  graph.burst({ filter: 'lowpass', from: 160, to: 1800, attack: blackout - 0.3, seconds: blackout, gain: 0.6 })
  graph.tone({ type: 'sawtooth', from: 48, to: 96, attack: blackout - 0.3, seconds: blackout, gain: 0.35, lowpass: 420 })
}

function playMistakesEnd({ tone, burst }: Graph): void {
  const { blackout } = TIMELINE.mistakes
  tone({ from: 2900, to: 3350, attack: blackout - 0.3, seconds: blackout, gain: 0.12 })
  tone({ type: 'triangle', from: 196, to: 92, seconds: blackout, gain: 0.35 })
  tone({ type: 'triangle', from: 207, to: 95, seconds: blackout, gain: 0.35 })
  burst({ filter: 'bandpass', from: 500, to: 3000, attack: blackout - 0.4, seconds: blackout, gain: 0.35 })
}

function playSleep(graph: Graph): void {
  const { tone, burst } = graph
  const { tvOff, lampOff, lieDown, eyesClosed } = TIMELINE.sleep
  click(graph, tvOff, 0.5)
  tone({ from: 1800, to: 120, seconds: 0.22, gain: 0.08, delay: tvOff })
  click(graph, lampOff, 0.6)
  // 布団の衣擦れと、深い呼吸
  for (const at of [lieDown, lieDown + 0.7, lieDown + 1.5]) {
    burst({ filter: 'bandpass', from: 1300, to: 600, q: 0.7, attack: 0.2, seconds: 0.6, gain: 0.14, delay: at })
  }
  burst({ filter: 'bandpass', from: 420, to: 720, attack: 0.8, seconds: 1.3, gain: 0.12, delay: eyesClosed - 1.4 })
  burst({ filter: 'bandpass', from: 640, to: 320, attack: 0.3, seconds: 1.7, gain: 0.13, delay: eyesClosed })
}

export function createSoundManager(): SoundManager {
  let graph: Graph | null = null
  let nextHeartbeat = 0
  let nextCreak = 0

  const reportError = (error: unknown): void => console.error('音声を操作できませんでした', error)

  /** ブラウザは操作の前の再生を許さないため、最初の操作で AudioContext を作る。 */
  const unlock = (): void => {
    graph ??= createGraph(new AudioContext())
    if (graph.context.state === 'running') removeUnlock()
    else graph.context.resume().then(removeUnlock).catch(reportError)
  }
  const unlockEvents = ['pointerdown', 'keydown', 'click'] as const
  const removeUnlock = (): void => {
    for (const type of unlockEvents) window.removeEventListener(type, unlock, true)
  }
  for (const type of unlockEvents) window.addEventListener(type, unlock, true)

  // 裏に回ると番組の進行も止まるため、音も一緒に止める
  const handleVisibility = (): void => {
    if (!graph) return
    const change = document.hidden ? graph.context.suspend() : graph.context.resume()
    change.catch(reportError)
  }
  document.addEventListener('visibilitychange', handleVisibility)

  const updateTv = (g: Graph, time: number, atmosphere: Atmosphere, distorted: boolean): void => {
    const onAir = atmosphere.signal === 'on'
    const normal = onAir && !distorted
    const { phraseSeconds, syllableRate } = ANCHOR_MOTION
    const level = normal ? speechLevel(time) : 0
    const index = Math.floor(time * syllableRate)
    const syllable = (time * syllableRate) % 1
    const vowel = VOWELS[Math.floor(random01(index) * VOWELS.length)]
    for (const [i, formant] of g.formants.entries()) glide(g, formant.frequency, vowel[i], 0.02)
    // 文の終わりへ向かって声が下がる
    const phrase = (time % phraseSeconds) / phraseSeconds
    glide(g, g.throat.frequency, 134 - phrase * 30 + random01(index * 1.7) * 14, 0.03)
    glide(g, g.voice.gain, level * SOUND.voice)
    const consonant = syllable < 0.22 && random01(index * 2.3) > 0.45 && speechLevel(time + 0.05) > 0
    glide(g, g.breath.gain, normal && consonant ? SOUND.voice * 0.08 : 0, 0.008)

    // 画面のメーターが振れた瞬間にだけ鳴る。逆再生らしく、膨らんでから断ち切る
    const bars = onAir && distorted ? audioMeter(time, true) : []
    const peak = bars.length > 0 ? bars.reduce((sum, bar) => sum + bar, 0) / bars.length : 0
    const swell = 0.25 + 0.75 * ((time * 3.3) % 1) ** 2
    glide(g, g.distortion.gain, peak * swell * SOUND.distortion, 0.006)
    glide(g, g.reversed.frequency, 52 + random01(Math.floor(time * 3.3)) * 70 + ((time * 3.3) % 1) * 40, 0.02)
    glide(g, g.drone.gain, peak > 0 ? SOUND.drone : 0, 0.02)
    glide(g, g.snow.gain, atmosphere.signal === 'lost' ? SOUND.static : 0, 0.02)
  }

  const updateRoom = (g: Graph, time: number, state: Readonly<GameState>): void => {
    const now = g.context.currentTime
    const { haunts, scars } = state.damage
    const over = state.phase === 'gameover' || state.phase === 'cleared'
    const has = (haunt: string): boolean => !over && haunts.some(({ outcome }) => outcome.haunt === haunt)
    glide(g, g.room.gain, SOUND.roomTone * (over ? 0.4 : 1), 0.5)
    glide(g, g.hum.gain, has('surroundHum') ? SOUND.surroundHum * (0.7 + 0.3 * Math.sin(time * 0.8)) : 0, 0.4)
    // 風に乗って聞こえたり消えたりする遠いサイレン
    glide(g, g.siren.gain, !over && scars.length > 0 ? SOUND.siren * (0.6 + 0.4 * Math.sin(time * 0.35)) : 0, 0.8)
    glide(g, g.sirenTone.frequency, 430 + 110 * Math.sin(time * 0.75), 0.05)

    if (state.phase === 'dying' || over) return
    if (has('redDarkness') && now >= nextHeartbeat) {
      nextHeartbeat = now + 1.15
      heartbeat(g, SOUND.heartbeat)
    }
    if (haunts.length >= 2 && now >= nextCreak) {
      if (nextCreak > 0) {
        const pan = Math.random() < 0.5 ? -0.8 : 0.8
        g.tone({ type: 'sawtooth', from: 90, to: 128, attack: 0.2, seconds: 0.7, gain: 0.07, pan, lowpass: 900 })
      }
      nextCreak = now + 7 + Math.random() * 8
    }
  }

  return {
    update(elapsedSeconds, state, atmosphere, distorted) {
      if (!graph || graph.context.state !== 'running') return
      const time = Math.max(elapsedSeconds, 0)
      updateTv(graph, time, atmosphere, distorted)
      updateRoom(graph, time, state)
    },
    play(event, state) {
      if (!graph) return
      const { tone, burst } = graph
      switch (event) {
        case 'reset':
          graph.stopEffects()
          nextHeartbeat = 0
          nextCreak = 0
          break
        case 'correct':
          burst({ filter: 'bandpass', from: 3800, to: 500, seconds: 0.35, gain: 0.3 })
          tone({ from: 523, seconds: 0.5, gain: 0.14, delay: 0.08 })
          tone({ from: 784, seconds: 0.8, gain: 0.12, delay: 0.2 })
          break
        case 'mistake':
          tone({ type: 'triangle', from: 155, to: 98, seconds: 0.45, gain: 0.4 })
          tone({ type: 'triangle', from: 164, to: 101, seconds: 0.45, gain: 0.4 })
          break
        case 'world':
          // 遠い地鳴り
          tone({ from: 58, to: 27, attack: 0.5, seconds: 3.4, gain: 0.9 })
          burst({ filter: 'lowpass', from: 260, to: 70, attack: 0.7, seconds: 3.6, gain: 0.8, pan: 0.5 })
          break
        case 'erode':
          burst({ filter: 'bandpass', from: 300, to: 2400, q: 2, attack: 1, seconds: 1.15, gain: 0.45 })
          tone({ type: 'sawtooth', from: 73, to: 55, delay: 1.05, seconds: 1.8, gain: 0.4, lowpass: 500 })
          tone({ type: 'sawtooth', from: 77.5, to: 58, delay: 1.05, seconds: 1.8, gain: 0.4, lowpass: 500 })
          break
        case 'dying':
          graph.stopEffects()
          if (state.ending === 'windowIntruder') playWindowIntruder(graph)
          else if (state.ending === 'doorIntruder') playDoorIntruder(graph)
          else if (state.ending === 'tvShadow') playTvShadow(graph)
          else if (state.ending === 'erosion') playErosionEnd(graph)
          else playMistakesEnd(graph)
          break
        case 'finished':
          for (const [i, from] of [392, 330, 262].entries()) tone({ from, seconds: 1.8, gain: 0.1, delay: i * 0.45 })
          break
        case 'sleep':
          playSleep(graph)
          break
      }
    },
    dispose() {
      removeUnlock()
      document.removeEventListener('visibilitychange', handleVisibility)
      graph?.context.close().catch(reportError)
      graph = null
    },
  }
}
