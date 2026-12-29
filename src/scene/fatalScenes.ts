import {
  AdditiveBlending,
  type Camera,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  PlaneGeometry,
  type PointLight,
  type Scene,
  type Texture,
  Vector3,
} from 'three/webgpu'
import { color, mix, mx_fractal_noise_float, mx_noise_float, screenUV, sin, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl'
import type { StagedEnding } from '../anomaly/anomalies.ts'
import { type Atmosphere, TIMELINE } from '../anomaly/escalation.ts'
import { ANOMALY_TIMING } from '../broadcast/broadcastConfig.ts'
import { addMesh, clamp01, smooth, type SurfaceLibrary } from '../broadcast/kit.ts'
import { createSignWorker, type SignWorkerModel } from '../broadcast/models/characters.ts'
import { createExcavatorArm } from '../broadcast/models/excavator.ts'
import { createLongHair } from '../broadcast/models/longHair.ts'
import { createPedestrian, TURNING_PEDESTRIAN } from '../broadcast/models/people.ts'
import { createShade } from '../broadcast/models/props.ts'
import { createGhostTrain, TRAIN } from '../broadcast/models/train.ts'
import { createAirRaid } from './airRaid.ts'
import { createFire, type Flame } from './fire.ts'
import { createHallucination } from './hallucination.ts'
import { createNoiseVolume, type NoiseVolume } from './noiseVolume.ts'
import { createRandom } from '../broadcast/textures.ts'
import { DOOR, ROOM } from './room.ts'
import type { RoomSurfaces } from './roomSurfaces.ts'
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

export interface FatalScenes {
  update(atmosphere: Atmosphere, elapsedSeconds: number, camera: Camera): void
}

/** 専用の見せ場がある結末を、まとめて受け持つ。glare は haunting.ts と共有する照明（灯を増やすと全体が重くなるため）、windowBreak も haunting.ts と共有する窓ガラス。 */
export function createFatalScenes(scene: Scene, library: SurfaceLibrary, glare: PointLight, { wallpaper, town }: RoomSurfaces, windowBreak: WindowBreak): FatalScenes {
  const noiseAt = createNoiseVolume()
  const scenes: Record<StagedEnding, FatalScene> = {
    wallEyes: createWallEyes(glare, noiseAt, wallpaper),
    signWorker: createWorkerScene(library, glare),
    lastTrain: createLastTrain(library, glare, wallpaper),
    ceilingShade: createCeilingShade(glare),
    roomFire: createRoomFire(glare, noiseAt),
    sealedFace: createSealedFace(noiseAt),
    drainHair: createDrainHairScene(),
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
