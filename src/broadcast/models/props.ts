import {
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  type ColorRepresentation,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  type Object3D,
  PlaneGeometry,
  type PointLight,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three/webgpu'
import { color, float, materialEmissive, mix, normalView, smoothstep, step, texture, uniform, uv, vec2 } from 'three/tsl'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import { addMesh, clamp01, glow, loft, markDynamic, mergeStatic, type Ring, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createRelief, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { createPicture, createRandom, type Ctx } from '../textures.ts'
import { createLoadedShade, type ShadeModel } from './characters.ts'
import { growFur } from './park.ts'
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
export function tinted(geometry: BufferGeometry, pick: ColorRepresentation | ((x: number, y: number, z: number) => Color)): BufferGeometry {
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

type Tone = Parameters<typeof tinted>[1]
export type Brush = (parent: Object3D, geometry: BufferGeometry, tone: Tone, at?: Vec3, rotation?: Vec3) => Mesh

/** 塗り分けを頂点の色で行う材質。何色で作っても、描画は1回にまとまる。 */
export function brush(roughness: number, metalness = 0): Brush {
  const material = new MeshStandardNodeMaterial({ vertexColors: true, roughness, metalness })
  return (parent, geometry, tone, at, rotation) => addMesh(parent, tinted(geometry, tone), material, at, rotation)
}

const BOOK_TITLES = ['海の地図', '冬の庭', '町の歴史', '星の図鑑', '小さな駅', '旅の手帖', '川と暮らし', '料理の基本', '山の便り', '昔ばなし', '植物の世界', '日本の祭り', '朝の散歩', '古い時計', '森の音', '鉄道の旅', '手紙', '季節の花', '鳥の観察', '短編集', '港町', '工作入門', '天気の話', '詩集']

export interface Bookbinder {
  /** 本を1冊作る。size は幅・高さ・奥行き、原点は背の下の中央から奥行きの半分だけ奥 */
  bind(parent: Object3D, [w, h, depth]: Vec3, lean: number): Group
}

/** 本棚の本。背表紙24種を1枚の絵に並べ、どの本も同じ材質で描く。labels は図書館の請求記号、detail は絵の細かさ、shade は全体の明るさ。 */
export function createBookbinder(seed: number, covers: readonly string[], random: () => number, { labels = false, detail = 1, shade = 0xffffff } = {}): Bookbinder {
  const columns = BOOK_TITLES.length + 1
  const map = createPicture(1600 * detail, 512 * detail, seed, (ctx, width, height, roll) => {
    const [w, h] = [width / detail, height / detail]
    if (detail !== 1) ctx.scale(detail, detail)
    const cw = w / columns
    BOOK_TITLES.forEach((title, i) => {
      const tone = covers[(i * 5) % covers.length]
      const pale = new Color(tone).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace).l > 0.55
      const x = i * cw
      ctx.fillStyle = tone
      ctx.fillRect(x, 0, cw, h)
      ctx.fillStyle = pale ? 'rgba(80, 40, 20, 0.7)' : 'rgba(214, 182, 110, 0.85)'
      for (const y of [22, 32, h - 118]) ctx.fillRect(x, y, cw, 3 + (i % 3) * 2)
      if (i % 4 === 1) {
        ctx.fillStyle = '#e8e0c8'
        ctx.fillRect(x + 8, 60, cw - 16, 270)
      }
      ctx.fillStyle = i % 4 === 1 || pale ? '#2a211a' : '#efe6cc'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `700 38px ${JP_FONT}`
      const letters = [...title]
      const pitch = Math.min(46, 270 / letters.length)
      letters.forEach((letter, k) => ctx.fillText(letter, x + cw / 2, 88 + k * pitch))
      if (!labels) return
      ctx.fillStyle = '#f2efe4'
      ctx.fillRect(x + 6, h - 92, cw - 12, 58)
      ctx.strokeStyle = '#2f6a4c'
      ctx.lineWidth = 3
      ctx.strokeRect(x + 6, h - 92, cw - 12, 58)
      ctx.fillStyle = '#28302c'
      ctx.font = `700 20px ${JP_FONT}`
      ctx.fillText(String(200 + Math.floor(roll() * 700)), x + cw / 2, h - 63)
    })
    // 最後の列は、小口の紙
    ctx.fillStyle = '#ddd2b6'
    ctx.fillRect(w - cw, 0, cw, h)
    ctx.fillStyle = 'rgba(120, 100, 70, 0.35)'
    for (let x = w - cw; x < w; x += 4) ctx.fillRect(x, 0, 1.4, h)
  })
  const spines = new MeshStandardNodeMaterial({ roughness: 0.7, map, color: shade })
  const useColumn = (geometry: BufferGeometry, column: number): BufferGeometry => {
    const uv = geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setX(i, (column + uv.getX(i)) / columns)
    return geometry
  }
  return {
    // 何百冊も並ぶので、見える面だけを作る。背・左右の表紙・少し沈んだ頁の天
    bind(parent, [w, h, depth], lean) {
      const pick = Math.floor(random() * BOOK_TITLES.length)
      const book = new Group()
      // 背の丸みは、陰影の向きだけで付ける。数px の細い面に割ると、描画が重くなる
      const spine = useColumn(new PlaneGeometry(w, h), pick)
      const normal = spine.getAttribute('normal')
      for (let i = 0; i < normal.count; i++) normal.setXYZ(i, i % 2 ? 0.6 : -0.6, 0, 0.8)
      addMesh(book, spine, spines, [0, h / 2, depth / 2])
      for (const s of [-1, 1]) {
        const cover = new PlaneGeometry(depth, h)
        const uv = cover.getAttribute('uv')
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (pick + 0.5) / columns, 0.985)
        addMesh(book, cover, spines, [(s * w) / 2, h / 2, 0], [0, (s * Math.PI) / 2, 0])
      }
      addMesh(book, useColumn(new PlaneGeometry(w, depth), columns - 1), spines, [0, h - 0.005, 0], [-Math.PI / 2, 0, 0])
      book.rotation.z = lean
      parent.add(book)
      return book
    },
  }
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

/** 凸面の鏡に映る、木立の迫る夕方の山道。 */
function paintMountainRoad(ctx: Ctx, w: number, h: number, random: () => number): void {
  const horizon = h * 0.47
  const sky = ctx.createLinearGradient(0, 0, 0, horizon)
  sky.addColorStop(0, '#5a6a7e')
  sky.addColorStop(1, '#a89c90')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#4e4a3e'
  ctx.fillRect(0, horizon, w, h - horizon)
  // 縁へ向かって反りながら広がる、古い舗装の道
  ctx.fillStyle = '#64676a'
  ctx.beginPath()
  ctx.moveTo(w * 0.475, horizon)
  ctx.quadraticCurveTo(w * 0.36, h * 0.64, w * 0.12, h)
  ctx.lineTo(w * 0.88, h)
  ctx.quadraticCurveTo(w * 0.64, h * 0.64, w * 0.525, horizon)
  ctx.fill()
  for (let i = 0; i < 420; i++) {
    const v = 50 + random() * 70
    ctx.fillStyle = `rgba(${v}, ${v * 0.96}, ${v * 0.86}, 0.3)`
    const y = horizon + random() ** 0.7 * (h - horizon)
    ctx.fillRect(random() * w, y, 2 + ((y - horizon) / h) * 22, 1.5 + ((y - horizon) / h) * 5)
  }
  // 奥の山と、両側の杉。遠いほど小さく、縁では大きく反る
  ctx.fillStyle = '#6c7680'
  ctx.beginPath()
  ctx.moveTo(w * 0.1, horizon + 4)
  ctx.quadraticCurveTo(w * 0.36, h * 0.3, w * 0.52, h * 0.39)
  ctx.quadraticCurveTo(w * 0.7, h * 0.33, w * 0.92, horizon + 4)
  ctx.fill()
  for (const s of [-1, 1]) {
    for (let i = 15; i >= 0; i--) {
      const t = 1 - i / 15
      const x = w / 2 + s * w * (0.055 + 0.43 * t ** 1.7) + (random() - 0.5) * 10
      const base = horizon + 6 + t ** 2 * h * 0.24
      const tall = h * (0.07 + 0.5 * t ** 1.4) * (0.85 + random() * 0.3)
      const lean = -s * t * tall * 0.16
      const v = 0.5 + 0.7 * (1 - t)
      ctx.fillStyle = `rgb(${44 * v}, ${54 * v}, ${48 * v})`
      ctx.beginPath()
      const half = tall * 0.17
      ctx.moveTo(x + lean, base - tall)
      for (let k = 1; k <= 6; k++) {
        ctx.lineTo(x + lean * (1 - k / 6) + (half * k) / 6 + 3, base - tall * (1 - k / 6))
        ctx.lineTo(x + lean * (1 - k / 6) + (half * k) / 8, base - tall * (1 - k / 6) - 2)
      }
      for (let k = 6; k >= 1; k--) {
        ctx.lineTo(x + lean * (1 - k / 6) - (half * k) / 8, base - tall * (1 - k / 6) - 2)
        ctx.lineTo(x + lean * (1 - k / 6) - (half * k) / 6 - 3, base - tall * (1 - k / 6))
      }
      ctx.fill()
    }
  }
}

/** 山道に立つ人。濡れた長い髪で顔が半ば隠れ、腕が膝より下まで届く。背景は透明で、足元は絵の下端の近く。 */
function paintStranger(ctx: Ctx, w: number, _h: number, random: () => number): void {
  const x = w / 2
  ctx.filter = 'blur(1.6px)'
  // 裾の裂けた長い服から伸びる、細い脚と素足
  for (const s of [-1, 1]) {
    const leg = ctx.createLinearGradient(0, 560, 0, 735)
    leg.addColorStop(0, '#0b0c0d')
    leg.addColorStop(1, '#4a4844')
    ctx.fillStyle = leg
    ctx.beginPath()
    ctx.moveTo(x + s * 14, 560)
    ctx.quadraticCurveTo(x + s * 17, 640, x + s * 20, 716)
    ctx.lineTo(x + s * 48, 738)
    ctx.lineTo(x + s * 22, 740)
    ctx.quadraticCurveTo(x + s * 38, 700, x + s * 40, 560)
    ctx.fill()
  }
  const dress = ctx.createLinearGradient(x - 90, 0, x + 90, 0)
  dress.addColorStop(0, '#0c0e10')
  dress.addColorStop(0.42, '#30343a')
  dress.addColorStop(0.6, '#1f2226')
  dress.addColorStop(1, '#090a0c')
  ctx.fillStyle = dress
  ctx.beginPath()
  ctx.moveTo(x - 16, 236)
  ctx.bezierCurveTo(x - 40, 262, x - 72, 256, x - 78, 300)
  ctx.quadraticCurveTo(x - 60, 420, x - 84, 612)
  for (let i = 0; i <= 14; i++) ctx.lineTo(x - 84 + i * 12, 600 + random() * 34)
  ctx.quadraticCurveTo(x + 58, 420, x + 76, 306)
  ctx.bezierCurveTo(x + 72, 264, x + 40, 262, x + 16, 236)
  ctx.fill()
  // 水を吸って垂れた布の襞
  for (let i = 0; i < 16; i++) {
    const from = x - 52 + i * 7
    ctx.strokeStyle = i % 2 ? 'rgba(4, 5, 6, 0.55)' : 'rgba(90, 96, 104, 0.16)'
    ctx.lineWidth = 2 + random() * 3
    ctx.beginPath()
    ctx.moveTo(from, 330 + random() * 60)
    ctx.quadraticCurveTo(from + (from - x) * 0.05, 480, from + (from - x) * 0.4, 608)
    ctx.stroke()
  }
  // 長すぎる腕と、指
  for (const s of [-1, 1]) {
    ctx.strokeStyle = '#121416'
    ctx.lineWidth = 25
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x + s * 68, 292)
    ctx.quadraticCurveTo(x + s * 92, 400, x + s * 84, 520)
    ctx.stroke()
    ctx.strokeStyle = '#6a665f'
    ctx.lineWidth = 11
    ctx.beginPath()
    ctx.moveTo(x + s * 84, 528)
    ctx.lineTo(x + s * 82, 590)
    ctx.stroke()
    ctx.lineWidth = 4.5
    for (let i = 0; i < 4; i++) {
      ctx.beginPath()
      ctx.moveTo(x + s * (76 + i * 4), 588)
      ctx.quadraticCurveTo(x + s * (72 + i * 7), 616, x + s * (74 + i * 5), 640 - Math.abs(i - 1.5) * 7)
      ctx.stroke()
    }
  }
  // 片側へ、深く傾いた頭
  ctx.translate(x, 232)
  ctx.rotate(0.24)
  ctx.fillStyle = '#4c4a46'
  ctx.fillRect(-15, -34, 30, 52)
  const skin = ctx.createRadialGradient(8, -72, 4, 2, -62, 62)
  skin.addColorStop(0, '#c4beb2')
  skin.addColorStop(0.6, '#8c877d')
  skin.addColorStop(1, '#1e1d1c')
  ctx.fillStyle = skin
  ctx.beginPath()
  ctx.ellipse(0, -62, 37, 54, 0, 0, Math.PI * 2)
  ctx.fill()
  // 影に沈んだ目元の奥で、目だけが小さく光る
  for (const s of [-1, 1]) {
    const socket = ctx.createRadialGradient(s * 15, -68, 1, s * 15, -68, 16)
    socket.addColorStop(0, 'rgba(6, 5, 5, 0.95)')
    socket.addColorStop(0.5, 'rgba(12, 10, 10, 0.75)')
    socket.addColorStop(1, 'rgba(20, 18, 18, 0)')
    ctx.fillStyle = socket
    ctx.fillRect(s * 15 - 18, -88, 36, 40)
    ctx.fillStyle = '#b4b0a4'
    ctx.beginPath()
    ctx.ellipse(s * 15, -67, 2.6, 1.9, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  const nose = ctx.createLinearGradient(-8, 0, 8, 0)
  nose.addColorStop(0, 'rgba(14, 12, 12, 0.6)')
  nose.addColorStop(1, 'rgba(14, 12, 12, 0)')
  ctx.fillStyle = nose
  ctx.fillRect(-7, -66, 13, 25)
  // 縦に開いた口
  const mouth = ctx.createRadialGradient(0, -26, 2, 0, -26, 17)
  mouth.addColorStop(0, '#040303')
  mouth.addColorStop(0.6, 'rgba(8, 5, 5, 0.9)')
  mouth.addColorStop(1, 'rgba(20, 14, 14, 0)')
  ctx.fillStyle = mouth
  ctx.save()
  ctx.translate(0, -26)
  ctx.scale(0.72, 1.25)
  ctx.translate(0, 26)
  ctx.fillRect(-18, -44, 36, 36)
  ctx.restore()
  // 頭を包み、胸まで垂れた濡れ髪
  ctx.fillStyle = '#07080a'
  ctx.beginPath()
  ctx.moveTo(-20, -106)
  ctx.bezierCurveTo(-58, -132, -56, -20, -66, 92)
  ctx.quadraticCurveTo(-46, 104, -34, 78)
  ctx.quadraticCurveTo(-40, -30, -6, -108)
  ctx.bezierCurveTo(30, -100, 40, -40, 32, 74)
  ctx.quadraticCurveTo(44, 96, 58, 66)
  ctx.bezierCurveTo(50, -20, 58, -140, 0, -124)
  ctx.closePath()
  ctx.fill()
  for (let i = 0; i < 46; i++) {
    // 顔の真ん中には、2、3本だけがかかる
    const side = i % 2 ? -1 : 1
    const from = side * (i < 3 ? 12 : 27 + random() * 12)
    ctx.strokeStyle = random() < 0.22 ? 'rgba(74, 80, 88, 0.5)' : '#060708'
    ctx.lineWidth = 1 + random() * 3
    ctx.beginPath()
    ctx.moveTo(from * 0.4, -116 + Math.abs(from) * 0.2)
    ctx.bezierCurveTo(from * 1.1, -90, from * (0.95 + random() * 0.5) + side * 5, -20, from * 1.2 + side * (6 + random() * 14), 40 + random() * 66)
    ctx.stroke()
  }
}

export interface CurveMirror extends PropModel {
  /** 映っている人の近さ（0〜1） */
  setNearness(near: number): void
}

/** カーブミラー。鏡は +Z を向き、原点は足元。後ろの道は、town が住宅街の路地、mountain が夕方の山道。ANM-35 では、誰もいない山道に立つ人が映り、近づいてくる。 */
export function createCurveMirror(library: SurfaceLibrary, behind: 'town' | 'mountain'): CurveMirror {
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
  const mountain = behind === 'mountain'
  const reflection = createPicture(512, 512, 16, (ctx, w, h, random) => {
    if (mountain) paintMountainRoad(ctx, w, h, random)
    else road(ctx, w, h)
    wet(ctx, w, h, random)
  })
  const mirror = glow(0xffffff, mountain ? 0.62 : 0.75, reflection)
  mirror.roughness = mountain ? 1 : 0.5
  const [present, near] = [uniform(0), uniform(0)]
  if (mountain) {
    // 道の奥から、足元を道に付けたまま大きくなる
    const figure = createPicture(768, 768, 17, paintStranger)
    const size = mix(float(0.15), float(1.5), near)
    const at = uv().sub(vec2(0.5, mix(float(0.49), float(-0.4), near))).div(size).add(vec2(0.5, 0.036))
    const inside = step(0.002, at.x).mul(step(at.x, 0.998)).mul(step(0.002, at.y)).mul(step(at.y, 0.998))
    const seen = texture(figure, at.clamp(0.001, 0.999))
    const level = seen.a.mul(inside).mul(present)
    const back = texture(reflection, uv())
    // 遠いうちは、夕もやに霞む
    const shade = mix(seen.rgb, color(0x3a4450), near.oneMinus().mul(0.45))
    mirror.colorNode = mix(back.rgb, shade, level).mul(0.05)
    mirror.emissiveNode = mix(back.rgb, shade, level).mul(0.62)
  }
  addMesh(target, new CircleGeometry(0.46, 48), mirror, [0, 0, 0.05])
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
  return {
    object: markDynamic(object),
    target,
    setCorrupted(corrupted) {
      present.value = corrupted ? 1 : 0
    },
    setNearness(value) {
      near.value = value
    },
  }
}

/** 屋根の下に3体の地蔵が並ぶ祠。正面は +Z、原点は足元。 */
export function createJizoShrine(library: SurfaceLibrary): Group {
  const target = markDynamic(new Group())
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
  mergeStatic(target)
  return target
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
  const object = new Group()
  const target = new Group()
  const paint = library.material('paintedMetal', 0x3f78a8, 0.3)
  const steel = library.material('paintedMetal', 0xa8aeb2, 0.7)
  addRod(target, [-1.18, 2.2, 0], [1.18, 2.2, 0], 0.04, paint)
  for (const x of [-1.1, 1.1]) {
    // 上端は継ぎ手で束ね、途中を横棒でつなぐ。根元はコンクリートで固める
    addMesh(target, new CylinderGeometry(0.062, 0.062, 0.12, 16), paint, [x, 2.19, 0], [0, 0, Math.PI / 2])
    addRod(target, [x, 1, -0.38], [x, 1, 0.38], 0.022, paint)
    for (const z of [-0.7, 0.7]) {
      addRod(target, [x, 2.2, 0], [x, 0, z], 0.035, paint)
      addMesh(object, turned([[0.13, 0], [0.13, 0.025], [0.1, 0.045], [0.04, 0.05]], 16), library.material('concrete', 0x8b8a88), [x, 0, z])
    }
  }
  const seats = [-0.5, 0.5].map((x) => {
    const seat = new Group()
    seat.position.set(x, 2.18, 0)
    for (const s of [-0.2, 0.2]) {
      addMesh(target, roundedBox([0.05, 0.075, 0.05], 0.01), steel, [x + s, 2.15, 0])
      // 鎖: 向きを互い違いにした輪を、細い板で表す
      for (let i = 0; i < 32; i++) {
        const y = -0.05 - i * 0.051
        for (const side of [-1, 1]) {
          const [dx, dz] = i % 2 ? [side * 0.011, 0] : [0, side * 0.011]
          addMesh(seat, worldBox(0.009, 0.056, 0.009), steel, [s + dx, y, dz])
        }
      }
      addMesh(seat, worldBox(0.03, 0.05, 0.12), steel, [s, -1.695, 0])
      for (const z of [-0.07, 0.07]) addMesh(seat, new CylinderGeometry(0.012, 0.012, 0.01, 8), steel, [s, -1.694, z])
    }
    // 角の丸い座板。前後の縁に鉄の帯が付く
    addMesh(seat, roundedBox([0.48, 0.036, 0.19], 0.014, 0.9), library.material('wood', 0xd8b48c), [0, -1.722, 0])
    for (const z of [-0.096, 0.096]) addMesh(seat, worldBox(0.44, 0.022, 0.005), steel, [0, -1.722, z])
    mergeStatic(seat)
    target.add(markDynamic(seat))
    return seat
  })
  mergeStatic(target)
  mergeStatic(object)
  object.add(target)
  return {
    object: markDynamic(object),
    target,
    setAngle(angle) {
      seats[0].rotation.x = angle
    },
  }
}

/** 獣舎の柵の1区画。ANM-38 では外から押し破られ、奥の暗がりから獣が顔を出す。長さは X 方向で、原点は足元の中央。 */
export function createCagePanel(library: SurfaceLibrary, intact: Group, width: number): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const broken = new Group()
  const iron = library.material('paintedMetal', 0x4b5a50, 0.4)
  const bend = (points: readonly Vec3[], radius: number, sides: number): void => {
    addMesh(broken, new TubeGeometry(new CatmullRomCurve3(points.map((point) => new Vector3(...point))), 10, radius, sides), iron)
  }
  // 縦の格子は上の横棒からちぎれ、左右と手前へ押し広げられている
  for (const [x, height, push] of [[-0.29, 0.86, 0.1], [-0.17, 0.7, 0.24], [-0.05, 0.44, 0.2], [0.07, 0.36, 0.13], [0.18, 0.74, 0.27], [0.3, 0.88, 0.12]] as const) {
    const out = Math.sign(x) * (0.34 - Math.abs(x)) * 0.55
    bend([[x, 0.17, 0], [x, 0.17 + height * 0.3, 0.01], [x + out * 0.35, 0.17 + height * 0.62, push * 0.45], [x + out, 0.17 + height * 0.9, push]], 0.0115, 4)
  }
  addMesh(broken, worldBox(width, 0.045, 0.045), iron, [0, 0.18, 0])
  for (const s of [-1, 1]) bend([[(s * width) / 2, 1.05, 0], [s * width * 0.42, 1.045, 0.01], [s * width * 0.33, 0.98, 0.08], [s * width * 0.27, 0.86, 0.17]], 0.026, 4)
  bend([[-0.3, 0.02, 0.24], [-0.08, 0.03, 0.29], [0.16, 0.02, 0.26], [0.34, 0.015, 0.34]], 0.0115, 4)

  // 獣: 毛並みがかろうじて灯を拾うだけの、黒い体。穴から頭を出し、前足を横棒へ掛けている
  const hide = new MeshStandardNodeMaterial({ color: 0x050404, roughness: 0.92 })
  const claw = new MeshStandardNodeMaterial({ color: 0x5d5546, roughness: 0.4 })
  const random = createRandom(38)
  const slab = (y: number, z: number, rx: number, rz: number, x = 0): Ring => ({ center: [x, y, z], rx, rz })
  const furred = (rings: readonly Ring[], segments: number, hairs: number, length: number): void => {
    const skin = loft(rings, 0.4, 0, segments)
    addMesh(broken, skin, hide)
    addMesh(broken, growFur(skin, hairs, length, (at) => new Vector3(at.x * 0.7, -0.45, -1), random, 0.005), hide)
  }
  // 盛り上がった肩から、低く突き出した首へ
  furred([slab(0.6, -1.1, 0.14, 0.16), slab(0.64, -1.02, 0.34, 0.34), slab(0.7, -0.88, 0.42, 0.42), slab(0.79, -0.68, 0.33, 0.31), slab(0.83, -0.5, 0.21, 0.2), slab(0.86, -0.38, 0.15, 0.145)], 24, 1100, 0.11)
  furred([slab(0.86, -0.46, 0.12, 0.12), slab(0.88, -0.34, 0.148, 0.132), slab(0.855, -0.23, 0.122, 0.106), slab(0.81, -0.13, 0.076, 0.068), slab(0.792, -0.06, 0.06, 0.05), slab(0.79, -0.03, 0.036, 0.03), slab(0.79, -0.024, 0.004, 0.004)], 22, 420, 0.036)
  furred([slab(0.79, -0.32, 0.09, 0.05), slab(0.745, -0.2, 0.066, 0.034), slab(0.712, -0.09, 0.048, 0.022), slab(0.704, -0.055, 0.012, 0.01)], 14, 90, 0.03)
  const wet = new MeshStandardNodeMaterial({ color: 0x050404, roughness: 0.2 })
  addMesh(broken, new SphereGeometry(1, 12, 8).scale(0.028, 0.02, 0.02), wet, [0, 0.812, -0.028])
  const eye = glow(0xffc65a, 9)
  for (const s of [-1, 1]) {
    addMesh(broken, new SphereGeometry(1, 14, 10).scale(0.0165, 0.0135, 0.011), eye, [s * 0.082, 0.884, -0.182])
    addMesh(broken, new SphereGeometry(1, 8, 6).scale(0.004, 0.0125, 0.006), wet, [s * 0.082, 0.884, -0.174])
    addMesh(broken, new SphereGeometry(1, 12, 8).scale(0.036, 0.013, 0.028), hide, [s * 0.082, 0.913, -0.2], [0.3, 0, s * 0.45])
    // 耳は寝かせ、片方の先が欠けている
    addMesh(broken, new ConeGeometry(0.045, s > 0 ? 0.15 : 0.1, 7), hide, [s * 0.115, 0.99, -0.4], [-0.75, 0, s * -0.55])
    furred([slab(0.72, -0.8, 0.13, 0.15, s * 0.3), slab(0.5, -0.62, 0.095, 0.1, s * 0.38), slab(0.33, -0.34, 0.062, 0.062, s * 0.31), slab(0.265, -0.1, 0.048, 0.044, s * 0.22), slab(0.235, 0.01, 0.055, 0.03, s * 0.2), slab(0.21, 0.045, 0.045, 0.018, s * 0.2)], 14, 200, 0.05)
    for (let i = 0; i < 4; i++) {
      const x = s * 0.2 + (i - 1.5) * 0.028
      addMesh(broken, new ConeGeometry(0.0085, 0.07, 6), claw, [x, 0.175, 0.056], [Math.PI - 0.25, 0, (i - 1.5) * 0.1])
      if (i === 3) continue
      // 上下の牙。手前ほど長い
      addMesh(broken, new ConeGeometry(0.0065, 0.024 + i * 0.008, 5), claw, [s * (0.056 - i * 0.009), 0.757 - i * 0.006, -0.135 + i * 0.036], [Math.PI, 0, 0])
      addMesh(broken, new ConeGeometry(0.0055, 0.018 + i * 0.006, 5), claw, [s * (0.05 - i * 0.008), 0.748 - i * 0.008, -0.12 + i * 0.03])
    }
  }
  mergeStatic(broken)
  markDynamic(broken)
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

/** 路肩に置く可搬式の電光板。正面は +Z、原点は足元。ANM-40 では「通行止」が「道なし」になる。 */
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
  const setCorrupted = addSwappable(target, new PlaneGeometry(1.5, 1), [paint('通行止'), paint('道なし')], [0, 0, 0.065])
  mergeStatic(target)
  object.add(target)
  for (const x of [-0.5, 0.5]) addMesh(object, worldBox(0.07, 1, 0.07), frame, [x, 0.5, -0.05])
  addMesh(object, worldBox(1.3, 0.3, 0.6), library.material('paintedMetal', 0xd59a16, 0.1), [0, 0.25, -0.05])
  mergeStatic(object)
  return { object, target, setCorrupted }
}

/** 補修した路面のひび。長さは Z 方向、原点は路面の中央。ANM-41 では舗装を押し上げて裂け、底の火が見える。 */
export function createRoadCrack(library: SurfaceLibrary): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const random = createRandom(41)
  const steps = 56
  const drift = createRelief(41)
  // ひびの芯。大きくうねりながら、細かく折れ曲がる
  const spine = Array.from({ length: steps + 1 }, (_, i) => ({
    x: 0.12 * drift(i * 0.11, 3.5) + 0.06 * drift(i * 0.42, 9.5) + (random() - 0.5) * 0.03,
    z: 1.6 - (i / steps) * 3.15,
    rough: random(),
  }))
  const at = (v: number): (typeof spine)[number] => spine[Math.round(v * steps)]
  const flat = (parent: Group, geometry: BufferGeometry, material: Material, y = 0): void => {
    addMesh(parent, geometry, material, [0, y, 0]).castShadow = false
  }
  /** 折れ線に沿った細い帯。先へ行くほど細くなる */
  const ribbon = (nodes: readonly { x: number; z: number; rough: number }[], width: number, taper: boolean): BufferGeometry =>
    sheet(1, nodes.length - 1, [0.1, 3], 1, (u, v) => {
      const { x, z, rough } = nodes[Math.round(v * (nodes.length - 1))]
      const half = width * (0.45 + rough) * (taper ? 1 - v * 0.9 : 0.25 + 0.75 * Math.sin(Math.PI * v) ** 0.5)
      return [x + (u - 0.5) * 2 * half, 0, z]
    })
  const branches = [[8, 1, 0.42], [17, -1, 0.38], [26, 1, 0.46], [35, -1, 0.44], [45, 1, 0.34]].map(([from, side, length]) => {
    const { x, z } = spine[from]
    return Array.from({ length: 9 }, (_, i) => ({ x: x + side * length * (i / 8) * 0.8, z: z - (i / 8) * length * 0.75 + (i ? (random() - 0.5) * 0.07 : 0), rough: random() }))
  })

  // 普段: 溝へ流し込んだ補修材。つやを付けると、作業灯を映して白く光る
  const sealed = new Group()
  const tar = new MeshStandardNodeMaterial({ color: 0x08080a, roughness: 1 })
  flat(sealed, ribbon(spine, 0.022, false), tar, 0.012)
  for (const branch of branches) flat(sealed, ribbon(branch, 0.011, true), tar, 0.0115)
  mergeStatic(sealed)
  markDynamic(sealed)

  const open = new Group()
  const asphalt = library.material('asphalt', 0x6e6c6c)
  const fire = new MeshBasicNodeMaterial({ vertexColors: true })
  // 焦げた縁から、赤く灼けた壁、橙に煮える底へ
  const ramp = ([[0, 0.006, 0.004, 0.004], [0.3, 0.1, 0.008, 0.003], [0.6, 0.85, 0.09, 0.012], [0.85, 1.9, 0.5, 0.06], [1, 2.6, 1.15, 0.24]] as const)
  const heatColor = (heat: number): Color => {
    const k = Math.max(1, ramp.findIndex(([stop]) => stop >= clamp01(heat)))
    const [[a, ...from], [b, ...to]] = [ramp[k - 1], ramp[k]]
    const t = (clamp01(heat) - a) / (b - a)
    return new Color().setRGB(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t)
  }
  const half = (v: number): number => (0.03 + 0.19 * Math.sin(Math.PI * v) ** 0.7) * (1 + 0.45 * drift(v * 16, 60) + 0.25 * (at(v).rough - 0.5)) * Math.min(1, Math.min(v, 1 - v) * 14 + 0.05)
  const lift = (v: number, side: number): number => 0.075 * Math.sin(Math.PI * v) ** 0.8 * (0.45 + 0.75 * clamp01(0.5 + drift(v * 9, side * 7 + 20)) + 0.25 * at(v).rough)
  const boil = createRelief(77)
  const floor = sheet(10, steps, [0.4, 3], 1, (u, v) => [at(v).x + (u * 2 - 1) * half(v), 0.014, at(v).z])
  flat(open, tinted(floor, (x, _, z) => {
    const v = (1.6 - z) / 3.15
    const { x: middle } = at(clamp01(v))
    const edge = Math.abs(x - middle) / Math.max(half(clamp01(v)), 0.01)
    // 表面に浮いた黒い殻の隙間から、明るい所がのぞく
    return heatColor(0.84 - edge * 0.36 + 0.75 * boil(x * 15, z * 11) - 0.2 * Math.abs(boil(x * 34, z * 26)))
  }), fire)
  for (const side of [-1, 1]) {
    // 内側の壁。底に近いほど灼けている
    const wall = sheet(3, steps, [0.1, 3], 1, (u, v) => {
      const up = side < 0 ? 1 - u : u
      return [at(v).x + side * (half(v) - 0.012 * up), 0.014 + up * lift(v, side), at(v).z]
    })
    flat(open, tinted(wall, (x, y, z) => heatColor(0.78 - y * 7 + 0.22 * boil(x * 20, z * 15))), fire)
    // 押し上げられた舗装。割れ口が高く、外へ向かって路面へ下りる
    flat(open, sheet(5, steps, [0.34, 3.1], 1.2, (u, v) => {
      const out = side < 0 ? 1 - u : u
      const reach = (0.1 + 0.17 * Math.sin(Math.PI * v)) * (1 + 0.5 * drift(v * 11, side * 9 + 40) + 0.12 * (at(v).rough - 0.5))
      const ripple = out > 0 && out < 1 ? 0.012 * drift(v * 40, out * 9 + side * 5) : 0
      return [at(v).x + side * (half(v) - 0.012 + out * reach), 0.012 + lift(v, side) * (1 - out) ** 1.4 + ripple * Math.sin(Math.PI * v), at(v).z]
    }), asphalt)
  }
  for (const branch of branches) flat(open, ribbon(branch, 0.02, true), tar, 0.0115)
  // 剥がれて散った舗装のかけら
  for (let i = 0; i < 22; i++) {
    const v = 0.1 + random() * 0.8
    const side = random() < 0.5 ? -1 : 1
    const size = 0.018 + random() ** 2 * 0.055
    const chunk = new DodecahedronGeometry(size, 0).scale(1, 0.6, 0.85)
    flat(open, chunk, asphalt)
    const piece = open.children[open.children.length - 1]
    piece.position.set(at(v).x + side * (half(v) + 0.05 + random() * 0.15), 0.012 + size * 0.5, at(v).z)
    piece.rotation.set(random(), random() * 6, random())
  }
  mergeStatic(open)
  markDynamic(open)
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
  const object = new Group()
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
        // 泥の付いた長靴の跡。立っていた所から、看板の下へ歩いて出ていく
        const print = (x: number, y: number, turn: number, fade: number): void => {
          ctx.save()
          ctx.translate(x, y)
          ctx.rotate(turn)
          ctx.fillStyle = `rgba(42, 24, 16, ${fade})`
          for (const [dy, rx, ry] of [[-34, 23, 22], [-12, 22, 26], [30, 18, 21]] as const) {
            ctx.beginPath()
            ctx.ellipse(0, -dy, rx, ry, 0, 0, Math.PI * 2)
            ctx.fill()
          }
          // 靴底の溝
          ctx.fillStyle = 'rgba(242, 241, 234, 0.75)'
          for (const dy of [-34, -20, -6, 8, 22, 36, 48]) ctx.fillRect(-17, dy, 34, 4)
          ctx.restore()
        }
        for (let i = 0; i < 5; i++) print(w / 2 + (i % 2 ? 46 : -46), 282 + i * 96, i % 2 ? -0.13 : 0.13, 0.62 + i * 0.09)
        return
      }
      // ヘルメットを下げて詫びる作業員
      const shape = (style: string, path: () => void): void => {
        ctx.fillStyle = style
        ctx.beginPath()
        path()
        ctx.fill()
      }
      const x = w / 2
      for (const s of [-1, 1]) {
        shape('#1b3f70', () => ctx.roundRect(x + (s > 0 ? 6 : -62), 480, 56, 118, 8))
        shape('#22262b', () => ctx.roundRect(x + (s > 0 ? 2 : -70), 582, 68, 34, [12, 12, 4, 4]))
      }
      shape('#1f5fa8', () => {
        ctx.moveTo(x - 62, 344)
        ctx.quadraticCurveTo(x - 104, 352, x - 104, 400)
        ctx.lineTo(x - 82, 500)
        ctx.lineTo(x + 82, 500)
        ctx.lineTo(x + 104, 400)
        ctx.quadraticCurveTo(x + 104, 352, x + 62, 344)
      })
      // 反射の帯が付いたベストと、前で重ねた手
      shape('#e2782a', () => ctx.roundRect(x - 66, 346, 132, 146, 10))
      shape('#f0ead2', () => {
        ctx.rect(x - 66, 436, 132, 18)
        ctx.rect(x - 46, 346, 18, 146)
        ctx.rect(x + 28, 346, 18, 146)
      })
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.strokeStyle = '#1a5190'
      ctx.lineWidth = 36
      for (const s of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo(x + s * 84, 382)
        ctx.lineTo(x + s * 80, 456)
        ctx.lineTo(x + s * 22, 498)
        ctx.stroke()
      }
      shape('#f4f1e8', () => ctx.ellipse(x, 502, 30, 20, 0, 0, Math.PI * 2))
      shape('#e8b890', () => ctx.ellipse(x, 312, 54, 50, 0, 0, Math.PI * 2))
      ctx.strokeStyle = '#4a2f22'
      ctx.lineWidth = 6
      for (const s of [-1, 1]) {
        ctx.beginPath()
        ctx.arc(x + s * 21, 312, 10, Math.PI * 0.1, Math.PI * 0.9)
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.moveTo(x - 9, 342)
      ctx.lineTo(x + 9, 342)
      ctx.stroke()
      shape('#f0b41e', () => {
        ctx.moveTo(x - 72, 292)
        ctx.bezierCurveTo(x - 74, 190, x + 74, 190, x + 72, 292)
      })
      shape('#d99a12', () => ctx.roundRect(x - 82, 282, 164, 20, 10))
      shape('#1d8a4c', () => {
        ctx.rect(x - 8, 226, 16, 44)
        ctx.rect(x - 22, 240, 44, 16)
      })
    })
    return new MeshStandardNodeMaterial({ map: picture, color: 0x9a9a9a, roughness: 0.6 })
  }
  const steel = library.material('paintedMetal', 0x8d979b, 0.6)
  addMesh(target, worldBox(1.04, 1.54, 0.04), steel)
  const setCorrupted = addSwappable(target, new PlaneGeometry(1, 1.5), [paint(false), paint(true)], [0, 0, 0.026])
  mergeStatic(target)
  // 縁の枠と蝶ねじ、後ろへ開く脚
  for (const s of [-1, 1]) {
    addRod(target, [s * 0.52, -0.77, 0.012], [s * 0.52, 0.77, 0.012], 0.016, steel, 8)
    addRod(target, [-0.52, s * 0.77, 0.012], [0.52, s * 0.77, 0.012], 0.016, steel, 8)
    addMesh(object, new CylinderGeometry(0.03, 0.03, 0.02, 10), steel, [s * 0.42, 0.45, 0.02], [Math.PI / 2, 0, 0])
    addRod(object, [s * 0.42, 0.5, 0], [s * 0.42, 0.02, 0.24], 0.017, steel, 8)
    addRod(object, [s * 0.42, 1.2, -0.03], [s * 0.42, 0.02, -0.34], 0.017, steel, 8)
    addRod(object, [s * 0.42, 0.14, 0.18], [s * 0.42, 0.14, -0.31], 0.01, steel, 6)
  }
  addMesh(object, roundedBox([0.7, 0.09, 0.2], 0.03), library.material('canvas', 0xb8b09a), [0, 0.05, -0.28])
  mergeStatic(object)
  object.add(target)
  return { object: markDynamic(object), target, setCorrupted }
}

