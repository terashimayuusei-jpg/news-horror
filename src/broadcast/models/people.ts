import {
  BufferGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  type Material,
  MeshStandardNodeMaterial,
  SphereGeometry,
} from 'three/webgpu'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import { addMesh, loft, type Ring, sampleRings, type SurfaceLibrary, type Vec3 } from '../kit.ts'
import { createHead, type Head } from './head.ts'

const ring = (x: number, y: number, z: number, rx: number, rz = rx): Ring => ({ center: [x, y, z], rx, rz })

export interface AnchorPose {
  breath: number
  blink: number
  mouth: number
  /** 首の伸びと顔の裂け（0〜1） */
  warp: number
  gaze: number
  /** うなずき・首の傾き（ラジアン） */
  nod: number
  turn: number
}

/**
 * 差し替え用の共通の形。.glb を使う場合は、読み込んだモデルを object に入れ、
 * setPose でボーンやモーフを動かせば、スタジオ側の変更は要らない。
 */
export interface AnchorModel {
  object: Group
  setPose(pose: AnchorPose): void
}

const TORSO: readonly Ring[] = [
  // 襟やネクタイを正確に沿わせるため、断面が傾かないよう中心の Z を揃える
  ring(0, 0.62, -0.01, 0.165, 0.115),
  ring(0, 0.82, -0.01, 0.17, 0.12),
  ring(0, 1.0, -0.01, 0.186, 0.13),
  ring(0, 1.13, -0.01, 0.203, 0.126),
  ring(0, 1.215, -0.01, 0.194, 0.1),
  ring(0, 1.258, -0.01, 0.122, 0.056),
  ring(0, 1.272, -0.01, 0.05, 0.036),
]

/** 胴体の正面の表面の Z。襟やネクタイを沿わせるために使う。 */
function chestZ(x: number, y: number): number {
  let low = 0
  let high = 1
  for (let i = 0; i < 18; i++) {
    const mid = (low + high) / 2
    if (sampleRings(TORSO, mid).center[1] < y) low = mid
    else high = mid
  }
  const { center, rx, rz } = sampleRings(TORSO, low)
  return center[2] + rz * Math.sqrt(Math.max(1 - (x / rx) ** 2, 0.05))
}

type Edge = (t: number) => readonly [number, number]

