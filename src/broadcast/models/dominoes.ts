import { BoxGeometry, CatmullRomCurve3, Color, CylinderGeometry, Group, InstancedMesh, Matrix4, MeshStandardNodeMaterial, Vector3 } from 'three/webgpu'
import { pipe, roundedBox, turned } from '../../scene/shapes.ts'
import { addMesh, clamp01, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3 } from '../kit.ts'
import { createRandom } from '../textures.ts'
import { brush } from './props.ts'

/** ドミノ1個の大きさ（m）と、倒れるのにかかる長さ（秒） */
export const DOMINO = { width: 0.04, height: 0.076, depth: 0.012, seconds: 0.17 } as const

export interface DominoSpot {
  at: Vec3
  /** 倒れていく向き（ラジアン。0 で +Z） */
  turn: number
  color: Color
  /** 倒れ始める時刻（秒） */
  fall: number
  /** 倒れきる角度。次の1個に寄りかかるものは、寝きらない */
  rest?: number
}

export interface Dominoes {
  object: InstancedMesh
  /** t は、最初の1個を倒してからの秒数。gap を渡すと、その番号の先が抜けていて、倒れずに止まる */
  update(t: number, gap?: number): void
}

/** 並んだドミノ。倒れている途中の物だけ、向きを書き換える。fine は、間近に映す物だけ。 */
export function createDominoes(spots: readonly DominoSpot[], fine = true): Dominoes {
  const { width, height, depth, seconds } = DOMINO
  const mesh = markDynamic(new InstancedMesh((fine ? roundedBox([width, height, depth], 0.0012) : new BoxGeometry(width, height, depth)).translate(0, height / 2, -depth / 2), new MeshStandardNodeMaterial({ roughness: 0.38 }), spots.length))
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  spots.forEach(({ color }, i) => mesh.setColorAt(i, color))
  const [matrix, tip, push] = [new Matrix4(), new Matrix4(), new Matrix4().makeTranslation(0, 0, depth / 2)]
  const angles = spots.map(() => -1)
  return {
    object: mesh,
    update(t, gap = Infinity) {
      let changed = false
      for (const [i, { at, turn, fall, rest = 1.17 }] of spots.entries()) {
        const missing = i >= gap && i < gap + 5
        const angle = missing ? -2 : i > gap ? 0 : (i === gap - 1 ? 1.54 : rest) * clamp01((t - fall) / seconds) ** 1.7
        if (angle === angles[i]) continue
        angles[i] = angle
        changed = true
        if (missing) {
          mesh.setMatrixAt(i, matrix.makeScale(0, 0, 0))
          continue
        }
        mesh.setMatrixAt(i, matrix.makeRotationY(turn).setPosition(...at).multiply(push).multiply(tip.makeRotationX(angle)))
      }
      if (changed) mesh.instanceMatrix.needsUpdate = true
    },
  }
}

/** 線に沿って、等間隔に並べる。pace は1個ごとの間（秒）。 */
export function lineDominoes(points: readonly Vec3[], tones: readonly number[], start: number, pace: number, step = 0.04): DominoSpot[] {
  const curve = new CatmullRomCurve3(points.map((at) => new Vector3(...at)), false, 'centripetal')
  const count = Math.floor(curve.getLength() / step)
  const [at, along] = [new Vector3(), new Vector3()]
  return Array.from({ length: count }, (_, i) => {
    curve.getPointAt(i / count, at)
    curve.getTangentAt(i / count, along)
    return { at: [at.x, at.y, at.z], turn: Math.atan2(along.x, along.z), color: new Color(tones[Math.floor(i / 14) % tones.length]), fall: start + i * pace, rest: i === count - 1 ? 1.54 : 1.17 }
  })
}

/** 床いっぱいの、初日の出と富士山の絵。左から右へ倒れると、寝た面の色で、絵がはっきり浮かぶ。原点は絵の中央。 */
export function pictureDominoes([wide, deep]: readonly [number, number], [columns, rows]: readonly [number, number], start: number, pace: number): DominoSpot[] {
  const random = createRandom(1101)
  const tone = (x: number, y: number): number => {
    // x は中央から、y は手前の端から（どちらも、絵の高さを1とする）
    const slope = 0.86 - Math.abs(x + 0.12) * 0.92 - 0.1 * Math.min(Math.abs(x + 0.12) * 3, 1)
    const snow = 0.62 + 0.045 * Math.sin(x * 38) + 0.03 * Math.sin(x * 71)
    if (y < 0.15 + 0.03 * Math.sin(x * 9)) return 0x1d5a3c
    if (y < slope) return y > snow ? 0xb4b6b2 : 0x23508c
    if (Math.hypot(x - 0.52, y - 0.72) < 0.19) return 0xb02018
    return y > 0.78 ? 0xb0741c : y > 0.5 ? 0xb8541c : 0xb89030
  }
  return Array.from({ length: columns * rows }, (_, i) => {
    const [column, row] = [i % columns, Math.floor(i / columns)]
    const [u, v] = [column / (columns - 1) - 0.5, row / (rows - 1)]
    return {
      at: [u * wide, 0, (0.5 - v) * deep],
      turn: Math.PI / 2,
      color: new Color(tone((u * wide) / deep, v)).multiplyScalar(0.94 + random() * 0.1),
      fall: start + column * pace + (0.5 - Math.abs(v - 0.5)) * 0.34 + random() * 0.02,
    }
  })
}

/** 最後の1個が鳴らす鐘。原点は台の底の中央で、鐘は +X の側から打たれる。 */
export function createGoalBell(library: SurfaceLibrary): { object: Group; update(sinceHit: number): void } {
  const object = new Group()
  const wood = library.material('wood', 0x9a6c40)
  addMesh(object, roundedBox([0.46, 0.05, 0.3], 0.008, 0.5), wood, [0, 0.025, 0])
  for (const s of [-1, 1]) addMesh(object, roundedBox([0.04, 0.56, 0.05], 0.006, 0.5, true), wood, [0, 0.32, s * 0.17])
  for (const s of [-1, 1]) addMesh(object, roundedBox([0.24, 0.035, 0.04], 0.006, 0.5), wood, [0, 0.06, s * 0.17])
  addMesh(object, roundedBox([0.05, 0.045, 0.44], 0.006, 0.5), wood, [0, 0.61, 0])
  const swing = markDynamic(new Group())
  swing.position.set(0, 0.58, 0)
  const [brass, dark] = [brush(0.42, 0.7), brush(0.4, 0.5)]
  brass(swing, turned([[0, -0.07], [0.03, -0.072], [0.058, -0.095], [0.068, -0.15], [0.076, -0.22], [0.105, -0.285], [0.118, -0.3], [0.11, -0.3], [0.07, -0.22], [0.06, -0.15], [0, -0.1]], 48), 0xb88a34)
  brass(swing, pipe([[0, -0.07, -0.016], [0, -0.02, -0.02], [0, 0, 0], [0, -0.02, 0.02], [0, -0.07, 0.016]], 0.006, 20, 8), 0xa87c2c)
  dark(swing, new CylinderGeometry(0.006, 0.006, 0.17, 10), 0x3a3630, [0, -0.2, 0])
  dark(swing, turned([[0, -0.03], [0.022, -0.018], [0.024, 0.004], [0, 0.024]], 20), 0x3a3630, [0, -0.3, 0])
  object.add(swing)
  mergeStatic(swing)
  return {
    object,
    update(since) {
      swing.rotation.z = since < 0 ? 0 : -0.42 * Math.sin(since * 6.4) * Math.exp(-since * 0.42) * smooth(0, 0.05, since)
    },
  }
}
