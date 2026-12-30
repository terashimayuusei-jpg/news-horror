import { Color, Group, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, glow, loft, markDynamic, mergeStatic, type Ring, sampleRings, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture } from '../textures.ts'
import { type BuriedHead, createBuriedHead, type Dye } from './characters.ts'
import { type Brush, brush } from './props.ts'
import { addRod } from './street.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 成形した樹脂の肌 */
const RESIN: Dye = { tint: 0xc79a7c, gain: 2.3, even: 0.86 }
const SKIN = 0xb98a6c
/** 首の継ぎ目から、肩・腰までの長さと、腕の長さ（m） */
const BODY = { shoulder: 0.085, waist: 0.62, upperArm: 0.27, foreArm: 0.25 } as const

export interface DummyPose {
  /** 1 で目を閉じ、0 で開き、負で見開く */
  blink: number
  /** 瞳の向き（-1〜1） */
  gaze: readonly [number, number]
  /** 口の開き。普段から、息を吹き込めるよう少し開いている */
  mouth: number
  /** 頭の向き（横・上下・傾き、ラジアン） */
  head: Vec3
  /** 胸のふくらみ（0〜1） */
  breath: number
  /** 腕を前へ上げる角度と、肘を曲げる角度。右・左の順 */
  raise: readonly [number, number]
  bend: readonly [number, number]
}

export interface TrainingDummy {
  /** 原点は首の継ぎ目。頭が +Y、顔が +Z。床に寝かせるときは、X 軸で -90 度回す */
  object: Group
  setPose(pose: DummyPose): void
}

export const DUMMY_REST: DummyPose = { blink: 1, gaze: [0, 0], mouth: 0.2, head: [0, -0.16, 0], breath: 0, raise: [0, 0], bend: [0.1, 0.1] }

const ring = (x: number, y: number, z: number, rx: number, rz = rx): Ring => ({ center: [x, y, z], rx, rz })

/** 型で抜いた髪。櫛目の溝が、前から後ろへ走る。 */
function addMouldedHair(parent: Group, resin: Brush): void {
  const hair = new SphereGeometry(1, 72, 36)
  const position = hair.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    // 生え際より下は、頭の中へ引っ込める
    const front = smooth(-0.1, 0.75, z)
    const line = -0.5 + front * 1.02 - 0.16 * Math.exp(-(((Math.abs(x) - 0.85) / 0.22) ** 2)) * smooth(-0.2, 0.3, z)
    const shown = smooth(line - 0.05, line + 0.07, y)
    const groove = 0.0032 * Math.sin(Math.atan2(x, 0.35 + Math.abs(y)) * 34 + Math.sin(z * 5) * 1.4)
    const swell = 0.8 + 0.2 * shown
    const lift = shown * (0.004 + groove + 0.008 * front)
    position.setXYZ(i, x * (0.089 * swell + lift), y * (0.095 * swell + lift), z * (0.113 * swell + lift))
  }
  hair.computeVertexNormals()
  resin(parent, hair, 0x33231a, [0, 0.231, 0.003])
}

/** 樹脂の手。指は揃えて、軽く曲がったまま固まっている。原点は手首で、指先は -Y。掌は +Z を向く。 */
function addHand(parent: Group, resin: Brush, s: 1 | -1): void {
  resin(parent, loft([ring(0, 0.03, 0, 0.026, 0.021), ring(0, 0, 0, 0.026, 0.019), ring(0, -0.04, 0.002, 0.037, 0.017), ring(0, -0.082, 0.006, 0.041, 0.0145), ring(0, -0.096, 0.008, 0.036, 0.011)], 0.4, 0, 20), SKIN)
  const long = [0.062, 0.074, 0.069, 0.054]
  for (const [i, length] of long.entries()) {
    const x = s * (0.0285 - i * 0.019)
    resin(parent, loft([ring(x, -0.082, 0.008, 0.0088), ring(x * 1.06, -0.092 - length * 0.42, 0.013, 0.0084), ring(x * 1.08, -0.092 - length * 0.8, 0.026, 0.0076), ring(x * 1.08, -0.092 - length, 0.037, 0.0058), ring(x * 1.08, -0.095 - length, 0.041, 0.0015)], 0.4, 0, 12), (_, y) => new Color(SKIN).multiplyScalar(y < -0.088 - length ? 1.12 : 1))
  }
  resin(parent, loft([ring(s * 0.026, -0.022, 0.006, 0.0125), ring(s * 0.043, -0.05, 0.02, 0.0105), ring(s * 0.047, -0.077, 0.033, 0.0088), ring(s * 0.045, -0.09, 0.039, 0.002)], 0.4, 0, 12), SKIN)
}

