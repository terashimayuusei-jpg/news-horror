import type { HauntId, WorldOmen } from '../anomaly/anomalies.ts'
import { type Atmosphere, ESCALATION, hasOmen, TIMELINE } from '../anomaly/escalation.ts'
import { ANCHOR_MOTION, ANOMALY_TIMING } from '../broadcast/broadcastConfig.ts'
import { cutAt, smooth } from '../broadcast/kit.ts'
import type { SceneId } from '../broadcast/newsFeed.ts'
import { cardLevel, type InterludeKind } from '../broadcast/titleCards.ts'
import { audioMeter, type BroadcastFrame, intrusionLevel, isVoiceReplaced, KNOCK_TIMES, speechLevel, type TvEffect, whisperLevel } from '../broadcast/tvCanvas.ts'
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
  /** 中継現場の環境音と、映像の異変に付く現場の音 */
  fieldAmbience: 0.05,
  relay: 0.55,
  /** オープニング・アイキャッチ・エンディングの音楽 */
  jingle: 0.5,
  /** 受信途絶の砂嵐 */
  static: 0.05,
  /** 効果音全体 */
  effects: 0.9,
  /** 侵食で部屋に残る音 */
  heartbeat: 0.32,
  surroundHum: 0.07,
  /** 遠方被害の後に聞こえるサイレン */
  siren: 0.02,
  /** ANM-06・28 の後に鳴り続ける、近い防災無線のサイレン（siren に対する倍率） */
  riverSiren: 2.2,
  /** ANM-12: 遅れて重なる、もう1人の声（voice に対する倍率） */
  twinVoice: 0.8,
  /** 解説者の声の高さ（キャスターに対する比率） */
  commentatorPitch: 0.8,
  /** ANM-11 の後に TV へ残るノイズ */
  interference: 0.03,
  /** ANM-18 の後、窓の外から聞こえ続ける大勢の声 */
  crowd: 0.05,
  /** 背後の息遣いと、部屋に落ちる水滴 */
  breath: 0.3,
  drip: 0.35,
  /** ANM-27 のノックと、ANM-28 の警報。ANM-30 の歓声は拍手・笑い声・音楽をまとめた倍率 */
  knock: 0.9,
  alarm: 0.15,
  cheer: 2.4,
  /** ANM-29 の囁き。whisperEar は放置後に耳元で鳴る大きさ */
  whisper: 0.9,
  whisperEar: 0.4,
  /** ANM-25 の後、ベッドの下から聞こえる息と衣擦れ */
  underBed: 0.3,
  /** ANM-30 の後、窓の外から戻ってくる笑い声 */
  laughter: 0.1,
} as const

/** 中継現場ごとの空気の音。中心の高さ（Hz）と、大きさの倍率。 */
const FIELD_AMBIENCE: Readonly<Record<SceneId, readonly [frequency: number, level: number]>> = {
  cityNight: [420, 0.7],
  office: [380, 0.7],
  shoppingStreet: [2600, 0.8],
  residential: [2300, 0.9],
  park: [600, 0.5],
  highway: [320, 1.3],
  river: [900, 1.3],
  station: [520, 0.6],
}

/** 声に聞こえるための母音の共鳴（Hz）。あ・い・う・え・お */
const VOWELS = [
  [730, 1090, 2440],
  [270, 2290, 3010],
  [300, 1200, 2240],
  [530, 1840, 2480],
  [500, 840, 2410],
] as const

export interface SoundManager {
  update(elapsedSeconds: number, state: Readonly<GameState>, atmosphere: Atmosphere, frame: BroadcastFrame): void
  play(event: GameEvent, state: Readonly<GameState>): void
  dispose(): void
}

function random01(n: number): number {
  const v = Math.sin(n * 78.233) * 43758.5453
  return v - Math.floor(v)
}

/** room は自室で鳴る効果音、tv は TV のスピーカーから流れる中継の音。 */
type Bus = 'room' | 'tv'

