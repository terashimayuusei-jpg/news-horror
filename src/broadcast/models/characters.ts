import { AnimationMixer, Bone, Group, type Material, MathUtils, Mesh, MeshStandardMaterial, type Object3D, type Skeleton, SkinnedMesh } from 'three/webgpu'
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import type { AnchorModel, FacelessModel, PedestrianModel } from './people.ts'

/** 外部モデルの人物。public/ からの相対パス。どれも原点は足元、正面は +Z で、骨の初期姿勢に回転はない。 */
const FILES = {
  newscaster: 'models/newscaster.glb',
  turningMan: 'models/turning_man.glb',
  paleFigure: 'models/pale_figure.glb',
  doorIntruder: 'models/door_intruder.glb',
} as const
type CharacterId = keyof typeof FILES

/** 外部モデルの調整値。位置や表情の強さがずれるときはここを直す。 */
export const CHARACTERS = {
  /** 話すときの顎の開き（0〜1） */
  speechJaw: 0.42,
  speechFunnel: 0.18,
  /** 瞳の向き（ラジアン。gaze・gazeY が 1 のとき） */
  gazeYaw: 0.23,
  gazePitch: 0.16,
  /** ANM-09: 裂けきったときの顎・口の横幅・見開いた目の強さと、白目をむく角度（ラジアン） */
  warpJaw: 1.8,
  warpMouth: 1.2,
  warpEyes: 1.5,
  warpRoll: 0.75,
  /** ずぶ濡れの布と髪の明るさ、濡れた面の粗さ（元の値への倍率） */
  soakedShade: 0.42,
  soakedRoughness: 0.55,
  /** 白い人影の足元（X, Y, Z）。伸ばした手がキャスターの肩に乗る位置 */
  paleAt: [0.2, -0.06, -0.36],
  /** 侵入者が1歩ずつ左右の足を出して進む距離（m） */
  intruderStride: 0.9,
} as const

const loaded = new Map<CharacterId, GLTF>()

