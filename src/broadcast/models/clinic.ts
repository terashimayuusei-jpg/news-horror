import { CylinderGeometry, Group, type Material, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, glow, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture } from '../textures.ts'
import { createCeilingPanel } from './library.ts'
import { brush } from './props.ts'
import { addRod } from './street.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 壁の、写真を裏から照らす箱。中心の位置と、写真1枚の大きさ（m） */
export const LIGHT_BOX = { at: [-0.05, 1.5, 0.07], film: [0.42, 0.492], frame: [1.02, 0.6] } as const
const DESK = { top: 0.72, width: 1.7, depth: 0.62 } as const

/** 写真を裏から照らす箱。左に写真を掛け、右の面は消えている。原点は、箱の表の中央。 */
export function createLightBox(library: SurfaceLibrary, film: Material): Group {
  const box = new Group()
  const [w, h] = LIGHT_BOX.frame
  const shell = library.material('paintedMetal', 0x9a9f9e, 0.2)
  addMesh(box, roundedBox([w, h, 0.07], 0.012, 1), shell, [0, 0, -0.036])
  const [fw, fh] = LIGHT_BOX.film
  const milk = new MeshStandardNodeMaterial({ color: 0x83898a, roughness: 0.35 })
  for (const s of [-1, 1]) {
    addMesh(box, worldBox(0.462, 0.52, 0.004), milk, [s * 0.242, 0, 0.0005]).castShadow = false
    // 上の、写真を挟む金具
    addMesh(box, roundedBox([0.45, 0.022, 0.012], 0.004), library.material('paintedMetal', 0x6c7274, 0.6), [s * 0.242, 0.262, 0.008])
  }
  // 灯の点いた面が、写真の周りに細く覗く
  addMesh(box, new PlaneGeometry(0.45, 0.51), glow(0xdcecff, 0.62), [-0.242, 0, 0.0034]).castShadow = false
  addMesh(box, new PlaneGeometry(fw, fh), film, [-0.242, 0, 0.0058]).castShadow = false
  const dark = brush(0.5)
  for (const s of [-1, 1]) {
    dark(box, roundedBox([0.034, 0.016, 0.008], 0.003), 0x2c3032, [s * 0.242 - 0.18, -0.283, 0.002])
    dark(box, new SphereGeometry(0.004, 10, 8), s < 0 ? 0x6cd884 : 0x3a4440, [s * 0.242 - 0.14, -0.283, 0.002])
  }
  return box
}

/** 聴診器。原点は、掛けた所。台の上に、丸めて置く。 */
export function createStethoscope(): Group {
  const scope = new Group()
  const [rubber, steel] = [brush(0.5), brush(0.25, 0.7)]
  rubber(scope, pipe([[-0.16, 0.007, 0.05], [-0.06, 0.007, 0.1], [0.06, 0.008, 0.08], [0.11, 0.007, 0], [0.05, 0.007, -0.07], [-0.05, 0.009, -0.06], [-0.07, 0.012, 0.02], [0, 0.013, 0.06], [0.1, 0.012, 0.1], [0.17, 0.01, 0.09]], 0.0052, 90, 8), 0x23344c)
  steel(scope, turned([[0, 0], [0.022, 0.001], [0.023, 0.006], [0.012, 0.012], [0.008, 0.02], [0, 0.021]], 28), 0xa4a9ab, [0.19, 0, 0.085])
  for (const s of [-1, 1]) {
    steel(scope, pipe([[-0.155, 0.008, 0.05], [-0.2, 0.012, 0.05 + s * 0.04], [-0.27, 0.012, 0.05 + s * 0.045], [-0.3, 0.014, 0.05 + s * 0.02]], 0.003, 24, 8), 0xa4a9ab)
    rubber(scope, new SphereGeometry(0.007, 12, 10), 0x1c2024, [-0.302, 0.014, 0.05 + s * 0.018])
  }
  return scope
}

