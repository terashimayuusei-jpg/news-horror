import {
  AdditiveBlending,
  CircleGeometry,
  CylinderGeometry,
  Group,
  HemisphereLight,
  MathUtils,
  type Mesh,
  MeshBasicMaterial,
  MeshStandardNodeMaterial,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  type SpotLight,
  type Scene,
  type Texture,
  type WebGPURenderer,
} from 'three/webgpu'
import { QUALITY } from '../broadcast/broadcastConfig.ts'
import { addSky, baseScene, place } from '../broadcast/fieldKit.ts'
import { addCable, addMesh, clamp01, createSpot, disposeSceneResources, markDynamic, mergeStatic, type SurfaceLibrary, type Vec3, worldBox } from '../broadcast/kit.ts'
import { type AmbushId, AMBUSH_ENDINGS, type Atmosphere, type Traces } from '../anomaly/escalation.ts'
import type { RoadEnding } from '../anomaly/anomalies.ts'
import { createConvenienceStore } from '../broadcast/models/convenienceStore.ts'
import { createLettering } from '../broadcast/models/goods.ts'
import { type Apartment, createApartment } from '../broadcast/models/infrastructure.ts'
import { addRoadside } from '../broadcast/models/neighborhood.ts'
import { createBareTree } from '../broadcast/models/park.ts'
import { OWN_ADDRESS } from '../broadcast/models/postOffice.ts'
import { createBicycle, createNobori, createPlanter, createPostBox, createStreetClock } from '../broadcast/models/props.ts'
import type { SoakedKit } from '../broadcast/models/soakedFigures.ts'
import { createBlockWall, createLanterns, createLightCone, createVendingMachine } from '../broadcast/models/street.ts'
import { clockSeconds } from '../broadcast/tvCanvas.ts'
import { type Area, WALK, type Walker, type WalkPlan } from '../core/walker.ts'
import { createApartmentRear, FLATS, stairLevel } from './apartmentRear.ts'
import { createCarriedBag } from './carriedBag.ts'
import { createTownHouse, HOUSES } from './townHouses.ts'
import { buildRow, createTownKit } from './townKit.ts'
import { createTownShop, SHOP_ROWS, type ShopLook } from './townShops.ts'
import { createSkyline } from './townSkyline.ts'
import { CALM, createTownDress, type TownMood } from './townMood.ts'
import { type Pane, STILL, type TraceCue, type TraceHost, type TraceStop, type Unrest } from './traceKit.ts'
import { createWayAmbush } from './wayAmbush.ts'
import { createOwnBack } from './ownBack.ts'
import { createWayTraces, type WayTraces } from './wayTraces.ts'
import { createPoolPicture, createStreetWorks, LAMP_HEIGHT, type Pole } from './townStreet.ts'

/**
 * 帰り道。X は東、Z は南（m）。
 * 西の道のコンビニを出て東へ → 交差点を南へ、門をくぐって商店街 → 途中を東の枝道へ → もう1つの門を出て、住宅街を南へ → 東の行き止まりの道に、灯荘がある。
 * 通れない道は、柵の先も、同じ並びを繰り返して奥まで続ける
 */
const ROUTE = {
  /** コンビニの正面の中央 */
  store: { x: -31.5, z: 4.6 },
  /** 枝道・行き止まりの道の中央の Z と、住宅街の道の中央の X */
  branch: 32,
  lane: 44,
  end: 63,
  /** 灯荘（FLATS の原点）を置く所 */
  flats: { x: 79, z: 56.8 },
  /** 放送の住宅街と同じ小物を並べる、道の原点の Z */
  roadside: 36,
  /** 通れない所の柵。[x, z, 向き] */
  blocks: [[-41, 0, Math.PI / 2], [0, -30, 0], [0, 50, Math.PI], [44, 14, 0], [44, 82, Math.PI]],
  /** 目の高さ・体の揺れ（m） */
  eye: 1.56,
  bob: 0.02,
  /** 本物の灯の数。近くの街灯へ順に付け替える */
  lights: 3,
  /** 付け替えるときに、明るさが変わる速さ（1秒あたり） */
  fade: 1.6,
  /** 自室のドアに着いたと見なす距離（m） */
  arrive: 0.95,
  /** 鍵を開けるときに立つ、ドアからの距離（m） */
  doorstep: 0.82,
  /** ドアへ向き直ったときの向き（南） */
  facing: Math.PI,
  fov: 55,
} as const

/** 真昼の太陽（ANM-63）。from は、立つ所から見た向き */
const SUN = { color: 0xfff0d8, intensity: 3.4, angle: 0.24, from: [58, 104, 62] } as const

const { stairs, floor, back, rail } = FLATS
const { x: flatX, z: flatZ } = ROUTE.flats
const { branch, lane, end } = ROUTE
const door = FLATS.doors[FLATS.doors.length - 1][1]
/** 道の中央から、歩ける端まで */
const REACH = 2.1

