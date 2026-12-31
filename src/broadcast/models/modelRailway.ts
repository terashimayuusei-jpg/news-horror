import { BufferGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry, Vector3 } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createRelief, pipe, roundedBox, sheet } from '../../scene/shapes.ts'
import { addMesh, glow, markDynamic, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createFacade, createRandom } from '../textures.ts'
import { brush, tinted } from './props.ts'

/** 模型の寸法（m）。台の上面が y = 0 */
export const LAYOUT = {
  wide: 5.6,
  deep: 3.2,
  /** 車両の長さ・幅・高さと、連結の間隔 */
  car: [0.24, 0.036, 0.046],
  coupling: 0.252,
  /** 踏切の X（手前の線路の上）と、鉄橋の渡る川の X */
  crossing: 0.62,
  river: 1.75,
} as const

/** 線路の輪。外側は山を抜け、内側は町を回る */
const LOOPS: readonly (readonly Vec3[])[] = [
  [[-2.3, 0, 1.18], [-0.8, 0, 1.24], [0.8, 0, 1.24], [2.2, 0, 1.16], [2.56, 0, 0.6], [2.5, 0, -0.5], [2.1, 0, -1.16], [0.7, 0, -1.26], [-0.9, 0, -1.22], [-2.1, 0, -1.12], [-2.56, 0, -0.4], [-2.6, 0, 0.6]],
  [[-1.5, 0, 0.86], [0, 0, 0.92], [1.6, 0, 0.9], [2.16, 0, 0.5], [2.1, 0, -0.2], [1.5, 0, -0.62], [0.2, 0, -0.56], [-0.9, 0, -0.1], [-1.9, 0, 0.2], [-2.05, 0, 0.62]],
]

interface Track {
  /** 1周の長さ（m） */
  length: number
  /** 走った距離から、位置と向きを求める */
  at(distance: number, place: Vector3): number
}

function createTrack(points: readonly Vec3[]): Track {
  const curve = new CatmullRomCurve3(points.map((at) => new Vector3(...at)), true, 'centripetal')
  const length = curve.getLength()
  const steps = 900
  const places = curve.getSpacedPoints(steps)
  return {
    length,
    at(distance, place) {
      const u = ((((distance / length) % 1) + 1) % 1) * steps
      const [a, b] = [places[Math.floor(u)], places[Math.floor(u) + 1]]
      place.copy(a).lerp(b, u % 1)
      return Math.atan2(b.x - a.x, b.z - a.z)
    },
  }
}

export const createTracks = (): readonly Track[] => LOOPS.map(createTrack)

const fromPath = (x: number, z: number, places: readonly Vector3[]): number => places.reduce((near, at) => Math.min(near, Math.hypot(at.x - x, at.z - z)), Infinity)

/** 山の高さ。左奥の大きな山と、右奥の丘 */
const relief = createRelief(1201)
function rise(x: number, z: number): number {
  const peak = 1.02 * Math.exp(-(((x + 1.75) / 0.72) ** 2) - ((z + 1.02) / 0.6) ** 2)
  const side = 0.42 * Math.exp(-(((x + 0.62) / 0.5) ** 2) - ((z + 1.38) / 0.36) ** 2)
  const hill = 0.34 * Math.exp(-(((x - 2.7) / 0.55) ** 2) - ((z + 1.5) / 0.5) ** 2)
  const base = Math.max(peak, side, hill)
  return base * (1 + 0.26 * relief(x * 4.2, z * 4.2) + 0.1 * relief(x * 13, z * 13)) + 0.008 * relief(x * 9 + 4, z * 9)
}

const isTunnel = (x: number, z: number): boolean => z < -0.75 && x < -0.92 && x > -2.32

/** 低いカメラが、列車を手前から見通す所。木も家も置かない */
const isStage = (x: number, z: number): boolean => (z > 1.13 && x < 1.3 && x > -1.7) || (z < -0.62 && z > -1.2 && x > -0.9 && x < 0.5)

/** 川の中心の X。奥から手前へ、蛇行する */
const riverAt = (z: number): number => LAYOUT.river + 0.1 * Math.sin(z * 2.4) - 0.05

