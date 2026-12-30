import { CylinderGeometry, DoubleSide, Group, MeshStandardNodeMaterial, SphereGeometry } from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, glow, loft, type Ring, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { brush } from './props.ts'
import { addRod } from './street.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
const TAU = Math.PI * 2

/** 藁をなった輪に、裏白・紙垂・橙を付けたしめ飾り。正面は +Z、原点は輪の中央。 */
export function createShimekazari(seed: number): Group {
  const object = new Group()
  const [straw, paper, gloss] = [brush(0.9), brush(0.8), brush(0.4)]
  const random = createRandom(seed)
  // 3本の縄を、互いに巻き付けて輪にする。下ほど太い
  for (let k = 0; k < 3; k++) {
    const strand = Array.from({ length: 48 }, (_, i): Vec3 => {
      const a = (i / 48) * TAU
      const thick = 0.013 + 0.012 * (0.5 - 0.5 * Math.cos(a))
      const twist = a * 9 + (k * TAU) / 3
      const r = 0.125 + Math.cos(twist) * thick
      return [Math.sin(a) * r, Math.cos(a) * r, Math.sin(twist) * thick]
    })
    straw(object, pipe(strand, 0.0145, 150, 6, true), [0xa88a4c, 0x9a7c40, 0xb29656][k])
  }
  // 下がりの藁束
  for (const s of [-1, 0, 1]) {
    for (let i = 0; i < 15; i++) {
      const [x, z] = [s * 0.07 + (random() - 0.5) * 0.02, (random() - 0.5) * 0.02]
      const long = 0.17 + random() * 0.04
      straw(object, pipe([[x, -0.115, z], [x + (random() - 0.5) * 0.02, -0.12 - long * 0.5, z], [x * 1.12 + (random() - 0.5) * 0.05, -0.12 - long, z + (random() - 0.5) * 0.02]], 0.0016, 4, 3), 0xa88c50)
    }
    straw(object, new CylinderGeometry(0.013, 0.013, 0.014, 12), 0x8c2018, [s * 0.07, -0.14, 0])
  }
  // 裏白の葉
  for (const s of [-1, 1]) {
    for (let i = 0; i < 11; i++) {
      const t = i / 10
      const [x, y] = [s * (0.03 + t * 0.13), -0.02 - t * 0.075]
      for (const side of [-1, 1]) paper(object, new SphereGeometry(1, 6, 4).scale(0.006, 0.03 * (1 - t * 0.55), 0.002), side > 0 ? 0x4c6a34 : 0x3f5c2c, [x, y + side * 0.022 * (1 - t * 0.5), 0.032], [0, 0, s * side * 0.5])
    }
  }
  // 段に折った紙垂
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) paper(object, worldBox(0.03, 0.042, 0.0016), i % 2 ? 0xb8b4a8 : 0xc4c0b4, [s * (0.05 + i * 0.013), -0.05 - i * 0.036, 0.042 + (i % 2) * 0.002], [0, 0, s * 0.12])
  gloss(object, new SphereGeometry(0.034, 20, 14).scale(1, 0.88, 1), 0xc8661a, [0, -0.02, 0.055])
  paper(object, new SphereGeometry(1, 8, 5).scale(0.022, 0.009, 0.003), 0x3c5a2a, [0.018, 0.012, 0.06], [0, 0, 0.5])
  paper(object, roundedBox([0.044, 0.1, 0.004], 0.002), 0xa81c1c, [0, 0.075, 0.034])
  paper(object, worldBox(0.032, 0.078, 0.002), 0xb8923c, [0, 0.075, 0.037])
  return object
}

