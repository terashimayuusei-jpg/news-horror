import { CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry } from 'three/webgpu'
import { texture, uniform } from 'three/tsl'
import { pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, mergeStatic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture } from '../textures.ts'
import { addSign } from './goods.ts'
import { createPedestrian } from './people.ts'
import { brush } from './props.ts'
import { createOutdoorUnit } from './street.ts'

/** 民家の2階の窓。中心が X = 0 で、外壁の面が Z = 0。寸法は docs/standoff.md の試し撮りに合わせてある */
export const SIEGE = {
  /** 窓の中心の高さと、幅・高さ */
  windowY: 4.52,
  size: [1.76, 1.24],
  /** 男の見える、カーテンの隙間（左右の端の X） */
  gap: [-0.45, -0.155],
  /** 左右の外壁の端・2階の床・軒の高さ */
  sides: [-3.3, 3.7],
  floor: 3.2,
  eaves: 6.02,
} as const

/** 襞の付いたカーテン。left と right は、窓の中での端の X。 */
function hang(parent: Group, cloth: MeshStandardNodeMaterial, left: number, right: number): void {
  const tall = SIEGE.size[1] + 0.2
  const folds = Math.round((right - left) * 13)
  addMesh(parent, sheet(folds * 12, 16, [(right - left) * 1.5, tall], 0.6, (u, v) => {
    const wander = 0.5 * Math.sin(v * 2.6 + left * 9) + 0.3 * Math.sin(u * 7 + v * 4)
    const depth = 0.02 * Math.sin(u * folds * Math.PI * 2 + wander) + 0.006 * Math.sin(u * folds * 5.1 + 1.7)
    return [left + (right - left) * u, SIEGE.windowY - tall / 2 + tall * v, -0.21 + depth * (1.15 - 0.4 * v)]
  }), cloth)
}

/**
 * NRM-41: 男が立てこもる、普通の民家の2階。カーテンが1か所だけ細く開いていて、奥の部屋は暗い。
 * cloth はカーテンの材質。
 */
