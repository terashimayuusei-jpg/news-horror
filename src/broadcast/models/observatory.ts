import { BackSide, CylinderGeometry, Group, MeshBasicNodeMaterial, type MeshStandardNodeMaterial, type Node, PlaneGeometry, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { mix, positionLocal, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl'
import { pipe, roundedBox, turned } from '../../scene/shapes.ts'
import { addMesh, glow, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, type Ctx, type Random } from '../textures.ts'
import { brush } from './props.ts'
import type { SkyEye } from './skyEye.ts'
import { addRod } from './street.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** ドームの半径・壁の高さ・開いた天窓の幅の半分（m） */
export const DOME = { radius: 4, wall: 1.7, slit: 0.78 } as const

/** 星を1つ描く。明るい星は、にじんだ光を持つ。 */
function paintStar(ctx: Ctx, x: number, y: number, r: number, tint: string): void {
  const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 5)
  halo.addColorStop(0, `rgba(${tint}, 0.95)`)
  halo.addColorStop(0.16, `rgba(${tint}, 0.75)`)
  halo.addColorStop(0.32, `rgba(${tint}, 0.16)`)
  halo.addColorStop(1, `rgba(${tint}, 0)`)
  ctx.fillStyle = halo
  ctx.fillRect(x - r * 5, y - r * 5, r * 10, r * 10)
}

const STAR_TINTS = ['214, 226, 255', '255, 244, 224', '184, 206, 255', '255, 220, 184'] as const

function scatter(ctx: Ctx, w: number, h: number, random: Random, count: number, size: number): void {
  for (let i = 0; i < count; i++) paintStar(ctx, random() * w, random() * h, size * (0.35 + random() ** 6 * 1.9), STAR_TINTS[Math.floor(random() * STAR_TINTS.length)])
}

/** 天窓の向こうの夜空。冬の星座と、淡い天の川。 */
function paintNight(ctx: Ctx, w: number, h: number, random: Random): void {
  const base = ctx.createLinearGradient(0, 0, 0, h)
  base.addColorStop(0, '#0a1226')
  base.addColorStop(1, '#1b2742')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 90; i++) {
    const t = random()
    const [x, y, r] = [w * (0.1 + t * 0.9) + (random() - 0.5) * 90, h * (0.95 - t * 0.9) + (random() - 0.5) * 120, 40 + random() * 90]
    const cloud = ctx.createRadialGradient(x, y, 0, x, y, r)
    cloud.addColorStop(0, 'rgba(120, 136, 176, 0.07)')
    cloud.addColorStop(1, 'rgba(120, 136, 176, 0)')
    ctx.fillStyle = cloud
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  scatter(ctx, w, h, random, 760, 1.5)
  // オリオン座
  for (const [x, y, r, tint] of [[-0.11, -0.19, 4.4, 3], [0.09, -0.17, 3.2, 2], [-0.03, 0, 3, 0], [0.005, -0.012, 3.1, 0], [0.04, -0.024, 3, 0], [-0.08, 0.2, 3, 2], [0.12, 0.17, 4.6, 0]] as const) paintStar(ctx, w * (0.5 + x), h * (0.44 + y), r, STAR_TINTS[tint])
}

/** 望遠鏡が捉えた、すばる。青い星の周りに、淡いガスが筋になって光る。 */
function paintCluster(ctx: Ctx, w: number, h: number, random: Random): void {
  ctx.fillStyle = '#04060c'
  ctx.fillRect(0, 0, w, h)
  scatter(ctx, w, h, random, 460, 1.3)
  const members = [[0.47, 0.5, 8], [0.63, 0.55, 6.6], [0.37, 0.36, 6.4], [0.34, 0.52, 6], [0.45, 0.3, 5.4], [0.3, 0.42, 5.2], [0.65, 0.47, 4.2], [0.41, 0.63, 3.4], [0.54, 0.4, 3], [0.56, 0.66, 2.6], [0.25, 0.6, 2.4], [0.74, 0.36, 2.6]] as const
  for (const [x, y, r] of members) {
    const gas = ctx.createRadialGradient(x * w, y * h, 0, x * w, y * h, r * 15)
    gas.addColorStop(0, 'rgba(92, 132, 226, 0.34)')
    gas.addColorStop(0.5, 'rgba(66, 100, 196, 0.12)')
    gas.addColorStop(1, 'rgba(50, 80, 170, 0)')
    ctx.fillStyle = gas
    ctx.fillRect(0, 0, w, h)
    ctx.lineWidth = 1.6
    for (let i = 0; i < r * 9; i++) {
      const [dx, dy] = [(random() - 0.5) * r * 17, (random() - 0.5) * r * 14]
      ctx.strokeStyle = `rgba(128, 164, 240, ${0.05 * (1 - Math.hypot(dx, dy) / (r * 13))})`
      ctx.beginPath()
      ctx.moveTo(x * w + dx, y * h + dy)
      ctx.lineTo(x * w + dx + 34, y * h + dy - 15)
      ctx.stroke()
    }
  }
  for (const [x, y, r] of members) paintStar(ctx, x * w, y * h, r, '196, 214, 255')
}

/** 映像の周りの、撮影ソフトの表示。時刻は書かない。 */
function paintReadout(ctx: Ctx, w: number, h: number): void {
  ctx.fillStyle = '#12161c'
  ctx.fillRect(0, 0, w, h * 0.085)
  ctx.fillRect(0, h * 0.925, w, h * 0.075)
  ctx.textBaseline = 'middle'
  const write = (text: string, x: number, y: number, size: number, ink: string, align: CanvasTextAlign = 'left'): void => {
    ctx.fillStyle = ink
    ctx.textAlign = align
    ctx.font = `700 ${size}px ${JP_FONT}`
    ctx.fillText(text, x, y)
  }
  write('観測映像　すばる（M45）', w * 0.03, h * 0.044, h * 0.043, '#b4bcc4')
  write('口径50cm 反射望遠鏡', w * 0.97, h * 0.044, h * 0.036, '#7c868e', 'right')
  write('● 追尾中', w * 0.03, h * 0.963, h * 0.037, '#7fb48c')
  write('拡大 80倍', w * 0.97, h * 0.963, h * 0.036, '#7c868e', 'right')
}

export interface StarViews {
  /** 天窓の外の空。1枚の大きな板に貼る */
  sky: MeshBasicNodeMaterial
  /** 望遠鏡の映像を映した画面 */
  monitor: MeshBasicNodeMaterial
}

/** 望遠鏡の映像の中で、目の開く位置（画面の左下を原点にした割合）と、目頭から目尻までの半分（画面の高さを 1 とした長さ） */
export const MONITOR_EYE = { at: [0.76, 0.32], half: 0.19 } as const

/** 空と、望遠鏡の映像。どちらにも、同じ目が開く。skyEyeAt は、空の板の上での目の中心（X, Y）と、目頭から目尻までの半分（m）。 */
export function createStarViews(eye: SkyEye, skyEyeAt: Vec3): StarViews {
  const plain = (node: Node<'vec3'>): MeshBasicNodeMaterial => {
    const material = new MeshBasicNodeMaterial({ fog: false })
    material.colorNode = node
    return material
  }
  const night = texture(createPicture(1536, 1536, 45, paintNight)).rgb.mul(1.5)
  const [x, y, half] = skyEyeAt
  const sky = plain(eye.over(positionLocal.xy.sub(vec2(x, y)).div(half), night))
  const [w, h] = [1024, 640]
  const stars = texture(createPicture(w, h, 46, paintCluster)).rgb
  const readout = texture(createPicture(w, h, 47, (ctx) => paintReadout(ctx, w, h))).rgb
  const at = uv()
  const framed = smoothstep(0.0745, 0.0755, at.y).mul(smoothstep(0.9155, 0.9145, at.y))
  const field = eye.over(at.sub(vec2(...MONITOR_EYE.at)).mul(vec2(w / h, 1)).div(MONITOR_EYE.half), stars.mul(1.15))
  // 周辺がわずかに暗い、望遠鏡の視野
  const vignette = at.sub(0.5).length().mul(1.05).pow(2.4).oneMinus()
  return { sky, monitor: plain(mix(readout, field.mul(vignette), framed).mul(vec3(1.05, 1.05, 1.1))) }
}

/** 開いた天窓のある、丸いドームの内側。天窓は -Z の低い空から頭の上まで開いている。原点は床の中央。 */
export function createDome(library: SurfaceLibrary): Group {
  const dome = new Group()
  const { radius, wall, slit } = DOME
  const inner = (source: MeshStandardNodeMaterial): MeshStandardNodeMaterial => {
    const material = source.clone()
    material.side = BackSide
    return material
  }
  const shell = inner(library.material('paintedMetal', 0x8e969c, 0.2))
  const half = Math.PI / 2 - Math.asin(slit / radius)
  // 極を左右に向けた球なので、天窓は同じ幅のまま天頂へ続く
  const part = (phi: readonly [number, number], theta: readonly [number, number]): void => {
    const [columns, rows] = [Math.ceil((phi[1] - phi[0]) * 20), Math.ceil((theta[1] - theta[0]) * 16)]
    addMesh(dome, new SphereGeometry(radius, columns, rows, phi[0], phi[1] - phi[0], theta[0], theta[1] - theta[0]).rotateZ(Math.PI / 2), shell, [0, wall, 0]).castShadow = false
  }
  const [back, front] = [Math.PI / 2, (Math.PI * 3) / 2]
  part([back, front], [0, half])
  part([back, front], [Math.PI - half, Math.PI])
  part([back, Math.PI - 0.2], [half, Math.PI - half])
  part([front - 0.12, front], [half, Math.PI - half])
  addMesh(dome, new CylinderGeometry(radius, radius, wall, 64, 1, true), inner(library.material('interior', 0x9c978c)), [0, wall / 2, 0]).castShadow = false
  addMesh(dome, new CylinderGeometry(radius, radius, 0.06, 64), library.material('carpet', 0x4a5058), [0, -0.03, 0])

  // 天窓の縁の梁と、扉を動かす鎖・ドームの骨・回転する裾の輪
  const steel = library.material('paintedMetal', 0x6c757c, 0.5)
  for (const s of [-1, 1]) {
    const arc = Math.sqrt(radius ** 2 - slit ** 2) - 0.05
    addMesh(dome, new TorusGeometry(arc, 0.055, 4, 48, Math.PI * 0.62), steel, [s * (slit + 0.02), wall, 0], [0, Math.PI / 2, 0]).castShadow = false
    for (const x of [1.7, 2.7, 3.5]) addMesh(dome, new TorusGeometry(Math.sqrt(radius ** 2 - x ** 2) - 0.03, 0.022, 4, 48, Math.PI), steel, [s * x, wall, 0], [0, Math.PI / 2, 0]).castShadow = false
  }
  for (const y of [0.04, 0.16]) addMesh(dome, new TorusGeometry(radius - 0.05, 0.045, 5, 72), steel, [0, wall + y, 0], [Math.PI / 2, 0, 0]).castShadow = false
  const motor = library.material('paintedMetal', 0x3c4a58, 0.3)
  for (const a of [-2.3, -0.75, 0.9]) {
    addMesh(dome, roundedBox([0.3, 0.24, 0.2], 0.02), motor, [Math.sin(a) * 3.8, wall - 0.12, Math.cos(a) * 3.8], [0, a, 0])
    addMesh(dome, new CylinderGeometry(0.07, 0.07, 0.16, 20), steel, [Math.sin(a) * 3.72, wall + 0.02, Math.cos(a) * 3.72], [0, a, 0])
  }
  return dome
}

/** 口径50cmの反射望遠鏡。二股の腕に載り、-Z の空を向く。原点は床。lift は鏡筒の傾き（ラジアン。0 で真上）。 */
export function createReflector(library: SurfaceLibrary, lift: number): Group {
  const telescope = new Group()
  const [white, navy, dark] = [library.material('paintedMetal', 0xa9b0b4, 0.1), library.material('paintedMetal', 0x2c4468, 0.2), library.material('paintedMetal', 0x25292d, 0.5)]
  addMesh(telescope, turned([[0, 0.05], [0.5, 0.05], [0.52, 0.04], [0.52, 0]], 40), dark)
  addMesh(telescope, turned([[0.36, 0.05], [0.33, 0.1], [0.27, 0.6], [0.27, 0.78], [0.4, 0.82], [0.42, 0.86], [0.42, 0.95], [0, 0.96]], 40), navy)
  for (let i = 0; i < 10; i++) addMesh(telescope, new CylinderGeometry(0.018, 0.018, 0.03, 6), white, [Math.cos(i * 0.628) * 0.45, 0.06, Math.sin(i * 0.628) * 0.45])
  const pivot = 1.62
  for (const s of [-1, 1]) {
    addMesh(telescope, roundedBox([0.1, 0.86, 0.3], 0.025), navy, [s * 0.4, 1.3, 0])
    addMesh(telescope, new CylinderGeometry(0.13, 0.13, 0.13, 32).rotateZ(Math.PI / 2), white, [s * 0.4, pivot, 0])
    addMesh(telescope, new CylinderGeometry(0.06, 0.06, 0.16, 6).rotateZ(Math.PI / 2), dark, [s * 0.4, pivot, 0])
  }
  addMesh(telescope, roundedBox([0.9, 0.12, 0.34], 0.025), navy, [0, 0.98, 0])

  // 主鏡の入った筒・8本の細い柱・副鏡の輪
  const tube = new Group()
  tube.position.y = pivot
  tube.rotation.x = -lift
  addMesh(tube, turned([[0, -0.52], [0.24, -0.52], [0.3, -0.48], [0.31, -0.46], [0.31, 0.18], [0.325, 0.19], [0.325, 0.23], [0.295, 0.23], [0.295, 0.1], [0, 0.1]], 48), white)
  for (const y of [-0.36, 0.06]) addMesh(tube, new TorusGeometry(0.312, 0.012, 6, 48), dark, [0, y, 0], [Math.PI / 2, 0, 0])
  for (let i = 0; i < 8; i++) {
    const [a, b] = [Math.floor(i / 2) * (Math.PI / 2) + Math.PI / 4, Math.floor((i + 1) / 2) * (Math.PI / 2)]
    addRod(tube, [Math.cos(a) * 0.3, 0.22, Math.sin(a) * 0.3], [Math.cos(b) * 0.29, 1.12, Math.sin(b) * 0.29], 0.012, dark)
  }
  addMesh(tube, turned([[0.275, 1.1], [0.305, 1.1], [0.305, 1.34], [0.275, 1.34], [0.275, 1.1]], 48), white)
  addMesh(tube, new CylinderGeometry(0.075, 0.075, 0.13, 28), dark, [0, 1.2, 0])
  for (let i = 0; i < 4; i++) addMesh(tube, worldBox(0.21, 0.05, 0.004), dark, [Math.cos(i * 1.571) * 0.175, 1.2, Math.sin(i * 1.571) * 0.175], [0, -i * 1.571, 0])
  // 案内用の小さな望遠鏡と、後ろの観測装置・配線
  addMesh(tube, turned([[0, -0.34], [0.03, -0.34], [0.03, -0.2], [0.05, -0.18], [0.05, 0.42], [0.064, 0.44], [0.064, 0.58], [0.056, 0.58], [0.05, 0.46], [0, 0.46]], 28), white, [0.2, 0, 0.32])
  for (const y of [-0.08, 0.14]) addMesh(tube, roundedBox([0.05, 0.03, 0.1], 0.006), dark, [0.19, y, 0.27], [0, 0.55, 0])
  addMesh(tube, roundedBox([0.2, 0.16, 0.2], 0.015), dark, [0, -0.6, 0])
  addMesh(tube, new CylinderGeometry(0.05, 0.05, 0.12, 24), white, [0, -0.73, 0])
  telescope.add(tube)
  const tail: Vec3 = [0, pivot - 0.68 * Math.cos(lift), 0.68 * Math.sin(lift)]
  addMesh(telescope, pipe([tail, [0.1, tail[1] - 0.24, tail[2] + 0.12], [0.24, 0.5, 0.5], [0.28, 0.06, 0.42]], 0.014, 28, 7), dark)
  return telescope
}

/** 画面の大きさ（m）と、机の上での中心 */
export const STAR_MONITOR = { size: [0.8, 0.5], at: [-0.42, 1.14, -0.12] } as const

/** 望遠鏡の映像を見る机。画面は +Z を向く。原点は、机の中央の床。 */
export function createObservingDesk(library: SurfaceLibrary, picture: MeshBasicNodeMaterial): Group {
  const desk = new Group()
  const [steel, black] = [library.material('paintedMetal', 0x70787e, 0.5), library.material('paintedMetal', 0x1f2326, 0.3)]
  addMesh(desk, roundedBox([1.9, 0.035, 0.72], 0.008, 0.9), library.material('wood', 0x7d654c), [0, 0.735, 0])
  for (const s of [-1, 1]) {
    addMesh(desk, roundedBox([0.04, 0.72, 0.62], 0.008), steel, [s * 0.88, 0.36, 0])
  }
  addMesh(desk, worldBox(1.72, 0.4, 0.02), steel, [0, 0.52, -0.3])
  const { size: [w, h], at } = STAR_MONITOR
  addMesh(desk, roundedBox([w + 0.03, h + 0.03, 0.03], 0.008), black, [at[0], at[1], at[2] - 0.018])
  addMesh(desk, new PlaneGeometry(w, h), picture, [at[0], at[1], at[2]]).castShadow = false
  addMesh(desk, roundedBox([0.06, 0.2, 0.03], 0.006), black, [at[0], 0.84, at[2] - 0.05])
  addMesh(desk, roundedBox([0.3, 0.014, 0.2], 0.005), black, [at[0], 0.76, at[2] - 0.02])
  // 制御盤・キーボード・記録の帳面・赤い手元灯
  addMesh(desk, roundedBox([0.44, 0.3, 0.26], 0.012), steel, [0.52, 0.905, -0.16])
  const paint = brush(0.6)
  for (let i = 0; i < 8; i++) paint(desk, new CylinderGeometry(0.014, 0.014, 0.012, 14).rotateX(Math.PI / 2), i % 3 === 0 ? 0x8c3024 : 0x9aa0a4, [0.36 + (i % 4) * 0.05, 0.98 - Math.floor(i / 4) * 0.06, -0.026])
  for (let i = 0; i < 3; i++) paint(desk, roundedBox([0.07, 0.045, 0.006], 0.002), 0x14181a, [0.61, 1 - i * 0.065, -0.028])
  for (const [x, y] of [[0.6, 1], [0.62, 0.935], [0.61, 0.87]] as const) addMesh(desk, new PlaneGeometry(0.05, 0.026), glow(0x7fd0a0, 0.35), [x, y, -0.024]).castShadow = false
  paint(desk, roundedBox([0.44, 0.02, 0.15], 0.005), 0x24282b, [at[0], 0.763, 0.18])
  for (let i = 0; i < 48; i++) paint(desk, roundedBox([0.027, 0.008, 0.025], 0.002), 0x4a5054, [at[0] - 0.19 + (i % 12) * 0.0345, 0.776, 0.13 + Math.floor(i / 12) * 0.033])
  paint(desk, roundedBox([0.24, 0.012, 0.33], 0.003), 0x8f8a78, [0.2, 0.759, 0.14], [0, -0.16, 0])
  paint(desk, roundedBox([0.225, 0.004, 0.315], 0.001), 0xa8a496, [0.2, 0.767, 0.14], [0, -0.16, 0])
  for (let i = 0; i < 9; i++) paint(desk, worldBox(0.15 - (i % 3) * 0.02, 0.0006, 0.002), 0x5a5c60, [0.19 + i * 0.0045, 0.7695, 0.03 + i * 0.026], [0, -0.16, 0])
  paint(desk, turned([[0, 0.753], [0.037, 0.753], [0.039, 0.76], [0.039, 0.84], [0.035, 0.84], [0.034, 0.83], [0, 0.828]], 24), 0x3d5a78, [0.72, 0, 0.16])
  paint(desk, pipe([[0.758, 0.82, 0.16], [0.785, 0.81, 0.16], [0.785, 0.78, 0.16], [0.758, 0.77, 0.16]], 0.005, 12, 7), 0x3d5a78)
  return desk
}
