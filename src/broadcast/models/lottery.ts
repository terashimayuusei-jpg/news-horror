import { CylinderGeometry, DoubleSide, Group, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry, type Texture } from 'three/webgpu'
import { createRelief, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, markDynamic, mergeStatic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, type Ctx } from '../textures.ts'
import { brush } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

const printed = (map: Texture): MeshStandardNodeMaterial => new MeshStandardNodeMaterial({ map, roughness: 0.78, side: DoubleSide })

function write(ctx: Ctx, text: string, size: number, x: number, y: number, ink: string, align: 'left' | 'center' | 'right' = 'center'): void {
  ctx.fillStyle = ink
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.font = `900 ${size}px ${JP_FONT}`
  ctx.fillText(text, x, y)
}

/** 抽選器の寸法（m）。軸は Z 方向で、原点は台の下端。玉の出る口は、胴の右下にある */
export const DRUM = { radius: 0.25, depth: 0.25, axis: 0.42, ball: 0.024 } as const

export interface LotteryDrum {
  object: Group
  /** 胴と回し手だけが回る。angle は右回りの向き（ラジアン） */
  turn(angle: number): void
}

/** 福引きの八角の抽選器。 */
export function createLotteryDrum(library: SurfaceLibrary): LotteryDrum {
  const object = new Group()
  const { radius: r, depth, axis } = DRUM
  const wood = library.material('wood', 0xffe0ae)
  const dark = library.material('wood', 0xc88a58)
  const metal = brush(0.3, 0.6)
  const matte = brush(0.6)
  addMesh(object, roundedBox([0.66, 0.03, 0.5], 0.008, 0.5), dark, [0, 0.015, 0])
  for (const s of [-1, 1]) {
    for (const k of [-1, 1]) addMesh(object, roundedBox([0.042, 0.47, 0.032], 0.006, 0.4, true), dark, [k * 0.1, 0.215, s * (depth / 2 + 0.06)], [0, 0, k * 0.42])
    addMesh(object, roundedBox([0.26, 0.036, 0.03], 0.006, 0.4), dark, [0, 0.16, s * (depth / 2 + 0.06)])
    metal(object, new CylinderGeometry(0.034, 0.034, 0.04, 24), 0xb89a50, [0, axis, s * (depth / 2 + 0.06)], [Math.PI / 2, 0, 0])
  }
  mergeStatic(object)

  const drum = new Group()
  addMesh(drum, new CylinderGeometry(r, r, depth, 8), wood, [0, 0, 0], [Math.PI / 2, Math.PI / 8, 0])
  for (const s of [-1, 1]) {
    addMesh(drum, new CylinderGeometry(r * 1.05, r * 1.05, 0.02, 8), dark, [0, 0, s * (depth / 2 + 0.004)], [Math.PI / 2, Math.PI / 8, 0])
    addMesh(drum, new CylinderGeometry(r * 0.8, r * 0.8, 0.014, 8), wood, [0, 0, s * (depth / 2 + 0.012)], [Math.PI / 2, Math.PI / 8, 0])
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8
    metal(drum, roundedBox([0.03, 0.006, depth + 0.026], 0.002), 0xb89a50, [Math.cos(a) * r * 1.02, Math.sin(a) * r * 1.02, 0], [0, 0, a - Math.PI / 2])
    metal(drum, new SphereGeometry(0.0055, 8, 6), 0xd0b468, [Math.cos(a) * r * 0.93, Math.sin(a) * r * 0.93, depth / 2 + 0.017])
  }
  // 玉の出る口と、握りの付いた回し手
  metal(drum, turned([[0.031, 0], [0.034, 0.012], [0.034, 0.026], [0.027, 0.028], [0.026, 0.004]], 24), 0xb89a50, [r * 0.9, 0, 0.03], [0, 0, -Math.PI / 2])
  matte(drum, new CylinderGeometry(0.026, 0.026, 0.004, 20), 0x0c0806, [r * 0.9 + 0.012, 0, 0.03], [0, 0, Math.PI / 2])
  const front = depth / 2 + 0.09
  metal(drum, new CylinderGeometry(0.02, 0.02, 0.05, 20), 0xb8bcbe, [0, 0, front - 0.006], [Math.PI / 2, 0, 0])
  metal(drum, roundedBox([0.2, 0.027, 0.014], 0.006), 0xb8bcbe, [-0.085, 0, front + 0.016])
  matte(drum, turned([[0.006, 0], [0.014, 0.004], [0.018, 0.03], [0.02, 0.06], [0.016, 0.084], [0.008, 0.092], [0, 0.093]], 24), 0xb01818, [-0.172, 0, front + 0.02], [Math.PI / 2, 0, 0])
  mergeStatic(drum)
  drum.position.y = axis
  object.add(markDynamic(drum))
  return {
    object,
    turn(angle) {
      drum.rotation.z = -angle
    },
  }
}

