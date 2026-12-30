import { BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Euler, Float32BufferAttribute, InstancedMesh, Matrix4, MeshBasicNodeMaterial, Quaternion, Vector3 } from 'three/webgpu'
import { markDynamic, smooth, type Vec3 } from '../kit.ts'
import { createRandom } from '../textures.ts'

const FLOCK = {
  birds: 1700,
  /** 羽ばたきの速さ（1秒あたりの回数）と、1羽の大きさ（翼の幅、m） */
  flaps: 2.6,
  span: 0.95,
  tone: 0x14161c,
} as const

/** 群れが飛ぶ所。at は中心、size は顔の高さの半分（m） */
export interface FlockStage {
  at: Vec3
  size: number
}

export interface Flock {
  mesh: InstancedMesh
  /** gather は、群れが顔の形へ集まった度合い（0〜1）。open は口の開き、lean は顔の傾き */
  update(time: number, stage: FlockStage, face: { gather: number; open: number; lean: number }): void
}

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

/** 顔の中で、鳥のいない所か。座標は顔の高さの半分を1とする */
function isHollow(x: number, y: number): boolean {
  const eye = ((Math.abs(x) - 0.29) / 0.19) ** 2 + ((y - 0.17 + Math.abs(x) * 0.2) / 0.165) ** 2 < 1
  const nose = Math.abs(x) < 0.035 + (0.02 - y) * 0.16 && y < 0.0 && y > -0.17 && Math.abs(x) > 0.025
  const mouth = (x / 0.24) ** 2 + ((y + 0.47) / 0.045) ** 2 < 1
  return eye || nose || mouth
}

/** 頬がこけ、顎の細い顔の輪郭 */
const halfWidth = (y: number): number => 0.76 * Math.sqrt(Math.max(1 - y ** 2, 0)) * (y < 0 ? 1 - 0.3 * smooth(0, -0.9, y) : 1)

/** 夕空を渡る鳥の群れ。普段は帯になってうねり、ANM-74 では、口を開ける顔の形に集まる。 */
export function createFlock(): Flock {
  const random = createRandom(74)
  const { birds, flaps } = FLOCK
  const material = new MeshBasicNodeMaterial({ color: new Color(FLOCK.tone), side: DoubleSide })
  const mesh = markDynamic(new InstancedMesh(createBird(), material, birds))
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.castShadow = false
  const members = Array.from({ length: birds }, (_, i) => {
    let [x, y] = [0, 0]
    // 目鼻の縁と輪郭には、多めに集める
    for (let tries = 0; tries < 400; tries++) {
      y = random() * 2 - 1
      const half = halfWidth(y)
      x = (random() * 2 - 1) * half
      if (isHollow(x, y)) continue
      const rim = Math.abs(x) > half * 0.9 || isHollow(x * 1.12, y) || isHollow(x * 0.88, y) || isHollow(x, y - 0.04) || isHollow(x, y + 0.04)
      if (rim || random() < 0.55) break
    }
    return {
      x,
      y,
      // 帯の中の位置。長さ・幅・奥行き
      along: random() * 2 - 1,
      across: (random() + random() + random()) / 1.5 - 1,
      depth: random() * 2 - 1,
      phase: random() * Math.PI * 2,
      rate: 0.85 + random() * 0.35,
      late: (i / birds) * 0.35,
      stray: random() < 0.05 ? 2.6 : 1,
    }
  })
  const [placed, at, turn, angles, scale] = [new Matrix4(), new Vector3(), new Quaternion(), new Euler(), new Vector3()]
  return {
    mesh,
    update(time, { at: [cx, cy, cz], size }, { gather, open, lean }) {
      const [c, s] = [Math.cos(lean), Math.sin(lean)]
      for (const [i, { x, y, along, across, depth, phase, rate, late, stray }] of members.entries()) {
        // 帯は、端から端へゆっくり流れ、太さを変えながらうねる
        const flow = ((along + time * 0.035 + 1) % 2 + 2) % 2 - 1
        const wide = (0.17 + 0.13 * Math.sin(flow * 4.2 + time * 0.31) + 0.05 * Math.sin(flow * 9 - time * 0.5)) * stray
        const bx = flow * 2.5
        const by = 0.34 * Math.sin(flow * 2.4 + time * 0.17) + 0.12 * Math.sin(flow * 6.1 - time * 0.23) + across * wide
        // 口が開くと、下の縁と顎が押し下げられる
        const jaw = open * smooth(-0.44, -0.52, y) * 0.24
        const lip = open * smooth(-0.3, -0.45, y) * smooth(-0.52, -0.46, y) * 0.03
        const [fx, fy] = [x * (1 - jaw * 0.35), y - jaw + lip]
        const near = smooth(late, late + 0.65, gather)
        const wobble = 0.012 + 0.03 * (1 - near)
        const px = bx + (fx * c - fy * s - bx) * near + Math.sin(time * 1.3 * rate + phase) * wobble
        const py = by + (fx * s + fy * c - by) * near + Math.cos(time * 1.1 * rate + phase * 1.7) * wobble
        at.set(cx + px * size, cy + py * size, cz + depth * size * (0.5 - 0.42 * near))
        // 群れの間は飛ぶ向きを、顔になるとこちらを向く
        const heading = 1.15 + 0.25 * Math.sin(phase)
        angles.set(0.12 * Math.sin(phase * 3), heading * (1 - near) + 0.35 * Math.sin(phase * 5) * near, 0.25 * Math.sin(phase * 2 + time * 0.6))
        const beat = Math.sin(time * flaps * rate * Math.PI * 2 + phase)
        scale.set(1, beat * 0.95 + 0.25, 1)
        placed.compose(at, turn.setFromEuler(angles), scale)
        mesh.setMatrixAt(i, placed)
      }
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}
