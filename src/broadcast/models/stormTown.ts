import { BufferGeometry, Color, type ColorRepresentation, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardNodeMaterial, Path, PlaneGeometry, Shape, SphereGeometry, Vector3 } from 'three/webgpu'
import { projectUv, roundedBox, sheet } from '../../scene/shapes.ts'
import { addCable, addMesh, markDynamic, mergeStatic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom, type Ctx } from '../textures.ts'
import { createMountains } from './farm.ts'
import { brush } from './props.ts'
import { createHouse } from './street.ts'

/** 家の欠けた所。at を中心に、size の半径（m）でえぐれる。縁は、木の1本ずつが違う長さで裂ける */
export interface Cavity {
  at: Vec3
  size: Vec3
}

/** えぐれた縁の、不揃いな凹凸（-1〜1） */
const jag = ([x, y, z]: Vec3): number => (Math.sin(x * 4.3 + y * 2.9) + Math.sin(y * 6.1 + z * 3.7 + 1) + Math.sin(z * 5.3 - x * 3.1 + 2)) / 3

interface Lumber {
  /** a から b へ渡す板。欠けた所では途切れ、折れ口が裂ける。w は幅、t は厚さ、roll は長さを軸にした傾き、torn は初めから折れている端 */
  plank(a: Vec3, b: Vec3, w: number, t: number, tone: ColorRepresentation, roll?: number, torn?: readonly [boolean, boolean]): void
  /** 欠けた所に関わらず、折れた板を1本置く */
  loose(a: Vec3, b: Vec3, w: number, t: number, tone: ColorRepresentation, roll?: number, torn?: readonly [boolean, boolean]): void
  finish(): BufferGeometry
}

/** 折れた木材をまとめて1つの形にする。fray は折れ口の裂け目の長さ（m）、warp は家ごとの傾きや沈み。 */
function createLumber(seed: number, cavities: readonly Cavity[], fray: number, warp: (at: Vec3) => Vec3 = (at) => at): Lumber {
  const random = createRandom(seed)
  const [position, tones, uvs]: [number[], number[], number[]] = [[], [], []]
  const [d, side, up, from, to] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  const fresh = new Color(0xb08c5c)
  const point = (base: Vector3, s: number, n: number, along = 0): Vector3 => base.clone().addScaledVector(side, s).addScaledVector(up, n).addScaledVector(d, along)
  const face = (points: readonly Vector3[], tone: Color, long: number): void => {
    const flat: readonly (readonly [number, number])[] = [[0, 0], [long, 0], [long, 0.18], [0, 0.18]]
    for (const i of points.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) {
      position.push(points[i].x, points[i].y, points[i].z)
      tones.push(tone.r, tone.g, tone.b)
      uvs.push(flat[i][0], flat[i][1])
    }
  }
  const loose: Lumber['loose'] = (a, b, w, t, shade, roll = 0, torn = [true, true]) => {
    from.set(...warp(a))
    to.set(...warp(b))
    d.subVectors(to, from)
    const long = d.length()
    if (long < 0.05) return
    d.divideScalar(long)
    side.crossVectors(d, Math.abs(d.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1)).normalize()
    up.crossVectors(side, d)
    if (roll) {
      const [s, n] = [side.clone(), up.clone()]
      side.copy(s).multiplyScalar(Math.cos(roll)).addScaledVector(n, Math.sin(roll))
      up.copy(n).multiplyScalar(Math.cos(roll)).addScaledVector(s, -Math.sin(roll))
    }
    const tone = new Color(shade).multiplyScalar(0.72 + random() * 0.5)
    const [hw, ht] = [w / 2, t / 2]
    const ring = (base: Vector3): readonly Vector3[] => [point(base, -hw, -ht), point(base, hw, -ht), point(base, hw, ht), point(base, -hw, ht)]
    const [near, far] = [ring(from), ring(to)]
    for (let i = 0; i < 4; i++) face([near[i], far[i], far[(i + 1) % 4], near[(i + 1) % 4]], tone, long)
    for (const [end, base, corners, out] of [[0, from, near, -1], [1, to, far, 1]] as const) {
      if (!torn[end]) {
        face(corners, tone, w)
        continue
      }
      // 折れ口。繊維に沿って、長さの違う裂け目に分かれる
      const prongs = w > 0.09 ? 3 : 2
      for (let i = 0; i < prongs; i++) {
        const [s0, s1] = [-hw + (w * i) / prongs, -hw + (w * (i + 1)) / prongs]
        const foot = [point(base, s0, -ht), point(base, s1, -ht), point(base, s1, ht), point(base, s0, ht)]
        const tip = point(base, (s0 + s1) / 2 + (random() - 0.5) * w * 0.5, (random() - 0.5) * t * 2, out * fray * (0.15 + random() ** 2 * 1.2))
        const pale = tone.clone().lerp(fresh, 0.35 + random() * 0.45)
        for (let k = 0; k < 4; k++) face([foot[k], foot[(k + 1) % 4], tip], pale, 0.2)
      }
    }
  }
  const kept = (at: Vec3): boolean => cavities.every(({ at: [cx, cy, cz], size: [sx, sy, sz] }) => Math.hypot((at[0] - cx) / sx, (at[1] - cy) / sy, (at[2] - cz) / sz) > 1 + 0.2 * jag(at))
  return {
    loose,
    plank(a, b, w, t, tone, roll = 0, torn = [false, false]) {
      const steps = Math.max(3, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.12))
      const along = (i: number): Vec3 => [a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps, a[2] + ((b[2] - a[2]) * i) / steps]
      let start: number | null = null
      for (let i = 0; i <= steps + 1; i++) {
        const solid = i <= steps && kept(along(i))
        if (solid) start ??= i
        else if (start !== null) {
          if (i - 1 > start) loose(along(start), along(i - 1), w, t, tone, roll, [start > 0 || torn[0], i - 1 < steps || torn[1]])
          start = null
        }
      }
    },
    finish() {
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
      geometry.setAttribute('color', new Float32BufferAttribute(tones, 3))
      geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
      geometry.computeVertexNormals()
      return geometry
    },
  }
}

