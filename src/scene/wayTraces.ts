import { CylinderGeometry, DoubleSide, Group, MeshBasicMaterial, MeshStandardNodeMaterial, type Object3D, SphereGeometry } from 'three/webgpu'
import type { Traces } from '../anomaly/escalation.ts'
import { addMesh, markDynamic, mergeStatic, type SurfaceLibrary, type Vec3 } from '../broadcast/kit.ts'
import { createFootprints, createWetSole, type Step, walk } from '../broadcast/models/footprints.ts'
import { createOpenManhole, type SoakedFigure, type SoakedKit } from '../broadcast/models/soakedFigures.ts'
import { createDevouredHouse, createDraggedBlood } from '../broadcast/models/stormTown.ts'
import type { Walker } from '../core/walker.ts'

/** 見逃した異変が、翌日の帰り道に残す跡。段階（眠った回数）が進むほど、灯荘に近づく。座標は帰り道のもの */
const TRACES = {
  /** ANM-50 の列。at は立つ所と向き。向きは、南が 0、東が π/2 */
  waders: {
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
    /** 画面の端から、見えないと見なすまでの余白（ラジアン） */
    margin: 0.14,
    /** 体から、頭だけを向けられる限り */
    neck: 1.25,
    /** ぶつからないように避ける半径（m） */
    girth: 0.42,
  },
  /** ANM-93 の家。一夜明けると住宅街の1軒、二夜明けると灯荘の隣が食われる */
  devoured: {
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
  },
} as const

/** 跡が立てる音。pan は左右（-1〜1）、level は大きさ（0〜1） */
export interface TraceCue {
  kind: 'wetStep' | 'chew'
  pan: number
  level: number
}

/** 跡を入れる区画と、食われた家の代わりに隠す、普段の家並み */
export interface TraceHost {
  arcade: Group
  laneSouth: Group
  deadEnd: Group
  /** その家だけを欠いた並びに替える。初めて呼ばれたときに作る */
  clear(house: 'lane' | 'beside', gone: boolean): void
}

export interface WayTraces {
  /** この跡に要る物を作る。準備で写しておく地点を返す。すべて作ってあれば空 */
  build(traces: Traces): readonly { x: number; z: number; yaw: number }[]
  /** 作ってある跡だけを見せる。moved は、影を描き直すべきか */
  update(deltaSeconds: number, walker: Pick<Walker, 'x' | 'z' | 'yaw' | 'distance'>, traces: Traces, halfView: number): { moved: boolean; cues: readonly TraceCue[] }
  /** 食われた家に残る電球。帰り道に1つだけある点の灯を、近くにいる間だけ、ここへ移す */
  bulb(x: number): { at: Vec3; intensity: number } | null
  /** そこには、人が立っているか */
  blocks(x: number, z: number): boolean
}

const turnBetween = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from))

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

