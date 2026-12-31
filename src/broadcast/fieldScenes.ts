import {
  AmbientLight,
  DirectionalLight,
  Group,
  HemisphereLight,
  type InstancedMesh,
  PointLight,
  type Texture,
} from 'three/webgpu'
import { ANOMALY_TIMING } from './broadcastConfig.ts'
import { addSky, baseScene, type FieldScene, place } from './fieldKit.ts'
import { addMesh, clamp01, type CameraSet, createSpot, FieldCamera, freezeShadows, markDynamic, mergeStatic, type SurfaceLibrary, worldBox } from './kit.ts'
import { createCity } from './models/city.ts'
import {
  createApartment,
  OWN_WINDOW,
} from './models/infrastructure.ts'
import { addLane, addRoadside, LANE_LAMPS } from './models/neighborhood.ts'
import { addDistantUfo } from './models/ufo.ts'
import type { ZombieFactory } from './models/zombie.ts'
import {
  createRain,
  createStreetLamp,
  createWetGround,
  updateRain,
  type WetGround,
} from './models/street.ts'
import { createSquadCar, createVehiclePaints } from './models/vehicles.ts'
import type { TvEffect } from './tvCanvas.ts'
import type { SceneId } from './newsFeed.ts'
import { createAquariumScene, createBackyard, createBakeryScene, createBalloonFestival, createBearTown, createBenchPark, createBonusScene, createCabbageFarm, createCapybaraScene, createCatSearch, createClinicScene, createClockShopScene, createCorridor, createCrashedStoreScene, createExchange, createForestSearch, createDominoHall, createRailwayExhibition, createStrawberryHouse, createFishShopScene, createFuelStation, createGymnasiumScene, createHighland, createIslandPort, createJizoRoadScene, createJubileeScene, createKeyShopScene, createKitchenScene, createLastRunScene, createLibraryHall, createLiveHouseScene, createLivingRoomScene, createLotteryHall, createMemorialScene, createOldBridgeScene, createOldTunnelScene, createPileupScene, createPoliceBoxScene, createPopupStoreScene, createPostOfficeScene, createRainyTownScene, createSiegeScene, createRamenFair, createRoadworkScene, createRooftopScene, createSaleFloor, createSkewerBar, createSkyDeckScene, createSnowPassScene, createStarDome, createStargazing, createWarehouseFire, createWashroomScene, createWaterside, createYearMarketScene } from './reportScenes.ts'

/** 蛍光灯の寿命のような、不規則なちらつき。 */
function flicker(time: number, seed: number): number {
  const slow = Math.sin(time * 0.7 + seed) + Math.sin(time * 1.9 + seed * 2)
  if (slow < 0.9) return 1
  return Math.sin(time * 43 + seed) * Math.sin(time * 17) > -0.1 ? 1 : 0.15
}

/** 三日目の最後の緊急ニュース: 屋上から見た市街地。 */
function createCityScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x232430, 0.0042)
  addSky(scene, 0x04060d, 0x4c3f48, 0.9)
  scene.add(new HemisphereLight(0x55689a, 0x7a5638, 2.1))
  const moon = new DirectionalLight(0x8fa8d8, 0.7)
  moon.position.set(-120, 160, 60)
  scene.add(moon)
  const city = createCity(library, { seed: 31, depth: 420, scale: 0.8 })
  scene.add(city.object)

  // 手前: 中継カメラを置いた屋上の手すりと設備
  const roof = new Group()
  const eye = 42
  const metal = library.material('paintedMetal', 0x8b9094, 0.6)
  addMesh(roof, worldBox(40, 0.5, 6, 3), library.material('concrete', 0x9b9c9e), [0, eye - 3.1, 21])
  addMesh(roof, worldBox(40, 0.7, 0.3, 3), library.material('concrete', 0xaaa9a4), [0, eye - 2.55, 18])
  for (const y of [-1.35, -1.75]) addMesh(roof, worldBox(40, 0.05, 0.05), metal, [0, eye + y, 18])
  for (let x = -19; x < 20; x += 1.9) addMesh(roof, worldBox(0.05, 1, 0.05), metal, [x, eye - 1.8, 18])
  scene.add(roof)
  const work = new PointLight(0xffd0a0, 14, 16)
  work.position.set(-6, eye + 1.5, 22)
  scene.add(work)

  const views: CameraSet = [
    new FieldCamera(36, [0, eye, 24], [-4, 31, -140], 0.7),
    new FieldCamera(25, [8, eye + 0.5, 21], [-6, 34, -140], 0.5),
    new FieldCamera(46, [-13, eye + 0.2, 23.6], [2, 32, -140], 0.7),
  ]
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.3,
    saturation: 1,
    update({ time, cut }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      city.update(time)
    },
    dispose() {},
  }
  return field
}

