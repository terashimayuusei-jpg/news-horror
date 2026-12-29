import {
  BufferGeometry,
  CircleGeometry,
  Color,
  type ColorRepresentation,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  type PointLight,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  type Texture,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three/webgpu'
import { color, mix, normalView, smoothstep } from 'three/tsl'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import { addMesh, clamp01, glow, loft, markDynamic, mergeStatic, type Ring, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createRelief, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { createPicture, createRandom, type Ctx } from '../textures.ts'
import { createLoadedShade, type ShadeModel } from './characters.ts'
import { addRod } from './street.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
const MINCHO_FONT = '"Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'

/** 異変で見た目が変わる小物。target は指摘できる部分で、画面上の判定の範囲になる。 */
export interface PropModel {
  object: Group
  target: Group
  /** 正常な姿と異変の姿を切り替える */
  setCorrupted(corrupted: boolean): void
}

/** 同じ形に正常な絵と異変の絵を貼った2枚を重ね、片方だけを見せる。 */
function addSwappable(
  parent: Group,
  geometry: BufferGeometry,
  materials: readonly [normal: Material, corrupted: Material],
  position: Vec3 = [0, 0, 0],
): (corrupted: boolean) => void {
  const faces = materials.map((material) => markDynamic(addMesh(parent, geometry.clone(), material, position)))
  geometry.dispose()
  const show = (corrupted: boolean): void => {
    faces[0].visible = !corrupted
    faces[1].visible = corrupted
  }
  show(false)
  return show
}

/** 頂点ごとに色を塗る。pick には形の中の位置（m）を渡す。塗り分けを、材質を増やさずに1つの物へまとめるために使う。 */
function tinted(geometry: BufferGeometry, pick: ColorRepresentation | ((x: number, y: number, z: number) => Color)): BufferGeometry {
  const position = geometry.getAttribute('position')
  const plain = typeof pick === 'function' ? null : new Color(pick)
  const colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    const at = typeof pick === 'function' ? pick(position.getX(i), position.getY(i), position.getZ(i)) : plain
    at?.toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}

/** のぼり旗。正面は +Z で、text は縦書きの3文字。原点は足元。ANM-31 では文字が corrupted に変わる。 */
export function createNobori(library: SurfaceLibrary, text: string, corrupted = text): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const paint = (label: string): MeshStandardNodeMaterial => {
    const picture = createPicture(256, 768, 12, (ctx, w, h) => {
      ctx.fillStyle = '#b3161c'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#f2ead8'
      ctx.fillRect(14, 14, w - 28, h - 28)
      ctx.fillStyle = '#b3161c'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `900 212px ${MINCHO_FONT}`
      ;[...label].forEach((char, i) => ctx.fillText(char, w / 2, 140 + i * 246))
    })
    const cloth = glow(0xffffff, 0.12, picture)
    cloth.roughness = 0.9
    cloth.side = DoubleSide
    return cloth
  }
  const setCorrupted = addSwappable(target, new PlaneGeometry(0.62, 1.8), [paint(text), paint(corrupted)], [0.33, 1.42, 0])
  object.add(target)
  const pole = library.material('paintedMetal', 0xd8dadc, 0.3)
  addMesh(object, new CylinderGeometry(0.014, 0.014, 2.4, 10), pole, [0, 1.2, 0])
  addMesh(object, new CylinderGeometry(0.01, 0.01, 0.68, 8), pole, [0.32, 2.34, 0], [0, 0, Math.PI / 2])
  addMesh(object, new CylinderGeometry(0.17, 0.2, 0.12, 24), library.material('concrete', 0x8b8a88), [0, 0.06, 0])
  mergeStatic(object)
  return { object, target, setCorrupted }
}

/** 店先のたぬきの置物。笠を背に掛け、徳利と通い帳を提げている。正面は +Z、原点は足元。 */
export function createTanuki(): Group {
  const tanuki = new Group()
  // 釉薬の塗り分けは頂点の色で行い、1つの材質にまとめる
  const clay = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.32 })
  const [brown, umber, cream, ink] = [0x74451f, 0x3a2112, 0xe6d9bd, 0x120d0a].map((tone) => new Color(tone))
  const relief = createRelief(71)
  // 焼きムラ。低い所ほど釉が溜まって暗い
  const glaze = (x: number, y: number, z: number): Color => brown.clone().lerp(umber, clamp01(0.3 + 0.35 * relief(x * 11 + z * 7, y * 9) - y * 0.25))
  const part = (geometry: BufferGeometry, tone: Parameters<typeof tinted>[1], position?: Vec3, rotation?: Vec3): Mesh => addMesh(tanuki, tinted(geometry, tone), clay, position, rotation)
  const ball = (tone: Parameters<typeof tinted>[1], position: Vec3, scale: Vec3, turn = 0, detail = 12): void => {
    part(new SphereGeometry(1, detail, Math.round(detail * 0.7)).scale(...scale), tone, position, [0, 0, turn])
  }
  // 胴: 下がふくらみ、腹だけ白い
  part(
    loft([
      { center: [0, 0.03, 0], rx: 0.17, rz: 0.14 }, { center: [0, 0.14, 0.01], rx: 0.245, rz: 0.21 }, { center: [0, 0.3, 0.025], rx: 0.27, rz: 0.245 },
      { center: [0, 0.46, 0.015], rx: 0.235, rz: 0.2 }, { center: [0, 0.6, 0], rx: 0.17, rz: 0.145 }, { center: [0, 0.7, 0], rx: 0.13, rz: 0.12 },
    ], 0.4, 0, 24),
    (x, y, z) => glaze(x, y, z).lerp(cream, z > 0 ? 1 - smooth(0.85, 1.02, Math.hypot(x / 0.2, (y - 0.35) / 0.255)) : 0),
  )
  // 頭: 目の周りだけが少し暗く、頬は白い。険しい顔に見えないよう、眉は小さな丸にとどめる
  part(new SphereGeometry(1, 24, 18).scale(0.185, 0.16, 0.16), (x, y, z) => {
    const side = Math.abs(x)
    const patch = 1 - smooth(0.7, 1.05, Math.hypot((side - 0.085 - (0.01 - y) * 0.35) / 0.06, (y - 0.005) / 0.055))
    const brow = 1 - smooth(0.7, 1.1, Math.hypot((side - 0.058) / 0.026, (y - 0.092) / 0.02))
    const cheek = 1 - smooth(0.75, 1.05, Math.hypot((side - 0.06) / 0.1, (y + 0.075) / 0.06))
    const front = z > 0 ? 1 : 0
    return glaze(x, y, z).lerp(cream, Math.max(brow, cheek) * front).lerp(umber, patch * front * 0.6)
  }, [0, 0.77, 0.01])
  ball(cream, [0, 0.725, 0.145], [0.075, 0.052, 0.07])
  ball(ink, [0, 0.755, 0.21], [0.027, 0.019, 0.018], 0, 12)
  part(new TorusGeometry(0.034, 0.005, 5, 12, Math.PI), ink, [0, 0.728, 0.203], [0.25, 0, Math.PI])
  for (const s of [-1, 1]) {
    ball(cream, [s * 0.066, 0.79, 0.14], [0.042, 0.046, 0.026], 0, 16)
    ball(ink, [s * 0.06, 0.788, 0.157], [0.024, 0.029, 0.014], 0, 14)
    ball(glaze, [s * 0.128, 0.9, 0], [0.052, 0.06, 0.026], -s * 0.5)
    ball(umber, [s * 0.126, 0.896, 0.017], [0.031, 0.038, 0.016], -s * 0.5, 12)
    // 足と爪先
    ball(glaze, [s * 0.125, 0.05, 0.13], [0.092, 0.052, 0.125])
    for (const toe of [-0.045, 0, 0.045]) ball(umber, [s * 0.125 + toe, 0.036, 0.236], [0.02, 0.024, 0.024], 0, 6)
    // 腕。右手に徳利、左手に通い帳
    part(loft([
      { center: [s * 0.13, 0.62, 0], rx: 0.055, rz: 0.055 }, { center: [s * 0.235, 0.52, 0.05], rx: 0.058, rz: 0.055 },
      { center: [s * 0.275, 0.42, 0.13], rx: 0.048, rz: 0.045 }, { center: [s * 0.25, 0.39, 0.2], rx: 0.04, rz: 0.04 }, { center: [s * 0.24, 0.385, 0.235], rx: 0.012, rz: 0.012 },
    ], 0.4, 0, 8), glaze)
  }
  const bottle = [[0, 0], [0.05, 0], [0.066, 0.025], [0.068, 0.075], [0.05, 0.115], [0.022, 0.145], [0.018, 0.17], [0.027, 0.185], [0, 0.187]] as const
  part(turned(bottle, 12), (_, y) => (y > 0.115 || y < 0.018 ? umber : cream).clone(), [-0.262, 0.19, 0.235])
  part(new CylinderGeometry(0.004, 0.004, 0.07, 5), umber, [-0.258, 0.375, 0.238])
  part(roundedBox([0.1, 0.15, 0.018], 0.004), cream, [0.246, 0.42, 0.262], [-0.2, -0.25, 0.12])
  for (const [x, y, h] of [[0.258, 0.425, 0.1], [0.224, 0.41, 0.06]] as const) part(roundedBox([0.01, h, 0.02], 0.002), brown, [x, y, x === 0.258 ? 0.262 : 0.27], [-0.2, -0.25, 0.12])
  part(loft([
    { center: [0.02, 0.08, -0.18], rx: 0.05, rz: 0.05 }, { center: [0.08, 0.12, -0.28], rx: 0.095, rz: 0.08 },
    { center: [0.12, 0.28, -0.32], rx: 0.1, rz: 0.085 }, { center: [0.13, 0.44, -0.29], rx: 0.05, rz: 0.045 }, { center: [0.13, 0.5, -0.27], rx: 0.006, rz: 0.006 },
  ], 0.4, 0, 12), (x, y, z) => glaze(x, y, z).lerp(umber, smooth(0.3, 0.42, y)))
  // 背に掛けた笠。編み目の段が付いた、薄い円錐
  const weave = Array.from({ length: 9 }, (_, i): [number, number] => [0.255 * (1 - i / 8), 0.006 + 0.1 * (i / 8) + (i % 2) * 0.004])
  part(turned([[0, 0.095], ...weave.slice(1).reverse().map(([r, y]): [number, number] => [r, y - 0.012]), ...weave], 20), 0xa98a50, [0, 0.81, -0.1], [-1.1, 0, 0])
  return tanuki
}

export interface StreetClock {
  object: Group
  target: Group
  /** 針の向き。0時からの秒数で渡す */
  setTime(seconds: number): void
}

/** 柱に載った街頭時計。文字盤は +Z を向き、内側から光る。原点は足元。 */
export function createStreetClock(library: SurfaceLibrary): StreetClock {
  const object = markDynamic(new Group())
  const target = new Group()
  target.position.y = 3.35
  const metal = library.material('paintedMetal', 0x2c3a34, 0.5)
  const dial = createPicture(512, 512, 14, (ctx, w) => {
    ctx.fillStyle = '#f4f1e6'
    ctx.fillRect(0, 0, w, w)
    ctx.fillStyle = '#15171a'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `800 70px ${JP_FONT}`
    for (let i = 1; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2
      ctx.fillText(String(i), w / 2 + Math.sin(a) * 194, w / 2 - Math.cos(a) * 194)
    }
  })
  addMesh(object, new CylinderGeometry(0.06, 0.08, 2.9, 20), metal, [0, 1.45, 0])
  addMesh(object, new CylinderGeometry(0.16, 0.2, 0.3, 20), metal, [0, 0.15, 0])
  addMesh(target, new CylinderGeometry(0.52, 0.52, 0.2, 48), metal, [0, 0, 0], [Math.PI / 2, 0, 0])
  addMesh(target, new CircleGeometry(0.47, 48), glow(0xfff4dc, 0.55, dial), [0, 0, 0.102]).castShadow = false
  const black = new MeshStandardNodeMaterial({ color: 0x0b0c0e, roughness: 0.6 })
  const hand = (length: number, width: number, z: number): Mesh => {
    const mesh = markDynamic(addMesh(target, worldBox(width, length, 0.01).translate(0, length * 0.42, 0), black, [0, 0, z]))
    mesh.castShadow = false
    return mesh
  }
  const hour = hand(0.27, 0.05, 0.112)
  const minute = hand(0.4, 0.032, 0.124)
  mergeStatic(target)
  object.add(target)
  mergeStatic(object)
  return {
    object,
    target,
    setTime(seconds) {
      hour.rotation.z = (-seconds / 43200) * Math.PI * 2
      minute.rotation.z = (-seconds / 3600) * Math.PI * 2
    },
  }
}

