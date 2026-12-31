import { CylinderGeometry, DoubleSide, Group, MeshBasicMaterial, MeshStandardNodeMaterial, type Object3D, SphereGeometry } from 'three/webgpu'
import { addMesh, markDynamic, mergeStatic, type Vec3 } from '../broadcast/kit.ts'
import { createFootprints, createWetSole, type Step, walk } from '../broadcast/models/footprints.ts'
import { createOpenManhole, type SoakedFigure } from '../broadcast/models/soakedFigures.ts'
import { createDevouredHouse, createDraggedBlood } from '../broadcast/models/stormTown.ts'
import { type Trace, type TraceHost, turnBetween } from './traceKit.ts'

/** ANM-50 の列。at は立つ所と向き。向きは、南が 0、東が π/2 */
const WADERS = {
  /** 一夜明けた日: 商店街のマンホールから上がり、南へ歩く列。1人目は、まだ腰まで中にいる */
  arcade: { hole: [0.8, 12.4], at: [[0.8, 12.4], [1.45, 14.7], [1.62, 16.6], [1.4, 18.8], [1.66, 20.7], [1.5, 22.9], [1.7, 25.2]], turn: 0, sunk: 0.84 },
  /** 二夜明けた日: 灯荘の前の道に並び、204号室の窓を見上げる列 */
  yard: { at: [[56.4, 64.4], [59.1, 64.55], [61.6, 64.3], [64.2, 64.5], [66.6, 64.35], [69, 64.45], [71.2, 61.2]], turn: Math.PI / 2 },
  /** 204号室の窓 */
  window: [83.4, 4.1, 57],
  /** 見ていない間に進む長さ（m）と、その回数の上限 */
  pace: 0.62,
  limit: 4,
  /** 進むまでに、目を離している秒数と、その間に自分が歩く長さ（m） */
  unseen: 0.5,
  between: 2,
  /** この間の距離にいるときだけ、進む（m） */
  near: 2.3,
  far: 15,
  /** 体から、頭だけを向けられる限り */
  neck: 1.25,
  /** ぶつからないように避ける半径（m） */
  girth: 0.42,
} as const

/** ANM-93 の家。一夜明けると住宅街の1軒、二夜明けると灯荘の隣が食われる */
const DEVOURED = {
  lane: { at: [38.3, 65.2], turn: Math.PI / 2, blood: [40.75, 65.5], width: 7.2 },
  beside: { at: [64, 57.5], turn: 0, blood: [63.6, 60], width: 7.6 },
  depth: 6.3,
  /** 家の奥で切れずに残り、噛まれるたびに揺れる裸電球の位置（家の座標）と、明るさ */
  bulb: [-0.6, 2.35, -1.3],
  glow: 17,
  /** 血の跡の、幅と長さ（m）と、地面からの高さ */
  trail: [1.5, 4.4, 0.062],
  /** 噛む音が届く距離と、近づくと止む距離（m）。噛む間隔（秒） */
  hearing: 34,
  hush: 9.5,
  chewEvery: [2.1, 4.6],
} as const

interface Wader {
  figure: SoakedFigure
  x: number
  z: number
  steps: number
  unseen: number
  /** 前に進んだときの、自分の歩いた長さ */
  walked: number
  turned: boolean
  still: boolean
}

