import { Color, CylinderGeometry, Group, PlaneGeometry, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { texture, uniform, uv, vec2 } from 'three/tsl'
import { createRelief, pipe, roundedBox, sheet, shell, turned } from '../../scene/shapes.ts'
import { addMesh, glow, type SurfaceLibrary, worldBox } from '../kit.ts'
import { createPicture } from '../textures.ts'
import { brush } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 集合住宅の洗面所。洗面台・すりガラスの窓・棚・排水の受け皿。奥の壁は z = 0、部屋の側が +Z で、原点は床。 */
export function createWashroom(library: SurfaceLibrary): Group {
  const room = new Group()
  const [matte, resin, steel] = [brush(0.85), brush(0.38), brush(0.28, 0.6)]
  addMesh(room, worldBox(5, 0.1, 5, 1.4), library.material('wood', 0x9c8262), [0, -0.05, 2.2])
  const wall = library.material('interior', 0xa09c90)
  addMesh(room, worldBox(5, 2.5, 0.1, 2.4), wall, [0, 1.25, -0.05])
  for (const s of [-1, 1]) addMesh(room, worldBox(0.1, 2.5, 5, 2.4), wall, [s * 1.62, 1.25, 2.2])
  addMesh(room, worldBox(5, 0.06, 5, 2.4), library.material('interior', 0x8b887e), [0, 2.48, 2.2]).castShadow = false
  matte(room, worldBox(3.2, 0.08, 0.014), 0x8c877a, [0, 0.04, 0.007])
  // 洗濯機の排水の受け皿と、壁の蛇口・ホース
  resin(room, roundedBox([0.72, 0.045, 0.68], 0.018), 0x9da19e, [0.45, 0.0225, 0.42])
  steel(room, new CylinderGeometry(0.024, 0.024, 0.012, 20).rotateX(Math.PI / 2), 0x9a9fa1, [0.62, 1.22, 0.006])
  steel(room, pipe([[0.62, 1.22, 0.01], [0.62, 1.22, 0.06], [0.62, 1.2, 0.075], [0.62, 1.16, 0.075]], 0.011, 16, 10), 0x9a9fa1)
  steel(room, roundedBox([0.05, 0.014, 0.014], 0.004), 0x9a9fa1, [0.62, 1.245, 0.045])
  matte(room, pipe([[0.62, 1.17, 0.075], [0.62, 1.08, 0.08], [0.66, 1.02, 0.07], [0.7, 0.96, 0.08]], 0.011, 20, 8), 0x7e8486)
  // 洗面台。扉の付いた台と、鉢・蛇口・曇り止めの三面鏡の代わりの収納
  const wood = library.material('wood', 0xb8a68c)
  addMesh(room, roundedBox([0.74, 0.74, 0.48], 0.008, 1, true), wood, [-0.78, 0.39, 0.24])
  for (const s of [-1, 1]) {
    addMesh(room, roundedBox([0.355, 0.68, 0.016], 0.005, 1, true), wood, [-0.78 + s * 0.181, 0.4, 0.489])
    steel(room, pipe([[-0.78 + s * 0.04, 0.55, 0.498], [-0.78 + s * 0.04, 0.55, 0.52], [-0.78 + s * 0.04, 0.66, 0.52], [-0.78 + s * 0.04, 0.66, 0.498]], 0.0045, 16, 8), 0x9a9fa1)
  }
  resin(room, shell([[0.1, 0.0], [0.33, 0.0], [0.34, 0.012], [0.34, 0.06], [0.33, 0.072], [0.29, 0.066], [0.24, 0.02], [0.1, -0.03], [0, -0.035]], [1.1, 0.74], 5, 56), 0xa9aeac, [-0.78, 0.765, 0.25])
  steel(room, pipe([[-0.78, 0.82, 0.05], [-0.78, 0.95, 0.05], [-0.78, 0.985, 0.08], [-0.78, 0.985, 0.18], [-0.78, 0.96, 0.2]], 0.0125, 28, 12), 0xa2a7a9)
  steel(room, roundedBox([0.018, 0.012, 0.08], 0.005), 0xa2a7a9, [-0.78, 1.012, 0.06], [-0.2, 0, 0])
  addMesh(room, roundedBox([0.72, 0.74, 0.13], 0.008, 1, true), wood, [-0.78, 1.52, 0.065])
  for (const s of [-1, 1]) {
    addMesh(room, roundedBox([0.35, 0.72, 0.014], 0.005, 1, true), wood, [-0.78 + s * 0.179, 1.52, 0.138])
    steel(room, new SphereGeometry(0.009, 12, 10), 0x9a9fa1, [-0.78 + s * 0.026, 1.24, 0.152])
  }
  addMesh(room, roundedBox([0.62, 0.04, 0.07], 0.012), glow(0xffe8c8, 1.1), [-0.78, 1.95, 0.08]).castShadow = false
  // 鉢の縁の、歯ブラシ・石けん・手拭きの輪
  resin(room, turned([[0, 0.003], [0.034, 0], [0.037, 0.09], [0.034, 0.09], [0.031, 0.006], [0, 0.006]], 28), 0x6c8a94, [-1.03, 0.838, 0.13])
  for (const [i, tone] of [0x4a7aa0, 0xa85a4a].entries()) {
    resin(room, pipe([[-1.03 + i * 0.012, 0.845, 0.12 + i * 0.02], [-1.035 + i * 0.03, 0.96, 0.12 + i * 0.016], [-1.045 + i * 0.045, 1.02, 0.115 + i * 0.016]], 0.004, 12, 7), tone)
    matte(room, roundedBox([0.011, 0.026, 0.011], 0.003), 0xa9aca8, [-1.043 + i * 0.043, 1.012, 0.122 + i * 0.016])
  }
  resin(room, turned([[0, 0], [0.03, 0], [0.034, 0.008], [0.034, 0.1], [0.016, 0.12], [0.014, 0.14], [0, 0.141]], 24), 0x9c8a5c, [-0.53, 0.838, 0.12])
  // 窓。すりガラスで、外は暗い
  const frame = library.material('paintedMetal', 0x8b9092, 0.5)
  const frosted = createPicture(256, 256, 840, (ctx, w, h, random) => {
    const night = ctx.createLinearGradient(0, 0, 0, h)
    night.addColorStop(0, '#1c2432')
    night.addColorStop(1, '#3a4250')
    ctx.fillStyle = night
    ctx.fillRect(0, 0, w, h)
    const lamp = ctx.createRadialGradient(176, 172, 4, 176, 172, 88)
    lamp.addColorStop(0, 'rgba(255, 220, 168, 0.55)')
    lamp.addColorStop(1, 'rgba(255, 210, 150, 0)')
    ctx.fillStyle = lamp
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 5200; i++) {
      ctx.fillStyle = `rgba(${random() < 0.5 ? '255, 255, 255' : '0, 0, 0'}, 0.05)`
      ctx.fillRect(random() * w, random() * h, 3, 3)
    }
  })
  addMesh(room, new PlaneGeometry(0.6, 0.5), glow(0xffffff, 0.5, frosted), [0.45, 1.72, 0.004]).castShadow = false
  for (const s of [-1, 1]) {
    addMesh(room, worldBox(0.036, 0.58, 0.05), frame, [0.45 + s * 0.315, 1.72, 0.02])
    addMesh(room, worldBox(0.6, 0.036, 0.05), frame, [0.45, 1.72 + s * 0.27, 0.02])
  }
  addMesh(room, worldBox(0.024, 0.52, 0.035), frame, [0.45, 1.72, 0.015])
  // 右の壁の棚。畳んだタオルと、詰め替えの洗剤
  const relief = createRelief(84)
  for (const y of [1.22, 1.62]) addMesh(room, roundedBox([0.36, 0.024, 0.9], 0.006, 1), wood, [1.4, y, 0.62])
  for (const [i, tone] of [0x8aa0a4, 0xb0aa98, 0x7c6c74, 0xa4a8a2, 0x7f9484].entries()) {
    const towel = roundedBox([0.3, 0.052, 0.26], 0.024)
    const position = towel.getAttribute('position')
    for (let k = 0; k < position.count; k++) position.setY(k, position.getY(k) + 0.004 * relief(position.getX(k) * 18 + i * 4, position.getZ(k) * 18))
    towel.computeVertexNormals()
    matte(room, towel, tone, [1.38, 1.26 + (i % 3) * 0.054, 0.4 + Math.floor(i / 3) * 0.32])
  }
  for (const [i, tone] of [0x3f7a5c, 0x5a6ca0].entries()) resin(room, shell([[0, 0.002], [0.056, 0.002], [0.06, 0.012], [0.06, 0.16], [0.03, 0.2], [0.026, 0.23], [0, 0.231]], [1.1, 0.7], 3, 28), tone, [1.38, 1.633, 0.36 + i * 0.17], [0, -1.4, 0])
  // 手拭きと、足拭きの敷物
  steel(room, new TorusGeometry(0.075, 0.005, 8, 36), 0x9a9fa1, [-0.17, 1.2, 0.05])
  matte(room, sheet(16, 24, [1, 1], 1, (u, v) => {
    const y = 1.135 - 0.4 * (1 - v)
    return [-0.17 + (u - 0.5) * (0.12 + 0.1 * (1 - v)), y, 0.05 + 0.012 * Math.sin(u * 16) * (1.2 - v) + 0.02 * v]
  }), (_, y) => new Color(y < 0.84 && y > 0.8 ? 0x6a7c8c : 0xa8a598))
  matte(room, roundedBox([0.72, 0.018, 0.46], 0.008), 0x6f7d84, [-0.72, 0.009, 0.9])
  return room
}

