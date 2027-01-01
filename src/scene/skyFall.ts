import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  type Camera,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  Object3D,
  PlaneGeometry,
  SphereGeometry,
  type Texture,
} from 'three/webgpu'
import { float, floor, fract, hash, instanceIndex, mix, mx_noise_float, normalGeometry, normalWorld, positionGeometry, positionLocal, positionView, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ESCALATION, TIMELINE } from '../anomaly/escalation.ts'
import { smooth, type Vec3 } from '../broadcast/kit.ts'
import { createRandom } from '../broadcast/textures.ts'
import type { FatalScene } from './fatalScenes.ts'
import { roundedBox } from './shapes.ts'

/** ANM-51 の結末で見える町。1/12 の大きさで作り、落ちるにつれて遠ざける。長さは、その大きさでの m */
const TOWN = {
  radius: 24,
  /** 家を建てる範囲の半径 */
  built: 15,
  /** 道の間隔（X, Z）と、幅の半分 */
  blocks: [2.4, 1.8],
  road: [0.2, 0.16],
  /** 落ち始めの高さと、重力（1/12 の大きさ） */
  from: 1.15,
  gravity: 0.62,
  /** 一緒に空へ落ちる家の数 */
  torn: 34,
} as const

/** 自分と一緒に落ちる、部屋の物（実物の大きさ）。位置は目から、向きと回る速さはラジアン */
interface Loose {
  object: Object3D
  at: Vec3
  turn: Vec3
  spin: Vec3
  /** 離れていく速さ（m/秒） */
  drift: Vec3
}

/** 月明かりだけを受ける、灯を計算しない材質 */
function moonlit(tint: Node<'vec3'>): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ fog: false, side: DoubleSide })
  const facing = normalWorld.dot(vec3(0.35, 0.8, 0.48)).max(0).mul(0.75).add(normalWorld.y.mul(0.1).add(0.22))
  material.colorNode = tint.mul(facing).mul(vec3(0.5, 0.6, 0.78))
  return material
}

/** 切妻の屋根の家。原点は地面 */
function createHouseShape(): BufferGeometry {
  const [w, h, d, top] = [0.27, 0.42, 0.23, 0.6]
  const walls = new BoxGeometry(w * 2, h, d * 2).translate(0, h / 2, 0)
  const [x, z] = [w + 0.035, d + 0.045]
  const roof = new BufferGeometry()
  const corners: Vec3[] = [
    [-x, h - 0.02, z], [x, h - 0.02, z], [x, top, 0], [-x, h - 0.02, z], [x, top, 0], [-x, top, 0],
    [x, h - 0.02, -z], [-x, h - 0.02, -z], [-x, top, 0], [x, h - 0.02, -z], [-x, top, 0], [x, top, 0],
    [w, h, d], [w, h, -d], [w, top, 0], [-w, h, -d], [-w, h, d], [-w, top, 0],
  ]
  roof.setAttribute('position', new Float32BufferAttribute(corners.flat(), 3))
  roof.setAttribute('uv', new Float32BufferAttribute(corners.flatMap(() => [0, 0]), 2))
  roof.computeVertexNormals()
  const merged = mergeGeometries([walls.toNonIndexed(), roof])
  if (!merged) throw new Error('家の形をまとめられませんでした')
  return merged
}

/** 灯の点いた窓の並ぶ壁。across・up は壁の上の位置（窓1つを1とする）、seed は建物ごとの番号 */
const lamps = (across: Node<'float'>, up: Node<'float'>, seed: Node<'float'>): Node<'float'> => {
  const [fx, fy] = [fract(across), fract(up)]
  const pane = smoothstep(0.22, 0.27, fx).mul(smoothstep(0.78, 0.73, fx)).mul(smoothstep(0.25, 0.3, fy)).mul(smoothstep(0.75, 0.7, fy))
  return pane.mul(step(0.62, hash(floor(across).add(floor(up).mul(7.3)).add(seed.mul(31.7)).add(97))))
}