/** ANM-50: 川から上がった、濡れた人の列。見ている間は動かず、目を離すと一歩だけ進んで、こちらを向いている */
export function createWadersTrace({ library, soaked, town: { arcade, deadEnd } }: TraceHost): Trace {
  const rows: { object: Group; waders: Wader[] }[] = []
  const build = (stage: number): void => {
    const object = markDynamic(new Group())
    const waders = (stage === 1 ? WADERS.arcade : WADERS.yard).at.map(([x, z], i): Wader => {
      const figure = soaked().create(i)
      object.add(figure.object)
      return { figure, x, z, steps: 0, unseen: 0, walked: 0, turned: false, still: false }
    })
    const up: Vec3 = [0, 1, 0]
    const [hx, hz] = WADERS.arcade.hole
    const trail: Step[] = stage === 1
      ? [
          ...walk({ from: [hx + 0.35, 0.02, hz + 0.6], to: [1.62, 0.02, 25.4], normal: up, stride: 0.42, spread: 0.1 }),
          ...walk({ from: [hx + 0.75, 0.02, hz + 1.1], to: [1.2, 0.02, 24.6], normal: up, stride: 0.46, spread: 0.11 }),
        ]
      : [
          ...walk({ from: [46.4, 0.02, 63.4], to: [69.4, 0.02, 64.4], normal: up, stride: 0.44, spread: 0.1 }),
          ...walk({ from: [47.2, 0.02, 64.2], to: [68.2, 0.02, 64.7], normal: up, stride: 0.47, spread: 0.11 }),
        ]
    const sole = new MeshStandardNodeMaterial({ color: 0x050608, map: createWetSole(), transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.12 })
    const prints = createFootprints(sole, 0.25, trail)
    prints.setCount(trail.length)
    prints.mesh.renderOrder = 1
    object.add(prints.mesh)
    if (stage === 1) {
      const hole = markDynamic(createOpenManhole(library))
      hole.position.set(hx, 0, hz)
      object.add(hole)
    }
    ;(stage === 1 ? arcade : deadEnd).add(object)
    rows[stage] = { object, waders }
  }
  const posed = (stage: number, wader: Wader, look: { yaw: number; pitch: number } | null): void => {
    const { object, look: turnHead } = wader.figure
    const { turn } = stage === 1 ? WADERS.arcade : WADERS.yard
    const [wx, wy, wz] = WADERS.window
    const gaze = stage === 2 ? { yaw: turnBetween(turn, Math.atan2(wx - wader.x, wz - wader.z)), pitch: Math.atan2(wy - 1.5, Math.hypot(wx - wader.x, wz - wader.z)) } : { yaw: 0, pitch: -0.08 }
    const { yaw, pitch } = look ?? gaze
    const { neck } = WADERS
    object.position.set(wader.x, wader.still ? -WADERS.arcade.sunk : 0, wader.z)
    // 首だけでは向けない分は、体ごと向き直る
    const twist = yaw - Math.max(-neck, Math.min(neck, yaw))
    object.rotation.y = turn + twist * 0.9
    turnHead(Math.max(-neck, Math.min(neck, yaw)), pitch)
  }
  return {
    build(stage) {
      if (rows[stage]) return []
      build(stage)
      return stage === 1 ? [{ x: 0, z: 8, yaw: Math.PI }, { x: 0.2, z: 30, yaw: 0 }] : [{ x: 50, z: 63, yaw: -Math.PI / 2 }, { x: 72, z: 63, yaw: Math.PI / 2 }]
    },
    show(stage) {
      rows.forEach(({ object, waders }, at) => {
        const spots = (at === 1 ? WADERS.arcade : WADERS.yard).at
        waders.forEach((wader, i) => {
          Object.assign(wader, { x: spots[i][0], z: spots[i][1], steps: 0, unseen: 0, walked: 0, turned: false, still: at === 1 && i === 0 })
          posed(at, wader, null)
        })
        object.visible = at === stage
      })
    },
    update(view, stage) {
      const { pace, limit, unseen, between, near, far } = WADERS
      const { turn } = stage === 1 ? WADERS.arcade : WADERS.yard
      for (const wader of rows[stage]?.waders ?? []) {
        const away = view.away(wader.x, wader.z)
        wader.unseen = view.hidden(wader.x, wader.z) ? wader.unseen + view.delta : 0
        if (wader.unseen < unseen || away > far || away < near || view.distance - wader.walked < between) continue
        if (wader.turned && wader.steps >= limit) continue
        view.cue('wetStep', wader.x, wader.z, Math.min(1, 3 / away))
        // 目を離すと、一歩だけ進み、こちらを向いている
        wader.walked = view.distance
        wader.turned = true
        if (!wader.still && wader.steps < limit) {
          wader.steps += 1
          const [sx, sz] = [Math.sin(turn) * pace, Math.cos(turn) * pace]
          if (stage === 1 || wader.x + sx < 72) [wader.x, wader.z] = [wader.x + sx, wader.z + sz]
        }
        posed(stage, wader, { yaw: turnBetween(turn, Math.atan2(view.x - wader.x, view.z - wader.z)), pitch: Math.atan2(1.56 - (wader.still ? 0.7 : 1.53), away) })
        view.moved()
      }
    },
    blocks: (x, z, stage) => rows[stage]?.waders.some((wader) => Math.hypot(wader.x - x, wader.z - z) < WADERS.girth) ?? false,
  }
}

