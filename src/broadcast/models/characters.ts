import {
  AnimationMixer,
  Bone,
  Box3,
  BufferAttribute,
  BufferGeometry,
  type Camera,
  Color,
  CylinderGeometry,
  Group,
  type Light,
  type Material,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  type Object3D,
  type PointLight,
  Float32BufferAttribute,
  Quaternion,
  type Skeleton,
  SkinnedMesh,
  SRGBColorSpace,
  type Texture,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three/webgpu'
import { attribute, color, float, lights, luminance, materialColor, mix, mx_noise_float, normalMap, positionGeometry, smoothstep, texture, uniform, vec2, vec3, vec4, vertexColor } from 'three/tsl'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { bake } from '../../core/profiler.ts'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import { pipe, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, smooth, type SurfaceLibrary, type Vec3 } from '../kit.ts'
import { noteSurface, softenSurface } from '../softSurface.ts'
import { dressStandoffMan, STANDOFF, type StandoffPose } from './balaclava.ts'
import { loadCitizens } from './citizens.ts'
import { createDriverCap } from './driverCap.ts'
import { createHead } from './head.ts'
import { loadModel } from './loadModel.ts'
import type { AnchorModel, AnchorPose, FacelessModel, PedestrianModel } from './people.ts'

/** 外部モデルの人物。public/ からの相対パス。どれも原点は足元、正面は +Z で、骨の初期姿勢に回転はない。 */
const FILES = {
  newscaster: 'models/newscaster.glb',
  turningMan: 'models/turning_man.glb',
  paleFigure: 'models/pale_figure.glb',
  doorIntruder: 'models/door_intruder.glb',
  signWorker: 'models/sign_worker.glb',
  hangingShade: 'models/hanging_shade.glb',
  bear: 'models/bear.glb',
  bearThing: 'models/bear_thing.glb',
  ghost: 'models/ghost.glb',
  alien: 'models/alien.glb',
  giant: 'models/giant.glb',
  beast: 'models/beast.glb',
} as const
type CharacterId = keyof typeof FILES
/** 帰り道で待つ日にだけ使う物。初めには読まない（loadLate） */
const LATE = ['giant', 'beast'] as const satisfies readonly CharacterId[]
export type LateCharacterId = (typeof LATE)[number]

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
  /** 作業員が、振りかぶった姿で1度息をする秒数と、振り下ろす動きのうち、反りきるまでの秒数 */
  workerBreath: 1.5,
  workerWindup: 0.95,
  /** 逆さの影が、左右の足を出して進む距離（m） */
  shadeStride: 0.48,
  /** 中継に映す逆さの影の、形の細かさ（m） */
  shadeCell: 0.014,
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

/** 小さく映すワイプのカメラだけが映さない、細かい部品のレイヤー */
export const DETAIL_LAYER = 1

/** 影を落としても見えない、顔の細かい部品の材質 */
const SHADOWLESS: ReadonlySet<string> = new Set(['brow', 'lash', 'eye', 'teeth', 'tongue', 'button'])

/**
 * 髪の房を1つおきに2つの Mesh へ分ける。片方だけでも髪型は変わらないため、
 * もう片方は影を落とさず、ワイプにも映さない（髪だけで、人物1人のポリゴンの4割を占める）
 */
function splitHair(root: Object3D): void {
  const hair: SkinnedMesh[] = []
  root.traverse((node) => {
    if (node instanceof SkinnedMesh && [node.material].flat()[0].name === 'hair') hair.push(node)
  })
  for (const mesh of hair) {
    const source: BufferGeometry = mesh.geometry
    const index = source.getIndex()
    if (!index) continue
    // 房ごとに頂点が連番で並んでいる。前の房までの頂点を使わない三角形から、次の房が始まる
    const halves: [number[], number[]] = [[], []]
    let locks = 0
    let last = -1
    for (let i = 0; i < index.count; i += 3) {
      const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
      if (Math.min(...corners) > last) locks++
      last = Math.max(last, ...corners)
      halves[locks % 2].push(...corners)
    }
    const [near, far] = halves.map((corners) => {
      const half = new BufferGeometry()
      for (const [name, attribute] of Object.entries(source.attributes)) half.setAttribute(name, attribute)
      return half.setIndex(corners)
    })
    const rest = mesh.clone()
    mesh.geometry = near
    rest.geometry = far
    rest.layers.set(DETAIL_LAYER)
    mesh.parent?.add(rest)
  }
}

/** 人物の外部モデルを読み込む。シーンを作る前に呼ぶ。読めなかった人物は、コードで作った仮モデルのまま続ける。 */
export async function loadCharacters(): Promise<void> {
  const late: readonly CharacterId[] = LATE
  await Promise.all([loadCitizens(), ...(Object.keys(FILES) as CharacterId[]).filter((id) => !late.includes(id)).map(load)])
}

/** 要る日にだけ読む人物。もう読んであれば、何もしない */
export async function loadLate(ids: readonly LateCharacterId[]): Promise<void> {
  await Promise.all(ids.filter((id) => !loaded.has(id)).map(load))
}

async function load(id: CharacterId): Promise<void> {
  try {
    const gltf = await loadModel(FILES[id])
    splitHair(gltf.scene)
    loaded.set(id, gltf)
  } catch (error) {
    console.warn(`${FILES[id]} を使えないため、仮モデルで続行します`, error)
  }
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
    node.castShadow = !SHADOWLESS.has([node.material].flat()[0].name) && node.layers.isEnabled(0)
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
    if (wet.name === 'skin') softenSurface(wet)
    return wet
  }
  const surfaces = character.meshes.map((mesh) => {
    const dry = [mesh.material].flat()[0]
    return { mesh, dry, wet: wetOf(dry) }
  })

  return {
    object,
    head,
    setPose({ breath, blink, mouth, warp, grow, gaze, gazeY, soak, nod, turn }) {
      const { speechJaw, speechFunnel, warpJaw, warpMouth, warpEyes, warpRoll } = CHARACTERS
      for (const { mesh, dry, wet } of surfaces) mesh.material = soak > 0.5 ? wet : dry
      character.root.position.y = breath * 0.0022
      character.root.scale.z = 1 + breath * 0.006
      const stretch = warp * ANOMALY_TIMING.anchorNeckStretch + grow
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

export interface CommentatorPose extends Omit<AnchorPose, 'warp' | 'grow' | 'soak'> {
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
/** even は、元の絵の濃淡をならす割合（0〜1） */
function dye(source: MeshStandardMaterial, { tint, gain, even = 0 }: { tint: number; gain: number; even?: number }): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({
    roughness: source.roughness,
    normalMap: source.normalMap,
    normalScale: source.normalScale,
    alphaTest: source.alphaTest,
    side: source.side,
    // 頂点の色は、生え際の赤み。ならした肌には、斑に見えるので付けない
    vertexColors: source.vertexColors && even === 0,
  })
  noteSurface(material, source.name)
  if (source.map) {
    const pattern = texture(source.map)
    material.colorNode = vec4(color(tint).mul(luminance(pattern.rgb).mul(gain * (1 - even)).add(even)), pattern.a)
  } else material.color.set(tint)
  return material
}

/** 立っているモデル（振り向く男）の顔が、着席したキャスターの顔からずれている高さと奥行き（m） */
const STANDING_FACE = { y: 0.16, z: -0.015 } as const

/** 頬から顎と、鼻の幅を広げる割合。負にすると細くなる */
interface FaceShape {
  jaw: number
  nose: number
}

/** 顎と鼻の幅を変えて、別人の顔立ちにする。頭の部品すべてに同じ変形を掛ける。at は、キャスターの顔からのずれ。 */
function reshapeFace(mesh: Mesh, at: { y: number; z: number } = { y: 0, z: 0 }, shape: FaceShape = { jaw: COMMENTATOR.jaw, nose: 0.35 }): void {
  mesh.geometry = mesh.geometry.clone()
  const position = mesh.geometry.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i) - at.y, position.getZ(i) - at.z]
    const jaw = smooth(1.44, 1.37, y) * smooth(1.29, 1.33, y) * shape.jaw
    const nose = Math.max(1 - Math.hypot(x / 0.024, (y - 1.405) / 0.022), 0) * smooth(0.12, 0.14, z)
    position.setXYZ(i, x * (1 + jaw + nose * shape.nose), y - nose * 0.003 + at.y, z + at.z)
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
  noteSurface(material, source.name)
  if (!source.map || !source.normalMap) return material
  const fill = attribute<'vec4'>('fill', 'vec4')
  const skin = texture(source.map).rgb.mul(vertexColor().rgb)
  material.colorNode = mix(skin, fill.rgb, fill.a).mul(vec3(tint.r, tint.g, tint.b))
  material.normalNode = normalMap(texture(source.normalMap), vec2(float(1).sub(fill.a)))
  return material
}

/** 手首の行き先から肩と肘の角度を求めて、片腕を動かす。aim は指先を向ける点、elbow は肘を逃がす向き。初期姿勢の間に呼ぶ。 */
function createArm(character: Character, side: 'Left' | 'Right', elbow: Vec3): (handAt: Vec3, aim: Vec3) => void {
  const [upperArm, foreArm, hand] = ['Arm', 'ForeArm', 'Hand'].map((name) => character.bone(side + name))
  const at = (name: string): Vector3 => character.bone(side + name).getWorldPosition(new Vector3())
  const [shoulder, middle, wrist] = [at('Arm'), at('ForeArm'), at('Hand')]
  const restUpper = middle.clone().sub(shoulder)
  const restFore = wrist.clone().sub(middle)
  const restPalm = at('HandMiddle1').sub(wrist).normalize()
  const [upperLength, foreLength] = [restUpper.length(), restFore.length()]
  restUpper.normalize()
  restFore.normalize()
  const [target, along, bend, joint] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  const [turnUpper, turnFore, turnHand] = [new Quaternion(), new Quaternion(), new Quaternion()]
  return (handAt, aim) => {
    target.set(...handAt)
    along.subVectors(target, shoulder)
    const distance = Math.min(along.length(), (upperLength + foreLength) * 0.995)
    along.normalize()
    target.copy(shoulder).addScaledVector(along, distance)
    bend.set(...elbow)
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
}

/** 眼鏡。座標は、着席したキャスターの足元が原点。at は、顔のずれ。 */
function addGlasses(parent: Group, tint: number, at: { y: number; z: number } = { y: 0, z: 0 }): void {
  const frame = new MeshStandardMaterial({ color: tint, roughness: 0.35 })
  const glasses = new Group()
  glasses.position.set(0, at.y, at.z)
  parent.add(glasses)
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
      const { map } = material
      const blank = new SkinnedMesh(bake('目と口の消えた顔', () => createBlankGeometry(mesh.geometry, createSkinReader(map))), createBlankSkin(material, skinTint))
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
  const glasses = new Group()
  const origin = character.bone('Head').getWorldPosition(new Vector3())
  glasses.position.copy(origin).negate()
  neck.add(glasses)
  addGlasses(glasses, 0x15130f)

  const reachTo = createArm(character, 'Left', [0.55, -1, -0.25])
  const hand = character.bone('LeftHand')
  const at = (name: string): Vector3 => character.bone(name).getWorldPosition(new Vector3())
  const restPalm = at('LeftHandMiddle1').sub(at('LeftHand')).normalize()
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
  const stick = new Group()
  // 握った指と手のひらの間を通す
  stick.position.set(-0.066, -0.034, 0.066)
  stick.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), restPalm)
  const steel = new MeshStandardMaterial({ color: 0xa9adb3, roughness: 0.35, metalness: 0.7 })
  addMesh(stick, new CylinderGeometry(0.0022, 0.0042, COMMENTATOR.stick, 12), steel, [0, COMMENTATOR.stick / 2 - 0.05, 0])
  addMesh(stick, new CylinderGeometry(0.0055, 0.0055, 0.022, 12), new MeshStandardMaterial({ color: 0xa81c1c, roughness: 0.5 }), [0, COMMENTATOR.stick - 0.05, 0])
  hand.add(stick)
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
    // 腕は、動きのデータの中でだけ動く
    raise() {},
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

/** 正面から見た顔の起伏。0（面と同じ高さ）〜1（鼻先）の値を、下の行から並べる */
export interface FaceRelief {
  width: number
  height: number
  /** 口を閉じた姿と、叫ぶように開いた姿 */
  closed: Float32Array
  open: Float32Array
}

/** キャスターの頭を正面から測り、布や壁紙を押し出す起伏にする（ANM-34 の結末）。読み込めなければ null。 */
export function createFaceRelief(): FaceRelief | null {
  const head = createCharacter('newscaster')?.meshes.find(({ material, morphTargetDictionary }) => [material].flat()[0].name === 'skin' && morphTargetDictionary?.jawOpen !== undefined)
  const dictionary = head?.morphTargetDictionary
  const index = head?.geometry.getIndex()
  if (!head || !dictionary || !index) return null
  const position = head.geometry.getAttribute('position')
  const morphs = head.geometry.morphAttributes.position ?? []
  const [width, height] = [168, 240]
  const box = new Box3().setFromBufferAttribute(new BufferAttribute(Float32Array.from({ length: position.count * 3 }, (_, i) => position.getComponent(Math.floor(i / 3), i % 3)), 3))
  // 首から下は使わない
  const [top, bottom] = [box.max.y + 0.01, box.max.y - 0.36]
  const span = ((top - bottom) * width) / height
  const measure = (weights: Readonly<Record<string, number>>): Float32Array => {
    const points = Array.from({ length: position.count }, (_, i) => {
      const point = new Vector3().fromBufferAttribute(position, i)
      for (const [name, weight] of Object.entries(weights)) {
        const morph = morphs[dictionary[name]]
        if (morph) point.addScaledVector(new Vector3().fromBufferAttribute(morph, i), weight)
      }
      return [((point.x / span) + 0.5) * width, ((point.y - bottom) / (top - bottom)) * height, point.z] as const
    })
    const depth = new Float32Array(width * height)
    for (let n = 0; n < index.count; n += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => points[index.getX(n + k)])
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
      if (Math.abs(area) < 1e-9) continue
      const range = (axis: 0 | 1, limit: number): [number, number] => [Math.max(Math.floor(Math.min(a[axis], b[axis], c[axis])), 0), Math.min(Math.ceil(Math.max(a[axis], b[axis], c[axis])), limit - 1)]
      const [[x0, x1], [y0, y1]] = [range(0, width), range(1, height)]
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area
          const w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area
          if (v < 0 || w < 0 || v + w > 1) continue
          const i = y * width + x
          depth[i] = Math.max(depth[i], a[2] + (b[2] - a[2]) * v + (c[2] - a[2]) * w)
        }
      }
    }
    // 張った膜のように、隣どうしをなだらかにつなぐ
    let relief = depth.map((z, i) => {
      const [x, y] = [((i % width) + 0.5) / width - 0.5, (Math.floor(i / width) + 0.5) / height - 0.52]
      return MathUtils.clamp(z / (box.max.z * 1.02), 0, 1) * smooth(0.5, 0.38, Math.hypot(x, y)) * smooth(-0.44, -0.28, y)
    })
    for (let pass = 0; pass < 5; pass++) {
      const source = relief
      relief = source.map((value, i) => {
        const x = i % width
        if (x === 0 || x === width - 1 || i < width || i >= width * (height - 1)) return 0
        return (value * 4 + source[i - 1] + source[i + 1] + source[i - width] + source[i + width]) / 8
      })
    }
    return relief
  }
  return { width, height, closed: measure({ browInnerUp: 1 }), open: measure({ browInnerUp: 1, jawOpen: 1.7, mouthFunnel: 0.4 }) }
}

