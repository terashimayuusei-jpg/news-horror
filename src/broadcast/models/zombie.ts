import {
  AnimationMixer,
  Bone,
  Box3,
  type BufferAttribute,
  Group,
  type InterleavedBufferAttribute,
  Material,
  MathUtils,
  Matrix4,
  Mesh,
  type Object3D,
  Quaternion,
  SkinnedMesh,
  Texture,
  Vector3,
} from 'three/webgpu'
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { smooth, type SurfaceLibrary } from '../kit.ts'
import { createZombieModel } from './people.ts'

/** 外部モデルの調整値。大きさ・向き・接地がずれるときはここを直す。 */
export const ZOMBIE = {
  /** public/ からの相対パス */
  url: 'models/zombie.glb',
  /** アニメーション先頭の姿勢での身長（m）。背筋を伸ばすと1割ほど高くなる */
  height: 1.7,
  /** 自動判定した正面からさらに回す角度（ラジアン）。前後が逆なら Math.PI */
  yawOffset: 0,
  /** 足元を上下にずらす量（m）。浮くなら負、沈むなら正 */
  groundOffset: 0,
  /** 放送映像の中で動く速さ（1 で元のアニメーションどおり） */
  broadcastSpeed: 0.7,
  /** 自室で使うアニメーションの開始位置（秒）。大きく屈まない区間に合わせる */
  roomClipStart: 6.6,
  /** しゃがみきったときに腰を落とす割合と、背を丸める角度（ラジアン） */
  crouchDrop: 0.68,
  crouchBend: 1.5,
  /** 頭の骨から顔の中心までのずれ（身長に対する比率。上・前） */
  faceUp: 0.055,
  faceForward: 0.06,
} as const

/** 自室での姿勢。値はすべて 0〜1（roll は床を転がる角度、seconds は動きの時刻）。 */
export interface ZombiePose {
  seconds: number
  roll: number
  /** 0 で床にうずくまり、1 で完全に立つ */
  rise: number
  /** 顔を lookAt へ向ける度合い */
  aware: number
  /** 両腕を伸ばして飛びかかる度合い */
  leap: number
  lookAt: Vector3
}

/** 原点は足元、正面は +Z。外部モデルと仮モデルが同じ形に従う。 */
export interface ZombieActor {
  object: Group
  /** walk は歩行の位相（ラジアン） */
  setWalk(walk: number): void
  /** object の位置と向きを決めてから呼ぶ */
  setPose(pose: ZombiePose): void
  /** 顔の中心のワールド座標 */
  getFace(target: Vector3): Vector3
}

export type ZombieFactory = (library: SurfaceLibrary) => ZombieActor

/** 転がるときの回転中心の高さ（身長に対する比率） */
const ROLL_CENTER = 0.24

/** 足元を原点に保ったまま、体の中心で転がすための入れ子。 */
function createRollPivot(object: Group, height: number): { body: Group; setRoll(angle: number): void } {
  const pivot = new Group()
  const body = new Group()
  pivot.position.y = height * ROLL_CENTER
  body.position.y = -height * ROLL_CENTER
  pivot.add(body)
  object.add(pivot)
  return {
    body,
    setRoll(angle) {
      pivot.rotation.x = angle
    },
  }
}

const FORWARD = new Vector3(0, 0, 1)
const UP = new Vector3(0, 1, 0)

/** +Z を direction へ向ける回転。tilt は首の傾き。 */
function faceTo(direction: Vector3, tilt: number): Quaternion {
  const basis = new Matrix4().lookAt(direction, new Vector3(), UP)
  return new Quaternion().setFromRotationMatrix(basis).multiply(new Quaternion().setFromAxisAngle(FORWARD, tilt))
}

