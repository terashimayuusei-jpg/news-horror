import {
  AmbientLight,
  BackSide,
  Color,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  type InstancedMesh,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  PointLight,
  Scene,
  SphereGeometry,
} from 'three/webgpu'
import { color, float, mix, mx_fractal_noise_float, positionLocal, smoothstep, time as timeNode, vec3 } from 'three/tsl'
import { ANOMALY_TIMING } from './broadcastConfig.ts'
import { addCable, addMesh, clamp01, createSpot, FieldCamera, freezeShadows, markDynamic, mergeStatic, type SurfaceLibrary, type Vec3, worldBox } from './kit.ts'
import { createCity } from './models/city.ts'
import { createBareTree, createBrokenBench, createParkFence } from './models/park.ts'
import type { ZombieFactory } from './models/zombie.ts'
import {
  addPowerLines,
  createBlockWall,
  createConeBar,
  createHouse,
  createLantern,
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
import type { SceneId } from './newsFeed.ts'

export interface FieldState {
  time: number
  /** 枠が始まってからの秒数 */
  slotSeconds: number
  zombie: boolean
}

export interface FieldScene {
  scene: Scene
  view: FieldCamera
  /** 露出と彩度。中継機材ごとの画の違いを出す */
  exposure: number
  saturation: number
  update(state: FieldState): void
  /** 反射を使うシーンだけが持つ */
  setReflectionScale?(scale: number): void
  dispose(): void
}

/** 街明かりで下側が染まった、雲のある夜空。 */
function addSky(scene: Scene, zenith: number, horizon: number, cloud: number): void {
  const material = new MeshBasicNodeMaterial({ side: BackSide, fog: false, depthWrite: false })
  const direction = positionLocal.normalize()
  const up = direction.y.max(0)
  const base = mix(color(horizon), color(zenith), smoothstep(0, 0.42, up))
  const noise = mx_fractal_noise_float(vec3(direction.x.mul(3), up.mul(9), direction.z.mul(3)).add(vec3(timeNode.mul(0.006), 0, 0)), 5)
  const clouds = smoothstep(-0.05, 0.55, noise).mul(cloud).mul(float(1).sub(up))
  material.colorNode = base.add(color(horizon).mul(clouds))
  const sky = new Mesh(new SphereGeometry(700, 48, 24), material)
  sky.renderOrder = -1
  scene.add(sky)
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

/** NRM-01 / ANM-26: 屋上から見た市街地。office は高層ビル街。 */
function createCityScene(library: SurfaceLibrary, office: boolean): FieldScene {
  const scene = baseScene(office ? 0x1a2030 : 0x232430, office ? 0.0036 : 0.0042)
  addSky(scene, 0x04060d, office ? 0x3a3b4e : 0x4c3f48, 0.9)
  scene.add(new HemisphereLight(0x55689a, 0x7a5638, 2.1))
  const moon = new DirectionalLight(0x8fa8d8, 0.7)
  moon.position.set(-120, 160, 60)
  scene.add(moon)
  const city = createCity(library, office ? { seed: 90, depth: 360, scale: 1.75 } : { seed: 31, depth: 420, scale: 0.8 })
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

  const view = office
    ? new FieldCamera(34, [0, eye, 24], [-6, 50, -140], 0.7)
    : new FieldCamera(36, [0, eye, 24], [-4, 31, -140], 0.7)
  return {
    scene,
    view,
    exposure: office ? 1.15 : 1.3,
    saturation: 1,
    update({ time, slotSeconds }) {
      view.update(time, slotSeconds)
      city.update(time)
    },
    dispose() {},
  }
}

/** NRM-02: 雨上がりの商店街。提灯が揺れ、路面に赤い光が伸びる。 */
function createShoppingStreet(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x0d0a0e, 0.022)
  addSky(scene, 0x040509, 0x241a20, 0.5)
  scene.add(new HemisphereLight(0x36425f, 0x3a1d12, 0.75))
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

  // 通りを横切る提灯の列
  const cord = new MeshStandardNodeMaterial({ color: 0x0c0a09, roughness: 0.7 })
  const lanterns: { object: Group; phase: number }[] = []
  const lamps: Vec3[] = []
  for (let row = 0; row < 9; row++) {
    const z = -3 - row * 4
    addCable(scene, [-4.3, 5, z], [4.3, 5, z], 0.55, 0.012, cord)
    for (let i = 0; i < 7; i++) {
      const t = (i + 0.5) / 7
      const lantern = createLantern(library, i + row)
      mergeStatic(lantern)
      markDynamic(lantern)
      lantern.position.set(-4.3 + t * 8.6, 5 - 0.55 * 4 * t * (1 - t), z)
      lantern.rotation.y = i * 1.3 + row
      scene.add(lantern)
      lanterns.push({ object: lantern, phase: i * 0.7 + row * 1.9 })
    }
    if (row < 5) {
      const light = new PointLight(0xff7a48, 17, 13, 1.7)
      light.position.set(row % 2 ? 1.4 : -1.4, 3.9, z)
      scene.add(light)
    }
    lamps.push([0, 4.2, z])
  }
  const street = createStreetLamp(0xdfeaff, 60, 5.6)
  street.object.position.set(-3.5, 5.7, -11.5)
  scene.add(street.object)

  const rain = createRain(3200, [0, 3.5, -14], [9, 8, 36], [...lamps, [-3.5, 5.4, -11.5]])
  scene.add(rain)

  const view = new FieldCamera(41, [1.3, 1.55, 6.2], [-0.8, 2.5, -12])
  return {
    scene,
    view,
    exposure: 1.05,
    saturation: 1.02,
    update({ time, slotSeconds }) {
      view.update(time, slotSeconds)
      updateRain(rain, time, 8)
      for (const { object, phase } of lanterns) {
        object.rotation.z = Math.sin(time * 1.3 + phase) * 0.07 + Math.sin(time * 0.47 + phase * 0.3) * 0.05
        object.rotation.x = Math.sin(time * 1.05 + phase * 1.7) * 0.05
      }
    },
    setReflectionScale: ground.setReflectionScale,
    dispose: () => ground.dispose(),
  }
}

/** ANM-01: 防犯カメラが見下ろす住宅街。人影は左端の電柱の陰から現れる。 */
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

  // 防犯カメラ自身の投光器。人影の正面を浮かび上がらせる
  createSpot(scene, 0xe8f2ff, 150, [2.4, 3.9, 5.2], [-1.8, 0.8, -3], 0.62, 30)

  const zombie = createZombie(library)
  zombie.object.traverse((part) => {
    part.frustumCulled = false
  })
  scene.add(markDynamic(zombie.object))
  const rain: InstancedMesh = createRain(3600, [0, 3.6, -8], [9, 8, 30], [[-2.3, 5.1, -4.2], [2.4, 5.1, -16]])
  scene.add(rain)

  const view = new FieldCamera(39, [2.6, 3.7, 5.4], [-0.5, 0.9, -6.5], 0.35)
  return {
    scene,
    view,
    exposure: 1.15,
    saturation: 0.45,
    update({ time, slotSeconds, zombie: visible }) {
      view.update(time, slotSeconds)
      updateRain(rain, time, 8)
      far.setLevel(flicker(time, 1))
      near.setLevel(0.94 + 0.06 * flicker(time, 4))
      // 描画の準備を済ませておくため、いない間も消さずに地面の下へ置く
      const t = clamp01(slotSeconds / ANOMALY_TIMING.zombieApproachSeconds)
      const walk = slotSeconds * 1.5
      const lurch = Math.sin(walk * 2) * 0.05
      zombie.object.position.set(-3.38 + t * 2.05, visible ? 0 : -50, -5.3 + t * 3.1 + lurch)
      zombie.object.rotation.y = 0.42
      zombie.setWalk(walk)
    },
    setReflectionScale: ground.setReflectionScale,
    dispose: () => ground.dispose(),
  }
}

