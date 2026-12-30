import {
  type BufferGeometry,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Shape,
  TorusGeometry,
} from 'three/webgpu'
import { createRelief, pipe, projectUv, roundedBox, sheet } from '../../scene/shapes.ts'
import { addMesh, clamp01, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { brush, createStopSign, type PropModel, tinted } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
const MINCHO_FONT = '"Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'
/** 口の幅の半分・側壁の高さ・奥行き。坑口の面は Z = 0 で、奥（-Z）へ続く */
export const TUNNEL = { half: 1.95, spring: 1.9, depth: 44 } as const
const FACE = { half: 4.6, height: 5.9, thick: 0.7 } as const

const relief = createRelief(191)

/** 坑口の周りの地面と、上の山の斜面の高さ（m） */
export function hillLevel(x: number, z: number): number {
  const side = Math.abs(x)
  const rough = 0.09 * relief(x * 0.9, z * 0.9) + 0.03 * relief(x * 3.1, z * 3.1)
  // 道の両脇は切り通しで、坑口に近いほど高い
  const cut = smooth(2.9, 6.4, side) * (1.1 + 2.7 * smooth(12, 0, z)) + Math.max(0, side - 6.4) * 0.42
  if (z > -0.2) return cut + rough * smooth(2.3, 3.4, side) - 0.02
  const above = FACE.height + 0.1 + (-z - 0.2) * 0.62
  return above * smooth(-0.2, -0.75, z) + cut * smooth(-0.75, -0.2, z) + rough * 2.4 + Math.max(0, side - 6) * 0.2
}

/** 落ち葉の積もった、坑口の周りの斜面。 */
export function createHillside(): Group {
  const hill = new Group()
  const [earth, leaves, grass] = [new Color(0x4c4234), new Color(0x7a5a36), new Color(0x4b5238)]
  const material = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.95 })
  const paint = (geometry: BufferGeometry): BufferGeometry =>
    tinted(geometry, (x, _y, z) => {
      const tone = earth.clone().lerp(leaves, clamp01(0.45 + 0.7 * relief(x * 1.7, z * 1.7 + 5))).lerp(grass, clamp01(relief(x * 0.8 + 9, z * 0.8) * 1.2))
      return tone.multiplyScalar(0.82 + 0.26 * relief(x * 7, z * 7))
    })
  // 手前の道と切り通し。坑口の上の斜面は、別の面にする
  addMesh(hill, paint(sheet(110, 80, [1, 1], 1, (u, v) => {
    const t = u * 2 - 1
    const [x, z] = [Math.sign(t) * (Math.abs(t) * 7 + Math.abs(t) ** 4 * 34), 20 - v * 20.15]
    return [x, hillLevel(x, z), z]
  })), material).castShadow = false
  addMesh(hill, paint(sheet(110, 60, [1, 1], 1, (u, v) => {
    const t = u * 2 - 1
    const [x, z] = [Math.sign(t) * (Math.abs(t) * 7 + Math.abs(t) ** 4 * 34), -0.55 - (v * 0.4 + v ** 2 * 0.6) * 42]
    return [x, hillLevel(x, z), z]
  })), material).castShadow = false
  for (const s of [-1, 1]) {
    // 坑口の面の脇へ回り込む、土の斜面
    addMesh(hill, paint(sheet(30, 20, [1, 1], 1, (u, v) => {
      const x = s * (FACE.half - 0.25 + (s > 0 ? u : 1 - u) * 26)
      return [x, hillLevel(x, 0) + (hillLevel(x, -0.8) - hillLevel(x, 0)) * v + 0.12 * relief(x, v * 5), 0.1 - v * 0.95]
    })), material).castShadow = false
  }
  // 落ちてきた石
  const random = createRandom(192)
  const matte = brush(0.95)
  for (let i = 0; i < 46; i++) {
    const s = random() < 0.5 ? -1 : 1
    const [x, z, size] = [s * (2.15 + random() ** 1.6 * 2.4), 0.5 + random() * 9, 0.03 + random() ** 3 * 0.16]
    matte(hill, new DodecahedronGeometry(size, 1).scale(1, 0.7, 1), new Color(0x6c6860).multiplyScalar(0.75 + random() * 0.4), [x, hillLevel(x, z) + size * 0.3, z], [i, i * 2, 0])
  }
  return hill
}

