import { InstancedMesh, Matrix4, MeshStandardNodeMaterial, type Node, Quaternion, SphereGeometry, Vector3 } from 'three/webgpu'
import { atan, color, cos, float, mix, mx_noise_float, positionGeometry, sin, smoothstep, uniform, vec3 } from 'three/tsl'
import { smooth, type Vec3 } from '../kit.ts'

export interface Eyeballs {
  mesh: InstancedMesh
  /**
   * 1つを置く。size は半径（m）で、0 なら見えない。roll は転がった向き。
   * gaze は、瞳を target へ向けた割合（0〜1）
   */
  set(index: number, at: Vec3, size: number, roll: Quaternion, target: Vector3, gaze: number): void
  /** set した内容を描画に渡す。pupil は瞳孔の開き（0〜1） */
  commit(pupil: number): void
}

const FORWARD = new Vector3(0, 0, 1)

/** ANM-75: 濡れた目玉の群れ。瞳は +Z。福引きの会場と、放置した後の自室で同じ物を使う。 */
export function createEyeballs(count: number): Eyeballs {
  const shape = new SphereGeometry(1, 28, 20)
  const position = shape.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    // 瞳の上で膨らむ角膜と、奥で千切れた視神経
    const z = position.getZ(i)
    const swell = 1 + 0.07 * smooth(0.87, 0.985, z) + 0.34 * smooth(0.965, 1, -z)
    position.setXYZ(i, position.getX(i) * swell, position.getY(i) * swell, z * swell)
  }
  shape.computeVertexNormals()

  const dilation = uniform(0.4)
  const material = new MeshStandardNodeMaterial()
  const n = positionGeometry.normalize()
  const away = n.xy.length()
  const front = smoothstep(-0.1, 0.1, n.z)
  // 瞳からの隔たり（正面で0、真横で1、裏側では1を超える）
  const out = mix(away.oneMinus().add(1), away, front)
  const turn = atan(n.y, n.x)
  // 奥から這い上がり、枝分かれする細い血管。瞳の近くでは消える
  const crooked = n.mul(vec3(3.1, 3.1, 1.3)).add(mx_noise_float(n.mul(8)).mul(0.3))
  const thread = (at: Node<'vec3'>, width: number): Node<'float'> => smoothstep(width, 0, mx_noise_float(at).abs())
  const vein = thread(crooked, 0.03).mul(smoothstep(0.72, 1.25, out)).mul(0.6)
  const fine = thread(crooked.mul(2.3).add(5), 0.045).mul(smoothstep(0.62, 1.1, out)).mul(0.3)
  // 白目は、玉の白とほとんど変わらない。奥へ向かって、黄ばんでから赤みが差す
  const cloudy = mx_noise_float(n.mul(3.4)).mul(0.05)
  const white = mix(vec3(0.57, 0.55, 0.49), vec3(0.5, 0.42, 0.33), smoothstep(0.55, 1.05, out).mul(0.7)).mul(cloudy.add(1))
  const sclera = mix(mix(white, color(0x7d3a30), smoothstep(1.1, 1.75, out).mul(0.75)), color(0x7a1a14), vein.add(fine))
  const nerve = mix(sclera, color(0x4a0a0a), smoothstep(1.72, 1.9, out))
  // 虹彩。瞳孔の周りの明るい輪と、外へ走る筋と、所々の落ち窪み
  const across = (rate: number): Node<'float'> => mx_noise_float(vec3(cos(turn).mul(rate), sin(turn).mul(rate), away.mul(2.5)))
  const fibre = across(13).mul(0.6).add(across(27).mul(0.4)).mul(0.5).add(0.5)
  const inner = smoothstep(0.34, 0.2, away)
  const tissue = mix(color(0x2a1a0f), color(0x6e4c2a), fibre.mul(0.85).add(inner.mul(0.35))).mul(smoothstep(0.28, 0.5, across(5).add(0.5)).mul(0.4).add(0.6))
  // 角膜の縁は、線ではなく、煙るように白目へ溶ける
  const limbus = mix(tissue, color(0x15100d), smoothstep(0.34, 0.45, away))
  const pupil = dilation.mul(0.11).add(0.1)
  const eye = mix(color(0x010101), limbus, smoothstep(pupil, pupil.add(0.03), away))
  const cornea = smoothstep(0.5, 0.42, out)
  material.colorNode = mix(nerve, eye, cornea)
  material.roughnessNode = mix(float(0.24), float(0.05), cornea)

  const mesh = new InstancedMesh(shape, material, count)
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  const [placed, point, scale, sight, facing] = [new Matrix4(), new Vector3(), new Vector3(), new Vector3(), new Quaternion()]
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, placed.makeScale(0, 0, 0))
  return {
    mesh,
    set(index, at, size, roll, target, gaze) {
      point.set(...at)
      sight.copy(target).sub(point).normalize()
      facing.setFromUnitVectors(FORWARD, sight)
      mesh.setMatrixAt(index, placed.compose(point, roll.clone().slerp(facing, gaze), scale.setScalar(size)))
    },
    commit(pupil) {
      dilation.value = pupil
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}
