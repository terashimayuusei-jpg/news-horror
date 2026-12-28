import {
  AnimationMixer,
  Bone,
  BufferAttribute,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  type Material,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  type Object3D,
  Quaternion,
  type Skeleton,
  SkinnedMesh,
  SRGBColorSpace,
  type Texture,
  TorusGeometry,
  Vector3,
} from 'three/webgpu'
import { attribute, color, float, luminance, mix, normalMap, texture, vec2, vec3, vec4, vertexColor } from 'three/tsl'
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import { addMesh, smooth, type Vec3 } from '../kit.ts'
import type { AnchorModel, AnchorPose, FacelessModel, PedestrianModel } from './people.ts'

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

/** キャスターのモデルを作り替えた、解説者の見た目。色は、元の模様の明暗に掛ける。 */
const COMMENTATOR = {
  suit: { tint: 0x8a7a68, gain: 3.2 },
  tie: { tint: 0x35614f, gain: 2.2 },
  hair: { tint: 0xc9c6c0, gain: 5.5 },
  brow: 0x4a4540,
  skin: 0xe6cfc0,
  /** 頭の幅・高さ・奥行きの倍率と、頬から顎の幅を広げる割合 */
  headScale: [1.03, 0.965, 1.02],
  jaw: 0.13,
  /** 指し棒の長さ（m） */
  stick: 0.4,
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

export interface CommentatorPose extends Omit<AnchorPose, 'warp' | 'soak'> {
  /** 目と口が消えているか */
  blank: boolean
  /** 指し棒を持つ左手首の位置（足元が原点）と、棒の先を向ける点 */
  hand: Vec3
  aim: Vec3
}

export interface CommentatorModel {
  object: Group
  setPose(pose: CommentatorPose): void
}

/** 元の模様の明暗を残したまま、別の色に染めた材質。 */
function dye(source: MeshStandardMaterial, { tint, gain }: { tint: number; gain: number }): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({
    roughness: source.roughness,
    normalMap: source.normalMap,
    normalScale: source.normalScale,
    alphaTest: source.alphaTest,
    side: source.side,
    vertexColors: source.vertexColors,
  })
  if (source.map) {
    const pattern = texture(source.map)
    material.colorNode = vec4(color(tint).mul(luminance(pattern.rgb)).mul(gain), pattern.a)
  } else material.color.set(tint)
  return material
}

/** 頬から顎と、鼻を広げて別人の顔立ちにする。頭の部品すべてに同じ変形を掛ける。 */
function reshapeFace(mesh: Mesh): void {
  mesh.geometry = mesh.geometry.clone()
  const position = mesh.geometry.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const jaw = smooth(1.44, 1.37, y) * smooth(1.29, 1.33, y) * COMMENTATOR.jaw
    const nose = Math.max(1 - Math.hypot(x / 0.024, (y - 1.405) / 0.022), 0) * smooth(0.12, 0.14, z)
    position.setXYZ(i, x * (1 + jaw + nose * 0.35), y - nose * 0.003, z)
  }
}

/** 目と口の位置（X は左右対称）と、消す範囲の半径（m） */
const FEATURES = [
  { x: 0.031, y: 1.449, rx: 0.029, ry: 0.0185, inside: 0.1 },
  { x: 0, y: 1.3655, rx: 0.042, ry: 0.0215, inside: 0.08 },
] as const

/** 皮膚の模様の、指定した位置の色を読む関数。ほくろや毛穴を拾わないよう、縮めてから読む。 */
function createSkinReader({ image }: Texture): (u: number, v: number) => Color {
  if (!(image instanceof ImageBitmap || image instanceof HTMLImageElement)) throw new Error('皮膚の模様を読めませんでした')
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('2D Canvas を初期化できませんでした')
  ctx.drawImage(image, 0, 0, size, size)
  const { data } = ctx.getImageData(0, 0, size, size)
  const cell = (value: number): number => MathUtils.clamp(Math.floor(value * size), 0, size - 1)
  return (u, v) => {
    const i = (cell(v) * size + cell(u)) * 4
    return new Color().setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, SRGBColorSpace)
  }
}

