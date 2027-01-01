import { ANCHOR_MOTION, ANOMALY_TIMING, EFFECT_LIMIT } from './broadcastConfig.ts'
import type { CommentaryContent } from './commentary.ts'
import { type CameraIndex, type Cut, FOOTAGE_FRAME, smooth } from './kit.ts'
import type { BlueScreen, BulletinLines } from './interruptions.ts'
import type { Forecast, NewsContent, NewsPhoto, NewsSpeaker, VideoCaption } from './newsFeed.ts'
import type { PetPhotos } from './petPhoto.ts'
import { cardLevel, drawInterlude, type Interlude } from './titleCards.ts'

export const TV_CANVAS_SIZE = { width: 1280, height: 720 } as const

/** chart は解説のフリップ、bulletin は割り込みの緊急速報、photo は映像に重ねた写真、clock は画面右上の時刻 */
export type RegionId = 'video' | 'anchor' | 'chart' | 'headline' | 'body' | 'audio' | 'bulletin' | 'photo' | 'clock'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface CanvasPoint {
  x: number
  y: number
}

/**
 * 画面の構成。relay: 中継や差し込み映像の右に、スタジオのワイプが出る / studio: スタジオの全画面
 * footage: キャスターの出ないニュース。映像を画面いっぱいに映し、左上の見出しと下の字幕だけを重ねる
 * commentary: 左に解説者、右にフリップ
 */
export type ScreenLayout = 'relay' | 'studio' | 'footage' | 'commentary'

/** relay の画面で、描画とクリック判定が共有する領域（1280x720 基準、左上原点）。 */
export const REGIONS: Readonly<Record<Exclude<RegionId, 'chart' | 'bulletin' | 'photo' | 'clock'>, Rect>> = {
  video: { x: 0, y: 0, w: 1280, h: 500 },
  anchor: { x: 812, y: 146, w: 440, h: 338 },
  headline: { x: 0, y: 500, w: 1280, h: 84 },
  body: { x: 0, y: 584, w: 1280, h: 136 },
  audio: { x: 1088, y: 84, w: 164, h: 48 },
}

/**
 * 解説の画面の領域。報道の帯は出さず、スタジオの映像に、左上の題名と下の字幕だけを重ねる。
 * 題名と字幕の周りも、広めに見出しと本文として受け付ける
 */
const COMMENTARY_REGIONS: Readonly<Record<'anchor' | 'chart' | 'headline' | 'body' | 'audio', Rect>> = {
  headline: { x: 0, y: 0, w: 1070, h: 106 },
  anchor: { x: 0, y: 106, w: 444, h: 500 },
  chart: { x: 444, y: 106, w: 836, h: 500 },
  body: { x: 0, y: 606, w: 1280, h: 114 },
  audio: REGIONS.audio,
}

/** 映像と字幕だけの画面の領域。見出しと字幕は、周りも広めに受け付ける */
const FOOTAGE_REGIONS: Readonly<Record<'video' | 'headline' | 'body' | 'audio', Rect>> = {
  video: { x: 0, y: 0, w: 1280, h: 720 },
  headline: { x: 0, y: 72, w: 1080, h: 70 },
  body: { x: 0, y: 612, w: 1280, h: 108 },
  audio: REGIONS.audio,
}

/** 画面の構成ごとの領域。スタジオの全画面では、見出しより上がすべてキャスターの映像になり、中継の映像はない。 */
const LAYOUT_REGIONS: Readonly<Record<ScreenLayout, Partial<Record<RegionId, Rect>>>> = {
  relay: REGIONS,
  studio: { anchor: REGIONS.video, headline: REGIONS.headline, body: REGIONS.body, audio: REGIONS.audio },
  footage: FOOTAGE_REGIONS,
  commentary: COMMENTARY_REGIONS,
}

/** 緊急速報の帯。ワイプや見出しを隠さない所に出す。描画とクリック判定が共有する */
export const bulletinRect = (presented: boolean): Rect => (presented ? { x: 28, y: 136, w: 764, h: 128 } : { x: 28, y: 152, w: 1224, h: 128 })

/** ニュースの写真の札（NewsContent.photo）。ワイプと、どちらの構成の見出しも避けた所に出す。描画とクリック判定が共有する */
export const PHOTO_RECT: Rect = { x: 28, y: 146, w: 330, h: 344 }

/** 画面右上の時刻。時刻の異変が起きている間だけ、指摘できる領域になる */
export const CLOCK_RECT: Rect = { x: 1052, y: 12, w: 228, h: 68 }

/** 重なった領域は先頭ほど優先する。緊急速報・写真・時刻は、出ている間だけ、どの領域よりも優先する（gameState.ts）。 */
const HIT_PRIORITY: readonly RegionId[] = ['audio', 'headline', 'body', 'chart', 'anchor', 'video']

export const FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", "Meiryo", sans-serif'

const SCREEN = {
  clockStartSeconds: (23 * 60 + 47) * 60,
  waveBars: 9,
  margin: 28,
  /** body 領域のうち下端のティッカーが占める高さ */
  tickerHeight: 46,
  /** ティッカーの速さ（px/秒） */
  tickerSpeed: 95,
} as const

/** 架空局。実在の放送局名・ロゴに似せないこと。 */
const STATION = { name: '東都放送', program: 'ニュース最終版' } as const

/** 最下部のティッカー。body 領域の一部。 */
export const TICKER_RECT: Rect = {
  x: 0,
  y: REGIONS.body.y + REGIONS.body.h - SCREEN.tickerHeight,
  w: TV_CANVAS_SIZE.width,
  h: SCREEN.tickerHeight,
}

/** ANM-12 の後、中継に立つ同じ顔のリポーターが映る範囲。program.ts がこの位置に合わせて立たせる。 */
export const REPORTER_RECT: Rect = { x: 590, y: 170, w: 214, h: 330 }

/** 同じリポーターが、映像と字幕だけの画面で映る範囲。 */
export const FOOTAGE_REPORTER_RECT: Rect = {
  x: ((REPORTER_RECT.x - FOOTAGE_FRAME.x) * TV_CANVAS_SIZE.width) / FOOTAGE_FRAME.w,
  y: ((REPORTER_RECT.y - FOOTAGE_FRAME.y) * TV_CANVAS_SIZE.height) / FOOTAGE_FRAME.h,
  w: (REPORTER_RECT.w * TV_CANVAS_SIZE.width) / FOOTAGE_FRAME.w,
  h: TV_CANVAS_SIZE.height,
}

