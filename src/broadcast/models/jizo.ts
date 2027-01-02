import { type BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, DoubleSide, Group, type Material, Mesh, MeshStandardNodeMaterial, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { createRelief, pipe, projectUv, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, loft, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createRandom } from '../textures.ts'
import { type Brush, brush, tinted } from './props.ts'

/** 晴れない朝の雪。明るすぎると、石と人が黒く沈む */
const SNOW = 0xa2aab4
/** 地蔵の並ぶ所。6体の X と、台座の載る石段の高さ */
export const JIZO = { places: [-1.7, -1.02, -0.34, 0.34, 1.02, 1.7], step: 0.16 } as const

const relief = createRelief(161)

/** 集落の道と、地蔵の後ろの斜面の高さ（m）。道は Z が 0.9 から 3.6 まで、踏み固めてある */
export function hamletLevel(x: number, z: number): number {
  const rough = 0.035 * relief(x * 1.1, z * 1.1) + 0.014 * relief(x * 3.7, z * 3.7)
  const path = smooth(0.62, 1.05, z) * (1 - smooth(3.4, 3.9, z))
  const slope = Math.max(0, -z - 0.75) * 0.34 + 0.4 * smooth(-0.7, -1.6, z)
  const far = Math.max(0, z - 4.2) * 0.02
  return 0.16 * (1 - path) + rough * (1 - path * 0.5) + slope * (1 + 0.25 * relief(x * 0.4, z * 0.4)) - far
}

/** 雪の積もった集落の地面。道だけが、踏まれて汚れている。 */
export function createHamletGround(): Group {
  const ground = new Group()
  const surface = sheet(130, 130, [1, 1], 1, (u, v) => {
    const z = 9 - (v * 0.45 + v ** 3 * 0.55) * 46
    const x = (u - 0.5) * (16 + (9 - z) * 1.3)
    return [x, hamletLevel(x, z), z]
  })
  const [clean, trodden] = [new Color(SNOW), new Color(0x6a6f77)]
  brush(0.88)(ground, surface, (x, _y, z) => {
    const path = smooth(0.8, 1.25, z) * (1 - smooth(3.2, 3.7, z))
    return clean.clone().multiplyScalar(0.96 + 0.05 * relief(x * 2.4, z * 2.4)).lerp(trodden, path * (0.4 + 0.3 * relief(x * 3.1, z * 3.1)))
  }).castShadow = false
  return ground
}

/** 石の顔。伏せた目・鼻・小さな口を、丸い頭から彫り出す。 */
function carveFace(): SphereGeometry {
  const head = new SphereGeometry(1, 120, 100)
  const position = head.getAttribute('position')
  const bump = (x: number, y: number, cx: number, cy: number, rx: number, ry: number): number => Math.exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2)
  const colors: number[] = []
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    let [lift, dark] = [0, 0]
    if (z > 0) {
      const side = Math.abs(x)
      const lid = 0.02 - 0.05 * (1 - ((side - 0.35) / 0.2) ** 2)
      const slit = side > 0.15 && side < 0.55 ? Math.exp(-(((y - lid) / 0.032) ** 2)) : 0
      const brow = side > 0.1 && side < 0.62 ? Math.exp(-(((y - 0.27 + (side - 0.34) ** 2 * 0.9) / 0.035) ** 2)) : 0
      const mouth = side < 0.17 ? Math.exp(-(((y + 0.43 - side ** 2 * 0.9) / 0.026) ** 2)) : 0
      const nose = bump(x, y, 0, -0.03, 0.055, 0.17) * 0.75 + bump(x, y, 0, -0.17, 0.1, 0.055)
      const nostril = bump(side, y, 0.05, -0.235, 0.03, 0.018)
      lift = 0.12 * nose + 0.045 * bump(side, y, 0.35, 0.04, 0.17, 0.085) - 0.03 * slit + 0.018 * brow - 0.03 * mouth
        + 0.026 * (bump(x, y, 0, -0.39, 0.12, 0.028) + bump(x, y, 0, -0.475, 0.1, 0.032)) + 0.035 * bump(side, y, 0.4, -0.28, 0.24, 0.2) + 0.04 * bump(x, y, 0, -0.68, 0.2, 0.12)
      dark = Math.max(slit * 0.86, mouth * 0.8, nostril * 0.7, 0.3 * brow)
    }
    const swell = 1 + lift + 0.006 * relief(x * 9 + z * 5, y * 9)
    position.setXYZ(i, x * swell, y * swell, z * swell)
    const tone = (0.92 + 0.1 * relief(x * 5, y * 5 + z * 4)) * (1 - dark)
    colors.push(tone, tone, tone * 0.98)
  }
  head.computeVertexNormals()
  head.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return head
}

