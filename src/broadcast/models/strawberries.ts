import { type BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, MeshLambertNodeMaterial, MeshStandardNodeMaterial, Quaternion, SphereGeometry, Vector3, Euler } from 'three/webgpu'
import { keepGloss } from '../finish.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createRelief, pipe, roundedBox, sheet } from '../../scene/shapes.ts'
import { addMesh, markDynamic, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createRandom } from '../textures.ts'
import { brush, tinted } from './props.ts'

/** 温室の寸法（m）。棚の高さは、大人の胸 */
export const BERRY_HOUSE = { half: 3.5, eave: 2.1, ridge: 3.7, length: 17, shelf: 1.08, beds: [-2.35, -0.8, 0.8, 2.35] } as const

/** まとめられるよう、頂点の属性をそろえる */
function plain(geometry: BufferGeometry): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry
  for (const name of Object.keys(flat.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) flat.deleteAttribute(name)
  return flat
}

/** いちごの粒。へたの付け根が原点で、先が −Y へ下がる。長さは約 0.045m。fine なら、種の粒まで塗る */
export function createBerryGeometry(fine: boolean, ripe = 1): BufferGeometry {
  const [across, down] = fine ? [36, 26] : [8, 6]
  const ball = new SphereGeometry(1, across, down)
  const position = ball.getAttribute('position')
  const seedAt = (a: number, y: number): number => {
    const row = Math.floor((y + 1) * 5.5)
    const u = (((a / (Math.PI * 2)) * 11 + (row % 2) * 0.5) % 1 + 1) % 1
    const v = ((y + 1) * 5.5) % 1
    return Math.max(0, 1 - Math.hypot((u - 0.5) * 1.5, (v - 0.5) * 0.95) * 4.2)
  }
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const wide = (0.6 + 0.4 * smooth(-1.05, 0.35, y)) * (1 - 0.12 * smooth(0.6, 1, y))
    const pit = fine ? 1 - 0.035 * smooth(0, 0.5, seedAt(Math.atan2(x, z), y)) : 1
    position.setXYZ(i, x * wide * 0.0178 * pit, y * 0.0225 - 0.0225, z * wide * 0.0178 * pit)
  }
  ball.computeVertexNormals()
  const [red, pale, seed] = [new Color(0x9c0e10), new Color(ripe > 0.5 ? 0xb04a30 : 0x8c9448), new Color(0xb09038)]
  const green = new Color(0x8a9a4c)
  const flesh = tinted(ball, (x, y, z) => {
    const h = y / 0.0225 + 1
    const skin = (ripe > 0.5 ? red : green).clone().lerp(pale, smooth(0.55, 1, h) * 0.55)
    return fine ? skin.lerp(seed, smooth(0.35, 0.75, seedAt(Math.atan2(x, z), h)) * 0.8) : skin
  })
  // へた。先の反った、細い葉
  const calyx = Array.from({ length: fine ? 9 : 6 }, (_, k) => {
    const a = (k / (fine ? 9 : 6)) * Math.PI * 2
    return tinted(sheet(2, fine ? 5 : 2, [1, 1], 1, (u, v) => {
      const r = v * 0.0185
      const side = (u - 0.5) * 0.0085 * Math.sin(Math.PI * Math.min(0.15 + v * 0.85, 1))
      return [Math.cos(a) * r - Math.sin(a) * side, 0.0012 - 0.004 * Math.sin(v * 2.4) + 0.006 * v * v, Math.sin(a) * r + Math.cos(a) * side]
    }), 0x4c7a30)
  })
  return mergeGeometries([flesh, ...calyx].map(plain))
}

