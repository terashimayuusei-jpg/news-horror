import { CylinderGeometry, Group, SphereGeometry } from 'three/webgpu'
import type { SurfaceLibrary, Vec3 } from '../broadcast/kit.ts'
import { createOutdoorUnit } from '../broadcast/models/street.ts'
import { createRandom, type SurfaceId } from '../broadcast/textures.ts'
import { addWindow } from './townHouses.ts'
import { createTownKit, PANES } from './townKit.ts'

/** 1階の構え。シャッター・灯を落とした飾り窓・格子戸・小さな扉・事務所の窓・明るいコインランドリー・たばこの窓口・車の入る間口 */
type Front = 'shutter' | 'halves' | 'window' | 'lattice' | 'snack' | 'office' | 'laundry' | 'tobacco' | 'bay'
/** 2階から上の窓の並び */
type Upper = 'pair' | 'triple' | 'ribbon' | 'veranda' | 'arch' | 'lattice' | 'none'
/** 上の端の形。笠木・段のついた看板の壁・瓦屋根・手すりのある屋上 */
type Cap = 'plain' | 'stepped' | 'tiled' | 'railed'
type Shade = 'stripe' | 'plain' | 'eave' | 'round' | 'none'

export interface ShopLook {
  wide: number
  high: number
  deep?: number
  /** SHOP_NAMES の番号 */
  name: number
  wall: readonly [SurfaceId, number]
  front: Front
  upper: Upper
  cap: Cap
  shade: Shade
  /** 日よけや飾りの色 */
  accent: number
  /** 袖看板の付く側。0 なら付けない */
  blade?: -1 | 0 | 1
  /** 看板の灯がついているか */
  lit: boolean
  /** 道の角に建ち、横の壁も見える側 */
  corner?: -1 | 1
  floors?: 1 | 2 | 3
}

const [METAL, DARK, STONE] = [0x6d7173, 0x2c3032, 0xa09e96]
type Finish = readonly [SurfaceId, number]
const P = (tone: number): Finish => ['plaster', tone]
const W = (tone: number): Finish => ['weathered', tone]
const B = (tone: number): Finish => ['brick', tone]
const T = (tone: number): Finish => ['wood', tone]
const S = (tone: number): Finish => ['shutter', tone]