const COLOR = {
  navy: '#0b1f4b',
  navyDark: '#050d24',
  accent: '#c8152d',
  white: '#ffffff',
} as const

/** タイトルやアイキャッチの一枚絵（titleCards.ts）に渡す見た目。 */
const CARD_STYLE = { ...TV_CANVAS_SIZE, ...COLOR, font: FONT, station: STATION.name, program: STATION.program }

/** 解説の題名と肩書きの札。報道の紺と赤は使わず、セットに合わせた暖色にする */
const COMMENTARY_COLOR = { paper: '#fbf5e8', ink: '#3b2a1c', accent: '#d47a22', shade: 'rgba(24, 17, 11, 0.74)' } as const

/** 指摘した所の印。半分の大きさ・現れるときの大きさ（px）・縮む秒数・角の長さ・画面の端から空ける幅 */
const POINTED = { half: 50, from: 130, shrinkSeconds: 0.28, corner: 26, margin: 10, color: '#ffd62e' } as const
/** スピーカーを指摘したときの印の位置（音量の表示の中央） */
export const AUDIO_POINT: CanvasPoint = { x: 1170, y: 108 }

/** 原稿の1文の置き方。plate と outline は中央に出す字幕で、plate は文の幅に合わせた下地、outline は縁取りを付ける */
interface SentenceStyle {
  x: number
  centerY: number
  maxWidth: number
  size: number
  ink: string
  look: 'plain' | 'plate' | 'outline'
}

/** 緊急速報の題字が点滅する秒数と速さ（回/秒） */
const BULLETIN = { flashSeconds: 2, flashRate: 3 } as const

/** 青い画面の色と、文が書き換わるときに乱れる秒数 */
const BLUE = { ground: '#0a18c8', ink: '#f2f4ff', glitchSeconds: 0.35 } as const

const EFFECT = {
  noiseCells: 900,
  recoveryFlash: 0.35,
} as const

/** 文面以外の描画で表す異変。 */
export type TvEffect =
  | 'zombie'
  | 'mushroomCloud'
  | 'meteor'
  | 'handprints'
  | 'ownRoom'
  | 'redRiver'
  | 'frozenCrowd'
  | 'midnightSun'
  | 'bannerText'
  | 'reverseClock'
  | 'blackPostBox'
  | 'stopSign'
  | 'mirrorStranger'
  | 'extraJizo'
  | 'emptySwing'
  | 'brokenCage'
  | 'staringMourners'
  | 'roadless'
  | 'burningCrack'
  | 'emptySign'
  | 'roomOnVision'
  | 'crowdedWindows'
  | 'giant'
  | 'boundForYou'
  | 'ghostTrain'
  | 'edgeHands'
  | 'hundredMeters'
  | 'waders'
  | 'flippedBoard'
  | 'populationOne'
  | 'grinningBalloon'
  | 'growingMoon'
  | 'distortedAnchor'
  | 'distortedAudio'
  | 'corruptedBody'
  | 'studioGhost'
  | 'stareAnchor'
  | 'twinAnchor'
  | 'soakedAnchor'
  | 'censoredAnchor'
  | 'namedWarning'
  | 'futureDisaster'
  | 'impossibleStat'
  | 'endlessBroadcast'
  | 'heatForecast'
  | 'roomReport'
  | 'burntBuilding'
  | 'brokenSeason'
  | 'secondTenant'
  | 'doorKnock'
  | 'emergencyAlarm'
  | 'whisper'
  | 'cheerfulMourning'
  | 'thisRoomRow'
  | 'notHumanShare'
  | 'zeroForecast'
  | 'pointingCommentator'
  | 'blankCommentator'
  | 'rewindingClock'
  | 'poltergeistNews'
  | 'humanPhoto'
  | 'cabbageHead'
  | 'shelfFace'
  | 'snowFootprints'
  | 'drainHair'
  | 'tankHands'
  | 'mannequin'
  | 'flockBall'
  | 'lotteryEyes'
  | 'slotArms'
  | 'pulseChart'
  | 'skyEye'
  | 'fingerSkewers'
  | 'fogWriting'
  | 'chestFilm'
  | 'breathingDummy'
  | 'drumFace'
  | 'foldedMan'
  | 'intercomFace'
  | 'sheetFigure'
  | 'airCrack'
  | 'needleRain'
  | 'emptyWindow'
  | 'wrongBear'
  | 'mapApproach'
  | 'flyingHouse'
  | 'bittenHouse'
  | 'bentCourse'
  | 'distantUfo'
  | 'clingingGod'
  | 'capybaraCrowd'
  | 'floodedHall'
  | 'sameAddress'
  | 'balloonShadows'

/** 画面右上の時刻（0時からの秒数）。中継に映る時計も同じ値を使う。 */
export function clockSeconds(broadcastSeconds: number): number {
  return (SCREEN.clockStartSeconds + Math.floor(broadcastSeconds)) % (24 * 60 * 60)
}

/** ANM-64 の時刻が、正しい時刻から遅れている秒数。初めは1秒ずつ戻り、しだいに速くなる。 */
function clockLag(effect: TvEffect | null, seconds: number): number {
  if (effect !== 'rewindingClock') return 0
  const { clockHasteDelay, clockHaste } = ANOMALY_TIMING
  return seconds * 2 + Math.max(seconds - clockHasteDelay, 0) ** 2 * clockHaste
}

/** 放送中の異変。対象の領域から引く。 */
export type ActiveEffects = Partial<Record<RegionId, TvEffect>>

/** alert は遠方被害の続報が入っている状態。 */
export interface Ticker {
  items: readonly string[]
  alert: boolean
}

/** standby: 放送開始前（光るだけで何も映さない） / on: 放送中 / ended: 放送終了 / lost: 受信途絶 / off: 電源断 / blue: 突然の青い画面 */
export type Signal = 'standby' | 'on' | 'ended' | 'lost' | 'off' | 'blue'

/** 画面に出ている緊急速報。seconds は現れてからの秒数 */
export interface BulletinView {
  lines: BulletinLines
  seconds: number
}

/** 映っている青い画面。turned は文が書き換わってからの秒数（書き換わる前は負） */
export interface BlueScreenView extends Pick<BlueScreen, 'before' | 'after'> {
  turned: number
}