/** 風雨にさらされた木と、新しい木の色 */
const TIMBER = { post: 0x8c9488, lath: 0xc4c8b0, siding: [0x98a4a4, 0x848e90, 0xa8aea4, 0x7c9098], board: 0xb0b4a0, rafter: 0x98a090 } as const

export interface RuinLook {
  seed: number
  width: number
  depth: number
  /** 風で飛ばされた所 */
  cavities: readonly Cavity[]
  /** 高さ1mごとの、横（X）と前（Z）への傾き */
  lean: readonly [number, number]
  /** 折れ口の裂け目の長さ（m） */
  fray: number
  /** 間近に映る家だけ、木ずりや瓦を1枚ずつ作る */
  fine: boolean
}

/** 町の壊れた物で共有する材質 */
export interface WreckMaterials {
  wood: MeshStandardNodeMaterial
  stone: MeshStandardNodeMaterial
}

export function createWreckMaterials(library: SurfaceLibrary): WreckMaterials {
  const [wood, stone] = [library.material('wood', 0xffffff).clone(), library.material('concrete', 0xffffff).clone()]
  for (const material of [wood, stone]) {
    material.vertexColors = true
    material.side = DoubleSide
  }
  wood.roughness = 0.85
  return { wood, stone }
}

/**
 * 柱と板がむき出しになった、壊れた木造2階建て。正面は +Z、原点は正面の中央の足元。
 * 柱・木ずり・外壁・床・屋根を1本ずつ渡し、欠けた所（cavities）に掛かる木を、そこで裂く。
 */
