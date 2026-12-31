import {
  AdditiveBlending,
  BufferGeometry,
  type Camera,
  Float32BufferAttribute,
  Euler,
  Group,
  type Light,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  type PointLight,
  Quaternion,
  type Scene,
  SpotLight,
  type Texture,
  Vector3,
} from 'three/webgpu'
import { color, mix, mx_fractal_noise_float, mx_noise_float, positionLocal, screenUV, sin, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl'
import type { StagedEnding } from '../anomaly/anomalies.ts'
import { type Atmosphere, compressionAt, TIMELINE } from '../anomaly/escalation.ts'
import { ANOMALY_TIMING } from '../broadcast/broadcastConfig.ts'
import { addMesh, clamp01, mergeStatic, smooth, type SurfaceLibrary, type Vec3 } from '../broadcast/kit.ts'
import { createBear, createSignWorker, createStandoffMan, createVisitant, type SignWorkerModel } from '../broadcast/models/characters.ts'
import { distanceToLine, pulseBeats, pulseWave } from '../broadcast/models/pulse.ts'
import { createCapybaraHerd } from '../broadcast/models/capybaraHerd.ts'
import { createExcavatorArm } from '../broadcast/models/excavator.ts'
import { createFoldedMan } from '../broadcast/models/foldedMan.ts'
import { createMannequin, type Mannequin } from '../broadcast/models/mannequin.ts'
import { createLongHair } from '../broadcast/models/longHair.ts'
import { createPedestrian, TURNING_PEDESTRIAN } from '../broadcast/models/people.ts'
import { createShade } from '../broadcast/models/props.ts'
import { createSkyEye } from '../broadcast/models/skyEye.ts'
import { createGhostTrain, TRAIN } from '../broadcast/models/train.ts'
import { createTrainingDummy } from '../broadcast/models/trainingDummy.ts'
import { createAbduction } from './abduction.ts'
import { createAirRaid } from './airRaid.ts'
import { createDrowned } from './drowning.ts'
import { createFire, type Flame } from './fire.ts'
import { createHallucination } from './hallucination.ts'
import { createNoiseVolume, type NoiseVolume } from './noiseVolume.ts'
import { createRandom } from '../broadcast/textures.ts'
import { DOOR, ROOM, WINDOW } from './room.ts'
import type { RoomSurfaces } from './roomSurfaces.ts'
import { roundedBox } from './shapes.ts'
import type { WindowBreak } from './windowBreak.ts'
import { createWallBreak } from './wallBreak.ts'

/** 結末ごとの見せ場の、位置・大きさ・明るさ。時刻は escalation.ts の TIMELINE にある。 */
const STAGE = {
  wallEyes: {
    color: 0xc9cdb4,
    intensity: 2.2,
    /** 見ている向きを基準にした、壁を照らす光の位置（右・上・手前） */
    offset: [1.05, 0.62, -1.55],
  },
  signWorker: {
    /** 立つ位置（X, Z）と、振り下ろしながら踏み込む距離（m） */
    at: [0.1, 1.3],
    stride: 0.25,
    /** 背後から差す作業灯 */
    lightColor: 0xffd9a0,
    lightIntensity: 3,
  },
  lastTrain: {
    scale: 0.8,
    y: 0.32,
    /** 突き破ってくる速さ（m/秒） */
    speed: 4.7,
    color: 0xfff0cc,
    intensity: 7,
  },
  ceilingShade: {
    /** 天井を歩く速さ（m/秒）と、明かりが戻るたびに歩き始める位置の Z */
    speed: 0.53,
    from: [-1.25, -0.6],
    /** 目の前で身をかがめる位置の Z と、かがむ速さ（元の動きへの倍率） */
    close: -0.05,
    haste: 1.25,
    color: 0xb9c6d8,
    /** 顔を照らす光の強さと高さ（m）。歩いて来る間と、顔を寄せた後 */
    light: { walk: [0.7, 0.85], stare: [0.8, 1.4] },
  },
  roomFire: {
    color: 0xff7a22,
    intensity: 7,
  },
  drainHair: {
    /** 髪が生える天井の位置（X, Z）と、その広がりの半分・垂れきった毛先の高さ（m） */
    at: [0.02, -0.52],
    spread: [0.34, 0.24],
    bottom: 0.45,
    /** 顔に巻きつく束の、目からの距離と、片側の幅（m） */
    wrapDepth: 0.13,
    wrapWidth: 0.115,
  },
  mannequins: {
    /** 明かりが戻るたびの立ち位置（X, Z）。最後の1回は、先頭の1体が目の前で身をかがめる */
    places: [
      [[0.98, -1.3]],
      [[0.8, -1.02], [-0.86, -1.22], [0.12, -1.42]],
      [[0.6, -0.62], [-0.62, -0.78], [0.06, -1.04], [1.2, -0.9], [-1.02, -1.32]],
      [[0.03, -0.65], [0.72, -0.5], [-0.7, -0.54], [0.5, -1.12], [-0.42, -1.16]],
    ],
    /** 目の前の1体の、体の傾き・首の傾き。後者は、傾く前と後（ラジアン） */
    lean: 0.4,
    nod: [0.05, 0.42],
    color: 0xc4cedc,
    /** 目の前の1体が現れるまでと、現れた後に、正面を照らす強さ */
    light: [0.75, 0.85],
  },
  flatline: {
    /** 線の高さ（m）・跳ねる高さ・壁を走る速さ（m/秒） */
    y: 0.98,
    leap: 0.3,
    speed: 2.1,
    /** 線の太さと、周りの滲みの幅（m） */
    width: 0.0065,
    halo: 0.075,
    color: 0x5cffa0,
    dead: 0xff3a24,
    light: [0.1, 0.62],
  },
  skyEye: {
    /** 目を描く面の、窓からの奥行き（m）と、目頭から目尻までの半分の長さ（m） */
    behind: 0.5,
    half: 0.7,
    /** 左の半分はカーテンに隠れるので、目を右へ寄せる（m） */
    offset: 0.06,
    color: 0xffd9b8,
    light: 0.5,
  },
  resuscitation: {
    /**
     * 人形の首の位置（倒れた目の位置からの右・上・手前、m）・頭の上の向き・腕を下ろす角度。
     * 左の1体が胸を押し、頭の側の1体が、最後に口元へ降りてくる
     */
    dummies: [
      { at: [-0.3, 0.52, -0.42], up: [0.5, 0.75, -0.3], raise: 1.15 },
      { at: [0.42, 0.5, -0.3], up: [-0.62, 0.7, -0.1], raise: 0.5 },
      { at: [0.08, 0.6, 0.1], up: [0.05, 0.6, -0.8], raise: 0.3 },
    ],
    /** 現れる前に下がっている長さと、押し込む深さ（m） */
    away: 0.55,
    push: 0.05,
    /** 口元へ降りてきた首の位置 */
    seal: [0.01, 0.25, 0.1],
    color: 0xaebfe0,
    light: 0.95,
    lightAt: [0.05, 0.02, -0.34],
  },
  cupboard: {
    /** 目の位置を原点にした、戸棚の内側（m）。戸は手前（-Z）にあり、左右に開く */
    left: -0.86,
    right: 0.24,
    top: 0.2,
    bottom: -0.36,
    doors: -0.33,
    back: 0.6,
    /** 目を覚ましたときの戸の開き（左・右、ラジアン） */
    ajar: [1.15, 0.95],
    /** 隣の人の位置（X, Z）と、こちらへ寄ってくる長さ */
    man: [-0.44, 0.02],
    approach: 0.075,
    color: 0xa9bede,
    light: 0.3,
  },
  darkEyes: {
    /** 目の開く隅の立ち位置（X, Z）と、目の高さ（m） */
    lurk: [[-1.08, -1.05, 1.4], [1.02, -1.3, 1.62]],
    /** 目の前で覗き込む立ち位置と、体の向き（docs/standoff.md の静止画の値） */
    at: [0.36, 0, -0.36],
    turn: -0.4,
    /** 覆いかぶさるときに、寄ってくる長さ（m） */
    lean: 0.16,
    /** 布からのぞく肌の色と、目の光（目の明るさ・瞳の照り返し）。隅では遠いぶん強くする */
    skin: 0x8a7a74,
    glow: { far: [2.6, 0.8], near: [0.17, 0] },
    lamp: [-0.35, 1, 0.5],
    color: 0xb8c8e0,
    light: 0.8,
  },
  spiritedAway: {
    /** 目の位置から見た、神の立つ所（X, Y, Z）。屈みきった顔が、鼻先に来る */
    at: [0, -0.05, -0.64],
    lamp: [0.2, 0.16, -0.05],
    color: 0xd4dce0,
    light: 0.34,
  },
  capybaraFlood: {
    /** 明かりが戻るたびの頭数 */
    counts: [1, 3, 8, 16, 26, 36, 46, 54],
    /** 目の位置から見た、灯の場所。詰め寄る顔を、正面から照らす */
    lamp: [0.24, 0.4, 0.16],
    color: 0xb4c4dc,
    light: 2.8,
    /** 窓の外を見る間は、窓の内側を照らす */
    window: [1.2, 1.95, -1.5],
  },
  bearBurst: {
    /** Burst の動きを、ドアが破れる何秒前から始めるかと、動きの速さ（倍率） */
    lead: 0.32,
    haste: 1.12,
    /** 飛び散る破片の数・速さ（m/秒） */
    shards: 90,
    speed: 3.6,
    color: 0xb9cbe6,
    light: 1.5,
    lightAt: [-0.35, 1.75, 0.5],
  },
} as const

/** ANM-55: 炎の位置（X, Y, Z）・幅と高さ・燃え始めるまでの秒数。玄関から部屋の奥へ回る。 */
const FLAMES: readonly Flame[] = [
  { at: [0.3, 0, 1.93], size: [0.42, 0.7], delay: 0 },
  { at: [0.55, 0, 1.9], size: [0.55, 1.5], delay: 0.4 },
  { at: [0.75, 0, 1.94], size: [0.45, 1.2], delay: 0.7 },
  { at: [0.45, 0.55, 1.95], size: [0.75, 1.7], delay: 1.1 },
  { at: [1.2, 0, 1.75], size: [0.6, 1.1], delay: 1.3 },
  { at: [-0.2, 0, 1.8], size: [0.6, 1], delay: 1.4 },
  { at: [1.55, 0, 0.6], size: [0.6, 1.2], delay: 1.8 },
  { at: [-1.3, 0.4, 0], size: [0.8, 0.9], delay: 1.9 },
  { at: [1.5, 0, -0.5], size: [0.7, 1.3], delay: 2.1 },
  { at: [-1.25, 0.4, -0.8], size: [0.9, 1.1], delay: 2.2 },
  { at: [1.13, 0.6, -2.02], size: [0.45, 1.7], delay: 2.4 },
  { at: [1.5, 0, -2], size: [0.7, 1.5], delay: 2.6 },
  { at: [-1.4, 0.35, -1.5], size: [0.9, 1.4], delay: 2.7 },
  { at: [-0.95, 0.35, -2], size: [0.6, 1.1], delay: 3.1 },
  { at: [0.95, 0.3, -2], size: [0.6, 1.3], delay: 3.3 },
  { at: [-0.6, 0, -1.5], size: [0.7, 0.8], delay: 3.7 },
  { at: [0.75, 0, -1.1], size: [0.6, 0.8], delay: 4.1 },
  { at: [0.1, 0, -1.6], size: [0.9, 0.75], delay: 4.7 },
  { at: [-0.45, 0, -0.75], size: [0.6, 0.6], delay: 5.4 },
]

/** 普段の目の位置（Y と Z） */
const [EYE, EYE_Z] = [1.1, 0.55]

const lerp = (from: number, to: number, t: number): number => from + (to - from) * t

/** 1つの結末の見せ場。seconds は結末が始まってからの秒数。 */
export interface FatalScene {
  object: Object3D
  update(seconds: number, time: number, camera: Camera): void
}

/** 演出の物を、クリック判定と影から外す。 */
function asGhost<T extends Object3D>(object: T): T {
  object.traverse((part) => {
    part.raycast = () => {}
    part.castShadow = false
    part.receiveShadow = false
  })
  return object
}

/** ANM-34: 模様が流れ、目が開き、顔が浮き出て、迫ってくる壁。 */
function createWallEyes(glare: PointLight, noiseAt: NoiseVolume, wallpaper: Texture): FatalScene {
  const line = TIMELINE.wallEyes
  const { color: tint, intensity, offset } = STAGE.wallEyes
  const walls = createHallucination(noiseAt, wallpaper)
  return {
    object: walls.object,
    update(t, time, camera) {
      walls.update({
        level: smooth(line.crawl, line.spread + 1, t),
        eyes: smooth(line.spread, line.full, t),
        faces: smooth(line.faces, line.front, t),
        stare: smooth(line.stare, line.stare + 0.25, t),
        press: smooth(line.press, line.blackout + 0.3, t) ** 1.5,
      })
      // 見ている壁を斜めから照らし、起伏の影を這わせる
      glare.color.set(tint)
      glare.intensity = intensity * smooth(line.crawl, line.spread, t) * (0.85 + 0.15 * Math.sin(time * 1.9))
      glare.position.set(offset[0] * Math.cos(time * 0.5), offset[1], offset[2]).applyQuaternion(camera.quaternion).add(camera.position)
    },
  }
}

/** 外部モデルが読めないときの、振りかぶったまま動かない作業員。 */
function createPlainWorker(library: SurfaceLibrary): SignWorkerModel {
  const { object } = createPedestrian(library, TURNING_PEDESTRIAN)
  const [grip, lamp] = [new Group(), new Group()]
  grip.position.set(-0.05, 1.98, 0.01)
  lamp.position.set(0, 1.75, 0.15)
  object.add(grip, lamp)
  return { object, grip, lamp, setPose: () => {} }
}

/** ANM-42: 振り向くと真後ろで、ショベルカーの腕を頭上へ振りかぶっている作業員。 */
function createWorkerScene(library: SurfaceLibrary, glare: PointLight): FatalScene {
  const line = TIMELINE.signWorker
  const { at, stride, lightColor, lightIntensity } = STAGE.signWorker
  const object = new Group()
  const worker = createSignWorker() ?? createPlainWorker(library)
  worker.object.rotation.y = Math.PI
  worker.grip.add(createExcavatorArm(library))
  // 逆光の中で、こちらへ向けられたヘッドランプ
  const beam = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false })
  const fade = uv().sub(0.5).length().mul(2).oneMinus().max(0)
  beam.colorNode = color(0xdfeaff).mul(fade.pow(7).mul(2.2).add(fade.pow(2).mul(0.12)))
  const flare = addMesh(object, new PlaneGeometry(0.62, 0.62), beam)
  object.add(worker.object)
  return {
    object,
    update(t, time, camera) {
      object.visible = t >= line.silence
      if (!object.visible) return
      const swing = clamp01((t - line.swing) / (line.blackout - line.swing)) ** 1.6
      worker.object.position.set(at[0], 0, at[1] - stride * swing)
      worker.setPose(t - line.swing, (time * 1.6) % 1 < 0.5)
      worker.lamp.getWorldPosition(flare.position)
      flare.position.z -= 0.06
      flare.quaternion.copy(camera.quaternion)
      glare.color.set(lightColor)
      glare.intensity = lightIntensity * smooth(line.silence, line.turn, t)
      glare.position.set(at[0] + 0.25, 2.2, at[1] + 0.42)
    },
  }
}