export interface SignWorkerModel {
  object: Group
  /** 重機の腕を付ける所。両手で握る位置に付いて動き、+X が左手の側、+Z が正面 */
  grip: Object3D
  /** ヘッドランプの位置 */
  lamp: Object3D
  /** seconds は振り下ろし始めてからの秒数（負の間は振りかぶっている）。lit は胸の点滅灯が点いているか */
  setPose(seconds: number, lit: boolean): void
}

/** ANM-42 の結末の、覆面の作業員。読み込めなければ null。 */
export function createSignWorker(): SignWorkerModel | null {
  const character = createCharacter('signWorker')
  if (!character) return null
  const object = new Group()
  object.add(character.root)
  const beads = character.meshes.filter(({ material }) => [material].flat()[0].name === 'led')
  return {
    object,
    grip: character.bone('ArmGrip'),
    lamp: character.bone('HeadLamp'),
    setPose(seconds, lit) {
      const { workerBreath, workerWindup } = CHARACTERS
      const swing = seconds + workerWindup
      // 振りかぶった動きの終わりの1呼吸を繰り返し、振り下ろす動きの始まりへつなぐ
      if (swing < 0) character.pose('Raise', 4 - MathUtils.euclideanModulo(-swing, workerBreath), false)
      else character.pose('Swing', swing, false)
      for (const bead of beads) bead.visible = lit
    },
  }
}

export interface ShadeModel {
  /** 原点は足の裏で、体は下（-Y）へ伸びる。顔は +Z を向く */
  object: Group
  /** ぶら下がって揺れる */
  hang(seconds: number): void
  /** 天井を、+Z へ歩く。walked は歩いた距離（m） */
  walk(walked: number): void
  /** 身をかがめて、顔を寄せる。mouth は口の開き（0〜1） */
  stare(seconds: number, mouth: number): void
}

/** 逆さの影を描く順番。広く隠す皮膚から先に描き、裏に回る髪の計算を省く */
const SHADE_ORDER: Readonly<Record<string, number>> = { skin: -5, eye: -5, body: -4, rag: -3, hair: -2 }

/**
 * 逆さの影の材質を、軽いものへ替える。髪は黒く沈むので、灯を計算しない。light を渡すと、体もその1灯だけを受ける
 * （目の前に映す間、部屋の灯をすべて計算すると、それだけで1枚の時間を使い切る）
 */
