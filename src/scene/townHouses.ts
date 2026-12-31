import { BoxGeometry, type BufferGeometry, Color, CylinderGeometry, Group, PlaneGeometry, SphereGeometry } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { SurfaceLibrary, Vec3 } from '../broadcast/kit.ts'
import { createBareTree } from '../broadcast/models/park.ts'
import { createOutdoorUnit } from '../broadcast/models/street.ts'
import { createRandom, type SurfaceId } from '../broadcast/textures.ts'
import { createTownKit, PANES, type TownKit } from './townKit.ts'

/** 壁の仕上げ。横張りの外壁・板張り・塗り壁・トタン・れんが・打ち放し */
type Finish = 'siding' | 'board' | 'plaster' | 'tin' | 'brick' | 'concrete'
/** 屋根の形。妻入り・平入り・寄せ棟・片流れ・陸屋根 */
type Roof = 'front' | 'side' | 'hip' | 'shed' | 'flat'
/** 道との境。塀・生け垣・木の格子・低い塀と柵・開けた駐車場 */
type Fence = 'block' | 'hedge' | 'slats' | 'rail' | 'open'

export interface HouseLook {
  /** 敷地の間口（m） */
  wide: number
  deep: number
  floors: 1 | 2 | 3
  wall: readonly [Finish, number]
  /** 1階だけ、別の仕上げにする */
  lower?: readonly [Finish, number]
  roof: Roof
  tile: number
  /** 瓦か、平らな板の屋根か */
  sheet?: boolean
  /** 玄関の位置（間口の中央から。m） */
  door: number
  doorTone: number
  /** 1階の窓・2階の窓。[位置, 幅, 高さ] */
  low: readonly (readonly [number, number, number])[]
  high: readonly (readonly [number, number, number])[]
  /** ベランダの位置と幅、手すりの作り */
  balcony?: readonly [number, number, 'rail' | 'panel' | 'board']
  /** 張り出した窓の位置 */
  bay?: number
  /** 玄関の側へ張り出した、2階のない部屋。[位置, 幅] */
  wing?: readonly [number, number]
  garage?: readonly [number, number]
  fence: Fence
  fenceTone?: number
  extras: readonly ('dish' | 'solar' | 'heater' | 'laundry' | 'tree' | 'pots' | 'pipe')[]
  /** 灯る窓の数 */
  lit: number
}