/** 銘板に「澤見隧道」と彫られた、れんが造りの坑口。中は、奥へ行くほど暗い。 */
export function createTunnelPortal(library: SurfaceLibrary): Group {
  const portal = new Group()
  const brick = library.material('brick', 0xd8d0c8)
  const stone = library.material('weathered', 0xb4ada0)
  const front = new Shape()
  front.moveTo(-FACE.half, 0)
  front.lineTo(-FACE.half, FACE.height)
  front.lineTo(FACE.half, FACE.height)
  front.lineTo(FACE.half, 0)
  front.lineTo(TUNNEL.half + 0.42, 0)
  front.lineTo(TUNNEL.half + 0.42, TUNNEL.spring)
  front.absarc(0, TUNNEL.spring, TUNNEL.half + 0.42, 0, Math.PI, false)
  front.lineTo(-TUNNEL.half - 0.42, 0)
  addMesh(portal, projectUv(new ExtrudeGeometry(front, { depth: FACE.thick, bevelEnabled: false, curveSegments: 40 }), 1.1), brick, [0, 0, -FACE.thick])
  // 口の縁を巻く、迫石の輪。1つずつ、わずかに出入りがある
  const random = createRandom(193)
  const ring = 23
  for (let i = 0; i < ring; i++) {
    const a = ((i + 0.5) / ring) * Math.PI
    const key = i === (ring - 1) / 2
    const long = key ? 0.62 : 0.44
    const r = TUNNEL.half + long / 2 - 0.01
    const width = (Math.PI * (TUNNEL.half + 0.2)) / ring - 0.012
    addMesh(portal, projectUv(roundedBox([long, width, 0.62 + (key ? 0.08 : random() * 0.03)], 0.012), 1.3, false, i * 0.17), stone, [Math.cos(a) * r, TUNNEL.spring + Math.sin(a) * r, -0.26], [0, 0, a])
  }
  for (const s of [-1, 1]) {
    for (let k = 0; k < 6; k++) addMesh(portal, projectUv(roundedBox([k % 2 ? 0.42 : 0.56, TUNNEL.spring / 6 - 0.012, 0.64], 0.012), 1.3, false, k * 0.23 + s), stone, [s * (TUNNEL.half + (k % 2 ? 0.2 : 0.27)), ((k + 0.5) * TUNNEL.spring) / 6, -0.26])
    // 両脇の柱と、その頭
    addMesh(portal, worldBox(0.62, FACE.height - 0.5, 0.3, 1.1), brick, [s * (FACE.half - 0.75), (FACE.height - 0.5) / 2, 0.12])
    addMesh(portal, projectUv(roundedBox([0.78, 0.2, 0.46], 0.02), 1.3), stone, [s * (FACE.half - 0.75), FACE.height - 0.42, 0.13])
    addMesh(portal, projectUv(roundedBox([0.8, 0.34, 0.44], 0.02), 1.3), stone, [s * (FACE.half - 0.75), 0.17, 0.14])
  }
  // 上の縁の笠石と、段々に張り出した蛇腹
  for (const [y, out, h] of [[FACE.height - 0.66, 0.1, 0.1], [FACE.height - 0.54, 0.17, 0.12], [FACE.height + 0.08, 0.2, 0.24]] as const) addMesh(portal, projectUv(roundedBox([FACE.half * 2 + 0.1, h, FACE.thick + out], 0.015), 1.3, false, y), stone, [0, y, -FACE.thick / 2 + out / 2])
  const plaque = createPicture(1024, 288, 193, (ctx, w, h, roll) => {
    ctx.fillStyle = '#8b867a'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 5000; i++) {
      const v = 80 + roll() * 110
      ctx.fillStyle = `rgba(${v}, ${v * 0.97}, ${v * 0.9}, 0.28)`
      ctx.fillRect(roll() * w, roll() * h, 1 + roll() * 4, 1 + roll() * 4)
    }
    ctx.strokeStyle = '#4e4a40'
    ctx.lineWidth = 8
    ctx.strokeRect(22, 22, w - 44, h - 44)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `700 176px ${MINCHO_FONT}`
    ;[...'道隧見澤'].forEach((letter, i) => {
      const x = w * (0.16 + i * 0.227)
      ctx.fillStyle = '#c3bcae'
      ctx.fillText(letter, x + 4, h * 0.53 + 5)
      ctx.fillStyle = '#35322b'
      ctx.fillText(letter, x, h * 0.53)
    })
    // 雨だれの黒ずみ
    for (let i = 0; i < 26; i++) {
      const [x, y, long] = [roll() * w, roll() * h * 0.5, 60 + roll() * 180]
      const stain = ctx.createLinearGradient(0, y, 0, y + long)
      stain.addColorStop(0, 'rgba(24, 24, 20, 0.34)')
      stain.addColorStop(1, 'rgba(24, 24, 20, 0)')
      ctx.fillStyle = stain
      ctx.fillRect(x, y, 4 + roll() * 16, long)
    }
  })
  addMesh(portal, roundedBox([2.3, 0.7, 0.12], 0.015), stone, [0, 4.78, 0.03])
  addMesh(portal, new PlaneGeometry(2.16, 0.6), new MeshStandardNodeMaterial({ map: plaque, roughness: 0.9 }), [0, 4.78, 0.0925])

  // 内側。れんがを巻いた筒と、奥へ行くほど沈む暗さ
  const lining = brick.clone()
  lining.vertexColors = true
  lining.side = DoubleSide
  const rows = 34
  const around = TUNNEL.spring * 2 + Math.PI * TUNNEL.half
  const barrel = sheet(40, rows, [around, TUNNEL.depth], 1.1, (u, v) => {
    const at = u * around
    const z = -0.5 - v ** 1.6 * TUNNEL.depth
    if (at < TUNNEL.spring) return [-TUNNEL.half, at, z]
    if (at > around - TUNNEL.spring) return [TUNNEL.half, around - at, z]
    const a = Math.PI - (at - TUNNEL.spring) / TUNNEL.half
    return [Math.cos(a) * TUNNEL.half, TUNNEL.spring + Math.sin(a) * TUNNEL.half, z]
  })
  const [position, uv] = [barrel.getAttribute('position'), barrel.getAttribute('uv')]
  for (let i = 0; i < position.count; i++) uv.setY(i, (-position.getZ(i) - 0.5) / 1.1)
  const dim = (z: number): number => Math.exp((z + 0.5) / 9)
  // 裾は、跳ねた泥と湿りで黒い
  tinted(barrel, (_x, y, z) => new Color().setScalar(dim(z) * (0.72 + 0.28 * smooth(0, 0.9, y))))
  addMesh(portal, barrel, lining)
  const floor = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.5 })
  const wet = createRelief(194)
  addMesh(portal, tinted(
    sheet(16, 60, [1, 1], 1, (u, v) => [(u - 0.5) * TUNNEL.half * 2, 0.012, 0.1 - v ** 1.6 * TUNNEL.depth]),
    (x, _y, z) => new Color(0x54524e).multiplyScalar(dim(z) * (0.8 + 0.4 * wet(x * 1.6, z * 0.9))),
  ), floor)
  // 天井を走る電線と、消えた灯具
  const matte = brush(0.7)
  matte(portal, pipe(Array.from({ length: 12 }, (_, i): Vec3 => [0.62, 3.62 - 0.05 * Math.abs(Math.sin(i * Math.PI * 0.5)), -0.6 - i * 2.4]), 0.018, 60, 6), 0x1c1d1e)
  for (const z of [-3.2, -9, -15]) {
    matte(portal, roundedBox([0.2, 0.1, 0.3], 0.02), 0x5a5e5c, [0.62, 3.55, z])
    matte(portal, new CylinderGeometry(0.06, 0.07, 0.11, 18), 0x3c4038, [0.62, 3.46, z])
  }
  return portal
}

