import { ANOMALY_TIMING } from './broadcastConfig.ts'
import { smooth } from './kit.ts'
import type { ScriptContent } from './newsFeed.ts'
import { FONT, type TvEffect } from './tvCanvas.ts'

interface ChartItem {
  label: string
  value: number
}

/** bars: 項目ごとの横棒 / ring: 割合の輪 / line: 時刻ごとの折れ線。actual より後ろの点は予測 */
export type Chart = { title: string; note: string; unit: string; items: readonly ChartItem[] } & (
  | { kind: 'bars' }
  | { kind: 'ring' }
  | { kind: 'line'; actual: number; limit: ChartItem }
)

/**
 * 解説の題材。書くのは正しい内容だけで、異変は anomalies.ts が重ねる。原稿の数字は図表と一致させる。
 * 報道の原稿ではなく、解説者が視聴者へ語りかける話し言葉で書く。1行（全角36字）に収める
 */
export interface CommentaryContent extends ScriptContent {
  chart: Chart
}

export const COMMENTARIES: readonly CommentaryContent[] = [
  {
    id: 'EXP-01',
    headline: '不審火はなぜ夜に集中するのか',
    body: [
      '不審火とみられる火災が、今月だけで17件も起きています。',
      'こちらのグラフをご覧ください。最も多いのは、南区の5件です。',
      '時間帯を調べると、午後10時から午前4時の間に集中しています。',
      '人目が減る時間に、屋外のごみや自転車のカバーが狙われるわけです。',
      'ですから、家の周りに燃えやすい物を置かないことが何より大切です。',
      '消防も、今月末まで夜間の見回りを続けることにしています。',
    ],
    chart: {
      kind: 'bars',
      title: '不審火の件数（今月・地区別）',
      note: '計17件　市消防局まとめ',
      unit: '件',
      items: [
        { label: '南区', value: 5 },
        { label: '東区', value: 4 },
        { label: '西区', value: 3 },
        { label: '湾岸区', value: 3 },
        { label: '中央区', value: 2 },
      ],
    },
  },
  {
    id: 'EXP-02',
    headline: '65歳以上が3割 地域はどう支える',
    body: [
      '65歳以上の方の割合が、とうとう30%に達しました。',
      'この図のとおり、働く世代が59%、14歳以下は11%です。',
      '10年前と比べますと、65歳以上は6ポイントも増えているんですね。',
      '一人で暮らす方も多く、見守りの担い手が足りていません。',
      'そこで市は、配達の事業者などと協力して見守りを広げる方針です。',
      'ご近所で声をかけ合うことが、これまで以上に大切になります。',
    ],
    chart: {
      kind: 'ring',
      title: '市の人口の内訳（年齢別）',
      note: '市の統計から作成',
      unit: '%',
      items: [
        { label: '14歳以下', value: 11 },
        { label: '15〜64歳', value: 59 },
        { label: '65歳以上', value: 30 },
      ],
    },
  },
  {
    id: 'EXP-03',
    headline: '冬の電力 なぜ余力があるのか',
    body: [
      '冬は電力が足りるのか、気になる方も多いと思います。',
      '今夜の需要は、午後8時ごろの400万キロワットがピークでした。',
      'このあとは暖房を切る家庭が増え、明け方にかけて下がる見込みです。',
      '緑の線が供給力です。450万キロワットあり、余力は十分です。',
      'ただし寒波が来た日は、朝と夕方の使い過ぎに気をつけてください。',
      '使わない部屋の明かりを消すだけでも、節電の効果がありますよ。',
    ],
    chart: {
      kind: 'line',
      title: '今夜の電力需要（万kW）',
      note: '点線は予測',
      unit: '',
      actual: 2,
      limit: { label: '供給力', value: 450 },
      items: [
        { label: '18時', value: 380 },
        { label: '20時', value: 400 },
        { label: '22時', value: 360 },
        { label: '0時', value: 310 },
        { label: '2時', value: 280 },
        { label: '4時', value: 285 },
        { label: '6時', value: 340 },
      ],
    },
  },
]