/** 家並み。同じ形は、どこにも2軒までしか建てない（道の先の、霞んだ続きは除く） */
export const HOUSES = {
  oldTiled: { wide: 8.2, deep: 7, floors: 2, wall: ['board', 0x8a7460], lower: ['plaster', 0xc4b89e], roof: 'side', tile: 0x9aa4b0, door: 2.2, doorTone: 0x8a6a4a, low: [[-1.5, 2.6, 1.7]], high: [[-1.9, 1.7, 1.1], [1.7, 1.7, 1.1]], fence: 'block', extras: ['tree', 'pipe'], lit: 1 },
  boxModern: { wide: 7.8, deep: 7, floors: 2, wall: ['plaster', 0xd2d2cc], lower: ['board', 0x6a5240], roof: 'flat', tile: 0x50565c, door: -1.9, doorTone: 0x3a2c24, low: [[1.6, 0.6, 1.5], [2.6, 0.6, 1.5]], high: [[-1.6, 2.2, 0.6], [1.9, 1.2, 1.3]], garage: [1.9, 2.8], fence: 'open', extras: ['dish'], lit: 2 },
  gableSiding: { wide: 8.6, deep: 7, floors: 2, wall: ['siding', 0xb8c0b8], roof: 'front', tile: 0xa85a40, door: 0.2, doorTone: 0x54301e, low: [[-2.5, 1.6, 1.2], [2.6, 1.4, 1.2]], high: [[-2, 1.5, 1.2], [2, 1.5, 1.2]], balcony: [0, 2.6, 'rail'], fence: 'rail', extras: ['pots', 'dish'], lit: 1 },
  bungalow: { wide: 9.6, deep: 7, floors: 1, wall: ['plaster', 0xb8a688], roof: 'hip', tile: 0x8c98a4, door: 1.4, doorTone: 0xa88a64, low: [[-2.3, 3.2, 1.8], [3.5, 1, 0.8]], high: [], fence: 'hedge', extras: ['tree', 'laundry'], lit: 1 },
  tallNarrow: { wide: 6.6, deep: 7, floors: 3, wall: ['siding', 0x8c99a8], lower: ['concrete', 0x9c9c98], roof: 'shed', tile: 0x43484e, sheet: true, door: 1.9, doorTone: 0x2a3642, low: [], high: [[-1.2, 1.7, 1.2], [1.6, 0.6, 1.2]], garage: [-1.1, 3], balcony: [-1, 2.8, 'panel'], fence: 'open', extras: ['heater'], lit: 1 },
  brickBase: { wide: 8.6, deep: 7, floors: 2, wall: ['plaster', 0xcabfa6], lower: ['brick', 0xc49a86], roof: 'hip', tile: 0x6d5648, door: -2.4, doorTone: 0x3c2418, low: [[2, 1.8, 1.3]], high: [[-2.4, 1.3, 1.2], [2.2, 1.6, 1.2]], bay: 0.2, fence: 'block', fenceTone: 0xc8a890, extras: ['pots'], lit: 2 },
  tinShack: { wide: 7.2, deep: 6.6, floors: 2, wall: ['tin', 0x8f9a94], lower: ['board', 0x7c6852], roof: 'side', tile: 0x5b6a78, sheet: true, door: -1.7, doorTone: 0x6c6456, low: [[1.5, 1.8, 1.2]], high: [[-1.4, 1.5, 1], [1.5, 1.5, 1]], fence: 'slats', extras: ['pipe', 'heater', 'pots'], lit: 0 },
  farmhouse: { wide: 9.8, deep: 7, floors: 2, wall: ['plaster', 0xd0cab8], lower: ['board', 0x5c4634], roof: 'front', tile: 0x808a96, door: 2.9, doorTone: 0x7a5c3c, low: [[-1.9, 3.6, 1.8]], high: [[-2, 1.8, 1], [2, 1.8, 1]], wing: [2.9, 3.2], fence: 'hedge', extras: ['tree'], lit: 1 },
  greenRoof: { wide: 8, deep: 7, floors: 2, wall: ['siding', 0xd0c4a4], roof: 'hip', tile: 0x4e7a68, door: 0, doorTone: 0x6a3a24, low: [[-2.6, 1.5, 1.2], [2.6, 1.5, 1.2]], high: [[-2.5, 1.4, 1.2], [0, 0.8, 0.8], [2.5, 1.4, 1.2]], fence: 'rail', fenceTone: 0xd0cdc0, extras: ['solar', 'dish'], lit: 2 },
  darkCube: { wide: 8, deep: 7, floors: 2, wall: ['siding', 0x5a5f68], roof: 'shed', tile: 0x3a3e44, sheet: true, door: -2.6, doorTone: 0xa87c4c, low: [[0.4, 0.5, 1.7], [1.4, 0.5, 1.7], [2.4, 0.5, 1.7]], high: [[-0.4, 3.4, 0.5]], fence: 'slats', fenceTone: 0x8a7058, extras: ['tree', 'solar'], lit: 1 },
  terrace: { wide: 8.4, deep: 6.8, floors: 2, wall: ['tin', 0xb8b09c], roof: 'side', tile: 0x7a4a3c, door: -3, doorTone: 0x5c6c74, low: [[-1.2, 1.5, 1.2], [3, 1.3, 1.2]], high: [[-2.2, 1.6, 1.1], [2.2, 1.6, 1.1]], wing: [1.2, 1.6], balcony: [2.2, 3.2, 'board'], fence: 'open', extras: ['laundry', 'pipe', 'pots'], lit: 1 },
  stucco: { wide: 8.4, deep: 7, floors: 2, wall: ['plaster', 0xc8a07c], roof: 'side', tile: 0xb06a48, door: 2.6, doorTone: 0x2e4a3c, low: [[-2.6, 1, 1.5], [-0.6, 1, 1.5]], high: [[-2.4, 1, 1.3], [0, 1, 1.3], [2.4, 1, 1.3]], fence: 'block', fenceTone: 0xe0cfb4, extras: ['pots', 'tree'], lit: 2 },
  twoTone: { wide: 7.6, deep: 7, floors: 2, wall: ['siding', 0xc8ccd0], lower: ['siding', 0x7a5c48], roof: 'front', tile: 0x4a4e54, sheet: true, door: -2.2, doorTone: 0x2c2c30, low: [[1.6, 2.4, 1.7]], high: [[1.7, 2.2, 1.7], [-2.2, 0.7, 0.9]], balcony: [1.6, 3.6, 'panel'], fence: 'rail', extras: ['heater'], lit: 1 },
  clinicHouse: { wide: 8.2, deep: 7, floors: 2, wall: ['concrete', 0xb0aca2], roof: 'flat', tile: 0x6c6f70, door: 0.6, doorTone: 0x72767a, low: [[-2.3, 2, 1], [2.9, 1, 1]], high: [[-2.4, 1.6, 1.2], [0.4, 1.6, 1.2], [2.8, 1.2, 1.2]], fence: 'block', extras: ['pipe', 'solar'], lit: 1 },
} as const satisfies Record<string, HouseLook>

