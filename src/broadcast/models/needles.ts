import { type BufferGeometry, CircleGeometry, Color, CylinderGeometry, InstancedMesh, type Material, Matrix4, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Quaternion, Vector3 } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { color, normalWorld, positionWorld, vec3 } from 'three/tsl'
import type { Vec3 } from '../kit.ts'
import { createRandom } from '../textures.ts'

const UP = new Vector3(0, 1, 0)

/** 縫い針。先が下を向き、原点は先端、長さは 1。頭の側に、糸を通す穴の窪みがある。 */
function createNeedleShape(): BufferGeometry {
  const parts = [
    new CylinderGeometry(1, 0.06, 0.2, 7, 1, true).translate(0, 0.1, 0),
    new CylinderGeometry(0.92, 1, 0.68, 7, 1, true).translate(0, 0.54, 0),
    new CylinderGeometry(0.5, 1.3, 0.12, 7, 1, false).translate(0, 0.94, 0),
  ]
  return mergeGeometries(parts)
}

export interface NeedleField {
  mesh: InstancedMesh
  /** 刺さっている本数の割合（0〜1） */
  setAmount(amount: number): void
}

export interface NeedleSpot {
  /** 先端の位置 */
  at: Vec3
  /** 針の伸びる向き（先端から頭） */
  lean: Vec3
  long: number
}

const [placed, turn, from, along, size] = [new Matrix4(), new Quaternion(), new Vector3(), new Vector3(), new Vector3()]

/** 1本を置く。thick は太さの半径（m） */
export function setNeedle(mesh: InstancedMesh, index: number, { at, lean, long }: NeedleSpot, thick: number): void {
  turn.setFromUnitVectors(UP, along.set(...lean).normalize())
  mesh.setMatrixAt(index, placed.compose(from.set(...at), turn, size.set(thick, long, thick)))
}

export function createNeedleMesh(material: Material, count: number, shape: BufferGeometry = createNeedleShape()): InstancedMesh {
  const mesh = new InstancedMesh(shape, material, count)
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  return mesh
}

/** 中継に映る針の材質。曇り空でも、1本ずつ光って見える。 */
export const createSteel = (): MeshStandardNodeMaterial => new MeshStandardNodeMaterial({ color: 0xc8d0d8, roughness: 0.22, metalness: 0.8, emissive: new Color(0x8a98a8), emissiveIntensity: 0.2 })

/** 地面や傘に刺さった針。spots の先頭から、順に増える。 */
export function createStuckNeedles(material: Material, spots: readonly NeedleSpot[], thick: number): NeedleField {
  const mesh = createNeedleMesh(material, spots.length)
  for (const [i, spot] of spots.entries()) setNeedle(mesh, i, spot, thick)
  return {
    mesh,
    setAmount(amount) {
      mesh.count = Math.max(Math.round(spots.length * amount), 0)
    },
  }
}

export interface FallLook {
  long: number
  /** 太さの半径（m） */
  thick: number
  /** 落ちる速さ（m/秒） */
  speed: number
}

/** 雨の筋か、ANM-88 の針が降り続ける範囲。中心と大きさ（m）で決める。同じ物を上下に2段積み、1段ぶん落ちたら戻して繰り返す。 */
export function createFalling(kind: 'rain' | 'needle', material: Material, count: number, center: Vec3, [w, h, d]: Vec3, { long, thick, speed }: FallLook): { mesh: InstancedMesh; update(seconds: number): void } {
  const random = createRandom(88)
  const streak = new CylinderGeometry(1, 1, 1, 3, 1, true).translate(0, 0.5, 0)
  const mesh = kind === 'rain' ? createNeedleMesh(material, count * 2, streak) : createNeedleMesh(material, count * 2)
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [center[0] + (random() - 0.5) * w, center[1] + (random() - 0.5) * h, center[2] + (random() - 0.5) * d]
    const lean: Vec3 = [0.05 + (random() - 0.5) * 0.04, 1, (random() - 0.5) * 0.04]
    const length = long * (0.8 + random() * 0.4)
    for (const [k, lift] of [0, h].entries()) setNeedle(mesh, i + k * count, { at: [x, y + lift, z], lean, long: length }, thick)
  }
  return {
    mesh,
    update(seconds) {
      mesh.position.y = -((seconds * speed) % h)
    },
  }
}

/** 自室の天井を突き抜けた針の材質。灯は計算せず、TV の光を返す所だけを光らせる。 */
export function createRoomSteel(screenAt: Vec3): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial()
  const toScreen = vec3(...screenAt).sub(positionWorld).normalize()
  // 画面は奥にあるので、手前から見える縁にも回り込ませる
  const lit = normalWorld.dot(toScreen).mul(0.5).add(0.5).pow(1.5)
  material.colorNode = color(0xa4bce4).mul(lit.mul(0.62).add(0.05))
  return material
}

/** 針の根元で砕けた、天井の穴。面は下を向く。 */
export function createPuncture(count: number): InstancedMesh {
  const mesh = new InstancedMesh(new CircleGeometry(1, 7).rotateX(Math.PI / 2), new MeshBasicNodeMaterial({ color: 0x010101, fog: false }), count)
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  return mesh
}
