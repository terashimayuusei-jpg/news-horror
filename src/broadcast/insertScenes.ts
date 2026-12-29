import {
  AmbientLight,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  FogExp2,
  Group,
  HemisphereLight,
  type Material,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  PointLight,
  Scene,
  SphereGeometry,
  type SpotLight,
  type Texture,
  TorusGeometry,
} from 'three/webgpu'
import { addCable, addMesh, createSpot, type Cut, FieldCamera, freezeShadows, glow, markDynamic, mergeStatic, type SurfaceLibrary, type Vec3, worldBox } from './kit.ts'
import { createPlatform, createRiverWater } from './models/infrastructure.ts'
import { createBareTree } from './models/park.ts'
import { addRod, createTrafficCone } from './models/street.ts'
import type { InsertId } from './newsFeed.ts'
import { createPicture, createRandom } from './textures.ts'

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
  /** order は枠の中で何回目の差し込みか */
  update(id: InsertId, order: number, time: number, cut: Cut): void
}

const plain = (color: number, roughness = 0.6, metalness = 0): MeshStandardNodeMaterial =>
  new MeshStandardNodeMaterial({ color, roughness, metalness })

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
  const wood = library.material('wood', 0xe0bd8c)
  const mochi = plain(0xf4f1e8, 0.55)
  const citrus = plain(0xf08a1c, 0.5)
  const leaf = plain(0x2c6a2c, 0.6)
  for (const [x, z, s] of [[-0.62, -0.1, 1], [-0.2, -0.28, 1.25], [0.2, -0.1, 0.9]] as const) {
    addMesh(object, worldBox(0.3 * s, 0.12 * s, 0.3 * s, 0.4), wood, [x, 0.06 * s, z])
    addMesh(object, worldBox(0.36 * s, 0.02, 0.36 * s, 0.4), wood, [x, 0.13 * s, z])
    addMesh(object, new SphereGeometry(0.135 * s, 40, 24), mochi, [x, 0.195 * s, z]).scale.y = 0.45
    addMesh(object, new SphereGeometry(0.1 * s, 40, 24), mochi, [x, 0.285 * s, z]).scale.y = 0.45
    addMesh(object, new SphereGeometry(0.047 * s, 28, 18), citrus, [x, 0.36 * s, z]).scale.y = 0.85
    addMesh(object, new SphereGeometry(0.035 * s, 16, 8), leaf, [x + 0.025 * s, 0.405 * s, z], [0, 0, 0.5]).scale.set(1, 0.12, 0.5)
  }
  // 数の子の皿
  const random = createRandom(12)
  addMesh(object, worldBox(0.52, 0.035, 0.32), plain(0xf5f5f2, 0.3), [0.7, 0.02, 0.05])
  const roe = plain(0xe3a92a, 0.32)
  for (let i = 0; i < 15; i++) {
    addMesh(object, new CapsuleGeometry(0.021, 0.085, 6, 14), roe, [0.51 + (i % 5) * 0.092, 0.06 + random() * 0.014, -0.05 + Math.floor(i / 5) * 0.095], [Math.PI / 2, 0.25 + random() * 0.3, 0]).scale.z = 0.6
  }
  // 壁のしめ飾り
  const straw = library.material('soil', 0xf0d488)
  const paper = plain(0xffffff, 0.8)
  for (const x of [-0.75, -0.15, 0.45]) {
    addMesh(object, new TorusGeometry(0.14, 0.033, 14, 48), straw, [x, 0.66, -1.2])
    for (const s of [-1, 1]) {
      addMesh(object, worldBox(0.05, 0.1, 0.006), paper, [x + s * 0.05, 0.48, -1.17], [0, 0, s * 0.3])
      addMesh(object, worldBox(0.05, 0.1, 0.006), paper, [x + s * 0.07, 0.4, -1.17], [0, 0, -s * 0.3])
    }
    addMesh(object, new SphereGeometry(0.04, 20, 14), citrus, [x, 0.54, -1.14])
  }
  addCard(object, [-0.42, 0.07, 0.24], [0.26, 0.13], ['鏡餅', '780円'])
  addCard(object, [0.5, 0.05, 0.3], [0.18, 0.09], ['数の子', '1,980円'])
  return { place: '商店街の店先', object, views: tableViews(1, [0.62, 0.07, 0.02], 0.16), lighting: tableLight(15, 0xffe2b8) }
}