export function createRuin(materials: WreckMaterials, { seed, width: w, depth: d, cavities, lean, fray, fine }: RuinLook): Group {
  const house = new Group()
  const random = createRandom(seed)
  const [low, middle, top] = [0.42, 3.1, 5.6]
  const ridge = top + w * 0.27
  const warp = ([x, y, z]: Vec3): Vec3 => [x + lean[0] * y, y - 0.05 * Math.max(0, y - 1) * Math.sin(x * 0.9 + seed) ** 2, z + lean[1] * y]
  const wood = createLumber(seed + 1, cavities, fray, warp)
  const stone = createLumber(seed + 2, cavities, 0.06, warp)
  /** 剥がれた所のまだら。大きいほど、よく剥がれる */
  const bare = (u: number, y: number, k: number): number => Math.sin(u * 1.7 + k * 2.1 + seed) * Math.sin(y * 1.3 + k + u * 0.6) + (random() - 0.5) * 0.9

  stone.loose([-w / 2, low / 2, -d / 2], [w / 2, low / 2, -d / 2], d, low, 0x8a8a84, 0, [false, false])
  const walls: readonly (readonly [number, (u: number, y: number, out: number) => Vec3])[] = [
    [w, (u, y, out) => [u - w / 2, y, out]],
    [d, (u, y, out) => [-w / 2 - out, y, -u]],
    [d, (u, y, out) => [w / 2 + out, y, -u]],
    [w, (u, y, out) => [u - w / 2, y, -d - out]],
  ]
  const openings: readonly (readonly [number, number, number, number, number])[] = [[0, w * 0.14, w * 0.44, 3.9, 5], [0, w * 0.6, w * 0.88, 3.9, 5], [0, w * 0.12, w * 0.46, 1.1, 2.4], [0, w * 0.62, w * 0.78, low, 2.5], [1, d * 0.3, d * 0.6, 3.9, 5], [2, d * 0.35, d * 0.62, 1.2, 2.3]]
  walls.forEach(([long, at], k) => {
    const open = (u: number, y: number): boolean => openings.some(([wall, u0, u1, y0, y1]) => wall === k && u > u0 && u < u1 && y > y0 && y < y1)
    const posts = Math.round(long / 0.9)
    for (let i = 0; i <= posts; i++) {
      const u = (long * i) / posts
      wood.plank(at(u, low, -0.07), at(u, top, -0.07), 0.12, 0.12, TIMBER.post)
      if (fine && i < posts) wood.plank(at(u + long / posts / 2, low, -0.07), at(u + long / posts / 2, top, -0.07), 0.045, 0.1, TIMBER.board)
    }
    for (const y of [low + 0.06, middle, top]) wood.plank(at(0, y, -0.07), at(long, y, -0.07), 0.14, 0.2, TIMBER.post)
    for (const [y0, y1] of [[low, middle], [middle, top]] as const) {
      const u = random() * (long - 1.9)
      wood.plank(at(u, y0, -0.06), at(u + 1.8, y1, -0.06), 0.1, 0.045, TIMBER.board, Math.PI / 2)
    }
    if (fine) {
      // 壁の下地の木ずり。所々で切れて、内へ垂れる
      for (let y = low + 0.15; y < top; y += 0.11) {
        for (let u = random() * 0.4; u < long - 0.2; ) {
          const run = Math.min(0.5 + random() * 1.7, long - u)
          const middleOf = u + run / 2
          if (!open(middleOf, y) && bare(middleOf, y, k) < 0.55) {
            const sag = random() < 0.1 ? 0.1 + random() * 0.4 : 0
            wood.plank(at(u, y, 0), at(u + run, y - sag, sag * -0.5), 0.045, 0.012, TIMBER.lath, Math.PI / 2, [random() < 0.4, random() < 0.4])
          }
          u += run + 0.02 + random() * 0.12
        }
      }
    }
    // 外壁の板。釘が1本だけ残って、ぶら下がった物も混じる
    const row = fine ? 0.2 : 0.3
    for (let y = low + 0.1; y < top - 0.05; y += row) {
      for (let u = random() * 0.6; u < long - 0.3; ) {
        const run = Math.min(0.8 + random() * 1.4, long - u)
        const middleOf = u + run / 2
        const worn = bare(middleOf, y, k + 4)
        if (!open(middleOf, y) && worn < 0.12) {
          const tone = TIMBER.siding[Math.floor(random() * 4)]
          const torn = [random() < 0.35, random() < 0.35] as const
          if (random() < 0.13) {
            const swing = (random() < 0.5 ? -1 : 1) * (0.3 + random() * 1.1)
            wood.plank(at(u, y, 0.05), at(u + run * Math.cos(swing), Math.max(y - Math.abs(run * Math.sin(swing)), 0.1), 0.08 + random() * 0.4), row * 0.92, 0.018, tone, Math.PI / 2, torn)
          } else wood.plank(at(u, y, 0.04), at(u + run, y, 0.04), row * 1.02, 0.018, tone, Math.PI / 2 - 0.05, torn)
        } else if (worn < 0.45 && !open(middleOf, y) && random() < 0.5) stone.plank(at(u, y, 0.012), at(u + run * 0.6, y, 0.012), row, 0.02, 0xa09888, Math.PI / 2, [true, true])
        u += run + 0.015
      }
    }
    for (const [wall, u0, u1, y0, y1] of openings) {
      if (wall !== k) continue
      for (const [a, b] of [[[u0, y0], [u1, y0]], [[u0, y1], [u1, y1]], [[u0, y0], [u0, y1]], [[u1, y0], [u1, y1]], [[(u0 + u1) / 2, y0], [(u0 + u1) / 2 + (random() - 0.5) * 0.3, y1]]] as const) {
        if (random() > 0.16) stone.plank(at(a[0], a[1], 0.05), at(b[0], b[1], 0.05), 0.05, 0.07, 0x7c8284)
      }
    }
  })
  // 床と、2つの部屋を分ける壁
  for (const [y, loss] of [[low + 0.1, 0.1], [middle + 0.1, 0.34]] as const) {
    for (let z = -0.2; z > -d; z -= 0.6) wood.plank([-w / 2, y - 0.12, z], [w / 2, y - 0.12, z], 0.09, 0.15, TIMBER.post)
    for (let x = -w / 2 + 0.1; x < w / 2; x += 0.21) if (random() > loss) wood.plank([x, y, -0.1 - random() * 0.5], [x, y, -d + 0.1 + random() * 1.4], 0.2, 0.025, TIMBER.board, 0, [random() < 0.5, random() < 0.5])
  }
  for (let x = -w / 2; x < w / 2; x += 0.46) wood.plank([x, low, -d * 0.52], [x, top, -d * 0.52], 0.09, 0.09, TIMBER.post)
  for (let y = low + 0.2; y < top; y += fine ? 0.13 : 0.4) {
    const x = -w / 2 + random() * 1.2
    if (random() < 0.7) wood.plank([x, y, -d * 0.51], [x + 1 + random() * (w - 2.4), y, -d * 0.51], fine ? 0.045 : 0.2, 0.012, TIMBER.lath, Math.PI / 2, [true, true])
  }
  // 屋根。垂木と野地板の上に、瓦がまだらに残る
  const eave = w / 2 + 0.5
  for (const s of [-1, 1]) {
    const on = (t: number, z: number, lift: number): Vec3 => [s * eave * (1 - t), top - 0.1 + (ridge - top) * t + lift, z]
    for (let z = 0.4; z > -d - 0.4; z -= 0.45) wood.plank(on(0, z, 0), on(1, z, 0), 0.06, 0.12, TIMBER.rafter)
    for (const t of [0.05, 0.38, 0.7, 0.98]) wood.plank(on(t, 0.4, -0.12), on(t, -d - 0.4, -0.12), 0.12, 0.14, TIMBER.post)
    const rows = fine ? 17 : 9
    const slope = -s * Math.atan2(ridge - top, eave)
    for (let i = 0; i < rows; i++) {
      const t = (i + 0.5) / rows
      for (let z = 0.45; z > -d - 0.4; ) {
        const run = Math.min(0.7 + random() * 1.7, z + d + 0.45)
        const loss = bare(z * 1.4, t * 5, s + 8)
        if (loss < 0.5) wood.plank(on(t, z, 0.09), on(t, z - run, 0.09), (eave * 1.1) / rows, 0.02, TIMBER.board, slope, [random() < 0.4, random() < 0.4])
        if (loss < 0.05) stone.plank(on(t, z, 0.14), on(t, z - run * 0.96, 0.14 - random() * 0.03), (eave * 1.16) / rows, 0.05, 0x43484c, slope - s * 0.08, [false, false])
        z -= run + 0.01
      }
    }
  }
  // 家の前と中に積もった残骸
  const heap = fine ? 230 : 70
  for (let i = 0; i < heap; i++) {
    const [x, z] = [(random() - 0.5) * w * 1.35, 2.6 - random() ** 0.8 * (d * 0.75 + 2.6)]
    const high = 0.08 + 1.05 * random() * Math.exp(-((z + 0.4) ** 2) / 4.5 - (x / w) ** 2 * 3)
    const [yaw, pitch, long] = [random() * Math.PI, (random() - 0.5) * 0.75 * Math.min(high * 2, 1), 0.35 + random() ** 1.6 * 2.3]
    const [dx, dy, dz] = [(Math.cos(yaw) * Math.cos(pitch) * long) / 2, (Math.sin(pitch) * long) / 2, (Math.sin(yaw) * Math.cos(pitch) * long) / 2]
    if (i % 4 === 3) stone.loose([x - dx * 0.2, high, z - dz * 0.2], [x + dx * 0.2, high + dy * 0.3, z + dz * 0.2], 0.26, 0.04, i % 8 === 3 ? 0x43484c : 0x9c9484, random())
    else wood.loose([x - dx, Math.max(high - dy, 0.03), z - dz], [x + dx, Math.max(high + dy, 0.03), z + dz], 0.045 + random() * 0.15, 0.02 + random() * 0.05, [TIMBER.lath, TIMBER.board, TIMBER.post, TIMBER.siding[i % 4]][i % 4], random() * 3)
  }
  addMesh(house, wood.finish(), materials.wood)
  addMesh(house, stone.finish(), materials.stone)
  return house
}