/** どのパートにも共通する、1フレーム分の放送の状態。 */
interface FrameBase {
  effects: ActiveEffects
  /** 今の異変が現れてからの秒数。異変がなければ 0 */
  effectSeconds: number
  /** 番組が始まってからの秒数。時計とティッカーに使う */
  broadcastSeconds: number
  ticker: Ticker
  /** 正解直後のノイズ収束（0→1）。それ以外は null。 */
  recovery: number | null
  signal: Signal
  /** 映像に乗るノイズの強さ（0〜1） */
  interference: number
  /** 番組に割り込む一文 */
  interrupt: string | null
  /** signal が 'blue' の間に映す内容 */
  blueScreen: BlueScreenView | null
  /** 中継に、キャスターと同じ顔のリポーターを立たせるか */
  lookalike: boolean
  /** 「確認中」の間だけ、指摘した所。正誤が出る前に消える */
  pointed: { at: CanvasPoint; seconds: number } | null
  /** 視聴者の視線の向き（-1〜1、右と上が正） */
  viewer: CanvasPoint
}

/** 原稿のあるパートの状態。 */
interface ScriptFrame extends FrameBase {
  interlude: null
  /** 枠が始まってからの、映像の秒数 */
  slotSeconds: number
  /** 流れている文の番号。news.body を過ぎたら予想表 */
  page: number
}

export interface NewsFrame extends ScriptFrame {
  commentary: null
  /** キャスターの出るニュースか。false なら、映像と字幕だけの画面になる */
  presented: boolean
  bulletin: BulletinView | null
  /** 三日目の最後の緊急ニュースか。見出しが赤くなり、警報が鳴る */
  urgent: boolean
  /** 異変の文面を重ねた、画面に出す内容 */
  news: NewsContent
  /** いま放送に出ているカット */
  cut: Cut
}

export interface CommentaryFrame extends ScriptFrame {
  /** 異変の文面を重ねた、画面に出す内容 */
  commentary: CommentaryContent
}

export interface InterludeFrame extends FrameBase {
  interlude: Interlude
}

export type BroadcastFrame = NewsFrame | CommentaryFrame | InterludeFrame

export type DebugCamera = CameraIndex | 'studio' | 'insert' | null

export interface TvDebugOverlay {
  showRegions: boolean
  /** 固定するカメラ（studio はスタジオの全画面、insert は差し込み映像）。null はカット割りどおり。指摘の判定はカット割りに従ったまま */
  camera: DebugCamera
  /** カット割りどおりの画面構成。領域枠はこれに合わせる。ニュース以外のパートでは null */
  layout: ScreenLayout | null
  lastPoint: CanvasPoint | null
  /** 小物の異変を指摘できる範囲 */
  propRect: Rect | null
}

/** ニュースの画面の構成。描画とクリック判定が共有する。 */
export const newsLayout = ({ studio }: Pick<Cut, 'studio'>, presented: boolean): ScreenLayout => (studio ? 'studio' : presented ? 'relay' : 'footage')

export function containsPoint(r: Rect, point: CanvasPoint): boolean {
  return point.x >= r.x && point.x < r.x + r.w && point.y >= r.y && point.y < r.y + r.h
}

export function hitTest(point: CanvasPoint, layout: ScreenLayout): RegionId | null {
  for (const id of HIT_PRIORITY) {
    const region = LAYOUT_REGIONS[layout][id]
    if (region && containsPoint(region, point)) return id
  }
  return null
}

/** 整数ごとに決まる 0〜1 の疑似乱数。 */
function hash(n: number): number {
  const v = Math.sin(n * 127.1) * 43758.5453
  return v - Math.floor(v)
}

/** キャスターの声の大きさ（0〜1）。口の動き・音量メーター・合成音声が同じ値を使う。 */
export function speechLevel(time: number): number {
  const { phraseSeconds, pauseSeconds, syllableRate } = ANCHOR_MOTION
  if (time < 0 || time % phraseSeconds >= phraseSeconds - pauseSeconds) return 0
  const syllable = time * syllableRate
  return hash(Math.floor(syllable)) * Math.sin((syllable % 1) * Math.PI) ** 0.6
}

/** ANM-27 で扉が鳴る時刻（異変が現れてからの秒数）。 */
export const KNOCK_TIMES: readonly number[] = Array.from({ length: Math.ceil(EFFECT_LIMIT / ANOMALY_TIMING.knockEvery) }, (_, k) => [0, 1, 2].map((i) => ANOMALY_TIMING.knockFrom + k * ANOMALY_TIMING.knockEvery + i * ANOMALY_TIMING.knockGap)).flat()

/** 囁き1回分の強さ（0〜1）。seconds は囁き始めてからの秒数。TV と、放置後の耳元の両方で使う。 */
export function whisperLevel(seconds: number): number {
  const progress = seconds / ANOMALY_TIMING.whisperSeconds
  if (progress <= 0 || progress >= 1) return 0
  const syllable = seconds * 8
  return Math.sin(progress * Math.PI) ** 0.4 * (0.3 + 0.7 * hash(Math.floor(syllable) + 3) * Math.sin((syllable % 1) * Math.PI) ** 0.5)
}

/** キャスターの声が別の音に差し替わっているか。口は動き続ける。 */
export function isVoiceReplaced(effect: TvEffect | null, slotSeconds: number): boolean {
  if (effect === 'distortedAudio') return true
  if (effect === 'emergencyAlarm') return slotSeconds >= ANOMALY_TIMING.alarmDelay
  return effect === 'cheerfulMourning' && slotSeconds >= ANOMALY_TIMING.cheerDelay
}

/** 音声の異変（ANM-27〜30）が、その時点で声の代わりに、または声に重ねて鳴る強さ（0〜1）。 */
export function intrusionLevel(effect: TvEffect | null, time: number, slotSeconds: number): number {
  const { alarmDelay, cheerDelay, whisperDelay, whisperSeconds } = ANOMALY_TIMING
  switch (effect) {
    case 'doorKnock':
      return Math.max(0, ...KNOCK_TIMES.map((at) => (slotSeconds >= at ? Math.exp((at - slotSeconds) * 9) : 0)))
    case 'emergencyAlarm':
      return smooth(alarmDelay, alarmDelay + 0.15, slotSeconds)
    case 'cheerfulMourning':
      return smooth(cheerDelay, cheerDelay + 0.5, slotSeconds)
    case 'whisper': {
      if (slotSeconds < whisperDelay) return 0
      // 声が途切れる息継ぎの間を中心に、前後の声へ少し重ねる
      const { phraseSeconds, pauseSeconds } = ANCHOR_MOTION
      const lead = (whisperSeconds - pauseSeconds) / 2
      return whisperLevel((time + pauseSeconds + lead) % phraseSeconds)
    }
    default:
      return 0
  }
}

