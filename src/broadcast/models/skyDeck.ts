import { AdditiveBlending, BoxGeometry, Color, CylinderGeometry, Group, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry } from 'three/webgpu'
import { pipe, roundedBox, turned } from '../../scene/shapes.ts'
import { addMesh, glow, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createFacade, createPicture } from '../textures.ts'
import { brush } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 展望台の寸法（m）。窓は Z=0 に並び、外は -Z。width は端から端、pitch は窓1枚の幅。altitude は床の地上からの高さ */
export const SKY_DECK = { width: 19.8, depth: 9, height: 3.5, pitch: 2.2, altitude: 76 } as const

/** 展望台の中。床から天井までの窓・手すり・足元の灯・方角の表示。原点は窓の下の中央。 */
export function createSkyDeck(library: SurfaceLibrary): Group {
  const object = new Group()
  const { width, depth, height, pitch } = SKY_DECK
  const [matte, steel] = [brush(0.75), brush(0.34, 0.65)]
  // 磨いた暗い床。目地が光を拾う
  addMesh(object, worldBox(width, 0.1, depth, 2.4), library.material('granite', 0x3c4046, 0.1), [0, -0.05, depth / 2])
  for (let i = 1; i < 8; i++) matte(object, worldBox(width, 0.002, 0.012), 0x17191c, [0, 0.001, i * 1.15])
  for (let i = -8; i <= 8; i++) matte(object, worldBox(0.012, 0.002, depth), 0x17191c, [i * 1.15, 0.001, depth / 2])
  const wall = library.material('interior', 0x5e6068)
  addMesh(object, worldBox(width, height, 0.1, 2.4), wall, [0, height / 2, depth])
  for (const s of [-1, 1]) addMesh(object, worldBox(0.1, height, depth, 2.4), wall, [(s * width) / 2, height / 2, depth / 2])
  addMesh(object, worldBox(width, 0.1, depth, 2.4), library.material('interior', 0x34363c), [0, height + 0.05, depth / 2]).castShadow = false
  // 天井の溝に仕込んだ灯。夜景を映り込ませないよう、暗くしてある
  const slot = glow(0xffd8a4, 1.1)
  for (const z of [1.9, 4.6]) addMesh(object, worldBox(width - 1, 0.012, 0.05), slot, [0, height - 0.004, z]).castShadow = false
  for (let i = -4; i <= 4; i++) matte(object, new CylinderGeometry(0.07, 0.07, 0.02, 20), 0x1c1e22, [i * 2.2, height - 0.005, 3.2])

  // 窓。桟と、上下の枠、うっすら曇りを拾うガラス
  const frame = library.material('paintedMetal', 0x4a5056, 0.6)
  for (let i = 0; i <= width / pitch; i++) {
    const x = -width / 2 + i * pitch
    addMesh(object, worldBox(0.07, height, 0.16), frame, [x, height / 2, 0])
    steel(object, worldBox(0.02, height, 0.02), 0x8d9498, [x, height / 2, 0.09])
  }
  for (const y of [0.05, height - 0.09]) addMesh(object, worldBox(width, y < 1 ? 0.1 : 0.18, 0.2), frame, [0, y, 0])
  // 足元の間接の灯と、丸い手すり
  addMesh(object, worldBox(width - 0.4, 0.02, 0.03), glow(0xffc88c, 1.6), [0, 0.12, 0.16]).castShadow = false
  steel(object, new CylinderGeometry(0.028, 0.028, width - 0.4, 14).rotateZ(Math.PI / 2), 0x9a9fa2, [0, 1.02, 0.6])
  steel(object, new CylinderGeometry(0.012, 0.012, width - 0.4, 8).rotateZ(Math.PI / 2), 0x9a9fa2, [0, 0.62, 0.6])
  for (let i = 0; i <= width / pitch; i++) {
    const x = -width / 2 + 0.25 + (i * (width - 0.5)) / (width / pitch)
    steel(object, new CylinderGeometry(0.016, 0.02, 1.02, 10), 0x8d9296, [x, 0.51, 0.6])
    steel(object, turned([[0.05, 0], [0.05, 0.008], [0.022, 0.02]], 18), 0x7c8184, [x, 0, 0.6])
  }
  return object
}

/** 手すりに取り付けた、見える物の案内。正面は +Z（やや上）、原点は板の中央。 */
export function createViewGuide(library: SurfaceLibrary): Group {
  const object = new Group()
  const map = createPicture(1024, 256, 356, (ctx, w, h, random) => {
    const night = ctx.createLinearGradient(0, 0, 0, h)
    night.addColorStop(0, '#0d1626')
    night.addColorStop(1, '#28324a')
    ctx.fillStyle = night
    ctx.fillRect(0, 0, w, h)
    // 見える景色の線画
    ctx.fillStyle = '#6d7c98'
    let x = 0
    while (x < w) {
      const [bw, bh] = [16 + random() * 34, 20 + random() * 62]
      ctx.fillRect(x, h - 62 - bh, bw - 3, bh)
      x += bw
    }
    ctx.fillStyle = '#c0885c'
    ctx.beginPath()
    ctx.moveTo(616, 40)
    ctx.lineTo(640, h - 62)
    ctx.lineTo(592, h - 62)
    ctx.fill()
    ctx.fillStyle = '#aeb4be'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `700 34px ${JP_FONT}`
    for (const [label, at] of [['中央駅', 130], ['大通り', 350], ['電波塔', 616], ['港', 850]] as const) ctx.fillText(label, at, h - 30)
  })
  addMesh(object, roundedBox([1.3, 0.34, 0.03], 0.008), library.material('paintedMetal', 0x5a6066, 0.6), [0, 0, -0.018])
  addMesh(object, new PlaneGeometry(1.24, 0.3), new MeshStandardNodeMaterial({ map, roughness: 0.6, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.25 }))
  return object
}

