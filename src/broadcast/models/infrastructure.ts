import {
  type BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Shape,
  type Texture,
  TorusGeometry,
  Vector2,
} from 'three/webgpu'
import { abs, cameraPosition, color, float, mix, mx_fractal_noise_float, normalMap, normalView, positionLocal, positionViewDirection, positionWorld, smoothstep, time, uniform, uv, vec2, vec3 } from 'three/tsl'
import { projectUv, roundedBox, sheet } from '../../scene/shapes.ts'
import { addMesh, glow, markDynamic, type SurfaceLibrary, turnUv, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { createGrassTufts } from './park.ts'
import { addRod, createOutdoorUnit, createTrafficCone } from './street.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 文字だけの案内板。 */
function createSign(width: number, height: number, seed: number, background: string, ink: string, lines: readonly string[]): Texture {
  return createPicture(width, height, seed, (ctx, w, h) => {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = ink
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const row = h / lines.length
    ctx.font = `900 ${row * 0.6}px ${JP_FONT}`
    lines.forEach((line, i) => ctx.fillText(line, w / 2, row * (i + 0.54), w * 0.9))
  })
}

/** 同じ断面（X・Y）を Z 方向へ伸ばした形。奥行きの中央が原点。 */
function extruded(outline: readonly (readonly [number, number])[], depth: number, tile = 2): BufferGeometry {
  const shape = new Shape(outline.map(([x, y]) => new Vector2(x, y)))
  return projectUv(new ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2), tile)
}

/** 屋上の天体望遠鏡。原点は架台の足元。 */
export function createTelescope(library: SurfaceLibrary): Group {
  const telescope = new Group()
  const white = library.material('paintedMetal', 0xd9dde0, 0.1)
  const dark = library.material('paintedMetal', 0x2a2e33, 0.5)
  addMesh(telescope, new CylinderGeometry(0.13, 0.17, 1.3, 32), white, [0, 0.65, 0])
  addMesh(telescope, new CylinderGeometry(0.17, 0.17, 0.1, 32), dark, [0, 1.33, 0])
  // 台座のボルトと、配線の箱
  addMesh(telescope, new CylinderGeometry(0.27, 0.27, 0.03, 32), dark, [0, 0.015, 0])
  for (let i = 0; i < 6; i++) addMesh(telescope, new CylinderGeometry(0.018, 0.018, 0.03, 6), white, [Math.cos(i * 1.047) * 0.22, 0.04, Math.sin(i * 1.047) * 0.22])
  addMesh(telescope, roundedBox([0.13, 0.2, 0.08], 0.01), dark, [0, 0.95, 0.17])
  // 赤道儀と釣り合いおもり
  const mount = new Group()
  mount.position.y = 1.5
  mount.rotation.z = -0.35
  addMesh(mount, worldBox(0.2, 0.32, 0.22), dark)
  addRod(mount, [0, 0, 0], [-0.5, -0.1, 0], 0.02, dark)
  addMesh(mount, new CylinderGeometry(0.09, 0.09, 0.12, 24), dark, [-0.42, -0.085, 0], [0, 0, Math.PI / 2])
  telescope.add(mount)
  // 鏡筒は左上の夜空へ向ける
  const tube = new Group()
  tube.position.set(0.12, 1.76, 0)
  tube.rotation.set(-0.35, 0, 0.62)
  addMesh(tube, new CylinderGeometry(0.135, 0.135, 1.25, 40), white, [0, 0.15, 0])
  addMesh(tube, new CylinderGeometry(0.158, 0.158, 0.3, 40, 1, true), dark, [0, 0.9, 0])
  addMesh(tube, new CylinderGeometry(0.1, 0.135, 0.12, 40), dark, [0, -0.53, 0])
  addMesh(tube, new CylinderGeometry(0.035, 0.035, 0.2, 20), dark, [0, -0.68, 0])
  addMesh(tube, new CylinderGeometry(0.03, 0.03, 0.5, 20), dark, [-0.12, 0.05, 0.14])
  for (const y of [-0.2, 0.45]) {
    addMesh(tube, new CylinderGeometry(0.146, 0.146, 0.05, 40, 1, true), dark, [0, y, 0])
    addMesh(tube, worldBox(0.05, 0.05, 0.05), dark, [0.155, y, 0])
    // ファインダーの脚
    addMesh(tube, worldBox(0.02, 0.03, 0.06), dark, [-0.085, y * 0.45 + 0.02, 0.12], [0, 0.7, 0])
  }
  // 架台との合わせ板・鏡筒の継ぎ目・ピントのつまみ・ファインダーの対物側
  addMesh(tube, worldBox(0.03, 0.8, 0.07), dark, [0.15, 0.12, 0])
  for (const y of [-0.46, 0.74]) addMesh(tube, new CylinderGeometry(0.1375, 0.1375, 0.012, 40, 1, true), dark, [0, y, 0])
  addMesh(tube, new CylinderGeometry(0.018, 0.018, 0.17, 16), dark, [0, -0.6, 0.02], [0, 0, Math.PI / 2])
  addMesh(tube, new CylinderGeometry(0.038, 0.034, 0.12, 20), white, [-0.12, 0.33, 0.14])
  addMesh(tube, new CylinderGeometry(0.024, 0.024, 0.05, 16), white, [-0.12, -0.22, 0.14])
  telescope.add(tube)
  return telescope
}

/** 自分が住むアパート。正面は +Z、原点は正面下端の中央。自室は 2 階の左から2つ目。 */
export const OWN_WINDOW = { x: -1.15, y: 4.45, width: 0.74, height: 1.2 } as const

export interface Apartment {
  object: Group
  /** TV の光の強さ（0〜1）。自室の窓だけが光る。null は部屋ごと消灯 */
  setScreenLight(level: number | null): void
}

