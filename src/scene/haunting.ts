import {
  type Camera,
  DoubleSide,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  PlaneGeometry,
  PointLight,
  type Scene,
  SphereGeometry,
  type Texture,
  Vector3,
} from 'three/webgpu'
import { cameraPosition, color, cos, exp, float, max, mix, mx_noise_float, positionWorld, reflect, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { type Atmosphere, ESCALATION, footprintCount, TIMELINE } from '../anomaly/escalation.ts'
import { addMesh, clamp01, loft, type Ring, smooth, type SurfaceLibrary } from '../broadcast/kit.ts'
import { createBuriedHead, createDoorIntruder, SHELF_PALLOR } from '../broadcast/models/characters.ts'
import { createCabbageHead } from '../broadcast/models/farm.ts'
import { createFootprints, createWetSole, type Footprints, walk } from '../broadcast/models/footprints.ts'
import { createDropGeometry, createDropMaterial } from '../broadcast/models/phenomena.ts'
import { createFacelessFigure, createPedestrian, TURNING_PEDESTRIAN } from '../broadcast/models/people.ts'
import type { ZombieFactory } from '../broadcast/models/zombie.ts'
import { createFatalScenes } from './fatalScenes.ts'
import { createNoiseVolume } from './noiseVolume.ts'
import { DOOR, ROOM, WINDOW } from './room.ts'
import type { RoomSurfaces } from './roomSurfaces.ts'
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
  const shadow = createShadowFigure()
  const glare = new PointLight(HAUNTING.glareColor, 0, 3.5, 2)
  // ANM-07 で振り向いた人物と同じ姿。玄関の影と、窓に張り付く人物を兼ねる
  const visitor = createPedestrian(library, TURNING_PEDESTRIAN)
  // ANM-10 と同じ、造作のない白い人影
  const pale = createFacelessFigure(library)
  scene.add(intruder.object, shadow, glare, visitor.object, pale.object)
  const fatalScenes = createFatalScenes(scene, library, glare, surfaces, windowBreak)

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
  const at = uv()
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
        setPresent(visitor.object, atmosphere.visitor)
        if (atmosphere.visitor) {
          const [x, z] = HAUNTING.visitorAt
          visitor.object.position.set(x, 0, z)
          visitor.object.rotation.set(0, Math.PI, 0)
          visitor.object.scale.x = 1
          visitor.stand()
          visitor.turnHead(0)
          visitor.head.group.rotation.z = 0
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
