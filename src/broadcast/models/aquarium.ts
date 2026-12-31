import {
  AdditiveBlending,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Euler,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  type Texture,
  Vector3,
} from 'three/webgpu'
import { attribute, color, float, instanceIndex, positionGeometry, positionLocal, positionWorld, sin, smoothstep, texture, time as timeNode, uniform, uv, vec3 } from 'three/tsl'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { createNoiseVolume } from '../../scene/noiseVolume.ts'
import { addMesh, loft, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { brush, tinted } from './props.ts'

/** 水槽の窓。面は Z = 0 で、水は奥（-Z）にある。幅の半分・下端・上端・奥行き（m） */
export const TANK = { half: 4.2, bottom: 0.55, top: 3.75, depth: 7 } as const

const relief = createRelief(201)
const floorLevel = (x: number, z: number): number => TANK.bottom - 0.35 + 0.14 * relief(x * 0.7, z * 0.7) + 0.03 * relief(x * 3, z * 3) + 0.05 * -z

/** 水槽の前の、明かりを落とした広間。 */
export function createAquariumHall(library: SurfaceLibrary): Group {
  const hall = new Group()
  addMesh(hall, worldBox(18, 0.1, 12, 2), library.material('carpet', 0x4a5266), [0, -0.05, 6])
  const wall = library.material('interior', 0x4c5a70)
  const trim = library.material('paintedMetal', 0x2a3340, 0.3)
  // 窓の周りの壁
  addMesh(hall, worldBox(18, TANK.bottom, 0.3, 2.4), wall, [0, TANK.bottom / 2, -0.02])
  addMesh(hall, worldBox(18, 1.6, 0.3, 2.4), wall, [0, TANK.top + 0.8, -0.02])
  for (const s of [-1, 1]) {
    addMesh(hall, worldBox(4.8, 5.4, 0.3, 2.4), wall, [s * (TANK.half + 2.4), 2.7, -0.02])
    addMesh(hall, worldBox(0.3, 5.4, 12, 2.4), wall, [s * 8.2, 2.7, 6])
    addMesh(hall, roundedBox([0.14, TANK.top - TANK.bottom + 0.28, 0.42], 0.03), trim, [s * (TANK.half + 0.05), (TANK.top + TANK.bottom) / 2, 0.02])
  }
  for (const y of [TANK.bottom - 0.05, TANK.top + 0.05]) addMesh(hall, roundedBox([TANK.half * 2 + 0.24, 0.14, 0.42], 0.03), trim, [0, y, 0.02])
  // 客が寄りかかる手すりと、足元の間接照明
  const steel = library.material('paintedMetal', 0x8c969e, 0.7)
  addMesh(hall, new CylinderGeometry(0.026, 0.026, TANK.half * 2, 14).rotateZ(Math.PI / 2), steel, [0, 0.72, 0.62])
  for (let i = 0; i <= 6; i++) addMesh(hall, new CylinderGeometry(0.02, 0.02, 0.72, 12), steel, [-TANK.half + (i * TANK.half) / 3, 0.36, 0.62])
  return hall
}

/** 水の中の底と岩組み・海藻・奥の壁。 */
export function createSeabed(): Group {
  const bed = new Group()
  const matte = brush(0.95)
  // 揺れる水面が、砂と岩に光の網を落とす
  const sand = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 })
  const noiseAt = createNoiseVolume()
  const net = noiseAt(vec3(positionWorld.xz.mul(1.3), timeNode.mul(0.22)), 2).abs()
  sand.emissiveNode = color(0x7fd0e8).mul(smoothstep(0.1, 0, net)).mul(0.22)
  addMesh(bed, tinted(sheet(80, 60, [1, 1], 1, (u, v) => {
    const [x, z] = [(u - 0.5) * 16, -0.16 - v * TANK.depth]
    return [x, floorLevel(x, z), z]
  }), (x, _y, z) => new Color(0x9a927a).multiplyScalar(0.9 + 0.14 * relief(x * 5, z * 5))), sand).castShadow = false
  const random = createRandom(202)
  const rock = (x: number, y: number, z: number, size: Vec3, seed: number): void => {
    const ball = new DodecahedronGeometry(1, 8)
    ball.deleteAttribute('normal')
    ball.deleteAttribute('uv')
    // 面ごとに分かれた頂点をつなぎ、丸みを付ける
    const lump = mergeVertices(ball, 1e-4)
    const position = lump.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      const [px, py, pz] = [position.getX(i), position.getY(i), position.getZ(i)]
      const swell = 1 + 0.32 * relief(px * 1.6 + seed, py * 1.6 + pz) + 0.14 * relief(px * 4 + seed, py * 4 + pz * 3) + 0.06 * relief(px * 10, py * 10 + pz * 9) + 0.022 * relief(px * 24, py * 24 + pz * 21)
      position.setXYZ(i, px * swell * size[0], py * swell * size[1], pz * swell * size[2])
    }
    lump.computeVertexNormals()
    // 上の面には、珊瑚や藻が付く
    matte(bed, lump, (px, py, pz) => new Color(0x5a5a56).lerp(new Color([0x7a5a70, 0x5a7048, 0x8a6a48][seed % 3]), Math.max(0, smooth(0, size[1], py) * 0.9 + 0.5 * relief(px * 5, pz * 5 + py))).multiplyScalar(0.8 + 0.3 * relief(px * 9, py * 9 + pz)), [x, y, z], [0, seed, 0])
  }
  const rocks: readonly (readonly [number, number, number, number])[] = [[-3.4, -4.4, 1.5, 1.7], [-2.2, -5, 1.1, 1.1], [3.3, -4.6, 1.4, 1.9], [2.1, -5.3, 1.2, 1.2], [0.4, -5.8, 1.6, 0.8], [-4.4, -2.6, 0.9, 0.9], [4.5, -2.4, 0.9, 1.1], [3.1, -2.9, 0.45, 0.4], [-2.6, -2.7, 0.4, 0.35]]
  rocks.forEach(([x, z, wide, tall], i) => rock(x, floorLevel(x, z) + tall * 0.35, z, [wide, tall, wide * 0.7], i + 1))
  // 揺れる海藻
  const weed = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.8, side: DoubleSide })
  const bend = positionLocal.y.sub(0.2).max(0)
  weed.positionNode = positionLocal.add(vec3(sin(timeNode.mul(0.9).add(positionLocal.x.mul(1.7)).add(positionLocal.y.mul(1.2))).mul(bend).mul(0.07), 0, sin(timeNode.mul(0.7).add(positionLocal.x.mul(3))).mul(bend).mul(0.05)))
  const blades: BufferGeometry[] = []
  for (const [cx, cz, count, tall] of [[-3.0, -3.1, 16, 1.3], [-1.6, -4.8, 12, 0.9], [2.6, -3.9, 16, 1.5], [3.9, -2.2, 10, 0.8]] as const) {
    for (let i = 0; i < count; i++) {
      const [x, z, high, turn] = [cx + (random() - 0.5) * 0.8, cz + (random() - 0.5) * 0.5, tall * (0.6 + random() * 0.5), random() * 6]
      const tone = new Color(0x4a6a34).multiplyScalar(0.7 + random() * 0.6)
      blades.push(tinted(sheet(2, 10, [1, 1], 1, (u, v) => {
        const across = (u - 0.5) * 0.055 * Math.sin(Math.PI * (0.12 + v * 0.86))
        return [x + Math.cos(turn) * across + 0.08 * Math.sin(v * 4 + turn), floorLevel(x, z) + v * high, z + Math.sin(turn) * across]
      }), tone))
    }
  }
  const weeds = addMesh(bed, mergeGeometries(blades), weed)
  weeds.castShadow = false
  markDynamic(weeds)
  return bed
}

