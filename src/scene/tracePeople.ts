import {
  type BufferGeometry, CircleGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardNodeMaterial, Object3D, PlaneGeometry, Quaternion, RepeatWrapping, Shape, ShapeGeometry,
  SphereGeometry, Vector3,
} from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { addMesh, clamp01, loft, markDynamic, mergeStatic, sagCurve, smooth, type Vec3 } from '../broadcast/kit.ts'
import { createLivingJizo } from '../broadcast/models/jizo.ts'
import { createPedestrian, TURNING_PEDESTRIAN } from '../broadcast/models/people.ts'
import { brush, tinted } from '../broadcast/models/props.ts'
import { createRain, updateRain } from '../broadcast/models/street.ts'
import { createPicture, createRandom } from '../broadcast/textures.ts'
import { FLATS } from './apartmentRear.ts'
import { type Arm, createPasserby, type Passerby, pointingArms, UMBRELLA_ARMS } from './passerby.ts'
import { createFixture, type Trace, type TraceHost, turnBetween } from './traceKit.ts'
import { createPuddle, HOME } from './traceThings.ts'

const { PI } = Math
const [EAST, WEST] = [PI / 2, -PI / 2]
/** 204号室の窓 */
const WINDOW: Vec3 = [83.4, 4.1, 57]
/** 人の体の半径（m）。すり抜けないように避ける */
const GIRTH = 0.4

const COATS = [0x2c3038, 0x3c3430, 0x2a3a34, 0x45404a, 0x4a4438] as const

interface Bystander {
  person: Pick<Passerby, 'object' | 'turnHead'>
  x: number
  z: number
  turn: number
  near: boolean
}

/** 頭の向き。首だけで届く範囲に収める */
const headTo = ({ x, z, turn }: Pick<Bystander, 'x' | 'z' | 'turn'>, px: number, pz: number, limit: number): number => {
  const yaw = turnBetween(turn, Math.atan2(px - x, pz - z))
  return Math.max(-limit, Math.min(limit, yaw))
}

const blocking = (people: readonly Bystander[] | undefined, x: number, z: number): boolean => people?.some((one) => Math.hypot(one.x - x, one.z - z) < GIRTH) ?? false

/** ANM-58: 道の人たちが、黙って204号室の方を指している。通り過ぎてから振り返ると、顔だけがこちらを向いている */
export function createPointingTrace({ library, scene }: TraceHost): Trace {
  const rows: Bystander[][] = []
  const spots = [[], [[13.4, 30.4], [25.6, 33.7], [42.3, 37.6], [45.8, 50.2], [42.4, 58.2]], [[50.4, 61.5], [54.8, 64.6], [60, 61.3], [65.4, 64.5], [68.2, 61.4], [75.8, 64.6]]] as const
  return createFixture((stage) => {
    const row = new Group()
    rows[stage] = spots[stage as 1 | 2].map(([x, z], i): Bystander => {
      const [dx, dz] = [WINDOW[0] - x, WINDOW[2] - z]
      const turn = Math.atan2(dx, dz)
      const person = createPasserby(library, { coat: COATS[i % COATS.length], seed: i + stage, arms: pointingArms(Math.atan2(WINDOW[1] - 1.33, Math.hypot(dx, dz))) })
      person.object.position.set(x, 0, z)
      person.object.rotation.y = turn
      row.add(person.object)
      return { person, x, z, turn, near: false }
    })
    return { parts: [{ parent: scene, object: row }], stops: stage === 1 ? [{ x: 6, z: 32, yaw: -PI / 2 }, { x: 44, z: 34, yaw: PI }] : [{ x: 46, z: 63, yaw: -PI / 2 }] }
  }, {
    show(stage) {
      for (const one of rows[stage] ?? []) {
        one.near = false
        one.person.turnHead(0)
      }
    },
    update(view, stage) {
      for (const one of rows[stage] ?? []) {
        const away = view.away(one.x, one.z)
        if (away < 4) one.near = true
        if (!one.near || away > 14 || !view.hidden(one.x, one.z)) continue
        one.person.turnHead(headTo(one, view.x, view.z, 1.45))
        view.moved()
      }
    },
    blocks: (x, z, stage) => blocking(rows[stage], x, z),
  })
}