/** 三方に載せた鏡餅。原点は床、高さは約0.3m */
export function createKagamimochi(library: SurfaceLibrary): Group {
  const object = new Group()
  const [rice, gloss, paper] = [brush(0.55), brush(0.4), brush(0.85)]
  const wood = library.material('wood', 0xe2be8a)
  addMesh(object, roundedBox([0.15, 0.075, 0.15], 0.004, 0.4), wood, [0, 0.0375, 0])
  addMesh(object, roundedBox([0.23, 0.012, 0.23], 0.004, 0.4), wood, [0, 0.082, 0])
  for (const s of [-1, 1]) {
    addMesh(object, worldBox(0.23, 0.026, 0.006, 0.4), wood, [0, 0.1, s * 0.112])
    addMesh(object, worldBox(0.006, 0.026, 0.23, 0.4), wood, [s * 0.112, 0.1, 0])
  }
  paper(object, worldBox(0.17, 0.002, 0.17), 0xb8b4a8, [0, 0.09, 0], [0, Math.PI / 4, 0])
  rice(object, turned([[0, 0.09], [0.07, 0.092], [0.09, 0.112], [0.084, 0.136], [0.05, 0.152], [0, 0.155]], 36), 0xb8b4a6)
  rice(object, turned([[0, 0.148], [0.05, 0.15], [0.064, 0.166], [0.058, 0.184], [0.034, 0.196], [0, 0.198]], 32), 0xbcb8aa)
  gloss(object, new SphereGeometry(0.031, 18, 12).scale(1, 0.85, 1), 0xc8661a, [0, 0.218, 0])
  for (const s of [-1, 1]) paper(object, new SphereGeometry(1, 8, 5).scale(0.024, 0.002, 0.009), 0x3c5a2a, [s * 0.018, 0.246, 0], [0, 0, s * 0.4])
  return object
}

/** 開いて干した魚。尾は -Z、原点は中央。 */
function addDriedFish(parent: Group, at: Vec3, turn: number, tone: number): void {
  const matte = brush(0.5)
  const fish = new Group()
  // 身は背から左右へ開き、中央に骨が通る
  const width = (v: number): number => 0.058 * Math.sin(Math.min(v * 1.12, 1) * Math.PI) ** 0.55 + 0.005
  for (const s of [-1, 1]) matte(fish, sheet(6, 14, [1, 1], 1, (u, v) => [(s > 0 ? u : u - 1) * width(v), 0.008 + 0.01 * Math.sin((s > 0 ? u : 1 - u) * Math.PI), 0.11 - v * 0.22]), s > 0 ? tone : tone - 0x060606)
  matte(fish, worldBox(0.004, 0.006, 0.19), 0x8a7258, [0, 0.013, 0])
  for (const s of [-1, 1]) matte(fish, new SphereGeometry(1, 8, 5).scale(0.013, 0.004, 0.034), 0x5a5648, [s * 0.016, 0.01, -0.135], [0, s * 0.5, 0])
  fish.position.set(...at)
  fish.rotation.y = turn
  parent.add(fish)
}