/** 福袋と、奥に掛かった冬物のコート。 */
function createSale(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xc9a884), 0xd6d2ca)
  const bag = printed(createPicture(384, 512, 3, (ctx, w, h) => {
    ctx.fillStyle = '#c5161d'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#e9c25a'
    ctx.lineWidth = 10
    ctx.strokeRect(20, 20, w - 40, h - 40)
    ctx.fillStyle = '#fff4d8'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 170px ${JP_FONT}`
    ctx.fillText('福', w / 2, h * 0.32)
    ctx.fillText('袋', w / 2, h * 0.68)
  }))
  const red = plain(0xa81218, 0.6)
  const cord = plain(0xf0e2c0, 0.8)
  for (const [x, z, turn] of [[-0.7, 0, 0.12], [-0.25, 0.08, -0.08], [0.2, -0.02, 0.05], [0.65, 0.1, -0.15], [-0.48, -0.42, 0], [0, -0.45, 0.1], [0.46, -0.42, -0.06]] as const) {
    const sack = new Group()
    addMesh(sack, worldBox(0.34, 0.44, 0.15), red, [0, 0.22, 0])
    addMesh(sack, new PlaneGeometry(0.335, 0.435), bag, [0, 0.22, 0.077])
    addMesh(sack, new TorusGeometry(0.07, 0.007, 8, 24, Math.PI), cord, [0, 0.44, 0.06])
    sack.position.set(x, 0, z)
    sack.rotation.y = turn
    object.add(sack)
  }
  addMesh(object, new CylinderGeometry(0.018, 0.018, 4, 14), library.material('paintedMetal', 0xb0b4b8, 0.8), [0, 1.42, -0.9], [0, 0, Math.PI / 2])
  for (const [i, coat] of [0x2c3547, 0x7a5a3a, 0x3a3a3e, 0x6b2030, 0x8a8478, 0x2c3547].entries()) {
    addMesh(object, new CylinderGeometry(0.13, 0.24, 0.95, 28), library.material('cloth', coat), [-1.1 + i * 0.4, 0.88, -0.9]).scale.z = 0.4
  }
  addCard(object, [-0.05, 0.08, 0.42], [0.42, 0.13], ['数量限定'], '#ffe14a')
  return { place: '年末セールの売り場', object, views: tableViews(1.05, [0.2, 0.24, 0.05]), lighting: tableLight(17, 0xffffff) }
}

/** 建物の外観を、広場から引きで見る。 */
function createBuilding(library: SurfaceLibrary, name: string, place: string, seed: number, wall: number, floors: number): InsertSet {
  const object = new Group()
  const random = createRandom(seed)
  const [width, storey] = [24, 3.3]
  const height = floors * storey + 1.4
  const concrete = library.material('weathered', wall)
  const metal = library.material('paintedMetal', 0x5c6468, 0.6)
  addMesh(object, worldBox(160, 0.2, 90, 2.4), library.material('paving', 0x8d8b86), [0, -0.1, 0])
  addMesh(object, worldBox(width, height, 10, 3), concrete, [0, height / 2, -5])
  addMesh(object, worldBox(width + 0.8, 0.5, 10.8, 3), concrete, [0, height, -5])
  const lit = glow(0xfff0cf, 0.4)
  const dark = plain(0x0d141d, 0.55)
  for (let floor = 0; floor < floors; floor++) {
    for (let i = 0; i < 10; i++) {
      const [x, y] = [-width / 2 + 1.6 + i * 2.31, 2 + floor * storey]
      if (floor === 0 && i > 2 && i < 7) continue
      addMesh(object, new PlaneGeometry(1.85, 1.6), random() < 0.3 ? lit : dark, [x, y, 0.02])
      addMesh(object, worldBox(0.06, 1.7, 0.08), metal, [x, y, 0.04])
      addMesh(object, worldBox(2, 0.1, 0.2), concrete, [x, y - 0.85, 0.06])
    }
    addMesh(object, worldBox(width, 0.25, 0.3, 3), concrete, [0, 3.35 + floor * storey, 0.1])
  }
  // 玄関と庇
  addMesh(object, new PlaneGeometry(7.4, 2.6), glow(0xffdca8, 0.42), [0, 1.35, 0.03])
  for (let i = -3; i <= 3; i++) addMesh(object, worldBox(0.09, 2.7, 0.12), metal, [i * 1.23, 1.35, 0.08])
  addMesh(object, worldBox(9, 0.35, 3.2, 3), concrete, [0, 3, 1.6])
  for (const x of [-4.1, 4.1]) addMesh(object, worldBox(0.4, 3, 0.4, 2), concrete, [x, 1.5, 2.8])
  const board = lettering(1024, 200, '#20262c', '#f4f2ea', [name])
  addMesh(object, new PlaneGeometry(6.6, 1.29), glow(0xffffff, 0.6, board), [0, 3.95, 3.22])
  addMesh(object, worldBox(6.8, 1.5, 0.2), metal, [0, 3.95, 3.1])
  for (const x of [-9.5, -8.3, -7.1]) addMesh(object, new CylinderGeometry(0.05, 0.07, 9, 14), metal, [x, 4.5, 5])
  const shrub = library.material('soil', 0x4f7046)
  for (const side of [-1, 1]) {
    addMesh(object, worldBox(6.4, 0.45, 1.5, 2), concrete, [side * 8.4, 0.22, 3.4])
    for (let i = 0; i < 6; i++) addMesh(object, new SphereGeometry(0.62, 18, 12), shrub, [side * 8.4 - 2.5 + i, 0.72, 3.4]).scale.y = 0.75
    const tree = createBareTree(library, seed + side, 8)
    tree.position.set(side * 13.5, 0, 5)
    object.add(tree)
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
  const wood = library.material('wood', 0xb98d60)
  addMesh(object, worldBox(9, 0.1, 6, 1.6), library.material('wood', 0x8a6a4c), [0, -0.05, 0])
  addMesh(object, worldBox(9, 3, 0.05, 1.6), wood, [0, 1.3, -0.36])
  const covers = [0x7a2020, 0x23405f, 0x2f5a3c, 0xb8a888, 0x4a3560, 0xc07828, 0x30363c, 0xdcd6c6].map((tint) => library.material('cloth', tint))
  for (let row = 0; row < 6; row++) {
    const y = 0.12 + row * 0.4
    addMesh(object, worldBox(9, 0.035, 0.34, 1), wood, [0, y, -0.18])
    for (let x = -2.6; x < 2.6;) {
      const [w, h] = [0.022 + random() * 0.034, 0.21 + random() * 0.1]
      if (random() < 0.045) x += 0.12
      addMesh(object, worldBox(w, h, 0.2), covers[Math.floor(random() * covers.length)], [x + w / 2, y + 0.018 + h / 2, -0.15 + random() * 0.02])
      x += w + 0.002
    }
  }
  for (const x of [-2.7, -0.9, 0.9, 2.7]) addMesh(object, worldBox(0.045, 2.5, 0.36, 1), wood, [x, 1.25, -0.17])
  addMesh(object, new PlaneGeometry(0.5, 0.15), printed(lettering(512, 154, '#f2efe4', '#23402e', ['文学 小説'])), [0, 2.42, 0.02])
  return {
    place: '市立図書館',
    object,
    views: [new FieldCamera(34, [1.5, 1.6, 2.7], [-0.2, 1.3, -0.2], 0.4), new FieldCamera(24, [-1.2, 1.35, 1.5], [0.05, 1.15, -0.1], 0.25, 0.12)],
    lighting: { key: { at: [-1.6, 3.4, 2.6], to: [0, 1.2, 0], intensity: 26, tint: 0xfff0d8, angle: 0.75 }, fill: { at: [2, 1.8, 1.8], intensity: 3 }, sky: 1.2, backdrop: 0x14110d },
  }
}

/** 石油ストーブと灯油の容器。 */
function createHeater(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(8, 0.1, 6, 1.4), library.material('wood', 0xa88258), [0, -0.05, 0])
  addMesh(object, worldBox(9, 4, 0.1, 2.4), library.material('interior', 0xb8b2a4), [0, 1.9, -1.5])
  const enamel = plain(0xe6e2d4, 0.35)
  const steel = library.material('paintedMetal', 0xa9adb0, 0.8)
  const dark = library.material('paintedMetal', 0x2a2c2e, 0.5)
  addMesh(object, new CylinderGeometry(0.27, 0.29, 0.2, 48), enamel, [0, 0.13, 0])
  addMesh(object, new CylinderGeometry(0.16, 0.16, 0.05, 40), dark, [0, 0.255, 0])
  addMesh(object, new CylinderGeometry(0.115, 0.115, 0.24, 40), glow(0xff5a1c, 1.8), [0, 0.4, 0]).castShadow = false
  addMesh(object, new CylinderGeometry(0.2, 0.2, 0.025, 48), enamel, [0, 0.6, 0])
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2
    addMesh(object, new CylinderGeometry(0.005, 0.005, 0.36, 8), steel, [Math.sin(a) * 0.21, 0.41, Math.cos(a) * 0.21])
  }
  for (const y of [0.32, 0.44, 0.55]) addMesh(object, new TorusGeometry(0.21, 0.006, 8, 56), steel, [0, y, 0], [Math.PI / 2, 0, 0])
  addMesh(object, new CylinderGeometry(0.03, 0.03, 0.05, 20), dark, [0, 0.13, 0.3], [Math.PI / 2, 0, 0])
  const red = library.material('paintedMetal', 0xc4221c)
  addMesh(object, worldBox(0.34, 0.36, 0.19), red, [0.72, 0.18, -0.4])
  addMesh(object, worldBox(0.2, 0.035, 0.05), red, [0.72, 0.43, -0.4])
  for (const x of [0.64, 0.8]) addMesh(object, worldBox(0.035, 0.07, 0.05), red, [x, 0.39, -0.4])
  addMesh(object, new CylinderGeometry(0.03, 0.03, 0.05, 20), plain(0xf4f4f0), [0.59, 0.385, -0.4])
  addMesh(object, new PlaneGeometry(0.22, 0.11), printed(lettering(512, 256, '#f6f2e6', '#b01414', ['灯油', '火気厳禁'])), [0.72, 0.2, -0.303])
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
  addMesh(object, worldBox(1.1, 2.4, 0.06, 1.6), library.material('paintedMetal', 0x4c6664, 0.2), [0, 1, 0])
  addMesh(object, worldBox(5, 4, 0.1, 2), library.material('plaster', 0xb3aa98), [-3.1, 1, -0.02])
  addMesh(object, worldBox(5, 4, 0.1, 2), library.material('plaster', 0xb3aa98), [3.1, 1, -0.02])
  const steel = library.material('paintedMetal', 0xc6cacc, 0.9)
  const dark = plain(0x0b0b0c, 0.5)
  for (const y of [1.28, 0.84]) {
    addMesh(object, new CylinderGeometry(0.034, 0.038, 0.025, 40), steel, [0.36, y, 0.042], [Math.PI / 2, 0, 0])
    addMesh(object, worldBox(0.006, 0.026, 0.004), dark, [0.36, y, 0.056])
  }
  addMesh(object, worldBox(0.07, 0.3, 0.012), steel, [0.36, 1.06, 0.036])
  addMesh(object, new CylinderGeometry(0.014, 0.014, 0.06, 20), steel, [0.36, 1.08, 0.065], [Math.PI / 2, 0, 0])
  addMesh(object, new CapsuleGeometry(0.013, 0.13, 8, 20), steel, [0.295, 1.08, 0.095], [0, 0, Math.PI / 2])
  const brass = library.material('paintedMetal', 0xd8b45c, 0.9)
  addMesh(object, worldBox(0.004, 0.02, 0.06), brass, [0.36, 1.28, 0.085])
  addMesh(object, new CylinderGeometry(0.026, 0.026, 0.005, 32), brass, [0.36, 1.28, 0.135], [0, 0, Math.PI / 2])
  addMesh(object, new TorusGeometry(0.024, 0.0022, 8, 32), steel, [0.36, 1.243, 0.148], [0, Math.PI / 2, 0])
  addMesh(object, worldBox(0.03, 0.06, 0.008), library.material('cloth', 0x8c2a2a), [0.36, 1.19, 0.148], [0, 0.4, 0])
  addMesh(object, new CylinderGeometry(0.014, 0.014, 0.01, 24), steel, [0, 1.5, 0.036], [Math.PI / 2, 0, 0])
  addMesh(object, worldBox(0.32, 0.05, 0.012), steel, [-0.02, 0.82, 0.036])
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
  const chrome = library.material('paintedMetal', 0xc8ccce, 0.9)
  const foam = library.material('canvas', 0x8c9296)
  const tape = plain(0xe8e8e2, 0.4)
  addMesh(object, new CylinderGeometry(0.052, 0.052, 0.72, 32), foam, [0, 0.36, 0.03])
  for (const y of [0.08, 0.24, 0.4, 0.56, 0.68]) addMesh(object, new CylinderGeometry(0.055, 0.055, 0.035, 32), tape, [0, y, 0.03])
  addMesh(object, new CylinderGeometry(0.018, 0.018, 0.16, 24), chrome, [0, 0.78, 0.03])
  addMesh(object, new CylinderGeometry(0.021, 0.021, 0.15, 24), chrome, [0, 0.84, 0.09], [Math.PI / 2, 0, 0])
  addMesh(object, new TorusGeometry(0.045, 0.015, 14, 28, Math.PI / 2), chrome, [0, 0.795, 0.165], [0, -Math.PI / 2, 0])
  addMesh(object, new CylinderGeometry(0.016, 0.018, 0.06, 24), chrome, [0, 0.77, 0.21])
  addMesh(object, new CylinderGeometry(0.01, 0.01, 0.07, 16), chrome, [0, 0.89, 0.12])
  addMesh(object, new CapsuleGeometry(0.011, 0.08, 8, 16), chrome, [0, 0.93, 0.12], [0, 0, Math.PI / 2])
  addMesh(object, new CylinderGeometry(0.17, 0.13, 0.26, 40, 1, true), new MeshStandardNodeMaterial({ color: 0x3f6f9c, roughness: 0.5, side: DoubleSide }), [0.03, 0.13, 0.32])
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

/** 照明の点いた事務所の中。 */
function createOffice(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(14, 0.1, 22, 2), library.material('carpet', 0x5c6470), [0, -0.05, -6])
  addMesh(object, worldBox(14, 0.1, 22, 2.4), library.material('interior', 0xd4d4d0), [0, 2.75, -6])
  addMesh(object, worldBox(14, 3, 0.1, 2.4), library.material('interior', 0xc4c6c4), [0, 1.4, -15])
  for (const x of [-6.5, 6.5]) addMesh(object, worldBox(0.1, 3, 22, 2.4), library.material('interior', 0xc4c6c4), [x, 1.4, -6])
  const panel = glow(0xf0f6ff, 3.4)
  const top = library.material('wood', 0xe0d6c4)
  const leg = library.material('paintedMetal', 0x8d9498, 0.5)
  const shell = library.material('paintedMetal', 0x1c1f22, 0.3)
  const screen = plain(0x0a0f16, 0.15, 0.2)
  const paper = plain(0xf2f1ec, 0.9)
  const random = createRandom(31)
  for (let row = 0; row < 6; row++) {
    const z = 1 - row * 2.6
    for (const x of [-3.2, 0, 3.2]) addMesh(object, worldBox(1.3, 0.04, 0.3), panel, [x, 2.69, z]).castShadow = false
    for (const x of [-3.4, -1.7, 1.7, 3.4]) {
      addMesh(object, worldBox(1.55, 0.04, 0.75, 1.2), top, [x, 0.72, z])
      for (const s of [-1, 1]) addMesh(object, worldBox(0.04, 0.72, 0.6), leg, [x + s * 0.72, 0.36, z])
      addMesh(object, worldBox(0.56, 0.35, 0.03), shell, [x, 1.05, z - 0.15])
      addMesh(object, new PlaneGeometry(0.53, 0.31), screen, [x, 1.05, z - 0.134])
      addMesh(object, worldBox(0.05, 0.16, 0.05), shell, [x, 0.8, z - 0.17])
      addMesh(object, worldBox(0.21, 0.02 + random() * 0.07, 0.3), paper, [x + 0.5, 0.77, z + 0.1], [0, random() * 0.5, 0])
      addMesh(object, worldBox(0.46, 0.5, 0.07), library.material('cloth', 0x2c3440), [x, 0.85, z + 0.72])
      addMesh(object, worldBox(0.46, 0.07, 0.44), library.material('cloth', 0x2c3440), [x, 0.48, z + 0.55])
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
      route(13, '#2fae62')
      ctx.fillStyle = '#0c2a3c'
      ctx.fillRect(0, 0, w, 62)
      ctx.fillStyle = '#f0f6fa'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.font = `800 40px ${JP_FONT}`
      ctx.fillText(name, 20, 33)
      ctx.textAlign = 'right'
      ctx.fillStyle = '#58e08c'
      ctx.fillText('順調', w - 20, 33)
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
    place: '道路管制センター',
    object,
    views: [new FieldCamera(44, [1.8, 1.7, 5.8], [0.1, 2.4, 0], 0.5), new FieldCamera(28, [-1.6, 1.8, 4.2], [-0.6, 1.7, 0], 0.4, 0.12)],
    lighting: { key: { at: [-3, 5, 5], to: [0, 0.8, 1], intensity: 24, tint: 0xdfe8ff, angle: 0.8 }, fill: { at: [0, 1.6, 1.3], intensity: 3, tint: 0xa8d0ff }, sky: 0.8, backdrop: 0x0a0d12 },
  }
}

/** ホームの柱に付いた非常停止ボタン。 */
function createEmergencyButton(library: SurfaceLibrary): InsertSet {
  const object = createPlatform(library, 40)
  const box = library.material('paintedMetal', 0xe8b81c)
  const [x, z] = [-3.1, -1.87]
  addMesh(object, worldBox(0.24, 0.34, 0.1), box, [x, 1.4, z + 0.04])
  addMesh(object, new CylinderGeometry(0.062, 0.062, 0.02, 40), library.material('paintedMetal', 0xe4e6e4), [x, 1.36, z + 0.1], [Math.PI / 2, 0, 0])
  addMesh(object, new CylinderGeometry(0.044, 0.048, 0.035, 40), plain(0xd01414, 0.3), [x, 1.36, z + 0.115], [Math.PI / 2, 0, 0])
  addMesh(object, new PlaneGeometry(0.22, 0.07), printed(lettering(512, 163, '#fff', '#c01414', ['非常停止'])), [x, 1.51, z + 0.092])
  addMesh(object, new PlaneGeometry(0.36, 0.5), printed(lettering(512, 711, '#d01818', '#ffffff', ['列車', '非常停止', 'ボタン'])), [x, 1.95, z + 0.01])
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
function createDucks(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const water = createRiverWater(60, 90, -70)
  water.setFlow(0, 0)
  object.add(water.object)
  const back = library.material('fur', 0x8f8a80)
  const breast = library.material('fur', 0x4c3426)
  const head = plain(0x14523a, 0.35, 0.2)
  const white = plain(0xf0eee6)
  const bill = plain(0xd8a828, 0.5)
  const eye = plain(0x080808, 0.2)
  const flock = ([[-0.2, 0.2, 0.4], [0.75, -0.7, 0.9], [-1.3, -1, 0.2], [0.2, -2.1, -0.4], [1.9, -2.4, 0.6], [-1.9, -3.3, 1], [-0.6, -4.4, 0.3], [2.6, -4.6, -0.2]] as const).map(([x, z, turn], i) => {
    const duck = new Group()
    addMesh(duck, new SphereGeometry(0.16, 32, 20), back, [0, 0.06, 0]).scale.set(0.85, 0.72, 1.55)
    addMesh(duck, new SphereGeometry(0.12, 28, 18), breast, [0, 0.07, 0.15])
    addMesh(duck, new SphereGeometry(0.06, 20, 12), back, [0, 0.13, -0.25], [0.5, 0, 0]).scale.set(0.7, 0.35, 1.5)
    addMesh(duck, new CylinderGeometry(0.04, 0.055, 0.13, 24), head, [0, 0.2, 0.2], [0.15, 0, 0])
    addMesh(duck, new CylinderGeometry(0.054, 0.056, 0.016, 24), white, [0, 0.15, 0.194], [0.15, 0, 0])
    addMesh(duck, new SphereGeometry(0.063, 28, 18), head, [0, 0.29, 0.225]).scale.z = 1.2
    addMesh(duck, new CapsuleGeometry(0.022, 0.05, 6, 16), bill, [0, 0.273, 0.32], [Math.PI / 2, 0, 0]).scale.set(1.1, 1, 0.45)
    for (const s of [-1, 1]) addMesh(duck, new SphereGeometry(0.009, 12, 8), eye, [s * 0.056, 0.302, 0.256])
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
        duck.position.set(x + Math.sin(time * 0.16 + phase) * 0.14, 0.1 + Math.sin(time * 1.5 + phase) * 0.014, z + Math.cos(time * 0.13 + phase) * 0.1)
        duck.rotation.set(Math.sin(time * 1.2 + phase) * 0.03, turn + Math.sin(time * 0.3 + phase) * 0.18, 0)
      }
    },
  }
}

/** 備蓄の水・缶詰と消火器。 */
function createSupplies(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('paintedMetal', 0xc9c6bb), 0xc8ccc8)
  const bottle = plain(0xa8cfe4, 0.12)
  const cap = plain(0xf4f4f4)
  const label = plain(0x2c6cb4, 0.5)
  for (let i = 0; i < 6; i++) {
    const [x, z] = [-0.85 + (i % 3) * 0.15, -0.25 + Math.floor(i / 3) * 0.17]
    addMesh(object, new CylinderGeometry(0.06, 0.06, 0.3, 28), bottle, [x, 0.15, z])
    addMesh(object, new CylinderGeometry(0.018, 0.058, 0.06, 28), bottle, [x, 0.33, z])
    addMesh(object, new CylinderGeometry(0.02, 0.02, 0.026, 20), cap, [x, 0.37, z])
    addMesh(object, new CylinderGeometry(0.0615, 0.0615, 0.09, 28), label, [x, 0.19, z])
  }
  const tin = library.material('paintedMetal', 0xc8ccce, 0.9)
  const wraps = [0xc23a24, 0x3a7a44, 0xd8a02c].map((tint) => plain(tint, 0.5))
  for (const [x, y, z, k] of [[-0.25, 0, 0, 0], [-0.05, 0, 0.02, 1], [0.15, 0, -0.02, 2], [-0.15, 0.13, 0, 2], [0.05, 0.13, 0, 0], [-0.05, 0.26, 0, 1]] as const) {
    addMesh(object, new CylinderGeometry(0.085, 0.085, 0.125, 36), tin, [x, y + 0.063, z])
    addMesh(object, new CylinderGeometry(0.0865, 0.0865, 0.095, 36), wraps[k], [x, y + 0.063, z])
  }
  const red = library.material('paintedMetal', 0xc4161a)
  const black = plain(0x121314, 0.6)
  addMesh(object, new CylinderGeometry(0.1, 0.1, 0.44, 40), red, [0.62, 0.22, -0.05])
  addMesh(object, new SphereGeometry(0.1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), red, [0.62, 0.44, -0.05])
  addMesh(object, new CylinderGeometry(0.028, 0.028, 0.07, 20), black, [0.62, 0.56, -0.05])
  addMesh(object, worldBox(0.16, 0.018, 0.025), black, [0.67, 0.62, -0.05], [0, 0, 0.25])
  addMesh(object, worldBox(0.14, 0.018, 0.025), black, [0.67, 0.575, -0.05])
  addMesh(object, new TorusGeometry(0.13, 0.013, 10, 32, Math.PI), black, [0.62, 0.42, 0.02], [0, 0.3, Math.PI / 2])
  addMesh(object, new PlaneGeometry(0.12, 0.13), printed(lettering(256, 277, '#fdfdf6', '#b01414', ['消火器'])), [0.62, 0.26, 0.052])
  addCard(object, [-0.7, 0.06, 0.32], [0.34, 0.12], ['水・食料 3日分'], '#ffffff', '#163a7a')
  return { place: '防災用品', object, views: tableViews(1.08, [0, 0.2, 0], -0.06), lighting: tableLight(15, 0xffffff) }
}

/** 飼育場の餌と、動物の名札。 */
function createFeed(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xb08a60), 0x8c9a88)
  const random = createRandom(14)
  addMesh(object, new CylinderGeometry(0.34, 0.27, 0.12, 48), library.material('paintedMetal', 0xaeb6ba, 0.7), [-0.3, 0.06, 0.05])
  const orange = plain(0xe87820, 0.6)
  const green = plain(0x5c9a34, 0.7)
  for (let i = 0; i < 11; i++) {
    const a = random() * Math.PI * 2
    addMesh(object, new CylinderGeometry(0.03, 0.009, 0.24, 20), orange, [-0.3 + Math.cos(a) * 0.13, 0.15 + random() * 0.05, 0.05 + Math.sin(a) * 0.13], [Math.PI / 2 + random() * 0.3, 0, random() * 6])
  }
  for (let i = 0; i < 22; i++) {
    const a = random() * Math.PI * 2
    addMesh(object, new SphereGeometry(0.075, 14, 8), green, [-0.3 + Math.cos(a) * 0.23, 0.15 + random() * 0.07, 0.05 + Math.sin(a) * 0.21], [random(), random() * 6, random()]).scale.set(1.2, 0.1, 0.55)
  }
  addMesh(object, worldBox(0.72, 0.46, 0.04), library.material('wood', 0x7a5638), [0.52, 0.27, -0.25], [-0.12, -0.15, 0])
  addMesh(object, new PlaneGeometry(0.66, 0.4), printed(lettering(768, 465, '#f6f0dc', '#3c2a18', ['カピバラ', 'ネズミの仲間', '南アメリカ'])), [0.517, 0.273, -0.227], [-0.12, -0.15, 0])
  return { place: '市立動物園の飼育場', object, views: tableViews(0.95, [-0.25, 0.16, 0.05], 0.2), lighting: tableLight(14) }
}

/** 線路脇の信号機。 */
function createSignal(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(60, 0.2, 90, 2), library.material('soil', 0x8a867e), [0, -0.1, -25])
  const rail = library.material('paintedMetal', 0xa8a09a, 0.85)
  const sleeper = library.material('concrete', 0x8c8a84)
  for (const x of [1.0, 2.07]) addMesh(object, worldBox(0.07, 0.15, 80), rail, [x, 0.14, -25])
  for (let z = 6; z > -50; z -= 0.65) addMesh(object, worldBox(1.9, 0.12, 0.22), sleeper, [1.53, 0.02, z])
  const steel = library.material('paintedMetal', 0x8a9094, 0.6)
  const black = library.material('paintedMetal', 0x17191b, 0.2)
  addMesh(object, new CylinderGeometry(0.07, 0.08, 4.6, 24), steel, [-0.5, 2.3, 0])
  addMesh(object, worldBox(0.46, 1.25, 0.18), black, [-0.5, 3.9, 0.1])
  for (const [y, tint, level] of [[4.28, 0x25e08a, 3.5], [3.9, 0x4a3608, 0], [3.52, 0x480c0c, 0]] as const) {
    addMesh(object, new CylinderGeometry(0.105, 0.105, 0.02, 36), level ? glow(tint, level) : plain(tint, 0.8), [-0.5, y, 0.2], [Math.PI / 2, 0, 0]).castShadow = false
    addMesh(object, new CylinderGeometry(0.13, 0.13, 0.22, 36, 1, true, Math.PI / 2, Math.PI), new MeshStandardNodeMaterial({ color: 0x101113, roughness: 0.7, side: DoubleSide }), [-0.5, y, 0.29], [Math.PI / 2, 0, 0])
  }
  for (let y = 0.5; y < 3.2; y += 0.35) addRod(object, [-0.72, y, -0.05], [-0.3, y, -0.05], 0.012, steel)
  addMesh(object, worldBox(0.7, 1.1, 0.45), library.material('paintedMetal', 0xb4b8b4, 0.2), [-1.5, 0.55, -0.4])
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
  const glass = plain(0xf4f2ea, 0.18)
  const lit = glow(0xffe4b0, 4)
  const base = library.material('paintedMetal', 0xb8bcbe, 0.9)
  const addBulb = (x: number, z: number, material: Material): void => {
    addMesh(object, new CylinderGeometry(0.04, 0.036, 0.09, 28), base, [x, 0.065, z])
    for (const y of [0.04, 0.062, 0.084]) addMesh(object, new TorusGeometry(0.041, 0.004, 8, 32), base, [x, y, z], [Math.PI / 2, 0, 0])
    addMesh(object, new CylinderGeometry(0.075, 0.041, 0.07, 32, 1, true), material, [x, 0.142, z])
    addMesh(object, new SphereGeometry(0.09, 36, 24), material, [x, 0.225, z])
  }
  for (const [x, z] of [[-0.55, -0.1], [-0.28, 0.12], [0.24, 0.14], [0.02, -0.35]] as const) addBulb(x, z, glass)
  addMesh(object, new CylinderGeometry(0.09, 0.1, 0.03, 32), plain(0x18191a), [0, 0.012, 0])
  addBulb(0, 0, lit)
  const carton = library.material('cardboard', 0xb98f5e)
  addMesh(object, worldBox(0.5, 0.34, 0.36, 0.8), carton, [0.72, 0.17, -0.35], [0, -0.2, 0])
  addMesh(object, new PlaneGeometry(0.34, 0.14), printed(lettering(512, 210, '#f4f0e0', '#2c2c28', ['街路灯用 電球'])), [0.683, 0.19, -0.168], [0, -0.2, 0])
  return {
    place: '交換用の電球',
    object,
    views: tableViews(0.8, [-0.05, 0.16, 0]),
    lighting: { ...tableLight(7), fill: { at: [0, 0.35, 0.35], intensity: 0.7, tint: 0xffdca0 } },
  }
}

/** 居酒屋の卓。 */
function createPub(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x8c5a34), 0x7a5034)
  const beer = plain(0xe09a1c, 0.1)
  const foam = plain(0xfdf8ea, 0.9)
  const glass = plain(0xd4dce0, 0.1, 0.2)
  for (const [x, z, level] of [[-0.5, 0, 0.17], [-0.16, -0.22, 0.13], [0.2, 0.02, 0.17], [0.62, -0.25, 0.09]] as const) {
    addMesh(object, new CylinderGeometry(0.078, 0.074, 0.02, 36), glass, [x, 0.01, z])
    addMesh(object, new CylinderGeometry(0.075, 0.071, level, 36), beer, [x, 0.02 + level / 2, z])
    addMesh(object, new CylinderGeometry(0.076, 0.075, 0.035, 36), foam, [x, 0.036 + level, z])
    addMesh(object, new TorusGeometry(0.078, 0.004, 8, 40), glass, [x, 0.235, z], [Math.PI / 2, 0, 0])
    addMesh(object, new TorusGeometry(0.052, 0.012, 12, 28, Math.PI), glass, [x + 0.074, 0.12, z], [0, 0, -Math.PI / 2])
  }
  // 飲み干した分だけ、透けたガラスが残る
  const clear = new MeshStandardNodeMaterial({ color: 0xdfe8ec, roughness: 0.08, transparent: true, opacity: 0.07, depthWrite: false, side: DoubleSide })
  for (const [x, z] of [[-0.5, 0], [-0.16, -0.22], [0.2, 0.02], [0.62, -0.25]] as const) addMesh(object, new CylinderGeometry(0.08, 0.076, 0.235, 36, 1, true), clear, [x, 0.1175, z]).castShadow = false
  const random = createRandom(18)
  const pod = plain(0x6c9c38, 0.6)
  addMesh(object, new CylinderGeometry(0.17, 0.12, 0.045, 40), plain(0x2c3c5c, 0.25), [0.02, 0.022, 0.32])
  for (let i = 0; i < 26; i++) {
    const [a, r] = [random() * Math.PI * 2, Math.sqrt(random()) * 0.12]
    addMesh(object, new CapsuleGeometry(0.013, 0.05, 6, 12), pod, [0.02 + Math.cos(a) * r, 0.055 + (0.12 - r) * 0.35 * random(), 0.32 + Math.sin(a) * r], [Math.PI / 2, 0, random() * 6])
  }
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
  const wood = library.material('wood', 0xd8a866)
  const dark = library.material('wood', 0x7a4c2c)
  addMesh(object, new CylinderGeometry(0.25, 0.25, 0.24, 8), wood, [-0.2, 0.42, -0.1], [Math.PI / 2, Math.PI / 8, 0])
  for (const z of [-0.24, 0.04]) {
    addMesh(object, new CylinderGeometry(0.262, 0.262, 0.02, 8), dark, [-0.2, 0.42, z], [Math.PI / 2, Math.PI / 8, 0])
    for (const s of [-1, 1]) addMesh(object, worldBox(0.04, 0.46, 0.03, 0.4), dark, [-0.2 + s * 0.1, 0.21, z + (z < -0.1 ? -0.04 : 0.04)], [0, 0, s * 0.42])
  }
  addMesh(object, worldBox(0.62, 0.03, 0.46, 0.5), dark, [-0.2, 0.015, -0.1])
  const steel = library.material('paintedMetal', 0xb8bcbe, 0.8)
  addMesh(object, new CylinderGeometry(0.014, 0.014, 0.12, 16), steel, [-0.2, 0.42, 0.12], [Math.PI / 2, 0, 0])
  addMesh(object, worldBox(0.2, 0.025, 0.02), steel, [-0.12, 0.42, 0.17])
  addMesh(object, new CylinderGeometry(0.018, 0.018, 0.09, 20), plain(0xb01818, 0.4), [-0.03, 0.42, 0.21], [Math.PI / 2, 0, 0])
  addMesh(object, worldBox(0.36, 0.02, 0.24, 0.5), wood, [0.42, 0.01, 0.12])
  for (const s of [-1, 1]) {
    addMesh(object, worldBox(0.36, 0.05, 0.015, 0.5), wood, [0.42, 0.025, 0.12 + s * 0.12])
    addMesh(object, worldBox(0.015, 0.05, 0.24, 0.5), wood, [0.42 + s * 0.18, 0.025, 0.12])
  }
  const balls = [0xf4f4f0, 0xf4f4f0, 0xd02020, 0xf4f4f0, 0x2458b0, 0xf4f4f0, 0x2c8a3c].map((tint) => plain(tint, 0.25))
  balls.forEach((ball, i) => addMesh(object, new SphereGeometry(0.024, 24, 16), ball, [0.31 + (i % 4) * 0.07, 0.044, 0.07 + Math.floor(i / 4) * 0.08 + (i % 2) * 0.02]))
  addMesh(object, new PlaneGeometry(0.62, 0.34), printed(lettering(768, 421, '#fff6d8', '#c01818', ['歳末', '大福引き'])), [0.5, 0.62, -1.23])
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
  const lit = glow(0xffe4b4, 0.45)
  for (const x of [3, 5.2, 7.4, 9.6, 11.8]) addMesh(object, new PlaneGeometry(1.5, 1.3), x > 8 ? plain(0x0d141d, 0.55) : lit, [x, 2.1, 0.02])
  const metal = library.material('paintedMetal', 0x4c5458, 0.6)
  addMesh(object, new PlaneGeometry(1.5, 2.2), glow(0xffdca8, 0.42), [-3, 1.1, 1.24])
  for (const x of [-3.78, -3, -2.22]) addMesh(object, worldBox(0.07, 2.3, 0.1), metal, [x, 1.15, 1.26])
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
  const black = plain(0x1a1c1e, 0.4)
  for (const [x, z, turn] of [[-0.42, 0.16, 1.2], [-0.4, -0.12, 1.45]] as const) {
    const torch = new Group()
    addMesh(torch, new CylinderGeometry(0.024, 0.024, 0.2, 28), black, [0, 0.045, -0.1], [Math.PI / 2, 0, 0])
    addMesh(torch, new CylinderGeometry(0.045, 0.026, 0.07, 32), black, [0, 0.045, 0.03], [Math.PI / 2, 0, 0])
    addMesh(torch, new CylinderGeometry(0.039, 0.039, 0.004, 32), glow(0xfff2cc, 0.7), [0, 0.045, 0.066], [Math.PI / 2, 0, 0])
    addMesh(torch, worldBox(0.014, 0.008, 0.03), plain(0xc42020, 0.4), [0, 0.07, -0.05])
    torch.position.set(x, 0, z)
    torch.rotation.y = turn
    object.add(torch)
  }
  const band = plain(0xe0701c, 0.6)
  addMesh(object, new CylinderGeometry(0.095, 0.095, 0.15, 48, 1, true), new MeshStandardNodeMaterial({ color: 0xe0701c, roughness: 0.6, side: DoubleSide }), [0.06, 0.075, -0.05])
  addMesh(object, worldBox(0.17, 0.12, 0.004), band, [0.06, 0.075, 0.046])
  addMesh(object, new PlaneGeometry(0.165, 0.11), printed(lettering(384, 256, '#e0701c', '#ffffff', ['防犯'])), [0.06, 0.075, 0.05])
  const paper = plain(0xf6f4ec, 0.9)
  const flyer = printed(lettering(512, 700, '#fdf6d0', '#20407c', ['町内会', '門灯の', '点灯に', 'ご協力を']))
  for (let i = 0; i < 6; i++) addMesh(object, worldBox(0.3, 0.004, 0.41), paper, [0.4, 0.003 + i * 0.005, 0.06], [0, 0.1 + (i % 3) * 0.03, 0])
  addMesh(object, new PlaneGeometry(0.29, 0.4), flyer, [0.4, 0.034, 0.06], [-Math.PI / 2, 0, 0.12])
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
  const navy = library.material('cloth', 0x4c6494)
  const red = library.material('cloth', 0xc44840)
  const cream = library.material('cloth', 0xf0e4cc)
  addMesh(object, new SphereGeometry(0.17, 40, 24, 0, Math.PI * 2, 0, Math.PI / 2), navy, [-0.5, 0.06, -0.12]).scale.y = 1.1
  addMesh(object, new TorusGeometry(0.155, 0.036, 16, 48), cream, [-0.5, 0.04, -0.12], [Math.PI / 2, 0, 0])
  addMesh(object, new SphereGeometry(0.055, 24, 16), cream, [-0.5, 0.28, -0.12])
  for (let i = 0; i < 4; i++) {
    const layer = addMesh(object, new CapsuleGeometry(0.03, 0.46, 10, 24), i % 2 ? cream : red, [0.02, 0.028 + i * 0.05, -0.14], [0, 0, Math.PI / 2])
    layer.scale.z = 3.6
  }
  for (let i = 0; i < 9; i++) addMesh(object, new CylinderGeometry(0.006, 0.004, 0.09, 8), red, [-0.18 + i * 0.05, 0.012, 0.02], [Math.PI / 2, 0, 0])
  for (const [x, z, s] of [[-0.12, 0.26, 1], [0.16, 0.29, -1]] as const) {
    const mitten = new Group()
    addMesh(mitten, new SphereGeometry(0.075, 32, 20), navy, [0, 0.03, 0]).scale.set(0.85, 0.4, 1.35)
    addMesh(mitten, new SphereGeometry(0.03, 24, 16), navy, [s * 0.07, 0.026, 0.015], [0, s * 0.5, 0]).scale.set(0.8, 0.7, 1.5)
    addMesh(mitten, new CylinderGeometry(0.05, 0.052, 0.06, 28), cream, [0, 0.03, 0.11], [Math.PI / 2, 0, 0]).scale.z = 0.55
    mitten.position.set(x, 0, z)
    mitten.rotation.y = s * -0.25
    object.add(mitten)
  }
  const steel = library.material('paintedMetal', 0x9cb0a8, 0.6)
  addMesh(object, new CylinderGeometry(0.055, 0.055, 0.27, 40), steel, [0.55, 0.135, -0.1])
  addMesh(object, new CylinderGeometry(0.043, 0.055, 0.025, 40), steel, [0.55, 0.282, -0.1])
  addMesh(object, new CylinderGeometry(0.045, 0.045, 0.075, 40), plain(0x20262a, 0.5), [0.55, 0.33, -0.1])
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
  const yellow = plain(0xd8b020, 0.7)
  for (let x = -6; x <= 6; x += 0.31) {
    addMesh(object, worldBox(0.3, 0.02, 0.3), yellow, [x, 0.01, 0.2])
    for (let i = 0; i < 9; i++) addMesh(object, new CylinderGeometry(0.014, 0.018, 0.012, 12), yellow, [x - 0.1 + (i % 3) * 0.1, 0.025, 0.1 + Math.floor(i / 3) * 0.1])
  }
  const case_ = library.material('paintedMetal', 0x1c2024, 0.4)
  addMesh(object, worldBox(2.9, 0.86, 0.2), case_, [0, 2.25, -0.4])
  for (const x of [-1.1, 1.1]) addMesh(object, new CylinderGeometry(0.03, 0.03, 1.2, 16), case_, [x, 3.2, -0.4])
  const board = createPicture(1280, 352, 1, (ctx, w, h) => {
    ctx.fillStyle = '#05070a'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#1c5a9c'
    ctx.fillRect(0, 0, w, 100)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.fillStyle = '#ffffff'
    ctx.font = `800 58px ${JP_FONT}`
    ctx.fillText('中央駅　のりば案内', w / 2, 53)
    ctx.fillStyle = '#ffb840'
    ctx.font = `800 82px ${JP_FONT}`
    ctx.fillText('本日の運転は終了しました', w / 2, 232, w * 0.92)
  })
  addMesh(object, new PlaneGeometry(2.76, 0.76), glow(0xffffff, 0.85, board), [0, 2.25, -0.29])
  const seat = plain(0x3a6ca8, 0.5)
  for (const x of [-1.2, -0.65, -0.1, 0.45]) {
    addMesh(object, worldBox(0.46, 0.05, 0.42), seat, [x, 0.43, -1.6])
    addMesh(object, worldBox(0.46, 0.42, 0.05), seat, [x, 0.7, -1.82], [-0.12, 0, 0])
  }
  addMesh(object, worldBox(2.3, 0.05, 0.08), case_, [-0.38, 0.38, -1.6])
  for (const x of [-1.2, 0.45]) addMesh(object, worldBox(0.06, 0.38, 0.3), case_, [x, 0.19, -1.6])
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

/** 炭火に並ぶ焼き鳥。 */
function createYakitori(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0x7c5434), 0x7a5034)
  const iron = library.material('paintedMetal', 0x2c2e30, 0.6)
  for (const s of [-1, 1]) {
    addMesh(object, worldBox(1.3, 0.16, 0.03), iron, [0, 0.08, s * 0.16])
    addMesh(object, worldBox(0.03, 0.16, 0.3), iron, [s * 0.64, 0.08, 0])
  }
  const random = createRandom(29)
  const coal = plain(0x1c1816, 0.95)
  const ember = glow(0xff5a1c, 1.5)
  for (let i = 0; i < 70; i++) addMesh(object, worldBox(0.05 + random() * 0.03, 0.035, 0.04), random() < 0.45 ? ember : coal, [-0.58 + random() * 1.16, 0.07 + random() * 0.02, -0.11 + random() * 0.22], [random(), random() * 3, random()])
  const bamboo = plain(0xd8b87c, 0.7)
  const meats = [0x9c6438, 0x7c4824, 0xb07c48].map((tint) => plain(tint, 0.6))
  const leek = plain(0xc8d490, 0.5)
  for (let i = 0; i < 11; i++) {
    const x = -0.55 + i * 0.11
    addMesh(object, new CylinderGeometry(0.004, 0.004, 0.52, 8), bamboo, [x, 0.18, 0.07], [Math.PI / 2, 0, 0])
    for (let k = 0; k < 5; k++) {
      const green = i % 3 === 0 && k % 2 === 1
      addMesh(object, worldBox(0.052, 0.052, 0.052), green ? leek : meats[(i + k) % 3], [x + (random() - 0.5) * 0.008, 0.183, -0.13 + k * 0.053], [(random() - 0.5) * 0.5, (random() - 0.5) * 0.7, (random() - 0.5) * 0.7]).scale.set(green ? 0.8 : 1.05, 0.7, green ? 0.6 : 0.85)
    }
  }
  addMesh(object, new CylinderGeometry(0.07, 0.055, 0.12, 36), plain(0x5c3420, 0.3), [0.76, 0.06, 0.16])
  addMesh(object, new CylinderGeometry(0.063, 0.063, 0.004, 36), plain(0x3c1c0c, 0.1), [0.76, 0.112, 0.16])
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
  addMesh(object, worldBox(5.4, 0.04, 0.7, 1.4), wood, [0, 0.72, -0.4])
  addMesh(object, worldBox(5.4, 0.5, 0.03, 1.4), panel, [0, 0.99, -0.74])
  const steel = library.material('paintedMetal', 0x4c5458, 0.6)
  const seat = library.material('cloth', 0x3c6478)
  const shade = plain(0x2c6448, 0.35)
  const random = createRandom(46)
  for (let x = -2.7; x <= 2.7; x += 1.08) {
    addMesh(object, worldBox(0.03, 0.5, 0.66, 1.4), panel, [x, 0.99, -0.42])
    addMesh(object, worldBox(0.05, 0.7, 0.6), steel, [x, 0.35, -0.4])
  }
  for (let i = 0; i < 5; i++) {
    const x = -2.16 + i * 1.08
    addMesh(object, new CylinderGeometry(0.07, 0.075, 0.015, 32), steel, [x - 0.3, 0.75, -0.6])
    addMesh(object, new CylinderGeometry(0.009, 0.009, 0.32, 14), steel, [x - 0.3, 0.91, -0.6])
    addMesh(object, new CylinderGeometry(0.045, 0.09, 0.09, 36, 1, true), new MeshStandardNodeMaterial({ color: shade.color, roughness: 0.35, side: DoubleSide }), [x - 0.3, 1.09, -0.57], [-0.2, 0, 0])
    addMesh(object, new SphereGeometry(0.032, 20, 14), glow(0xffe8bc, 3), [x - 0.3, 1.07, -0.565]).castShadow = false
    if (i % 2 === 0) for (let k = 0; k < 3; k++) addMesh(object, worldBox(0.17, 0.028, 0.23), plain([0x7a2020, 0x23405f, 0xc8b888][k], 0.7), [x + 0.15, 0.755 + k * 0.029, -0.5], [0, random() * 0.4, 0])
    addMesh(object, worldBox(0.42, 0.05, 0.4), seat, [x, 0.44, 0.35])
    addMesh(object, worldBox(0.4, 0.3, 0.04), seat, [x, 0.74, 0.56])
    for (const [dx, dz] of [[-0.18, 0.18], [0.18, 0.18], [-0.18, 0.53], [0.18, 0.53]] as const) addMesh(object, new CylinderGeometry(0.012, 0.012, dz > 0.4 ? 0.85 : 0.43, 12), steel, [x + dx, dz > 0.4 ? 0.43 : 0.215, dz])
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
  const body = library.material('paintedMetal', 0x2c6c54, 0.3)
  const steel = library.material('paintedMetal', 0xc4c8ca, 0.7)
  addMesh(object, worldBox(0.78, 1.15, 0.6), body, [0, 0.65, 0])
  addMesh(object, worldBox(0.84, 0.05, 0.68), body, [0, 1.25, 0])
  addMesh(object, worldBox(0.7, 0.1, 0.5), plain(0x202426), [0, 0.05, 0])
  addMesh(object, worldBox(0.56, 0.13, 0.03), steel, [0, 1.03, 0.3])
  addMesh(object, worldBox(0.48, 0.055, 0.01), plain(0x08090a, 0.9), [0, 1.03, 0.318])
  addMesh(object, new PlaneGeometry(0.6, 0.26), printed(lettering(768, 333, '#f4f2e8', '#1c4a38', ['本の返却口', '休館日もどうぞ'])), [0, 0.78, 0.304])
  addMesh(object, new CylinderGeometry(0.018, 0.018, 0.02, 20), steel, [0.28, 0.45, 0.305], [Math.PI / 2, 0, 0])
  addMesh(object, worldBox(1.5, 0.4, 0.45, 1.4), library.material('concrete', 0x8c8a84), [1.5, 0.2, -0.3])
  const shrub = library.material('soil', 0x5c8450)
  for (let i = 0; i < 4; i++) addMesh(object, new SphereGeometry(0.24, 20, 14), shrub, [0.95 + i * 0.36, 0.52, -0.3])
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
  addMesh(object, worldBox(2.6, 0.16, 1.1, 1.4), library.material('concrete', 0xc0c0ba), [0, 0.08, 0])
  const white = library.material('paintedMetal', 0xe0e2de, 0.2)
  const blue = library.material('paintedMetal', 0x2458a4, 0.3)
  const black = plain(0x141618, 0.5)
  addMesh(object, worldBox(0.86, 1.75, 0.5), white, [0, 1.03, 0])
  addMesh(object, worldBox(0.9, 0.3, 0.54), blue, [0, 2.02, 0])
  addMesh(object, new PlaneGeometry(0.8, 0.26), printed(lettering(768, 250, '#2458a4', '#ffffff', ['灯油'])), [0, 2.02, 0.275])
  addMesh(object, worldBox(0.62, 0.34, 0.02), black, [0, 1.6, 0.255])
  addMesh(object, new PlaneGeometry(0.56, 0.28), glow(0xffffff, 0.5, lettering(512, 256, '#0c1a14', '#a8f0c0', ['給油量', '0.00 L'])), [0, 1.6, 0.267])
  addMesh(object, new PlaneGeometry(0.34, 0.2), printed(lettering(512, 301, '#f8f4e8', '#b81818', ['火気厳禁'])), [-0.18, 0.62, 0.253])
  addMesh(object, worldBox(0.16, 0.3, 0.05), black, [0.26, 1.12, 0.26])
  addMesh(object, worldBox(0.05, 0.2, 0.06), blue, [0.26, 1.16, 0.31], [0.2, 0, 0])
  addMesh(object, new CylinderGeometry(0.012, 0.014, 0.2, 16), library.material('paintedMetal', 0xb8bcbe, 0.8), [0.26, 1.02, 0.31], [0.35, 0, 0])
  addCable(object, [0.26, 1.24, 0.32], [0.46, 1.5, 0.1], 0.95, 0.018, black)
  const red = library.material('paintedMetal', 0xc4221c)
  for (const x of [-0.95, 0.95]) {
    addMesh(object, worldBox(0.34, 0.36, 0.19), red, [x, 0.34, 0.15])
    addMesh(object, worldBox(0.2, 0.035, 0.05), red, [x, 0.59, 0.15])
    for (const s of [-0.08, 0.08]) addMesh(object, worldBox(0.035, 0.07, 0.05), red, [x + s, 0.55, 0.15])
  }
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

/** 街路灯の作業に使う脚立と工具箱。 */
function createLadder(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(20, 0.2, 14, 2.4), library.material('paving', 0x94908a), [0, -0.1, 2])
  addMesh(object, worldBox(20, 5, 0.2, 2.6), library.material('weathered', 0x98948a), [0, 2.4, -1.6])
  const alloy = library.material('paintedMetal', 0xc8ccce, 0.7)
  for (const s of [-1, 1]) {
    addRod(object, [s * 0.34 - 0.3, 0, 0.45], [s * 0.2 - 0.3, 1.8, 0.04], 0.026, alloy)
    addRod(object, [s * 0.34 - 0.3, 0, -0.5], [s * 0.2 - 0.3, 1.8, -0.06], 0.026, alloy)
  }
  for (let i = 1; i < 6; i++) {
    const t = i / 6
    const w = 2 * (0.34 - 0.14 * t)
    addMesh(object, worldBox(w, 0.035, 0.09), alloy, [-0.3, 1.8 * t, 0.45 - 0.41 * t])
    addMesh(object, worldBox(w, 0.03, 0.03), alloy, [-0.3, 1.8 * t, -0.5 + 0.44 * t])
  }
  addMesh(object, worldBox(0.46, 0.04, 0.2), alloy, [-0.3, 1.82, 0])
  const red = library.material('paintedMetal', 0xb82420, 0.3)
  addMesh(object, worldBox(0.6, 0.24, 0.28), red, [0.75, 0.12, 0.35], [0, -0.2, 0])
  addMesh(object, worldBox(0.62, 0.04, 0.3), library.material('paintedMetal', 0x8c1814, 0.3), [0.75, 0.255, 0.35], [0, -0.2, 0])
  addMesh(object, new TorusGeometry(0.1, 0.012, 10, 28, Math.PI), plain(0x18191a), [0.75, 0.275, 0.35], [0, -0.2, 0])
  addMesh(object, new TorusGeometry(0.17, 0.028, 14, 48), plain(0xe07018, 0.6), [0.3, 0.03, 0.85], [Math.PI / 2, 0, 0])
  addMesh(object, new TorusGeometry(0.17, 0.028, 14, 48), plain(0xe07018, 0.6), [0.315, 0.08, 0.84], [Math.PI / 2, 0, 0])
  return {
    place: '点検に使う脚立と工具',
    object,
    views: [new FieldCamera(36, [1.5, 1.5, 4.4], [0.1, 0.95, 0], 0.4), new FieldCamera(26, [-0.6, 1, 3.2], [0.4, 0.42, 0.3], 0.25, 0.1)],
    lighting: { key: { at: [-1.8, 4, 3.6], to: [0.1, 0.6, 0], intensity: 42, tint: 0xffe6c0, angle: 0.65 }, fill: { at: [2.2, 1.2, 2], intensity: 1.4, tint: 0xc8d8ff }, sky: 0.9, backdrop: 0x10141c },
  }
}

/** 修理に使う木の板と大工道具。 */
function createLumber(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('cloth', 0x5c7068), 0xa8a294)
  const board = plain(0xd4a86c, 0.75)
  for (const [i, turn] of [0.1, 0.02, 0.14, 0.05, 0.1].entries()) addMesh(object, worldBox(1.1, 0.034, 0.15), board, [-0.05, 0.018 + i * 0.037, -0.22], [0, turn, 0])
  const steel = library.material('paintedMetal', 0xc4c8ca, 0.9)
  const grip = plain(0x9c6430, 0.6)
  // 金づち
  addMesh(object, new CylinderGeometry(0.013, 0.016, 0.34, 20), grip, [-0.42, 0.025, 0.16], [0, 0.25, Math.PI / 2])
  addMesh(object, new CylinderGeometry(0.024, 0.024, 0.11, 24), steel, [-0.585, 0.026, 0.2], [Math.PI / 2, 0, 0.25])
  // 巻き尺
  addMesh(object, worldBox(0.085, 0.08, 0.04), plain(0xe8b818, 0.4), [-0.02, 0.04, 0.12], [0, 0.3, 0])
  addMesh(object, worldBox(0.24, 0.002, 0.02), plain(0xf4e47c, 0.4), [0.13, 0.004, 0.08], [0, 0.3, 0])
  // ねじ回しと木ねじ
  addMesh(object, new CapsuleGeometry(0.016, 0.08, 8, 20), plain(0xc42820, 0.3), [0.26, 0.018, 0.24], [0, -0.3, Math.PI / 2])
  addMesh(object, new CylinderGeometry(0.004, 0.004, 0.15, 12), steel, [0.38, 0.018, 0.277], [0, -0.3, Math.PI / 2])
  const random = createRandom(63)
  addMesh(object, new CylinderGeometry(0.085, 0.075, 0.03, 40), plain(0x3c4c5c, 0.5), [0.56, 0.015, 0.06])
  for (let i = 0; i < 26; i++) addMesh(object, new CylinderGeometry(0.0055, 0.002, 0.045, 10), steel, [0.56 + (random() - 0.5) * 0.1, 0.034 + random() * 0.01, 0.06 + (random() - 0.5) * 0.1], [Math.PI / 2, 0, random() * 6])
  return { place: '修理用の木材と工具', object, views: [new FieldCamera(30, [0.3, 0.95, 1.75], [0, 0.08, 0], 0.25), new FieldCamera(24, [-0.45, 0.7, 1.05], [-0.18, 0.06, 0.06], 0.15, 0.1)], lighting: tableLight(12) }
}

/** 掃き出し窓のクレセント錠。 */
function createWindowLock(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  const sash = library.material('paintedMetal', 0xa8acae, 0.6)
  const glass = plain(0x0c1420, 0.35)
  for (const s of [-1, 1]) {
    addMesh(object, worldBox(1.1, 2.4, 0.01), glass, [s * 0.58, 1, s * 0.025 - 0.02])
    for (const y of [-0.2, 2.2]) addMesh(object, worldBox(1.16, 0.08, 0.04), sash, [s * 0.58, y, s * 0.025 - 0.02])
  }
  addMesh(object, worldBox(0.07, 2.4, 0.045), sash, [0, 1, 0.01])
  addMesh(object, worldBox(0.05, 2.4, 0.04), sash, [0.052, 1, -0.02])
  const metal = library.material('paintedMetal', 0xd4d6d6, 0.85)
  addMesh(object, worldBox(0.034, 0.15, 0.014), metal, [0, 1.1, 0.04])
  for (const y of [1.045, 1.155]) addMesh(object, new CylinderGeometry(0.007, 0.007, 0.006, 16), plain(0x707476, 0.4, 0.6), [0, y, 0.049], [Math.PI / 2, 0, 0])
  // 閉まった位置の三日月形の金具と、上向きのつまみ
  addMesh(object, new CylinderGeometry(0.05, 0.05, 0.012, 40, 1, false, 0, Math.PI), metal, [0.014, 1.1, 0.056], [Math.PI / 2, 0, 0])
  addMesh(object, new CylinderGeometry(0.02, 0.02, 0.03, 32), metal, [0, 1.1, 0.06], [Math.PI / 2, 0, 0])
  addMesh(object, new CapsuleGeometry(0.0095, 0.075, 8, 20), metal, [-0.004, 1.148, 0.078], [0.12, 0, 0])
  const curtain = library.material('cloth', 0xb8a888)
  for (let i = 0; i < 9; i++) addMesh(object, new CylinderGeometry(0.05, 0.055, 2.6, 20), curtain, [-0.95 + i * 0.07, 1, 0.17 + (i % 2) * 0.03])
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
  const white = plain(0xf0f0ea, 0.4)
  const green = plain(0x208a50, 0.4)
  const steel = library.material('paintedMetal', 0xb8bcbe, 0.8)
  addMesh(object, worldBox(0.62, 0.32, 0.3), white, [-0.25, 0.16, -0.2])
  addMesh(object, worldBox(0.63, 0.008, 0.31), plain(0xa8aca8), [-0.25, 0.25, -0.2])
  addMesh(object, worldBox(0.16, 0.05, 0.006), green, [-0.25, 0.13, -0.048])
  addMesh(object, worldBox(0.05, 0.16, 0.006), green, [-0.25, 0.13, -0.047])
  addMesh(object, new TorusGeometry(0.075, 0.012, 12, 32, Math.PI), plain(0x3a4044), [-0.25, 0.32, -0.2])
  for (const x of [-0.45, -0.05]) addMesh(object, worldBox(0.05, 0.055, 0.012), steel, [x, 0.25, -0.045])
  const gauze = plain(0xf0ece0, 0.95)
  for (const [x, y, z, lying] of [[0.24, 0.045, 0.02, 0], [0.38, 0.045, -0.06, 0], [0.31, 0.135, -0.02, 0], [0.1, 0.05, 0.22, 1]] as const) {
    addMesh(object, new CylinderGeometry(0.052, 0.052, 0.088, 40), gauze, [x, y, z], lying ? [Math.PI / 2, 0, 0.5] : [0, 0, 0])
    addMesh(object, new CylinderGeometry(0.014, 0.014, 0.09, 20), plain(0xb8b0a0), [x, y, z], lying ? [Math.PI / 2, 0, 0.5] : [0, 0, 0])
  }
  for (let i = 0; i < 4; i++) addMesh(object, worldBox(0.2, 0.012, 0.14), plain(i % 2 ? 0xf4f6f4 : 0xdce8f0, 0.7), [0.6, 0.007 + i * 0.013, 0.14], [0, 0.1 * i, 0])
  addMesh(object, new CylinderGeometry(0.036, 0.036, 0.13, 32), plain(0x5c3418, 0.2), [0.6, 0.065, -0.16])
  addMesh(object, new CylinderGeometry(0.024, 0.024, 0.035, 24), white, [0.6, 0.147, -0.16])
  addMesh(object, new CylinderGeometry(0.0368, 0.0368, 0.06, 32), white, [0.6, 0.06, -0.16])
  return { place: '応急手当ての用品', object, views: tableViews(0.8, [-0.02, 0.12, 0], 0.08), lighting: tableLight(12, 0xffffff) }
}

/** 町内会の掲示板。 */
function createNoticeBoard(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(24, 0.2, 14, 2.4), library.material('paving', 0x94928c), [0, -0.1, 2])
  addMesh(object, worldBox(24, 2.2, 0.2, 1.6), library.material('blockWall', 0xaaa69c), [0, 1.1, -1.4])
  const post = library.material('wood', 0x7c5c40)
  for (const s of [-1, 1]) addMesh(object, worldBox(0.1, 2.3, 0.1), post, [s * 1.15, 1.15, 0])
  addMesh(object, worldBox(2.2, 1.25, 0.06), library.material('cloth', 0x5c7c5c), [0, 1.42, 0])
  for (const y of [0.78, 2.06]) addMesh(object, worldBox(2.4, 0.08, 0.1), post, [0, y, 0.01])
  addMesh(object, worldBox(2.75, 0.06, 0.6), post, [0, 2.36, 0.06], [0.16, 0, 0])
  const pin = plain(0xc42020, 0.3)
  const posters = [
    [-0.74, 1.4, 0.56, 0.8, '#fdf6d0', '#a82018', ['年末の', '夜回り', '参加者', '募集']],
    [-0.1, 1.52, 0.52, 0.58, '#ffffff', '#20407c', ['ごみ収集', '日程の', 'お知らせ']],
    [0.62, 1.42, 0.68, 0.84, '#e4f2e0', '#1c5a34', ['新春', '餅つき', '大会']],
    [-0.1, 1.0, 0.5, 0.3, '#f4e8f0', '#5c2c54', ['町内会だより']],
  ] as const
  for (const [x, y, w, h, paper, ink, lines] of posters) {
    addMesh(object, new PlaneGeometry(w, h), printed(lettering(512, Math.round((512 * h) / w), paper, ink, lines)), [x, y, 0.036])
    addMesh(object, new SphereGeometry(0.014, 14, 10), pin, [x, y + h / 2 - 0.03, 0.044])
  }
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

/** 硬貨・通帳・電卓。 */
function createMoney(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('wood', 0xa88864), 0xb0aca2)
  const silver = library.material('paintedMetal', 0xc8ccce, 0.9)
  const gold = library.material('paintedMetal', 0xd8b458, 0.9)
  const copper = library.material('paintedMetal', 0xb8703c, 0.9)
  const random = createRandom(77)
  for (const [x, z, r, n, metal] of [[-0.6, 0, 0.042, 9, gold], [-0.48, 0.02, 0.042, 6, gold], [-0.36, -0.02, 0.036, 11, silver], [-0.54, 0.13, 0.036, 5, silver], [-0.42, 0.14, 0.037, 3, copper]] as const) {
    for (let i = 0; i < n; i++) addMesh(object, new CylinderGeometry(r, r, 0.009, 40), metal, [x + (random() - 0.5) * 0.007, 0.005 + i * 0.0105, z + (random() - 0.5) * 0.007])
  }
  addMesh(object, worldBox(0.2, 0.025, 0.3), plain(0x2c3034, 0.5), [-0.1, 0.025, 0.1], [0.08, 0.15, 0])
  const pad = createPicture(400, 600, 1, (ctx, w, h) => {
    ctx.fillStyle = '#2c3034'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#b4c4b0'
    ctx.fillRect(30, 30, w - 60, 120)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `800 56px ${JP_FONT}`
    ctx.fillStyle = '#20261e'
    ctx.fillText('0', w - 70, 94)
    ;['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '=', '+'].forEach((key, i) => {
      const [x, y] = [30 + (i % 4) * 88, 182 + Math.floor(i / 4) * 100]
      ctx.fillStyle = i % 4 === 3 ? '#c87830' : '#e8e8e2'
      ctx.fillRect(x, y, 74, 82)
      ctx.fillStyle = '#1c1e20'
      ctx.fillText(key, x + 37, y + 43)
    })
  })
  addMesh(object, new PlaneGeometry(0.19, 0.285), printed(pad), [-0.1, 0.0395, 0.1], [0.08 - Math.PI / 2, 0, 0.15])
  addMesh(object, worldBox(0.3, 0.012, 0.21), plain(0x2c6c8c, 0.5), [0.25, 0.008, 0.1], [0, -0.15, 0])
  addMesh(object, new PlaneGeometry(0.29, 0.2), printed(lettering(512, 353, '#2c6c8c', '#f4f4ec', ['普通預金', '通帳'])), [0.25, 0.016, 0.1], [-Math.PI / 2, 0, -0.15])
  addMesh(object, worldBox(0.24, 0.34, 0.012), plain(0xe8dcc0, 0.9), [0.08, 0.17, -0.34], [-0.2, 0.05, 0])
  addMesh(object, new PlaneGeometry(0.16, 0.26), printed(lettering(256, 416, '#e8dcc0', '#201c18', ['賞', '与'])), [0.08, 0.172, -0.331], [-0.2, 0.05, 0])
  return { place: '賞与と家計', object, views: tableViews(0.68, [-0.28, 0.05, 0.05], -0.08), lighting: tableLight(18) }
}

/** 売り場に並ぶ家電。 */
function createAppliances(library: SurfaceLibrary): InsertSet {
  const object = createTable(library, library.material('interior', 0xdcdad4), 0xc8ccd0)
  const white = plain(0xeceeea, 0.3)
  const red = plain(0xa82c28, 0.3)
  const steel = library.material('paintedMetal', 0xc0c4c6, 0.85)
  const black = plain(0x16181a, 0.35)
  // 炊飯器
  for (const [x, body] of [[-0.62, white], [-0.24, red]] as const) {
    addMesh(object, new CylinderGeometry(0.145, 0.13, 0.18, 48), body, [x, 0.09, -0.08])
    addMesh(object, new SphereGeometry(0.146, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2), body, [x, 0.18, -0.08]).scale.y = 0.45
    addMesh(object, new TorusGeometry(0.146, 0.004, 8, 56), steel, [x, 0.18, -0.08], [Math.PI / 2, 0, 0])
    addMesh(object, worldBox(0.13, 0.08, 0.03), black, [x, 0.095, 0.056], [-0.1, 0, 0])
    addMesh(object, worldBox(0.07, 0.035, 0.004), glow(0x9fd8c0, 0.6), [x, 0.106, 0.073], [-0.1, 0, 0])
  }
  // トースター
  addMesh(object, worldBox(0.4, 0.24, 0.28), white, [0.2, 0.14, -0.1])
  addMesh(object, worldBox(0.28, 0.17, 0.01), black, [0.16, 0.14, 0.043])
  addMesh(object, new CylinderGeometry(0.008, 0.008, 0.24, 16), steel, [0.16, 0.215, 0.066], [0, 0, Math.PI / 2])
  for (const y of [0.1, 0.19]) addMesh(object, new CylinderGeometry(0.02, 0.022, 0.02, 28), steel, [0.355, y, 0.05], [Math.PI / 2, 0, 0])
  // 電気ポット
  addMesh(object, new CylinderGeometry(0.09, 0.105, 0.28, 44), steel, [0.62, 0.14, -0.06])
  addMesh(object, new CylinderGeometry(0.075, 0.092, 0.05, 44), black, [0.62, 0.305, -0.06])
  addMesh(object, worldBox(0.04, 0.03, 0.08), black, [0.62, 0.285, 0.06])
  for (const [x, name, price] of [[-0.43, '炊飯器', '9,800円'], [0.2, 'トースター', '4,980円'], [0.62, '電気ポット', '6,980円']] as const) addCard(object, [x, 0.06, 0.26], [0.22, 0.11], [name, price], '#ffe14a')
  return { place: '家電の売り場', object, views: tableViews(0.92, [-0.3, 0.13, 0], 0.03), lighting: tableLight(13, 0xffffff) }
}

/** 洗濯機と、かごの洗濯物。 */
function createWasher(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(8, 0.1, 6, 1.4), library.material('wood', 0xb89870), [0, -0.05, 0])
  addMesh(object, worldBox(8, 4, 0.1, 2.4), library.material('interior', 0xc4c6c0), [0, 1.9, -0.6])
  const white = plain(0xeaecea, 0.3)
  const steel = library.material('paintedMetal', 0xbcc0c2, 0.8)
  const black = plain(0x14171a, 0.25)
  addMesh(object, worldBox(0.62, 0.92, 0.6), white, [0, 0.5, -0.2])
  addMesh(object, worldBox(0.58, 0.05, 0.56), black, [0, 0.03, -0.2])
  addMesh(object, worldBox(0.6, 0.11, 0.01), plain(0xd0d4d4, 0.4), [0, 0.88, 0.103])
  addMesh(object, new CylinderGeometry(0.032, 0.034, 0.025, 32), steel, [0.03, 0.88, 0.12], [Math.PI / 2, 0, 0])
  addMesh(object, worldBox(0.13, 0.045, 0.004), glow(0x9fe0f0, 0.7), [0.18, 0.88, 0.11])
  addMesh(object, worldBox(0.17, 0.07, 0.006), white, [-0.19, 0.88, 0.11])
  addMesh(object, new TorusGeometry(0.19, 0.03, 18, 64), steel, [0, 0.52, 0.11])
  addMesh(object, new SphereGeometry(0.175, 48, 24), plain(0x101a24, 0.12), [0, 0.52, 0.1]).scale.z = 0.25
  addMesh(object, worldBox(0.03, 0.09, 0.025), steel, [-0.215, 0.52, 0.145])
  const wicker = library.material('soil', 0xd8b47c)
  addMesh(object, new CylinderGeometry(0.23, 0.19, 0.3, 40, 1, true), new MeshStandardNodeMaterial({ color: 0xc09860, roughness: 0.9, side: DoubleSide }), [0.66, 0.15, 0.05])
  for (const y of [0.04, 0.12, 0.2, 0.29]) addMesh(object, new TorusGeometry(0.195 + y * 0.13, 0.013, 10, 48), wicker, [0.66, y, 0.05], [Math.PI / 2, 0, 0])
  for (const [dx, dz, tint] of [[-0.07, 0.04, 0xf0f0ea], [0.08, 0.03, 0x7c9cc0], [0, -0.09, 0xe0c8b0]] as const) addMesh(object, new SphereGeometry(0.11, 24, 16), plain(tint, 0.95), [0.66 + dx, 0.29, 0.05 + dz]).scale.y = 0.55
  addMesh(object, worldBox(0.13, 0.22, 0.08), plain(0x2c74b8, 0.35), [-0.15, 1.07, -0.25])
  addMesh(object, new CylinderGeometry(0.03, 0.03, 0.045, 24), white, [-0.15, 1.2, -0.25])
  return {
    place: '家庭の洗濯機',
    object,
    views: [new FieldCamera(32, [1, 1.3, 3], [0.2, 0.58, 0], 0.35), new FieldCamera(24, [-0.6, 0.95, 2], [0.02, 0.6, 0.1], 0.2, 0.1)],
    lighting: { key: { at: [-1.4, 2.7, 2.6], to: [0.1, 0.5, 0], intensity: 12, tint: 0xfff4e4, angle: 0.6 }, fill: { at: [1.6, 1, 1.8], intensity: 0.8, tint: 0xd0e0ff }, sky: 0.9, backdrop: 0x14130f },
  }
}

/** 動物園の入口の門。 */
function createZooGate(library: SurfaceLibrary): InsertSet {
  const object = new Group()
  addMesh(object, worldBox(120, 0.2, 80, 2.4), library.material('paving', 0x9c968a), [0, -0.1, 0])
  const brick = library.material('blockWall', 0xb08464)
  const cap = library.material('concrete', 0xc8c4b8)
  const green = library.material('paintedMetal', 0x2c6848, 0.4)
  for (const s of [-1, 1]) {
    addMesh(object, worldBox(1.1, 4, 1.1, 1.8), brick, [s * 3.6, 2, 0])
    addMesh(object, worldBox(1.35, 0.25, 1.35), cap, [s * 3.6, 4.1, 0])
    addMesh(object, new SphereGeometry(0.28, 32, 20), glow(0xffe8c0, 0.9), [s * 3.6, 4.5, 0])
    addMesh(object, worldBox(9, 1.7, 0.4, 1.8), brick, [s * 8.7, 0.85, 0])
    addMesh(object, worldBox(9, 0.15, 0.55), cap, [s * 8.7, 1.75, 0])
    // 閉園後の門扉
    addMesh(object, worldBox(2.9, 0.08, 0.06), green, [s * 1.53, 2, 0])
    addMesh(object, worldBox(2.9, 0.08, 0.06), green, [s * 1.53, 0.2, 0])
    for (let i = 0; i < 13; i++) addMesh(object, new CylinderGeometry(0.025, 0.025, 2.1, 12), green, [s * (0.1 + i * 0.238), 1.15, 0])
  }
  addMesh(object, worldBox(6.4, 0.95, 0.25), green, [0, 3.35, 0.1])
  addMesh(object, new PlaneGeometry(6.1, 0.8), glow(0xffffff, 0.55, lettering(1280, 168, '#f4ecd4', '#2c5c3c', ['市立動物園'])), [0, 3.35, 0.24])
  addMesh(object, worldBox(3, 2.7, 2.4, 2), library.material('plaster', 0xdcd0b0), [-7, 1.35, 2.2])
  addMesh(object, worldBox(3.5, 0.22, 3), green, [-7, 2.8, 2.2])
  addMesh(object, new PlaneGeometry(1.7, 0.9), plain(0x101820, 0.4), [-7, 1.6, 3.41])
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
  addMesh(object, new CylinderGeometry(0.09, 0.09, 3.4, 20), steel, [-1, 4.3, -0.15], [0, 0, Math.PI / 2])
  addMesh(object, worldBox(3.9, 1.7, 0.3), library.material('paintedMetal', 0x1c2022, 0.3), [-0.3, 4.3, 0.1])
  const board = createPicture(1280, 540, 1, (ctx, w, h) => {
    ctx.fillStyle = '#060708'
    ctx.fillRect(0, 0, w, h)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 200px ${JP_FONT}`
    ctx.fillStyle = '#ffb030'
    ctx.fillText('凍結注意', w / 2, h * 0.3, w * 0.86)
    ctx.fillStyle = '#58e08c'
    ctx.fillText('渋滞なし', w / 2, h * 0.74, w * 0.86)
    // 発光素子の粒に見せる格子
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'
    for (let x = 0; x < w; x += 10) ctx.fillRect(x, 0, 3, h)
    for (let y = 0; y < h; y += 10) ctx.fillRect(0, y, w, 3)
  })
  addMesh(object, new PlaneGeometry(3.65, 1.54), glow(0xffffff, 1.6, board), [-0.3, 4.3, 0.26])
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

const FACTORIES: Readonly<Record<InsertId, (library: SurfaceLibrary) => InsertSet>> = {
  goods: createGoods,
  sale: createSale,
  wardOffice: (library) => createBuilding(library, '東区役所', '東区役所', 301, 0xb8b2a4, 4),
  cityHall: (library) => createBuilding(library, '市役所', '市役所', 317, 0xa8adb0, 5),
  broadcaster: (library) => createBuilding(library, '東都放送', '東都放送 本社', 331, 0x8c949c, 7),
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
  zooGate: createZooGate,
  roadBoard: createRoadBoard,
  flowers: createFlowers,
}

export function createInsertFootage(library: SurfaceLibrary, ids: Iterable<InsertId>): InsertFootage {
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
  for (const id of ids) {
    const set = FACTORIES[id](library)
    mergeStatic(set.object)
    // 初回撮影の1画角だけで、もう一方の画角に映る物も準備を終えるようにする
    set.object.traverse((part) => (part.frustumCulled = false))
    set.object.visible = false
    scene.add(set.object)
    sets.set(id, set)
  }
  const find = (id: InsertId): InsertSet => {
    const set = sets.get(id)
    if (!set) throw new Error(`準備されていない差し込み映像: ${id}`)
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
        fog.density = lighting.fog ?? 0
        // 固定した影を、映すセットに合わせて描き直す
        freezeShadows(scene)
      }
      set.update?.(time)
      view = set.views[order % 2]
      view.update(time, cut.seconds)
    },
  }
}
