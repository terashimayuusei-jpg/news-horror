import { type BufferGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, MeshStandardNodeMaterial, PlaneGeometry, TorusGeometry, Vector3 } from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, glow, loft, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { createLongHair, type LongHair } from './longHair.ts'
import { type Brush, brush } from './props.ts'
import { addRod } from './street.ts'

/** 屋外の蛇口の、首から先。口は (0, 0.761, 0.209) で下を向き、首は壁側（-Z）へ続く。 */
export function addFaucet(parent: Group, chrome: Brush, matte: Brush): void {
  // 下へ曲がる吐水口と、横縞の口金
  chrome(parent, pipe([[0, 0.845, 0.12], [0, 0.846, 0.155], [0, 0.838, 0.187], [0, 0.815, 0.205], [0, 0.785, 0.209]], 0.0145, 24, 20), 0xc4c9cb)
  chrome(parent, turned([[0.015, 0.02], [0.0185, 0.016], [0.0185, 0.004], [0.0165, 0.002], [0.0185, 0], [0.0185, -0.012], [0.013, -0.014]], 28), 0xaab0b2, [0, 0.775, 0.209])
  matte(parent, new CircleGeometry(0.0128, 20), 0x07090a, [0, 0.7612, 0.209], [Math.PI / 2, 0, 0])
  // 弁の首と、三つ又の握り。中央の青い蓋は水の印
  chrome(parent, turned([[0.0165, 0], [0.0165, 0.012], [0.0125, 0.018], [0.0125, 0.03], [0.009, 0.034], [0.0075, 0.06]], 24), 0xb4b9bb, [0, 0.862, 0.105])
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5
    const [cx, cz] = [Math.cos(a), Math.sin(a)]
    chrome(parent, loft([{ center: [cx * 0.004, 0.924, 0.105 + cz * 0.004], rx: 0.009, rz: 0.008 }, { center: [cx * 0.024, 0.926, 0.105 + cz * 0.024], rx: 0.0075, rz: 0.0065 }, { center: [cx * 0.042, 0.93, 0.105 + cz * 0.042], rx: 0.011, rz: 0.0095 }, { center: [cx * 0.052, 0.931, 0.105 + cz * 0.052], rx: 0.003, rz: 0.003 }], 0.4, 0, 14), 0xc8cdcf)
  }
  chrome(parent, turned([[0.014, -0.012], [0.0155, 0], [0.013, 0.01], [0.01, 0.0115]], 24), 0xc4c9cb, [0, 0.926, 0.105])
  matte(parent, turned([[0.0102, 0], [0.0095, 0.0025], [0, 0.0035]], 20), 0x2468b8, [0, 0.9375, 0.105])
}

/** 流しの寸法（m）。蛇口の柱の手前に置く。floor は底、rim は縁の高さ */
const SINK = { width: 0.52, from: 0.05, to: 0.5, floor: 0.2, rim: 0.36, wall: 0.05 } as const
const SPOUT = { y: 0.7612, z: 0.209 } as const

/** 氷を足す関数。透けるので影は落とさない（落とすと、氷柱の影が黒い筋に見える） */
function iceBrush(): (parent: Group, geometry: BufferGeometry, at?: Vec3, rotation?: Vec3) => void {
  const ice = new MeshStandardNodeMaterial({ color: 0xc4dcee, roughness: 0.12, transparent: true, opacity: 0.82 })
  return (parent, geometry, at, rotation) => {
    addMesh(parent, geometry, ice, at, rotation).castShadow = false
  }
}

/** 先の尖った氷柱。原点は付け根で、下へ伸びる。 */
const icicle = (length: number, radius: number, seed: number): BufferGeometry =>
  loft(
    Array.from({ length: 6 }, (_, i) => {
      const t = i / 5
      const r = radius * (1 - t) ** 0.8 * (1 + 0.16 * Math.sin(t * 17 + seed)) + 0.0006
      return { center: [0.004 * Math.sin(t * 5 + seed), -t * length, 0.003 * Math.sin(t * 7 + seed * 2)] as const, rx: r, rz: r }
    }),
    0.4,
    0,
    10,
  )