/** 家の中から放り出された物。めくれたトタン・畳・箪笥・冷蔵庫・垂れた布と電線 */
function createBelongingsHeap(library: SurfaceLibrary, seed: number): Group {
  const heap = new Group()
  const random = createRandom(seed)
  const [tin, matte] = [brush(0.45, 0.55), brush(0.9)]
  for (const [x, y, z, turn, tone] of [[2.6, 0.5, 1.4, 0.5, 0x6c4a38], [-2.9, 0.35, 1.9, -0.8, 0x707678], [0.6, 0.75, 0.5, 2.1, 0x7a5844]] as const) {
    tin(heap, sheet(22, 8, [1, 1], 1, (u, v) => [(u - 0.5) * 1.7, 0.5 * (u - 0.4) ** 2 + 0.025 * Math.sin(u * 60) + 0.12 * Math.sin(v * 5 + u * 3), (v - 0.5) * 0.8]), tone, [x, y, z], [0.35, turn, 0.3])
  }
  for (const [x, y, z, turn, tilt] of [[-1.4, 0.42, 1.1, 0.4, 0.5], [1.5, 0.28, 2.3, 1.2, 0.12]] as const) {
    matte(heap, roundedBox([1.76, 0.055, 0.88], 0.012), 0x7c7a52, [x, y, z], [tilt, turn, 0.1])
    for (const s of [-1, 1]) matte(heap, roundedBox([1.765, 0.06, 0.035], 0.008).translate(0, 0, s * 0.43), 0x2c3428, [x, y, z], [tilt, turn, 0.1])
  }
  matte(heap, roundedBox([0.62, 1.55, 0.6], 0.03), 0xa4a6a2, [3.5, 0.42, 0.9], [1.35, 0.5, 0.15])
  matte(heap, roundedBox([0.9, 1.1, 0.42], 0.012), 0x5a4030, [-3.4, 0.45, 0.6], [0.5, 0.7, -0.35])
  for (let i = 0; i < 3; i++) matte(heap, roundedBox([0.82, 0.24, 0.02], 0.006), 0x6c5038, [-3.25 + i * 0.09, 0.25 + i * 0.3, 0.86 - i * 0.05], [0.5, 0.7, -0.35])
  matte(heap, sheet(24, 14, [1, 1], 1, (u, v) => [(u - 0.5) * 1.3, 0.1 * Math.sin(u * 9 + v * 4) * Math.cos(v * 6) + 0.16 * Math.sin(u * 3), (v - 0.5) * 1.9]), 0x8c8478, [0.1, 0.62, 1.7], [0.15, 0.8, 0.1])
  const rubber = library.material('paintedMetal', 0x141516, 0.1)
  for (let i = 0; i < 5; i++) addCable(heap, [-2.4 + i * 1.2, 4.6 + random() * 0.8, 0.1], [-2 + i * 1.1 + random(), 2.6 + random() * 1.6, 0.35 + random() * 0.4], 0.7 + random() * 0.8, 0.009, rubber)
  return heap
}

/** 風にやられた家の欠け方。屋根が片側からめくれ、壁が内から抜けている */
const STORM_LOSS: readonly Cavity[] = [
  { at: [2.7, 7, -1.6], size: [3.1, 1.7, 3.4] },
  { at: [-0.4, 7.9, -4.6], size: [1.9, 1.3, 1.6] },
  { at: [3.3, 4.4, -0.6], size: [1.2, 1.1, 1.5] },
  { at: [-2.4, 1.7, 0.1], size: [1, 0.9, 0.7] },
]