/**
 * ANM-59: 目と口を埋めて、滑らかな皮膚で塞いだ頭の形。
 * 塞いだ部分の色は、周りの皮膚から広げて頂点の fill に持つ（A は塞いだ部分だけ 1）
 */
function createBlankGeometry(source: BufferGeometry, skinAt: (u: number, v: number) => Color): BufferGeometry {
  const geometry = source.clone()
  geometry.morphAttributes = {}
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const index = geometry.getIndex()
  if (!index) return geometry

  // 模様の継ぎ目で分かれた頂点を、位置でまとめて1つに扱う
  const ids = new Map<string, number>()
  const points: Vector3[] = []
  const owner = Array.from({ length: position.count }, (_, i) => {
    const point = new Vector3().fromBufferAttribute(position, i)
    const key = point.toArray().map((value) => Math.round(value * 1e5)).join()
    const id = ids.get(key) ?? points.push(point) - 1
    ids.set(key, id)
    return id
  })
  const triangles: number[] = Array.from(index.array, (i) => owner[i])
  const neighbors = points.map(() => new Set<number>())
  for (let i = 0; i < triangles.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [triangles[i + k], triangles[i + ((k + 1) % 3)]]
      if (a === b) continue
      neighbors[a].add(b)
      neighbors[b].add(a)
    }
  }

  // 顔の表の範囲を選び、その内側につながる口の中とまぶたの裏まで広げる
  const erased = new Set<number>()
  for (const [i, { x, y, z }] of points.entries()) {
    if (z > 0.09 && FEATURES.some((f) => Math.hypot((Math.abs(x) - f.x) / f.rx, (y - f.y) / f.ry) < 1)) erased.add(i)
  }
  for (const feature of FEATURES) {
    for (const side of feature.x === 0 ? [1] : [-1, 1]) {
      const center = new Vector3(feature.x * side, feature.y, feature.inside)
      const free = points.map((point, i) => ({ i, distance: point.distanceTo(center) })).filter(({ i }) => !erased.has(i))
      const pocket = new Set<number>()
      const queue = [free.reduce((best, entry) => (entry.distance < best.distance ? entry : best)).i]
      for (let i = queue.pop(); i !== undefined; i = queue.pop()) {
        if (pocket.has(i) || erased.has(i)) continue
        pocket.add(i)
        queue.push(...neighbors[i])
      }
      // 外の皮膚まで広がったら、閉じた窪みではないので使わない
      if (pocket.size < points.length * 0.3) for (const i of pocket) erased.add(i)
    }
  }

  // 周りの皮膚から張った膜になるまで、形・向き・色を隣の平均へ寄せ続ける
  const uv = geometry.getAttribute('uv')
  const normals = points.map(() => new Vector3())
  const tones = points.map(() => new Vector3())
  for (const [i, id] of owner.entries()) {
    normals[id].fromBufferAttribute(normal, i)
    if (!erased.has(id)) tones[id].setFromColor(skinAt(uv.getX(i), uv.getY(i)))
  }
  const relax = (values: readonly Vector3[]): void => {
    for (const i of erased) {
      const mean = values[i].set(0, 0, 0)
      for (const j of neighbors[i]) mean.add(values[j])
      mean.divideScalar(Math.max(neighbors[i].size, 1))
    }
  }
  for (let pass = 0; pass < 700; pass++) for (const values of [points, normals, tones]) relax(values)

  const fill = new BufferAttribute(new Float32Array(position.count * 4), 4)
  for (const [i, id] of owner.entries()) {
    const inside = erased.has(id)
    fill.setXYZW(i, ...tones[id].toArray(), inside ? 1 : 0)
    if (!inside) continue
    position.setXYZ(i, ...points[id].toArray())
    normal.setXYZ(i, ...normals[id].normalize().toArray())
  }
  geometry.setAttribute('fill', fill)
  return geometry
}