/** 音声の異変ごとの、メーターの振れ方。 */
function intrusionBar(effect: TvEffect | null, time: number, i: number): number {
  switch (effect) {
    case 'emergencyAlarm':
      return 0.8 + 0.2 * Math.sin(time * 17 + i * 0.9)
    case 'whisper':
      // 声では出ない、1本おきの鋭い振れ
      return hash(Math.floor(time * 22) * 13 + i) < 0.5 ? 1 : 0.12
    case 'cheerfulMourning':
      return 0.3 + 0.7 * hash(Math.floor(time * 13) * 17 + i)
    default:
      return 1
  }
}

/** 音量メーターの各バー（0〜1）。soundManager.ts の合成音もこの値に合わせて鳴らす。 */
export function audioMeter(time: number, effect: TvEffect | null, slotSeconds: number): number[] {
  // 異常時は振り切れと無音が不規則に入れ替わる
  if (effect === 'distortedAudio') {
    const step = Math.floor(time * 10)
    const open = hash(step * 7.3) < 0.7
    return Array.from({ length: SCREEN.waveBars }, (_, i) => (open && hash(step * 31 + i) < 0.8 ? 1 : 0))
  }
  const trail = [0, 0.05, 0.1, 0.16]
  const level = isVoiceReplaced(effect, slotSeconds) ? 0 : trail.reduce((sum, delay) => sum + speechLevel(time - delay), 0) / trail.length
  const intrusion = intrusionLevel(effect, time, slotSeconds)
  return Array.from({ length: SCREEN.waveBars }, (_, i) =>
    Math.min(Math.max(level * (0.8 + 0.9 * Math.abs(Math.sin(time * 6 + i * 1.3))), intrusion * intrusionBar(effect, time, i)), 1),
  )
}

/** 3D 映像の上に重ねる番組 UI。何も描かない部分は透明のまま残す。 */
export class TvCanvas {
  readonly canvas: HTMLCanvasElement
  /** 写真の札に出す絵。program.ts が、放送の準備で用意する */
  photos: PetPhotos | null = null
  readonly debug: TvDebugOverlay = { showRegions: false, camera: null, layout: null, lastPoint: null, propRect: null }
  frame: BroadcastFrame | null = null
  /** いま映している画面の構成。原稿のあるパートだけで使う */
  layout: ScreenLayout = 'relay'
  private readonly ctx: CanvasRenderingContext2D

  /** resolutionScale は 1280x720 に対する実際の画素数の倍率。 */
  constructor(resolutionScale: number) {
    this.canvas = document.createElement('canvas')
    this.canvas.width = Math.round(TV_CANVAS_SIZE.width * resolutionScale)
    this.canvas.height = Math.round(TV_CANVAS_SIZE.height * resolutionScale)
    const ctx = this.canvas.getContext('2d')
    if (!ctx) throw new Error('2D Canvas を初期化できませんでした')
    ctx.scale(resolutionScale, resolutionScale)
    this.ctx = ctx
  }

