import {
  AmbientLight,
  BackSide,
  Box3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  FogExp2,
  Group,
  HemisphereLight,
  type InstancedMesh,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  type Object3D,
  PlaneGeometry,
  PointLight,
  Scene,
  Shape,
  SphereGeometry,
  type Texture,
  TorusGeometry,
} from 'three/webgpu'
import {
  color,
  float,
  fract,
  mix,
  mx_cell_noise_float,
  mx_fractal_noise_float,
  positionLocal,
  smoothstep,
  time as timeNode,
  uniform,
  vec3,
} from 'three/tsl'
import { projectUv, roundedBox, sheet } from '../scene/shapes.ts'
import { ANOMALY_TIMING, QUALITY } from './broadcastConfig.ts'
import { addCable, addMesh, clamp01, type CameraSet, createSpot, type Cut, FieldCamera, freezeShadows, glow, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3, worldBox } from './kit.ts'
import { createCity } from './models/city.ts'
import {
  createApartment,
  createBalloonLight,
  createBridge,
  createGantry,
  createPlatform,
  createRevetment,
  createRiverWater,
  createTelescope,
  createWaterGauge,
  createWorkTruck,
  OWN_WINDOW,
} from './models/infrastructure.ts'
import { createBareTree, createBrokenBench, createCapybaras, createMemorial, createParkFence, createStraw } from './models/park.ts'
import { createPedestrian, type PedestrianModel, TURNING_PEDESTRIAN } from './models/people.ts'
import { createLensPrints, createMeteor, createMushroomCloud } from './models/phenomena.ts'
import {
  createAdBalloon,
  createApologySign,
  createBicycle,
  createBin,
  createCagePanel,
  createCrates,
  createDuck,
  createEdgeHands,
  createCurveMirror,
  createGarbageSpot,
  createGiant,
  createHangingShade,
  createJizoShrine,
  createKadomatsu,
  createMessageBoard,
  createNobori,
  createLifebuoy,
  createNoticeStand,
  createOfficeFront,
  createPlanter,
  createPlatformBench,
  createPlatformDisplay,
  createPopulationSign,
  createRadioTower,
  createRiverBoard,
  createPostBox,
  createRoadCrack,
  createSandbags,
  createStopSign,
  createStreetClock,
  createStreetVision,
  createWaders,
  createSwing,
  createTanuki,
  type PropModel,
} from './models/props.ts'
import type { ZombieFactory } from './models/zombie.ts'
import {
  addPowerLines,
  addRod,
  createBlockWall,
  createConeBar,
  createHouse,
  createLanterns,
  createRain,
  createShop,
  createStreetLamp,
  createTrafficCone,
  createUtilityPole,
  createVendingMachine,
  createWetGround,
  updateRain,
  type WetGround,
} from './models/street.ts'
import { createMoon } from './models/moon.ts'
import { createGhostTrain } from './models/train.ts'
import type { SceneId, ShotId } from './newsFeed.ts'
import { createPicture } from './textures.ts'
import { clockSeconds, type TvEffect } from './tvCanvas.ts'

export interface FieldState {
  time: number
  cut: Cut
  /** 今の異変が現れてからの秒数 */
  effectSeconds: number
  shot: ShotId | null
  effect: TvEffect | null
  /** 番組が始まってからの秒数。街頭時計を画面右上の時刻に合わせる */
  broadcastSeconds: number
}

/** view は放送に出ているカメラ。view・exposure・saturation は、カット割り・構図・異変に応じて update が切り替える。 */
export interface FieldScene {
  scene: Scene
  view: FieldCamera
  /** 露出と彩度。中継機材ごとの画の違いを出す */
  exposure: number
  saturation: number
  /** 小物の異変が起きる物の範囲（シーン内の位置）。画面上の判定は、放送に出ているカメラで投影して求める */
  props?: Readonly<Partial<Record<TvEffect, Box3>>>
  update(state: FieldState): void
  /** 濡れた路面と、その反射の解像度。反射を使うシーンだけが持つ */
  mirror?: Mesh
  setReflectionScale?(scale: number, sharpen: number): void
  holdReflection?(held: boolean): void
  dispose(): void
}

interface Sky {
  /** いずれも 0〜1。day: 真昼の青空 / stars: 星 / blaze: 地平から広がる炎の色 */
  set(levels: { day?: number; stars?: number; blaze?: number }): void
}

/** 街明かりで下側が染まった、雲のある夜空。 */
function addSky(scene: Scene, zenith: number, horizon: number, cloud: number): Sky {
  const day = uniform(0)
  const stars = uniform(0)
  const blaze = uniform(0)
  const material = new MeshBasicNodeMaterial({ side: BackSide, fog: false, depthWrite: false })
  const direction = positionLocal.normalize()
  const up = direction.y.max(0)
  const base = mix(color(horizon), color(zenith), smoothstep(0, 0.42, up))
  // 雲は頭上に広がる平らな層なので、地平へ近づくほど横に薄く重なって見える
  const layer = direction.xz.div(up.add(0.16)).mul(1.15)
  const noise = mx_fractal_noise_float(vec3(layer.x.add(timeNode.mul(0.006)), up.mul(1.5), layer.y), 5)
  const density = smoothstep(-0.08, 0.5, noise)
  // 街明かりは雲の薄い縁を通り、厚い所は暗く沈む
  const clouds = density.mul(density.mul(-0.75).add(1.35)).mul(cloud).mul(float(1).sub(up))
  // 星は方角を細かい升目に分け、ごく一部の升目の中心にだけ置く
  const cell = direction.mul(170)
  const seed = mx_cell_noise_float(cell)
  const star = smoothstep(0.965, 1, seed)
    .mul(smoothstep(0.34, 0.05, fract(cell).sub(0.5).length()))
    .mul(float(1).sub(clouds.min(1)))
    .mul(stars)
  const night = base.add(color(horizon).mul(clouds)).add(vec3(0.8, 0.9, 1.1).mul(star).mul(1.6))
  const burning = night.add(color(0xff5a1c).mul(blaze).mul(smoothstep(0.75, 0, up)).mul(clouds.mul(0.8).add(0.35)))
  const noon = mix(mix(color(0x86b4dc), color(0x2f74c4), smoothstep(0, 0.5, up)), color(0xffffff), clouds.min(1).mul(0.7))
  material.colorNode = mix(burning, noon, day)
  const sky = new Mesh(new SphereGeometry(700, 48, 24), material)
  // 建物などに隠れる所の雲を計算せずに済むよう、不透明な物の最後に描く
  sky.renderOrder = 1
  scene.add(sky)
  return {
    set(levels) {
      day.value = levels.day ?? 0
      stars.value = levels.stars ?? 0
      blaze.value = levels.blaze ?? 0
    },
  }
}

function baseScene(fogColor: number, density: number): Scene {
  const scene = new Scene()
  scene.background = new Color(fogColor)
  scene.fog = new FogExp2(fogColor, density)
  return scene
}

/** 蛍光灯の寿命のような、不規則なちらつき。 */
function flicker(time: number, seed: number): number {
  const slow = Math.sin(time * 0.7 + seed) + Math.sin(time * 1.9 + seed * 2)
  if (slow < 0.9) return 1
  return Math.sin(time * 43 + seed) * Math.sin(time * 17) > -0.1 ? 1 : 0.15
}

/** 0→1→0 と変わる閃光。at に始まり、seconds かけて消える。 */
function flash(seconds: number, at: number, fade: number): number {
  return smooth(at, at + 0.07, seconds) * (1 - smooth(at + fade * 0.3, at + fade, seconds))
}

/** 影と描画をまとめられるよう、異変の起きない小物を向きを付けて置く。 */
function place(parent: Object3D, object: Group, position: Vec3, turn = 0): void {
  object.position.set(...position)
  object.rotation.y = turn
  parent.add(object)
}

/** 動く物の範囲を、今の位置に合わせて測り直す。 */
function track(box: Box3, object: Object3D): void {
  object.updateWorldMatrix(true, true)
  box.setFromObject(object)
}

/** 置いた物がシーンの中で占める範囲。隠してある異変の姿も含む。 */
function boundsOf(object: Object3D): Box3 {
  object.updateWorldMatrix(true, true)
  return new Box3().setFromObject(object)
}