/** NWS-05・ANM-01 / 05 / 16 / 18 / 25: 防犯カメラが見下ろす住宅街。人影は左端の電柱の陰から現れる。 */
function createResidential(library: SurfaceLibrary, createZombie: ZombieFactory): FieldScene {
  const scene = baseScene(0x11151d, 0.026)
  addSky(scene, 0x030509, 0x171a22, 0.4)
  scene.add(new HemisphereLight(0x5a6c90, 0x2a2620, 1.7))
  const ground: WetGround = createWetGround(library, 7.4, 80, 0.27, true)
  ground.object.position.z = -28
  scene.add(ground.object)

  addLane(scene, library)
  const [near, far] = LANE_LAMPS.map(({ at, tint }, i) => {
    const lamp = createStreetLamp(tint, [105, 75][i], 5)
    lamp.object.position.set(...at)
    scene.add(lamp.object)
    return lamp
  })
  const machineLight = new PointLight(0xd8ecff, 7, 8, 1.8)
  machineLight.position.set(2.3, 1.3, -9.6)
  scene.add(machineLight)

  // 道端を埋める小物
  const props = markDynamic(new Group())
  const clutter = new Group()
  addRoadside(props, clutter, library)
  const squad = createSquadCar(createVehiclePaints(0x2c3440))
  place(props, squad.object, [1.35, 0, -9.4], -Math.PI / 2 - 0.05)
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

  // 防犯カメラの高さ・濡れた路面に近い低さ・離れた所からの望遠。どのカメラにも、左の電柱の陰から出てくる人影が映る
  const patrolViews: CameraSet = [
    new FieldCamera(39, [2.6, 3.7, 5.4], [-0.5, 0.9, -6.5], 0.35),
    new FieldCamera(45, [1.7, 0.72, 4.3], [-0.9, 1.3, -7], 0.6),
    new FieldCamera(23, [-1.6, 1.6, 9.4], [-0.85, 1.25, -8], 0.5),
  ]
  const lurkView = new FieldCamera(33, [0.7, 1.45, -7.2], [OWN_WINDOW.x, OWN_WINDOW.y - 0.15, -17.6], 1.6, 0.42, ANOMALY_TIMING.ownRoomZoomSeconds)
  const shadowed = freezeShadows(scene)
  let staged: TvEffect | null = null
  let turn = 0
  const field: FieldScene = {
    scene,
    view: patrolViews[0],
    exposure: 1.15,
    saturation: 0.45,
    update({ time, cut, effectSeconds, effect }) {
      const visible = effect === 'zombie'
      const lurking = effect === 'ownRoom'
      // 影は、立っている物が替わった時だけ描き直す。人影が歩く間は、1フレームに1灯ずつ順に描き直す
      if (effect !== staged) for (const { shadow } of shadowed) shadow.needsUpdate = true
      staged = effect
      turn = (turn + 1) % shadowed.length
      if (visible) shadowed[turn].shadow.needsUpdate = true
      field.view = lurking ? lurkView : patrolViews[cut.camera]
      field.view.update(time, lurking ? effectSeconds : cut.seconds)
      field.saturation = lurking ? 0.8 : 0.45
      field.exposure = lurking ? 1.6 : 1.15
      apartment.object.visible = lurking
      // アパートを見上げる構図では、建物を隠さないよう道端の小物を置かない
      props.visible = !lurking
      squad.update(time)
      // 自室の TV と同じ、不規則な明滅
      const screen = 0.75 + 0.25 * Math.sin(time * 5.3) * Math.sin(time * 1.7) + 0.12 * Math.sin(time * 13.1)
      apartment.setScreenLight(screen)
      screenGlow.intensity = lurking ? screen * 3 : 0
      updateRain(rain, time, 8)
      far.setLevel(flicker(time, 1))
      near.setLevel(0.94 + 0.06 * flicker(time, 4))
      // 描画の準備を済ませておくため、いない間も消さずに地面の下へ置く
      const t = clamp01(effectSeconds / ANOMALY_TIMING.zombieApproachSeconds)
      const walk = effectSeconds * 0.9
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

interface FieldResources {
  library: SurfaceLibrary
  createZombie: ZombieFactory
  /** 自室の TV 画面に残る跡と共有する手形 */
  handprint: Texture
}

const FACTORIES: Readonly<Record<SceneId, (resources: FieldResources) => FieldScene>> = {
  cityNight: ({ library }) => createCityScene(library),
  residential: ({ library, createZombie }) => createResidential(library, createZombie),
  cabbageField: ({ library }) => createCabbageFarm(library),
  library: ({ library }) => createLibraryHall(library),
  highland: ({ library }) => createHighland(library),
  backyard: ({ library }) => createBackyard(library),
  fuelStation: ({ library }) => createFuelStation(library),
  saleFloor: ({ library }) => createSaleFloor(library),
  waterside: ({ library }) => createWaterside(library),
  lotteryHall: ({ library }) => createLotteryHall(library),
  corridor: ({ library }) => createCorridor(library),
  exchange: ({ library }) => createExchange(library),
  starDome: ({ library }) => createStarDome(library),
  grillBar: ({ library }) => createSkewerBar(library),
  livingRoom: ({ library }) => createLivingRoomScene(library),
  clinic: ({ library }) => createClinicScene(library),
  gymnasium: ({ library }) => createGymnasiumScene(library),
  washroom: ({ library }) => createWashroomScene(library),
  kitchen: ({ library }) => createKitchenScene(library),
  keyShop: ({ library }) => createKeyShopScene(library),
  rooftop: ({ library }) => createRooftopScene(library),
  roadwork: ({ library }) => createRoadworkScene(library),
  pileup: ({ library }) => createPileupScene(library),
  snowPass: ({ library }) => createSnowPassScene(library),
  jizoRoad: ({ library }) => createJizoRoadScene(library),
  oldTunnel: ({ library }) => createOldTunnelScene(library),
  aquarium: ({ library, handprint }) => createAquariumScene(library, handprint),
  lastRun: ({ library }) => createLastRunScene(library),
  oldBridge: ({ library }) => createOldBridgeScene(library),
  clockShop: ({ library }) => createClockShopScene(library),
  postOffice: ({ library }) => createPostOfficeScene(library),
  skyDeck: ({ library }) => createSkyDeckScene(library),
  yearMarket: ({ library }) => createYearMarketScene(library),
  bonusSeason: ({ library }) => createBonusScene(library),
  capybaraYard: ({ library }) => createCapybaraScene(library),
  memorialSite: ({ library }) => createMemorialScene(library),
  warehouse: ({ library }) => createWarehouseFire(library),
  benchPark: ({ library }) => createBenchPark(library),
  catHome: ({ library }) => createCatSearch(library),
  stargazing: ({ library }) => createStargazing(library),
  jubilee: ({ library }) => createJubileeScene(library),
  popupStore: ({ library }) => createPopupStoreScene(library),
  fishShop: ({ library }) => createFishShopScene(library),
  liveHouse: ({ library }) => createLiveHouseScene(library),
  policeBox: ({ library }) => createPoliceBoxScene(library),
  bakeryShop: ({ library }) => createBakeryScene(library),
  ramenFair: ({ library }) => createRamenFair(library),
  crashedStore: ({ library }) => createCrashedStoreScene(library),
  rainyTown: ({ library }) => createRainyTownScene(library),
  siege: ({ library }) => createSiegeScene(library),
  bearTown: ({ library }) => createBearTown(library),
  islandPort: ({ library }) => createIslandPort(library),
  forestSearch: ({ library }) => createForestSearch(library),
  dominoHall: ({ library }) => createDominoHall(library),
  modelRailway: ({ library }) => createRailwayExhibition(library),
  strawberryHouse: ({ library }) => createStrawberryHouse(library),
  balloonField: ({ library }) => createBalloonFestival(library),
}

export function createFieldScene(id: SceneId, resources: FieldResources): FieldScene {
  const field = addDistantUfo(id, FACTORIES[id](resources))
  // 反射の弱い素材が真っ黒に潰れないための最低限の明るさ
  field.scene.add(new AmbientLight(0x8090b0, 0.12))
  mergeStatic(field.scene)
  freezeShadows(field.scene)
  return field
}
