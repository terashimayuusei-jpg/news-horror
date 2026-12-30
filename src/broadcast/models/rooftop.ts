import { Color, CylinderGeometry, Group, MeshStandardNodeMaterial, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createFacade, createRandom } from '../textures.ts'
import { brush } from './props.ts'
import { addRod } from './street.ts'

/** 物干し竿の高さと、2列の竿の Z・柱の X（m） */
export const DRYING = { height: 1.98, rows: [0, -1.55], posts: [-1.95, 1.95] } as const

/** 集合住宅の屋上。床・立ち上がり・手すり・貯水槽・アンテナと、周りの家並み。原点は床。 */
export function createRooftop(library: SurfaceLibrary): Group {
  const roof = new Group()
  const [steel, matte] = [brush(0.4, 0.5), brush(0.9)]
  addMesh(roof, worldBox(13, 0.2, 11, 2.4), library.material('concrete', 0xa09c92), [0, -0.1, -1.4])
  // 防水の継ぎ目
  for (let i = 0; i < 6; i++) matte(roof, worldBox(13, 0.004, 0.022), 0x55554f, [0, 0.002, 2.6 - i * 1.7])
  for (let i = 0; i < 7; i++) matte(roof, worldBox(0.022, 0.004, 11), 0x55554f, [-5.1 + i * 1.7, 0.0025, -1.4])
  const parapet = library.material('weathered', 0xb0aca0)
  addMesh(roof, worldBox(13, 0.5, 0.2, 2.2), parapet, [0, 0.25, -6.4])
  for (const s of [-1, 1]) addMesh(roof, worldBox(0.2, 0.5, 11, 2.2), parapet, [s * 6.4, 0.25, -1.4])
  const rail = library.material('paintedMetal', 0x9aa19e, 0.4)
  for (const y of [0.82, 1.12]) {
    addRod(roof, [-6.4, y, -6.4], [6.4, y, -6.4], 0.021, rail)
    for (const s of [-1, 1]) addRod(roof, [s * 6.4, y, -6.4], [s * 6.4, y, 4], 0.021, rail)
  }
  for (let i = 0; i <= 9; i++) addRod(roof, [-6.4 + i * 1.422, 0.5, -6.4], [-6.4 + i * 1.422, 1.12, -6.4], 0.017, rail)
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) addRod(roof, [s * 6.4, 0.5, -5 + i * 1.45], [s * 6.4, 1.12, -5 + i * 1.45], 0.017, rail)

  // 物干しの柱と竿
  for (const z of DRYING.rows) {
    for (const x of DRYING.posts) {
      addMesh(roof, turned([[0, 0.16], [0.13, 0.16], [0.17, 0.13], [0.2, 0], [0, 0]], 28), library.material('concrete', 0xa8a499), [x, 0, z])
      addRod(roof, [x, 0.1, z], [x, DRYING.height + 0.12, z], 0.019, rail)
      steel(roof, pipe([[0, -0.03, 0], [0, -0.034, 0.03], [0, -0.012, 0.05], [0, 0.03, 0.052]], 0.008, 14, 8), 0x9a9ea0, [x, DRYING.height, z - 0.03])
    }
    steel(roof, new CylinderGeometry(0.0145, 0.0145, 4.3, 16).rotateZ(Math.PI / 2), 0x9fa5a3, [0, DRYING.height, z])
    for (const x of [-2.15, 2.15]) matte(roof, new SphereGeometry(0.0175, 12, 10), 0x3c6a78, [x, DRYING.height, z])
  }

  // 階段室と、貯水槽・アンテナ
  const shed = new Group()
  addMesh(shed, worldBox(2.3, 2.5, 2, 2.4), library.material('plaster', 0xb0a690), [0, 1.25, 0])
  addMesh(shed, worldBox(2.6, 0.14, 2.3, 2), parapet, [0, 2.56, 0])
  addMesh(shed, roundedBox([0.8, 1.9, 0.05], 0.005, 1.2), library.material('paintedMetal', 0x5c7472, 0.3), [0.4, 0.98, 1.01])
  steel(shed, new SphereGeometry(0.03, 16, 12), 0xa2a6a8, [0.7, 0.98, 1.06])
  shed.position.set(-4.7, 0, -3.8)
  roof.add(shed)
  const tank = new Group()
  addMesh(tank, roundedBox([1.7, 1.15, 1.3], 0.05, 1.4), library.material('paintedMetal', 0xa6aba4, 0.1), [0, 1.35, 0])
  for (const x of [-0.42, 0.42]) matte(tank, worldBox(0.018, 1.16, 1.312), 0x7b817c, [x, 1.35, 0])
  matte(tank, worldBox(1.712, 0.018, 1.312), 0x7b817c, [0, 1.35, 0])
  for (const x of [-0.7, 0.7]) for (const z of [-0.5, 0.5]) addRod(tank, [x, 0, z], [x, 0.78, z], 0.034, rail)
  addRod(tank, [0.95, 0, 0.2], [0.95, 1.7, 0.2], 0.03, rail)
  tank.position.set(4.4, 0, -4.4)
  roof.add(tank)
  const mast: Vec3 = [2.9, 0, -5.6]
  addRod(roof, mast, [mast[0], 3.6, mast[2]], 0.02, rail)
  addRod(roof, [mast[0] - 0.05, 3.4, mast[2] + 0.5], [mast[0] + 0.05, 3.4, mast[2] - 0.6], 0.009, rail)
  for (let i = 0; i < 9; i++) addRod(roof, [mast[0] - 0.24 + i * 0.012, 3.4, mast[2] + 0.45 - i * 0.12], [mast[0] + 0.24 - i * 0.012, 3.4, mast[2] + 0.45 - i * 0.12], 0.005, rail)

  // 周りの建物。屋上より低い家並みと、奥の棟
  const random = createRandom(86)
  const facades = [861, 862, 863].map((seed, i) => new MeshStandardNodeMaterial({ ...createFacade(seed, ['#b4aa98', '#a39c90', '#9aa0a2'][i], 0, false) }))
  const tiles = library.material('roofTile', 0x7c8288)
  for (let i = 0; i < 46; i++) {
    const [x, z, w] = [-52 + (i % 12) * 9.4 + random() * 4, -16 - Math.floor(i / 12) * 11 - random() * 6, 5.5 + random() * 4]
    const top = -5.5 + random() * 2.6
    addMesh(roof, worldBox(w, 8, 7, 12), facades[i % 3], [x, top - 4, z]).castShadow = false
    addMesh(roof, new CylinderGeometry(0.02, 0.76, 0.5, 4, 1).rotateY(Math.PI / 4).scale(w * 0.98, 3.4, 7.6), tiles, [x, top + 0.8, z]).castShadow = false
  }
  for (const [x, z, w, top] of [[-24, -66, 13, 3.4], [-6, -78, 10, 7.5], [13, -70, 15, 1.8], [33, -62, 11, 5.2], [50, -84, 14, 9], [-48, -80, 12, 6]] as const) addMesh(roof, worldBox(w, 24, 9, 13), facades[Math.floor(Math.abs(x)) % 3], [x, top - 12, z]).castShadow = false
  return roof
}

