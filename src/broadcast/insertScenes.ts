import {
  AdditiveBlending,
  AmbientLight,
  type BufferGeometry,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  ExtrudeGeometry,
  FogExp2,
  Group,
  HemisphereLight,
  type Material,
  type Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  PointLight,
  Scene,
  Shape,
  SphereGeometry,
  type SpotLight,
  type Texture,
  TorusGeometry,
  Vector3,
} from 'three/webgpu'
import { createChildPicture } from './models/childRoom.ts'
import { finishMaterials } from './finish.ts'
import { REALISM } from './broadcastConfig.ts'
import { addMesh, createSpot, type Cut, FieldCamera, freezeShadows, glow, loft, markDynamic, mergeStatic, type Ring, smooth, type SurfaceLibrary, type Vec3, worldBox } from './kit.ts'
import { createHotAirBalloon } from './models/balloons.ts'
import { createOldTownPhoto } from './models/ceremony.ts'
import { createGear } from './models/clockShop.ts'
import { DOMINO } from './models/dominoes.ts'
import { createBouquet } from './models/driverCab.ts'
import { createDriverCap } from './models/driverCap.ts'
import { createCabbageGeometry, createLeafMaterial } from './models/farm.ts'
import { createPlatform, createRiverWater } from './models/infrastructure.ts'
import { createStrawHat } from './models/jizo.ts'
import { createMegaphone } from './models/siegeHouse.ts'
import { createBread, createPlushBears, createRamenBowls, createSalmonTray } from './models/goods.ts'
import { cardFace, cardMaterial, POSTCARD } from './models/postOffice.ts'
import { createCrab } from './models/yearMarket.ts'
import { createKeyBlank } from './models/keyShop.ts'
import { createStove } from './models/livingRoom.ts'
import { createCatBowls } from './models/lostCat.ts'
import { createBareTree, createCapybaras, createGrassTufts, growFur } from './models/park.ts'
import { createSkewerGrill, createSmoke } from './models/grillBar.ts'
import { addFaucet } from './models/plumbing.ts'
import { createSignalPost } from './models/railMemorial.ts'
import { createDisplayCar } from './models/modelRailway.ts'
import { createBerryGeometry, createBerryPack } from './models/strawberries.ts'
import { createPavementCore } from './models/roadwork.ts'
import { type Brush, brush, createBookbinder, createClear, createDuck, createPlatformBench, tinted } from './models/props.ts'
import { addRod, createTrafficCone } from './models/street.ts'
import { createUmbrellaMaker } from './models/umbrellaShop.ts'
import { createDetergent, createLaundryBasket, createWashingMachine } from './models/washer.ts'
import type { InsertId } from './newsFeed.ts'
import { createRelief, pipe, roundedBox, sheet, shell, turned } from '../scene/shapes.ts'
import { createPicture, createRandom, createSurface, type Ctx } from './textures.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 照明は全セットで1組を使い回し、映すたびに置き直す（影と描画準備の負荷を増やさないため）。 */
interface Lighting {
  /** 主光源 */
  key: { at: Vec3; to: Vec3; intensity: number; tint?: number; angle?: number }
  /** 補助光。ストーブの火や看板の明かりにも使う */
  fill: { at: Vec3; intensity: number; tint?: number }
  /** 空や天井からの柔らかい光 */
  sky: number
  backdrop: number
  fog?: number
}

interface InsertSet {
  /** 画面の左上に出す場所・題材 */
  place: string
  object: Group
  /** 引きと寄り。同じ枠で2度挟むときは、画角を替える */
  views: readonly [FieldCamera, FieldCamera]
  lighting: Lighting
  update?(time: number): void
}

/** 原稿の題材を見せる差し込み映像。中継現場は映らない。 */
export interface InsertFootage {
  scene: Scene
  readonly view: FieldCamera
  exposure: number
  saturation: number
  place(id: InsertId): string
  /** もう作ってあるか */
  has(id: InsertId): boolean
  /** order は枠の中で何回目の差し込みか。まだ作っていないセットは、その場で作る（準備を済ませておけば、止まらない） */
  update(id: InsertId, order: number, time: number, cut: Cut): void
}

const plain = (color: number, roughness = 0.6, metalness = 0): MeshStandardNodeMaterial =>
  new MeshStandardNodeMaterial({ color, roughness, metalness })

/** 模様の繰り返しの数を変える。 */
function tileUv(geometry: BufferGeometry, columns: number, rows: number): BufferGeometry {
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * columns, uv.getY(i) * rows)
  return geometry
}

/** 1枚の絵を columns × rows のマスに分け、そのうちの1マスを貼る。row は上から数える。 */
function useCell(geometry: BufferGeometry, column: number, row: number, columns: number, rows: number): BufferGeometry {
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (column + uv.getX(i)) / columns, 1 - (row + 1 - uv.getY(i)) / rows)
  return geometry
}

/** 円柱に巻いた絵。絵の中央が正面（+Z）に来る。 */
function addWrap(parent: Group, radius: number, height: number, material: Material, [x, y, z]: Vec3, turn = 0): Mesh {
  return addMesh(parent, new CylinderGeometry(radius, radius, height, 40, 1, true), material, [x, y, z], [0, Math.PI + turn, 0])
}

const center = (ctx: Ctx, size: number, weight = 900): void => {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `${weight} ${size}px ${JP_FONT}`
}

/** 文字だけの札や看板の絵。 */
function lettering(width: number, height: number, background: string, ink: string, lines: readonly string[]): Texture {
  return createPicture(width, height, 1, (ctx, w, h) => {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = ink
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const row = h / lines.length
    ctx.font = `900 ${row * 0.62}px ${JP_FONT}`
    lines.forEach((line, i) => ctx.fillText(line, w / 2, row * (i + 0.54), w * 0.9))
  })
}

const printed = (map: Texture): MeshStandardNodeMaterial => new MeshStandardNodeMaterial({ map, roughness: 0.7, side: DoubleSide })

/** 文字や絵の光る画面。照明を映すと白く霞むため、つやを付けない。 */
function screen(map: Texture, level: number): MeshStandardNodeMaterial {
  const material = glow(0xffffff, level, map)
  material.roughness = 0.95
  return material
}

/** 頭に溝のあるねじ。正面（+Z）を向く。 */
function addScrew(parent: Group, metal: Brush, [x, y, z]: Vec3, r: number, turn = 0.6): void {
  metal(parent, new CylinderGeometry(r * 0.86, r, r * 0.5, 16), 0x9a9ea0, [x, y, z + r * 0.25], [Math.PI / 2, 0, 0])
  for (const a of [0, Math.PI / 2]) metal(parent, worldBox(r * 1.3, r * 0.26, r * 0.1), 0x17191a, [x, y, z + r * 0.51], [0, 0, a + turn])
}

/** 丸く刈った低木の葉の塊。 */
function trimmedBush(relief: (x: number, y: number) => number, r: number, x: number, z: number): BufferGeometry {
  const ball = new SphereGeometry(1, 22, 14)
  const position = ball.getAttribute('position')
  for (let k = 0; k < position.count; k++) {
    const [px, py, pz] = [position.getX(k), position.getY(k), position.getZ(k)]
    const swell = r * (1 + 0.13 * relief(px * 4 + x, py * 4 + pz * 3) + 0.08 * relief(px * 11 + z, py * 11 - pz * 9))
    position.setXYZ(k, px * swell, Math.max(py * swell * 0.78, -0.35), pz * swell)
  }
  ball.computeVertexNormals()
  return tileUv(ball, 3, 2)
}

function addCard(parent: Group, at: Vec3, [w, h]: readonly [number, number], lines: readonly string[], background = '#fffdf2', ink = '#c01818'): void {
  addMesh(parent, new PlaneGeometry(w, h), printed(lettering(512, Math.round((512 * h) / w), background, ink, lines)), at, [-0.18, 0, 0])
}

/** 商品や道具を並べる台と、その奥の壁。台の上面が y=0。 */
function createTable(library: SurfaceLibrary, top: Material, wall: number): Group {
  const set = new Group()
  addMesh(set, worldBox(5, 0.08, 1.9, 1.2), top, [0, -0.04, 0])
  addMesh(set, worldBox(9, 5, 0.1, 2.4), library.material('interior', wall), [0, 0.6, -1.3])
  return set
}

/** span は台に並べた物の広がり（m）、center は引きの画の中心。 */
const tableViews = (span: number, close: Vec3, center = 0): readonly [FieldCamera, FieldCamera] => [
  new FieldCamera(30, [center + 0.35 * span, 0.75 * span, 2.5 * span], [center, 0.24 * span, 0], 0.25),
  new FieldCamera(24, [close[0] + 0.5 * span, close[1] + 0.35 * span, close[2] + 1.35 * span], close, 0.15, 0.1),
]

const tableLight = (intensity = 14, tint = 0xfff0dc): Lighting => ({
  key: { at: [-1.5, 2.4, 1.9], to: [0, 0.1, 0], intensity, tint, angle: 0.6 },
  fill: { at: [1.8, 1.2, 1.6], intensity: 1.6, tint: 0xdfe8ff },
  sky: 1.1,
  backdrop: 0x15130f,
})

/** 鏡餅・しめ飾り・数の子が並ぶ店先。 */
function createGoods(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('cloth', 0xa8262a), 0xb99a72)
  const wood = library.material('wood', 0xffe2b8)
  const matte = brush(0.7)
  const gloss = brush(0.38)
  const lumps = createRelief(12)
  for (const [x, z, s] of [[-0.62, -0.1, 1], [-0.2, -0.28, 1.25], [0.2, -0.1, 0.9]] as const) {
    // 縁のある折敷を、穴の開いた胴に載せた三方
    addMesh(object, roundedBox([0.27 * s, 0.12 * s, 0.27 * s], 0.006, 0.4), wood, [x, 0.06 * s, z])
    addMesh(object, roundedBox([0.36 * s, 0.014, 0.36 * s], 0.004, 0.4), wood, [x, 0.127 * s, z])
    for (const k of [-1, 1]) {
      addMesh(object, worldBox(0.36 * s, 0.03, 0.008, 0.4), wood, [x, 0.127 * s + 0.015, z + k * 0.18 * s])
      addMesh(object, worldBox(0.008, 0.03, 0.36 * s, 0.4), wood, [x + k * 0.18 * s, 0.127 * s + 0.015, z])
    }
    matte(object, new CircleGeometry(0.036 * s, 24), 0x20140c, [x, 0.062 * s, z + 0.1355 * s])
    // 赤く縁取った紙と、裏白の葉
    for (const [size, tone, lift] of [[0.31, 0xc02a26, 0], [0.285, 0xf6f3ea, 0.002]] as const) {
      matte(object, sheet(8, 8, [1, 1], 1, (u, v) => {
        const [px, pz] = [(u - 0.5) * size * s, (0.5 - v) * size * s]
        const out = Math.max(0, Math.abs(pz) - 0.13 * s)
        return [x + px, 0.142 * s + lift - out * 0.9, z + pz]
      }), tone)
    }
    for (const k of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const along = i / 8
        for (const side of [-1, 1]) matte(object, new SphereGeometry(1, 6, 4).scale(0.03 * s * (1.1 - along * 0.8), 0.0022, 0.0075 * s), 0x3f7a3a, [x + k * (0.07 + along * 0.13) * s, 0.15 * s - along * 0.02 * s, z + 0.08 * s + side * 0.017 * s], [0, k * side * -0.95, 0])
      }
    }
    // 餅は、つき立ての柔らかさで少し歪む
    for (const [r, y] of [[0.135, 0.2], [0.1, 0.292]] as const) {
      const mochi = turned([[0, -0.4], [0.75, -0.4], [0.96, -0.24], [1, -0.02], [0.93, 0.22], [0.72, 0.38], [0.4, 0.45], [0, 0.47]].map(([a, b]) => [a * r * s, b * r * s] as const), 40)
      const position = mochi.getAttribute('position')
      for (let i = 0; i < position.count; i++) position.setY(i, position.getY(i) + 0.005 * s * lumps(position.getX(i) * 5 + 9, position.getZ(i) * 5 + y * 50))
      mochi.computeVertexNormals()
      gloss(object, mochi, 0xf3efe4, [x, y * s, z])
    }
    gloss(object, turned([[0, -0.036], [0.026, -0.034], [0.045, -0.014], [0.047, 0.006], [0.036, 0.028], [0.014, 0.036], [0, 0.032]].map(([a, b]) => [a * s, b * s] as const), 24), (px, _, pz) => new Color(0xef8a1c).multiplyScalar(0.92 + 0.12 * lumps(px * 260, pz * 260)), [x, 0.375 * s, z])
    matte(object, new CylinderGeometry(0.003 * s, 0.004 * s, 0.02 * s, 6), 0x4a5a2a, [x, 0.415 * s, z])
    for (const k of [-1, 1]) matte(object, new SphereGeometry(0.034 * s, 12, 6).scale(1, 0.07, 0.45), 0x2f6b2f, [x + k * 0.028 * s, 0.415 * s, z], [0, 0.5, k * 0.32])
  }
  // 数の子の皿。細かい卵の粒が並ぶ、先の細い房
  const random = createRandom(12)
  gloss(object, roundedBox([0.52, 0.02, 0.32], 0.009), 0xe9ece9, [0.7, 0.012, 0.05])
  for (const s of [-1, 1]) {
    gloss(object, roundedBox([0.52, 0.026, 0.014], 0.006), 0x3e5f86, [0.7, 0.024, 0.05 + s * 0.153])
    gloss(object, roundedBox([0.014, 0.026, 0.32], 0.006), 0x3e5f86, [0.7 + s * 0.253, 0.024, 0.05])
  }
  for (let i = 0; i < 17; i++) {
    const [long, bend] = [0.072 + random() * 0.014, (random() - 0.5) * 0.03]
    const slab = (t: number, r: number): Ring => ({ center: [bend * (1 - t * t), 0, t * long], rx: r * 0.018, rz: r * 0.011 })
    const roe = loft([slab(-1, 0.1), slab(-0.75, 0.72), slab(-0.3, 1), slab(0.2, 0.96), slab(0.7, 0.62), slab(1, 0.08)], 0.4, 0, 14)
    const shade = 0.9 + random() * 0.18
    gloss(object, roe, (px, py, pz) => new Color(0xe6ab2c).multiplyScalar(shade * (0.88 + 0.2 * lumps(px * 700 + i, pz * 420 + py * 500))), [0.5 + (i % 6) * 0.08 + (random() - 0.5) * 0.02, i < 12 ? 0.034 : 0.052, i < 12 ? -0.02 + Math.floor(i / 6) * 0.135 : 0.045 + random() * 0.03], [0, (random() - 0.5) * 0.7, (random() - 0.5) * 0.3])
  }
  // 壁のしめ飾り。2本の藁束を綯った輪に、房と紙垂を下げる
  for (const x of [-0.75, -0.15, 0.45]) {
    for (const strand of [0, Math.PI]) {
      const points = Array.from({ length: 48 }, (_, i): Vec3 => {
        const a = (i / 48) * Math.PI * 2
        const twist = a * 9 + strand
        const r = 0.14 + Math.cos(twist) * 0.017
        return [Math.sin(a) * r, Math.cos(a) * r, Math.sin(twist) * 0.017]
      })
      matte(object, pipe(points, 0.021, 144, 7, true), (px, py) => new Color(0xd2b264).multiplyScalar(0.82 + 0.3 * Math.abs(lumps(px * 170, py * 170))), [x, 0.66, -1.19])
    }
    for (let i = 0; i < 15; i++) {
      const spread = (i - 7) / 7
      matte(object, new CylinderGeometry(0.0035, 0.002, 0.2, 5), i % 2 ? 0xc9a656 : 0xb8954a, [x + spread * 0.045, 0.45 - Math.abs(spread) * 0.012, -1.17 - (i % 3) * 0.006], [0, 0, spread * 0.32])
    }
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) matte(object, worldBox(0.042, 0.062, 0.003), 0xf6f5ee, [x + s * (0.075 + (k % 2) * 0.016), 0.5 - k * 0.052, -1.15 + k * 0.004], [0, 0, s * (k % 2 ? -0.42 : 0.42)])
    gloss(object, new SphereGeometry(0.038, 20, 14), 0xef8a1c, [x, 0.54, -1.14])
    for (const s of [-1, 1]) matte(object, new SphereGeometry(0.036, 10, 6).scale(1, 0.45, 0.07), 0x2f6b2f, [x + s * 0.03, 0.575, -1.13], [0, 0, s * 0.5])
  }
  addCard(object, [-0.42, 0.07, 0.24], [0.26, 0.13], ['鏡餅', '780円'])
  addCard(object, [0.5, 0.05, 0.3], [0.18, 0.09], ['数の子', '1,980円'])
  return { place: '商店街の店先', object, views: tableViews(1, [0.62, 0.07, 0.02], 0.16), lighting: tableLight(15, 0xffe2b8) }
}

/** 福袋と、奥に掛かった冬物のコート。 */
function createSale(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xc9a884), 0xd6d2ca)
  const front = printed(createPicture(384, 512, 3, (ctx, w, h) => {
    ctx.fillStyle = '#c5161d'
    ctx.fillRect(0, 0, w, h)
    // 麻の葉の地紋
    ctx.strokeStyle = 'rgba(240, 190, 120, 0.2)'
    ctx.lineWidth = 2
    for (let y = 0; y < h + 60; y += 52) {
      for (let x = (y / 52) % 2 ? -30 : 0; x < w + 60; x += 60) {
        for (let k = 0; k < 6; k++) {
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x + Math.cos((k * Math.PI) / 3) * 30, y + Math.sin((k * Math.PI) / 3) * 30)
          ctx.stroke()
        }
      }
    }
    ctx.strokeStyle = '#e0b850'
    ctx.lineWidth = 9
    ctx.strokeRect(22, 22, w - 44, h - 44)
    ctx.lineWidth = 3
    ctx.strokeRect(36, 36, w - 72, h - 72)
    ctx.fillStyle = '#fff4d8'
    center(ctx, 170)
    ctx.fillText('福', w / 2, h * 0.32)
    ctx.fillText('袋', w / 2, h * 0.68)
  }))
  const matte = brush(0.7)
  for (const [x, z, turn] of [[-0.7, 0, 0.12], [-0.25, 0.08, -0.08], [0.2, -0.02, 0.05], [0.65, 0.1, -0.15], [-0.48, -0.42, 0], [0, -0.45, 0.1], [0.46, -0.42, -0.06]] as const) {
    const sack = new Group()
    const [w, h, d] = [0.34, 0.44, 0.15]
    // 紙の袋。上へ行くほど口がすぼみ、中の荷で胴が張る
    const depth = (v: number): number => (d / 2) * (1 - 0.5 * v ** 2.2)
    for (const s of [1, -1]) {
      addMesh(sack, sheet(8, 10, [1, 1], 1, (u, v) => [s * (u - 0.5) * w, v * h, s * (depth(v) + 0.009 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v))]), front)
      matte(sack, sheet(4, 6, [1, 1], 1, (u, v) => [s * (w / 2 - 0.036 * v ** 1.3 * (1 - Math.abs(u * 2 - 1))), v * h, s * (0.5 - u) * 2 * depth(v)]), (_, y, pz) => new Color(0xa81218).multiplyScalar(Math.abs(pz) < 0.012 ? 0.72 : 1 - y * 0.25))
      matte(sack, pipe([[-0.07, h - 0.02, s * 0.04], [-0.066, h + 0.055, s * 0.045], [0, h + 0.09, s * 0.05], [0.066, h + 0.055, s * 0.045], [0.07, h - 0.02, s * 0.04]], 0.0055, 20, 7), 0xeadcb6)
      for (const k of [-1, 1]) matte(sack, new TorusGeometry(0.009, 0.003, 6, 14), 0xd8b050, [k * 0.07, h - 0.022, s * 0.043])
    }
    // 口から覗く薄紙
    matte(sack, sheet(12, 3, [1, 1], 1, (u, v) => [(u - 0.5) * w * 0.86, h - 0.03 + v * (0.04 + 0.022 * Math.sin(u * 23 + x * 9)), 0.018 * Math.sin(u * 17 + x * 5)]), 0xf4ead0)
    matte(sack, worldBox(w * 0.96, 0.004, 0.07), 0x5c0c10, [0, h - 0.035, 0])
    sack.position.set(x, 0, z)
    sack.rotation.y = turn
    object.add(sack)
  }
  addMesh(object, new CylinderGeometry(0.018, 0.018, 4, 14), library.material('paintedMetal', 0xb0b4b8, 0.8), [0, 1.42, -0.9], [0, 0, Math.PI / 2])
  for (const [i, coat] of [0x2c3547, 0x7a5a3a, 0x3a3a3e, 0x6b2030, 0x8a8478, 0x2c3547].entries()) {
    const wool = library.material('cloth', coat)
    const x = -1.1 + i * 0.4
    const slab = (y: number, rx: number, rz: number, dx = 0): Ring => ({ center: [x + dx, y, -0.9], rx, rz })
    addMesh(object, loft([slab(1.36, 0.05, 0.05), slab(1.31, 0.13, 0.06), slab(1.22, 0.165, 0.08), slab(0.95, 0.155, 0.08), slab(0.6, 0.18, 0.085), slab(0.4, 0.19, 0.09)], 0.4, 0.006, 24), wool)
    for (const s of [-1, 1]) addMesh(object, loft([slab(1.27, 0.05, 0.055, s * 0.15), slab(1.02, 0.045, 0.05, s * 0.19), slab(0.76, 0.04, 0.045, s * 0.2)], 0.4, 0.005, 16), wool)
    for (let k = 0; k < 4; k++) matte(object, new CylinderGeometry(0.012, 0.012, 0.006, 12), 0x1a1512, [x + 0.02, 1.12 - k * 0.14, -0.812], [Math.PI / 2, 0, 0])
    matte(object, pipe([[x, 1.36, -0.9], [x, 1.42, -0.9], [x + 0.02, 1.445, -0.9], [x + 0.03, 1.42, -0.9]], 0.003, 10, 5), 0xb8bcbe)
  }
  addCard(object, [-0.05, 0.08, 0.42], [0.42, 0.13], ['数量限定'], '#ffe14a')
  return { place: '年末セールの売り場', object, views: tableViews(1.05, [0.2, 0.24, 0.05]), lighting: tableLight(17, 0xffffff) }
}

/** 夜の建物の窓。上の段は灯る部屋、下の段は消えた部屋で、4つずつ並ぶ。 */
function createWindows(): Material {
  const picture = createPicture(1024, 512, 61, (ctx, w, h, random) => {
    const [cw, ch] = [w / 4, h / 2]
    for (let i = 0; i < 8; i++) {
      const [x, y, lit] = [(i % 4) * cw, Math.floor(i / 4) * ch, i < 4]
      ctx.save()
      ctx.beginPath()
      ctx.rect(x, y, cw, ch)
      ctx.clip()
      const wall = ctx.createLinearGradient(0, y, 0, y + ch)
      const warm = i % 2 === 0
      wall.addColorStop(0, lit ? (warm ? '#c8a468' : '#a9b6bc') : '#141c28')
      wall.addColorStop(1, lit ? (warm ? '#5e4524' : '#4a555b') : '#05070a')
      ctx.fillStyle = wall
      ctx.fillRect(x, y, cw, ch)
      if (lit) {
        // 天井の灯・棚・机の上のモニター
        ctx.fillStyle = warm ? '#f2dcae' : '#dfe9ee'
        for (const at of [0.08, 0.4, 0.72]) ctx.fillRect(x + cw * at, y + 16, cw * 0.2, 9)
        ctx.fillStyle = 'rgba(30, 24, 20, 0.55)'
        const shelf = x + cw * (0.05 + random() * 0.5)
        ctx.fillRect(shelf, y + ch * 0.34, cw * 0.32, ch * 0.5)
        ctx.fillStyle = warm ? 'rgba(210, 170, 110, 0.4)' : 'rgba(180, 196, 200, 0.4)'
        for (let k = 0; k < 4; k++) for (let b = 0; b < 7; b++) if (random() < 0.75) ctx.fillRect(shelf + 6 + b * 10, y + ch * (0.37 + k * 0.115), 7, ch * 0.075)
        ctx.fillStyle = '#17140f'
        ctx.fillRect(x, y + ch * 0.84, cw, ch * 0.16)
        for (const at of [0.12, 0.5, 0.78]) ctx.fillRect(x + cw * at, y + ch * 0.68, cw * 0.14, ch * 0.13)
      } else {
        ctx.fillStyle = 'rgba(120, 140, 170, 0.08)'
        ctx.beginPath()
        ctx.moveTo(x + cw * 0.1, y + ch)
        ctx.lineTo(x + cw * 0.55, y)
        ctx.lineTo(x + cw * 0.8, y)
        ctx.lineTo(x + cw * 0.35, y + ch)
        ctx.fill()
      }
      // 下ろしたブラインド
      const drop = [0.22, 0, 0.5, 0.1, 0.3, 0.85, 0, 0.5][i]
      for (let line = 0; line < ch * drop; line += 9) {
        ctx.fillStyle = lit ? 'rgba(222, 208, 176, 0.75)' : 'rgba(44, 50, 58, 0.85)'
        ctx.fillRect(x, y + line, cw, 7)
      }
      ctx.restore()
    }
  })
  const windows = glow(0xffffff, 0.55, picture)
  // つやがあると、取材の照明を映して階ごと白く飛ぶ
  windows.roughness = 0.95
  return windows
}

const pane = (w: number, h: number, lit: boolean, pick: number): BufferGeometry => useCell(new PlaneGeometry(w, h), Math.floor(pick * 4) % 4, lit ? 0 : 1, 4, 2)

/** 灯りの点いた玄関の広間。 */
function createLobby(): Material {
  return glow(0xffffff, 0.6, createPicture(768, 288, 62, (ctx, w, h) => {
    const wall = ctx.createLinearGradient(0, 0, 0, h)
    wall.addColorStop(0, '#d8b884')
    wall.addColorStop(0.7, '#8c6a40')
    wall.addColorStop(0.71, '#54452f')
    wall.addColorStop(1, '#8a7452')
    ctx.fillStyle = wall
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#fff0cc'
    for (let i = 0; i < 9; i++) ctx.fillRect(30 + i * 84, 14, 40, 7)
    // 奥の通路・受付の台・案内板・鉢植え
    ctx.fillStyle = '#4a3a26'
    ctx.fillRect(92, 74, 92, 128)
    ctx.fillStyle = '#e2c890'
    ctx.fillRect(104, 82, 68, 8)
    ctx.fillStyle = '#5a4026'
    ctx.fillRect(292, 146, 200, 62)
    ctx.fillStyle = '#b08c58'
    ctx.fillRect(284, 138, 216, 10)
    ctx.fillStyle = '#e8e4d4'
    ctx.fillRect(560, 72, 96, 84)
    ctx.fillStyle = '#8a8878'
    for (let i = 0; i < 6; i++) ctx.fillRect(570, 82 + i * 12, 74 - (i % 3) * 16, 5)
    ctx.fillStyle = '#26331c'
    for (const x of [232, 706]) {
      for (let k = -4; k <= 4; k++) {
        ctx.beginPath()
        ctx.ellipse(x + k * 7, 148 - (16 - k * k) * 2, 6, 34, k * 0.2, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillRect(x - 14, 178, 28, 30)
    }
  }))
}

/** 建物ごとの外観。tile: 柱形の並ぶタイル張り / fins: 縦の羽根板が並ぶ / glass: ガラス張りと放送用のアンテナ */
type BuildingStyle = 'tile' | 'fins' | 'glass'

/** 建物の外観を、広場から引きで見る。 */
function createBuilding(library: SurfaceLibrary, name: string, place: string, seed: number, style: BuildingStyle, floors: number): InsertSet {
  const object = new Group()
  const random = createRandom(seed)
  const [width, storey] = [24, 3.3]
  const height = floors * storey + 1.4
  const wall = { tile: library.material('plaster', 0xb29c80), fins: library.material('concrete', 0xb4b8b6), glass: library.material('paintedMetal', 0x5a646c, 0.3) }[style]
  const trim = { tile: library.material('concrete', 0x8c8476), fins: library.material('concrete', 0xd6dad8), glass: library.material('concrete', 0x8a949a) }[style]
  const metal = library.material('paintedMetal', 0x5c6468, 0.6)
  const stone = library.material('concrete', 0x9a968c)
  addMesh(object, worldBox(160, 0.2, 90, 2.4), library.material('paving', 0x8d8b86), [0, -0.1, 0])
  addMesh(object, worldBox(width, height, 10, 3), wall, [0, height / 2, -5])
  addMesh(object, worldBox(width + 0.6, 0.35, 10.6, 3), trim, [0, height, -5])
  addMesh(object, worldBox(width + 0.3, 0.6, 0.3, 2.4), stone, [0, 0.3, 0.1])
  const windows = createWindows()
  for (let floor = 0; floor < floors; floor++) {
    const y = 2 + floor * storey
    for (let i = 0; i < 10; i++) {
      const x = -width / 2 + 1.6 + i * 2.31
      const [lit, pick] = [random() < (style === 'glass' ? 0.42 : 0.3), random()]
      if (floor === 0 && i > 2 && i < 7) continue
      if (style === 'glass') {
        // 床から天井までのガラスと、細い方立
        addMesh(object, pane(2.2, 2.7, lit, pick), windows, [x, y + 0.1, 0.03])
        for (const s of [-1, 0]) addMesh(object, worldBox(0.07, 2.8, 0.14), trim, [x + s * 1.12, y + 0.1, 0.07])
        addMesh(object, worldBox(2.3, 0.05, 0.1), trim, [x, y - 0.55, 0.06])
        continue
      }
      addMesh(object, pane(1.85, 1.6, lit, pick), windows, [x, y, 0.02])
      // 奥まった窓に見せる枠・2枚の引き違い・窓台
      for (const s of [-1, 1]) {
        addMesh(object, worldBox(0.08, 1.7, 0.16), metal, [x + s * 0.93, y, 0.07])
        addMesh(object, worldBox(1.94, 0.08, 0.16), metal, [x, y + s * 0.82, 0.07])
      }
      addMesh(object, worldBox(0.07, 1.6, 0.07), metal, [x + 0.02, y, 0.05])
      addMesh(object, worldBox(2.1, 0.09, 0.28), trim, [x, y - 0.89, 0.12])
      if (style === 'fins') for (const s of [-0.62, 0.62, 1.155]) addMesh(object, worldBox(0.06, 2.4, 0.5), trim, [x + s, y + 0.1, 0.27])
    }
    if (style === 'tile') for (let i = 0; i <= 10; i++) if (floor > 0 || i < 4 || i > 6) addMesh(object, worldBox(0.38, storey, 0.34, 3), wall, [-width / 2 + 0.445 + i * 2.31, y + 0.2, 0.17])
    addMesh(object, worldBox(width + 0.1, style === 'fins' ? 0.4 : 0.2, style === 'fins' ? 0.7 : 0.4, 3), trim, [0, 3.45 + floor * storey, 0.2])
  }
  // 玄関。自動ドアの枠と、柱で支える庇、段と手すり
  addMesh(object, new PlaneGeometry(7.4, 2.6), createLobby(), [0, 1.35, 0.03])
  for (let i = -3; i <= 3; i++) addMesh(object, worldBox(Math.abs(i) === 1 ? 0.14 : 0.07, 2.7, 0.14), metal, [i * 1.23, 1.35, 0.1])
  for (const y of [0.06, 2.1, 2.66]) addMesh(object, worldBox(7.5, 0.09, 0.14), metal, [0, y, 0.1])
  addMesh(object, worldBox(9, 0.24, 3.2, 3), trim, [0, 3.02, 1.6])
  addMesh(object, worldBox(9.2, 0.1, 3.4, 3), metal, [0, 3.19, 1.6])
  for (const x of [-4.1, 4.1]) {
    addMesh(object, style === 'tile' ? worldBox(0.45, 2.9, 0.45, 2) : new CylinderGeometry(0.2, 0.2, 2.9, 24), trim, [x, 1.45, 2.8])
    addMesh(object, roundedBox([0.66, 0.25, 0.66], 0.03), stone, [x, 0.12, 2.8])
  }
  for (const [k, z] of [3.5, 3.9].entries()) addMesh(object, worldBox(8.4 + k * 0.8, 0.12 - k * 0.06, 0.45, 2), stone, [0, 0.06 - k * 0.03, z])
  const lamp = glow(0xffe0ae, 1.1)
  for (const x of [-2.6, 0, 2.6]) addMesh(object, new CylinderGeometry(0.16, 0.16, 0.03, 20), lamp, [x, 2.89, 2.1]).castShadow = false
  const board = lettering(1024, 200, '#20262c', '#f4f2ea', [name])
  addMesh(object, new PlaneGeometry(6.6, 1.29), glow(0xffffff, 0.6, board), [0, 3.95, 3.22])
  addMesh(object, roundedBox([6.8, 1.5, 0.2], 0.04), metal, [0, 3.95, 3.1])
  // 植え込み。丸く刈った低木を並べる
  const hedge = library.material('plant', 0x3f6636)
  const relief = createRelief(seed)
  const bush = (x: number, z: number, r: number): void => {
    addMesh(object, trimmedBush(relief, r, x, z), hedge, [x, 0.72, z])
  }
  for (const side of [-1, 1]) {
    addMesh(object, roundedBox([6.4, 0.45, 1.5], 0.05, 2), stone, [side * 8.4, 0.22, 3.4])
    if (style !== 'glass' || side > 0) for (let i = 0; i < 6; i++) bush(side * 8.4 - 2.5 + i, 3.4, 0.6 + random() * 0.06)
    const tree = createBareTree(library, seed + side, 8)
    tree.position.set(side * 13.5, 0, 5)
    object.add(tree)
  }
  if (style === 'glass') {
    // 前庭の衛星用アンテナ
    const white = library.material('paintedMetal', 0xd8dcda, 0.2)
    const dish = new Group()
    addMesh(dish, turned([[0, -0.36], [0.7, -0.27], [1.3, -0.02], [1.6, 0.2], [1.64, 0.22], [1.62, 0.16], [1.32, -0.08], [0.7, -0.33], [0, -0.42]], 40), white)
    for (const a of [0.5, 2.6, 4.7]) addRod(dish, [Math.cos(a) * 1.45, 0.1, Math.sin(a) * 1.45], [0, 1.05, 0], 0.025, metal, 6)
    addMesh(dish, new CylinderGeometry(0.1, 0.14, 0.3, 14), metal, [0, 1.05, 0])
    dish.position.set(-8.4, 2.5, 3.4)
    dish.rotation.set(0.75, 0, 0.35)
    object.add(dish)
    addMesh(object, new CylinderGeometry(0.16, 0.24, 1.9, 18), metal, [-8.4, 1.35, 3.1])
    for (const x of [-10.6, -6.4]) addMesh(object, worldBox(0.05, 1, 0.05), metal, [x, 0.9, 4.05])
    addMesh(object, worldBox(4.25, 0.05, 0.05), metal, [-8.5, 1.38, 4.05])
  } else {
    for (const x of [-9.5, -8.3, -7.1]) {
      addMesh(object, new CylinderGeometry(0.05, 0.07, 9, 14), metal, [x, 4.5, 5])
      addMesh(object, new SphereGeometry(0.1, 14, 10), library.material('paintedMetal', 0xc8a860, 0.6), [x, 9.05, 5])
      addMesh(object, new CylinderGeometry(0.16, 0.2, 0.2, 16), stone, [x, 0.1, 5])
    }
  }
  return {
    place,
    object,
    views: [new FieldCamera(42, [9, 2.2, 32], [-1.5, 6, 0], 0.6), new FieldCamera(28, [-8, 1.8, 24], [0, 4.4, 1], 0.5)],
    lighting: {
      key: { at: [-14, 13, 24], to: [0, 4, 0], intensity: 820, tint: 0xffe6c4, angle: 0.75 },
      fill: { at: [0, 2.4, 5], intensity: 14, tint: 0xffe4b8 },
      sky: 1.5,
      backdrop: 0x141a26,
      fog: 0.006,
    },
  }
}

/** 図書館の書架。 */
function createBookshelf(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const random = createRandom(52)
  const wood = library.material('wood', 0xe0b888)
  const covers = ['#6e2422', '#27435f', '#33583e', '#b7a784', '#4b3a5c', '#a8682c', '#30363c', '#cfc8b4', '#7c5340', '#4d6b70', '#8a7a3c', '#5a2f3c']
  const books = createBookbinder(52, covers, random, { labels: true })
  const depth = 0.19
  for (let row = 0; row < 6; row++) {
    const y = 0.12 + row * 0.4
    addMesh(object, roundedBox([9, 0.032, 0.34], 0.004, 1), wood, [0, y, -0.18])
    for (let x = -2.6; x < 2.6;) {
      const [w, h] = [0.024 + random() * 0.03, 0.22 + random() * 0.09]
      // 抜けた所では、隣の本が斜めに寄りかかる
      const gap = random() < 0.05
      if (gap) x += 0.03
      const lean = gap ? 0.2 : (random() - 0.5) * 0.012
      const back = random() * 0.018
      books.bind(object, [w, h, depth], lean).position.set(x + w / 2 + (gap ? h * 0.13 : 0), y + 0.017, -0.13 - back)
      x += w + (gap ? h * 0.2 + 0.05 : 0.0025)
    }
  }
  for (const x of [-2.7, -0.9, 0.9, 2.7]) addMesh(object, roundedBox([0.045, 2.5, 0.36], 0.005, 1, true), wood, [x, 1.25, -0.17])
  // 本に隠れる背板と床は、最後に描く（先に描くと、見えない所まで計算する）
  addMesh(object, worldBox(9, 3, 0.05, 1.6), library.material('wood', 0x8c6844), [0, 1.3, -0.36])
  addMesh(object, worldBox(9, 0.1, 6, 1.6), library.material('wood', 0x8a6a4c), [0, -0.05, 0])
  addMesh(object, roundedBox([0.54, 0.19, 0.02], 0.006), library.material('paintedMetal', 0x8d9498, 0.5), [0, 2.42, 0.012])
  addMesh(object, new PlaneGeometry(0.5, 0.15), printed(lettering(512, 154, '#f2efe4', '#23402e', ['文学 小説'])), [0, 2.42, 0.024])
  return {
    place: '市立図書館',
    object,
    views: [new FieldCamera(34, [1.5, 1.6, 2.7], [-0.2, 1.3, -0.2], 0.4), new FieldCamera(24, [-1.2, 1.35, 1.5], [0.05, 1.15, -0.1], 0.25, 0.12)],
    lighting: { key: { at: [-1.6, 3.4, 2.6], to: [0, 1.2, 0], intensity: 26, tint: 0xfff0d8, angle: 0.75 }, fill: { at: [2, 1.8, 1.8], intensity: 3 }, sky: 1.2, backdrop: 0x14110d },
  }
}

/** 赤い灯油の容器。原点は底の中央で、正面は +Z。 */
function addJerrican(parent: Group, [x, y, z]: Vec3): void {
  const can = new Group()
  const resin = brush(0.42)
  const shade = (_: number, py: number): Color => new Color(0xc0241c).multiplyScalar(0.82 + py * 0.5)
  resin(can, roundedBox([0.34, 0.33, 0.19], 0.028), shade, [0, 0.17, 0])
  // 胴の補強の窪みと、肩から立ち上がる取っ手
  for (const s of [-1, 1]) {
    resin(can, roundedBox([0.012, 0.24, 0.012], 0.005), 0x8e1712, [s * 0.145, 0.17, 0.0925])
    for (const [w, py] of [[0.29, 0.29], [0.29, 0.05]] as const) resin(can, roundedBox([w, 0.012, 0.012], 0.005), 0x8e1712, [0, py, s * 0.0925])
    resin(can, pipe([[s * 0.09, 0.325, 0], [s * 0.088, 0.37, 0], [s * 0.075, 0.41, 0], [0, 0.42, 0]], 0.017, 10, 10), 0xb8221a)
  }
  resin(can, new CylinderGeometry(0.03, 0.034, 0.03, 20), 0xb8221a, [-0.13, 0.345, 0])
  resin(can, new CylinderGeometry(0.034, 0.034, 0.032, 14), 0xe8e6de, [-0.13, 0.372, 0])
  resin(can, new CylinderGeometry(0.018, 0.018, 0.022, 14), 0xe8e6de, [0.135, 0.348, 0])
  addMesh(can, new PlaneGeometry(0.22, 0.11), printed(lettering(384, 192, '#f6f2e6', '#b01414', ['灯油', '火気厳禁'])), [0, 0.19, 0.0965])
  can.position.set(x, y, z)
  parent.add(can)
}

/** 石油ストーブと灯油の容器。 */
function createHeater(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(8, 0.1, 6, 1.4), library.material('wood', 0xa88258), [0, -0.05, 0])
  addMesh(object, worldBox(9, 4, 0.1, 2.4), library.material('interior', 0xb8b2a4), [0, 1.9, -1.5])
  object.add(createStove())
  addJerrican(object, [0.72, 0, -0.4])
  return {
    place: '石油ストーブ',
    object,
    views: [new FieldCamera(28, [0.8, 1, 2.6], [0.2, 0.32, -0.1], 0.3), new FieldCamera(22, [-0.7, 0.6, 1.5], [0, 0.4, 0], 0.2, 0.12)],
    lighting: { key: { at: [-1.8, 2.6, 2], to: [0.2, 0.2, 0], intensity: 9, tint: 0xffe8cc, angle: 0.65 }, fill: { at: [0, 0.45, 0.5], intensity: 1.6, tint: 0xff7a30 }, sky: 0.9, backdrop: 0x15120e },
  }
}

/** 玄関ドアの錠と、差し込んだ鍵。 */
function createLock(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const door = library.material('paintedMetal', 0x4c6664, 0.2)
  addMesh(object, roundedBox([1.06, 2.4, 0.05], 0.006, 1.6), door, [0, 1, 0])
  // 押し出しの鏡板と、枠・戸当たり
  for (const [y, h] of [[1.62, 0.9], [0.4, 0.8]] as const) {
    for (const s of [-1, 1]) {
      addMesh(object, roundedBox([0.012, h, 0.012], 0.005), door, [-0.12 + s * 0.3, y, 0.026])
      addMesh(object, roundedBox([0.6, 0.012, 0.012], 0.005), door, [-0.12, y + (s * h) / 2, 0.026])
    }
  }
  const frame = library.material('paintedMetal', 0x39443f, 0.4)
  for (const s of [-1, 1]) {
    addMesh(object, roundedBox([0.09, 2.5, 0.12], 0.008), frame, [s * 0.585, 1, 0.02])
    addMesh(object, worldBox(5, 4, 0.1, 2), library.material('plaster', 0xb3aa98), [s * 3.12, 1, -0.02])
  }
  const steel = brush(0.3, 0.65)
  const matte = brush(0.7)
  const turnZ: Vec3 = [Math.PI / 2, 0, 0]
  for (const y of [1.28, 0.84]) {
    // 台座・段の付いた縁・回る内筒・縦の鍵穴
    steel(object, turned([[0.041, 0], [0.041, 0.006], [0.038, 0.011], [0.031, 0.02], [0.029, 0.026], [0.024, 0.028], [0.0225, 0.026]], 48), 0xb4b9bb, [0.36, y, 0.025], turnZ)
    steel(object, turned([[0.0225, 0.0255], [0.0215, 0.0285], [0, 0.0285]], 40), 0xd2d5d4, [0.36, y, 0.025], turnZ)
    matte(object, roundedBox([0.0045, 0.02, 0.002], 0.001), 0x0a0a0b, [0.36, y, 0.0538])
  }
  // 握り玉の台座と、ゆるく曲がったレバー
  steel(object, roundedBox([0.062, 0.3, 0.012], 0.005), 0xb8bcbd, [0.36, 1.06, 0.031])
  for (const y of [0.935, 1.185]) steel(object, turned([[0.0065, 0], [0.0062, 0.002], [0, 0.0028]], 16), 0x8d9293, [0.36, y, 0.037], turnZ)
  steel(object, turned([[0.02, 0], [0.02, 0.006], [0.013, 0.012], [0.0125, 0.05]], 28), 0xc4c8c9, [0.36, 1.08, 0.036], turnZ)
  steel(object, loft([{ center: [0.372, 1.08, 0.088], rx: 0.004, rz: 0.004 }, { center: [0.366, 1.08, 0.088], rx: 0.0135, rz: 0.0135 }, { center: [0.33, 1.081, 0.092], rx: 0.0125, rz: 0.011 }, { center: [0.28, 1.08, 0.096], rx: 0.0115, rz: 0.0085 }, { center: [0.232, 1.076, 0.094], rx: 0.011, rz: 0.008 }, { center: [0.22, 1.074, 0.092], rx: 0.003, rz: 0.003 }], 0.4, 0, 20), 0xc8cccd)
  // 鍵。山を刻んだ軸と、穴の開いた持ち手を1枚の板から抜く
  const blade = new Shape()
  blade.moveTo(0, -0.0045)
  for (const [x, y] of [[0.006, -0.0045], [0.011, -0.002], [0.016, -0.0045], [0.021, -0.0008], [0.027, -0.0038], [0.032, -0.0015], [0.037, -0.0045], [0.044, -0.0045], [0.044, -0.0075], [0.05, -0.0125]] as const) blade.lineTo(x, y)
  blade.absarc(0.066, 0, 0.0195, -2.35, 2.35, false)
  for (const [x, y] of [[0.05, 0.0125], [0.044, 0.0075], [0.044, 0.0045], [0.0, 0.0045]] as const) blade.lineTo(x, y)
  const hole = new Shape()
  hole.absarc(0.077, 0, 0.0042, 0, Math.PI * 2, true)
  blade.holes.push(hole)
  const key = new ExtrudeGeometry(blade, { depth: 0.0022, steps: 1, bevelSize: 0.0005, bevelThickness: 0.0005, bevelSegments: 1, curveSegments: 20 })
  steel(object, key.translate(0, 0, -0.0011), 0xc9a24c, [0.36, 1.28, 0.052], [0, -Math.PI / 2, 0])
  steel(object, new TorusGeometry(0.02, 0.0013, 8, 40), 0xc8ccce, [0.36, 1.262, 0.131], [0, Math.PI / 2 - 0.3, 0])
  // 革の札
  matte(object, roundedBox([0.026, 0.062, 0.005], 0.002), (_, y) => new Color(0x8c2f28).multiplyScalar(Math.abs(Math.abs(y) - 0.026) < 0.002 ? 1.5 : 1), [0.362, 1.208, 0.135], [0, 0.4, 0.04])
  steel(object, new TorusGeometry(0.0045, 0.0012, 6, 16), 0xc9a24c, [0.362, 1.232, 0.138], [0, 0.4, 0])
  steel(object, turned([[0.016, 0], [0.016, 0.004], [0.011, 0.007], [0.009, 0.005], [0, 0.004]], 28), 0xb8bcbd, [0, 1.5, 0.025], turnZ)
  // 郵便受けの口
  steel(object, roundedBox([0.32, 0.06, 0.01], 0.004), 0xb0b4b5, [-0.02, 0.82, 0.03])
  steel(object, roundedBox([0.27, 0.036, 0.006], 0.002), 0x8b9091, [-0.02, 0.818, 0.037], [0.08, 0, 0])
  return {
    place: '玄関の鍵',
    object,
    views: [new FieldCamera(30, [0.85, 1.3, 1.25], [0.28, 1.12, 0.03], 0.25), new FieldCamera(22, [0.02, 1.4, 0.62], [0.35, 1.25, 0.06], 0.12, 0.12)],
    lighting: { key: { at: [-0.9, 2.3, 1.7], to: [0.3, 1.1, 0], intensity: 8, tint: 0xfff0d8, angle: 0.5 }, fill: { at: [1.4, 1, 1.2], intensity: 0.7, tint: 0xcfe0ff }, sky: 0.8, backdrop: 0x101114 },
  }
}

/** 保温材を巻いた屋外の水道管と蛇口。 */
function createTap(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(8, 4, 0.1, 1.6), library.material('blockWall', 0xb8b4aa), [0, 1.5, -0.1])
  addMesh(object, worldBox(8, 0.1, 4, 1.6), library.material('concrete', 0x9a9892), [0, -0.05, 1.5])
  const chrome = brush(0.28, 0.6)
  const matte = brush(0.75)
  const relief = createRelief(33)
  // 保温材。帯のように巻いた境目で、少しくびれる
  const foam = new CylinderGeometry(0.054, 0.054, 0.72, 40, 120, true)
  const position = foam.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const turn = Math.atan2(z, x) / (Math.PI * 2)
    const lap = (((y / 0.075 + turn) % 1) + 1) % 1
    const r = 1 - 0.05 * Math.exp(-((lap * 9) ** 2)) + 0.03 * lap + 0.02 * relief(turn * 9 + 20, y * 40)
    position.setXYZ(i, x * r, y, z * r)
  }
  foam.computeVertexNormals()
  matte(object, foam, (x, y, z) => {
    const lap = (((y / 0.075 + Math.atan2(z, x) / (Math.PI * 2)) % 1) + 1) % 1
    return new Color(lap < 0.12 ? 0x5d6468 : 0xa2a8aa).multiplyScalar(0.9 + 0.14 * relief(x * 90, y * 30))
  }, [0, 0.36, 0.03])
  for (const y of [0.05, 0.69]) matte(object, new CylinderGeometry(0.0565, 0.0565, 0.04, 32), 0xdedcd0, [0, y, 0.03])
  chrome(object, turned([[0.075, 0], [0.075, 0.006], [0.05, 0.02], [0.03, 0.024]], 32), 0x9ea3a5, [0, 0, 0.03])
  // 立ち上がり管・六角のナット・本体
  chrome(object, new CylinderGeometry(0.0165, 0.0165, 0.14, 24), 0xaeb3b5, [0, 0.77, 0.03])
  chrome(object, new CylinderGeometry(0.0265, 0.0265, 0.02, 6), 0xbfc4c6, [0, 0.745, 0.03])
  chrome(object, turned([[0.019, -0.03], [0.025, -0.022], [0.027, 0], [0.025, 0.02], [0.018, 0.03], [0, 0.032]], 28), 0xb8bdbf, [0, 0.845, 0.03])
  chrome(object, turned([[0.0175, 0], [0.02, 0.012], [0.02, 0.022], [0.0175, 0.028], [0.0195, 0.05], [0.0195, 0.075], [0.0165, 0.095]], 28), 0xc4c9cb, [0, 0.845, 0.045], [Math.PI / 2, 0, 0])
  addFaucet(object, chrome, matte)
  // 管を壁へ留める金具
  chrome(object, new TorusGeometry(0.0185, 0.004, 8, 28), 0x8d9294, [0, 0.8, 0.03], [Math.PI / 2, 0, 0])
  chrome(object, roundedBox([0.012, 0.012, 0.08], 0.003), 0x8d9294, [0, 0.8, -0.02])
  // 縁を巻いたバケツと、倒した持ち手
  const pail = new MeshStandardNodeMaterial({ color: 0x3f6f9c, roughness: 0.5, side: DoubleSide })
  addMesh(object, turned([[0, 0.004], [0.118, 0.004], [0.128, 0.014], [0.148, 0.13], [0.152, 0.135], [0.166, 0.25], [0.174, 0.254], [0.174, 0.262], [0.164, 0.264]], 44), pail, [0.03, 0, 0.32])
  chrome(object, new TorusGeometry(0.172, 0.0035, 7, 40, Math.PI), 0xb4b9bb, [0.03, 0.245, 0.325], [Math.PI / 2 + 0.12, 0, 0])
  return {
    place: '屋外の水道管',
    object,
    views: [new FieldCamera(28, [0.9, 0.95, 2.1], [0, 0.66, 0.1], 0.3), new FieldCamera(22, [-0.5, 0.95, 1], [0, 0.84, 0.08], 0.2, 0.12)],
    lighting: { key: { at: [-1.4, 2.4, 2], to: [0, 0.5, 0], intensity: 10, tint: 0xdde8ff, angle: 0.55 }, fill: { at: [1.4, 0.8, 1.4], intensity: 1, tint: 0xffe0b8 }, sky: 0.9, backdrop: 0x10141c },
  }
}

/** 壁に掛かった寒暖計。 */
function createThermometer(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(6, 4, 0.1, 1.6), library.material('wood', 0x9c7c5c), [0, 0, -0.06])
  const dial = createPicture(768, 768, 1, (ctx, w, h) => {
    ctx.fillStyle = '#f6f4ea'
    ctx.fillRect(0, 0, w, h)
    ctx.translate(w / 2, h / 2)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // 真上を 10℃ とし、1℃ を 4.5 度で刻む
    const angle = (celsius: number): number => ((celsius - 10) * 4.5 * Math.PI) / 180
    for (let c = -20; c <= 40; c += 2) {
      const long = c % 10 === 0
      ctx.save()
      ctx.rotate(angle(c))
      ctx.fillStyle = c < 0 ? '#1d4f9c' : '#26221c'
      ctx.fillRect(-3, -335, long ? 7 : 4, long ? 46 : 26)
      if (long) {
        ctx.translate(0, -248)
        ctx.rotate(-angle(c))
        ctx.font = `800 54px ${JP_FONT}`
        ctx.fillText(String(c), 0, 0)
      }
      ctx.restore()
    }
    ctx.fillStyle = '#26221c'
    ctx.font = `700 56px ${JP_FONT}`
    ctx.fillText('℃', 0, 150)
    ctx.rotate(angle(3))
    ctx.fillStyle = '#c01f1a'
    ctx.beginPath()
    ctx.moveTo(-11, 60)
    ctx.lineTo(0, -300)
    ctx.lineTo(11, 60)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(0, 0, 26, 0, Math.PI * 2)
    ctx.fill()
  })
  const brass = library.material('paintedMetal', 0xb08c4c, 0.8)
  addMesh(object, new CylinderGeometry(0.235, 0.235, 0.05, 64), brass, [0, 0, 0.02], [Math.PI / 2, 0, 0])
  addMesh(object, new TorusGeometry(0.225, 0.017, 16, 72), brass, [0, 0, 0.045])
  // 文字盤は正方形の絵を円に収める
  addMesh(object, new CircleGeometry(0.215, 64), printed(dial), [0, 0, 0.048])
  return {
    place: '屋外の寒暖計',
    object,
    views: [new FieldCamera(26, [0.45, 0.1, 1.9], [0, 0.05, 0.03], 0.25), new FieldCamera(20, [-0.35, -0.1, 1.6], [0, 0.04, 0.03], 0.2, 0.12)],
    lighting: { key: { at: [-1.2, 1.5, 1.8], to: [0, 0, 0], intensity: 9, tint: 0xe4ecff, angle: 0.5 }, fill: { at: [1.3, -0.3, 1.3], intensity: 0.8, tint: 0xffdcb0 }, sky: 0.9, backdrop: 0x10141c },
  }
}

/** 市場の終値を並べた電光板。 */
function createMarket(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const rows = [['食品', '+0.4%'], ['鉄道', '+0.3%'], ['電機', '-0.1%'], ['銀行', '+0.1%'], ['建設', '-0.2%'], ['通信', '0.0%'], ['化学', '-0.1%'], ['小売', '+0.1%']] as const
  const board = createPicture(1280, 720, 1, (ctx, w, h) => {
    ctx.fillStyle = '#03070c'
    ctx.fillRect(0, 0, w, h)
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#e9d9a0'
    ctx.textAlign = 'left'
    ctx.font = `900 60px ${JP_FONT}`
    ctx.fillText('東京市場 業種別 終値', 50, 70)
    ctx.font = `900 82px ${JP_FONT}`
    rows.forEach(([name, change], i) => {
      const x = 50 + Math.floor(i / 4) * 620
      const y = 200 + (i % 4) * 134
      ctx.textAlign = 'left'
      ctx.fillStyle = '#f0f2f4'
      ctx.fillText(name, x, y)
      ctx.textAlign = 'right'
      ctx.fillStyle = change.startsWith('+') ? '#ff5a48' : change.startsWith('-') ? '#4cd888' : '#d8dce0'
      ctx.fillText(change, x + 540, y)
    })
  })
  addMesh(object, worldBox(5, 2.9, 0.2), library.material('paintedMetal', 0x23272b, 0.6), [0, 2, -0.12])
  addMesh(object, new PlaneGeometry(4.7, 2.64), glow(0xffffff, 0.7, board), [0, 2, 0])
  addMesh(object, worldBox(14, 7, 0.1, 2.4), library.material('interior', 0x5c6066), [0, 2.4, -0.4])
  addMesh(object, worldBox(14, 0.1, 9, 2.4), library.material('concrete', 0x6a6c70), [0, -0.05, 3])
  return {
    place: '市場の株価ボード',
    object,
    views: [new FieldCamera(38, [2.4, 1.5, 6], [0.1, 2.25, 0], 0.5), new FieldCamera(26, [-2.2, 1.6, 5.4], [-0.7, 2.3, 0], 0.4, 0.12)],
    lighting: { key: { at: [-3, 5.4, 4], to: [0, 1, 0], intensity: 20, tint: 0xdfe8ff, angle: 0.8 }, fill: { at: [0, 1.8, 1.8], intensity: 3, tint: 0xbfd0ff }, sky: 0.7, backdrop: 0x0a0d12 },
  }
}

/** 事務用の椅子。座る人の向きは -Z。 */
function addOfficeChair(parent: Group, paint: Brush, [x, z]: readonly [number, number], turn: number, near: boolean): void {
  const chair = new Group()
  const fabric = 0x2c3644
  paint(chair, roundedBox([0.47, 0.07, 0.45], near ? 0.03 : 0.01), fabric, [0, 0.47, 0])
  // 腰に沿って反る背もたれ
  for (const s of [1, -1]) paint(chair, sheet(4, 5, [1, 1], 1, (u, v) => [s * (u - 0.5) * (0.44 - 0.05 * v), 0.6 + v * 0.44, 0.24 + 0.05 * v * v - 0.05 * Math.cos((u - 0.5) * 2.4) + s * 0.02]), fabric)
  paint(chair, worldBox(0.06, 0.24, 0.02), 0x15181b, [0, 0.55, 0.24])
  paint(chair, new CylinderGeometry(0.025, 0.03, 0.34, 8), 0x6c7276, [0, 0.27, 0])
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    paint(chair, worldBox(0.3, 0.03, 0.04), 0x1b1e21, [Math.cos(a) * 0.14, 0.09, -Math.sin(a) * 0.14], [0, a, 0])
    if (near) paint(chair, new SphereGeometry(0.03, 6, 5), 0x0d0f10, [Math.cos(a) * 0.28, 0.03, -Math.sin(a) * 0.28])
  }
  if (near) for (const s of [-1, 1]) {
    paint(chair, worldBox(0.03, 0.18, 0.04), 0x15181b, [s * 0.25, 0.58, 0.04])
    paint(chair, roundedBox([0.05, 0.03, 0.24], 0.01), 0x15181b, [s * 0.25, 0.68, 0.02])
  }
  chair.position.set(x, 0, z)
  chair.rotation.y = turn
  parent.add(chair)
}

/** 照明の点いた事務所の中。 */
function createOffice(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const wall = library.material('interior', 0xc4c6c4)
  addMesh(object, worldBox(14, 0.1, 22, 2), library.material('carpet', 0x5c6470), [0, -0.05, -6])
  addMesh(object, worldBox(14, 0.1, 22, 2.4), library.material('interior', 0xd4d4d0), [0, 2.75, -6])
  addMesh(object, worldBox(14, 3, 0.1, 2.4), wall, [0, 1.4, -15])
  for (const x of [-6.5, 6.5]) addMesh(object, worldBox(0.1, 3, 22, 2.4), wall, [x, 1.4, -6])
  const matte = brush(0.75)
  const gloss = brush(0.35)
  // 天井板の目地と、吹き出し口
  for (let x = -6.6; x <= 6.6; x += 0.6) matte(object, worldBox(0.018, 0.01, 21), 0x8f918e, [x, 2.697, -6]).castShadow = false
  for (let z = 4; z > -15; z -= 0.6) matte(object, worldBox(13, 0.01, 0.018), 0x8f918e, [0, 2.697, z]).castShadow = false
  const panel = glow(0xf0f6ff, 1.25)
  const top = library.material('wood', 0xfff0d8)
  const random = createRandom(31)
  for (let row = 0; row < 6; row++) {
    const z = 1 - row * 2.6
    // 奥の列は数px にしか映らないので、小さな部品を省く
    const near = row < 3
    for (const x of [-3.2, 0, 3.2]) {
      // 反射板の中に、細い管が2本並ぶ器具
      matte(object, roundedBox([1.36, 0.05, 0.34], 0.01), 0xc2c5c4, [x, 2.685, z]).castShadow = false
      for (const s of [-1, 1]) addMesh(object, worldBox(1.24, 0.02, 0.055), panel, [x, 2.655, z + s * 0.075]).castShadow = false
      matte(object, worldBox(0.4, 0.02, 0.4), 0x9da09e, [x + 1.5, 2.692, z - 1.2]).castShadow = false
    }
    for (const x of [-3.4, -1.7, 1.7, 3.4]) {
      addMesh(object, roundedBox([1.55, 0.03, 0.75], 0.008, 1.2), top, [x, 0.725, z])
      for (const s of [-1, 1]) {
        matte(object, worldBox(0.03, 0.68, 0.06), 0x8d9498, [x + s * 0.72, 0.37, z])
        if (near) matte(object, worldBox(0.04, 0.03, 0.62), 0x8d9498, [x + s * 0.72, 0.02, z])
      }
      matte(object, worldBox(1.4, 0.34, 0.02), 0x9ba1a4, [x, 0.52, z - 0.3])
      matte(object, roundedBox([1.5, 0.36, 0.03], 0.01), 0x59697a, [x, 0.92, z - 0.375])
      // 引き出し
      if (near) matte(object, roundedBox([0.36, 0.56, 0.5], 0.008), 0xb4b8b8, [x - 0.5, 0.36, z - 0.02])
      if (near) for (const y of [0.24, 0.42, 0.56]) matte(object, worldBox(0.14, 0.012, 0.012), 0x5b6062, [x - 0.5, y, z + 0.236])
      // 薄い画面と、細い首
      gloss(object, roundedBox([0.56, 0.34, 0.022], 0.006), 0x15181b, [x, 1.06, z - 0.15])
      if (near) gloss(object, worldBox(0.535, 0.305, 0.003), 0x0a1018, [x, 1.066, z - 0.1385])
      gloss(object, worldBox(0.05, 0.18, 0.02), 0x23272a, [x, 0.83, z - 0.17])
      gloss(object, worldBox(0.22, 0.012, 0.16), 0x23272a, [x, 0.746, z - 0.15])
      if (near) matte(object, worldBox(0.42, 0.018, 0.13), 0x2a2e31, [x, 0.75, z + 0.12])
      if (near) matte(object, worldBox(0.4, 0.004, 0.11), 0x565b5f, [x, 0.7605, z + 0.12])
      if (near) matte(object, roundedBox([0.06, 0.025, 0.1], 0.011), 0x2a2e31, [x + 0.3, 0.752, z + 0.13])
      let height = 0.742
      for (let k = 0; k < 2 + random() * 3; k++) {
        const thick = 0.006 + random() * 0.022
        matte(object, worldBox(0.21, thick, 0.3), [0xe6e4dc, 0xd0dae0, 0x44627e, 0xb8a070][Math.floor(random() * 4)], [x + 0.55, height + thick / 2, z + 0.05], [0, (random() - 0.5) * 0.3, 0])
        height += thick
      }
      if (random() < 0.6) gloss(object, turned([[0, 0], [0.03, 0], [0.036, 0.085], [0.032, 0.085], [0.028, 0.01]], 12), 0xd8d4c6, [x - 0.36, 0.742, z + 0.2])
      addOfficeChair(object, matte, [x + (random() - 0.5) * 0.14, z + 0.68], (random() - 0.5) * 0.7, near)
    }
  }
  // 壁際の書類棚
  for (let i = 0; i < 9; i++) {
    const z = 0.5 - i * 1.6
    for (const x of [-6.2, 6.2]) {
      matte(object, roundedBox([0.45, 1.75, 1.5], 0.01), 0xa8adad, [x, 0.875, z])
      for (const s of [-1, 1]) matte(object, worldBox(0.02, 0.14, 0.02), 0x4b5052, [x - Math.sign(x) * 0.23, 0.95, z + s * 0.06])
    }
  }
  return {
    place: '都内の事務所',
    object,
    views: [new FieldCamera(44, [0.7, 1.75, 4.2], [-0.5, 1.35, -8], 0.6), new FieldCamera(30, [-0.6, 1.3, 2.4], [2, 2.15, -6], 0.5)],
    lighting: { key: { at: [0, 2.6, 3.4], to: [0, 0.4, -4], intensity: 20, tint: 0xf0f6ff, angle: 0.95 }, fill: { at: [0, 2.2, -5], intensity: 9, tint: 0xf0f6ff }, sky: 1.5, backdrop: 0x202428 },
  }
}

/** 道路の管制室のモニター。 */
function createControlRoom(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(16, 7, 0.1, 2.4), library.material('interior', 0x4a5058), [0, 2, -0.3])
  addMesh(object, worldBox(16, 0.1, 9, 2.4), library.material('carpet', 0x30363e), [0, -0.05, 3])
  const bezel = library.material('paintedMetal', 0x1a1d20, 0.4)
  const names = ['環状線 東', '環状線 西', '環状線 南', '中央道 上り', '中央道 下り', '北川橋']
  names.forEach((name, i) => {
    const picture = createPicture(640, 384, 60 + i, (ctx, w, h, random) => {
      ctx.fillStyle = '#06131c'
      ctx.fillRect(0, 0, w, h)
      ctx.lineCap = 'round'
      const route = (width: number, style: string): void => {
        ctx.strokeStyle = style
        ctx.lineWidth = width
        ctx.stroke()
      }
      for (let k = 0; k < 7; k++) {
        ctx.beginPath()
        ctx.moveTo(random() * w, 70)
        ctx.lineTo(random() * w, h)
        route(3, '#24404e')
      }
      ctx.beginPath()
      ctx.moveTo(-20, 160 + random() * 150)
      ctx.bezierCurveTo(w * 0.3, 90 + random() * 240, w * 0.65, 100 + random() * 240, w + 20, 150 + random() * 160)
      route(22, '#d8e4ea')
      const stopped = i === 0
      route(13, stopped ? '#c8281e' : '#2fae62')
      if (stopped) {
        // 事故のあった所を示す印
        ctx.fillStyle = '#ffd23c'
        ctx.beginPath()
        ctx.moveTo(w * 0.52, 118)
        ctx.lineTo(w * 0.52 + 46, 198)
        ctx.lineTo(w * 0.52 - 46, 198)
        ctx.fill()
        ctx.fillStyle = '#1a1408'
        ctx.fillRect(w * 0.52 - 5, 144, 10, 30)
        ctx.fillRect(w * 0.52 - 5, 180, 10, 9)
      }
      ctx.fillStyle = '#0c2a3c'
      ctx.fillRect(0, 0, w, 62)
      ctx.fillStyle = '#f0f6fa'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.font = `800 40px ${JP_FONT}`
      ctx.fillText(name, 20, 33)
      ctx.textAlign = 'right'
      ctx.fillStyle = stopped ? '#ff7a5c' : '#58e08c'
      ctx.fillText(stopped ? '事故 通行止' : '順調', w - 20, 33)
    })
    const [x, y] = [-1.75 + (i % 3) * 1.75, 2.6 - Math.floor(i / 3) * 1.08]
    addMesh(object, worldBox(1.72, 1.05, 0.12), bezel, [x, y, -0.08])
    addMesh(object, new PlaneGeometry(1.64, 0.98), glow(0xffffff, 0.8, picture), [x, y, 0])
  })
  addMesh(object, worldBox(6, 0.06, 0.9, 1.2), library.material('wood', 0x9a8c7c), [0, 0.74, 1.6])
  addMesh(object, worldBox(6, 0.7, 0.05), bezel, [0, 0.37, 1.25])
  for (const x of [-1.6, 0.1, 1.8]) {
    addMesh(object, worldBox(0.45, 0.02, 0.16), bezel, [x, 0.78, 1.7])
    addMesh(object, worldBox(0.2, 0.09, 0.2), library.material('paintedMetal', 0xd8d4c8), [x + 0.5, 0.81, 1.6])
  }
  return {
    place: '道路管制センター（けさ）',
    object,
    views: [new FieldCamera(44, [1.8, 1.7, 5.8], [0.1, 2.4, 0], 0.5), new FieldCamera(28, [-1.6, 1.8, 4.2], [-0.6, 1.7, 0], 0.4, 0.12)],
    lighting: { key: { at: [-3, 5, 5], to: [0, 0.8, 1], intensity: 24, tint: 0xdfe8ff, angle: 0.8 }, fill: { at: [0, 1.6, 1.3], intensity: 3, tint: 0xa8d0ff }, sky: 0.8, backdrop: 0x0a0d12 },
  }
}

/** ホームの非常停止ボタン。 */
function createEmergencyButton(library: SurfaceLibrary): InsertSet {
  const object = createPlatform(library, 40)
  const paint = brush(0.5)
  const steel = brush(0.32, 0.6)
  const [x, z] = [-3.1, -1.87]
  // 柱に留めた黄色い箱。蓋の合わせ目・蝶番・四隅のねじ
  paint(object, roundedBox([0.24, 0.34, 0.09], 0.014), 0xc99a14, [x, 1.4, z + 0.03])
  paint(object, roundedBox([0.246, 0.346, 0.02], 0.009), 0xd2a216, [x, 1.4, z + 0.082])
  for (const s of [-1, 1]) for (const y of [1.25, 1.55]) addScrew(object, steel, [x + s * 0.104, y, z + 0.092], 0.007, y * 5 + s)
  for (const y of [1.3, 1.5]) steel(object, new CylinderGeometry(0.007, 0.007, 0.05, 12), 0x8c9092, [x - 0.124, y, z + 0.078])
  steel(object, new CylinderGeometry(0.012, 0.012, 0.14, 14), 0x8c9092, [x, 1.63, z + 0.03])
  // 銀の縁に囲まれた、押しボタン
  steel(object, turned([[0.07, 0], [0.07, 0.008], [0.064, 0.016], [0.055, 0.016], [0.052, 0.005]], 48), 0xb4b8ba, [x, 1.36, z + 0.09], [Math.PI / 2, 0, 0])
  const button = plain(0xb81414, 0.28)
  addMesh(object, turned([[0.05, 0.002], [0.05, 0.024], [0.047, 0.031], [0.04, 0.0345], [0, 0.037]], 48), button, [x, 1.36, z + 0.091], [Math.PI / 2, 0, 0])
  addMesh(object, new PlaneGeometry(0.19, 0.06), printed(lettering(512, 162, '#f2f0e8', '#b81414', ['非常停止'])), [x, 1.5, z + 0.0935])
  // 上の札は、縁の丸い鉄板
  const sign = createPicture(512, 711, 24, (ctx, w, h) => {
    ctx.fillStyle = '#b81818'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#f2ece4'
    ctx.lineWidth = 9
    ctx.beginPath()
    ctx.roundRect(20, 20, w - 40, h - 40, 26)
    ctx.stroke()
    ctx.fillStyle = '#f2ece4'
    for (const [i, line] of ['列車', '非常停止', 'ボタン'].entries()) {
      center(ctx, i === 1 ? 104 : 116)
      ctx.fillText(line, w / 2, 160 + i * 192, w * 0.84)
    }
  })
  paint(object, roundedBox([0.366, 0.506, 0.012], 0.004), 0x9ca0a0, [x, 1.95, z + 0.002])
  addMesh(object, new PlaneGeometry(0.36, 0.5), printed(sign), [x, 1.95, z + 0.01])
  for (const y of [1.72, 2.18]) addScrew(object, steel, [x, y, z + 0.0105], 0.008, y)
  return {
    place: '中央駅 非常停止ボタン',
    object,
    views: [new FieldCamera(34, [-2.3, 1.6, 1], [-3.05, 1.72, -1.9], 0.35), new FieldCamera(22, [-3.45, 1.5, -0.5], [-3.1, 1.46, -1.8], 0.2, 0.1)],
    lighting: { key: { at: [-2, 2.9, 1], to: [-3.1, 1.4, -2], intensity: 9, tint: 0xe4f0ff, angle: 0.6 }, fill: { at: [-1.6, 2.7, -5], intensity: 14, tint: 0xdcecff }, sky: 1.5, backdrop: 0x0c1016, fog: 0.03 },
  }
}

/** 星座早見盤と双眼鏡。 */
function createStarChart(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x7c5c40), 0x3a4048)
  const chart = createPicture(1024, 1024, 9, (ctx, w, h, random) => {
    ctx.fillStyle = '#0c1f4a'
    ctx.fillRect(0, 0, w, h)
    ctx.translate(w / 2, h / 2)
    ctx.strokeStyle = 'rgba(190, 210, 255, 0.35)'
    ctx.lineWidth = 3
    for (const r of [130, 250, 370]) {
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.fillStyle = '#fff'
    for (let i = 0; i < 260; i++) {
      const [a, r] = [random() * Math.PI * 2, Math.sqrt(random()) * 420]
      ctx.beginPath()
      ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 1.5 + random() ** 4 * 8, 0, Math.PI * 2)
      ctx.fill()
    }
    // オリオン座と北斗七星
    ctx.strokeStyle = '#ffe08a'
    ctx.lineWidth = 5
    const figures = [
      [[120, 120], [150, 190], [130, 260], [230, 270], [195, 185], [220, 100], [120, 120]],
      [[-300, -40], [-250, -90], [-200, -100], [-150, -130], [-140, -190], [-60, -200], [-50, -130], [-150, -130]],
    ] as const
    for (const points of figures) {
      ctx.beginPath()
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      ctx.stroke()
      for (const [x, y] of points) {
        ctx.beginPath()
        ctx.arc(x, y, 11, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `800 44px ${JP_FONT}`
    for (let m = 0; m < 12; m++) {
      ctx.save()
      ctx.rotate((m * Math.PI) / 6)
      ctx.fillText(`${m + 1}月`, 0, -462)
      ctx.restore()
    }
  })
  addMesh(object, new CylinderGeometry(0.36, 0.36, 0.012, 72), plain(0xe8e8e0), [-0.12, 0.08, 0], [0.22, 0, 0])
  addMesh(object, new CircleGeometry(0.35, 72), printed(chart), [-0.12, 0.088, 0.002], [0.22 - Math.PI / 2, 0, 0])
  const rubber = plain(0x16181a, 0.55)
  for (const s of [-1, 1]) {
    addMesh(object, new CylinderGeometry(0.045, 0.062, 0.24, 32), rubber, [0.62 + s * 0.075, 0.065, -0.05], [Math.PI / 2, 0, 0])
    addMesh(object, new CylinderGeometry(0.055, 0.055, 0.006, 32), plain(0x2c3c6a, 0.08, 0.4), [0.62 + s * 0.075, 0.065, 0.073], [Math.PI / 2, 0, 0])
  }
  addMesh(object, worldBox(0.1, 0.04, 0.12), rubber, [0.62, 0.07, -0.06])
  return { place: '星座早見盤', object, views: tableViews(0.72, [-0.08, 0.1, 0], 0.12), lighting: tableLight(17, 0xffd9b0) }
}

/** 水面に浮かぶカモの群れ。 */
function createDucks(): InsertSet {
  const object = new Group()
  const water = createRiverWater(60, 90, -70)
  water.setFlow(0, 0)
  object.add(water.object)
  const flock = ([[-0.2, 0.2, 0.4], [0.75, -0.7, 0.9], [-1.3, -1, 0.2], [0.2, -2.1, -0.4], [1.9, -2.4, 0.6], [-1.9, -3.3, 1], [-0.6, -4.4, 0.3], [2.6, -4.6, -0.2]] as const).map(([x, z, turn], i) => {
    const duck = createDuck(true)
    mergeStatic(duck)
    markDynamic(duck)
    duck.rotation.y = turn
    object.add(duck)
    return { duck, x, z, turn, phase: i * 1.7 }
  })
  return {
    place: '北川の渡り鳥',
    object,
    views: [new FieldCamera(28, [1.4, 1.5, 6.4], [0.1, 0, -0.9], 0.6), new FieldCamera(18, [-1.6, 0.9, 4.6], [-0.1, 0.12, 0], 0.5)],
    lighting: { key: { at: [-4, 5, 6], to: [0, 0, -1], intensity: 95, tint: 0xf0f0e4, angle: 0.6 }, fill: { at: [3, 1.6, 2], intensity: 4, tint: 0xbcd0f0 }, sky: 1.5, backdrop: 0x131a24, fog: 0.03 },
    update(time) {
      water.setFlow(time * 0.25, 0)
      for (const { duck, x, z, turn, phase } of flock) {
        duck.position.set(x + Math.sin(time * 0.16 + phase) * 0.14, 0.03 + Math.sin(time * 1.5 + phase) * 0.014, z + Math.cos(time * 0.13 + phase) * 0.1)
        duck.rotation.set(Math.sin(time * 1.2 + phase) * 0.03, turn + Math.sin(time * 0.3 + phase) * 0.18, 0)
      }
    },
  }
}

/** 透けるボトルと、その中の水。profile は外側の半径と高さ、level は水面の高さ */
function fillBottle(parent: Group, profile: readonly (readonly [number, number])[], level: number, plastic: Material, content: Material, at: Vec3): void {
  const below = profile.findLastIndex(([, y]) => y < level)
  const [[r0, y0], [r1, y1]] = [profile[below], profile[below + 1]]
  const surface = r0 + ((r1 - r0) * (level - y0)) / (y1 - y0) - 0.0012
  const inner = [...profile.slice(0, below + 1).map(([r, y]) => [Math.max(r - 0.0012, 0), y + 0.001] as const), [surface, level] as const, [0, level] as const]
  addMesh(parent, turned(inner, 40), content, at).renderOrder = 1
  const shell = addMesh(parent, turned(profile, 40), plastic, at)
  shell.renderOrder = 2
  shell.castShadow = false
}

/** 備蓄の水・缶詰と消火器。 */
function createSupplies(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('paintedMetal', 0xc9c6bb), 0xc8ccc8)
  const [plastic, content] = [createClear(0xa8c4d0, 0.06, 0.55), createClear(0x5c8aa4, 0.16, 0.7)]
  const matte = brush(0.6)
  const metal = brush(0.3, 0.6)
  const water = printed(createPicture(512, 128, 41, (ctx, w, h) => {
    ctx.fillStyle = '#2566ad'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#e9f2f8'
    ctx.beginPath()
    ctx.moveTo(0, h)
    for (let x = 0; x <= w; x += 16) ctx.lineTo(x, h * 0.78 + Math.sin(x * 0.05) * 8)
    ctx.lineTo(w, h)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    center(ctx, 60)
    ctx.fillText('保存水', w / 2, h * 0.36)
    center(ctx, 22, 700)
    ctx.fillText('5年保存', w / 2, h * 0.68)
  }))
  // 胴に溝の入ったペットボトル
  const profile: (readonly [number, number])[] = [[0, 0.004], [0.044, 0], [0.056, 0.008], [0.059, 0.03]]
  for (const y of [0.05, 0.07, 0.09, 0.11, 0.13]) profile.push([0.059, y - 0.006], [0.0545, y], [0.059, y + 0.006])
  profile.push([0.0595, 0.145], [0.0595, 0.245], [0.056, 0.265], [0.04, 0.3], [0.02, 0.335], [0.016, 0.35], [0.016, 0.36])
  for (let i = 0; i < 6; i++) {
    const [x, z] = [-0.85 + (i % 3) * 0.15, -0.25 + Math.floor(i / 3) * 0.17]
    fillBottle(object, profile, 0.318, plastic, content, [x, 0, z])
    addWrap(object, 0.0605, 0.092, water, [x, 0.195, z], 0.15)
    matte(object, new CylinderGeometry(0.019, 0.019, 0.024, 16), 0xf0f2f2, [x, 0.367, z])
    matte(object, new CylinderGeometry(0.021, 0.021, 0.004, 16), 0xf0f2f2, [x, 0.35, z])
  }
  // 缶詰。上下の巻き締めと、輪の付いた蓋
  const cans = ([['乾パン', '#a8321f', '#f6e2b4'], ['みかん', '#2f7242', '#f7a02c'], ['さば水煮', '#c98f1e', '#23385c']] as const).map(([name, ground, accent], k) =>
    printed(createPicture(512, 192, 42 + k, (ctx, w, h) => {
      ctx.fillStyle = ground
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = accent
      ctx.fillRect(0, 10, w, 8)
      ctx.fillRect(0, h - 18, w, 8)
      for (const x of [w / 2, 0, w]) {
        ctx.save()
        ctx.translate(x, h * 0.66)
        if (k === 0) for (const dx of [-44, 0, 44]) {
          ctx.beginPath()
          ctx.ellipse(dx, 0, 19, 24, 0, 0, Math.PI * 2)
          ctx.fill()
        }
        if (k === 1) for (const dx of [-36, 36]) {
          ctx.beginPath()
          ctx.arc(dx, 0, 28, 0, Math.PI * 2)
          ctx.fill()
        }
        if (k === 2) {
          ctx.beginPath()
          ctx.ellipse(-6, 0, 60, 19, 0, 0, Math.PI * 2)
          ctx.moveTo(44, 0)
          ctx.lineTo(80, -22)
          ctx.lineTo(80, 22)
          ctx.fill()
        }
        ctx.restore()
      }
      ctx.fillStyle = '#fff8e6'
      center(ctx, 56)
      ctx.fillText(name, w / 2, 58, 230)
      ctx.fillText(name, 0, 58, 230)
      ctx.fillText(name, w, 58, 230)
    })))
  for (const [x, y, z, k] of [[-0.25, 0, 0, 0], [-0.05, 0, 0.02, 1], [0.15, 0, -0.02, 2], [-0.15, 0.13, 0, 2], [0.05, 0.13, 0, 0], [-0.05, 0.26, 0, 1]] as const) {
    metal(object, turned([[0, 0.004], [0.08, 0.002], [0.0875, 0], [0.0885, 0.006], [0.085, 0.011], [0.085, 0.117], [0.0885, 0.121], [0.0875, 0.127], [0.082, 0.127], [0.08, 0.12], [0.066, 0.12], [0.063, 0.117], [0, 0.117]], 40), 0xc4c8ca, [x, y, z])
    addWrap(object, 0.0857, 0.102, cans[k], [x, y + 0.064, z], x * 0.6)
    metal(object, new TorusGeometry(0.018, 0.0025, 6, 20).scale(1, 0.75, 1), 0xd8dcde, [x + 0.03, y + 0.1205, z + 0.01], [Math.PI / 2, 0, 0.4])
  }
  // 消火器。圧力計・握り・安全栓・ホース
  const [ex, ez] = [0.62, -0.05]
  const shell = brush(0.28)
  shell(object, turned([[0, 0.02], [0.07, 0.012], [0.096, 0.02], [0.101, 0.05], [0.101, 0.42], [0.095, 0.47], [0.07, 0.51], [0.04, 0.53], [0.032, 0.545], [0, 0.545]], 48), 0xb91a1c, [ex, 0, ez])
  matte(object, turned([[0, 0], [0.104, 0], [0.106, 0.01], [0.104, 0.03], [0.098, 0.034]], 40), 0x17181a, [ex, 0, ez])
  metal(object, turned([[0.034, 0.54], [0.036, 0.55], [0.03, 0.56], [0.024, 0.57], [0.024, 0.6], [0, 0.605]], 24), 0xb8a060, [ex, 0, ez])
  matte(object, new CylinderGeometry(0.02, 0.02, 0.012, 20), 0xe8e6dc, [ex, 0.58, ez + 0.026], [Math.PI / 2, 0, 0])
  matte(object, worldBox(0.014, 0.003, 0.002), 0x2a8a3c, [ex + 0.003, 0.584, ez + 0.033], [0, 0, 0.7])
  matte(object, roundedBox([0.17, 0.014, 0.024], 0.005), 0x141517, [ex + 0.065, 0.634, ez], [0, 0, 0.24])
  matte(object, roundedBox([0.15, 0.014, 0.024], 0.005), 0x141517, [ex + 0.065, 0.59, ez], [0, 0, -0.06])
  matte(object, new TorusGeometry(0.018, 0.003, 7, 20), 0xe8b81c, [ex + 0.02, 0.615, ez + 0.032])
  matte(object, pipe([[ex - 0.02, 0.575, ez], [ex - 0.09, 0.57, ez + 0.03], [ex - 0.135, 0.47, ez + 0.05], [ex - 0.13, 0.3, ez + 0.05], [ex - 0.118, 0.17, ez + 0.045]], 0.0105, 30, 10), 0x17181a)
  matte(object, new CylinderGeometry(0.012, 0.02, 0.09, 14), 0x17181a, [ex - 0.115, 0.13, ez + 0.043])
  addWrap(object, 0.1018, 0.2, printed(createPicture(640, 200, 46, (ctx, w, h) => {
    ctx.fillStyle = '#b91a1c'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#f6f4ea'
    ctx.fillRect(w / 2 - 110, 0, 220, h)
    ctx.fillStyle = '#b01414'
    center(ctx, 58)
    ctx.fillText('消火器', w / 2, 42)
    // 使い方の3つの絵
    for (const i of [0, 1, 2]) {
      const x = w / 2 - 70 + i * 70
      ctx.strokeStyle = '#23262a'
      ctx.lineWidth = 3
      ctx.strokeRect(x - 30, 84, 60, 60)
      ctx.fillStyle = '#b01414'
      ctx.fillRect(x - 12, 104, 13, 34)
      ctx.fillStyle = '#23262a'
      ctx.fillRect(x - 12, 96, 22 - i * 4, 6)
      if (i > 0) ctx.fillRect(x + 4, 112, 8 + i * 6, 5)
    }
    ctx.fillStyle = '#4c5054'
    for (const y of [158, 170, 182]) ctx.fillRect(w / 2 - 98, y, 196 - (y % 3) * 20, 5)
  })), [ex, 0.27, ez])
  addCard(object, [-0.7, 0.06, 0.32], [0.34, 0.12], ['水・食料 3日分'], '#ffffff', '#163a7a')
  return { place: '防災用品', object, views: tableViews(1.08, [0, 0.2, 0], -0.06), lighting: tableLight(15, 0xffffff) }
}

/** 飼育場の餌と、動物の名札。 */
function createFeed(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xb08a60), 0x8c9a88)
  const random = createRandom(14)
  const relief = createRelief(14)
  const metal = brush(0.34, 0.6)
  const matte = brush(0.65)
  const [bx, bz] = [-0.3, 0.05]
  metal(object, turned([[0, 0.005], [0.24, 0.005], [0.255, 0.012], [0.275, 0.04], [0.325, 0.112], [0.342, 0.118], [0.346, 0.125], [0.34, 0.13], [0.326, 0.127], [0.27, 0.05], [0.245, 0.024], [0, 0.02]], 56), 0xacb3b6, [bx, 0, bz])
  // 先の細い人参。皮の横筋と、葉を落とした切り口
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4
    const r = 0.05 + (i % 4) * 0.035
    const long = 0.2 + random() * 0.07
    const fat = 0.026 + random() * 0.008
    const tone = new Color(0xdd7420).multiplyScalar(0.88 + random() * 0.22)
    const profile = Array.from({ length: 15 }, (_, k): [number, number] => {
      const t = k / 14
      return [fat * (0.12 + 0.88 * t ** 0.62) * (t > 0.94 ? 0.72 : 1) * (1 + 0.03 * relief(k * 1.7, i * 3)), (t - 0.5) * long]
    })
    const carrot = new Group()
    matte(carrot, turned([...profile, [0.008, long * 0.505], [0, long * 0.5]], 14), (_, y) => tone.clone().multiplyScalar(0.92 + 0.14 * Math.abs(relief(y * 190, i))))
    for (let k = 0; k < 4; k++) matte(carrot, new CylinderGeometry(0.0025, 0.004, 0.025, 5), 0x7f9a3c, [(random() - 0.5) * 0.012, long * 0.55, (random() - 0.5) * 0.012], [(random() - 0.5) * 0.5, 0, (random() - 0.5) * 0.5])
    carrot.position.set(bx + Math.cos(a) * r, 0.135 + (i % 3) * 0.034, bz + Math.sin(a) * r)
    carrot.rotation.set(Math.PI / 2 + (random() - 0.5) * 0.36, 0, random() * 6)
    object.add(carrot)
  }
  // 縁の波打つ菜の葉。白い芯と葉脈
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2 + random() * 0.3
    const [long, wide] = [0.17 + random() * 0.05, 0.062 + random() * 0.018]
    const leaf = new Group()
    for (const side of [1, -1]) {
      matte(leaf, sheet(12, 12, [1, 1], 1, (u, v) => {
        const across = side * (u * 2 - 1)
        const outline = Math.sin(Math.PI * Math.min(1, 0.1 + v * 0.93)) ** 0.7
        const wave = 0.012 * Math.abs(across) ** 2 * Math.sin(v * 24 + across * 2 + i)
        return [across * wide * outline, 0.02 * across * across + 0.055 * Math.sin(v * 1.9) + wave + side * 0.0008, v * long]
      }), (x, _, z) => {
        const vein = Math.min(Math.abs(x) * 9, Math.abs((((z * 42 - Math.abs(x) * 22) % 1) + 1) % 1 - 0.5) * 1.7 + 0.16)
        return new Color(0xb9cc86).lerp(new Color(0x47822c), Math.min(1, vein * 1.5)).multiplyScalar(0.86 + 0.2 * relief(x * 60 + i, z * 60))
      })
    }
    leaf.position.set(bx + Math.cos(a) * 0.15, 0.125 + (i % 3) * 0.014, bz + Math.sin(a) * 0.15)
    leaf.rotation.set(-0.25 - random() * 0.3, Math.PI / 2 - a, 0, 'YXZ')
    object.add(leaf)
  }
  // 名札。枠の付いた板に、カピバラの絵と説明
  addMesh(object, roundedBox([0.72, 0.46, 0.035], 0.012), library.material('wood', 0xc89868), [0.52, 0.27, -0.25], [-0.12, -0.15, 0])
  addMesh(object, new PlaneGeometry(0.66, 0.4), printed(createPicture(768, 465, 15, (ctx, w) => {
    ctx.fillStyle = '#f4eed8'
    ctx.fillRect(0, 0, w, 465)
    ctx.fillStyle = '#5c7a3c'
    ctx.fillRect(0, 0, w, 16)
    ctx.fillRect(0, 449, w, 16)
    ctx.fillStyle = '#3c2a18'
    center(ctx, 104)
    ctx.fillText('カピバラ', w / 2, 88)
    center(ctx, 48, 800)
    ctx.textAlign = 'left'
    ctx.fillText('ネズミの仲間', 408, 240, 330)
    ctx.fillText('南アメリカ', 408, 320, 330)
    ctx.fillStyle = '#6f8a48'
    ctx.beginPath()
    ctx.ellipse(210, 400, 180, 20, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#8c6238'
    ctx.beginPath()
    ctx.ellipse(180, 300, 126, 76, 0, 0, Math.PI * 2)
    ctx.fill()
    for (const x of [96, 140, 224, 262]) ctx.fillRect(x, 340, 26, 58)
    ctx.beginPath()
    ctx.roundRect(252, 206, 124, 82, 32)
    ctx.arc(276, 208, 15, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#2a1c10'
    ctx.beginPath()
    ctx.arc(314, 232, 7, 0, Math.PI * 2)
    ctx.ellipse(367, 240, 8, 12, 0, 0, Math.PI * 2)
    ctx.fill()
  })), [0.517, 0.273, -0.23], [-0.12, -0.15, 0])
  return { place: '市立動物園の飼育場', object, views: tableViews(0.95, [-0.25, 0.16, 0.05], 0.2), lighting: tableLight(14) }
}

/** 線路脇の信号機。 */
function createSignal(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(60, 0.2, 90, 2), library.material('gravel', 0x8a867e), [0, -0.1, -25])
  const rail = library.material('paintedMetal', 0xa8a09a, 0.85)
  const sleeper = library.material('concrete', 0x8c8a84)
  for (const x of [1.0, 2.07]) addMesh(object, worldBox(0.07, 0.15, 80), rail, [x, 0.14, -25])
  for (let z = 6; z > -50; z -= 0.65) addMesh(object, worldBox(1.9, 0.12, 0.22), sleeper, [1.53, 0.02, z])
  const post = createSignalPost(library)
  post.position.x = -0.5
  object.add(post)
  const black = brush(0.85)
  addMesh(object, roundedBox([0.7, 1.1, 0.45], 0.02), library.material('paintedMetal', 0xb4b8b4, 0.2), [-1.5, 0.6, -0.4])
  addMesh(object, worldBox(0.8, 0.1, 0.55), sleeper, [-1.5, 0.05, -0.4])
  black(object, worldBox(0.006, 0.96, 0.006), 0x5a5e5c, [-1.5, 0.6, -0.173])
  for (const s of [-1, 1]) black(object, roundedBox([0.02, 0.1, 0.02], 0.005), 0x3a3e40, [-1.5 + s * 0.05, 0.64, -0.168])
  for (const [x, z, h] of [[-4, -7, 7], [6, -10, 8], [-7, -14, 9]] as const) {
    const tree = createBareTree(library, 20 + h, h)
    tree.position.set(x, 0, z)
    object.add(tree)
  }
  return {
    place: '霧ヶ浜線の信号設備',
    object,
    views: [new FieldCamera(36, [1.9, 1.9, 7.4], [-0.4, 3.9, 0], 0.5), new FieldCamera(20, [-1.6, 2.6, 5.6], [-0.5, 4.15, 0.1], 0.4)],
    lighting: { key: { at: [-3, 5, 8], to: [-0.5, 2.5, 0], intensity: 260, tint: 0xe4ecff, angle: 0.65 }, fill: { at: [-0.5, 4.2, 1], intensity: 1.2, tint: 0x40e898 }, sky: 1.3, backdrop: 0x121824, fog: 0.03 },
  }
}

/** 交換用の電球。 */
function createBulbs(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xb4946c), 0x9ca09c)
  const metal = brush(0.3, 0.6)
  const resin = brush(0.4)
  // 樹脂の胴から、乳白色の球がなだらかに膨らむ
  const outline: (readonly [number, number])[] = [[0.047, 0.142], [0.054, 0.149]]
  for (let i = 0; i <= 18; i++) {
    const a = -0.82 + (i / 18) * (Math.PI / 2 + 0.82)
    outline.push([Math.max(0, Math.cos(a) * 0.091), 0.226 + Math.sin(a) * 0.09])
  }
  const globe = turned(outline, 48)
  const thread: (readonly [number, number])[] = [[0, 0], [0.014, 0], [0.018, 0.008], [0.03, 0.016], [0.035, 0.022]]
  for (let i = 0; i < 5; i++) thread.push([0.0405, 0.027 + i * 0.011], [0.0365, 0.0325 + i * 0.011])
  thread.push([0.039, 0.085], [0.039, 0.095])
  const addBulb = (x: number, z: number, lit: Material | null): void => {
    metal(object, turned(thread, 32), (_, y) => new Color(y < 0.012 ? 0x6a5a3a : 0xb8bcbe), [x, 0, z])
    resin(object, turned([[0.041, 0.09], [0.043, 0.094], [0.046, 0.12], [0.05, 0.14], [0.049, 0.146]], 36), 0xb0b0aa, [x, 0, z])
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      resin(object, worldBox(0.002, 0.03, 0.005), 0x94948e, [x + Math.sin(a) * 0.0455, 0.114, z + Math.cos(a) * 0.0455], [0, a, 0])
    }
    if (lit) addMesh(object, globe.clone(), lit, [x, 0, z]).castShadow = false
    else resin(object, globe.clone(), 0xb4b2aa, [x, 0, z])
  }
  for (const [x, z] of [[-0.55, -0.1], [-0.28, 0.12], [0.24, 0.14], [0.02, -0.35]] as const) addBulb(x, z, null)
  // 点灯を確かめる台。強く光らせると、寄ったときに画面が白く飛ぶ
  resin(object, turned([[0, 0], [0.1, 0], [0.102, 0.008], [0.092, 0.024], [0.055, 0.03], [0.05, 0.052], [0.041, 0.054]], 36), 0x1a1b1d)
  resin(object, pipe([[-0.08, 0.012, -0.05], [-0.2, 0.006, -0.16], [-0.16, 0.006, -0.32], [-0.36, 0.006, -0.5]], 0.006, 30, 7), 0x1a1b1d)
  addBulb(0, 0, glow(0xffcf8c, 1.5))
  addMesh(object, roundedBox([0.5, 0.34, 0.36], 0.006, 0.8), library.material('cardboard', 0xb98f5e), [0.72, 0.17, -0.35], [0, -0.2, 0])
  addMesh(object, new PlaneGeometry(0.42, 0.24), printed(createPicture(512, 292, 16, (ctx, w, h) => {
    ctx.fillStyle = '#f2eedd'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#27508c'
    ctx.fillRect(0, 0, w, 14)
    ctx.fillRect(0, h - 14, w, 14)
    ctx.fillStyle = '#2c2c28'
    center(ctx, 66)
    ctx.fillText('街路灯用', w * 0.62, h * 0.36)
    ctx.fillText('電球', w * 0.62, h * 0.68)
    ctx.fillStyle = '#efb63a'
    ctx.beginPath()
    ctx.arc(86, 122, 52, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#6d7276'
    ctx.fillRect(62, 172, 48, 48)
  })), [0.683, 0.18, -0.171], [0, -0.2, 0])
  return {
    place: '交換用の電球',
    object,
    views: tableViews(0.8, [-0.05, 0.16, 0]),
    lighting: { ...tableLight(9), fill: { at: [0, 0.35, 0.35], intensity: 0.4, tint: 0xffdca0 } },
  }
}

/** 居酒屋の卓。 */
function createPub(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x8c5a34), 0x7a5034)
  const random = createRandom(18)
  const relief = createRelief(18)
  const liquid = brush(0.12)
  const matte = brush(0.8)
  const gloss = brush(0.3)
  // 厚いガラスのジョッキ。飲み干した分だけ、透けたガラスが残る
  const glass = createClear(0xc4d0d4, 0.05, 0.5)
  const rim = createClear(0xe6eef0, 0.3, 0.7)
  const handle = createClear(0x9cacb2, 0.16, 0.7)
  for (const [x, z, level] of [[-0.5, 0, 0.17], [-0.16, -0.22, 0.13], [0.2, 0.02, 0.17], [0.62, -0.25, 0.09]] as const) {
    // 縦に面を取った胴なので、面ごとに濃さの違うビール
    const beer = new CylinderGeometry(0.071, 0.067, level, 40, 6)
    liquid(object, beer, (px, py, pz) => new Color(0xe08c06).multiplyScalar(0.82 + 0.3 * Math.abs(Math.sin(Math.atan2(pz, px) * 5)) + 0.7 * py + (relief(px * 420, py * 300 + pz * 420) > 0.62 ? 0.35 : 0)), [x, 0.022 + level / 2, z])
    // 盛り上がって、縁に跡を残す泡
    const head = turned([[0.0715, -0.012], [0.0735, 0], [0.0735, 0.024], [0.066, 0.034], [0.04, 0.039], [0, 0.04]], 32)
    const position = head.getAttribute('position')
    for (let i = 0; i < position.count; i++) if (position.getY(i) > 0.026) position.setY(i, position.getY(i) + 0.005 * relief(position.getX(i) * 70 + x * 9, position.getZ(i) * 70))
    head.computeVertexNormals()
    matte(object, head, (px, py, pz) => new Color(0xf4ecd8).multiplyScalar(0.94 + 0.1 * relief(px * 300, pz * 300 + py * 200)), [x, 0.024 + level, z])
    addMesh(object, new CylinderGeometry(0.08, 0.076, 0.235, 20, 1, true), glass, [x, 0.1175, z]).castShadow = false
    addMesh(object, turned([[0, 0.001], [0.074, 0.001], [0.079, 0.006], [0.078, 0.018], [0.069, 0.021], [0, 0.021]], 32), rim, [x, 0, z]).castShadow = false
    addMesh(object, new TorusGeometry(0.0785, 0.0032, 8, 40), rim, [x, 0.235, z], [Math.PI / 2, 0, 0]).castShadow = false
    addMesh(object, pipe([[x + 0.074, 0.195, z], [x + 0.108, 0.2, z], [x + 0.136, 0.175, z], [x + 0.14, 0.12, z], [x + 0.126, 0.068, z], [x + 0.1, 0.045, z], [x + 0.072, 0.05, z]], 0.0115, 28, 12), handle).castShadow = false
    matte(object, new CylinderGeometry(0.1, 0.1, 0.004, 32), 0xcfc4a6, [x, 0.0015, z])
  }
  // 豆の形に膨らんだ枝豆
  gloss(object, turned([[0, 0.004], [0.075, 0.002], [0.08, 0.008], [0.12, 0.018], [0.165, 0.038], [0.172, 0.04], [0.171, 0.046], [0.16, 0.044], [0.11, 0.026], [0, 0.018]], 48), (px, _, pz) => {
    const r = Math.hypot(px, pz)
    return new Color(r > 0.158 ? 0xb9a878 : r > 0.13 && r < 0.137 ? 0x7f94a8 : 0x28405e)
  }, [0.02, 0, 0.32])
  for (let i = 0; i < 30; i++) {
    const [a, r] = [random() * Math.PI * 2, Math.sqrt(random()) * 0.115]
    const beans = random() < 0.7 ? 3 : 2
    const long = beans * 0.013
    const bend = (random() - 0.5) * 0.014
    const steps = beans * 4 + 1
    const pod = loft(Array.from({ length: steps }, (_, k): Ring => {
      const t = (k / (steps - 1)) * 2 - 1
      const swell = Math.max(0.12, (1 - Math.abs(t) ** 5) * (0.76 + 0.24 * Math.cos(t * Math.PI * beans + (beans % 2 ? 0 : Math.PI))))
      return { center: [bend * t * t, 0, t * long], rx: 0.0125 * swell, rz: 0.0088 * swell }
    }), 0.4, 0, 8)
    const shade = 0.82 + random() * 0.34
    matte(object, pod, (px, _, pz) => new Color(0x6f9c36).lerp(new Color(0x93ae52), 0.5 + 0.5 * relief(px * 160 + i, pz * 160)).multiplyScalar(shade), [0.02 + Math.cos(a) * r, 0.036 + (0.12 - r) * 0.42 * random(), 0.32 + Math.sin(a) * r], [(random() - 0.5) * 0.6, random() * 6, (random() - 0.5) * 0.8])
    if (random() < 0.4) matte(object, new CylinderGeometry(0.0012, 0.0018, 0.012, 5), 0x7a6a3c, [0.02 + Math.cos(a) * r, 0.05, 0.32 + Math.sin(a) * r], [random() * 3, 0, random() * 3])
  }
  // 箸と箸置き・おしぼり・灰色の小皿
  for (const s of [-1, 1]) matte(object, new CylinderGeometry(0.0022, 0.0038, 0.23, 8), 0xb98a54, [0.36, 0.014, 0.35 + s * 0.007], [0, 0.12, Math.PI / 2 + 0.03])
  gloss(object, roundedBox([0.018, 0.01, 0.046], 0.004), 0x4a5c6c, [0.29, 0.005, 0.36])
  matte(object, loft([-1, -0.6, 0, 0.6, 1].map((t): Ring => ({ center: [t * 0.075, 0.018, 0], rx: 0.017, rz: 0.017 })), 0.4, 0.0016, 18), 0xe9e8e2, [-0.3, 0, 0.36], [0, 0.35, 0])
  for (const [i, text] of ['焼き鳥', '枝豆', 'おでん', '熱燗'].entries()) {
    const strip = lettering(128, 128 * text.length, '#f4e8c4', '#2a1a10', [...text])
    addMesh(object, new PlaneGeometry(0.15, 0.15 * text.length), printed(strip), [-0.8 + i * 0.34, 0.95 - text.length * 0.075, -1.235])
  }
  return { place: '市内の居酒屋', object, views: tableViews(0.8, [0.05, 0.1, 0.1]), lighting: tableLight(17, 0xffd8a4) }
}

/** 運行を終えたバス停。 */
function createBusStop(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(30, 0.2, 30, 2.4), library.material('paving', 0x94928c), [0, -0.1, -6])
  addMesh(object, worldBox(30, 7, 0.2, 2.6), library.material('weathered', 0x8c8e8e), [0, 3.4, -4])
  addMesh(object, worldBox(5.4, 2.8, 0.1, 2.5), library.material('shutter', 0xa4b0ae), [-0.6, 1.4, -3.86])
  const steel = library.material('paintedMetal', 0xc0c4c6, 0.5)
  addMesh(object, new CylinderGeometry(0.2, 0.24, 0.12, 36), library.material('concrete', 0x8a8884), [0, 0.06, 0])
  addMesh(object, new CylinderGeometry(0.03, 0.03, 2.5, 20), steel, [0, 1.25, 0])
  const disc = createPicture(512, 512, 1, (ctx, w, h) => {
    ctx.fillStyle = '#f4f4ee'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#1c5a9c'
    ctx.fillRect(0, h * 0.36, w, h * 0.28)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 84px ${JP_FONT}`
    ctx.fillText('バス', w / 2, h * 0.2)
    ctx.fillStyle = '#ffffff'
    ctx.fillText('駅前通り', w / 2, h * 0.51, w * 0.86)
    ctx.fillStyle = '#1c5a9c'
    ctx.font = `800 56px ${JP_FONT}`
    ctx.fillText('西都市営', w / 2, h * 0.79)
  })
  addMesh(object, worldBox(0.62, 0.62, 0.04), steel, [0, 2.3, 0.03])
  addMesh(object, new PlaneGeometry(0.58, 0.58), printed(disc), [0, 2.3, 0.055])
  addMesh(object, worldBox(0.5, 0.7, 0.04), steel, [0, 1.45, 0.03])
  const table = lettering(512, 740, '#fbfbf6', '#20262c', ['時刻表', '21　05 35', '22　05 35', '23　20', '最終 23:20'])
  addMesh(object, new PlaneGeometry(0.46, 0.66), printed(table), [0, 1.45, 0.055])
  addMesh(object, worldBox(1.7, 0.06, 0.4, 1), library.material('wood', 0x9c7450), [-1.5, 0.45, -0.7])
  for (const x of [-2.2, -0.8]) addMesh(object, worldBox(0.07, 0.45, 0.36), steel, [x, 0.22, -0.7])
  return {
    place: '西都市 駅前のバス乗り場',
    object,
    views: [new FieldCamera(36, [1.5, 1.6, 4.8], [-0.2, 2.1, 0], 0.5), new FieldCamera(24, [-0.8, 1.7, 3.4], [0, 2.2, 0], 0.35, 0.1)],
    lighting: { key: { at: [-2, 4.6, 3.6], to: [0, 1.2, -0.5], intensity: 30, tint: 0xffe2b8, angle: 0.7 }, fill: { at: [2.6, 1.5, 2.4], intensity: 2, tint: 0xc4d6ff }, sky: 1, backdrop: 0x11151d, fog: 0.02 },
  }
}

/** 福引きの抽選器と、玉の受け皿。 */
function createLottery(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('cloth', 0xa8262a), 0xc4a47c)
  // 自然な木肌の胴と、濃い色の枠。暗すぎると、壁と見分けがつかない
  const wood = library.material('wood', 0xffe0ae)
  const dark = library.material('wood', 0xd89a62)
  const metal = brush(0.3, 0.6)
  const matte = brush(0.6)
  const [cx, cy, cz] = [-0.2, 0.42, -0.1]
  addMesh(object, new CylinderGeometry(0.25, 0.25, 0.24, 8), wood, [cx, cy, cz], [Math.PI / 2, Math.PI / 8, 0])
  for (const s of [-1, 1]) {
    addMesh(object, new CylinderGeometry(0.262, 0.262, 0.02, 8), dark, [cx, cy, cz + s * 0.13], [Math.PI / 2, Math.PI / 8, 0])
    addMesh(object, new CylinderGeometry(0.2, 0.2, 0.012, 8), wood, [cx, cy, cz + s * 0.139], [Math.PI / 2, Math.PI / 8, 0])
    for (const k of [-1, 1]) addMesh(object, roundedBox([0.04, 0.46, 0.03], 0.006, 0.4, true), dark, [cx + k * 0.1, 0.21, cz + s * 0.18], [0, 0, k * 0.42])
    addMesh(object, roundedBox([0.24, 0.035, 0.028], 0.006, 0.4), dark, [cx, 0.17, cz + s * 0.18])
    metal(object, turned([[0.036, 0], [0.036, 0.006], [0.022, 0.012], [0.02, 0.03], [0, 0.032]], 28), 0xb89a50, [cx, cy, cz + s * 0.145], [s > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0])
  }
  // 稜線を留める真鍮の帯と釘、玉の出る口
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8
    metal(object, roundedBox([0.03, 0.006, 0.262], 0.002), 0xb89a50, [cx + Math.cos(a) * 0.255, cy + Math.sin(a) * 0.255, cz], [0, 0, a - Math.PI / 2])
    metal(object, new SphereGeometry(0.0055, 8, 6), 0xd0b468, [cx + Math.cos(a) * 0.238, cy + Math.sin(a) * 0.238, cz + 0.142])
  }
  metal(object, turned([[0.03, 0], [0.03, 0.02], [0.022, 0.022], [0.021, 0.004]], 24), 0xb89a50, [cx + 0.225, cy - 0.09, cz + 0.02], [0, 0, -Math.PI / 2 - 0.35])
  matte(object, new CircleGeometry(0.021, 20), 0x120c08, [cx + 0.238, cy - 0.095, cz + 0.02], [0, Math.PI / 2, 0])
  addMesh(object, roundedBox([0.62, 0.03, 0.46], 0.008, 0.5), dark, [cx, 0.015, cz])
  // 握りの付いた回し手
  metal(object, roundedBox([0.19, 0.026, 0.014], 0.006), 0xb8bcbe, [-0.115, 0.42, 0.17])
  metal(object, new CylinderGeometry(0.02, 0.02, 0.024, 20), 0xb8bcbe, [cx, 0.42, 0.168], [Math.PI / 2, 0, 0])
  matte(object, turned([[0.006, 0], [0.014, 0.004], [0.017, 0.03], [0.019, 0.06], [0.016, 0.084], [0.008, 0.092], [0, 0.093]], 24), 0xb01818, [-0.03, 0.42, 0.176], [Math.PI / 2, 0, 0])
  // 緋毛氈を敷いた受け皿と玉
  addMesh(object, roundedBox([0.37, 0.018, 0.25], 0.005, 0.5), wood, [0.42, 0.009, 0.12])
  matte(object, worldBox(0.345, 0.004, 0.225), 0x7c1a20, [0.42, 0.02, 0.12])
  for (const s of [-1, 1]) {
    addMesh(object, roundedBox([0.38, 0.05, 0.014], 0.004, 0.5), wood, [0.42, 0.027, 0.12 + s * 0.12])
    addMesh(object, roundedBox([0.014, 0.05, 0.25], 0.004, 0.5), wood, [0.42 + s * 0.183, 0.027, 0.12])
  }
  const gloss = brush(0.22)
  for (const [i, tint] of [0xefeee6, 0xefeee6, 0xc41f1f, 0xefeee6, 0x2458b0, 0xefeee6, 0x2c8a3c].entries()) gloss(object, new SphereGeometry(0.024, 22, 14), tint, [0.31 + (i % 4) * 0.07, 0.046, 0.07 + Math.floor(i / 4) * 0.08 + (i % 2) * 0.02])
  addMesh(object, new PlaneGeometry(0.62, 0.34), printed(createPicture(768, 421, 19, (ctx, w, h) => {
    ctx.fillStyle = '#fff6d8'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = i % 2 ? '#c01818' : '#f6efe0'
      ctx.fillRect((i * w) / 26, 0, w / 26 + 1, 34)
      ctx.fillRect((i * w) / 26, h - 34, w / 26 + 1, 34)
    }
    ctx.fillStyle = '#c01818'
    center(ctx, 104)
    ctx.fillText('歳末', w / 2, h * 0.32)
    center(ctx, 128)
    ctx.fillText('大福引き', w / 2, h * 0.66)
  })), [0.5, 0.62, -1.23])
  return { place: '商店街の福引き会場', object, views: [new FieldCamera(32, [0.4, 0.95, 2.4], [0.08, 0.38, 0], 0.25), new FieldCamera(26, [0.45, 0.75, 1.7], [-0.16, 0.4, 0], 0.15, 0.1)], lighting: tableLight(15, 0xffe8c4) }
}

/** 道路工事の保安用品。 */
function createRoadGear(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(24, 0.2, 24, 2.4), library.material('asphalt', 0x9a9da2), [0, -0.1, -5])
  addMesh(object, worldBox(24, 3.2, 0.2, 2.6), library.material('weathered', 0x868a8c), [0, 1.6, -3])
  for (const [x, z] of [[-1.1, -0.2], [-0.55, -1.1], [1.15, -0.7], [1.75, -1.5]] as const) {
    const cone = createTrafficCone(library)
    cone.position.set(x, 0, z)
    object.add(cone)
  }
  const steel = library.material('paintedMetal', 0xc4c8ca, 0.5)
  addMesh(object, worldBox(0.72, 1.2, 0.03), steel, [0.2, 0.75, 0], [-0.12, 0, 0])
  addMesh(object, new PlaneGeometry(0.68, 1.16), printed(lettering(512, 873, '#f4c81c', '#16181a', ['工事中', '安全第一', 'ご協力を', 'お願いします'])), [0.2, 0.752, 0.018], [-0.12, 0, 0])
  for (const x of [-0.12, 0.52]) addRod(object, [x, 1.2, -0.1], [x, 0, -0.5], 0.015, steel)
  const shell = plain(0xf2f2ec, 0.3)
  for (const [x, z] of [[-0.45, 0.35], [-0.02, 0.62]] as const) {
    addMesh(object, new SphereGeometry(0.14, 36, 20, 0, Math.PI * 2, 0, Math.PI / 2), shell, [x, 0.02, z]).scale.set(1, 1.05, 1.2)
    addMesh(object, new CylinderGeometry(0.15, 0.155, 0.018, 40), shell, [x, 0.02, z + 0.02]).scale.z = 1.25
    addMesh(object, worldBox(0.03, 0.03, 0.24), plain(0x2c7a44, 0.4), [x, 0.155, z])
  }
  return {
    place: '道路工事の保安用品',
    object,
    views: [new FieldCamera(36, [1.1, 1.3, 4.3], [0.15, 0.68, -0.1], 0.4), new FieldCamera(26, [-1.1, 0.9, 3], [-0.05, 0.48, 0.1], 0.25, 0.12)],
    lighting: { key: { at: [-2, 4, 3.6], to: [0, 0.4, 0], intensity: 34, tint: 0xfff0d4, angle: 0.65 }, fill: { at: [2.4, 1.5, 2], intensity: 2, tint: 0xffc880 }, sky: 0.9, backdrop: 0x0e1218, fog: 0.02 },
  }
}

/** 天文台のドームの外観。 */
function createObservatory(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const wall = library.material('weathered', 0xc4c6c4)
  const shell = library.material('paintedMetal', 0xc8ced2, 0.4)
  addMesh(object, worldBox(160, 0.2, 90, 2.4), library.material('soil', 0x5c6650), [0, -0.1, 0])
  addMesh(object, worldBox(7, 0.06, 26, 2.4), library.material('paving', 0x94928c), [0, 0.02, 12])
  addMesh(object, worldBox(18, 4, 8, 3), wall, [5, 2, -4])
  addMesh(object, worldBox(18.5, 0.3, 8.5, 3), wall, [5, 4.05, -4])
  addMesh(object, new CylinderGeometry(4.2, 4.2, 6.4, 64), wall, [-3, 3.2, -3])
  addMesh(object, new CylinderGeometry(4.45, 4.45, 0.4, 64), shell, [-3, 6.5, -3])
  addMesh(object, new SphereGeometry(4.2, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2), shell, [-3, 6.7, -3])
  // 閉じた天窓の扉と、その両側のレール
  addMesh(object, new SphereGeometry(4.27, 12, 32, Math.PI / 2 - 0.16, 0.32, 0.05, Math.PI / 2 - 0.1), library.material('paintedMetal', 0x8c959c, 0.5), [-3, 6.7, -3])
  // ドームの板の継ぎ目と、裾のひさし・点検用の通路の手すり
  const seam = library.material('paintedMetal', 0x9aa2a8, 0.5)
  for (let i = 0; i < 18; i++) addMesh(object, new TorusGeometry(4.205, 0.022, 5, 24, Math.PI / 2), seam, [-3, 6.7, -3], [0, (i / 18) * Math.PI * 2 + 0.17, 0])
  for (const [r, y] of [[3.65, 2.1], [2.1, 3.64]] as const) addMesh(object, new TorusGeometry(r, 0.022, 5, 64), seam, [-3, 6.7 + y, -3], [Math.PI / 2, 0, 0])
  for (const y of [7.05, 7.4]) addMesh(object, new TorusGeometry(4.75, 0.025, 6, 72), seam, [-3, y, -3], [Math.PI / 2, 0, 0])
  addMesh(object, new CylinderGeometry(4.8, 4.8, 0.08, 64), seam, [-3, 6.68, -3])
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2
    addMesh(object, worldBox(0.04, 0.72, 0.04), seam, [-3 + Math.cos(a) * 4.75, 7.04, -3 + Math.sin(a) * 4.75])
  }
  const metal = library.material('paintedMetal', 0x4c5458, 0.6)
  const windows = createWindows()
  for (const [i, x] of [3, 5.2, 7.4, 9.6, 11.8].entries()) {
    addMesh(object, pane(1.5, 1.3, x < 8, (i * 0.37) % 1), windows, [x, 2.1, 0.02])
    for (const s of [-1, 1]) {
      addMesh(object, worldBox(0.07, 1.4, 0.14), metal, [x + s * 0.76, 2.1, 0.06])
      addMesh(object, worldBox(1.58, 0.07, 0.14), metal, [x, 2.1 + s * 0.67, 0.06])
    }
    addMesh(object, worldBox(0.05, 1.3, 0.06), metal, [x, 2.1, 0.04])
  }
  addMesh(object, new PlaneGeometry(1.5, 2.2), createLobby(), [-3, 1.1, 1.24])
  for (const x of [-3.78, -3, -2.22]) addMesh(object, worldBox(0.07, 2.3, 0.1), metal, [x, 1.15, 1.26])
  addMesh(object, worldBox(1.6, 0.08, 0.1), metal, [-3, 2.22, 1.26])
  addMesh(object, worldBox(2.6, 0.12, 1.3), metal, [-3, 2.42, 1.8])
  addMesh(object, worldBox(3.4, 0.7, 0.15), metal, [-3, 2.9, 1.25])
  addMesh(object, new PlaneGeometry(3.2, 0.6), glow(0xffffff, 0.6, lettering(1024, 192, '#20262c', '#f4f2ea', ['市立天文台'])), [-3, 2.9, 1.34])
  for (const [x, z, h] of [[-12, -2, 8], [-9.5, 5, 7], [13, 4, 8]] as const) {
    const tree = createBareTree(library, 40 + h + x, h)
    tree.position.set(x, 0, z)
    object.add(tree)
  }
  return {
    place: '市立天文台 外観',
    object,
    views: [new FieldCamera(40, [6, 2, 27], [-1.5, 5.4, 0], 0.6), new FieldCamera(28, [-8, 1.8, 21], [-3, 5.6, -1], 0.5)],
    lighting: { key: { at: [-14, 12, 20], to: [-1, 4, -2], intensity: 560, tint: 0xdce6ff, angle: 0.7 }, fill: { at: [-3, 2.2, 4], intensity: 10, tint: 0xffdca8 }, sky: 1.2, backdrop: 0x0c1322, fog: 0.006 },
  }
}

/** 交換用の直管形LED。1本だけ点けてある。 */
function createLedTubes(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('paintedMetal', 0xb4b8b6), 0xb8bcba)
  const white = plain(0xeef0ee, 0.35)
  const metal = library.material('paintedMetal', 0xb0b4b6, 0.9)
  const addTube = (y: number, z: number, material: Material): void => {
    addMesh(object, new CylinderGeometry(0.018, 0.018, 1.2, 24), material, [-0.1, y, z], [0, 0, Math.PI / 2])
    for (const s of [-1, 1]) {
      addMesh(object, new CylinderGeometry(0.019, 0.019, 0.035, 24), metal, [-0.1 + s * 0.6, y, z], [0, 0, Math.PI / 2])
      for (const d of [-0.007, 0.007]) addMesh(object, new CylinderGeometry(0.002, 0.002, 0.018, 8), metal, [-0.1 + s * 0.625, y, z + d], [0, 0, Math.PI / 2])
    }
  }
  for (const z of [0.12, 0.18, 0.24, 0.3]) addTube(0.018, z, white)
  addMesh(object, worldBox(1.3, 0.05, 0.13), white, [-0.1, 0.025, -0.16])
  for (const x of [-0.74, 0.54]) addMesh(object, worldBox(0.03, 0.07, 0.05), white, [x, 0.08, -0.16])
  addTube(0.088, -0.16, glow(0xeef6ff, 1.1))
  addMesh(object, worldBox(1, 0.22, 0.24, 0.8), library.material('cardboard', 0xb98f5e), [0.02, 0.11, -0.55])
  addMesh(object, new PlaneGeometry(0.62, 0.14), printed(lettering(768, 173, '#f4f0e0', '#1c4a8c', ['省エネ LED照明'])), [0.02, 0.12, -0.428])
  return { place: '省エネ型のLED照明', object, views: tableViews(0.8, [-0.35, 0.06, 0]), lighting: { ...tableLight(6, 0xf0f4ff), fill: { at: [-0.1, 0.45, 0.3], intensity: 0.12, tint: 0xe8f2ff } } }
}

/** 地面の箱に収まった水道メーターと元栓。 */
function createWaterMeter(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const ground = library.material('concrete', 0x9a9892)
  const frame = plain(0x2c4c78, 0.5)
  addMesh(object, worldBox(8, 0.1, 4, 1.6), ground, [0, -0.05, -2.17])
  addMesh(object, worldBox(8, 0.1, 4, 1.6), ground, [0, -0.05, 2.17])
  for (const s of [-1, 1]) addMesh(object, worldBox(4, 0.1, 0.34, 1.6), ground, [s * 2.29, -0.05, 0])
  addMesh(object, worldBox(0.58, 0.02, 0.34, 0.8), library.material('soil', 0x6c5c4a), [0, -0.2, 0])
  for (const s of [-1, 1]) {
    addMesh(object, worldBox(0.6, 0.2, 0.02), frame, [0, -0.09, s * 0.17])
    addMesh(object, worldBox(0.02, 0.2, 0.34), frame, [s * 0.29, -0.09, 0])
  }
  addMesh(object, worldBox(0.6, 0.36, 0.02), frame, [0, 0.17, -0.24], [-0.25, 0, 0])
  addMesh(object, new PlaneGeometry(0.44, 0.13), printed(lettering(768, 227, '#2c4c78', '#f0f2f0', ['水道メーター'])), [0, 0.19, -0.226], [-0.25, 0, 0])
  const brass = library.material('paintedMetal', 0xb89048, 0.85)
  addMesh(object, new CylinderGeometry(0.022, 0.022, 0.56, 24), library.material('paintedMetal', 0xa8acae, 0.8), [0, -0.11, 0], [0, 0, Math.PI / 2])
  addMesh(object, new CylinderGeometry(0.085, 0.075, 0.09, 40), brass, [0.06, -0.08, 0])
  for (const x of [-0.05, 0.17]) addMesh(object, new CylinderGeometry(0.034, 0.034, 0.04, 6), brass, [x, -0.11, 0], [0, 0, Math.PI / 2])
  const dial = createPicture(384, 384, 1, (ctx, w, h) => {
    ctx.fillStyle = '#f6f6f0'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#14181c'
    ctx.fillRect(70, 130, 244, 72)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `800 56px ${JP_FONT}`
    ctx.fillText('㎥', w / 2, 90)
    ctx.fillStyle = '#ffffff'
    ctx.fillText('0 2 4 8', w / 2, 168)
    ctx.fillStyle = '#c02020'
    ctx.beginPath()
    ctx.arc(w / 2, 265, 26, 0, Math.PI * 2)
    ctx.fill()
  })
  addMesh(object, new CircleGeometry(0.074, 48), printed(dial), [0.06, -0.033, 0], [-Math.PI / 2, 0, 0])
  addMesh(object, new TorusGeometry(0.079, 0.007, 12, 48), brass, [0.06, -0.034, 0], [Math.PI / 2, 0, 0])
  addMesh(object, new CylinderGeometry(0.03, 0.03, 0.07, 24), brass, [-0.17, -0.09, 0])
  addMesh(object, worldBox(0.11, 0.016, 0.026), plain(0x2468b8, 0.4), [-0.17, -0.045, 0], [0, 0.5, 0])
  return {
    place: '水道メーターと元栓',
    object,
    views: [new FieldCamera(28, [0.35, 1.25, 1.15], [0, 0, -0.04], 0.2), new FieldCamera(22, [-0.22, 0.85, 0.55], [0, -0.05, 0], 0.12, 0.08)],
    lighting: { key: { at: [-0.7, 2.4, 1.2], to: [0, 0, 0], intensity: 9, tint: 0xf0f0ff, angle: 0.5 }, fill: { at: [0.8, 0.9, 1], intensity: 0.8, tint: 0xffe0b8 }, sky: 1, backdrop: 0x10141c },
  }
}

/** 見回りの懐中電灯・腕章・配るチラシ。 */
function createPatrolGear(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xb89468), 0xb4b0a0)
  const resin = brush(0.4)
  const metal = brush(0.25, 0.6)
  const matte = brush(0.85)
  const lens = glow(0xfff2cc, 0.5)
  for (const [x, z, turn] of [[-0.42, 0.16, 1.2], [-0.4, -0.12, 1.45]] as const) {
    const torch = new Group()
    // 握りの溝・首・縁の張り出した頭
    const profile: (readonly [number, number])[] = [[0, -0.2], [0.019, -0.2], [0.024, -0.194], [0.0245, -0.18]]
    for (let i = 0; i < 8; i++) profile.push([0.0245, -0.17 + i * 0.012], [0.0225, -0.166 + i * 0.012], [0.0225, -0.162 + i * 0.012])
    profile.push([0.0245, -0.07], [0.024, -0.02], [0.028, 0.0], [0.043, 0.035], [0.0465, 0.045], [0.0465, 0.062], [0.043, 0.066], [0.04, 0.064])
    resin(torch, turned(profile, 32), 0x1b1d20, [0, 0.0465, 0], [Math.PI / 2, 0, 0])
    metal(torch, turned([[0.04, 0.062], [0.03, 0.05], [0.014, 0.036], [0, 0.034]], 32), 0xd8dcde, [0, 0.0465, 0], [Math.PI / 2, 0, 0])
    addMesh(torch, new SphereGeometry(0.0125, 16, 10), lens, [0, 0.0465, 0.046]).castShadow = false
    resin(torch, roundedBox([0.016, 0.01, 0.032], 0.004), 0xb8201c, [0, 0.072, -0.045])
    matte(torch, pipe([[0, 0.046, -0.2], [0.03, 0.03, -0.235], [0.06, 0.006, -0.26], [0.03, 0.005, -0.31], [-0.02, 0.005, -0.29], [-0.01, 0.03, -0.23], [0, 0.044, -0.2]], 0.0035, 36, 6), 0x24272a)
    torch.position.set(x, 0, z)
    torch.rotation.y = turn
    object.add(torch)
  }
  // 腕章。布を巻いた輪に、白い縁と反射の帯、留めるピン
  const [bx, bz] = [0.06, -0.05]
  const cloth = printed(createPicture(1024, 256, 24, (ctx, w, h) => {
    ctx.fillStyle = '#d9681a'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#f0ece0'
    ctx.fillRect(0, 12, w, 12)
    ctx.fillRect(0, h - 24, w, 12)
    ctx.strokeStyle = 'rgba(90, 36, 6, 0.5)'
    ctx.setLineDash([9, 7])
    ctx.lineWidth = 3
    for (const y of [32, h - 32]) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
      ctx.stroke()
    }
    ctx.fillStyle = '#ffffff'
    center(ctx, 132)
    ctx.fillText('防犯', w / 2, h * 0.52)
  }))
  const relief = createRelief(24)
  for (const inner of [false, true]) {
    addMesh(object, sheet(56, 6, [1, 1], 1, (u, v) => {
      const a = (inner ? 1 - u : u) * Math.PI * 2 + Math.PI
      const r = 0.095 + 0.004 * relief(Math.cos(a) * 3 + 5, Math.sin(a) * 3 + v * 1.6) - 0.004 * Math.abs(v - 0.5) - (inner ? 0.0016 : 0)
      return [bx + Math.sin(a) * r * 1.08, 0.002 + v * 0.15 + 0.004 * relief(Math.cos(a) * 2, Math.sin(a) * 2), bz + Math.cos(a) * r * 0.94]
    }), inner ? library.material('cloth', 0xa85a20) : cloth)
  }
  for (const y of [0.04, 0.12]) metal(object, pipe([[bx + 0.1035, y - 0.012, bz + 0.012], [bx + 0.108, y, bz + 0.012], [bx + 0.1035, y + 0.012, bz + 0.012]], 0.0012, 8, 5), 0xc8ccce)
  // 笛と紐
  metal(object, roundedBox([0.045, 0.014, 0.014], 0.005), 0xc8ccce, [0.02, 0.011, 0.19], [0, 0.5, 0])
  metal(object, new CylinderGeometry(0.0125, 0.0125, 0.014, 20), 0xc8ccce, [0.043, 0.0125, 0.178], [Math.PI / 2, 0, 0.5])
  matte(object, pipe([[0, 0.01, 0.2], [-0.05, 0.004, 0.23], [-0.1, 0.004, 0.19], [-0.07, 0.004, 0.12], [0, 0.004, 0.13], [0.02, 0.004, 0.24]], 0.0028, 40, 6), 0x2c4c8c)
  const flyer = printed(createPicture(512, 700, 25, (ctx, w, h) => {
    ctx.fillStyle = '#faf2cc'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#20407c'
    ctx.fillRect(0, 0, w, 112)
    ctx.fillStyle = '#ffffff'
    center(ctx, 66)
    ctx.fillText('町内会', w / 2, 60)
    // 灯る門灯の絵
    ctx.fillStyle = '#f0c84c'
    ctx.beginPath()
    ctx.arc(w / 2, 216, 72, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#3a4450'
    ctx.fillRect(w / 2 - 34, 164, 68, 12)
    ctx.fillRect(w / 2 - 10, 268, 20, 60)
    ctx.fillStyle = '#fff8dc'
    ctx.fillRect(w / 2 - 28, 176, 56, 92)
    ctx.fillStyle = '#20407c'
    center(ctx, 72)
    for (const [i, line] of ['門灯の', '点灯に', 'ご協力を'].entries()) ctx.fillText(line, w / 2, 392 + i * 96)
  }))
  for (let i = 0; i < 6; i++) matte(object, worldBox(0.3, 0.004, 0.41), i % 2 ? 0xf2efe4 : 0xe6e2d4, [0.4, 0.003 + i * 0.005, 0.06], [0, 0.1 + (i % 3) * 0.03, 0])
  // いちばん上の1枚は、角が少し浮く
  addMesh(object, sheet(10, 10, [1, 1], 1, (u, v) => {
    const [px, pz] = [(u - 0.5) * 0.29, (0.5 - v) * 0.4]
    const [c, s] = [Math.cos(0.12), Math.sin(0.12)]
    return [0.4 + px * c + pz * s, 0.0335 + 0.02 * Math.max(0, u + (1 - v) - 1.45) ** 1.5, 0.06 - px * s + pz * c]
  }), flyer)
  return { place: '見回りの道具', object, views: tableViews(0.75, [0.05, 0.06, 0.02], 0), lighting: tableLight(13) }
}

/** 段ボール箱を積んだ倉庫の棚。 */
function createCartons(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const random = createRandom(88)
  addMesh(object, worldBox(16, 0.1, 12, 2.4), library.material('concrete', 0x84847e), [0, -0.05, 0])
  addMesh(object, worldBox(16, 6, 0.1, 2.6), library.material('concrete', 0x8c8f90), [0, 3, -2.4])
  const steel = library.material('paintedMetal', 0x2c5c94, 0.5)
  const beam = library.material('paintedMetal', 0xd87424, 0.4)
  const cards = [0xb98f5e, 0xa87e50, 0xc49c6c].map((tint) => library.material('cloth', tint))
  const tape = plain(0xd8c08c, 0.4)
  for (const x of [-3.9, -1.3, 1.3, 3.9]) for (const z of [-2, -0.9]) addMesh(object, worldBox(0.09, 3.6, 0.09), steel, [x, 1.8, z])
  for (const y of [0.18, 1.36, 2.54]) {
    addMesh(object, worldBox(7.8, 0.04, 1.1, 1.4), library.material('wood', 0xb89c74), [0, y, -1.45])
    for (const z of [-2, -0.9]) addMesh(object, worldBox(7.8, 0.1, 0.05), beam, [0, y - 0.05, z])
    for (let i = 0; i < 12; i++) {
      const [w, h] = [0.5, 0.34 + random() * 0.4]
      const x = -3.55 + i * 0.645
      if (Math.abs(Math.abs(x) - 1.3) < 0.2) continue
      addMesh(object, worldBox(w, h, 0.7, 0.9), cards[i % 3], [x, y + 0.02 + h / 2, -1.35])
      addMesh(object, worldBox(0.07, h * 0.4, 0.004), tape, [x, y + 0.02 + h * 0.8, -0.998])
    }
  }
  return {
    place: '倉庫の荷物',
    object,
    views: [new FieldCamera(40, [2.4, 1.7, 4.6], [-0.2, 1.65, -1.2], 0.5), new FieldCamera(28, [-1.8, 1.6, 2.6], [0, 1.6, -1.1], 0.4, 0.1)],
    lighting: { key: { at: [-2.4, 5, 4], to: [0, 1.4, -1.4], intensity: 46, tint: 0xfff0d4, angle: 0.75 }, fill: { at: [2.6, 2, 2], intensity: 3, tint: 0xd0e0ff }, sky: 0.9, backdrop: 0x101214 },
  }
}

/** 毛糸の帽子・マフラー・ミトンと水筒。 */
function createWinterWear(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xa07c58), 0xa8a49c)
  const navy = library.material('knit', 0x4c6494)
  const red = library.material('knit', 0xc44840)
  const cream = library.material('knit', 0xf0e4cc)
  const random = createRandom(27)
  const relief = createRelief(27)
  // 編み地は、1枚の絵に16目。1目がおよそ6mmになるよう貼る
  const dome = turned([[0.162, 0.05], [0.174, 0.08], [0.176, 0.12], [0.165, 0.165], [0.135, 0.208], [0.09, 0.238], [0.04, 0.252], [0, 0.254]], 48)
  const position = dome.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const r = 1 + 0.035 * relief(x * 11 + 4, z * 11 + y * 9)
    position.setXYZ(i, x * r, y + 0.006 * relief(x * 9, z * 9), z * r)
  }
  dome.computeVertexNormals()
  addMesh(object, tileUv(dome, 11, 3), navy, [-0.5, 0, -0.12])
  // 折り返したゴム編みの縁
  const cuff = turned([[0.15, 0.002], [0.178, 0.002], [0.186, 0.014], [0.188, 0.04], [0.184, 0.066], [0.172, 0.074], [0.158, 0.07]], 144)
  const ribs = cuff.getAttribute('position')
  for (let i = 0; i < ribs.count; i++) {
    const [x, z] = [ribs.getX(i), ribs.getZ(i)]
    const r = 1 + 0.014 * Math.sin(Math.atan2(z, x) * 48)
    ribs.setXYZ(i, x * r, ribs.getY(i), z * r)
  }
  cuff.computeVertexNormals()
  addMesh(object, tileUv(cuff, 12, 1), cream, [-0.5, 0, -0.12])
  // 毛糸を束ねた玉
  const yarn = brush(0.95)
  const ball = new SphereGeometry(0.036, 14, 10)
  yarn(object, growFur(ball, 900, 0.03, (at) => at.clone().add(new Vector3((random() - 0.5) * 0.08, (random() - 0.5) * 0.08, (random() - 0.5) * 0.08)), random, 0.0016), 0xeee2cc, [-0.5, 0.275, -0.12])
  yarn(object, new SphereGeometry(0.048, 16, 12), 0xc9bda6, [-0.5, 0.275, -0.12])
  // 四つに畳んだマフラー。折り目は丸く、重みで少し撓む
  for (let i = 0; i < 4; i++) {
    const y = 0.024 + i * 0.046
    const half = 0.262 - i * 0.004
    const fold = sheet(24, 30, [0.53, 0.47], 0.1, (u, v) => {
      const a = -v * Math.PI * 2
      const [c, s] = [Math.cos(a), Math.sin(a)]
      const px = (u - 0.5) * 2 * half * (1 - 0.02 * Math.abs(s))
      const edge = Math.min(1, Math.min(u, 1 - u) * 14 + 0.25) ** 0.5
      const drape = 0.006 * relief(px * 9 + i * 3, c * 1.6) - (i * 0.004 + 0.002) * Math.abs(u * 2 - 1) ** 3
      return [px + 0.02, Math.max(0.002, y + Math.sign(s) * Math.abs(s) ** 0.6 * 0.0245 * edge + drape), -0.14 - Math.sign(c) * Math.abs(c) ** 0.6 * 0.115]
    })
    addMesh(object, fold, i % 2 ? cream : red)
  }
  // 縁から垂れる、撚った房
  for (let i = 0; i < 15; i++) {
    const x = -0.21 + i * 0.033
    yarn(object, pipe([[x, 0.02, -0.03], [x + (random() - 0.5) * 0.008, 0.012, 0], [x + (random() - 0.5) * 0.02, 0.005, 0.035], [x + (random() - 0.5) * 0.03, 0.005, 0.062]], 0.0052, 10, 6), 0xa83a34)
  }
  // ミトン。親指の分かれた手の形と、縁のゴム編み
  for (const [x, z, s] of [[-0.12, 0.26, 1], [0.16, 0.29, -1]] as const) {
    const mitten = new Group()
    const slab = (px: number, pz: number, rx: number, rz: number, y = 0.026): Ring => ({ center: [px, y, pz], rx, rz })
    addMesh(mitten, tileUv(loft([slab(0, -0.108, 0.004, 0.004), slab(0, -0.1, 0.034, 0.013), slab(0, -0.07, 0.056, 0.021), slab(0, -0.02, 0.063, 0.025), slab(0, 0.03, 0.06, 0.025), slab(0, 0.075, 0.048, 0.022)], 0.1, 0, 28), 1, 1), navy)
    addMesh(mitten, loft([slab(s * 0.092, -0.024, 0.003, 0.003), slab(s * 0.088, -0.016, 0.017, 0.013), slab(s * 0.075, 0.012, 0.021, 0.017), slab(s * 0.05, 0.045, 0.024, 0.019)], 0.1, 0, 18), navy)
    const band = loft([slab(0, 0.068, 0.046, 0.021), slab(0, 0.074, 0.052, 0.025), slab(0, 0.115, 0.053, 0.026), slab(0, 0.135, 0.05, 0.024), slab(0, 0.137, 0.042, 0.018)], 0.1, 0, 72)
    addMesh(mitten, band, cream)
    mitten.position.set(x, 0, z)
    mitten.rotation.y = s * -0.25
    object.add(mitten)
  }
  // 水筒。塗装した胴・金属の輪・蓋を兼ねたコップ
  const metal = brush(0.3, 0.6)
  const paint = brush(0.45)
  paint(object, turned([[0, 0.002], [0.05, 0.002], [0.0545, 0.008], [0.0555, 0.03], [0.0555, 0.235], [0.053, 0.255], [0.045, 0.275]], 44), (_, y) => new Color(y < 0.028 ? 0x1f2528 : 0x54756a), [0.55, 0, -0.1])
  metal(object, turned([[0.0475, 0.268], [0.0475, 0.284], [0.044, 0.288]], 44), 0xc0c4c6, [0.55, 0, -0.1])
  paint(object, turned([[0.0465, 0.286], [0.0478, 0.29], [0.0462, 0.352], [0.043, 0.364], [0.036, 0.368], [0, 0.369]], 44), 0x23292d, [0.55, 0, -0.1])
  paint(object, pipe([[0.596, 0.34, -0.1], [0.622, 0.338, -0.1], [0.628, 0.315, -0.1], [0.598, 0.3, -0.1]], 0.005, 14, 7), 0x23292d)
  return { place: '冬の防寒用品', object, views: tableViews(0.82, [-0.06, 0.08, 0], 0.03), lighting: tableLight(15, 0xfff0dc) }
}

/** 観測用の百葉箱。 */
function createInstrumentShelter(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(60, 0.2, 60, 2.4), library.material('soil', 0x6c7c4c), [0, -0.1, -10])
  const white = plain(0xe4e6e2, 0.6)
  for (const x of [-0.42, 0.42]) for (const z of [-0.3, 0.3]) addMesh(object, worldBox(0.07, 1.9, 0.07), white, [x, 0.95, z])
  for (const y of [1.08, 1.86]) addMesh(object, worldBox(0.98, 0.07, 0.74), white, [0, y, 0])
  for (const x of [-0.45, 0, 0.45]) addMesh(object, worldBox(0.06, 0.8, 0.06), white, [x, 1.47, 0.34])
  addMesh(object, worldBox(0.84, 0.74, 0.02), plain(0x6c7274, 0.9), [0, 1.47, 0.26])
  for (let y = 1.15; y < 1.82; y += 0.058) {
    addMesh(object, worldBox(0.86, 0.01, 0.07), white, [0, y, 0.315], [0.65, 0, 0])
    for (const s of [-1, 1]) addMesh(object, worldBox(0.07, 0.01, 0.6), white, [s * 0.45, y, 0], [0, 0, s * -0.65])
  }
  for (const s of [-1, 1]) addMesh(object, worldBox(0.68, 0.04, 1), white, [s * 0.29, 2.0, 0], [0, 0, s * -0.32])
  addMesh(object, new CylinderGeometry(0.018, 0.018, 0.02, 20), library.material('paintedMetal', 0xb0a068, 0.8), [0.06, 1.47, 0.38], [Math.PI / 2, 0, 0])
  // 風速計の柱
  const steel = library.material('paintedMetal', 0xb0b4b6, 0.6)
  addMesh(object, new CylinderGeometry(0.03, 0.035, 3, 20), steel, [-1.7, 1.5, -1])
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4
    addRod(object, [-1.7, 3.02, -1], [-1.7 + Math.cos(a) * 0.22, 3.02, -1 + Math.sin(a) * 0.22], 0.008, steel)
    addMesh(object, new SphereGeometry(0.055, 20, 14), steel, [-1.7 + Math.cos(a) * 0.24, 3.02, -1 + Math.sin(a) * 0.24])
  }
  const fence = library.material('paintedMetal', 0x8c9694, 0.4)
  for (let x = -7; x <= 7; x += 1) addMesh(object, worldBox(0.05, 1.1, 0.05), fence, [x, 0.55, -4])
  for (const y of [0.35, 0.95]) addMesh(object, worldBox(14, 0.05, 0.04), fence, [0, y, -4])
  for (const [x, z, h] of [[-5, -8, 7], [5, -9, 8]] as const) {
    const tree = createBareTree(library, 60 + h, h)
    tree.position.set(x, 0, z)
    object.add(tree)
  }
  return {
    place: '気象観測の百葉箱',
    object,
    views: [new FieldCamera(36, [1.7, 1.5, 4.8], [-0.35, 1.6, 0], 0.4), new FieldCamera(24, [-1.3, 1.6, 3.2], [0, 1.55, 0.2], 0.3, 0.1)],
    lighting: { key: { at: [-2.6, 4.4, 5], to: [-0.2, 1.2, 0], intensity: 40, tint: 0xf0f2ff, angle: 0.65 }, fill: { at: [2.4, 1.4, 2.4], intensity: 1.6, tint: 0xc8d8ff }, sky: 1.1, backdrop: 0x111927, fog: 0.03 },
  }
}

/** 終電後の案内表示と点字ブロック。 */
function createDepartureBoard(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(16, 0.1, 10, 2.2), library.material('concrete', 0x9c9e9c), [0, -0.05, 0])
  addMesh(object, worldBox(16, 4, 0.1, 1.2), library.material('interior', 0xb8bcbc), [0, 1.9, -2.2])
  addMesh(object, worldBox(12, 0.012, 0.4, 0.4), library.material('tactile'), [0, 0.006, 0.2])
  // 表示部を囲む縁と、天井から吊る金具
  const metal = brush(0.5, 0.3)
  const casing = 0x23282d
  metal(object, roundedBox([2.92, 0.9, 0.18], 0.03), casing, [0, 2.25, -0.41])
  for (const s of [-1, 1]) {
    metal(object, roundedBox([2.92, 0.055, 0.05], 0.012), casing, [0, 2.25 + s * 0.4225, -0.3])
    metal(object, roundedBox([0.065, 0.9, 0.05], 0.012), casing, [s * 1.4275, 2.25, -0.3])
    metal(object, new CylinderGeometry(0.028, 0.028, 1.2, 16), 0x4a5056, [s * 1.1, 3.2, -0.4])
    metal(object, roundedBox([0.2, 0.05, 0.14], 0.012), 0x4a5056, [s * 1.1, 2.72, -0.4])
    for (const y of [1.88, 2.62]) metal(object, new CylinderGeometry(0.009, 0.009, 0.006, 12), 0x7a8084, [s * 1.4275, y, -0.274], [Math.PI / 2, 0, 0])
  }
  const board = createPicture(1280, 352, 1, (ctx, w, h) => {
    ctx.fillStyle = '#05070a'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#12406e'
    ctx.fillRect(0, 0, w, 100)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.fillStyle = '#c4ccd2'
    ctx.font = `800 58px ${JP_FONT}`
    ctx.fillText('中央駅　のりば案内', w / 2, 53)
    ctx.fillStyle = '#ffb840'
    ctx.font = `800 82px ${JP_FONT}`
    ctx.fillText('本日の運転は終了しました', w / 2, 232, w * 0.92)
  })
  addMesh(object, new PlaneGeometry(2.76, 0.76), screen(board, 0.85), [0, 2.25, -0.29])
  const bench = createPlatformBench(library)
  bench.position.set(-0.38, 0, -1.68)
  object.add(bench)
  return {
    place: '中央駅の案内表示',
    object,
    views: [new FieldCamera(40, [1.5, 1.6, 4.6], [-0.1, 1.8, -0.6], 0.5), new FieldCamera(28, [-1.3, 1.5, 4.2], [0, 2.32, -0.4], 0.35, 0.1)],
    lighting: { key: { at: [-1.5, 3.8, 3.4], to: [0, 0.6, -0.8], intensity: 24, tint: 0xe8f2ff, angle: 0.8 }, fill: { at: [1.8, 2.4, 1.4], intensity: 2.5, tint: 0xdcecff }, sky: 1.1, backdrop: 0x0c1016 },
  }
}

/** 外壁に付いた防犯カメラ。 */
function createSecurityCamera(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(8, 5, 0.1, 1.6), library.material('weathered', 0xb0aca2), [0, 0, -0.5])
  const shell = plain(0xe4e6e4, 0.35)
  const dark = plain(0x101214, 0.3)
  addMesh(object, worldBox(0.16, 0.2, 0.04), shell, [0.1, 0.02, -0.43])
  addRod(object, [0.1, 0.02, -0.42], [0.1, 0.02, -0.18], 0.018, shell)
  addMesh(object, new SphereGeometry(0.034, 24, 16), shell, [0.1, 0.03, -0.17])
  const body = new Group()
  addMesh(body, worldBox(0.12, 0.11, 0.34), shell, [0, 0, 0])
  addMesh(body, worldBox(0.145, 0.012, 0.42), shell, [0, 0.066, 0.03])
  addMesh(body, worldBox(0.108, 0.098, 0.006), dark, [0, 0, 0.171])
  addMesh(body, new CylinderGeometry(0.034, 0.034, 0.02, 40), library.material('paintedMetal', 0x5c6266, 0.7), [0, 0, 0.18], [Math.PI / 2, 0, 0])
  addMesh(body, new CylinderGeometry(0.026, 0.026, 0.004, 40), plain(0x14204a, 0.06, 0.3), [0, 0, 0.192], [Math.PI / 2, 0, 0])
  body.position.set(0.06, 0.1, -0.04)
  body.rotation.set(0.28, 0.32, 0, 'YXZ')
  object.add(body)
  addMesh(object, new CylinderGeometry(0.012, 0.012, 2.4, 14), plain(0x8c8c88, 0.6), [0.1, 1.3, -0.43])
  addMesh(object, worldBox(0.46, 0.3, 0.015), plain(0xf0c418, 0.5), [-0.42, -0.28, -0.44])
  addMesh(object, new PlaneGeometry(0.44, 0.28), printed(lettering(512, 326, '#f4c81c', '#16181a', ['防犯カメラ', '作動中'])), [-0.42, -0.28, -0.43])
  return {
    place: '市内の防犯カメラ',
    object,
    views: [new FieldCamera(30, [0.7, -0.35, 1.9], [-0.12, -0.06, -0.2], 0.25), new FieldCamera(24, [-0.35, -0.2, 1.25], [0.06, 0.06, -0.05], 0.18, 0.1)],
    lighting: { key: { at: [-1.2, 1.8, 2], to: [0, 0, -0.2], intensity: 10, tint: 0xfff0d8, angle: 0.55 }, fill: { at: [1.2, -0.4, 1.4], intensity: 0.8, tint: 0xc0d4ff }, sky: 0.9, backdrop: 0x10141c },
  }
}

/** 台の上に置くモニター。 */
function addMonitor(library: SurfaceLibrary, parent: Group, x: number, turn: number, picture: Texture): void {
  const shell = library.material('paintedMetal', 0x1c1f22, 0.3)
  const monitor = new Group()
  addMesh(monitor, worldBox(0.62, 0.38, 0.03), shell, [0, 0.36, 0])
  addMesh(monitor, new PlaneGeometry(0.59, 0.35), glow(0xffffff, 0.75, picture), [0, 0.36, 0.017])
  addMesh(monitor, worldBox(0.05, 0.2, 0.03), shell, [0, 0.1, -0.03])
  addMesh(monitor, worldBox(0.24, 0.012, 0.17), shell, [0, 0.006, -0.01])
  monitor.position.set(x, 0, -0.2)
  monitor.rotation.y = turn
  parent.add(monitor)
}

function addKeyboard(library: SurfaceLibrary, parent: Group, x: number): void {
  addMesh(parent, worldBox(0.42, 0.018, 0.14), library.material('paintedMetal', 0x2a2d30, 0.3), [x, 0.009, 0.18])
  const cap = plain(0x4c5054, 0.6)
  for (let i = 0; i < 48; i++) addMesh(parent, worldBox(0.026, 0.008, 0.024), cap, [x - 0.182 + (i % 12) * 0.033, 0.02, 0.134 + Math.floor(i / 12) * 0.031])
}

/** 折れ線だけのグラフ画面。wave は上下の揺れ幅。 */
function chart(seed: number, title: string, note: string, line: string, wave: number): Texture {
  return createPicture(944, 560, seed, (ctx, w, h, random) => {
    ctx.fillStyle = '#071018'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#1e3444'
    ctx.lineWidth = 3
    for (let y = 150; y < h - 30; y += 74) {
      ctx.beginPath()
      ctx.moveTo(40, y)
      ctx.lineTo(w - 40, y)
      ctx.stroke()
    }
    ctx.strokeStyle = line
    ctx.lineWidth = 9
    ctx.lineJoin = 'round'
    ctx.beginPath()
    for (let i = 0; i <= 40; i++) {
      const [x, y] = [40 + (i / 40) * (w - 80), 340 + Math.sin(i * 0.5 + seed) * wave * 0.5 + (random() - 0.5) * wave]
      if (i) ctx.lineTo(x, y)
      else ctx.moveTo(x, y)
    }
    ctx.stroke()
    ctx.textBaseline = 'middle'
    ctx.font = `800 58px ${JP_FONT}`
    ctx.fillStyle = '#eef4f8'
    ctx.textAlign = 'left'
    ctx.fillText(title, 40, 70)
    ctx.textAlign = 'right'
    ctx.fillStyle = line
    ctx.fillText(note, w - 40, 70)
  })
}

const deskLight: Lighting = { ...tableLight(9, 0xe8f0ff), fill: { at: [0, 0.5, 0.5], intensity: 0.5, tint: 0xa8d0ff }, sky: 0.8 }

/** 水位の情報を見る市の端末。 */
function createWaterMonitor(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xb0a08c), 0x9ca4a4)
  addMonitor(library, object, -0.12, 0.08, chart(4, '北川の水位', '平常', '#48b8f0', 12))
  addKeyboard(library, object, -0.12)
  addMesh(object, new CylinderGeometry(0.04, 0.036, 0.09, 32), plain(0xe8e4d8, 0.3), [0.3, 0.045, 0.12])
  addMesh(object, new TorusGeometry(0.026, 0.006, 10, 24), plain(0xe8e4d8, 0.3), [0.345, 0.048, 0.12])
  const files = [0x2c5c94, 0x3c7c54, 0xa84430].map((tint) => plain(tint, 0.6))
  for (let i = 0; i < 3; i++) addMesh(object, worldBox(0.06, 0.32, 0.24), files[i], [0.42 + i * 0.066, 0.16, -0.32])
  return { place: '市の水位情報システム', object, views: [new FieldCamera(30, [0.35, 0.65, 2], [-0.02, 0.33, -0.1], 0.25), new FieldCamera(26, [-0.35, 0.5, 1.45], [-0.12, 0.36, -0.2], 0.15, 0.1)], lighting: deskLight }
}

/** 炭火の台に並ぶ焼き鳥。 */
function createYakitori(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x7c5434), 0x7a5034)
  const relief = createRelief(29)
  const matte = brush(0.75)
  const glazed = brush(0.34)
  object.add(createSkewerGrill().object)
  // たれの壺と刷毛
  glazed(object, turned([[0, 0.002], [0.05, 0.002], [0.066, 0.02], [0.074, 0.06], [0.068, 0.1], [0.06, 0.112], [0.065, 0.122], [0.062, 0.128], [0.055, 0.12], [0.056, 0.106], [0, 0.106]], 36), (px, py, pz) => (Math.hypot(px, pz) < 0.057 && py > 0.1 ? new Color(0x2a1208) : new Color(0x5a3420).lerp(new Color(0x1f140e), py > 0.085 + 0.012 * relief(px * 30, pz * 30) ? 0.7 : 0)), [0.8, 0, 0.12])
  matte(object, new CylinderGeometry(0.006, 0.0075, 0.2, 10), 0xb98f5a, [0.835, 0.17, 0.12], [0, 0, -0.45])
  return { place: '繁華街の焼き鳥店', object, views: tableViews(0.8, [-0.1, 0.16, 0]), lighting: { ...tableLight(13, 0xffdcb0), fill: { at: [0, 0.5, 0.6], intensity: 0.4, tint: 0xffb070 } } }
}

/** 営業を終えた店のシャッターと張り紙。 */
function createClosedShop(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(20, 0.2, 12, 2.4), library.material('paving', 0x8e8c86), [0, -0.1, 2])
  addMesh(object, worldBox(20, 5, 0.2, 2.6), library.material('weathered', 0x9c968a), [0, 2.5, -0.2])
  addMesh(object, worldBox(3.8, 2.5, 0.06, 2.5), library.material('shutter', 0xb0b8b4), [0, 1.25, -0.08])
  const trim = library.material('paintedMetal', 0x5c6468, 0.5)
  for (const s of [-1, 1]) addMesh(object, worldBox(0.12, 2.6, 0.14), trim, [s * 1.94, 1.3, -0.06])
  addMesh(object, worldBox(4, 0.3, 0.2), trim, [0, 2.65, -0.04])
  addMesh(object, new PlaneGeometry(3.4, 0.55), printed(lettering(1280, 207, '#7a2c24', '#f8ecd0', ['和菓子 ふじ屋'])), [0, 3.2, -0.08])
  addMesh(object, new PlaneGeometry(0.72, 0.5), printed(lettering(768, 533, '#fcfaf0', '#24282c', ['本日の営業は', '終了しました'])), [0, 1.5, -0.03])
  const pot = library.material('concrete', 0xa87c5c)
  const leaf = library.material('soil', 0x5c8450)
  for (const x of [-1.6, 1.6]) {
    addMesh(object, new CylinderGeometry(0.2, 0.15, 0.34, 32), pot, [x, 0.17, 0.3])
    for (const [dx, y, r] of [[0, 0.5, 0.22], [0.09, 0.68, 0.15], [-0.08, 0.7, 0.14]] as const) addMesh(object, new SphereGeometry(r, 20, 14), leaf, [x + dx, y, 0.3])
  }
  return {
    place: '駅前通りの商店',
    object,
    views: [new FieldCamera(42, [1.6, 1.6, 5.8], [-0.1, 2.1, 0], 0.5), new FieldCamera(26, [-1.1, 1.5, 3.2], [0, 1.5, 0], 0.35, 0.1)],
    lighting: { key: { at: [-2.2, 4.6, 4], to: [0, 1.3, 0], intensity: 34, tint: 0xffe2b8, angle: 0.7 }, fill: { at: [2.4, 1.6, 2.4], intensity: 1.8, tint: 0xc4d6ff }, sky: 0.9, backdrop: 0x11151d },
  }
}

/** 市場関係者の机。 */
function createTradingDesk(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x8c7660), 0x6c7680)
  addMonitor(library, object, -0.42, 0.22, chart(11, '株価', '小動き', '#f0b840', 34))
  addMonitor(library, object, 0.24, -0.12, chart(17, '為替', '小動き', '#58d890', 26))
  addKeyboard(library, object, -0.1)
  const phone = plain(0x24282c, 0.4)
  addMesh(object, worldBox(0.19, 0.05, 0.2), phone, [0.62, 0.03, 0.14], [0.16, -0.2, 0])
  addMesh(object, new CapsuleGeometry(0.022, 0.15, 8, 20), phone, [0.565, 0.085, 0.14], [Math.PI / 2, 0, 0.2])
  for (let i = 0; i < 12; i++) addMesh(object, worldBox(0.018, 0.008, 0.016), plain(0xc8ccd0, 0.6), [0.625 + (i % 3) * 0.028, 0.066 - Math.floor(i / 3) * 0.004, 0.1 + Math.floor(i / 3) * 0.028])
  return { place: '証券会社の端末', object, views: [new FieldCamera(30, [0.35, 0.7, 2.5], [-0.02, 0.35, -0.1], 0.25), new FieldCamera(26, [-0.1, 0.5, 1.5], [0.2, 0.36, -0.2], 0.15, 0.1)], lighting: deskLight }
}

/** 図書館の自習席。 */
function createStudyRoom(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const wood = library.material('wood', 0xc09868)
  const panel = library.material('wood', 0xa88050)
  addMesh(object, worldBox(12, 0.1, 8, 2), library.material('carpet', 0x6c7468), [0, -0.05, 0])
  addMesh(object, worldBox(12, 4, 0.1, 2.4), library.material('interior', 0xccc6b8), [0, 1.9, -1.2])
  addMesh(object, roundedBox([5.4, 0.04, 0.7], 0.008, 1.4), wood, [0, 0.72, -0.4])
  addMesh(object, worldBox(5.4, 0.5, 0.03, 1.4), panel, [0, 0.99, -0.74])
  const steel = library.material('paintedMetal', 0x4c5458, 0.6)
  const seat = library.material('cloth', 0x3c6478)
  const enamel = brush(0.32)
  const matte = brush(0.8)
  // 背もたれは、背中に沿ってゆるく曲がる
  const curve = new Shape()
  curve.absarc(0, -0.62, 0.66, Math.PI / 2 - 0.31, Math.PI / 2 + 0.31, false)
  curve.absarc(0, -0.62, 0.625, Math.PI / 2 + 0.31, Math.PI / 2 - 0.31, true)
  const random = createRandom(46)
  for (let x = -2.7; x <= 2.7; x += 1.08) {
    addMesh(object, roundedBox([0.03, 0.5, 0.66], 0.008, 1.4), panel, [x, 0.99, -0.42])
    addMesh(object, worldBox(0.05, 0.7, 0.6), steel, [x, 0.35, -0.4])
  }
  for (let i = 0; i < 5; i++) {
    const x = -2.16 + i * 1.08
    addMesh(object, new CylinderGeometry(0.07, 0.075, 0.015, 32), steel, [x - 0.3, 0.75, -0.6])
    addMesh(object, new CylinderGeometry(0.009, 0.009, 0.32, 14), steel, [x - 0.3, 0.91, -0.6])
    // 笠は、内側を白く塗った厚みのある形
    enamel(object, turned([[0.093, -0.045], [0.096, -0.042], [0.082, -0.005], [0.058, 0.032], [0.034, 0.05], [0.014, 0.056], [0.013, 0.068], [0, 0.069]], 36), 0x24553d, [x - 0.3, 1.09, -0.57], [-0.2, 0, 0])
    enamel(object, turned([[0.03, 0.046], [0.054, 0.028], [0.078, -0.007], [0.092, -0.045]], 36), 0xe4dcc4, [x - 0.3, 1.09, -0.57], [-0.2, 0, 0])
    addRod(object, [x - 0.25, 1.06, -0.55], [x - 0.25, 0.98, -0.55], 0.0014, steel, 5)
    addMesh(object, new SphereGeometry(0.032, 20, 14), glow(0xffe8bc, 3), [x - 0.3, 1.07, -0.565]).castShadow = false
    if (i % 2 === 0) {
      // 表紙・丸い背・頁の束に分けた本
      for (let k = 0; k < 3; k++) {
        const book = new Group()
        const [w, d, tone] = [0.17 - k * 0.008, 0.235 - k * 0.012, [0x7a2020, 0x23405f, 0xa89668][k]]
        for (const y of [-0.0125, 0.0125]) matte(book, roundedBox([w, 0.0025, d], 0.001), tone, [0, y, 0])
        matte(book, new CylinderGeometry(0.0137, 0.0137, d, 14, 1, false, Math.PI, Math.PI), tone, [-w / 2, 0, 0], [Math.PI / 2, 0, 0])
        for (let sheet = 0; sheet < 6; sheet++) matte(book, worldBox(w - 0.008, 0.0036, d - 0.01), sheet % 2 ? 0xd9cfb4 : 0xc8bd9f, [-0.002, -0.0093 + sheet * 0.0037, 0])
        book.position.set(x + 0.15, 0.755 + k * 0.0277, -0.5)
        book.rotation.y = random() * 0.4
        object.add(book)
      }
    } else {
      // 開いたノートと鉛筆
      for (const s of [-1, 1]) matte(object, roundedBox([0.148, 0.006, 0.21], 0.002), 0xd8d4c6, [x + 0.1 + s * 0.075, 0.744, -0.4], [0, 0, s * 0.03])
      for (let k = 0; k < 9; k++) for (const s of [-1, 1]) matte(object, worldBox(0.12, 0.0004, 0.0012), 0x8a9098, [x + 0.1 + s * 0.075, 0.7475, -0.485 + k * 0.021], [0, 0, s * 0.03])
      matte(object, new CylinderGeometry(0.0036, 0.0036, 0.16, 6), 0x2f5a3c, [x + 0.2, 0.7535, -0.36], [Math.PI / 2, 0.5, 0])
    }
    addMesh(object, roundedBox([0.42, 0.055, 0.4], 0.024), seat, [x, 0.445, 0.35])
    addMesh(object, new ExtrudeGeometry(curve, { depth: 0.27, bevelSize: 0.009, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 16 }), seat, [x, 0.6, 0.6], [-Math.PI / 2, 0, Math.PI])
    // 前後の脚は、1本の管を曲げたもの
    for (const s of [-1, 1]) {
      addMesh(object, pipe([[x + s * 0.19, 0, 0.17], [x + s * 0.185, 0.2, 0.185], [x + s * 0.18, 0.395, 0.21], [x + s * 0.18, 0.412, 0.3], [x + s * 0.18, 0.415, 0.48], [x + s * 0.178, 0.5, 0.545], [x + s * 0.17, 0.8, 0.575]], 0.0115, 36, 9), steel)
      addMesh(object, pipe([[x + s * 0.18, 0.41, 0.42], [x + s * 0.185, 0.2, 0.52], [x + s * 0.19, 0, 0.56]], 0.0115, 12, 9), steel)
    }
  }
  return {
    place: '市立図書館の自習室',
    object,
    views: [new FieldCamera(38, [2.6, 1.9, 3.2], [-0.2, 0.85, -0.3], 0.45), new FieldCamera(28, [-0.9, 1.5, 1.5], [-0.1, 0.92, -0.5], 0.3, 0.1)],
    lighting: { key: { at: [-1.6, 3.8, 2.8], to: [0, 0.6, -0.2], intensity: 24, tint: 0xfff0d8, angle: 0.8 }, fill: { at: [0.4, 1.6, 0.6], intensity: 1.4, tint: 0xffe0b0 }, sky: 1, backdrop: 0x14110d },
  }
}

/** 図書館の返却ポスト。 */
function createReturnPost(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(20, 0.2, 12, 2), library.material('paving', 0x9a968e), [0, -0.1, 2])
  addMesh(object, worldBox(20, 5, 0.2, 1.8), library.material('plaster', 0xa88c74), [0, 2.4, -0.7])
  const relief = createRelief(47)
  const paint = brush(0.45)
  const steel = brush(0.35, 0.6)
  const dark = brush(0.9)
  const green = (x: number, y: number, z: number): Color => new Color(0x245a45).multiplyScalar(1 - 0.35 * Math.max(0, -0.3 - y) + 0.05 * relief(x * 7, y * 5 + z * 7))
  paint(object, roundedBox([0.78, 1.14, 0.6], 0.03), green, [0, 0.67, 0])
  paint(object, roundedBox([0.86, 0.055, 0.7], 0.02), 0x2a6750, [0, 1.262, 0.01])
  dark(object, roundedBox([0.7, 0.12, 0.5], 0.01), 0x1d2123, [0, 0.06, 0])
  // 投函口。縁取りの奥に暗い口があり、上に雨よけが張り出す
  for (const s of [-1, 1]) {
    steel(object, roundedBox([0.58, 0.03, 0.03], 0.008), 0xa0a5a7, [0, 1.02 + s * 0.055, 0.306])
    steel(object, roundedBox([0.03, 0.14, 0.03], 0.008), 0xa0a5a7, [s * 0.275, 1.02, 0.306])
    paint(object, sheet(1, 4, [1, 1], 1, (u, v) => [s * 0.302, 1.135 - v * (0.028 + u * 0.05), 0.298 + u * 0.1]), 0x1f4d3b)
  }
  dark(object, worldBox(0.54, 0.09, 0.004), 0x050606, [0, 1.02, 0.301])
  steel(object, worldBox(0.52, 0.05, 0.004), 0x54595b, [0, 1.043, 0.306], [0.35, 0, 0])
  paint(object, roundedBox([0.62, 0.012, 0.125], 0.005), 0x2a6750, [0, 1.123, 0.356], [0.32, 0, 0])
  const label = createPicture(768, 333, 47, (ctx, w, h) => {
    ctx.fillStyle = '#ece8da'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#1c4a38'
    ctx.lineWidth = 7
    ctx.strokeRect(14, 14, w - 28, h - 28)
    ctx.fillStyle = '#1c4a38'
    center(ctx, 96)
    ctx.fillText('本の返却口', w * 0.63, h * 0.35, w * 0.62)
    center(ctx, 62, 800)
    ctx.fillText('休館日もどうぞ', w * 0.63, h * 0.72, w * 0.6)
    // 開いた本の印
    ctx.lineWidth = 9
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(122, 118)
      ctx.quadraticCurveTo(122 + s * 38, 94, 122 + s * 76, 112)
      ctx.lineTo(122 + s * 76, 212)
      ctx.quadraticCurveTo(122 + s * 38, 194, 122, 218)
      ctx.closePath()
      ctx.stroke()
    }
  })
  paint(object, roundedBox([0.62, 0.28, 0.012], 0.004), 0x1f4d3b, [0, 0.78, 0.303])
  addMesh(object, new PlaneGeometry(0.6, 0.26), printed(label), [0, 0.78, 0.3105])
  // 取り出し用の扉。合わせ目・蝶番・取っ手・鍵穴
  for (const x of [-0.33, 0.33]) dark(object, worldBox(0.005, 0.44, 0.004), 0x0e2a20, [x, 0.38, 0.2995])
  for (const y of [0.16, 0.6]) dark(object, worldBox(0.665, 0.005, 0.004), 0x0e2a20, [0, y, 0.2995])
  for (const y of [0.24, 0.52]) steel(object, new CylinderGeometry(0.011, 0.011, 0.07, 14), 0x7c8284, [-0.345, y, 0.304])
  steel(object, new CylinderGeometry(0.02, 0.02, 0.014, 24), 0xa0a5a7, [0.27, 0.44, 0.305], [Math.PI / 2, 0, 0])
  dark(object, worldBox(0.004, 0.014, 0.003), 0x08090a, [0.27, 0.44, 0.3125])
  steel(object, pipe([[0.27, 0.3, 0.3], [0.27, 0.305, 0.335], [0.27, 0.345, 0.338], [0.27, 0.385, 0.335], [0.27, 0.39, 0.3]], 0.007, 24, 8), 0xa0a5a7)
  addMesh(object, roundedBox([1.5, 0.4, 0.45], 0.03, 1.4), library.material('concrete', 0x8c8a84), [1.5, 0.2, -0.3])
  // 近くに映る植え込みなので、葉を1枚ずつ生やす
  const random = createRandom(48)
  for (let i = 0; i < 4; i++) {
    const at: Vec3 = [0.95 + i * 0.36, 0.55, -0.3]
    dark(object, trimmedBush(relief, 0.23, at[0], at[2]), 0x0d1a10, at)
    const flutter = (): number => (random() - 0.5) * 0.7
    for (let k = 0; k < 4; k++) {
      const tone = [0x2c4a2a, 0x36562f, 0x416334, 0x26402a][k]
      dark(object, growFur(trimmedBush(relief, 0.23, at[0], at[2]), 420, 0.055, (p) => p.clone().normalize().multiplyScalar(0.5).add(new Vector3(flutter(), flutter(), flutter())), random, 0.013), tone, at)
    }
  }
  return {
    place: '市立図書館の返却ポスト',
    object,
    views: [new FieldCamera(34, [1.4, 1.5, 4], [-0.2, 0.98, 0], 0.4), new FieldCamera(24, [-0.8, 1.35, 2.4], [0, 0.92, 0.25], 0.25, 0.1)],
    lighting: { key: { at: [-1.8, 3.6, 3.4], to: [0, 0.8, 0], intensity: 24, tint: 0xffecd0, angle: 0.65 }, fill: { at: [2, 1.2, 2], intensity: 1.4, tint: 0xc8d8ff }, sky: 0.9, backdrop: 0x10151c },
  }
}

/** 給油所の灯油の給油機。 */
function createFuelPump(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(24, 0.2, 16, 2.4), library.material('concrete', 0x8c8e8c), [0, -0.1, 0])
  addMesh(object, worldBox(24, 6, 0.2, 2.6), library.material('weathered', 0xa8aaa6), [0, 3, -3])
  addMesh(object, worldBox(24, 0.5, 0.05), plain(0xc42c20, 0.5), [0, 3.1, -2.87])
  addMesh(object, roundedBox([2.6, 0.16, 1.1], 0.03, 1.4), library.material('concrete', 0xc0c0ba), [0, 0.08, 0])
  const paint = brush(0.42)
  const rubber = brush(0.75)
  const metal = brush(0.35, 0.6)
  // 車が乗り上げないよう、縁を黄色と黒に塗った島
  for (let i = 0; i < 13; i++) rubber(object, worldBox(0.2, 0.1, 0.006), i % 2 ? 0x1c1d1e : 0xc89a1c, [-1.2 + i * 0.2, 0.08, 0.551])
  // 本体。下の方ほど、跳ねた泥で汚れる
  const relief = createRelief(41)
  paint(object, roundedBox([0.86, 1.7, 0.5], 0.035), (x, y, z) => new Color(0xd6d9d6).multiplyScalar(1 - 0.25 * Math.max(0, -0.55 - y) - 0.03 * relief(x * 6, y * 3 + z * 6)), [0, 1.05, 0])
  rubber(object, roundedBox([0.8, 0.08, 0.45], 0.01), 0x26292b, [0, 0.2, 0])
  paint(object, roundedBox([0.92, 0.32, 0.56], 0.045), 0x2458a4, [0, 2.03, 0])
  paint(object, worldBox(0.862, 0.05, 0.502), 0x2458a4, [0, 1.3, 0])
  addMesh(object, new PlaneGeometry(0.78, 0.25), printed(lettering(768, 246, '#2458a4', '#eef0ee', ['灯油'])), [0, 2.03, 0.2815])
  // 奥まった表示部と、縁取り・選ぶボタン
  for (const s of [-1, 1]) {
    rubber(object, roundedBox([0.7, 0.035, 0.05], 0.01), 0x24282b, [0, 1.6 + s * 0.175, 0.262])
    rubber(object, roundedBox([0.035, 0.38, 0.05], 0.01), 0x24282b, [s * 0.335, 1.6, 0.262])
  }
  const panel = createPicture(768, 384, 41, (ctx, w, h) => {
    ctx.fillStyle = '#0a1511'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#2c4438'
    ctx.lineWidth = 4
    ctx.strokeRect(26, 118, w - 52, h - 144)
    ctx.fillStyle = '#93b8a2'
    center(ctx, 58, 700)
    ctx.fillText('給油量', w / 2, 66)
    // 消えている桁も、うっすら見える
    center(ctx, 176)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#12241b'
    ctx.fillText('88', w * 0.42, 242)
    ctx.fillStyle = '#a4ecbc'
    ctx.fillText('0.00', w * 0.76, 242)
    ctx.font = `800 84px ${JP_FONT}`
    ctx.fillText('L', w * 0.89, 268)
  })
  addMesh(object, new PlaneGeometry(0.64, 0.32), screen(panel, 0.5), [0, 1.6, 0.2525]).castShadow = false
  for (const [i, tone] of [0x2f7a4c, 0xc4c8c6, 0xa83028].entries()) {
    rubber(object, new CylinderGeometry(0.031, 0.033, 0.012, 24), 0x26292b, [-0.27 + i * 0.1, 1.2, 0.255], [Math.PI / 2, 0, 0])
    paint(object, new CylinderGeometry(0.023, 0.025, 0.022, 24), tone, [-0.27 + i * 0.1, 1.2, 0.262], [Math.PI / 2, 0, 0])
  }
  // 点検用の扉の合わせ目・錠・通気口
  for (const x of [-0.375, 0.375]) rubber(object, worldBox(0.004, 0.72, 0.004), 0x6c7072, [x, 0.72, 0.2495])
  for (const y of [0.36, 1.08]) rubber(object, worldBox(0.754, 0.004, 0.004), 0x6c7072, [0, y, 0.2495])
  metal(object, new CylinderGeometry(0.016, 0.016, 0.012, 20), 0xa4a8aa, [-0.33, 0.95, 0.254], [Math.PI / 2, 0, 0])
  for (let i = 0; i < 5; i++) rubber(object, worldBox(0.22, 0.008, 0.004), 0x3a3e40, [0, 0.41 + i * 0.022, 0.2505])
  addMesh(object, new PlaneGeometry(0.34, 0.2), printed(lettering(512, 301, '#f0ece0', '#b01c1c', ['火気厳禁'])), [-0.16, 0.7, 0.252])
  // ノズルの受けと、握りの付いたノズル
  rubber(object, roundedBox([0.17, 0.34, 0.07], 0.018), 0x1c1f21, [0.26, 1.08, 0.27])
  metal(object, roundedBox([0.1, 0.02, 0.07], 0.006), 0x8c9092, [0.26, 0.97, 0.325])
  const nozzle = new Group()
  paint(nozzle, loft([{ center: [0, 0.11, -0.012], rx: 0.021, rz: 0.024 }, { center: [0, 0.05, 0], rx: 0.026, rz: 0.032 }, { center: [0, -0.02, 0.004], rx: 0.023, rz: 0.026 }, { center: [0, -0.06, 0], rx: 0.017, rz: 0.018 }], 0.4, 0, 20), 0x2458a4)
  metal(nozzle, pipe([[0, -0.05, 0], [0, -0.12, -0.002], [0, -0.17, -0.016]], 0.0125, 12, 14), 0xb4b8ba)
  rubber(nozzle, pipe([[0, 0.08, 0.012], [0, 0.07, 0.06], [0, 0.0, 0.066], [0, -0.03, 0.022]], 0.006, 20, 8), 0x17191a)
  metal(nozzle, pipe([[0, 0.055, 0.03], [0, 0.03, 0.046], [0, -0.005, 0.044]], 0.005, 10, 8), 0x9a9ea0)
  nozzle.position.set(0.26, 1.13, 0.345)
  nozzle.rotation.x = 0.1
  object.add(nozzle)
  // 握りの上から垂れ、胴の横へ戻るホース
  rubber(object, pipe([[0.26, 1.235, 0.342], [0.275, 1.3, 0.37], [0.34, 1.26, 0.42], [0.4, 0.95, 0.43], [0.44, 0.62, 0.4], [0.5, 0.48, 0.32], [0.545, 0.62, 0.22], [0.535, 1.05, 0.14], [0.5, 1.4, 0.1], [0.43, 1.5, 0.08]], 0.015, 90, 10), 0x15171a)
  metal(object, roundedBox([0.05, 0.08, 0.08], 0.012), 0x8c9092, [0.44, 1.5, 0.08])
  for (const x of [-0.95, 0.95]) addJerrican(object, [x, 0.16, 0.15])
  return {
    place: '市内の給油所',
    object,
    views: [new FieldCamera(36, [1.6, 1.6, 4.8], [-0.1, 1.2, 0], 0.45), new FieldCamera(24, [-0.9, 1.6, 3.2], [0.02, 1.66, 0.2], 0.3, 0.1)],
    lighting: { key: { at: [-2, 4.6, 4], to: [0, 1, 0], intensity: 30, tint: 0xf0f4ff, angle: 0.7 }, fill: { at: [2.2, 1.6, 2.2], intensity: 1.6, tint: 0xffe4c0 }, sky: 0.9, backdrop: 0x10141c },
  }
}

/** 火を消したコンロとやかん。 */
function createKettle(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('paintedMetal', 0xa8acae, 0.4), 0xc4c0b4)
  const enamel = plain(0x24282a, 0.3)
  const iron = plain(0x101112, 0.7)
  const steel = library.material('paintedMetal', 0xccd0d2, 0.85)
  addMesh(object, worldBox(1.15, 0.12, 0.56), enamel, [0, 0.06, 0])
  for (const x of [-0.28, 0.28]) {
    addMesh(object, new CylinderGeometry(0.06, 0.066, 0.03, 40), steel, [x, 0.135, -0.03])
    addMesh(object, new TorusGeometry(0.135, 0.008, 10, 48), iron, [x, 0.16, -0.03], [Math.PI / 2, 0, 0])
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      addMesh(object, worldBox(0.09, 0.022, 0.011), iron, [x + Math.cos(a) * 0.1, 0.165, -0.03 - Math.sin(a) * 0.1], [0, a, 0])
    }
    addMesh(object, new CylinderGeometry(0.032, 0.036, 0.03, 32), steel, [x, 0.06, 0.295], [Math.PI / 2, 0, 0])
    addMesh(object, worldBox(0.008, 0.05, 0.012), iron, [x, 0.06, 0.314])
  }
  // やかんは左の口に載せる
  const [x, z] = [-0.28, -0.03]
  addMesh(object, new SphereGeometry(0.15, 48, 28), steel, [x, 0.275, z]).scale.y = 0.72
  addMesh(object, new CylinderGeometry(0.13, 0.12, 0.05, 48), steel, [x, 0.2, z])
  addMesh(object, new CylinderGeometry(0.068, 0.074, 0.018, 40), steel, [x, 0.38, z])
  addMesh(object, new SphereGeometry(0.018, 24, 16), iron, [x, 0.402, z])
  addMesh(object, new CylinderGeometry(0.014, 0.03, 0.16, 28), steel, [x + 0.18, 0.32, z], [0, 0, -0.75])
  addMesh(object, new TorusGeometry(0.115, 0.01, 12, 40, Math.PI), iron, [x, 0.375, z])
  return { place: '台所のガスコンロ', object, views: tableViews(0.72, [-0.2, 0.28, 0], 0.03), lighting: tableLight(13) }
}

/** 点検に使う脚立と工具箱。 */
function createLadder(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(20, 0.2, 14, 2.4), library.material('paving', 0x94908a), [0, -0.1, 2])
  addMesh(object, worldBox(20, 5, 0.2, 2.6), library.material('weathered', 0x98948a), [0, 2.4, -1.6])
  const alloy = brush(0.62, 0.3)
  const paint = brush(0.45)
  const rubber = brush(0.75)
  const steel = brush(0.32, 0.6)
  // コの字の支柱。開き止めと、滑り止めの足
  const rail = (from: Vec3, to: Vec3): void => {
    const [a, b] = [new Vector3(...from), new Vector3(...to)]
    const long = a.distanceTo(b)
    const post = new Group()
    alloy(post, worldBox(0.012, long, 0.062), 0x9da2a4)
    for (const s of [-1, 1]) alloy(post, worldBox(0.03, long, 0.007), 0xb0b5b7, [0.009 * Math.sign(from[0] + 0.3) * -1, 0, s * 0.0275])
    post.position.copy(a).lerp(b, 0.5)
    post.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize())
    object.add(post)
    rubber(object, roundedBox([0.055, 0.06, 0.08], 0.012), 0x1b1d1e, [from[0], 0.03, from[2]])
  }
  for (const s of [-1, 1]) {
    rail([s * 0.34 - 0.3, 0.03, 0.45], [s * 0.2 - 0.3, 1.8, 0.04])
    rail([s * 0.34 - 0.3, 0.03, -0.5], [s * 0.2 - 0.3, 1.8, -0.06])
    // 横の開き止め
    addRod(object, [s * 0.272 - 0.3, 0.88, 0.25], [s * 0.272 - 0.3, 0.88, -0.27], 0.007, plain(0x8c9194, 0.4, 0.5), 8)
    paint(object, roundedBox([0.02, 0.05, 0.05], 0.008), 0xb04018, [s * 0.272 - 0.3, 0.88, 0], [0, 0, 0])
  }
  for (let i = 1; i < 6; i++) {
    const t = i / 6
    const w = 2 * (0.34 - 0.14 * t)
    const [y, z] = [1.8 * t, 0.45 - 0.41 * t]
    // 踏み板の上に、滑り止めの筋
    alloy(object, roundedBox([w, 0.012, 0.092], 0.003), 0xa9aeb0, [-0.3, y + 0.012, z])
    for (const s of [-1, 1]) alloy(object, worldBox(w, 0.034, 0.004), 0x989da0, [-0.3, y, z + s * 0.043])
    for (let k = 0; k < 7; k++) alloy(object, worldBox(w - 0.02, 0.0035, 0.005), 0xc0c5c7, [-0.3, y + 0.0195, z - 0.036 + k * 0.012])
    alloy(object, new CylinderGeometry(0.014, 0.014, w, 10), 0x989da0, [-0.3, y, -0.5 + 0.44 * t], [0, 0, Math.PI / 2])
  }
  paint(object, roundedBox([0.47, 0.045, 0.22], 0.012), 0xb04018, [-0.3, 1.82, -0.01])
  addMesh(object, new PlaneGeometry(0.036, 0.16), printed(lettering(64, 288, '#e8c02c', '#1c1a14', ['注', '意'])), [-0.553, 0.72, 0.313], [0.2, 0, -0.07])
  // 段に開く工具箱。取っ手を通す金具と、2つの留め金
  const box = new Group()
  const red = (_: number, y: number, z: number): Color => new Color(0x9c1f1a).multiplyScalar(0.9 + 0.6 * y + 0.1 * z)
  paint(box, roundedBox([0.6, 0.15, 0.27], 0.012), red, [0, 0.077, 0])
  paint(box, roundedBox([0.606, 0.065, 0.276], 0.01), red, [0, 0.183, 0])
  for (const s of [-1, 1]) paint(box, roundedBox([0.606, 0.036, 0.136], 0.01), 0x86191a, [0, 0.231, s * 0.07], [s * 0.12, 0, 0])
  for (const y of [0.028, 0.112]) paint(box, roundedBox([0.56, 0.008, 0.006], 0.003), 0x74130f, [0, y, 0.136])
  for (const x of [-0.19, 0.19]) {
    steel(box, roundedBox([0.045, 0.075, 0.01], 0.004), 0xa4a9ab, [x, 0.17, 0.142])
    steel(box, pipe([[x - 0.016, 0.142, 0.147], [x - 0.014, 0.2, 0.152], [x + 0.014, 0.2, 0.152], [x + 0.016, 0.142, 0.147]], 0.0025, 16, 6), 0xc0c4c6)
  }
  for (const s of [-1, 1]) steel(box, roundedBox([0.016, 0.06, 0.02], 0.004), 0x9a9fa1, [s * 0.15, 0.265, 0])
  steel(box, pipe([[-0.15, 0.275, 0], [-0.147, 0.315, 0], [-0.1, 0.33, 0], [0.1, 0.33, 0], [0.147, 0.315, 0], [0.15, 0.275, 0]], 0.0055, 36, 8), 0x9a9fa1)
  rubber(box, new CylinderGeometry(0.0125, 0.0125, 0.15, 14), 0x1a1c1d, [0, 0.33, 0], [0, 0, Math.PI / 2])
  addMesh(box, new PlaneGeometry(0.13, 0.05), printed(lettering(256, 98, '#e4e2d8', '#2a2c2e', ['点検用'])), [0, 0.07, 0.137])
  box.position.set(0.75, 0, 0.35)
  box.rotation.y = -0.2
  object.add(box)
  // 床に置いたスパナ
  const jaw = new Shape()
  jaw.absarc(0, 0, 0.024, 0.55, Math.PI * 2 - 0.55, false)
  jaw.lineTo(0.004, -0.0095)
  jaw.lineTo(0.004, 0.0095)
  jaw.closePath()
  const spanner = new Group()
  for (const [s, size] of [[-1, 1], [1, 0.8]] as const) steel(spanner, new ExtrudeGeometry(jaw, { depth: 0.007, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 1, curveSegments: 14 }), 0xa8adaf, [s * 0.105, 0, 0], [0, 0, s > 0 ? 0.26 : Math.PI + 0.26]).scale.set(size, size, 1)
  steel(spanner, roundedBox([0.17, 0.016, 0.006], 0.003), 0xa8adaf, [0, 0, 0.0035])
  spanner.position.set(0.72, 0.003, 0.66)
  spanner.rotation.set(-Math.PI / 2, 0, 0.35)
  object.add(spanner)
  // 巻いて束ねた延長コード
  const coil: Vec3[] = []
  for (let i = 0; i <= 90; i++) {
    const a = (i / 90) * Math.PI * 2 * 5
    const r = 0.165 + 0.018 * Math.sin(a * 0.37 + 1) + 0.008 * Math.sin(a * 2.3)
    coil.push([0.3 + Math.cos(a) * r, 0.012 + (i / 90) * 0.075, 0.85 + Math.sin(a) * r])
  }
  coil.push([0.5, 0.06, 0.92], [0.56, 0.014, 1.0], [0.64, 0.012, 0.99])
  rubber(object, pipe(coil, 0.0105, 260, 7), 0xb4541a)
  rubber(object, roundedBox([0.055, 0.026, 0.034], 0.007), 0x1b1d1e, [0.665, 0.014, 0.985], [0, 0.1, 0])
  for (const s of [-1, 1]) steel(object, worldBox(0.018, 0.006, 0.0016), 0xb0a070, [0.701, 0.014, 0.981 + s * 0.006], [0, 0.1, 0])
  rubber(object, new TorusGeometry(0.045, 0.006, 8, 24), 0x1b1d1e, [0.3, 0.05, 1.015], [0, Math.PI / 2, 0])
  return {
    place: '点検に使う脚立と工具',
    object,
    views: [new FieldCamera(36, [1.5, 1.5, 4.4], [0.1, 0.95, 0], 0.4), new FieldCamera(26, [-0.6, 1, 3.2], [0.4, 0.42, 0.3], 0.25, 0.1)],
    lighting: { key: { at: [-1.8, 4, 3.6], to: [0.1, 0.6, 0], intensity: 42, tint: 0xffe6c0, angle: 0.65 }, fill: { at: [2.2, 1.2, 2], intensity: 1.4, tint: 0xc8d8ff }, sky: 0.9, backdrop: 0x10141c },
  }
}

/** 修理用の木材と工具。 */
function createLumber(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('cloth', 0x5c7068), 0xa8a294)
  const random = createRandom(63)
  const relief = createRelief(63)
  // 松の板目。山形の木目と、ところどころの節
  const pine = createPicture(1024, 1024, 63, (ctx, w, h, roll) => {
    ctx.fillStyle = '#d8b27a'
    ctx.fillRect(0, 0, w, h)
    const knots = Array.from({ length: 7 }, () => [(0.2 + roll() * 0.6) * w, roll() * h, 9 + roll() * 9] as const)
    for (let y = -20; y < h + 20; y += 5 + roll() * 9) {
      ctx.strokeStyle = `rgba(${150 + roll() * 30}, ${92 + roll() * 20}, 42, ${0.16 + roll() * 0.34})`
      ctx.lineWidth = 1 + roll() * 2.4
      ctx.beginPath()
      for (let x = 0; x <= w; x += 12) {
        let at = y + 9 * Math.sin((x / w) * Math.PI * 2 + y * 0.012) + 4 * Math.sin((x / w) * Math.PI * 6 + y * 0.03)
        // 木目は節をよけて流れる
        for (const [kx, ky, r] of knots) {
          const [dx, dy] = [(x - kx) / (r * 5), at - ky]
          at += Math.sign(dy) * r * 1.5 * Math.exp(-dx * dx) * Math.exp(-Math.abs(dy) / (r * 2.4))
        }
        ctx.lineTo(x, at)
      }
      ctx.stroke()
    }
    for (const [x, y, r] of knots) {
      for (let k = 4; k > 0; k--) {
        ctx.fillStyle = `rgba(${120 - k * 6}, ${66 - k * 2}, 28, 0.34)`
        ctx.beginPath()
        ctx.ellipse(x, y, (r * k) / 3, (r * k) / 4, 0, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  })
  const end = createPicture(256, 64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#c59a62'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = 'rgba(122, 74, 34, 0.6)'
    for (let r = 40; r < 300; r += 11) {
      ctx.lineWidth = 2 + (r % 3)
      ctx.beginPath()
      ctx.arc(w * 0.44, h + 70, r, 0, Math.PI * 2)
      ctx.stroke()
    }
  })
  const [face, cut] = [printed(pine), printed(end)]
  for (const [i, turn] of [0.1, 0.02, 0.14, 0.05, 0.1].entries()) {
    const plank = new Group()
    const board = roundedBox([1.1, 0.034, 0.15], 0.003, 1.1)
    const uv = board.getAttribute('uv')
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) + i * 0.31, uv.getY(k) + i * 0.193)
    addMesh(plank, board, face)
    for (const s of [-1, 1]) addMesh(plank, new PlaneGeometry(0.146, 0.03), cut, [s * 0.5505, 0, 0], [0, (s * Math.PI) / 2, 0])
    plank.position.set(-0.05, 0.018 + i * 0.037, -0.22)
    plank.rotation.y = turn
    object.add(plank)
  }
  const steel = brush(0.32, 0.6)
  const resin = brush(0.38)
  const matte = brush(0.7)
  // 釘抜きの付いた金づち。柄は手元がふくらむ
  const hammer = new Group()
  const oval = (x: number, rx: number, rz: number): Ring => ({ center: [x, 0.026, 0], rx, rz })
  matte(hammer, loft([oval(-0.185, 0.011, 0.008), oval(-0.12, 0.012, 0.0085), oval(-0.02, 0.0125, 0.009), oval(0.07, 0.0155, 0.0115), oval(0.14, 0.017, 0.013), oval(0.172, 0.0165, 0.013), oval(0.18, 0.008, 0.006)], 0.4, 0, 20), (x, y, z) => new Color(0xb07a42).multiplyScalar(0.85 + 0.3 * relief(x * 12, z * 260 + y * 260)))
  steel(hammer, turned([[0, -0.052], [0.014, -0.052], [0.0165, -0.049], [0.0165, -0.036], [0.0125, -0.028], [0.013, -0.018], [0.0165, -0.012], [0.0165, 0.013], [0.012, 0.018]], 24), (_, y) => new Color(y < -0.045 ? 0xc6cacc : 0x6c7174), [-0.17, 0.026, 0], [-Math.PI / 2, 0, 0])
  for (const s of [-1, 1]) steel(hammer, loft([{ center: [-0.17, 0.026 + s * 0.003, -0.01], rx: 0.013, rz: 0.01 }, { center: [-0.166, 0.026 + s * 0.007, -0.035], rx: 0.011, rz: 0.006 }, { center: [-0.153, 0.026 + s * 0.01, -0.056], rx: 0.007, rz: 0.005 }, { center: [-0.136, 0.026 + s * 0.011, -0.071], rx: 0.002, rz: 0.004 }], 0.4, 0, 12), 0x767b7e)
  hammer.position.set(-0.29, 0, 0.2)
  hammer.rotation.y = 0.25
  object.add(hammer)
  // 巻き尺。黒いゴムを巻いた胴と、目盛りの付いた帯
  const tape = new Group()
  resin(tape, roundedBox([0.084, 0.078, 0.034], 0.018), 0xd8a818, [0, 0.04, 0])
  matte(tape, roundedBox([0.088, 0.03, 0.036], 0.01), 0x1c1d1e, [0, 0.017, 0])
  for (const s of [-1, 1]) {
    resin(tape, new CylinderGeometry(0.026, 0.028, 0.004, 28), 0x1c1d1e, [-0.002, 0.044, s * 0.018], [Math.PI / 2, 0, 0])
    resin(tape, new CylinderGeometry(0.019, 0.019, 0.004, 28), 0xe4e4dc, [-0.002, 0.044, s * 0.0195], [Math.PI / 2, 0, 0])
  }
  const scale = createPicture(1024, 80, 1, (ctx, w, h) => {
    ctx.fillStyle = '#ecd45c'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#1c1a14'
    for (let i = 0; i <= 120; i++) {
      const tall = i % 10 ? (i % 5 ? 14 : 22) : 34
      ctx.fillRect((i / 120) * w - 1, 0, 2.4, tall)
      ctx.fillRect((i / 120) * w - 1, h - tall * 0.5, 2.4, tall * 0.5)
    }
    center(ctx, 34, 700)
    // 引き出した先が 0
    for (let i = 1; i < 12; i++) ctx.fillText(`${(12 - i) * 2}`, (i / 12) * w - 24, 52)
  })
  // 引き出した帯は、口から下りて机に沿う
  addMesh(tape, sheet(24, 1, [1, 1], 1, (u, v) => [0.04 + u * 0.24, 0.002 + 0.012 * Math.max(0, 1 - u * 3) ** 2, 0.0095 - v * 0.019]), printed(scale))
  steel(tape, worldBox(0.003, 0.011, 0.02), 0x9a9ea0, [0.28, 0.006, 0])
  tape.position.set(-0.02, 0, 0.12)
  tape.rotation.y = 0.3
  object.add(tape)
  // ねじ回し。握りには、指のかかる溝がある
  const driver = new Group()
  const handle = turned([[0, -0.056], [0.01, -0.055], [0.0155, -0.047], [0.017, -0.03], [0.0165, 0.015], [0.013, 0.032], [0.0125, 0.04], [0.0145, 0.048], [0.011, 0.056], [0, 0.056]], 48)
  const flutes = handle.getAttribute('position')
  for (let i = 0; i < flutes.count; i++) {
    const [x, y, z] = [flutes.getX(i), flutes.getY(i), flutes.getZ(i)]
    const dent = Math.abs(y + 0.012) < 0.032 ? 1 - 0.12 * Math.max(0, Math.cos(Math.atan2(z, x) * 8)) : 1
    flutes.setXYZ(i, x * dent, y, z * dent)
  }
  handle.computeVertexNormals()
  resin(driver, handle, (_, y) => new Color(y > 0.026 || y < -0.05 ? 0x1b1c1d : 0xb4281f), [0, 0.018, 0], [0, 0, -Math.PI / 2])
  steel(driver, new CylinderGeometry(0.0036, 0.0036, 0.14, 12), 0xb8bcbe, [0.125, 0.018, 0], [0, 0, Math.PI / 2])
  steel(driver, new CylinderGeometry(0.001, 0.0044, 0.016, 4), 0x6a6e70, [0.2, 0.018, 0], [0, 0, -Math.PI / 2])
  driver.position.set(0.26, 0, 0.24)
  driver.rotation.y = -0.3
  object.add(driver)
  // 皿に入れた木ねじ
  resin(object, turned([[0, 0.003], [0.07, 0.002], [0.078, 0.008], [0.088, 0.032], [0.085, 0.034], [0.074, 0.012], [0, 0.009]], 40), 0x3c4c5c, [0.52, 0, 0.06])
  for (let i = 0; i < 24; i++) {
    const nail = new Group()
    steel(nail, new CylinderGeometry(0.0055, 0.002, 0.004, 12), 0xc09a50, [0, 0.02, 0])
    steel(nail, turned(Array.from({ length: 13 }, (_, k): readonly [number, number] => [k ? (k % 2 ? 0.0028 : 0.0019) * Math.min(1, k / 4) : 0, -0.022 + k * 0.0034]), 7), 0xb08c48)
    nail.position.set(0.52 + (random() - 0.5) * 0.095, 0.016 + random() * 0.014, 0.06 + (random() - 0.5) * 0.095)
    nail.rotation.set(Math.PI / 2 + (random() - 0.5) * 0.5, 0, random() * 6)
    object.add(nail)
  }
  // さしがねと、板に載せた鉛筆
  const square = new Group()
  steel(square, worldBox(0.34, 0.002, 0.018), 0x8f9496)
  steel(square, worldBox(0.018, 0.002, 0.18), 0x8f9496, [-0.161, 0, -0.08])
  for (let i = 1; i < 33; i++) matte(square, worldBox(0.0009, 0.0005, i % 5 ? 0.005 : 0.009), 0x17191a, [-0.17 + i * 0.01, 0.0012, 0.004])
  square.position.set(0.02, 0.0018, 0.345)
  square.rotation.y = 0.06
  object.add(square)
  matte(object, new CylinderGeometry(0.0038, 0.0038, 0.15, 6), 0xa03426, [-0.12, 0.187, -0.2], [0, 0.4, Math.PI / 2])
  matte(object, new CylinderGeometry(0.0006, 0.0038, 0.018, 12, 3), (_, y) => new Color(y > 0.003 ? 0x202020 : 0xd2ac74), [-0.12 - 0.084 * Math.cos(0.4), 0.187, -0.2 + 0.084 * Math.sin(0.4)], [0, 0.4, Math.PI / 2])
  return { place: '修理用の木材と工具', object, views: [new FieldCamera(30, [0.3, 0.95, 1.75], [0, 0.08, 0], 0.25), new FieldCamera(24, [-0.45, 0.7, 1.05], [-0.18, 0.06, 0.06], 0.15, 0.1)], lighting: tableLight(12) }
}

/** 閉まった窓の三日月形の鍵。 */
function createWindowLock(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const alloy = brush(0.42, 0.45)
  const steel = brush(0.28, 0.6)
  const rubber = brush(0.8)
  const glass = plain(0x0c1420, 0.35)
  const [frame, shade, dark] = [0x8d9294, 0x6f7476, 0x1a1c1d]
  // 引き違いのサッシ。縦の溝・段差と、ガラスを押さえるゴム
  for (const s of [-1, 1]) {
    addMesh(object, worldBox(1.1, 2.4, 0.01), glass, [s * 0.58, 1, s * 0.025 - 0.02])
    for (const y of [-0.2, 2.2]) alloy(object, worldBox(1.16, 0.08, 0.04), frame, [s * 0.58, y, s * 0.025 - 0.02])
  }
  alloy(object, roundedBox([0.074, 2.4, 0.045], 0.004), frame, [0, 1, 0.01])
  alloy(object, roundedBox([0.05, 2.4, 0.04], 0.004), shade, [0.055, 1, -0.006])
  for (const x of [-0.0285, 0.0285]) {
    rubber(object, worldBox(0.0022, 2.4, 0.002), 0x34383a, [x, 1, 0.0322])
    alloy(object, worldBox(0.004, 2.4, 0.003), 0xa6abad, [x * 1.13, 1, 0.0325])
  }
  rubber(object, worldBox(0.006, 2.4, 0.01), dark, [-0.04, 1, 0.012])
  rubber(object, worldBox(0.006, 2.4, 0.01), dark, [0.083, 1, -0.012])
  // 台座と、溝のあるねじ
  steel(object, roundedBox([0.036, 0.155, 0.014], 0.006), 0xa9adaf, [0, 1.1, 0.039])
  for (const y of [1.038, 1.162]) addScrew(object, steel, [0, y, 0.0455], 0.0075, y)
  // 受けに掛かる三日月形の爪。縁だけが厚い
  const web = new Shape()
  web.absarc(0, 0, 0.049, -Math.PI / 2, Math.PI / 2, false)
  web.absarc(0, 0, 0.0145, Math.PI / 2, (Math.PI * 3) / 2, false)
  steel(object, new ExtrudeGeometry(web, { depth: 0.005, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 2, curveSegments: 28 }), 0xa2a7a9, [0.004, 1.1, 0.0485])
  const crescent = new Shape()
  crescent.absarc(0, 0, 0.05, -Math.PI / 2, Math.PI / 2, false)
  crescent.absarc(-0.011, 0, 0.0513, 1.352, -1.352, true)
  steel(object, new ExtrudeGeometry(crescent, { depth: 0.0125, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 2, curveSegments: 32 }), 0xb6babc, [0.004, 1.1, 0.047])
  steel(object, turned([[0, 0.034], [0.0145, 0.034], [0.0175, 0.031], [0.0185, 0.0], [0, 0]], 36), 0xb0b4b6, [0.002, 1.1, 0.045], [Math.PI / 2, 0, 0])
  addScrew(object, steel, [0.002, 1.1, 0.0785], 0.007, 0.3)
  // 上を向いたつまみ。指の当たる先は樹脂
  steel(object, loft([{ center: [0, -0.008, 0], rx: 0.0125, rz: 0.006 }, { center: [0, 0.02, 0.002], rx: 0.0095, rz: 0.0055 }, { center: [0, 0.048, 0.006], rx: 0.0085, rz: 0.0055 }], 0.4, 0, 20), 0xb0b4b6, [-0.002, 1.104, 0.0715])
  rubber(object, loft([{ center: [0, 0.042, 0.005], rx: 0.0095, rz: 0.0068 }, { center: [0, 0.062, 0.0085], rx: 0.0118, rz: 0.0082 }, { center: [0, 0.082, 0.011], rx: 0.0116, rz: 0.008 }, { center: [0, 0.092, 0.0115], rx: 0.0068, rz: 0.0048 }, { center: [0, 0.0945, 0.0115], rx: 0.001, rz: 0.001 }], 0.4, 0, 22), 0x54585a, [-0.002, 1.104, 0.0715])
  // 隣のサッシの、爪を受ける金具
  steel(object, roundedBox([0.02, 0.09, 0.03], 0.004), 0x95999b, [0.066, 1.1, 0.014])
  for (const y of [1.067, 1.133]) addScrew(object, steel, [0.066, y, 0.029], 0.005, y * 3)
  // 端に寄せたカーテン。襞の深さは、場所ごとに少し違う
  const relief = createRelief(65)
  addMesh(object, sheet(120, 14, [1.1, 2.6], 0.5, (u, v) => {
    const fold = u * Math.PI * 2 * 7.5 + 0.7 * relief(u * 6, v * 1.2)
    return [-1.12 + u * 0.72 + 0.012 * Math.cos(fold), -0.3 + v * 2.6, 0.175 + (0.03 + 0.01 * relief(u * 7, 3)) * Math.sin(fold) + 0.006 * relief(u * 16, v * 5)]
  }), library.material('cloth', 0xb8a888))
  return {
    place: '窓の鍵',
    object,
    views: [new FieldCamera(30, [0.6, 1.25, 1.3], [-0.06, 1.1, 0.03], 0.22), new FieldCamera(20, [-0.18, 1.2, 0.72], [0.01, 1.11, 0.05], 0.1, 0.08)],
    lighting: { key: { at: [-0.7, 2.2, 1.8], to: [0, 1.1, 0], intensity: 7, tint: 0xfff0d8, angle: 0.5 }, fill: { at: [1, 1, 1], intensity: 0.5, tint: 0xcfe0ff }, sky: 0.8, backdrop: 0x101114 },
  }
}

/** 救急箱と包帯。 */
function createFirstAid(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('cloth', 0x5c7c94), 0xc0c6c4)
  const resin = brush(0.42)
  const matte = brush(0.95)
  const steel = brush(0.32, 0.6)
  const [white, green] = [0xd8dad4, 0x1d7a48]
  // 角の丸い箱。蓋との合わせ目と、段になった縁
  resin(object, roundedBox([0.62, 0.245, 0.3], 0.026), white, [-0.25, 0.1235, -0.2])
  resin(object, roundedBox([0.62, 0.072, 0.3], 0.026), white, [-0.25, 0.288, -0.2])
  resin(object, roundedBox([0.632, 0.014, 0.312], 0.005), 0xc4c8c4, [-0.25, 0.241, -0.2])
  resin(object, roundedBox([0.632, 0.012, 0.312], 0.005), 0xc4c8c4, [-0.25, 0.256, -0.2])
  resin(object, worldBox(0.622, 0.002, 0.302), 0x54595a, [-0.25, 0.2495, -0.2])
  resin(object, new CylinderGeometry(0.098, 0.098, 0.004, 48), 0xe6e8e2, [-0.25, 0.128, -0.049], [Math.PI / 2, 0, 0])
  resin(object, roundedBox([0.146, 0.05, 0.007], 0.003), green, [-0.25, 0.128, -0.046])
  resin(object, roundedBox([0.05, 0.146, 0.007], 0.003), green, [-0.25, 0.128, -0.046])
  for (const x of [-0.45, -0.05]) {
    steel(object, roundedBox([0.05, 0.034, 0.01], 0.004), 0xa4a9ab, [x, 0.226, -0.044])
    steel(object, roundedBox([0.042, 0.05, 0.007], 0.003), 0xb8bdbf, [x, 0.258, -0.037], [-0.06, 0, 0])
    steel(object, new CylinderGeometry(0.004, 0.004, 0.054, 10), 0x8a8f91, [x, 0.236, -0.036], [0, 0, Math.PI / 2])
  }
  for (const s of [-1, 1]) resin(object, roundedBox([0.03, 0.022, 0.04], 0.007), 0x33393c, [-0.25 + s * 0.085, 0.33, -0.2])
  resin(object, pipe([[-0.335, 0.33, -0.2], [-0.332, 0.368, -0.2], [-0.3, 0.386, -0.2], [-0.2, 0.386, -0.2], [-0.168, 0.368, -0.2], [-0.165, 0.33, -0.2]], 0.0105, 36, 10), 0x33393c)
  // 芯まで巻いた包帯。小口の渦と、織り目、めくれた端
  const relief = createRelief(66)
  const roll: (readonly [number, number])[] = [[0, -0.043]]
  for (let i = 1; i < 12; i++) roll.push([i * 0.0044, i % 2 ? -0.0452 : -0.0425])
  for (let i = 0; i <= 10; i++) roll.push([0.0518, -0.043 + i * 0.0086])
  for (let i = 11; i > 0; i--) roll.push([i * 0.0044, i % 2 ? 0.0452 : 0.0425])
  roll.push([0, 0.043])
  const bandage = (x: number, y: number, z: number, lying: boolean): void => {
    const set = new Group()
    matte(set, turned(roll, 44), (px, py, pz) => {
      const r = Math.hypot(px, pz)
      const groove = r < 0.05 ? (Math.round(r / 0.0044) % 2 ? 1 : 0.76) : 1
      return new Color(0xd8d2c0).multiplyScalar(groove * (0.95 + 0.07 * relief(px * 220, py * 260 + pz * 220)))
    })
    matte(set, sheet(10, 6, [1, 1], 1, (u, v) => {
      const a = 0.5 + u * 0.75
      const r = 0.0526 + 0.016 * u * u
      return [Math.sin(a) * r, -0.042 + v * 0.084, Math.cos(a) * r]
    }), 0xcfc8b4)
    set.position.set(x, y, z)
    if (lying) set.rotation.set(Math.PI / 2, 0, 0.5)
    else set.rotation.y = x * 9
    object.add(set)
  }
  for (const [x, y, z, lying] of [[0.24, 0.0455, 0.02, false], [0.38, 0.0455, -0.06, false], [0.31, 0.1365, -0.02, false], [0.1, 0.0535, 0.22, true]] as const) bandage(x, y, z, lying)
  // 袋入りのガーゼ
  const gauze = printed(createPicture(320, 224, 66, (ctx, w, h) => {
    ctx.fillStyle = '#dde4e6'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#2a6a94'
    ctx.fillRect(0, 26, w, 14)
    center(ctx, 62, 800)
    ctx.fillText('ガーゼ', w / 2, 112)
    ctx.fillStyle = '#7c8a90'
    ctx.fillRect(66, 162, w - 132, 6)
    ctx.fillRect(66, 178, w - 170, 6)
  }))
  for (let i = 0; i < 4; i++) {
    resin(object, roundedBox([0.2, 0.012, 0.14], 0.005), i % 2 ? 0xd4d8d6 : 0xbccad2, [0.6, 0.007 + i * 0.013, 0.14], [0, 0.1 * i, 0])
    if (i === 3) addMesh(object, new PlaneGeometry(0.19, 0.13), gauze, [0.6, 0.0525, 0.14], [-Math.PI / 2, 0, 0.3])
  }
  // 消毒液の瓶
  resin(object, turned([[0, 0.001], [0.033, 0.001], [0.0365, 0.006], [0.0365, 0.112], [0.032, 0.126], [0.02, 0.134], [0.0185, 0.142]], 36), 0x4a2a14, [0.6, 0, -0.16])
  resin(object, turned([[0.0225, 0.138], [0.0235, 0.142], [0.0225, 0.17], [0.02, 0.173], [0, 0.173]], 28), 0xdcdcd6, [0.6, 0, -0.16])
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2
    resin(object, worldBox(0.0025, 0.024, 0.002), 0xc0c2bc, [0.6 + Math.sin(a) * 0.0232, 0.155, -0.16 + Math.cos(a) * 0.0232], [0, a, 0])
  }
  addWrap(object, 0.0369, 0.062, printed(createPicture(512, 140, 67, (ctx, w, h) => {
    ctx.fillStyle = '#e8e8de'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#b03028'
    ctx.fillRect(0, 0, w, 16)
    ctx.fillRect(0, h - 16, w, 16)
    center(ctx, 60, 800)
    ctx.fillText('消毒液', w / 2, h * 0.53)
  })), [0.6, 0.06, -0.16])
  return { place: '応急手当ての用品', object, views: tableViews(0.8, [-0.02, 0.12, 0], 0.08), lighting: tableLight(12, 0xffffff) }
}

/** 町内会の掲示板。 */
function createNoticeBoard(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(24, 0.2, 14, 2.4), library.material('paving', 0x94928c), [0, -0.1, 2])
  addMesh(object, worldBox(24, 2.2, 0.2, 1.6), library.material('blockWall', 0xaaa69c), [0, 1.1, -1.4])
  const post = library.material('wood', 0x7c5c40)
  for (const s of [-1, 1]) addMesh(object, roundedBox([0.1, 2.3, 0.1], 0.012, 1, true), post, [s * 1.15, 1.15, 0])
  addMesh(object, worldBox(2.2, 1.25, 0.06), library.material('cloth', 0x5c7c5c), [0, 1.42, 0])
  for (const y of [0.78, 2.06]) addMesh(object, roundedBox([2.4, 0.08, 0.1], 0.01), post, [0, y, 0.012])
  // 板を少しずつ重ねた屋根と、それを受ける腕木
  for (let i = 0; i < 4; i++) addMesh(object, roundedBox([2.75, 0.024, 0.19], 0.006), post, [0, 2.4 - i * 0.021, -0.17 + i * 0.152], [0.2, 0, 0])
  for (const s of [-1, 1]) addMesh(object, roundedBox([0.07, 0.07, 0.56], 0.01), post, [s * 1.15, 2.32, 0.06], [0.14, 0, 0])
  const pin = plain(0xc42020, 0.3)
  /** 題字の下に絵の入った貼り紙。紙は、画びょうの所だけ板に付いて、裾が少し浮く。 */
  const pinUp = (x: number, y: number, w: number, h: number, paper: string, paint: (ctx: Ctx, w: number, h: number) => void): void => {
    const picture = createPicture(512, Math.round((512 * h) / w), 1, (ctx, pw, ph) => {
      ctx.fillStyle = paper
      ctx.fillRect(0, 0, pw, ph)
      paint(ctx, pw, ph)
    })
    addMesh(object, sheet(6, 10, [1, 1], 1, (u, v) => [x + (u - 0.5) * w, y + (v - 0.5) * h, 0.0345 + 0.013 * (1 - v) ** 3 * (0.4 + u)]), printed(picture))
    for (const s of [-1, 1]) addMesh(object, new SphereGeometry(0.0115, 12, 8), pin, [x + s * (w / 2 - 0.03), y + h / 2 - 0.028, 0.04])
  }
  const write = (ctx: Ctx, text: string, size: number, x: number, y: number, ink: string): void => {
    ctx.fillStyle = ink
    center(ctx, size)
    ctx.fillText(text, x, y)
  }
  const disc = (ctx: Ctx, x: number, y: number, rx: number, ry: number, tone: string): void => {
    ctx.fillStyle = tone
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  pinUp(-0.74, 1.4, 0.56, 0.8, '#ebe2bc', (ctx, w, h) => {
    write(ctx, '年末の', 104, w / 2, 92, '#a02018')
    write(ctx, '夜回り', 138, w / 2, 222, '#a02018')
    // 月の下の、火の用心の拍子木
    ctx.fillStyle = '#22345a'
    ctx.fillRect(36, 310, w - 72, 242)
    disc(ctx, 390, 376, 38, 38, '#ead68a')
    for (const s of [-1, 1]) {
      ctx.save()
      ctx.translate(210 + s * 40, 440)
      ctx.rotate(s * 0.3)
      ctx.fillStyle = s < 0 ? '#c08a4c' : '#a87238'
      ctx.fillRect(-20, -84, 40, 168)
      ctx.restore()
    }
    ctx.strokeStyle = '#b83028'
    ctx.lineWidth = 7
    ctx.beginPath()
    ctx.moveTo(184, 520)
    ctx.quadraticCurveTo(210, 556, 238, 520)
    ctx.stroke()
    write(ctx, '参加者募集', 84, w / 2, h - 96, '#2a2622')
  })
  pinUp(-0.1, 1.52, 0.52, 0.58, '#e8eae6', (ctx, w, h) => {
    write(ctx, 'ごみ収集日程', 72, w / 2, 62, '#20407c')
    // 曜日ごとの表
    for (const [i, [day, kind, tone]] of ([['月', '燃えるごみ', '#d88a58'], ['水', '資源', '#6a9cc4'], ['木', '燃えるごみ', '#d88a58'], ['金', '燃えないごみ', '#8c9490']] as const).entries()) {
      const y = 124 + i * 104
      ctx.fillStyle = tone
      ctx.fillRect(34, y, 92, 90)
      ctx.fillStyle = '#d2d8d8'
      ctx.fillRect(134, y, w - 168, 90)
      write(ctx, day, 60, 80, y + 47, '#f6f6f0')
      write(ctx, kind, 50, 134 + (w - 168) / 2, y + 47, '#26303a')
    }
    ctx.fillStyle = '#20407c'
    ctx.fillRect(34, h - 24, w - 68, 5)
  })
  pinUp(0.62, 1.42, 0.68, 0.84, '#d2e2cc', (ctx, w, h) => {
    write(ctx, '新春', 104, w / 2, 82, '#a82820')
    write(ctx, '餅つき大会', 92, w / 2, 192, '#1c5a34')
    // 臼と杵、湯気の立つ餅
    disc(ctx, 256, 520, 150, 22, '#9cb494')
    ctx.fillStyle = '#9c6e40'
    ctx.beginPath()
    ctx.moveTo(146, 372)
    ctx.lineTo(366, 372)
    ctx.quadraticCurveTo(330, 440, 350, 520)
    ctx.lineTo(162, 520)
    ctx.quadraticCurveTo(182, 440, 146, 372)
    ctx.fill()
    disc(ctx, 256, 372, 110, 26, '#bd8c58')
    disc(ctx, 256, 366, 78, 26, '#f2eee2')
    ctx.save()
    ctx.translate(330, 316)
    ctx.rotate(0.62)
    ctx.fillStyle = '#b98850'
    ctx.fillRect(-14, -36, 170, 20)
    ctx.fillStyle = '#a87440'
    ctx.fillRect(-40, -62, 42, 116)
    ctx.restore()
    write(ctx, 'どなたでもどうぞ', 48, w / 2, h - 52, '#2c4434')
  })
  pinUp(-0.1, 1.0, 0.5, 0.3, '#e2d8e0', (ctx, w, h) => {
    write(ctx, '町内会だより', 72, w / 2, 62, '#5c2c54')
    ctx.fillStyle = '#8a8088'
    for (let i = 0; i < 7; i++) {
      ctx.fillRect(40, 118 + i * 26, 200 - (i % 3) * 22, 8)
      if (i > 3) ctx.fillRect(272, 118 + i * 26, 200 - (i % 2) * 40, 8)
    }
    ctx.fillStyle = '#b8a4b2'
    ctx.fillRect(272, 112, 200, 88)
    ctx.fillStyle = '#5c2c54'
    ctx.fillRect(40, h - 14, w - 80, 4)
  })
  return {
    place: '町内会の掲示板',
    object,
    views: [new FieldCamera(36, [1.4, 1.6, 4.4], [-0.05, 1.45, 0], 0.4), new FieldCamera(26, [-1, 1.5, 3], [0.02, 1.45, 0], 0.3, 0.1)],
    lighting: { key: { at: [-1.8, 3.4, 4], to: [0, 1.3, 0], intensity: 24, tint: 0xffe8c8, angle: 0.6 }, fill: { at: [2, 1.4, 2.2], intensity: 1.4, tint: 0xc8d8ff }, sky: 0.9, backdrop: 0x10151d },
  }
}

/** 放送局の送信鉄塔。 */
function createAntenna(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(160, 0.2, 120, 2.4), library.material('soil', 0x5c6450), [0, -0.1, -10])
  const colors = [library.material('paintedMetal', 0xc84028, 0.3), library.material('paintedMetal', 0xe4e6e4, 0.3)]
  const [height, bays] = [30, 12]
  const half = (y: number): number => 2.6 - (y / height) * 2.1
  for (let i = 0; i < bays; i++) {
    const [y0, y1] = [(i / bays) * height, ((i + 1) / bays) * height]
    const [a, b] = [half(y0), half(y1)]
    const steel = colors[Math.floor(i / 2) % 2]
    for (const [x0, z0, x1, z1] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]] as const) {
      addRod(object, [x0 * a, y0, z0 * a], [x0 * b, y1, z0 * b], 0.1, steel)
      addRod(object, [x0 * a, y0, z0 * a], [x1 * b, y1, z1 * b], 0.045, steel)
      addRod(object, [x1 * a, y0, z1 * a], [x0 * b, y1, z0 * b], 0.045, steel)
      addRod(object, [x0 * b, y1, z0 * b], [x1 * b, y1, z1 * b], 0.055, steel)
    }
  }
  addMesh(object, new CylinderGeometry(0.12, 0.2, 6, 20), colors[1], [0, 33, 0])
  const dish = plain(0x54585a, 0.6)
  for (const [x, y, r] of [[-1, 15, 1.1], [0.9, 18.5, 0.85], [-0.6, 22, 0.8]] as const) {
    addMesh(object, new CylinderGeometry(r, r * 0.8, 0.45, 40), dish, [x, y, half(y) + 0.3], [Math.PI / 2, 0, 0])
  }
  const beacon = glow(0xff3020, 3.5)
  for (const [x, y, z] of [[0, 36.1, 0], [half(20), 20, half(20)], [-half(20), 20, half(20)]] as const) addMesh(object, new SphereGeometry(0.24, 20, 14), beacon, [x, y, z]).castShadow = false
  addMesh(object, worldBox(8, 3.2, 5, 2.6), library.material('weathered', 0xb4b4ae), [6.5, 1.6, 1])
  addMesh(object, worldBox(8.4, 0.25, 5.4, 2.6), library.material('concrete', 0x9c9c96), [6.5, 3.3, 1])
  addMesh(object, new PlaneGeometry(4.6, 0.8), printed(lettering(1152, 200, '#f0f0ea', '#20303c', ['東都放送 送信所'])), [6.4, 2.4, 3.53])
  for (const [x, z, h] of [[-9, -6, 8], [-13, 2, 7], [14, -8, 9]] as const) {
    const tree = createBareTree(library, 70 + h, h)
    tree.position.set(x, 0, z)
    object.add(tree)
  }
  return {
    place: '東都放送 送信所',
    object,
    views: [new FieldCamera(46, [7, 2, 40], [0.5, 16.5, 0], 0.6), new FieldCamera(28, [-10, 2, 34], [0, 19, 0], 0.5)],
    lighting: { key: { at: [-16, 9, 28], to: [0, 14, 0], intensity: 1100, tint: 0xfff0dc, angle: 0.75 }, fill: { at: [6, 3, 8], intensity: 16, tint: 0xffe0b0 }, sky: 1.3, backdrop: 0x0d1524, fog: 0.003 },
  }
}

/** 硬貨・電卓・通帳。 */
function createMoney(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xa88864), 0xb0aca2)
  const random = createRandom(77)
  const metal = brush(0.34, 0.6)
  const resin = brush(0.45)
  const paper = brush(0.9)
  // 縁の立った硬貨。側面の刻みは、塗り分けで表す
  const faces = createPicture(768, 256, 77, (ctx, w, h) => {
    for (const [i, [value, base, ink]] of ([['500', '#a88c50', '#6c5628'], ['100', '#9a9fa2', '#5c6164'], ['10', '#93603a', '#5a3418']] as const).entries()) {
      const c = 128 + i * 256
      ctx.fillStyle = base
      ctx.fillRect(i * 256, 0, w / 3, h)
      ctx.strokeStyle = ink
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.arc(c, 128, 104, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = ink
      center(ctx, value.length > 2 ? 92 : 112)
      ctx.fillText(value, c, 118)
      // 数字を囲む枝葉
      for (let k = 0; k < 14; k++) {
        const a = 0.45 + (k / 13) * (Math.PI - 0.9)
        ctx.beginPath()
        ctx.ellipse(c + Math.cos(a) * 84, 128 + Math.sin(a) * 84, 11, 5, a + (k % 2 ? 0.7 : 2.4), 0, Math.PI * 2)
        ctx.fill()
      }
    }
  })
  const face = new MeshStandardNodeMaterial({ map: faces, roughness: 0.36, metalness: 0.55 })
  const tones = [0xb0904c, 0xa4a9ac, 0x9a623a]
  for (const [x, z, r, n, kind] of [[-0.6, 0, 0.042, 9, 0], [-0.48, 0.02, 0.042, 6, 0], [-0.36, -0.02, 0.036, 11, 1], [-0.54, 0.13, 0.036, 5, 1], [-0.42, 0.14, 0.037, 3, 2]] as const) {
    for (let i = 0; i < n; i++) {
      const [cx, cy, cz] = [x + (random() - 0.5) * 0.008, 0.0052 + i * 0.0105, z + (random() - 0.5) * 0.008]
      const worn = 0.84 + random() * 0.26
      metal(object, turned([[r - 0.004, -0.0036], [r - 0.003, -0.005], [r - 0.0006, -0.005], [r, -0.0042], [r, 0.0042], [r - 0.0006, 0.005], [r - 0.003, 0.005], [r - 0.004, 0.0036], [0, 0.0036]], 60), (px, py, pz) => new Color(tones[kind]).multiplyScalar(worn * (kind < 2 && Math.abs(py) < 0.0043 && Math.hypot(px, pz) > r - 0.0004 && Math.round((Math.atan2(pz, px) / Math.PI) * 30) % 2 ? 0.62 : 1)), [cx, cy, cz])
      if (i !== n - 1) continue
      const disc = new CircleGeometry(r - 0.004, 40)
      addMesh(object, useCell(disc, kind, 0, 3, 1), face, [cx, cy + 0.0039, cz], [-Math.PI / 2, 0, (random() - 0.5) * 0.9])
    }
  }
  // 電卓。へこんだ表示部と、1つずつ盛り上がったキー
  const calculator = new Group()
  resin(calculator, roundedBox([0.2, 0.024, 0.3], 0.008), 0x2a2e32)
  resin(calculator, roundedBox([0.178, 0.004, 0.066], 0.002), 0x111314, [0, 0.0115, -0.1])
  const keys = createPicture(512, 512, 78, (ctx, w) => {
    ;['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '=', '+'].forEach((key, i) => {
      const [x, y] = [(i % 4) * 128, Math.floor(i / 4) * 128]
      ctx.fillStyle = i % 4 === 3 ? '#b86c2c' : '#d2d2ca'
      ctx.fillRect(x, y, w / 4, w / 4)
      ctx.fillStyle = '#1c1e20'
      center(ctx, 84, 800)
      ctx.fillText(key, x + 64, y + 68)
    })
  })
  const caps = printed(keys)
  for (let i = 0; i < 16; i++) {
    const [x, z] = [-0.0675 + (i % 4) * 0.045, -0.036 + Math.floor(i / 4) * 0.046]
    resin(calculator, roundedBox([0.038, 0.012, 0.037], 0.0035), i % 4 === 3 ? 0xa86024 : 0xc6c6be, [x, 0.0145, z])
    addMesh(calculator, useCell(new PlaneGeometry(0.03, 0.03), i % 4, Math.floor(i / 4), 4, 4), caps, [x, 0.0208, z], [-Math.PI / 2, 0, 0])
  }
  addMesh(calculator, new PlaneGeometry(0.166, 0.054), printed(createPicture(512, 166, 79, (ctx, w, h) => {
    ctx.fillStyle = '#93a390'
    ctx.fillRect(0, 0, w, h)
    center(ctx, 130, 700)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#869682'
    ctx.fillText('888888', w - 84, h * 0.54)
    ctx.fillStyle = '#1d241c'
    ctx.fillText('0', w - 18, h * 0.54)
  })), [0, 0.0138, -0.1], [-Math.PI / 2, 0, 0])
  for (const s of [-1, 1]) resin(calculator, roundedBox([0.03, 0.02, 0.012], 0.004), 0x17191b, [s * 0.075, -0.004, -0.12])
  calculator.position.set(-0.1, 0.0265, 0.1)
  calculator.rotation.set(0.08, 0.15, 0)
  object.add(calculator)
  // 通帳。表紙の下に、頁の束がのぞく
  const passbook = new Group()
  resin(passbook, roundedBox([0.3, 0.0016, 0.21], 0.0006), 0x24566f, [0, 0.001, 0])
  for (let i = 0; i < 4; i++) paper(passbook, worldBox(0.292, 0.0014, 0.203), i % 2 ? 0xd8d2be : 0xc6c0aa, [0.001, 0.0026 + i * 0.0015, 0])
  resin(passbook, roundedBox([0.3, 0.0016, 0.21], 0.0006), 0x24566f, [0, 0.0088, 0], [0, 0, 0.006])
  addMesh(passbook, new PlaneGeometry(0.29, 0.2), printed(createPicture(640, 441, 80, (ctx, w, h) => {
    ctx.fillStyle = '#285f7c'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#3a7896'
    for (let i = 0; i < 3; i++) {
      ctx.beginPath()
      ctx.moveTo(0, h - 120 + i * 40)
      ctx.quadraticCurveTo(w * 0.4, h - 190 + i * 46, w, h - 60 + i * 30)
      ctx.lineTo(w, h - 42 + i * 30)
      ctx.quadraticCurveTo(w * 0.4, h - 172 + i * 46, 0, h - 102 + i * 40)
      ctx.fill()
    }
    ctx.fillStyle = '#e6e4d8'
    center(ctx, 56, 700)
    ctx.fillText('普通預金', w / 2, 96)
    center(ctx, 108)
    ctx.fillText('通帳', w / 2, 212)
    ctx.fillRect(w * 0.2, 292, w * 0.6, 4)
  })), [0, 0.0105, 0], [-Math.PI / 2, 0, 0])
  passbook.position.set(0.25, 0.001, 0.1)
  passbook.rotation.y = -0.15
  object.add(passbook)
  // 壁際に立てた賞与袋。折り返しの口と、糊しろの継ぎ目
  const envelope = new Group()
  paper(envelope, roundedBox([0.24, 0.34, 0.009], 0.004), 0xd6ccb0)
  paper(envelope, worldBox(0.238, 0.0014, 0.001), 0x9c927a, [0, 0.128, 0.005])
  paper(envelope, sheet(1, 6, [1, 1], 1, (u, v) => [(u - 0.5) * (0.236 - 0.03 * (1 - v)), 0.128 + v * 0.042, 0.0056 + 0.004 * Math.sin((1 - v) * 2.6)]), 0xdfd6bc)
  addMesh(envelope, new PlaneGeometry(0.15, 0.24), printed(createPicture(320, 512, 81, (ctx, w, h) => {
    ctx.fillStyle = '#d6ccb0'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#2a2622'
    center(ctx, 164)
    ctx.fillText('賞', w / 2, 122)
    ctx.fillText('与', w / 2, 312)
    ctx.fillStyle = '#8c8470'
    ctx.fillRect(56, 440, w - 112, 5)
  })), [0, -0.022, 0.0051])
  envelope.position.set(0.08, 0.17, -0.34)
  envelope.rotation.set(-0.2, 0.05, 0)
  object.add(envelope)
  return { place: '賞与と家計', object, views: tableViews(0.68, [-0.28, 0.05, 0.05], -0.08), lighting: tableLight(18) }
}

/** 炊飯器・トースター・電気ポットの並ぶ売り場。 */
function createAppliances(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('interior', 0xdcdad4), 0xc8ccd0)
  const gloss = brush(0.3)
  const matte = brush(0.6)
  const steel = brush(0.3, 0.6)
  // 操作部。表示と、押す所の名前
  const panel = printed(createPicture(384, 224, 80, (ctx, w, h) => {
    ctx.fillStyle = '#1a1d20'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#9eb8a6'
    ctx.beginPath()
    ctx.roundRect(112, 24, 160, 92, 10)
    ctx.fill()
    ctx.fillStyle = '#1d2a22'
    center(ctx, 52, 800)
    ctx.fillText('白米', 192, 74)
    for (const [i, [name, x, y]] of ([['予約', 56, 56], ['保温', 328, 56], ['取消', 56, 164], ['メニュー', 192, 172], ['炊飯', 328, 164]] as const).entries()) {
      ctx.fillStyle = i === 4 ? '#c8752c' : '#4a5056'
      ctx.beginPath()
      ctx.roundRect(x - 44, y - 26, 88, 52, 14)
      ctx.fill()
      ctx.fillStyle = '#f0f0ea'
      center(ctx, name.length > 2 ? 19 : 28, 700)
      ctx.fillText(name, x, y + 1)
    }
  }))
  for (const [x, tone, trim] of [[-0.62, 0xd9dbd6, 0xb4b8b8], [-0.24, 0x8e2420, 0x3a1412]] as const) {
    const cooker = new Group()
    gloss(cooker, shell([[0, 0.004], [0.108, 0.004], [0.12, 0.01], [0.128, 0.05], [0.133, 0.12], [0.133, 0.158], [0.13, 0.163]], [1, 1.04], 3.4, 56), (_, y) => new Color(y < 0.012 ? 0x24272a : tone))
    steel(cooker, shell([[0.13, 0.162], [0.1345, 0.165], [0.1345, 0.171], [0.13, 0.174]], [1, 1.04], 3.4, 56), 0xa8acae)
    gloss(cooker, shell([[0.13, 0.173], [0.133, 0.18], [0.131, 0.2], [0.118, 0.218], [0.09, 0.228], [0, 0.232]], [1, 1.04], 3.4, 56), tone)
    // 蒸気の抜ける口と、蓋を開けるボタン
    matte(cooker, roundedBox([0.07, 0.012, 0.05], 0.006), trim, [0, 0.232, -0.045])
    for (let i = 0; i < 4; i++) matte(cooker, worldBox(0.05, 0.003, 0.004), 0x17191a, [0, 0.238, -0.06 + i * 0.01])
    matte(cooker, roundedBox([0.055, 0.014, 0.03], 0.006), trim, [0, 0.223, 0.098], [0.24, 0, 0])
    matte(cooker, roundedBox([0.15, 0.09, 0.014], 0.007), 0x1a1d20, [0, 0.093, 0.137], [-0.05, 0, 0])
    addMesh(cooker, new PlaneGeometry(0.137, 0.08), panel, [0, 0.0934, 0.1445], [-0.05, 0, 0])
    // 後ろへ倒した取っ手
    for (const s of [-1, 1]) matte(cooker, new CylinderGeometry(0.016, 0.016, 0.012, 20), trim, [s * 0.139, 0.17, 0], [0, 0, Math.PI / 2])
    matte(cooker, pipe([[-0.145, 0.17, 0], [-0.147, 0.2, -0.08], [-0.13, 0.215, -0.148], [0, 0.222, -0.165], [0.13, 0.215, -0.148], [0.147, 0.2, -0.08], [0.145, 0.17, 0]], 0.008, 40, 8), trim)
    cooker.position.set(x, 0, -0.08)
    object.add(cooker)
  }
  // トースター。窓の奥に、焼き網が見える
  gloss(object, roundedBox([0.42, 0.25, 0.29], 0.022), 0xd9dbd6, [0.2, 0.143, -0.1])
  for (const [dx, dz] of [[-0.17, 0.1], [0.17, 0.1], [-0.17, -0.1], [0.17, -0.1]] as const) matte(object, new CylinderGeometry(0.015, 0.013, 0.02, 16), 0x1a1c1e, [0.2 + dx, 0.01, -0.1 + dz])
  steel(object, roundedBox([0.3, 0.19, 0.012], 0.005), 0xa8acae, [0.155, 0.143, 0.047])
  const oven = createPicture(512, 288, 81, (ctx, w, h) => {
    const depth = ctx.createLinearGradient(0, 0, 0, h)
    depth.addColorStop(0, '#0e0f10')
    depth.addColorStop(0.55, '#282a2b')
    depth.addColorStop(1, '#111213')
    ctx.fillStyle = depth
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#6b4a38'
    for (const y of [46, 246]) ctx.fillRect(24, y, w - 48, 11)
    ctx.strokeStyle = '#8b9092'
    ctx.lineWidth = 5
    for (const y of [150, 176]) {
      ctx.beginPath()
      ctx.moveTo(12, y)
      ctx.lineTo(w - 12, y)
      ctx.stroke()
    }
    ctx.lineWidth = 3
    for (let x = 30; x < w; x += 25) {
      ctx.beginPath()
      ctx.moveTo(x, 150)
      ctx.lineTo(x + (x - w / 2) * 0.06, 176)
      ctx.stroke()
    }
  })
  addMesh(object, new PlaneGeometry(0.262, 0.147), new MeshStandardNodeMaterial({ map: oven, roughness: 0.18 }), [0.155, 0.135, 0.0538])
  for (const s of [-1, 1]) steel(object, new CylinderGeometry(0.006, 0.006, 0.026, 12), 0xb4b8ba, [0.155 + s * 0.1, 0.22, 0.065], [Math.PI / 2, 0, 0])
  matte(object, new CylinderGeometry(0.0085, 0.0085, 0.24, 16), 0x1e2022, [0.155, 0.22, 0.08], [0, 0, Math.PI / 2])
  // 時間と強さのつまみ。周りに目盛り
  for (const y of [0.09, 0.195]) {
    for (let i = 0; i < 9; i++) {
      const a = -2.2 + i * 0.55
      matte(object, worldBox(0.0022, 0.007, 0.001), 0x4a4e50, [0.36 + Math.sin(a) * 0.032, y + Math.cos(a) * 0.032, 0.0455], [0, 0, -a])
    }
    matte(object, turned([[0.024, 0], [0.024, 0.004], [0.02, 0.006], [0.0185, 0.024], [0.016, 0.026], [0, 0.026]], 28), 0x26292b, [0.36, y, 0.045], [Math.PI / 2, 0, 0])
    matte(object, worldBox(0.003, 0.016, 0.002), 0xe6e6e0, [0.36, y + 0.008, 0.0715])
  }
  // 電気ポット。注ぎ口・押しボタン・水量の窓・持ち手
  const pot = new Group()
  steel(pot, turned([[0.1, 0.022], [0.103, 0.03], [0.099, 0.14], [0.094, 0.25], [0.092, 0.262]], 48), (_, y) => new Color(0x9da2a4).multiplyScalar(0.94 + 0.05 * Math.sin(y * 900)))
  matte(pot, turned([[0, 0.002], [0.102, 0.002], [0.106, 0.008], [0.105, 0.024], [0.099, 0.027]], 48), 0x1c1f21)
  gloss(pot, turned([[0.094, 0.258], [0.098, 0.264], [0.098, 0.292], [0.09, 0.312], [0.066, 0.324], [0, 0.328]], 48), 0x1c1f21)
  gloss(pot, loft([{ center: [0, 0.29, 0.07], rx: 0.036, rz: 0.028 }, { center: [0, 0.29, 0.105], rx: 0.032, rz: 0.024 }, { center: [0, 0.281, 0.128], rx: 0.024, rz: 0.018 }, { center: [0, 0.272, 0.134], rx: 0.004, rz: 0.004 }], 0.4, 0, 20), 0x1c1f21)
  matte(pot, new CylinderGeometry(0.009, 0.011, 0.02, 16), 0x3a3e40, [0, 0.262, 0.115])
  gloss(pot, roundedBox([0.05, 0.01, 0.034], 0.005), 0xb4b8b8, [0, 0.328, 0.05])
  matte(pot, roundedBox([0.016, 0.13, 0.008], 0.004), 0x1c1f21, [0, 0.14, 0.0985], [-0.045, 0, 0])
  gloss(pot, worldBox(0.007, 0.11, 0.002), 0x9fb8c4, [0, 0.14, 0.1035], [-0.045, 0, 0])
  matte(pot, pipe([[-0.1, 0.28, 0], [-0.104, 0.33, 0], [-0.07, 0.372, 0], [0, 0.386, 0], [0.07, 0.372, 0], [0.104, 0.33, 0], [0.1, 0.28, 0]], 0.0085, 36, 10), 0x1c1f21)
  pot.position.set(0.62, 0, -0.06)
  object.add(pot)
  for (const [x, name, price] of [[-0.43, '炊飯器', '9,800円'], [0.2, 'トースター', '4,980円'], [0.62, '電気ポット', '6,980円']] as const) addCard(object, [x, 0.06, 0.26], [0.22, 0.11], [name, price], '#ffe14a')
  return { place: '家電の売り場', object, views: tableViews(0.92, [-0.3, 0.13, 0], 0.03), lighting: tableLight(13, 0xffffff) }
}

/** 家庭の洗濯機と洗濯かご。 */
function createWasher(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(8, 0.1, 6, 1.4), library.material('wood', 0xb89870), [0, -0.05, 0])
  addMesh(object, worldBox(8, 4, 0.1, 2.4), library.material('interior', 0xc4c6c0), [0, 1.9, -0.6])
  addMesh(object, worldBox(8, 0.09, 0.02), plain(0xd4d2ca, 0.6), [0, 0.045, -0.54])
  object.add(createWashingMachine('closed'))
  const basket = createLaundryBasket()
  basket.position.set(0.66, 0, 0.05)
  object.add(basket)
  const bottle = createDetergent()
  bottle.position.set(-0.15, 0.963, -0.18)
  object.add(bottle)
  return {
    place: '家庭の洗濯機',
    object,
    views: [new FieldCamera(32, [1, 1.3, 3], [0.2, 0.58, 0], 0.35), new FieldCamera(24, [-0.6, 0.95, 2], [0.02, 0.6, 0.1], 0.2, 0.1)],
    lighting: { key: { at: [-1.4, 2.7, 2.6], to: [0.1, 0.5, 0], intensity: 12, tint: 0xfff4e4, angle: 0.6 }, fill: { at: [1.6, 1, 1.8], intensity: 0.8, tint: 0xd0e0ff }, sky: 0.9, backdrop: 0x14130f },
  }
}

/** 足音を抑える、厚手の敷物・室内履き・椅子の脚に付けるフェルト。 */
function createSlippers(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(8, 0.1, 6, 1.4), library.material('wood', 0xb08a60), [0, -0.05, 0])
  addMesh(object, worldBox(8, 4, 0.1, 2.4), library.material('interior', 0xb8b0a0), [0, 1.9, -1.2])
  addMesh(object, worldBox(8, 0.09, 0.02), plain(0x8a7a64, 0.6), [0, 0.045, -1.14])
  const matte = brush(0.95)
  const relief = createRelief(88)
  // 毛足の長い敷物
  const rug = library.material('carpet', 0x7f8f98)
  addMesh(object, sheet(70, 50, [1.5, 1], 0.6, (u, v) => {
    const [x, z] = [(u - 0.5) * 1.5, 0.42 - v]
    return [x, 0.028 + 0.0025 * relief(x * 40, z * 40), z]
  }), rug)
  matte(object, roundedBox([1.44, 0.024, 0.94], 0.01), 0x5c6a72, [-0.03, 0.012, -0.08])
  matte(object, sheet(40, 4, [1, 1], 1, (u, v) => [(u - 0.5) * 1.42 - 0.03, 0.004 + v * 0.024, 0.421 + 0.002 * Math.sin(u * 300)]), 0x66747c)
  // 室内履き1足。底・甲の覆い・履き口の縁
  for (const [k, [x, z, turn]] of ([[-0.34, 0.02, 0.16], [-0.17, 0.05, -0.05]] as const).entries()) {
    const shoe = new Group()
    const outline = (t: number): number => (0.036 + 0.014 * Math.sin(Math.min(t * 1.25, 1) * Math.PI * 0.62) ** 2) * Math.sin(Math.min(t * 6, 1) * Math.PI * 0.5) ** 0.5 * Math.sin(Math.min((1 - t) * 6, 1) * Math.PI * 0.5) ** 0.5
    const layer = (y: number, high: number, grow: number, tone: number): void => {
      const rim = new Shape()
      const steps = 40
      for (let i = 0; i <= steps * 2; i++) {
        const [t, s] = i <= steps ? [i / steps, 1] : [2 - i / steps, -1]
        const [px, py] = [s * (outline(t) + grow), (t - 0.5) * (0.265 + grow * 2)]
        if (i === 0) rim.moveTo(px, py)
        else rim.lineTo(px, py)
      }
      matte(shoe, new ExtrudeGeometry(rim, { depth: high, bevelEnabled: false }), tone, [0, y + high, 0], [Math.PI / 2, 0, 0])
    }
    layer(0, 0.012, 0.004, 0x4c443c)
    layer(0.012, 0.012, 0.002, 0xb0a48c)
    layer(0.024, 0.004, -0.004, 0x8c9a8a)
    // つま先は手前（+Z）
    const upper = (lift: number, inner: boolean) => sheet(28, 20, [1, 1], 1, (u, v) => {
      const t = 0.5 + v * 0.49
      const a = (inner ? u : 1 - u) * Math.PI
      const wide = outline(t) + 0.004 + lift
      const high = 0.062 * Math.sin(Math.min((1 - t) * 4.2, 1) * Math.PI * 0.5) ** 0.6 + lift
      return [Math.cos(a) * wide, 0.02 + Math.sin(a) ** 0.75 * high + 0.0012 * relief(u * 14 + k, v * 14), (t - 0.5) * 0.265]
    })
    matte(shoe, upper(0, true), 0x5f7f72)
    matte(shoe, upper(-0.004, false), 0xa39a84)
    matte(shoe, pipe(Array.from({ length: 13 }, (_, i): Vec3 => {
      const a = (i / 12) * Math.PI
      return [Math.cos(a) * (outline(0.5) + 0.004), 0.022 + Math.sin(a) ** 0.75 * 0.062, 0.001]
    }), 0.0055, 30, 7), 0xa39a84)
    shoe.position.set(x, 0.03, z)
    shoe.rotation.y = turn
    object.add(shoe)
  }
  // 椅子の脚と、底に貼ったフェルト
  const wood = library.material('wood', 0x8a5c38)
  for (const [x, z] of [[0.36, -0.42], [0.78, -0.38], [0.4, -0.8], [0.8, -0.78]] as const) {
    addMesh(object, turned([[0.0155, 0.008], [0.018, 0.02], [0.023, 0.3], [0.024, 0.56]], 20), wood, [x, 0, z])
    matte(object, new CylinderGeometry(0.0175, 0.0175, 0.009, 24), 0x8c3f34, [x, 0.0045, z])
  }
  addMesh(object, roundedBox([0.52, 0.04, 0.5], 0.014, 1), wood, [0.585, 0.575, -0.6])
  for (const z of [-0.4, -0.79]) addMesh(object, roundedBox([0.4, 0.026, 0.02], 0.006, 1), wood, [0.585, 0.3, z])
  // 床に置いた、貼る前のフェルトの台紙
  matte(object, roundedBox([0.17, 0.003, 0.12], 0.001), 0xb4b2a6, [0.33, 0.034, 0.24], [0, 0.35, 0])
  for (let i = 0; i < 6; i++) {
    const [u, v] = [((i % 3) - 1) * 0.05, (Math.floor(i / 3) - 0.5) * 0.052]
    if (i === 5) continue
    matte(object, new CylinderGeometry(0.0195, 0.0195, 0.006, 26), 0x8c3f34, [0.33 + Math.cos(0.35) * u + Math.sin(0.35) * v, 0.038, 0.24 - Math.sin(0.35) * u + Math.cos(0.35) * v])
  }
  matte(object, new CylinderGeometry(0.0195, 0.0195, 0.006, 26), 0x8c3f34, [0.5, 0.035, 0.15])
  return {
    place: '足音を抑える敷物と室内履き',
    object,
    views: [new FieldCamera(27, [0.3, 0.95, 2.25], [0.07, 0.07, 0.02], 0.3), new FieldCamera(25, [-0.75, 0.55, 1.5], [-0.12, 0.09, 0], 0.2, 0.1)],
    lighting: { key: { at: [-1.5, 2.5, 1.7], to: [0.05, 0.05, 0], intensity: 13, tint: 0xfff0da, angle: 0.6 }, fill: { at: [1.8, 1.1, 1.6], intensity: 1, tint: 0xd8e4ff }, sky: 0.95, backdrop: 0x15130f },
  }
}

/** 扉の留め具。戸棚の戸の裏に、市の配る磁石の留め具を付けたところ。 */
function createDoorLatch(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const [panel, inner] = [library.material('wood', 0xa78a66), library.material('wood', 0x7c6348)]
  const [steel, matte, resin] = [brush(0.3, 0.65), brush(0.85), brush(0.4)]
  // 戸棚の口。左の戸が、手前へ開いている
  addMesh(object, worldBox(2.4, 0.03, 0.4, 0.9), inner, [0.2, 0, -0.2])
  addMesh(object, worldBox(2.4, 0.03, 0.4, 0.9), inner, [0.2, 0.62, -0.2])
  addMesh(object, worldBox(2.4, 0.62, 0.02, 0.9), inner, [0.2, 0.31, -0.39])
  addMesh(object, roundedBox([0.03, 0.62, 0.4], 0.004, 0.9, true), panel, [-0.42, 0.31, -0.2])
  addMesh(object, roundedBox([0.035, 0.62, 0.4], 0.004, 0.9, true), panel, [0.34, 0.31, -0.2])
  addMesh(object, roundedBox([0.72, 0.62, 0.022], 0.005, 0.9, true), panel, [0.71, 0.31, 0.012])
  steel(object, pipe([[0, -0.05, 0], [0, -0.045, 0.02], [0, 0.045, 0.02], [0, 0.05, 0]], 0.0046, 16, 8), 0x9a9da0, [0.42, 0.3, 0.024])
  const door = new Group()
  addMesh(door, roundedBox([0.36, 0.62, 0.022], 0.005, 0.9, true), panel, [0.18, 0.31, 0])
  // 受け金と、手前に向いた裏の丁番
  steel(door, roundedBox([0.034, 0.018, 0.003], 0.001), 0xb0b4b6, [0.325, 0.545, -0.0125])
  steel(door, turned([[0.004, 0], [0.0036, 0.0014], [0, 0.0018]], 14).rotateX(-Math.PI / 2), 0x8d9293, [0.325, 0.545, -0.014])
  door.position.set(-0.4, 0, 0.012)
  door.rotation.y = -1.25
  object.add(door)
  // 棚板の下に付けた、磁石の留め具
  resin(object, roundedBox([0.052, 0.02, 0.036], 0.004), 0x9c9a90, [0.29, 0.593, -0.026])
  steel(object, roundedBox([0.03, 0.012, 0.006], 0.001), 0x5a5e60, [0.29, 0.59, -0.006])
  for (const s of [-1, 1]) steel(object, turned([[0.0035, 0], [0.003, 0.0014], [0, 0.0018]], 14).rotateX(Math.PI), 0xb0b4b6, [0.29 + s * 0.019, 0.5825, -0.028])
  // 皿と椀
  const bowl = turned([[0, 0.006], [0.024, 0.004], [0.026, 0], [0.03, 0.006], [0.055, 0.032], [0.064, 0.058], [0.0615, 0.058], [0.052, 0.034], [0.026, 0.012], [0, 0.01]], 40)
  for (let i = 0; i < 3; i++) resin(object, bowl.clone(), i % 2 ? 0x35302c : 0x7e3a2c, [-0.2, 0.015 + i * 0.019, -0.17])
  const plate = turned([[0, 0.003], [0.05, 0], [0.056, 0.005], [0.092, 0.02], [0.093, 0.023], [0.055, 0.0085], [0, 0.007]], 44)
  for (let i = 0; i < 6; i++) resin(object, plate.clone(), i % 2 ? 0x92a2ac : 0xa9aca8, [0.02, 0.015 + i * 0.0085, -0.2])
  // 手前の台に置いた、市の配る袋と、ねじ回し
  addMesh(object, roundedBox([3, 0.05, 1.2], 0.01, 1), library.material('wood', 0x8a6440), [0.2, -0.19, 0.5])
  addMesh(object, worldBox(3, 1, 0.03, 0.9), panel, [0.2, -0.55, -0.05])
  const label = createPicture(384, 256, 91, (ctx, w, h) => {
    ctx.fillStyle = '#b6b8b0'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#2c5a74'
    ctx.fillRect(0, 0, w, 78)
    ctx.fillStyle = '#d8dcd8'
    ctx.textAlign = 'center'
    ctx.font = `900 46px ${JP_FONT}`
    ctx.fillText('扉の留め具', w / 2, 56)
    ctx.fillStyle = '#26323a'
    ctx.font = `800 32px ${JP_FONT}`
    ctx.fillText('1世帯に1袋（4個入り）', w / 2, 142, w * 0.92)
    ctx.font = `700 27px ${JP_FONT}`
    ctx.fillText('市 くらし安全課', w / 2, 208)
  })
  const print = glow(0x000000, 0, label)
  print.color.set(0xd4d4d0)
  print.roughness = 0.8
  const pack = new Group()
  addMesh(pack, new PlaneGeometry(0.15, 0.1).rotateX(-Math.PI / 2), print, [0, 0.0125, -0.02])
  matte(pack, roundedBox([0.17, 0.012, 0.2], 0.005), 0x8f979a, [0, 0.006, 0.02])
  for (let i = 0; i < 4; i++) resin(pack, roundedBox([0.03, 0.013, 0.021], 0.003), 0x9c9a90, [-0.052 + i * 0.035, 0.016, 0.075], [0, 0.2 * Math.sin(i * 4), 0])
  pack.position.set(0.19, 0.112, -0.2)
  pack.rotation.set(1.28, 0, 0.06)
  object.add(pack)
  steel(object, new CylinderGeometry(0.0032, 0.0032, 0.11, 12).rotateZ(Math.PI / 2), 0xa4a8aa, [0.37, -0.155, 0.4], [0, 0.6, 0])
  resin(object, turned([[0, 0], [0.009, 0.001], [0.0125, 0.02], [0.011, 0.05], [0.0125, 0.08], [0.006, 0.092], [0, 0.092]], 20).rotateZ(-Math.PI / 2), 0x9a4a28, [0.412, -0.152, 0.371], [0, 0.6, 0])
  return {
    place: '市が配る 扉の留め具',
    object,
    views: [new FieldCamera(37, [0.5, 0.42, 1.65], [0.05, 0.35, 0.05], 0.3), new FieldCamera(27, [0.42, 0.42, 1.05], [0.16, 0.5, 0], 0.2, 0.1)],
    lighting: { key: { at: [0.7, 1.5, 2.3], to: [0, 0.3, 0], intensity: 26, tint: 0xfff0da, angle: 0.6 }, fill: { at: [-0.2, 0.45, 1], intensity: 1.6, tint: 0xe8ecf4 }, sky: 1.5, backdrop: 0x14120f },
  }
}

/** 合鍵を刻む機械の手元。回る刃が、元の鍵の山をなぞって進む。 */
function createKeyCutting(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const [steel, matte, resin] = [brush(0.3, 0.65), brush(0.85), brush(0.4)]
  addMesh(object, roundedBox([3, 0.06, 1.6], 0.01, 1), library.material('wood', 0x8a6a48), [0, -0.03, 0])
  addMesh(object, worldBox(4, 2, 0.05, 0.9), library.material('wood', 0x6c523a), [0, 0.9, -0.7])
  const relief = createRelief(92)
  matte(object, roundedBox([0.7, 0.004, 0.5], 0.0015), (x, _y, z) => new Color(0x3c5a4c).multiplyScalar(0.92 + 0.12 * relief(x * 40, z * 40)), [0.05, 0.002, 0.22])
  // 台と、刃を回す箱
  resin(object, roundedBox([0.46, 0.05, 0.26], 0.012), 0x2f5a52, [0, 0.027, 0])
  resin(object, roundedBox([0.16, 0.2, 0.15], 0.02), 0x2f5a52, [-0.16, 0.13, -0.05])
  matte(object, roundedBox([0.1, 0.03, 0.002], 0.0008), 0xa8a698, [-0.16, 0.17, 0.0262])
  const wheel = markDynamic(new Group())
  const teeth = 44
  steel(wheel, new CylinderGeometry(0.041, 0.041, 0.007, 56).rotateZ(Math.PI / 2), 0xb0b4b6)
  for (let i = 0; i < teeth; i++) steel(wheel, worldBox(0.0075, 0.006, 0.0032).translate(0, 0.0425, 0).rotateX((i / teeth) * Math.PI * 2), i % 2 ? 0x9da1a3 : 0x7d8183)
  for (let i = 0; i < 4; i++) matte(wheel, new CylinderGeometry(0.0045, 0.0045, 0.0078, 12).rotateZ(Math.PI / 2).translate(0, 0.024, 0).rotateX((i / 4) * Math.PI * 2), 0x2a2d2f)
  steel(wheel, new CylinderGeometry(0.009, 0.009, 0.03, 18).rotateZ(Math.PI / 2), 0xa0a4a6)
  mergeStatic(wheel)
  wheel.position.set(0.095, 0.135, -0.012)
  object.add(wheel)
  steel(object, new CylinderGeometry(0.0075, 0.0075, 0.2, 18).rotateZ(Math.PI / 2), 0xa0a4a6, [0, 0.135, -0.012])
  // 横へ動く台に、元の鍵と、刻んでいる鍵が並ぶ
  const carriage = markDynamic(new Group())
  steel(carriage, roundedBox([0.25, 0.016, 0.05], 0.004), 0x9da1a3, [0, 0.07, 0.085])
  const blank = createKeyBlank(false)
  for (const [i, x] of [-0.075, 0.075].entries()) {
    steel(carriage, roundedBox([0.05, 0.03, 0.036], 0.005), 0x8d9193, [x, 0.092, 0.085])
    steel(carriage, roundedBox([0.044, 0.012, 0.036], 0.004), 0xa8acae, [x, 0.117, 0.087])
    // 鍵は、軸を横に寝かせて挟む
    steel(carriage, blank.clone().scale(2, 2, 1.4).rotateZ(Math.PI / 2), i ? 0xc0a058 : 0xa4a8aa, [x + 0.012, 0.108, 0.064])
    for (let k = 0; k < 5; k++) steel(carriage, new CylinderGeometry(0.0034, 0.0034, 0.0034, 3).rotateX(Math.PI / 2), 0x6a5a34, [x + 0.024 + k * 0.01, 0.1175 - (k % 2) * 0.0015, 0.0655])
    resin(carriage, turned([[0, 0.05], [0.006, 0.049], [0.009, 0.042], [0.0065, 0.034], [0.004, 0]], 20), 0x17191a, [x, 0.122, 0.09])
  }
  steel(carriage, pipe([[0.12, 0.07, 0.085], [0.16, 0.08, 0.11], [0.19, 0.11, 0.14]], 0.006, 14, 10), 0x9da1a3)
  resin(carriage, new SphereGeometry(0.0165, 24, 18), 0x8c2a22, [0.196, 0.122, 0.147])
  mergeStatic(carriage)
  object.add(carriage)
  // 削り屑と、仕上がった鍵
  const random = createRandom(93)
  for (let i = 0; i < 90; i++) steel(object, worldBox(0.0024, 0.0006, 0.0011), 0xc8a85a, [0.1 + (random() - 0.5) * 0.16, 0.0525, 0.04 + random() * 0.08], [0, random() * 6, 0])
  for (let i = 0; i < 5; i++) steel(object, blank.clone().scale(1.8, 1.8, 1.2), i % 2 ? 0xa4a8aa : 0xb89a50, [0.32 + (i % 3) * 0.055, 0.0055 + (i % 2) * 0.002, 0.17 + Math.floor(i / 3) * 0.09], [-Math.PI / 2, 0, i * 1.9])
  return {
    place: '合鍵を刻む機械',
    object,
    views: [new FieldCamera(26, [0.42, 0.42, 0.95], [0.05, 0.1, 0.03], 0.25), new FieldCamera(22, [0.36, 0.25, 0.52], [0.09, 0.112, 0.03], 0.15, 0.08)],
    lighting: { key: { at: [-0.7, 1.3, 1], to: [0.05, 0.08, 0], intensity: 6, tint: 0xfff0da, angle: 0.6 }, fill: { at: [0.7, 0.5, 0.8], intensity: 0.7, tint: 0xe2e8f4 }, sky: 1.2, backdrop: 0x12110f },
    update(time) {
      wheel.rotation.x = time * 31
      carriage.position.x = 0.018 + 0.02 * Math.sin(time * 0.8)
      carriage.position.z = 0.0012 * Math.abs(Math.sin(time * 5.2))
    },
  }
}

/** 道路から抜き取った、舗装の見本。 */
function createCoreSamples(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const [resin, matte, steel] = [brush(0.45), brush(0.85), brush(0.3, 0.65)]
  addMesh(object, roundedBox([3.2, 0.06, 1.7], 0.01, 1), library.material('paintedMetal', 0x7c8386, 0.2), [0, -0.03, 0])
  addMesh(object, worldBox(5, 2.4, 0.05, 1.2), library.material('interior', 0x6c7276), [0, 1, -0.85])
  // 受け皿に立てた3本。真ん中の1本だけ、上から割れが走る
  const samples = [[-0.23, -0.06, 0.3, false, 0.4], [0.02, 0.04, 0.27, true, -1.7], [0.27, -0.05, 0.31, false, 2.8]] as const
  samples.forEach(([x, z, tall, cracked, turn], i) => {
    resin(object, turned([[0, 0], [0.085, 0], [0.09, 0.006], [0.09, 0.014], [0.084, 0.014], [0.082, 0.007], [0, 0.007]], 48), 0x2c5a78, [x, 0, z])
    const core = createPavementCore(140 + i * 2, [0.05, tall], cracked)
    core.position.set(x, 0.007, z)
    core.rotation.y = turn
    object.add(core)
    addCard(object, [x, 0.022, z + 0.125], [0.12, 0.045], [['3番 良好', '7番 ひび割れ', '9番 良好'][i]], '#c4c1b4', '#20242a')
    // 抜き取るときにこぼれた、砕石の粒
    const random = createRandom(150 + i)
    for (let k = 0; k < 16; k++) {
      const [a, r] = [random() * 6.3, 0.095 + random() * 0.05]
      const size = 0.002 + random() * 0.003
      matte(object, new DodecahedronGeometry(size, 0), random() < 0.5 ? 0x5a564e : 0x2a2a2c, [x + Math.cos(a) * r, size * 0.8, z + Math.sin(a) * r], [k, k * 2, 0])
    }
  })
  // 長さを測る物差しと、削り取る機械の刃
  const ruler = createPicture(1024, 80, 146, (ctx, w, h) => {
    ctx.fillStyle = '#a9adab'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#16181a'
    for (let mm = 0; mm <= 300; mm += 2) ctx.fillRect((mm / 300) * (w - 20) + 10, 0, 1.6, mm % 10 === 0 ? 34 : 18)
    ctx.font = `700 24px ${JP_FONT}`
    ctx.textAlign = 'center'
    for (let cm = 5; cm < 30; cm += 5) ctx.fillText(String(cm), (cm / 30) * (w - 20) + 10, 64)
  })
  addMesh(object, roundedBox([0.31, 0.003, 0.026], 0.001), library.material('paintedMetal', 0xa4a8aa, 0.6), [-0.02, 0.0015, 0.27], [0, 0.07, 0])
  addMesh(object, new PlaneGeometry(0.306, 0.024).rotateX(-Math.PI / 2), printed(ruler), [-0.02, 0.0034, 0.27], [0, 0.07, 0])
  const bit = new Group()
  steel(bit, new CylinderGeometry(0.056, 0.056, 0.2, 48, 1, true), 0x9a9fa1)
  steel(bit, new CylinderGeometry(0.0525, 0.0525, 0.2, 48, 1, true).scale(-1, 1, 1), 0x5c6062)
  for (let i = 0; i < 9; i++) steel(bit, roundedBox([0.012, 0.012, 0.024], 0.002), 0xb09a5a, [Math.cos((i / 9) * 6.283) * 0.054, 0.103, Math.sin((i / 9) * 6.283) * 0.054], [0, (-i / 9) * 6.283, 0])
  bit.rotation.set(Math.PI / 2 - 0.1, 0, 0.55)
  bit.position.set(0.52, 0.06, 0.08)
  object.add(bit)
  return {
    place: '抜き取った舗装の見本',
    object,
    views: [new FieldCamera(32, [0.3, 0.44, 1.32], [0.06, 0.1, 0], 0.25), new FieldCamera(24, [0.2, 0.34, 0.95], [0.02, 0.13, 0], 0.15, 0.1)],
    lighting: { key: { at: [-0.9, 1.5, 1.2], to: [0, 0.1, 0], intensity: 8, tint: 0xfff2e0, angle: 0.6 }, fill: { at: [0.9, 0.5, 0.9], intensity: 0.8, tint: 0xdfe8f6 }, sky: 1.2, backdrop: 0x101214 },
  }
}

/** 菅で編んだ笠と、編みかけの笠・干した菅の束。 */
function createStrawHats(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x8a6a48), 0x9c917c)
  const [matte, steel] = [brush(0.85), brush(0.3, 0.65)]
  // 敷いた筵
  const mat = sheet(120, 60, [1.7, 1], 1, (u, v) => [(u - 0.5) * 1.7, 0.006 + 0.002 * Math.sin(u * 377) * Math.cos(v * 40), (0.5 - v) * 0.96])
  matte(object, mat, (x, _y, z) => new Color(0x9a8a58).multiplyScalar(0.86 + 0.08 * Math.sin(x * 190) + 0.07 * Math.sin(z * 31 + x * 5)), [0, 0, 0.06])
  // 仕上がった笠。1つは置き、2つは重ねて、奥へ立てかける
  const hats: readonly (readonly [Vec3, Vec3])[] = [[[-0.26, 0.012, 0.2], [0, 0.4, 0]], [[-0.44, 0.17, -0.24], [1.12, 0, 0.1]], [[-0.4, 0.172, -0.16], [1.06, 0, -0.06]]]
  hats.forEach(([at, turn], i) => {
    const hat = createStrawHat(20 + i, false)
    hat.position.set(...at)
    hat.rotation.set(...turn)
    object.add(hat)
  })
  // 編みかけ。竹の骨が見え、途中まで菅が渡してある
  const half = new Group()
  const [wide, tall] = [0.225, 0.135]
  const rise = (r: number): number => tall * (1 - r ** 1.18)
  const bamboo = 0xb89a5a
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2
    matte(half, pipe([[0, rise(0), 0], [Math.sin(a) * wide * 0.5, rise(0.5), Math.cos(a) * wide * 0.5], [Math.sin(a) * wide, 0.002, Math.cos(a) * wide]], 0.0024, 10, 5), bamboo)
  }
  for (const r of [0.34, 0.67, 1]) matte(half, new TorusGeometry(wide * r, r === 1 ? 0.0052 : 0.0028, 8, 72).rotateX(Math.PI / 2), bamboo, [0, rise(r) + 0.001, 0])
  const random = createRandom(231)
  const blades = Array.from({ length: 140 }, () => 0.78 + random() * 0.34)
  const leaf = tinted(sheet(140, 20, [1, 1], 1, (u, v) => {
    const a = -u * 4.1 + 0.9
    const r = 0.02 + (1 - v) * 0.98
    return [Math.sin(-a) * r * wide, rise(r) + 0.005 + 0.0012 * Math.abs(Math.sin(a * 80)), Math.cos(-a) * r * wide]
  }), (x, _y, z) => new Color(0xbfa262).multiplyScalar(blades[Math.floor((Math.atan2(x, z) / 6.2832 + 1) * 140) % 140]))
  addMesh(half, leaf, new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.85, side: DoubleSide }))
  // 次に渡す1本が、縁から伸びている
  for (const [a, reach] of [[-1.02, 0.36], [-1.12, 0.31]] as const) {
    matte(half, pipe([[0, tall + 0.008, 0], [Math.sin(a) * wide * 0.6, rise(0.6) + 0.008, Math.cos(a) * wide * 0.6], [Math.sin(a) * wide, 0.012, Math.cos(a) * wide], [Math.sin(a) * reach, 0.004, Math.cos(a) * reach]], 0.0026, 20, 4), 0xc8ae70)
  }
  half.position.set(0.27, 0.012, 0.12)
  half.rotation.set(0.12, 2.5, 0)
  object.add(half)
  // 干した菅の束。根元と中ほどを、縄で結わえてある
  const sheaf = new Group()
  for (let i = 0; i < 120; i++) {
    const [a, r] = [random() * 6.283, Math.sqrt(random()) * 0.036]
    const [y, z, spread] = [Math.sin(a) * r, Math.cos(a) * r, 1.5 + random() * 0.9]
    matte(sheaf, pipe([[-0.44 + random() * 0.03, y, z], [0, y * 0.9, z * 0.9], [0.4 + random() * 0.16, y * spread - 0.012, z * spread]], 0.0021, 5, 4), new Color(random() < 0.3 ? 0x98924e : 0xb49e5c).multiplyScalar(0.8 + random() * 0.35))
  }
  for (const x of [-0.3, 0.06]) for (let k = 0; k < 3; k++) matte(sheaf, new TorusGeometry(0.0385, 0.0042, 6, 30).rotateY(Math.PI / 2), 0x7c6434, [x + k * 0.0075, 0, 0])
  sheaf.position.set(0.24, 0.048, -0.25)
  sheaf.rotation.y = -0.12
  object.add(sheaf)
  // 糸巻きと、握りばさみ
  matte(object, turned([[0, 0], [0.026, 0], [0.026, 0.006], [0.016, 0.009], [0.021, 0.014], [0.021, 0.042], [0.016, 0.047], [0.026, 0.05], [0.026, 0.056], [0, 0.056]], 28), (_x, y) => new Color(y > 0.012 && y < 0.044 ? 0xb8b0a0 : 0x8a6238), [0.0, 0.01, 0.34])
  const scissors = new Group()
  steel(scissors, pipe([[0.012, 0, 0], [0.013, 0, -0.045], [0, 0, -0.06], [-0.013, 0, -0.045], [-0.012, 0, 0]], 0.0034, 30, 8), 0x3c4044)
  for (const s of [-1, 1]) steel(scissors, loft([{ center: [s * 0.012, 0, 0], rx: 0.0055, rz: 0.004 }, { center: [s * 0.006, 0.05, 0], rx: 0.008, rz: 0.002 }, { center: [s * 0.001, 0.085, 0], rx: 0.001, rz: 0.001 }], 0.4, 0, 12).rotateX(Math.PI / 2), 0x9aa0a4)
  scissors.position.set(0.08, 0.014, 0.33)
  scissors.rotation.y = 0.7
  object.add(scissors)
  return {
    place: '菅を編んだ笠',
    object,
    views: [new FieldCamera(30, [0.36, 0.72, 1.62], [-0.02, 0.09, 0], 0.25), new FieldCamera(24, [0.5, 0.52, 1.05], [0.2, 0.06, 0.1], 0.15, 0.1)],
    lighting: { key: { at: [-1.4, 1.9, 1.3], to: [0, 0.05, 0], intensity: 13, tint: 0xfff0d8, angle: 0.6 }, fill: { at: [1.4, 0.9, 1.4], intensity: 1.1, tint: 0xdfe8ff }, sky: 1, backdrop: 0x14110c },
  }
}

/** 旧澤見トンネルが開通した頃の、白黒の写真。人は写っていない。 */
function createTunnelPhoto(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('cloth', 0x4a4438), 0x8f8878)
  const [matte, resin] = [brush(0.8), brush(0.4)]
  const photo = createPicture(1024, 724, 232, (ctx, w, h) => {
    const random = createRandom(233)
    const grey = (level: number, alpha = 1): string => `rgba(${level * 1.02 | 0}, ${level * 0.95 | 0}, ${level * 0.82 | 0}, ${alpha})`
    ctx.fillStyle = grey(196)
    ctx.fillRect(0, 0, w, h)
    // 山の斜面と木立
    ctx.fillStyle = grey(74)
    ctx.fillRect(0, 250, w, 352)
    for (let row = 0; row < 11; row++) {
      for (let x = -20; x < w + 30; x += 17) {
        const y = 60 + row * 46 + Math.abs(x - w / 2) * -0.06 + random() * 26
        const size = 26 + random() * 22
        ctx.fillStyle = grey(150 - row * 9 + random() * 26, 0.92)
        ctx.beginPath()
        ctx.moveTo(x, y - size * 1.7)
        ctx.lineTo(x + size * 0.62, y + size)
        ctx.lineTo(x - size * 0.62, y + size)
        ctx.fill()
      }
    }
    // 坑口の石積み
    ctx.fillStyle = grey(150)
    ctx.fillRect(236, 218, 552, 380)
    for (let row = 0; row < 14; row++) {
      for (let k = -1; k < 10; k++) {
        ctx.fillStyle = grey(138 + random() * 40)
        const [from, to] = [Math.max(238, 238 + k * 62 + (row % 2) * 31), Math.min(786, 297 + k * 62 + (row % 2) * 31)]
        if (to > from) ctx.fillRect(from, 220 + row * 27, to - from, 24)
      }
    }
    ctx.fillStyle = grey(176)
    ctx.fillRect(216, 196, 592, 26)
    const arch = (r: number): void => {
      ctx.beginPath()
      ctx.moveTo(512 - r, 600)
      ctx.lineTo(512 - r, 440)
      ctx.arc(512, 440, r, Math.PI, 0)
      ctx.lineTo(512 + r, 600)
      ctx.fill()
    }
    ctx.fillStyle = grey(190)
    arch(166)
    ctx.strokeStyle = grey(104)
    ctx.lineWidth = 3
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI + (i / 16) * Math.PI
      ctx.beginPath()
      ctx.moveTo(512 + Math.cos(a) * 136, 440 + Math.sin(a) * 136)
      ctx.lineTo(512 + Math.cos(a) * 166, 440 + Math.sin(a) * 166)
      ctx.stroke()
    }
    ctx.fillStyle = grey(30)
    arch(136)
    // 向こう側の口の明かり
    ctx.fillStyle = grey(172)
    ctx.beginPath()
    ctx.arc(512, 520, 13, Math.PI, 0)
    ctx.lineTo(525, 536)
    ctx.lineTo(499, 536)
    ctx.fill()
    ctx.fillStyle = grey(206)
    ctx.fillRect(408, 226, 208, 44)
    ctx.fillStyle = grey(44)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '700 32px "Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'
    ctx.fillText('道隧見澤', 512, 249)
    // 踏み固められた道と、祝いの幕
    ctx.fillStyle = grey(184)
    ctx.beginPath()
    ctx.moveTo(400, 596)
    ctx.lineTo(624, 596)
    ctx.lineTo(850, h)
    ctx.lineTo(150, h)
    ctx.fill()
    ctx.fillStyle = grey(112)
    ctx.beginPath()
    ctx.moveTo(0, 560)
    ctx.lineTo(400, 596)
    ctx.lineTo(150, h)
    ctx.lineTo(0, h)
    ctx.moveTo(w, 560)
    ctx.lineTo(624, 596)
    ctx.lineTo(850, h)
    ctx.lineTo(w, h)
    ctx.fill()
    for (let i = 0; i < 1500; i++) {
      ctx.fillStyle = grey(random() < 0.5 ? 90 : 210, 0.25)
      ctx.fillRect(random() * w, 590 + random() * 134, 2 + random() * 6, 1.5)
    }
    for (const s of [-1, 1]) {
      ctx.strokeStyle = grey(92)
      ctx.lineWidth = 9
      ctx.beginPath()
      ctx.moveTo(512 + s * 236, 610)
      ctx.lineTo(512 + s * 236, 190)
      ctx.stroke()
    }
    const droop = (x: number): number => 206 + 46 * (1 - ((x - 512) / 236) ** 2)
    ctx.lineWidth = 2.5
    ctx.beginPath()
    for (let x = 276; x <= 748; x += 8) ctx.lineTo(x, droop(x) - 24)
    ctx.stroke()
    for (let i = 0; i < 15; i++) {
      const x = 292 + i * 31
      ctx.fillStyle = grey(i % 2 ? 228 : 118)
      ctx.beginPath()
      ctx.moveTo(x - 12, droop(x) - 23)
      ctx.lineTo(x + 12, droop(x) - 23)
      ctx.lineTo(x, droop(x) + 5)
      ctx.fill()
    }
    // 粒子・褪せた縁・折り目
    for (let i = 0; i < 16000; i++) {
      ctx.fillStyle = grey(random() < 0.5 ? 20 : 235, 0.06)
      ctx.fillRect(random() * w, random() * h, 2, 2)
    }
    const fade = ctx.createRadialGradient(w / 2, h / 2, h * 0.4, w / 2, h / 2, h * 0.9)
    fade.addColorStop(0, 'rgba(206, 190, 150, 0)')
    fade.addColorStop(1, 'rgba(206, 190, 150, 0.45)')
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = 'rgba(232, 222, 196, 0.5)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(w, h - 120)
    ctx.lineTo(w - 96, h)
    ctx.stroke()
  })
  // 厚い台紙の写真帳。見開きの片側だけが見える
  const album = new Group()
  matte(album, roundedBox([1.06, 0.026, 0.72], 0.01), 0x2c2620, [0, 0.013, 0])
  for (let i = 0; i < 4; i++) matte(album, roundedBox([1.02 - i * 0.004, 0.004, 0.69], 0.001), 0x8f8468, [0, 0.0285 + i * 0.0046, 0])
  addMesh(album, new PlaneGeometry(0.66, 0.472).rotateX(-Math.PI / 2), new MeshStandardNodeMaterial({ color: 0xb8ac90, roughness: 0.6 }), [-0.06, 0.0452, -0.05])
  addMesh(album, new PlaneGeometry(0.622, 0.44).rotateX(-Math.PI / 2), new MeshStandardNodeMaterial({ map: photo, roughness: 0.55 }), [-0.06, 0.046, -0.05])
  // 写真の四隅を留める、三角の台紙
  const mount = new Shape()
  mount.moveTo(0, 0)
  mount.lineTo(0.055, 0)
  mount.lineTo(0, 0.055)
  for (const [x, z, turn] of [[-1, 1, 0], [1, 1, Math.PI / 2], [1, -1, Math.PI], [-1, -1, -Math.PI / 2]] as const) matte(album, new ExtrudeGeometry(mount, { depth: 0.0012, bevelEnabled: false }).rotateX(-Math.PI / 2).rotateY(turn), 0x3a3228, [-0.06 + x * 0.315, 0.0458, -0.05 + z * 0.224])
  const caption = printed(lettering(512, 72, '#b0a486', '#2a241a', ['旧澤見トンネル 開通の日']))
  addMesh(album, new PlaneGeometry(0.34, 0.048).rotateX(-Math.PI / 2), caption, [-0.06, 0.0458, 0.246])
  album.rotation.y = 0.07
  object.add(album)
  // 白い手袋と、虫眼鏡
  const glass = new Group()
  resin(glass, new TorusGeometry(0.062, 0.006, 10, 48).rotateX(Math.PI / 2), 0x24221f)
  resin(glass, pipe([[0.066, 0, 0], [0.09, 0.002, 0], [0.18, 0.002, 0]], 0.0085, 16, 12), 0x4a2c1a)
  glass.position.set(0.44, 0.053, 0.2)
  glass.rotation.y = -0.7
  object.add(glass)
  return {
    place: '開通した頃の写真',
    object,
    views: [new FieldCamera(31, [0.16, 1.32, 1.05], [0.02, 0.04, 0.06], 0.2), new FieldCamera(24, [0.06, 0.86, 0.66], [-0.05, 0.05, -0.06], 0.12, 0.1)],
    lighting: { key: { at: [-1.6, 2, 0.4], to: [0, 0.05, 0], intensity: 10, tint: 0xffeed8, angle: 0.6 }, fill: { at: [1.4, 1.2, 1.2], intensity: 0.8, tint: 0xdfe8ff }, sky: 1, backdrop: 0x12110f },
  }
}

/** 市制70年の、昔の街の写真帳。貼った写真と、記念のメダル。 */
function createCityAlbum(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x7a5434), 0x8a7c68)
  const [matte, steel] = [brush(0.8), brush(0.35, 0.65)]
  const album = new Group()
  matte(album, roundedBox([1.44, 0.024, 0.86], 0.01), 0x4a1c20, [0, 0.012, 0])
  const page = library.material('cardboard', 0x9a8c70)
  for (const s of [-1, 1]) {
    // 綴じ目へ向かって、わずかに膨らむ頁
    addMesh(album, sheet(18, 1, [0.68, 0.8], 0.7, (u, v) => [s * 0.345 + (u - 0.5) * 0.68, 0.032 + 0.016 * Math.sin((s > 0 ? 1 - u : u) * Math.PI) ** 0.8, (0.5 - v) * 0.8]), page)
  }
  const mounts = [[-0.47, -0.17, 0, -0.05], [-0.23, 0.2, 1, 0.04], [0.36, -0.16, 2, 0.02], [0.34, 0.21, 3, -0.04]] as const
  for (const [x, z, kind, turn] of mounts) {
    const wide = kind === 2 ? 0.48 : 0.4
    const high = (wide * 540) / 768
    const print = new Group()
    matte(print, worldBox(wide + 0.03, 0.003, high + 0.03), 0xb4aa90)
    addMesh(print, new PlaneGeometry(wide, high).rotateX(-Math.PI / 2), new MeshStandardNodeMaterial({ map: createOldTownPhoto(kind), roughness: 0.5 }), [0, 0.0022, 0])
    print.position.set(x + (kind === 0 ? 0.08 : 0), 0.056, z)
    print.rotation.y = turn
    album.add(print)
  }
  album.rotation.y = 0.05
  object.add(album)
  // 箱に入った記念のメダルと、紅白のひも
  matte(object, roundedBox([0.24, 0.035, 0.24], 0.012), 0x1c2a4a, [0.94, 0.018, 0.2], [0, -0.3, 0])
  matte(object, roundedBox([0.2, 0.004, 0.2], 0.002), 0x5a1c24, [0.94, 0.037, 0.2], [0, -0.3, 0])
  steel(object, new CylinderGeometry(0.075, 0.075, 0.01, 48), 0xb08c40, [0.94, 0.043, 0.2])
  steel(object, new TorusGeometry(0.066, 0.004, 8, 48).rotateX(Math.PI / 2), 0xc8a458, [0.94, 0.049, 0.2])
  addMesh(object, new PlaneGeometry(0.09, 0.045).rotateX(-Math.PI / 2), printed(lettering(256, 128, '#8a6c30', '#33240c', ['70年'])), [0.94, 0.0486, 0.2], [0, -0.3, 0])
  for (const [k, tone] of [0x9c2024, 0xb0aa9c].entries()) matte(object, pipe([[0.8, 0.008, -0.2 + k * 0.03], [0.95, 0.01, -0.28 + k * 0.03], [1.05, 0.009, -0.16 + k * 0.03], [1.2, 0.008, -0.22 + k * 0.03]], 0.007, 30, 8), tone)
  return {
    place: '市が保管する昔の写真',
    object,
    views: [new FieldCamera(33, [0.2, 1.42, 1.3], [0.06, 0.03, 0.04], 0.2), new FieldCamera(24, [-0.1, 0.9, 0.7], [-0.24, 0.05, -0.02], 0.12, 0.1)],
    lighting: { key: { at: [-1.6, 2.1, 0.5], to: [0, 0.05, 0], intensity: 11, tint: 0xffeed8, angle: 0.65 }, fill: { at: [1.4, 1.2, 1.2], intensity: 0.8, tint: 0xdfe8ff }, sky: 1, backdrop: 0x12110f },
  }
}

/** 水槽の掃除の前に並べた、空気の筒・水中めがね・足ひれ・ブラシ。 */
function createDivingGear(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const [gloss, matte, steel] = [brush(0.3, 0.1), brush(0.8), brush(0.3, 0.65)]
  addMesh(object, worldBox(5, 0.08, 2.4, 0.9), library.material('concrete', 0x5c6a70, 0.5), [0, -0.04, 0])
  addMesh(object, worldBox(7, 3.4, 0.1, 1.6), library.material('interior', 0x4c6470), [0, 1, -1.1])
  // 滑り止めの敷物
  matte(object, roundedBox([1.75, 0.012, 0.86], 0.004), 0x2a4450, [0, 0.006, 0.04])
  // 空気の筒を2本、立てた枠に固定してある
  for (const [i, x] of [-0.56, -0.34].entries()) {
    steel(object, turned([[0, 0], [0.066, 0.004], [0.088, 0.04], [0.088, 0.5], [0.07, 0.555], [0.028, 0.585], [0.026, 0.61], [0, 0.61]], 36), (_x, y) => new Color(y > 0.46 ? (i ? 0x3a8aa0 : 0xb8702c) : y < 0.05 ? 0x24282c : 0xa8a68e), [x, 0.012, -0.24])
    steel(object, new CylinderGeometry(0.02, 0.024, 0.05, 18), 0x8d9296, [x, 0.645, -0.24])
    steel(object, new CylinderGeometry(0.013, 0.013, 0.1, 14).rotateZ(Math.PI / 2), 0x8d9296, [x, 0.652, -0.24])
    matte(object, new CylinderGeometry(0.022, 0.022, 0.024, 12).rotateZ(Math.PI / 2), 0x17191c, [x + 0.06, 0.652, -0.24])
  }
  for (const y of [0.14, 0.42]) matte(object, roundedBox([0.48, 0.03, 0.02], 0.004), 0x1c2024, [-0.45, y, -0.145])
  // 筒の口から垂れた、呼吸の管
  matte(object, pipe([[-0.34, 0.66, -0.22], [-0.24, 0.62, -0.05], [-0.2, 0.3, 0.04], [-0.16, 0.05, 0.16], [-0.05, 0.03, 0.26]], 0.011, 50, 10), 0x15181b)
  gloss(object, new CylinderGeometry(0.036, 0.04, 0.03, 28), 0x1e2226, [-0.02, 0.032, 0.28])
  gloss(object, new CylinderGeometry(0.022, 0.022, 0.004, 24), 0xb8702c, [-0.02, 0.049, 0.28])
  // 水中めがね
  const mask = new Group()
  gloss(mask, roundedBox([0.17, 0.09, 0.055], 0.024), 0x17191c)
  gloss(mask, roundedBox([0.142, 0.062, 0.008], 0.004), 0x58808e, [0, 0, 0.028])
  gloss(mask, roundedBox([0.032, 0.05, 0.03], 0.012), 0x17191c, [0, -0.036, 0.03])
  matte(mask, pipe([[-0.084, 0, -0.01], [-0.11, 0.004, -0.09], [0, 0.01, -0.15], [0.11, 0.004, -0.09], [0.084, 0, -0.01]], 0.0085, 40, 8), 0x101214)
  mask.position.set(-0.33, 0.056, 0.2)
  mask.rotation.set(-0.22, 0.24, 0)
  object.add(mask)
  // 足ひれ
  for (const [x, turn] of [[0.22, 0.1], [0.41, -0.06]] as const) {
    const fin = new Group()
    matte(fin, sheet(24, 24, [1, 1], 1, (u, v) => [(u - 0.5) * (0.1 + 0.1 * v), 0.03 - 0.018 * v + 0.006 * Math.cos(u * 25), 0.05 - v * 0.44]), (x2) => new Color(0x24788e).multiplyScalar(0.86 + 0.2 * Math.cos(x2 * 130)))
    for (const s of [-1, 1]) matte(fin, pipe([[s * 0.05, 0.034, 0.06], [s * 0.075, 0.026, -0.18], [s * 0.1, 0.018, -0.39]], 0.0085, 16, 8), 0x15181b)
    matte(fin, loft([{ center: [0, 0.034, -0.02], rx: 0.052, rz: 0.024 }, { center: [0, 0.042, 0.06], rx: 0.055, rz: 0.036 }, { center: [0, 0.046, 0.15], rx: 0.05, rz: 0.04 }, { center: [0, 0.044, 0.19], rx: 0.036, rz: 0.034 }], 0.3, 0, 24), 0x17191c)
    fin.position.set(x, 0.014, 0.1)
    fin.rotation.y = turn
    object.add(fin)
  }
  // 藻を落とすブラシ。毛先に、緑の藻が残っている
  const random = createRandom(236)
  for (const [x, z, turn, tone] of [[-0.02, 0.1, 0.3, 0xb86428], [0.6, 0.12, -0.35, 0x3a7a58]] as const) {
    const tool = new Group()
    gloss(tool, roundedBox([0.21, 0.024, 0.066], 0.009), tone, [0, 0.05, 0])
    gloss(tool, pipe([[-0.07, 0.058, 0], [-0.05, 0.1, 0], [0.05, 0.1, 0], [0.07, 0.058, 0]], 0.0095, 30, 10), tone)
    for (let i = 0; i < 24; i++) for (let k = 0; k < 6; k++) {
      const lean = (random() - 0.5) * 0.22
      matte(tool, new CylinderGeometry(0.0034, 0.0026, 0.036, 5), (_x, y) => new Color(y < 0 ? 0x5c7a3c : 0xaaa690), [-0.094 + i * 0.0082, 0.02, -0.026 + k * 0.0104], [lean, 0, lean])
    }
    tool.position.set(x, 0.012, z)
    tool.rotation.y = turn
    object.add(tool)
  }
  // 重りの帯と、水を汲んだ桶
  for (let i = 0; i < 5; i++) steel(object, roundedBox([0.07, 0.05, 0.034], 0.01), 0x5c6468, [0.62 + i * 0.012, 0.037, -0.02 - i * 0.078], [0, 1.45, 0])
  matte(object, pipe([[0.6, 0.03, 0.08], [0.632, 0.05, -0.1], [0.672, 0.05, -0.34], [0.72, 0.025, -0.46]], 0.012, 24, 8), 0x1a1e22)
  gloss(object, turned([[0, 0.004], [0.12, 0], [0.128, 0.01], [0.158, 0.25], [0.166, 0.256], [0.166, 0.266], [0.15, 0.262], [0.122, 0.02], [0, 0.016]], 44), 0x4a7488, [0.2, 0.012, -0.36])
  steel(object, pipe([[-0.16, 0.25, 0], [-0.13, 0.17, 0.12], [0, 0.13, 0.19], [0.13, 0.17, 0.12], [0.16, 0.25, 0]], 0.0035, 40, 6), 0x9aa0a4, [0.2, 0.012, -0.36])
  // 床にこぼれた水の粒
  for (let i = 0; i < 46; i++) {
    const size = 0.003 + random() ** 2 * 0.012
    gloss(object, new SphereGeometry(1, 10, 6).scale(size, size * 0.22, size * 0.8), 0x3c5560, [(random() - 0.5) * 1.5, 0.012, -0.34 + random() * 0.76])
  }
  return {
    place: '清掃に使う道具',
    object,
    views: [new FieldCamera(32, [0.42, 1.0, 2.1], [0, 0.17, 0], 0.25), new FieldCamera(26, [0.5, 0.62, 1.4], [0.1, 0.06, 0.02], 0.15, 0.1)],
    lighting: { key: { at: [-1.2, 2, 1.7], to: [0, 0.1, 0], intensity: 26, tint: 0xf4f6fa, angle: 0.6 }, fill: { at: [1.6, 0.9, 0.9], intensity: 2.4, tint: 0xa8dcf0 }, sky: 1.9, backdrop: 0x0c1418 },
  }
}

/** 雪道に備えて、チェーンを巻いたタイヤ。 */
function createTireChain(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const [rubber, steel, snow, gloss] = [brush(0.9), brush(0.32, 0.7), brush(0.9), brush(0.34, 0.2)]
  const relief = createRelief(151)
  // 車輪の通った溝のある、踏み固めた雪
  snow(object, sheet(90, 70, [1, 1], 1, (u, v) => {
    const [x, z] = [(u - 0.5) * 6, 2.2 - v * 5]
    return [x, 0.05 * relief(x * 1.6, z * 1.6) + 0.018 * relief(x * 7, z * 7) - 0.045 * Math.exp(-(((z + 0.02) / 0.16) ** 2)) * smooth(0.2, -0.3, x), z]
  }), (x, y, z) => new Color(0xb4bcc8).multiplyScalar(0.94 + 0.09 * relief(x * 9, z * 9) + y))
  const [r, half] = [0.33, 0.108]
  const tire = new Group()
  rubber(tire, turned([[r * 0.66, -half], [r * 0.93, -half], [r * 0.985, -half * 0.8], [r, -half * 0.5], [r, half * 0.5], [r * 0.985, half * 0.8], [r * 0.93, half], [r * 0.66, half]], 96).rotateX(Math.PI / 2), 0x202123)
  // 溝の深い、冬用の踏み面。側面の文字は、読めない大きさの浮き彫りにする
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2
    for (const [z, skew] of [[-0.078, 0.3], [-0.026, -0.25], [0.026, 0.25], [0.078, -0.3]]) {
      rubber(tire, roundedBox([0.012, 0.026, 0.043], 0.003).rotateX(skew).translate(r + 0.002, 0, z).rotateZ(a), 0x1a1b1c)
    }
  }
  for (const [ring, tone] of [[0.9, 0x292a2c], [0.75, 0x292a2c]] as const) rubber(tire, new TorusGeometry(r * ring, 0.003, 6, 96), tone, [0, 0, half + 0.001])
  // 銀の輪
  steel(tire, turned([[r * 0.67, 0.09], [r * 0.64, 0.094], [r * 0.6, 0.06], [r * 0.58, 0]], 72).rotateX(Math.PI / 2), 0x9a9fa2)
  rubber(tire, new CylinderGeometry(r * 0.6, r * 0.6, 0.02, 48).rotateX(Math.PI / 2), 0x151617)
  for (let i = 0; i < 7; i++) steel(tire, sheet(4, 10, [1, 1], 1, (u, v) => {
    const at = 0.03 + v * r * 0.6
    const w = (0.05 + 0.02 * v ** 2) * (0.5 - u)
    return [at, w, 0.075 + 0.02 * v - Math.abs(u - 0.5) * 0.05]
  }).rotateZ((i / 7) * Math.PI * 2), 0x9a9fa2)
  steel(tire, new CylinderGeometry(0.045, 0.05, 0.03, 32).rotateX(Math.PI / 2), 0x8d9295, [0, 0, 0.08])
  // 踏み面を斜めに渡る鎖と、側面をつなぐ輪
  const link = new TorusGeometry(0.0125, 0.0036, 7, 14).scale(1.35, 1, 1)
  const chain = (points: readonly Vec3[]): void => {
    for (let i = 0; i + 1 < points.length; i++) {
      const [a, b] = [new Vector3(...points[i]), new Vector3(...points[i + 1])]
      const mesh = steel(tire, link.clone(), 0xa4a9ab)
      mesh.position.copy(a).add(b).multiplyScalar(0.5)
      mesh.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), b.sub(a).normalize())
      mesh.rotateX(i % 2 ? 0.7 : -0.7)
    }
  }
  const rim = (a: number, z: number, out: number): Vec3 => [Math.cos(a) * out, Math.sin(a) * out, z]
  for (let i = 0; i < 12; i++) {
    const [from, to] = [(i / 12) * Math.PI * 2, ((i + (i % 2 ? 0.75 : -0.75)) / 12) * Math.PI * 2]
    chain(Array.from({ length: 11 }, (_, k) => {
      const t = k / 10
      return rim(from + (to - from) * t, (t - 0.5) * 2 * (half + 0.004), r + 0.012 - 0.018 * Math.abs(t * 2 - 1) ** 6)
    }))
    chain(Array.from({ length: 4 }, (_, k) => rim(from, half + 0.008, r + 0.006 - (k / 3) * 0.075)))
  }
  chain(Array.from({ length: 73 }, (_, k) => rim((k / 72) * Math.PI * 2, half + 0.01, r * 0.79)))
  link.dispose()
  mergeStatic(tire)
  tire.position.set(0, r - 0.025, 0)
  object.add(tire)
  // 車体の裾と、泥よけの縁
  const body = 0x55606c
  gloss(object, sheet(40, 12, [1, 1], 1, (u, v) => {
    const a = Math.PI * (1 - u)
    const arch = 0.42
    const [ex, ey] = [Math.cos(a) * arch, r + Math.max(0, Math.sin(a)) * arch]
    // 外側は、画面の外まで広がる四角にする
    const reach = Math.min(1.9 / Math.max(Math.abs(Math.cos(a)), 0.01), 1.05 / Math.max(Math.sin(a), 0.01))
    const [tx, ty] = [Math.cos(a) * reach, r + Math.sin(a) * reach]
    return [ex + (tx - ex) * v, ey + (ty - ey) * v, 0.13 + 0.05 * Math.sin(v * Math.PI * 0.8)]
  }), (x, y, z) => new Color(body).multiplyScalar(0.7 + 0.3 * smooth(0.4, 0.9, y + 0.1 * relief(x * 4, z + y * 5))))
  for (const s of [-1, 1]) gloss(object, roundedBox([1.5, 0.12, 0.12], 0.03), 0x3c444c, [s * 1.17, 0.29, 0.1])
  rubber(object, worldBox(3.6, 1.4, 0.3), 0x0c0d0e, [0, 1, -0.24])
  // 裾に付いた雪と、余った鎖・手袋
  snow(object, sheet(30, 5, [1, 1], 1, (u, v) => {
    const a = Math.PI * (1 - u)
    const deep = 0.42 - v * 0.05 * (1 + 0.8 * relief(u * 14, 2))
    return [Math.cos(a) * deep, r + Math.max(0, Math.sin(a)) * deep, 0.136 + 0.02 * Math.sin(v * Math.PI)]
  }), 0xb4bcc8)
  const mat = library.material('cloth', 0x3a4a5a)
  for (const [i, [x, z, turn]] of ([[0.62, 0.42, 0.5], [0.74, 0.34, 1.1]] as const).entries()) {
    const glove = new Group()
    addMesh(glove, roundedBox([0.1, 0.026, 0.09], 0.012), mat, [0, 0.013, 0])
    for (let k = 0; k < 4; k++) addMesh(glove, roundedBox([0.07, 0.02, 0.019], 0.009), mat, [0.075, 0.012, -0.033 + k * 0.022], [0, (k - 1.5) * -0.06, 0])
    addMesh(glove, roundedBox([0.055, 0.02, 0.022], 0.009), mat, [0.02, 0.013, 0.058], [0, -0.7, 0])
    glove.position.set(x, 0.03 + i * 0.02, z)
    glove.rotation.y = turn
    object.add(glove)
  }
  return {
    place: 'チェーンを着けたタイヤ',
    object,
    views: [new FieldCamera(30, [0.75, 0.62, 2.1], [0.08, 0.36, 0], 0.3), new FieldCamera(25, [-0.55, 0.5, 1.5], [0, 0.4, 0], 0.2, 0.1)],
    lighting: { key: { at: [1.6, 2.6, 2.6], to: [0, 0.3, 0], intensity: 22, tint: 0xeef4ff, angle: 0.6 }, fill: { at: [-1.4, 0.8, 1.8], intensity: 1.6, tint: 0xd8e4f8 }, sky: 1.7, backdrop: 0x8c98a6 },
  }
}

/** 動物園の入口の門。 */
function createZooGate(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(120, 0.2, 80, 2.4), library.material('paving', 0x9c968a), [0, -0.1, 0])
  const brick = library.material('blockWall', 0xb08464)
  const cap = library.material('concrete', 0xc8c4b8)
  const green = library.material('paintedMetal', 0x2c6848, 0.4)
  const paint = brush(0.5, 0.2)
  for (const s of [-1, 1]) {
    addMesh(object, worldBox(1.1, 4, 1.1, 1.8), brick, [s * 3.6, 2, 0])
    addMesh(object, worldBox(1.35, 0.25, 1.35), cap, [s * 3.6, 4.1, 0])
    // 門灯。台座の上の、乳白色の丸い笠
    paint(object, turned([[0, 4.22], [0.26, 4.22], [0.26, 4.25], [0.15, 4.28], [0.12, 4.33], [0.2, 4.36], [0.2, 4.39], [0, 4.39]], 24), 0x1e4a34, [s * 3.6, 0, 0])
    addMesh(object, new SphereGeometry(0.28, 32, 20), glow(0xffd090, 0.5), [s * 3.6, 4.6, 0]).castShadow = false
    paint(object, turned([[0.13, 4.83], [0.15, 4.85], [0.05, 4.9], [0.02, 4.97], [0, 4.98]], 20), 0x1e4a34, [s * 3.6, 0, 0])
    addMesh(object, worldBox(9, 1.7, 0.4, 1.8), brick, [s * 8.7, 0.85, 0])
    addMesh(object, worldBox(9, 0.15, 0.55), cap, [s * 8.7, 1.75, 0])
    // 閉園後の門扉
    addMesh(object, worldBox(2.9, 0.08, 0.06), green, [s * 1.53, 2, 0])
    addMesh(object, worldBox(2.9, 0.08, 0.06), green, [s * 1.53, 0.2, 0])
    for (const y of [0.55, 1.78]) paint(object, worldBox(2.9, 0.045, 0.04), 0x24573d, [s * 1.53, y, 0])
    for (let i = 0; i < 13; i++) {
      const x = s * (0.1 + i * 0.238)
      paint(object, new CylinderGeometry(0.022, 0.022, 2.1, 8), 0x24573d, [x, 1.15, 0])
      paint(object, turned([[0.022, 0], [0.04, 0.03], [0.036, 0.06], [0, 0.16]], 8), 0x24573d, [x, 2.19, 0])
      if (i < 12) paint(object, new TorusGeometry(0.085, 0.012, 6, 18), 0x24573d, [x + s * 0.119, 1.89, 0])
    }
    paint(object, roundedBox([0.1, 0.26, 0.1], 0.02), 0x2b3133, [s * 0.09, 1.2, 0.02])
  }
  addMesh(object, roundedBox([6.4, 0.95, 0.25], 0.05), green, [0, 3.35, 0.1])
  // 看板。両端に動物の影絵を入れ、投光器で照らしても白く飛ばない地色にする
  const sign = createPicture(1536, 202, 90, (ctx, w, h) => {
    ctx.fillStyle = '#b3aa8c'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#1d4a31'
    ctx.lineWidth = 5
    ctx.strokeRect(12, 12, w - 24, h - 24)
    ctx.fillStyle = '#143a24'
    center(ctx, 132)
    ctx.fillText('市立動物園', w / 2, h * 0.53)
    const blob = (x: number, y: number, rx: number, ry: number, turn = 0): void => {
      ctx.beginPath()
      ctx.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2)
      ctx.fill()
    }
    // 象
    blob(250, 100, 66, 42)
    blob(180, 84, 32, 32)
    blob(200, 90, 24, 33)
    for (const x of [204, 230, 272, 296]) ctx.fillRect(x - 10, 116, 21, 56)
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#143a24'
    ctx.lineWidth = 15
    ctx.beginPath()
    ctx.moveTo(158, 92)
    ctx.quadraticCurveTo(140, 130, 150, 160)
    ctx.stroke()
    // きりん
    blob(1296, 116, 46, 25, -0.12)
    for (const x of [1264, 1282, 1312, 1330]) ctx.fillRect(x - 5, 122, 10, 52)
    ctx.lineWidth = 19
    ctx.beginPath()
    ctx.moveTo(1330, 106)
    ctx.lineTo(1356, 44)
    ctx.stroke()
    blob(1370, 40, 23, 11, 0.25)
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(1354, 36)
    ctx.lineTo(1352, 22)
    ctx.stroke()
  })
  addMesh(object, new PlaneGeometry(6.1, 0.8), screen(sign, 0.12), [0, 3.35, 0.2285])
  addMesh(object, worldBox(3, 2.7, 2.4, 2), library.material('plaster', 0xdcd0b0), [-7, 1.35, 2.2])
  addMesh(object, worldBox(3.5, 0.22, 3), green, [-7, 2.8, 2.2])
  // 閉まった売り場の窓。桟と受け渡しの台
  addMesh(object, new PlaneGeometry(1.7, 0.9), plain(0x101820, 0.4), [-7, 1.6, 3.41])
  for (const y of [1.13, 2.07]) paint(object, roundedBox([1.84, 0.07, 0.08], 0.015), 0x24573d, [-7, y, 3.43])
  for (const x of [-0.885, 0, 0.885]) paint(object, roundedBox([0.07, 0.96, 0.07], 0.015), 0x24573d, [-7 + x, 1.6, 3.43])
  addMesh(object, roundedBox([2, 0.06, 0.34], 0.02), cap, [-7, 1.06, 3.5])
  addMesh(object, new PlaneGeometry(1.7, 0.36), printed(lettering(768, 163, '#f6f0dc', '#3c2a18', ['入園券売り場'])), [-7, 2.35, 3.42])
  for (const [x, z, h] of [[-5, -6, 8], [1.5, -8, 9], [6, -6, 7], [11, -5, 9]] as const) {
    const tree = createBareTree(library, 90 + h + x, h)
    tree.position.set(x, 0, z)
    object.add(tree)
  }
  return {
    place: '市立動物園 正門',
    object,
    views: [new FieldCamera(42, [3.5, 1.7, 15], [-1, 2.6, 0], 0.55), new FieldCamera(28, [-3, 1.6, 12], [0, 2.8, 0], 0.4)],
    lighting: { key: { at: [-7, 8, 14], to: [-0.5, 2, 0], intensity: 230, tint: 0xffeacc, angle: 0.75 }, fill: { at: [0, 2.5, 5], intensity: 7, tint: 0xffe0b0 }, sky: 1.2, backdrop: 0x111a26, fog: 0.012 },
  }
}

/** 道路脇の電光表示板。 */
function createRoadBoard(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(60, 0.2, 90, 2.4), library.material('asphalt', 0x8a8d94), [0, -0.1, -25])
  const line = plain(0xd8d8d0, 0.7)
  for (let z = 4; z > -60; z -= 6) addMesh(object, worldBox(0.16, 0.012, 3.4), line, [2.6, 0.006, z])
  addMesh(object, worldBox(0.16, 0.012, 80), line, [-1.1, 0.006, -30])
  const steel = library.material('paintedMetal', 0xa4aaae, 0.5)
  for (let z = 4; z > -50; z -= 2.5) addMesh(object, new CylinderGeometry(0.06, 0.06, 0.8, 14), steel, [-1.9, 0.4, z])
  for (const y of [0.5, 0.74]) addMesh(object, worldBox(0.05, 0.15, 60), steel, [-1.85, y, -25])
  addMesh(object, new CylinderGeometry(0.14, 0.17, 5.4, 28), steel, [-2.6, 2.7, 0])
  addMesh(object, new CylinderGeometry(0.09, 0.09, 3.4, 20), steel, [-1, 4.3, -0.13], [0, 0, Math.PI / 2])
  // 表示部の箱。前へ張り出す縁とひさし、裏へ回る点検用の足場
  const paint = brush(0.6, 0.2)
  paint(object, roundedBox([3.9, 1.76, 0.28], 0.03), 0x24292c, [-0.3, 4.3, 0.09])
  for (const s of [-1, 1]) {
    paint(object, roundedBox([3.92, 0.1, 0.12], 0.02), 0x30363a, [-0.3, 4.3 + s * 0.83, 0.28])
    paint(object, roundedBox([0.12, 1.76, 0.12], 0.02), 0x30363a, [-0.3 + s * 1.9, 4.3, 0.28])
    for (const y of [3.6, 4.3, 5]) paint(object, new CylinderGeometry(0.018, 0.018, 0.014, 8), 0x8a9092, [-0.3 + s * 1.9, y, 0.345], [Math.PI / 2, 0, 0])
  }
  paint(object, roundedBox([3.96, 0.03, 0.34], 0.01), 0x30363a, [-0.3, 5.21, 0.36], [0.12, 0, 0])
  paint(object, roundedBox([4.1, 0.05, 0.6], 0.01), 0x4a5054, [-0.3, 3.36, -0.02])
  for (const y of [3.75, 4.15]) paint(object, new CylinderGeometry(0.018, 0.018, 4.1, 8), 0x6a7074, [-0.3, y, -0.33], [0, 0, Math.PI / 2])
  for (let i = 0; i < 5; i++) paint(object, new CylinderGeometry(0.018, 0.018, 0.8, 8), 0x6a7074, [-2.3 + i, 3.76, -0.33])
  for (const y of [3.9, 4.7]) paint(object, roundedBox([0.44, 0.09, 0.44], 0.02), 0x767c80, [-2.6, y, 0])
  for (let y = 0.6; y < 3.2; y += 0.36) paint(object, new CylinderGeometry(0.012, 0.012, 0.36, 8), 0x767c80, [-2.6, y, 0.16], [0, 0, Math.PI / 2])
  paint(object, roundedBox([0.36, 0.6, 0.22], 0.02), 0x8a9092, [-2.6, 1.5, 0.24])
  const board = createPicture(1280, 540, 1, (ctx, w, h) => {
    ctx.fillStyle = '#060708'
    ctx.fillRect(0, 0, w, h)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 200px ${JP_FONT}`
    ctx.fillStyle = '#d8902a'
    ctx.fillText('凍結注意', w / 2, h * 0.3, w * 0.86)
    ctx.fillStyle = '#48b872'
    ctx.fillText('渋滞なし', w / 2, h * 0.74, w * 0.86)
    // 発光素子の粒に見せる格子
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'
    for (let x = 0; x < w; x += 10) ctx.fillRect(x, 0, 3, h)
    for (let y = 0; y < h; y += 10) ctx.fillRect(0, y, w, 3)
  })
  addMesh(object, new PlaneGeometry(3.65, 1.54), screen(board, 1.35), [-0.3, 4.3, 0.2325])
  addMesh(object, worldBox(60, 5, 0.3, 3), library.material('weathered', 0x5c6064), [0, 2.5, -52])
  return {
    place: '市内の道路情報板',
    object,
    views: [new FieldCamera(38, [1.8, 1.7, 9.6], [-0.4, 3.6, 0], 0.5), new FieldCamera(28, [-2.2, 1.7, 8.4], [-0.3, 4.4, 0], 0.4)],
    lighting: { key: { at: [-4, 6, 9], to: [-0.6, 2.4, 0], intensity: 110, tint: 0xffe4bc, angle: 0.7 }, fill: { at: [-0.6, 1.4, 3], intensity: 1.4, tint: 0xffc870 }, sky: 1, backdrop: 0x0e131d, fog: 0.03 },
  }
}

/** 供花の白い菊。 */
function createFlowers(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('cloth', 0xe8e6e0), 0x767c80)
  const random = createRandom(30)
  const petal = plain(0xf2f1ea, 0.7)
  const heart = plain(0xd8c860, 0.7)
  const leaf = plain(0x3c6c3c, 0.7)
  const addFlower = (parent: Group, at: Vec3, size: number): void => {
    const flower = new Group()
    for (const [count, reach, lift] of [[16, 1, 0.12], [12, 0.72, 0.45], [8, 0.42, 0.85]] as const) {
      for (let i = 0; i < count; i++) {
        const a = ((i + reach) / count) * Math.PI * 2
        addMesh(flower, new SphereGeometry(0.028, 8, 6), petal, [Math.cos(a) * 0.04 * reach, 0.03 * lift, -Math.sin(a) * 0.04 * reach], [0, a, lift]).scale.set(1.1, 0.2, 0.36)
      }
    }
    addMesh(flower, new SphereGeometry(0.012, 12, 8), heart, [0, 0.03, 0])
    flower.scale.setScalar(size)
    flower.position.set(...at)
    flower.rotation.set(0.65 + (random() - 0.5) * 0.4, random() * 0.6, (random() - 0.5) * 0.5)
    parent.add(flower)
  }
  const wrap = new MeshStandardNodeMaterial({ color: 0xdcdfe4, roughness: 0.6, side: DoubleSide })
  const ribbon = plain(0x4c4668, 0.5)
  for (const [x, z, tilt] of [[-0.5, 0, 0.14], [0, -0.06, -0.04], [0.5, 0.02, -0.16]] as const) {
    const bunch = new Group()
    addMesh(bunch, new CylinderGeometry(0.17, 0.045, 0.36, 40, 1, true), wrap, [0, 0.2, 0])
    addMesh(bunch, new CylinderGeometry(0.075, 0.08, 0.035, 32), ribbon, [0, 0.09, 0])
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4
      const r = 0.045 * Math.sqrt(i)
      addFlower(bunch, [Math.cos(a) * r, 0.45 - r * 0.45, Math.sin(a) * r], 1.15)
      addMesh(bunch, new SphereGeometry(0.05, 12, 8), leaf, [Math.cos(a + 1) * (r + 0.03), 0.38 - r * 0.3, Math.sin(a + 1) * (r + 0.03)], [random(), random() * 6, 0.6]).scale.set(1.3, 0.12, 0.5)
    }
    bunch.position.set(x, 0, z)
    bunch.rotation.set(0.1, 0, tilt)
    object.add(bunch)
  }
  return { place: '供えられた花', object, views: tableViews(0.9, [0, 0.38, 0], 0), lighting: tableLight(9, 0xf0f0ff) }
}

/** 氷を敷いた鮮魚店の台に並ぶ、サケの切り身。 */
function createSalmon(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('paintedMetal', 0x8a9296, 0.4), 0x9aa8ac)
  object.add(createSalmonTray())
  addCard(object, [0.2, 0.135, 0.42], [0.3, 0.13], ['サケ切り身', '1切れ 280円'], '#fffdf2', '#1c3c7a')
  return { place: '市内の鮮魚店', object, views: tableViews(0.95, [-0.34, 0.07, 0.02], 0.08), lighting: tableLight(15, 0xf4f6ff) }
}

/** 薄く雪の積もった、高原の朝。 */
function createSnowfall(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const random = createRandom(62)
  const relief = createRelief(62)
  const matte = brush(0.92)
  const ground = (x: number, z: number): number => 0.16 * relief(x * 0.22, z * 0.22) + 0.03 * relief(x * 1.3, z * 1.3)
  matte(object, sheet(110, 90, [1, 1], 1, (u, v) => {
    const [x, z] = [(u - 0.5) * 34, 7 - v * 30]
    return [x, ground(x, z), z]
  }), (x, _, z) => new Color(0xd3dce6).lerp(new Color(0x7a7458), Math.max(0, relief(x * 1.9 + 5, z * 1.9) - 0.42) * 1.1))
  // 奥の山並み
  for (const [z, high, tone, seed] of [[-60, 13, 0x8b9bb0, 3], [-40, 6, 0x63748a, 9]] as const) {
    matte(object, sheet(70, 5, [1, 1], 1, (u, v) => [(u - 0.5) * 110, v * (high * (0.62 + 0.3 * relief(u * 7 + seed, 1) + 0.12 * relief(u * 23, seed))) - 1, z - v * 6]), (x, y) => new Color(tone).lerp(new Color(0xdbe4ee), Math.max(0, Math.min(1, (y - high * 0.42) * 0.3 + relief(x * 0.6, y) * 0.35)))).castShadow = false
  }
  const wood = library.material('wood', 0x8a6a4c)
  const cap = (parent: Group, w: number, d: number, at: Vec3): Mesh => matte(parent, roundedBox([w, 0.05, d], 0.024), 0xe6edf4, at)
  // 丸太の柵
  for (let i = 0; i < 9; i++) {
    const [x, z] = [-7.4 + i * 1.6, -1.6 + 0.25 * Math.sin(i)]
    const y = ground(x, z)
    addMesh(object, new CylinderGeometry(0.075, 0.085, 1.1, 14), wood, [x, y + 0.5, z])
    matte(object, new SphereGeometry(0.088, 14, 8).scale(1, 0.55, 1), 0xe6edf4, [x, y + 1.06, z])
    if (i === 8) continue
    const nextZ = -1.6 + 0.25 * Math.sin(i + 1)
    const turn = -Math.atan2(nextZ - z, 1.6)
    for (const high of [0.42, 0.84]) {
      const rail = new Group()
      addMesh(rail, roundedBox([1.66, 0.09, 0.07], 0.02, 0.6), wood)
      cap(rail, 1.62, 0.07, [0, 0.055, 0])
      rail.position.set(x + 0.8, y + high, (z + nextZ) / 2 + 0.08)
      rail.rotation.y = turn
      object.add(rail)
    }
  }
  // 案内板
  for (const s of [-1, 1]) addMesh(object, roundedBox([0.1, 1.9, 0.1], 0.015, 0.6, true), wood, [-1.3 + s * 0.72, 0.95, 0])
  addMesh(object, roundedBox([1.7, 0.72, 0.06], 0.015, 0.9), wood, [-1.3, 1.45, 0.06])
  addMesh(object, new PlaneGeometry(1.58, 0.6), printed(lettering(1024, 389, '#5c4028', '#f6f0dc', ['高原 展望広場'])), [-1.3, 1.45, 0.093])
  cap(object, 1.76, 0.13, [-1.3, 1.84, 0.05])
  // 雪から覗く枯れ草
  const places = Array.from({ length: 120 }, (): Vec3 => {
    const [x, z] = [(random() - 0.5) * 14, 3.4 - random() * 9]
    return [x, ground(x, z) - 0.01, z]
  })
  matte(object, createGrassTufts(places, 7, 0.26, 62), 0x9a8658).material = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.92, side: DoubleSide })
  for (const [x, z, h, seed] of [[-6.4, -6, 6, 71], [3.4, -8, 7, 72], [7, -5, 6.4, 73], [-2, -13, 7.4, 74]] as const) {
    const tree = createBareTree(library, seed, h)
    tree.position.set(x, ground(x, z) - 0.05, z)
    object.add(tree)
  }
  // 舞う雪。上下に2つ重ねて、途切れずに降らせる
  const HEIGHT = 7
  const flakes = new Group()
  const white = new MeshBasicNodeMaterial({ color: 0xdfe7f0, fog: false })
  for (let i = 0; i < 260; i++) {
    const [x, y, z, r] = [(random() - 0.5) * 13, random() * HEIGHT, 6.5 - random() * 11, 0.009 + random() * 0.012]
    for (const lift of [0, HEIGHT]) {
      const flake = addMesh(flakes, new SphereGeometry(r, 5, 4), white, [x, y + lift, z])
      flake.castShadow = false
      flake.receiveShadow = false
    }
  }
  mergeStatic(flakes)
  object.add(markDynamic(flakes))
  return {
    place: '隣県の高原（けさ）',
    object,
    views: [new FieldCamera(38, [1.2, 1.6, 7.4], [-0.6, 1.3, 0], 0.5), new FieldCamera(28, [-3.4, 1.5, 6], [-1.1, 1.35, 0], 0.4)],
    lighting: { key: { at: [-9, 9, 10], to: [0, 0.5, -2], intensity: 240, tint: 0xffe9d2, angle: 0.8 }, fill: { at: [3, 3, 6], intensity: 5, tint: 0xc4d6f0 }, sky: 1.5, backdrop: 0x5e6f86, fog: 0.012 },
    update(time) {
      flakes.position.set(0.25 * Math.sin(time * 0.6), -((time * 0.75) % HEIGHT), 0)
    },
  }
}

/** 開演を待つライブ会場。楽器だけが並ぶ舞台と、客席の灯り。 */
function createConcert(): InsertSet {
  const object = new Group()
  const random = createRandom(63)
  const matte = brush(0.75)
  const metal = brush(0.32, 0.7)
  // 舞台と、奥の大きな画面
  matte(object, worldBox(13, 1.1, 6.4), 0x1c1d24, [0, 0.55, -3.2])
  for (let i = 0; i < 13; i++) matte(object, roundedBox([0.96, 0.9, 0.04], 0.01), 0x262832, [-6 + i, 0.52, 0.03])
  matte(object, worldBox(16, 8, 0.2), 0x101118, [0, 4, -6.6])
  const backdrop = createPicture(1280, 512, 63, (ctx, w, h, roll) => {
    const wash = ctx.createLinearGradient(0, 0, w, h)
    wash.addColorStop(0, '#1b1a6a')
    wash.addColorStop(0.5, '#7a1f86')
    wash.addColorStop(1, '#134a86')
    ctx.fillStyle = wash
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(255, 225, 250, ${0.1 + roll() * 0.4})`
      ctx.beginPath()
      ctx.arc(roll() * w, roll() * h, 2 + roll() * 12, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#d8cfe0'
    center(ctx, 170)
    ctx.fillText('LIVE', w / 2, h * 0.46, w * 0.84)
    center(ctx, 60, 700)
    ctx.fillText('まもなく開演', w / 2, h * 0.76)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)'
    for (let x = 0; x < w; x += 8) ctx.fillRect(x, 0, 2, h)
    for (let y = 0; y < h; y += 8) ctx.fillRect(0, y, w, 2)
  })
  addMesh(object, new PlaneGeometry(8, 3.2), screen(backdrop, 0.7), [0, 3.5, -6.45])
  // 照明を吊る骨組みと、降りてくる光の筋
  const beam = new MeshBasicNodeMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, side: DoubleSide })
  const lamp = new Map<number, Material>()
  for (const z of [-1, -4.6]) {
    for (const [y, dz] of [[5.9, 0], [6.25, -0.2], [6.25, 0.2]] as const) metal(object, new CylinderGeometry(0.035, 0.035, 13, 10), 0x7c8086, [0, y, z + dz], [0, 0, Math.PI / 2])
    for (let i = 0; i < 26; i++) metal(object, new CylinderGeometry(0.018, 0.018, 0.5, 6), 0x7c8086, [-6.25 + i * 0.5, 6.07, z + (i % 2 ? 0.1 : -0.1)], [0, 0, i % 2 ? 0.75 : -0.75])
    for (let i = 0; i < 6; i++) {
      const x = -5 + i * 2
      const tint = [0xff4fa0, 0x4f8cff, 0xffb84a][(i + (z < -2 ? 1 : 0)) % 3]
      const lean: Vec3 = [z < -2 ? -0.18 : 0.12, 0, (x > 0 ? -1 : 1) * 0.16]
      matte(object, turned([[0, 0.34], [0.1, 0.32], [0.14, 0.1], [0.17, 0], [0.155, 0]], 18), 0x16171a, [x, 5.5, z], lean)
      const bulb = lamp.get(tint) ?? glow(tint, 3)
      lamp.set(tint, bulb)
      addMesh(object, new CircleGeometry(0.14, 20), bulb, [x, 5.51, z], [Math.PI / 2 + lean[0], 0, lean[2]])
      const shaft = tinted(new CylinderGeometry(0.14, 0.95, 4.6, 28, 6, true).translate(0, -2.3, 0), (_, y) => new Color(tint).multiplyScalar(0.075 * (1 + y / 4.6) ** 1.4))
      const light = addMesh(object, shaft, beam, [x, 5.5, z], lean)
      light.castShadow = false
      light.receiveShadow = false
    }
  }
  // 太鼓とシンバル
  const drum = (r: number, h: number, at: Vec3, turn: Vec3): void => {
    matte(object, new CylinderGeometry(r, r, h, 32, 1, true), 0x8e1c28, at, turn)
    matte(object, new CylinderGeometry(r * 0.985, r * 0.985, h * 0.98, 32), 0xd9d6cc, at, turn)
    for (const s of [-1, 1]) {
      const hoop = new TorusGeometry(r, 0.012, 8, 32).rotateX(Math.PI / 2).translate(0, (s * h) / 2, 0)
      metal(object, hoop, 0xc4c8cc, at, turn)
    }
  }
  matte(object, roundedBox([2.6, 0.3, 2], 0.02), 0x24252c, [0, 1.25, -4.6])
  drum(0.33, 0.42, [0, 1.75, -4.2], [Math.PI / 2, 0, 0])
  for (const s of [-1, 1]) drum(0.17, 0.22, [s * 0.22, 2.24, -4.35], [0.3, 0, s * 0.12])
  drum(0.23, 0.4, [-0.68, 1.75, -4.4], [0, 0, 0])
  drum(0.2, 0.16, [0.62, 1.98, -4.3], [0.1, 0, 0])
  for (const [x, y, z, r, tilt] of [[-0.95, 2.62, -4.5, 0.27, 0.22], [0.9, 2.7, -4.6, 0.3, -0.2], [0.98, 2.2, -4.1, 0.2, 0]] as const) {
    metal(object, turned([[0, 0.03], [r * 0.18, 0.024], [r * 0.24, 0.01], [r, -0.006], [r, -0.01], [0, 0]], 36), 0xd2a444, [x, y, z], [0.12, 0, tilt])
    metal(object, new CylinderGeometry(0.013, 0.013, y - 1.4, 8), 0xa8acb0, [x, 1.4 + (y - 1.4) / 2, z])
  }
  // 音響装置と、客席へ向いた低いスピーカー
  for (const x of [-2.6, 2.6]) {
    matte(object, roundedBox([1.1, 0.95, 0.5], 0.03), 0x23242a, [x, 1.6, -4.4])
    matte(object, worldBox(1, 0.66, 0.01), 0x4c4a4c, [x, 1.5, -4.145])
    matte(object, worldBox(1, 0.13, 0.01), 0xb09a5c, [x, 1.95, -4.145])
    for (let k = 0; k < 6; k++) metal(object, new CylinderGeometry(0.02, 0.022, 0.03, 12), 0x18181a, [x - 0.38 + k * 0.15, 1.95, -4.13], [Math.PI / 2, 0, 0])
  }
  for (const x of [-3.2, -1, 1, 3.2]) {
    matte(object, roundedBox([0.7, 0.36, 0.42], 0.03), 0x191a1f, [x, 1.26, -0.5], [-0.5, 0, 0])
    for (const s of [-1, 1]) metal(object, turned([[0.13, 0], [0.12, 0.01], [0.05, -0.02], [0, -0.012]], 24), 0x35363c, [x + s * 0.17, 1.2, -0.7], [-Math.PI / 2 - 0.5, 0, 0])
  }
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) matte(object, roundedBox([1.1, 0.42, 0.6], 0.03), 0x17181d, [s * 5.7, 5.2 - k * 0.45, 0.1 + k * k * 0.012], [k * 0.06, 0, 0])
  // マイクと、台に立てたギター
  for (const x of [-1.7, 0, 1.7]) {
    metal(object, new CylinderGeometry(0.16, 0.17, 0.03, 28), 0x2a2b2f, [x, 1.115, -1.3])
    metal(object, new CylinderGeometry(0.012, 0.012, 1.4, 10), 0xb4b8bc, [x, 1.8, -1.3])
    metal(object, new CylinderGeometry(0.016, 0.02, 0.16, 12), 0x1c1d20, [x, 2.55, -1.26], [1.1, 0, 0])
    metal(object, new SphereGeometry(0.036, 16, 12), 0x8c9094, [x, 2.59, -1.18])
  }
  for (const [x, tone] of [[-1.6, 0xb0341c], [1.75, 0x2a5a8c]] as const) {
    const guitar = new Group()
    const outline = new Shape()
    outline.moveTo(0, -0.25)
    outline.bezierCurveTo(0.24, -0.27, 0.22, -0.02, 0.12, 0.02)
    outline.bezierCurveTo(0.1, 0.09, 0.19, 0.14, 0.15, 0.22)
    outline.bezierCurveTo(0.1, 0.2, 0.05, 0.15, 0, 0.16)
    outline.bezierCurveTo(-0.05, 0.15, -0.12, 0.25, -0.17, 0.22)
    outline.bezierCurveTo(-0.19, 0.12, -0.1, 0.09, -0.12, 0.02)
    outline.bezierCurveTo(-0.22, -0.02, -0.24, -0.27, 0, -0.25)
    metal(guitar, new ExtrudeGeometry(outline, { depth: 0.04, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 14 }), tone)
    matte(guitar, roundedBox([0.055, 0.72, 0.025], 0.006), 0x5c3a22, [0, 0.42, 0.055])
    matte(guitar, roundedBox([0.09, 0.17, 0.02], 0.01), 0x2a1a10, [0.012, 0.85, 0.05])
    for (const y of [-0.09, 0.0]) matte(guitar, roundedBox([0.09, 0.03, 0.012], 0.004), 0xe4e0d4, [0, y, 0.053])
    guitar.position.set(x, 1.42, -2.8)
    guitar.rotation.set(-0.16, 0, 0)
    object.add(guitar)
    for (const s of [-1, 1]) metal(object, new CylinderGeometry(0.012, 0.012, 0.5, 8), 0x3a3c40, [x + s * 0.13, 1.28, -2.85], [0.4, 0, s * -0.2])
  }
  // 客席。後ろ姿の列と、手にした灯り
  const rows: Group[] = []
  const sticks = [0x57b8ff, 0xff70b4, 0xffd45a].map((tint) => glow(tint, 2.2))
  for (let row = 0; row < 4; row++) {
    const people = new Group()
    for (let i = 0; i < 15; i++) {
      const x = -5.6 + i * 0.8 + (row % 2) * 0.4 + (random() - 0.5) * 0.2
      const [y, z] = [0.86 + (random() - 0.5) * 0.16, 2.6 + row * 1.05 + (random() - 0.5) * 0.2]
      const tone = [0x1a1c26, 0x241c22, 0x1c2422][i % 3]
      matte(people, new SphereGeometry(0.115, 16, 12).scale(0.92, 1.12, 1), 0x14100f, [x, y + 0.42, z])
      matte(people, loft([[0.05, 0.05, 0.3], [0.09, 0.07, 0.24], [0.22, 0.11, 0.16], [0.25, 0.13, 0], [0.23, 0.13, -0.5]].map(([rx, rz, h]): Ring => ({ center: [x, y + h, z], rx, rz })), 0.4, 0.004, 16), tone)
      if (random() < 0.3) continue
      const [side, reach] = [random() < 0.5 ? -1 : 1, 0.62 + random() * 0.2]
      const lean = (random() - 0.5) * 0.4
      matte(people, pipe([[x + side * 0.22, y + 0.12, z], [x + side * 0.3, y + 0.32, z - 0.1], [x + side * 0.27, y + reach, z - 0.12]], 0.04, 12, 8), tone)
      matte(people, new SphereGeometry(0.045, 10, 8), 0x8a6450, [x + side * 0.27, y + reach + 0.02, z - 0.12])
      const stick = addMesh(people, new CapsuleGeometry(0.016, 0.2, 4, 10), sticks[Math.floor(random() * 3)], [x + side * 0.27 + lean * -0.1, y + reach + 0.17, z - 0.12], [0, 0, lean])
      stick.castShadow = false
    }
    mergeStatic(people)
    rows.push(markDynamic(people))
    object.add(people)
  }
  return {
    place: 'ライブ会場（開演前）',
    object,
    views: [new FieldCamera(40, [0.8, 2.5, 9.6], [0, 2.9, -2], 0.5), new FieldCamera(28, [-2.4, 2.3, 8], [0.2, 2.6, -3], 0.4)],
    lighting: { key: { at: [0, 8.5, 5], to: [0, 1.4, -3], intensity: 210, tint: 0xe4d4ff, angle: 0.62 }, fill: { at: [0, 4, -1.4], intensity: 9, tint: 0xd070ff }, sky: 0.35, backdrop: 0x07070c, fog: 0.012 },
    update(time) {
      for (const [i, people] of rows.entries()) people.position.x = 0.05 * Math.sin(time * 1.6 + i * 0.9)
    },
  }
}

/** 額に入った表彰状と、記念の盾。 */
function createCertificate(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('cloth', 0x2a3c66), 0xb8aa92)
  const wood = library.material('wood', 0x9c6a40)
  const gold = brush(0.34, 0.75)
  const matte = brush(0.7)
  const sheetPaper = printed(createPicture(1024, 724, 64, (ctx, w, h) => {
    ctx.fillStyle = '#f3ecd6'
    ctx.fillRect(0, 0, w, h)
    // 唐草の縁取り
    ctx.strokeStyle = '#a8802e'
    ctx.lineWidth = 7
    ctx.strokeRect(34, 34, w - 68, h - 68)
    ctx.lineWidth = 2.5
    ctx.strokeRect(74, 74, w - 148, h - 148)
    const curl = (x: number, y: number, turn: number): void => {
      ctx.beginPath()
      for (let k = 0; k <= 26; k++) {
        const [a, r] = [turn + k * 0.3, 15 - k * 0.5]
        ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
      }
      ctx.stroke()
    }
    ctx.lineWidth = 3.5
    for (let x = 62; x < w - 40; x += 30) for (const [y, turn] of [[54, 0], [h - 54, Math.PI]] as const) curl(x, y, turn + (x % 60 ? 0 : 1.6))
    for (let y = 84; y < h - 60; y += 30) for (const [x, turn] of [[54, 1.5], [w - 54, 4.6]] as const) curl(x, y, turn + (y % 60 ? 0 : 1.6))
    ctx.fillStyle = '#241c14'
    const serif = '"Yu Mincho", "Noto Serif JP", serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // 縦書き。右端に題、左へ本文と日付
    const column = (text: string, x: number, top: number, size: number, pitch: number): void => {
      ctx.font = `800 ${size}px ${serif}`
      ;[...text].forEach((letter, i) => ctx.fillText(letter, x, top + i * pitch))
    }
    column('表彰状', w - 170, 200, 88, 162)
    for (const [i, line] of ['あなたの行いは', '多くの人の手本と', 'なるものです', 'ここにその功績を', 'たたえ表彰します'].entries()) column(line, w - 316 - i * 78, 176, 42, 48)
    column('十二月', 214, 176, 36, 44)
    ctx.fillStyle = '#b8261c'
    ctx.fillRect(152, 470, 96, 96)
    ctx.fillStyle = '#f3ecd6'
    center(ctx, 40)
    ctx.fillText('表', 178, 497)
    ctx.fillText('彰', 222, 497)
    ctx.fillText('之', 178, 541)
    ctx.fillText('印', 222, 541)
  }))
  // 額。後ろの脚で、少し寝かせて立てる
  const frame = new Group()
  const [w, h] = [0.72, 0.51]
  addMesh(frame, worldBox(w + 0.04, h + 0.04, 0.012), wood, [0, 0, -0.012])
  addMesh(frame, new PlaneGeometry(w, h), sheetPaper)
  for (const s of [-1, 1]) {
    addMesh(frame, roundedBox([w + 0.11, 0.055, 0.034], 0.012, 0.5), wood, [0, s * (h / 2 + 0.026), 0.008])
    addMesh(frame, roundedBox([0.055, h + 0.11, 0.034], 0.012, 0.5, true), wood, [s * (w / 2 + 0.026), 0, 0.008])
    gold(frame, worldBox(w + 0.004, 0.007, 0.012), 0xc9a24c, [0, s * (h / 2 - 0.002), 0.008])
    gold(frame, worldBox(0.007, h, 0.012), 0xc9a24c, [s * (w / 2 - 0.002), 0, 0.008])
  }
  frame.position.set(-0.24, 0.315, -0.16)
  frame.rotation.set(-0.16, 0.1, 0)
  object.add(frame)
  // 盾。木の台に、金の板と月桂樹
  const shield = new Group()
  const outline = new Shape()
  outline.moveTo(-0.13, 0.17)
  outline.quadraticCurveTo(0, 0.215, 0.13, 0.17)
  outline.quadraticCurveTo(0.15, -0.06, 0, -0.17)
  outline.quadraticCurveTo(-0.15, -0.06, -0.13, 0.17)
  matte(shield, new ExtrudeGeometry(outline, { depth: 0.02, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 3, curveSegments: 24 }), 0x4a2416)
  gold(shield, new ExtrudeGeometry(outline, { depth: 0.004, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 1, curveSegments: 24 }).scale(0.8, 0.8, 1), 0xc99f45, [0, 0.004, 0.03])
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + s * (0.25 + i * 0.27)
      gold(shield, new SphereGeometry(1, 8, 6).scale(0.02, 0.0075, 0.004), 0xf0d488, [Math.cos(a) * 0.066, 0.035 + Math.sin(a) * 0.066, 0.04], [0, 0, a + s * 1.15])
    }
  }
  addMesh(shield, new PlaneGeometry(0.1, 0.05), printed(lettering(256, 128, '#e4c878', '#3a2410', ['表彰'])), [0, 0.035, 0.042])
  shield.position.set(0.46, 0.225, -0.02)
  shield.rotation.set(-0.14, -0.22, 0)
  object.add(shield)
  addMesh(object, roundedBox([0.24, 0.035, 0.13], 0.008, 0.4), wood, [0.46, 0.018, 0], [0, -0.22, 0])
  // 賞状を入れる筒と、紅白の胸章
  const tube: Vec3 = [0.02, 0.036, 0.34]
  matte(object, new CylinderGeometry(0.034, 0.034, 0.44, 28), (_, y) => new Color(Math.abs(y) > 0.2 ? 0xb8923c : 0x16203a), tube, [0, 0.14, Math.PI / 2])
  for (const s of [-1, 1]) gold(object, new CylinderGeometry(0.0355, 0.0355, 0.012, 28), 0xd0a850, [tube[0] + s * 0.07 * Math.cos(0.14), tube[1], tube[2] - s * 0.07 * Math.sin(0.14)], [0, 0.14, Math.PI / 2])
  for (const [r, count, tone, y] of [[0.068, 26, 0xc2242c, 0.006], [0.05, 20, 0xf0ece2, 0.013], [0.032, 1, 0xd0a850, 0.017]] as const) {
    if (count === 1) gold(object, new CylinderGeometry(r, r, 0.008, 28), tone, [-0.42, y, 0.36])
    else for (let i = 0; i < count; i++) matte(object, roundedBox([0.024, 0.008, 0.02], 0.003), tone, [-0.42 + Math.cos((i / count) * Math.PI * 2) * r, y, 0.36 - Math.sin((i / count) * Math.PI * 2) * r], [0.35, (i / count) * Math.PI * 2, 0])
  }
  for (const [s, tone] of [[-1, 0xc2242c], [1, 0xf0ece2]] as const) matte(object, sheet(3, 10, [1, 1], 1, (u, v) => [-0.42 + s * 0.022 + (u - 0.5) * 0.034 + s * v * 0.03, 0.006 + 0.004 * Math.sin(v * 9), 0.56 - v * 0.17]), tone)
  return { place: '表彰状と記念の盾', object, views: tableViews(0.86, [-0.16, 0.26, 0], 0.05), lighting: tableLight(14, 0xfff0d8) }
}

/** 期間限定の店に並ぶ、丸いクマのぬいぐるみ。 */
function createPopupShop(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('cloth', 0xe6c3cc), 0xe2c4b8)
  const addBear = createPlushBears()
  // 段になった白い棚
  const shelf = plain(0xe8e2d8, 0.8)
  addMesh(object, roundedBox([2, 0.2, 0.34], 0.012), shelf, [0, 0.1, -0.42])
  addMesh(object, roundedBox([2, 0.42, 0.3], 0.012), shelf, [0, 0.21, -0.74])
  const tones = [0xc89662, 0xf0dcc0, 0xe6a8b0, 0xa8c8b4]
  const scarves = [0xc0303a, 0x2f5f9c, 0xe8b83a, 0x3f8a58]
  for (let i = 0; i < 6; i++) addBear(object, [-0.76 + i * 0.3, 0, 0.1 + (i % 2) * 0.05], 0.98, tones[i % 4], scarves[(i + 1) % 4], (i % 3) * 0.12 - 0.12)
  for (let i = 0; i < 6; i++) addBear(object, [-0.86 + i * 0.31, 0.2, -0.4], 0.92, tones[(i + 2) % 4], scarves[i % 4], 0.12 - (i % 2) * 0.2)
  for (let i = 0; i < 5; i++) addBear(object, [-0.7 + i * 0.33, 0.42, -0.72], 0.86, tones[(i + 1) % 4], scarves[(i + 3) % 4], (i % 2) * 0.2 - 0.1)
  addMesh(object, new PlaneGeometry(1.3, 0.24), printed(createPicture(1040, 192, 65, (ctx, w, h) => {
    ctx.fillStyle = '#d8506a'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)'
    for (let i = 0; i < 34; i++) {
      ctx.beginPath()
      ctx.arc((i * 61) % w, (i % 2) * h, 26, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#fff8ea'
    center(ctx, 104)
    ctx.fillText('まるくまストア', w / 2, h * 0.54, w * 0.86)
  })), [-0.02, 0.92, -1.23])
  addCard(object, [-0.1, 0.07, 0.36], [0.34, 0.13], ['ぬいぐるみ', '1,980円'], '#fff8ea', '#c03a56')
  return { place: '駅前ビル 期間限定店', object, views: tableViews(1.02, [-0.3, 0.17, 0.05], 0.06), lighting: tableLight(16, 0xfff2e4) }
}

/** 木の盆に並ぶ、焼きたてのパン。 */
function createBakery(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xb98a5c), 0xc8a67c)
  const random = createRandom(66)
  const bread = createBread(library)
  // 山形の食パン
  bread.tray(object, -0.02, -0.42, 1.5, 0.36)
  for (let i = 0; i < 5; i++) {
    const x = -0.6 + i * 0.29
    const loaf = bread.loaf(i)
    loaf.position.set(x, 0.018, -0.42)
    loaf.rotation.y = Math.PI / 2 + (random() - 0.5) * 0.14
    loaf.scale.setScalar(0.92)
    object.add(loaf)
  }
  // つぶあんとバターを挟んだパン
  bread.tray(object, -0.36, 0.12, 0.84, 0.5)
  for (let i = 0; i < 8; i++) {
    const [x, z] = [-0.66 + (i % 4) * 0.2, 0.01 + Math.floor(i / 4) * 0.23]
    const bun = bread.bun(i)
    bun.position.set(x, 0.018, z)
    bun.rotation.y = (random() - 0.5) * 0.3
    object.add(bun)
  }
  // メロンパン
  bread.tray(object, 0.44, 0.12, 0.62, 0.5)
  for (let i = 0; i < 6; i++) {
    bread.melon(object, i, [0.25 + (i % 3) * 0.19, 0.03, 0.01 + Math.floor(i / 3) * 0.23], random() * 3)
  }
  addCard(object, [-0.36, 0.065, 0.42], [0.36, 0.12], ['あんバター', '240円'], '#fffaf0', '#6a3418')
  addCard(object, [0.44, 0.065, 0.42], [0.36, 0.12], ['メロンパン', '180円'], '#fffaf0', '#6a3418')
  return { place: '市内のパン店', object, views: tableViews(0.98, [-0.36, 0.06, 0.1], 0.08), lighting: tableLight(15, 0xffe0b4) }
}

/** 青果店の店先に積んだ、白菜と大根。 */
function createVegetables(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x9a7450), 0xa89c80)
  const random = createRandom(67)
  const relief = createRelief(67)
  const firm = brush(0.42)
  const wood = library.material('wood', 0xd8b080)
  // 畑の映像（fieldScenes.ts の createCabbageFarm）と同じ白菜
  const leaf = createLeafMaterial(library)
  const shapes = [21, 22, 23].map((seed) => createCabbageGeometry(seed, false, 16))
  const addCabbage = (at: Vec3, size: number, turn: number, tilt: number): void => {
    const cabbage = addMesh(object, shapes[Math.floor(turn * 10) % shapes.length].clone(), leaf, at, [tilt, turn, 0])
    cabbage.scale.setScalar(size)
  }
  for (let i = 0; i < 6; i++) addCabbage([-0.92 + i * 0.27, 0.02, -0.3 + (i % 2) * 0.04], 1, i * 1.7, -0.12)
  for (let i = 0; i < 4; i++) addCabbage([-0.76 + i * 0.27, 0.02, -0.02 + (i % 2) * 0.03], 0.96, i * 2.3 + 1, -0.1)
  // 大根。首の青みと、切りそろえた葉の軸
  const addRadish = (at: Vec3, roll: number, turn: number): void => {
    const radish = new Group()
    firm(radish, turned([[0, -0.235], [0.004, -0.225], [0.012, -0.2], [0.028, -0.14], [0.038, -0.05], [0.0405, 0.05], [0.039, 0.12], [0.031, 0.15], [0.016, 0.158], [0, 0.158]], 26), (x, y, z) =>
      new Color(0xd6d5c6).lerp(new Color(0xa2b96a), smooth(0.03, 0.15, y) * 0.85).multiplyScalar(0.95 + 0.08 * relief(Math.atan2(x, z) * 2, y * 60)))
    for (let k = 0; k < 9; k++) {
      const [a, r] = [k * 2.4, 0.004 + (k / 9) * 0.013]
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r]
      const long = 0.12 + random() * 0.05
      firm(radish, pipe([[x, 0.15, z], [x * 2, 0.15 + long * 0.5, z * 2], [x * 4.4, 0.15 + long, z * 4.4]], 0.0042, 8, 6), 0x9dbb58)
      for (const s of [-1, 1]) for (let j = 0; j < 4; j++) {
        const t = 0.4 + j * 0.17
        firm(radish, new SphereGeometry(1, 7, 5).scale(0.018, 0.011, 0.003), 0x3f7a30, [x * (1 + 3.4 * t) + s * 0.013, 0.15 + long * t, z * (1 + 3.4 * t)], [0.3 * s, a, s * 0.7])
      }
    }
    radish.position.set(...at)
    radish.rotation.set(0, turn, Math.PI / 2 + roll, 'YXZ')
    object.add(radish)
  }
  for (let i = 0; i < 5; i++) addRadish([0.56 + (random() - 0.5) * 0.03, 0.062, -0.24 + i * 0.088], 0, (random() - 0.5) * 0.08)
  for (let i = 0; i < 4; i++) addRadish([0.55 + (random() - 0.5) * 0.03, 0.132, -0.196 + i * 0.088], 0, (random() - 0.5) * 0.08)
  // 手前の縁と、積んだ野菜を受ける板
  addMesh(object, roundedBox([2.1, 0.05, 0.03], 0.008, 0.6), wood, [-0.1, 0.025, 0.24])
  addCard(object, [-0.45, 0.085, 0.3], [0.38, 0.15], ['白菜 1玉', '150円'], '#ffe14a')
  addCard(object, [0.5, 0.085, 0.3], [0.38, 0.15], ['大根 1本', '120円'], '#ffe14a')
  return { place: '市内の青果店', object, views: tableViews(1.02, [-0.3, 0.13, -0.05], 0.02), lighting: tableLight(15, 0xfff2dc) }
}

/** 催しの会場で出す、しょうゆラーメン。 */
function createRamen(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xa87850), 0x8c5a3c)
  const matte = brush(0.75)
  const serve = createRamenBowls()
  for (const [x, z, turn] of [[-0.2, 0.06, 0], [0.34, -0.3, 0.5], [-0.62, -0.42, -0.4]] as const) {
    const bowl = serve()
    bowl.position.set(x, 0, z)
    bowl.rotation.y = turn
    object.add(bowl)
  }
  // 箸
  for (const s of [-1, 1]) matte(object, new CylinderGeometry(0.0026, 0.0042, 0.24, 8), 0x6a2018, [0.13, 0.012, 0.2 + s * 0.007], [0, 0.1, Math.PI / 2 + 0.02])
  for (const [i, text] of ['しょうゆ', 'みそ', '塩', 'とんこつ'].entries()) {
    const letters = [...text]
    const strip = createPicture(150, 420, 1, (ctx, w, h) => {
      ctx.fillStyle = '#b8261c'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#fff4dc'
      center(ctx, 88)
      letters.forEach((letter, k) => ctx.fillText(letter === 'ー' ? '｜' : letter, w / 2, h / 2 + (k - (letters.length - 1) / 2) * 96))
    })
    addMesh(object, new PlaneGeometry(0.1, 0.28), printed(strip), [-0.62 + i * 0.26, 0.24, -1.235])
  }
  return { place: 'ラーメン祭りの会場', object, views: tableViews(0.62, [-0.2, 0.1, 0.04], -0.04), lighting: tableLight(15, 0xffe4bc) }
}

/** 運転士に贈られた、寄せ書きの色紙と花束。制帽が添えてある。 */
function createFarewellGifts(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x8a6c4c), 0x868c90)
  const matte = brush(0.85)
  // 敷いた布
  matte(object, sheet(50, 30, [1.4, 0.9], 1, (u, v) => [(u - 0.5) * 1.3, 0.003 + 0.0016 * Math.sin(u * 21) * Math.sin(v * 13), (0.5 - v) * 0.8]), (x, _y, z) => new Color(0x3a4c68).multiplyScalar(0.92 + 0.08 * Math.sin(x * 420) * Math.sin(z * 420)), [0, 0, 0.06])
  const wishes = ['41年間 おつかれさまでした', 'ご指導 ありがとうございました', '安全運転を 受け継ぎます', 'いつも丁寧な点呼でした', 'ゆっくり 朝寝坊してください', 'また一緒に 釣りへ行きましょう', 'お弁当の卵焼き 忘れません', 'お元気で', '背中を見て 覚えました']
  const card = createPicture(900, 1008, 341, (ctx, w, h) => {
    const random = createRandom(342)
    ctx.fillStyle = '#b4b0a4'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = random() < 0.5 ? 'rgba(230, 226, 214, 0.16)' : 'rgba(110, 100, 84, 0.1)'
      ctx.fillRect(random() * w, random() * h, 1 + random() * 9, 1.4)
    }
    ctx.fillStyle = '#8c3a30'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '900 60px "Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'
    ctx.fillText('佐久間さんへ', w / 2, h / 2 - 34)
    ctx.font = '900 34px "Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'
    ctx.fillText('乗務員一同', w / 2, h / 2 + 38)
    // 中心のまわりへ、放射状に書き込んだ言葉
    wishes.forEach((wish, i) => {
      const a = (i / wishes.length) * Math.PI * 2
      ctx.save()
      ctx.translate(w / 2 + Math.sin(a) * 322, h / 2 - Math.cos(a) * 372)
      ctx.rotate(Math.sin(a * 2 + 1) * 0.14)
      ctx.fillStyle = ['#24303e', '#6a2c44', '#28503a', '#3a3a6a', '#74481c'][i % 5]
      ctx.font = `700 27px ${JP_FONT}`
      wish.split(' ').forEach((line, k, all) => ctx.fillText(line, 0, (k - (all.length - 1) / 2) * 37, 230))
      ctx.restore()
    })
  })
  const board = new Group()
  const gold = library.material('paintedMetal', 0x9a7c3c, 0.6)
  addMesh(board, roundedBox([0.37, 0.41, 0.008], 0.002), gold, [0, 0, -0.005])
  addMesh(board, new PlaneGeometry(0.36, 0.403), printed(card), [0, 0, 0.0003])
  board.position.set(-0.14, 0.2, -0.14)
  board.rotation.set(-0.24, 0.08, 0)
  object.add(board)
  matte(object, roundedBox([0.12, 0.02, 0.09], 0.006), 0x5a4030, [-0.14, 0.01, -0.12])
  const bouquet = createBouquet()
  bouquet.scale.setScalar(1.15)
  bouquet.position.set(0.46, 0.06, -0.12)
  // 花の側を、手前の左へ向けて寝かせる
  bouquet.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(-0.42, 0.34, 0.84).normalize())
  object.add(bouquet)
  const cap = createDriverCap(library)
  cap.position.set(0.0, 0.012, 0.27)
  cap.scale.setScalar(0.9)
  cap.rotation.set(0.04, 0.3, 0)
  object.add(cap)
  return {
    place: '同僚からの贈り物',
    object,
    views: [new FieldCamera(30, [0.2, 0.68, 1.5], [0, 0.16, 0], 0.25), new FieldCamera(24, [-0.24, 0.5, 0.95], [-0.16, 0.17, 0], 0.15, 0.1)],
    lighting: { key: { at: [-1.3, 1.9, 1.5], to: [0, 0.1, 0], intensity: 12, tint: 0xfff0dc, angle: 0.6 }, fill: { at: [1.4, 0.9, 1.4], intensity: 1.2, tint: 0xdfe8ff }, sky: 1, backdrop: 0x14130f },
  }
}

/** 記念に残す北川橋の銘板と、橋から抜いた鋲・ボルト。 */
function createBridgePlate(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x7c664c), 0x7c8280)
  const [matte, rust] = [brush(0.9), brush(0.75, 0.25)]
  matte(object, sheet(60, 36, [1.4, 0.9], 1, (u, v) => [(u - 0.5) * 1.5, 0.004 + 0.003 * Math.sin(u * 19 + v * 4) * Math.sin(v * 11), (0.5 - v) * 0.86]), (x, _y, z) => new Color(0x5c584c).multiplyScalar(0.9 + 0.1 * Math.sin(x * 330) * Math.sin(z * 330)), [0, 0, 0.05])
  // 鋳物の銘板。字と縁が盛り上がり、へこんだ所に緑青が溜まる
  const cast = (paint: (ctx: Ctx, size: number) => void) => (ctx: Ctx, size: number): void => {
    ctx.save()
    paint(ctx, size)
    ctx.restore()
  }
  const letters = (ctx: Ctx, size: number, ink: string, edge: number): void => {
    ctx.fillStyle = ink
    ctx.strokeStyle = ink
    ctx.lineWidth = size * 0.022 + edge
    ctx.strokeRect(size * 0.045, size * 0.045, size * 0.91, size * 0.91)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // 正方形の絵を、横長の板へ引き伸ばすので、字は縦長に描く
    ctx.scale(1, 2.35)
    ctx.font = `900 ${size * 0.235}px "Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif`
    ctx.lineWidth = edge
    for (const [i, letter] of [...'北川橋'].entries()) {
      ctx.fillText(letter, size * (0.215 + i * 0.285), (size * 0.505) / 2.35)
      if (edge) ctx.strokeText(letter, size * (0.215 + i * 0.285), (size * 0.505) / 2.35)
    }
  }
  const bronze = new MeshStandardNodeMaterial({
    ...createSurface({
      seed: 343,
      size: 1024,
      color: (ctx, size, random) => {
        ctx.fillStyle = '#4f5a48'
        ctx.fillRect(0, 0, size, size)
        for (let i = 0; i < 900; i++) {
          ctx.fillStyle = random() < 0.5 ? 'rgba(98, 126, 104, 0.2)' : 'rgba(44, 36, 24, 0.24)'
          ctx.beginPath()
          ctx.ellipse(random() * size, random() * size, 3 + random() * 26, 5 + random() * 44, 0, 0, Math.PI * 2)
          ctx.fill()
        }
        cast((c, s) => letters(c, s, '#a08048', 0))(ctx, size)
      },
      height: (ctx, size) => {
        ctx.fillStyle = '#505050'
        ctx.fillRect(0, 0, size, size)
        cast((c, s) => letters(c, s, '#8c8c8c', 10))(ctx, size)
        cast((c, s) => letters(c, s, '#c8c8c8', 0))(ctx, size)
      },
      mottling: 0.3,
      bump: 0.1,
      normalStrength: 2.4,
      roughness: 0.5,
      roughnessVariation: 0.3,
    }),
    metalness: 0.45,
  })
  const plate = new Group()
  addMesh(plate, new PlaneGeometry(0.68, 0.29), bronze, [0, 0, 0.0135])
  matte(plate, roundedBox([0.7, 0.31, 0.026], 0.005), 0x5a5a40)
  for (const x of [-0.32, 0.32]) for (const y of [-0.125, 0.125]) rust(plate, new SphereGeometry(0.012, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), 0x6a5a38, [x, y, 0.0135])
  plate.position.set(-0.08, 0.165, -0.12)
  plate.rotation.set(-0.3, 0.06, 0)
  object.add(plate)
  matte(object, roundedBox([0.5, 0.05, 0.05], 0.006), 0x6a5238, [-0.08, 0.025, -0.2])
  matte(object, roundedBox([0.4, 0.018, 0.03], 0.004), 0x6a5238, [-0.08, 0.009, -0.045])
  // 抜いた鋲とボルト。頭は丸く、軸は錆びて痩せている
  const random = createRandom(344)
  const relief = createRelief(345)
  const corroded = (x: number, y: number, z: number): Color => new Color(0x5c3826).lerp(new Color(0x86502c), Math.max(0, Math.min(1, 0.5 + relief(x * 160 + z * 60, y * 160))))
  for (let i = 0; i < 11; i++) {
    const rivet = new Group()
    const length = 0.05 + random() * 0.03
    rust(rivet, turned([[0, 0.016], [0.009, 0.0145], [0.0155, 0.009], [0.0175, 0.001], [0.0175, 0], [0.0095, 0], [0.0088, -length * 0.5], [0.0095, -length], [0, -length - 0.001]], 18), corroded)
    rivet.position.set(-0.36 + (i % 6) * 0.115 + random() * 0.04, 0.018, 0.14 + Math.floor(i / 6) * 0.11 + random() * 0.04)
    rivet.rotation.set(Math.PI / 2 - 0.08, 0, random() * 6.28, 'YXZ')
    rivet.rotation.y = random() * 6.28
    object.add(rivet)
  }
  // 大きなボルトと、外したナット
  const hexagon = (r: number, h: number): BufferGeometry => new CylinderGeometry(r, r, h, 6)
  rust(object, hexagon(0.034, 0.024), corroded, [0.42, 0.034, 0.1], [0, 0, Math.PI / 2])
  rust(object, new CylinderGeometry(0.0165, 0.0165, 0.15, 16).rotateZ(Math.PI / 2), corroded, [0.33, 0.034, 0.1])
  for (let i = 0; i < 12; i++) rust(object, new TorusGeometry(0.0165, 0.0016, 5, 18).rotateY(Math.PI / 2), 0x4a2e20, [0.262 + i * 0.006, 0.034, 0.1])
  rust(object, hexagon(0.034, 0.028), corroded, [0.4, 0.016, 0.24], [0, 0.4, 0])
  matte(object, new CylinderGeometry(0.0165, 0.0165, 0.029, 16), 0x120d0a, [0.4, 0.0162, 0.24])
  // 錆を落とす、針金のブラシ
  matte(object, roundedBox([0.24, 0.02, 0.034], 0.007), 0x8a6234, [0.24, 0.036, 0.33], [0, 0.24, 0])
  for (let i = 0; i < 60; i++) rust(object, new CylinderGeometry(0.0009, 0.0007, 0.024, 3), 0x8c8468, [0.155 + (i % 15) * 0.0068 + random() * 0.002, 0.013, 0.341 + Math.floor(i / 15) * 0.0065 - (i % 15) * 0.0017], [random() * 0.2, 0, random() * 0.2])
  return {
    place: '北川橋の銘板と鋲',
    object,
    views: [new FieldCamera(30, [0.3, 0.66, 1.62], [0, 0.12, 0], 0.25), new FieldCamera(24, [0.12, 0.42, 1.05], [-0.04, 0.12, 0], 0.15, 0.1)],
    lighting: { key: { at: [-1.5, 1.7, 1.2], to: [0, 0.08, 0], intensity: 14, tint: 0xffecd4, angle: 0.6 }, fill: { at: [1.4, 0.8, 1.4], intensity: 1.3, tint: 0xdfe8ff }, sky: 1.05, backdrop: 0x12130f },
  }
}

/** 分解して油を差している腕時計。白い紙の上に、歯車・ねじ・工具が並ぶ。針は外してある。 */
function createWatchParts(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x5c4432), 0x8a8272)
  const [brass, steel, resin, matte] = [brush(0.3, 0.7), brush(0.25, 0.75), brush(0.4), brush(0.9)]
  matte(object, roundedBox([0.62, 0.008, 0.42], 0.003), 0x345244, [0, 0.004, 0.02])
  matte(object, roundedBox([0.34, 0.002, 0.27], 0.0008), 0x9c998e, [-0.04, 0.0092, 0.03], [0, 0.05, 0])
  // 機械の本体。地板に、縞の模様の受けと、赤い石の軸受けが並ぶ
  const [cx, cz, y] = [-0.1, 0.05, 0.0125]
  steel(object, turned([[0.056, -0.002], [0.057, 0.004], [0.053, 0.0055], [0, 0.0055]], 60), (x, _y, z) => new Color(0x8f9294).multiplyScalar(0.9 + 0.1 * Math.sin((x + z) * 900)), [cx, y, cz])
  const bridgeShape = (from: number, to: number, r0: number, r1: number): BufferGeometry => {
    const shape = new Shape()
    shape.absarc(0, 0, r1, from, to, false)
    shape.absarc(0, 0, r0, to, from, true)
    return new ExtrudeGeometry(shape, { depth: 0.003, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 2, curveSegments: 24 }).rotateX(-Math.PI / 2)
  }
  for (const [from, to, r0, r1] of [[0.1, 1.5, 0.008, 0.05], [1.58, 2.75, 0.008, 0.05], [2.83, 3.5, 0.008, 0.05], [-0.62, 0.02, 0.03, 0.05]] as const) steel(object, bridgeShape(from, to, r0, r1), (x, _y, z) => new Color(0xa2a4a2).multiplyScalar(0.84 + 0.16 * Math.sin((x * 0.8 + z) * 640)), [cx, y + 0.007, cz])
  for (const [a, r, big] of [[1.0, 0.034, 0], [1.7, 0.036, 1], [2.4, 0.036, 0], [3.1, 0.036, 0], [3.7, 0.04, 1], [0.7, 0.044, 1]] as const) {
    const at: Vec3 = [cx + Math.cos(a) * r, y + 0.0112, cz - Math.sin(a) * r]
    if (big) {
      steel(object, new CylinderGeometry(0.0042, 0.0042, 0.0016, 18), 0x4a5a8c, at)
      matte(object, worldBox(0.0074, 0.0004, 0.0009), 0x0a0b0d, [at[0], at[1] + 0.0009, at[2]], [0, a, 0])
    } else {
      brass(object, new TorusGeometry(0.0034, 0.0009, 6, 20).rotateX(Math.PI / 2), 0xb8903f, at)
      resin(object, new SphereGeometry(0.0028, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1), 0x8c1c34, at)
    }
  }
  // 見えている歯車と、てんぷの輪
  brass(object, createGear(0.017, 60, 0.0016, 5).rotateX(-Math.PI / 2), 0xb8903f, [cx + 0.02, y + 0.0075, cz + 0.026])
  brass(object, createGear(0.012, 44, 0.0016, 4).rotateX(-Math.PI / 2), 0xa8843e, [cx - 0.006, y + 0.0095, cz + 0.02])
  const wheel: Vec3 = [cx - 0.026, y + 0.012, cz + 0.026]
  brass(object, new TorusGeometry(0.0165, 0.0013, 8, 48).rotateX(Math.PI / 2), 0xc09a4a, wheel)
  for (const a of [0.4, 0.4 + Math.PI / 2]) brass(object, worldBox(0.032, 0.0008, 0.0016), 0xc09a4a, wheel, [0, a, 0])
  steel(object, pipe(Array.from({ length: 90 }, (_, i): Vec3 => [Math.cos(i * 0.33) * (0.0022 + i * 0.00008), 0, Math.sin(i * 0.33) * (0.0022 + i * 0.00008)]), 0.00022, 260, 4), 0x3c5a9a, [wheel[0], wheel[1] + 0.0016, wheel[2]])
  // 外して並べた歯車と、ねじ。大きさの順に置いてある
  const random = createRandom(347)
  for (const [i, r] of [0.024, 0.02, 0.0165, 0.0135, 0.011].entries()) {
    const at: Vec3 = [0.0 + i * 0.034 - (i > 3 ? 0.006 : 0), 0.0114, 0.105]
    ;(i % 3 === 2 ? steel : brass)(object, createGear(r * 0.72, 30 + i * 6, 0.0018, 5).rotateX(-Math.PI / 2), i % 3 === 2 ? 0x9a9ea0 : 0xb8903f, at)
    steel(object, new CylinderGeometry(0.0012, 0.0012, 0.01, 8), 0x9a9ea0, [at[0], at[1] + 0.003, at[2]])
  }
  for (let i = 0; i < 12; i++) {
    const at: Vec3 = [0.01 + (i % 6) * 0.017, 0.0112, 0.06 - Math.floor(i / 6) * 0.018]
    steel(object, turned([[0, 0.004], [0.0032, 0.0038], [0.0032, 0.0022], [0.0014, 0.002], [0.0012, 0]], 14), i % 5 === 0 ? 0x4a5a8c : 0x9a9ea0, at)
    matte(object, worldBox(0.0056, 0.0003, 0.0008), 0x0a0b0d, [at[0], at[1] + 0.004, at[2]], [0, random() * 3, 0])
  }
  // 外した側と、革の帯
  steel(object, turned([[0.058, 0], [0.066, 0.004], [0.066, 0.012], [0.06, 0.017], [0.056, 0.013], [0.056, 0.002], [0.05, 0.0015]], 60), 0x9a9c9a, [0.11, 0.0092, -0.045])
  // 針を外した文字盤
  const face = createPicture(384, 384, 348, (ctx, w) => {
    ctx.fillStyle = '#a8a69a'
    ctx.fillRect(0, 0, w, w)
    ctx.translate(w / 2, w / 2)
    ctx.fillStyle = '#23211d'
    for (let i = 0; i < 60; i++) {
      ctx.save()
      ctx.rotate((i / 60) * Math.PI * 2)
      ctx.fillRect(i % 5 ? -1 : -5, -w * 0.45, i % 5 ? 2 : 10, i % 5 ? 10 : 44)
      ctx.restore()
    }
    ctx.beginPath()
    ctx.arc(0, 0, 7, 0, Math.PI * 2)
    ctx.fill()
    ctx.textAlign = 'center'
    ctx.font = '700 26px serif'
    ctx.fillText('YAMADA', 0, -72)
  })
  addMesh(object, new CircleGeometry(0.058, 48).rotateX(-Math.PI / 2), new MeshStandardNodeMaterial({ map: face, roughness: 0.5 }), [0.11, 0.014, -0.045], [0, 0.3, 0])
  for (const s of [-1, 1]) {
    matte(object, loft([0, 0.3, 0.7, 1].map((t) => ({ center: [0.11 + s * 0.006 * t, 0.0135 + 0.01 * Math.sin(t * Math.PI), -0.045 + s * (0.062 + t * 0.08)] as Vec3, rx: 0.021 - t * 0.004, rz: 0.004 })), 0.4, 0, 14), 0x5a3826)
  }
  // ピンセット・ねじ回し・拡大鏡・油差し
  for (const s of [-1, 1]) steel(object, pipe([[-0.27, 0.014, 0.17], [-0.2 + s * 0.004, 0.016, 0.135 + s * 0.007], [-0.145, 0.013, 0.108]], 0.0026, 24, 6), 0xa0a4a6)
  for (const [i, tone] of [0x8c2f24, 0x2f5f80, 0x9a8a3a].entries()) {
    const at: Vec3 = [0.235 + i * 0.022, 0.0135, 0.06]
    brass(object, new CylinderGeometry(0.0048, 0.0048, 0.085, 12).rotateX(Math.PI / 2), 0x9a9ea0, at)
    resin(object, new CylinderGeometry(0.0056, 0.0056, 0.012, 12).rotateX(Math.PI / 2), tone, [at[0], at[1], at[2] + 0.046])
    steel(object, new CylinderGeometry(0.0014, 0.0014, 0.034, 8).rotateX(Math.PI / 2), 0x8c9092, [at[0], at[1], at[2] - 0.058])
  }
  resin(object, turned([[0.024, 0], [0.028, 0.004], [0.021, 0.04], [0.017, 0.044], [0.0145, 0.04], [0.02, 0.006]], 36), 0x111213, [-0.215, 0.0085, -0.06])
  resin(object, turned([[0, 0], [0.03, 0], [0.03, 0.012], [0.024, 0.014], [0.022, 0.006], [0, 0.005]], 32), 0x2a3a50, [-0.23, 0.0085, 0.05])
  // 覆いのガラス
  const dome = new MeshStandardNodeMaterial({ color: 0xb4c4c8, roughness: 0.05, transparent: true, opacity: 0.18, depthWrite: false })
  addMesh(object, turned([[0.045, 0], [0.045, 0.04], [0.032, 0.062], [0.008, 0.07], [0.008, 0.08], [0.011, 0.088], [0, 0.092]], 36), dome, [-0.05, 0.0085, -0.13]).castShadow = false
  for (const [i, r] of [0.016, 0.012, 0.009].entries()) brass(object, createGear(r, 24, 0.0018, 4).rotateX(-Math.PI / 2), i % 2 ? 0x9a9ea0 : 0xb8903f, [-0.065 + i * 0.02, 0.0105, -0.135 + (i % 2) * 0.018])
  return {
    place: '分解した腕時計',
    object,
    views: [new FieldCamera(28, [0.08, 0.44, 0.62], [0, 0.02, 0.02], 0.12), new FieldCamera(20, [-0.03, 0.3, 0.38], [-0.06, 0.012, 0.055], 0.07, 0.1)],
    lighting: { key: { at: [-0.7, 0.9, 0.35], to: [0, 0, 0.02], intensity: 3.4, tint: 0xffeed8, angle: 0.55 }, fill: { at: [0.7, 0.5, 0.6], intensity: 0.35, tint: 0xdfe8ff }, sky: 1.05, backdrop: 0x14120e },
  }
}

/** 輪ゴムで束ねた年賀はがきと、消印の道具。 */
function createNewYearCards(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x8c7250), 0x8a8c88)
  const [matte, gloss] = [brush(0.85), brush(0.35)]
  const faces = cardMaterial(420)
  const random = createRandom(371)
  // 束。紙の端は揃いきらず、輪ゴムの所で少しくびれる
  for (const [x, z, turn, count, face] of [[-0.3, -0.16, 0.12, 0.078, 0], [-0.17, -0.18, -0.06, 0.1, 3], [-0.03, -0.17, 0.05, 0.062, 2], [0.11, -0.19, -0.1, 0.09, 1], [0.25, -0.17, 0.08, 0.07, 3], [-0.2, 0.02, -0.14, 0.036, 2]] as const) {
    const bundle = new Group()
    for (let i = 0; i < count / 0.004; i++) matte(bundle, worldBox(POSTCARD.width - random() * 0.0012, 0.0036, POSTCARD.height - random() * 0.0014), [0xb4b0a2, 0xaaa696, 0xbab6a8][i % 3], [(random() - 0.5) * 0.0016, i * 0.004 + 0.002, (random() - 0.5) * 0.0016])
    addMesh(bundle, cardFace(face), faces, [0, count + 0.0006, 0], [-Math.PI / 2, 0, 0])
    for (const s of [-0.026, 0.03]) matte(bundle, roundedBox([POSTCARD.width + 0.003, count + 0.0036, 0.0022], 0.001), 0x9a6a34, [0, count / 2 + 0.0005, s])
    bundle.position.set(x, 0, z)
    bundle.rotation.y = turn
    object.add(bundle)
  }
  // 手前に広げた、手書きのはがき
  for (const [i, [x, z, turn]] of ([[-0.06, 0.1, 0.3], [0.05, 0.12, -0.12], [0.17, 0.09, 0.16], [0.28, 0.12, -0.3], [-0.33, 0.13, 0.5]] as const).entries()) {
    matte(object, worldBox(POSTCARD.width, 0.0012, POSTCARD.height), 0xb4b0a2, [x, 0.0012 + i * 0.0014, z], [0, turn, 0])
    const card = addMesh(object, cardFace([3, 0, 2, 1, 0][i]), faces, [x, 0.0022 + i * 0.0014, z])
    card.rotation.set(-Math.PI / 2, 0, turn)
  }
  // 木の柄の消印と、朱と黒の印肉
  gloss(object, turned([[0, 0.135], [0.012, 0.133], [0.0175, 0.12], [0.014, 0.1], [0.009, 0.075], [0.011, 0.05], [0.019, 0.036], [0.02, 0.03]], 26), 0x7a3f22, [0.375, 0.0, 0.02])
  gloss(object, turned([[0.02, 0.031], [0.021, 0.008], [0.019, 0]], 26), 0x3a3d40, [0.375, 0.0, 0.02])
  for (const [x, z, tone] of [[0.4, -0.12, 0x15161a], [0.42, 0.12, 0x8c241c]] as const) {
    gloss(object, turned([[0, 0.003], [0.04, 0.003], [0.043, 0.006], [0.043, 0.016], [0.04, 0.018]], 36), 0x8d9294, [x, 0, z])
    matte(object, new CylinderGeometry(0.0375, 0.0375, 0.004, 30), tone, [x, 0.0155, z])
  }
  return { place: '集められた年賀はがき', object, views: [new FieldCamera(29, [0.12, 0.42, 0.86], [0, 0.04, -0.02], 0.18), new FieldCamera(24, [0.2, 0.32, 0.5], [0.08, 0.02, 0.06], 0.1, 0.1)], lighting: { key: { at: [-0.9, 1.3, 0.6], to: [0, 0, 0], intensity: 7, tint: 0xfff0dc, angle: 0.55 }, fill: { at: [0.9, 0.7, 0.9], intensity: 0.7, tint: 0xdfe8ff }, sky: 1.05, backdrop: 0x15130f } }
}

/** 開業する展望台の入場券・案内の冊子と、記念品の小さな塔。 */
function createDeckTickets(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('cloth', 0x2c3a54), 0x747a84)
  const [matte, steel, gloss] = [brush(0.8), brush(0.28, 0.8), brush(0.35)]
  const skyline = (ctx: Ctx, w: number, h: number, base: number, random: () => number): void => {
    let x = 0
    while (x < w) {
      const [bw, bh] = [w * (0.02 + random() * 0.04), h * (0.06 + random() * 0.22)]
      ctx.fillStyle = '#16213a'
      ctx.fillRect(x, base - bh, bw, bh)
      ctx.fillStyle = '#b08c4c'
      for (let k = 0; k < 7; k++) if (random() < 0.5) ctx.fillRect(x + random() * bw * 0.8, base - random() * bh, w * 0.004, h * 0.012)
      x += bw
    }
  }
  const ticket = createPicture(1024, 420, 372, (ctx, w, h, random) => {
    const dusk = ctx.createLinearGradient(0, 0, 0, h)
    dusk.addColorStop(0, '#1c2f58')
    dusk.addColorStop(1, '#8a5c58')
    ctx.fillStyle = dusk
    ctx.fillRect(0, 0, w, h)
    skyline(ctx, w * 0.78, h, h, random)
    ctx.fillStyle = '#b4b0a2'
    ctx.fillRect(w * 0.78, 0, w * 0.22, h)
    ctx.fillStyle = '#c4c2b8'
    ctx.font = `900 78px ${JP_FONT}`
    ctx.textBaseline = 'middle'
    ctx.fillText('西都スカイデッキ', 46, 96, w * 0.7)
    ctx.font = `700 44px ${JP_FONT}`
    ctx.fillText('展望台入場券　大人 800円', 48, 178, w * 0.7)
    ctx.fillStyle = '#23262c'
    ctx.save()
    ctx.translate(w * 0.89, h / 2)
    ctx.rotate(-Math.PI / 2)
    ctx.textAlign = 'center'
    ctx.font = `900 56px ${JP_FONT}`
    ctx.fillText('見本', 0, 0)
    ctx.restore()
    ctx.fillStyle = '#5c5f66'
    for (let y = 6; y < h; y += 22) ctx.fillRect(w * 0.78 - 2, y, 4, 12)
  })
  const paper = new MeshStandardNodeMaterial({ map: ticket, roughness: 0.55 })
  for (const [i, [x, z, turn]] of ([[-0.22, 0.13, 0.16], [-0.1, 0.17, -0.1], [-0.3, 0.02, 0.34]] as const).entries()) {
    matte(object, worldBox(0.22, 0.001, 0.09), 0xb4b0a2, [x, 0.0024 + i * 0.0016, z], [0, turn, 0])
    addMesh(object, new PlaneGeometry(0.22, 0.09), paper, [x, 0.0032 + i * 0.0016, z]).rotation.set(-Math.PI / 2, 0, turn)
  }
  // 立てた冊子の表紙
  const cover = createPicture(560, 800, 373, (ctx, w, h, random) => {
    const dusk = ctx.createLinearGradient(0, 0, 0, h)
    dusk.addColorStop(0, '#0f1c3a')
    dusk.addColorStop(0.7, '#4c4a6c')
    dusk.addColorStop(1, '#9a6c54')
    ctx.fillStyle = dusk
    ctx.fillRect(0, 0, w, h)
    skyline(ctx, w, h, h * 0.94, random)
    ctx.fillStyle = '#20283c'
    ctx.fillRect(w * 0.4, h * 0.4, w * 0.2, h * 0.6)
    ctx.fillStyle = '#c09a54'
    ctx.fillRect(w * 0.385, h * 0.4, w * 0.23, h * 0.045)
    for (let y = h * 0.48; y < h * 0.96; y += 22) for (let x = 0; x < 5; x++) if (random() < 0.55) ctx.fillRect(w * 0.415 + x * w * 0.037, y, w * 0.022, 9)
    ctx.fillStyle = '#c4c2b8'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 66px ${JP_FONT}`
    ctx.fillText('西都スカイデッキ', w / 2, h * 0.13, w * 0.88)
    ctx.font = `700 36px ${JP_FONT}`
    ctx.fillText('あす 開業', w / 2, h * 0.225)
  })
  const sleeve = new MeshStandardNodeMaterial({ map: cover, roughness: 0.5 })
  for (const [x, z, turn] of [[-0.18, -0.14, 0.2], [0.02, -0.18, -0.08]] as const) {
    const book = new Group()
    addMesh(book, new PlaneGeometry(0.15, 0.214), sleeve, [0, 0.107, 0.0024])
    matte(book, worldBox(0.15, 0.214, 0.004), 0xb0aca0, [0, 0.107, 0])
    matte(book, worldBox(0.1, 0.012, 0.07), 0x3a2e24, [0, 0.006, 0.0])
    book.position.set(x, 0, z)
    book.rotation.set(-0.16, turn, 0, 'YXZ')
    object.add(book)
  }
  // 金属の小さなビルの模型。最上階だけが、磨いた金色をしている
  const tower = new Group()
  gloss(tower, roundedBox([0.1, 0.016, 0.1], 0.004), 0x241a14, [0, 0.008, 0])
  steel(tower, worldBox(0.046, 0.2, 0.046), 0x9a9fa4, [0, 0.116, 0])
  for (let i = 1; i < 16; i++) steel(tower, worldBox(0.0472, 0.0016, 0.0472), 0x4a5058, [0, 0.016 + i * 0.0125, 0])
  for (const s of [-1, 1]) for (const k of [-0.014, 0, 0.014]) {
    steel(tower, worldBox(0.0014, 0.2, 0.0476), 0x5a6068, [k, 0.116, 0])
    steel(tower, worldBox(0.0476, 0.2, 0.0014), 0x5a6068, [0, 0.116, k + s * 0.0001])
  }
  steel(tower, roundedBox([0.054, 0.018, 0.054], 0.003), 0xc09a44, [0, 0.224, 0])
  steel(tower, worldBox(0.03, 0.01, 0.03), 0x9a9fa4, [0, 0.238, 0])
  steel(tower, new CylinderGeometry(0.0008, 0.0016, 0.05, 8), 0x9a9fa4, [0, 0.266, 0])
  tower.position.set(0.2, 0, -0.04)
  tower.rotation.y = 0.5
  object.add(tower)
  // 鍵に付ける飾りと、記念のメダル
  for (const [x, z, r, tone] of [[0.13, 0.13, 0.021, 0xb8903f], [0.19, 0.155, 0.021, 0x9a9fa4]] as const) {
    steel(object, turned([[0, 0.0022], [r * 0.8, 0.0022], [r * 0.86, 0.0036], [r, 0.0034], [r, 0], [0, 0]], 40), tone, [x, 0.001, z])
    for (let i = 0; i < 5; i++) steel(object, worldBox(r * 0.18, 0.0014, r * (0.4 + ((i * 3) % 4) * 0.2)), tone, [x + (i - 2) * r * 0.26, 0.0034, z])
  }
  steel(object, new TorusGeometry(0.013, 0.0012, 8, 30).rotateX(Math.PI / 2), 0x9a9fa4, [0.27, 0.0022, 0.1])
  return { place: '展望台の入場券と記念品', object, views: [new FieldCamera(35, [0.14, 0.44, 0.95], [-0.04, 0.12, -0.02], 0.18), new FieldCamera(26, [0.0, 0.42, 0.62], [-0.16, 0.05, 0.06], 0.1, 0.1)], lighting: { key: { at: [-0.9, 1.2, 0.8], to: [0, 0.04, 0], intensity: 11, tint: 0xfff0dc, angle: 0.55 }, fill: { at: [0.9, 0.6, 0.9], intensity: 1.2, tint: 0xdfe8ff }, sky: 1.7, backdrop: 0x11141a } }
}

/** 会場の売店に並ぶ、灯の入る気球の置物。 */
function createBalloonToys(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xc89c70), 0x8a7c70)
  const matte = brush(0.8)
  const looks = [
    { tones: ['#a8281f', '#b8b09c'], band: null, basket: 0xa07c50 },
    { tones: ['#1f4a86', '#2f6a9c', '#1f4a86', '#a8a898'], band: '#c08a20', basket: 0x9a7448 },
    { tones: ['#2f6a48', '#8a9c3c'], band: '#b8b09c', basket: 0xa88050 },
    { tones: ['#c07a1c', '#a8481c'], band: null, basket: 0x9a7448 },
  ]
  for (const [i, [x, z, size, turn]] of ([[-0.44, -0.1, 0.024, 0.3], [0.02, -0.02, 0.03, -0.2], [0.46, -0.14, 0.022, 0.5], [-0.2, -0.46, 0.02, 0.1]] as const).entries()) {
    const toy = createHotAirBalloon(library, looks[i], 2)
    toy.setFlame(0.42)
    toy.object.scale.setScalar(size)
    toy.object.position.set(x, 0.024, z)
    toy.object.rotation.y = turn
    object.add(toy.object)
    // 木の台と、支えの針金
    matte(object, turned([[0, 0], [0.09, 0], [0.09, 0.014], [0.082, 0.022], [0, 0.022]], 40), 0x3f2c1e, [x, 0, z])
    matte(object, new CylinderGeometry(0.0016, 0.0016, size * 5, 6), 0x9a9486, [x, 0.024 + size * 2.4, z - size * 0.9])
  }
  addCard(object, [0.3, 0.045, 0.16], [0.26, 0.085], ['気球のランプ　1,500円'], '#b8b4a4', '#3a2a20')
  return { place: '会場の売店', object, views: [new FieldCamera(36, [0.32, 0.86, 1.95], [-0.02, 0.33, -0.1], 0.22), new FieldCamera(28, [0.42, 0.52, 1.45], [0.03, 0.36, -0.05], 0.12, 0.1)], lighting: { key: { at: [-1.2, 1.7, 1.4], to: [0, 0.2, 0], intensity: 6, tint: 0xffe4bc, angle: 0.6 }, fill: { at: [1.3, 0.8, 1.2], intensity: 1.1, tint: 0xffb070 }, sky: 1.4, backdrop: 0x14100e } }
}

/** 振る舞いのカニ汁を煮る、大きな鍋。 */
function createCrabPot(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xa8875c), 0x7c766c)
  const [matte, steel, gloss] = [brush(0.8), brush(0.32, 0.75), brush(0.3)]
  // 火にかけた鍋と、鉄の輪の台
  steel(object, turned([[0, 0.05], [0.34, 0.052], [0.4, 0.08], [0.42, 0.14], [0.425, 0.33], [0.445, 0.345], [0.445, 0.355], [0.405, 0.35], [0.4, 0.12], [0, 0.1]], 60), 0x8c9092)
  matte(object, new TorusGeometry(0.36, 0.022, 10, 60).rotateX(Math.PI / 2), 0x1c1d1f, [0, 0.03, 0])
  for (const s of [-1, 1]) steel(object, pipe([[s * 0.43, 0.3, -0.08], [s * 0.5, 0.31, -0.06], [s * 0.5, 0.31, 0.06], [s * 0.43, 0.3, 0.08]], 0.012, 20, 8), 0x74787a)
  const soup = addMesh(object, new CylinderGeometry(0.403, 0.403, 0.004, 56), new MeshStandardNodeMaterial({ color: 0x8a5426, roughness: 0.16 }), [0, 0.288, 0])
  soup.castShadow = false
  const random = createRandom(402)
  // 汁から出た具: カニ・大根・ねぎ・豆腐
  for (const [x, z, turn, scale] of [[-0.13, -0.06, 0.5, 0.95], [0.14, -0.13, -0.7, 0.9], [0.06, 0.13, 2.6, 0.92]] as const) {
    const crab = createCrab()
    crab.scale.setScalar(scale)
    crab.position.set(x, 0.25, z)
    crab.rotation.y = turn
    object.add(crab)
  }
  for (let i = 0; i < 46; i++) {
    const [a, r] = [random() * Math.PI * 2, Math.sqrt(random()) * 0.37]
    const at: Vec3 = [Math.cos(a) * r, 0.291, Math.sin(a) * r]
    const turn: Vec3 = [(random() - 0.5) * 0.3, random() * 3, (random() - 0.5) * 0.3]
    if (i % 3 === 0) matte(object, worldBox(0.034, 0.02, 0.034), 0xb8b2a0, at, turn)
    else if (i % 3 === 1) gloss(object, new TorusGeometry(0.013, 0.004, 6, 16).rotateX(Math.PI / 2), i % 2 ? 0x6c8a3c : 0xa8b078, at, turn)
    else matte(object, new CylinderGeometry(0.032, 0.032, 0.01, 16, 1, false, 0, Math.PI), 0xbcb698, at, turn)
  }
  // 掛けたお玉と、手前の椀
  steel(object, pipe([[0.24, 0.27, 0.16], [0.36, 0.38, 0.24], [0.52, 0.56, 0.34], [0.54, 0.58, 0.36]], 0.007, 20, 8), 0x9a9ea0)
  for (const [i, [x, z]] of ([[-0.62, 0.2], [-0.42, 0.42], [-0.72, 0.5], [0.66, 0.3], [0.5, 0.52]] as const).entries()) {
    gloss(object, turned([[0, 0.012], [0.03, 0.01], [0.034, 0], [0.04, 0], [0.042, 0.014], [0.064, 0.036], [0.072, 0.07], [0.068, 0.07], [0.058, 0.036], [0, 0.026]], 36), i % 2 ? 0x1c1614 : 0x6c1a14, [x, 0, z])
    gloss(object, new CylinderGeometry(0.066, 0.066, 0.002, 30), 0x8a5426, [x, 0.058, z])
    for (let k = 0; k < 4; k++) matte(object, worldBox(0.022, 0.014, 0.022), 0xb8b2a0, [x + Math.cos(k * 1.7) * 0.03, 0.062, z + Math.sin(k * 1.7) * 0.03], [0, k, 0])
  }
  for (const [x, z, w, h] of [[-0.05, -0.1, 0.8, 0.8], [0.1, 0.12, 0.7, 0.65]] as const) {
    const steam = createSmoke([w, h], 1, 0xc8c8c4, 0.34)
    steam.position.set(x, 0.3, z)
    object.add(steam)
  }
  return { place: '振る舞われるカニ汁', object, views: [new FieldCamera(32, [0.5, 1.02, 1.75], [-0.02, 0.24, -0.02], 0.22), new FieldCamera(25, [0.36, 0.92, 1.05], [0, 0.29, 0], 0.12, 0.1)], lighting: { key: { at: [-1.3, 1.9, 1.2], to: [0, 0.2, 0], intensity: 12, tint: 0xffe8c8, angle: 0.6 }, fill: { at: [1.3, 0.9, 1.1], intensity: 1, tint: 0xffc890 }, sky: 1.1, backdrop: 0x16120f } }
}

/** 冬の賞与の明細と、袋・電卓・通帳。金額は、伏せた印だけにする。 */
function createPaySlip(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xa07c58), 0x8f959a)
  const [matte, gloss, steel] = [brush(0.85), brush(0.35), brush(0.3, 0.7)]
  const slip = createPicture(1024, 720, 410, (ctx, w, h) => {
    ctx.fillStyle = '#b2aea2'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#2c4a5c'
    ctx.fillRect(40, 36, w - 80, 84)
    ctx.fillStyle = '#c4c0b4'
    center(ctx, 54)
    ctx.fillText('冬季賞与 支給明細書', w / 2, 80)
    ctx.textAlign = 'left'
    ctx.font = `700 34px ${JP_FONT}`
    for (const [k, [title, rows]] of ([['支給', ['基本賞与', '業績加算', '特別手当', '支給合計']], ['控除', ['健康保険', '厚生年金', '所得税', '控除合計']]] as const).entries()) {
      const x = 40 + k * 480
      ctx.fillStyle = '#8fa3a8'
      ctx.fillRect(x, 148, 464, 54)
      ctx.fillStyle = '#22303a'
      ctx.fillText(title, x + 18, 177)
      for (const [i, row] of rows.entries()) {
        const y = 202 + i * 82
        ctx.strokeStyle = '#5c6c70'
        ctx.lineWidth = 2
        ctx.strokeRect(x, y, 464, 82)
        ctx.fillStyle = '#2a2c2c'
        ctx.fillText(row, x + 18, y + 42)
        // 金額は、伏せた印だけ
        ctx.fillStyle = '#6c6e6a'
        for (let n = 0; n < 6; n++) ctx.fillRect(x + 236 + n * 34 + (n > 2 ? 12 : 0), y + 30, 22, 24)
      }
    }
    ctx.fillStyle = '#22303a'
    ctx.fillRect(40, 566, w - 80, 4)
    ctx.font = `900 42px ${JP_FONT}`
    ctx.fillText('差引支給額', 60, 626)
    ctx.fillStyle = '#56584f'
    for (let n = 0; n < 6; n++) ctx.fillRect(520 + n * 56 + (n > 2 ? 22 : 0), 604, 38, 42)
  })
  const paper = new PlaneGeometry(0.58, 0.41, 24, 1).rotateX(-Math.PI / 2)
  const position = paper.getAttribute('position')
  for (let i = 0; i < position.count; i++) position.setY(i, 0.004 + 0.02 * Math.abs(position.getX(i) / 0.29) ** 4)
  paper.computeVertexNormals()
  addMesh(object, paper, printed(slip), [0.02, 0.002, 0.1], [0, 0.12, 0])
  // 窓の付いた封筒と、赤い帯の賞与袋
  const bag = printed(createPicture(360, 720, 411, (ctx, w, h) => {
    ctx.fillStyle = '#b49a68'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#8c2a22'
    ctx.fillRect(0, 60, w, 14)
    ctx.fillRect(0, h - 74, w, 14)
    ctx.fillStyle = '#3a2c1c'
    center(ctx, 108)
    for (const [i, letter] of [...'賞与'].entries()) ctx.fillText(letter, w / 2, 220 + i * 150)
    ctx.font = `700 44px ${JP_FONT}`
    ctx.fillText('在中', w / 2, 520)
  }))
  for (const [x, z, turn, y] of [[-0.56, -0.06, 0.34, 0.008], [-0.5, 0.0, 0.16, 0.022]] as const) {
    matte(object, roundedBox([0.24, 0.012, 0.48], 0.004), 0xa8905e, [x, y, z], [0, turn, 0])
    addMesh(object, new PlaneGeometry(0.236, 0.476), bag, [x, y + 0.0068, z], [-Math.PI / 2, 0, turn])
  }
  // 電卓
  const calculator = new Group()
  gloss(calculator, roundedBox([0.2, 0.026, 0.3], 0.01), 0x33383e, [0, 0.022, 0])
  matte(calculator, worldBox(0.165, 0.004, 0.056), 0x5e6a5c, [0, 0.036, -0.1])
  for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) matte(calculator, roundedBox([0.033, 0.012, 0.027], 0.004), c === 3 ? 0x8a5a2c : r === 0 ? 0x7a3a34 : 0x8c9094, [-0.063 + c * 0.042, 0.039, -0.043 + r * 0.038])
  calculator.position.set(0.56, 0, 0.0)
  calculator.rotation.y = -0.28
  object.add(calculator)
  // 通帳と、万年筆
  for (const [i, tone] of [0x2c4a78, 0x7a3440].entries()) {
    matte(object, roundedBox([0.3, 0.008, 0.2], 0.003), tone, [0.44 + i * 0.05, 0.006 + i * 0.009, -0.36 + i * 0.02], [0, 0.2 - i * 0.24, 0])
    matte(object, worldBox(0.16, 0.001, 0.016), 0xa8a48c, [0.44 + i * 0.05, 0.0106 + i * 0.009, -0.4 + i * 0.02], [0, 0.2 - i * 0.24, 0])
  }
  const pen = new Group()
  gloss(pen, turned([[0, -0.13], [0.006, -0.128], [0.0095, -0.1], [0.011, 0], [0.0105, 0.05], [0.006, 0.1], [0, 0.13]], 28), 0x1a1c24)
  steel(pen, new CylinderGeometry(0.0114, 0.0114, 0.008, 24), 0xa88c50, [0, 0.0, 0])
  steel(pen, roundedBox([0.004, 0.08, 0.004], 0.0015), 0xa88c50, [0, -0.07, 0.0125])
  pen.rotation.set(Math.PI / 2, 0, 1.0)
  pen.position.set(0.24, 0.014, 0.38)
  object.add(pen)
  return { place: '冬の賞与の明細書', object, views: [new FieldCamera(31, [0.32, 1.02, 1.66], [0.06, 0.0, -0.02], 0.22), new FieldCamera(24, [0.2, 0.8, 0.98], [0.02, 0.01, 0.08], 0.12, 0.1)], lighting: tableLight(9) }
}

/** 台秤で体重を量る、カピバラの赤ちゃん。 */
function createBabyScale(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('paintedMetal', 0x9aa2a4, 0.2), 0x9aa092)
  const [matte, gloss, steel] = [brush(0.85), brush(0.4), brush(0.28, 0.7)]
  // 秤の台と皿・表示
  gloss(object, roundedBox([0.62, 0.075, 0.46], 0.022), 0x8e969a, [0, 0.05, 0])
  for (const s of [-1, 1]) for (const z of [-0.17, 0.17]) matte(object, new CylinderGeometry(0.022, 0.025, 0.014, 16), 0x24272a, [s * 0.25, 0.007, z])
  steel(object, new CylinderGeometry(0.06, 0.08, 0.03, 32), 0x74797c, [0, 0.1, -0.03])
  steel(object, turned([[0, 0], [0.3, 0.001], [0.325, 0.006], [0.338, 0.03], [0.345, 0.03], [0.332, 0], [0.31, -0.008], [0, -0.008]], 64), 0x9da2a4, [0, 0.123, -0.03]).scale.z = 0.62
  const panel = new Group()
  matte(panel, roundedBox([0.3, 0.075, 0.012], 0.006), 0x1b1e21)
  const display = screen(createPicture(512, 128, 412, (ctx, w, h) => {
    ctx.fillStyle = '#1a2a20'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#8fc49a'
    center(ctx, 98)
    ctx.fillText('1.52', w * 0.4, h * 0.55)
    ctx.font = `700 56px ${JP_FONT}`
    ctx.fillText('kg', w * 0.8, h * 0.62)
  }), 0.9)
  addMesh(panel, new PlaneGeometry(0.2, 0.05), display, [-0.03, 0, 0.0068])
  for (const [i, tone] of [0x4a7c54, 0x8c3a30].entries()) gloss(panel, new CylinderGeometry(0.0095, 0.0095, 0.006, 18), tone, [0.094 + i * 0.028, 0, 0.008], [Math.PI / 2, 0, 0])
  panel.position.set(0, 0.052, 0.232)
  panel.rotation.x = -0.12
  object.add(panel)
  // 皿に敷いたタオルと、赤ちゃん
  addMesh(object, sheet(40, 26, [1, 1], 1, (u, v) => {
    const [x, z] = [(u - 0.5) * 0.56, (0.5 - v) * 0.33]
    return [x, 0.0 + 0.006 * Math.sin(x * 38 + z * 21) + 0.004 * Math.sin(z * 54) + (Math.abs(u - 0.5) * 2) ** 6 * 0.016, z]
  }), library.material('cloth', 0xb8a88c), [0, 0.136, -0.03])
  const [baby] = createCapybaras(library, 1)
  baby.object.position.set(-0.03, 0.142, -0.04)
  baby.object.rotation.y = 0.95
  baby.object.scale.setScalar(0.36)
  object.add(markDynamic(baby.object))
  // 記録の用紙と、哺乳瓶・餌の青菜
  matte(object, roundedBox([0.24, 0.008, 0.33], 0.004), 0x7a5c3c, [0.62, 0.006, 0.12], [0, -0.3, 0])
  const record = printed(createPicture(512, 720, 413, (ctx, w, h) => {
    ctx.fillStyle = '#b4b0a4'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#28302c'
    center(ctx, 44)
    ctx.fillText('カピバラ 成長の記録', w / 2, 60, w * 0.86)
    ctx.strokeStyle = '#6c746c'
    ctx.lineWidth = 2
    for (let i = 0; i < 9; i++) ctx.strokeRect(36, 110 + i * 62, w - 72, 62)
    for (const x of [170, 330]) {
      ctx.beginPath()
      ctx.moveTo(x, 110)
      ctx.lineTo(x, 110 + 9 * 62)
      ctx.stroke()
    }
    ctx.font = `700 30px ${JP_FONT}`
    for (const [i, title] of ['なまえ', '体重', '元気'].entries()) ctx.fillText(title, [103, 250, 403][i], 142)
    for (const [i, row] of [['1号', '1.49', '◎'], ['2号', '1.52', '◎']].entries()) for (const [k, cell] of row.entries()) ctx.fillText(cell, [103, 250, 403][k], 204 + i * 62)
  }))
  addMesh(object, new PlaneGeometry(0.216, 0.304), record, [0.62, 0.0115, 0.125], [-Math.PI / 2, 0, -0.3])
  steel(object, roundedBox([0.08, 0.014, 0.03], 0.005), 0x8a8e90, [0.575, 0.017, -0.022], [0, -0.3, 0])
  matte(object, turned([[0, 0.003], [0.034, 0.004], [0.0375, 0.013], [0.0375, 0.094], [0, 0.094]], 36), 0xb8b2a4, [-0.56, 0, -0.1])
  addMesh(object, turned([[0, 0], [0.036, 0.002], [0.04, 0.012], [0.04, 0.12], [0.03, 0.142], [0.026, 0.15]], 36), createClear(0xa8b4b8, 0.08, 0.5), [-0.56, 0, -0.1]).castShadow = false
  gloss(object, new CylinderGeometry(0.031, 0.031, 0.026, 28), 0x4a7898, [-0.56, 0.161, -0.1])
  gloss(object, turned([[0.024, 0.174], [0.02, 0.182], [0.009, 0.19], [0.008, 0.208], [0, 0.213]], 24), 0xa88060, [-0.56, 0, -0.1])
  const random = createRandom(414)
  const leaf = brush(0.7)
  for (let i = 0; i < 46; i++) {
    const long = 0.13 + random() * 0.1
    leaf(object, new CylinderGeometry(0.0012, 0.0042, long, 5).scale(1, 1, 0.4), [0x5a7a34, 0x6c8a3c, 0x486a2c][i % 3], [-0.6 + random() * 0.16, 0.008 + random() * 0.03, 0.22 + random() * 0.1], [1.35 + random() * 0.4, random() * 1.2, (random() - 0.5) * 1.4])
  }
  return {
    place: '赤ちゃんの体重測定',
    object,
    views: [new FieldCamera(29, [0.42, 0.62, 1.62], [0.08, 0.17, 0], 0.22), new FieldCamera(24, [0.42, 0.42, 1.02], [0.03, 0.2, 0], 0.14, 0.1)],
    lighting: { key: { at: [-1.4, 2.1, 1.7], to: [0, 0.15, 0], intensity: 13, tint: 0xfff0dc, angle: 0.6 }, fill: { at: [1.6, 0.9, 1.5], intensity: 1.5, tint: 0xe4ecff }, sky: 1.2, backdrop: 0x1a1a16 },
    update(time) {
      baby.head.rotation.x = 0.06 + 0.1 * Math.max(0, Math.sin(time * 1.1)) + 0.02 * Math.sin(time * 7)
      baby.head.rotation.y = Math.sin(time * 0.7) * 0.22
    },
  }
}

/** 飼い主の部屋に残った、迷い猫の寝床。替えの首輪と器・おもちゃが置いてある。 */
function createCatCorner(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(6, 0.1, 4, 1), library.material('wood', 0xa8845c), [0, -0.05, 0])
  addMesh(object, worldBox(6, 3, 0.1, 2.4), library.material('interior', 0xa89c88), [0, 1.5, -1.1])
  addMesh(object, worldBox(6, 0.09, 0.03, 0.9), library.material('wood', 0x7c5c3c), [0, 0.045, -1.035])
  const [matte, gloss, steel] = [brush(0.9), brush(0.4), brush(0.3, 0.7)]
  // 丸い寝床。ふちの詰め物と、くぼんだ敷布
  const cloth = library.material('cloth', 0x8a7f94)
  const lining = library.material('cloth', 0xb4aa94)
  const relief = createRelief(451)
  const rim = sheet(64, 16, [1.6, 0.5], 1, (u, v) => {
    const [a, b] = [u * Math.PI * 2, v * Math.PI * 2]
    const low = 1 - 0.42 * Math.exp(-((Math.sin((a - Math.PI / 2) / 2) * 2.2) ** 2))
    const [r, tube] = [0.3, (0.088 + 0.006 * relief(a * 3, b * 1.4)) * (0.92 + 0.08 * Math.cos(a * 12)) * (0.72 + 0.28 * low)]
    return [Math.cos(a) * (r + tube * Math.cos(b)), 0.088 * low + tube * Math.sin(b) * low, Math.sin(a) * (r + tube * Math.cos(b))]
  })
  addMesh(object, rim, cloth, [-0.1, 0.012, -0.28])
  addMesh(object, sheet(40, 40, [0.6, 0.6], 1, (u, v) => {
    const [x, z] = [(u - 0.5) * 0.62, (0.5 - v) * 0.62]
    const r = Math.min(Math.hypot(x, z), 0.29) / 0.29
    const k = Math.hypot(x, z) > 0.29 ? 0.29 / Math.hypot(x, z) : 1
    return [x * k, 0.045 + 0.05 * r ** 2.4 + 0.006 * relief(x * 9, z * 9), z * k]
  }), lining, [-0.1, 0.012, -0.28])
  // 赤い首輪と鈴。寝床の前に置いてある
  const collar = pipe(Array.from({ length: 41 }, (_, i): Vec3 => {
    const a = (i / 40) * Math.PI * 2
    return [Math.cos(a) * 0.052, 0.007 + 0.002 * Math.sin(a * 3), Math.sin(a) * 0.046]
  }), 0.0052, 80, 8)
  matte(object, collar, 0xa01f1c, [0.32, 0.002, 0.13])
  steel(object, new SphereGeometry(0.0125, 20, 14), 0xb8923c, [0.32, 0.013, 0.187])
  steel(object, new TorusGeometry(0.0128, 0.0014, 6, 24).rotateX(Math.PI / 2), 0x8a6a28, [0.32, 0.013, 0.187])
  steel(object, roundedBox([0.017, 0.012, 0.006], 0.002), 0xa8acae, [0.32, 0.009, 0.083])
  const bowls = createCatBowls()
  bowls.position.set(0.52, 0, -0.42)
  bowls.rotation.y = -0.25
  object.add(bowls)
  // 棒の先に羽根の付いたおもちゃ・毛糸の玉・小さなねずみ
  matte(object, pipe([[-0.62, 0.012, 0.24], [-0.4, 0.014, 0.12], [-0.2, 0.012, 0.16]], 0.004, 24, 8), 0x4c6c8a)
  for (let i = 0; i < 9; i++) matte(object, sheet(4, 12, [1, 1], 1, (u, v) => [(u - 0.5) * 0.02 * Math.sin(Math.PI * v), 0.003 + 0.022 * v * ((i % 3) / 2), v * 0.1]), [0xa8743a, 0x5c4430, 0xb4a888][i % 3], [-0.2, 0.011, 0.16], [0, 1 + i * 0.13, 0])
  const yarn = 0x7c8c4c
  matte(object, new SphereGeometry(0.043, 24, 18), 0x64743c, [-0.52, 0.045, -0.02])
  for (let i = 0; i < 26; i++) matte(object, new TorusGeometry(0.0432, 0.0024, 5, 40), i % 2 ? yarn : 0x8c9c58, [-0.52, 0.045, -0.02], [i * 1.1, i * 0.7, i * 1.9])
  matte(object, pipe([[-0.5, 0.004, 0.018], [-0.42, 0.003, 0.06], [-0.44, 0.003, 0.14], [-0.34, 0.003, 0.2]], 0.0024, 40, 6), yarn)
  matte(object, new SphereGeometry(0.03, 20, 14).scale(0.72, 0.66, 1.25), 0x84807a, [0.12, 0.02, 0.27], [0, 0.9, 0])
  for (const s of [-1, 1]) matte(object, new SphereGeometry(0.0085, 12, 8).scale(1, 1, 0.4), 0xa07c78, [0.12 + s * 0.012 + 0.015, 0.04, 0.27 + 0.014 - s * 0.012], [0, 0.9, 0])
  matte(object, pipe([[0.09, 0.012, 0.245], [0.055, 0.004, 0.23], [0.04, 0.004, 0.19], [0.01, 0.004, 0.2]], 0.0022, 24, 6), 0x5c4c48)
  // 爪とぎと、餌の缶
  const post = library.material('cloth', 0xa8926c)
  addMesh(object, roundedBox([0.36, 0.035, 0.36], 0.01), library.material('wood', 0x9c7c58), [-0.86, 0.018, -0.62])
  addMesh(object, new CylinderGeometry(0.05, 0.05, 0.56, 28), post, [-0.86, 0.31, -0.62])
  for (let i = 0; i < 24; i++) matte(object, new TorusGeometry(0.0506, 0.0048, 5, 28).rotateX(Math.PI / 2), 0x9c865c, [-0.86, 0.05 + i * 0.0225, -0.62])
  addMesh(object, roundedBox([0.24, 0.03, 0.24], 0.01), cloth, [-0.86, 0.6, -0.62])
  for (const [i, [x, z]] of ([[0.8, -0.7], [0.9, -0.66], [0.85, -0.68]] as const).entries()) {
    const y = i === 2 ? 0.072 : 0.036
    gloss(object, new CylinderGeometry(0.044, 0.044, 0.068, 30), [0x4c7490, 0x9a6a3c, 0x4c7490][i], [x, y, z])
    steel(object, new CylinderGeometry(0.0452, 0.0452, 0.006, 30), 0xa8acae, [x, y + 0.034, z])
  }
  return {
    place: 'ミケの寝床と 替えの首輪',
    object,
    views: [new FieldCamera(30, [0.72, 0.86, 1.62], [0.1, 0.08, -0.12], 0.22), new FieldCamera(24, [0.62, 0.5, 0.92], [0.22, 0.04, 0.02], 0.12, 0.1)],
    lighting: { key: { at: [-1.5, 1.9, 1.2], to: [0, 0, -0.2], intensity: 11, tint: 0xffecd0, angle: 0.62 }, fill: { at: [1.5, 1, 1], intensity: 1, tint: 0xd8e4ff }, sky: 1, backdrop: 0x15120e },
  }
}

/** 車の足元の、アクセルとブレーキのペダル。 */
function createPedals(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const [rubber, steel, resin, matte] = [brush(0.72), brush(0.3, 0.7), brush(0.45), brush(0.92)]
  const relief = createRelief(481)
  // 床から前の壁へ、丸く立ち上がる敷物
  addMesh(object, sheet(60, 60, [2, 1.7], 1.9, (u, v) => {
    const s = v * 1.7
    const [y, z] = s < 0.9 ? [0, 0.62 - s] : [0.62 * Math.sin((s - 0.9) * 0.95), -0.28 - 0.42 * (1 - Math.cos((s - 0.9) * 0.95)) - (s - 0.9) * 0.12]
    return [(u - 0.5) * 2, y + 0.004 * relief(u * 26, v * 22), z]
  }), library.material('carpet', 0x55585c))
  // ゴムの敷物。溝が並ぶ
  resin(object, roundedBox([0.6, 0.012, 0.56], 0.005), 0x1a1c1e, [-0.02, 0.012, 0.3])
  for (let i = 0; i < 17; i++) resin(object, roundedBox([0.52, 0.006, 0.012], 0.002), 0x26292b, [-0.02, 0.02, 0.07 + i * 0.029])
  for (const s of [-1, 1]) resin(object, roundedBox([0.02, 0.014, 0.54], 0.004), 0x26292b, [-0.02 + s * 0.29, 0.02, 0.3])
  // 左右の内張り
  matte(object, roundedBox([0.16, 0.95, 1.2], 0.05), 0x2c2f33, [0.55, 0.42, -0.05], [0, 0.08, 0.05])
  matte(object, roundedBox([0.12, 0.95, 1.2], 0.05), 0x2c2f33, [-0.72, 0.42, -0.05], [0, -0.08, -0.05])
  resin(object, roundedBox([1.5, 0.2, 0.5], 0.05), 0x1c1e21, [0, 0.8, -0.36])
  // 上から吊るされた、幅の広いブレーキ
  const brake = new Group()
  steel(brake, pipe([[0, 0.5, -0.2], [0, 0.32, -0.17], [0, 0.14, -0.06], [0, 0.02, -0.014]], 0.012, 30, 10), 0x5c6163)
  rubber(brake, roundedBox([0.15, 0.085, 0.018], 0.007), 0x17191a)
  steel(brake, roundedBox([0.158, 0.093, 0.012], 0.007), 0x8c9294, [0, 0, -0.008])
  for (let i = 0; i < 5; i++) rubber(brake, roundedBox([0.128, 0.007, 0.008], 0.002), 0x2b2e30, [0, -0.028 + i * 0.014, 0.01])
  brake.position.set(-0.1, 0.22, -0.13)
  brake.rotation.x = -0.52
  object.add(brake)
  // 細長いアクセル。床の側に蝶番がある
  const throttle = new Group()
  rubber(throttle, roundedBox([0.068, 0.23, 0.016], 0.006), 0x17191a, [0, 0.115, 0])
  steel(throttle, roundedBox([0.074, 0.236, 0.01], 0.006), 0x8c9294, [0, 0.115, -0.008])
  for (let i = 0; i < 11; i++) rubber(throttle, roundedBox([0.052, 0.006, 0.007], 0.002), 0x2b2e30, [0, 0.026 + i * 0.018, 0.009])
  steel(throttle, new CylinderGeometry(0.012, 0.012, 0.08, 16).rotateZ(Math.PI / 2), 0x6a6f71, [0, -0.004, -0.008])
  throttle.position.set(0.14, 0.055, -0.05)
  throttle.rotation.set(-0.55, 0, -0.05)
  object.add(throttle)
  // 左足を置く台
  resin(object, roundedBox([0.12, 0.26, 0.03], 0.01), 0x25282a, [-0.44, 0.13, -0.16], [-0.62, 0, 0])
  for (let i = 0; i < 6; i++) resin(object, roundedBox([0.096, 0.008, 0.008], 0.002), 0x34383a, [-0.44, 0.055 + i * 0.03, -0.094 - i * 0.0214], [-0.62, 0, 0])
  // 床に落ちた砂粒
  const random = createRandom(482)
  for (let i = 0; i < 60; i++) matte(object, worldBox(0.004, 0.002, 0.003), 0x6a6458, [(random() - 0.5) * 0.7, 0.024, 0.04 + random() * 0.5], [0, random() * 3, 0])
  return {
    place: '車のペダル 左がブレーキ',
    object,
    views: [new FieldCamera(34, [0.24, 0.62, 1.02], [0.12, 0.2, -0.06], 0.22), new FieldCamera(30, [0.28, 0.5, 0.72], [0.12, 0.2, -0.08], 0.14, 0.1)],
    lighting: { key: { at: [-0.7, 1.25, 1.15], to: [0, 0.1, 0], intensity: 20, tint: 0xf0f4ff, angle: 0.6 }, fill: { at: [0.6, 0.6, 0.8], intensity: 1.2, tint: 0xfff0dc }, sky: 2.2, backdrop: 0x0c0d0f },
  }
}

/** 修理台に開いた、骨の折れた傘。 */
function createUmbrellaRepair(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xa07a54), 0x8c7a60)
  const [steel, matte, resin, wood] = [brush(0.3, 0.65), brush(0.88), brush(0.42), brush(0.5)]
  const umbrella = createUmbrellaMaker().open(0x2f4c6e, 0xa4a08c)
  // 裏を手前に向けて寝かせ、骨を見せる
  umbrella.position.set(-0.16, 0.5, -0.34)
  umbrella.rotation.set(-1.2, 0.35, 0.1, 'YXZ')
  object.add(umbrella)
  // 骨をつなぐ細い管・替えの骨・ペンチ・糸巻き
  for (let i = 0; i < 7; i++) steel(object, pipe([[0, 0.006, 0], [0.26, 0.008, 0.004], [0.5, 0.006, 0]], 0.0028, 8, 6), 0x9a9ea0, [0.12 + i * 0.012, 0, 0.36 + i * 0.022], [0, 0.12 + (i % 3) * 0.05, 0])
  matte(object, turned([[0, 0], [0.07, 0], [0.078, 0.028], [0.072, 0.028], [0.064, 0.006], [0, 0.006]], 30), 0x8a8270, [0.4, 0, 0.12])
  const random = createRandom(484)
  for (let i = 0; i < 22; i++) steel(object, new CylinderGeometry(0.0035, 0.0035, 0.02, 8).rotateZ(Math.PI / 2), 0xb0a070, [0.4 + (random() - 0.5) * 0.09, 0.01 + random() * 0.01, 0.12 + (random() - 0.5) * 0.09], [0, random() * 6, 0])
  for (const s of [-1, 1]) {
    resin(object, pipe([[0, 0.012, 0], [s * 0.024, 0.012, 0.05], [s * 0.028, 0.012, 0.12], [s * 0.014, 0.012, 0.17]], 0.0088, 20, 10), 0x8c2a22, [-0.42, 0, 0.34], [0, 0.7, 0])
    steel(object, roundedBox([0.011, 0.012, 0.06], 0.003).translate(s * 0.006, 0.012, -0.03), 0x7c8284, [-0.42, 0, 0.34], [0, 0.7, 0])
  }
  steel(object, new CylinderGeometry(0.012, 0.012, 0.018, 18), 0x7c8284, [-0.42, 0.013, 0.34])
  for (const [i, x] of [-0.72, -0.64, 0.66].entries()) {
    const tone = [0x2f4c6e, 0x8a2c30, 0x3a3a3c][i]
    const z = 0.05 + i * 0.08
    for (const y of [0.004, 0.066]) wood(object, new CylinderGeometry(0.026, 0.026, 0.008, 24), 0xa88458, [x, y, z])
    matte(object, new CylinderGeometry(0.021, 0.021, 0.054, 24), (_x, y) => new Color(tone).multiplyScalar(0.8 + 0.2 * Math.sin(y * 2600)), [x, 0.035, z])
  }
  return {
    place: '骨を直す傘 修理店の作業台',
    object,
    views: [new FieldCamera(34, [0.4, 1.15, 2.2], [0.16, 0.5, -0.08], 0.25), new FieldCamera(30, [0.52, 0.8, 1.4], [0.12, 0.34, 0.02], 0.15, 0.1)],
    lighting: { key: { at: [-1.2, 1.9, 1.5], to: [0, 0.2, 0], intensity: 21, tint: 0xffdca8, angle: 0.6 }, fill: { at: [1.5, 0.9, 1.2], intensity: 1.2, tint: 0xd8e4ff }, sky: 1, backdrop: 0x14110d },
  }
}

/** 警察の車の後ろに広げた台の上の、拡声器・無線機・見取り図。 */
function createLoudhailer(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('paintedMetal', 0x5c6268), 0x3c4048)
  const [resin, matte, steel, rubber] = [brush(0.42), brush(0.9), brush(0.3, 0.65), brush(0.7)]
  const horn = createMegaphone()
  horn.position.set(-0.36, 0.121, -0.1)
  horn.rotation.set(0, 0.62, 1.35, 'YXZ')
  object.add(horn)
  // 家の周りの道を書き込んだ、手書きの見取り図
  const plan = createPicture(1024, 720, 489, (ctx, w, h, random) => {
    ctx.fillStyle = '#a9a798'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = 'rgba(70, 90, 110, 0.25)'
    ctx.lineWidth = 1.5
    for (let x = 32; x < w; x += 32) ctx.strokeRect(x, -4, 0.1, h + 8)
    for (let y = 32; y < h; y += 32) ctx.strokeRect(-4, y, w + 8, 0.1)
    const line = (points: readonly (readonly [number, number])[], tone: string, width: number): void => {
      ctx.strokeStyle = tone
      ctx.lineWidth = width
      ctx.beginPath()
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x + random() * 4, y + random() * 4) : ctx.moveTo(x, y)))
      ctx.stroke()
    }
    for (const y of [420, 520]) line([[30, y], [360, y + 3], [700, y - 2], [990, y + 2]], '#23282e', 5)
    for (const [x, y, bw, bh] of [[90, 170, 200, 190], [390, 150, 230, 210], [720, 180, 210, 180], [120, 570, 220, 110], [660, 570, 240, 110]] as const) line([[x, y], [x + bw, y], [x + bw, y + bh], [x, y + bh], [x, y]], '#23282e', 4)
    line([[380, 140], [632, 142], [630, 372], [378, 370], [380, 140]], '#8e2018', 9)
    for (const [x, y] of [[250, 470], [560, 470], [800, 470]] as const) {
      ctx.fillStyle = '#1c3c78'
      ctx.fillRect(x, y - 16, 62, 30)
    }
    ctx.fillStyle = '#23282e'
    ctx.font = '600 40px "Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('住宅', 505, 250)
    ctx.fillText('2階 窓', 505, 306)
    ctx.fillText('封鎖', 70, 482)
    ctx.fillText('封鎖', 952, 482)
  })
  addMesh(object, sheet(20, 14, [1, 1], 1, (u, v) => [(u - 0.5) * 0.62, 0.004 + 0.012 * Math.max(0, u - 0.8) * 5 * v, (0.5 - v) * 0.44]), printed(plan), [0.2, 0, 0.12], [0, -0.16, 0])
  // 無線機。呼び出しの灯だけが点いている
  const radio = new Group()
  resin(radio, roundedBox([0.066, 0.15, 0.036], 0.008), 0x1b1d20)
  rubber(radio, new CylinderGeometry(0.006, 0.0085, 0.15, 16), 0x141618, [-0.02, 0.15, 0])
  for (const [x, h] of [[0.006, 0.02], [0.024, 0.016]] as const) resin(radio, new CylinderGeometry(0.008, 0.009, h, 20), 0x2c3033, [x, 0.075 + h / 2, 0])
  for (let i = 0; i < 7; i++) rubber(radio, roundedBox([0.044, 0.0028, 0.003], 0.001), 0x34383b, [0, 0.012 - i * 0.008, 0.019])
  addMesh(radio, new PlaneGeometry(0.044, 0.02), glow(0x9cc49a, 0.35), [0, 0.046, 0.0185])
  addMesh(radio, new SphereGeometry(0.0032, 12, 8), glow(0xff3a1c, 3), [0.024, 0.066, 0.018]).castShadow = false
  steel(radio, roundedBox([0.03, 0.07, 0.006], 0.002), 0x5c6264, [0, 0, -0.022])
  radio.position.set(0.5, 0.026, 0.2)
  radio.rotation.set(-Math.PI / 2, 0, -0.35)
  object.add(radio)
  // 見取り図を照らす懐中電灯と、書き込みに使ったペン
  matte(object, new CylinderGeometry(0.0055, 0.0055, 0.13, 14).rotateZ(Math.PI / 2), 0x8e2018, [0.18, 0.012, 0.31], [0, 0.4, 0])
  resin(object, turned([[0, -0.13], [0.017, -0.13], [0.018, 0.02], [0.027, 0.05], [0.029, 0.075], [0.025, 0.076], [0, 0.07]], 28).rotateX(Math.PI / 2), 0x202326, [0.42, 0.03, -0.22], [0, 1.9, 0])
  return {
    place: '警察の拡声器と無線機',
    object,
    views: [new FieldCamera(32, [0.36, 0.86, 1.6], [0.12, 0.08, 0.02], 0.25), new FieldCamera(28, [0.12, 0.42, 1.15], [-0.06, 0.09, 0], 0.15, 0.1)],
    lighting: { key: { at: [-1.1, 1.4, 0.9], to: [0, 0, 0.05], intensity: 15, tint: 0xf2f0e4, angle: 0.55 }, fill: { at: [1.6, 0.7, 0.5], intensity: 3, tint: 0xff4a34 }, sky: 0.8, backdrop: 0x07090d },
  }
}

/** 停電に備えて並べた、懐中電灯・ラジオ・電池・養生テープ・水。 */
function createStormKit(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x94785a), 0x565a58)
  const [resin, matte, metal] = [brush(0.42), brush(0.88), brush(0.28, 0.65)]
  // 手回しの充電もできるラジオ
  const radio = new Group()
  resin(radio, roundedBox([0.24, 0.13, 0.062], 0.014), 0xa8492a, [0, 0.067, 0])
  resin(radio, roundedBox([0.222, 0.112, 0.01], 0.006), 0x24272a, [0, 0.067, 0.03])
  for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if (Math.hypot(x - 4, y - 4) < 4.4) resin(radio, new CylinderGeometry(0.0028, 0.0028, 0.002, 8).rotateX(Math.PI / 2), 0x0a0b0c, [-0.058 + (x - 4) * 0.0092, 0.067 + (y - 4) * 0.0092, 0.0352])
  addMesh(radio, new PlaneGeometry(0.086, 0.03), screen(createPicture(344, 120, 494, (ctx, w, h) => {
    ctx.fillStyle = '#b89a5c'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#2a2418'
    ctx.lineWidth = 3
    for (let i = 0; i < 25; i++) {
      ctx.beginPath()
      ctx.moveTo(20 + i * 12.7, h * 0.72)
      ctx.lineTo(20 + i * 12.7, h * (i % 6 ? 0.6 : 0.44))
      ctx.stroke()
    }
    ctx.fillStyle = '#a82818'
    ctx.fillRect(w * 0.42, h * 0.3, 5, h * 0.56)
  }), 0.55), [0.052, 0.098, 0.0354]).castShadow = false
  for (const [x, r] of [[0.028, 0.013], [0.079, 0.019]] as const) metal(radio, new CylinderGeometry(r, r * 1.05, 0.013, 30).rotateX(Math.PI / 2), 0x9a9c9c, [x, 0.052, 0.041])
  metal(radio, new CylinderGeometry(0.0022, 0.003, 0.27, 10), 0xa4a8aa, [0.1, 0.24, -0.018], [0, 0, -0.42])
  resin(radio, pipe([[-0.1, 0.13, 0], [-0.085, 0.166, 0], [0.085, 0.166, 0], [0.1, 0.13, 0]], 0.0055, 30, 10), 0x24272a)
  radio.position.set(0.13, 0, -0.16)
  radio.rotation.y = -0.24
  object.add(radio)
  // 点けたままの懐中電灯。台を横へ照らす
  const torch = new Group()
  resin(torch, turned([[0, 0], [0.0165, 0.001], [0.018, 0.006], [0.018, 0.13], [0.0215, 0.142], [0.0315, 0.17], [0.0325, 0.196], [0.03, 0.198], [0, 0.19]], 40), 0x202428)
  for (let i = 0; i < 9; i++) resin(torch, new TorusGeometry(0.0181, 0.0009, 6, 36).rotateX(Math.PI / 2), 0x111315, [0, 0.022 + i * 0.0095, 0])
  metal(torch, new TorusGeometry(0.0305, 0.0022, 10, 40).rotateX(Math.PI / 2), 0xa8acae, [0, 0.1975, 0])
  addMesh(torch, new CylinderGeometry(0.0278, 0.0278, 0.001, 32), glow(0xfff0cc, 2.2), [0, 0.1968, 0]).castShadow = false
  resin(torch, roundedBox([0.011, 0.024, 0.008], 0.003), 0xb8481c, [0, 0.112, 0.0185])
  torch.position.set(-0.05, 0.0325, 0.17)
  torch.rotation.set(0, 0.3, Math.PI / 2)
  object.add(torch)
  // 単1の電池
  for (const [i, [x, z, turn]] of ([[0.14, 0.13, 0.5], [0.185, 0.175, 0.62], [0.24, 0.12, -0.3]] as const).entries()) {
    const cell = new Group()
    resin(cell, new CylinderGeometry(0.0168, 0.0168, 0.058, 30), i === 2 ? 0x24272a : 0x1f2c44)
    resin(cell, new CylinderGeometry(0.01695, 0.01695, 0.017, 30, 1, true), 0xb88a34, [0, 0.0205, 0])
    metal(cell, new CylinderGeometry(0.0048, 0.0048, 0.004, 16), 0xb0b2b0, [0, 0.031, 0])
    cell.position.set(x, 0.0168, z)
    cell.rotation.set(Math.PI / 2, 0, turn)
    object.add(cell)
  }
  // 養生テープ。端が少しめくれている
  matte(object, turned([[0.038, 0], [0.056, 0], [0.056, 0.05], [0.038, 0.05], [0.038, 0]], 48), 0x4c7c54, [-0.27, 0, 0.09])
  matte(object, turned([[0.0365, 0], [0.0385, 0], [0.0385, 0.05], [0.0365, 0.05], [0.0365, 0]], 48), 0x9c8560, [-0.27, 0.0004, 0.09])
  matte(object, sheet(12, 3, [0.09, 0.05], 0.1, (u, v) => [-0.27 + 0.0562 * Math.cos(1.1 - u * 0.5) + u * 0.02, 0.0002 + v * 0.05, 0.09 + 0.0562 * Math.sin(1.1 - u * 0.5) + u * u * 0.03]), 0x588a60)
  // 飲み水
  const [plastic, content] = [createClear(0x90a4ac, 0.06, 0.55), createClear(0x44606c, 0.16, 0.7)]
  const label = createPicture(1560, 300, 495, (ctx, w, h) => {
    ctx.fillStyle = '#3c6484'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#c2c8c4'
    center(ctx, 118)
    ctx.fillText('飲料水', w / 2, h * 0.4, w * 0.24)
    center(ctx, 66, 700)
    ctx.fillText('2L', w / 2, h * 0.78)
  })
  for (const [i, [x, z]] of ([[-0.29, -0.2], [-0.165, -0.25]] as const).entries()) {
    const bottle = new Group()
    fillBottle(bottle, [[0, 0.002], [0.044, 0], [0.049, 0.008], [0.0475, 0.09], [0.0495, 0.1], [0.0475, 0.112], [0.049, 0.2], [0.034, 0.25], [0.0155, 0.272], [0.0155, 0.284]], 0.244, plastic, content, [0, 0, 0])
    addWrap(bottle, 0.0497, 0.06, printed(label), [0, 0.158, 0], 0.32 - i * 0.05)
    resin(bottle, new CylinderGeometry(0.0172, 0.0172, 0.019, 32), 0x9ca6aa, [0, 0.292, 0])
    bottle.position.set(x, 0, z)
    object.add(bottle)
  }
  return {
    place: '停電に備える道具',
    object,
    views: [new FieldCamera(30, [0.24, 0.72, 1.46], [-0.01, 0.115, -0.03], 0.22), new FieldCamera(26, [0.3, 0.32, 0.86], [0.02, 0.07, 0.02], 0.14, 0.1)],
    lighting: { key: { at: [1, 1.15, 0.7], to: [0, 0.05, 0], intensity: 9, tint: 0xffe8c4, angle: 0.6 }, fill: { at: [-1.2, 0.9, 1], intensity: 1.5, tint: 0xc4d6ff }, sky: 0.75, backdrop: 0x0e1012 },
  }
}

/** 箱から出したドミノと、並べている途中の列。 */
function createDominoBox(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xa07a50), 0x4a5460)
  const resin = brush(0.36)
  const tones = [0xa8281e, 0xb8862a, 0x2c6a9c, 0x3c8050, 0xb0b2ac]
  const random = createRandom(1401)
  const tile = roundedBox([DOMINO.width, DOMINO.height, DOMINO.depth], 0.0012)
  // 紙の箱。ふたを開けて、中に立てて詰めてある
  const card = library.material('cardboard', 0xb4a084)
  const box = new Group()
  addMesh(box, roundedBox([0.33, 0.004, 0.2], 0.001), card, [0, 0.002, 0])
  for (const s of [-1, 1]) {
    addMesh(box, roundedBox([0.33, 0.07, 0.004], 0.001), card, [0, 0.035, s * 0.1])
    addMesh(box, roundedBox([0.004, 0.07, 0.2], 0.001), card, [s * 0.165, 0.035, 0])
  }
  for (let row = 0; row < 4; row++) for (let i = 0; i < 22; i++) {
    if (row === 3 && i > 13) continue
    resin(box, tile.clone(), tones[(row + Math.floor(i / 6)) % 5], [-0.147 + i * 0.0134, 0.043 + random() * 0.002, -0.069 + row * 0.046], [0, Math.PI / 2, 0])
  }
  box.position.set(-0.24, 0, -0.1)
  box.rotation.y = 0.2
  object.add(box)
  // 弧を描いて並べている列と、まだ置いていない数個
  for (let i = 0; i < 13; i++) {
    const a = -0.5 + i * 0.125
    resin(object, tile.clone(), tones[Math.floor(i / 3) % 5], [-0.08 + Math.sin(a) * 0.36, DOMINO.height / 2, -0.16 + Math.cos(a) * 0.34], [0, a + Math.PI / 2, 0])
  }
  for (const [i, [x, z, turn]] of ([[0.3, -0.12, 0.5], [0.37, -0.05, -0.7], [0.25, -0.02, 1.4]] as const).entries()) resin(object, tile.clone(), tones[i + 1], [x, 0.0061 + (i === 2 ? 0 : 0), z], [-Math.PI / 2, 0, turn])
  return { place: '挑戦に使ったドミノ', object, views: tableViews(0.44, [0.02, 0.035, 0.08], 0.02), lighting: tableLight(15) }
}

/** 棚から下ろした、鉄道模型の車両。 */
function createModelTrains(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x6c4c34), 0x4c5058)
  const [matte, steel] = [brush(0.85), brush(0.32, 0.7)]
  const relief = createRelief(1402)
  for (const [i, [tone, stripe, nose]] of ([[0xb08a3c, 0x7c2420, false], [0x9c2c24, 0xb4b0a4, true], [0xaeb2b4, 0x1c4a8c, true]] as const).entries()) {
    const z = -0.13 + i * 0.105
    // 砕石を敷いた、短い線路の台
    const stand = new Group()
    addMesh(stand, roundedBox([0.4, 0.012, 0.07], 0.003, 0.4), library.material('wood', 0x9c7450), [0, 0.006, 0])
    matte(stand, sheet(120, 14, [0.38, 0.054], 1, (u, v) => [(u - 0.5) * 0.38, 0.012 + 0.0055 * Math.sin(Math.PI * v) ** 0.5 + 0.0006 * relief(u * 90, v * 13), (0.5 - v) * 0.054]), (x, _, w) => new Color(0x7c766c).multiplyScalar(0.8 + 0.3 * relief(x * 240, w * 240)))
    for (let k = 0; k < 26; k++) matte(stand, roundedBox([0.0065, 0.0024, 0.036], 0.0006), 0x4a3a2e, [-0.18 + k * 0.0144, 0.0184, 0])
    for (const s of [-1, 1]) steel(stand, roundedBox([0.38, 0.0032, 0.0022], 0.0005), 0x9c9894, [0, 0.0212, s * 0.0115])
    const car = createDisplayCar(tone, stripe, nose)
    // 車輪
    for (const dx of [-0.085, -0.062, 0.062, 0.085]) for (const s of [-1, 1]) steel(car, new CylinderGeometry(0.0068, 0.0068, 0.0024, 20).rotateX(Math.PI / 2), 0x3a3c3e, [dx, 0.0082, s * 0.0115])
    car.position.set(0.01, 0.0214, 0)
    stand.add(car)
    stand.position.set((i - 1) * 0.045, 0, z)
    stand.rotation.y = -0.14
    object.add(stand)
  }
  return { place: '会場に並ぶ模型', object, views: tableViews(0.36, [0.03, 0.04, 0.06]), lighting: tableLight(26) }
}

/** 摘みたてのいちご。 */
function createStrawberryPack(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xa8865c), 0x5c6c58)
  for (const [x, z, turn, seed] of [[-0.13, -0.1, 0.12, 1403], [0.09, -0.07, -0.1, 1404]] as const) {
    const pack = createBerryPack(seed)
    pack.position.set(x, 0, z)
    pack.rotation.y = turn
    object.add(pack)
  }
  // 台に置いた数粒
  const juicy = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.26, side: DoubleSide })
  for (const [x, z, turn, size] of [[-0.03, 0.045, 0.7, 1.15], [0.03, 0.065, -0.6, 1.05], [-0.1, 0.05, 2.1, 1]] as const) addMesh(object, createBerryGeometry(true), juicy, [x, 0.0185 * size, z], [-1.42, turn, 0]).scale.setScalar(size)
  return { place: '摘みたてのいちご', object, views: tableViews(0.36, [-0.02, 0.02, 0.02]), lighting: tableLight(24) }
}

/** 石こうで取ったクマの足型と、熊よけの鈴・スプレー。 */
function createBearGoods(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x9c8468), 0x4c5248)
  const [chalk, resin, metal, strap, brass] = [brush(0.92), brush(0.4), brush(0.3, 0.65), brush(0.88), brush(0.26, 0.75)]
  const relief = createRelief(491)
  // 足型。5本の指と、爪の先が、離れて付く
  const bump = (x: number, y: number, [cx, cy, w, h, turn]: readonly number[]): number => {
    const [dx, dy] = [x - cx, y - cy]
    const [c, s] = [Math.cos(turn), Math.sin(turn)]
    const r = Math.hypot((dx * c + dy * s) / w, (dy * c - dx * s) / h)
    return r < 1 ? (1 - r ** 2.6) ** 0.55 : 0
  }
  const toes = [[-0.071, 0.052, 0.018, 0.023, 0.42], [-0.038, 0.078, 0.019, 0.025, 0.2], [0, 0.087, 0.0195, 0.026, 0], [0.038, 0.079, 0.019, 0.025, -0.2], [0.07, 0.054, 0.018, 0.023, -0.42]]
  const claws = toes.map(([x, y, , , turn]) => [x * 1.12 - Math.sin(turn) * 0.004, y + 0.042, 0.0062, 0.0125, turn])
  const pads = [[0, -0.008, 0.078, 0.044, 0], [-0.03, -0.022, 0.044, 0.034, 0.3], [0.03, -0.022, 0.044, 0.034, -0.3]]
  const cast = (u: number, v: number): Vec3 => {
    const [a, r] = [u * Math.PI * 2, v]
    const edge = 1 + 0.035 * relief(Math.cos(a) * 3, Math.sin(a) * 3)
    const inner = Math.min(r / 0.86, 1)
    const [x, y] = [Math.sin(a) * inner * 0.128 * edge, 0.022 + Math.cos(a) * inner * 0.142 * edge]
    if (r > 0.86) return [x, 0.03 * (1 - (r - 0.86) / 0.14), -y]
    const pad = Math.max(...pads.map((shape) => bump(x, y, shape)))
    const toe = Math.max(...toes.map((shape) => bump(x, y, shape)))
    const claw = Math.max(...claws.map((shape) => bump(x, y, shape)))
    const rim = 0.004 * smooth(0.8, 0.86, r)
    return [x, 0.03 + rim + 0.015 * pad + 0.0125 * toe + 0.008 * claw + 0.0012 * relief(x * 60, y * 60) + 0.0005 * relief(x * 260, y * 260), -y]
  }
  chalk(object, sheet(150, 84, [1, 1], 1, cast), 0xb4b0a4, [-0.2, 0.002, 0.08], [0.0, 0.3, 0])
  // 真鍮の鈴。革の帯で、荷物に付ける
  const bell = new Group()
  brass(bell, turned([[0.0385, 0], [0.041, 0.002], [0.0405, 0.007], [0.034, 0.02], [0.029, 0.04], [0.024, 0.054], [0.012, 0.0625], [0, 0.064]], 44), 0xb08a44)
  brass(bell, turned([[0, 0.0605], [0.0225, 0.051], [0.0275, 0.038], [0.0325, 0.019], [0.0385, 0]], 44), 0x6a5226)
  for (const [y, r] of [[0.0125, 0.0375], [0.0455, 0.0278]] as const) brass(bell, new TorusGeometry(r, 0.0011, 8, 48).rotateX(Math.PI / 2), 0x8c6c32, [0, y, 0])
  brass(bell, new TorusGeometry(0.009, 0.0022, 10, 28), 0x9c7c3c, [0, 0.071, 0])
  brass(bell, new SphereGeometry(0.0095, 20, 14), 0x5c4a2c, [0.012, 0.004, 0.01])
  bell.position.set(0.17, 0.034, 0.16)
  bell.rotation.set(1.2, 0.5, 0.3, 'YXZ')
  object.add(bell)
  strap(object, sheet(40, 3, [0.3, 0.02], 0.1, (u, v) => {
    const a = u * Math.PI * 1.7 + 0.2
    return [0.2 + 0.05 * Math.cos(a), 0.012 + 0.011 * Math.sin(a * 0.5) + (v - 0.5) * 0.02, 0.055 + 0.052 * Math.sin(a)]
  }), 0x5c3824)
  strap(object, sheet(40, 3, [0.3, 0.02], 0.1, (u, v) => {
    const a = (1 - u) * Math.PI * 1.7 + 0.2
    return [0.2 + 0.0485 * Math.cos(a), 0.012 + 0.011 * Math.sin(a * 0.5) + (v - 0.5) * 0.02, 0.055 + 0.0505 * Math.sin(a)]
  }), 0x402618)
  metal(object, new TorusGeometry(0.021, 0.0032, 10, 36).scale(0.72, 1, 1), 0x8c9294, [0.267, 0.0045, 0.03], [-Math.PI / 2, 0, 0.6])
  // 熊よけのスプレー。横向きの噴射口と、抜け止めの付いた引き金
  const can = new Group()
  metal(can, turned([[0, 0], [0.027, 0], [0.0295, 0.004], [0.0295, 0.176], [0.024, 0.192], [0.0145, 0.198], [0.0145, 0.204], [0, 0.204]], 44), 0x1f2326)
  // 正面から読めるのは、1周のうち4分の1ほど
  const wrapArt = createPicture(1504, 1024, 493, (ctx, w, h) => {
    ctx.fillStyle = '#8c1f16'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#b89a34'
    ctx.fillRect(0, h * 0.6, w, h * 0.045)
    ctx.fillStyle = '#c9c2ac'
    center(ctx, 170)
    ctx.fillText('クマ', w / 2, h * 0.27, w * 0.23)
    ctx.fillText('よけ', w / 2, h * 0.47, w * 0.23)
    center(ctx, 84, 700)
    ctx.fillText('スプレー', w / 2, h * 0.76, w * 0.23)
  })
  addWrap(can, 0.0299, 0.128, printed(wrapArt), [0, 0.094, 0], 0.3)
  for (const y of [0.026, 0.162]) resin(can, new CylinderGeometry(0.0301, 0.0301, 0.006, 44, 1, true), 0xb89a34, [0, y, 0])
  resin(can, roundedBox([0.036, 0.034, 0.05], 0.008), 0x191b1d, [0, 0.219, -0.002])
  resin(can, roundedBox([0.02, 0.012, 0.062], 0.005), 0x191b1d, [0, 0.244, 0.006], [0.22, 0, 0])
  resin(can, new CylinderGeometry(0.0055, 0.0065, 0.014, 18).rotateX(Math.PI / 2), 0xb8481c, [0, 0.224, 0.028])
  resin(can, pipe([[0, 0.236, -0.026], [0, 0.226, -0.05], [0, 0.18, -0.054], [0, 0.128, -0.042], [0, 0.118, -0.031]], 0.0048, 24, 10), 0x191b1d)
  resin(can, roundedBox([0.026, 0.01, 0.022], 0.003), 0xc46a1c, [0, 0.2525, -0.012], [0.22, 0, 0])
  can.position.set(0.32, 0, -0.03)
  can.rotation.y = -0.45
  object.add(can)
  // 足型の幅を測る巻き尺と、筆
  resin(object, roundedBox([0.07, 0.034, 0.066], 0.014), 0xb08c1c, [0.03, 0.017, -0.18], [0, 0.5, 0])
  metal(object, roundedBox([0.18, 0.0012, 0.017], 0.0004), 0xb4a860, [-0.08, 0.006, -0.115], [0, 0.5, 0])
  for (let i = 0; i < 17; i++) resin(object, roundedBox([0.0012, 0.0006, i % 5 ? 0.006 : 0.011], 0.0002), 0x2c2a22, [-0.08 + (i - 8) * 0.01 * Math.cos(0.5), 0.0069, -0.115 - (i - 8) * 0.01 * Math.sin(0.5)], [0, 0.5, 0])
  const powder = createRandom(492)
  for (let i = 0; i < 90; i++) {
    const [a, r] = [powder() * Math.PI * 2, 0.14 + powder() ** 2 * 0.12]
    chalk(object, worldBox(0.003 + powder() * 0.004, 0.002, 0.004), 0xa8a498, [-0.2 + Math.cos(a) * r, 0.001, 0.08 + Math.sin(a) * r], [0, powder() * 3, 0])
  }
  return {
    place: 'クマの足型と熊よけの道具',
    object,
    views: [new FieldCamera(30, [0.27, 0.78, 1.16], [0.075, 0.055, 0.05], 0.22), new FieldCamera(26, [-0.05, 0.46, 0.72], [-0.12, 0.03, 0.06], 0.14, 0.1)],
    lighting: { key: { at: [-1.3, 0.75, 0.35], to: [0, 0, 0.05], intensity: 12, tint: 0xfff0d8, angle: 0.55 }, fill: { at: [1.2, 0.9, 1], intensity: 1.5, tint: 0xd4e2ff }, sky: 0.85, backdrop: 0x0e100d },
  }
}

/** NRM-44: 警察が公開した、少女の写真と特徴の画面。 */
function createMissingGirl(): InsertSet {
  const object = new Group()
  const panel = (map: Texture): MeshStandardNodeMaterial => screen(map, 0.62)
  // 斜めの縞の入った、明るい灰色の地
  const stripe = (ctx: CanvasRenderingContext2D, w: number, h: number, tones: readonly [string, string], pitch: number): void => {
    ctx.fillStyle = tones[0]
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = tones[1]
    for (let x = -h; x < w + pitch; x += pitch) {
      ctx.beginPath()
      ctx.moveTo(x, h)
      ctx.lineTo(x + pitch / 2, h)
      ctx.lineTo(x + pitch / 2 + h, 0)
      ctx.lineTo(x + h, 0)
      ctx.fill()
    }
  }
  addMesh(object, new PlaneGeometry(6, 3.75), panel(createPicture(1024, 640, 1151, (ctx, w, h) => stripe(ctx, w, h, ['#8e9391', '#868b89'], 26))), [0, 0, -0.02])
  // 左: 「行方不明」の見出しと写真、その下に名前
  addMesh(object, new PlaneGeometry(0.6, 0.67), panel(createPicture(900, 1005, 1153, (ctx, w, h) => {
    ctx.fillStyle = '#1e2224'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#e0e1dd'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 98px ${JP_FONT}`
    for (const [i, letter] of [...'行方不明'].entries()) ctx.fillText(letter, w / 2 + (i - 1.5) * 142, 74)
    ctx.textAlign = 'left'
    ctx.font = `700 54px ${JP_FONT}`
    ctx.fillText('市内北区', 40, 836)
    ctx.fillText('小学1年生', 40, 932)
    ctx.font = `900 84px ${JP_FONT}`
    ctx.fillText('白瀬 こはるさん', 40 + 260, 926, 470)
    ctx.font = `700 50px ${JP_FONT}`
    ctx.fillText('(7)', 788, 932)
  })), [-0.5, -0.005, 0])
  // 写真は、顔の大きく見える正方形に切り抜く
  const picture = createChildPicture()
  picture.repeat.set(1, 0.8)
  picture.offset.set(0, 0.19)
  addMesh(object, new PlaneGeometry(0.4, 0.4), panel(picture), [-0.5, 0.03, 0.002])
  // 右: いなくなるまでの足取り。最後の1行だけ赤い
  addMesh(object, new PlaneGeometry(0.99, 0.67), panel(createPicture(1484, 1005, 1152, (ctx, w, h) => {
    stripe(ctx, w, h, ['#c6c9c6', '#bfc2bf'], 60)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    for (const [i, [time, event]] of ([['12月26日 午前8時ごろ', '母親と一緒に朝食を食べる'], ['午後1時ごろ', '「友だちの家へ行く」と外出'], ['午後3時ごろ', '北山の森の入り口で目撃される'], ['午後5時ごろ', '母親が捜しに行くと姿がなかった']] as const).entries()) {
      const y = 62 + i * 243
      ctx.font = `700 56px ${JP_FONT}`
      ctx.fillStyle = '#3c4446'
      ctx.fillRect(48, y - 38, ctx.measureText(time).width + 44, 78)
      ctx.fillStyle = '#e2e4e0'
      ctx.fillText(time, 70, y + 4)
      ctx.font = `900 84px ${JP_FONT}`
      ctx.fillStyle = i === 3 ? '#a01c14' : '#181c1e'
      ctx.fillText(event, 52, y + 104, 1390)
    }
  })), [0.32, -0.005, 0])
  return {
    place: '警察が公開した写真',
    object,
    views: [new FieldCamera(42, [0, 0, 2], [0, 0, 0], 0, 0.05), new FieldCamera(27, [-0.34, -0.02, 2], [-0.34, -0.02, 0], 0, 0.06)],
    lighting: { key: { at: [0, 1, 2], to: [0, 0, 0], intensity: 0.4 }, fill: { at: [0, 0, 2], intensity: 0 }, sky: 0.1, backdrop: 0x1a2a30 },
  }
}

const FACTORIES: Readonly<Record<InsertId, (library: SurfaceLibrary) => InsertSet>> = {
  goods: createGoods,
  sale: createSale,
  wardOffice: (library) => createBuilding(library, '東区役所', '東区役所', 301, 'tile', 4),
  cityHall: (library) => createBuilding(library, '市役所', '市役所', 317, 'fins', 5),
  broadcaster: (library) => createBuilding(library, '東都放送', '東都放送 本社', 331, 'glass', 7),
  bookshelf: createBookshelf,
  heater: createHeater,
  lock: createLock,
  tap: createTap,
  thermometer: createThermometer,
  market: createMarket,
  officeRoom: createOffice,
  controlRoom: createControlRoom,
  emergencyButton: createEmergencyButton,
  starChart: createStarChart,
  ducks: createDucks,
  supplies: createSupplies,
  feed: createFeed,
  signal: createSignal,
  bulbs: createBulbs,
  pub: createPub,
  busStop: createBusStop,
  lottery: createLottery,
  roadGear: createRoadGear,
  pavementCore: createCoreSamples,
  tireChain: createTireChain,
  strawHats: createStrawHats,
  tunnelPhoto: createTunnelPhoto,
  divingGear: createDivingGear,
  farewellGifts: createFarewellGifts,
  bridgePlate: createBridgePlate,
  watchParts: createWatchParts,
  newYearCards: createNewYearCards,
  deckTickets: createDeckTickets,
  balloonToys: createBalloonToys,
  crabPot: createCrabPot,
  paySlip: createPaySlip,
  babyScale: createBabyScale,
  catCorner: createCatCorner,
  cityAlbum: createCityAlbum,
  pedals: createPedals,
  umbrellaRepair: createUmbrellaRepair,
  loudhailer: createLoudhailer,
  bearGoods: createBearGoods,
  stormKit: createStormKit,
  missingGirl: createMissingGirl,
  dominoBox: createDominoBox,
  modelTrains: createModelTrains,
  strawberries: createStrawberryPack,
  observatory: createObservatory,
  ledTubes: createLedTubes,
  waterMeter: createWaterMeter,
  patrolGear: createPatrolGear,
  cartons: createCartons,
  winterWear: createWinterWear,
  instrumentShelter: createInstrumentShelter,
  departureBoard: createDepartureBoard,
  securityCamera: createSecurityCamera,
  waterMonitor: createWaterMonitor,
  yakitori: createYakitori,
  closedShop: createClosedShop,
  tradingDesk: createTradingDesk,
  studyRoom: createStudyRoom,
  returnPost: createReturnPost,
  fuelPump: createFuelPump,
  kettle: createKettle,
  ladder: createLadder,
  lumber: createLumber,
  windowLock: createWindowLock,
  firstAid: createFirstAid,
  noticeBoard: createNoticeBoard,
  antenna: createAntenna,
  money: createMoney,
  appliances: createAppliances,
  washer: createWasher,
  slippers: createSlippers,
  doorLatch: createDoorLatch,
  keyCutting: createKeyCutting,
  zooGate: createZooGate,
  roadBoard: createRoadBoard,
  flowers: createFlowers,
  salmon: createSalmon,
  snowfall: createSnowfall,
  concert: createConcert,
  certificate: createCertificate,
  popupShop: createPopupShop,
  bakery: createBakery,
  vegetables: createVegetables,
  ramen: createRamen,
}

export function createInsertFootage(library: SurfaceLibrary): InsertFootage {
  const scene = new Scene()
  const backdrop = new Color()
  scene.background = backdrop
  const fog = new FogExp2(0x000000, 0)
  scene.fog = fog
  const sky = new HemisphereLight(0xb8c8e4, 0x6a5a48, 1)
  scene.add(sky, new AmbientLight(0x8090b0, 0.12))
  const key: SpotLight = createSpot(scene, 0xffffff, 1, [0, 3, 3], [0, 0, 0], 0.6, 80)
  const fill = new PointLight(0xffffff, 1, 40, 1.7)
  scene.add(fill)

  const sets = new Map<InsertId, InsertSet>()
  const find = (id: InsertId): InsertSet => {
    const made = sets.get(id)
    if (made) return made
    const set = FACTORIES[id](library)
    mergeStatic(set.object)
    finishMaterials(set.object, 'indoor')
    // 初回撮影の1画角だけで、もう一方の画角に映る物も準備を終えるようにする
    set.object.traverse((part) => (part.frustumCulled = false))
    set.object.visible = false
    scene.add(set.object)
    sets.set(id, set)
    return set
  }

  let shown: InsertSet | null = null
  let view = new FieldCamera(30, [0, 1, 3], [0, 0, 0])
  return {
    scene,
    get view() {
      return view
    },
    exposure: 1.1,
    saturation: 0.95,
    place: (id) => find(id).place,
    has: (id) => sets.has(id),
    update(id, order, time, cut) {
      const set = find(id)
      if (set !== shown) {
        if (shown) shown.object.visible = false
        set.object.visible = true
        shown = set
        const { lighting } = set
        key.position.set(...lighting.key.at)
        key.target.position.set(...lighting.key.to)
        key.color.set(lighting.key.tint ?? 0xffffff)
        key.intensity = lighting.key.intensity
        key.angle = lighting.key.angle ?? 0.6
        fill.position.set(...lighting.fill.at)
        fill.color.set(lighting.fill.tint ?? 0xffffff)
        fill.intensity = lighting.fill.intensity
        sky.intensity = lighting.sky
        backdrop.set(lighting.backdrop)
        fog.color.set(lighting.backdrop)
        fog.density = (lighting.fog ?? 0) * REALISM.fog
        // 固定した影を、映すセットに合わせて描き直す
        freezeShadows(scene)
      }
      set.update?.(time)
      view = set.views[order % 2]
      view.update(time, cut.seconds)
    },
  }
}