/** 玉を受ける皿。原点は底、内側の幅と奥行きは TRAY */
export const TRAY = { width: 0.44, depth: 0.32, rim: 0.045 } as const

/** 受け皿の奥の列に並ぶ、これまでに出た玉の色。1等の金の玉は、まだない */
const DRAWN = [0xc8c6bc, 0x2c7a3c, 0xc8c6bc, 0xc8c6bc, 0x2454a4, 0xc8c6bc, 0xb41e1e] as const
/** そのうち、ANM-75 で目玉に替わる白い玉 */
const SWAPPED: readonly number[] = [0, 3]
const drawnAt = (i: number): Vec3 => [-0.176 + i * 0.058, 0.019 + DRUM.ball, -0.122 + (i % 3) * 0.004]
/** ANM-75: 目玉に替わる玉の位置（皿の座標） */
export const SWAPPED_BALLS = SWAPPED.map(drawnAt)

export interface BallTray {
  object: Group
  /** 目玉に替わる白い玉 */
  swapped: Group
}

/** 緋毛氈を敷いた受け皿と、これまでに出た玉。 */
export function createBallTray(library: SurfaceLibrary): BallTray {
  const tray = new Group()
  const { width, depth, rim } = TRAY
  const wood = library.material('wood', 0xe6c08a)
  addMesh(tray, roundedBox([width + 0.03, 0.016, depth + 0.03], 0.005, 0.5), wood, [0, 0.008, 0])
  brush(0.9)(tray, worldBox(width, 0.004, depth), 0x23402c, [0, 0.017, 0])
  for (const s of [-1, 1]) {
    addMesh(tray, roundedBox([width + 0.03, rim, 0.015], 0.004, 0.5), wood, [0, rim / 2, (s * (depth + 0.015)) / 2])
    addMesh(tray, roundedBox([0.015, rim, depth + 0.03], 0.004, 0.5), wood, [(s * (width + 0.015)) / 2, rim / 2, 0])
  }
  const gloss = brush(0.24)
  const swapped = new Group()
  for (const [i, tint] of DRAWN.entries()) gloss(SWAPPED.includes(i) ? swapped : tray, new SphereGeometry(DRUM.ball, 22, 14), tint, drawnAt(i))
  for (const part of [tray, swapped]) mergeStatic(part)
  tray.add(markDynamic(swapped))
  return { object: tray, swapped }
}

const PRIZES = [
  { rank: '1等', prize: '温泉旅館 ペア宿泊券', tint: '#e2b23a', edge: '#8a6414' },
  { rank: '2等', prize: 'お米 10キロ', tint: '#c42a24', edge: '#701410' },
  { rank: '3等', prize: '商品券 3000円', tint: '#2a5cb0', edge: '#143060' },
  { rank: '4等', prize: 'みかん 1袋', tint: '#2f8a44', edge: '#174a24' },
  { rank: '5等', prize: 'ティッシュ 1箱', tint: '#d6d3c8', edge: '#8a887e' },
] as const