/** 丸い木。葉の塊に見えるよう、でこぼこにする。原点は根元 */
function clump(): BufferGeometry {
  const ball = new IcosahedronGeometry(0.017, 3)
  const position = ball.getAttribute('position')
  const at = new Vector3()
  for (let i = 0; i < position.count; i++) {
    at.fromBufferAttribute(position, i)
    at.multiplyScalar(1 + 0.2 * relief(at.x * 190 + at.y * 70, at.z * 190 - at.y * 90) + 0.09 * relief(at.x * 420, at.z * 420 + at.y * 400))
    position.setXYZ(i, at.x, at.y * 1.05 + 0.021, at.z)
  }
  ball.computeVertexNormals()
  return ball
}

/** 町・山・川・線路のそろった、鉄道模型の台。 */
export function createRailwayLayout(library: SurfaceLibrary, tracks: readonly Track[]): Group {
  const { wide, deep } = LAYOUT
  const object = new Group()
  const random = createRandom(1202)
  const place = new Vector3()
  const beds = tracks.map(({ length, at }) => Array.from({ length: Math.round(length / 0.05) }, (_, i) => {
    at(i * 0.05, place)
    return place.clone()
  }))
  const all = beds.flat()
  const open = all.filter(({ x, z }) => !isTunnel(x, z))
  const level = (x: number, z: number): number => {
    const river = Math.abs(x - riverAt(z))
    const flat = smooth(0.07, 0.24, fromPath(x, z, open))
    return rise(x, z) * flat - 0.075 * smooth(0.2, 0.11, river)
  }
  // 土の細かな凹凸を重ねて、粉をまいた地面に見せる
  const ground = library.material('soil', 0xffffff).clone()
  ground.map = null
  ground.vertexColors = true
  const [grass, dry, rock, snow, bank] = [new Color(0x4c5434), new Color(0x7a7050), new Color(0x6c665c), new Color(0xa4a8ac), new Color(0x7a705c)]
  addMesh(object, tinted(sheet(170, 100, [wide, deep], 0.35, (u, v) => {
    const [x, z] = [(u - 0.5) * wide, (0.5 - v) * deep]
    return [x, level(x, z), z]
  }), (x, y, z) => {
    const speck = relief(x * 40, z * 40)
    const tone = grass.clone().lerp(dry, Math.max(0, relief(x * 2.6 + 9, z * 2.6)) * 0.7).lerp(rock, smooth(0.24, 0.62, y + 0.08 * speck)).lerp(snow, smooth(0.78, 0.94, y + 0.07 * speck)).lerp(bank, smooth(-0.012, -0.04, y))
    return tone.multiplyScalar(0.92 + 0.16 * speck)
  }), ground)
  const [matte, gloss, steel] = [brush(0.88), brush(0.12, 0.1), brush(0.34, 0.7)]
  // 川の水。樹脂を流したような、つやのある面
  gloss(object, sheet(4, 60, [1, 1], 1, (u, v) => [riverAt((0.5 - v) * deep) + (u - 0.5) * 0.4, -0.034, (0.5 - v) * deep]), (x, _, z) => new Color(0x1c4a58).lerp(new Color(0x5a8a90), Math.max(0, relief(x * 24, z * 9)) * 0.7))
  // 台の縁と、垂らした布
  const wood = library.material('wood', 0x8c6844)
  for (const s of [-1, 1]) {
    addMesh(object, roundedBox([wide + 0.1, 0.16, 0.04], 0.008, 1), wood, [0, -0.03, s * (deep / 2 + 0.02)])
    addMesh(object, roundedBox([0.04, 0.16, deep + 0.08], 0.008, 1), wood, [s * (wide / 2 + 0.02), -0.03, 0])
  }
  const drape = library.material('cloth', 0x2c3a54)
  addMesh(object, sheet(160, 2, [wide, 0.75], 1, (u, v) => [(u - 0.5) * wide, -0.82 + v * 0.72, deep / 2 - 0.01 + 0.018 * Math.sin(u * 150)]), drape)

  // 砕石・枕木・2本のレール
  for (const bed of beds) {
    const closed = [...bed, bed[0]]
    const offset = (i: number, side: number, y: number): Vec3 => {
      const [a, b] = [closed[Math.max(i - 1, 0)], closed[Math.min(i + 1, closed.length - 1)]]
      const [dx, dz] = [b.x - a.x, b.z - a.z]
      const long = Math.hypot(dx, dz)
      return [closed[i].x + (dz / long) * side, y, closed[i].z - (dx / long) * side]
    }
    matte(object, sheet(4, closed.length - 1, [1, 1], 1, (u, v) => offset(Math.round(v * (closed.length - 1)), (0.5 - u) * 0.074, u > 0.2 && u < 0.8 ? 0.0105 : 0.001)), (x, _, z) => new Color(0x7a7468).multiplyScalar(0.8 + 0.34 * relief(x * 130, z * 130)))
    for (const s of [-1, 1]) steel(object, sheet(1, closed.length - 1, [1, 1], 1, (u, v) => offset(Math.round(v * (closed.length - 1)), s * 0.0115 + (0.5 - u) * 0.003, 0.0155)), 0x9a9692)
    const ties: BufferGeometry[] = []
    for (const [i, { x, z }] of bed.entries()) for (const half of [0, 0.5]) {
      const next = closed[i + 1]
      ties.push(new PlaneGeometry(0.036, 0.009).rotateX(-Math.PI / 2).rotateY(Math.atan2(next.x - x, next.z - z)).translate(x + (next.x - x) * half, 0.0125, z + (next.z - z) * half))
    }
    matte(object, mergeGeometries(ties), 0x4c3c30)
  }

  // トンネルの口
  for (const [x, turn] of [[-0.93, 0], [-2.31, -0.32]] as const) {
    const s = x > -1.5 ? 1 : -1
    const z = x > -1.5 ? -1.223 : -1.0
    for (const k of [-1, 1]) matte(object, roundedBox([0.05, 0.13, 0.035], 0.003), 0x8a8478, [x + s * 0.02 + Math.sin(turn) * k * 0.05, 0.06, z + k * 0.052], [0, turn, 0])
    matte(object, roundedBox([0.05, 0.05, 0.19], 0.004), 0x8a8478, [x + s * 0.02, 0.112, z], [0, turn, 0])
    matte(object, roundedBox([0.056, 0.012, 0.2], 0.003), 0x9a9488, [x + s * 0.02, 0.142, z], [0, turn, 0])
    matte(object, new PlaneGeometry(0.075, 0.092).rotateY((s * Math.PI) / 2), 0x050505, [x + s * 0.0, 0.05, z], [0, turn, 0])
  }

  // 川を渡る鉄橋。赤い三角のトラス
  for (const [i, bed] of beds.entries()) for (const { x, z } of [bed.reduce((near, at) => (at.z > 0 && Math.abs(at.x - riverAt(at.z)) < Math.abs(near.x - riverAt(near.z)) ? at : near), bed.find((at) => at.z > 0.5) ?? bed[0])]) {
    const [from, to] = [x - 0.25, x + 0.25]
    const lean = i === 0 ? 0.1 : 0.12
    const red = 0x8c2c20
    for (const s of [-1, 1]) {
      const at = (dx: number, y: number): Vec3 => [dx, y, z + s * 0.034 + (dx - x) * -lean]
      steel(object, pipe([at(from, 0.008), at(to, 0.008)], 0.0045, 1, 6), red)
      steel(object, pipe([at(from + 0.07, 0.085), at(to - 0.07, 0.085)], 0.004, 1, 6), red)
      for (let k = 0; k < 7; k++) {
        const [a, b] = [from + k * 0.0714, from + (k + 1) * 0.0714]
        steel(object, pipe([at(a, k % 2 ? 0.085 : 0.008), at(b, k % 2 ? 0.008 : 0.085)], 0.0032, 1, 5), red)
      }
    }
    for (const dx of [-0.23, 0.23]) matte(object, roundedBox([0.045, 0.09, 0.09], 0.004), 0x8a857a, [x + dx, -0.045, z - dx * lean])
  }

  // 町: 窓の灯ったビルと、瓦屋根の家
  const facades = [createFacade(1203, '#8a8272', 0.5, false), createFacade(1204, '#6c7480', 0.55, true)].map((facade) => new MeshStandardNodeMaterial({ ...facade, emissive: 0xffffff, emissiveIntensity: 1 }))
  const taken: [number, number, number][] = []
  const free = (x: number, z: number, room: number): boolean =>
    fromPath(x, z, all) > room + 0.05 && Math.abs(x - riverAt(z)) > room + 0.24 && rise(x, z) < 0.05 && Math.abs(x) < wide / 2 - room - 0.05 && Math.abs(z) < deep / 2 - room - 0.04 && Math.abs(x - LAYOUT.crossing) > 0.1 + room * 0.6 && taken.every(([a, b, r]) => Math.hypot(a - x, b - z) > r + room)
  let blocks = 0
  for (let i = 0; i < 900 && blocks < 26; i++) {
    const [x, z] = [-0.5 + random() * 1.9, -0.42 + random() * 1.15]
    const [w, d] = [0.13 + random() * 0.09, 0.12 + random() * 0.06]
    if (!free(x, z, Math.max(w, d) * 0.62)) continue
    const h = 0.16 + random() ** 1.6 * 0.5
    addMesh(object, worldBox(w, h, d, 0.36), facades[blocks % 2], [x, h / 2, z])
    matte(object, roundedBox([w + 0.006, 0.01, d + 0.006], 0.002), 0x6c6a66, [x, h + 0.004, z])
    matte(object, worldBox(w * 0.35, 0.022, d * 0.3), 0x8a8c8c, [x + w * 0.12, h + 0.018, z])
    taken.push([x, z, Math.max(w, d) * 0.62])
    blocks++
  }
  const lit = glow(0xffc880, 0.9)
  let homes = 0
  for (let i = 0; i < 2600 && homes < 54; i++) {
    const [x, z] = [(random() - 0.5) * wide, (random() - 0.5) * deep]
    if (!free(x, z, 0.072) || isStage(x, z)) continue
    const turn = Math.round(random() * 4) * (Math.PI / 2) + (random() - 0.5) * 0.14
    const home = new Group()
    const [w, h, d] = [0.1 + random() * 0.03, 0.05 + (random() < 0.5 ? 0.024 : 0), 0.078]
    matte(home, worldBox(w, h, d), [0xa09a88, 0x8c8474, 0x9c8c74, 0x8a9094][homes % 4], [0, h / 2, 0])
    const roof = [0x3a4450, 0x6a3426, 0x3c3e3c, 0x2f4a44][Math.floor(random() * 4)]
    for (const s of [-1, 1]) matte(home, roundedBox([w + 0.02, 0.005, d * 0.66], 0.001), roof, [0, h + 0.015, s * d * 0.27], [s * 0.52, 0, 0])
    for (const s of [-1, 1]) matte(home, sheet(1, 1, [1, 1], 1, (u, v) => [(s * w) / 2, h + v * 0.026, (u - 0.5) * d * (1 - v) * -s]), 0x9a9484)
    for (const [k, dx] of [-0.028, 0.024].entries()) if (random() < 0.7) addMesh(home, new PlaneGeometry(0.02, 0.018), lit, [dx, h * 0.5, (d / 2 + 0.0008) * (k ? 1 : 1)])
    home.position.set(x, level(x, z), z)
    home.rotation.y = turn
    object.add(home)
    taken.push([x, z, 0.072])
    homes++
  }
  // 道と踏切
  matte(object, worldBox(0.1, 0.003, 0.72), 0x3e3e40, [LAYOUT.crossing, 0.0125, 1.2]).castShadow = false
  for (let i = 0; i < 9; i++) matte(object, worldBox(0.004, 0.001, 0.03), 0x9c9c94, [LAYOUT.crossing, 0.0148, 0.9 + i * 0.08]).castShadow = false

  // 駅: ホーム・屋根・待つ人
  matte(object, roundedBox([1.15, 0.024, 0.085], 0.003), 0x8c887e, [-0.75, 0.018, 1.075])
  matte(object, worldBox(1.15, 0.001, 0.008), 0xb09a30, [-0.75, 0.0306, 1.11])
  matte(object, roundedBox([0.8, 0.006, 0.09], 0.002), 0x3c6a5c, [-0.75, 0.108, 1.075])
  for (let i = 0; i < 6; i++) steel(object, new CylinderGeometry(0.0028, 0.0028, 0.08, 6), 0x8a9090, [-1.1 + i * 0.14, 0.068, 1.075])
  for (let i = 0; i < 17; i++) {
    const [x, z, tone] = [-1.25 + random() * 1, 1.05 + random() * 0.05, [0x8c3a30, 0x34506c, 0x8a8470, 0x3c5a40, 0x3a3436][i % 5]]
    matte(object, new CylinderGeometry(0.0035, 0.0045, 0.014, 6), tone, [x, 0.038, z])
    matte(object, new SphereGeometry(0.003, 6, 5), 0xb48c70, [x, 0.0485, z])
  }

  // 木々
  const woods: Vec3[] = []
  for (let i = 0; i < 9000 && woods.length < 620; i++) {
    const [x, z] = [(random() - 0.5) * wide * 0.98, (random() - 0.5) * deep * 0.98]
    const high = level(x, z)
    const chance = high > 0.05 ? smooth(0.85, 0.5, high) : 0.13
    if (random() > chance || fromPath(x, z, open) < 0.085 || isStage(x, z) || Math.abs(x - riverAt(z)) < 0.24 || Math.abs(x - LAYOUT.crossing) < 0.08 || taken.some(([a, b, r]) => Math.hypot(a - x, b - z) < r + 0.012)) continue
    woods.push([x, high, z])
  }
  const [cedar, round] = [new ConeGeometry(0.02, 0.075, 7).translate(0, 0.042, 0), clump()]
  for (const [k, shape] of [cedar, round].entries()) {
    const mine = woods.filter(([, high], i) => (high > 0.05 ? i % 4 !== 0 : i % 4 === 0) === (k === 0))
    const mesh = new InstancedMesh(shape, new MeshStandardNodeMaterial({ roughness: 0.95 }), mine.length)
    const matrix = new Matrix4()
    mine.forEach((at, i) => {
      const size = 0.7 + random() * 0.7
      mesh.setMatrixAt(i, matrix.makeRotationY(random() * 6).scale(new Vector3(size, size, size)).setPosition(...at))
      mesh.setColorAt(i, new Color(k === 0 ? 0x2c402c : [0x465434, 0x74502c, 0x5c5a30][i % 3]).multiplyScalar(0.8 + random() * 0.4))
    })
    mesh.castShadow = true
    object.add(markDynamic(mesh))
  }
  return object
}