/** ANM-82: 心肺蘇生の練習に使う、上半身の人形。顔は樹脂で、目は閉じ、口は少し開いている。 */
export function createTrainingDummy(library: SurfaceLibrary): TrainingDummy {
  const object = markDynamic(new Group())
  const [resin, matte] = [brush(0.36), brush(0.8)]
  const jacket = library.material('cloth', 0x3c5a80)

  // 頭。首の切れ目を、継ぎ目の輪の中へ差し込む
  const neck = new Group()
  const head: BuriedHead = createBuriedHead(library, RESIN)
  head.object.position.y = -0.005
  neck.add(head.object)
  const hair = new Group()
  addMouldedHair(hair, resin)
  neck.add(hair)
  resin(object, new TorusGeometry(0.0595, 0.006, 8, 36).rotateX(Math.PI / 2).scale(1, 1, 1.02), 0x5c4436, [0, 0.006, -0.012])

  // 胴。ふくらませるため、別の入れ物に分ける
  const chest = new Group()
  chest.position.set(0, -BODY.waist * 0.45, -0.02)
  const trunk = new Group()
  trunk.position.copy(chest.position).negate()
  chest.add(trunk)
  const torso = [ring(0, -BODY.waist, -0.015, 0.152, 0.098), ring(0, -0.5, -0.012, 0.156, 0.104), ring(0, -0.36, -0.004, 0.168, 0.112), ring(0, -0.24, 0, 0.181, 0.115), ring(0, -0.14, -0.004, 0.186, 0.104), ring(0, -0.08, -0.012, 0.164, 0.083), ring(0, -0.035, -0.018, 0.106, 0.066), ring(0, -0.008, -0.018, 0.074, 0.06)]
  addMesh(trunk, loft(torso, 0.4, 0.0022, 44), jacket)
  // 開いた前から覗く、樹脂の胸。押す所に、印がある
  const front = (y: number, x = 0): number => {
    // 断面は高さの順に並ぶので、その高さの断面を二分探索で探す
    let [low, high] = [0, 1]
    for (let i = 0; i < 14; i++) {
      const middle = (low + high) / 2
      if (sampleRings(torso, middle).center[1] < y) low = middle
      else high = middle
    }
    const { center, rx, rz } = sampleRings(torso, low)
    return center[2] + rz * Math.sqrt(Math.max(1 - (x / rx) ** 2, 0))
  }
  const plate = (u: number, v: number, grow: number, lift: number): Vec3 => {
    const y = -0.4 - grow + v * (0.29 + grow * 2)
    const wide = 0.034 + 0.036 * Math.sin(Math.min(v * 1.1, 1) * Math.PI) ** 0.7 + grow
    const x = (u - 0.5) * 2 * wide
    return [x, y, front(y, x) + lift]
  }
  matte(trunk, sheet(10, 22, [1, 1], 1, (u, v) => plate(u, v, 0.012, 0.007)), 0x8c9298)
  resin(trunk, sheet(12, 24, [1, 1], 1, (u, v) => {
    const [x, y, z] = plate(u, v, 0, 0.0105)
    // 胸骨の溝
    return [x, y, z - 0.003 * Math.exp(-((x / 0.009) ** 2)) * smooth(-0.4, -0.3, y)]
  }), SKIN)
  resin(trunk, new TorusGeometry(0.021, 0.0026, 8, 32), 0x9c3a30, [0, -0.235, front(-0.235) + 0.0085])
  resin(trunk, turned([[0, 0.0045], [0.015, 0.003], [0.017, 0]], 24).rotateX(Math.PI / 2), 0xa89080, [0, -0.235, front(-0.235) + 0.006])
  const tag = createPicture(256, 112, 820, (ctx, w, h) => {
    ctx.fillStyle = '#b4b8b2'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#a03226'
    ctx.fillRect(0, 0, w, 18)
    ctx.fillStyle = '#22282c'
    ctx.textAlign = 'center'
    ctx.font = `900 62px ${JP_FONT}`
    ctx.fillText('訓練用', w / 2, 84)
  })
  addMesh(trunk, new PlaneGeometry(0.082, 0.036), new MeshStandardNodeMaterial({ map: tag, roughness: 0.8 }), [0.118, -0.19, 0.098], [0, 0.58, 0]).castShadow = false
  // 襟
  addMesh(trunk, sheet(36, 5, [0.5, 0.06], 0.4, (u, v) => {
    const a = (0.09 + u * 0.82) * Math.PI * 2
    const r = 0.079 + v * 0.008
    return [Math.sin(a) * r, -0.028 + v * 0.036 - Math.max(Math.cos(a), 0) * 0.03, -0.016 + Math.cos(a) * r * 0.86]
  }), jacket)
  // 腰の切り口をふさぐ、黒い台
  matte(trunk, turned([[0, -BODY.waist - 0.02], [0.13, -BODY.waist - 0.02], [0.15, -BODY.waist - 0.008], [0.152, -BODY.waist + 0.012]], 40).scale(1, 1, 0.66), 0x24282c, [0, 0, -0.012])
  mergeStatic(trunk)
  object.add(neck, chest)
  mergeStatic(hair)

  // 腕。肩と肘で曲がる
  const arms = ([1, -1] as const).map((s) => {
    const shoulder = new Group()
    // 右腕は -X
    shoulder.position.set(-s * 0.176, -BODY.shoulder - 0.03, -0.012)
    const upper = new Group()
    addMesh(upper, loft([ring(0, 0.038, 0, 0.024, 0.026), ring(0, 0.018, 0, 0.05, 0.05), ring(0, -0.04, 0, 0.055, 0.054), ring(0, -0.16, 0, 0.047, 0.047), ring(0, -BODY.upperArm, 0, 0.044, 0.044), ring(0, -BODY.upperArm - 0.022, 0, 0.03, 0.03)], 0.4, 0.0022, 24), jacket)
    const elbow = new Group()
    elbow.position.y = -BODY.upperArm
    const fore = new Group()
    addMesh(fore, loft([ring(0, 0.024, 0, 0.03, 0.03), ring(0, 0, 0, 0.0445, 0.0445), ring(0, -0.12, 0, 0.041, 0.041), ring(0, -0.21, 0, 0.037, 0.036), ring(0, -0.215, 0, 0.03, 0.029)], 0.4, 0.002, 24), jacket)
    const hand = new Group()
    hand.position.y = -BODY.foreArm
    addHand(hand, resin, s)
    fore.add(hand)
    mergeStatic(upper)
    mergeStatic(fore)
    elbow.add(fore)
    shoulder.add(upper, elbow)
    object.add(shoulder)
    return { shoulder, elbow, out: -s * 0.1 }
  })
  const setPose = ({ blink, gaze, mouth, head: [turn, nod, tilt], breath, raise, bend }: DummyPose): void => {
    head.setPose({ blink, gaze: gaze[0], gazeY: gaze[1], mouth })
    neck.rotation.set(nod, turn, tilt, 'YXZ')
    chest.scale.set(1 + breath * 0.05, 1 + breath * 0.012, 1 + breath * 0.24)
    for (const [i, { shoulder, elbow, out }] of arms.entries()) {
      shoulder.rotation.set(-raise[i], 0, out * (1 - Math.min(raise[i], 1)))
      elbow.rotation.x = -bend[i]
    }
  }
  setPose(DUMMY_REST)
  return { object, setPose }
}

