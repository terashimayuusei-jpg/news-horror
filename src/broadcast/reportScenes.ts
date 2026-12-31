import {
  Box3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  FogExp2,
  Group,
  HemisphereLight,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  type Object3D,
  type PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Quaternion,
  type Scene,
  SphereGeometry,
  type SpotLight,
  type Texture,
  TorusGeometry,
  Vector3,
} from 'three/webgpu'
import { createRelief, pipe, projectUv, roundedBox, sheet, turned } from '../scene/shapes.ts'
import { lights, uniform } from 'three/tsl'
import { ANOMALY_TIMING, QUALITY } from './broadcastConfig.ts'
import { addSky, baseScene, boundsOf, type FieldScene, place, track } from './fieldKit.ts'
import { addCable, addMesh, CAMERA_INDEXES, type CameraIndex, type CameraSet, createSpot, FieldCamera, FOOTAGE_FRAME, freezeShadows, glow, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3, worldBox } from './kit.ts'
import { createAirCrack, crackSpread } from './models/airCrack.ts'
import { STANDOFF, standoffPose, type StandoffShot, standoffShot } from './models/balaclava.ts'
import { createBakeryFront, createBakeryOven, createBreadShelf } from './models/bakeryShop.ts'
import { createBear, createBuriedHead, createInterviewee, createStandoffMan, createVisitant, type IntervieweeId, type IntervieweeModel, SHELF_PALLOR } from './models/characters.ts'
import { createClinicDesk, createClinicRoom, createExamBed, createLightBox, createNeckStethoscope, createPartition, createStethoscope, LIGHT_BOX } from './models/clinic.ts'
import { addTethers, BALLOON, type BalloonLook, createHotAirBalloon, createInflator } from './models/balloons.ts'
import { createAquariumHall, createBreath, createDiver, createFishes, createGlassPrints, createHallRipples, createLightShafts, createRay, createSeabed, createTankWindow } from './models/aquarium.ts'
import { createCity } from './models/city.ts'
import { createChildRoom, createKeepsakes, createRandoseru, createSchoolHat, createShoulderHair } from './models/childRoom.ts'
import { CLOCK_SHOP, createClockShop } from './models/clockShop.ts'
import { createChairRow, createGoldScreen, createLectern, createPhotoWall, createPopulationBoard, createStageBackdrop, createStageFlowers } from './models/ceremony.ts'
import { createConvenienceStore, createCordon, createGlassCrumbs, STORE } from './models/convenienceStore.ts'
import { createCorridorLamp, createDoorstep, createFlatDoor, createRailing, FLAT_DOOR } from './models/corridor.ts'
import { createDealerDesk, createExchangeScreens, createOfficeChair, createPriceWall, createTickerRing } from './models/exchange.ts'
import { createBouquet, createDriverCab } from './models/driverCab.ts'
import { createSurveyScreen, createTvCorner } from './models/electronics.ts'
import { createDrumLoad } from './models/drumLoad.ts'
import { createDominoes, createGoalBell, type DominoSpot, lineDominoes, pictureDominoes } from './models/dominoes.ts'
import { createDrapedFigure, windFolds } from './models/drapedFigure.ts'
import { createEyeballs } from './models/eyeballs.ts'
import { createPhoneMonitor, createPillarBars, createSightingMap, MAP_HEIGHT } from './models/bearTown.ts'
import { createCabbageField, createCabbageHead, createGreenhouse, createKeiTruck, createMountains, createReporterMic, createSingleCabbage, createTreeLine } from './models/farm.ts'
import { createFingers } from './models/fingers.ts'
import { clingSeconds, createForestShrine, createGrove, createSearcher, createSearchMarks, createTreeRibbon, forestLevel, SHRINE } from './models/forestSearch.ts'
import { createFishShop } from './models/fishShop.ts'
import { createFlock, type FlockStage } from './models/flock.ts'
import { createFogGlass } from './models/fogWriting.ts'
import { createFoldedMan, FOLDED } from './models/foldedMan.ts'
import { createBootSole, createFootprints, createSnowSole, walk } from './models/footprints.ts'
import { BAR, createGrillBar, createSkewerGrill, createSmoke, GRILL } from './models/grillBar.ts'
import { createFlakes, createLodge, createSnowFence, createSnowField, createSnowGauge, createSnowShovel, createSnowyWood, HIGHLAND, snowLevel } from './models/highland.ts'
import { CAN, createCanopy, createFuelCans, createKeroseneDispenser, createPetrolPump, createPriceSign, createStationShop, createTankHands } from './models/fuelStation.ts'
import { createBalloonLight, createBridge, createGantry, createPlatform as createStationPlatform, createRevetment, createRiverWater, createWaterGauge, createWorkTruck, TRACK_GAP } from './models/infrastructure.ts'
import { createDoorCamera, createIntercom, INTERCOM } from './models/intercom.ts'
import { createFlyingHouse, createFlyingLeaves, createForecastScreen, createLighthouse, createPalm, createQuay, createSeaSpray, createStormSea, createWeatherOffice, PORT, SCREEN_HEIGHT } from './models/islandPort.ts'
import { createHamletGround, createJizoRow, createLivingJizo, createSnowyFarmhouse, createStonePost, createStrawHat, hamletLevel, JIZO } from './models/jizo.ts'
import { createBread, createLettering, createPlushBears, createRamenBowls } from './models/goods.ts'
import { createKeyShop, KEY_SHOP } from './models/keyShop.ts'
import { createDiningTable, createKitchen, createQuakingCupboard, createShakenGlass, CUPBOARD } from './models/kitchen.ts'
import { createBookCart, createCeilingPanel, createNightNotice, createPottedPlant, createReadingTable, createShelfRow, SHELF, type ShelfGap } from './models/library.ts'
import { createBareTree, createBrokenBench, createGrassTufts, createMemorial, createParkFence, createStraw } from './models/park.ts'
import { createDryingRail, createHumidifier, createHygrometer, createKettlePot, createKotatsu, createLivingRoom, createLowShelf, createStove, HUMIDIFIER_TOP, PANES } from './models/livingRoom.ts'
import { createLiveCrowd, createLiveStage, createSinger, LIVE } from './models/liveHouse.ts'
import { createBallTray, createClothedTable, createFestiveCurtain, createLotteryDrum, createPrizeBoard, createPrizeShelf, DRUM } from './models/lottery.ts'
import { createCatBoard, createCatHome } from './models/lostCat.ts'
import { createMannequin } from './models/mannequin.ts'
import { createFalling, createSteel, createStuckNeedles, type NeedleSpot } from './models/needles.ts'
import { createDome, createObservingDesk, createReflector, createStarViews, STAR_MONITOR } from './models/observatory.ts'
import { createAbandonedRoad, createHillside, createTunnelGate, createTunnelPortal, createTunnelSign, hillLevel } from './models/oldTunnel.ts'
import { createBridgePost, createNewBridge, createOldBridge } from './models/oldBridge.ts'
import { createBystanders, createPedestrian, TURNING_PEDESTRIAN } from './models/people.ts'
import { createModelTrain, createRailwayLayout, createToyCrossing, createTracks, LAYOUT } from './models/modelRailway.ts'
import { createMoon } from './models/moon.ts'
import { createLensPrints, createMeteor, createMushroomCloud } from './models/phenomena.ts'
import { createAwardFrame, createAwardTable, createPoliceBox, createStationFlag } from './models/policeBox.ts'
import { createBearStage, createCheckout, createSoldOutShelf } from './models/popupStore.ts'
import { cardFace, cardMaterial, createAddressMonitor, createMailCart, createPigeonholes, createPostCounter, createSortingMachine } from './models/postOffice.ts'
import { createDeckChair, createLookout, createShootingStars, createSkyCamera, createStarPicnic, createTownLights, lookoutLevel } from './models/stargazing.ts'
import { createDrainHair, createFoamTube, createFrozenSink, createHouseBack, createIcicleRow, createIcyPail } from './models/plumbing.ts'
import {
  brush,
  createApologySign,
  createBicycle,
  createBin,
  createBookbinder,
  createCurveMirror,
  createDuck,
  createEdgeHands,
  createGiant,
  createHangingShade,
  createLifebuoy,
  createMessageBoard,
  createNobori,
  createOfficeFront,
  createPlanter,
  createPlatformBench,
  createPlatformDisplay,
  createPostBox,
  createRadioTower,
  createRiverBoard,
  createRoadCrack,
  createStreetClock,
  createStreetVision,
  createSwing,
  createWaders,
  type PropModel,
  createGarbageSpot,
} from './models/props.ts'
import { createNoodleStation, createRamenStall } from './models/ramenFair.ts'
import { createRailLine, createSignalPost } from './models/railMemorial.ts'
import { createAsphaltRake, createExpressway, createFreshMat, createPaver, createRoadRoller, EXPRESSWAY } from './models/roadwork.ts'
import { addHangingTowel, addPeg, createRooftop, createWickerBasket, DRYING } from './models/rooftop.ts'
import { createFacingTower, createSkyDeck, createSunDisc, createViewer, createViewGuide, SKY_DECK } from './models/skyDeck.ts'
import { createEmptyRoom, createSiegeHouse, createSiegeOfficer, SIEGE } from './models/siegeHouse.ts'
import { createSkyEye } from './models/skyEye.ts'
import { createSlotArms } from './models/slotArm.ts'
import { createPassFurniture, createPassGround, createPlowBlade, createSnowLumps, createSnowSpray, passCenter, passLevel } from './models/snowPass.ts'
import { createCoatRack, createHangingBanner, createPlatform, createSaleCard, createSaleWagon } from './models/store.ts'
import { createRuinedHouse, createStormTown, createTerrace, createWreckMaterials } from './models/stormTown.ts'
import { addPowerLines, addRod, createBlockWall, createConeBar, createHouse, createLanterns, createOutdoorUnit, createShop, createTrafficCone, createUtilityPole } from './models/street.ts'
import { BERRY_HOUSE, createBerryBed, createBerryHouse, createBerryPack } from './models/strawberries.ts'
import { createGhostTrain, createTrainCar } from './models/train.ts'
import { createExerciseMat, createFoldingTable, createGymnasium, createTrainingDummy, DUMMY_REST, type TrainingDummy } from './models/trainingDummy.ts'
import { createCharredCartons, createExtinguisher, createFireEngine, createWarehouseHall, HALL } from './models/warehouse.ts'
import { createDetergent, createLaundryBasket, createWashingMachine, WASHER_WINDOW } from './models/washer.ts'
import { createSoundMeter, createWashroom } from './models/washroom.ts'
import { addDebris, createCar, createPatrolCar, createSkid, createSquadCar, createTruck, createVehiclePaints } from './models/vehicles.ts'
import { canopyAt, createPuddles, createRainStreak, createTestStand, createUmbrellaMaker, createUmbrellaShop, GRIP } from './models/umbrellaShop.ts'
import { createChestFilm } from './models/xray.ts'
import { createCrab, createFishingBoat, createMarketStall } from './models/yearMarket.ts'
import { createCapybaraYard } from './models/zoo.ts'
import { createGrowingHerd } from './models/capybaraHerd.ts'
import { createFacade, createPicture, createRandom } from './textures.ts'
import { clockSeconds, speechLevel } from './tvCanvas.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/**
 * 題材ごとに作る、取材映像の現場。どれもカメラ3台で、引きの画・主役のアップ・人への取材の役を分ける。
 * 異変は、3台すべてに映す。
 */

/** 影を落とす日光。reach は、影を描く範囲の半分（m） */
function addSun(scene: Scene, tint: number, intensity: number, from: Vec3, to: Vec3, reach: number): DirectionalLight {
  const sun = new DirectionalLight(tint, intensity)
  sun.position.set(...from)
  sun.target.position.set(...to)
  sun.castShadow = true
  sun.shadow.mapSize.set(QUALITY.shadowMapSize, QUALITY.shadowMapSize)
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 40 })
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.02
  scene.add(sun, sun.target)
  return sun
}

const clamp = (value: number): number => MathUtils.clamp(value, -1, 1)

interface Interview {
  /** 両手で持つ物の置き場所 */
  person: Object3D
  held: Group
  mic: Group
  /** onAir は、いまそのカメラが映っているか。取材を受けている間だけ、声に合わせて話す */
  update(time: number, onAir: boolean): void
}

/** 取材に答える人と、差し出されたマイク。coat は、外部モデルが読めないときの代わりの人の上着の色。 */
function addInterview(scene: Scene, library: SurfaceLibrary, id: IntervieweeId, at: Vec3, turn: number, micAt: Vec3, coat: number): Interview {
  const model: IntervieweeModel | null = createInterviewee(library, id)
  const person = model?.object ?? createPedestrian(library, { coat, umbrella: false, detail: 96 }).object
  markDynamic(person)
  place(scene, person, at, turn)
  const held = model?.held ?? new Group()
  if (!model) {
    held.position.set(0, 0.98, 0.26)
    person.add(held)
  }
  const mic = createReporterMic(library)
  mic.position.set(...micAt)
  mic.rotation.set(-0.5, 0, 0.35)
  scene.add(mic)
  return {
    person,
    held,
    mic,
    update(time, onAir) {
      const talk = onAir ? speechLevel(time) : 0
      mic.visible = onAir
      model?.setPose({
        breath: Math.sin(time * 1.5),
        blink: smooth(0.94, 0.98, Math.sin(time * 1.13) * Math.sin(time * 0.71 + 1)),
        mouth: talk,
        smile: 0.28,
        nod: 0.03 + talk * 0.05 + Math.sin(time * 0.9) * 0.02,
        turn: Math.sin(time * 0.43) * 0.06,
        gaze: 0,
      })
    },
  }
}

/** 配置の名前が変わったときだけ、固定した影を描き直す関数を作る。 */
function createShadowRefresh(scene: Scene): (layout: string) => void {
  let shadowed: ReturnType<typeof freezeShadows> = []
  let shown = ''
  return (layout) => {
    if (layout === shown) return
    if (shadowed.length === 0) shadowed = freezeShadows(scene)
    for (const light of shadowed) light.shadow.needsUpdate = true
    shown = layout
  }
}

/** NRM-24・ANM-68: 冬の朝の白菜畑。引きの画・白菜のアップ・農家への取材の3つを、取材映像としてつなぐ。 */
export function createCabbageFarm(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0xb4c4d2, 0.0042)
  addSky(scene, 0x2f74c4, 0x86b4dc, 0.75).set({ day: 1 })
  scene.add(new HemisphereLight(0xc4d8f0, 0x7d6a4c, 1.35))
  // 低い朝日。農家の顔と、手前の株の片側を照らす
  addSun(scene, 0xffe2b4, 4.2, [-13, 11, 11], [0, 0, -2.5], 9)

  const land = addMesh(scene, projectUv(new PlaneGeometry(400, 240).rotateX(-Math.PI / 2), 3), library.material('soil', 0x9aa070), [0, -0.03, -90])
  land.castShadow = false
  // 手前の畑は、農家のいる一角だけ収穫が済んでいる
  const crop = createCabbageField(library, {
    seed: 12,
    columns: 31,
    from: -9,
    to: 5,
    step: 0.44,
    harvested: (x, z) => x > -0.95 && x < 2.8 && z > -4.6,
    spots: [[13, 11]],
    dense: { x: -1, z: 0.2, near: 1.5, middle: 7.5 },
  })
  scene.add(crop.object)
  const beyond = createCabbageField(library, { seed: 13, columns: 51, from: -36, to: -13, step: 0.62, harvested: () => false, spots: [], dense: { x: 0, z: 0, near: 0, middle: 0 } })
  scene.add(beyond.object)
  // 畑の間の農道と、収穫した箱を積む軽トラック
  const dirt = library.material('soil', 0xf2e2c4)
  addMesh(scene, worldBox(40, 0.12, 3.6, 1.6), dirt, [0, 0, -11]).castShadow = false
  addMesh(scene, createStraw(420, [16, 0.28], 5), new MeshStandardNodeMaterial({ color: 0x8f8a52, roughness: 0.9, side: DoubleSide }), [0, 0.06, -9.2])
  place(scene, createKeiTruck(library), [0.9, 0.06, -10.9], Math.PI)

  // 遠景: 温室・農家の家・防風林・電柱・霞む山
  for (const [x, z, long] of [[-14, -46, 16], [-7.6, -47, 16]] as const) place(scene, createGreenhouse(library, long), [x, 0, z], 0.12)
  for (const [i, [x, z, turn]] of ([[0.5, -54, -1.35], [17, -64, -1.9]] as const).entries()) place(scene, createHouse(library, { width: [9.5, 7][i], depth: 7, wall: [0xc9bfa8, 0xdcdad0][i], seed: 70 + i, litWindows: 0 }), [x, 0, z], turn)
  place(scene, createTreeLine(5, 90), [-12, 0, -74])
  place(scene, createTreeLine(6, 50), [48, 0, -66])
  const poles = [-26, -4, 18].map((x): Vec3 => [x, 0, -41])
  for (const at of poles) place(scene, createUtilityPole(library, false), at)
  const wire = new MeshStandardNodeMaterial({ color: 0x2a2c2f, roughness: 0.7 })
  for (let i = 1; i < poles.length; i++) for (const y of [7.6, 7.9]) addCable(scene, [poles[i - 1][0], y, -41], [poles[i][0], y, -41], 0.7, 0.014, wire)
  for (const [x, z, h] of [[5.5, -40, 5], [30, -48, 6]] as const) place(scene, createBareTree(library, x, h), [x, 0, z])
  place(scene, createMountains(4, 900, 74, 0x4f6470), [0, -2, -330])
  place(scene, createMountains(9, 1300, 120, 0x7f95a6), [60, -2, -470])

  // 白菜を抱えて、取材に答える農家
  const farmer = addInterview(scene, library, 'farmer', [0.62, 0.05, -1.5], -0.22, [0.76, 1.3, -1.0], 0x46513f)
  const { held } = farmer
  const cabbage = createSingleCabbage(library, 7)
  held.add(cabbage)

  // 異変の間だけ現れる、顔の混じった白菜。畑では手前の1株と、取材では抱えた1株と入れ替わる
  const head = createCabbageHead(library)
  const headBounds = new Box3()
  const [spot] = crop.spots
  scene.add(head.object)

  const views: CameraSet = [
    new FieldCamera(44, [-1.6, 1.95, 4.5], [-0.2, 0.72, -3], 0.6),
    new FieldCamera(32, [-0.42, 0.88, 1.07], [-1.25, 0.32, 0.07], 0.5),
    new FieldCamera(36, [0.05, 1.5, 0.62], [0.6, 1.36, -1.5], 0.8),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.94,
    saturation: 1,
    props: { cabbageHead: headBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      const interview = cut.camera === 2
      farmer.update(time, interview)

      const buried = effect === 'cabbageHead'
      head.object.visible = buried
      spot.visible = !buried || interview
      cabbage.visible = !buried || !interview
      if (buried) {
        const { headOpen, headSpeak } = ANOMALY_TIMING
        const parent = interview ? held : scene
        if (head.object.parent !== parent) parent.add(head.object)
        if (interview) {
          head.object.position.set(0, 0, 0)
          head.object.rotation.y = -0.1
        } else {
          const { x, z } = field.view.camera.position
          head.object.position.copy(spot.position)
          head.object.rotation.y = Math.atan2(x - spot.position.x, z - spot.position.z)
        }
        // 閉じていた目が開き、カメラを追う。やがて、口も動き出す
        const open = smooth(headOpen, headOpen + 0.5, effectSeconds)
        const lids = smooth(0.965, 0.99, Math.sin(effectSeconds * 1.37))
        const speak = smooth(headSpeak, headSpeak + 1.5, effectSeconds)
        head.setPose({
          planted: !interview,
          // 引きの画では、手前の株に隠れない高さまで出す
          lift: interview ? 0 : cut.camera === 1 ? 0.045 : 0.1,
          tilt: interview ? 0.1 : cut.camera === 1 ? 0.42 : 0.2,
          blink: Math.max(1 - open * 1.25, lids),
          gaze: interview ? -0.35 : 0,
          gazeY: interview ? 0.3 : 0.8,
          mouth: speak * Math.max(0, Math.sin(time * 5.1) * Math.sin(time * 2.3)) * 0.7,
        })
        track(headBounds, head.target)
      }
      // 入れ替わった株に合わせて、固定した影を描き直す
      refreshShadows(`${buried}/${interview}`)
    },
    dispose() {},
  }
  return field
}

/** 本の抜けた所。ここから、奥の暗い通路が覗く。先頭が、異変の起きる所で、3台すべてに映る */
const SHELF_GAPS: readonly ShelfGap[] = [
  { shelf: 3, from: -0.74, to: -0.45 },
  { shelf: 1, from: 0.5, to: 0.82 },
  { shelf: 4, from: 1.95, to: 2.2 },
  { shelf: 2, from: -2.2, to: -1.95 },
]

/** NWS-10・ANM-69: 夜の図書館。閲覧席からの引きの画・書架のアップ・司書への取材をつなぐ。 */
export function createLibraryHall(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x0b0a09, 0.02)
  scene.add(new HemisphereLight(0xffe6c4, 0x4c3a2a, 0.36))
  const random = createRandom(110)
  addMesh(scene, worldBox(14, 0.1, 16, 2), library.material('carpet', 0x6a5a4c), [0, -0.05, 0])
  const wall = library.material('interior', 0xb9ae9a)
  addMesh(scene, worldBox(14, 3.2, 0.1, 2.4), wall, [0, 1.6, -3.6])
  for (const s of [-1, 1]) addMesh(scene, worldBox(0.1, 3.2, 16, 2.4), wall, [s * 5.2, 1.6, 0])
  addMesh(scene, worldBox(14, 0.08, 16, 2.4), library.material('interior', 0xa39a8a), [0, 3.1, 0]).castShadow = false

  // 手前の書架には背板がなく、本の抜けた所から、灯の落ちた通路と奥の書架が見える
  const covers = ['#6e2422', '#27435f', '#33583e', '#b7a784', '#4b3a5c', '#a8682c', '#30363c', '#cfc8b4', '#7c5340', '#4d6b70', '#8a7a3c', '#5a2f3c']
  const books = createBookbinder(110, covers, random, { labels: true })
  const front = createShelfRow(library, books, random, { units: 8, gaps: SHELF_GAPS, thickness: [0.022, 0.05], signs: ['文学 小説', '歴史 地理', '自然科学', '郷土資料'] })
  scene.add(front)
  // 灯の落ちた通路の先なので、本そのものを暗くしておく
  const back = createShelfRow(library, createBookbinder(110, covers, random, { labels: true, detail: 0.5, shade: 0x2c2824 }), random, { units: 10, gaps: [], thickness: [0.045, 0.085], signs: [] })
  place(scene, back, [0, 0, -1.9])

  place(scene, createReadingTable(library), [0.7, 0, 2.3], 0.06)
  place(scene, createReadingTable(library), [-2.7, 0, 2.6], -0.04)
  place(scene, createBookCart(library, books, random), [-2.5, 0, 0.72], 0.22)
  place(scene, createNightNotice(library), [2.35, 0, 0.75], -0.28)
  place(scene, createPottedPlant(library, random), [4.5, 0, 0.5])
  // 点いているのは、閲覧席の上だけ
  for (const x of [-2.4, 0, 2.4]) for (const z of [1.2, 3.4]) place(scene, createCeilingPanel(library, 1.5), [x, 3.05, z])
  for (const x of [-2.4, 0, 2.4]) place(scene, createCeilingPanel(library, 0.02), [x, 3.05, -1.1])
  createSpot(scene, 0xffe8c8, 40, [-0.6, 3, 4.4], [-0.1, 1, 0], 0.95, 14)
  const lamp = new PointLight(0xffd49a, 2.4, 5, 1.7)
  lamp.position.set(0.7, 1.35, 2.2)
  scene.add(lamp)

  const librarian = addInterview(scene, library, 'librarian', [0.42, 0, 1.15], -0.12, [0.6, 1.24, 1.62], 0x5b4038)
  // 抱えているのは、書庫から出してきた本
  const holding = new Group()
  for (let i = 0; i < 3; i++) books.bind(holding, [0.034 - i * 0.005, 0.235 - i * 0.012, 0.17], 0).position.set(0, i * 0.036 - 0.03, 0.02)
  for (const book of holding.children) book.rotation.set(0, 0, Math.PI / 2)
  holding.position.set(0.11, 0.02, -0.02)
  librarian.held.add(holding)

  // 異変の間だけ、抜けた所の奥から顔が覗く
  const [gap] = SHELF_GAPS
  const base = SHELF.first + gap.shelf * SHELF.pitch + SHELF.board / 2
  const middle = (gap.from + gap.to) / 2
  const face = createBuriedHead(library, SHELF_PALLOR)
  markDynamic(face.object)
  scene.add(face.object)
  const faceBounds = new Box3(new Vector3(gap.from, base, -0.14), new Vector3(gap.to, base + SHELF.pitch - SHELF.board, 0.14))

  const views: CameraSet = [
    new FieldCamera(43, [1.7, 1.75, 5.1], [-0.35, 1.08, 0], 0.5),
    new FieldCamera(30, [0.15, 1.52, 1.62], [-0.5, 1.33, 0], 0.4),
    new FieldCamera(36, [0.02, 1.5, 3.05], [0.17, 1.39, 1.1], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.05,
    saturation: 0.95,
    props: { shelfFace: faceBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      // 引きの画は、誰もいない閲覧席を映す
      const interview = cut.camera === 2
      librarian.person.visible = interview
      librarian.update(time, interview)
      refreshShadows(interview ? '取材' : '無人')

      const peeking = effect === 'shelfFace'
      face.object.visible = peeking
      if (!peeking) return
      // 暗い通路から棚の裏へ寄り、本の抜けた所の真ん中に収まって、カメラを目で追う
      const { peekSeconds, peekSpeak } = ANOMALY_TIMING
      const near = smooth(0, peekSeconds, effectSeconds)
      const { x: cx, y: cy, z: cz } = field.view.camera.position
      const z = -0.62 + near * 0.38
      const x = middle + ((middle - cx) / cz) * -z
      face.object.position.set(x + 0.06 * (1 - near), base - 0.055, z)
      const side = Math.atan2(cx - x, cz - z)
      face.object.rotation.set(0.06, side * 0.7, 0.12 + 0.03 * Math.sin(time * 0.6))
      const lids = smooth(0.965, 0.99, Math.sin(effectSeconds * 0.9))
      const speak = smooth(peekSpeak, peekSpeak + 1.5, effectSeconds)
      face.setPose({
        blink: Math.max(-0.55 * near, lids),
        gaze: clamp(side * 1.6),
        gazeY: clamp((cy - base - 0.12) / (cz - z) * 2),
        mouth: speak * Math.max(0, Math.sin(time * 5.1) * Math.sin(time * 2.3)) * 0.6,
      })
    },
    dispose() {},
  }
  return field
}

/** 足跡の付く道筋（X, Z）。カメラごとに、奥から手前へ歩いてくる。before は、異変が現れたときに既に付いている歩数 */
const SNOW_WALKS = [
  { from: [-1.6, -15], to: [-0.6, 1.7], before: 9 },
  { from: [-1.95, -4.6], to: [-1.68, 1.05], before: 3 },
  { from: [-0.1, -8], to: [0.6, 1.75], before: 5 },
] as const

/** NRM-25・ANM-70: 初雪の朝の高原。雪原の引きの画・積雪を読む標柱のアップ・宿の管理人への取材をつなぐ。 */
export function createHighland(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0xc2d0e2, 0.009)
  addSky(scene, 0x2f74c4, 0x86b4dc, 1.25).set({ day: 1 })
  scene.add(new HemisphereLight(0xbcd0ec, 0x9aa6b8, 1.05))
  // 山の端から昇ったばかりの朝日
  addSun(scene, 0xffd2a0, 4.4, [-13, 6.5, 9], [0, 0, -1], 8)
  scene.add(createSnowField())
  scene.add(createSnowFence(library, -6.8, 6.8))
  place(scene, createLodge(library), [-6.4, snowLevel(-6.4, -19), -19], 0.36)
  const random = createRandom(125)
  scene.add(createSnowyWood([
    [-14.5, -19, 6.5], [-13, -23, 7.5], [-0.4, -25, 6.4], [1.6, -28, 7.4], [3.6, -24, 5.4], [6.2, -27, 6.8], [7.4, -19, 5.2], [10, -15, 6],
    ...Array.from({ length: 26 }, (_, i) => [-42 + i * 3.4 + random() * 1.8, -42 - random() * 12, 6 + random() * 4] as const),
  ]))
  for (const [x, z, h] of [[5.2, -7, 5], [-5.2, -5.6, 4.4]] as const) place(scene, createBareTree(library, x, h), [x, snowLevel(x, z) - 0.05, z])
  place(scene, createMountains(14, 700, 86, 0x9fb0c4), [-30, -6, -260])
  place(scene, createMountains(19, 1100, 128, 0xc3cfdc), [60, -6, -420])

  const gaugeAt: Vec3 = [-2.25, snowLevel(-2.25, 0.2), 0.2]
  place(scene, createSnowGauge(library), gaugeAt, 0.32)
  const shovel = createSnowShovel(library)
  shovel.rotation.set(0.16, 0.25, 0)
  shovel.position.set(2.35, snowLevel(2.35, 2.62) + 0.02, 2.5)
  scene.add(shovel)
  const flakes = createFlakes([0, 0, 1])
  scene.add(flakes.object)
  const [near] = HIGHLAND.path
  const manager = addInterview(scene, library, 'innkeeper', [1.62, -HIGHLAND.snowDepth + 0.02, near + 0.35], -0.2, [1.78, 1.12, near + 0.86], 0x6a4630)

  // 異変の間だけ、誰もいない雪原に、素足の跡が1歩ずつ増えていく
  const sole = new MeshStandardNodeMaterial({ map: createSnowSole(), transparent: true, depthWrite: false, roughness: 0.9, side: DoubleSide })
  const trails = SNOW_WALKS.map(({ from, to, before }) => {
    const steps = walk({ from: [from[0], 0, from[1]], to: [to[0], 0, to[1]], normal: [0, 1, 0], stride: 0.52, spread: 0.12 }, (at) => {
      at.y = snowLevel(at.x, at.z) + 0.014
    })
    const prints = createFootprints(sole, 0.33, steps)
    prints.mesh.receiveShadow = true
    scene.add(prints.mesh)
    return { ...prints, steps, before }
  })
  const trailBounds = new Box3()

  const views: CameraSet = [
    new FieldCamera(42, [1.5, 2.3, 6.6], [-1.3, 1.3, -4], 0.6),
    new FieldCamera(38, [-1.3, 0.98, 2.08], [-2.05, 0.27, 0.1], 0.4),
    new FieldCamera(36, [1.05, 1.62, 5.2], [1.32, 1.24, 3.05], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.92,
    saturation: 0.95,
    props: { snowFootprints: trailBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      // 引きの画は、誰も踏み入っていない雪原を映す
      const interview = cut.camera === 2
      manager.person.visible = interview
      manager.update(time, interview)
      refreshShadows(interview ? '取材' : '無人')
      flakes.update(time)
      const walking = effect === 'snowFootprints'
      trails.forEach(({ setCount, steps, before }, i) => {
        const count = walking && i === cut.camera ? Math.min(before + Math.floor(effectSeconds / ANOMALY_TIMING.footstepSeconds), steps.length) : 0
        setCount(count)
        if (count === 0) return
        trailBounds.makeEmpty()
        for (const { at } of steps.slice(0, count)) trailBounds.expandByPoint(at)
        trailBounds.expandByVector(new Vector3(0.16, 0.02, 0.18))
      })
    },
    dispose() {},
  }
  return field
}

/** NRM-06・ANM-71: 冷え込んだ朝の、家の裏庭。裏庭の引きの画・凍った蛇口のアップ・水道の担当者への取材をつなぐ。 */
export function createBackyard(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x9fb0c8, 0.012)
  addSky(scene, 0x39577f, 0xd9b8a0, 0.7).set({ day: 0.55 })
  scene.add(new HemisphereLight(0xb4ccf0, 0x7a7c80, 1.9))
  // 隣の家の間から差す、朝いちばんの光
  addSun(scene, 0xffd4ac, 2.7, [-9, 5.2, 9], [0, 0.6, 0], 6)

  // 霜の降りた地面と、裏口までの踏み石
  const land = addMesh(scene, projectUv(new PlaneGeometry(40, 30).rotateX(-Math.PI / 2), 1.4), library.material('gravel', 0xdfe8f0), [0, 0, 6])
  land.castShadow = false
  const paving = library.material('concrete', 0xc2c8cc)
  for (const [i, x] of [0.95, 1.55, 2.2, 2.85, 3.5].entries()) addMesh(scene, worldBox(0.5, 0.06, 0.42, 1), paving, [x, 0.02, 1.25 - (i % 2) * 0.12], [0, (i % 3) * 0.06, 0])
  addMesh(scene, worldBox(1.5, 0.05, 0.95, 1), paving, [-0.4, 0.012, 0.62])
  scene.add(createHouseBack(library))
  place(scene, createIcicleRow(8, 61), [0.9, 2.82, 0.77])

  const [sinkX, sinkZ] = [-0.4, 0.13]
  place(scene, createFrozenSink(library), [sinkX, 0.03, sinkZ])
  place(scene, createIcyPail(), [0.34, 0.04, 0.72], 0.7)
  const unit = createOutdoorUnit(library, true)
  place(scene, unit, [-2.35, 0.42, 0.42])
  for (const s of [-1, 1]) addMesh(scene, worldBox(0.12, 0.12, 0.36, 1), paving, [-2.35 + s * 0.26, 0.06, 0.42])

  // 塀の向こうの家並みと、電柱
  place(scene, createBlockWall(library, 14, 1.5), [-5.4, 0, 4])
  place(scene, createBlockWall(library, 5, 1.5), [-5.4, 0, -4.5])
  for (const [i, [x, z, turn]] of ([[-9.6, -1.5, 0], [-9.8, 8, 0.05], [-22, -14, 0.6], [-13, -20, -0.9]] as const).entries()) {
    place(scene, createHouse(library, { width: 7.5, depth: 6.5, wall: [0xc9c2b2, 0xa9b0b4, 0xd0c4b4, 0xbab6ae][i], seed: 80 + i, litWindows: i === 1 ? 1 : 0 }), [x, 0, z], turn)
  }
  place(scene, createUtilityPole(library, true), [-6.6, 0, -5.5])
  const wire = new MeshStandardNodeMaterial({ color: 0x2a2c2f, roughness: 0.7 })
  for (const y of [7.6, 7.9]) addCable(scene, [-6.6, y, -5.5], [-8.2, y, 24], 0.7, 0.014, wire)
  place(scene, createBareTree(library, 7, 4.2), [-4.3, 0, -1.6])

  const plumber = addInterview(scene, library, 'plumber', [0.14, 0.04, 1.35], -0.02, [0.36, 1.2, 1.84], 0x4a5f74)
  const foam = createFoamTube(0.48)
  foam.rotation.set(0, 0.06, 0.12)
  foam.position.set(0, 0.075, 0.045)
  plumber.held.add(foam)

  // 異変の間だけ、凍った蛇口から、黒い髪が伸びてくる
  const hair = createDrainHair()
  hair.mesh.position.set(sinkX, 0.03, sinkZ)
  scene.add(hair.mesh)
  const hairBounds = new Box3(new Vector3(sinkX - 0.16, 0.3, sinkZ + 0.08), new Vector3(sinkX + 0.16, 0.86, sinkZ + 0.42))

  const views: CameraSet = [
    new FieldCamera(41, [2.3, 1.7, 4.4], [-0.75, 1.0, 0.3], 0.6),
    new FieldCamera(34, [0.42, 1.12, 1.75], [-0.47, 0.68, 0.32], 0.4),
    new FieldCamera(39, [0.1, 1.62, 3.3], [-0.074, 1.31, 1.35], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.2,
    saturation: 0.95,
    props: { drainHair: hairBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      const interview = cut.camera === 2
      plumber.person.visible = interview
      plumber.update(time, interview)
      refreshShadows(interview ? '取材' : '無人')
      const { hairFrom, hairSeconds } = ANOMALY_TIMING
      hair.mesh.visible = effect === 'drainHair'
      hair.setGrowth(hairFrom + (1 - hairFrom) * Math.min(effectSeconds / hairSeconds, 1))
    },
    dispose() {},
  }
  return field
}

/** NWS-11・ANM-72: 冬の朝の給油所。灯油の計量機のある島・並んだ容器のアップ・店長への取材をつなぐ。 */
export function createFuelStation(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0xb8c6d4, 0.007)
  addSky(scene, 0x2f74c4, 0x86b4dc, 0.8).set({ day: 0.95 })
  scene.add(new HemisphereLight(0xd4e2f4, 0xa09a90, 2.9))
  addSun(scene, 0xffe6c0, 3.1, [7, 6.6, 13], [0, 0.6, 0], 7)

  const land = addMesh(scene, projectUv(new PlaneGeometry(90, 60).rotateX(-Math.PI / 2), 3), library.material('concrete', 0x9a9c9a), [0, 0, -14])
  land.castShadow = false
  // 計量機の立つ島と、黄色い縁
  addMesh(scene, worldBox(4.4, 0.16, 1.3, 1.4), library.material('concrete', 0xc4c2ba), [0.1, 0.08, 0.1])
  addMesh(scene, worldBox(4.44, 0.07, 1.34, 1), library.material('paintedMetal', 0xd0a01c), [0.1, 0.1, 0.1])
  place(scene, createKeroseneDispenser(library), [-0.3, 0.16, -0.05])
  for (const x of [-3.4, 3.4]) place(scene, createPetrolPump(library), [x, 0.14, -3.6])
  for (const x of [-3.4, 3.4]) addMesh(scene, worldBox(1.9, 0.14, 1, 1.4), library.material('concrete', 0xc4c2ba), [x, 0.07, -3.6])
  place(scene, createCanopy(library, [11, 5], [[-2, 0, -3.6], [4.7, 0, -3.6]]), [0, 0, 0])
  place(scene, createStationShop(library), [-1, 0, -8])
  place(scene, createPriceSign(library), [5.9, 0, -6.4], -0.3)
  place(scene, createKeiTruck(library), [3.7, 0, -1.4], 2.7)
  for (const [i, [x, z, turn]] of ([[11, -15, -1.8], [-9.4, -14, -1.3], [-19, -20, -1.1], [2, -21, -1.6]] as const).entries()) {
    place(scene, createHouse(library, { width: 7.5, depth: 6.5, wall: [0xd0c8b6, 0xb4bab8, 0xc8bca8, 0xc4c6c0][i], seed: 90 + i, litWindows: 0 }), [x, 0, z], turn)
  }
  const poles = [-13, 8].map((x): Vec3 => [x, 0, -11.5])
  for (const at of poles) place(scene, createUtilityPole(library, false), at)
  const wire = new MeshStandardNodeMaterial({ color: 0x2a2c2f, roughness: 0.7 })
  for (const y of [7.6, 7.9]) addCable(scene, [-13, y, -11.5], [8, y, -11.5], 0.6, 0.014, wire)

  // 満たされるのを待つ容器の列。手前の1つが、異変の起きる容器になる
  const { resin, can } = createFuelCans()
  const queue: readonly (readonly [x: number, z: number, turn: number])[] = [[0.75, 0.42, 0.06], [1.17, 0.36, -0.1], [1.6, 0.4, 0.16], [0.52, -0.02, 0.2], [0.98, -0.06, -0.04], [1.42, -0.04, 0.1], [-1.14, 0.3, -0.12], [-1.5, 0.12, 0.3]]
  for (const [x, z, turn] of queue) place(scene, can(), [x, 0.16, z], turn)

  const attendant = addInterview(scene, library, 'attendant', [-1.6, 0, 1.6], 0.02, [-1.38, 1.2, 2.06], 0x9a3626)
  // 胸の前に抱えた容器。異変の手も、同じ所に重ねる
  const [heroAnchor, heldAnchor] = [markDynamic(new Group()), markDynamic(new Group())]
  const [heroX, heroZ, heroTurn] = queue[0]
  place(scene, heroAnchor, [heroX, 0.16, heroZ], heroTurn)
  const carried = can()
  carried.position.set(0, -0.2, 0.01)
  heldAnchor.position.copy(carried.position)
  attendant.held.add(carried, heldAnchor)

  const hands = createTankHands(resin)
  heroAnchor.add(hands.object)
  const handBounds = new Box3()

  const views: CameraSet = [
    new FieldCamera(41, [1.7, 1.5, 4.9], [0.2, 0.93, 0], 0.6),
    new FieldCamera(34, [1.22, 0.86, 2.05], [0.86, 0.34, 0.3], 0.4),
    new FieldCamera(39, [-1.64, 1.55, 3.75], [-1.79, 1.27, 1.6], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.9,
    saturation: 1,
    props: { tankHands: handBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      const interview = cut.camera === 2
      attendant.person.visible = interview
      attendant.update(time, interview)
      refreshShadows(interview ? '取材' : '無人')

      const pressing = effect === 'tankHands'
      hands.object.visible = pressing
      if (pressing) {
        const anchor = interview ? heldAnchor : heroAnchor
        if (hands.object.parent !== anchor) anchor.add(hands.object)
        hands.update(effectSeconds)
        track(handBounds, anchor)
        // 手だけでは狭いので、押されている容器ごと指摘できる
        const { x, y, z } = anchor.getWorldPosition(new Vector3())
        handBounds.expandByPoint(new Vector3(x - CAN.width / 2, y, z)).expandByPoint(new Vector3(x + CAN.width / 2, y + CAN.height, z))
      }
    },
    dispose() {},
  }
  return field
}

/** 売り場のマネキン。立つ位置・台の高さ・向き・服・腕。先頭の1体と、最後の1体（ワゴンの奥）が、異変で動く */
const SALE_MANNEQUINS = [
  { at: [-0.3, -0.5], floor: 0.12, facing: 0.16, look: { coat: 0xb08a5c, trousers: 0x2c2e34, scarf: 0x7c2a30 }, pose: { turn: 0.24, tilt: 0.03, raise: [0.1, 0.34], bend: [0.24, 0.95] } },
  { at: [-1.2, -0.85], floor: 0.12, facing: 0.42, look: { coat: 0x2e3c54, trousers: 0x4a4a4c, scarf: null }, pose: { turn: -0.16, tilt: 0.05, raise: [0.28, 0.04], bend: [0.8, 0.2] } },
  { at: [0.62, -0.9], floor: 0.12, facing: -0.1, look: { coat: 0x6a3036, trousers: 0x26262a, scarf: 0xd8cfbc }, pose: { turn: 0.36, tilt: 0.02, raise: [0.06, 0.1], bend: [0.25, 0.3] } },
  { at: [1.98, -0.75], floor: 0, facing: 0.1, look: { coat: 0x5a6250, trousers: 0x3a3430, scarf: 0xb8862e }, pose: { turn: -0.3, tilt: 0.02, raise: [0.12, 0.3], bend: [0.3, 0.9] } },
] as const

/** NWS-23・ANM-73: 開店前の、セールの売り場。台の上のマネキン・コートのアップ・ワゴンの小物をつなぐ。 */
export function createSaleFloor(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x2c2622, 0.016)
  scene.add(new HemisphereLight(0xfff6ec, 0xa89a88, 2.5))
  addMesh(scene, worldBox(18, 0.1, 18, 1.8), library.material('interior', 0xcbbfa8, 0.35), [0, -0.05, -2])
  const wall = library.material('interior', 0xe2d8c6)
  addMesh(scene, worldBox(18, 3.3, 0.1, 2.4), wall, [0, 1.65, -6.2])
  addMesh(scene, worldBox(18, 0.1, 18, 2.4), library.material('interior', 0xd8d2c6), [0, 3.25, -2]).castShadow = false
  for (const x of [-3.4, 3.9]) addMesh(scene, worldBox(0.6, 3.3, 0.6, 2.4), wall, [x, 1.65, -2.7])
  for (const x of [-4.2, -1.4, 1.4, 4.2]) for (const z of [-4.4, -1.8, 0.8]) place(scene, createCeilingPanel(library, 1.6), [x, 3.18, z])

  // 台と、天井から下がるセールの幕
  place(scene, createPlatform(library, [3, 0.12, 1.7]), [-0.3, 0, -0.7])
  const banner = createSaleCard(640, 900, [{ text: '年末', at: 0.2, size: 0.17 }, { text: 'SALE', at: 0.46, size: 0.22, ink: '#ffe28a' }, { text: '最大50％引き', at: 0.71, size: 0.1 }, { text: '31日まで', at: 0.86, size: 0.075 }])
  place(scene, createHangingBanner(banner, [0.85, 1.2], 0.35), [-2.3, 2.36, -2.4], 0.14)
  place(scene, createHangingBanner(banner, [0.85, 1.2], 0.35), [1.35, 2.42, -4.2], -0.08)
  const racks = [[-2.9, -2.5, 0.12, [0x2c3a50, 0x7a6248, 0x4a4c4e]], [-0.5, -3.3, 0, [0x8a5a34, 0x2a2c30, 0x6c7468]], [1.7, -3.1, -0.08, [0x5c2e34, 0x9a8a70, 0x34404c]], [-1.7, -4.9, 0, [0x3c4436, 0x6a4a3a, 0x2c2e38]], [1, -4.9, 0, [0x8c7a5e, 0x2e4258, 0x583038]], [4.2, -4.4, 0, [0x404246, 0x8a6a44, 0x32443c]]] as const
  for (const [i, [x, z, turn, tones]] of racks.entries()) place(scene, createCoatRack(library, tones, 1.7, 230 + i), [x, 0, z], turn)
  place(scene, createSaleWagon(library, createSaleCard(700, 400, [{ text: '手袋・マフラー', at: 0.27, size: 0.2 }, { text: '500円〜', at: 0.66, size: 0.42, ink: '#ffe28a' }])), [2.35, 0, 0.55], -0.06)
  createSpot(scene, 0xfff0da, 20, [1.8, 3.1, 3.4], [-0.2, 1, -0.7], 0.8, 13)
  createSpot(scene, 0xffe8cc, 10, [3.6, 3.1, 2.6], [2.2, 0.8, 0], 0.7, 11)

  const figures = SALE_MANNEQUINS.map(({ at: [x, z], floor, facing, look, pose }) => {
    const figure = createMannequin(library, look)
    figure.setPose(pose)
    place(scene, figure.object, [x, floor, z], facing)
    return figure
  })
  const walkerBounds = new Box3()

  const views: CameraSet = [
    new FieldCamera(41, [1.5, 1.62, 5.2], [-0.05, 1.12, -0.4], 0.6),
    new FieldCamera(35, [0.55, 1.62, 2.5], [-0.27, 1.5, -0.5], 0.5),
    new FieldCamera(38, [2.05, 1.6, 3.7], [2.25, 1.2, 0.3], 0.5),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1,
    saturation: 1,
    props: { mannequin: walkerBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      const moving = effect === 'mannequin'
      const { mannequinStepEvery, mannequinStep } = ANOMALY_TIMING
      // 止まっている時間のほうが長く、動くのは一瞬だけ
      const paces = moving ? effectSeconds / mannequinStepEvery + 0.35 : 0
      const steps = Math.floor(paces) + smooth(0.9, 1, paces % 1)
      const mover = cut.camera === 2 ? SALE_MANNEQUINS.length - 1 : 0
      const { x: cx, z: cz } = field.view.camera.position
      for (const [i, { object, setPose }] of figures.entries()) {
        const { at: [x, z], floor, facing, pose } = SALE_MANNEQUINS[i]
        const toCamera = Math.atan2(cx - x, cz - z)
        const aware = Math.min(steps, 1)
        if (i !== mover || !moving) {
          object.position.set(x, floor, z)
          object.rotation.set(0, facing, 0)
          // ほかの全員の顔も、こちらを向く
          const turn = MathUtils.clamp(toCamera - facing, -1.35, 1.35)
          setPose({ ...pose, turn: pose.turn + (turn - pose.turn) * aware })
          continue
        }
        // ワゴンの奥の1体は、ワゴンの手前で止まり、身を乗り出す
        const walked = Math.min(steps * mannequinStep, mover === 0 ? Math.hypot(cx - x, cz - z) - 0.95 : 0.52)
        const swing = Math.floor(paces) % 2 === 0 ? 1 : -1
        const down = mover === 0 ? smooth(0.7, 0.95, walked) : 0
        object.position.set(x + Math.sin(toCamera) * walked, floor * (1 - down), z + Math.cos(toCamera) * walked)
        object.rotation.set(0.02 + Math.min(walked, 1.6) * 0.035, facing + (toCamera - facing) * aware, swing * 0.035 * aware, 'YXZ')
        const reach = smooth(1, 6, steps)
        setPose({
          turn: pose.turn * (1 - aware),
          tilt: -0.05 * reach,
          raise: [pose.raise[0] + (1.25 - pose.raise[0]) * reach, pose.raise[1] + (1.38 - pose.raise[1]) * reach],
          bend: [pose.bend[0] + (0.22 - pose.bend[0]) * reach, pose.bend[1] + (0.12 - pose.bend[1]) * reach],
        })
      }
      if (moving) track(walkerBounds, figures[mover].object)
      refreshShadows(moving ? `${mover}/${steps.toFixed(1)}/${cut.camera}` : '正常')
    },
    dispose() {},
  }
  return field
}

/** 水辺から見た群れの居場所。カメラごとに、画面に収まる所と大きさを変える */
const FLOCK_STAGES: Readonly<Record<0 | 1 | 2, FlockStage>> = {
  0: { at: [-3, 13.4, -60], size: 7.2 },
  1: { at: [-7, 6.6, -60], size: 3.9 },
  2: { at: [-2, 22.6, -60], size: 9.2 },
}

/** NWS-24・ANM-74: 夕暮れの北川の水辺。岸辺の引きの画・浮かぶカモのアップ・空を渡る群れをつなぐ。 */
export function createWaterside(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0xb98672, 0.0034)
  addSky(scene, 0x33456e, 0xe89a62, 0.5)
  scene.add(new HemisphereLight(0xa8b4d8, 0x8a6a50, 1.5))
  // 対岸へ沈む日。水面に光の道を引く
  addSun(scene, 0xffa860, 3.4, [9, 5, -18], [0, 0, 0], 9)

  const water = createRiverWater(150, 120, -400)
  water.object.position.set(0, 0, -56)
  scene.add(water.object)
  // 手前の岸と、枯れた葦
  const bank = addMesh(scene, projectUv(new PlaneGeometry(40, 5, 60, 10).rotateX(-Math.PI / 2), 1.6), library.material('soil', 0x9a8a68), [0, -0.02, 5.4])
  bank.rotation.x = 0.03
  const random = createRandom(24)
  const reed = new MeshStandardNodeMaterial({ color: 0x9a7f50, roughness: 0.92, side: DoubleSide })
  const reeds = (count: number, [x0, x1]: readonly [number, number], [z0, z1]: readonly [number, number]): Vec3[] => Array.from({ length: count }, (): Vec3 => [x0 + random() * (x1 - x0), -0.05, z0 + random() * (z1 - z0)])
  addMesh(scene, createGrassTufts([...reeds(60, [-5.2, -2.4], [0.6, 2.8]), ...reeds(50, [2.9, 6], [-0.6, 2.4])], 12, 1.05, 24), reed)
  addMesh(scene, createGrassTufts(reeds(90, [-7, 7], [3, 4.4]), 9, 0.3, 25), reed)
  place(scene, createBareTree(library, 5, 6.4), [-7.4, 0, -1.6])

  // 対岸の土手と林・橋・霞む山
  const far = addMesh(scene, projectUv(new PlaneGeometry(500, 40).rotateX(-Math.PI / 2), 6), library.material('soil', 0x6a6048), [0, 0.7, -134])
  far.castShadow = false
  place(scene, createTreeLine(24, 110), [-44, 0.6, -122])
  place(scene, createTreeLine(25, 60), [62, 0.6, -128])
  place(scene, createBridge(library, 90, 5), [44, 5, -98])
  place(scene, createMountains(6, 1100, 64, 0x54586e), [0, -2, -420])

  const ducks = ([[-0.2, -1.2, 0.4], [0.75, -2.3, 0.9], [-1.35, -2.5, 0.2], [0.25, -3.8, -0.4], [1.9, -4, 0.6], [-1.9, -4.9, 1], [-0.6, -6, 0.3], [2.6, -6.4, -0.2], [-3.6, -7, 0.7], [0.9, -8, 0.1], [-2.4, -9.4, 0.5], [3.8, -9, 1.1]] as const).map(([x, z, turn], i) => {
    const duck = markDynamic(createDuck(i < 3))
    duck.rotation.y = turn
    scene.add(duck)
    return { duck, x, z, turn, phase: i * 1.7 }
  })
  const flock = createFlock()
  scene.add(flock.mesh)
  const flockBounds = new Box3()

  const views: CameraSet = [
    new FieldCamera(43, [1.4, 1.75, 6.6], [0, 2.3, -4], 0.6),
    new FieldCamera(32, [1.1, 0.66, 2.7], [-0.15, 0.62, -2.2], 0.4),
    new FieldCamera(37, [0.4, 1.6, 6], [0, 5, -5], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1,
    saturation: 1,
    props: { flockFace: flockBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      water.setFlow(time * 0.25, 0)
      for (const { duck, x, z, turn, phase } of ducks) {
        duck.position.set(x + Math.sin(time * 0.16 + phase) * 0.14, 0.03 + Math.sin(time * 1.5 + phase) * 0.014, z + Math.cos(time * 0.13 + phase) * 0.1)
        duck.rotation.set(Math.sin(time * 1.2 + phase) * 0.03, turn + Math.sin(time * 0.3 + phase) * 0.18, 0)
      }
      const stage = FLOCK_STAGES[cut.camera]
      const { flockSeconds, flockOpen, flockGape } = ANOMALY_TIMING
      const seen = effect === 'flockFace' ? effectSeconds : 0
      const gather = smooth(0, flockSeconds, seen)
      // 口は、息を吸うように開いたまま、わずかに震える
      const open = smooth(flockOpen, flockGape, seen) * (0.92 + 0.08 * Math.sin(time * 2.1))
      flock.update(time, stage, { gather, open, lean: 0.07 * Math.sin(time * 0.4) })
      const [x, y, z] = stage.at
      flockBounds.min.set(x - stage.size * 0.85, y - stage.size * 1.25, z)
      flockBounds.max.set(x + stage.size * 0.85, y + stage.size * 1.05, z)
      refreshShadows('水辺')
    },
    dispose() {},
  }
  return field
}

/** 抽選器の置き場所と、玉の転がり込む皿の中心（X, Y, Z） */
const LOTTERY = { drum: [-0.34, 0.8, 0.02], tray: [0.14, 0.8, 0.1] } as const
/** 出てくる目玉の数と、異変が現れたときに既に出ている数 */
const [EYES, EYES_BEFORE] = [22, 3]

/** 目玉の落ち着く所。皿が埋まると、縁を越えて机の上へ転がり、手前へ寄ってくる */
const EYE_RESTS: readonly Vec3[] = Array.from({ length: EYES }, (_, i): Vec3 => {
  const { ball } = DRUM
  const [x, y, z] = LOTTERY.tray
  const [dx, dz] = [((i * 0.618) % 1) - 0.5, ((i * 0.381) % 1) - 0.5]
  if (i < 9) return [x - 0.15 + (i % 3) * 0.145 + dx * 0.05, y + 0.019 + ball, z - 0.05 + Math.floor(i / 3) * 0.075 + dz * 0.02]
  return [x - 0.42 + ((i * 5) % 13) * 0.076 + dx * 0.03, y + ball, z + 0.245 + (i % 3) * 0.055 + dz * 0.02]
})

/** NRM-02・ANM-75: 商店街の福引き会場。会場・抽選器のアップ・商店会長への取材をつなぐ。 */
export function createLotteryHall(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x9aa4ae, 0.012)
  scene.add(new HemisphereLight(0xe6ecf4, 0x9a8878, 2))
  addMesh(scene, worldBox(16, 0.1, 14, 2), library.material('paving', 0xa8a49a), [0, -0.05, 0])
  // 奥の紅白の幕と、その両脇の、店のシャッター
  place(scene, createFestiveCurtain([6.4, 2.7]), [0, 2.75, -2.5])
  for (const s of [-1, 1]) place(scene, createShop(library, { width: 5.4, name: s < 0 ? '田村精肉' : 'みどり薬局', sign: s < 0 ? '#8a2a20' : '#2a6a48', lit: false, seed: 60 + s }), [s * 5.6, 0, -3.4], -Math.PI / 2)
  addMesh(scene, worldBox(7, 0.06, 4.2, 1.6), library.material('canvas', 0xc4bfb0), [0, 2.95, -0.9])
  const pole = library.material('paintedMetal', 0xa4a8aa, 0.6)
  for (const x of [-3.3, 3.3]) for (const z of [-2.7, 1.1]) addMesh(scene, worldBox(0.05, 2.95, 0.05), pole, [x, 1.47, z])
  const lanterns = createLanterns(library, Array.from({ length: 7 }, (_, i) => ({ at: [-2.7 + i * 0.9, 2.9, -1.9] as const, turn: 0.1 * Math.sin(i * 2.1), label: i, phase: i * 1.3 })))
  scene.add(lanterns.object)
  place(scene, createPrizeShelf(library), [-0.1, 0, -1.85])
  place(scene, createPrizeBoard(library), [-1.72, 0, -1.15], 0.24)
  place(scene, createClothedTable(library, [2.3, LOTTERY.drum[1], 0.9], '1回 抽選券 1枚'), [0, 0, 0])
  addSun(scene, 0xfff0dc, 2.6, [4.5, 5.2, 8], [0, 0.8, -0.6], 4.5)
  createSpot(scene, 0xffe6c4, 14, [-1.2, 2.8, 1.8], [0, 0.9, -0.2], 0.8, 9)

  const drum = createLotteryDrum(library)
  place(scene, drum.object, LOTTERY.drum)
  place(scene, createBallTray(library), LOTTERY.tray)
  const eyes = createEyeballs(EYES)
  scene.add(eyes.mesh)
  const chairman = addInterview(scene, library, 'chairman', [0.72, 0, -0.82], -0.06, [0.86, 1.24, -0.28], 0x2c4a8c)

  const views: CameraSet = [
    new FieldCamera(42, [0.75, 1.62, 3], [-0.2, 1.1, -0.4], 0.6),
    new FieldCamera(33, [0.42, 1.32, 1.3], [0.02, 0.93, 0.06], 0.4),
    new FieldCamera(47, [0.9, 1.5, 2.1], [0.155, 1.02, -0.4], 0.7),
  ]
  // 目玉は動き続けるので、影は落とさない
  eyes.mesh.castShadow = false
  const refreshShadows = createShadowRefresh(scene)
  const [spin, axis, home] = [new Quaternion(), new Vector3(), new Vector3()]
  const eyeBounds = new Box3()
  // アップでは、抽選器まで含めると画面の全体になるので、皿とその周りだけにする
  const wide = new Box3(new Vector3(LOTTERY.drum[0] - 0.28, LOTTERY.drum[1], -0.2), new Vector3(LOTTERY.tray[0] + 0.32, LOTTERY.drum[1] + 0.68, 0.42))
  const close = new Box3(new Vector3(LOTTERY.tray[0] - 0.24, LOTTERY.tray[1], LOTTERY.tray[2] - 0.12), new Vector3(LOTTERY.tray[0] + 0.24, LOTTERY.tray[1] + 0.08, 0.36))
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.94,
    saturation: 1,
    props: { lotteryEyes: eyeBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      const interview = cut.camera === 2
      chairman.person.visible = interview
      chairman.update(time, interview)
      lanterns.sway(time)
      refreshShadows(interview ? '取材' : '無人')

      eyeBounds.copy(cut.camera === 1 ? close : wide)
      const drawing = effect === 'lotteryEyes'
      eyes.mesh.visible = drawing
      if (!drawing) {
        drum.turn(0)
        return
      }
      const { drawSeconds } = ANOMALY_TIMING
      const draws = effectSeconds / drawSeconds
      // 1回まわるごとに、口が下へ来たところで1つ落とす
      drum.turn((Math.floor(draws) + smooth(0, 0.9, draws % 1)) * Math.PI * 2)
      const { camera } = field.view
      const { ball, axis: high, radius } = DRUM
      const mouth: Vec3 = [LOTTERY.drum[0] + radius * 0.72, LOTTERY.drum[1] + high - radius * 0.62, LOTTERY.drum[2] + 0.03]
      for (const [i, [x, y, z]] of EYE_RESTS.entries()) {
        const age = effectSeconds - (i - EYES_BEFORE + 0.45) * drawSeconds
        if (age < 0) {
          eyes.set(i, mouth, 0, spin.identity(), home, 0)
          continue
        }
        // 落ちて、転がって、止まる。止まってから、こちらを向く
        const fall = Math.min(age / 0.24, 1)
        const roll = 1 - (1 - Math.min(Math.max(age - 0.2, 0) / 1.1, 1)) ** 2.4
        const land: Vec3 = [LOTTERY.tray[0] - 0.12, LOTTERY.tray[1] + 0.019 + ball, LOTTERY.tray[2]]
        const over = i < 9 ? 0 : 0.05 * Math.sin(Math.min(roll * 1.25, 1) * Math.PI)
        const at = [0, 1, 2].map((k) => (fall < 1 ? mouth[k] + (land[k] - mouth[k]) * (k === 1 ? fall ** 2 : fall) : land[k] + ([x, y, z][k] - land[k]) * roll))
        axis.set(z - land[2], 0, land[0] - x).normalize()
        spin.setFromAxisAngle(axis, ((1 - roll) * Math.hypot(x - land[0], z - land[2])) / ball + i * 1.7)
        eyes.set(i, [at[0], at[1] + over, at[2]], ball, spin, camera.position, smooth(1.15, 1.6, age))
      }
      eyes.commit(0.5 + 0.5 * Math.sin(effectSeconds * 1.7))
    },
    dispose() {},
  }
  return field
}

/** 廊下に並ぶ玄関。奥行き（Z）・部屋番号・ドアの色・置いてある物 */
const FLATS = [
  { z: 0, room: '305', tint: 0x8c9a92, step: 1 },
  { z: -3.1, room: '304', tint: 0x8c9a92, step: 0 },
  { z: -6.2, room: '303', tint: 0x8c9a92, step: 2 },
  { z: -9.3, room: '302', tint: 0x8c9a92, step: 1 },
  { z: -12.4, room: '301', tint: 0x8c9a92, step: 0 },
] as const
const FLAT_WALL = -0.82

/** NWS-18・ANM-76: 古い集合住宅の、夕方の外廊下。並ぶ玄関・ドアのアップ・住民への取材をつなぐ。 */
export function createCorridor(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x6a7488, 0.014)
  addSky(scene, 0x1e2c48, 0x6c5c60, 0.7)
  scene.add(new HemisphereLight(0xa8bcdc, 0x7a746c, 1.7))
  const [wall, floor] = [library.material('interior', 0xb8b4a6), library.material('concrete', 0x8c8a82)]
  const [near, far] = [3.4, -14.6]
  const [long, middle] = [near - far, (near + far) / 2]
  addMesh(scene, worldBox(2, 0.12, long, 2), floor, [0, -0.06, middle])
  addMesh(scene, worldBox(2.1, 0.12, long, 2.2), library.material('weathered', 0xb0aca0), [0, 2.56, middle])
  addMesh(scene, worldBox(2, 2.6, 0.12, 2.2), wall, [0, 1.25, far])
  // 部屋ごとの壁。ドアの所だけ、開けておく
  const half = FLAT_DOOR.width / 2 + 0.05
  const edges = [near, ...FLATS.flatMap(({ z }) => [z + half, z - half]), far]
  for (let i = 0; i < edges.length; i += 2) addMesh(scene, worldBox(0.1, 2.6, edges[i] - edges[i + 1], 2.2), wall, [FLAT_WALL - 0.05, 1.25, (edges[i] + edges[i + 1]) / 2])
  for (const { z } of FLATS) addMesh(scene, worldBox(0.1, 0.5, half * 2, 2.2), wall, [FLAT_WALL - 0.05, 2.31, z])
  const lintel = library.material('paintedMetal', 0x77807e, 0.3)
  const doors = FLATS.map(({ z, room, tint, step }, i) => {
    const door = createFlatDoor(library, room, tint)
    place(scene, door.object, [FLAT_WALL, 0, z], Math.PI / 2)
    place(scene, createDoorstep(library, step), [FLAT_WALL + 0.16, 0, z + (i % 2 ? 0.74 : -0.66)], i)
    // 台所の窓と、その格子
    const windowZ = z - 1.72
    addMesh(scene, worldBox(0.02, 0.62, 0.8), new MeshStandardNodeMaterial({ color: 0x20262c, roughness: 0.3, emissive: [0xffcf8c, 0x000000, 0xffd9a4, 0x000000, 0xffcf8c][i], emissiveIntensity: 0.55 }), [FLAT_WALL + 0.004, 1.52, windowZ])
    for (let k = 0; k <= 8; k++) addMesh(scene, worldBox(0.016, 0.7, 0.014), lintel, [FLAT_WALL + 0.05, 1.52, windowZ - 0.4 + k * 0.1])
    for (const s of [-1, 1]) addMesh(scene, worldBox(0.05, 0.03, 0.88), lintel, [FLAT_WALL + 0.03, 1.52 + s * 0.35, windowZ])
    return door
  })
  place(scene, createRailing(library, long), [0.94, 0, middle])
  for (const z of [1.5, -1.6, -4.7, -7.8, -10.9]) place(scene, createCorridorLamp(library, z === -7.8 ? 0.4 : 3), [0.1, 2.5, z])
  createSpot(scene, 0xf0f6ec, 13, [0.3, 2.42, 1.5], [-0.4, 0.7, -0.6], 1.05, 8)
  createSpot(scene, 0xf0f6ec, 11, [0.3, 2.42, -3.2], [-0.4, 0.7, -5], 1.05, 9)
  // 手すりの向こうの、向かいの棟と街
  const facades = [118, 119].map((seed) => new MeshStandardNodeMaterial({ ...createFacade(seed, '#8c887e', 0.3, false), emissive: 0xffffff }))
  for (const [i, [x, z, w, h]] of ([[17, -13, 18, 11], [24, -34, 26, 14], [9, -44, 16, 8], [6.5, -62, 9, 16], [15, -66, 7, 21], [34, -60, 12, 11]] as const).entries()) {
    addMesh(scene, worldBox(w, h, 6, 14), facades[i % 2], [x, h / 2 - 7, z])
  }
  const resident = addInterview(scene, library, 'resident', [0.3, 0, -1.15], -0.1, [0.46, 1.22, -0.62], 0x7a7468)

  const arms = createSlotArms(FLATS.length)
  for (const [i, { object }] of arms.entries()) doors[i].object.add(object)
  const armBounds = new Box3()
  const views: CameraSet = [
    new FieldCamera(43, [0.52, 1.52, 2.5], [-0.22, 1.12, -3], 0.6),
    new FieldCamera(36, [0.62, 1.3, 1.02], [-0.72, 1.12, -0.06], 0.4),
    new FieldCamera(40, [0.42, 1.52, 0.72], [0.02, 1.4, -1.4], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const [toCamera, back] = [new Vector3(), new Vector3()]
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1,
    saturation: 0.92,
    props: { slotArms: armBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      const interview = cut.camera === 2
      resident.person.visible = interview
      resident.update(time, interview)
      const reaching = effect === 'slotArms'
      armBounds.makeEmpty()
      for (const [i, arm] of arms.entries()) {
        arm.object.visible = reaching
        doors[i].lift(0)
        if (!reaching) continue
        const { armSeconds, armPoint } = ANOMALY_TIMING
        const seconds = effectSeconds + 1.1 - i * 0.22
        const reach = smooth(0, armSeconds, seconds)
        doors[i].lift(0.75 * smooth(0, 0.5, seconds))
        // 手探りしていた腕が一斉に止まり、カメラを指さす
        const point = smooth(armPoint + i * 0.12, armPoint + 0.7 + i * 0.12, effectSeconds)
        const { y } = FLAT_DOOR.slot
        toCamera.copy(field.view.camera.position)
        doors[i].object.worldToLocal(toCamera)
        const [seed, calm] = [i * 1.9, 1 - point]
        const aim = toCamera.clone().sub(new Vector3(0, y, 0.16)).normalize()
        const tip = new Vector3(0.24 * Math.sin(effectSeconds * 0.9 + seed), y + 0.12 + 0.3 * Math.sin(effectSeconds * 0.63 + seed * 1.3), 0.5 + 0.1 * Math.sin(effectSeconds * 1.2 + seed)).multiplyScalar(calm).addScaledVector(new Vector3(0, y, 0.16).addScaledVector(aim, 0.56), point)
        const elbow = new Vector3(0.1 * Math.sin(effectSeconds * 0.7 + seed + 1), y - 0.13, 0.34).multiplyScalar(calm).addScaledVector(new Vector3(0, y - 0.03, 0.2).addScaledVector(aim, 0.24), point)
        back.set(0.25 * Math.sin(effectSeconds * 0.8 + seed) * calm, 1, -0.2 * calm)
        arm.setPose({
          path: [new Vector3(0, y, -0.12), new Vector3(0, y, 0.05), elbow, tip],
          reach,
          back: back.normalize(),
          curl: (finger) => (0.42 + 0.34 * Math.sin(effectSeconds * 2.3 + finger * 0.8 + seed)) * calm + (finger === 0 ? 0.04 : 1.25) * point,
          spread: 1.4 - point,
        })
        // 住民の後ろでは、手前の1本はカメラの脇になる
        if (reach > 0.05 && (cut.camera !== 1 || i === 0) && (cut.camera !== 2 || i > 0) && i < 4) {
          armBounds.expandByPoint(doors[i].object.localToWorld(new Vector3(-0.16, y - 0.14, 0))).expandByPoint(doors[i].object.localToWorld(new Vector3(0.16, y + 0.14, 0))).expandByPoint(doors[i].object.localToWorld(tip.clone()))
        }
      }
      // 腕は動き続けるので、異変の間だけ、影を描き直す
      refreshShadows(reaching ? effectSeconds.toFixed(1) : interview ? '取材' : '無人')
    },
    dispose() {},
  }
  return field
}

/** NWS-09・ANM-77: 取引を終えた市場。フロア・値動きの画面・株価の流れる輪をつなぐ。 */
export function createExchange(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x0a0e14, 0.016)
  scene.add(new HemisphereLight(0xc4d4ec, 0x5a5650, 1.7))
  addMesh(scene, worldBox(26, 0.1, 22, 2), library.material('carpet', 0x4e5866), [0, -0.05, -4])
  const wall = library.material('interior', 0x8a8e94)
  addMesh(scene, worldBox(26, 6, 0.1, 2.4), wall, [0, 3, -11])
  for (const s of [-1, 1]) addMesh(scene, worldBox(0.1, 6, 22, 2.4), wall, [s * 9.5, 3, -4])
  addMesh(scene, worldBox(26, 0.1, 22, 2.4), library.material('interior', 0x4c5258), [0, 5.05, -4]).castShadow = false
  for (const x of [-6, -2, 2, 6]) for (const z of [-8.5, -4, 0.5]) place(scene, createCeilingPanel(library, 1.1), [x, 4.98, z])

  const screens = createExchangeScreens()
  const board = createPriceWall(library, screens.chart)
  place(scene, board.object, [0, 0, -10.8])
  const hall = createTickerRing(library, screens)
  place(scene, hall.object, [0, 0, -4.4])
  const hero = createDealerDesk(library, screens.chart, [0, 1], 7)
  place(scene, hero.object, [-2.75, 0, 0.7])
  for (const [i, [x, z]] of ([[-5.3, 0.7], [2.9, 0.4], [5.4, 0.4], [-6.4, -4.2], [6.4, -4.2], [-6.4, -7.4], [6.4, -7.4]] as const).entries()) place(scene, createDealerDesk(library, screens.chart, [i % 3], 11 + i).object, [x, 0, z], 0)
  for (const [x, z, turn] of [[-2.2, 1.75, 0.5], [2.8, 1.25, -0.3], [-6.2, -3.3, 0.2], [6.2, -3.2, -0.4], [5.2, 1.3, 0.3]] as const) place(scene, createOfficeChair(library), [x, 0, z], turn)
  createSpot(scene, 0xe4ecfa, 60, [2.4, 4.8, 2], [0, 0.8, -4.4], 0.8, 16)
  createSpot(scene, 0xfff0dc, 16, [-1.6, 3.4, 2.4], [-2.8, 0.7, 0.6], 0.7, 8)

  const chartBounds = new Box3()
  // カメラごとに、異変の映る画面が違う
  const shown = [[board.screen, hall.ring], [hero.screens], [hall.ring, board.screen]].map((parts) => {
    const box = new Box3()
    for (const part of parts) box.union(boundsOf(part))
    return box
  })
  const views: CameraSet = [
    new FieldCamera(44, [1.5, 1.85, 3.6], [-0.3, 2.05, -4.4], 0.6),
    new FieldCamera(34, [-2.72, 1.28, 2.05], [-3.02, 1.05, 0.55], 0.4),
    new FieldCamera(30, [-1.3, 2.55, 1], [0.1, 3, -4.4], 0.5),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1,
    saturation: 1,
    props: { pulseChart: chartBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      chartBounds.copy(shown[cut.camera])
      screens.update(time, effect === 'pulseChart' ? effectSeconds : null)
      refreshShadows('フロア')
    },
    dispose() {},
  }
  return field
}

const STAR_DESK: Vec3 = [1.3, 0, -1.75]
/** 天窓の外に置く空の板の位置と大きさ・その上での目の中心と、目頭から目尻までの半分（m） */
const STAR_SKY = { at: [0, 6, -14], size: [26, 22], eye: [-2.3, 0.35, 3] } as const

/** NRM-04・ANM-78: 天文台の観測ドーム。望遠鏡と開いた天窓・望遠鏡の映像・職員への取材をつなぐ。 */
export function createStarDome(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x0a0c12, 0.006)
  scene.add(new HemisphereLight(0x9aa8c8, 0x6a5450, 1.15))
  place(scene, createDome(library), [0, 0, 0])
  place(scene, createReflector(library, 0.72), [-1.05, 0, -0.5], -0.12)
  const eye = createSkyEye()
  const { at, size, eye: skyAt } = STAR_SKY
  const views3d = createStarViews(eye, [...skyAt])
  const sky = new Mesh(new PlaneGeometry(...size), views3d.sky)
  sky.position.set(...at)
  scene.add(sky)
  place(scene, createObservingDesk(library, views3d.monitor), STAR_DESK)
  place(scene, createOfficeChair(library), [0.1, 0, -1.25], 2.2)
  // 目を暗さに慣らすための、赤い常夜灯
  for (const [x, y, z, power] of [[2.9, 1.3, 1.2, 2.6], [-3, 1.3, -1.7, 3.4], [2.15, 1.35, -2.4, 1.1]] as const) {
    const lamp = new PointLight(0xff4a2c, power, 6, 1.6)
    lamp.position.set(x, y, z)
    scene.add(lamp)
  }
  createSpot(scene, 0xdfe6f6, 34, [2.4, 3.4, 3], [-0.6, 1.2, -0.8], 0.75, 12)
  createSpot(scene, 0xffe4c4, 9, [1.2, 2.5, 1.7], [2.05, 1.3, -0.8], 0.5, 7)
  const astronomer = addInterview(scene, library, 'astronomer', [2.12, 0, -0.78], -0.28, [2.16, 1.24, -0.28], 0x3f4f6e)

  const [mx, my, mz] = STAR_MONITOR.at.map((value, i) => value + STAR_DESK[i])
  const [mw, mh] = STAR_MONITOR.size
  const screen = new Box3(new Vector3(mx - mw * 0.4, my - mh * 0.34, mz), new Vector3(mx + mw * 0.4, my + mh * 0.36, mz + 0.01))
  const slit = new Box3(new Vector3(at[0] + skyAt[0] - 1.75, at[1] + skyAt[1] - 2.1, at[2]), new Vector3(at[0] + skyAt[0] + 1.75, at[1] + skyAt[1] + 2.3, at[2] + 0.1))
  const eyeBounds = new Box3()
  const views: CameraSet = [
    new FieldCamera(52, [1.3, 1.4, 3.3], [0.02, 2.05, -1.5], 0.6),
    new FieldCamera(31, [mx + 0.2, my + 0.08, mz + 1.62], [mx + 0.02, my - 0.01, mz], 0.35),
    new FieldCamera(38, [1.5, 1.52, 1.05], [1.8, 1.42, -1.2], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.1,
    saturation: 0.95,
    props: { skyEye: eyeBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      const interview = cut.camera === 2
      astronomer.person.visible = interview
      astronomer.update(time, interview)
      refreshShadows(interview ? '取材' : '無人')
      eyeBounds.copy(cut.camera === 0 ? slit : screen)

      if (effect !== 'skyEye') {
        eye.set({ open: 0, gaze: [0, 0], pupil: 0.4 })
        return
      }
      const { open, wide, find } = ANOMALY_TIMING.skyEye
      // 薄く開いてから見開き、辺りを探す。カメラを見つけると、瞳孔が針の先まで縮む
      const lids = 0.3 * smooth(open, open + 0.9, effectSeconds) + 0.7 * smooth(wide - 0.5, wide, effectSeconds)
      const blink = smooth(0.985, 0.998, Math.sin(effectSeconds * 1.21 + 0.7))
      const found = smooth(find, find + 0.12, effectSeconds)
      const search = Math.floor(effectSeconds * 0.9)
      const dart = (k: number, seed: number): number => Math.sin((search + k) * 2.4 + seed)
      const step = smooth(0, 0.14, (effectSeconds * 0.9) % 1)
      const look = (seed: number): number => (dart(-1, seed) + (dart(0, seed) - dart(-1, seed)) * step) * (1 - found)
      eye.set({
        open: Math.max(lids * (1 - blink) * (1 + 0.12 * found), 0),
        gaze: [look(0.4), look(2.1) * 0.8 - 0.05 * found],
        pupil: 0.52 - 0.32 * found + 0.02 * Math.sin(effectSeconds * 7) + 0.05 * Math.sin(effectSeconds * 0.8),
      })
    },
    dispose() {},
  }
  return field
}

/** 1本の串に並ぶ指の数。串は、付け根からこの位置（m）を貫く */
const SKEWERED = { fingers: 4, pierced: 0.043, groups: 3 } as const

/** NWS-07・ANM-79: 開店前の焼き鳥店。店の中・炭火の串・店主への取材をつなぐ。 */
export function createSkewerBar(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x120c08, 0.02)
  scene.add(new HemisphereLight(0xffdcb4, 0x5a3c28, 0.75))
  place(scene, createGrillBar(library), [0, 0, 0])
  const lanterns = createLanterns(library, Array.from({ length: 6 }, (_, i) => ({ at: [-2.3 + i * 0.92, 2.5, 0.72] as const, turn: 0.1 * Math.sin(i * 2.1), label: i, phase: i * 1.3 })))
  lanterns.object.traverse((part) => {
    part.castShadow = false
  })
  scene.add(lanterns.object)
  const grill = createSkewerGrill()
  const grillAt: Vec3 = [0, BAR.counter, 0.02]
  // 串の肉は、何本かずつまとめて、指と入れ替える
  const { sticks, pitch, y: skewerY } = GRILL
  const batches = Array.from({ length: SKEWERED.groups }, () => new Group())
  place(scene, grill.object, grillAt)
  grill.object.updateMatrixWorld(true)
  for (const [i, meat] of grill.meats.entries()) batches[i % batches.length].attach(meat)
  for (const batch of batches) {
    mergeStatic(batch)
    scene.add(markDynamic(batch))
  }
  const smoke = createSmoke([1.3, 0.85], 2, 0xb8a894, 0.15)
  place(scene, smoke, [0, BAR.counter + 0.2, -0.04])
  createSpot(scene, 0xffd9a8, 26, [0.7, 2.6, 2.1], [0, 0.9, -0.2], 0.7, 9)
  createSpot(scene, 0xffcf98, 20, [-1.6, 2.6, 0.9], [-0.1, 1.5, -1.6], 0.95, 8)
  const embers = new PointLight(0xff6a24, 0.36, 2.6, 1.7)
  embers.position.set(0, BAR.counter + 0.5, 0.05)
  scene.add(embers)
  const master = addInterview(scene, library, 'grillMaster', [0.42, 0, -0.62], -0.1, [0.62, 1.22, 0.02], 0x34383c)

  const fingers = createFingers(sticks * SKEWERED.fingers)
  scene.add(fingers.object)
  const fingerBounds = new Box3()
  const [wide, close] = [[0.66, 0.2], [0.27, 0.15]].map(([x, z]) => new Box3(new Vector3(-x, BAR.counter + 0.12, -z), new Vector3(x, BAR.counter + 0.27, z + 0.02)))
  const views: CameraSet = [
    new FieldCamera(43, [0.95, 1.64, 1.95], [-0.1, 1.13, -0.4], 0.6),
    new FieldCamera(34, [0.24, 1.5, 0.72], [0.01, BAR.counter + 0.16, 0.0], 0.4),
    new FieldCamera(48, [0.08, 1.72, 1.7], [0.12, 1.22, -0.5], 0.7),
  ]
  // 指は動き続けるので、影は落とさない
  fingers.object.traverse((part) => {
    part.castShadow = false
  })
  const refreshShadows = createShadowRefresh(scene)
  const [at, turn] = [new Matrix4(), new Matrix4()]
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.02,
    saturation: 0.98,
    props: { fingerSkewers: fingerBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      const interview = cut.camera === 2
      master.person.visible = interview
      master.update(time, interview)
      lanterns.sway(time)
      embers.intensity = 0.36 + 0.05 * Math.sin(time * 5.3) * Math.sin(time * 3.1)
      fingerBounds.copy(cut.camera === 1 ? close : wide)

      const changed = effect === 'fingerSkewers'
      // 目の前では替わらない。いまの映像に切り替わった時までに替わった分だけを見せる
      const turned = changed ? Math.min(1 + Math.floor(Math.max(effectSeconds - cut.seconds, 0) / ANOMALY_TIMING.fingerEvery), batches.length) : 0
      for (const [i, batch] of batches.entries()) batch.visible = i >= turned
      fingers.object.visible = changed
      refreshShadows(`${interview}/${turned}`)
      if (!changed) return
      const { fingerBeckon } = ANOMALY_TIMING
      // ばらばらに引きつっていた指が、やがて揃って、手招きを始める
      const together = smooth(fingerBeckon, fingerBeckon + 0.8, effectSeconds)
      const beckon = 0.04 + 0.85 * (0.5 - 0.5 * Math.cos((effectSeconds - fingerBeckon) * 5.2)) ** 1.4
      for (let i = 0; i < sticks; i++) {
        const shown = i % batches.length < turned
        for (let k = 0; k < SKEWERED.fingers; k++) {
          const seed = i * 3.7 + k * 1.9
          const twitch = 0.1 + 0.7 * Math.max(0, Math.sin(effectSeconds * (2.1 + (seed % 1)) + seed)) ** 3 + 0.12 * Math.sin(effectSeconds * 23 + seed * 5) * Math.max(0, Math.sin(effectSeconds * 0.9 + seed)) ** 6
          const side = k % 2 === 0 ? 1 : -1
          const size = shown ? 1.12 : 0
          at.makeTranslation((i - (sticks - 1) / 2) * pitch, BAR.counter + skewerY + 0.004, grillAt[2] - 0.115 + k * 0.066)
          at.multiply(turn.makeRotationY(side * 0.95 + 0.2 * Math.sin(seed * 2.3)))
          at.multiply(turn.makeRotationZ(0.35 * Math.sin(seed * 1.7)))
          at.multiply(turn.makeScale(size, size, size)).multiply(turn.makeTranslation(0, 0, -SKEWERED.pierced))
          fingers.set(i * SKEWERED.fingers + k, at, twitch * (1 - together) + beckon * together)
        }
      }
      fingers.commit()
    },
    dispose() {},
  }
  return field
}

/** 居間の窓に書かれる字。面の左上からの位置（m） */
const WARNING = { size: 0.3, lines: ['つぎは', 'そっち'] } as const

/** NWS-13・ANM-80: 夜の居間。部屋の全体・加湿器・壁の湿度計をつなぐ。どの画にも、曇った窓が映る。 */
export function createLivingRoomScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x0e0c0a, 0.012)
  scene.add(new HemisphereLight(0xfff0dc, 0x6a5440, 0.95))
  place(scene, createLivingRoom(library), [0, 0, 0])
  const { x: cx, y: cy, width, height } = PANES
  const stove: Vec3 = [1.5, 0, 0.62]
  place(scene, createStove(), stove, -0.35)
  place(scene, createKettlePot(), [stove[0], 0.618, stove[2]], 2.6)
  place(scene, createDryingRail(library, 1.25), [-1.95, 1.42, 0.62], 0.42)
  place(scene, createKotatsu(library), [-0.35, 0, 1.75], 0.12)
  const shelf: Vec3 = [1.5, 0.74, 0.34]
  place(scene, createLowShelf(library, shelf), [cx, 0, 0.02])
  const mist: Vec3 = [cx - 0.42, shelf[1], 0.2]
  place(scene, createHumidifier(), mist, 0.2)
  place(scene, createHygrometer(), [cx + width / 2 + 0.52, 1.56, 0.001])
  const steam = createSmoke([0.2, 0.46], 1, 0xc4ccd0, 0.5)
  place(scene, steam, [mist[0], mist[1] + HUMIDIFIER_TOP - 0.01, mist[2]])
  const kettleSteam = createSmoke([0.13, 0.3], 1, 0xc4ccd0, 0.3)
  place(scene, kettleSteam, [stove[0] - 0.15, 0.73, stove[2] + 0.09])
  createSpot(scene, 0xffe2ba, 30, [0.5, 2.5, 3], [0, 0.6, 0.5], 0.95, 9)
  createSpot(scene, 0xffe8c8, 7, [1.4, 2.4, 1.6], [0.9, 1.4, 0], 0.7, 5)
  const fire = new PointLight(0xff7a30, 1.6, 3, 1.7)
  fire.position.set(stove[0] - 0.1, 0.5, stove[2] + 0.35)
  scene.add(fire)

  // 書き進むのは、右の戸の側。縦に2行
  const { size, lines } = WARNING
  const letters = lines.flatMap((line, column) => [...line].map((char, row) => ({ char, size, at: [width * 0.93 - size - column * 0.43, 0.13 + row * size * 1.08] as const })))
  const glass = createFogGlass([width, height], { letters, palm: null }, [0.2, 0.215, 0.23], 80)
  glass.mesh.position.set(cx, cy, -0.028)
  scene.add(glass.mesh)

  const [right, top] = [cx - width / 2 + width * 0.95, cy + height / 2 - 0.1]
  const writingBounds = new Box3(new Vector3(right - 0.8, top - 1.02, -0.03), new Vector3(right, top, -0.02))
  const views: CameraSet = [
    new FieldCamera(47, [0.85, 1.55, 3.6], [0.02, 1.08, 0.3], 0.6),
    new FieldCamera(43, [-0.1, 1.3, 1.85], [-0.12, 1.16, 0], 0.4),
    new FieldCamera(37, [0.42, 1.5, 2.15], [0.62, 1.52, 0], 0.4),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.98,
    saturation: 0.96,
    props: { fogWriting: writingBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      fire.intensity = 1.6 + 0.1 * Math.sin(time * 4.1) * Math.sin(time * 2.7)
      const { start, end } = ANOMALY_TIMING.fogWriting
      glass.set(1, effect === 'fogWriting' ? MathUtils.clamp((effectSeconds - start) / (end - start), 0, 1) : 0)
      refreshShadows('居間')
    },
    dispose() {},
  }
  return field
}

/** NRM-22・ANM-81: 診療所の診察室。部屋の全体・胸の写真・医師への取材をつなぐ。どの画にも、写真が映る。 */
export function createClinicScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x10130f, 0.01)
  scene.add(new HemisphereLight(0xeef4f0, 0x6c7068, 1.05))
  place(scene, createClinicRoom(library), [0, 0, 0])
  const film = createChestFilm(0.95)
  const { at: boxAt, film: [fw, fh] } = LIGHT_BOX
  place(scene, createLightBox(library, film.material), [...boxAt])
  const desk: Vec3 = [0.02, 0, 0.36]
  place(scene, createClinicDesk(library), desk)
  place(scene, createStethoscope(), [desk[0] + 0.02, 0.72, desk[2] + 0.12], 0.3)
  place(scene, createOfficeChair(library), [-0.42, 0, 1.08], 2.7)
  place(scene, createExamBed(library), [-2.1, 0, 1.6])
  place(scene, createPartition(library, 1.1), [-1.62, 0, 1.3], Math.PI / 2)
  createSpot(scene, 0xf6fbf4, 30, [0.7, 2.5, 3.2], [0, 0.9, 0.2], 0.9, 9)
  createSpot(scene, 0xf2f8f4, 10, [1.6, 2.45, 2.4], [0.5, 1.4, 0.9], 0.55, 6)
  // 写真の面から漏れる、青白い光
  const leak = new PointLight(0xcfe4ff, 0.5, 2.2, 1.8)
  leak.position.set(boxAt[0] - 0.24, boxAt[1], 0.4)
  scene.add(leak)
  const doctor = addInterview(scene, library, 'doctor', [0.52, 0, 0.98], -0.16, [0.6, 1.24, 1.5], 0xaab0b0)
  doctor.person.add(createNeckStethoscope())

  const [fx, fy] = [boxAt[0] - 0.242, boxAt[1]]
  const filmBounds = new Box3(new Vector3(fx - fw / 2, fy - fh / 2, 0.07), new Vector3(fx + fw / 2, fy + fh / 2, 0.08))
  const views: CameraSet = [
    new FieldCamera(41, [1.25, 1.58, 3.5], [-0.06, 1.17, 0.2], 0.6),
    new FieldCamera(32, [fx + 0.34, fy - 0.03, 1.52], [fx + 0.05, fy - 0.012, 0.07], 0.35),
    new FieldCamera(39, [0.18, 1.5, 2.55], [0.17, 1.42, 0.98], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.98,
    saturation: 0.94,
    props: { chestFilm: filmBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      const interview = cut.camera === 2
      doctor.person.visible = interview
      doctor.update(time, interview)
      refreshShadows(interview ? '取材' : '無人')
      if (effect !== 'chestFilm') {
        film.set({ hands: 0, skull: 0, pull: 0, jaw: 0 })
        return
      }
      const { hands, grab, skull, gape } = ANOMALY_TIMING.chestFilm
      // 指が肋骨の間から伸び、掴んで、内側から揺さぶる
      const beat = (effectSeconds * 1.15) % 1
      const wrench = smooth(0, 0.12, beat) * (1 - smooth(0.2, 0.75, beat))
      film.set({
        hands: smooth(hands, grab, effectSeconds),
        pull: smooth(grab, grab + 0.4, effectSeconds) * (0.25 + 0.75 * wrench) * (Math.floor(effectSeconds * 1.15) % 2 === 0 ? 1 : -0.7),
        skull: smooth(skull, skull + 2.4, effectSeconds),
        jaw: smooth(gape, gape + 1.4, effectSeconds) * (0.8 + 0.2 * Math.sin(effectSeconds * 2.3)),
      })
    },
    dispose() {},
  }
  return field
}

/** 床に寝かせた人形の、首の継ぎ目の位置と、頭を向けた角度。机の上の1体は、背を支えて起こしてある */
const LYING = { at: [0.02, 0.172, 2.55], turn: Math.PI / 2 + 0.12 } as const
const SEATED = { at: [-0.4, 1.36, 1.46], turn: 0.2, lean: -0.16, table: 0.72 } as const

/** NWS-17・ANM-82: 体育館の、心肺蘇生の講習。会場の全体・床の人形・職員への取材をつなぐ。どの画にも、人形が映る。 */
export function createGymnasiumScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x1a1c1c, 0.012)
  scene.add(new HemisphereLight(0xf2f4ee, 0x9a8468, 1.9))
  place(scene, createGymnasium(library), [0, 0, 0])
  place(scene, createExerciseMat(library), [0.22, 0, 2.6], 0.06)
  place(scene, createExerciseMat(library), [-1.75, 0, 1.95], 0.1)
  createSpot(scene, 0xfff4e0, 60, [2.2, 4.6, 5.4], [0, 0.4, 2.2], 0.6, 13)
  createSpot(scene, 0xf4f6ee, 26, [-2.6, 4.2, 4.6], [-0.4, 0.9, 1.6], 0.6, 12)

  /** 寝かせた人形。頭は、turn の向きの奥（-Z）を向く */
  const lay = (at: Vec3, turn: number): TrainingDummy => {
    const dummy = createTrainingDummy(library)
    dummy.object.rotation.set(-Math.PI / 2, 0, 0)
    place(scene, new Group().add(dummy.object), at, turn)
    return dummy
  }
  const patient = lay([...LYING.at], LYING.turn)
  lay([-1.92, 0.172, 1.9], Math.PI / 2 + 0.16)
  // 取材の画だけに映る、机と、起こした人形
  const demonstration = new Group()
  const [sx, sy, sz] = SEATED.at
  place(demonstration, createFoldingTable(library, [1.1, SEATED.table, 0.6]), [sx + 0.05, 0, sz - 0.05], 0.05)
  mergeStatic(demonstration)
  const seated = createTrainingDummy(library)
  seated.object.rotation.set(SEATED.lean, 0, 0)
  place(demonstration, new Group().add(seated.object), [sx, sy, sz], SEATED.turn)
  scene.add(markDynamic(demonstration))
  const instructor = addInterview(scene, library, 'instructor', [0.44, 0, 1.9], -0.14, [0.56, 1.24, 2.42], 0x2e3a4c)

  const dummyBounds = new Box3()
  const lying = new Box3(new Vector3(LYING.at[0] - 0.36, 0.05, LYING.at[2] - 0.2), new Vector3(LYING.at[0] + 0.5, 0.4, LYING.at[2] + 0.2))
  const close = new Box3(new Vector3(LYING.at[0] - 0.33, 0.08, LYING.at[2] - 0.16), new Vector3(LYING.at[0] + 0.2, 0.36, LYING.at[2] + 0.14))
  const upright = new Box3(new Vector3(sx - 0.27, sy - 0.4, sz - 0.1), new Vector3(sx + 0.27, sy + 0.35, sz + 0.12))
  const views: CameraSet = [
    new FieldCamera(42, [0.75, 1.55, 5.1], [-0.42, 0.36, 2.1], 0.6),
    new FieldCamera(34, [0.24, 0.82, 3.72], [0.03, 0.2, 2.56], 0.4),
    new FieldCamera(39, [0.1, 1.5, 3.46], [0.08, 1.4, 1.9], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const target = new Vector3()
  /** 頭をカメラへ向ける角度（横・上下） */
  const facing = ({ object }: TrainingDummy, limit: number): readonly [number, number] => {
    object.worldToLocal(target.copy(field.view.camera.position))
    const turn = MathUtils.clamp(Math.atan2(target.x, target.z), -limit, limit)
    return [turn, MathUtils.clamp(-Math.atan2(target.y - 0.2, Math.hypot(target.x, target.z)), -0.5, 0.4)]
  }
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.96,
    saturation: 0.95,
    props: { breathingDummy: dummyBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      const interview = cut.camera === 2
      demonstration.visible = interview
      instructor.person.visible = interview
      instructor.update(time, interview)
      dummyBounds.copy([lying, close, upright][cut.camera])
      const changed = effect === 'breathingDummy'
      refreshShadows(`${interview}/${changed}`)
      if (!changed) {
        patient.setPose(DUMMY_REST)
        seated.setPose(DUMMY_REST)
        return
      }
      const { breath, eyes, turn, reach } = ANOMALY_TIMING.breathingDummy
      // 止まっていた胸が動き、目が開き、首がゆっくりとカメラを向く
      const phase = (effectSeconds - breath) * 2.35
      const chest = smooth(breath, breath + 0.8, effectSeconds) * (0.5 - 0.5 * Math.cos(phase)) ** 0.8
      const wake = smooth(eyes, eyes + 0.5, effectSeconds)
      const lids = smooth(0.985, 0.998, Math.sin(effectSeconds * 1.37 + 0.4))
      const follow = smooth(turn, turn + 1.5, effectSeconds)
      const raised = smooth(reach, reach + 2.2, effectSeconds)
      for (const [dummy, limit, arm] of [[patient, 1.25, 1.5], [seated, 0.9, 1.25]] as const) {
        const [side, nod] = facing(dummy, limit)
        dummy.setPose({
          blink: Math.max(1 - 1.35 * wake, lids * wake),
          gaze: [clamp(side * 1.5) * wake * (1 - follow * 0.8), 0],
          mouth: 0.2 + 0.3 * chest + 0.45 * smooth(reach, reach + 1, effectSeconds),
          head: [side * follow, -0.16 + (nod + 0.16) * follow, 0.1 * follow * Math.sin(effectSeconds * 0.9)],
          breath: chest,
          raise: [0, raised * arm + 0.04 * Math.sin(effectSeconds * 6.3) * raised],
          bend: [0.1, 0.1 + raised * 0.25],
        })
      }
    },
    dispose() {},
  }
  return field
}

/** 洗濯機の置き場所と、洗濯槽の回る速さ（1秒あたりの周） */
const LAUNDRY = { at: [0.45, 0.045, 0.42], speed: 0.72 } as const

/** NWS-25・ANM-83: 集合住宅の洗面所。部屋の全体・洗濯機の窓・騒音計をつなぐ。どの画にも、回る窓が映る。 */
export function createWashroomScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x12100e, 0.012)
  scene.add(new HemisphereLight(0xfff4e4, 0x74644e, 0.95))
  place(scene, createWashroom(library), [0, 0, 0])
  const [wx, wy, wz] = LAUNDRY.at
  place(scene, createWashingMachine('hollow'), [...LAUNDRY.at])
  place(scene, createDetergent(), [wx - 0.16, wy + 0.963, wz - 0.16], 0.2)
  place(scene, createLaundryBasket(), [-0.16, 0, 0.42], 0.6)
  const load = createDrumLoad(library)
  const pane: Vec3 = [wx, wy + WASHER_WINDOW.y, wz + WASHER_WINDOW.z]
  place(scene, load.object, pane)
  const meter = createSoundMeter(0.78)
  place(scene, meter.object, [0.08, 0, 1.24], -0.1)
  createSpot(scene, 0xffeed6, 20, [-0.3, 2.38, 2.3], [0.2, 0.7, 0.3], 0.85, 7)
  createSpot(scene, 0xfff2e0, 9, [0.1, 1.5, 2.5], [wx, pane[1], pane[2]], 0.24, 5)

  const { radius } = WASHER_WINDOW
  const paneBounds = new Box3(new Vector3(pane[0] - radius, pane[1] - radius, pane[2]), new Vector3(pane[0] + radius, pane[1] + radius, pane[2] + 0.03))
  const views: CameraSet = [
    new FieldCamera(45, [-0.12, 1.42, 3.2], [0.08, 0.86, 0.4], 0.6),
    new FieldCamera(32, [0.2, 0.74, 1.78], [0.5, 0.565, 0.52], 0.4),
    new FieldCamera(38, [-0.12, 0.98, 2.12], [0.34, 0.7, 0.8], 0.4),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.98,
    saturation: 0.95,
    props: { drumFace: paneBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      refreshShadows('洗面所')
      const { speed } = LAUNDRY
      const reading = 60 + 1.6 * Math.sin(Math.floor(time * 1.6) * 2.7)
      if (effect !== 'drumFace') {
        meter.set(reading)
        load.set({ turn: time * speed, slosh: 1, face: null })
        return
      }
      const { slow, stop, press, open, speak } = ANOMALY_TIMING.drumFace
      // 回る速さが落ち、止まった槽の中で、顔だけが窓へ寄ってくる
      const braking = MathUtils.clamp(effectSeconds - slow, 0, stop - slow)
      const lag = braking ** 2 / (2 * (stop - slow)) + Math.max(effectSeconds - stop, 0)
      const still = smooth(slow, stop, effectSeconds)
      const drawn = smooth(press, press + 0.9, effectSeconds)
      const { x, z } = field.view.camera.position
      meter.set(reading - 4 * still)
      load.set({
        turn: (time - lag) * speed + 0.02 * Math.sin(effectSeconds * 1.6) * still,
        slosh: 1 - 0.75 * still,
        face: {
          press: drawn,
          blink: Math.max(1 - 1.3 * smooth(open, open + 0.2, effectSeconds), smooth(0.985, 0.998, Math.sin(effectSeconds * 1.51))),
          gaze: clamp(Math.atan2(x - pane[0], z - pane[2]) * 1.6),
          mouth: 0.12 + 0.75 * smooth(speak, speak + 0.3, effectSeconds) * Math.abs(Math.sin(effectSeconds * 3.4)) ** 0.7,
          tilt: 0.14 + 0.03 * Math.sin(effectSeconds * 1.2),
        },
      })
    },
    dispose() {},
  }
  return field
}

/** 地面を伝わる工事の振動の強さ（0〜1）。数秒おきに、強まっては収まる */
const quake = (time: number): number => Math.max(Math.sin(time * 0.9) * 0.75 + Math.sin(time * 0.37 + 1) * 0.35, 0) ** 1.4

/** NRM-21・ANM-84: 振動で戸棚の開く台所。部屋の全体・戸棚・食卓に置いたコップをつなぐ。どの画にも、戸棚が映る。 */
export function createKitchenScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x14130f, 0.01)
  scene.add(new HemisphereLight(0xe8eef4, 0x7c6a50, 0.85))
  place(scene, createKitchen(library), [0, 0, 0])
  const cupboard = createQuakingCupboard(library)
  place(scene, cupboard.object, [...CUPBOARD.at])
  const man = createFoldedMan(library)
  place(scene, man.object, [...CUPBOARD.at])
  place(scene, createDiningTable(library), [0.1, 0, 1.55])
  const glass = createShakenGlass()
  place(scene, glass.object, [-0.27, 0.7175, 1.87])
  // 左の窓から差す昼の光と、天井の灯
  createSpot(scene, 0xe4eefa, 17, [-1.9, 1.9, 2.1], [0.3, 1.2, 0.2], 0.95, 8)
  createSpot(scene, 0xffecd0, 13, [0.3, 2.5, 2.2], [0.1, 1.3, 0.2], 0.8, 7)

  const [cx, cy, cz] = CUPBOARD.at
  const bounds = new Box3(new Vector3(cx - FOLDED.width / 2, cy, cz - 0.05), new Vector3(cx + FOLDED.width / 2, cy + FOLDED.height, cz + 0.02))
  const views: CameraSet = [
    new FieldCamera(50, [-0.62, 1.5, 3.1], [0.06, 1.5, 0.2], 0.6),
    new FieldCamera(36, [0.34, 1.62, 2.2], [cx, cy + 0.32, cz], 0.4),
    new FieldCamera(60, [-0.5, 0.9, 3.15], [-0.04, 1.2, 0.4], 0.4),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1,
    saturation: 0.95,
    props: { foldedMan: bounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      refreshShadows('台所')
      const shake = quake(time)
      glass.set(shake, time)
      const { open, eyes, raise, reach } = ANOMALY_TIMING.foldedMan
      const inside = effect === 'foldedMan'
      man.object.visible = inside
      if (!inside) {
        // 揺れに合わせて、戸が少しずつ開き、収まると戻る
        const drift = 0.5 * smooth(0.25, 0.9, shake)
        const rattle = 0.022 * shake
        cupboard.set({ left: Math.max(drift + rattle * Math.sin(time * 44), 0), right: Math.max(drift * 0.7 + rattle * Math.sin(time * 51 + 1), 0), shake, seconds: time, dishes: true })
        return
      }
      const wide = smooth(0.15, open, effectSeconds)
      const late = effectSeconds - reach
      cupboard.set({
        left: 0.03 * Math.abs(Math.sin(effectSeconds * 40)) * (1 - wide) + 1.95 * wide,
        right: 0.03 * Math.abs(Math.sin(effectSeconds * 47)) * (1 - wide) + 2.05 * wide,
        shake: 0,
        seconds: time,
        dishes: false,
      })
      const { x, y, z } = field.view.camera.position
      // 伸びた指が、棚の縁を探って、掴む
      const grope = Math.max(late, 0)
      man.setPose({
        blink: Math.max(1 - 1.25 * smooth(eyes, eyes + 0.25, effectSeconds), smooth(0.985, 0.998, Math.sin(effectSeconds * 1.37))),
        gaze: clamp((x - cx - 0.1) / Math.max(z - cz, 0.5)),
        gazeY: clamp(((y - cy - 0.35) / Math.max(z - cz, 0.5)) * 1.2),
        mouth: 0.1 + 0.6 * smooth(raise + 0.6, raise + 1.8, effectSeconds),
        raise: smooth(raise, raise + 1.6, effectSeconds) + 0.03 * Math.sin(effectSeconds * 23) * smooth(raise, raise + 0.4, effectSeconds) * (1 - smooth(raise + 1.4, raise + 1.8, effectSeconds)),
        breath: Math.sin(effectSeconds * 2.1),
        reach: smooth(0, 1.8, late),
        hand: [0.3 + 0.03 * Math.sin(grope * 0.8), 0.02 + 0.012 * Math.sin(grope * 1.3), 0.1 + 0.03 * smooth(3, 7, late)],
        curl: 0.35 + 0.5 * smooth(1.6, 2.2, late) + 0.12 * Math.sin(grope * 2.6),
      })
    },
    dispose() {},
  }
  return field
}

/** 見本のインターホンは、通りからも画面が見えるよう、大きい型を掛けてある */
const SAMPLE_INTERCOM = { scale: 1.55, at: [KEY_SHOP.monitor[0] - 0.02, 1.535, KEY_SHOP.monitor[2]] } as const

/** NWS-22・ANM-85: 合鍵の店。店の全体・インターホンの見本・店主への取材をつなぐ。どの画にも、見本の画面が映る。 */
export function createKeyShopScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x12110f, 0.01)
  scene.add(new HemisphereLight(0xfaf2e4, 0x746650, 0.95))
  place(scene, createKeyShop(library), [0, 0, 0])
  const intercom = createIntercom()
  const { at, scale } = SAMPLE_INTERCOM
  intercom.object.scale.setScalar(scale)
  place(scene, intercom.object, [...at])
  scene.add(createDoorCamera([...KEY_SHOP.camera]))
  createSpot(scene, 0xffefd8, 24, [-0.9, 2.6, 2.6], [-0.4, 1.4, 0], 0.9, 8)
  createSpot(scene, 0xe6eefa, 9, [1.6, 2.5, 2.4], [0.5, 1.5, 0], 0.8, 7)
  const owner = addInterview(scene, library, 'locksmith', [-0.42, 0, 1.12], 0.12, [-0.28, 1.24, 1.68], 0x5c6470)

  const [w, h] = [(INTERCOM.screen[0] / 2 + 0.012) * scale, (INTERCOM.screen[1] / 2 + 0.012) * scale]
  const middle = at[1] + INTERCOM.screenY * scale
  const bounds = new Box3(new Vector3(at[0] - w, middle - h, at[2]), new Vector3(at[0] + w, middle + h, at[2] + 0.05))
  const views: CameraSet = [
    new FieldCamera(43, [0.75, 1.58, 2.9], [-0.05, 1.5, 0.1], 0.6),
    new FieldCamera(30, [0.52, 1.56, 1.2], [at[0] + 0.03, middle - 0.02, 0.04], 0.3),
    new FieldCamera(42, [0.5, 1.5, 3.05], [-0.02, 1.4, 0.8], 0.6),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.98,
    saturation: 0.96,
    props: { intercomFace: bounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      const interview = cut.camera === 2
      owner.person.visible = interview
      owner.update(time, interview)
      refreshShadows(interview ? '取材' : '無人')
      if (effect !== 'intercomFace') {
        intercom.set({ lit: 1, near: null, mouth: 0, eyes: 0, noise: 0.02, seconds: time })
        return
      }
      const { steps, open } = ANOMALY_TIMING.intercomFace
      // 映像が乱れるたびに、瞬きの間に近づいている
      const passed = steps.filter((moment) => effectSeconds >= moment).length
      const jitter = Math.max(...steps.map((moment) => Math.exp(-(((effectSeconds - moment) / 0.16) ** 2))))
      const near = [0.3, 0.52, 0.7, 0.86, 1][passed]
      intercom.set({
        lit: jitter > 0.85 ? 0.35 : 1,
        near: near + 0.02 * smooth(0, 1.6, effectSeconds - (steps[passed - 1] ?? 0)),
        mouth: smooth(open, open + 1.4, effectSeconds) * (0.82 + 0.18 * Math.sin(effectSeconds * 9)),
        eyes: 0.95 - 0.95 * smooth(0.985, 0.998, Math.sin(effectSeconds * 1.7)),
        noise: 0.1 + 0.9 * jitter,
        seconds: time,
      })
    },
    dispose() {},
  }
  return field
}

/** 手前の竿に掛けたシーツ。ANM-86 で、人の形が浮く */
const SHEET = { x: 0.24, size: [1.62, 1.72], figure: 0.02 } as const

/** NWS-21・ANM-86: 冬晴れの屋上の物干し場。全体・シーツ・洗濯かごの脇をつなぐ。どの画にも、手前のシーツが映る。 */
export function createRooftopScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0xa9bccd, 0.006)
  addSky(scene, 0x2f74c4, 0x8fb6d8, 0.45).set({ day: 1 })
  scene.add(new HemisphereLight(0xb8cce8, 0x8c8274, 1))
  // 傾いた日が、布の面をかすめて襞を浮かせる
  addSun(scene, 0xffe9cc, 4.2, [12, 7.2, 4.6], [0, 0.8, -0.8], 6)
  place(scene, createRooftop(library), [0, 0, 0])

  const [clock, gust] = [uniform(0), uniform(0)]
  const weave = library.get('cloth').map
  const [front, back] = DRYING.rows
  const hang = (x: number, z: number, [w, h]: readonly [number, number], tint: number, seed: number) => {
    const cloth = createDrapedFigure({ size: [w, h], segments: [120, 120], drop: DRYING.height, scale: 1, folds: windFolds(clock, gust, seed), taut: 0.92, tint, weave: { map: weave, tile: 0.22, level: 0.35 }, hemmed: true, matte: false })
    cloth.mesh.position.set(x, DRYING.height + 0.012, z + 0.016)
    cloth.mesh.castShadow = false
    cloth.mesh.receiveShadow = true
    scene.add(markDynamic(cloth.mesh))
    cloth.set({ press: 0, at: 0, mouth: 0, shade: 0 })
    return cloth
  }
  const sheet = hang(SHEET.x, front, SHEET.size, 0xaeb4ba, 2)
  hang(-0.5, back, [1.5, 1.7], 0x8fa3b4, 5)
  const pegs = new Group()
  for (let i = 0; i < 4; i++) addPeg(pegs, [SHEET.x - 0.72 + i * 0.48, DRYING.height, front], [0x3c7a8c, 0xa8563c, 0x3c7a8c, 0xb09a4a][i])
  for (const [i, [x, z, w, drop, tone]] of ([[-1.42, front, 0.36, 0.42, 0x5f7f92], [-0.98, front, 0.34, 0.4, 0x9a8a62], [1.42, front, 0.34, 0.44, 0x8c5a52], [0.75, back, 0.36, 0.42, 0x6f8a72], [1.25, back, 0.36, 0.4, 0x9a9a92]] as const).entries()) {
    addHangingTowel(pegs, library, x, z, w, drop, tone, i + 3)
    for (const s of [-1, 1]) addPeg(pegs, [x + s * w * 0.34, DRYING.height, z], i % 2 ? 0xa8563c : 0x3c7a8c)
  }
  for (const x of [-1.05, -0.35, 0.1]) addPeg(pegs, [x, DRYING.height, back], 0xb09a4a)
  scene.add(pegs)
  place(scene, createWickerBasket(), [-0.95, 0, 0.72], 0.4)

  const bounds = new Box3()
  const views: CameraSet = [
    new FieldCamera(43, [-1.15, 1.42, 4.1], [0.04, 1.22, -0.2], 0.7),
    new FieldCamera(36, [0.62, 1.42, 2.55], [SHEET.x, 1.24, front], 0.5),
    new FieldCamera(46, [-1.5, 0.62, 2.5], [-0.12, 1.02, front], 0.5),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.95,
    saturation: 1,
    props: { sheetFigure: bounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      refreshShadows('屋上')
      clock.value = time
      const breeze = 0.55 + 0.3 * Math.sin(time * 0.7) + 0.15 * Math.sin(time * 1.9)
      const showing = effect === 'sheetFigure'
      const { shade, press, open, move } = ANOMALY_TIMING.sheetFigure
      const pushed = showing ? smooth(press, press + 1.6, effectSeconds) : 0
      gust.value = breeze * (1 - 0.6 * pushed)
      // 押し付けた体が、布の裏を伝って、少しずつ横へ動く
      const at = SHEET.figure + (showing ? 0.2 * smooth(move, move + 3, effectSeconds) - 0.3 * smooth(move + 4, move + 8, effectSeconds) : 0)
      bounds.min.set(SHEET.x + at - 0.4, 0.7, front - 0.02)
      bounds.max.set(SHEET.x + at + 0.4, 1.78, front + 0.16)
      sheet.set(
        showing
          ? {
              press: pushed * (1 + 0.05 * Math.sin(effectSeconds * 2.4)),
              at,
              mouth: smooth(open, open + 0.9, effectSeconds) * (0.75 + 0.25 * Math.sin(effectSeconds * 3.1)),
              shade: smooth(shade, shade + 1.4, effectSeconds) * (0.8 - 0.35 * pushed),
            }
          : { press: 0, at, mouth: 0, shade: 0 },
      )
    },
    dispose() {},
  }
  return field
}

/** 映像ごとに置き場所を替える、異変の起きる小物。どの映像にも、同じ種類の物が1つずつ映る。 */
interface Roving {
  /** 放送に出ているカメラの、小物の範囲 */
  bounds: Box3
  moveTo(camera: CameraIndex): void
}

interface Spot {
  at: Vec3
  turn: number
  scale?: number
}

function addRoving(scene: Scene, { object, target }: PropModel, spots: readonly [Spot, Spot, Spot]): Roving {
  const settle = (camera: CameraIndex): void => {
    const { at, turn, scale = 1 } = spots[camera]
    object.scale.setScalar(scale)
    place(scene, object, at, turn)
  }
  const ranges = CAMERA_INDEXES.map((camera) => {
    settle(camera)
    return boundsOf(target)
  })
  const bounds = new Box3()
  return {
    bounds,
    moveTo(camera) {
      settle(camera)
      bounds.copy(ranges[camera])
    },
  }
}

/** ヘルメットと反射材を着けた、立ち姿の作業員。 */
function createHelmetedPerson(library: SurfaceLibrary, coat: number): Group {
  const { object, setWalk } = createPedestrian(library, { coat, umbrella: false, detail: 40 })
  setWalk(0.4)
  addMesh(object, new CylinderGeometry(0.207, 0.207, 0.06, 32, 1, true), glow(0xe8f0d8, 0.5), [0, 1.12, 0]).scale.z = 0.72
  addMesh(object, new SphereGeometry(0.125, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), library.material('paintedMetal', 0xe4e6e4), [0, 1.67, -0.005])
  return object
}

/** ANM-42 で、看板を抜け出した作業員の長靴の跡。映像ごとの、歩き出した所と行き先（X・Z） */
const BOOT_WALKS = [
  { from: [1.85, -1.75], to: [1.25, 0.15] },
  { from: [1.75, -4.7], to: [0.85, -2.1] },
  { from: [0.2, -0.75], to: [0.45, 0.6] },
] as const

/** NRM-03・ANM-42: 通行止めにした夜の高速道路で、舗装を敷き直す工事。工事の全景・締め固める機械のアップ・責任者への取材をつなぐ。 */
export function createRoadworkScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x10131a, 0.015)
  addSky(scene, 0x04060b, 0x2a2628, 0.6)
  scene.add(new HemisphereLight(0x5a6c94, 0x3c3226, 1.5))
  scene.add(createExpressway(library, [-1.8, 1.9]))
  place(scene, createGantry(library, 13), [0, 0, -34])
  const mat = createFreshMat(7.5, -9.6)
  scene.add(mat)
  place(scene, createPaver(library), [0, 0, -9.6])
  const rollerAt = new Group()
  const roller = createRoadRoller()
  rollerAt.add(roller.object)
  place(scene, rollerAt, [-0.72, 0.045, -3.9])
  const truck = createWorkTruck(library)
  place(scene, truck.object, [-4.2, 0, -14.5], 0.04)
  for (let i = 0; i < 13; i++) place(scene, createTrafficCone(library), [2.45, 0, 3.6 - i * 2.6])

  // 熱い合材の縁を均す人と、機械を見守る人
  for (const [x, z, facing, rake] of [[-3.05, -7.4, 1.9, true], [1.95, -8.1, -1.5, true], [-3.3, -10.6, 0.7, false]] as const) {
    place(scene, createHelmetedPerson(library, 0xe07a1c), [x, 0, z], facing)
    if (!rake) continue
    const tool = createAsphaltRake(library)
    tool.rotation.set(0, facing, 0)
    tool.rotateX(-0.5)
    tool.position.set(x + Math.sin(facing) * 0.82, 0.03, z + Math.cos(facing) * 0.82)
    scene.add(tool)
  }
  for (const [x, z] of [[-4.9, -5.6], [2.9, -12.5]] as const) {
    place(scene, createBalloonLight(library), [x, 0, z])
    const light = new PointLight(0xfff0d8, 62, 26, 1.7)
    light.position.set(x, 3.3, z + 0.1)
    scene.add(light)
  }
  const amber = new PointLight(0xff9a20, 0, 13, 1.7)
  amber.position.set(-4, 3.1, -17.5)
  scene.add(amber)
  createSpot(scene, 0xe8f0ff, 150, [3.6, 4.8, 8.5], [-0.5, 0.6, -2.5], 0.62, 34).shadow.radius = 5
  // 敷いた直後の舗装から立つ湯気
  for (const [x, z, w, h] of [[-0.6, -8.4, 4.2, 1.7], [-0.5, -5.7, 3.4, 1.1], [-0.4, -1.4, 3.2, 0.8]] as const) {
    const steam = createSmoke([w, h], 2, 0xaab0b4, 0.2)
    steam.position.set(x, 0.05, z)
    scene.add(steam)
  }

  const sign = createApologySign(library)
  const roving = addRoving(scene, sign, [
    { at: [1.9, 0, -2.2], turn: 0.06 },
    { at: [1.8, 0, -5.2], turn: 0.1 },
    { at: [0.12, 0.05, -1.2], turn: 0.08 },
  ])
  const sole = new MeshStandardNodeMaterial({ map: createBootSole(), transparent: true, depthWrite: false, roughness: 0.95, side: DoubleSide })
  const trails = BOOT_WALKS.map(({ from, to }) => {
    const steps = walk({ from: [from[0], 0, from[1]], to: [to[0], 0, to[1]], normal: [0, 1, 0], stride: 0.6, spread: 0.13 }, (at) => {
      const [left, right] = EXPRESSWAY.mat
      at.y = at.x > left && at.x < right ? 0.064 : 0.012
    })
    const prints = createFootprints(sole, 0.31, steps)
    prints.mesh.receiveShadow = true
    scene.add(prints.mesh)
    return { ...prints, steps }
  })
  const foreman = addInterview(scene, library, 'foreman', [1.42, 0.05, 3.05], -0.2, [1.6, 1.24, 3.56], 0xb8621c)

  const views: CameraSet = [
    new FieldCamera(41, [3.3, 2.5, 7.2], [-0.5, 1.05, -5], 0.7),
    new FieldCamera(37, [2.6, 1.55, 2.6], [-0.1, 0.92, -4.5], 0.5),
    new FieldCamera(36, [0.85, 1.62, 5.2], [1.12, 1.3, 3.05], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const range = new Box3()
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.1,
    saturation: 0.95,
    props: { emptySign: range },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      truck.update(time)
      amber.intensity = 34 * Math.max(0, Math.sin(time * 6.5)) ** 4
      // 行きつ戻りつ、ゆっくり踏み固める
      const travel = 0.85 * Math.sin(time * 0.42)
      roller.setTravel(travel)
      const interview = cut.camera === 2
      foreman.person.visible = interview
      foreman.update(time, interview)
      roving.moveTo(cut.camera)
      refreshShadows(`${cut.camera}/${interview ? 0 : Math.round(travel * 40)}`)

      const gone = effect === 'emptySign'
      sign.setCorrupted(gone)
      range.copy(roving.bounds)
      const { bootsFrom, bootSeconds } = ANOMALY_TIMING
      trails.forEach(({ setCount, steps }, i) => {
        const count = gone && i === cut.camera ? Math.min(Math.max(0, Math.floor((effectSeconds - bootsFrom) / bootSeconds)), steps.length) : 0
        setCount(count)
        for (const { at } of steps.slice(0, count)) range.expandByPoint(at)
      })
    },
    dispose() {},
  }
  return field
}

/** NRM-26・ANM-41: 夜明けの高速道路の、多重事故の現場。全景・潰れた車のアップ・車を引き上げるレッカー車をつなぐ。人は映さない。 */
export function createPileupScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x707c90, 0.013)
  addSky(scene, 0x1d2c4c, 0x8f8a94, 0.8).set({ day: 0.22 })
  scene.add(new HemisphereLight(0xa8bce0, 0x6e6a66, 2.5))
  // 防音壁を越えて差す、冷えた朝の光
  addSun(scene, 0xffd9b8, 2.3, [-10, 9, 9], [0, 0, -5], 10)
  scene.add(createExpressway(library, [-1.8, 1.9]))
  const paints = createVehiclePaints(0x8c98a8)
  const forward = Math.PI / 2

  // 急に減速したトラックへ、後ろの車が次々と追突した
  const lorry = createTruck(library, paints, 0x3c6a86, 'box')
  place(scene, lorry.object, [0.35, 0, -15.6], forward - 0.05)
  place(scene, createCar(paints, { shape: 'sedan', paint: 0x8d959a, seed: 21, front: 0.42, rear: 0.4 }), [0.45, 0, -10.05], forward - 0.07)
  place(scene, createCar(paints, { shape: 'wagon', paint: 0x27405e, seed: 24, front: 0.55, hazard: true }), [0.15, 0, -5.75], forward + 0.17)
  place(scene, createCar(paints, { shape: 'sedan', paint: 0xb4b8b8, seed: 27, front: 0.36, hazard: true }), [-3.6, 0, -11.4], forward + 0.8)
  const message = createPicture(512, 224, 90, (ctx, w, h) => {
    ctx.fillStyle = '#050505'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#d8901e'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 150px ${JP_FONT}`
    ctx.fillText('事故', w / 2, h * 0.54)
  })
  place(scene, createPatrolCar(paints, message), [-3.9, 0, -19], forward)

  // レッカー車。傾けた荷台へ、綱で車を引き上げる
  const wrecker = createTruck(library, paints, 0xb8bcbe, 'recovery')
  place(scene, wrecker.object, [4.05, 0, -12.6], forward)
  const towed = createCar(paints, { shape: 'wagon', paint: 0x8a2420, seed: 30, front: 0.46 })
  mergeStatic(towed)
  wrecker.bed.add(markDynamic(towed))
  const rope = markDynamic(new Mesh(new CylinderGeometry(0.012, 0.012, 1, 8).rotateZ(Math.PI / 2), library.material('paintedMetal', 0x9aa0a2, 0.5)))
  wrecker.bed.add(rope)

  const random = createRandom(91)
  const wreckage = new Group()
  addDebris(wreckage, paints, [0, 0, -7.9], 1.5, 260, 0x27405e, random)
  addDebris(wreckage, paints, [0.45, 0, -12.2], 1.1, 110, 0x8d959a, random)
  addDebris(wreckage, paints, [-3.2, 0, -8.8], 1.4, 130, 0xb4b8b8, random)
  addDebris(wreckage, paints, [2.7, 0, -6], 1.3, 120, 0x8a2420, random)
  scene.add(wreckage)
  // 急ブレーキの跡と、漏れた冷却水
  const rubber = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.95 })
  const paths: (readonly [number, number])[][] = [
    Array.from({ length: 40 }, (_, i) => [0.9 - 0.75 * smooth(0, 40, i), 7.5 - i * 0.3]),
    Array.from({ length: 44 }, (_, i) => [-1.4 - 1.9 * smooth(4, 40, i), 6.4 - i * 0.3]),
  ]
  for (const path of paths) for (const strip of createSkid(path, 0x141416)) addMesh(scene, strip, rubber).castShadow = false
  const puddle = new MeshStandardNodeMaterial({ color: 0x15191c, roughness: 0.16, metalness: 0.1 })
  const shore = createRelief(92)
  addMesh(scene, sheet(48, 1, [1, 1], 1, (u, v) => {
    const a = u * Math.PI * 2
    const r = v * (0.62 + 0.24 * shore(Math.cos(a) * 1.7 + 4, Math.sin(a) * 1.7 + 4))
    return [-0.35 + Math.sin(a) * r * 1.35, 0.006, -7.75 + Math.cos(a) * r]
  }), puddle).castShadow = false

  for (let i = 0; i < 8; i++) place(scene, createTrafficCone(library), [-4.9 + i * 1.02, 0, 2.6 - i * 0.62])
  // 発炎筒の赤い火
  const flare = new MeshBasicNodeMaterial({ color: new Color(6, 0.7, 0.35), fog: false })
  const stick = library.material('paintedMetal', 0x9a2018)
  const flares: readonly Vec3[] = [[-3.9, 0.05, -3.4], [3.2, 0.05, -2.9], [-2.9, 0.05, -8.2]]
  for (const [i, [x, y, z]] of flares.entries()) {
    const turn = i * 1.3 + 0.4
    addMesh(scene, new CylinderGeometry(0.016, 0.016, 0.2, 12).rotateZ(Math.PI / 2), stick, [x, y - 0.03, z], [0, turn, 0])
    addMesh(scene, new SphereGeometry(0.028, 12, 8), flare, [x + Math.cos(turn) * 0.115, y - 0.025, z - Math.sin(turn) * 0.115]).castShadow = false
  }
  const flareLight = new PointLight(0xff4a30, 0, 7, 1.8)
  scene.add(flareLight)
  const amber = new PointLight(0xff9a20, 0, 14, 1.7)
  amber.position.set(3.9, 3.4, -14.6)
  scene.add(amber)

  // 補修したひび。異変では、裂けて火を噴く
  const crack = createRoadCrack(library)
  const roving = addRoving(scene, crack, [
    { at: [-1.75, 0.002, -2.3], turn: 0.7, scale: 1.45 },
    { at: [-1.5, 0.002, -8.1], turn: 0.35, scale: 0.9 },
    { at: [2.05, 0.002, -6.3], turn: 0.55, scale: 1.25 },
  ])
  const ember = new PointLight(0xff5a1c, 0, 9, 1.7)
  scene.add(ember)
  const smoke = createSmoke([2.6, 3], 2, 0x2a2422, 0.6)
  scene.add(smoke)

  const views: CameraSet = [
    new FieldCamera(42, [2.5, 3.3, 8], [-0.35, 0.7, -6], 0.7),
    new FieldCamera(38, [-3.3, 1.45, -4.1], [-0.1, 0.5, -8.3], 0.5),
    new FieldCamera(38, [0.8, 1.9, 0.2], [3, 0.55, -9], 0.6),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.02,
    saturation: 0.92,
    props: { burningCrack: roving.bounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      paints.update(time)
      amber.intensity = 30 * Math.max(0, Math.sin(time * 6.5)) ** 4
      // 引き上げている映像の間だけ、車が少しずつ荷台を上る
      const climb = -3.55 + (cut.camera === 2 ? 0.13 * Math.min(cut.seconds, 9) : 0)
      towed.position.set(climb, 0.06, 0)
      const reach = -0.22 - (climb + 1.6)
      rope.position.set(climb + 1.6 + reach / 2, 0.36, 0)
      rope.scale.x = reach
      rope.rotation.z = 0
      refreshShadows(`${cut.camera}/${cut.camera === 2 ? Math.floor(cut.seconds * 4) : 0}`)
      const [fx, fy, fz] = flares[[0, 2, 1][cut.camera]]
      flareLight.position.set(fx, fy + 0.25, fz)
      flareLight.intensity = 3.4 + 1.2 * Math.sin(time * 23) * Math.sin(time * 9.7)

      const burning = effect === 'burningCrack'
      roving.moveTo(cut.camera)
      crack.setCorrupted(burning)
      // 閉じていた補修の跡が、軋みながら開く
      const open = burning ? smooth(0, ANOMALY_TIMING.crackSeconds, effectSeconds) : 1
      crack.target.scale.x = 0.25 + 0.75 * open
      const { x, z } = crack.object.position
      ember.position.set(x, 0.5, z)
      ember.intensity = burning ? open * (17 + Math.sin(time * 9.1) * Math.sin(time * 5.3) * 5) : 0
      smoke.position.set(x, 0.05, z - 0.2)
      smoke.scale.setScalar(burning ? 0.3 + 0.7 * open : 0)
    },
    dispose() {},
  }
  return field
}

/** NRM-27・ANM-40: 大雪の峠道。通行止めの道・雪の壁に突っ込んだ車・雪をかく除雪車をつなぐ。人は映さない。 */
export function createSnowPassScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0xaab6c4, 0.017)
  addSky(scene, 0x8494a8, 0xb4bec9, 1.1).set({ day: 0.3 })
  scene.add(new HemisphereLight(0xc4d2e6, 0x98a0ac, 1.5))
  // 雲を透かした、淡い光
  addSun(scene, 0xe8eef6, 1.9, [8, 10, 6], [0, 0, -3], 9)
  scene.add(createPassGround(), createPassFurniture(library))
  const random = createRandom(136)
  const trees = Array.from({ length: 46 }, (_, i): readonly [number, number, number] => {
    const z = 3 - i * 1.55
    const left = i % 4 !== 0
    return [passCenter(z) + (left ? -6.4 - random() * 9 : 9 + random() * 9), z, 5 + random() * 4.5]
  })
  scene.add(createSnowyWood(trees, passLevel))
  place(scene, createMountains(24, 420, 70, 0x9aa6b4), [60, -30, -210])

  const paints = createVehiclePaints(0xa8b4c0)
  // 曲がりきれずに、山側の雪の壁へ突っ込んだ車
  const heading = 2.5
  place(scene, createCar(paints, { shape: 'sedan', paint: 0x2c5a4c, seed: 41, front: 0.12, hazard: true, snow: 0.075 }), [-2.15, 0.02, -3.1], heading)
  scene.add(createSnowLumps([
    [-3.75, 0.62, -4.25, 0.36], [-4.0, 0.8, -3.75, 0.42], [-3.5, 0.86, -4.55, 0.24], [-3.2, 0.12, -4.75, 0.2], [-2.75, 0.06, -4.95, 0.13],
    [-3.55, 0.12, -2.75, 0.22], [-3.2, 0.05, -2.35, 0.12], [-2.5, 0.04, -5.2, 0.09], [-3.05, 0.04, -1.95, 0.07], [-1.9, 0.03, -5, 0.06],
  ], 42))
  const slide = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.6 })
  const drift = Array.from({ length: 46 }, (_, i): readonly [number, number] => [0.9 - 2.1 * smooth(8, 45, i), 7.6 - i * 0.215])
  for (const strip of createSkid(drift, 0x8d949e)) {
    // 雪の起伏に沿わせる
    const position = strip.getAttribute('position')
    for (let i = 0; i < position.count; i++) position.setY(i, passLevel(position.getX(i), position.getZ(i)) + 0.012)
    addMesh(scene, strip, slide).castShadow = false
  }

  // 雪を押しのけて進む除雪車。ほかの映像では、道の奥にいる
  const plow = createTruck(library, paints, 0xb8800e, 'grit')
  const blade = createPlowBlade(0xc8641a)
  blade.position.set(3.95, 0.02, 0)
  blade.rotation.y = -0.34
  const spray = createSnowSpray(3)
  spray.object.position.copy(blade.position)
  spray.object.rotation.y = blade.rotation.y
  plow.object.add(blade)
  mergeStatic(plow.object)
  plow.object.add(spray.object)
  scene.add(markDynamic(plow.object))
  const amber = new PointLight(0xff9a20, 0, 9, 1.7)
  scene.add(amber)

  const board = createMessageBoard(library)
  const cap = brush(0.88)
  const capped = new Group()
  cap(capped, roundedBox([1.68, 0.1, 0.19], 0.045), 0xc6ced9, [0, 2.15, 0])
  cap(capped, roundedBox([1.34, 0.08, 0.3], 0.035), 0xc6ced9, [0, 0.43, 0.12])
  mergeStatic(capped)
  board.object.add(capped)
  const roving = addRoving(scene, board, [
    { at: [1.35, 0, -2.6], turn: 0.1 },
    { at: [-0.08, 0, -6.9], turn: 0.02 },
    { at: [-1.3, 0, -7.9], turn: 0.24 },
  ])
  const flakes = [createFlakes([0, 0, 2]), createFlakes([-1, 0, -6])]
  for (const { object } of flakes) scene.add(object)

  const views: CameraSet = [
    new FieldCamera(43, [1.3, 2.2, 7.4], [-0.9, 1, -5], 0.7),
    new FieldCamera(37, [-0.5, 1.55, 3.1], [-1.9, 0.85, -3.6], 0.5),
    new FieldCamera(38, [1.1, 1.55, -1.2], [0.35, 1.05, -11], 0.6),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.9,
    saturation: 0.95,
    props: { roadless: roving.bounds },
    update({ time, cut, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      paints.update(time)
      const plowing = cut.camera === 2
      const z = plowing ? -15.5 + 0.75 * Math.min(cut.seconds, 9) : -36
      const x = passCenter(z) + 1.35
      plow.object.position.set(x, 0.02, z)
      plow.object.rotation.y = -Math.PI / 2 - (plowing ? 0.03 : 0.5)
      amber.position.set(x, 3.2, z + 2.4)
      amber.intensity = 14 * Math.max(0, Math.sin(time * 6.5)) ** 4
      if (plowing) spray.update(time)
      for (const flake of flakes) flake.update(time)
      roving.moveTo(cut.camera)
      board.setCorrupted(effect === 'roadless')
      refreshShadows(`${cut.camera}/${plowing ? Math.floor(cut.seconds * 6) : 0}`)
    },
    dispose() {},
  }
  return field
}

/** NRM-28・ANM-36: 雪の集落で、地蔵に笠をかぶせる行事。道ばたの6体・笠と顔のアップ・笠を編んだ住民への取材をつなぐ。 */
export function createJizoRoadScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0xb0bac6, 0.021)
  addSky(scene, 0x8c9aac, 0xb8c1cb, 1).set({ day: 0.35 })
  scene.add(new HemisphereLight(0xc8d4e6, 0xa4a8ae, 2.7))
  addSun(scene, 0xfff0dc, 2.6, [-6, 5.5, 10], [0, 0.4, 0], 7)
  scene.add(createHamletGround(), createJizoRow(library))
  const random = createRandom(165)
  const trees = Array.from({ length: 52 }, (_, i): readonly [number, number, number] => [(i / 51 - 0.5) * 46 + random() * 2, -4.6 - random() * 13, 4 + random() * 4.5])
  scene.add(createSnowyWood(trees, hamletLevel))
  place(scene, createMountains(27, 420, 70, 0x9aa6b4), [40, -24, -200])
  place(scene, createSnowyFarmhouse(library), [7.6, hamletLevel(7.6, -3.4), -3.2], -0.5)
  const trunk = createBareTree(library, 23, 6.4)
  place(scene, trunk, [-3.35, hamletLevel(-3.35, -0.9) - 0.1, -0.95])
  const name = createPicture(160, 680, 166, (ctx, w, h) => {
    ctx.fillStyle = '#8d8d86'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#2a2a27'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '700 104px "Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'
    ;[...'北峠道'].forEach((letter, i) => ctx.fillText(letter, w / 2, 150 + i * 178))
  })
  place(scene, createStonePost(library, new MeshStandardNodeMaterial({ map: name, roughness: 0.95 })), [2.65, 0.1, 0.12], -0.1)
  // 住民の足跡。道を、行って戻った
  const sole = new MeshStandardNodeMaterial({ map: createBootSole(), color: 0x6c737c, transparent: true, depthWrite: false, roughness: 0.95, side: DoubleSide })
  for (const [from, to] of [[[-4.6, 1.35], [3.9, 1.6]], [[4.2, 2.5], [-3.8, 2.25]]] as const) {
    const steps = walk({ from: [from[0], 0, from[1]], to: [to[0], 0, to[1]], normal: [0, 1, 0], stride: 0.58, spread: 0.12 }, (at) => {
      at.y = hamletLevel(at.x, at.z) + 0.012
    })
    const prints = createFootprints(sole, 0.3, steps)
    prints.setCount(steps.length)
    scene.add(prints.mesh)
  }
  // カメラの間近を落ちる粒は、大きな白い点に見えるので、道より奥だけに降らせる
  const flakes = [createFlakes([0, 0, -3.4]), createFlakes([0.5, 0, -9])]
  for (const { object } of flakes) scene.add(object)

  const weaver = addInterview(scene, library, 'hatWeaver', [0.72, 0.02, 1.62], -0.2, [0.92, 1.24, 2.12], 0x55606c)
  const spare = createStrawHat(8, false)
  spare.rotation.set(1.05, 0, 0)
  spare.position.set(0, 0.02, 0.13)
  weaver.held.add(spare)

  // 異変の間だけ、6体の間や脇に、もう1体が立つ
  const living = createLivingJizo(library)
  const roving = addRoving(scene, { object: living.object, target: living.target, setCorrupted: () => {} }, [
    { at: [0.7, 0.13, 0.72], turn: 0.1 },
    { at: [-0.7, JIZO.step, -0.27], turn: 0.12, scale: 1.18 },
    { at: [-0.3, hamletLevel(-0.3, -1.7) - 0.06, -1.7], turn: 0.05, scale: 1.2 },
  ])
  const breath = createSmoke([0.2, 0.13], 1, 0xc4ccd4, 0.6)
  scene.add(breath)

  const views: CameraSet = [
    new FieldCamera(40, [-1.7, 1.45, 4.5], [0.1, 0.62, 0], 0.6),
    new FieldCamera(29, [-1.25, 0.92, 2.05], [-0.62, 0.8, 0], 0.4),
    new FieldCamera(36, [0.05, 1.42, 4.2], [0.42, 1.34, 1.6], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.92,
    saturation: 0.95,
    props: { extraJizo: roving.bounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      for (const flake of flakes) flake.update(time)
      const interview = cut.camera === 2
      weaver.person.visible = interview
      weaver.update(time, interview)

      const joined = effect === 'extraJizo'
      roving.moveTo(cut.camera)
      living.object.visible = joined
      refreshShadows(`${cut.camera}/${joined}`)
      const { jizoTurn, jizoOpen, jizoBreath } = ANOMALY_TIMING
      const { x, y, z } = living.object.position
      const seen = field.view.camera.position
      const toward = Math.atan2(seen.x - x, seen.z - z) - living.object.rotation.y
      const turn = smooth(jizoTurn, jizoTurn + 5, effectSeconds) * toward
      if (joined) living.setPose({ turn, open: smooth(jizoOpen, jizoOpen + 1.2, effectSeconds) * (1 - smooth(0.985, 0.998, Math.sin(effectSeconds * 1.3))) })
      // 口元から、白い息が漏れる
      const puff = (effectSeconds % jizoBreath) / jizoBreath
      const facing = living.object.rotation.y + turn
      const size = living.object.scale.x
      breath.position.set(x + Math.sin(facing + 0.35) * (0.15 + puff * 0.13) * size, y + (0.555 + puff * 0.03) * size, z + Math.cos(facing + 0.35) * (0.15 + puff * 0.13) * size)
      breath.rotation.y = Math.atan2(seen.x - x, seen.z - z)
      breath.scale.setScalar(joined ? smooth(0, 0.3, puff) * (1 - smooth(0.55, 0.95, puff)) * (0.7 + puff) * size : 0)
    },
    dispose() {},
  }
  return field
}

/** 映像ごとに、同じ灯を置き直す */
function aimLamp(lamp: SpotLight, at: Vec3, to: Vec3): void {
  lamp.position.set(...at)
  lamp.target.position.set(...to)
}

/** NRM-29・ANM-34 / 35: 夕方の山あいで、閉鎖された古いトンネル。坑口・柵のアップ・中から見た外をつなぐ。人は映さない。 */
export function createOldTunnelScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x5c6470, 0.019)
  addSky(scene, 0x34445c, 0x9a8c84, 0.9).set({ day: 0.16 })
  scene.add(new HemisphereLight(0x9fb0ca, 0x6a5e50, 3.1))
  addSun(scene, 0xffd4a8, 2.6, [-2.4, 7, 15], [0, 1.6, 0], 8)
  scene.add(createHillside(), createTunnelPortal(library), createAbandonedRoad(library))
  place(scene, createTunnelGate(library), [0, 0, 0.32])
  const random = createRandom(198)
  // 坑口の上と、道の両脇に迫る木立
  for (let i = 0; i < 6; i++) {
    const row = createTreeLine(40 + i, 34)
    place(scene, row, [(random() - 0.5) * 6, hillLevel(0, -5.5 - i * 5) - 0.4, -5.5 - i * 5])
  }
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) place(scene, createTreeLine(50 + i * 2 + s, 22), [s * (8.6 + i * 4), 3.2 + i * 1.6, 9], Math.PI / 2)
  // 中から見たときに、道の先に見える山
  for (const [i, [x, z, h]] of ([[-4.9, 3.4, 5.2], [5.2, 2.6, 6], [6, 8, 5.5], [-5.4, 9.5, 6.4]] as const).entries()) place(scene, createBareTree(library, 60 + i, h), [x, hillLevel(x, z) - 0.15, z])
  place(scene, createTreeLine(58, 60), [0, 0.4, 27])
  place(scene, createMountains(29, 420, 74, 0x59636f), [0, -14, 190], Math.PI)
  const lichen: Vec3[] = Array.from({ length: 90 }, () => {
    const [x, z] = [(random() < 0.5 ? -1 : 1) * (2.2 + random() ** 1.5 * 3), 0.5 + random() * 9]
    return [x, hillLevel(x, z) - 0.02, z]
  })
  addMesh(scene, createGrassTufts(lichen, 7, 0.34, 199), new MeshStandardNodeMaterial({ color: 0x7c7048, roughness: 0.95, side: DoubleSide }))
  // 取材の灯。外からは坑口の中を、中からは標識と鏡を照らす
  const lamp = createSpot(scene, 0xffe6c0, 60, [0, 2.6, 6.2], [0, 0.9, -5], 0.42, 26)

  const sign = createTunnelSign(library)
  const signs = addRoving(scene, sign, [
    { at: [-2.75, 0.1, 2.1], turn: 0.16 },
    { at: [-1.2, -0.17, 1.15], turn: 0.1, scale: 0.9 },
    { at: [-1.25, 0.2, 1.5], turn: Math.PI - 0.06 },
  ])
  const mirror = createCurveMirror(library, 'mountain')
  const mirrors = addRoving(scene, mirror, [
    { at: [2.75, 0.1, 1.7], turn: -0.22 },
    { at: [0.62, -1.02, 1], turn: -0.1 },
    { at: [0.95, -0.35, 1.9], turn: Math.PI + 0.12 },
  ])

  const views: CameraSet = [
    new FieldCamera(46, [0.75, 1.7, 9.8], [0.1, 2.7, 0], 0.7),
    new FieldCamera(38, [0.25, 1.55, 5], [-0.35, 1.45, 0.4], 0.5),
    new FieldCamera(40, [0.35, 1.45, -6.4], [-0.1, 1.75, 1], 0.6),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.02,
    saturation: 0.9,
    props: { stopSign: signs.bounds, mirrorStranger: mirrors.bounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      field.exposure = cut.camera === 2 ? 1.1 : 1.25
      const inside = cut.camera === 2
      if (inside) aimLamp(lamp, [0.6, 1.9, -5.8], [-0.1, 1.9, 1.5])
      else aimLamp(lamp, [0, 2.6, 6.2], [0, 0.9, -5])
      lamp.intensity = inside ? 90 : 60
      signs.moveTo(cut.camera)
      mirrors.moveTo(cut.camera)
      refreshShadows(`${cut.camera}`)
      const warned = effect === 'stopSign'
      sign.setCorrupted(warned)
      sign.setWatched(warned && effectSeconds - cut.seconds > ANOMALY_TIMING.signWatched)
      // 立ち止まっては、また近づく
      const walked = Math.min(effectSeconds / ANOMALY_TIMING.strangerSeconds, 1)
      mirror.setCorrupted(effect === 'mirrorStranger')
      mirror.setNearness(Math.max(0, walked + 0.03 * Math.sin(walked * Math.PI * 10)) ** 1.6)
    },
    dispose() {},
  }
  return field
}

/** ANM-04 で、水槽の窓に付く手形。1つ目は引き、2つ目はダイバーのアップ、3つ目は取材の映像に映る */
const GLASS_PRINTS = [
  [-0.9, 1.6, 0.2], [-1.9, 1.95, -0.3], [0.35, 1.45, 0.1], [-0.25, 2.05, -0.15], [-1.45, 1.35, 0.35], [0.05, 1.05, -0.2], [-2.35, 1.5, 0.12],
  [-1.15, 2.3, -0.4], [0.75, 1.9, 0.3], [-0.55, 1.2, -0.1], [-1.75, 2.45, 0.22], [0.3, 2.4, -0.28], [-2.6, 2.1, 0.4], [-0.75, 2.65, 0.05],
] as const

/** NRM-30・ANM-04 / 98: 休館日の水族館の、大水槽の掃除。広間からの全景・窓を磨くダイバー・飼育員への取材をつなぐ。手形は、窓と中継カメラのレンズに付く。水の満ちた広間では、窓のこちら側を魚が泳ぐ。 */
export function createAquariumScene(library: SurfaceLibrary, handprint: Texture): FieldScene {
  const scene = baseScene(0x07324c, 0.062)
  scene.add(new HemisphereLight(0x8fd4f0, 0x1c4a5c, 1.5))
  scene.add(createAquariumHall(library), createSeabed())
  // 水面の上の灯。窓の外へは、青い光だけが漏れる
  createSpot(scene, 0xc4f0ff, 150, [-0.6, 7.4, -2.6], [-0.2, 0.4, -3.2], 0.85, 16)
  const spill = new PointLight(0x4fb8e0, 9, 9, 1.6)
  spill.position.set(0, 2.2, 0.9)
  scene.add(spill)
  const rows: readonly (readonly [number, number, number])[] = [[-1.05, 1.95, 0.62], [1.95, 2.7, 0.5]]
  const pane = createTankWindow([...rows, [-3, 2.6, 0.8], [-2.2, 3.1, 0.6], [0.4, 3, 0.7]])
  scene.add(pane)
  const back = addMesh(scene, new PlaneGeometry(22, 9), new MeshBasicNodeMaterial({ color: 0x0a4a6a, fog: false }), [0, 3, -7.4])
  back.castShadow = false
  scene.add(createLightShafts())
  const [fishes, ray] = [createFishes(), createRay()]
  scene.add(fishes.object, ray.object)
  const divers = [createDiver(library, 0xc87428), createDiver(library, 0x3a8aa0)]
  for (const { object } of divers) scene.add(object)
  // 広間に置いた、休館日の札
  const closed = createPicture(384, 512, 204, (ctx, w, h) => {
    ctx.fillStyle = '#8f989c'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#17405c'
    ctx.fillRect(0, 0, w, 120)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#d4dcde'
    ctx.font = `900 62px ${JP_FONT}`
    ctx.fillText('本日休館', w / 2, 64)
    ctx.fillStyle = '#1a2a34'
    ctx.font = `800 50px ${JP_FONT}`
    ;['大水槽の', '清掃を', 'しています'].forEach((line, i) => ctx.fillText(line, w / 2, 210 + i * 78))
  })
  const stand = new Group()
  addMesh(stand, roundedBox([0.5, 0.66, 0.03], 0.01), library.material('paintedMetal', 0x5c666c, 0.4), [0, 1.0, -0.018])
  addMesh(stand, new PlaneGeometry(0.47, 0.627), new MeshStandardNodeMaterial({ map: closed, roughness: 0.6 }), [0, 1.0, 0])
  addMesh(stand, new CylinderGeometry(0.018, 0.018, 0.72, 12), library.material('paintedMetal', 0x5c666c, 0.4), [0, 0.36, -0.03])
  addMesh(stand, new CylinderGeometry(0.19, 0.2, 0.025, 32), library.material('paintedMetal', 0x5c666c, 0.4), [0, 0.012, -0.03])
  place(scene, stand, [-2.35, 0, 1.25], 0.22)

  const aquarist = addInterview(scene, library, 'aquarist', [0.6, 0, 2.15], -0.16, [0.78, 1.24, 2.62], 0x2f6f86)
  const lamp = createSpot(scene, 0xfff0dc, 0, [-0.7, 2.7, 4.6], [0.6, 1.3, 2.1], 0.4, 9)
  // ANM-98: 広間を泳ぐ魚・床と壁の光の網・話す飼育員の口から昇る泡
  const [strays, ripples, breath] = [createFishes('hall'), createHallRipples(), createBreath([0.6, 1.52, 2.3])]
  scene.add(strays.object, ripples.object, breath.object)

  const views: CameraSet = [
    new FieldCamera(48, [0.9, 1.6, 6.2], [-0.4, 1.85, 0], 0.5),
    new FieldCamera(36, [-0.15, 1.85, 2.5], [-0.8, 1.88, -0.3], 0.6),
    new FieldCamera(38, [0.02, 1.52, 4.25], [0.28, 1.42, 2.1], 0.7),
  ]
  const glassPrints = createGlassPrints(handprint, GLASS_PRINTS.map(([x, y, roll], i) => ({ at: [x, y] as const, roll, left: i % 2 === 0, when: ANOMALY_TIMING.glassPrintAt[i] })))
  const lensPrints = createLensPrints(handprint)
  scene.add(glassPrints.object, ...views.map(({ camera }) => camera))
  views[0].camera.add(lensPrints.object)
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.1,
    saturation: 0.95,
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      fishes.update(time)
      ray.update(time)
      for (const diver of divers) diver.update(time)
      const interview = cut.camera === 2
      aquarist.person.visible = interview
      aquarist.update(time, interview)
      // 取材の間は、飼育員の頭の後ろに重ならない所で潜る
      divers.forEach(({ object }, i) => object.position.set(interview ? [-0.5, 3.6][i] : rows[i][0] - 0.36, rows[i][1] - (interview ? 0.85 : 0.52), -0.62))
      if (interview) aimLamp(lamp, [-0.7, 2.7, 4.6], [0.6, 1.3, 2.1])
      else aimLamp(lamp, [-1.4, 2.6, 4.4], [-2.35, 0.9, 1.25])
      lamp.intensity = interview ? 26 : cut.camera === 0 ? 12 : 0
      const flooded = effect === 'floodedHall'
      strays.object.visible = flooded
      ripples.object.visible = flooded
      breath.object.visible = flooded && interview
      if (flooded) {
        strays.update(time)
        // 画面の外から、泳いで入ってくる
        strays.object.position.x = -7 * (1 - smooth(0, ANOMALY_TIMING.floodSeconds, effectSeconds))
        ripples.setLevel(smooth(0, ANOMALY_TIMING.floodSeconds, effectSeconds))
        breath.update(time)
        // 揺れる水が、灯も揺らす
        lamp.intensity *= 1 + 0.12 * Math.sin(time * 2.3) * Math.sin(time * 1.1 + 1)
      }
      refreshShadows(`${cut.camera}`)
      // 切り替えた先のカメラのレンズにも、同じ手形が付いている
      if (lensPrints.object.parent !== field.view.camera) field.view.camera.add(lensPrints.object)
      const touched = effect === 'handprints' ? effectSeconds : null
      lensPrints.update(touched)
      glassPrints.update(touched)
    },
    dispose() {},
  }
  return field
}

/** NRM-31・ANM-46〜48: 終電を降りた運転士の、最後の夜。誰もいないホーム・運転台から見た線路・運転士への取材をつなぐ。 */
export function createLastRunScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x0c1016, 0.028)
  addSky(scene, 0x030509, 0x1c1f27, 0.4)
  scene.add(new HemisphereLight(0x8fa6c4, 0x6a665e, 2.5))
  scene.add(createStationPlatform(library, 56, 1))
  for (const z of [-8.6, -12.8]) place(scene, createPlatformBench(library), [-4.7, 0, z], Math.PI / 2)
  place(scene, createBin(library), [-3.75, 0, -7])
  for (const z of [0.6, -4.4, -9.4, -16]) {
    const tube = new PointLight(0xdcecff, 22, 14, 1.6)
    tube.position.set(-1.6, 2.85, z)
    scene.add(tube)
  }
  // 客を降ろした終電。隣の線路で、車庫へ戻るのを待っている
  const parked = markDynamic(createTrainCar(library, false))
  place(scene, parked, [1.3 + TRACK_GAP, 0, -6.4])
  const cab = createDriverCab(library)
  mergeStatic(cab)
  markDynamic(cab)
  place(scene, cab, [1.3, 0, 3])
  const lamp = createSpot(scene, 0xffeed8, 0, [-3.4, 2.7, 3.6], [-1.16, 1.3, 1.37], 0.42, 9)

  const driver = addInterview(scene, library, 'trainDriver', [-1.16, 0, 1.37], -0.62, [-1.33, 1.22, 1.9], 0x27324e)
  const bouquet = createBouquet()
  bouquet.position.set(0.0, 0.0, 0.03)
  bouquet.rotation.set(0.2, 0, -0.42)
  driver.held.add(bouquet)

  // 異変の起きる小物: 縦型の表示板。電車と手は、異変の間だけ現れる
  const display = createPlatformDisplay(library)
  const displays = addRoving(scene, display, [
    { at: [-1.75, 0, -5.4], turn: 0.04 },
    { at: [-1.0, 0, -2.6], turn: 0.3 },
    { at: [-1.1, 0, -4.3], turn: -0.2 },
  ])
  const train = createGhostTrain(library)
  scene.add(train.object)
  const hands = createEdgeHands()
  scene.add(hands.object)
  const [trainBounds, handsBounds] = [new Box3(), new Box3()]

  const views: CameraSet = [
    new FieldCamera(43, [-1.5, 1.75, 4.6], [0.35, 1.35, -7], 0.7),
    new FieldCamera(54, [1.1, 1.52, 4.85], [0.86, 1.2, 0], 0.35),
    new FieldCamera(36, [-2.9, 1.55, 3.3], [-1.6, 1.3, 1.03], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.4,
    saturation: 0.88,
    props: { youAreNext: displays.bounds, ghostTrain: trainBounds, edgeHands: handsBounds },
    update({ time, cut, effectSeconds, effect }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      parked.visible = camera === 0
      cab.visible = camera === 1
      driver.person.visible = camera === 2
      driver.update(time, camera === 2)
      if (camera === 1) aimLamp(lamp, [1.9, 2.35, 4.7], [1.15, 0.95, 3.4])
      else aimLamp(lamp, [-3.4, 2.7, 3.6], [-1.16, 1.3, 1.37])
      lamp.intensity = [0, 7, 26][camera]
      displays.moveTo(camera)
      display.setCorrupted(effect === 'youAreNext')
      refreshShadows(`${camera}`)
      train.object.position.set(1.3, 0, [-10.5, -5.5, -6.4][camera])
      train.update(effect === 'ghostTrain' ? effectSeconds : null)
      if (effect === 'ghostTrain') track(trainBounds, train.target)
      hands.object.position.z = [-2.6, -1.2, -0.9][camera]
      hands.update(effect === 'edgeHands' ? effectSeconds : null)
      if (effect === 'edgeHands') track(handsBounds, hands.target)
    },
    dispose() {},
  }
  return field
}

/** NRM-32 の橋の、水面からの高さと奥行き（m）。flood は、赤い水が映像ごとに上がる高さで、カメラを沈めない所で止める。waders と shade は、川の中の人と逆さの影の置き場所 */
const BRIDGE = {
  deck: 3.5,
  z: -17,
  flood: [4.05, 1.5, 4.05],
  waders: [[-0.6, 0, -12.6], [1.2, 0, -22.6], [0.4, 0, -16.8]],
  shade: [[-0.4, 3.14, -14.7], [-1.5, 3.14, -18.7], [4.1, 3.14, -14.7]],
} as const

/** NRM-32・ANM-06 / 49〜51: 夕方の川に架かる、築100年の鉄の橋。橋の全景・錆びた桁のアップ・上流で進む新しい橋の工事をつなぐ。 */
export function createOldBridgeScene(library: SurfaceLibrary): FieldScene {
  const { deck, z: bridgeZ } = BRIDGE
  const scene = baseScene(0x4c5260, 0.0105)
  const sky = addSky(scene, 0x2c3a54, 0x96847c, 0.95)
  sky.set({ day: 0.1 })
  const dusk = new HemisphereLight(0x93a4c4, 0x5c5046, 2.3)
  scene.add(dusk)
  const sun = addSun(scene, 0xffc090, 3.2, [11, 11, 4], [0, 3, bridgeZ], 15)
  // 桁の裏と橋脚を照らす、工事の灯
  const work = createSpot(scene, 0xffeed8, 0, [-7, 1.6, -6], [-1, 3, bridgeZ], 0.62, 40, false)
  const water = createRiverWater(30, 120, bridgeZ, { tint: 0x868d9c, strength: 0.6 }, { swell: 3, ripple: 2 })
  scene.add(water.object)
  for (const side of [-1, 1]) {
    place(scene, createRevetment(library, side, 120, deck), [0, 0, -45])
    addMesh(scene, worldBox(9, 0.3, 120, 2.4), library.material('concrete', 0x86857f), [side * 18.8, deck - 0.16, -45])
    for (let i = 0; i < 7; i++) {
      const house = createHouse(library, { width: 7.4, depth: 7, wall: [0xa8a090, 0x949aa0, 0xa9947e][i % 3], seed: 70 + i * 2 + side, litWindows: [1, 0, 1, 0, 1, 0, 1][i] })
      place(scene, house, [side * 21.5, deck, -4 - i * 9], side > 0 ? Math.PI : 0)
    }
  }
  // 川が曲がる先の並木と山。水面の端に、空がのぞかないようにする
  place(scene, createTreeLine(37, 64), [0, -0.5, -102])
  place(scene, createMountains(31, 520, 66, 0x767a88), [0, -30, -300])
  place(scene, createOldBridge(library, 3, deck + 0.3), [0, deck, bridgeZ])
  place(scene, createNewBridge(library, 8.4), [0, 0, bridgeZ - 19])
  const name = createPicture(160, 576, 325, (ctx, w, h) => {
    ctx.fillStyle = '#4c4434'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#b09a64'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '900 112px "Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'
    ;[...'北川橋'].forEach((letter, i) => ctx.fillText(letter, w / 2, 110 + i * 178))
  })
  const plate = new MeshStandardNodeMaterial({ map: name, roughness: 0.5, metalness: 0.4 })
  for (const x of [-15.3, 15.3]) place(scene, createBridgePost(library, plate), [x, deck, bridgeZ + 2.4])

  // 異変の起きる小物: 橋に付いた水位の表示板。川の中の人と橋の裏の影は、異変の間だけ現れる
  const board = createRiverBoard(library)
  const boards = addRoving(scene, board, [
    { at: [-3.2, deck + 0.85, bridgeZ + 2.42], turn: 0 },
    { at: [-0.9, deck + 0.62, bridgeZ + 2.42], turn: 0, scale: 0.85 },
    { at: [1.2, deck + 0.85, bridgeZ + 2.42], turn: 0 },
  ])
  const waders = createWaders(library)
  const shade = createHangingShade()
  scene.add(waders.object, shade.object)
  const [wadersBounds, shadeBounds] = [new Box3(), new Box3()]
  // 石の橋脚に付いた量水標と、欄干の浮き輪
  const gauge = createWaterGauge(3)
  place(scene, gauge, [-5.6, -0.3, bridgeZ + 3.02])
  place(scene, createLifebuoy(library), [-5.3, deck + 0.8, bridgeZ + 2.3])
  const ducks = [[-3.4, -8.6], [-2.7, -9.4], [-4, -9.9], [2.2, -12.6], [3, -11.9]].map(([x, z], i) => {
    const duck = createDuck(false)
    mergeStatic(duck)
    markDynamic(duck)
    place(water.object, duck, [x, 0, z], 0.5 + i * 1.3)
    return duck
  })

  const views: CameraSet = [
    new FieldCamera(40, [4.6, 6.4, 6.5], [-1.6, 3.4, bridgeZ], 0.7),
    new FieldCamera(44, [-5.9, 2.75, -8.4], [-1.6, 3.05, bridgeZ + 2], 0.6),
    new FieldCamera(34, [8.4, 5.6, 8.5], [1.7, 3.8, bridgeZ], 0.5),
  ]
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.2,
    saturation: 0.92,
    props: { waterAtCeiling: boards.bounds, waders: wadersBounds, hangingShade: shadeBounds },
    update({ time, cut, effectSeconds, effect }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      boards.moveTo(camera)
      board.setCorrupted(effect === 'waterAtCeiling')
      place(scene, waders.object, BRIDGE.waders[camera])
      waders.update(effect === 'waders' ? effectSeconds : null)
      if (effect === 'waders') {
        track(wadersBounds, waders.target)
        // 水面より下は見えない
        wadersBounds.min.y = 0
      }
      place(scene, shade.object, BRIDGE.shade[camera])
      shade.update(effect === 'hangingShade' ? effectSeconds : null)
      if (effect === 'hangingShade') {
        // 骨で曲げた体は、測ると元の姿勢の幅まで含まれるので、体の寸法から決める
        const [x, top, depth] = BRIDGE.shade[camera]
        const drop = shade.target.position.y
        shadeBounds.min.set(x - 0.42, top + drop - 2.1, depth - 0.25)
        shadeBounds.max.set(x + 0.42, top, depth + 0.25)
      }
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
      water.object.position.y = flood * BRIDGE.flood[camera]
      sky.set({ day: 0.1 * (1 - flood), blaze: flood * 0.3 })
      // 赤い水が、空の映り込みと日の色で白く霞まないようにする
      sun.intensity = 3.2 * (1 - flood * 0.8)
      dusk.intensity = 2.3 * (1 - flood * 0.2)
      scene.environmentIntensity = 0.5 * (1 - flood)
      work.intensity = [120, 170, 90][camera] * (1 - flood * 0.7)
    },
    dispose() {},
  }
  return field
}

/** NRM-33・ANM-32: 年内で店を閉める時計店の、最後の夜。店先・修理の机・店主への取材をつなぐ。店先の街頭時計は、どの映像にも映る。 */
export function createClockShopScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x0d0d12, 0.03)
  addSky(scene, 0x040509, 0x241f22, 0.5)
  scene.add(new HemisphereLight(0x7c88a4, 0x5a4a38, 2.1))
  const shop = createClockShop(library)
  scene.add(shop.object)
  addMesh(scene, worldBox(26, 0.1, 3, 1.6), library.material('paving', 0x8a8882), [0, -0.055, 1.55])
  addMesh(scene, worldBox(26, 0.1, 5, 2.4), library.material('asphalt', 0x8a8a8c), [0, -0.13, 5.5])
  addMesh(scene, worldBox(26, 0.1, 3, 1.6), library.material('paving', 0x8a8882), [0, -0.055, 9.4])
  addMesh(scene, worldBox(26, 0.16, 0.16), library.material('concrete', 0x8f8d86), [0, -0.08, 3.05])
  for (const [title, sign, x, z] of [['喫茶こもれび', '#5a3420', -6.05, 0.05], ['さくら薬局', '#1b6a74', 6.05, 0.05], ['中村書店', '#244c80', -5.2, 10.8], ['はきもの大和屋', '#4b2a5c', 1.3, 10.8], ['田中電器', '#94501e', 7.8, 10.8]] as const) {
    place(scene, createShop(library, { width: 6.4, name: title, sign, lit: true, seed: 330 + Math.round(x * 3) }), [x, 0, z], z > 5 ? Math.PI / 2 : -Math.PI / 2)
  }
  place(scene, createPlanter(library, 0.7), [-2.45, 0, 0.55])
  const bulbs = ([[-1.3, -1.9], [1.1, -2.4]] as const).map(([x, z]) => {
    const bulb = new PointLight(0xffdcae, 0, 8, 1.6)
    bulb.position.set(x, 2.25, z)
    scene.add(bulb)
    return bulb
  })
  const front = new PointLight(0xffe0b4, 9, 7, 1.7)
  front.position.set(0, 3.3, 2.1)
  scene.add(front)
  const lamp = createSpot(scene, 0xffeed4, 20, [2.4, 4.6, 5.6], [0.4, 1.2, 0.2], 0.62, 14)

  const owner = addInterview(scene, library, 'watchmaker', [-0.7, 0, -2.0], 2.36, [-0.26, 1.2, -2.36], 0x6a6254)
  const clock = createStreetClock(library)
  const [r, y] = [0.8, 3.35]
  const clocks = addRoving(scene, { object: clock.object, target: clock.target, setCorrupted: () => {} }, [
    { at: [1.86, 0, 1.3], turn: -0.12, scale: 0.68 },
    // 店の中からは、窓の外の歩道に立つ時計が見える。窓に収まる高さへ、柱を沈める
    { at: [0.06, 1.47 - y * r, 2.3], turn: Math.PI + 0.1, scale: r },
    { at: [-2.7, 1.72 - y * r, 1.6], turn: 2.48, scale: r },
  ])

  const views: CameraSet = [
    new FieldCamera(47, [0.7, 1.6, 7.2], [-0.3, 2.02, 0], 0.7),
    new FieldCamera(42, [-0.5, 1.35, -2.6], [-0.9, 1.2, -0.6], 0.5),
    new FieldCamera(37, [1.2, 1.5, -3.4], [-0.62, 1.4, -1.95], 0.6),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.1,
    saturation: 0.98,
    props: { reverseClock: clocks.bounds },
    update({ time, cut, effectSeconds, effect, broadcastSeconds }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      owner.person.visible = camera === 2
      owner.update(time, camera === 2)
      clocks.moveTo(camera)
      if (camera === 0) aimLamp(lamp, [2.4, 4.6, 5.6], [0.4, 1.2, 0.2])
      else if (camera === 1) aimLamp(lamp, [-0.76, 2.2, -1.5], [-1.3, CLOCK_SHOP.bench, -0.72])
      else aimLamp(lamp, [0.9, 1.95, -4.0], [-0.7, 1.3, -2.0])
      lamp.intensity = [20, 12, 17][camera]
      // 取材の間は、店主の真上の灯を落とす。白髪の頭頂だけが光るため
      bulbs[0].intensity = camera === 2 ? 3 : 13
      bulbs[1].intensity = camera === 2 ? 7 : 9
      field.exposure = [1.1, 1.35, 1.2][camera]
      refreshShadows(`${camera}`)
      // 店の中の時計は正しいまま、店先の時計だけが戻っていく
      const now = clockSeconds(broadcastSeconds)
      shop.update(now, time)
      clock.setTime(now - (effect === 'reverseClock' ? effectSeconds * ANOMALY_TIMING.clockRewindRate : 0))
    },
    dispose() {},
  }
  return field
}

/** NRM-34・ANM-33 / 99: 年賀状の仕分けが続く郵便局。窓口わきの丸いポスト・仕分けの機械・局長への取材をつなぐ。 */
export function createPostOfficeScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x1c1a18, 0.018)
  scene.add(new HemisphereLight(0xf4f4ee, 0x9c9486, 2.7))
  addMesh(scene, worldBox(14, 0.1, 14, 1.8), library.material('interior', 0xa8a498, 0.25), [0, -0.05, -1])
  const wall = library.material('interior', 0xc2beb2)
  addMesh(scene, worldBox(14, 3.2, 0.1, 2.4), wall, [0, 1.6, -5.4])
  for (const s of [-1, 1]) addMesh(scene, worldBox(0.1, 3.2, 14, 2.4), wall, [s * 5.4, 1.6, -1])
  addMesh(scene, worldBox(14, 0.1, 14, 2.4), library.material('interior', 0xa09a8e), [0, 3.12, -1]).castShadow = false
  for (const x of [-3.2, 0, 3.2]) for (const z of [-3.6, -1, 1.6]) place(scene, createCeilingPanel(library, 1.4), [x, 3.06, z])

  const faces = cardMaterial()
  const machine = createSortingMachine(library, faces)
  place(scene, machine.object, [1.2, 0, -1.5])
  for (const [i, x] of [-3.6, -1.75, 0.1, 1.95, 3.8].entries()) place(scene, createPigeonholes(library, faces, 360 + i), [x, 0, -5.05])
  for (const [i, [x, z, turn]] of ([[-1.75, -2.4, 0.3], [-2.6, -3.1, -0.2], [4.3, -2.2, 1.4], [-0.2, -3.4, 0.1]] as const).entries()) place(scene, createMailCart(faces, 365 + i), [x, 0, z], turn)
  place(scene, createPostCounter(library, faces, 3), [-3.5, 0, -0.5])

  const postmaster = addInterview(scene, library, 'postmaster', [2.35, 0, 0.75], -0.2, [2.5, 1.22, 1.24], 0x2c3a52)
  // 手に持つのは、機械が読めずに弾かれた束
  for (let i = 0; i < 5; i++) {
    const card = addMesh(postmaster.held, cardFace(i % 2), faces, [0.004 * i, 0.03 + i * 0.002, 0.03 - i * 0.004])
    card.rotation.set(-0.5, 0, (i - 2) * 0.07)
    addMesh(postmaster.held, worldBox(0.099, 0.147, 0.0016), library.material('cloth', 0xb2ae9f), [0.004 * i, 0.03 + i * 0.002, 0.0285 - i * 0.004], [-0.5, 0, (i - 2) * 0.07])
  }

  // 異変の起きる小物: 窓口わきの丸いポスト
  const post = createPostBox(library)
  const posts = addRoving(scene, post, [
    { at: [-1.35, 0, 0.75], turn: 0.3 },
    { at: [-0.95, 0, -1.3], turn: 1 },
    { at: [1.35, 0, -0.35], turn: 0.42 },
  ])
  // 機械が読み取った宛名の画面
  const monitor = createAddressMonitor()
  const monitors = addRoving(scene, monitor, [
    { at: [0.42, 0, -2.25], turn: 0.05 },
    { at: [-0.66, -0.55, -3.14], turn: 0.5 },
    { at: [0.95, 0, -2.3], turn: 0.12 },
  ])
  const lamp = createSpot(scene, 0xfff0dc, 34, [1.6, 3, 4.2], [-0.6, 0.9, 0], 0.7, 12)

  const views: CameraSet = [
    new FieldCamera(43, [0.7, 1.65, 4.7], [-0.75, 1.12, -1], 0.6),
    new FieldCamera(38, [1.75, 1.75, 0.35], [0.1, 0.95, -1.35], 0.4),
    new FieldCamera(38, [1.7, 1.5, 3.1], [2.02, 1.27, 0.7], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.02,
    saturation: 1,
    props: { blackPostBox: posts.bounds, sameAddress: monitors.bounds },
    update({ time, cut, effectSeconds, effect }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      postmaster.person.visible = camera === 2
      postmaster.update(time, camera === 2)
      machine.update(time)
      posts.moveTo(camera)
      post.setCorrupted(effect === 'blackPostBox')
      monitors.moveTo(camera)
      monitor.update(time, effect === 'sameAddress' ? effectSeconds : null)
      if (camera === 1) aimLamp(lamp, [1.3, 2.9, 1.3], [0, 0.95, -1.3])
      else if (camera === 2) aimLamp(lamp, [0.9, 2.7, 3.4], [2.2, 1.2, 0.6])
      else aimLamp(lamp, [1.6, 3, 4.2], [-0.8, 0.9, 0])
      lamp.intensity = [34, 13, 22][camera]
      refreshShadows(`${camera}`)
    },
    dispose() {},
  }
  return field
}

/** NRM-35 の、展望台から見える物の置き場所。地面を基準にした位置（m）。sun は、ANM-08 の太陽の方向と遠さ */
const DECK_VIEW = { tower: [-15, 0, -82], size: [18.4, 71, 17], antenna: [14, 0, -300], giant: [-3, 0, -330], sun: [-40, 118, -420] } as const

/** NRM-35・ANM-08 / 44 / 45: 開業を前にした夜の展望台。窓の並ぶ展望台の中・夜景・電波塔の見える窓辺をつなぐ。人は映さない。 */
export function createSkyDeckScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x1a2030, 0.0032)
  const fog = new FogExp2(0x1a2030, 0.0032)
  scene.fog = fog
  const sky = addSky(scene, 0x04060d, 0x3c3c50, 0.9)
  const ambient = new HemisphereLight(0x6478a8, 0x6a5038, 1.9)
  scene.add(ambient)
  const town = new Group()
  town.position.y = -SKY_DECK.altitude
  scene.add(town)
  const city = createCity(library, { seed: 90, depth: 420, scale: 1.05 })
  town.add(city.object)
  const facing = createFacingTower(library, DECK_VIEW.size)
  place(town, facing, DECK_VIEW.tower)
  place(town, createRadioTower(150), DECK_VIEW.antenna)

  scene.add(createSkyDeck(library))
  for (const [x, turn] of [[-3.1, -0.12], [1.6, 0.42], [6, 0.24]] as const) place(scene, createViewer(library, 0.1), [x, 0, 1.05], turn)
  const guide = createViewGuide(library)
  guide.rotation.x = -0.75
  guide.position.set(-0.75, 1.12, 0.68)
  scene.add(guide)
  const lamps = [-3, 3].map((x) => {
    const lamp = new PointLight(0xffd2a0, 16, 10, 1.5)
    lamp.position.set(x, 2.8, 3.4)
    scene.add(lamp)
    return lamp
  })

  // 異変の起きる物: 向かいのビルの窓と、大通りを歩いてくる巨人
  const front = createOfficeFront(18, 25.2)
  const [tx, , tz] = DECK_VIEW.tower
  place(town, front.object, [tx, DECK_VIEW.size[1] - 1.2, tz + DECK_VIEW.size[2] / 2 + 0.12])
  const giant = createGiant()
  giant.object.scale.setScalar(1.75)
  place(town, giant.object, DECK_VIEW.giant)
  const giantBounds = new Box3()

  // ANM-08: 真夜中の太陽。照明の数が変わらないよう、普段は明るさ0で置いておく
  const sun = new DirectionalLight(0xfff0d2, 0)
  sun.position.set(-3, 9, -17)
  sun.target.position.set(0, 0, 3)
  sun.castShadow = true
  sun.shadow.mapSize.set(QUALITY.shadowMapSize, QUALITY.shadowMapSize)
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 9, bottom: -9, near: 0.5, far: 40 })
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.03
  scene.add(sun, sun.target)
  const disc = createSunDisc(15)
  disc.position.set(...DECK_VIEW.sun)
  town.add(disc)
  const lit: { material: MeshStandardNodeMaterial; intensity: number }[] = []
  const lights: Object3D[] = []
  town.traverse((part) => {
    if (part instanceof InstancedMesh) lights.push(part)
    if (part instanceof Mesh && part.material instanceof MeshStandardNodeMaterial && part.material.emissiveMap) lit.push({ material: part.material, intensity: part.material.emissiveIntensity })
  })
  const [fogNight, fogDay] = [new Color(0x1a2030), new Color(0x9ab8d0)]
  const [skyNight, skyDay] = [new Color(0x6478a8), new Color(0xbcd8f4)]

  const views: CameraSet = [
    new FieldCamera(52, [3.1, 1.75, 7.1], [-0.7, 1.5, 0], 0.5),
    new FieldCamera(42, [-3.9, 1.72, 2.35], [-5.2, 1.05, -7], 0.4),
    new FieldCamera(38, [1.3, 1.52, 2.9], [0.9, 1.17, -7.1], 0.45),
  ]
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.2,
    saturation: 1,
    props: { crowdedWindows: boundsOf(front.target), giant: giantBounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      city.update(time)
      front.setCorrupted(effect === 'crowdedWindows')
      giant.update(effect === 'giant' ? effectSeconds : null)
      if (effect === 'giant') track(giantBounds, giant.target)
      const day = effect === 'midnightSun' ? 1 : 0
      sky.set({ day })
      disc.visible = day > 0
      sun.intensity = day * 5.5
      ambient.intensity = 1.9 + day * 0.7
      ambient.color.lerpColors(skyNight, skyDay, day)
      fog.color.lerpColors(fogNight, fogDay, day)
      field.exposure = day ? 0.95 : 1.2
      for (const lamp of lamps) lamp.intensity = 16 * (1 - day)
      for (const light of lights) light.visible = day === 0
      for (const { material, intensity } of lit) material.emissiveIntensity = intensity * (1 - day * 0.9)
    },
    dispose() {},
  }
  return field
}

/** 夜の会場に並ぶ気球の、見た目と置き場所。先頭の、笑顔の1機が異変になる */
const FESTIVAL: readonly { at: Vec3; look: BalloonLook }[] = [
  { at: [-9.5, 0, -24], look: { tones: ['#d8941c', '#c98414'], band: null, smile: true, basket: 0xb08a5c } },
  { at: [9.5, 0, -29], look: { tones: ['#a8281f', '#b8b09c'], band: null, haunted: true, basket: 0xa07c50 } },
  { at: [-27, 0, -44], look: { tones: ['#1f4a86', '#2f6a9c', '#1f4a86', '#a8a898'], band: '#c08a20', basket: 0x9a7448 } },
  { at: [1.5, 0, -52], look: { tones: ['#2f6a48', '#8a9c3c'], band: '#b8b09c', basket: 0xa88050 } },
  { at: [27, 0, -55], look: { tones: ['#6a2f78', '#a8486c', '#c07030'], band: null, basket: 0x9a7448 } },
]

/** 笑顔の気球の、映像ごとの置き場所と向き */
const FESTIVAL_SMILE: readonly { at: Vec3; turn: number }[] = [
  { at: [-9.5, 0, -24], turn: 0.32 },
  { at: [-9.5, 0, -34], turn: 0.3 },
  { at: [-7.4, 0, -62], turn: 0.12 },
]

/** 人影の透ける気球（ANM-100）の、映像ごとの置き場所 */
const FESTIVAL_CROWD: readonly Vec3[] = [[9.5, 0, -29], [9.5, 0, -29], [13.6, 0, -42]]

/** 取材の間だけ、笑顔の気球に重ならないよう、奥へ下げる1機の番号と置き場所 */
const FESTIVAL_ASIDE: { index: number; at: Vec3 } = { index: 3, at: [-21, 0, -80] }

/** NRM-36・ANM-53 / 100: 日の暮れた河川敷で、つないだ熱気球が炎で光る催し。会場の全景・バーナーのアップ・操縦士への取材をつなぐ。 */
export function createBalloonFestival(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x232a3c, 0.0075)
  addSky(scene, 0x0c1428, 0x5a4a58, 0.8).set({ stars: 0.6 })
  scene.add(new HemisphereLight(0x6a80b0, 0x3a3428, 1.5))
  const land = addMesh(scene, projectUv(new PlaneGeometry(260, 200).rotateX(-Math.PI / 2), 3), library.material('soil', 0x7c8a5c), [0, 0, -70])
  land.castShadow = false
  addMesh(scene, createStraw(900, [16, 9], 361), new MeshStandardNodeMaterial({ color: 0x5c6238, roughness: 0.9, side: DoubleSide }), [0, 0.02, -4])
  place(scene, createTreeLine(36, 170), [0, -0.5, -118])
  place(scene, createMountains(36, 700, 60, 0x2a3244), [0, -6, -330])
  // 対岸の家並みの灯
  for (let i = 0; i < 9; i++) place(scene, createHouse(library, { width: 7.5, depth: 7, wall: [0xb8b0a0, 0xa4aab0, 0xb9a48e][i % 3], seed: 370 + i, litWindows: 1 + (i % 3) }), [-52 + i * 13, 0, -92 - (i % 2) * 6], -Math.PI / 2)

  const balloons = FESTIVAL.map(({ at, look }, i) => {
    const balloon = createHotAirBalloon(library, look, i < 2 ? 3 : 2)
    place(scene, balloon.object, at)
    addTethers(balloon.object, library, [0, 0, 0], 5.2)
    return balloon
  })
  const [smiling, shadowed] = balloons
  const [bounds, crowdBounds] = [new Box3(), new Box3()]
  // 手前の1機。籠とバーナーだけが、アップの間に映る
  const near = createHotAirBalloon(library, { tones: ['#b8b09c', '#2c5a8c'], band: '#a8281f', basket: 0xb08a5c }, 3)
  place(scene, near.object, [3.4, 0, -4.2])
  place(scene, createInflator(library), [4.6, 0, 0.6], -0.9)

  // 会場の灯。炎に合わせて、地面と人を照らす
  const fire = [new PointLight(0xffa04c, 0, 46, 1.5), new PointLight(0xffa04c, 0, 46, 1.5)]
  fire[0].position.set(-9.5, 5, -19)
  fire[1].position.set(3.4, 3.4, -3)
  scene.add(...fire)
  const work = createSpot(scene, 0xfff0dc, 60, [5, 5.4, 6], [0, 0.8, -2], 0.6, 26)
  for (const [x, z] of [[-3.4, -1.2], [-1.2, -5.8], [6.6, -7]] as const) place(scene, createTrafficCone(library), [x, 0, z])

  const pilot = addInterview(scene, library, 'balloonist', [0.75, 0, 0.6], -0.16, [0.92, 1.22, 1.1], 0x9a4a24)

  const views: CameraSet = [
    new FieldCamera(56, [2.6, 1.9, 9.5], [-2.2, 10.1, -26], 0.6),
    new FieldCamera(52, [1.4, 1.5, 0.6], [0.6, 4.1, -8], 0.5),
    new FieldCamera(40, [0.1, 1.05, 3.1], [0.3, 1.4, 0.5], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.15,
    saturation: 1.05,
    props: { grinningBalloon: bounds, balloonShadows: crowdBounds },
    update({ time, cut, effectSeconds, effect }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      pilot.person.visible = camera === 2
      pilot.update(time, camera === 2)
      near.object.visible = camera === 1
      // 数秒ごとに、少しずつずれて炎が上がる
      const levels = balloons.map((balloon, i) => {
        const level = 0.35 + 0.65 * smooth(-0.35, 0.25, Math.sin(time * 0.9 + i * 1.7)) * (0.93 + 0.07 * Math.sin(time * 23 + i))
        balloon.setFlame(level)
        balloon.object.rotation.z = Math.sin(time * 0.5 + i * 2.1) * 0.012
        return level
      })
      const burning = 0.3 + 0.7 * smooth(-0.2, 0.2, Math.sin(time * 1.3)) * (0.93 + 0.07 * Math.sin(time * 27))
      near.setFlame(burning)
      smiling.object.position.set(...FESTIVAL_SMILE[camera].at)
      smiling.object.rotation.y = FESTIVAL_SMILE[camera].turn
      balloons[FESTIVAL_ASIDE.index].object.position.set(...(camera === 2 ? FESTIVAL_ASIDE : FESTIVAL[FESTIVAL_ASIDE.index]).at)
      smiling.setCorrupted(effect === 'grinningBalloon')
      fire[0].intensity = levels[0] * 320
      fire[1].intensity = camera === 1 ? burning * 7 : 0
      if (camera === 2) aimLamp(work, [-1.6, 2.9, 4], [0.75, 1.2, 0.6])
      else aimLamp(work, [5, 5.4, 6], [0, 0.8, -2])
      work.intensity = [60, 26, 34][camera]
      refreshShadows(`${camera}`)
      shadowed.object.position.set(...FESTIVAL_CROWD[camera])
      // 炎が上がるたびに、1人ずつ増える
      shadowed.setCrowd(effect === 'balloonShadows' ? 1 + 4 * Math.min(effectSeconds / ANOMALY_TIMING.balloonShadows, 1) : 0)
      // 籠は離れているので、袋だけを範囲にする
      for (const [box, { object }] of [[bounds, smiling], [crowdBounds, shadowed]] as const) {
        const { x, y, z } = object.position
        box.min.set(x - BALLOON.radius, y + BALLOON.mouth + 2, z)
        box.max.set(x + BALLOON.radius, y + BALLOON.top, z + BALLOON.radius * 0.7)
      }
    },
    dispose() {},
  }
  return field
}

/** ANM-07 の通行人の、映像ごとの居場所。lead は振り向く1人の足元、others は残りの人の列の縮め方（X の倍率・X・Z のずれ） */
const MARKET_CROWD: readonly { lead: readonly [number, number]; others: readonly [number, number, number] }[] = [
  { lead: [0.72, 1.5], others: [0.75, 0.2, -0.6] },
  { lead: [-1.62, -1.35], others: [0.5, -0.85, -3.4] },
  { lead: [-0.2, -0.5], others: [0.7, -0.3, -2.6] },
]

/** NRM-37・ANM-07 / 31: 日の暮れる港町で、開くのを待つ歳の市。岸壁に並ぶ露店・しめ飾りの店先・鮮魚店の店主への取材をつなぐ。 */
export function createYearMarketScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x6a6078, 0.0085)
  addSky(scene, 0x26345c, 0xd48a66, 0.8)
  scene.add(new HemisphereLight(0x98a4cc, 0x6a5240, 1.35))
  // 海の向こうへ沈む日
  addSun(scene, 0xffa468, 2.2, [13, 5.5, -7], [-1, 0.5, -2], 9)
  const quay = library.material('paving', 0xa8a298)
  addMesh(scene, worldBox(13, 1.6, 90, 1.8), quay, [-3.3, -0.8, -34]).castShadow = false
  addMesh(scene, worldBox(0.34, 0.24, 90, 1.4), library.material('concrete', 0xa49e92), [3.02, 0.12, -34])
  const water = createRiverWater(120, 130, -400, { tint: 0xc49078, strength: 0.75 }, { swell: 3, ripple: 2 })
  water.object.position.set(63.1, -0.85, -50)
  scene.add(water.object)

  const stalls = [
    { goods: 'wreaths', title: 'しめ飾り 鏡餅', tint: '#7c1c1c' },
    { goods: 'fish', title: 'カニ 干物 浜田水産', tint: '#1c3c6c' },
    { goods: 'fruit', title: 'みかん りんご', tint: '#8a4a14' },
    { goods: 'dry', title: '昆布 豆 削り節', tint: '#24502c' },
    { goods: 'fish', title: '焼きイカ 貝', tint: '#7c1c1c' },
    { goods: 'fruit', title: '正月の花 松', tint: '#24502c' },
    { goods: 'dry', title: '甘酒 おでん', tint: '#1c3c6c' },
  ] as const
  for (const [i, stall] of stalls.entries()) place(scene, createMarketStall(library, { ...stall, seed: 390 + i * 40 }), [-2.45, 0, -1.6 - i * 3.9], Math.PI / 2)
  // 取材の背にする、鮮魚店の台
  place(scene, createMarketStall(library, { goods: 'fish', title: '浜田水産', tint: '#1c3c6c', seed: 690 }), [1.9, 0, -0.9], -0.5)
  const booth = scene.children[scene.children.length - 1]
  markDynamic(booth)
  for (const [i, [z, trim]] of ([[-8, 0x8a2a20], [-19, 0x1f4a78], [-31, 0x2c6a4a]] as const).entries()) {
    const boat = createFishingBoat(library, trim)
    boat.scale.setScalar(1 - i * 0.04)
    place(scene, boat, [5.1 + i * 0.3, -0.75, z], Math.PI + (i - 1) * 0.03)
    for (const end of [-3.6, 3.6]) {
      addMesh(scene, new CylinderGeometry(0.13, 0.17, 0.34, 16), library.material('paintedMetal', 0x2c3034, 0.4), [2.6, 0.17, z + end])
      addCable(scene, [2.6, 0.24, z + end], [4.3, 0.25, z + end * 0.9], 0.12, 0.02, library.material('cloth', 0xb8ae94))
    }
  }
  // 後ろの倉庫と、対岸の灯・山
  for (let i = 0; i < 4; i++) addMesh(scene, worldBox(5, 5.5, 15, 3), library.material('weathered', [0x9a948a, 0x8a9094, 0xa08c78, 0x948e84][i]), [-7.6, 2.75, -4 - i * 16])
  place(scene, createMountains(37, 800, 52, 0x4a4a64), [60, -2, -330])
  addMesh(scene, worldBox(60, 1.4, 3, 3), library.material('concrete', 0x8a8480), [44, -0.4, -84])

  const lanterns = createLanterns(library, Array.from({ length: 22 }, (_, i) => ({ at: [-1.35 + (i % 2) * 3.1, 3.15 - Math.abs(Math.sin(i * 0.8)) * 0.12, 1.4 - Math.floor(i / 2) * 2.4] as Vec3, turn: i * 1.3, label: i, phase: i * 0.9 })))
  scene.add(lanterns.object)
  const cord = new MeshStandardNodeMaterial({ color: 0x0c0a09, roughness: 0.7 })
  for (const x of [-1.35, 1.75]) {
    for (let i = 0; i < 6; i++) addCable(scene, [x, 3.2, 3 - i * 5], [x, 3.2, -2 - i * 5], 0.12, 0.01, cord)
    if (x > 0) for (let i = 0; i < 6; i++) addMesh(scene, new CylinderGeometry(0.03, 0.035, 3.3, 10), library.material('paintedMetal', 0x8a8e8c, 0.5), [x, 1.65, 3 - i * 5])
  }
  const bulbs = [-1.6, -7.5].map((z) => {
    const bulb = new PointLight(0xffb468, 10, 10, 1.5)
    bulb.position.set(-1.7, 1.95, z)
    scene.add(bulb)
    return bulb
  })

  // 異変の起きる小物: のぼり旗の列（中央だけ）
  const row = markDynamic(new Group())
  const banners = [-1, 0, 1].map((i) => {
    const nobori = createNobori(library, '大売出', i === 0 ? '人売出' : undefined)
    place(row, nobori.object, [i * 0.86, 0, -i * 0.5])
    return nobori
  })
  const flags = addRoving(scene, { object: row, target: banners[1].target, setCorrupted: banners[1].setCorrupted }, [
    { at: [1.35, 0, -4.4], turn: -0.12 },
    { at: [-1.86, 0, -5.7], turn: 0.05, scale: 0.82 },
    { at: [-1.5, 0, -4.6], turn: 0.24 },
  ])

  const monger = addInterview(scene, library, 'fishmonger', [0.98, 0, 0.35], -0.16, [1.14, 1.22, 0.86], 0x2a3c52)
  const crab = createCrab()
  crab.scale.setScalar(0.9)
  crab.position.set(0, 0.0, 0.02)
  crab.rotation.x = 0.9
  monger.held.add(crab)

  // ANM-07: 途中で歩みを止める通行人
  const crowd = markDynamic(new Group())
  const walkers = [
    { x: 0, z: 0, facing: 2.95, coat: TURNING_PEDESTRIAN.coat },
    { x: -0.75, z: -0.3, facing: 3.3, coat: 0x5a4632 },
    { x: 1.75, z: -0.9, facing: 0.1, coat: 0x2d3d55 },
    { x: -1.9, z: -2, facing: 0.25, coat: 0x6a5f55 },
    { x: 0.35, z: -2.7, facing: 3.05, coat: 0x4c1f24 },
    { x: -0.8, z: -4.4, facing: -0.1, coat: 0x2a2c30 },
    { x: 1.5, z: -4.9, facing: 3.2, coat: 0x55606a },
    { x: 0.1, z: -7.2, facing: 0.15, coat: 0x6b5a3c },
  ].map((walker, i) => {
    const person = createPedestrian(library, i === 0 ? TURNING_PEDESTRIAN : { coat: walker.coat, umbrella: false, detail: 40 })
    person.object.rotation.y = walker.facing
    crowd.add(person.object)
    return { ...walker, person, pace: 0.95 + ((i * 7) % 5) * 0.08 }
  })
  scene.add(crowd)
  const lamp = createSpot(scene, 0xffe6c8, 0, [-0.7, 2.6, 3.2], [1, 1.3, 0.3], 0.6, 10)

  const views: CameraSet = [
    new FieldCamera(46, [0.9, 1.7, 6], [-1.2, 1.5, -6], 0.6),
    new FieldCamera(31, [-1.45, 1.55, 1.5], [-2.32, 1.42, -1.55], 0.45),
    new FieldCamera(38, [0.2, 1.42, 2.9], [0.36, 1.4, 0.4], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.05,
    saturation: 1,
    props: { bannerText: flags.bounds },
    update({ time, cut, effectSeconds, effect }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      water.setFlow(time * 0.12, 0)
      lanterns.sway(time * 0.7)
      flags.moveTo(camera)
      banners[1].setCorrupted(effect === 'bannerText')
      const interview = camera === 2
      monger.person.visible = interview
      booth.visible = interview
      monger.update(time, interview)
      lamp.intensity = interview ? 48 : 0
      for (const [i, bulb] of bulbs.entries()) bulb.intensity = i === 0 && camera === 1 ? 5 : 10
      // 灯を増やさないよう、奥の電球を、振り向く男の顔を照らす灯に使う
      const [, fill] = bulbs
      fill.position.set(-1.7, 1.95, -7.5)

      crowd.visible = effect === 'frozenCrowd'
      if (crowd.visible) {
        const { crowdFreeze, crowdTurnDelay, crowdTurnSeconds } = ANOMALY_TIMING
        const { lead, others } = MARKET_CROWD[camera]
        const left = Math.max(crowdFreeze - effectSeconds, 0)
        for (const [i, { person, x, z, facing, pace }] of walkers.entries()) {
          person.object.visible = !interview || i < 5
          const [px, pz] = i === 0 ? lead : [x * others[0] + others[1], z + others[2]]
          person.object.position.set(px - Math.sin(facing) * pace * left, 0, pz - Math.cos(facing) * pace * left)
          // 踏み出した姿勢のまま止まる
          person.setWalk(i * 1.7 + 0.9 - left * pace * 5.2)
        }
        const turn = smooth(crowdTurnDelay, crowdTurnDelay + crowdTurnSeconds, effectSeconds)
        const [first] = walkers
        const { x, z } = field.view.camera.position
        const toCamera = Math.atan2(x - lead[0], z - lead[1])
        first.person.turnHead(turn * (Math.PI * 2 - first.facing + toCamera))
        first.person.head.setExpression({ blink: 0, mouth: 0, warp: turn * 0.1, gaze: 0 })
        fill.position.set(lead[0] + (x - lead[0]) * 0.55 + 0.5, 2.1, lead[1] + (z - lead[1]) * 0.55)
      }
      refreshShadows(`${camera}`)
    },
    dispose() {},
  }
  return field
}

/** NWS-20・ANM-43: 賞与の季節の街。駅前の街頭ビジョン・家電量販店のテレビ売り場・調査会社への取材をつなぐ。どの映像にも、大きな画面が映る。 */
export function createBonusScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x12151f, 0.006)
  const ambient = new HemisphereLight(0x8c9cc8, 0x5a4a3c, 1)
  scene.add(ambient)
  const sets = CAMERA_INDEXES.map(() => new Group())
  const [plaza, shop, office] = sets
  // 広場だけにある灯で照明の組が変わるため、空も広場と一緒に出し入れする（出したままだと、映像が替わるたびに描画の準備が走る）
  const heaven = markDynamic(new Group())
  addSky(heaven, 0x05070f, 0x3a3648, 0.8)
  plaza.add(heaven)

  // 駅前広場: 見上げるビルの街頭ビジョンと、灯を巻いた並木
  addMesh(plaza, worldBox(80, 0.1, 80, 1.8), library.material('paving', 0x7c7a78), [0, -0.05, -14])
  const walls = [createFacade(395, '#5a5c62', 0.42, true), createFacade(396, '#6c6258', 0.34, false)].map((facade) => new MeshStandardNodeMaterial({ ...facade, emissive: 0xffffff, emissiveIntensity: 1.5 }))
  for (const [i, [x, z, w, h]] of ([[-5, -44, 24, 34], [-26, -40, 16, 26], [13, -48, 14, 44], [28, -42, 15, 30], [-20, -66, 18, 48], [6, -74, 20, 56], [-38, -30, 14, 22]] as const).entries()) {
    addMesh(plaza, worldBox(w, h, 12, 26), walls[i % 2], [x, h / 2, z])
    // 1階の店の明かり
    addMesh(plaza, worldBox(w * 0.86, 2.7, 0.2), glow([0xffd9a4, 0xd8e8ff][i % 2], 0.65), [x, 1.6, z + 6.05]).castShadow = false
    for (let k = -2; k <= 2; k++) addMesh(plaza, worldBox(0.22, 2.9, 0.3), library.material('paintedMetal', 0x24272b, 0.4), [x + k * w * 0.2, 1.6, z + 6.1])
    addMesh(plaza, worldBox(w * 0.9, 0.8, 0.4), library.material('paintedMetal', [0x7a2420, 0x24446c, 0x2c5a3c][i % 3], 0.2), [x, 3.5, z + 6.2])
  }
  const vision = createStreetVision(library)
  place(plaza, vision.object, [-4.6, 17.5, -37.4])
  const sparkle = new InstancedMesh(new SphereGeometry(0.03, 6, 4), glow(0xffd08a, 3.2), 900)
  sparkle.castShadow = false
  markDynamic(sparkle)
  const [pose, random] = [new Matrix4(), createRandom(397)]
  const trees = [[-7.5, -11], [-2.6, -17], [5.4, -13], [9, -21], [-13, -20]] as const
  for (const [i, [x, z]] of trees.entries()) place(plaza, createBareTree(library, 50 + i, 6.2), [x, 0, z])
  for (let i = 0; i < 900; i++) {
    // 枝の広がる辺りに散らす
    const [x, z] = trees[i % trees.length]
    const [a, y] = [random() * Math.PI * 2, 1.2 + random() ** 0.8 * 4.4]
    const r = (y < 2.4 ? 0.14 : 0.2 + (y - 2.4) * 0.52) * Math.sqrt(random())
    sparkle.setMatrixAt(i, pose.makeTranslation(x + Math.cos(a) * r, y, z + Math.sin(a) * r))
  }
  plaza.add(sparkle)
  for (const [x, z] of [[-4.8, -6], [7.4, -7.5]] as const) {
    addMesh(plaza, roundedBox([2.2, 0.42, 0.7], 0.05, 1.2), library.material('granite', 0x8a8884), [x, 0.21, z])
  }
  const street = createSpot(plaza, 0xffe0b4, 90, [4.5, 6, -2], [-1, 0, -8], 1, 30)

  // 家電量販店の、テレビの売り場
  addMesh(shop, worldBox(9, 0.1, 8, 1.2), library.material('interior', 0xa4a29c, 0.2), [0, -0.05, 2.4])
  const corner = createTvCorner(library)
  shop.add(corner.object)
  addMesh(shop, worldBox(9, 0.1, 8, 2.4), library.material('interior', 0x8c8c8a), [0, 3.24, 2.4]).castShadow = false
  for (const x of [-2, 1]) for (const z of [1.4, 3.6]) place(shop, createCeilingPanel(library, 1.3), [x, 3.18, z])
  for (const s of [-1, 1]) addMesh(shop, worldBox(0.1, 3.2, 8, 2.4), library.material('interior', 0x9c9ea4), [s * 3.6, 1.6, 2.4])

  // 調査会社の会議室
  addMesh(office, worldBox(7, 0.1, 8, 1.4), library.material('carpet', 0x6a7078), [0, -0.05, 0])
  const wall = library.material('interior', 0xb2b0a8)
  addMesh(office, worldBox(7, 2.8, 0.1, 2.4), wall, [0, 1.4, -2.6])
  for (const s of [-1, 1]) addMesh(office, worldBox(0.1, 2.8, 8, 2.4), wall, [s * 3.1, 1.4, 0])
  addMesh(office, worldBox(7, 0.1, 8, 2.4), wall, [0, 2.85, 0]).castShadow = false
  for (const x of [-1.6, 1.3]) place(office, createCeilingPanel(library, 1.4), [x, 2.78, -0.6])
  const survey = createSurveyScreen(library)
  place(office, survey.object, [-0.86, 1.55, -2.5])
  addMesh(office, roundedBox([2.6, 0.04, 1], 0.012, 1), library.material('wood', 0xb89468), [-1.1, 0.72, -1.2])
  for (const [x, z] of [[-2.2, -0.9], [0, -0.9], [-2.2, -1.5], [0, -1.5]] as const) addMesh(office, new CylinderGeometry(0.02, 0.02, 0.7, 10), library.material('paintedMetal', 0x6c7074, 0.6), [x, 0.35, z])
  const paper = brush(0.85)
  for (let i = 0; i < 9; i++) paper(office, worldBox(0.21, 0.012 + (i % 3) * 0.008, 0.297), [0xb0aca0, 0x5a7898, 0xa8a498][i % 3], [-2 + i * 0.24, 0.75, -1.1 + ((i * 7) % 3) * 0.09], [0, i * 0.7, 0])
  place(office, createPottedPlant(library, random), [1.75, 0, -2.1])
  const analyst = addInterview(scene, library, 'analyst', [0.82, 0, -0.35], -0.2, [0.98, 1.2, 0.14], 0x3a3c44)
  for (let i = 0; i < 3; i++) paper(analyst.held, worldBox(0.21, 0.003, 0.297), 0xb0aca0, [i * 0.004, i * 0.004, 0.02], [0.9, 0, i * 0.03])

  // 3つの場所は、同じ所に重ねて作り、映す場所だけを見せる
  for (const set of sets) {
    mergeStatic(set)
    scene.add(markDynamic(set))
  }
  const key = createSpot(scene, 0xfff0dc, 0, [1.4, 2.7, 3.4], [0, 1.2, 0], 0.8, 12)
  const screens = [vision, corner, survey]
  const ranges = screens.map((screen) => boundsOf(screen.target))
  const bounds = new Box3()
  const views: CameraSet = [
    new FieldCamera(46, [3.4, 1.6, 5.5], [-4.6, 13, -38], 0.6),
    new FieldCamera(42, [1.6, 1.55, 4.3], [-0.35, 1.5, 0], 0.5),
    new FieldCamera(38, [0.1, 1.42, 2.15], [0.2, 1.42, -0.4], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.1,
    saturation: 1,
    props: { roomOnVision: bounds },
    update({ time, cut, effect }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      for (const [i, set] of sets.entries()) set.visible = i === camera
      for (const screen of screens) screen.setCorrupted(effect === 'roomOnVision')
      bounds.copy(ranges[camera])
      analyst.person.visible = camera === 2
      analyst.update(time, camera === 2)
      ambient.intensity = [1.1, 1.9, 1.9][camera]
      street.intensity = camera === 0 ? 90 : 0
      if (camera === 1) aimLamp(key, [1.4, 3, 4.4], [-0.3, 1, 0.2])
      else aimLamp(key, [-0.4, 2.6, 2.2], [0.8, 1.3, -0.4])
      key.intensity = [0, 16, 17][camera]
      field.exposure = [1.25, 1, 1][camera]
      refreshShadows(`${camera}`)
    },
    dispose() {},
  }
  return field
}

/** NWS-28・ANM-38: 冬の昼の動物園で、ゆず湯につかるカピバラの一家。獣舎の全景・赤ちゃんのアップ・飼育員への取材をつなぐ。 */
export function createCapybaraScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x9fb0c0, 0.007)
  addSky(scene, 0x2f74c4, 0x86b4dc, 0.9).set({ day: 1 })
  scene.add(new HemisphereLight(0xc4d4ec, 0x8a7a60, 2.2))
  addSun(scene, 0xffe8c4, 3.2, [6, 9, 7], [-0.2, 0, -0.6], 6)
  addMesh(scene, worldBox(60, 0.2, 60, 3.2), library.material('soil', 0xb8a688), [0, -0.1, -14]).castShadow = false
  const yard = createCapybaraYard(library)
  const herd = createGrowingHerd(library)
  scene.add(yard.object, herd.object)
  // 柵の向こうの園路と、木立・ほかの獣舎・山
  addMesh(scene, worldBox(60, 0.04, 2.6, 1.5), library.material('paving', 0xa8a296), [0, 0, -4.6])
  for (const [x, z, h, seed] of [[-4.6, -3.2, 6.5, 1], [3.6, -3.4, 6, 2], [-2.2, -8.5, 8, 3], [1.6, -9.6, 9, 4], [6.6, -9, 8, 5]] as const) place(scene, createBareTree(library, seed, h), [x, 0, z])
  place(scene, createParkFence(library, 40), [0, 0, -11])
  for (const [x, w] of [[-9, 7], [4.4, 9]] as const) {
    addMesh(scene, worldBox(w, 3, 4, 2.4), library.material('plaster', 0xb4a890), [x, 1.5, -17])
    addMesh(scene, worldBox(w + 0.6, 0.24, 4.8, 2), library.material('paintedMetal', 0x5a7a6a, 0.1), [x, 3.1, -17])
    for (let i = 0; i < 3; i++) addMesh(scene, worldBox(w * 0.22, 1.5, 0.1), library.material('paintedMetal', 0x2c343a, 0.3), [x + (i - 1) * w * 0.3, 1.4, -14.98])
  }
  place(scene, createTreeLine(38, 90), [0, 0, -40])

  const keeper = addInterview(scene, library, 'keeper', [1.55, 0, -0.95], -0.32, [1.62, 1.2, -0.46], 0x5a6a48)
  // 餌の青菜を入れた桶
  const pail = library.material('paintedMetal', 0x9aa4a6, 0.3)
  addMesh(keeper.held, new CylinderGeometry(0.115, 0.09, 0.17, 28, 1, true), pail, [0, -0.02, 0.04])
  addMesh(keeper.held, new CylinderGeometry(0.105, 0.105, 0.01, 24), library.material('plant', 0x4c6a34), [0, 0.03, 0.04])
  addMesh(keeper.held, createStraw(120, [0.09, 0.09], 39), library.material('plant', 0x7c9a4c), [0, 0.05, 0.04]).scale.setScalar(1)

  const views: CameraSet = [
    new FieldCamera(37, [1.5, 1.7, 4.2], [-0.55, 0.62, -0.5], 0.6),
    new FieldCamera(36, [0.95, 0.95, 2.9], [0.62, 0.62, 0.2], 0.4),
    new FieldCamera(41, [0.62, 1.42, 1.95], [0.55, 1.22, -0.95], 0.7),
  ]
  const crowd = new Box3()
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.2,
    saturation: 1,
    props: { brokenCage: boundsOf(yard.cage.target), capybaraCrowd: crowd },
    update({ time, cut, effectSeconds, effect }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      yard.update(time)
      yard.cage.setCorrupted(effect === 'brokenCage')
      const grown = herd.update(cut, effect === 'capybaraCrowd' ? effectSeconds : -1)
      crowd.copy(herd.bounds.isEmpty() ? OUT_OF_SIGHT : herd.bounds)
      keeper.person.visible = camera === 2
      keeper.update(time, camera === 2)
      refreshShadows(`${camera}/${effect}/${grown}`)
    },
    dispose() {},
  }
  return field
}

/** NWS-30・ANM-30 / 39: 夕暮れの線路のそばで開かれた追悼式。碑へ頭を垂れる人たち・献花台のアップ・事故のあった線路をつなぐ。取材は入れない。 */
export function createMemorialScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x3c4252, 0.016)
  addSky(scene, 0x1c2438, 0x8a6c68, 0.9)
  const ambient = new HemisphereLight(0x8094bc, 0x4c4238, 1.35)
  scene.add(ambient)
  addSun(scene, 0xb0b8d8, 0.9, [-9, 10, 9], [0, 0, -2], 8)
  const ground = addMesh(scene, worldBox(120, 0.2, 120, 3.2), library.material('soil', 0x8c8c6c), [0, -0.1, -34])
  ground.castShadow = false
  addMesh(scene, worldBox(7, 0.04, 9, 1.5), library.material('paving', 0xa09c92), [0, 0.0, -0.6])
  addMesh(scene, createStraw(700, [15, 5], 401), library.material('plant', 0x7c7848), [0, 0.02, -9])
  const memorial = createMemorial(library)
  place(scene, memorial, [-0.35, 0, -2.6])
  place(scene, createParkFence(library, 60), [0, 0, -5.4])
  // 線路は、碑の後ろを横切る
  const line = createRailLine(library, 110)
  place(scene, line, [0, 0.42, -9.5], -Math.PI / 2)
  addMesh(scene, worldBox(110, 0.5, 5.4, 3), library.material('soil', 0x7c7860), [0, 0.1, -9.5])
  const signal = createSignalPost(library)
  place(scene, signal, [8, 0.3, -11.4], -1.4)
  for (const [x, z, h, seed] of [[-7, -15, 9, 6], [-2.4, -18, 10, 7], [6.8, -16, 9, 8], [12, -20, 10, 9]] as const) place(scene, createBareTree(library, seed, h), [x, 0, z])
  place(scene, createTreeLine(40, 130), [0, 0, -46])
  place(scene, createMountains(41, 800, 60, 0x2c3446), [0, -2, -300])

  // 頭を垂れる参列者。後ろ姿で映る
  const mourners = ([['mourner', -1.3, 0.2, 2.95], ['elder', 1.38, 0.35, -2.9]] as const).flatMap(([id, x, z, facing], i) => {
    const model = createInterviewee(library, id)
    const person = model?.object ?? createPedestrian(library, { coat: 0x1b1c20, umbrella: false, detail: 48 }).object
    place(scene, markDynamic(person), [x, 0, z], facing)
    model?.setPose({ breath: 0, blink: 1, mouth: 0, smile: 0, nod: 0.42 + i * 0.03, turn: 0, gaze: 0 })
    return model ? [model] : []
  })
  // 碑の横に立つ係の人。ANM-39 では、1人だけ顔を上げて、こちらを見つめる
  const witness = createInterviewee(library, 'official')
  const standing = witness?.object ?? createPedestrian(library, { coat: 0x1b1c20, umbrella: false, detail: 96 }).object
  markDynamic(standing)
  const watching = addRoving(scene, { object: standing, target: standing, setCorrupted() {} }, [
    { at: [1.05, 0, -2.85], turn: -0.2 },
    { at: [0.95, 0, -3.1], turn: -0.12 },
    { at: [2.3, 0.35, -7.75], turn: -1.25 },
  ])
  // 骨で動くモデルは、元の姿勢の幅まで範囲に入るので、体の寸法から決める
  const bounds = new Box3()

  const candles = new PointLight(0xffa552, 7, 5, 1.8)
  candles.position.set(-0.35, 1.3, -1.7)
  scene.add(candles)
  const crew = createSpot(scene, 0xf0f2ff, 34, [2.4, 3.2, 3.4], [0, 1.1, -2.6], 0.62, 14)
  createSpot(scene, 0xffe2bc, 26, [-3, 4, -1], [-0.3, 0.8, -2.8], 0.7, 9)

  const views: CameraSet = [
    new FieldCamera(37, [0.5, 1.75, 4.7], [-0.35, 1.25, -2.6], 0.5),
    new FieldCamera(31, [-0.95, 1.35, 0.95], [-0.42, 1.12, -2.5], 0.4),
    new FieldCamera(39, [-4.2, 1.5, -7.7], [2.5, 2.1, -9.3], 0.5),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.15,
    saturation: 0.82,
    props: { staringMourner: bounds },
    update({ time, cut, effectSeconds, effect }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      watching.moveTo(camera)
      const { x, y, z } = standing.position
      bounds.min.set(x - 0.32, y, z - 0.2)
      bounds.max.set(x + 0.32, y + 1.76, z + 0.2)
      const stare = effect === 'staringMourner' ? smooth(0.6, 2.4, effectSeconds) : 0
      const { x: cx, z: cz } = field.view.camera.position
      const toCamera = Math.atan2(cx - x, cz - z) - standing.rotation.y
      witness?.setPose({ breath: Math.sin(time * 1.2), blink: 1 - stare, mouth: 0, smile: 0, nod: 0.4 * (1 - stare) - 0.03 * stare, turn: toCamera * stare, gaze: 0 })
      for (const [i, model] of mourners.entries()) {
        model.object.visible = camera === 0
        model.setPose({ breath: Math.sin(time * 1.1 + i), blink: 1, mouth: 0, smile: 0, nod: 0.42 + i * 0.03, turn: 0, gaze: 0 })
      }
      candles.intensity = 6.4 + Math.sin(time * 9) * 0.4 + Math.sin(time * 23) * 0.3
      if (camera === 2) aimLamp(crew, [-1.2, 3.6, -5.6], [2.6, 1.2, -8.2])
      else aimLamp(crew, [2.4, 3.2, 3.4], [0, 1.1, -2.6])
      crew.intensity = [34, 20, 60][camera]
      ambient.intensity = [1.35, 1.35, 2.2][camera]
      refreshShadows(`${camera}`)
    },
    dispose() {},
  }
  return field
}

/** NWS-02・ANM-02: ボヤのあった倉庫。消防車の停まる倉庫街・焦げた荷物の残る倉庫の中・運び出された荷物をつなぐ。どの映像でも、奥に夜空が開けている。 */
export function createWarehouseFire(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x141823, 0.0042)
  const sky = addSky(scene, 0x060a14, 0x3a3c48, 0.6)
  const ambient = new HemisphereLight(0x6478a8, 0x5a4c40, 2.6)
  scene.add(ambient)
  const [yard, hall] = [new Group(), new Group()]
  const wet = library.material('asphalt', 0x8a8c90)

  // 遠景: 倉庫街の向こうの街。爆発の光で明るさが変わる窓は、まとめて持っておく
  const facades = [createFacade(431, '#4c5058', 0.3, false), createFacade(432, '#5a5248', 0.36, false)].map((facade) => new MeshStandardNodeMaterial({ ...facade, emissive: 0xffffff, emissiveIntensity: 1.3 }))
  const random = createRandom(433)
  for (let i = 0; i < 26; i++) {
    const [w, h] = [9 + random() * 10, 7 + random() * 13]
    addMesh(scene, worldBox(w, h, 9, 26), facades[i % 2], [-92 + i * 6.4 + random() * 3, h / 2 - 1, -104 - random() * 60]).castShadow = false
  }
  addMesh(scene, worldBox(300, 0.1, 260, 3), library.material('concrete', 0x6c6e70), [0, -0.12, -140]).castShadow = false

  // 倉庫街の通り
  addMesh(yard, worldBox(40, 0.1, 80, 3), wet, [0, -0.05, -22])
  const siding = (parent: Group, [x, z]: readonly [number, number], [w, h, d]: Vec3, tone: number): void => {
    addMesh(parent, worldBox(w, h, d, 2.6), library.material('paintedMetal', tone, 0.15), [x, h / 2, z])
    addMesh(parent, worldBox(w + 0.3, 0.3, d + 0.3), library.material('paintedMetal', 0x3c4246, 0.3), [x, h, z])
    const ribs = library.material('paintedMetal', new Color(tone).multiplyScalar(0.8).getHex(), 0.15)
    const face = x - Math.sign(x) * (w / 2 + 0.03)
    for (let k = -d / 2 + 0.3; k < d / 2; k += 0.6) addMesh(parent, worldBox(0.05, h - 0.2, 0.1), ribs, [face, h / 2, z + k])
  }
  siding(yard, [-9.5, -3.4], [10, 6.4, 17], 0x7c8a94)
  siding(yard, [11, -9], [10, 5.6, 26], 0x8c8274)
  siding(yard, [-10.5, -34], [10, 5.2, 24], 0x74827c)
  siding(yard, [15, -44], [12, 6, 26], 0x7a7684)
  // 火の出た倉庫の扉。中の灯が、通りへこぼれる
  addMesh(yard, worldBox(0.06, 3.4, 3.6), glow(0xffd8a0, 0.34), [-4.45, 1.7, -4.6]).castShadow = false
  for (const z of [-6.4, -2.8]) addMesh(yard, worldBox(0.14, 3.5, 0.12), library.material('paintedMetal', 0x343a3e, 0.4), [-4.42, 1.75, z])
  addMesh(yard, worldBox(0.3, 0.42, 3.8), library.material('paintedMetal', 0x5c6266, 0.3), [-4.36, 3.6, -4.6])
  for (const [x, z] of [[-3.9, -6.9], [-3.9, -2.4], [-2.2, -1.6]] as const) place(yard, createTrafficCone(library), [x, 0, z], x)
  const number = createPicture(256, 128, 434, (ctx, w, h) => {
    ctx.fillStyle = '#8e9696'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#24323c'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 92px ${JP_FONT}`
    ctx.fillText('3号', w / 2, h * 0.54)
  })
  addMesh(yard, new PlaneGeometry(1.7, 0.85), new MeshStandardNodeMaterial({ map: number, roughness: 0.7 }), [-4.4, 4.6, -4.6], [0, Math.PI / 2, 0])
  const paints = createVehiclePaints(0x26303c)
  const engineBody = createFireEngine(library, paints)
  mergeStatic(engineBody)
  yard.add(engineBody)
  // 通りに伸ばしたホース
  const hose = library.material('cloth', 0xb4a888)
  addMesh(yard, pipe([[1.4, 0.05, -5.2], [0.2, 0.05, -3.4], [-1.4, 0.05, -3.9], [-2.4, 0.05, -5.3], [-4.3, 0.06, -5.2]], 0.045, 90, 10), hose)
  addMesh(yard, pipe([[1.4, 0.05, -5.6], [-0.4, 0.05, -5.9], [-1.2, 0.05, -7.4], [-2.9, 0.05, -6.7], [-4.3, 0.06, -5.7]], 0.045, 90, 10), hose)

  // 運び出された、焦げた荷物。青い敷物の上
  const evidence = markDynamic(new Group())
  addMesh(evidence, sheet(30, 20, [3, 2], 1, (u, v) => [(u - 0.5) * 3, 0.012 + 0.012 * Math.sin(u * 17) * Math.sin(v * 13), (0.5 - v) * 2]), library.material('canvas', 0x2c62a8), [0, 0, 0.1])
  place(evidence, createCharredCartons(436), [0, 0.02, 0])
  place(evidence, createExtinguisher(), [-1.18, 0.02, 0.5], 0.5)
  for (const x of [-1.8, 1.8]) place(evidence, createTrafficCone(library), [x, 0, 0.5])
  mergeStatic(evidence)
  yard.add(evidence)

  hall.add(createWarehouseHall(library))
  const haze = createSmoke([2.4, 3.4], 2, 0x5c5c5c, 0.12)
  haze.position.set(HALL.burnt.x, 0.5, HALL.burnt.z - 0.2)
  for (const set of [yard, hall]) {
    mergeStatic(set)
    scene.add(markDynamic(set))
  }
  hall.add(haze)

  const cloud = createMushroomCloud()
  scene.add(cloud.object)
  const blaze = new DirectionalLight(0xff8038, 0)
  blaze.position.set(-30, 60, -90)
  scene.add(blaze)
  const beacon = new PointLight(0xff2010, 0, 16, 1.5)
  scene.add(beacon)
  const key = createSpot(scene, 0xffe8c8, 60, [0, 5, 6], [0, 0, -2], 0.8, 26)

  const fog = scene.fog
  const [fogNight, fogFire, skyNight, skyFire] = [0x141823, 0x6b2a14, 0x6478a8, 0xc06038].map((tone) => new Color(tone))
  const views: CameraSet = [
    new FieldCamera(44, [2.6, 1.75, 7.5], [-1.8, 2.35, -14], 0.7),
    new FieldCamera(42, [1.4, 1.65, 4.6], [-0.9, 1.4, -9], 0.6),
    new FieldCamera(42, [1.2, 1.35, 4.2], [-0.4, 1.62, -4.4], 0.6),
  ]
  /** 映像ごとの、キノコ雲の足元（X）と、消防車の置き場所・向き */
  const clouds = [-44, -27, -40]
  const parking: readonly { at: Vec3; turn: number }[] = [{ at: [2.7, 0, -6.2], turn: -Math.PI / 2 + 0.05 }, { at: [2.7, 0, -6.2], turn: 0 }, { at: [1.1, 0, -4.8], turn: 0.16 }]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.25,
    saturation: 1,
    update({ time, cut, effectSeconds: t, effect }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      const inside = camera === 1
      yard.visible = !inside
      hall.visible = inside
      evidence.visible = camera === 2
      evidence.position.set(-0.75, 0, -1.55)
      engineBody.position.set(...parking[camera].at)
      engineBody.rotation.y = parking[camera].turn
      const [ex, , ez] = parking[camera].at
      beacon.position.set(ex + (camera === 0 ? -0.2 : 1.2), 3.3, ez + (camera === 0 ? 3 : 1.4))
      beacon.intensity = inside ? 0 : 5 + 26 * Math.max(0, Math.sin(time * 5.2)) ** 3
      if (camera === 0) aimLamp(key, [3.4, 6, 9], [-1.4, 0, -5])
      else if (inside) aimLamp(key, [-1.4, 4.9, 1.6], [-0.2, 0, -1.6])
      else aimLamp(key, [-2.6, 4.4, 4.6], [-0.2, 0.6, -2.4])
      key.intensity = [240, 260, 130][camera]

      const { blastDelay, blastFlashSeconds, cloudSeconds } = ANOMALY_TIMING
      const blasted = effect === 'mushroomCloud' && t >= blastDelay
      cloud.object.position.set(clouds[camera], 0, -330)
      cloud.setProgress(blasted ? (t - blastDelay) / cloudSeconds : null)
      const fire = blasted ? 0.55 + 0.45 * Math.exp((blastDelay - t) * 0.5) : 0
      const burst = blasted ? Math.exp(-Math.max(0, t - blastDelay) / (blastFlashSeconds * 0.35)) * smooth(blastDelay, blastDelay + 0.05, t) : 0
      sky.set({ blaze: fire })
      blaze.intensity = fire * 3
      ambient.color.lerpColors(skyNight, skyFire, fire * 0.7)
      ambient.intensity = inside ? 2 : 2.6
      if (fog instanceof FogExp2) fog.color.lerpColors(fogNight, fogFire, fire * 0.8)
      for (const material of facades) material.emissiveIntensity = blasted ? 0.16 : 1.3
      field.exposure = [1.25, 1.05, 1.2][camera] + burst * 60
      refreshShadows(`${camera}`)
    },
    dispose() {},
  }
  return field
}

/** NWS-15・ANM-37: 夕方の公園。壊れたベンチと遊具の全景・折れた座面のアップ・区の職員への取材をつなぐ。どの映像でも、奥にブランコが映る。 */
export function createBenchPark(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x6c5c60, 0.013)
  addSky(scene, 0x2c3c64, 0xb88a78, 0.8)
  scene.add(new HemisphereLight(0xb0b8d8, 0x7c6450, 3))
  const sun = addSun(scene, 0xffb888, 3.6, [10, 5.2, 4.5], [0, 0, -2.6], 7.5)
  addMesh(scene, worldBox(60, 0.2, 60, 3.2), library.material('soil', 0xb8a080), [0, -0.1, -14]).castShadow = false
  addMesh(scene, worldBox(60, 0.03, 1.7, 1.5), library.material('paving', 0xa8a094), [0, 0.005, 2.5])

  // 壊れたベンチと、周りの囲い・使用禁止の貼り紙
  const damaged = new Group()
  place(damaged, createBrokenBench(library), [0, 0, 0], 0.16)
  const cones = [[-1.35, 0.95], [-1.45, -0.75], [1.35, 0.95], [1.5, -0.75]] as const
  for (const [x, z] of cones) place(damaged, createTrafficCone(library), [x, 0, z], x)
  for (const i of [0, 2]) {
    const [[x0, z0], [x1, z1]] = [cones[i], cones[i + 1]]
    place(damaged, createConeBar(Math.hypot(x1 - x0, z1 - z0)), [(x0 + x1) / 2, 0.66, (z0 + z1) / 2], -Math.atan2(z1 - z0, x1 - x0))
  }
  const notice = createPicture(512, 360, 440, (ctx, w, h) => {
    ctx.fillStyle = '#b6b2a4'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#a02018'
    ctx.fillRect(0, 0, w, 24)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 112px ${JP_FONT}`
    ctx.fillText('使用禁止', w / 2, 126, w - 40)
    ctx.fillStyle = '#26282a'
    ctx.font = `700 44px ${JP_FONT}`
    ctx.fillText('修理をお待ちください', w / 2, 232, w - 50)
    ctx.fillText('東区 公園緑地課', w / 2, 302, w - 90)
  })
  addMesh(damaged, new PlaneGeometry(0.42, 0.3), new MeshStandardNodeMaterial({ map: notice, roughness: 0.7, side: DoubleSide }), [-0.44, 0.71, -0.262], [-0.2, 0.16, 0.02])
  mergeStatic(damaged)
  const bench = addRoving(scene, { object: markDynamic(damaged), target: damaged, setCorrupted() {} }, [
    { at: [-0.55, 0, -0.4], turn: 0.1 },
    { at: [-0.1, 0, -0.5], turn: 0 },
    { at: [-0.95, 0, -2.1], turn: 0.3 },
  ])
  const swing = createSwing(library)
  const swings = addRoving(scene, { object: swing.object, target: swing.target, setCorrupted() {} }, [
    { at: [1.0, 0, -4.7], turn: -0.12 },
    { at: [-0.3, 0, -5.4], turn: 0.1 },
    { at: [-0.05, 0, -6.2], turn: 0.18 },
  ])
  place(scene, createBin(library), [3.2, 0, -2.2])
  // すべり台
  const slide = new Group()
  const paint = library.material('paintedMetal', 0xc0862c, 0.2)
  const steel = library.material('paintedMetal', 0x9aa0a4, 0.6)
  for (const s of [-1, 1]) {
    addRod(slide, [s * 0.28, 0, -0.5], [s * 0.28, 1.6, 0], 0.03, paint)
    addRod(slide, [s * 0.28, 1.6, 0], [s * 0.28, 2.2, 0.1], 0.025, paint)
    addRod(slide, [s * 0.28, 1.6, 0.5], [s * 0.28, 0, 0.5], 0.03, paint)
    addRod(slide, [s * 0.3, 1.72, 0.5], [s * 0.3, 0.42, 2.7], 0.022, paint)
  }
  for (let i = 0; i < 6; i++) addRod(slide, [-0.28, 0.24 + i * 0.25, -0.43 + i * 0.078], [0.28, 0.24 + i * 0.25, -0.43 + i * 0.078], 0.018, steel)
  addMesh(slide, worldBox(0.6, 0.05, 0.56), steel, [0, 1.6, 0.25])
  addMesh(slide, sheet(8, 30, [0.6, 2.8], 1, (u, v) => [(u - 0.5) * 0.56, 1.62 - 1.28 * smooth(0, 1, v * 0.96 + 0.02) + 0.1 * Math.abs(u - 0.5) ** 2 * 4, 0.5 + v * 2.5]), new MeshStandardNodeMaterial({ color: 0x9a9ea2, roughness: 0.3, metalness: 0.6, side: DoubleSide }))
  place(scene, slide, [-4.2, 0, -7.4], 0.7)
  for (const [x, z, h, seed] of [[-3.4, -4.8, 7, 11], [4.4, -7, 8, 12], [-7.5, -11, 9, 13], [1.4, -11.6, 9, 14], [7.8, -12, 9, 15]] as const) place(scene, createBareTree(library, seed, h), [x, 0, z])
  // 吹き寄せられた落ち葉
  const leaf = brush(0.85)
  const random = createRandom(441)
  const litter = new Group()
  for (let i = 0; i < 420; i++) leaf(litter, new PlaneGeometry(0.05 + random() * 0.04, 0.04 + random() * 0.03).rotateX(-Math.PI / 2), [0x8a5a2c, 0x7a4420, 0x9a7434][i % 3], [(random() - 0.5) * 11, 0.008 + random() * 0.01, 1.4 - random() * 9], [(random() - 0.5) * 0.4, random() * 3, (random() - 0.5) * 0.4])
  scene.add(litter)
  place(scene, createParkFence(library, 44), [0, 0, -13.5])
  place(scene, createTreeLine(442, 70), [0, 0, -27])
  for (let i = 0; i < 5; i++) place(scene, createHouse(library, { width: 7.4, depth: 7, wall: [0xb8b0a0, 0xa4aab0, 0xb9a48e][i % 3], seed: 440 + i, litWindows: [1, 0, 2, 0, 1][i] }), [-17 + i * 8.6, 0, -20], -Math.PI / 2)

  const officer = addInterview(scene, library, 'parkOfficer', [0.98, 0, -0.2], -0.24, [1.14, 1.2, 0.28], 0x4a5a48)
  // 点検の記録を挟んだ板
  const board = brush(0.7)
  board(officer.held, roundedBox([0.23, 0.012, 0.32], 0.004), 0x6a4c30, [0, 0, 0.03], [0.5, 0, 0])
  board(officer.held, worldBox(0.2, 0.004, 0.27), 0xb0ac9e, [0, 0.008, 0.035], [0.5, 0, 0])
  board(officer.held, roundedBox([0.08, 0.016, 0.03], 0.004), 0x8a8e90, [0, 0.07, -0.09], [0.5, 0, 0])

  const views: CameraSet = [
    new FieldCamera(38, [1.9, 1.65, 4.6], [-0.15, 0.8, -2.2], 0.6),
    new FieldCamera(36, [1.15, 0.8, 1.9], [0.15, 0.52, -0.5], 0.4),
    new FieldCamera(40, [0.15, 1.42, 2.4], [0.2, 1.3, -0.5], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  let still = true
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.05,
    saturation: 1,
    props: { emptySwing: swings.bounds },
    update({ time, cut, effectSeconds, effect }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      bench.moveTo(camera)
      swings.moveTo(camera)
      officer.person.visible = camera === 2
      officer.update(time, camera === 2)
      // 風もないのに、誰かが漕ぐように揺れ幅が増えていく
      const swinging = effect === 'emptySwing'
      swing.setAngle(swinging ? Math.sin(effectSeconds * 2.3) * 0.62 * smooth(0, 5, effectSeconds) : 0)
      refreshShadows(`${camera}`)
      if (swinging || !still) sun.shadow.needsUpdate = true
      still = !swinging
    },
    dispose() {},
  }
  return field
}

/** NRM-23・ANM-67: 迷い猫の飼い主の家。猫が出ていった窓・掲示板の貼り紙・飼い主への取材をつなぐ。左に写真の札が重なるので、見せたい物は右へ寄せる。 */
export function createCatSearch(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0xa8b2ba, 0.012)
  addSky(scene, 0x4c7cb4, 0x9cb8cc, 0.95).set({ day: 1 })
  scene.add(new HemisphereLight(0xc4d2e6, 0x7c7058, 1.9))
  addSun(scene, 0xffe4bc, 2.8, [-7, 8, 9], [1, 0.6, -1.6], 6.5)
  addMesh(scene, worldBox(60, 0.2, 40, 3.2), library.material('soil', 0xa89c7c), [0, -0.1, 0]).castShadow = false
  addMesh(scene, createGrassTufts(Array.from({ length: 70 }, (_, i): Vec3 => [-4 + ((i * 7.3) % 12), 0, -1.7 + ((i * 3.1) % 4.4)]), 16, 0.13, 450), new MeshStandardNodeMaterial({ color: 0x6c7a44, roughness: 0.9, side: DoubleSide }))
  const home = createCatHome(library)
  scene.add(home.object)

  // 掲示板のある、建物の入り口側。庭とは離して置く
  const corner = new Group()
  place(corner, createCatBoard(library), [9.35, 0, 6])
  addMesh(corner, worldBox(14, 0.04, 9, 1.5), library.material('paving', 0x9c988e), [10, 0.0, 6])
  addMesh(corner, worldBox(14, 6, 0.3, 2.4), library.material('plaster', 0xb0a894), [11.5, 3, 1.6])
  addMesh(corner, worldBox(1.6, 2.3, 0.1), new MeshStandardNodeMaterial({ color: 0x26302f, roughness: 0.14 }), [8.1, 1.15, 1.78])
  for (const x of [7.26, 8.1, 8.94]) addMesh(corner, worldBox(0.07, 2.36, 0.14), library.material('paintedMetal', 0x8e9496, 0.5), [x, 1.18, 1.8])
  addMesh(corner, worldBox(2.6, 0.16, 1.2, 1.5), library.material('concrete', 0x9a968c), [8.1, 2.6, 2.2])
  for (const [x, tint] of [[10.6, 0x8a2f2f], [11.2, 0x2f5a8a], [11.8, 0x5a6a50]] as const) place(corner, createBicycle(library, tint), [x, 0, 3.2], 1.4)
  for (const [x, h] of [[9.6, 0.7], [6.8, 0.85]] as const) place(corner, createPlanter(library, h), [x, 0, 2.6])
  mergeStatic(corner)
  scene.add(markDynamic(corner))

  const owner = addInterview(scene, library, 'catOwner', [1.62, 0, 0.35], -0.3, [1.76, 1.2, 0.86], 0x6a5a7a)
  // 猫のおもちゃと、替えの赤い首輪
  const toy = brush(0.7)
  toy(owner.held, new TorusGeometry(0.055, 0.007, 8, 40), 0xa82420, [0, 0.03, 0.05], [1.1, 0.2, 0])
  brush(0.3, 0.7)(owner.held, new SphereGeometry(0.013, 14, 10), 0xc0983c, [0.0, -0.005, 0.1])

  const views: CameraSet = [
    new FieldCamera(41, [-0.5, 1.5, 4], [0.32, 1.08, -2.4], 0.5),
    new FieldCamera(42, [8.45, 1.5, 8.7], [8.95, 1.38, 6], 0.4),
    new FieldCamera(41, [0.95, 1.42, 3], [1.1, 1.3, 0.3], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.05,
    saturation: 1,
    update({ time, cut }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      home.update(time)
      corner.visible = camera === 1
      owner.person.visible = camera === 2
      owner.update(time, camera === 2)
      refreshShadows(`${camera}`)
    },
    dispose() {},
  }
  return field
}

const [aimed, aimedEye] = [new Vector3(), new Vector3()]

/** カメラの画面の (x, y)（番組の座標。左上が原点）に見える、距離 distance の点。空の物を、映像ごとに同じ所へ置く。 */
function pointAt(camera: PerspectiveCamera, x: number, y: number, distance: number): Vector3 {
  aimedEye.setFromMatrixPosition(camera.matrixWorld)
  // 切り出し（FOOTAGE_FRAME）に左右されないよう、画角から直接求める
  const reach = Math.tan(MathUtils.degToRad(camera.fov / 2)) / 360
  aimed.set((x - 1280 * 0.33) * reach, -(y - 720 * 0.37) * reach, -1).applyQuaternion(camera.quaternion).normalize()
  return aimed.multiplyScalar(distance).add(aimedEye)
}

/** NWS-03・ANM-03 / 54: 街を見下ろす丘での、流星群の観察。見上げる人たちの全景・木立の上の空・見に来た人への取材をつなぐ。どの映像でも、月が見えている。 */
export function createStargazing(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x141a2a, 0.0036)
  const sky = addSky(scene, 0x03060f, 0x24304a, 0.45)
  const ambient = new HemisphereLight(0x5c72a8, 0x4a463c, 2.9)
  scene.add(ambient)
  const moonlight = new DirectionalLight(0x9cb4e4, 1.3)
  moonlight.position.set(30, 90, -60)
  scene.add(moonlight)
  scene.add(createLookout(library), createTownLights(420))
  place(scene, createMountains(46, 900, 42, 0x1c2436), [0, -30, -400])

  // 空を見に来た人たちと、広げた荷物。奥を向き、柵の手前に並ぶ
  const party = new Group()
  for (const [i, [x, z, turn]] of ([[-2.3, -1.3, 0.25], [-1.35, -1.7, 0.1], [1.5, -2.6, -0.2]] as const).entries()) {
    place(party, createDeckChair(library, [0x3c5a7a, 0x7a4a34, 0x4a6248][i], [0x8a3c38, null, 0x5a6a8c][i]), [x, lookoutLevel(x, z), z], turn)
  }
  place(party, createStarPicnic(library), [0, 0, -1.2], 0.2)
  place(party, createSkyCamera(library), [2.5, 0, -2.2], 0.5)
  for (const [x, z, turn, coat] of [[-0.55, -3.7, 3.4, 0x3a4a5c], [0.1, -3.9, 3.0, 0x6a3c34], [2.9, -4.4, 2.8, 0x4a4c50]] as const) {
    const person = createPedestrian(library, { coat, umbrella: false, detail: 40 })
    person.stand()
    mergeStatic(person.object)
    place(party, person.object, [x, lookoutLevel(x, z), z], turn)
  }
  mergeStatic(party)
  scene.add(markDynamic(party))
  for (const [x, z, h, seed] of [[-5.4, -6.2, 8.4, 21], [5.8, -7.4, 9, 22], [9.5, -9, 9.5, 23], [-9.4, -8.6, 9.6, 24]] as const) place(scene, createBareTree(library, seed, h), [x, lookoutLevel(x, z) - 0.05, z])

  const lantern = new PointLight(0xff5a38, 6, 9, 1.5)
  lantern.position.set(0.1, 0.5, -1.1)
  scene.add(lantern)
  const key = createSpot(scene, 0xffe2bc, 0, [-1.4, 2.6, 4.4], [0.9, 1.3, 1.2], 0.5, 12)
  const visitor = addInterview(scene, library, 'stargazer', [0.92, 0, 1.2], -0.24, [1.08, 1.2, 1.7], 0x2c4a6c)
  const cup = brush(0.3, 0.5)
  cup(visitor.held, new CylinderGeometry(0.034, 0.028, 0.075, 24), 0x7c8890, [0, 0.03, 0.03])

  const views: CameraSet = [
    new FieldCamera(50, [0.5, 1.55, 4.4], [0, 2.5, -8.8], 0.6),
    new FieldCamera(56, [0, 1.3, 2], [-0.6, 5.9, -7.4], 0.5),
    new FieldCamera(41, [0.05, 1.36, 4.1], [0.25, 1.68, 1], 0.7),
  ]
  /** 月と、隕石の落ち始め・落ちる先が見える所（番組の座標） */
  const [moons, falls] = [[[655, 165], [250, 200], [255, 185]], [[470, 392], [470, 470], [330, 372]]] as const
  const moon = createMoon(27)
  const meteor = createMeteor()
  meteor.object.scale.setScalar(44)
  const stars = createShootingStars(4)
  scene.add(moon.object, meteor.object, stars.object)
  // 空の物が手ブレで揺れないよう、動かさないカメラの向きから置く
  const stills = views.map((view) => {
    view.update(0, 0)
    const still = view.camera.clone()
    still.updateMatrixWorld()
    return still
  })
  const moonBounds = new Box3()
  const blaze = new DirectionalLight(0xff8038, 0)
  blaze.position.set(-40, 120, -40)
  scene.add(blaze)

  const fog = scene.fog
  const [fogNight, fogFire, skyNight, skyFire] = [0x141a2a, 0x6b2a14, 0x5c72a8, 0xc06038].map((tone) => new Color(tone))
  const [from, to] = [new Vector3(), new Vector3()]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.3,
    saturation: 1,
    props: { moonFace: moonBounds },
    update({ time, cut, effectSeconds: t, effect }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      party.visible = camera !== 1
      visitor.person.visible = camera === 2
      visitor.update(time, camera === 2)
      key.intensity = camera === 2 ? 26 : 0

      const still = stills[camera]
      moon.object.position.copy(pointAt(still, moons[camera][0], moons[camera][1], 590))
      moon.object.lookAt(still.position)
      moon.setCorrupted(effect === 'moonFace')
      moon.update(effect === 'moonFace' ? t : null)
      if (effect === 'moonFace') track(moonBounds, moon.target)
      stars.update(time, (x, y) => pointAt(still, x, y, 420).clone(), still.position)

      const { meteorSeconds } = ANOMALY_TIMING
      const fall = effect === 'meteor' ? MathUtils.clamp(t / meteorSeconds, 0, 1) : null
      meteor.setProgress(fall)
      if (fall !== null) {
        const [x, y] = falls[camera]
        from.copy(pointAt(still, x + 30, -210, 300))
        to.copy(pointAt(still, x, y, 300))
        meteor.object.position.lerpVectors(from, to, fall ** 1.35)
      }

      const fire = fall === null ? 0 : fall ** 1.6 * 0.9
      const burst = fall === null ? 0 : smooth(meteorSeconds - 0.12, meteorSeconds, t)
      sky.set({ stars: 1, blaze: fire })
      blaze.intensity = fire * 3.2
      ambient.color.lerpColors(skyNight, skyFire, fire * 0.7)
      if (fog instanceof FogExp2) fog.color.lerpColors(fogNight, fogFire, fire * 0.8)
      field.exposure = [1.35, 1.35, 1.25][camera] + burst * 60
      refreshShadows(`${camera}`)
    },
    dispose() {},
  }
  return field
}

/** 記念式典の会場。舞台の床の高さと、展示の並ぶロビーの位置（X） */
const JUBILEE = { stage: 0.8, lobby: 24 } as const

/** NRM-38・ANM-52: 市制70年の記念式典。舞台の全景・昔の写真の展示・市長への取材をつなぐ。どの映像にも、人口の表示板が立っている。 */
export function createJubileeScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x1c1814, 0.004)
  const ambient = new HemisphereLight(0xdcd8d0, 0x6c4c38, 1.5)
  scene.add(ambient)
  const { stage, lobby } = JUBILEE
  const [hall, gallery] = [new Group(), new Group()]

  // ホール: 客席と舞台
  addMesh(hall, worldBox(16, 0.1, 16, 1.4), library.material('carpet', 0x6c3c38), [0, -0.05, 0])
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) place(hall, createChairRow(6), [s * 2.3, 0, 1.7 - i * 1.05])
  addMesh(hall, worldBox(15, stage, 4.6, 1.2), library.material('wood', 0x9a6c44), [0, stage / 2, -7])
  addMesh(hall, worldBox(15, 0.06, 0.08), library.material('wood', 0x5c3a24), [0, stage, -4.68])
  for (let i = 0; i < 3; i++) addMesh(hall, worldBox(1.6, 0.27 * (3 - i), 0.3, 1), library.material('wood', 0x8a5f3c), [4.4, 0.135 * (3 - i), -4.52 + i * 0.3])
  place(hall, createStageBackdrop(library, 12), [0, stage, -9])
  place(hall, createGoldScreen(6), [0.7, stage, -8.3])
  place(hall, createLectern(library), [0.7, stage, -6.9])
  for (const [x, seed] of [[-0.9, 481], [2.5, 482]] as const) place(hall, createStageFlowers(library, seed), [x, stage, -7.7])
  for (const s of [-1, 1]) {
    addMesh(hall, worldBox(0.3, 6, 16, 2), library.material('wood', 0x8a6242), [s * 7.6, 3, 0])
    addMesh(hall, worldBox(1.8, 6, 0.3, 2), library.material('wood', 0x7a5438), [s * 6.8, 3, -4.9])
  }
  addMesh(hall, worldBox(16, 1.3, 0.3, 2), library.material('wood', 0x7a5438), [0, 5.35, -4.9])
  addMesh(hall, worldBox(16, 0.1, 16, 2.4), library.material('interior', 0x5c5450), [0, 6, 0]).castShadow = false

  // ロビー: 昔の写真の展示
  addMesh(gallery, worldBox(12, 0.1, 9, 1.2), library.material('interior', 0x8c867a, 0.2), [lobby, -0.05, 1])
  place(gallery, createPhotoWall(library), [lobby, 0, -1.4])
  addMesh(gallery, worldBox(14, 3.4, 0.1, 2.4), library.material('interior', 0x8a847a), [lobby, 1.7, -1.9])
  place(gallery, createPottedPlant(library, createRandom(483)), [lobby + 3.6, 0, -0.9])
  const post = brush(0.3, 0.7)
  for (const x of [-2.6, -0.8, 1, 2.8]) {
    post(gallery, new CylinderGeometry(0.018, 0.018, 0.86, 14), 0xa8894c, [lobby + x, 0.43, -0.5])
    post(gallery, new CylinderGeometry(0.13, 0.15, 0.03, 28), 0xa8894c, [lobby + x, 0.015, -0.5])
    post(gallery, new SphereGeometry(0.03, 16, 10), 0xa8894c, [lobby + x, 0.88, -0.5])
    if (x < 2) addCable(gallery, [lobby + x, 0.8, -0.5], [lobby + x + 1.8, 0.8, -0.5], 0.16, 0.014, library.material('cloth', 0x7a1c22))
  }
  for (const set of [hall, gallery]) {
    mergeStatic(set)
    scene.add(markDynamic(set))
  }

  const board = createPopulationBoard(library)
  const boards = addRoving(scene, board, [
    { at: [-2.5, stage, -6.3], turn: 0.16, scale: 1.25 },
    { at: [lobby - 0.35, 0, 0.1], turn: 0.1, scale: 0.86 },
    { at: [-0.62, stage, -7.1], turn: 0.22, scale: 1 },
  ])
  const mayor = addInterview(scene, library, 'mayor', [0.95, stage, -5.7], -0.24, [1.12, stage + 1.2, -5.2], 0x2a3448)
  // 胸に着けた、紅白のリボンの花
  const ribbon = brush(0.7)
  for (let i = 0; i < 12; i++) ribbon(mayor.person, new SphereGeometry(0.014, 8, 5).scale(1, 1, 0.4), i % 2 ? 0xa82428 : 0xb4aea2, [0.105 + Math.cos(i * 0.524) * 0.026, 1.3 + Math.sin(i * 0.524) * 0.026, 0.135])
  for (const [k, tone] of [0xa82428, 0xb4aea2].entries()) ribbon(mayor.person, worldBox(0.02, 0.085, 0.003), tone, [0.096 + k * 0.02, 1.24, 0.137], [0.05, 0, k * 0.16 - 0.08])

  const key = createSpot(scene, 0xffecd0, 0, [0, 5, 0], [0, 1, -7], 0.8, 24)
  const views: CameraSet = [
    new FieldCamera(41, [1.7, 2.1, 4.6], [-0.25, 2.3, -7], 0.6),
    new FieldCamera(42, [lobby - 0.2, 1.5, 3.5], [lobby + 0.1, 1.42, -1.2], 0.5),
    new FieldCamera(41, [0.05, stage + 1.42, -2.75], [0.24, stage + 1.36, -5.8], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.05,
    saturation: 1,
    props: { populationOne: boards.bounds },
    update({ time, cut, effect }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      hall.visible = camera !== 1
      gallery.visible = camera === 1
      boards.moveTo(camera)
      board.setCorrupted(effect === 'populationOne')
      mayor.person.visible = camera === 2
      mayor.update(time, camera === 2)
      if (camera === 0) aimLamp(key, [-1.5, 5.6, -1], [-0.4, 1.4, -7.4])
      else if (camera === 1) aimLamp(key, [lobby - 0.6, 3.1, 3], [lobby, 1.3, -1.2])
      else aimLamp(key, [-1, stage + 2.7, -2.6], [0.4, stage + 1.1, -6.4])
      key.intensity = [150, 50, 44][camera]
      ambient.intensity = [1.9, 1.5, 1.6][camera]
      refreshShadows(`${camera}`)
    },
    dispose() {},
  }
  return field
}

// ---- 異変の起きないニュース（LIGHT_NEWS）の現場 ----

/** 映像ごとの場所を、1つずつまとめて、映す所だけを見せられるようにする。灯は、場所の外に置く。 */
function addSets(scene: Scene, sets: readonly [Group, Group, Group]): (camera: CameraIndex) => void {
  for (const set of sets) {
    mergeStatic(set)
    scene.add(markDynamic(set))
  }
  return (camera) => {
    for (const [i, set] of sets.entries()) set.visible = i === camera
  }
}

/** DMY-01: 人気キャラクターの期間限定の店。大きなくまの前の行列・売り切れた棚・会計の台をつなぐ。 */
export function createPopupStoreScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x2c2422, 0.004)
  scene.add(new HemisphereLight(0xf0e4dc, 0x7c5c58, 1.7))
  const addBear = createPlushBears()
  const [hall, shelves, checkout] = [new Group(), new Group(), new Group()]
  const wall = library.material('interior', 0xa88c88)
  for (const [i, set] of [hall, shelves, checkout].entries()) {
    addMesh(set, worldBox(9, 0.1, 9, 1.2), library.material('interior', 0xa09890, 0.2), [0, -0.05, 0.6])
    addMesh(set, worldBox(9, 3.3, 0.1, 2.4), wall, [0, 1.65, i === 0 ? -3.1 : -0.9])
    addMesh(set, worldBox(9, 0.1, 9, 2.4), library.material('interior', 0x9c9894), [0, 3.25, 0.6]).castShadow = false
    for (const s of [-1, 1]) addMesh(set, worldBox(0.1, 3.3, 9, 2.4), wall, [s * 4.4, 1.65, 0.6])
    for (const x of [-1.9, 1.1]) for (const z of [-1.2, 1.4]) place(set, createCeilingPanel(library, 1.2), [x, 3.18, z])
  }
  place(hall, createBearStage(library, addBear), [-0.7, 0, -3.04])
  // 会計を待つ列と、列を区切る帯
  hall.add(createBystanders(library, [[1.05, -1.7, 2.9, 0x5a6a80], [1.2, -0.8, 3.3, 0x8a5a4c], [1.62, -0.74, 3.0, 0x4c5c50], [1.35, 0.2, 3.1, 0x6a4a6a], [1.6, 1.1, 3.25, 0x44484e], [-2.7, -0.5, 2.6, 0x8a7a5c]]))
  const post = brush(0.34, 0.6)
  for (const z of [-1.9, -0.5, 0.9]) {
    post(hall, new CylinderGeometry(0.02, 0.02, 0.9, 12), 0x8c9092, [0.62, 0.45, z])
    post(hall, new CylinderGeometry(0.14, 0.16, 0.03, 28), 0x55595c, [0.62, 0.015, z])
    if (z < 0.8) addMesh(hall, worldBox(0.006, 0.05, 1.4), library.material('cloth', 0x8c2c44), [0.62, 0.84, z + 0.7])
  }
  place(shelves, createSoldOutShelf(library, addBear), [0, 0, -0.5])
  const side = createSoldOutShelf(library, addBear)
  place(shelves, side, [-2.36, 0, -0.42], 0.2)
  place(checkout, createCheckout(library), [0, 0, 0])
  // 奥の棚に積んだ、箱と紙袋の束
  const matte = brush(0.85)
  for (const y of [1.35, 1.8, 2.25]) {
    addMesh(checkout, roundedBox([3.4, 0.03, 0.34], 0.006, 0.9), library.material('wood', 0xb8946a), [-0.2, y, -0.68])
    for (let i = 0; i < 9; i++) matte(checkout, roundedBox([0.28, 0.2 + ((i * 5) % 3) * 0.05, 0.22], 0.008), [0xa89a80, 0x9c3a50, 0xb0a494, 0xa8717c][(i * 3 + Math.round(y * 10)) % 4], [-1.7 + i * 0.36, y + 0.12 + ((i * 5) % 3) * 0.025, -0.68])
  }
  checkout.add(createBystanders(library, [[0.98, 0.95, 3.0, 0x5a6a80]]))
  const show = addSets(scene, [hall, shelves, checkout])
  const key = createSpot(scene, 0xfff0de, 40, [0, 3, 3], [0, 1, -2], 0.8, 14)
  const views: CameraSet = [
    new FieldCamera(46, [1.4, 1.62, 4.5], [-0.7, 1.5, -2.6], 0.6),
    new FieldCamera(38, [0.55, 1.35, 2.5], [-0.2, 1.05, -0.5], 0.5),
    new FieldCamera(38, [-0.75, 1.62, 2.5], [-0.35, 1.18, 0], 0.5),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1,
    saturation: 1,
    update({ time, cut }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      show(camera)
      if (camera === 0) aimLamp(key, [-2, 3.1, 3], [-0.6, 0.9, -2.2])
      else aimLamp(key, [-1.4, 3, 2.8], [0, 0.9, -0.3])
      key.intensity = [52, 30, 30][camera]
      refreshShadows(`${camera}`)
    },
    dispose() {},
  }
  return field
}

/** DMY-02: 商店街の鮮魚店。店先の全景・氷に並んだ切り身・店主への取材をつなぐ。 */
export function createFishShopScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x98a4b0, 0.006)
  addSky(scene, 0x2f74c4, 0x86b4dc, 0.9).set({ day: 1 })
  scene.add(new HemisphereLight(0xc4d4ec, 0x7a6a58, 1.5))
  addSun(scene, 0xffe8c8, 2.6, [-5, 9, 10], [0, 0.8, 0], 7)
  addMesh(scene, worldBox(40, 0.1, 24, 1.8), library.material('paving', 0x9c9890), [0, -0.05, 6]).castShadow = false
  place(scene, createFishShop(library), [0, 0, 0])
  // 2階と、両隣の店
  addMesh(scene, worldBox(6.4, 3, 4, 2.6), library.material('plaster', 0xa8a294), [0, 5.2, -2.1])
  for (const x of [-1.5, 1.5]) addMesh(scene, worldBox(1.4, 1.1, 0.06), library.material('paintedMetal', 0x4c5458, 0.4), [x, 5.2, -0.08])
  for (const [x, name, sign, seed] of [[-6.4, '山田屋 乾物', '#4a3420', 751], [6.5, 'ふじ洋品店', '#2c4a3c', 752]] as const) place(scene, createShop(library, { width: 6, name, sign, lit: false, seed }), [x, 0, 0], -Math.PI / 2)
  scene.add(createBystanders(library, [[1.75, 1.75, 3.3, 0x6a5a6c], [2.4, 1.9, 2.8, 0x4c5c6c]]))
  const shoppers = scene.children[scene.children.length - 1]
  markDynamic(shoppers)
  const bulb = new PointLight(0xffc888, 15, 9, 1.5)
  bulb.position.set(-0.3, 2, -0.9)
  scene.add(bulb)
  const dealer = addInterview(scene, library, 'fishDealer', [0.92, 0, 1.5], 0.38, [1.34, 1.2, 1.76], 0x2c4a6c)

  const views: CameraSet = [
    new FieldCamera(44, [2.6, 1.62, 7.2], [-0.2, 1.85, 0], 0.6),
    new FieldCamera(36, [-0.35, 1.62, 2.7], [-0.85, 0.72, 0.2], 0.45),
    new FieldCamera(38, [2.3, 1.46, 4], [-0.35, 1.42, 1.3], 0.7),
  ]
  // 話を聞く間だけ、カメラの側から顔を起こす
  const fill = createSpot(scene, 0xfff0e0, 0, [2.6, 2.2, 4.4], [0.92, 1.5, 1.5], 0.3, 8)
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.95,
    saturation: 1,
    update({ time, cut }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      shoppers.visible = camera === 0
      dealer.person.visible = camera === 2
      fill.intensity = camera === 2 ? 26 : 0
      dealer.update(time, camera === 2)
      refreshShadows(`${camera}`)
    },
    dispose() {},
  }
  return field
}

/** DMY-04: 人気歌手の年末のライブ。客席の後ろからの全景・歌手の後ろから見た客席・客席の横から見た舞台をつなぐ。 */
export function createLiveHouseScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x07060d, 0.014)
  scene.add(new HemisphereLight(0x6a5ca8, 0x3a2030, 0.55))
  const { stage, edge } = LIVE
  const set = createLiveStage(library)
  scene.add(set.object)
  addMesh(scene, worldBox(50, 0.1, 50, 2), library.material('concrete', 0x2c2a32), [0, -0.05, 6]).castShadow = false
  const random = createRandom(605)
  const places: Vec3[] = []
  for (let row = 0; row < 24; row++) for (let i = 0; i < 38; i++) {
    const [x, z] = [(i - 18.5) * 0.68 + (row % 2) * 0.3 + (random() - 0.5) * 0.2, edge + 1.9 + row * 0.86 + (random() - 0.5) * 0.2]
    // 花道の周りは空ける
    if (Math.abs(x) < 1.6 && z < edge + 5.7) continue
    // 後ろの席ほど高い
    places.push([x, Math.max(0, z - 5) * 0.16, z])
  }
  const crowd = createLiveCrowd(places, 606)
  scene.add(crowd.object)
  const singer = createSinger()
  singer.object.position.set(0, stage, edge + 3.9)
  scene.add(singer.object)
  const spot = createSpot(scene, 0xf0e0ff, 260, [-1.5, 9.4, edge - 1.5], [0, stage + 1.1, edge + 3.9], 0.24, 24)
  const wash = new PointLight(0xc85cff, 60, 22, 1.5)
  wash.position.set(0, 6, edge - 3)
  scene.add(wash)

  const views: CameraSet = [
    new FieldCamera(38, [-1.2, 5.4, 15.4], [0.3, 4.3, edge - 4], 0.6),
    new FieldCamera(42, [1.15, stage + 1.75, edge + 1.35], [0.1, stage + 1.35, edge + 5.5], 0.7),
    new FieldCamera(34, [-7.2, 2.9, 1.7], [-0.4, stage + 1.25, edge + 2.6], 0.8),
  ]
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.15,
    saturation: 1,
    update({ time, cut }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      set.update(time)
      crowd.update(time)
      singer.update(time)
      spot.intensity = cut.camera === 1 ? 420 : 260
    },
    dispose() {},
  }
  freezeShadows(scene)
  return field
}

/** DMY-05: 迷子を交番へ送り届けた俳優の表彰。駅前の交番・表彰の会場の机・俳優への取材をつなぐ。 */
export function createPoliceBoxScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x98a4b0, 0.005)
  const ambient = new HemisphereLight(0xc4d4ec, 0x7a6c5c, 1.6)
  scene.add(ambient)
  const [square, hall] = [new Group(), new Group()]
  const heaven = markDynamic(new Group())
  addSky(heaven, 0x2f74c4, 0x86b4dc, 0.9).set({ day: 1 })
  square.add(heaven)
  addMesh(square, worldBox(70, 0.1, 40, 1.8), library.material('paving', 0xa09c94), [0, -0.05, -4]).castShadow = false
  place(square, createPoliceBox(library), [0, 0, 0])
  // 駅前のビルと並木
  const facades = [createFacade(761, '#8a8478', 0, false), createFacade(762, '#6c7680', 0, true)].map((facade) => new MeshStandardNodeMaterial({ ...facade, emissive: 0x000000 }))
  for (const [i, [x, z, w, h]] of ([[-15, -20, 14, 20], [0, -26, 13, 26], [14, -19, 12, 17], [-29, -28, 14, 28], [28, -30, 16, 30]] as const).entries()) addMesh(square, worldBox(w, h, 10, 26), facades[i % 2], [x, h / 2, z])
  for (const [x, z, seed] of [[-5.4, -4.2, 763], [5.8, -5, 764], [9.6, -7, 765]] as const) place(square, createBareTree(library, seed, 6), [x, 0, z])
  const patrol = createBicycle(library, 0xa8acae)
  place(square, patrol, [2.75, 0, 0.5], 1.25)
  const curb = library.material('concrete', 0x94908a)
  addMesh(square, worldBox(26, 0.14, 0.2, 1.2), curb, [0, 0.05, 3.1])

  // 警察署の一室
  const room = 30
  addMesh(hall, worldBox(9, 0.1, 8, 1.4), library.material('carpet', 0x5c6470), [room, -0.05, 0.6])
  addMesh(hall, worldBox(9, 3, 0.1, 2.4), library.material('interior', 0xa49e90), [room, 1.5, -1.9])
  for (const s of [-1, 1]) addMesh(hall, worldBox(0.1, 3, 8, 2.4), library.material('interior', 0xa49e90), [room + s * 4, 1.5, 0.6])
  addMesh(hall, worldBox(9, 0.1, 8, 2.4), library.material('interior', 0x9c9a94), [room, 3, 0.6]).castShadow = false
  for (const x of [-1.8, 1.2]) for (const z of [-0.6, 1.8]) place(hall, createCeilingPanel(library, 1.2), [room + x, 2.93, z])
  place(hall, createGoldScreen(4), [room + 0.5, 0, -1.35])
  place(hall, createStationFlag(), [room - 2.1, 2.5, -1.8])
  place(hall, createAwardTable(library), [room - 1.2, 0, -0.55])
  place(hall, createPottedPlant(library, createRandom(766)), [room + 2.7, 0, -1.2])
  mergeStatic(square)
  mergeStatic(hall)
  scene.add(markDynamic(square), markDynamic(hall))

  const actor = addInterview(scene, library, 'actor', [room + 0.9, 0, 0.45], -0.2, [room + 1.08, 1.2, 0.98], 0x24304a)
  const award = createAwardFrame(library)
  mergeStatic(award)
  award.position.set(0, 0.13, 0.04)
  award.rotation.x = -0.24
  actor.held.add(award)

  const sun = addSun(scene, 0xffecd0, 2.8, [7, 10, 9], [0, 0.8, 0], 8)
  const key = createSpot(scene, 0xfff0dc, 0, [room - 0.6, 2.8, 3], [room, 1, -0.4], 0.8, 12)
  const views: CameraSet = [
    new FieldCamera(42, [2.7, 1.6, 7], [-0.2, 1.75, 0], 0.6),
    new FieldCamera(36, [room - 0.3, 1.52, 2.3], [room - 1.05, 1.08, -0.55], 0.45),
    new FieldCamera(38, [room + 0.02, 1.42, 3.05], [room + 0.24, 1.4, 0.25], 0.7),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.95,
    saturation: 1,
    update({ time, cut }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      square.visible = camera === 0
      hall.visible = camera !== 0
      actor.person.visible = camera === 2
      actor.update(time, camera === 2)
      sun.intensity = camera === 0 ? 3.6 : 0
      key.intensity = camera === 0 ? 0 : 26
      ambient.intensity = camera === 0 ? 2.4 : 1.5
      refreshShadows(`${camera}`)
    },
    dispose() {},
  }
  return field
}

/** DMY-06: 行列のできるパン店。店の前の行列・新作の並ぶ棚・奥の窯をつなぐ。 */
export function createBakeryScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x98a4b0, 0.006)
  const ambient = new HemisphereLight(0xc4d0e4, 0x7c6450, 1.5)
  scene.add(ambient)
  const [street, shop, kitchen] = [new Group(), new Group(), new Group()]
  const heaven = markDynamic(new Group())
  addSky(heaven, 0x2f74c4, 0x9cbcd8, 0.9).set({ day: 1 })
  street.add(heaven)
  addMesh(street, worldBox(40, 0.1, 24, 1.8), library.material('paving', 0xa09a90), [0, -0.05, 6]).castShadow = false
  place(street, createBakeryFront(library), [0, 0, 0])
  for (const [x, name, sign, seed] of [[-5.9, '喫茶 すずらん', '#3c2c24', 771], [5.9, '高橋時計眼鏡', '#24405c', 772]] as const) place(street, createShop(library, { width: 6, name, sign, lit: false, seed }), [x, 0, -0.1], -Math.PI / 2)
  street.add(createBystanders(library, [[1.42, 0.75, 3.1, 0x6a5a6c], [1.72, 1.45, -2.7, 0x4c5c6c], [2.35, 1.6, -1.9, 0x7a5444], [2.95, 1.5, -1.6, 0x4a5a48], [3.62, 1.62, -1.7, 0x5a4c60], [4.2, 1.5, -1.5, 0x46505c]]))

  const bread = createBread(library)
  for (const [set, tone] of [[shop, 0xb4946c], [kitchen, 0x9c9e98]] as const) {
    addMesh(set, worldBox(9, 0.1, 8, 1.2), set === shop ? library.material('wood', 0x8c6444) : library.material('concrete', 0x7c7c78, 0.1), [0, -0.05, 1])
    addMesh(set, worldBox(9, 3, 0.1, 2.4), library.material(set === shop ? 'brick' : 'interior', tone), [0, 1.5, -1.3])
    for (const s of [-1, 1]) addMesh(set, worldBox(0.1, 3, 8, 2.4), library.material('interior', tone), [s * 3.6, 1.5, 1])
    addMesh(set, worldBox(9, 0.1, 8, 2.4), library.material('interior', 0xa09a8c), [0, 3, 1]).castShadow = false
  }
  place(shop, createBreadShelf(library, bread), [0, 0, -0.2])
  place(kitchen, createBakeryOven(library, bread), [0, 0, -0.05])
  // 窯をのぞく職人の後ろ姿
  const baker = createPedestrian(library, { coat: 0xa8a498, umbrella: false, detail: 48 })
  baker.stand()
  const white = brush(0.9)
  white(baker.object, turned([[0.118, 0], [0.126, 0], [0.128, 0.09], [0.09, 0.125], [0, 0.13]], 32), 0xb0aca0, [0, 1.68, -0.005])
  place(kitchen, baker.object, [-0.95, 0, 0.62], 2.85)
  const show = addSets(scene, [street, shop, kitchen])
  const sun = addSun(scene, 0xffe4bc, 2.8, [7, 9, 10], [0, 1, 0], 8)
  const key = createSpot(scene, 0xffe0b4, 0, [-1.2, 2.8, 2.8], [0, 0.9, 0], 0.8, 12)
  const heat = new PointLight(0xff7a30, 0, 5, 1.6)
  heat.position.set(-0.2, 1.1, 0.75)
  scene.add(heat)
  // 日陰になる店先を、軒の下から起こす
  const porch = new PointLight(0xffe0bc, 0, 9, 1.4)
  porch.position.set(1.4, 2.1, 3.2)
  scene.add(porch)
  const views: CameraSet = [
    new FieldCamera(44, [4.7, 1.62, 6.6], [0.1, 2, 0], 0.6),
    new FieldCamera(38, [0.75, 1.72, 2.35], [-0.12, 1.12, -0.1], 0.5),
    new FieldCamera(40, [0.9, 1.55, 3.9], [0.1, 1.22, 0], 0.6),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.95,
    saturation: 1,
    update({ time, cut }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      show(camera)
      sun.intensity = camera === 0 ? 3.6 : 0
      porch.intensity = camera === 0 ? 14 : 0
      key.intensity = [0, 26, 24][camera]
      heat.intensity = camera === 2 ? 6 + Math.sin(time * 3.1) * 0.4 : 0
      ambient.intensity = [2.3, 1.2, 1.15][camera]
      refreshShadows(`${camera}`)
    },
    dispose() {},
  }
  return field
}

/** DMY-08: 夕方の広場で開かれた、ラーメンの祭り。店の並ぶ会場・湯気の立つ大鍋・台に並んだ丼をつなぐ。 */
export function createRamenFair(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x4c4a60, 0.01)
  const ambient = new HemisphereLight(0x98a0c8, 0x6a5040, 1.3)
  scene.add(ambient)
  const [plaza, station, counter] = [new Group(), new Group(), new Group()]
  const heaven = markDynamic(new Group())
  addSky(heaven, 0x1c2a50, 0xc07c60, 0.8)
  plaza.add(heaven)
  addMesh(plaza, worldBox(70, 0.1, 60, 1.8), library.material('paving', 0x94908a), [0, -0.05, -10]).castShadow = false
  const stalls = [
    ['札幌 みそラーメン', '濃厚みそ', '#7a2a18'], ['喜多方 しょうゆ', '昔ながらの味', '#24344c'], ['博多 とんこつ', '細めん 硬さ自由', '#6c1c1c'],
    ['函館 塩ラーメン', '澄んだ塩味', '#24504c'], ['尾道 しょうゆ', '背あぶ入り', '#5a3c18'], ['熊本 とんこつ', '焦がしにんにく', '#3c2c4c'],
  ] as const
  for (const [i, [title, soup, tint]] of stalls.entries()) {
    const back = i < 4
    place(plaza, createRamenStall(library, { title, soup, tint, seed: 780 + i }), back ? [-6.3 + i * 4, 0, -5.4] : [-7.6 + (i - 4) * 0.3, 0, -1.4 + (i - 4) * 4], back ? 0 : Math.PI / 2 - 0.1)
  }
  const party: [number, number, number, number][] = []
  const random = createRandom(790)
  const coats = [0x4c5c6c, 0x7a5444, 0x4a5a48, 0x6a5a6c, 0x3c4048, 0x8a7a5c, 0x5a3c44]
  for (let i = 0; i < 15; i++) {
    const lane = i % 3
    party.push([-2.5 + lane * 4 + (random() - 0.5) * 0.5, -4.3 + Math.floor(i / 3) * 0.86 + random() * 0.3, Math.PI + (random() - 0.5) * 0.7, coats[i % coats.length]])
  }
  plaza.add(createBystanders(library, party))
  // 会場の入口に渡した、横断幕
  addMesh(plaza, sheet(40, 3, [1, 1], 1, (u, v) => [(u - 0.5) * 7.4 - 0.9, 3.75 + v * 0.84 - 0.16 * Math.sin(u * Math.PI), -3.2 + 0.03 * Math.sin(u * 26)]), new MeshStandardNodeMaterial({ map: createLettering([7.4, 0.84], '#7a1c18', '#b8b09a', ['ご当地ラーメン祭り']), roughness: 0.85, side: DoubleSide }))
  for (const x of [-4.65, 2.85]) addMesh(plaza, new CylinderGeometry(0.045, 0.05, 4.8, 12), library.material('paintedMetal', 0x8a8e90, 0.5), [x, 2.4, -3.2])
  const facades = [createFacade(791, '#5a5650', 0.36, false), createFacade(792, '#4c5662', 0.42, true)].map((facade) => new MeshStandardNodeMaterial({ ...facade, emissive: 0xffffff, emissiveIntensity: 1.2 }))
  for (const [i, [x, z, w, h]] of ([[-17, -34, 14, 20], [-2, -40, 15, 28], [14, -36, 13, 22], [30, -44, 16, 32], [-34, -42, 16, 30]] as const).entries()) addMesh(plaza, worldBox(w, h, 10, 26), facades[i % 2], [x, h / 2, z])

  // 店の中: 麺をゆでる台と、奥の幕
  for (const set of [station, counter]) {
    addMesh(set, worldBox(8, 0.1, 6, 1.6), library.material('paving', 0x7c7872), [0, -0.05, 0.6])
    addMesh(set, sheet(50, 4, [6, 2.8], 1.2, (u, v) => [(u - 0.5) * 6, v * 2.8, -1.25 + 0.03 * Math.sin(u * 60)]), library.material('canvas', 0x7a3428))
  }
  place(station, createNoodleStation(library), [0, 0, 0])
  const steam = createSmoke([1.15, 1.35], 4, 0xb4b2aa, 0.5)
  steam.position.set(-0.35, 1.16, 0)
  station.add(steam)
  // 仕上がった丼を並べた台
  addMesh(counter, roundedBox([4.4, 0.05, 0.8], 0.012, 0.9), library.material('wood', 0xa07c54), [0, 0.88, 0])
  addMesh(counter, worldBox(4.3, 0.84, 0.7, 1), library.material('wood', 0x5a3c28), [0, 0.42, 0])
  const serve = createRamenBowls()
  for (let i = 0; i < 5; i++) {
    const bowl = serve()
    bowl.position.set(-1.05 + i * 0.44, 0.905, 0.12 - (i % 2) * 0.05)
    bowl.rotation.y = 0.5 + i * 0.35
    counter.add(bowl)
  }
  const matte = brush(0.8)
  matte(counter, turned([[0, 0], [0.05, 0], [0.055, 0.12], [0.048, 0.12], [0.044, 0.01], [0, 0.01]], 24), 0x6a2018, [1.22, 0.905, -0.1])
  for (let i = 0; i < 12; i++) matte(counter, new CylinderGeometry(0.0035, 0.0045, 0.22, 6), 0xa88a5c, [1.22 + Math.sin(i * 2.4) * 0.028, 1.02, -0.1 + Math.cos(i * 2.4) * 0.028], [Math.cos(i * 2.4) * 0.16, 0, -Math.sin(i * 2.4) * 0.16])
  const veil = createSmoke([2.4, 0.7], 2, 0xb4b2aa, 0.34)
  veil.position.set(-0.2, 1.02, -0.1)
  counter.add(veil)
  const show = addSets(scene, [plaza, station, counter])

  const lanterns = createLanterns(library, Array.from({ length: 18 }, (_, i) => ({ at: [-7.4 + (i % 9) * 1.7, 3.3 - Math.sin(((i % 9) / 8) * Math.PI) * 0.3, i < 9 ? -4.4 : -1.2] as Vec3, turn: i * 1.3, label: i, phase: i * 0.9 })), ['らーめん', '歓迎', '祭'])
  scene.add(lanterns.object)
  const key = createSpot(scene, 0xffd8a8, 60, [0, 5, 2], [-1, 1, -4], 0.8, 22)
  const glowing = new PointLight(0xffb468, 24, 12, 1.5)
  glowing.position.set(-1.5, 2.6, -3.6)
  scene.add(glowing)
  const views: CameraSet = [
    new FieldCamera(46, [1, 2.05, 5.4], [-1, 2.25, -5], 0.6),
    new FieldCamera(38, [0.45, 1.85, 2.1], [-0.25, 1.24, -0.1], 0.5),
    new FieldCamera(36, [-1.75, 1.55, 1.35], [-0.72, 0.97, 0.05], 0.5),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.05,
    saturation: 1,
    update({ time, cut }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      show(camera)
      lanterns.object.visible = camera === 0
      lanterns.sway(time * 0.7)
      if (camera === 0) aimLamp(key, [2.5, 6, 3.5], [-1, 0.9, -4.6])
      else aimLamp(key, [-1.3, 2.7, 2.2], [0, 0.95, 0])
      key.intensity = [90, 24, 24][camera]
      glowing.intensity = camera === 0 ? 24 : 0
      ambient.intensity = [1.35, 1.1, 1.1][camera]
      refreshShadows(`${camera}`)
    },
    dispose() {},
  }
  return field
}

/** NRM-39・ANM-87: コンビニに車が突っ込んだ事故。店の前の引き・倒れた棚と車の鼻先・割れた窓と車の脇をつなぐ。人は映さない。 */
export function createCrashedStoreScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0xaab8c6, 0.006)
  addSky(scene, 0x2f74c4, 0x9cbcd8, 0.9).set({ day: 1 })
  const ambient = new HemisphereLight(0xc4d2e8, 0x82786a, 2.3)
  scene.add(ambient)
  addSun(scene, 0xffe8c8, 4.2, [-8, 11, 9], [0, 0.6, 0.5], 9)
  scene.add(createConvenienceStore(library))

  // 店の前の駐車場と、通りを挟んだ家並み。店の中からの映像に映る
  addMesh(scene, worldBox(60, 0.1, 33, 2.4), library.material('asphalt', 0xa2a09c), [0, -0.07, -3.5]).castShadow = false
  addMesh(scene, worldBox(60, 0.16, 1.8, 1.6), library.material('paving', 0xa8a49c), [0, -0.04, 13.8]).castShadow = false
  addMesh(scene, worldBox(90, 0.1, 60, 2.4), library.material('asphalt', 0x86868a), [0, -0.08, 44]).castShadow = false
  const paint = new MeshStandardNodeMaterial({ color: 0xa4a49e, roughness: 0.85 })
  for (const x of [-4.6, -1.9, 0.8, 3.5, 6.2]) addMesh(scene, new PlaneGeometry(0.12, 4.6).rotateX(-Math.PI / 2), paint, [x + 1.1, -0.014, 4.3]).castShadow = false
  for (const [i, [x, wall]] of ([[-13, 0xb8ac94], [-4.6, 0x9c9a90], [3.4, 0xb09c88], [11.5, 0xa4a89c]] as const).entries()) place(scene, createHouse(library, { width: 7, depth: 6, wall, seed: 810 + i, litWindows: 0 }), [x, 0, 21], Math.PI / 2)
  for (const [x, h] of [[-8.6, 5], [7.4, 6]] as const) place(scene, createBareTree(library, x, h), [x, 0, 19])
  for (const x of [-9, 6]) place(scene, createUtilityPole(library, x > 0), [x, 0, 14.4])
  // 店の外の引きで、店の脇に見える隣の建物
  for (const [x, wall, seed] of [[-10.5, 0xa89c88, 816], [10.5, 0x9ca0a4, 817]] as const) place(scene, createHouse(library, { width: 7, depth: 6, wall, seed, litWindows: 0 }), [x, 0, -2.6], -Math.PI / 2)

  // 店へ突っ込んだ車
  const paints = createVehiclePaints(0x9cb4cc)
  place(scene, createCar(paints, { shape: 'sedan', paint: 0x8a9298, seed: 33, front: 0.34, hazard: true }), [0.62, 0.02, 0.42], Math.PI / 2 - 0.05)
  place(scene, createSquadCar(paints).object, [6.1, 0, 5.4], Math.PI / 2 - 0.35)
  const random = createRandom(811)
  const wreckage = new Group()
  addDebris(wreckage, paints, [0.6, 0.03, -2.1], 0.9, 90, 0x8a9298, random)
  addDebris(wreckage, paints, [0.6, -0.02, 0.9], 1.6, 70, 0x33383a, random)
  scene.add(wreckage)
  scene.add(createGlassCrumbs([[[-0.5, -0.018, 0.8], [2.1, 1.3], 420], [[0.5, 0.022, -1.5], [2, 1.3], 360]]))
  const rubber = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.95 })
  for (const s of [-0.7, 0.7]) for (const strip of createSkid(Array.from({ length: 16 }, (_, i) => [0.72 + s + 0.02 * i, 2 + i * 0.3] as const), 0x1a1a1c)) addMesh(scene, strip, rubber, [0, -0.012, 0]).castShadow = false
  // 規制の帯。支えのコーンごと、店の前を囲む
  const posts: readonly Vec3[] = [[-4.7, 0.62, 3.1], [-2.6, 0.62, 3.9], [2.7, 0.62, 4.2], [4.5, 0.62, 2.4]]
  for (const [x, , z] of posts) place(scene, createTrafficCone(library), [x, -0.02, z])
  scene.add(createCordon(posts))

  // 窓に入ったひび。異変では、窓の枠を越えて、空中へ伸びていく
  const [hx, hy, hz] = STORE.hit
  const [left, low, right, high] = STORE.pane
  const crack = createAirCrack(createSkyEye(), { radius: 1.62, seed: 871, line: 0.0095, haze: 0.5, pane: [left - hx, low - hy, right - hx, high - hy] })
  crack.object.position.set(hx, hy, hz)
  markDynamic(crack.object)
  scene.add(crack.object)
  const lit = new PointLight(0xe4ecff, 9, 9, 1.4)
  lit.position.set(-0.6, 2.4, -3.4)
  scene.add(lit)

  const views: CameraSet = [
    new FieldCamera(42, [-3.9, 1.8, 8.8], [0.7, 1.95, 0], 0.6),
    new FieldCamera(48, [-2.35, 1.72, -4.7], [-0.75, 1.2, 0], 0.5),
    new FieldCamera(40, [-2.95, 1.5, 3.7], [-0.85, 1.22, 0], 0.6),
  ]
  const bounds = new Box3(new Vector3(hx - 1, hy - 0.9, hz - 0.02), new Vector3(hx + 1.15, hy + 0.85, hz + 0.02))
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.95,
    saturation: 0.96,
    props: { airCrack: bounds },
    update({ time, cut, effectSeconds, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      paints.update(time)
      ambient.intensity = cut.camera === 1 ? 1.7 : 2.3
      const { cracks, fall, span, eye } = ANOMALY_TIMING.airCrack
      const split = effect === 'airCrack'
      const t = split ? effectSeconds : 0
      const lids = smooth(0.985, 0.998, Math.sin(t * 1.21))
      // 目は、放送に出ているカメラを追う
      crack.set({
        spread: split ? crackSpread(cracks, t) : 0,
        fallen: split ? t - fall : -1,
        span,
        eye: { open: split ? smooth(eye, eye + 0.6, t) * (1 - lids) : 0, gaze: [[-0.12, -0.02, -0.1][cut.camera] + 0.02 * Math.sin(t * 0.9), 0.02 * Math.sin(t * 1.6)], pupil: 0.52 - 0.2 * smooth(eye + 0.4, eye + 1.2, t) },
        level: 0.72,
      })
    },
    dispose() {},
  }
  return field
}

/** 傘を雨に当てる所と、針の刺さる範囲（中心の X・Z と広がり） */
const RAIN = { umbrella: [1.02, 1.28, 2.55], street: [1, 4.7, 11, 3.1] } as const

/** NRM-40・ANM-88: 長雨の続く港町。雨の通りと店先・雨に当てた傘・軒下の店主の話をつなぐ。 */
export function createRainyTownScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x5c6674, 0.021)
  addSky(scene, 0x3c4654, 0x7c8694, 1.1).set({ day: 0.45 })
  scene.add(new HemisphereLight(0x9cacc4, 0x4c4a48, 2.7))
  const street = library.material('asphalt', 0x7c8088).clone()
  street.roughness = 0.42
  addMesh(scene, worldBox(70, 0.1, 5.6, 2.4), street, [0, -0.06, 4.6]).castShadow = false
  const walk = library.material('paving', 0x7c7e80).clone()
  walk.roughness = 0.5
  for (const z of [1.1, 8.1]) addMesh(scene, worldBox(70, 0.12, 1.6, 1.6), walk, [0, -0.03, z]).castShadow = false
  const maker = createUmbrellaMaker()
  scene.add(createUmbrellaShop(library, maker))
  for (const [x, name, sign, seed] of [[5.7, '浜の魚 干物', '#2a4a5c', 831], [11.9, '港湯', '#5c2c2c', 832], [-5.9, '釣具 えびす', '#2c4c3c', 833]] as const) place(scene, createShop(library, { width: 6, name, sign, lit: seed === 832, seed }), [x, 0, 0.1], -Math.PI / 2)
  for (const [i, x] of [-7, 0.6, 8, 15.4].entries()) place(scene, createHouse(library, { width: 6.6, depth: 5, wall: [0x7c7468, 0x6c7074, 0x847a6c, 0x747068][i], seed: 836 + i, litWindows: i % 2 ? 0.6 : 0.25 }), [x, 0, 9.4], Math.PI / 2)
  // 通りの先は、雨に霞む家並みで突き当たる
  for (const [i, z] of [-1.5, 5.4, 12.2].entries()) place(scene, createHouse(library, { width: 6.8, depth: 5, wall: [0x847c70, 0x747c80, 0x8c8474][i], seed: 844 + i, litWindows: 0.6 }), [21, 0, z], Math.PI)
  addMesh(scene, worldBox(80, 0.1, 60, 2.4), library.material('concrete', 0x5c6064), [0, -0.14, 4]).castShadow = false
  const poles: readonly Vec3[] = [[-3.4, 0, 7.5], [5.2, 0, 7.5], [13.8, 0, 7.5]]
  for (const at of poles) place(scene, createUtilityPole(library, at[0] > 10), at)
  const wire = new MeshStandardNodeMaterial({ color: 0x1c1e20, roughness: 0.6 })
  for (let i = 1; i < poles.length; i++) for (const y of [7.6, 7.9]) addCable(scene, [poles[i - 1][0], y, 7.5], [poles[i][0], y, 7.5], 0.5, 0.014, wire)

  // 直したばかりの傘を、雨に当てる
  const [ux, uy, uz] = RAIN.umbrella
  const canopy = new Group()
  canopy.add(maker.open(0x9a2c30, 0xb4a890))
  canopy.position.set(ux, uy, uz)
  canopy.rotation.set(0.2, 0.3, 0.1)
  scene.add(canopy)
  const grip = new Vector3(...GRIP).applyEuler(canopy.rotation).add(canopy.position)
  place(scene, createTestStand(grip.y), [grip.x, 0, grip.z])
  // 順番を待つ、もう1本の傘
  const waiting = maker.open(0x2c4a6c, 0x8ca0ac)
  waiting.position.set(-1.65, 0.42, 1.2)
  waiting.rotation.set(1.15, 0.4, 0.35)
  scene.add(waiting)

  const puddles = createPuddles([[[2.8, -0.004, 3.7], [1.5, 0.62]], [[-0.6, -0.004, 4.6], [1.7, 0.7]], [[5.6, -0.004, 5.4], [2, 0.8]], [[0.7, -0.004, 5.9], [1.2, 0.42]], [[9.2, -0.004, 3.9], [2.4, 0.7]]])
  markDynamic(puddles.object)
  scene.add(puddles.object)
  // 雨は、軒の外だけに降る。軒の端からは、しずくが筋になって落ちる
  const streak = createRainStreak()
  const [falling, dripping] = [
    createFalling('rain', streak, 1500, [5, 3, 5], [18, 6, 5.4], { long: 0.34, thick: 0.0022, speed: 8.6 }),
    createFalling('rain', streak, 60, [0, 1.25, 1.66], [5.2, 2.5, 0.03], { long: 0.07, thick: 0.004, speed: 4.4 }),
  ]
  const steel = createSteel()
  const needles = createFalling('needle', steel, 420, [5, 3, 5], [18, 6, 5.4], { long: 0.34, thick: 0.0034, speed: 11 })
  // 傘の布を貫いた針と、道に立った針
  const random = createRandom(841)
  const onUmbrella: NeedleSpot[] = Array.from({ length: 74 }, () => {
    const [x, y, z] = canopyAt(random() * Math.PI * 2, Math.sqrt(random()) * 0.94)
    return { at: [x, y - 0.05 - random() * 0.12, z], lean: [-0.1 + (random() - 0.5) * 0.16, 1, -0.2 + (random() - 0.5) * 0.16], long: 0.3 + random() * 0.09 }
  })
  const [sx, sz, sw, sd] = RAIN.street
  const onStreet: NeedleSpot[] = Array.from({ length: 900 }, (_, i) => {
    const near = i % 3 > 0
    const [x, z] = near ? [sx + (random() - 0.5) * sw, sz + (random() - 0.5) * 2 * sd] : [-4 + random() * 20, 1.65 + random() ** 1.5 * 7]
    return { at: [x, -0.05, z], lean: [0.08 + (random() - 0.5) * 0.3, 1, (random() - 0.5) * 0.3], long: 0.3 + random() * 0.1 }
  })
  // 軒の波板も貫いて、先が下へ出ている
  for (let i = 0; i < 70; i++) {
    const deep = random()
    onStreet.splice(Math.floor(random() * onStreet.length), 0, { at: [(random() - 0.5) * 5, 2.4 + deep * 0.42 - random() * 0.1, 1.6 - deep * 1.3], lean: [0.06, 1, (random() - 0.5) * 0.12], long: 0.36 })
  }
  const [pinned, planted] = [createStuckNeedles(steel, onUmbrella, 0.0026), createStuckNeedles(steel, onStreet, 0.0036)]
  canopy.add(pinned.mesh)
  scene.add(falling.mesh, dripping.mesh, needles.mesh, planted.mesh)
  for (const mesh of [falling.mesh, dripping.mesh, needles.mesh, pinned.mesh, planted.mesh]) {
    mesh.castShadow = false
    markDynamic(mesh)
  }

  const keeper = addInterview(scene, library, 'umbrellaMaker', [-0.62, 0.06, 0.92], -1.15, [-1.02, 1.28, 1.12], 0x5a4a38)
  const inside = new PointLight(0xffb870, 15, 9, 1.5)
  inside.position.set(0, 2.1, -0.7)
  const porch = new PointLight(0xffe2c4, 10, 6, 1.5)
  porch.position.set(-2.3, 1.95, 2)
  scene.add(inside, porch)
  const key = createSpot(scene, 0xffd4a0, 16, [-0.3, 2.35, 1.5], [1.1, 0.8, 2.8], 0.85, 9)
  key.castShadow = false

  const views: CameraSet = [
    new FieldCamera(44, [-4.6, 1.8, 5.4], [1.9, 1.62, 1.5], 0.6),
    new FieldCamera(36, [-0.1, 1.95, 5.5], [0.85, 1.4, 2.2], 0.5),
    new FieldCamera(36, [-2.75, 1.58, 1.6], [-0.1, 1.56, 1.3], 0.7),
  ]
  // 指摘できるのは、針の刺さった傘と、手前の道
  const street0 = new Box3(new Vector3(-0.2, 0, 2.3), new Vector3(4.6, 1.4, 4.4))
  const areas = [street0, new Box3(new Vector3(ux - 0.72, uy - 0.2, uz - 0.7), new Vector3(ux + 0.72, uy + 0.52, uz + 0.7)), new Box3(new Vector3(0.7, 0, 1.7), new Vector3(9, 1.7, 5))]
  const bounds = new Box3()
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.02,
    saturation: 0.95,
    props: { needleRain: bounds },
    update({ time, cut, effectSeconds, effect }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      keeper.person.visible = camera === 2
      keeper.update(time, camera === 2)
      bounds.copy(areas[camera])
      // 雨の筋が消え、同じ所から針が落ちてくる
      const sharp = effect === 'needleRain'
      const changed = sharp ? smooth(0, 0.6, effectSeconds) : 0
      falling.mesh.visible = changed < 1
      dripping.mesh.visible = changed < 1
      needles.mesh.scale.setScalar(sharp ? 1 : 0)
      const amount = sharp ? 0.06 + 0.94 * smooth(0, ANOMALY_TIMING.needleSeconds, effectSeconds) ** 0.8 : 0
      pinned.setAmount(amount)
      planted.setAmount(amount)
      for (const { mesh } of [pinned, planted]) mesh.scale.setScalar(sharp ? 1 : 0)
      falling.update(time)
      dripping.update(time)
      needles.update(time)
      puddles.update(time, 1 - changed)
    },
    dispose() {},
  }
  return field
}

/**
 * NRM-41: 昼の民家の2階に立てこもった、目出し帽の男。映像の作りは docs/standoff.md にある。
 * 遠くからの外観・呼びかける警察官の背中越しと続き、5文目で窓へ寄りきって（文の終わりに、横顔のアップへ繋がる）、最後の映像で、男がこちらへ振り向く。
 * ANM-89: 窓に、初めから誰もいない。カーテンの隙間には、奥の戸口だけが見える。
 */
export function createSiegeScene(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0xb9cbe0, 0.002)
  addSky(scene, 0x2f74c4, 0x86b4dc, 0.75).set({ day: 1 })
  const daylight = new HemisphereLight(0xcfe0ff, 0x8a7f6c, 1.55)
  scene.add(daylight)
  const sun = addSun(scene, 0xfff4e4, 3, [-8, 13, 12], [0, 4, 0], 5.5)
  // 暗い部屋の中の顔と瞳を見せる照り返し。カーテンに丸い跡が残らないよう、カーテンには空と太陽だけを当てる
  const bounce = createSpot(scene, 0xffecd0, 30, [-2.6, 2.2, 9], [-0.3, 4.8, -0.5], 0.034, 0, false)
  bounce.penumbra = 0.9
  bounce.decay = 1.2
  const curtain = library.material('cloth', 0xb5aa92).clone()
  curtain.side = DoubleSide
  curtain.lightsNode = lights([daylight, sun])
  scene.add(createSiegeHouse(library, curtain))

  // 周りの家と電柱。引き込みの線は、窓の前を通さない
  for (const [x, wall, seed] of [[-8.6, 0xb8a88e, 951], [9.4, 0xa9b0b4, 953]] as const) place(scene, createHouse(library, { width: 7.2, depth: 6.4, wall, seed, litWindows: 0 }), [x, 0, -0.6], -Math.PI / 2)
  addMesh(scene, worldBox(60, 0.1, 40, 2.4), library.material('asphalt', 0x9a9c9e), [0, -0.05, 4]).castShadow = false
  place(scene, createUtilityPole(library, true), [-4.75, 0, 2.4])
  const wire = new MeshStandardNodeMaterial({ color: 0x141416, roughness: 0.6 })
  for (const y of [7.3, 7.55]) addCable(scene, [-4.75, y, 2.4], [SIEGE.sides[0] + 0.4, 5.86, 0.3], 0.16, 0.012, wire)
  for (const y of [6.7, 8]) addCable(scene, [-4.75, y, 2.4], [22, y - 0.2, 2.4], 0.7, 0.014, wire)
  const officer = createSiegeOfficer(library)
  place(scene, officer, [1.78, 0, 9.5], Math.PI + 0.72)

  const man = createStandoffMan(library)
  man.object.position.set(...STANDOFF.at)
  man.object.rotation.y = STANDOFF.turn
  man.object.traverse((part) => {
    part.castShadow = false
  })
  markDynamic(man.object)
  scene.add(man.object)
  const room = createEmptyRoom()
  scene.add(markDynamic(room.object))

  const views: CameraSet = [
    new FieldCamera(STANDOFF.wideFov, STANDOFF.camera, [0.2, 4.75, 0]),
    new FieldCamera(STANDOFF.closeFov, STANDOFF.camera, [STANDOFF.at[0], 4.8, STANDOFF.at[2]]),
    new FieldCamera(17, [2.05, 0.8, 13], [0.02, 4.72, 0], 0.35, 0.05),
  ]
  /** 試し撮りの構図を、番組の映像の見える範囲（FOOTAGE_FRAME）いっぱいに撮る */
  const film = ({ camera }: FieldCamera, { position, target, fov, roll }: StandoffShot): void => {
    camera.position.set(...position)
    camera.lookAt(...target)
    camera.rotateZ(roll)
    camera.fov = MathUtils.radToDeg(2 * Math.atan((Math.tan(MathUtils.degToRad(fov) / 2) * 720) / FOOTAGE_FRAME.h))
    camera.updateProjectionMatrix()
  }
  const [left, right] = SIEGE.gap
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.98,
    saturation: 0.95,
    // 引きでも寄りでも、カーテンの隙間に見える男の上
    props: { emptyWindow: new Box3(new Vector3(left, SIEGE.windowY - 0.45, -0.5), new Vector3(right - 0.02, SIEGE.windowY + 0.5, -0.4)) },
    update({ time, cut, effect }) {
      field.view = views[cut.camera]
      field.view.update(time, cut.seconds)
      const { zoomFrom, zoomTo, noticeAfter } = STANDOFF
      const length = cut.length ?? 6.7
      // 1文目は遠くから、わずかに寄るだけ。後の文では、次の文へ替わる瞬間に、横顔のアップへ繋がる
      const zoomed = cut.page === 0 ? zoomFrom + (0.45 * cut.seconds) / length : Math.min(cut.seconds + zoomTo - length, zoomTo)
      const seconds = [zoomed, zoomTo + cut.seconds, time][cut.camera]
      const noticed = cut.camera === 1 ? cut.seconds - noticeAfter : -1
      if (cut.camera !== 2) film(field.view, standoffShot(seconds, noticed, time))
      const empty = effect === 'emptyWindow'
      man.object.visible = !empty
      room.setLight(empty ? 0.5 : 0)
      field.exposure = MathUtils.lerp(0.98, 1.5, smooth(3, 14, field.view.camera.fov))
      field.view.camera.updateMatrixWorld()
      man.setPose(time, standoffPose(seconds, noticed), field.view.camera)
    },
    dispose() {},
  }
  return field
}

/** 住宅街とは離して置く、市のクマ対策室。奥の壁に地図と画面が掛かる */
const BEAR_ROOM = { x: 60, wall: -3 } as const

/** 熊ではない何かの、放送に映る大きさ。結末の部屋には、等身大（体長 約3.7m）で現れる */
const WRONG_BEAR_SCALE = 0.5

/** クマの通り道（X・Z）と、歩く速さ（m/秒）。1回目は通りを横切り、2回目は奥から歩いてくる */
const BEAR_WALKS = [
  { from: [-3.1, -23.4], to: [3.6, -21.2], speed: 0.86 },
  { from: [1.3, -29.5], to: [0.1, -20.5], speed: 0.8 },
] as const

/**
 * NRM-42: 住宅街に出たクマ。住民が2階の窓から縦に構えて撮った、スマートフォンの映像・研究者の話・目撃マップをつなぐ。
 * ANM-90: 遠くを歩くのが、熊ではない何かになっている。ANM-91: 目撃マップの印が、日付とともに街の中心へ下りてくる。
 */
export function createBearTown(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x98a2a6, 0.0075)
  const sky = addSky(scene, 0x76868f, 0xa4acae, 0.6)
  sky.set({ day: 0 })
  const ambient = new HemisphereLight(0xc0ccd6, 0x6c685e, 1.75)
  scene.add(ambient)
  // 低い朝日は家並みに遮られ、通りのほとんどが日陰になる
  const sun = addSun(scene, 0xffdcae, 3, [16, 11, -8], [0, 0, -20], 17)

  const town = new Group()
  addMesh(town, projectUv(new PlaneGeometry(120, 190).rotateX(-Math.PI / 2), 2.4), library.material('soil', 0x8c8a78), [0, -0.02, -70]).castShadow = false
  addMesh(town, worldBox(4.8, 0.04, 120, 2.4), library.material('asphalt', 0xb4b6b8), [0, 0, -52]).castShadow = false
  const paint = brush(0.8)
  for (const s of [-1, 1]) {
    paint(town, worldBox(0.13, 0.006, 110), 0x9c9c94, [s * 2.05, 0.024, -48])
    addMesh(town, worldBox(0.4, 0.05, 120, 1.8), library.material('concrete', 0x8c8c86), [s * 2.6, 0.02, -52])
  }
  const walls = [0x948c7c, 0x7e8a90, 0x9a8c80, 0x888c84, 0xa09a8c, 0x74787c]
  for (let i = 0; i < 7; i++) {
    for (const s of [-1, 1]) {
      const house = createHouse(library, { width: 6.4 + ((i * 3) % 4) * 0.3, depth: 6.2, wall: walls[(i * 2 + (s > 0 ? 1 : 0)) % walls.length], seed: 1041 + i * 2 + s, litWindows: 0 })
      place(town, house, [s * (4.6 + ((i + s) % 3) * 0.35), 0, -13.5 - i * 8.4], s > 0 ? Math.PI : 0)
      // 門の所だけ、塀が切れている
      for (const [long, at] of [[2.6, -2.7], [3.2, 2.3]] as const) place(town, createBlockWall(library, long, 1.25), [s * 3.05, 0, -13.5 - i * 8.4 + at])
    }
  }
  const poles = [-10, -34, -58] as const
  for (const z of poles) place(town, createUtilityPole(library, z === -34), [-2.72, 0, z])
  for (const [i, z] of poles.entries()) if (i > 0) addPowerLines(town, [-2.72, 0, poles[i - 1]], [-2.72, 0, z])
  place(town, createGarbageSpot(library), [2.75, 0, -30.4], -Math.PI / 2)
  place(town, createCar(createVehiclePaints(0x9aa4a8), { shape: 'wagon', paint: 0x7c8488, seed: 1051 }), [-3.9, 0, -28.6], 0.02)
  place(town, createTreeLine(1052, 70), [6, 0, -84])
  const hills = createMountains(1053, 300, 62, 0x5c6a5e)
  hills.position.set(20, -3, -170)
  town.add(hills)
  // 撮っている人の、2階の窓辺。手すりと、寄せたカーテンの端が映り込む
  const sill = new Group()
  addMesh(sill, roundedBox([3, 0.05, 0.07], 0.015), library.material('paintedMetal', 0x5c6266, 0.4), [0, 4.06, -0.62])
  for (let i = 0; i < 13; i++) addMesh(sill, new CylinderGeometry(0.011, 0.011, 0.9, 10), library.material('paintedMetal', 0x5c6266, 0.4), [-1.2 + i * 0.2, 3.6, -0.62])
  const curtain = brush(0.95)
  curtain(sill, sheet(30, 6, [1, 1], 1, (u, v) => [-0.33 - 0.5 * u + 0.012 * Math.sin(v * 5), 6 - v * 3, -0.42 + 0.028 * Math.sin(u * 40)]), 0x8c8474)
  town.add(sill)
  mergeStatic(town)
  scene.add(town)

  // クマ対策室
  const { x: cx, wall } = BEAR_ROOM
  const room = new Group()
  addMesh(room, worldBox(9, 3.4, 0.1, 2.4), library.material('interior', 0xb4b1a4), [0, 1.7, wall - 0.05])
  addMesh(room, worldBox(9, 0.1, 6, 2.4), library.material('carpet', 0x5c6264), [0, -0.05, wall + 3])
  addMesh(room, roundedBox([9, 0.09, 0.014], 0.004), library.material('paintedMetal', 0x5a5c58), [0, 0.045, wall + 0.007])
  place(room, createFoldingTable(library, [3.2, 0.72, 0.6]), [0.6, 0, wall + 0.42])
  const [matte, resin] = [brush(0.88), brush(0.42)]
  for (let i = 0; i < 13; i++) {
    const h = 0.29 + (i % 3) * 0.008
    matte(room, roundedBox([0.052, h, 0.22], 0.004), [0x3c5a78, 0x6c7a52, 0x7c4a3a, 0x54565c][(i * 7) % 4], [1.5 + i * 0.056, 0.72 + h / 2, wall + 0.36], [0, 0, i === 12 ? -0.16 : 0])
    matte(room, new PlaneGeometry(0.03, 0.09), 0xb8b6a8, [1.5 + i * 0.056 + (i === 12 ? 0.012 : 0), 0.9, wall + 0.4712])
  }
  for (const [i, [x, z, turn]] of ([[-0.34, 0.46, 0.2], [-0.26, 0.5, -0.12], [1.2, 0.5, 0.3]] as const).entries()) matte(room, roundedBox([0.21, 0.004, 0.297], 0.001), 0xb4b2a6, [x, 0.7225 + i * 0.004, wall + z], [0, turn, 0])
  resin(room, roundedBox([0.07, 0.17, 0.04], 0.01), 0x24282a, [1.36, 0.805, wall + 0.42], [0, 0.4, 0])
  resin(room, new CylinderGeometry(0.006, 0.007, 0.14, 12), 0x24282a, [1.34, 0.955, wall + 0.42])
  resin(room, turned([[0, 0], [0.036, 0], [0.041, 0.09], [0.038, 0.09], [0.034, 0.006], [0, 0.006]], 28), 0x8c9aa0, [0.36, 0.72, wall + 0.46])
  place(room, createPottedPlant(library, createRandom(946)), [-2, 0, wall + 0.4])
  mergeStatic(room)
  place(scene, room, [cx, 0, 0])

  const map = createSightingMap(library)
  map.setLegs(false)
  const onWall = (x: number, y: number, scale: number): Spot => ({ at: [cx + x, y - MAP_HEIGHT * scale, wall + 0.03], turn: 0, scale })
  const boards = addRoving(scene, { ...map, setCorrupted: () => {} }, [onWall(0.4, 1.53, 0.8), onWall(0.4, 1.53, 0.8), onWall(-0.58, 1.39, 0.83)])
  const monitor = createPhoneMonitor(library)
  const hung = (x: number, y: number, scale: number): Spot => ({ at: [cx + x, y - 0.33 * scale, wall + 0.12 * scale], turn: 0, scale })
  const screens = addRoving(scene, { ...monitor, setCorrupted: () => {} }, [hung(1.62, 1.53, 0.86), hung(1.62, 1.53, 0.86), hung(0.84, 1.41, 1)])
  const bear = createBear('bear')
  const thing = createBear('bearThing')
  for (const beast of [bear, thing]) if (beast) scene.add(markDynamic(beast.object))

  const expert = addInterview(scene, library, 'bearExpert', [cx - 0.62, 0, 0], 0.24, [cx - 0.42, 1.26, 0.52], 0x5a5a40)
  const lamp = createSpot(scene, 0xfff2dc, 0, [cx + 1.6, 2.9, 1.8], [cx, 1.3, wall], 0.75, 0)
  const fill = new PointLight(0xdfe8f4, 0, 9, 1.4)
  fill.position.set(cx - 1.2, 2.2, 1.6)
  scene.add(fill)

  // 縦に構えた映像。2回目は、同じ窓から指で拡大している
  const phone = new FieldCamera(50, [0.25, 5.15, 0.4], [0.1, 1.9, -22], 2.4, 0.03)
  const phoneZoomed = new FieldCamera(25, [0.25, 5.15, 0.4], [0.35, 0.95, -24], 1.9, 0.12, 5)
  const bars = createPillarBars()
  scene.add(bars.object)
  const views: CameraSet = [
    phone,
    new FieldCamera(36, [cx - 0.4, 1.52, 2.1], [cx - 0.2, 1.46, 0], 0.7),
    new FieldCamera(34, [cx + 0.1, 1.5, 1.05], [cx + 0.1, 1.46, wall], 0.35),
  ]
  const [sightings, beasts] = [new Box3(), new Box3()]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1,
    saturation: 0.9,
    props: { wrongBear: beasts, mapApproach: sightings },
    update({ time, cut, effectSeconds, effect }) {
      const { camera } = cut
      const indoors = camera !== 0
      const later = (cut.page ?? 0) > 2
      field.view = camera === 0 && later ? phoneZoomed : views[camera]
      field.view.update(time, cut.seconds)
      bars.object.visible = !indoors
      if (!indoors) bars.follow(field.view.camera)
      field.saturation = indoors ? 0.9 : 0.8
      boards.moveTo(camera)
      screens.moveTo(camera)
      sightings.copy(boards.bounds)
      if (!indoors) sightings.copy(OUT_OF_SIGHT)
      expert.person.visible = camera === 1
      expert.update(time, camera === 1)
      sun.intensity = indoors ? 0 : 3.6
      ambient.intensity = indoors ? 1.15 : 3.1
      lamp.intensity = indoors ? 34 : 0
      fill.intensity = indoors ? 5 : 0

      const wrong = effect === 'wrongBear'
      const { from, to, speed } = BEAR_WALKS[indoors || !later ? 0 : 1]
      // 画面の中の映像は、同じ場面を繰り返し流している
      const seconds = indoors ? time % 7.4 : cut.seconds
      const { halt, stare } = ANOMALY_TIMING.wrongBear
      // 熊ではない何かは、途中で足を止め、撮っている窓のほうへ向き直る
      const stopped = wrong && !indoors ? Math.max(0, seconds - halt) : 0
      const [dx, dz] = [to[0] - from[0], to[1] - from[1]]
      const long = Math.hypot(dx, dz)
      const gone = Math.min((speed * (seconds - stopped)) / long, 1)
      const [x, z] = [from[0] + dx * gone, from[1] + dz * gone]
      const heading = Math.atan2(dx, dz)
      const toWindow = Math.atan2(0.25 - x, 0.4 - z)
      for (const beast of [bear, thing]) {
        if (!beast) continue
        const { object } = beast
        object.visible = (beast === thing) === wrong
        const parent = indoors ? monitor.stage : scene
        if (object.parent !== parent) parent.add(object)
        object.scale.setScalar(beast === thing ? WRONG_BEAR_SCALE : 1)
        object.position.set(x, 0, indoors ? 0 : z)
        object.rotation.y = heading + (toWindow - heading) * smooth(0.4, stare, stopped)
        // 足の運びは、進んだ距離に合わせる（元の動きは秒速0.41m）。熊ではない何かは、歩幅が狭い分だけせわしない
        if (object.visible) beast.pose(stopped > 0.3 ? 'Idle' : 'Walk', stopped > 0.3 ? stopped : (seconds * speed * (beast === thing ? 1.4 : 1)) / 0.41, true)
      }
      if (indoors) beasts.copy(screens.bounds)
      else beasts.set(new Vector3(x - 0.95, 0, z - 0.7), new Vector3(x + 0.95, 1.25, z + 0.7))
      const { from: begins, every } = ANOMALY_TIMING.mapApproach
      map.setApproach(effect === 'mapApproach' ? Math.max(0, (effectSeconds - begins) / every) : 0)
      refreshShadows(`${camera}/${later}/${wrong}`)
    },
    dispose() {},
  }
  return field
}

/** その映像には映らない異変の範囲。どのカメラからも後ろになる、空の上 */
const OUT_OF_SIGHT = new Box3(new Vector3(0, 900, 900), new Vector3(0.01, 900.01, 900.01))

/** 台風の過ぎた町は、港（前の晩の映像）と離して作る。x は町の中心、top と edge は高台の床の高さと縁 */
const STORM_TOWN = { x: 260, top: 8.2, edge: 2.6 } as const

/** ANM-92 で、前の晩の映像の窓の外に、家の浮いている所（中心） */
const DRIFT: Vec3 = [12.5, 17.5, -74]

/** 前の晩の、雨を降らせる範囲の中心。測候所の中には入れない */
const RAIN_AT: Vec3 = [-8, 4, -0.6]

/**
 * NRM-43: 台風の過ぎた離島の町。高台のリポーター・壊れた家・前の晩に測候所の窓から撮った映像をつなぐ。
 * ANM-92: 丘の家並みの1軒が、空に浮いている。ANM-93: 壊れた家が、何かに食い荒らされた姿になる。ANM-94: 進路図の線が、灯ノ原市へ曲がっていく。
 */
export function createIslandPort(library: SurfaceLibrary): FieldScene {
  const { x: tx, top, edge } = STORM_TOWN
  const night = new FogExp2(0x2c3438, 0.016)
  const morning = new FogExp2(0xa8b0b0, 0.0052)
  const scene = baseScene(0xa8b0b0, 0.0052)
  const [darkSky, paleSky] = [markDynamic(new Group()), markDynamic(new Group())]
  addSky(darkSky, 0x1c2428, 0x343e42, 1.1).set({ day: 0 })
  addSky(paleSky, 0x64788a, 0xacb2b0, 0.85).set({ day: 0 })
  scene.add(darkSky, paleSky)
  const ambient = new HemisphereLight(0xb4c0cc, 0x5c584e, 1.7)
  scene.add(ambient)
  const sun = addSun(scene, 0xffe6c4, 2.6, [tx + 12, 15, 9], [tx - 1, 0, -9], 17)

  // 前の晩の港
  const port = new Group()
  port.add(createQuay(library), createStormSea(), createWeatherOffice(library))
  for (const [x, z, wall, seed] of [[...PORT.house.at.filter((_, i) => i !== 1), 0xa8a698, 963], [-17.4, -12, 0x8c9094, 971], [-9.6, -24, 0x8c8a80, 973]] as const) place(port, createHouse(library, { width: 6.8, depth: 6, wall, seed, litWindows: 0 }), [x, 0, z], -Math.PI / 2 + 0.36)
  place(port, createUtilityPole(library, false), [-4.6, 0, -13.4])
  const palms = ([[-10.2, -2.5, 4.6, 981], [-14.6, -16, 5.4, 983]] as const).map(([x, z, height, seed]) => {
    const palm = createPalm(library, seed, height)
    place(port, palm.object, [x, 0, z])
    return palm
  })
  const lighthouse = createLighthouse(library)
  place(port, lighthouse.object, [6.6, 0.4, -52])
  const [spray, leaves] = [createSeaSpray(), createFlyingLeaves(60)]
  port.add(spray.object, leaves.object)
  // 横殴りの雨。右の沖から吹きつける
  const slant = new Group()
  slant.rotation.z = -0.82
  slant.position.set(...RAIN_AT)
  const rain = createFalling('rain', createRainStreak(), 1700, [0, 0, 0], [15, 11, 9], { long: 0.5, thick: 0.0022, speed: 13 })
  rain.mesh.castShadow = false
  slant.add(markDynamic(rain.mesh))
  port.add(markDynamic(slant))
  scene.add(markDynamic(port))

  // 夜が明けた町
  const land = new Group()
  const wreck = createWreckMaterials(library)
  const { object: town, adrift, setAdrift } = createStormTown(library, wreck)
  const [toppled, leaning] = [createUtilityPole(library, true), createUtilityPole(library, false)]
  toppled.rotation.set(-1.42, 0, 0.5)
  toppled.position.set(3.4, 0.2, -5.4)
  leaning.rotation.set(0.12, 0.2, -0.34)
  leaning.position.set(-3.1, 0, -16.5)
  town.add(toppled, leaning)
  const rubber = new MeshStandardNodeMaterial({ color: 0x0f1011, roughness: 0.7 })
  for (const [from, to, sag] of [[[0.2, 8, -16.4], [3.2, 0.4, -12], 0.6], [[0.4, 7.4, -16.4], [-4.6, 5.4, -8.4], 0.9], [[-0.1, 8.2, -16.6], [6.2, 4.4, -21], 0.8]] as const) addCable(town, [...from], [...to], sag, 0.016, rubber)
  const paints = createVehiclePaints(0xa8b0b0)
  const flipped = createCar(paints, { shape: 'wagon', paint: 0x8c9090, seed: 1061, front: 0.35, rear: 0.1 })
  flipped.position.set(1.4, 1.42, -12.8)
  flipped.rotation.set(Math.PI - 0.16, 0.7, 0.07)
  town.add(flipped)
  const boat = createFishingBoat(library, 0x2c4c6c)
  boat.position.set(4.4, 0.75, -26)
  boat.rotation.set(0.05, 0.9, 0.42)
  town.add(boat)
  mergeStatic(town)
  const ruin = createRuinedHouse(library, wreck)
  land.add(town, ruin.object)
  place(land, createTerrace(library, top, edge), [0, 0, 0])
  place(scene, markDynamic(land), [tx, 0, 0])

  const chart = createForecastScreen(library)
  const { back } = PORT.office
  const boards = addRoving(scene, { ...chart, setCorrupted: () => {} }, [
    { at: [tx - 1.15, top, 3.6], turn: 0.5, scale: 0.72 },
    { at: [tx - 0.2, 0.2, -4.6], turn: -0.16, scale: 0.95 },
    { at: [-6.2, 1.5 - SCREEN_HEIGHT * 0.86, back + 0.2], turn: -0.26, scale: 0.86 },
  ])
  const flying = createFlyingHouse(library)
  scene.add(flying)

  const reporter = addInterview(scene, library, 'stormReporter', [tx + 1.46, top, 4.76], 0.06, [tx + 1.46, top + 1.35, 5.03], 0x33507c)
  reporter.mic.rotation.set(0.34, 0, 0.22)
  const lamp = createSpot(scene, 0xfff0d8, 0, [-7.4, 2.5, 10.4], [-7.6, 1.3, back], 0.95, 0)

  const views: CameraSet = [
    new FieldCamera(46, [tx + 1.6, top + 1.62, 7.2], [tx - 0.75, top + 0.72, -0.36], 0.9),
    new FieldCamera(47, [tx - 0.7, 2.35, 2.1], [tx - 3.4, 2.5, -7], 1.5, 0.07),
    new FieldCamera(46, [-9.3, 1.15, 11.2], [-8.02, 1.47, 6.4], 0.8),
  ]
  const [aloft, course, eaten] = [new Box3(), new Box3(), new Box3()]
  const devoured = boundsOf(ruin.target)
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.05,
    saturation: 0.85,
    props: { flyingHouse: aloft, bittenHouse: eaten, bentCourse: course },
    update({ time, cut, effectSeconds, effect }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      const storm = camera === 2
      port.visible = storm
      darkSky.visible = storm
      land.visible = !storm
      paleSky.visible = !storm
      const air = storm ? night : morning
      if (scene.fog instanceof FogExp2) {
        scene.fog.color.copy(air.color)
        scene.fog.density = air.density
      }
      if (scene.background instanceof Color) scene.background.copy(air.color)
      ambient.intensity = storm ? 0.95 : 2.3
      sun.intensity = storm ? 0 : 3.4
      lamp.intensity = storm ? 22 : 0
      field.saturation = storm ? 0.7 : 0.85
      boards.moveTo(camera)
      chart.setPosts(!storm)
      course.copy(boards.bounds)
      const { from, seconds } = ANOMALY_TIMING.bentCourse
      chart.setBend(effect === 'bentCourse' ? Math.max(0, (effectSeconds - from) / seconds) : 0)
      ruin.setDevoured(effect === 'bittenHouse')
      eaten.copy(storm ? OUT_OF_SIGHT : devoured)
      // 高台からは、家の下のほうが帯に隠れる
      if (camera === 0) eaten.min.y += 2.4

      const blown = effect === 'flyingHouse' ? effectSeconds : 0
      setAdrift(blown)
      const [x, y, z] = DRIFT
      flying.scale.setScalar(storm && effect === 'flyingHouse' ? 1 : 0)
      flying.position.set(x + 3 * Math.sin(blown * 0.11), y + 0.5 * Math.sin(blown * 0.4), z)
      flying.rotation.set(0.03 * Math.sin(blown * 0.31), -Math.PI / 2 + 0.3 + blown * 0.012, 0.07 + 0.03 * Math.sin(blown * 0.23))
      if (storm) aloft.set(new Vector3(-3.7, -4.2, -3.7), new Vector3(3.7, 4.6, 3.7)).translate(flying.position)
      else {
        adrift[camera].getWorldPosition(aloft.min)
        aloft.max.copy(aloft.min).add(new Vector3(4.2, 8, 4))
        aloft.min.sub(new Vector3(4.2, 0.6, 4))
      }

      reporter.person.visible = camera === 0
      reporter.update(time, camera === 0)
      if (storm) {
        rain.update(time)
        spray.update(time)
        leaves.update(time)
        lighthouse.update(time)
        for (const palm of palms) palm.update(time)
      }
      refreshShadows(`${camera}/${effect === 'bittenHouse'}`)
    },
    dispose() {},
  }
  return field
}

/** 祠のある森と、母親の家は、捜索の森と離して作る */
const SEARCH = { shrine: 120, home: 240 } as const

/** ANM-96: 貼りついた神の、目の位置（原点から上・前へ m）と、顔とレンズの間（m） */
const CLING = { eye: 1.53, face: 0.27, gap: 0.31 } as const

/** NRM-44・ANM-96: 行方の分からない少女を捜す森・足跡の途切れた祠・母親の話。母親は、首から下だけを映す。 */
export function createForestSearch(library: SurfaceLibrary): FieldScene {
  const haze = new FogExp2(0x7e8c8a, 0.034)
  const scene = baseScene(0x7e8c8a, 0.034)
  const ambient = new HemisphereLight(0xa4b4bc, 0x4a4434, 1.5)
  scene.add(ambient)
  const sun = addSun(scene, 0xe4e6dc, 1.6, [-5, 14, 6], [0, 0, -1], 9)
  // 撮影用のライト。夕方の森と、レンズの間近に来た物を照らす
  const torch = new PointLight(0xfff0dc, 0, 9, 1.6)
  scene.add(torch)

  // 捜索の森。隊員が、横に広がって奥へ進む
  const woods = createGrove(library, 1103, (x, z) => z > -0.5 ? Math.abs(x) < 2.3 : Math.abs(x + 0.4) < 1.1 && z > -9, [{ x: 2.05, z: -1.6, r: 0.19 }])
  for (const [i, [x, z, turn, scale]] of ([[-1.35, -0.4, 2.92, 1.03], [0.85, -1.9, 3.3, 0.98], [-2.9, -5.6, 3.05, 1], [2.7, -6.4, 3.28, 1.02], [-0.5, -10.5, 3.1, 1]] as const).entries()) {
    const fire = i % 2 === 1
    const member = createSearcher(library, { team: fire ? '消　防' : '警　察', coat: fire ? 0x8a4a24 : 0x2c3a54, vest: fire ? 0x9c8c34 : 0x4c5c74, helmet: fire ? 0xa8a8a0 : 0x2c3c5c, walk: 0.9 + i * 1.9, probe: i % 2 ? 0.8 : -0.7 })
    member.scale.setScalar(scale)
    place(woods, member, [x, forestLevel(x, z), z], turn)
  }
  place(woods, createTreeRibbon(0.205), [2.05, 1.5, -1.6])
  mergeStatic(woods)
  scene.add(markDynamic(woods))

  // 足跡が途切れた祠
  const hollow = createGrove(library, 1107, (x, z) => (Math.abs(x) < 1.75 && z > -6.4) || (x > 0 && x < 2.6 && z > 0) || Math.hypot(x, z + 5) < 2.1 || Math.abs(x - 1.9) < 0.95 && z > -11.4, [{ x: -2.75, z: -0.4, r: 0.17 }, { x: -1.95, z: -3.3, r: 0.15 }, { x: -2.6, z: -6, r: 0.2 }])
  const steps = walk({ from: [0.95, 0, 0.4], to: [0.14, 0, SHRINE.gate + 0.45], normal: [0, 1, 0], stride: 0.36, spread: 0.07 }, (at) => {
    at.y = forestLevel(at.x, at.z) + 0.014
  })
  const level = (x: number, z: number): Vec3 => [x, forestLevel(x, z), z]
  place(hollow, createForestShrine(library), [0, forestLevel(0, SHRINE.gate) - 0.03, SHRINE.gate])
  const tapeY = 0.86
  hollow.add(createSearchMarks(
    [[-2.75, tapeY, -0.22], [-1.93, tapeY - 0.04, -3.14], [-2.6, tapeY + 0.1, -5.8]],
    [level(0.62, -0.1), level(0.78, -1.15), level(0.24, -1.75), level(0.44, SHRINE.gate + 0.42)],
  ))
  mergeStatic(hollow)
  const sole = new MeshStandardNodeMaterial({ map: createBootSole(), transparent: true, depthWrite: false, roughness: 0.95, side: DoubleSide, color: 0x2c2018 })
  const prints = createFootprints(sole, 0.19, steps)
  prints.setCount(steps.length)
  prints.mesh.receiveShadow = true
  hollow.add(prints.mesh)
  place(scene, markDynamic(hollow), [SEARCH.shrine, 0, 0])

  // 母親の家
  const home = createChildRoom(library)
  place(home, createRandoseru(), [-0.86, 0.78, 0.2], 0.32)
  place(home, createKeepsakes(), [-0.42, 0.78, 0.2], 0.2)
  mergeStatic(home)
  place(scene, markDynamic(home), [SEARCH.home, 0, 0])
  const mother = addInterview(scene, library, 'mother', [SEARCH.home + 0.42, 0, 1.15], -0.22, [SEARCH.home + 0.74, 1.23, 1.62], 0x9a8672)
  mother.person.add(createShoulderHair())
  const hat = createSchoolHat(library)
  hat.position.set(0, 0.01, 0.055)
  hat.rotation.set(0.5, 0.2, 0.05)
  mother.held.add(hat)

  const god = createVisitant('ghost')
  if (god) {
    markDynamic(god.object)
    god.object.traverse((part) => {
      part.frustumCulled = false
    })
    scene.add(god.object)
  }

  const views: CameraSet = [
    new FieldCamera(46, [0.15, 1.56, 4.4], [-0.1, 1.32, -4], 2.2, 0.03),
    new FieldCamera(34, [SEARCH.home + 0.06, 1.06, 3.35], [SEARCH.home + 0.16, 0.985, 1.1], 0.4),
    new FieldCamera(44, [SEARCH.shrine + 0.5, 1.72, 2], [SEARCH.shrine + 0.06, 0.34, -3], 0.9),
  ]
  const range = new Box3()
  const [ahead, spot] = [new Vector3(), new Vector3()]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 1.1,
    saturation: 0.82,
    props: { clingingGod: range },
    update({ time, cut, effectSeconds, effect }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      const indoors = camera === 1
      woods.visible = camera === 0
      hollow.visible = camera === 2
      home.visible = indoors
      mother.person.visible = indoors
      mother.update(time, indoors)
      if (scene.fog instanceof FogExp2) scene.fog.density = indoors ? 0.0001 : haze.density
      const base = [0, SEARCH.home, SEARCH.shrine][camera]
      sun.position.set(base + (indoors ? -4.2 : -5), indoors ? 4.6 : 14, indoors ? 8 : 6)
      sun.target.position.set(base, indoors ? 0.9 : 0, indoors ? 1 : -1)
      sun.intensity = 1.7
      ambient.intensity = indoors ? 3.6 : 1.7
      field.saturation = indoors ? 0.95 : 0.82
      const lens = field.view.camera
      torch.position.copy(lens.position)
      torch.position.y += 0.16
      torch.intensity = camera === 0 ? 2.4 : 0

      const haunted = effect === 'clingingGod' && !indoors && god !== null
      range.copy(OUT_OF_SIGHT)
      if (god) god.object.scale.setScalar(haunted ? 1 : 0)
      if (haunted && camera === 2) {
        // 祠の奥の木の間に、小さく立っている
        god.object.position.set(SEARCH.shrine + 2.4, forestLevel(2.4, -10.8) - 0.12, -10.8)
        god.object.rotation.set(0, -0.15, 0)
        god.pose('Idle', time * 0.4, true)
        range.set(new Vector3(-0.42, 0, -0.35), new Vector3(0.42, 2.15, 0.35)).translate(god.object.position)
      } else if (haunted) {
        const { brow, smile } = ANOMALY_TIMING.cling
        const seconds = Math.max(clingSeconds(cut, effectSeconds), 0)
        // 映像が替わった瞬間から、レンズの向きに合わせて、手ブレごと貼りついている
        lens.getWorldDirection(ahead)
        ahead.y = 0
        ahead.normalize()
        spot.copy(lens.position).addScaledVector(ahead, CLING.face + CLING.gap)
        god.object.position.set(spot.x, lens.position.y - CLING.eye + 0.035, spot.z)
        god.object.rotation.y = Math.atan2(-ahead.x, -ahead.z)
        god.pose('Cling', Math.min(1.5 + seconds, 3.2), false)
        god.setMorph('eyesWide', 1)
        god.setMorph('browEyesOpen', smooth(brow, brow + 0.9, seconds))
        god.setMorph('smile', 0.9 * smooth(smile, smile + 3, seconds))
        // しがみつかれたカメラが、傾いて小さく震える
        const shake = 0.25 + 0.75 * Math.exp(-seconds * 1.4)
        lens.rotation.z += 0.07 + 0.02 * shake * Math.sin(seconds * 31)
        lens.rotation.x += 0.01 * shake * Math.sin(seconds * 43)
        torch.intensity = 0.42 + 0.1 * shake * Math.sin(seconds * 60)
        range.set(new Vector3(-0.32, 1.18, -0.2), new Vector3(0.32, 1.95, 0.24)).translate(god.object.position)
      }
      refreshShadows(`${camera}`)
    },
    dispose() {},
  }
  return field
}

/** DMY-09: 体育館のドミノ倒し。床に広がる絵・倒れていく列のアップ・最後の階段と鐘をつなぐ。 */
export function createDominoHall(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x1c1e1e, 0.01)
  scene.add(new HemisphereLight(0xf2f4ee, 0x9a8468, 2.5))
  place(scene, createGymnasium(library), [0, 0, 0])
  // 絵の周りで見守る、挑戦した人たち
  scene.add(createBystanders(library, [
    [-3.2, 2.5, 0.2, 0x35507c], [-2.5, 2.3, 0.1, 0x35507c], [-1.8, 2.55, 0, 0x7a3a34], [-0.9, 2.35, 0.1, 0x35507c], [0.1, 2.5, -0.1, 0x35507c],
    [0.9, 2.3, -0.1, 0x7a3a34], [1.7, 2.5, -0.2, 0x35507c], [2.5, 2.35, -0.3, 0x35507c], [3.3, 2.6, -0.5, 0x5a6048], [-4.3, 3.6, 1.1, 0x35507c],
  ]))

  const picture = createDominoes(pictureDominoes([5.4, 2.8], [96, 48], 0.7, 0.046), false)
  picture.object.position.set(-0.2, 0, 5)
  scene.add(picture.object)
  const tones = [0xa8281e, 0xb8862a, 0x2c6a9c, 0x3c8050, 0xb4b6b0]
  const lines = createDominoes([
    ...lineDominoes([[-6.3, 0, 7.1], [-5.5, 0, 7.9], [-6.1, 0, 8.7], [-5.3, 0, 9.3], [-4.6, 0, 9.0], [-3.7, 0, 9.4]], tones, 0.5, 0.036),
    ...lineDominoes([[-5.4, 0, 6.6], [-4.7, 0, 7.4], [-5.2, 0, 8.2], [-4.5, 0, 8.6], [-3.6, 0, 8.4]], [...tones].reverse(), 0.8, 0.036),
  ])
  scene.add(lines.object)

  // 赤い布の台の上の、階段と鐘。右から登って、最後の1個が鐘を打つ
  const goal = new Group()
  addMesh(goal, roundedBox([2.5, 0.42, 0.72], 0.012, 0.7), library.material('cloth', 0x8c2a24), [0.62, 0.21, 0])
  const steps = 9
  const rise = 0.0262
  const paint = brush(0.6)
  const lead = 0.16
  for (let i = 0; i < steps; i++) {
    const right = lead + 0.012 + (steps - i) * 0.052
    const from = i === steps - 1 ? lead - 0.05 : right - 0.052
    paint(goal, roundedBox([right - from, (i + 1) * rise, 0.11], 0.002), i % 2 ? 0x9c7c54 : 0xa88860, [(right + from) / 2, 0.42 + ((i + 1) * rise) / 2, 0])
  }
  const bell = createGoalBell(library)
  place(goal, bell.object, [0, 0.42, 0])
  mergeStatic(goal)
  const climb: DominoSpot[] = []
  const flat = Array.from({ length: 22 }, (_, i) => 1.75 - i * 0.052)
  const start = 0.8
  const [pace, hit] = [0.085, start + 31 * 0.085 + 0.12]
  for (const [i, x] of [...flat, ...Array.from({ length: steps }, (_, k) => lead + (steps - 1 - k) * 0.052)].entries()) {
    const step = Math.max(i - flat.length + 1, 0)
    climb.push({ at: [x, 0.42 + step * rise, 0], turn: -Math.PI / 2, color: new Color(tones[i % tones.length]), fall: start + i * pace, rest: i === flat.length + steps - 1 ? 0.72 : step > 0 || i === flat.length - 1 ? 0.72 : 0.8 })
  }
  const last = createDominoes(climb)
  goal.add(last.object)
  place(scene, goal, [5.1, 0, 4.2], -0.12)
  scene.add(createBystanders(library, [[4.1, 1.0, 0.3, 0x35507c], [5.0, 0.8, 0.1, 0x7a3a34], [5.8, 1.05, -0.1, 0x35507c], [6.8, 0.9, -0.3, 0x5a6048]]))

  createSpot(scene, 0xfff2dc, 90, [2.4, 6, 9.5], [-0.4, 0, 5], 0.72, 18)
  const detail = createSpot(scene, 0xffeed4, 30, [-7.4, 3.4, 7.2], [-4.9, 0, 8.2], 0.5, 10)
  const views: CameraSet = [
    new FieldCamera(40, [0.3, 4.9, 10.4], [0, 0, 5.0], 0.5),
    new FieldCamera(32, [-3.55, 0.3, 10.35], [-4.85, 0.0, 8.3], 0.25),
    new FieldCamera(30, [5.75, 1.02, 6.15], [5.5, 0.62, 4.2], 0.4),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.95,
    saturation: 1,
    update({ time, cut }) {
      const { camera, seconds, page = 0 } = cut
      field.view = views[camera]
      field.view.update(time, seconds)
      // 最後の文では、絵がすっかり現れている
      const done = page >= 5
      picture.update(camera === 0 && !done ? seconds : camera === 1 ? -1 : 99)
      // 4文目は、途中で止まってしまった列
      lines.update(camera === 1 ? seconds + (page === 3 ? 1.6 : 0) : 99, page === 3 ? 94 : undefined)
      last.update(camera === 2 ? seconds : done ? 99 : -1)
      bell.update(camera === 2 ? seconds - hit : -1)
      aimLamp(detail, camera === 2 ? [4.2, 3, 6.6] : [-7.4, 3.4, 7.2], camera === 2 ? [5.4, 0.5, 4.2] : [-4.9, 0, 8.2])
      const falling = seconds < 7 && !(camera === 0 && done)
      refreshShadows(`${camera}:${falling ? Math.floor(seconds * 10) : 'still'}`)
    },
    dispose() {},
  }
  return field
}

/** DMY-10: 鉄道模型の巨大なジオラマ。会場の全景・駅と踏切・山のトンネルを、走る列車と一緒につなぐ。 */
export function createRailwayExhibition(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0x26262a, 0.02)
  const ambient = new HemisphereLight(0xe4e8f0, 0x7c6c58, 1.1)
  scene.add(ambient)
  const height = 0.84
  addMesh(scene, worldBox(16, 0.1, 13, 1.6), library.material('carpet', 0x5c5a5c), [0, -0.05, 0])
  addMesh(scene, worldBox(16, 4, 0.1, 2.4), library.material('interior', 0x8c8a84), [0, 2, -4.2])
  for (const s of [-1, 1]) addMesh(scene, worldBox(0.1, 4, 13, 2.4), library.material('interior', 0x8c8a84), [s * 7, 2, 0])
  // 台を囲む柵と、見に来た人
  const rail = brush(0.35, 0.6)
  for (const [x, z] of [[-3.5, 2.3], [-1.75, 2.3], [0, 2.3], [1.75, 2.3], [3.5, 2.3], [-3.5, -2.3], [3.5, -2.3], [-3.5, 0], [3.5, 0]] as const) {
    rail(scene, new CylinderGeometry(0.018, 0.018, 0.78, 12), 0x8a8c8c, [x, 0.39, z])
    rail(scene, new CylinderGeometry(0.13, 0.14, 0.03, 24), 0x6c6e70, [x, 0.015, z])
  }
  scene.add(createBystanders(library, [[-0.62, -2.8, 0.9, 0x7a5a40], [0.1, -2.9, -0.9, 0x4a5a48], [2.15, -2.75, -1.1, 0x7c3c38], [2.75, -2.5, -1.4, 0x46566a], [-3.95, -0.9, 1.5, 0x4c4c58], [-4.0, 0.5, 1.7, 0x6c5c40], [4.05, -1.1, -1.4, 0x3c4c6c]]))

  const tracks = createTracks()
  place(scene, createRailwayLayout(library, tracks), [0, height, 0])
  const trains = [createModelTrain(tracks[0], 0xaeb2b4, 0x1c4a8c, 8), createModelTrain(tracks[0], 0xb08a3c, 0x7c2420, 6), createModelTrain(tracks[1], 0x9c2c24, 0xb4b0a4, 5)]
  for (const { object } of trains) place(scene, object, [0, height, 0])
  const spot = new Vector3()
  /** 手前の線路の、x の地点までの距離 */
  const reach = (x: number): number => {
    let best = [Infinity, 0]
    for (let d = 0; d < tracks[0].length; d += 0.02) {
      tracks[0].at(d, spot)
      if (spot.z > 0.9 && Math.abs(spot.x - x) < best[0]) best = [Math.abs(spot.x - x), d]
    }
    return best[1]
  }
  /** 奥のトンネルの出口（右の口）までの距離 */
  const mouth = (() => {
    let best = [Infinity, 0]
    for (let d = 0; d < tracks[0].length; d += 0.02) {
      tracks[0].at(d, spot)
      const far = Math.hypot(spot.x + 0.93, spot.z + 1.22)
      if (far < best[0]) best = [far, d]
    }
    return best[1]
  })()
  const gate = reach(LAYOUT.crossing)
  const crossing = createToyCrossing()
  place(scene, crossing.object, [LAYOUT.crossing, height, 1.24])

  createSpot(scene, 0xfff0d8, 70, [2.6, 4.4, 3.4], [-0.2, height, 0], 0.75, 12)
  createSpot(scene, 0xd8e4ff, 26, [-3.6, 3.8, -1.4], [-0.6, height, -0.4], 0.7, 10)
  const views: CameraSet = [
    new FieldCamera(43, [2.7, 2.6, 4.7], [0.05, 1.12, -0.2], 0.5),
    new FieldCamera(30, [-0.05, height + 0.2, 2.1], [-0.72, height + 0.05, 1.0], 0.12),
    new FieldCamera(32, [0.3, height + 0.3, -0.72], [-0.86, height + 0.1, -1.2], 0.12),
  ]
  const atGate = new FieldCamera(28, [1.18, height + 0.17, 1.98], [0.6, height + 0.05, 1.14], 0.12)
  const refreshShadows = createShadowRefresh(scene)
  const speed = 0.3
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.95,
    saturation: 1.02,
    update({ time, cut }) {
      const { camera, seconds, page = 0 } = cut
      const later = camera === 1 && page >= 4
      field.view = later ? atGate : views[camera]
      field.view.update(time, seconds)
      // 映るたびに、列車が見せ場を通る所から走らせる
      const from = camera === 0 ? reach(-1) + 0.4 : camera === 2 ? mouth - 0.45 : later ? gate - 0.85 : reach(-1.5)
      const head = from + seconds * speed
      trains[0].update(head)
      trains[1].update(head + tracks[0].length * 0.5)
      trains[2].update(head * 0.8 + 3.1)
      const past = head - gate
      crossing.update(later ? smooth(-0.8, -0.5, past) * smooth(2.5, 2.2, past) : 0, time)
      refreshShadows(`${camera}:${later}:${Math.floor(seconds * 4)}`)
    },
    dispose() {},
  }
  return field
}

/** DMY-11: 冬のいちご狩り。温室の通路・棚から下がる実のアップ・農園の人への取材をつなぐ。 */
export function createStrawberryHouse(library: SurfaceLibrary): FieldScene {
  const scene = baseScene(0xb4c0c4, 0.012)
  scene.add(new HemisphereLight(0xe4ecf0, 0x8c8c78, 1.7))
  scene.add(createBerryHouse(library))
  const { beds } = BERRY_HOUSE
  const [far, close] = [new Group(), new Group()]
  for (const [i, x] of beds.entries()) {
    // 間近に映る所だけ、葉や実を細かく作る
    const near = i === 1
    place(scene, createBerryBed(library, near ? [-12.6, -1.5] : [-12.6, 1.2], 1310 + i, false), [x, 0, 0])
    if (!near) continue
    place(far, createBerryBed(library, [-1.5, 1.2], 1321, false), [x, 0, 0])
    place(close, createBerryBed(library, [-1.5, 0.9], 1320, true), [x, 0, 0])
  }
  scene.add(far, close)
  const visitors = createBystanders(library, [[-1.62, -3.4, -1.3, 0x7c3c44], [0.2, -4.6, 1.4, 0x4a5c74], [-0.22, -7.4, -1.5, 0x6c6440], [1.58, -5.6, 1.5, 0x5c4a64], [1.62, -8.6, -1.4, 0x46584a]])
  scene.add(visitors)
  const grower = addInterview(scene, library, 'berryGrower', [0.02, 0, -1.55], 0.16, [0.2, 1.13, -0.98], 0x5c7c5c)
  const pack = createBerryPack(1330)
  pack.rotation.x = 0.28
  grower.held.add(pack)
  addSun(scene, 0xffeccc, 2.6, [5, 9, 4], [0, 0.8, -2.5], 6)
  const face = createSpot(scene, 0xfff0dc, 0, [1.3, 2.1, 1.3], [0, 1.45, -1.55], 0.4, 6)
  const views: CameraSet = [
    new FieldCamera(46, [0.28, 1.72, 2.1], [-0.12, 1.12, -4], 0.5),
    new FieldCamera(28, [-0.08, 0.98, 0.42], [-0.66, 0.93, -0.12], 0.2),
    new FieldCamera(35, [0.42, 1.52, 0.66], [0.0, 1.45, -1.55], 0.5),
  ]
  const refreshShadows = createShadowRefresh(scene)
  const field: FieldScene = {
    scene,
    view: views[0],
    exposure: 0.92,
    saturation: 1.04,
    update({ time, cut }) {
      const { camera } = cut
      field.view = views[camera]
      field.view.update(time, cut.seconds)
      grower.person.visible = camera === 2
      visitors.visible = camera !== 1
      close.visible = camera === 1
      far.visible = camera !== 1
      face.intensity = camera === 2 ? 15 : 0
      grower.update(time, camera === 2)
      refreshShadows(`${camera}`)
    },
    dispose() {},
  }
  return field
}
