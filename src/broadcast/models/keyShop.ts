import { Color, CylinderGeometry, ExtrudeGeometry, Group, Path, PlaneGeometry, Shape, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { createRelief, pipe, roundedBox, turned } from '../../scene/shapes.ts'
import { addMesh, glow, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { type Brush, brush } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 見本の板の、インターホンを付ける所（室内機と、玄関のカメラ。m）と、作業台の高さ */
export const KEY_SHOP = { monitor: [0.36, 1.5, 0.035], camera: [0.62, 1.52, 0.035], bench: 0.92 } as const

/** 刻む前の鍵の形。持ち手の丸い物と、角ばった物。 */
export function createKeyBlank(square: boolean): ExtrudeGeometry {
  const shape = new Shape()
  const r = 0.0125
  if (square) {
    shape.moveTo(-0.0045, 0)
    for (const [x, y] of [[-0.0045, 0.004], [-0.0115, 0.007], [-0.0115, 0.026], [-0.0085, 0.029], [0.0085, 0.029], [0.0115, 0.026], [0.0115, 0.007], [0.0045, 0.004], [0.0045, 0]] as const) shape.lineTo(x, y)
  } else {
    shape.moveTo(-0.0045, 0)
    shape.absarc(0, 0.0145, r, -1.95, Math.PI + 1.95, false)
    shape.lineTo(0.0045, 0)
  }
  for (const [x, y] of [[0.0042, -0.031], [0, -0.035], [-0.0032, -0.031]] as const) shape.lineTo(x, y)
  const hole = new Path()
  hole.absarc(0, square ? 0.023 : 0.0215, 0.0026, 0, Math.PI * 2, true)
  shape.holes.push(hole)
  return new ExtrudeGeometry(shape, { depth: 0.002, bevelEnabled: false, curveSegments: square ? 5 : 9 })
}

/** 札や見出しの字。同じ板の上の札は、1枚の絵にまとめない（大きさが違うため） */
function addLabel(parent: Group, at: Vec3, [w, h]: readonly [number, number], lines: readonly string[], ground: string, ink: string, seed: number): void {
  const map = createPicture(Math.round((256 * w) / h), 256, seed, (ctx, pw, ph) => {
    ctx.fillStyle = ground
    ctx.fillRect(0, 0, pw, ph)
    ctx.fillStyle = ink
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const row = ph / lines.length
    ctx.font = `900 ${row * 0.6}px ${JP_FONT}`
    lines.forEach((line, i) => ctx.fillText(line, pw / 2, row * (i + 0.54), pw * 0.9))
  })
  const paper = glow(0x000000, 0, map)
  paper.color.set(0xd0d0cc)
  paper.roughness = 0.85
  addMesh(parent, new PlaneGeometry(w, h), paper, at).castShadow = false
}

/** 錠前の見本1つ。鍵穴のある円い座・つまみ・電池式の番号錠などを、kind で作り分ける。 */
function addSampleLock(parent: Group, steel: Brush, matte: Brush, [x, y, z]: Vec3, kind: number): void {
  const front: Vec3 = [Math.PI / 2, 0, 0]
  if (kind === 0) {
    steel(parent, turned([[0.04, 0], [0.04, 0.006], [0.03, 0.02], [0.024, 0.027], [0, 0.0275]], 32), 0xaeb2b4, [x, y, z], front)
    matte(parent, roundedBox([0.004, 0.018, 0.002], 0.001), 0x08090a, [x, y, z + 0.028])
  } else if (kind === 1) {
    steel(parent, roundedBox([0.056, 0.2, 0.014], 0.005), 0xa2a6a8, [x, y, z + 0.007])
    steel(parent, pipe([[0, 0, 0.01], [0, 0, 0.05], [-0.02, 0, 0.056], [-0.11, 0, 0.054]], 0.0085, 20, 10), 0xb4b8ba, [x, y + 0.03, z])
    matte(parent, roundedBox([0.004, 0.016, 0.002], 0.001), 0x08090a, [x, y - 0.05, z + 0.0145])
  } else if (kind === 2) {
    matte(parent, roundedBox([0.074, 0.17, 0.028], 0.01), 0x24282b, [x, y, z + 0.014])
    for (let i = 0; i < 12; i++) steel(parent, new CylinderGeometry(0.0068, 0.0068, 0.003, 14).rotateX(Math.PI / 2), 0x9aa0a2, [x - 0.02 + (i % 3) * 0.02, y + 0.052 - Math.floor(i / 3) * 0.02, z + 0.029])
    steel(parent, turned([[0.018, 0], [0.018, 0.012], [0.013, 0.02], [0, 0.021]], 24), 0x9a9da0, [x, y - 0.055, z + 0.026], front)
  } else {
    // 南京錠
    steel(parent, roundedBox([0.064, 0.056, 0.024], 0.006), 0xb08a48, [x, y - 0.02, z + 0.014])
    steel(parent, new TorusGeometry(0.02, 0.0045, 10, 28, Math.PI), 0xa8acae, [x, y + 0.022, z + 0.014])
    for (const s of [-1, 1]) steel(parent, new CylinderGeometry(0.0045, 0.0045, 0.022, 10), 0xa8acae, [x + s * 0.02, y + 0.012, z + 0.014])
    matte(parent, new CylinderGeometry(0.0062, 0.0062, 0.002, 16).rotateX(Math.PI / 2), 0x0a0a0b, [x, y - 0.024, z + 0.0265])
  }
}

/** 鍵と防犯用品の店。鍵の掛かった壁・見本の板・作業台と鍵を刻む機械。奥の壁は z = 0、店の側が +Z で、原点は床。 */
export function createKeyShop(library: SurfaceLibrary): Group {
  const shop = new Group()
  const random = createRandom(85)
  const [steel, matte, resin] = [brush(0.32, 0.65), brush(0.85), brush(0.42)]
  addMesh(shop, worldBox(7, 0.1, 6, 1.6), library.material('concrete', 0x8a867c), [0, -0.05, 2.6])
  const wall = library.material('interior', 0xa09a8a)
  addMesh(shop, worldBox(7, 2.7, 0.1, 2.4), wall, [0, 1.35, -0.05])
  for (const s of [-1, 1]) addMesh(shop, worldBox(0.1, 2.7, 6, 2.4), wall, [s * 2.3, 1.35, 2.6])
  addMesh(shop, worldBox(7, 0.08, 6, 2.4), library.material('interior', 0x87827a), [0, 2.7, 2.6]).castShadow = false

  // 左の壁一面の、刻む前の鍵。列ごとに同じ型が並ぶ
  const board = library.material('wood', 0x7a5c40)
  addMesh(shop, roundedBox([1.5, 1.3, 0.022], 0.005, 0.9), board, [-1.02, 1.62, 0.011])
  const blanks = [createKeyBlank(false), createKeyBlank(true)]
  const metals = [0xb39350, 0xa4a8aa, 0xa07a40, 0x8f9496]
  const [columns, rows] = [18, 9]
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const [x, y] = [-1.7 + i * 0.08, 2.18 - j * 0.132]
      steel(shop, new CylinderGeometry(0.0016, 0.0016, 0.034, 5).rotateX(Math.PI / 2), 0x8d9193, [x, y, 0.036])
      const kind = (i * 7 + Math.floor(j / 2) * 5) % 8
      const count = random() < 0.08 ? 0 : 2
      for (let k = 0; k < count; k++) steel(shop, blanks[kind % 2].clone(), new Color(metals[kind % 4]).multiplyScalar(0.86 + random() * 0.2), [x, y - 0.0215, 0.029 + k * 0.007], [0, 0, (random() - 0.5) * 0.16])
    }
    matte(shop, roundedBox([1.44, 0.016, 0.003], 0.001), 0xa39f90, [-1.02, 2.18 - j * 0.132 + 0.03, 0.0235])
  }
  addLabel(shop, [-1.02, 2.36, 0.012], [1.1, 0.13], ['合鍵 その場で作ります'], '#2c4a60', '#d8d8d0', 851)

  // 真ん中の、錠前とインターホンの見本の板
  addMesh(shop, roundedBox([1.18, 1.02, 0.034], 0.006, 0.9), library.material('wood', 0xb09a78), [0.42, 1.62, 0.017])
  for (const [i, [x, y, kind]] of ([[0, 1.98, 0], [0.16, 1.96, 2], [0.36, 1.95, 1], [0.6, 1.97, 0], [0.76, 1.95, 2], [0.92, 1.97, 3], [0, 1.64, 3], [0, 1.4, 0], [0.9, 1.66, 1], [0.9, 1.36, 3], [0.06, 1.22, 0]] as const).entries()) {
    addSampleLock(shop, steel, matte, [x, y, 0.034], kind)
    if (i < 6) matte(shop, roundedBox([0.07, 0.02, 0.002], 0.0008), 0xb0aea2, [x, y - 0.125, 0.035])
  }
  addLabel(shop, [0.42, 2.26, 0.03], [0.78, 0.13], ['留守の間も 録画で安心'], '#8c2f28', '#e0dcd0', 852)
  addLabel(shop, [0.44, 1.31, 0.0355], [0.36, 0.075], ['訪ねてきた人の顔が見えます'], '#b8b6aa', '#2a3034', 853)
  // 室内機とカメラを結ぶ、見本の配線
  matte(shop, pipe([[0.45, 1.43, 0.038], [0.5, 1.4, 0.04], [0.57, 1.4, 0.04], [0.61, 1.45, 0.038]], 0.003, 24, 7), 0x2a2d2f)

  // 右の壁際の棚。箱入りの錠と、補助錠
  const shelf = library.material('paintedMetal', 0x8a8f90, 0.4)
  for (const y of [0.35, 0.8, 1.25, 1.7, 2.1]) addMesh(shop, roundedBox([0.95, 0.024, 0.34], 0.005, 1), shelf, [1.66, y, 0.18])
  for (const x of [1.2, 2.12]) addMesh(shop, worldBox(0.03, 2.15, 0.34, 1), shelf, [x, 1.075, 0.18])
  const box = createPicture(256, 320, 854, (ctx, w, h) => {
    ctx.fillStyle = '#34566c'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#aeb0a6'
    ctx.fillRect(18, 18, w - 36, 66)
    ctx.fillStyle = '#22333e'
    ctx.textAlign = 'center'
    ctx.font = `900 46px ${JP_FONT}`
    ctx.fillText('補助錠', w / 2, 68)
    ctx.fillStyle = '#7d8a90'
    ctx.beginPath()
    ctx.arc(w / 2, 184, 62, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#1b2226'
    ctx.fillRect(w / 2 - 6, 158, 12, 52)
    ctx.fillStyle = '#c8b46a'
    ctx.font = `800 28px ${JP_FONT}`
    ctx.fillText('工具で簡単取付', w / 2, 292)
  })
  const carton = glow(0x000000, 0, box)
  carton.color.set(0xc8c8c4)
  carton.roughness = 0.75
  for (const [row, y] of [0.372, 0.822, 1.272, 1.722].entries()) {
    for (let i = 0; i < 6; i++) {
      if ((row * 5 + i * 3) % 7 === 0) continue
      const [w, h, d] = [0.13, 0.17 + (row % 2) * 0.05, 0.12]
      addMesh(shop, roundedBox([w, h, d], 0.002), carton, [1.29 + i * 0.145, y + h / 2 - 0.01, 0.22])
      addMesh(shop, new PlaneGeometry(w - 0.004, h - 0.004), carton, [1.29 + i * 0.145, y + h / 2 - 0.01, 0.2805])
    }
  }

  // 作業台と、鍵を刻む機械
  addMesh(shop, roundedBox([2.4, 0.05, 0.62], 0.01, 1), library.material('wood', 0x8a6a48), [-0.75, KEY_SHOP.bench - 0.025, 0.42])
  addMesh(shop, worldBox(2.34, KEY_SHOP.bench - 0.05, 0.54, 1.2), library.material('wood', 0x5c4632), [-0.75, (KEY_SHOP.bench - 0.05) / 2, 0.4])
  const machine = new Group()
  resin(machine, roundedBox([0.38, 0.07, 0.26], 0.014), 0x2f5a52, [0, 0.035, 0])
  resin(machine, roundedBox([0.17, 0.15, 0.17], 0.02), 0x2f5a52, [-0.08, 0.14, -0.03])
  steel(machine, new CylinderGeometry(0.036, 0.036, 0.006, 40).rotateZ(Math.PI / 2), 0xb0b4b6, [0.045, 0.165, 0.03])
  for (let i = 0; i < 30; i++) steel(machine, worldBox(0.0065, 0.004, 0.003).translate(0, 0.037, 0).rotateX((i / 30) * Math.PI * 2), 0x8f9395, [0.045, 0.165, 0.03])
  steel(machine, new CylinderGeometry(0.008, 0.008, 0.12, 14).rotateZ(Math.PI / 2), 0x9da1a3, [0.05, 0.165, 0.03])
  steel(machine, roundedBox([0.26, 0.018, 0.05], 0.005), 0xa0a4a6, [0.06, 0.095, 0.085])
  for (const x of [-0.02, 0.13]) {
    steel(machine, roundedBox([0.034, 0.034, 0.04], 0.006), 0x9da1a3, [x, 0.12, 0.085])
    steel(machine, blanks[0].clone(), 0xb39350, [x + 0.004, 0.137, 0.1], [-Math.PI / 2, 0, -Math.PI / 2])
    resin(machine, pipe([[x, 0.14, 0.09], [x, 0.156, 0.1], [x + 0.02, 0.165, 0.12]], 0.0055, 10, 8), 0x17191a)
  }
  steel(machine, pipe([[0.18, 0.1, 0.085], [0.22, 0.12, 0.11], [0.23, 0.16, 0.13]], 0.0065, 12, 10), 0x9da1a3)
  resin(machine, new SphereGeometry(0.017, 18, 14), 0x8c2a22, [0.232, 0.175, 0.136])
  machine.position.set(-1.05, KEY_SHOP.bench, 0.42)
  machine.rotation.y = 0.25
  shop.add(machine)
  // 台の上の鍵の束・やすり・小箱
  const relief = createRelief(89)
  matte(shop, roundedBox([0.44, 0.005, 0.3], 0.002), (x, _y, z) => new Color(0x3c5a4c).multiplyScalar(0.92 + 0.12 * relief(x * 40, z * 40)), [-0.42, KEY_SHOP.bench + 0.003, 0.5])
  for (let i = 0; i < 9; i++) steel(shop, blanks[i % 2].clone(), metals[i % 4], [-0.55 + (i % 5) * 0.055 + random() * 0.02, KEY_SHOP.bench + 0.007 + (i % 3) * 0.0022, 0.44 + Math.floor(i / 5) * 0.075], [-Math.PI / 2, 0, random() * 5])
  steel(shop, new TorusGeometry(0.026, 0.0014, 6, 36).rotateX(Math.PI / 2), 0xa8acae, [-0.3, KEY_SHOP.bench + 0.008, 0.56])
  for (let i = 0; i < 6; i++) steel(shop, blanks[i % 2].clone().translate(0, -0.0225, 0), metals[(i * 3) % 4], [-0.3 + Math.sin(i * 0.5 - 1.2) * 0.027, KEY_SHOP.bench + 0.007 + i * 0.0021, 0.56 + Math.cos(i * 0.5 - 1.2) * 0.027], [-Math.PI / 2, 0, i * 0.5 - 1.2])
  for (const [i, tone] of [0x8a4a2c, 0x34506c].entries()) {
    steel(shop, roundedBox([0.011, 0.0035, 0.13], 0.001), 0x8d9193, [-0.1 + i * 0.05, KEY_SHOP.bench + 0.009, 0.47], [0, 0.3, 0])
    matte(shop, new CylinderGeometry(0.0085, 0.011, 0.075, 14).rotateX(Math.PI / 2), tone, [-0.071 + i * 0.05, KEY_SHOP.bench + 0.012, 0.565], [0, 0.3, 0])
  }
  return shop
}