/** 一時停止の標識。正面は +Z、原点は足元。ANM-34 では「止まれ」が「見るな」になる。 */
export function createStopSign(library: SurfaceLibrary): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  target.position.y = 1.85
  const paint = (label: string): MeshStandardNodeMaterial => {
    const picture = createPicture(512, 512, 15, (ctx, w, h) => {
      const triangle = (inset: number, style: string): void => {
        ctx.fillStyle = style
        ctx.beginPath()
        ctx.moveTo(6 + inset * 1.7, 40 + inset)
        ctx.lineTo(w - 6 - inset * 1.7, 40 + inset)
        ctx.lineTo(w / 2, h - 18 - inset * 2)
        ctx.closePath()
        ctx.lineJoin = 'round'
        ctx.lineWidth = 24
        ctx.strokeStyle = style
        ctx.fill()
        ctx.stroke()
      }
      triangle(12, '#f4f4f0')
      triangle(24, '#c0141c')
      ctx.fillStyle = '#ffffff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `900 112px ${JP_FONT}`
      ctx.fillText(label, w / 2, 148)
    })
    // 投光器と街灯がすぐ近くにあるため、白く飛ばないよう暗めにする
    const plate = new MeshStandardNodeMaterial({ map: picture, color: 0x5c5c5c, roughness: 0.7 })
    plate.alphaTest = 0.5
    plate.side = DoubleSide
    return plate
  }
  const setCorrupted = addSwappable(target, new PlaneGeometry(1.06, 1.06), [paint('止まれ'), paint('見るな')], [0, 0, 0.05])
  object.add(target)
  addMesh(object, new CylinderGeometry(0.032, 0.032, 2.3, 14), library.material('paintedMetal', 0x7d8385, 0.5), [0, 1.15, 0])
  return { object, target, setCorrupted }
}

/** カーブミラー。鏡は +Z を向き、原点は足元。ANM-35 では、誰もいない道に立つ人が映る。 */
export function createCurveMirror(library: SurfaceLibrary): PropModel {
  const object = new Group()
  const target = new Group()
  target.position.y = 2.75
  // 凸面の鏡に映る、後ろの路地。中央が縮み、両脇の塀と家は縁に沿って反る
  const road = (ctx: Ctx, w: number, h: number): void => {
    const horizon = h * 0.47
    const sky = ctx.createLinearGradient(0, 0, 0, horizon)
    sky.addColorStop(0, '#0d121b')
    sky.addColorStop(1, '#36404e')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)
    const ground = ctx.createLinearGradient(0, horizon, 0, h)
    ground.addColorStop(0, '#565d64')
    ground.addColorStop(1, '#1f2327')
    ctx.fillStyle = ground
    ctx.fillRect(0, horizon, w, h - horizon)
    for (const s of [-1, 1]) {
      const x = (at: number): number => w / 2 + s * at * w
      // 遠い家ほど小さく、手前の家は縁で大きく反る
      for (const [near, far, top, tone] of [[0.52, 0.27, 0.06, '#151a21'], [0.29, 0.15, 0.24, '#1b212a'], [0.16, 0.07, 0.35, '#262d37']] as const) {
        ctx.fillStyle = tone
        ctx.beginPath()
        ctx.moveTo(x(near), h * (0.62 + near * 0.55))
        ctx.quadraticCurveTo(x((near + far) / 2 + 0.03), h * (top - 0.02), x(far + 0.05), h * (top + 0.05))
        ctx.lineTo(x(far + 0.01), h * (top + 0.1))
        ctx.lineTo(x(far), h * 0.5)
        ctx.closePath()
        ctx.fill()
      }
      // 窓明かり
      ctx.fillStyle = s < 0 ? '#c9a566' : '#5c6470'
      ctx.beginPath()
      ctx.moveTo(x(0.25), h * 0.33)
      ctx.lineTo(x(0.2), h * 0.355)
      ctx.lineTo(x(0.2), h * 0.42)
      ctx.lineTo(x(0.25), h * 0.41)
      ctx.fill()
      // ブロック塀と、その目地
      ctx.fillStyle = '#5a6066'
      ctx.beginPath()
      ctx.moveTo(x(0.06), h * 0.475)
      ctx.quadraticCurveTo(x(0.27), h * 0.5, x(0.5), h * 0.6)
      ctx.lineTo(x(0.5), h * 0.8)
      ctx.quadraticCurveTo(x(0.25), h * 0.58, x(0.06), h * 0.495)
      ctx.fill()
      ctx.strokeStyle = 'rgba(20, 24, 28, 0.6)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(x(0.06), h * 0.485)
      ctx.quadraticCurveTo(x(0.26), h * 0.54, x(0.5), h * 0.7)
      ctx.stroke()
      // 路側の白線
      ctx.fillStyle = '#b4b8ba'
      ctx.beginPath()
      ctx.moveTo(x(0.032), h * 0.485)
      ctx.quadraticCurveTo(x(0.15), h * 0.62, x(0.27), h)
      ctx.lineTo(x(0.3), h)
      ctx.quadraticCurveTo(x(0.165), h * 0.62, x(0.037), h * 0.485)
      ctx.fill()
    }
    // 電柱と電線
    ctx.strokeStyle = '#0c1016'
    ctx.lineWidth = 11
    ctx.beginPath()
    ctx.moveTo(w * 0.685, h * 0.64)
    ctx.quadraticCurveTo(w * 0.675, h * 0.35, w * 0.645, h * 0.13)
    ctx.stroke()
    ctx.lineWidth = 2.5
    for (const lift of [0, 0.03]) {
      ctx.beginPath()
      ctx.moveTo(w * 0.65, h * (0.16 + lift))
      ctx.quadraticCurveTo(w * 0.5, h * (0.29 + lift), w * 0.18, h * (0.1 + lift))
      ctx.stroke()
    }
    // 街灯と、濡れた路面への映り込み
    const shine = (x: number, y: number, r: number, stretch: number, strength: number): void => {
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(1, stretch)
      const lamp = ctx.createRadialGradient(0, 0, 1, 0, 0, r)
      lamp.addColorStop(0, `rgba(255, 246, 220, ${strength})`)
      lamp.addColorStop(0.16, `rgba(255, 242, 208, ${strength * 0.6})`)
      lamp.addColorStop(1, 'rgba(255, 240, 200, 0)')
      ctx.fillStyle = lamp
      ctx.fillRect(-r, -r, r * 2, r * 2)
      ctx.restore()
    }
    shine(w * 0.68, h * 0.24, 62, 1, 1)
    shine(w * 0.6, h * 0.66, 34, 2.6, 0.35)
  }
  // 道の真ん中に立ち、こちらを見上げる人。濡れた髪と肩だけが灯に浮かぶ
  const stranger = (ctx: Ctx, w: number, h: number): void => {
    const x = w / 2
    // 灯を背負った外套。肩の線だけが、わずかに明るい
    const coat = ctx.createLinearGradient(0, h * 0.5, 0, h * 0.8)
    coat.addColorStop(0, '#232830')
    coat.addColorStop(0.3, '#0e1115')
    coat.addColorStop(1, '#07090b')
    ctx.fillStyle = coat
    ctx.beginPath()
    ctx.moveTo(x - 20, h * 0.5)
    ctx.bezierCurveTo(x - 40, h * 0.545, x - 92, h * 0.545, x - 104, h * 0.62)
    ctx.quadraticCurveTo(x - 118, h * 0.8, x - 108, h * 1.02)
    ctx.lineTo(x + 108, h * 1.02)
    ctx.quadraticCurveTo(x + 118, h * 0.8, x + 104, h * 0.62)
    ctx.bezierCurveTo(x + 92, h * 0.545, x + 40, h * 0.545, x + 20, h * 0.5)
    ctx.fill()
    ctx.fillStyle = '#6d6c69'
    ctx.fillRect(x - 17, h * 0.48, 34, h * 0.055)
    // 肩まで垂れた、濡れた髪
    ctx.fillStyle = '#060708'
    ctx.beginPath()
    ctx.moveTo(x - 58, h * 0.6)
    ctx.bezierCurveTo(x - 62, h * 0.42, x - 60, h * 0.245, x, h * 0.245)
    ctx.bezierCurveTo(x + 60, h * 0.245, x + 62, h * 0.42, x + 54, h * 0.57)
    ctx.quadraticCurveTo(x + 40, h * 0.53, x + 34, h * 0.45)
    ctx.lineTo(x - 34, h * 0.45)
    ctx.quadraticCurveTo(x - 40, h * 0.55, x - 58, h * 0.6)
    ctx.fill()
    const skin = ctx.createRadialGradient(x + 10, h * 0.36, 6, x, h * 0.39, 66)
    skin.addColorStop(0, '#e2dfd5')
    skin.addColorStop(0.7, '#bdbab1')
    skin.addColorStop(1, '#55565a')
    ctx.fillStyle = skin
    // 顎へ向かって細くなる顔
    ctx.beginPath()
    ctx.moveTo(x, h * 0.285)
    ctx.bezierCurveTo(x + 44, h * 0.285, x + 46, h * 0.42, x + 30, h * 0.468)
    ctx.quadraticCurveTo(x + 12, h * 0.515, x, h * 0.515)
    ctx.quadraticCurveTo(x - 12, h * 0.515, x - 30, h * 0.468)
    ctx.bezierCurveTo(x - 46, h * 0.42, x - 44, h * 0.285, x, h * 0.285)
    ctx.fill()
    // 落ちくぼんだ目・鼻筋・わずかに開いた口
    for (const s of [-1, 1]) {
      const socket = ctx.createRadialGradient(x + s * 17, h * 0.378, 2, x + s * 17, h * 0.378, 14)
      socket.addColorStop(0, '#040405')
      socket.addColorStop(0.55, 'rgba(8, 8, 10, 0.92)')
      socket.addColorStop(1, 'rgba(20, 20, 24, 0)')
      ctx.fillStyle = socket
      ctx.fillRect(x + s * 17 - 17, h * 0.378 - 17, 34, 34)
    }
    ctx.fillStyle = 'rgba(40, 38, 40, 0.5)'
    ctx.fillRect(x - 5, h * 0.4, 4, 18)
    ctx.fillStyle = '#100a0c'
    ctx.beginPath()
    ctx.ellipse(x, h * 0.463, 12, 5, 0, 0, Math.PI * 2)
    ctx.fill()
    // 顔に貼りついた髪
    ctx.strokeStyle = '#060708'
    ctx.lineWidth = 5
    for (const [from, to] of [[-34, -36], [-20, -33], [28, 36]] as const) {
      ctx.beginPath()
      ctx.moveTo(x + from * 0.5, h * 0.27)
      ctx.quadraticCurveTo(x + from * 1.3, h * 0.34, x + to, h * 0.47)
      ctx.stroke()
    }
  }
  // 凸面の縁の陰りと、雨の滴
  const wet = (ctx: Ctx, w: number, h: number, random: () => number): void => {
    const rim = ctx.createRadialGradient(w / 2, h / 2, w * 0.33, w / 2, h / 2, w * 0.5)
    rim.addColorStop(0, 'rgba(4, 6, 10, 0)')
    rim.addColorStop(1, 'rgba(4, 6, 10, 0.75)')
    ctx.fillStyle = rim
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 70; i++) {
      const [x, y, r] = [random() * w, random() * h, 1.5 + random() * 3]
      ctx.fillStyle = 'rgba(10, 14, 20, 0.4)'
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(210, 222, 236, 0.45)'
      ctx.fillRect(x - r * 0.4, y - r * 0.5, r * 0.7, r * 0.6)
    }
  }
  const reflection = (haunted: boolean): Texture =>
    createPicture(512, 512, 16, (ctx, w, h, random) => {
      road(ctx, w, h)
      if (haunted) stranger(ctx, w, h)
      wet(ctx, w, h, random)
    })
  const mirror = (haunted: boolean): MeshStandardNodeMaterial => {
    const material = glow(0xffffff, 0.75, reflection(haunted))
    material.roughness = 0.5
    return material
  }
  const setCorrupted = addSwappable(target, new CircleGeometry(0.46, 48), [mirror(false), mirror(true)], [0, 0, 0.05])
  const orange = library.material('paintedMetal', 0xe06a18)
  // 皿のように丸い背と、縁の枠
  addMesh(target, turned([[0, -0.09], [0.2, -0.082], [0.38, -0.05], [0.47, 0], [0.5, 0.03], [0.512, 0.055], [0.505, 0.075], [0.48, 0.08], [0.462, 0.062], [0.458, 0.045]], 48), orange, [0, 0, 0], [Math.PI / 2, 0, 0])
  // 厚みのある庇。上半分だけを覆い、両端へ向かって浅くなる
  for (const [half, from, depth] of [[0.97, 0.05, 0.2], [0.72, 0.24, 0.08]] as const) {
    const visor = new LatheGeometry([[0.538, from], [0.545, from + depth], [0.532, from + depth], [0.525, from]].map(([x, y]) => new Vector2(x, y)), 32, Math.PI - half, half * 2)
    addMesh(target, visor, orange, [0, 0, 0], [Math.PI / 2, 0, 0])
  }
  // 支柱と、背を留める腕・帯・根巻き
  addMesh(object, new CylinderGeometry(0.038, 0.045, 3.1, 16), orange, [0, 1.55, -0.16])
  addMesh(object, new SphereGeometry(0.038, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), orange, [0, 3.1, -0.16])
  addMesh(object, roundedBox([0.3, 0.05, 0.04], 0.01), orange, [0, 2.75, -0.1])
  for (const y of [2.62, 2.75, 2.88]) addMesh(object, new CylinderGeometry(0.047, 0.047, 0.03, 16), orange, [0, y, -0.16])
  addMesh(object, turned([[0.12, 0], [0.12, 0.05], [0.1, 0.09], [0.045, 0.1]], 20), library.material('concrete', 0x8b8a88), [0, 0, -0.16])
  mergeStatic(object)
  mergeStatic(target)
  object.add(target)
  return { object: markDynamic(object), target, setCorrupted }
}