/** ANM-46: 奥の壁を突き破る電車。ANM-47 と同じ車両を使う。 */
function createLastTrain(library: SurfaceLibrary, glare: PointLight, wallpaper: Texture): FatalScene {
  const line = TIMELINE.lastTrain
  const { scale, y, speed, color: lampColor, intensity } = STAGE.lastTrain
  const object = new Group()
  const wall = createWallBreak(wallpaper)
  const train = createGhostTrain(library)
  train.update(ANOMALY_TIMING.trainSeconds)
  train.object.scale.setScalar(scale)
  const halo = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false })
  const fade = uv().sub(0.5).length().mul(2).oneMinus().max(0)
  halo.colorNode = color(lampColor).mul(fade.pow(6).mul(4).add(fade.pow(2).mul(0.3)))
  const halos = [-1, 1].map((s) => addMesh(object, new PlaneGeometry(1.5, 1.5), halo, [s * TRAIN.lamp.x * scale, y + TRAIN.lamp.y * scale, 0]))
  object.add(train.object, wall.object)
  return {
    object,
    update(t) {
      const crashed = t >= line.crash
      const seconds = crashed ? t - line.crash : null
      const cracked = line.cracks.filter((at) => t >= at)
      const opening = cracked.length === 0 ? 0 : cracked.length - 1 + smooth(0, 0.12, t - cracked[cracked.length - 1])
      wall.update(opening / line.cracks.length, smooth(line.cracks[0], line.crash, t), seconds)
      const z = ROOM.backZ - 0.08 + speed * (seconds ?? 0)
      train.object.visible = crashed
      train.object.position.set(0, y, z)
      for (const lamp of halos) {
        lamp.visible = crashed
        lamp.position.z = z + 0.1
      }
      glare.color.set(lampColor)
      glare.intensity = crashed ? intensity : 0
      glare.position.set(0, 1.5, z + 1.1)
    },
  }
}