function lightenShade(meshes: readonly Mesh[], light?: PointLight): void {
  const made = new Map<Material, Material>()
  const only = light ? lights([light]) : null
  for (const mesh of meshes) {
    const [source] = [mesh.material].flat()
    if (!(source instanceof MeshStandardMaterial)) continue
    const { name, map, normalMap, roughnessMap, alphaTest, side, roughness } = source
    const shade = (): Material => {
      if (name === 'hair') return new MeshBasicMaterial({ map, alphaTest, side, color: source.color.clone().multiplyScalar(0.12) })
      const lit = new MeshStandardNodeMaterial({ map, normalMap, roughnessMap, alphaTest, side, roughness, color: source.color })
      lit.lightsNode = only
      return lit
    }
    const material = made.get(source) ?? shade()
    made.set(source, material)
    mesh.material = material
    mesh.renderOrder = SHADE_ORDER[name] ?? -4
  }
}

/** 目の前いっぱいに迫る人物の材質を、渡した灯だけを受ける軽いものへ替える。広く隠す皮膚から先に描き、裏の髪や布の計算を省く */
function limitLights(meshes: readonly Mesh[], only: readonly Light[]): void {
  const made = new Map<Material, Material>()
  const node = lights([...only])
  for (const mesh of meshes) {
    const [source] = [mesh.material].flat()
    if (!(source instanceof MeshStandardMaterial)) continue
    const { name, map, normalMap, roughnessMap, metalnessMap, emissiveMap, emissive, alphaTest, side, roughness, metalness, vertexColors, color, normalScale } = source
    let lit = made.get(source)
    if (!lit) {
      const limited = new MeshStandardNodeMaterial({ map, normalMap, normalScale, roughnessMap, metalnessMap, emissiveMap, emissive, alphaTest, side, roughness, metalness, vertexColors, color })
      limited.lightsNode = node
      lit = limited
      made.set(source, lit)
    }
    mesh.material = lit
    mesh.renderOrder = SHADE_ORDER[name] ?? -3
  }
}

/** 遠目に映す形。cell（m）の升目ごとに頂点を1つへまとめ、潰れた三角形を省く。表情は使わない */
function coarsen(source: BufferGeometry, cell: number): BufferGeometry {
  const index = source.getIndex()
  if (!index) return source
  const position = source.getAttribute('position')
  const cells = new Map<string, number>()
  const kept = Array.from({ length: position.count }, (_, i) => {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map((value) => Math.round(value / cell)).join()
    const first = cells.get(key) ?? i
    cells.set(key, first)
    return first
  })
  const corners: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [kept[index.getX(i)], kept[index.getX(i + 1)], kept[index.getX(i + 2)]]
    if (a !== b && b !== c && c !== a) corners.push(a, b, c)
  }
  const coarse = new BufferGeometry()
  for (const [name, attribute] of Object.entries(source.attributes)) coarse.setAttribute(name, attribute)
  coarse.boundingBox = source.boundingBox
  return coarse.setIndex(corners)
}

/** 奥にいくつも並べるための、宇宙人の動かない形。cell（m）の細かさまで粗くし、目だけを黒く塗ってある。読み込めなければ null。 */
export function bakeVisitant(seconds: number, cell: number): BufferGeometry | null {
  const character = createCharacter('alien')
  if (!character) return null
  character.pose('Loom', seconds, false)
  character.root.updateMatrixWorld(true)
  const at = new Vector3()
  const parts = character.meshes.flatMap((mesh) => {
    const [{ name }] = [mesh.material].flat()
    if (name === 'tooth') return []
    const coarse = coarsen(mesh.geometry, name === 'eye' ? cell * 0.4 : cell)
    const index = coarse.getIndex()
    if (!index) return []
    const kept = new Map<number, number>()
    const position: number[] = []
    const corners = Array.from(index.array, (corner) => {
      const known = kept.get(corner)
      if (known !== undefined) return known
      mesh.getVertexPosition(corner, at).applyMatrix4(mesh.matrixWorld)
      position.push(at.x, at.y, at.z)
      kept.set(corner, kept.size)
      return kept.size - 1
    })
    const part = new BufferGeometry()
    part.setAttribute('position', new Float32BufferAttribute(position, 3))
    part.setAttribute('color', new Float32BufferAttribute(position.map(() => (name === 'eye' ? 0.02 : 1)), 3))
    part.setIndex(corners)
    part.computeVertexNormals()
    return [part]
  })
  return mergeGeometries(parts)
}

/** ANM-51 の、逆さに立つ黒い影。light を渡すと、画面いっぱいに映せるよう、その灯だけで照らす。読み込めなければ null。 */
export function createLoadedShade(light?: PointLight): ShadeModel | null {
  const character = createCharacter('hangingShade')
  if (!character) return null
  const object = new Group()
  // 髪も腕も、逆さに吊るしたときに垂れる形で作られている
  character.root.rotation.z = Math.PI
  object.add(character.root)
  for (const mesh of character.meshes) {
    mesh.castShadow = false
    // 垂れた髪は遠目の輪郭になるため、中継にはすべて映す。目の前では、半分でも足りる
    if (light && !mesh.layers.isEnabled(0)) mesh.visible = false
    mesh.layers.set(0)
    // 指摘できる範囲を測るとき、全頂点を骨で動かして数えると一瞬止まるため、元の形の範囲で済ませる
    if (mesh instanceof SkinnedMesh) mesh.boundingBox = mesh.geometry.boundingBox
    if (!light) mesh.geometry = coarsen(mesh.geometry, CHARACTERS.shadeCell)
  }
  lightenShade(character.meshes, light)
  const pose = (clip: string, seconds: number, loop: boolean, eyes: number, mouth: number): void => {
    character.pose(clip, seconds, loop)
    character.setMorph('eyesWide', eyes)
    character.setMorph('jawOpen', mouth)
  }
  return {
    object,
    hang: (seconds) => pose('Idle', seconds, true, 0, 0),
    walk: (walked) => pose('Walk', (walked / CHARACTERS.shadeStride) * 0.9, true, 0, 0),
    stare: (seconds, mouth) => pose('Stare', seconds, false, MathUtils.clamp(seconds - 1, 0, 1), mouth),
  }
}

export type Dye = Parameters<typeof dye>[1]
type Hand = { at: Vec3; aim: Vec3 }

interface IntervieweeLook {
  coat: Dye
  trousers: Dye
  hair: Dye
  /** null なら、首元を布で隠してネクタイを見せない */
  tie: Dye | null
  brow: number
  skin: number
  /** 頭の幅・高さ・奥行きの倍率 */
  headScale: Vec3
  face: FaceShape
  hat: { shape: 'cap' | 'knit' | 'helmet' | 'band' | 'driver'; tint: number } | null
  /** 首に巻く手拭いや襟巻きの色 */
  scarf: number | null
  /** 胸当てのある前掛けの色 */
  apron?: number
  /** 作業用のベストの色 */
  vest?: number
  /** 眼鏡の縁の色 */
  glasses: number | null
  /** 左右の手首の位置と、指先の向く先。null なら腕を下ろす */
  hands: readonly [left: Hand, right: Hand] | null
}

