import { type AnimationClip, AnimationMixer, Bone, BufferAttribute, BufferGeometry, Color, Group, MathUtils, Matrix4, Mesh, MeshStandardMaterial, MeshStandardNodeMaterial, type Object3D, SkinnedMesh, Vector3 } from 'three/webgpu'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { markDynamic } from '../kit.ts'
import { loadModel } from './loadModel.ts'
import type { PedestrianModel } from './people.ts'

const FILE = 'models/citizens.glb'

/** 冬服の一般の人々。citizens.glb は tools/models/citizens.mjs で作る */
const CITIZENS = {
  /** 男3人（若い・会社員・年配）、女3人 */
  count: 6,
  /** 染められる所の、絵の明るさの平均（citizens.mjs の MEAN） */
  mean: 0.45,
  /** 絵の大きさの上限。6人で1枚なので、ほかの人物の絵の2倍まで使う */
  textureScale: 2,
  /** 濡れた服の暗さ・血の気の引いた肌に掛ける色・濡れた面の粗さ */
  soaked: { cloth: 0.42, skin: 0x8fa09c, roughness: 0.36 },
} as const

/** 上着のほかの、服の色。上着の色だけを渡せば、残りは人ごとに決まる */
const OUTFITS = [
  { trousers: 0x2a2c32, scarf: 0x6a3232, shoes: 0x17140f },
  { trousers: 0x25262b, scarf: 0x4c4c50, shoes: 0x17140f },
  { trousers: 0x2c2b2c, scarf: 0x3c4a3e, shoes: 0x17140f },
  { trousers: 0x232a38, scarf: 0x8c8474, shoes: 0x17140f },
  { trousers: 0x1e1e22, scarf: 0x76767a, shoes: 0x17140f },
  { trousers: 0x1e1b1c, scarf: 0x5a4c40, shoes: 0x17140f },
] as const

export interface CitizenLook {
  /** どの人物か。6人を順に使い回す */
  person: number
  coat: number
  /** ずぶ濡れの姿 */
  wet?: boolean
}

/** 動かさない姿勢。clip の seconds 秒目。bow は、首を前へ倒す角度（ラジアン） */
export interface CitizenPose {
  clip: 'Idle' | 'Walk'
  seconds: number
  bow?: number
}

let source: GLTF | null = null
const materials = new Map<boolean, MeshStandardNodeMaterial>()
/** 姿勢を付けた形。同じ人物の同じ姿勢は、色だけを替えて使い回す */
const posed = new Map<string, BufferGeometry>()

/** シーンを作る前に呼ぶ。読めないときは、コードで作った仮モデルのまま続ける */
export async function loadCitizens(): Promise<void> {
  try {
    source = await loadModel(FILE, CITIZENS.textureScale)
  } catch (error) {
    console.warn(`${FILE} を使えないため、仮モデルで続行します`, error)
  }
}

const wrap = (person: number): number => MathUtils.euclideanModulo(Math.round(person), CITIZENS.count)

/** 全員が同じ1枚の絵を使うので、材質も、乾いた姿と濡れた姿の1つずつで足りる */
function materialOf(mesh: Mesh, wet: boolean): MeshStandardNodeMaterial {
  let material = materials.get(wet)
  if (!material) {
    const [from] = [mesh.material].flat()
    if (!(from instanceof MeshStandardMaterial)) throw new Error(`${FILE} の材質が違います`)
    material = new MeshStandardNodeMaterial({ map: from.map, alphaTest: from.alphaTest, roughness: wet ? CITIZENS.soaked.roughness : from.roughness, vertexColors: true })
    materials.set(wet, material)
  }
  return material
}

/** 服の色を、頂点の色にする。面の分類は citizens.mjs の PART の順 */
function paint(geometry: BufferGeometry, { person, coat, wet = false }: CitizenLook): BufferGeometry {
  const part = geometry.getAttribute('_part')
  const { trousers, scarf, shoes } = OUTFITS[wrap(person)]
  const { soaked, mean } = CITIZENS
  const tones = [
    wet ? new Color(soaked.skin) : new Color(1, 1, 1),
    ...[coat, trousers, scarf, shoes].map((hex) => new Color(hex).multiplyScalar((wet ? soaked.cloth : 1) / mean)),
  ]
  const colors = new Float32Array(part.count * 3)
  for (let i = 0; i < part.count; i++) tones[part.getX(i)].toArray(colors, i * 3)
  const dyed = new BufferGeometry()
  for (const [name, attribute] of Object.entries(geometry.attributes)) if (name !== '_part') dyed.setAttribute(name, attribute)
  dyed.setAttribute('color', new BufferAttribute(colors, 3))
  return dyed.setIndex(geometry.getIndex())
}

interface Body {
  root: Object3D
  mesh: SkinnedMesh
  bone(name: string): Bone
  /** seconds 秒目の姿勢にする。動きは、終わると頭へ戻る */
  pose(clip: CitizenPose['clip'], seconds: number): void
  lengthOf(clip: CitizenPose['clip']): number
}