/** 屋根の下に3体の地蔵が並ぶ祠。正面は +Z、原点は足元。ANM-36 では、屋根の外にもう1体立っている。 */
export function createJizoShrine(library: SurfaceLibrary): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const stone = library.material('granite', 0xb4b3ab)
  const bib = library.material('cloth', 0xb81f24)
  const wood = library.material('wood', 0x8a6a4c)
  const leaf = library.material('plant', 0x2f5a34)
  const plinth = library.material('concrete', 0x8b8a88)
  const jizo = (parent: Group, x: number, y: number, z: number): void => {
    const figure = new Group()
    figure.position.set(x, y, z)
    parent.add(figure)
    // 蓮の花びらを並べた台座
    addMesh(figure, turned([[0.17, 0], [0.17, 0.035], [0.14, 0.05], [0.15, 0.09], [0.12, 0.105]], 16), stone)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2
      addMesh(figure, new SphereGeometry(1, 6, 4).scale(0.036, 0.034, 0.016), stone, [Math.sin(a) * 0.15, 0.07, Math.cos(a) * 0.15], [0.35 * Math.cos(a), a, 0])
    }
    // 裾の広がった衣と、胸の前で合わせた手
    addMesh(figure, turned([[0.128, 0.1], [0.137, 0.14], [0.133, 0.27], [0.118, 0.4], [0.09, 0.465], [0.048, 0.495], [0.044, 0.53]], 18), stone)
    for (const s of [-1, 1]) {
      addMesh(figure, loft([{ center: [s * 0.1, 0.42, 0.01], rx: 0.036, rz: 0.036 }, { center: [s * 0.122, 0.33, 0.055], rx: 0.042, rz: 0.038 }, { center: [s * 0.055, 0.285, 0.132], rx: 0.034, rz: 0.03 }, { center: [s * 0.012, 0.285, 0.15], rx: 0.014, rz: 0.014 }], 0.4, 0, 8), stone)
      addMesh(figure, new SphereGeometry(1, 6, 5).scale(0.013, 0.037, 0.018), stone, [s * 0.092, 0.572, 0])
      // 伏せた目
      addMesh(figure, new TorusGeometry(0.017, 0.0035, 3, 6, Math.PI), wood, [s * 0.035, 0.592, 0.087], [0, s * 0.35, Math.PI])
    }
    for (let i = -2; i <= 2; i++) addMesh(figure, new CylinderGeometry(0.004, 0.006, 0.13, 5), stone, [Math.sin(i * 0.3) * 0.133, 0.18, Math.cos(i * 0.3) * 0.133])
    addMesh(figure, new SphereGeometry(0.095, 18, 14), stone, [0, 0.58, 0]).scale.y = 1.12
    addMesh(figure, new SphereGeometry(1, 8, 6).scale(0.009, 0.019, 0.01), stone, [0, 0.569, 0.094])
    addMesh(figure, new CylinderGeometry(0.003, 0.003, 0.022, 5), wood, [0, 0.539, 0.088], [0, 0, Math.PI / 2])
    // 首に結んだ前掛け。裾へ向かって襞が広がる
    const apron = sheet(16, 4, [0.3, 0.17], 0.4, (u, v) => {
      const a = (u - 0.5) * 2.5
      const r = 0.158 - 0.078 * v ** 1.7 + 0.007 * (1 - v) * Math.sin(u * 28)
      return [Math.sin(a) * r, 0.33 + v * 0.165 + 0.012 * (1 - v) * Math.cos(a * 2), Math.cos(a) * r]
    })
    addMesh(figure, apron, bib)
    addMesh(figure, new TorusGeometry(0.066, 0.009, 4, 14), bib, [0, 0.492, 0.004], [Math.PI / 2, 0, 0])
  }
  addMesh(target, worldBox(1.3, 0.09, 0.6, 1.2), plinth, [0, 0.045, 0])
  addMesh(target, worldBox(1.22, 0.07, 0.54, 1.2), plinth, [0, 0.125, -0.01])
  for (const x of [-0.38, 0, 0.38]) jizo(target, x, 0.16, 0.05)
  for (const x of [-0.6, 0.6]) {
    for (const z of [-0.24, 0.26]) addMesh(target, roundedBox([0.055, 1.05, 0.055], 0.002, 0.9, true), wood, [x, 0.68, z])
    addMesh(target, roundedBox([0.045, 0.05, 0.6], 0.006, 0.9), wood, [x, 1.13, 0.01])
  }
  // 板を継いだ背と、軒を受ける横木
  for (let i = 0; i < 8; i++) addMesh(target, worldBox(0.148, 0.95, 0.022, 0.9), wood, [-0.5425 + i * 0.155, 0.64, -0.26 - (i % 2) * 0.006])
  addMesh(target, roundedBox([1.36, 0.055, 0.05], 0.006, 0.9), wood, [0, 1.165, 0.27])
  // 瓦屋根。丸瓦の列と棟、軒先の瓦の頭
  const tile = library.material('roofTile')
  for (const s of [-1, 1]) {
    addMesh(target, worldBox(1.5, 0.035, 0.5, 0.9), tile, [0, 1.265, s * 0.2], [s * 0.42, 0, 0])
    addMesh(target, worldBox(1.44, 0.03, 0.46, 0.9), wood, [0, 1.235, s * 0.19], [s * 0.42, 0, 0])
    for (let i = 0; i < 13; i++) {
      const x = -0.72 + i * 0.12
      addMesh(target, new CylinderGeometry(0.02, 0.02, 0.5, 6, 1, true), tile, [x, 1.287, s * 0.208], [s * 0.42 + Math.PI / 2, 0, 0])
      addMesh(target, new CylinderGeometry(0.026, 0.026, 0.02, 8), tile, [x, 1.183, s * 0.44], [s * 0.42 + Math.PI / 2, 0, 0])
    }
  }
  addMesh(target, roundedBox([1.54, 0.05, 0.08], 0.012, 0.9), tile, [0, 1.375, 0])
  addMesh(target, new CylinderGeometry(0.028, 0.028, 1.56, 10), tile, [0, 1.405, 0], [0, 0, Math.PI / 2])
  // 供えた花と湯呑み
  for (const x of [-0.53, 0.53]) {
    addMesh(target, turned([[0.022, 0], [0.034, 0.03], [0.03, 0.075], [0.02, 0.1], [0.026, 0.115]], 12), plinth, [x, 0.16, 0.2])
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4
      addMesh(target, new SphereGeometry(1, 6, 4).scale(0.012, 0.055, 0.02), leaf, [x + Math.sin(a) * 0.026, 0.31, 0.2 + Math.cos(a) * 0.026], [Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5])
      if (i % 2 === 0) addMesh(target, new SphereGeometry(0.019, 8, 6), bib, [x + Math.sin(a) * 0.045, 0.345 + i * 0.008, 0.2 + Math.cos(a) * 0.045])
    }
  }
  for (const x of [-0.19, 0.19]) addMesh(target, turned([[0.018, 0], [0.026, 0.012], [0.029, 0.05], [0.024, 0.05], [0.022, 0.03], [0, 0.03]], 14), plinth, [x, 0.16, 0.24])
  const extra = new Group()
  jizo(extra, 0.98, 0, 0.22)
  mergeStatic(extra)
  markDynamic(extra)
  extra.visible = false
  target.add(extra)
  mergeStatic(target)
  object.add(target)
  return {
    object,
    target,
    setCorrupted(corrupted) {
      extra.visible = corrupted
    },
  }
}

/** 丸型の郵便ポスト。投函口は +Z、原点は足元。ANM-33 では、投函口から黒い水が溢れ続ける。 */
export function createPostBox(library: SurfaceLibrary): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const red = library.material('paintedMetal', 0xb5201c)
  const dark = library.material('paintedMetal', 0x1a1a1a)
  const shell = [
    [0.24, 0], [0.24, 0.085], [0.23, 0.1], [0.205, 0.105], [0.202, 0.135], [0.19, 0.142], [0.19, 1.05], [0.2, 1.056], [0.2, 1.08], [0.192, 1.086],
    [0.22, 1.098], [0.236, 1.108], [0.236, 1.15], [0.226, 1.162], [0.205, 1.2], [0.16, 1.25], [0.1, 1.288], [0.04, 1.306], [0.036, 1.32], [0, 1.326],
  ] as const
  addMesh(target, turned(shell, 32), red)
  /** 胴に沿って反った板。from〜to は胴の芯からの半径 */
  const plate = (half: number, bottom: number, top: number, from: number, to: number): BufferGeometry =>
    new LatheGeometry([[from, bottom], [to, bottom], [to, top], [from, top]].map(([x, y]) => new Vector2(x, y)), 14, -half, half * 2)
  // 投函口と、雨除けの庇
  addMesh(target, plate(0.56, 0.93, 0.972, 0.185, 0.1925), dark)
  addMesh(target, plate(0.62, 0.915, 0.93, 0.185, 0.204), red)
  addMesh(target, new LatheGeometry([[0.186, 0.976], [0.236, 0.958], [0.236, 0.966], [0.186, 0.992]].map(([x, y]) => new Vector2(x, y)), 16, -0.66, 1.32), red)
  // 取り集めの時刻を書いた札と、下の扉・蝶番・鍵穴
  const notice = createPicture(160, 192, 17, (ctx, w, h) => {
    ctx.fillStyle = '#d9d9d0'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#b5201c'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 76px ${JP_FONT}`
    ctx.fillText('〒', w / 2, 50)
    ctx.font = `800 34px ${JP_FONT}`
    ctx.fillText('郵便', w / 2, 112)
    ctx.fillStyle = '#4a4d50'
    for (const y of [142, 156, 170]) ctx.fillRect(28, y, w - 56, 5)
  })
  addMesh(target, plate(0.47, 0.595, 0.815, 0.186, 0.1935), dark)
  addMesh(target, new CylinderGeometry(0.1945, 0.1945, 0.2, 14, 1, true, -0.42, 0.84), new MeshStandardNodeMaterial({ map: notice, roughness: 0.6 }), [0, 0.705, 0])
  addMesh(target, plate(0.52, 0.2, 0.545, 0.186, 0.1955), red)
  for (const y of [0.27, 0.475]) addMesh(target, new CylinderGeometry(0.009, 0.009, 0.05, 8), red, [-Math.sin(0.55) * 0.195, y, Math.cos(0.55) * 0.195])
  addMesh(target, new CylinderGeometry(0.014, 0.014, 0.012, 12), dark, [Math.sin(0.38) * 0.197, 0.38, Math.cos(0.38) * 0.197], [Math.PI / 2, 0, -0.38])

  // 投函口から溢れ、胴を伝って流れ落ちる水
  const flood = new Group()
  const water = new MeshStandardNodeMaterial({ color: 0x040405, roughness: 0.06 })
  const wander = createRelief(33)
  /** 胴を伝う1本の筋。angle・width は胴の周りの角度、length は垂れる長さ（m） */
  const stream = (angle: number, width: number, length: number, lift: number): BufferGeometry =>
    sheet(8, 28, [0.2, length], 1, (u, v) => {
      const y = 0.95 - length * (1 - v)
      // 地面に届かない筋は、先が滴の形に丸く膨らむ
      const tip = length < 0.9 ? Math.sqrt(clamp01(v / 0.05)) * (1 + 0.5 * (1 - smooth(0.05, 0.16, v))) : 1
      const half = (width / 2) * tip * (0.72 + 0.28 * smooth(0.5, 1, v) + 0.24 * wander(y * 9 + angle * 13, 2.5))
      const a = angle + 0.09 * wander(y * 5 + angle * 7, 7.5) * (1 - v) + (u - 0.5) * 2 * half
      const r = 0.197 + lift + 0.013 * Math.sin(u * Math.PI) ** 0.6 + 0.045 * (1 - smooth(0.09, 0.15, y))
      return [Math.sin(a) * r, y, Math.cos(a) * r]
    })
  for (const [angle, width, length, lift] of [[0, 0.95, 0.95, 0.002], [-0.72, 0.2, 0.55, 0], [-0.52, 0.26, 0.95, 0], [0.5, 0.26, 0.95, 0], [0.76, 0.16, 0.45, 0], [-0.88, 0.1, 0.3, 0], [0.27, 0.2, 0.95, 0.006]] as const) {
    addMesh(flood, stream(angle, width, length, lift), water)
  }
  // 口いっぱいに盛り上がった水
  addMesh(flood, new SphereGeometry(1, 20, 10).scale(0.1, 0.022, 0.05), water, [0, 0.948, 0.175])
  // 足元へ広がった水溜まり。縁はなめらかに波打つ
  for (const [x, z, r, seed] of [[0, 0.24, 0.42, 1], [0.36, 0.46, 0.17, 4], [-0.38, 0.5, 0.13, 6]] as const) {
    const outline = Array.from({ length: 48 }, (_, i) => {
      const a = (i / 48) * Math.PI * 2
      const reach = r * (1 + 0.16 * Math.sin(a * 3 + seed) + 0.09 * Math.sin(a * 5 + seed * 2.1) + 0.04 * Math.sin(a * 9))
      return new Vector2(Math.cos(a) * reach, Math.sin(a) * reach)
    })
    addMesh(flood, new ShapeGeometry(new Shape(outline)), water, [x, 0.02, z], [-Math.PI / 2, 0, 0]).castShadow = false
  }
  mergeStatic(flood)
  markDynamic(flood)
  flood.visible = false
  target.add(flood)
  mergeStatic(target)
  object.add(target)
  return {
    object,
    target,
    setCorrupted(corrupted) {
      flood.visible = corrupted
    },
  }
}

