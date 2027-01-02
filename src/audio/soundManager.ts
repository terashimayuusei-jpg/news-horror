import { type HauntId, isYardEvent, type WorldOmen, type YardEvent } from '../anomaly/anomalies.ts'
import { type Atmosphere, cardAt, cardCount, clawStrokes, crackPeek, type Ending, ESCALATION, eyeballCount, footprintCount, gnawCount, GRIP_BEATS, hasOmen, intercomCall, loopDepth, NECK_BEATS, needleDrop, shadowCount, stormGust, TIMELINE, wadersNear, yardBeat, reflectionTurn } from '../anomaly/escalation.ts'
import { ANOMALY_TIMING, EFFECT_LIMIT, HEAD_START, LIVE_LOOK, ON_AIR } from '../broadcast/broadcastConfig.ts'
import type { Breakup } from '../broadcast/cameraSignal.ts'
import { smooth } from '../broadcast/kit.ts'
import { clingSeconds } from '../broadcast/models/forestSearch.ts'
import { pulseBeats } from '../broadcast/models/pulse.ts'
import type { SceneId } from '../broadcast/newsFeed.ts'
import { cardLevel, type InterludeKind } from '../broadcast/titleCards.ts'
import { type Clip, clipOf, clipsOf, LOUDSPEAKER_LINE, NEIGHBOR_LINE, tuneSpeech } from '../broadcast/speech.ts'
import { audioMeter, type BroadcastFrame, intrusionLevel, isVoiceReplaced, KNOCK_TIMES, type TvEffect, whisperLevel } from '../broadcast/tvCanvas.ts'
import { createVoicePlayer } from './voicePlayer.ts'
import type { GameEvent, GameState, Slot } from '../core/gameState.ts'
import type { TraceCue } from '../scene/traceKit.ts'
import type { Footing } from '../scene/wayHome.ts'

/** 音量の調整値。0 でそれぞれ無音。テレビとマイクの音質・スタジオの空調・風・ざわめきは、broadcastConfig.ts の ON_AIR.sound */
export const SOUND = {
  master: 0.8,
  /** 部屋の空気・冷蔵庫の唸り */
  roomTone: 0.16,
  fridge: 0.012,
  /** 帰り道の夜風と、自分の足音・玄関の音 */
  night: 0.075,
  ownStep: 0.17,
  frontDoor: 0.5,
  /** 窓の下の道で起きる出来事・隣の部屋の声・屋外の拡声器・自室の窓だけの雨 */
  yard: 0.5,
  neighborVoice: 0.42,
  loudspeaker: 0.5,
  windowRain: 0.055,
  mirrored: 0.55,
  /** 読み上げの声と、音声異変の歪み */
  voice: 0.7,
  distortion: 0.24,
  drone: 0.09,
  /** 中継現場の環境音と、映像の異変に付く現場の音 */
  fieldAmbience: 0.05,
  relay: 0.55,
  /** オープニング・アイキャッチ・エンディングの音楽 */
  jingle: 0.5,
  /** 緊急速報の知らせ。青い画面の唸りと、文が書き換わる瞬間の衝撃音 */
  bulletin: 0.4,
  blueHum: 0.13,
  blueJolt: 0.9,
  /** 三日目の最後の緊急ニュースの間に、窓の外で高まっていくサイレン（siren に対する倍率） */
  raidSiren: 3.2,
  /** 受信途絶の砂嵐 */
  static: 0.05,
  /** 効果音全体と、部屋の残響 */
  effects: 0.9,
  echo: 0.35,
  /** ANM-34 の結末の囁きと、ANM-42 の結末で残る耳鳴り（effects に対する倍率） */
  mutter: 2.4,
  ringing: 0.05,
  /** 侵食で部屋に残る音 */
  heartbeat: 0.32,
  surroundHum: 0.07,
  /** 遠方被害の後に聞こえるサイレン */
  siren: 0.02,
  /** ANM-06・28 の後に鳴り続ける、近い防災無線のサイレン（siren に対する倍率） */
  riverSiren: 2.2,
  /** ANM-12: 遅れて重なる、もう1人の声（voice に対する倍率） */
  twinVoice: 0.8,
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
  /** ANM-66 の後の窓の外の咳と、ANM-67 の後の玄関の外の鳴き声。鳴き声は、番組の中と放置の瞬間にも使う倍率 */
  cough: 0.16,
  mew: 0.42,
  /** ANM-68 の後、枕の上の葉が擦れる音 */
  cabbage: 0.16,
  /** ANM-69 の後、棚の奥で紙が擦れる音と、ANM-70 の後、天井を近づいてくる足音 */
  shelf: 0.13,
  footstep: 0.3,
  /** ANM-72 の後、壁の中を手のひらが擦る音 */
  wallHands: 0.17,
  /** ANM-75 の後、目玉が1つずつ転がり出る音と、ANM-76 の後、玄関の郵便受けが鳴る音 */
  eyeball: 0.24,
  mailSlot: 0.2,
  /** ANM-79 の後、弁当の指が容器を叩く音と、ANM-80 の後、指が窓ガラスを擦る音 */
  fingertip: 0.2,
  wetGlass: 0.05,
  /** 壁が透ける唸りと、スピーカーの中の水音 */
  drumWater: 0.3,
  /** その後も鳴るインターホンと、カーテンの裏の衣擦れ */
  doorChime: 0.13,
  curtain: 0.16,
  /** 空中のひびの奥で目が開く音と、天井から針が落ちる音 */
  airCrack: 0.2,
  needle: 0.12,
  /** 右の壁の中で、爪が壁紙を裂く音 */
  claw: 0.3,
  /** 部屋に吹き込む突風・窓の外で建物を噛む音・飛んでいく家の軋み */
  gust: 0.34,
  gnaw: 0.2,
  /** ANM-50 の後、窓の下の道を近づいてくる、大勢の濡れた足音 */
  waders: 0.3,
  flight: 0.22,
  /** はがきが差し込まれる音と、影が増えるときに瞬く電球の音 */
  postcard: 0.2,
  bulb: 0.4,
  /** ANM-30 の後、窓の外から戻ってくる笑い声 */
  laughter: 0.1,
} as const

/** 中継現場ごとの空気の音。中心の高さ（Hz）と、大きさの倍率。 */
const FIELD_AMBIENCE: Readonly<Record<SceneId, readonly [frequency: number, level: number]>> = {
  cityNight: [420, 0.7],
  residential: [2300, 0.9],
  cabbageField: [1500, 0.7],
  library: [240, 0.35],
  highland: [780, 0.85],
  backyard: [1100, 0.6],
  fuelStation: [520, 0.8],
  saleFloor: [300, 0.4],
  waterside: [860, 0.9],
  lotteryHall: [1200, 0.55],
  corridor: [340, 0.45],
  exchange: [280, 0.5],
  starDome: [190, 0.4],
  grillBar: [3100, 0.55],
  livingRoom: [260, 0.4],
  clinic: [230, 0.4],
  gymnasium: [430, 0.6],
  washroom: [210, 1.1],
  kitchen: [170, 0.55],
  keyShop: [330, 0.4],
  rooftop: [640, 0.8],
  roadwork: [150, 1.5],
  pileup: [420, 1.1],
  snowPass: [740, 1],
  jizoRoad: [700, 0.6],
  oldTunnel: [300, 0.9],
  aquarium: [260, 0.75],
  lastRun: [520, 0.6],
  oldBridge: [900, 1.2],
  clockShop: [2900, 0.25],
  postOffice: [1900, 0.5],
  skyDeck: [320, 0.45],
  balloonField: [560, 1],
  yearMarket: [740, 1.2],
  bonusSeason: [460, 0.8],
  capybaraYard: [980, 0.7],
  memorialSite: [560, 0.6],
  warehouse: [380, 0.9],
  benchPark: [640, 0.6],
  catHome: [900, 0.5],
  stargazing: [480, 0.6],
  jubilee: [360, 0.4],
  popupStore: [700, 0.6],
  fishShop: [900, 0.7],
  liveHouse: [260, 1],
  policeBox: [560, 0.6],
  bakeryShop: [640, 0.6],
  crashedStore: [520, 0.8],
  rainyTown: [3600, 1.5],
  siege: [470, 0.75],
  bearTown: [880, 0.55],
  islandPort: [600, 1.1],
  forestSearch: [430, 0.7],
  dominoHall: [640, 0.7],
  modelRailway: [720, 0.6],
  strawberryHouse: [300, 0.5],
  ramenFair: [820, 0.8],
}

/** マイクに当たる風と、人のざわめきの割合。書いていない現場には入れない */
const MIC_AIR: Readonly<Partial<Record<SceneId, { wind?: number; murmur?: number }>>> = {
  cityNight: { wind: 1.2 },
  residential: { wind: 0.55 },
  cabbageField: { wind: 0.8 },
  highland: { wind: 1.2 },
  backyard: { wind: 0.4 },
  fuelStation: { wind: 0.5 },
  saleFloor: { murmur: 0.5 },
  waterside: { wind: 1 },
  lotteryHall: { wind: 0.3, murmur: 1 },
  grillBar: { murmur: 0.8 },
  rooftop: { wind: 1 },
  roadwork: { wind: 0.5 },
  pileup: { wind: 0.9 },
  snowPass: { wind: 1.4 },
  jizoRoad: { wind: 0.5 },
  oldTunnel: { wind: 0.7 },
  oldBridge: { wind: 1.1 },
  skyDeck: { murmur: 0.6 },
  balloonField: { wind: 0.5, murmur: 0.9 },
  yearMarket: { wind: 0.6, murmur: 1.2 },
  bonusSeason: { murmur: 0.9 },
  capybaraYard: { wind: 0.3, murmur: 0.5 },
  memorialSite: { wind: 0.8 },
  warehouse: { wind: 0.5 },
  benchPark: { wind: 0.6 },
  stargazing: { wind: 0.7 },
  jubilee: { murmur: 0.8 },
  popupStore: { murmur: 1 },
  fishShop: { murmur: 0.7 },
  liveHouse: { murmur: 1.2 },
  bakeryShop: { murmur: 0.5 },
  crashedStore: { wind: 0.5 },
  rainyTown: { wind: 0.5 },
  siege: { wind: 0.5, murmur: 0.3 },
  bearTown: { wind: 0.5 },
  islandPort: { wind: 1.3 },
  forestSearch: { wind: 0.5 },
  dominoHall: { murmur: 0.8 },
  modelRailway: { murmur: 0.9 },
  ramenFair: { wind: 0.3, murmur: 1.2 },
}

/** 聞き慣れた知らせの音。bulletin は緊急速報のチャイム、testTone は放送終了のテスト信号 */
export type ChimeKind = 'bulletin' | 'testTone'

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
  /** 帰り道の、自分の足音。index は何歩目か */
  step(footing: Footing, pace: number, index: number): void
  /** 帰り道の、見逃した異変の跡が立てる音 */
  trace(cue: TraceCue): void
  /** 放送事故。seconds の間、音をプツッと断つ。everything が false なら、部屋とテレビの鳴り続ける音だけを断ち、効果音は残す */
  triggerAudioDrop(seconds: number, everything?: boolean): void
  /** 聞き慣れた知らせの音を、テレビから鳴らす。strange なら、音程とテンポがわずかに狂っている */
  triggerChime(kind: ChimeKind, strange: boolean): void
  /** 回線の乱れに合わせて、中継の音を途切れさせ、しばらく遅らせる */
  breakUp(breakup: Breakup): void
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
  /** 最大の音量を保ち続ける時刻（秒）。省くと、鳴り終わりへ向かって消えていく */
  hold?: number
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
  hold?: number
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
  // 放送事故の無音。すべての音を断つ所と、鳴り続ける音だけを断つ所
  const silence = gain(1, limiter)
  const master = gain(SOUND.master, silence)
  const hush = gain(1, master)
  // 鳴り続ける音。耳が聞こえなくなる演出では、残響と一緒にここで断つ
  const ambience = gain(1, hush)

  // 狭い部屋の短い残響。効果音と遠くの音に薄く足す
  const reverb = context.createConvolver()
  reverb.buffer = buffer(1.4, 2, (data) => {
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3.5
  })
  const echo = gain(SOUND.echo, master)
  reverb.connect(echo)

  // 環境音
  const room = gain(SOUND.roomTone, ambience)
  loop(white, filter('lowpass', 140, 0.3, room))
  const fridge = gain(SOUND.fridge, ambience)
  oscillator('sine', 50, fridge)
  oscillator('triangle', 100.4, fridge)
  // 帰り道。遠くの車の唸りと、電線を抜ける風
  const night = gain(0, ambience)
  loop(white, filter('lowpass', 110, 0.4, gain(2.4, night)))
  const wind = gain(0.4, night)
  const windTone = filter('bandpass', 420, 1.4, wind)
  loop(white, windTone)

  // TV のスピーカー。小さな筐体らしく高低を削り、声の張る所を持ち上げ、軽く圧縮する。効き具合は tuneSpeaker が決める
  const makeup = gain(1, ambience)
  const squeeze = context.createDynamicsCompressor()
  squeeze.connect(makeup)
  const highCut = filter('lowpass', 5200, 0.5, squeeze)
  const presence = filter('peaking', ON_AIR.sound.presence.at, 0.8, highCut)
  const lowCut = filter('highpass', 170, 0.5, presence)
  const tv = gain(1, lowCut)

  // 中継の回線。乱れている間は途切れ、戻った後は、しばらく映像より遅れる
  const line = gain(1, tv)
  const lag = context.createDelay(1)
  lag.connect(line)
  const voice = gain(0, lag)
  // 声を拾うピンマイク
  const micLow = filter('highpass', 20, 0.6, voice)
  const mic = filter('peaking', ON_AIR.sound.mic.at, 0.9, micLow)
  const speaker = gain(1, mic)
  /** 音質を、ON_AIR のとおりにするか、素のままにする */
  const tuneSpeaker = (on: boolean): void => {
    const { band, presence: lift, squeeze: press, mic: pin } = ON_AIR.sound
    lowCut.frequency.value = on ? band[0] : 170
    highCut.frequency.value = on ? band[1] : 5200
    presence.gain.value = on ? lift.gain : 0
    squeeze.threshold.value = on ? press.threshold : 0
    squeeze.ratio.value = on ? press.ratio : 1
    squeeze.knee.value = on ? 12 : 0
    squeeze.attack.value = press.attack
    squeeze.release.value = press.release
    makeup.gain.value = on ? press.makeup : 1
    micLow.frequency.value = on ? pin.lowCut : 20
    mic.gain.value = on ? pin.gain : 0
  }
  tuneSpeaker(LIVE_LOOK.on)
  const voices = createVoicePlayer(context, speaker)
  // もう1人のキャスターの声は、同じ声を遅らせて作る
  const twinVoice = gain(0, tv)
  const twinLag = context.createDelay(1)
  twinLag.delayTime.value = ANOMALY_TIMING.twinLag
  voice.connect(twinLag)
  twinLag.connect(twinVoice)

  // 音声異変: 逆再生して歪ませた読み上げと、変調した鋸波と、金属的な唸り
  const distortion = gain(0, tv)
  const shaper = context.createWaveShaper()
  const curve = new Float32Array(1024)
  for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(((i / (curve.length - 1)) * 2 - 1) * 9)
  shaper.curve = curve
  shaper.connect(filter('bandpass', 900, 0.6, distortion))
  const warped = gain(0, shaper)
  speaker.connect(warped)
  const ring = gain(0, gain(0.35, shaper))
  const reversed = oscillator('sawtooth', 74, ring)
  loop(white, filter('bandpass', 1700, 3, gain(0.5, ring)))
  oscillator('sine', 313, ring.gain)
  // ANM-28: うなりを生む2つの音による警報。実在の警報音には似せない
  const alarm = gain(0, tv)
  const alarmTones = [0.2, 0.16].map((level) => oscillator('sawtooth', 400, filter('lowpass', 1900, 0.8, gain(level * 5, alarm))))

  // 声帯を使わない囁き。息の雑音を母音の共鳴にだけ通し、TV と耳元の両方へ送る
  const whisperTv = gain(0, tv)
  const earSide = panner(0, ambience)
  const whisperEar = gain(0, earSide)
  const whisperFormants = [1, 0.8, 0.5].map((level, i) => {
    const output = gain(level * 2.4, whisperTv)
    output.connect(whisperEar)
    const formant = filter('bandpass', VOWELS[0][i], 6, output)
    loop(white, formant)
    return formant
  })

  // 自室の窓だけに降る雨（ANM-13）
  const rain = gain(0, panner(0.55, ambience))
  loop(white, filter('bandpass', 2500, 0.5, rain))

  const drone = gain(0, tv)
  for (const frequency of [183, 261.7, 431.1, 632.9]) oscillator('triangle', frequency, drone)

  // 中継現場の環境音
  const field = gain(0, line)
  const fieldTone = filter('bandpass', 500, 0.5, field)
  loop(white, fieldTone)
  // マイクの膜を風が叩く、低くくぐもった音
  const micWind = gain(0, line)
  const micWindTone = filter('lowpass', 420, 0.9, micWind)
  loop(white, micWindTone)
  // 聞き取れない、大勢の話し声。1人ずつ違う速さで途切れる
  const murmur = gain(0, line)
  for (const [i, [low, high]] of VOWELS.entries()) {
    const talker = gain(0.5, murmur)
    loop(white, filter('bandpass', low * 0.9, 8, talker))
    loop(white, filter('bandpass', high, 11, gain(0.5, talker)))
    oscillator('sine', 2.7 + i * 0.71, gain(0.3, talker.gain))
    oscillator('sine', 0.31 + i * 0.13, gain(0.2, talker.gain))
  }
  // スタジオの空調と、機材のハム。小さなスピーカーでも聞こえるよう、50Hz の倍音で作り、低い所を削る前には通さない
  const studioAir = gain(0, presence)
  loop(white, filter('bandpass', 260, 0.5, gain(ON_AIR.sound.aircon, studioAir)))
  const hums = gain(ON_AIR.sound.hum, studioAir)
  for (const [frequency, level] of [[100, 1], [150, 0.5], [300, 0.34], [450, 0.12]]) oscillator('sine', frequency, gain(level, hums))

  const snow = gain(0, tv)
  loop(white, filter('highpass', 900, 0.5, snow))

  // 部屋に残る異常
  const hum = gain(0, ambience)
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
    { delay = 0, attack = 0.005, hold = 0, seconds, gain: peak }: { delay?: number; attack?: number; hold?: number; seconds: number; gain: number },
  ): void => {
    const at = context.currentTime + delay
    envelope.gain.setValueAtTime(0.0001, at)
    envelope.gain.linearRampToValueAtTime(peak, at + attack)
    if (hold > attack) envelope.gain.setValueAtTime(peak, at + hold)
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(seconds, attack + 0.01, hold + 0.01))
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
    context, ambience, echo, room, fridge, night, wind, windTone, tv, alarm, alarmTones, whisperTv, whisperEar, whisperFormants, earSide, voice, voices, warped, effects, twinVoice, crowd, distortion, reversed, drone, field, fieldTone, micWind, micWindTone, murmur, studioAir, silence, hush, line, lag, tuneSpeaker, snow, hum, siren, rain, sirenTone,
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

/** 骨が1つずつ外れて鳴り、脈の間が空いていく。終わりは、耳鳴りだけが残る */
function playLongNeck(graph: Graph): void {
  const { tone, burst } = graph
  const { cracks, look, seen, faint, blackout } = TIMELINE.longNeck
  for (const at of NECK_BEATS) heartbeat(graph, 0.5 + 0.35 * smooth(cracks[0], faint, at), at)
  for (const [i, at] of cracks.entries()) {
    const pan = i % 2 ? 0.25 : -0.25
    for (let k = 0; k < 3 + (i % 2); k++) boneClick(graph, { gain: 0.95 - k * 0.15, pitch: 330 + random01(i * 5 + k) * 260, delay: at + k * 0.045, pan })
    tone({ from: 118, to: 52, attack: 0.002, seconds: 0.16, gain: 0.8, delay: at, pan })
    // 皮と筋が、引き伸ばされる
    burst({ filter: 'bandpass', from: 420 + i * 40, to: 980 + i * 60, q: 5, attack: 0.1, seconds: 0.3, gain: 0.5, delay: at + 0.03, pan })
  }
  burst({ filter: 'bandpass', from: 700, to: 1900, q: 1.4, attack: 0.6, seconds: 0.75, gain: 0.55, delay: look })
  for (const from of [311, 330, 466]) tone({ type: 'sawtooth', from, to: from * 1.05, attack: 0.02, seconds: 1.3, gain: 0.1, delay: seen - 0.35, lowpass: 2200 })
  tone({ from: 70, to: 30, attack: 0.002, seconds: 1.2, gain: 1, delay: seen - 0.35 })
  // 細い管を通る息が、次第に届かなくなる
  for (let i = 0; i < 5; i++) burst({ filter: 'bandpass', from: 2300 - i * 180, to: 1500 - i * 160, q: 6, attack: 0.3, seconds: 0.62, gain: 0.5 - i * 0.08, delay: seen + 0.3 + i * 0.78 })
  for (const from of [3150, 3190]) tone({ from, attack: blackout - faint, hold: blackout - faint + 0.3, seconds: blackout - faint + 1.2, gain: 0.07, delay: faint })
  tone({ from: 46, to: 24, attack: 0.4, seconds: 1.6, gain: 0.9, delay: blackout - 0.5 })
}

