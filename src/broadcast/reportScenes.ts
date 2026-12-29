import {
  Box3,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  MathUtils,
  MeshStandardNodeMaterial,
  type Object3D,
  PlaneGeometry,
  PointLight,
  type Scene,
  Vector3,
} from 'three/webgpu'
import { projectUv } from '../scene/shapes.ts'
import { ANOMALY_TIMING, QUALITY } from './broadcastConfig.ts'
import { addSky, baseScene, type FieldScene, place, track } from './fieldKit.ts'
import { addCable, addMesh, type CameraSet, createSpot, FieldCamera, freezeShadows, markDynamic, smooth, type SurfaceLibrary, type Vec3, worldBox } from './kit.ts'
import { createBuriedHead, createInterviewee, type IntervieweeId, type IntervieweeModel, SHELF_PALLOR } from './models/characters.ts'
import { createCabbageField, createCabbageHead, createGreenhouse, createKeiTruck, createMountains, createReporterMic, createSingleCabbage, createTreeLine } from './models/farm.ts'
import { createFootprints, createSnowSole, walk } from './models/footprints.ts'
import { createFlakes, createLodge, createSnowFence, createSnowField, createSnowGauge, createSnowShovel, createSnowyWood, HIGHLAND, snowLevel } from './models/highland.ts'
import { createBookCart, createCeilingPanel, createNightNotice, createPottedPlant, createReadingTable, createShelfRow, SHELF, type ShelfGap } from './models/library.ts'
import { createBareTree, createStraw } from './models/park.ts'
import { createPedestrian } from './models/people.ts'
import { createDrainHair, createFoamTube, createFrozenSink, createHouseBack, createIcicleRow, createIcyPail } from './models/plumbing.ts'
import { createBookbinder } from './models/props.ts'
import { createBlockWall, createHouse, createOutdoorUnit, createUtilityPole } from './models/street.ts'
import { createRandom } from './textures.ts'
import { speechLevel } from './tvCanvas.ts'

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