/** ゆでたカニ。前（はさみの側）は +Z、原点は台の上。 */
export function createCrab(): Group {
  const crab = new Group()
  const shellPaint = brush(0.42)
  shellPaint(crab, new SphereGeometry(1, 28, 16).scale(0.075, 0.03, 0.062), 0xa83c18, [0, 0.045, 0])
  shellPaint(crab, new SphereGeometry(1, 24, 12).scale(0.068, 0.02, 0.056), 0xc49468, [0, 0.034, 0.004])
  const bumps = createRandom(41)
  for (let i = 0; i < 26; i++) {
    const [a, r] = [bumps() * TAU, Math.sqrt(bumps()) * 0.8]
    shellPaint(crab, new SphereGeometry(0.0034, 6, 4), 0xbc5226, [Math.cos(a) * r * 0.075, 0.045 + 0.03 * Math.sqrt(1 - r * r), Math.sin(a) * r * 0.062])
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const lean = 0.55 - i * 0.42
      const [knee, tip]: [Vec3, Vec3] = [[s * (0.15 + 0.01 * i), 0.075, lean * 0.15], [s * (0.225 - Math.abs(i - 1.4) * 0.014), 0.01, lean * 0.26]]
      shellPaint(crab, pipe([[s * 0.06, 0.042, lean * 0.06], [s * 0.1, 0.066, lean * 0.1], knee], 0.0095, 8, 7), 0xb4481c)
      shellPaint(crab, pipe([knee, [(knee[0] + tip[0]) / 2 + s * 0.008, 0.052, (knee[2] + tip[2]) / 2], tip], 0.0062, 8, 6), 0xa83c18)
    }
    shellPaint(crab, pipe([[s * 0.05, 0.042, 0.045], [s * 0.1, 0.055, 0.085], [s * 0.085, 0.045, 0.135]], 0.012, 10, 8), 0xb4481c)
    for (const k of [-1, 1]) shellPaint(crab, new SphereGeometry(1, 10, 8).scale(0.009, 0.01, 0.032), 0xb4481c, [s * 0.076 + k * 0.01, 0.042, 0.16], [0, -k * 0.24, 0])
    shellPaint(crab, new SphereGeometry(0.005, 8, 6), 0x120c0a, [s * 0.022, 0.062, 0.058])
  }
  return crab
}

type Goods = 'wreaths' | 'fish' | 'fruit' | 'dry'

/** 竹のざる。原点は底の中央 */
function addBasket(parent: Group, [x, y, z]: Vec3, radius: number): void {
  const cane = brush(0.85)
  cane(parent, turned([[0, 0.004], [radius * 0.9, 0.006], [radius, 0.03], [radius * 1.03, 0.034], [radius * 1.02, 0.018], [radius * 0.92, 0]], 40), 0x9a7a44, [x, y, z])
  for (let i = -5; i <= 5; i++) {
    const half = Math.sqrt(1 - (i / 6) ** 2) * radius * 0.9
    cane(parent, worldBox(half * 2, 0.0014, 0.005), 0x86683a, [x, y + 0.0066, z + (i / 6) * radius * 0.9])
    cane(parent, worldBox(0.005, 0.0014, half * 2), 0xa88850, [x + (i / 6) * radius * 0.9, y + 0.0072, z])
  }
}