export const WAY_HOME: WalkPlan & { levelAt(x: number, z: number): number; goal: readonly [number, number]; path: readonly (readonly [string, number, number])[] } = {
  start: { x: ROUTE.store.x - 0.6, z: ROUTE.store.z - 1.5, yaw: 0, pitch: WALK.glance },
  areas: [
    // コンビニの前・西の道・交差点から商店街の端まで・枝道・住宅街・行き止まりの道
    { x: [ROUTE.store.x - 4, ROUTE.store.x + 4], z: [0, ROUTE.store.z - 1.2] },
    { x: [-39.6, 2.6], z: [-2.5, 2.5] },
    { x: [-2.6, 2.6], z: [-28.5, 48.5] },
    { x: [-2.6, lane + REACH], z: [branch - 2.6, branch + 2.6] },
    { x: [lane - REACH, lane + REACH], z: [15.5, 80.5] },
    { x: [lane - REACH, 86.2], z: [end - REACH, end + REACH] },
    // 灯荘の前・外階段・2階の廊下
    { x: [flatX + stairs.left + 0.3, flatX - 3.2], z: [flatZ + 0.9, end] },
    { x: [flatX + stairs.left + 0.32, flatX + stairs.right - 0.32], z: [flatZ + rail + 0.4, flatZ + 1.2] },
    { x: [flatX + stairs.left + 0.32, flatX + FLATS.half - 0.4], z: [flatZ + rail + 0.4, flatZ + back - 0.44] },
  ] satisfies Area[],
  levelAt: (x, z) => (x > flatX + stairs.left - 1 && z < flatZ + stairs.foot ? stairLevel(z - flatZ) : 0),
  goal: [flatX + door, flatZ + back],
  /** 曲がり角と、目印になる所。確かめるスクリプトが、順にたどる */
  path: [
    ['road', -16, 0], ['crossing', 0, 0.4], ['arcade', 0, 18], ['turn', 0.3, branch], ['branch', 20, branch], ['lane', lane, branch], ['houses', lane, 48], ['corner', lane, end], ['yard', flatX + stairs.left + 0.6, end - 0.6],
    ['stairs', flatX + (stairs.left + stairs.right) / 2, flatZ + 1], ['landing', flatX + (stairs.left + stairs.right) / 2, flatZ + (back + rail) / 2], ['door', flatX + door, flatZ + back],
  ],
}

/** 足元の材質。足音を替える */
export type Footing = 'road' | 'steel' | 'slab' | 'floor'

/** その日の道の様子 */
export type WayMood = Pick<Atmosphere, 'traces' | 'ambush' | 'struck'>

export interface WayHome {
  scene: Scene
  camera: PerspectiveCamera
  /** walker の立つ所から見た姿にする。turning はドアへ向き直る割合（0〜1）。返すのは、跡が立てる音と、待っていたものに捕まったときの結末 */
  update(time: number, deltaSeconds: number, walker: Pick<Walker, 'x' | 'z' | 'yaw' | 'pitch' | 'distance' | 'pace'>, turning: number, scene: WayMood): { cues: readonly TraceCue[]; caught: RoadEnding | null }
  /** 見逃した異変の跡と、道で待つものを作る。返した地点を順に写すと、増えた物がすべて揃う */
  buildTraces(traces: Traces, ambush: AmbushId | null): Promise<readonly TraceStop[]>
  /** そこには、跡の人が立っているか */
  blocks: WayTraces['blocks']
  /** 道端のテレビに映る、自分の後ろ姿を写す。映るときだけ働く */
  shoot(renderer: WebGPURenderer): void
  /** 自室のドアの前に着いたか */
  isHome(walker: Pick<Walker, 'x' | 'z'>): boolean
  footing(walker: Pick<Walker, 'x' | 'z'>): Footing
  /** 準備のために、すべてを一度ずつ描かせる。返した地点を順に写すと、見える物がすべて揃う */
  readonly stops: readonly TraceStop[]
  resize(aspect: number): void
  dispose(): void
}

/** 見える所だけを描くための区画。…Far は、柵の先の続き */
const SECTIONS = ['west', 'westFar', 'north', 'northFar', 'arcade', 'arcadeFar', 'branch', 'laneNorth', 'laneNorthFar', 'laneSouth', 'laneSouthFar', 'deadEnd', 'rear'] as const
type Section = (typeof SECTIONS)[number]

/** その地点から見える区画か。建物の陰になる所は、描かない */
function isSeen(section: Section, x: number, z: number, level: number): boolean {
  const west = x < -4.6 && z < 5
  const main = Math.abs(x) <= 4.6
  const side = x > 4.6 && x < 38
  const homes = x >= 38 && x < 50
  const dead = x >= 50
  /** 枝道の延長線上にいるか */
  const aligned = Math.abs(z - branch) < 8
  switch (section) {
    case 'west': return west || (main && z < 16)
    case 'westFar': return west || (main && z < 5)
    case 'north': return west || main
    case 'northFar': return main && z < 40
    case 'arcade': return west || main || side || (homes && aligned)
    case 'arcadeFar': return main || (west && x > -9)
    case 'branch': return side || (main && z > -4) || (homes && aligned) || (west && x > -6)
    case 'laneNorth': return side || homes || (main && aligned) || (dead && (x < 57 || level > 1))
    case 'laneNorthFar': return homes || (side && x > 28)
    case 'laneSouth': return side || homes || dead || (main && aligned)
    case 'laneSouthFar': return homes || (side && x > 28)
    case 'deadEnd': return homes || dead
    case 'rear': return dead && x > 64
  }
}

type Facing = 'east' | 'west' | 'north' | 'south'
type Town = Readonly<Record<Section, Group>>

/** 電柱と街灯。灯の本数だけ、下の lamps にも並ぶ */
const POLES = {
  west: [{ at: [-38.2, -3.15], road: 'x', arm: [0, 0.9] }, { at: [-20.2, -3.15], road: 'x', arm: [0, 0.9], tint: 0xffe2b8 }, { at: [-3.5, -3.5], road: 'z', arm: [0.8, 0.8] }],
  westFar: [{ at: [-54, -3.15], road: 'x', arm: [0, 0.9] }, { at: [-71, -3.15], road: 'x', arm: [0, 0.9] }, { at: [-88, -3.15], road: 'x', arm: [0, 0.9], tint: 0xffe2b8 }, { at: [-111, -3.15], road: 'x', arm: [0, 0.9] }],
  north: [{ at: [3.3, -19], road: 'z', arm: [-0.8, 0] }],
  northFar: [{ at: [3.3, -42], road: 'z', arm: [-0.8, 0], tint: 0xffe2b8 }, { at: [3.3, -65], road: 'z', arm: [-0.8, 0] }, { at: [3.3, -88], road: 'z', arm: [-0.8, 0] }],
  laneNorth: [{ at: [47.1, 14.8], road: 'z', arm: [-0.8, 0], tint: 0xffd9a0 }, { at: [47.1, 28.4], road: 'z', arm: [-0.8, 0] }],
  laneNorthFar: [{ at: [47.1, -4], road: 'z', arm: [-0.8, 0] }, { at: [47.1, -27], road: 'z', arm: [-0.8, 0], tint: 0xffd9a0 }, { at: [47.1, -50], road: 'z', arm: [-0.8, 0] }],
  // はじめの2本は、放送の住宅街と同じ位置に立つ
  laneSouth: [{ at: [47.1, 40.2], road: 'z', arm: [-0.8, 0] }, { at: [40.8, 52], road: 'z', arm: [0.8, 0], tint: 0xffd9a0 }, { at: [40.8, 67.8], road: 'z', arm: [0.8, 0] }],
  laneSouthFar: [{ at: [40.8, 91], road: 'z', arm: [0.8, 0], tint: 0xffd9a0 }, { at: [40.8, 114], road: 'z', arm: [0.8, 0] }, { at: [40.8, 137], road: 'z', arm: [0.8, 0] }],
  deadEnd: [{ at: [57, 65.9], road: 'x', arm: [0, -0.8], tint: 0xffd9a0 }, { at: [77.4, 65.9], road: 'x', arm: [0, -0.8] }],
} as const satisfies Partial<Record<Section, readonly Pole[]>>