/** 振り向く男のモデルを作り替えた、取材に答える人の見た目。同じ顔に見えないよう、顔立ち・髪・被り物を変える。 */
const INTERVIEWEES = {
  berryGrower: {
    coat: { tint: 0x7a8c94, gain: 9 },
    trousers: { tint: 0x3c4450, gain: 5 },
    hair: { tint: 0x5c5650, gain: 3.6 },
    tie: null,
    brow: 0x443c34,
    skin: 0xeec8ae,
    headScale: [1.02, 1.01, 1],
    face: { jaw: 0.08, nose: 0.2 },
    hat: { shape: 'cap', tint: 0x8a3038 },
    scarf: 0x9cacb4,
    apron: 0x3c5a48,
    glasses: null,
    hands: [{ at: [0.15, 1.01, 0.2], aim: [0.06, 0.985, 0.36] }, { at: [-0.15, 1.02, 0.2], aim: [-0.06, 0.995, 0.36] }],
  },
  farmer: {
    coat: { tint: 0x6f8a72, gain: 11 },
    trousers: { tint: 0x3a4152, gain: 5 },
    hair: { tint: 0x9a9790, gain: 4 },
    tie: null,
    brow: 0x6a645c,
    skin: 0xf6d9c2,
    headScale: [1.04, 0.97, 1.02],
    face: { jaw: COMMENTATOR.jaw, nose: 0.35 },
    hat: { shape: 'cap', tint: 0x35506e },
    scarf: 0xdcdcd2,
    glasses: null,
    hands: [{ at: [0.15, 1.01, 0.2], aim: [0.06, 0.985, 0.36] }, { at: [-0.15, 1.02, 0.2], aim: [-0.06, 0.995, 0.36] }],
  },
  librarian: {
    coat: { tint: 0x4c5c70, gain: 9 },
    trousers: { tint: 0x3c3a3c, gain: 5 },
    hair: { tint: 0x4a3a2e, gain: 3.2 },
    tie: { tint: 0x2f5a48, gain: 2.4 },
    brow: 0x3e342c,
    skin: 0xf2dccd,
    headScale: [0.95, 1.03, 0.99],
    face: { jaw: -0.1, nose: -0.12 },
    hat: null,
    scarf: null,
    glasses: 0x2a211c,
    hands: [{ at: [0.135, 1.02, 0.2], aim: [0.02, 1, 0.32] }, { at: [-0.135, 1.04, 0.2], aim: [-0.02, 1.02, 0.32] }],
  },
  innkeeper: {
    coat: { tint: 0x9a5a34, gain: 10 },
    trousers: { tint: 0x46443c, gain: 5 },
    hair: { tint: 0xd8d6d0, gain: 5.5 },
    tie: null,
    brow: 0xb8b2a8,
    skin: 0xf0c8b2,
    headScale: [1.07, 0.98, 1.04],
    face: { jaw: 0.24, nose: 0.6 },
    hat: { shape: 'knit', tint: 0x7e2f34 },
    scarf: 0x4a5a72,
    glasses: null,
    hands: null,
  },
  plumber: {
    coat: { tint: 0x5f7f9c, gain: 10 },
    trousers: { tint: 0x3c4a5c, gain: 6 },
    hair: { tint: 0x2a2624, gain: 2.6 },
    tie: null,
    brow: 0x2c2622,
    skin: 0xffdcc4,
    headScale: [1, 1, 1],
    face: { jaw: 0.04, nose: 0.1 },
    hat: { shape: 'helmet', tint: 0xf0efe8 },
    scarf: 0x8fa3b4,
    glasses: null,
    hands: [{ at: [0.19, 1.05, 0.2], aim: [0.12, 1.03, 0.36] }, { at: [-0.19, 1.06, 0.2], aim: [-0.12, 1.04, 0.36] }],
  },
  attendant: {
    coat: { tint: 0xb03a28, gain: 9 },
    trousers: { tint: 0x2c3444, gain: 5 },
    hair: { tint: 0x241f1c, gain: 2.6 },
    tie: null,
    brow: 0x26201c,
    skin: 0xf6d2b4,
    headScale: [1.06, 0.99, 1],
    face: { jaw: 0.3, nose: 0.24 },
    hat: { shape: 'cap', tint: 0xb8301f },
    scarf: 0xe4e0d2,
    glasses: null,
    hands: [{ at: [0.2, 0.98, 0.2], aim: [0.17, 0.95, 0.36] }, { at: [-0.2, 0.99, 0.2], aim: [-0.17, 0.96, 0.36] }],
  },
  chairman: {
    coat: { tint: 0x2c4a8c, gain: 9 },
    trousers: { tint: 0x35332f, gain: 5 },
    hair: { tint: 0xa6a39c, gain: 4.4 },
    tie: null,
    brow: 0x77726a,
    skin: 0xf2cbb0,
    headScale: [1.09, 0.96, 1.05],
    face: { jaw: 0.34, nose: 0.42 },
    hat: null,
    scarf: 0xb8342a,
    glasses: 0x3a3026,
    hands: null,
  },
  resident: {
    coat: { tint: 0x7a7468, gain: 9 },
    trousers: { tint: 0x33383e, gain: 5 },
    hair: { tint: 0x35302c, gain: 3 },
    tie: null,
    brow: 0x2e2a26,
    skin: 0xecd0ba,
    headScale: [0.97, 1.02, 1],
    face: { jaw: 0.1, nose: -0.05 },
    hat: null,
    scarf: 0x4c5a4e,
    glasses: null,
    hands: null,
  },
  astronomer: {
    coat: { tint: 0x3f4f6e, gain: 9 },
    trousers: { tint: 0x3a3a38, gain: 5 },
    hair: { tint: 0x2c2620, gain: 3 },
    tie: { tint: 0x5a2c34, gain: 2.4 },
    brow: 0x2e2822,
    skin: 0xf4dcc6,
    headScale: [0.98, 1.04, 1.01],
    face: { jaw: -0.02, nose: 0.3 },
    hat: null,
    scarf: null,
    glasses: 0x6a6e72,
    hands: null,
  },
  grillMaster: {
    coat: { tint: 0x34383c, gain: 9 },
    trousers: { tint: 0x2c2e32, gain: 5 },
    hair: { tint: 0x5a5650, gain: 3.6 },
    tie: null,
    apron: 0x35508a,
    brow: 0x3a3630,
    skin: 0xeec09c,
    headScale: [1.08, 0.97, 1.03],
    face: { jaw: 0.4, nose: 0.5 },
    hat: { shape: 'band', tint: 0xa8a69c },
    scarf: 0x34507a,
    glasses: null,
    hands: null,
  },
  doctor: {
    coat: { tint: 0x8d9394, gain: 14, even: 0.6 },
    trousers: { tint: 0x3a4048, gain: 5 },
    hair: { tint: 0x6e6a64, gain: 3.6 },
    tie: { tint: 0x3a4a78, gain: 2.6 },
    brow: 0x4a4640,
    skin: 0xf2d4be,
    headScale: [1.03, 1.02, 1.01],
    face: { jaw: 0.12, nose: 0.42 },
    hat: null,
    scarf: null,
    glasses: 0x34383c,
    hands: null,
  },
  instructor: {
    coat: { tint: 0x2c3c58, gain: 9 },
    trousers: { tint: 0x2a3244, gain: 5 },
    hair: { tint: 0x1f1c1a, gain: 2.4 },
    tie: null,
    brow: 0x241f1c,
    skin: 0xf0caa6,
    headScale: [1.05, 0.98, 1.02],
    face: { jaw: 0.34, nose: 0.16 },
    hat: { shape: 'cap', tint: 0x27344e },
    scarf: 0xb0502c,
    glasses: null,
    hands: [{ at: [0.2, 1, 0.2], aim: [0.1, 0.97, 0.36] }, { at: [-0.2, 1.01, 0.2], aim: [-0.1, 0.98, 0.36] }],
  },
  foreman: {
    coat: { tint: 0x3c5674, gain: 10 },
    trousers: { tint: 0x34404e, gain: 5 },
    hair: { tint: 0x3a3632, gain: 3 },
    tie: null,
    brow: 0x35302b,
    skin: 0xe8bc98,
    headScale: [1.07, 0.98, 1.03],
    face: { jaw: 0.26, nose: 0.36 },
    hat: { shape: 'helmet', tint: 0xe4e2d8 },
    scarf: 0x6d7f8c,
    glasses: null,
    vest: 0xb8581c,
    hands: null,
  },
  hatWeaver: {
    coat: { tint: 0x55606c, gain: 9 },
    trousers: { tint: 0x3c3a36, gain: 5 },
    hair: { tint: 0xc4c1ba, gain: 5 },
    tie: null,
    brow: 0xa09a90,
    skin: 0xeec4a8,
    headScale: [0.99, 0.95, 0.97],
    face: { jaw: -0.06, nose: 0.46 },
    hat: { shape: 'knit', tint: 0x3f5a48 },
    scarf: 0x8a4a34,
    glasses: null,
    hands: [{ at: [0.2, 1.05, 0.19], aim: [0.17, 1.04, 0.34] }, { at: [-0.2, 1.06, 0.19], aim: [-0.17, 1.05, 0.34] }],
  },
  aquarist: {
    coat: { tint: 0x2f6f86, gain: 9 },
    trousers: { tint: 0x2c3640, gain: 5 },
    hair: { tint: 0x2e2823, gain: 2.8 },
    tie: null,
    apron: 0x24303c,
    brow: 0x2e2822,
    skin: 0xf4d6be,
    headScale: [0.97, 1.01, 0.99],
    face: { jaw: 0.02, nose: 0.06 },
    hat: null,
    scarf: 0xb4b8b4,
    glasses: null,
    hands: null,
  },
  locksmith: {
    coat: { tint: 0x5c6470, gain: 10 },
    trousers: { tint: 0x34363c, gain: 5 },
    hair: { tint: 0x9c9a94, gain: 4 },
    tie: null,
    apron: 0x3a5a4c,
    brow: 0x6e6a62,
    skin: 0xf0d0b4,
    headScale: [0.95, 1.05, 1.02],
    face: { jaw: -0.12, nose: 0.24 },
    hat: null,
    scarf: 0x6a4434,
    glasses: 0x2a2c30,
    hands: null,
  },
  trainDriver: {
    coat: { tint: 0x2a3450, gain: 9 },
    trousers: { tint: 0x222a40, gain: 5 },
    hair: { tint: 0xb4b1aa, gain: 4.6 },
    tie: { tint: 0x6a2c30, gain: 2.4 },
    brow: 0x8a857c,
    skin: 0xf0ccb2,
    headScale: [1.02, 1, 1.03],
    face: { jaw: 0.18, nose: 0.5 },
    hat: { shape: 'driver', tint: 0x27324e },
    scarf: null,
    glasses: null,
    hands: [{ at: [0.07, 1.0, 0.24], aim: [-0.03, 1.0, 0.3] }, { at: [-0.08, 0.95, 0.24], aim: [0.02, 0.94, 0.31] }],
  },
  watchmaker: {
    coat: { tint: 0x6a6254, gain: 10 },
    trousers: { tint: 0x3a3832, gain: 5 },
    hair: { tint: 0xcfccc4, gain: 9 },
    tie: null,
    apron: 0x3c3a34,
    brow: 0xa8a298,
    skin: 0xf2d2bc,
    headScale: [0.94, 1.02, 1],
    face: { jaw: -0.1, nose: 0.56 },
    hat: null,
    scarf: 0x7a3a34,
    glasses: 0x8a7444,
    hands: null,
  },
  postmaster: {
    coat: { tint: 0x33425e, gain: 9 },
    trousers: { tint: 0x2c3344, gain: 5 },
    hair: { tint: 0x7c7870, gain: 3.8 },
    tie: { tint: 0x9a2f28, gain: 2.6 },
    brow: 0x5a554c,
    skin: 0xf0cdb4,
    headScale: [1.05, 0.97, 1.03],
    face: { jaw: 0.22, nose: 0.2 },
    hat: null,
    scarf: null,
    glasses: 0x4a4038,
    hands: [{ at: [0.13, 0.99, 0.21], aim: [0.03, 1.02, 0.31] }, { at: [-0.13, 1.0, 0.21], aim: [-0.03, 1.03, 0.31] }],
  },
  balloonist: {
    coat: { tint: 0xa8542c, gain: 10 },
    trousers: { tint: 0x3a3c3e, gain: 5 },
    hair: { tint: 0x35291f, gain: 3 },
    tie: null,
    brow: 0x33281f,
    skin: 0xecc09a,
    headScale: [1.03, 1.01, 1],
    face: { jaw: 0.3, nose: 0.34 },
    hat: { shape: 'cap', tint: 0x7a2c24 },
    scarf: 0xc0b48c,
    glasses: null,
    hands: null,
  },
  umbrellaMaker: {
    coat: { tint: 0x5a4a38, gain: 9 },
    trousers: { tint: 0x3a3630, gain: 5 },
    hair: { tint: 0x9a9890, gain: 4 },
    tie: null,
    brow: 0x7c786e,
    skin: 0xe8c0a0,
    headScale: [0.98, 1.02, 1],
    face: { jaw: 0.12, nose: 0.3 },
    hat: { shape: 'knit', tint: 0x4a5648 },
    scarf: 0x6c5a3c,
    apron: 0x35506a,
    glasses: 0x2a2420,
    hands: [{ at: [0.16, 1.0, 0.2], aim: [0.08, 0.985, 0.36] }, { at: [-0.16, 1.01, 0.2], aim: [-0.08, 0.995, 0.36] }],
  },
  fishmonger: {
    coat: { tint: 0x2c4a6c, gain: 10 },
    trousers: { tint: 0x2c3036, gain: 5 },
    hair: { tint: 0x8c8880, gain: 3.8 },
    tie: null,
    brow: 0x5e584e,
    skin: 0xe4b290,
    headScale: [1.07, 0.96, 1.03],
    face: { jaw: 0.42, nose: 0.42 },
    hat: { shape: 'band', tint: 0xb4b2a8 },
    scarf: 0xa82a24,
    apron: 0x1c2c40,
    glasses: null,
    hands: [{ at: [0.16, 1.0, 0.2], aim: [0.08, 0.985, 0.36] }, { at: [-0.16, 1.01, 0.2], aim: [-0.08, 0.995, 0.36] }],
  },
  analyst: {
    coat: { tint: 0x5a6274, gain: 9 },
    trousers: { tint: 0x34383f, gain: 5 },
    hair: { tint: 0x342a24, gain: 3 },
    tie: { tint: 0x5c2c34, gain: 2.4 },
    brow: 0x302822,
    skin: 0xf0d2bc,
    headScale: [0.98, 1.01, 1],
    face: { jaw: 0.1, nose: 0.26 },
    hat: null,
    scarf: null,
    glasses: 0x3a3e44,
    hands: [{ at: [0.15, 1.02, 0.2], aim: [0.05, 1, 0.34] }, { at: [-0.15, 1.03, 0.2], aim: [-0.05, 1.01, 0.34] }],
  },
  keeper: {
    coat: { tint: 0x8a7c54, gain: 10 },
    trousers: { tint: 0x46443a, gain: 5 },
    hair: { tint: 0x2c241e, gain: 2.8 },
    tie: null,
    brow: 0x2c241e,
    skin: 0xf4d0b4,
    headScale: [1.02, 1, 1],
    face: { jaw: 0.16, nose: 0.05 },
    hat: { shape: 'cap', tint: 0x3c5a40 },
    scarf: 0x5a6a48,
    glasses: null,
    hands: [{ at: [0.17, 1.0, 0.2], aim: [0.1, 0.985, 0.36] }, { at: [-0.17, 1.01, 0.2], aim: [-0.1, 0.995, 0.36] }],
  },
  parkOfficer: {
    coat: { tint: 0x5c7060, gain: 9 },
    trousers: { tint: 0x3a4038, gain: 5 },
    hair: { tint: 0x3a2c22, gain: 3 },
    tie: null,
    brow: 0x34281f,
    skin: 0xeecbb0,
    headScale: [1.03, 0.99, 1.01],
    face: { jaw: 0.22, nose: 0.2 },
    hat: null,
    scarf: 0x3c4a5c,
    vest: 0xb4a02c,
    glasses: 0x24262a,
    hands: [{ at: [0.13, 1.02, 0.2], aim: [0.05, 1.03, 0.34] }, { at: [-0.13, 1.03, 0.2], aim: [-0.05, 1.04, 0.34] }],
  },
  mother: {
    coat: { tint: 0x9c8a78, gain: 9, even: 0.82 },
    trousers: { tint: 0x40424c, gain: 6 },
    hair: { tint: 0x33241c, gain: 3 },
    tie: null,
    brow: 0x33261e,
    skin: 0xf8dccb,
    headScale: [0.94, 1, 0.97],
    face: { jaw: -0.16, nose: -0.14 },
    hat: null,
    scarf: 0x7c8088,
    glasses: null,
    hands: [{ at: [0.105, 1.03, 0.2], aim: [0.05, 1.035, 0.33] }, { at: [-0.105, 1.03, 0.2], aim: [-0.05, 1.035, 0.33] }],
  },
  catOwner: {
    coat: { tint: 0x7a6a86, gain: 10 },
    trousers: { tint: 0x3c4458, gain: 6 },
    hair: { tint: 0x4c382a, gain: 3.4 },
    tie: null,
    brow: 0x3c2e24,
    skin: 0xf6d8c4,
    headScale: [0.98, 1.02, 0.99],
    face: { jaw: -0.02, nose: -0.05 },
    hat: null,
    scarf: 0x8c8878,
    glasses: null,
    hands: [{ at: [0.09, 1.06, 0.2], aim: [0.02, 1.07, 0.33] }, { at: [-0.09, 1.07, 0.2], aim: [-0.02, 1.08, 0.33] }],
  },
  stargazer: {
    coat: { tint: 0x3c5a80, gain: 10 },
    trousers: { tint: 0x33363e, gain: 5 },
    hair: { tint: 0x40302a, gain: 3 },
    tie: null,
    brow: 0x382c24,
    skin: 0xf4d4be,
    headScale: [0.97, 1, 0.99],
    face: { jaw: -0.08, nose: -0.08 },
    hat: { shape: 'knit', tint: 0xb4a88c },
    scarf: 0x7a3a3c,
    glasses: 0x2c2a30,
    hands: [{ at: [0.09, 1.06, 0.2], aim: [0.02, 1.07, 0.33] }, { at: [-0.09, 1.07, 0.2], aim: [-0.02, 1.08, 0.33] }],
  },
  mayor: {
    coat: { tint: 0x2c3a58, gain: 6 },
    trousers: { tint: 0x262e40, gain: 5 },
    hair: { tint: 0xb4b2ac, gain: 4.8 },
    tie: { tint: 0xa88a30, gain: 2.4 },
    brow: 0x8a8680,
    skin: 0xf0c8ae,
    headScale: [1.06, 0.99, 1.03],
    face: { jaw: 0.3, nose: 0.3 },
    hat: null,
    scarf: null,
    glasses: null,
    hands: [{ at: [0.06, 0.93, 0.19], aim: [-0.02, 0.9, 0.24] }, { at: [-0.06, 0.94, 0.2], aim: [0.02, 0.91, 0.25] }],
  },
  // 追悼式の参列者と、碑の横に立つ係の人。喪服
  mourner: {
    coat: { tint: 0x1c1d22, gain: 4 },
    trousers: { tint: 0x1a1b1f, gain: 4 },
    hair: { tint: 0x2a2422, gain: 2.6 },
    tie: { tint: 0x101114, gain: 1.2 },
    brow: 0x2a2422,
    skin: 0xe8c8b4,
    headScale: [1, 1, 1],
    face: { jaw: 0.1, nose: 0.1 },
    hat: null,
    scarf: null,
    glasses: null,
    hands: [{ at: [0.05, 0.82, 0.16], aim: [-0.02, 0.72, 0.19] }, { at: [-0.05, 0.83, 0.17], aim: [0.02, 0.73, 0.2] }],
  },
  elder: {
    coat: { tint: 0x222328, gain: 4 },
    trousers: { tint: 0x1c1d21, gain: 4 },
    hair: { tint: 0x9a9690, gain: 4 },
    tie: { tint: 0x101114, gain: 1.2 },
    brow: 0x7a746c,
    skin: 0xe4bea6,
    headScale: [1.03, 0.98, 1.01],
    face: { jaw: 0.26, nose: 0.4 },
    hat: null,
    scarf: null,
    glasses: null,
    hands: [{ at: [0.05, 0.82, 0.16], aim: [-0.02, 0.72, 0.19] }, { at: [-0.05, 0.83, 0.17], aim: [0.02, 0.73, 0.2] }],
  },
  official: {
    coat: { tint: 0x1e2026, gain: 4 },
    trousers: { tint: 0x1a1b1f, gain: 4 },
    hair: { tint: 0x241f1d, gain: 2.4 },
    tie: { tint: 0x101114, gain: 1.2 },
    brow: 0x241f1d,
    skin: 0xecd0be,
    headScale: [0.96, 1.03, 1],
    face: { jaw: -0.06, nose: 0.16 },
    hat: null,
    scarf: null,
    glasses: null,
    hands: [{ at: [0.05, 0.82, 0.16], aim: [-0.02, 0.72, 0.19] }, { at: [-0.05, 0.83, 0.17], aim: [0.02, 0.73, 0.2] }],
  },
  // 迷子を送り届けた俳優。ほかの人より、顔立ちを細く整える
  actor: {
    coat: { tint: 0x2c3c5c, gain: 8 },
    trousers: { tint: 0x23262e, gain: 5 },
    hair: { tint: 0x2c1f18, gain: 3 },
    tie: { tint: 0x7a2c34, gain: 2.4 },
    brow: 0x281e18,
    skin: 0xf6dcca,
    headScale: [0.94, 1.02, 0.98],
    face: { jaw: -0.12, nose: -0.08 },
    hat: null,
    scarf: null,
    glasses: null,
    hands: [{ at: [0.2, 1.08, 0.22], aim: [0.17, 1.12, 0.36] }, { at: [-0.2, 1.09, 0.22], aim: [-0.17, 1.13, 0.36] }],
  },
  fishDealer: {
    coat: { tint: 0x54707c, gain: 9 },
    trousers: { tint: 0x30343a, gain: 5 },
    hair: { tint: 0x6a6660, gain: 4 },
    tie: null,
    brow: 0x5c5650,
    skin: 0xf4d0b4,
    headScale: [1.01, 1, 1.02],
    face: { jaw: 0.14, nose: 0.54 },
    hat: { shape: 'cap', tint: 0x1c3c5c },
    scarf: 0xa09c90,
    apron: 0x24382c,
    glasses: 0x3a3c40,
    hands: [{ at: [0.07, 0.94, 0.19], aim: [-0.02, 0.91, 0.25] }, { at: [-0.07, 0.95, 0.2], aim: [0.02, 0.92, 0.26] }],
  },
  // 山に通い慣れた、クマの研究者
  stormReporter: {
    coat: { tint: 0x33507c, gain: 9 },
    trousers: { tint: 0x2a3040, gain: 4 },
    hair: { tint: 0x241e1a, gain: 1.6 },
    tie: null,
    brow: 0x2c2420,
    skin: 0xf0ccb0,
    headScale: [0.98, 1.02, 1],
    face: { jaw: -0.1, nose: -0.3 },
    hat: { shape: 'helmet', tint: 0xc9ccc8 },
    scarf: 0x33507c,
    vest: 0xb4511c,
    glasses: null,
    hands: [{ at: [0.2, 0.98, 0.16], aim: [0.12, 0.93, 0.3] }, { at: [-0.07, 1.2, 0.24], aim: [0.06, 1.29, 0.26] }],
  },
  bearExpert: {
    coat: { tint: 0x5c6448, gain: 9 },
    trousers: { tint: 0x4a4438, gain: 5 },
    hair: { tint: 0x9a9690, gain: 5.4 },
    tie: { tint: 0x5a3a24, gain: 2.4 },
    brow: 0x6e6a62,
    skin: 0xecc4a4,
    headScale: [1.05, 0.99, 1.03],
    face: { jaw: 0.2, nose: 0.46 },
    hat: null,
    scarf: null,
    glasses: 0x2c2a28,
    hands: [{ at: [0.17, 1.04, 0.22], aim: [0.1, 1.05, 0.36] }, { at: [-0.18, 1, 0.21], aim: [-0.11, 0.98, 0.35] }],
  },
} as const satisfies Record<string, IntervieweeLook>

