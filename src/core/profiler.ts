import { GPUTimer, InspectorBase, type Camera, type RenderTarget, type Scene, type WebGPURenderer } from 'three/webgpu'

/**
 * DEV 専用の計測。URL に ?profile を付けたときだけ、読み込みの内訳を測る。
 * 段階ごとに GPU の完了を待つため、普段の読み込みには使わない。
 */
export const PROFILING = import.meta.env.DEV && new URLSearchParams(location.search).has('profile')

interface LoadStep {
  seconds: number
  pipelines: number
  shaders: number
}

const steps = new Map<string, LoadStep>()
const bakes = new Map<string, { seconds: number; count: number }>()
/** 計測中の焼き込み。内側で呼ばれた焼き込みの時間を、外側から除くために積む */
const nested: number[] = []
let markedAt = 0
const created = { pipelines: 0, shaders: 0 }
let counted = { ...created }

/** 計測に使う GPUDevice の一部。three の型定義では公開されていない */
interface Device {
  queue: { onSubmittedWorkDone(): Promise<unknown> }
  createRenderPipeline(descriptor: unknown): unknown
  createRenderPipelineAsync(descriptor: unknown): Promise<unknown>
  createShaderModule(descriptor: unknown): unknown
}
let device: Device | null = null

/** CPU で焼き込む処理を包む。同じ種類の時間は合計する。 */
export function bake<T>(name: string, work: () => T): T {
  if (!PROFILING) return work()
  const start = performance.now()
  nested.push(0)
  try {
    return work()
  } finally {
    const total = performance.now() - start
    const inner = nested.pop() ?? 0
    if (nested.length > 0) nested[nested.length - 1] += total
    const { seconds, count } = bakes.get(name) ?? { seconds: 0, count: 0 }
    bakes.set(name, { seconds: seconds + (total - inner) / 1000, count: count + 1 })
  }
}

/** 初期化の済んだ描画装置を渡し、パイプラインとシェーダーの作成を数え始める。 */
export function beginLoadProfile(renderer: WebGPURenderer): void {
  const { backend } = renderer
  if (!('device' in backend)) {
    console.warn('[profile] WebGPU ではないため、GPU の完了を待たずに測ります')
    return
  }
  const target = backend.device as Device
  const createPipeline = target.createRenderPipeline.bind(target)
  const createPipelineAsync = target.createRenderPipelineAsync.bind(target)
  const createShader = target.createShaderModule.bind(target)
  target.createRenderPipeline = (descriptor) => {
    created.pipelines++
    return createPipeline(descriptor)
  }
  target.createRenderPipelineAsync = (descriptor) => {
    created.pipelines++
    return createPipelineAsync(descriptor)
  }
  target.createShaderModule = (descriptor) => {
    created.shaders++
    return createShader(descriptor)
  }
  device = target
}

/** 直前の区切りからここまでを、name の段階として記録する。同じ名前は合計する。 */
export async function markLoad(name: string): Promise<void> {
  await device?.queue.onSubmittedWorkDone()
  const now = performance.now()
  const step = steps.get(name) ?? { seconds: 0, pipelines: 0, shaders: 0 }
  steps.set(name, {
    seconds: step.seconds + (now - markedAt) / 1000,
    pipelines: step.pipelines + created.pipelines - counted.pipelines,
    shaders: step.shaders + created.shaders - counted.shaders,
  })
  counted = { ...created }
  markedAt = now
}

/** 見出しと行から、CLAUDE.md にそのまま貼れる表を作る。 */
export function toTable(head: readonly string[], rows: readonly (readonly (string | number)[])[]): string {
  const line = (cells: readonly (string | number)[]): string => `| ${cells.join(' | ')} |`
  return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n')
}

