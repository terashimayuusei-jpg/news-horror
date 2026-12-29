import {
  BufferGeometry,
  type Camera,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  type Object3D,
  PlaneGeometry,
  PointLight,
  type Scene,
  SphereGeometry,
  type Texture,
  Vector3,
} from 'three/webgpu'
import { color, float, max, mx_fractal_noise_float, smoothstep, step, uniform, uv, vec2, vec3 } from 'three/tsl'
import { type Atmosphere, ESCALATION, TIMELINE } from '../anomaly/escalation.ts'
import { addMesh, clamp01, loft, type Ring, smooth, type SurfaceLibrary } from '../broadcast/kit.ts'
import { createDoorIntruder } from '../broadcast/models/characters.ts'
import { createFacelessFigure, createPedestrian, TURNING_PEDESTRIAN } from '../broadcast/models/people.ts'
import type { ZombieFactory } from '../broadcast/models/zombie.ts'
import { createFatalScenes } from './fatalScenes.ts'
import { DOOR, ROOM, WINDOW } from './room.ts'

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
  shards: 110,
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
  /** 影が立ち上がる位置（TV の手前）と、覆いかぶさる位置 */
  shadowFrom: -1.62,
  shadowTo: -0.45,
} as const

export interface Haunting {
  update(atmosphere: Atmosphere, elapsedSeconds: number, camera: Camera): void
}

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

function random01(n: number): number {
  const v = Math.sin(n * 127.1) * 43758.5453
  return v - Math.floor(v)
}

