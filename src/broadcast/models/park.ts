import { type BufferGeometry, CylinderGeometry, Group, Vector3 } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { addMesh, loft, type Ring, type SurfaceLibrary, worldBox } from '../kit.ts'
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