/** NRM-01 / 04 / 05・ANM-02 / 03 / 26 / 43〜45 / 52〜54 ほか: 屋上から見た市街地。office は高層ビル街。 */
function createCityScene(library: SurfaceLibrary, office: boolean): FieldScene {
  const scene = baseScene(office ? 0x1a2030 : 0x232430, office ? 0.0036 : 0.0042)
  const sky = addSky(scene, 0x04060d, office ? 0x3a3b4e : 0x4c3f48, 0.9)
  const ambient = new HemisphereLight(0x55689a, 0x7a5638, 2.1)
  scene.add(ambient)
  const moon = new DirectionalLight(0x8fa8d8, 0.7)
  moon.position.set(-120, 160, 60)
  scene.add(moon)
  const city = createCity(library, office ? { seed: 90, depth: 360, scale: 1.75, bare: [-21, -77] } : { seed: 31, depth: 420, scale: 0.8 })
  scene.add(city.object)

  // 手前: 中継カメラを置いた屋上の手すりと設備
  const roof = new Group()
  const eye = office ? 58 : 42
  const metal = library.material('paintedMetal', 0x8b9094, 0.6)
  addMesh(roof, worldBox(40, 0.5, 6, 3), library.material('concrete', 0x9b9c9e), [0, eye - 3.1, 21])
  addMesh(roof, worldBox(40, 0.7, 0.3, 3), library.material('concrete', 0xaaa9a4), [0, eye - 2.55, 18])
  for (const y of [-1.35, -1.75]) addMesh(roof, worldBox(40, 0.05, 0.05), metal, [0, eye + y, 18])
  for (let x = -19; x < 20; x += 1.9) addMesh(roof, worldBox(0.05, 1, 0.05), metal, [x, eye - 1.8, 18])
  scene.add(roof)
  const work = new PointLight(0xffd0a0, 14, 16)
  work.position.set(-6, eye + 1.5, 22)
  scene.add(work)

  if (office) {
    // 異変の起きる建物。位置は街並み（seed 90）のビルの正面に合わせてある。街並みを変えたら置き直す
    const front = createOfficeFront(18, 25.2)
    place(scene, front.object, [-21.1, 48.8, -71.1])
    const vision = createStreetVision(library)
    place(scene, vision.object, [-21.8, 54.6, -110.9])
    const tower = createRadioTower(92)
    place(scene, tower, [5, 0, -330])
    const giant = createGiant()
    place(scene, giant.object, [-3, 0, -320])
    const giantBounds = new Box3()
    const views: CameraSet = [
      new FieldCamera(34, [0, eye, 24], [-6, 50, -140], 0.7),
      new FieldCamera(20, [7, eye + 0.4, 21], [-16, 47, -140], 0.5),
      new FieldCamera(44, [-13, eye + 0.3, 23.6], [8, 44, -140], 0.7),
    ]
    const field: FieldScene = {
      scene,
      view: views[0],
      exposure: 1.15,
      saturation: 1,
      props: { roomOnVision: boundsOf(vision.target), crowdedWindows: boundsOf(front.target), giant: giantBounds },
      update({ time, cut, effectSeconds, effect }) {
        field.view = views[cut.camera]
        field.view.update(time, cut.seconds)
        city.update(time)
        vision.setCorrupted(effect === 'roomOnVision')
        front.setCorrupted(effect === 'crowdedWindows')
        giant.update(effect === 'giant' ? effectSeconds : null)
        if (effect === 'giant') track(giantBounds, giant.target)
      },
      dispose() {},
    }
    return field
  }

  // 望遠鏡ごしに夜空を見上げる構図
  const telescope = createTelescope(library)
  mergeStatic(telescope)
  markDynamic(telescope)
  telescope.position.set(0.72, eye - 1.62, 19.4)
  scene.add(telescope)
  const observing = new PointLight(0xffb48a, 0, 6)
  observing.position.set(0.1, eye + 0.6, 20.6)
  scene.add(observing)
  const cityViews: CameraSet = [
    new FieldCamera(36, [0, eye, 24], [-4, 31, -140], 0.7),
    new FieldCamera(25, [8, eye + 0.5, 21], [-6, 34, -140], 0.5),
    new FieldCamera(46, [-13, eye + 0.2, 23.6], [2, 32, -140], 0.7),
  ]
  const skyViews: CameraSet = [
    new FieldCamera(46, [2.2, eye + 0.2, 23.7], [-10, 74, -140], 0.5),
    new FieldCamera(40, [1.7, eye - 0.7, 22.2], [-32, 84, -140], 0.4),
    new FieldCamera(56, [3.4, eye + 0.5, 23.8], [-36, 66, -140], 0.6),
  ]

  // 異変の起きる小物: 人口の看板（街並み seed 31 のビルの屋上に合わせてある）・アドバルーン・天文台の月
  const sign = createPopulationSign(library)
  place(scene, sign.object, [-19.6, 33.9, -131])
  const balloon = createAdBalloon(library, 4.6)
  place(scene, balloon.object, [12, 50, -130], -0.08)
  const nightMoon = createMoon(24)
  place(scene, nightMoon.object, [0, 267, -556])
  nightMoon.object.lookAt(0, eye, 24)
  const moonBounds = new Box3()

  const cloud = createMushroomCloud()
  cloud.object.position.set(-9, 0, -250)
  const meteor = createMeteor()
  meteor.object.scale.setScalar(44)
  scene.add(cloud.object, meteor.object)
  // 爆発と隕石が街を照らす光
  const blaze = new DirectionalLight(0xff8038, 0)
  blaze.position.set(-40, 120, -40)
  scene.add(blaze)

  const windows: { material: MeshStandardNodeMaterial; intensity: number }[] = []
  for (const lit of [city.object, sign.object, balloon.object]) {
    lit.traverse((part) => {
      if (part instanceof Mesh && part.material instanceof MeshStandardNodeMaterial && part.material.emissiveMap) {
        windows.push({ material: part.material, intensity: part.material.emissiveIntensity })
      }
    })
  }
  const fog = new FogExp2(0x232430, 0.0042)
  scene.fog = fog
  const [fogNight, fogFire] = [new Color(0x232430), new Color(0x6b2a14)]
  const [skyNight, skyFire] = [new Color(0x55689a), new Color(0xc06038)]

  const field: FieldScene = {
    scene,
    view: cityViews[0],
    exposure: 1.3,
    saturation: 1,
    props: { populationOne: boundsOf(sign.target), grinningBalloon: boundsOf(balloon.target), moonFace: moonBounds },
    update({ time, cut, effectSeconds: t, shot, effect }) {
      const upward = shot === 'sky'
      field.view = (upward ? skyViews : cityViews)[cut.camera]
      field.view.update(time, cut.seconds)
      city.update(time)
      telescope.visible = upward
      nightMoon.object.visible = upward
      balloon.object.visible = !upward
      balloon.object.rotation.z = Math.sin(time * 0.5) * 0.02
      sign.setCorrupted(effect === 'populationOne')
      balloon.setCorrupted(effect === 'grinningBalloon')
      nightMoon.setCorrupted(effect === 'moonFace')
      nightMoon.update(effect === 'moonFace' ? t : null)
      if (effect === 'moonFace') track(moonBounds, nightMoon.target)
      observing.intensity = upward ? 5 : 0

      const { blastDelay, blastFlashSeconds, cloudSeconds, meteorSeconds } = ANOMALY_TIMING
      const blasted = effect === 'mushroomCloud' && t >= blastDelay
      cloud.setProgress(blasted ? (t - blastDelay) / cloudSeconds : null)
      // 落下は次第に速くなり、地表へ真っ直ぐ向かう
      const fall = effect === 'meteor' ? clamp01(t / meteorSeconds) : null
      meteor.setProgress(fall)
      if (fall !== null) meteor.object.position.set(-19, 262 - 226 * fall ** 1.35, -262)

      const fire = blasted ? 0.55 + 0.45 * Math.exp((blastDelay - t) * 0.5) : fall === null ? 0 : fall ** 1.6 * 0.9
      const burst = blasted ? flash(t, blastDelay, blastFlashSeconds) : fall === null ? 0 : smooth(meteorSeconds - 0.12, meteorSeconds, t)
      sky.set({ stars: upward ? 1 : 0, blaze: fire })
      blaze.intensity = fire * 3.2
      ambient.color.lerpColors(skyNight, skyFire, fire * 0.7)
      fog.color.lerpColors(fogNight, fogFire, fire * 0.8)
      // 爆心に近い街は一斉に停電する
      const power = blasted ? 0.12 : 1
      for (const { material, intensity } of windows) material.emissiveIntensity = intensity * power
      field.exposure = 1.3 + burst * 60
    },
    dispose() {},
  }
  return field
}

/** ANM-07 の通行人。at は立ち止まる位置（X, Z）、facing は体の向き。先頭の1人だけが振り向く。 */
const CROWD: readonly { at: readonly [number, number]; facing: number; coat: number; umbrella: boolean }[] = [
  { at: [0.72, 1.7], facing: 2.95, coat: TURNING_PEDESTRIAN.coat, umbrella: false },
  { at: [-0.75, -0.3], facing: 3.3, coat: 0x5a4632, umbrella: false },
  { at: [1.75, -0.9], facing: 0.1, coat: 0x2d3d55, umbrella: false },
  { at: [-1.9, -2], facing: 0.25, coat: 0x6a5f55, umbrella: true },
  { at: [0.35, -2.7], facing: 3.05, coat: 0x4c1f24, umbrella: true },
  { at: [-0.8, -4.4], facing: -0.1, coat: 0x2a2c30, umbrella: false },
  { at: [1.5, -4.9], facing: 3.2, coat: 0x55606a, umbrella: true },
  { at: [-2.4, -6.2], facing: 3, coat: 0x31343c, umbrella: false },
  { at: [0.1, -7.6], facing: 0.15, coat: 0x6b5a3c, umbrella: true },
  { at: [-1.3, -9.4], facing: 3.3, coat: 0x28333f, umbrella: false },
]