/** 読み込みの内訳を、重い順にコンソールへ出す。 */
export function reportLoad(): void {
  const heavy = [...steps].sort(([, a], [, b]) => b.seconds - a.seconds)
  const baked = [...bakes].sort(([, a], [, b]) => b.seconds - a.seconds)
  const bakedSeconds = baked.reduce((sum, [, { seconds }]) => sum + seconds, 0)
  console.info(
    `[profile] 読み込み 合計 ${(markedAt / 1000).toFixed(1)}秒・パイプライン ${created.pipelines}・シェーダー ${created.shaders}\n` +
      toTable(['段階', '秒', 'パイプライン', 'シェーダー'], heavy.map(([name, step]) => [name, step.seconds.toFixed(2), step.pipelines, step.shaders])) +
      `\n[profile] CPU の焼き込み 合計 ${bakedSeconds.toFixed(2)}秒（上の各段階に含まれる）\n` +
      toTable(['焼き込み', '秒', '回数'], baked.map(([name, { seconds, count }]) => [name, seconds.toFixed(2), count])),
  )
}

/** 描画パスの分類。QuadMesh で始まるものは現像・UI 合成・画質フィルター */
export const PASS_KINDS = ['中継', 'ワイプ', '影・反射', '現像・合成', '自室'] as const
export type PassKind = (typeof PASS_KINDS)[number]

interface Pass {
  kind: PassKind
  timing: ReturnType<GPUTimer['end']>
}

/**
 * 描画パスを1つずつ測る。1枚をまとめて測ると、CPU が次のパスを用意する間の待ちも含まれるため、
 * GPU が動いていた区間だけを後から足し合わせる。
 */
export class PassInspector extends InspectorBase {
  /** true の間だけ測る */
  recording = false
  private readonly timer: GPUTimer
  private readonly stack: PassKind[] = []
  private running: PassKind | null = null
  private passes: Pass[] = []

  constructor(renderer: WebGPURenderer) {
    super()
    this.timer = new GPUTimer(renderer)
  }

  private stop(): void {
    if (this.running === null) return
    this.passes.push({ kind: this.running, timing: this.timer.end() })
    this.running = null
  }

  private run(kind: PassKind): void {
    this.timer.begin()
    this.running = kind
  }

  private classify(scene: Scene, target: RenderTarget | null): PassKind {
    const root = this.stack.at(0)
    const quad = 'isQuadMesh' in scene
    if (root === undefined) {
      if (quad) return '現像・合成'
      // 番組の撮影先には program.ts が名前を付けている。ほかは画面へ直接描く自室
      const name = target?.texture.name
      return name === '中継' || name === 'ワイプ' ? name : '自室'
    }
    // 自室のトーンマップは、自室の仕上げとして数える
    return quad || root === '現像・合成' ? root : '影・反射'
  }

  override beginRender(_uid: string, scene: Scene, _camera: Camera, target: RenderTarget | null): void {
    if (!this.recording) return
    const kind = this.classify(scene, target)
    // 影や反射は、親のパスの途中で描かれる。親の時間に混ざらないよう、いったん区切る
    this.stop()
    this.stack.push(kind)
    this.run(kind)
  }

  override finishRender(): void {
    if (!this.recording) return
    this.stop()
    this.stack.pop()
    const parent = this.stack.at(-1)
    if (parent !== undefined) this.run(parent)
  }

  /** これまでに測ったパスを取り出し、分類ごとの GPU 時間（ms）にする。測れない環境では null。 */
  async take(): Promise<Record<PassKind, number> | null> {
    const passes = this.passes
    this.passes = []
    const timings = await Promise.all(passes.map(async ({ kind, timing }) => ({ kind, timing: await timing })))
    const spans = timings.flatMap(({ kind, timing }) => (timing && timing.start !== null && timing.end !== null ? [{ kind, start: timing.start, end: timing.end }] : []))
    if (spans.length === 0) return null
    const result: Record<PassKind, number> = { 中継: 0, ワイプ: 0, '影・反射': 0, '現像・合成': 0, 自室: 0 }
    // 重なった区間は二重に数えない
    let end = -Infinity
    for (const span of spans.sort((a, b) => a.start - b.start)) {
      if (span.end <= end) continue
      result[span.kind] += span.end - Math.max(span.start, end)
      end = span.end
    }
    return result
  }
}