/** 凍りついた屋外の水栓と流し。原点は床で、蛇口は +Z へ突き出す。 */
export function createFrozenSink(library: SurfaceLibrary): Group {
  const sink = new Group()
  const concrete = library.material('concrete', 0xb9b6ae)
  const { width, from, to, floor, rim, wall } = SINK
  const depth = to - from
  addMesh(sink, roundedBox([0.13, 0.96, 0.13], 0.012, 1), concrete, [0, 0.48, -0.03])
  const middle = (from + to) / 2
  addMesh(sink, worldBox(width, floor, depth, 1), concrete, [0, floor / 2, middle])
  for (const z of [from + wall / 2, to - wall / 2]) addMesh(sink, roundedBox([width, rim - floor + 0.02, wall], 0.012, 1), concrete, [0, (rim + floor) / 2, z])
  for (const s of [-1, 1]) addMesh(sink, roundedBox([wall, rim - floor + 0.02, depth], 0.012, 1), concrete, [s * (width - wall) * 0.5, (rim + floor) / 2, middle])
  const chrome = brush(0.28, 0.6)
  addFaucet(sink, chrome, brush(0.75))
  chrome(sink, turned([[0.036, 0], [0.034, 0.008], [0.02, 0.012], [0, 0.012]], 28), 0xaeb3b5, [0, 0.845, 0.036], [Math.PI / 2, 0, 0])

  // 流れたまま凍った水。流しに溜まり、縁を越えて、足元まで広がっている
  const ice = iceBrush()
  const { y, z } = SPOUT
  const column = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8
    const r = 0.0125 + 0.012 * t + 0.0035 * Math.sin(t * 23) + 0.055 * smooth(0.8, 1, t) ** 2
    return { center: [0.005 * Math.sin(t * 6), y + 0.004 - t * (y - floor - 0.08), z + 0.004 * Math.sin(t * 9)] as const, rx: r, rz: r }
  })
  ice(sink, loft(column, 0.4, 0, 24))
  for (const [i, [dx, dz, long]] of ([[-0.03, 0.012, 0.13], [0.026, 0.02, 0.19], [0.012, -0.03, 0.1], [-0.016, 0.036, 0.075]] as const).entries()) ice(sink, icicle(long, 0.008, i), [dx * 0.7, y + 0.03, z + dz * 0.7])
  const relief = createRelief(52)
  ice(sink, sheet(20, 16, [1, 1], 1, (u, v) => {
    const [x, d] = [(u - 0.5) * (width - wall * 1.6), to - wall * 0.8 - v * (depth - wall * 1.6)]
    return [x, floor + 0.075 + 0.05 * Math.exp(-((x / 0.09) ** 2 + ((d - z) / 0.09) ** 2)) + 0.006 * relief(x * 22, d * 22), d]
  }))
  // 縁から垂れた氷柱
  const random = createRandom(53)
  for (let x = -0.2; x <= 0.2; x += 0.032) ice(sink, icicle(0.06 + random() * 0.17, 0.008 + random() * 0.007, x * 40), [x, rim + 0.004, to + 0.004 + random() * 0.006])
  ice(sink, sheet(24, 18, [1, 1], 1, (u, v) => {
    const a = u * Math.PI * 2
    const r = v * (0.42 + 0.1 * Math.sin(a * 3) + 0.06 * Math.sin(a * 7 + 1))
    return [Math.cos(a) * r * 1.2, 0.004 + 0.014 * (1 - v) + 0.003 * relief(r * 20, a * 3), to + 0.12 - Math.sin(a) * r * 0.7]
  }))
  return sink
}