/** 首に掛けた聴診器。座標は、立っている人の足元が原点。 */
export function createNeckStethoscope(): Group {
  const scope = new Group()
  const [rubber, steel] = [brush(0.5), brush(0.25, 0.7)]
  const loop = [[0.072, 1.2, 0.168], [0.078, 1.3, 0.146], [0.088, 1.4, 0.1], [0.084, 1.452, 0.02], [0, 1.468, -0.062], [-0.084, 1.452, 0.02], [-0.088, 1.4, 0.1], [-0.08, 1.3, 0.146], [-0.074, 1.17, 0.172]] as const
  rubber(scope, pipe(loop.map(([x, y, z]): Vec3 => [x, y, z]), 0.0052, 90, 8), 0x23344c)
  steel(scope, turned([[0, 0], [0.021, 0.001], [0.022, 0.006], [0.01, 0.012], [0, 0.013]], 26).rotateX(Math.PI / 2), 0x9a9fa1, [-0.074, 1.15, 0.17])
  for (const s of [-1, 1]) steel(scope, pipe([[0.072, 1.2, 0.168], [0.072 + s * 0.018, 1.17, 0.172], [0.072 + s * 0.022, 1.1, 0.174], [0.072 + s * 0.012, 1.075, 0.176]], 0.0028, 18, 7), 0x9a9fa1)
  return scope
}

/** 診察の机。画面・血圧計・舌を押さえる板の瓶・カルテ。原点は床で、壁の側が -Z。 */
export function createClinicDesk(library: SurfaceLibrary): Group {
  const desk = new Group()
  const [matte, resin, steel] = [brush(0.85), brush(0.4), brush(0.3, 0.6)]
  const { top, width, depth } = DESK
  addMesh(desk, roundedBox([width, 0.03, depth], 0.006, 1.4), library.material('wood', 0xb49a78), [0, top - 0.015, 0])
  // 袖の引き出しと、反対側の脚
  addMesh(desk, roundedBox([0.42, 0.66, 0.54], 0.008, 1), library.material('paintedMetal', 0x8f9896), [width / 2 - 0.24, 0.36, 0])
  for (let i = 0; i < 3; i++) {
    resin(desk, roundedBox([0.4, 0.2, 0.012], 0.005), 0xa2aaa8, [width / 2 - 0.24, 0.15 + i * 0.21, 0.274])
    steel(desk, roundedBox([0.13, 0.012, 0.014], 0.004), 0x7c8284, [width / 2 - 0.24, 0.2 + i * 0.21, 0.285])
  }
  for (const z of [-0.26, 0.26]) addRod(desk, [-width / 2 + 0.05, 0, z], [-width / 2 + 0.05, top - 0.03, z], 0.018, library.material('paintedMetal', 0x8f9896))
  // 腕帯を畳んだ血圧計
  const gauge: Vec3 = [-0.52, top, 0.08]
  resin(desk, roundedBox([0.17, 0.09, 0.13], 0.018), 0xa8adac, [gauge[0], top + 0.045, gauge[2]])
  const readout = createPicture(256, 160, 815, (ctx, w, h) => {
    ctx.fillStyle = '#56655c'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#16201a'
    ctx.font = `800 74px ${JP_FONT}`
    ctx.textAlign = 'right'
    ctx.fillText('118', w - 18, 72)
    ctx.fillText('74', w - 18, 146)
  })
  addMesh(desk, new PlaneGeometry(0.1, 0.062), new MeshStandardNodeMaterial({ map: readout, roughness: 0.5 }), [gauge[0], top + 0.05, gauge[2] + 0.0655])
  matte(desk, turned([[0.03, -0.075], [0.056, -0.075], [0.058, 0.075], [0.03, 0.075]], 28), 0x2c4664, [gauge[0] + 0.21, top + 0.058, gauge[2] - 0.05], [0, 0.4, Math.PI / 2])
  resin(desk, pipe([[gauge[0] + 0.08, top + 0.04, gauge[2] - 0.05], [gauge[0] + 0.11, top + 0.012, gauge[2] + 0.02], [gauge[0] + 0.16, top + 0.014, gauge[2] + 0.03], [gauge[0] + 0.2, top + 0.05, gauge[2] + 0.005]], 0.004, 24, 7), 0x26292c)
  // 綿球と、舌を押さえる板の瓶
  const glass = new MeshStandardNodeMaterial({ color: 0x9fb0b4, roughness: 0.1, transparent: true, opacity: 0.22, depthWrite: false })
  for (const [i, x] of [-0.06, 0.06].entries()) {
    const jar: Vec3 = [x, top, -0.17]
    addMesh(desk, turned([[0, 0.004], [0.042, 0.002], [0.045, 0.01], [0.045, 0.12], [0.041, 0.124]], 28), glass, jar).castShadow = false
    steel(desk, turned([[0.047, 0.12], [0.047, 0.134], [0.014, 0.142], [0.011, 0.156], [0, 0.158]], 28), 0x9a9fa1, jar)
    if (i === 0) for (let k = 0; k < 26; k++) matte(desk, new SphereGeometry(0.0125, 8, 6), 0xb4b5b0, [x + Math.cos(k * 2.4) * 0.027, top + 0.014 + Math.floor(k / 7) * 0.02, -0.17 + Math.sin(k * 2.4) * 0.027])
    else for (let k = 0; k < 14; k++) matte(desk, roundedBox([0.016, 0.11, 0.0018], 0.0008), 0xb0905e, [x + (k % 5) * 0.012 - 0.024, top + 0.062, -0.17 + (k % 3) * 0.013 - 0.013], [(k % 4) * 0.05 - 0.07, k, (k % 3) * 0.06 - 0.06])
  }
  // 開いたカルテと、ペン
  const chart = createPicture(640, 448, 816, (ctx, w, h) => {
    ctx.fillStyle = '#b9b9b0'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#3c5a78'
    ctx.font = `700 26px ${JP_FONT}`
    ctx.fillText('問診票', 34, 46)
    ctx.strokeStyle = 'rgba(70, 90, 110, 0.55)'
    ctx.lineWidth = 2
    for (let y = 78; y < h - 20; y += 34) {
      ctx.beginPath()
      ctx.moveTo(30, y)
      ctx.lineTo(w - 30, y)
      ctx.stroke()
    }
    ctx.fillStyle = '#333c44'
    ctx.font = `600 20px ${JP_FONT}`
    for (const [i, line] of ['せき', 'のどの痛み', '熱', '鼻水', 'だるさ'].entries()) {
      ctx.fillText(line, 64, 104 + i * 34)
      ctx.strokeStyle = '#333c44'
      ctx.strokeRect(36, 88 + i * 34, 17, 17)
    }
  })
  addMesh(desk, sheet(8, 8, [1, 1], 1, (u, v) => [0.3 + (u - 0.5) * 0.297, top + 0.004 + 0.004 * Math.sin(u * 3), 0.16 - (v - 0.5) * 0.21]), new MeshStandardNodeMaterial({ map: chart, roughness: 0.9 }))
  resin(desk, new CylinderGeometry(0.0042, 0.0042, 0.13, 10), 0x24282c, [0.42, top + 0.013, 0.17], [Math.PI / 2, 0, 0.5])
  return desk
}