/** 近づいてくる異変。seconds は現れてからの秒数で、null なら姿を消す。 */
export interface ApproachingModel {
  object: Group
  target: Group
  update(seconds: number | null): void
}

/** 後ろから見た自室の絵: 左にベッドと電気スタンド、正面にニュースの映るテレビ、右に窓、手前に観ている人の頭（ANM-43） */
export function createRoomPicture(): Texture {
  return createPicture(896, 512, 22, (ctx, w, h) => {
    const halo = (x: number, y: number, r: number, stops: readonly (readonly [number, string])[]): void => {
      const gradient = ctx.createRadialGradient(x, y, 4, x, y, r)
      for (const [stop, tone] of stops) gradient.addColorStop(stop, tone)
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, w, h)
    }
    const box = (tone: string, x: number, y: number, bw: number, bh: number): void => {
      ctx.fillStyle = tone
      ctx.fillRect(x, y, bw, bh)
    }
    box('#12141c', 0, 0, w, h)
    box('#0a0b10', 0, 330, w, h)
    // 窓とカーテン
    box('#1a2740', 716, 40, 122, 200)
    box('#0a0d14', 774, 40, 6, 200)
    for (const [x, at] of [[726, 150], [748, 120], [800, 165]] as const) box('#26334a', x, at, 18, 240 - at)
    box('#c79a54', 804, 178, 6, 8)
    for (let i = 0; i < 5; i++) {
      box(i % 2 ? '#1d2a4a' : '#141d36', 684 + i * 9, 26, 9, 250)
      box(i % 2 ? '#1d2a4a' : '#141d36', 834 + i * 9, 26, 9, 250)
    }
    halo(132, 176, 270, [[0, 'rgba(255, 196, 120, 0.85)'], [0.25, 'rgba(180, 104, 46, 0.55)'], [1, 'rgba(60, 30, 10, 0)']])
    halo(w / 2, 180, 400, [[0, 'rgba(120, 160, 228, 0.7)'], [0.5, 'rgba(60, 92, 160, 0.3)'], [1, 'rgba(30, 50, 90, 0)']])
    // 電気スタンド・ベッド
    ctx.fillStyle = '#ffdca4'
    ctx.beginPath()
    ctx.moveTo(108, 132)
    ctx.lineTo(156, 132)
    ctx.lineTo(176, 200)
    ctx.lineTo(88, 200)
    ctx.fill()
    box('#2a1c10', 129, 200, 6, 150)
    ctx.fillStyle = '#39476a'
    ctx.beginPath()
    ctx.moveTo(0, 312)
    ctx.quadraticCurveTo(110, 286, 214, 322)
    ctx.lineTo(250, 420)
    ctx.lineTo(0, 440)
    ctx.fill()
    // スピーカーと、ニュースを映すテレビ
    for (const x of [212, 640]) {
      box('#07080b', x, 196, 44, 98)
      ctx.strokeStyle = '#333a48'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(x + 22, 256, 15, 0, Math.PI * 2)
      ctx.stroke()
    }
    box('#050608', 262, 62, 372, 226)
    box('#33507e', 272, 72, 352, 206)
    box('#1a2746', 272, 72, 352, 112)
    for (const [i, tall] of [40, 66, 52, 84, 46, 70].entries()) box('#0e1830', 282 + i * 32, 184 - tall, 24, tall)
    box('#6f86b4', 492, 92, 118, 92)
    ctx.fillStyle = '#1a1e2c'
    ctx.beginPath()
    ctx.arc(551, 126, 15, 0, Math.PI * 2)
    ctx.ellipse(551, 184, 36, 42, 0, Math.PI, Math.PI * 2)
    ctx.fill()
    box('#1c4aa6', 272, 190, 352, 32)
    box('#c9d2dc', 286, 199, 190, 13)
    box('#c4cbd4', 272, 222, 352, 40)
    box('#59616c', 288, 236, 260, 9)
    box('#a8202a', 272, 262, 54, 16)
    box('#0b0c10', 190, 290, 520, 18)
    // 観ている人。髪と肩の輪郭にだけ、テレビの光が回り込む
    const person = (grow: number): void => {
      ctx.beginPath()
      ctx.ellipse(430, 306, 58 + grow, 70 + grow, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(250 - grow, h)
      ctx.bezierCurveTo(258 - grow, 420 - grow, 330, 398 - grow, 396, 384 - grow)
      ctx.lineTo(464, 384 - grow)
      ctx.bezierCurveTo(530, 398 - grow, 602 + grow, 420 - grow, 610 + grow, h)
      ctx.fill()
    }
    ctx.fillStyle = '#5f7fb8'
    person(3.5)
    ctx.fillStyle = '#030304'
    person(0)
  })
}

