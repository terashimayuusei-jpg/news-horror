import {
  type Camera,
  DoubleSide,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshLambertMaterial,
  MeshStandardNodeMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  Quaternion,
  type Scene,
  SphereGeometry,
  type Texture,
  Vector3,
} from 'three/webgpu'
import { cameraPosition, color, cos, exp, float, max, mix, mx_noise_float, positionWorld, reflect, sin, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { type Atmosphere, clawStrokes, crackPeek, drumStare, ESCALATION, footprintCount, intercomCall, isServed, needleDrop, stormGust, TIMELINE, xrayFlash } from '../anomaly/escalation.ts'
import { addMesh, clamp01, loft, type Ring, smooth, type SurfaceLibrary, type Vec3 } from '../broadcast/kit.ts'
import { createAirCrack, crackSpread } from '../broadcast/models/airCrack.ts'
import { createClawGouges, type Swipe } from '../broadcast/models/clawGouges.ts'
import { createBuriedHead, createDoorIntruder, SHELF_PALLOR } from '../broadcast/models/characters.ts'
import { createDrapedFigure } from '../broadcast/models/drapedFigure.ts'
import { createDrumLoad } from '../broadcast/models/drumLoad.ts'
import { createEyeballs } from '../broadcast/models/eyeballs.ts'
import { createCabbageHead } from '../broadcast/models/farm.ts'
import { createFingers, FINGER } from '../broadcast/models/fingers.ts'
import { createFogGlass, type FogGlass } from '../broadcast/models/fogWriting.ts'
import { createFootprints, createWetSole, type Footprints, walk } from '../broadcast/models/footprints.ts'
import { createBouquet } from '../broadcast/models/driverCab.ts'
import { createIntercom } from '../broadcast/models/intercom.ts'
import { createNeedleMesh, createPuncture, createRoomSteel, setNeedle } from '../broadcast/models/needles.ts'
import { createPressedHand, pushOf } from '../broadcast/models/pressedHand.ts'
import { createDropGeometry, createDropMaterial } from '../broadcast/models/phenomena.ts'
import { createFacelessFigure, createPedestrian, TURNING_PEDESTRIAN } from '../broadcast/models/people.ts'
import { createSkyEye } from '../broadcast/models/skyEye.ts'
import { createSlotArms } from '../broadcast/models/slotArm.ts'
import { createWallBones } from '../broadcast/models/xray.ts'
import type { ZombieFactory } from '../broadcast/models/zombie.ts'
import { createRandom } from '../broadcast/textures.ts'
import { SLOT } from './furniture.ts'
import { createFatalScenes } from './fatalScenes.ts'
import { createNoiseVolume } from './noiseVolume.ts'
import { createPostcards } from './postcards.ts'
import { DOOR, ROOM, WINDOW } from './room.ts'
import { type RoomSurfaces, TILE } from './roomSurfaces.ts'
import { sheet, turned } from './shapes.ts'
import { createWallShadows } from './wallShadows.ts'
import { createWindowBreak } from './windowBreak.ts'

const HAUNTING = {
  /** 侵入者の足元の Z。廊下の奥からプレイヤーの目の前まで */
  intruderFrom: ROOM.frontZ + 1.35,
  intruderTo: 0.52,
  stepsPerSecond: 5.2,
  /** 近づいた侵入者の正面を照らす、TV の照り返し */
  glareColor: 0x9db8e8,
  glareIntensity: 2.4,
  /** 窓から転がり込む道筋（X, Z）。ローテーブルを避けて回り込み、目の前で止まる */
  tumble: { from: [1.42, -2.3], via: [1.75, -0.55], to: [0.42, -0.72] },
  tumbleTurns: 2,
  /** 立ち上がりながら近づく先（X, Z）。TV を背負い、輪郭が浮かぶ位置 */
  standAt: [0.06, -0.2],
  biteDistance: 0.36,
  lungeSeconds: 0.18,
  /** 正面を照らす強さ。立ち上がる間は逆光の影だけにし、目が合うと顔が見える */
  riseGlare: 0.05,
  awareGlare: 1.2,
  lungeGlare: 1,
  /** 窓の外にいる間、窓際を照らす強さ */
  windowGlare: 0.35,
  /** 窓に張り付く人物。原点の高さと、離れて立つ位置・顔を押し付ける位置の Z */
  peeperX: WINDOW.x + 0.11,
  peeperY: 0.1,
  peeperFrom: ROOM.backZ - 0.6,
  peeperTo: ROOM.backZ - 0.39,
  peeperGlare: 0.5,
  /** 窓に浮かぶ白い顔。原点の位置（X, Y）と、離れた位置・顔を押し付ける位置・割れた後の Z */
  paleAt: [WINDOW.x - 0.045, 0.1],
  paleFrom: ROOM.backZ - 0.62,
  paleTo: ROOM.backZ + 0.15,
  paleInside: ROOM.backZ + 0.75,
  paleGlare: 0.42,
  /** 叩かれるドアに当たる、TV の照り返しの強さ */
  doorGlare: 1.5,
  /** 玄関の隙間に立つ影の足元（X, Z） */
  visitorAt: [0.24, ROOM.frontZ + 0.95],
  /** 天井から水滴が落ちる位置（X, Z）と、水溜まりが広がりきった大きさ（m） */
  leakAt: [0.12, -1.02],
  puddleSize: [1.9, 1.35],
  /** 水面に落ちた水滴が跳ねる粒の数と、跳ねている秒数 */
  splash: 9,
  splashSeconds: 0.32,
  /** 枕に載る白菜の位置（X, Y, Z）と、顔を上へ向ける角度 */
  cabbageAt: [-1.3, 0.462, -1.4],
  cabbageTilt: 0.32,
  /** その顔に当たる、TV の照り返しの強さ。目をやっている間と、その後 */
  cabbageGlare: [0.4, 0.08],
  /** テレビ台の棚の奥の顔。首の位置（X, Y, Z）と、その顔に当たる光の強さ。目をやっている間と、その後 */
  shelfAt: [-0.43, 0.06, ROOM.backZ + 0.15],
  shelfGlare: [0.24, 0.08],
  /** 壁を登る足跡の X と、始まりの高さ・1歩の長さ・足の長さ（m） */
  climbAt: [-0.92, 0.6],
  climbStride: 0.31,
  soleLength: 0.25,
  /** 天井を近づいてくる足跡の、始まりの Z */
  creepFrom: ROOM.backZ + 0.24,
  /** 奥の壁を内側から押す手。位置（X, Y）・傾き・左手か。押す深さの倍率と、壁紙からの浮き（m） */
  wallHands: [
    { at: [-1.24, 1.5], turn: 0.16, left: true },
    { at: [-0.97, 1.53], turn: -0.14, left: false },
    { at: [-1.6, 1.42], turn: 0.42, left: true },
    { at: [-0.62, 1.72], turn: -0.24, left: false },
    { at: [-1.36, 1.9], turn: -0.3, left: false },
    { at: [0.1, 1.78], turn: 0.2, left: true },
  ],
  wallHandDepth: 2.6,
  wallHandLift: 0.003,
  /** 起伏が影になるよう、壁際の下から当てる光。位置と、目をやっている間・その後の強さ */
  wallHandLight: [-1.02, 1.12, ROOM.backZ + 0.3],
  wallHandGlare: [0.3, 0.05],
  /** 転がり出た目玉の半径（m）と、落ち着く所（X, Z）。floor なら、テレビ台から床へ落ちる。後ろの5つは、後から増える */
  eyeSize: 0.027,
  eyes: [
    { at: [-0.47, -1.81], floor: false },
    { at: [0.42, -1.8], floor: false },
    { at: [-0.2, -1.36], floor: true },
    { at: [0.6, -1.83], floor: false },
    { at: [0.16, -1.42], floor: true },
    { at: [-0.32, -1.79], floor: false },
    { at: [-0.03, -1.22], floor: true },
    { at: [0.3, -1.78], floor: false },
    { at: [-0.4, -1.28], floor: true },
    { at: [-0.61, -1.8], floor: false },
    { at: [0.06, -1.795], floor: false },
    { at: [0.5, -1.785], floor: false },
    { at: [-0.09, -1.79], floor: false },
    { at: [-0.4, -1.79], floor: false },
  ],
  /** 目玉を正面から照らす光の位置と、目をやっている間・その後の強さ */
  eyeLight: [0.1, 0.95, -0.75],
  eyeGlare: [0.36, 0.13],
  /** 郵便受けの腕の通り道。鍵のつまみを探る間と、こちらへ伸びてくるとき。終わりは手首の位置 */
  lockPath: [[0.5, SLOT.y, 2.2], [0.5, SLOT.y, 2.02], [0.49, 0.9, 1.88], [0.41, 0.91, 1.8], [0.31, 0.985, 1.845]],
  strikePath: [[0.5, SLOT.y, 2.2], [0.5, SLOT.y, 2.02], [0.47, 0.94, 1.82], [0.33, 0.99, 1.48], [0.17, 1.03, 1.1]],
  /** 弁当の中から縁へ掛かる手の、指。根元の位置（X, Z）・伸びる向き・長さの倍率。先頭が、こちらを指す。最後は親指。深さは、根元が沈む分（m） */
  bento: [0.78, 0.349, -1.13],
  bentoFingers: [
    { at: [-0.043, -0.004], lean: [-0.12, 0.62, 0.8], scale: 1.14 },
    { at: [-0.019, -0.009], lean: [-0.02, 0.66, 0.8], scale: 1.24 },
    { at: [0.005, -0.006], lean: [0.08, 0.62, 0.8], scale: 1.18 },
    { at: [0.028, 0.002], lean: [0.2, 0.56, 0.8], scale: 0.98 },
    { at: [-0.066, 0.012], lean: [-0.75, 0.5, 0.45], scale: 0.98 },
  ],
  bentoSunk: 0.012,
  bentoLight: [0.62, 0.72, -0.72],
  bentoGlare: [0.62, 0.1],
  /** 自室の窓の曇りの色 */
  fogTone: [0.062, 0.07, 0.082],
  /** 透ける左の壁の、骨の立つ所（Y と Z）・壁からの浮き（m）・そこから漏れる光の強さ */
  bonesAt: [1.2, -1.16],
  bonesLift: 0.008,
  bonesGlare: 0.55,
  /** 右のスピーカーに開く、洗濯機の窓。中心の位置・大きさ・奥行きの潰し方と、自ら光る強さ・照り返しの強さ */
  drumAt: [0.88, 0.54, ROOM.backZ + 0.376],
  drumScale: [0.37, 0.37, 0.13],
  drumLit: 0.48,
  drumGlare: [0.36, 0.07],
  /** インターホンの室内機の位置（X, Y）。照明のスイッチの隣 */
  intercomAt: [-0.32, 1.42],
  /** ひとりでに閉まるカーテンの左端・幅と高さ（m）・裏の人の足元までの深さと大きさ・照り返しの強さ */
  curtain: { left: 1.17, size: [0.62, 1.108], top: 2.173, drop: 1.83, scale: 0.9, tint: 0x39465c },
  curtainGlare: [0.34, 0.06],
  /** 空中のひびの中心・半径（m）・線の太さの半分（m）と、灯を受けない分の明るさ */
  crackAt: [-0.66, 1.45, -1.05],
  crackRadius: 0.44,
  crackLine: 0.0018,
  crackLevel: 0.34,
  /** 天井を突き抜けた針。出てくる範囲（X と Z の端）・本数・太さの半径（m）。目の前まで伸びる1本の位置と、止まる高さ */
  needleArea: [[-0.75, 0.95], [-1.5, 0.05]],
  needleCount: 120,
  needleThick: 0.0044,
  stabAt: [0.07, 0.02],
  stabTo: 1.17,
  /** 天井から1本ずつ落ちて、刺さる所。先頭の3本はローテーブル、ほかは床 */
  dropsAt: [[0.63, 0.312, -1.05], [0.95, 0.312, -1.2], [0.72, 0.312, -1.27], [0.2, 0, -1.12], [-0.42, 0, -1.24], [0.36, 0, -0.86], [-0.16, 0, -0.98]],
  /** 右の壁の、爪の跡。壁の上の位置（Z と Y。先頭の4つの後は、1つずつ増える）と、壁際から当てる光 */
  clawAt: [[-0.98, 1.9], [-0.6, 1.68], [-1.36, 1.72], [-0.24, 1.96], [-1.62, 1.95], [-0.96, 1.3], [0.08, 1.72], [-0.44, 1.2], [-1.4, 1.18], [-0.68, 2.08], [0.3, 1.96]],
  clawLight: [1.12, 2.05, -0.6],
  clawGlare: [0.6, 0.09],
  /** 突風に舞う紙の枚数と、落ちる範囲（X・Z） */
  paperCount: 26,
  paperArea: [[-0.75, 1.2], [-1.75, 0.2]],
  /** 影が立ち上がる位置（TV の手前）と、覆いかぶさる位置 */
  shadowFrom: -1.62,
  shadowTo: -0.45,
} as const

export interface Haunting {
  update(atmosphere: Atmosphere, elapsedSeconds: number, camera: Camera): void
}

const clamp = (value: number): number => MathUtils.clamp(value, -1, 1)

/** クリック判定は非表示の物体にも当たるため、不在のあいだは部屋の外へ退かす。 */
function setPresent(object: Object3D, present: boolean): void {
  object.visible = present
  if (!present) object.position.y = -50
}

const ring = (x: number, y: number, z: number, rx: number, rz = rx): Ring => ({ center: [x, y, z], rx, rz })

/** TV から這い出る、首と腕の長い人影。画面の光を背にした輪郭だけで見せる。 */
function createShadowFigure(): Group {
  const figure = new Group()
  const black = new MeshBasicNodeMaterial({ color: 0x000000, fog: false })
  addMesh(
    figure,
    loft([ring(0, -0.5, 0, 0.13), ring(0, 0, 0, 0.12, 0.09), ring(0, 0.32, 0, 0.17, 0.09), ring(0, 0.5, 0, 0.19, 0.08), ring(0, 0.58, 0, 0.06), ring(0.02, 0.72, 0.02, 0.034), ring(0.05, 0.9, 0.06, 0.03)]),
    black,
  )
  const head = addMesh(figure, new SphereGeometry(1, 28, 20), black, [0.075, 0.99, 0.09], [0.2, 0, -0.35])
  head.scale.set(0.085, 0.13, 0.095)
  for (const s of [-1, 1]) {
    addMesh(
      figure,
      loft([ring(s * 0.16, 0.5, 0, 0.045), ring(s * 0.34, 0.42, 0.1, 0.032), ring(s * 0.5, 0.56, 0.24, 0.026), ring(s * 0.52, 0.76, 0.42, 0.02), ring(s * 0.5, 0.83, 0.5, 0.03, 0.018)]),
      black,
    )
    for (let i = 0; i < 4; i++) {
      const x = s * 0.5 + (i - 1.5) * 0.016
      addMesh(figure, loft([ring(x, 0.83, 0.5, 0.008), ring(x + (i - 1.5) * 0.018, 0.92, 0.55, 0.007), ring(x + (i - 1.5) * 0.026, 0.96, 0.64, 0.003)], 0.4, 0, 10), black)
    }
  }
  figure.traverse((part) => {
    part.castShadow = false
    part.receiveShadow = false
  })
  return figure
}

/** 壁を登り、天井を伝って近づいてくる、濡れた素足の跡。暗い壁でも見えるよう、溜まった水の縁が TV の光を返す。 */
function createWetFootprints(): Footprints {
  const { climbAt: [x, from], climbStride: stride, soleLength, creepFrom } = HAUNTING
  const wall = ROOM.backZ + 0.0055
  const steps = [
    ...walk({ from: [x, from, wall], to: [x, from + stride * (ESCALATION.climbSteps - 1), wall], normal: [0, 0, 1], stride, spread: 0.075 }),
    ...walk({ from: [x, ROOM.height - 0.004, creepFrom], to: [x * 0.35, ROOM.height - 0.004, creepFrom + stride * (ESCALATION.creepSteps - 1)], normal: [0, -1, 0], stride, spread: 0.075 }),
  ]
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide })
  const water = texture(createWetSole()).a
  // 縁を一周光らせると、描いた線に見える。水の溜まり方のムラで、所々だけ光らせる
  const pooled = smoothstep(-0.05, 0.5, mx_noise_float(positionWorld.mul(26)))
  const rim = smoothstep(0.7, 1, water).mul(pooled)
  material.colorNode = mix(color(0x030304), color(0x42506a), rim)
  material.opacityNode = water.mul(mx_noise_float(positionWorld.mul(48)).mul(0.28).add(0.72))
  const prints = createFootprints(material, soleLength, steps)
  prints.mesh.renderOrder = 1
  return prints
}