/** 塞いだ部分の、唇やまぶたの色と凹凸を、周りの皮膚の色で塗りつぶした材質。 */
function createBlankSkin(source: MeshStandardMaterial, tint: Color): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ roughness: 0.55, side: source.side })
  if (!source.map || !source.normalMap) return material
  const fill = attribute<'vec4'>('fill', 'vec4')
  const skin = texture(source.map).rgb.mul(vertexColor().rgb)
  material.colorNode = mix(skin, fill.rgb, fill.a).mul(vec3(tint.r, tint.g, tint.b))
  material.normalNode = normalMap(texture(source.normalMap), vec2(float(1).sub(fill.a)))
  return material
}

/** 着席した解説者。キャスターのモデルの色と顔立ちを変え、眼鏡と指し棒を持たせる。 */
export function createLoadedCommentator(): CommentatorModel | null {
  const character = createCharacter('newscaster')
  if (!character) return null
  const object = new Group()
  object.add(character.root)
  const neck = character.pivot('Head')
  neck.scale.set(...COMMENTATOR.headScale)

  const skinTint = new Color(COMMENTATOR.skin)
  /** 目・歯・舌・まつ毛。消えた顔では隠す */
  const features: Mesh[] = []
  let face: Mesh | null = null
  let blankFace: Mesh | null = null
  for (const mesh of character.meshes) {
    const [material] = [mesh.material].flat()
    if (!(material instanceof MeshStandardMaterial)) continue
    const { name } = material
    if (name === 'suit' || name === 'tie' || name === 'hair') mesh.material = dye(material, COMMENTATOR[name])
    if (name === 'brow' || name === 'skin') {
      const painted = material.clone()
      painted.color.set(COMMENTATOR[name])
      mesh.material = painted
    }
    const onHead = ['brow', 'hair', 'teeth', 'tongue'].includes(name) || (name === 'skin' && mesh.morphTargetInfluences !== undefined)
    if (onHead) reshapeFace(mesh)
    if (['eye', 'lash', 'teeth', 'tongue'].includes(name)) features.push(mesh)
    if (name === 'skin' && onHead && mesh instanceof SkinnedMesh && material.map) {
      const blank = new SkinnedMesh(createBlankGeometry(mesh.geometry, createSkinReader(material.map)), createBlankSkin(material, skinTint))
      blank.bind(mesh.skeleton, mesh.bindMatrix)
      blank.castShadow = true
      blank.receiveShadow = true
      blank.frustumCulled = false
      mesh.parent?.add(blank)
      face = mesh
      blankFace = blank
    }
  }

  // 眼鏡は頭の骨の座標に置く
  const frame = new MeshStandardMaterial({ color: 0x15130f, roughness: 0.35 })
  const glasses = new Group()
  const origin = character.bone('Head').getWorldPosition(new Vector3())
  glasses.position.copy(origin).negate()
  neck.add(glasses)
  for (const side of [-1, 1]) {
    const rim = addMesh(glasses, new TorusGeometry(0.0235, 0.0017, 10, 40), frame, [side * 0.0325, 1.446, 0.137], [-0.08, side * 0.16, 0])
    rim.scale.set(1.08, 0.82, 1)
    // つる: 縁の外側から耳まで
    const [hinge, ear] = [new Vector3(side * 0.0575, 1.449, 0.133), new Vector3(side * 0.082, 1.452, 0.02)]
    const temple = addMesh(glasses, new CylinderGeometry(0.0014, 0.0014, hinge.distanceTo(ear), 8), frame, hinge.clone().lerp(ear, 0.5).toArray())
    temple.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), ear.sub(hinge).normalize())
    temple.castShadow = false
  }
  addMesh(glasses, new CylinderGeometry(0.0015, 0.0015, 0.016, 8), frame, [0, 1.45, 0.1415], [0, 0, Math.PI / 2])

  // 左腕は、手首の行き先から肩と肘の角度を求めて動かす
  const [upperArm, foreArm, hand] = ['LeftArm', 'LeftForeArm', 'LeftHand'].map((name) => character.bone(name))
  const at = (name: string): Vector3 => character.bone(name).getWorldPosition(new Vector3())
  const [shoulder, elbow, wrist] = [at('LeftArm'), at('LeftForeArm'), at('LeftHand')]
  const restUpper = elbow.clone().sub(shoulder)
  const restFore = wrist.clone().sub(elbow)
  const restPalm = at('LeftHandMiddle1').sub(wrist).normalize()
  // 人差し指は棒に添え、ほかの指は握り込む（付け根・第2・第1関節の角度）
  const curls = { Index: [0.12, 0.45, 0.35], Middle: [1, 1.35, 0.7], Ring: [1.1, 1.4, 0.7], Pinky: [1.1, 1.4, 0.7] }
  for (const [finger, angles] of Object.entries(curls)) {
    const direction = at(`LeftHand${finger}2`).sub(at(`LeftHand${finger}1`)).normalize()
    const axis = direction.cross(new Vector3(0, -1, 0)).normalize()
    for (const [i, angle] of angles.entries()) character.bone(`LeftHand${finger}${i + 1}`).quaternion.setFromAxisAngle(axis, angle)
  }
  // 親指は、開いた形から棒の向きへ寄せる
  const thumb = at('LeftHandThumb2').sub(at('LeftHandThumb1')).normalize()
  character.bone('LeftHandThumb1').quaternion.slerp(new Quaternion().setFromUnitVectors(thumb, restPalm), 0.75)
  const [upperLength, foreLength] = [restUpper.length(), restFore.length()]
  restUpper.normalize()
  restFore.normalize()
  const stick = new Group()
  // 握った指と手のひらの間を通す
  stick.position.set(-0.066, -0.034, 0.066)
  stick.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), restPalm)
  const steel = new MeshStandardMaterial({ color: 0xa9adb3, roughness: 0.35, metalness: 0.7 })
  addMesh(stick, new CylinderGeometry(0.0022, 0.0042, COMMENTATOR.stick, 12), steel, [0, COMMENTATOR.stick / 2 - 0.05, 0])
  addMesh(stick, new CylinderGeometry(0.0055, 0.0055, 0.022, 12), new MeshStandardMaterial({ color: 0xa81c1c, roughness: 0.5 }), [0, COMMENTATOR.stick - 0.05, 0])
  hand.add(stick)
  const [target, along, bend, joint] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  const [turnUpper, turnFore, turnHand] = [new Quaternion(), new Quaternion(), new Quaternion()]

  const reachTo = (handAt: Vec3, aim: Vec3): void => {
    target.set(...handAt)
    along.subVectors(target, shoulder)
    const distance = Math.min(along.length(), (upperLength + foreLength) * 0.995)
    along.normalize()
    target.copy(shoulder).addScaledVector(along, distance)
    // 肘は外側の下へ逃がす
    bend.set(0.55, -1, -0.25)
    bend.addScaledVector(along, -bend.dot(along)).normalize()
    const forward = (upperLength ** 2 - foreLength ** 2 + distance ** 2) / (2 * distance)
    const outward = Math.sqrt(Math.max(upperLength ** 2 - forward ** 2, 0))
    joint.copy(shoulder).addScaledVector(along, forward).addScaledVector(bend, outward)
    turnUpper.setFromUnitVectors(restUpper, along.subVectors(joint, shoulder).normalize())
    turnFore.setFromUnitVectors(restFore, along.subVectors(target, joint).normalize())
    turnHand.setFromUnitVectors(restPalm, along.set(...aim).sub(target).normalize())
    upperArm.quaternion.copy(turnUpper)
    foreArm.quaternion.copy(turnUpper).invert().multiply(turnFore)
    hand.quaternion.copy(turnFore).invert().multiply(turnHand)
  }

  return {
    object,
    setPose({ breath, blink, mouth, gaze, gazeY, nod, turn, blank, hand: handAt, aim }) {
      const { speechJaw, speechFunnel } = CHARACTERS
      character.root.position.y = breath * 0.0022
      character.root.scale.z = 1 + breath * 0.006
      neck.rotation.set(nod, turn, turn * 0.2)
      setEyes(character, blink, gaze, gazeY)
      character.setMorph('jawOpen', mouth * speechJaw)
      character.setMorph('mouthFunnel', mouth * speechFunnel)
      for (const mesh of features) mesh.visible = !blank
      if (face && blankFace) {
        face.visible = !blank
        blankFace.visible = blank
      }
      reachTo(handAt, aim)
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