/** ANM-07: 歩く途中で止まったままの人たち。1人だけ、首がこちらを追ってくる */
export function createStoppedTrace({ library, scene }: TraceHost): Trace {
  /** 最後の値は、歩いている途中の姿勢。null の人だけが振り向く */
  const spots = [
    [],
    [[-21.4, 1.5, EAST, 0.9], [-19, -1.5, WEST, 2.4], [-16.8, 1.8, WEST, 4.1], [-14.6, -1.2, EAST, 5.3], [-12.2, 1.25, EAST, null], [-10, -1.9, WEST, 0.6], [-7.8, 1.7, WEST, 1.5], [-5.6, -1.4, EAST, 3.7]],
    [[44.9, 57.6, 0, 1.1], [48.4, 61.6, EAST, 4.3], [51.6, 64.5, WEST, 0.7], [55, 61.4, WEST, 2.2], [57.7, 64.4, EAST, null], [62.4, 61.7, EAST, 5.4], [67.8, 64.4, WEST, 1.4], [69.6, 61.5, EAST, 3.9]],
  ] as const
  const turners: (Bystander & { yaw: number })[] = []
  const rows: Bystander[][] = []
  return createFixture((stage) => {
    const row = new Group()
    rows[stage] = spots[stage as 1 | 2].map(([x, z, turn, phase], i): Bystander => {
      let person: Bystander['person']
      if (phase === null) {
        const turner = createPedestrian(library, TURNING_PEDESTRIAN)
        turner.setWalk(0.9)
        turner.object.traverse(markDynamic)
        person = turner
      } else person = createPasserby(library, { coat: COATS[(i * 2 + stage) % COATS.length], seed: i, stride: phase })
      person.object.position.set(x, 0, z)
      person.object.rotation.y = turn
      row.add(person.object)
      const one = { person, x, z, turn, near: false }
      if (phase === null) turners[stage] = { ...one, yaw: 0 }
      return one
    })
    return { parts: [{ parent: scene, object: row }], stops: stage === 1 ? [{ x: -27, z: 0, yaw: -PI / 2 }, { x: -9, z: 0, yaw: PI / 2 }] : [{ x: 45, z: 62.6, yaw: -PI / 2 }, { x: 44, z: 50, yaw: PI }] }
  }, {
    show(stage) {
      const one = turners[stage]
      if (!one) return
      one.yaw = 0
      one.person.turnHead(0)
    },
    update(view, stage) {
      const one = turners[stage]
      const away = view.away(one.x, one.z)
      if (away > 22) return
      // 真後ろからでも、同じ側へ回り続けて追う。人の首では届かない所まで回る
      const side = Math.atan2(view.x - one.x, view.z - one.z)
      let wanted = turnBetween(one.turn, side) * smooth(8.5, 3.6, away)
      if (Math.abs(wanted - one.yaw) > PI) wanted -= Math.sign(wanted - one.yaw) * PI * 2
      wanted = Math.max(-2.7, Math.min(2.7, wanted))
      const step = (wanted - one.yaw) * Math.min(1, view.delta * 2.6)
      if (Math.abs(step) < 0.0008) return
      one.yaw += step
      one.person.turnHead(one.yaw)
      view.moved()
    },
    blocks: (x, z, stage) => blocking(rows[stage], x, z),
  })
}

