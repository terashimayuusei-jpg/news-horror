import { Color, CylinderGeometry, DoubleSide, Group, MeshStandardNodeMaterial, PlaneGeometry, type Texture } from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet } from '../../scene/shapes.ts'
import { addMesh, loft, type Ring, type SurfaceLibrary } from '../kit.ts'
import { createPicture } from '../textures.ts'
import { brush } from './props.ts'
import { addRod } from './street.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

interface Line {
  text: string
  /** 縦の位置と文字の大きさ（高さに対する割合） */
  at: number
  size: number
  ink?: string
}

/** 赤地に金の縁の、セールの札。 */
export function createSaleCard(width: number, height: number, lines: readonly Line[], ground = '#c5161d', trim = '#e8c25a'): Texture {
  return createPicture(width, height, 23, (ctx, w, h) => {
    ctx.fillStyle = ground
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = trim
    ctx.lineWidth = Math.min(w, h) * 0.022
    const inset = Math.min(w, h) * 0.05
    ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const { text, at, size, ink = '#fff6dc' } of lines) {
      ctx.fillStyle = ink
      ctx.font = `900 ${size * h}px ${JP_FONT}`
      ctx.fillText(text, w / 2, at * h, w * 0.84)
    }
  })
}

const printed = (map: Texture): MeshStandardNodeMaterial => new MeshStandardNodeMaterial({ map, roughness: 0.75, side: DoubleSide })

/** 天井から下げた布の垂れ幕。原点は上端の中央。 */
export function createHangingBanner(map: Texture, [w, h]: readonly [number, number], drop: number): Group {
  const banner = new Group()
  const metal = brush(0.35, 0.6)
  addMesh(banner, sheet(20, 24, [1, 1], 1, (u, v) => [(u - 0.5) * w, (v - 1) * h, 0.014 * Math.sin(u * 7 + v * 2) * (1.2 - v)]), printed(map))
  for (const y of [0, -h]) metal(banner, new CylinderGeometry(0.012, 0.012, w + 0.06, 12).rotateZ(Math.PI / 2), 0xb0b4b6, [0, y, 0])
  for (const s of [-1, 1]) metal(banner, new CylinderGeometry(0.0025, 0.0025, drop, 6), 0x9a9ea0, [s * w * 0.42, drop / 2, 0])
  return banner
}

/** コートの並ぶハンガーラック。長さは X 方向、原点は床。 */
export function createCoatRack(library: SurfaceLibrary, tones: readonly number[], length: number, seed: number): Group {
  const rack = new Group()
  const steel = library.material('paintedMetal', 0xb4b8ba, 0.8)
  const relief = createRelief(seed)
  for (const s of [-1, 1]) {
    addRod(rack, [(s * length) / 2, 0.06, 0], [(s * length) / 2, 1.48, 0], 0.014, steel)
    addRod(rack, [(s * length) / 2, 0.06, -0.24], [(s * length) / 2, 0.06, 0.24], 0.014, steel)
    for (const z of [-0.22, 0.22]) addMesh(rack, new CylinderGeometry(0.026, 0.026, 0.02, 16).rotateX(Math.PI / 2), library.material('paintedMetal', 0x2a2c2e), [(s * length) / 2, 0.028, z])
  }
  addRod(rack, [-length / 2, 1.48, 0], [length / 2, 1.48, 0], 0.013, steel)
  addRod(rack, [-length / 2, 0.16, 0], [length / 2, 0.16, 0], 0.01, steel)
  const hooks = brush(0.35, 0.6)
  const count = Math.floor(length / 0.085)
  for (let i = 0; i < count; i++) {
    const x = -length / 2 + 0.08 + (i / (count - 1)) * (length - 0.16)
    const wool = library.material('cloth', tones[Math.floor(i / 3) % tones.length])
    const [low, sway] = [0.52 + 0.1 * relief(i * 0.4, 2), 0.02 * relief(i * 0.9, 7)]
    // 肩の線は奥行き方向に走り、横から見ると薄い
    const slab = (y: number, rx: number, rz: number): Ring => ({ center: [x + sway * (1.4 - y), y, 0], rx, rz })
    addMesh(rack, loft([slab(1.42, 0.02, 0.05), slab(1.38, 0.026, 0.15), slab(1.3, 0.034, 0.215), slab(1.05, 0.034, 0.2), slab(0.8, 0.038, 0.215), slab(low, 0.042, 0.23)], 0.4, 0.004, 20), wool)
    hooks(rack, pipe([[x, 1.41, 0], [x, 1.47, 0], [x, 1.5, 0.012], [x, 1.505, -0.004], [x, 1.49, -0.016]], 0.0028, 14, 6), 0xc0c4c6)
  }
  return rack
}