export interface ModelTrain {
  object: Group
  /** 先頭の、走った距離（m） */
  update(distance: number): void
}

/** 模型の車両の形。前へ +Z。色は頂点に塗り、窓だけを別に返す。 */
function createCar(tone: number, stripe: number, nose: boolean, around = 40): { body: BufferGeometry; panes: BufferGeometry } {
  const [long, wide, high] = LAYOUT.car
  const base = 0.021
  const color = (x: number, y: number): Color => new Color(y > base + high * 0.86 ? 0x7c8284 : y > base + high * 0.18 && y < base + high * 0.33 ? stripe : Math.abs(x) > 1 ? tone : tone)
  const shell = sheet(around, nose ? 26 : 4, [1, 1], 1, (u, v) => {
    // 断面は、肩の丸い箱。先頭は、鼻先へ低くなる
    const a = u * Math.PI * 2 - Math.PI / 2
    const [c, s] = [Math.cos(a), Math.sin(a)]
    const square = (k: number, p: number): number => Math.sign(k) * Math.abs(k) ** p
    const z = (v - 0.5) * long
    const taper = nose ? smooth(long / 2 + 0.004, long / 2 - 0.075, z) : 1
    // 鼻先は、丸く閉じる
    const tip = nose ? Math.max(1 - v, 0) ** 0.5 : 1
    const close = nose && v > 0.93 ? Math.min(tip / 0.07 ** 0.5, 1) : 1
    const [w, h] = [(0.42 + 0.58 * taper ** 0.5) * close, 0.3 + 0.7 * taper ** 0.8]
    if (nose && v === 1) return [0, base + 0.15 * high, z]
    return [(square(c, 0.36) * wide * w) / 2, base + ((square(s, 0.42) * close + 1) / 2) * high * h, z]
  })
  const ends = (nose ? [-1] : [-1, 1]).map((s) => new PlaneGeometry(wide * 0.96, high * 0.94).rotateY(s < 0 ? Math.PI : 0).translate(0, base + high / 2, (s * long) / 2 - s * 0.0004))
  const under = roundedBox([wide * 0.7, 0.012, long * 0.9], 0.002).translate(0, 0.02, 0)
  const paint = (geometry: BufferGeometry, pick: Parameters<typeof tinted>[1]): BufferGeometry => {
    const painted = tinted(geometry.index ? geometry.toNonIndexed() : geometry, pick)
    for (const name of Object.keys(painted.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) painted.deleteAttribute(name)
    return painted
  }
  const windows: BufferGeometry[] = []
  const count = 9
  for (const s of [-1, 1]) for (let i = 0; i < count - (nose ? 3 : 0); i++) windows.push(new PlaneGeometry(0.0165, 0.0125).rotateY((s * Math.PI) / 2).translate(s * (wide / 2 + 0.0004), base + high * 0.6, -long * 0.42 + i * 0.0252))
  return {
    body: mergeGeometries([paint(shell, color), ...ends.map((end) => paint(end, new Color(tone).multiplyScalar(0.7))), paint(under, 0x1c1e20)]),
    panes: mergeGeometries(windows),
  }
}

/** 輪を回る列車。車両ごとに、線路の曲がりに沿わせる。 */
export function createModelTrain(track: Track, tone: number, stripe: number, cars: number): ModelTrain {
  const object = markDynamic(new Group())
  const paint = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15, side: DoubleSide })
  const bright = glow(0xffd8a0, 0.62)
  const [head, middle] = [createCar(tone, stripe, true), createCar(tone, stripe, false)]
  const parts = [
    { shape: head, count: 2, of: (i: number) => (i === 0 ? 0 : cars - 1) },
    { shape: middle, count: cars - 2, of: (i: number) => i + 1 },
  ].map(({ shape, count, of }) => {
    const meshes = [new InstancedMesh(shape.body, paint, count), new InstancedMesh(shape.panes, bright, count)]
    for (const [k, mesh] of meshes.entries()) {
      mesh.castShadow = k === 0
      mesh.frustumCulled = false
      object.add(mesh)
    }
    return { meshes, count, of }
  })
  const [front, rear, matrix] = [new Vector3(), new Vector3(), new Matrix4()]
  return {
    object,
    update(distance) {
      for (const { meshes, count, of } of parts) {
        for (let i = 0; i < count; i++) {
          const car = of(i)
          const middleAt = distance - car * LAYOUT.coupling
          // 前後の台車の位置から、車体の向きを決める
          track.at(middleAt + 0.08, front)
          track.at(middleAt - 0.08, rear)
          const turn = Math.atan2(front.x - rear.x, front.z - rear.z) + (car === cars - 1 ? Math.PI : 0)
          matrix.makeRotationY(turn).setPosition((front.x + rear.x) / 2, 0.002, (front.z + rear.z) / 2)
          for (const mesh of meshes) mesh.setMatrixAt(i, matrix)
        }
        for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true
      }
    },
  }
}

