import { type BufferGeometry, Color, CylinderGeometry, DodecahedronGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, clamp01, type Cut, glow, mergeStatic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { createCordon } from './convenienceStore.ts'
import { createLettering } from './goods.ts'
import { createGrassTufts, createStraw } from './park.ts'
import { createPedestrian } from './people.ts'
import { brush, tinted } from './props.ts'

/** NRM-44: 行方の分からない少女を捜す、杉の森。ANM-96 の、カメラに貼りつく神も、ここの寸法に合わせて動く。 */

const relief = createRelief(1101)

/** 祠のある空き地の寸法（m）。Z は、鳥居と祠の位置 */
export const SHRINE = { gate: -3.1, hall: -5.2 } as const

/** 森の地面の高さ（m）。人の歩く手前は、ほぼ平ら */
export const forestLevel = (x: number, z: number): number =>
  0.1 * relief(x * 0.45, z * 0.45) + 0.035 * relief(x * 1.7, z * 1.7) + 0.02 * Math.max(-z - 7, 0) + 0.035 * Math.max(Math.abs(x) - 3.5, 0)

/** ANM-96: 神の貼りついた映像が映り始めてからの秒数。捜索の映像に替わった瞬間には、もう貼りついている */
export const clingSeconds = (cut: Cut, effectSeconds: number): number => Math.min(cut.seconds, effectSeconds)

export interface Trunk {
  x: number
  z: number
  r: number
}

/** 先の垂れた、杉の枝先。下の面が暗い */
function cedarSpray(random: () => number, long: number): BufferGeometry {
  const parts: BufferGeometry[] = []
  const twigs = 9
  for (let i = 0; i < twigs; i++) {
    const at = 0.18 + (i / twigs) * 0.82
    for (const s of [-1, 1]) {
      const reach = long * (0.5 - 0.36 * at) * (0.7 + random() * 0.5)
      const [turn, sink] = [0.5 + random() * 0.5, 0.3 + random() * 0.45]
      parts.push(sheet(3, 1, [1, 1], 1, (u, v) => {
        const wide = (v - 0.5) * 0.085 * long * (1 - u * 0.75)
        return [at * long * 0.86 + u * reach * Math.cos(turn) + wide * 0.8, -0.24 * long * at ** 2 - u * u * reach * sink + (u - 0.5) * 0.02, s * u * reach * Math.sin(turn) + wide]
      }))
    }
  }
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}

/** 杉林の一角。clear に入る所には、幹も下草も置かない。fixed は、帯や目印を結ぶ、場所の決まった幹。 */
export function createGrove(library: SurfaceLibrary, seed: number, clear: (x: number, z: number) => boolean, fixed: readonly Trunk[]): Group {
  const grove = new Group()
  const random = createRandom(seed)
  const [earth, needles, moss, dark] = [new Color(0x4a3c2c), new Color(0x7c5a38), new Color(0x4c5a30), new Color(0x2a241c)]
  const ground = sheet(130, 130, [1, 1], 1, (u, v) => {
    const t = u * 2 - 1
    const [x, z] = [Math.sign(t) * (Math.abs(t) * 8 + Math.abs(t) ** 3 * 30), 9 - (v * 0.45 + v ** 2 * 0.55) * 62]
    return [x, forestLevel(x, z), z]
  })
  const matte = brush(1)
  matte(grove, ground, (x, _y, z) =>
    earth.clone()
      .lerp(needles, clamp01(0.5 + 0.8 * relief(x * 1.4 + seed, z * 1.4)))
      .lerp(moss, clamp01(relief(x * 0.6 + 40, z * 0.6 + seed) * 1.5 - 0.1))
      .lerp(dark, clamp01(relief(x * 5, z * 5 + 9) * 0.6))
      .multiplyScalar(0.85 + 0.3 * relief(x * 9, z * 9)),
  ).castShadow = false
  // 落ちた枯れ葉と枝
  addMesh(grove, createStraw(1500, [7, 9], seed), new MeshStandardNodeMaterial({ color: 0x7a5534, roughness: 1, side: DoubleSide }), [0, 0.05, -1.5]).castShadow = false

  // まっすぐ伸びた杉の幹。遠いほど細かさを落とす
  const trunks: Trunk[] = [...fixed]
  for (let tries = 0; tries < 1400 && trunks.length < 130; tries++) {
    const z = 4.5 - random() ** 0.75 * 48
    const [x, r] = [(random() - 0.5) * (13 + -z * 1.25), 0.13 + random() ** 1.6 * 0.2]
    if (clear(x, z) || trunks.some((other) => Math.hypot(other.x - x, other.z - z) < 1.25 + r)) continue
    trunks.push({ x, z, r })
  }
  const bark = library.material('bark', 0x9a8068)
  const spray = [0, 1, 2].map(() => cedarSpray(random, 1))
  const [places, matrix, turn, tilt, size] = [[[], [], []] as Matrix4[][], new Matrix4(), new Matrix4(), new Matrix4(), new Matrix4()]
  for (const { x, z, r } of trunks) {
    const near = z > -14
    const [lean, tall] = [(random() - 0.5) * 0.5, 17]
    const foot = forestLevel(x, z) - 0.1
    const flare = [[0, 1.9], [0.12, 1.45], [0.4, 1.14], [1.4, 1], [tall, 0.42]] as const
    addMesh(grove, sheet(near ? 18 : 9, 12, [r * 6.28, tall], 1, (u, v) => {
      const h = v ** 2 * tall
      const i = Math.max(flare.findIndex(([y]) => y >= h), 1)
      const [[y0, k0], [y1, k1]] = [flare[i - 1], flare[i]]
      const a = -u * Math.PI * 2
      // 根元は、根の張り出しで波打つ
      const rib = 1 + (near ? 0.13 * Math.max(1 - h, 0) * Math.cos(a * 5 + x * 9) + 0.025 * Math.cos(a * 11 + z) : 0)
      const wide = r * (k0 + ((k1 - k0) * (h - y0)) / (y1 - y0)) * rib
      return [x + lean * (h / tall) ** 2 + Math.cos(a) * wide, foot + h, z + Math.sin(a) * wide]
    }), bark)
    // 枯れて折れた下枝
    if (near) for (let k = 0; k < 7; k++) {
      const [h, a, long] = [1.7 + random() * 3.4, random() * 6.28, 0.15 + random() ** 2 * 0.8]
      matte(grove, new CylinderGeometry(0.004, 0.012 + long * 0.006, long, 5).translate(0, long / 2, 0), 0x5c5044, [x + Math.cos(a) * r * 0.95, foot + h, z + Math.sin(a) * r * 0.95], [Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25])
    }
    // 上のほうの、葉の付いた枝
    for (let k = 0; k < (near ? 13 : 9); k++) {
      const [h, long] = [(near ? 3.9 : 3.2) + random() ** 1.3 * 7, 0.9 + random() * 1.3]
      size.makeScale(long, long, long)
      tilt.makeRotationZ(-0.1 - random() * 0.4)
      turn.makeRotationY(random() * 6.28)
      matrix.makeTranslation(x, foot + h, z).multiply(turn).multiply(tilt).multiply(size)
      places[k % 3].push(matrix.clone())
    }
  }
  const leaf = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.95, side: DoubleSide })
  const tone = new Color(0x3a4a2c)
  for (const [i, shape] of spray.entries()) {
    const boughs = new InstancedMesh(tinted(shape, (x, y, z) => tone.clone().multiplyScalar(0.75 + 0.45 * x + 0.25 * relief(x * 9, z * 9 + y * 5))), leaf, places[i].length)
    places[i].forEach((at, k) => boughs.setMatrixAt(k, at))
    boughs.castShadow = false
    grove.add(boughs)
  }

  // 下草の笹と、苔の付いた石・倒木
  const free = (count: number, spread: number): Vec3[] => {
    const spots: Vec3[] = []
    for (let i = 0; i < count * 4 && spots.length < count; i++) {
      const [x, z] = [(random() - 0.5) * spread, 3.6 - random() * 17]
      if (!clear(x * 1.25, z)) spots.push([x, forestLevel(x, z), z])
    }
    return spots
  }
  const [bamboo, fern] = [new MeshStandardNodeMaterial({ color: 0x55683a, roughness: 0.8, side: DoubleSide }), new MeshStandardNodeMaterial({ color: 0x6a6a3c, roughness: 0.9, side: DoubleSide })]
  addMesh(grove, createGrassTufts(free(150, 17), 17, 0.52, seed + 3), bamboo).castShadow = false
  addMesh(grove, createGrassTufts(free(130, 14), 13, 0.24, seed + 4), fern).castShadow = false
  for (const [i, [x, y, z]] of free(26, 14).entries()) {
    const r = 0.07 + random() ** 3 * 0.32
    const stone = new Color(0x6a6a60)
    matte(grove, new DodecahedronGeometry(r, 2).scale(1.2, 0.7, 1), (_x, up) => stone.clone().lerp(moss, clamp01(0.4 + up / r)), [x, y + r * 0.2, z], [0.2, i, 0.1])
  }
  mergeStatic(grove)
  return grove
}