/** 水面から差し込む光の筋。 */
export function createLightShafts(): Group {
  const shafts = markDynamic(new Group())
  const noiseAt = createNoiseVolume()
  for (const [i, z] of [-1.6, -3.4].entries()) {
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false })
    const at = uv()
    // 斜めに傾いた筋が、ゆっくり太さを変える
    const across = at.x.mul(7).add(at.y.mul(1.4)).add(i * 3.1)
    const beam = smoothstep(0.02, 0.5, noiseAt(vec3(across, timeNode.mul(0.07).add(i * 2), 0.5), 2))
    material.colorNode = color(0x6fc4e4).mul(beam).mul(at.y.pow(1.5)).mul(0.2)
    const plane = new Mesh(new PlaneGeometry(TANK.half * 2.6, TANK.top + 0.2), material)
    plane.position.set(0, (TANK.top + 0.2) / 2 + 0.2, z)
    plane.raycast = () => {}
    shafts.add(plane)
  }
  return shafts
}

/** 横から見た輪郭（鼻先が +X）で作る魚。profile は、位置・上・下・厚みの半分。長さは1。尾ほど大きく揺れるよう、X を残す */
function createFishGeometry(paint: (x: number, y: number) => Color, deep: number, close: boolean): BufferGeometry {
  const body = sheet(14, 20, [1, 1], 1, (u, v) => {
    const a = -u * Math.PI * 2
    const high = deep * Math.sin(Math.PI * Math.min(1, v ** 0.62)) ** 0.85 * (1 - 0.25 * v) + 0.012
    return [0.5 - v * 0.86, Math.cos(a) * high, Math.sin(-a) * high * 0.36]
  })
  const fin = (points: readonly (readonly [number, number])[]): BufferGeometry[] => {
    // 薄い膜は、裏からも見えるよう2枚重ねる
    const [a, b, c, d] = points
    const one = (z: number): BufferGeometry => sheet(3, 3, [1, 1], 1, (u, v) => {
      const mix = (p: number): number => (a[p] * (1 - u) + b[p] * u) * (1 - v) + (d[p] * (1 - u) + c[p] * u) * v
      return [mix(0), mix(1), z]
    })
    const back = one(-0.001)
    back.setIndex(Array.from(back.getIndex()?.array ?? []).reverse())
    back.computeVertexNormals()
    return [one(0.001), back]
  }
  // 間近を泳ぐ魚は、ひれの縁を丸くする
  const arched = (from: number, to: number, base: number, tall: number): BufferGeometry[] => {
    const one = (z: number): BufferGeometry => sheet(10, 3, [1, 1], 1, (u, v) => [from + (to - from) * u - v * 0.07, base * Math.sin(Math.PI * (0.2 + 0.55 * (1 - u))) + tall * v * Math.sin(Math.PI * Math.min(u * 0.86 + 0.1, 1)) ** 0.6, z])
    const back = one(-0.001)
    back.setIndex(Array.from(back.getIndex()?.array ?? []).reverse())
    back.computeVertexNormals()
    return [one(0.001), back]
  }
  const upright = close ? arched(0.2, -0.27, deep * 0.86, deep * 0.55) : fin([[-0.2, deep * 0.5], [0.18, deep * 0.85], [0.08, deep * 1.45], [-0.24, deep * 0.8]])
  const parts = [
    body,
    ...fin([[-0.32, 0.02], [-0.32, 0.03], [-0.5, deep * 1.15], [-0.43, 0]]),
    ...fin([[-0.32, -0.03], [-0.32, -0.02], [-0.43, 0], [-0.5, -deep * 1.15]]),
    ...upright,
    ...fin([[-0.05, -deep * 0.8], [-0.24, -deep * 0.42], [-0.28, -deep * 0.75], [-0.12, -deep * 1.25]]),
  ].map((part) => tinted(part, (x, y) => paint(x, y)))
  const eyes = [-1, 1].map((s) => tinted(new SphereGeometry(deep * 0.13, 8, 6).translate(0.41, deep * 0.12, s * deep * 0.2), 0x0a0c0e))
  return mergeGeometries([...parts, ...eyes])
}