interface JizoStuff {
  stone: MeshStandardNodeMaterial
  /** 彫った頭。作るのに時間がかかるので、6体で使い回す */
  face: BufferGeometry
  cloth: Material
  snow: Brush
}

/** 石像1体。原点は台座の下、正面は +Z。頭は別にして、首（neck）から回せる。 */
function addJizo(parent: Group, { stone, face, cloth, snow }: JizoStuff, seed: number, { bib, snowy }: { bib: boolean; snowy: boolean }): Group {
  const random = createRandom(170 + seed)
  const rock = (geometry: BufferGeometry, at: Vec3 = [0, 0, 0], rotation?: Vec3, target = parent): void => {
    addMesh(target, projectUv(tinted(geometry, (x, y, z) => new Color().setScalar(0.94 + 0.09 * relief(x * 11 + seed, y * 9 + z * 6) - 0.2 * smooth(0.16, 0, y))), 0.7), stone, at, rotation)
  }
  // 蓮の花びらを2段に並べた台座
  rock(turned([[0.2, 0], [0.2, 0.05], [0.165, 0.065], [0.17, 0.12], [0.145, 0.135]], 32))
  for (const [count, y, r, lean] of [[14, 0.082, 0.17, 0.5], [14, 0.112, 0.155, 0.2]] as const) {
    for (let i = 0; i < count; i++) {
      const a = ((i + (y > 0.1 ? 0.5 : 0)) / count) * Math.PI * 2
      rock(new SphereGeometry(1, 10, 8).scale(0.036, 0.034, 0.016).rotateX(lean).rotateY(a), [Math.sin(a) * r, y, Math.cos(a) * r])
    }
  }
  // 裾へ広がる衣。縦に、ゆるい襞が走る
  const robe = sheet(64, 26, [1, 1], 1, (u, v) => {
    const a = -u * Math.PI * 2
    const y = 0.135 + v * 0.43
    const profile = 0.146 - 0.012 * v + 0.012 * Math.sin(v * 3) - 0.082 * smooth(0.72, 1, v) - 0.02 * smooth(0.12, 0, v)
    const fold = 0.0045 * Math.sin(a * 13 + Math.sin(v * 4)) * (1 - smooth(0.55, 0.85, v))
    return [Math.sin(-a) * (profile + fold), y, Math.cos(-a) * (profile * 0.86 + fold)]
  })
  rock(robe)
  for (const s of [-1, 1]) {
    // 垂れた袖と、胸の前で合わせた手
    rock(loft([
      { center: [s * 0.062, 0.525, 0], rx: 0.016, rz: 0.018 }, { center: [s * 0.1, 0.5, 0.004], rx: 0.034, rz: 0.036 }, { center: [s * 0.136, 0.435, 0.024], rx: 0.044, rz: 0.045 },
      { center: [s * 0.118, 0.345, 0.075], rx: 0.044, rz: 0.044 }, { center: [s * 0.06, 0.335, 0.132], rx: 0.036, rz: 0.03 }, { center: [s * 0.02, 0.365, 0.148], rx: 0.022, rz: 0.018 },
    ], 0.4, 0.002, 20))
    rock(new SphereGeometry(1, 14, 10).scale(0.012, 0.043, 0.018).rotateX(-0.2), [s * 0.0105, 0.404, 0.155])
  }
  const neck = new Group()
  neck.position.set(0, 0.575, 0)
  parent.add(neck)
  rock(turned([[0.056, -0.04], [0.05, 0], [0.056, 0.03]], 24), [0, 0, 0], undefined, neck)
  addMesh(neck, face.clone(), stone, [0, 0.115, 0.004])
  // 肩へ届きそうな、長い耳たぶ
  for (const s of [-1, 1]) rock(new SphereGeometry(1, 14, 12).scale(0.011, 0.046, 0.022).rotateZ(s * 0.08), [s * 0.106, 0.095, -0.004], undefined, neck)
  if (bib) {
    // 首に結んだ前掛け。裾へ向かって襞が広がる
    addMesh(parent, sheet(30, 12, [0.34, 0.2], 0.12, (u, v) => {
      const a = (u - 0.5) * 2.5
      const w = 1 - v
      const r = 0.078 + 0.105 * smooth(0, 0.6, w) + 0.006 * w * Math.sin(u * 30 + seed)
      return [Math.sin(a) * r * 1.02, 0.372 + v * 0.19 + 0.012 * w * Math.cos(a * 2 + seed), Math.cos(a) * r * 0.98 + 0.004]
    }), cloth)
    addMesh(parent, new TorusGeometry(0.068, 0.0095, 8, 36), cloth, [0, 0.566, 0.003], [Math.PI / 2 - 0.12, 0, 0])
    for (const s of [-1, 1]) addMesh(parent, pipe([[0, 0.56, -0.068], [s * 0.03, 0.545, -0.09], [s * 0.045, 0.5, -0.1]], 0.006, 10, 6), cloth)
  }
  if (snowy) {
    // 肩・合わせた手・台座に載った雪
    for (const s of [-1, 1]) snow(parent, new SphereGeometry(1, 18, 10).scale(0.052, 0.022, 0.05), SNOW, [s * 0.098, 0.553, -0.012], [0, 0, -s * 0.5])
    for (let i = 0; i < 9; i++) {
      const a = 0.7 + (i / 9) * 5 + random() * 0.3
      snow(parent, new SphereGeometry(1, 12, 8).scale(0.055, 0.018 + random() * 0.014, 0.034), SNOW, [Math.sin(a) * 0.172, 0.128, Math.cos(a) * 0.165], [0, a, 0])
    }
  }
  return neck
}