/** フリップの論理座標。番組画面（1280x720）に映る大きさと揃えてある。 */
export const CHART_SIZE = { width: 794, height: 348 } as const

/** ANM-55: 棒グラフに加わる行 */
const THIS_ROOM: ChartItem = { label: '今夜・この部屋', value: 1 }
/** ANM-56: 100% を超えて加わる内訳 */
const NOT_HUMAN: ChartItem = { label: '人以外', value: 37 }
/** 棒グラフは、いつも6行分の高さで並べる。行が増えても、ほかの行は動かない */
const BAR_ROWS = 6

const INK = '#33261b'
const FAINT = '#7a6c5e'
const WARN = '#c8152d'
const RING_COLORS = ['#a9c9b0', '#3f7f8c', '#d47a22', '#1a1014'] as const

type Ctx = CanvasRenderingContext2D

function write(ctx: Ctx, text: string, x: number, y: number, size: number, align: CanvasTextAlign, color: string = INK): void {
  ctx.font = `800 ${size}px ${FONT}`
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}

function drawBars(ctx: Ctx, { items, unit }: Chart, intruding: number): void {
  const [top, left, scale] = [74, 236, 84]
  const step = (CHART_SIZE.height - top - 14) / BAR_ROWS
  const row = ({ label, value }: ChartItem, index: number, grown: number, color: string): void => {
    const y = top + step * (index + 0.5)
    write(ctx, label, left - 18, y, 29, 'right', color === WARN ? WARN : INK)
    ctx.fillStyle = color
    ctx.fillRect(left, y - 14, value * scale * grown, 28)
    write(ctx, `${value}${unit}`, left + value * scale * grown + 14, y, 30, 'left', color === WARN ? WARN : INK)
  }
  const most = Math.max(...items.map(({ value }) => value))
  for (const [i, item] of items.entries()) row(item, i, 1, item.value === most ? '#d47a22' : '#3f7f8c')
  if (intruding > 0) {
    ctx.globalAlpha = Math.min(intruding * 2, 1)
    row(THIS_ROOM, items.length, intruding, WARN)
    ctx.globalAlpha = 1
  }
  ctx.fillStyle = FAINT
  ctx.fillRect(left - 2, top, 3, step * BAR_ROWS)
}

function drawRing(ctx: Ctx, { items, unit }: Chart, excess: number): void {
  const [x, y, outer, inner] = [184, 206, 122, 62]
  const arc = (from: number, to: number, radius: number, color: string): void => {
    const angle = (percent: number): number => (percent / 100) * Math.PI * 2 - Math.PI / 2
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, radius, angle(from), angle(to))
    ctx.arc(x, y, inner, angle(to), angle(from), true)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = '#f7f1e4'
    ctx.lineWidth = 4
    ctx.stroke()
  }
  const legend = ({ label, value }: ChartItem, index: number, color: string): void => {
    const rowY = 112 + index * 58
    ctx.fillStyle = color
    ctx.fillRect(372, rowY - 15, 30, 30)
    write(ctx, label, 420, rowY, 33, 'left')
    write(ctx, `${value}${unit}`, 740, rowY, 40, 'right')
  }
  let sum = 0
  for (const [i, item] of items.entries()) {
    arc(sum, sum + item.value, outer, RING_COLORS[i])
    legend(item, i, RING_COLORS[i])
    sum += item.value
  }
  if (excess > 0) {
    // 一周しても止まらず、最初の内訳の上へ重なっていく
    const color = RING_COLORS[items.length]
    arc(sum, sum + NOT_HUMAN.value * excess, outer + 12, color)
    ctx.globalAlpha = excess
    legend(NOT_HUMAN, items.length, color)
    ctx.globalAlpha = 1
  }
  write(ctx, '人口', x, y, 34, 'center')
}

