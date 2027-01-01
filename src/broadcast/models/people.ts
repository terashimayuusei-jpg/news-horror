import {
  BufferGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  type Material,
  MeshStandardNodeMaterial,
  SphereGeometry,
} from 'three/webgpu'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import { addMesh, loft, mergeStatic, type Ring, sampleRings, type SurfaceLibrary, type Vec3 } from '../kit.ts'
import { createLoadedAnchor, createLoadedPaleFigure, createLoadedTurningMan } from './characters.ts'
import { bakeCitizen, createCitizen } from './citizens.ts'
import { createHead, type Head } from './head.ts'

const ring = (x: number, y: number, z: number, rx: number, rz = rx): Ring => ({ center: [x, y, z], rx, rz })

export interface AnchorPose {
  breath: number
  blink: number
  mouth: number
  /** 首の伸びと顔の裂け（0〜1） */
  warp: number
  /** 伸びきった後も、さらに伸び続けた首の長さ（m） */
  grow: number
  gaze: number
  gazeY: number
  /** びしょ濡れの度合い（0〜1） */
  soak: number
  /** うなずき・首の傾き（ラジアン） */
  nod: number
  turn: number
}

/** 外部モデル（characters.ts）と仮モデルが同じ形に従う。 */
export interface AnchorModel {
  object: Group
  setPose(pose: AnchorPose): void
  /** 顔の中心の現在位置（object の座標系）。検閲の黒塗りを重ねるために使う */
  readonly head: Group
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

/** スタジオのキャスター。原点は床、机に着席した高さ。detail は仮モデルの頭部の細かさ。 */
export function createAnchorModel(library: SurfaceLibrary, detail = 256): AnchorModel {
  const external = createLoadedAnchor()
  if (external) return external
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
  const head: Head = createHead(library, false, detail)
  head.group.scale.setScalar(1.12)
  upper.add(head.group)

  // 濡れた布は色が沈み、わずかに光る
  const cloths = [suit, shirt, tie].map((material, i) => ({
    material,
    color: material.color.clone(),
    roughness: material.roughness,
    dark: i === 1 ? 0.62 : 0.4,
  }))

  return {
    object,
    head: head.group,
    setPose({ breath, blink, mouth, warp, grow, gaze, gazeY, soak, nod, turn }) {
      for (const { material, color, roughness, dark } of cloths) {
        material.color.copy(color).multiplyScalar(1 - (1 - dark) * soak)
        material.roughness = roughness * (1 - 0.42 * soak)
      }
      head.setSoak(soak)
      const stretch = warp * ANOMALY_TIMING.anchorNeckStretch + grow
      upper.position.y = breath * 0.0022
      upper.scale.z = 1 + breath * 0.006
      neck.scale.set(1 - warp * 0.24, 1 + stretch / neckLength, 1 - warp * 0.24)
      head.group.position.set(warp * 0.012, 1.45 + stretch, 0.012)
      head.group.rotation.set(nod, turn, warp * -0.16 + turn * 0.2)
      head.setExpression({ blink, mouth, warp, gaze, gazeY })
    },
  }
}

export interface FacelessModel {
  object: Group
  /** true で片手を前へ伸ばし、false で両腕を垂らす */
  setReach(reaching: boolean): void
  /** hollow は目と口が窪む度合い、press はガラスに押し付けられた度合い（0〜1）。仮モデルの顔は変わらない */
  setFace(hollow: number, press: number): void
}

/** ANM-10 の顔のない白い人影。原点は、手を置く相手（キャスター）の足元。 */
export function createFacelessFigure(library: SurfaceLibrary): FacelessModel {
  const external = createLoadedPaleFigure()
  if (external) return external
  const object = new Group()
  const cloth = library.material('cloth', 0xe9ebe6)
  const skin = new MeshStandardNodeMaterial({ color: 0xd9dbd4, roughness: 0.75 })
  const [x, z] = [0.2, -0.36]
  addMesh(
    object,
    loft(
      [
        ring(x, 0.1, z, 0.2, 0.15),
        ring(x, 0.7, z, 0.16, 0.12),
        ring(x, 1.1, z, 0.15, 0.1),
        ring(x, 1.36, z, 0.176, 0.09),
        ring(x, 1.46, z, 0.13, 0.066),
        ring(x, 1.51, z, 0.05, 0.05),
      ],
      0.5,
      0.006,
    ),
    cloth,
  )
  // 長すぎる首と、造作のない頭
  addMesh(object, loft([ring(x, 1.47, z, 0.045), ring(x - 0.006, 1.56, z + 0.012, 0.037), ring(x - 0.018, 1.65, z + 0.035, 0.044)], 0.3), skin)
  const head = addMesh(object, new SphereGeometry(1, 48, 36), skin, [x - 0.028, 1.71, z + 0.05], [0.24, -0.12, 0.2])
  head.scale.set(0.078, 0.118, 0.092)

  const hanging = (s: number): Group => {
    const arm = new Group()
    addMesh(arm, loft([ring(x + s * 0.15, 1.42, z, 0.045), ring(x + s * 0.2, 1.3, z, 0.046), ring(x + s * 0.215, 1.08, z, 0.038), ring(x + s * 0.21, 0.8, z + 0.03, 0.03)], 0.5, 0.004), cloth)
    addMesh(arm, loft([ring(x + s * 0.21, 0.82, z + 0.03, 0.022), ring(x + s * 0.21, 0.7, z + 0.04, 0.026, 0.014), ring(x + s * 0.205, 0.52, z + 0.05, 0.01)], 0.4), skin)
    object.add(arm)
    return arm
  }
  hanging(1)
  const rest = hanging(-1)

  // 肩越しに伸び、指が胸元へ垂れる手
  const reach = new Group()
  addMesh(reach, loft([ring(x - 0.13, 1.42, z, 0.045), ring(x - 0.1, 1.4, z + 0.1, 0.044), ring(x - 0.06, 1.35, z + 0.22, 0.036), ring(x - 0.045, 1.3, z + 0.3, 0.03)], 0.5, 0.004), cloth)
  addMesh(reach, loft([ring(x - 0.046, 1.305, z + 0.28, 0.021), ring(x - 0.044, 1.285, z + 0.34, 0.024, 0.015), ring(x - 0.043, 1.275, z + 0.4, 0.036, 0.014)], 0.4), skin)
  for (let i = 0; i < 4; i++) {
    const fx = x - 0.043 + (i - 1.5) * 0.019
    const spread = (i - 1.5) * 0.007
    addMesh(
      reach,
      loft([ring(fx, 1.275, z + 0.39, 0.0095), ring(fx + spread, 1.262, z + 0.435, 0.0088), ring(fx + spread * 1.6, 1.215, z + 0.462, 0.0078), ring(fx + spread * 1.8, 1.158 + Math.abs(i - 1.3) * 0.009, z + 0.468, 0.004)], 0.4, 0, 12),
      skin,
    )
  }
  object.add(reach)

  return {
    object,
    setReach(reaching) {
      reach.visible = reaching
      rest.visible = !reaching
    },
    setFace() {},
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

const limb = (parent: Group, at: Vec3, upper: Ring[], lower: Ring[], jointY: number, upperMaterial: Material, lowerMaterial: Material, segments?: number): Limb => {
  const root = new Group()
  root.position.set(...at)
  addMesh(root, loft(upper, 0.5, 0.006, segments), upperMaterial)
  const joint = new Group()
  joint.position.y = jointY
  addMesh(joint, loft(lower, 0.5, 0.005, segments), lowerMaterial)
  root.add(joint)
  parent.add(root)
  return { root, joint }
}

/** ANM-01 の人影。首と肘が折れ、片足を引きずる。原点は足元。 */
export function createZombieModel(library: SurfaceLibrary): FigureModel {
  const object = new Group()
  const skin = library.material('rag', 0xdfe9cb)
  const shirt = library.material('rag', 0xfffaf0).clone()
  shirt.side = DoubleSide
  const trousers = library.material('rag', 0x747986)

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

export interface PedestrianOptions {
  coat: number
  umbrella: boolean
  /** 頭部の細かさ。遠くの人は小さくする */
  detail: number
  /** 一般の人々の外部モデル（citizens.ts）の、何番目の人か。書かなければ、コードで作った形を使う */
  person?: number
}

export interface PedestrianModel {
  object: Group
  head: Head
  /** walk は歩行の位相（ラジアン） */
  setWalk(walk: number): void
  /** 両足を揃え、腕を下ろして立つ */
  stand(): void
  /** 首だけを横へ回す（ラジアン） */
  turnHead(angle: number): void
  /** 両手を顔の横へ上げ、正面のガラスに突く度合い（0〜1） */
  press(amount: number): void
  /** 片腕を決まった形にする。side は 0 が右手（-X 側）、root は肩の回転、elbow は肘の曲げ（どちらもラジアン） */
  raise(side: 0 | 1, root: Vec3, elbow: number): void
}

/** ANM-07 で振り向く人物。放置すると、同じ姿が自室の玄関先に立つ。 */
export const TURNING_PEDESTRIAN: PedestrianOptions = { coat: 0x3b3a40, umbrella: false, detail: 128 }

/** 冬のコートを着た通行人。原点は足元、正面は +Z。振り向く人物だけは外部モデルを使う。 */
export function createPedestrian(library: SurfaceLibrary, options: PedestrianOptions): PedestrianModel {
  const external = options === TURNING_PEDESTRIAN ? createLoadedTurningMan() : null
  if (external) return external
  const citizen = options.person === undefined ? null : createCitizen({ person: options.person, coat: options.coat })
  if (citizen) return citizen
  const { coat, umbrella, detail } = options
  // 群衆の1人は小さくしか映らないため、大きく映す人物の半分の細かさで足りる
  const segments = detail > 64 ? 40 : 20
  const object = new Group()
  const body = new Group()
  object.add(body)
  const cloth = library.material('cloth', coat)
  const trousers = library.material('suit', 0x23242a)
  const skin = new MeshStandardNodeMaterial({ color: 0xb98468, roughness: 0.6 })
  const leather = new MeshStandardNodeMaterial({ color: 0x0d0c0c, roughness: 0.45 })

  addMesh(
    body,
    loft(
      [
        ring(0, 0.62, 0, 0.205, 0.16),
        ring(0, 0.86, 0, 0.188, 0.142),
        ring(0, 1.08, 0, 0.18, 0.13),
        ring(0, 1.27, -0.004, 0.2, 0.124),
        ring(0, 1.38, -0.01, 0.176, 0.1),
        ring(0, 1.44, -0.014, 0.094, 0.08),
        ring(0, 1.49, -0.014, 0.082, 0.08),
      ],
      0.3,
      0.006,
      segments,
    ),
    cloth,
  )
  addMesh(body, loft([ring(0, 1.4, -0.012, 0.055), ring(0, 1.47, -0.008, 0.052), ring(0, 1.56, 0, 0.054)], 0.2, 0, segments), skin)

  const legs = [-1, 1].map((s) => {
    const leg = limb(
      body,
      [s * 0.088, 0.85, 0],
      [ring(0, 0.03, 0, 0.085, 0.092), ring(0, -0.2, 0, 0.074, 0.08), ring(0, -0.41, 0, 0.06, 0.063)],
      [ring(0, 0.03, 0, 0.06, 0.063), ring(0, -0.18, -0.01, 0.058, 0.064), ring(0, -0.38, 0, 0.054, 0.062)],
      -0.41,
      trousers,
      trousers,
      segments,
    )
    const shoe = addMesh(leg.joint, new SphereGeometry(1, 16, 12), leather, [0, -0.4, 0.05])
    shoe.scale.set(0.047, 0.038, 0.13)
    return leg
  })
  const arms = [-1, 1].map((s) => {
    const arm = limb(
      body,
      [s * 0.196, 1.345, -0.008],
      [ring(0, 0.04, 0, 0.046, 0.05), ring(0, -0.05, 0, 0.064, 0.066), ring(0, -0.29, 0, 0.049, 0.051)],
      [ring(0, 0.03, 0, 0.049, 0.051), ring(0, -0.22, 0, 0.04, 0.042)],
      -0.29,
      cloth,
      cloth,
      segments,
    )
    const palm = addMesh(arm.joint, new SphereGeometry(1, 16, 12), skin, [0, -0.27, 0])
    palm.scale.set(0.038, 0.05, 0.02)
    for (let i = 0; i < 4; i++) addMesh(arm.joint, new CapsuleGeometry(0.0085, 0.05, 4, 8), skin, [-0.027 + i * 0.018, -0.34, 0], [0, 0, (i - 1.5) * 0.12])
    mergeStatic(arm.joint)
    return arm
  })
  const head = createHead(library, false, detail)
  head.group.scale.setScalar(1.12)
  head.group.position.set(0, 1.62, 0.012)
  body.add(head.group)

  if (umbrella) {
    const fabric = new MeshStandardNodeMaterial({ color: coat, roughness: 0.5, side: DoubleSide })
    addMesh(body, new ConeGeometry(0.56, 0.24, 8, 1, true), fabric, [0.12, 2.02, 0.12])
    addMesh(body, new CylinderGeometry(0.008, 0.008, 0.9, 6), leather, [0.12, 1.64, 0.2], [0.18, 0, 0])
  }

  return {
    object,
    head,
    setWalk(walk) {
      const s = Math.sin(walk)
      body.position.y = Math.abs(Math.cos(walk)) * 0.018 - 0.01
      body.rotation.y = s * 0.05
      legs.forEach((leg, i) => {
        const swing = i ? s : -s
        leg.root.rotation.x = swing * 0.44
        leg.joint.rotation.x = 0.1 + Math.max(0, Math.cos(walk) * (i ? 1 : -1)) * 0.6
      })
      arms.forEach((arm, i) => {
        const swing = i ? -s : s
        const holding = umbrella && i === 1
        arm.root.rotation.set(holding ? -0.65 : swing * 0.36, 0, (i ? 1 : -1) * 0.07)
        arm.joint.rotation.x = holding ? -1.75 : -0.25
      })
    },
    stand() {
      body.position.y = 0
      body.rotation.y = 0
      for (const { root, joint } of [...legs, ...arms]) {
        root.rotation.set(0, 0, 0)
        joint.rotation.set(0, 0, 0)
      }
    },
    turnHead(angle) {
      head.group.rotation.y = angle
    },
    press(amount) {
      arms.forEach((arm, i) => {
        const s = i ? 1 : -1
        arm.root.rotation.set(-0.9 * amount, 0, s * 0.07 * (1 - amount))
        arm.joint.rotation.set(-0.25 - 1.65 * amount, 0, 0)
      })
    },
    raise(side, root, elbow) {
      arms[side].root.rotation.set(...root)
      arms[side].joint.rotation.set(elbow, 0, 0)
    },
  }
}

/** 立ち止まっている人。i で、人物と立ち方が変わる */
export function createBystander(library: SurfaceLibrary, i: number, coat: number): Group {
  // 男女が混ざり、隣どうしが似ないように選ぶ
  const citizen = bakeCitizen({ person: i * 5 + Math.floor(i / 6) * 2, coat: new Color(coat).offsetHSL(0, -0.08, -0.05).getHex() }, { clip: 'Idle', seconds: ((i * 3) % 7) * 1.5 })
  if (citizen) return new Group().add(citizen)
  const plain = createPedestrian(library, { coat, umbrella: false, detail: 40 })
  plain.stand()
  return plain.object
}

/** 立ち止まっている後ろ姿の人たち。動かさないので、1つにまとめる。turn は体の向き。 */
export function createBystanders(library: SurfaceLibrary, places: readonly (readonly [x: number, z: number, turn: number, coat: number])[]): Group {
  const crowd = new Group()
  for (const [i, [x, z, turn, coat]] of places.entries()) {
    const person = createBystander(library, i, coat)
    // 揃って見えないよう、背の高さを少しずつ変える
    person.scale.setScalar(0.94 + Math.abs(Math.sin(x * 7.3 + z * 3.1)) * 0.08)
    person.position.set(x, 0, z)
    person.rotation.y = turn
    crowd.add(person)
  }
  mergeStatic(crowd)
  return crowd
}
