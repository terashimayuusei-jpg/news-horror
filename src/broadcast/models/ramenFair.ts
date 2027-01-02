import { CapsuleGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, glow, type SurfaceLibrary, type Vec3 } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { createLettering } from './goods.ts'
import { brush } from './props.ts'
import { addRod } from './street.ts'

export interface RamenStallOptions {
  /** 軒の幕と、上の看板の文字 */
  title: string
  soup: string
  tint: string
  seed: number
}

/** 祭りの会場に並ぶ、ラーメンの店のテント。正面は +Z、原点は正面の地面。間口は 3.6m。 */
export function createRamenStall(library: SurfaceLibrary, { title, soup, tint, seed }: RamenStallOptions): Group {
  const stall = new Group()
  const random = createRandom(seed)
  const [matte, steel] = [brush(0.85), brush(0.35, 0.65)]
  const [w, d, eave, ridge] = [3.6, 2.6, 2.35, 3.1]
  const pole = library.material('paintedMetal', 0x8c9294, 0.6)
  for (const s of [-1, 1]) for (const z of [0, -d]) addRod(stall, [s * (w / 2), 0, z], [s * (w / 2), eave, z], 0.022, pole, 8)
  const cloth = new MeshStandardNodeMaterial({ color: new Color(tint).multiplyScalar(1.1), roughness: 0.85, side: DoubleSide })
  // 四方へ下がる屋根
  addMesh(stall, sheet(4, 6, [1, 1], 1, (u, v) => {
    const a = (u + 0.125) * Math.PI * 2
    const k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)))
    const r = (1 - v) * k
    return [Math.cos(a) * r * (w / 2 + 0.1), eave + (ridge - eave) * v ** 1.15, -d / 2 - Math.sin(a) * r * (d / 2 + 0.1)]
  }), cloth)
  const banner = createLettering([w, 0.44], tint, '#b8b09a', [title])
  addMesh(stall, sheet(40, 3, [1, 1], 1, (u, v) => [(u - 0.5) * (w + 0.2), eave + 0.02 - (1 - v) * 0.44, 0.1 + 0.014 * Math.sin(u * 44) * (1 - v)]), new MeshStandardNodeMaterial({ map: banner, roughness: 0.85, side: DoubleSide }))
  for (const s of [-1, 1]) addMesh(stall, sheet(18, 2, [d, 2], 1.2, (u, v) => [s * (w / 2 - 0.02 + 0.015 * Math.sin(u * 30)), 0.1 + v * 2.2, -u * d]), library.material('canvas', 0x8c8672))
  addMesh(stall, sheet(26, 2, [w, 2.3], 1.2, (u, v) => [(u - 0.5) * w, 0.1 + v * 2.2, -d + 0.02 * Math.sin(u * 34)]), library.material('canvas', 0x8c8672))
  // 調理台と、品書き
  matte(stall, roundedBox([w - 0.3, 0.9, 0.6], 0.015), 0x5a4030, [0, 0.45, -0.35])
  addMesh(stall, roundedBox([w - 0.2, 0.04, 0.7], 0.01, 0.9), library.material('wood', 0xa07c54), [0, 0.92, -0.35])
  addMesh(stall, new PlaneGeometry(1.5, 0.6), new MeshStandardNodeMaterial({ map: createLettering([1.5, 0.6], '#b4aa90', '#241812', [soup, '1杯 900円']), roughness: 0.8 }), [-0.8, 0.5, -0.045])
  addMesh(stall, new PlaneGeometry(1.2, 0.6), glow(0xffffff, 0.5, bowlPicture()), [0.85, 0.5, -0.045]).castShadow = false
  for (let i = 0; i < 3; i++) {
    const x = -1.1 + i * 0.75 + random() * 0.1
    steel(stall, turned([[0, 0], [0.19, 0], [0.2, 0.02], [0.2, 0.34], [0.215, 0.35], [0.19, 0.35], [0.185, 0.3], [0, 0.3]], 32), 0x8c9092, [x, 0.94, -0.55])
  }
  for (let i = 0; i < 5; i++) matte(stall, new CylinderGeometry(0.1, 0.055, 0.05, 20), i % 2 ? 0x8c2018 : 0xa8a294, [1.05 + (i % 2) * 0.02, 0.965 + i * 0.035, -0.4])
  for (const x of [-0.9, 0.9]) addMesh(stall, new CapsuleGeometry(0.03, 0.9, 4, 10).rotateZ(Math.PI / 2), glow(0xffd8a8, 2.6), [x, eave - 0.06, -0.7]).castShadow = false
  return stall
}

