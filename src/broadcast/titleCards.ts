import { INTERLUDE } from './broadcastConfig.ts'
import { clamp01, smooth } from './kit.ts'

/** ニュースの合間のパート。opening: 番組の始まり / link: 次のニュースへのつなぎ / eyecatch: 途中の区切り / ending: 番組の終わり */
export type InterludeKind = keyof typeof INTERLUDE.seconds

export interface Interlude {
  kind: InterludeKind
  /** パートが始まってからの秒数 */
  seconds: number
  /** アイキャッチで予告する、この後のニュースの見出し */
  upcoming: readonly string[]
}

/** 番組UI（tvCanvas.ts）と共有する見た目。 */
export interface CardStyle {
  width: number
  height: number
  font: string
  navy: string
  navyDark: string
  accent: string
  white: string
  station: string
  program: string
}

/** 番組タイトルの一枚絵が、スタジオの映像を覆っている濃さ（0〜1）。 */
export function cardLevel({ kind, seconds }: Interlude): number {
  if (kind === 'eyecatch') return 1
  if (kind === 'ending' || kind === 'link') return 0
  const { openingCardSeconds, dissolveSeconds } = INTERLUDE
  return 1 - smooth(openingCardSeconds - dissolveSeconds, openingCardSeconds, seconds)
}

const GREETING: Readonly<Record<InterludeKind, string>> = {
  opening: 'こんばんは　今夜のニュースをお伝えします',
  link: '続いてのニュースです',
  eyecatch: '',
  ending: '今夜はここまで　おやすみなさい',
}

/** ゆっくり流れる光の帯と、奥で回る同心の輪。 */
function drawBackdrop(ctx: CanvasRenderingContext2D, seconds: number, { width, height, navyDark }: CardStyle): void {
  const base = ctx.createLinearGradient(0, 0, width, height)
  base.addColorStop(0, navyDark)
  base.addColorStop(0.55, '#123373')
  base.addColorStop(1, navyDark)
  ctx.fillStyle = base
  ctx.fillRect(0, 0, width, height)

  ctx.save()
  ctx.translate(width * 0.78, height * 0.46)
  ctx.lineCap = 'round'
  for (let i = 0; i < 6; i++) {
    const radius = 90 + i * 62
    const start = seconds * (i % 2 === 0 ? 0.22 : -0.16) + i * 1.1
    ctx.strokeStyle = `rgba(140, 184, 255, ${0.3 - i * 0.04})`
    ctx.lineWidth = 3 + (i % 3) * 5
    ctx.beginPath()
    ctx.arc(0, 0, radius, start, start + Math.PI * (0.9 + (i % 3) * 0.3))
    ctx.stroke()
  }
  ctx.restore()

  for (let i = 0; i < 4; i++) {
    const x = ((seconds * (70 + i * 34) + i * 430) % (width + 600)) - 300
    const beam = ctx.createLinearGradient(x - 170, 0, x + 170, 0)
    beam.addColorStop(0, 'rgba(120, 170, 255, 0)')
    beam.addColorStop(0.5, `rgba(150, 192, 255, ${0.09 + i * 0.015})`)
    beam.addColorStop(1, 'rgba(120, 170, 255, 0)')
    ctx.save()
    ctx.transform(1, 0, -0.35, 1, height * 0.17, 0)
    ctx.fillStyle = beam
    ctx.fillRect(x - 170, 0, 340, height)
    ctx.restore()
  }
}

/** 局名を添えた番組タイトル。progress は左から現れきるまでの進み（0〜1）。 */
function drawTitle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, progress: number, style: CardStyle): void {
  const { font, navy, accent, white, station, program } = style
  ctx.save()
  ctx.beginPath()
  ctx.rect(x - 30, y - size * 1.7, (style.width - x + 30) * progress, size * 3)
  ctx.clip()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const badge = size * 0.36
  ctx.font = `900 ${badge}px ${font}`
  const badgeWidth = ctx.measureText(station).width + badge * 1.1
  ctx.fillStyle = white
  ctx.fillRect(x, y - size * 1.34, badgeWidth, badge * 1.5)
  ctx.fillStyle = accent
  ctx.fillRect(x, y - size * 1.34, badge * 0.25, badge * 1.5)
  ctx.fillStyle = navy
  ctx.fillText(station, x + badge * 0.62, y - size * 1.34 + badge * 0.79)
  ctx.font = `900 ${size}px ${font}`
  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)'
  ctx.shadowBlur = 14
  ctx.shadowOffsetY = 5
  ctx.fillStyle = white
  ctx.fillText(program, x, y)
  const titleWidth = ctx.measureText(program).width
  ctx.shadowColor = 'transparent'
  ctx.fillStyle = accent
  ctx.fillRect(x, y + size * 0.68, titleWidth, Math.max(size * 0.07, 4))
  ctx.restore()
}

