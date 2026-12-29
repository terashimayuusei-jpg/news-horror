import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicNodeMaterial, type Node, Vector2 } from 'three/webgpu'
import { abs, attribute, cameraPosition, color, cos, exp, max, min, mix, normalGeometry, positionGeometry, positionWorld, reflect, sin, smoothstep, step, uniform, vec3 } from 'three/tsl'
import { createRandom } from '../broadcast/textures.ts'
import { ROOM, WINDOW } from './room.ts'
import { clip, type Point } from './wallBreak.ts'

/** 窓ガラスの割れ方。長さは m、時刻は割れてからの秒数 */
const GLASS = {
  /** ガラスの面（障子の溝）と厚み */
  z: ROOM.backZ + 0.0165,
  thickness: 0.004,
  /** 左右の障子それぞれで、最初に割れる位置（X, Y）と、ひびが届くまでの遅れ */
  panes: [
    { from: WINDOW.x, to: WINDOW.x + WINDOW.width / 2, impact: [1.525, 1.7], late: 0 },
    { from: WINDOW.x - WINDOW.width / 2, to: WINDOW.x, impact: [1.32, 1.5], late: 0.42 },
  ],
  rays: 15,
  /** 蜘蛛の巣のように広がる、ひびの輪の半径 */
  rings: [0.008, 0.02, 0.038, 0.066, 0.11, 0.18, 0.29, 0.47, 1.2],
  /** 枠に刺さったまま残る破片の割合 */
  stuck: 0.45,
  crumbs: 190,
  /** ローテーブルの天板（X の最小・最大、Z の最小・最大、高さ）。落ちた破片が上に残る */
  table: [0.55, 1.15, -1.33, -0.97, 0.319],
  tint: 0x5f7c92,
  edge: 0x9cc9c6,
  crack: 0xb4c8dc,
  /** 破片に映り込む TV の光 */
  screenAt: [0, 0.92, ROOM.backZ + 0.25],
  screenLight: 0x9db8e8,
} as const

export interface WindowBreak {
  object: Group
  /** cracks はひびの広がり（0〜1）、seconds は割れてからの秒数（割れる前は null）、brightness は部屋の明るさ */
  update(cracks: number, seconds: number | null, brightness: number): void
}

