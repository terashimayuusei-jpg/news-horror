import { BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Euler, Float32BufferAttribute, InstancedMesh, Matrix4, MeshBasicNodeMaterial, Quaternion, Vector3 } from 'three/webgpu'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import { markDynamic, smooth, type Vec3 } from '../kit.ts'
import { createRandom } from '../textures.ts'

const FLOCK = {
  birds: 1700,
  /** 羽ばたきの速さ（1秒あたりの回数）と、1羽の大きさ（翼の幅、m） */
  flaps: 2.6,
  span: 0.95,
  tone: 0x14161c,
} as const

/** 群れが飛ぶ所。at は中心、size は帯の長さの約4割（m） */
export interface FlockStage {
  at: Vec3
  size: number
}

export interface Flock {
  mesh: InstancedMesh
  /** gathering は、一点へ集まり始めてからの秒数。null なら、いつもの帯 */
  update(time: number, stage: FlockStage, gathering: number | null): void
}

/** ANM-74: 鳥の集まる一点と、その塊の半径。長さは FlockStage の size を1とする */
export const FLOCK_BALL = { at: [1.0, 0.04], radius: 0.36 } as const

/** 翼を上げた1羽。高さを縮めたり裏返したりすると、羽ばたいて見える。頭は +Z */
function createBird(): BufferGeometry {
  const s = FLOCK.span / 2
  const [nose, tail] = [[0, 0, 0.62 * s], [0, 0, -0.62 * s]] as const
  const triangles: (readonly [number, number, number])[] = []
  for (const side of [-1, 1]) {
    const [root, back, bend, bendBack, tip] = [[0, 0, 0.24 * s], [0, 0, -0.2 * s], [side * 0.5 * s, 0.3 * s, 0.2 * s], [side * 0.46 * s, 0.26 * s, -0.12 * s], [side * s, 0.42 * s, -0.12 * s]] as const
    triangles.push(root, bend, back, back, bend, bendBack, bend, tip, bendBack)
    // 首から尾までの胴
    triangles.push(nose, [side * 0.09 * s, 0, 0.05 * s], tail, nose, [side * 0.05 * s, 0.07 * s, 0], tail)
  }
  const bird = new BufferGeometry()
  bird.setAttribute('position', new Float32BufferAttribute(triangles.flat(), 3))
  bird.computeVertexNormals()
  return bird
}

/** 夕空を渡る鳥の群れ。普段は帯になってうねり、ANM-74 では、空の一点へ集まって、黒い塊になっていく。 */
export function createFlock(): Flock {
  const random = createRandom(74)
  const { birds, flaps } = FLOCK
  const material = new MeshBasicNodeMaterial({ color: new Color(FLOCK.tone), side: DoubleSide })
  const mesh = markDynamic(new InstancedMesh(createBird(), material, birds))
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.castShadow = false
  const members = Array.from({ length: birds }, (_, i) => {
    // 塊の中の位置。真ん中ほど詰まり、縁からは数羽がはみ出す
    const [rise, angle, far] = [random() * 2 - 1, random() * Math.PI * 2, random() ** 0.62 * (random() < 0.06 ? 1.3 : 1)]
    return {
      rise: rise * far,
      angle,
      out: Math.sqrt(1 - rise * rise) * far,
      // 帯の中の位置。長さ・幅・奥行き
      along: random() * 2 - 1,
      across: (random() + random() + random()) / 1.5 - 1,
      depth: random() * 2 - 1,
      phase: random() * Math.PI * 2,
      rate: 0.85 + random() * 0.35,
      // 半分は初めから集まっていて、残りが少しずつ吸い寄せられる
      joins: i < birds * 0.5 ? -9 : (i / birds - 0.5) * 2 * ANOMALY_TIMING.flockSeconds,
      stray: random() < 0.05 ? 2.6 : 1,
    }
  })
  const [placed, at, turn, angles, scale] = [new Matrix4(), new Vector3(), new Quaternion(), new Euler(), new Vector3()]
  return {
    mesh,
    update(time, { at: [cx, cy, cz], size }, gathering) {
      const { at: [ballX, ballY], radius } = FLOCK_BALL
      for (const [i, { rise, angle, out, along, across, depth, phase, rate, joins, stray }] of members.entries()) {
        // 帯は、端から端へゆっくり流れ、太さを変えながらうねる
        const flow = ((along + time * 0.035 + 1) % 2 + 2) % 2 - 1
        const wide = (0.17 + 0.13 * Math.sin(flow * 4.2 + time * 0.31) + 0.05 * Math.sin(flow * 9 - time * 0.5)) * stray
        const bx = flow * 2.5
        const by = 0.34 * Math.sin(flow * 2.4 + time * 0.17) + 0.12 * Math.sin(flow * 6.1 - time * 0.23) + across * wide
        const near = gathering === null ? 0 : smooth(joins, joins + 7, gathering)
        // 塊の中では、ひとつの点のまわりを、ゆっくり回り続ける
        const spin = angle + time * (0.5 + 0.35 * (1 - out)) * rate
        const wobble = 0.042 - 0.03 * near
        const px = bx + (ballX + Math.cos(spin) * out * radius - bx) * near + Math.sin(time * 1.3 * rate + phase) * wobble
        const py = by + (ballY + rise * radius * 0.92 - by) * near + Math.cos(time * 1.1 * rate + phase * 1.7) * wobble
        const pz = depth * 0.5 * (1 - near) + Math.sin(spin) * out * radius * near
        at.set(cx + px * size, cy + py * size, cz + pz * size)
        angles.set(0.12 * Math.sin(phase * 3), 1.15 + 0.25 * Math.sin(phase), 0.25 * Math.sin(phase * 2 + time * 0.6))
        const beat = Math.sin(time * flaps * rate * Math.PI * 2 + phase)
        scale.set(1, beat * 0.95 + 0.25, 1)
        placed.compose(at, turn.setFromEuler(angles), scale)
        mesh.setMatrixAt(i, placed)
      }
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}