/** 坑口をふさぐ低い柵。鎖と南京錠で閉じ、中央に札が下がる。原点は足元の中央、正面は +Z。 */
export function createTunnelGate(library: SurfaceLibrary): Group {
  const gate = new Group()
  const [steel, matte] = [library.material('paintedMetal', 0x8a9296, 0.35), brush(0.4, 0.6)]
  const [half, high] = [1.88, 1.24]
  for (const s of [-1, 1]) {
    // 左右に開く2枚の扉
    const [near, far] = [s * 0.03, s * half]
    const middle = (near + far) / 2
    for (const y of [0.12, 0.66, high]) addMesh(gate, new CylinderGeometry(0.021, 0.021, half - 0.03, 12).rotateZ(Math.PI / 2), steel, [middle, y, 0])
    for (const x of [near, far]) addMesh(gate, new CylinderGeometry(0.026, 0.026, high + 0.06, 14), steel, [x, (high + 0.06) / 2, 0])
    for (let i = 1; i < 14; i++) addMesh(gate, new CylinderGeometry(0.0085, 0.0085, high - 0.12, 8), steel, [near + ((far - near) * i) / 14, high / 2 + 0.06, 0])
    addMesh(gate, new CylinderGeometry(0.04, 0.04, high + 0.2, 16), steel, [s * (half + 0.05), (high + 0.2) / 2, 0])
  }
  // 合わせ目に巻いた鎖と、南京錠
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2
    matte(gate, new TorusGeometry(0.0165, 0.0046, 6, 14).scale(1, 1.4, 1), 0x9a9c98, [Math.sin(a) * 0.072, 0.92 + 0.02 * Math.cos(a), Math.cos(a) * 0.05], [i % 2 ? Math.PI / 2 : 0, a, Math.PI / 2])
  }
  matte(gate, roundedBox([0.062, 0.054, 0.026], 0.007), 0xb08a34, [0.004, 0.815, 0.068])
  matte(gate, pipe([[-0.018, 0.84, 0.068], [-0.018, 0.872, 0.068], [0.004, 0.89, 0.068], [0.026, 0.872, 0.068], [0.026, 0.84, 0.068]], 0.0055, 20, 8), 0xc0c4c4)
  const notice = createPicture(768, 512, 194, (ctx, w, h) => {
    ctx.fillStyle = '#b9bab4'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#a8201a'
    ctx.fillRect(0, 0, w, 196)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#ecebe4'
    ctx.font = `900 134px ${JP_FONT}`
    ctx.fillText('通行止', w / 2, 104)
    ctx.fillStyle = '#23262a'
    ctx.font = `800 52px ${JP_FONT}`
    ctx.fillText('旧澤見トンネルは', w / 2, 262)
    ctx.fillText('閉鎖しました', w / 2, 330)
    ctx.font = `600 40px ${JP_FONT}`
    ctx.fillText('市 道路課', w / 2, 440)
  })
  addMesh(gate, roundedBox([0.75, 0.5, 0.012], 0.004), steel, [-0.92, 0.72, 0.035])
  addMesh(gate, new PlaneGeometry(0.73, 0.485), new MeshStandardNodeMaterial({ map: notice, roughness: 0.6 }), [-0.92, 0.72, 0.0418])
  return gate
}