/** 菅で編んだ笠。原点は、頭の載る輪の高さ。頂から骨が放射状に走り、菅を横に縫い留める。 */
export function createStrawHat(seed: number, snowy: boolean): Group {
  const hat = new Group()
  const random = createRandom(180 + seed)
  const [wide, tall] = [0.225, 0.135]
  const straw = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.82, side: DoubleSide })
  const tones = Array.from({ length: 160 }, () => 0.78 + random() * 0.34)
  // 頂は丸く、縁へ向かって、わずかに反る
  const at = (r: number): number => tall * (1 - r ** 1.18) + 0.006 * r ** 6
  const weave = sheet(160, 34, [1, 1], 1, (u, v) => {
    const a = -u * Math.PI * 2
    const r = 0.004 + (1 - v) * 0.996
    const rib = 0.0011 * Math.abs(Math.sin(a * 80)) + 0.0016 * Math.max(0, Math.sin(r * 74)) ** 6
    return [Math.sin(-a) * r * wide, at(r) + rib, Math.cos(-a) * r * wide]
  })
  const base = new Color(0xc2a05c)
  const cone = new Mesh(tinted(weave, (x, _y, z) => {
    const blade = tones[Math.floor(((Math.atan2(x, z) / (Math.PI * 2) + 1) % 1) * 160) % 160]
    const r = Math.hypot(x, z) / wide
    return base.clone().multiplyScalar(blade * (0.86 + 0.14 * r) * (Math.sin(r * 74) > 0.86 ? 0.66 : 1))
  }), straw)
  cone.castShadow = true
  cone.receiveShadow = true
  hat.add(cone)
  const matte = brush(0.8)
  matte(hat, new TorusGeometry(wide, 0.0055, 8, 80).rotateX(Math.PI / 2), 0x9a7a42, [0, at(1), 0])
  // 裏に張った竹の骨と、頭の載る輪
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    matte(hat, pipe([[Math.sin(a) * wide * 0.98, at(0.98) - 0.004, Math.cos(a) * wide * 0.98], [Math.sin(a) * wide * 0.5, at(0.5) - 0.005, Math.cos(a) * wide * 0.5], [0, at(0) - 0.006, 0]], 0.0028, 10, 5), 0xa98c54)
  }
  matte(hat, new TorusGeometry(0.098, 0.007, 8, 40).rotateX(Math.PI / 2), 0x8a6c3a, [0, 0.012, 0])
  if (snowy) {
    // 片側へ寄って積もった雪
    matte(hat, sheet(48, 14, [1, 1], 1, (u, v) => {
      const a = -u * Math.PI * 2
      const r = (1 - v) * (0.74 + 0.13 * relief(Math.cos(a) * 1.7 + seed, Math.sin(a) * 1.7))
      const thick = 0.026 * Math.sqrt(Math.max(0, 1 - (r / 0.84) ** 2)) + 0.002
      return [Math.sin(-a) * r * wide, at(r) + thick, Math.cos(-a) * r * wide]
    }), SNOW)
  }
  return hat
}