/** ANM-72: 奥の壁紙を、内側から押す手。壁紙の柄は、壁とつながって見える。 */
function createWallHands({ wall }: RoomSurfaces) {
  const object = new Group()
  const hands = HAUNTING.wallHands.map(({ at: [x, y], turn, left }) => {
    const geometry = createPressedHand({ cell: 0.0045, left, turn, scale: 1.16 })
    const [position, tiled] = [geometry.getAttribute('position'), geometry.getAttribute('uv')]
    for (let i = 0; i < position.count; i++) tiled.setXY(i, (x + position.getX(i)) / TILE.wall, (y + position.getY(i)) / TILE.wall)
    const hand = new Mesh(geometry, wall)
    hand.position.set(x, y, ROOM.backZ + HAUNTING.wallHandLift)
    hand.raycast = () => {}
    object.add(hand)
    return hand
  })
  return {
    object,
    /** 壁に広がった染みを、押し出された手の上にも重ねる */
    soak(stain: MeshBasicNodeMaterial) {
      for (const hand of hands) {
        const wet = new Mesh(hand.geometry, stain)
        wet.position.z = 0.0005
        wet.raycast = () => {}
        hand.add(wet)
      }
    },
    update(seconds: number) {
      for (const [i, hand] of hands.entries()) hand.scale.z = pushOf(seconds, i) * HAUNTING.wallHandDepth
    },
  }
}