export interface Swing {
  object: Group
  target: Group
  /** 片方の座面だけを前後へ傾ける（ラジアン） */
  setAngle(angle: number): void
}

/** 2人用のブランコ。正面は +Z、原点は足元。ANM-37 では、誰も乗っていない片方だけが揺れる。 */
export function createSwing(library: SurfaceLibrary): Swing {
  const object = markDynamic(new Group())
  const target = new Group()
  const paint = library.material('paintedMetal', 0x3f78a8, 0.3)
  const steel = library.material('paintedMetal', 0xa8aeb2, 0.7)
  addRod(target, [-1.1, 2.2, 0], [1.1, 2.2, 0], 0.04, paint)
  for (const x of [-1.1, 1.1]) for (const z of [-0.7, 0.7]) addRod(target, [x, 2.2, 0], [x, 0, z], 0.035, paint)
  const seats = [-0.5, 0.5].map((x) => {
    const seat = markDynamic(new Group())
    seat.position.set(x, 2.18, 0)
    for (const s of [-0.2, 0.2]) addRod(seat, [s, 0, 0], [s, -1.7, 0], 0.012, steel)
    addMesh(seat, worldBox(0.48, 0.04, 0.2, 0.9), library.material('wood', 0xd8b48c), [0, -1.72, 0])
    mergeStatic(seat)
    target.add(seat)
    return seat
  })
  mergeStatic(target)
  object.add(target)
  return {
    object,
    target,
    setAngle(angle) {
      seats[0].rotation.x = angle
    },
  }
}

/** 獣舎の柵の1区画。ANM-38 では外から押し破られ、奥の暗がりで目が光る。長さは X 方向で、原点は足元の中央。 */
export function createCagePanel(library: SurfaceLibrary, intact: Group, width: number): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const broken = markDynamic(new Group())
  const iron = library.material('paintedMetal', 0x4b5a50, 0.4)
  const bars = 6
  for (let i = 0; i < bars; i++) {
    const x = -width / 2 + ((i + 0.5) / bars) * width
    const lean = (i - (bars - 1) / 2) * -0.24
    // 下は残り、上は左右と手前へ折れ曲がっている
    addRod(broken, [x, 0.17, 0], [x, 0.36, 0], 0.011, iron)
    addRod(broken, [x, 0.36, 0], [x - lean * 0.34, 0.66 + Math.abs(lean) * 0.35, 0.16 + (i % 3) * 0.07], 0.011, iron)
  }
  addMesh(broken, worldBox(width, 0.045, 0.045), iron, [0, 0.18, 0])
  for (const s of [-1, 1]) addRod(broken, [(s * width) / 2, 1.05, 0], [s * width * 0.28, 0.86, 0.16], 0.022, iron)
  // 照明が当たっても形が読めない、真っ黒な影
  const hide = new MeshBasicNodeMaterial({ color: 0x010101 })
  addMesh(broken, new SphereGeometry(1, 28, 20), hide, [0, 0.8, -0.42]).scale.set(0.2, 0.22, 0.2)
  addMesh(broken, new SphereGeometry(1, 28, 20), hide, [0, 0.42, -0.7]).scale.set(0.5, 0.5, 0.4)
  const eye = glow(0xffd76a, 4)
  for (const s of [-1, 1]) addMesh(broken, new SphereGeometry(1, 16, 12), eye, [s * 0.085, 0.86, -0.215]).scale.set(0.017, 0.013, 0.01)
  mergeStatic(broken)
  broken.visible = false
  markDynamic(intact)
  target.add(intact, broken)
  object.add(target)
  return {
    object,
    target,
    setCorrupted(corrupted) {
      intact.visible = !corrupted
      broken.visible = corrupted
    },
  }
}

/** 路肩に置く可搬式の電光板。正面は +Z、原点は足元。ANM-40 では「工事中」が「道なし」になる。 */
export function createMessageBoard(library: SurfaceLibrary): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  target.position.y = 1.55
  const frame = library.material('paintedMetal', 0x2a2e33, 0.4)
  const paint = (word: string): MeshStandardNodeMaterial =>
    glow(0xffffff, 1.4, createPicture(768, 512, 19, (ctx, w, h) => {
      ctx.fillStyle = '#050505'
      ctx.fillRect(0, 0, w, h)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `900 220px ${JP_FONT}`
      ctx.fillStyle = '#ffa51e'
      ctx.fillText('この先', w / 2, 140, w - 40)
      ctx.fillStyle = '#ff5a2a'
      ctx.fillText(word, w / 2, 384, w - 40)
    }))
  addMesh(target, worldBox(1.62, 1.12, 0.12), frame)
  const setCorrupted = addSwappable(target, new PlaneGeometry(1.5, 1), [paint('工事中'), paint('道なし')], [0, 0, 0.065])
  mergeStatic(target)
  object.add(target)
  for (const x of [-0.5, 0.5]) addMesh(object, worldBox(0.07, 1, 0.07), frame, [x, 0.5, -0.05])
  addMesh(object, worldBox(1.3, 0.3, 0.6), library.material('paintedMetal', 0xd59a16, 0.1), [0, 0.25, -0.05])
  mergeStatic(object)
  return { object, target, setCorrupted }
}

/** 補修した路面のひび。長さは Z 方向、原点は路面の中央。ANM-41 では裂けて、底の火が見える。 */
export function createRoadCrack(): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const spine = [[0.05, -1.6], [-0.12, -1.15], [0.1, -0.75], [-0.05, -0.3], [0.16, 0.1], [-0.08, 0.55], [0.12, 1], [0, 1.5]] as const
  const strip = (width: number): BufferGeometry => {
    const shape = new Shape()
    const half = (i: number): number => width * Math.sin((Math.PI * (i + 0.35)) / (spine.length - 0.3)) * (0.75 + (i % 2) * 0.5)
    spine.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x - half(i), y) : shape.lineTo(x - half(i), y)))
    for (let i = spine.length - 1; i >= 0; i--) shape.lineTo(spine[i][0] + half(i) * 0.9, spine[i][1])
    return new ShapeGeometry(shape).rotateX(-Math.PI / 2)
  }
  const flat = (parent: Group, geometry: BufferGeometry, material: Material, y: number): void => {
    addMesh(parent, geometry, material, [0, y, 0]).castShadow = false
  }
  const sealed = markDynamic(new Group())
  flat(sealed, strip(0.03), new MeshBasicNodeMaterial({ color: 0x050505 }), 0.012)
  const open = markDynamic(new Group())
  flat(open, strip(0.38), new MeshStandardNodeMaterial({ color: 0x080606, roughness: 1 }), 0.012)
  flat(open, strip(0.27), glow(0xc42408, 2.2), 0.018)
  flat(open, strip(0.12), glow(0xff8a2a, 5), 0.024)
  open.visible = false
  target.add(sealed, open)
  object.add(target)
  return {
    object,
    target,
    setCorrupted(corrupted) {
      sealed.visible = !corrupted
      open.visible = corrupted
    },
  }
}

/** お辞儀をする作業員を描いた工事看板。正面は +Z、原点は足元。ANM-42 では絵の作業員がおらず、足跡だけが下へ続く。 */
export function createApologySign(library: SurfaceLibrary): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  target.position.y = 1.15
  const paint = (left: boolean): MeshStandardNodeMaterial => {
    const picture = createPicture(512, 768, 20, (ctx, w, h) => {
      ctx.fillStyle = '#f2f1ea'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#1f5fa8'
      ctx.fillRect(0, 0, w, 150)
      ctx.fillRect(0, h - 130, w, 130)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#ffffff'
      ctx.font = `900 104px ${JP_FONT}`
      ctx.fillText('工事中', w / 2, 78)
      ctx.font = `800 58px ${JP_FONT}`
      ctx.fillText('ご協力願います', w / 2, h - 64, w - 40)
      if (left) {
        ctx.fillStyle = '#2a1712'
        for (let i = 0; i < 5; i++) {
          ctx.beginPath()
          ctx.ellipse(w / 2 + (i % 2 ? 42 : -42), 300 + i * 92, 24, 40, i % 2 ? 0.15 : -0.15, 0, Math.PI * 2)
          ctx.fill()
        }
        return
      }
      // 腰から頭を下げた作業員
      ctx.lineCap = 'round'
      ctx.strokeStyle = '#1f5fa8'
      ctx.lineWidth = 74
      ctx.beginPath()
      ctx.moveTo(300, 590)
      ctx.lineTo(300, 440)
      ctx.lineTo(215, 335)
      ctx.stroke()
      ctx.lineWidth = 32
      ctx.beginPath()
      ctx.moveTo(228, 370)
      ctx.lineTo(236, 500)
      ctx.stroke()
      ctx.fillStyle = '#e8b890'
      ctx.beginPath()
      ctx.arc(162, 316, 50, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#e0a020'
      ctx.beginPath()
      ctx.arc(152, 304, 60, Math.PI * 0.62, Math.PI * 1.72)
      ctx.fill()
    })
    return new MeshStandardNodeMaterial({ map: picture, color: 0x9a9a9a, roughness: 0.6 })
  }
  const steel = library.material('paintedMetal', 0x8d979b, 0.6)
  addMesh(target, worldBox(1.04, 1.54, 0.04), steel)
  const setCorrupted = addSwappable(target, new PlaneGeometry(1, 1.5), [paint(false), paint(true)], [0, 0, 0.026])
  mergeStatic(target)
  object.add(target)
  for (const x of [-0.42, 0.42]) {
    addMesh(object, worldBox(0.04, 0.42, 0.04), steel, [x, 0.21, 0])
    addMesh(object, worldBox(0.05, 0.05, 0.6), steel, [x, 0.03, 0])
  }
  mergeStatic(object)
  return { object, target, setCorrupted }
}

