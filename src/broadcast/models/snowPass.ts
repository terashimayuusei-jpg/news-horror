import { Color, CylinderGeometry, DodecahedronGeometry, Group, InstancedMesh, MeshStandardNodeMaterial, Object3D } from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet } from '../../scene/shapes.ts'
import { addMesh, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3 } from '../kit.ts'
import { createRandom } from '../textures.ts'
import { brush } from './props.ts'

const SNOW = 0xc6ced9
/** 道幅の半分と、両脇の雪の壁の高さ（左は山側、右は谷側）。 */
export const PASS = { half: 2.9, wall: [1.15, 0.5] } as const

const relief = createRelief(131)

/** 道の中央の X。奥へ行くほど、山を回り込んで左へ曲がる */
export const passCenter = (z: number): number => (z < 0 ? -0.0085 * z * z : 0)

/** 峠道の地面の高さ（m）。削った雪の壁・山の斜面・谷への落ち込みまでを含む */
export function passLevel(x: number, z: number): number {
  const d = x - passCenter(z)
  const out = Math.abs(d) - PASS.half
  const rough = relief(x * 1.3, z * 1.3) * 0.5 + relief(x * 4.1, z * 4.1) * 0.22
  if (out < 0) {
    // 踏み固めた雪に、車輪の通った溝が2本ずつ
    const rut = Math.max(...[-2.1, -0.75, 0.75, 2.1].map((at) => Math.exp(-(((d - at) / 0.17) ** 2))))
    return 0.02 * rough - 0.035 * rut * (0.8 + 0.4 * relief(x, z * 0.6)) + 0.03 * smooth(-0.5, 0, out)
  }
  const [left, right] = PASS.wall
  const wall = (d < 0 ? left : right) * (1 + 0.24 * relief(z * 0.7, d < 0 ? 3 : 8) + 0.12 * relief(z * 2.6, 5))
  const bank = wall * smooth(0, d < 0 ? 0.42 : 0.6, out)
  if (d < 0) return bank + Math.max(0, out - 0.9) * 0.62 + 0.3 * rough * smooth(0.5, 3, out)
  return bank * (1 - 0.35 * smooth(0.8, 2, out)) + 0.12 * rough * smooth(0.3, 1, out) - Math.max(0, out - 2.4) * 0.75
}

/** 雪の峠道の地面。車輪の溝と、削った壁の断面だけ、汚れて暗い。 */
export function createPassGround(): Group {
  const ground = new Group()
  const surface = sheet(150, 150, [1, 1], 1, (u, v) => {
    const z = 10 - (v * 0.5 + v ** 3 * 0.5) * 95
    const t = u * 2 - 1
    const x = passCenter(z) + Math.sign(t) * (Math.abs(t) * 5.2 + Math.abs(t) ** 5 * 34)
    return [x, passLevel(x, z), z]
  })
  const [clean, dirty] = [new Color(SNOW), new Color(0x7f8288)]
  brush(0.86)(ground, surface, (x, y, z) => {
    const d = x - passCenter(z)
    const out = Math.abs(d) - PASS.half
    const rut = Math.max(...[-2.1, -0.75, 0.75, 2.1].map((at) => Math.exp(-(((d - at) / 0.2) ** 2))))
    const road = out < 0 ? 0.16 + 0.5 * rut + 0.18 * relief(x * 3, z * 2) : 0
    // 除雪車が削った壁には、積もった日ごとの層が見える
    const cut = out > -0.05 && out < 0.5 ? 0.2 + 0.2 * Math.sin(y * 24 + relief(z * 1.5, 2) * 2) : 0
    return clean.clone().multiplyScalar(0.97 + 0.05 * relief(x * 2, z * 2)).lerp(dirty, Math.max(0, Math.min(0.75, road + cut)))
  }).castShadow = false
  return ground
}

/** 壁の外に立つ、除雪の目印の棒と、谷側のガードレール。 */
export function createPassFurniture(library: SurfaceLibrary): Group {
  const parent = new Group()
  const [matte, steel] = [brush(0.6), brush(0.5, 0.35)]
  const rail = library.material('paintedMetal', 0x9aa1a6, 0.3)
  for (let z = 6; z > -62; z -= 7.5) {
    for (const s of [-1, 1]) {
      const x = passCenter(z) + s * (PASS.half + 0.75)
      const y = passLevel(x, z)
      for (let i = 0; i < 6; i++) matte(parent, new CylinderGeometry(0.028, 0.028, 0.34, 10), i % 2 ? 0xb4b8bc : 0xa82a1c, [x, y - 0.1 + i * 0.34, z])
      matte(parent, new DodecahedronGeometry(0.05, 0), SNOW, [x, y + 1.78, z]).scale.y = 0.6
    }
  }
  const at = (z: number, lift: number): Vec3 => [passCenter(z) + PASS.half + 1.12, 0.62 + lift, z]
  for (const lift of [-0.09, 0, 0.09]) addMesh(parent, pipe(Array.from({ length: 24 }, (_, i) => at(9 - i * 2.6, lift)), 0.055, 92, 6), rail)
  for (let z = 8; z > -50; z -= 2.6) {
    const [x, y] = at(z, 0)
    steel(parent, new CylinderGeometry(0.06, 0.06, 1.1, 12), 0x8d9499, [x + 0.08, y - 0.4, z])
    // 支柱の頭と、レールの上に積もった雪
    matte(parent, roundedBox([0.19, 0.1, 0.4 + (z % 2 === 0 ? 0.5 : 0.1)], 0.045), SNOW, [x, y + 0.17, z])
  }
  return parent
}