export interface SearcherLook {
  /** 背中の文字。警察か消防 */
  team: '警　察' | '消　防'
  coat: number
  vest: number
  helmet: number
  /** 歩みの位相と、棒で突く向き（左右） */
  walk: number
  probe: number
}

/** 茂みを棒で確かめながら歩く捜索隊員。正面は +Z で、原点は足元。 */
export function createSearcher(library: SurfaceLibrary, { team, coat, vest, helmet, walk, probe }: SearcherLook): Group {
  const { object, setWalk, raise, turnHead } = createPedestrian(library, { coat, umbrella: false, detail: 48 })
  setWalk(walk)
  // 右手で棒を突き、左手で懐中電灯を持つ
  raise(1, [-0.62, 0, 0.16 * probe], -0.5)
  raise(0, [-0.42, 0, -0.1], -1.05)
  turnHead(0.22 * probe)
  object.traverse((part) => {
    if (part instanceof Mesh && part.material instanceof MeshStandardNodeMaterial && part.material.color.getHex() === 0xb98468) part.material.color.set(0x8c8878)
  })
  const [shell, matte] = [brush(0.35), brush(0.9)]
  shell(object, turned([[0.134, 0], [0.138, 0.03], [0.128, 0.085], [0.1, 0.13], [0.055, 0.153], [0, 0.159]], 28).scale(1, 1, 1.14), helmet, [0, 1.652, 0])
  shell(object, new CylinderGeometry(0.141, 0.146, 0.012, 28, 1).scale(1, 1, 1.16), helmet, [0, 1.655, 0.006])
  // 反射する帯の付いたベストと、背中の文字
  matte(object, roundedBox([0.4, 0.5, 0.285], 0.085), vest, [0, 1.17, -0.006])
  for (const y of [1.05, 1.31]) shell(object, roundedBox([0.406, 0.032, 0.291], 0.02), 0xb4b8b0, [0, y, -0.006])
  addMesh(object, new PlaneGeometry(0.25, 0.085), new MeshStandardNodeMaterial({ map: createLettering([0.25, 0.085], '#20262c', '#b8bcb8', [team]), roughness: 0.7 }), [0, 1.18, -0.1515], [0, Math.PI, 0])
  // 長靴と、腰の道具
  for (const s of [-1, 1]) matte(object, roundedBox([0.075, 0.1, 0.05], 0.012), 0x1a1c1e, [s * 0.14, 0.94, -0.13])
  matte(object, roundedBox([0.35, 0.04, 0.25], 0.018), 0x141618, [0, 0.965, -0.004])
  shell(object, new CylinderGeometry(0.0125, 0.0125, 1.65, 10), 0x8c7444, [0.25 + 0.1 * probe, 0.74, 0.62], [0.3, 0, -0.12 * probe])
  shell(object, new CylinderGeometry(0.021, 0.018, 0.15, 14), 0x1c1e20, [-0.205, 1.08, 0.36], [1.5, 0, 0])
  addMesh(object, new CylinderGeometry(0.0185, 0.0185, 0.004, 14), glow(0xfff2d4, 3), [-0.205, 1.075, 0.437], [1.5, 0, 0])
  mergeStatic(object)
  return object
}