/** 外部モデルが使えないときの仮モデル。 */
function createFallbackActor(library: SurfaceLibrary): ZombieActor {
  const figure = createZombieModel(library)
  const object = new Group()
  const { body, setRoll } = createRollPivot(object, 1.7)
  body.add(figure.object)
  const { head } = figure
  const parent = new Quaternion()
  return {
    object,
    setWalk(walk) {
      setRoll(0)
      figure.object.position.y = 0
      head.group.rotation.set(0.2, 0.12, 0)
      figure.setWalk(walk)
    },
    setPose({ seconds, roll, rise, aware, leap, lookAt }) {
      const crouch = 1 - rise
      setRoll(roll + crouch * 1.1 + leap * 0.25)
      figure.object.position.y = -crouch * 0.25
      head.group.rotation.set(0.2, 0.12, 0)
      figure.setWalk(seconds * 2.4)
      object.updateWorldMatrix(true, true)
      const at = head.group.getWorldPosition(new Vector3())
      const world = head.group.getWorldQuaternion(new Quaternion()).slerp(faceTo(lookAt.clone().sub(at).normalize(), -0.35), aware)
      head.group.parent?.getWorldQuaternion(parent)
      head.group.quaternion.copy(parent.invert().multiply(world))
      head.setExpression({ blink: 0, mouth: 1, warp: leap * 0.75, gaze: 0 })
    },
    getFace(target) {
      return head.group.getWorldPosition(target)
    },
  }
}

const BONES = [
  'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot',
] as const
type BoneName = (typeof BONES)[number]
type Rig = Record<BoneName, Bone>

/** Mixamo 形式の骨を名前で拾う。書き出し時に付く接頭辞と連番は無視する。 */
function findRig(root: Object3D): Rig | null {
  const found = new Map<string, Bone>()
  root.traverse((node) => {
    if (node instanceof Bone) found.set(node.name.replace(/^mixamorig\d*:?/, '').replace(/_\d+$/, ''), node)
  })
  const rig: Partial<Rig> = {}
  for (const name of BONES) {
    const bone = found.get(name)
    if (!bone) return null
    rig[name] = bone
  }
  return rig as Rig
}

function sameValues(a: BufferAttribute | InterleavedBufferAttribute, b: BufferAttribute | InterleavedBufferAttribute): boolean {
  if (a.count !== b.count) return false
  for (let i = 0; i < a.count; i++) {
    if (a.getX(i) !== b.getX(i) || a.getY(i) !== b.getY(i)) return false
  }
  return true
}

/**
 * WebGPU の頂点バッファは最大8本のため、中身が同じ UV の組は1つ目へまとめる。
 * 中身の異なる組が残る場合は、そのまま使う。
 */
function mergeDuplicateUvs(mesh: Mesh): void {
  const { geometry } = mesh
  const textures = [mesh.material].flat().flatMap((material) => Object.values(material).filter((value) => value instanceof Texture))
  const base = geometry.getAttribute('uv')
  for (const channel of [1, 2, 3]) {
    const name = `uv${channel}`
    if (!geometry.hasAttribute(name)) continue
    if (!base || !sameValues(base, geometry.getAttribute(name))) continue
    geometry.deleteAttribute(name)
    for (const map of textures) if (map.channel === channel) map.channel = 0
  }
  // 描画に使わない5組目以降
  for (const name of Object.keys(geometry.attributes)) if (name.startsWith('texcoord_')) geometry.deleteAttribute(name)
}

/** 初期姿勢（バインドポーズ）での骨の位置と回転。 */
function bindTransform(skinned: SkinnedMesh, bone: Object3D): { position: Vector3; rotation: Quaternion } | null {
  const { bones, boneInverses } = skinned.skeleton
  const inverse = boneInverses[bones.findIndex((candidate) => candidate === bone)]
  if (!inverse) return null
  const position = new Vector3()
  const rotation = new Quaternion()
  inverse.clone().invert().decompose(position, rotation, new Vector3())
  return { position, rotation }
}