/** ANM-56: 店や家の前に立つ人の、腕や首の数が合わない。背を向けているが、通り過ぎると向き直っている */
export function createMisshapenTrace({ library, scene }: TraceHost): Trace {
  const rows: Bystander[][] = []
  const [skin, hung] = [new MeshStandardNodeMaterial({ color: 0xb08468, roughness: 0.55 }), [0.236, 1.03, -0.015] as const]
  // 種類は、0: 腕4本・1: 頭2つ・2: 首が長い・3: 腕6本
  const spots = [[], [[-13, 1.95, 0, 0], [-1.9, 21.4, WEST, 1], [25.4, 30.1, PI, 2], [42.2, 43.4, WEST, 3]], [[45.9, 55.6, PI / 2, 2], [52.4, 61.3, PI, 3], [62.8, 64.7, 0, 1], [66, 61.4, PI, 0]]] as const
  return createFixture((stage) => {
    const row = new Group()
    rows[stage] = spots[stage as 1 | 2].map(([x, z, turn, kind], i): Bystander => {
      const coat = COATS[(i + stage) % COATS.length]
      // 脇腹から、少しずつ前後へずらして生える
      const extra = kind === 0 ? 1 : kind === 3 ? 2 : 0
      const arms = Array.from({ length: extra + 1 }, (_, k) => [-1, 1].map((s): Arm => {
        const [spread, front] = [k * 0.075, k * (k % 2 ? 0.1 : -0.06)]
        return { elbow: [s * (hung[0] + spread), hung[1] - k * 0.13, hung[2] + front], wrist: [s * (0.228 + spread * 1.2), 0.79 - k * 0.09, 0.03 + front * 1.9] }
      })).flat()
      const person = createPasserby(library, { coat, seed: kind === 1 ? 0 : i * 2 + 1, arms })
      const { group } = person.head
      if (kind === 1) {
        // 同じ首から、頭が2つに分かれている
        const other = createPasserby(library, { coat, seed: 0 }).head.group
        group.parent?.add(other)
        for (const [head, s] of [[group, -1], [other, 1]] as const) {
          head.position.x = s * 0.092
          head.rotation.set(0, s * 0.14, -s * 0.2)
          addMesh(person.object, new CylinderGeometry(0.046, 0.052, 0.17, 14), skin, [s * 0.05, 1.5, 0.002], [0, 0, -s * 0.5])
        }
      } else if (kind === 2) {
        // 首だけが、頭ひとつ半ほど伸びている
        const rings = [[1.4, 0.07], [1.46, 0.064], [1.53, 0.058], [1.62, 0.05], [1.72, 0.046], [1.82, 0.047], [1.92, 0.054]]
        addMesh(person.object, loft(rings.map(([y, r]) => ({ center: [0, y, 0.004], rx: r, rz: r })), 0.4, 0, 18), skin)
        group.position.y += 0.33
      }
      person.object.position.set(x, 0, z)
      person.object.rotation.y = turn
      mergeStatic(person.object)
      row.add(markDynamic(person.object))
      return { person, x, z, turn, near: false }
    })
    return { parts: [{ parent: scene, object: row }], stops: stage === 1 ? [{ x: -18, z: 0, yaw: -PI / 2 }, { x: 0, z: 17, yaw: PI }, { x: 20, z: 32, yaw: -PI / 2 }, { x: 44, z: 39, yaw: PI }] : [{ x: 44, z: 52, yaw: PI }, { x: 48, z: 63, yaw: -PI / 2 }] }
  }, {
    show(stage) {
      for (const one of rows[stage] ?? []) {
        one.near = false
        one.person.object.rotation.y = one.turn
      }
    },
    update(view, stage) {
      for (const one of rows[stage] ?? []) {
        const away = view.away(one.x, one.z)
        if (away < 5) one.near = true
        if (!one.near || away > 16 || !view.hidden(one.x, one.z)) continue
        one.person.object.rotation.y = Math.atan2(view.x - one.x, view.z - one.z)
        view.moved()
      }
    },
    blocks: (x, z, stage) => blocking(rows[stage], x, z),
  })
}
/** ANM-13: 傘をさしたまま、全員がずぶ濡れになっている。雨は、その人たちの上だけに降る。二夜明けると、204号室の上にも降る */
export function createSoakedTrace({ library, scene }: TraceHost): Trace {
  const FALL = 5
  const spots = [[], [[10.2, 30.5, 0.4], [15.8, 33.7, 2.7], [27.6, 30.6, -0.5], [45.9, 37.4, -2], [42.3, 55.2, 1.2]], [[49.8, 64.5, 2.5], [53.2, 64.4, 2.9], [57.6, 61.5, 0.3], [64.2, 61.4, 0.8]]] as const
  const rows: Bystander[][] = []
  const rains: InstancedMesh[] = []
  let nextDrip = 0
  return createFixture((stage) => {
    const row = new Group()
    const water = new MeshStandardNodeMaterial({ color: 0x0a0c10, roughness: 0.08, transparent: true, opacity: 0.82, depthWrite: false })
    const places: Vec3[] = []
    rows[stage] = spots[stage as 1 | 2].map(([x, z, turn], i): Bystander => {
      const person = createPasserby(library, { coat: [0x1c2028, 0x2a2220, 0x1a2626][i % 3], seed: i * 2, wet: true, arms: UMBRELLA_ARMS, umbrella: [0x20242c, 0x3a1c20, 0x1c2a3c][i % 3] })
      person.object.position.set(x, 0, z)
      person.object.rotation.y = turn
      row.add(person.object)
      const puddle = createPuddle(water, 1.7 + (i % 3) * 0.3, 1.4, i * 1.7)
      puddle.position.set(x, 0.03, z)
      row.add(puddle)
      places.push([x, FALL / 2, z])
      return { person, x, z, turn, near: false }
    })
    row.traverse((part) => {
      if (part instanceof Mesh && part.material === water) part.renderOrder = 1
    })
    // 雨粒は1つにまとめ、1人ずつの真上へ分ける
    const count = 44
    const rain = createRain(count * places.length, [0, FALL / 2, 0], [1.25, FALL, 1.25], places.map(([x, , z]) => [x, 2.6, z]))
    const [drop, shift] = [new Matrix4(), new Vector3()]
    const each = rain.count / 2
    for (let i = 0; i < rain.count; i++) {
      const [x, , z] = places[(i % each) % places.length]
      rain.getMatrixAt(i, drop)
      rain.setMatrixAt(i, drop.setPosition(shift.setFromMatrixPosition(drop).add(new Vector3(x, 0, z))))
    }
    rains[stage] = rain
    const parts: { parent: Object3D; object: Object3D }[] = [{ parent: scene, object: row }, { parent: scene, object: rain }]
    if (stage === 2) {
      const over = createRain(420, [HOME.x + 4.15, 4.5, HOME.z - 3], [2.9, 9, 9], [[HOME.x + 4.2, 5.6, HOME.z - 5.7], [HOME.x + 4.2, 4, HOME.z + 1]])
      rains[0] = over
      parts.push({ parent: scene, object: over })
    }
    return { parts, stops: stage === 1 ? [{ x: 5, z: 32, yaw: -PI / 2 }, { x: 44, z: 34, yaw: PI }] : [{ x: 46, z: 63, yaw: -PI / 2 }, { x: HOME.x - 1, z: HOME.z - 5.7, yaw: -PI / 2 }] }
  }, {
    show() {
      nextDrip = 0
    },
    update(view, stage) {
      updateRain(rains[stage], view.clock, FALL)
      if (stage === 2) updateRain(rains[0], view.clock, 9)
      for (const one of rows[stage]) {
        // 傘の下から、近くを通る人を目で追う
        if (view.away(one.x, one.z) < 7) one.person.turnHead(headTo(one, view.x, view.z, 1.2) * smooth(7, 3.5, view.away(one.x, one.z)))
      }
      if (view.clock < nextDrip) return
      nextDrip = view.clock + 0.16 + Math.random() * 0.3
      const near = [...rows[stage].map(({ x, z }) => [x, z] as const), ...(stage === 2 ? [[HOME.x + 4.2, HOME.z - 5.7] as const] : [])].sort((a, b) => view.away(...a) - view.away(...b))[0]
      const away = view.away(...near)
      if (away < 8) view.cue('drip', ...near, (1 - away / 8) ** 1.4)
    },
    blocks: (x, z, stage) => blocking(rows[stage], x, z),
  })
}