export interface SoundMeter {
  /** 原点は、手前の床。画面は +Z を向く */
  object: Group
  /** 表示する値（dB） */
  set(level: number): void
}
/** 表示できる値の範囲 */
const READING = { from: 56, count: 8 } as const

/** 三脚に載せた騒音計。先に丸い風よけが付く。height は、画面の中央の高さ。 */
export function createSoundMeter(height: number): SoundMeter {
  const object = new Group()
  const [resin, matte, steel] = [brush(0.45), brush(0.95), brush(0.3, 0.6)]
  // 胴は、上へ向かって細くなる
  resin(object, roundedBox([0.082, 0.2, 0.034], 0.012), 0x33393d, [0, height - 0.03, -0.018])
  resin(object, roundedBox([0.05, 0.07, 0.028], 0.01), 0x33393d, [0, height + 0.092, -0.018])
  steel(object, new CylinderGeometry(0.0085, 0.0085, 0.08, 16), 0x9a9fa1, [0, height + 0.15, -0.018])
  matte(object, new SphereGeometry(0.031, 28, 20), 0x1d2022, [0, height + 0.2, -0.018])
  resin(object, roundedBox([0.07, 0.064, 0.004], 0.0015), 0x1a1e20, [0, height + 0.014, 0.0005])
  for (const [i, tone] of [0x9c3a30, 0x6c7478, 0x6c7478, 0x3f6a86, 0x6c7478, 0x6c7478].entries()) resin(object, roundedBox([0.017, 0.011, 0.005], 0.002), tone, [-0.022 + (i % 3) * 0.022, height - 0.052 - Math.floor(i / 3) * 0.021, 0.001])
  const { from, count } = READING
  const digits = createPicture(1024, 512, 841, (ctx, w, h) => {
    const [cw, ch] = [w / 4, h / 2]
    for (let i = 0; i < count; i++) {
      const [x, y] = [(i % 4) * cw, Math.floor(i / 4) * ch]
      ctx.fillStyle = '#8a9a80'
      ctx.fillRect(x, y, cw, ch)
      ctx.fillStyle = '#141c14'
      ctx.textAlign = 'right'
      ctx.font = '900 142px "Consolas", "Courier New", monospace'
      ctx.fillText(String(from + i), x + 178, y + 154)
      ctx.font = '800 44px Arial, sans-serif'
      ctx.fillText('dB', x + 244, y + 154)
      ctx.textAlign = 'left'
      ctx.font = `700 28px ${JP_FONT}`
      ctx.fillText('騒音レベル', x + 18, y + 44)
      // 音の大きさの棒
      for (let k = 0; k < 20; k++) {
        ctx.globalAlpha = k < 9 + i ? 1 : 0.16
        ctx.fillRect(x + 18 + k * 11, y + 194, 8, 34)
      }
      ctx.globalAlpha = 1
    }
  })
  const cell = uniform(0)
  const face = glow(0xffffff, 1)
  const at = vec2(uv().x.add(cell.mod(4)).div(4), uv().y.add(cell.div(4).floor().oneMinus()).div(2))
  face.colorNode = texture(digits, at).rgb.mul(0.3)
  face.emissiveNode = texture(digits, at).rgb.mul(0.42)
  face.roughness = 0.9
  addMesh(object, new PlaneGeometry(0.062, 0.056), face, [0, height + 0.014, 0.0027]).castShadow = false
  // 三脚
  resin(object, new CylinderGeometry(0.014, 0.014, 0.05, 16), 0x1f2326, [0, height - 0.155, -0.018])
  steel(object, new CylinderGeometry(0.009, 0.009, height * 0.45, 14), 0x7f8587, [0, height * 0.72 - 0.1, -0.018])
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.5
    resin(object, pipe([[0, height * 0.56, -0.018], [Math.sin(a) * 0.12, height * 0.28, -0.018 + Math.cos(a) * 0.12], [Math.sin(a) * 0.24, 0.006, -0.018 + Math.cos(a) * 0.24]], 0.008, 6, 8), 0x26292c)
  }
  return {
    object,
    set(level) {
      cell.value = Math.min(Math.max(Math.round(level) - from, 0), count - 1)
    },
  }
}