/** 近づいてくる異変。seconds は現れてからの秒数で、null なら姿を消す。 */
export interface ApproachingModel {
  object: Group
  target: Group
  update(seconds: number | null): void
}

/** ビルの壁に付いた街頭ビジョン。正面は +Z、原点は画面の中央。ANM-43 では、テレビを観ている誰かの部屋が映る。 */
export function createStreetVision(library: SurfaceLibrary): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const [width, height] = [14, 8]
  const advert = createPicture(896, 512, 21, (ctx, w, h) => {
    ctx.fillStyle = '#0d3f86'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#e9b93a'
    ctx.fillRect(0, h * 0.7, w, h * 0.3)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#ffffff'
    ctx.font = `900 190px ${JP_FONT}`
    ctx.fillText('冬の旅', w / 2, h * 0.36)
    ctx.fillStyle = '#17284a'
    ctx.font = `900 96px ${JP_FONT}`
    ctx.fillText('温泉へ行こう', w / 2, h * 0.86)
  })
  // 後ろから見た自室: 左に電気スタンド、正面にテレビ、手前に観ている人の頭
  const room = createPicture(896, 512, 22, (ctx, w, h) => {
    ctx.fillStyle = '#0b0d14'
    ctx.fillRect(0, 0, w, h)
    const lamp = ctx.createRadialGradient(130, 190, 10, 130, 190, 250)
    lamp.addColorStop(0, '#ffca86')
    lamp.addColorStop(0.25, '#a4602a')
    lamp.addColorStop(1, 'rgba(60, 30, 10, 0)')
    ctx.fillStyle = lamp
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#ffe2b0'
    ctx.fillRect(95, 150, 74, 70)
    const light = ctx.createRadialGradient(w / 2, 210, 80, w / 2, 210, 420)
    light.addColorStop(0, 'rgba(130, 170, 235, 0.75)')
    light.addColorStop(1, 'rgba(30, 50, 90, 0)')
    ctx.fillStyle = light
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#d4e4ff'
    ctx.fillRect(w / 2 - 190, 80, 380, 214)
    ctx.fillStyle = '#1e4ea0'
    ctx.fillRect(w / 2 - 190, 236, 380, 30)
    ctx.fillStyle = '#28406e'
    ctx.fillRect(w / 2 + 40, 118, 130, 100)
    ctx.fillStyle = '#020203'
    ctx.beginPath()
    ctx.arc(w / 2 - 30, 300, 74, 0, Math.PI * 2)
    ctx.ellipse(w / 2 - 30, h + 20, 190, 168, 0, 0, Math.PI * 2)
    ctx.fill()
  })
  addMesh(target, worldBox(width + 0.8, height + 0.8, 0.6), library.material('paintedMetal', 0x1d2023, 0.4), [0, 0, -0.35])
  const setCorrupted = addSwappable(target, new PlaneGeometry(width, height), [glow(0xffffff, 1.1, advert), glow(0xffffff, 1.3, room)])
  mergeStatic(target)
  object.add(target)
  return { object, target, setCorrupted }
}

/** 街並みのビルに重ねる、窓の並んだ壁。正面は +Z、原点は上端の中央。ANM-44 では全室に明かりが点き、どの窓にも人が立つ。 */
export function createOfficeFront(width: number, height: number): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const [columns, floors] = [6, Math.floor(height / 3.6)]
  const paint = (crowded: boolean): MeshStandardNodeMaterial => {
    const picture = createPicture(1024, 1024, 23, (ctx, w, h, random) => {
      ctx.fillStyle = '#101216'
      ctx.fillRect(0, 0, w, h)
      const [cw, ch] = [w / columns, h / floors]
      for (let floor = 0; floor < floors; floor++) {
        for (let column = 0; column < columns; column++) {
          const lit = random() < 0.42
          const warm = random() < 0.6
          const [x, y] = [(column + 0.14) * cw, (floor + 0.2) * ch]
          const [ww, wh] = [cw * 0.72, ch * 0.62]
          ctx.fillStyle = lit || crowded ? (warm ? '#f0c06c' : '#dfe8f4') : '#07080b'
          ctx.fillRect(x, y, ww, wh)
          if (crowded) {
            ctx.fillStyle = '#040405'
            ctx.beginPath()
            ctx.ellipse(x + ww / 2, y + wh * 0.34, wh * 0.15, wh * 0.19, 0, 0, Math.PI * 2)
            ctx.fill()
            ctx.beginPath()
            ctx.ellipse(x + ww / 2, y + wh, wh * 0.36, wh * 0.5, 0, Math.PI, Math.PI * 2)
            ctx.fill()
          } else if (lit) {
            // 半分下ろしたブラインドと、窓の桟
            ctx.fillStyle = 'rgba(20, 20, 24, 0.4)'
            ctx.fillRect(x, y, ww, wh * random() * 0.6)
          }
          ctx.fillStyle = '#101216'
          if (!crowded) ctx.fillRect(x + ww / 2 - 3, y, 6, wh)
        }
      }
    })
    return glow(0xffffff, 1.5, picture)
  }
  const setCorrupted = addSwappable(target, new PlaneGeometry(width, height), [paint(false), paint(true)], [0, -height / 2, 0])
  object.add(target)
  return { object, target, setCorrupted }
}

/** 赤白の電波塔。原点は足元。 */
export function createRadioTower(height: number): Group {
  const tower = new Group()
  const [red, white] = [0xa02a20, 0xb8bcc0].map((tint) => new MeshStandardNodeMaterial({ color: tint, roughness: 0.7, emissive: tint, emissiveIntensity: 0.12 }))
  const steps = 10
  const radius = (level: number): number => 4.6 * (1 - level / steps) ** 1.5 + 0.35
  for (let i = 0; i < steps; i++) {
    const material = i % 2 ? white : red
    const [y0, y1] = [(i / steps) * height, ((i + 1) / steps) * height]
    const [r0, r1] = [radius(i), radius(i + 1)]
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const
    corners.forEach(([x, z], k) => {
      const [nx, nz] = corners[(k + 1) % 4]
      addRod(tower, [x * r0, y0, z * r0], [x * r1, y1, z * r1], 0.32, material)
      addRod(tower, [x * r0, y0, z * r0], [nx * r1, y1, nz * r1], 0.16, material)
      addRod(tower, [x * r1, y1, z * r1], [nx * r1, y1, nz * r1], 0.16, material)
    })
  }
  const beacon = glow(0xff2214, 12)
  for (const y of [height, height * 0.6]) addMesh(tower, new SphereGeometry(0.8, 12, 8), beacon, [0, y, radius((y / height) * steps) + 0.4])
  return tower
}

/** ANM-45: ビルの谷間を、大通りに沿って歩いてくる巨大な人影。原点は大通りの突き当たり。 */
export function createGiant(): ApproachingModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const shade = new MeshBasicNodeMaterial({ color: 0x010102 })
  const limb = (parent: Group, rings: readonly (readonly [number, number, number, number])[]): void => {
    addMesh(parent, loft(rings.map(([x, y, z, r]) => ({ center: [x, y, z], rx: r, rz: r })), 4, 0, 16), shade).castShadow = false
  }
  limb(target, [[0, 27, 0, 3.6], [0, 33, 0, 3.2], [0, 42, 0.4, 4.6], [0, 48, 0.6, 5.2], [0, 51, 0.8, 2], [0, 53.5, 1.4, 1.5]])
  const head = addMesh(target, new SphereGeometry(1, 28, 20), shade, [0, 57, 2])
  head.scale.set(2.9, 4.1, 3.1)
  const eye = new MeshBasicNodeMaterial({ color: 0xd8dcc8, fog: false })
  for (const s of [-1, 1]) addMesh(target, new SphereGeometry(0.42, 12, 8), eye, [s * 1.15, 57.4, 4.95])
  const swing = (x: number, y: number, rings: readonly (readonly [number, number, number, number])[]): Group => {
    const pivot = markDynamic(new Group())
    pivot.position.set(x, y, 0)
    limb(pivot, rings)
    target.add(pivot)
    return pivot
  }
  // 膝より下まで届く、長すぎる腕
  const limbs = [-1, 1].flatMap((s) => [
    { pivot: swing(s * 2, 28, [[0, 0, 0, 2.3], [0, -13, 0.8, 1.6], [0, -27, 0, 1.2], [0, -27.8, 1.6, 1]]), phase: s },
    { pivot: swing(s * 5, 48.5, [[0, 0, 0, 1.6], [s * 1.4, -16, 0.4, 1.1], [s * 1.2, -33, 1.4, 0.9], [s * 1.1, -38, 1.8, 0.5]]), phase: -s },
  ])
  mergeStatic(target)
  object.add(target)
  return {
    object,
    target,
    update(seconds) {
      object.visible = seconds !== null
      if (seconds === null) return
      const progress = clamp01(seconds / ANOMALY_TIMING.giantSeconds)
      const stride = seconds * 1.7
      target.position.set(Math.sin(stride) * 0.8, Math.abs(Math.cos(stride)) * 1.1, progress * 110)
      target.rotation.z = Math.sin(stride) * 0.035
      for (const { pivot, phase } of limbs) pivot.rotation.x = Math.sin(stride) * phase * 0.34
    },
  }
}

/** ホームに立つ縦型の表示板。正面は +Z、原点は足元。ANM-46 では「本日 終了」が「次は あなた」になる。 */
export function createPlatformDisplay(library: SurfaceLibrary): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  target.position.y = 1.3
  const paint = (top: string, bottom: string): MeshStandardNodeMaterial => {
    const picture = createPicture(512, 608, 24, (ctx, w, h) => {
      ctx.fillStyle = '#04070c'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#123f6a'
      ctx.fillRect(0, 0, w, 84)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#ffffff'
      ctx.font = `800 58px ${JP_FONT}`
      ctx.fillText('3番線', w / 2, 44)
      ctx.fillStyle = '#ffb22e'
      ctx.font = `900 190px ${JP_FONT}`
      ctx.fillText(top, w / 2, 220, w - 28)
      ctx.fillText(bottom, w / 2, 456, w - 28)
    })
    const screen = glow(0xffffff, 1.6, picture)
    screen.color.set(0x202020)
    return screen
  }
  const frame = library.material('paintedMetal', 0x23282a, 0.5)
  addMesh(target, worldBox(1.16, 1.4, 0.16), frame)
  const setCorrupted = addSwappable(target, new PlaneGeometry(1.08, 1.3), [paint('本日', '終了'), paint('次は', 'あなた')], [0, 0, 0.085])
  mergeStatic(target)
  object.add(target)
  addMesh(object, worldBox(0.4, 0.62, 0.1), frame, [0, 0.31, 0])
  addMesh(object, worldBox(1, 0.05, 0.5), frame, [0, 0.025, 0])
  mergeStatic(object)
  return { object, target, setCorrupted }
}

/** ANM-48: 線路の下から伸びて、ホームの縁を掴む腕の列。縁は X=0 で、-X 側がホーム。原点は手前の端。 */
export function createEdgeHands(): ApproachingModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const skin = new MeshStandardNodeMaterial({ color: 0x1b1614, roughness: 0.35 })
  const tube = (points: readonly (readonly [number, number, number, number])[]): void => {
    addMesh(target, loft(points.map(([x, y, z, r]) => ({ center: [x, y, z], rx: r, rz: r })), 0.4, 0, 10), skin)
  }
  for (const [i, z] of [0, -1.1, -1.9, -3.1, -3.9, -5.1, -6].entries()) {
    const reach = -0.3 - ((i * 7) % 5) * 0.12
    const lean = ((i * 3) % 4) * 0.09 - 0.13
    // 縁の下から出て、肘を立ててホームへ手をつく
    tube([[0.36, -1.1, z - lean, 0.1], [0.3, -0.2, z - lean, 0.09], [0.14, 0.4, z, 0.075], [reach * 0.55, 0.3, z + lean * 0.6, 0.065], [reach, 0.09, z + lean, 0.05]])
    addMesh(target, new SphereGeometry(1, 16, 10), skin, [reach - 0.1, 0.06, z + lean]).scale.set(0.16, 0.05, 0.12)
    // 開いた4本の指と、横へ張り出す親指
    for (let finger = 0; finger < 5; finger++) {
      const thumb = finger === 4
      const spread = thumb ? 0.2 : (finger - 1.5) * 0.075
      const length = thumb ? 0.16 : 0.32 - Math.abs(finger - 1.5) * 0.03
      const [x, fz] = [reach - (thumb ? 0.05 : 0.18), z + lean]
      tube([[x, 0.07, fz + spread * 0.7, 0.028], [x - length * 0.5, 0.1, fz + spread, 0.025], [x - length, 0.015, fz + spread * 1.35, 0.015]])
    }
  }
  mergeStatic(target)
  object.add(target)
  return {
    object,
    target,
    update(seconds) {
      object.visible = seconds !== null
      if (seconds !== null) target.position.y = -1.2 * (1 - smooth(0, ANOMALY_TIMING.handsSeconds, seconds))
    },
  }
}