/** 玉の色と賞品の一覧。脚の付いた板で、原点は床。 */
export function createPrizeBoard(library: SurfaceLibrary): Group {
  const board = new Group()
  const picture = createPicture(900, 1100, 41, (ctx, w, h) => {
    ctx.fillStyle = '#d8cfb4'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#b01c1c'
    ctx.fillRect(0, 0, w, 210)
    write(ctx, '歳末 大福引き', 118, w / 2, 110, '#f4ead0')
    for (const [i, { rank, prize, tint, edge }] of PRIZES.entries()) {
      const y = 305 + i * 165
      ctx.fillStyle = i % 2 ? '#d2c8aa' : '#ddd4bb'
      ctx.fillRect(30, y - 76, w - 60, 152)
      ctx.beginPath()
      ctx.arc(116, y, 50, 0, Math.PI * 2)
      ctx.fillStyle = tint
      ctx.fill()
      ctx.lineWidth = 7
      ctx.strokeStyle = edge
      ctx.stroke()
      write(ctx, rank, 84, 196, y, '#8a1616', 'left')
      write(ctx, prize, i === 0 ? 52 : 66, 344, y, '#241c14', 'left')
    }
  })
  const wood = library.material('wood', 0x9a7048)
  addMesh(board, new PlaneGeometry(0.9, 1.1), printed(picture), [0, 1.42, 0.016])
  addMesh(board, roundedBox([0.96, 1.16, 0.026], 0.006, 0.8), wood, [0, 1.42, 0])
  for (const s of [-1, 1]) addMesh(board, roundedBox([0.05, 1.9, 0.04], 0.006, 0.8, true), wood, [s * 0.4, 0.95, -0.03], [0.02, 0, 0])
  return board
}

/** 紅白の幕。原点は上端の中央で、下へ垂れる。 */
export function createFestiveCurtain([w, h]: readonly [number, number]): Group {
  const curtain = new Group()
  const stripes = createPicture(1024, 64, 42, (ctx, pw, ph) => {
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = i % 2 ? '#a81c1e' : '#b9b4a8'
      ctx.fillRect((i * pw) / 16, 0, pw / 16 + 1, ph)
    }
  })
  const fold = createRelief(43)
  addMesh(curtain, sheet(Math.round(w * 22), 10, [w, h], 3.2, (u, v) => {
    const x = (u - 0.5) * w
    return [x, (v - 1) * h, (0.035 * Math.sin(x * 9 + fold(x * 1.7, v) * 1.6) + 0.02 * fold(x * 4, v * 2)) * (1.15 - v * 0.8)]
  }), printed(stripes))
  return curtain
}