const bowlPicture = (): ReturnType<typeof createPicture> => createPicture(480, 240, 731, (ctx, w, h) => {
  ctx.fillStyle = '#7a2018'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#b4aa94'
  ctx.beginPath()
  ctx.ellipse(w / 2, h * 0.46, 150, 60, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(w / 2, h * 0.46, 150, 120, 0, 0, Math.PI)
  ctx.fill()
  ctx.fillStyle = '#8c4c1c'
  ctx.beginPath()
  ctx.ellipse(w / 2, h * 0.46, 134, 48, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#c8a050'
  ctx.lineWidth = 5
  for (let i = 0; i < 11; i++) {
    ctx.beginPath()
    ctx.moveTo(w / 2 - 80, h * 0.36 + i * 5)
    ctx.bezierCurveTo(w / 2 - 30, h * 0.3 + i * 5, w / 2 + 20, h * 0.44 + i * 5, w / 2 + 70, h * 0.36 + i * 5)
    ctx.stroke()
  }
  ctx.fillStyle = '#a06a48'
  for (const x of [-64, -24]) {
    ctx.beginPath()
    ctx.ellipse(w / 2 + x, h * 0.4, 30, 20, 0.2, 0, Math.PI * 2)
    ctx.fill()
  }
})

/** 麺をゆでる大鍋の台。湯の中に、柄の付いた網が並ぶ。原点は床で、正面は +Z。 */
export function createNoodleStation(library: SurfaceLibrary): Group {
  const station = new Group()
  const random = createRandom(741)
  const relief = createRelief(741)
  const [matte, steel, wet] = [brush(0.85), brush(0.32, 0.7), brush(0.3, 0, true)]
  const top = 0.86
  steel(station, roundedBox([2.8, top, 0.9], 0.02), 0x6c7276, [0, top / 2, 0])
  addMesh(station, roundedBox([2.86, 0.03, 0.96], 0.008, 1.2), library.material('paintedMetal', 0x8c9294, 0.7), [0, top, 0])
  // ゆで釜。縁に掛けた網の柄が、手前へ突き出す
  const pot: Vec3 = [-0.35, top, 0]
  steel(station, turned([[0, 0.02], [0.36, 0.02], [0.38, 0.05], [0.38, 0.3], [0.41, 0.31], [0.41, 0.33], [0.355, 0.33], [0.35, 0.06], [0, 0.06]], 56), 0x8c9092, pot)
  wet(station, new CircleGeometry(0.352, 48).rotateX(-Math.PI / 2), (x, _y, z) => new Color(0x8c8c78).multiplyScalar(0.8 + 0.3 * relief(x * 26, z * 26)), [pot[0], top + 0.27, pot[2]])
  for (let i = 0; i < 70; i++) {
    const [a, r] = [random() * Math.PI * 2, Math.sqrt(random()) * 0.33]
    wet(station, new SphereGeometry(0.008 + random() * 0.014, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0xa8a898, [pot[0] + Math.cos(a) * r, top + 0.27, pot[2] + Math.sin(a) * r])
  }
  for (const [i, a] of [-0.5, 0.35, 1.2, 2.05].entries()) {
    const [x, z] = [pot[0] + Math.sin(a - 0.8) * 0.2, pot[2] + Math.cos(a - 0.8) * 0.2]
    const basket = new Group()
    for (const y of [0, 0.05, 0.1]) steel(basket, new TorusGeometry(0.07, 0.004, 6, 28).rotateX(Math.PI / 2), 0xa0a4a6, [0, y, 0])
    for (let k = 0; k < 14; k++) steel(basket, new CylinderGeometry(0.0018, 0.0018, 0.12, 4), 0x9ca0a2, [Math.cos(k * 0.449) * 0.07, 0.04, Math.sin(k * 0.449) * 0.07])
    steel(basket, pipe([[0, 0.1, 0.07], [0, 0.13, 0.16], [0, 0.17, 0.34]], 0.007, 14, 8), 0xa0a4a6)
    matte(basket, new CapsuleGeometry(0.014, 0.1, 6, 12), 0x3a2418, [0, 0.185, 0.4], [Math.PI / 2 - 0.22, 0, 0])
    // 湯から覗く、ほぐれた麺
    for (let k = 0; k < 18; k++) {
      const [b, r] = [random() * 6.28, random() * 0.045]
      wet(basket, pipe([[Math.cos(b) * r, 0.02, Math.sin(b) * r], [Math.cos(b + 1) * 0.05, 0.06, Math.sin(b + 1) * 0.05], [Math.cos(b + 2.2) * 0.045, 0.05, Math.sin(b + 2.2) * 0.045]], 0.0032, 12, 5), new Color(0xc8a860).multiplyScalar(0.85 + random() * 0.2))
    }
    basket.position.set(x, top + 0.23, z)
    basket.rotation.y = -0.5 + i * 0.36
    station.add(basket)
  }
  // 濃いスープの寸胴と、しゃくし
  const stock: Vec3 = [0.72, top, -0.08]
  steel(station, turned([[0, 0.02], [0.24, 0.02], [0.25, 0.04], [0.25, 0.44], [0.27, 0.45], [0.27, 0.47], [0.235, 0.47], [0.23, 0.06], [0, 0.06]], 48), 0x8c9092, stock)
  wet(station, new CircleGeometry(0.232, 40).rotateX(-Math.PI / 2), (x, _y, z) => new Color(0x7a4a1c).lerp(new Color(0xb08434), Math.max(0, relief(x * 40, z * 40))), [stock[0], top + 0.4, stock[2]])
  for (const s of [-1, 1]) steel(station, new TorusGeometry(0.05, 0.008, 8, 20, Math.PI).rotateZ(s * -Math.PI / 2), 0x9a9ea0, [stock[0] + s * 0.25, top + 0.34, stock[2]])
  steel(station, pipe([[0.66, top + 0.42, 0.02], [0.8, top + 0.62, 0.1], [0.98, top + 0.84, 0.2]], 0.009, 14, 8), 0xa0a4a6)
  // 生の麺を並べた木箱
  const wood = library.material('wood', 0xb08c5c)
  addMesh(station, roundedBox([0.5, 0.015, 0.36], 0.005, 0.6), wood, [-1.08, top + 0.025, 0.1])
  for (const s of [-1, 1]) {
    addMesh(station, roundedBox([0.5, 0.06, 0.015], 0.005, 0.6), wood, [-1.08, top + 0.045, 0.1 + s * 0.18])
    addMesh(station, roundedBox([0.015, 0.06, 0.36], 0.005, 0.6), wood, [-1.08 + s * 0.25, top + 0.045, 0.1])
  }
  for (let i = 0; i < 6; i++) for (let k = 0; k < 16; k++) {
    const [cx, cz, a, r] = [-1.24 + (i % 3) * 0.16, 0.02 + Math.floor(i / 3) * 0.16, k * 0.8, 0.02 + (k % 5) * 0.009]
    matte(station, new TorusGeometry(r, 0.0036, 5, 18, 4.4).rotateX(Math.PI / 2 + (random() - 0.5) * 0.3), new Color(0xc0a868).multiplyScalar(0.86 + random() * 0.2), [cx + Math.cos(a) * 0.012, top + 0.045 + (k % 4) * 0.007, cz + Math.sin(a) * 0.012], [0, a, 0])
  }
  return station
}