const FLOOR = 2.75
const BASE = 0.35
/** 塀までの距離（m） */
const YARD = 1.85

const SURFACES: Readonly<Record<Finish, { id: SurfaceId; tile: number; upright: boolean }>> = {
  siding: { id: 'shutter', tile: 4.6, upright: false }, tin: { id: 'shutter', tile: 2.4, upright: true }, board: { id: 'wood', tile: 1.6, upright: true },
  plaster: { id: 'plaster', tile: 2.4, upright: false }, brick: { id: 'brick', tile: 1.8, upright: false }, concrete: { id: 'weathered', tile: 2.6, upright: false },
}
const [FRAME, PALE, CONCRETE] = [0x3a3c40, 0xc4c6c2, 0x9a9890]

/** 引き違いの窓。中央は [手前の面, 高さ, 位置] で、正面は +X */
export function addWindow(kit: TownKit, parent: Group, [x, y, z]: Vec3, [w, h]: readonly [number, number], pane: number, lit: boolean, frame = FRAME): void {
  kit.card(parent, `${lit ? 'lit' : 'dark'}${pane % PANES}`, [w, h], [x + 0.02, y, z], lit ? 0.85 : 0)
  for (const dz of w > 0.9 ? [-w / 2, 0, w / 2] : [-w / 2, w / 2]) kit.box(parent, 'paintedMetal', frame, [0.07, h + 0.08, 0.045], [x + 0.03, y, z + dz])
  for (const dy of [-h / 2, h / 2]) kit.box(parent, 'paintedMetal', frame, [0.09, 0.045, w + 0.05], [x + 0.035, y + dy, z])
}