/** 橋の欄干に付いた河川情報の表示板。正面は +Z、原点は中央。ANM-49 では水位が「天井」になる。 */
export function createRiverBoard(library: SurfaceLibrary): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const [width, height] = [1.7, 1.5]
  const paint = (level: string): MeshStandardNodeMaterial => {
    const picture = createPicture(544, 480, 27, (ctx, w, h) => {
      ctx.fillStyle = '#05070a'
      ctx.fillRect(0, 0, w, h)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#ffffff'
      ctx.font = `900 200px ${JP_FONT}`
      ctx.fillText('水位', w / 2, h * 0.27)
      ctx.fillStyle = '#5fe08a'
      ctx.fillText(level, w / 2, h * 0.75)
    })
    const screen = glow(0xffffff, 1.3, picture)
    screen.color.set(0x202020)
    return screen
  }
  addMesh(target, worldBox(width + 0.14, height + 0.14, 0.14), library.material('paintedMetal', 0x2b3230, 0.5), [0, 0, -0.08])
  const setCorrupted = addSwappable(target, new PlaneGeometry(width, height), [paint('平常'), paint('天井')])
  mergeStatic(target)
  object.add(target)
  return { object, target, setCorrupted }
}

/** ANM-50: 川の中から、胸の高さまで静かに立ち上がる濡れた人の列。原点は水面。 */
export function createWaders(library: SurfaceLibrary): ApproachingModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const robe = library.material('cloth', 0x757c77)
  const skin = new MeshStandardNodeMaterial({ color: 0x8c938c, roughness: 0.45 })
  const hair = new MeshStandardNodeMaterial({ color: 0x040405, roughness: 0.25 })
  const ring = (x: number, y: number, z: number, rx: number, rz = rx): Ring => ({ center: [x, y, z], rx, rz })
  const spots = [[-4, 0.1], [-3, -1.1], [-2.1, 0.3], [-1.1, -0.9], [-0.2, 0.1], [0.8, -1], [1.7, 0]] as const
  const figures = spots.map(([x, z], i) => {
    const figure = markDynamic(new Group())
    figure.position.set(x, 0, z)
    figure.rotation.y = x * -0.05
    addMesh(figure, loft([ring(0, -0.5, 0, 0.2, 0.15), ring(0, 0.4, 0, 0.21, 0.14), ring(0, 0.72, 0, 0.2, 0.11), ring(0, 0.83, 0, 0.08, 0.07)], 0.4, 0.008), robe)
    for (const s of [-1, 1]) addMesh(figure, loft([ring(s * 0.2, 0.75, 0, 0.06), ring(s * 0.26, 0.4, 0.02, 0.055), ring(s * 0.25, -0.4, 0.05, 0.045)], 0.4, 0.006), robe)
    const head = new Group()
    head.position.set(0, 1, 0.03)
    // うつむいた顔に、濡れた長い髪が張り付いている
    head.rotation.set(0.25, 0, ((i * 5) % 3 - 1) * 0.12)
    addMesh(head, new SphereGeometry(1, 24, 18), skin).scale.set(0.095, 0.13, 0.11)
    addMesh(head, new SphereGeometry(1, 24, 18), hair, [0, 0.03, -0.02]).scale.set(0.112, 0.135, 0.12)
    for (let strand = 0; strand < 7; strand++) {
      const a = ((strand - 3) / 3) * 1.9
      const [sx, sz] = [Math.sin(a) * 0.1, Math.cos(a) * 0.105]
      if (strand === 3) continue
      addMesh(head, loft([ring(sx * 0.6, 0.12, sz * 0.6, 0.03), ring(sx, 0, sz, 0.034), ring(sx * 1.15, -0.25, sz * 0.95, 0.03), ring(sx * 1.1, -0.48, sz * 0.9, 0.008)], 0.4, 0, 10), hair)
    }
    figure.add(head)
    mergeStatic(figure)
    target.add(figure)
    return { figure, delay: ((i * 3) % 7) * 0.45 }
  })
  object.add(target)
  return {
    object,
    target,
    update(seconds) {
      object.visible = seconds !== null
      if (seconds === null) return
      const { wadersSeconds } = ANOMALY_TIMING
      for (const { figure, delay } of figures) figure.position.y = -1.25 + 1.3 * smooth(delay, delay + wadersSeconds, seconds)
    },
  }
}

/** 外部モデルが読めないときに使う、逆さの影の仮モデル。 */
function createPlainShade(): ShadeModel {
  const target = new Group()
  const shade = new MeshBasicNodeMaterial({ color: 0x010102 })
  // 照明に頼らず、顔の丸みだけを陰影で見せる
  const pale = new MeshBasicNodeMaterial()
  pale.colorNode = mix(color(0x1c1e1b), color(0x8f938a), smoothstep(0.2, 0.95, normalView.z))
  const tube = (rings: readonly (readonly [number, number, number, number])[]): void => {
    addMesh(target, loft(rings.map(([x, y, z, r]) => ({ center: [x, y, z], rx: r, rz: r })), 0.4, 0, 14), shade)
  }
  tube([[0, -0.85, 0, 0.17], [0, -1.15, 0, 0.14], [0, -1.45, 0, 0.19], [0, -1.56, 0, 0.07], [0, -1.68, 0.01, 0.055]])
  for (const s of [-1, 1]) {
    tube([[s * 0.1, 0, 0.04, 0.05], [s * 0.1, -0.45, 0.02, 0.07], [s * 0.09, -0.95, 0, 0.1]])
    // 重力に従って、頭より下まで垂れる腕
    tube([[s * 0.2, -1.42, 0, 0.055], [s * 0.3, -1.75, 0.04, 0.045], [s * 0.27, -2.2, 0.06, 0.035], [s * 0.26, -2.4, 0.07, 0.015]])
  }
  addMesh(target, new SphereGeometry(1, 48, 36), shade, [0, -1.82, 0]).scale.set(0.125, 0.16, 0.13)
  addMesh(target, new SphereGeometry(1, 64, 48), pale, [0, -1.8, 0.045]).scale.set(0.092, 0.125, 0.1)
  for (const s of [-1, 1]) addMesh(target, new SphereGeometry(1, 40, 28), shade, [s * 0.036, -1.83, 0.135]).scale.set(0.022, 0.03, 0.014)
  addMesh(target, new SphereGeometry(1, 40, 28), shade, [0, -1.735, 0.125]).scale.set(0.026, 0.04, 0.02)
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 0.045
    tube([[x, -1.9, -0.03, 0.045], [x * 1.3, -2.2, -0.02, 0.035], [x * 1.2, -2.6 - (i % 3) * 0.08, 0, 0.01]])
  }
  mergeStatic(target)
  return {
    object: target,
    hang(seconds) {
      const sway = Math.sin(seconds * 1.1)
      target.rotation.set(0, sway * 0.35, sway * 0.03)
    },
    walk() {},
    stare() {},
  }
}

/** ANM-51 の映像と結末で共有する、逆さの影。light は、目の前に映すときに顔を照らす灯。 */
export const createShade = (light?: PointLight): ShadeModel => createLoadedShade(light) ?? createPlainShade()

/** ANM-51: 橋の裏に足をつけ、逆さに立つ黒い影。髪だけが水面へ垂れる。原点は足の裏。 */
export function createHangingShade(): ApproachingModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const shade = createShade()
  shade.object.scale.setScalar(1.07)
  target.add(shade.object)
  object.add(target)
  return {
    object,
    target,
    update(seconds) {
      object.visible = seconds !== null
      if (seconds === null) return
      target.position.y = 2 * (1 - smooth(0, ANOMALY_TIMING.hangSeconds, seconds))
      shade.hang(seconds)
    },
  }
}

/** ビルの屋上に立つ、市の人口の看板。正面は +Z、原点は足元の中央。ANM-52 では「1人」になる。 */
export function createPopulationSign(library: SurfaceLibrary): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const [width, height] = [16, 10.5]
  target.position.y = 1.4 + height / 2
  const paint = (count: string): MeshStandardNodeMaterial => {
    const picture = createPicture(1024, 672, 28, (ctx, w, h) => {
      ctx.fillStyle = '#0d5a3c'
      ctx.fillRect(0, 0, w, h)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#ffffff'
      ctx.font = `900 230px ${JP_FONT}`
      ctx.fillText('人口', w / 2, h * 0.26)
      ctx.fillStyle = '#ffe14a'
      ctx.font = `900 310px ${JP_FONT}`
      ctx.fillText(count, w / 2, h * 0.7, w - 40)
    })
    return glow(0xffffff, 1.1, picture)
  }
  const frame = library.material('paintedMetal', 0x23282a, 0.5)
  addMesh(target, worldBox(width + 0.6, height + 0.6, 0.6), frame, [0, 0, -0.35])
  const setCorrupted = addSwappable(target, new PlaneGeometry(width, height), [paint('41万人'), paint('1人')])
  mergeStatic(target)
  object.add(target)
  for (const x of [-6, -2, 2, 6]) addMesh(object, worldBox(0.4, 1.6, 0.4), frame, [x, 0.7, -0.4])
  mergeStatic(object)
  return { object, target, setCorrupted }
}

/** 笑顔のアドバルーンと、歳末セールの垂れ幕。正面は +Z、原点は気球の中心。ANM-53 では目と口が裂けたように開く。 */
export function createAdBalloon(library: SurfaceLibrary, radius: number): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  // 球の絵は、左から 1/4 の位置が正面になる
  const paint = (corrupted: boolean): MeshStandardNodeMaterial => {
    const picture = createPicture(2048, 1024, 29, (ctx, w, h) => {
      ctx.fillStyle = '#f2b21c'
      ctx.fillRect(0, 0, w, h)
      ctx.translate(w / 4, h / 2)
      ctx.fillStyle = '#0a0705'
      ctx.strokeStyle = '#0a0705'
      ctx.lineCap = 'round'
      const oval = (x: number, y: number, rx: number, ry: number): void => {
        ctx.beginPath()
        ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
        ctx.fill()
      }
      if (!corrupted) {
        for (const s of [-1, 1]) oval(s * 105, -70, 34, 56)
        ctx.lineWidth = 34
        ctx.beginPath()
        ctx.arc(0, 10, 165, Math.PI * 0.14, Math.PI * 0.86)
        ctx.stroke()
        return
      }
      for (const s of [-1, 1]) oval(s * 130, -105, 82, 105)
      ctx.fillStyle = '#ffffff'
      for (const s of [-1, 1]) oval(s * 122, -95, 17, 17)
      // 耳元まで開いた口と、びっしり並ぶ歯
      const mouth = (): void => {
        ctx.beginPath()
        ctx.moveTo(-285, 5)
        ctx.quadraticCurveTo(0, 120, 285, 5)
        ctx.quadraticCurveTo(190, 330, 0, 335)
        ctx.quadraticCurveTo(-190, 330, -285, 5)
      }
      ctx.fillStyle = '#2a0303'
      mouth()
      ctx.fill()
      ctx.save()
      mouth()
      ctx.clip()
      ctx.fillStyle = '#efe6cf'
      for (let i = -7; i <= 7; i++) {
        const lift = (i / 7) ** 2 * 62
        ctx.fillRect(i * 37 - 16, 40 - lift, 32, 82)
        ctx.fillRect(i * 37 - 16, 262 - lift * 2.4, 32, 90)
      }
      ctx.restore()
    })
    return glow(0xffffff, 0.45, picture)
  }
  const setCorrupted = addSwappable(target, new SphereGeometry(radius, 48, 32), [paint(false), paint(true)])
  object.add(target)
  const words = createPicture(192, 1024, 30, (ctx, w, h) => {
    ctx.fillStyle = '#c0201c'
    ctx.fillRect(0, 0, w, h)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#ffffff'
    ctx.font = `900 178px ${JP_FONT}`
    // 縦書きの長音は縦棒になる
    for (const [i, letter] of [...'歳末セ｜ル'].entries()) ctx.fillText(letter, w / 2, ((i + 0.5) * h) / 5)
  })
  const banner = glow(0xffffff, 0.5, words)
  banner.side = DoubleSide
  addMesh(object, new PlaneGeometry(2.8, 15), banner, [0, -radius - 9.5, 0])
  const rope = library.material('paintedMetal', 0x5b6466, 0.3)
  addRod(object, [0, -radius, 0], [0, -radius - 2, 0], 0.07, rope)
  addRod(object, [0, -radius - 17, 0], [0, -radius - 36, 0], 0.07, rope)
  mergeStatic(object)
  return { object, target, setCorrupted }
}

