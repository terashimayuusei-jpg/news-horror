import type { WebGPURenderer } from 'three/webgpu'
import { ANOMALIES, type Anomaly } from '../anomaly/anomalies.ts'
import { type Ending, TIMELINE } from '../anomaly/escalation.ts'
import { COMMENTARIES, type CommentaryContent } from '../broadcast/commentary.ts'
import { CAMERA_INDEXES, cutAt } from '../broadcast/kit.ts'
import { LIGHT_NEWS, NEWS, type NewsContent } from '../broadcast/newsFeed.ts'
import type { DebugCamera } from '../broadcast/tvCanvas.ts'
import type { Game, GameState, ScriptSlot, Slot } from './gameState.ts'
import { PASS_KINDS, PassInspector, type PassKind, toTable } from './profiler.ts'

/** 1枚を描くのに必要なゲームの状態。計測では、進行させずに組み立てたものを渡す */
export type GameView = Pick<Game, 'state' | 'current' | 'activeAnomaly' | 'page' | 'bulletin'>

/** relay: 中継・スタジオ・解説 / insert: 差し込み映像 / anomaly: 映像の異変 / ending: 結末 */
export type BenchmarkGroup = 'relay' | 'insert' | 'anomaly' | 'ending'

const BENCHMARK = {
  /** 場面を切り替えた直後の、測らない枚数と、測る枚数 */
  warmup: 10,
  frames: 24,
  /** 1枚で進める秒数。結末は、通しで速めに流して最も重い所を探す */
  step: 1 / 60,
  endingStep: 1 / 20,
  /** 結末の重さを比べる区間（枚）。1枚だけの引っ掛かりは、最長間隔のほうに出る */
  endingWindow: 6,
  /** 異変が現れてからの秒数。途中から現れる物も映っている頃 */
  effectSeconds: 9,
} as const

interface Scenario {
  name: string
  camera: DebugCamera
  frames: number
  /** 測り始める前に捨てる枚数 */
  warmup: number
  /** 中央値を取る区間の枚数。いちばん重い区間を結果にする */
  window: number
  viewAt(frame: number): GameView
}

interface Sample {
  gpu: Record<PassKind, number> | null
  cpu: number
  interval: number
  draws: number
  triangles: number
}

export interface BenchmarkStage {
  renderer: WebGPURenderer
  /** カメラを固定する。null はカット割りどおり */
  setCamera(camera: DebugCamera): void
  /** 組み立てた状態で、番組と自室を1枚描く。time は animation loop の時刻 */
  draw(view: GameView, time: number): void
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted.length > 0 ? sorted[Math.floor(sorted.length / 2)] : 0
}

const totalOf = (gpu: Record<PassKind, number> | null): number => (gpu ? PASS_KINDS.reduce((sum, kind) => sum + gpu[kind], 0) : 0)

/** 題材の枠を、指定した秒数だけ放送した状態。anomaly はその時点で effectSeconds だけ現れている。 */
function viewOf(base: Readonly<GameState>, slot: Slot, slotSeconds: number, anomaly: Anomaly | null, effectSeconds: number, change: Partial<GameState> = {}): GameView {
  const state: GameState = {
    ...base,
    phase: 'airing',
    phaseSeconds: slotSeconds,
    slotSeconds,
    solvedCount: 0,
    appearAt: anomaly ? slotSeconds - effectSeconds : Infinity,
    broadcastSeconds: slotSeconds,
    program: [slot],
    slotIndex: 0,
    damage: { scars: [], haunts: [] },
    ending: null,
    ...change,
  }
  return { state, current: () => slot, activeAnomaly: () => anomaly, page: () => 0, bulletin: () => null }
}

const newsSlot = (content: NewsContent, anomaly: Anomaly | null = null, presented = true): ScriptSlot => ({ kind: 'news', content, presented, seconds: 60, pageSeconds: 7, anomalies: anomaly ? [anomaly] : [] })
const commentarySlot = (content: CommentaryContent): ScriptSlot => ({ kind: 'commentary', content, seconds: 60, pageSeconds: 7, anomalies: [] })