/** 画面へ引き込まれ、1重外へ出るたびに、世界がテレビの音になって痩せていく */
function playTvLoop(graph: Graph): void {
  const { tone, burst } = graph
  const { onset, lean, inside, off, blackout } = TIMELINE.tvLoop
  /** 映像が切り替わる、砂嵐の一瞬 */
  const cutIn = (delay: number, gain: number): void => {
    burst({ filter: 'highpass', from: 1900, attack: 0.001, seconds: 0.16, gain, delay })
    tone({ type: 'square', from: 124, to: 88, attack: 0.001, seconds: 0.07, gain: gain * 0.5, delay, lowpass: 900 })
    click(graph, delay, gain * 1.2)
  }
  cutIn(onset, 0.6)
  for (let at = onset + 0.4, beat = 0.95; at < off; at += beat, beat = Math.max(beat * 0.93, 0.5)) heartbeat(graph, 0.5, at)
  // 走査線の高い唸りと、引き寄せられる風
  for (const from of [5230, 5262]) tone({ from, attack: inside - lean, hold: off - lean, seconds: off - lean + 0.05, gain: 0.05, delay: lean })
  burst({ filter: 'bandpass', from: 180, to: 2400, q: 0.8, attack: inside - lean - 0.05, seconds: inside - lean + 0.1, gain: 1, delay: lean })
  tone({ type: 'sawtooth', from: 41, to: 118, attack: inside - lean, seconds: inside - lean + 0.1, gain: 0.5, delay: lean, lowpass: 420 })
  tone({ from: 120, to: 26, attack: 0.001, seconds: 1, gain: 1.4, delay: inside })
  cutIn(inside, 1.3)
  // 出るたびに、高くなる
  for (let t = inside, passed = 0; t < off; t += 0.02) {
    if (loopDepth(t) < passed + 1) continue
    passed += 1
    cutIn(t, 0.75 + passed * 0.06)
    tone({ type: 'triangle', from: 82 * 1.19 ** passed, to: 82 * 1.19 ** (passed + 1), attack: 0.01, seconds: 0.5, gain: 0.45, delay: t })
  }
  tone({ type: 'sawtooth', from: 55, to: 440, attack: off - inside - 0.1, seconds: off - inside, gain: 0.3, delay: inside, lowpass: 1900 })
  // 外の誰かが、電源を切る
  click(graph, off, 1.6)
  tone({ from: 5230, to: 160, attack: 0.001, seconds: 0.34, gain: 0.22, delay: off })
  tone({ from: 74, to: 24, attack: 0.002, seconds: 0.9, gain: 1, delay: off })
  // 静まった後に、立ち上がる足音が、遠くで1つ
  hardStep(graph, { gain: 0.3, pitch: 190, delay: blackout + 0.55, pan: 0.2 })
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

/** 自分の靴音。踵が先に着き、つま先が続く。 */
function ownStep({ tone, burst }: Graph, footing: Footing, pace: number, index: number): void {
  const gain = SOUND.ownStep * (0.75 + Math.min(pace, 3.5) * 0.12) * (0.88 + random01(index) * 0.24)
  const pan = index % 2 ? 0.07 : -0.07
  if (footing === 'floor') {
    // 靴を脱いだ足が、床板を踏む
    tone({ from: 92, to: 52, attack: 0.006, seconds: 0.1, gain: gain * 1.1, pan })
    burst({ filter: 'bandpass', from: 420, to: 220, q: 0.8, attack: 0.008, seconds: 0.08, gain: gain * 0.7, pan })
    if (random01(index * 11) > 0.72) tone({ type: 'sawtooth', from: 236, to: 208, attack: 0.03, seconds: 0.16, gain: gain * 0.12, delay: 0.04, lowpass: 900, pan })
    return
  }
  if (footing === 'steel') {
    // 鉄の段板が、踏むたびに響く
    const pitch = 236 + random01(index * 3) * 34
    for (const [ratio, share] of [[1, 0.8], [2.62, 0.34], [4.9, 0.14]] as const) tone({ type: 'triangle', from: pitch * ratio, to: pitch * ratio * 0.97, attack: 0.002, seconds: 0.34 / ratio + 0.06, gain: gain * share, pan })
  }
  const hard = footing === 'slab' ? 1.25 : 1
  tone({ from: 118 * hard, to: 62, attack: 0.002, seconds: 0.07, gain: gain * 1.1, pan })
  burst({ filter: 'bandpass', from: 1500 * hard, to: 620, q: 1.1, attack: 0.002, seconds: 0.05, gain: gain * 0.9, pan })
  burst({ filter: 'bandpass', from: 2500 * hard, to: 1500, q: 0.9, attack: 0.006, seconds: 0.07, gain: gain * 0.38, delay: 0.075, pan })
  // 提げた袋が、脚に擦れる
  if (index % 2) burst({ filter: 'highpass', from: 3800, attack: 0.03, seconds: 0.11, gain: gain * 0.13, delay: 0.05, pan: 0.3 })
}

/** 自動ドアが開いて、店の音が背中で閉まる。 */
function leaveStore({ tone, burst }: Graph): void {
  for (const [i, from] of [740, 587].entries()) tone({ type: 'triangle', from, attack: 0.01, seconds: 1.1, gain: 0.07, delay: 0.1 + i * 0.32, lowpass: 2200 })
  burst({ filter: 'bandpass', from: 520, to: 900, q: 0.8, attack: 0.3, seconds: 1.1, gain: 0.12, delay: 0.5 })
  tone({ from: 92, to: 60, attack: 0.004, seconds: 0.16, gain: 0.16, delay: 1.5 })
}

/** 鍵を開けて、ドアを引く。 */
function playHome(graph: Graph): void {
  const { tone } = graph
  const { unlock, open } = TIMELINE.home
  const gain = SOUND.frontDoor
  for (let i = 0; i < 6; i++) {
    const from = 2900 + random01(i * 7) * 2300
    tone({ type: 'triangle', from, to: from * 0.98, attack: 0.001, seconds: 0.09, gain: gain * 0.1, delay: unlock + random01(i * 3) * 0.4, pan: 0.15 })
  }
  click(graph, unlock + 0.62, gain * 0.9)
  tone({ type: 'sawtooth', from: 210, to: 290, attack: 0.12, seconds: 0.5, gain: gain * 0.09, delay: open, lowpass: 1300 })
}

/** 背中でドアが閉まり、鍵を掛ける。 */
function closeFrontDoor(graph: Graph): void {
  const { tone, burst } = graph
  const { close, light } = TIMELINE.indoors
  const gain = SOUND.frontDoor
  tone({ from: 104, to: 44, attack: 0.002, seconds: 0.3, gain, delay: close })
  burst({ filter: 'bandpass', from: 900, to: 340, q: 0.8, attack: 0.002, seconds: 0.16, gain: gain * 0.7, delay: close })
  click(graph, close + 0.2, gain * 0.7)
  // 人の動きを感じて、玄関の灯が点く
  click(graph, light, gain * 0.35)
}

/** ビニールが擦れる音。 */
function rustleBag({ burst }: Graph, at: number, seconds: number, gain: number): void {
  for (let i = 0; i < seconds * 14; i++) {
    burst({ filter: 'highpass', from: 2600 + random01(i * 5 + at) * 2600, attack: 0.008, seconds: 0.05 + random01(i * 3 + at) * 0.07, gain: gain * (0.4 + random01(i * 9 + at) * 0.6), delay: at + (i / 14) + random01(i + at) * 0.05, pan: 0.2 })
  }
}

/** 弁当を机に置いて、袋から出す。 */
function putSupperDown(graph: Graph): void {
  const { reach, land, slump, pull } = TIMELINE.supper
  const gain = SOUND.frontDoor
  rustleBag(graph, reach, 0.4, gain * 0.1)
  graph.tone({ from: 148, to: 84, attack: 0.002, seconds: 0.1, gain: gain * 0.55, delay: land })
  graph.burst({ filter: 'bandpass', from: 620, to: 380, q: 1, attack: 0.002, seconds: 0.07, gain: gain * 0.4, delay: land })
  rustleBag(graph, slump[0], pull[1] - slump[0], gain * 0.17)
}

/** 椅子に腰を下ろし、弁当の蓋を開けて箸を割る。最後に、テレビが点く。 */
function takeSeat(graph: Graph): void {
  const { tone, burst } = graph
  const { down, lid, dim, tvOn } = TIMELINE.seated
  const gain = SOUND.frontDoor
  burst({ filter: 'bandpass', from: 760, to: 300, q: 0.7, attack: 0.08, seconds: 0.5, gain: gain * 0.4, delay: down[1] - 0.35 })
  // 椅子の木が軋む
  tone({ type: 'sawtooth', from: 330, to: 262, attack: 0.05, seconds: 0.24, gain: gain * 0.06, delay: down[1] - 0.1, lowpass: 1100 })
  burst({ filter: 'bandpass', from: 2300, to: 1500, q: 1.6, attack: 0.002, seconds: 0.05, gain: gain * 0.4, delay: lid[0], pan: 0.3 })
  burst({ filter: 'bandpass', from: 1900, to: 1300, q: 1.6, attack: 0.002, seconds: 0.06, gain: gain * 0.3, delay: lid[0] + 0.14, pan: 0.3 })
  click(graph, lid[1] + 0.1, gain * 0.5)
  // 人の動きが途切れて、玄関の灯が消える
  click(graph, dim[0], gain * 0.3)
  click(graph, tvOn, gain)
  tone({ from: 120, to: 1500, attack: 0.05, seconds: 0.3, gain: gain * 0.07, delay: tvOn })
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
function dripOnFloor({ tone, burst }: Graph, gain: number, seed: number, delay = 0): void {
  const from = 620 + random01(seed) * 260
  tone({ from, to: from * 2.1, attack: 0.004, seconds: 0.09, gain, delay, pan: 0.1 })
  tone({ from: from * 1.5, to: from * 2.6, attack: 0.004, seconds: 0.06, gain: gain * 0.5, delay: delay + 0.07, pan: 0.1 })
  burst({ filter: 'highpass', from: 2600, seconds: 0.03, gain: gain * 0.25, delay, pan: 0.1 })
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

interface VoiceOptions {
  bus?: Bus
  gain: number
  pitch: number
  delay?: number
  pan?: number
}

/** 猫を真似た人の声。「に」で細く入り、「ゃあ」で口が開いて、尻すぼみに下がる。 */
function mew({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  const open = delay + 0.24
  tone({ bus, type: 'sawtooth', from: pitch * 1.02, to: pitch * 1.34, attack: 0.07, seconds: 0.32, gain: gain * 0.7, delay, pan, lowpass: 620 })
  burst({ bus, filter: 'bandpass', from: 2250, to: 1500, q: 7, attack: 0.05, seconds: 0.3, gain: gain * 0.3, delay, pan })
  // 2つの高さをわずかにずらし、喉の掠れを出す
  for (const [detune, level] of [[1, 1], [1.013, 0.55]] as const) {
    tone({ bus, type: 'sawtooth', from: pitch * 1.34 * detune, to: pitch * 0.82 * detune, attack: 0.09, hold: 0.42, seconds: 1.05, gain: gain * level, delay: open, pan, lowpass: 1350 })
  }
  burst({ bus, filter: 'bandpass', from: 1250, to: 820, q: 6, attack: 0.1, seconds: 0.95, gain: gain * 0.75, delay: open, pan })
  burst({ bus, filter: 'bandpass', from: 2700, to: 2200, q: 5, attack: 0.1, seconds: 0.8, gain: gain * 0.22, delay: open, pan })
}

/** 厚い葉どうしが擦れ、軋む音。 */
function rustle({ burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  for (let i = 0; i < 6; i++) {
    const at = delay + i * 0.085 + random01(pitch + i * 3) * 0.05
    burst({ bus, filter: 'bandpass', from: pitch * (2.4 + random01(pitch * 2 + i)), to: pitch * 1.7, q: 1.6, attack: 0.02, seconds: 0.13, gain: gain * (0.5 + random01(i * 7 + pitch) * 0.5), delay: at, pan })
  }
  burst({ bus, filter: 'bandpass', from: pitch * 0.9, to: pitch * 1.25, q: 9, attack: 0.05, seconds: 0.22, gain: gain * 0.6, delay: delay + 0.32, pan })
}

/** 張った樹脂が、押されて軋む音。 */
function strainResin({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  for (let i = 0; i < 4; i++) {
    const at = delay + i * 0.11 + random01(pitch + i) * 0.05
    tone({ bus, type: 'sawtooth', from: pitch * (1 + i * 0.12), to: pitch * (1.35 + i * 0.1), attack: 0.03, seconds: 0.13, gain: gain * 0.5, delay: at, pan, lowpass: 1500 })
    burst({ bus, filter: 'bandpass', from: pitch * 6, to: pitch * 8.5, q: 7, attack: 0.02, seconds: 0.1, gain, delay: at, pan })
  }
}

/** 樹脂の硬い踵が、床を打つ音。遅れて、関節が鳴る。 */
function hardStep({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  tone({ bus, type: 'triangle', from: pitch, to: pitch * 0.55, attack: 0.001, seconds: 0.09, gain, delay, pan })
  burst({ bus, filter: 'bandpass', from: pitch * 5.5, q: 2.2, attack: 0.001, seconds: 0.045, gain: gain * 1.1, delay, pan })
  for (const at of [0.13, 0.19]) burst({ bus, filter: 'bandpass', from: pitch * 8, to: pitch * 6, q: 9, attack: 0.002, seconds: 0.03, gain: gain * 0.5, delay: delay + at, pan })
}

/** 紙1枚を隔てて、手のひらが壁の内側を擦る音。 */
function rubWall({ tone, burst }: Graph, gain: number, seed: number, delay = 0, pan = 0): void {
  tone({ from: 88 + random01(seed) * 16, to: 46, attack: 0.004, seconds: 0.2, gain, delay, pan })
  burst({ filter: 'lowpass', from: 520, to: 240, attack: 0.15, seconds: 0.75, gain: gain * 0.9, delay: delay + 0.08, pan })
  burst({ filter: 'bandpass', from: 1700, to: 2500, q: 1.8, attack: 0.25, seconds: 0.6, gain: gain * 0.3, delay: delay + 0.12, pan })
}

/** 厚い本の頁がめくられ、背が板を擦る音。 */
function shuffleBooks({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  for (let i = 0; i < 3; i++) {
    burst({ bus, filter: 'highpass', from: pitch * 1.9, to: pitch * 3.4, attack: 0.03, seconds: 0.12, gain: gain * (0.35 + random01(pitch + i) * 0.3), delay: delay + i * 0.13, pan })
  }
  burst({ bus, filter: 'bandpass', from: pitch * 0.5, to: pitch * 0.32, q: 1.6, attack: 0.12, seconds: 0.5, gain, delay: delay + 0.32, pan })
  tone({ bus, from: 128, to: 74, attack: 0.003, seconds: 0.13, gain: gain * 0.8, delay: delay + 0.8, pan })
}

/** 濡れた硬い玉が、板に落ちて転がる音。 */
function rollBall({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  for (const [i, at] of [0, 0.19, 0.31, 0.38].entries()) {
    tone({ bus, type: 'triangle', from: pitch * (1 + i * 0.05), to: pitch * 0.7, attack: 0.001, seconds: 0.05, gain: gain * 0.6 ** i, delay: delay + at, pan })
    burst({ bus, filter: 'lowpass', from: 1700, to: 500, attack: 0.001, seconds: 0.05, gain: gain * 0.8 * 0.6 ** i, delay: delay + at, pan })
  }
  for (let i = 0; i < 7; i++) burst({ bus, filter: 'bandpass', from: pitch * 0.9, to: pitch * 0.6, q: 3, attack: 0.02, seconds: 0.09, gain: gain * 0.3 * (1 - i / 8), delay: delay + 0.42 + i * 0.075, pan })
}

/** 郵便受けの、薄い金属の蓋が鳴る音。 */
function clackSlot({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  for (const [i, at] of [0, 0.085].entries()) {
    const level = gain * (i === 0 ? 0.6 : 1)
    for (const [ratio, share] of [[1, 0.5], [2.71, 0.3], [4.36, 0.16]] as const) tone({ bus, type: 'triangle', from: pitch * ratio, to: pitch * ratio * 0.985, attack: 0.001, seconds: 0.2 / ratio + 0.05, gain: level * share, delay: delay + at, pan })
    burst({ bus, filter: 'bandpass', from: pitch * 5, q: 1.4, attack: 0.001, seconds: 0.04, gain: level, delay: delay + at, pan })
  }
}

/** はがきが口を擦って落ち、床に当たる音。 */
function dropCard({ burst }: Graph, { bus = 'room', gain, delay = 0, pan = 0 }: Omit<VoiceOptions, 'pitch'>): void {
  burst({ bus, filter: 'bandpass', from: 1900, to: 3100, q: 1.2, attack: 0.05, seconds: 0.13, gain: gain * 0.7, delay, pan })
  burst({ bus, filter: 'bandpass', from: 1500, to: 800, q: 1, attack: 0.002, seconds: 0.06, gain, delay: delay + 0.72, pan })
  burst({ bus, filter: 'highpass', from: 2600, attack: 0.06, seconds: 0.22, gain: gain * 0.3, delay: delay + 0.76, pan })
}

/** 切れかけた電球が瞬く音。 */
function buzzBulb({ tone, burst }: Graph, gain: number, delay = 0): void {
  for (const at of [0, 0.22]) {
    burst({ filter: 'bandpass', from: 3600, q: 4, attack: 0.001, seconds: 0.025, gain, delay: delay + at, pan: -0.6 })
    tone({ type: 'sawtooth', from: 100, attack: 0.004, seconds: 0.09, gain: gain * 0.4, delay: delay + at + 0.02, pan: -0.6, lowpass: 1600 })
  }
}

/** 硬い指先が、薄い容器を順に叩く音。 */
function drumFingers({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  for (let i = 0; i < 4; i++) {
    const at = delay + i * 0.085
    tone({ bus, type: 'triangle', from: pitch * (1 + i * 0.07), to: pitch * 0.8, attack: 0.001, seconds: 0.05, gain: gain * (0.7 + i * 0.1), delay: at, pan })
    burst({ bus, filter: 'bandpass', from: pitch * 4.2, q: 2.4, attack: 0.001, seconds: 0.028, gain: gain * 0.8, delay: at, pan })
  }
}

/** 濡れたガラスを、指の腹が擦る音。 */
function rubGlass({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions, seconds = 0.26): void {
  tone({ bus, type: 'sawtooth', from: pitch, to: pitch * 1.22, attack: seconds * 0.3, seconds, gain, delay, pan, lowpass: 3000 })
  burst({ bus, filter: 'bandpass', from: pitch * 2.6, to: pitch * 3.3, q: 5, attack: seconds * 0.3, seconds, gain: gain * 2.4, delay, pan })
}

/** 撮影の機械が唸り、光る音。 */
function xrayBuzz({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  for (const ratio of [1, 2.01, 3.98]) tone({ bus, type: 'square', from: pitch * ratio, attack: 0.012, hold: 0.24, seconds: 0.62, gain: gain / ratio, delay, pan, lowpass: 1500 })
  burst({ bus, filter: 'bandpass', from: 3400, q: 5, attack: 0.001, seconds: 0.05, gain: gain * 1.8, delay, pan })
}

/** 骨と骨が当たって鳴る、乾いた音。 */
function boneClick({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  tone({ bus, type: 'triangle', from: pitch, to: pitch * 0.72, attack: 0.001, seconds: 0.055, gain, delay, pan })
  burst({ bus, filter: 'bandpass', from: pitch * 3.1, q: 5, attack: 0.001, seconds: 0.03, gain: gain * 1.2, delay, pan })
}

/** 樹脂の胸を押し込む音。底まで押すと、中の金具が鳴る。 */
function pressChest({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  tone({ bus, from: pitch, to: pitch * 0.5, attack: 0.004, seconds: 0.18, gain, delay, pan })
  burst({ bus, filter: 'lowpass', from: 700, to: 240, attack: 0.01, seconds: 0.14, gain: gain * 0.6, delay, pan })
  for (const at of [0.12, 0.3]) burst({ bus, filter: 'bandpass', from: 2700, q: 8, attack: 0.001, seconds: 0.022, gain: gain * (at < 0.2 ? 0.95 : 0.5), delay: delay + at, pan })
}

/** 樹脂の胸へ息が出入りする、笛のように細い音。 */
function resinBreath({ burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions, seconds: number): void {
  burst({ bus, filter: 'bandpass', from: pitch, to: pitch * 1.7, q: 3.2, attack: seconds * 0.3, seconds: seconds * 0.44, gain, delay, pan })
  burst({ bus, filter: 'bandpass', from: pitch * 1.4, to: pitch * 0.7, q: 2.4, attack: seconds * 0.12, seconds: seconds * 0.46, gain: gain * 0.9, delay: delay + seconds * 0.48, pan })
}

/** 洗濯槽の中で、水が落ちる音。thud は、重い物が一緒に落ちる強さ。 */
function sloshDrum({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions, thud: number): void {
  burst({ bus, filter: 'bandpass', from: pitch * 2, to: pitch, q: 1.2, attack: 0.09, seconds: 0.5, gain, delay, pan })
  for (let i = 0; i < 4; i++) tone({ bus, from: pitch * (0.9 + random01(pitch + i) * 0.8), to: pitch * (1.7 + random01(i * 3) * 0.7), attack: 0.01, seconds: 0.07, gain: gain * 0.3, delay: delay + 0.12 + i * 0.08, pan })
  if (thud > 0) tone({ bus, from: 96, to: 44, attack: 0.002, seconds: 0.2, gain: gain * thud, delay: delay + 0.06, pan })
}

/** 湿った大きなまぶたが、剥がれて開く音。 */
/** インターホンの呼び鈴。2つの音が落ちる */
function ringDoorbell({ tone }: Graph, { bus = 'room', gain, delay = 0, pan = 0 }: Omit<VoiceOptions, 'pitch'>): void {
  for (const [i, from] of [659, 523].entries()) {
    tone({ bus, type: 'triangle', from, to: from * 0.997, attack: 0.004, seconds: 0.95, gain, delay: delay + i * 0.42, pan })
    tone({ bus, from: from * 2.76, attack: 0.002, seconds: 0.3, gain: gain * 0.22, delay: delay + i * 0.42, pan })
  }
}

/** 通話の繋がった、玄関の外の雑音 */
function lineNoise({ burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions, seconds: number): void {
  burst({ bus, filter: 'bandpass', from: pitch, to: pitch * 0.9, q: 0.9, attack: 0.02, hold: seconds * 0.8, seconds, gain, delay, pan })
}

/** 布が張り、擦れる音 */
function pullCloth({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions, seconds: number): void {
  burst({ bus, filter: 'bandpass', from: pitch, to: pitch * 1.5, q: 0.8, attack: seconds * 0.5, seconds, gain, delay, pan })
  tone({ bus, from: 96, to: 70, attack: 0.02, seconds: seconds * 0.5, gain: gain * 0.4, delay, pan })
}

/** 木の戸が軋む音 */
/** 張った物が割れて、筋が走る音。 */
function splitAir({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  burst({ bus, filter: 'highpass', from: 2600, attack: 0.0008, seconds: 0.05, gain, delay, pan })
  tone({ bus, type: 'square', from: pitch, to: pitch * 0.35, attack: 0.0008, seconds: 0.05, gain: gain * 0.6, delay, pan, lowpass: 3800 })
  for (let i = 0; i < 9; i++) burst({ bus, filter: 'bandpass', from: 3400 + random01(pitch + i * 7) * 4200, q: 9, attack: 0.0006, seconds: 0.03, gain: gain * (0.7 - i * 0.06), delay: delay + 0.03 + i * 0.021 * (1 + random01(i)), pan })
}

/** 細い針が、硬い物に当たって鳴る音。 */
function tinkNeedle({ tone }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  tone({ bus, from: pitch, attack: 0.0006, seconds: 0.09, gain, delay, pan })
  tone({ bus, from: pitch * 2.71, attack: 0.0006, seconds: 0.045, gain: gain * 0.5, delay, pan })
}

/** 4本の爪が、板や壁紙を引き裂いていく音。 */
function rakeClaws({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions, seconds: number): void {
  for (let i = 0; i < 4; i++) burst({ bus, filter: 'bandpass', from: pitch * (1 + i * 0.23), to: pitch * (0.58 + i * 0.13), q: 5, attack: 0.012, hold: seconds * 0.7, seconds, gain: gain * 0.5, delay: delay + i * 0.017, pan })
  for (let i = 0; i < 16; i++) burst({ bus, filter: 'bandpass', from: pitch * (1.4 + random01(pitch + i) * 2.2), q: 4, attack: 0.001, seconds: 0.028, gain: gain * (0.45 + 0.4 * random01(i * 3)), delay: delay + ((i + random01(i * 7)) / 16) * seconds, pan })
  tone({ bus, type: 'sawtooth', from: 104, to: 66, attack: 0.01, seconds, gain: gain * 0.6, delay, pan, lowpass: 420 })
}

/** 大きな獣の、喉の奥の唸り。声帯の震えを、1つずつ並べる。 */
function growl({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions, seconds: number): void {
  const count = Math.floor(seconds * 19)
  for (let i = 0; i < count; i++) {
    const swell = Math.sin(((i + 1) / (count + 1)) * Math.PI) ** 0.6
    const at = delay + (i / count) * seconds + random01(pitch + i) * 0.012
    tone({ bus, type: 'sawtooth', from: pitch * (1.1 + random01(i * 3) * 0.25), to: pitch * 0.72, attack: 0.006, seconds: 0.085, gain: gain * swell * (0.7 + 0.3 * random01(i * 5)), delay: at, pan, lowpass: 640 })
  }
  burst({ bus, filter: 'bandpass', from: pitch * 5, to: pitch * 3.4, q: 1.1, attack: seconds * 0.35, seconds, gain: gain * 0.55, delay, pan })
}

/** 暴風の一吹き。窓の隙間で笛のように鳴り、ガラスと棚が震える。 */
function howl({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions, seconds: number): void {
  burst({ bus, filter: 'lowpass', from: pitch * 0.5, to: pitch * 1.4, attack: seconds * 0.35, hold: seconds * 0.6, seconds, gain: gain * 1.3, delay, pan: pan * 0.4 })
  for (const [i, ratio] of [1.5, 2.3, 3.1].entries()) burst({ bus, filter: 'bandpass', from: pitch * ratio * 0.7, to: pitch * ratio * (1.15 + i * 0.1), q: 9, attack: seconds * (0.3 + i * 0.12), hold: seconds * 0.55, seconds: seconds * (0.95 - i * 0.12), gain: gain * (0.8 - i * 0.2), delay: delay + i * 0.16, pan })
  tone({ bus, from: 43, to: 34, attack: seconds * 0.3, seconds, gain: gain * 0.7, delay })
  const count = Math.floor(seconds * 9)
  for (let i = 0; i < count; i++) {
    const swell = Math.sin(((i + 1) / (count + 1)) * Math.PI)
    burst({ bus, filter: 'bandpass', from: 1500 + random01(pitch + i) * 2300, q: 8, attack: 0.001, seconds: 0.045, gain: gain * 0.42 * swell, delay: delay + (i / count) * seconds + random01(i * 3) * 0.06, pan: pan + random01(i * 7) * 0.5 - 0.25 })
  }
}

/** 大きな口が、柱と瓦をまとめて噛み砕く一噛み。 */
function crunch({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  tone({ bus, from: pitch, to: pitch * 0.42, attack: 0.004, seconds: 0.42, gain: gain * 1.2, delay, pan })
  burst({ bus, filter: 'lowpass', from: 1300, to: 200, attack: 0.004, seconds: 0.4, gain, delay, pan })
  for (let i = 0; i < 15; i++) {
    const at = delay + random01(pitch + i) ** 1.6 * 0.4
    burst({ bus, filter: 'bandpass', from: 500 + random01(i * 3 + pitch) * 1700, q: 3.5, attack: 0.001, seconds: 0.05, gain: gain * (0.35 + 0.5 * random01(i * 5)), delay: at, pan })
  }
}

/** 鼻を鳴らして、匂いを嗅ぐ音。短く3度吸い、1度吐く。 */
function sniff({ burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  for (let i = 0; i < 3; i++) burst({ bus, filter: 'bandpass', from: pitch, to: pitch * 1.9, q: 1.7, attack: 0.05, seconds: 0.13, gain: gain * (0.75 + i * 0.12), delay: delay + i * 0.17, pan })
  burst({ bus, filter: 'bandpass', from: pitch * 0.9, to: pitch * 0.4, q: 1, attack: 0.04, seconds: 0.46, gain, delay: delay + 0.56, pan })
}

function creakDoor({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions, seconds: number): void {
  for (let i = 0; i < 7; i++) tone({ bus, type: 'sawtooth', from: pitch * (1 + i * 0.06), to: pitch * (1.1 + i * 0.06), attack: 0.01, seconds: seconds / 8, gain: gain * 0.4, delay: delay + (i * seconds) / 7, pan, lowpass: 1700 })
  burst({ bus, filter: 'bandpass', from: pitch * 3, q: 3, attack: seconds * 0.5, seconds, gain: gain * 0.4, delay, pan })
}

function peelLid({ tone, burst }: Graph, { bus = 'room', gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  for (let i = 0; i < 9; i++) burst({ bus, filter: 'bandpass', from: pitch * (5 + random01(i + pitch) * 8), to: pitch * 14, q: 4, attack: 0.006, seconds: 0.07, gain: gain * (0.4 + i * 0.07), delay: delay + i * 0.055 + random01(i * 3) * 0.03, pan })
  burst({ bus, filter: 'lowpass', from: 220, to: 700, attack: 0.3, seconds: 0.9, gain: gain * 1.1, delay, pan })
  tone({ bus, from: pitch * 0.7, to: pitch * 1.3, attack: 0.25, seconds: 0.9, gain: gain * 0.6, delay, pan })
}

/** 濡れた素足が、板に貼り付いて離れる音。seed で1歩ごとに変える。 */
function wetStep({ tone, burst }: Graph, gain: number, seed: number, delay = 0, pan = 0): void {
  tone({ from: 116 + random01(seed) * 24, to: 56, attack: 0.002, seconds: 0.13, gain, delay, pan })
  burst({ filter: 'lowpass', from: 1500, to: 380, attack: 0.002, seconds: 0.09, gain: gain * 0.9, delay, pan })
  burst({ filter: 'bandpass', from: 850, to: 2300, q: 3, attack: 0.03, seconds: 0.09, gain: gain * 0.35, delay: delay + 0.15, pan })
}

/** 1人分の咳。2〜3回続けて咳き込む。 */
function cough({ tone, burst }: Graph, { gain, pitch, delay = 0, pan = 0 }: VoiceOptions): void {
  const count = 2 + Math.floor(random01(pitch * 1.7) * 2)
  for (let i = 0; i < count; i++) {
    const at = delay + i * (0.27 + random01(pitch * 3) * 0.08)
    const level = gain * (1 - i * 0.22)
    burst({ filter: 'bandpass', from: 1150, to: 520, q: 1.3, attack: 0.006, seconds: 0.17, gain: level, delay: at, pan })
    burst({ filter: 'highpass', from: 2400, attack: 0.004, seconds: 0.05, gain: level * 0.25, delay: at, pan })
    tone({ type: 'sawtooth', from: pitch * 1.25, to: pitch * 0.7, attack: 0.012, seconds: 0.15, gain: level * 0.6, delay: at + 0.015, pan, lowpass: 820 })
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

/** 回を追って大きくなる音が、大きくなりきるまでの秒数 */
const SWELL_SECONDS = 17
/** ANM-50 の後、街灯が瞬く前に、濡れた足音が近づいてくる秒数 */
const WADE_SECONDS = 3.4

/** 等間隔に鳴らす。grown は、だんだん大きくする音に使う回数で、SWELL_SECONDS を過ぎると増えない */
const every = (from: number, to: number, step: number, play: (graph: Graph, index: number, grown: number) => void): RelayCue[] =>
  Array.from({ length: Math.max(Math.ceil((to - from) / step), 0) }, (_, i) => ({
    at: from + i * step,
    play: (graph) => play(graph, i, Math.min(i, Math.max(Math.floor((SWELL_SECONDS - from) / step), 0))),
  }))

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
  link: melody([[0.05, 440, 0.6], [0.2, 587, 0.9]], 0.2),
  eyecatch: melody([[0.1, 440, 0.8], [0.35, 587, 0.8], [0.6, 494, 0.8], [0.95, 370, 2], [0.95, 587, 2]], 0.36),
  ending: melody([[0.2, 587, 1.4], [1.1, 494, 1.4], [2, 440, 1.4], [2.9, 392, 1.6], [4, 294, 3.2], [4, 370, 3.2], [4, 440, 3.2]], 0.22),
}

/** 異変が初めて映ってすぐの時刻（演出の秒数） */
const startOf = (effect: TvEffect): number => (HEAD_START[effect] ?? 0) + 0.1

/** 現場の音の合図。映像だけで気づかせる異変（7-8 以降と、8-5 でわかりにくくしたもの）には付けない */
const RELAY_CUES: Partial<Record<TvEffect, readonly RelayCue[]>> = {
  // 予想表が出ると空気が焼け、鉛の粒が屋上を打つ
  heatForecast: [
    ...every(0.6, EFFECT_LIMIT, 2.4, ({ burst }, _, grown) =>
      burst({ bus: 'tv', filter: 'highpass', from: 2600, to: 3600, attack: 1.1, seconds: 2.3, gain: 0.07 + grown * 0.015 }),
    ),
    ...every(2, EFFECT_LIMIT, 0.46, ({ tone, burst }, i, grown) => {
      const delay = random01(i * 3) * 0.4
      const from = 520 + random01(i) * 380
      tone({ bus: 'tv', type: 'triangle', from, to: from * 0.8, attack: 0.001, seconds: 0.14, gain: 0.12 + grown * 0.006, delay })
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
    ...every(4.8, EFFECT_LIMIT, 2.6, ({ burst }, _, grown) => {
      burst({ bus: 'tv', filter: 'bandpass', from: 600, to: 940, q: 1.4, attack: 0.6, seconds: 0.9, gain: 0.15 + grown * 0.07 })
      burst({ bus: 'tv', filter: 'bandpass', from: 880, to: 470, q: 1.4, attack: 0.25, seconds: 1.2, gain: 0.18 + grown * 0.07, delay: 1 })
    }),
  ],
  // 呼び込みの鐘の向こうで、火が爆ぜ、内側から扉が叩かれる
  burntBuilding: [
    ...every(1.6, EFFECT_LIMIT, 4.6, ({ tone }) => {
      for (let k = 0; k < 9; k++) for (const from of [1567, 2637]) tone({ bus: 'tv', type: 'triangle', from, attack: 0.002, seconds: 0.3, gain: 0.06, delay: k * 0.11 })
    }),
    ...every(3, EFFECT_LIMIT, 0.6, ({ burst }, i) => {
      for (let k = 0; k < 2; k++) burst({ bus: 'tv', filter: 'bandpass', from: 1400 + random01(i * 5 + k) * 2400, q: 3, attack: 0.001, seconds: 0.025, gain: 0.35, delay: random01(i * 9 + k) * 0.6 })
    }),
    ...every(3, EFFECT_LIMIT, 1.15, ({ tone }, i, grown) => {
      for (let k = 0; k < 4; k++) tone({ bus: 'tv', from: 220 + random01(i + k) * 40, to: 172, attack: 0.003, seconds: 0.12, gain: 0.16 + grown * 0.025, delay: random01(i * 7 + k) * 1.1 })
    }),
  ],
  // 川の中継に、寄せる波・蝉・ウグイスが同時に入る
  brokenSeason: [
    ...every(1, EFFECT_LIMIT, 4.2, ({ burst }) => burst({ bus: 'tv', filter: 'bandpass', from: 420, to: 1500, q: 0.5, attack: 2, seconds: 4, gain: 0.3 })),
    ...every(2, EFFECT_LIMIT, 1.5, ({ burst }) => {
      for (let k = 0; k < 14; k++) burst({ bus: 'tv', filter: 'bandpass', from: 4400, q: 9, attack: 0.03, seconds: 0.085, gain: 0.2, delay: k * 0.1 })
    }),
    ...every(3, EFFECT_LIMIT, 4.4, (graph) => warble(graph, 0.13, 0, 'tv')),
  ],
  // 住人の足音に、少し遅れてもう1人分が重なる。立ち止まっても、片方だけ歩き続ける
  secondTenant: [
    ...every(0.8, EFFECT_LIMIT, 0.62, ({ tone, burst }, i) => {
      const step = (gain: number, from: number, delay: number): void => {
        tone({ bus: 'tv', from, to: 172, attack: 0.004, seconds: 0.11, gain, delay })
        burst({ bus: 'tv', filter: 'bandpass', from: 700, to: 420, attack: 0.004, seconds: 0.07, gain: gain * 0.5, delay })
      }
      if (i % 9 < 6) step(0.35, 250, 0)
      if (i > 2) step(0.26, 208, 0.21)
    }),
    ...every(3.6, EFFECT_LIMIT, 3.2, ({ burst }) => {
      burst({ bus: 'tv', filter: 'bandpass', from: 560, to: 900, q: 1.4, attack: 0.7, seconds: 1, gain: 0.22 })
      burst({ bus: 'tv', filter: 'bandpass', from: 820, to: 440, q: 1.4, attack: 0.3, seconds: 1.4, gain: 0.25, delay: 1.2 })
    }),
  ],
  doorKnock: KNOCK_TIMES.map((at) => ({ at, play: (graph) => knockDoor(graph, SOUND.knock, 0, 'tv') })),
  // 拍手・笑い声・行進曲。原稿の声は聞こえない
  cheerfulMourning: [
    ...every(ANOMALY_TIMING.cheerDelay, EFFECT_LIMIT, 0.5, ({ burst }, i) => {
      for (let k = 0; k < 9; k++) {
        burst({ bus: 'tv', filter: 'bandpass', from: 1000 + random01(i * 11 + k) * 1500, q: 1.6, attack: 0.001, seconds: 0.035, gain: 0.32 * SOUND.cheer, delay: random01(i * 13 + k * 3) * 0.5 })
      }
    }),
    ...every(ANOMALY_TIMING.cheerDelay + 0.6, EFFECT_LIMIT, 0.85, (graph, i) =>
      laugh(graph, { bus: 'tv', gain: 0.3 * SOUND.cheer, pitch: 190 + random01(i * 3) * 190, delay: random01(i * 5) * 0.4 }),
    ),
    ...every(ANOMALY_TIMING.cheerDelay, EFFECT_LIMIT, 0.21, ({ tone }, i) => {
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
    ...every(ANOMALY_TIMING.ghostTouch + 1, EFFECT_LIMIT, 3.1, ({ burst }) =>
      burst({ bus: 'tv', filter: 'bandpass', from: 950, to: 460, q: 1.3, attack: 0.5, seconds: 1.8, gain: 0.4 }),
    ),
  ],
  // うなりを伴う高い耳鳴りが、視線とともに強まる
  stareAnchor: every(ANOMALY_TIMING.stareDelay, EFFECT_LIMIT, 2, ({ tone }, _, grown) => {
    for (const from of [1180, 1187]) tone({ bus: 'tv', from, attack: 1.1, seconds: 2.4, gain: Math.min(0.02 + grown * 0.012, 0.08) })
  }),
  // 机に滴る水
  soakedAnchor: every(0.8, EFFECT_LIMIT, 0.72, ({ tone }, i) => {
    const from = 760 + random01(i * 3) * 420
    tone({ bus: 'tv', from, to: from * 1.9, attack: 0.003, seconds: 0.07, gain: 0.2 + random01(i) * 0.15, delay: random01(i * 7) * 0.5 })
  }),
  // 声に被さる、ごく弱い信号音。放送は何事もなく続く
  censoredAnchor: every(1.5, EFFECT_LIMIT, 4.2, ({ tone }) => tone({ bus: 'tv', from: 1000, attack: 0.02, seconds: 0.5, gain: 0.05 })),
  // どこかの玄関の錠が回る音
  namedWarning: [
    ...every(6, EFFECT_LIMIT, 3.6, ({ tone, burst }) => {
      for (const delay of [0, 0.16]) {
        burst({ bus: 'tv', filter: 'bandpass', from: 2500, q: 3, attack: 0.001, seconds: 0.04, gain: 0.8, delay })
        tone({ bus: 'tv', type: 'triangle', from: 380, to: 230, seconds: 0.07, gain: 0.4, delay })
      }
    }),
  ],
  // どこかの家で物が動く音
  poltergeistNews: [
    ...every(5, EFFECT_LIMIT, 2.6, ({ tone, burst }, i, grown) => {
      for (let k = 0; k < 6; k++) burst({ bus: 'tv', filter: 'bandpass', from: 1500 + random01(i * 7 + k) * 1900, q: 7, attack: 0.001, seconds: 0.045, gain: 0.14 + grown * 0.03, delay: k * 0.09 })
      tone({ bus: 'tv', from: 230, to: 172, attack: 0.003, seconds: 0.14, gain: 0.25 + grown * 0.05, delay: 0.62 })
    }),
  ],
  // 裸足が、雪を踏み抜いて近づいてくる
  snowFootprints: every(0, EFFECT_LIMIT, ANOMALY_TIMING.footstepSeconds, ({ burst }, i, grown) => {
    const gain = 0.16 + grown * 0.009
    burst({ bus: 'tv', filter: 'bandpass', from: 1300 + random01(i) * 500, to: 620, q: 0.9, attack: 0.02, seconds: 0.17, gain })
    burst({ bus: 'tv', filter: 'highpass', from: 3400, attack: 0.05, seconds: 0.12, gain: gain * 0.5, delay: 0.07 })
  }),
  // 線が跳ねるたびに、病室の機械の音が、かすかに混じる
  pulseChart: pulseBeats(ANOMALY_TIMING.pulse).map((at) => ({ at, play: ({ tone }: Graph) => tone({ bus: 'tv', from: 880, attack: 0.004, hold: 0.06, seconds: 0.1, gain: 0.07 }) })),
  // 雨の音が途切れ、細い金属の音に変わる
  needleRain: every(0.1, EFFECT_LIMIT, 0.075, (graph, i) => {
    tinkNeedle(graph, { bus: 'tv', gain: 0.05 + random01(i) * 0.09, pitch: 2500 + random01(i * 3) * 3300 })
    if (i % 7 === 3) splitAir(graph, { bus: 'tv', gain: 0.07, pitch: 1300 })
  }),
  // 誰もいないはずの部屋の奥で、ときどき床が小さく鳴る
  emptyWindow: every(4, EFFECT_LIMIT, 6.3, (graph, i) => creakDoor(graph, { bus: 'tv', gain: 0.16 + 0.05 * random01(i), pitch: 150 + random01(i * 3) * 60 }, 0.5)),
  // 写真の人物が、小さく鳴く
  humanPhoto: every(3.4, EFFECT_LIMIT, 4.6, (graph, _, grown) => mew(graph, { bus: 'tv', gain: 0.07 + grown * 0.03, pitch: 176 })),
  // 地鳴りが先に届き、揺れる物が鳴る
  futureDisaster: every(3, EFFECT_LIMIT, 3.4, ({ tone, burst }, i, grown) => {
    tone({ bus: 'tv', type: 'sawtooth', from: 176, to: 190, attack: 1.4, seconds: 3, gain: 0.1 + grown * 0.03, lowpass: 420 })
    for (let k = 0; k < 7; k++) {
      burst({ bus: 'tv', filter: 'bandpass', from: 2300 + random01(i * 9 + k) * 1500, q: 9, attack: 0.001, seconds: 0.04, gain: 0.12 + grown * 0.05, delay: 1 + k * 0.13 })
    }
  }),
  // 誰もいない通りに、人の声だけが増えていく
  impossibleStat: every(1, EFFECT_LIMIT, 0.42, ({ burst }, i, grown) => {
    const voices = 1 + Math.floor(grown / 9)
    for (let k = 0; k < voices; k++) {
      const [low] = VOWELS[Math.floor(random01(i * 5 + k) * VOWELS.length)]
      burst({ bus: 'tv', filter: 'bandpass', from: low, to: low * 0.86, q: 7, attack: 0.08, seconds: 0.3, gain: 0.28, delay: random01(i + k * 3) * 0.3 })
    }
  }),
  endlessBroadcast: every(1.6, EFFECT_LIMIT, 0.95, ({ tone }, i, grown) => {
    const from = LULLABY[i % LULLABY.length] * (1 - grown * 0.006)
    tone({ bus: 'tv', type: 'triangle', from, seconds: 1.5, gain: 0.09 })
    tone({ bus: 'tv', from: from * 3.01, seconds: 0.5, gain: 0.025 })
  }),
  // 立ち上る雲の下から、長い轟きが届き続ける
  mushroomCloud: [
    { at: startOf('mushroomCloud'), play: ({ burst }) => burst({ bus: 'tv', filter: 'lowpass', from: 1400, to: 260, attack: 0.3, seconds: 4, gain: 0.8 }) },
    ...every(startOf('mushroomCloud'), EFFECT_LIMIT, 7, ({ tone, burst }) => {
      burst({ bus: 'tv', filter: 'bandpass', from: 340, to: 210, q: 0.6, attack: 1.2, seconds: 9, gain: 0.8 })
      tone({ bus: 'tv', type: 'sawtooth', from: 190, to: 172, attack: 1, seconds: 7, gain: 0.25, lowpass: 600 })
    }),
  ],
  // 落ちる間は、音がしない。光ってからずいぶん遅れて、遠くの轟きだけが届く
  meteor: every(ANOMALY_TIMING.meteorFall + 2.2, EFFECT_LIMIT, ANOMALY_TIMING.meteorPeriod, ({ tone, burst }) => {
    burst({ bus: 'tv', filter: 'lowpass', from: 520, to: 150, attack: 0.25, seconds: 4.5, gain: 0.6 })
    tone({ bus: 'tv', type: 'sawtooth', from: 120, to: 78, attack: 0.3, seconds: 3.4, gain: 0.2, lowpass: 320 })
  }),
  // 撮影者の足音と息。自室の TV の音まで拾ってハウリングする
  ownRoom: [
    ...every(1, 6, 0.85, ({ tone, burst }, i) => {
      burst({ bus: 'tv', filter: 'bandpass', from: 1500 + (i % 2) * 300, to: 700, seconds: 0.13, gain: 0.5 })
      tone({ bus: 'tv', from: 230, to: 175, seconds: 0.1, gain: 0.35 })
    }),
    ...every(6.4, EFFECT_LIMIT, 2.7, ({ burst }) => {
      burst({ bus: 'tv', filter: 'bandpass', from: 620, to: 980, q: 1.4, attack: 0.7, seconds: 1, gain: 0.4 })
      burst({ bus: 'tv', filter: 'bandpass', from: 900, to: 480, q: 1.4, attack: 0.3, seconds: 1.3, gain: 0.45, delay: 1.15 })
    }),
    ...every(5, EFFECT_LIMIT, 4.6, ({ tone }) => tone({ bus: 'tv', from: 1130, to: 1160, attack: 1.6, seconds: 2.2, gain: 0.09 })),
  ],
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
  midnightSun: every(0.6, EFFECT_LIMIT, 1.5, ({ burst }, i) => {
    for (let k = 0; k < 15; k++) {
      burst({ bus: 'tv', filter: 'bandpass', from: 4300 + (i % 3) * 160, q: 9, attack: 0.03, seconds: 0.085, gain: 0.5 * (0.5 + 0.5 * Math.sin((k / 15) * Math.PI)), delay: k * 0.1 })
    }
  }),
}

/** 読み上げの声を、部屋の外から一度だけ聞かせる。band は、残す高さ（Hz）。 */
function say({ context, effects, voices }: Graph, text: string, { gain, delay = 0, pan, band: [low, high] }: { gain: number; delay?: number; pan: number; band: readonly [number, number] }): void {
  const clip: Clip | null = clipOf('room', text)
  if (!clip) return
  const cut = new BiquadFilterNode(context, { type: 'highpass', frequency: low, Q: 0.5 })
  const tail = [
    cut,
    new BiquadFilterNode(context, { type: 'lowpass', frequency: high, Q: 0.7 }),
    new GainNode(context, { gain }),
    new StereoPannerNode(context, { pan }),
  ]
  for (const [i, node] of tail.entries()) node.connect(tail[i + 1] ?? effects)
  voices.playOnce(clip, cut, delay, () => {
    for (const node of tail) node.disconnect()
  })
}

/** 壁の向こうの声が、こちらの名前を尋ねる（ANM-14）。「お名前は」。 */
function askName(graph: Graph, gain: number, index: number): void {
  const pan = -0.8
  say(graph, NEIGHBOR_LINE, { gain: gain * 1.6, pan, band: [90, 820] })
  // 答えないでいると、壁を小さく叩く
  if (index > 0) for (const delay of [2.1, 2.45]) graph.tone({ from: 120, to: 62, attack: 0.002, seconds: 0.13, gain: gain * 1.1, delay, pan })
}

/** 屋外の拡声器が、この部屋の住所を読み上げる（ANM-62）。「西町、三丁目、八」。 */
function announceAddress(graph: Graph, gain: number, chimed: boolean): void {
  const { chime, voice } = TIMELINE.loudspeaker
  const start = chimed ? voice - chime : 0
  // 遠くの家並みに当たって、遅れて2度返ってくる
  for (const [echo, level] of [[0, 1], [0.34, 0.45], [0.71, 0.22]] as const) {
    if (chimed) for (const [i, from] of [523, 392].entries()) graph.tone({ type: 'triangle', from, attack: 0.01, seconds: 0.8, gain: gain * 0.4 * level, delay: echo + i * 0.36, pan: 0.6, lowpass: 1500 })
    say(graph, LOUDSPEAKER_LINE, { gain: gain * level * 1.8, delay: start + echo, pan: 0.6 - echo * 0.5, band: [420, 1700] })
  }
}

/** 窓の下の道の出来事が立てる音。index は何回目か（1から）で、1回目は窓を見下ろすときに鳴る。 */
function playYard(graph: Graph, event: YardEvent, index: number): void {
  const { tone, burst } = graph
  const first = index === 1
  const gain = SOUND.yard * (first ? 1.7 : 1)
  const pan = 0.5
  const flickered = (): void => {
    // 街灯が瞬く
    burst({ filter: 'highpass', from: 5200, attack: 0.001, seconds: 0.05, gain: gain * 0.4, pan })
    tone({ type: 'sawtooth', from: 100, seconds: 0.2, attack: 0.01, gain: gain * 0.16, pan, lowpass: 1600 })
  }
  const dread = (delay: number): void => {
    if (!first) return
    tone({ from: 62, to: 37, attack: 0.01, seconds: 1.6, gain: 0.8, delay })
    for (const from of [466, 494]) tone({ from, to: from * 0.96, attack: 0.02, seconds: 1.4, gain: 0.1, delay, pan })
  }
  switch (event) {
    case 'gazer':
      flickered()
      for (let i = 0; i < (first ? 1 : 3); i++) hardStep(graph, { gain: gain * 0.8, pitch: 150, delay: 0.05 + i * 0.07, pan })
      dread(0.12)
      break
    case 'creepingJizo':
      flickered()
      burst({ filter: 'bandpass', from: 420, to: 290, q: 1.6, attack: 0.05, seconds: 0.7, gain: gain * 1.3, delay: 0.04, pan })
      tone({ from: 92, to: 52, attack: 0.002, seconds: 0.22, gain: gain * 1.3, delay: 0.7, pan })
      dread(0.7)
      break
    case 'pointed':
      flickered()
      for (let i = 0; i < 3; i++) pullCloth(graph, { gain: gain * 0.6, pitch: 620 + i * 90, delay: 0.05 + i * 0.06, pan: pan - i * 0.2 }, 0.3)
      dread(0.16)
      break
    case 'blackGutter':
    case 'redFlood': {
      const heavy = event === 'redFlood'
      for (let i = 0; i < (heavy ? 3 : 6); i++) tone({ from: 130 + random01(index * 7 + i) * 170, to: 330 + random01(index + i * 3) * 260, attack: 0.01, seconds: 0.09, gain: gain * 0.34, delay: random01(index * 3 + i) * (heavy ? 3 : 2.2), pan })
      burst({ filter: 'lowpass', from: heavy ? 420 : 260, to: heavy ? 300 : 180, attack: 1, seconds: heavy ? 4.3 : 2.4, gain: gain * (heavy ? 0.75 : 0.36), pan })
      if (first) dread(1)
      break
    }
    case 'backward':
      // 膨らんでから断ち切れる、逆さの足音と車の音
      for (let i = 0; i < 7; i++) burst({ filter: 'bandpass', from: 380, to: 900, q: 1.2, attack: 0.2, seconds: 0.22, gain: gain * 0.5, delay: 0.3 + i * 0.6, pan: 0.8 - i * 0.12 })
      burst({ filter: 'lowpass', from: 240, to: 800, attack: 2.4, seconds: 2.9, gain: gain * 1.1, delay: 0.2, pan })
      tone({ type: 'sawtooth', from: 70, to: 118, attack: 2, seconds: 2.8, gain: gain * 0.3, delay: 0.2, pan, lowpass: 420 })
      break
    case 'groundFire':
      if (first) {
        tone({ from: 74, to: 29, attack: 0.02, seconds: 2.6, gain: 1.1, delay: 0.75 })
        for (const [i, delay] of [0.8, 0.98, 1.85].entries()) splitAir(graph, { gain: 0.8 - i * 0.15, pitch: 900 + i * 200, delay, pan })
      }
      burst({ filter: 'lowpass', from: 150, to: 100, attack: 1.2, seconds: 5.4, gain: gain * 0.6, pan })
      for (let i = 0; i < 6; i++) burst({ filter: 'bandpass', from: 900 + random01(index + i) * 1700, q: 3, attack: 0.002, seconds: 0.035, gain: gain * 0.35, delay: random01(index * 5 + i) * 4.6, pan })
      break
    case 'strayTrain':
      // 線路のない道を、電車が抜けていく
      burst({ filter: 'lowpass', from: 220, to: 900, attack: 0.7, seconds: 3.9, gain: gain * 1.7, pan: 0.4 })
      burst({ filter: 'bandpass', from: 2300, to: 800, q: 0.9, attack: 0.5, seconds: 3.2, gain: gain * 0.6, pan: 0.4 })
      for (const from of [370, 440]) tone({ type: 'sawtooth', from, to: from * 0.84, attack: 0.03, seconds: 1.3, gain: gain * 0.22, delay: 0.3, pan, lowpass: 1500 })
      for (let i = 0; i < 9; i++) for (const gap of [0, 0.08]) burst({ filter: 'bandpass', from: 320, to: 170, q: 1.2, attack: 0.002, seconds: 0.1, gain: gain * 1.3 * (1 - i * 0.08), delay: 0.65 + i * 0.36 + gap, pan: 0.4 })
      break
    case 'balloonPeek':
      // バーナーの炎と、笑い声
      burst({ filter: 'bandpass', from: 380, to: 900, q: 0.6, attack: 0.25, seconds: 1.9, gain: gain * 1.4, pan })
      burst({ filter: 'highpass', from: 2400, attack: 0.3, seconds: 1.6, gain: gain * 0.16, pan })
      laugh(graph, { gain: gain * 1.1, pitch: 92, delay: 1.5, pan, lowpass: 900 })
      if (first) dread(1.1)
      break
    case 'meatRain': {
      // 重く湿った物が、道に叩きつけられる。8つ目は、この窓に当たる
      const slap = index === 8
      const near = SOUND.yard * (slap ? 3.2 : index < 10 ? 1.5 : 0.8)
      const at = 0.2 + random01(index * 7) * 0.7
      tone({ from: 118 - random01(index) * 30, to: 34, attack: 0.001, seconds: 0.24, gain: near * 1.5, pan: at })
      burst({ filter: 'lowpass', from: 1300, to: 190, attack: 0.001, seconds: 0.17, gain: near * 1.4, pan: at })
      burst({ filter: 'bandpass', from: 620, to: 1500, q: 3.2, attack: 0.012, seconds: 0.2, gain: near * 0.7, delay: 0.05, pan: at })
      for (let i = 0; i < 4; i++) burst({ filter: 'bandpass', from: 1700 + random01(index + i) * 1500, q: 5, attack: 0.001, seconds: 0.03, gain: near * 0.3, delay: 0.12 + random01(index * 3 + i) * 0.3, pan: at })
      if (slap) {
        // ガラスが鳴り、滑り落ちる音が続く
        for (const from of [310, 742, 1180]) tone({ from, attack: 0.001, seconds: 0.5, gain: near * 0.25, pan })
        burst({ filter: 'bandpass', from: 1100, to: 420, q: 6, attack: 0.3, seconds: 2.2, gain: near * 0.35, delay: 0.2, pan })
      }
      if (first) dread(0)
      break
    }
    case 'charred':
      // 焼けた事務所で、電話が鳴る。鳴り終わる前に、誰かが取る
      for (const at of first ? [0.4, 1.5, 2.6] : [0, 1.4]) for (const from of [1180, 1420]) for (let k = 0; k < 9; k++) tone({ type: 'triangle', from, attack: 0.003, seconds: 0.05, gain: gain * 0.13, delay: at + k * 0.06, pan, lowpass: 1900 })
      hardStep(graph, { gain: gain * 0.4, pitch: 240, delay: first ? 3.35 : 2.2, pan })
      break
    case 'misshapen':
      for (let i = 0; i < 12; i++) burst({ filter: 'bandpass', from: 1900 + random01(index + i) * 1500, q: 4, attack: 0.001, seconds: 0.03, gain: gain * 0.5, delay: 0.5 + i * 0.2, pan: 0.3 + random01(i * 3) * 0.6 })
      if (first) dread(1.1)
      break
    case 'carsVanish':
      // 近づいてきた車の音が、道の途中で落ちて、途切れる
      burst({ filter: 'lowpass', from: 260, to: 760, attack: 1.1, seconds: 1.35, gain: gain * 1.2, pan })
      tone({ type: 'sawtooth', from: 82, to: 104, attack: 0.9, seconds: 1.3, gain: gain * 0.32, pan, lowpass: 480 })
      burst({ filter: 'bandpass', from: 1500, to: 380, q: 1.4, attack: 0.01, seconds: 0.55, gain: gain * 0.42, delay: 1.3, pan })
      break
  }
}

/** 遠方被害が起きた瞬間。地鳴りは共通で、届き方ごとの音を重ねる。 */
function playOmen(graph: Graph, omen: WorldOmen): void {
  const { tone, burst } = graph
  // 窓の下の道の音と隣の声は、出来事に合わせて updateRoom が鳴らす
  if (isYardEvent(omen) || omen === 'neighborCall') return
  if (omen === 'distantBlast') {
    // 音のない閃光の後、遅れて衝撃が届く
    const { flash, shock } = TIMELINE.distantBlast
    tone({ from: 3300, to: 2900, attack: 0.02, seconds: shock - flash, gain: 0.05, delay: flash })
    tone({ from: 70, to: 24, attack: 0.004, seconds: 2.4, gain: 1.4, delay: shock })
    burst({ filter: 'lowpass', from: 900, to: 90, attack: 0.02, seconds: 2.3, gain: 1.3, delay: shock, pan: 0.4 })
    for (let i = 0; i < 16; i++) burst({ filter: 'bandpass', from: 1900 + random01(i * 3) * 2600, q: 9, attack: 0.001, seconds: 0.05, gain: 0.3 * (1 - i / 18), delay: shock + 0.05 + i * 0.05, pan: random01(i * 7) * 1.4 - 0.5 })
    return
  }
  if (omen === 'hush') {
    // 街の音が、上から順に消える。残るのは、耳の奥の音だけ
    const { fall } = TIMELINE.hush
    burst({ filter: 'lowpass', from: 1800, to: 60, attack: 0.02, seconds: 1.2, gain: 0.5, delay: fall, pan: 0.4 })
    for (const from of [6120, 6150]) tone({ from, attack: 0.5, seconds: 2.6, gain: 0.016, delay: fall + 0.5 })
    return
  }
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
  if (omen === 'cough') {
    // 1人の咳が大勢へ広がり、明かりが消えるにつれて減っていく。最後に1人だけ残る
    for (let i = 0; i < 34; i++) {
      const delay = 0.35 + (i / 34) * 3 + random01(i) * 0.14
      const crowd = Math.sin(((i + 2) / 37) * Math.PI)
      cough(graph, { gain: 0.1 + 0.34 * crowd * random01(i * 5), pitch: 105 + random01(i * 3) * 130, delay, pan: 0.35 + random01(i * 7) * 0.6 })
    }
    cough(graph, { gain: 0.3, pitch: 118, delay: 3.75, pan: 0.6 })
    return
  }
  if (omen === 'flyingTown') {
    // 右の空から近づいて、窓をかすめ、左へ抜けていく
    const { flyingTown } = TIMELINE
    howl(graph, { gain: 0.75, pitch: 300, delay: flyingTown, pan: 0.6 }, 4.6)
    for (const [i, delay] of [1, 1.9, 2.7, 3.5].entries()) creakDoor(graph, { gain: 0.6 - i * 0.06, pitch: 150 + random01(i) * 60, delay: flyingTown + delay, pan: 0.8 - i * 0.16 }, 0.9)
    // 中で、食器が割れる
    for (let i = 0; i < 12; i++) burst({ filter: 'bandpass', from: 2600 + random01(i) * 2800, q: 11, attack: 0.001, seconds: 0.09, gain: 0.16, delay: flyingTown + 1.8 + random01(i * 3) * 1.6, pan: 0.55 })
    return
  }
  if (omen === 'gnawed') {
    const [first] = TIMELINE.gnawed
    tone({ from: 52, to: 30, attack: 0.6, seconds: 3.6, gain: 0.7 })
    for (const [i, delay] of [0, 0.95, 1.7].entries()) crunch(graph, { gain: 1.15 - i * 0.22, pitch: 84 - i * 7, delay: first + delay, pan: 0.6 })
    tone({ from: 118, to: 38, attack: 0.03, seconds: 0.6, gain: 0.8, delay: first + 2.5, pan: 0.6 })
    return
  }
  if (omen === 'moon') {
    // 大きすぎる物が、音もなく空気を押してくる。引き寄せられた海が、遠くで鳴る
    const { flash } = TIMELINE.omen
    for (const [i, from] of [55, 82.6, 110.7].entries()) tone({ from, to: from * 1.02, attack: 1.8, seconds: 4, gain: 0.34 - i * 0.07, delay: flash, pan: 0.3 })
    for (const [i, from] of [1244, 1251].entries()) tone({ from, attack: 1.6, seconds: 3.4, gain: 0.03, delay: flash + i * 0.3, pan: 0.6 })
    for (const [i, delay] of [flash + 0.7, flash + 2.1].entries()) {
      burst({ filter: 'lowpass', from: 260, to: 900, attack: 1.1, seconds: 2.4, gain: 0.55 + i * 0.25, delay, pan: 0.6 })
      burst({ filter: 'highpass', from: 2600, attack: 0.9, seconds: 2.2, gain: 0.06 + i * 0.03, delay: delay + 0.5, pan: 0.6 })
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

/** 窓の下の道で、大勢の濡れた足が揃わずに歩き、seconds 秒で一斉に止まる。 */
function wadeUp(graph: Graph, gain: number, seconds: number, seed: number, delay = 0): void {
  for (let i = 0; i * 0.17 < seconds - 0.1; i++) {
    const at = i * 0.17 + random01(seed + i * 3) * 0.1
    wetStep(graph, gain * (0.45 + 0.55 * (at / seconds)) * (0.6 + random01(seed + i) * 0.4), seed + i, delay + at, 0.45 + random01(seed + i * 7) * 0.35)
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
  } else if (haunt === 'waders') {
    const { steps, halt, flickers } = TIMELINE.waders
    wadeUp(graph, SOUND.waders * 1.5, halt - steps, 5, steps)
    // 街灯が瞬くたびに、止まったはずの足音が一歩だけ鳴る
    for (const [i, delay] of flickers.entries()) {
      burst({ filter: 'highpass', from: 5200, attack: 0.001, seconds: 0.05, gain: 0.3, delay, pan: 0.5 })
      if (delay > halt) for (let k = 0; k < 4; k++) wetStep(graph, SOUND.waders * 2.2, 40 + i * 9 + k, delay + 0.03 + k * 0.035, 0.35 + k * 0.12)
    }
    tone({ from: 58, to: 39, attack: 0.02, seconds: 1.4, gain: 0.75, delay: flickers[1] + 0.13 })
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
  } else if (haunt === 'poltergeist') {
    const { rise, slam } = TIMELINE.poltergeist
    // 机の上の物が小刻みに鳴り、浮き上がると音が止む
    for (let i = 0; i < 20; i++) burst({ filter: 'bandpass', from: 1500 + random01(i * 3) * 2600, q: 8, attack: 0.001, seconds: 0.045, gain: 0.12 + i * 0.012, delay: rise * 0.3 + i * 0.045, pan: 0.3 })
    tone({ type: 'sawtooth', from: 48, to: 96, attack: slam - rise, seconds: slam - rise + 0.02, gain: 0.3, delay: rise, lowpass: 380 })
    // 一斉に叩きつけられる
    tone({ from: 98, to: 31, attack: 0.002, seconds: 0.9, gain: 1.3, delay: slam })
    burst({ filter: 'highpass', from: 900, to: 3800, attack: 0.05, seconds: 0.36, gain: 0.7, delay: slam, pan: 0.55 })
    for (const [i, [at, pan]] of ([[0.2, 0.7], [0.3, -0.6], [0.42, -0.5], [0.5, 0.6], [0.62, -0.7], [0.78, 0.2], [1, 0.65]] as const).entries()) {
      const level = 1 - i * 0.1
      tone({ from: 190 - i * 9, to: 70, attack: 0.002, seconds: 0.2, gain: level * 0.8, delay: slam + at, pan })
      burst({ filter: 'bandpass', from: 1700 + random01(i) * 900, to: 420, q: 0.8, attack: 0.001, seconds: 0.18, gain: level, delay: slam + at, pan })
    }
    // 缶が背後の床を転がる
    for (let i = 0; i < 11; i++) tone({ type: 'triangle', from: 1450 + random01(i) * 700, to: 1100, attack: 0.001, seconds: 0.07, gain: 0.22 * (1 - i / 12), delay: slam + 0.45 + i * 0.1 + (i / 11) ** 2 * 0.3, pan: 0.2 })
  } else if (haunt === 'mewing') {
    const { calls, scratches, knob } = TIMELINE.mewing
    for (const [i, delay] of calls.entries()) mew(graph, { gain: SOUND.mew * (0.6 + i * 0.35), pitch: 172, delay, pan: 0.1 })
    // 爪で、ドアの下を引っかく
    for (const [i, delay] of scratches.entries()) burst({ filter: 'bandpass', from: 2900 - i * 250, to: 1500, q: 2.2, attack: 0.02, seconds: 0.17, gain: 0.7, delay })
    burst({ filter: 'bandpass', from: 2100, q: 5, attack: 0.002, seconds: 0.05, gain: 0.35, delay: knob + 0.05 })
  } else if (haunt === 'cabbage') {
    // 重い物が枕に沈み、葉が擦れる。目が開くと、音が止む
    const { thump, look, open } = TIMELINE.cabbage
    tone({ from: 92, to: 44, attack: 0.004, seconds: 0.26, gain: 0.9, delay: thump, pan: -0.7 })
    burst({ filter: 'lowpass', from: 900, to: 260, attack: 0.004, seconds: 0.2, gain: 0.7, delay: thump, pan: -0.7 })
    for (const [i, delay] of [thump + 0.12, look + 0.7].entries()) rustle(graph, { gain: 0.8 - i * 0.2, pitch: 780 + i * 90, delay, pan: -0.6 })
    for (const from of [311, 329]) tone({ from, to: from * 0.97, attack: 0.02, seconds: 1.5, gain: 0.16, delay: open, pan: -0.4 })
  } else if (haunt === 'shelfFace') {
    // 台の下で箱が擦れ、目が開くと、部屋の音が遠のく
    const { stir, look, open } = TIMELINE.shelfFace
    for (const [i, delay] of [stir, look + 0.55].entries()) shuffleBooks(graph, { gain: 0.75 - i * 0.2, pitch: 1300 + i * 260, delay, pan: -0.2 })
    burst({ filter: 'bandpass', from: 1500, to: 620, q: 1.1, attack: 0.25, seconds: 1, gain: 0.42, delay: open, pan: -0.15 })
    for (const from of [277, 294]) tone({ from, to: from * 0.96, attack: 0.02, seconds: 1.6, gain: 0.17, delay: open, pan: -0.15 })
  } else if (haunt === 'footprints') {
    const { first, every: gap } = TIMELINE.footprints
    for (let i = 0; i < ESCALATION.climbSteps; i++) wetStep(graph, 0.95, i, first + i * gap, -0.35)
  } else if (haunt === 'wallHands') {
    const { knock, push } = TIMELINE.wallHands
    for (const [i, delay] of [knock, knock + 0.3, push, push + 0.55, push + 1.2].entries()) rubWall(graph, 0.95 - i * 0.08, i, delay, -0.5 + i * 0.12)
    for (const from of [233, 247]) tone({ from, to: from * 0.96, attack: 0.3, seconds: 1.7, gain: 0.15, delay: push + 1, pan: -0.3 })
  } else if (haunt === 'eyeballs') {
    // テレビの裏から次々に転がり、床へ落ちる。止まった瞬間に、一斉にこちらを向く
    const { roll, stare } = TIMELINE.eyeballs
    for (let i = 0; i < ESCALATION.eyesFirst; i++) rollBall(graph, { gain: 0.5 - i * 0.02, pitch: 420 + random01(i) * 130, delay: roll + i * 0.1 + (i % 2) * 0.7, pan: random01(i * 3) * 0.7 - 0.35 })
    burst({ filter: 'bandpass', from: 900, to: 2600, q: 2.2, attack: 0.01, seconds: 0.14, gain: 0.9, delay: stare })
    for (const from of [466, 494, 1244]) tone({ from, to: from * 0.97, attack: 0.008, seconds: 1.5, gain: 0.17, delay: stare })
    tone({ from: 84, to: 36, attack: 0.003, seconds: 0.7, gain: 0.8, delay: stare })
  } else if (haunt === 'slotArm') {
    const { clack, reach, touch, unlock, strike, away } = TIMELINE.slotArm
    clackSlot(graph, { gain: 1, pitch: 620, delay: clack })
    // 袖のない腕が口の縁を擦り、爪が鍵を探る
    burst({ filter: 'bandpass', from: 1300, to: 640, q: 0.9, attack: 0.5, seconds: touch - reach + 0.4, gain: 0.5, delay: reach - 0.2 })
    for (let i = 0; i < 6; i++) burst({ filter: 'bandpass', from: 2900 + random01(i) * 900, q: 5, attack: 0.002, seconds: 0.04, gain: 0.55, delay: touch - 0.3 + i * 0.09 })
    // 鍵が回り、腕がこちらへ伸びる
    tone({ type: 'square', from: 210, to: 130, attack: 0.001, seconds: 0.07, gain: 0.7, delay: unlock, lowpass: 1600 })
    burst({ filter: 'bandpass', from: 2300, q: 3, attack: 0.001, seconds: 0.06, gain: 1, delay: unlock })
    tone({ type: 'sawtooth', from: 64, to: 41, attack: 0.003, seconds: 0.9, gain: 0.9, delay: strike, lowpass: 640 })
    burst({ filter: 'bandpass', from: 2700, to: 520, q: 0.8, attack: 0.01, seconds: 0.5, gain: 0.95, delay: strike })
    for (const from of [587, 622, 880]) tone({ type: 'sawtooth', from, to: from * 1.08, attack: 0.02, seconds: 0.75, gain: 0.12, delay: strike, lowpass: 2600 })
    clackSlot(graph, { gain: 0.9, pitch: 590, delay: away + 0.45 })
  } else if (haunt === 'bentoFingers') {
    const { stir, rise, point } = TIMELINE.bentoFingers
    const pan = 0.45
    // 樹脂の容器が内側から押されて鳴り、飯を割って指が出る
    for (let i = 0; i < 3; i++) strainResin(graph, { gain: 0.5, pitch: 420 + i * 70, delay: stir + i * 0.24, pan })
    // haunting.ts の指の数・出る間と揃える
    for (let i = 0; i < 5; i++) {
      burst({ filter: 'bandpass', from: 700 + i * 130, to: 1900, q: 1.6, attack: 0.02, seconds: 0.16, gain: 0.85, delay: rise + i * 0.13, pan })
      tone({ from: 170 + i * 14, to: 70, attack: 0.002, seconds: 0.1, gain: 0.5, delay: rise + 0.05 + i * 0.13, pan })
    }
    for (let i = 0; i < 2; i++) drumFingers(graph, { gain: 0.5, pitch: 560 + i * 60, delay: rise + 0.62 + i * 0.4, pan })
    tone({ type: 'sawtooth', from: 72, to: 39, attack: 0.003, seconds: 1, gain: 0.85, delay: point, lowpass: 600 })
    for (const from of [698, 740, 1109]) tone({ from, to: from * 0.97, attack: 0.006, seconds: 1.2, gain: 0.15, delay: point })
    burst({ filter: 'bandpass', from: 2600, to: 700, q: 1.2, attack: 0.004, seconds: 0.2, gain: 0.9, delay: point })
  } else if (haunt === 'foggedWindow') {
    const { breath, write, written, slam } = TIMELINE.foggedWindow
    const pan = 0.6
    // ガラスの向こうで息を吐き、指が字を書く。最後に、手のひらがガラスを打つ
    burst({ filter: 'bandpass', from: 620, to: 330, q: 1.2, attack: 0.35, seconds: 1.1, gain: 0.7, delay: breath, pan })
    const count = 7
    for (let i = 0; i < count; i++) rubGlass(graph, { gain: 0.17, pitch: 820 + random01(i) * 380, delay: write + (i / count) * (written - write), pan }, 0.21)
    knockGlass(graph, slam, 1.4)
    tone({ from: 118, to: 46, attack: 0.001, seconds: 0.5, gain: 1.1, delay: slam, pan: 0.4 })
    burst({ filter: 'lowpass', from: 1800, to: 260, attack: 0.001, seconds: 0.22, gain: 1.1, delay: slam, pan })
    for (const from of [523, 554, 831]) tone({ type: 'sawtooth', from, to: from * 1.05, attack: 0.01, seconds: 0.8, gain: 0.1, delay: slam, lowpass: 2400 })
  } else if (haunt === 'speakerDrum') {
    const { gurgle, fill, stop, stare } = TIMELINE.speakerDrum
    const pan = 0.5
    for (let i = 0; i < 4; i++) sloshDrum(graph, { gain: 0.55, pitch: 360 + i * 30, delay: gurgle + i * ((stop - gurgle) / 4), pan }, i === 0 ? 0 : 1.2)
    burst({ filter: 'lowpass', from: 300, to: 900, attack: 0.5, seconds: 1, gain: 0.5, delay: fill - 0.4, pan })
    // 止まった槽の中で、顔がガラスに当たる
    tone({ from: 148, to: 58, attack: 0.002, seconds: 0.4, gain: 1.1, delay: stare, pan })
    burst({ filter: 'bandpass', from: 2300, to: 1500, q: 3, attack: 0.002, seconds: 0.12, gain: 0.9, delay: stare, pan })
    for (const from of [554, 587, 831]) tone({ from, to: from * 0.96, attack: 0.008, seconds: 1.1, gain: 0.15, delay: stare })
    for (let k = 0; k < 7; k++) tone({ from: 320 + random01(k) * 240, to: 760 + random01(k * 3) * 380, attack: 0.008, seconds: 0.06, gain: 0.28, delay: stare + 0.35 + k * 0.09, pan })
  } else if (haunt === 'intercom') {
    const { ring, lit, steps, open } = TIMELINE.intercom
    const pan = -0.15
    ringDoorbell(graph, { gain: 0.5, delay: ring, pan })
    lineNoise(graph, { gain: 0.16, pitch: 1500, delay: lit, pan }, 3.6)
    for (const [i, at] of steps.entries()) {
      lineNoise(graph, { gain: 0.6 + i * 0.2, pitch: 2500, delay: at - 0.08, pan }, 0.22)
      tone({ from: 98 - i * 12, to: 40, attack: 0.002, seconds: 0.35, gain: 0.6 + i * 0.2, delay: at, pan })
    }
    resinBreath(graph, { gain: 0.9, pitch: 880, delay: open - 0.1, pan }, 1.5)
    for (const from of [587, 622, 932]) tone({ type: 'sawtooth', from, to: from * 1.05, attack: 0.008, seconds: 0.95, gain: 0.1, delay: open, lowpass: 2400 })
  } else if (haunt === 'curtain') {
    const { slide, drawn, press, open } = TIMELINE.curtain
    const pan = 0.6
    // 環がレールを走る音
    for (let i = 0; i < 16; i++) burst({ filter: 'bandpass', from: 3600 + random01(i) * 1700, q: 7, attack: 0.001, seconds: 0.045, gain: 0.42, delay: slide + ((i + random01(i * 3)) / 16) * (drawn - slide), pan })
    pullCloth(graph, { gain: 0.6, pitch: 520, delay: slide, pan }, drawn - slide)
    pullCloth(graph, { gain: 0.95, pitch: 380, delay: press, pan }, 0.9)
    tone({ from: 86, to: 34, attack: 0.003, seconds: 0.8, gain: 1, delay: press + 0.55, pan: 0.3 })
    resinBreath(graph, { gain: 1, pitch: 430, delay: open - 0.05, pan }, 1.4)
    for (const from of [523, 554, 880]) tone({ type: 'sawtooth', from, to: from * 1.05, attack: 0.008, seconds: 0.95, gain: 0.1, delay: open, lowpass: 2400 })
  } else if (haunt === 'airCrack') {
    const { cracks, part, grip } = TIMELINE.airCrack
    const pan = -0.45
    for (const [i, at] of cracks.entries()) splitAir(graph, { gain: 0.75 + i * 0.2, pitch: 2100 - i * 300, delay: at, pan })
    // 隙間が、軋みながら開く。奥は、低く唸っている
    creakDoor(graph, { gain: 0.5, pitch: 190, delay: part, pan }, 0.7)
    tone({ type: 'sawtooth', from: 41, to: 47, attack: 0.5, seconds: 2.4, gain: 0.5, delay: part, pan, lowpass: 300 })
    gripEdge(graph, { gain: 1, delay: grip, pan })
    tone({ from: 104, to: 36, attack: 0.002, seconds: 0.8, gain: 1.1, delay: grip })
    for (const from of [587, 622, 880]) tone({ type: 'sawtooth', from, to: from * 1.05, attack: 0.008, seconds: 0.95, gain: 0.11, delay: grip, lowpass: 2400 })
  } else if (haunt === 'needleCeiling') {
    const { patter, pierce, stab } = TIMELINE.needleCeiling
    for (let i = 0; i < 62; i++) {
      const at = patter + (i / 62) * (stab + 0.9 - patter)
      tinkNeedle(graph, { gain: 0.05 + 0.05 * random01(i), pitch: 2300 + random01(i * 3) * 3000, delay: at, pan: random01(i * 7) * 1.4 - 0.7 })
    }
    for (let i = 0; i < 13; i++) splitAir(graph, { gain: 0.24, pitch: 900 + random01(i) * 500, delay: pierce + (i / 13) ** 1.5 * (stab - pierce - 0.2), pan: random01(i * 5) - 0.5 })
    splitAir(graph, { gain: 1, pitch: 1500, delay: stab })
    tinkNeedle(graph, { gain: 0.5, pitch: 1870, delay: stab + 0.06 })
    tone({ from: 112, to: 38, attack: 0.001, seconds: 0.7, gain: 1.1, delay: stab })
    for (const from of [659, 698, 988]) tone({ type: 'sawtooth', from, to: from * 1.05, attack: 0.006, seconds: 0.95, gain: 0.11, delay: stab, lowpass: 2600 })
  } else if (haunt === 'stormRoom') {
    const { rise, fall } = TIMELINE.stormRoom
    howl(graph, { gain: 1.05, pitch: 360, pan: 0.5 }, fall + 0.9)
    howl(graph, { gain: 0.7, pitch: 520, delay: rise, pan: -0.4 }, fall - rise)
    for (const [i, at] of [rise, rise + 0.8, rise + 1.7].entries()) creakDoor(graph, { gain: 0.7, pitch: 105 + i * 18, delay: at, pan: 0.6 - i * 0.6 }, 0.9)
    tone({ from: 96, to: 30, attack: 0.003, seconds: 0.9, gain: 1, delay: rise - 0.1, pan: 0.5 })
  } else if (haunt === 'postcards') {
    for (let i = 0; i < ESCALATION.cardFirst; i++) {
      if (i < 9) clackSlot(graph, { gain: i === 0 ? 0.95 : 0.6, pitch: 600 + random01(i) * 80, delay: cardAt(i), pan: 0.1 })
      dropCard(graph, { gain: i === 0 ? 0.9 : 0.5, delay: cardAt(i) + 0.05, pan: random01(i * 3) * 0.4 - 0.1 })
    }
    const { burst: [from] } = TIMELINE.postcards
    tone({ from: 98, to: 34, attack: 0.002, seconds: 0.9, gain: 0.9, delay: from })
    for (const pitch of [494, 523, 740]) tone({ type: 'sawtooth', from: pitch, to: pitch * 1.06, attack: 0.3, seconds: 1.5, gain: 0.09, delay: from, lowpass: 2200 })
  } else if (haunt === 'wallShadows') {
    const { flickers } = TIMELINE.wallShadows
    for (const [i, at] of flickers.entries()) {
      buzzBulb(graph, 0.7, at)
      tone({ from: 74 - i * 9, to: 30, attack: 0.004, seconds: 1.1, gain: 0.55 + i * 0.3, delay: at + 0.3 })
    }
    breatheBehind(graph, 0.34, flickers[1] + 0.2)
    for (const pitch of [466, 494, 698]) tone({ type: 'sawtooth', from: pitch, to: pitch * 1.05, attack: 0.02, seconds: 1.2, gain: 0.1, delay: flickers[2] + 0.3, lowpass: 2300 })
  } else if (haunt === 'clawWall') {
    const { swipes } = TIMELINE.clawWall
    const pan = 0.75
    sniff(graph, { gain: 0.5, pitch: 460, delay: 0.05, pan })
    for (const [i, at] of swipes.entries()) rakeClaws(graph, { gain: 0.62 + i * 0.14, pitch: 1500 - i * 130, delay: at, pan }, 0.42)
    growl(graph, { gain: 0.42, pitch: 56, delay: swipes[1] + 0.3, pan }, 1.5)
    const last = swipes[3]
    tone({ from: 108, to: 36, attack: 0.002, seconds: 0.8, gain: 1.05, delay: last })
    for (const from of [554, 587, 831]) tone({ type: 'sawtooth', from, to: from * 1.05, attack: 0.008, seconds: 0.95, gain: 0.1, delay: last, lowpass: 2300 })
  } else if (haunt === 'watched') {
    const { show, hide } = TIMELINE.watched
    burst({ filter: 'highpass', from: 1400, attack: 0.01, seconds: hide - show, gain: 0.35, delay: show })
    for (const from of [1180, 1187]) tone({ from, attack: 0.02, seconds: hide - show + 0.6, gain: 0.12, delay: show })
  } else if (haunt === 'rewind') {
    // テープを巻き戻す音の後、明かりが一つ落ちる
    tone({ type: 'sawtooth', from: 260, to: 1500, attack: 0.2, seconds: 1.3, gain: 0.12, lowpass: 3000 })
    for (let i = 0; i < 16; i++) burst({ filter: 'bandpass', from: 1200 + i * 130, q: 5, attack: 0.02, seconds: 0.06, gain: 0.35, delay: i * 0.075 })
    click(graph, 1.4, 0.8)
  } else if (haunt === 'condolence') {
    // 廊下を来た足音が止まり、ドアが軋む。遠くで、鐘が1つ鳴る
    const { creak, away } = TIMELINE.doorVisitor
    creakDoor(graph, { gain: 0.6, pitch: 128, delay: creak }, 1.1)
    for (const [i, from] of [262, 523, 787].entries()) tone({ from, to: from * 0.995, attack: 0.004, seconds: 2.8, gain: 0.16 / (i + 1), delay: 1.35 })
    pullCloth(graph, { gain: 0.5, pitch: 640, delay: 1.7 }, 0.5)
    for (const at of [0, 0.42, 0.84]) tone({ from: 88, to: 46, seconds: 0.16, gain: 0.45, delay: away + 0.3 + at })
  } else if (haunt === 'mirrorGuest') {
    const { off, seen, turn, on } = TIMELINE.mirrorGuest
    click(graph, off, 0.8)
    tone({ from: 71, to: 38, attack: 0.01, seconds: 1.4, gain: 0.9, delay: seen })
    for (const from of [554, 587, 831]) tone({ type: 'sawtooth', from, to: from * 1.04, attack: 0.02, seconds: 0.9, gain: 0.09, delay: seen, lowpass: 2200 })
    pullCloth(graph, { gain: 0.5, pitch: 520, delay: turn }, 0.5)
    click(graph, on, 0.6)
  } else if (haunt === 'windowRain') {
    burst({ filter: 'bandpass', from: 2100, to: 2700, q: 0.7, attack: 1.4, seconds: 3.4, gain: 0.3, pan: 0.6 })
    for (let i = 0; i < 26; i++) tone({ from: 900 + random01(i) * 900, to: 420, attack: 0.001, seconds: 0.03, gain: 0.12, delay: 0.2 + (i / 26) ** 0.7 * 3, pan: 0.6 })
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

/** 指先が1本ずつ縁へ掛かり、掌が寄る、乾いた音。 */
function gripEdge({ tone, burst }: Graph, { gain, delay = 0, pan = 0 }: { gain: number; delay?: number; pan?: number }): void {
  for (let i = 0; i < 4; i++) {
    const at = delay + i * 0.045 + random01(i * 5 + 3) * 0.02
    burst({ filter: 'bandpass', from: 3100 + random01(i) * 1500, q: 5, attack: 0.001, seconds: 0.035, gain: gain * 0.5, delay: at, pan })
    tone({ from: 320 + random01(i * 3) * 140, to: 150, attack: 0.001, seconds: 0.045, gain: gain * 0.4, delay: at, pan })
  }
  burst({ filter: 'bandpass', from: 1500, to: 700, q: 2.4, attack: 0.05, seconds: 0.3, gain: gain * 0.22, delay: delay + 0.22, pan })
}

/** 湿ったまぶたが開く音。 */
function openEye({ tone, burst }: Graph, gain: number, delay: number, pan: number, seed: number, bus: Bus = 'room'): void {
  burst({ bus, filter: 'bandpass', from: 900 + random01(seed) * 700, to: 2300, q: 5, attack: 0.012, seconds: 0.07, gain, delay, pan })
  tone({ bus, from: 240 + random01(seed * 3) * 160, to: 520, attack: 0.01, seconds: 0.06, gain: gain * 0.35, delay: delay + 0.02, pan })
}

interface MutterOptions {
  gain: number
  delay: number
  /** 音の数。1音は約0.13秒 */
  count: number
  pan: number
  seed: number
  /** 声の高さ（Hz）。省くと、声帯を使わない囁きになる */
  pitch?: number
}

/** 言葉のように聞こえて、聞き取れない声。 */
function mutter({ tone, burst }: Graph, { gain, delay, count, pan, seed, pitch }: MutterOptions): void {
  for (let i = 0; i < count; i++) {
    const at = delay + i * 0.13 + random01(seed + i * 3) * 0.03
    const [low, high] = VOWELS[Math.floor(random01(seed * 7 + i) * VOWELS.length)]
    const level = gain * SOUND.mutter * (0.55 + random01(seed * 3 + i) * 0.45)
    burst({ filter: 'bandpass', from: low * 1.15, q: 7, attack: 0.035, seconds: 0.13, gain: level, delay: at, pan })
    burst({ filter: 'bandpass', from: high * 1.15, q: 7, attack: 0.03, seconds: 0.12, gain: level * 0.8, delay: at, pan })
    // 息の混じる子音
    if (random01(seed + i * 11) > 0.5) burst({ filter: 'highpass', from: 4200, attack: 0.008, seconds: 0.05, gain: level * 0.22, delay: at, pan })
    if (pitch !== undefined) tone({ type: 'sawtooth', from: pitch * (1 - i * 0.012), seconds: 0.13, attack: 0.03, gain: gain * 0.3, delay: at, pan, lowpass: 850 })
  }
}

function playWallEyes(graph: Graph): void {
  const { tone, burst } = graph
  const { crawl, spread, addresses, full, stare, press, blackout } = TIMELINE.wallEyes
  // 片側で1人が囁き、反対側が答え、次第に誰が話しているのか分からなくなる
  const voices = 19
  for (let i = 0; i < voices; i++) {
    const delay = crawl + (blackout - crawl - 1) * (i / voices) ** 0.72
    const side = i % 2 === 0 ? -1 : 1
    mutter(graph, { gain: 0.1 + (i / voices) * 0.34, delay, count: 5 + Math.floor(random01(i * 5) * 4), pan: side * (0.95 - random01(i) * 0.35), seed: i + 1 })
  }
  // 原稿を読んでいたはずの声が、こちらに向かって話す
  for (const [i, { show, text }] of addresses.entries()) mutter(graph, { gain: 0.6, delay: show, count: text.length, pan: 0, seed: 40 + i, pitch: 104 - i * 7 })
  // 部屋の壁が息をする。吸う間に軋み、吐く間に膨らむ
  for (let at = crawl, i = 0; at < press; at += 1.7, i++) {
    const level = 0.22 + i * 0.07
    burst({ filter: 'bandpass', from: 190, to: 420, q: 0.9, attack: 0.7, seconds: 0.95, gain: level, delay: at, pan: -0.4 })
    burst({ filter: 'bandpass', from: 380, to: 150, q: 0.9, attack: 0.3, seconds: 0.95, gain: level * 1.3, delay: at + 0.85, pan: 0.4 })
    tone({ type: 'sawtooth', from: 84 + random01(i) * 30, to: 131, attack: 0.3, seconds: 0.6, gain: 0.05 + i * 0.012, delay: at + 0.2, pan: random01(i * 3) * 1.6 - 0.8, lowpass: 900 })
  }
  for (let i = 0; i < 22; i++) openEye(graph, 0.16 + random01(i) * 0.2, spread + (full - spread) * (i / 22) ** 0.6, random01(i * 7) * 1.8 - 0.9, i)
  // わずかにずれた高さの音が重なり、頭の内側で鳴っているように聞こえる
  for (const [i, from] of [932, 941, 1397].entries()) tone({ from, attack: 3, hold: press - spread, seconds: blackout - spread, gain: 0.035, delay: spread, pan: i - 1 })
  // 目が閉じなくなると、すべての声が揃って膨らみ、言い終える前に途切れる
  openEye(graph, 1, stare, 0, 9)
  tone({ from: 74, to: 31, attack: 0.004, seconds: 1.2, gain: 0.8, delay: stare })
  const swell = blackout - press
  for (const [i, [low, high]] of VOWELS.entries()) {
    const pan = i * 0.45 - 0.9
    for (const from of [low, high]) burst({ filter: 'bandpass', from, to: from * 1.25, q: 6, attack: swell, seconds: swell, gain: 0.8, delay: press, pan })
    tone({ type: 'sawtooth', from: 96 + i * 13, to: 150 + i * 19, attack: swell, seconds: swell, gain: 0.13, delay: press, pan, lowpass: 1300 })
  }
  for (let at = stare, gap = 0.7; at < blackout; at += gap, gap = Math.max(gap * 0.86, 0.4)) heartbeat(graph, 0.7, at)
  // 暗闇の中、耳元で一言だけ
  mutter(graph, { gain: 0.5, delay: blackout + 0.55, count: 4, pan: 0.95, seed: 61 })
}

function playSignWorker(graph: Graph): void {
  const { tone, burst } = graph
  const { engine, reverse, tracks, breaker, silence, blackout } = TIMELINE.signWorker
  const run = silence - engine
  /** 0（動き出し）→1（すぐ後ろ） */
  const near = (at: number): number => ((at - engine) / run) ** 2
  // ディーゼルエンジン。近づくほど高い音まで聞こえるよう、層を重ねていく。どれも同じ瞬間に断ち切れる
  for (const [from, to, start, level, lowpass] of [
    [31, 38, 0, 0.5, 170],
    [62, 77, 0.8, 0.42, 420],
    [93, 116, 2.2, 0.3, 1100],
    [187, 231, 3.6, 0.22, 2600],
  ] as const) {
    tone({ type: 'sawtooth', from, to, attack: run - start, seconds: run - start, gain: level, delay: engine + start, lowpass })
  }
  burst({ filter: 'bandpass', from: 240, to: 900, q: 0.6, attack: run, seconds: run, gain: 0.75, delay: engine })
  // 耳に刺さる高さの音は、すぐそばまで来てから
  burst({ filter: 'bandpass', from: 1500, to: 3200, q: 0.5, attack: silence - breaker, seconds: silence - breaker, gain: 0.9, delay: breaker })
  for (let at = engine; at < silence - 0.05; at += 0.083) {
    burst({ filter: 'bandpass', from: 620, to: 380, q: 1.8, attack: 0.004, seconds: 0.055, gain: 0.05 + near(at) * 0.55, delay: at })
  }
  // 後退の警告音
  for (let at = reverse; at < silence - 0.1; at += 0.86) {
    const seconds = Math.min(0.44, silence - at)
    tone({ type: 'square', from: 1190, attack: 0.008, hold: seconds - 0.02, seconds, gain: 0.03 + near(at) * 0.2, delay: at, lowpass: 2400 })
  }
  // 床を踏む履帯。金属が擦れて鳴く
  for (let at = tracks, i = 0; at < silence - 0.05; at += 0.19, i++) {
    burst({ filter: 'bandpass', from: 1300 + random01(i) * 900, to: 700, q: 5, attack: 0.002, seconds: 0.08, gain: 0.1 + near(at) * 0.6, delay: at, pan: i % 2 ? 0.35 : -0.35 })
    if (i % 5 === 0) tone({ type: 'sawtooth', from: 1750 + random01(i * 3) * 500, to: 2350, attack: 0.08, seconds: Math.min(0.32, silence - at), gain: 0.02 + near(at) * 0.07, delay: at, lowpass: 5000 })
  }
  // コンクリートを砕くブレーカー
  for (let at = breaker, i = 0; at < silence - 0.05; at += 0.105, i++) {
    tone({ from: 142, to: 47, attack: 0.002, seconds: 0.09, gain: 0.15 + near(at) * 0.85, delay: at })
    burst({ filter: 'bandpass', from: 2100 + random01(i) * 700, to: 900, q: 1.1, attack: 0.001, seconds: 0.06, gain: 0.12 + near(at) * 0.88, delay: at })
  }
  // 突然、耳鳴りだけになる。ほかの音は escalation.ts の deafened が断つ
  const ringing = blackout - silence
  for (const [from, level] of [[5870, 1], [5912, 0.7], [3940, 0.35]] as const) {
    const gain = level * SOUND.ringing
    tone({ from, attack: 0.01, hold: ringing - 0.02, seconds: ringing, gain, delay: silence, lowpass: 16000 })
    tone({ from, attack: 0.004, seconds: 1.8, gain: gain * 2.6, delay: silence, lowpass: 16000 })
  }
  // 振り下ろされたバケットの、鈍い金属音
  for (const [i, from] of [118, 187, 311, 497, 803].entries()) tone({ type: 'triangle', from, to: from * 0.97, attack: 0.001, seconds: 1.3 - i * 0.2, gain: 0.5 - i * 0.07, delay: blackout })
  burst({ filter: 'lowpass', from: 3600, to: 120, attack: 0.001, seconds: 0.5, gain: 1, delay: blackout })
  tone({ from: 88, to: 24, attack: 0.001, seconds: 1, gain: 1, delay: blackout })
}

function playLastTrain(graph: Graph): void {
  const { tone, burst } = graph
  const { bell, bellEvery, front, lights, horn, cracks, crash, blackout } = TIMELINE.lastTrain
  // 踏切の警報機。窓の外で鳴っていた音が、いつの間にか正面から聞こえる
  for (let at = bell; at < crash; at += bellEvery) {
    const close = smooth(bell, crash, at)
    const pan = 0.6 * (1 - smooth(front - 0.6, front + 0.4, at))
    const gain = 0.34 + close * 0.3
    for (const [ratio, level, seconds] of [[1, 1, 0.42], [1.065, 0.8, 0.4], [2.74, 0.35, 0.16], [5.2, 0.16, 0.07]] as const) {
      tone({ type: ratio < 2 ? 'triangle' : 'sine', from: 716 * ratio, attack: 0.002, seconds, gain: gain * level, delay: at, pan, lowpass: 9000 })
    }
    burst({ filter: 'bandpass', from: 3100, q: 3, attack: 0.001, seconds: 0.02, gain: gain * 0.7, delay: at, pan })
  }
  // 床から伝わる地鳴りが、押し寄せる轟音になる
  const run = crash - lights
  tone({ type: 'sawtooth', from: 29, to: 58, attack: run, hold: blackout - lights - 0.05, seconds: blackout - lights, gain: 0.6, delay: lights, lowpass: 260 })
  burst({ filter: 'bandpass', from: 160, to: 1100, q: 0.5, attack: run, hold: blackout - lights - 0.05, seconds: blackout - lights, gain: 1, delay: lights })
  // 継ぎ目を渡る車輪。2つずつ鳴り、次第に速く大きくなる
  for (let at = lights + 0.2, gap = 0.6; at < crash - 0.05; at += gap, gap *= 0.89) {
    const near = ((at - lights) / run) ** 1.5
    for (const delay of [at, at + gap * 0.28]) {
      tone({ from: 118, to: 52, attack: 0.002, seconds: 0.12, gain: 0.15 + near * 0.85, delay })
      burst({ filter: 'bandpass', from: 2300, to: 1200, q: 3, attack: 0.001, seconds: 0.06, gain: 0.1 + near * 0.5, delay })
    }
  }
  // 警笛は一度鳴り、二度目は鳴りやまない
  for (const from of [311, 370, 466]) {
    tone({ type: 'sawtooth', from, to: from * 1.02, attack: 0.04, hold: 0.42, seconds: 0.6, gain: 0.12, delay: horn, lowpass: 1900 })
    tone({ type: 'sawtooth', from, to: from * 1.05, attack: crash - horn - 0.75, hold: blackout - horn - 0.8, seconds: blackout - horn - 0.75, gain: 0.3, delay: horn + 0.75, lowpass: 3400 })
  }
  // 掛からないブレーキ
  for (const from of [2650, 2810]) tone({ type: 'sawtooth', from, to: from * 0.9, attack: crash - horn - 0.4, seconds: blackout - horn - 0.4, gain: 0.06, delay: horn + 0.4, lowpass: 6000 })
  // 壁にひびが走り、欠片が落ちる
  for (const [i, delay] of cracks.entries()) {
    const gain = 0.6 + i * 0.2
    tone({ from: 150 - i * 20, to: 44, attack: 0.001, seconds: 0.3, gain, delay })
    burst({ filter: 'bandpass', from: 2600, to: 700, q: 0.8, attack: 0.001, seconds: 0.16, gain, delay })
    for (let k = 0; k < 6; k++) burst({ filter: 'bandpass', from: 1900 + random01(i * 9 + k) * 2600, q: 5, attack: 0.001, seconds: 0.04, gain: gain * 0.4, delay: delay + 0.05 + random01(i * 5 + k) * 0.25, pan: random01(i * 7 + k) * 1.4 - 0.7 })
  }
  // 壁が突き破られる。木が折れ、ガラスが砕け、瓦礫が降る
  burst({ filter: 'lowpass', from: 5200, to: 420, attack: 0.001, seconds: 1.3, gain: 1, delay: crash })
  burst({ filter: 'highpass', from: 2400, attack: 0.002, seconds: 0.7, gain: 0.6, delay: crash + 0.02 })
  tone({ from: 96, to: 21, attack: 0.001, seconds: 1.6, gain: 1, delay: crash })
  for (let i = 0; i < 26; i++) {
    const delay = crash + 0.03 + random01(i) * 0.6
    burst({ filter: 'bandpass', from: 500 + random01(i * 3) * 2400, to: 260, q: 2, attack: 0.001, seconds: 0.09, gain: 0.7, delay, pan: random01(i * 7) * 1.8 - 0.9 })
    if (i % 3 === 0) tone({ type: 'triangle', from: 2600 + random01(i * 5) * 3800, attack: 0.001, seconds: 0.18, gain: 0.08, delay, pan: random01(i * 11) * 1.6 - 0.8 })
  }
  tone({ from: 66, to: 20, attack: 0.001, seconds: 1.4, gain: 1, delay: blackout - 0.03 })
  // 暗闇に、小さな欠片だけが落ちてくる
  for (let i = 0; i < 9; i++) burst({ filter: 'bandpass', from: 1500 + random01(i * 3) * 2200, q: 5, attack: 0.001, seconds: 0.04, gain: 0.3 * (1 - i / 10), delay: blackout + 0.35 + i * 0.13 + random01(i) * 0.08, pan: random01(i * 7) * 1.6 - 0.8 })
}

/** 地鳴りと、裏返る感覚。家が地面から剥がれた後は、風の音だけになる */
function playSkyFall(graph: Graph): void {
  const { tone, burst } = graph
  const { rumble, float, flip, land, tear, out, town, blackout } = TIMELINE.skyFall
  tone({ type: 'sawtooth', from: 31, to: 52, attack: 1.4, seconds: out - rumble, gain: 0.5, delay: rumble, lowpass: 190 })
  burst({ filter: 'lowpass', from: 120, to: 420, attack: flip - rumble, seconds: flip - rumble + 0.3, gain: 0.7, delay: rumble })
  // 机の上の物が触れ合う
  for (let i = 0; i < 14; i++) tone({ type: 'triangle', from: 1500 + random01(i) * 2600, attack: 0.001, seconds: 0.07, gain: 0.1, delay: float + i * 0.11 + random01(i * 3) * 0.06, pan: random01(i * 7) * 1.2 - 0.3 })
  const turn = land - flip
  for (const [from, to] of [[330, 82], [82, 330], [349, 87]] as const) tone({ type: 'sawtooth', from, to, attack: turn * 0.5, seconds: turn + 0.2, gain: 0.2, delay: flip, lowpass: 1500 })
  burst({ filter: 'bandpass', from: 1700, to: 260, q: 0.8, attack: turn * 0.7, seconds: turn + 0.1, gain: 0.7, delay: flip })
  // 天井へ、自分と、部屋の物が落ちる
  tone({ from: 104, to: 30, attack: 0.001, seconds: 0.9, gain: 1.3, delay: land })
  burst({ filter: 'lowpass', from: 2600, to: 240, attack: 0.001, seconds: 0.35, gain: 1, delay: land })
  for (let i = 0; i < 9; i++) knockDoor(graph, 0.5 - i * 0.03, land + 0.05 + random01(i * 3) * 0.75)
  // 柱が折れ、土台が裂ける
  for (let i = 0; i < 16; i++) {
    const delay = tear + (out - tear) * (i / 16) ** 0.8
    burst({ filter: 'bandpass', from: 380 + random01(i) * 1500, to: 200, q: 2.4, attack: 0.001, seconds: 0.16, gain: 0.5 + i * 0.04, delay, pan: random01(i * 5) * 1.8 - 0.9 })
    if (i % 4 === 0) creakDoor(graph, { gain: 0.5, pitch: 70 + random01(i) * 60, delay, pan: random01(i * 9) * 1.6 - 0.8 }, 0.5)
  }
  burst({ filter: 'lowpass', from: 300, to: 3200, attack: out - tear, seconds: out - tear + 0.2, gain: 1.1, delay: tear })
  tone({ from: 84, to: 20, attack: 0.001, seconds: 1.8, gain: 1.3, delay: out })
  // 耳元で鳴る風。速さが増すほど、高く強くなる
  const falling = blackout - out + 0.9
  for (const pan of [-0.8, 0.8]) burst({ filter: 'bandpass', from: 380 + pan * 60, to: 1500 + pan * 160, q: 0.7, attack: falling * 0.55, seconds: falling, gain: 1, delay: out + 0.1, pan })
  burst({ filter: 'lowpass', from: 190, to: 520, attack: 0.5, seconds: falling, gain: 0.9, delay: out + 0.1 })
  // 遠ざかる町の、途切れ途切れの警報
  for (let i = 0; i < 4; i++) tone({ type: 'triangle', from: 620 - i * 70, to: 540 - i * 75, attack: 0.1, seconds: 0.5, gain: 0.1 * (1 - i * 0.2), delay: town - 0.6 + i * 0.75, lowpass: 1200 })
}

function playRoomFire(graph: Graph): void {
  const { tone, burst } = graph
  const { strikes, leave, ignite, back, sink, blackout } = TIMELINE.roomFire
  for (const [i, delay] of strikes.entries()) {
    burst({ filter: 'bandpass', from: 2700, to: 4300, q: 1.2, attack: 0.03, seconds: 0.2, gain: 0.55, delay })
    // 2度目で火が点く
    if (i === strikes.length - 1) burst({ filter: 'highpass', from: 1500, to: 3200, attack: 0.04, seconds: 0.7, gain: 0.5, delay: delay + 0.12 })
  }
  // 火を点けた誰かは、急がずに立ち去る
  for (let i = 0; i < 6; i++) tone({ from: 90, to: 47, seconds: 0.16, gain: 0.5 * (1 - i / 7), delay: leave + i * 0.48 })
  burst({ filter: 'lowpass', from: 300, to: 900, attack: 0.25, seconds: 1.3, gain: 0.9, delay: ignite })
  const burning = blackout - ignite
  burst({ filter: 'lowpass', from: 240, to: 760, attack: burning * 0.6, seconds: burning + 0.8, gain: 0.95, delay: ignite })
  burst({ filter: 'bandpass', from: 1100, to: 1700, q: 0.6, attack: burning * 0.6, seconds: burning + 0.6, gain: 0.35, delay: ignite })
  // 爆ぜる音は、火が回るほど増える
  for (let i = 0; i < 70; i++) {
    burst({ filter: 'bandpass', from: 1500 + random01(i) * 3600, q: 4, attack: 0.001, seconds: 0.03 + random01(i * 3) * 0.04, gain: 0.25 + random01(i * 5) * 0.6, delay: ignite + burning * (i / 70) ** 0.7, pan: random01(i * 7) * 1.8 - 0.9 })
  }
  // 自分の咳と、途切れていく息
  for (const [i, delay] of [back + 0.7, back + 1, sink + 0.1, sink + 0.35, sink + 0.6].entries()) {
    burst({ filter: 'bandpass', from: 720, to: 330, q: 2, attack: 0.008, seconds: 0.17, gain: 0.8 - i * 0.08, delay })
    tone({ type: 'sawtooth', from: 165, to: 98, attack: 0.01, seconds: 0.13, gain: 0.22, delay, lowpass: 900 })
  }
  for (let at = sink, gap = 0.7; at < blackout; at += gap, gap *= 1.16) heartbeat(graph, 0.6, at)
}

function playSealedFace(graph: Graph): void {
  const { tone, burst } = graph
  const { mouth, struggles, sealed, blackout } = TIMELINE.sealedFace
  // 開かない口の中で、声だけがこもる
  const moan = (delay: number, seconds: number, gain: number): void => {
    for (const from of [138, 141]) tone({ type: 'sawtooth', from, to: from * 1.32, attack: seconds * 0.4, seconds, gain, delay, lowpass: 420 })
  }
  moan(mouth, 0.9, 0.35)
  for (const [i, delay] of struggles.entries()) {
    // 皮膚が糸を引き、また貼り付く
    for (let k = 0; k < 7; k++) burst({ filter: 'bandpass', from: 700 + random01(i * 9 + k) * 900, to: 1900, q: 6, attack: 0.006, seconds: 0.06, gain: 0.55, delay: delay + k * 0.045 })
    burst({ filter: 'lowpass', from: 900, to: 210, attack: 0.02, seconds: 0.3, gain: 0.7, delay: delay + 0.6 })
    moan(delay + 0.1, 0.8, 0.42 + i * 0.08)
  }
  // 鼻だけの浅い息が、早くなって止まる
  for (let at = mouth + 1, gap = 0.9; at < sealed; at += gap, gap = Math.max(gap * 0.88, 0.36)) {
    burst({ filter: 'bandpass', from: 1900, to: 1200, q: 1.3, attack: gap * 0.3, seconds: gap * 0.6, gain: 0.28, delay: at })
  }
  for (let at = mouth, gap = 0.85; at < blackout + 0.6; at += gap, gap = at < sealed ? Math.max(gap * 0.92, 0.46) : gap * 1.35) heartbeat(graph, 0.75, at)
  burst({ filter: 'lowpass', from: 500, to: 160, attack: 0.05, seconds: 0.6, gain: 0.9, delay: sealed })
}

function playDrainHair(graph: Graph): void {
  const { tone, burst } = graph
  const { drips, drop, hung, look, wrap, lift, face, blackout } = TIMELINE.drainHair
  for (const [i, delay] of drips.entries()) dripOnFloor(graph, 0.75, i * 3, delay)
  // 濡れた束が、いくつも滑り落ちてくる
  for (let i = 0; i < 9; i++) {
    const delay = drop + ((hung - drop) * i) / 9
    burst({ filter: 'bandpass', from: 480 + random01(i) * 260, to: 1500, q: 1.8, attack: 0.12, seconds: 0.42, gain: 0.34 + i * 0.03, delay, pan: random01(i * 5) * 0.8 - 0.4 })
  }
  // 見上げると、息が吸い込まれる
  burst({ filter: 'bandpass', from: 900, to: 2100, q: 1.2, attack: 0.5, seconds: 0.62, gain: 0.5, delay: look })
  for (const from of [98, 104]) tone({ type: 'sawtooth', from, to: from * 1.5, attack: lift - look, seconds: face - 0.4 - look, gain: 0.2, delay: look, lowpass: 520 })
  // 首に巻きつき、締まるたびに軋む
  for (const [i, delay] of [wrap, wrap + 0.5, lift, lift + 0.85, lift + 1.45].entries()) {
    burst({ filter: 'bandpass', from: 1500, to: 520, q: 1.4, attack: 0.03, seconds: 0.36, gain: 0.7, delay, pan: i % 2 === 0 ? -0.5 : 0.5 })
    tone({ type: 'sawtooth', from: 74 + i * 7, to: 128 + i * 9, attack: 0.1, seconds: 0.5, gain: 0.26, delay, lowpass: 900 })
  }
  // 漏れる息が、短く途切れていく
  for (const [i, delay] of [lift + 0.1, lift + 0.7, lift + 1.25].entries()) burst({ filter: 'bandpass', from: 1250, to: 760, q: 3.4, attack: 0.04, seconds: 0.34 - i * 0.06, gain: 0.5 - i * 0.1, delay })
  for (let at = look, gap = 0.72; at < face - 0.3; at += gap, gap = at < lift ? Math.max(gap * 0.9, 0.42) : gap * 1.22) heartbeat(graph, 0.7, at)
  // 一度静まってから、髪が割れて、目の前で叫ばれる
  burst({ filter: 'bandpass', from: 2400, to: 700, q: 0.7, attack: 0.001, seconds: 0.2, gain: 1.3, delay: face })
  tone({ from: 120, to: 26, attack: 0.001, seconds: 1.1, gain: 1.5, delay: face })
  const scream = blackout - face + 0.12
  for (const [from, to] of [[690, 1240], [733, 1310], [1040, 1830], [346, 620]] as const) tone({ type: 'sawtooth', from, to, attack: 0.03, seconds: scream, gain: 0.3, delay: face, lowpass: 4200 })
  for (const pan of [-0.5, 0.5]) burst({ filter: 'bandpass', from: 1500 + pan * 300, to: 3300 + pan * 400, q: 1.6, attack: 0.02, seconds: scream, gain: 0.9, delay: face, pan })
}

/** 写真が1枚ずつ撮られ、掴まれた心臓の脈が飛ぶ。握り潰されて、止まる */
function playHeartGrip(graph: Graph): void {
  const { tone, burst } = graph
  const { shots, squeezes, look, burst: torn, stop, blackout } = TIMELINE.heartGrip
  for (const at of GRIP_BEATS) heartbeat(graph, 0.75 + 0.3 * smooth(shots[0], squeezes[0], at), at)
  for (const [i, delay] of shots.entries()) {
    xrayBuzz(graph, { gain: 0.24 + i * 0.06, pitch: 100, delay, pan: 0 })
    // 手の骨が、肋骨の間を上がってくる
    if (i > 0) for (let k = 0; k < 5; k++) boneClick(graph, { gain: 0.4 + i * 0.1, pitch: 560 + random01(i * 7 + k) * 420, delay: delay - 0.36 + k * 0.06 })
  }
  for (const [i, delay] of squeezes.entries()) {
    const gain = 0.85 + i * 0.1
    // 濡れた肉が締まり、息が詰まる
    tone({ from: 92, to: 34, attack: 0.002, seconds: 0.5, gain: gain * 1.2, delay })
    burst({ filter: 'lowpass', from: 1300, to: 180, attack: 0.02, seconds: 0.34, gain, delay })
    burst({ filter: 'bandpass', from: 560, to: 1250, q: 5, attack: 0.1, seconds: 0.26, gain: gain * 0.7, delay: delay + 0.02 })
    burst({ filter: 'bandpass', from: 1500, to: 760, q: 2.6, attack: 0.02, seconds: 0.24, gain: 0.55, delay: delay + 0.05 })
    for (const from of [207, 219]) tone({ type: 'sawtooth', from, to: from * 1.5, attack: 0.05, seconds: 0.45, gain: 0.13, delay, lowpass: 1400 })
  }
  burst({ filter: 'bandpass', from: 700, to: 1700, q: 1.4, attack: 0.5, seconds: 0.62, gain: 0.5, delay: look })
  // 布と皮が破れ、指が1本ずつ出てくる
  for (const [i, lag] of [0, 0.07, 0.1, 0.16, 0.24].entries()) {
    burst({ filter: 'bandpass', from: 900 + i * 120, to: 2600, q: 1.8, attack: 0.01, seconds: 0.13, gain: 0.9, delay: torn + lag })
    boneClick(graph, { gain: 0.8, pitch: 480 + i * 70, delay: torn + lag + 0.09 })
  }
  for (const from of [622, 659, 988]) tone({ type: 'sawtooth', from, to: from * 1.06, attack: 0.008, seconds: 0.9, gain: 0.11, delay: torn, lowpass: 2600 })
  for (const from of [2950, 2990]) tone({ from, attack: 0.2, hold: blackout - stop, seconds: blackout - stop + 1, gain: 0.08, delay: stop })
  tone({ from: 50, to: 22, attack: 0.01, seconds: 1.6, gain: 1.1, delay: stop })
}

function playMannequins(graph: Graph): void {
  const { tone, burst } = graph
  const { steps, near, flicker, nod, blackout } = TIMELINE.mannequins
  for (const [i, delay] of steps.entries()) hardStep(graph, { gain: 0.7, pitch: 290 + i * 18, delay, pan: 0.6 })
  for (const [i, at] of near.entries()) {
    click(graph, at - flicker, 0.7)
    click(graph, at, 0.5)
    // 暗い間だけ、いくつもの足が一斉に動く
    for (let k = 0; k <= i * 2; k++) hardStep(graph, { gain: 0.5 + i * 0.12, pitch: 260 + random01(i * 7 + k) * 90, delay: at - flicker + 0.04 + (k / (i * 2 + 1)) * flicker * 0.7, pan: random01(i * 3 + k) * 1.4 - 0.7 })
    tone({ from: 70 - i * 6, to: 28, seconds: 1.1, gain: 0.6 + i * 0.13, delay: at })
    burst({ filter: 'bandpass', from: 1900 - i * 200, to: 380, q: 0.8, attack: 0.002, seconds: 0.22, gain: 0.4 + i * 0.15, delay: at })
  }
  // 首の継ぎ目が軋みながら、こちらへ傾く
  const turning = nod[1] - nod[0]
  for (let k = 0; k < 7; k++) burst({ filter: 'bandpass', from: 1300 + k * 90, q: 9, attack: 0.002, seconds: 0.035, gain: 0.75, delay: nod[0] + (k / 7) * turning })
  for (const from of [311, 330, 466]) tone({ type: 'sawtooth', from, to: from * 1.06, attack: 0.5, seconds: blackout - nod[0] + 0.1, gain: 0.13, delay: nod[0], lowpass: 1900 })
  for (let at = near[0], gap = 0.8; at < blackout; at += gap, gap = Math.max(gap * 0.88, 0.36)) heartbeat(graph, 0.7, at)
  tone({ from: 92, to: 26, seconds: 1, gain: 1, delay: blackout - 0.05 })
}

/** 自分の脈に合わせて機械が鳴る。間が空いていき、最後は1つの音だけが残る。 */
function playFlatline(graph: Graph): void {
  const { tone, burst } = graph
  const { onset, pulse, stop, slump, fallen, blackout } = TIMELINE.flatline
  click(graph, onset, 0.8)
  const beats = pulseBeats(pulse)
  for (const [i, beat] of beats.entries()) {
    const at = onset + beat
    const near = i / beats.length
    heartbeat(graph, 0.7 + near * 0.35, at)
    tone({ from: 880, attack: 0.004, hold: 0.09, seconds: 0.13, gain: 0.24, delay: at, pan: -0.5 * near })
  }
  // 吸う息が、だんだん浅くなる
  for (const [i, at] of [onset + 1.4, onset + 3.6, onset + 5.6].entries()) burst({ filter: 'bandpass', from: 640, to: 1150, q: 1.4, attack: 0.6, seconds: 0.95 - i * 0.15, gain: 0.34 - i * 0.05, delay: at })
  tone({ from: 880, attack: 0.01, hold: blackout - stop, seconds: blackout - stop + 1, gain: 0.3, delay: stop })
  tone({ from: 52, to: 30, attack: 0.01, seconds: 1.4, gain: 1, delay: stop })
  // 椅子から崩れ、床に倒れる
  burst({ filter: 'bandpass', from: 1200, to: 500, q: 0.8, attack: 0.3, seconds: fallen - slump, gain: 0.4, delay: slump })
  tone({ from: 96, to: 38, attack: 0.002, seconds: 0.4, gain: 1.2, delay: fallen - 0.12 })
  burst({ filter: 'lowpass', from: 900, to: 160, attack: 0.002, seconds: 0.3, gain: 1, delay: fallen - 0.12 })
}

/** 窓の外の唸りの中で、巨大なまぶたが開く。目が合うと静まり、ガラスが割れて、部屋の空気ごと吸い込まれる。 */
function playSkyEye(graph: Graph): void {
  const { tone, burst } = graph
  const { cover, open, wide, find, cracks, shatter, dilate, blackout } = TIMELINE.skyEye
  const pan = 0.55
  click(graph, cover + 0.1, 0.5)
  tone({ type: 'sawtooth', from: 31, to: 47, attack: open - cover, seconds: find - cover, gain: 0.55, delay: cover, lowpass: 240 })
  // 家ほどの物が、壁に触れて擦れる
  burst({ filter: 'lowpass', from: 160, to: 420, attack: 0.8, seconds: open - cover, gain: 1, delay: cover, pan })
  peelLid(graph, { gain: 0.8, pitch: 74, delay: open, pan })
  peelLid(graph, { gain: 1, pitch: 98, delay: wide - 0.4, pan })
  const gap = (find - wide - 0.2) / 3
  for (let i = 0; i < 3; i++) openEye(graph, 0.7, wide - 0.1 + i * gap, pan, i * 4 + 2)
  // 目が合う
  openEye(graph, 1.1, find, 0.3, 11)
  tone({ from: 58, to: 27, attack: 0.002, seconds: 1.3, gain: 1.1, delay: find })
  for (const from of [1244, 1319, 1397]) tone({ from, to: from * 1.02, attack: 0.02, seconds: shatter - find, gain: 0.07, delay: find })
  for (const [i, delay] of cracks.entries()) {
    for (let k = 0; k < 4 + i * 2; k++) burst({ filter: 'bandpass', from: 3300 + random01(i * 7 + k) * 2600, q: 5, attack: 0.001, seconds: 0.04, gain: 0.55 + i * 0.15, delay: delay + k * 0.028 + random01(k) * 0.02, pan })
    tone({ from: 70, to: 34, attack: 0.003, seconds: 0.4, gain: 0.6 + i * 0.12, delay })
  }
  burst({ filter: 'highpass', from: 2200, seconds: 0.5, attack: 0.002, gain: 1, delay: shatter, pan })
  burst({ filter: 'bandpass', from: 5200, to: 2800, q: 1.4, seconds: 1, attack: 0.002, gain: 0.8, delay: shatter + 0.02, pan })
  for (let i = 0; i < 18; i++) {
    const from = 2400 + random01(i) * 5200
    tone({ type: 'triangle', from, to: from * 0.96, seconds: 0.1 + random01(i * 5) * 0.2, gain: 0.09, delay: shatter + 0.12 + random01(i * 3), pan: random01(i * 9) })
  }
  // 吸い込まれていく風
  const pull = blackout - dilate
  burst({ filter: 'bandpass', from: 240, to: 1900, q: 0.9, attack: pull * 0.9, seconds: pull + 0.1, gain: 1.2, delay: dilate, pan: 0.2 })
  for (const from of [46, 49]) tone({ type: 'sawtooth', from, to: from * 2.4, attack: pull * 0.85, seconds: pull + 0.1, gain: 0.5, delay: dilate, lowpass: 520 })
  for (let at = open, beat = 0.85; at < blackout; at += beat, beat = Math.max(beat * 0.9, 0.34)) heartbeat(graph, 0.75, at)
}

/** 心臓が一度だけ強く打って止まる。硬い足音が集まり、胸を押す音が続いて、最後に、細い息が口元へ近づく。 */
function playResuscitation(graph: Graph): void {
  const { tone, burst } = graph
  const { arrest, fall, fallen, steps, press, every: gap, breath, sealed, blackout } = TIMELINE.resuscitation
  heartbeat(graph, 0.7, 0.05)
  tone({ from: 74, to: 26, attack: 0.002, seconds: 0.7, gain: 1.3, delay: arrest })
  burst({ filter: 'bandpass', from: 1700, to: 800, q: 1.6, attack: 0.03, seconds: 0.4, gain: 0.7, delay: arrest + 0.05 })
  tone({ from: 2950, attack: 0.5, seconds: press - arrest, gain: 0.035, delay: arrest })
  // 椅子から崩れ、床に背を打つ
  burst({ filter: 'bandpass', from: 1100, to: 450, q: 0.8, attack: 0.3, seconds: fallen - fall, gain: 0.4, delay: fall })
  tone({ from: 98, to: 36, attack: 0.002, seconds: 0.45, gain: 1.3, delay: fallen - 0.1 })
  burst({ filter: 'lowpass', from: 1000, to: 160, attack: 0.002, seconds: 0.3, gain: 1, delay: fallen - 0.1 })
  for (const [i, at] of steps.entries()) {
    const pan = [-0.7, 0.7, 0][i]
    for (let k = 0; k < 2; k++) hardStep(graph, { gain: 0.6, pitch: 250 + i * 24, delay: at + k * 0.24, pan })
    strainResin(graph, { gain: 0.3, pitch: 330 + i * 40, delay: at + 0.55, pan })
  }
  const count = Math.floor((breath - press) / gap)
  for (let i = 0; i < count; i++) pressChest(graph, { gain: 0.95, pitch: 92, delay: press + i * gap })
  // 押されるたびに、声にならない息が漏れる
  for (let i = 1; i < count; i += 2) burst({ filter: 'bandpass', from: 820, to: 520, q: 3, attack: 0.02, seconds: 0.2, gain: 0.32, delay: press + i * gap + 0.08 })
  strainResin(graph, { gain: 0.4, pitch: 290, delay: breath + 0.1 })
  resinBreath(graph, { gain: 0.9, pitch: 620, delay: breath + 0.1 }, 1.5)
  tone({ type: 'sawtooth', from: 46, to: 74, attack: sealed - breath, seconds: blackout - breath, gain: 0.45, delay: breath, lowpass: 380 })
  // 口が塞がれ、樹脂の匂いのする息が、押し込まれる
  tone({ from: 120, to: 52, attack: 0.004, seconds: 0.3, gain: 0.8, delay: sealed })
  burst({ filter: 'bandpass', from: 300, to: 1100, q: 1.1, attack: 0.5, seconds: 1.1, gain: 1.1, delay: sealed })
  for (const from of [349, 370]) tone({ type: 'sawtooth', from, to: from * 1.04, attack: 0.3, seconds: 1.3, gain: 0.08, delay: sealed - 0.4, lowpass: 1500 })
}

/** 自分の骨が次々に鳴って、暗くなる。木の箱の中で戸が閉まり、すぐ隣で、もう一人が息をしている。 */
function playCupboard(graph: Graph): void {
  const { tone, burst } = graph
  const { cracks, dark, wake, slam, turn, eyes, raise, reach, pull, shut, blackout } = TIMELINE.cupboard
  for (const [i, at] of cracks.entries()) {
    for (let k = 0; k < 4; k++) boneClick(graph, { gain: 0.8 + i * 0.12, pitch: 520 + random01(i * 5 + k) * 460, delay: at + k * 0.028, pan: (random01(i + k) - 0.5) * 0.8 })
    tone({ from: 130 - i * 14, to: 44, attack: 0.002, seconds: 0.3, gain: 0.8, delay: at })
  }
  tone({ from: 66, to: 25, attack: 0.002, seconds: 1, gain: 1, delay: dark })
  // 木の箱の中の、自分の息と鼓動
  for (let at = wake, i = 0; at < shut; at += 1.45, i++) burst({ filter: 'bandpass', from: i % 2 ? 620 : 860, to: i % 2 ? 430 : 1000, q: 1.6, attack: 0.3, seconds: 0.9, gain: 0.26, delay: at })
  for (let at = wake + 0.3, beat = 0.95; at < blackout; at += beat, beat = Math.max(beat * 0.93, 0.42)) heartbeat(graph, 0.5, at)
  creakDoor(graph, { gain: 0.5, pitch: 330, delay: slam - 0.5, pan: 0.5 }, 0.45)
  tone({ from: 150, to: 58, attack: 0.001, seconds: 0.28, gain: 1.2, delay: slam, pan: 0.4 })
  burst({ filter: 'lowpass', from: 1900, to: 320, attack: 0.001, seconds: 0.16, gain: 1.1, delay: slam, pan: 0.4 })
  // 左の耳元の、もう一つの息
  resinBreath(graph, { gain: 0.7, pitch: 480, delay: turn - 0.1, pan: -0.8 }, 1.3)
  for (const from of [554, 587, 880]) tone({ type: 'sawtooth', from, to: from * 1.05, attack: 0.006, seconds: 1, gain: 0.11, delay: eyes, lowpass: 2400 })
  tone({ from: 84, to: 30, attack: 0.002, seconds: 0.8, gain: 1, delay: eyes })
  for (let i = 0; i < 9; i++) boneClick(graph, { gain: 0.55, pitch: 440 + random01(i * 7) * 400, delay: raise + i * 0.14, pan: -0.6 })
  drumFingers(graph, { gain: 0.5, pitch: 420, delay: reach + 0.9, pan: -0.3 })
  creakDoor(graph, { gain: 0.65, pitch: 270, delay: pull, pan: -0.3 }, shut - pull)
  tone({ from: 128, to: 46, attack: 0.001, seconds: 0.4, gain: 1.3, delay: shut })
  burst({ filter: 'lowpass', from: 1500, to: 220, attack: 0.001, seconds: 0.2, gain: 1.2, delay: shut })
  resinBreath(graph, { gain: 1.1, pitch: 520, delay: shut + 0.35, pan: -0.5 }, 1.2)
}

/** 明かりが落ちて、静まり返る。目の開く音だけが左、右と移り、床が鳴って、最後は目の前で息がする。 */
function playDarkEyes(graph: Graph): void {
  const { tone, burst } = graph
  const { flicker, dark, open, shut, reopen, vanish, lit, stare, grab, blackout } = TIMELINE.darkEyes
  for (let i = 0; i < 5; i++) click(graph, flicker + i * 0.21 + random01(i) * 0.08, 0.35)
  click(graph, dark, 0.9)
  tone({ from: 92, to: 28, attack: 0.002, seconds: 1.3, gain: 0.9, delay: dark })
  // 耳が慣れるまでの、低い唸り
  for (const from of [43, 45.5]) tone({ type: 'sawtooth', from, to: from * 1.3, attack: 3, hold: 5, seconds: lit - dark, gain: 0.3, delay: dark, lowpass: 210 })
  const sting = (delay: number, pan: number, gain: number): void => {
    for (const from of [659, 698, 1047]) tone({ type: 'sawtooth', from, to: from * 1.04, attack: 0.05, seconds: 1.3, gain, delay, pan, lowpass: 2200 })
  }
  openEye(graph, 0.9, open, -0.7, 5)
  sting(open + 0.15, -0.6, 0.07)
  openEye(graph, 0.7, shut - 0.12, -0.7, 9)
  // 板の床を、素早く横切る
  for (let i = 0; i < 5; i++) {
    const [delay, pan] = [shut + 0.08 + i * 0.13, -0.6 + i * 0.3]
    tone({ from: 124, to: 56, attack: 0.002, seconds: 0.13, gain: 0.7, delay, pan })
    burst({ filter: 'bandpass', from: 700, to: 420, q: 1.6, attack: 0.01, seconds: 0.09, gain: 0.4, delay, pan })
  }
  openEye(graph, 1, reopen, 0.7, 13)
  sting(reopen + 0.12, 0.6, 0.09)
  openEye(graph, 0.7, vanish - 0.12, 0.7, 17)
  // 近づく床鳴り。左右のどちらとも分からない
  creakDoor(graph, { gain: 0.4, pitch: 190, delay: vanish + 0.35, pan: 0.45 }, 0.4)
  creakDoor(graph, { gain: 0.5, pitch: 170, delay: vanish + 1.1, pan: -0.2 }, 0.45)
  breatheBehind(graph, 0.5, vanish + 0.4)
  for (let at = dark + 0.6, beat = 0.95; at < blackout; at += beat, beat = Math.max(beat * 0.95, 0.4)) heartbeat(graph, 0.6, at)
  // テレビが点く
  click(graph, lit, 0.9)
  burst({ filter: 'highpass', from: 2400, attack: 0.002, hold: blackout - lit, seconds: blackout - lit + 0.05, gain: 0.16, delay: lit })
  openEye(graph, 1.3, stare, 0, 21)
  tone({ from: 96, to: 25, attack: 0.001, seconds: 1.4, gain: 1.4, delay: stare })
  for (const from of [831, 880, 932, 1397]) tone({ type: 'sawtooth', from, to: from * 1.07, attack: 0.004, seconds: 1.5, gain: 0.15, delay: stare, lowpass: 3400 })
  resinBreath(graph, { gain: 1, pitch: 700, delay: stare + 0.2 }, 0.9)
  pullCloth(graph, { gain: 1, pitch: 520, delay: grab }, 0.5)
  tone({ from: 110, to: 34, attack: 0.003, seconds: 0.6, gain: 1.3, delay: blackout - 0.08 })
}

/** 玄関の外で匂いを嗅ぎ、爪でドアを確かめて、3度ぶつかる。ドアが破れると、吼え声が正面から来る。 */
function playBearBurst(graph: Graph): void {
  const { tone, burst } = graph
  const { sniffs, scratches, slams, burst: broken, blackout } = TIMELINE.bearBurst
  for (const [i, at] of sniffs.entries()) sniff(graph, { gain: 0.5 + i * 0.16, pitch: 520 - i * 50, delay: at, pan: 0.1 })
  // 重い足が、廊下の床を踏む
  for (const [i, at] of [0.95, 1.95, 2.9].entries()) tone({ from: 74, to: 31, attack: 0.004, seconds: 0.34, gain: 0.7 + i * 0.1, delay: at })
  for (const [i, at] of scratches.entries()) rakeClaws(graph, { gain: 0.6 + i * 0.12, pitch: 2300 - i * 240, delay: at }, 0.38)
  growl(graph, { gain: 0.46, pitch: 54, delay: 4.05 }, 1)
  for (const [i, at] of slams.entries()) {
    knockDoor(graph, 1.1 + i * 0.25, at)
    tone({ from: 88, to: 26, attack: 0.001, seconds: 0.7, gain: 1.1 + i * 0.15, delay: at })
    for (let k = 0; k < 5; k++) burst({ filter: 'bandpass', from: 1700 + random01(i * 9 + k) * 2600, q: 8, attack: 0.001, seconds: 0.16, gain: 0.36, delay: at + 0.02 + k * 0.03 })
  }
  for (let at = 2.2, beat = 0.8; at < broken; at += beat, beat = Math.max(beat * 0.93, 0.36)) heartbeat(graph, 0.55, at)
  // 鋼のドアが裂けて、床へ叩きつけられる
  burst({ filter: 'lowpass', from: 3600, to: 300, attack: 0.001, seconds: 1.1, gain: 1.5, delay: broken })
  tone({ from: 132, to: 24, attack: 0.001, seconds: 1.3, gain: 1.6, delay: broken })
  for (let i = 0; i < 9; i++) tone({ type: 'square', from: 380 + random01(i) * 900, to: 240 + random01(i) * 500, attack: 0.001, seconds: 0.35, gain: 0.13, delay: broken + i * 0.035, lowpass: 3200 })
  growl(graph, { gain: 1.25, pitch: 66, delay: broken + 0.2 }, blackout - broken - 0.1)
  for (const from of [294, 311, 466]) tone({ type: 'sawtooth', from: from * 1.5, to: from * 0.8, attack: 0.12, seconds: blackout - broken, gain: 0.24, delay: broken + 0.25, lowpass: 2100 })
  resinBreath(graph, { gain: 1.1, pitch: 420, delay: broken + 0.9 }, 1.4)
  for (let i = 0; i < 5; i++) boneClick(graph, { gain: 0.7, pitch: 380 + random01(i) * 260, delay: blackout - 0.3 + i * 0.05 })
  tone({ from: 96, to: 24, attack: 0.002, seconds: 1.1, gain: 1.5, delay: blackout - 0.05 })
}

/** 天井の上の唸りが、骨に響くまで膨らむ。屋根が剥がれて飛び、風に吸われ、静まり返った船の中で、濡れた音に囲まれる。 */
function playAbduction(graph: Graph): void {
  const { tone, burst } = graph
  const { look, seams, tear, lift, white, faint, wake, left, right, front, loom, blackout } = TIMELINE.abduction
  // わずかにずれた低音が、うなりを作る
  for (const [i, from] of [38, 39.4, 57.2, 76.9].entries()) {
    tone({ type: i < 2 ? 'sine' : 'sawtooth', from, to: from * 1.45, attack: tear * 0.8, hold: white - 0.4, seconds: white + 0.2, gain: [0.7, 0.7, 0.2, 0.1][i], delay: 0.2, lowpass: 420 })
  }
  // 梁がきしみ、釘が抜けていく
  for (const [i, at] of [look, seams + 0.3, seams + 1.1, seams + 1.7, tear - 0.6].entries()) creakDoor(graph, { gain: 0.5 + i * 0.12, pitch: 150 - i * 12, delay: at, pan: random01(i) - 0.5 }, 0.55)
  for (let i = 0; i < 11; i++) tone({ type: 'square', from: 900 + random01(i) * 1300, to: 500 + random01(i) * 500, attack: 0.001, seconds: 0.07, gain: 0.1, delay: seams + 0.5 + (i / 11) ** 0.6 * (tear - seams - 0.6), pan: random01(i * 3) * 1.4 - 0.7, lowpass: 3600 })
  // 屋根が、丸ごと飛ぶ
  tone({ from: 118, to: 21, attack: 0.001, seconds: 1.7, gain: 1.6, delay: tear })
  burst({ filter: 'lowpass', from: 5200, to: 260, attack: 0.001, seconds: 1.5, gain: 1.5, delay: tear })
  for (let i = 0; i < 26; i++) burst({ filter: 'bandpass', from: 700 + random01(i) * 2400, q: 5, attack: 0.001, seconds: 0.09, gain: 0.55 * (1 - i / 34), delay: tear + 0.03 + i * 0.045, pan: random01(i * 5) * 1.6 - 0.8 })
  // 上へ吸われる風と、上がり続ける音
  burst({ filter: 'bandpass', from: 320, to: 2600, q: 0.6, attack: white - tear - 0.3, hold: white - tear, seconds: white - tear + 0.12, gain: 1.1, delay: tear + 0.2 })
  for (const from of [147, 220.5, 311]) tone({ type: 'sawtooth', from, to: from * 3.4, attack: white - lift - 0.1, hold: white - lift, seconds: faint - lift, gain: 0.13, delay: lift, lowpass: 2600 })
  for (let at = lift, beat = 0.6; at < white; at += beat, beat = Math.max(beat * 0.88, 0.24)) heartbeat(graph, 0.7, at)
  // 船の中。機械の息づかいと、上から落ちる滴
  for (const [i, from] of [62, 62.9, 93.4].entries()) tone({ type: 'triangle', from, attack: 0.8, hold: blackout - faint - 0.4, seconds: blackout - faint, gain: [0.5, 0.5, 0.18][i], delay: faint, lowpass: 380 })
  for (const at of [faint + 0.35, wake + 0.9, left + 0.8, front - 0.2]) tone({ from: 1240, to: 610, attack: 0.002, seconds: 0.18, gain: 0.16, delay: at, pan: random01(at) - 0.5 })
  for (let at = wake + 0.2, beat = 1; at < blackout; at += beat, beat = Math.max(beat * 0.92, 0.36)) heartbeat(graph, 0.6, at)
  // 舌を鳴らす音が、四方で応え合う。見回すたびに、数が増える
  const chatter = (delay: number, pan: number, count: number, gain: number): void => {
    for (let k = 0; k < count; k++) {
      const at = delay + k * 0.055 + random01(k + delay) * 0.02
      burst({ filter: 'bandpass', from: 1500 + random01(k * 3 + delay) * 1700, to: 900, q: 7, attack: 0.001, seconds: 0.035, gain, delay: at, pan })
      tone({ from: 430 + random01(k + delay * 2) * 260, to: 250, attack: 0.001, seconds: 0.04, gain: gain * 0.4, delay: at, pan })
    }
  }
  chatter(wake + 0.6, 0.1, 5, 0.3)
  for (const [i, [at, pan]] of ([[left + 0.3, -0.8], [left + 0.9, -0.3], [right + 0.2, 0.8], [right + 0.55, 0.4], [right + 0.8, -0.7], [front + 0.3, 0.7], [front + 0.7, -0.8], [front + 1.2, 0.5]] as const).entries()) chatter(at, pan, 5 + i, 0.32 + i * 0.03)
  for (const [at, pan] of [[left + 0.25, -0.7], [right + 0.3, 0.7]] as const) for (const from of [523, 554, 831]) tone({ type: 'sawtooth', from, to: from * 1.03, attack: 0.08, seconds: 1.1, gain: 0.07, delay: at, pan, lowpass: 2000 })
  // 正面の1体が、首の骨を鳴らしながら降りてくる
  for (let i = 0; i < 9; i++) boneClick(graph, { gain: 0.6, pitch: 360 + random01(i * 3) * 300, delay: loom + 0.4 + i * 0.24, pan: 0.1 })
  resinBreath(graph, { gain: 1.2, pitch: 380, delay: loom + 2.1 }, 1.7)
  for (const from of [698, 740, 1109]) tone({ type: 'sawtooth', from, to: from * 1.12, attack: blackout - loom - 1.2, seconds: blackout - loom - 1, gain: 0.13, delay: loom + 1, lowpass: 2600 })
  tone({ from: 90, to: 23, attack: 0.002, seconds: 1.3, gain: 1.4, delay: blackout - 0.05 })
}

/** 澄んだ小さな鈴。わずかにずれた高さが重なって、余韻が揺れる */
function ringBell({ tone }: Graph, { gain, delay = 0, pan = 0, bus }: { gain: number; delay?: number; pan?: number; bus?: 'tv' }): void {
  for (const [i, from] of [2093, 2101, 3322, 5012, 6870].entries()) tone({ bus, from, attack: 0.002, seconds: [2.1, 2.1, 1.2, 0.6, 0.3][i], gain: gain * [0.3, 0.3, 0.17, 0.1, 0.07][i], delay, pan })
}

/** 映像が替わり、カメラに貼りついた神が映った瞬間の音。テレビから鳴る */
function playCling({ tone, burst }: Graph): void {
  tone({ bus: 'tv', from: 128, to: 27, attack: 0.001, seconds: 0.9, gain: 1.5 })
  burst({ bus: 'tv', filter: 'lowpass', from: 6400, to: 500, attack: 0.001, seconds: 0.5, gain: 1.3 })
  for (const [i, from] of [587, 622, 880, 932, 1480].entries()) tone({ bus: 'tv', type: 'sawtooth', from, to: from * (i % 2 ? 1.09 : 0.94), attack: 0.004, seconds: 1.9, gain: 0.26, lowpass: 4200 })
  for (let i = 0; i < 6; i++) burst({ bus: 'tv', filter: 'bandpass', from: 900 + random01(i) * 2600, q: 5, attack: 0.001, seconds: 0.05, gain: 0.5, delay: 0.03 + i * 0.05 })
  // レンズのすぐ前の、濡れた息
  for (let i = 0; i < 3; i++) burst({ bus: 'tv', filter: 'bandpass', from: 480, to: 900, q: 1.6, attack: 0.5, seconds: 1.2, gain: 0.34, delay: 1.3 + i * 1.5 })
}

/** 背後の鈴に振り向くと、誰もいない。3度目は、テレビのほうから鳴る。向き直った瞬間に、音が弾ける。 */
function playSpiritedAway(graph: Graph): void {
  const { tone, burst } = graph
  const { bells, turn, back, loom, face, blackout } = TIMELINE.spiritedAway
  ringBell(graph, { gain: 0.5, delay: bells[0], pan: 0.35 })
  ringBell(graph, { gain: 0.85, delay: bells[1], pan: -0.2 })
  ringBell(graph, { gain: 0.95, delay: bells[2] })
  creakDoor(graph, { gain: 0.24, pitch: 210, delay: turn + 1.6, pan: 0.5 }, 0.4)
  breatheBehind(graph, 0.34, turn + 2.3)
  for (let at = turn, beat = 1; at < back; at += beat, beat = Math.max(beat * 0.93, 0.5)) heartbeat(graph, 0.5, at)
  const jolt = back + 0.45
  tone({ from: 104, to: 25, attack: 0.001, seconds: 1.4, gain: 1.5, delay: jolt })
  burst({ filter: 'bandpass', from: 3200, to: 700, q: 0.7, attack: 0.001, seconds: 0.7, gain: 1.1, delay: jolt })
  for (const [i, from] of [523, 554, 784, 831, 1319].entries()) tone({ type: 'sawtooth', from, to: from * (i % 2 ? 1.06 : 0.95), attack: 0.005, seconds: 2, gain: 0.2, delay: jolt, lowpass: 3600 })
  // 首の骨を鳴らしながら、顔が下りてくる
  for (let i = 0; i < 6; i++) boneClick(graph, { gain: 0.65, pitch: 330 + random01(i * 5) * 260, delay: loom + 0.15 + i * 0.17 })
  resinBreath(graph, { gain: 1.1, pitch: 460, delay: face + 0.2 }, 1.2)
  resinBreath(graph, { gain: 1.2, pitch: 390, delay: face + 1.5 }, 1.1)
  for (const from of [92, 97.7]) tone({ type: 'sawtooth', from, to: from * 1.3, attack: blackout - face, seconds: blackout - face + 0.1, gain: 0.3, delay: face, lowpass: 600 })
  ringBell(graph, { gain: 1.1, delay: blackout - 0.03 })
}

/** カピバラの、鼻に抜ける高い声 */
function chirp({ tone }: Graph, { gain, pitch, delay, pan }: { gain: number; pitch: number; delay: number; pan: number }): void {
  tone({ type: 'triangle', from: pitch, to: pitch * 1.5, attack: 0.02, seconds: 0.13, gain, delay, pan })
  tone({ type: 'triangle', from: pitch * 1.45, to: pitch * 0.85, attack: 0.01, seconds: 0.2, gain: gain * 0.8, delay: delay + 0.12, pan })
}

/** 明かりの途切れるたびに、柔らかい物の落ちる音と鳴き声が増える。番組の声は、毛の壁の向こうへ埋もれていく。 */
function playCapybaraFlood(graph: Graph): void {
  const { tone, burst } = graph
  const { near, flicker, rise, blackout } = TIMELINE.capybaraFlood
  chirp(graph, { gain: 0.3, pitch: 1180, delay: near[0] + 0.5, pan: 0.4 })
  for (const [i, at] of near.entries()) {
    if (i === 0) continue
    click(graph, at - flicker, 0.6)
    click(graph, at, 0.5)
    // 暗い間に、いくつもの体が一斉に落ちてくる
    for (let k = 0; k < 2 + i * 2; k++) {
      const [delay, pan] = [at - flicker + (k / (2 + i * 2)) * flicker * 1.2, random01(i * 7 + k) * 1.6 - 0.8]
      tone({ from: 96 + random01(k + i) * 40, to: 42, attack: 0.003, seconds: 0.16, gain: 0.4 + i * 0.05, delay, pan })
      burst({ filter: 'lowpass', from: 900, to: 240, attack: 0.004, seconds: 0.14, gain: 0.4, delay, pan })
    }
    for (let k = 0; k < i; k++) chirp(graph, { gain: 0.16 + i * 0.015, pitch: 940 + random01(i * 3 + k * 5) * 560, delay: at + 0.2 + random01(k + i * 9) * 0.7, pan: random01(k * 11 + i) * 1.8 - 0.9 })
    tone({ from: 62 - i * 3, to: 27, attack: 0.003, seconds: 0.9, gain: 0.4 + i * 0.12, delay: at })
  }
  for (let at = near[2], beat = 0.85; at < blackout; at += beat, beat = Math.max(beat * 0.93, 0.36)) heartbeat(graph, 0.6, at)
  // 床と壁が、重みに耐えきれずに軋む
  for (const [i, at] of [near[4], near[6], rise + 0.5, rise + 1.3].entries()) creakDoor(graph, { gain: 0.5 + i * 0.14, pitch: 150 - i * 16, delay: at, pan: i % 2 ? 0.5 : -0.5 }, 0.6)
  // 毛が耳まで塞ぎ、低い寝息だけになる
  burst({ filter: 'lowpass', from: 1400, to: 170, attack: 1.2, hold: blackout - rise, seconds: blackout - rise + 0.4, gain: 1, delay: rise })
  for (const [i, from] of [58, 61.5, 87].entries()) tone({ type: 'triangle', from, to: from * 0.8, attack: blackout - rise - 0.3, seconds: blackout - rise + 0.5, gain: 0.7 - i * 0.15, delay: rise, lowpass: 300 })
  tone({ from: 84, to: 23, attack: 0.002, seconds: 1.3, gain: 1.3, delay: blackout - 0.05 })
}

/** 床の染み出す音が、部屋じゅうの水音になる。耳まで浸かると、番組の声も遠のき、泡と心臓の音だけが残る。 */
function playDrowned(graph: Graph): void {
  const { tone, burst } = graph
  const { seep, rise, lampOut, float, close, blackout } = TIMELINE.drowned
  for (let i = 0; i < 7; i++) dripOnFloor(graph, 0.4, i, seep + i * 0.24)
  // 床の隙間と玄関から、水が押し寄せる
  burst({ filter: 'lowpass', from: 420, to: 1500, attack: rise + 0.8, hold: close - rise - 1.2, seconds: close - seep, gain: 0.62, delay: seep })
  burst({ filter: 'bandpass', from: 700, to: 2300, q: 0.8, attack: rise + 1.6, hold: close - rise - 2.4, seconds: close - seep, gain: 0.34, delay: seep, pan: 0.4 })
  for (let i = 0; i < 26; i++) {
    const [delay, pan] = [rise + (i / 26) * (close - rise - 0.4), random01(i * 3) * 1.6 - 0.8]
    const from = 210 + random01(i * 5) * 260
    tone({ from, to: from * 2.1, attack: 0.01, seconds: 0.12, gain: 0.16, delay, pan })
    if (i % 3 === 0) burst({ filter: 'bandpass', from: 900, to: 380, q: 1, attack: 0.03, seconds: 0.4, gain: 0.34, delay, pan })
  }
  // 電気スタンドが浸かって、弾ける
  burst({ filter: 'highpass', from: 2400, attack: 0.001, seconds: 0.22, gain: 0.9, delay: lampOut, pan: -0.6 })
  tone({ type: 'square', from: 100, to: 48, attack: 0.002, seconds: 0.3, gain: 0.3, delay: lampOut, pan: -0.6, lowpass: 1200 })
  // 天井際の、荒い息
  for (let at = float + 0.6, beat = 1; at < close - 0.5; at += beat, beat = Math.max(beat * 0.84, 0.45)) {
    burst({ filter: 'bandpass', from: 700, to: 1500, q: 1.4, attack: 0.16, seconds: 0.3, gain: 0.5, delay: at })
    burst({ filter: 'bandpass', from: 900, to: 480, q: 1.2, attack: 0.05, seconds: 0.28, gain: 0.34, delay: at + beat * 0.45 })
  }
  burst({ filter: 'bandpass', from: 600, to: 2100, q: 1.3, attack: 0.3, seconds: 0.42, gain: 0.9, delay: close - 0.45 })
  // 閉じた瞬間に、音が水の底へ落ちる
  tone({ from: 120, to: 32, attack: 0.004, seconds: 1.6, gain: 1.2, delay: close })
  burst({ filter: 'lowpass', from: 1200, to: 150, attack: 0.01, seconds: 1.4, gain: 1, delay: close })
  for (const [i, from] of [54, 57.3, 81].entries()) tone({ type: 'triangle', from, to: from * 0.86, attack: 1.2, hold: blackout - close - 2, seconds: blackout - close + 0.3, gain: 0.5 - i * 0.1, delay: close, lowpass: 260 })
  for (let i = 0; i < 30; i++) {
    const from = 180 + random01(i * 7) * 380
    tone({ from, to: from * 2.3, attack: 0.008, seconds: 0.09, gain: 0.2 * (1 - i / 36), delay: close + 0.2 + (i / 30) ** 1.4 * 3.6, pan: random01(i) * 0.6 - 0.3 })
  }
  for (let at = close + 0.4, beat = 0.6; at < blackout; at += beat, beat *= 1.12) heartbeat(graph, 0.8, at)
}

function playAirRaid(graph: Graph): void {
  const { tone, burst } = graph
  const { siren, impacts, booms, incoming, burst: strike, blackout } = TIMELINE.airRaid
  const pan = 0.55
  // 手回しのサイレンが、唸りながら昇って落ちる。隣の町でも、少し遅れて鳴る
  for (const [at, ratio, gain] of [[siren, 1, 0.2], [siren + 0.9, 0.82, 0.12], [siren + 3.4, 1.04, 0.22]] as const) {
    tone({ type: 'sawtooth', from: 118 * ratio, to: 452 * ratio, attack: 1.4, hold: 2.1, seconds: 2.7, gain, delay: at, pan, lowpass: 900 })
    tone({ type: 'sawtooth', from: 440 * ratio, to: 236 * ratio, attack: 0.5, seconds: 2.2, gain: gain * 0.8, delay: at + 2.2, pan, lowpass: 800 })
  }
  // 空を裂いて落ち、光より遅れて音が届く。近づくほど鋭く、窓が鳴る
  for (const [i, at] of impacts.entries()) {
    burst({ filter: 'bandpass', from: 2600, to: 700, q: 1.2, attack: 0.7, seconds: 0.95, gain: 0.12 + i * 0.12, delay: at - 0.85, pan })
    const boom = booms[i]
    const gain = 0.5 + i * 0.25
    tone({ from: 74 + i * 12, to: 24, attack: 0.004, seconds: 1.5, gain, delay: boom, pan: pan * 0.5 })
    burst({ filter: 'lowpass', from: 420 + i * 700, to: 70, attack: 0.01, seconds: 1.7, gain, delay: boom, pan: pan * 0.5 })
    for (let k = 0; k < 4 + i * 5; k++) {
      burst({ filter: 'bandpass', from: 2100 + random01(i * 9 + k) * 2600, q: 8, attack: 0.001, seconds: 0.05, gain: 0.1 + i * 0.1, delay: boom + 0.04 + random01(i * 5 + k) * 0.6, pan })
    }
  }
  // 最後の1つは遠ざからない。唸りが高くなりながら、部屋を満たす
  const fall = strike - incoming
  for (const [i, from] of [92, 97.5, 139].entries()) {
    tone({ type: 'sawtooth', from, to: from * 4.6, attack: fall * 0.96, hold: fall, seconds: fall + 0.04, gain: 0.34 - i * 0.06, delay: incoming, pan: pan * (1 - i * 0.4), lowpass: 3600 })
  }
  burst({ filter: 'bandpass', from: 300, to: 3400, q: 0.5, attack: fall * 0.97, hold: fall, seconds: fall + 0.04, gain: 1, delay: incoming })
  // 弾けた瞬間に、すべてが潰れて聞こえなくなる
  burst({ filter: 'lowpass', from: 9000, to: 240, attack: 0.001, seconds: 1.1, gain: 1, delay: strike })
  burst({ filter: 'highpass', from: 2600, attack: 0.001, seconds: 0.5, gain: 0.8, delay: strike })
  tone({ from: 88, to: 18, attack: 0.001, seconds: 2, gain: 1, delay: strike })
  const rest = blackout - strike + 0.9
  for (const [i, from] of [3180, 3196, 6120].entries()) tone({ from, attack: 0.25, hold: rest - 1.2, seconds: rest, gain: SOUND.ringing * (i === 2 ? 0.4 : 1), delay: strike + 0.15 })
  // こもって聞こえる、燃える音と自分の鼓動
  burst({ filter: 'lowpass', from: 190, to: 240, attack: 1.2, hold: rest - 1, seconds: rest, gain: 0.5, delay: strike + 0.7 })
  for (let at = strike + 0.9, gap = 0.8; at < blackout + 0.8; at += gap, gap *= 1.12) heartbeat(graph, 0.65, at)
}

/** 緊急速報の知らせ。沈んでいく木の音。実在の速報や警報の音には似せない */
function ringBulletin({ tone }: Graph): void {
  for (const [i, from] of [622, 466, 622, 466, 349].entries()) {
    const seconds = i === 4 ? 1.5 : 0.34
    tone({ bus: 'tv', type: 'triangle', from, attack: 0.003, seconds, gain: SOUND.bulletin, delay: i * 0.25 })
    tone({ bus: 'tv', from: from * 3.01, attack: 0.002, seconds: seconds * 0.35, gain: SOUND.bulletin * 0.4, delay: i * 0.25 })
  }
}

/** 速報と同じ音が、わずかに狂っている。半音に満たないずれと、つまずくような間。最後の音だけ、沈み続ける */
function ringStrangeBulletin({ tone }: Graph): void {
  const notes = [[622, 1, 0], [466, 0.958, 0.27], [622, 1.034, 0.48], [466, 0.941, 0.83], [349, 0.972, 1.16]] as const
  for (const [i, [note, ratio, delay]] of notes.entries()) {
    const from = note * ratio
    const last = i === notes.length - 1
    const seconds = last ? 2.6 : 0.36
    tone({ bus: 'tv', type: 'triangle', from, to: last ? from * 0.84 : from * 0.992, attack: 0.003, seconds, gain: SOUND.bulletin, delay })
    // 倍音が合っていないので、うなる
    tone({ bus: 'tv', from: from * 2.93, to: last ? from * 2.5 : from * 2.93, attack: 0.002, seconds: seconds * 0.4, gain: SOUND.bulletin * 0.4, delay })
  }
}

/** 放送終了のテスト信号。strange なら、音の高さが少しずつ下がりながら揺れ、途中で一度、息をつくように途切れる */
function playTestTone({ tone }: Graph, strange: boolean): void {
  const gain = ON_AIR.sound.testTone / SOUND.relay
  if (!strange) {
    tone({ bus: 'tv', from: 1000, attack: 0.004, hold: 2.95, seconds: 3, gain })
    return
  }
  const pitches = [1000, 996, 1004, 989, 995, 976, 981, 952]
  for (const [i, from] of pitches.entries()) {
    const at = i * 0.42 + (i >= 5 ? 0.31 : 0)
    tone({ bus: 'tv', from, to: pitches[i + 1] ?? 870, attack: 0.012, hold: 0.41, seconds: 0.43, gain, delay: at })
    tone({ bus: 'tv', from: from * 1.0065, attack: 0.05, hold: 0.38, seconds: 0.43, gain: gain * 0.5, delay: at })
  }
}

const CHIMES: Readonly<Record<ChimeKind, (graph: Graph, strange: boolean) => void>> = {
  bulletin: (graph, strange) => (strange ? ringStrangeBulletin : ringBulletin)(graph),
  testTone: playTestTone,
}

/** 変な緊急速報。見逃したときに、狂ったチャイムが鳴る */
const STRANGE_BULLETINS: ReadonlySet<string> = new Set(['ANM-61', 'ANM-62', 'ANM-63'])

/** node の音を、seconds の間だけ断つ。断っている間にもう一度呼ぶと、そこから数え直す */
function cutSound({ context }: Graph, { gain }: GainNode, seconds: number): void {
  const now = context.currentTime
  gain.cancelScheduledValues(now)
  gain.setTargetAtTime(0, now, 0.0012)
  gain.setValueAtTime(0, now + Math.max(seconds - 0.004, 0.02))
  gain.linearRampToValueAtTime(1, now + Math.max(seconds, 0.03))
}

/** 青い画面。途切れる音に始まり、文が書き換わる瞬間に跳ねる。 */
function playBlueScreen({ tone, burst }: Graph): void {
  const { turn } = TIMELINE.blueScreen
  const gain = SOUND.blueJolt
  burst({ filter: 'highpass', from: 2200, attack: 0.001, seconds: 0.09, gain: gain * 0.5 })
  tone({ type: 'square', from: 1020, attack: 0.002, seconds: 0.16, gain: gain * 0.1, lowpass: 3000 })
  tone({ type: 'sawtooth', from: 61, to: 47, attack: 0.002, seconds: 0.9, gain: gain * 0.7, delay: turn, lowpass: 700 })
  burst({ filter: 'bandpass', from: 1500, to: 340, q: 0.8, attack: 0.002, seconds: 0.4, gain: gain * 0.7, delay: turn })
}

/** 帰り道で捕まった瞬間に、目の前で弾ける音。at は、顔が届く時刻。pitch は、軋む和音の高さ */
function sting({ tone, burst }: Graph, at: number, seconds: number, pitch: number, gain = 1): void {
  burst({ filter: 'lowpass', from: 5200, to: 420, attack: 0.001, seconds: 0.5, gain: 1.25 * gain, delay: at })
  tone({ from: 150, to: 26, attack: 0.001, seconds: 0.9, gain: 1.5 * gain, delay: at })
  for (const [i, ratio] of [1, 1.059, 1.498, 2.12].entries()) tone({ type: 'sawtooth', from: pitch * ratio * 0.82, to: pitch * ratio * 1.25, attack: 0.02, hold: seconds * 0.8, seconds, gain: 0.3 * gain, delay: at, pan: [-0.6, 0.6, -0.3, 0.3][i], lowpass: 4200 })
  burst({ filter: 'bandpass', from: 1900, to: 4300, q: 1.4, attack: 0.03, hold: seconds * 0.8, seconds, gain: 0.6 * gain, delay: at })
}

/** すべてが途切れた後の、耳鳴り */
function ringOut({ tone }: Graph, at: number): void {
  tone({ from: 3150, to: 3120, attack: 0.05, seconds: 1.6, gain: 0.05, delay: at })
}

function playRoadBeast(graph: Graph): void {
  const { mouth, blackout } = TIMELINE.roadBeast
  growl(graph, { gain: 1, pitch: 92 }, mouth)
  sting(graph, mouth - 0.16, blackout - mouth + 0.16, 340)
  howl(graph, { gain: 1, pitch: 210, delay: mouth - 0.1 }, blackout - mouth + 0.1)
  for (let i = 0; i < 4; i++) crunch(graph, { gain: 0.9, pitch: 84 + i * 9, delay: blackout - 0.06 + i * 0.16 })
  ringOut(graph, blackout + 0.7)
}

function playRoadGiant(graph: Graph): void {
  const { tone, burst } = graph
  const { land } = TIMELINE.roadGiant
  // 空気が押し退けられて、落ちてくる
  burst({ filter: 'lowpass', from: 160, to: 1500, attack: land - 0.1, hold: land - 0.02, seconds: land + 0.06, gain: 1.5 })
  burst({ filter: 'bandpass', from: 380, to: 2600, q: 0.8, attack: land - 0.1, hold: land - 0.02, seconds: land + 0.06, gain: 0.8 })
  for (const from of [55, 58.4, 82]) tone({ type: 'sawtooth', from, to: from * 3.2, attack: land - 0.1, hold: land - 0.02, seconds: land + 0.05, gain: 0.34, lowpass: 1400 })
  tone({ from: 104, to: 17, attack: 0.001, seconds: 1.9, gain: 1.8, delay: land })
  burst({ filter: 'lowpass', from: 2600, to: 90, attack: 0.001, seconds: 1.6, gain: 1.7, delay: land })
  for (let i = 0; i < 12; i++) burst({ filter: 'bandpass', from: 500 + random01(i) * 1700, q: 3, attack: 0.001, seconds: 0.12, gain: 0.4, delay: land + 0.1 + i * 0.07, pan: random01(i * 3) * 1.6 - 0.8 })
  ringOut(graph, land + 0.9)
}

function playRoadBear(graph: Graph): void {
  const { tone, burst } = graph
  const { fall, claw, blackout } = TIMELINE.roadBear
  // 自販機が倒れ、ガラスと缶が散る
  tone({ from: 120, to: 30, attack: 0.001, seconds: 0.8, gain: 1.4, delay: fall - 0.02 })
  burst({ filter: 'lowpass', from: 4200, to: 300, attack: 0.001, seconds: 0.7, gain: 1.2, delay: fall - 0.02 })
  for (let i = 0; i < 16; i++) tone({ type: 'triangle', from: 1400 + random01(i) * 2800, to: 900 + random01(i) * 900, attack: 0.001, seconds: 0.09, gain: 0.16, delay: fall + i * 0.035, pan: random01(i * 7) * 1.6 - 0.8 })
  growl(graph, { gain: 1.5, pitch: 70, delay: 0.08 }, blackout - 0.1)
  sting(graph, claw - 0.28, blackout - claw + 0.26, 262)
  rakeClaws(graph, { gain: 1.3, pitch: 2600, delay: claw }, 0.24)
  tone({ from: 90, to: 24, attack: 0.001, seconds: 1, gain: 1.4, delay: blackout - 0.02 })
  resinBreath(graph, { gain: 0.8, pitch: 360, delay: blackout + 0.5 }, 1)
}

function playRoadNeedle(graph: Graph): void {
  const { tone, burst } = graph
  const { stop, drive, blackout } = TIMELINE.roadNeedle
  burst({ filter: 'bandpass', from: 900, to: 6200, q: 2, attack: stop - 0.02, seconds: stop + 0.05, gain: 1.2 })
  tone({ type: 'sawtooth', from: 620, to: 3100, attack: stop - 0.02, seconds: stop + 0.03, gain: 0.4, lowpass: 6000 })
  // 目の前で止まり、細く震え続ける
  sting(graph, stop, drive - stop, 520, 0.8)
  for (let at = stop; at < drive; at += 0.055) tone({ from: 4100 + random01(at * 9) * 260, attack: 0.001, seconds: 0.05, gain: 0.14, delay: at })
  for (let at = stop + 0.1; at < drive; at += 0.26) heartbeat(graph, 0.9, at)
  burst({ filter: 'bandpass', from: 2400, to: 320, q: 1.3, attack: 0.001, seconds: 0.2, gain: 1.4, delay: drive })
  tone({ from: 210, to: 38, attack: 0.001, seconds: 0.5, gain: 1.3, delay: drive + 0.02 })
  ringOut(graph, blackout + 0.15)
}

function playRoadTrain(graph: Graph): void {
  const { tone, burst } = graph
  const { hit } = TIMELINE.roadTrain
  // 警笛と、車輪の軋み
  for (const from of [311, 370, 466]) tone({ type: 'sawtooth', from, to: from * 1.04, attack: 0.02, hold: hit - 0.04, seconds: hit + 0.02, gain: 0.44, lowpass: 2600 })
  burst({ filter: 'lowpass', from: 420, to: 2600, attack: hit - 0.06, hold: hit - 0.02, seconds: hit + 0.04, gain: 1.6 })
  burst({ filter: 'bandpass', from: 3400, to: 5200, q: 7, attack: 0.25, hold: hit - 0.03, seconds: hit + 0.02, gain: 0.9 })
  for (let i = 0; i < 9; i++) burst({ filter: 'bandpass', from: 320, to: 170, q: 1.2, attack: 0.001, seconds: 0.09, gain: 0.4 + i * 0.1, delay: i * 0.13 })
  tone({ from: 140, to: 20, attack: 0.001, seconds: 1.4, gain: 1.8, delay: hit })
  burst({ filter: 'lowpass', from: 5200, to: 160, attack: 0.001, seconds: 1, gain: 1.7, delay: hit })
  ringOut(graph, hit + 0.8)
}

function playRoadRift(graph: Graph): void {
  const { tone, burst } = graph
  const { grab, blackout } = TIMELINE.roadRift
  burst({ filter: 'bandpass', from: 500, to: 2600, q: 1, attack: grab - 0.03, seconds: grab + 0.1, gain: 1.1 })
  for (let i = 0; i < 5; i++) wetStep(graph, 1, i * 3, grab - 0.05 + i * 0.04, (i - 2) * 0.35)
  sting(graph, grab, blackout - grab, 300)
  // 裂け目が、風ごと吸い込む
  burst({ filter: 'bandpass', from: 240, to: 1900, q: 0.7, attack: blackout - grab - 0.05, hold: blackout - grab, seconds: blackout - grab + 0.1, gain: 1.4, delay: grab })
  for (let i = 0; i < 6; i++) boneClick(graph, { gain: 0.8, pitch: 360 + random01(i) * 300, delay: blackout - 0.35 + i * 0.07, pan: random01(i * 5) - 0.5 })
  tone({ from: 88, to: 22, attack: 0.002, seconds: 1.2, gain: 1.4, delay: blackout })
  mutter(graph, { gain: 0.3, delay: blackout + 0.3, count: 7, pan: -0.4, seed: 87, pitch: 118 })
}

function playRoadPost(graph: Graph): void {
  const { tone } = graph
  const { grab, blackout } = TIMELINE.roadPost
  for (let i = 0; i < 3; i++) clackSlot(graph, { gain: 1, pitch: 760 - i * 90, delay: i * 0.05 })
  wetStep(graph, 1.1, 33, grab - 0.03)
  sting(graph, grab, blackout - grab, 380)
  strainResin(graph, { gain: 0.8, pitch: 210, delay: grab + 0.3 })
  clackSlot(graph, { gain: 1.4, pitch: 420, delay: blackout })
  tone({ from: 120, to: 30, attack: 0.001, seconds: 0.9, gain: 1.4, delay: blackout })
  for (let i = 0; i < 4; i++) dripOnFloor(graph, 0.5, i * 5, blackout + 0.4 + i * 0.34)
}

function playRoadMirror(graph: Graph): void {
  const { tone } = graph
  const { turn, close, blackout } = TIMELINE.roadMirror
  // 振り返るまでの、短い無音
  breatheBehind(graph, 0.9)
  sting(graph, turn + 0.02, blackout - turn - 0.04, 430)
  for (const [i, from] of [620, 655, 988].entries()) tone({ type: 'sawtooth', from, to: from * 1.5, attack: 0.1, hold: blackout - turn - 0.2, seconds: blackout - turn - 0.1, gain: 0.26, delay: turn + 0.14, pan: i - 1, lowpass: 5200 })
  for (let i = 0; i < 4; i++) boneClick(graph, { gain: 0.7, pitch: 300 + i * 60, delay: close - 0.2 + i * 0.05 })
  tone({ from: 92, to: 26, attack: 0.001, seconds: 1, gain: 1.4, delay: blackout })
  breatheBehind(graph, 0.5, blackout + 0.6)
}

/** 結末ごとの効果音。 */
const ENDING_SOUNDS: Readonly<Record<Ending, (graph: Graph) => void>> = {
  windowIntruder: playWindowIntruder,
  windowPeeper: playWindowPeeper,
  doorIntruder: playDoorIntruder,
  longNeck: playLongNeck,
  tvLoop: playTvLoop,
  windowFace: playWindowFace,
  doorKnocker: playDoorKnocker,
  wallEyes: playWallEyes,
  signWorker: playSignWorker,
  lastTrain: playLastTrain,
  skyFall: playSkyFall,
  roomFire: playRoomFire,
  sealedFace: playSealedFace,
  drainHair: playDrainHair,
  heartGrip: playHeartGrip,
  mannequins: playMannequins,
  flatline: playFlatline,
  skyEye: playSkyEye,
  resuscitation: playResuscitation,
  cupboard: playCupboard,
  darkEyes: playDarkEyes,
  bearBurst: playBearBurst,
  abduction: playAbduction,
  spiritedAway: playSpiritedAway,
  capybaraFlood: playCapybaraFlood,
  drowned: playDrowned,
  airRaid: playAirRaid,
  roadBeast: playRoadBeast,
  roadGiant: playRoadGiant,
  roadBear: playRoadBear,
  roadNeedle: playRoadNeedle,
  roadTrain: playRoadTrain,
  roadRift: playRoadRift,
  roadPost: playRoadPost,
  roadMirror: playRoadMirror,
  erosion: playErosionEnd,
  mistakes: playMistakesEnd,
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
  let nextCough = 0
  let nextMew = 0
  let nextRustle = 0
  let nextShuffle = 0
  let nextRub = 0
  let nextClack = 0
  let nextDrum = 0
  let nextSlosh = 0
  let nextPull = 0
  let lastPeek = -1
  let lastNeedle = -1
  let lastClaw = -1
  let lastWade = -1
  let lastFlight = -1
  let lastBite = -1
  let lastGust = -1
  let lastCard = -1
  let lastShade = -1
  /** 窓の下の道の出来事ごとの、最後に鳴らした回 */
  const lastYard = new Map<YardEvent, number>()
  let lastAsk = -1
  let lastNotice = -1
  let lastReflection = 0
  let nextChew = 0
  let lastCall = -1
  let nextSqueak = 0
  let lastStep = -1
  let lastEye = -1
  let lastDrip = -1
  let lastBedBreath = -1
  let cueEffects = ''
  let cueSeconds = 0
  /** ANM-96: 前のフレームでの、貼りついた神が映ってからの秒数 */
  let clingBefore = 0
  /** 読み上げを読み込んだ枠 */
  let voiced: readonly Slot[] = []
  /** 緊急速報の知らせを鳴らし終えたか */
  let alerted = false
  /** テレビの音は、番組の場面が替わると止まる。替わった後に鳴らすため、次の update の終わりまで待たせる */
  let waiting: (() => void)[] = []
  let tunedLook = LIVE_LOOK.on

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
  const updateRelay = (g: Graph, time: number, frame: BroadcastFrame, airing: boolean): void => {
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

    // 緊急ニュースの始まりでも、速報と同じ音が鳴る。現れた瞬間を逃したら、途中からは鳴らさない
    const alert = frame.interlude || frame.commentary ? null : frame.urgent ? frame.slotSeconds : (frame.bulletin?.seconds ?? null)
    if (airing && alert !== null && !alerted && alert < 0.5) ringBulletin(g)
    if (airing) alerted = alert !== null

    // スタジオだけが映っている間は、現場の空気の音を切る
    const look = LIVE_LOOK.on ? 1 : 0
    const studioMic = (open: number): void => glide(g, g.studioAir.gain, onAir ? open * look : 0, 0.05)
    if (frame.interlude || frame.commentary || frame.cut.studio) {
      // タイトルが画面を覆っている間は、音楽だけにする
      studioMic(interlude && cardLevel(interlude) > 0.5 ? 0 : 1)
      for (const { gain } of [g.field, g.micWind, g.murmur]) glide(g, gain, 0, 0.05)
      return
    }
    // ワイプにキャスターが出ている間は、スタジオのマイクも開いている
    studioMic(frame.presented ? 0.5 : 0.18)
    // 貼りつく音は、捜索の映像に替わるたびに鳴る。異変の経過ではなく、カットの経過に合わせる
    const { cut } = frame
    const cling = onAir && effects.video === 'clingingGod' && cut.camera === 0 && cut.insert === null ? clingSeconds(cut, effectSeconds) : -9
    const { bell } = ANOMALY_TIMING.cling
    if (airing && cling >= 0 && cling < 0.5 && clingBefore < 0) playCling(g)
    if (airing && cling >= bell && clingBefore < bell && clingBefore >= 0) ringBell(g, { gain: 0.5, bus: 'tv' })
    clingBefore = cling
    const [frequency, level] = FIELD_AMBIENCE[frame.news.scene]
    const { crowdFreeze } = ANOMALY_TIMING
    let presence = onAir ? level : 0
    if (effects.video === 'frozenCrowd' && effectSeconds >= crowdFreeze) presence = 0
    if (effects.video === 'midnightSun') presence *= 0.4
    glide(g, g.fieldTone.frequency, frequency, 0.05)
    glide(g, g.field.gain, presence * SOUND.fieldAmbience, 0.05)
    // 差し込み映像は別の場所で撮ってあるので、現場の風とざわめきは入らない
    const { wind = 0, murmur = 0 } = MIC_AIR[frame.news.scene] ?? {}
    const live = presence > 0 && cut.insert === null ? look : 0
    // 吹いてはやむ。強い風ほど、音が割れる
    const gust = Math.max(0, 0.34 + 0.4 * Math.sin(time * 0.53) + 0.3 * Math.sin(time * 1.27 + 2) + 0.22 * Math.sin(time * 3.1 + 1))
    glide(g, g.micWind.gain, live * wind * ON_AIR.sound.wind * gust ** 1.6, 0.06)
    glide(g, g.micWindTone.frequency, 240 + 260 * gust, 0.08)
    glide(g, g.murmur.gain, live * murmur * ON_AIR.sound.murmur * (0.85 + 0.15 * Math.sin(time * 0.37)), 0.1)
  }

  /** いまの枠と次の枠で流れうる読み上げを、先に読み込んでおく */
  const prepareVoices = (g: Graph, { program, slotIndex }: Readonly<GameState>): void => {
    const slots = program.slice(slotIndex, slotIndex + 2)
    if (slots.length === voiced.length && slots.every((slot, i) => slot === voiced[i])) return
    voiced = slots
    const room = [NEIGHBOR_LINE, LOUDSPEAKER_LINE].map((text) => clipOf('room', text)).filter((clip) => clip !== null)
    g.voices.prepare([...room, ...slots.flatMap(clipsOf)])
  }

  const updateTv = (g: Graph, time: number, atmosphere: Atmosphere, frame: BroadcastFrame): void => {
    const { effects, effectSeconds, interlude } = frame
    const effect = effects.audio ?? null
    const distorted = effect === 'distortedAudio'
    const onAir = atmosphere.signal === 'on'
    glide(g, g.tv.gain, 1 - atmosphere.muffle * 0.8, 0.1)
    glide(g, g.ambience.gain, atmosphere.deafened ? 0 : 1, 0.004)
    glide(g, g.echo.gain, atmosphere.deafened ? 0 : SOUND.echo, 0.004)
    // タイトルが画面を覆っている間、キャスターは映らず声も入らない
    const carded = interlude !== null && cardLevel(interlude) > 0.5
    const normal = onAir && !carded && !isVoiceReplaced(effect, effectSeconds)
    // 別の音に差し替わっている間も、声は裏で進めておく。口の動きとずれないようにするため
    g.voices.follow(onAir ? frame.speech : null, distorted)
    glide(g, g.voice.gain, normal ? SOUND.voice : 0)
    glide(g, g.warped.gain, onAir && distorted ? 1 : 0)
    glide(g, g.twinVoice.gain, normal && effects.anchor === 'twinAnchor' ? SOUND.twinVoice : 0, 0.05)

    // 画面のメーターが振れた瞬間にだけ鳴る。逆再生らしく、膨らんでから断ち切る
    const bars = onAir && distorted ? audioMeter(time, effect, effectSeconds) : []
    const peak = bars.length > 0 ? bars.reduce((sum, bar) => sum + bar, 0) / bars.length : 0
    const swell = 0.45 + 0.55 * ((time * 3.3) % 1) ** 2
    glide(g, g.distortion.gain, peak * swell * SOUND.distortion, 0.006)
    glide(g, g.reversed.frequency, 52 + random01(Math.floor(time * 3.3)) * 70 + ((time * 3.3) % 1) * 40, 0.02)
    glide(g, g.drone.gain, atmosphere.signal === 'blue' ? SOUND.blueHum : peak > 0 ? SOUND.drone : 0, 0.02)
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

  /** raid は、三日目の最後の緊急ニュースで、窓の外のサイレンが高まった度合い（0〜1） */
  const updateRoom = (g: Graph, time: number, state: Readonly<GameState>, raid: number, outside: boolean, hushed: boolean): void => {
    const now = g.context.currentTime
    const { haunts } = state.damage
    const over = state.phase === 'gameover' || state.phase === 'cleared'
    // 誰もいなくなった町では、遠くの車の音まで消える（ANM-52）
    glide(g, g.night.gain, outside && !hushed ? SOUND.night : 0, 0.35)
    glide(g, g.wind.gain, hushed ? 0.03 : 0.32 + 0.24 * Math.sin(time * 0.31) + 0.14 * Math.sin(time * 0.83), 0.4)
    glide(g, g.windTone.frequency, 430 + 120 * Math.sin(time * 0.23), 0.5)
    glide(g, g.fridge.gain, outside ? 0 : SOUND.fridge, 0.2)
    const has = (haunt: HauntId): boolean => !over && haunts.some(({ outcome }) => outcome.haunt === haunt)
    glide(g, g.room.gain, outside ? 0 : SOUND.roomTone * (over ? 0.4 : 1), outside ? 0.2 : 0.5)
    glide(g, g.hum.gain, has('surroundHum') && !outside ? SOUND.surroundHum * (0.7 + 0.3 * Math.sin(time * 0.8)) : 0, 0.4)
    // 風に乗って聞こえたり消えたりする遠いサイレン
    const sirenLevel = hasOmen(state.damage, 'siren') ? SOUND.riverSiren : hasOmen(state.damage, 'fire') ? 1 : 0
    glide(g, g.siren.gain, over ? 0 : SOUND.siren * Math.max(sirenLevel, raid * SOUND.raidSiren) * (0.6 + 0.4 * Math.sin(time * 0.35)), 0.8)
    glide(g, g.sirenTone.frequency, 430 + 110 * Math.sin(time * 0.75), 0.05)

    glide(g, g.rain.gain, has('windowRain') && !outside ? SOUND.windowRain * (0.8 + 0.2 * Math.sin(time * 0.6)) : 0, 1.2)
    glide(g, g.crowd.gain, !over && hasOmen(state.damage, 'crowded') ? SOUND.crowd * (0.75 + 0.25 * Math.sin(time * 0.4)) : 0, 1)

    if (state.phase === 'dying' || over || outside) return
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
    for (const { event, age } of [
      ...state.damage.scars.map(({ outcome, age }) => ({ event: outcome.omen, age })),
      ...haunts.map(({ outcome, age }) => ({ event: outcome.haunt, age })),
    ]) {
      if (!isYardEvent(event)) continue
      const beat = yardBeat(event, age)
      const former = lastYard.get(event)
      // 部屋へ戻ってきたときは、数だけを合わせて、鳴らさない
      if (beat > (former ?? (age < 1 ? 0 : beat))) playYard(g, event, beat)
      lastYard.set(event, beat)
    }
    const asked = state.damage.scars.find(({ outcome }) => outcome.omen === 'neighborCall')
    if (asked) {
      const index = Math.floor((asked.age - TIMELINE.neighborCall.voice) / ESCALATION.neighborEvery)
      if (index > lastAsk && (index === 0 || lastAsk >= 0)) askName(g, SOUND.neighborVoice * (index === 0 ? 1.7 : 1), index)
      lastAsk = index
    }
    const announced = haunts.find(({ outcome }) => outcome.haunt === 'loudspeaker')
    if (announced) {
      const index = Math.floor((announced.age - TIMELINE.loudspeaker.chime) / ESCALATION.speakerEvery)
      if (index > lastNotice && (index === 0 || lastNotice >= 0)) announceAddress(g, SOUND.loudspeaker * (index === 0 ? 1.3 : 0.7), index % 2 === 0)
      lastNotice = index
    }
    const mirrored = haunts.find(({ outcome }) => outcome.haunt === 'mirrorGuest')
    if (mirrored) {
      // 初めの一度は playHaunt が鳴らす。その後は、画面が落ちるたびに鳴る
      const index = reflectionTurn(mirrored.age)
      if (index > lastReflection && index > 0) {
        click(g, 0, SOUND.mirrored)
        g.tone({ from: 64, to: 40, attack: 0.02, seconds: 1, gain: SOUND.mirrored * 0.9 })
        click(g, ESCALATION.mirrorSeconds, SOUND.mirrored * 0.8)
      }
      lastReflection = index
    }
    if (hasOmen(state.damage, 'laughter')) {
      // 発生した瞬間の笑い声は playOmen が鳴らす
      if (nextLaugh === 0) nextLaugh = now + 12
      else if (now >= nextLaugh) {
        for (let i = 0; i < 3; i++) laugh(g, { gain: SOUND.laughter, pitch: 170 + Math.random() * 190, delay: i * 0.3, pan: 0.65, lowpass: 800 })
        nextLaugh = now + 11 + Math.random() * 9
      }
    }
    if (hasOmen(state.damage, 'cough')) {
      // 明かりの消えた街に残った、1人の咳
      if (nextCough === 0) nextCough = now + 13
      else if (now >= nextCough) {
        cough(g, { gain: SOUND.cough, pitch: 100 + Math.random() * 60, pan: 0.6 })
        nextCough = now + 12 + Math.random() * 12
      }
    }
    if (hasOmen(state.damage, 'flyingTown')) {
      // room.ts で、近くの家が窓の外を横切るたびに鳴る
      const age = state.damage.scars.find(({ outcome }) => outcome.omen === 'flyingTown')?.age ?? 0
      const index = Math.floor((age - TIMELINE.flyingTown) / ESCALATION.flightEvery)
      if (lastFlight >= 0 && index > lastFlight) {
        howl(g, { gain: SOUND.flight, pitch: 300, pan: 0.6 }, 4.4)
        for (const [i, delay] of [1.2, 2.4].entries()) creakDoor(g, { gain: SOUND.flight, pitch: 160 + i * 25, delay, pan: 0.7 - i * 0.2 }, 0.9)
      }
      lastFlight = index
    }
    if (hasOmen(state.damage, 'gnawed')) {
      // 初めの一口は playOmen が鳴らす。跡が増えるときは大きく、その間は、遠くで噛み続ける
      const count = Math.ceil(gnawCount(state.damage.scars.find(({ outcome }) => outcome.omen === 'gnawed')?.age ?? 0))
      const bitten = lastBite >= 1 && count > lastBite
      if (nextChew === 0) nextChew = now + 9
      if (bitten || now >= nextChew) {
        const gain = SOUND.gnaw * (bitten ? 2.4 : 0.6 + Math.random() * 0.4)
        for (let i = 0; i < 3; i++) crunch(g, { gain: gain * (1 - i * 0.2), pitch: 78 + Math.random() * 14, delay: i * 0.8, pan: 0.6 })
        nextChew = now + 9 + Math.random() * 10
      }
      lastBite = count
    }
    const blowing = haunts.find(({ outcome }) => outcome.haunt === 'stormRoom')
    if (blowing) {
      // 初めの一度は playHaunt が鳴らす。その後は、部屋が揺れるたびに鳴る
      const { index } = stormGust(blowing.age)
      if (lastGust >= 0 && index > lastGust) {
        howl(g, { gain: SOUND.gust, pitch: 340 + random01(index) * 90, pan: 0.5 }, 4)
        creakDoor(g, { gain: SOUND.gust * 0.7, pitch: 112, delay: 1.1, pan: -0.3 }, 0.9)
      }
      lastGust = index
    }
    const posted = haunts.find(({ outcome }) => outcome.haunt === 'postcards')
    if (posted) {
      // 初めに溢れる分は playHaunt が鳴らす。その後は、1枚届くたびに鳴る
      const count = cardCount(posted.age)
      if (lastCard >= ESCALATION.cardFirst && count > lastCard) {
        clackSlot(g, { gain: SOUND.postcard, pitch: 600 + Math.random() * 60, pan: 0.1 })
        dropCard(g, { gain: SOUND.postcard, delay: 0.05, pan: 0.15 })
      }
      lastCard = count
    }
    const shaded = haunts.find(({ outcome }) => outcome.haunt === 'wallShadows')
    if (shaded) {
      // 初めの3人は playHaunt が鳴らす。その後は、灯が瞬くたびに鳴る
      const { count } = shadowCount(shaded.age)
      if (lastShade >= TIMELINE.wallShadows.flickers.length && count > lastShade) buzzBulb(g, SOUND.bulb)
      lastShade = count
    }
    if (has('mewing')) {
      // 発生した瞬間の鳴き声は playHaunt が鳴らす
      if (nextMew === 0) nextMew = now + 14
      else if (now >= nextMew) {
        mew(g, { gain: SOUND.mew * 0.42, pitch: 164 + Math.random() * 20, pan: Math.random() * 0.4 - 0.1 })
        nextMew = now + 13 + Math.random() * 12
      }
    }
    if (has('cabbage')) {
      // 発生した瞬間の音は playHaunt が鳴らす
      if (nextRustle === 0) nextRustle = now + 12
      else if (now >= nextRustle) {
        rustle(g, { gain: SOUND.cabbage, pitch: 760 + Math.random() * 140, pan: -0.7 })
        nextRustle = now + 11 + Math.random() * 10
      }
    }
    if (has('shelfFace')) {
      // 発生した瞬間の音は playHaunt が鳴らす
      if (nextShuffle === 0) nextShuffle = now + 15
      else if (now >= nextShuffle) {
        shuffleBooks(g, { gain: SOUND.shelf, pitch: 1250 + Math.random() * 350, pan: -0.2 })
        nextShuffle = now + 14 + Math.random() * 12
      }
    }
    if (has('wallHands')) {
      // 発生した瞬間の音は playHaunt が鳴らす
      if (nextRub === 0) nextRub = now + 11
      else if (now >= nextRub) {
        rubWall(g, SOUND.wallHands, Math.random() * 100, 0, -0.35)
        nextRub = now + 9 + Math.random() * 11
      }
    }
    if (has('slotArm')) {
      // 発生した瞬間の音は playHaunt が鳴らす
      if (nextClack === 0) nextClack = now + 14
      else if (now >= nextClack) {
        clackSlot(g, { gain: SOUND.mailSlot, pitch: 590 + Math.random() * 70, pan: 0.1 })
        nextClack = now + 11 + Math.random() * 13
      }
    }
    if (has('bentoFingers')) {
      // 発生した瞬間の音は playHaunt が鳴らす
      if (nextDrum === 0) nextDrum = now + 12
      else if (now >= nextDrum) {
        drumFingers(g, { gain: SOUND.fingertip, pitch: 540 + Math.random() * 90, pan: 0.45 })
        nextDrum = now + 10 + Math.random() * 12
      }
    }
    if (has('foggedWindow')) {
      // 発生した瞬間の音は playHaunt が鳴らす
      if (nextSqueak === 0) nextSqueak = now + 15
      else if (now >= nextSqueak) {
        for (let i = 0; i < 3; i++) rubGlass(g, { gain: SOUND.wetGlass, pitch: 800 + Math.random() * 360, delay: i * 0.31, pan: 0.6 })
        nextSqueak = now + 13 + Math.random() * 13
      }
    }
    if (has('speakerDrum')) {
      // 発生した瞬間の音は playHaunt が鳴らす
      if (nextSlosh === 0) nextSlosh = now + 9
      else if (now >= nextSlosh) {
        sloshDrum(g, { gain: SOUND.drumWater, pitch: 340 + Math.random() * 80, pan: 0.5 }, 0.8)
        nextSlosh = now + 7 + Math.random() * 9
      }
    }
    if (has('curtain')) {
      // 発生した瞬間の音は playHaunt が鳴らす
      if (nextPull === 0) nextPull = now + 13
      else if (now >= nextPull) {
        pullCloth(g, { gain: SOUND.curtain, pitch: 380 + Math.random() * 160, pan: 0.6 }, 0.8)
        nextPull = now + 10 + Math.random() * 12
      }
    }
    const cracked = haunts.find(({ outcome }) => outcome.haunt === 'airCrack')
    if (cracked) {
      // 初めの一度は playHaunt が鳴らす。その後は、haunting.ts の指が縁を掴み直すたびに鳴る
      const { index } = crackPeek(cracked.age)
      if (lastPeek >= 0 && index > lastPeek) gripEdge(g, { gain: SOUND.airCrack, pan: -0.45 })
      lastPeek = index
    }
    const pierced = haunts.find(({ outcome }) => outcome.haunt === 'needleCeiling')
    if (pierced) {
      // haunting.ts で針が1本落ちるたびに、刺さる時刻に合わせて鳴る
      const { count } = needleDrop(pierced.age)
      if (lastNeedle >= 0 && count > lastNeedle) {
        splitAir(g, { gain: SOUND.needle, pitch: 1100 })
        tinkNeedle(g, { gain: SOUND.needle * 1.6, pitch: 1900 + random01(count) * 500, delay: 0.66, pan: count <= 3 ? 0.3 : -0.1 })
      }
      lastNeedle = count
    }
    const waders = haunts.find(({ outcome }) => outcome.haunt === 'waders')
    if (waders) {
      // 初めの2回は playHaunt が鳴らす。その後は、街灯が瞬く前に歩き、瞬くと止まる
      const count = wadersNear(waders.age + WADE_SECONDS).count
      if (lastWade >= TIMELINE.waders.flickers.length && count > lastWade) wadeUp(g, SOUND.waders, WADE_SECONDS, count * 31)
      lastWade = count
    }
    const clawed = haunts.find(({ outcome }) => outcome.haunt === 'clawWall')
    if (clawed) {
      // 初めの4回は playHaunt が鳴らす。その後は、haunting.ts で爪の跡が増えるたびに鳴る
      const count = Math.ceil(clawStrokes(clawed.age))
      if (lastClaw >= TIMELINE.clawWall.swipes.length && count > lastClaw) rakeClaws(g, { gain: SOUND.claw, pitch: 1250 + random01(count) * 300, pan: 0.75 }, 0.42)
      lastClaw = count
    }
    const calling = haunts.find(({ outcome }) => outcome.haunt === 'intercom')
    if (calling) {
      // 初めの一度は playHaunt が鳴らす。その後は、haunting.ts の画面が点くたびに鳴る
      const { index } = intercomCall(calling.age)
      if (lastCall >= 0 && index > lastCall) {
        ringDoorbell(g, { gain: SOUND.doorChime, pan: -0.15 })
        lineNoise(g, { gain: SOUND.doorChime * 0.5, pitch: 1500, delay: 0.4, pan: -0.15 }, 3)
      }
      lastCall = index
    }
    const rolling = haunts.find(({ outcome }) => outcome.haunt === 'eyeballs')
    if (rolling) {
      // haunting.ts で目玉が1つ増えるたびに鳴る
      const eye = eyeballCount(rolling.age)
      if (lastEye >= 0 && eye > lastEye) rollBall(g, { gain: SOUND.eyeball, pitch: 430 + random01(eye) * 90 })
      lastEye = eye
    }
    const climbing = haunts.find(({ outcome }) => outcome.haunt === 'footprints')
    if (climbing) {
      // 壁を登る間の足音は playHaunt が鳴らす。天井へ移った後は、haunting.ts の跡が1つ増えるたびに鳴る
      const step = footprintCount(climbing.age)
      if (lastStep >= 0 && step > lastStep && step > ESCALATION.climbSteps && step <= ESCALATION.climbSteps + ESCALATION.creepSteps) wetStep(g, SOUND.footstep, step)
      lastStep = step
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

  const chimeSoon = (g: Graph, kind: ChimeKind, strange: boolean): void => void waiting.push(() => CHIMES[kind](g, strange))

  /** 見逃した瞬間。部屋とテレビの音が一瞬途切れ、結果の音だけが残る */
  const answerMiss = (g: Graph, { misses }: Readonly<GameState>): void => {
    if (LIVE_LOOK.on) cutSound(g, g.hush, ON_AIR.sound.missedDrop)
    if (STRANGE_BULLETINS.has(misses.at(-1)?.id ?? '')) chimeSoon(g, 'bulletin', true)
  }

  return {
    update(elapsedSeconds, state, atmosphere, frame) {
      if (!graph) return
      prepareVoices(graph, state)
      if (graph.context.state !== 'running') return
      const time = Math.max(elapsedSeconds, 0)
      tuneSpeech(frame.speech, time)
      if (tunedLook !== LIVE_LOOK.on) {
        tunedLook = LIVE_LOOK.on
        graph.tuneSpeaker(tunedLook)
      }
      updateRelay(graph, time, frame, state.phase === 'airing' || state.phase === 'checking' || state.phase === 'resolved')
      updateTv(graph, time, atmosphere, frame)
      updateIntrusion(graph, time, state, frame)
      const urgentSeconds = !frame.interlude && !frame.commentary && frame.urgent && frame.signal === 'on' ? frame.slotSeconds : 0
      updateRoom(graph, time, state, smooth(8, 34, urgentSeconds), atmosphere.outside, atmosphere.outside && atmosphere.traces['ANM-52'] !== undefined)
      for (const play of waiting) play()
      waiting = []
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
          nextCough = 0
          nextMew = 0
          nextRustle = 0
          nextShuffle = 0
          nextRub = 0
          nextClack = 0
          nextDrum = 0
          nextSlosh = 0
          nextPull = 0
          lastPeek = -1
          lastNeedle = -1
          lastClaw = -1
          lastWade = -1
          lastFlight = -1
          lastBite = -1
          lastGust = -1
          lastCard = -1
          lastShade = -1
          lastYard.clear()
          lastAsk = -1
          lastNotice = -1
          lastReflection = 0
          nextChew = 0
          lastCall = -1
          nextSqueak = 0
          lastStep = -1
          lastEye = -1
          lastDrip = -1
          lastBedBreath = -1
          alerted = false
          break
        case 'daybreak':
          // 遠い鐘のような一打ち
          tone({ from: 65, to: 49, seconds: 2.6, gain: 0.5 })
          tone({ type: 'triangle', from: 196, to: 194, attack: 0.02, seconds: 2.2, gain: 0.09, lowpass: 700 })
          break
        case 'walk':
          leaveStore(graph)
          break
        case 'home':
          playHome(graph)
          break
        case 'indoors':
          closeFrontDoor(graph)
          break
        case 'supper':
          putSupperDown(graph)
          break
        case 'seated':
          takeSeat(graph)
          break
        case 'checking':
          // 合っていても間違っていても同じ音。答えを先に知らせない
          for (const delay of [0, 0.16]) tone({ type: 'triangle', from: 660, attack: 0.004, seconds: 0.12, gain: 0.12, delay })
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
          answerMiss(graph, state)
          break
        case 'erode':
          burst({ filter: 'bandpass', from: 300, to: 2400, q: 2, attack: 1, seconds: 1.15, gain: 0.45 })
          tone({ type: 'sawtooth', from: 73, to: 55, delay: 1.05, seconds: 1.8, gain: 0.4, lowpass: 500 })
          tone({ type: 'sawtooth', from: 77.5, to: 58, delay: 1.05, seconds: 1.8, gain: 0.4, lowpass: 500 })
          if (state.lastOutcome?.kind === 'player_erode') playHaunt(graph, state.lastOutcome.haunt)
          answerMiss(graph, state)
          break
        case 'dying':
          graph.stopEffects()
          if (state.ending) ENDING_SOUNDS[state.ending](graph)
          break
        case 'finished':
          for (const [i, from] of [392, 330, 262].entries()) tone({ from, seconds: 1.8, gain: 0.1, delay: i * 0.45 })
          // 放送が終わると、テスト信号だけが残る。何かを見逃した夜は、その音が狂っている
          chimeSoon(graph, 'testTone', state.damage.scars.length + state.damage.haunts.length > 0)
          break
        case 'sleep':
          playSleep(graph)
          break
        case 'blue':
          playBlueScreen(graph)
          break
      }
    },
    triggerAudioDrop(seconds, everything = true) {
      if (graph) cutSound(graph, everything ? graph.silence : graph.hush, seconds)
    },
    triggerChime(kind, strange) {
      if (graph) chimeSoon(graph, kind, strange)
    },
    breakUp({ intensity, freeze, burst, lag }) {
      if (!graph) return
      const now = graph.context.currentTime
      const { gain } = graph.line
      const { delayTime } = graph.lag
      gain.cancelScheduledValues(now)
      delayTime.cancelScheduledValues(now)
      // 絵が崩れている間は細かく途切れ、止まっている間は聞こえない
      const resume = now + burst + freeze
      for (let at = now, open = false; at < now + burst; at += 0.018 + Math.random() * 0.03, open = !open) gain.setValueAtTime(open ? 1 : 1 - intensity, at)
      gain.setValueAtTime(intensity > 0.4 ? 0 : 1 - intensity, now + burst)
      delayTime.setValueAtTime(lag, now + burst + 0.01)
      gain.setValueAtTime(1, resume)
      // 遅れを取り戻す所は、一瞬だけ途切れる
      const caught = resume + ON_AIR.glitch.lagSeconds
      gain.setValueAtTime(0, caught)
      delayTime.setValueAtTime(0, caught + 0.01)
      gain.setValueAtTime(1, caught + 0.03)
      // 符号の壊れた音が、小さく弾ける
      const count = Math.round(3 + intensity * 7)
      for (let i = 0; i < count; i++) {
        const delay = (i / count) * (burst + freeze) * (0.7 + Math.random() * 0.3)
        graph.burst({ bus: 'tv', filter: 'bandpass', from: 900 + Math.random() * 2800, q: 3, attack: 0.001, seconds: 0.03, gain: 0.5 * intensity, delay })
      }
    },
    step(footing, pace, index) {
      if (graph) ownStep(graph, footing, pace, index)
    },
    trace({ kind, pan, level }) {
      if (!graph) return
      const seed = Math.random() * 90
      if (kind === 'wetStep') {
        wetStep(graph, SOUND.waders * 2 * level, seed, 0, pan)
        dripOnFloor(graph, SOUND.drip * 0.3 * level, seed, 0.4)
      } else if (kind === 'chew') for (let i = 0; i < 2; i++) crunch(graph, { gain: SOUND.gnaw * 2.6 * level, pitch: 76 + seed * 0.2, delay: i * 0.75, pan })
      else if (kind === 'step') hardStep(graph, { gain: SOUND.footstep * 0.9 * level, pitch: 150 + seed, pan })
      else if (kind === 'breath') breatheBehind(graph, SOUND.breath * 0.7 * level)
      else if (kind === 'roll') {
        wetStep(graph, SOUND.footstep * 0.7 * level, seed, 0, pan)
        rollBall(graph, { gain: SOUND.eyeball * 1.3 * level, pitch: 210, delay: 0.24, pan })
      } else if (kind === 'creak') creakDoor(graph, { gain: 0.42 * level, pitch: 150 + seed, pan }, 0.9)
      else if (kind === 'drip') dripOnFloor(graph, SOUND.drip * 0.9 * level, seed)
      else if (kind === 'stone') {
        // 石の底が、舗装の上をずれる
        graph.burst({ filter: 'bandpass', from: 420, to: 300, q: 1.6, attack: 0.08, seconds: 0.62, gain: 0.3 * level, pan })
        graph.burst({ filter: 'bandpass', from: 1500, to: 900, q: 3, attack: 0.02, seconds: 0.5, gain: 0.1 * level, pan })
        graph.tone({ from: 92, to: 60, attack: 0.002, seconds: 0.14, gain: 0.34 * level, delay: 0.56, pan })
      } else if (kind === 'flutter') {
        // 何十羽もの羽が、同時に擦れる
        for (let i = 0; i < 6; i++) graph.burst({ filter: 'bandpass', from: 1500 + random01(seed + i) * 1700, q: 1.4, attack: 0.004, seconds: 0.05, gain: 0.13 * level, delay: i * 0.013, pan: pan * 0.4 + (random01(seed + i * 3) - 0.5) })
      } else if (kind === 'gust') {
        // 渦の壁の風。低いうなりと、砂の擦れる音
        graph.burst({ filter: 'lowpass', from: 260, to: 480, attack: 0.5, seconds: 1.7, gain: 0.62 * level, pan })
        graph.burst({ filter: 'bandpass', from: 1700 + seed * 8, to: 900, q: 0.8, attack: 0.4, seconds: 1.4, gain: 0.12 * level, pan: -pan * 0.5 })
      } else if (kind === 'paws') {
        // 2本ずつ、爪の先が舗装を掻いて着く。自分の足音に重なる
        for (const delay of [0.05, 0.13]) {
          graph.tone({ from: 120 + seed * 0.3, to: 52, attack: 0.002, seconds: 0.11, gain: 0.34 * level, delay, pan })
          graph.burst({ filter: 'bandpass', from: 2300 + seed * 8, to: 1500, q: 4, attack: 0.001, seconds: 0.04, gain: 0.26 * level, delay: delay + 0.012, pan })
        }
      } else if (kind === 'pant') {
        sniff(graph, { gain: 0.5 * level, pitch: 380, pan })
        resinBreath(graph, { gain: 0.42 * level, pitch: 300, delay: 0.5, pan }, 0.8)
        growl(graph, { gain: 0.2 * level, pitch: 58, delay: 0.55, pan }, 0.7)
      } else if (kind === 'quake') {
        graph.tone({ from: 62, to: 22, attack: 0.004, seconds: 1.1, gain: 1.15 * level, pan: pan * 0.4 })
        graph.burst({ filter: 'lowpass', from: 420, to: 70, attack: 0.004, seconds: 0.9, gain: 0.95 * level, pan: pan * 0.4 })
        // 窓と看板が、遅れて鳴る
        for (let i = 0; i < 7; i++) graph.burst({ filter: 'bandpass', from: 1500 + random01(seed + i) * 2400, q: 9, attack: 0.001, seconds: 0.06, gain: 0.2 * level, delay: 0.1 + i * 0.045, pan: random01(seed + i * 3) * 1.6 - 0.8 })
      } else if (kind === 'rattle') {
        for (let i = 0; i < 6; i++) {
          graph.burst({ filter: 'bandpass', from: 700 + random01(seed + i) * 900, q: 5, attack: 0.001, seconds: 0.07, gain: 0.5 * level, delay: i * 0.065, pan })
          graph.tone({ type: 'square', from: 190 + random01(seed + i) * 90, to: 130, attack: 0.001, seconds: 0.06, gain: 0.1 * level, delay: i * 0.065, pan, lowpass: 900 })
        }
      } else if (kind === 'snort') {
        sniff(graph, { gain: 0.75 * level, pitch: 300, delay: 0.5, pan })
        growl(graph, { gain: 0.26 * level, pitch: 64, delay: 0.72, pan }, 0.5)
      } else if (kind === 'whistle') {
        // 空の高い所から、細い物が落ちてくる。届く前に途切れる
        graph.tone({ from: 3300, to: 1250, attack: 0.25, hold: 0.9, seconds: 1.15, gain: 0.13 * level })
        graph.burst({ filter: 'bandpass', from: 4200, to: 1500, q: 8, attack: 0.3, hold: 0.9, seconds: 1.15, gain: 0.5 * level })
      } else if (kind === 'stuck') {
        graph.burst({ filter: 'bandpass', from: 5200, to: 1800, q: 1.5, attack: 0.001, seconds: 0.16, gain: 1.1 * level, pan })
        graph.tone({ from: 190, to: 42, attack: 0.001, seconds: 0.3, gain: 0.9 * level, pan })
        for (let i = 0; i < 6; i++) tinkNeedle(graph, { gain: 0.5 * level * 0.72 ** i, pitch: 2900, delay: 0.03 + i * 0.07, pan })
      } else if (kind === 'rap') {
        // 鉄の箱の、内側から
        for (const delay of [0, 0.19, 0.36]) {
          graph.tone({ from: 168, to: 96, attack: 0.001, seconds: 0.14, gain: 0.5 * level, delay, pan })
          graph.burst({ filter: 'bandpass', from: 620, to: 420, q: 6, attack: 0.001, seconds: 0.09, gain: 0.6 * level, delay, pan })
        }
      } else if (kind === 'whisper') mutter(graph, { gain: 0.34 * level, delay: 0, count: 5, pan, seed, pitch: 128 })
      else if (kind === 'rail') {
        // 遠くの車輪が、レールを伝って鳴る。高い唸りと、細かい打音
        graph.tone({ type: 'triangle', from: 1240 + seed * 0.5, to: 1310, attack: 0.12, seconds: 0.6, gain: 0.05 * level, pan })
        graph.burst({ filter: 'bandpass', from: 2600, to: 3100, q: 9, attack: 0.1, seconds: 0.55, gain: 0.2 * level, pan })
        for (const delay of [0, 0.11]) graph.tone({ from: 410, to: 260, attack: 0.001, seconds: 0.07, gain: 0.12 * level, delay, pan })
      } else if (kind === 'pass') {
        // 見えない電車が、すぐ脇を抜けていく
        graph.burst({ filter: 'lowpass', from: 240, to: 900, attack: 0.5, seconds: 3.1, gain: 1.1 * level })
        graph.burst({ filter: 'bandpass', from: 2400, to: 700, q: 0.9, attack: 0.35, seconds: 2.6, gain: 0.5 * level })
        graph.tone({ type: 'sawtooth', from: 392, to: 311, attack: 0.04, seconds: 1.5, gain: 0.16 * level, lowpass: 1400 })
        graph.tone({ type: 'sawtooth', from: 466, to: 370, attack: 0.04, seconds: 1.5, gain: 0.13 * level, lowpass: 1400 })
        for (let i = 0; i < 10; i++) for (const gap of [0, 0.075]) graph.burst({ filter: 'bandpass', from: 340, to: 180, q: 1.2, attack: 0.002, seconds: 0.1, gain: (0.85 - i * 0.075) * level, delay: 0.12 + i * 0.26 + gap })
      } else if (kind === 'rumble') {
        // 裂け目の底で、岩が煮える
        graph.burst({ filter: 'lowpass', from: 130, to: 90, attack: 0.5, seconds: 2, gain: 0.6 * level, pan })
        for (let i = 0; i < 4; i++) graph.burst({ filter: 'bandpass', from: 900 + random01(seed + i) * 1600, q: 3, attack: 0.002, seconds: 0.03, gain: 0.16 * level, delay: random01(seed + i * 5) * 1.5, pan })
      } else creakDoor(graph, { gain: 0.3 * level, pitch: 420 + seed * 0.6, pan }, 0.34)
    },
    dispose() {
      removeUnlock()
      document.removeEventListener('visibilitychange', handleVisibility)
      graph?.context.close().catch(reportError)
      graph = null
    },
  }
}