/** ANM-71: 蛇口の口から流しへ、縁を越えて足元まで伸びる黒い髪。座標は createFrozenSink と同じ。 */
export function createDrainHair(): LongHair {
  const random = createRandom(71)
  const spread = (size: number): number => (random() + random() - 1) * size
  const { y, z } = SPOUT
  const { width, from, to, floor, rim } = SINK
  const strands = Array.from({ length: 330 }, () => {
    const [a, r] = [random() * Math.PI * 2, 0.0115 * Math.sqrt(random())]
    const [ox, oz] = [Math.cos(a) * r, Math.sin(a) * r]
    const points = [new Vector3(ox, y + 0.02, z + oz), new Vector3(ox, y - 0.004, z + oz)]
    // 束になって落ち、うねりながら広がる
    const phase = a * 2
    for (const [drop, wide] of [[0.12, 2.2], [0.25, 3], [0.36, 3.6]] as const) points.push(new Vector3(ox * wide + 0.008 * Math.sin(drop * 26 + phase), y - drop, z + oz * wide + 0.006 * Math.cos(drop * 22 + phase)))
    // 流しの中でとぐろを巻く
    const heap = random() * 0.09
    for (let k = 0; k < 4; k++) points.push(new Vector3(spread(width * 0.36), floor + 0.09 + heap + random() * 0.03, (from + to) / 2 + spread(0.14)))
    // 手前の縁を越え、地面へ流れ出す
    const over = spread(width * 0.4)
    points.push(new Vector3(over, rim + 0.018 + random() * 0.014, to - 0.02))
    points.push(new Vector3(over + spread(0.03), rim - 0.09, to + 0.03 + random() * 0.02))
    points.push(new Vector3(over + spread(0.08), 0.06, to + 0.04 + random() * 0.05))
    const reach = 0.25 + random() * 0.75
    const drift = spread(0.5)
    for (const t of [0.33, 0.66, 1]) points.push(new Vector3(over * (1 + t) + drift * t + 0.05 * Math.sin(t * 9 + phase), 0.022 + random() * 0.014, to + 0.08 + reach * t))
    return points
  })
  return createLongHair(strands, 0.0019, 44)
}

/** 軒先に並ぶ氷柱。長さは X 方向、原点は軒の下端。 */
export function createIcicleRow(length: number, seed: number): Group {
  const row = new Group()
  const random = createRandom(seed)
  const ice = iceBrush()
  for (let x = -length / 2; x < length / 2; x += 0.05 + random() * 0.12) ice(row, icicle(0.05 + random() ** 2 * 0.4, 0.009 + random() * 0.013, x * 9), [x, 0, (random() - 0.5) * 0.02])
  return row
}