/** 焦げた紙袋。原点は持ち手 */
function createCharredBag(): Group {
  const bag = new Group()
  const side = createPicture(256, 320, 231, (ctx, w, h, random) => {
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = '#6e5636'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#7c1c14'
    ctx.textAlign = 'center'
    ctx.font = '900 46px "Noto Sans JP", "Yu Gothic", sans-serif'
    ctx.fillText('開店セール', w / 2, h * 0.62, w - 30)
    ctx.font = '900 26px "Noto Sans JP", "Yu Gothic", sans-serif'
    ctx.fillText('新町駅前ビル', w / 2, h * 0.76, w - 40)
    // 上から焼けて、縁が崩れている
    const burnt = ctx.createLinearGradient(0, 0, 0, h)
    burnt.addColorStop(0, 'rgba(6, 4, 3, 1)')
    burnt.addColorStop(0.32, 'rgba(8, 5, 3, 0.96)')
    burnt.addColorStop(0.62, 'rgba(24, 14, 6, 0.5)')
    burnt.addColorStop(1, 'rgba(20, 12, 6, 0.28)')
    ctx.fillStyle = burnt
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 60; i++) {
      const [x, y, r] = [random() * w, h * (0.2 + random() * 0.7), 4 + random() * 22]
      ctx.fillStyle = `rgba(5, 3, 2, ${0.2 + random() * 0.4})`
      ctx.beginPath()
      ctx.ellipse(x, y, r, r * (0.6 + random()), random() * 3, 0, PI * 2)
      ctx.fill()
    }
    ctx.globalCompositeOperation = 'destination-out'
    ctx.beginPath()
    ctx.moveTo(0, 0)
    for (let x = 0; x <= w; x += 8) ctx.lineTo(x, 16 + 26 * Math.sin(x * 0.021 + 1) ** 2 + random() * 12)
    ctx.lineTo(w, 0)
    ctx.fill()
  })
  const paper = new MeshStandardNodeMaterial({ map: side, alphaTest: 0.5, side: DoubleSide, roughness: 0.95 })
  const [w, h, d] = [0.3, 0.38, 0.13]
  for (const s of [-1, 1]) {
    addMesh(bag, new PlaneGeometry(d, h), paper, [s * w / 2, -0.16 - h / 2, 0], [0, PI / 2, 0])
    addMesh(bag, new PlaneGeometry(w, h), paper, [0, -0.16 - h / 2, s * d / 2], [0, s > 0 ? 0 : PI, 0])
  }
  addMesh(bag, new PlaneGeometry(w, d), paper, [0, -0.16 - h, 0], [PI / 2, 0, 0])
  const cord = brush(0.9)
  for (const s of [-1, 1]) for (const x of [-0.06, 0.06]) cord(bag, new CylinderGeometry(0.0025, 0.0025, 0.2, 5), 0x120d08, [x * 0.7, -0.1, s * d * 0.25], [s * 0.32, 0, x * 3.4])
  // 焼けた縁に残る火
  const ember = new MeshBasicMaterial({ color: 0xff5a18 })
  const random = createRandom(232)
  for (let i = 0; i < 26; i++) {
    const front = i % 2 ? 1 : -1
    addMesh(bag, new SphereGeometry(1, 5, 4), ember, [(random() - 0.5) * w * 0.96, -0.16 - 0.045 - random() * 0.03, (front * d) / 2]).scale.set(0.003 + random() * 0.006, 0.0016 + random() * 0.002, 0.002)
  }
  bag.traverse((part) => {
    if (part instanceof Mesh && part.material === ember) part.castShadow = false
  })
  mergeStatic(bag)
  return bag
}

/** ANM-23: 焦げた紙袋を提げた客が、向こうから歩いてくる。すれ違って振り返ると、もう誰もいない */
export function createCustomerTrace({ library, scene }: TraceHost): Trace {
  interface Customer {
    person: Passerby
    bag: Group
    from: number
    z: number
    x: number
    passed: boolean
    gone: boolean
    stride: number
  }
  const PACE = 0.95
  const rows: Customer[][] = []
  const starts = [[], [[35.2, 33.3]], [[63, 61.7], [70, 64.3], [77.5, 61.6]]] as const
  const pose = (one: Customer, distance: number): void => {
    one.person.object.position.set(one.x, 0, one.z)
    one.person.walk((distance / 0.7) * PI)
  }
  return createFixture((stage) => {
    const row = new Group()
    rows[stage] = starts[stage as 1 | 2].map(([from, z]): Customer => {
      // 煤で黒ずんだ肌と、焼け焦げたコート
      const person = createPasserby(library, { coat: 0x17120f, seed: 3, skin: 0x2a1c16, walking: true, arms: [{ elbow: [-0.236, 1.03, -0.015], wrist: [-0.228, 0.79, 0.03] }, { elbow: [0.24, 1.03, 0.01], wrist: [0.24, 0.79, 0.05], hand: 'grip' }] })
      const bag = createCharredBag()
      bag.position.set(0.24, 0.7, 0.06)
      bag.rotation.y = PI / 2
      person.object.children[0].add(markDynamic(bag))
      person.object.rotation.y = -PI / 2
      person.object.traverse(markDynamic)
      row.add(person.object)
      return { person, bag, from, z, x: from, passed: false, gone: false, stride: 0 }
    })
    return { parts: [{ parent: scene, object: row }], stops: stage === 1 ? [{ x: 28, z: 32, yaw: -PI / 2 }] : [{ x: 56, z: 63, yaw: -PI / 2 }] }
  }, {
    show(stage) {
      for (const one of rows[stage] ?? []) {
        Object.assign(one, { x: one.from, passed: false, gone: false, stride: 0 })
        one.person.object.visible = true
        pose(one, 0)
      }
    },
    update(view, stage) {
      const ready = stage === 1 ? view.x > 5 && view.x < 40 : view.x > 47.5
      for (const one of rows[stage]) {
        if (one.gone || (one.x === one.from && !ready)) continue
        const away = view.away(one.x, one.z)
        if (view.x > one.x + 0.3) one.passed = true
        if (one.passed && away > 1.8 && view.hidden(one.x, one.z)) {
          one.gone = true
          one.person.object.visible = false
          view.moved()
          continue
        }
        // 着けない所まで来たら、立ち止まって待つ
        if (one.x < one.from - 27) continue
        one.x -= PACE * view.delta
        const walked = one.from - one.x
        pose(one, walked)
        if (Math.floor(walked / 0.7) > one.stride) {
          one.stride = Math.floor(walked / 0.7)
          if (away < 16) view.cue('step', one.x, one.z, 0.75 * (1 - away / 16))
        }
        if (away < 12) view.moved()
      }
    },
    blocks: (x, z, stage) => rows[stage]?.some((one) => !one.gone && Math.hypot(one.x - x, one.z - z) < GIRTH) ?? false,
  })
}

