import {
  type BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  type Texture,
  TorusGeometry,
  Vector2,
} from 'three/webgpu'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import { addMesh, clamp01, glow, loft, markDynamic, mergeStatic, type Ring, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, type Ctx } from '../textures.ts'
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

/** 店先のたぬきの置物。正面は +Z、原点は足元。 */
export function createTanuki(library: SurfaceLibrary): Group {
  const tanuki = new Group()
  const glaze = new MeshStandardNodeMaterial({ color: 0x6b4022, roughness: 0.28 })
  const pale = new MeshStandardNodeMaterial({ color: 0xe6d9bd, roughness: 0.35 })
  const dark = new MeshStandardNodeMaterial({ color: 0x120d0a, roughness: 0.25 })
  const straw = library.material('soil', 0xe8c878)
  const ball = (material: Material, position: Vec3, scale: Vec3): void => {
    addMesh(tanuki, new SphereGeometry(1, 28, 20), material, position).scale.set(...scale)
  }
  ball(glaze, [0, 0.36, 0], [0.27, 0.33, 0.24])
  ball(pale, [0, 0.36, 0.07], [0.215, 0.26, 0.195])
  ball(glaze, [0, 0.76, 0], [0.19, 0.175, 0.17])
  ball(pale, [0, 0.7, 0.11], [0.11, 0.075, 0.1])
  ball(dark, [0, 0.725, 0.21], [0.028, 0.022, 0.02])
  for (const s of [-1, 1]) {
    ball(pale, [s * 0.075, 0.785, 0.13], [0.052, 0.06, 0.04])
    ball(dark, [s * 0.07, 0.785, 0.166], [0.024, 0.03, 0.014])
    ball(glaze, [s * 0.14, 0.9, -0.01], [0.05, 0.065, 0.03])
    ball(glaze, [s * 0.25, 0.45, 0.06], [0.07, 0.16, 0.08])
    ball(glaze, [s * 0.13, 0.05, 0.12], [0.1, 0.055, 0.14])
  }
  // 太い尾と、背に負った笠
  ball(glaze, [0.12, 0.2, -0.26], [0.09, 0.2, 0.09])
  addMesh(tanuki, new LatheGeometry([[0.3, 0], [0.16, 0.07], [0, 0.13]].map(([x, y]) => new Vector2(x, y)), 32), straw, [0, 0.6, -0.2], [-1.75, 0, 0])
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
  const object = markDynamic(new Group())
  const target = new Group()
  target.position.y = 2.75
  const road = (ctx: Ctx, w: number, h: number): void => {
    const sky = ctx.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#10151f')
    sky.addColorStop(0.42, '#313a48')
    sky.addColorStop(0.45, '#4d545b')
    sky.addColorStop(1, '#22262b')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)
    // 両側の塀と、凸面で外へ膨らんだ白線
    ctx.fillStyle = '#1a1e24'
    ctx.beginPath()
    ctx.ellipse(-30, h * 0.5, w * 0.34, h * 0.3, 0, 0, Math.PI * 2)
    ctx.ellipse(w + 30, h * 0.5, w * 0.34, h * 0.3, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#a9adb0'
    ctx.lineWidth = 8
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(w / 2 + s * 20, h * 0.46)
      ctx.quadraticCurveTo(w / 2 + s * 90, h * 0.62, w / 2 + s * 150, h)
      ctx.stroke()
    }
    const lamp = ctx.createRadialGradient(w * 0.68, h * 0.24, 2, w * 0.68, h * 0.24, 60)
    lamp.addColorStop(0, '#fff6dc')
    lamp.addColorStop(1, 'rgba(255, 240, 200, 0)')
    ctx.fillStyle = lamp
    ctx.fillRect(0, 0, w, h)
  }
  const stranger = (ctx: Ctx, w: number, h: number): void => {
    ctx.fillStyle = '#050506'
    ctx.beginPath()
    ctx.ellipse(w / 2, h * 0.86, w * 0.17, h * 0.42, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#d9d6cc'
    ctx.beginPath()
    ctx.ellipse(w / 2, h * 0.38, w * 0.085, h * 0.125, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#050506'
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.ellipse(w / 2 + s * 18, h * 0.365, 9, 13, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  const reflection = (haunted: boolean): Texture =>
    createPicture(512, 512, 16, (ctx, w, h) => {
      road(ctx, w, h)
      if (haunted) stranger(ctx, w, h)
    })
  const mirror = (haunted: boolean): MeshStandardNodeMaterial => {
    const material = glow(0xffffff, 0.75, reflection(haunted))
    material.roughness = 0.5
    return material
  }
  const setCorrupted = addSwappable(target, new CircleGeometry(0.46, 48), [mirror(false), mirror(true)], [0, 0, 0.05])
  const orange = library.material('paintedMetal', 0xe06a18)
  addMesh(target, new TorusGeometry(0.48, 0.035, 12, 48), orange, [0, 0, 0.05])
  addMesh(target, new CylinderGeometry(0.48, 0.48, 0.05, 48), orange, [0, 0, 0.01], [Math.PI / 2, 0, 0])
  // 庇と支柱
  addMesh(target, new CylinderGeometry(0.54, 0.54, 0.3, 32, 1, true, Math.PI / 2 + 0.6, Math.PI - 1.2), orange, [0, 0, 0.15], [Math.PI / 2, 0, 0])
  addMesh(object, new CylinderGeometry(0.045, 0.045, 3.1, 16), orange, [0, 1.55, -0.07])
  mergeStatic(target)
  object.add(target)
  return { object, target, setCorrupted }
}

/** 屋根の下に3体の地蔵が並ぶ祠。正面は +Z、原点は足元。ANM-36 では、屋根の外にもう1体立っている。 */
export function createJizoShrine(library: SurfaceLibrary): PropModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const stone = library.material('concrete', 0xb4b3ab)
  const bib = library.material('suit', 0xb81f24)
  const wood = library.material('wood', 0x8a6a4c)
  const jizo = (parent: Group, x: number, y: number, z: number): void => {
    addMesh(parent, new CylinderGeometry(0.15, 0.17, 0.1, 24), stone, [x, y + 0.05, z])
    addMesh(parent, new LatheGeometry([[0.12, 0.1], [0.135, 0.25], [0.115, 0.42], [0.05, 0.5], [0, 0.51]].map(([r, h]) => new Vector2(r, h)), 28), stone, [x, y, z])
    addMesh(parent, new SphereGeometry(0.095, 24, 18), stone, [x, y + 0.58, z]).scale.y = 1.12
    addMesh(parent, new SphereGeometry(0.132, 24, 12, 0, Math.PI, 0.7, 1.2), bib, [x, y + 0.37, z + 0.012], [0, 0, 0])
  }
  addMesh(target, worldBox(1.3, 0.16, 0.6, 1.2), library.material('concrete', 0x8b8a88), [0, 0.08, 0])
  for (const x of [-0.38, 0, 0.38]) jizo(target, x, 0.16, 0.05)
  for (const x of [-0.6, 0.6]) for (const z of [-0.24, 0.26]) addMesh(target, worldBox(0.05, 1.05, 0.05, 0.9), wood, [x, 0.68, z])
  addMesh(target, worldBox(1.24, 0.95, 0.03, 0.9), wood, [0, 0.64, -0.26])
  for (const s of [-1, 1]) addMesh(target, worldBox(1.5, 0.05, 0.5, 0.9), library.material('roofTile'), [0, 1.27, s * 0.2], [s * 0.42, 0, 0])
  const extra = markDynamic(new Group())
  jizo(extra, 0.98, 0, 0.22)
  mergeStatic(extra)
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
  const profile = [[0.24, 0], [0.24, 0.1], [0.19, 0.12], [0.19, 1.08], [0.23, 1.1], [0.23, 1.16], [0.15, 1.27], [0, 1.32]]
  addMesh(target, new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), 36), red)
  addMesh(target, worldBox(0.2, 0.035, 0.04), library.material('paintedMetal', 0x1a1a1a), [0, 0.95, 0.18])
  addMesh(target, worldBox(0.16, 0.2, 0.02), library.material('paintedMetal', 0xe6e6e0), [0, 0.7, 0.185])
  const flood = markDynamic(new Group())
  const water = new MeshStandardNodeMaterial({ color: 0x040405, roughness: 0.06 })
  for (const [angle, width, length] of [[-0.75, 0.2, 0.55], [-0.5, 0.28, 0.93], [-0.2, 0.62, 0.93], [0.46, 0.24, 0.8], [0.74, 0.16, 0.45]] as const) {
    addMesh(flood, new CylinderGeometry(0.207, 0.216, length, 8, 1, true, angle, width), water, [0, 0.95 - length / 2, 0])
  }
  for (const [x, z, r] of [[0, 0.3, 0.42], [0.3, 0.42, 0.26], [-0.3, 0.46, 0.24]] as const) {
    addMesh(flood, new CircleGeometry(r, 36), water, [x, 0.02, z], [-Math.PI / 2, 0, 0]).castShadow = false
  }
  mergeStatic(flood)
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

/** ANM-47: 終電後の線路へ、乗客を詰め込んだまま入ってくる電車。正面は +Z、原点は線路の中央（ホームの床の高さ）。 */
export function createGhostTrain(library: SurfaceLibrary): ApproachingModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const [width, length] = [2.4, 24]
  const body = library.material('paintedMetal', 0x59656a, 0.4)
  const riders = (ctx: Ctx, x: number, y: number, w: number, h: number, count: number, random: () => number): void => {
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, w, h)
    ctx.clip()
    ctx.fillStyle = '#7d8a5c'
    ctx.fillRect(x, y, w, h)
    for (let i = 0; i < count; i++) {
      const cx = x + ((i + 0.5) / count) * w
      const cy = y + h * (0.36 + random() * 0.14)
      const r = h * 0.15
      ctx.fillStyle = '#07080a'
      ctx.beginPath()
      ctx.ellipse(cx, y + h * 1.12, r * 2, h * 0.55, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.beginPath()
      ctx.ellipse(cx, cy, r, r * 1.3, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }
  const front = createPicture(512, 640, 25, (ctx, w, h, random) => {
    ctx.fillStyle = '#39444a'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#7a1c1c'
    ctx.fillRect(0, h * 0.62, w, 54)
    ctx.fillStyle = '#050505'
    ctx.fillRect(150, 26, 212, 64)
    ctx.fillStyle = '#ff8a2a'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `800 52px ${JP_FONT}`
    ctx.fillText('臨 時', w / 2, 60)
    riders(ctx, 34, 116, 444, 250, 5, random)
    ctx.fillStyle = '#39444a'
    for (const x of [172, 326]) ctx.fillRect(x, 116, 14, 250)
  })
  const side = createPicture(1024, 256, 26, (ctx, w, h, random) => {
    ctx.fillStyle = '#39444a'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#7a1c1c'
    ctx.fillRect(0, h * 0.66, w, 22)
    for (let i = 0; i < 7; i++) riders(ctx, 20 + i * 144, 44, 112, 100, 4, random)
  })
  addMesh(target, worldBox(width, 3.2, length), body, [0, 0.95, -length / 2])
  addMesh(target, new PlaneGeometry(width, 3.2), glow(0xffffff, 0.7, front), [0, 0.95, 0.02])
  addMesh(target, new PlaneGeometry(length, 3.2), glow(0xffffff, 0.7, side), [-width / 2 - 0.01, 0.95, -length / 2], [0, -Math.PI / 2, 0])
  const lamp = glow(0xffe9b8, 9)
  for (const s of [-1, 1]) addMesh(target, new CylinderGeometry(0.13, 0.13, 0.05, 20), lamp, [s * 0.85, -0.12, 0.04], [Math.PI / 2, 0, 0])
  mergeStatic(target)
  object.add(target)
  return {
    object,
    target,
    update(seconds) {
      object.visible = seconds !== null
      if (seconds === null) return
      // 霧の奥から現れ、速度を落としてホームの途中で止まる
      const { trainSeconds } = ANOMALY_TIMING
      const rest = 1 - clamp01(seconds / trainSeconds)
      target.position.z = -40 * rest * rest
    },
  }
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
  const robe = library.material('suit', 0x757c77)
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

/** ANM-51: 橋の裏に足をつけ、逆さに立つ黒い影。髪だけが水面へ垂れる。原点は足の裏。 */
export function createHangingShade(): ApproachingModel {
  const object = markDynamic(new Group())
  const target = new Group()
  const shade = new MeshBasicNodeMaterial({ color: 0x010102 })
  const pale = new MeshBasicNodeMaterial({ color: 0x8f938a })
  const tube = (rings: readonly (readonly [number, number, number, number])[]): void => {
    addMesh(target, loft(rings.map(([x, y, z, r]) => ({ center: [x, y, z], rx: r, rz: r })), 0.4, 0, 14), shade)
  }
  tube([[0, -0.85, 0, 0.17], [0, -1.15, 0, 0.14], [0, -1.45, 0, 0.19], [0, -1.56, 0, 0.07], [0, -1.68, 0.01, 0.055]])
  for (const s of [-1, 1]) {
    tube([[s * 0.1, 0, 0.04, 0.05], [s * 0.1, -0.45, 0.02, 0.07], [s * 0.09, -0.95, 0, 0.1]])
    // 重力に従って、頭より下まで垂れる腕
    tube([[s * 0.2, -1.42, 0, 0.055], [s * 0.3, -1.75, 0.04, 0.045], [s * 0.27, -2.2, 0.06, 0.035], [s * 0.26, -2.4, 0.07, 0.015]])
  }
  addMesh(target, new SphereGeometry(1, 24, 18), shade, [0, -1.82, 0]).scale.set(0.125, 0.16, 0.13)
  addMesh(target, new SphereGeometry(1, 24, 18), pale, [0, -1.8, 0.045]).scale.set(0.092, 0.125, 0.1)
  for (const s of [-1, 1]) addMesh(target, new SphereGeometry(1, 12, 10), shade, [s * 0.036, -1.83, 0.135]).scale.set(0.022, 0.03, 0.014)
  addMesh(target, new SphereGeometry(1, 12, 10), shade, [0, -1.735, 0.125]).scale.set(0.026, 0.04, 0.02)
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 0.045
    tube([[x, -1.9, -0.03, 0.045], [x * 1.3, -2.2, -0.02, 0.035], [x * 1.2, -2.6 - (i % 3) * 0.08, 0, 0.01]])
  }
  mergeStatic(target)
  object.add(target)
  return {
    object,
    target,
    update(seconds) {
      object.visible = seconds !== null
      if (seconds === null) return
      const sway = Math.sin(seconds * 1.1)
      target.position.y = 2 * (1 - smooth(0, ANOMALY_TIMING.hangSeconds, seconds))
      target.rotation.set(0, sway * 0.35, sway * 0.03)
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

export interface Moon extends PropModel {
  /** 異変の間、月が近づいてくる。seconds は現れてからの秒数で、null なら元の大きさ */
  update(seconds: number | null): void
}

/** 天文台の夜空の月。正面は +Z。ANM-54 では、目と口の窪んだ白い顔になって近づいてくる。 */
export function createMoon(radius: number): Moon {
  const object = markDynamic(new Group())
  const target = new Group()
  const paint = (face: boolean): MeshBasicNodeMaterial => {
    const picture = createPicture(512, 512, 31, (ctx, w, h, random) => {
      const shade = ctx.createRadialGradient(w * 0.56, h * 0.44, w * 0.1, w / 2, h / 2, w * 0.52)
      shade.addColorStop(0, face ? '#f4f1e8' : '#f3ecd6')
      shade.addColorStop(1, face ? '#aaa79e' : '#b9ae90')
      ctx.fillStyle = shade
      ctx.fillRect(0, 0, w, h)
      const blot = (x: number, y: number, rx: number, ry: number, tint: string): void => {
        ctx.save()
        ctx.translate(x * w, y * h)
        ctx.scale(rx * w, ry * h)
        const soft = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
        soft.addColorStop(0, tint)
        soft.addColorStop(0.55, tint)
        soft.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ctx.fillStyle = soft
        ctx.fillRect(-1, -1, 2, 2)
        ctx.restore()
      }
      // 月の海は片側へ寄せ、顔に見えないようにする
      for (const [x, y, r] of [[0.34, 0.3, 0.17], [0.27, 0.47, 0.15], [0.42, 0.44, 0.13], [0.36, 0.62, 0.12], [0.55, 0.28, 0.1]]) blot(x, y, r, r * 0.9, 'rgba(120, 112, 100, 0.5)')
      for (let i = 0; i < 26; i++) blot(random(), random(), 0.02 + random() * 0.02, 0.02 + random() * 0.02, 'rgba(250, 246, 232, 0.35)')
      if (!face) return
      // 月の模様の下から、落ち窪んだ目・こけた頬・薄く開いた口が浮き出る
      for (const s of [-1, 1]) {
        blot(0.5 + s * 0.19, 0.42, 0.2, 0.15, 'rgba(48, 42, 40, 0.5)')
        blot(0.5 + s * 0.185, 0.43, 0.115, 0.075, 'rgba(4, 3, 5, 0.97)')
        blot(0.5 + s * 0.165, 0.435, 0.02, 0.02, 'rgba(255, 255, 255, 1)')
        blot(0.5 + s * 0.27, 0.68, 0.09, 0.17, 'rgba(60, 54, 50, 0.45)')
        blot(0.5 + s * 0.03, 0.6, 0.022, 0.025, 'rgba(20, 16, 16, 0.85)')
      }
      blot(0.5, 0.78, 0.2, 0.045, 'rgba(4, 3, 5, 0.95)')
    })
    return new MeshBasicNodeMaterial({ map: picture, fog: false })
  }
  const setCorrupted = addSwappable(target, new CircleGeometry(radius, 64), [paint(false), paint(true)])
  object.add(target)
  return {
    object,
    target,
    setCorrupted,
    update(seconds) {
      target.scale.setScalar(seconds === null ? 1 : 1 + 0.9 * clamp01(seconds / ANOMALY_TIMING.moonSeconds))
    },
  }
}

// ---- 異変の起きない、現場を埋める小物 ----

/** 自転車。長さは Z 方向で、原点は中央の足元。 */
export function createBicycle(library: SurfaceLibrary, tint: number): Group {
  const bicycle = new Group()
  const frame = library.material('paintedMetal', tint, 0.4)
  const steel = library.material('paintedMetal', 0xa8aeb2, 0.7)
  const rubber = library.material('paintedMetal', 0x17181a)
  for (const z of [-0.54, 0.54]) {
    addMesh(bicycle, new TorusGeometry(0.32, 0.02, 8, 40), rubber, [0, 0.34, z], [0, Math.PI / 2, 0])
    for (let i = 0; i < 6; i++) addMesh(bicycle, worldBox(0.004, 0.62, 0.004), steel, [0, 0.34, z], [(i / 6) * Math.PI, 0, 0])
  }
  const tubes: readonly (readonly [Vec3, Vec3])[] = [
    [[0, 0.34, -0.54], [0, 0.3, -0.08]], [[0, 0.34, -0.54], [0, 0.74, -0.2]], [[0, 0.3, -0.08], [0, 0.84, -0.24]],
    [[0, 0.3, -0.08], [0, 0.72, 0.38]], [[0, 0.34, 0.54], [0, 0.98, 0.34]],
  ]
  for (const [from, to] of tubes) addRod(bicycle, from, to, 0.016, frame)
  addRod(bicycle, [-0.26, 0.99, 0.26], [0.26, 0.99, 0.26], 0.012, steel)
  addMesh(bicycle, worldBox(0.15, 0.06, 0.25), rubber, [0, 0.87, -0.26])
  // 前かご
  for (const x of [-0.16, 0, 0.16]) for (const y of [0.72, 0.82, 0.92]) addMesh(bicycle, worldBox(0.008, 0.008, 0.26), steel, [x, y, 0.62])
  for (const z of [0.5, 0.75]) for (const y of [0.72, 0.82, 0.92]) addMesh(bicycle, worldBox(0.34, 0.008, 0.008), steel, [0, y, z])
  for (const x of [-0.17, 0.17]) for (const z of [0.5, 0.62, 0.75]) addMesh(bicycle, worldBox(0.008, 0.22, 0.008), steel, [x, 0.82, z])
  return bicycle
}

/** 積み上げた酒屋の空き瓶ケース。原点は足元。 */
export function createCrates(library: SurfaceLibrary): Group {
  const crates = new Group()
  for (const [x, y, z, turn, tint] of [[0, 0, 0, 0.05, 0xc79a1c], [0, 0.32, 0, -0.06, 0xb5301c], [0.02, 0.64, 0, 0.1, 0xc79a1c], [0.06, 0, 0.5, 0.2, 0xb5301c], [0.05, 0.32, 0.49, 0.1, 0xb5301c]] as const) {
    const plastic = library.material('paintedMetal', tint)
    for (const [dy, h] of [[0.05, 0.1], [0.26, 0.07]] as const) addMesh(crates, worldBox(0.36, h, 0.44), plastic, [x, y + dy, z], [0, turn, 0])
    addMesh(crates, worldBox(0.33, 0.28, 0.41), library.material('paintedMetal', 0x2a1f12), [x, y + 0.15, z], [0, turn, 0])
  }
  return crates
}

/** 常緑の低木を植えた鉢。原点は足元。 */
export function createPlanter(library: SurfaceLibrary, height: number): Group {
  const planter = new Group()
  addMesh(planter, new CylinderGeometry(0.17, 0.12, 0.26, 24), library.material('soil', 0xc87850), [0, 0.13, 0])
  const leaf = library.material('suit', 0x2f5a34)
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4
    const r = 0.1 * (1 - i / 12)
    addMesh(planter, new SphereGeometry(0.11 - i * 0.004, 8, 6), leaf, [Math.cos(a) * r, 0.3 + (i / 8) * (height - 0.36), Math.sin(a) * r], [a, a * 2, 0])
  }
  return planter
}

/** 門松。原点は足元。 */
export function createKadomatsu(library: SurfaceLibrary): Group {
  const pine = new Group()
  const bamboo = library.material('suit', 0x6f9a4a)
  const cut = library.material('suit', 0xe6dfb8)
  for (const [x, z, h] of [[-0.07, 0, 1.05], [0.07, 0, 0.88], [0, 0.09, 0.72]] as const) {
    addMesh(pine, new CylinderGeometry(0.052, 0.052, h, 16), bamboo, [x, h / 2, z])
    addMesh(pine, new CylinderGeometry(0.044, 0.044, 0.012, 16), cut, [x, h + 0.004, z + 0.006], [0.5, 0, 0])
  }
  addMesh(pine, new CylinderGeometry(0.17, 0.18, 0.34, 24), library.material('soil', 0xe8c878), [0, 0.17, 0])
  const needles = library.material('suit', 0x244a2a)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    addMesh(pine, new SphereGeometry(0.075, 8, 6), needles, [Math.cos(a) * 0.14, 0.4 + (i % 2) * 0.08, Math.sin(a) * 0.14])
  }
  return pine
}

/** 網を掛けたごみ集積所。原点は足元。 */
export function createGarbageSpot(library: SurfaceLibrary): Group {
  const spot = new Group()
  const bag = library.material('suit', 0xc4ccd0)
  for (const [x, z, s] of [[0, -0.4, 0.3], [0.05, 0.1, 0.27], [-0.03, 0.56, 0.31], [0.02, -0.12, 0.24]] as const) {
    const y = s === 0.24 ? 0.52 : s * 0.8
    addMesh(spot, new SphereGeometry(s, 14, 10), bag, [x, y, z], [0, x * 20, 0]).scale.y = 0.85
    addMesh(spot, new CylinderGeometry(0.05, 0.02, 0.1, 8), bag, [x, y + s * 0.88, z])
  }
  const net = library.material('paintedMetal', 0x2f6fb0)
  for (let z = -0.75; z <= 0.9; z += 0.15) addMesh(spot, new TorusGeometry(0.4, 0.006, 4, 20, Math.PI), net, [0, 0.05, z]).scale.y = 1.75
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
  addMesh(bin, new CylinderGeometry(0.21, 0.19, 0.6, 20), library.material('suit', 0x9aa2a6), [0, 0.38, 0])
  return bin
}

/** 積み上げた土のう。長さは X 方向、原点は足元。 */
export function createSandbags(library: SurfaceLibrary): Group {
  const bags = new Group()
  const cloth = library.material('suit', 0xb8b09a)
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
  const body = library.material('suit', 0x6b5a48)
  addMesh(duck, loft([slab(0.1, -0.3, 0.02, 0.02), slab(0.07, -0.2, 0.09, 0.06), slab(0.05, 0, 0.13, 0.1), slab(0.06, 0.16, 0.09, 0.08), slab(0.08, 0.22, 0.02, 0.02)], 0.3, 0, 16), body)
  addMesh(duck, loft([slab(0.08, 0.14, 0.05, 0.05), slab(0.2, 0.17, 0.035, 0.035), slab(0.26, 0.19, 0.03, 0.03)], 0.3, 0, 12), body)
  addMesh(duck, new SphereGeometry(0.06, 16, 12), library.material('suit', 0x1f4a34), [0, 0.28, 0.2])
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