/** 左右の縁を結ぶ布を胸に沿わせる。lift は体表からの浮き（m）。 */
function drape(left: Edge, right: Edge, lift: number, tile = 0.12): BufferGeometry {
  const rows = 30
  const columns = 10
  const position: number[] = []
  const uv: number[] = []
  const index: number[] = []
  for (let r = 0; r <= rows; r++) {
    const [x0, y0] = left(r / rows)
    const [x1, y1] = right(r / rows)
    for (let c = 0; c <= columns; c++) {
      const f = c / columns
      const x = x0 + (x1 - x0) * f
      const y = y0 + (y1 - y0) * f
      // 縁を体側へ丸め込み、厚みのある布に見せる
      const round = Math.sin(f * Math.PI) ** 0.35
      position.push(x, y, chestZ(x, y) + lift * round)
      uv.push(x / tile, y / tile)
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const a = r * (columns + 1) + c
      const b = a + columns + 1
      index.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

const mixEdge = (points: readonly (readonly [number, number])[]): Edge => (t) => {
  const x = t * (points.length - 1)
  const i = Math.min(Math.floor(x), points.length - 2)
  const f = x - i
  return [
    points[i][0] + (points[i + 1][0] - points[i][0]) * f,
    points[i][1] + (points[i + 1][1] - points[i][1]) * f,
  ]
}

function addHand(parent: Group, side: number, skin: Material, sleeve: Material): void {
  const hand = new Group()
  hand.position.set(side * 0.085, 0.797, 0.315)
  hand.rotation.set(0.1, side * -0.75, side * 0.12)
  const palm = addMesh(hand, new SphereGeometry(1, 24, 18), skin)
  palm.scale.set(0.038, 0.016, 0.046)
  for (let i = 0; i < 4; i++) {
    const x = -0.026 + i * 0.0172
    addMesh(hand, new CapsuleGeometry(0.0078, 0.034, 6, 12), skin, [x, 0.002, 0.058 - Math.abs(i - 1.4) * 0.004], [1.45, 0, 0])
    addMesh(hand, new CapsuleGeometry(0.0068, 0.022, 6, 12), skin, [x, -0.006, 0.09 - Math.abs(i - 1.4) * 0.006], [1.9, 0, 0])
  }
  addMesh(hand, new CapsuleGeometry(0.0088, 0.036, 6, 12), skin, [side * -0.036, 0.003, 0.02], [1.3, 0, side * 0.6])
  addMesh(hand, new CylinderGeometry(0.03, 0.031, 0.02, 28), sleeve, [0, 0.004, -0.046], [Math.PI / 2, 0, 0])
  parent.add(hand)
}

/** スタジオのキャスター。原点は床、机に着席した高さ。 */
export function createAnchorModel(library: SurfaceLibrary): AnchorModel {
  const object = new Group()
  const upper = new Group()
  object.add(upper)

  const suit = library.material('suit', 0x20263a).clone()
  suit.side = DoubleSide
  const shirt = new MeshStandardNodeMaterial({ color: 0xb9bec8, roughness: 0.85, side: DoubleSide })
  const tie = library.material('suit', 0x7c1424).clone()
  tie.side = DoubleSide
  tie.roughness = 0.55
  const skin = new MeshStandardNodeMaterial({ color: 0xb87e62, roughness: 0.5 })

  addMesh(upper, loft(TORSO, 0.12, 0.0016, 72), suit)

  // ワイシャツの V ゾーン、ネクタイ、襟、ラペル
  addMesh(upper, drape(mixEdge([[-0.052, 1.285], [-0.047, 1.2], [-0.002, 0.93]]), mixEdge([[0.052, 1.285], [0.047, 1.2], [0.002, 0.93]]), 0.014), shirt)
  // 首を巻く襟の台
  addMesh(upper, loft([ring(0, 1.228, -0.018, 0.1, 0.074), ring(0, 1.268, -0.024, 0.071, 0.062), ring(0, 1.298, -0.024, 0.06, 0.06)], 0.2, 0, 48), shirt)
  addMesh(upper, drape(mixEdge([[-0.017, 1.268], [-0.012, 1.236], [-0.02, 1.08], [-0.014, 0.925]]), mixEdge([[0.017, 1.268], [0.012, 1.236], [0.02, 1.08], [0.014, 0.925]]), 0.023, 0.06), tie)
  for (const s of [-1, 1]) {
    addMesh(upper, drape(mixEdge([[s * 0.006, 1.272], [s * 0.026, 1.232]]), mixEdge([[s * 0.056, 1.302], [s * 0.068, 1.236]]), 0.024), shirt)
    addMesh(upper, drape(mixEdge([[s * 0.056, 1.288], [s * 0.05, 1.2], [s * 0.028, 1.05], [s * -0.004, 0.925]]), mixEdge([[s * 0.086, 1.276], [s * 0.106, 1.185], [s * 0.076, 1.06], [s * 0.004, 0.925]]), 0.02), suit)
    addMesh(upper, drape(mixEdge([[s * 0.05, 1.292], [s * 0.066, 1.212]]), mixEdge([[s * 0.082, 1.284], [s * 0.118, 1.214]]), 0.026), suit)
    addMesh(
      upper,
      loft(
        [
          ring(s * 0.14, 1.226, -0.014, 0.042, 0.05),
          ring(s * 0.187, 1.19, -0.012, 0.052, 0.06),
          ring(s * 0.214, 1.09, -0.006, 0.047, 0.055),
          ring(s * 0.236, 0.95, 0.035, 0.045, 0.05),
          ring(s * 0.224, 0.855, 0.13, 0.043, 0.043),
          ring(s * 0.158, 0.812, 0.235, 0.036, 0.036),
          ring(s * 0.112, 0.8, 0.285, 0.033, 0.032),
        ],
        0.12,
        0.0035,
      ),
      suit,
    )
    addHand(upper, s, skin, shirt)
  }

  // 首は一本の筒を縦に伸ばし、頭を押し上げる
  const neckBase = 1.25
  const neckLength = 0.14
  const neckGeometry = loft(
    [
      ring(0, 0, -0.024, 0.064, 0.06),
      ring(0, 0.045, -0.02, 0.05, 0.052),
      ring(0, 0.09, -0.014, 0.049, 0.052),
      ring(0, neckLength, -0.01, 0.052, 0.054),
    ],
    0.2,
    0,
    48,
  )
  const neck = addMesh(upper, neckGeometry, skin, [0, neckBase, 0])
  const head: Head = createHead(library, false, 256)
  head.group.scale.setScalar(1.12)
  upper.add(head.group)

  return {
    object,
    setPose({ breath, blink, mouth, warp, gaze, nod, turn }) {
      const stretch = warp * ANOMALY_TIMING.anchorNeckStretch
      upper.position.y = breath * 0.0022
      upper.scale.z = 1 + breath * 0.006
      neck.scale.set(1 - warp * 0.24, 1 + stretch / neckLength, 1 - warp * 0.24)
      head.group.position.set(warp * 0.012, 1.45 + stretch, 0.012)
      head.group.rotation.set(nod, turn, warp * -0.16 + turn * 0.2)
      head.setExpression({ blink, mouth, warp, gaze })
    },
  }
}

export interface FigureModel {
  object: Group
  /** 襲来の演出で、顔の向きと表情を直接動かすために使う */
  head: Head
  /** walk は歩行の位相（ラジアン） */
  setWalk(walk: number): void
}

interface Limb {
  root: Group
  joint: Group
}

/** ANM-01 の人影。首と肘が折れ、片足を引きずる。原点は足元。 */
export function createZombieModel(library: SurfaceLibrary): FigureModel {
  const object = new Group()
  const skin = library.material('rag', 0xdfe9cb)
  const shirt = library.material('rag', 0xfffaf0).clone()
  shirt.side = DoubleSide
  const trousers = library.material('rag', 0x747986)

  const limb = (parent: Group, at: Vec3, upper: Ring[], lower: Ring[], jointY: number, upperMaterial: Material, lowerMaterial: Material): Limb => {
    const root = new Group()
    root.position.set(...at)
    addMesh(root, loft(upper, 0.5, 0.006), upperMaterial)
    const joint = new Group()
    joint.position.y = jointY
    addMesh(joint, loft(lower, 0.5, 0.005), lowerMaterial)
    root.add(joint)
    parent.add(root)
    return { root, joint }
  }

  const hips = new Group()
  hips.position.y = 0.86
  object.add(hips)
  addMesh(hips, loft([ring(0, -0.12, 0, 0.1, 0.09), ring(0, 0, 0, 0.158, 0.11), ring(0, 0.12, 0, 0.148, 0.1)], 0.5, 0.004), trousers)

  const legs = [-1, 1].map((s) => {
    const leg = limb(
      hips,
      [s * 0.085, -0.02, 0],
      [ring(0, 0.03, 0, 0.082, 0.09), ring(0, -0.18, 0.005, 0.074, 0.078), ring(0, -0.42, 0, 0.056, 0.058)],
      [ring(0, 0.03, 0, 0.056, 0.058), ring(0, -0.16, -0.012, 0.058, 0.062), ring(0, -0.39, 0, 0.05, 0.056)],
      -0.42,
      trousers,
      trousers,
    )
    const foot = addMesh(leg.joint, new SphereGeometry(1, 20, 14), skin, [0, -0.4, 0.055])
    foot.scale.set(0.044, 0.034, 0.12)
    return leg
  })

  const chest = new Group()
  chest.position.y = 0.08
  hips.add(chest)
  addMesh(
    chest,
    loft(
      [
        ring(0, -0.1, 0, 0.172, 0.12),
        ring(0, 0.08, 0.008, 0.152, 0.106),
        ring(0, 0.26, 0, 0.182, 0.118),
        ring(0, 0.4, -0.018, 0.19, 0.105),
        ring(0, 0.475, -0.028, 0.105, 0.07),
        ring(0, 0.5, -0.03, 0.058, 0.05),
      ],
      0.6,
      0.008,
    ),
    shirt,
  )

  const arms = [-1, 1].map((s) => {
    const arm = limb(
      chest,
      [s * 0.19, 0.41, -0.012],
      [ring(0, 0.045, 0, 0.045, 0.05), ring(0, -0.05, 0, 0.066, 0.066), ring(0, -0.2, 0, 0.056, 0.056), ring(0, -0.29, 0, 0.04, 0.04)],
      [ring(0, 0.03, 0, 0.04, 0.04), ring(0, -0.1, 0, 0.037, 0.037), ring(0, -0.26, 0, 0.024, 0.026)],
      -0.29,
      shirt,
      skin,
    )
    const palm = addMesh(arm.joint, new SphereGeometry(1, 18, 14), skin, [0, -0.3, 0])
    palm.scale.set(0.036, 0.05, 0.018)
    for (let i = 0; i < 4; i++) {
      addMesh(arm.joint, new CapsuleGeometry(0.0085, 0.075, 5, 10), skin, [-0.026 + i * 0.0175, -0.385, 0.008 * i], [0.3 - i * 0.15, 0, (i - 1.5) * 0.14])
    }
    return arm
  })

  // 折れて肩の横へ垂れた首
  addMesh(
    chest,
    loft([ring(0, 0.47, -0.03, 0.055), ring(0.028, 0.545, -0.015, 0.046), ring(0.085, 0.575, 0.012, 0.043), ring(0.13, 0.55, 0.03, 0.045)], 0.3),
    skin,
  )
  const head = createHead(library, true, 112)
  head.group.position.set(0.2, 0.555, 0.05)
  head.group.rotation.set(0.2, 0.12, -1.75)
  chest.add(head.group)

  return {
    object,
    head,
    setWalk(walk) {
      const s = Math.sin(walk)
      const jerk = Math.max(0, Math.sin(walk * 2 + 0.6)) ** 6
      hips.position.y = 0.845 + Math.abs(s) * 0.022
      hips.position.x = s * 0.035
      hips.rotation.set(0.05, s * 0.14, s * 0.07 + 0.05)
      chest.rotation.set(0.3 + jerk * 0.08, -s * 0.2, 0.17 - s * 0.05 + jerk * 0.07)
      legs[0].root.rotation.set(-s * 0.42 - 0.12, 0, -0.03)
      legs[0].joint.rotation.x = 0.28 + Math.max(0, -Math.cos(walk)) * 0.55
      // 右足は膝が内側へ折れたまま引きずる
      legs[1].root.rotation.set(s * 0.24, 0, 0.2)
      legs[1].joint.rotation.set(0.12, 0.35, -0.42)
      arms[0].root.rotation.set(-0.95 + s * 0.12, 0.2, -0.28)
      arms[0].joint.rotation.set(-0.5 - jerk * 0.25, 0, 0.35)
      // 左肘は逆方向へ折れている
      arms[1].root.rotation.set(0.35 - s * 0.16, 0, 0.42 + jerk * 0.1)
      arms[1].joint.rotation.set(1.15, 0.3, 0.75)
      head.group.rotation.z = -1.75 + s * 0.1 + jerk * 0.2
    },
  }
}