/** ANM-36: 7体目の地蔵。通り過ぎて目を離すと、次の角の先で待っている。二夜明けると、自室のドアの脇までついてくる */
export function createStrayJizoTrace({ library, scene }: TraceHost): Trace {
  const SPOTS: readonly (readonly [number, number, number])[] = [
    [-20.6, 0, -2.25], [3.05, 0, 20.6], [20.4, 0, 34.15], [41.95, 0, 40.6], [52.4, 0, 65], [74.9, 0, 58.7], [HOME.x + 5.28, FLATS.floor, HOME.z - 5.5],
  ]
  let jizo: ReturnType<typeof createLivingJizo> | null = null
  let at = 0
  let passed = false
  const put = (x: number, z: number): void => {
    const [sx, sy, sz] = SPOTS[at]
    jizo?.object.position.set(sx, sy, sz)
    if (jizo) jizo.object.rotation.y = Math.atan2(x - sx, z - sz)
    passed = false
  }
  return {
    build() {
      if (jizo) return []
      jizo = createLivingJizo(library)
      scene.add(jizo.object)
      return [{ x: -24, z: 0, yaw: -PI / 2 }]
    },
    show(stage) {
      if (!jizo) return
      jizo.object.visible = stage > 0
      at = 0
      put(-31, 0)
      jizo.setPose({ turn: 0, open: 0 })
    },
    update(view, stage) {
      if (!jizo) return
      const [x, , z] = SPOTS[at]
      const away = view.away(x, z)
      const upstairs = view.x > HOME.x - 6.6 && view.z < HOME.z - 3
      if (away < 4.6) passed = true
      if (at === 5 && !upstairs && away < 9) passed = true
      if (passed && view.hidden(x, z)) {
        if (at + 1 < (stage === 2 ? SPOTS.length : SPOTS.length - 1)) {
          at += 1
          put(view.x, view.z)
          view.cue('stone', x, z, Math.min(1, 3 / Math.max(away, 1)))
          view.moved()
          return
        }
      }
      // 見ていない間に、こちらへ向き直る
      if (view.hidden(x, z) && away < 14) {
        const turn = Math.atan2(view.x - x, view.z - z)
        if (Math.abs(turnBetween(jizo.object.rotation.y, turn)) > 0.25) {
          jizo.object.rotation.y = turn
          view.moved()
        }
      }
      jizo.setPose({ turn: 0, open: at >= 4 || stage === 2 ? smooth(6, 2.4, away) : 0 })
    },
    blocks: (x, z) => at < 6 && Math.hypot(SPOTS[at][0] - x, SPOTS[at][2] - z) < 0.36,
  }
}