/** 窓ガラスに走るひびと、割れて部屋の内側へ飛び散る破片。飛び方は経過秒だけから、GPU で求める。 */
export function createWindowBreak(): WindowBreak {
  const random = createRandom(22)
  const between = (from: number, to: number): number => from + (to - from) * random()
  const [positions, normals, pivots, launches, tumbles, quirks]: number[][] = [[], [], [], [], [], []]
  const [crackAt, crackSide, crackReach]: number[][] = [[], [], []]
  const { z: plane, thickness, table } = GLASS
  const [bottom, top] = [WINDOW.y - WINDOW.height / 2, WINDOW.y + WINDOW.height / 2]

  /** 1つの破片を加える。reach は割れ始めの位置からの遠さ、stuck は枠に残るもの */
  const addPiece = (outline: readonly Point[], impact: Point, reach: number, stuck: boolean, thin: boolean): void => {
    const pivot: Point = [outline.reduce((sum, [x]) => sum + x, 0) / outline.length, outline.reduce((sum, [, y]) => sum + y, 0) / outline.length]
    const delay = reach * 0.035
    const velocity = [
      Math.min((pivot[0] - impact[0]) * between(1, 3) + between(-0.95, 0.2), 0.12),
      (pivot[1] - impact[1]) * between(0.4, 1.6) + between(-0.3, 1.2),
      between(0.5, 1) + between(0.4, 2.6) * Math.exp(-reach * 1.6),
    ]
    // 床かテーブルの上に、平らに寝て止まるまでの時間
    const landing = (height: number): number => (velocity[1] + Math.sqrt(velocity[1] ** 2 + 19.6 * (pivot[1] - height))) / 9.8
    const early = landing(table[4])
    const [x, z] = [pivot[0] + velocity[0] * early, plane + velocity[2] * early]
    const onTable = x > table[0] && x < table[1] && z > table[2] && z < table[3]
    const land = onTable ? early : landing(0.006)
    const half = Math.PI * (Math.floor(between(0, 4)) + 0.5) * (random() < 0.8 ? 1 : -1)
    const tumble = [half, between(-5, 5), between(-1.1, 1.1), stuck ? -1 : land]
    const quirk = [random(), reach, thin ? 1 : 0]
    const corner = (at: readonly number[], normal: readonly number[]): void => {
      positions.push(...at)
      normals.push(...normal)
      pivots.push(...pivot, plane)
      launches.push(...velocity, delay)
      tumbles.push(...tumble)
      quirks.push(...quirk)
    }
    for (let i = 1; i < outline.length - 1; i++) {
      for (const [px, py] of [outline[0], outline[i], outline[i + 1]]) corner([px, py, plane], [0, 0, 1])
    }
    if (thin) return
    for (const [i, a] of outline.entries()) {
      const b = outline[(i + 1) % outline.length]
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const normal = [(b[1] - a[1]) / length, (a[0] - b[0]) / length, 0]
      const [near, far] = [plane, plane - thickness]
      for (const [[px, py], pz] of [[a, near], [a, far], [b, far], [a, near], [b, far], [b, near]] as const) corner([px, py, pz], normal)
    }
  }

  for (const { from, to, impact, late } of GLASS.panes) {
    const { rays, rings } = GLASS
    const turns = Array.from({ length: rays }, (_, i) => ((i + between(-0.32, 0.32)) / rays) * Math.PI * 2)
    const bends = turns.map(() => [between(-0.09, 0.09), between(4, 9), between(0, 6)])
    /** i 本目の筋の上で、中心から r 離れた点。筋はわずかにうねる */
    const at = (i: number, r: number): Point => {
      const [swing, rate, phase] = bends[i % rays]
      const angle = turns[i % rays] + (i >= rays ? Math.PI * 2 : 0) + swing * Math.sin(r * rate + phase)
      return [impact[0] + Math.cos(angle) * r, impact[1] + Math.sin(angle) * r]
    }
    for (let i = 0; i < rays; i++) {
      // 輪のひびは所々で途切れ、そこは長い刃のような破片になる
      const cuts = rings.filter((_, j) => j === 0 || j === rings.length - 1 || random() < 0.72).map((r) => [r * between(0.86, 1.14), r * between(0.86, 1.14)])
      const inner = [[0, 0], ...cuts]
      for (let j = 0; j < inner.length - 1; j++) {
        const [[a0, a1], [b0, b1]] = [inner[j], inner[j + 1]]
        let cell: Point[] = [at(i, a0), at(i, b0), at(i + 1, b1), at(i + 1, a1)]
        for (const [nx, ny, d] of [[-1, 0, -from], [1, 0, to], [0, -1, -bottom], [0, 1, top]]) cell = clip(cell, nx, ny, d)
        if (cell.length < 3) continue
        const [cx, cy] = [cell.reduce((sum, [x]) => sum + x, 0) / cell.length, cell.reduce((sum, [, y]) => sum + y, 0) / cell.length]
        const reach = Math.hypot(cx - impact[0], cy - impact[1]) + late
        const margin = Math.min(cx - from, to - cx, cy - bottom, top - cy)
        addPiece(cell, impact, reach, margin < 0.06 && a0 > 0.09 && random() < GLASS.stuck, false)
        for (const [k, a] of cell.entries()) {
          const b = cell[(k + 1) % cell.length]
          const onFrame = [from, to].some((x) => Math.abs(a[0] - x) + Math.abs(b[0] - x) < 1e-6) || [bottom, top].some((y) => Math.abs(a[1] - y) + Math.abs(b[1] - y) < 1e-6)
          const length = Math.hypot(b[0] - a[0], b[1] - a[1])
          if (onFrame || length < 1e-5) continue
          const width = Math.max(0.0017 - reach * 0.001, 0.0008) * between(0.6, 1.2)
          const [nx, ny] = [(-(b[1] - a[1]) / length) * width, ((b[0] - a[0]) / length) * width]
          const strength = between(0.12, 0.85)
          for (const [[x, y], side] of [[a, 1], [a, -1], [b, -1], [a, 1], [b, -1], [b, 1]] as const) {
            crackAt.push(x + nx * side, y + ny * side, plane + 0.001)
            crackSide.push(side, strength)
            crackReach.push(Math.hypot(x - impact[0], y - impact[1]) + late)
          }
        }
      }
    }
  }
  // 粉々になった細かい粒
  const spot = new Vector2()
  for (let i = 0; i < GLASS.crumbs; i++) {
    const { from, to, impact } = GLASS.panes[i % 3 === 0 ? 1 : 0]
    spot.set(between(from, to), between(bottom, top)).lerp(new Vector2(...impact), random() ** 0.6)
    const size = 0.0035 + 0.009 * random() ** 3
    const turn = random() * Math.PI * 2
    const outline = [0, 2.2, 4].map((angle): Point => [spot.x + Math.cos(angle + turn) * size, spot.y + Math.sin(angle + turn) * size * between(0.5, 1)])
    addPiece(outline, impact, spot.distanceTo(new Vector2(...impact)), false, true)
  }

  const [spread, elapsed, broken, ambient] = [uniform(0), uniform(0), uniform(0), uniform(1)]
  const shards = new BufferGeometry()
  shards.setAttribute('position', new Float32BufferAttribute(positions, 3))
  shards.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  shards.setAttribute('pivot', new Float32BufferAttribute(pivots, 3))
  shards.setAttribute('launch', new Float32BufferAttribute(launches, 4))
  shards.setAttribute('tumble', new Float32BufferAttribute(tumbles, 4))
  shards.setAttribute('quirk', new Float32BufferAttribute(quirks, 3))
  const [pivot, launch, tumble, quirk] = [attribute<'vec3'>('pivot', 'vec3'), attribute<'vec4'>('launch', 'vec4'), attribute<'vec4'>('tumble', 'vec4'), attribute<'vec3'>('quirk', 'vec3')]
  // 枠に残る破片は、着地までの時間を負にして見分ける
  const flies = step(0, tumble.w)
  const since = max(elapsed.sub(launch.w), 0).mul(flies)
  const flying = min(since, abs(tumble.w))
  const part = flying.div(abs(tumble.w))
  const [flip, spin, sway] = [tumble.x.mul(part), tumble.y.mul(flying), tumble.z.mul(sin(part.mul(Math.PI)))]
  /** 面の中で回り、揺れながら、横の軸でひっくり返る。着地したときに平らになる */
  const turnWith = (v: Node<'vec3'>): Node<'vec3'> => {
    const a = vec3(v.x.mul(cos(spin)).sub(v.y.mul(sin(spin))), v.x.mul(sin(spin)).add(v.y.mul(cos(spin))), v.z)
    const b = vec3(a.x.mul(cos(sway)).add(a.z.mul(sin(sway))), a.y, a.z.mul(cos(sway)).sub(a.x.mul(sin(sway))))
    return vec3(b.x, b.y.mul(cos(flip)).sub(b.z.mul(sin(flip))), b.y.mul(sin(flip)).add(b.z.mul(cos(flip))))
  }
  // 着地した後は、床を少し滑る
  const slide = exp(since.sub(flying).mul(-7)).oneMinus().mul(0.07)
  const flight = vec3(launch.x.mul(flying.add(slide)), launch.y.mul(flying).sub(flying.mul(flying).mul(4.9)), launch.z.mul(flying.add(slide)))
  const moved = pivot.add(turnWith(positionGeometry.sub(pivot))).add(flight)
  const glass = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide })
  glass.positionNode = vec3(min(moved.x, ROOM.width / 2 - 0.01), max(moved.y, 0.004), moved.z)
  const facing = turnWith(normalGeometry).toVarying().normalize()
  const toEye = cameraPosition.sub(positionWorld).normalize()
  const grazing = abs(facing.dot(toEye)).oneMinus()
  const bounced = reflect(toEye.negate(), facing)
  const toScreen = vec3(...GLASS.screenAt).sub(positionWorld).normalize()
  const glint = max(bounced.dot(toScreen), 0).pow(14)
  const isEdge = step(0.5, abs(normalGeometry.z).oneMinus()).toVarying()
  const luck = quirk.x
  const face = color(GLASS.tint).mul(grazing.pow(2).mul(1.1).add(luck.mul(0.5)).add(0.2)).add(color(GLASS.screenLight).mul(glint).mul(1.5))
  const cut = color(GLASS.edge).mul(luck.mul(0.5).add(0.45)).add(color(GLASS.screenLight).mul(glint))
  glass.colorNode = mix(face, cut, max(isEdge, quirk.z)).mul(ambient)
  const faceCover = grazing.pow(3).mul(0.42).add(luck.mul(0.08)).add(glint.mul(0.55)).add(0.06)
  // 割れる前は、ひびで傾いた面だけが、かすかに白む
  const opened = smoothstep(0, 0.1, spread.mul(1.25).sub(quirk.y))
  const before = opened.mul(luck.pow(4).mul(0.3)).mul(isEdge.oneMinus()).mul(quirk.z.oneMinus())
  glass.opacityNode = mix(before, mix(faceCover, luck.mul(0.5).add(0.22), max(isEdge, quirk.z)), broken).mul(ambient)
  const pieces = new Mesh(shards, glass)

  const lines = new BufferGeometry()
  lines.setAttribute('position', new Float32BufferAttribute(crackAt, 3))
  lines.setAttribute('side', new Float32BufferAttribute(crackSide, 2))
  lines.setAttribute('reach', new Float32BufferAttribute(crackReach, 1))
  const fissure = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const side = attribute<'vec2'>('side', 'vec2')
  // 割れ口は、片側が光を拾い、反対側が暗く沈む
  fissure.colorNode = mix(color(0x05070a), color(GLASS.crack), smoothstep(-0.35, 0.1, side.x)).mul(ambient)
  fissure.opacityNode = smoothstep(1, 0.5, abs(side.x)).mul(side.y).mul(smoothstep(0, 0.05, spread.mul(1.25).sub(attribute<'float'>('reach', 'float'))))
  const cracks = new Mesh(lines, fissure)

  const object = new Group()
  for (const mesh of [pieces, cracks]) {
    // 破片は GPU で動くため、元の形による描画の省略をしない
    mesh.frustumCulled = false
    mesh.raycast = () => {}
    object.add(mesh)
  }
  return {
    object,
    update(crackLevel, seconds, brightness) {
      object.visible = seconds !== null || crackLevel > 0
      cracks.visible = seconds === null
      spread.value = crackLevel
      elapsed.value = seconds ?? 0
      broken.value = seconds === null ? 0 : 1
      ambient.value = brightness
    },
  }
}