/** 屋根。平らな軒裏の板に、斜めの面を載せる */
function addRoof(kit: TownKit, house: Group, look: HouseLook, top: number): void {
  const { roof, tile, sheet = false, deep } = look
  const wide = look.wide - 0.7
  const surface: SurfaceId = sheet ? 'shutter' : 'roofTile'
  const [x0, x1, z0, z1] = [-deep - 0.45, 0.5, -wide / 2 - 0.4, wide / 2 + 0.4]
  const [middleX, middleZ] = [(x0 + x1) / 2, (z0 + z1) / 2]
  const eave = top + 0.1
  const finish = SURFACES[look.wall[0]]
  if (roof === 'flat') {
    kit.box(house, 'concrete', tile, [deep, 0.12, wide], [-deep / 2, top + 0.02, 0])
    for (const s of [-1, 1]) {
      kit.box(house, finish.id, look.wall[1], [deep + 0.1, 0.55, 0.16], [-deep / 2, top + 0.25, s * (wide / 2 - 0.03)], finish)
      kit.box(house, finish.id, look.wall[1], [0.16, 0.55, wide + 0.1], [s > 0 ? -0.03 : -deep + 0.03, top + 0.25, 0], finish)
    }
    kit.box(house, 'paintedMetal', FRAME, [0.24, 0.05, wide + 0.18], [-0.03, top + 0.54, 0])
    return
  }
  kit.box(house, 'paintedMetal', roof === 'shed' ? tile : PALE, [x1 - x0, 0.16, z1 - z0], [middleX, eave - 0.06, middleZ])
  if (roof === 'front') {
    const peak = eave + (z1 - z0) * 0.27
    kit.faces(house, surface, tile, [[[x0, eave, z1], [x1, eave, z1], [x1, peak, 0], [x0, peak, 0]], [[x1, eave, z0], [x0, eave, z0], [x0, peak, 0], [x1, peak, 0]]], 1.8)
    kit.faces(house, finish.id, look.wall[1], [[[x1 - 0.3, eave, z1], [x1 - 0.3, eave, z0], [x1 - 0.3, peak, 0]], [[x0 + 0.2, eave, z0], [x0 + 0.2, eave, z1], [x0 + 0.2, peak, 0]]], finish.tile)
    const run = Math.hypot((z1 - z0) / 2, peak - eave)
    for (const s of [-1, 1]) kit.box(house, 'paintedMetal', PALE, [0.06, 0.2, run], [x1 - 0.02, (eave + peak) / 2, (s * (z1 - z0)) / 4], { turn: [s * Math.atan2(peak - eave, (z1 - z0) / 2), 0, 0] })
    kit.rod(house, 0x50565c, [x0, peak + 0.03, 0], [x1, peak + 0.03, 0], 0.1)
    kit.box(house, 'paintedMetal', FRAME, [0.04, 0.4, 0.55], [x1 - 0.28, eave + 0.75, 0])
  } else if (roof === 'side') {
    const peak = eave + (x1 - x0) * 0.24
    kit.faces(house, surface, tile, [[[x1, eave, z1], [x1, eave, z0], [middleX, peak, z0], [middleX, peak, z1]], [[x0, eave, z0], [x0, eave, z1], [middleX, peak, z1], [middleX, peak, z0]]], 1.8)
    kit.faces(house, finish.id, look.wall[1], [[[x0, eave, z1 - 0.3], [x1, eave, z1 - 0.3], [middleX, peak, z1 - 0.3]], [[x1, eave, z0 + 0.3], [x0, eave, z0 + 0.3], [middleX, peak, z0 + 0.3]]], finish.tile)
    kit.rod(house, 0x50565c, [middleX, peak + 0.04, z0], [middleX, peak + 0.04, z1], 0.11)
  } else if (roof === 'hip') {
    const [reach, peak] = [(x1 - x0) / 2, eave + (x1 - x0) * 0.24]
    const [r0, r1] = [Math.min(z0 + reach, -0.2), Math.max(z1 - reach, 0.2)]
    kit.faces(house, surface, tile, [
      [[x1, eave, z1], [x1, eave, z0], [middleX, peak, r0], [middleX, peak, r1]], [[x0, eave, z0], [x0, eave, z1], [middleX, peak, r1], [middleX, peak, r0]],
      [[x0, eave, z1], [x1, eave, z1], [middleX, peak, r1]], [[x1, eave, z0], [x0, eave, z0], [middleX, peak, r0]],
    ], 1.8)
    kit.rod(house, 0x50565c, [middleX, peak + 0.03, r0], [middleX, peak + 0.03, r1], 0.1)
    for (const x of [x0, x1]) for (const [z, r] of [[z0, r0], [z1, r1]]) kit.rod(house, 0x50565c, [x, eave, z], [middleX, peak + 0.02, r], 0.075)
  } else {
    // 片流れ。道の側が高い
    const [low, high] = [eave, eave + (x1 - x0) * 0.17]
    kit.faces(house, surface, tile, [[[x0, low, z0], [x0, low, z1], [x1, high, z1], [x1, high, z0]]], 1.8)
    kit.faces(house, finish.id, look.wall[1], [[[x0, eave - 0.1, z1 - 0.3], [x1 - 0.4, eave - 0.1, z1 - 0.3], [x1 - 0.4, high - 0.08, z1 - 0.3], [x0, low, z1 - 0.3]], [[x1 - 0.4, eave - 0.1, z0 + 0.3], [x0, eave - 0.1, z0 + 0.3], [x0, low, z0 + 0.3], [x1 - 0.4, high - 0.08, z0 + 0.3]], [[x1 - 0.42, eave - 0.1, z1 - 0.3], [x1 - 0.42, eave - 0.1, z0 + 0.3], [x1 - 0.42, high - 0.08, z0 + 0.3], [x1 - 0.42, high - 0.08, z1 - 0.3]]], finish.tile)
    kit.box(house, 'paintedMetal', FRAME, [0.08, 0.2, z1 - z0], [x1, high - 0.06, 0])
  }
  // 雨樋
  if (roof !== 'shed') kit.rod(house, 0x6a6c6c, [0.06, 0.2, wide / 2 - 0.14], [0.06, eave, wide / 2 - 0.14], 0.04)
}