/** 転がった雪の塊。places は中心と大きさ */
export function createSnowLumps(places: readonly (readonly [x: number, y: number, z: number, size: number])[], seed: number): Group {
  const lumps = new Group()
  const matte = brush(0.88)
  const rough = createRelief(seed)
  places.forEach(([x, y, z, size], i) => {
    const lump = new DodecahedronGeometry(size, 2)
    const position = lump.getAttribute('position')
    for (let k = 0; k < position.count; k++) {
      const [px, py, pz] = [position.getX(k), position.getY(k), position.getZ(k)]
      const swell = 1 + 0.28 * rough((px / size) * 1.4 + i * 3, (py / size) * 1.4 + (pz / size) * 1.1)
      position.setXYZ(k, px * swell, py * swell * 0.78, pz * swell)
    }
    lump.computeVertexNormals()
    matte(lumps, lump, SNOW, [x, y, z], [i, i * 2.1, 0])
  })
  return lumps
}

/** 車の前に付ける、雪を押しのける板。幅は Z 方向、正面は +X。 */
export function createPlowBlade(paint: number): Group {
  const blade = new Group()
  const gloss = brush(0.42, 0.2)
  const matte = brush(0.8)
  const steel = brush(0.4, 0.6)
  const rust = createRelief(133)
  const wide = 3
  const curve = (v: number, lift = 0): readonly [number, number] => {
    const a = -0.5 + v * 1.9
    return [-0.42 * Math.cos(a) + 0.5 + lift, 0.06 + v * 1.16]
  }
  const coat = (_x: number, y: number, z: number): Color => new Color(paint).lerp(new Color(0x6a6258), Math.max(0, smooth(0.45, 0.05, y) * 0.8 + 0.4 * rust(z * 4, y * 6)))
  // 前の面は反り返り、裏に縦の骨が並ぶ
  gloss(blade, sheet(18, 14, [1, 1], 1, (u, v) => [...curve(v), wide * (0.5 - u)] as const), coat)
  gloss(blade, sheet(18, 14, [1, 1], 1, (u, v) => [...curve(v, -0.03), wide * (u - 0.5)] as const), coat)
  for (let i = 0; i < 7; i++) gloss(blade, roundedBox([0.16, 1.02, 0.05], 0.012), coat, [-0.02, 0.6, -wide / 2 + 0.12 + (i * (wide - 0.24)) / 6])
  steel(blade, roundedBox([0.05, 0.16, wide + 0.04], 0.01), 0x6c7174, [0.16, 0.09, 0])
  for (const s of [-1, 1]) matte(blade, pipe([[0, 0.5, s * 0.5], [-0.7, 0.62, s * 0.42]], 0.06, 3, 10), 0x1d2022)
  for (const s of [-1, 1]) matte(blade, new CylinderGeometry(0.014, 0.014, 0.9, 8), 0xc4581c, [0.1, 1.62, s * (wide / 2 - 0.06)])
  return blade
}

export interface SnowSpray {
  object: Group
  update(time: number): void
}

/** 板の前で巻き上がる雪。進む向きは +X、幅は Z 方向。 */
export function createSnowSpray(wide: number): SnowSpray {
  const object = markDynamic(new Group())
  // 板に押されて、丸まりながら脇へ流れる雪
  const roll = createRelief(134)
  const matte = brush(0.88)
  matte(object, sheet(44, 14, [1, 1], 1, (u, v) => {
    const a = Math.PI * (1.04 - v * 1.1)
    const z = (u - 0.5) * (wide + 0.5)
    const r = (0.34 + 0.2 * u) * (1 + 0.26 * roll(z * 4, a * 2) + 0.12 * roll(z * 11, a * 5))
    return [0.42 - Math.cos(a) * r, Math.max(-0.02, Math.sin(a) * r * 1.05), -z]
  }), (x, y, z) => new Color(SNOW).multiplyScalar(0.88 + 0.1 * smooth(0, 0.4, y) + 0.06 * roll(x * 9, z * 9)))
  mergeStatic(object)
  markDynamic(object)
  const count = 150
  const random = createRandom(135)
  const chips = markDynamic(new InstancedMesh(new DodecahedronGeometry(1, 1), new MeshStandardNodeMaterial({ color: SNOW, roughness: 0.9 }), count))
  chips.frustumCulled = false
  chips.raycast = () => {}
  const seeds = Array.from({ length: count }, () => ({ z: (random() - 0.35) * wide, up: 1.3 + random() * 1.9, out: 0.5 + random() * 1.5, side: 0.7 + random() * 2.1, phase: random(), size: 0.01 + random() ** 3 * 0.035, long: 0.7 + random() * 0.5 }))
  const pose = new Object3D()
  object.add(chips)
  return {
    object,
    update(time) {
      seeds.forEach(({ z, up, out, side, phase, size, long }, i) => {
        const t = ((time / long + phase) % 1) * long
        pose.position.set(0.55 + out * t, 0.35 + up * t - 4.6 * t * t, z + side * t)
        pose.rotation.set(t * 5 + i, t * 3, i)
        pose.scale.setScalar(size * smooth(0, 0.08, t))
        pose.updateMatrix()
        chips.setMatrixAt(i, pose.matrix)
      })
      chips.instanceMatrix.needsUpdate = true
    },
  }
}