/** 床に敷く、青い折りたたみのマット。長い側が X。原点は床。 */
export function createExerciseMat(library: SurfaceLibrary): Group {
  const mat = new Group()
  const vinyl = library.material('canvas', 0x3a6a72)
  for (const s of [-1, 0, 1]) addMesh(mat, roundedBox([0.595, 0.045, 0.98], 0.014, 0.8), vinyl, [s * 0.6, 0.0225, 0])
  return mat
}

/** 折りたたみの椅子。原点は床、正面は +Z。 */
export function createFoldingChair(library: SurfaceLibrary): Group {
  const chair = new Group()
  const steel = library.material('paintedMetal', 0x9a9fa1, 0.6)
  const vinyl = library.material('cloth', 0x3c4a5e)
  for (const s of [-0.21, 0.21]) {
    addRod(chair, [s, 0.01, 0.22], [s, 0.86, -0.2], 0.0115, steel, 8)
    addRod(chair, [s * 0.94, 0.01, -0.24], [s * 0.94, 0.45, 0.17], 0.0115, steel, 8)
  }
  addRod(chair, [-0.21, 0.86, -0.2], [0.21, 0.86, -0.2], 0.0115, steel, 8)
  for (const [y, z] of [[0.02, -0.23], [0.02, 0.215]] as const) addRod(chair, [-0.2, y, z], [0.2, y, z], 0.009, steel, 8)
  addMesh(chair, roundedBox([0.41, 0.035, 0.38], 0.015, 0.6), vinyl, [0, 0.45, 0.01], [-0.04, 0, 0])
  addMesh(chair, roundedBox([0.41, 0.2, 0.025], 0.011, 0.6), vinyl, [0, 0.74, -0.135], [-0.46, 0, 0])
  return chair
}