/** 四角く刈り込んだ生け垣。暗い芯と、外を向いてばらけた葉。[形, 明るさ] を返す */
function createHedge(long: number, random: () => number): [BufferGeometry, number][] {
  const [thick, high] = [0.5, 1.12]
  const core = new BoxGeometry(thick, high, long, 2, 4, Math.max(Math.round(long / 0.3), 1))
  const at = core.getAttribute('position')
  for (let i = 0; i < at.count; i++) {
    // 同じ位置の頂点は、同じだけ動かす
    const wave = Math.sin(at.getY(i) * 9.1 + at.getZ(i) * 5.3) * 0.024 + Math.sin(at.getZ(i) * 11.7 + at.getX(i) * 7) * 0.02
    at.setXYZ(i, at.getX(i) * (1 + wave * 2.6), at.getY(i) + (at.getY(i) > 0 ? wave : 0), at.getZ(i))
  }
  core.computeVertexNormals()
  const leaves: BufferGeometry[][] = [[], []]
  for (let i = 0; i < long * 210; i++) {
    const leaf = new PlaneGeometry(0.05 + random() * 0.035, 0.034 + random() * 0.02)
    leaf.rotateX((random() - 0.5) * 1.5).rotateY((random() - 0.5) * 1.5).rotateZ(random() * 3)
    // 道の側と、上の面だけに付ける
    const top = random() < 0.32
    const z = (random() - 0.5) * long
    if (top) leaf.rotateX(-Math.PI / 2).translate((random() - 0.5) * thick, high / 2 + 0.02, z)
    else leaf.rotateY(Math.PI / 2).translate(thick / 2 + 0.02 + random() * 0.02, (random() - 0.5) * high, z)
    leaves[i % 2].push(leaf)
  }
  const merged = leaves.map((list) => {
    const shape = mergeGeometries(list)
    for (const leaf of list) leaf.dispose()
    return shape
  })
  return [[core, 0.46], [merged[0], 0.8], [merged[1], 0.6]]
}

function addFence(kit: TownKit, yard: Group, look: HouseLook, random: () => number, library: SurfaceLibrary): void {
  const { wide, door, fence, garage } = look
  const tone = look.fenceTone ?? { block: 0xffffff, hedge: 0x5a6e4c, slats: 0x7a6450, rail: 0xa8a69e, open: 0 }[fence]
  // 門と、車を入れる所を空ける
  const gaps = [[door - 0.7, door + 0.7], ...(garage ? [[garage[0] - garage[1] / 2, garage[0] + garage[1] / 2]] : [])].sort((a, b) => a[0] - b[0])
  let at = -wide / 2 + 0.1
  for (const [from, to] of [...gaps, [wide / 2 - 0.1, wide / 2]]) {
    const long = from - at
    if (long > 0.35 && fence !== 'open') {
      const z = (at + from) / 2
      if (fence === 'block') {
        kit.box(yard, 'blockWall', tone, [0.13, 1.2, long], [YARD, 0.6, z], { tile: 1.6 })
        kit.box(yard, 'concrete', CONCRETE, [0.19, 0.07, long], [YARD, 1.23, z])
      } else if (fence === 'hedge') {
        kit.box(yard, 'concrete', CONCRETE, [0.3, 0.2, long], [YARD, 0.1, z])
        for (const [shape, shade] of createHedge(long, random)) kit.form(yard, 'plant', new Color(tone).multiplyScalar(shade).getHex(), shape, [YARD, 0.76, z])
      } else if (fence === 'slats') {
        for (const y of [0.3, 0.85, 1.4]) kit.box(yard, 'wood', tone, [0.04, 0.06, long], [YARD - 0.04, y, z])
        for (let k = at + 0.08; k < from; k += 0.17) kit.box(yard, 'wood', tone, [0.022, 1.5, 0.12], [YARD, 0.8, k], { upright: true, tile: 1.2 })
      } else {
        kit.box(yard, 'concrete', tone, [0.16, 0.55, long], [YARD, 0.27, z])
        for (const y of [0.72, 1.12]) kit.box(yard, 'paintedMetal', 0x54585a, [0.035, 0.035, long], [YARD, y, z])
        for (let k = at + 0.08; k < from; k += 0.21) kit.box(yard, 'paintedMetal', 0x54585a, [0.018, 0.6, 0.018], [YARD, 0.83, k])
      }
    }
    at = to
  }
  if (fence !== 'open') {
    // 門柱と、表札・郵便受け
    for (const s of [-1, 1]) kit.box(yard, fence === 'slats' ? 'wood' : 'concrete', fence === 'slats' ? tone : 0xa8a59c, [0.24, 1.35, 0.24], [YARD, 0.67, door + s * 0.8])
    kit.box(yard, 'paintedMetal', 0x8a2f2a, [0.12, 0.26, 0.3], [YARD + 0.14, 1.08, door + 0.8])
    kit.box(yard, 'concrete', 0xd2cfc4, [0.02, 0.1, 0.18], [YARD + 0.13, 1.14, door - 0.8])
  }
  // 玄関までの敷石
  kit.box(yard, 'concrete', 0xa6a296, [YARD - 0.6, 0.05, 1], [YARD / 2 + 0.3, 0.025, door])
  if (look.extras.includes('tree')) {
    const tree = createBareTree(library, Math.round(wide * 10), 4.4)
    tree.position.set(1, 0, Math.abs(door) < 1 || door > 0 ? -wide / 2 + 0.9 : wide / 2 - 0.9)
    yard.add(tree)
  }
  if (look.extras.includes('pots')) {
    for (let i = 0; i < 4; i++) {
      const [z, r] = [door + (door > 0 ? -1 : 1) * (1 + i * 0.36), 0.11 + random() * 0.05]
      kit.form(yard, 'concrete', [0xa86a4a, 0x8c8478, 0xb0785a, 0x6a6e70][i], new CylinderGeometry(r, r * 0.76, 0.24, 10), [0.55, 0.12, z])
      // 根元から広がる、細い葉
      for (let k = 0; k < 11; k++) {
        const [a, tilt] = [k * 2.4 + random(), 0.2 + random() * 0.75]
        const leaf = new PlaneGeometry(0.035 + random() * 0.02, 0.26 + random() * 0.2, 1, 1).rotateY(random() * 3)
        kit.form(yard, 'plant', k % 2 ? 0x5c7050 : 0x47583e, leaf.translate(0, 0.17, 0).rotateX(tilt).rotateY(a), [0.55, 0.22, z])
      }
    }
  }
}

