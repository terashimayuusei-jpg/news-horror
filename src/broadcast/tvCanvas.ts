import { ANCHOR_MOTION, ANOMALY_TIMING } from './broadcastConfig.ts'
import { clamp01 } from './kit.ts'
import type { NewsContent, VideoCaption } from './newsFeed.ts'

export const TV_CANVAS_SIZE = { width: 1280, height: 720 } as const

export type RegionId = 'video' | 'anchor' | 'headline' | 'body' | 'audio'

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

/** 描画とクリック判定で共有する領域（1280x720 基準、左上原点）。 */
export const REGIONS: Readonly<Record<RegionId, Rect>> = {
  video: { x: 0, y: 0, w: 1280, h: 500 },
  anchor: { x: 812, y: 146, w: 440, h: 338 },
  headline: { x: 0, y: 500, w: 1280, h: 84 },
  body: { x: 0, y: 584, w: 1280, h: 136 },
  audio: { x: 1088, y: 84, w: 164, h: 48 },
}

/** 重なった領域は先頭ほど優先する。 */
const HIT_PRIORITY: readonly RegionId[] = ['audio', 'headline', 'body', 'anchor', 'video']

const FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", "Meiryo", sans-serif'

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

const COLOR = {
  navy: '#0b1f4b',
  navyDark: '#050d24',
  accent: '#c8152d',
  white: '#ffffff',
} as const

const EFFECT = {
  noiseCells: 900,
  recoveryFlash: 0.35,
} as const

/** 文面以外の描画で表す異変。 */
export type TvEffect = 'zombie' | 'distortedAnchor' | 'distortedAudio' | 'corruptedBody'

/** alert は遠方被害の続報が入っている状態。 */
export interface Ticker {
  items: readonly string[]
  alert: boolean
}

/** standby: 放送開始前（光るだけで何も映さない） / on: 放送中 / ended: 放送終了 / lost: 受信途絶 / off: 電源断 */
export type Signal = 'standby' | 'on' | 'ended' | 'lost' | 'off'

export interface BroadcastFrame {
  news: NewsContent
  effect: TvEffect | null
  /** 枠が始まってからの秒数 */
  slotSeconds: number
  /** 番組が始まってからの秒数。時計とティッカーに使う */
  broadcastSeconds: number
  ticker: Ticker
  /** 正解直後のノイズ収束（0→1）。それ以外は null。 */
  recovery: number | null
  signal: Signal
  /** DEV のヒットボックス表示用 */
  debugHitRect: Rect | null
}

export interface TvDebugOverlay {
  showRegions: boolean
  lastPoint: CanvasPoint | null
}

export function containsPoint(r: Rect, point: CanvasPoint): boolean {
  return point.x >= r.x && point.x < r.x + r.w && point.y >= r.y && point.y < r.y + r.h
}