/** 診察台。敷いた紙と枕。長い側が Z を向く。原点は床。 */
export function createExamBed(library: SurfaceLibrary): Group {
  const bed = new Group()
  const leather = library.material('cloth', 0x5c7c78)
  const relief = createRelief(81)
  addMesh(bed, roundedBox([0.66, 0.1, 1.86], 0.03, 0.7), leather, [0, 0.56, 0])
  addMesh(bed, roundedBox([0.62, 0.05, 1.8], 0.008, 1), library.material('paintedMetal', 0x8f9694), [0, 0.49, 0])
  const steel = library.material('paintedMetal', 0x8f9694, 0.6)
  for (const x of [-0.28, 0.28]) for (const z of [-0.82, 0.82]) addRod(bed, [x, 0, z], [x, 0.48, z], 0.018, steel)
  for (const x of [-0.28, 0.28]) addRod(bed, [x, 0.16, -0.82], [x, 0.16, 0.82], 0.012, steel)
  const matte = brush(0.95)
  matte(bed, sheet(30, 60, [0.6, 1.8], 1, (u, v) => [(u - 0.5) * 0.54, 0.6125 + 0.004 * relief(u * 5, v * 14), 0.92 - v * 1.84]), 0xa9b0ae)
  const pillow = new SphereGeometry(1, 40, 24)
  const position = pillow.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    // 頂の点は、中心のまま動かさない
    const square = Math.hypot(x, z) / Math.max((Math.abs(x) ** 5 + Math.abs(z) ** 5) ** 0.2, 1e-6)
    position.setXYZ(i, x * square * 0.23, y * 0.05 + 0.004 * relief(x * 4, z * 4), z * square * 0.15)
  }
  pillow.computeVertexNormals()
  matte(bed, pillow, 0xa4a8a4, [0, 0.66, -0.7])
  return bed
}