/** 踏切の遮断機と、点滅する赤い灯。原点は、線路と道の交わる点。 */
export function createToyCrossing(): { object: Group; update(closed: number, time: number): void } {
  const object = markDynamic(new Group())
  const [matte, dark] = [brush(0.7), brush(0.5)]
  const lamps = [glow(0xff2010, 0), glow(0xff2010, 0)]
  const arms = [-1, 1].map((s) => {
    const post = new Group()
    post.position.set(s * 0.068, 0.012, s * 0.075)
    for (let i = 0; i < 7; i++) dark(post, new CylinderGeometry(0.0032, 0.0032, 0.0145, 8), i % 2 ? 0x141414 : 0xb09018, [0, 0.007 + i * 0.0145, 0])
    for (const [k, turn] of [0.7, -0.7].entries()) matte(post, roundedBox([0.044, 0.0062, 0.0018], 0.0006), k ? 0xb09018 : 0x141414, [0, 0.098, s * 0.004 + k * s * 0.0012], [0, 0, turn])
    dark(post, roundedBox([0.036, 0.012, 0.004], 0.001), 0x141414, [0, 0.076, s * 0.004])
    for (const k of [0, 1]) addMesh(post, new SphereGeometry(0.0046, 10, 8), lamps[k], [(k - 0.5) * 0.022, 0.076, s * 0.0072]).castShadow = false
    const arm = new Group()
    arm.position.set(-s * 0.008, 0.032, s * 0.006)
    for (let i = 0; i < 8; i++) matte(arm, new CylinderGeometry(0.0018, 0.0018, 0.0145, 6).rotateZ(Math.PI / 2), i % 2 ? 0x141414 : 0xb09018, [-s * (0.007 + i * 0.0145), 0, 0])
    post.add(arm)
    object.add(post)
    return { arm, s }
  })
  return {
    object,
    update(closed, time) {
      for (const { arm, s } of arms) arm.rotation.z = -s * 1.35 * (1 - closed)
      for (const [k, lamp] of lamps.entries()) lamp.emissiveIntensity = closed > 0.05 && Math.floor(time * 2.6) % 2 === k ? 3 : 0.05
    },
  }
}

/** 棚に飾る、1両だけの模型。原点は線路の底で、長さは X 方向 */
export function createDisplayCar(tone: number, stripe: number, nose: boolean): Group {
  const car = new Group()
  const { body, panes } = createCar(tone, stripe, nose, 110)
  addMesh(car, body, new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15, side: DoubleSide }), [0, 0, 0], [0, Math.PI / 2, 0])
  addMesh(car, panes, new MeshStandardNodeMaterial({ color: 0x1c262c, roughness: 0.2 }), [0, 0, 0], [0, Math.PI / 2, 0])
  return car
}