/** 風雨で色の抜けた木の鳥居と、苔むした小さな祠。原点は鳥居の真下で、祠は奥（-Z）にある。 */
export function createForestShrine(library: SurfaceLibrary): Group {
  const shrine = new Group()
  const matte = brush(0.95)
  const [red, bare, moss] = [new Color(0x7c3a28), new Color(0x7a6c5c), new Color(0x56643a)]
  // 塗りの剥げた柱。下と上の面ほど、木の地肌が出ている
  const worn = (x: number, y: number, z: number): Color => red.clone().lerp(bare, clamp01(0.45 + 1.3 * relief(x * 6 + z * 3, y * 1.6) + 0.5 * clamp01(0.4 - y))).multiplyScalar(0.8 + 0.3 * relief(x * 14 + z * 14, y * 5))
  const post = (x: number, lean: number): void => {
    matte(shrine, new CylinderGeometry(0.062, 0.078, 2.05, 18, 12), worn, [x + lean * 0.5, 0.98, 0], [0.012, 0, -lean * 0.5])
    matte(shrine, new CylinderGeometry(0.12, 0.15, 0.2, 16), 0x5e5e54, [x, 0.02, 0])
  }
  post(-0.72, 0.05)
  post(0.72, -0.04)
  matte(shrine, worldBox(1.86, 0.1, 0.075), worn, [0.01, 1.62, 0], [0, 0, 0.012])
  matte(shrine, sheet(28, 1, [1, 1], 1, (u, v) => [(u - 0.5) * 2.34, 2.02 + 0.09 * (u * 2 - 1) ** 2 + v * 0.13, 0.075]), worn)
  matte(shrine, sheet(28, 1, [1, 1], 1, (u, v) => [(0.5 - u) * 2.34, 2.02 + 0.09 * (u * 2 - 1) ** 2 + v * 0.13, -0.075]), worn)
  matte(shrine, sheet(28, 2, [1, 1], 1, (u, v) => [(u - 0.5) * 2.42, 2.155 + 0.095 * (u * 2 - 1) ** 2 + 0.02 * Math.sin(v * Math.PI), 0.11 - v * 0.22]), (x, y, z) => moss.clone().lerp(bare, clamp01(0.5 + relief(x * 5, z * 9 + y))))
  // 垂れたしめ縄と、紙垂
  const rope = (u: number): Vec3 => [(u - 0.5) * 1.36, 1.5 - 0.16 * (1 - (u * 2 - 1) ** 2), 0.07]
  for (const phase of [0, Math.PI]) {
    matte(shrine, pipe(Array.from({ length: 60 }, (_, i): Vec3 => {
      const [x, y, z] = rope(i / 59)
      return [x, y + 0.013 * Math.cos(i * 0.9 + phase), z + 0.013 * Math.sin(i * 0.9 + phase)]
    }), 0.0155, 120, 7), 0x8c7c54)
  }
  const paper = new MeshStandardNodeMaterial({ color: 0xa8a69a, roughness: 0.9, side: DoubleSide })
  for (const u of [0.2, 0.4, 0.6, 0.8]) {
    const [x, y, z] = rope(u)
    for (let k = 0; k < 4; k++) addMesh(shrine, new PlaneGeometry(0.052, 0.062), paper, [x + (k % 2 ? 0.026 : -0.012) + k * 0.006, y - 0.045 - k * 0.052, z + 0.012 + k * 0.004], [0.1, 0.25 * (k % 2 ? 1 : -1), 0.08])
  }

  // 祠。石積みの台・板の壁・格子の扉・苔の乗った屋根
  const hall = new Group()
  hall.position.set(0.04, 0, SHRINE.hall - SHRINE.gate)
  const rock = library.material('granite', 0x8a8c80)
  addMesh(hall, worldBox(1.3, 0.34, 1.05, 0.8), rock, [0, 0.13, 0])
  addMesh(hall, worldBox(1, 0.2, 0.8, 0.8), rock, [0, 0.39, 0])
  addMesh(hall, worldBox(0.6, 0.16, 0.34, 0.8), rock, [0, 0.06, 0.66])
  const plank = library.material('wood', 0x6c6052)
  for (const [x, z, w, d] of [[0, -0.26, 0.74, 0.03], [-0.36, 0, 0.03, 0.54], [0.36, 0, 0.03, 0.54]] as const) addMesh(hall, worldBox(w, 0.72, d, 0.6), plank, [x, 0.86, z])
  for (const s of [-1, 1]) addMesh(hall, worldBox(0.06, 0.78, 0.06, 0.6), plank, [s * 0.36, 0.88, 0.28])
  addMesh(hall, worldBox(0.72, 0.74, 0.02), new MeshStandardNodeMaterial({ color: 0x0a0908, roughness: 1 }), [0, 0.86, 0.18])
  // 格子戸。片側だけ、少し開いている
  for (const [s, open] of [[-1, 0], [1, -0.5]] as const) {
    const door = new Group()
    for (let i = 0; i <= 4; i++) matte(door, worldBox(0.014, 0.64, 0.014), 0x5a4c3c, [-s * (0.02 + i * 0.072), 0, 0])
    for (let i = 0; i <= 5; i++) matte(door, worldBox(0.31, 0.014, 0.012), 0x54483a, [-s * 0.165, -0.31 + i * 0.124, 0.002])
    door.position.set(s * 0.33, 0.85, 0.27)
    door.rotation.y = open
    hall.add(door)
  }
  for (const s of [-1, 1]) {
    matte(hall, sheet(20, 14, [1, 1], 1, (u, v) => {
      const out = u * 0.72
      return [s * out, 1.56 - out * 0.62 + 0.13 * u * u, (s > 0 ? 0.5 - v : v - 0.5) * 1.16]
    }), (x, _y, z) => moss.clone().lerp(bare, clamp01(0.35 + 1.2 * relief(x * 5 + 9, z * 5))).multiplyScalar(0.7 + 0.25 * Math.abs(Math.sin(z * 24))))
    matte(hall, sheet(16, 1, [1, 1], 1, (u, v) => [s * u * 0.72, 1.56 - u * 0.72 * 0.62 + 0.13 * u * u - v * 0.055, 0.58]), 0x5c5044).material = twoSided
  }
  matte(hall, worldBox(0.12, 0.09, 1.24), 0x6a6250, [0, 1.58, 0])
  matte(hall, sheet(2, 1, [1, 1], 1, (u, v) => [(u - 0.5) * 0.74 * (1 - v), 1.2 + v * 0.32, 0.26]), 0x4c4236)
  // 供え物の湯呑みと、枯れた榊
  for (const x of [-0.16, 0.16]) brush(0.4)(hall, turned([[0, 0], [0.026, 0.001], [0.032, 0.05], [0.028, 0.05], [0, 0.044]], 20), 0x9a9a8e, [x, 0.49, 0.36])
  for (let i = 0; i < 9; i++) matte(hall, new SphereGeometry(1, 6, 4).scale(0.026, 0.006, 0.013), 0x5a4c2c, [0.27 + Math.cos(i * 2.4) * 0.03, 0.56 + i * 0.016, 0.36 + Math.sin(i * 2.4) * 0.03], [i, i * 2, i * 0.7])
  shrine.add(hall)
  mergeStatic(shrine)
  return shrine
}