/** 店や家の列に沿って、縁石・側溝・白線・庭の地面を敷く。line は建物の正面、from〜to はその長さ */
function layEdge(parent: Group, library: SurfaceLibrary, kind: 'shops' | 'arcade' | 'houses', line: number, [from, to]: readonly [number, number], facing: Facing): void {
  const kit = createTownKit(library)
  const out = facing === 'east' || facing === 'south' ? 1 : -1
  const [middle, long] = [(from + to) / 2, to - from]
  const strip = (surface: Parameters<typeof kit.box>[1], tone: number, reach: number, wide: number, high: number): void => {
    const at = line + out * reach
    const across = facing === 'east' || facing === 'west'
    kit.box(parent, surface, tone, across ? [wide, high, long] : [long, high, wide], across ? [at, high / 2, middle] : [middle, high / 2, at], { tile: 1.6 }).castShadow = false
  }
  if (kind === 'houses') {
    strip('gravel', 0x8c8880, 0.95, 1.9, 0.02)
    strip('concrete', 0x8d8c86, 2.15, 0.3, 0.05)
    strip('concrete', 0xb4b4ae, 3.35, 0.13, 0.012)
  } else {
    strip('concrete', 0x8b8a88, 0.35, 0.9, 0.12)
    if (kind === 'shops') strip('concrete', 0xb4b4ae, 1.9, 0.13, 0.012)
  }
}

/** 建物の列と、柵の先の続きを建てる */
function buildTown(library: SurfaceLibrary, town: Town): Pick<TraceHost, 'clear' | 'panes'> {
  const panes: Pane[] = []
  /** 灯のともる窓の場所を、まとめる前に控える */
  const note = (row: Group): void => {
    row.updateMatrixWorld(true)
    row.traverse((part) => {
      if (part.userData.lit) panes.push({ matrix: part.matrixWorld.clone(), size: part.userData.lit })
    })
  }
  const addShops = (parent: Group, looks: readonly ShopLook[], line: number, from: number, facing: Facing, kind: 'shops' | 'arcade' = 'shops'): Group => {
    const row = new Group()
    buildRow(row, looks, (look) => createTownShop(library, look), { line, from, facing })
    note(row)
    layEdge(row, library, kind, line, [from, from + looks.reduce((sum, { wide }) => sum + wide, 0)], facing)
    parent.add(row)
    return row
  }
  const addHouses = (parent: Group, names: readonly (keyof typeof HOUSES)[], line: number, from: number, facing: Facing, shade = 1, bare = false, gone: string | null = null): Group => {
    const row = new Group()
    // gone の家は、敷地だけを残す
    buildRow(row, names.map((name) => HOUSES[name]), (look, i) => names[i] === gone ? new Group() : createTownHouse(library, look, Math.round(line * 7 + from) + i * 13, { shade, bare }), { line, from, facing })
    if (!bare && !gone) note(row)
    if (!bare) layEdge(row, library, 'houses', line, [from, from + names.reduce((sum, name) => sum + HOUSES[name].wide, 0)], facing)
    parent.add(row)
    return row
  }
  /** 列をまとめてから、柵の先へ繰り返す。形も材質も使い回すので、メモリは増えない */
  const repeat = (parent: Group, row: Group, copies: readonly { shift: readonly [number, number]; turned?: boolean }[]): void => {
    row.removeFromParent()
    mergeStatic(row)
    row.traverse(markDynamic)
    for (const { shift: [x, z], turned = false } of copies) {
      const copy = row.clone()
      copy.traverse((part) => {
        part.castShadow = false
      })
      copy.position.set(x, 0, z)
      copy.rotation.y = turned ? Math.PI : 0
      parent.add(copy)
    }
  }

  const S = SHOP_ROWS
  const across = addShops(town.west, S.storeAcross, -4.5, -46, 'south')
  addShops(town.west, S.storeWest, 4.5, -46, 'north')
  addShops(town.west, S.storeEast, 4.5, -26.7, 'north')
  addShops(town.north, S.northWest, -4.5, -39.5, 'east')
  const upper = addShops(town.north, S.northEast, 4.5, -39.5, 'west')
  addShops(town.north, S.crossing, 4.5, -3.3, 'west')
  const main = addShops(town.arcade, S.arcadeWest, -4.4, 4.4, 'east', 'arcade')
  addShops(town.arcade, S.arcadeEast, 4.4, 4.4, 'west', 'arcade')
  addShops(town.arcade, S.arcadeSouthEast, 4.4, 42.6, 'west', 'arcade')
  addShops(town.branch, S.branchNorth, branch - 4.6, 10.6, 'south', 'arcade')
  addShops(town.branch, S.branchSouth, branch + 4.6, 4.4, 'north', 'arcade')

  addHouses(town.laneNorth, ['terrace', 'stucco'], lane - 5.7, 10.3, 'east')
  const north = addHouses(town.laneNorth, ['boxModern', 'oldTiled', 'gableSiding', 'clinicHouse', 'farmhouse'], lane + 5.7, 8.1, 'west')
  // ANM-93 の後は、1軒が欠けた並びに替わる
  const southRow = (gone?: string): Group => addHouses(town.laneSouth, ['brickBase', 'tallNarrow', 'bungalow', 'darkCube', 'twoTone', 'tinShack'], lane - 5.7, 36.4, 'east', 1, false, gone)
  const besideRow = (gone?: string): Group => addHouses(town.deadEnd, ['twoTone', 'stucco'], end - 5.4, 52.2, 'south', 0.84, false, gone)
  const south = southRow()
  addHouses(town.laneSouth, ['greenRoof', 'oldTiled'], lane + 5.7, 67, 'west', 0.86)
  const beside = besideRow()
  mergeStatic(beside)
  markDynamic(beside)
  addHouses(town.deadEnd, ['clinicHouse', 'tinShack', 'gableSiding', 'boxModern'], end + 5.4, 57, 'north', 0.88)
  // 廊下の向こうに見える、裏の通りの家並み
  addHouses(town.rear, ['farmhouse', 'bungalow', 'terrace'], 38.4, 59, 'north', 0.86, true)
  addHouses(town.rear, ['darkCube', 'greenRoof', 'brickBase', 'tallNarrow'], 30, 58, 'south', 0.8, true)

  const loops: readonly [Section, Section, Group, readonly { shift: readonly [number, number]; turned?: boolean }[]][] = [
    ['west', 'westFar', across, [{ shift: [-35.5, 0] }, { shift: [-71, 0] }, { shift: [-92, 0], turned: true }, { shift: [-127.5, 0], turned: true }]],
    ['north', 'northFar', upper, [{ shift: [0, -36.2] }, { shift: [0, -72.4] }, { shift: [0, -79], turned: true }, { shift: [0, -115.2], turned: true }]],
    ['arcade', 'arcadeFar', main, [{ shift: [0, 52.8] }, { shift: [0, 105.6] }, { shift: [0, 114.4], turned: true }, { shift: [0, 167.2], turned: true }]],
    ['laneNorth', 'laneNorthFar', north, [{ shift: [0, -42.6] }, { shift: [0, -85.2] }, { shift: [lane * 2, 18.4], turned: true }, { shift: [lane * 2, -24.2], turned: true }]],
    ['laneSouth', 'laneSouthFar', south, [{ shift: [0, 47.6] }, { shift: [0, 95.2] }, { shift: [lane * 2, 167.2], turned: true }, { shift: [lane * 2, 214.8], turned: true }]],
  ]
  for (const [near, far, row, copies] of loops) {
    repeat(town[far], row, copies)
    town[near].add(row)
  }

  const rows = { lane: { whole: south, build: () => southRow('darkCube') }, beside: { whole: beside, build: () => besideRow('stucco') } }
  const gaps: { lane?: Group; beside?: Group } = {}
  const clear: TraceHost['clear'] = (house, gone) => {
    const { whole, build } = rows[house]
    if (gone && !gaps[house]) {
      const gap = build()
      mergeStatic(gap)
      gaps[house] = markDynamic(gap)
    }
    whole.visible = !gone
    const gap = gaps[house]
    if (gap) gap.visible = gone
  }
  return { clear, panes: () => panes }
}