/** 賞品の並ぶ2段の台。幅は約2.6m、原点は床で、正面は +Z。 */
export function createPrizeShelf(library: SurfaceLibrary): Group {
  const shelf = new Group()
  const [matte, gloss] = [brush(0.75), brush(0.35)]
  const cloth = library.material('cloth', 0xc9c2b0)
  for (const [y, z] of [[0.62, 0.16], [0.95, -0.24]] as const) addMesh(shelf, worldBox(2.6, y, 0.4, 0.9), cloth, [0, y / 2, z])
  const bag = createPicture(400, 520, 44, (ctx, w, h) => {
    ctx.fillStyle = '#c8bfa0'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#9c2a22'
    ctx.fillRect(0, 60, w, 60)
    ctx.fillRect(0, h - 90, w, 40)
    write(ctx, '新米', 150, w / 2, 230, '#241a10')
    write(ctx, '10キロ', 84, w / 2, 360, '#8a1c18')
  })
  const sack = printed(bag)
  for (const [i, x] of [-1.02, -0.62, -0.22].entries()) {
    // 上の口を絞った米袋
    addMesh(shelf, sheet(18, 18, [1, 1], 1, (u, v) => {
      const full = Math.sin(Math.min(v * 1.25, 1) * Math.PI * 0.92 + 0.12) ** 0.5
      const across = (u - 0.5) * 0.34 * (0.78 + 0.22 * full)
      return [x + across, 0.95 + v * 0.44, -0.17 + 0.085 * full * Math.cos((u - 0.5) * 2.6) + 0.006 * Math.sin(u * 14 + i)]
    }), sack)
  }
  const gift = createPicture(512, 320, 45, (ctx, w, h) => {
    ctx.fillStyle = '#c4bda8'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#a8201c'
    ctx.lineWidth = 12
    ctx.strokeRect(20, 20, w - 40, h - 40)
    write(ctx, '目録', 120, w / 2, 110, '#201810')
    write(ctx, '温泉旅館 ペア宿泊券', 42, w / 2, 232, '#8a1c18')
  })
  // 1等の目録は、金の台に立ててある
  gloss(shelf, roundedBox([0.62, 0.05, 0.2], 0.01), 0xb08a34, [0.72, 0.975, -0.2])
  addMesh(shelf, new PlaneGeometry(0.56, 0.35), printed(gift), [0.72, 1.18, -0.165], [-0.12, 0, 0])
  matte(shelf, roundedBox([0.58, 0.37, 0.02], 0.004), 0x7a1c18, [0.72, 1.18, -0.18], [-0.12, 0, 0])
  // 赤い網のみかんと、積んだティッシュの箱
  const lumps = createRelief(46)
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < 7; i++) {
      const [layer, a] = [i < 5 ? 0 : 1, (i / 5) * Math.PI * 2 + k]
      const spread = layer === 0 ? 0.062 : 0.03
      gloss(shelf, new SphereGeometry(0.041, 16, 10).scale(1, 0.86, 1), 0xd8761c, [-1.08 + k * 0.27 + Math.cos(a) * spread, 0.655 + layer * 0.058 + 0.004 * lumps(i, k), 0.18 + Math.sin(a) * spread])
    }
  }
  for (let i = 0; i < 9; i++) {
    const [col, row] = [i % 3, Math.floor(i / 3)]
    matte(shelf, roundedBox([0.24, 0.055, 0.12], 0.004), [0x7fa8b8, 0xb88aa0, 0x8fae7c][(col + row) % 3], [0.3 + col * 0.3, 0.65 + row * 0.057, 0.18 + 0.006 * (row % 2)])
    matte(shelf, roundedBox([0.13, 0.002, 0.03], 0.001), 0xcfd2cc, [0.3 + col * 0.3, 0.679 + row * 0.057, 0.18])
  }
  return shelf
}

/** 角を絞った布を掛けた、横に長い机。原点は床で、天面の高さは height。notice は、正面に下げる紙の文字。 */
export function createClothedTable(library: SurfaceLibrary, [w, height, d]: Vec3, notice: string | null = null): Group {
  const table = new Group()
  const cloth = library.material('cloth', 0xa01c22)
  addMesh(table, roundedBox([w, 0.03, d], 0.012, 0.9), cloth, [0, height - 0.015, 0])
  const fold = createRelief(47)
  addMesh(table, sheet(120, 12, [w, height], 0.9, (u, v) => {
    const x = (u - 0.5) * w
    return [x, v * (height - 0.02), d / 2 + (1 - v) * (0.03 + 0.03 * Math.sin(x * 11 + fold(x * 2, 1) * 2)) - 0.004]
  }), cloth)
  for (const s of [-1, 1]) addMesh(table, worldBox(0.02, height - 0.02, d, 0.9), cloth, [s * (w / 2 - 0.01), (height - 0.02) / 2, 0])
  if (notice === null) return table
  const banner = createPicture(1400, 260, 48, (ctx, pw, ph) => {
    ctx.fillStyle = '#d8ceb0'
    ctx.fillRect(0, 0, pw, ph)
    write(ctx, notice, 150, pw / 2, ph * 0.54, '#8a1616')
  })
  addMesh(table, new PlaneGeometry(1.1, 0.204), printed(banner), [-0.1, height - 0.2, d / 2 + 0.085], [-0.05, 0, 0])
  return table
}