export type IntervieweeId = keyof typeof INTERVIEWEES

export interface IntervieweeModel {
  /** 原点は足元、正面は +Z */
  object: Group
  /** 両手で持つ物の置き場所。胸の前にある */
  held: Group
  setPose(pose: { breath: number; blink: number; mouth: number; smile: number; nod: number; turn: number; gaze: number }): void
}

/** 頭に載る半球。前が立ち上がる。size は幅・高さ・奥行きの半分、ridges は縦の継ぎ目や畝の数と深さ */
function createDome([w, h, d]: Vec3, ridges: { count: number; depth: number; sharp: number }): BufferGeometry {
  const crown = new SphereGeometry(1, 48, 18, 0, Math.PI * 2, 0, Math.PI / 2)
  const dome = crown.getAttribute('position')
  for (let i = 0; i < dome.count; i++) {
    const [x, y, z] = [dome.getX(i), dome.getY(i), dome.getZ(i)]
    const seam = 1 - ridges.depth * Math.exp(-((Math.sin(Math.atan2(x, z) * (ridges.count / 2)) / ridges.sharp) ** 2))
    const wide = (1 - y ** 5 * 0.1) * seam
    dome.setXYZ(i, x * w * wide, (y ** 0.8 + 0.1 * Math.max(z, 0) * y) * h * seam, z * d * wide)
  }
  crown.computeVertexNormals()
  return crown
}