/** ANM-51: 明かりが途切れるたびに天井を歩いて近づき、目の前で身をかがめて顔を寄せる逆さの影。ANM-51 の映像と同じ姿。 */
function createCeilingShade(glare: PointLight): FatalScene {
  const line = TIMELINE.ceilingShade
  const { speed, from, close, haste, color: tint, light } = STAGE.ceilingShade
  const object = new Group()
  const shade = createShade(glare)
  object.add(shade.object)
  return {
    object,
    update(t, time, camera) {
      const reached = line.near.filter((at) => t >= at).length
      object.visible = reached > 0 && !line.near.some((at) => t > at - line.flicker && t < at)
      glare.intensity = 0
      if (!object.visible) return
      const since = t - line.near[reached - 1]
      const start = from.at(reached - 1)
      if (start === undefined) {
        shade.stare(since * haste, smooth(line.flipped, line.blackout, t))
        shade.object.position.set(camera.position.x + Math.sin(time * 41) * 0.003, ROOM.height, close + smooth(line.flip, line.blackout, t) * 0.1)
      } else {
        shade.walk(since * speed)
        shade.object.position.set(camera.position.x, ROOM.height, start + since * speed)
      }
      // テレビを背にした顔を、手前からわずかに照らす
      glare.color.set(tint)
      const [intensity, height] = start === undefined ? light.stare : light.walk
      glare.intensity = intensity
      glare.position.set(camera.position.x + 0.35, height, shade.object.position.z + 0.75)
    },
  }
}

/** ANM-55: ドアの下から入り、部屋へ回る炎。 */
function createRoomFire(glare: PointLight, noiseAt: NoiseVolume): FatalScene {
  const line = TIMELINE.roomFire
  const fire = createFire(FLAMES, noiseAt)
  return {
    object: fire.object,
    update(t, time, camera) {
      fire.update(t - line.ignite, 0.9 * smooth(line.ignite + 1.6, line.blackout, t), camera)
      // マッチの火は、ドアの下の隙間からだけ見える
      const match = t < line.ignite ? smooth(line.strikes[1], line.strikes[1] + 0.1, t) * 0.12 : 0
      const spread = smooth(line.back, line.back + 1, t)
      const flicker = 0.78 + 0.11 * Math.sin(time * 11.3) + 0.07 * Math.sin(time * 23.7) + 0.05 * Math.sin(time * 41)
      glare.color.set(STAGE.roomFire.color)
      glare.intensity = (match + STAGE.roomFire.intensity * smooth(line.ignite, line.ignite + 2.5, t)) * flicker
      // 光の源も揺れ、壁の影が踊る
      const sway = smooth(line.ignite, line.back, t) * 0.09
      glare.position.set(
        lerp(DOOR.x, 0.2, spread) + Math.sin(time * 7.1) * sway,
        lerp(0.35, 1.3, smooth(line.ignite, line.back, t)) + Math.sin(time * 9.7) * sway,
        lerp(ROOM.frontZ - 0.75, -0.2, spread),
      )
    },
  }
}