/** 地面・縁石・横断歩道・マンホール */
function layGround(scene: Scene, library: SurfaceLibrary): Group {
  const kit = createTownKit(library)
  const ground = new Group()
  kit.box(ground, 'asphalt', 0x84868c, [420, 0.2, 420], [18, -0.1, 24], { tile: 2.4 })
  const paving = (x0: number, x1: number, z0: number, z1: number): void => void kit.box(ground, 'paving', 0xa49c90, [x1 - x0, 0.02, z1 - z0], [(x0 + x1) / 2, 0.002, (z0 + z1) / 2], { tile: 2.4 })
  paving(-3.7, 3.7, 4.4, 190)
  paving(3.7, 32.4, branch - 3.7, branch + 3.7)
  kit.box(ground, 'concrete', 0x9a9890, [9.4, 0.03, 2], [ROUTE.store.x, 0.012, ROUTE.store.z - 1], { tile: 1.8 })
  // 交差点の横断歩道と停止線
  for (let i = 0; i < 6; i++) kit.box(ground, 'concrete', 0xb4b4ae, [2.4, 0.012, 0.42], [-7, 0.004, -2.1 + i * 0.84])
  kit.box(ground, 'concrete', 0xb4b4ae, [0.36, 0.012, 2.4], [-9.2, 0.004, -1.25])
  for (const [x, z] of [[-24, 0.6], [-1, -8], [0.8, 12.4], [15, branch + 0.7], [lane - 0.7, 44], [lane + 0.6, 71], [66, end - 0.5]]) {
    kit.form(ground, 'concrete', 0x4a4b4c, new CylinderGeometry(0.33, 0.33, 0.02, 24), [x, 0.008, z])
    kit.form(ground, 'concrete', 0x5e6062, new CylinderGeometry(0.24, 0.24, 0.022, 24), [x, 0.009, z])
  }
  ground.traverse((part) => {
    part.castShadow = false
  })
  mergeStatic(ground)
  scene.add(ground)
  return ground
}

