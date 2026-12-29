import { Color, DataUtils, HalfFloatType, HemisphereLight, LinearSRGBColorSpace, PerspectiveCamera, PointLight, RenderTarget, Scene, Vector3, WebGLCoordinateSystem, type WebGPURenderer } from 'three/webgpu'
import { QUALITY } from './broadcastConfig.ts'
import { clamp01, smooth, type SurfaceLibrary, type Vec3 } from './kit.ts'
import { createPedestrian, TURNING_PEDESTRIAN } from './models/people.ts'
import { createRandom } from './textures.ts'

/** 迷い猫のニュースに出す写真。cat は正しい写真、human は ANM-67 で映る写真。同じ部屋で撮ったものに見せる */
export interface PetPhotos {
  cat: HTMLCanvasElement
  human: HTMLCanvasElement
}

export const PHOTO_SIZE = { width: 448, height: 336 } as const

/** 猫は、頭の半幅をおよそ1とした大きさで作る。カメラは少し上から見下ろす */
const CAT = {
  eye: [0.35, 2.75, 8.8],
  target: [0.28, 1.02, 0],
  fov: 29,
  strokes: 22000,
  eyeAt: [0.385, 1.8, 0.93],
} as const

/** ANM-67 の人物の撮り方。四つん這いで、顔だけをこちらへ上げている */
const HUMAN = {
  eye: [0.06, 0.78, 0.82],
  target: [0.015, 0.565, 0],
  fov: 36,
  lean: 1.2,
  neck: -1.02,
  roll: 0.24,
  /** 絵の中で下げる量（px）。座布団の上に座らせる */
  drop: 44,
} as const

type Paint = CanvasRenderingContext2D

function createPhotoCanvas(): { canvas: HTMLCanvasElement; ctx: Paint } {
  const canvas = document.createElement('canvas')
  canvas.width = PHOTO_SIZE.width
  canvas.height = PHOTO_SIZE.height
  // 描いた後に画素を読むので、CPU で描く。GPU で描くと、読み戻しを0.7秒ほど待つ
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('写真用の Canvas を初期化できませんでした')
  return { canvas, ctx }
}

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const css = ([r, g, b]: Vec3, shade = 1, alpha = 1): string => `rgba(${Math.round(Math.min(r * shade, 255))}, ${Math.round(Math.min(g * shade, 255))}, ${Math.round(Math.min(b * shade, 255))}, ${alpha})`

/** 写真の背景。ふすまと柱の前の、畳と座布団。奥はピントが外れている */
function paintRoom(ctx: Paint): void {
  const { width, height } = PHOTO_SIZE
  const random = createRandom(41)
  const horizon = 118
  ctx.save()
  ctx.filter = 'blur(3px)'
  const wall = ctx.createLinearGradient(0, 0, 0, horizon)
  wall.addColorStop(0, '#8f8570')
  wall.addColorStop(1, '#a89d86')
  ctx.fillStyle = wall
  ctx.fillRect(-10, -10, width + 20, horizon + 12)
  ctx.fillStyle = '#5d4730'
  ctx.fillRect(292, -10, 22, horizon + 10)
  ctx.fillStyle = 'rgba(40, 30, 18, 0.35)'
  ctx.fillRect(314, -10, 7, horizon + 10)
  // ふすまの縁と引き手
  ctx.fillStyle = '#3b2c20'
  ctx.fillRect(92, -10, 6, horizon + 10)
  ctx.fillRect(-10, horizon - 8, width + 20, 11)
  ctx.beginPath()
  ctx.arc(74, 44, 8, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // 畳。目は奥へ細かくなる
  const floor = ctx.createLinearGradient(0, horizon, 0, height)
  floor.addColorStop(0, '#7d7650')
  floor.addColorStop(1, '#b1a672')
  ctx.fillStyle = floor
  ctx.fillRect(0, horizon + 2, width, height)
  for (let y = horizon + 3; y < height; y += 1 + ((y - horizon) / height) * 3) {
    ctx.fillStyle = `rgba(66, 60, 30, ${0.1 + random() * 0.14})`
    ctx.fillRect(0, y, width, 0.8)
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = random() < 0.5 ? 'rgba(225, 214, 160, 0.1)' : 'rgba(62, 54, 26, 0.1)'
      ctx.fillRect(random() * width, y, 8 + random() * 26, 1.2)
    }
  }
  // 畳の縁
  ctx.fillStyle = '#2f3a35'
  ctx.beginPath()
  ctx.moveTo(356, horizon + 2)
  ctx.lineTo(368, horizon + 2)
  ctx.lineTo(PHOTO_SIZE.width + 40, 250)
  ctx.lineTo(PHOTO_SIZE.width + 6, 250)
  ctx.fill()

  // 座布団
  ctx.save()
  ctx.filter = 'blur(5px)'
  ctx.fillStyle = 'rgba(28, 22, 10, 0.55)'
  ctx.beginPath()
  ctx.ellipse(226, 292, 212, 62, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  const cushion = ctx.createLinearGradient(0, 190, 0, 336)
  cushion.addColorStop(0, '#3f4f74')
  cushion.addColorStop(0.55, '#54658e')
  cushion.addColorStop(1, '#2c3856')
  ctx.fillStyle = cushion
  ctx.beginPath()
  ctx.moveTo(62, 214)
  ctx.quadraticCurveTo(226, 190, 390, 214)
  ctx.quadraticCurveTo(408, 260, 432, 312)
  ctx.quadraticCurveTo(226, 350, 20, 312)
  ctx.quadraticCurveTo(44, 262, 62, 214)
  ctx.fill()
  ctx.save()
  ctx.clip()
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = random() < 0.5 ? 'rgba(190, 204, 240, 0.09)' : 'rgba(8, 12, 30, 0.11)'
    ctx.fillRect(random() * width, 190 + random() * 150, 1.4 + random() * 3, 0.9)
  }
  ctx.restore()
}

