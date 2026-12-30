import { CylinderGeometry, Group, MeshStandardNodeMaterial, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { createRelief, projectUv, roundedBox, sheet } from '../../scene/shapes.ts'
import { addMesh, markDynamic, mergeStatic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createRandom } from '../textures.ts'
import { createSmoke } from './grillBar.ts'
import { createCapybaras, createParkFence, createStraw } from './park.ts'
import { brush, createCagePanel, type PropModel } from './props.ts'

/** 獣舎の寸法（m）。fence は柵の奥行き、gapX は、異変で破られる1区画の中心。pool は湯船の中心と半径、bale は赤ちゃんの乗る藁の束 */
export const YARD = { fence: -1.9, gapX: -0.35, pool: { x: -1.55, z: 0.25, radius: 1.05 }, bale: { x: 0.6, z: 0.08, w: 0.98, h: 0.3, d: 0.46 } } as const

export interface CapybaraYard {
  object: Group
  /** 柵の1区画。ANM-38 では、格子が破られ、黒い獣が頭を出している */
  cage: PropModel
  update(time: number): void
}

/** ゆず湯につかる親と、藁の上の赤ちゃん2頭がいる、カピバラの獣舎。 */
export function createCapybaraYard(library: SurfaceLibrary): CapybaraYard {
  const object = markDynamic(new Group())
  const set = new Group()
  const { fence: back, gapX, pool } = YARD
  const gap = 0.78
  for (const side of [-1, 1]) {
    const fence = createParkFence(library, 5)
    fence.position.set(gapX + side * (gap / 2 + 2.5), 0, back)
    set.add(fence)
  }
  const cage = createCagePanel(library, createParkFence(library, gap), gap)
  cage.object.position.set(gapX, 0, back)
  object.add(cage.object)

  // 敷き藁と、水桶
  addMesh(set, new CylinderGeometry(1.35, 1.45, 0.04, 40), library.material('soil', 0xe8c878), [0.75, 0.012, -0.2]).scale.z = 0.72
  addMesh(set, createStraw(2600, [1.3, 0.92], 91), library.material('plant', 0xc8ac64), [0.75, 0.034, -0.2])
  const tub = library.material('paintedMetal', 0x8d979b, 0.4)
  addMesh(set, new CylinderGeometry(0.2, 0.17, 0.14, 32, 1, true), tub, [1.75, 0.07, -0.75])
  addMesh(set, new TorusGeometry(0.2, 0.009, 8, 32), tub, [1.75, 0.14, -0.75], [Math.PI / 2, 0, 0])
  addMesh(set, new CylinderGeometry(0.19, 0.19, 0.004, 32), new MeshStandardNodeMaterial({ color: 0x141d20, roughness: 0.06 }), [1.75, 0.115, -0.75])
  // 赤ちゃんの乗る、藁の束
  const { bale } = YARD
  addMesh(set, roundedBox([bale.w, bale.h, bale.d], 0.05, 0.5), library.material('soil', 0xffe49c), [bale.x, bale.h / 2, bale.z])
  addMesh(set, createStraw(520, [bale.w * 0.52, bale.d * 0.54], 94), library.material('plant', 0xc8ac64), [bale.x, bale.h, bale.z])
  addMesh(set, createStraw(620, [bale.w * 0.49, bale.h * 0.46], 95), library.material('plant', 0xb89c58), [bale.x, bale.h / 2, bale.z + bale.d / 2], [Math.PI / 2, 0, 0])
  for (const s of [-1, 1]) addMesh(set, worldBox(0.012, bale.h + 0.01, bale.d + 0.01), library.material('cloth', 0x6a4a30), [bale.x + s * bale.w * 0.27, bale.h / 2, bale.z])
  // 板を張り合わせた寝小屋と、波板の屋根
  const wood = library.material('wood', 0xb08a60)
  const post = library.material('wood', 0x8a6c4e)
  const [hx, hz] = [-1.95, -1.25]
  for (let i = 0; i < 6; i++) {
    const y = 0.08 + i * 0.155
    for (const s of [-1, 1]) addMesh(set, projectUv(worldBox(0.85, 0.148, 0.024), 0.9, false, i * 0.37 + s), wood, [hx + s * 0.65, y, hz], [0, Math.PI / 2, 0])
    addMesh(set, projectUv(worldBox(1.3, 0.148, 0.024), 0.9, false, i * 0.53), wood, [hx, y, hz - 0.41])
  }
  for (const s of [-1, 1]) for (const z of [0.41, -0.39]) addMesh(set, worldBox(0.07, 0.98, 0.07, 0.9), post, [hx + s * 0.64, 0.49, hz + z])
  addMesh(set, sheet(96, 1, [1.6, 1.12], 1, (u, v) => [hx - 0.8 + u * 1.6, 1.07 - v * 0.17 + Math.sin(u * 96 * (Math.PI / 4)) * 0.012, hz + 0.55 - v * 1.1]), library.material('paintedMetal', 0x5b6f66, 0.2))

  // 岩で囲った湯船
  const random = createRandom(92)
  const rock = library.material('granite', 0x8c887e)
  const lump = createRelief(93)
  for (let i = 0; i < 17; i++) {
    const a = (i / 17) * Math.PI * 2 + random() * 0.12
    const [sx, sy, sz] = [0.2 + random() * 0.09, 0.15 + random() * 0.07, 0.18 + random() * 0.07]
    const stone = new SphereGeometry(1, 14, 10)
    const position = stone.getAttribute('position')
    for (let k = 0; k < position.count; k++) {
      const [x, y, z] = [position.getX(k), position.getY(k), position.getZ(k)]
      const r = 1 + 0.16 * lump(x * 2 + i * 3, z * 2 + y * 2)
      position.setXYZ(k, x * sx * r, Math.min(y * r, 0.82) * sy, z * sz * r)
    }
    stone.computeVertexNormals()
    addMesh(set, projectUv(stone, 0.7), rock, [pool.x + Math.cos(a) * (pool.radius + 0.1), 0.12, pool.z + Math.sin(a) * (pool.radius + 0.1) * 0.8], [0, -a, 0])
  }
  mergeStatic(set)
  object.add(set)
  const water = addMesh(object, new CylinderGeometry(pool.radius + 0.06, pool.radius + 0.06, 0.01, 48), new MeshStandardNodeMaterial({ color: 0x3c5c58, roughness: 0.12 }), [pool.x, 0.2, pool.z])
  water.scale.z = 0.8
  water.castShadow = false
  // 浮かべたゆず
  const yuzu = brush(0.5)
  const floats = Array.from({ length: 15 }, (_, i) => {
    const [a, r] = [i * 2.4, Math.sqrt((i + 0.6) / 15) * pool.radius * 0.86]
    const fruit = markDynamic(new Group())
    yuzu(fruit, new SphereGeometry(0.047, 16, 12).scale(1, 0.86, 1), [0xc89a1c, 0xbc901a, 0xd0a428][i % 3])
    yuzu(fruit, new SphereGeometry(0.007, 6, 4), 0x4a5a24, [0, 0.04, 0])
    object.add(fruit)
    return { fruit, at: [pool.x + Math.cos(a) * r, 0.215, pool.z + Math.sin(a) * r * 0.78] as Vec3, phase: i * 1.3 }
  })
  for (const [x, z, w, h] of [[-0.35, -0.3, 1.1, 1.2], [0.3, 0.35, 1.2, 1]] as const) {
    const steam = createSmoke([w, h], 1, 0xc8ced0, 0.42)
    steam.position.set(pool.x + x, 0.2, pool.z + z)
    object.add(steam)
  }

  const animals = createCapybaras(library, 5)
  // 湯につかる2頭（沈めてある）と、藁の上の母親と赤ちゃん2頭
  const family = ([[pool.x - 0.25, -0.2, pool.z - 0.12, 0.7, 0.95], [pool.x + 0.42, -0.19, pool.z + 0.18, 1.9, 0.9], [1.16, 0.04, -0.62, -0.4, 1], [0.36, 0.31, 0.06, 0.75, 0.42], [0.84, 0.31, 0.1, -0.5, 0.38]] as const).map(([x, y, z, turn, scale], i) => {
    const animal = animals[i]
    animal.object.position.set(x, y, z)
    animal.object.rotation.y = turn
    animal.object.scale.setScalar(scale)
    object.add(animal.object)
    return { ...animal, phase: i * 2.1 }
  })
  return {
    object,
    cage,
    update(time) {
      for (const { head, phase } of family) {
        // ときどき鼻先を下げ、辺りを嗅ぐ
        head.rotation.x = 0.1 + 0.16 * Math.max(0, Math.sin(time * 0.55 + phase)) + 0.02 * Math.sin(time * 5 + phase)
        head.rotation.y = Math.sin(time * 0.37 + phase) * 0.18
      }
      for (const { fruit, at, phase } of floats) {
        fruit.position.set(at[0] + Math.sin(time * 0.3 + phase) * 0.02, at[1] + Math.sin(time * 1.3 + phase) * 0.006, at[2] + Math.cos(time * 0.26 + phase) * 0.02)
        fruit.rotation.set(Math.sin(time * 0.6 + phase) * 0.3, 0, Math.cos(time * 0.5 + phase) * 0.3)
      }
    },
  }
}
