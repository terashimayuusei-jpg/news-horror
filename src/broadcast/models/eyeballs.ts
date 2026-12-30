import { InstancedMesh, Matrix4, MeshStandardNodeMaterial, Quaternion, SphereGeometry, Vector3 } from 'three/webgpu'
import { atan, color, cos, mix, mx_noise_float, positionGeometry, sin, smoothstep, uniform, vec3 } from 'three/tsl'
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
    const swell = 1 + 0.075 * smooth(0.86, 0.97, z) + 0.34 * smooth(0.965, 1, -z)
    position.setXYZ(i, position.getX(i) * swell, position.getY(i) * swell, z * swell)
  }
  shape.computeVertexNormals()

  const dilation = uniform(0.4)
  const material = new MeshStandardNodeMaterial({ roughness: 0.16 })
  const n = positionGeometry.normalize()
  const away = n.xy.length()
  const front = smoothstep(-0.1, 0.1, n.z)
  // 瞳からの隔たり（正面で0、真横で1、裏側では1を超える）
  const out = mix(away.oneMinus().add(1), away, front)
  const turn = atan(n.y, n.x)
  // 奥から這い上がる血管。瞳の近くでは消える
  const crooked = n.mul(2.6).add(mx_noise_float(n.mul(7)).mul(0.35))
  const vein = smoothstep(0.075, 0.0, mx_noise_float(crooked).abs()).mul(smoothstep(0.42, 1.05, out))
  const fine = smoothstep(0.06, 0, mx_noise_float(n.mul(9).add(4)).abs()).mul(smoothstep(0.55, 1.2, out)).mul(0.55)
  const white = mix(vec3(0.63, 0.6, 0.54), vec3(0.5, 0.3, 0.24), smoothstep(0.5, 1.5, out))
  const flesh = mix(white, color(0x7c1410), vein.max(fine).mul(0.85))
  const nerve = mix(flesh, color(0x4a0a0a), smoothstep(1.72, 1.9, out))
  // 放射状の筋が走る虹彩と、濃い縁
  const streak = mx_noise_float(vec3(cos(turn).mul(7), sin(turn).mul(7), away.mul(5))).mul(0.5).add(0.5)
  const iris = mix(color(0x2c1c10), color(0x8a6238), streak.mul(smoothstep(0.42, 0.2, away)).add(0.12))
  const ringed = mix(iris, color(0x0c0806), smoothstep(0.31, 0.385, away))
  const pupil = dilation.mul(0.15).add(0.11)
  const eye = mix(color(0x010101), ringed, smoothstep(pupil, pupil.add(0.025), away))
  material.colorNode = mix(eye, nerve, smoothstep(0.375, 0.42, out))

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