interface School {
  count: number
  /** 体長（m） */
  length: number
  deep: number
  paint: (x: number, y: number) => Color
  /** 群れの回る中心・輪の半径（X・Y・Z）・群れの厚み・回る速さ */
  center: Vec3
  ring: Vec3
  spread: number
  pace: number
  /** true なら、群れにならず水槽じゅうに散る */
  loose?: boolean
}

export interface Fishes {
  object: Group
  update(time: number): void
}

/** ANM-98 で、窓のこちら側の広間を泳ぐ魚と、放置した後の自室を泳ぐ魚。広さだけが違う */
export type FishRoom = 'tank' | 'hall' | 'bedroom'

/** 群れで回る魚。尾は、頂点を曲げて振る。 */
export function createFishes(room: FishRoom = 'tank'): Fishes {
  const object = markDynamic(new Group())
  const silver = (x: number, y: number): Color => new Color(0x9fb2bc).lerp(new Color(0x23404e), smooth(0.005, 0.07, y)).lerp(new Color(0xd8e2e6), smooth(0, -0.06, y) * 0.6).multiplyScalar(0.95 + 0.05 * Math.sin(x * 60))
  const striped = (x: number, y: number): Color => new Color(Math.sin(x * 22 + 1) > 0.25 ? 0x1c2024 : 0xc8b458).multiplyScalar(1 - 1.4 * Math.max(0, y))
  const red = (x: number, y: number): Color => new Color(0xa8503c).lerp(new Color(0xd8b8a0), smooth(0, -0.12, y)).multiplyScalar(0.95 + 0.08 * Math.sin(x * 40))
  const tank: readonly School[] = [
    { count: 300, length: 0.19, deep: 0.115, paint: silver, center: [-0.4, 2.55, -3.3], ring: [2.7, 0.35, 1.35], spread: 0.42, pace: 0.24 },
    { count: 34, length: 0.24, deep: 0.27, paint: striped, center: [0.2, 1.5, -2.6], ring: [3, 0.5, 1.3], spread: 0.6, pace: -0.12, loose: true },
    { count: 13, length: 0.52, deep: 0.2, paint: red, center: [0, 1.85, -3.6], ring: [3.4, 0.7, 1.5], spread: 0.5, pace: 0.085, loose: true },
  ]
  const rooms: Readonly<Record<FishRoom, readonly School[]>> = {
    tank,
    hall: [
      { ...tank[1], count: 9, center: [-0.1, 1.72, 0.72], ring: [2.6, 0.42, 0.2], spread: 0.3, pace: -0.15 },
      { ...tank[2], count: 3, center: [-0.2, 2, 0.62], ring: [3, 0.36, 0.16], spread: 0.2, pace: 0.11 },
      { ...tank[0], count: 46, center: [-0.4, 2.15, 0.62], ring: [2.9, 0.24, 0.2], spread: 0.18, pace: 0.2 },
    ],
    bedroom: [
      { ...tank[1], count: 14, center: [0, 1.25, -0.95], ring: [1.15, 0.5, 0.6], spread: 0.22, pace: -0.3 },
      { ...tank[2], count: 3, center: [0, 1.2, -1.2], ring: [1.2, 0.4, 0.3], spread: 0.2, pace: 0.22 },
      { ...tank[0], count: 70, center: [0, 1.75, -1.1], ring: [1.25, 0.22, 0.55], spread: 0.2, pace: 0.42 },
    ],
  }
  const schools = rooms[room]
  const [matrix, at, turn, angles, scale] = [new Matrix4(), new Vector3(), new Quaternion(), new Euler(), new Vector3()]
  const swim = schools.map(({ count, length, deep, paint, center, ring, spread, pace, loose }, k) => {
    const material = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.15 })
    const phase = float(instanceIndex).mul(1.7)
    const along = positionGeometry.x
    const wag = sin(timeNode.mul(loose ? 5 : 9).add(phase).add(along.mul(5))).mul(float(0.5).sub(along).pow(2)).mul(0.13)
    // positionLocal は、1匹ごとの向きと位置を掛けた後の値なので、体の横の向き（side）を別に渡して曲げる
    const side = attribute<'vec2'>('side', 'vec2')
    material.positionNode = positionLocal.add(vec3(side.x, 0, side.y).mul(wag))
    const shape = createFishGeometry(paint, deep, room !== 'tank')
    const sides = new InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(DynamicDrawUsage)
    shape.setAttribute('side', sides)
    const mesh = new InstancedMesh(shape, material, count)
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.raycast = () => {}
    object.add(mesh)
    const random = createRandom(210 + k)
    const members = Array.from({ length: count }, () => ({
      lag: loose ? random() * Math.PI * 2 : (random() + random() - 1) * 1.15,
      off: [(random() - 0.5) * 2, (random() + random() - 1) * 1.3, (random() - 0.5) * 2] as const,
      size: length * (0.82 + random() * 0.36),
      sway: random() * 6,
    }))
    return (time: number): void => {
      members.forEach(({ lag, off, size, sway }, i) => {
        const a = time * pace + lag
        const drift = 0.12 * Math.sin(time * 0.5 + sway)
        at.set(
          center[0] + Math.sin(a) * ring[0] + off[0] * spread,
          center[1] + Math.sin(a * 2 + sway * 0.1) * ring[1] + off[1] * spread + drift,
          center[2] + Math.cos(a) * ring[2] + off[2] * spread * 0.55,
        )
        // 進む向きへ、鼻先を向ける
        const [dx, dz] = [Math.cos(a) * ring[0] * pace, -Math.sin(a) * ring[2] * pace]
        const climb = 2 * Math.cos(a * 2 + sway * 0.1) * ring[1] * pace
        const heading = Math.atan2(-dz, dx)
        sides.setXY(i, Math.sin(heading) * size, Math.cos(heading) * size)
        angles.set(0, heading, Math.atan2(climb, Math.hypot(dx, dz)) * 0.8, 'YXZ')
        matrix.compose(at, turn.setFromEuler(angles), scale.setScalar(size))
        mesh.setMatrixAt(i, matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
      sides.needsUpdate = true
    }
  })
  return {
    object,
    update(time) {
      for (const move of swim) move(time)
    },
  }
}

/** ゆっくり羽ばたくように泳ぐエイ。頭は +X。 */
export function createRay(): Fishes {
  const object = markDynamic(new Group())
  const skin = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.6 })
  const beat = uniform(0)
  const wide = positionLocal.z.abs()
  skin.positionNode = positionLocal.add(vec3(0, sin(beat.sub(positionLocal.x.mul(2.4))).mul(wide.pow(1.6)).mul(0.42), 0))
  const wing = (top: boolean): BufferGeometry => tinted(sheet(40, 20, [1, 1], 1, (u, v) => {
    const s = (u * 2 - 1) * (top ? 1 : -1)
    const side = Math.abs(s)
    // 菱形の体。縁へ向かって薄くなる
    const [front, back] = [0.36 - 0.36 * side ** 1.35 + 0.03, -0.34 + 0.3 * side ** 1.7]
    const x = front + (back - front) * v
    const thick = 0.075 * (1 - side) ** 0.8 * Math.sin(Math.PI * (0.06 + 0.9 * v)) ** 0.7
    return [x, (top ? 1 : -0.6) * thick, s * 0.56]
  }), (x, _y, z) => (top ? new Color(0x4c4a42).multiplyScalar(0.8 + 0.35 * relief(x * 16, z * 16)) : new Color(0xb8b8b0)))
  for (const top of [true, false]) addMesh(object, wing(top), skin)
  addMesh(object, tinted(pipe([[-0.3, 0.01, 0], [-0.6, 0.02, 0.02], [-0.95, 0, -0.02], [-1.25, 0.02, 0]], 0.012, 24, 7), 0x3a3832), skin)
  for (const s of [-1, 1]) addMesh(object, tinted(new SphereGeometry(0.022, 10, 8).translate(0.2, 0.075, s * 0.07), 0x14140f), skin)
  return {
    object,
    update(time) {
      beat.value = time * 2.1
      // 水槽を大きく往復する
      const a = time * 0.13 + 2.2
      object.position.set(Math.sin(a) * 3.1, 2.55 + 0.3 * Math.sin(time * 0.31), -1.7 - 0.75 * Math.cos(a * 2))
      const [dx, dz] = [Math.cos(a) * 3.1, 1.5 * Math.sin(a * 2)]
      object.rotation.set(0.12, Math.atan2(-dz, dx), 0.1 * Math.cos(time * 0.31), 'YXZ')
    },
  }
}