/** ANM-93: 食い荒らされた近所の家。奥から噛み砕く音がして、近づくと、息を潜めるように止む */
export function createDevouredTrace({ library, clear, town: { laneSouth, deadEnd } }: TraceHost): Trace {
  const houses: { stage: number; object: Object3D }[] = []
  const buildHouse = (stage: number, parent: Group, { at, turn, blood, width }: { at: readonly [number, number]; turn: number; blood: readonly [number, number]; width: number }, seed: number): void => {
    const object = new Group()
    const house = createDevouredHouse(library, { seed, width, depth: DEVOURED.depth, eaten: false })
    house.position.set(at[0], 0, at[1])
    house.rotation.y = turn
    const [wide, long, lift] = DEVOURED.trail
    const trail = createDraggedBlood(wide, long)
    trail.position.set(blood[0], lift, blood[1])
    trail.rotation.y = turn
    const [bx, by, bz] = DEVOURED.bulb
    addMesh(house, new SphereGeometry(0.045, 14, 10), new MeshBasicMaterial({ color: 0xffdca8 }), [bx, by, bz]).castShadow = false
    addMesh(house, new CylinderGeometry(0.006, 0.006, 1.1, 5), new MeshBasicMaterial({ color: 0x080706 }), [bx, by + 0.58, bz]).castShadow = false
    object.add(house, trail)
    mergeStatic(object)
    parent.add(markDynamic(object))
    houses.push({ stage, object })
  }
  /** 二夜明けて、土台と柱の根元だけになった、住宅街の家 */
  const buildStump = (): void => {
    const { at, turn, width } = DEVOURED.lane
    const object = createDevouredHouse(library, { seed: 2105, width, depth: DEVOURED.depth, eaten: true })
    object.position.set(at[0], 0, at[1])
    object.rotation.y = turn
    mergeStatic(object)
    laneSouth.add(markDynamic(object))
    houses.push({ stage: 2, object })
  }
  const lairOf = (stage: number): typeof DEVOURED.lane | typeof DEVOURED.beside => (stage === 1 ? DEVOURED.lane : DEVOURED.beside)
  let clock = 0
  let nextChew = 0
  /** 最後に噛む音がした時刻 */
  let chewed = -Infinity
  return {
    build(stage) {
      if (houses.some((house) => house.stage === stage)) return []
      if (stage === 1) buildHouse(1, laneSouth, DEVOURED.lane, 2101)
      else {
        buildStump()
        buildHouse(2, deadEnd, DEVOURED.beside, 2109)
      }
      return [{ x: 44, z: 54, yaw: Math.PI }, { x: 44, z: 65, yaw: Math.PI / 2 }, { x: 56, z: 63, yaw: -Math.PI / 2 }]
    },
    show(stage) {
      for (const house of houses) house.object.visible = house.stage === stage
      clear('lane', stage > 0)
      clear('beside', stage > 1)
      ;[clock, nextChew, chewed] = [0, 0, -Infinity]
    },
    update(view, stage) {
      clock = view.clock
      if (clock < nextChew) return
      const { hearing, hush, chewEvery } = DEVOURED
      const [px, pz] = lairOf(stage).at
      const away = view.away(px, pz)
      if (away < hearing && away > hush) {
        chewed = clock
        view.cue('chew', px, pz, (1 - away / hearing) ** 1.4)
      }
      nextChew = clock + chewEvery[0] + Math.random() * (chewEvery[1] - chewEvery[0])
    },
    bulb(x, stage) {
      if (x < 36) return null
      const lair = lairOf(stage)
      const [bx, by, bz] = DEVOURED.bulb
      const [sin, cos] = [Math.sin(lair.turn), Math.cos(lair.turn)]
      const since = clock - chewed
      const shaken = since < 1.6 && Math.sin(since * 41) * Math.sin(since * 17) > 0.25 ? 0.25 : 1
      return { at: [lair.at[0] + bx * cos + bz * sin, by, lair.at[1] - bx * sin + bz * cos], intensity: DEVOURED.glow * shaken }
    },
  }
}
