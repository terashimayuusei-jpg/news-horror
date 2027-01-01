import { Group, type Object3D } from 'three/webgpu'
import { TIMELINE } from '../anomaly/escalation.ts'
import { clamp01, markDynamic, mergeStatic, smooth, type Vec3 } from '../broadcast/kit.ts'
import { type BelongingId, createBelongings, FRESH_MEAL } from './furniture.ts'
import type { RoomSurfaces } from './roomSurfaces.ts'

/** 物が飛び散る道筋。位置は m、向きはラジアン */
interface Throw {
  /** 宙に浮いて止まる位置と向き */
  hover: Vec3
  tilt: Vec3
  /** 飛ぶ途中で通る位置と、落ち着く位置・向き */
  via: Vec3
  rest: Vec3
  pose: Vec3
  /** 飛んでいる秒数と、回る回数（X, Y, Z） */
  seconds: number
  turns: Vec3
}

/**
 * 普段の視線（床は見えない）でも荒れたことが分かるよう、テレビ台とベッドの上、壁際に残す。
 * 音声の異変で指摘するスピーカーと、TV の画面は隠さない。
 */
const THROWS: Readonly<Record<BelongingId, Throw>> = {
  // テレビ台の右に、縦に突き立つ
  table: { hover: [0.62, 0.62, -1.12], tilt: [0.42, 0.25, 0.3], via: [1.1, 1.25, -1.5], rest: [1.36, 0.3, -1.84], pose: [0, 0.62, 1.571], seconds: 0.5, turns: [0, 0, 0] },
  bento: { hover: [-0.32, 1.0, -1.0], tilt: [-0.5, 0.6, 0.35], via: [-0.5, 1.5, -1.4], rest: [-0.4, 0.44, -1.8], pose: [3.09, 0.5, 0.04], seconds: 0.62, turns: [1, 0, 0] },
  // 顔のすぐ横をかすめて、背後へ飛んでいく
  can: { hover: [0.24, 1.2, -0.95], tilt: [0.7, 0, -0.5], via: [0.12, 1.16, 0.1], rest: [0.34, 0.034, 1.5], pose: [1.571, 0.9, 0], seconds: 0.42, turns: [2, 1, 0] },
  remote: { hover: [0.5, 1.42, -1.2], tilt: [1.1, 0.4, 0.2], via: [0.4, 2.2, -1.5], rest: [0.42, 0.43, -1.79], pose: [0, 2.3, 0], seconds: 0.75, turns: [1, 1, 0] },
  card: { hover: [-0.08, 1.5, -1.25], tilt: [1.2, 0, 0.4], via: [0.3, 1.9, -1.6], rest: [0.88, 0.766, -1.95], pose: [0, 0.9, 0], seconds: 0.95, turns: [0, 1, 1] },
  bag: { hover: [1.05, 0.98, -1.35], tilt: [0.3, 0.8, -0.35], via: [0, 1.75, -1.6], rest: [-1.12, 0.74, -1.62], pose: [0.35, 0.5, 2.75], seconds: 0.6, turns: [0, 0, 1] },
}

/** 倒れた物の、飛び散った後の姿 */
export const TOPPLED = {
  /** 壁にもたれた電気スタンドの傾きと、向きのずれた TV（ラジアン） */
  lamp: 0.27,
  tv: 0.065,
  /** 横倒しになった左のスピーカーの傾きと、ずれ（m） */
  speaker: 1.571,
  speakerShift: [-0.1, -0.066],
} as const

/** 倒れる物の傾き（0〜1）。飛び散った瞬間に倒れ、少し跳ね返ってから止まる。 */
export function toppleLevel(wreck: number | null): number {
  if (wreck === null) return 0
  const t = clamp01((wreck - TIMELINE.poltergeist.slam) / 0.42)
  const bounce = wreck - TIMELINE.poltergeist.slam - 0.42
  return t ** 2 - (bounce > 0 ? Math.exp(-bounce * 7) * Math.abs(Math.sin(bounce * 13)) * 0.12 : 0)
}

function placeThrown(object: Object3D, home: Vec3, { hover, tilt, via, rest, pose, seconds, turns }: Throw, order: number, age: number): void {
  const { rise, slam } = TIMELINE.poltergeist
  const lift = smooth(rise + order * 0.07, slam - 0.25, age)
  // 浮いている間は、細かく震える
  const tremble = lift * (age < slam ? 1 : 0)
  const start = slam + (order % 3) * 0.03
  const flight = clamp01((age - start) / seconds)
  const landed = Math.max(age - start - seconds, 0)
  const place = (i: 0 | 1 | 2): number => {
    const floating = home[i] + (hover[i] - home[i]) * lift + Math.sin(age * (31 + order * 3) + i * 2) * 0.006 * tremble
    if (flight === 0) return floating
    const flown = (1 - flight) ** 2 * hover[i] + 2 * (1 - flight) * flight * via[i] + flight ** 2 * rest[i]
    return i === 1 ? flown + Math.abs(Math.sin(landed * 11)) * Math.exp(-landed * 8) * 0.06 : flown
  }
  const turn = (i: 0 | 1 | 2): number => {
    const drift = tilt[i] * lift + Math.sin(age * 23 + i * 3 + order) * 0.02 * tremble
    if (flight === 0) return drift
    const target = pose[i] + turns[i] * Math.PI * 2
    return tilt[i] + (target - tilt[i]) * flight + Math.sin(landed * 24) * Math.exp(-landed * 9) * 0.08 * Math.min(flight, 1)
  }
  object.position.set(place(0), place(1), place(2))
  object.rotation.set(turn(0), turn(1), turn(2))
}

/** 机の周りの物。普段は1つにまとめて描き、ポルターガイスト（ANM-65）の後だけ、1つずつ動かす物に差し替える。 */
/** served は、弁当がもう机の上にあるか。fresh は、まだ食べ始めていないか */
export function createScattering(surfaces: RoomSurfaces): { object: Group; update(wreck: number | null, served: boolean, fresh: boolean): void } {
  const object = markDynamic(new Group())
  const tidy = new Group()
  // 弁当は、帰ってきて置くまで机にない
  const { bento, ...others } = createBelongings(surfaces)
  tidy.add(...Object.values(others))
  mergeStatic(tidy)
  tidy.add(bento)
  const freshMeal = bento.getObjectByName(FRESH_MEAL)
  const thrown = new Group()
  thrown.visible = false
  const items = Object.entries(createBelongings(surfaces)).map(([id, item], order) => {
    const { x, y, z } = item.position
    return { item, home: [x, y, z] as const, path: THROWS[id as BelongingId], order }
  })
  thrown.add(...items.map(({ item }) => item))
  thrown.getObjectByName(FRESH_MEAL)?.removeFromParent()
  // TV の前を飛んでも、クリックを遮らない
  thrown.traverse((part) => {
    part.raycast = () => {}
    part.frustumCulled = false
  })
  object.add(tidy, thrown)
  return {
    object,
    update(wreck, served, fresh) {
      tidy.visible = wreck === null
      bento.visible = served
      if (freshMeal) freshMeal.visible = fresh
      thrown.visible = wreck !== null
      if (wreck !== null) for (const { item, home, path, order } of items) placeThrown(item, home, path, order, wreck)
    },
  }
}