export interface Diver {
  /** 原点は体の中心。顔は +Z を向き、ブラシを持つ手が窓へ伸びる */
  object: Group
  update(time: number): void
}

/** 窓をブラシで磨くダイバー。全身を覆う潜水服なので、肌は見えない。 */
export function createDiver(library: SurfaceLibrary, trim: number): Diver {
  const object = markDynamic(new Group())
  const body = new Group()
  object.add(body)
  const suit = library.material('cloth', 0x4a545e)
  const [gloss, matte, steel] = [brush(0.3, 0.1), brush(0.75), brush(0.32, 0.6)]
  // 立ち泳ぎの胴。わずかに前へ傾く
  addMesh(body, loft([
    { center: [0, -0.16, -0.02], rx: 0.15, rz: 0.115 }, { center: [0, -0.02, 0], rx: 0.158, rz: 0.12 }, { center: [0, 0.16, 0.01], rx: 0.162, rz: 0.122 },
    { center: [0, 0.32, 0], rx: 0.188, rz: 0.128 }, { center: [0, 0.42, -0.01], rx: 0.15, rz: 0.1 }, { center: [0, 0.48, 0], rx: 0.07, rz: 0.07 },
  ], 0.3, 0.003, 36), suit)
  // 頭を覆うフードと、水中めがね・レギュレーター
  const head = new Group()
  head.position.set(0, 0.6, 0.02)
  head.rotation.x = 0.06
  body.add(head)
  addMesh(head, new SphereGeometry(1, 32, 24).scale(0.098, 0.125, 0.115), suit)
  gloss(head, roundedBox([0.155, 0.082, 0.05], 0.024), 0x17191c, [0, 0.022, 0.1])
  gloss(head, roundedBox([0.128, 0.056, 0.008], 0.004), 0x3c5a68, [0, 0.022, 0.1255])
  gloss(head, roundedBox([0.03, 0.05, 0.03], 0.012), 0x17191c, [0, -0.014, 0.128])
  matte(head, pipe([[-0.076, 0.02, 0.09], [-0.104, 0.024, 0], [0, 0.03, -0.114], [0.104, 0.024, 0], [0.076, 0.02, 0.09]], 0.008, 30, 6), 0x101214)
  gloss(head, new CylinderGeometry(0.034, 0.038, 0.03, 24).rotateX(Math.PI / 2), 0x1e2226, [0, -0.068, 0.128])
  gloss(head, new CylinderGeometry(0.02, 0.02, 0.004, 20).rotateX(Math.PI / 2), trim, [0, -0.068, 0.145])
  // 背中の空気の筒と、口へ回る管・浮き具の帯
  steel(body, turned([[0, -0.24], [0.07, -0.235], [0.088, -0.2], [0.088, 0.24], [0.07, 0.29], [0.028, 0.32], [0.028, 0.36], [0, 0.36]], 28), 0xb8b49a, [0, 0.12, -0.215])
  steel(body, new CylinderGeometry(0.03, 0.03, 0.09, 16).rotateZ(Math.PI / 2), 0x7c8488, [0, 0.49, -0.215])
  matte(body, pipe([[0.03, 0.49, -0.2], [0.16, 0.52, -0.1], [0.17, 0.52, 0.06], [0.06, 0.528, 0.15]], 0.0115, 30, 8), 0x101214)
  matte(body, pipe([[-0.03, 0.49, -0.2], [-0.19, 0.42, -0.1], [-0.17, 0.2, 0.1], [-0.12, 0.08, 0.14]], 0.0095, 30, 8), 0x101214)
  for (const s of [-1, 1]) {
    matte(body, pipe([[s * 0.08, 0.44, -0.12], [s * 0.1, 0.45, 0.02], [s * 0.105, 0.32, 0.118], [s * 0.115, 0.12, 0.128], [s * 0.13, -0.02, 0.1]], 0.02, 30, 8), trim)
    matte(body, roundedBox([0.09, 0.13, 0.05], 0.02), 0x1c2024, [s * 0.1, 0.03, 0.12])
  }
  matte(body, pipe(Array.from({ length: 12 }, (_, i): Vec3 => [Math.sin((i / 12) * 6.283) * 0.158, -0.06, Math.cos((i / 12) * 6.283) * 0.12]), 0.018, 48, 8, true), 0x14171a)
  // 左手は手すり代わりに窓へ添え、右手でブラシを動かす
  const glove = (parent: Group, at: Vec3): void => {
    matte(parent, new SphereGeometry(1, 16, 12).scale(0.036, 0.044, 0.024), 0x2c3238, at)
    for (let i = 0; i < 4; i++) matte(parent, pipe([[at[0] - 0.024 + i * 0.016, at[1] + 0.03, at[2]], [at[0] - 0.028 + i * 0.019, at[1] + 0.062, at[2] + 0.012], [at[0] - 0.029 + i * 0.02, at[1] + 0.084, at[2] + 0.016]], 0.0088, 8, 8), 0x2c3238)
  }
  const steady = new Group()
  addMesh(steady, loft([{ center: [-0.17, 0.36, 0], rx: 0.058, rz: 0.058 }, { center: [-0.26, 0.24, 0.1], rx: 0.05, rz: 0.05 }, { center: [-0.3, 0.26, 0.24], rx: 0.042, rz: 0.042 }, { center: [-0.31, 0.35, 0.36], rx: 0.03, rz: 0.03 }], 0.3, 0.002, 20), suit)
  glove(steady, [-0.312, 0.385, 0.385])
  body.add(steady)
  const arm = new Group()
  arm.position.set(0.17, 0.36, 0)
  addMesh(arm, loft([{ center: [0, 0, 0], rx: 0.058, rz: 0.058 }, { center: [0.12, -0.04, 0.12], rx: 0.05, rz: 0.05 }, { center: [0.19, 0.06, 0.25], rx: 0.042, rz: 0.042 }, { center: [0.21, 0.13, 0.35], rx: 0.031, rz: 0.031 }], 0.3, 0.002, 20), suit)
  glove(arm, [0.212, 0.16, 0.366])
  gloss(arm, roundedBox([0.24, 0.096, 0.026], 0.011), 0xc8742c, [0.216, 0.2, 0.404])
  const bristle = createRandom(214)
  for (let i = 0; i < 24; i++) for (let k = 0; k < 5; k++) matte(arm, new CylinderGeometry(0.0034, 0.0026, 0.032, 5).rotateX(Math.PI / 2 + (bristle() - 0.5) * 0.4), new Color(0x8c8a72).multiplyScalar(0.7 + bristle() * 0.5), [0.216 - 0.094 + i * 0.0082 + (bristle() - 0.5) * 0.004, 0.2 - 0.026 + k * 0.013 + (bristle() - 0.5) * 0.005, 0.431])
  mergeStatic(arm)
  body.add(markDynamic(arm))
  // ゆっくり水を蹴る脚と、足ひれ
  const legs = [-1, 1].map((s) => {
    const leg = new Group()
    leg.position.set(s * 0.08, -0.14, -0.02)
    addMesh(leg, loft([{ center: [0, 0.02, 0], rx: 0.085, rz: 0.09 }, { center: [0, -0.2, 0.01], rx: 0.073, rz: 0.078 }, { center: [0, -0.4, -0.02], rx: 0.058, rz: 0.06 }, { center: [0, -0.62, -0.09], rx: 0.05, rz: 0.054 }, { center: [0, -0.78, -0.16], rx: 0.038, rz: 0.04 }], 0.3, 0.002, 24), suit)
    gloss(leg, sheet(10, 14, [1, 1], 1, (u, v) => [(u - 0.5) * (0.085 + 0.12 * v), -0.8 - v * 0.38, -0.15 - v * 0.17 + 0.006 * Math.cos(u * 25)]), trim)
    gloss(leg, sheet(10, 14, [1, 1], 1, (u, v) => [(0.5 - u) * (0.085 + 0.12 * v), -0.8 - v * 0.38, -0.155 - v * 0.17 + 0.006 * Math.cos(u * 25)]), trim)
    gloss(leg, loft([{ center: [0, -0.74, -0.14], rx: 0.044, rz: 0.05 }, { center: [0, -0.82, -0.16], rx: 0.052, rz: 0.04 }, { center: [0, -0.88, -0.185], rx: 0.055, rz: 0.018 }], 0.3, 0, 18), 0x15181b)
    mergeStatic(leg)
    body.add(markDynamic(leg))
    return leg
  })
  mergeStatic(body)
  const breath = createBreath([0.05, 0.54, 0.14])
  object.add(breath.object)
  return {
    object,
    update(time) {
      body.rotation.set(0.2 + 0.05 * Math.sin(time * 0.8), 0.06 * Math.sin(time * 0.5), 0.05 * Math.sin(time * 0.63))
      body.position.y = 0.03 * Math.sin(time * 0.7)
      // 小さな円を描いて磨く
      arm.rotation.set(-0.1 * Math.cos(time * 4.2), 0.24 * Math.sin(time * 4.2) + 0.1 * Math.sin(time * 0.6), 0)
      legs.forEach((leg, i) => (leg.rotation.x = 0.16 + 0.3 * Math.sin(time * 1.7 + i * Math.PI)))
      breath.update(time)
    },
  }
}

