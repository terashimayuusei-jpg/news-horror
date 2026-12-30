import { CircleGeometry, CylinderGeometry, Group, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, glow, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture } from '../textures.ts'
import { addSign, type PlushBears } from './goods.ts'
import { brush } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
const FURS = [0xb88858, 0xc8b89c, 0xc08c94, 0x8caa98] as const
const SCARVES = [0xa82c34, 0x2f5f9c, 0xc09a30, 0x3f8a58] as const

/** 店の名を掲げた壁と、丸い台に座る大きなくま。原点は壁の足元の中央で、正面は +Z。 */
export function createBearStage(library: SurfaceLibrary, addBear: PlushBears): Group {
  const stage = new Group()
  const matte = brush(0.8)
  const wall = createPicture(1024, 512, 501, (ctx, w, h) => {
    ctx.fillStyle = '#b87a88'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(214, 186, 176, 0.42)'
    for (let row = 0; row < 7; row++) for (let i = 0; i < 13; i++) {
      ctx.beginPath()
      ctx.arc(((i + (row % 2) * 0.5) * w) / 13, ((row + 0.5) * h) / 7, 11, 0, Math.PI * 2)
      ctx.fill()
    }
  })
  addMesh(stage, new PlaneGeometry(6.4, 3.2), new MeshStandardNodeMaterial({ map: wall, roughness: 0.9 }), [0, 1.6, 0.02])
  for (const s of [-1, 1]) matte(stage, roundedBox([0.14, 3.2, 0.12], 0.02), 0xb4a898, [s * 3.2, 1.6, 0.05])
  matte(stage, roundedBox([3.9, 0.78, 0.1], 0.05), 0x8c2c44, [0, 2.62, 0.1])
  const lettering = glow(0xffffff, 0.75, createPicture(1480, 240, 502, (ctx, w, h) => {
    ctx.fillStyle = '#8c2c44'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#e4d6c0'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 172px ${JP_FONT}`
    ctx.fillText('まるくまストア', w / 2, h * 0.54, w * 0.92)
  }))
  lettering.roughness = 0.95
  addMesh(stage, new PlaneGeometry(3.7, 0.6), lettering, [0, 2.62, 0.156])
  // 台を2段に重ね、いちばん上に大きなくま。足元に小さなくま
  const wood = library.material('wood', 0xc8a880)
  for (const [r, y, h] of [[1.15, 0, 0.22], [0.8, 0.22, 0.2]] as const) {
    matte(stage, new CylinderGeometry(r, r, h, 56), 0xb4a69a, [0, y + h / 2, 1.3])
    addMesh(stage, new CylinderGeometry(r + 0.02, r + 0.02, 0.03, 56), wood, [0, y + h - 0.012, 1.3])
  }
  addBear(stage, [0, 0.42, 1.25], 4.3, FURS[0], SCARVES[0], 0.12)
  for (const [i, a] of [-1.05, -0.45, 0.4, 1.02].entries()) addBear(stage, [Math.sin(a) * 0.95, 0.22, 1.3 + Math.cos(a) * 0.95], 0.86, FURS[(i + 1) % 4], SCARVES[(i + 1) % 4], a * 0.7)
  // 天井から垂れた、丸い飾り
  for (let i = 0; i < 9; i++) {
    const [x, y, r] = [-2.9 + i * 0.72, 2.06 - Math.abs(((i * 5) % 7) - 3) * 0.1, 0.07 + (i % 3) * 0.02]
    if (Math.abs(x) < 0.9) continue
    matte(stage, new SphereGeometry(r, 18, 12), [0xb87a30, 0xb0a494, 0x9c3a50][i % 3], [x, y, 0.5])
    matte(stage, new CylinderGeometry(0.003, 0.003, 3 - y, 4), 0x8a8478, [x, y + (3 - y) / 2, 0.5])
  }
  return stage
}