/** ANM-51 の結末: 上下が入れ替わって天井へ落ち、家ごと、夜空へ落ちていく。頭の上に、逆さの町が遠ざかる。 */
export function createSkyFall(picture: Texture): FatalScene {
  const line = TIMELINE.skyFall
  const random = createRandom(5101)
  const object = new Group()
  /** 落ちている自分を中心にした、部屋の外の物 */
  const outdoors = new Group()
  object.add(outdoors)
  const haze = vec3(0.012, 0.017, 0.03)
  const far = smoothstep(5, 22, positionView.length())

  // 空。星は、落ちる先にも足元にもある
  const sky = new MeshBasicNodeMaterial({ fog: false, side: BackSide, depthWrite: false })
  const toward = positionLocal.normalize()
  const cell = toward.mul(64)
  const star = smoothstep(0.33, 0.08, fract(cell).sub(0.5).length()).mul(step(0.975, hash(floor(cell.x).add(floor(cell.y).mul(157)).add(floor(cell.z).mul(1231)).add(40000)))).mul(hash(floor(cell.x).add(floor(cell.z).mul(37)).add(900)).mul(0.8).add(0.2))
  const milky = smoothstep(0.1, 0.75, mx_noise_float(toward.mul(2.2)).add(toward.x.mul(0.3)).add(0.1)).mul(0.012)
  sky.colorNode = mix(haze, vec3(0.0012, 0.0016, 0.004), smoothstep(-0.05, 0.6, toward.y)).add(vec3(0.75, 0.86, 1).mul(star).mul(smoothstep(0.02, 0.35, toward.y))).add(vec3(0.6, 0.7, 1).mul(milky).mul(smoothstep(0.2, 0.8, toward.y)))
  const dome = new Mesh(new SphereGeometry(44, 40, 24), sky)
  dome.renderOrder = 2
  outdoors.add(dome)

  const town = new Group()
  outdoors.add(town)
  const { radius, built, blocks, road, from, gravity, torn } = TOWN
  const ground = new MeshBasicNodeMaterial({ fog: false })
  const p = positionGeometry.xz
  /** いちばん近い道の真ん中からの距離 */
  const beside = (at: Node<'float'>, pitch: number): Node<'float'> => fract(at.div(pitch)).sub(0.5).abs().mul(pitch)
  const [toX, toZ] = [beside(p.x, blocks[0]), beside(p.y, blocks[1])]
  const paved = smoothstep(road[0] + 0.02, road[0], toX).max(smoothstep(road[1] + 0.02, road[1], toZ))
  // 街灯の下だけ、道が明るい
  const midway = toZ.sub(blocks[1] / 2).abs()
  const pools = toX.pow(2).add(toZ.pow(2)).div(-0.05).exp().add(toX.pow(2).add(midway.pow(2)).div(-0.04).exp().mul(0.85))
  const soil = mix(vec3(0.014, 0.017, 0.02), vec3(0.03, 0.034, 0.042), paved).mul(mx_noise_float(p.mul(3.1)).mul(0.25).add(1))
  ground.colorNode = mix(soil.add(vec3(0.95, 0.62, 0.32).mul(pools).mul(0.4)), haze, far.max(smoothstep(built, radius, p.length())))
  const plane = new Mesh(new CircleGeometry(radius, 56).rotateX(-Math.PI / 2), ground)
  plane.renderOrder = 1
  town.add(plane)

  const shape = createHouseShape()
  const seed = float(instanceIndex)
  const onRoof = step(0.43, positionGeometry.y)
  const side = normalGeometry.x.abs()
  const wall = mix(positionGeometry.x, positionGeometry.z, side).add(0.3)
  const lit = lamps(wall.mul(6.6), positionGeometry.y.mul(4.8), seed).mul(onRoof.oneMinus())
  const roofTint = mix(vec3(0.1, 0.11, 0.13), vec3(0.13, 0.09, 0.075), hash(seed.add(11))).mul(smoothstep(0.1, 0.4, fract(positionGeometry.y.mul(34))).mul(0.35).add(0.72))
  const houseSkin = moonlit(mix(vec3(0.16, 0.155, 0.145).mul(hash(seed.add(5)).mul(0.6).add(0.55)), roofTint, onRoof))
  houseSkin.colorNode = mix((houseSkin.colorNode as Node<'vec3'>).add(vec3(1, 0.72, 0.4).mul(lit).mul(0.85)), haze, far)

  const spots: { x: number; z: number; yaw: number; size: number }[] = []
  const reach = [Math.ceil(built / blocks[0]), Math.ceil(built / blocks[1])]
  for (let i = -reach[0]; i <= reach[0]; i++) {
    for (let j = -reach[1]; j <= reach[1]; j++) {
      for (let k = 0; k < 6; k++) {
        const x = i * blocks[0] + ((k % 3) - 1) * 0.66 + (random() - 0.5) * 0.06
        const z = j * blocks[1] + (k < 3 ? -0.37 : 0.37) + (random() - 0.5) * 0.06
        // 空き地と、真下の自分のアパートの跡
        if (Math.hypot(x, z) > built || random() < 0.09 || Math.hypot(x + 0.5, z + 0.9) < 0.8) continue
        spots.push({ x, z, yaw: random() < 0.5 ? 0 : Math.PI, size: 0.82 + random() * 0.3 })
      }
    }
  }
  // 引き剥がされる家は、近くの物から選ぶ。at は、自分が落ち始めてから、地面を離れるまでの秒数
  const order = spots.map((spot) => ({ spot, rank: Math.hypot(spot.x, spot.z) + random() * 5 })).sort((a, b) => a.rank - b.rank)
  const lifted = order.slice(0, torn).map(({ spot }) => ({ ...spot, at: -0.75 + random() * 2.6, spin: [(random() - 0.5) * 0.9, (random() - 0.5) * 0.7, (random() - 0.5) * 0.9] as Vec3 }))
  const standing = order.slice(torn).map(({ spot }) => spot)
  const pose = new Object3D()
  const houses = new InstancedMesh(shape, houseSkin, standing.length)
  for (const [i, { x, z, yaw, size }] of standing.entries()) {
    pose.position.set(x, 0, z)
    pose.rotation.set(0, yaw, 0)
    pose.scale.set(size, size * (0.9 + random() * 0.35), size)
    pose.updateMatrix()
    houses.setMatrixAt(i, pose.matrix)
  }
  houses.frustumCulled = false
  const flying = new InstancedMesh(shape, houseSkin, torn)
  flying.frustumCulled = false
  // 家のあった跡の、剥き出しの土
  const pitted = new MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false })
  const rim = uv().sub(0.5).length().mul(2).add(mx_noise_float(vec3(uv().mul(5), float(instanceIndex))).mul(0.3))
  pitted.colorNode = vec3(0.006, 0.005, 0.004)
  pitted.opacityNode = smoothstep(0.95, 0.55, rim).mul(far.oneMinus())
  const pits = new InstancedMesh(new CircleGeometry(0.3, 26).rotateX(-Math.PI / 2), pitted, torn + 3)
  for (let i = 0; i < torn + 3; i++) {
    const own = i >= torn
    pose.position.set(own ? -1 + (i - torn) * 0.5 : lifted[i].x, 0.004, own ? -0.9 : lifted[i].z)
    pose.rotation.set(0, random() * 6, 0)
    pose.scale.set(1, 1, 0.8 + random() * 0.3)
    pose.updateMatrix()
    pits.setMatrixAt(i, pose.matrix)
  }
  town.add(houses, pits)
  outdoors.add(flying)

  // 一緒に落ちていく、自分のアパート。窓の灯が点いたまま、ゆっくり回る
  const flats = new Group()
  const facade = moonlit(vec3(0.3, 0.28, 0.25))
  const [along, up] = [positionGeometry.x.mul(7.2).add(40), positionGeometry.y.mul(4.1).add(8)]
  const fronted = step(0.9, normalGeometry.z.abs())
  facade.colorNode = (facade.colorNode as Node<'vec3'>).add(vec3(1, 0.76, 0.46).mul(lamps(along, up, float(3))).mul(fronted).mul(0.9))
  flats.add(new Mesh(new BoxGeometry(1.5, 0.5, 0.52), facade))
  // 屋上と廊下の床。継ぎ目と、雨の染みがある
  const stains = mx_noise_float(positionGeometry.mul(vec3(5, 9, 11))).mul(0.3).add(mx_noise_float(positionGeometry.mul(31)).mul(0.14)).add(0.8)
  const seams = smoothstep(0.02, 0.05, fract(positionGeometry.x.mul(3.9).add(0.25)).sub(0.5).abs()).mul(0.5).add(0.5)
  const concrete = moonlit(vec3(0.2, 0.2, 0.21).mul(stains).mul(seams))
  for (const y of [-0.01, 0.255]) flats.add(new Mesh(new BoxGeometry(1.56, 0.02, 0.66), concrete).translateY(y).translateZ(0.06))
  // 屋上の水槽と室外機・廊下の手すり
  const fittings = moonlit(vec3(0.34, 0.35, 0.36))
  for (const [x, z, w, h, d] of [[0.42, -0.06, 0.2, 0.17, 0.16], [-0.2, 0.05, 0.08, 0.06, 0.06], [-0.36, 0.05, 0.08, 0.06, 0.06], [-0.58, 0.02, 0.12, 0.1, 0.12]] as const) flats.add(new Mesh(new BoxGeometry(w, h, d).translate(x, 0.265 + h / 2, z), fittings))
  for (const [y, tall] of [[0.06, 0.09], [-0.19, 0.09]]) flats.add(new Mesh(new BoxGeometry(1.56, tall, 0.012).translate(0, y, 0.385), concrete))
  // 根元に残る、ちぎれた土台
  flats.add(new Mesh(new CylinderGeometry(0.6, 0.18, 0.2, 9, 2).scale(1.25, 1, 0.5).translate(0, -0.35, 0), moonlit(mx_noise_float(positionGeometry.mul(14)).mul(0.05).add(0.09).mul(vec3(1, 0.85, 0.7)))))
  const loose: Loose[] = []
  const drop = (item: Object3D, at: Vec3, turn: Vec3, spin: Vec3, drift: Vec3 = [0, 0, 0]): void => {
    outdoors.add(item)
    loose.push({ object: item, at, turn, spin, drift })
  }
  drop(flats, [-0.95, -0.62, -1.75], [0.35, 0.5, 0.2], [0.11, 0.16, -0.13], [-0.03, -0.1, -0.06])

  // 部屋の物。テレビは、まだ点いている
  const tv = new Group()
  const dark = moonlit(vec3(0.09, 0.09, 0.1))
  tv.add(new Mesh(roundedBox([1.42, 0.83, 0.06], 0.012), dark))
  const shown = new MeshBasicNodeMaterial({ fog: false })
  shown.colorNode = texture(picture, uv().flipY()).rgb.mul(1.15)
  tv.add(new Mesh(new PlaneGeometry(1.36, 0.765), shown).translateZ(0.032))
  drop(tv, [1.25, -2.15, -3.1], [-0.75, -0.3, 0.35], [0.16, -0.12, 0.2], [0.06, -0.2, -0.05])
  const wood = moonlit(vec3(0.34, 0.23, 0.14))
  const table = new Group()
  table.add(new Mesh(roundedBox([0.9, 0.035, 0.5], 0.01), wood))
  for (const x of [-0.38, 0.38]) for (const z of [-0.19, 0.19]) table.add(new Mesh(new BoxGeometry(0.04, 0.32, 0.04).translate(x, -0.17, z), wood))
  drop(table, [-0.95, -1.5, -1.3], [1.1, 0.4, 0.6], [0.5, 0.3, -0.42], [-0.06, -0.14, 0.04])
  const chair = new Group()
  chair.add(new Mesh(roundedBox([0.44, 0.06, 0.44], 0.02), moonlit(vec3(0.2, 0.22, 0.27))), new Mesh(roundedBox([0.44, 0.5, 0.05], 0.02).translate(0, 0.32, 0.2), moonlit(vec3(0.2, 0.22, 0.27))))
  for (const x of [-0.18, 0.18]) for (const z of [-0.18, 0.18]) chair.add(new Mesh(new CylinderGeometry(0.014, 0.014, 0.42, 8).translate(x, -0.22, z), dark))
  drop(chair, [0.55, -2.6, -1.1], [2.3, 0.4, 0.5], [-0.44, 0.5, 0.3], [0.05, -0.16, 0])
  const bed = new Group()
  bed.add(new Mesh(roundedBox([1, 0.2, 2], 0.08), moonlit(vec3(0.26, 0.28, 0.34).mul(mx_noise_float(positionGeometry.mul(vec3(3, 3, 7))).mul(0.3).add(0.9)))), new Mesh(roundedBox([1.04, 0.16, 2.04], 0.03).translate(0, -0.18, 0), wood))
  drop(bed, [-2.2, -4, -2.3], [0.7, 0.9, -0.5], [0.13, 0.2, 0.1], [-0.05, -0.18, 0])
  // 木端と、瓦と、紙
  const scraps = new InstancedMesh(new BoxGeometry(0.16, 0.012, 0.11), moonlit(mix(vec3(0.5, 0.48, 0.44), vec3(0.2, 0.13, 0.08), step(0.5, hash(seed.add(77))))), 90)
  scraps.frustumCulled = false
  const bits = Array.from({ length: 90 }, () => ({ at: [(random() - 0.5) * 7, -6 + random() * 8, -4.4 + random() * 5] as Vec3, size: 0.2 + random() ** 2 * 0.95, rate: 1 + random() * 3, wave: random() * 6.28, rise: (random() - 0.4) * 0.5 }))
  outdoors.add(scraps)
  // 耳元を流れていく、薄い雲
  const passing = uniform(0)
  const mist = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: AdditiveBlending })
  const puff = smoothstep(1, 0.1, uv().sub(0.5).length().mul(2)).mul(mx_noise_float(vec3(uv().mul(vec2(3.2, 3.2)), float(instanceIndex))).mul(0.6).add(0.5)).max(0)
  mist.colorNode = vec3(0.05, 0.065, 0.09).mul(puff).mul(passing)
  const clouds = new InstancedMesh(new PlaneGeometry(7, 7).rotateX(-Math.PI / 2), mist, 6)
  clouds.frustumCulled = false
  clouds.renderOrder = 5
  const puffs = Array.from({ length: 6 }, (_, i) => ({ x: (random() - 0.5) * 5, z: -1.4 + (random() - 0.5) * 4, turn: random() * 6, at: 2.2 + i * 0.62 }))
  outdoors.add(clouds)
  // 準備のときに画面の外にある物も、描かれるようにする
  outdoors.traverse((item) => void (item.frustumCulled = false))

  return {
    object,
    update(t, time, camera: Camera) {
      const since = t - line.out
      outdoors.visible = since >= 0
      if (since < 0) return
      const [, lifting] = ESCALATION.skyAt
      outdoors.position.set(0, 1.1 + lifting, 0.55)
      dome.position.copy(camera.position).sub(outdoors.position)
      const fallen = (seconds: number): number => gravity * Math.max(seconds, 0) ** 2
      const height = from + fallen(since + 0.25)
      town.position.y = -height
      for (const [i, { x, z, yaw, size, at, spin }] of lifted.entries()) {
        const free = Math.max(since - at, 0)
        const rise = fallen(since - at)
        // 先に落ちた家は、すぐ脇を追い越していく
        const aside = rise > height - 1 ? 1 + 0.9 * Math.max(0, 1.3 - Math.hypot(x, z)) : 1
        pose.position.set(x * aside, rise - height, z * aside)
        pose.rotation.set(spin[0] * free, yaw + spin[1] * free, spin[2] * free)
        pose.scale.setScalar(size)
        pose.updateMatrix()
        flying.setMatrixAt(i, pose.matrix)
      }
      flying.instanceMatrix.needsUpdate = true
      for (const { object: item, at, turn, spin, drift } of loose) {
        item.position.set(at[0] + drift[0] * since, at[1] + drift[1] * since, at[2] + drift[2] * since)
        item.rotation.set(turn[0] + spin[0] * since, turn[1] + spin[1] * since, turn[2] + spin[2] * since)
      }
      for (const [i, { at, size, rate, wave, rise }] of bits.entries()) {
        pose.position.set(at[0] + 0.1 * Math.sin(time * rate + wave), at[1] + rise * since, at[2] + 0.1 * Math.cos(time * rate * 0.8 + wave))
        pose.rotation.set(time * rate + wave, time * rate * 0.6, wave)
        pose.scale.setScalar(size)
        pose.updateMatrix()
        scraps.setMatrixAt(i, pose.matrix)
      }
      scraps.instanceMatrix.needsUpdate = true
      passing.value = smooth(1.4, 2.4, since)
      for (const [i, { x, z, turn, at }] of puffs.entries()) {
        // 落ちる先から現れ、目の脇を抜けて、町のほうへ遠ざかる
        pose.position.set(x, (at - since) * 7, z)
        pose.rotation.set(0, turn, 0)
        pose.scale.setScalar(1)
        pose.updateMatrix()
        clouds.setMatrixAt(i, pose.matrix)
      }
      clouds.instanceMatrix.needsUpdate = true
    },
  }
}