/** 住宅を1軒。正面は +X で、原点は正面の壁の下端の中央。bare は、塀と庭のない姿（遠くに見える家） */
export function createTownHouse(library: SurfaceLibrary, look: HouseLook, seed: number, { bare = false, shade = 1 } = {}): Group {
  const kit = createTownKit(library)
  const random = createRandom(seed)
  const house = new Group()
  const { deep, floors, door } = look
  const wide = look.wide - 0.7
  const top = BASE + FLOOR * floors
  const paint = (tone: number): number => {
    if (shade === 1) return tone
    const part = (shift: number): number => Math.min(Math.round(((tone >> shift) & 255) * shade), 255) << shift
    return part(16) | part(8) | part(0)
  }
  const wall = (finish: readonly [Finish, number], size: Vec3, at: Vec3): void => {
    const surface = SURFACES[finish[0]]
    kit.box(house, surface.id, paint(finish[1]), size, at, surface)
  }
  const lower = look.lower ?? look.wall
  kit.box(house, 'concrete', 0x8a8a86, [deep, BASE, wide], [-deep / 2, BASE / 2, 0])
  wall(lower, [deep, FLOOR, wide], [-deep / 2, BASE + FLOOR / 2, 0])
  if (floors > 1) wall(look.wall, [deep, FLOOR * (floors - 1), wide], [-deep / 2, BASE + FLOOR + (FLOOR * (floors - 1)) / 2, 0])
  if (look.lower) kit.box(house, 'paintedMetal', FRAME, [deep + 0.05, 0.1, wide + 0.05], [-deep / 2, BASE + FLOOR, 0])
  addRoof(kit, house, { ...look, wall: [look.wall[0], paint(look.wall[1])] }, top)

  // 灯る窓は、2階から順に決める
  let left = look.lit
  let index = Math.floor(random() * PANES)
  const light = (): boolean => left-- > 0
  const levels = Array.from({ length: floors - 1 }, (_, i) => BASE + FLOOR * (i + 1) + 1.5)
  for (const y of levels) {
    for (const [z, w, h] of look.high) {
      addWindow(kit, house, [0, y + (1.2 - h) / 2, z], [w, h], index++, light())
      if (h > 0.9 && !look.balcony) kit.box(house, 'paintedMetal', FRAME, [0.34, 0.05, w + 0.3], [0.17, y + 0.8, z], { turn: [0, 0, -0.14] })
    }
  }
  for (const [z, w, h] of look.low) addWindow(kit, house, [0, BASE + (h > 1.5 ? h / 2 + 0.15 : 1.45), z], [w, h], index++, light())

  // 玄関
  const face = look.wing && Math.abs(look.wing[0] - door) < look.wing[1] / 2 ? 0.9 : 0
  if (look.wing) {
    const [z, w] = look.wing
    wall(lower, [0.9, FLOOR - 0.35, w], [0.45, BASE + (FLOOR - 0.35) / 2, z])
    kit.box(house, look.sheet ? 'shutter' : 'roofTile', look.tile, [1.35, 0.09, w + 0.4], [0.55, BASE + FLOOR - 0.24, z], { turn: [0, 0, -0.2], tile: 1.8 })
    if (face === 0) addWindow(kit, house, [0.9, BASE + 1.5, z], [w * 0.6, 1], index++, light())
  }
  kit.box(house, 'wood', look.doorTone, [0.07, 2.05, 0.92], [face + 0.03, BASE + 1.03, door], { upright: true })
  for (const dz of [-0.5, 0.5]) kit.box(house, 'paintedMetal', FRAME, [0.12, 2.12, 0.07], [face + 0.05, BASE + 1.06, door + dz])
  kit.box(house, 'paintedMetal', FRAME, [0.12, 0.07, 1.07], [face + 0.05, BASE + 2.12, door])
  kit.card(house, 'frost', [0.16, 1.2], [face + 0.072, BASE + 1.2, door - 0.2], look.lit > 0 ? 0.35 : 0)
  kit.rod(house, 0x9a9c98, [face + 0.11, BASE + 0.8, door + 0.34], [face + 0.11, BASE + 1.25, door + 0.34], 0.016)
  kit.box(house, 'concrete', 0xa6a296, [0.9, BASE - 0.05, 1.5], [face + 0.45, (BASE - 0.05) / 2, door])
  if (look.roof === 'flat' || look.roof === 'shed') kit.box(house, 'paintedMetal', FRAME, [1.1, 0.1, 1.7], [face + 0.5, BASE + 2.4, door])
  else if (!face) kit.box(house, look.sheet ? 'shutter' : 'roofTile', look.tile, [1.1, 0.07, 1.8], [0.45, BASE + 2.5, door], { turn: [0, 0, -0.26], tile: 1.8 })
  kit.card(house, 'frost', [0.12, 0.2], [face + 0.12, BASE + 1.95, door + 0.68], look.lit > 0 ? 1.6 : 0)
  // 1階の庇。瓦屋根の家にだけ付く
  if (look.roof === 'side' && !look.sheet && !look.wing) kit.box(house, 'roofTile', look.tile, [0.85, 0.07, wide + 0.2], [0.34, BASE + FLOOR + 0.02, 0], { turn: [0, 0, -0.3], tile: 1.8 })

  if (look.bay !== undefined) {
    const y = BASE + 1.45
    wall(lower, [0.5, 0.5, 1.9], [0.25, y - 0.85, look.bay])
    kit.box(house, 'paintedMetal', PALE, [0.6, 0.12, 2], [0.28, y + 0.72, look.bay])
    addWindow(kit, house, [0.5, y, look.bay], [1.8, 1.2], index++, light(), PALE)
    for (const s of [-1, 1]) kit.card(house, `dark${(index + 3) % PANES}`, [0.46, 1.2], [0.25, y, look.bay + s * 0.93], 0, s * -Math.PI / 2)
  }
  if (look.balcony) {
    const [z, w, rail] = look.balcony
    const y = BASE + FLOOR + 0.12
    kit.box(house, 'concrete', PALE, [1, 0.14, w], [0.5, y, z])
    if (rail === 'rail') {
      for (const dy of [0.2, 1.02]) kit.box(house, 'paintedMetal', 0x5a5e60, [0.04, 0.04, w], [0.98, y + dy, z])
      for (let k = -w / 2; k <= w / 2 + 0.01; k += w / Math.round(w / 0.16)) kit.box(house, 'paintedMetal', 0x5a5e60, [0.016, 0.82, 0.016], [0.98, y + 0.6, z + k])
    } else {
      const board = rail === 'panel' ? (['paintedMetal', 0xaeb4b6] as const) : (['wood', 0x8a7056] as const)
      kit.box(house, board[0], board[1], [0.05, 0.9, w], [0.98, y + 0.52, z])
      kit.box(house, 'paintedMetal', FRAME, [0.08, 0.05, w + 0.04], [0.98, y + 1.02, z])
    }
    for (const s of [-1, 1]) kit.box(house, rail === 'board' ? 'wood' : 'paintedMetal', rail === 'board' ? 0x8a7056 : 0xaeb4b6, [0.96, rail === 'rail' ? 0.05 : 0.9, 0.05], [0.5, y + (rail === 'rail' ? 1.02 : 0.52), z + (s * w) / 2])
    if (rail === 'board') for (const s of [-1, 1]) kit.rod(house, 0x6c6e6e, [0.92, 0, z + s * (w / 2 - 0.08)], [0.92, y, z + s * (w / 2 - 0.08)], 0.04)
  }
  if (look.garage) {
    const [z, w] = look.garage
    kit.box(house, 'shutter', 0x9aa0a0, [0.06, 2.1, w - 0.2], [0.03, BASE + 0.85, z], { tile: 2.4 })
    kit.box(house, 'paintedMetal', FRAME, [0.24, 0.24, w], [0.08, BASE + 2.02, z])
    for (const s of [-1, 1]) kit.box(house, 'paintedMetal', FRAME, [0.14, 2.2, 0.1], [0.06, 1.1, z + s * (w / 2 - 0.05)])
    if (!bare) kit.box(house, 'concrete', 0xb0ada4, [3.1, 0.03, w], [1.55, 0.012, z])
  }
  for (const extra of look.extras) {
    if (extra === 'dish') {
      kit.form(house, 'paintedMetal', 0xd0d0cc, new SphereGeometry(0.26, 12, 5, 0, Math.PI * 2, 0, 0.9), [0.3, top - 0.7, wide / 2 - 0.5], [0, 0, 1.1])
      kit.rod(house, 0x6a6c6c, [0, top - 0.8, wide / 2 - 0.5], [0.3, top - 0.7, wide / 2 - 0.5], 0.016)
    } else if (extra === 'solar' && look.roof !== 'side' && look.roof !== 'front') {
      for (const z of [-1, 0.1, 1.2]) kit.box(house, 'paintedMetal', 0x1a2638, [1.6, 0.05, 1], [-1.8, top + (look.roof === 'flat' ? 0.5 : 1.5), z], { turn: [0, 0, look.roof === 'flat' ? -0.3 : look.roof === 'hip' ? -0.45 : 0.17] })
    } else if (extra === 'heater') {
      kit.box(house, 'paintedMetal', 0xd0d2ce, [0.3, 1.5, 0.6], [0.2, 0.75, door > 0 ? -wide / 2 + 0.5 : wide / 2 - 0.5])
    } else if (extra === 'pipe') {
      const unit = createOutdoorUnit(library, false)
      unit.position.set(0.24, 0.32, door > 0 ? -wide / 2 + 0.7 : wide / 2 - 0.7)
      unit.rotation.y = Math.PI / 2
      house.add(unit)
    } else if (extra === 'laundry') {
      const y = floors > 1 ? BASE + FLOOR + 1.9 : 2.2
      const z = look.balcony ? look.balcony[0] : -wide / 4
      kit.rod(house, 0xa8aaa6, [0.7, y, z - 1.4], [0.7, y, z + 1.4], 0.014)
      for (const s of [-1, 1]) kit.rod(house, 0x7a7c7a, [0, y + 0.2, z + s * 1.2], [0.72, y, z + s * 1.2], 0.012)
    }
  }
  // 裏と横の窓
  addBackSides(kit, house, look, [wide, top], index)
  if (!bare) addFence(kit, house, look, random, library)
  return house
}

