import { type BufferGeometry, Color, Group, InstancedMesh, Matrix4, MeshStandardNodeMaterial, SphereGeometry } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createRelief } from '../../scene/shapes.ts'
import { loft, markDynamic, type Ring, smooth } from '../kit.ts'
import { tinted } from './props.ts'

/** 節の長さ（付け根から。m）と太さ */
export const FINGER = { joints: [0.037, 0.025, 0.022], radius: 0.0083 } as const

export interface Fingers {
  object: Group
  /**
   * 1本を置く。at の +Z が付け根から指先、+Y が爪の側、原点は千切れた付け根。
   * curl は、2つの関節の曲がり（ラジアン）。scale が 0 なら見えない
   */
  set(index: number, at: Matrix4, curl: number): void
  /** set した内容を描画に渡す */
  commit(): void
}

/** 節ごとの形。関節の丸みを次の節と重ね、曲げても隙間が開かないようにする。 */
function createPhalanges(): BufferGeometry[] {
  const relief = createRelief(79)
  const { joints: [a, b, c], radius: r } = FINGER
  const ring = (z: number, wide: number, tall = wide, y = 0): Ring => ({ center: [0, y, z], rx: r * wide, rz: r * tall })
  const [skin, blood, char, flesh] = [0xb58263, 0x9c5244, 0x24130c, 0x5c140e].map((tint) => new Color(tint))
  // 爪の側にだけ、関節の細かい皺が寄る。腹と関節は赤みが差し、所々が焼け焦げる
  const roast = (x: number, y: number, z: number, along: number): Color => {
    const bent = Math.max(...[a, a + b].map((joint) => Math.exp(-(((along - joint) / 0.0048) ** 2))))
    const wrinkle = y > 0 ? bent * Math.max(0, Math.sin(along * 3600)) * smooth(0, r * 0.6, y) : 0
    const burn = Math.max(0, relief(x * 95 + along * 40, y * 80 + z * 70) - 0.32) * 1.7
    return skin.clone().multiplyScalar(0.9 + 0.2 * relief(x * 260 + 4, along * 210 + y * 200)).lerp(blood, 0.45 * bent + 0.3 * smooth(0.07, 0.085, along)).lerp(char, Math.min(0.85, burn + wrinkle * 0.6))
  }
  const [base, middle, tip] = [
    loft([ring(0, 0.62), ring(0.0015, 0.96), ring(0.008, 1.06), ring(a * 0.5, 0.95), ring(a - 0.004, 1.06, 1.02), ring(a + 0.003, 0.98, 0.93), ring(a + 0.0075, 0.3)], 0.4, 0, 16),
    loft([ring(-0.0075, 0.3), ring(-0.003, 0.97, 0.92), ring(0.004, 1.02, 0.97), ring(b * 0.5, 0.88), ring(b - 0.003, 0.95, 0.9), ring(b + 0.003, 0.86, 0.8), ring(b + 0.007, 0.28)], 0.4, 0, 16),
    loft([ring(-0.007, 0.28), ring(-0.003, 0.86, 0.8), ring(0.003, 0.89, 0.83), ring(c * 0.45, 0.82, 0.7), ring(c * 0.75, 0.7, 0.54), ring(c - 0.0014, 0.44, 0.32), ring(c + 0.0008, 0.08)], 0.4, 0, 16),
  ]
  // 千切れた付け根の、肉と骨
  const stump = new SphereGeometry(1, 12, 6).scale(r * 0.9, r * 0.9, 0.0022)
  const bone = new SphereGeometry(1, 10, 6).scale(r * 0.38, r * 0.38, 0.004)
  // 指先からはみ出した、平たい爪。縁に汚れが溜まる
  const nail = new SphereGeometry(1, 16, 10).scale(r * 0.66, r * 0.17, 0.0088).rotateX(0.13).translate(0, r * 0.56, c - 0.0072)
  return [
    [tinted(base, (x, y, z) => roast(x, y, z, z)), tinted(stump, (x, y) => flesh.clone().multiplyScalar(0.7 + 0.4 * relief(x * 500, y * 500))), tinted(bone, 0xb9a88c)],
    [tinted(middle, (x, y, z) => roast(x, y, z, a + z))],
    [tinted(tip, (x, y, z) => roast(x, y, z, a + b + z)), tinted(nail, (x, _y, z) => new Color(0xd6bd9c).lerp(char, 0.75 * smooth(c - 0.0005, c + 0.0012, z) + 0.6 * smooth(r * 0.5, r * 0.66, Math.abs(x)) + 0.12 * relief(x * 700, z * 300)))],
  ].map((parts) => mergeGeometries(parts.map((part) => {
    part.deleteAttribute('uv')
    return part
  })))
}

/** ANM-79: 焼けた指。焼き鳥の串と、放置した後の弁当の中で同じ物を使う。 */
export function createFingers(count: number): Fingers {
  const object = markDynamic(new Group())
  const material = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.36 })
  const meshes = createPhalanges().map((shape) => {
    const mesh = new InstancedMesh(shape, material, count)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.raycast = () => {}
    for (let i = 0; i < count; i++) mesh.setMatrixAt(i, new Matrix4().makeScale(0, 0, 0))
    object.add(mesh)
    return mesh
  })
  const { joints: [a, b] } = FINGER
  const [placed, bend] = [new Matrix4(), new Matrix4()]
  return {
    object,
    set(index, at, curl) {
      placed.copy(at)
      meshes[0].setMatrixAt(index, placed)
      for (const [i, length] of [a, b].entries()) {
        placed.multiply(bend.makeRotationX(curl * (i === 0 ? 1 : 0.72)).setPosition(0, 0, length))
        meshes[i + 1].setMatrixAt(index, placed)
      }
    },
    commit() {
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true
    },
  }
}