/** 3枚で1組の葉。原点は茎の根元で、+Y へ伸びて +Z へ傾く。長さは約 0.2m */
function createLeafSpray(fine: boolean): BufferGeometry {
  const [n, m] = fine ? [4, 7] : [2, 3]
  const stem: Vec3 = [0, 0.128, 0.052]
  const leaflet = (turn: number): BufferGeometry => tinted(sheet(n, m, [1, 1], 1, (u, v) => {
    const s = (u - 0.5) * 2
    const tooth = fine ? 1 + 0.05 * Math.sin(v * 46) : 1
    const half = 0.036 * Math.sin(Math.PI * Math.min(0.06 + v * 0.94, 1)) ** 0.62 * tooth
    const [side, out] = [s * half, v * 0.078]
    const lift = 0.012 * Math.abs(s) + 0.01 * Math.sin(v * 3) - 0.02 * v * v + (fine ? 0.0016 * Math.cos((v - Math.abs(s) * 0.35) * 44) : 0)
    return [stem[0] + Math.cos(turn) * side + Math.sin(turn) * out, stem[1] + lift, stem[2] + Math.cos(turn) * out * 0.95 - Math.sin(turn) * side]
  }), (x, y, z) => {
    const [dx, dz] = [x - stem[0], z - stem[2]]
    const away = Math.abs(dx * Math.cos(turn) - dz * Math.sin(turn))
    return new Color(0x3c6a2a).lerp(new Color(0x7c9a4c), smooth(0.003, 0.0008, away) * 0.7).multiplyScalar(0.9 + (y - stem[1]) * 4)
  })
  return mergeGeometries([
    ...[0, 1.75, -1.75].map(leaflet),
    tinted(pipe([[0, 0, 0], [0, 0.07, 0.012], stem], 0.0022, fine ? 10 : 3, fine ? 7 : 4), 0x6c8a3c),
  ].map(plain))
}

/** 垂れ下がる茎。原点は株元で、+X へ越えて、長さ1だけ下がる */
const createHangingStem = (fine: boolean): BufferGeometry => plain(tinted(pipe([[0, 0, 0], [0.45, 0.32, 0], [0.86, 0.12, 0], [1, -0.4, 0], [1.02, -1, 0]], 0.0105, fine ? 18 : 6, fine ? 7 : 3), 0x7c9448))