/** 灯荘と、その敷地 */
function buildFlats(library: SurfaceLibrary, { deadEnd, rear }: Town): Apartment {
  const { x, z } = ROUTE.flats
  addMesh(deadEnd, worldBox(17.4, 0.04, 12.6, 2), library.material('concrete', 0x7d7c78), [77.9, 0.012, 53.4])
  const apartment = createApartment(library)
  apartment.setScreenLight(null)
  place(deadEnd, apartment.object, [x, 0, z])
  place(deadEnd, createApartmentRear(library), [x, 0, z])
  // 塀。道の側・左右・裏と、道の突き当たり
  place(deadEnd, createBlockWall(library, 12.4, 1.5), [69.2, 0, 53.4])
  place(deadEnd, createBlockWall(library, 12.4, 1.5), [86.5, 0, 53.4])
  place(deadEnd, createBlockWall(library, 10.4, 1.3), [81.3, 0, 59.6], Math.PI / 2)
  place(deadEnd, createBlockWall(library, 1.8, 1.3), [70.1, 0, 59.6], Math.PI / 2)
  place(rear, createBlockWall(library, 30, 1.4), [73, 0, z - 9.6], Math.PI / 2)
  place(deadEnd, createBlockWall(library, 7.2, 1.9), [88.2, 0, end])
  place(deadEnd, createBicycle(library, 0x3a4a68), [77.6, 0, z + 0.7], Math.PI / 2 + 0.06)
  place(deadEnd, createBicycle(library, 0x6a3a34), [79.9, 0, z + 0.72], Math.PI / 2 - 0.05)
  for (const [i, [tx, tz, high]] of ([[90.2, 60.8, 6.4], [91, 65.4, 5.4]] as const).entries()) place(deadEnd, createBareTree(library, 47 + i, high), [tx, 0, tz])
  place(rear, createBareTree(library, 5, 5.4), [71.2, 0, 46.2])
  return apartment
}