/**
 * ANM-93 で、食い荒らされた所。家の芯まで、いくつもの大きな口にえぐり取られ、骨のような柱だけが残る。
 * 風なら残るはずの1階の柱まで、途中から無くなる
 */
const DEVOURED: readonly Cavity[] = [
  { at: [-0.7, 4.7, 0.4], size: [2.1, 1.75, 2.8] },
  { at: [1.5, 3, -0.7], size: [1.75, 1.45, 2.4] },
  { at: [-2.9, 2.6, -1.2], size: [1.35, 1.2, 2.2] },
  { at: [-3.3, 6.5, -1], size: [1.9, 1.5, 2.4] },
  { at: [3.7, 1.5, 0.2], size: [1.25, 1.05, 1.7] },
  { at: [0.2, 6.4, -3], size: [2.3, 1.6, 1.8] },
  { at: [0.2, 1.75, 0.5], size: [1.75, 1.15, 2.1] },
  { at: [-1.9, 3.6, -5.6], size: [2.2, 1.9, 2] },
]

/** 玄関へ倒れ込んだ外壁。手前の縁の中央（家の座標）と、幅・長さ・傾き。血の跡がよく見えるよう、通りの側へ面を向ける */
const SLAB = { at: [0.5, 0.1, 3.3], width: 2.5, long: 4.5, slope: 0.54, turn: -0.12 } as const

/** 割れて倒れた、漆喰の外壁。+Y が家の奥、+Z が上の面。折れた下地の木が、縁から突き出ている */
function createFallenWall(library: SurfaceLibrary, materials: WreckMaterials): Group {
  const wall = new Group()
  const random = createRandom(1005)
  const { width: w, long } = SLAB
  const outline = new Shape()
  const corners = [[-w / 2, 0], [w / 2, 0], [w / 2, long], [-w / 2, long]] as const
  corners.forEach(([x, y], i) => {
    const [nx, ny] = corners[(i + 1) % 4]
    for (let k = 0; k < 13; k++) {
      const [px, py] = [x + ((nx - x) * k) / 13 + (random() - 0.5) * 0.3, y + ((ny - y) * k) / 13 + (random() - 0.5) * 0.3]
      if (i === 0 && k === 0) outline.moveTo(px, py)
      else outline.lineTo(px, py)
    }
  })
  // 漆喰が落ちて、下地の木ずりが見えている所
  for (const [x, y, r] of [[-0.86, 3.5, 0.24], [-0.95, 1.7, 0.2], [0.9, 2.35, 0.27], [0.72, 3.75, 0.2], [0.98, 0.9, 0.17]] as const) {
    const hole = new Path()
    for (let k = 0; k <= 11; k++) {
      const a = -((k % 11) / 11) * Math.PI * 2
      const reach = r * (0.7 + 0.5 * Math.abs(Math.sin(k * 2.4 + x * 9)))
      const [px, py] = [x + Math.cos(a) * reach, y + Math.sin(a) * reach * 1.35]
      if (k === 0) hole.moveTo(px, py)
      else hole.lineTo(px, py)
    }
    outline.holes.push(hole)
  }
  addMesh(wall, projectUv(new ExtrudeGeometry(outline, { depth: 0.05, bevelEnabled: false }).translate(0, 0, -0.05), 2.4), library.material('weathered', 0x8c8678))
  const lath = createLumber(1006, [], 0.25)
  for (let i = 0; i < 34; i++) {
    const y = 0.1 + (i / 34) * long
    lath.loose([-w / 2 - random() * 0.32, y, -0.075], [w / 2 + random() * 0.32, y + (random() - 0.5) * 0.08, -0.075], 0.05, 0.02, TIMBER.lath, 0)
  }
  for (const x of [-0.95, 0, 0.95]) lath.loose([x, -0.15 - random() * 0.3, -0.13], [x, long + 0.2 + random() * 0.3, -0.13], 0.1, 0.09, TIMBER.post, 0)
  addMesh(wall, lath.finish(), materials.wood)
  return wall
}