export function hitTest(point: CanvasPoint): RegionId | null {
  for (const id of HIT_PRIORITY) {
    if (containsPoint(REGIONS[id], point)) return id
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

/** 音量メーターの各バー（0〜1）。soundManager.ts の合成音もこの値に合わせて鳴らす。 */
export function audioMeter(time: number, distorted: boolean): number[] {
  // 異常時は振り切れと無音が不規則に入れ替わる
  if (distorted) {
    const step = Math.floor(time * 10)
    const open = hash(step * 7.3) < 0.7
    return Array.from({ length: SCREEN.waveBars }, (_, i) => (open && hash(step * 31 + i) < 0.8 ? 1 : 0))
  }
  const trail = [0, 0.05, 0.1, 0.16]
  const level = trail.reduce((sum, delay) => sum + speechLevel(time - delay), 0) / trail.length
  return Array.from({ length: SCREEN.waveBars }, (_, i) =>
    Math.min(level * (0.8 + 0.9 * Math.abs(Math.sin(time * 6 + i * 1.3))), 1),
  )
}

/** 3D 映像の上に重ねる番組 UI。何も描かない部分は透明のまま残す。 */
export class TvCanvas {
  readonly canvas: HTMLCanvasElement
  readonly debug: TvDebugOverlay = { showRegions: false, lastPoint: null }
  frame: BroadcastFrame | null = null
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
      if (frame?.signal === 'ended') this.drawNotice('本日の放送は終了しました')
      else if (frame?.signal === 'lost') this.drawNoise(1)
    } else {
      const { news, effect, slotSeconds, broadcastSeconds, ticker, recovery } = frame
      this.drawTopShade()
      this.drawWipeFrame()
      this.drawStationLogo()
      this.drawCaption(news.caption)
      this.drawClock(broadcastSeconds)
      this.drawAudioIcon(elapsedSeconds, effect === 'distortedAudio')
      this.drawHeadline(news.headline)
      this.drawBody(news, effect === 'corruptedBody' ? slotSeconds : null)
      this.drawTicker(broadcastSeconds, ticker)
      if (recovery !== null) {
        this.drawNoise(1 - recovery)
        ctx.fillStyle = `rgba(255, 255, 255, ${EFFECT.recoveryFlash * (1 - recovery)})`
        ctx.fillRect(0, 0, TV_CANVAS_SIZE.width, TV_CANVAS_SIZE.height)
      }
    }
    if (import.meta.env.DEV) this.drawDebug()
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

  private drawCaption({ kind, place }: VideoCaption): void {
    const { ctx } = this
    const x = SCREEN.margin
    const y = 82
    const h = 36
    const live = kind === 'live'
    const badge = live ? 'LIVE 中継' : '資料映像'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.font = `800 22px ${FONT}`
    const badgeWidth = ctx.measureText(badge).width + 24
    ctx.fillStyle = live ? COLOR.accent : '#4c566a'
    ctx.fillRect(x, y, badgeWidth, h)
    ctx.fillStyle = COLOR.white
    ctx.fillText(badge, x + 12, y + h / 2 + 1)
    const placeWidth = ctx.measureText(place).width + 28
    ctx.fillStyle = 'rgba(5, 13, 36, 0.82)'
    ctx.fillRect(x + badgeWidth, y, placeWidth, h)
    ctx.fillStyle = COLOR.white
    ctx.fillText(place, x + badgeWidth + 14, y + h / 2 + 1)
  }

  private drawClock(broadcastSeconds: number): void {
    const { ctx } = this
    const total = (SCREEN.clockStartSeconds + Math.floor(broadcastSeconds)) % (24 * 60 * 60)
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

  private drawAudioIcon(elapsedSeconds: number, distorted: boolean): void {
    const { ctx } = this
    const r = REGIONS.audio
    const cy = r.y + r.h / 2
    ctx.fillStyle = 'rgba(5, 13, 36, 0.72)'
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
    for (const [i, level] of audioMeter(elapsedSeconds, distorted).entries()) {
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

  /** corruptSeconds は本文が崩れ始めてからの経過秒。正常時は null。 */
  private drawBody({ body, corruptedTail }: NewsContent, corruptSeconds: number | null): void {
    const { ctx } = this
    const r = REGIONS.body
    const height = r.h - SCREEN.tickerHeight
    const band = ctx.createLinearGradient(0, r.y, 0, r.y + height)
    band.addColorStop(0, 'rgba(255, 255, 255, 0.97)')
    band.addColorStop(1, 'rgba(208, 217, 231, 0.95)')
    ctx.fillStyle = band
    ctx.fillRect(r.x, r.y, r.w, height)
    ctx.font = `700 30px ${FONT}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const x0 = SCREEN.margin + 28
    const maxWidth = r.w - x0 - SCREEN.margin

    const chars = [...body]
    const tail = corruptSeconds === null ? [] : [...(corruptedTail ?? '')]
    const progress = clamp01(((corruptSeconds ?? 0) - ANOMALY_TIMING.bodyDelay) / ANOMALY_TIMING.bodySeconds)
    const start = chars.length - tail.length
    const flickerStep = Math.floor((corruptSeconds ?? 0) * 12)

    const placed: { char: string; x: number; line: number; broken: boolean; index: number }[] = []
    let x = 0
    let line = 0
    chars.forEach((original, index) => {
      // 文末に近い文字ほど早く崩れ、前へ向かって広がる
      const rank = index < start ? 2 : ((chars.length - 1 - index) / tail.length) * 0.8 + hash(index * 3) * 0.2
      const broken = rank < progress
      const settling = broken && progress - rank < 0.12
      const char = settling
        ? tail[Math.floor(hash(flickerStep * 17 + index) * tail.length)]
        : broken
          ? tail[index - start]
          : original
      const width = ctx.measureText(char).width
      // 句読点は行頭に送らず、行末に詰める
      if (x + width > maxWidth && !'、。'.includes(char)) {
        x = 0
        line++
      }
      placed.push({ char, x, line, broken, index })
      x += width
    })
    const lineHeight = 38
    const top = r.y + height / 2 + 1 - (line * lineHeight) / 2
    for (const { char, x: cx, line: row, broken, index } of placed) {
      const jitter = broken ? (hash(flickerStep * 5 + index) - 0.5) * 7 : 0
      const y = top + row * lineHeight + jitter
      if (broken) {
        ctx.fillStyle = 'rgba(150, 0, 12, 0.35)'
        ctx.fillText(char, x0 + cx + jitter * 0.9, y + 3)
      }
      ctx.fillStyle = broken ? '#4a0008' : '#0a1633'
      ctx.fillText(char, x0 + cx, y)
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
        const r = REGIONS[id]
        ctx.strokeRect(r.x, r.y, r.w, r.h)
        ctx.fillText(id, r.x + 6, r.y + r.h - 4)
      }
      const extra = this.frame?.debugHitRect
      if (extra) {
        ctx.strokeStyle = '#ff40ff'
        ctx.strokeRect(extra.x, extra.y, extra.w, extra.h)
      }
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