export interface TunnelSign extends PropModel {
  /** 下の補助標識まで書き換わったか */
  setWatched(watched: boolean): void
}

/** 坑口の前の「止まれ」と、その下の補助標識。ANM-34 では「見るな」になり、やがて「もう 見られている」に替わる。 */
export function createTunnelSign(library: SurfaceLibrary): TunnelSign {
  const { object, target, setCorrupted } = createStopSign(library)
  const plate = (lines: readonly string[]): MeshStandardNodeMaterial =>
    new MeshStandardNodeMaterial({
      map: createPicture(512, 224, 195, (ctx, w, h) => {
        ctx.fillStyle = '#9c9d98'
        ctx.fillRect(0, 0, w, h)
        ctx.strokeStyle = '#1c2024'
        ctx.lineWidth = 9
        ctx.strokeRect(14, 14, w - 28, h - 28)
        ctx.fillStyle = '#16191c'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = `800 74px ${JP_FONT}`
        lines.forEach((line, i) => ctx.fillText(line, w / 2, h / 2 + 4 + (i - (lines.length - 1) / 2) * 84))
      }),
      roughness: 0.7,
    })
  const faces = [['対向車', '優先'], ['もう', '見られている']].map((lines) => markDynamic(addMesh(target, new PlaneGeometry(0.6, 0.262), plate(lines), [0, -0.6, 0.052])))
  addMesh(target, roundedBox([0.61, 0.272, 0.012], 0.004), library.material('paintedMetal', 0x8a9092, 0.4), [0, -0.6, 0.044])
  const show = (watched: boolean): void => {
    faces[0].visible = !watched
    faces[1].visible = watched
  }
  show(false)
  mergeStatic(object)
  return { object, target, setCorrupted, setWatched: show }
}