export function createWayHome(library: SurfaceLibrary, environment: Texture, soakedKit: () => SoakedKit, humanPhoto: () => HTMLCanvasElement | null): WayHome {
  const scene = baseScene(0x0c0f16, 0.019)
  scene.environment = environment
  scene.environmentIntensity = 0.5
  // 冬晴れの夜。雨の中継とは違い、道は乾いている
  const sky = addSky(scene, 0x03050a, 0x222938, 0.18)
  const ambient = new HemisphereLight()
  scene.add(ambient)
  const skyline = createSkyline()
  scene.add(skyline.object)

  const town = Object.fromEntries(SECTIONS.map((name) => [name, new Group()])) as Record<Section, Group>
  const poolPicture = createPoolPicture()
  const works = createStreetWorks(library, poolPicture)
  const land = layGround(scene, library)
  const built = buildTown(library, town)
  const apartment = buildFlats(library, town)
  works.poles(town.west, POLES.west)
  works.poles(town.westFar, POLES.westFar, { from: POLES.west[0], far: true })
  works.poles(town.north, POLES.north, { from: POLES.west[2] })
  works.poles(town.northFar, POLES.northFar, { from: POLES.north[0], far: true })
  works.poles(town.laneNorth, POLES.laneNorth)
  works.poles(town.laneNorthFar, POLES.laneNorthFar, { from: POLES.laneNorth[0], far: true })
  works.poles(town.laneSouth, POLES.laneSouth, { from: POLES.laneNorth[1] })
  works.poles(town.laneSouthFar, POLES.laneSouthFar, { from: POLES.laneSouth[2], far: true })
  works.poles(town.deadEnd, POLES.deadEnd, { from: POLES.laneSouth[2] })
  // 町名の札。電柱の、目の高さより少し上に巻いてある
  const plate = new MeshStandardNodeMaterial({ map: createLettering([0.12, 0.5], '#1c3f74', '#c2c6c4', [...OWN_ADDRESS[0]]), roughness: 0.55 })
  for (const [parent, x, z, turn] of [[town.laneNorth, 47.1, 28.4, 0], [town.laneSouth, 47.1, 40.2, Math.PI], [town.laneSouth, 40.8, 52, Math.PI], [town.deadEnd, 57, 65.9, Math.PI]] as const) addMesh(parent, new PlaneGeometry(0.13, 0.54), plate, [x, 1.36, z + Math.cos(turn) * 0.172], [0, turn, 0])

  // ---- 門・柵・道端の物 ----
  place(town.arcade, works.arch(), [0, 0, 4.9])
  place(town.branch, works.arch(), [31.9, 0, branch], Math.PI / 2)
  const blockedAt: readonly Section[] = ['west', 'north', 'arcade', 'laneNorth', 'laneSouth']
  ROUTE.blocks.forEach(([x, z, turn], i) => place(town[blockedAt[i]], works.roadblock(), [x, 0, z], turn))

  place(town.west, createConvenienceStore(library, true), [ROUTE.store.x, 0, ROUTE.store.z], Math.PI)
  place(town.west, createBicycle(library, 0x2f5a8a), [-24.4, 0.12, 4.0], Math.PI / 2 - 0.08)
  place(town.west, createVendingMachine(library, 0xb8bcc0, 8), [-37.4, 0.06, 4.6], Math.PI)
  const arcade = town.arcade
  const post = createPostBox(library)
  place(arcade, post.object, [-3.75, 0.12, 6.6], 0.9)
  const clock = createStreetClock(library)
  place(arcade, clock.object, [3.45, 0.06, 17.2], Math.PI + 0.25)
  const nobori = [20.2, 22, 23.8].map((z) => {
    const flag = createNobori(library, '大売出')
    place(arcade, flag.object, [-3.55, 0.06, z], Math.PI - 0.35)
    return flag
  })
  place(arcade, createBicycle(library, 0x4a5a52), [3.6, 0.12, 12.4], 0.2)
  for (const [x, z, h] of [[-3.8, 10.8, 0.8], [3.8, 11, 0.62], [3.8, 24.4, 0.7], [-3.8, 31, 0.75], [-3.8, 43.8, 0.7]] as const) place(arcade, createPlanter(library, h), [x, 0.12, z])
  // 裏に何かが潜むと、揺れて倒れる（ANM-91）
  const machine = createVendingMachine(library, 0xa8202a, 21)
  mergeStatic(machine)
  place(town.branch, markDynamic(machine), [17.3, 0.12, branch - 4.15], 0)
  place(town.branch, createBicycle(library, 0x8a2f2f), [12, 0.12, branch + 3.85], Math.PI / 2 + 0.1)
  for (const [x, z, h] of [[24.2, branch - 3.9, 0.7], [18, branch + 3.9, 0.8]] as const) place(town.branch, createPlanter(library, h), [x, 0.12, z])
  // 放送の住宅街と同じ小物を、同じ並びで置く。異変の跡が、同じ場所に残るようにするため
  const [signs, clutter] = [new Group(), new Group()]
  const { mirror } = addRoadside(signs, clutter, library, true)
  for (const group of [signs, clutter]) place(town.laneSouth, group, [lane, 0, ROUTE.roadside], Math.PI)
  place(town.laneSouth, createVendingMachine(library, 0xa8202a, 21), [lane - 3.25, 0.05, ROUTE.roadside + 9.6], Math.PI / 2)
  place(town.laneSouth, createBlockWall(library, 8.6, 1.5), [lane + 3.85, 0, 55.2])
  place(town.laneSouth, createBareTree(library, 52, 5.6), [lane + 6, 0, 54.6])

  // ---- 提灯 ----
  const cord = new MeshStandardNodeMaterial({ color: 0x0c0a09, roughness: 0.7 })
  const hang = (parent: Group, rows: readonly number[], along: 'x' | 'z', count: number): ((time: number) => void) => {
    const hung = rows.flatMap((at, row) => {
      const spot = (t: number): Vec3 => {
        const [across, y] = [-4.2 + t * 8.4, 5.1 - 0.55 * 4 * t * (1 - t)]
        return along === 'z' ? [across, y, at] : [at, y, branch + across]
      }
      const [from, to] = along === 'z' ? ([[-4.2, 5.1, at], [4.2, 5.1, at]] as const) : ([[at, 5.1, branch - 4.2], [at, 5.1, branch + 4.2]] as const)
      addCable(parent, from, to, 0.55, 0.012, cord)
      return Array.from({ length: count }, (_, i) => ({ at: spot((i + 0.5) / count), turn: i * 1.3 + row, label: i + row, phase: i * 0.7 + row * 1.9 }))
    })
    const lanterns = createLanterns(library, hung, undefined, false)
    // 近くの灯で影を落とすと、道に丸い影が並ぶ
    lanterns.object.traverse((part) => {
      part.castShadow = false
    })
    parent.add(lanterns.object)
    return lanterns.sway
  }
  const swayMain = hang(town.arcade, [8.6, 14.2, 19.8, 25.4, 38.6, 44.2], 'z', 6)
  const swayBranch = hang(town.branch, [9, 15.4, 21.8], 'x', 6)
  // 柵の先の提灯は、光る粒で足りる
  const paper = new MeshBasicMaterial({ color: 0xc86a34 })
  for (let z = 55; z < 130; z += 6) {
    for (let i = 0; i < 6; i++) {
      const t = (i + 0.5) / 6
      addMesh(town.arcadeFar, new CylinderGeometry(0.15, 0.13, 0.42, 7), paper, [-4.2 + t * 8.4, 4.8 - 2.2 * t * (1 - t), z])
    }
  }

  for (const group of Object.values(town)) {
    mergeStatic(group)
    scene.add(group)
  }

  // ---- 灯。近くの3つだけが本物の灯になり、ほかは光る形と、地面の淡い光で見せる ----
  interface Lamp {
    at: Vec3
    tint: number
    intensity: number
    /** 光る範囲の広さ（ラジアン）と、地面までの高さ */
    angle: number
    height: number
    section: Section
    /** 停電でも消えない、灯荘の廊下の灯か */
    home?: boolean
  }
  const street = (['west', 'north', 'laneNorth', 'laneSouth', 'deadEnd'] as const).flatMap((section) =>
    POLES[section].map(({ at: [x, z], arm: [dx, dz], ...rest }): Lamp => ({ at: [x + dx, LAMP_HEIGHT, z + dz], tint: 'tint' in rest ? rest.tint : 0xe4efff, intensity: 120, angle: 1.12, height: LAMP_HEIGHT, section })))
  // 提灯の列の間に置く
  const festive = (x: number, z: number, section: Section): Lamp => ({ at: [x, 4.4, z], tint: 0xff8a58, intensity: 60, angle: 1.25, height: 4.4, section })
  const corridor = (x: number): Lamp => ({ at: [flatX + x, FLATS.ceiling - 0.12, flatZ + (back + rail) / 2], tint: 0xdcece2, intensity: 15, angle: 1.25, height: FLATS.ceiling - floor, section: 'deadEnd', home: true })
  const porch: Lamp = { at: [flatX + stairs.left - 0.25, 3.7, flatZ + 1.9], tint: 0xffe2b8, intensity: 34, angle: 1.25, height: 3.7, section: 'deadEnd' }
  const lamps: readonly Lamp[] = [
    ...street, festive(0, 11.4, 'arcade'), festive(0, 22.6, 'arcade'), festive(0, 32, 'arcade'), festive(0, 41.4, 'arcade'), festive(12.2, branch, 'branch'), festive(25.4, branch, 'branch'), porch, corridor(FLATS.lamps[0]), corridor(FLATS.lamps[1]),
  ]
  // 階段の上がり口の灯（郵便受けの後ろの柱から張り出す）
  const lantern = new Group()
  const housing = library.material('paintedMetal', 0x6f7476, 0.6)
  addMesh(lantern, worldBox(0.34, 0.09, 0.24), housing, [0, 0.08, 0])
  addMesh(lantern, worldBox(0.28, 0.05, 0.18), new MeshBasicMaterial({ color: porch.tint }), [0, 0.02, 0]).castShadow = false
  addMesh(lantern, worldBox(0.05, 0.05, 1), housing, [0, 0.12, 0.45])
  addMesh(lantern, new CylinderGeometry(0.04, 0.045, porch.height + 0.16, 14), housing, [0, 0.14 - (porch.height + 0.16) / 2, 0.95])
  place(town.deadEnd, lantern, porch.at, -Math.PI * 0.75)

  const pools = lamps.map(({ at, tint, height, angle, section }) => {
    const material = new MeshBasicMaterial({ map: poolPicture, color: tint, transparent: true, blending: AdditiveBlending, depthWrite: false })
    const pool = addMesh(scene, new CircleGeometry(height * Math.tan(angle) * 0.62, 28).rotateX(-Math.PI / 2), material, [at[0], at[1] - height + 0.03, at[2]])
    pool.castShadow = pool.receiveShadow = false
    pool.renderOrder = 2
    return { pool, material, section }
  })
  const cones: { cone: Object3D; section: Section }[] = street.map(({ at, tint, height, section }) => {
    const cone = markDynamic(createLightCone(height * 0.62, height, tint, 0.1))
    cone.position.set(...at)
    scene.add(cone)
    return { cone: cone.children[0] as Mesh, section }
  })

  interface Slot {
    light: SpotLight
    lamp: number
    level: number
  }
  const slots: Slot[] = Array.from({ length: ROUTE.lights }, (_, i) => {
    const light = createSpot(scene, 0xffffff, 0, [0, 5, 0], [0, 0, 0], 1.12, 20)
    const size = Math.min(QUALITY.shadowMapSize, 1024)
    light.shadow.mapSize.set(size, size)
    light.shadow.autoUpdate = false
    return { light, lamp: i, level: 0 }
  })
  const move = (slot: Slot, index: number): void => {
    const { at, tint, angle, height } = lamps[index]
    slot.lamp = index
    slot.light.color.set(tint)
    slot.light.angle = angle
    slot.light.position.set(...at)
    slot.light.target.position.set(at[0], at[1] - height, at[2])
    slot.light.shadow.needsUpdate = true
  }
  slots.forEach((slot, i) => move(slot, i))
  // コンビニとコインランドリーは、近いほうだけに灯を置く。ランドリーは、窓に照り返しの点が出ない高さにする
  const shine = { color: 0xeaf2ff, intensity: 26 }
  const window = new PointLight(shine.color, shine.intensity, 15, 1.7)
  scene.add(window)

  const camera = new PerspectiveCamera(ROUTE.fov, 1, 0.06, 900)
  camera.rotation.order = 'YXZ'
  scene.add(camera)

  const bag = createCarriedBag().object
  bag.traverse((part) => {
    part.castShadow = false
  })
  scene.add(bag)

  /** いま近くにある灯から順に、番号を並べる。階が違う灯は、遠いものとして数える */
  const nearest = (x: number, y: number, z: number): number[] =>
    lamps
      .map(({ at, height }, index) => ({ index, far: Math.hypot(at[0] - x, at[2] - z) + Math.abs(at[1] - height - y) * 2 }))
      .sort((a, b) => a.far - b.far)
      .slice(0, ROUTE.lights)
      .map(({ index }) => index)

  const stops = [
    { ...WAY_HOME.start },
    { x: -30, z: 0, yaw: Math.PI / 2 },
    { x: -20, z: 0, yaw: -Math.PI / 2 },
    { x: 0, z: 0, yaw: 0 },
    { x: 0, z: 0, yaw: Math.PI },
    { x: 0, z: 26, yaw: Math.PI },
    { x: 2, z: branch, yaw: -Math.PI / 2 },
    { x: 20, z: branch, yaw: -Math.PI / 2 },
    { x: lane, z: branch, yaw: 0 },
    { x: lane, z: branch + 2, yaw: Math.PI },
    { x: lane, z: end, yaw: Math.PI },
    { x: lane + 4, z: end, yaw: -Math.PI / 2 },
    { x: flatX + (stairs.left + stairs.right) / 2, z: flatZ + 1.1, yaw: 0 },
    { x: WAY_HOME.goal[0] - 5, z: WAY_HOME.goal[1] - 0.7, yaw: -Math.PI / 2 },
    { x: WAY_HOME.goal[0] - 3, z: WAY_HOME.goal[1] - 0.7, yaw: 0 },
  ]
  const mood: TownMood = { ...CALM }
  const dress = createTownDress(scene, [land, ...Object.values(town)], skyline.object, sky, ambient, apartment.setScreenLight)
  const mine = createOwnBack(library, scene)
  const unrest: Unrest = { ...STILL }
  const host: TraceHost = { library, scene, town, monitor: mine.monitor, machine, unrest, post, nobori, mirror, mood, tour: stops, soaked: soakedKit, humanPhoto, ...built }
  const traced = createWayTraces(host)
  const lurking = createWayAmbush(host, camera)
  /** 真昼の太陽。街灯の灯の1つを、遠くへ移して使う */
  const daylight = (light: SpotLight, x: number, z: number): void => {
    const [px, pz] = [Math.round(x / 6) * 6, Math.round(z / 6) * 6]
    light.intensity = SUN.intensity
    if (light.target.position.x === px && light.target.position.z === pz && light.decay === 0) return
    light.color.setHex(SUN.color)
    light.angle = SUN.angle
    light.decay = 0
    light.distance = 0
    light.target.position.set(px, 0, pz)
    light.position.set(px + SUN.from[0], SUN.from[1], pz + SUN.from[2])
    light.shadow.camera.near = 70
    light.shadow.camera.far = 210
    light.shadow.camera.updateProjectionMatrix()
    light.shadow.needsUpdate = true
  }

  /** 抜け落ちた地面の上には、敷いた光を残さない */
  const overGap = ([x, , z]: Vec3): boolean => {
    const { chasm } = mood
    return chasm !== null && x > chasm.x[0] - 5 && x < chasm.x[1] + 5 && z > chasm.z[0] - 5 && z < chasm.z[1] + 5
  }

  let settled = false
  let clockAt = -Infinity
  return {
    scene,
    camera,
    stops,
    async buildTraces(traces, ambush) {
      return [...traced.build(traces), ...(await lurking.build(ambush))]
    },
    blocks: traced.blocks,
    shoot: (renderer) => mine.shoot(renderer, bag),
    update(time, deltaSeconds, walker, turning, { traces, ambush, struck }) {
      const { distance, pace } = walker
      // 着いたら、ドアの正面へ寄る
      const x = MathUtils.lerp(walker.x, WAY_HOME.goal[0], turning)
      const z = MathUtils.lerp(walker.z, WAY_HOME.goal[1] - ROUTE.doorstep, turning)
      const level = WAY_HOME.levelAt(x, z)

      for (const name of SECTIONS) town[name].visible = isSeen(name, x, z, level)
      if (town.arcade.visible) swayMain(time)
      if (town.branch.visible) swayBranch(time)
      works.update(time)
      skyline.update(time)
      // 放送が始まる少し前の時刻を指す
      if (time - clockAt > 1 || time < clockAt) {
        clockAt = time
        clock.setTime(clockSeconds(0) - 900 + time % 600)
      }

      // 歩き始める前は、灯をすぐに付け替える。準備のときに、すべての灯の影を1度ずつ描く意味もある
      if (distance === 0) settled = false
      const wanted = nearest(x, level, z)
      for (const slot of slots) {
        const stays = wanted.includes(slot.lamp)
        slot.level = clamp01(slot.level + (stays ? 1 : -1) * ROUTE.fade * deltaSeconds)
        if (!stays && (slot.level === 0 || !settled)) {
          const next = wanted.find((index) => !slots.some(({ lamp }) => lamp === index))
          if (next !== undefined) move(slot, next)
        }
        if (!settled) slot.level = 1
        slot.light.intensity = lamps[slot.lamp].intensity * slot.level
      }
      settled = true
      const laid = traced.update(deltaSeconds, walker, traces, Math.atan(Math.tan(MathUtils.degToRad(ROUTE.fov / 2)) * camera.aspect))
      const { restarted, cues, view } = laid
      const stage = ambush && ambush in traces ? Math.min(traces[ambush as keyof Traces] ?? 1, 2) : 1
      const caught = lurking.walk(ambush, view, stage, struck !== null, restarted) && ambush ? AMBUSH_ENDINGS[ambush] : null
      if (restarted) dress.wear(mood)
      mine.follow(walker, level)
      if (laid.moved) for (const { light } of slots) light.shadow.needsUpdate = true
      if (mood.noon) daylight(slots[0].light, x, z)
      else if (slots[0].light.decay === 0) {
        // 夜へ戻す
        Object.assign(slots[0].light, { decay: 1.6, distance: 20 })
        slots[0].light.shadow.camera.near = 0.1
        move(slots[0], slots[0].lamp)
      }
      // 停電の間も、灯荘の廊下の灯だけは残る
      if (!mood.power) for (const { light, lamp } of slots) if (!lamps[lamp].home) light.intensity = 0
      // 足音が近づくたびに、街灯が弱まる（ANM-45）
      const lit = 1 - unrest.dark
      if (!mood.noon) for (const { light } of slots) light.intensity *= lit
      pools.forEach(({ pool, material, section }, i) => {
        const real = slots.find(({ lamp }) => lamp === i)?.level ?? 0
        material.opacity = (1 - real) * lit
        pool.visible = real < 1 && town[section].visible && !mood.noon && (mood.power || lamps[i].home === true) && !overGap(lamps[i].at)
      })
      for (const { cone, section } of cones) cone.visible = town[section].visible && !mood.noon && mood.power && lit > 0.5
      const bulb = unrest.lamp ?? traced.bulb(x)
      window.color.set(bulb ? (bulb.tint ?? 0xffc47e) : shine.color)
      window.intensity = unrest.lamp ? unrest.lamp.intensity : mood.power ? (bulb?.intensity ?? shine.intensity) * lit : 0
      if (bulb) window.position.set(...bulb.at)
      else if (x < -15) window.position.set(ROUTE.store.x, 2.45, ROUTE.store.z - 1.2)
      else window.position.set(2.2, 3.9, 0)

      // 1歩ごとに沈み、左右へ揺れる
      const step = (distance / 0.74) * Math.PI
      const weight = Math.min(pace / 2, 1)
      const bob = -Math.abs(Math.sin(step)) * ROUTE.bob * weight
      const swayX = Math.cos(step) * ROUTE.bob * 0.5 * weight
      const off = walker.yaw - ROUTE.facing
      const yaw = ROUTE.facing + Math.atan2(Math.sin(off), Math.cos(off)) * (1 - turning)
      camera.position.set(x + Math.cos(yaw) * swayX, level + ROUTE.eye + bob, z - Math.sin(yaw) * swayX)
      camera.rotation.set(walker.pitch * (1 - turning) - 0.12 * turning, yaw, Math.cos(step) * 0.0022 * weight)
      // 袋は、体の右に提げる。見下ろすと見える
      const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
      const [side, ahead] = [0.15, 0.46]
      bag.position.set(x + side * cos - ahead * sin, level + ROUTE.eye - 0.8 + bob * 1.5, z - side * sin - ahead * cos)
      bag.rotation.set(Math.sin(step) * 0.05 * weight + Math.sin(time * 1.3) * 0.01, yaw, Math.cos(step) * 0.04 * weight, 'YXZ')
      // 地面の揺れ
      const quake = unrest.shake
      if (quake > 0.001) {
        camera.position.y += Math.sin(time * 61) * 0.035 * quake
        camera.position.x += Math.sin(time * 47) * 0.02 * quake
        camera.rotation.z += Math.sin(time * 39) * 0.018 * quake
      }
      bag.visible = struck === null
      if (struck !== null && ambush) {
        const near = lurking.strike(ambush, struck, { at: [x, level + ROUTE.eye, z], yaw, pitch: walker.pitch }, stage)
        window.color.set(near.tint ?? shine.color)
        window.intensity = near.intensity
        window.position.set(...near.at)
      }
      return { cues, caught }
    },
    isHome({ x, z }) {
      return WAY_HOME.levelAt(x, z) > floor - 0.01 && Math.hypot(x - WAY_HOME.goal[0], z - WAY_HOME.goal[1]) < ROUTE.arrive
    },
    footing({ x, z }) {
      const level = WAY_HOME.levelAt(x, z)
      return level === 0 ? 'road' : level < floor - 0.001 ? 'steel' : 'slab'
    },
    resize(aspect) {
      camera.aspect = aspect
      camera.updateProjectionMatrix()
    },
    dispose() {
      mine.dispose()
      disposeSceneResources(scene)
    },
  }
}