/** 裏と横の、小さな窓。隣の家の隙間や、灯荘の廊下から見える */
function addBackSides(kit: TownKit, house: Group, { deep, floors, lit }: HouseLook, [wide, top]: readonly [number, number], index: number): void {
  for (let floor = 0; floor < floors; floor++) {
    const y = BASE + FLOOR * floor + 1.6
    for (const z of [-wide / 4, wide / 4]) {
      const on = lit > 1 && floor === 0 && z > 0
      const w = z > 0 ? 1.5 : 0.8
      kit.card(house, `${on ? 'lit' : 'dark'}${(index + floor) % PANES}`, [w, 1], [-deep - 0.02, y, z], on ? 0.8 : 0, Math.PI)
      for (const dy of [-0.52, 0.52]) kit.box(house, 'paintedMetal', FRAME, [0.08, 0.05, w + 0.1], [-deep - 0.03, y + dy, z])
      for (const dz of [-w / 2, w / 2]) kit.box(house, 'paintedMetal', FRAME, [0.06, 1.05, 0.045], [-deep - 0.03, y, z + dz])
    }
    for (const s of [-1, 1]) {
      kit.card(house, `dark${(index + floor + 5) % PANES}`, [0.7, 0.8], [-deep * 0.4, y + 0.1, s * (wide / 2 + 0.02)], 0, s * -Math.PI / 2)
      for (const dy of [-0.42, 0.42]) kit.box(house, 'paintedMetal', FRAME, [0.78, 0.045, 0.07], [-deep * 0.4, y + 0.1 + dy, s * (wide / 2 + 0.02)])
    }
  }
  kit.rod(house, 0x6a6c6c, [-deep - 0.06, 0.2, -wide / 2 + 0.2], [-deep - 0.06, top, -wide / 2 + 0.2], 0.04)
}