/** 使われなくなった道の、ガードレールと、ひび割れた舗装。 */
export function createAbandonedRoad(library: SurfaceLibrary): Group {
  const road = new Group()
  const surface = library.material('asphalt', 0xb0aca4).clone()
  surface.vertexColors = true
  const edge = createRelief(196)
  const strip = sheet(26, 70, [4.4, 22], 3, (u, v) => {
    const z = 20 - v * 20.4
    const half = 2.1 + 0.16 * edge(z * 1.3, u > 0.5 ? 2 : 6)
    return [(u - 0.5) * half * 2, 0.012 + 0.02 * (1 - (u * 2 - 1) ** 2) + 0.006 * edge(u * 9, z * 2), z]
  })
  // 縁から、土と落ち葉が寄せてくる
  tinted(strip, (x, _y, z) => new Color(1, 1, 1).lerp(new Color(0x8a6a44), 0.85 * clamp01((Math.abs(x) - 1.25 + 0.5 * edge(x * 1.4 + 3, z * 1.1)) / 0.9)))
  addMesh(road, strip, surface).castShadow = false
  // ひびから生えた枯れ草と、吹き溜まった落ち葉
  const random = createRandom(197)
  const leaf = brush(0.9)
  for (let i = 0; i < 620; i++) {
    const s = random() < 0.5 ? -1 : 1
    const x = s * (0.5 + random() ** 0.45 * 1.75)
    const z = 0.7 + random() ** 1.3 * 11
    const size = 0.02 + random() * 0.026
    leaf(road, new PlaneGeometry(size, size * 1.5, 1, 2).rotateX(-Math.PI / 2 + (random() - 0.5) * 0.9), new Color([0x8a5a2c, 0x6d4a2a, 0x94702f, 0x5a4530][i % 4]).multiplyScalar(0.8 + random() * 0.4), [x, 0.035 + random() * 0.012, z], [0, random() * 6.3, 0])
  }
  const steel = library.material('paintedMetal', 0xb2b4ae, 0.2)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const z = 3.6 + i * 2.4
      addMesh(road, new CylinderGeometry(0.055, 0.055, 0.86, 14), steel, [s * 2.62, 0.4, z])
    }
    for (const y of [0.56, 0.66, 0.76]) addMesh(road, pipe([[s * 2.55, y - 0.1, 3.1], [s * 2.55, y, 3.6], [s * 2.55, y, 8], [s * 2.55, y, 14]], 0.05, 24, 8), steel)
  }
  return road
}
