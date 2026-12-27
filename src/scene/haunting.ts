import {
  BufferGeometry,
  type Camera,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  PlaneGeometry,
  PointLight,
  type Scene,
  SphereGeometry,
  Vector3,
} from 'three/webgpu'
import { color, float, max, mx_fractal_noise_float, smoothstep, step, uniform, uv, vec2, vec3 } from 'three/tsl'
import { type Atmosphere, TIMELINE } from '../anomaly/escalation.ts'
import { addMesh, clamp01, loft, type Ring, smooth, type SurfaceLibrary } from '../broadcast/kit.ts'
import type { ZombieFactory } from '../broadcast/models/zombie.ts'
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

/** 自室に現れる怪異と、侵食で壁に広がる染み。 */
export function createHaunting(scene: Scene, library: SurfaceLibrary, createZombie: ZombieFactory): Haunting {
  const intruder = createZombie(library)
  const shards = createShards()
  scene.add(shards.mesh)
  const shadow = createShadowFigure()
  const glare = new PointLight(HAUNTING.glareColor, 0, 3.5, 2)
  scene.add(intruder.object, shadow, glare)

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

  return {
    update(atmosphere, elapsedSeconds, camera) {
      spread.value = atmosphere.stain
      stain.visible = atmosphere.stain > 0

      const approach = atmosphere.intruder
      const { breakIn } = atmosphere
      setPresent(intruder.object, approach !== null || breakIn !== null)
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
        intruder.object.rotation.set(0, Math.PI, 0)
        intruder.object.position.set(DOOR.x - approach * 0.3, 0, intruderFrom + (intruderTo - intruderFrom) * approach)
        intruder.setWalk(elapsedSeconds * stepsPerSecond)
      }

      const growth = atmosphere.shadow
      setPresent(shadow, growth !== null)
      if (growth !== null) {
        const { shadowFrom, shadowTo } = HAUNTING
        shadow.position.set(Math.sin(elapsedSeconds * 1.7) * 0.02, 0.2 + growth * 0.42, shadowFrom + (shadowTo - shadowFrom) * growth ** 2)
        shadow.scale.set(0.7 + growth * 0.5, 0.25 + growth * 0.85, 0.6 + growth * 0.4)
        shadow.rotation.z = Math.sin(elapsedSeconds * 2.9) * 0.03
      }
    },
  }
}