/** 前へ伸びて、両端が下がるつば。裏からも見えるよう、2枚重ねる。 */
function addBrim(parent: Group, material: Material, { radius, depth, at: [baseY, baseZ], long }: { radius: number; depth: number; at: readonly [number, number]; long: number }): void {
  const brim = (lift: number): BufferGeometry =>
    sheet(20, 6, [0.2, 0.08], 0.2, (u, v) => {
      const a = (u - 0.5) * 2.1
      const reach = v * long * Math.cos(a) ** 0.6
      return [Math.sin(a) * (radius + reach * 0.25), baseY - Math.sin(a) ** 2 * 0.02 - reach * 0.36 + lift, baseZ + Math.cos(a) * depth + reach]
    })
  addMesh(parent, brim(0), material)
  addMesh(parent, brim(-0.003).setIndex(Array.from(brim(0).getIndex()?.array ?? []).reverse()), material)
}

/** 帽子。座標は、立っているモデルの足元が原点。 */
function addHat(parent: Group, library: SurfaceLibrary, { shape, tint }: NonNullable<IntervieweeLook['hat']>): void {
  if (shape === 'cap') {
    // 天井は平たく、6枚の布の継ぎ目が、縦に走る
    const cloth = library.material('cloth', tint)
    addMesh(parent, createDome([0.1, 0.095, 0.124], { count: 6, depth: 0.018, sharp: 0.12 }), cloth, [0, 1.655, 0.006], [-0.06, 0, 0])
    addMesh(parent, turned([[0, 0.003], [0.007, 0.002], [0.009, -0.002]], 14), cloth, [0, 1.754, 0])
    addBrim(parent, cloth, { radius: 0.101, depth: 0.126, at: [1.664, 0.008], long: 0.075 })
    return
  }
  if (shape === 'knit') {
    // 縦の畝と、折り返した縁
    const wool = library.material('knit', tint)
    addMesh(parent, createDome([0.099, 0.118, 0.12], { count: 30, depth: 0.02, sharp: 0.6 }), wool, [0, 1.655, 0.004], [-0.1, 0, 0])
    addMesh(parent, sheet(90, 8, [0.7, 0.07], 0.2, (u, v) => {
      const a = u * Math.PI * 2
      const swell = 0.006 + 0.009 * Math.sin(v * Math.PI) + 0.0022 * Math.sin(a * 30)
      return [Math.sin(a) * (0.099 + swell), 1.635 + v * 0.052 + 0.012 * Math.cos(a), 0.004 + Math.cos(a) * (0.12 + swell)]
    }), wool)
    return
  }
  if (shape === 'driver') {
    const cap = createDriverCap(library)
    cap.position.set(0, 1.652, 0.002)
    cap.rotation.x = -0.05
    cap.scale.setScalar(0.97)
    parent.add(cap)
    return
  }
  if (shape === 'band') {
    // ねじって額に巻いた手拭い。2本の撚りと、横で結んだ端
    const cloth = library.material('cloth', tint)
    for (const phase of [0, Math.PI]) {
      addMesh(parent, pipe(Array.from({ length: 72 }, (_, i): Vec3 => {
        const a = (i / 72) * Math.PI * 2
        const twist = a * 9 + phase
        const r = 1.03 + 0.07 * Math.cos(twist)
        return [Math.sin(a) * 0.094 * r, 1.672 + 0.008 * Math.sin(twist) + 0.014 * Math.cos(a), 0.004 + Math.cos(a) * 0.117 * r]
      }), 0.0105, 216, 7, true), cloth)
    }
    for (const lift of [-0.5, 0.35]) addMesh(parent, pipe([[0.1, 1.672, 0.03], [0.118, 1.675 + lift * 0.02, 0.042], [0.134, 1.675 + lift * 0.055, 0.05]], 0.0085, 8, 7), cloth)
    return
  }
  // 作業用のヘルメット。頭頂から前後へ走る溝と、短いつば、顎の紐
  const shell = library.material('paintedMetal', tint, 0.5)
  addMesh(parent, createDome([0.112, 0.118, 0.137], { count: 6, depth: -0.022, sharp: 0.2 }), shell, [0, 1.65, 0.002], [-0.05, 0, 0])
  addMesh(parent, turned([[0.985, -0.006], [1.02, -0.004], [1.02, 0.004], [0.985, 0.006]], 48).scale(0.114, 1, 0.139), shell, [0, 1.652, 0.002], [-0.05, 0, 0])
  addBrim(parent, shell, { radius: 0.112, depth: 0.134, at: [1.652, 0.004], long: 0.042 })
  const strap = new MeshStandardMaterial({ color: 0x23272c, roughness: 0.8 })
  // 耳の前を通り、頬に沿って、顎の下で留まる
  addMesh(parent, pipe([[-0.088, 1.655, 0.012], [-0.083, 1.6, 0.018], [-0.071, 1.545, 0.034], [-0.042, 1.5, 0.066], [0, 1.487, 0.082], [0.042, 1.5, 0.066], [0.071, 1.545, 0.034], [0.083, 1.6, 0.018], [0.088, 1.655, 0.012]], 0.0036, 48, 6), strap)
}