/** 通りごとの店の並び。どの店も1軒ずつ違う */
export const SHOP_ROWS = {
  /** コンビニの向かい側 */
  storeAcross: [
    { wide: 7, high: 7, name: 25, wall: T(0x6c5a48), front: 'lattice', upper: 'lattice', cap: 'tiled', shade: 'eave', accent: 0x9aa4b0, lit: true },
    { wide: 6.4, high: 8.6, name: 22, wall: P(0xc6c4bc), front: 'office', upper: 'ribbon', cap: 'plain', shade: 'none', accent: 0xc8a024, lit: false, floors: 2 },
    { wide: 8, high: 10.6, name: 38, wall: W(0xb8bcb8), front: 'office', upper: 'triple', cap: 'railed', shade: 'none', accent: 0x1c4a7a, lit: false, floors: 3 },
    { wide: 7, high: 6.6, name: 23, wall: S(0x9ca8a0), front: 'bay', upper: 'pair', cap: 'plain', shade: 'plain', accent: 0x2a6a3c, lit: true },
    { wide: 7.1, high: 7.8, name: 2, wall: P(0xd0ccc0), front: 'window', upper: 'triple', cap: 'plain', shade: 'stripe', accent: 0x1b7a86, lit: true },
  ],
  /** コンビニの西隣 */
  storeWest: [{ wide: 7, high: 6.4, name: 35, wall: S(0xa8a498), front: 'bay', upper: 'none', cap: 'stepped', shade: 'none', accent: 0xd0a81c, lit: false, corner: 1 }],
  /** コンビニの東隣から、交差点の角まで */
  storeEast: [
    { wide: 8.1, high: 8.2, name: 21, wall: P(0xd4d8d6), front: 'office', upper: 'ribbon', cap: 'plain', shade: 'round', accent: 0x1c6a72, lit: true },
    { wide: 8.1, high: 7, name: 24, wall: P(0xb8a888), front: 'halves', upper: 'pair', cap: 'tiled', shade: 'eave', accent: 0x808a96, lit: false },
  ],
  northWest: [
    { wide: 7, high: 7.4, name: 27, wall: P(0xbcc2c4), front: 'window', upper: 'ribbon', cap: 'plain', shade: 'plain', accent: 0xa02a2a, lit: false },
    { wide: 6.4, high: 6.6, name: 34, wall: T(0x7c6a54), front: 'halves', upper: 'lattice', cap: 'tiled', shade: 'eave', accent: 0x8c98a4, lit: false },
    { wide: 7.6, high: 10.2, name: 26, wall: B(0xb89a88), front: 'snack', upper: 'triple', cap: 'railed', shade: 'none', accent: 0x2f3a34, lit: true, floors: 3 },
    { wide: 6.6, high: 7.2, name: 28, wall: P(0xc2b0b8), front: 'window', upper: 'arch', cap: 'stepped', shade: 'round', accent: 0x7a4a6a, lit: false },
    { wide: 7.4, high: 7.8, name: 33, wall: W(0xc0c4be), front: 'office', upper: 'pair', cap: 'plain', shade: 'none', accent: 0x2a5a9a, lit: true, corner: 1 },
  ],
  northEast: [
    { wide: 7.4, high: 6.8, name: 11, wall: S(0x8c9488), front: 'shutter', upper: 'pair', cap: 'plain', shade: 'plain', accent: 0x4f5a34, lit: false },
    { wide: 6.6, high: 7.6, name: 39, wall: P(0xd0b0b0), front: 'snack', upper: 'arch', cap: 'plain', shade: 'round', accent: 0xc87a8a, lit: true },
    { wide: 8, high: 10.4, name: 29, wall: W(0xb0a894), front: 'halves', upper: 'veranda', cap: 'railed', shade: 'stripe', accent: 0xc04a28, lit: false, floors: 3 },
    { wide: 7, high: 7, name: 31, wall: T(0x5c4a38), front: 'lattice', upper: 'lattice', cap: 'tiled', shade: 'eave', accent: 0x8a94a0, lit: true },
    { wide: 7.2, high: 7.6, name: 12, wall: P(0xb4b8b0), front: 'shutter', upper: 'triple', cap: 'stepped', shade: 'none', accent: 0x8c6a1c, lit: true },
  ],
  /** 交差点の突き当たり。夜じゅう明るい店 */
  crossing: [{ wide: 7.2, high: 5.6, name: 36, wall: P(0xc8d0d2), front: 'laundry', upper: 'none', cap: 'plain', shade: 'none', accent: 0x1d5c9c, lit: true }],
  /** 商店街の西側 */
  arcadeWest: [
    { wide: 6.4, high: 7.2, name: 0, wall: P(0xb7ab98), front: 'shutter', upper: 'pair', cap: 'plain', shade: 'stripe', accent: 0x1d6b3a, lit: true, corner: -1 },
    { wide: 7, high: 6.8, name: 6, wall: T(0x5a4636), front: 'lattice', upper: 'lattice', cap: 'tiled', shade: 'eave', accent: 0x9aa4b0, lit: true },
    { wide: 6.2, high: 7.9, name: 7, wall: P(0x9fa4a2), front: 'halves', upper: 'ribbon', cap: 'stepped', shade: 'plain', accent: 0xb0561a, lit: false },
    { wide: 7, high: 7.2, name: 1, wall: B(0xc0a08c), front: 'window', upper: 'arch', cap: 'plain', shade: 'round', accent: 0x6b3a1d, lit: true },
    { wide: 6.6, high: 10.2, name: 8, wall: W(0xbcbab2), front: 'snack', upper: 'triple', cap: 'railed', shade: 'none', accent: 0x1c3a78, lit: true, floors: 3 },
    { wide: 6.2, high: 6.4, name: 13, wall: S(0xa4aaa2), front: 'halves', upper: 'pair', cap: 'plain', shade: 'plain', accent: 0x5a7a88, lit: false },
    { wide: 7, high: 7.8, name: 15, wall: P(0xa8917c), front: 'shutter', upper: 'veranda', cap: 'plain', shade: 'stripe', accent: 0x34507a, lit: true },
    { wide: 6.4, high: 7, name: 20, wall: T(0x4c3a2c), front: 'lattice', upper: 'pair', cap: 'tiled', shade: 'eave', accent: 0x6c7682, lit: true },
  ],
  arcadeEast: [
    { wide: 6.6, high: 8, name: 3, wall: P(0xc4b8a4), front: 'halves', upper: 'pair', cap: 'stepped', shade: 'stripe', accent: 0xa31f22, lit: true },
    { wide: 6.2, high: 7.2, name: 16, wall: P(0xd2cdbd), front: 'window', upper: 'triple', cap: 'plain', shade: 'none', accent: 0x8a1d1d, lit: false },
    { wide: 7, high: 7.6, name: 4, wall: W(0xaeb2b0), front: 'shutter', upper: 'ribbon', cap: 'plain', shade: 'plain', accent: 0x244c8c, lit: true },
    { wide: 3.2, high: 3.6, name: 37, wall: P(0xb0a48c), front: 'tobacco', upper: 'none', cap: 'plain', shade: 'stripe', accent: 0xa8241e, lit: true, corner: -1, floors: 1 },
  ],
  /** 商店街の枝道の北側・南側 */
  branchNorth: [
    { wide: 6.8, high: 7.4, name: 14, wall: P(0xc8c0ac), front: 'window', upper: 'veranda', cap: 'plain', shade: 'stripe', accent: 0x3f6b46, lit: true },
    { wide: 6.6, high: 7, name: 5, wall: T(0x705a46), front: 'halves', upper: 'lattice', cap: 'tiled', shade: 'plain', accent: 0x4b2a66, lit: false },
    { wide: 7.4, high: 8.2, name: 9, wall: P(0xb4c0c4), front: 'shutter', upper: 'ribbon', cap: 'stepped', shade: 'none', accent: 0x2f6f8c, lit: true, corner: -1 },
  ],
  branchSouth: [
    { wide: 6.4, high: 7.4, name: 18, wall: T(0x3c3028), front: 'lattice', upper: 'pair', cap: 'stepped', shade: 'plain', accent: 0x28282c, lit: true, corner: -1 },
    { wide: 7.2, high: 8, name: 10, wall: P(0xc8b0b4), front: 'shutter', upper: 'arch', cap: 'plain', shade: 'stripe', accent: 0x8a3f5c, lit: false },
    { wide: 6.4, high: 7, name: 19, wall: B(0x9a8078), front: 'snack', upper: 'veranda', cap: 'plain', shade: 'round', accent: 0x3a1f4a, lit: true },
    { wide: 7, high: 7.6, name: 17, wall: P(0xb8b4a0), front: 'window', upper: 'pair', cap: 'tiled', shade: 'plain', accent: 0xa83a24, lit: true, corner: 1 },
  ],
  arcadeSouthEast: [
    { wide: 7.4, high: 7, name: 30, wall: S(0xb4a890), front: 'halves', upper: 'triple', cap: 'plain', shade: 'stripe', accent: 0xc8862a, lit: true },
    { wide: 7.2, high: 7.8, name: 32, wall: P(0xd0ccc4), front: 'window', upper: 'arch', cap: 'plain', shade: 'round', accent: 0x3c5a48, lit: false },
  ],
} as const satisfies Record<string, readonly ShopLook[]>