export function createSiegeHouse(library: SurfaceLibrary, cloth: MeshStandardNodeMaterial): Group {
  const house = new Group()
  const { windowY, size: [w, h], sides: [west, east], floor, eaves } = SIEGE
  const depth = 6
  const middle = (west + east) / 2
  const width = east - west
  const plaster = library.material('interior', 0xd9d6ce)
  const frame = library.material('paintedMetal', 0x1d1f21, 0.5)
  const metal = library.material('paintedMetal', 0xa9aaa6)
  const tile = library.material('roofTile', 0x8a8d94)
  const eave = library.material('interior', 0xb8b2a6)
  const inside = library.material('interior', 0x2b2723)
  const [l, r, b, t] = [-w / 2, w / 2, windowY - h / 2, windowY + h / 2]
  // 窓の所だけ開いた、正面の壁
  const wall = (left: number, right: number, low: number, high: number): void => {
    addMesh(house, worldBox(right - left, high - low, 0.14, 2.4), plaster, [(left + right) / 2, (low + high) / 2, -0.07])
  }
  wall(west, east, 0, b)
  wall(west, east, t, eaves)
  wall(west, l, b, t)
  wall(r, east, b, t)
  for (const x of [west + 0.07, east - 0.07]) addMesh(house, worldBox(0.14, eaves, depth, 2.4), plaster, [x, eaves / 2, -depth / 2])
  // 窓の奥の、明かりのない部屋
  addMesh(house, worldBox(3.4, 2.6, 0.08), inside, [0, 4.5, -2.7])
  for (const s of [-1, 1]) addMesh(house, worldBox(0.08, 2.6, 2.6), inside, [s * 1.7, 4.5, -1.4])
  for (const y of [floor - 0.04, 5.74]) addMesh(house, worldBox(3.4, 0.08, 2.6), inside, [0, y, -1.4])

  // 外壁の板の継ぎ目
  for (let y = 3.4; y < eaves; y += 0.455) for (const [left, right] of y > b && y < t ? [[west, l], [r, east]] : [[west, east]]) addMesh(house, worldBox(right - left, 0.012, 0.012), eave, [(left + right) / 2, y, 0.001])

  // 屋根。手前へ下る瓦・軒裏・軒樋と竪樋
  const [run, rise] = [depth / 2 + 0.55, 1.6]
  const slope = Math.atan2(rise, run)
  for (const s of [-1, 1]) addMesh(house, worldBox(width + 1, 0.1, Math.hypot(run, rise), 3), tile, [middle, eaves + 0.08 + rise / 2, -depth / 2 + (s * run) / 2], [s * slope, 0, 0])
  addMesh(house, worldBox(width + 1, 0.05, 0.56), eave, [middle, eaves - 0.02, 0.27])
  addMesh(house, worldBox(width + 1, 0.15, 0.04), metal, [middle, eaves + 0.02, 0.55])
  addMesh(house, new CylinderGeometry(0.055, 0.055, width + 1, 14).rotateZ(Math.PI / 2), metal, [middle, eaves + 0.03, 0.62])
  addMesh(house, pipe([[1.5, eaves, 0.61], [1.5, eaves - 0.24, 0.1], [1.5, 5.2, 0.07], [1.5, 3.3, 0.07]], 0.034, 30, 12), metal)
  for (const y of [5.35, 4.1]) addMesh(house, worldBox(0.11, 0.025, 0.09), metal, [1.5, y, 0.05])

  // 手前へ張り出した1階と、その屋根
  addMesh(house, worldBox(width, 2.75, 1.2, 2.4), plaster, [middle, 1.375, 0.6])
  addMesh(house, worldBox(width + 0.5, 0.08, 1.62, 3), tile, [middle, 3.04, 0.76], [0.26, 0, 0])
  addMesh(house, worldBox(width + 0.5, 0.12, 0.04), metal, [middle, 2.8, 1.54])

  // 窓: 外枠・引き違いの黒い枠2枚・庇・手すり
  for (const x of [l, r]) addMesh(house, worldBox(0.05, h + 0.05, 0.17), frame, [x, windowY, -0.055])
  for (const y of [b, t]) addMesh(house, worldBox(w + 0.05, 0.05, 0.17), frame, [0, y, -0.055])
  for (const [left, right, z] of [[l, 0.03, -0.05], [-0.03, r, -0.095]] as const) {
    for (const x of [left + 0.03, right - 0.03]) addMesh(house, worldBox(0.045, h, 0.03), frame, [x, windowY, z])
    for (const y of [b + 0.045, t - 0.045]) addMesh(house, worldBox(right - left, 0.05, 0.03), frame, [(left + right) / 2, y, z])
  }
  addMesh(house, worldBox(w + 0.2, 0.035, 0.12), metal, [0, b - 0.045, 0.05])
  addMesh(house, worldBox(w + 0.5, 0.045, 0.34), metal, [0, t + 0.2, 0.16], [0.13, 0, 0])
  const rail = (y: number): Vec3[] => [[l - 0.02, y, 0], [l - 0.02, y, 0.2], [r + 0.02, y, 0.2], [r + 0.02, y, 0]]
  for (const y of [b - 0.02, b + 0.24]) for (let i = 1; i < 4; i++) addMesh(house, pipe([rail(y)[i - 1], rail(y)[i]], 0.013, 1, 8), frame)
  for (let i = 0; i <= 10; i++) addMesh(house, new CylinderGeometry(0.008, 0.008, 0.26, 6), frame, [l + (w * i) / 10, b + 0.11, 0.2])
  hang(house, cloth, -0.95, SIEGE.gap[0])
  hang(house, cloth, SIEGE.gap[1], 0.95)

  // 左に雨戸の戸袋、右に小窓と室外機
  addMesh(house, worldBox(0.94, h + 0.12, 0.08), metal, [l - 0.52, windowY, 0.04])
  for (let i = 1; i < 8; i++) addMesh(house, worldBox(0.014, h, 0.016), library.material('paintedMetal', 0x8b8c88), [l - 0.99 + i * 0.118, windowY, 0.085])
  addMesh(house, worldBox(0.72, 0.86, 0.1), frame, [2.55, 4.72, 0.01])
  const frosted = new MeshStandardNodeMaterial({ color: 0x6d7a80, roughness: 0.35 })
  for (const s of [-1, 1]) addMesh(house, worldBox(0.29, 0.74, 0.02), frosted, [2.55 + s * 0.165, 4.72, 0.06])
  const unit = createOutdoorUnit(library, false)
  unit.position.set(2.62, 3.5, 0.5)
  house.add(unit)
  for (const s of [-1, 1]) addMesh(house, worldBox(0.05, 0.42, 0.3), frame, [2.62 + s * 0.3, 3.16, 0.5])
  addMesh(house, pipe([[2.2, 3.45, 0.42], [2.02, 3.5, 0.3], [1.98, 3.9, 0.09], [1.98, 5.5, 0.07]], 0.026, 30, 10), eave)
  mergeStatic(house)
  return house
}