// ---- 異変の起きない、現場を埋める小物 ----

/** 自転車。長さは Z 方向で、原点は中央の足元。 */
export function createBicycle(library: SurfaceLibrary, tint: number): Group {
  const bicycle = new Group()
  const frame = library.material('paintedMetal', tint, 0.4)
  const steel = library.material('paintedMetal', 0xa8aeb2, 0.7)
  const rubber = library.material('paintedMetal', 0x17181a)
  const cross: Vec3 = [0, Math.PI / 2, 0]
  /** かごなどの針金。数mm しかないので、断面は四角で足りる */
  const wire = (from: Vec3, to: Vec3, radius: number): void => addRod(bicycle, from, to, radius, steel, 4)
  for (const z of [-0.54, 0.54]) {
    addMesh(bicycle, new TorusGeometry(0.318, 0.019, 6, 28), rubber, [0, 0.34, z], cross)
    addMesh(bicycle, new TorusGeometry(0.294, 0.009, 3, 28), steel, [0, 0.34, z], cross)
    for (let i = 0; i < 9; i++) addMesh(bicycle, worldBox(0.003, 0.58, 0.003), steel, [(i % 2) * 0.016 - 0.008, 0.34, z], [(i / 9) * Math.PI, 0, 0])
    addMesh(bicycle, new CylinderGeometry(0.02, 0.02, 0.09, 10), steel, [0, 0.34, z], [0, 0, Math.PI / 2])
    // 泥除けと、それを支える細い棒
    addMesh(bicycle, new TorusGeometry(0.352, 0.016, 3, 16, z < 0 ? 2.5 : 1.9), steel, [0, 0.34, z], [0, Math.PI / 2, 0]).rotation.set(z < 0 ? 0.15 : -0.75, Math.PI / 2, 0, 'XYZ')
  }
  const tubes: readonly (readonly [Vec3, Vec3, number])[] = [
    [[0.03, 0.34, -0.54], [0.025, 0.3, -0.08], 0.01], [[-0.03, 0.34, -0.54], [-0.025, 0.3, -0.08], 0.01],
    [[0.03, 0.34, -0.54], [0.012, 0.72, -0.2], 0.008], [[-0.03, 0.34, -0.54], [-0.012, 0.72, -0.2], 0.008],
    [[0, 0.3, -0.08], [0, 0.78, -0.225], 0.017], [[0, 0.3, -0.08], [0, 0.66, 0.4], 0.02], [[0, 0.5, -0.14], [0, 0.76, 0.375], 0.016],
    [[0, 0.63, 0.41], [0, 0.82, 0.355], 0.021], [[0.035, 0.34, 0.54], [0.03, 0.66, 0.4], 0.011], [[-0.035, 0.34, 0.54], [-0.03, 0.66, 0.4], 0.011],
  ]
  for (const [from, to, radius] of tubes) addRod(bicycle, from, to, radius, frame)
  addRod(bicycle, [0, 0.76, -0.22], [0, 0.86, -0.25], 0.012, steel)
  addRod(bicycle, [0, 0.8, 0.36], [0, 0.98, 0.31], 0.012, steel)
  // 手前へ曲がったハンドルと、握り・ブレーキ
  for (const s of [-1, 1]) {
    addRod(bicycle, [0, 0.98, 0.31], [s * 0.2, 1.03, 0.3], 0.011, steel)
    addRod(bicycle, [s * 0.2, 1.03, 0.3], [s * 0.27, 1.0, 0.13], 0.011, steel)
    addRod(bicycle, [s * 0.262, 1.004, 0.16], [s * 0.284, 0.994, 0.06], 0.017, rubber)
    addRod(bicycle, [s * 0.21, 1.005, 0.29], [s * 0.25, 0.965, 0.14], 0.005, steel)
  }
  // 後ろが広いサドル
  addMesh(bicycle, loft([{ center: [0, 0.885, -0.4], rx: 0.03, rz: 0.012 }, { center: [0, 0.885, -0.35], rx: 0.095, rz: 0.035 }, { center: [0, 0.885, -0.24], rx: 0.07, rz: 0.03 }, { center: [0, 0.88, -0.12], rx: 0.024, rz: 0.02 }, { center: [0, 0.875, -0.09], rx: 0.006, rz: 0.006 }], 0.4, 0, 12), rubber)
  // 鎖の覆い・踏み板・荷台・立て棒
  addMesh(bicycle, roundedBox([0.022, 0.1, 0.5], 0.01), frame, [0.05, 0.315, -0.3], [0.07, 0, 0])
  addMesh(bicycle, new CylinderGeometry(0.095, 0.095, 0.02, 20), frame, [0.05, 0.3, -0.08], [0, 0, Math.PI / 2])
  for (const s of [-1, 1]) {
    addRod(bicycle, [s * 0.075, 0.3, -0.08], [s * 0.08, 0.3 - s * 0.15, -0.02], 0.008, steel)
    addMesh(bicycle, worldBox(0.09, 0.022, 0.07), rubber, [s * 0.13, 0.3 - s * 0.15, -0.02])
    addRod(bicycle, [s * 0.05, 0.72, -0.78], [s * 0.05, 0.74, -0.28], 0.007, steel)
    addRod(bicycle, [s * 0.05, 0.72, -0.72], [s * 0.04, 0.34, -0.54], 0.005, steel)
    addRod(bicycle, [s * 0.05, 0.34, -0.54], [s * 0.14, 0.01, -0.62], 0.009, steel)
  }
  addRod(bicycle, [-0.14, 0.012, -0.62], [0.14, 0.012, -0.62], 0.009, steel)
  for (const z of [-0.74, -0.62, -0.5, -0.38]) addMesh(bicycle, worldBox(0.1, 0.008, 0.012), steel, [0, 0.73, z])
  addMesh(bicycle, new CylinderGeometry(0.035, 0.028, 0.06, 14), steel, [0, 0.66, 0.47], [Math.PI / 2, 0, 0])
  // 底へ向かってすぼまる前かご
  const [low, high] = [0.72, 0.95]
  const corner = (x: number, z: number, y: number): Vec3 => {
    const spread = 0.8 + 0.2 * ((y - low) / (high - low))
    return [x * 0.175 * spread, y, 0.6 + z * 0.13 * spread]
  }
  for (const y of [low, 0.78, 0.835, 0.89, high]) {
    const ring = [corner(-1, -1, y), corner(1, -1, y), corner(1, 1, y), corner(-1, 1, y)]
    ring.forEach((from, i) => wire(from, ring[(i + 1) % 4], y === high ? 0.007 : 0.0035))
  }
  for (let i = -3; i <= 3; i++) for (const z of [-1, 1]) wire(corner(i / 3, z, low), corner(i / 3, z, high), 0.0035)
  for (let i = -1; i <= 1; i++) for (const x of [-1, 1]) wire(corner(x, i / 1.5, low), corner(x, i / 1.5, high), 0.0035)
  addMesh(bicycle, worldBox(0.27, 0.005, 0.2), steel, [0, low, 0.6])
  return bicycle
}

/** 積み上げた酒屋の空き瓶ケース。瓶の首がのぞく。原点は足元。 */
export function createCrates(library: SurfaceLibrary): Group {
  const crates = new Group()
  const glass = library.material('paintedMetal', 0x3a2410)
  const mark = new MeshStandardNodeMaterial({
    map: createPicture(256, 96, 24, (ctx, w, h) => {
      ctx.fillStyle = '#d8d3c4'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `900 62px ${JP_FONT}`
      ctx.fillText('丸福酒店', w / 2, h / 2 + 2)
    }),
    roughness: 0.6,
    alphaTest: 0.4,
  })
  const [w, h, d] = [0.36, 0.31, 0.44]
  const stack = [[0, 0, 0, 0.05, 0xc79a1c, false], [0, 0.32, 0, -0.06, 0xb5301c, false], [0.02, 0.64, 0, 0.1, 0xc79a1c, true], [0.06, 0, 0.5, 0.2, 0xb5301c, false], [0.05, 0.32, 0.49, 0.1, 0xb5301c, true]] as const
  for (const [x, y, z, turn, tint, open] of stack) {
    const crate = new Group()
    crate.position.set(x, y, z)
    crate.rotation.y = turn
    crates.add(crate)
    const plastic = library.material('paintedMetal', tint)
    // 上下の帯を、四隅と側面の柱でつなぐ。柱の間から中の瓶が見える
    for (const s of [-1, 1]) {
      for (const [at, tall] of [[0.045, 0.09], [h - 0.05, 0.1]] as const) {
        addMesh(crate, worldBox(w, tall, 0.016), plastic, [0, at, s * (d / 2 - 0.008)])
        addMesh(crate, worldBox(0.016, tall, d), plastic, [s * (w / 2 - 0.008), at, 0])
      }
      for (const lip of [0.012, h - 0.008]) {
        addMesh(crate, worldBox(w + 0.014, 0.014, 0.014), plastic, [0, lip, s * (d / 2)])
        addMesh(crate, worldBox(0.014, 0.014, d + 0.014), plastic, [s * (w / 2), lip, 0])
      }
      for (const at of [-1, -0.34, 0.34, 1]) addMesh(crate, worldBox(at % 1 ? 0.018 : 0.03, h, 0.012), plastic, [at * (w / 2 - 0.012), h / 2, s * (d / 2 - 0.005)])
      for (const at of [-1, -0.5, 0, 0.5, 1]) addMesh(crate, worldBox(0.012, h, at % 1 || at === 0 ? 0.018 : 0.03), plastic, [s * (w / 2 - 0.005), h / 2, at * (d / 2 - 0.012)])
      // 持ち手の穴と、店の名前
      addMesh(crate, worldBox(0.1, 0.032, 0.004), glass, [0, h - 0.042, s * (d / 2 + 0.0005)])
      addMesh(crate, new PlaneGeometry(0.17, 0.064), mark, [s * (w / 2 + 0.002), h - 0.052, 0], [0, (s * Math.PI) / 2, 0]).castShadow = false
    }
    addMesh(crate, worldBox(w - 0.03, 0.01, d - 0.03), glass, [0, 0.02, 0])
    const bottle = turned(open ? [[0.036, 0.03], [0.036, 0.2], [0.015, 0.26], [0.013, 0.325], [0.016, 0.33], [0, 0.332]] : [[0.036, 0.03], [0.036, 0.2], [0.015, 0.29]], 6)
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < 5; k++) {
        // 上に別のケースが載っていれば、奥の瓶は見えない
        const inner = i > 0 && i < 3 && k > 0 && k < 4
        if (open || !inner) addMesh(crate, bottle.clone(), glass, [-0.123 + i * 0.082, 0, -0.164 + k * 0.082])
      }
    }
    bottle.dispose()
  }
  return crates
}