/** 歳の市の露店。正面は +Z、原点は正面の地面。title は、軒の幕の文字。間口は 2.6m */
export function createMarketStall(library: SurfaceLibrary, { goods, title, tint, seed }: { goods: Goods; title: string; tint: string; seed: number }): Group {
  const stall = new Group()
  const [w, d, front, back] = [2.6, 1.5, 2.25, 2.62]
  const random = createRandom(seed)
  const pole = library.material('paintedMetal', 0x9aa0a2, 0.6)
  for (const s of [-1, 1]) {
    addRod(stall, [s * (w / 2 - 0.04), 0, -0.05], [s * (w / 2 - 0.04), front, -0.05], 0.018, pole, 8)
    addRod(stall, [s * (w / 2 - 0.04), 0, -d], [s * (w / 2 - 0.04), back, -d], 0.018, pole, 8)
    addRod(stall, [s * (w / 2 - 0.04), front, -0.05], [s * (w / 2 - 0.04), back, -d], 0.014, pole, 8)
  }
  for (const [y, z] of [[front, -0.05], [back, -d]] as const) addRod(stall, [-w / 2, y, z], [w / 2, y, z], 0.014, pole, 8)
  // 縞の屋根と、店の名を染めた軒の幕
  const sag = createRelief(seed)
  const roof = createPicture(512, 64, seed, (ctx, pw, ph) => {
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 ? '#b0aa9c' : tint
      ctx.fillRect((i * pw) / 10, 0, pw / 10 + 1, ph)
    }
  })
  addMesh(stall, sheet(24, 8, [w + 0.16, d], w + 0.16, (u, v) => [(u - 0.5) * (w + 0.16), front + 0.03 + v * (back - front) - 0.05 * Math.sin(v * Math.PI) * Math.abs(Math.sin(u * TAU)) + 0.006 * sag(u * 7, v * 5), 0.12 - v * (d + 0.14)]), new MeshStandardNodeMaterial({ map: roof, roughness: 0.85, side: DoubleSide }))
  const valance = createPicture(1024, 160, seed + 1, (ctx, pw, ph) => {
    ctx.fillStyle = tint
    ctx.fillRect(0, 0, pw, ph)
    ctx.fillStyle = '#c4beae'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 108px ${JP_FONT}`
    ctx.fillText(title, pw / 2, ph * 0.5, pw * 0.9)
  })
  addMesh(stall, sheet(40, 3, [w + 0.16, 0.4], 1, (u, v) => [(u - 0.5) * (w + 0.16), front + 0.03 - (1 - v) * 0.4, 0.125 + 0.012 * Math.sin(u * 40) * (1 - v)]), new MeshStandardNodeMaterial({ map: valance, roughness: 0.85, side: DoubleSide }))
  // 後ろと横を囲う布
  const canvas = library.material('canvas', 0x8c8672)
  addMesh(stall, sheet(26, 2, [w, 2.3], 1.2, (u, v) => [(u - 0.5) * w, 0.2 + v * 2.36, -d + 0.02 * Math.sin(u * 34)]), canvas)
  // 台と、垂らした布
  const table = 0.78
  addMesh(stall, roundedBox([w - 0.14, 0.03, 0.84], 0.006, 0.8), library.material('wood', 0x9a7a54), [0, table - 0.015, -0.5])
  addMesh(stall, sheet(60, 4, [w - 0.14, table], 0.9, (u, v) => [(u - 0.5) * (w - 0.14), v * (table - 0.03), -0.07 + (1 - v) * 0.03 + 0.014 * Math.sin(u * 58)]), library.material('cloth', 0xb0aa98))

  const [matte, gloss] = [brush(0.85), brush(0.4)]
  if (goods === 'wreaths') {
    for (let i = 0; i < 7; i++) {
      const wreath = createShimekazari(seed + i)
      wreath.position.set(-1.02 + i * 0.34, 1.62 - (i % 2) * 0.05, -0.16)
      stall.add(wreath)
      addRod(stall, [-1.02 + i * 0.34, 1.75 - (i % 2) * 0.05, -0.16], [-1.02 + i * 0.34, front, -0.05], 0.0022, pole, 4)
    }
    for (let i = 0; i < 5; i++) {
      const mochi = createKagamimochi(library)
      mochi.scale.setScalar([1, 1.25, 1, 1.4, 1.1][i])
      mochi.position.set(-0.98 + i * 0.49, table, -0.36 - (i % 2) * 0.12)
      stall.add(mochi)
    }
    // 重ねて並べた、小さな輪飾り
    for (let i = 0; i < 12; i++) {
      const small = createShimekazari(seed + 20 + i)
      small.scale.setScalar(0.5)
      small.position.set(-1.05 + i * 0.19, table + 0.012, -0.17 + (i % 2) * 0.03)
      small.rotation.x = -1.45
      stall.add(small)
    }
  } else if (goods === 'fish') {
    for (let k = 0; k < 4; k++) {
      const [x, z] = [-0.9 + k * 0.6, -0.33]
      addBasket(stall, [x, table, z], 0.25)
      if (k % 2) {
        for (const [i, dx] of [-0.07, 0.09].entries()) {
          const crab = createCrab()
          crab.scale.setScalar(0.82)
          crab.position.set(x + dx * 0.8, table + 0.012 + i * 0.045, z + (i ? -0.07 : 0.05))
          crab.rotation.y = (random() - 0.5) * 0.6
          stall.add(crab)
        }
      } else for (let i = 0; i < 4; i++) addDriedFish(stall, [x - 0.15 + i * 0.1, table + 0.01 + i * 0.006, z + (random() - 0.5) * 0.03], Math.PI + (random() - 0.5) * 0.3, [0xb08a54, 0xa88050, 0xba9660][i % 3])
    }
    // 軒に干した魚
    for (let i = 0; i < 11; i++) {
      const hung = new Group()
      addDriedFish(hung, [0, 0, 0], 0, 0xa07a4a)
      hung.rotation.set(Math.PI / 2, 0, 0)
      hung.position.set(-1.05 + i * 0.21, 1.62, -0.7)
      stall.add(hung)
    }
    addRod(stall, [-1.2, 1.76, -0.7], [1.2, 1.76, -0.7], 0.006, pole, 5)
  } else if (goods === 'fruit') {
    for (let k = 0; k < 4; k++) {
      const x = -0.9 + k * 0.6
      addMesh(stall, roundedBox([0.5, 0.14, 0.4], 0.004, 0.6), library.material('wood', 0xc49a68), [x, table + 0.07, -0.36])
      const tone = [0xc8661a, 0xc8661a, 0x9a1c18, 0xb8902c][k]
      for (let i = 0; i < 40; i++) gloss(stall, new SphereGeometry(0.036, 12, 8).scale(1, 0.88, 1), tone, [x - 0.2 + (i % 7) * 0.066 + (random() - 0.5) * 0.012, table + 0.15 + (i >= 28 ? 0.045 : 0) + random() * 0.01, -0.51 + (Math.floor(i / 7) % 4) * 0.095 + (i >= 28 ? 0.045 : 0)])
    }
  } else {
    // 袋に詰めた昆布・豆・削り節
    for (let i = 0; i < 26; i++) {
      const [col, row] = [i % 13, Math.floor(i / 13)]
      const tone = [0x3a3a24, 0x9a7a48, 0x8a3c22, 0xa89468][(col * 3 + row) % 4]
      matte(stall, new SphereGeometry(1, 12, 8).scale(0.075, 0.1, 0.05), tone, [-1.08 + col * 0.18, table + 0.09 + row * 0.03, -0.2 - row * 0.2], [-0.2, 0, 0])
      matte(stall, worldBox(0.05, 0.035, 0.003), 0xa81c1c, [-1.08 + col * 0.18, table + 0.1 + row * 0.03, -0.144 - row * 0.2], [-0.2, 0, 0])
    }
  }
  // 値札
  const price = createPicture(256, 128, seed + 2, (ctx, pw, ph) => {
    ctx.fillStyle = '#c0b893'
    ctx.fillRect(0, 0, pw, ph)
    ctx.fillStyle = '#9c1c18'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 76px ${JP_FONT}`
    ctx.fillText({ wreaths: '800円', fish: '1200円', fruit: '500円', dry: '600円' }[goods], pw / 2, ph / 2, pw * 0.9)
  })
  const tag = new MeshStandardNodeMaterial({ map: price, roughness: 0.8, side: DoubleSide })
  for (const x of [-0.6, 0.62]) addMesh(stall, sheet(1, 1, [0.17, 0.085], 1, (u, v) => [(u - 0.5) * 0.17, v * 0.085, 0]), tag, [x, table + 0.005, -0.1], [-0.25, 0, 0])
  // 裸電球
  for (const x of [-0.75, 0, 0.75]) {
    addRod(stall, [x, front, -0.05], [x, 2.02, -0.22], 0.004, library.material('paintedMetal', 0x202224), 4)
    addMesh(stall, new SphereGeometry(0.034, 14, 10), glow(0xffc880, 5), [x, 1.98, -0.22]).castShadow = false
    matte(stall, new CylinderGeometry(0.017, 0.02, 0.04, 12), 0x1a1a1a, [x, 2.026, -0.22])
  }
  return stall
}

