import { type BufferGeometry, ConeGeometry, CylinderGeometry, Group, MeshStandardNodeMaterial, SphereGeometry, Vector3 } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { addMesh, glow, loft, mergeStatic, type Ring, type SurfaceLibrary, worldBox } from '../kit.ts'
import { createRandom } from '../textures.ts'
import { addRod } from './street.ts'

/** 座板と背板が折れた木製ベンチ。原点は中央の足元、正面は +Z。 */
export function createBrokenBench(library: SurfaceLibrary): Group {
  const bench = new Group()
  const wood = library.material('wood', 0xd8b48c)
  const raw = library.material('wood', 0xffe2b4)
  const iron = library.material('paintedMetal', 0x23282a, 0.7)
  const length = 1.8
  const plank = (y: number, z: number, tilt: number, broken: boolean): void => {
    if (!broken) {
      addMesh(bench, worldBox(length, 0.032, 0.1, 0.9), wood, [0, y, z], [tilt, 0, 0])
      return
    }
    // 右寄りで折れ、短いほうの端が地面へ落ちている
    addMesh(bench, worldBox(1.08, 0.032, 0.1, 0.9), wood, [-0.36, y - 0.012, z], [tilt, 0, -0.025])
    addMesh(bench, worldBox(0.66, 0.032, 0.1, 0.9), wood, [0.5, y - 0.2, z + 0.04], [tilt, 0.12, -0.62])
    for (let i = 0; i < 6; i++) {
      addMesh(bench, new CylinderGeometry(0.001, 0.009, 0.1 + i * 0.012, 5), raw, [0.2 + i * 0.004, y - 0.025, z - 0.042 + i * 0.016], [0, 0, -1.4 - i * 0.07])
    }
  }
  for (const [i, z] of [-0.17, -0.05, 0.07, 0.19].entries()) plank(0.43, z, 0, i > 0)
  plank(0.62, -0.262, 1.36, false)
  plank(0.77, -0.292, 1.36, true)
  for (const x of [-0.72, 0.72]) {
    addRod(bench, [x, 0, 0.2], [x, 0.41, 0.2], 0.02, iron)
    addRod(bench, [x, 0, -0.24], [x, 0.41, -0.2], 0.02, iron)
    addRod(bench, [x, 0.41, 0.22], [x, 0.41, -0.22], 0.02, iron)
    addRod(bench, [x, 0.41, -0.21], [x, 0.86, -0.34], 0.018, iron)
    addMesh(bench, worldBox(0.14, 0.02, 0.62), iron, [x, 0.01, 0])
  }
  // 落ちた木片
  for (const [x, z, r] of [[0.35, 0.5, 0.4], [0.72, 0.62, 1.3], [0.1, 0.7, 2.2]] as const) {
    addMesh(bench, worldBox(0.2, 0.02, 0.045, 0.6), raw, [x, 0.012, z], [0, r, 0])
  }
  return bench
}

/** 葉を落とした冬の木。枝を再帰的に伸ばして1つの geometry にまとめる。 */
export function createBareTree(library: SurfaceLibrary, seed: number, height: number): Group {
  const tree = new Group()
  const random = createRandom(seed)
  const parts: BufferGeometry[] = []
  const grow = (from: Vector3, direction: Vector3, length: number, radius: number, level: number): void => {
    const rings: Ring[] = []
    const point = from.clone()
    const heading = direction.clone()
    const steps = 4
    const joints: Vector3[] = []
    for (let i = 0; i <= steps; i++) {
      const r = radius * (1 - (i / steps) * 0.42)
      rings.push({ center: [point.x, point.y, point.z], rx: r, rz: r })
      joints.push(point.clone())
      heading.x += (random() - 0.5) * 0.32
      heading.z += (random() - 0.5) * 0.32
      heading.y += 0.05
      heading.normalize()
      point.addScaledVector(heading, length / steps)
    }
    parts.push(loft(rings, 0.7, level === 0 ? 0.012 : 0, level === 0 ? 18 : level < 3 ? 7 : 4))
    if (level >= 5) return
    const branches = level === 0 ? 5 : 3
    for (let i = 0; i < branches; i++) {
      const start = joints[level === 0 ? 2 + (i % 3) : 1 + (i % 4)]
      const angle = (i / branches) * Math.PI * 2 + random() * 1.6
      const spread = 0.55 + random() * 0.55
      const next = heading.clone().add(new Vector3(Math.cos(angle) * spread, random() * 0.3, Math.sin(angle) * spread)).normalize()
      grow(start, next, length * (0.58 + random() * 0.2), radius * 0.5, level + 1)
    }
  }
  grow(new Vector3(), new Vector3(0, 1, 0), height * 0.42, height * 0.032, 0)
  addMesh(tree, mergeGeometries(parts), library.material('wood', 0x6f655c))
  for (const part of parts) part.dispose()
  return tree
}

/** 公園の柵。長さは X 方向。 */
export function createParkFence(library: SurfaceLibrary, length: number): Group {
  const fence = new Group()
  const iron = library.material('paintedMetal', 0x4b5a50, 0.4)
  const parts: BufferGeometry[] = []
  for (const y of [0.18, 1.05]) parts.push(worldBox(length, 0.045, 0.045).translate(0, y, 0))
  for (let x = -length / 2; x <= length / 2; x += 0.13) parts.push(worldBox(0.018, 0.9, 0.018).translate(x, 0.62, 0))
  for (let x = -length / 2; x <= length / 2; x += 2) parts.push(worldBox(0.07, 1.2, 0.07).translate(x, 0.6, 0))
  addMesh(fence, mergeGeometries(parts), iron)
  for (const part of parts) part.dispose()
  return fence
}