/** この後のニュースの見出しを、1本ずつ順に出す。 */
function drawUpcoming(ctx: CanvasRenderingContext2D, { seconds, upcoming }: Interlude, style: CardStyle): void {
  const { width, font, accent, white } = style
  const x = 96
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.globalAlpha = smooth(0.7, 1.1, seconds)
  ctx.font = `800 34px ${font}`
  ctx.fillStyle = white
  ctx.fillText('このあとは', x, 332)
  for (const [i, headline] of upcoming.entries()) {
    const shown = smooth(1 + i * 0.6, 1.5 + i * 0.6, seconds)
    const y = 376 + i * 104
    const left = x - (1 - shown) * 60
    ctx.globalAlpha = shown
    ctx.fillStyle = 'rgba(4, 12, 34, 0.78)'
    ctx.fillRect(left, y, width - x * 2, 84)
    ctx.fillStyle = accent
    ctx.fillRect(left, y, 10, 84)
    ctx.font = `800 42px ${font}`
    ctx.fillStyle = white
    ctx.fillText(headline, left + 36, y + 44, width - x * 2 - 64)
  }
  ctx.globalAlpha = 1
}

/** スタジオの全景に重ねる、挨拶の帯。 */
function drawGreeting(ctx: CanvasRenderingContext2D, text: string, level: number, { width, font, navy, accent, white }: CardStyle): void {
  if (level <= 0) return
  const [y, h] = [560, 84]
  ctx.save()
  ctx.globalAlpha = level
  const band = ctx.createLinearGradient(0, y, width, y)
  band.addColorStop(0, navy)
  band.addColorStop(0.7, 'rgba(18, 49, 111, 0.92)')
  band.addColorStop(1, 'rgba(18, 49, 111, 0)')
  ctx.fillStyle = band
  ctx.fillRect(0, y, width, h)
  ctx.fillStyle = accent
  ctx.fillRect(28, y + 17, 10, h - 34)
  ctx.font = `800 42px ${font}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = white
  ctx.fillText(text, 56, y + h / 2 + 2, width - 160)
  ctx.restore()
}

/** ニュースの合間のパートを描く。タイトルの出ていない間は、下のスタジオ映像が透けて見える。 */
export function drawInterlude(ctx: CanvasRenderingContext2D, interlude: Interlude, style: CardStyle): void {
  const { kind, seconds } = interlude
  const card = cardLevel(interlude)
  const { openingCardSeconds, endingFadeSeconds } = INTERLUDE
  if (kind !== 'eyecatch') {
    const start = kind === 'opening' ? openingCardSeconds + 0.3 : kind === 'link' ? 0.1 : 0.6
    drawGreeting(ctx, GREETING[kind], smooth(start, start + 0.4, seconds), style)
  }
  if (card > 0) {
    ctx.save()
    ctx.globalAlpha = card
    // 溶けて替わる間も下の図形が透けないよう、濃さは背景とタイトルで共有する
    drawBackdrop(ctx, seconds, style)
    if (kind === 'opening') drawTitle(ctx, 120, 372, 124, smooth(0.4, 1.5, seconds), style)
    else {
      drawTitle(ctx, 96, 190, 76, smooth(0.1, 0.8, seconds), style)
      drawUpcoming(ctx, interlude, style)
    }
    ctx.restore()
  }
  if (kind === 'ending') {
    const end = INTERLUDE.seconds.ending
    ctx.fillStyle = `rgba(4, 8, 18, ${clamp01(smooth(end - endingFadeSeconds, end, seconds))})`
    ctx.fillRect(0, 0, style.width, style.height)
  }
}