/** 顎へ回して結んだ、笠の紐。座標は、首の付け根が原点。 */
function addChinCord(neck: Group): void {
  const cord = brush(0.85)
  for (const s of [-1, 1]) cord(neck, pipe([[s * 0.108, 0.19, 0.01], [s * 0.113, 0.09, 0.03], [s * 0.074, 0.005, 0.076], [0, -0.022, 0.1]], 0.0042, 20, 6), 0xb23a30)
  for (const s of [-1, 1]) cord(neck, pipe([[0, -0.022, 0.1], [s * 0.02, -0.032, 0.112], [s * 0.026, -0.07, 0.116]], 0.004, 10, 6), 0xb23a30)
}

const createStuff = (library: SurfaceLibrary): JizoStuff => {
  const stone = library.material('granite', 0xa8a8a2).clone()
  stone.vertexColors = true
  stone.color.setRGB(1.02, 1.01, 0.96)
  return { stone, face: projectUv(carveFace().scale(0.108, 0.125, 0.108), 0.7), cloth: library.material('cloth', 0xa81f24), snow: brush(0.88) }
}

/** 道ばたに並ぶ6体の地蔵。どれも、赤い前掛けと、編んだばかりの笠を着けている。 */
export function createJizoRow(library: SurfaceLibrary): Group {
  const object = new Group()
  const stuff = createStuff(library)
  const block = library.material('concrete', 0xd8d6cc)
  JIZO.places.forEach((x, i) => {
    const figure = new Group()
    figure.position.set(x, JIZO.step, 0)
    // 1体ずつ、わずかに背丈と傾きが違う
    figure.rotation.set(0, [0.05, -0.03, 0.02, -0.05, 0.03, -0.02][i], [0.012, -0.01, 0.006, -0.014, 0.01, 0][i])
    figure.scale.setScalar([1, 1.03, 0.98, 1.02, 0.97, 1.01][i])
    const neck = addJizo(figure, stuff, i, { bib: true, snowy: true })
    const hat = createStrawHat(i, true)
    hat.position.set(0, 0.188, 0)
    hat.rotation.set(0.1, i * 1.3, [0.03, -0.04, 0.05, 0.02, -0.03, 0.04][i])
    neck.add(hat)
    addChinCord(neck)
    object.add(figure)
  })
  // 6体の載る石段。継ぎ目があり、縁に雪が残る
  for (let i = 0; i < 4; i++) addMesh(object, projectUv(roundedBox([1.09, JIZO.step, 0.78], 0.012), 1.1), block, [-1.65 + i * 1.1, JIZO.step / 2, -0.05])
  const drift = createRelief(162)
  stuff.snow(object, sheet(90, 10, [1, 1], 1, (u, v) => {
    const x = (u - 0.5) * 4.5
    const z = -0.05 + 0.06 * drift(x * 3, 1) - v * 0.5
    const thick = 0.05 * smooth(0, 0.25, v) * (0.8 + 0.4 * drift(x * 2.2, v * 3))
    return [x, JIZO.step + thick, z]
  }), SNOW)
  return object
}

export interface LivingJizo {
  /** 原点は足元。正面は +Z */
  object: Group
  target: Group
  /** turn は首の向き（ラジアン）、open は目の開き（0〜1） */
  setPose(pose: { turn: number; open: number }): void
}