function createBody(person: number): Body | null {
  if (!source) return null
  const { scene, animations } = source
  const original = scene.getObjectByName(`citizen${person}`)
  if (!original) throw new Error(`${FILE} に citizen${person} がありません`)
  const root = cloneSkinned(original)
  const found: { mesh: SkinnedMesh | null } = { mesh: null }
  const bones = new Map<string, Bone>()
  root.traverse((node) => {
    if (node instanceof SkinnedMesh) found.mesh = node
    else if (node instanceof Bone) bones.set(node.name, node)
  })
  const { mesh } = found
  if (!mesh) throw new Error(`${FILE} の citizen${person} に体がありません`)
  const mixer = new AnimationMixer(root)
  let current = ''
  const clipOf = (name: CitizenPose['clip']): AnimationClip => {
    const clip = animations.find((candidate) => candidate.name === `${name}${person}`)
    if (!clip) throw new Error(`${FILE} に動き ${name}${person} がありません`)
    return clip
  }
  return {
    root,
    mesh,
    lengthOf: (name) => clipOf(name).duration,
    bone(name) {
      const bone = bones.get(`${name}${person}`)
      if (!bone) throw new Error(`${FILE} に骨 ${name}${person} がありません`)
      return bone
    },
    pose(name, seconds) {
      const clip = clipOf(name)
      if (current !== name) {
        mixer.stopAllAction()
        mixer.clipAction(clip).play()
        current = name
      }
      mixer.setTime(MathUtils.euclideanModulo(seconds, clip.duration))
    },
  }
}

/** 骨の手前に挟む関節。動きに重ねて、向きを足せる */
function createJoint(bone: Bone): Group {
  const joint = new Group()
  joint.position.copy(bone.position)
  bone.parent?.add(joint)
  bone.position.set(0, 0, 0)
  joint.add(bone)
  return joint
}

/** 歩かせたり、振り向かせたりできる人。正面は +Z、原点は足元。読み込めていなければ null */
export function createCitizen(look: CitizenLook): PedestrianModel | null {
  const body = createBody(wrap(look.person))
  if (!body) return null
  const { root, mesh, bone, pose, lengthOf } = body
  const stride = lengthOf('Walk')
  mesh.material = materialOf(mesh, look.wet ?? false)
  mesh.geometry = paint(mesh.geometry, look)
  mesh.castShadow = true
  mesh.receiveShadow = true
  // 骨で大きく動くため、元の大きさによる描画の省略とクリック判定は行わない
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  markDynamic(mesh)
  // 歩きの動きは、骨の位置には触れないので、先に関節を挟んでよい
  const [neck, head] = ['Neck', 'Head'].map((name) => createJoint(bone(name)))
  const object = new Group()
  object.add(root)
  pose('Idle', 0)
  return {
    object,
    head: { group: head, setExpression() {}, setSoak() {} },
    setWalk(walk) {
      pose('Walk', (walk / (Math.PI * 2)) * stride)
    },
    stand() {
      pose('Idle', look.person * 1.7)
    },
    turnHead(angle) {
      neck.rotation.y = angle * 0.45
      head.rotation.y = angle * 0.55
    },
    // 腕は、動きのデータの中でだけ動く
    press() {},
    raise() {},
  }
}

/** 動かない人。骨を使わない1つの形なので、mergeStatic で何人でも1つにまとまる。読み込めていなければ null */
export function bakeCitizen(look: CitizenLook, { clip, seconds, bow = 0 }: CitizenPose): Mesh | null {
  const person = wrap(look.person)
  const key = [person, clip, seconds.toFixed(2), bow.toFixed(2)].join()
  const body = createBody(person)
  if (!body) return null
  let still = posed.get(key)
  if (!still) {
    const { root, mesh, bone, pose } = body
    if (bow !== 0) for (const name of ['Neck', 'Head']) createJoint(bone(name)).rotation.x = bow / 2
    pose(clip, seconds)
    root.updateMatrixWorld(true)
    const { geometry, skeleton } = mesh
    const matrices = skeleton.bones.map((joint, i) => new Matrix4().multiplyMatrices(joint.matrixWorld, skeleton.boneInverses[i]))
    const [position, normal, skinIndex, skinWeight] = ['position', 'normal', 'skinIndex', 'skinWeight'].map((name) => geometry.getAttribute(name))
    const [at, facing] = [new Float32Array(position.count * 3), new Float32Array(position.count * 3)]
    const [point, side, moved] = [new Vector3(), new Vector3(), new Vector3()]
    for (let i = 0; i < position.count; i++) {
      point.set(0, 0, 0)
      side.set(0, 0, 0)
      for (let k = 0; k < 4; k++) {
        const weight = skinWeight.getComponent(i, k)
        if (weight === 0) continue
        const matrix = matrices[skinIndex.getComponent(i, k)]
        point.addScaledVector(moved.fromBufferAttribute(position, i).applyMatrix4(matrix), weight)
        side.addScaledVector(moved.fromBufferAttribute(normal, i).transformDirection(matrix), weight)
      }
      point.toArray(at, i * 3)
      side.normalize().toArray(facing, i * 3)
    }
    still = new BufferGeometry()
    still.setAttribute('position', new BufferAttribute(at, 3))
    still.setAttribute('normal', new BufferAttribute(facing, 3))
    for (const name of ['uv', '_part']) still.setAttribute(name, geometry.getAttribute(name))
    still.setIndex(geometry.getIndex())
    posed.set(key, still)
  }
  const figure = new Mesh(paint(still, look), materialOf(body.mesh, look.wet ?? false))
  figure.castShadow = true
  figure.receiveShadow = true
  return figure
}