/** 引きずられた血の跡の絵。下が通り、上が家の奥。擦れた筋・掴んだ指の跡・滴りを重ねる */
function paintDragged(ctx: Ctx, w: number, h: number, random: () => number): void {
  const middle = (t: number): number => w * (0.47 + 0.075 * Math.sin(t * 5.2 + 0.6) + 0.03 * Math.sin(t * 13))
  ctx.lineCap = 'round'
  /** 刷毛で引いたような1本の筋。所々で掠れる */
  const streak = (offset: number, from: number, to: number, thick: number, strength: number): void => {
    const [phase, rate] = [random() * 6, 9 + random() * 16]
    for (let t = from; t < to; t += 0.006) {
      const worn = 0.55 + 0.45 * Math.sin(t * rate + phase) + (random() - 0.5) * 0.35
      const fade = Math.min((t - from) / 0.05, (to - t) / 0.05, 1)
      const alpha = strength * Math.max(0, worn) * Math.max(0, fade)
      if (alpha < 0.02) continue
      ctx.strokeStyle = `rgba(${54 + random() * 22},${8 + random() * 5},${6 + random() * 4},${alpha})`
      ctx.lineWidth = thick * (0.7 + random() * 0.5)
      ctx.beginPath()
      ctx.moveTo(middle(t) + offset, h * (1 - t))
      ctx.lineTo(middle(t + 0.007) + offset, h * (1 - t - 0.007))
      ctx.stroke()
    }
  }
  const wide = w * 0.115
  for (let i = 0; i < 95; i++) {
    const side = (random() + random() - 1) * wide
    const from = random() ** 2 * 0.6
    streak(side, from, from + 0.2 + random() * 0.8, 1.5 + random() * 7, 0.2 + random() * 0.4)
  }
  // 途中で止まり、溜まった所
  for (const [t, r] of [[0.16, 0.085], [0.52, 0.07]] as const) {
    for (let i = 0; i < 70; i++) {
      const [a, d] = [random() * Math.PI * 2, random() ** 0.7 * r * w]
      ctx.fillStyle = `rgba(${32 + random() * 16},8,6,${0.12 + random() * 0.2})`
      ctx.beginPath()
      ctx.ellipse(middle(t) + Math.cos(a) * d, h * (1 - t) + Math.sin(a) * d * 1.3, 4 + random() * 15, 6 + random() * 20, a, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  // 壁を掴もうとした、4本の指の跡
  for (const [side, from, long] of [[-1.75, 0.3, 0.2], [1.6, 0.56, 0.17], [-1.6, 0.68, 0.24]] as const) {
    for (let k = 0; k < 4; k++) streak(side * wide + (k - 1.5) * w * 0.021, from + Math.abs(k - 1.4) * 0.012, from + long - Math.abs(k - 1.7) * 0.02, w * 0.011, 0.75)
  }
  for (let i = 0; i < 90; i++) {
    const t = random()
    const r = 1 + random() ** 3 * 7
    ctx.fillStyle = `rgba(${40 + random() * 18},10,8,${0.45 + random() * 0.4})`
    ctx.beginPath()
    ctx.ellipse(middle(t) + (random() + random() - 1) * wide * 3.2, h * (1 - t), r, r * (1 + random() * 1.4), 0, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** 噛み千切られた木の先から、糸を引いて垂れる唾液 */
function addSlime(house: Group, bites: readonly Cavity[], seed: number): void {
  const random = createRandom(seed)
  const slime = new MeshStandardNodeMaterial({ color: 0xa4a690, roughness: 0.08, transparent: true, opacity: 0.55, depthWrite: false })
  for (let i = 0; i < 26; i++) {
    const { at: [x, y, z], size: [sx, sy, sz] } = bites[i % bites.length]
    const a = random() * Math.PI
    const long = 0.25 + random() ** 2 * 1.3
    const from: Vec3 = [x + Math.cos(a) * sx * 0.97, y + Math.sin(a) * sy * 0.97, Math.min(z + sz * (random() - 0.2) * 0.6, 0.1)]
    addMesh(house, new CylinderGeometry(0.009, 0.003, long, 6), slime, [from[0] + 0.075 * from[1], from[1] - long / 2, from[2] + 0.05 * from[1]]).castShadow = false
  }
}

const createBlood = (): MeshStandardNodeMaterial =>
  new MeshStandardNodeMaterial({ map: createPicture(512, 1024, 1007, paintDragged), transparent: true, depthWrite: false, roughness: 0.42 })

/** 帰り道に残る、食い荒らされた近所の家（ANM-93）。放送の家と同じ壊れ方で、嵐の跡はない。eaten は、土台と柱の根元しか残っていないか */
export function createDevouredHouse(library: SurfaceLibrary, { seed, width, depth, eaten }: { seed: number; width: number; depth: number; eaten: boolean }): Group {
  const bites: readonly Cavity[] = eaten
    ? [{ at: [0.4, 5.4, -2.8], size: [6.2, 4.75, 6] }, { at: [-2.2, 1.7, -1.6], size: [2, 1.35, 3.4] }, { at: [2.7, 1.5, -4.2], size: [2, 1.2, 2.4] }]
    : DEVOURED
  const house = createRuin(createWreckMaterials(library), { seed, width, depth, cavities: bites, lean: eaten ? [0.02, 0.03] : [0.11, 0.07], fray: 0.62, fine: !eaten })
  if (!eaten) addSlime(house, bites, seed + 3)
  return house
}

/** 路面に残る、引きずられた血の跡。奥（-Z）が家の側 */
export function createDraggedBlood(width: number, long: number): Mesh {
  const trail = new Mesh(new PlaneGeometry(width, long).rotateX(-Math.PI / 2), createBlood())
  // 街灯の真下では、赤が明るく浮く
  trail.material.color.setScalar(0.42)
  trail.receiveShadow = true
  trail.renderOrder = 1
  return trail
}

/** 主役の壊れた家の、正面の中央の足元と向き（町の中の座標） */
export const RUIN = { at: [-5.1, 0, -7.2], turn: 0.42, width: 7.4, depth: 6.4 } as const

export interface RuinedHouse {
  object: Group
  /** ANM-93 の指摘の範囲。食い荒らされた姿の全体 */
  target: Group
  setDevoured(devoured: boolean): void
}

/** 町でいちばん近い、壊れた家。ANM-93 では、同じ家が、何かに食い荒らされた姿になる。 */
export function createRuinedHouse(library: SurfaceLibrary, materials: WreckMaterials): RuinedHouse {
  const object = new Group()
  const look = { seed: 1001, width: RUIN.width, depth: RUIN.depth, lean: [0.045, 0.02], fine: true } as const
  const blown = createRuin(materials, { ...look, cavities: STORM_LOSS, fray: 0.3 })
  const devoured = createRuin(materials, { ...look, cavities: [...STORM_LOSS, ...DEVOURED], lean: [0.13, 0.09], fray: 0.62 })
  addSlime(devoured, DEVOURED, 1003)
  // 倒れた外壁の上を、通りから家の中へ引きずられた血の跡
  const slab = new Group()
  slab.position.set(...SLAB.at)
  slab.rotation.set(SLAB.slope - Math.PI / 2, 0, SLAB.turn)
  addMesh(slab, new PlaneGeometry(SLAB.width, SLAB.long - 0.12).translate(0, SLAB.long / 2, 0.006), createBlood()).castShadow = false
  devoured.add(slab)
  mergeStatic(devoured)
  for (const shape of [blown, devoured]) object.add(markDynamic(shape))
  const heap = createBelongingsHeap(library, 1004)
  const fallen = createFallenWall(library, materials)
  fallen.position.copy(slab.position)
  fallen.rotation.copy(slab.rotation)
  heap.add(fallen)
  mergeStatic(heap)
  object.add(heap)
  object.position.set(...RUIN.at)
  object.rotation.y = RUIN.turn
  const target = new Group()
  for (const at of [[-3.2, 0.6, 0.2], [3.4, 7, -1.5]] satisfies Vec3[]) {
    const corner = new Mesh(new SphereGeometry(0.001, 3, 2))
    corner.position.set(...at)
    corner.visible = false
    target.add(markDynamic(corner))
  }
  object.add(target)
  const setDevoured = (on: boolean): void => {
    blown.visible = !on
    devoured.visible = on
  }
  setDevoured(false)
  return { object, target, setDevoured }
}

/** 奥に並ぶ、壊れた家の置き場所（X・Z・向き・3種のどれか・大きさ） */
const ROWS: readonly (readonly [number, number, number, 0 | 1 | 2, number])[] = [
  [5.6, -10.5, -0.5, 0, 1], [7.4, -21, -0.35, 1, 1.05], [-6.6, -19.5, 0.3, 2, 1], [-7.6, -31.5, 0.5, 0, 1.1], [6.4, -33, -0.6, 2, 0.95],
  [-16.5, -14, 0.6, 1, 1], [16.5, -16, -0.7, 2, 1.05], [17.5, -29, -0.3, 0, 1], [-17.8, -27, 0.2, 2, 1.1], [-8.4, -45, 0.4, 1, 1],
  [8, -47, -0.4, 0, 1.05], [19.5, -44, -0.2, 1, 1], [-20, -42, 0.7, 0, 1], [-2.2, -60, 0.1, 2, 1.1], [13.4, -61, -0.3, 1, 1.05], [-15.4, -60, 0.3, 1, 1],
]

/** 家の残った丘。中心と半径（m） */
const HILL = { at: [-8, -20, -116], size: [120, 34, 42] } as const

export interface StormTown {
  object: Group
  /** ANM-92 で、丘から浮き上がる家。1軒目は高台から、2軒目は通りから見える */
  adrift: readonly Group[]
  /** ANM-92 が始まってからの秒数。0 なら、どの家も丘に建っている */
  setAdrift(seconds: number): void
}

/** 町の奥の丘と、被害の少なかった家。ANM-92 では、このうちの2軒が、ゆっくり浮き上がる */
function createHill(library: SurfaceLibrary, adrift: Group[]): Group {
  const hill = new Group()
  const { at: [x, y, z], size } = HILL
  addMesh(hill, new SphereGeometry(1, 56, 28).scale(...size), new MeshStandardNodeMaterial({ color: 0x4c5440, roughness: 1 }), [x, y, z]).castShadow = false
  const home = createHouse(library, { width: 6.6, depth: 6, wall: 0x9c978a, seed: 1031, litWindows: 0 })
  mergeStatic(home)
  for (const [hx, hz, turn] of [[-31, -90, -1.2], [-22, -96, -1.7], [-9, -93, -1.4], [3, -98, -1.6], [13, -91, -1.9], [27, -96, -1.5], [38, -92, -1.7]] as const) {
    const house = home.clone()
    house.position.set(hx, y + size[1] * Math.sqrt(Math.max(0, 1 - ((hx - x) / size[0]) ** 2 - ((hz - z) / size[2]) ** 2)) - 0.6, hz)
    house.rotation.y = turn
    hill.add(house)
    if (hx === -22 || hx === 3) adrift.push(house)
  }
  const ridge = createMountains(1032, 420, 34, 0x5c6a68)
  ridge.position.set(-10, -4, -230)
  hill.add(ridge)
  return hill
}

/** 台風の過ぎた町。原点は、手前の通りの中央。奥は、家の残る丘に続く。 */
export function createStormTown(library: SurfaceLibrary, materials: WreckMaterials): StormTown {
  const town = new Group()
  const adrift: Group[] = []
  const mud = library.material('soil', 0x8c8272).clone()
  mud.roughness = 0.62
  addMesh(town, projectUv(sheet(60, 60, [1, 1], 1, (u, v) => {
    const [x, z] = [(u - 0.5) * 170, 14 - v * 130]
    return [x, 0.05 * Math.sin(x * 0.9 + z * 0.4) + 0.05 * Math.sin(z * 0.7 - x * 0.3), z]
  }), 3), mud).castShadow = false
  const road = library.material('asphalt', 0x787a7a)
  addMesh(town, worldBox(3.6, 0.06, 64, 2.4), road, [0.2, 0.045, -30]).castShadow = false

  const shapes = ([
    { seed: 1011, cavities: [{ at: [-2, 6.6, -2], size: [3.6, 2.2, 3.6] }, { at: [2.6, 4.2, 0], size: [1.7, 1.5, 1.7] }], lean: [0.12, 0.06] },
    { seed: 1012, cavities: [{ at: [0.4, 6.7, -2.6], size: [5, 2.6, 5] }, { at: [-2.8, 2.6, -0.4], size: [1.6, 1.6, 2] }], lean: [-0.17, 0.03] },
    { seed: 1013, cavities: [{ at: [0, 5.9, -2.8], size: [5.4, 2.8, 5.4] }, { at: [2.4, 2.6, -0.8], size: [2, 1.3, 2.4] }, { at: [-3, 2.4, -3], size: [1.4, 1.5, 2] }], lean: [0.2, -0.05] },
  ] as const).map(({ seed, cavities, lean }) => createRuin(materials, { seed, width: 7, depth: 6, cavities, lean, fray: 0.4, fine: false }))
  for (const [x, z, turn, kind, scale] of ROWS) {
    const ruin = shapes[kind].clone()
    ruin.position.set(x, 0, z)
    ruin.rotation.y = turn
    ruin.scale.setScalar(scale)
    town.add(ruin)
  }
  // 通りまで散らばった木材と瓦
  const random = createRandom(1021)
  const [wood, stone] = [createLumber(1022, [], 0.3), createLumber(1023, [], 0.05)]
  for (let i = 0; i < 620; i++) {
    const z = 1.5 - random() ** 1.5 * 58
    const x = (random() - 0.5) * (14 - z * 0.5)
    const [yaw, long, y] = [random() * Math.PI, 0.3 + random() ** 1.8 * 3, 0.08 + random() ** 3 * 0.35]
    const [dx, dz] = [(Math.cos(yaw) * long) / 2, (Math.sin(yaw) * long) / 2]
    if (i % 4 === 0) stone.loose([x, y, z], [x + dx * 0.25, y + (random() - 0.4) * 0.12, z + dz * 0.25], 0.24, 0.04, i % 8 ? 0x4a5054 : 0x9a9284, random())
    else wood.loose([x - dx, y, z - dz], [x + dx, y + (random() - 0.35) * 0.3, z + dz], 0.05 + random() * 0.16, 0.02 + random() * 0.06, [TIMBER.lath, TIMBER.post, TIMBER.siding[i % 4]][i % 3], random() * 3)
  }
  addMesh(town, wood.finish(), materials.wood)
  addMesh(town, stone.finish(), materials.stone)
  // かけ直す前に、また飛ばされた青いシート
  const cloth = brush(0.6)
  for (const [x, y, z, turn] of [[4.4, 0.7, -7.2, 0.4], [-9.6, 0.6, -13.6, 1.1], [7.6, 2.2, -17.8, -0.5]] as const) cloth(town, sheet(26, 18, [1, 1], 1, (u, v) => [(u - 0.5) * 3.2, 0.24 * Math.sin(u * 8 + v * 3) * Math.cos(v * 7) - 0.5 * (u - 0.5) ** 2, (v - 0.5) * 2.2]), 0x2c5080, [x, y, z], [0.2, turn, 0.12])
  town.add(createHill(library, adrift))
  for (const house of adrift) markDynamic(house)
  const stood = adrift.map(({ position, rotation }) => ({ y: position.y, turn: rotation.y }))
  return {
    object: town,
    adrift,
    setAdrift(seconds) {
      // 初めは丘に建っているように見え、だんだん隙間が空いていく
      const lifted = 1 - Math.exp(-seconds / 8)
      adrift.forEach((house, i) => {
        house.position.y = stood[i].y + (4.6 + i * 1.6) * lifted
        house.rotation.set(0.05 * lifted * Math.sin(seconds * 0.4 + i), stood[i].turn + 0.012 * seconds, 0.09 * lifted)
      })
    },
  }
}

/** リポーターの立つ、高台の通路と手すり。top は床の高さ、edge は町に面した縁の Z */
export function createTerrace(library: SurfaceLibrary, top: number, edge: number): Group {
  const lookout = new Group()
  addMesh(lookout, worldBox(26, top, 9, 2.4), library.material('concrete', 0x8c8c86), [0, top / 2, edge + 4.5])
  const rail = library.material('paintedMetal', 0x7c868a, 0.5)
  for (let i = 0; i < 14; i++) addMesh(lookout, new CylinderGeometry(0.026, 0.026, 1, 12), rail, [-13 + i * 2, top + 0.5, edge + 0.12])
  for (const y of [0.5, 1]) addMesh(lookout, new CylinderGeometry(0.03, 0.03, 26, 12).rotateZ(Math.PI / 2), rail, [0, top + y, edge + 0.12])
  mergeStatic(lookout)
  return lookout
}
