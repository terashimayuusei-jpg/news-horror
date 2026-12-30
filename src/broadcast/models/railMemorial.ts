import { CylinderGeometry, ExtrudeGeometry, Group, MeshStandardNodeMaterial, Shape, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { roundedBox, sheet } from '../../scene/shapes.ts'
import { addCable, addMesh, glow, type SurfaceLibrary, worldBox } from '../kit.ts'
import { brush } from './props.ts'
import { addRod } from './street.ts'

/** 線路脇の信号機。青が点いている。正面は +Z、原点は柱の足元。 */
export function createSignalPost(library: SurfaceLibrary): Group {
  const object = new Group()
  const steel = library.material('paintedMetal', 0x8a9094, 0.6)
  const black = brush(0.85)
  addMesh(object, new CylinderGeometry(0.07, 0.08, 4.6, 24), steel, [0, 2.3, 0])
  // 角の丸い背板と、灯の入る箱・上下の取り付け金具
  const plate = new Shape()
  plate.moveTo(-0.3, -0.42)
  plate.absarc(0, -0.42, 0.3, Math.PI, Math.PI * 2, false)
  plate.absarc(0, 0.42, 0.3, 0, Math.PI, false)
  black(object, new ExtrudeGeometry(plate, { depth: 0.025, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 20 }), 0x111315, [0, 3.9, 0.15])
  black(object, roundedBox([0.38, 1.16, 0.2], 0.04), 0x1a1d20, [0, 3.9, 0.06])
  for (const y of [3.45, 4.35]) black(object, worldBox(0.2, 0.06, 0.24), 0x24282b, [0, y, -0.03])
  for (const [y, tint, level] of [[4.28, 0x25e08a, 2.2], [3.9, 0x3c2a04, 0], [3.52, 0x3c0808, 0]] as const) {
    // 膨らんだレンズと、縁の輪・深い庇
    addMesh(object, new SphereGeometry(0.105, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1), level ? glow(tint, level) : new MeshStandardNodeMaterial({ color: tint, roughness: 0.5 }), [0, y, 0.175], [Math.PI / 2, 0, 0]).castShadow = false
    black(object, new TorusGeometry(0.113, 0.012, 8, 36), 0x24282b, [0, y, 0.182])
    for (const [r, flip] of [[0.126, 1], [0.12, -1]] as const) {
      black(object, sheet(24, 4, [1, 1], 1, (u, v) => {
        const a = (flip > 0 ? u : 1 - u) * Math.PI * 1.24 - Math.PI * 0.12
        return [Math.cos(a) * r, Math.sin(a) * r, v * (0.06 + 0.22 * Math.max(0, Math.sin(a) + 0.35) / 1.35)]
      }), 0x15181a, [0, y, 0.18])
    }
  }
  for (let y = 0.5; y < 3.2; y += 0.35) addRod(object, [-0.22, y, -0.05], [0.2, y, -0.05], 0.012, steel)
  return object
}

/** 単線の線路。Z 方向に伸び、原点は枕木の上の中央。架線の柱が並ぶ */
export function createRailLine(library: SurfaceLibrary, length: number): Group {
  const line = new Group()
  addMesh(line, worldBox(4.2, 0.3, length, 2), library.material('gravel', 0x8a867e), [0, -0.18, 0])
  const rail = library.material('paintedMetal', 0xa8a09a, 0.85)
  const sleeper = library.material('concrete', 0x8c8a84)
  for (const s of [-1, 1]) {
    addMesh(line, worldBox(0.065, 0.06, length), rail, [s * 0.535, 0.18, 0])
    addMesh(line, worldBox(0.03, 0.12, length), rail, [s * 0.535, 0.1, 0])
  }
  for (let z = -length / 2; z < length / 2; z += 0.65) addMesh(line, worldBox(1.9, 0.12, 0.22), sleeper, [0, 0.0, z])
  const steel = library.material('paintedMetal', 0x7c8286, 0.6)
  const wire = new MeshStandardNodeMaterial({ color: 0x1c1d1f, roughness: 0.6 })
  const masts = Array.from({ length: Math.floor(length / 14) + 1 }, (_, i) => length / 2 - 4 - i * 14)
  for (const [i, z] of masts.entries()) {
    addMesh(line, new CylinderGeometry(0.1, 0.13, 6.4, 12), library.material('concrete', 0x9a9894), [-2.5, 3.2, z])
    addRod(line, [-2.5, 5.4, z], [0.4, 5.4, z], 0.035, steel, 6)
    addRod(line, [-2.5, 6.2, z], [-0.2, 5.4, z], 0.022, steel, 6)
    addRod(line, [0, 5.4, z], [0, 4.9, z], 0.016, steel, 6)
    if (i === 0) continue
    addCable(line, [0, 4.9, z], [0, 4.9, z + 14], 0.05, 0.012, wire)
    addCable(line, [0, 5.4, z], [0, 5.4, z + 14], 0.38, 0.012, wire)
  }
  return line
}