/** NRM-02・ANM-07 / 08 / 14 / 23 / 31〜33: 雨上がりの商店街。提灯が揺れ、路面に赤い光が伸びる。 */
function createShoppingStreet(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x0d0a0e, 0.022)
  const sky = addSky(scene, 0x040509, 0x241a20, 0.5)
  const ambient = new HemisphereLight(0x36425f, 0x3a1d12, 0.75)
  scene.add(ambient)
  const ground = createWetGround(library, 9, 90, 0.4, true)
  ground.object.position.z = -32
  scene.add(ground.object)

  const names: readonly (readonly [string, string])[] = [
    ['丸福青果店', '#1d6b3a'], ['喫茶こもれび', '#6b3a1d'], ['山田時計店', '#1f3f7a'],
    ['肉のたけだ', '#a31f22'], ['さくら薬局', '#1b7a86'], ['はきもの大和屋', '#4b2a66'],
    ['中村書店', '#244c8c'], ['御菓子司 松月', '#7a2b3a'], ['田中電器', '#b0561a'], ['理容ミナト', '#2a5f9c'],
  ]
  names.forEach(([name, sign], i) => {
    const left = i % 2 === 0
    const shop = createShop(library, { width: 6.4, name, sign, lit: i % 5 !== 3, seed: 60 + i })
    shop.position.set(left ? -4.4 : 4.4, 0, -2 - Math.floor(i / 2) * 6.6)
    if (!left) shop.rotation.y = Math.PI
    scene.add(shop)
  })
  for (const side of [-1, 1]) {
    addMesh(scene, worldBox(0.9, 0.12, 60, 1.6), library.material('concrete', 0x8b8a88), [side * 4.05, 0.06, -26])
  }
  const machine = createVendingMachine(library, 0xb8bcc0, 8)
  machine.position.set(-3.95, 0.12, -6.4)
  machine.rotation.y = Math.PI / 2
  scene.add(machine)
  const machineLight = new PointLight(0xd8ecff, 7, 7, 1.8)
  machineLight.position.set(-3, 1.4, -6.4)
  scene.add(machineLight)

  // 異変の起きる小物: のぼり旗の列（中央だけ）・街頭時計・郵便ポスト
  const banners = ([[-3.5, -9.6], [-3.1, -11.2], [-2.7, -12.8]] as const).map(([x, z], i) => {
    const nobori = createNobori(library, '大売出', i === 1 ? '人売出' : undefined)
    place(scene, nobori.object, [x, 0, z], 0.35)
    return nobori
  })
  const clock = createStreetClock(library)
  place(scene, clock.object, [3.1, 0, -10], -0.25)
  const postBox = createPostBox(library)
  place(scene, postBox.object, [-3.3, 0, -8.1], 0.5)
  // 店先を埋める小物
  place(scene, createCrates(library), [-3.35, 0, -3.6], 0.1)
  place(scene, createTanuki(), [3.3, 0, -7.4], -0.6)
  place(scene, createBicycle(library, 0x2f5a8a), [3.25, 0, -12.6], 0.25)
  for (const z of [-14.6, -16.4]) place(scene, createKadomatsu(library), [3.4, 0, z])
  for (const [x, z, h] of [[-3.4, -4.9, 0.8], [-3.5, -5.4, 0.62], [3.4, -8.6, 0.85]] as const) place(scene, createPlanter(library, h), [x, 0, z])

  // 通りを横切る提灯の列
  const cord = new MeshStandardNodeMaterial({ color: 0x0c0a09, roughness: 0.7 })
  const hung: { at: Vec3; turn: number; label: number; phase: number }[] = []
  const lamps: Vec3[] = []
  const lanternLights: PointLight[] = []
  for (let row = 0; row < 9; row++) {
    const z = -3 - row * 4
    addCable(scene, [-4.3, 5, z], [4.3, 5, z], 0.55, 0.012, cord)
    for (let i = 0; i < 7; i++) {
      const t = (i + 0.5) / 7
      hung.push({ at: [-4.3 + t * 8.6, 5 - 0.55 * 4 * t * (1 - t), z], turn: i * 1.3 + row, label: i + row, phase: i * 0.7 + row * 1.9 })
    }
    if (row < 5) {
      const light = new PointLight(0xff7a48, 17, 13, 1.7)
      light.position.set(row % 2 ? 1.4 : -1.4, 3.9, z)
      scene.add(light)
      lanternLights.push(light)
    }
    lamps.push([0, 4.2, z])
  }
  const lanterns = createLanterns(library, hung)
  scene.add(lanterns.object)
  const street = createStreetLamp(0xdfeaff, 60, 5.6)
  street.object.position.set(-3.5, 5.7, -11.5)
  scene.add(street.object)

  const rain = createRain(3200, [0, 3.5, -14], [9, 8, 36], [...lamps, [-3.5, 5.4, -11.5]])
  scene.add(rain)

  // ANM-07: 途中で歩みを止める通行人
  const crowd = markDynamic(new Group())
  const walkers = CROWD.map(({ at, facing, coat, umbrella }, i) => {
    const person = createPedestrian(library, i === 0 ? TURNING_PEDESTRIAN : { coat, umbrella, detail: 56 })
    person.object.rotation.y = facing
    crowd.add(person.object)
    return { person, at, facing, pace: 0.95 + ((i * 7) % 5) * 0.08 }
  })
  scene.add(crowd)
  // 手前の店先からの明かり。振り向く顔を浮かび上がらせる
  const fill = new PointLight(0xffe6c4, 0, 9, 1.6)
  fill.position.set(2.2, 2.3, 4.9)
  scene.add(fill)

  // ANM-08: 真昼の日差し。照明の数が変わらないよう、普段は明るさ 0 で置いておく
  const sun = new DirectionalLight(0xfff0d2, 0)
  sun.position.set(9, 17, 0)
  sun.target.position.set(0, 0, -12)
  sun.castShadow = true
  sun.shadow.mapSize.set(QUALITY.shadowMapSize, QUALITY.shadowMapSize)
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 0.5, far: 60 })
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.04
  scene.add(sun, sun.target)
  const glowing: { material: MeshStandardNodeMaterial; intensity: number }[] = []
  lanterns.object.traverse((part) => {
    if (part instanceof Mesh && part.material instanceof MeshStandardNodeMaterial && part.material.emissiveIntensity > 1) {
      glowing.push({ material: part.material, intensity: part.material.emissiveIntensity })
    }
  })
  const fog = new FogExp2(0x0d0a0e, 0.022)
  scene.fog = fog
  const [fogNight, fogDay] = [new Color(0x0d0a0e), new Color(0x8fb0c8)]
  const [skyNight, skyDay] = [new Color(0x36425f), new Color(0xbcd8f4)]
  const [bounceNight, bounceDay] = [new Color(0x3a1d12), new Color(0x8c8274)]

  // どのカメラにも、立ち止まる通行人の先頭が映る
  const views: CameraSet = [
    new FieldCamera(41, [1.3, 1.55, 6.2], [-0.8, 2.5, -12]),
    new FieldCamera(41, [2.4, 3.1, 8.2], [-1.6, 1.2, -8], 0.5),
    new FieldCamera(30, [-0.5, 1.25, 7.4], [0.7, 2.1, -10], 0.7),
  ]
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.05,
    saturation: 1.02,
    props: { bannerText: boundsOf(banners[1].target), reverseClock: boundsOf(clock.target), blackPostBox: boundsOf(postBox.target) },
    update({ time, cut, effectSeconds, effect, broadcastSeconds }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      updateRain(rain, time, 8)

      banners[1].setCorrupted(effect === 'bannerText')
      postBox.setCorrupted(effect === 'blackPostBox')
      clock.setTime(clockSeconds(broadcastSeconds) - (effect === 'reverseClock' ? effectSeconds * ANOMALY_TIMING.clockRewindRate : 0))

      const day = effect === 'midnightSun' ? 1 : 0
      sky.set({ day })
      sun.intensity = day * 5.2
      ambient.intensity = 0.75 + day * 1.5
      ambient.color.lerpColors(skyNight, skyDay, day)
      ambient.groundColor.lerpColors(bounceNight, bounceDay, day)
      fog.color.lerpColors(fogNight, fogDay, day)
      fog.density = day ? 0.008 : 0.022
      rain.visible = day === 0 && QUALITY.rainScale > 0
      street.setLevel(1 - day)
      for (const light of lanternLights) light.intensity = 17 * (1 - day)
      for (const { material, intensity } of glowing) material.emissiveIntensity = intensity * (1 - day * 0.94)

      crowd.visible = effect === 'frozenCrowd'
      fill.intensity = crowd.visible ? 26 : 0
      if (crowd.visible) {
        const { crowdFreeze, crowdTurnDelay, crowdTurnSeconds } = ANOMALY_TIMING
        const left = Math.max(crowdFreeze - effectSeconds, 0)
        walkers.forEach(({ person, at, facing, pace }, i) => {
          person.object.position.set(at[0] - Math.sin(facing) * pace * left, 0, at[1] - Math.cos(facing) * pace * left)
          // 踏み出した姿勢のまま止まる
          person.setWalk(i * 1.7 + 0.9 - left * pace * 5.2)
        })
        const turn = smooth(crowdTurnDelay, crowdTurnDelay + crowdTurnSeconds, effectSeconds)
        const [lead] = walkers
        // 放送に出ているカメラを見る。カメラが切り替わっても、顔はこちらを向いている
        const { x, z } = field.view.camera.position
        const toCamera = Math.atan2(x - lead.at[0], z - lead.at[1])
        lead.person.turnHead(turn * (Math.PI * 2 - lead.facing + toCamera))
        lead.person.head.setExpression({ blink: 0, mouth: 0, warp: turn * 0.1, gaze: 0 })
      }
      lanterns.sway(time)
    },
    mirror: ground.mirror,
    setReflectionScale: ground.setReflectionScale,
    holdReflection: ground.holdReflection,
    dispose: () => ground.dispose(),
  }
  return field
}