const twoSided = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.95, side: DoubleSide })

/** 木から木へ張った規制の帯と、足跡のそばの番号札。 */
export function createSearchMarks(tape: readonly Vec3[], markers: readonly Vec3[]): Group {
  const marks = new Group()
  marks.add(createCordon(tape))
  for (const [i, [x, y, z]] of markers.entries()) {
    const card = new Group()
    const face = new MeshStandardNodeMaterial({ map: createPicture(128, 128, i, (ctx, w, h) => {
      ctx.fillStyle = '#a8861c'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#16140c'
      ctx.font = '900 104px "Noto Sans JP", "Yu Gothic", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(`${i + 1}`, w / 2, h * 0.54)
    }), roughness: 0.6, side: DoubleSide })
    for (const s of [-1, 1]) addMesh(card, new PlaneGeometry(0.11, 0.12), face, [0, 0.055, s * 0.024], [-s * 0.4, s > 0 ? 0 : Math.PI, 0])
    card.position.set(x, y, z)
    card.rotation.y = 0.3 - i * 0.2
    marks.add(card)
  }
  return marks
}

/** 切り株に巻いた、捜索の目印のテープ。原点は幹の中心 */
export function createTreeRibbon(r: number): Group {
  const ribbon = new Group()
  brush(0.6)(ribbon, new CylinderGeometry(r, r, 0.045, 28, 1, true), 0xb04a6c)
  brush(0.6)(ribbon, new TorusGeometry(0.02, 0.006, 6, 14), 0xb04a6c, [0, 0, r + 0.01])
  for (const s of [-1, 1]) brush(0.6)(ribbon, roundedBox([0.026, 0.19, 0.003], 0.001), 0xb04a6c, [s * 0.016, -0.1, r + 0.014], [0.05, 0, s * 0.12])
  return ribbon
}