/** 1本の棚。長さは Z 方向で、原点は床。from から to までの間だけ、株を植える。fine は、間近に映す棚 */
export function createBerryBed(library: SurfaceLibrary, [from, to]: readonly [number, number], seed: number, fine: boolean): Group {
  const bed = new Group()
  const random = createRandom(seed)
  const { shelf } = BERRY_HOUSE
  const [long, mid] = [to - from, (from + to) / 2]
  // 白い布を張った、浅い溝の棚と、土・支える脚
  const film = new MeshLambertNodeMaterial({ color: 0xa8aaa6, side: DoubleSide })
  addMesh(bed, sheet(16, Math.max(2, Math.round(long * 3)), [0.5, long], 1, (u, v) => {
    const a = Math.PI * u
    return [Math.cos(a) * 0.125, shelf - Math.sin(a) ** 0.6 * 0.17 + 0.004 * Math.sin(v * long * 9 + u * 4), from + v * long]
  }), film)
  addMesh(bed, worldBox(0.235, 0.02, long, 0.7), library.material('soil', 0x8a6c50), [0, shelf - 0.012, mid])
  const steel = library.material('paintedMetal', 0x949a9a, 0.6)
  for (const s of [-1, 1]) addMesh(bed, worldBox(0.018, 0.018, long, 1), steel, [s * 0.128, shelf + 0.004, mid])
  for (let z = from + 0.4; z < to; z += 1.6) {
    for (const s of [-1, 1]) addMesh(bed, worldBox(0.024, shelf, 0.024, 1), steel, [s * 0.14, shelf / 2, z])
    addMesh(bed, worldBox(0.3, 0.02, 0.02, 1), steel, [0, shelf - 0.19, z])
  }
  const step = fine ? 0.15 : 0.24
  const plants = Math.floor(long / step)
  const [leaves, stems, ripe, green, flowers] = [[], [], [], [], []] as Matrix4[][]
  const [at, turn, size, euler] = [new Vector3(), new Quaternion(), new Vector3(), new Euler(0, 0, 0, 'YXZ')]
  const put = (list: Matrix4[], [x, y, z]: Vec3, [rx, ry, rz]: Vec3, scale: number | Vec3): void => {
    list.push(new Matrix4().compose(at.set(x, y, z), turn.setFromEuler(euler.set(rx, ry, rz)), typeof scale === 'number' ? size.setScalar(scale) : size.set(...scale)))
  }
  for (let i = 0; i < plants; i++) {
    const [x, z] = [(i % 2 ? 0.045 : -0.045), from + (i + 0.5) * step + (random() - 0.5) * 0.04]
    const count = fine ? 9 : 6
    for (let k = 0; k < count; k++) put(leaves, [x + (random() - 0.5) * 0.03, shelf, z + (random() - 0.5) * 0.03], [0.1 + random() * 0.55, (k / count) * 6.283 + random() * 0.5, 0], 0.72 + random() * 0.5)
    for (const s of [-1, 1]) for (let k = 0; k < 2 + (random() < 0.5 ? 1 : 0); k++) {
      // 棚の縁を越えて垂れ、先に粒が付く
      const [out, drop, dz] = [0.16 + random() * 0.05 - s * x, 0.12 + random() * 0.2, (random() - 0.5) * 0.13]
      put(stems, [x, shelf, z + dz * 0.4], [0, s > 0 ? 0 : Math.PI, 0], [out, drop, 0.2])
      const tip: Vec3 = [x + s * out * 1.02, shelf - drop, z + dz * 0.4]
      const kind = random()
      const lean: Vec3 = [(random() - 0.5) * 0.4, random() * 6, (random() - 0.5) * 0.4]
      if (kind < 0.7) put(ripe, tip, lean, 0.88 + random() * 0.4)
      else if (kind < 0.9) put(green, tip, lean, 0.5 + random() * 0.24)
      else put(flowers, tip, [0.9, random() * 6, 0], 1)
      if (random() < 0.45) put(kind < 0.5 ? green : ripe, [tip[0] - s * 0.012, tip[1] + 0.035 + random() * 0.03, tip[2] + 0.03], lean, kind < 0.5 ? 0.42 : 0.84)
    }
  }
  const petals = mergeGeometries([
    ...Array.from({ length: 5 }, (_, k) => tinted(new SphereGeometry(0.0075, 5, 3).scale(1, 0.24, 1).translate(Math.cos(k * 1.257) * 0.0095, 0, Math.sin(k * 1.257) * 0.0095), 0xb4b6ae)),
    tinted(new SphereGeometry(0.0055, 6, 4).translate(0, 0.002, 0), 0xb08c24),
  ].map(plain))
  const leafy = new MeshLambertNodeMaterial({ vertexColors: true, side: DoubleSide })
  const juicy = fine ? keepGloss(new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.3, side: DoubleSide })) : leafy
  for (const [shape, material, list] of [[createLeafSpray(fine), leafy, leaves], [createHangingStem(fine), leafy, stems], [createBerryGeometry(fine), juicy, ripe], [createBerryGeometry(fine, 0), juicy, green], [petals, leafy, flowers]] as const) {
    const mesh = new InstancedMesh(shape, material, list.length)
    list.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, new Color(1, 1, 1).multiplyScalar(0.8 + random() * 0.35))
    })
    mesh.castShadow = fine || list === leaves
    mesh.receiveShadow = true
    mesh.raycast = () => {}
    bed.add(markDynamic(mesh))
  }
  return bed
}