/** ANM-59: 視界の上下から皮膚が伸び、糸を引きながら塞がるまぶた。 */
function createSealedFace(noiseAt: NoiseVolume): FatalScene {
  const line = TIMELINE.sealedFace
  const closed = uniform(0)
  const strain = uniform(0)
  const light = uniform(1)
  const material = new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false })
  const p = screenUV.mul(2).sub(1)
  // 目の前すぎて、ピントが合わない。大きな起伏だけが分かる
  const swell = mx_fractal_noise_float(vec3(p.mul(vec2(1.5, 1.3)), 4), 3)
  // 焼いたノイズの繰り返しが画面に並ばないよう、斜めに切る
  const pore = noiseAt(vec3(p.mul(vec2(7, 5)), p.x.mul(3).add(9)), 3)
  const gap = p.x.mul(p.x).mul(0.55).oneMinus().mul(closed.oneMinus()).mul(1.75).sub(closed.mul(0.12))
  const edge = p.y.abs().sub(gap).add(swell.mul(0.1))
  const lid = smoothstep(-0.1, 0.09, edge)
  // 上下のまぶたの間に張る、濡れた皮膚の膜と糸。根元が太く、中ほどで細くなる
  const bridge = p.y.div(gap.max(0.05)).abs().min(1)
  const fiber = noiseAt(vec3(p.x.mul(6.5).add(sin(p.y.mul(2.6).add(p.x.mul(3))).mul(0.22)), p.y.mul(0.35), p.x.mul(2.3)), 3)
  const strands = smoothstep(0.26, 0.5, fiber.add(closed.mul(0.24)).add(bridge.pow(2).mul(0.2)).sub(strain.mul(0.12))).mul(smoothstep(0.3, 0.55, closed))
  // 光が透ける薄い皮膚。裏の血の色が縁ほど明るく出て、奥は影に沈む
  const depth = smoothstep(0, 1.1, edge)
  const blood = mix(vec3(0.15, 0.04, 0.028), vec3(0.014, 0.0055, 0.005), depth.pow(0.5))
  const bruise = mix(vec3(1, 1, 1), vec3(0.55, 0.42, 0.62), smoothstep(-0.1, 0.45, swell))
  const veins = smoothstep(0.16, 0, noiseAt(vec3(p.mul(vec2(1.5, 1.1)).add(swell.mul(0.2)), 11), 3).abs()).mul(0.28)
  // テレビの光を返す、涙で濡れた縁
  const slope = vec2(swell.dFdx(), swell.dFdy()).mul(55)
  const wet = smoothstep(0.13, 0.03, edge.sub(0.05).abs()).mul(smoothstep(0.15, 0.75, slope.y.negate().mul(p.y.sign()).add(pore.mul(0.7)).add(0.3)))
  const membrane = vec3(0.1, 0.027, 0.02).mul(fiber.mul(0.5).add(0.75))
  const skin = blood.mul(bruise).mul(pore.mul(0.22).add(0.95)).mul(veins.oneMinus()).add(vec3(0.42, 0.47, 0.56).mul(wet).mul(0.14))
  material.colorNode = mix(membrane, skin, lid).mul(light)
  material.opacityNode = lid.max(strands.mul(0.72))
  const veil = new Mesh(new PlaneGeometry(0.6, 0.2), material)
  veil.renderOrder = 1000
  veil.frustumCulled = false
  return {
    object: veil,
    update(t, time, camera) {
      const settle = [0.4, 0.62, 0.78]
      let shut = settle[0] * smooth(line.lids, line.struggles[0], t)
      strain.value = 0
      for (const [i, at] of line.struggles.entries()) {
        // 力を込めると少し開くが、すぐに前より深く塞がる
        const pry = smooth(at, at + 0.25, t) * (1 - smooth(at + 0.4, at + 0.85, t))
        const next = settle[i + 1] ?? 0.86
        shut = Math.max(shut, lerp(settle[i], next, smooth(at + 0.4, at + 1, t)) * smooth(at, at + 0.01, t)) - pry * (0.2 - i * 0.05)
        strain.value += pry
      }
      closed.value = lerp(shut, 1, smooth(line.struggles[2] + 1, line.sealed, t)) + Math.sin(time * 23) * 0.006 * strain.value
      light.value = 1 - 0.6 * smooth(line.sealed, line.blackout, t)
      veil.position.set(0, 0, -0.09).applyQuaternion(camera.quaternion).add(camera.position)
      veil.quaternion.copy(camera.quaternion)
    },
  }
}

/** ANM-71: 天井から垂れ、顔の両側から巻きつく、濡れた長い髪。 */
function createDrainHairScene(): FatalScene {
  const line = TIMELINE.drainHair
  const { at: [centerX, centerZ], spread, bottom, wrapDepth, wrapWidth } = STAGE.drainHair
  const random = createRandom(171)
  const near = (size: number): number => (random() + random() - 1) * size
  const object = new Group()
  // 天井の1か所から生えて、床へ向かって落ちる。濡れて何本ずつか貼り付き、毛先で細く纏まる。うねりは、下ほど大きい
  const hanging = createLongHair(Array.from({ length: 84 }, () => {
    const [x, z, phase, low] = [near(spread[0]), near(spread[1]), random() * 6, bottom + random() * 0.55]
    return Array.from({ length: 7 }, () => {
      const [dx, dz, stray] = [near(0.045), near(0.045), random() * 1.4]
      return Array.from({ length: 9 }, (_, i) => {
        const t = i / 8
        const [swing, loose] = [0.055 * t, 1 - 0.85 * t ** 0.7]
        return new Vector3(
          x * (0.75 + t * 0.4) + dx * loose + Math.sin(t * 6 + phase) * swing + Math.sin(t * 11 + stray) * 0.006,
          ROOM.height + 0.01 + (low - ROOM.height) * t,
          z * (0.75 + t * 0.3) + dz * loose + Math.cos(t * 5 + phase) * swing,
        )
      })
    })
  }).flat(), 0.0023, 28, { lit: false })
  object.add(hanging.mesh)
  // 髪の根元。天井の板が、湿って黒ずんでいる
  const damp = new MeshBasicNodeMaterial({ color: 0x030303, transparent: true, depthWrite: false })
  const shown = uniform(0)
  const from = uv().sub(0.5).length().mul(2)
  damp.opacityNode = smoothstep(1, 0.35, from.add(mx_noise_float(uv().mul(9)).mul(0.22))).mul(shown).mul(0.94)
  const patch = new Mesh(new PlaneGeometry(spread[0] * 4.4, spread[1] * 5.4), damp)
  patch.rotation.x = Math.PI / 2
  patch.position.y = ROOM.height - 0.004
  object.add(patch)
  // 視界の左右から閉じてくる束。目の前にあるので、カメラと一緒に動かす
  const sides = [-1, 1].map((side) => {
    const hair = createLongHair(Array.from({ length: 330 }, () => {
      // 隣どうしの束は、同じ向きに流れる
      const x = side * random() ** 0.8 * wrapWidth
      const [phase, z] = [x * 32 + random() * 1.3, -wrapDepth - random() * 0.035]
      return Array.from({ length: 6 }, (_, i) => {
        const t = i / 5
        return new Vector3(x + 0.011 * Math.sin(t * 3.4 + phase) - side * 0.03 * t, 0.15 - t * 0.3, z + 0.005 * Math.cos(t * 4 + phase))
      })
    }), 0.0007, 18, { lit: false, grows: false })
    // 部屋より先に描き、隠れる所の計算を省く
    hair.mesh.renderOrder = -1
    object.add(hair.mesh)
    return { side, mesh: hair.mesh }
  })
  return {
    object,
    update(t, time, camera) {
      shown.value = smooth(line.drips[0], line.drop + 0.6, t)
      hanging.setGrowth(smooth(line.drop, line.hung, t) * 0.92 + 0.08 * smooth(line.drop - 0.3, line.drop, t))
      // 見上げている間に、束ごとこちらへ寄ってくる
      const close = smooth(line.look, line.wrap + 0.4, t)
      hanging.mesh.position.set(centerX + Math.sin(time * 1.1) * 0.012, 0, centerZ + close * 0.34)
      patch.position.set(centerX, ROOM.height - 0.004, centerZ + close * 0.3)
      patch.scale.setScalar(1 + close * 0.9)
      for (const { side, mesh } of sides) {
        // 一度に閉じず、巻きつくたびに狭まる
        const shut = 0.62 * smooth(line.wrap, line.lift, t) + 0.38 * smooth(line.lift + 0.3, line.blackout - 0.2, t)
        const open = wrapWidth * 1.9 * (1 - shut) - wrapWidth * 0.2 * shut
        mesh.position.set(side * open + Math.sin(time * 3.1 + side) * 0.0015, 0, 0).applyQuaternion(camera.quaternion).add(camera.position)
        mesh.quaternion.copy(camera.quaternion)
      }
    },
  }
}