/** 据え付けの双眼鏡。覗く側が +Z、原点は足元。 */
export function createViewer(library: SurfaceLibrary, tilt: number): Group {
  const object = new Group()
  const [steel, dark] = [brush(0.32, 0.7), brush(0.5)]
  const paint = library.material('paintedMetal', 0x8a9298, 0.55)
  steel(object, turned([[0.2, 0], [0.2, 0.02], [0.17, 0.035], [0.075, 0.06], [0.055, 0.12], [0.05, 0.95], [0.062, 0.99], [0.062, 1.03]], 32), 0x7f868a)
  const head = new Group()
  head.position.y = 1.2
  head.rotation.x = tilt
  // 丸みのある胴と、前へ伸びる2本の筒
  addMesh(head, roundedBox([0.34, 0.24, 0.34], 0.09, 0.6), paint)
  for (const s of [-1, 1]) {
    addMesh(head, turned([[0, -0.22], [0.062, -0.22], [0.07, -0.2], [0.07, 0.08], [0.058, 0.12]], 26).rotateX(Math.PI / 2), paint, [s * 0.085, 0.01, -0.22])
    dark(head, new CylinderGeometry(0.054, 0.054, 0.01, 26).rotateX(Math.PI / 2), 0x0b1018, [s * 0.085, 0.01, -0.438])
    dark(head, turned([[0.02, 0], [0.034, 0], [0.036, 0.05], [0.028, 0.055], [0.02, 0.03]], 22).rotateX(Math.PI / 2), 0x101214, [s * 0.042, 0.035, 0.165])
    dark(head, new SphereGeometry(0.03, 14, 10), 0x17191b, [s * 0.2, -0.05, 0.04])
    steel(head, pipe([[s * 0.15, -0.05, 0.02], [s * 0.2, -0.05, 0.04]], 0.012, 4, 8), 0x8d9498)
  }
  object.add(head)
  // 首の受け
  for (const s of [-1, 1]) steel(object, roundedBox([0.03, 0.2, 0.1], 0.012), 0x7f868a, [s * 0.18, 1.12, 0])
  steel(object, roundedBox([0.39, 0.035, 0.1], 0.012), 0x7f868a, [0, 1.03, 0])
  const free = createPicture(128, 64, 357, (ctx, w, h) => {
    ctx.fillStyle = '#20527c'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#b8bcbc'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 40px ${JP_FONT}`
    ctx.fillText('無料', w / 2, h / 2 + 2)
  })
  addMesh(object, new PlaneGeometry(0.13, 0.065), new MeshStandardNodeMaterial({ map: free, roughness: 0.7 }), [0, 0.8, 0.056])
  return object
}

/** 向かいのビル。正面は +Z、原点は足元の中央。窓の並ぶ正面は、呼び出し側が重ねる。 */
export function createFacingTower(library: SurfaceLibrary, [w, h, d]: Vec3): Group {
  const object = new Group()
  addMesh(object, worldBox(w, h, d, 24), new MeshStandardNodeMaterial({ ...createFacade(358, '#50565e', 0.5, true), emissive: 0xffffff, emissiveIntensity: 1.7 }), [0, h / 2, 0])
  const roof = library.material('concrete', 0x6d7078)
  addMesh(object, new BoxGeometry(w + 0.6, 0.9, d + 0.6), roof, [0, h + 0.3, 0])
  for (const s of [-1, 1]) addMesh(object, new BoxGeometry(0.5, 1.4, d + 0.6), roof, [(s * w) / 2, h + 1, 0])
  addMesh(object, new BoxGeometry(w * 0.4, 3.4, d * 0.4), roof, [w * 0.16, h + 2, -d * 0.12])
  const lamp = glow(0xff2214, 2.6)
  for (const s of [-1, 1]) addMesh(object, new SphereGeometry(0.22, 10, 8), lamp, [(s * w) / 2, h + 2, d / 2])
  return object
}

/** 日中の太陽。まぶしい円盤と、その周りの光の滲み。カメラの側（+Z）を向く。 */
export function createSunDisc(radius: number): Group {
  const object = new Group()
  const disc = new MeshBasicNodeMaterial({ color: new Color(0xfff4d8).multiplyScalar(14), fog: false })
  addMesh(object, new SphereGeometry(radius, 32, 20), disc).castShadow = false
  const halo = createPicture(256, 256, 359, (ctx, w) => {
    const shine = ctx.createRadialGradient(w / 2, w / 2, 8, w / 2, w / 2, w / 2)
    shine.addColorStop(0, 'rgba(255, 244, 214, 0.9)')
    shine.addColorStop(0.3, 'rgba(255, 232, 180, 0.32)')
    shine.addColorStop(1, 'rgba(255, 224, 160, 0)')
    ctx.fillStyle = shine
    ctx.fillRect(0, 0, w, w)
  })
  const veil = addMesh(object, new PlaneGeometry(radius * 11, radius * 11), new MeshBasicNodeMaterial({ map: halo, transparent: true, depthWrite: false, fog: false, blending: AdditiveBlending }))
  veil.castShadow = false
  veil.receiveShadow = false
  return object
}