/** 口元から、間を置いて昇る泡。at は口の位置。 */
export function createBreath([mouthX, mouthY, mouthZ]: Vec3): { object: InstancedMesh; update(time: number): void } {
  const bubble = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0xbfe6f4 })
  bubble.opacityNode = attribute<'vec3'>('normal', 'vec3').z.abs().oneMinus().mul(0.7).add(0.16)
  const count = 54
  const bubbles = new InstancedMesh(new SphereGeometry(1, 10, 8), bubble, count)
  bubbles.frustumCulled = false
  bubbles.raycast = () => {}
  const random = createRandom(215)
  const seeds = Array.from({ length: count }, () => ({ lag: random() * 0.9, burst: Math.floor(random() * 3), x: (random() - 0.5) * 2, z: (random() - 0.5) * 2, size: 0.006 + random() ** 2 * 0.02 }))
  const matrix = new Matrix4()
  return {
    object: markDynamic(bubbles),
    update(time) {
      seeds.forEach(({ lag, burst, x, z, size }, i) => {
        const age = ((time * 0.33 + burst / 3) % 1) * 3 - lag
        const up = age * (0.75 + size * 9)
        const near = Math.min(1, Math.max(0, age * 2))
        const wide = 0.03 + up * 0.09
        const r = age > 0 && up < 2.6 ? size * near * (1 + up * 0.25) : 0
        matrix.makeScale(r, r * 0.8, r).setPosition(mouthX + x * wide + 0.03 * Math.sin(age * 7 + i), mouthY + up, mouthZ + z * wide * 0.5)
        bubbles.setMatrixAt(i, matrix)
      })
      bubbles.instanceMatrix.needsUpdate = true
    },
  }
}