/** 壁に付けた、心臓に電気を流す機器の箱。原点は、箱の背の中央。 */
export function createDefibrillator(): Group {
  const box = new Group()
  const [resin, dark] = [brush(0.42), brush(0.5)]
  resin(box, roundedBox([0.36, 0.44, 0.16], 0.02), 0xa8aca8, [0, 0, 0.08])
  const label = createPicture(384, 448, 821, (ctx, w, h) => {
    ctx.fillStyle = '#b42c20'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#d6d4cc'
    ctx.beginPath()
    ctx.moveTo(w / 2, 236)
    ctx.bezierCurveTo(w / 2 - 170, 120, w / 2 - 92, 24, w / 2, 92)
    ctx.bezierCurveTo(w / 2 + 92, 24, w / 2 + 170, 120, w / 2, 236)
    ctx.fill()
    ctx.fillStyle = '#b42c20'
    ctx.beginPath()
    ctx.moveTo(w / 2 + 18, 78)
    ctx.lineTo(w / 2 - 34, 148)
    ctx.lineTo(w / 2 - 2, 148)
    ctx.lineTo(w / 2 - 20, 206)
    ctx.lineTo(w / 2 + 36, 128)
    ctx.lineTo(w / 2 + 4, 128)
    ctx.fill()
    ctx.fillStyle = '#d6d4cc'
    ctx.textAlign = 'center'
    ctx.font = '900 120px Arial, sans-serif'
    ctx.fillText('AED', w / 2, 362)
    ctx.font = `800 32px ${JP_FONT}`
    ctx.fillText('自動体外式除細動器', w / 2, 414, 330)
  })
  addMesh(box, new PlaneGeometry(0.29, 0.338), glow(0xffffff, 0.12, label), [0, 0.01, 0.1615]).castShadow = false
  dark(box, pipe([[-0.06, -0.205, 0.155], [-0.05, -0.205, 0.18], [0.05, -0.205, 0.18], [0.06, -0.205, 0.155]], 0.006, 16, 8), 0x2a2e30)
  return box
}