/** いちご狩りの温室の中。丸い屋根のビニール越しに、昼の光が回る。通路は Z 方向で、原点は手前の端の床。 */
export function createBerryHouse(library: SurfaceLibrary): Group {
  const house = new Group()
  const { half, eave, ridge, length } = BERRY_HOUSE
  const film = new MeshLambertNodeMaterial({ color: 0x9cacb0, emissive: 0xa8bcc4, emissiveIntensity: 0.34, side: DoubleSide })
  const arch = (u: number, r = 1): readonly [number, number] => {
    const a = Math.PI * (1 - u)
    return [Math.cos(a) * half * r, eave + Math.sin(a) ** 0.8 * (ridge - eave) * r]
  }
  addMesh(house, sheet(24, 34, [8, length], 1, (u, v) => {
    const [x, y] = arch(u, 1 - 0.012 * Math.sin(v * length * Math.PI) ** 2)
    return [x, y, 2.5 - v * length]
  }), film).castShadow = false
  for (const s of [-1, 1]) addMesh(house, sheet(2, 34, [2, length], 1, (u, v) => [s * half, u * eave, 2.5 - v * length]), film).castShadow = false
  addMesh(house, sheet(24, 2, [7, 4], 1, (u, v) => {
    const [x, y] = arch(u)
    return [x, y * v, 2.5 - length]
  }), film).castShadow = false
  const steel = library.material('paintedMetal', 0x8c9496, 0.6)
  for (let z = 1.6; z > 2.5 - length; z -= 1.5) {
    addMesh(house, pipe(Array.from({ length: 15 }, (_, k): Vec3 => {
      const [x, y] = arch(k / 14, 0.985)
      return [x, y, z]
    }), 0.019, 28, 6), steel).castShadow = false
    addMesh(house, worldBox(half * 2, 0.025, 0.025, 1), steel, [0, eave + 0.02, z]).castShadow = false
    for (const s of [-1, 1]) addMesh(house, worldBox(0.035, eave, 0.035, 1), steel, [s * (half - 0.03), eave / 2, z]).castShadow = false
  }
  for (const [u, r] of [[0.25, 0.97], [0.5, 0.97], [0.75, 0.97]] as const) {
    const [x, y] = arch(u, r)
    addMesh(house, worldBox(0.022, 0.022, length, 1), steel, [x, y, 2.5 - length / 2]).castShadow = false
  }
  // 奥の出入口と、床に敷いた白い布
  addMesh(house, worldBox(1.5, 2, 0.04), steel, [0, 1, 2.55 - length])
  addMesh(house, worldBox(1.36, 1.86, 0.05), new MeshStandardNodeMaterial({ color: 0x8c9ca0, emissive: 0xb4c4c8, emissiveIntensity: 0.4, roughness: 0.5 }), [0, 1, 2.56 - length])
  const relief = createRelief(1301)
  brush(0.85)(house, sheet(28, 60, [half * 2, length], 1, (u, v) => [(u - 0.5) * half * 2, 0.004 * relief(u * 26, v * 60), 2.5 - v * length]), (x, _, z) => new Color(0x8c8e88).multiplyScalar(0.86 + 0.14 * relief(x * 3, z * 3)))
  return house
}

/** 摘んだいちごを並べた、透明な浅い容器。原点は底の中央 */
export function createBerryPack(seed: number, columns = 4, rows = 3): Group {
  const pack = new Group()
  const random = createRandom(seed)
  const [w, d] = [columns * 0.041 + 0.016, rows * 0.045 + 0.016]
  const clear = new MeshStandardNodeMaterial({ color: 0xa8b4b8, roughness: 0.15, transparent: true, opacity: 0.14, depthWrite: false, side: DoubleSide })
  addMesh(pack, roundedBox([w, 0.003, d], 0.001), clear, [0, 0.002, 0]).castShadow = false
  for (const s of [-1, 1]) {
    addMesh(pack, roundedBox([w + 0.006, 0.034, 0.002], 0.0008), clear, [0, 0.018, (s * d) / 2]).castShadow = false
    addMesh(pack, roundedBox([0.002, 0.034, d], 0.0008), clear, [(s * w) / 2, 0.018, 0]).castShadow = false
  }
  const juicy = keepGloss(new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.26, side: DoubleSide }))
  const berry = createBerryGeometry(true)
  for (let i = 0; i < columns * rows; i++) {
    const [x, z] = [((i % columns) - (columns - 1) / 2) * 0.041, (Math.floor(i / columns) - (rows - 1) / 2) * 0.045]
    // 先を手前へ向けて寝かせる
    addMesh(pack, berry.clone(), juicy, [x + (random() - 0.5) * 0.004, 0.025, z - 0.017], [-1.32 + random() * 0.14, (random() - 0.5) * 0.3, (random() - 0.5) * 0.2]).scale.setScalar(0.94 + random() * 0.14)
  }
  return pack
}