/** ANM-89: 誰もいない部屋の、奥の壁と、開いたままの戸口。灯は計算せず、明るさ（0〜1）だけで見せる。0 なら真っ暗。 */
export function createEmptyRoom(): { object: Mesh; setLight(level: number): void } {
  const [w, h] = [3.2, 2.5]
  const map = createPicture(1024, 800, 957, (ctx, width, height, random) => {
    const [x, y] = [(at: number) => ((at + w / 2) / w) * width, (at: number) => (1 - (at - SIEGE.floor) / h) * height]
    const wall = ctx.createLinearGradient(x(-1.5), 0, x(1.5), 0)
    wall.addColorStop(0, '#6d6250')
    wall.addColorStop(0.35, '#574d3f')
    wall.addColorStop(1, '#2c2721')
    ctx.fillStyle = wall
    ctx.fillRect(0, 0, width, height)
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = `rgba(${random() < 0.5 ? '0, 0, 0' : '255, 240, 210'}, ${0.03 * random()})`
      ctx.fillRect(random() * width, random() * height, 2 + random() * 5, 6 + random() * 26)
    }
    const box = (left: number, right: number, low: number, high: number, tone: string): void => {
      ctx.fillStyle = tone
      ctx.fillRect(x(left), y(high), x(right) - x(left), y(low) - y(high))
    }
    // 廻り縁・戸枠・戸口の奥の廊下・手前へ開いた戸
    box(-1.6, 1.6, 5.56, 5.62, '#4a3a28')
    box(-1.06, -0.46, 3.2, 5.26, '#6c6152')
    box(-1, -0.52, 3.2, 5.2, '#070605')
    box(-1, -0.86, 3.2, 5.2, '#4c3a28')
    box(-0.885, -0.87, 3.2, 5.2, '#7a6c58')
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
    ctx.fillRect(x(-0.46), y(5.26), 7, y(3.2) - y(5.26))
  })
  const light = uniform(0)
  const material = new MeshBasicNodeMaterial({ fog: false })
  material.colorNode = texture(map).rgb.mul(light)
  const object = new Mesh(new PlaneGeometry(w, h), material)
  object.position.set(0, SIEGE.floor + h / 2, -2.6)
  return { object, setLight: (level) => void (light.value = level) }
}