/** 体育館の中。床の線・板張りの壁・高い窓・舞台の幕・重ねた椅子・備蓄の箱。奥の壁は z = 0、原点は床。 */
export function createGymnasium(library: SurfaceLibrary): Group {
  const hall = new Group()
  const [matte, resin] = [brush(0.85), brush(0.4)]
  addMesh(hall, worldBox(22, 0.1, 16, 1.6), library.material('wood', 0xb88a56), [0, -0.05, 6])
  // 競技の線
  const paint = (x: number, z: number, w: number, d: number, tone: number): void => {
    resin(hall, worldBox(w, 0.002, d), tone, [x, 0.001, z]).castShadow = false
  }
  paint(0, 1.5, 15, 0.05, 0xa9aaa2)
  paint(-3.4, 5, 0.05, 7, 0xa9aaa2)
  paint(0, 2.2, 15, 0.05, 0x9a3a2c)
  paint(2.8, 5, 0.05, 6, 0x35608a)
  // 腰までの板と、上の壁・柱・高い窓
  const board = library.material('wood', 0xc49a68)
  const wall = library.material('interior', 0xa8a698)
  addMesh(hall, worldBox(22, 2.1, 0.1, 1.4), board, [0, 1.05, -0.05])
  addMesh(hall, worldBox(22, 4.4, 0.1, 2.4), wall, [0, 4.3, -0.08])
  for (let i = 0; i < 46; i++) matte(hall, worldBox(0.008, 2.1, 0.004), 0x4c341e, [-6.9 + i * 0.3, 1.05, 0.001])
  matte(hall, roundedBox([22, 0.07, 0.05], 0.01), 0x6a4a2c, [0, 2.12, 0.005])
  const steel = library.material('paintedMetal', 0x8d9494, 0.4)
  for (let i = -2; i <= 2; i++) addMesh(hall, worldBox(0.26, 6.4, 0.2, 2.4), wall, [i * 3.4, 3.2, 0.03])
  const dusk = createPicture(256, 192, 822, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#8fa4b8')
    sky.addColorStop(1, '#a9b4ba')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)
  })
  const pane = glow(0xffffff, 0.9, dusk)
  for (let i = -2; i < 2; i++) {
    const x = (i + 0.5) * 3.4
    addMesh(hall, new PlaneGeometry(2.6, 1.3), pane, [x, 3.7, -0.02]).castShadow = false
    for (const dx of [-1.3, -0.43, 0.43, 1.3]) addMesh(hall, worldBox(0.05, 1.36, 0.06), steel, [x + dx, 3.7, 0.005])
    for (const dy of [-0.66, 0, 0.66]) addMesh(hall, worldBox(2.64, 0.05, 0.06), steel, [x, 3.7 + dy, 0.005])
    // 窓を守る桟
    for (let k = 0; k < 9; k++) addMesh(hall, worldBox(0.014, 1.3, 0.014), steel, [x - 1.12 + k * 0.28, 3.7, 0.06])
  }
  // 壁の肋木
  for (const x of [-2.6, -1.75]) addMesh(hall, worldBox(0.05, 2.5, 0.12, 0.8), board, [x, 1.25, 0.12])
  for (let i = 0; i < 13; i++) addMesh(hall, new SphereGeometry(1, 12, 8).scale(0.45, 0.016, 0.02), board, [-2.175, 0.22 + i * 0.18, 0.15])
  // 折りたたみ椅子の列
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 5; i++) {
      const chair = createFoldingChair(library)
      chair.position.set(-1.05 + i * 0.6 + row * 0.02, 0, 0.62 + row * 0.75)
      chair.rotation.y = 0.04 * Math.sin(i * 3 + row)
      hall.add(chair)
    }
  }
  const aed = createDefibrillator()
  aed.position.set(2.35, 1.32, 0.02)
  hall.add(aed)
  // 備蓄の箱
  const carton = library.material('cardboard', 0xb08a5c)
  const print = new MeshStandardNodeMaterial({
    map: createPicture(256, 160, 823, (ctx, w, h) => {
      ctx.fillStyle = '#aaa79a'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#9a2a20'
      ctx.fillRect(0, 0, w, 34)
      ctx.fillStyle = '#23262a'
      ctx.textAlign = 'center'
      ctx.font = `900 60px ${JP_FONT}`
      ctx.fillText('備蓄水', w / 2, 112)
    }),
    roughness: 0.85,
  })
  for (const [x, y, z, turn] of [[2.9, 0.14, 0.7, 0.06], [3.32, 0.14, 0.62, -0.05], [2.96, 0.42, 0.68, -0.08], [3.34, 0.42, 0.66, 0.1], [3.1, 0.7, 0.66, 0.02]] as const) {
    const box = new Group()
    addMesh(box, worldBox(0.38, 0.27, 0.3, 0.8), carton)
    matte(box, worldBox(0.384, 0.003, 0.05), 0x8a6a40, [0, 0.135, 0])
    addMesh(box, new PlaneGeometry(0.17, 0.106), print, [0, -0.02, 0.151]).castShadow = false
    box.position.set(x, y, z)
    box.rotation.y = turn
    hall.add(box)
  }
  return hall
}

/** 会議用の長い机。原点は床、長い側が X。 */
export function createFoldingTable(library: SurfaceLibrary, [w, h, d]: Vec3): Group {
  const table = new Group()
  const steel = library.material('paintedMetal', 0x8d9294, 0.6)
  addMesh(table, roundedBox([w, 0.03, d], 0.01, 1.2), library.material('wood', 0xa8906c), [0, h - 0.015, 0])
  addMesh(table, worldBox(w, 0.014, d + 0.004), library.material('paintedMetal', 0x34383a), [0, h - 0.034, 0])
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) addRod(table, [s * (w / 2 - 0.12), 0, t * (d / 2 - 0.05)], [s * (w / 2 - 0.15), h - 0.04, t * (d / 2 - 0.05)], 0.013, steel, 8)
    addRod(table, [s * (w / 2 - 0.12), 0.08, -d / 2 + 0.05], [s * (w / 2 - 0.12), 0.08, d / 2 - 0.05], 0.011, steel, 8)
  }
  return table
}