/** ANM-73: 明かりが途切れるたびに増え、囲み、最後は目の前で覗き込むマネキン。明るい間は、決して動かない。 */
function createMannequinCrowd(library: SurfaceLibrary, glare: PointLight): FatalScene {
  const line = TIMELINE.mannequins
  const { places, lean, nod, color: tint, light } = STAGE.mannequins
  const object = new Group()
  const [tan, navy] = [{ coat: 0xb08a5c, trousers: 0x2c2e34, scarf: 0x7c2a30 }, { coat: 0x2e3c54, trousers: 0x4a4a4c, scarf: null }].map((look) => createMannequin(library, look))
  const crowd: readonly Mannequin[] = [tan, navy, tan.copy(), navy.copy(), tan.copy()]
  for (const { object: figure } of crowd) object.add(figure)
  return {
    object,
    update(t, _time, camera) {
      const reached = line.near.filter((at) => t >= at).length
      object.visible = reached > 0 && !line.near.some((at) => t > at - line.flicker && t < at)
      glare.intensity = 0
      if (!object.visible) return
      const spots = places[reached - 1]
      const closing = reached === places.length
      const { x: eyeX, z: eyeZ } = camera.position
      for (const [i, { object: figure, setPose }] of crowd.entries()) {
        const spot = spots.at(i)
        figure.visible = i < spots.length && spot !== undefined
        if (!spot) continue
        const [x, z] = spot
        const over = closing && i === 0
        figure.position.set(x, 0, z)
        figure.rotation.set(over ? lean : 0.02 * reached, Math.atan2(eyeX - x, eyeZ - z), over ? 0 : (i % 2 === 0 ? 0.03 : -0.04), 'YXZ')
        // 近づくほど、腕が上がっている
        const reach = clamp01((reached - 1) / 2) * (over ? 0.3 : 0.9 - i * 0.08)
        setPose({
          turn: 0,
          tilt: over ? -lerp(nod[0], nod[1], smooth(line.nod[0], line.nod[1], t)) : -0.06 * reached,
          raise: [0.1 + reach * 1.2, 0.16 + reach * 1.3],
          bend: [0.25 - reach * 0.05, 0.4 - reach * 0.25],
        })
      }
      glare.color.set(tint)
      glare.intensity = light[closing ? 1 : 0]
      glare.position.set(eyeX + (closing ? 0.24 : 0.4), closing ? 0.95 : 1.35, eyeZ - 0.12)
    },
  }
}

/**
 * ANM-77: テレビから壁へ走り出す、自分の脈の線。
 * 線は、目の位置から見て、テレビの面と奥の壁と左右の壁でつながって見える
 */
function createFlatline(glare: PointLight, screen: Mesh<PlaneGeometry>): FatalScene {
  const line = TIMELINE.flatline
  const { y, leap, speed, width, halo, color: tint, dead, light } = STAGE.flatline
  const [now, reached] = [uniform(-1), uniform(0)]
  const [along, height] = [uv().x, uv().y]
  const heard = now.sub(along.div(speed))
  const [gap, wave] = [0.004, pulseWave(line.pulse, heard)]
  const slope = pulseWave(line.pulse, heard.add(gap)).sub(wave).mul(leap / (gap * speed))
  const [away, around] = [1e3, 3].map((steepest) => distanceToLine(height, wave.mul(leap).add(y), slope, y, leap, steepest))
  // 平らになった所から、色が変わっていく
  const stopped = smoothstep(line.pulse.stop, line.pulse.stop + 0.25, heard)
  const inked = smoothstep(reached, reached.sub(0.12), along.abs())
  const trace = smoothstep(width, width * 0.35, away).mul(1.5).add(smoothstep(halo, 0, around).pow(2.5).mul(0.3))
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false })
  material.colorNode = mix(color(tint), color(dead), stopped).mul(trace).mul(inked)

  const object = new Group()
  /** 四角い面。u は線に沿った位置、v は高さ。どちらも、テレビの面に揃えた値 */
  const strip = (from: readonly [x: number, z: number, u: number], to: readonly [x: number, z: number, u: number], [low, high]: readonly [number, number], shrink: number): void => {
    const position = [from, to].flatMap(([x, z]) => [[x, low, z], [x, high, z]]).flat()
    const at = [from, to].flatMap(([, , u]) => [low, high].map((h) => [u, EYE + (h - EYE) * shrink])).flat()
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(at, 2))
    geometry.setIndex([0, 2, 1, 1, 2, 3])
    object.add(new Mesh(geometry, material))
  }
  const { x: middle, z: face, y: center } = screen.position
  const [half, tall] = [screen.geometry.parameters.width / 2, screen.geometry.parameters.height / 2]
  strip([middle - half, face + 0.003, -half], [middle + half, face + 0.003, half], [center - tall, center + tall], 1)
  const [side, back] = [ROOM.width / 2 - 0.014, ROOM.backZ + 0.016]
  const shrink = (EYE_Z - face) / (EYE_Z - back)
  const corner = side * shrink
  const walls = [0.35, 1.85] as const
  strip([-side, back, -corner], [side, back, corner], walls, shrink)
  const long = (ROOM.frontZ - back) * shrink
  strip([-side, ROOM.frontZ, -corner - long], [-side, back, -corner], walls, shrink)
  strip([side, back, corner], [side, ROOM.frontZ, corner + long], walls, shrink)

  const beats = pulseBeats(line.pulse)
  return {
    object,
    update(t) {
      const since = t - line.onset
      now.value = since
      reached.value = half * smooth(0, 0.5, since) + 5 * smooth(line.spread, line.around, t) ** 1.5
      const last = beats.filter((at) => at <= since).at(-1)
      const beat = last === undefined ? 0 : Math.exp((last - since) * 6)
      const [low, high] = light
      glare.color.set(t < line.stop ? tint : dead)
      glare.intensity = since < 0 ? 0 : low + (high - low) * beat
      glare.position.set(0, 1.05, -1.35)
    },
  }
}

/** ANM-78: 窓の外を塞ぐ、大きな目。まぶたが開いて部屋の中を探し、目が合うとガラスを割って、瞳孔が開く。 */
function createWindowEye(glare: PointLight, windowBreak: WindowBreak): FatalScene {
  const line = TIMELINE.skyEye
  const { behind, half, offset, color: tint, light } = STAGE.skyEye
  const eye = createSkyEye()
  const covered = uniform(0)
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false })
  material.colorNode = eye.over(positionLocal.xy.div(half), vec3(0.0025, 0.0015, 0.0015)).mul(0.62)
  material.opacityNode = covered
  const object = new Mesh(new PlaneGeometry(2, 2.2), material)
  return {
    object,
    update(t, time, camera) {
      covered.value = smooth(line.cover, line.cover + 0.7, t)
      // どこから見ても、窓の見える所の真ん中に目がある
      const { x, y, z } = camera.position
      const middle = WINDOW.x + offset
      const reach = (ROOM.backZ - behind - z) / (ROOM.backZ - z)
      const press = smooth(line.dilate, line.blackout, t)
      object.position.set(x + (middle - x) * reach, y + (WINDOW.y - y) * reach, ROOM.backZ - behind + press * (behind - 0.02))
      const lids = 0.22 * smooth(line.open, line.open + 0.5, t) + 0.78 * smooth(line.wide - 0.35, line.wide, t)
      const blink = Math.max(0, 1 - Math.abs(t - line.find + 0.35) / 0.12)
      const found = smooth(line.find, line.find + 0.1, t)
      // 部屋の隅を1つずつ見て、最後にこちらを見る
      const spots = [[-0.75, 0.3], [0.7, -0.5], [-0.3, -0.7]] as const
      const step = clamp01((t - line.wide + 0.1) / (line.find - line.wide - 0.2)) * spots.length
      const k = Math.min(Math.floor(step), spots.length - 1)
      const from = k === 0 ? [0, 0] : spots[k - 1]
      const turn = smooth(0, 0.22, step - k)
      const gaze = [0, 1].map((axis) => (from[axis] + (spots[k][axis] - from[axis]) * turn) * (1 - found))
      eye.set({
        open: lids * (1 - blink) * (1 + 0.25 * found),
        gaze: [gaze[0], gaze[1]],
        pupil: 0.5 - 0.34 * found + 0.015 * Math.sin(time * 9) * found + 0.85 * smooth(line.dilate, line.blackout - 0.5, t),
      })
      const cracks = line.cracks.reduce((sum, at, i) => sum + (0.25 + i * 0.08) * smooth(at, at + 0.1, t), 0)
      windowBreak.update(cracks, t >= line.shatter ? t - line.shatter : null, 0.7)
      glare.color.set(tint)
      glare.intensity = light * lids * (1 - 0.8 * press)
      glare.position.set(WINDOW.x - 0.16, WINDOW.y, ROOM.backZ + 0.35)
    },
  }
}

