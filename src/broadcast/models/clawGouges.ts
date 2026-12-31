import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshLambertNodeMaterial } from 'three/webgpu'
import { attribute, step, uniform } from 'three/tsl'
import type { Vec3 } from '../kit.ts'
import { createRandom } from '../textures.ts'

/** 1度の引っかきで付く、4本の溝。at は上の端の中央、lean は横への流れ、long は長さ（m） */
export interface Swipe {
  at: readonly [number, number]
  lean: number
  long: number
}

export interface ClawGouges {
  mesh: Mesh
  /** これまでに引っかいた回数。端数は、いま引いている途中 */
  setDrawn(count: number): void
}

const [CORE, TORN, PAPER]: readonly Vec3[] = [[0.012, 0.01, 0.009], [0.5, 0.46, 0.4], [0.62, 0.58, 0.52]]

/**
 * ANM-91: 壁紙を裂いた爪の跡。壁の面（XY、+Z が表）に描き、裂けた縁の紙と、捲れて垂れた切れ端が付く。
 * swipes の先頭から順に、上から下へ引かれていく。
 */
export function createClawGouges(swipes: readonly Swipe[], seed: number): ClawGouges {
  const random = createRandom(seed)
  const [position, normal, tone, order]: [number[], number[], number[], number[]] = [[], [], [], []]
  const triangle = (corners: readonly Vec3[], shade: Vec3, born: readonly number[], facing: Vec3 = [0, 0, 1]): void => {
    corners.forEach((corner, i) => {
      position.push(...corner)
      normal.push(...facing)
      tone.push(...shade)
      order.push(born[i])
    })
  }
  for (const [index, { at, lean, long }] of swipes.entries()) {
    for (let claw = 0; claw < 4; claw++) {
      const [middle, edge] = [claw === 1 || claw === 2, claw - 1.5]
      const reach = long * (middle ? 1 : 0.8) * (0.92 + random() * 0.16)
      const top = at[1] - (middle ? 0 : 0.035) - random() * 0.02
      const wide = (middle ? 0.0095 : 0.007) * (0.85 + random() * 0.4)
      const [wave, bend] = [random() * 6, (random() - 0.5) * 0.02]
      const steps = 34
      const row = Array.from({ length: steps + 1 }, (_, i) => {
        const v = i / steps
        // 食い込んだ所が太く、抜けるほど細い
        const body = Math.sin(Math.PI * Math.min(v * 3.2, 0.5)) * (1 - v) ** 0.55
        const x = at[0] + edge * 0.052 * (1 - 0.14 * v) + lean * v * reach + bend * Math.sin(v * 3 + wave)
        return { v, x, y: top - v * reach, half: wide * body, ragged: 0.0028 + random() * 0.006 }
      })
      for (let i = 0; i < steps; i++) {
        const [a, b] = [row[i], row[i + 1]]
        const born = [index + a.v, index + b.v]
        const strip = (half: (point: typeof a) => number, z: number, shade: Vec3): void => {
          const [la, ra, lb, rb]: Vec3[] = [[a.x - half(a), a.y, z], [a.x + half(a), a.y, z], [b.x - half(b), b.y, z], [b.x + half(b), b.y, z]]
          triangle([la, lb, ra], shade, [born[0], born[1], born[0]])
          triangle([ra, lb, rb], shade, [born[0], born[1], born[1]])
        }
        const grain = 0.8 + random() * 0.35
        strip(({ half, ragged }) => (half === 0 ? 0 : half + ragged), 0, [TORN[0] * grain, TORN[1] * grain, TORN[2] * grain])
        strip(({ half }) => half, 0.0008, CORE)
        // 縁から捲れて垂れた紙
        if (a.half > 0.003 && random() < 0.15) {
          const s = random() < 0.5 ? -1 : 1
          const x = a.x + s * a.half
          const [out, down] = [0.004 + random() * 0.009, 0.03 + random() * 0.05]
          const late = born[0] + 0.02
          triangle([[x, a.y, 0.001], [x + s * 0.003, a.y - down * 0.5, 0.001], [x + s * out, a.y - down, 0.012 + random() * 0.02]], PAPER, [late, late, late], [s * 0.5, -0.3, 0.8])
        }
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(tone, 3))
  geometry.setAttribute('born', new Float32BufferAttribute(order, 1))
  const drawn = uniform(0)
  const material = new MeshLambertNodeMaterial({ vertexColors: true, side: DoubleSide })
  material.maskNode = step(attribute<'float'>('born', 'float'), drawn).greaterThan(0.5)
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  mesh.castShadow = false
  return {
    mesh,
    setDrawn(count) {
      drawn.value = count
    },
  }
}