/** ANM-98: 水の満ちた所の、床と壁で揺れる光の網。fine は網の細かさ、level は明るさ（0〜1） */
export function createRipples(faces: readonly { size: readonly [number, number]; at: Vec3; turn: Vec3 }[], fine = 1.1): { object: Group; setLevel(level: number): void } {
  const object = markDynamic(new Group())
  const level = uniform(0)
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false })
  const noiseAt = createNoiseVolume()
  const net = noiseAt(vec3(positionWorld.xz.mul(fine).add(positionWorld.yy.mul(fine)), timeNode.mul(0.24)), 2).abs()
  material.colorNode = color(0x4f9ab8).mul(smoothstep(0.1, 0, net)).mul(level).mul(0.3)
  for (const { size, at, turn } of faces) {
    const mesh = new Mesh(new PlaneGeometry(...size), material)
    mesh.position.set(...at)
    mesh.rotation.set(...turn)
    mesh.raycast = () => {}
    object.add(mesh)
  }
  return { object, setLevel: (value) => (level.value = value) }
}

/** 水の満ちた広間の、床と、水槽の窓の周りの壁 */
export const createHallRipples = (): ReturnType<typeof createRipples> =>
  createRipples([
    { size: [16, 6], at: [0, 0.004, 3.2], turn: [-Math.PI / 2, 0, 0] },
    { size: [16, 1.6], at: [0, TANK.top + 0.92, 0.14], turn: [0, 0, 0] },
    ...[-1, 1].map((s) => ({ size: [4, 4.6] as const, at: [s * (TANK.half + 2.14), 2.3, 0.14] as Vec3, turn: [0, 0, 0] as Vec3 })),
  ])