/** くまのぬいぐるみの棚。真ん中の段は、売り切れて札だけが残る。原点は床で、正面は +Z。幅は 2.2m。 */
export function createSoldOutShelf(library: SurfaceLibrary, addBear: PlushBears): Group {
  const shelf = new Group()
  const matte = brush(0.8)
  const board = library.material('wood', 0xd0b490)
  const [w, d] = [2.2, 0.44]
  for (const s of [-1, 1]) addMesh(shelf, roundedBox([0.035, 1.75, d], 0.008, 0.9, true), board, [s * (w / 2), 0.875, 0])
  matte(shelf, worldBox(w, 1.7, 0.02), 0xa8717c, [0, 0.88, -d / 2 + 0.01])
  for (const y of [0.3, 0.8, 1.3, 1.74]) addMesh(shelf, roundedBox([w, 0.032, d], 0.008, 0.9), board, [0, y, 0])
  for (let i = 0; i < 5; i++) addBear(shelf, [-0.86 + i * 0.43, 1.316, 0.02], 1.02, FURS[(i + 1) % 4], SCARVES[(i + 2) % 4], (i % 2) * 0.24 - 0.12)
  // 売り切れた段。残っているのは、値札と、1つだけの見本
  addBear(shelf, [0.84, 0.816, 0.02], 1.02, FURS[0], SCARVES[0], -0.25)
  matte(shelf, roundedBox([1.18, 0.34, 0.014], 0.01), 0x7a2438, [-0.24, 1.0, 0.09], [-0.1, 0, 0])
  addSign(shelf, [-0.24, 1.0, 0.0995], [1.13, 0.3], ['まるくま ぬいぐるみ', '本日分は完売しました'], '#b8ae9c', '#8c2030', -0.1)
  // 下の段は、畳んだタオルと箱入りの菓子
  for (let i = 0; i < 5; i++) for (let k = 0; k < 4 - (i % 2); k++) matte(shelf, roundedBox([0.32, 0.055, 0.26], 0.02), [0xb0a494, 0xa8606c, 0x6c8a9c][(i + k) % 3], [-0.85 + i * 0.36, 0.345 + k * 0.056, 0.02], [0, ((i * 7 + k) % 5) * 0.02 - 0.04, 0])
  for (let k = 0; k < 3; k++) matte(shelf, roundedBox([0.26, 0.07, 0.22], 0.006), [0x9c3a50, 0xb09a5c, 0x9c3a50][k], [0.9, 0.352 + k * 0.071, 0.02], [0, k * 0.05, 0])
  for (const [y, label] of [[1.3, 'ぬいぐるみ 小 1,480円'], [0.8, 'ぬいぐるみ 中 1,980円'], [0.3, 'タオル 980円']] as const) addSign(shelf, [-0.7, y - 0.012, d / 2 + 0.006], [0.46, 0.06], [label], '#b8b2a4', '#5a2430')
  return shelf
}