  draw(elapsedSeconds: number): void {
    const { ctx } = this
    ctx.clearRect(0, 0, TV_CANVAS_SIZE.width, TV_CANVAS_SIZE.height)
    const { frame } = this
    if (!frame || frame.signal !== 'on') {
      ctx.fillStyle = frame?.signal === 'off' ? '#000' : '#0a1220'
      ctx.fillRect(0, 0, TV_CANVAS_SIZE.width, TV_CANVAS_SIZE.height)
      if (frame?.blueScreen) this.drawBlueScreen(frame.blueScreen)
      else if (frame?.signal === 'ended') this.drawNotice('本日の放送は終了しました')
      else if (frame?.signal === 'lost') this.drawNoise(1)
    } else {
      const { recovery, interference, interrupt } = frame
      if (frame.interlude) this.drawInterlude(frame)
      else if (frame.commentary) this.drawCommentary(frame, elapsedSeconds)
      else this.drawNews(frame, elapsedSeconds)
      if (frame.pointed) this.drawPointed(frame.pointed.at, frame.pointed.seconds)
      if (interference > 0) this.drawNoise(interference ** 2 * 0.3 * Math.random())
      if (interrupt !== null) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.9)'
        ctx.fillRect(0, 0, TV_CANVAS_SIZE.width, TV_CANVAS_SIZE.height)
        this.drawNotice(interrupt)
      }
      if (recovery !== null) {
        this.drawNoise(1 - recovery)
        ctx.fillStyle = `rgba(255, 255, 255, ${EFFECT.recoveryFlash * (1 - recovery)})`
        ctx.fillRect(0, 0, TV_CANVAS_SIZE.width, TV_CANVAS_SIZE.height)
      }
    }
    if (import.meta.env.DEV) this.drawDebug()
  }

  /** 指摘した所の印。正しくても間違っていても同じ形で、縮んで止まり、ゆっくり明滅する */
  private drawPointed({ x, y }: CanvasPoint, seconds: number): void {
    const { ctx } = this
    const { half, from, shrinkSeconds, corner, margin, color } = POINTED
    const { width: right, height: bottom } = TV_CANVAS_SIZE
    const r = half + (from - half) * (1 - smooth(0, shrinkSeconds, seconds))
    ctx.globalAlpha = smooth(0, 0.1, seconds) * (0.8 + 0.2 * Math.cos(seconds * 5))
    ctx.lineCap = 'round'
    // 明るい映像の上でも暗い映像の上でも見えるよう、暗い縁に黄色を重ねる
    for (const [width, style] of [[15, 'rgba(4, 8, 20, 0.8)'], [7, color]] as const) {
      ctx.lineWidth = width
      ctx.strokeStyle = style
      ctx.beginPath()
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        // 画面の端を指摘したときも、4つの角が欠けないようにする
        const [cx, cy] = [Math.min(Math.max(x + sx * r, margin), right - margin), Math.min(Math.max(y + sy * r, margin), bottom - margin)]
        ctx.moveTo(cx, cy - sy * corner)
        ctx.lineTo(cx, cy)
        ctx.lineTo(cx - sx * corner, cy)
      }
      ctx.stroke()
      ctx.fillStyle = style
      ctx.beginPath()
      ctx.arc(x, y, width * 0.7, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.lineCap = 'butt'
    ctx.globalAlpha = 1
  }

  private drawNews(frame: NewsFrame, elapsedSeconds: number): void {
    this.drawNewsUi(frame, elapsedSeconds)
    if (frame.bulletin) this.drawBulletin(frame.bulletin, bulletinRect(frame.presented))
  }

  private drawNewsUi(frame: NewsFrame, elapsedSeconds: number): void {
    const { news, effects, page, effectSeconds, broadcastSeconds, ticker } = frame
    this.drawTopShade()
    if (this.layout === 'relay') {
      this.drawWipeFrame()
      this.drawCaption(news.caption, SCREEN.margin, 82)
    }
    this.drawStationLogo()
    this.drawClock(broadcastSeconds - clockLag(effects.clock ?? null, effectSeconds))
    this.drawAudioIcon(elapsedSeconds, effects.audio ?? null, effectSeconds)
    if (news.photo && this.layout !== 'studio') this.drawPhoto(news.photo, effects.photo === 'humanPhoto' ? effectSeconds : null)
    if (news.speaker) this.drawSpeaker(news.speaker, this.layout === 'footage' ? 574 : 434)
    const { headline } = news
    const corruptSeconds = effects.body === 'corruptedBody' ? effectSeconds : null
    const forecast = page >= news.body.length ? news.forecast : undefined
    if (this.layout === 'footage') {
      this.drawCaption(news.caption, 440, 28)
      this.drawFootageHeadline(headline, frame.urgent)
      if (forecast) this.drawForecast(forecast, { x: SCREEN.margin, y: 614, w: TV_CANVAS_SIZE.width - SCREEN.margin * 2, h: 96 })
      else this.drawSubtitle(news.body[page], news.corruptedTail, corruptSeconds)
      return
    }
    this.drawHeadline(headline)
    if (forecast) this.drawForecast(forecast, { ...REGIONS.body, h: this.drawBodyBand() })
    else this.drawBody(news.body[page], news.corruptedTail, corruptSeconds)
    this.drawTicker(broadcastSeconds, ticker)
  }

  /** 解説は、スタジオの映像を広く見せ、題名・肩書き・話している言葉の字幕だけを重ねる。 */
  private drawCommentary({ commentary, effects, page, effectSeconds, broadcastSeconds }: CommentaryFrame, elapsedSeconds: number): void {
    const { headline, body, corruptedTail } = commentary
    const r = COMMENTARY_REGIONS.body
    this.drawTopShade()
    this.drawTopic(headline)
    this.drawRole('解説委員')
    this.drawClock(broadcastSeconds - clockLag(effects.clock ?? null, effectSeconds))
    this.drawAudioIcon(elapsedSeconds, effects.audio ?? null, effectSeconds, COMMENTARY_COLOR.shade)
    this.drawSentence(body[page], corruptedTail, effects.body === 'corruptedBody' ? effectSeconds : null, {
      x: 52,
      centerY: r.y + r.h / 2 - 2,
      maxWidth: r.w - 104,
      size: 32,
      ink: COLOR.white,
      look: 'plate',
    })
  }

  private drawInterlude({ interlude, broadcastSeconds }: InterludeFrame): void {
    if (cardLevel(interlude) < 1) {
      this.drawTopShade()
      this.drawStationLogo()
      this.drawClock(broadcastSeconds)
    }
    drawInterlude(this.ctx, interlude, CARD_STYLE)
  }

  /** 映像の上に割り込む緊急速報。題字が点滅し、2行の文がすべて出たまま残る。 */
  private drawBulletin({ lines, seconds }: BulletinView, r: Rect): void {
    const { ctx } = this
    const { flashSeconds, flashRate } = BULLETIN
    const badge = 164
    const flash = seconds < flashSeconds && (seconds * flashRate) % 1 < 0.5
    ctx.fillStyle = 'rgba(6, 8, 16, 0.86)'
    ctx.fillRect(r.x, r.y, r.w, r.h)
    ctx.fillStyle = flash ? COLOR.white : COLOR.accent
    ctx.fillRect(r.x, r.y, badge, r.h)
    ctx.fillRect(r.x, r.y, r.w, 4)
    ctx.fillRect(r.x, r.y + r.h - 4, r.w, 4)
    ctx.fillStyle = flash ? COLOR.accent : COLOR.white
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 44px ${FONT}`
    for (const [i, word] of ['緊急', '速報'].entries()) ctx.fillText(word, r.x + badge / 2, r.y + r.h / 2 + (i - 0.5) * 50 + 2)
    ctx.textAlign = 'left'
    ctx.font = `800 36px ${FONT}`
    for (const [i, text] of lines.entries()) {
      this.drawTelop(text, r.x + badge + 24, r.y + r.h / 2 + (i - 0.5) * 50 + 2, r.w - badge - 44, COLOR.white, '#000', 5)
    }
  }

  /** 何かの通告のような青い画面。途中で文が書き換わる。 */
  private drawBlueScreen({ before, after, turned }: BlueScreenView): void {
    const { ctx } = this
    const { width, height } = TV_CANVAS_SIZE
    ctx.fillStyle = BLUE.ground
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = BLUE.ink
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.font = `700 30px ${FONT}`
    ctx.fillText('入力 1', 64, 62)
    ctx.textAlign = 'center'
    ctx.font = `700 54px ${FONT}`
    const glitching = turned >= 0 && turned < BLUE.glitchSeconds
    const jolt = glitching ? (Math.random() - 0.5) * 70 : 0
    for (const [i, text] of (turned < 0 ? before : after).entries()) ctx.fillText(text, width / 2 + jolt, height / 2 + (i - 0.5) * 92 + jolt * 0.2)
    if (glitching) this.drawNoise(0.5)
  }

  private drawNoise(strength: number): void {
    const { ctx } = this
    const count = Math.floor(EFFECT.noiseCells * strength)
    for (let i = 0; i < count; i++) {
      const shade = Math.floor(Math.random() * 200)
      ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.7)`
      ctx.fillRect(
        Math.random() * TV_CANVAS_SIZE.width,
        Math.random() * TV_CANVAS_SIZE.height,
        20 + Math.random() * 60,
        4,
      )
    }
  }

  private drawNotice(text: string): void {
    const { ctx } = this
    ctx.fillStyle = '#aeb9c9'
    ctx.font = `bold 48px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(
      text,
      TV_CANVAS_SIZE.width / 2,
      TV_CANVAS_SIZE.height / 2,
    )
  }

  /** 縁取りと影をつけた放送用テロップ文字。 */
  private drawTelop(
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    fill: string,
    outline: string,
    outlineWidth: number,
  ): void {
    const { ctx } = this
    ctx.save()
    ctx.lineJoin = 'round'
    ctx.lineWidth = outlineWidth
    ctx.strokeStyle = outline
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)'
    ctx.shadowBlur = 5
    ctx.shadowOffsetY = 3
    ctx.strokeText(text, x, y, maxWidth)
    ctx.shadowColor = 'transparent'
    ctx.fillStyle = fill
    ctx.fillText(text, x, y, maxWidth)
    ctx.restore()
  }

  /** ロゴと時刻を読みやすくする上辺の影。 */
  private drawTopShade(): void {
    const { ctx } = this
    const shade = ctx.createLinearGradient(0, 0, 0, 150)
    shade.addColorStop(0, 'rgba(0, 6, 24, 0.6)')
    shade.addColorStop(1, 'rgba(0, 6, 24, 0)')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, TV_CANVAS_SIZE.width, 150)
  }

  /** スタジオ映像のワイプの枠。中身は program.ts が合成する。 */
  private drawWipeFrame(): void {
    const { ctx } = this
    const r = REGIONS.anchor
    ctx.strokeStyle = 'rgba(0, 4, 16, 0.45)'
    ctx.lineWidth = 11
    ctx.strokeRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2)
    ctx.strokeStyle = '#eef3fb'
    ctx.lineWidth = 4
    ctx.strokeRect(r.x, r.y, r.w, r.h)
  }

  private drawStationLogo(): void {
    const { ctx } = this
    const x = SCREEN.margin
    const y = 26
    ctx.fillStyle = COLOR.white
    ctx.fillRect(x, y, 132, 40)
    ctx.fillStyle = COLOR.accent
    ctx.fillRect(x, y, 8, 40)
    ctx.fillStyle = COLOR.navy
    ctx.font = `900 27px ${FONT}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(STATION.name, x + 15, y + 21, 110)
    ctx.font = `800 28px ${FONT}`
    this.drawTelop(STATION.program, x + 146, y + 21, 240, COLOR.white, COLOR.navyDark, 6)
  }

  private drawCaption({ kind, place }: VideoCaption, x: number, y: number): void {
    const { ctx } = this
    const h = 36
    const live = kind === 'live'
    const badge = { live: 'LIVE 中継', file: '資料映像', report: '取材映像', viewer: '視聴者提供' }[kind]
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.font = `800 22px ${FONT}`
    const badgeWidth = ctx.measureText(badge).width + 24
    ctx.fillStyle = live ? COLOR.accent : kind === 'report' || kind === 'viewer' ? '#1f6b4a' : '#4c566a'
    ctx.fillRect(x, y, badgeWidth, h)
    ctx.fillStyle = COLOR.white
    ctx.fillText(badge, x + 12, y + h / 2 + 1)
    const placeWidth = ctx.measureText(place).width + 28
    ctx.fillStyle = 'rgba(5, 13, 36, 0.82)'
    ctx.fillRect(x + badgeWidth, y, placeWidth, h)
    ctx.fillStyle = COLOR.white
    ctx.fillText(place, x + badgeWidth + 14, y + h / 2 + 1)
  }

  /** 取材を受けた人の名前の札。 */
  private drawSpeaker({ role, name }: NewsSpeaker, y: number): void {
    const { ctx } = this
    const [x, h] = [SCREEN.margin, 46]
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.font = `700 21px ${FONT}`
    const roleWidth = ctx.measureText(role).width + 26
    ctx.font = `800 28px ${FONT}`
    const nameWidth = ctx.measureText(name).width + 36
    ctx.fillStyle = '#1f6b4a'
    ctx.fillRect(x, y, roleWidth, h)
    ctx.fillStyle = 'rgba(250, 250, 246, 0.95)'
    ctx.fillRect(x + roleWidth, y, nameWidth, h)
    ctx.fillStyle = '#14221c'
    ctx.fillText(name, x + roleWidth + 18, y + h / 2 + 1)
    ctx.fillStyle = COLOR.white
    ctx.font = `700 21px ${FONT}`
    ctx.fillText(role, x + 13, y + h / 2 + 1)
  }

  private fillRounded(x: number, y: number, w: number, h: number, radius: number, color: string): void {
    const { ctx } = this
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, radius)
    ctx.fill()
  }

  /** 解説の題名の札。文字数に合わせて幅が決まる。 */
  private drawTopic(text: string): void {
    const { ctx } = this
    const { paper, ink, accent } = COMMENTARY_COLOR
    const [x, y, h, badge] = [SCREEN.margin, 24, 62, 100]
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.font = `800 38px ${FONT}`
    const width = Math.min(ctx.measureText(text).width, 890)
    this.fillRounded(x, y, badge + width + 48, h, 12, paper)
    this.fillRounded(x + 7, y + 7, badge, h - 14, 8, accent)
    ctx.fillStyle = ink
    ctx.fillText(text, x + badge + 26, y + h / 2 + 2, width)
    ctx.font = `900 34px ${FONT}`
    ctx.textAlign = 'center'
    ctx.fillStyle = COLOR.white
    ctx.fillText('解説', x + 7 + badge / 2, y + h / 2 + 2)
  }

  /** 解説者の肩書き。 */
  private drawRole(text: string): void {
    const { ctx } = this
    const { paper, ink, accent } = COMMENTARY_COLOR
    const [x, y, w, h] = [SCREEN.margin, 556, 136, 38]
    this.fillRounded(x, y, w, h, 8, paper)
    ctx.fillStyle = accent
    ctx.fillRect(x + 12, y + h - 6, w - 24, 3)
    ctx.font = `800 24px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = ink
    ctx.fillText(text, x + w / 2, y + h / 2)
  }

  /** 映像の左に重ねる写真の札。strangeSeconds は、写真が入れ替わり始めてからの秒数。正しい写真なら null */
  private drawPhoto({ title, notes }: NewsPhoto, strangeSeconds: number | null): void {
    const { ctx, photos } = this
    const r = PHOTO_RECT
    const [top, margin] = [42, 10]
    const width = r.w - margin * 2
    const height = (width * 3) / 4
    ctx.fillStyle = 'rgba(248, 246, 240, 0.97)'
    ctx.fillRect(r.x, r.y, r.w, r.h)
    ctx.fillStyle = '#1c3f86'
    ctx.fillRect(r.x, r.y, r.w, top - 6)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `800 23px ${FONT}`
    ctx.fillStyle = COLOR.white
    ctx.fillText(title, r.x + r.w / 2, r.y + (top - 6) / 2 + 1, width)
    const [x, y] = [r.x + margin, r.y + top + 2]
    if (photos) {
      ctx.drawImage(photos.cat, x, y, width, height)
      if (strangeSeconds !== null) {
        ctx.globalAlpha = smooth(0, ANOMALY_TIMING.photoSeconds, strangeSeconds)
        ctx.drawImage(photos.human, x, y, width, height)
        ctx.globalAlpha = 1
      }
    }
    ctx.fillStyle = '#0a1633'
    ctx.font = `700 21px ${FONT}`
    ctx.fillText(notes, r.x + r.w / 2, (y + height + r.y + r.h) / 2, width)
  }

  private drawClock(broadcastSeconds: number): void {
    const { ctx } = this
    const total = clockSeconds(broadcastSeconds)
    const pad = (value: number): string => String(value).padStart(2, '0')
    const text = `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`
    ctx.font = `800 40px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // 秒が変わっても文字が揺れないよう、桁ごとに固定幅で置く
    let right = TV_CANVAS_SIZE.width - SCREEN.margin
    for (const char of [...text].reverse()) {
      const width = char === ':' ? 14 : 25
      const y = char === ':' ? 44 : 47
      this.drawTelop(char, right - width / 2, y, width * 2, COLOR.white, COLOR.navyDark, 7)
      right -= width
    }
  }

  private drawAudioIcon(elapsedSeconds: number, effect: TvEffect | null, slotSeconds: number, shade = 'rgba(5, 13, 36, 0.72)'): void {
    const { ctx } = this
    const distorted = effect === 'distortedAudio'
    const r = REGIONS.audio
    const cy = r.y + r.h / 2
    ctx.fillStyle = shade
    ctx.fillRect(r.x, r.y, r.w, r.h)
    ctx.fillStyle = '#e6edf7'
    ctx.beginPath()
    ctx.moveTo(r.x + 12, cy - 7)
    ctx.lineTo(r.x + 22, cy - 7)
    ctx.lineTo(r.x + 36, cy - 18)
    ctx.lineTo(r.x + 36, cy + 18)
    ctx.lineTo(r.x + 22, cy + 7)
    ctx.lineTo(r.x + 12, cy + 7)
    ctx.fill()
    ctx.fillStyle = distorted ? '#e0463c' : '#7fd4c1'
    for (const [i, level] of audioMeter(elapsedSeconds, effect, slotSeconds).entries()) {
      const height = 6 + level * (distorted ? 38 : 28)
      ctx.fillRect(r.x + 50 + i * 12, cy - height / 2, 7, height)
    }
  }

  private drawHeadline(text: string): void {
    const { ctx } = this
    const r = REGIONS.headline
    const band = ctx.createLinearGradient(0, r.y, 0, r.y + r.h)
    band.addColorStop(0, '#24509c')
    band.addColorStop(0.5, '#12316f')
    band.addColorStop(1, COLOR.navy)
    ctx.fillStyle = band
    ctx.fillRect(r.x, r.y, r.w, r.h)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
    ctx.fillRect(r.x, r.y, r.w, 3)
    ctx.fillStyle = COLOR.accent
    ctx.fillRect(SCREEN.margin, r.y + 17, 10, r.h - 31)
    ctx.font = `900 50px ${FONT}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const x = SCREEN.margin + 28
    this.drawTelop(text, x, r.y + r.h / 2 + 3, r.w - x - SCREEN.margin, COLOR.white, COLOR.navyDark, 8)
  }

  /** 映像の左上に置く、文字数に合わせた幅の見出し。 */
  private drawFootageHeadline(text: string, urgent: boolean): void {
    const { ctx } = this
    const [x, y, h, pad] = [SCREEN.margin, 78, 58, 26]
    ctx.font = `900 38px ${FONT}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const width = Math.min(ctx.measureText(text).width, 960)
    const band = ctx.createLinearGradient(0, y, 0, y + h)
    band.addColorStop(0, urgent ? 'rgba(206, 24, 38, 0.96)' : 'rgba(36, 80, 156, 0.94)')
    band.addColorStop(1, urgent ? 'rgba(112, 6, 16, 0.96)' : 'rgba(11, 31, 75, 0.94)')
    ctx.fillStyle = band
    ctx.fillRect(x, y, width + pad * 2, h)
    ctx.fillStyle = urgent ? COLOR.white : COLOR.accent
    ctx.fillRect(x, y, 9, h)
    this.drawTelop(text, x + pad, y + h / 2 + 2, width, COLOR.white, COLOR.navyDark, 6)
  }

  /** 映像の下に重ねる、縁取りの字幕。 */
  private drawSubtitle(sentence: string, corruptedTail: string | undefined, corruptSeconds: number | null): void {
    const { ctx } = this
    const { height, width } = TV_CANVAS_SIZE
    const shade = ctx.createLinearGradient(0, height - 170, 0, height)
    shade.addColorStop(0, 'rgba(0, 6, 24, 0)')
    shade.addColorStop(1, 'rgba(0, 6, 24, 0.72)')
    ctx.fillStyle = shade
    ctx.fillRect(0, height - 170, width, 170)
    this.drawSentence(sentence, corruptedTail, corruptSeconds, {
      x: SCREEN.margin,
      centerY: 662,
      maxWidth: width - SCREEN.margin * 2,
      size: 31,
      ink: COLOR.white,
      look: 'outline',
    })
  }

  /** 本文と予想表の下地。高さを返す。 */
  private drawBodyBand(): number {
    const { ctx } = this
    const r = REGIONS.body
    const height = r.h - SCREEN.tickerHeight
    const band = ctx.createLinearGradient(0, r.y, 0, r.y + height)
    band.addColorStop(0, 'rgba(255, 255, 255, 0.97)')
    band.addColorStop(1, 'rgba(208, 217, 231, 0.95)')
    ctx.fillStyle = band
    ctx.fillRect(r.x, r.y, r.w, height)
    return height
  }

  /** 地域を横に並べた、あすの予想表。 */
  private drawForecast(columns: readonly Forecast[], r: Rect): void {
    const { ctx } = this
    const rowHeight = r.h / 3
    ctx.fillStyle = 'rgba(232, 238, 247, 0.96)'
    ctx.fillRect(r.x, r.y, r.w, r.h)
    const labelWidth = 176
    const width = (r.w - labelWidth) / columns.length
    ctx.fillStyle = '#1c3f86'
    ctx.fillRect(r.x, r.y, r.w, rowHeight)
    ctx.fillStyle = 'rgba(28, 63, 134, 0.14)'
    ctx.fillRect(r.x, r.y + rowHeight, labelWidth, rowHeight * 2)
    ctx.fillRect(r.x, r.y + rowHeight * 2 - 1, r.w, 2)
    for (const [i] of columns.entries()) ctx.fillRect(r.x + labelWidth + i * width - 1, r.y, 2, rowHeight * 3)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const cell = (text: string, x: number, row: number, maxWidth: number): void => {
      ctx.fillStyle = row === 0 ? COLOR.white : '#0a1633'
      ctx.fillText(text, r.x + x, r.y + (row + 0.5) * rowHeight + 1, maxWidth - 14)
    }
    ctx.font = `800 22px ${FONT}`
    for (const [row, text] of ['あすの予想', '天気・気温', '降水確率'].entries()) cell(text, labelWidth / 2, row, labelWidth)
    ctx.font = `700 24px ${FONT}`
    for (const [i, { area, weather, temperature, rain }] of columns.entries()) {
      for (const [row, text] of [area, `${weather}　${temperature}`, rain].entries()) cell(text, labelWidth + (i + 0.5) * width, row, width)
    }
  }

  /** 原稿の1文。corruptSeconds はその文が崩れ始めてからの経過秒。正常時は null。 */
  private drawBody(sentence: string, corruptedTail: string | undefined, corruptSeconds: number | null): void {
    const { y, w } = REGIONS.body
    const height = this.drawBodyBand()
    const x = SCREEN.margin + 28
    this.drawSentence(sentence, corruptedTail, corruptSeconds, {
      x,
      centerY: y + height / 2 + 1,
      maxWidth: w - x - SCREEN.margin,
      size: 30,
      ink: '#0a1633',
      look: 'plain',
    })
  }

  private drawSentence(sentence: string, corruptedTail: string | undefined, corruptSeconds: number | null, style: SentenceStyle): void {
    const { ctx } = this
    const { maxWidth, size, centerY, ink, look } = style
    ctx.font = `700 ${size}px ${FONT}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'

    const chars = [...sentence]
    const tail = corruptSeconds === null ? [] : [...(corruptedTail ?? '')]
    const start = chars.length - tail.length
    const flickerStep = Math.floor((corruptSeconds ?? 0) * 12)

    const placed: { char: string; x: number; line: number; broken: boolean; index: number }[] = []
    let x = 0
    let line = 0
    let widest = 0
    chars.forEach((original, index) => {
      // 崩れた文字は、ときどき別の字に化ける
      const broken = index >= start
      const flips = broken && hash(flickerStep * 7 + index * 3) < 0.03
      const char = flips ? tail[Math.floor(hash(flickerStep * 17 + index) * tail.length)] : broken ? tail[index - start] : original
      const width = ctx.measureText(char).width
      // 句読点は行頭に送らず、行末に詰める
      if (x + width > maxWidth && !'、。'.includes(char)) {
        x = 0
        line++
      }
      placed.push({ char, x, line, broken, index })
      x += width
      widest = Math.max(widest, x)
    })
    const lineHeight = 38
    // 崩れた文字は、色も縁も正しい文字と同じまま、わずかに震える
    const jitterOf = (index: number, broken: boolean): number => (broken ? (hash(flickerStep * 5 + index) - 0.5) * 5 : 0)
    const top = centerY - (line * lineHeight) / 2
    const x0 = style.x + (look === 'plain' ? 0 : (maxWidth - widest) / 2)
    if (look === 'plate') this.fillRounded(x0 - 20, top - 28, widest + 40, line * lineHeight + 54, 10, COMMENTARY_COLOR.shade)
    if (look === 'outline') {
      // 看板など、映像の中の明るい字と重なっても読めるようにする
      this.fillRounded(x0 - 22, top - 30, widest + 44, line * lineHeight + 58, 8, 'rgba(0, 6, 24, 0.6)')
      // 隣の字に重ならないよう、縁だけを先に描く
      ctx.lineJoin = 'round'
      ctx.lineWidth = 8
      ctx.strokeStyle = COLOR.navyDark
      for (const { char, x: cx, line: row, index, broken } of placed) ctx.strokeText(char, x0 + cx, top + row * lineHeight + jitterOf(index, broken))
      // 残すと、ワイプの枠の角まで丸くなる
      ctx.lineJoin = 'miter'
    }
    for (const { char, x: cx, line: row, broken, index } of placed) {
      ctx.fillStyle = ink
      ctx.fillText(char, x0 + cx, top + row * lineHeight + jitterOf(index, broken))
    }
  }

  private drawTicker(broadcastSeconds: number, { items, alert }: Ticker): void {
    const { ctx } = this
    const { x: left, y, w, h } = TICKER_RECT
    const labelWidth = 128
    ctx.fillStyle = COLOR.navyDark
    ctx.fillRect(left, y, w, h)
    ctx.font = `700 24px ${FONT}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const text = items.map((item) => `${item}　　◆　　`).join('')
    const width = ctx.measureText(text).width
    ctx.fillStyle = '#e8eefb'
    for (
      let x = labelWidth + 20 - ((broadcastSeconds * SCREEN.tickerSpeed) % width);
      x < w;
      x += width
    ) {
      ctx.fillText(text, x, y + h / 2 + 1)
    }
    ctx.fillStyle = COLOR.accent
    ctx.fillRect(left, y, labelWidth, h)
    ctx.fillStyle = COLOR.white
    ctx.textAlign = 'center'
    ctx.fillText(alert ? '被害情報' : 'お知らせ', labelWidth / 2, y + h / 2 + 1)
  }

  private drawDebug(): void {
    const { ctx } = this
    if (this.debug.showRegions) {
      ctx.strokeStyle = '#00ff66'
      ctx.fillStyle = '#00ff66'
      ctx.lineWidth = 3
      ctx.font = 'bold 22px monospace'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'bottom'
      for (const id of HIT_PRIORITY) {
        const r = this.debug.layout && LAYOUT_REGIONS[this.debug.layout][id]
        if (!r) continue
        ctx.strokeRect(r.x, r.y, r.w, r.h)
        ctx.fillText(id, r.x + 6, r.y + r.h - 4)
      }
      ctx.strokeStyle = '#ff40ff'
      const { frame, layout } = this
      const photo = frame && !frame.interlude && !frame.commentary && frame.news.photo && layout !== 'studio' ? PHOTO_RECT : null
      for (const extra of [this.debug.propRect, photo, frame?.effects.clock ? CLOCK_RECT : null]) if (extra) ctx.strokeRect(extra.x, extra.y, extra.w, extra.h)
    }
    const p = this.debug.lastPoint
    if (p) {
      ctx.strokeStyle = '#ffff00'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(p.x - 14, p.y)
      ctx.lineTo(p.x + 14, p.y)
      ctx.moveTo(p.x, p.y - 14)
      ctx.lineTo(p.x, p.y + 14)
      ctx.stroke()
    }
  }
}