/** 人物の外部モデルを読み込む。シーンを作る前に呼ぶ。読めなかった人物は、コードで作った仮モデルのまま続ける。 */
export async function loadCharacters(): Promise<void> {
  const loader = new GLTFLoader()
  await Promise.all(
    (Object.keys(FILES) as CharacterId[]).map(async (id) => {
      try {
        const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}${FILES[id]}`)
        loaded.set(id, gltf)
      } catch (error) {
        console.warn(`${FILES[id]} を使えないため、仮モデルで続行します`, error)
      }
    }),
  )
}

interface Character {
  root: Object3D
  meshes: readonly Mesh[]
  bone(name: string): Bone
  /** 骨の手前に挟む関節。アニメーションに重ねて、位置と向きを足せる */
  pivot(name: string): Group
  setMorph(name: string, value: number): void
  /** 1つのアニメーションの、指定した秒数の姿勢にする。loop が false なら最後の姿勢で止まる */
  pose(clip: string, seconds: number, loop: boolean): void
}

function createCharacter(id: CharacterId): Character | null {
  const gltf = loaded.get(id)
  if (!gltf) return null
  const root = cloneSkinned(gltf.scene)
  const meshes: Mesh[] = []
  const bones = new Map<string, Bone>()
  let skeleton: Skeleton | null = null
  root.traverse((node) => {
    if (node instanceof Bone) bones.set(node.name, node)
    if (!(node instanceof Mesh)) return
    meshes.push(node)
    node.castShadow = true
    node.receiveShadow = true
    // 骨で大きく動くため、元の大きさによる描画の省略とクリック判定は行わない
    node.frustumCulled = false
    node.raycast = () => {}
    if (node instanceof SkinnedMesh) {
      // どの部品も同じ骨格なので、骨の計算を1回で済ませる
      if (skeleton) node.bind(skeleton, node.bindMatrix)
      else skeleton = node.skeleton
    }
  })

  const mixer = new AnimationMixer(root)
  let current = ''
  const bone = (name: string): Bone => {
    const found = bones.get(name)
    if (!found) throw new Error(`${FILES[id]} に骨 ${name} がありません`)
    return found
  }
  return {
    root,
    meshes,
    bone,
    pivot(name) {
      const target = bone(name)
      const joint = new Group()
      joint.position.copy(target.position)
      target.parent?.add(joint)
      target.position.set(0, 0, 0)
      joint.add(target)
      return joint
    },
    setMorph(name, value) {
      for (const { morphTargetDictionary, morphTargetInfluences } of meshes) {
        const index = morphTargetDictionary?.[name]
        if (index !== undefined && morphTargetInfluences) morphTargetInfluences[index] = value
      }
    },
    pose(name, seconds, loop) {
      const clip = gltf.animations.find((candidate) => candidate.name === name)
      if (!clip) throw new Error(`${FILES[id]} に動き ${name} がありません`)
      if (current !== name) {
        mixer.stopAllAction()
        mixer.clipAction(clip).play()
        current = name
      }
      mixer.setTime(loop ? MathUtils.euclideanModulo(seconds, clip.duration) : MathUtils.clamp(seconds, 0, clip.duration - 1e-3))
    },
  }
}

/** 瞬きと見開き、瞳の向き。blink は負にすると目を見開く。 */
function setEyes(character: Character, blink: number, gaze: number, gazeY: number): void {
  for (const side of ['Left', 'Right']) {
    character.setMorph(`eyeBlink${side}`, Math.max(blink, 0))
    character.setMorph(`eyeWide${side}`, Math.max(-blink, 0))
    character.bone(`${side}Eye`).rotation.set(-gazeY * CHARACTERS.gazePitch, gaze * CHARACTERS.gazeYaw, 0)
  }
}

/** 着席したニュースキャスター。 */
export function createLoadedAnchor(): AnchorModel | null {
  const character = createCharacter('newscaster')
  if (!character) return null
  const object = new Group()
  object.add(character.root)
  const neck = character.pivot('Head')
  const rest = neck.position.clone()
  const head = new Group()

  // 濡れた布と髪は色が沈み、肌も光る
  const wetOf = (material: Material): Material => {
    if (!(material instanceof MeshStandardMaterial)) return material
    const wet = material.clone()
    if (!['skin', 'eye', 'teeth', 'tongue'].includes(material.name)) wet.color.multiplyScalar(CHARACTERS.soakedShade)
    wet.roughness *= CHARACTERS.soakedRoughness
    return wet
  }
  const surfaces = character.meshes.map((mesh) => {
    const dry = [mesh.material].flat()[0]
    return { mesh, dry, wet: wetOf(dry) }
  })

  return {
    object,
    head,
    setPose({ breath, blink, mouth, warp, gaze, gazeY, soak, nod, turn }) {
      const { speechJaw, speechFunnel, warpJaw, warpMouth, warpEyes, warpRoll } = CHARACTERS
      for (const { mesh, dry, wet } of surfaces) mesh.material = soak > 0.5 ? wet : dry
      character.root.position.y = breath * 0.0022
      character.root.scale.z = 1 + breath * 0.006
      const stretch = warp * ANOMALY_TIMING.anchorNeckStretch
      neck.position.set(rest.x + warp * 0.012, rest.y + stretch, rest.z)
      neck.rotation.set(nod, turn, warp * -0.16 + turn * 0.2)
      head.position.set(warp * 0.012, 1.45 + stretch, 0.012)
      setEyes(character, blink - warp * warpEyes, gaze, gazeY + (warp * warpRoll) / CHARACTERS.gazePitch)
      character.setMorph('jawOpen', mouth * speechJaw + warp * warpJaw)
      character.setMorph('mouthFunnel', mouth * speechFunnel)
      character.setMorph('browInnerUp', warp)
      character.setMorph('mouthStretchLeft', warp * warpMouth)
      character.setMorph('mouthStretchRight', warp * warpMouth)
    },
  }
}

/** ANM-07 で振り向く男。首だけが真後ろまで回る。 */
export function createLoadedTurningMan(): PedestrianModel | null {
  const character = createCharacter('turningMan')
  if (!character) return null
  const object = new Group()
  object.add(character.root)
  // ねじれを首の骨へ均等に分け、最後に頭が回る
  const twist = ['Neck', 'NeckTwist1', 'NeckTwist2', 'NeckTwist3', 'Head'].map((name) => character.pivot(name))
  return {
    object,
    head: {
      group: twist[twist.length - 1],
      setExpression({ blink, mouth, warp, gaze, gazeY = 0 }) {
        setEyes(character, blink, gaze, gazeY)
        character.setMorph('jawOpen', mouth * CHARACTERS.speechJaw)
        character.setMorph('warp', warp)
        character.setMorph('eyesBlack', warp)
      },
      setSoak() {},
    },
    setWalk(walk) {
      // アニメーションは踏み出した姿勢から始まるため、足が揃う位相に合わせて4分の1周期ずらす
      character.pose('Walk', ((walk - Math.PI / 2) / (Math.PI * 2)) * 1.1, true)
    },
    stand() {
      character.pose('Idle', 0, true)
    },
    turnHead(angle) {
      for (const joint of twist) joint.rotation.y = angle / twist.length
      character.setMorph('neckTwist', Math.min(Math.abs(angle) / Math.PI, 1))
    },
    press(amount) {
      character.pose('PressWindow', amount * 0.65, false)
    },
  }
}

/** ANM-10 / 22 の、顔のない白い人影。 */
export function createLoadedPaleFigure(): FacelessModel | null {
  const character = createCharacter('paleFigure')
  if (!character) return null
  const object = new Group()
  character.root.position.set(...CHARACTERS.paleAt)
  object.add(character.root)
  return {
    object,
    setReach(reaching) {
      if (reaching) character.pose('Reach', Infinity, false)
      else character.pose('Idle', 0, true)
    },
    setFace(hollow, press) {
      character.setMorph('eyeHollow', hollow)
      character.setMorph('mouthHollow', hollow)
      character.setMorph('press', press)
    },
  }
}

export interface DoorIntruder {
  object: Group
  /** walked は歩いた距離（m）、lunge は飛びかかる度合い（0〜1）、seconds は立ち止まっている間の動きの時刻 */
  setPose(pose: { walked: number; lunge: number; seconds: number }): void
}

/** ANM-16 などで玄関から入ってくる、雨合羽の男。読み込めなければ null。 */
export function createDoorIntruder(): DoorIntruder | null {
  const character = createCharacter('doorIntruder')
  if (!character) return null
  const object = new Group()
  object.add(character.root)
  return {
    object,
    setPose({ walked, lunge, seconds }) {
      if (lunge > 0) character.pose('Lunge', lunge * 0.5, false)
      else if (walked > 0) character.pose('Walk', (walked / CHARACTERS.intruderStride) * 1.2, true)
      else character.pose('Idle', seconds, true)
    },
  }
}