/** NRM-06・ANM-01 / 05 / 16 / 18 / 22 / 25 / 34〜36: 防犯カメラが見下ろす住宅街。人影は左端の電柱の陰から現れる。 */
function createResidential(library: SurfaceLibrary, createZombie: ZombieFactory): FieldScene {
  const scene = baseScene(0x11151d, 0.026)
  addSky(scene, 0x030509, 0x171a22, 0.4)
  scene.add(new HemisphereLight(0x5a6c90, 0x2a2620, 1.7))
  const ground: WetGround = createWetGround(library, 7.4, 80, 0.27, true)
  ground.object.position.z = -28
  scene.add(ground.object)

  const paint = new MeshStandardNodeMaterial({ ...library.get('concrete'), color: 0xe6e6e0 })
  for (const x of [-2.35, 2.35]) {
    const line = addMesh(scene, new PlaneGeometry(0.13, 70), paint, [x, 0.006, -28], [-Math.PI / 2, 0, 0])
    line.castShadow = false
  }
  const wallTints = [0xc9bfa8, 0xaab2b4, 0xbfa995, 0xb7b9a8]
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const z = 1 - i * 9.4 - (side > 0 ? 3 : 0)
      const house = createHouse(library, { width: 7.4, depth: 7, wall: wallTints[(i + (side > 0 ? 2 : 0)) % 4], seed: 11 + i * 3 + side, litWindows: [1, 0, 2, 1, 0][(i + (side > 0 ? 1 : 0)) % 5] })
      house.position.set(side * 5.7, 0, z)
      if (side > 0) house.rotation.y = Math.PI
      scene.add(house)
      const wall = createBlockWall(library, 6.6, 1.25)
      wall.position.set(side * 3.85, 0, z + 1)
      scene.add(wall)
    }
    addMesh(scene, worldBox(0.3, 0.05, 70, 1.2), library.material('concrete', 0x8d8c86), [side * 3.55, 0.025, -28])
  }

  const poles: Vec3[] = [[-3.1, 0, -4.2], [-3.1, 0, -27], [3.2, 0, -16]]
  poles.forEach((at, i) => {
    const pole = createUtilityPole(library, i !== 1)
    pole.position.set(...at)
    scene.add(pole)
  })
  addPowerLines(scene, [-3.1, 0, 14], poles[0])
  addPowerLines(scene, poles[0], poles[1])
  const rubber = new MeshStandardNodeMaterial({ color: 0x0b0b0c, roughness: 0.6 })
  addCable(scene, [-3.1, 7.6, -4.2], [5.5, 5.8, -8], 0.4, 0.011, rubber)
  addCable(scene, [3.2, 7.6, -16], [-5.5, 5.8, -13], 0.4, 0.011, rubber)

  const near = createStreetLamp(0xe4efff, 105, 5)
  near.object.position.set(-2.3, 5.2, -4.2)
  addMesh(scene, worldBox(0.8, 0.05, 0.05), library.material('paintedMetal', 0x777c7e, 0.6), [-2.7, 5.32, -4.2])
  const far = createStreetLamp(0xffd9a0, 75, 5)
  far.object.position.set(2.4, 5.2, -16)
  addMesh(scene, worldBox(0.8, 0.05, 0.05), library.material('paintedMetal', 0x777c7e, 0.6), [2.8, 5.32, -16])
  scene.add(near.object, far.object)
  const machine = createVendingMachine(library, 0xa8202a, 21)
  machine.position.set(3.25, 0.05, -9.6)
  machine.rotation.y = -Math.PI / 2
  scene.add(machine)
  const machineLight = new PointLight(0xd8ecff, 7, 8, 1.8)
  machineLight.position.set(2.3, 1.3, -9.6)
  scene.add(machineLight)

  // 異変の起きる小物: 一時停止の標識・カーブミラー・地蔵の祠
  const props = markDynamic(new Group())
  const sign = createStopSign(library)
  place(props, sign.object, [-2.85, 0, -6.3], 0.25)
  const mirror = createCurveMirror(library)
  place(props, mirror.object, [2.7, 0, -12.5], -0.1)
  const shrine = createJizoShrine(library)
  place(props, shrine.object, [-3.05, 0, -9], 0.5)
  // 道端を埋める小物
  const clutter = new Group()
  place(clutter, createNoticeStand(library), [-3.2, 0, -12.4], 0.6)
  place(clutter, createBicycle(library, 0x8a2f2f), [3.25, 0, -7.6], 0.12)
  place(clutter, createGarbageSpot(library), [3.2, 0, -14.6])
  for (const [x, z, h] of [[-3.45, -7.3, 0.7], [-3.45, -7.8, 0.5], [3.3, -11.2, 0.8]] as const) place(clutter, createPlanter(library, h), [x, 0, z])
  mergeStatic(clutter)
  props.add(clutter)
  scene.add(props)

  // 防犯カメラ自身の投光器。人影の正面を浮かび上がらせる
  createSpot(scene, 0xe8f2ff, 150, [2.4, 3.9, 5.2], [-1.8, 0.8, -3], 0.62, 30)

  const zombie = createZombie(library)
  zombie.object.traverse((part) => {
    part.frustumCulled = false
  })
  scene.add(markDynamic(zombie.object))
  const rain: InstancedMesh = createRain(3600, [0, 3.6, -8], [9, 8, 30], [[-2.3, 5.1, -4.2], [2.4, 5.1, -16]])
  scene.add(rain)

  // ANM-05: 突き当たりに建つ自分のアパートを、路地から見上げる
  const apartment = createApartment(library)
  mergeStatic(apartment.object)
  markDynamic(apartment.object)
  apartment.object.position.z = -17.6
  scene.add(apartment.object)
  const screenGlow = new PointLight(0x9db8e8, 0, 6, 1.8)
  screenGlow.position.set(OWN_WINDOW.x, OWN_WINDOW.y, -16.9)
  scene.add(screenGlow)

  // どのカメラにも、左の電柱の陰から出てくる人影が映る
  const patrolViews: CameraSet = [
    new FieldCamera(39, [2.6, 3.7, 5.4], [-0.5, 0.9, -6.5], 0.35),
    new FieldCamera(38, [1.5, 1.5, 4.6], [-1.3, 1.4, -7], 0.8),
    new FieldCamera(30, [-0.6, 3.2, 7], [-1, 1, -8], 0.35),
  ]
  const lurkView = new FieldCamera(33, [0.7, 1.45, -7.2], [OWN_WINDOW.x, OWN_WINDOW.y - 0.15, -17.6], 1.6, 0.42, ANOMALY_TIMING.ownRoomZoomSeconds)
  // ANM-25: 同じ建物の全景。どの部屋も明かりが消えている
  const surveyViews: CameraSet = [
    new FieldCamera(47, [0.4, 1.7, -6.4], [-0.2, 2.75, -17.6], 0.5),
    new FieldCamera(44, [-0.6, 1.3, -9], [-1.2, 3.6, -17.6], 0.8),
    new FieldCamera(28, [-1.2, 1.7, -4.8], [0.4, 2.6, -17.6], 0.5),
  ]
  const shadowed = freezeShadows(scene)
  let staged = ''
  let turn = 0
  const field: FieldScene = {
    scene,
    view: patrolViews[0],
    exposure: 1.15,
    saturation: 0.45,
    props: { stopSign: boundsOf(sign.target), mirrorStranger: boundsOf(mirror.target), extraJizo: boundsOf(shrine.target) },
    update({ time, cut, effectSeconds, shot, effect }) {
      const visible = effect === 'zombie'
      const lurking = effect === 'ownRoom'
      const surveying = shot === 'apartment'
      const upward = lurking || surveying
      // 影は、立っている物が替わった時だけ描き直す。人影が歩く間は、1フレームに1灯ずつ順に描き直す
      const staging = `${upward}/${effect}`
      if (staging !== staged) for (const { shadow } of shadowed) shadow.needsUpdate = true
      staged = staging
      turn = (turn + 1) % shadowed.length
      if (visible) shadowed[turn].shadow.needsUpdate = true
      field.view = lurking ? lurkView : (surveying ? surveyViews : patrolViews)[cut.camera]
      field.view.update(time, lurking ? effectSeconds : cut.seconds)
      field.saturation = upward ? 0.8 : 0.45
      field.exposure = upward ? 1.6 : 1.15
      apartment.object.visible = upward
      // アパートを見上げる構図では、建物を隠さないよう道端の小物を置かない
      props.visible = !upward
      sign.setCorrupted(effect === 'stopSign')
      mirror.setCorrupted(effect === 'mirrorStranger')
      shrine.setCorrupted(effect === 'extraJizo')
      // 自室の TV と同じ、不規則な明滅
      const screen = 0.75 + 0.25 * Math.sin(time * 5.3) * Math.sin(time * 1.7) + 0.12 * Math.sin(time * 13.1)
      apartment.setScreenLight(surveying ? null : screen)
      screenGlow.intensity = lurking ? screen * 3 : 0
      updateRain(rain, time, 8)
      far.setLevel(flicker(time, 1))
      near.setLevel(0.94 + 0.06 * flicker(time, 4))
      // 描画の準備を済ませておくため、いない間も消さずに地面の下へ置く
      const t = clamp01(effectSeconds / ANOMALY_TIMING.zombieApproachSeconds)
      const walk = effectSeconds * 1.5
      const lurch = Math.sin(walk * 2) * 0.05
      zombie.object.position.set(-3.38 + t * 2.05, visible ? 0 : -50, -5.3 + t * 3.1 + lurch)
      zombie.object.rotation.y = 0.42
      zombie.setWalk(walk)
    },
    mirror: ground.mirror,
    setReflectionScale: ground.setReflectionScale,
    holdReflection: ground.holdReflection,
    dispose: () => ground.dispose(),
  }
  return field
}