/** ANM-75: テレビの裏から転がり出て、こちらを見続ける目玉。間を置いて、1つずつ増える。 */
function createRollingEyes() {
  const { eyes: spots, eyeSize: r } = HAUNTING
  const eyes = createEyeballs(spots.length)
  eyes.mesh.castShadow = false
  const [spin, axis] = [new Quaternion(), new Vector3()]
  const [top, behind, edge] = [ROOM.standHeight + r, ROOM.backZ + 0.09, ROOM.backZ + 0.475]
  return {
    mesh: eyes.mesh,
    update(seconds: number, time: number, target: Vector3) {
      const { roll, stare } = TIMELINE.eyeballs
      const { eyesFirst, eyesEvery } = ESCALATION
      for (const [i, { at: [x, z], floor }] of spots.entries()) {
        const late = i >= eyesFirst
        const age = seconds - (late ? (i - eyesFirst + 1) * eyesEvery : roll + i * 0.1)
        if (age < 0) {
          eyes.set(i, [x, top, behind], 0, spin.identity(), target, 0)
          continue
        }
        // 台の上を手前へ転がり、床の分は、縁から落ちて跳ねる
        const start = x * 0.8
        const lip = floor ? edge : z
        const along = 1 - (1 - clamp01(age / 0.7)) ** (floor ? 1 : 2.2)
        const drop = age - 0.7
        const [fallen, sway] = [clamp01(drop / 0.27), 0.0012 * Math.sin(time * 1.3 + i * 2)]
        const away = 1 - (1 - clamp01(drop / 1.15)) ** 2.4
        const bounce = floor && drop > 0.27 ? 0.075 * Math.abs(Math.sin((drop - 0.27) * 13)) * Math.exp((0.27 - drop) * 5.5) : 0
        const floorZ = lip + (z - lip) * away
        const place = floor && drop > 0 ? [start + (x - start) * away, r + (top - r) * (1 - fallen ** 2) + bounce, floorZ] as const : [start + (floor ? 0 : (x - start) * along), top, behind + (lip - behind) * along] as const
        axis.set(1, 0, (start - x) * 0.6).normalize()
        spin.setFromAxisAngle(axis, (place[2] - z) / r + i * 1.3)
        const turned = late ? smooth(2.3, 2.6, age) : smooth(stare, stare + 0.16, seconds)
        eyes.set(i, [place[0] + sway * turned, place[1], place[2]], r, spin, target, turned)
      }
      // 見つめ合った瞬間に、瞳孔が針の先まで縮む
      eyes.commit(1 - smooth(stare, stare + 0.4, seconds) * 0.95 + 0.25 * smooth(8, 20, seconds))
    },
  }
}

/** ANM-76: 玄関の郵便受けから伸び、内側の鍵を探る腕。 */
function createLockArm() {
  const [arm] = createSlotArms(1)
  const [locking, striking] = [HAUNTING.lockPath, HAUNTING.strikePath].map((path) => path.map((at) => new Vector3(...at)))
  const back = new Vector3()
  return {
    object: arm.object,
    update(t: number, time: number) {
      const { reach, touch, unlock, strike, away } = TIMELINE.slotArm
      const grab = smooth(strike, strike + 0.14, t)
      const search = smooth(touch - 0.4, touch, t) * (1 - smooth(unlock - 0.05, unlock, t))
      const path = locking.map((at, i) => {
        const point = at.clone().lerp(striking[i], grab)
        // 指先が、つまみの周りをまさぐる
        if (i >= 3) point.add(new Vector3(Math.sin(time * 9) * 0.012, Math.sin(time * 7.3) * 0.016, 0).multiplyScalar(search))
        return point
      })
      const twist = smooth(unlock - 0.12, unlock, t) * (1 - grab)
      back.set(-0.25 - twist * 0.9, 0.35 + grab, -1 + grab * 0.8).normalize()
      arm.setPose({
        path,
        reach: smooth(reach - 0.25, touch, t) * (1 - smooth(away, away + 0.4, t)),
        back,
        curl: (finger) => (0.4 + 0.3 * search * Math.sin(time * 11 + finger * 1.4) + 0.35 * twist) * (1 - grab) + (0.06 + 0.34 * smooth(strike + 0.2, strike + 0.45, t)) * grab,
        spread: 1 + 1.6 * grab,
      })
    },
  }
}