interface ToneOptions {
  bus?: Bus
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
  bus?: Bus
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
  const gain = (value: number, output: AudioNode | AudioParam): GainNode => {
    const node = context.createGain()
    node.gain.value = value
    if (output instanceof AudioParam) node.connect(output)
    else node.connect(output)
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
  // もう1人のキャスターの声は、同じ声を遅らせて作る
  const twinVoice = gain(0, tv)
  const lag = context.createDelay(1)
  lag.delayTime.value = ANOMALY_TIMING.twinLag
  voice.connect(lag)
  lag.connect(twinVoice)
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
  // ANM-28: うなりを生む2つの音による警報。実在の警報音には似せない
  const alarm = gain(0, tv)
  const alarmTones = [0.2, 0.16].map((level) => oscillator('sawtooth', 400, filter('lowpass', 1900, 0.8, gain(level * 5, alarm))))

  // 声帯を使わない囁き。息の雑音を母音の共鳴にだけ通し、TV と耳元の両方へ送る
  const whisperTv = gain(0, tv)
  const earSide = panner(0, master)
  const whisperEar = gain(0, earSide)
  const whisperFormants = [1, 0.8, 0.5].map((level, i) => {
    const output = gain(level * 2.4, whisperTv)
    output.connect(whisperEar)
    const formant = filter('bandpass', VOWELS[0][i], 6, output)
    loop(white, formant)
    return formant
  })

  const drone = gain(0, tv)
  for (const frequency of [183, 261.7, 431.1, 632.9]) oscillator('triangle', frequency, drone)

  // 中継現場の環境音
  const field = gain(0, tv)
  const fieldTone = filter('bandpass', 500, 0.5, field)
  loop(white, fieldTone)

  const snow = gain(0, tv)
  loop(white, filter('highpass', 900, 0.5, snow))

  // 部屋に残る異常
  const hum = gain(0, master)
  oscillator('sawtooth', 55, filter('lowpass', 210, 2, panner(-0.9, hum)))
  oscillator('sawtooth', 57.3, filter('lowpass', 210, 2, panner(0.9, hum)))
  const siren = gain(0, reverb)
  const sirenTone = oscillator('triangle', 420, filter('lowpass', 620, 0.7, siren))

  // 窓越しの、聞き取れない大勢の声
  const crowd = gain(0, panner(0.55, reverb))
  for (const [i, [low, high]] of VOWELS.entries()) {
    const chatter = gain(0.5, filter('lowpass', 1100, 0.5, crowd))
    loop(white, filter('bandpass', low, 7, chatter))
    loop(white, filter('bandpass', high * 0.6, 9, chatter))
    oscillator('sine', 2.3 + i * 0.83, gain(0.45, chatter.gain))
  }

  // 効果音。リトライ時に鳴り残らないよう、すべて控えておく
  const effects = gain(SOUND.effects, master)
  effects.connect(reverb)
  const buses: Record<Bus, GainNode> = { room: effects, tv: gain(SOUND.relay, tv) }
  const active = new Map<AudioScheduledSourceNode, Bus>()
  const playOnce = (
    source: AudioScheduledSourceNode,
    bus: Bus,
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
    active.set(source, bus)
    source.onended = () => {
      active.delete(source)
      for (const node of [source, ...tail]) node.disconnect()
    }
  }
  const tone = (options: ToneOptions): void => {
    const { bus = 'room', type = 'sine', from, to = from, delay = 0, seconds, pan = 0, lowpass = 12000 } = options
    const at = context.currentTime + delay
    const source = context.createOscillator()
    source.type = type
    source.frequency.setValueAtTime(from, at)
    source.frequency.exponentialRampToValueAtTime(to, at + seconds)
    const output = panner(pan, buses[bus])
    const envelope = gain(0, output)
    const tilt = filter('lowpass', lowpass, 0.7, envelope)
    playOnce(source, bus, tilt, [tilt, envelope, output], envelope, options)
  }
  const burst = (options: BurstOptions): void => {
    const { bus = 'room', from, to = from, q = 1, delay = 0, seconds, pan = 0 } = options
    const at = context.currentTime + delay
    const source = context.createBufferSource()
    source.buffer = white
    source.loop = true
    const output = panner(pan, buses[bus])
    const envelope = gain(0, output)
    const band = filter(options.filter, from, q, envelope)
    band.frequency.setValueAtTime(from, at)
    band.frequency.exponentialRampToValueAtTime(to, at + seconds)
    playOnce(source, bus, band, [band, envelope, output], envelope, options)
  }
  /** bus を省くと、すべての効果音を止める。 */
  const stopEffects = (only?: Bus): void => {
    for (const [source, bus] of active) if (only === undefined || bus === only) source.stop()
  }

  return {
    context, room, tv, alarm, alarmTones, whisperTv, whisperEar, whisperFormants, earSide, voice, formants, throat, breath, twinVoice, crowd, distortion, reversed, drone, field, fieldTone, snow, hum, siren, sirenTone,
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

/** 爪の先で窓ガラスを叩く、硬く小さい音。 */
function knockGlass({ tone, burst }: Graph, delay: number, gain: number): void {
  const pan = 0.6
  tone({ type: 'triangle', from: 1240, to: 980, seconds: 0.09, gain: gain * 0.5, delay, pan })
  tone({ from: 310, to: 240, seconds: 0.13, gain, delay, pan })
  burst({ filter: 'bandpass', from: 2900, q: 4, attack: 0.001, seconds: 0.05, gain: gain * 0.8, delay, pan })
}

function playWindowPeeper(graph: Graph): void {
  const { tone, burst } = graph
  const { knocks, flicker, appear, press, blackout } = TIMELINE.windowPeeper
  const pan = 0.6
  for (const [i, delay] of knocks.entries()) knockGlass(graph, delay, i < 3 ? 0.45 : 0.75)
  click(graph, flicker, 0.7)
  tone({ from: 70, to: 31, seconds: 1.6, gain: 0.9, delay: appear })
  tone({ type: 'sawtooth', from: 40, to: 66, attack: blackout - appear - 0.4, seconds: blackout - appear, gain: 0.35, delay: appear, lowpass: 320 })
  // 掌と頬がガラスを擦る
  tone({ type: 'sawtooth', from: 870, to: 1240, attack: 0.2, seconds: 0.7, gain: 0.07, delay: press, pan, lowpass: 3000 })
  tone({ type: 'sawtooth', from: 640, to: 910, attack: 0.3, seconds: 0.9, gain: 0.06, delay: press + 0.5, pan, lowpass: 2600 })
  // ガラス越しの息が、次第に近くなる
  for (const [i, delay] of [appear + 0.5, press + 0.7, press + 1.5].entries()) {
    burst({ filter: 'bandpass', from: 700, to: 420, q: 1.5, attack: 0.3, seconds: 0.8, gain: 0.25 + i * 0.2, delay, pan: pan - i * 0.2 })
  }
  for (const from of [410, 437, 466]) {
    tone({ type: 'sawtooth', from, to: from * 2.1, attack: 0.7, seconds: 1.1, gain: 0.14, delay: blackout - 0.8, lowpass: 3200 })
  }
  tone({ from: 90, to: 28, seconds: 0.9, gain: 1, delay: blackout - 0.05 })
}

function playDoorIntruder(graph: Graph): void {
  const { tone, burst } = graph
  const { unlock, open, enter, lunge, blackout } = TIMELINE.doorIntruder
  // 廊下の足音が玄関の前で止まり、鍵穴に金属が当たる
  for (let i = 0; i < 4; i++) {
    tone({ from: 96, to: 48, seconds: 0.16, gain: 0.35 + i * 0.12, delay: 0.1 + i * 0.5 })
    burst({ filter: 'bandpass', from: 1500, to: 700, seconds: 0.09, gain: 0.12 + i * 0.05, delay: 0.1 + i * 0.5 })
  }
  for (let i = 0; i < 8; i++) {
    const delay = 2.35 + i * 0.12 + random01(i) * 0.06
    burst({ filter: 'bandpass', from: 3200 + random01(i * 3) * 1800, q: 8, attack: 0.001, seconds: 0.05, gain: 0.5, delay })
    tone({ type: 'triangle', from: 2100 + random01(i * 5) * 900, seconds: 0.05, gain: 0.05, delay })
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

/** 首の後ろで吐かれる、冷たい息。 */
function breatheBehind({ burst }: Graph, gain: number, delay = 0): void {
  const pan = 0.35
  burst({ filter: 'bandpass', from: 520, to: 900, q: 1.2, attack: 0.7, seconds: 0.95, gain: gain * 0.6, delay, pan })
  burst({ filter: 'bandpass', from: 1100, to: 430, q: 0.9, attack: 0.25, seconds: 1.9, gain, delay: delay + 1.05, pan: -pan })
}

/** 水溜まりへ落ちる一滴。 */
function dripOnFloor({ tone, burst }: Graph, gain: number, seed: number): void {
  const from = 620 + random01(seed) * 260
  tone({ from, to: from * 2.1, attack: 0.004, seconds: 0.09, gain, pan: 0.1 })
  tone({ from: from * 1.5, to: from * 2.6, attack: 0.004, seconds: 0.06, gain: gain * 0.5, delay: 0.07, pan: 0.1 })
  burst({ filter: 'highpass', from: 2600, seconds: 0.03, gain: gain * 0.25, pan: 0.1 })
}

/** 木の扉を拳で叩く音。 */
function knockDoor({ tone, burst }: Graph, gain: number, delay = 0, bus: Bus = 'room'): void {
  tone({ bus, from: 215, to: 128, attack: 0.002, seconds: 0.16, gain, delay })
  tone({ bus, type: 'triangle', from: 460, to: 330, attack: 0.001, seconds: 0.07, gain: gain * 0.5, delay })
  burst({ bus, filter: 'bandpass', from: 1250, to: 640, q: 1.6, attack: 0.001, seconds: 0.06, gain: gain * 0.8, delay })
}

interface LaughOptions {
  bus?: Bus
  gain: number
  /** 声の高さ（Hz） */
  pitch: number
  delay?: number
  pan?: number
  lowpass?: number
}

/** 「は、は、は」と下がっていく1人分の笑い声。 */
function laugh({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0, lowpass = 1700 }: LaughOptions): void {
  const count = 5 + Math.floor(random01(pitch) * 3)
  for (let i = 0; i < count; i++) {
    const at = delay + i * (0.15 + random01(pitch * 3) * 0.03)
    const level = gain * (1 - (i / count) * 0.55)
    const from = pitch * (1.18 - i * 0.05)
    tone({ bus, type: 'sawtooth', from, to: from * 0.84, attack: 0.02, seconds: 0.12, gain: level * 0.5, delay: at, pan, lowpass })
    burst({ bus, filter: 'bandpass', from: 860, to: 700, q: 4, attack: 0.02, seconds: 0.11, gain: level, delay: at, pan })
  }
}

/** 季節外れのウグイス。 */
function warble({ tone }: Graph, gain: number, delay = 0, bus: Bus = 'room', pan = 0): void {
  tone({ bus, from: 1580, attack: 0.5, seconds: 0.95, gain, delay, pan })
  for (const [i, [from, to]] of [[2900, 2300], [2200, 3300], [3200, 1900]].entries()) {
    tone({ bus, from, to, attack: 0.02, seconds: 0.13, gain: gain * 1.2, delay: delay + 0.95 + i * 0.13, pan })
  }
}

/** 異変の進み方に合わせて、番組のマイクが拾う音。at は異変が現れてからの秒数。本文の異変は1文（GAME.pageSeconds）で流れ去るため、早めに鳴らし始める。 */
interface RelayCue {
  at: number
  play(graph: Graph): void
}

const every = (from: number, to: number, step: number, play: (graph: Graph, index: number) => void): RelayCue[] =>
  Array.from({ length: Math.max(Math.ceil((to - from) / step), 0) }, (_, i) => ({ at: from + i * step, play: (graph) => play(graph, i) }))

/** ANM-19 で流れる、眠りを誘う調子外れのオルゴール（Hz） */
const LULLABY = [659, 523, 587, 392, 440, 523, 494, 392] as const

/** ANM-30 で流れる、跳ねるような行進曲（Hz）。0 は休符 */
const MARCH = [523, 659, 784, 659, 880, 784, 659, 0, 587, 698, 880, 698, 988, 880, 784, 0] as const

/** 番組の音楽の1音。鐘に近い音色で、低い音を薄く重ねる。 */
function chime({ tone }: Graph, from: number, seconds: number, gain: number): void {
  const level = gain * SOUND.jingle
  tone({ bus: 'tv', type: 'triangle', from, attack: 0.008, seconds, gain: level })
  tone({ bus: 'tv', from: from * 2, attack: 0.004, seconds: seconds * 0.6, gain: level * 0.35 })
  tone({ bus: 'tv', type: 'sawtooth', from: from / 2, attack: 0.03, seconds, gain: level * 0.3, lowpass: 900 })
}

const melody = (notes: readonly (readonly [at: number, frequency: number, seconds: number])[], gain: number): RelayCue[] =>
  notes.map(([at, frequency, seconds]) => ({ at, play: (graph) => chime(graph, frequency, seconds, gain) }))

/** ニュース以外のパートの音楽（パートが始まってからの秒数と Hz）。実在の番組の曲には似せない */
const JINGLES: Readonly<Record<InterludeKind, readonly RelayCue[]>> = {
  opening: melody([
    [0.1, 294, 0.7], [0.4, 440, 0.7], [0.7, 392, 0.7], [1, 587, 1.4], [1.6, 523, 0.7], [1.9, 440, 0.7], [2.2, 494, 0.8],
    [2.6, 370, 2.4], [2.6, 587, 2.4], [2.6, 440, 2.4],
  ], 0.4),
  eyecatch: melody([[0.1, 440, 0.8], [0.35, 587, 0.8], [0.6, 494, 0.8], [0.95, 370, 2], [0.95, 587, 2]], 0.36),
  ending: melody([[0.2, 587, 1.4], [1.1, 494, 1.4], [2, 440, 1.4], [2.9, 392, 1.6], [4, 294, 3.2], [4, 370, 3.2], [4, 440, 3.2]], 0.22),
}

const RELAY_CUES: Partial<Record<TvEffect, readonly RelayCue[]>> = {
  // 予想表が出ると空気が焼け、鉛の粒が屋上を打つ
  heatForecast: [
    ...every(0.6, 16, 2.4, ({ burst }, i) =>
      burst({ bus: 'tv', filter: 'highpass', from: 2600, to: 3600, attack: 1.1, seconds: 2.3, gain: 0.07 + i * 0.015 }),
    ),
    ...every(2, 17, 0.46, ({ tone, burst }, i) => {
      const delay = random01(i * 3) * 0.4
      const from = 520 + random01(i) * 380
      tone({ bus: 'tv', type: 'triangle', from, to: from * 0.8, attack: 0.001, seconds: 0.14, gain: 0.12 + i * 0.006, delay })
      burst({ bus: 'tv', filter: 'bandpass', from: 1900, q: 3, attack: 0.001, seconds: 0.03, gain: 0.25, delay })
    }),
  ],
  // 鍵・鞄を置く音・椅子の軋み。中継のはずが、この部屋で立てた音をなぞる
  roomReport: [
    {
      at: 1,
      play({ tone, burst }) {
        for (const delay of [0, 0.15]) burst({ bus: 'tv', filter: 'bandpass', from: 2700, q: 4, attack: 0.001, seconds: 0.04, gain: 0.6, delay })
        tone({ bus: 'tv', from: 230, to: 176, seconds: 0.22, gain: 0.5, delay: 0.9 })
      },
    },
    {
      at: 2.8,
      play({ tone, burst }) {
        tone({ bus: 'tv', from: 240, to: 178, seconds: 0.16, gain: 0.7 })
        burst({ bus: 'tv', filter: 'lowpass', from: 1300, to: 400, attack: 0.01, seconds: 0.2, gain: 0.5 })
      },
    },
    { at: 4, play: ({ tone }) => tone({ bus: 'tv', type: 'sawtooth', from: 190, to: 262, attack: 0.15, seconds: 0.5, gain: 0.12, lowpass: 1300 }) },
    ...every(4.8, 17, 2.6, ({ burst }, i) => {
      burst({ bus: 'tv', filter: 'bandpass', from: 600, to: 940, q: 1.4, attack: 0.6, seconds: 0.9, gain: 0.15 + i * 0.07 })
      burst({ bus: 'tv', filter: 'bandpass', from: 880, to: 470, q: 1.4, attack: 0.25, seconds: 1.2, gain: 0.18 + i * 0.07, delay: 1 })
    }),
  ],
  // 呼び込みの鐘の向こうで、火が爆ぜ、内側から扉が叩かれる
  burntBuilding: [
    ...every(1.6, 16, 4.6, ({ tone }) => {
      for (let k = 0; k < 9; k++) for (const from of [1567, 2637]) tone({ bus: 'tv', type: 'triangle', from, attack: 0.002, seconds: 0.3, gain: 0.06, delay: k * 0.11 })
    }),
    ...every(3, 17, 0.6, ({ burst }, i) => {
      for (let k = 0; k < 2; k++) burst({ bus: 'tv', filter: 'bandpass', from: 1400 + random01(i * 5 + k) * 2400, q: 3, attack: 0.001, seconds: 0.025, gain: 0.35, delay: random01(i * 9 + k) * 0.6 })
    }),
    ...every(3, 17, 1.15, ({ tone }, i) => {
      for (let k = 0; k < 4; k++) tone({ bus: 'tv', from: 220 + random01(i + k) * 40, to: 172, attack: 0.003, seconds: 0.12, gain: 0.16 + i * 0.025, delay: random01(i * 7 + k) * 1.1 })
    }),
  ],
  // 川の中継に、寄せる波・蝉・ウグイスが同時に入る
  brokenSeason: [
    ...every(1, 15, 4.2, ({ burst }) => burst({ bus: 'tv', filter: 'bandpass', from: 420, to: 1500, q: 0.5, attack: 2, seconds: 4, gain: 0.3 })),
    ...every(2, 17, 1.5, ({ burst }) => {
      for (let k = 0; k < 14; k++) burst({ bus: 'tv', filter: 'bandpass', from: 4400, q: 9, attack: 0.03, seconds: 0.085, gain: 0.2, delay: k * 0.1 })
    }),
    ...every(3, 17, 4.4, (graph) => warble(graph, 0.13, 0, 'tv')),
  ],
  // 住人の足音に、少し遅れてもう1人分が重なる。立ち止まっても、片方だけ歩き続ける
  secondTenant: [
    ...every(0.8, 17, 0.62, ({ tone, burst }, i) => {
      const step = (gain: number, from: number, delay: number): void => {
        tone({ bus: 'tv', from, to: 172, attack: 0.004, seconds: 0.11, gain, delay })
        burst({ bus: 'tv', filter: 'bandpass', from: 700, to: 420, attack: 0.004, seconds: 0.07, gain: gain * 0.5, delay })
      }
      if (i % 9 < 6) step(0.35, 250, 0)
      if (i > 2) step(0.26, 208, 0.21)
    }),
    ...every(3.6, 17, 3.2, ({ burst }) => {
      burst({ bus: 'tv', filter: 'bandpass', from: 560, to: 900, q: 1.4, attack: 0.7, seconds: 1, gain: 0.22 })
      burst({ bus: 'tv', filter: 'bandpass', from: 820, to: 440, q: 1.4, attack: 0.3, seconds: 1.4, gain: 0.25, delay: 1.2 })
    }),
  ],
  doorKnock: KNOCK_TIMES.map((at) => ({ at, play: (graph) => knockDoor(graph, SOUND.knock, 0, 'tv') })),
  // 拍手・笑い声・行進曲。原稿の声は聞こえない
  cheerfulMourning: [
    ...every(ANOMALY_TIMING.cheerDelay, ANOMALY_TIMING.audioEnd, 0.5, ({ burst }, i) => {
      for (let k = 0; k < 9; k++) {
        burst({ bus: 'tv', filter: 'bandpass', from: 1000 + random01(i * 11 + k) * 1500, q: 1.6, attack: 0.001, seconds: 0.035, gain: 0.32 * SOUND.cheer, delay: random01(i * 13 + k * 3) * 0.5 })
      }
    }),
    ...every(ANOMALY_TIMING.cheerDelay + 0.6, ANOMALY_TIMING.audioEnd - 0.8, 0.85, (graph, i) =>
      laugh(graph, { bus: 'tv', gain: 0.3 * SOUND.cheer, pitch: 190 + random01(i * 3) * 190, delay: random01(i * 5) * 0.4 }),
    ),
    ...every(ANOMALY_TIMING.cheerDelay, ANOMALY_TIMING.audioEnd, 0.21, ({ tone }, i) => {
      const from = MARCH[i % MARCH.length]
      if (from > 0) tone({ bus: 'tv', type: 'square', from, attack: 0.005, seconds: 0.17, gain: 0.055 * SOUND.cheer, lowpass: 2600 })
      if (i % 2 === 0) tone({ bus: 'tv', type: 'triangle', from: i % 4 === 0 ? 262 : 196, attack: 0.004, seconds: 0.15, gain: 0.14 * SOUND.cheer })
    }),
  ],
  // 照明が落ちる接触音と、マイクに近すぎる息
  studioGhost: [
    ...[ANOMALY_TIMING.ghostAppear, ANOMALY_TIMING.ghostTouch].map((at) => ({
      at: at - ANOMALY_TIMING.ghostFlickerSeconds / 2,
      play({ tone, burst }: Graph) {
        burst({ bus: 'tv', filter: 'bandpass', from: 3000, q: 2, attack: 0.001, seconds: 0.07, gain: 0.8 })
        tone({ bus: 'tv', type: 'sawtooth', from: 200, seconds: 0.45, gain: 0.25, lowpass: 1600 })
        burst({ bus: 'tv', filter: 'bandpass', from: 2400, q: 2, attack: 0.001, seconds: 0.06, gain: 0.7, delay: 0.43 })
      },
    })),
    ...every(ANOMALY_TIMING.ghostTouch + 1, 17, 3.1, ({ burst }) =>
      burst({ bus: 'tv', filter: 'bandpass', from: 950, to: 460, q: 1.3, attack: 0.5, seconds: 1.8, gain: 0.4 }),
    ),
  ],
  // うなりを伴う高い耳鳴りが、視線とともに強まる
  stareAnchor: every(ANOMALY_TIMING.stareDelay, 17, 2, ({ tone }, i) => {
    for (const from of [1180, 1187]) tone({ bus: 'tv', from, attack: 1.1, seconds: 2.4, gain: Math.min(0.02 + i * 0.012, 0.08) })
  }),
  // 机に滴る水
  soakedAnchor: every(0.8, 17.6, 0.72, ({ tone }, i) => {
    const from = 760 + random01(i * 3) * 420
    tone({ bus: 'tv', from, to: from * 1.9, attack: 0.003, seconds: 0.07, gain: 0.2 + random01(i) * 0.15, delay: random01(i * 7) * 0.5 })
  }),
  // 声に被さる、ごく弱い信号音。放送は何事もなく続く
  censoredAnchor: every(1.5, 17, 4.2, ({ tone }) => tone({ bus: 'tv', from: 1000, attack: 0.02, seconds: 0.5, gain: 0.05 })),
  // 見出しが書き換わる音と、どこかの玄関の錠が回る音
  namedWarning: [
    ...every(ANOMALY_TIMING.headlineDelay, ANOMALY_TIMING.headlineDelay + ANOMALY_TIMING.headlineSeconds, 0.07, ({ burst }, i) =>
      burst({ bus: 'tv', filter: 'bandpass', from: 1700 + random01(i) * 2200, q: 5, attack: 0.001, seconds: 0.04, gain: 0.6 }),
    ),
    ...every(6, 17, 3.6, ({ tone, burst }) => {
      for (const delay of [0, 0.16]) {
        burst({ bus: 'tv', filter: 'bandpass', from: 2500, q: 3, attack: 0.001, seconds: 0.04, gain: 0.8, delay })
        tone({ bus: 'tv', type: 'triangle', from: 380, to: 230, seconds: 0.07, gain: 0.4, delay })
      }
    }),
  ],
  // 地鳴りが先に届き、揺れる物が鳴る
  futureDisaster: every(3, 17, 3.4, ({ tone, burst }, i) => {
    tone({ bus: 'tv', type: 'sawtooth', from: 176, to: 190, attack: 1.4, seconds: 3, gain: 0.1 + i * 0.03, lowpass: 420 })
    for (let k = 0; k < 7; k++) {
      burst({ bus: 'tv', filter: 'bandpass', from: 2300 + random01(i * 9 + k) * 1500, q: 9, attack: 0.001, seconds: 0.04, gain: 0.12 + i * 0.05, delay: 1 + k * 0.13 })
    }
  }),
  // 誰もいない通りに、人の声だけが増えていく
  impossibleStat: every(1, 17, 0.42, ({ burst }, i) => {
    const voices = 1 + Math.floor(i / 9)
    for (let k = 0; k < voices; k++) {
      const [low] = VOWELS[Math.floor(random01(i * 5 + k) * VOWELS.length)]
      burst({ bus: 'tv', filter: 'bandpass', from: low, to: low * 0.86, q: 7, attack: 0.08, seconds: 0.3, gain: 0.28, delay: random01(i + k * 3) * 0.3 })
    }
  }),
  endlessBroadcast: every(1.6, 17, 0.95, ({ tone }, i) => {
    const from = LULLABY[i % LULLABY.length] * (1 - i * 0.006)
    tone({ bus: 'tv', type: 'triangle', from, seconds: 1.5, gain: 0.09 })
    tone({ bus: 'tv', from: from * 3.01, seconds: 0.5, gain: 0.025 })
  }),
  // 閃光の後、遅れて届く爆風と長い轟き
  mushroomCloud: [
    { at: ANOMALY_TIMING.blastDelay, play: ({ tone }) => tone({ bus: 'tv', from: 3100, to: 2700, seconds: 1.4, gain: 0.12 }) },
    {
      at: ANOMALY_TIMING.blastDelay + 1.1,
      play({ tone, burst }) {
        burst({ bus: 'tv', filter: 'lowpass', from: 3200, to: 260, attack: 0.02, seconds: 4, gain: 1 })
        burst({ bus: 'tv', filter: 'bandpass', from: 340, to: 210, q: 0.6, attack: 1.2, seconds: 12, gain: 0.9 })
        tone({ bus: 'tv', type: 'sawtooth', from: 210, to: 172, attack: 0.03, seconds: 3, gain: 0.4, lowpass: 600 })
      },
    },
  ],
  // 落ちるほど低く、大きくなる唸り
  meteor: [
    {
      at: 0.4,
      play({ tone, burst }) {
        const seconds = ANOMALY_TIMING.meteorSeconds - 0.4
        burst({ bus: 'tv', filter: 'bandpass', from: 700, to: 260, q: 0.6, attack: seconds * 0.96, seconds, gain: 1 })
        tone({ bus: 'tv', from: 1500, to: 240, attack: seconds * 0.8, seconds, gain: 0.12 })
        tone({ bus: 'tv', type: 'sawtooth', from: 176, to: 214, attack: seconds * 0.95, seconds, gain: 0.22, lowpass: 500 })
      },
    },
    { at: ANOMALY_TIMING.meteorSeconds, play: ({ burst }) => burst({ bus: 'tv', filter: 'lowpass', from: 4200, to: 200, attack: 0.01, seconds: 3, gain: 1 }) },
  ],
  // 濡れた掌がレンズを打ち、滑る
  handprints: [
    ...ANOMALY_TIMING.handprintAt.map((at) => ({
      at,
      play({ tone, burst }: Graph) {
        burst({ bus: 'tv', filter: 'lowpass', from: 2200, to: 300, attack: 0.002, seconds: 0.2, gain: 1 })
        tone({ bus: 'tv', from: 260, to: 175, seconds: 0.18, gain: 0.8 })
        burst({ bus: 'tv', filter: 'highpass', from: 2600, seconds: 0.7, gain: 0.3, delay: 0.05 })
        tone({ bus: 'tv', type: 'sawtooth', from: 720, to: 540, attack: 0.3, seconds: 0.9, gain: 0.08, delay: 0.5, lowpass: 2400 })
      },
    })),
    ...every(6, 17, 1.9, ({ tone }, i) => tone({ bus: 'tv', from: 900 + random01(i) * 500, to: 520, seconds: 0.07, gain: 0.25 })),
  ],
  // 撮影者の足音と息。自室の TV の音まで拾ってハウリングする
  ownRoom: [
    ...every(1, 6, 0.85, ({ tone, burst }, i) => {
      burst({ bus: 'tv', filter: 'bandpass', from: 1500 + (i % 2) * 300, to: 700, seconds: 0.13, gain: 0.5 })
      tone({ bus: 'tv', from: 230, to: 175, seconds: 0.1, gain: 0.35 })
    }),
    ...every(6.4, 17, 2.7, ({ burst }) => {
      burst({ bus: 'tv', filter: 'bandpass', from: 620, to: 980, q: 1.4, attack: 0.7, seconds: 1, gain: 0.4 })
      burst({ bus: 'tv', filter: 'bandpass', from: 900, to: 480, q: 1.4, attack: 0.3, seconds: 1.3, gain: 0.45, delay: 1.15 })
    }),
    ...every(5, 17, 4.6, ({ tone }) => tone({ bus: 'tv', from: 1130, to: 1160, attack: 1.6, seconds: 2.2, gain: 0.09 })),
  ],
  // 水音の底から、泡立つ低い声が混ざる
  redRiver: every(ANOMALY_TIMING.riverDelay, 17, 1.3, ({ tone, burst }, i) => {
    tone({ bus: 'tv', type: 'sawtooth', from: 176 + random01(i) * 40, to: 236, attack: 0.9, seconds: 1.2, gain: 0.05 + i * 0.012, lowpass: 520 })
    for (let k = 0; k < 4; k++) tone({ bus: 'tv', from: 240 + random01(i * 9 + k) * 260, to: 620, seconds: 0.09, gain: 0.2, delay: random01(i * 5 + k) * 1.1 })
    burst({ bus: 'tv', filter: 'bandpass', from: 380, to: 820, attack: 1, seconds: 1.25, gain: 0.08 + i * 0.035 })
  }),
  // 雑踏のざわめきと足音。止まった瞬間に、現場の音もすべて消える
  frozenCrowd: [
    ...every(0, ANOMALY_TIMING.crowdFreeze - 0.05, 0.17, ({ tone, burst }, i) => {
      const [low] = VOWELS[i % VOWELS.length]
      burst({ bus: 'tv', filter: 'bandpass', from: low, q: 5, attack: 0.05, seconds: 0.17, gain: 0.5 })
      if (i % 2 === 0) tone({ bus: 'tv', from: 300 + random01(i) * 160, to: 190, seconds: 0.05, gain: 0.3 })
    }),
    // 首の骨が、少しずつ回る
    ...every(ANOMALY_TIMING.crowdTurnDelay, ANOMALY_TIMING.crowdTurnDelay + ANOMALY_TIMING.crowdTurnSeconds, 0.62, ({ burst }, i) =>
      burst({ bus: 'tv', filter: 'bandpass', from: 1300 + random01(i * 3) * 1100, to: 700, q: 7, attack: 0.001, seconds: 0.05, gain: 0.9, delay: random01(i) * 0.3 }),
    ),
  ],
  // 真冬の深夜に、蝉が鳴いている
  midnightSun: every(0.6, 17.8, 1.5, ({ burst }, i) => {
    for (let k = 0; k < 15; k++) {
      burst({ bus: 'tv', filter: 'bandpass', from: 4300 + (i % 3) * 160, q: 9, attack: 0.03, seconds: 0.085, gain: 0.5 * (0.5 + 0.5 * Math.sin((k / 15) * Math.PI)), delay: k * 0.1 })
    }
  }),
}

/** 遠方被害が起きた瞬間。地鳴りは共通で、届き方ごとの音を重ねる。 */
function playOmen(graph: Graph, omen: WorldOmen): void {
  const { tone, burst } = graph
  if (omen === 'double') {
    // 同じ一言が、左右から少しずれて聞こえる
    for (const [i, pan] of [-0.7, 0.7].entries()) {
      for (let k = 0; k < 9; k++) {
        const [low, high] = VOWELS[Math.floor(random01(k * 3) * VOWELS.length)]
        const delay = 0.3 + i * ANOMALY_TIMING.twinLag + k * 0.15
        for (const from of [low, high]) burst({ filter: 'bandpass', from, q: 8, attack: 0.04, seconds: 0.15, gain: 0.6, delay, pan })
        tone({ type: 'sawtooth', from: 124 - k * 3, seconds: 0.14, attack: 0.03, gain: 0.13, delay, pan, lowpass: 900 })
      }
    }
    return
  }
  if (omen === 'dark') {
    // 遠くの電源が落ち、街の音まで消える
    burst({ filter: 'bandpass', from: 1500, to: 500, q: 1.5, attack: 0.002, seconds: 0.12, gain: 0.5, delay: 0.5, pan: 0.5 })
    tone({ type: 'sawtooth', from: 120, to: 27, attack: 0.02, seconds: 2.6, gain: 0.35, delay: 0.5, pan: 0.5, lowpass: 420 })
    return
  }
  if (omen === 'crowded') {
    // 部屋の明かりが、次々に点く
    for (let i = 0; i < 26; i++) burst({ filter: 'bandpass', from: 1900 + random01(i) * 1500, q: 4, attack: 0.001, seconds: 0.03, gain: 0.1 + i * 0.012, delay: 0.6 + Math.sqrt(i / 26) * 2.4, pan: 0.3 + random01(i * 3) * 0.6 })
    return
  }
  if (omen === 'procession') {
    // 揃わない大勢の足音が、窓の外を右から左へ通り過ぎる
    for (let i = 0; i < 44; i++) {
      const delay = 0.3 + (i / 44) * 3.5 + random01(i) * 0.08
      const pan = 0.95 - (i / 44) * 0.75
      const gain = 0.32 * Math.sin(((i + 1) / 46) * Math.PI)
      tone({ from: 105 + random01(i * 3) * 45, to: 58, attack: 0.004, seconds: 0.11, gain, delay, pan })
      burst({ filter: 'bandpass', from: 620, to: 380, attack: 0.006, seconds: 0.09, gain: gain * 0.6, delay, pan })
    }
    return
  }
  if (omen === 'season') {
    // 吹き上げる風に、蝉とウグイスが混ざる
    burst({ filter: 'bandpass', from: 320, to: 1300, q: 1.2, attack: 1.8, seconds: 3.8, gain: 0.6, pan: 0.5 })
    for (let i = 0; i < 18; i++) burst({ filter: 'bandpass', from: 4400, q: 9, attack: 0.03, seconds: 0.09, gain: 0.1, delay: 0.9 + i * 0.1, pan: 0.7 })
    warble(graph, 0.09, 1.7, 'room', 0.6)
    return
  }
  if (omen === 'laughter') {
    // 笑い声が、窓のすぐ外から遠くへ引いていく
    for (let i = 0; i < 9; i++) {
      const away = i / 9
      laugh(graph, { gain: 0.75 * (1 - away) ** 1.5 + 0.04, pitch: 170 + random01(i * 3) * 200, delay: 0.3 + i * 0.36, pan: 0.65, lowpass: 1500 - away * 900 })
    }
    return
  }
  if (omen === 'heatwave') {
    const { flash } = TIMELINE.heatwave
    burst({ filter: 'bandpass', from: 2400, to: 300, q: 0.6, attack: 0.08, seconds: 2.4, gain: 0.7, delay: flash, pan: 0.55 })
    burst({ filter: 'highpass', from: 3200, attack: 0.3, seconds: 2.2, gain: 0.08, delay: flash + 0.3, pan: 0.55 })
  }
  if (omen !== 'daylight') {
    const strength = omen === 'quake' ? 1 : 0.7
    tone({ from: 58, to: 27, attack: 0.5, seconds: 3.4, gain: 0.9 * strength })
    burst({ filter: 'lowpass', from: 260, to: 70, attack: 0.7, seconds: 3.6, gain: 0.8 * strength, pan: 0.5 })
  }
  if (omen === 'flash') {
    tone({ from: 3400, to: 2900, seconds: 2.4, gain: 0.07, delay: TIMELINE.omen.flash })
    burst({ filter: 'lowpass', from: 900, to: 90, attack: 0.05, seconds: 2.2, gain: 0.9, delay: TIMELINE.omen.flash + 1.1, pan: 0.5 })
  } else if (omen === 'quake') {
    // 揺れで食器や窓枠が鳴る
    const { quake, quakeEnd } = TIMELINE.omen
    for (let i = 0; i < 34; i++) {
      const delay = quake + 0.4 + (i / 34) * (quakeEnd - quake - 1) + random01(i) * 0.05
      burst({ filter: 'bandpass', from: 1700 + random01(i * 3) * 2600, q: 9, attack: 0.001, seconds: 0.05, gain: 0.22, delay, pan: random01(i * 7) * 1.6 - 0.8 })
    }
  } else if (omen === 'daylight') {
    // 窓の外で、いないはずの蝉と鳥が鳴き始める
    for (let i = 0; i < 24; i++) burst({ filter: 'bandpass', from: 4400, q: 9, attack: 0.03, seconds: 0.09, gain: 0.12, delay: 0.7 + i * 0.1, pan: 0.6 })
    for (let i = 0; i < 5; i++) tone({ from: 2600, to: 3300, seconds: 0.09, gain: 0.05, delay: 1.2 + i * 0.17, pan: 0.7 })
    tone({ type: 'triangle', from: 98, to: 104, attack: 1.4, seconds: 3.2, gain: 0.3 })
  }
}

/** 部屋に異常が居着いた瞬間に、共通の音へ重ねる音。 */
function playHaunt(graph: Graph, haunt: HauntId): void {
  const { tone, burst } = graph
  if (haunt === 'handprints') {
    for (const [i, delay] of [0.25, 0.8].entries()) {
      burst({ filter: 'lowpass', from: 1800, to: 240, attack: 0.002, seconds: 0.22, gain: 0.9, delay, pan: i * 0.3 - 0.2 })
      tone({ from: 150, to: 70, seconds: 0.2, gain: 0.8, delay })
      tone({ type: 'sawtooth', from: 690, to: 480, attack: 0.3, seconds: 0.8, gain: 0.05, delay: delay + 0.3, lowpass: 2200 })
    }
  } else if (haunt === 'doorVisitor') {
    // 廊下の足音が止まり、ドアが軋む
    const { creak, away } = TIMELINE.doorVisitor
    tone({ type: 'sawtooth', from: 62, to: 108, attack: 0.25, seconds: 1.1, gain: 0.22, delay: creak, lowpass: 1500 })
    tone({ type: 'sawtooth', from: 298, to: 371, attack: 0.4, seconds: 0.9, gain: 0.05, delay: creak, lowpass: 1800 })
    burst({ filter: 'bandpass', from: 520, to: 380, q: 1.5, attack: 0.5, seconds: 1.3, gain: 0.3, delay: 1.5 })
    for (const at of [0, 0.42, 0.84]) tone({ from: 88, to: 46, seconds: 0.16, gain: 0.5, delay: away + 0.3 + at })
  } else if (haunt === 'breathBehind') {
    breatheBehind(graph, SOUND.breath * 2.4, TIMELINE.breathBehind.exhale - 0.5)
  } else if (haunt === 'underBed') {
    // 床板が一度だけ鳴り、布が擦れる
    tone({ type: 'sawtooth', from: 82, to: 118, attack: 0.15, seconds: 0.5, gain: 0.2, delay: 0.35, pan: -0.75, lowpass: 900 })
    burst({ filter: 'bandpass', from: 1500, to: 700, q: 0.7, attack: 0.2, seconds: 0.7, gain: 0.35, delay: 0.7, pan: -0.75 })
  } else if (haunt === 'watched') {
    const { show, hide } = TIMELINE.watched
    burst({ filter: 'highpass', from: 1400, attack: 0.01, seconds: hide - show, gain: 0.35, delay: show })
    for (const from of [1180, 1187]) tone({ from, attack: 0.02, seconds: hide - show + 0.6, gain: 0.12, delay: show })
  } else if (haunt === 'rewind') {
    // テープを巻き戻す音の後、明かりが一つ落ちる
    tone({ type: 'sawtooth', from: 260, to: 1500, attack: 0.2, seconds: 1.3, gain: 0.12, lowpass: 3000 })
    for (let i = 0; i < 16; i++) burst({ filter: 'bandpass', from: 1200 + i * 130, q: 5, attack: 0.02, seconds: 0.06, gain: 0.35, delay: i * 0.075 })
    click(graph, 1.4, 0.8)
  }
}

function playWindowFace(graph: Graph): void {
  const { tone, burst } = graph
  const { dim, appear, press, cracks, shatter, blackout } = TIMELINE.windowFace
  const pan = 0.6
  click(graph, dim, 0.4)
  // 近づくほど強まる低い唸りと、ガラスの共鳴
  tone({ type: 'sawtooth', from: 38, to: 71, attack: shatter - appear - 0.2, seconds: shatter - appear, gain: 0.4, delay: appear, lowpass: 340 })
  for (const from of [1760, 1771]) tone({ from, attack: shatter - appear - 0.3, seconds: shatter - appear, gain: 0.07, delay: appear, pan })
  // 顔が押し付けられ、滑る
  tone({ from: 140, to: 80, seconds: 0.25, gain: 0.5, delay: press - 0.1, pan })
  tone({ type: 'sawtooth', from: 760, to: 1090, attack: 0.25, seconds: 0.7, gain: 0.06, delay: press, pan, lowpass: 2800 })
  for (const [i, delay] of cracks.entries()) {
    for (let k = 0; k < 4 + i * 2; k++) {
      burst({ filter: 'bandpass', from: 3400 + random01(i * 7 + k) * 2600, q: 5, attack: 0.001, seconds: 0.04, gain: 0.5 + i * 0.15, delay: delay + k * 0.028 + random01(k) * 0.02, pan })
    }
  }
  burst({ filter: 'highpass', from: 2200, seconds: 0.5, attack: 0.002, gain: 1, delay: shatter, pan })
  burst({ filter: 'bandpass', from: 5200, to: 2800, q: 1.4, seconds: 1, attack: 0.002, gain: 0.8, delay: shatter + 0.02, pan })
  for (let i = 0; i < 20; i++) {
    const from = 2400 + random01(i) * 5200
    tone({ type: 'triangle', from, to: from * 0.96, seconds: 0.1 + random01(i * 5) * 0.2, gain: 0.09, delay: shatter + 0.12 + random01(i * 3), pan: random01(i * 9) })
  }
  tone({ from: 88, to: 27, seconds: 1, gain: 1, delay: blackout - 0.1 })
}

function playDoorKnocker(graph: Graph): void {
  const { tone, burst } = graph
  const { knocks, pounds, knob, open, blackout } = TIMELINE.doorKnocker
  // 番組で聞いたのと同じ、3度のノック
  for (const delay of knocks) knockDoor(graph, 0.7, delay)
  for (const [i, delay] of pounds.entries()) {
    knockDoor(graph, 1, delay)
    tone({ from: 92, to: 41, attack: 0.002, seconds: 0.24, gain: 0.6 + i * 0.05, delay })
    // 掛け金ががたつく
    burst({ filter: 'bandpass', from: 2900 + random01(i) * 900, q: 7, attack: 0.001, seconds: 0.06, gain: 0.35, delay: delay + 0.04 })
  }
  // ノブが一度戻り、最後まで回りきる
  tone({ type: 'sawtooth', from: 540, to: 710, attack: 0.1, seconds: 0.35, gain: 0.06, delay: knob, lowpass: 2600 })
  click(graph, knob + 0.6, 0.4)
  tone({ type: 'sawtooth', from: 470, to: 820, attack: 0.5, seconds: open - knob - 0.9, gain: 0.07, delay: knob + 0.85, lowpass: 2600 })
  tone({ type: 'sawtooth', from: 41, to: 58, attack: open - knob - 0.1, seconds: open - knob + 0.3, gain: 0.4, delay: knob, lowpass: 300 })
  click(graph, open - 0.08, 1)
  burst({ filter: 'bandpass', from: 500, to: 1900, q: 0.7, attack: 0.05, seconds: blackout - open + 0.3, gain: 0.8, delay: open })
  tone({ type: 'sawtooth', from: 72, to: 131, attack: 0.1, seconds: blackout - open + 0.1, gain: 0.35, delay: open, lowpass: 1500 })
  tone({ from: 84, to: 26, seconds: 1, gain: 1, delay: blackout - 0.05 })
}

/** ベッドの下の一呼吸。布団が持ち上がる間に吸い、沈む間に吐く。 */
function breatheUnderBed({ burst }: Graph, gain: number, index: number): void {
  const pan = -0.75
  const cycle = ESCALATION.bedBreathEvery
  burst({ filter: 'bandpass', from: 300, to: 520, q: 1.4, attack: cycle * 0.25, seconds: cycle * 0.36, gain: gain * 0.6, pan })
  burst({ filter: 'bandpass', from: 560, to: 260, q: 1.2, attack: cycle * 0.12, seconds: cycle * 0.46, gain, delay: cycle * 0.42, pan })
  // ときどき寝返りのように布が擦れる
  if (random01(index * 3) < 0.35) burst({ filter: 'bandpass', from: 1300, to: 650, q: 0.7, attack: 0.25, seconds: 0.8, gain: gain * 0.7, delay: cycle * 0.8, pan })
}

export function createSoundManager(): SoundManager {
  let graph: Graph | null = null
  let nextHeartbeat = 0
  let nextCreak = 0
  let nextBreath = 0
  let nextLaugh = 0
  let lastDrip = -1
  let lastBedBreath = -1
  let cueEffects = ''
  let cueSeconds = 0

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

  /** 映像の異変が進む時刻に合わせて、現場の音を鳴らす。ニュース以外のパートでは音楽を鳴らす。 */
  const updateRelay = (g: Graph, frame: BroadcastFrame, airing: boolean): void => {
    const { effects, interlude } = frame
    const onAir = frame.signal === 'on'
    // 指摘された・枠が変わった・電源が切れたら、鳴りかけの音も止める
    const current = onAir ? Object.values(effects) : []
    const key = onAir && interlude ? interlude.kind : current.join()
    const cues = onAir && interlude ? JINGLES[interlude.kind] : current.flatMap((effect) => RELAY_CUES[effect] ?? [])
    const effectSeconds = interlude?.seconds ?? frame.effectSeconds
    if (key !== cueEffects || effectSeconds < cueSeconds) {
      g.stopEffects('tv')
      cueEffects = key
      // 途中から音が有効になったときに、過ぎた分をまとめて鳴らさない
      cueSeconds = effectSeconds < 0.5 ? -1 : effectSeconds
    }
    if (airing && key !== '') {
      for (const { at, play } of cues) if (at > cueSeconds && at <= effectSeconds) play(g)
      cueSeconds = effectSeconds
    }

    // スタジオだけが映っている間は、現場の空気の音を切る
    if (frame.interlude || frame.commentary || cutAt(frame.news.id, frame.slotSeconds).studio) {
      glide(g, g.field.gain, 0, 0.05)
      return
    }
    const [frequency, level] = FIELD_AMBIENCE[frame.news.scene]
    const { riverDelay, riverSeconds, crowdFreeze } = ANOMALY_TIMING
    let presence = onAir ? level : 0
    if (effects.video === 'redRiver') presence *= 1 + 3 * smooth(riverDelay, riverDelay + riverSeconds, effectSeconds)
    if (effects.video === 'frozenCrowd' && effectSeconds >= crowdFreeze) presence = 0
    if (effects.video === 'midnightSun') presence *= 0.4
    glide(g, g.fieldTone.frequency, frequency, 0.05)
    glide(g, g.field.gain, presence * SOUND.fieldAmbience, 0.05)
  }

  const updateTv = (g: Graph, time: number, atmosphere: Atmosphere, frame: BroadcastFrame): void => {
    const { effects, effectSeconds, interlude } = frame
    const effect = effects.audio ?? null
    const distorted = effect === 'distortedAudio'
    const onAir = atmosphere.signal === 'on'
    // タイトルが画面を覆っている間、キャスターは映らず声も入らない
    const carded = interlude !== null && cardLevel(interlude) > 0.5
    const normal = onAir && !carded && !isVoiceReplaced(effect, effectSeconds)
    const { phraseSeconds, syllableRate } = ANCHOR_MOTION
    const level = normal ? speechLevel(time) : 0
    const index = Math.floor(time * syllableRate)
    const syllable = (time * syllableRate) % 1
    const vowel = VOWELS[Math.floor(random01(index) * VOWELS.length)]
    for (const [i, formant] of g.formants.entries()) glide(g, formant.frequency, vowel[i], 0.02)
    // 文の終わりへ向かって声が下がる
    const phrase = (time % phraseSeconds) / phraseSeconds
    // 解説者は、キャスターより低い声で話す
    const pitch = !frame.interlude && frame.commentary ? SOUND.commentatorPitch : 1
    glide(g, g.throat.frequency, (134 - phrase * 30 + random01(index * 1.7) * 14) * pitch, 0.03)
    glide(g, g.voice.gain, level * SOUND.voice)
    glide(g, g.twinVoice.gain, normal && effects.anchor === 'twinAnchor' ? SOUND.twinVoice : 0, 0.05)
    const consonant = syllable < 0.22 && random01(index * 2.3) > 0.45 && speechLevel(time + 0.05) > 0
    glide(g, g.breath.gain, normal && consonant ? SOUND.voice * 0.08 : 0, 0.008)

    // 画面のメーターが振れた瞬間にだけ鳴る。逆再生らしく、膨らんでから断ち切る
    const bars = onAir && distorted ? audioMeter(time, effect, effectSeconds) : []
    const peak = bars.length > 0 ? bars.reduce((sum, bar) => sum + bar, 0) / bars.length : 0
    const swell = 0.25 + 0.75 * ((time * 3.3) % 1) ** 2
    glide(g, g.distortion.gain, peak * swell * SOUND.distortion, 0.006)
    glide(g, g.reversed.frequency, 52 + random01(Math.floor(time * 3.3)) * 70 + ((time * 3.3) % 1) * 40, 0.02)
    glide(g, g.drone.gain, peak > 0 ? SOUND.drone : 0, 0.02)
    glide(g, g.snow.gain, atmosphere.signal === 'lost' ? SOUND.static : onAir ? SOUND.interference * atmosphere.interference : 0, 0.02)
  }

  /** ANM-28 の警報と、ANM-29 の囁き。画面のメーターと同じ強さで鳴らす。 */
  const updateIntrusion = (g: Graph, time: number, state: Readonly<GameState>, { effects, effectSeconds, signal }: BroadcastFrame): void => {
    const effect = effects.audio ?? null
    const level = signal === 'on' ? intrusionLevel(effect, time, effectSeconds) : 0
    glide(g, g.alarm.gain, effect === 'emergencyAlarm' ? level * SOUND.alarm : 0, 0.03)
    // ゆっくり昇り、頂点から崩れるように落ちる
    const { alarmCycle, alarmDelay } = ANOMALY_TIMING
    const phase = (Math.max(effectSeconds - alarmDelay, 0) % alarmCycle) / alarmCycle
    const pitch = 330 + 420 * smooth(0, 0.62, phase) * (1 - smooth(0.7, 1, phase))
    for (const [i, tone] of g.alarmTones.entries()) glide(g, tone.frequency, pitch * (i === 0 ? 1 : 1.41), 0.04)

    // 放置後は、左右の耳で交互に同じ囁きが繰り返される
    const haunt = state.damage.haunts.find(({ outcome }) => outcome.haunt === 'earWhisper')
    const audible = haunt && state.phase !== 'dying' && state.phase !== 'gameover' && state.phase !== 'cleared'
    const { whisperEvery } = ESCALATION
    const ear = audible ? whisperLevel(haunt.age % whisperEvery) : 0
    if (ear > 0 && haunt) glide(g, g.earSide.pan, Math.floor(haunt.age / whisperEvery) % 2 === 0 ? 0.95 : -0.95, 0.005)
    glide(g, g.whisperEar.gain, ear * SOUND.whisperEar, 0.012)
    glide(g, g.whisperTv.gain, effect === 'whisper' ? level * SOUND.whisper : 0, 0.012)
    const vowel = VOWELS[Math.floor(random01(Math.floor(time * 8) * 1.3) * VOWELS.length)]
    // 声道が短く聞こえる囁き特有の、高めの共鳴
    for (const [i, formant] of g.whisperFormants.entries()) glide(g, formant.frequency, vowel[i] * 1.15, 0.03)
  }

  const updateRoom = (g: Graph, time: number, state: Readonly<GameState>): void => {
    const now = g.context.currentTime
    const { haunts } = state.damage
    const over = state.phase === 'gameover' || state.phase === 'cleared'
    const has = (haunt: HauntId): boolean => !over && haunts.some(({ outcome }) => outcome.haunt === haunt)
    glide(g, g.room.gain, SOUND.roomTone * (over ? 0.4 : 1), 0.5)
    glide(g, g.hum.gain, has('surroundHum') ? SOUND.surroundHum * (0.7 + 0.3 * Math.sin(time * 0.8)) : 0, 0.4)
    // 風に乗って聞こえたり消えたりする遠いサイレン
    const sirenLevel = hasOmen(state.damage, 'siren') ? SOUND.riverSiren : hasOmen(state.damage, 'fire') ? 1 : 0
    glide(g, g.siren.gain, over ? 0 : SOUND.siren * sirenLevel * (0.6 + 0.4 * Math.sin(time * 0.35)), 0.8)
    glide(g, g.sirenTone.frequency, 430 + 110 * Math.sin(time * 0.75), 0.05)

    glide(g, g.crowd.gain, !over && hasOmen(state.damage, 'crowded') ? SOUND.crowd * (0.75 + 0.25 * Math.sin(time * 0.4)) : 0, 1)

    if (state.phase === 'dying' || over) return
    if (has('breathBehind')) {
      // 発生した瞬間の息は playHaunt が鳴らす
      if (nextBreath === 0) nextBreath = now + 9
      else if (now >= nextBreath) {
        breatheBehind(g, SOUND.breath)
        nextBreath = now + 8 + Math.random() * 7
      }
    }
    if (has('leak')) {
      // haunting.ts が落とす水滴が、床に着いた瞬間に鳴らす
      const landed = Math.floor((time - ESCALATION.dripFall) / ESCALATION.dripEvery)
      if (landed !== lastDrip) dripOnFloor(g, SOUND.drip, landed)
      lastDrip = landed
    }
    const underBed = haunts.find(({ outcome }) => outcome.haunt === 'underBed')
    if (underBed) {
      const cycle = Math.floor(underBed.age / ESCALATION.bedBreathEvery)
      if (cycle !== lastBedBreath) breatheUnderBed(g, SOUND.underBed, cycle)
      lastBedBreath = cycle
    }
    if (hasOmen(state.damage, 'laughter')) {
      // 発生した瞬間の笑い声は playOmen が鳴らす
      if (nextLaugh === 0) nextLaugh = now + 12
      else if (now >= nextLaugh) {
        for (let i = 0; i < 3; i++) laugh(g, { gain: SOUND.laughter, pitch: 170 + Math.random() * 190, delay: i * 0.3, pan: 0.65, lowpass: 800 })
        nextLaugh = now + 11 + Math.random() * 9
      }
    }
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
    update(elapsedSeconds, state, atmosphere, frame) {
      if (!graph || graph.context.state !== 'running') return
      const time = Math.max(elapsedSeconds, 0)
      updateRelay(graph, frame, state.phase === 'airing' || state.phase === 'resolved')
      updateTv(graph, time, atmosphere, frame)
      updateIntrusion(graph, time, state, frame)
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
          nextBreath = 0
          nextLaugh = 0
          lastDrip = -1
          lastBedBreath = -1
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
          if (state.lastOutcome?.kind === 'world') playOmen(graph, state.lastOutcome.omen)
          break
        case 'erode':
          burst({ filter: 'bandpass', from: 300, to: 2400, q: 2, attack: 1, seconds: 1.15, gain: 0.45 })
          tone({ type: 'sawtooth', from: 73, to: 55, delay: 1.05, seconds: 1.8, gain: 0.4, lowpass: 500 })
          tone({ type: 'sawtooth', from: 77.5, to: 58, delay: 1.05, seconds: 1.8, gain: 0.4, lowpass: 500 })
          if (state.lastOutcome?.kind === 'player_erode') playHaunt(graph, state.lastOutcome.haunt)
          break
        case 'dying':
          graph.stopEffects()
          if (state.ending === 'windowIntruder') playWindowIntruder(graph)
          else if (state.ending === 'windowPeeper') playWindowPeeper(graph)
          else if (state.ending === 'doorIntruder') playDoorIntruder(graph)
          else if (state.ending === 'tvShadow') playTvShadow(graph)
          else if (state.ending === 'windowFace') playWindowFace(graph)
          else if (state.ending === 'doorKnocker') playDoorKnocker(graph)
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