/** 首に巻いて、前で両端を垂らした布。上着の合わせ目を覆う。 */
function addScarf(parent: Group, cloth: Material): void {
  addMesh(parent, sheet(48, 8, [0.5, 0.07], 0.2, (u, v) => {
    const a = u * Math.PI * 2
    const fold = Math.sin(v * Math.PI)
    const front = Math.max(Math.cos(a), 0)
    const r = 0.068 + fold * 0.02 + 0.004 * Math.sin(a * 9 + v * 7)
    return [Math.sin(a) * r * 1.02, 1.425 + v * 0.055 - front * 0.035 + 0.004 * Math.sin(a * 5), -0.022 + Math.cos(a) * r * 1.02 + front * 0.012]
  }), cloth)
  for (const side of [-1, 1]) {
    addMesh(parent, sheet(10, 14, [0.1, 0.26], 0.2, (u, v) => {
      const across = (u - 0.5) * (0.05 + v * 0.045)
      const pleat = 0.005 * Math.sin(u * 11 + side) * (1 - v * 0.4)
      return [side * (0.018 + v * 0.03) + across, 1.44 - v * 0.24, 0.066 + 0.062 * smooth(0, 0.45, v) - Math.abs(across) * 0.25 + pleat + side * 0.003]
    }), cloth)
  }
}

/** 胸から腿までの前掛け。上着の合わせ目と釦を覆い、紐を首の後ろへ回す。 */
function addApron(parent: Group, cloth: Material): void {
  const depth = (x: number, y: number): number => -0.02 + (0.18 + 0.014 * smooth(1.3, 1.05, y)) * Math.sqrt(1 - (x / 0.23) ** 2)
  addMesh(parent, sheet(24, 32, [0.4, 0.72], 0.2, (u, v) => {
    const y = 1.392 - v * 0.72
    const x = (0.5 - u) * (0.2 + 0.18 * smooth(0.18, 0.36, v))
    return [x, y, depth(x, y) + 0.004 * Math.sin(u * 17) * smooth(0.45, 1, v)]
  }), cloth)
  // 腰の紐
  addMesh(parent, sheet(24, 2, [0.4, 0.03], 0.2, (u, v) => {
    const x = (0.5 - u) * 0.39
    const y = 1.105 - v * 0.034
    return [x, y, depth(x, y) + 0.005]
  }), cloth)
  for (const side of [-1, 1]) addMesh(parent, pipe([[side * 0.092, 1.385, depth(0.092, 1.385) + 0.003], [side * 0.086, 1.43, 0.098], [side * 0.08, 1.47, 0.04]], 0.006, 12, 6), cloth)
}

/** 反射する帯の付いた、作業用のベスト。上着の合わせ目を覆う。 */
function addVest(parent: Group, cloth: Material): void {
  const [top, bottom] = [1.4, 0.93]
  const depth = (x: number, y: number): number => -0.02 + (0.184 + 0.012 * smooth(1.3, 1.05, y)) * Math.sqrt(Math.max(0, 1 - (x / 0.235) ** 2))
  const panel = (from: readonly [number, number], to: readonly [number, number], lift: number, material: Material): void => {
    addMesh(parent, sheet(22, 22, [Math.abs(from[0] - to[0]), Math.abs(from[1] - to[1])], 0.2, (u, v) => {
      const [x, y] = [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * v]
      // 襟ぐりは、首へ向かって V に開く
      const neck = Math.max(0, 0.1 - (top - y) * 0.62)
      const spread = Math.sign(x || 1) * Math.max(Math.abs(x) * (1 - 0.18 * smooth(1.28, 1.4, y)), neck)
      return [spread, y, depth(spread, y) + lift + 0.003 * Math.sin(x * 60) * smooth(1.15, 0.95, y)]
    }), material)
  }
  const band = new MeshStandardMaterial({ color: 0x8e938c, roughness: 0.35, emissive: 0xffffff, emissiveIntensity: 0.05 })
  for (const s of [-1, 1]) {
    const [inner, outer] = [s * 0.003, s * 0.17]
    const [left, right] = s > 0 ? [inner, outer] : [outer, inner]
    panel([left, bottom], [right, top], 0.008, cloth)
    for (const y of [1.0, 1.13]) panel([left, y], [right, y + 0.045], 0.011, band)
    panel([s > 0 ? 0.088 : -0.128, 1.175], [s > 0 ? 0.128 : -0.088, top - 0.01], 0.011, band)
  }
}

/** 取材に答える人。読み込めなければ null。 */
export function createInterviewee(library: SurfaceLibrary, id: IntervieweeId): IntervieweeModel | null {
  const character = createCharacter('turningMan')
  if (!character) return null
  const look: IntervieweeLook = INTERVIEWEES[id]
  const object = new Group()
  object.add(character.root)
  const reach = (['Left', 'Right'] as const).map((side) => createArm(character, side, [side === 'Left' ? 0.8 : -0.8, -1, -0.5]))
  const neck = character.pivot('Head')
  neck.scale.set(...look.headScale)
  for (const mesh of character.meshes) {
    const [material] = [mesh.material].flat()
    if (!(material instanceof MeshStandardMaterial)) continue
    const { name } = material
    if (name === 'coat' || name === 'trousers' || name === 'hair') mesh.material = dye(material, look[name])
    if (name === 'brow' || name === 'skin') {
      const painted = material.clone()
      painted.color.set(look[name])
      mesh.material = painted
    }
    if (['brow', 'hair', 'teeth', 'tongue'].includes(name) || (name === 'skin' && mesh.morphTargetInfluences !== undefined)) reshapeFace(mesh, STANDING_FACE, look.face)
    if (name === 'tie') {
      if (look.tie) mesh.material = dye(material, look.tie)
      else mesh.visible = false
    }
  }

  // 被り物と眼鏡は、頭の骨の座標に置く
  const worn = new Group()
  worn.position.copy(character.bone('Head').getWorldPosition(new Vector3())).negate()
  neck.add(worn)
  if (look.hat) addHat(worn, library, look.hat)
  if (look.glasses !== null) addGlasses(worn, look.glasses, STANDING_FACE)
  if (look.scarf !== null) addScarf(object, library.material('cloth', look.scarf))
  if (look.apron !== undefined) addApron(object, library.material('cloth', look.apron))
  if (look.vest !== undefined) addVest(object, library.material('cloth', look.vest))

  const held = new Group()
  held.position.set(0, 1, 0.225)
  held.rotation.x = -0.12
  object.add(held)
  look.hands?.forEach(({ at, aim }, i) => reach[i](at, aim))
  return {
    object,
    held,
    setPose({ breath, blink, mouth, smile, nod, turn, gaze }) {
      character.root.position.y = breath * 0.0022
      neck.rotation.set(nod, turn, turn * 0.25)
      setEyes(character, blink, gaze, 0)
      character.setMorph('jawOpen', mouth * CHARACTERS.speechJaw)
      character.setMorph('mouthFunnel', mouth * CHARACTERS.speechFunnel)
      character.setMorph('mouthSmileLeft', smile)
      character.setMorph('mouthSmileRight', smile)
      character.setMorph('mouthSmile', smile)
    },
  }
}

export interface SeatedSelf {
  /** 原点は、立ったときの足元。正面は +Z で、椅子に座った高さまで下げて使う */
  object: Group
  /** 首の付け根（object の座標） */
  collar: Vector3
  /** 胸の左側に滲む血の広がり（0〜1） */
  setStain(level: number): void
}

/** 胸の血の中心（初期姿勢の座標） */
const STAIN_AT = [0.052, 1.265, 0.1] as const