/** 岸壁につないだ小さな漁船。船首は +Z、原点は喫水線の中央。長さは約9m */
export function createFishingBoat(library: SurfaceLibrary, trim: number): Group {
  const boat = new Group()
  const white = library.material('paintedMetal', 0x9a9e9c, 0.1)
  const [matte, steel] = [brush(0.7), brush(0.4, 0.5)]
  const rib = (z: number, half: number, top: number, keel: number): Ring => ({ center: [0, z, 0], rx: half, rz: (top - keel) / 2 })
  // 断面を船首から船尾へつないだ船体。Y軸に沿って作り、横へ倒す
  const hull = loft([rib(-4.4, 1.05, 1, -0.4), rib(-3, 1.3, 1, -0.5), rib(0, 1.4, 1, -0.5), rib(2.6, 1.05, 1.2, -0.4), rib(4, 0.45, 1.4, -0.2), rib(4.7, 0.04, 1.6, 0.2)], 0.4, 0, 28).rotateX(Math.PI / 2)
  addMesh(boat, hull, white, [0, 0.25, 0])
  matte(boat, sheet(24, 1, [1, 1], 1, (u, v) => {
    const z = -4.4 + u * 9
    const half = 1.4 * Math.sqrt(Math.max(0, 1 - Math.max(0, (z - 0.4) / 4.4) ** 2.2)) * (z < -3 ? 0.95 : 1)
    return [half * (v * 2 - 1) * 0.97, 0.86, z]
  }), 0x5a6a5a)
  for (const s of [-1, 1]) matte(boat, pipe([[s * 1.06, 0.98, -4.3], [s * 1.38, 0.98, -2], [s * 1.36, 1.0, 1], [s * 0.95, 1.12, 3], [s * 0.1, 1.3, 4.55]], 0.06, 30, 6), trim)
  // 操舵室と窓・レーダーの柱・集魚灯
  addMesh(boat, roundedBox([1.5, 1.5, 1.9], 0.08, 1.4), white, [0, 1.6, -1.4])
  matte(boat, worldBox(1.32, 0.5, 0.02), 0x10161c, [0, 1.95, -0.44])
  for (const s of [-1, 1]) matte(boat, worldBox(0.02, 0.46, 1.3), 0x10161c, [s * 0.755, 1.95, -1.4])
  matte(boat, roundedBox([1.7, 0.08, 2.2], 0.03), trim, [0, 2.38, -1.35])
  steel(boat, new CylinderGeometry(0.04, 0.05, 2.6, 10), 0x8a8e8e, [0, 3.6, -1.9])
  for (const [y, long] of [[3.4, 1.4], [4.3, 0.9]] as const) steel(boat, new CylinderGeometry(0.02, 0.02, long, 8).rotateZ(Math.PI / 2), 0x8a8e8e, [0, y, -1.9])
  steel(boat, new CylinderGeometry(0.035, 0.045, 2.9, 10), 0x8a8e8e, [0, 2.3, 2.4], [-0.12, 0, 0])
  for (let i = 0; i < 5; i++) {
    steel(boat, new SphereGeometry(0.085, 12, 8), 0xb0b4b0, [0, 2.9 + Math.sin((i / 4) * Math.PI) * -0.14, -0.3 + i * 0.66])
  }
  addRod(boat, [0, 3.0, -1.9], [0, 3.2, 2.5], 0.01, library.material('paintedMetal', 0x2a2c2e), 5)
  // 積んだ網とうき
  for (let i = 0; i < 9; i++) matte(boat, new SphereGeometry(0.13, 12, 8), [0xa84a1c, 0xb8902c][i % 2], [-0.6 + (i % 4) * 0.36, 1.0 + Math.floor(i / 4) * 0.16, 1.2 + (i % 3) * 0.2])
  matte(boat, new SphereGeometry(1, 16, 8).scale(0.75, 0.34, 0.7), 0x2c4a52, [0.1, 0.95, 2.1])
  return boat
}