/** 閉まった商店を1軒。正面は +X、原点は正面の下端の中央 */
export function createTownShop(library: SurfaceLibrary, look: ShopLook): Group {
  const kit = createTownKit(library)
  const random = createRandom(400 + look.name)
  const shop = new Group()
  const { wide, high, deep = 6, name, wall, front, upper, cap, shade, accent, blade = name % 2 ? 1 : -1, lit, corner, floors = 2 } = look
  const inner = wide - 0.5
  const board = wall[0] === 'wood' || wall[0] === 'shutter'
  const finish = { tile: board ? 1.7 : 2.4, upright: board }
  kit.box(shop, wall[0], wall[1], [deep, high, wide], [-deep / 2, high / 2, 0], finish)

  // ---- 1階の構え ----
  const shutter = (z: number, w: number, tone: number): void => {
    kit.box(shop, 'shutter', tone, [0.08, 2.45, w], [0.03, 1.22, z], { tile: 2.5 })
    for (const s of [-1, 1]) kit.box(shop, 'paintedMetal', METAL, [0.2, 2.6, 0.12], [0.05, 1.3, z + (s * w) / 2])
    kit.box(shop, 'paintedMetal', METAL, [0.3, 0.26, w + 0.1], [0.1, 2.58, z])
  }
  const glass = (part: 'showcase' | 'office' | 'laundry', z: number, w: number, level: number, frame = METAL): void => {
    kit.box(shop, 'brick', 0x8c7c70, [0.14, 0.42, w], [0.05, 0.21, z], { tile: 1.8 })
    kit.card(shop, part, [w, 2.1], [0.04, 1.47, z], level)
    const posts = Math.max(Math.round(w / 1.5), 1)
    for (let i = 0; i <= posts; i++) kit.box(shop, 'paintedMetal', frame, [0.12, 2.2, 0.06], [0.06, 1.47, z - w / 2 + (i * w) / posts])
    for (const y of [0.44, 2.54]) kit.box(shop, 'paintedMetal', frame, [0.14, 0.07, w + 0.06], [0.06, y, z])
  }
  const entrance = (z: number, tone: number, wood: boolean): void => {
    kit.box(shop, wood ? 'wood' : 'paintedMetal', tone, [0.07, 2.2, 0.96], [0.04, 1.12, z], { upright: true })
    for (const s of [-1, 1]) kit.box(shop, 'paintedMetal', DARK, [0.14, 2.3, 0.08], [0.06, 1.15, z + s * 0.52])
    kit.box(shop, 'paintedMetal', DARK, [0.14, 0.08, 1.12], [0.06, 2.28, z])
    kit.rod(shop, 0xa89c7c, [0.11, 0.95, z + 0.36], [0.11, 1.35, z + 0.36], 0.018)
    kit.box(shop, 'concrete', STONE, [0.5, 0.12, 1.3], [0.25, 0.06, z])
  }
  const notice = (z: number): void => void kit.card(shop, 'closed', [0.3, 0.42], [0.105, 1.5, z])
  const tones = [0xb9c2c0, 0x8fa39c, 0xb0a48e, 0x7d8c98, 0xa89890]
  const side = random() < 0.5 ? -1 : 1
  if (front === 'shutter') {
    shutter(0, inner, tones[name % 5])
    notice(side * inner * 0.18)
  } else if (front === 'halves') {
    shutter(-inner / 4, inner / 2 - 0.08, tones[name % 5])
    shutter(inner / 4, inner / 2 - 0.08, tones[(name + 1) % 5])
    notice(side * inner * 0.3)
  } else if (front === 'window') {
    glass('showcase', side * 0.85, inner - 1.7, 0.16)
    entrance(-side * (inner / 2 - 0.62), accent, false)
    notice(-side * (inner / 2 - 0.62))
  } else if (front === 'office') {
    glass('office', side * 0.85, inner - 1.7, 0.1, 0x8a8e90)
    entrance(-side * (inner / 2 - 0.62), 0x7c868a, false)
  } else if (front === 'laundry') {
    glass('laundry', 0.6, inner - 1.2, 1.5, 0xb4babc)
    kit.box(shop, 'paintedMetal', accent, [0.18, 0.3, wide], [0.08, 2.76, 0])
    entrance(-inner / 2 + 0.56, 0xb4babc, false)
    kit.card(shop, 'frost', [0.7, 1.7], [0.085, 1.25, -inner / 2 + 0.56], 0.9)
  } else if (front === 'tobacco') {
    kit.card(shop, 'tobacco', [1.5, 0.75], [0.03, 1.5, 0.2], 0.25)
    kit.box(shop, 'wood', 0x7a5c40, [0.5, 0.08, 1.8], [0.2, 1.02, 0.2])
    kit.box(shop, 'wood', 0x7a5c40, [0.16, 1, 1.8], [0.05, 0.5, 0.2], { upright: true })
    for (const s of [-1, 1]) kit.box(shop, 'paintedMetal', DARK, [0.12, 0.9, 0.06], [0.05, 1.5, 0.2 + s * 0.8])
  } else if (front === 'bay') {
    shutter(side * 0.7, inner - 1.4, tones[(name + 2) % 5])
    entrance(-side * (inner / 2 - 0.5), 0x5a5e5c, false)
  } else if (front === 'lattice') {
    // 格子戸。障子の奥に、薄い灯が残る店もある
    kit.box(shop, 'wood', 0x3a2a1e, [0.1, 2.5, inner], [0.02, 1.25, 0], { upright: true })
    kit.card(shop, 'frost', [inner - 0.3, 1.5], [0.075, 1.5, 0], lit ? 0.28 : 0.02)
    for (let k = -inner / 2 + 0.1; k < inner / 2; k += 0.13) kit.box(shop, 'wood', 0x5c4430, [0.05, 2.3, 0.035], [0.11, 1.25, k], { upright: true })
    for (const y of [0.55, 0.78, 2.28]) kit.box(shop, 'wood', 0x4a3626, [0.08, 0.09, inner], [0.11, y, 0])
    for (let i = 0; i <= 4; i++) kit.box(shop, 'wood', 0x4a3626, [0.12, 2.4, 0.1], [0.1, 1.2, -inner / 2 + (i * inner) / 4])
  } else {
    // 窓の小さな店。木の扉と、灯の入った置き看板
    entrance(side * 1.1, accent, true)
    kit.box(shop, 'wood', 0x5a4434, [0.08, 0.95, inner - 0.2], [0.02, 0.48, 0], { upright: true })
    addWindow(kit, shop, [0.02, 1.6, -side * 1.2], [1.4, 0.7], name, lit)
    kit.box(shop, 'paintedMetal', DARK, [0.4, 0.95, 0.36], [0.75, 0.55, side * 2.1])
    for (const [turn, x] of [[0, 0.955], [Math.PI, 0.545]] as const) kit.card(shop, `blade${name}`, [0.34, 0.8], [x, 0.57, side * 2.1], lit ? 0.9 : 0.02, turn)
  }
  for (const s of [-1, 1]) if (front !== 'lattice') kit.box(shop, 'concrete', STONE, [0.16, 2.8, 0.2], [0.03, 1.4, s * (wide / 2 - 0.12)])

  // ---- 看板と日よけ ----
  const line = front === 'tobacco' ? 2.95 : 3.4
  const [bw, bh] = [Math.min(inner, front === 'snack' ? 3.4 : 7), front === 'tobacco' ? 0.42 : 0.72]
  kit.box(shop, 'paintedMetal', DARK, [0.16, bh + 0.1, bw + 0.1], [0.14, line, 0])
  kit.card(shop, `board${name}`, [bw, bh], [0.226, line, 0], lit ? 0.75 : 0.015)
  if (!lit && front !== 'tobacco') {
    for (const z of [-bw * 0.32, 0, bw * 0.32]) {
      kit.box(shop, 'paintedMetal', METAL, [0.46, 0.03, 0.03], [0.34, line + 0.55, z], { turn: [0, 0, 0.16] })
      kit.form(shop, 'paintedMetal', METAL, new CylinderGeometry(0.03, 0.08, 0.1, 8), [0.57, line + 0.54, z])
    }
  }
  const under = line - bh / 2 - 0.1
  if (shade === 'stripe' || shade === 'plain') {
    const count = shade === 'stripe' ? 14 : 1
    const w = (wide - 0.3) / count
    const reach = front === 'tobacco' ? 0.7 : 1.05
    for (let i = 0; i < count; i++) {
      const [a, b] = [-wide / 2 + 0.15 + i * w, -wide / 2 + 0.15 + (i + 1) * w]
      const tone = i % 2 ? 0xc9c0ae : accent
      kit.faces(shop, 'cloth', tone, [[[0.1, under, b], [0.1 + reach, under - 0.55, b], [0.1 + reach, under - 0.55, a], [0.1, under, a]], [[0.1 + reach, under - 0.69, b], [0.1 + reach, under - 0.69, a], [0.1 + reach, under - 0.55, a], [0.1 + reach, under - 0.55, b]]], 1)
    }
    for (const s of [-1, 1]) kit.rod(shop, METAL, [0.1, under - 0.56, s * (wide / 2 - 0.17)], [0.1 + reach, under - 0.56, s * (wide / 2 - 0.17)], 0.013)
  } else if (shade === 'round') {
    // 丸く張り出した幌
    const w = Math.min(wide - 0.6, 5)
    const steps = 6
    const polygons = Array.from({ length: steps }, (_, i): Vec3[] => {
      const [a, b] = [(i / steps) * Math.PI * 0.5, ((i + 1) / steps) * Math.PI * 0.5]
      const at = (angle: number): readonly [number, number] => [0.1 + Math.sin(angle) * 0.85, under - 0.75 + Math.cos(angle) * 0.75]
      const [[ax, ay], [bx, by]] = [at(a), at(b)]
      return [[bx, by, w / 2], [bx, by, -w / 2], [ax, ay, -w / 2], [ax, ay, w / 2]]
    })
    kit.faces(shop, 'cloth', accent, polygons, 1)
  } else if (shade === 'eave') {
    kit.box(shop, 'roofTile', accent, [1.15, 0.08, wide + 0.1], [0.5, under - 0.02, 0], { turn: [0, 0, -0.3], tile: 1.8 })
    kit.box(shop, 'wood', 0x4a3626, [1, 0.1, 0.1], [0.45, under - 0.2, 0])
    for (let k = -wide / 2 + 0.2; k < wide / 2; k += 0.55) kit.box(shop, 'wood', 0x4a3626, [1, 0.07, 0.06], [0.48, under - 0.12, k], { turn: [0, 0, -0.3] })
  }
  if (blade !== 0 && floors > 1) {
    const [z, y] = [blade * (wide / 2 - 0.3), front === 'laundry' ? 4.4 : 5]
    kit.box(shop, 'paintedMetal', DARK, [0.72, 1.62, 0.14], [0.56, y, z])
    for (const s of [-1, 1]) kit.card(shop, `blade${name}`, [0.64, 1.52], [0.56, y, z + s * 0.075], lit ? 0.75 : 0.02, s * -Math.PI / 2)
    for (const dy of [-0.6, 0.6]) kit.box(shop, 'paintedMetal', METAL, [0.3, 0.05, 0.05], [0.12, y + dy, z])
  }

  // ---- 2階から上 ----
  const story = (high - 4.1) / Math.max(floors - 1, 1)
  for (let floor = 0; floor < floors - 1 && upper !== 'none'; floor++) {
    const y = 4.1 + story * floor + Math.min(story / 2, 1.25)
    if (floor > 0) kit.box(shop, 'concrete', STONE, [0.12, 0.12, wide], [0.04, 4.1 + story * floor, 0])
    const on = (): boolean => random() < (lit ? 0.36 : 0.12)
    const slots = upper === 'pair' || upper === 'veranda' ? [-0.24, 0.24] : upper === 'ribbon' ? [-0.32, -0.107, 0.107, 0.32] : [-0.3, 0, 0.3]
    for (const slot of slots) {
      const z = slot * wide - blade * 0.18
      const w = upper === 'ribbon' ? wide * 0.2 : upper === 'pair' || upper === 'veranda' ? 1.6 : 1.05
      const pane = Math.floor(random() * PANES)
      const bright = on()
      addWindow(kit, shop, [0.01, y, z], [w, upper === 'ribbon' ? 0.95 : 1.15], pane, bright)
      if (upper === 'pair') {
        kit.box(shop, 'concrete', STONE, [0.2, 0.07, w + 0.24], [0.09, y - 0.63, z])
        kit.box(shop, 'paintedMetal', METAL, [0.34, 0.05, w + 0.3], [0.17, y + 0.72, z], { turn: [0, 0, -0.14] })
        for (const dy of [-0.34, -0.08]) kit.box(shop, 'paintedMetal', METAL, [0.025, 0.025, w], [0.17, y + dy, z])
      } else if (upper === 'arch') {
        kit.form(shop, 'concrete', STONE, new CylinderGeometry(w / 2 + 0.12, w / 2 + 0.12, 0.12, 16, 1, false, 0, Math.PI), [0.03, y + 0.6, z], [Math.PI / 2, 0, Math.PI / 2])
        kit.box(shop, 'concrete', STONE, [0.18, 0.08, w + 0.26], [0.07, y - 0.62, z])
      } else if (upper === 'lattice') {
        for (let k = -w / 2; k <= w / 2; k += 0.12) kit.box(shop, 'wood', 0x4a3626, [0.04, 1.3, 0.035], [0.14, y, z + k], { upright: true })
        for (const dy of [-0.62, 0.62]) kit.box(shop, 'wood', 0x4a3626, [0.16, 0.07, w + 0.12], [0.1, y + dy, z])
      } else if (upper === 'triple') {
        for (const s of [-1, 1]) kit.box(shop, 'concrete', STONE, [0.12, 1.35, 0.1], [0.04, y, z + s * (w / 2 + 0.08)])
      }
    }
    if (upper === 'veranda') {
      kit.box(shop, 'concrete', STONE, [0.85, 0.1, wide - 1.6], [0.42, y - 0.76, 0])
      for (const dy of [-0.5, 0.12]) kit.box(shop, 'paintedMetal', METAL, [0.035, 0.035, wide - 1.6], [0.82, y + dy, 0])
      for (let k = -wide / 2 + 0.8; k <= wide / 2 - 0.79; k += 0.18) kit.box(shop, 'paintedMetal', METAL, [0.016, 0.66, 0.016], [0.82, y - 0.2, k])
    }
  }
  if (floors > 1 && front !== 'laundry') kit.box(shop, 'concrete', STONE, [0.12, 0.1, wide], [0.05, 4, 0])

  // ---- 上の端 ----
  if (cap === 'stepped') {
    for (const [w, h] of [[wide, 0.35], [wide * 0.62, 0.8], [wide * 0.3, 1.15]]) kit.box(shop, wall[0], wall[1], [0.24, h, w], [-0.12, high + h / 2, 0], finish)
    kit.box(shop, 'concrete', STONE, [0.34, 0.09, wide * 0.3 + 0.1], [-0.12, high + 1.18, 0])
    for (const s of [-1, 1]) kit.box(shop, 'concrete', STONE, [0.34, 0.08, wide * 0.16 + 0.05], [-0.12, high + 0.83, s * wide * 0.23])
  } else if (cap === 'tiled') {
    const [x0, x1, middle, peak] = [-deep - 0.3, 0.75, -deep / 2 + 0.2, high + 1.55]
    kit.faces(shop, 'roofTile', shade === 'eave' ? accent : 0x8c96a2, [[[x1, high - 0.05, wide / 2], [x1, high - 0.05, -wide / 2], [middle, peak, -wide / 2], [middle, peak, wide / 2]], [[x0, high - 0.05, -wide / 2], [x0, high - 0.05, wide / 2], [middle, peak, wide / 2], [middle, peak, -wide / 2]]], 1.8)
    kit.faces(shop, wall[0], wall[1], [[[x0 + 0.3, high - 0.02, wide / 2 - 0.02], [0, high - 0.02, wide / 2 - 0.02], [middle, peak - 0.2, wide / 2 - 0.02]], [[0, high - 0.02, -wide / 2 + 0.02], [x0 + 0.3, high - 0.02, -wide / 2 + 0.02], [middle, peak - 0.2, -wide / 2 + 0.02]]])
    kit.box(shop, 'wood', 0x4a3626, [0.8, 0.12, wide], [0.35, high - 0.12, 0])
    kit.rod(shop, 0x50565c, [middle, peak + 0.03, -wide / 2], [middle, peak + 0.03, wide / 2], 0.11)
  } else {
    kit.box(shop, 'concrete', STONE, [0.24, 0.16, wide + 0.02], [0, high + 0.04, 0])
    kit.box(shop, 'concrete', 0x7c7a74, [deep, 0.06, wide], [-deep / 2, high + 0.02, 0])
    if (cap === 'railed') {
      for (const y of [0.55, 1.05]) kit.box(shop, 'paintedMetal', METAL, [0.04, 0.04, wide - 0.2], [-0.15, high + y, 0])
      for (let k = -wide / 2 + 0.1; k <= wide / 2; k += wide / 8 - 0.025) kit.box(shop, 'paintedMetal', METAL, [0.04, 1, 0.04], [-0.15, high + 0.56, k])
      kit.form(shop, 'paintedMetal', 0xb4b0a0, new CylinderGeometry(0.7, 0.7, 1.4, 14), [-deep * 0.6, high + 1.5, side * wide * 0.22])
      for (const [dx, dz] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) kit.box(shop, 'paintedMetal', METAL, [0.07, 0.8, 0.07], [-deep * 0.6 + dx, high + 0.4, side * wide * 0.22 + dz])
    } else {
      kit.rod(shop, 0x9a9c98, [-2.4, high, side], [-2.4, high + 1.9, side], 0.02)
      for (const [y, w] of [[1.8, 0.9], [1.6, 0.7], [1.4, 0.5]]) kit.rod(shop, 0x9a9c98, [-2.4, high + y, side - w / 2], [-2.4, high + y, side + w / 2], 0.012)
    }
  }
  kit.rod(shop, METAL, [0.07, 0, -blade * (wide / 2 - 0.06)], [0.07, high, -blade * (wide / 2 - 0.06)], 0.045)

  // ---- 角の店の、横の壁 ----
  if (corner) {
    const z = corner * (wide / 2)
    const turn = corner * -Math.PI / 2
    const at = (x: number, y: number, lift = 0.02): Vec3 => [x, y, z + corner * lift]
    if (floors > 1 && upper !== 'none') {
      for (const [i, x] of [-deep * 0.28, -deep * 0.72].entries()) {
        kit.card(shop, `${lit && i === 0 ? 'lit' : 'dark'}${(name + i) % PANES}`, [1.2, 1.1], at(x, 5.3), lit && i === 0 ? 0.8 : 0, turn)
        for (const dy of [-0.57, 0.57]) kit.box(shop, 'paintedMetal', METAL, [1.32, 0.06, 0.1], at(x, 5.3 + dy, 0.04))
        for (const dx of [-0.62, 0, 0.62]) kit.box(shop, 'paintedMetal', METAL, [0.05, 1.2, 0.07], at(x + dx, 5.3, 0.03))
      }
    }
    // 貼り紙の板・自販機の代わりの小窓・室外機
    kit.box(shop, 'wood', 0x6a5440, [1.9, 1.15, 0.06], at(-deep * 0.3, 1.55, 0.03))
    kit.card(shop, 'paper', [1.7, 0.98], at(-deep * 0.3, 1.55, 0.065), 0, turn)
    if (front !== 'tobacco') kit.card(shop, `board${name}`, [Math.min(deep - 0.8, 4.6), 0.62], at(-deep / 2, 3.35, 0.05), lit ? 0.5 : 0.01, turn)
    const unit = createOutdoorUnit(library, false)
    unit.position.set(...at(-deep * 0.78, 0.36, 0.22))
    unit.rotation.y = corner > 0 ? 0 : Math.PI
    shop.add(unit)
    kit.rod(shop, 0xa8aaa6, at(-deep * 0.6, 0.2, 0.06), at(-deep * 0.6, high - 0.3, 0.06), 0.04)
  }
  // 店先の、しまい忘れた物
  if (front !== 'tobacco' && random() < 0.55) {
    const z = -side * wide * 0.36
    if (random() < 0.5) {
      for (const [i, y] of [0.14, 0.42].entries()) kit.box(shop, 'paintedMetal', [0xb0301e, 0xa88a24, 0x2c5a80][(name + i) % 3], [0.36, 0.26, 0.48], [0.45, y, z], { turn: [0, i * 0.2, 0] })
    } else {
      kit.form(shop, 'concrete', 0x8c6a50, new CylinderGeometry(0.2, 0.15, 0.32, 12), [0.45, 0.16, z])
      for (let i = 0; i < 3; i++) kit.form(shop, 'plant', 0x647a52, new SphereGeometry(0.2, 7, 5), [0.45 + (i - 1) * 0.08, 0.46 + i * 0.14, z], [i, i * 2, 0])
    }
  }
  return shop
}