/** 見下ろしたときに映る、椅子に座った自分の体。首から上は無い。目の前に映るので、only の灯だけで照らす。読み込めなければ null。 */
export function createSeatedSelf(only: readonly Light[]): SeatedSelf | null {
  const character = createCharacter('turningMan')
  if (!character) return null
  const object = new Group()
  object.add(character.root)
  const collar = character.bone('Neck').getWorldPosition(new Vector3())
  // 手を膝に置いて、腰掛ける
  for (const [side, s] of [['Left', 1], ['Right', -1]] as const) {
    createArm(character, side, [s * 0.8, -1, -0.5])([s * 0.17, 1.03, 0.27], [s * 0.11, 0.97, 0.5])
    character.bone(`${side}UpLeg`).rotation.x = -1.45
    character.bone(`${side}Leg`).rotation.x = 1.4
  }
  character.pivot('Neck').scale.setScalar(0.001)
  const stained = uniform(0)
  const from = positionGeometry.sub(vec3(...STAIN_AT)).mul(vec3(1, 0.8, 0.5))
  const edge = from.length().add(mx_noise_float(positionGeometry.mul(34)).mul(0.012))
  const soaked = smoothstep(stained.mul(0.105), stained.mul(0.105).sub(0.022), edge).mul(smoothstep(0, 0.05, stained))
  const node = lights([...only])
  const made = new Map<Material, Material>()
  for (const mesh of character.meshes) {
    const [source] = [mesh.material].flat()
    if (!(source instanceof MeshStandardMaterial)) continue
    let material = made.get(source)
    if (!material) {
      const { map, normalMap: relief, normalScale, roughness, alphaTest, side, vertexColors } = source
      // 暗い部屋で見下ろしても、形が沈まない色にする
      const lit = new MeshStandardNodeMaterial({ map, normalMap: relief, normalScale, roughness, alphaTest, side, vertexColors, color: source.color.clone().multiplyScalar(source.name === 'coat' || source.name === 'trousers' ? 2.1 : 1) })
      lit.lightsNode = node
      if (source.name !== 'skin' && source.name !== 'shoes') {
        lit.colorNode = mix(materialColor, vec3(0.1, 0.004, 0.003), soaked.mul(0.94))
        lit.roughnessNode = mix(float(roughness), float(0.24), soaked)
      }
      material = lit
      made.set(source, material)
    }
    mesh.material = material
  }
  return {
    object,
    collar,
    setStain(level) {
      stained.value = level
    },
  }
}

/** ANM-69: 棚の奥から覗く顔の、血の気のない肌 */
export const SHELF_PALLOR: Dye = { tint: 0xc8cbc4, gain: 2.1 }

export interface BuriedHead {
  /** 原点は首の切れ目、顔は +Z */
  object: Group
  /** blink は1で目を閉じ、負で見開く。gaze・gazeY は瞳の向き（-1〜1）、mouth は口の開き */
  setPose(pose: { blink: number; gaze: number; gazeY: number; mouth: number }): void
}

/** ANM-68・ANM-69: 髪のない首。pallor を渡すと、肌の色みを抜いて染める。読み込めなければ、仮の頭になる。 */
export function createBuriedHead(library: SurfaceLibrary, pallor?: Dye): BuriedHead {
  const object = new Group()
  const character = createCharacter('turningMan')
  if (!character) {
    const head = createHead(library, true, 64)
    head.group.position.y = 0.12
    object.add(head.group)
    return { object, setPose: ({ blink, gaze, gazeY, mouth }) => head.setExpression({ blink, gaze, gazeY, mouth, warp: 0 }) }
  }
  for (const mesh of character.meshes) {
    const [material] = [mesh.material].flat()
    if (!SHADOWLESS.has(material.name) && !(material.name === 'skin' && mesh.morphTargetInfluences !== undefined)) mesh.removeFromParent()
    else if (material.name === 'button') mesh.removeFromParent()
    else if (material.name === 'skin' && material instanceof MeshStandardMaterial) {
      // 血の気の引いた肌
      const pale = pallor ? dye(material, pallor) : material.clone()
      if (!pallor) pale.color.set(0xc3cdb0)
      pale.roughness *= 0.8
      mesh.material = pale
    }
    // 範囲を測るとき、全頂点を骨で動かして数えずに済ませる
    if (mesh instanceof SkinnedMesh) {
      mesh.boundingBox = new Box3().setFromArray(Float32Array.from({ length: mesh.geometry.getAttribute('position').count * 3 }, (_, i) => mesh.geometry.getAttribute('position').getComponent(Math.floor(i / 3), i % 3)))
    }
  }
  character.root.position.set(0, -1.425, -0.018)
  object.add(character.root)
  return {
    object,
    setPose({ blink, gaze, gazeY, mouth }) {
      setEyes(character, blink, gaze, gazeY)
      character.setMorph('jawOpen', mouth * 0.7)
      character.setMorph('mouthFunnel', mouth * 0.3)
      character.setMorph('browInnerUp', 0.4)
    },
  }
}

export interface BearModel {
  /** 原点は足元の中央、顔は +Z。普通のクマは体長約1.5m、そうでない方は約3.7m */
  object: Group
  /** 1つの動きの、指定した秒数の姿勢にする。look は、普通のクマにだけある */
  pose(clip: 'Idle' | 'Walk' | 'Look' | 'Roar' | 'Burst', seconds: number, loop: boolean): void
}

/** NRM-42 の普通のクマか、ANM-90 の、熊ではない何か。読み込めなければ null。 */
export function createBear(kind: 'bear' | 'bearThing'): BearModel | null {
  const character = createCharacter(kind)
  if (!character) return null
  // 毛は、透ける板が何重にも重なる。つやまで計算すると、寄った映像が1枚で約4ms 重くなる。つやの分だけ暗くなるので、色を明るめにする
  for (const mesh of character.meshes) {
    const [material] = [mesh.material].flat()
    if (!(material instanceof MeshStandardMaterial) || !['fur', 'nbody'].includes(material.name)) continue
    const { map, normalMap, alphaTest, side, vertexColors } = material
    mesh.material = new MeshLambertMaterial({ name: material.name, color: material.color.clone().multiplyScalar(1.7), map, normalMap, normalScale: material.normalScale, alphaTest, side, vertexColors })
  }
  const object = new Group()
  object.add(character.root)
  return { object, pose: character.pose }
}

export interface StandoffModel {
  /** 原点は足元、顔は +Z。目の高さは約1.6m */
  object: Group
  /** 姿勢を決める。瞳は camera を追うので、カメラを動かした後に呼ぶ。loom は、前へかがんで覗き込む強さ（0〜1） */
  setPose(seconds: number, pose: StandoffPose, camera: Camera, loom?: number): void
  /** 暗がりで、目だけを光らせる。glow は目の明るさ、pupil は瞳の奥の照り返し（0〜1） */
  setGlow(glow: number, pupil: number): void
}

/** ANM-89: 目出し帽の男（balaclava.ts）。放送の窓と、放置した後の自室で同じ物を使う。skin は、布からのぞく肌の色。 */
export function createStandoffMan(library: SurfaceLibrary, skin: number = STANDOFF.skin): StandoffModel {
  const object = new Group()
  const character = createCharacter('turningMan')
  if (!character) {
    const head = createHead(library, true, 64)
    head.group.position.y = 1.55
    object.add(head.group)
    return {
      object,
      setPose(_seconds, { look, turn, frown, blink, sway }) {
        head.group.rotation.set(sway, STANDOFF.headTurn * turn, 0)
        head.setExpression({ blink: blink - 0.4 * frown, gaze: look, gazeY: 0, mouth: 0, warp: 0 })
      },
      setGlow() {},
    }
  }
  const man = bake('目出し帽', () => dressStandoffMan(character.root))
  for (const mesh of character.meshes) {
    const [material] = [mesh.material].flat()
    if (material instanceof MeshStandardMaterial && mesh.name.replace(/_\d+$/, '') === 'Head') material.color.set(skin)
  }
  object.add(character.root)
  return {
    object,
    setPose(seconds, pose, camera, loom = 0) {
      character.pose('Idle', seconds, true)
      if (loom > 0) for (const [name, bend] of [['Spine', 0.55], ['Spine1', 0.35], ['Spine2', 0.1]] as const) character.bone(name).rotation.set(bend * loom, 0, 0)
      man.setPose(pose, camera)
      if (loom > 0) for (const side of ['Left', 'Right']) character.setMorph(`eyeWide${side}`, Math.max(0, 0.9 * pose.frown - pose.blink))
    },
    setGlow: man.setGlow,
  }
}

/** 神隠しの神（ANM-96 の映像と結末）・船の中で待つ宇宙人（ANM-95 の結末）・帰り道で待つ巨人と獣（ANM-45・ANM-38）。原点は足元、正面は +Z */
export interface Visitant {
  object: Group
  /** 1つの動きの、指定した秒数の姿勢にする。loop が false なら最後の姿勢で止まる */
  pose(clip: string, seconds: number, loop: boolean): void
  setMorph(name: string, value: number): void
}

/** 読み込めなければ null。 */
export function createVisitant(id: 'ghost' | 'alien' | LateCharacterId, only?: readonly Light[]): Visitant | null {
  const character = createCharacter(id)
  if (!character) return null
  if (only) limitLights(character.meshes, only)
  const object = new Group()
  object.add(character.root)
  return { object, pose: character.pose, setMorph: character.setMorph }
}
