import {
  type Box3,
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  type ColorRepresentation,
  DirectionalLight,
  Float32BufferAttribute,
  InstancedMesh,
  Light,
  Material,
  Mesh,
  MeshStandardNodeMaterial,
  type Object3D,
  PerspectiveCamera,
  Scene,
  SkinnedMesh,
  SpotLight,
  Texture,
  TubeGeometry,
  Vector3,
} from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CAMERA, LIVE_LOOK, ON_AIR, QUALITY } from './broadcastConfig.ts'
import type { NewsContent } from './newsFeed.ts'
import { createPhotoSurface } from './photoSurfaces.ts'
import { type Surface, type SurfaceId, SURFACES } from './textures.ts'

export type Vec3 = readonly [number, number, number]

export function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1)
}

export function smooth(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

/** 番組内のシーンで共有する素材置き場。dispose で全テクスチャを解放する。 */
export class SurfaceLibrary {
  private readonly cache = new Map<SurfaceId, Surface>()
  private readonly photoParts = new Map<string, Texture>()
  private readonly materials = new Map<string, MeshStandardNodeMaterial>()

  get(id: SurfaceId): Surface {
    let surface = this.cache.get(id)
    if (!surface) {
      surface = createPhotoSurface(id, this.photoParts) ?? SURFACES[id]()
      this.cache.set(id, surface)
    }
    return surface
  }

  /** 同じ指定なら同じ material を返す（mergeStatic でまとめるため）。書き換えるときは clone すること。 */
  material(id: SurfaceId, color = 0xffffff, metalness = 0): MeshStandardNodeMaterial {
    const key = `${id}/${color}/${metalness}`
    let material = this.materials.get(key)
    if (!material) {
      material = new MeshStandardNodeMaterial({ ...this.get(id), color, metalness })
      this.materials.set(key, material)
    }
    return material
  }

  /** ノードからだけ参照されるテクスチャは、シーンをたどっても見つからないためここで解放する。 */
  dispose(): void {
    for (const material of this.materials.values()) material.dispose()
    for (const surface of this.cache.values()) {
      for (const value of Object.values(surface)) if (value instanceof Texture) value.dispose()
    }
    this.materials.clear()
    this.cache.clear()
    this.photoParts.clear()
  }
}

export function glow(color: ColorRepresentation, intensity: number, map?: Texture): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({
    color: 0x111111,
    emissive: color,
    emissiveIntensity: intensity,
    roughness: 0.4,
  })
  if (map) {
    material.map = map
    material.color = new Color(0x888888)
    material.emissiveMap = map
  }
  return material
}

/** テクスチャの密度を実寸に揃えた箱。tile は1枚分の長さ（m）。 */
export function worldBox(w: number, h: number, d: number, tile = 2): BoxGeometry {
  const geometry = new BoxGeometry(w, h, d)
  const uv = geometry.getAttribute('uv')
  const sizes: readonly (readonly [number, number])[] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = sizes[Math.floor(i / 4)]
    uv.setXY(i, (uv.getX(i) * u) / tile, (uv.getY(i) * v) / tile)
  }
  return geometry
}

/** 模様の縦横を入れ替える。 */
export function turnUv(geometry: BufferGeometry): BufferGeometry {
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i))
  return geometry
}