/** 小さなカメラで撮った、フラッシュの写真らしさ。周りが落ち、粒子が乗り、隅に日付が入る */
function finishPhoto(ctx: Paint): void {
  const { width, height } = PHOTO_SIZE
  const vignette = ctx.createRadialGradient(width * 0.5, height * 0.48, 90, width * 0.5, height * 0.5, 300)
  vignette.addColorStop(0, 'rgba(12, 8, 2, 0)')
  vignette.addColorStop(1, 'rgba(12, 8, 2, 0.62)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, width, height)
  const random = createRandom(77)
  const image = ctx.getImageData(0, 0, width, height)
  for (let i = 0; i < image.data.length; i += 4) {
    const grain = (random() - 0.5) * 13
    for (let k = 0; k < 3; k++) image.data[i + k] += grain
  }
  ctx.putImageData(image, 0, 0)
}

/** 立体のムラ（-1〜1 ほど）。毛の柄の境目に使う */
const wobble = (x: number, y: number, z: number): number =>
  (Math.sin(x * 1.7 + Math.sin(y * 1.3 + 2) * 1.4) + Math.sin(y * 2.1 + Math.sin(z * 1.1) * 1.7 + 1) + Math.sin(z * 1.9 + Math.sin(x * 1.5 + 4) * 1.3)) / 3

/** Math.hypot は遅く、猫の形だけで1秒近くかかる */
const span = (x: number, y: number, z: number): number => Math.sqrt(x * x + y * y + z * z)

const ellipsoid = (p: Vector3, x: number, y: number, z: number, rx: number, ry: number, rz: number): number => {
  const k = span((p.x - x) / rx, (p.y - y) / ry, (p.z - z) / rz)
  return (k - 1) * Math.min(rx, ry, rz)
}

const capsule = (p: Vector3, a: Vec3, b: Vec3, ra: number, rb: number): number => {
  const [ax, ay, az] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const t = clamp01(((p.x - a[0]) * ax + (p.y - a[1]) * ay + (p.z - a[2]) * az) / (ax * ax + ay * ay + az * az))
  return span(p.x - a[0] - ax * t, p.y - a[1] - ay * t, p.z - a[2] - az * t) - (ra + (rb - ra) * t)
}

const blend = (a: number, b: number, k: number): number => {
  const h = clamp01(0.5 + (0.5 * (b - a)) / k)
  return b + (a - b) * h - k * h * (1 - h)
}

/** 耳。前後に薄い三角の板で、前の面が窪んでいる */
const ear = (p: Vector3): number => {
  const x = Math.abs(p.x)
  const flat = new Vector3(x, p.y, p.z * 2.1)
  const outer = capsule(flat, [0.6, 2.12, 0], [0.83, 2.82, -0.16], 0.42, 0.06)
  const hollow = ellipsoid(new Vector3(x, p.y, p.z), 0.68, 2.4, 0.28, 0.23, 0.4, 0.21)
  return Math.max(outer * 0.6, -hollow)
}

/** 香箱座りの猫の形。面までのおよその距離を返す */
function catShape(p: Vector3): number {
  const x = Math.abs(p.x)
  const m = new Vector3(x, p.y, p.z)
  // 胴・腰・胸
  let d = ellipsoid(p, 0.55, 0.55, -1.7, 1.75, 1.32, 2.1)
  d = blend(d, ellipsoid(p, 0.12, 0.35, -0.25, 1.22, 1.12, 1.05), 0.5)
  d = blend(d, ellipsoid(p, 0, 1.0, -0.12, 0.8, 0.75, 0.75), 0.3)
  // 折り畳んだ前足
  d = blend(d, ellipsoid(m, 0.42, -0.36, 0.72, 0.38, 0.3, 0.62), 0.14)
  // 頭・頬・額
  let head = ellipsoid(p, 0, 1.78, 0.18, 0.98, 0.82, 0.84)
  head = blend(head, ellipsoid(m, 0.5, 1.5, 0.42, 0.46, 0.4, 0.42), 0.22)
  // 目の窪み
  head = -blend(-head, ellipsoid(m, 0.4, 1.8, 1.13, 0.22, 0.17, 0.22), 0.14)
  // 鼻筋・口元・顎
  head = blend(head, capsule(p, [0, 1.98, 0.86], [0, 1.6, 1.13], 0.15, 0.1), 0.16)
  head = blend(head, ellipsoid(m, 0.15, 1.43, 1.0, 0.21, 0.165, 0.2), 0.08)
  head = blend(head, ellipsoid(p, 0, 1.27, 0.88, 0.2, 0.13, 0.18), 0.09)
  head = blend(head, ear(p), 0.1)
  d = blend(d, head, 0.12)
  // 体に沿わせた尾
  return blend(d, capsule(p, [2.0, -0.35, -0.6], [1.15, -0.5, 0.85], 0.27, 0.2), 0.12)
}

const COAT: Record<'white' | 'orange' | 'black' | 'ear', Vec3> = { white: [236, 229, 216], orange: [196, 126, 62], black: [52, 45, 42], ear: [206, 150, 134] }

/** 三毛の柄 */
function coatAt(p: Vector3): Vec3 {
  const n = wobble(p.x * 1.6 + 3, p.y * 1.6, p.z * 1.6)
  const fine = wobble(p.x * 7, p.y * 7 + 5, p.z * 7) * 0.07 + wobble(p.x * 19, p.y * 17, p.z * 19 + 2) * 0.03
  const tabby = 0.5 + 0.5 * Math.sin(p.x * 11 + p.y * 6 + n * 5 + fine * 9)
  const ginger = mix(COAT.orange, [152, 90, 42], tabby * 0.75)
  if (p.y > 1.15 && p.z > -0.62) {
    // 左は茶、右は黒。境目は頬へ向かって斜めに下り、額の真ん中から鼻筋へ白く抜ける
    const split = Math.abs(p.x + 0.05 + n * 0.12) - 0.04 - clamp01(2.55 - p.y) * 0.17 + fine
    const cheek = p.y + fine + n * 0.16 + Math.max(Math.abs(p.x) - 0.3, 0) * 0.42
    const black = p.x > 0 ? smooth(0, 0.08, split) * smooth(1.72, 1.86, cheek) : 0
    const orange = p.x <= 0 ? smooth(0, 0.08, split) * smooth(1.58, 1.74, cheek) : 0
    const base = mix(mix(COAT.white, ginger, orange), COAT.black, black)
    const hollow = ellipsoid(new Vector3(Math.abs(p.x), p.y, p.z), 0.68, 2.36, 0.24, 0.24, 0.42, 0.24)
    return mix(base, COAT.ear, smooth(0.05, 0, hollow) * smooth(2.12, 2.3, p.y))
  }
  // 背中は茶と黒のぶち、胸と足は白
  const back = smooth(0.2, 0.5, p.y * 0.55 - p.z * 0.55 + fine * 2 + n * 0.45)
  const patch = wobble(p.x * 1.1 + 1.5, p.y * 1.2 + 2, p.z * 1.1) + fine * 2
  const tail = smooth(1.0, 1.12, p.x + fine) * smooth(-0.02, -0.14, p.y)
  return mix(mix(COAT.white, ginger, back * smooth(-0.04, 0.06, patch)), COAT.black, Math.max(back * smooth(-0.1, -0.2, patch), tail))
}

/** 毛の流れ。顔は鼻先から外へ、体は後ろと下へ寝る */
function furFlow(p: Vector3, out: Vector3): Vector3 {
  if (p.y > 1.12 && p.z > -0.7) return out.set(p.x * 1.1, (p.y - 1.62) * 1.1 + 0.05, (p.z - 1.2) * 0.5)
  // 前足と尾は、先へ向かって寝る
  if (p.y < -0.12) return p.x > 1 ? out.set(-0.6, -0.1, 1) : out.set(0, -0.25, 1)
  return out.set(p.x * 0.35, -0.9, -0.35)
}

function paintCat(ctx: Paint): void {
  const { width, height } = PHOTO_SIZE
  const random = createRandom(9)
  const eye = new Vector3(...CAT.eye)
  const camera = new PerspectiveCamera(CAT.fov, width / height, 0.1, 50)
  camera.position.copy(eye)
  camera.lookAt(new Vector3(...CAT.target))
  camera.updateMatrixWorld()
  const project = (x: number, y: number, z: number): [number, number] => {
    const p = new Vector3(x, y, z).project(camera)
    return [(p.x * 0.5 + 0.5) * width, (0.5 - p.y * 0.5) * height]
  }

  /** 画素ごとの面の位置。step 画素おきに求める */
  const step = 3
  const [columns, rows] = [Math.ceil(width / step), Math.ceil(height / step)]
  const hits: (Vector3 | null)[] = []
  const ray = new Vector3()
  const p = new Vector3()
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      ray.set(((i * step) / width) * 2 - 1, 1 - ((j * step) / height) * 2, 0.5).unproject(camera).sub(eye).normalize()
      let travelled = 6
      let hit = false
      for (let k = 0; k < 40 && travelled < 12.5; k++) {
        const d = catShape(p.copy(eye).addScaledVector(ray, travelled))
        if (d < 0.012) {
          hit = true
          break
        }
        travelled += d * 0.85
      }
      hits.push(hit && p.y > -0.72 ? p.clone() : null)
    }
  }
  const normalAt = (at: Vector3, out: Vector3): Vector3 => {
    const e = 0.03
    const d = catShape(at)
    return out.set(catShape(p.copy(at).setX(at.x + e)) - d, catShape(p.copy(at).setY(at.y + e)) - d, catShape(p.copy(at).setZ(at.z + e)) - d).normalize()
  }

  // 座布団に落ちる影
  ctx.save()
  ctx.filter = 'blur(7px)'
  ctx.fillStyle = 'rgba(10, 12, 28, 0.7)'
  ctx.beginPath()
  const [shadowX, shadowY] = project(0.5, -0.7, 0.3)
  ctx.ellipse(shadowX, shadowY, 176, 30, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // 毛を1本ずつ、奥から手前へ重ねる。向きと柄は、面の位置ごとに1度だけ求める
  const flash = new Vector3(-0.12, 0.42, 1).normalize()
  const [flow, tip] = [new Vector3(), new Vector3()]
  const seeds = hits.flatMap((at) => (at ? [{ at, normal: normalAt(at, new Vector3()), coat: coatAt(at), depth: at.distanceTo(eye) }] : []))
  type Seed = (typeof seeds)[number]
  /** 画素の間を埋めるよう、少しずらして生やす */
  const strand = ({ at, normal, coat }: Seed, length: number, thickness: number, alpha: number, spread: number): void => {
    furFlow(at, flow).addScaledVector(normal, -flow.dot(normal)).normalize()
    const facing = Math.max(normal.dot(flash), 0)
    const shade = (0.36 + 0.7 * facing ** 0.8) * (0.88 + 0.12 * smooth(-0.6, 0.6, at.y)) * (0.86 + random() * 0.26)
    const [x, y] = project(at.x, at.y, at.z)
    const [x0, y0] = [x + (random() - 0.5) * spread, y + (random() - 0.5) * spread]
    tip.copy(at).addScaledVector(flow, length).addScaledVector(normal, length * 0.3)
    const [x1, y1] = project(tip.x, tip.y, tip.z)
    ctx.strokeStyle = css(coat, shade, alpha)
    ctx.lineWidth = thickness
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    const sway = (random() - 0.5) * 2.4
    ctx.quadraticCurveTo((x0 + x1 + x0 - x) / 2 + sway, (y0 + y1 + y0 - y) / 2 + sway * 0.5, x1 + x0 - x, y1 + y0 - y)
    ctx.stroke()
  }
  // 先に太い線で下地を作り、毛の隙間から背景が透けないようにする
  seeds.sort((a, b) => b.depth - a.depth)
  for (const seed of seeds) strand(seed, 0.03, 6.4, 1, 0)
  const strands = Array.from({ length: CAT.strokes }, () => seeds[Math.floor(random() * seeds.length)]).sort((a, b) => b.depth - a.depth)
  for (const seed of strands) {
    const { y, z } = seed.at
    const onEar = y > 2.3
    const onFace = y > 1.12 && z > 0
    const length = onEar ? 0.05 : onFace ? 0.06 : y < -0.12 ? 0.09 : 0.16
    strand(seed, length * (0.7 + random() * 0.7), onFace ? 0.8 : 1.05, 0.7, 3)
  }

  // 首輪と鈴
  const collar = Array.from({ length: 15 }, (_, i) => {
    const turn = -1.12 + (i / 14) * 2.24
    return project(Math.sin(turn) * 0.8, 0.99 - Math.cos(turn) * 0.15, -0.05 + Math.cos(turn) * 0.86)
  })
  const drawCollar = (color: string, thickness: number, dy: number): void => {
    ctx.strokeStyle = color
    ctx.lineWidth = thickness
    ctx.beginPath()
    for (const [i, [x, y]] of collar.entries()) if (i === 0) ctx.moveTo(x, y + dy)
    else ctx.lineTo(x, y + dy)
    ctx.stroke()
  }
  drawCollar('rgba(40, 12, 10, 0.55)', 11, 2.5)
  drawCollar('#a3191c', 8, 0)
  drawCollar('rgba(236, 96, 84, 0.55)', 2, -2)
  const [bellX, bellY] = project(0, 0.66, 0.98)
  const bell = ctx.createRadialGradient(bellX - 4, bellY - 5, 1, bellX, bellY, 13)
  bell.addColorStop(0, '#fff6cf')
  bell.addColorStop(0.35, '#dcae47')
  bell.addColorStop(1, '#6e4a14')
  ctx.fillStyle = bell
  ctx.beginPath()
  ctx.arc(bellX, bellY, 12, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#3c270a'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(bellX - 9, bellY + 2)
  ctx.lineTo(bellX + 9, bellY + 2)
  ctx.moveTo(bellX, bellY + 3)
  ctx.lineTo(bellX, bellY + 9)
  ctx.stroke()

  // 目。丸く開いた瞳と、フラッシュの映り込み
  for (const side of [-1, 1]) {
    const [x, y] = project(CAT.eyeAt[0] * side, CAT.eyeAt[1], CAT.eyeAt[2])
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(side * -0.16)
    const almond = (rx: number, ry: number): void => {
      ctx.beginPath()
      ctx.moveTo(-rx * side, ry * 0.28)
      ctx.bezierCurveTo(-rx * 0.6 * side, -ry * 1.25, rx * 0.6 * side, -ry * 1.3, rx * side, -ry * 0.12)
      ctx.bezierCurveTo(rx * 0.55 * side, ry * 1.25, -rx * 0.5 * side, ry * 1.25, -rx * side, ry * 0.28)
    }
    ctx.fillStyle = '#1d1410'
    almond(19, 16)
    ctx.fill()
    almond(16.6, 13.8)
    ctx.clip()
    const iris = ctx.createRadialGradient(0, 2, 3, 0, 0, 18)
    iris.addColorStop(0, '#d6c65c')
    iris.addColorStop(0.6, '#a9a43c')
    iris.addColorStop(1, '#4e5a22')
    ctx.fillStyle = iris
    ctx.fillRect(-24, -22, 48, 44)
    for (let i = 0; i < 90; i++) {
      const turn = random() * Math.PI * 2
      ctx.strokeStyle = random() < 0.5 ? 'rgba(240, 232, 150, 0.22)' : 'rgba(58, 62, 18, 0.24)'
      ctx.lineWidth = 0.7
      ctx.beginPath()
      ctx.moveTo(Math.cos(turn) * 6, Math.sin(turn) * 9)
      ctx.lineTo(Math.cos(turn) * 17, Math.sin(turn) * 17)
      ctx.stroke()
    }
    ctx.fillStyle = '#080707'
    ctx.beginPath()
    ctx.ellipse(0, 0, 7.6, 11.6, 0, 0, Math.PI * 2)
    ctx.fill()
    const lid = ctx.createLinearGradient(0, -16, 0, -3)
    lid.addColorStop(0, 'rgba(10, 6, 2, 0.75)')
    lid.addColorStop(1, 'rgba(10, 6, 2, 0)')
    ctx.fillStyle = lid
    ctx.fillRect(-24, -20, 48, 18)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)'
    ctx.beginPath()
    ctx.arc(-3.6, -5, 2.6, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // 鼻と口
  const [noseX, noseY] = project(0, 1.6, 1.24)
  const nose = ctx.createLinearGradient(0, noseY - 6, 0, noseY + 7)
  nose.addColorStop(0, '#e2a497')
  nose.addColorStop(1, '#a9655c')
  ctx.fillStyle = nose
  ctx.beginPath()
  ctx.moveTo(noseX - 9.5, noseY - 4)
  ctx.quadraticCurveTo(noseX, noseY - 8, noseX + 9.5, noseY - 4)
  ctx.quadraticCurveTo(noseX + 6, noseY + 4, noseX, noseY + 7)
  ctx.quadraticCurveTo(noseX - 6, noseY + 4, noseX - 9.5, noseY - 4)
  ctx.fill()
  ctx.fillStyle = 'rgba(70, 26, 22, 0.75)'
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.ellipse(noseX + side * 5, noseY + 0.4, 1.9, 1.1, side * 0.5, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.strokeStyle = 'rgba(88, 52, 44, 0.8)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(noseX, noseY + 7)
  ctx.lineTo(noseX, noseY + 14)
  for (const side of [-1, 1]) {
    ctx.moveTo(noseX, noseY + 14)
    ctx.quadraticCurveTo(noseX + side * 8, noseY + 21, noseX + side * 18, noseY + 15)
  }
  ctx.stroke()
  // ひげ
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const [x, y] = [noseX + side * (15 + (i % 3) * 3), noseY + 6 + Math.floor(i / 2) * 3.4]
      const reach = 58 + random() * 26
      const slope = -10 + i * 6 + random() * 4
      ctx.strokeStyle = `rgba(255, 253, 246, ${0.62 + random() * 0.25})`
      ctx.lineWidth = 0.95
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.quadraticCurveTo(x + side * reach * 0.55, y + slope * 0.35 - 5, x + side * reach, y + slope)
      ctx.stroke()
    }
  }
}

/** ANM-67 の写真を撮る用意。compile は現像の前に済ませる */
export interface HumanPhoto {
  /** シェーダーを、ほかの現場と並行して作る */
  compile(): Promise<void>
  develop(): Promise<HTMLCanvasElement>
}

/** 振り向く男（ANM-07）を、猫と同じ座布団に座らせて1枚だけ撮る舞台。人物の .glb を読み込んだ後に呼ぶ。 */
export function stageHumanPhoto(renderer: WebGPURenderer, library: SurfaceLibrary): HumanPhoto {
  const { width, height } = PHOTO_SIZE
  const scene = new Scene()
  const { object, head, turnHead, stand } = createPedestrian(library, TURNING_PEDESTRIAN)
  stand()
  turnHead(0)
  head.setExpression({ blink: 0, mouth: 0.12, warp: 0, gaze: 0.35, gazeY: 1.7 })
  head.group.rotation.set(HUMAN.neck, 0, HUMAN.roll)
  object.rotation.x = HUMAN.lean
  object.updateMatrixWorld(true)
  // 倒した体を、顔が原点の真上へ来るまで動かす
  const face = head.group.getWorldPosition(new Vector3())
  object.position.set(-face.x, 0.62 - face.y, -face.z)
  scene.add(object)
  const camera = new PerspectiveCamera(HUMAN.fov, width / height, 0.05, 20)
  camera.position.set(...HUMAN.eye)
  camera.lookAt(...HUMAN.target)
  // 撮った後に絵をずらすと、頭の上が枠で切れる
  camera.setViewOffset(width, height, 0, -HUMAN.drop, width, height)
  const flash = new PointLight(0xfff4e6, 4.2, 0, 2)
  flash.position.copy(camera.position).add(new Vector3(-0.06, 0.12, 0))
  scene.add(flash, new HemisphereLight(0xfff0d8, 0x7a6c50, 0.9))

  // 色空間を番組の撮影先と揃えないと、並行して作ったシェーダーが描くときに作り直しになる
  const target = new RenderTarget(width, height, { type: HalfFloatType, samples: QUALITY.msaa, colorSpace: LinearSRGBColorSpace })
  return {
    compile() {
      renderer.setRenderTarget(target)
      const done = renderer.compileAsync(scene, camera)
      renderer.setRenderTarget(null)
      return done
    },
    async develop() {
      const figure = await shoot(renderer, scene, camera, target)
      target.dispose()
      return composeHuman(figure)
    },
  }
}

/** 舞台を1枚撮り、写真の階調にする。背景は透明 */
async function shoot(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, target: RenderTarget): Promise<HTMLCanvasElement> {
  const { width, height } = PHOTO_SIZE
  const former = renderer.getClearColor(new Color())
  const formerAlpha = renderer.getClearAlpha()
  renderer.setClearColor(0x000000, 0)
  renderer.setRenderTarget(target)
  renderer.render(scene, camera)
  renderer.setRenderTarget(null)
  renderer.setClearColor(former, formerAlpha)
  const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height)

  const { canvas, ctx } = createPhotoCanvas()
  const image = ctx.createImageData(width, height)
  const read = (i: number): number => (pixels instanceof Uint16Array ? DataUtils.fromHalfFloat(pixels[i]) : pixels[i])
  const bottomUp = renderer.coordinateSystem === WebGLCoordinateSystem
  for (let y = 0; y < height; y++) {
    const row = bottomUp ? height - 1 - y : y
    for (let x = 0; x < width; x++) {
      const [from, to] = [(row * width + x) * 4, (y * width + x) * 4]
      const alpha = clamp01(read(from + 3))
      if (alpha === 0) continue
      for (let k = 0; k < 3; k++) {
        const light = Math.max(read(from + k), 0) / alpha
        // 明るい所をなだらかに抑え、写真の階調にする
        image.data[to + k] = 255 * clamp01((light * (1 + light * 0.18)) / (1 + light * 0.75)) ** (1 / 2.2)
      }
      image.data[to + 3] = alpha * 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

/** 猫の写真を描く。 */
export function createCatPhoto(): HTMLCanvasElement {
  const { canvas, ctx } = createPhotoCanvas()
  paintRoom(ctx)
  paintCat(ctx)
  finishPhoto(ctx)
  return canvas
}

/** 猫と同じ座布団に、撮った人物を重ねる。 */
function composeHuman(figure: HTMLCanvasElement): HTMLCanvasElement {
  const { canvas, ctx } = createPhotoCanvas()
  paintRoom(ctx)
  ctx.save()
  ctx.filter = 'blur(9px)'
  ctx.globalAlpha = 0.6
  ctx.fillStyle = '#0a0c1c'
  ctx.beginPath()
  ctx.ellipse(224, 300, 190, 34, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.drawImage(figure, 0, 0)
  finishPhoto(ctx)
  return canvas
}