/** 洗濯ばさみ。原点は竿の中心で、口は下を向く。 */
export function addPeg(parent: Group, [x, y, z]: Vec3, tone: number): void {
  const resin = PEG
  for (const s of [-1, 1]) resin(parent, roundedBox([0.0125, 0.062, 0.007], 0.0024), tone, [x, y - 0.008, z + s * 0.0125], [s * 0.2, 0, 0])
  resin(parent, new TorusGeometry(0.0075, 0.0014, 6, 14).rotateY(Math.PI / 2), 0x8d9193, [x, y + 0.012, z])
}
const PEG = brush(0.45)

/** 竿に掛けたタオル。手前と奥に、同じ長さで垂れる。 */
export function addHangingTowel(parent: Group, library: SurfaceLibrary, x: number, z: number, width: number, drop: number, tone: number, seed: number): void {
  const relief = createRelief(seed)
  const cloth = library.material('cloth', tone).clone()
  cloth.side = 2
  addMesh(parent, sheet(22, 40, [width, drop * 2], 0.32, (u, v) => {
    const along = (v - 0.47) * drop * 2
    const over = Math.min(Math.abs(along) / 0.024, 1)
    const low = Math.max(Math.abs(along) - 0.018, 0)
    return [x + (u - 0.5) * width * (1 - 0.04 * low), DRYING.height + 0.017 - low, z + Math.sign(along) * 0.018 * over + low * (0.05 * Math.sin(u * 7 + seed) + 0.05) + 0.006 * relief(u * 5, along * 6)]
  }), cloth)
}

/** 洗濯かご。取り込む前の、畳んだ布が入っている。 */
export function createWickerBasket(): Group {
  const basket = new Group()
  const weave = brush(0.85)
  weave(basket, turned([[0, 0.012], [0.19, 0.01], [0.21, 0.02], [0.25, 0.27], [0.262, 0.28], [0.25, 0.29], [0.236, 0.275], [0.198, 0.03], [0, 0.026]], 40).scale(1.25, 1, 0.85), (x, y, z) => new Color(0x8c6c42).multiplyScalar(0.72 + 0.34 * Math.abs(Math.sin(Math.atan2(z, x) * 26 + (Math.floor(y * 40) % 2) * 1.5))))
  const relief = createRelief(87)
  for (const [i, tone] of [0x8d9aa2, 0xa6a498, 0x7f6e78].entries()) {
    const lump = new SphereGeometry(1, 26, 18)
    const position = lump.getAttribute('position')
    for (let k = 0; k < position.count; k++) {
      const [px, py, pz] = [position.getX(k), position.getY(k), position.getZ(k)]
      const swell = 1 + 0.16 * relief(px * 3 + i * 5, pz * 3 + py * 2)
      position.setXYZ(k, px * 0.15 * swell, py * 0.075 * swell, pz * 0.12 * swell)
    }
    lump.computeVertexNormals()
    weave(basket, lump, tone, [-0.11 + i * 0.11, 0.25 + (i % 2) * 0.03, 0.02 - i * 0.02])
  }
  return basket
}
