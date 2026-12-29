import { CylinderGeometry, Group, type Material, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry } from 'three/webgpu'
import { roundedBox, turned } from '../../scene/shapes.ts'
import { addMesh, glow, type SurfaceLibrary, worldBox } from '../kit.ts'
import { createPicture } from '../textures.ts'
import { type Bookbinder, brush } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 書架の寸法（m）。1連の幅・段の間隔・いちばん下の段の高さ・段数・奥行き・棚板の厚み */
export const SHELF = { unit: 0.9, pitch: 0.35, first: 0.1, shelves: 6, depth: 0.27, board: 0.026 } as const

/** 本を抜いてある所。shelf は下から数えた段、from と to は書架の中央からの位置（m） */
export interface ShelfGap {
  shelf: number
  from: number
  to: number
}

interface ShelfRow {
  units: number
  gaps: readonly ShelfGap[]
  /** 本の厚みの範囲（m）。奥の列は、厚くして冊数を減らす */
  thickness: readonly [number, number]
  /** 上に掲げる分類の札 */
  signs: readonly string[]
}

function createSign(text: string): Material {
  const map = createPicture(512, 128, 3, (ctx, w, h) => {
    ctx.fillStyle = '#e9e4d2'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#2c4a3c'
    ctx.fillRect(0, 0, 22, h)
    ctx.font = `900 70px ${JP_FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, w / 2 + 10, h * 0.54, w * 0.84)
  })
  return new MeshStandardNodeMaterial({ map, roughness: 0.75 })
}

/** 背板のない書架の列。本の抜けた所から、向こうの通路が見える。原点は床の中央、背表紙は +Z。 */
export function createShelfRow(library: SurfaceLibrary, books: Bookbinder, random: () => number, { units, gaps, thickness, signs }: ShelfRow): Group {
  const row = new Group()
  const { unit, pitch, first, shelves, depth, board } = SHELF
  const wood = library.material('wood', 0xb98a5c)
  const length = units * unit
  const height = first + shelves * pitch
  for (let shelf = 0; shelf <= shelves; shelf++) addMesh(row, roundedBox([length, board, depth], 0.004, 1), wood, [0, first + shelf * pitch, 0])
  for (let i = 0; i <= units; i++) addMesh(row, roundedBox([0.036, height + 0.06, depth + 0.012], 0.005, 1, true), wood, [(i - units / 2) * unit, (height + 0.06) / 2, 0])
  addMesh(row, worldBox(length, first, depth - 0.05, 1), wood, [0, first / 2, 0])
  const steel = library.material('paintedMetal', 0x9aa0a2, 0.5)
  for (let shelf = 0; shelf < shelves; shelf++) {
    const y = first + shelf * pitch + board / 2
    const open = gaps.filter((gap) => gap.shelf === shelf)
    // 抜けた所の両脇は、板金のブックエンドが支えている
    for (const { from, to } of open) {
      for (const [x, s] of [[from, 1], [to, -1]] as const) {
        addMesh(row, roundedBox([0.002, 0.15, 0.13], 0.0008), steel, [x - s * 0.004, y + 0.075, 0.02])
        addMesh(row, roundedBox([0.07, 0.0015, 0.12], 0.0006), steel, [x + s * 0.035, y + 0.001, 0.02])
      }
    }
    for (let i = 0; i < units; i++) {
      const end = (i + 1 - units / 2) * unit - 0.02
      for (let x = (i - units / 2) * unit + 0.02; x < end;) {
        const w = thickness[0] + random() * (thickness[1] - thickness[0])
        const inside = open.find(({ from, to }) => x + w > from - 0.006 && x < to + 0.006)
        if (inside) {
          x = inside.to + 0.007
          continue
        }
        if (x + w > end) break
        const h = 0.2 + random() * 0.085
        const lean = random() < 0.05 ? 0.12 : (random() - 0.5) * 0.01
        const shift = lean > 0.05 ? h * 0.12 : 0
        if (x + w + shift > end) break
        books.bind(row, [w, h, 0.18], lean).position.set(x + w / 2 + shift, y, 0.012 - random() * 0.02)
        x += w + shift + 0.002
      }
    }
  }
  signs.forEach((text, i) => {
    const x = (i - (signs.length - 1) / 2) * unit * 2
    addMesh(row, roundedBox([0.62, 0.17, 0.02], 0.005), steel, [x, height + 0.16, depth / 2 - 0.02])
    addMesh(row, new PlaneGeometry(0.58, 0.14), createSign(text), [x, height + 0.16, depth / 2 - 0.0085])
    for (const s of [-1, 1]) addMesh(row, worldBox(0.012, 0.08, 0.012), steel, [x + s * 0.24, height + 0.06, depth / 2 - 0.02])
  })
  return row
}

/** 閲覧用の長机。緑の笠の灯・椅子・読みかけの本が載る。原点は床の中央。 */
export function createReadingTable(library: SurfaceLibrary): Group {
  const table = new Group()
  const wood = library.material('wood', 0x9c7048)
  const brass = brush(0.35, 0.7)
  const matte = brush(0.8)
  const [w, d, h] = [2.2, 0.95, 0.72]
  addMesh(table, roundedBox([w, 0.036, d], 0.01, 1.2), wood, [0, h - 0.018, 0])
  addMesh(table, worldBox(w - 0.16, 0.08, d - 0.16, 1.2), wood, [0, h - 0.076, 0])
  for (const x of [-1, 1]) for (const z of [-1, 1]) addMesh(table, roundedBox([0.065, h - 0.04, 0.065], 0.01, 1, true), wood, [x * (w / 2 - 0.09), (h - 0.04) / 2, z * (d / 2 - 0.09)])
  for (const x of [-0.55, 0.55]) {
    brass(table, turned([[0, 0.018], [0.05, 0.016], [0.078, 0.008], [0.08, 0]], 32), 0x8e7440, [x, h, 0])
    brass(table, new CylinderGeometry(0.007, 0.009, 0.3, 14), 0x8e7440, [x, h + 0.16, 0])
    const shade = matte(table, new CylinderGeometry(0.062, 0.062, 0.26, 28, 1, true, -Math.PI / 2, Math.PI), 0x1f5b40, [x, h + 0.29, 0], [0, 0, Math.PI / 2])
    shade.castShadow = false
    addMesh(table, new CylinderGeometry(0.013, 0.013, 0.2, 12), glow(0xffe2ae, 3.2), [x, h + 0.29, 0.004], [0, 0, Math.PI / 2]).castShadow = false
  }
  // 積んだ本と、開いた本
  for (let i = 0; i < 4; i++) {
    const [bw, bd] = [0.17 - i * 0.007, 0.235 - i * 0.01]
    const turn = [0.12, -0.08, 0.2, 0.02][i]
    for (const y of [0.0015, 0.0265]) matte(table, roundedBox([bw, 0.003, bd], 0.001), [0x5c2428, 0x27435f, 0x9a8a5e, 0x33583e][i], [-0.12, h + i * 0.0295 + y, 0.2], [0, turn, 0])
    matte(table, worldBox(bw - 0.008, 0.022, bd - 0.01), 0xcfc4a6, [-0.12, h + i * 0.0295 + 0.014, 0.2], [0, turn, 0])
  }
  for (const s of [-1, 1]) matte(table, roundedBox([0.15, 0.012, 0.215], 0.004), 0xd9d2bd, [0.2 + s * 0.076, h + 0.009, 0.24], [0, 0.1, s * 0.05])
  const seat = library.material('cloth', 0x5a4636)
  for (const [x, z, turn] of [[-0.55, 0.78, 0.12], [0.55, 0.84, -0.1], [-0.55, -0.72, Math.PI], [0.6, -0.72, Math.PI - 0.1]] as const) {
    const chair = new Group()
    addMesh(chair, roundedBox([0.42, 0.05, 0.4], 0.02, 0.4), seat, [0, 0.43, 0])
    addMesh(chair, roundedBox([0.4, 0.17, 0.022], 0.01, 1), wood, [0, 0.76, 0.2], [0.1, 0, 0])
    for (const sx of [-1, 1]) {
      addMesh(chair, roundedBox([0.032, 0.42, 0.032], 0.006, 1, true), wood, [sx * 0.18, 0.21, -0.17])
      addMesh(chair, roundedBox([0.032, 0.86, 0.032], 0.006, 1, true), wood, [sx * 0.18, 0.43, 0.19], [0.03, 0, 0])
    }
    chair.position.set(x, 0, z)
    chair.rotation.y = turn
    table.add(chair)
  }
  return table
}

/** 返却された本を運ぶ台車。原点は床の中央、背表紙は +Z。 */
export function createBookCart(library: SurfaceLibrary, books: Bookbinder, random: () => number): Group {
  const cart = new Group()
  const steel = library.material('paintedMetal', 0x6f8a86, 0.4)
  const rubber = brush(0.85)
  const w = 0.76
  for (const y of [0.18, 0.52, 0.86]) {
    addMesh(cart, roundedBox([w, 0.018, 0.36], 0.004), steel, [0, y, 0])
    let x = -w / 2 + 0.04
    while (y < 0.8 ? x < w / 2 - 0.1 : x < 0.05) {
      const [bw, h] = [0.024 + random() * 0.026, 0.19 + random() * 0.07]
      books.bind(cart, [bw, h, 0.17], (random() - 0.5) * 0.02).position.set(x + bw / 2, y + 0.01, 0.07)
      x += bw + 0.002
    }
  }
  for (const x of [-1, 1]) {
    addMesh(cart, roundedBox([0.02, 0.92, 0.36], 0.006), steel, [(x * w) / 2, 0.54, 0])
    for (const z of [-0.14, 0.14]) rubber(cart, new CylinderGeometry(0.045, 0.045, 0.024, 20), 0x1c1d1f, [x * 0.33, 0.046, z], [0, 0, Math.PI / 2])
  }
  return cart
}

/** 夜間開館の案内を掲げた、床置きの掲示板。原点は床。 */
export function createNightNotice(library: SurfaceLibrary): Group {
  const stand = new Group()
  const steel = library.material('paintedMetal', 0x5c6266, 0.5)
  const map = createPicture(512, 720, 9, (ctx, w, h) => {
    ctx.fillStyle = '#17294a'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#f3e7b4'
    ctx.beginPath()
    ctx.arc(w * 0.74, 120, 54, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#17294a'
    ctx.beginPath()
    ctx.arc(w * 0.74 - 24, 106, 48, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.font = `900 104px ${JP_FONT}`
    ctx.fillText('夜間', w / 2, 330)
    ctx.fillText('開館', w / 2, 446)
    ctx.fillStyle = '#e2b84a'
    ctx.fillRect(56, 500, w - 112, 82)
    ctx.fillStyle = '#17294a'
    ctx.font = `900 48px ${JP_FONT}`
    ctx.fillText('来月から試行', w / 2, 559, w - 130)
    ctx.fillStyle = '#c9d4e6'
    ctx.font = `700 34px ${JP_FONT}`
    ctx.fillText('市立図書館', w / 2, 656)
  })
  const [y, tilt] = [1.02, -0.12]
  addMesh(stand, roundedBox([0.56, 0.78, 0.018], 0.005), steel, [0, y, 0], [tilt, 0, 0])
  addMesh(stand, new PlaneGeometry(0.52, 0.73), new MeshStandardNodeMaterial({ map, roughness: 0.6 }), [0, y, 0.012], [tilt, 0, 0])
  for (const s of [-1, 1]) {
    addMesh(stand, new CylinderGeometry(0.011, 0.011, 1.36, 12), steel, [s * 0.24, 0.68, -0.02], [tilt * 0.6, 0, 0])
    addMesh(stand, new CylinderGeometry(0.011, 0.011, 0.44, 12), steel, [s * 0.24, 0.02, 0.06], [Math.PI / 2, 0, 0])
  }
  return stand
}

/** 天井に並ぶ照明の板。原点は下の面の中央。lit は明るさ */
export function createCeilingPanel(library: SurfaceLibrary, lit: number): Group {
  const panel = new Group()
  addMesh(panel, worldBox(1.24, 0.03, 0.34), library.material('paintedMetal', 0xd8dad6), [0, 0.014, 0]).castShadow = false
  addMesh(panel, new PlaneGeometry(1.16, 0.26), glow(0xfff0d6, lit), [0, -0.003, 0], [Math.PI / 2, 0, 0]).castShadow = false
  return panel
}

/** 観葉植物の鉢。原点は床。 */
export function createPottedPlant(library: SurfaceLibrary, random: () => number): Group {
  const pot = new Group()
  const matte = brush(0.85)
  matte(pot, turned([[0, 0], [0.13, 0], [0.17, 0.3], [0.18, 0.31], [0.18, 0.34], [0.155, 0.34], [0.15, 0.3], [0, 0.3]], 36), 0xb9b4a8)
  const leaf = library.material('plant', 0x7f9a6a)
  for (let i = 0; i < 26; i++) {
    const [a, long, tilt] = [i * 2.4, 0.42 + random() * 0.4, 0.15 + (i / 26) * 0.95]
    const blade = new SphereGeometry(1, 8, 10).scale(0.042, long / 2, 0.007).translate(0, long / 2, 0)
    const position = blade.getAttribute('position')
    // 先ほど重みで反り返る
    for (let k = 0; k < position.count; k++) position.setZ(k, position.getZ(k) + (position.getY(k) / long) ** 2 * long * 0.35)
    blade.computeVertexNormals()
    addMesh(pot, blade.rotateX(tilt).rotateY(a), leaf, [Math.sin(a) * 0.03, 0.3 + random() * 0.18, Math.cos(a) * 0.03])
  }
  return pot
}