/** ANM-82: 倒れた自分を覗き込む、訓練人形たち。1体が胸を押し続け、最後の1体が、口元へ降りてくる。 */
function createResuscitation(library: SurfaceLibrary, glare: PointLight): FatalScene {
  const line = TIMELINE.resuscitation
  const { dummies, away, push, seal, color: tint, light, lightAt } = STAGE.resuscitation
  const object = new Group()
  const crowd = dummies.map((spot) => ({ ...spot, dummy: createTrainingDummy(library) }))
  for (const { dummy } of crowd) object.add(dummy.object)
  const [seat, up, side, front, basis] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Matrix4()]
  return {
    object,
    update(t, time, camera) {
      const pressed = compressionAt(t)
      const lowered = smooth(line.breath, line.sealed, t) ** 1.4
      for (const [i, { dummy, at: [x, y, z], up: [ux, uy, uz], raise }] of crowd.entries()) {
        const come = smooth(line.gather[i], line.gather[i] + 0.55, t)
        dummy.object.visible = t >= line.gather[i]
        if (!dummy.object.visible) continue
        const [presses, breathes] = [i === 0, i === 2]
        seat.set(x, y, z)
        if (breathes) seat.lerp(side.set(seal[0], seal[1], seal[2]), lowered)
        // 視界の外から、滑り込むように現れる
        seat.addScaledVector(side.set(x, 0, z).normalize(), (1 - come) * away)
        seat.y -= presses ? pressed * push : 0
        seat.y += 0.006 * Math.sin(time * 1.1 + i * 2)
        dummy.object.position.copy(camera.position).add(seat)
        // 顔の中心を、倒れた目へ向ける。口元へ降りる1体は、真下を向く
        front.copy(seat).negate().normalize()
        up.set(ux, uy, uz).normalize()
        if (breathes) front.lerp(side.set(0, -1, 0.05), lowered * 0.85).normalize()
        side.crossVectors(up, front).normalize()
        up.crossVectors(front, side)
        dummy.object.quaternion.setFromRotationMatrix(basis.makeBasis(side, up, front))
        const nod = presses ? 0.1 : 0.22 - 0.2 * (breathes ? lowered : 0)
        dummy.setPose({
          blink: Math.max(-0.25, smooth(0.985, 0.997, Math.sin(time * 1.21 + i * 2.1))),
          gaze: [0, 0],
          mouth: 0.22 + (breathes ? 0.62 * smooth(line.breath - 0.2, line.sealed - 0.4, t) : 0.06 * Math.sin(time * 1.7 + i)),
          head: [0.05 * Math.sin(time * 0.7 + i), nod, [0.12, -0.2, 0.04][i] * come],
          breath: 0,
          raise: [raise + (presses ? pressed * 0.06 : 0), raise],
          bend: [presses ? 0.02 : 0.5, presses ? 0.02 : 0.5],
        })
      }
      glare.color.set(tint)
      glare.intensity = light * smooth(line.fall, line.gather[0], t) * (1 - 0.35 * lowered)
      glare.position.set(camera.position.x + lightAt[0], camera.position.y + lightAt[1], camera.position.z + lightAt[2])
    },
  }
}

/** ANM-84: 目を覚ますと、戸棚の中にいる。隣で畳まれていた人が、手を伸ばして、戸を閉める。 */
function createCupboard(library: SurfaceLibrary, glare: PointLight): FatalScene {
  const line = TIMELINE.cupboard
  const { left, right, top, bottom, doors: front, back, ajar, man: [mx, mz], approach, color: tint, light } = STAGE.cupboard
  const object = new Group()
  object.position.set(0, EYE, EYE_Z)
  const wood = library.material('wood', 0x7c6348)
  const [wide, tall, deep, board] = [right - left, top - bottom, back - front, 0.02]
  const [midX, midY, midZ] = [(left + right) / 2, (top + bottom) / 2, (front + back) / 2]
  const box = new Group()
  for (const [x, turned] of [[left - board / 2, true], [right + board / 2, true]] as const) addMesh(box, roundedBox([board, tall + board * 2, deep], 0.003, 0.9, turned), wood, [x, midY, midZ])
  for (const y of [bottom - board / 2, top + board / 2]) addMesh(box, roundedBox([wide, board, deep], 0.003, 0.9), wood, [midX, y, midZ])
  addMesh(box, roundedBox([wide, tall, board], 0.003, 0.9), wood, [midX, midY, back])
  mergeStatic(box)
  object.add(box)
  const half = wide / 2
  const doors = ([[left, 1], [right, -1]] as const).map(([x, s]) => {
    const door = new Group()
    door.position.set(x, midY, front - 0.012)
    addMesh(door, roundedBox([half - 0.003, tall + board, 0.02], 0.004, 0.9, true), wood, [(s * half) / 2, 0, 0])
    object.add(door)
    return door
  })
  const man = createFoldedMan(library)
  man.object.rotation.y = Math.PI / 2
  object.add(man.object)
  return {
    object,
    update(t, time) {
      const boxed = t >= line.wake
      box.visible = boxed
      man.object.visible = boxed
      for (const door of doors) door.visible = boxed
      glare.intensity = 0
      if (!boxed) return
      // 右の戸は勢いよく、左の戸は、引かれて少しずつ閉まる
      const pulled = smooth(line.pull, line.shut, t) ** 1.5
      const swing = smooth(line.slam - 0.35, line.slam, t) ** 2
      const open = [ajar[0] * (1 - pulled) * (1 + 0.03 * Math.sin(time * 1.4)), ajar[1] * (1 - swing)]
      doors[0].rotation.y = open[0]
      doors[1].rotation.y = -open[1]
      const come = smooth(line.raise, line.shut, t)
      man.object.position.set(mx + approach * come, bottom, mz)
      const raised = smooth(line.raise, line.raise + 1.3, t)
      const out = smooth(line.reach, line.pull - 0.1, t)
      // 閉まっていく戸の縁を、手が追う
      const edge: [number, number, number] = [mz - front - 0.02 + 0.2 * Math.sin(open[0]) * (1 - pulled), 0.3, left + half * Math.cos(open[0]) - 0.05 - mx - approach * come]
      man.setPose({
        blink: Math.max(1 - 1.3 * smooth(line.eyes, line.eyes + 0.18, t), 0),
        gaze: 0.1,
        gazeY: 0.1,
        mouth: 0.08 + 0.75 * smooth(line.shut + 0.1, line.shut + 0.7, t),
        raise: raised + 0.03 * Math.sin(t * 25) * raised * (1 - smooth(line.raise + 1.2, line.raise + 1.5, t)),
        breath: Math.sin(time * 2.3),
        reach: out,
        hand: edge,
        curl: 0.3 + 0.75 * smooth(line.pull - 0.25, line.pull, t),
      })
      // 戸の隙間から差す、テレビの光。閉まると、かすかな照り返しだけが残る
      glare.color.set(tint)
      const slit = Math.sin(Math.min(open[0], 1.2)) * 0.75 + Math.sin(open[1]) * 0.25
      glare.intensity = light * (0.12 + 0.88 * slit) * (0.9 + 0.1 * Math.sin(time * 13) * Math.sin(time * 7.7))
      glare.position.set(-0.13, EYE - 0.02, EYE_Z - 0.12)
    },
  }
}