export function addMesh(
  parent: Object3D,
  geometry: BufferGeometry,
  material: Material,
  position: Vec3 = [0, 0, 0],
  rotation: Vec3 = [0, 0, 0],
): Mesh {
  const mesh = new Mesh(geometry, material)
  mesh.position.set(...position)
  mesh.rotation.set(...rotation)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

/** この目印がついた物体は動くため、mergeStatic の対象から外す。 */
export function markDynamic<T extends Object3D>(object: T): T {
  object.userData.dynamic = true
  return object
}

/** 動かない Mesh を material ごとに1つへまとめ、描画回数を減らす。markDynamic 済みの物を渡しても何もしないので、印はまとめた後に付ける。 */
export function mergeStatic(root: Object3D): void {
  root.updateMatrixWorld(true)
  const toRoot = root.matrixWorld.clone().invert()
  const groups = new Map<string, Mesh[]>()
  const collect = (object: Object3D): void => {
    if (object.userData.dynamic) return
    if (object instanceof Mesh && !(object instanceof InstancedMesh) && object.material instanceof Material) {
      const key = `${object.material.uuid}/${object.castShadow}/${object.receiveShadow}/${object.renderOrder}`
      const list = groups.get(key)
      if (list) list.push(object)
      else groups.set(key, [object])
    }
    for (const child of object.children) collect(child)
  }
  collect(root)
  for (const list of groups.values()) {
    if (list.length < 2) continue
    const indexed = list.every((mesh) => mesh.geometry.getIndex())
    const parts = list.map((mesh) => {
      const source: BufferGeometry = mesh.geometry
      const part = !indexed && source.getIndex() ? source.toNonIndexed() : source.clone()
      return part.applyMatrix4(toRoot.clone().multiply(mesh.matrixWorld))
    })
    const [first] = list
    const merged = new Mesh(mergeGeometries(parts), first.material)
    merged.castShadow = first.castShadow
    merged.receiveShadow = first.receiveShadow
    merged.renderOrder = first.renderOrder
    root.add(merged)
    for (const part of parts) part.dispose()
    for (const mesh of list) {
      mesh.geometry.dispose()
      mesh.removeFromParent()
    }
  }
}

/** 影を一度だけ描いて使い回す。影を落とす物が動いたら、返り値の照明の shadow.needsUpdate で描き直す。 */
export function freezeShadows(root: Object3D): (SpotLight | DirectionalLight)[] {
  const lights: (SpotLight | DirectionalLight)[] = []
  root.traverse((object) => {
    if ((object instanceof SpotLight || object instanceof DirectionalLight) && object.castShadow) {
      object.shadow.autoUpdate = false
      object.shadow.needsUpdate = true
      lights.push(object)
    }
  })
  return lights
}

/** 両端の間でたるむ電線・コード。 */
export function sagCurve(from: Vec3, to: Vec3, sag: number): CatmullRomCurve3 {
  const a = new Vector3(...from)
  const b = new Vector3(...to)
  const points = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8
    const p = a.clone().lerp(b, t)
    p.y -= sag * 4 * t * (1 - t)
    return p
  })
  return new CatmullRomCurve3(points)
}

export function addCable(parent: Object3D, from: Vec3, to: Vec3, sag: number, radius: number, material: Material): void {
  addMesh(parent, new TubeGeometry(sagCurve(from, to, sag), 24, radius, 5), material)
}

/** 断面を連ねた形。胴体・腕・枝など、太さの変わる有機的な形に使う。 */
export interface Ring {
  center: Vec3
  rx: number
  rz: number
}

/** 断面を滑らかに補間する。t は 0〜1。 */
export function sampleRings(rings: readonly Ring[], t: number): Ring {
  const x = clamp01(t) * (rings.length - 1)
  const i = Math.min(Math.floor(x), rings.length - 2)
  const f = x - i
  const at = (k: number): Ring => rings[Math.min(Math.max(k, 0), rings.length - 1)]
  const spline = (pick: (ring: Ring) => number): number => {
    const [a, b, c, d] = [pick(at(i - 1)), pick(at(i)), pick(at(i + 1)), pick(at(i + 2))]
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
  }
  return {
    center: [spline((r) => r.center[0]), spline((r) => r.center[1]), spline((r) => r.center[2])],
    rx: spline((r) => r.rx),
    rz: spline((r) => r.rz),
  }
}