/** 天井のレールから下がる、間仕切りのカーテン。原点は、レールの中央の真下の床。長さは X 方向。 */
export function createPartition(library: SurfaceLibrary, length: number): Group {
  const partition = new Group()
  addMesh(partition, new CylinderGeometry(0.012, 0.012, length + 0.1, 12).rotateZ(Math.PI / 2), library.material('paintedMetal', 0x8c9290, 0.6), [0, 2.24, 0])
  const matte = brush(0.95)
  const cloth = (front: boolean): void => {
    matte(partition, sheet(Math.round(length * 60), 16, [1, 1], 1, (u, v) => {
      const x = (front ? u : 1 - u) - 0.5
      const sway = Math.sin(x * length * 34 + Math.sin(v * 3 + x * 9) * 0.5)
      return [x * length, 0.32 + v * 1.9, sway * 0.03 * (1.1 - v * 0.35)]
    }), 0x8fa89e)
  }
  cloth(true)
  cloth(false)
  return partition
}

/** 診察室。床・壁・天井の灯・貼り紙・薬棚・手洗い。写真の壁は z = 0、部屋の側が +Z で、原点は床。 */
export function createClinicRoom(library: SurfaceLibrary): Group {
  const room = new Group()
  addMesh(room, worldBox(8, 0.1, 7, 2.4), library.material('interior', 0x8a8f86), [0, -0.05, 3])
  const wall = library.material('interior', 0xa4aca6)
  addMesh(room, worldBox(8, 2.7, 0.1, 2.4), wall, [0, 1.35, -0.05])
  for (const s of [-1, 1]) addMesh(room, worldBox(0.1, 2.7, 7, 2.4), wall, [s * 3, 1.35, 3])
  addMesh(room, worldBox(8, 0.06, 7, 2.4), library.material('interior', 0x8f938f), [0, 2.66, 3]).castShadow = false
  // 腰の高さの当て板と、幅木
  const [matte, resin, steel] = [brush(0.85), brush(0.4), brush(0.28, 0.6)]
  matte(room, roundedBox([6, 0.12, 0.022], 0.006), 0x7a8f84, [0, 0.98, 0.011])
  matte(room, worldBox(6, 0.09, 0.012), 0x5c6660, [0, 0.045, 0.006])
  for (const [x, z] of [[-1.3, 1.1], [1, 1.1], [-0.2, 2.6]] as const) {
    const lamp = createCeilingPanel(library, 0.9)
    lamp.position.set(x, 2.62, z)
    room.add(lamp)
  }
  // 手洗いと換気の貼り紙
  const poster = createPicture(512, 720, 817, (ctx, w, h) => {
    ctx.fillStyle = '#a9b6ac'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#2d6a5a'
    ctx.fillRect(0, 0, w, 150)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#d6dcd2'
    ctx.font = `900 62px ${JP_FONT}`
    ctx.fillText('かぜ予防', w / 2, 98)
    ctx.fillStyle = '#23443c'
    ctx.font = `800 44px ${JP_FONT}`
    for (const [i, line] of ['こまめに手洗い', '部屋の換気', 'せきエチケット'].entries()) {
      const y = 262 + i * 172
      ctx.beginPath()
      ctx.arc(84, y - 14, 46, 0, Math.PI * 2)
      ctx.fillStyle = '#d2d8cc'
      ctx.fill()
      ctx.fillStyle = '#2d6a5a'
      ctx.font = `900 52px ${JP_FONT}`
      ctx.fillText(String(i + 1), 84, y + 6)
      ctx.fillStyle = '#23443c'
      ctx.font = `800 42px ${JP_FONT}`
      ctx.fillText(line, 312, y, 340)
    }
  })
  addMesh(room, new PlaneGeometry(0.42, 0.59), new MeshStandardNodeMaterial({ map: poster, roughness: 0.85 }), [1.02, 1.56, 0.002])
  // 右の壁際の薬棚。ガラス戸の奥に、瓶と箱が並ぶ
  const cabinet = new Group()
  const metal = library.material('paintedMetal', 0x8f9896)
  addMesh(cabinet, worldBox(0.9, 1.8, 0.02, 1), metal, [0, 0.9, -0.17])
  for (const x of [-0.45, 0.45]) addMesh(cabinet, worldBox(0.02, 1.8, 0.36, 1), metal, [x, 0.9, 0])
  for (const y of [0.01, 0.7, 1.06, 1.42, 1.79]) addMesh(cabinet, worldBox(0.9, 0.02, 0.36, 1), metal, [0, y, 0])
  addMesh(cabinet, worldBox(0.88, 0.68, 0.02, 1), library.material('paintedMetal', 0x7f8886), [0, 0.355, 0.17])
  const tones = [0x5a3a20, 0xa3a8a4, 0x3f6a86, 0x8a6a34, 0x56786a]
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 9; i++) {
      const [x, y] = [-0.38 + i * 0.095, 0.71 + row * 0.36]
      const kind = (i * 7 + row * 5) % 4
      const tone = tones[(i * 3 + row) % tones.length]
      if (kind === 0) resin(cabinet, roundedBox([0.08, 0.13 + (i % 3) * 0.03, 0.09], 0.004), tone, [x, y + 0.065 + (i % 3) * 0.015, 0.03])
      else {
        const tall = 0.1 + kind * 0.03
        resin(cabinet, turned([[0, 0], [0.032, 0], [0.034, 0.006], [0.034, tall * 0.7], [0.016, tall * 0.85], [0.016, tall]], 16), tone, [x, y, 0.03])
        resin(cabinet, new CylinderGeometry(0.018, 0.018, 0.022, 14), 0x9fa4a2, [x, y + tall + 0.01, 0.03])
        matte(cabinet, new CylinderGeometry(0.0345, 0.0345, tall * 0.36, 16, 1, true), 0xacaea4, [x, y + tall * 0.36, 0.03])
      }
    }
  }
  const pane = new MeshStandardNodeMaterial({ color: 0x8fa4a8, roughness: 0.08, transparent: true, opacity: 0.12, depthWrite: false })
  for (const s of [-1, 1]) {
    addMesh(cabinet, new PlaneGeometry(0.43, 1.08), pane, [s * 0.22, 1.25, 0.178]).castShadow = false
    for (const t of [-1, 1]) addMesh(cabinet, worldBox(0.022, 1.08, 0.014), metal, [s * 0.22 + t * 0.205, 1.25, 0.18])
    steel(cabinet, roundedBox([0.012, 0.12, 0.02], 0.004), 0x8f9496, [s * 0.036, 1.2, 0.19])
  }
  cabinet.position.set(1.95, 0, 0.2)
  room.add(cabinet)
  // 左の壁際の手洗い。鏡は置かない
  resin(room, turned([[0.1, 0], [0.12, 0.02], [0.2, 0.12], [0.22, 0.14], [0.21, 0.15], [0.17, 0.12], [0.03, 0.04], [0, 0.04]], 40).scale(1.15, 1, 0.9), 0xa4aaa8, [-1.42, 0.72, 0.22])
  resin(room, pipe([[-1.42, 0.7, 0.2], [-1.42, 0.5, 0.2], [-1.42, 0.45, 0.1], [-1.42, 0.45, 0]], 0.022, 20, 12), 0x90989a)
  steel(room, pipe([[-1.42, 0.86, 0.05], [-1.42, 1.02, 0.05], [-1.42, 1.06, 0.1], [-1.42, 1.05, 0.2], [-1.42, 1.01, 0.22]], 0.012, 28, 12), 0x9fa4a6)
  for (const s of [-1, 1]) steel(room, roundedBox([0.06, 0.012, 0.014], 0.004), 0x9fa4a6, [-1.42 + s * 0.07, 0.9, 0.05])
  resin(room, turned([[0, 0], [0.034, 0], [0.036, 0.01], [0.036, 0.1], [0.014, 0.12], [0.012, 0.145], [0, 0.146]], 24), 0x4a8a78, [-1.18, 0.865, 0.13])
  addMesh(room, new TorusGeometry(0.03, 0.004, 8, 20), metal, [-1.42, 0.8, 0.02])
  return room
}
