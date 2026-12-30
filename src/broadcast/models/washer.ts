import {
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  MeshStandardNodeMaterial,
  Path,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  type Texture,
  TorusGeometry,
} from 'three/webgpu'
import { createRelief, pipe, projectUv, roundedBox, sheet, shell, turned } from '../../scene/shapes.ts'
import { addMesh, type Vec3, worldBox } from '../kit.ts'
import { createPicture, type Ctx } from '../textures.ts'
import { brush } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 扉の窓の中心の高さと奥行き・ガラスの半径（m） */
export const WASHER_WINDOW = { y: 0.52, z: 0.1, radius: 0.17 } as const

const label = (ctx: Ctx, size: number, weight = 800): void => {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `${weight} ${size}px ${JP_FONT}`
}

/** 閉じた扉の奥に見える、穴の開いた洗濯槽の絵。 */
const createDrumPicture = (): Texture =>
  createPicture(768, 768, 85, (ctx, w) => {
    const c = w / 2
    const shade = ctx.createRadialGradient(c, c - 30, 20, c, c, c)
    shade.addColorStop(0, '#4c5256')
    shade.addColorStop(0.52, '#2a2e31')
    shade.addColorStop(0.56, '#5a6064')
    shade.addColorStop(0.85, '#34383b')
    shade.addColorStop(1, '#0e1011')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, w, w)
    // 奥の円い底と、手前へ広がる胴の穴
    ctx.fillStyle = '#0b0c0d'
    for (let ring = 0; ring < 7; ring++) {
      const r = ring < 2 ? 70 + ring * 62 : 224 + (ring - 2) * (26 + ring * 2.4)
      const count = ring < 2 ? 10 + ring * 8 : 40
      for (let i = 0; i < count; i++) {
        const a = ((i + (ring % 2) / 2) / count) * Math.PI * 2
        ctx.beginPath()
        ctx.ellipse(c + Math.cos(a) * r, c + Math.sin(a) * r, 4 + ring * 0.5, 5 + ring * 0.7, a + Math.PI / 2, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    // 洗濯物を持ち上げる3本の羽根
    for (let i = 0; i < 3; i++) {
      ctx.save()
      ctx.translate(c, c)
      ctx.rotate((i / 3) * Math.PI * 2 + 0.5)
      const fin = ctx.createLinearGradient(0, -30, 0, 30)
      fin.addColorStop(0, '#7b8286')
      fin.addColorStop(0.5, '#5a6064')
      fin.addColorStop(1, '#24282a')
      ctx.fillStyle = fin
      ctx.beginPath()
      ctx.moveTo(214, -13)
      ctx.lineTo(372, -30)
      ctx.lineTo(372, 30)
      ctx.lineTo(214, 13)
      ctx.fill()
      ctx.restore()
    }
  })

/** 前から入れる洗濯機。原点は床で、窓は +Z を向く。hollow なら胴に穴が開き、中に置いた物が見える。 */
export function createWashingMachine(kind: 'closed' | 'hollow'): Group {
  const object = new Group()
  const gloss = brush(0.32)
  const matte = brush(0.7)
  const steel = brush(0.26, 0.6)
  const white = kind === 'closed' ? 0xd9dcda : 0xaeb3b1
  if (kind === 'closed') gloss(object, roundedBox([0.62, 0.86, 0.6], 0.028), white, [0, 0.49, -0.2])
  else {
    // 前の板だけ、窓の形に抜く
    const plate = new Shape()
    const [w, h, r] = [0.31, 0.43, 0.026]
    plate.moveTo(-w + r, -h)
    plate.lineTo(w - r, -h)
    plate.quadraticCurveTo(w, -h, w, -h + r)
    plate.lineTo(w, h - r)
    plate.quadraticCurveTo(w, h, w - r, h)
    plate.lineTo(-w + r, h)
    plate.quadraticCurveTo(-w, h, -w, h - r)
    plate.lineTo(-w, -h + r)
    plate.quadraticCurveTo(-w, -h, -w + r, -h)
    const hole = new Path()
    hole.absarc(0, WASHER_WINDOW.y - 0.49, 0.176, 0, Math.PI * 2, true)
    plate.holes.push(hole)
    gloss(object, projectUv(new ExtrudeGeometry(plate, { depth: 0.012, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 40 }), 1), white, [0, 0.49, 0.084])
    for (const s of [-1, 1]) gloss(object, worldBox(0.02, 0.86, 0.585), white, [s * 0.304, 0.49, -0.207])
  }
  gloss(object, roundedBox([0.625, 0.026, 0.61], 0.01), 0xe2e4e2, [0, 0.95, -0.2])
  matte(object, roundedBox([0.56, 0.05, 0.54], 0.008), 0x17191b, [0, 0.04, -0.2])
  // 下の点検口と、胴の合わせ目
  matte(object, worldBox(0.585, 0.003, 0.003), 0x8c9092, [0, 0.79, 0.0995])
  matte(object, worldBox(0.585, 0.003, 0.003), 0x8c9092, [0, 0.2, 0.0995])
  gloss(object, roundedBox([0.12, 0.09, 0.006], 0.003), 0xcfd2d0, [0.21, 0.135, 0.1])
  matte(object, roundedBox([0.04, 0.012, 0.004], 0.002), 0x55595b, [0.21, 0.165, 0.1025])
  // 操作部
  gloss(object, roundedBox([0.59, 0.118, 0.014], 0.006), 0xc6cac9, [0, 0.872, 0.101])
  const panel = createPicture(1024, 192, 84, (ctx, w, h) => {
    ctx.fillStyle = '#c4c9c8'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#12202a'
    ctx.beginPath()
    ctx.roundRect(640, 30, 176, 88, 10)
    ctx.fill()
    ctx.fillStyle = '#a9dcea'
    label(ctx, 48)
    ctx.fillText('標準', 728, 76)
    ctx.fillStyle = '#3a4448'
    label(ctx, 24, 700)
    ctx.fillText('コース', 728, 146)
    for (const [i, name] of ['電源', 'スタート'].entries()) {
      ctx.fillStyle = i ? '#2c6ca4' : '#5a6468'
      ctx.beginPath()
      ctx.roundRect(846, 26 + i * 72, 142, 56, 26)
      ctx.fill()
      ctx.fillStyle = '#f2f4f2'
      label(ctx, 28, 700)
      ctx.fillText(name, 917, 55 + i * 72)
    }
    // つまみの周りの目盛り
    ctx.strokeStyle = '#3a4448'
    ctx.lineWidth = 4
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(530 + Math.cos(a) * 72, 96 + Math.sin(a) * 72)
      ctx.lineTo(530 + Math.cos(a) * 82, 96 + Math.sin(a) * 82)
      ctx.stroke()
    }
  })
  addMesh(object, new PlaneGeometry(0.565, 0.106), new MeshStandardNodeMaterial({ map: panel, roughness: 0.7, side: DoubleSide }), [0, 0.872, 0.1085])
  // 絵の 530 / 1024 の位置に、つまみを付ける
  const knob = turned([[0.036, 0], [0.036, 0.006], [0.031, 0.01], [0.029, 0.028], [0.025, 0.031], [0, 0.031]], 40)
  steel(object, knob, 0xa6abad, [0.01, 0.872, 0.109], [Math.PI / 2, 0, 0])
  matte(object, worldBox(0.003, 0.018, 0.002), 0x2a2e30, [0.01, 0.89, 0.1405])
  // 洗剤を入れる引き出し
  gloss(object, roundedBox([0.18, 0.088, 0.02], 0.006), white, [-0.185, 0.872, 0.112])
  matte(object, roundedBox([0.1, 0.02, 0.006], 0.003), 0x5c6062, [-0.185, 0.848, 0.1205])
  // 丸い扉。厚い縁の奥に、穴の開いた洗濯槽が見える
  gloss(object, turned([[0.232, 0], [0.232, 0.014], [0.222, 0.03], [0.2, 0.042], [0.186, 0.042], [0.172, 0.03], [0.166, 0.004]], 72), 0xb4b9ba, [0, 0.52, 0.098], [Math.PI / 2, 0, 0])
  steel(object, new TorusGeometry(0.212, 0.0055, 10, 72), 0xb8bdbf, [0, 0.52, 0.1365])
  if (kind === 'closed') addMesh(object, new CircleGeometry(0.17, 56), new MeshStandardNodeMaterial({ map: createDrumPicture(), roughness: 0.7 }), [0, 0.52, 0.1015])
  const dome = new MeshStandardNodeMaterial({ color: 0x9fb4c0, roughness: 0.08, transparent: true, opacity: 0.16, depthWrite: false })
  addMesh(object, new SphereGeometry(0.172, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.2, 1), dome, [0, 0.52, 0.104], [Math.PI / 2, 0, 0]).castShadow = false
  gloss(object, roundedBox([0.03, 0.12, 0.03], 0.01), 0x9ea3a5, [-0.226, 0.52, 0.12])
  for (const y of [0.44, 0.6]) steel(object, new CylinderGeometry(0.009, 0.009, 0.05, 14), 0x9a9fa1, [0.238, y, 0.112])
  return object
}

/** 編んだ洗濯かごと、くしゃくしゃの洗濯物。原点は床。 */
export function createLaundryBasket(): Group {
  const matte = brush(0.7)
  // 編んだ洗濯かご。段ごとに、縦の芯を交互にまたぐ
  const basket = new Group()
  for (let row = 0; row < 14; row++) {
    const y = 0.014 + row * 0.021
    const loop = Array.from({ length: 56 }, (_, i): Vec3 => {
      const a = (i / 56) * Math.PI * 2
      const r = 0.19 + y * 0.14 + (i % 2 === row % 2 ? 0.0065 : -0.0065)
      return [Math.cos(a) * r, y, Math.sin(a) * r]
    })
    matte(basket, pipe(loop, 0.0112, 112, 5, true), new Color(0xb68a50).multiplyScalar(0.86 + (row % 3) * 0.08))
  }
  for (let i = 0; i < 28; i++) {
    const a = ((i + 0.25) / 28) * Math.PI * 2
    matte(basket, pipe([[Math.cos(a) * 0.19, 0, Math.sin(a) * 0.19], [Math.cos(a) * 0.211, 0.15, Math.sin(a) * 0.211], [Math.cos(a) * 0.232, 0.3, Math.sin(a) * 0.232]], 0.006, 3, 5), 0x8c6434)
  }
  matte(basket, new TorusGeometry(0.234, 0.0165, 10, 64), 0xa87c44, [0, 0.305, 0], [Math.PI / 2, 0, 0])
  matte(basket, new CylinderGeometry(0.215, 0.17, 0.28, 32), 0x2a2018, [0, 0.142, 0])
  // くしゃくしゃの洗濯物
  const relief = createRelief(86)
  const cloths = [[-0.09, 0.05, 0xd8d8d2, 0.135], [0.09, 0.05, 0x7088a8, 0.125], [0.01, -0.1, 0xc8b298, 0.13]] as const
  for (const [k, [x, z, tone, r]] of cloths.entries()) {
    const pile = new SphereGeometry(1, 44, 26)
    const position = pile.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      const [px, py, pz] = [position.getX(i), position.getY(i), position.getZ(i)]
      // 尾根の立った皺。ムラの絶対値を取ると、布の折れ目に見える
      const crease = 1 - Math.abs(relief(px * 2.6 + k * 5, pz * 2.6 + py * 2)) * 1.6
      const swell = r * (0.86 + 0.17 * crease + 0.07 * relief(px * 6 + k, pz * 6 - py * 5))
      position.setXYZ(i, px * swell, py * swell * 0.62, pz * swell)
    }
    pile.computeVertexNormals()
    matte(basket, pile, tone, [x, 0.285 + (k === 2 ? 0.02 : 0), z])
  }
  // 縁に掛かったタオル
  matte(basket, sheet(20, 26, [1, 1], 1, (u, v) => {
    const lean = -0.55 + (u - 0.5) * 0.5
    const over = 1 - v
    const r = over < 0.45 ? 0.13 + over * 0.27 : 0.2515 + 0.004 * relief(u * 7, over * 3)
    const y = over < 0.45 ? 0.325 + 0.012 * Math.sin((over / 0.45) * Math.PI) : 0.325 - (over - 0.45) * 0.3
    return [Math.sin(lean) * r + 0.004 * relief(u * 9, v * 5), y, Math.cos(lean) * r]
  }), (_, y) => new Color(y < 0.19 && y > 0.175 ? 0x6a86a8 : y < 0.215 && y > 0.205 ? 0x6a86a8 : 0xdadad4))
  return basket
}

/** 洗剤の容器。原点は底。 */
export function createDetergent(): Group {
  const gloss = brush(0.32)
  const name = createPicture(256, 271, 1, (ctx, w, h) => {
    ctx.fillStyle = '#eef2f0'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#245a90'
    label(ctx, h * 0.31, 900)
    for (const [i, line] of ['洗たく', '洗剤'].entries()) ctx.fillText(line, w / 2, h * 0.5 * (i + 0.54), w * 0.9)
  })
  const bottle = new Group()
  gloss(bottle, shell([[0, 0.002], [0.05, 0.002], [0.056, 0.01], [0.056, 0.15], [0.05, 0.178], [0.028, 0.196], [0.024, 0.2]], [1.15, 0.7], 3, 36), 0x2c6ca4)
  gloss(bottle, turned([[0.031, 0.198], [0.033, 0.202], [0.03, 0.246], [0.027, 0.25], [0, 0.25]], 28), 0xdadcda)
  addMesh(bottle, new PlaneGeometry(0.085, 0.09), new MeshStandardNodeMaterial({ map: name, roughness: 0.7, side: DoubleSide }), [0, 0.085, 0.0405])
  return bottle
}