function drawLine(ctx: Ctx, { items, actual, limit }: Chart & { kind: 'line' }, collapse: number): void {
  const [left, right, top, bottom] = [70, 748, 88, 296]
  const xAt = (index: number): number => left + 30 + ((right - left - 60) * index) / (items.length - 1)
  const yAt = (value: number): number => bottom - ((bottom - top) * value) / 500
  // 途切れる点。ここから先の予測は消える
  const last = actual + 1
  const points = items.map(({ value }, i) => ({ x: xAt(i), value: i === last ? value * (1 - collapse) : value, shown: i > last ? 1 - collapse : 1 }))

  ctx.lineWidth = 2
  for (let value = 0; value <= 400; value += 100) {
    ctx.strokeStyle = value === 0 ? FAINT : 'rgba(122, 108, 94, 0.25)'
    ctx.beginPath()
    ctx.moveTo(left, yAt(value))
    ctx.lineTo(right, yAt(value))
    ctx.stroke()
    write(ctx, String(value), left - 10, yAt(value), 20, 'right', FAINT)
  }
  ctx.strokeStyle = '#2f8a57'
  ctx.lineWidth = 3
  ctx.setLineDash([16, 8])
  ctx.beginPath()
  ctx.moveTo(left, yAt(limit.value))
  ctx.lineTo(right, yAt(limit.value))
  ctx.stroke()
  write(ctx, `${limit.label} ${limit.value}`, right, yAt(limit.value) - 17, 24, 'right', '#2f8a57')

  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (let i = 1; i < points.length; i++) {
    const [from, to] = [points[i - 1], points[i]]
    ctx.globalAlpha = to.shown
    ctx.strokeStyle = i === last && collapse > 0 ? WARN : '#3f7f8c'
    ctx.setLineDash(i > actual ? [4, 13] : [])
    ctx.beginPath()
    ctx.moveTo(from.x, yAt(from.value))
    ctx.lineTo(to.x, yAt(to.value))
    ctx.stroke()
  }
  ctx.setLineDash([])
  for (const [i, { x, value, shown }] of points.entries()) {
    const fallen = i === last && collapse > 0
    ctx.globalAlpha = shown
    ctx.fillStyle = fallen ? WARN : i > actual ? '#93bcc2' : '#3f7f8c'
    ctx.beginPath()
    ctx.arc(x, yAt(value), 9, 0, Math.PI * 2)
    ctx.fill()
    // 供給力の線と重ならないよう、数値は点の下に書く
    if (fallen) write(ctx, String(Math.round(value)), x + 20, yAt(value) - 22, 38, 'left', WARN)
    else write(ctx, String(value), x, yAt(value) + 27, 26, 'center')
    ctx.globalAlpha = 1
    write(ctx, items[i].label, x, bottom + 26, 25, 'center')
  }
}

/** フリップの一面を描く。effect は図表の異変、seconds はそれが現れてからの秒数。 */
export function drawChart(ctx: Ctx, chart: Chart, effect: TvEffect | null, seconds: number): void {
  const { width, height } = CHART_SIZE
  const progress = smooth(0, ANOMALY_TIMING.chartSeconds, seconds)
  const on = (id: TvEffect): number => (effect === id ? progress : 0)
  ctx.fillStyle = '#f7f1e4'
  ctx.fillRect(0, 0, width, height)
  // 報道の帯に見えないよう、題は紙に直接書いて下線を引く
  write(ctx, chart.title, 24, 30, 34, 'left')
  write(ctx, chart.note, width - 24, 32, 21, 'right', FAINT)
  ctx.fillStyle = '#d47a22'
  ctx.fillRect(24, 54, width - 48, 4)
  if (chart.kind === 'bars') drawBars(ctx, chart, on('thisRoomRow'))
  else if (chart.kind === 'ring') drawRing(ctx, chart, on('notHumanShare'))
  else drawLine(ctx, chart, on('zeroForecast'))
}
