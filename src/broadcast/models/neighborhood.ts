import { MeshStandardNodeMaterial, type Object3D, PlaneGeometry } from 'three/webgpu'
import { place } from '../fieldKit.ts'
import { addCable, addMesh, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createBicycle, createCurveMirror, createGarbageSpot, createJizoShrine, createNoticeStand, createPlanter, createStopSign, type CurveMirror } from './props.ts'
import { addPowerLines, createBlockWall, createHouse, createUtilityPole, createVendingMachine } from './street.ts'

/**
 * 自宅の近くの住宅街。夜の中継と、帰り道で同じ道を使う。道は Z 方向で、手前が +Z。道幅は 7.4m。
 * ends は、道の両側の家並みが終わる所（左・右）
 */
export const LANE = { half: 3.7, houseFront: 5.7, wall: 3.85, ends: [-40.3, -43.3] } as const

/** 街灯の灯具の位置と色 */
export const LANE_LAMPS: readonly { at: Vec3; tint: number }[] = [
  { at: [-2.3, 5.2, -4.2], tint: 0xe4efff },
  { at: [2.4, 5.2, -16], tint: 0xffd9a0 },
]

/** 家並み・ブロック塀・白線・電柱と電線・街灯の腕・自販機。 */
export function addLane(parent: Object3D, library: SurfaceLibrary): void {
  const paint = new MeshStandardNodeMaterial({ ...library.get('concrete'), color: 0xe6e6e0 })
  for (const x of [-2.35, 2.35]) {
    const line = addMesh(parent, new PlaneGeometry(0.13, 70), paint, [x, 0.006, -28], [-Math.PI / 2, 0, 0])
    line.castShadow = false
  }
  const wallTints = [0xc9bfa8, 0xaab2b4, 0xbfa995, 0xb7b9a8]
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const z = 1 - i * 9.4 - (side > 0 ? 3 : 0)
      const house = createHouse(library, { width: 7.4, depth: 7, wall: wallTints[(i + (side > 0 ? 2 : 0)) % 4], seed: 11 + i * 3 + side, litWindows: [1, 0, 2, 1, 0][(i + (side > 0 ? 1 : 0)) % 5] })
      house.position.set(side * LANE.houseFront, 0, z)
      if (side > 0) house.rotation.y = Math.PI
      parent.add(house)
      const wall = createBlockWall(library, 6.6, 1.25)
      wall.position.set(side * LANE.wall, 0, z + 1)
      parent.add(wall)
    }
    addMesh(parent, worldBox(0.3, 0.05, 70, 1.2), library.material('concrete', 0x8d8c86), [side * 3.55, 0.025, -28])
  }

  const poles: Vec3[] = [[-3.1, 0, -4.2], [-3.1, 0, -27], [3.2, 0, -16]]
  poles.forEach((at, i) => {
    const pole = createUtilityPole(library, i !== 1)
    pole.position.set(...at)
    parent.add(pole)
  })
  addPowerLines(parent, [-3.1, 0, 14], poles[0])
  addPowerLines(parent, poles[0], poles[1])
  const rubber = new MeshStandardNodeMaterial({ color: 0x0b0b0c, roughness: 0.6 })
  addCable(parent, [-3.1, 7.6, -4.2], [5.5, 5.8, -8], 0.4, 0.011, rubber)
  addCable(parent, [3.2, 7.6, -16], [-5.5, 5.8, -13], 0.4, 0.011, rubber)

  for (const [x, z] of [[-2.7, -4.2], [2.8, -16]]) addMesh(parent, worldBox(0.8, 0.05, 0.05), library.material('paintedMetal', 0x777c7e, 0.6), [x, 5.32, z])
  const machine = createVendingMachine(library, 0xa8202a, 21)
  machine.position.set(3.25, 0.05, -9.6)
  machine.rotation.y = -Math.PI / 2
  parent.add(machine)
}

/** 道端の小物。動く部品のある物は signs、まとめて描ける物は clutter へ入れる。haunted なら、鏡の中にだけ人が映せる（ANM-35 の跡）。 */
export function addRoadside(signs: Object3D, clutter: Object3D, library: SurfaceLibrary, haunted = false): { mirror: CurveMirror } {
  const mirror = createCurveMirror(library, 'town', haunted)
  place(signs, createStopSign(library).object, [-2.85, 0, -6.3], 0.25)
  place(signs, mirror.object, [2.7, 0, -12.5], -0.1)
  place(signs, createJizoShrine(library), [-3.05, 0, -9], 0.5)
  place(clutter, createNoticeStand(library), [-3.2, 0, -12.4], 0.6)
  place(clutter, createBicycle(library, 0x8a2f2f), [3.25, 0, -7.6], 0.12)
  place(clutter, createGarbageSpot(library), [3.2, 0, -14.6])
  for (const [x, z, h] of [[-3.45, -7.3, 0.7], [-3.45, -7.8, 0.5], [3.3, -11.2, 0.8]] as const) place(clutter, createPlanter(library, h), [x, 0, z])
  return { mirror }
}