/** 畳んだニットとマフラー・手袋を積んだワゴン。原点は床。 */
export function createSaleWagon(library: SurfaceLibrary, price: Texture): Group {
  const wagon = new Group()
  const wood = library.material('wood', 0xe6cfa8)
  const steel = library.material('paintedMetal', 0xb4b8ba, 0.8)
  const [w, d, top] = [1.5, 0.86, 0.72]
  addMesh(wagon, roundedBox([w, 0.04, d], 0.008, 0.9), wood, [0, top, 0])
  for (const s of [-1, 1]) {
    addMesh(wagon, roundedBox([w + 0.03, 0.2, 0.022], 0.006, 0.9), wood, [0, top + 0.05, (s * d) / 2])
    addMesh(wagon, roundedBox([0.022, 0.2, d], 0.006, 0.9), wood, [(s * w) / 2, top + 0.05, 0])
    for (const z of [-1, 1]) {
      addRod(wagon, [s * (w / 2 - 0.05), 0.06, z * (d / 2 - 0.05)], [s * (w / 2 - 0.05), top, z * (d / 2 - 0.05)], 0.017, steel)
      addMesh(wagon, new CylinderGeometry(0.035, 0.035, 0.026, 20).rotateZ(Math.PI / 2), library.material('paintedMetal', 0x2a2c2e), [s * (w / 2 - 0.05), 0.036, z * (d / 2 - 0.05)])
    }
  }
  const relief = createRelief(24)
  // 畳んだニットの山。1枚ずつ、縁が丸く膨らむ
  for (const [col, x] of [-0.56, -0.2, 0.16].entries()) {
    for (const [row, z] of [0.2, -0.2].entries()) {
      const tall = 4 + ((col * 2 + row) % 3)
      for (let k = 0; k < tall; k++) {
        const tint = [0x8c2f34, 0x2f4a66, 0xc9b48e, 0x3f5a44, 0x6d6a72, 0xd8d3c6][(col + row * 2 + Math.floor(k / 2)) % 6]
        const [dx, turn] = [0.012 * relief(col * 3 + k, row * 5), 0.05 * relief(k * 1.3, col + row * 4)]
        const folded = roundedBox([0.31, 0.046, 0.33], 0.02, 0.16)
        addMesh(wagon, folded, library.material('knit', tint), [x + dx, top + 0.043 + k * 0.044, z], [0, turn, 0])
      }
    }
  }
  // 縁から垂れたマフラーと、籠の手袋
  for (const [i, tint] of [0xb8462e, 0x2c4a5e, 0xd2c39a].entries()) {
    const x = 0.44 + i * 0.13
    addMesh(wagon, sheet(8, 30, [0.11, 0.75], 0.16, (u, v) => {
      const along = v * 0.75
      const across = x + (u - 0.5) * 0.105 + 0.008 * Math.sin(v * 9 + i)
      const over = Math.max(along - 0.36, 0)
      return [across, over === 0 ? top + 0.15 + 0.02 * Math.sin(v * 12 + i * 2) + 0.012 * Math.sin(u * Math.PI) : top + 0.165 - over, over === 0 ? 0.1 + along : 0.462 + 0.012 * Math.sin(u * 7 + v * 8)]
    }), library.material('knit', tint))
  }
  const glove = brush(0.8)
  for (let i = 0; i < 9; i++) {
    const tone = new Color([0x2a2a30, 0x7a3a2c, 0x46546a][i % 3])
    const [x, z, turn] = [0.4 + (i % 3) * 0.14, -0.3 + Math.floor(i / 3) * 0.11, relief(i, 3) * 1.4]
    const palm = new Group()
    glove(palm, roundedBox([0.075, 0.018, 0.1], 0.008), tone)
    for (let k = 0; k < 4; k++) glove(palm, roundedBox([0.0165, 0.015, 0.065], 0.007), tone, [-0.028 + k * 0.0187, 0, 0.078 - Math.abs(k - 1.4) * 0.007])
    glove(palm, roundedBox([0.017, 0.015, 0.05], 0.007), tone, [0.045, 0, 0.02], [0, 0.6, 0])
    palm.position.set(x, top + 0.04 + (i % 2) * 0.018, z)
    palm.rotation.y = turn
    wagon.add(palm)
  }
  // 値札を差した柱
  addRod(wagon, [0.42, top, -d / 2 + 0.03], [0.42, top + 0.6, -d / 2 + 0.03], 0.009, steel)
  addMesh(wagon, new PlaneGeometry(0.56, 0.32), printed(price), [0.42, top + 0.5, -d / 2 + 0.042])
  return wagon
}

/** マネキンの立つ低い台。原点は床、立つ面の高さは height。 */
export function createPlatform(library: SurfaceLibrary, [w, height, d]: readonly [number, number, number]): Group {
  const platform = new Group()
  addMesh(platform, roundedBox([w, height - 0.03, d], 0.01, 1.2), library.material('interior', 0xe8e4da), [0, (height - 0.03) / 2, 0])
  addMesh(platform, roundedBox([w + 0.05, 0.03, d + 0.05], 0.008, 1.1), library.material('wood', 0xb58a5c), [0, height - 0.015, 0])
  return platform
}