/** 初期姿勢のつま先の向きから正面を求める。分からなければ glTF の規約どおり +Z とみなす。 */
function findYaw(skinned: SkinnedMesh, rig: Rig): number {
  const direction = new Vector3()
  for (const foot of [rig.LeftFoot, rig.RightFoot]) {
    const heel = bindTransform(skinned, foot)
    const toe = foot.children[0] ? bindTransform(skinned, foot.children[0]) : null
    if (!heel || !toe) return 0
    direction.add(toe.position).sub(heel.position)
  }
  return Math.atan2(direction.x, direction.z)
}

const worldPosition = (node: Object3D): Vector3 => node.getWorldPosition(new Vector3())
const worldRotation = (node: Object3D): Quaternion => node.getWorldQuaternion(new Quaternion())

/** 骨の向きをワールド座標の回転で指定する。 */
function setWorldRotation(bone: Bone, rotation: Quaternion): void {
  if (!bone.parent) return
  bone.quaternion.copy(worldRotation(bone.parent).invert().multiply(rotation))
  bone.updateWorldMatrix(false, true)
}

function turnWorld(bone: Bone, turn: Quaternion): void {
  setWorldRotation(bone, turn.clone().multiply(worldRotation(bone)))
}

/** 2本の骨（腿と脛、上腕と前腕）を曲げて、先端を target へ届かせる。pole は関節が突き出す向き。 */
function reachFor(upper: Bone, lower: Bone, end: Bone, target: Vector3, pole: Vector3): void {
  const root = worldPosition(upper)
  const joint = worldPosition(lower)
  const tip = worldPosition(end)
  const a = root.distanceTo(joint)
  const b = joint.distanceTo(tip)
  const toTarget = target.clone().sub(root)
  const distance = MathUtils.clamp(toTarget.length(), Math.abs(a - b) * 1.05 + 1e-4, (a + b) * 0.999)
  toTarget.normalize()
  const side = pole.clone().addScaledVector(toTarget, -pole.dot(toTarget)).normalize()
  const along = (a * a - b * b + distance * distance) / (2 * distance)
  const bend = Math.sqrt(Math.max(a * a - along * along, 0))
  const newJoint = root.clone().addScaledVector(toTarget, along).addScaledVector(side, bend)
  const newTip = root.clone().addScaledVector(toTarget, distance)
  const aim = (from: Vector3, to: Vector3): Quaternion => new Quaternion().setFromUnitVectors(from.normalize(), to.normalize())
  turnWorld(upper, aim(joint.sub(root), newJoint.clone().sub(root)))
  const bentJoint = worldPosition(lower)
  turnWorld(lower, aim(worldPosition(end).sub(bentJoint), newTip.sub(bentJoint)))
}