const framingOf = ({ scene, shot }: NewsContent): string => (shot ? `${scene}/${shot}` : scene)

function createScenarios(group: BenchmarkGroup, base: Readonly<GameState>): Scenario[] {
  const { warmup, frames, step, effectSeconds } = BENCHMARK
  const steady = (name: string, camera: DebugCamera, slot: Slot, start: number, anomaly: Anomaly | null = null): Scenario => ({
    name,
    camera,
    frames,
    warmup,
    window: frames,
    viewAt: (frame) => viewOf(base, slot, start + frame * step, anomaly, effectSeconds + frame * step),
  })
  switch (group) {
    case 'relay': {
      const framings = new Map(NEWS.map((news) => [framingOf(news), news]))
      return [
        ...[...framings].flatMap(([name, news]) => CAMERA_INDEXES.map((camera) => steady(`中継 ${name} ${camera + 1}カメ`, camera, newsSlot(news), 10))),
        ...[...framings].map(([name, news]) => steady(`映像と字幕 ${name}`, CAMERA_INDEXES[0], newsSlot(news, null, false), 10)),
        steady('スタジオ 全画面', 'studio', newsSlot(NEWS[0]), 2),
        steady('スタジオ 全景（オープニング）', null, { kind: 'opening', seconds: 60, upcoming: [] }, 6),
        steady('アイキャッチ（撮影なし）', null, { kind: 'eyecatch', seconds: 60, upcoming: [] }, 3),
        ...COMMENTARIES.map((content) => steady(`解説 ${content.id}`, null, commentarySlot(content), 12)),
      ]
    }
    case 'insert': {
      const footage = new Map([...NEWS, ...LIGHT_NEWS].flatMap((news) => news.inserts.map((id, order) => [id, { news, order }] as const)))
      return [...footage].map(([id, { news, order }]) => {
        // カット割りの中で、その映像が流れ始める時刻を探す
        // cuts を書いたニュースは、スタジオで始まると差し込み映像が出ない
        const slot = newsSlot(news, null, !news.cuts)
        let start = 0
        while (cutAt(news, start, !news.cuts, slot.pageSeconds).insert !== order) start += 0.25
        return steady(`差し込み ${id}`, null, slot, start + 0.25)
      })
    }
    case 'anomaly':
      return ANOMALIES.filter(({ target }) => target === 'video').flatMap((anomaly) => {
        const news = NEWS.find(anomaly.fits)
        if (!news) return []
        return CAMERA_INDEXES.map((camera) => steady(`${anomaly.id} ${framingOf(news)} ${camera + 1}カメ`, camera, newsSlot(news, anomaly), 10, anomaly))
      })
    case 'ending': {
      const fatal = ANOMALIES.flatMap((anomaly) => (anomaly.outcome.kind === 'player_fatal' ? [{ ending: anomaly.outcome.ending as Ending, anomaly }] : []))
      const plain = (['airRaid', 'mistakes', 'erosion'] as const).map((ending) => ({ ending, anomaly: null }))
      return [...fatal, ...plain].map(({ ending, anomaly }) => {
        const content = anomaly ? [...NEWS, ...COMMENTARIES].find(anomaly.fits) : NEWS[0]
        if (!content) throw new Error(`題材のない異変: ${anomaly?.id}`)
        const slot = 'chart' in content ? commentarySlot(content) : newsSlot(content, anomaly)
        return {
          name: `結末 ${ending}`,
          camera: null,
          frames: Math.ceil(TIMELINE[ending].blackout / BENCHMARK.endingStep),
          warmup: 0,
          window: BENCHMARK.endingWindow,
          viewAt: (frame) => viewOf(base, slot, 14, anomaly, effectSeconds, { phase: 'dying', ending, phaseSeconds: frame * BENCHMARK.endingStep, broadcastSeconds: 14 + frame * BENCHMARK.endingStep }),
        }
      })
    }
  }
}