export function createApartment(library: SurfaceLibrary): Apartment {
  const object = new Group()
  const width = 11.2
  const height = 6.3
  const plaster = library.material('plaster', 0xa9a294)
  const frame = library.material('paintedMetal', 0x34373b, 0.5)
  const pale = library.material('paintedMetal', 0xb4b7b4)
  addMesh(object, worldBox(width, height, 5, 2.4), plaster, [0, height / 2, -2.5])
  const concrete = library.material('concrete', 0x8a8a86)
  addMesh(object, worldBox(width + 0.5, 0.22, 5.6), library.material('concrete', 0x77777a), [0, height + 0.1, -2.4])
  addMesh(object, worldBox(width + 0.04, 0.16, 0.1), concrete, [0, 3.15, 0.03])
  addMesh(object, worldBox(width + 0.04, 0.03, 0.16), concrete, [0, 3.24, 0.04])
  // 軒の鼻隠しと樋。集水器から縦樋へ落ちる
  addMesh(object, worldBox(width + 0.5, 0.18, 0.04), pale, [0, height + 0.02, 0.41])
  addMesh(object, extruded([[-0.06, 0.05], [-0.06, -0.03], [-0.03, -0.06], [0.03, -0.06], [0.06, -0.03], [0.06, 0.05]], width + 0.5), pale, [0, height - 0.02, 0.48], [0, Math.PI / 2, 0])
  addMesh(object, worldBox(width, 0.5, 0.06, 1.6), library.material('blockWall'), [0, 0.25, 0.02])

  // 明かりの消えた部屋。閉め方の違うカーテンが、ガラス越しに薄く見える
  const rooms = createPicture(1024, 416, 506, (ctx, w, h, random) => {
    for (let i = 0; i < 4; i++) {
      const [x0, pw] = [(i * w) / 4, w / 4]
      ctx.fillStyle = '#0b0f15'
      ctx.fillRect(x0, 0, pw, h)
      const [r, g, b] = [[74, 78, 86], [82, 74, 62], [60, 72, 78], [78, 80, 78]][i]
      for (const [from, to] of [[[0, 0.94], [0, 0.4], [0.58, 1], [0, 1]][i], [[0.96, 1], [0.76, 1], [0, 0], [0, 0]][i]]) {
        for (let x = from * pw; x < to * pw; x += 5) {
          const fold = 0.4 + 0.34 * Math.sin(x * 0.21 + i) + random() * 0.16
          ctx.fillStyle = `rgb(${r * fold}, ${g * fold}, ${b * fold})`
          ctx.fillRect(x0 + x, 0, 5, h * 0.985)
        }
      }
      // ガラスに映る夜空
      const sheen = ctx.createLinearGradient(x0, 0, x0 + pw, h)
      sheen.addColorStop(0, 'rgba(92, 108, 134, 0.34)')
      sheen.addColorStop(0.45, 'rgba(92, 108, 134, 0.04)')
      sheen.addColorStop(1, 'rgba(0, 0, 0, 0.3)')
      ctx.fillStyle = sheen
      ctx.fillRect(x0, 0, pw, h)
    }
  })
  const dark = new MeshStandardNodeMaterial({ map: rooms, roughness: 0.14 })
  const curtain = new MeshStandardNodeMaterial({ color: 0x39465c, roughness: 1 })
  // TV を背に、こちらを向いて座る人影まで見える室内
  const room = createPicture(256, 416, 505, (ctx, w, h) => {
    const wall = ctx.createLinearGradient(0, 0, 0, h)
    wall.addColorStop(0, '#5d7fb0')
    wall.addColorStop(0.55, '#9dc0ea')
    wall.addColorStop(1, '#dcecff')
    ctx.fillStyle = wall
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(18, 28, 48, 0.55)'
    ctx.fillRect(w * 0.6, h * 0.16, w * 0.24, h * 0.7)
    ctx.filter = 'blur(3px)'
    ctx.fillStyle = '#060a12'
    ctx.beginPath()
    ctx.ellipse(w * 0.55, h * 0.55, w * 0.125, h * 0.098, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(w * 0.5, h * 0.6, w * 0.1, h * 0.1)
    ctx.beginPath()
    ctx.moveTo(w * 0.2, h)
    ctx.quadraticCurveTo(w * 0.22, h * 0.7, w * 0.46, h * 0.67)
    ctx.lineTo(w * 0.64, h * 0.67)
    ctx.quadraticCurveTo(w * 0.88, h * 0.7, w * 0.9, h)
    ctx.fill()
    ctx.filter = 'none'
  })
  const lit = glow(0xffffff, 1, room)
  const xs = [-4.3, OWN_WINDOW.x, 1.75, 4.5]
  for (const [floor, y] of [1.55, OWN_WINDOW.y].entries()) {
    for (const [column, x] of xs.entries()) {
      const own = x === OWN_WINDOW.x && y === OWN_WINDOW.y
      const { width: w, height: h } = OWN_WINDOW
      const glass = new PlaneGeometry(w, h)
      if (!own) {
        const uvs = glass.getAttribute('uv')
        const part = (floor * 3 + column) % 4
        for (let i = 0; i < uvs.count; i++) uvs.setX(i, (part + uvs.getX(i)) / 4)
      }
      const pane = addMesh(object, glass, own ? lit : dark, [x, y, 0.015])
      pane.castShadow = false
      for (const dx of [-w / 2, 0, w / 2]) addMesh(object, worldBox(0.045, h + 0.08, 0.07), frame, [x + dx, y, 0.03])
      for (const dy of [-h / 2, h / 2]) addMesh(object, worldBox(w + 0.08, 0.05, 0.1), frame, [x, y + dy, 0.03])
      // 召し合わせで手前に重なる、片側の障子
      for (const dx of [0.03, w / 2 - 0.0375]) addMesh(object, worldBox(0.03, h - 0.04, 0.03), frame, [x + dx, y, 0.055])
      for (const dy of [-h / 2 + 0.05, h / 2 - 0.05]) addMesh(object, worldBox(w / 2, 0.035, 0.03), frame, [x + w / 4, y + dy, 0.055])
      // 外枠・水切り・霧除けの庇
      for (const dx of [-w / 2 - 0.05, w / 2 + 0.05]) addMesh(object, worldBox(0.05, h + 0.16, 0.12), pale, [x + dx, y, 0.05])
      addMesh(object, worldBox(w + 0.2, 0.04, 0.17), pale, [x, y - h / 2 - 0.06, 0.08], [0.12, 0, 0])
      addMesh(object, worldBox(w + 0.34, 0.03, 0.34), frame, [x, y + h / 2 + 0.16, 0.16], [0.2, 0, 0])
      for (const dx of [-w / 2 - 0.12, w / 2 + 0.12]) addMesh(object, worldBox(0.025, 0.11, 0.24), frame, [x + dx, y + h / 2 + 0.11, 0.12])
      // 自室と同じ、半開きのカーテン
      if (own) {
        addMesh(object, sheet(24, 1, [0.24, h], 1, (u, v) => [u * 0.24, v * (h - 0.02), Math.sin(u * 25) * 0.005]), curtain, [x - w / 2 + 0.02, y - h / 2 + 0.01, 0.024])
      }
      // 壁掛けの室外機と、壁の穴へ入る配管のカバー
      const unit = createOutdoorUnit(library, true)
      unit.position.set(x + 1.1, y - 0.95, 0.2)
      object.add(unit)
      for (const dx of [-0.27, 0.27]) {
        addMesh(object, worldBox(0.04, 0.04, 0.42), frame, [x + 1.1 + dx, y - 1.27, 0.21])
        addMesh(object, worldBox(0.04, 0.5, 0.04), frame, [x + 1.1 + dx, y - 1.4, 0.03])
        addRod(object, [x + 1.1 + dx, y - 1.6, 0.04], [x + 1.1 + dx, y - 1.29, 0.38], 0.014, frame)
      }
      addMesh(object, roundedBox([0.09, 1.15, 0.07], 0.011, 2), pale, [x + 1.56, y - 0.38, 0.035])
      addMesh(object, roundedBox([0.14, 0.09, 0.09], 0.011, 2), pale, [x + 1.52, y - 0.92, 0.045])
      // 換気口のフードと、下へ伸びた汚れ止めの板
      addMesh(object, new CylinderGeometry(0.09, 0.09, 0.09, 20), pale, [x + 0.86, y + 0.42, 0.045], [Math.PI / 2, 0, 0])
      addMesh(object, worldBox(0.14, 0.02, 0.05), frame, [x + 0.86, y + 0.36, 0.09])
    }
  }
  // 縦樋と、壁へ留める金具
  addMesh(object, new CylinderGeometry(0.045, 0.045, height - 0.3, 14), pale, [-2.7, height / 2 - 0.1, 0.1])
  addMesh(object, roundedBox([0.2, 0.2, 0.16], 0.02, 2), pale, [-2.7, height - 0.22, 0.12])
  addRod(object, [-2.7, height - 0.12, 0.12], [-2.7, height - 0.04, 0.46], 0.04, pale)
  for (const y of [0.9, 2.2, 3.7, 5]) addMesh(object, worldBox(0.14, 0.035, 0.12), frame, [-2.7, y, 0.07])
  // 壁を這う電線の管と、検針の計器
  addMesh(object, new CylinderGeometry(0.016, 0.016, 5.2, 8), pale, [3.55, 3.4, 0.03])
  for (const y of [1.3, 1.72]) {
    addMesh(object, roundedBox([0.2, 0.3, 0.12], 0.011, 2), pale, [3.55, y, 0.07])
    addMesh(object, worldBox(0.13, 0.1, 0.01), dark, [3.55, y + 0.05, 0.135])
  }
  return {
    object,
    setScreenLight(level) {
      lit.emissiveIntensity = level === null ? 0 : 0.25 + level * 1.5
      lit.color.setHex(level === null ? 0x0a0c10 : 0x888888)
    },
  }
}

export interface WorkTruck {
  object: Group
  update(time: number): void
}

/** 反射材の縞・番号札を並べた、作業車の後ろの表示。 */
const TRUCK_MARKS = { size: [1024, 256], stripes: [0, 0, 1024, 128], plate: [0, 128, 256, 128] } as const

/** 道路規制の作業車。荷台の矢印板と回転灯が +Z を向く。 */
export function createWorkTruck(library: SurfaceLibrary): WorkTruck {
  const object = new Group()
  const yellow = library.material('paintedMetal', 0xb87a10)
  const dark = library.material('paintedMetal', 0x1d2023, 0.4)
  const steel = library.material('paintedMetal', 0x8b9094, 0.5)
  const rubber = new MeshStandardNodeMaterial({ color: 0x131314, roughness: 0.92 })
  const glass = new MeshStandardNodeMaterial({ color: 0x0d1318, roughness: 0.1 })
  const marks = new MeshStandardNodeMaterial({
    map: createPicture(TRUCK_MARKS.size[0], TRUCK_MARKS.size[1], 64, (ctx, w) => {
      ctx.fillStyle = '#c7c5bb'
      ctx.fillRect(0, 0, w, 128)
      ctx.fillStyle = '#a81e18'
      for (let x = -128; x < w; x += 128) {
        ctx.beginPath()
        ctx.moveTo(x, 128)
        ctx.lineTo(x + 64, 128)
        ctx.lineTo(x + 192, 0)
        ctx.lineTo(x + 128, 0)
        ctx.fill()
      }
      ctx.fillStyle = '#b9bcb6'
      ctx.fillRect(0, 128, 256, 128)
      ctx.fillStyle = '#1d5a3c'
      ctx.textAlign = 'center'
      ctx.font = `700 26px ${JP_FONT}`
      ctx.fillText('東都 800', 128, 162)
      ctx.font = `900 62px ${JP_FONT}`
      ctx.fillText('・5 27', 132, 230)
    }),
    roughness: 0.4,
  })
  const mark = (w: number, h: number, [px, py, pw, ph]: readonly [number, number, number, number], at: Vec3): void => {
    const card = new PlaneGeometry(w, h)
    const uvs = card.getAttribute('uv')
    for (let i = 0; i < uvs.count; i++) uvs.setXY(i, (px + uvs.getX(i) * pw) / TRUCK_MARKS.size[0], 1 - (py + (1 - uvs.getY(i)) * ph) / TRUCK_MARKS.size[1])
    addMesh(object, card, marks, at)
  }

  // 車台・後ろの突入防止枠・泥よけ
  for (const x of [-0.42, 0.42]) addMesh(object, worldBox(0.1, 0.2, 5.4), dark, [x, 0.76, -2.55])
  for (const z of [-0.4, -1.7, -3]) addMesh(object, worldBox(1.9, 0.1, 0.1), dark, [0, 0.85, z])
  addMesh(object, worldBox(1.96, 0.13, 0.09), steel, [0, 0.55, 0.06])
  for (const x of [-0.6, 0.6]) addMesh(object, worldBox(0.07, 0.3, 0.07), dark, [x, 0.7, 0.04])
  mark(1.9, 0.11, TRUCK_MARKS.stripes, [0, 0.55, 0.106])
  mark(0.33, 0.165, TRUCK_MARKS.plate, [0, 0.8, 0.13])
  addMesh(object, worldBox(0.36, 0.2, 0.03), dark, [0, 0.8, 0.11])
  addMesh(object, roundedBox([0.36, 0.34, 0.8], 0.03), dark, [-0.86, 0.7, -2.6])
  addMesh(object, new CylinderGeometry(0.2, 0.2, 0.75, 20), steel, [0.86, 0.68, -2.6], [Math.PI / 2, 0, 0])

  // 荷台: 床と、倒せるあおり。あおりには横の折り目と、留め具が付く
  addMesh(object, worldBox(2.14, 0.1, 3.64), dark, [0, 0.96, -1.7])
  const gate = (length: number, at: Vec3, turn: number): void => {
    const panel = new Group()
    addMesh(panel, worldBox(length, 0.44, 0.035), yellow)
    for (const y of [-0.2, -0.07, 0.07, 0.2]) addMesh(panel, extruded([[-0.02, -0.016], [0.018, -0.028], [0.018, 0.028], [-0.02, 0.016]], length), yellow, [0, y, 0.022], [0, Math.PI / 2, 0])
    for (const x of [-length / 2 + 0.03, length / 2 - 0.03]) addMesh(panel, worldBox(0.06, 0.46, 0.07), yellow, [x, 0, 0.012])
    for (const x of [-length * 0.32, 0, length * 0.32]) {
      addMesh(panel, worldBox(0.05, 0.12, 0.05), dark, [x, -0.26, 0.02])
      addMesh(panel, new CylinderGeometry(0.018, 0.018, 0.12, 10), steel, [x, -0.31, 0.03], [0, 0, Math.PI / 2])
    }
    for (const x of [-length / 2 + 0.11, length / 2 - 0.11]) addMesh(panel, worldBox(0.05, 0.13, 0.03), steel, [x, 0.13, 0.055])
    panel.position.set(...at)
    panel.rotation.y = turn
    object.add(panel)
  }
  gate(2.12, [0, 1.24, 0.1], 0)
  for (const s of [-1, 1]) for (const z of [-0.78, -2.62]) gate(1.78, [s * 1.07, 1.24, z], (s * Math.PI) / 2)
  // 運転席を守る枠
  addMesh(object, worldBox(2.1, 0.75, 0.05), yellow, [0, 1.4, -3.5])
  for (const x of [-1, -0.34, 0.34, 1]) addMesh(object, worldBox(0.05, 1.2, 0.05), dark, [x, 1.6, -3.46])
  for (const y of [1.95, 2.2]) addMesh(object, worldBox(2.05, 0.05, 0.05), dark, [0, y, -3.46])
  // 積み荷: 発電機と、重ねた予備のコーン
  addMesh(object, roundedBox([0.8, 0.55, 0.55], 0.03), library.material('paintedMetal', 0x2f5a7a), [-0.5, 1.29, -1.2])
  for (let i = 0; i < 4; i++) addMesh(object, worldBox(0.5, 0.02, 0.01), dark, [-0.5, 1.2 + i * 0.06, -0.92])
  for (let i = 0; i < 3; i++) {
    const cone = createTrafficCone(library)
    cone.position.set(0.55, 1.02 + i * 0.09, -1.1)
    object.add(cone)
  }

  // 運転台: 横から見た形を車幅へ伸ばす
  const cab = extruded([[3.62, 0.75], [3.62, 2.46], [3.72, 2.56], [4.98, 2.56], [5.1, 2.48], [5.34, 1.62], [5.36, 0.75]], 2.04)
  addMesh(object, cab, yellow, [0, 0, 0], [0, Math.PI / 2, 0])
  addMesh(object, roundedBox([1.5, 0.5, 0.03], 0.012), dark, [0, 2.12, -3.61])
  addMesh(object, worldBox(1.38, 0.4, 0.02), glass, [0, 2.12, -3.6])
  for (const s of [-1, 1]) {
    addMesh(object, worldBox(0.012, 0.56, 0.92), dark, [s * 1.022, 2.08, -4.42])
    addMesh(object, worldBox(0.012, 0.48, 0.84), glass, [s * 1.026, 2.08, -4.42])
    for (const z of [-3.9, -4.95]) addMesh(object, worldBox(0.008, 1.55, 0.012), dark, [s * 1.021, 1.66, z])
    addMesh(object, worldBox(0.03, 0.035, 0.16), dark, [s * 1.03, 1.68, -4.05])
    // 後写鏡
    addRod(object, [s * 1.02, 2.3, -5.02], [s * 1.26, 2.24, -5.12], 0.012, dark)
    addMesh(object, roundedBox([0.18, 0.32, 0.06], 0.02), dark, [s * 1.28, 2.12, -5.12])
  }
  addMesh(object, worldBox(2.1, 0.3, 0.12), dark, [0, 0.72, -5.38])

  // 車輪: 溝のあるタイヤと、ボルトの並ぶ輪
  const tyre = new LatheGeometry([[0.2, -0.12], [0.3, -0.135], [0.38, -0.13], [0.415, -0.105], [0.42, -0.055], [0.405, -0.05], [0.405, -0.035], [0.42, -0.03], [0.42, 0.03], [0.405, 0.035], [0.405, 0.05], [0.42, 0.055], [0.415, 0.105], [0.38, 0.13], [0.3, 0.135], [0.2, 0.12]].map(([r, y]) => new Vector2(r, y)), 40)
  for (const s of [-1, 1]) {
    for (const z of [-0.9, -4.5]) {
      const x = s * 0.9
      addMesh(object, tyre.clone(), rubber, [x, 0.42, z], [0, 0, Math.PI / 2])
      if (z > -2) addMesh(object, tyre.clone(), rubber, [x - s * 0.29, 0.42, z], [0, 0, Math.PI / 2])
      addMesh(object, new CylinderGeometry(0.225, 0.225, 0.05, 28), steel, [x + s * 0.06, 0.42, z], [0, 0, Math.PI / 2])
      addMesh(object, new CylinderGeometry(0.09, 0.1, 0.09, 20), steel, [x + s * 0.11, 0.42, z], [0, 0, Math.PI / 2])
      for (let i = 0; i < 8; i++) addMesh(object, new CylinderGeometry(0.016, 0.016, 0.04, 6), dark, [x + s * 0.1, 0.42 + Math.sin(i * 0.785) * 0.155, z + Math.cos(i * 0.785) * 0.155], [0, 0, Math.PI / 2])
      addMesh(object, worldBox(0.34, 0.03, 1.05), dark, [x, 0.89, z])
    }
    addMesh(object, worldBox(0.36, 0.36, 0.012), rubber, [s * 0.86, 0.5, -0.3])
  }
  tyre.dispose()
  // 尾灯: 赤・橙・白のレンズ
  const red = glow(0xff2414, 1.1)
  for (const s of [-1, 1]) {
    addMesh(object, worldBox(0.5, 0.16, 0.05), dark, [s * 0.68, 0.82, 0.1])
    addMesh(object, roundedBox([0.2, 0.12, 0.03], 0.01), red, [s * 0.8, 0.82, 0.125]).castShadow = false
    addMesh(object, roundedBox([0.12, 0.12, 0.03], 0.01), library.material('paintedMetal', 0xb8681a), [s * 0.62, 0.82, 0.125])
    addMesh(object, roundedBox([0.1, 0.12, 0.03], 0.01), library.material('paintedMetal', 0xb9bcbe), [s * 0.49, 0.82, 0.125])
  }

  // 荷台の後ろに立てた矢印板
  const arrows = createPicture(1024, 512, 61, (ctx, w, h) => {
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#ffb01e'
    for (let i = 0; i < 3; i++) {
      for (let k = -5; k <= 5; k++) {
        for (let layer = 0; layer < 3; layer++) {
          ctx.beginPath()
          ctx.arc(130 + i * 310 + Math.abs(k) * 34 + layer * 38, h / 2 + k * 40, 14, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
  })
  addMesh(object, roundedBox([2.2, 1.18, 0.1], 0.02), dark, [0, 2.4, 0.02])
  const board = glow(0xffffff, 0, arrows)
  addMesh(object, new PlaneGeometry(2.06, 1.04), board, [0, 2.4, 0.08])
  for (const y of [1.84, 2.96]) addMesh(object, worldBox(2.2, 0.05, 0.05), steel, [0, y, 0.09])
  for (const x of [-1.08, 1.08]) addMesh(object, worldBox(0.05, 1.18, 0.05), steel, [x, 2.4, 0.09])
  for (const x of [-0.8, 0.8]) {
    addMesh(object, worldBox(0.07, 1.6, 0.07), dark, [x, 1.8, -0.06])
    addRod(object, [x, 2.5, -0.08], [x, 1.05, -0.75], 0.025, dark)
  }
  // 屋根の回転灯
  const beacon = glow(0xff9a14, 0)
  addMesh(object, worldBox(1.8, 0.05, 0.16), dark, [0, 2.59, -4.4])
  for (const x of [-0.75, 0.75]) {
    addMesh(object, new CylinderGeometry(0.11, 0.115, 0.03, 20), dark, [x, 2.61, -4.4])
    addMesh(object, new LatheGeometry([[0.1, 0], [0.098, 0.1], [0.07, 0.145], [0, 0.16]].map(([r, y]) => new Vector2(r, y)), 20), beacon, [x, 2.62, -4.4])
  }
  return {
    object,
    update(time) {
      board.emissiveIntensity = time % 1.3 < 0.85 ? 2.4 : 0.05
      beacon.emissiveIntensity = 2 + 14 * Math.max(0, Math.sin(time * 6.5)) ** 4
    },
  }
}

/** 門型の案内標識。原点は路面の中央。 */
export function createGantry(library: SurfaceLibrary, span: number): Group {
  const gantry = new Group()
  const steel = library.material('paintedMetal', 0x8b9496, 0.3)
  for (const x of [-span / 2, span / 2]) {
    addMesh(gantry, new CylinderGeometry(0.15, 0.19, 6.5, 20), steel, [x, 3.25, 0])
    addMesh(gantry, worldBox(0.6, 0.06, 0.6), steel, [x, 0.03, 0])
    for (const [dx, dz] of [[0.2, 0.2], [-0.2, 0.2], [0.2, -0.2], [-0.2, -0.2]]) addMesh(gantry, new CylinderGeometry(0.03, 0.03, 0.08, 6), steel, [x + dx, 0.09, dz])
  }
  // 前後2面の梁を、斜めの材でつなぐ
  for (const z of [-0.28, 0.28]) {
    for (const y of [5.4, 6.3]) addMesh(gantry, new CylinderGeometry(0.075, 0.075, span, 12), steel, [0, y, z], [0, 0, Math.PI / 2])
    let up = false
    for (let x = -span / 2; x < span / 2 - 0.5; x += 0.93) {
      addRod(gantry, [x, up ? 6.3 : 5.4, z], [x + 0.93, up ? 5.4 : 6.3, z], 0.035, steel)
      up = !up
    }
  }
  for (let x = -span / 2; x <= span / 2; x += 1.86) for (const y of [5.4, 6.3]) addMesh(gantry, worldBox(0.05, 0.05, 0.56), steel, [x, y, 0])
  const message = createSign(1024, 320, 62, '#050505', '#ffa51e', ['集中工事 夜間通行止', '0時 ― 5時'])
  const housing = library.material('paintedMetal', 0x3a4043, 0.4)
  addMesh(gantry, roundedBox([5.3, 1.76, 0.24], 0.03), housing, [-1.2, 5.6, 0.42])
  addMesh(gantry, worldBox(5.3, 0.05, 0.22), housing, [-1.2, 6.46, 0.62])
  for (const x of [-3.6, 1.2]) addMesh(gantry, worldBox(0.1, 1.9, 0.08), steel, [x, 5.6, 0.32])
  addMesh(gantry, new PlaneGeometry(5, 1.5), glow(0xffffff, 1.5, message), [-1.2, 5.6, 0.55])
  return gantry
}

export interface RiverWater {
  object: Group
  /** flood は 0 で平常、1 で橋を飲み込む赤い濁流。offset は流れた距離（m） */
  setFlow(offset: number, flood: number): void
}

/** 川面。-Z 側が上流で、普段は手前へ流れてくる。bridgeZ の橋脚まわりには泡が立つ。 */
/** sky は、浅い角度の波に映る空の色と、その強さ。detail は、うねりとさざ波の模様を重ねる回数。画面に広く映るほど重い。 */
export function createRiverWater(width: number, length: number, bridgeZ: number, sky = { tint: 0x434a5c, strength: 0.62 }, detail = { swell: 4, ripple: 3 }): RiverWater {
  const object = markDynamic(new Group())
  const travel = uniform(0)
  const surge = uniform(0)
  const world = positionWorld.xz
  // うねりの模様を、流れの向きへ引き伸ばす
  const streak = vec3(world.x.mul(0.75), world.y.sub(travel).mul(0.2), time.mul(0.12))
  const swell = mx_fractal_noise_float(streak, detail.swell)
  // 平常時のさざ波は、流れと直交する細い峰になる。濁流では粗く乱れる
  const across = mix(float(1.3), float(2.6), surge)
  const along = mix(float(3.4), float(1.1), surge)
  const ripple = vec3(world.x.mul(across), world.y.sub(travel).mul(along), time.mul(0.5))
  const distance = positionWorld.sub(cameraPosition).length()
  // 遠くの波は1画素より細かくなり、ちらつくため、なだらかにする
  const near = smoothstep(46, 7, distance).mul(0.8).add(0.2)
  const slope = vec2(
    mx_fractal_noise_float(ripple, detail.ripple).mul(mix(float(0.55), float(1), surge)).add(swell.mul(0.5).mul(mix(float(0.35), float(1), surge))),
    mx_fractal_noise_float(ripple.add(vec3(19, 7, 0)), detail.ripple).add(swell.mul(0.5).mul(mix(float(0.35), float(1), surge))),
  ).mul(mix(near.mul(0.34), float(0.55), surge))

  const material = new MeshStandardNodeMaterial({ metalness: 0 })
  const calm = mix(color(0x0a1215), color(0x121e22), swell.add(0.5))
  const blood = mix(color(0x3a0204), color(0x7c0806), swell.mul(1.2).add(0.5))
  const wake = smoothstep(5, 0, abs(world.y.sub(bridgeZ))).mul(surge)
  const foam = smoothstep(0.34, 0.66, swell.add(slope.x.mul(0.45)).add(wake.mul(0.22))).mul(surge)
  material.colorNode = mix(mix(calm, blood, surge), color(0x8a3a34), foam.mul(0.7))
  // 夜の照明だけでは沈むため、赤い水自体をわずかに光らせる
  // 平常時は、浅い角度で見る波の背ほど、街明かりの残る夜空を映す
  const facing = cameraPosition.sub(positionWorld).normalize().dot(vec3(slope.x.negate(), 1, slope.y.negate()).normalize()).max(0)
  const mirrored = color(sky.tint).mul(float(1).sub(facing).pow(4)).mul(float(1).sub(surge)).mul(sky.strength)
  material.emissiveNode = blood.mul(surge).mul(0.14).add(mirrored)
  // 赤い水は、空を映すと薄紫に見えるため、つやを抑える
  material.roughnessNode = mix(mix(float(0.16), float(0.5), surge), float(0.65), foam)
  material.normalNode = normalMap(vec3(slope, 1).normalize().mul(0.5).add(0.5), vec2(1, 1))
  material.positionNode = positionLocal.add(vec3(0, swell.mul(surge.mul(0.45).add(0.06)), 0))
  const geometry = new PlaneGeometry(width, length, 90, 160).rotateX(-Math.PI / 2)
  addMesh(object, geometry, material).castShadow = false
  return {
    object,
    setFlow(offset, flood) {
      travel.value = offset
      surge.value = flood
    },
  }
}

/** 欄干のある桁橋。長さは X 方向、原点は橋面の中央。 */
export function createBridge(library: SurfaceLibrary, span: number, clearance: number): Group {
  const bridge = new Group()
  const concrete = library.material('weathered', 0xa6a49c)
  const rail = library.material('paintedMetal', 0x5f7a70, 0.4)
  const girder = library.material('paintedMetal', 0x4f6660, 0.2)
  const wet = library.material('concrete', 0x45473f)
  addMesh(bridge, worldBox(span, 0.42, 4.4), concrete, [0, -0.21, 0])
  // 床版の下に、桁が4本。外側の桁には、縦の補強材が並ぶ
  addMesh(bridge, worldBox(span, 0.08, 4.2), wet, [0, -0.46, 0])
  for (const z of [-1.42, -0.5, 0.5, 1.42]) {
    addMesh(bridge, worldBox(span, 0.52, 0.05), girder, [0, -0.76, z])
    addMesh(bridge, worldBox(span, 0.05, 0.3), girder, [0, -1.03, z])
  }
  for (const s of [-1, 1]) {
    for (let x = -span / 2 + 0.8; x < span / 2; x += 1.6) addMesh(bridge, worldBox(0.03, 0.5, 0.12), girder, [x, -0.76, s * 1.5])
    // 継ぎ手の当て板と、排水の管
    for (const x of [-span * 0.33, 0.4, span * 0.33]) addMesh(bridge, worldBox(0.7, 0.4, 0.02), girder, [x, -0.76, s * 1.46])
    for (const x of [-span * 0.32, -span * 0.02, span * 0.3]) addMesh(bridge, new CylinderGeometry(0.05, 0.05, 0.75, 12), rail, [x, -0.75, s * 1.95])
    // 床版のふちの、水切りと伸縮目地
    addMesh(bridge, worldBox(span, 0.05, 0.06), concrete, [0, -0.4, s * 2.21])
    for (const x of [-span * 0.2, span * 0.2]) addMesh(bridge, worldBox(0.05, 0.62, 0.02), wet, [x, -0.1, s * 2.205])
  }
  // 橋脚: 張り出した頭・沓・水に濡れた裾
  for (const x of [-span * 0.2, span * 0.2]) {
    addMesh(bridge, worldBox(0.95, clearance + 0.8, 3), concrete, [x, -1.6 - (clearance + 0.8) / 2, 0])
    addMesh(bridge, extruded([[-0.8, 0], [0.8, 0], [0.8, -0.22], [0.48, -0.5], [-0.48, -0.5], [-0.8, -0.22]], 3.06), concrete, [x, -1.14, 0])
    for (const z of [-1.35, -0.5, 0.5, 1.35]) addMesh(bridge, worldBox(0.4, 0.1, 0.26), wet, [x, -1.09, z])
    addMesh(bridge, worldBox(0.97, 0.5, 3.02), wet, [x, -clearance + 0.12, 0])
  }
  for (const z of [-2.1, 2.1]) {
    addMesh(bridge, worldBox(span, 0.18, 0.2), concrete, [0, 0.09, z])
    for (const y of [0.6, 1.05]) addMesh(bridge, worldBox(span, 0.07, 0.07), rail, [0, y, z])
    for (let x = -span / 2; x <= span / 2; x += 1.1) {
      addMesh(bridge, worldBox(0.07, 1, 0.07), rail, [x, 0.55, z])
      addMesh(bridge, worldBox(0.16, 0.025, 0.16), rail, [x, 0.19, z])
    }
  }
  return bridge
}

/** 川の片側の護岸。長さは Z 方向で、原点は川の中央の水面。side は 1 で右岸（+X）、top は岸の上の高さ。 */
export function createRevetment(library: SurfaceLibrary, side: number, length: number, top: number): Group {
  const bank = new Group()
  const concrete = library.material('weathered', 0x97958d)
  const wet = library.material('concrete', 0x474a40)
  const steel = library.material('paintedMetal', 0x8f979a, 0.3)
  // 斜面の座標。x は斜面を上る向き、y は面の外向き
  const slope = new Group()
  slope.position.set(side * 12, 1.7, 0)
  slope.rotation.z = side * 0.68
  addMesh(slope, turnUv(worldBox(6.4, 0.4, length, 3)), library.material('blockWall', 0x8f8f89))
  // コンクリートの枠と、伸縮目地
  for (const x of [-0.75, 1.15]) addMesh(slope, worldBox(0.26, 0.4, length), concrete, [side * x, 0.045, 0])
  for (let z = -length / 2 + 2.5; z < length / 2; z += 5) addMesh(slope, turnUv(worldBox(6.3, 0.4, 0.26)), concrete, [0, 0.05, z])
  // 水ぎわは、濡れて黒ずむ
  addMesh(slope, worldBox(1.15, 0.02, length), wet, [side * -2.35, 0.198, 0])
  // 水抜きの管と、そこから伝った跡
  for (let z = -length / 2 + 5; z < length / 2; z += 5) {
    addMesh(slope, new CylinderGeometry(0.075, 0.075, 0.16, 14, 1, true), steel, [side * 0.1, 0.24, z])
    addMesh(slope, new CylinderGeometry(0.06, 0.06, 0.02, 14), wet, [side * 0.1, 0.2, z])
    addMesh(slope, worldBox(0.75, 0.01, 0.1), wet, [side * -0.4, 0.2, z])
  }
  // 点検の階段
  for (let i = 0; i < 15; i++) {
    const step = addMesh(slope, worldBox(0.3, 0.28, 1.3), concrete, [side * (-2.7 + i * 0.4), 0.27, 34.4])
    step.rotation.z = -side * 0.68
  }
  for (const z of [33.62, 35.18]) addMesh(slope, turnUv(worldBox(6.1, 0.5, 0.22)), concrete, [0, 0.16, z])
  bank.add(slope)
  // 裾の根固めと、上の笠
  for (let z = -length / 2 + 1.5; z < length / 2; z += 3) addMesh(bank, worldBox(0.9, 0.7, 2.94), wet, [side * 9.5, -0.14, z])
  addMesh(bank, worldBox(0.55, 0.3, length), concrete, [side * 14.42, top - 0.02, 0])
  // 転落防止の柵
  for (let z = -length / 2 + 1; z < length / 2; z += 2) addMesh(bank, worldBox(0.07, 1, 0.07), steel, [side * 14.5, top + 0.6, z])
  for (const y of [0.45, 0.78, 1.08]) addMesh(bank, new CylinderGeometry(0.026, 0.026, length, 8), steel, [side * 14.5, top + y, 0], [Math.PI / 2, 0, 0])
  // 枠の目地に根を張った草
  const random = createRandom(97 + side)
  const tufts = Array.from({ length: 80 }, (): Vec3 => {
    const x = [-1.7, -0.6, 1.3, 2.9][Math.floor(random() * 4)] + random() * 0.12
    const y = 1.7 + Math.sin(0.68) * x + 0.16
    return [side * (12 + Math.cos(0.68) * x - 0.12), y, (random() - 0.5) * length]
  })
  addMesh(bank, createGrassTufts(tufts, 9, 0.34, 98 + side), library.material('plant', 0x5d5c34)).castShadow = false
  return bank
}

/** 水位を読む量水標。原点は平常時の水面。 */
export function createWaterGauge(height: number): Group {
  const gauge = new Group()
  const scale = createPicture(128, 1024, 63, (ctx, w, h) => {
    ctx.fillStyle = '#e8e8e2'
    ctx.fillRect(0, 0, w, h)
    ctx.font = `900 64px ${JP_FONT}`
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 ? '#c22a20' : '#16181c'
      ctx.fillRect(0, (i * h) / 10, w * 0.42, h / 20)
      ctx.fillText(String(5 - i * 0.5).slice(-1), w * 0.56, ((i + 0.62) * h) / 10)
    }
  })
  addMesh(gauge, new PlaneGeometry(0.34, height), new MeshStandardNodeMaterial({ map: scale, color: 0x8a8a86, roughness: 0.8 }), [0, height / 2, 0])
  return gauge
}

/** 隣の線路までの間隔（m） */
export const TRACK_GAP = 3.7

/** 屋根つきのホーム。線路は +X 側、奥行きは -Z 方向。原点はホーム端の床面。sidings は、隣に並ぶ線路の数。 */
export function createPlatform(library: SurfaceLibrary, length: number, sidings = 0): Group {
  const platform = new Group()
  const wide = sidings * TRACK_GAP
  const lines = Array.from({ length: sidings + 1 }, (_, i) => i * TRACK_GAP)
  const concrete = library.material('concrete', 0x86857f)
  const joint = library.material('concrete', 0x3c3c3a)
  const steel = library.material('paintedMetal', 0x77817f, 0.2)
  const dark = library.material('paintedMetal', 0x2b3033, 0.3)
  const z = -length / 2 + 6
  const near = z + length / 2
  // 遠くの細かい部品は、霧に沈んで見えない
  const fine = near - Math.min(length, 30)
  addMesh(platform, worldBox(6, 1.1, length, 2.4), concrete, [-3, -0.55, z])
  // 床の目地
  for (let k = near - 2; k > near - length; k -= 3) addMesh(platform, worldBox(5.05, 0.004, 0.016), joint, [-3.68, 0.001, k])
  addMesh(platform, worldBox(0.016, 0.004, length), joint, [-3.1, 0.001, z])
  // 点字ブロックと白線。ホームの内側に1本、線の突起が付く
  addMesh(platform, worldBox(0.4, 0.012, length, 0.4), library.material('tactile'), [-0.95, 0.006, z])
  addMesh(platform, worldBox(0.12, 0.01, length), library.material('paintedMetal', 0xb9b9b3), [-0.5, 0.005, z])
  // 縁の笠石は、滑り止めの溝を切った板が並ぶ
  addMesh(platform, worldBox(0.36, 0.1, length), library.material('concrete', 0xa3a19a), [-0.12, -0.04, z])
  for (const x of [-0.22, -0.17, -0.12]) addMesh(platform, worldBox(0.012, 0.004, length), joint, [x, 0.011, z])
  for (let k = near - 1; k > fine; k -= 1) addMesh(platform, worldBox(0.37, 0.102, 0.012), joint, [-0.12, -0.039, k])

  // 線路: 砕石・まくらぎ・レール・留め具
  addMesh(platform, worldBox(5 + wide, 0.2, length, 1.5), library.material('gravel', 0xb0a89e), [2.5 + wide / 2, -1.2, z])
  const sleeper = extruded([[-0.13, -0.09], [0.13, -0.09], [0.1, 0.06], [-0.1, 0.06]], 1.95)
  const rust = library.material('paintedMetal', 0x6e4f3c, 0.3)
  for (let k = near; k > near - length; k -= 0.65) {
    for (const line of lines) {
      addMesh(platform, sleeper.clone(), concrete, [1.3 + line, -1.09, k], [0, Math.PI / 2, 0])
      if (k > fine) for (const x of [0.75, 1.85]) addMesh(platform, worldBox(0.24, 0.035, 0.12), rust, [x + line, -1.02, k])
    }
  }
  sleeper.dispose()
  const rail: readonly (readonly [number, number])[] = [[-0.065, -0.075], [0.065, -0.075], [0.065, -0.062], [0.012, -0.045], [0.012, 0.032], [0.034, 0.045], [0.034, 0.075], [-0.034, 0.075], [-0.034, 0.045], [-0.012, 0.032], [-0.012, -0.045], [-0.065, -0.062]]
  for (const x of lines.flatMap((line) => [0.75 + line, 1.85 + line])) {
    addMesh(platform, extruded(rail, length), rust, [x, -0.98, z])
    addMesh(platform, worldBox(0.05, 0.003, length), library.material('paintedMetal', 0xd0cfcc, 0.7), [x, -0.904, z])
  }

  // 向かいの擁壁: 控え柱・笠・ケーブルの棚・駅名標
  addMesh(platform, worldBox(0.3, 5, length, 1.6), library.material('blockWall', 0xa9aaa6), [4.6 + wide, 1.2, z])
  addMesh(platform, worldBox(0.5, 0.22, length), library.material('concrete', 0x86857f), [4.55 + wide, 3.76, z])
  addMesh(platform, worldBox(0.5, 0.35, length), concrete, [4.35 + wide, -0.95, z])
  for (let k = near - 1; k > near - length; k -= 4) {
    addMesh(platform, worldBox(0.2, 5, 0.42, 2), library.material('weathered', 0x8f8f8a), [4.42 + wide, 1.2, k])
    addMesh(platform, worldBox(0.24, 0.62, 0.05), dark, [4.3 + wide, -0.32, k + 0.3])
  }
  for (const [y, r] of [[-0.55, 0.04], [-0.42, 0.03], [-0.27, 0.045], [-0.12, 0.025]] as const) addMesh(platform, new CylinderGeometry(r, r, length, 8), dark, [4.24 + wide, y, z], [Math.PI / 2, 0, 0])
  const station = createPicture(768, 288, 66, (ctx, w, h) => {
    ctx.fillStyle = '#c9cbc6'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#23508c'
    ctx.fillRect(0, h * 0.68, w, h * 0.13)
    ctx.fillStyle = '#1c232c'
    ctx.textAlign = 'center'
    ctx.font = `900 108px ${JP_FONT}`
    ctx.fillText('中　央', w / 2, h * 0.44)
    ctx.font = `600 34px ${JP_FONT}`
    ctx.fillText('ちゅうおう', w / 2, h * 0.61)
    ctx.font = `600 34px ${JP_FONT}`
    ctx.fillText('CHUO', w / 2, h * 0.94)
  })
  const nameplate = new MeshStandardNodeMaterial({ map: station, roughness: 0.4 })
  for (const k of [-5, -17]) {
    addMesh(platform, worldBox(0.06, 0.96, 2.4), dark, [4.32 + wide, 0.95, k])
    addMesh(platform, new PlaneGeometry(2.3, 0.86), nameplate, [4.285 + wide, 0.95, k], [0, -Math.PI / 2, 0])
  }

  // 屋根: 折板と母屋・樋。梁は柱ごとに1本
  const ridge = [0, 0, 1, 1]
  const columns = Math.round((near - fine) / 0.4) * 4
  const folded = sheet(columns, 1, [near - fine, 5.6], 2, (u, v) => [0.1 - v * 5.6, 3.22 + ridge[Math.round(u * columns) % 4] * 0.09, fine + u * (near - fine)])
  const roof = library.material('paintedMetal', 0x565e60)
  addMesh(platform, folded, roof)
  if (fine > near - length) addMesh(platform, worldBox(5.6, 0.03, fine - near + length, 2), roof, [-2.7, 3.28, (fine + near - length) / 2])
  for (const x of [-0.5, -2.3, -3.9, -5.2]) addMesh(platform, worldBox(0.07, 0.11, length), steel, [x, 3.17, z])
  addMesh(platform, extruded([[-0.09, 0.14], [-0.09, -0.1], [-0.05, -0.15], [0.05, -0.15], [0.09, -0.1], [0.09, 0.14]], length), steel, [0.08, 3.14, z])
  const tube = glow(0xe6f2ff, 7)
  for (let k = 3; k > 6 - length; k -= 5) {
    // 柱: 根巻き・帯・番号札・梁を支える方杖
    addMesh(platform, worldBox(0.24, 3.2, 0.24), steel, [-3.1, 1.6, k])
    addMesh(platform, roundedBox([0.36, 0.16, 0.36], 0.02), concrete, [-3.1, 0.08, k])
    addMesh(platform, worldBox(0.25, 0.12, 0.25), library.material('paintedMetal', 0x2c5f94), [-3.1, 2.42, k])
    addMesh(platform, worldBox(0.3, 0.02, 0.3), steel, [-3.1, 2.99, k])
    addMesh(platform, worldBox(5.4, 0.18, 0.05), steel, [-2.7, 3.08, k])
    for (const y of [3, 3.16]) addMesh(platform, worldBox(5.4, 0.025, 0.16), steel, [-2.7, y, k])
    for (const s of [-1, 1]) addMesh(platform, worldBox(0.72, 0.07, 0.07), steel, [-3.1 + s * 0.36, 2.78, k], [0, 0, s * 0.72])
    // 蛍光灯: 傘と両端の口金
    addMesh(platform, extruded([[-0.13, 0], [-0.05, 0.06], [0.05, 0.06], [0.13, 0], [0.12, 0], [0.04, 0.045], [-0.04, 0.045], [-0.12, 0]], 1.4), steel, [-1.6, 3.07, k - 2.4])
    addMesh(platform, new CylinderGeometry(0.02, 0.02, 1.25, 8), tube, [-1.6, 3.06, k - 2.4], [Math.PI / 2, 0, 0]).castShadow = false
    for (const s of [-1, 1]) addMesh(platform, worldBox(0.05, 0.07, 0.04), steel, [-1.6, 3.08, k - 2.4 + s * 0.65])
  }
  addMesh(platform, worldBox(0.06, 0.05, length), steel, [-1.6, 3.15, z])
  // 吊り下げの案内板
  const guide = createPicture(1024, 276, 65, (ctx, w, h) => {
    ctx.fillStyle = '#d6d8d3'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#23508c'
    ctx.fillRect(0, h * 0.86, w, h * 0.14)
    ctx.beginPath()
    ctx.roundRect(36, 34, 250, 170, 20)
    ctx.fill()
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.fillStyle = '#eef0ec'
    ctx.font = `900 92px ${JP_FONT}`
    ctx.fillText('3番線', 161, 124, 226)
    ctx.fillStyle = '#1a2430'
    ctx.textAlign = 'left'
    ctx.font = `900 112px ${JP_FONT}`
    ctx.fillText('霧ヶ浜 方面', 326, 100, 660)
    ctx.font = `600 40px ${JP_FONT}`
    ctx.fillText('for Kirigahama', 332, 192)
  })
  const lit = glow(0xffffff, 0.2, guide)
  lit.color.setHex(0x2c2c2c)
  lit.roughness = 1
  addMesh(platform, roundedBox([2.1, 0.62, 0.14], 0.02), dark, [-1.9, 2.66, -3.4])
  addMesh(platform, new PlaneGeometry(2, 0.54), lit, [-1.9, 2.66, -3.325])
  for (const x of [-2.7, -1.1]) addMesh(platform, new CylinderGeometry(0.018, 0.018, 0.3, 8), steel, [x, 3.05, -3.4])
  return platform
}

/** 工事用のバルーン投光器。原点は足元、明かりは高さ 3.4m。 */
export function createBalloonLight(library: SurfaceLibrary): Group {
  const stand = new Group()
  const steel = library.material('paintedMetal', 0x8b9193, 0.3)
  const dark = library.material('paintedMetal', 0x23272a, 0.3)
  addMesh(stand, new CylinderGeometry(0.028, 0.028, 2, 12), steel, [0, 2, 0])
  addMesh(stand, new CylinderGeometry(0.04, 0.04, 1.6, 12), steel, [0, 0.95, 0])
  addMesh(stand, new CylinderGeometry(0.055, 0.055, 0.1, 12), dark, [0, 1.75, 0])
  // 三脚と、重しを兼ねた発電機
  for (let i = 0; i < 3; i++) {
    const [x, z] = [Math.sin(i * 2.094 + 0.5) * 0.62, Math.cos(i * 2.094 + 0.5) * 0.62]
    addRod(stand, [0, 1.1, 0], [x, 0.03, z], 0.018, steel)
    addRod(stand, [0, 0.42, 0], [x * 0.62, 0.42, z * 0.62], 0.012, steel)
    addMesh(stand, new CylinderGeometry(0.05, 0.05, 0.03, 10), dark, [x, 0.015, z])
  }
  // 布の球: 縫い目で割れた丸みで、縁ほど暗い
  const cloth = new MeshBasicNodeMaterial()
  const seam = abs(uv().x.mul(12).fract().sub(0.5)).mul(2)
  const rim = normalView.dot(positionViewDirection).max(0)
  cloth.colorNode = color(0xffeccb).mul(rim.pow(0.8).mul(0.95).add(0.16)).mul(smoothstep(1, 0.9, seam).mul(0.4).add(0.6))
  const profile = Array.from({ length: 17 }, (_, i) => {
    const a = (i / 16 - 0.5) * Math.PI
    return new Vector2(Math.max(Math.cos(a), 0.12) * 0.37, Math.sin(a) * 0.31)
  })
  addMesh(stand, new LatheGeometry(profile, 36), cloth, [0, 3.4, 0]).castShadow = false
  addMesh(stand, new CylinderGeometry(0.1, 0.13, 0.14, 20), dark, [0, 3.06, 0])
  addMesh(stand, new CylinderGeometry(0.05, 0.06, 0.04, 16), dark, [0, 3.72, 0])
  addMesh(stand, new TorusGeometry(0.375, 0.008, 6, 36), dark, [0, 3.4, 0], [Math.PI / 2, 0, 0])
  return stand
}