/** ヘルメットと反射材を着けた、立ち姿の人物。工事の作業員と防災訓練の参加者に使う。 */
function createHelmetedPerson(library: SurfaceLibrary, coat: number): PedestrianModel {
  const person = createPedestrian(library, { coat, umbrella: false, detail: 40 })
  person.setWalk(0.4)
  addMesh(person.object, new CylinderGeometry(0.207, 0.207, 0.06, 32, 1, true), glow(0xe8f0d8, 0.5), [0, 1.12, 0]).scale.z = 0.72
  addMesh(person.object, new SphereGeometry(0.125, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), library.material('paintedMetal', 0xe4e6e4), [0, 1.67, -0.005])
  return person
}

/** ANM-17: 防災訓練の受付テントと参加者。 */
function createDrill(library: SurfaceLibrary): Group {
  const drill = new Group()
  const canvas = library.material('canvas', 0xe6e8ea)
  const pole = library.material('paintedMetal', 0xa8aeb2, 0.6)
  const [x, z, w, d] = [0.1, -2.6, 3.4, 2]
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addMesh(drill, worldBox(0.05, 2.1, 0.05), pole, [x + (sx * w) / 2, 1.05, z + (sz * d) / 2])
  const slope = 0.42
  for (const s of [-1, 1]) {
    addMesh(drill, worldBox(w + 0.2, 0.03, d / 2 / Math.cos(slope) + 0.06), canvas, [x, 2.1 + (Math.tan(slope) * d) / 4, z + (s * d) / 4], [s * slope, 0, 0])
  }
  // 前の垂れ幕は、下のふちが波形に切れている
  const valance = new Shape()
  valance.moveTo(-w / 2 - 0.1, 0.12)
  valance.lineTo(-w / 2 - 0.1, -0.08)
  const scallops = 12
  for (let i = 0; i < scallops; i++) {
    const step = (w + 0.2) / scallops
    valance.quadraticCurveTo(-w / 2 - 0.1 + (i + 0.5) * step, -0.17, -w / 2 - 0.1 + (i + 1) * step, -0.08)
  }
  valance.lineTo(w / 2 + 0.1, 0.12)
  const blue = library.material('canvas', 0x2c5fa8)
  addMesh(drill, projectUv(new ExtrudeGeometry(valance, { depth: 0.012, bevelEnabled: false }), 1.6), blue, [x, 2.0, z + d / 2 + 0.03])
  // 骨組み: 桁・棟・妻の斜材と、足元の重し
  const ridgeY = 2.06 + (Math.tan(slope) * d) / 2
  for (const s of [-1, 1]) addMesh(drill, worldBox(w, 0.035, 0.035), pole, [x, 2.06, z + (s * d) / 2])
  addMesh(drill, worldBox(w, 0.035, 0.035), pole, [x, ridgeY, z])
  for (const sx of [-1, 0, 1]) for (const s of [-1, 1]) addRod(drill, [x + (sx * w) / 2, 2.05, z + (s * d) / 2], [x + (sx * w) / 2, ridgeY, z], 0.016, pole)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMesh(drill, worldBox(0.16, 0.02, 0.16), pole, [x + (sx * w) / 2, 0.01, z + (sz * d) / 2])
      addMesh(drill, roundedBox([0.26, 0.14, 0.2], 0.03), library.material('canvas', 0x3b4a5a), [x + (sx * w) / 2 - sx * 0.14, 0.08, z + (sz * d) / 2])
    }
  }
  // 会議用の折りたたみ机
  addMesh(drill, roundedBox([2.2, 0.035, 0.6], 0.011), library.material('paintedMetal', 0xb9b2a0), [x, 0.72, z + 0.35])
  addMesh(drill, worldBox(2.2, 0.018, 0.61), library.material('paintedMetal', 0x3a3d40), [x, 0.7, z + 0.35])
  for (const s of [-1, 1]) {
    for (const dz of [0.11, 0.59]) addRod(drill, [x + s * 0.95, 0, z + dz], [x + s * 0.92, 0.7, z + dz], 0.014, pole)
    addRod(drill, [x + s * 0.95, 0.05, z + 0.11], [x + s * 0.95, 0.05, z + 0.59], 0.012, pole)
    addRod(drill, [x + s * 0.93, 0.4, z + 0.59], [x + s * 0.5, 0.69, z + 0.59], 0.01, pole)
  }
  // 備蓄品の箱
  const carton = library.material('cardboard', 0xb98f5e)
  const label = new MeshStandardNodeMaterial({
    map: createPicture(256, 160, 92, (ctx, bw, bh) => {
      ctx.fillStyle = '#c9c6ba'
      ctx.fillRect(0, 0, bw, bh)
      ctx.fillStyle = '#b0281e'
      ctx.fillRect(0, 0, bw, 34)
      ctx.fillStyle = '#23262a'
      ctx.textAlign = 'center'
      ctx.font = '900 62px "Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
      ctx.fillText('備蓄水', bw / 2, 112)
    }),
    roughness: 0.8,
  })
  for (const [bx, by, bz, turn] of [[-0.7, 0.88, 0.3, 0.1], [-0.3, 0.88, 0.4, -0.2], [0.75, 0.88, 0.3, 0.05], [1.95, 0.15, 0.7, 0.3], [2, 0.45, 0.72, 0.15]] as const) {
    const box = new Group()
    addMesh(box, worldBox(0.36, 0.28, 0.3, 0.8), carton)
    // 合わせ目のテープと、前後の札
    addMesh(box, worldBox(0.364, 0.003, 0.05), library.material('paintedMetal', 0x9c7a48), [0, 0.14, 0])
    for (const s of [-1, 1]) {
      addMesh(box, worldBox(0.003, 0.07, 0.05), library.material('paintedMetal', 0x9c7a48), [s * 0.181, 0.106, 0])
      addMesh(box, new PlaneGeometry(0.16, 0.1), label, [0, -0.02, s * 0.151], [0, s > 0 ? 0 : Math.PI, 0])
    }
    place(drill, box, [x + bx, by, z + bz], turn)
  }
  for (const [px, pz, facing, coat] of [[-1.15, -0.5, 2.5, 0x4a5a6e], [-0.35, -0.75, 3.5, 0x6a5f55], [0.95, -0.4, 3.9, 0x4c1f24], [-0.55, -2.95, 0.2, 0xe07a1c], [0.6, -2.9, -0.2, 0xe07a1c]] as const) {
    const person = createHelmetedPerson(library, coat)
    person.setWalk(0)
    person.object.position.set(px, 0, pz)
    person.object.rotation.y = facing
    drill.add(person.object)
  }
  mergeStatic(drill)
  return markDynamic(drill)
}