/** 会計の台。レジ・紙袋・小さな飾りの回る棚。原点は床で、客の側が +Z。 */
export function createCheckout(library: SurfaceLibrary): Group {
  const checkout = new Group()
  const [matte, dark, steel] = [brush(0.8), brush(0.4), brush(0.32, 0.7)]
  const top = 0.94
  matte(checkout, roundedBox([3, top - 0.04, 0.66], 0.02), 0xb0a496, [0, (top - 0.04) / 2, 0])
  addMesh(checkout, roundedBox([3.1, 0.04, 0.74], 0.012, 0.9), library.material('wood', 0xc8a880), [0, top - 0.02, 0])
  for (let i = 0; i < 9; i++) matte(checkout, new CircleGeometry(0.09, 28), i % 2 ? 0x9c3a50 : 0xa8717c, [-1.32 + i * 0.33, 0.5, 0.336])
  // レジ。客の側には、金額の出る小さな画面
  dark(checkout, roundedBox([0.4, 0.1, 0.4], 0.015), 0x24262a, [0.5, top + 0.05, -0.05])
  dark(checkout, roundedBox([0.36, 0.26, 0.03], 0.012), 0x1a1c20, [0.5, top + 0.28, -0.05], [-0.25, 0, 0])
  dark(checkout, roundedBox([0.18, 0.1, 0.03], 0.008), 0x1a1c20, [0.5, top + 0.18, 0.17], [-0.3, 0, 0])
  addMesh(checkout, new PlaneGeometry(0.15, 0.07), glow(0xffffff, 0.7, createPicture(300, 140, 503, (ctx, w, h) => {
    ctx.fillStyle = '#10241c'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#7cc89c'
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.font = `700 74px ${JP_FONT}`
    ctx.fillText('3,960円', w * 0.94, h * 0.54, w * 0.9)
  })), [0.5, top + 0.185, 0.187], [-0.3, 0, 0])
  steel(checkout, roundedBox([0.24, 0.012, 0.16], 0.005), 0x8a8e90, [0.12, top + 0.008, 0.16])
  // 店の印を刷った紙袋
  const bag = createPicture(256, 320, 504, (ctx, w, h) => {
    ctx.fillStyle = '#a89a80'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#8c2c44'
    for (const [x, y, r] of [[128, 176, 62], [78, 118, 26], [178, 118, 26]] as const) {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.textAlign = 'center'
    ctx.font = `900 34px ${JP_FONT}`
    ctx.fillText('まるくま', w / 2, 290)
  })
  const print = new MeshStandardNodeMaterial({ map: bag, roughness: 0.85 })
  for (const [i, [x, z, turn, size]] of ([[-1.18, 0.02, 0.2, 1], [-0.86, 0.08, -0.12, 1], [-0.55, -0.02, 0.1, 0.8], [1.24, 0.05, -0.3, 1.05]] as const).entries()) {
    const sack = new Group()
    matte(sack, worldBox(0.26, 0.32, 0.12), 0xa89a80, [0, 0.16, 0])
    matte(sack, worldBox(0.245, 0.01, 0.105), 0x4a4236, [0, 0.317, 0])
    addMesh(sack, new PlaneGeometry(0.26, 0.32), print, [0, 0.16, 0.0605])
    for (const s of [-1, 1]) matte(sack, pipe([[-0.06, 0.31, s * 0.058], [-0.045, 0.39, s * 0.04], [0.045, 0.39, s * 0.04], [0.06, 0.31, s * 0.058]], 0.004, 16, 6), 0x8c2c44)
    if (i < 3) matte(sack, sheet(8, 4, [1, 1], 1, (u, v) => [(u - 0.5) * 0.2, 0.3 + v * (0.07 + 0.03 * Math.sin(u * 19)), 0.03 * Math.sin(u * 11)]), 0xb4a4a6)
    sack.position.set(x, top, z)
    sack.rotation.y = turn
    sack.scale.setScalar(size)
    checkout.add(sack)
  }
  // 飾りを吊るした、回る棚
  const rack: Vec3 = [-0.12, top, -0.06]
  steel(checkout, new CylinderGeometry(0.1, 0.11, 0.02, 28), 0x8a8e90, [rack[0], rack[1] + 0.01, rack[2]])
  steel(checkout, new CylinderGeometry(0.008, 0.008, 0.5, 10), 0x8a8e90, [rack[0], rack[1] + 0.26, rack[2]])
  for (const y of [0.22, 0.36, 0.5]) {
    steel(checkout, new TorusGeometry(0.1, 0.004, 6, 32).rotateX(Math.PI / 2), 0x8a8e90, [rack[0], rack[1] + y, rack[2]])
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + y * 5
      const tone = FURS[(i + Math.round(y * 10)) % 4]
      const [x, z] = [rack[0] + Math.sin(a) * 0.1, rack[2] + Math.cos(a) * 0.1]
      steel(checkout, new CylinderGeometry(0.002, 0.002, 0.03, 4), 0x8a8e90, [x, rack[1] + y - 0.015, z])
      matte(checkout, new SphereGeometry(0.017, 12, 8), tone, [x, rack[1] + y - 0.045, z])
      matte(checkout, new SphereGeometry(0.014, 10, 8), tone, [x, rack[1] + y - 0.07, z])
      for (const s of [-1, 1]) matte(checkout, new SphereGeometry(0.006, 8, 6), tone, [x + s * 0.012 * Math.cos(a), rack[1] + y - 0.031, z - s * 0.012 * Math.sin(a)])
    }
  }
  dark(checkout, turned([[0, 0], [0.05, 0], [0.055, 0.1], [0.05, 0.1], [0.045, 0.01], [0, 0.01]], 24), 0x3a4a5c, [0.86, top, 0.1])
  for (let i = 0; i < 4; i++) dark(checkout, new CylinderGeometry(0.004, 0.004, 0.16, 6), [0x9c3a50, 0x2f5f9c, 0x202224, 0xb09a5c][i], [0.86 + Math.sin(i * 1.7) * 0.025, top + 0.1, 0.1 + Math.cos(i * 1.7) * 0.025], [Math.cos(i * 1.7) * 0.2, 0, -Math.sin(i * 1.7) * 0.2])
  return checkout
}

