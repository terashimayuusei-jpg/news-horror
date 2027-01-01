import { Group, type Light, Mesh, MeshBasicNodeMaterial, type PerspectiveCamera, PlaneGeometry, Vector3 } from 'three/webgpu'
import { mx_noise_float, screenUV, smoothstep, uniform, vec2, vec3 } from 'three/tsl'
import { createSeatedSelf } from '../broadcast/models/characters.ts'

/** 見下ろしたときに映る自分の体の、置き方（m） */
const BODY = {
  /** 立った姿から、座った高さまで下げる長さ */
  sunk: 0.48,
} as const

export interface OwnBody {
  object: Group
  /** 首の付け根（部屋の座標） */
  collar: Vector3
  setStain(level: number): void
}

/** 椅子に座った自分の、首から下。ANM-09 と ANM-81 の結末で、見下ろしたときに映る。z は、胴を置く奥行き（m） */
export function createOwnBody(lights: readonly Light[], z: number): OwnBody {
  const object = new Group()
  object.position.set(0, -BODY.sunk, z)
  object.rotation.y = Math.PI
  const self = createSeatedSelf(lights)
  if (self) object.add(self.object)
  object.updateMatrixWorld(true)
  return {
    object,
    collar: object.localToWorld(self?.collar.clone() ?? new Vector3(0, 1.47, 0)),
    setStain: (level) => self?.setStain(level),
  }
}

export interface FadingSight {
  mesh: Mesh
  /** level は、縁から暗くなって、見える所が狭まっていく度合い（0〜1。1 で何も見えない） */
  update(level: number, camera: PerspectiveCamera): void
}

/** 血の巡らなくなった目。視界が、縁から暗く狭まる。 */
export function createFadingSight(): FadingSight {
  const closed = uniform(0)
  const material = new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false })
  const from = screenUV.sub(0.5).mul(vec2(2, 1.7))
  const edge = from.length().add(mx_noise_float(from.mul(2.3)).mul(0.11))
  const open = closed.oneMinus().mul(1.75).sub(0.35)
  material.colorNode = vec3(0.0015, 0.001, 0.0015)
  material.opacityNode = smoothstep(open, open.add(0.62), edge).mul(smoothstep(0, 0.06, closed))
  const mesh = new Mesh(new PlaneGeometry(0.9, 0.5), material)
  mesh.renderOrder = 1000
  mesh.frustumCulled = false
  return {
    mesh,
    update(level, camera) {
      closed.value = level
      mesh.position.set(0, 0, -0.11).applyQuaternion(camera.quaternion).add(camera.position)
      mesh.quaternion.copy(camera.quaternion)
    },
  }
}