/** ビルの壁に付いた街頭ビジョン。正面は +Z、原点は画面の中央。ANM-43 では、テレビを観ている誰かの部屋が映る。 */
export function createStreetVision(library: SurfaceLibrary): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const [width, height] = [14, 8]
  // 画面の下端は、手前のビルに隠れる。文字や人は、上から8割の高さまでに収める
  const advert = createPicture(896, 512, 21, (ctx, w, h, random) => {
    const dusk = ctx.createLinearGradient(0, 0, 0, h * 0.7)
    dusk.addColorStop(0, '#0a2c66')
    dusk.addColorStop(0.7, '#2f63a4')
    dusk.addColorStop(1, '#7f8fb4')
    ctx.fillStyle = dusk
    ctx.fillRect(0, 0, w, h)
    // 雪の山並み。奥ほど淡い
    for (const [base, rise, tone, snow] of [[0.6, 0.3, '#48689a', '#93a9c8'], [0.7, 0.22, '#23406e', '#b9c8dc']] as const) {
      const peaks = Array.from({ length: 15 }, (_, i) => [(i / 14) * w, h * (base - (i % 2 ? rise : rise * 0.35) * (0.55 + random() * 0.6))] as const)
      ctx.fillStyle = tone
      ctx.beginPath()
      ctx.moveTo(0, h)
      for (const [x, y] of peaks) ctx.lineTo(x, y)
      ctx.lineTo(w, h)
      ctx.fill()
      ctx.fillStyle = snow
      for (const [i, [x, y]] of peaks.entries()) {
        if (i % 2 === 0) continue
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + 30, y + 42)
        ctx.lineTo(x + 9, y + 32)
        ctx.lineTo(x - 5, y + 50)
        ctx.lineTo(x - 28, y + 40)
        ctx.fill()
      }
    }
    // 湯けむりの立つ露天の湯
    ctx.fillStyle = '#3f8f9c'
    ctx.fillRect(0, h * 0.84, w, h * 0.16)
    for (let i = 0; i < 26; i++) {
      const [x, y, r] = [random() * w, h * (0.7 + random() * 0.2), 40 + random() * 60]
      const steam = ctx.createRadialGradient(x, y, 2, x, y, r)
      steam.addColorStop(0, 'rgba(214, 226, 236, 0.2)')
      steam.addColorStop(1, 'rgba(214, 226, 236, 0)')
      ctx.fillStyle = steam
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#e8edf2'
    ctx.font = `900 178px ${JP_FONT}`
    ctx.fillText('冬の旅', w / 2, h * 0.27)
    ctx.fillStyle = '#d9a531'
    ctx.fillRect(w * 0.12, h * 0.535, w * 0.76, h * 0.215)
    ctx.fillStyle = '#17284a'
    ctx.font = `900 92px ${JP_FONT}`
    ctx.fillText('温泉へ行こう', w / 2, h * 0.65)
  })
  const rim = library.material('paintedMetal', 0x1d2023, 0.4)
  addMesh(target, worldBox(width + 0.8, height + 0.8, 0.6), rim, [0, 0, -0.35])
  const setCorrupted = addSwappable(target, new PlaneGeometry(width, height), [glow(0xffffff, 1.1, advert), glow(0xffffff, 1.3, createRoomPicture())])
  // 表示器の継ぎ目が見える縁と、放熱の溝
  for (const s of [-1, 1]) {
    addMesh(target, worldBox(width + 0.8, 0.24, 0.16), rim, [0, s * (height / 2 + 0.2), 0.02])
    addMesh(target, worldBox(0.24, height + 0.8, 0.16), rim, [s * (width / 2 + 0.2), 0, 0.02])
  }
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
      ctx.fillStyle = '#14161a'
      ctx.fillRect(0, 0, w, h)
      const [cw, ch] = [w / columns, h / floors]
      for (let floor = 0; floor < floors; floor++) {
        // 階ごとの目地
        ctx.fillStyle = '#0b0c0f'
        ctx.fillRect(0, floor * ch, w, 4)
        for (let column = 0; column < columns; column++) {
          // 灯る部屋・明かりの色・部屋の様子は、正常な絵と異変の絵で同じにする
          const [lamp, tone, blind, stature] = [random(), random(), random(), random()]
          const [x, y] = [(column + 0.14) * cw, (floor + 0.2) * ch]
          const [ww, wh] = [cw * 0.72, ch * 0.62]
          ctx.fillStyle = '#0b0c0f'
          ctx.fillRect(column * cw, floor * ch, 3, ch)
          ctx.fillStyle = '#1e2126'
          ctx.fillRect(x - 5, y + wh, ww + 10, 6)
          ctx.save()
          ctx.beginPath()
          ctx.rect(x, y, ww, wh)
          ctx.clip()
          if (lamp < 0.42 || crowded) {
            // 天井の灯から下へ暗くなる部屋。奥に棚、手前に机とモニター
            const [near, far] = tone < 0.6 ? ['#a67f42', '#4a3719'] : ['#8fa0ac', '#3a444c']
            const light = ctx.createLinearGradient(0, y, 0, y + wh)
            light.addColorStop(0, near)
            light.addColorStop(1, far)
            ctx.fillStyle = light
            ctx.fillRect(x, y, ww, wh)
            ctx.fillStyle = tone < 0.6 ? '#dcb876' : '#c6d4dd'
            for (const at of [0.1, 0.42, 0.78]) ctx.fillRect(x + ww * at, y + 7, ww * 0.17, 5)
            ctx.fillStyle = 'rgba(16, 15, 16, 0.55)'
            ctx.fillRect(x + ww * (0.06 + tone * 0.5), y + wh * 0.32, ww * 0.2, wh * 0.4)
            ctx.fillStyle = '#14130f'
            ctx.fillRect(x, y + wh * 0.8, ww, wh * 0.2)
            for (const at of [0.12, 0.52, 0.84]) ctx.fillRect(x + ww * at, y + wh * 0.63, ww * 0.1, wh * 0.13)
            if (crowded) {
              // 窓際に立ち、腕を下ろしてこちらを向く人
              const [cx, top] = [x + ww * 0.36, y + wh * (0.1 + stature * 0.1)]
              const size = (y + wh - top) / 90
              ctx.fillStyle = '#050506'
              ctx.beginPath()
              ctx.ellipse(cx, top + 14 * size, 10.5 * size, 14 * size, 0, 0, Math.PI * 2)
              ctx.fill()
              ctx.beginPath()
              ctx.moveTo(cx - 5 * size, top + 24 * size)
              ctx.bezierCurveTo(cx - 8 * size, top + 34 * size, cx - 27 * size, top + 30 * size, cx - 28 * size, top + 46 * size)
              ctx.lineTo(cx - 31 * size, top + 100 * size)
              ctx.lineTo(cx + 31 * size, top + 100 * size)
              ctx.lineTo(cx + 28 * size, top + 46 * size)
              ctx.bezierCurveTo(cx + 27 * size, top + 30 * size, cx + 8 * size, top + 34 * size, cx + 5 * size, top + 24 * size)
              ctx.fill()
            } else {
              // 半分下ろしたブラインド
              ctx.fillStyle = 'rgba(24, 23, 24, 0.55)'
              for (let line = y; line < y + wh * blind * 0.6; line += 6) ctx.fillRect(x, line, ww, 4)
            }
          } else {
            // 消えた部屋のガラスは、上ほど夜空を映す
            const glass = ctx.createLinearGradient(0, y, 0, y + wh)
            glass.addColorStop(0, '#141a24')
            glass.addColorStop(1, '#06080b')
            ctx.fillStyle = glass
            ctx.fillRect(x, y, ww, wh)
          }
          ctx.restore()
          // 窓の桟
          ctx.fillStyle = '#0d0e11'
          ctx.fillRect(x + ww * 0.72, y, 5, wh)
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
  const object = new Group()
  const target = new Group()
  target.position.y = 1.3
  const paint = (top: string, bottom: string): MeshStandardNodeMaterial => {
    const picture = createPicture(512, 608, 24, (ctx, w, h) => {
      ctx.fillStyle = '#04070c'
      ctx.fillRect(0, 0, w, h)
      // 番線の帯は、滲みに埋もれて白く飛ばないよう暗めにする
      ctx.fillStyle = '#0b2c50'
      ctx.fillRect(0, 0, w, 84)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#7f98ae'
      ctx.font = `900 66px ${JP_FONT}`
      ctx.fillText('3番線', w / 2, 46)
      ctx.fillStyle = '#eda02a'
      ctx.font = `900 190px ${JP_FONT}`
      ctx.fillText(top, w / 2, 220, w - 28)
      ctx.fillText(bottom, w / 2, 456, w - 28)
    })
    const screen = glow(0xffffff, 1.25, picture)
    screen.color.set(0x202020)
    return screen
  }
  const frame = library.material('paintedMetal', 0x23282a, 0.5)
  // 縁の厚い筐体と、画面の上の庇・放熱の溝
  addMesh(target, roundedBox([1.16, 1.4, 0.14], 0.03), frame, [0, 0, -0.01])
  for (const s of [-1, 1]) {
    addMesh(target, worldBox(0.04, 1.38, 0.04), frame, [s * 0.56, 0, 0.08])
    addMesh(target, worldBox(1.16, 0.045, s > 0 ? 0.1 : 0.04), frame, [0, s * 0.6775, s > 0 ? 0.11 : 0.08])
  }
  const setCorrupted = addSwappable(target, new PlaneGeometry(1.08, 1.3), [paint('本日', '終了'), paint('次は', 'あなた')], [0, 0, 0.085])
  mergeStatic(target)
  const steel = library.material('paintedMetal', 0x8d979b, 0.6)
  addMesh(object, roundedBox([0.4, 0.6, 0.1], 0.02), frame, [0, 0.33, 0])
  addMesh(object, worldBox(0.3, 0.4, 0.012), frame, [0, 0.33, 0.051])
  addMesh(object, roundedBox([1, 0.05, 0.5], 0.015), frame, [0, 0.025, 0])
  for (const x of [-0.42, 0.42]) for (const z of [-0.17, 0.17]) addMesh(object, new CylinderGeometry(0.022, 0.022, 0.02, 8), steel, [x, 0.055, z])
  mergeStatic(object)
  object.add(target)
  return { object: markDynamic(object), target, setCorrupted }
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
  const object = new Group()
  const target = new Group()
  const [width, height] = [1.7, 1.5]
  const paint = (level: string): MeshStandardNodeMaterial => {
    const picture = createPicture(544, 480, 27, (ctx, w, h) => {
      ctx.fillStyle = '#05070a'
      ctx.fillRect(0, 0, w, h)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      // 白い字は滲んで潰れるため、緑の字より暗く、細くする
      ctx.fillStyle = '#8b979e'
      ctx.font = `800 176px ${JP_FONT}`
      ctx.fillText('水位', w / 2, h * 0.27)
      ctx.fillStyle = '#233038'
      ctx.fillRect(28, h * 0.505, w - 56, 6)
      ctx.fillStyle = '#4fc479'
      ctx.font = `900 204px ${JP_FONT}`
      ctx.fillText(level, w / 2, h * 0.75)
    })
    const screen = glow(0xffffff, 1.05, picture)
    screen.color.set(0x101010)
    screen.roughness = 1
    return screen
  }
  const casing = library.material('paintedMetal', 0x2b3230, 0.5)
  addMesh(target, roundedBox([width + 0.14, height + 0.14, 0.14], 0.03), casing, [0, 0, -0.08])
  for (const s of [-1, 1]) addMesh(target, worldBox(0.05, height + 0.1, 0.05), casing, [s * (width / 2 + 0.045), 0, 0.01])
  // 雨除けの庇と、欄干へ留める金具
  addMesh(object, worldBox(width + 0.2, 0.03, 0.26), casing, [0, height / 2 + 0.075, 0.03], [0.12, 0, 0])
  for (const x of [-0.55, 0.55]) addMesh(object, worldBox(0.07, height + 0.3, 0.05), library.material('paintedMetal', 0x8d979b, 0.6), [x, -0.1, -0.18])
  const setCorrupted = addSwappable(target, new PlaneGeometry(width, height), [paint('平常'), paint('天井')])
  mergeStatic(target)
  mergeStatic(object)
  object.add(target)
  return { object: markDynamic(object), target, setCorrupted }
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
  const object = new Group()
  const target = new Group()
  // 球の絵は、左から 1/4 の位置が正面になる
  const paint = (corrupted: boolean): MeshStandardNodeMaterial => {
    const picture = createPicture(2048, 1024, 29, (ctx, w, h) => {
      // 縫い合わせた布の色むらと、下へ向かう陰り
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = ['#f2b21c', '#eaa816', '#f0ae1e', '#e6a315'][i % 4]
        ctx.fillRect((i * w) / 16, 0, w / 16 + 1, h)
        const fold = ctx.createLinearGradient((i * w) / 16, 0, ((i + 1) * w) / 16, 0)
        fold.addColorStop(0, 'rgba(70, 34, 0, 0.32)')
        fold.addColorStop(0.09, 'rgba(70, 34, 0, 0.06)')
        fold.addColorStop(0.5, 'rgba(255, 236, 170, 0.1)')
        fold.addColorStop(0.91, 'rgba(70, 34, 0, 0.06)')
        fold.addColorStop(1, 'rgba(70, 34, 0, 0.32)')
        ctx.fillStyle = fold
        ctx.fillRect((i * w) / 16, 0, w / 16 + 1, h)
      }
      const shade = ctx.createLinearGradient(0, 0, 0, h)
      shade.addColorStop(0, 'rgba(60, 24, 0, 0.3)')
      shade.addColorStop(0.3, 'rgba(60, 24, 0, 0)')
      shade.addColorStop(0.62, 'rgba(60, 24, 0, 0.06)')
      shade.addColorStop(1, 'rgba(46, 16, 0, 0.7)')
      ctx.fillStyle = shade
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = 'rgba(90, 44, 4, 0.55)'
      ctx.fillRect(0, h * 0.8, w, 7)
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
    // 縁へ向かって暗くし、平らな円に見えないようにする
    const skin = glow(0xffffff, 0.5, picture)
    skin.emissiveNode = materialEmissive.mul(mix(0.22, 1.05, smoothstep(0.05, 0.95, normalView.z)))
    return skin
  }
  const setCorrupted = addSwappable(target, new SphereGeometry(radius, 48, 32), [paint(false), paint(true)])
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
  // 腹に回した帯から縄を集め、垂れ幕を吊る
  addMesh(object, new CylinderGeometry(0.5, 0.34, 0.5, 16), library.material('canvas', 0xc08a18), [0, -radius - 0.12, 0])
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2
    addRod(object, [Math.cos(a) * radius * 0.79, -radius * 0.62, Math.sin(a) * radius * 0.79], [0, -radius - 1.5, 0], 0.035, rope, 5)
  }
  addRod(object, [0, -radius, 0], [0, -radius - 2, 0], 0.07, rope)
  addRod(object, [-1.4, -radius - 2, 0], [1.4, -radius - 2, 0], 0.08, rope, 8)
  for (const s of [-1, 1]) addRod(object, [0, -radius - 1.4, 0], [s * 1.35, -radius - 2, 0], 0.035, rope, 5)
  addRod(object, [0, -radius - 17, 0], [0, -radius - 36, 0], 0.07, rope)
  mergeStatic(object)
  object.add(target)
  return { object: markDynamic(object), target, setCorrupted }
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

/** ホームのベンチ。正面は +Z、原点は足元。 */
export function createPlatformBench(library: SurfaceLibrary): Group {
  const bench = new Group()
  const steel = library.material('paintedMetal', 0x8d979b, 0.6)
  const seat = library.material('paintedMetal', 0x2f6fb0)
  // 座面から背もたれへ1枚でつながる、樹脂の椅子。断面を横へ押し出す
  const curve = new CatmullRomCurve3(([[0.225, 0.395], [0.2, 0.432], [0.1, 0.428], [-0.06, 0.41], [-0.16, 0.425], [-0.205, 0.5], [-0.235, 0.68], [-0.265, 0.86], [-0.275, 0.885]] as const).map(([z, y]) => new Vector3(z, y, 0)))
  const line = curve.getPoints(16)
  const back = line.map((point, i) => {
    const along = line[Math.min(i + 1, line.length - 1)].clone().sub(line[Math.max(i - 1, 0)]).normalize()
    return new Vector2(point.x + along.y * 0.014, point.y - along.x * -0.014)
  })
  const profile = new Shape([...line.map(({ x, y }) => new Vector2(x, y)), ...back.reverse()])
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.5
    const shell = new ExtrudeGeometry(profile, { depth: 0.41, steps: 1, bevelSize: 0.008, bevelThickness: 0.012, bevelSegments: 1 })
    addMesh(bench, shell, seat, [x + 0.205, 0, 0], [0, -Math.PI / 2, 0])
    addMesh(bench, worldBox(0.3, 0.02, 0.26), steel, [x, 0.395, -0.01])
  }
  // 椅子を支える梁と、2本の脚・ひじ掛け
  addMesh(bench, roundedBox([2, 0.07, 0.09], 0.012), steel, [0, 0.355, -0.02])
  for (const x of [-0.75, 0.75]) {
    addMesh(bench, new CylinderGeometry(0.032, 0.038, 0.32, 14), steel, [x, 0.17, -0.02])
    addMesh(bench, roundedBox([0.07, 0.03, 0.46], 0.01), steel, [x, 0.018, -0.02])
  }
  for (const x of [-1, 0, 1]) {
    addRod(bench, [x, 0.36, -0.1], [x, 0.62, -0.12], 0.012, steel, 8)
    addRod(bench, [x, 0.38, 0.12], [x, 0.62, 0.12], 0.012, steel, 8)
    addMesh(bench, roundedBox([0.04, 0.022, 0.3], 0.01), steel, [x, 0.63, 0])
  }
  return bench
}

/** 川に浮かぶカモ。正面は +Z、原点は水面。fine は、大きく映る差し込み映像だけに使う細かい形。 */
export function createDuck(fine: boolean): Group {
  const duck = new Group()
  // 羽の模様は頂点の色で塗り、1つの材質にまとめる
  const plumage = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.62 })
  const [grey, pale, chestnut, green, black, white, bill, blue] = [0x8d8983, 0xb9b4aa, 0x3f281b, 0x0f4a30, 0x0c0c0d, 0xe4e1d8, 0xc9982a, 0x24408c].map((tone) => new Color(tone))
  const relief = createRelief(17)
  const detail = fine ? 2 : 1
  const part = (geometry: BufferGeometry, tone: Parameters<typeof tinted>[1], position?: Vec3, rotation?: Vec3): void => {
    addMesh(duck, tinted(geometry, tone), plumage, position, rotation)
  }
  const slab = (y: number, z: number, rx: number, rz: number): Ring => ({ center: [0, y, z], rx, rz })
  // 胴: 灰色の脇腹に細かい波模様、胸は栗色、尻は黒く、尾は白い
  part(loft([slab(0.115, -0.312, 0.001, 0.001), slab(0.114, -0.305, 0.02, 0.008), slab(0.095, -0.25, 0.062, 0.036), slab(0.065, -0.14, 0.115, 0.085), slab(0.05, 0, 0.138, 0.105), slab(0.06, 0.12, 0.118, 0.1), slab(0.085, 0.2, 0.08, 0.078), slab(0.1, 0.232, 0.044, 0.045), slab(0.106, 0.244, 0.001, 0.001)], 0.3, 0, 16 * detail), (x, y, z) => {
    const wave = 0.5 + 0.5 * Math.sin(z * 260 + 5 * relief(x * 20, y * 20))
    const side = grey.clone().lerp(pale, wave * 0.6)
    side.lerp(chestnut, smooth(0.05, 0.085, z + 0.015 * relief(x * 30, y * 30)))
    return side.lerp(black, smooth(-0.14, -0.175, z)).lerp(white, smooth(-0.235, -0.26, z))
  })
  // 畳んだ翼。羽の1枚ずつに暗い縁があり、後ろ寄りに青い帯が入る
  for (const s of [-1, 1]) {
    part(new SphereGeometry(1, 14 * detail, 8 * detail).scale(0.034, 0.066, 0.175), (_, y, z) => {
      const row = Math.floor((y + 0.066) / 0.026)
      const edge = Math.abs((((z + row * 0.019) / 0.042) % 1 + 1) % 1 - 0.5) * 2
      const feather = new Color(0x6f675c).lerp(new Color(0x37322d), smooth(0.55, 1, edge) * 0.8)
      if (y < -0.012 && z > -0.1 && z < -0.03) return z < -0.09 || z > -0.04 ? white.clone() : blue.clone()
      return feather.lerp(black, smooth(-0.1, -0.16, z))
    }, [s * 0.098, 0.098, -0.05], [0.06, s * 0.2, s * 0.45])
    part(new SphereGeometry(1, 8, 6).scale(0.0075, 0.0085, 0.0085), black, [s * 0.045, 0.312, 0.222])
  }
  // 尾の上で巻いた黒い羽
  if (fine) part(new TorusGeometry(0.02, 0.006, 6, 12, Math.PI * 1.3), black, [0, 0.142, -0.262], [0, Math.PI / 2, 0])
  part(loft([slab(0.09, 0.12, 0.085, 0.085), slab(0.14, 0.16, 0.058, 0.06), slab(0.165, 0.176, 0.049, 0.05), slab(0.17, 0.178, 0.048, 0.049), slab(0.184, 0.182, 0.045, 0.047), slab(0.189, 0.183, 0.0445, 0.046), slab(0.235, 0.19, 0.042, 0.044), slab(0.29, 0.198, 0.042, 0.046)], 0.3, 0, 12 * detail), (_, y) => (y > 0.187 ? green : y > 0.168 ? white : chestnut).clone())
  part(new SphereGeometry(1, 14 * detail, 9 * detail).scale(0.05, 0.05, 0.062), green, [0, 0.302, 0.205])
  // 根元が高く、先が平たいくちばし
  part(loft([slab(0.298, 0.25, 0.02, 0.022), slab(0.29, 0.285, 0.019, 0.013), slab(0.284, 0.32, 0.022, 0.008), slab(0.282, 0.337, 0.012, 0.005)], 0.3, 0, 8 * detail), (_x, _y, z) => (z > 0.332 ? black : bill).clone())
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