/** 常緑の低木を植えた鉢。原点は足元。 */
export function createPlanter(library: SurfaceLibrary, height: number): Group {
  const planter = new Group()
  const clay = library.material('soil', 0xc87850)
  addMesh(planter, turned([[0, 0], [0.17, 0], [0.18, 0.022], [0.17, 0.024], [0.115, 0.012]], 18), clay)
  addMesh(planter, turned([[0.11, 0.012], [0.122, 0.03], [0.152, 0.2], [0.168, 0.205], [0.174, 0.215], [0.174, 0.25], [0.166, 0.26], [0.154, 0.258], [0.148, 0.225], [0, 0.23]], 18), clay)
  const random = createRandom(Math.round(height * 100))
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1
    addRod(planter, [Math.cos(a) * 0.02, 0.22, Math.sin(a) * 0.02], [Math.cos(a) * 0.05, 0.22 + (height - 0.3) * 0.6, Math.sin(a) * 0.05], 0.008, clay)
  }
  // 茂みの芯を暗い塊で埋め、その外側に葉を並べる。葉の面は外を向き、少しずつ傾く
  const middle = 0.29 + (height - 0.29) / 2
  const [wide, tall] = [0.165, (height - 0.29) / 2]
  addMesh(planter, new SphereGeometry(1, 10, 8).scale(wide * 0.68, tall * 0.74, wide * 0.68), library.material('plant', 0x16301c), [0, middle, 0])
  const [young, old]: [Vector3[], Vector3[]] = [[], []]
  const shape = createRelief(Math.round(height * 100) + 7)
  const count = Math.round(250 + height * 260)
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count
    const a = i * 2.39996
    const out = new Vector3(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y))
    // 刈り込んでいない株の、でこぼこした輪郭
    const depth = 0.76 + random() * 0.22 + 0.16 * shape(a * 0.9, y * 2.2)
    const root = new Vector3(out.x * wide * depth, middle + out.y * tall * depth, out.z * wide * depth)
    const face = out.clone().add(new Vector3(random() - 0.5, random() * 0.7, random() - 0.5)).normalize()
    // 葉先は下がり気味に、ばらけた向きへ伸びる
    const along = new Vector3(random() - 0.5, -0.35 - random() * 0.4, random() - 0.5).addScaledVector(out, 0.35)
    along.addScaledVector(face, -along.dot(face)).normalize().multiplyScalar(0.055 + random() * 0.03)
    const across = new Vector3().crossVectors(face, along).normalize().multiplyScalar(0.018 + random() * 0.009)
    const mid = root.clone().addScaledVector(along, 0.45).addScaledVector(face, 0.006)
    const tip = root.clone().add(along)
    const list = random() < 0.3 ? young : old
    const [left, right] = [mid.clone().sub(across), mid.clone().add(across)]
    list.push(root, left, right, left, tip, right)
  }
  for (const [corners, tone] of [[old, 0x2f5a34], [young, 0x4d7a3c]] as const) {
    const leaves = new BufferGeometry().setFromPoints(corners)
    leaves.setAttribute('uv', new Float32BufferAttribute(corners.flatMap(({ x, y }) => [x * 5, y * 5]), 2))
    leaves.computeVertexNormals()
    addMesh(planter, leaves, library.material('plant', tone))
  }
  return planter
}

/** 門松。原点は足元。 */
export function createKadomatsu(library: SurfaceLibrary): Group {
  const pine = new Group()
  const bamboo = library.material('plant', 0x6f9a4a)
  const cut = library.material('plant', 0xe6dfb8)
  for (const [x, z, h] of [[-0.07, 0, 1.05], [0.07, 0, 0.88], [0, 0.09, 0.72]] as const) {
    addMesh(pine, new CylinderGeometry(0.052, 0.052, h, 16), bamboo, [x, h / 2, z])
    addMesh(pine, new CylinderGeometry(0.044, 0.044, 0.012, 16), cut, [x, h + 0.004, z + 0.006], [0.5, 0, 0])
  }
  addMesh(pine, new CylinderGeometry(0.17, 0.18, 0.34, 24), library.material('soil', 0xe8c878), [0, 0.17, 0])
  const needles = library.material('plant', 0x244a2a)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    addMesh(pine, new SphereGeometry(0.075, 8, 6), needles, [Math.cos(a) * 0.14, 0.4 + (i % 2) * 0.08, Math.sin(a) * 0.14])
  }
  return pine
}

/** 網を掛けたごみ集積所。原点は足元。 */
export function createGarbageSpot(library: SurfaceLibrary): Group {
  const spot = new Group()
  const bag = library.material('canvas', 0xc4ccd0)
  const relief = createRelief(52)
  const bags = [[0, -0.4, 0.3], [0.05, 0.1, 0.27], [-0.03, 0.56, 0.31], [0.02, -0.12, 0.24]] as const
  bags.forEach(([x, z, s], i) => {
    const y = s === 0.24 ? 0.5 : s * 0.72
    // 中身で角張り、底は潰れ、口へ向かって皺が寄る
    const body = new SphereGeometry(1, 20, 14)
    const position = body.getAttribute('position')
    for (let k = 0; k < position.count; k++) {
      const [px, py, pz] = [position.getX(k), position.getY(k), position.getZ(k)]
      const a = Math.atan2(pz, px)
      const gather = smooth(0.35, 0.95, py)
      const r = s * (1 + 0.13 * relief(a * 1.6 + i * 9, py * 2.4) + 0.05 * relief(a * 4 + i * 5, py * 6) - 0.32 * gather * gather + 0.05 * gather * Math.sin(a * 11 + i))
      position.setXYZ(k, px * r, Math.max(py, -0.72) * r * (1 + 0.25 * gather), pz * r)
    }
    // 回した継ぎ目の頂点は同じ位置でも法線が割れるが、皺に紛れる
    body.computeVertexNormals()
    addMesh(spot, body, bag, [x, y, z])
    const top = y + s * 0.8
    addMesh(spot, new CylinderGeometry(0.022, 0.04, 0.06, 9), bag, [x, top, z])
    for (const turn of [0.6, 2.5, 4.4]) addMesh(spot, new SphereGeometry(1, 7, 5).scale(0.022, 0.05, 0.036), bag, [x + Math.cos(turn) * 0.03, top + 0.05, z + Math.sin(turn) * 0.03], [Math.sin(turn) * 0.6, 0, -Math.cos(turn) * 0.6])
  })
  // 袋の山に沿って垂れる網。遠目に消えないよう、抜かずに半透明で重ねる
  const mesh = createPicture(256, 256, 19, (ctx, w) => {
    ctx.strokeStyle = '#3f86cc'
    ctx.lineWidth = 6
    for (let i = -8; i <= 8; i++) {
      for (const s of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo((i * w) / 4, 0)
        ctx.lineTo((i * w) / 4 + s * w, w)
        ctx.stroke()
      }
    }
  })
  const net = new MeshStandardNodeMaterial({ map: mesh, roughness: 0.8, transparent: true, depthWrite: false, side: DoubleSide })
  const drape = sheet(14, 16, [1.7, 1.9], 0.36, (u, v) => {
    const [across, z] = [u * 2 - 1, 0.95 - v * 1.85]
    const ends = Math.sqrt(clamp01(Math.min(v, 1 - v) / 0.16))
    const crest = (0.62 + 0.14 * relief(z * 2.2, 3.5)) * ends
    const side = Math.sign(across) * Math.sin((Math.abs(across) * Math.PI) / 2)
    return [side * (0.36 + 0.05 * relief(z * 3, 8 + across)), 0.03 + crest * Math.cos((across * Math.PI) / 2) ** 0.7, z]
  })
  addMesh(spot, drape, net).castShadow = false
  return spot
}

/** 町内会の掲示板。正面は +Z、原点は足元。 */
export function createNoticeStand(library: SurfaceLibrary): Group {
  const stand = new Group()
  const metal = library.material('paintedMetal', 0x5b6466, 0.5)
  const picture = createPicture(512, 320, 18, (ctx, w, h) => {
    ctx.fillStyle = '#4d6a55'
    ctx.fillRect(0, 0, w, h)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const [x, y, pw, ph, tint, text] of [[24, 30, 200, 260, '#efece2', '防犯'], [250, 30, 232, 120, '#e8d9a0', '年末清掃'], [250, 172, 110, 118, '#dfe6ea', '回覧'], [374, 172, 108, 118, '#ecd6d2', '火の用心']] as const) {
      ctx.fillStyle = tint
      ctx.fillRect(x, y, pw, ph)
      ctx.fillStyle = '#24282c'
      ctx.font = `800 ${Math.min(64, (pw - 16) / text.length)}px ${JP_FONT}`
      ctx.fillText(text, x + pw / 2, y + ph / 2)
    }
  })
  for (const x of [-0.62, 0.62]) addMesh(stand, new CylinderGeometry(0.03, 0.03, 1.9, 12), metal, [x, 0.95, 0])
  addMesh(stand, worldBox(1.3, 0.84, 0.06), metal, [0, 1.4, 0])
  addMesh(stand, new PlaneGeometry(1.22, 0.76), new MeshStandardNodeMaterial({ map: picture, roughness: 0.7 }), [0, 1.4, 0.035])
  addMesh(stand, worldBox(1.42, 0.05, 0.24), metal, [0, 1.86, 0.03])
  return stand
}

/** 公園のごみ箱。原点は足元。 */
export function createBin(library: SurfaceLibrary): Group {
  const bin = new Group()
  const iron = library.material('paintedMetal', 0x4b5a50, 0.4)
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2
    addMesh(bin, worldBox(0.03, 0.72, 0.012), iron, [Math.sin(a) * 0.24, 0.4, Math.cos(a) * 0.24], [0, a, 0])
  }
  for (const y of [0.06, 0.76]) addMesh(bin, new TorusGeometry(0.245, 0.016, 8, 32), iron, [0, y, 0], [Math.PI / 2, 0, 0])
  addMesh(bin, new CylinderGeometry(0.21, 0.19, 0.6, 20), library.material('paintedMetal', 0x9aa2a6), [0, 0.38, 0])
  return bin
}

/** 積み上げた土のう。長さは X 方向、原点は足元。 */
export function createSandbags(library: SurfaceLibrary): Group {
  const bags = new Group()
  const cloth = library.material('canvas', 0xb8b09a)
  for (const [y, count] of [[0.09, 4], [0.25, 3], [0.41, 2]] as const) {
    for (let i = 0; i < count; i++) {
      addMesh(bags, new SphereGeometry(1, 16, 10), cloth, [(i - (count - 1) / 2) * 0.42, y, (i % 2) * 0.03], [0, i * 0.2, 0]).scale.set(0.24, 0.1, 0.16)
    }
  }
  return bags
}

/** ホームのベンチ。正面は +Z、原点は足元。 */
export function createPlatformBench(library: SurfaceLibrary): Group {
  const bench = new Group()
  const steel = library.material('paintedMetal', 0x8d979b, 0.6)
  const seat = library.material('paintedMetal', 0x2f6fb0)
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.5
    addMesh(bench, worldBox(0.44, 0.05, 0.42), seat, [x, 0.42, 0])
    addMesh(bench, worldBox(0.44, 0.42, 0.05), seat, [x, 0.68, -0.21], [-0.16, 0, 0])
  }
  addMesh(bench, worldBox(2, 0.06, 0.08), steel, [0, 0.36, 0])
  for (const x of [-0.8, 0.8]) addMesh(bench, worldBox(0.07, 0.36, 0.34), steel, [x, 0.18, 0])
  return bench
}

/** 川に浮かぶカモ。正面は +Z、原点は水面。 */
export function createDuck(library: SurfaceLibrary): Group {
  const duck = new Group()
  const slab = (y: number, z: number, rx: number, rz: number): Ring => ({ center: [0, y, z], rx, rz })
  const body = library.material('fur', 0x6b5a48)
  addMesh(duck, loft([slab(0.1, -0.3, 0.02, 0.02), slab(0.07, -0.2, 0.09, 0.06), slab(0.05, 0, 0.13, 0.1), slab(0.06, 0.16, 0.09, 0.08), slab(0.08, 0.22, 0.02, 0.02)], 0.3, 0, 16), body)
  addMesh(duck, loft([slab(0.08, 0.14, 0.05, 0.05), slab(0.2, 0.17, 0.035, 0.035), slab(0.26, 0.19, 0.03, 0.03)], 0.3, 0, 12), body)
  addMesh(duck, new SphereGeometry(0.06, 16, 12), library.material('fur', 0x1f4a34), [0, 0.28, 0.2])
  addMesh(duck, new SphereGeometry(1, 10, 8), library.material('paintedMetal', 0xc99a2e), [0, 0.265, 0.28]).scale.set(0.025, 0.012, 0.05)
  return duck
}

/** 欄干に掛けた救命浮き輪。正面は +Z、原点は中央。 */
export function createLifebuoy(library: SurfaceLibrary): Group {
  const buoy = new Group()
  addMesh(buoy, new TorusGeometry(0.34, 0.085, 12, 40), library.material('paintedMetal', 0xc8481c))
  const band = library.material('paintedMetal', 0xe4e4de)
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2
    addMesh(buoy, new CylinderGeometry(0.092, 0.092, 0.12, 14), band, [Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0], [0, 0, a])
  }
  return buoy
}