function createLoadedActor(gltf: GLTF): ZombieActor {
  const object = new Group()
  const { body, setRoll } = createRollPivot(object, ZOMBIE.height)
  const model = cloneSkinned(gltf.scene)
  model.traverse((node) => {
    if (!(node instanceof Mesh)) return
    node.castShadow = true
    node.receiveShadow = true
    // 骨で大きく動くため、元の大きさによる描画の省略とクリック判定は行わない
    node.frustumCulled = false
    node.raycast = () => {}
  })
  const rig = findRig(model)
  const clip = gltf.animations[0]
  const mixer = clip ? new AnimationMixer(model) : null
  if (mixer) {
    mixer.clipAction(clip).play()
    mixer.setTime(0)
  }

  // 大きさ・接地・向きを、先頭の姿勢の実寸から揃える
  const size = new Group()
  size.add(model)
  size.updateMatrixWorld(true)
  let skinned: SkinnedMesh | null = null
  model.traverse((node) => {
    if (node instanceof SkinnedMesh) skinned ??= node
  })
  const yaw = skinned && rig ? findYaw(skinned, rig) : 0
  size.rotation.y = -yaw + ZOMBIE.yawOffset
  size.updateMatrixWorld(true)
  model.traverse((node) => {
    if (node instanceof SkinnedMesh) node.skeleton.update()
  })
  const box = new Box3().setFromObject(size, true)
  const height = box.max.y - box.min.y
  if (!(height > 0)) throw new Error('モデルの大きさを測れませんでした')
  const scale = ZOMBIE.height / height
  size.scale.setScalar(scale)
  size.position.set(
    (-(box.min.x + box.max.x) / 2) * scale,
    -box.min.y * scale + ZOMBIE.groundOffset,
    (-(box.min.z + box.max.z) / 2) * scale,
  )
  body.add(size)
  object.updateMatrixWorld(true)

  // 顔が +Z を向いているときの頭の骨の回転。顔を任意の向きへ回す基準にする
  const headBind = skinned && rig ? bindTransform(skinned, rig.Head) : null
  const headRest = new Quaternion().setFromAxisAngle(UP, -yaw)
  if (headBind) headRest.multiply(headBind.rotation)

  // 動きの無いフレームでは mixer が骨を書き戻さないため、重ねた姿勢が残らないよう自前で復元する
  const bones: Bone[] = []
  model.traverse((node) => {
    if (node instanceof Bone) bones.push(node)
  })
  const base = bones.map((bone) => ({ position: bone.position.clone(), rotation: bone.quaternion.clone() }))
  const playClip = (seconds: number): void => {
    bones.forEach((bone, i) => {
      bone.position.copy(base[i].position)
      bone.quaternion.copy(base[i].rotation)
    })
    if (mixer) {
      mixer.setTime(MathUtils.euclideanModulo(seconds, clip.duration))
      bones.forEach((bone, i) => {
        base[i].position.copy(bone.position)
        base[i].rotation.copy(bone.quaternion)
      })
    }
    object.updateWorldMatrix(true, true)
    if (!mixer) sway(seconds)
  }

  const localTurn = (x: number, y: number, z: number): Quaternion => {
    const world = worldRotation(body)
    const turn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), x)
    turn.multiply(new Quaternion().setFromAxisAngle(UP, y)).multiply(new Quaternion().setFromAxisAngle(FORWARD, z))
    return world.clone().multiply(turn).multiply(world.invert())
  }

  /** アニメーションの無いモデル用: 前傾し、首を傾げたまま揺れる。 */
  const sway = (seconds: number): void => {
    const drift = Math.sin(seconds * 0.9) * 0.05
    const twitch = Math.max(0, Math.sin(seconds * 2.3)) ** 8 * 0.18
    if (!rig) {
      size.rotation.x = 0.16 + drift * 0.6
      size.rotation.z = drift + twitch * 0.3
      return
    }
    turnWorld(rig.Spine, localTurn(0.22 + drift, 0, drift))
    turnWorld(rig.Spine2, localTurn(0.14, drift * 1.5, -drift))
    turnWorld(rig.Head, localTurn(-0.1, 0, 0.42 + twitch))
  }

  const legs = (rig: Rig) =>
    [
      { upper: rig.LeftUpLeg, lower: rig.LeftLeg, end: rig.LeftFoot },
      { upper: rig.RightUpLeg, lower: rig.RightLeg, end: rig.RightFoot },
    ] as const
  const arms = (rig: Rig) =>
    [
      { side: 1, upper: rig.LeftArm, lower: rig.LeftForeArm, end: rig.LeftHand },
      { side: -1, upper: rig.RightArm, lower: rig.RightForeArm, end: rig.RightHand },
    ] as const

  const toWorld = (x: number, y: number, z: number): Vector3 => body.localToWorld(new Vector3(x, y, z).multiplyScalar(ZOMBIE.height))
  const direction = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z).applyQuaternion(worldRotation(body)).normalize()

  return {
    object,
    setWalk(walk) {
      setRoll(0)
      playClip(walk * ZOMBIE.broadcastSpeed)
      if (!rig) return
      // 元の動きは両足が床に付いたままなので、足だけを交互に運ぶ
      const stride = direction(0, 0, 1)
      legs(rig).forEach(({ upper, lower, end }, i) => {
        const phase = walk + i * Math.PI
        const target = worldPosition(end)
        const rotation = worldRotation(end)
        target.addScaledVector(stride, Math.sin(phase) * 0.12)
        target.y += Math.max(0, Math.cos(phase)) * (i === 0 ? 0.08 : 0.025)
        reachFor(upper, lower, end, target, direction(0, 0.1, 1))
        setWorldRotation(end, rotation)
      })
    },
    setPose({ seconds, roll, rise, aware, leap, lookAt }) {
      setRoll(roll)
      playClip(ZOMBIE.roomClipStart + seconds)
      if (!rig) {
        setRoll(roll + (1 - rise) * 1.1 + leap * 0.25)
        return
      }
      const feet = legs(rig).map(({ end }) => ({ position: worldPosition(end), rotation: worldRotation(end) }))
      // 脚が先に伸び、背骨が遅れて起き上がり、最後に顔が上がる
      const squat = 1 - smooth(0, 0.8, rise)
      const curl = 1 - smooth(0.25, 1, rise)

      const { Hips: hips } = rig
      const hipAt = worldPosition(hips)
      const drop = body.worldToLocal(hipAt.clone()).y * ZOMBIE.crouchDrop * squat
      const lowered = hipAt.addScaledVector(direction(0, 1, 0), -drop).addScaledVector(direction(0, 0, 1), leap * 0.12)
      if (hips.parent) hips.position.copy(hips.parent.worldToLocal(lowered))
      hips.updateWorldMatrix(false, true)

      const bend = ZOMBIE.crouchBend * curl - aware * 0.12 + leap * 0.3
      for (const bone of [rig.Spine, rig.Spine1, rig.Spine2]) turnWorld(bone, localTurn(bend / 3, 0, 0))
      turnWorld(rig.Neck, localTurn(curl * 0.35, 0, 0))

      legs(rig).forEach(({ upper, lower, end }, i) => {
        reachFor(upper, lower, end, feet[i].position, direction(i === 0 ? 0.35 : -0.35, 0.2, 1))
        setWorldRotation(end, feet[i].rotation)
      })
      for (const { side, upper, lower, end } of arms(rig)) {
        // うずくまる間は両手を床につき、飛びかかるときは前へ突き出す
        const planted = 1 - smooth(0.15, 0.55, rise)
        const target = worldPosition(end)
          .lerp(toWorld(side * 0.2, 0.05, 0.3), planted)
          .lerp(toWorld(side * 0.17, 0.86, 0.42), leap)
        reachFor(upper, lower, end, target, direction(side, -0.4, -0.5))
      }

      const at = worldPosition(rig.Head)
      const facing = faceTo(lookAt.clone().sub(at).normalize(), 0.3 - leap * 0.15).multiply(headRest)
      setWorldRotation(rig.Head, worldRotation(rig.Head).slerp(facing, aware))
    },
    getFace(target) {
      if (!rig) return target.copy(toWorld(0, 0.92, 0.05))
      const turn = worldRotation(rig.Head).multiply(headRest.clone().invert())
      return target
        .set(0, ZOMBIE.faceUp, ZOMBIE.faceForward)
        .multiplyScalar(ZOMBIE.height)
        .applyQuaternion(turn)
        .add(worldPosition(rig.Head))
    },
  }
}

/** 外部モデルを読み込む。ファイルが無い・壊れているときだけ仮モデルの生成関数を返す。 */
export async function loadZombieFactory(): Promise<ZombieFactory> {
  try {
    const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}${ZOMBIE.url}`)
    const materials = new Set<Material>()
    gltf.scene.traverse((node) => {
      if (!(node instanceof Mesh)) return
      mergeDuplicateUvs(node)
      for (const material of [node.material].flat()) materials.add(material)
    })
    if (materials.size === 0) throw new Error('モデルにメッシュが含まれていません')
    // 使えないモデルは、描画を始める前にここで判明させる
    createLoadedActor(gltf)
    return () => createLoadedActor(gltf)
  } catch (error) {
    console.warn(`${ZOMBIE.url} を使えないため、仮モデルで続行します`, error)
    return createFallbackActor
  }
}