/** ANM-79: 食べかけの弁当の中で動く、焼けた指。1本だけが、こちらを指す。 */
function createBentoFingers() {
  const { bento: [bx, by, bz], bentoFingers: spots, bentoSunk } = HAUNTING
  const fingers = createFingers(spots.length)
  const long = FINGER.joints.reduce((sum, joint) => sum + joint, 0)
  const [placed, along, side, back, root, aim] = [new Matrix4(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  return {
    object: fingers.object,
    update(seconds: number, time: number, target: Vector3) {
      const { rise, point } = TIMELINE.bentoFingers
      for (const [i, { at: [x, z], lean, scale }] of spots.entries()) {
        const out = smooth(rise + i * 0.13, rise + 0.28 + i * 0.13, seconds)
        const pointing = i === 0 ? smooth(point, point + 0.16, seconds) : 0
        root.set(bx + x, by, bz + z)
        // 縁に掛かった指が、端から順に容器を叩く。指さす1本だけが、ぴたりと止まる
        const tap = Math.max(0, Math.sin(time * 4.2 - i * 0.75)) ** 3 * Math.max(0, Math.sin(time * 0.7 + 1)) ** 0.5
        along.set(lean[0], lean[1] + 0.3 * tap, lean[2]).normalize()
        aim.copy(target).sub(root).normalize()
        along.lerp(aim, pointing).normalize()
        back.set(lean[0] * 0.4, 1, -0.5)
        side.crossVectors(back, along).normalize()
        back.crossVectors(along, side)
        root.addScaledVector(along, -bentoSunk - (1 - out) * long * scale)
        placed.makeBasis(side, back, along).scale(aim.setScalar(out > 0 ? scale : 0)).setPosition(root)
        const curl = 0.66 - 0.3 * tap + 0.05 * Math.sin(time * 1.3 + i * 1.8)
        fingers.set(i, placed, curl * (1 - pointing) + 0.04 * pointing)
      }
      fingers.commit()
    },
  }
}

/** ANM-81: 光るたびに透けて、中に立つ骨の見える左の壁。 */
function createBoneWall() {
  const bones = createWallBones()
  const mesh = new Mesh(new PlaneGeometry(...bones.size), bones.material)
  const [y, z] = HAUNTING.bonesAt
  mesh.position.set(-ROOM.width / 2 + HAUNTING.bonesLift, y, z)
  mesh.rotation.y = Math.PI / 2
  mesh.raycast = () => {}
  return {
    mesh,
    update(age: number): number {
      const { index, level } = xrayFlash(age)
      // 初めは、背を向けた姿からこちらへ向き直る。その後は、光るたびに姿が変わる
      const stance = index < 3 ? index : (index * 2) % 3
      bones.set({ stance, level, drift: index < 3 ? 0 : 0.12 * Math.sin(index * 2.3) })
      return level
    },
  }
}

/** ANM-83: 右のスピーカーの低音の皿が変わった、洗濯機の窓。水の中を、顔が回る。 */
function createSpeakerDrum(library: SurfaceLibrary) {
  const object = new Group()
  const { drumAt, drumScale, drumLit } = HAUNTING
  const load = createDrumLoad(library, drumLit, 0.76)
  load.object.scale.set(...drumScale)
  const metal = new MeshStandardNodeMaterial({ color: 0x8b9092, roughness: 0.3, metalness: 0.5 })
  addMesh(object, turned([[0.095, -0.05], [0.095, 0.002], [0.09, 0.009], [0.073, 0.009], [0.0645, 0.001], [0.0645, -0.006]], 48).rotateX(Math.PI / 2), metal)
  const glass = new MeshStandardNodeMaterial({ color: 0x9fb4c0, roughness: 0.06, transparent: true, opacity: 0.14, depthWrite: false })
  const pane = addMesh(object, new SphereGeometry(0.0655, 36, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.2, 1).rotateX(Math.PI / 2), glass)
  pane.renderOrder = 2
  object.add(load.object)
  object.position.set(...drumAt)
  object.traverse((part) => {
    part.castShadow = false
    part.raycast = () => {}
  })
  return {
    object,
    update(age: number, time: number, target: Vector3) {
      const { fill, stare } = TIMELINE.speakerDrum
      const press = drumStare(age)
      // 顔がこちらを見る間だけ、回るのが止まる
      const turn = time * 0.6
      object.scale.setScalar(smooth(fill - 0.35, fill, age))
      load.set({
        turn: press > 0.98 ? 0 : turn,
        slosh: 1 - 0.8 * press,
        face: {
          press,
          blink: Math.max(1 - 1.4 * smooth(stare - 0.1, stare + 0.05, age), smooth(0.985, 0.998, Math.sin(time * 1.3))),
          gaze: clamp((target.x - drumAt[0]) * -0.5),
          mouth: 0.1 + 0.6 * press * Math.abs(Math.sin(time * 2.9)) ** 1.5,
          tilt: 0.12 + 0.03 * Math.sin(time),
        },
      })
    },
  }
}

/** ANM-80: 自室の曇った窓。「ついた」と書かれ、その下に手のひらの跡が残る。 */
function createOwnFog(): FogGlass {
  const { width, height } = WINDOW
  // 左の半分は、カーテンに隠れる
  const size = 0.18
  const letters = [...'ついた'].map((char, row) => ({ char, size, at: [0.28, 0.05 + row * size * 1.06] as const }))
  const glass = createFogGlass([width, height], { letters, palm: { at: [0.38, 0.755], size: 0.21, turn: 0.1 } }, [...HAUNTING.fogTone], 81)
  glass.mesh.position.set(WINDOW.x, WINDOW.y, ROOM.backZ + 0.012)
  return glass
}

/** ANM-86: ひとりでに閉まるカーテン。裏の、窓との隙間には誰も入れないのに、人の形が押してくる。 */
function createOwnCurtain(surfaces: RoomSurfaces) {
  const { left, size: [w, h], top, drop, scale, tint } = HAUNTING.curtain
  const { map } = surfaces.cloth(tint, true)
  const drape = createDrapedFigure({
    size: [w, h],
    segments: [150, 130],
    drop,
    scale,
    folds: (p) => sin(p.x.mul(58).add(sin(p.y.mul(2.2)).mul(0.7))).mul(p.y.negate().mul(0.007).add(0.012)),
    taut: 0.88,
    tint,
    ...(map && { weave: { map, tile: TILE.cloth, level: 1 } }),
    matte: true,
  })
  drape.mesh.castShadow = false
  return {
    mesh: drape.mesh,
    update(age: number, time: number) {
      const { slide, drawn, press, open, away } = TIMELINE.curtain
      const { curtainRemain } = ESCALATION
      const rest = smooth(away + 0.4, away + 2.4, age)
      const stretch = 0.12 + (1 - 0.12 - (1 - curtainRemain) * rest) * smooth(slide, drawn, age) ** 1.3
      drape.mesh.position.set(left + (w * stretch) / 2, top, ROOM.backZ + 0.084)
      drape.set({
        press: smooth(press, press + 0.8, age) * (1 - 0.3 * rest + 0.06 * Math.sin(time * 1.9)),
        // 全幅では真ん中に、寄った後は、残った布の中に収まる
        at: -0.015 * (1 - rest) + 0.02 * Math.sin(time * 0.31) * rest,
        mouth: smooth(open, open + 0.25, age) * (1 - rest) * (0.8 + 0.2 * Math.sin(time * 5)),
        shade: 0,
        stretch,
      })
    },
  }
}

/** ANM-87: 事故現場の窓から空中へ走ったのと、同じひび。 */
function createOwnCrack() {
  const { crackAt, crackRadius, crackLine } = HAUNTING
  const crack = createAirCrack(createSkyEye(), { radius: crackRadius, seed: 872, line: crackLine })
  crack.object.position.set(...crackAt)
  crack.object.rotation.set(-0.16, 0.38, 0.1, 'YXZ')
  return {
    object: crack.object,
    update(age: number, time: number, brightness: number) {
      const { cracks, fall, eye } = TIMELINE.airCrack
      const { open } = crackPeek(age)
      const lids = smooth(0.985, 0.998, Math.sin(time * 1.3))
      crack.set({
        spread: crackSpread(cracks, age),
        fallen: age - fall,
        span: (eye - fall) * 0.8,
        eye: { open: open * (1 - lids), gaze: [0.02 * Math.sin(time * 0.9), -0.05 + 0.02 * Math.sin(time * 1.7)], pupil: 0.62 - 0.3 * smooth(eye, eye + 0.5, age) },
        level: HAUNTING.crackLevel * brightness,
      })
    },
  }
}

/** ANM-91: 右の壁紙に、内側から付く爪の跡。 */
function createOwnGouges() {
  const random = createRandom(911)
  const swipes = HAUNTING.clawAt.map(([z, y], i): Swipe => ({ at: [z, y], lean: (random() - 0.35) * 0.5 * (i % 2 ? -1 : 1), long: 0.42 + random() * 0.26 }))
  const gouges = createClawGouges(swipes, 912)
  gouges.mesh.position.x = ROOM.width / 2 - 0.004
  gouges.mesh.rotation.y = -Math.PI / 2
  return gouges
}

/** ANM-94: 突風に舞う、部屋の紙。吹くたびに部屋を横切り、収まると床へ落ちる。 */
function createStormPapers() {
  const { paperCount, paperArea: [[x0, x1], [z0, z1]] } = HAUNTING
  const paper = sheet(6, 8, [0.148, 0.21], 1, (u, v) => [(u - 0.5) * 0.148, 0.012 * Math.sin(u * 3) * Math.sin(v * 5), (v - 0.5) * 0.21])
  const mesh = new InstancedMesh(paper, new MeshLambertMaterial({ color: 0xa8a69c, side: DoubleSide }), paperCount)
  mesh.frustumCulled = false
  mesh.castShadow = false
  mesh.raycast = () => {}
  const random = createRandom(985)
  const seeds = Array.from({ length: paperCount }, () => ({ delay: random() * 0.28, high: 0.75 + random() * 1.1, wave: random() * 6, spin: new Vector3(random() * 9 - 4.5, random() * 7 - 3.5, random() * 9 - 4.5) }))
  // i 枚目の、k 度目の突風が収まった後の場所。0 は、窓際の棚の裏
  const rest = (i: number, k: number): Vec3 => {
    if (k === 0) return [1 + (i % 5) * 0.12, 0.3, ROOM.backZ + 0.12]
    const at = createRandom(i * 31 + k * 7)
    return [x0 + (x1 - x0) * at(), 0.006 + i * 0.0004, z0 + (z1 - z0) * at()]
  }
  const [pose, from, to] = [new Object3D(), new Vector3(), new Vector3()]
  return {
    mesh,
    update(age: number) {
      const { index, progress } = stormGust(age)
      for (const [i, { delay, high, wave, spin }] of seeds.entries()) {
        const u = MathUtils.clamp((progress - delay) / (1 - 0.28), 0, 1)
        const flown = smooth(0, 1, u)
        const lift = Math.sin(Math.PI * u) ** 0.7
        pose.position.copy(from.set(...rest(i, index))).lerp(to.set(...rest(i, index + 1)), flown)
        pose.position.x += lift * 0.5 * Math.sin(u * 7 + wave)
        pose.position.y += lift * high * (index === 0 ? 1 : 0.55)
        pose.position.z += lift * 0.35 * Math.sin(u * 5 + wave * 2)
        // 落ちたら、床に寝る
        pose.rotation.set(spin.x * lift, wave + spin.y * u, spin.z * lift)
        pose.scale.setScalar(index === 0 && u === 0 ? 0 : 1)
        pose.updateMatrix()
        mesh.setMatrixAt(i, pose.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}

/** ANM-88: 屋根と天井を突き抜けた針。天井より上に残る分は、天井に隠れる。 */
function createCeilingNeedles() {
  const { needleArea: [[x0, x1], [z0, z1]], needleCount, needleThick, stabAt, stabTo, dropsAt } = HAUNTING
  const random = createRandom(881)
  const material = createRoomSteel([0, 0.95, ROOM.backZ])
  const { pierce, stab, away } = TIMELINE.needleCeiling
  const ceiling = ROOM.height
  const spots = Array.from({ length: needleCount }, (_, i) => {
    const early = i < needleCount * 0.6
    return {
      at: [x0 + (x1 - x0) * random(), z0 + (z1 - z0) * random()] as const,
      lean: [(random() - 0.5) * 0.12, 1, (random() - 0.5) * 0.12] as Vec3,
      out: 0.05 + random() ** 1.6 * 0.2,
      // 初めの針は次々に、残りは、その後の2分ほどをかけて増える
      birth: early ? pierce + (stab - pierce - 0.15) * (i / (needleCount * 0.6)) ** 0.62 : away + 3 + ((i - needleCount * 0.6) / (needleCount * 0.4)) * 120,
    }
  })
  const [hanging, dropped] = [createNeedleMesh(material, needleCount + 1), createNeedleMesh(material, dropsAt.length)]
  const holes = createPuncture(needleCount + 1)
  const matrix = new Matrix4()
  const object = new Group()
  object.add(hanging, dropped, holes)
  for (const mesh of [hanging, dropped, holes]) mesh.castShadow = false
  return {
    object,
    update(age: number) {
      const place = (i: number, x: number, z: number, tip: number, lean: Vec3, shown: boolean): void => {
        setNeedle(hanging, i, { at: [x, shown ? tip : -30, z], lean, long: 1.6 }, needleThick)
        const size = shown ? needleThick * 2.6 : 0
        // 針は傾いているので、穴は天井の高さで合わせる
        const up = (ceiling - tip) / lean[1]
        holes.setMatrixAt(i, matrix.makeScale(size, 1, size).setPosition(x + lean[0] * up, ceiling - 0.002, z + lean[2] * up))
      }
      for (const [i, { at: [x, z], lean, out, birth }] of spots.entries()) place(i, x, z, ceiling - out * smooth(birth, birth + 0.07, age), lean, age > birth)
      // 長い1本が、目の前で止まる。しばらくして、天井の中へ戻っていく
      const reach = clamp01((age - stab) / 0.07) * (1 - smooth(away + 0.2, away + 1.6, age) * 0.86)
      place(needleCount, stabAt[0], stabAt[1], ceiling - (ceiling - stabTo) * reach, [0.02, 1, -0.03], age > stab)
      hanging.instanceMatrix.needsUpdate = true
      holes.instanceMatrix.needsUpdate = true
      const { count, since } = needleDrop(age)
      for (const [i, [x, y, z]] of dropsAt.entries()) {
        const fall = i === count - 1 ? Math.max(ceiling - y - 4.9 * since ** 2, 0) : 0
        const quiver = i === count - 1 && fall === 0 ? 0.05 * Math.exp(-since * 2.4) * Math.sin(since * 60) : 0
        setNeedle(dropped, i, { at: [x, i < count ? y - 0.02 + fall : -30, z], lean: [0.08 * Math.sin(i * 2.3) + quiver, 1, 0.08 * Math.cos(i * 1.7)], long: 0.3 }, needleThick)
      }
      dropped.instanceMatrix.needsUpdate = true
    },
  }
}

/** at の時刻ごとに1段ずつ広がる、ひびの進み（0〜1） */
function crackLevel(at: readonly number[], t: number): number {
  return at.reduce((sum, start) => sum + smooth(start, start + 0.09, t), 0) / at.length
}

/**
 * 床に広がる黒い水溜まり。水面に TV の画面が映り、水滴が落ちるたびに波紋で揺れる。
 * pool は広がり（0〜1）、ripple は水滴が落ちてからの秒数、lit は TV が映っているか
 */
function createPuddle(screen: Mesh<PlaneGeometry>, picture: Texture) {
  const noiseAt = createNoiseVolume()
  const [pool, ripple, lit] = [uniform(0), uniform(0), uniform(1)]
  const [leakX, leakZ] = HAUNTING.leakAt
  const at = uv()
  const wave = noiseAt(vec3(at.x.mul(4), at.y.mul(3), 9), 4).mul(0.17)
  /** 縁からの深さ。内側が正 */
  const depth = pool.sub(at.sub(0.5).length().mul(2).add(wave))
  const away = positionWorld.xz.sub(vec2(leakX, leakZ))
  const far = away.length().max(0.001)
  const outward = away.div(far)
  // 表面張力で丸く盛り上がった縁と、中心から広がる波紋と、わずかな揺らぎ
  const brim = exp(depth.sub(0.02).div(0.035).pow(2).negate()).mul(0.55)
  const front = ripple.mul(0.55)
  const ring = cos(far.sub(front).mul(95)).mul(exp(far.sub(front).abs().mul(-13))).mul(exp(ripple.mul(-1.7))).mul(0.16)
  const swell = noiseAt(vec3(positionWorld.xz.mul(5), ripple.mul(0.4)), 2).mul(0.03)
  const tilt = outward.mul(brim.add(ring)).add(swell)
  const normal = vec3(tilt.x, 1, tilt.y).normalize()
  const sight = positionWorld.sub(cameraPosition).normalize()
  const bounced = reflect(sight, normal)
  const { width, height } = screen.geometry.parameters
  const { x, y, z } = screen.position
  const hit = positionWorld.add(bounced.mul(positionWorld.z.sub(z).div(bounced.z.min(-0.05).negate())))
  const seen = vec2(hit.x.sub(x).div(width).add(0.5), hit.y.sub(y).div(height).add(0.5))
  const within = smoothstep(0.52, 0.48, seen.x.sub(0.5).abs()).mul(smoothstep(0.52, 0.48, seen.y.sub(0.5).abs()))
  const mirrored = texture(picture, vec2(seen.x, seen.y.oneMinus()).clamp(0, 1)).level(float(2.4)).rgb
  const fresnel = sight.dot(normal).negate().clamp(0, 1).oneMinus().pow(4).mul(0.9).add(0.07)
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  material.colorNode = mirrored.mul(within).mul(fresnel).mul(lit).add(color(0x020203))
  // 水の外側では、床が湿って暗くなる
  const wet = smoothstep(0, 0.035, depth).mul(0.95)
  material.opacityNode = max(wet, smoothstep(-0.13, 0.02, depth).mul(0.5)).mul(smoothstep(0, 0.1, pool))
  const mesh = new Mesh(new PlaneGeometry(...HAUNTING.puddleSize), material)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(leakX, 0.004, leakZ)
  mesh.raycast = () => {}
  return { mesh, pool, ripple, lit }
}

/** 自室に現れる怪異と、侵食で壁に広がる染み。surfaces は部屋の材質、screen と picture は TV の画面とその映像。 */
export function createHaunting(
  scene: Scene,
  library: SurfaceLibrary,
  createZombie: ZombieFactory,
  surfaces: RoomSurfaces,
  screen: Mesh<PlaneGeometry>,
  picture: Texture,
): Haunting {
  const intruder = createZombie(library)
  const cabbageHead = createCabbageHead(library)
  cabbageHead.object.traverse((part) => (part.castShadow = false))
  scene.add(cabbageHead.object)
  // ANM-69 と同じ、血の気のない顔
  const shelfFace = createBuriedHead(library, SHELF_PALLOR)
  shelfFace.object.traverse((part) => {
    part.castShadow = false
    part.raycast = () => {}
  })
  scene.add(shelfFace.object)
  const footprints = createWetFootprints()
  scene.add(footprints.mesh)
  const wallHands = createWallHands(surfaces)
  scene.add(wallHands.object)
  const rollingEyes = createRollingEyes()
  const lockArm = createLockArm()
  scene.add(rollingEyes.mesh, lockArm.object)
  const bentoFingers = createBentoFingers()
  const ownFog = createOwnFog()
  const boneWall = createBoneWall()
  const speakerDrum = createSpeakerDrum(library)
  scene.add(bentoFingers.object, ownFog.mesh, boneWall.mesh, speakerDrum.object)
  // 普段は消えている、玄関脇のインターホン
  const intercom = createIntercom()
  intercom.object.position.set(HAUNTING.intercomAt[0], HAUNTING.intercomAt[1], ROOM.frontZ)
  intercom.object.rotation.y = Math.PI
  intercom.object.traverse((part) => {
    part.castShadow = false
    part.raycast = () => {}
  })
  const ownCurtain = createOwnCurtain(surfaces)
  scene.add(intercom.object, ownCurtain.mesh)
  const ownCrack = createOwnCrack()
  const ceilingNeedles = createCeilingNeedles()
  const ownGouges = createOwnGouges()
  scene.add(ownCrack.object, ceilingNeedles.object, ownGouges.mesh)
  const papers = createStormPapers()
  const [postcards, wallShadows] = [createPostcards(), createWallShadows()]
  scene.add(papers.mesh, postcards.mesh, wallShadows.object)
  // 玄関から入ってくる男。外部モデルが無いときは、窓の侵入者が代わりに入ってくる
  const doorIntruder = createDoorIntruder()
  // 画面を覆うほど迫るため、背後の部屋を計算せずに済むよう先に描く
  for (const figure of [intruder.object, doorIntruder?.object]) {
    figure?.traverse((part) => {
      part.renderOrder = -1
    })
  }
  if (doorIntruder) scene.add(doorIntruder.object)
  const windowBreak = createWindowBreak()
  scene.add(windowBreak.object)
  /** ANM-39 で、玄関先の人が抱えている花。流れる日にだけ作る */
  let flowers: Group | null = null
  const shadow = createShadowFigure()
  const glare = new PointLight(HAUNTING.glareColor, 0, 3.5, 2)
  // ANM-07 で振り向いた人物と同じ姿。玄関の影と、窓に張り付く人物を兼ねる
  const visitor = createPedestrian(library, TURNING_PEDESTRIAN)
  // ANM-10 と同じ、造作のない白い人影
  const pale = createFacelessFigure(library)
  scene.add(intruder.object, shadow, glare, visitor.object, pale.object)
  const fatalScenes = createFatalScenes(scene, library, glare, surfaces, windowBreak, screen, picture)

  const face = new Vector3()
  const bite = new Vector3()

  /** 窓を破って転がり込み、立ち上がって飛びかかるまで。t は侵入が始まってからの秒数。 */
  const updateBreakIn = (t: number, time: number, brightness: number, camera: Camera): void => {
    const line = TIMELINE.windowIntruder
    const { object } = intruder
    const { tumble, standAt, tumbleTurns } = HAUNTING
    const broken = t >= line.shatter
    // 叩くたびにひびが伸びるが、破られるまでは広がりきらない
    windowBreak.update(crackLevel(line.bangs, t) * 0.7, broken ? t - line.shatter : null, brightness)

    const rise = smooth(line.rise, line.stand, t)
    const aware = smooth(line.aware, line.aware + 0.22, t)
    const leap = smooth(0, HAUNTING.lungeSeconds, t - line.lunge)
    if (!broken) {
      // 窓の外に立ち、体ごとガラスへぶつかる
      const hit = Math.max(0, ...line.bangs.map((at) => (t >= at ? Math.exp((at - t) * 9) : 0)))
      object.position.set(WINDOW.x - 0.04, 0.35, ROOM.backZ - 0.75 + hit * 0.22)
      object.rotation.set(0, -0.3, 0)
      intruder.setPose({ seconds: t, roll: 0, rise: 1, aware: 1, leap: 0, lookAt: camera.position })
      return
    }

    // 転がる勢いは次第に弱まる
    const travel = 1 - (1 - clamp01((t - line.shatter) / (line.settle - line.shatter))) ** 1.8
    const curve = (i: 0 | 1): number =>
      (1 - travel) ** 2 * tumble.from[i] + 2 * (1 - travel) * travel * tumble.via[i] + travel ** 2 * tumble.to[i]
    const creep = smooth(line.rise + 0.4, line.stand, t)
    const x = curve(0) + (standAt[0] - tumble.to[0]) * creep
    const z = curve(1) + (standAt[1] - tumble.to[1]) * creep
    const fall = clamp01((t - line.shatter) / (line.land - line.shatter))
    object.position.set(x, (1 - fall ** 2) * 0.95, z)
    const toPlayer = Math.atan2(camera.position.x - x, camera.position.z - z)
    object.rotation.set(0, toPlayer, 0)

    // 目が合うと痙攣が止まり、飛びかかるとまた激しく動く
    const seconds = (Math.min(t, line.aware) - line.shatter) * 0.6 + Math.max(t - line.aware, 0) * 0.1
    intruder.setPose({ seconds, roll: travel * tumbleTurns * Math.PI * 2, rise, aware, leap, lookAt: camera.position })
    if (leap > 0) {
      // 顔が画面の中央へ来る位置まで、体ごと持っていく
      const jitter = leap * 0.008
      bite
        .set(Math.sin(time * 47) * jitter, Math.sin(time * 59) * jitter, -HAUNTING.biteDistance)
        .applyQuaternion(camera.quaternion)
        .add(camera.position)
      object.position.addScaledVector(bite.sub(intruder.getFace(face)), leap)
    }
  }

  /** 窓の外に立ち、ガラスに両手と顔を押し付けるまで。 */
  const updatePeeper = (t: number, time: number): void => {
    const line = TIMELINE.windowPeeper
    const present = t >= line.appear
    setPresent(visitor.object, present)
    if (!present) return
    const press = smooth(line.press, line.press + 0.5, t)
    const { peeperFrom, peeperTo, peeperX, peeperY } = HAUNTING
    const knock = Math.max(0, ...line.knocks.map((at) => (t >= at ? Math.exp((at - t) * 12) : 0)))
    visitor.object.position.set(peeperX, peeperY, peeperFrom + (peeperTo - peeperFrom) * press)
    visitor.object.rotation.set(0, -0.1, 0)
    // 肩をすぼめ、窓の開口に収める
    visitor.object.scale.x = 0.78
    visitor.setWalk(0)
    visitor.press(0.92 + knock * 0.08)
    const open = smooth(line.press + 0.6, line.blackout - 0.2, t)
    visitor.turnHead(-0.1)
    visitor.head.group.rotation.z = -0.35 * press + Math.sin(time * 31) * 0.02 * open
    visitor.head.setExpression({ blink: 0, mouth: 0, warp: open, gaze: 0 })
  }

  /** 暗がりから浮かんだ白い顔がガラスに張り付き、割って入ってくるまで。 */
  const updatePaleFace = (t: number, time: number, brightness: number): void => {
    const line = TIMELINE.windowFace
    const { paleAt, paleFrom, paleTo, paleInside, paleGlare } = HAUNTING
    const enter = smooth(line.shatter, line.blackout, t)
    setPresent(pale.object, t >= line.appear)
    if (t >= line.appear) {
      const near = smooth(line.appear, line.press, t)
      const crack = Math.max(0, ...line.cracks.map((at) => (t >= at ? Math.exp((at - t) * 10) : 0)))
      pale.object.position.set(paleAt[0], paleAt[1], paleFrom + (paleTo - paleFrom) * near - crack * 0.05 + (paleInside - paleTo) * enter)
      pale.object.rotation.z = Math.sin(time * 0.9) * 0.012 * near
      pale.setReach(t >= line.shatter)
      // ガラスに触れると潰れ、叩くたびに目と口が窪んでいく
      pale.setFace(smooth(line.press, line.shatter, t), smooth(line.press - 0.2, line.press, t) * (1 - enter))
    }
    windowBreak.update(crackLevel(line.cracks, t), t >= line.shatter ? t - line.shatter : null, brightness)
    // 顔の高さから照らし、体は暗がりに沈める
    glare.intensity = paleGlare * smooth(line.appear, line.press, t)
    glare.position.set(WINDOW.x - 0.1, WINDOW.y + 0.3, ROOM.backZ + 0.3 + enter * 0.75)
  }

  // TV の裏の壁から滲み出し、下へ垂れる黒い染み
  const noiseAt = createNoiseVolume()
  const spread = uniform(0)
  // 壁の上の位置（0〜1）。壁から浮いた手にも、同じ染みがつながる
  const at = positionWorld.xy.div(vec2(ROOM.width, ROOM.height)).add(vec2(0.5, 0))
  // 所々の細い筋だけ、模様を下へずらして、垂れた跡にする
  const run = smoothstep(0.12, 0.62, noiseAt(vec3(at.x.mul(38), at.y.mul(0.5), 7), 2)).mul(spread.mul(0.17).add(0.03))
  const blot = noiseAt(vec3(at.x.mul(5), at.y.add(run).mul(1.6), 3), 5).mul(0.5).add(0.5)
  const cover = blot.add(at.sub(0.5).length().mul(0.55))
  const stainMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const threshold = float(1.15).sub(spread.mul(1.05))
  // 液の溜まった所は黒く、その先は壁紙が湿って薄く透ける
  const soaked = smoothstep(threshold, threshold.add(0.045), cover)
  const damp = smoothstep(threshold.sub(0.075), threshold.add(0.02), cover)
  stainMaterial.colorNode = mix(color(0x0b0605), color(0x030202), soaked)
  // 窓の開口部には染みを広げない
  const fromWindow = at.mul(vec2(ROOM.width, ROOM.height)).sub(vec2(WINDOW.x + ROOM.width / 2, WINDOW.y)).abs()
  const onWall = max(step(WINDOW.width / 2, fromWindow.x), step(WINDOW.height / 2, fromWindow.y))
  stainMaterial.opacityNode = max(damp.mul(0.5), soaked.mul(blot.mul(0.12).add(0.86))).mul(onWall)
  const stain = new Mesh(new PlaneGeometry(ROOM.width, ROOM.height), stainMaterial)
  stain.position.set(0, ROOM.height / 2, ROOM.backZ + 0.005)
  scene.add(stain)
  wallHands.soak(stainMaterial)

  // 天井から落ちる水滴と、床に広がる黒い水溜まり。TV へのクリックは遮らない
  const [leakX, leakZ] = HAUNTING.leakAt
  const puddle = createPuddle(screen, picture)
  const [dropShape, dropSurface] = [createDropGeometry(), createDropMaterial(0.6)]
  const drop = new Mesh(dropShape, dropSurface)
  const splash = new InstancedMesh(dropShape, dropSurface, HAUNTING.splash)
  for (const mesh of [drop, splash]) {
    // 天井の水滴は準備の画角に入らないので、画角の外でも描いて、シェーダーを先に作らせる
    mesh.frustumCulled = false
    mesh.raycast = () => {}
  }
  scene.add(puddle.mesh, drop, splash)
  const placed = new Matrix4()

  /** t は水滴の1巡の中の秒数。落ちて、水面で跳ね、波紋が広がる */
  const updateLeak = (leak: number, t: number, lit: boolean): void => {
    const { dripEvery, dripFall } = ESCALATION
    puddle.mesh.visible = leak > 0
    puddle.pool.value = leak * 0.8
    puddle.ripple.value = t < dripFall ? t + dripEvery - dripFall : t - dripFall
    puddle.lit.value = lit ? 1 : 0
    const falling = t / dripFall
    drop.visible = leak > 0 && falling < 1
    drop.position.set(leakX, ROOM.height * (1 - falling ** 2), leakZ)
    drop.scale.set(0.0062, 0.0062 * (1 + falling * 2.2), 0.0062)
    const age = t - dripFall
    // 跳ねていない間は、消さずに大きさを 0 にする。初めて跳ねる瞬間に止まらないよう、準備の撮影に含めるため
    splash.visible = leak > 0
    if (!splash.visible) return
    const leaping = age >= 0 && age < HAUNTING.splashSeconds
    for (let i = 0; i < HAUNTING.splash; i++) {
      const turn = (i / HAUNTING.splash) * Math.PI * 2 + (i % 3) * 0.2
      const speed = 0.28 + ((i * 0.37) % 1) * 0.2
      const height = (0.95 + ((i * 0.61) % 1) * 0.6) * age - 4.9 * age ** 2
      const size = !leaping || height < 0 ? 0 : 0.0021 + ((i * 0.53) % 1) * 0.0016
      placed.makeScale(size, size, size).setPosition(leakX + Math.cos(turn) * speed * age, 0.006 + height, leakZ + Math.sin(turn) * speed * age)
      splash.setMatrixAt(i, placed)
    }
    splash.instanceMatrix.needsUpdate = true
  }

  return {
    update(atmosphere, elapsedSeconds, camera) {
      updateLeak(atmosphere.leak, elapsedSeconds % ESCALATION.dripEvery, atmosphere.crash === null)

      spread.value = atmosphere.stain
      stain.visible = atmosphere.stain > 0 && atmosphere.crash === null
      glare.color.set(HAUNTING.glareColor)

      const approach = atmosphere.intruder
      const { breakIn, peeper, paleFace } = atmosphere
      setPresent(intruder.object, (approach !== null && !doorIntruder) || breakIn !== null)
      if (doorIntruder) setPresent(doorIntruder.object, approach !== null)
      if (breakIn === null) {
        windowBreak.update(0, null, 1)
        glare.intensity = approach === null ? 0 : HAUNTING.glareIntensity
        glare.position.set(-0.35, 0.95, -0.1)
      } else {
        updateBreakIn(breakIn, elapsedSeconds, Math.min(atmosphere.ambient, 1), camera)
        const { aware, lunge, shatter } = TIMELINE.windowIntruder
        const { riseGlare, awareGlare, lungeGlare, windowGlare } = HAUNTING
        glare.intensity =
          breakIn < shatter
            ? windowGlare
            : riseGlare + (awareGlare - riseGlare) * smooth(aware, aware + 0.25, breakIn) + (lungeGlare - awareGlare) * smooth(lunge, lunge + 0.1, breakIn)
        // 立ってからは顔を下から照らし、目の窪みを際立たせる
        if (breakIn < shatter) glare.position.set(WINDOW.x - 0.15, WINDOW.y, ROOM.backZ + 0.25)
        else glare.position.set(0, -0.22, -0.02).applyQuaternion(camera.quaternion).add(camera.position)
      }
      if (approach !== null) {
        const { intruderFrom, intruderTo, stepsPerSecond } = HAUNTING
        const { object } = doorIntruder ?? intruder
        object.rotation.set(0, Math.PI, 0)
        object.position.set(DOOR.x - approach * 0.3, 0, intruderFrom + (intruderTo - intruderFrom) * approach)
        const { intruderWalk } = ESCALATION
        doorIntruder?.setPose({
          walked: Math.min(approach, intruderWalk) * (intruderFrom - intruderTo),
          lunge: clamp01((approach - intruderWalk) / (1 - intruderWalk)),
          seconds: elapsedSeconds,
        })
        if (!doorIntruder) intruder.setWalk(elapsedSeconds * stepsPerSecond)
      }

      if (peeper !== null) {
        updatePeeper(peeper, elapsedSeconds)
        glare.intensity = peeper < TIMELINE.windowPeeper.appear ? 0 : HAUNTING.peeperGlare
        glare.position.set(WINDOW.x - 0.1, WINDOW.y - 0.28, ROOM.backZ + 0.3)
      } else {
        const { mourner } = atmosphere
        if (mourner && !flowers) {
          flowers = createBouquet()
          flowers.scale.setScalar(1.35)
          flowers.rotation.set(-0.3, Math.PI, 0.1)
          scene.add(flowers)
        }
        flowers?.position.set(HAUNTING.visitorAt[0] + 0.02, mourner ? 1.0 : -50, HAUNTING.visitorAt[1] - 0.02)
        if (flowers) flowers.visible = mourner
        setPresent(visitor.object, atmosphere.visitor || mourner)
        if (atmosphere.visitor || mourner) {
          const [x, z] = HAUNTING.visitorAt
          // 花がドアに触れないよう、一歩下がって立つ
          visitor.object.position.set(x, 0, mourner ? z + 0.26 : z)
          visitor.object.rotation.set(0, Math.PI, 0)
          visitor.object.scale.x = 1
          visitor.stand()
          visitor.turnHead(0)
          visitor.head.group.rotation.z = mourner ? 0.16 : 0
          visitor.head.setExpression({ blink: 0, mouth: 0, warp: 0, gaze: 0 })
        }
      }

      const { cabbage } = atmosphere
      const served = cabbage !== null && atmosphere.crash === null
      setPresent(cabbageHead.object, served)
      if (served) {
        const [x, y, z] = HAUNTING.cabbageAt
        const { open } = TIMELINE.cabbage
        cabbageHead.object.position.set(x, y, z)
        // 顔も目も、いつもこちらを向いている
        cabbageHead.object.rotation.y = Math.atan2(camera.position.x - x, camera.position.z - z)
        const shut = smooth(0.985, 0.997, Math.sin(cabbage * 1.3 + 1.2))
        if (breakIn === null && approach === null) {
          const [seen, left] = HAUNTING.cabbageGlare
          glare.intensity = left + (seen - left) * smooth(0.5, 1.2, cabbage) * (1 - smooth(TIMELINE.cabbage.away, TIMELINE.cabbage.away + 1, cabbage))
          glare.position.set(x + 0.75, y + 0.35, z + 0.7)
        }
        cabbageHead.setPose({ planted: false, tilt: HAUNTING.cabbageTilt, lift: 0, blink: Math.max(1 - 1.35 * smooth(open, open + 0.18, cabbage), shut), gaze: 0, gazeY: 0.7, mouth: 0 })
      }

      const { shelfFace: shelved } = atmosphere
      const lurking = shelved !== null && atmosphere.crash === null
      setPresent(shelfFace.object, lurking)
      if (lurking) {
        const [x, y, z] = HAUNTING.shelfAt
        const { open, away } = TIMELINE.shelfFace
        const [side, rise] = [Math.atan2(camera.position.x - x, camera.position.z - z), Math.atan2(camera.position.y - y - 0.15, camera.position.z - z)]
        shelfFace.object.position.set(x, y, z)
        shelfFace.object.rotation.set(-0.12, side * 0.6, 0.16)
        const shut = smooth(0.988, 0.998, Math.sin(shelved * 0.83 + 0.6))
        shelfFace.setPose({ blink: Math.max(1 - 1.5 * smooth(open, open + 0.15, shelved), shut), gaze: clamp(side * 2), gazeY: clamp(rise * 1.6), mouth: 0 })
        if (breakIn === null && approach === null) {
          const [seen, left] = HAUNTING.shelfGlare
          glare.intensity = left + (seen - left) * smooth(0.6, 1.4, shelved) * (1 - smooth(away, away + 1, shelved))
          glare.position.set(x + 0.2, y + 0.24, z + 0.62)
        }
      }
      footprints.mesh.visible = atmosphere.footprints !== null && atmosphere.crash === null
      if (atmosphere.footprints !== null) footprints.setCount(footprintCount(atmosphere.footprints))
      // 壁が壊れる間と、壁の幻覚が覆う間は、壁紙ごと差し替わっている
      wallHands.object.visible = atmosphere.wallHands !== null && atmosphere.crash === null && atmosphere.staged?.ending !== 'wallEyes'
      if (atmosphere.wallHands !== null) {
        const { push, away } = TIMELINE.wallHands
        wallHands.update(atmosphere.wallHands - push)
        // 灯は1つしかないので、枕元や棚の顔が既に照らされていれば、譲る
        const watching = smooth(push, push + 0.8, atmosphere.wallHands) * (1 - smooth(away, away + 1, atmosphere.wallHands))
        if (wallHands.object.visible && breakIn === null && approach === null && (watching > 0 || glare.intensity === 0)) {
          const [seen, left] = HAUNTING.wallHandGlare
          glare.intensity = left + (seen - left) * watching
          glare.position.set(...HAUNTING.wallHandLight)
        }
      }

      rollingEyes.mesh.visible = atmosphere.eyeballs !== null && atmosphere.crash === null
      if (atmosphere.eyeballs !== null) {
        const { look, away } = TIMELINE.eyeballs
        rollingEyes.update(atmosphere.eyeballs, elapsedSeconds, camera.position)
        const watching = smooth(look, look + 0.5, atmosphere.eyeballs) * (1 - smooth(away, away + 1, atmosphere.eyeballs))
        if (rollingEyes.mesh.visible && breakIn === null && approach === null && (watching > 0 || glare.intensity === 0)) {
          const [seen, left] = HAUNTING.eyeGlare
          glare.intensity = left + (seen - left) * watching
          glare.position.set(...HAUNTING.eyeLight)
        }
      }
      lockArm.object.visible = atmosphere.slotArm !== null
      if (atmosphere.slotArm !== null) lockArm.update(atmosphere.slotArm, elapsedSeconds)

      // 物が飛び散った後は、弁当も元の場所にない
      const { bentoFingers: stirred, foggedWindow: fogged } = atmosphere
      bentoFingers.object.visible = stirred !== null && isServed(atmosphere) && atmosphere.wreck === null && atmosphere.crash === null
      if (stirred !== null && bentoFingers.object.visible) {
        const { look, away } = TIMELINE.bentoFingers
        bentoFingers.update(stirred, elapsedSeconds, camera.position)
        const watching = smooth(look, look + 0.5, stirred) * (1 - smooth(away, away + 1, stirred))
        if (breakIn === null && approach === null && (watching > 0 || glare.intensity === 0)) {
          const [seen, left] = HAUNTING.bentoGlare
          glare.intensity = left + (seen - left) * watching
          glare.position.set(...HAUNTING.bentoLight)
        }
      }
      // 窓に何かが現れる結末では、曇りを消して、そちらを見せる
      const windowTaken = breakIn !== null || peeper !== null || paleFace !== null || atmosphere.crash !== null || atmosphere.staged?.ending === 'skyEye' || atmosphere.staged?.ending === 'airRaid'
      ownFog.mesh.visible = fogged !== null && !windowTaken
      if (fogged !== null) {
        const { breath, write, written, slam } = TIMELINE.foggedWindow
        const drawn = 0.74 * clamp01((fogged - write) / (written - write))
        ownFog.set(smooth(breath, breath + 1.1, fogged), fogged < slam ? drawn : 0.8 + 0.2 * clamp01((fogged - slam) / 7))
      }

      // 壁の幻覚は、左の壁も覆う
      const { xrayWall, speakerDrum: drummed } = atmosphere
      boneWall.mesh.visible = xrayWall !== null && atmosphere.staged?.ending !== 'wallEyes'
      if (xrayWall !== null) {
        const level = boneWall.update(xrayWall)
        if (boneWall.mesh.visible && level > 0 && breakIn === null && approach === null && atmosphere.staged === null) {
          const [y, z] = HAUNTING.bonesAt
          glare.intensity = Math.max(glare.intensity * (1 - level), HAUNTING.bonesGlare * level)
          glare.position.set(-ROOM.width / 2 + 0.45, y + 0.2, z)
        }
      }
      speakerDrum.object.visible = drummed !== null && atmosphere.crash === null
      if (drummed !== null) {
        const { look, away } = TIMELINE.speakerDrum
        speakerDrum.update(drummed, elapsedSeconds, camera.position)
        const watching = smooth(look, look + 0.5, drummed) * (1 - smooth(away, away + 1, drummed))
        if (speakerDrum.object.visible && breakIn === null && approach === null && (watching > 0 || glare.intensity === 0)) {
          const [seen, left] = HAUNTING.drumGlare
          const [x, y, z] = HAUNTING.drumAt
          glare.intensity = left + (seen - left) * watching
          glare.position.set(x - 0.15, y + 0.25, z + 0.5)
        }
      }

      const { intercom: ringing, curtain: drawnSince } = atmosphere
      // 曇った窓が後から現れたときは、そちらを見せる
      ownCurtain.mesh.visible = drawnSince !== null && !windowTaken && (fogged === null || drawnSince < fogged)
      if (drawnSince !== null) {
        const { look, away } = TIMELINE.curtain
        ownCurtain.update(drawnSince, elapsedSeconds)
        const watching = smooth(look, look + 0.5, drawnSince) * (1 - smooth(away, away + 1, drawnSince))
        if (ownCurtain.mesh.visible && approach === null && (watching > 0 || glare.intensity === 0)) {
          const [seen, left] = HAUNTING.curtainGlare
          glare.intensity = left + (seen - left) * watching
          glare.position.set(WINDOW.x - 0.42, 1.35, ROOM.backZ + 0.42)
        }
      }
      const { airCrack: cracked, needleCeiling: pierced, clawWall: clawed } = atmosphere
      papers.mesh.visible = atmosphere.stormRoom !== null
      if (atmosphere.stormRoom !== null) papers.update(atmosphere.stormRoom)
      const { postcards: posted, wallShadows: shaded } = atmosphere
      postcards.mesh.visible = posted !== null
      if (posted !== null) postcards.update(posted, atmosphere.wreck === null)
      // 壁が差し替わる結末では、影も消える
      wallShadows.object.visible = shaded !== null && atmosphere.crash === null && atmosphere.staged === null
      if (shaded !== null) wallShadows.update(shaded, atmosphere.lamp, elapsedSeconds)
      ownGouges.mesh.visible = clawed !== null && atmosphere.staged?.ending !== 'wallEyes'
      if (clawed !== null) {
        ownGouges.setDrawn(clawStrokes(clawed))
        const { look, away } = TIMELINE.clawWall
        const watching = smooth(look, look + 0.5, clawed) * (1 - smooth(away, away + 0.7, clawed))
        if (breakIn === null && approach === null && (watching > 0 || glare.intensity === 0)) {
          const [seen, left] = HAUNTING.clawGlare
          glare.intensity = left + (seen - left) * watching
          glare.position.set(...HAUNTING.clawLight)
        }
      }
      // 目の前を覆う結末の間は、空中に残さない
      ownCrack.object.visible = cracked !== null && atmosphere.crash === null && atmosphere.staged === null
      if (cracked !== null) ownCrack.update(cracked, elapsedSeconds, Math.min(atmosphere.ambient, 1))
      // 天井から何かが下りてくる結末と、壁の幻覚では、そちらを見せる
      ceilingNeedles.object.visible = pierced !== null && atmosphere.crash === null && atmosphere.staged === null
      if (pierced !== null) ceilingNeedles.update(pierced)
      if (ringing === null) intercom.set({ lit: 0, near: null, mouth: 0, eyes: 0, noise: 0, seconds: 0 })
      else {
        const { lit, steps, open, away } = TIMELINE.intercom
        const { index, since } = intercomCall(ringing)
        const first = index === 0
        const passed = first ? steps.filter((at) => ringing >= at).length : 3
        const jitter = first ? Math.max(...steps.map((at) => Math.exp(-(((ringing - at) / 0.09) ** 2)))) : 0.25 * smooth(0.97, 1, Math.sin(elapsedSeconds * 9))
        const on = first ? smooth(lit, lit + 0.12, ringing) * (1 - smooth(away + 1.4, away + 1.6, ringing)) : smooth(0.2, 0.32, since) * (1 - smooth(ESCALATION.intercomLit, ESCALATION.intercomLit + 0.15, since))
        intercom.set({
          lit: on * (jitter > 0.85 ? 0.3 : 1),
          near: [0.28, 0.6, 0.84, 1][passed],
          mouth: (first ? smooth(open, open + 0.4, ringing) : 0.35) * (0.8 + 0.2 * Math.sin(elapsedSeconds * 8)),
          eyes: 0.95 - 0.95 * smooth(0.985, 0.998, Math.sin(elapsedSeconds * 1.7)),
          noise: 0.1 + 0.9 * jitter,
          seconds: elapsedSeconds,
        })
      }

      if (paleFace === null) setPresent(pale.object, false)
      else updatePaleFace(paleFace, elapsedSeconds, Math.min(atmosphere.ambient * 2, 1))

      if (atmosphere.doorLight > 0) {
        glare.intensity = HAUNTING.doorGlare * atmosphere.doorLight
        glare.position.set(DOOR.x - 0.7, 1.5, ROOM.frontZ - 0.9)
      }

      const growth = atmosphere.shadow
      setPresent(shadow, growth !== null)
      if (growth !== null) {
        const { shadowFrom, shadowTo } = HAUNTING
        shadow.position.set(Math.sin(elapsedSeconds * 1.7) * 0.02, 0.2 + growth * 0.42, shadowFrom + (shadowTo - shadowFrom) * growth ** 2)
        shadow.scale.set(0.7 + growth * 0.5, 0.25 + growth * 0.85, 0.6 + growth * 0.4)
        shadow.rotation.z = Math.sin(elapsedSeconds * 2.9) * 0.03
      }
      fatalScenes.update(atmosphere, elapsedSeconds, camera)
    },
  }
}