/** 家の裏側。勝手口と曇り硝子の窓・給湯器・むき出しの水道管が並ぶ。壁の面が Z=0、正面は +Z。 */
export function createHouseBack(library: SurfaceLibrary): Group {
  const house = new Group()
  const wall = library.material('plaster', 0xd6d2c6)
  const concrete = library.material('concrete', 0x9c9a94)
  const pale = library.material('paintedMetal', 0xc4c6c2)
  const frame = library.material('paintedMetal', 0x4a4d50, 0.5)
  const [left, right, height] = [-3.1, 5.2, 2.85]
  const width = right - left
  const middle = (left + right) / 2
  addMesh(house, worldBox(width, 5.8, 5, 1.1), wall, [middle, 0.36 + 2.9, -2.5])
  addMesh(house, worldBox(width + 0.02, 0.36, 5.02, 1.8), concrete, [middle, 0.18, -2.5])
  // 一階の庇と雨樋
  addMesh(house, worldBox(width + 0.4, 0.06, 0.75, 1.8), library.material('roofTile'), [middle, height + 0.17, 0.34], [0.24, 0, 0])
  addMesh(house, worldBox(width + 0.4, 0.03, 0.7), pale, [middle, height + 0.1, 0.34], [0.24, 0, 0]).castShadow = false
  for (let x = left + 0.2; x < right; x += 0.6) addMesh(house, worldBox(0.05, 0.07, 0.68), library.material('wood', 0x7a6248), [x, height + 0.06, 0.33], [0.24, 0, 0])
  addMesh(house, new CylinderGeometry(0.052, 0.052, width + 0.4, 14, 1, true, 0, Math.PI).rotateX(-Math.PI / 2).rotateZ(Math.PI / 2), new MeshStandardNodeMaterial({ color: 0x6a5a4c, roughness: 0.55, side: DoubleSide }), [middle, height + 0.04, 0.72])
  addMesh(house, new CylinderGeometry(0.033, 0.033, height, 14), frame, [left + 0.16, height / 2, 0.06])

  // 格子の付いた、曇り硝子の窓。中の灯が滲む
  const pane = createPicture(256, 160, 12, (ctx, w, h, random) => {
    const g = ctx.createRadialGradient(w * 0.62, h * 0.2, 6, w * 0.5, h * 0.4, w * 0.8)
    g.addColorStop(0, '#fff0c8')
    g.addColorStop(0.4, '#d8a45c')
    g.addColorStop(1, '#5e3c20')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    // 窓際に並べた瓶の影
    ctx.filter = 'blur(5px)'
    for (const [x, tall] of [[36, 54], [62, 72], [84, 46], [196, 66], [222, 40]] as const) {
      ctx.fillStyle = 'rgba(60, 34, 18, 0.5)'
      ctx.fillRect(x, h - tall, 17, tall)
    }
    ctx.filter = 'none'
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(255, 244, 220, ${random() * 0.09})`
      ctx.fillRect(random() * w, random() * h, 3, 3)
    }
  })
  const [wx, wy] = [-1.75, 1.72]
  addMesh(house, new PlaneGeometry(1.2, 0.75), glow(0xffffff, 0.8, pane), [wx, wy, 0.012]).castShadow = false
  for (const s of [-1, 0, 1]) addMesh(house, worldBox(0.045, 0.82, 0.07), pale, [wx + s * 0.6, wy, 0.03])
  for (const s of [-1, 1]) addMesh(house, worldBox(1.28, 0.045, 0.08), pale, [wx, wy + s * 0.39, 0.03])
  for (let x = -0.55; x <= 0.56; x += 0.11) addMesh(house, worldBox(0.014, 0.92, 0.014), pale, [wx + x, wy, 0.13])
  for (const s of [-1, 1]) addMesh(house, worldBox(1.24, 0.03, 0.02), pale, [wx, wy + s * 0.42, 0.13])

  // 勝手口
  const doorX = 2.7
  addMesh(house, roundedBox([0.82, 1.95, 0.05], 0.008, 1, true), library.material('paintedMetal', 0x7d6a55), [doorX, 1.36, 0.02])
  for (const s of [-1, 1]) addMesh(house, worldBox(0.06, 2.04, 0.09), pale, [doorX + s * 0.44, 1.38, 0.03])
  addMesh(house, worldBox(0.94, 0.06, 0.09), pale, [doorX, 2.4, 0.03])
  addMesh(house, new CylinderGeometry(0.024, 0.024, 0.05, 20), frame, [doorX - 0.32, 1.32, 0.06], [Math.PI / 2, 0, 0])
  addMesh(house, worldBox(1.1, 0.36, 0.6, 1), concrete, [doorX, 0.18, 0.3])

  // 給湯器と、そこから下りる管。右の2本は保温材を巻いてあり、左の1本だけがむき出し
  const [hx, hy] = [1.05, 1.62]
  addMesh(house, roundedBox([0.47, 0.62, 0.22], 0.014, 1), pale, [hx, hy, 0.13])
  addMesh(house, roundedBox([0.32, 0.11, 0.02], 0.004), frame, [hx, hy + 0.18, 0.245])
  for (let i = 0; i < 4; i++) addMesh(house, worldBox(0.3, 0.009, 0.012), pale, [hx, hy + 0.145 + i * 0.023, 0.255])
  const foam = brush(0.85)
  const metal = brush(0.32, 0.6)
  for (const [x, wrapped] of [[hx - 0.15, false], [hx - 0.02, true], [hx + 0.1, true]] as const) {
    const run: readonly Vec3[] = [[x, hy - 0.3, 0.12], [x, 0.9, 0.11], [x, 0.36, 0.1], [x, 0.02, 0.1]]
    if (wrapped) foam(house, pipe(run, 0.033, 40, 16), (_, y) => new Color(((y / 0.09) % 1 + 1) % 1 < 0.14 ? 0x8a8f90 : 0xcfcfc6))
    else metal(house, pipe(run, 0.0135, 30, 12), 0xb27a55)
  }
  // 壁を伝って水栓へ向かう、むき出しの水道管。留め金と継ぎ手が付く
  metal(house, pipe([[hx - 0.15, 0.62, 0.085], [0.5, 0.62, 0.085], [0.1, 0.62, 0.085], [-0.4, 0.62, 0.085]], 0.0145, 24, 12), 0x9aa0a2)
  for (const x of [-0.3, 0.12, 0.55]) metal(house, new TorusGeometry(0.018, 0.0045, 8, 24), 0x7f8587, [x, 0.62, 0.085], [0, Math.PI / 2, 0])
  metal(house, new CylinderGeometry(0.022, 0.022, 0.05, 6), 0xaab0b2, [0.32, 0.62, 0.085], [0, 0, Math.PI / 2])
  // 管に付いた霜
  const frost = brush(0.9)
  const random = createRandom(57)
  for (let i = 0; i < 46; i++) frost(house, new CircleGeometry(0.004 + random() * 0.006, 6), 0xf2f7fb, [-0.38 + random() * 1.2, 0.6375 + random() * 0.0015, 0.076 + random() * 0.018], [-Math.PI / 2 + (random() - 0.5) * 0.7, 0, 0])
  addRod(house, [left + 0.5, 0.36, 0.05], [left + 0.5, height, 0.05], 0.018, frame)
  return house
}

/** 保温材の筒。切れ目から中の白い断面が見える。長さは X 方向、原点は中央。 */
export function createFoamTube(length: number): Group {
  const tube = new Group()
  const matte = brush(0.88)
  const skin = turned([[0.02, -length / 2], [0.036, -length / 2], [0.0365, -length / 2 + 0.004], [0.0365, length / 2 - 0.004], [0.036, length / 2], [0.02, length / 2]], 32).rotateZ(Math.PI / 2)
  matte(tube, skin, (x) => new Color(Math.abs(x) > length / 2 - 0.002 ? 0xe6e6de : 0x7d8488))
  matte(tube, new CylinderGeometry(0.0205, 0.0205, length - 0.002, 20, 1, true).rotateZ(Math.PI / 2), 0x3a3e40)
  matte(tube, roundedBox([length - 0.01, 0.003, 0.004], 0.001), 0x2c3032, [0, 0.0362, 0.004])
  return tube
}

/** 倒した持ち手の付いた、氷の張ったバケツ。原点は底。 */
export function createIcyPail(): Group {
  const pail = new Group()
  addMesh(pail, turned([[0, 0.004], [0.108, 0.004], [0.118, 0.014], [0.138, 0.13], [0.142, 0.135], [0.156, 0.25], [0.164, 0.254], [0.164, 0.262], [0.154, 0.264]], 40), new MeshStandardNodeMaterial({ color: 0xa8433a, roughness: 0.5, side: DoubleSide }))
  iceBrush()(pail, new CircleGeometry(0.15, 32), [0, 0.225, 0], [-Math.PI / 2, 0, 0])
  brush(0.3, 0.6)(pail, new TorusGeometry(0.162, 0.0033, 7, 36, Math.PI), 0xb4b9bb, [0, 0.245, 0.004], [Math.PI / 2 + 0.12, 0, 0])
  return pail
}