export interface Capybara {
  object: Group
  /** 首を上げ下げする支点 */
  head: Group
}

/** カピバラ。原点は足元、正面は +Z。体長は約 1.1m で、子は縮尺を下げて使う。 */
export function createCapybara(library: SurfaceLibrary): Capybara {
  const object = new Group()
  const fur = library.material('suit', 0x68431f)
  const dark = new MeshStandardNodeMaterial({ color: 0x120d0a, roughness: 0.35 })
  const nose = new MeshStandardNodeMaterial({ color: 0x3a2a20, roughness: 0.7 })
  const slab = (y: number, z: number, rx: number, rz: number): Ring => ({ center: [0, y, z], rx, rz })
  const body = new Group()
  addMesh(body, loft([slab(0.36, -0.47, 0.02, 0.03), slab(0.37, -0.42, 0.13, 0.15), slab(0.37, -0.22, 0.19, 0.205), slab(0.36, 0.05, 0.19, 0.2), slab(0.4, 0.28, 0.15, 0.17), slab(0.48, 0.42, 0.11, 0.13), slab(0.5, 0.5, 0.03, 0.04)], 0.5, 0.004), fur)
  for (const [x, z, splay] of [[-0.11, 0.24, 0.02], [0.11, 0.24, -0.02], [-0.13, -0.3, 0], [0.13, -0.3, 0]] as const) {
    addMesh(body, loft([{ center: [x, 0.32, z], rx: 0.065, rz: 0.08 }, { center: [x, 0.16, z + 0.01], rx: 0.045, rz: 0.05 }, { center: [x + splay, 0.03, z + 0.01], rx: 0.034, rz: 0.036 }], 0.4), fur)
    addMesh(body, new SphereGeometry(1, 14, 10), nose, [x + splay, 0.022, z + 0.035]).scale.set(0.042, 0.024, 0.065)
  }
  mergeStatic(body)
  object.add(body)

  // 四角く長い鼻先・小さな耳・高い位置の目
  const head = new Group()
  head.position.set(0, 0.5, 0.4)
  addMesh(head, loft([slab(-0.02, -0.06, 0.09, 0.11), slab(0.03, 0.04, 0.1, 0.115), slab(0.035, 0.14, 0.088, 0.1), slab(0.012, 0.25, 0.076, 0.088), slab(0, 0.32, 0.066, 0.074), slab(-0.004, 0.345, 0.02, 0.025)], 0.4), fur)
  addMesh(head, new SphereGeometry(1, 18, 12), nose, [0, 0.03, 0.325]).scale.set(0.045, 0.03, 0.026)
  for (const s of [-1, 1]) {
    addMesh(head, new SphereGeometry(0.014, 14, 10), dark, [s * 0.083, 0.082, 0.13])
    addMesh(head, new SphereGeometry(1, 14, 10), fur, [s * 0.072, 0.142, 0.005], [0, 0, s * -0.3]).scale.set(0.022, 0.034, 0.016)
    addMesh(head, new SphereGeometry(0.007, 8, 6), dark, [s * 0.02, 0.036, 0.347])
  }
  mergeStatic(head)
  object.add(head)
  return { object, head }
}

/** 慰霊碑と、白い花と蝋燭を並べた献花台。原点は碑の正面の足元。 */
export function createMemorial(library: SurfaceLibrary): Group {
  const memorial = new Group()
  const random = createRandom(83)
  const granite = library.material('concrete', 0x5c6066)
  const plinth = library.material('concrete', 0x9b9a96)
  addMesh(memorial, worldBox(2.6, 0.16, 1.3, 1.2), plinth, [0, 0.08, -0.6])
  addMesh(memorial, worldBox(1.7, 0.24, 0.7, 1.2), plinth, [0, 0.28, -0.75])
  addMesh(memorial, worldBox(0.95, 1.75, 0.26, 1.4), granite, [0, 1.27, -0.75])
  addMesh(memorial, worldBox(0.62, 1.2, 0.02, 1.4), library.material('concrete', 0x3c4046), [0, 1.35, -0.612])

  addMesh(memorial, worldBox(2.3, 0.62, 0.5), library.material('suit', 0x9a9da0), [0, 0.31, 0.32])
  const petal = new MeshStandardNodeMaterial({ color: 0xa8a69c, roughness: 0.8 })
  const leaf = new MeshStandardNodeMaterial({ color: 0x24402a, roughness: 0.8 })
  const flame = glow(0xffb255, 4)
  for (let i = 0; i < 44; i++) {
    const x = -1.02 + (i / 43) * 2.04
    const z = 0.2 + (i % 3) * 0.1 + random() * 0.03
    const y = 0.7 + random() * 0.09
    addMesh(memorial, new SphereGeometry(0.036 + random() * 0.012, 10, 7), petal, [x, y, z]).scale.y = 0.65
    addMesh(memorial, new ConeGeometry(0.03, 0.12, 6), leaf, [x, y - 0.06, z], [Math.PI, 0, 0])
  }
  for (const x of [-0.98, -0.66, 0.66, 0.98]) {
    addMesh(memorial, new CylinderGeometry(0.02, 0.02, 0.17, 12), petal, [x, 0.7, 0.52])
    addMesh(memorial, new SphereGeometry(1, 10, 8), flame, [x, 0.81, 0.52]).scale.set(0.009, 0.022, 0.009)
  }
  return memorial
}
