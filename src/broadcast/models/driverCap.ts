import { CylinderGeometry, DoubleSide, Group, MeshStandardNodeMaterial, TorusGeometry } from 'three/webgpu'
import { pipe, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, type SurfaceLibrary, type Vec3 } from '../kit.ts'

/** 運転士の制帽。原点は縁の中央、つばは +Z。 */
export function createDriverCap(library: SurfaceLibrary): Group {
  const cap = new Group()
  const cloth = library.material('cloth', 0x27324e)
  const band = library.material('cloth', 0x11151f)
  // 前が高く、縁の張り出した平たい天井
  addMesh(cap, sheet(48, 14, [0.8, 0.2], 0.2, (u, v) => {
    const a = u * Math.PI * 2
    const [r, y] = v < 0.45 ? [0.105 + (v / 0.45) ** 1.4 * 0.033, 0.045 + (v / 0.45) * 0.052] : [0.138 * (1 - ((v - 0.45) / 0.55) ** 1.6), 0.097 + Math.sin(((v - 0.45) / 0.55) * 1.57) * 0.012]
    return [Math.sin(a) * r, y + Math.cos(a) * r * 0.14, Math.cos(a) * r * 1.12]
  }), new MeshStandardNodeMaterial({ ...library.get('cloth'), color: 0x27324e, side: DoubleSide }))
  addMesh(cap, new CylinderGeometry(0.104, 0.102, 0.05, 48, 1, true).scale(1, 1, 1.12), band, [0, 0.025, 0])
  addMesh(cap, new TorusGeometry(0.1365, 0.0035, 6, 60).rotateX(Math.PI / 2).scale(1, 1, 1.12), cloth, [0, 0.0985, 0], [-0.14, 0, 0])
  // つば・顎の紐・徽章
  const brim = sheet(24, 6, [0.24, 0.07], 0.2, (u, v) => {
    const a = (u - 0.5) * 2.3
    const reach = v * 0.05 * Math.cos(a * 0.62)
    return [Math.sin(a) * (0.104 + reach * 0.35), 0.012 - reach * 0.55, Math.cos(a) * 0.1165 + reach]
  })
  addMesh(cap, brim, new MeshStandardNodeMaterial({ color: 0x0b0c0f, roughness: 0.22, side: DoubleSide }))
  const gold = new MeshStandardNodeMaterial({ color: 0xa8853c, roughness: 0.35, metalness: 0.7 })
  addMesh(cap, pipe(Array.from({ length: 17 }, (_, i): Vec3 => [Math.sin((i / 8 - 1) * 1.3) * 0.107, 0.019, Math.cos((i / 8 - 1) * 1.3) * 0.12]), 0.0035, 48, 6), gold)
  addMesh(cap, turned([[0.017, 0], [0.015, 0.004], [0.009, 0.0045], [0.007, 0.008], [0, 0.0085]], 20), gold, [0, 0.062, 0.128], [Math.PI / 2 - 0.35, 0, 0])
  return cap
}