/** 窓ガラスと、内側に付いた藻。磨き終えた所だけ、藻がない。 */
export function createTankWindow(wiped: readonly (readonly [x: number, y: number, radius: number])[]): Group {
  const parent = markDynamic(new Group())
  const [wide, tall] = [TANK.half * 2, TANK.top - TANK.bottom]
  const film = createPicture(2048, 780, 203, (ctx, w, h, random) => {
    const toX = (x: number): number => ((x + TANK.half) / wide) * w
    const toY = (y: number): number => ((TANK.top - y) / tall) * h
    ctx.clearRect(0, 0, w, h)
    for (let i = 0; i < 2600; i++) {
      const y = h * (1 - random() ** 1.7)
      const r = 6 + random() ** 3 * 60
      const x = random() * w
      const strength = 0.05 + 0.12 * (y / h)
      const patch = ctx.createRadialGradient(x, y, 0, x, y, r)
      patch.addColorStop(0, `rgba(74, 98, 40, ${strength})`)
      patch.addColorStop(1, 'rgba(74, 98, 40, 0)')
      ctx.fillStyle = patch
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = `rgba(88, 112, 44, ${random() * 0.5})`
      ctx.beginPath()
      ctx.arc(random() * w, h * (1 - random() ** 1.6), 0.6 + random() * 2.2, 0, Math.PI * 2)
      ctx.fill()
    }
    // ブラシの通った跡
    ctx.globalCompositeOperation = 'destination-out'
    ctx.lineCap = 'round'
    for (const [x, y, radius] of wiped) {
      const reach = (radius / wide) * w
      for (let i = 0; i < 90; i++) {
        const [a, r] = [random() * Math.PI * 2, Math.sqrt(random()) * reach]
        const [px, py] = [toX(x) + Math.cos(a) * r, toY(y) + Math.sin(a) * r * 0.9]
        ctx.strokeStyle = `rgba(0, 0, 0, ${0.35 + random() * 0.4})`
        ctx.lineWidth = 26 + random() * 16
        ctx.beginPath()
        ctx.arc(px, py, 18 + random() * 26, a, a + 2 + random() * 2)
        ctx.stroke()
      }
    }
  })
  const algae = new MeshStandardNodeMaterial({ map: film, transparent: true, depthWrite: false, roughness: 0.9 })
  const inner = new Mesh(new PlaneGeometry(wide, tall), algae)
  inner.position.set(0, (TANK.top + TANK.bottom) / 2, -0.12)
  inner.renderOrder = 4
  // 厚いアクリルの面。広間の明かりが、薄く斜めに映る
  const glass = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false })
  const streak = smoothstep(0.03, 0, sin(uv().x.mul(9).add(uv().y.mul(2.2))).abs().sub(0.02).max(0)).mul(0.012)
  glass.colorNode = color(0x9fc4d8).mul(streak.add(0.006))
  const outer = new Mesh(new PlaneGeometry(wide, tall), glass)
  outer.position.set(0, (TANK.top + TANK.bottom) / 2, 0.02)
  outer.renderOrder = 6
  for (const mesh of [inner, outer]) {
    mesh.raycast = () => {}
    parent.add(mesh)
  }
  return parent
}