/** ANM-15: 街灯に照らされた、壊れたベンチと規制コーンだけの公園。 */
function createPark(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x161b24, 0.03)
  addSky(scene, 0x070a12, 0x30333e, 0.7)
  scene.add(new HemisphereLight(0x64789f, 0x3a3224, 1.8))
  const soil = library.material('soil')
  const ground = addMesh(scene, worldBox(60, 0.2, 60, 3.2), soil, [0, -0.1, -14])
  ground.castShadow = false
  // 石畳の園路
  addMesh(scene, worldBox(60, 0.03, 2.1, 1.5), library.material('blockWall', 0xb4aea2), [0, 0.005, 2.1])

  const bench = createBrokenBench(library)
  bench.position.set(-0.1, 0, -0.5)
  bench.rotation.y = 0.22
  scene.add(bench)
  // ベンチの左右を囲い、正面は空けて壊れ方が見えるようにする
  const cones: readonly (readonly [number, number])[] = [[-1.55, 0.75], [-1.75, -1.1], [1.45, 0.75], [1.8, -1.1]]
  for (const [x, z] of cones) {
    const cone = createTrafficCone(library)
    cone.position.set(x, 0, z)
    cone.rotation.y = x
    scene.add(cone)
  }
  for (const i of [0, 2]) {
    const [x0, z0] = cones[i]
    const [x1, z1] = cones[i + 1]
    const bar = createConeBar(Math.hypot(x1 - x0, z1 - z0))
    bar.position.set((x0 + x1) / 2, 0.66, (z0 + z1) / 2)
    bar.rotation.y = -Math.atan2(z1 - z0, x1 - x0)
    scene.add(bar)
  }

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

  const view = new FieldCamera(33, [0.7, 1.75, 5.9], [0.05, 0.85, -0.4])
  return {
    scene,
    view,
    exposure: 1.35,
    saturation: 0.95,
    update({ time, slotSeconds }) {
      view.update(time, slotSeconds)
      lights[1].setLevel(flicker(time, 2))
    },
    dispose() {},
  }
}

const FACTORIES: Readonly<Record<SceneId, (library: SurfaceLibrary, createZombie: ZombieFactory) => FieldScene>> = {
  cityNight: (library) => createCityScene(library, false),
  office: (library) => createCityScene(library, true),
  shoppingStreet: createShoppingStreet,
  residential: createResidential,
  park: createPark,
}

export function createFieldScene(id: SceneId, library: SurfaceLibrary, createZombie: ZombieFactory): FieldScene {
  const field = FACTORIES[id](library, createZombie)
  // 反射の弱い素材が真っ黒に潰れないための最低限の明るさ
  field.scene.add(new AmbientLight(0x8090b0, 0.12))
  mergeStatic(field.scene)
  // 人影が歩く住宅街だけは、影を毎フレーム描き直す
  if (id !== 'residential') freezeShadows(field.scene)
  return field
}