/** 割れて部屋の内側へ飛び散る窓ガラス。経過秒だけから全片の位置を決める。 */
function createShards(): { mesh: InstancedMesh; scatter(seconds: number, brightness: number): void } {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([-0.05, -0.04, 0, 0.055, -0.02, 0, -0.01, 0.06, 0], 3))
  const material = new MeshBasicNodeMaterial({ color: 0x6f8ba6, transparent: true, opacity: 0.34, side: DoubleSide, depthWrite: false })
  const mesh = new InstancedMesh(geometry, material, HAUNTING.shards)
  mesh.frustumCulled = false
  const piece = new Group()
  return {
    mesh,
    scatter(seconds, brightness) {
      material.opacity = 0.34 * brightness
      for (let i = 0; i < HAUNTING.shards; i++) {
        const r = (k: number): number => random01(i * 7 + k)
        const y = WINDOW.y + (r(1) - 0.5) * WINDOW.height + (r(2) * 1.6 - 0.2) * seconds - 4.9 * seconds ** 2
        const landed = y < 0.01
        // 床に落ちた片は、そこで止める
        const flight = landed ? Math.min(seconds, 0.45 + r(3) * 0.25) : seconds
        piece.position.set(
          Math.min(WINDOW.x + (r(4) - 0.5) * WINDOW.width + (r(5) - 0.6) * 1.6 * flight, ROOM.width / 2 - 0.03),
          Math.max(y, 0.01),
          ROOM.backZ + 0.05 + (0.6 + r(6) * 2.6) * flight,
        )
        piece.rotation.set(landed ? Math.PI / 2 : r(3) * 6 + flight * 9 * r(1), landed ? 0 : r(2) * 6 + flight * 7, r(4) * 6)
        piece.scale.setScalar(0.2 + r(5) ** 2 * 0.8)
        piece.updateMatrix()
        mesh.setMatrixAt(i, piece.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}

/** 自室に現れる怪異と、侵食で壁に広がる染み。wallpaper は部屋の壁紙の絵。 */
export function createHaunting(scene: Scene, library: SurfaceLibrary, createZombie: ZombieFactory, wallpaper: Texture): Haunting {
  const intruder = createZombie(library)
  // 玄関から入ってくる男。外部モデルが無いときは、窓の侵入者が代わりに入ってくる
  const doorIntruder = createDoorIntruder()
  // 画面を覆うほど迫るため、背後の部屋を計算せずに済むよう先に描く
  for (const figure of [intruder.object, doorIntruder?.object]) {
    figure?.traverse((part) => {
      part.renderOrder = -1
    })
  }
  if (doorIntruder) scene.add(doorIntruder.object)
  const shards = createShards()
  scene.add(shards.mesh)
  const shadow = createShadowFigure()
  const glare = new PointLight(HAUNTING.glareColor, 0, 3.5, 2)
  // ANM-07 で振り向いた人物と同じ姿。玄関の影と、窓に張り付く人物を兼ねる
  const visitor = createPedestrian(library, TURNING_PEDESTRIAN)
  // ANM-10 と同じ、造作のない白い人影
  const pale = createFacelessFigure(library)
  scene.add(intruder.object, shadow, glare, visitor.object, pale.object)
  const fatalScenes = createFatalScenes(scene, library, glare, wallpaper)

  const face = new Vector3()
  const bite = new Vector3()

  /** 窓を破って転がり込み、立ち上がって飛びかかるまで。t は侵入が始まってからの秒数。 */
  const updateBreakIn = (t: number, time: number, brightness: number, camera: Camera): void => {
    const line = TIMELINE.windowIntruder
    const { object } = intruder
    const { tumble, standAt, tumbleTurns } = HAUNTING
    const broken = t >= line.shatter
    setPresent(shards.mesh, broken)
    if (broken) {
      shards.mesh.position.y = 0
      shards.scatter(t - line.shatter, brightness)
    }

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
    const broken = t >= line.shatter
    setPresent(shards.mesh, broken)
    if (broken) {
      shards.mesh.position.y = 0
      shards.scatter(t - line.shatter, brightness)
    }
    // 顔の高さから照らし、体は暗がりに沈める
    glare.intensity = paleGlare * smooth(line.appear, line.press, t)
    glare.position.set(WINDOW.x - 0.1, WINDOW.y + 0.3, ROOM.backZ + 0.3 + enter * 0.75)
  }

  // TV の裏の壁から滲み出し、下へ垂れる黒い染み
  const spread = uniform(0)
  const at = uv()
  const blot = mx_fractal_noise_float(vec3(at.x.mul(5), at.y.mul(1.6), 3), 5).mul(0.5).add(0.5)
  const fromEdge = at.sub(0.5).length().mul(0.55)
  const cover = blot.add(fromEdge)
  const stainMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  stainMaterial.colorNode = color(0x050303)
  const threshold = float(1.15).sub(spread.mul(1.05))
  // 窓の開口部には染みを広げない
  const fromWindow = at.mul(vec2(ROOM.width, ROOM.height)).sub(vec2(WINDOW.x + ROOM.width / 2, WINDOW.y)).abs()
  const onWall = max(step(WINDOW.width / 2, fromWindow.x), step(WINDOW.height / 2, fromWindow.y))
  stainMaterial.opacityNode = smoothstep(threshold, threshold.add(0.16), cover).mul(0.92).mul(onWall)
  const stain = new Mesh(new PlaneGeometry(ROOM.width, ROOM.height), stainMaterial)
  stain.position.set(0, ROOM.height / 2, ROOM.backZ + 0.005)
  scene.add(stain)

  // 天井から落ちる水滴と、床に広がる黒い水溜まり。TV へのクリックは遮らない
  const pool = uniform(0)
  const poolMaterial = new MeshStandardNodeMaterial({ color: 0x020203, roughness: 0.06, transparent: true, depthWrite: false })
  const wave = mx_fractal_noise_float(vec3(at.x.mul(4), at.y.mul(3), 9), 4).mul(0.16)
  const poolEdge = at.sub(0.5).length().mul(2).add(wave)
  poolMaterial.opacityNode = smoothstep(pool, pool.sub(0.07), poolEdge).mul(0.94).mul(smoothstep(0, 0.1, pool))
  const [leakX, leakZ] = HAUNTING.leakAt
  const puddle = new Mesh(new PlaneGeometry(...HAUNTING.puddleSize), poolMaterial)
  puddle.rotation.x = -Math.PI / 2
  puddle.position.set(leakX, 0.004, leakZ)
  puddle.raycast = () => {}
  const drop = new Mesh(new SphereGeometry(0.006, 10, 8), new MeshBasicNodeMaterial({ color: 0x9fb2c8 }))
  drop.scale.y = 3.2
  drop.raycast = () => {}
  scene.add(puddle, drop)

  return {
    update(atmosphere, elapsedSeconds, camera) {
      const { leak } = atmosphere
      pool.value = leak * 0.8
      puddle.visible = leak > 0
      const falling = (elapsedSeconds % ESCALATION.dripEvery) / ESCALATION.dripFall
      drop.visible = leak > 0 && falling < 1
      drop.position.set(leakX, ROOM.height * (1 - falling ** 2), leakZ)

      spread.value = atmosphere.stain
      stain.visible = atmosphere.stain > 0 && atmosphere.crash === null
      glare.color.set(HAUNTING.glareColor)

      const approach = atmosphere.intruder
      const { breakIn, peeper, paleFace } = atmosphere
      setPresent(intruder.object, (approach !== null && !doorIntruder) || breakIn !== null)
      if (doorIntruder) setPresent(doorIntruder.object, approach !== null)
      if (breakIn === null) {
        setPresent(shards.mesh, false)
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