export interface GlassPrints {
  object: Group
  /** seconds は異変が現れてからの秒数。null は不在 */
  update(seconds: number | null): void
}

/** ANM-04: 水の側から窓へ、1つずつ押し付けられていく手形。places は位置（X・Y）・傾き・左右・付く時刻。picture は createHandprint の一枚絵 */
export function createGlassPrints(picture: Texture, places: readonly { at: readonly [number, number]; roll: number; left: boolean; when: number }[]): GlassPrints {
  const object = markDynamic(new Group())
  const now = uniform(0)
  places.forEach(({ at: [x, y], roll, left, when }) => {
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: DoubleSide })
    const ink = texture(picture, uv())
    const age = now.sub(when)
    material.colorNode = ink.rgb.mul(0.5)
    // 押された瞬間に濃く付き、滴が下へ伸びていく
    const run = float(0.36).sub(age.div(8).clamp(0, 1).mul(0.36))
    material.opacityNode = ink.a.mul(smoothstep(run, run.add(0.03), uv().y)).mul(age.div(0.08).clamp(0, 1)).mul(0.94)
    const mesh = new Mesh(new PlaneGeometry(0.2, 0.3), material)
    mesh.position.set(x, y, -0.1)
    mesh.rotation.z = roll
    if (left) mesh.scale.x = -1
    mesh.renderOrder = 5
    mesh.raycast = () => {}
    object.add(mesh)
  })
  return {
    object,
    update(seconds) {
      object.visible = seconds !== null
      now.value = seconds ?? 0
    },
  }
}