/** 手で持つ拡声器。口は +Z、原点は握りの上の胴。 */
export function createMegaphone(): Group {
  const horn = new Group()
  const [resin, dark, metal] = [brush(0.42), brush(0.6), brush(0.3, 0.6)]
  // 外側と内側が続く、ラッパの形
  addMesh(horn, turned([[0.036, 0], [0.04, 0.05], [0.05, 0.11], [0.072, 0.17], [0.106, 0.215], [0.118, 0.225], [0.12, 0.232], [0.112, 0.232], [0.1, 0.22], [0.066, 0.17], [0.043, 0.11], [0.03, 0.06], [0, 0.055]], 40).rotateX(Math.PI / 2), new MeshStandardNodeMaterial({ color: 0xa8a69c, roughness: 0.42, side: DoubleSide }))
  resin(horn, new CylinderGeometry(0.046, 0.046, 0.12, 32).rotateX(Math.PI / 2), 0x9c2420, [0, 0, -0.05])
  resin(horn, new CylinderGeometry(0.05, 0.05, 0.012, 32).rotateX(Math.PI / 2), 0x1c1e20, [0, 0, 0.004])
  dark(horn, new CylinderGeometry(0.034, 0.04, 0.03, 28).rotateX(Math.PI / 2), 0x17191b, [0, 0, -0.123])
  for (let i = 0; i < 3; i++) dark(horn, roundedBox([0.044 - i * 0.008, 0.003, 0.004], 0.001), 0x3c4042, [0, -0.012 + i * 0.012, -0.139])
  // 握り・引き金・つまみ・吊り紐
  dark(horn, roundedBox([0.034, 0.12, 0.046], 0.012), 0x1c1e20, [0, -0.092, -0.052], [0.16, 0, 0])
  resin(horn, roundedBox([0.018, 0.034, 0.014], 0.004), 0x9c2420, [0, -0.07, -0.022], [0.16, 0, 0])
  metal(horn, new CylinderGeometry(0.011, 0.011, 0.014, 20), 0x8c9092, [0.018, 0.05, -0.07])
  dark(horn, pipe([[0, 0.046, -0.1], [0.05, 0.02, -0.15], [0.075, -0.09, -0.13], [0.05, -0.17, -0.08], [0.004, -0.15, -0.06]], 0.0045, 36, 6), 0x2a2c2e)
  return horn
}

/** 紺の活動服とヘルメットの警察官。正面は +Z で、拡声器を口に当てている。 */
export function createSiegeOfficer(library: SurfaceLibrary): Group {
  const { object, press, setWalk, head } = createPedestrian(library, { coat: 0x27344c, umbrella: false, detail: 48 })
  setWalk(0.3)
  press(0.92)
  // 手袋
  object.traverse((part) => {
    if (part instanceof Mesh && part.material instanceof MeshStandardNodeMaterial && part.material.color.getHex() === 0xb98468) part.material.color.set(0x15171b)
  })
  head.setExpression({ blink: 0, gaze: 0, gazeY: 0, mouth: 0, warp: 0 })
  const [shell, matte] = [brush(0.3), brush(0.85)]
  // ヘルメットと、首の後ろの垂れ
  shell(object, turned([[0.134, 0], [0.137, 0.03], [0.128, 0.085], [0.1, 0.13], [0.055, 0.153], [0, 0.159]], 32).scale(1, 1, 1.12), 0x243048, [0, 1.655, 0])
  shell(object, new CylinderGeometry(0.139, 0.141, 0.014, 32, 1).scale(1, 1, 1.12), 0x8a8e90, [0, 1.664, 0])
  matte(object, sheet(14, 4, [0.3, 0.13], 1, (u, v) => {
    const a = Math.PI + (u - 0.5) * 2.4
    return [-Math.sin(a) * (0.13 + 0.02 * (1 - v)), 1.53 + v * 0.13, Math.cos(a) * (0.146 + 0.025 * (1 - v))]
  }), 0x1a2232)
  // 防弾の胴着と、背中の文字
  matte(object, roundedBox([0.4, 0.46, 0.29], 0.07), 0x1a2232, [0, 1.17, -0.005])
  addSign(object, [0, 1.27, -0.153], [0.27, 0.075], ['警　察'], '#1a2232', '#a8aca8')
  object.children[object.children.length - 1].rotation.y = Math.PI
  matte(object, roundedBox([0.41, 0.05, 0.3], 0.02), 0x101215, [0, 0.95, -0.005])
  for (const x of [-0.15, 0.13]) matte(object, roundedBox([0.07, 0.1, 0.05], 0.012), 0x14171b, [x, 0.93, -0.15])
  const horn = createMegaphone()
  horn.position.set(0, 1.63, 0.29)
  horn.rotation.x = -0.24
  object.add(horn)
  return object
}