/** 断面を進行方向へ直交させて張る。wrinkle は布のしわの深さ（m）、segments は一周の分割数（長さ方向もこれに合わせる）。 */
export function loft(rings: readonly Ring[], tile = 0.4, wrinkle = 0, segments = 40): BufferGeometry {
  const steps = (rings.length - 1) * Math.round(segments / 4)
  const position: number[] = []
  const uv: number[] = []
  const index: number[] = []
  const axis = new Vector3()
  const side = new Vector3()
  const front = new Vector3()
  let length = 0
  let previous = new Vector3(...rings[0].center)
  for (let s = 0; s <= steps; s++) {
    const t = s / steps
    const { center, rx, rz } = sampleRings(rings, t)
    const c = new Vector3(...center)
    axis
      .set(...sampleRings(rings, t + 0.01).center)
      .sub(new Vector3(...sampleRings(rings, t - 0.01).center))
      .normalize()
    // 垂直に近い軸でも向きが安定するよう、X 軸を基準に断面の向きを決める
    side.set(1, 0, 0).addScaledVector(axis, -axis.x)
    if (side.lengthSq() < 0.05) side.set(0, 0, 1).addScaledVector(axis, -axis.z)
    side.normalize()
    front.crossVectors(side, axis).normalize()
    length += c.distanceTo(previous)
    previous = c
    for (let k = 0; k <= segments; k++) {
      const a = (k / segments) * Math.PI * 2
      const fold =
        wrinkle * (Math.sin(t * 34 + Math.cos(a) * 2.6) * 0.6 + Math.sin(t * 13 + a * 3) * 0.7)
      const p = c
        .clone()
        .addScaledVector(side, Math.cos(a) * (rx + fold))
        .addScaledVector(front, Math.sin(a) * (rz + fold))
      position.push(p.x, p.y, p.z)
      uv.push(((k / segments) * Math.PI * 2 * rx) / tile, length / tile)
    }
  }
  const row = segments + 1
  for (let s = 0; s < steps; s++) {
    for (let k = 0; k < segments; k++) {
      const a = s * row + k
      index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

export function createSpot(
  parent: Object3D,
  color: ColorRepresentation,
  intensity: number,
  position: Vec3,
  target: Vec3,
  angle: number,
  distance: number,
  shadow = true,
): SpotLight {
  const light = new SpotLight(color, intensity, distance, angle, 0.7, 1.6)
  light.position.set(...position)
  light.target.position.set(...target)
  if (shadow) {
    light.castShadow = true
    light.shadow.mapSize.set(QUALITY.shadowMapSize, QUALITY.shadowMapSize)
    light.shadow.camera.near = 0.1
    light.shadow.radius = 4
    light.shadow.bias = -0.0004
    light.shadow.normalBias = 0.02
  }
  parent.add(light, light.target)
  return light
}

/**
 * ワイプも帯も出ない構成（footage）で、画面いっぱいに引き伸ばす範囲。番組画面（1280x720）の座標。
 * どの現場も差し込み映像も、この範囲を中心に作り込んである
 */
export const FOOTAGE_FRAME = { x: 0, y: 0, w: 880, h: 495 } as const

const hash = (n: number): number => {
  const v = Math.sin(n * 127.1) * 43758.5453
  return v - Math.floor(v)
}

/** 滑らかにつながる、繰り返しのない揺れ（-1〜1） */
function wander(time: number, seed: number): number {
  const step = Math.floor(time)
  const t = time - step
  const [from, to] = [hash(step + seed * 57.3), hash(step + 1 + seed * 57.3)]
  return (from + (to - from) * t * t * (3 - 2 * t)) * 2 - 1
}

/** 肩に担いだカメラの揺れ。体の重心が流れ、ときどき足を踏み替えて、すぐに構え直す。time だけで決まるので、カットをまたいでもつながる */
function shoulderSway(time: number, seed: number): number {
  const { tremor, jolt, joltEvery } = ON_AIR.shoulder
  const beat = Math.floor(time / joltEvery + seed * 0.37)
  const since = time - (beat - seed * 0.37 + hash(beat + 3.7) * 0.5) * joltEvery
  const kick = since > 0 ? (hash(beat * 3.1 + seed) * 2 - 1) * (1 - Math.exp(-since * 14)) * Math.exp(-since * 3.2) * Math.cos(since * 7) : 0
  return wander(time * 0.45, seed) + wander(time * 1.25, seed + 11) * 0.42 + wander(time * 7.5, seed + 23) * tremor + kick * jolt
}

/** 電動ズームの進み（0〜1）。急に動き出して急に止まり、歯車の刻みで、わずかにカクつく */
function servoZoom(progress: number): number {
  const { from, to, steps, jerk } = ON_AIR.servo
  const t = clamp01((progress - from) / (to - from))
  return t - (Math.sin(t * steps * Math.PI * 2) * jerk) / (steps * Math.PI * 2)
}

/** オートフォーカスの迷い（0〜1）。始まりでぼけていて、行き過ぎては戻りながら合う */
function huntFocus(seconds: number): number {
  const { seconds: length, hunt } = ON_AIR.focus
  if (seconds < 0 || seconds > length) return 0
  const left = 1 - seconds / length
  return left * left * Math.abs(Math.cos(seconds * hunt))
}

/** 中継カメラ。被写体がワイプと帯を避けた左上寄りに来るよう、光軸をずらす。 */
export class FieldCamera {
  readonly camera: PerspectiveCamera
  private readonly fov: number
  private readonly position: Vector3
  private readonly target: Vector3
  private readonly handheld: number
  private readonly zoomIn: number
  private readonly zoomSeconds: number
  /** カメラごとに違う揺れにするための種 */
  private readonly seed: number
  /** ピントのぼけ（0〜1） */
  defocus = 0

  constructor(
    fov: number,
    position: Vec3,
    target: Vec3,
    handheld = 1,
    zoomIn: number = CAMERA.zoomIn,
    zoomSeconds: number = CAMERA.zoomSeconds,
  ) {
    this.fov = fov
    this.position = new Vector3(...position)
    this.target = new Vector3(...target)
    this.handheld = handheld
    this.zoomIn = zoomIn
    this.zoomSeconds = zoomSeconds
    this.seed = Math.floor(hash(position[0] * 3.1 + position[1] * 7.7 + position[2] * 1.3 + fov) * 40)
    this.camera = new PerspectiveCamera(fov, 16 / 9, 0.1, 900)
    this.setFilling(false)
    this.update(0, 0)
  }

  /** true なら、ワイプと帯を避けた範囲（FOOTAGE_FRAME）だけを、画面いっぱいに写す。 */
  setFilling(filling: boolean): void {
    const { x, y, w, h } = filling ? FOOTAGE_FRAME : { x: 0, y: 0, w: 1280, h: 720 }
    this.camera.setViewOffset(1280, 720, 1280 * (0.5 - 0.33) + x, 720 * (0.5 - 0.37) + y, w, h)
  }

  /** cutSeconds はこのカメラに切り替わってからの秒数。 */
  update(time: number, cutSeconds: number): void {
    const { camera, handheld } = this
    const wave = (a: number, b: number, phase: number): number =>
      (Math.sin(time * a + phase) + Math.sin(time * b + phase * 2.3)) / 2
    const p = CAMERA.shakePosition * handheld
    // 低い周波数は呼吸による揺れ、高い周波数は腕の震え
    camera.position.copy(this.position)
    camera.position.x += wave(0.61, 1.13, 1) * p
    camera.position.y += (Math.sin(time * 1.45) * 0.7 + wave(0.9, 2.1, 2) * 0.3) * p
    camera.lookAt(this.target)
    if (LIVE_LOOK.on) {
      // 望遠では、揺れが大きく見えすぎないよう、脇を締める。1を超える揺れは、もともと大きく作ってある分なので控えめに足す
      const angle = ON_AIR.shoulder.angle * (handheld > 1 ? 1 + (handheld - 1) * 0.5 : handheld) * Math.min(Math.sqrt(this.fov / 40), 1)
      camera.rotation.x += shoulderSway(time, this.seed + 1) * angle
      camera.rotation.y += shoulderSway(time, this.seed + 2) * angle
      camera.rotation.z += shoulderSway(time * 0.8, this.seed + 3) * angle * 0.6
    }
    const progress = cutSeconds / this.zoomSeconds
    camera.fov = this.fov * (1 - this.zoomIn * (LIVE_LOOK.on ? servoZoom(progress) : smooth(0, 1, progress)))
    // 画が切り替わった直後と、ズームの回り始め・止まり際に、ピントを探す。三脚に据えた映像では迷わない
    const { from, to } = ON_AIR.servo
    const moved = Math.min(this.zoomIn / 0.1, 1) * 0.6
    const hunting = Math.max(huntFocus(cutSeconds), huntFocus(cutSeconds - (from + 0.06) * this.zoomSeconds) * moved, huntFocus(cutSeconds - to * this.zoomSeconds) * moved)
    this.defocus = hunting * smooth(0.25, 0.6, handheld)
    camera.updateProjectionMatrix()
  }
}

/** 3D の範囲がカメラにどう映るかを、番組画面の座標（1280x720、左上原点）で返す。映らなければ null。 */
export function projectBox(camera: PerspectiveCamera, { min, max }: Box3): { x: number; y: number; w: number; h: number } | null {
  camera.updateMatrixWorld()
  const [xs, ys]: [number[], number[]] = [[], []]
  for (const x of [min.x, max.x]) {
    for (const y of [min.y, max.y]) {
      for (const z of [min.z, max.z]) {
        const corner = new Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse)
        if (corner.z > -camera.near) return null
        corner.applyMatrix4(camera.projectionMatrix)
        xs.push((corner.x * 0.5 + 0.5) * 1280)
        ys.push((0.5 - corner.y * 0.5) * 720)
      }
    }
  }
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  if (right <= 0 || left >= 1280 || bottom <= 0 || top >= 720) return null
  return { x: left, y: top, w: right - left, h: bottom - top }
}

/** 1つの構図を撮る 1カメ・2カメ・3カメ。1カメは枠の始まりに使う全景。 */
export type CameraSet = readonly [FieldCamera, FieldCamera, FieldCamera]

export type CameraIndex = 0 | 1 | 2

export const CAMERA_INDEXES: readonly CameraIndex[] = [0, 1, 2]

/** いま放送に出ているカメラと、切り替わってからの秒数。 */
export interface Cut {
  /** 枠の冒頭の、スタジオの全画面か。その間、中継現場は映らない */
  studio: boolean
  camera: CameraIndex
  seconds: number
  /** このカットの長さ（秒）と、原稿の何文目か（0始まり）。1文ごとに映像が替わるニュース（cuts）だけが持つ */
  length?: number
  page?: number
  /** 差し込み映像なら、枠の中で何回目か（0始まり）。中継なら null */
  insert: number | null
}

/** カット割りを決めるのに使う、ニュースの内容 */
export type CutSource = Pick<NewsContent, 'id' | 'inserts' | 'cuts'>

/** ニュースごとに決まった並びの、カットの長さと乱数。 */
function createCutDice(newsId: string): { random: () => number; lengthIn: (range: readonly [number, number]) => number } {
  let seed = [...newsId].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 9973, 7)
  const random = (): number => {
    seed = (seed * 16807 + 11) % 2147483647
    return seed / 2147483647
  }
  random()
  return { random, lengthIn: ([min, max]) => min + random() * (max - min) }
}

/** 枠の冒頭にスタジオを全画面で映す秒数。過ぎると、そのニュース専用の絵に切り替わる。キャスターの出ないニュースでは 0。 */
export function leadSecondsOf({ id, cuts }: CutSource, presented: boolean, pageSeconds: number): number {
  if (!presented) return 0
  return cuts ? pageSeconds * CAMERA.directedLead : createCutDice(id).lengthIn(CAMERA.leadSeconds)
}

/** 中継現場が初めて映る秒数。スタジオと、そのニュース専用の絵の後になる。 */
export function relaySecondsOf({ id, cuts }: CutSource, presented: boolean, pageSeconds: number): number {
  if (cuts) return cuts[0] === 'insert' ? cuts.findIndex((shot) => shot !== 'insert') * pageSeconds : presented ? pageSeconds * CAMERA.directedLead : 0
  const { lengthIn } = createCutDice(id)
  const lead = lengthIn(CAMERA.leadSeconds)
  return (presented ? lead : 0) + lengthIn(CAMERA.insertSeconds)
}

/**
 * 枠の経過時間から決まるカット割り。スタジオの全画面 → そのニュース専用の絵（差し込み映像の1種目）→ 中継の順に始まる。
 * presented が false（キャスターの出ないニュース）なら、スタジオは映らない。
 * ニュースごとに決まった並びで、同じカメラも差し込み映像も続かない。用意した差し込み映像は、必ず1度ずつ見せる。
 * 異変の手がかりにならないよう、異変の有無や時刻は渡さない。
 * cuts を書いたニュースは、原稿の1文（pageSeconds）ごとに、決めた映像へ替わる。スタジオは、最初の1文の途中（CAMERA.directedLead）まで映る。
 */
export function cutAt({ id, inserts: footage, cuts }: CutSource, slotSeconds: number, presented: boolean, pageSeconds: number): Cut {
  if (cuts) {
    const page = Math.min(Math.floor(slotSeconds / pageSeconds), cuts.length - 1)
    const lead = presented && page === 0 ? pageSeconds * CAMERA.directedLead : 0
    const seconds = slotSeconds - page * pageSeconds
    const shot = cuts[page]
    if (seconds < lead) return { studio: true, camera: 0, seconds, insert: null }
    const length = pageSeconds - lead
    return shot === 'insert' ? { studio: false, camera: 0, seconds: seconds - lead, insert: 0 } : { studio: false, camera: shot, seconds: seconds - lead, length, page, insert: null }
  }
  const { random, lengthIn } = createCutDice(id)
  let camera: CameraIndex = 0
  const lead = lengthIn(CAMERA.leadSeconds)
  const onAirAt = presented ? lead : 0
  if (slotSeconds < onAirAt) return { studio: true, camera, seconds: slotSeconds, insert: null }
  let start = onAirAt + lengthIn(CAMERA.insertSeconds)
  if (slotSeconds < start) return { studio: false, camera, seconds: slotSeconds - onAirAt, insert: 0 }
  let inserts = 1
  for (;;) {
    const length = lengthIn(CAMERA.cutSeconds)
    if (slotSeconds < start + length) return { studio: false, camera, seconds: slotSeconds - start, insert: null }
    start += length
    if (inserts < footage.length || random() < CAMERA.insertChance) {
      const insertLength = lengthIn(CAMERA.insertSeconds)
      if (slotSeconds < start + insertLength) return { studio: false, camera, seconds: slotSeconds - start, insert: inserts }
      start += insertLength
      inserts++
    }
    const others: CameraIndex[] = CAMERA_INDEXES.filter((index) => index !== camera)
    camera = others[random() < 0.5 ? 0 : 1]
  }
}

/** 画面の次の更新まで譲る。 */
export const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()))

/** シーン内の geometry / material / texture / 骨 / light をまとめて解放する。environment は作った側が解放する。 */
export function disposeSceneResources(scene: Scene): void {
  const resources = new Set<Material | Texture>()
  scene.traverse((object) => {
    if (object instanceof Mesh) {
      object.geometry.dispose()
      if (object instanceof SkinnedMesh) object.skeleton.dispose()
      for (const material of [object.material].flat()) resources.add(material)
    } else if (object instanceof Light) {
      object.dispose()
    }
  })
  for (const resource of [...resources]) {
    for (const value of Object.values(resource)) if (value instanceof Texture) resources.add(value)
  }
  for (const resource of resources) resource.dispose()
}