/** ANM-28 / 38: 柵で囲った寝床に、カピバラの親子がいる獣舎。 */
function createZoo(library: SurfaceLibrary): { object: Group; cage: PropModel; update(time: number): void } {
  const object = markDynamic(new Group())
  const set = new Group()
  // 柵は、異変で破られる1区画だけを分けて置く
  const [gap, gapX] = [0.78, 0.35]
  for (const side of [-1, 1]) {
    const fence = createParkFence(library, 4)
    fence.position.set(gapX + side * (gap / 2 + 2), 0, -1.9)
    set.add(fence)
  }
  const cage = createCagePanel(library, createParkFence(library, gap), gap)
  place(object, cage.object, [gapX, 0, -1.9])
  // 敷き藁と、木の寝小屋・水桶
  const straw = library.material('soil', 0xe8c878)
  addMesh(set, createStraw(2600, [1.42, 0.86], 91), library.material('plant', 0xb39a58), [-0.1, 0.045, -0.3])
  addMesh(set, new CylinderGeometry(1.5, 1.6, 0.05, 40), straw, [-0.1, 0.02, -0.3]).scale.z = 0.62
  // 小屋は板を張り合わせ、角材の柱で受ける。屋根は波板
  const wood = library.material('wood', 0x9c7a56)
  const post = library.material('wood', 0x7d6248)
  const board = (at: Vec3, turn: number, length: number, i: number): void => {
    addMesh(set, projectUv(worldBox(length, 0.148, 0.024), 0.9, false, i * 0.37), wood, at, [0, turn + ((i * 7) % 5 - 2) * 0.003, 0])
  }
  for (let i = 0; i < 6; i++) {
    const y = 0.08 + i * 0.155
    for (const x of [-1.8, -0.5]) board([x, y, -1.25], Math.PI / 2, 0.85, i + (x > -1 ? 7 : 0))
    board([-1.15, y, -1.66], 0, 1.3, i + 14)
  }
  for (const x of [-1.79, -0.51]) for (const z of [-0.84, -1.64]) addMesh(set, worldBox(0.07, 0.98, 0.07, 0.9), post, [x, 0.49, z])
  addMesh(set, worldBox(1.36, 0.1, 0.04, 0.9), post, [-1.15, 0.9, -0.82])
  const wave = sheet(96, 1, [1.6, 1.12], 1, (u, v) => [-1.95 + u * 1.6, 1.07 - v * 0.17 + Math.sin(u * 96 * (Math.PI / 4)) * 0.012, -0.7 - v * 1.1])
  addMesh(set, wave, library.material('paintedMetal', 0x5b6f66, 0.2))
  for (const [y, z] of [[1.04, -0.75], [0.9, -1.72]]) addMesh(set, worldBox(1.52, 0.05, 0.05, 0.9), post, [-1.15, y, z])
  // 水を張った、ふちのある桶
  const tub = library.material('paintedMetal', 0x8d979b, 0.4)
  addMesh(set, new CylinderGeometry(0.24, 0.2, 0.16, 32, 1, true), tub, [0.95, 0.08, 0.1])
  addMesh(set, new TorusGeometry(0.24, 0.01, 8, 32), tub, [0.95, 0.16, 0.1], [Math.PI / 2, 0, 0])
  addMesh(set, new CylinderGeometry(0.225, 0.19, 0.12, 32, 1, true), tub, [0.95, 0.1, 0.1]).material = library.material('paintedMetal', 0x565f63, 0.3)
  addMesh(set, new CylinderGeometry(0.228, 0.228, 0.004, 32), new MeshStandardNodeMaterial({ color: 0x141d20, roughness: 0.06 }), [0.95, 0.128, 0.1])
  mergeStatic(set)
  object.add(set)

  const animals = createCapybaras(library, 3)
  const family = ([[-0.25, -0.45, 0.75, 1], [0.28, 0.2, -0.5, 0.42], [-0.42, 0.32, 0.35, 0.38]] as const).map(([x, z, turn, scale], i) => {
    const animal = animals[i]
    animal.object.position.set(x, 0.04, z)
    animal.object.rotation.y = turn
    animal.object.scale.setScalar(scale)
    object.add(animal.object)
    return { ...animal, turn, phase: i * 2.1 }
  })
  return {
    object,
    cage,
    update(time) {
      for (const { head, phase } of family) {
        // ときどき鼻先を下げ、辺りを嗅ぐ
        head.rotation.x = 0.1 + 0.16 * Math.max(0, Math.sin(time * 0.55 + phase)) + 0.02 * Math.sin(time * 5 + phase)
        head.rotation.y = Math.sin(time * 0.37 + phase) * 0.18
      }
    },
  }
}

/** ANM-30 / 39: 慰霊碑へ頭を垂れる、喪服の参列者。witness は碑の横に立つ係の人で、ANM-39 ではこちらを向く。 */
function createMourning(library: SurfaceLibrary): { object: Group; witness: PedestrianModel } {
  const mourning = new Group()
  const memorial = createMemorial(library)
  memorial.position.set(-0.2, 0, -2.3)
  mourning.add(memorial)
  for (const [x, z, facing] of [[-1.75, -0.7, 2.6], [-1.3, 0.35, 2.75], [1.35, -0.65, 3.7], [1.6, 0.2, 3.65]] as const) {
    const person = createPedestrian(library, { coat: 0x1b1c20, umbrella: false, detail: 48 })
    person.stand()
    person.head.group.rotation.x = 0.5
    person.object.position.set(x, 0, z)
    person.object.rotation.y = facing
    mourning.add(person.object)
  }
  mergeStatic(mourning)
  markDynamic(mourning)
  const witness = createPedestrian(library, { coat: 0x1b1c20, umbrella: false, detail: 96 })
  witness.stand()
  place(mourning, markDynamic(witness.object), [0.85, 0.16, -2.75])
  return { object: mourning, witness }
}

/** ANM-15 / 17 / 28 / 30 / 37〜39: 街灯に照らされた公園。壊れたベンチだけの構図と、防災訓練・獣舎・慰霊碑の構図がある。 */
function createPark(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x161b24, 0.03)
  addSky(scene, 0x070a12, 0x30333e, 0.7)
  scene.add(new HemisphereLight(0x64789f, 0x3a3224, 1.8))
  const soil = library.material('soil')
  const ground = addMesh(scene, worldBox(60, 0.2, 60, 3.2), soil, [0, -0.1, -14])
  ground.castShadow = false
  // 石畳の園路
  addMesh(scene, worldBox(60, 0.03, 2.1, 1.5), library.material('paving', 0xb4aea2), [0, 0.005, 2.1])

  const damaged = new Group()
  const bench = createBrokenBench(library)
  bench.position.set(-0.1, 0, -0.5)
  bench.rotation.y = 0.22
  damaged.add(bench)
  // ベンチの左右を囲い、正面は空けて壊れ方が見えるようにする
  const cones: readonly (readonly [number, number])[] = [[-1.55, 0.75], [-1.75, -1.1], [1.45, 0.75], [1.8, -1.1]]
  for (const [x, z] of cones) {
    const cone = createTrafficCone(library)
    cone.position.set(x, 0, z)
    cone.rotation.y = x
    damaged.add(cone)
  }
  for (const i of [0, 2]) {
    const [x0, z0] = cones[i]
    const [x1, z1] = cones[i + 1]
    const bar = createConeBar(Math.hypot(x1 - x0, z1 - z0))
    bar.position.set((x0 + x1) / 2, 0.66, (z0 + z1) / 2)
    bar.rotation.y = -Math.atan2(z1 - z0, x1 - x0)
    damaged.add(bar)
  }
  // 遊具とごみ箱。ほかの構図では片づける
  const swing = createSwing(library)
  place(damaged, swing.object, [-0.6, 0, -5.5], 0.95)
  place(damaged, createBin(library), [2.3, 0, -2.4])
  place(damaged, createPlanter(library, 0.7), [-2.9, 0, -2.2])
  mergeStatic(damaged)
  const drill = createDrill(library)
  const zoo = createZoo(library)
  const mourning = createMourning(library)
  scene.add(markDynamic(damaged), drill, zoo.object, mourning.object)

  for (const [x, z, h, seed] of [[-3.6, -3.4, 8, 1], [3.2, -5.5, 9, 2], [-7.5, -9, 10, 3], [0.4, -11, 10, 4], [7.5, -10, 9, 5], [-3.4, -17, 11, 6]] as const) {
    const tree = createBareTree(library, seed, h)
    tree.position.set(x, 0, z)
    scene.add(tree)
  }
  const fence = createParkFence(library, 40)
  fence.position.set(0, 0, -13.5)
  scene.add(fence)
  // 柵の向こうの家並み
  for (let i = 0; i < 5; i++) {
    const house = createHouse(library, { width: 7.4, depth: 7, wall: [0xb8b0a0, 0xa4aab0, 0xb9a48e][i % 3], seed: 40 + i, litWindows: [2, 0, 1, 3, 1][i] })
    house.position.set(-17 + i * 8.6, 0, -19)
    house.rotation.y = -Math.PI / 2
    scene.add(house)
  }
  const post = library.material('paintedMetal', 0x39423d, 0.5)
  const lamps = [[-2.5, 0.2, -1.6], [5, 0, -8.5]] as const
  const lights = lamps.map(([x, , z], i) => {
    const lamp = createStreetLamp(i ? 0xffd9a8 : 0xfff0d8, i ? 60 : 95, 4)
    lamp.object.position.set(x + 0.45, 4.2, z)
    addMesh(scene, worldBox(0.09, 4.4, 0.09), post, [x, 2.2, z])
    addMesh(scene, worldBox(0.5, 0.06, 0.06), post, [x + 0.22, 4.36, z])
    scene.add(lamp.object)
    return lamp
  })
  const moon = new DirectionalLight(0x9db4e0, 1.1)
  moon.position.set(-14, 22, 16)
  scene.add(moon)
  // 取材用の照明
  const crew = new PointLight(0xe8f0ff, 30, 16, 1.6)
  crew.position.set(1.8, 2.4, 4.6)
  scene.add(crew)
  // 献花台の蝋燭。照明の数が変わらないよう、普段は明るさ 0 で置いておく
  const candles = new PointLight(0xffa552, 0, 5, 1.8)
  candles.position.set(-0.2, 1.35, -1.35)
  scene.add(candles)

  const wideView = new FieldCamera(33, [0.7, 1.75, 5.9], [0.05, 0.85, -0.4])
  const benchViews: CameraSet = [
    wideView,
    new FieldCamera(34, [3.3, 1.3, 3.6], [0, 0.6, -0.5]),
    new FieldCamera(28, [-1, 0.75, 3.6], [-0.1, 0.5, -0.5], 0.8),
  ]
  const shotViews: Readonly<Partial<Record<ShotId, CameraSet>>> = {
    drill: [
      wideView,
      new FieldCamera(36, [4, 2.1, 3], [0.1, 1.1, -1.8]),
      new FieldCamera(30, [-2, 1.5, 4], [0.1, 1.2, -1.6], 1.2),
    ],
    zoo: [
      new FieldCamera(30, [0.9, 1.15, 3.9], [0, 0.42, -0.3], 0.8),
      new FieldCamera(28, [2.4, 1.3, 2.6], [-0.1, 0.4, -0.3], 0.8),
      new FieldCamera(24, [-0.5, 0.6, 3.6], [0, 0.35, -0.2], 0.7),
    ],
    memorial: [
      wideView,
      new FieldCamera(36, [0.5, 2, 2.4], [-0.3, 0.9, -1.8], 0.7),
      new FieldCamera(24, [-0.4, 1.4, 4.8], [-0.2, 1.1, -2.2], 0.6),
    ],
  }
  // 揺れるブランコの影だけは、灯を1つずつ順に描き直す。止まった後も、1度ずつ描き直して元へ戻す
  let shadowed: ReturnType<typeof freezeShadows> = []
  let turn = 0
  let settling = 0
  let shown: ShotId | null = null
  const field: FieldScene = {
    scene,
    view: wideView,
    exposure: 1.35,
    saturation: 0.95,
    props: { emptySwing: boundsOf(swing.target), brokenCage: boundsOf(zoo.cage.target), staringMourner: boundsOf(mourning.witness.object) },
    update({ time, cut, effectSeconds, shot, effect }) {
      field.view = ((shot && shotViews[shot]) ?? benchViews)[cut.camera]
      field.view.update(time, cut.seconds)
      lights[1].setLevel(flicker(time, 2))
      damaged.visible = shot === null
      drill.visible = shot === 'drill'
      zoo.object.visible = shot === 'zoo'
      zoo.update(time)
      zoo.cage.setCorrupted(effect === 'brokenCage')
      // 風もないのに、誰かが漕ぐように揺れ幅が増えていく
      swing.setAngle(effect === 'emptySwing' ? Math.sin(effectSeconds * 2.3) * 0.62 * smooth(0, 5, effectSeconds) : 0)
      // 追悼式は取材の照明を絞り、色味も抑える
      const solemn = shot === 'memorial'
      mourning.object.visible = solemn
      const { witness } = mourning
      const staring = effect === 'staringMourner'
      const { x, z } = field.view.camera.position
      // 普段は碑へ頭を垂れ、異変の間は放送に出ているカメラを見つめる
      witness.object.rotation.y = staring ? Math.atan2(x - witness.object.position.x, z - witness.object.position.z) : -Math.PI / 2 - 0.2
      witness.head.group.rotation.x = staring ? 0 : 0.5
      witness.head.setExpression({ blink: staring ? 0 : 1, mouth: 0, warp: staring ? 0.1 : 0, gaze: 0 })
      crew.intensity = solemn ? 13 : 30
      candles.intensity = solemn ? 1.5 + Math.sin(time * 9.1) * Math.sin(time * 5.3) * 0.25 : 0
      field.saturation = solemn ? 0.7 : 0.95
      // 固定した影を、置いてある物に合わせて描き直す
      if (shot !== shown || shadowed.length === 0) shadowed = freezeShadows(scene)
      shown = shot
      settling = effect === 'emptySwing' ? shadowed.length : Math.max(settling - 1, 0)
      turn = (turn + 1) % shadowed.length
      if (settling > 0) shadowed[turn].shadow.needsUpdate = true
    },
    dispose() {},
  }
  return field
}