/** いちばん重い区間の中央値。 */
function heaviest(samples: readonly Sample[], window: number): { samples: readonly Sample[]; at: number } {
  let best = { samples: samples.slice(0, window), at: 0 }
  let cost = -1
  for (let at = 0; at + window <= samples.length; at++) {
    const part = samples.slice(at, at + window)
    const value = median(part.map(({ gpu, cpu }) => (gpu ? totalOf(gpu) : cpu)))
    if (value > cost) {
      cost = value
      best = { samples: part, at }
    }
  }
  return best
}

/** 1つの場面を画面の更新に合わせて描き、1枚ごとの負荷を返す。 */
async function play(stage: BenchmarkStage, inspector: PassInspector, { camera, frames, warmup, viewAt }: Scenario): Promise<Sample[]> {
  const { renderer } = stage
  stage.setCamera(camera)
  const pending: { gpu: Promise<Sample['gpu']>; rest: Omit<Sample, 'gpu'> }[] = []
  await new Promise<void>((resolve, reject) => {
    let frame = 0
    let last = 0
    const loop = (time: number): void => {
      if (frame >= warmup + frames) return
      try {
        inspector.recording = frame >= warmup
        const start = performance.now()
        stage.draw(viewAt(frame), time)
        const cpu = performance.now() - start
        if (inspector.recording) {
          const { drawCalls: draws, triangles } = renderer.info.render
          pending.push({ gpu: inspector.take(), rest: { cpu, interval: frame > 0 ? time - last : 0, draws, triangles } })
        }
        inspector.recording = false
        last = time
        frame++
        if (frame >= warmup + frames) resolve()
      } catch (error) {
        frame = Infinity
        reject(error)
      }
    }
    renderer.setAnimationLoop(loop).catch(reject)
  })
  return Promise.all(pending.map(async ({ gpu, rest }) => ({ ...rest, gpu: await gpu })))
}

/** 場面ごとの1枚の負荷を測り、GPU 時間の重い順の表を返す。終わると、呼び出し側が animation loop を戻す。 */
export async function runBenchmark(group: BenchmarkGroup, base: Readonly<GameState>, stage: BenchmarkStage): Promise<string> {
  const { renderer } = stage
  const former = renderer.inspector
  const inspector = new PassInspector(renderer)
  renderer.inspector = inspector
  const rows: { cost: number; cells: (string | number)[] }[] = []
  try {
    for (const scenario of createScenarios(group, base)) {
      const all = await play(stage, inspector, scenario)
      const { samples, at } = heaviest(all, scenario.window)
      const timed = samples.flatMap(({ gpu }) => (gpu ? [gpu] : []))
      const cost = median(timed.map(totalOf))
      const name = scenario.window < scenario.frames ? `${scenario.name}（${(at * BENCHMARK.endingStep).toFixed(1)}秒〜）` : scenario.name
      rows.push({
        cost,
        cells: [
          name,
          timed.length > 0 ? cost.toFixed(1) : '計測不可',
          ...PASS_KINDS.map((kind) => median(timed.map((gpu) => gpu[kind])).toFixed(1)),
          median(samples.map(({ cpu }) => cpu)).toFixed(1),
          median(samples.map(({ interval }) => interval)).toFixed(1),
          Math.max(...all.map(({ interval }) => interval)).toFixed(0),
          median(samples.map(({ draws }) => draws)),
          Math.round(median(samples.map(({ triangles }) => triangles)) / 1000),
        ],
      })
    }
  } finally {
    stage.setCamera(null)
    renderer.inspector = former
  }
  const { width, height } = renderer.domElement
  return (
    `[profile] 描画の負荷 ${group}（自室 ${width}×${height}px、時間は ms）\n` +
    toTable(
      ['場面', 'GPU 合計', ...PASS_KINDS, 'CPU', '間隔', '最長間隔', '描画回数', '三角形（千）'],
      rows.sort((a, b) => b.cost - a.cost).map(({ cells }) => cells),
    )
  )
}