/** ANM-44: 灯る窓のすべてに、人が立っている。歩くと、全員の顔が追ってくる */
export function createWindowsTrace({ panes, scene }: TraceHost): Trace {
  const [near, limit] = [26, 0.075]
  interface Watcher {
    matrix: Matrix4
    inverse: Matrix4
    x: number
    z: number
    foot: number
    head: number
    side: number
    lean: number
  }
  let watchers: Watcher[] = []
  let [bodies, heads, eyes]: InstancedMesh[] = []
  const [pose, spot, flat, eye] = [new Matrix4(), new Matrix4(), new Quaternion(), new Vector3()]
  const one = new Vector3(1, 1, 1)
  const at = (mesh: InstancedMesh, i: number, { matrix }: Watcher, x: number, y: number, z: number): void => void mesh.setMatrixAt(i, pose.multiplyMatrices(matrix, spot.compose(new Vector3(x, y, z), flat, one)))
  const settle = (i: number, down: number): void => {
    const watcher = watchers[i]
    const { head, side, lean } = watcher
    at(heads, i, watcher, side + lean, head - Math.abs(lean) * 0.2, 0.014)
    at(eyes, i, watcher, side + lean * 1.75, head - Math.abs(lean) * 0.2 - down * 0.025, 0.017)
  }
  return createFixture(() => {
    const random = createRandom(44)
    watchers = panes().map(({ matrix, size: [w, h] }): Watcher => {
      const middle = new Vector3().setFromMatrixPosition(matrix)
      const foot = -h / 2 + 0.03
      return { matrix, inverse: matrix.clone().invert(), x: middle.x, z: middle.z, foot, head: Math.min(h / 2 - 0.17, foot + 0.5 + random() * 0.1), side: w > 0.9 ? (random() < 0.5 ? -1 : 1) * w * 0.24 : 0, lean: 0 }
    })
    const bust = new Shape()
    bust.moveTo(-0.235, 0)
    bust.bezierCurveTo(-0.24, 0.26, -0.21, 0.31, -0.06, 0.345)
    bust.lineTo(-0.052, 0.44)
    bust.lineTo(0.052, 0.44)
    bust.lineTo(0.06, 0.345)
    bust.bezierCurveTo(0.21, 0.31, 0.24, 0.26, 0.235, 0)
    const shade = new MeshBasicMaterial({ color: 0x080504 })
    const count = Math.max(1, watchers.length)
    bodies = new InstancedMesh(new ShapeGeometry(bust), shade, count)
    heads = new InstancedMesh(new CircleGeometry(0.105, 24).scale(0.86, 1.18, 1), shade, count)
    eyes = new InstancedMesh(mergeGeometries([-1, 1].map((s) => new CircleGeometry(0.0095, 10).scale(1.3, 0.8, 1).translate(s * 0.034, 0.012, 0))), new MeshBasicMaterial({ color: 0xd8d2c0 }), count)
    watchers.forEach((watcher, i) => {
      at(bodies, i, watcher, watcher.side, watcher.foot + Math.max(0, watcher.head - watcher.foot - 0.5), 0.012)
      settle(i, 0)
    })
    for (const mesh of [bodies, heads, eyes]) {
      mesh.frustumCulled = false
      mesh.castShadow = false
    }
    return { parts: [bodies, heads, eyes].map((object) => ({ parent: scene, object })), stops: [{ x: 44, z: 34, yaw: PI }] }
  }, {
    same: true,
    show(stage) {
      watchers.forEach((watcher, i) => {
        watcher.lean = 0
        settle(i, 0)
      })
      for (const mesh of stage > 0 ? [bodies, heads, eyes] : []) mesh.instanceMatrix.needsUpdate = true
    },
    update(view) {
      watchers.forEach((watcher, i) => {
        const away = view.away(watcher.x, watcher.z)
        if (away > near) return
        eye.set(view.x, 1.56, view.z).applyMatrix4(watcher.inverse)
        if (eye.z < 0.4) return
        const wanted = limit * Math.max(-1, Math.min(1, eye.x / eye.z)) * smooth(near, near - 8, away)
        watcher.lean += (wanted - watcher.lean) * Math.min(1, view.delta * 5)
        settle(i, clamp01(-eye.y / eye.z))
      })
      for (const mesh of [heads, eyes]) mesh.instanceMatrix.needsUpdate = true
    },
  })
}