/** NRM-03・ANM-12 / 29 / 40〜42: 車線を絞って工事を進める高速道路。 */
function createHighway(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x10131a, 0.017)
  addSky(scene, 0x04060b, 0x2a2628, 0.6)
  scene.add(new HemisphereLight(0x5a6c94, 0x3c3226, 1.5))
  const road = addMesh(scene, worldBox(13, 0.2, 130, 3), library.material('asphalt', 0xa4a5a8), [0, -0.1, -55])
  road.castShadow = false
  const paint = new MeshStandardNodeMaterial({ ...library.get('concrete'), color: 0xe6e6e0 })
  for (const x of [-5.6, 5.6]) addMesh(scene, worldBox(0.16, 0.01, 130), paint, [x, 0.005, -55])
  for (let z = 4; z > -110; z -= 9) for (const x of [-1.8, 1.9]) addMesh(scene, worldBox(0.13, 0.01, 4.5), paint, [x, 0.005, z])
  for (const side of [-1, 1]) {
    addMesh(scene, worldBox(0.34, 0.95, 130, 2), library.material('concrete', 0xa3a29c), [side * 6.4, 0.47, -55])
    addMesh(scene, worldBox(0.1, 2.3, 130, 2), library.material('shutter', 0x8fa0a0), [side * 6.5, 2.1, -55])
    // H 形の支柱と、板の継ぎ目・天端の笠
    const steel = library.material('paintedMetal', 0x7d8587, 0.3)
    for (let z = 4; z > -110; z -= 4) {
      addMesh(scene, worldBox(0.02, 3.3, 0.2), steel, [side * 6.33, 1.65, z])
      addMesh(scene, worldBox(0.14, 3.3, 0.03), steel, [side * 6.41, 1.65, z])
      addMesh(scene, worldBox(0.03, 0.12, 0.26), steel, [side * 6.32, 1.05, z])
    }
    for (const y of [1.52, 2.08, 2.64]) addMesh(scene, worldBox(0.12, 0.035, 130), steel, [side * 6.49, y, -55])
    addMesh(scene, worldBox(0.2, 0.08, 130), steel, [side * 6.48, 3.28, -55])
  }
  const gantry = createGantry(library, 13)
  gantry.position.z = -25
  scene.add(gantry)

  const truck = createWorkTruck(library)
  truck.object.position.set(-2.3, 0, -6.6)
  truck.object.rotation.y = 0.1
  scene.add(truck.object)
  // 手前から奥へ、斜めに車線を絞るコーンの列
  for (let i = 0; i < 9; i++) {
    const cone = createTrafficCone(library)
    cone.position.set(-5 + i * 0.72, 0, 0.9 - i * 1.15)
    scene.add(cone)
  }
  for (let i = 0; i < 8; i++) {
    const cone = createTrafficCone(library)
    cone.position.set(1.2, 0, -10.5 - i * 3)
    scene.add(cone)
  }
  // 反射材のベストを着た作業員
  for (const [x, z, facing] of [[-4.3, -5.2, 1.1], [-0.2, -10.4, -0.5]] as const) {
    const worker = createHelmetedPerson(library, 0xe07a1c)
    worker.object.position.set(x, 0, z)
    worker.object.rotation.y = facing
    scene.add(worker.object)
  }
  for (const [x, z] of [[-5.4, -8.6], [0.4, -15]] as const) {
    const balloon = createBalloonLight(library)
    balloon.position.set(x, 0, z)
    scene.add(balloon)
    const light = new PointLight(0xfff0d8, 58, 24, 1.7)
    light.position.set(x, 3.3, z + 0.1)
    scene.add(light)
  }
  // 異変の起きる小物: 可搬式の電光板・路面のひび・工事看板
  const board = createMessageBoard(library)
  place(scene, board.object, [0.4, 0, -9], 0.08)
  const crack = createRoadCrack(library)
  place(scene, crack.object, [0.2, 0, -5], 0.3)
  const apology = createApologySign(library)
  place(scene, apology.object, [-0.85, 0, -7.4], 0.12)
  // 裂け目から漏れる火の明かり。照明の数が変わらないよう、普段は明るさ 0 で置いておく
  const ember = new PointLight(0xff5a1c, 0, 8, 1.7)
  ember.position.set(0.2, 0.5, -5)
  scene.add(ember)
  place(scene, createSandbags(library), [-4.9, 0, -3.4], 0.3)
  place(scene, createSandbags(library), [2.6, 0, -11.5], -0.1)

  const camera = createSpot(scene, 0xe8f0ff, 130, [2.4, 4.6, 7], [-2, 0.8, -5], 0.6, 34)
  camera.shadow.radius = 5
  const amber = new PointLight(0xff9a20, 0, 13, 1.7)
  amber.position.set(-2.3, 3.1, -10.4)
  scene.add(amber)

  const views: CameraSet = [
    new FieldCamera(39, [1.9, 2.2, 6.4], [-1.9, 1.7, -7]),
    new FieldCamera(40, [4.6, 3.8, 1.5], [-1.8, 1, -9], 0.8),
    new FieldCamera(24, [0.2, 1.4, 8.5], [-1.4, 1.6, -10], 0.6),
  ]
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.1,
    saturation: 0.95,
    props: { roadless: boundsOf(board.target), burningCrack: boundsOf(crack.target), emptySign: boundsOf(apology.target) },
    update({ time, cut, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      truck.update(time)
      board.setCorrupted(effect === 'roadless')
      apology.setCorrupted(effect === 'emptySign')
      const burning = effect === 'burningCrack'
      crack.setCorrupted(burning)
      ember.intensity = burning ? 13 + Math.sin(time * 9.1) * Math.sin(time * 5.3) * 4 : 0
      amber.intensity = 34 * Math.max(0, Math.sin(time * 6.5)) ** 4
    },
    dispose() {},
  }
  return field
}

