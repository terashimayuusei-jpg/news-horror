import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  type ColorRepresentation,
  Float32BufferAttribute,
  InstancedMesh,
  Light,
  Material,
  Mesh,
  MeshStandardNodeMaterial,
  type Object3D,
  PerspectiveCamera,
  Scene,
  SpotLight,
  Texture,
  TubeGeometry,
  Vector3,
} from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CAMERA, QUALITY } from './broadcastConfig.ts'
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
  private readonly materials = new Map<string, MeshStandardNodeMaterial>()

  get(id: SurfaceId): Surface {
    let surface = this.cache.get(id)
    if (!surface) {
      surface = SURFACES[id]()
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

/** 動かない Mesh を material ごとに1つへまとめ、描画回数を減らす。 */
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

/** 影を落とすものが動かない照明は、影を一度だけ描いて使い回す。 */
export function freezeShadows(root: Object3D): void {
  root.traverse((object) => {
    if (object instanceof SpotLight && object.castShadow) {
      object.shadow.autoUpdate = false
      object.shadow.needsUpdate = true
    }
  })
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

/** 断面を進行方向へ直交させて張る。wrinkle は布のしわの深さ（m）。 */
export function loft(rings: readonly Ring[], tile = 0.4, wrinkle = 0, segments = 40): BufferGeometry {
  const steps = (rings.length - 1) * 10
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

/** 中継カメラ。被写体がワイプと帯を避けた左上寄りに来るよう、光軸をずらす。 */
export class FieldCamera {
  readonly camera: PerspectiveCamera
  private readonly fov: number
  private readonly position: Vector3
  private readonly target: Vector3
  private readonly handheld: number

  constructor(fov: number, position: Vec3, target: Vec3, handheld = 1) {
    this.fov = fov
    this.position = new Vector3(...position)
    this.target = new Vector3(...target)
    this.handheld = handheld
    this.camera = new PerspectiveCamera(fov, 16 / 9, 0.1, 900)
    this.camera.setViewOffset(1280, 720, 1280 * (0.5 - 0.33), 720 * (0.5 - 0.37), 1280, 720)
    this.update(0, 0)
  }

  update(time: number, slotSeconds: number): void {
    const { camera, handheld } = this
    const wave = (a: number, b: number, phase: number): number =>
      (Math.sin(time * a + phase) + Math.sin(time * b + phase * 2.3)) / 2
    const p = CAMERA.shakePosition * handheld
    // 低い周波数は呼吸による揺れ、高い周波数は腕の震え
    camera.position.copy(this.position)
    camera.position.x += wave(0.61, 1.13, 1) * p
    camera.position.y += (Math.sin(time * 1.45) * 0.7 + wave(0.9, 2.1, 2) * 0.3) * p
    camera.lookAt(this.target)
    const angle = CAMERA.shakeAngle * handheld
    camera.rotation.x += (wave(1.1, 2.7, 3) + wave(6.3, 9.1, 4) * 0.18) * angle
    camera.rotation.y += (wave(0.8, 2.2, 5) + wave(5.7, 8.3, 6) * 0.18) * angle
    camera.rotation.z += wave(0.7, 1.7, 7) * angle * 0.5
    camera.fov = this.fov * (1 - CAMERA.zoomIn * smooth(0, CAMERA.zoomSeconds, slotSeconds))
    camera.updateProjectionMatrix()
  }
}

/** シーン内の geometry / material / texture / light をまとめて解放する。 */
export function disposeSceneResources(scene: Scene): void {
  const resources = new Set<Material | Texture>()
  scene.traverse((object) => {
    if (object instanceof Mesh) {
      object.geometry.dispose()
      for (const material of [object.material].flat()) resources.add(material)
    } else if (object instanceof Light) {
      object.dispose()
    }
  })
  for (const resource of [...resources]) {
    for (const value of Object.values(resource)) if (value instanceof Texture) resources.add(value)
  }
  if (scene.environment) resources.add(scene.environment)
  for (const resource of resources) resource.dispose()
}