/** 目出し帽の男の、足元から目までの高さ（m） */
const MASKED_EYE = 1.603

/** ANM-89: 窓にいなかった男。暗い部屋の隅で同じ目が開き、閉じるたびに移って、最後は目の前で覗き込んでいる。 */
function createDarkEyes(library: SurfaceLibrary, glare: PointLight): FatalScene {
  const line = TIMELINE.darkEyes
  const { lurk, at, turn, lean, skin, glow, lamp, color: tint, light } = STAGE.darkEyes
  const object = new Group()
  const man = createStandoffMan(library, skin)
  object.add(man.object)
  return {
    object,
    update(t, time, camera) {
      const { position: eye } = camera
      const close = t >= line.vanish + 0.4
      const [x, z, high] = lurk[t < line.reopen - 0.3 ? 0 : 1]
      const come = 0.25 * smooth(line.stare, line.grab, t) + smooth(line.grab, line.blackout, t) ** 2
      if (close) {
        man.object.position.set(at[0] - 0.4 * lean * come, at[1], at[2] + lean * come)
        man.object.rotation.y = turn
      } else {
        man.object.position.set(x, high - MASKED_EYE, z)
        man.object.rotation.y = Math.atan2(eye.x - x, eye.z - z)
      }
      // まぶたが上がりきるたびに、見開く
      const lids = (from: number, to: number): number => smooth(from, from + 0.5, t) * (1 - smooth(to - 0.16, to, t))
      const seen = close ? smooth(line.stare, line.stare + 0.09, t) : lids(line.open, line.shut) + lids(line.reopen, line.vanish)
      man.object.visible = t > line.dark && (!close || t > line.lit - 0.3)
      camera.updateMatrixWorld()
      man.setPose(time, {
        look: 1,
        turn: 0,
        frown: seen,
        blink: 1 - seen,
        sway: 0.012 * Math.sin(time * 1.3),
        raise: close ? 0.66 : 0,
        tilt: close ? 0.18 : 0,
      }, camera, close ? 1 + 0.12 * come : 0)
      const [level, pupil] = close ? glow.near : glow.far
      man.setGlow(seen * level, pupil)
      glare.color.set(tint)
      glare.intensity = close ? light * smooth(line.stare - 0.05, line.stare + 0.08, t) : 0
      glare.position.set(lamp[0], lamp[1], lamp[2])
    },
  }
}

/** ANM-90: 玄関のドアを破って突っ込んでくる、熊ではない何か。原点を敷居に合わせた動き（Burst）を使う。 */
function createBearBurst(glare: PointLight): FatalScene {
  const line = TIMELINE.bearBurst
  const { lead, haste, shards, speed, color: tint, light, lightAt } = STAGE.bearBurst
  const object = new Group()
  const beast = createBear('bearThing')
  if (beast) {
    const { position, rotation } = beast.object
    position.set(DOOR.x, 0, ROOM.frontZ)
    // 敷居から、後ずさった目の位置へまっすぐ来る
    rotation.y = Math.atan2(-0.05 - DOOR.x, EYE_Z - 0.75 - ROOM.frontZ)
    object.add(beast.object)
    beast.object.traverse((part) => {
      part.renderOrder = -1
    })
  }
  // ドア枠の周りから、壁の下地と塗料の欠片が飛ぶ
  const random = createRandom(951)
  const debris = new InstancedMesh(roundedBox([0.05, 0.03, 0.012], 0.002), new MeshStandardNodeMaterial({ color: 0x8c8880, roughness: 0.9 }), shards)
  debris.frustumCulled = false
  const pieces = Array.from({ length: shards }, () => {
    const side = random()
    const [x, y] = side < 0.35 ? [DOOR.x - DOOR.width / 2, random() * DOOR.height] : side < 0.6 ? [DOOR.x + DOOR.width / 2, random() * DOOR.height] : [DOOR.x + (random() - 0.5) * DOOR.width, DOOR.height]
    return {
      from: new Vector3(x, y, ROOM.frontZ - 0.02),
      push: new Vector3((random() - 0.5) * 2.4, random() * 1.6 - 0.2, -speed * (0.35 + random() * 0.75)),
      spin: new Vector3(random() * 18 - 9, random() * 18 - 9, random() * 18 - 9),
      size: 0.3 + random() ** 2 * 1.5,
    }
  })
  object.add(debris)
  const [matrix, place, turn, size, euler] = [new Matrix4(), new Vector3(), new Quaternion(), new Vector3(), new Euler()]
  return {
    object,
    update(t) {
      const since = t - line.burst
      if (beast) {
        // 閉まっている間は、ドアの向こうに隠れている
        beast.object.visible = t >= line.scratches[0]
        beast.pose('Burst', Math.max(since + lead, 0) * haste, false)
      }
      for (const [i, { from, push, spin, size: scale }] of pieces.entries()) {
        const flown = Math.max(since, 0)
        place.copy(from).addScaledVector(push, (1 - Math.exp(-flown * 1.6)) / 1.6)
        place.y = Math.max(place.y - 4.9 * flown ** 2, 0.012)
        const landed = Math.min(flown, 0.7)
        turn.setFromEuler(euler.set(spin.x * landed, spin.y * landed, spin.z * landed))
        debris.setMatrixAt(i, matrix.compose(place, turn, size.setScalar(since > 0 ? scale : 0)))
      }
      debris.instanceMatrix.needsUpdate = true
      if (t < line.burst) return
      // 部屋の中のわずかな灯が、迫ってくる口の中を照らす
      glare.color.set(tint)
      glare.intensity = light * smooth(0, 0.15, since)
      glare.position.set(...lightAt)
    },
  }
}

export interface FatalScenes {
  update(atmosphere: Atmosphere, elapsedSeconds: number, camera: Camera): void
}

/** ANM-96: 振り向いた隙に、目の前へ来ている神。立ったまま、顔を同じ高さまで下ろしてくる。 */
function createSpiritedAway(glare: PointLight, back: readonly Light[]): FatalScene {
  const line = TIMELINE.spiritedAway
  const { at, lamp, color: tint, light } = STAGE.spiritedAway
  const object = new Group()
  // 部屋の灯をすべて計算すると、顔だけで1枚の時間を使い切る。正面の灯と、背後のテレビの光だけで照らす
  const god = createVisitant('ghost', [glare, ...back])
  if (god) {
    object.add(god.object)
    god.object.position.set(at[0], at[1], EYE_Z + at[2])
  }
  return {
    object,
    update(t) {
      if (!god) return
      // 向き直る途中までは、いない
      god.object.visible = t >= line.back
      const seconds = t - line.loom
      god.pose('Loom', Math.min(0.75 + Math.max(seconds, 0) * (2.05 / (line.face - line.loom)), 2.8), false)
      const held = Math.max(t - line.face, 0)
      god.setMorph('eyesWide', smooth(0, 0.8, held))
      god.setMorph('browEyesOpen', smooth(0.7, 1.4, held))
      god.setMorph('smile', smooth(1.2, 2.6, held))
      glare.color.set(tint)
      glare.intensity = light * smooth(line.back, line.back + 0.3, t)
      glare.position.set(lamp[0], EYE + lamp[1], EYE_Z + lamp[2])
    },
  }
}