/** ANM-06 / 24 / 49〜51: 護岸から見た夜の川と橋。水面だけが動く。 */
function createRiver(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x141821, 0.013)
  const sky = addSky(scene, 0x05070d, 0x2e2c34, 0.7)
  scene.add(new HemisphereLight(0x647aa6, 0x3a3228, 1.7))
  const bridgeZ = -17
  const deck = 3.5
  const water = createRiverWater(30, 120, bridgeZ)
  scene.add(water.object)
  for (const side of [-1, 1]) {
    // 傾いた護岸と、その上の道
    place(scene, createRevetment(library, side, 120, deck), [0, 0, -45])
    addMesh(scene, worldBox(9, 0.3, 120, 2.4), library.material('concrete', 0x86857f), [side * 18.8, deck - 0.16, -45])
    for (let i = 0; i < 7; i++) {
      const house = createHouse(library, { width: 7.4, depth: 7, wall: [0xb8b0a0, 0xa4aab0, 0xb9a48e][i % 3], seed: 70 + i * 2 + side, litWindows: [1, 2, 0, 3, 1, 0, 2][i] })
      house.position.set(side * 20, deck, -4 - i * 9)
      if (side > 0) house.rotation.y = Math.PI
      scene.add(house)
    }
  }
  const bridge = createBridge(library, 32, deck)
  bridge.position.set(0, deck, bridgeZ)
  scene.add(bridge)
  const gauge = createWaterGauge(3)
  gauge.position.set(-6.4, -0.3, bridgeZ + 1.62)
  scene.add(gauge)
  // 異変の起きる小物: 欄干の表示板。川の中の人と橋の裏の影は、異変の間だけ現れる
  const board = createRiverBoard(library)
  place(scene, board.object, [-2.6, deck + 0.85, bridgeZ + 2.35])
  const waders = createWaders(library)
  place(scene, waders.object, [0, 0, -13.9])
  const shade = createHangingShade()
  place(scene, shade.object, [-2.9, deck - 0.5, -14.9])
  const [wadersBounds, shadeBounds] = [new Box3(), new Box3()]
  place(scene, createLifebuoy(library), [1.6, deck + 0.75, bridgeZ + 2.3])
  // カモは水面と一緒に上下する
  const ducks = [[-5.6, -8.6], [-4.9, -9.4], [-6.2, -9.9], [1.2, -11.6], [2, -10.9]].map(([x, z], i) => {
    const duck = createDuck(false)
    mergeStatic(duck)
    markDynamic(duck)
    place(water.object, duck, [x, 0, z], 0.5 + i * 1.3)
    return duck
  })
  const post = library.material('paintedMetal', 0x5b6466, 0.5)
  for (const [x, z, tint] of [[-7.2, bridgeZ - 1.9, 0xffd9a8], [3.6, bridgeZ - 1.9, 0xffd9a8], [-15.4, -6, 0xe6f0ff], [-15.4, -34, 0xffd9a8]] as const) {
    addMesh(scene, worldBox(0.1, 4.6, 0.1), post, [x, deck + 2.3, z])
    const lamp = createStreetLamp(tint, 150, 4.4, false)
    lamp.object.position.set(x + 0.1, deck + 4.5, z + 0.1)
    scene.add(lamp.object)
  }
  // 点検用の投光器が、橋と水面を照らす
  const work = createSpot(scene, 0xe8f0ff, 900, [5, 9, 9], [-3, 1.5, bridgeZ], 0.5, 60)

  // 増水した水面（deck + 0.55）より上に置く
  const views: CameraSet = [
    new FieldCamera(37, [2.6, 6.6, 7.5], [-2.6, 3, bridgeZ]),
    new FieldCamera(42, [-13.6, 5.6, 1], [-2.5, 2.6, bridgeZ], 0.8),
    new FieldCamera(22, [5, 6, 6], [-5, 2.8, bridgeZ], 0.5),
  ]
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.15,
    saturation: 1,
    props: { waterAtCeiling: boundsOf(board.target), waders: wadersBounds, hangingShade: shadeBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      board.setCorrupted(effect === 'waterAtCeiling')
      waders.update(effect === 'waders' ? effectSeconds : null)
      if (effect === 'waders') {
        track(wadersBounds, waders.target)
        // 水面より下は見えない
        wadersBounds.min.y = 0
      }
      shade.update(effect === 'hangingShade' ? effectSeconds : null)
      if (effect === 'hangingShade') track(shadeBounds, shade.target)
      for (const [i, duck] of ducks.entries()) {
        duck.position.y = Math.sin(time * 1.3 + i * 2) * 0.02
        duck.rotation.y = 0.5 + i * 1.3 + Math.sin(time * 0.35 + i) * 0.4
      }
      const { riverDelay, riverSeconds } = ANOMALY_TIMING
      const red = effect === 'redRiver'
      const flood = red ? smooth(riverDelay, riverDelay + riverSeconds, effectSeconds) : 0
      const surging = red ? Math.max(effectSeconds - riverDelay, 0) : 0
      // 平常時は手前へ、異変中は加速しながら上流（奥）へ流れる
      water.setFlow(red ? Math.min(effectSeconds, riverDelay) * 1.1 - surging * 5 : time * 1.1, red ? Math.max(flood, smooth(riverDelay, riverDelay + 2, effectSeconds) * 0.45) : 0)
      water.object.position.y = flood * (deck + 0.55)
      sky.set({ blaze: flood * 0.12 })
      // 水面が投光器へ近づいても白く飛ばないようにする
      work.intensity = 900 * (1 - flood * 0.72)
    },
    dispose() {},
  }
  return field
}

/** ANM-04 / 27 / 46〜48: 終電後の誰もいない駅ホーム。手形は中継カメラのレンズに付く。 */
function createStation(library: SurfaceLibrary, handprint: Texture): FieldScene {
  const scene = baseScene(0x0c1016, 0.03)
  addSky(scene, 0x030509, 0x1c1f27, 0.4)
  scene.add(new HemisphereLight(0x8fa6c4, 0x6a665e, 2.6))
  scene.add(createPlatform(library, 56))
  const machine = createVendingMachine(library, 0xb8bcc0, 33)
  machine.position.set(-4.3, 0, -5.4)
  machine.rotation.y = 0.9
  scene.add(machine)
  // 異変の起きる小物: 縦型の表示板。電車と手は、異変の間だけ現れる
  const display = createPlatformDisplay(library)
  place(scene, display.object, [-1.6, 0, -10.8])
  const train = createGhostTrain(library)
  place(scene, train.object, [1.3, 0, -17.5])
  const hands = createEdgeHands()
  place(scene, hands.object, [0, 0, -8.2])
  const [trainBounds, handsBounds] = [new Box3(), new Box3()]
  // ホームを埋める小物
  for (const z of [-9.4, -13.6]) place(scene, createPlatformBench(library), [-4.7, 0, z], Math.PI / 2)
  place(scene, createBin(library), [-3.7, 0, -7])
  const tubes = [0.6, -4.4, -9.4, -14.4, -24.4].map((z) => {
    const light = new PointLight(0xdcecff, 22, 14, 1.6)
    light.position.set(-1.6, 2.85, z)
    scene.add(light)
    return light
  })

  const views: CameraSet = [
    new FieldCamera(41, [-0.9, 1.65, 4.6], [-1.75, 1.55, -10], 0.8),
    new FieldCamera(40, [-5, 2.2, 3.6], [-1.4, 1.3, -8], 0.5),
    new FieldCamera(34, [-2.2, 1.5, -4.2], [-1.4, 1.5, -14], 0.6),
  ]
  const prints = createLensPrints(handprint)
  scene.add(...views.map(({ camera }) => camera))
  views[0].camera.add(prints.object)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.45,
    saturation: 0.85,
    props: { youAreNext: boundsOf(display.target), ghostTrain: trainBounds, edgeHands: handsBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      // 切り替えた先のカメラのレンズにも、同じ手形が付いている
      if (prints.object.parent !== field.view.camera) field.view.camera.add(prints.object)
      tubes[2].intensity = 22 * flicker(time, 6)
      display.setCorrupted(effect === 'youAreNext')
      train.update(effect === 'ghostTrain' ? effectSeconds : null)
      if (effect === 'ghostTrain') track(trainBounds, train.target)
      hands.update(effect === 'edgeHands' ? effectSeconds : null)
      if (effect === 'edgeHands') track(handsBounds, hands.target)
      prints.update(effect === 'handprints' ? effectSeconds : null)
    },
    dispose() {},
  }
  return field
}

interface FieldResources {
  library: SurfaceLibrary
  createZombie: ZombieFactory
  /** 自室の TV 画面に残る跡と共有する手形 */
  handprint: Texture
}

const FACTORIES: Readonly<Record<SceneId, (resources: FieldResources) => FieldScene>> = {
  cityNight: ({ library }) => createCityScene(library, false),
  office: ({ library }) => createCityScene(library, true),
  shoppingStreet: ({ library }) => createShoppingStreet(library),
  residential: ({ library, createZombie }) => createResidential(library, createZombie),
  park: ({ library }) => createPark(library),
  highway: ({ library }) => createHighway(library),
  river: ({ library }) => createRiver(library),
  station: ({ library, handprint }) => createStation(library, handprint),
}

export function createFieldScene(id: SceneId, resources: FieldResources): FieldScene {
  const field = FACTORIES[id](resources)
  // 反射の弱い素材が真っ黒に潰れないための最低限の明るさ
  field.scene.add(new AmbientLight(0x8090b0, 0.12))
  mergeStatic(field.scene)
  freezeShadows(field.scene)
  return field
}