export function createWayTraces(library: SurfaceLibrary, kitOf: () => SoakedKit, host: TraceHost): WayTraces {
  const built = new Set<string>()
  const keyOf = (name: keyof Traces, stage: number): string => `${name}/${Math.min(stage, 2)}`
  const rows: { key: string; object: Group; waders: Wader[]; turn: number; gazing: boolean }[] = []
  const houses: { key: string; object: Object3D }[] = []

  const sole = (): MeshStandardNodeMaterial => {
    const water = createWetSole()
    return new MeshStandardNodeMaterial({ color: 0x050608, alphaMap: null, map: water, transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.12 })
  }

  const buildRow = (key: string, parent: Group, spots: readonly (readonly [number, number])[], turn: number, gazing: boolean, trail: readonly Step[]): Group => {
    const object = markDynamic(new Group())
    const kit = kitOf()
    const waders = spots.map(([x, z], i): Wader => {
      const figure = kit.create(i)
      object.add(figure.object)
      return { figure, x, z, steps: 0, unseen: 0, walked: 0, turned: false, still: false }
    })
    const prints = createFootprints(sole(), 0.25, trail)
    prints.setCount(trail.length)
    prints.mesh.renderOrder = 1
    object.add(prints.mesh)
    parent.add(object)
    rows.push({ key, object, waders, turn, gazing })
    return object
  }

  const buildHouse = (key: string, parent: Group, { at, turn, blood, width }: { at: readonly [number, number]; turn: number; blood: readonly [number, number]; width: number }, seed: number): void => {
    const object = new Group()
    const house = createDevouredHouse(library, { seed, width, depth: TRACES.devoured.depth, eaten: false })
    house.position.set(at[0], 0, at[1])
    house.rotation.y = turn
    const [wide, long, lift] = TRACES.devoured.trail
    const trail = createDraggedBlood(wide, long)
    trail.position.set(blood[0], lift, blood[1])
    trail.rotation.y = turn
    const [bx, by, bz] = TRACES.devoured.bulb
    addMesh(house, new SphereGeometry(0.045, 14, 10), new MeshBasicMaterial({ color: 0xffdca8 }), [bx, by, bz]).castShadow = false
    addMesh(house, new CylinderGeometry(0.006, 0.006, 1.1, 5), new MeshBasicMaterial({ color: 0x080706 }), [bx, by + 0.58, bz]).castShadow = false
    object.add(house, trail)
    mergeStatic(object)
    parent.add(markDynamic(object))
    houses.push({ key, object })
  }
  /** 二夜明けて、土台と柱の根元だけになった、住宅街の家 */
  const buildStump = (key: string): void => {
    const { at, turn, width } = TRACES.devoured.lane
    const object = createDevouredHouse(library, { seed: 2105, width, depth: TRACES.devoured.depth, eaten: true })
    object.position.set(at[0], 0, at[1])
    object.rotation.y = turn
    mergeStatic(object)
    host.laneSouth.add(markDynamic(object))
    houses.push({ key, object })
  }

  let shown = ''
  let nextChew = 0
  let clock = 0
  /** 最後に噛む音がした時刻 */
  let chewed = -Infinity
  const posed = (row: (typeof rows)[number], wader: Wader, look: { yaw: number; pitch: number } | null): void => {
    const { object, look: turnHead } = wader.figure
    const [wx, wy, wz] = TRACES.waders.window
    const gaze = row.gazing ? { yaw: turnBetween(row.turn, Math.atan2(wx - wader.x, wz - wader.z)), pitch: Math.atan2(wy - 1.5, Math.hypot(wx - wader.x, wz - wader.z)) } : { yaw: 0, pitch: -0.08 }
    const { yaw, pitch } = look ?? gaze
    const { neck } = TRACES.waders
    object.position.set(wader.x, wader.still ? -TRACES.waders.arcade.sunk : 0, wader.z)
    // 首だけでは向けない分は、体ごと向き直る
    const twist = yaw - Math.max(-neck, Math.min(neck, yaw))
    object.rotation.y = row.turn + twist * 0.9
    turnHead(Math.max(-neck, Math.min(neck, yaw)), pitch)
  }
  /** 跡の段階が変わったら、列を初めの所へ戻す */
  const restart = (traces: Traces): void => {
    for (const row of rows) {
      const spots = row.gazing ? TRACES.waders.yard.at : TRACES.waders.arcade.at
      row.waders.forEach((wader, i) => {
        Object.assign(wader, { x: spots[i][0], z: spots[i][1], steps: 0, unseen: 0, walked: 0, turned: false, still: !row.gazing && i === 0 })
        posed(row, wader, null)
      })
      row.object.visible = traces.waders > 0 && row.key === keyOf('waders', traces.waders)
    }
    const eaten = (name: string): boolean => houses.some(({ key }) => key === name)
    const stage = Math.min(traces.devoured, 2)
    for (const { key, object } of houses) object.visible = key === `devoured/${stage}/lane` || key === `devoured/${stage}/beside`
    host.clear('lane', stage > 0 && eaten(`devoured/${stage}/lane`))
    host.clear('beside', stage > 1 && eaten('devoured/2/beside'))
  }

  return {
    build(traces) {
      const stops: { x: number; z: number; yaw: number }[] = []
      const { waders, devoured } = TRACES
      if (traces.waders > 0 && !built.has(keyOf('waders', traces.waders))) {
        const key = keyOf('waders', traces.waders)
        built.add(key)
        const up: Vec3 = [0, 1, 0]
        if (traces.waders === 1) {
          const [hx, hz] = waders.arcade.hole
          const object = buildRow(key, host.arcade, waders.arcade.at, waders.arcade.turn, false, [
            ...walk({ from: [hx + 0.35, 0.02, hz + 0.6], to: [1.62, 0.02, 25.4], normal: up, stride: 0.42, spread: 0.1 }),
            ...walk({ from: [hx + 0.75, 0.02, hz + 1.1], to: [1.2, 0.02, 24.6], normal: up, stride: 0.46, spread: 0.11 }),
          ])
          const hole = markDynamic(createOpenManhole(library))
          hole.position.set(hx, 0, hz)
          object.add(hole)
          stops.push({ x: 0, z: 8, yaw: Math.PI }, { x: 0.2, z: 30, yaw: 0 })
        } else {
          buildRow(key, host.deadEnd, waders.yard.at, waders.yard.turn, true, [
            ...walk({ from: [46.4, 0.02, 63.4], to: [69.4, 0.02, 64.4], normal: up, stride: 0.44, spread: 0.1 }),
            ...walk({ from: [47.2, 0.02, 64.2], to: [68.2, 0.02, 64.7], normal: up, stride: 0.47, spread: 0.11 }),
          ])
          stops.push({ x: 50, z: 63, yaw: -Math.PI / 2 }, { x: 72, z: 63, yaw: Math.PI / 2 })
        }
      }
      if (traces.devoured > 0 && !built.has(keyOf('devoured', traces.devoured))) {
        built.add(keyOf('devoured', traces.devoured))
        if (traces.devoured === 1) buildHouse('devoured/1/lane', host.laneSouth, devoured.lane, 2101)
        else {
          buildStump('devoured/2/lane')
          buildHouse('devoured/2/beside', host.deadEnd, devoured.beside, 2109)
        }
        stops.push({ x: 44, z: 54, yaw: Math.PI }, { x: 44, z: 65, yaw: Math.PI / 2 }, { x: 56, z: 63, yaw: -Math.PI / 2 })
      }
      if (stops.length > 0) shown = ''
      return stops
    },
    update(deltaSeconds, walker, traces, halfView) {
      const cues: TraceCue[] = []
      const { x, z, yaw, distance } = walker
      const wanted = `${traces.waders}/${traces.devoured}`
      let moved = false
      if (shown !== wanted || distance === 0) {
        restart(traces)
        shown = wanted
        moved = true
        ;[clock, nextChew, chewed] = [0, 0, -Infinity]
      }
      clock += deltaSeconds
      /** 正面から右回りの角度。右が正 */
      const bearing = (px: number, pz: number): number => -turnBetween(yaw + Math.PI, Math.atan2(px - x, pz - z))
      const { pace, limit, unseen, between, near, far, margin } = TRACES.waders
      for (const row of rows) {
        if (!row.object.visible) continue
        for (const wader of row.waders) {
          const away = Math.hypot(wader.x - x, wader.z - z)
          const angle = bearing(wader.x, wader.z)
          // 体の幅の分も、画面の外に出ているか
          wader.unseen = Math.abs(angle) > halfView + margin + 0.4 / Math.max(away, 0.4) ? wader.unseen + deltaSeconds : 0
          if (wader.unseen < unseen || away > far || away < near || distance - wader.walked < between) continue
          if (wader.turned && wader.steps >= limit) continue
          // 目を離すと、一歩だけ進み、こちらを向いている
          wader.walked = distance
          wader.turned = true
          if (!wader.still && wader.steps < limit) {
            wader.steps += 1
            const [sx, sz] = [Math.sin(row.turn) * pace, Math.cos(row.turn) * pace]
            if (!row.gazing || wader.x + sx < 72) [wader.x, wader.z] = [wader.x + sx, wader.z + sz]
          }
          posed(row, wader, { yaw: turnBetween(row.turn, Math.atan2(x - wader.x, z - wader.z)), pitch: Math.atan2(1.56 - (wader.still ? 0.7 : 1.53), away) })
          moved = true
          cues.push({ kind: 'wetStep', pan: Math.sin(angle), level: Math.min(1, 3 / away) })
        }
      }
      // 食われた家の奥から、噛み砕く音がする。近づくと、息を潜めるように止む
      const { hearing, hush, chewEvery } = TRACES.devoured
      const stage = Math.min(traces.devoured, 2)
      const lair = stage === 0 ? null : stage === 1 ? TRACES.devoured.lane : TRACES.devoured.beside
      if (lair && houses.some(({ object }) => object.visible) && clock >= nextChew) {
        const [px, pz] = lair.at
        const away = Math.hypot(px - x, pz - z)
        if (away < hearing && away > hush) {
          chewed = clock
          cues.push({ kind: 'chew', pan: Math.sin(bearing(px, pz)) * 0.8, level: (1 - away / hearing) ** 1.4 })
        }
        nextChew = clock + chewEvery[0] + Math.random() * (chewEvery[1] - chewEvery[0])
      }
      return { moved, cues }
    },
    bulb(x) {
      const lair = houses.some(({ object }) => object.visible) ? (shown.endsWith('/1') ? TRACES.devoured.lane : TRACES.devoured.beside) : null
      if (!lair || x < 36) return null
      const [bx, by, bz] = TRACES.devoured.bulb
      const [sin, cos] = [Math.sin(lair.turn), Math.cos(lair.turn)]
      const since = clock - chewed
      const shaken = since < 1.6 && Math.sin(since * 41) * Math.sin(since * 17) > 0.25 ? 0.25 : 1
      return { at: [lair.at[0] + bx * cos + bz * sin, by, lair.at[1] - bx * sin + bz * cos], intensity: TRACES.devoured.glow * shaken }
    },
    blocks: (x, z) => rows.some(({ object, waders }) => object.visible && waders.some((wader) => Math.hypot(wader.x - x, wader.z - z) < TRACES.waders.girth)),
  }
}
