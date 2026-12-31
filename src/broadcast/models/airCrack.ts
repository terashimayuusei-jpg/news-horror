import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicNodeMaterial, type Node, Vector4 } from 'three/webgpu'
import { abs, attribute, color, cos, float, max, mix, positionGeometry, sin, smoothstep, step, uniform, vec2, vec3 } from 'three/tsl'
import { createRandom } from '../textures.ts'
import type { EyeView, SkyEye } from './skyEye.ts'

type Point = readonly [number, number]

/** ひびの形。長さはどれも、ひび全体の半径を 1 とした値 */
const CRACK = {
  rays: 17,
  rings: [0.03, 0.075, 0.14, 0.22, 0.33, 0.48, 0.7, 1],
  /** 輪のひびが途切れずに残る割合。外側ほど、筋だけになる */
  linked: [1, 0.95, 0.9, 0.85, 0.75, 0.6, 0.4],
  /** 抜け落ちる所の広がり（横・縦の半分）と、奥の目の幅の半分 */
  hole: [0.4, 0.27],
  eye: 0.37,
} as const

export interface AirCrackView {
  /** ひびの広がり（0〜1.05） */
  spread: number
  /** 破片が抜け始めてからの秒数。負なら、まだ抜けていない */
  fallen: number
  /** すべて抜け落ちるまでの秒数 */
  span: number
  /** 奥の目 */
  eye: EyeView
  /** 部屋の明るさなど、全体の明るさ */
  level: number
}

export interface AirCrack {
  /** 原点は、最初に割れた1点。面は +Z を向く */
  object: Group
  set(view: AirCrackView): void
}

/**
 * ANM-87: 何もない空中に走るひび。ガラスと同じ蜘蛛の巣状に広がり、欠けた所の奥は真っ暗で、大きな目がある。
 * コンビニの事故現場と、放置した後の自室で同じ物を使う。
 * line は線の太さの半分（m）、haze は破片ごとの明暗の強さ。
 * pane は、普段からひびの入っているガラスの範囲（左・下・右・上、m）。その中のひびだけは、いつも見える
 */