/** からすの形。止まっている所が原点で、正面は +Z。頭は、首の付け根を原点にして別に回す。coarse は、窓の下の道のように、小さく何百羽も映す所で使う粗い形 */
export function createCrow(coarse = false): { body: BufferGeometry; head: BufferGeometry; eye: BufferGeometry; plumage: MeshStandardNodeMaterial } {
  // 重なり合う羽根。先ほど明るく、根元は上の羽根の陰になる
  const barbs = createPicture(256, 256, 741, (ctx, w, h, random) => {
    ctx.fillStyle = '#3c3f48'
    ctx.fillRect(0, 0, w, h)
    const [rows, columns] = [8, 6]
    for (let row = rows; row >= -1; row--) {
      for (let i = -1; i <= columns; i++) {
        const [x, y, r] = [((i + (row % 2 ? 0.5 : 0)) * w) / columns, (row * h) / rows, w / columns / 1.7]
        const shade = ctx.createLinearGradient(0, y - r * 0.4, 0, y + r * 1.7)
        const lift = 0.86 + random() * 0.28
        shade.addColorStop(0, '#14151a')
        shade.addColorStop(0.72, `rgb(${Math.round(92 * lift)}, ${Math.round(97 * lift)}, ${Math.round(114 * lift)})`)
        shade.addColorStop(1, '#a2a8bc')
        ctx.fillStyle = shade
        ctx.beginPath()
        ctx.moveTo(x - r, y - r * 0.5)
        ctx.bezierCurveTo(x - r, y + r, x - r * 0.4, y + r * 1.5, x, y + r * 1.7)
        ctx.bezierCurveTo(x + r * 0.4, y + r * 1.5, x + r, y + r, x + r, y - r * 0.5)
        ctx.fill()
        ctx.strokeStyle = 'rgba(10, 10, 14, 0.55)'
        ctx.lineWidth = 1.4
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x, y + r * 1.6)
        ctx.stroke()
      }
    }
  })
  barbs.wrapS = barbs.wrapT = RepeatWrapping
  const dyed = (hex: number, geometry: BufferGeometry): BufferGeometry => tinted(geometry.toNonIndexed(), hex)
  /** 羽根の模様を張らない所は、絵の明るい1点だけを使う */
  const plain = (hex: number, geometry: BufferGeometry): BufferGeometry => {
    const { uv } = geometry.attributes
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.06)
    return dyed(hex, geometry)
  }
  const ring = (y: number, z: number, rx: number, rz = rx, x = 0) => ({ center: [x, y, z] as Vec3, rx, rz })
  /** 1枚の長い羽根。根元から先へ、薄く細くなる */
  const quill = (long: number, wide: number): BufferGeometry => {
    const vane = new SphereGeometry(1, coarse ? 4 : 8, coarse ? 3 : 5).scale(wide, 0.0035, long / 2).translate(0, 0, -long / 2)
    return vane
  }
  const body = mergeGeometries([
    // 尾の付け根から胸、首まで
    dyed(0xa4a8b4, loft([ring(0.052, -0.1, 0.012, 0.01), ring(0.07, -0.074, 0.036, 0.03), ring(0.098, -0.036, 0.055, 0.052), ring(0.134, 0.004, 0.064, 0.062), ring(0.172, 0.034, 0.06, 0.058), ring(0.212, 0.052, 0.045, 0.047), ring(0.246, 0.064, 0.036, 0.038), ring(0.268, 0.07, 0.02, 0.02)], 0.11, 0, coarse ? 10 : 20)),
    // 尾羽は、扇に重なる
    ...[-2, -1, 0, 1, 2].map((i) => plain(0x565a66, quill(0.15, 0.013).rotateX(-0.72).rotateY(i * 0.06).translate(i * 0.007, 0.075 - Math.abs(i) * 0.002, -0.066))),
    ...[-1, 1].flatMap((s) => [
      // 畳んだ翼と、その先に揃う長い羽根
      dyed(0xb0b4c0, loft([ring(0.2, 0.034, 0.008, 0.016, s * 0.046), ring(0.172, 0.014, 0.014, 0.046, s * 0.058), ring(0.13, -0.022, 0.014, 0.05, s * 0.062), ring(0.092, -0.066, 0.01, 0.034, s * 0.053), ring(0.064, -0.106, 0.004, 0.012, s * 0.036)], 0.1, 0, coarse ? 8 : 16)),
      ...[0, 1, 2, 3].map((i) => plain(i % 2 ? 0x4a4e5a : 0x5a5e6a, quill(0.15 - i * 0.016, 0.011).rotateZ(s * 1.1).rotateX(-0.76 - i * 0.05).rotateY(s * 0.12).translate(s * (0.058 - i * 0.004), 0.118 - i * 0.011, -0.03))),
      // 脚と、つかまる指
      plain(0x24252a, new CylinderGeometry(0.0045, 0.004, 0.075, 6).translate(s * 0.024, 0.038, 0.006)),
      ...(coarse ? [] : [-0.5, 0, 0.5]).map((a) => plain(0x24252a, new CylinderGeometry(0.0036, 0.002, 0.04, 5).rotateX(PI / 2 + 0.25).rotateY(a).translate(s * 0.024 + Math.sin(a) * 0.017, 0.002, 0.022))),
    ]),
  ])
  const head = mergeGeometries([
    dyed(0xa0a4b0, loft([ring(-0.036, -0.012, 0.033, 0.035), ring(-0.01, -0.002, 0.041, 0.047), ring(0.014, 0.006, 0.038, 0.046), ring(0.032, 0.008, 0.024, 0.03), ring(0.042, 0.008, 0.004, 0.006)], 0.2, 0, coarse ? 9 : 18)),
    // 太いくちばし。上は先が下へ曲がり、下は短い
    plain(0x34363e, loft([ring(0.004, 0.036, 0.019, 0.017), ring(0.005, 0.062, 0.014, 0.014), ring(0, 0.09, 0.009, 0.0095), ring(-0.009, 0.112, 0.002, 0.003)], 0.2, 0, coarse ? 6 : 12)),
    plain(0x24262c, loft([ring(-0.011, 0.036, 0.015, 0.009), ring(-0.011, 0.068, 0.01, 0.006), ring(-0.01, 0.098, 0.002, 0.002)], 0.2, 0, coarse ? 6 : 10)),
    ...[-1, 1].map((s) => plain(0x0a0a0c, new SphereGeometry(0.0115, coarse ? 6 : 10, coarse ? 4 : 8).scale(0.6, 1, 1).translate(s * 0.036, 0.01, 0.026))),
  ])
  const eye = mergeGeometries([-1, 1].map((s) => new SphereGeometry(0.0078, coarse ? 6 : 10, coarse ? 4 : 8).scale(0.6, 1, 1).translate(s * 0.0395, 0.0105, 0.0275)))
  return { body, head, eye, plumage: new MeshStandardNodeMaterial({ map: barbs, vertexColors: true, roughness: 0.62, emissive: 0x0a0d13 }) }
}