/** ANM-36: 6体に混じって立つ、もう1体。笠も前掛けもなく、雪も積もらない。首が回り、目が開く。 */
export function createLivingJizo(library: SurfaceLibrary): LivingJizo {
  const object = new Group()
  const target = new Group()
  const stuff = createStuff(library)
  // 溶けた雪で、石が濡れて黒ずむ
  stuff.stone.color.setRGB(0.42, 0.42, 0.4)
  stuff.stone.roughness = 0.62
  const neck = addJizo(target, stuff, 9, { bib: false, snowy: false })
  neck.removeFromParent()
  mergeStatic(target)
  const wet = brush(0.18, 0, true)
  const eyes = [-1, 1].map((s) => {
    const eye = new Group()
    wet(eye, new SphereGeometry(1, 20, 14).scale(0.0215, 0.0125, 0.012), 0xb9b2a2)
    wet(eye, new CylinderGeometry(0.0085, 0.0085, 0.003, 20).rotateX(Math.PI / 2), 0x0a0808, [-s * 0.003, 0, 0.0112])
    eye.position.set(s * 0.0385, 0.117, 0.1)
    eye.rotation.y = s * 0.33
    mergeStatic(eye)
    neck.add(markDynamic(eye))
    return eye
  })
  mergeStatic(neck)
  target.add(markDynamic(neck))
  object.add(target)
  markDynamic(object)
  return {
    object,
    target,
    setPose({ turn, open }) {
      neck.rotation.set(0.05 * open, turn, 0.1 * Math.sin(turn))
      for (const eye of eyes) eye.scale.set(1, Math.max(0.001, open), Math.max(0.001, 0.4 + 0.6 * open))
    },
  }
}

/** 雪の積もった、かやぶきの民家。正面は +Z、原点は正面下端の中央。 */
export function createSnowyFarmhouse(library: SurfaceLibrary): Group {
  const house = new Group()
  const [wood, plaster] = [library.material('wood', 0x5a4230), library.material('plaster', 0xb8b0a0)]
  const [width, depth, wall] = [8.4, 6, 2.3]
  addMesh(house, worldBox(width, wall, depth, 2), plaster, [0, wall / 2, -depth / 2])
  for (let i = 0; i <= 6; i++) addMesh(house, worldBox(0.15, wall, 0.12, 1), wood, [-width / 2 + (i * width) / 6, wall / 2, 0.02])
  for (const y of [0.12, 1.85, wall]) addMesh(house, worldBox(width, 0.13, 0.12, 1), wood, [0, y, 0.03])
  const matte = brush(0.92)
  // 灯のともった障子
  const paper = new MeshStandardNodeMaterial({ color: 0x4a4238, emissive: 0xffc27a, emissiveIntensity: 0.5, roughness: 0.9 })
  for (const x of [-2.1, -0.7]) {
    addMesh(house, worldBox(1.24, 1.55, 0.03), paper, [x, 1.0, 0.03])
    for (let k = 1; k < 5; k++) addMesh(house, worldBox(1.24, 0.03, 0.02), wood, [x, 0.25 + k * 0.31, 0.055])
    for (let k = 1; k < 4; k++) addMesh(house, worldBox(0.03, 1.55, 0.02), wood, [x - 0.62 + k * 0.31, 1.0, 0.055])
  }
  // 厚い屋根と、その上の雪
  const roof = (grow: number, low: number, high: number, tone: number, seed: number): void => {
    const rough = createRelief(seed)
    matte(house, sheet(60, 18, [1, 1], 1, (u, v) => {
      const a = -u * Math.PI * 2
      const [c, s] = [Math.cos(-a), Math.sin(-a)]
      const corner = (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** (-1 / 5)
      const w = 1 - v ** 1.25
      const hold = 0.34 * Math.sin(Math.min(1, v * 6) * Math.PI * 0.5)
      const [rx, rz] = [(width / 2 + grow) * w + 1.7 * (1 - w), (depth / 2 + grow) * w]
      return [s * corner * rx, low + hold + (high - low - 0.34) * v + 0.07 * rough(s * 5, c * 5 + v * 6), -depth / 2 + c * corner * rz]
    }), tone)
  }
  roof(0.85, wall - 0.35, 5.5, 0x6a5a44, 163)
  roof(0.8, wall - 0.12, 5.85, SNOW, 164)
  return house
}

/** 集落の名を彫った、古い道しるべの石。 */
export function createStonePost(library: SurfaceLibrary, face: Material): Group {
  const post = new Group()
  addMesh(post, projectUv(roundedBox([0.24, 1.05, 0.2], 0.03), 0.8), library.material('granite', 0x8f8f88), [0, 0.5, 0])
  addMesh(post, roundedBox([0.17, 0.72, 0.004], 0.001), face, [0, 0.56, 0.101])
  brush(0.88)(post, new SphereGeometry(1, 24, 12).scale(0.15, 0.06, 0.13), SNOW, [0, 1.04, 0])
  return post
}