/** ANM-97 の、カピバラの居場所（X, Y, Z）。増える順。窓の外の6頭は、4度目に増えるときに現れる */
const HERD: readonly Vec3[] = [
  [0.86, 0, -1.55],
  [-0.62, 0, -1.3], [0.3, 0, -1.72],
  [1.35, 0, -1.15], [-1.35, 0.42, -0.9], [0.5, 0, -1.05], [-0.15, 0, -1.6], [1.5, 0, -0.35],
  [1.6, 0.98, -2.84], [1.86, 1.05, -2.98], [1.7, 1.42, -2.92], [1.46, 1.48, -3], [1.92, 1.58, -3.06], [-1.05, 0.42, -1.6], [-0.4, 0, -0.85], [0.95, 0, -0.6],
  [-1.5, 0.42, -1.75], [1.05, 0.5, -1.65], [0.1, 0, -0.75], [-0.7, 0.45, -1.55], [1.5, 0.52, -1], [1.35, 0, 0.15], [-0.95, 0.42, -0.35], [0.45, 0.5, -1.5], [-0.12, 0.5, -1.3], [1.66, 1.82, -3],
  [0.78, 0.5, -1.02], [-1.42, 0.92, -1.3], [-0.5, 0.52, -1], [0.2, 0.52, -0.92], [1.22, 1, -1.5], [0.72, 0.98, -1.62], [-0.95, 0.92, -1.72], [0.12, 1, -1.62], [-0.45, 0.98, -1.5], [1.2, 0.5, -0.45],
  [-1.25, 0.9, -0.62], [1.55, 1.05, -0.8], [0.5, 0.98, -1.12], [-0.08, 0.98, -1.05], [0.95, 1.42, -1.72], [-1.3, 1.4, -1.6], [0.4, 1.45, -1.68], [-0.25, 1.46, -1.62], [-0.75, 0.95, -0.95], [0.92, 0.98, -0.8],
  [-0.62, 0.5, -0.42], [0.62, 0.5, -0.42], [0.02, 0.48, -0.36], [-0.75, 1.42, -1.25], [0.75, 1.45, -1.2], [0.1, 1.48, -1.18], [-0.4, 0.98, -0.62], [0.42, 1, -0.6],
]

/** ANM-97: 部屋を埋めるカピバラ。どれも、こちらを見たまま動かない。明かりの途切れた間にだけ増える。 */
function createCapybaraFlood(library: SurfaceLibrary, glare: PointLight): FatalScene {
  const line = TIMELINE.capybaraFlood
  const { counts, lamp, color: tint, light, window: pane } = STAGE.capybaraFlood
  const herd = createCapybaraHerd(library, HERD.length, 0.22, true)
  const order = HERD.map((_, i) => i)
  return {
    object: herd.object,
    update(t, time, { position: eye }) {
      const step = line.near.filter((at) => t >= at).length
      const count = step === 0 ? 0 : counts[step - 1]
      const swell = smooth(line.rise, line.blackout, t)
      // 手前の物から描き、隠れる毛の計算を省く。まだいない物は、描かない
      const far = (i: number): number => (i < count ? Math.hypot(HERD[i][0] - eye.x, HERD[i][1] + 0.4 - eye.y, HERD[i][2] - eye.z) : Infinity)
      order.sort((a, b) => far(a) - far(b))
      for (const [slot, i] of order.entries()) {
        if (i >= count) continue
        const [x, y, z] = HERD[i]
        const size = 0.9 + 0.17 * Math.sin(i * 5.1)
        // 満ちた後も、奥から押されて、顔が目の前まで詰まってくる
        const near = z > -2.2 ? 1 : 0
        const at: Vec3 = [x * (1 - 0.12 * swell * near), y + 0.1 * swell * near + 0.004 * Math.sin(time * 1.9 + i), z - 0.1 + 0.13 * swell * near]
        const [dx, dz] = [eye.x - at[0], eye.z - at[2]]
        // 高い所の物は、うつむいてこちらを見下ろす
        const over = Math.max(at[1] + 0.55 - eye.y, -0.3)
        // 目は顔の横にある。近い物ほど横を向き、片目でこちらを見る
        const aside = (i % 2 === 0 ? 0.95 : -0.95) * smooth(1.7, 1.1, Math.hypot(dx, dz)) * near
        herd.put(slot, at, Math.atan2(dx, dz) + aside + 0.12 * Math.sin(i * 3.7), size, Math.atan2(over, Math.hypot(dx, dz)) * 0.7)
      }
      herd.commit(count)
      glare.color.set(tint)
      const outside = t > line.glance && t < line.back
      glare.intensity = line.near.some((at) => t > at - line.flicker && t < at) ? 0 : light * (outside ? 0.8 * smooth(line.near[3], line.near[3] + 0.1, t) : smooth(line.near[4], line.near[6], t))
      if (outside) glare.position.set(...pane)
      else glare.position.set(eye.x + lamp[0], eye.y + lamp[1], eye.z + lamp[2])
    },
  }
}

/** 専用の見せ場がある結末を、まとめて受け持つ。glare は haunting.ts と共有する照明（灯を増やすと全体が重くなるため）、windowBreak も haunting.ts と共有する窓ガラス。 */
export function createFatalScenes(scene: Scene, library: SurfaceLibrary, glare: PointLight, { wallpaper, town }: RoomSurfaces, windowBreak: WindowBreak, screen: Mesh<PlaneGeometry>, picture: Texture): FatalScenes {
  const noiseAt = createNoiseVolume()
  const scenes: Record<StagedEnding, FatalScene> = {
    wallEyes: createWallEyes(glare, noiseAt, wallpaper),
    signWorker: createWorkerScene(library, glare),
    lastTrain: createLastTrain(library, glare, wallpaper),
    ceilingShade: createCeilingShade(glare),
    roomFire: createRoomFire(glare, noiseAt),
    sealedFace: createSealedFace(noiseAt),
    drainHair: createDrainHairScene(),
    mannequins: createMannequinCrowd(library, glare),
    flatline: createFlatline(glare, screen),
    skyEye: createWindowEye(glare, windowBreak),
    resuscitation: createResuscitation(library, glare),
    cupboard: createCupboard(library, glare),
    darkEyes: createDarkEyes(library, glare),
    bearBurst: createBearBurst(glare),
    abduction: createAbduction(glare, wallpaper),
    spiritedAway: createSpiritedAway(glare, scene.children.filter((child) => child instanceof SpotLight)),
    capybaraFlood: createCapybaraFlood(library, glare),
    drowned: createDrowned(glare, screen, picture),
    airRaid: createAirRaid(glare, noiseAt, town, windowBreak),
  }
  const entries = Object.entries(scenes)
  for (const [, { object }] of entries) scene.add(asGhost(object))
  return {
    update(atmosphere, elapsedSeconds, camera) {
      const { staged } = atmosphere
      for (const [id, { object }] of entries) object.visible = id === staged?.ending
      if (staged) scenes[staged.ending].update(staged.seconds, elapsedSeconds, camera)
    },
  }
}