/** ANM-74: 電線に鳥が並んでいる。進むと、一斉に首を向ける。二夜明けると、灯荘の塀と手すりにも止まっている */
export function createBirdsTrace({ scene }: TraceHost): Trace {
  interface Perch {
    at: Vec3
    turn: number
    size: number
  }
  interface Row {
    heads: InstancedMesh
    eyes: InstancedMesh
    spots: readonly Perch[]
  }
  /** 段階ごとの、見上げる電線の列と、間近に来る塀や手すりの列 */
  const flocks: Row[][] = []
  let [from, to, since, walked] = [0, 0, 10, 0]
  let aim: [number, number] = [0, 0]
  const crows = new Map<boolean, ReturnType<typeof createCrow>>()
  const turner = new Object3D()
  const line = (a: Vec3, b: Vec3, sag: number, step: number, random: () => number): Perch[] => {
    const curve = sagCurve(a, b, sag)
    const long = Math.hypot(b[0] - a[0], b[2] - a[2])
    const across = Math.atan2(b[0] - a[0], b[2] - a[2]) + PI / 2
    const spots: Perch[] = []
    for (let s = 0.8; s < long - 0.6; s += step * (0.7 + random() * 0.9)) {
      const p = curve.getPoint(s / long)
      spots.push({ at: [p.x, p.y + 0.01, p.z], turn: across + (random() < 0.5 ? PI : 0) + (random() - 0.5) * 0.5, size: 0.9 + random() * 0.25 })
    }
    return spots
  }
  const settle = ({ heads, eyes, spots }: Row, blend: number): void => {
    spots.forEach(({ at: [x, y, z], turn, size }, i) => {
      const look = Math.atan2(aim[0] - x, aim[1] - z)
      const down = Math.atan2(y + 0.2 - 1.56, Math.hypot(aim[0] - x, aim[1] - z))
      // 普段は前を向き、合図で同じ瞬間に向き直る
      const yaw = turn + turnBetween(turn, look) * blend
      turner.position.set(x + Math.sin(turn) * 0.075 * size, y + 0.265 * size, z + Math.cos(turn) * 0.075 * size)
      turner.rotation.set(down * blend, yaw, 0, 'YXZ')
      turner.scale.setScalar(size)
      turner.updateMatrix()
      heads.setMatrixAt(i, turner.matrix)
      eyes.setMatrixAt(i, turner.matrix)
    })
    heads.instanceMatrix.needsUpdate = eyes.instanceMatrix.needsUpdate = true
  }
  return createFixture((stage) => {
    const random = createRandom(740 + stage)
    const { x, z } = HOME
    const top = z - 6.26
    const spots = stage === 1
      ? [...line([47.75, 8.4, 28.4], [47.75, 8.4, 40.2], 0.45, 0.42, random), ...line([47.22, 6.3, 28.4], [47.22, 6.3, 40.2], 0.5, 0.36, random), ...line([47.22, 6.3, 40.2], [40.92, 6.3, 52], 0.5, 0.36, random), ...line([40.92, 6.3, 52], [40.92, 6.3, 67.8], 0.5, 0.42, random), ...line([47.85, 1.5, 50.8], [47.85, 1.5, 59.6], 0, 0.46, random)]
      : [
          ...line([57, 6.3, 66.02], [77.4, 6.3, 66.02], 0.5, 0.36, random), ...line([57, 8.4, 66.55], [77.4, 8.4, 66.55], 0.45, 0.42, random),
          ...line([76.2, 1.3, 59.6], [86.3, 1.3, 59.6], 0, 0.5, random), ...line([x - 5.2, FLATS.floor + 1.18, top], [x + 5.4, FLATS.floor + 1.18, top], 0, 0.62, random).map((spot) => ({ ...spot, turn: (random() < 0.5 ? 0 : PI) + (random() - 0.5) * 0.6 })),
        ]
    const near = ({ at: [, y] }: Perch): boolean => y < 5
    const parts: InstancedMesh[] = []
    flocks[stage] = [spots.filter((spot) => !near(spot)), spots.filter(near)].map((row, i): Row => {
      const coarse = i === 0
      const crow = crows.get(coarse) ?? createCrow(coarse)
      crows.set(coarse, crow)
      const { body, head, eye, plumage } = crow
      const [bodies, heads, eyes] = [new InstancedMesh(body, plumage, row.length), new InstancedMesh(head, plumage, row.length), new InstancedMesh(eye, new MeshBasicMaterial({ color: 0xb4ac86 }), row.length)]
      row.forEach(({ at, turn, size }, k) => {
        turner.position.set(...at)
        turner.rotation.set(0, turn, 0)
        turner.scale.setScalar(size)
        turner.updateMatrix()
        bodies.setMatrixAt(k, turner.matrix)
      })
      settle({ heads, eyes, spots: row }, 0)
      for (const mesh of [bodies, heads, eyes]) {
        mesh.castShadow = false
        // 画面の外にいる間は描かない
        mesh.computeBoundingSphere()
        parts.push(mesh)
      }
      return { heads, eyes, spots: row }
    })
    return { parts: parts.map((object) => ({ parent: scene, object })), stops: stage === 1 ? [{ x: 44, z: 28, yaw: PI }] : [{ x: 56, z: 63, yaw: -PI / 2 }] }
  }, {
    show(stage) {
      ;[from, to, since, walked] = [0, 0, 10, 0]
      for (const row of flocks[stage] ?? []) settle(row, 0)
    },
    update(view, stage) {
      const spots = flocks[stage].flatMap((row) => row.spots)
      const nearest = Math.min(...spots.map(({ at: [x, , z] }) => view.away(x, z)))
      since += view.delta
      // 近づくと、少し歩くごとに、全羽が同じ瞬間に向き直る
      if (nearest < 12 && view.distance - walked > 2.4) {
        walked = view.distance
        ;[from, to, since] = [to, 1, 0]
        aim = [view.x, view.z]
        view.cue('flutter', ...(spots[0].at.filter((_, i) => i !== 1) as [number, number]), clamp01(1.2 - nearest / 12))
      }
      if (since < 0.4) for (const row of flocks[stage]) settle(row, from + (to - from) * smooth(0, 0.1, since))
    },
  })
}