export function createAirCrack(eye: SkyEye, { radius, seed, line, haze = 0.26, pane }: { radius: number; seed: number; line: number; haze?: number; pane?: readonly [number, number, number, number] }): AirCrack {
  const random = createRandom(seed)
  const between = (from: number, to: number): number => from + (to - from) * random()
  const { rays, rings, linked, hole } = CRACK
  const turns = Array.from({ length: rays }, (_, i) => ((i + between(-0.32, 0.32)) / rays) * Math.PI * 2)
  const bends = turns.map(() => [between(-0.1, 0.1), between(4, 9), between(0, 6)])
  const lengths = turns.map(() => between(0.78, 1.12))
  const jitter = rings.map(() => turns.map(() => between(0.86, 1.14)))
  /** i 本目の筋の上で、j 番目の輪と交わる点 */
  const at = (i: number, j: number): Point => {
    if (j < 0) return [0, 0]
    const k = i % rays
    const r = rings[j] * jitter[j][k] * (j === rings.length - 1 ? lengths[k] : 1)
    const [swing, rate, phase] = bends[k]
    const angle = turns[k] + swing * Math.sin(r * rate + phase)
    return [Math.cos(angle) * r * radius, Math.sin(angle) * r * radius]
  }

  const [cellAt, cellTone]: number[][] = [[], []]
  const [holeAt, holeBirth]: number[][] = [[], []]
  const [shardAt, shardPivot, shardMove]: number[][] = [[], [], []]
  const [lineAt, lineSide, lineReach]: number[][] = [[], [], []]
  const addLine = (a: Point, b: Point, width: number): void => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (long < 1e-5) return
    const [nx, ny] = [(-(b[1] - a[1]) / long) * width, ((b[0] - a[0]) / long) * width]
    const strength = between(0.45, 1)
    for (const [[x, y], side] of [[a, 1], [a, -1], [b, -1], [a, 1], [b, -1], [b, 1]] as const) {
      lineAt.push(x + nx * side, y + ny * side, 0.002)
      lineSide.push(side, strength)
      lineReach.push(Math.hypot(x, y) / radius)
    }
  }

  for (let i = 0; i < rays; i++) {
    for (let j = 0; j < rings.length; j++) {
      const thick = line * (1 - 0.55 * rings[j]) * between(0.7, 1.2)
      addLine(at(i, j - 1), at(i, j), thick)
      if (j < rings.length - 1 && random() < linked[j]) addLine(at(i, j), at(i + 1, j), thick * 0.7)
      if (j === rings.length - 1) continue
      const corners: Point[] = j === 0 ? [at(i, -1), at(i, 0), at(i + 1, 0)] : [at(i, j - 1), at(i, j), at(i + 1, j), at(i + 1, j - 1)]
      const middle: Point = [corners.reduce((sum, [x]) => sum + x, 0) / corners.length, corners.reduce((sum, [, y]) => sum + y, 0) / corners.length]
      const triangles = corners.slice(1, -1).flatMap((_, k) => [corners[0], corners[k + 1], corners[k + 2]])
      // 破片ごとに向きが少し違い、奥の景色が、白んだり沈んだりして見える
      const tone = between(-1, 1)
      for (const [x, y] of triangles) {
        cellAt.push(x, y, 0)
        cellTone.push(tone, Math.hypot(x, y) / radius)
      }
      const far = Math.hypot(middle[0] / hole[0], middle[1] / hole[1]) / radius
      if (far > between(0.86, 1.04)) continue
      const birth = Math.min(far * 0.75 + random() * 0.25, 1)
      const [spin, sway, push] = [between(-7, 7), between(-4, 4), between(0.1, 0.5)]
      for (const [x, y] of triangles) {
        holeAt.push(x, y, 0.001)
        holeBirth.push(birth)
        shardAt.push(x, y, 0.004)
        shardPivot.push(...middle, birth)
        shardMove.push(spin, sway, push)
      }
    }
  }

  const [spread, clock, span, level, glass] = [uniform(0), uniform(-1), uniform(1), uniform(1), uniform(new Vector4(...(pane ?? [0, 0, 0, 0])))]
  const buffer = (data: Readonly<Record<string, readonly [number[], number]>>): BufferGeometry => {
    const geometry = new BufferGeometry()
    for (const [name, [values, size]] of Object.entries(data)) geometry.setAttribute(name, new Float32BufferAttribute(values, size))
    return geometry
  }
  const surface = (): MeshBasicNodeMaterial => new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false })
  const p = positionGeometry.xy
  // 元から割れているガラスの中か
  const inPane = pane ? step(glass.x, p.x).mul(step(p.x, glass.z)).mul(step(glass.y, p.y)).mul(step(p.y, glass.w)) : float(0)
  const reached = (reach: Node<'float'>) => max(smoothstep(0, 0.035, spread.sub(reach)), inPane)

  const cells = surface()
  const tone = attribute<'vec2'>('tone', 'vec2')
  const slant = smoothstep(-0.5, 0.5, sin(p.x.add(p.y.mul(0.7)).div(radius).mul(9).add(tone.x.mul(20))))
  cells.colorNode = mix(vec3(0.004), vec3(0.72, 0.78, 0.84), step(0, tone.x)).mul(level)
  cells.opacityNode = abs(tone.x).pow(1.6).mul(haze).mul(slant.mul(0.7).add(0.3)).mul(reached(tone.y))

  const holes = surface()
  const behind = eye.over(p.div(radius * CRACK.eye), vec3(0.0008))
  holes.colorNode = behind.mul(level)
  holes.opacityNode = step(attribute<'float'>('birth', 'float').mul(span), clock)

  const shards = surface()
  const [pivot, drift] = [attribute<'vec3'>('pivot', 'vec3'), attribute<'vec3'>('drift', 'vec3')]
  const age = max(clock.sub(pivot.z.mul(span)), 0)
  const local = vec2(positionGeometry.x.sub(pivot.x), positionGeometry.y.sub(pivot.y))
  const [spin, sway] = [age.mul(drift.x), age.mul(drift.y)]
  const turned = vec2(local.x.mul(cos(spin)).sub(local.y.mul(sin(spin))), local.x.mul(sin(spin)).add(local.y.mul(cos(spin))))
  shards.positionNode = vec3(pivot.x.add(turned.x.mul(cos(sway))), pivot.y.add(turned.y).sub(age.mul(age).mul(4.9)), positionGeometry.z.add(turned.x.mul(sin(sway))).add(age.mul(drift.z)))
  shards.colorNode = mix(vec3(0.5, 0.56, 0.62), vec3(0.95, 0.98, 1), abs(sin(sway.mul(1.7).add(pivot.x.mul(9))))).mul(level)
  shards.opacityNode = step(0.0001, age).mul(smoothstep(0.75, 0.45, age)).mul(0.62)

  const lines = surface()
  const side = attribute<'vec2'>('side', 'vec2')
  // 割れ口は、片側が光を拾い、反対側が暗く沈む
  lines.colorNode = mix(color(0x04060a), color(0xe4eef4), smoothstep(-0.3, 0.15, side.x)).mul(level)
  lines.opacityNode = smoothstep(1, 0.45, abs(side.x)).mul(side.y).mul(reached(attribute<'float'>('reach', 'float')))

  const object = new Group()
  const layers = [
    new Mesh(buffer({ position: [cellAt, 3], tone: [cellTone, 2] }), cells),
    new Mesh(buffer({ position: [holeAt, 3], birth: [holeBirth, 1] }), holes),
    new Mesh(buffer({ position: [lineAt, 3], side: [lineSide, 2], reach: [lineReach, 1] }), lines),
    new Mesh(buffer({ position: [shardAt, 3], pivot: [shardPivot, 3], drift: [shardMove, 3] }), shards),
  ]
  for (const [i, mesh] of layers.entries()) {
    // 破片は GPU で動くため、元の形による描画の省略をしない
    mesh.frustumCulled = false
    mesh.renderOrder = 2 + i
    mesh.raycast = () => {}
    object.add(mesh)
  }
  return {
    object,
    set(view) {
      spread.value = view.spread
      clock.value = view.fallen
      span.value = view.span
      level.value = view.level
      eye.set(view.eye)
    },
  }
}

/** at の時刻ごとに、乾いた音とともに1段ずつ広がる、ひびの広がり（0〜1.05）。 */
export function crackSpread(at: readonly number[], t: number): number {
  const steps = at.map((start, i) => {
    const since = t - start
    // 走った後も、少しずつ軋んで伸びる
    return since < 0 ? 0 : ((i + 1) / at.length - i / at.length) * (0.86 * Math.min(since / 0.07, 1) + 0.14 * Math.min(since / 1.2, 1))
  })
  return steps.reduce((sum, step) => sum + step, 0) * 1.05
}
