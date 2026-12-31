import { type Group, MathUtils, type PerspectiveCamera, type Scene, Vector3 } from 'three/webgpu'
import { type Atmosphere, TIMELINE } from '../anomaly/escalation.ts'
import { markDynamic, smooth, type Vec3 } from '../broadcast/kit.ts'
import { VIEW } from '../core/input.ts'
import { WALK, type WalkPlan, type Walker } from '../core/walker.ts'
import { createCarriedBag, SLEEVE_END } from './carriedBag.ts'
import { createChair, SUPPER_AT } from './furniture.ts'
import { DOOR, ROOM } from './room.ts'
import type { RoomSurfaces } from './roomSurfaces.ts'

/** 帰ってから、弁当を机に置いて、テレビの前の椅子に座るまで。長さは m、角度はラジアン */
export const HOMECOMING = {
  /** 立っているときの目の高さと、1歩ごとの揺れ */
  eye: 1.54,
  bob: 0.012,
  /** 椅子の中心。座った目線（main.ts の RENDER.eye）の、少し後ろ */
  chair: [0, 0.62],
  /** 弁当を置ける距離と、椅子に座れる距離 */
  reach: 1.05,
  sitReach: 1.15,
  /** 袋を提げる位置。目から右・前・下へ */
  carry: [0.17, 0.42, -0.8],
  /** 袋を提げた腕の、肩の位置。目から右・前・下へ */
  shoulder: [0.25, -0.12, -0.34],
} as const

/** 部屋の中で立てる所。ベッド・ローテーブル・テレビ台・椅子を避ける */
export const ROOM_WALK: WalkPlan = {
  start: { x: DOOR.x, z: ROOM.frontZ - 0.45, yaw: 0, pitch: -0.2 },
  speed: 0.62,
  areas: [
    // 椅子の後ろ・右の壁沿い・左の通り道・椅子の前・テレビの前
    { x: [-1.5, 1.5], z: [1.1, 1.62] },
    { x: [0.43, 1.5], z: [-0.68, 1.62] },
    { x: [-0.55, -0.43], z: [-0.68, 1.62] },
    { x: [-0.55, 1.5], z: [-0.68, 0.16] },
    { x: [-0.55, 0.28], z: [-1.45, 0.16] },
  ],
}

/** 部屋の中で立っている人の、位置と向き */
export type Stand = Pick<Walker, 'x' | 'z' | 'yaw' | 'pitch' | 'distance' | 'pace'>

export type HomeStep = 'supper' | 'sit'

export interface Homecoming {
  /** いまの立ち位置でできること。まだ何もできなければ null */
  within(stand: Stand, supperPlaced: boolean): HomeStep | null
  /** 立っている間の、カメラの向き */
  look(camera: PerspectiveCamera, atmosphere: Atmosphere, stand: Stand): void
  /** 座った目線 eye に、立っている分の位置を重ねる。standing がなければ、何もしない */
  place(camera: PerspectiveCamera, atmosphere: Atmosphere, stand: Stand): void
  update(atmosphere: Atmosphere, stand: Stand): void
}

const UP = new Vector3(0, 1, 0)

const shortest = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle))

export function createHomecoming(scene: Scene, surfaces: RoomSurfaces): Homecoming {
  const bag = createCarriedBag()
  const chair = markDynamic(createChair(surfaces))
  chair.position.set(HOMECOMING.chair[0], 0, HOMECOMING.chair[1])
  const toShoulder = new Vector3()
  const parts: Group[] = [bag.object, chair]
  for (const part of parts) {
    part.visible = false
    // 手元の物が、テレビやベッドのクリックを遮らないようにする
    part.traverse((child) => {
      child.raycast = () => {}
    })
  }
  scene.add(...parts)

  /** 弁当を置く所。机が倒れた部屋では、床に置く */
  const tableAt = ({ wreck }: Atmosphere): Vec3 => [SUPPER_AT[0], wreck === null ? SUPPER_AT[1] : 0, SUPPER_AT[2]]

  return {
    within({ x, z }, supperPlaced) {
      if (!supperPlaced) return Math.hypot(x - SUPPER_AT[0], z - SUPPER_AT[2]) < HOMECOMING.reach ? 'supper' : null
      return Math.hypot(x - HOMECOMING.chair[0], z - HOMECOMING.chair[1]) < HOMECOMING.sitReach ? 'sit' : null
    },
    look(camera, atmosphere, stand) {
      const { standing, supper, view } = atmosphere
      if (!standing) return
      let [yaw, pitch] = [shortest(stand.yaw), stand.pitch]
      const placed = supper?.placed ?? null
      if (placed !== null) {
        // 置く間は手元を見て、元の向きへ戻る
        const { land, end } = TIMELINE.supper
        const watching = smooth(0, land * 0.7, placed) * (1 - smooth(end - 0.55, end, placed))
        const [tx, ty, tz] = tableAt(atmosphere)
        const [dx, dz] = [tx - stand.x, tz - stand.z]
        yaw += shortest(Math.atan2(-dx, -dz) - yaw) * watching
        pitch += (Math.atan2(ty + 0.08 - HOMECOMING.eye, Math.hypot(dx, dz)) - pitch) * watching
      }
      camera.rotation.y = MathUtils.lerp(view.yaw, shortest(yaw), standing.apart)
      camera.rotation.x = MathUtils.lerp(VIEW.basePitch + view.pitch, pitch, standing.apart)
    },
    place(camera, { standing }, { x, z, yaw, distance, pace }) {
      if (!standing) return
      const { apart, raised } = standing
      const step = (distance / WALK.stride) * Math.PI
      const weight = Math.min(pace / 1.3, 1) * HOMECOMING.bob
      const { position } = camera
      position.set(
        MathUtils.lerp(position.x, x + Math.cos(yaw) * Math.cos(step) * weight * 0.5, apart),
        MathUtils.lerp(position.y, HOMECOMING.eye - Math.abs(Math.sin(step)) * weight, raised),
        MathUtils.lerp(position.z, z - Math.sin(yaw) * Math.cos(step) * weight * 0.5, apart),
      )
    },
    update(atmosphere, stand) {
      const { supper, wreck } = atmosphere
      chair.visible = bag.object.visible = supper !== null
      if (!supper) return
      const [side, ahead, below] = HOMECOMING.carry
      const { x, z, yaw, distance, pace } = stand
      const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
      const step = (distance / WALK.stride) * Math.PI
      const weight = Math.min(pace / 1.3, 1)
      const held: Vec3 = [x + side * cos - ahead * sin, HOMECOMING.eye + below - Math.abs(Math.sin(step)) * 0.02 * weight, z - side * sin - ahead * cos]
      const placed = supper.placed ?? 0
      const { reach, land, slump, pull } = TIMELINE.supper
      // 持ち上げて机の上へ運び、そっと下ろす
      const across = smooth(reach, land - 0.15, placed)
      const down = smooth(reach + 0.1, land, placed)
      const [tx, ty, tz] = tableAt(atmosphere)
      const lift = Math.sin(Math.PI * smooth(reach, land, placed)) * 0.05
      bag.object.position.set(MathUtils.lerp(held[0], tx, across), MathUtils.lerp(held[1], ty + 0.002, down) + lift, MathUtils.lerp(held[2], tz, across))
      bag.object.rotation.set(0, shortest(yaw) * (1 - across), Math.sin(step) * 0.05 * weight * (1 - across))
      // 袋の口を下ろし、手前へ引き抜く
      const sunk = smooth(slump[0], slump[1], placed)
      const drawn = smooth(pull[0], pull[1], placed) ** 2
      const emptied = supper.placed !== null && placed >= pull[1]
      bag.film.visible = bag.hand.visible = !emptied
      bag.film.scale.set(1 + sunk * 0.12 - drawn * 0.5, 1 - sunk * 0.86, 1 + sunk * 0.12)
      // 引く向きは、立っている人のほう
      const [px, pz] = [x - tx, z - tz]
      const far = Math.max(Math.hypot(px, pz), 0.01)
      const toward = (length: number): [number, number] => [(px / far) * length, (pz / far) * length]
      const [fx, fz] = toward(drawn * 0.75)
      const [hx, hz] = toward(sunk * 0.13 + drawn * 0.75)
      const rise = Math.sin(Math.PI * Math.min(drawn, 1)) * 0.1 - smooth(0.4, 1, drawn) * 0.35
      bag.film.position.set(fx, rise, fz)
      bag.hand.position.set(hx, rise - sunk * 0.2, hz)
      // 袖を、肩まで伸ばす
      const [right, front, low] = HOMECOMING.shoulder
      const { sleeve, hand } = bag
      sleeve.position.set(...SLEEVE_END).add(hand.position)
      bag.object.updateMatrixWorld(true)
      toShoulder.set(x + right * cos - front * sin, HOMECOMING.eye + low, z - right * sin - front * cos)
      bag.object.worldToLocal(toShoulder).sub(sleeve.position)
      sleeve.scale.set(1, toShoulder.length(), 1)
      sleeve.quaternion.setFromUnitVectors(UP, toShoulder.normalize())
      sleeve.visible = hand.visible
      // 蓋の付いた弁当。座ってから蓋を開けると、机の上のいつもの弁当に替わる
      const { opened } = supper
      bag.meal.visible = opened < 1 && !(wreck !== null && opened > 0)
      const [mx, mz] = [opened ** 1.4 * -0.5, opened ** 1.4 * 1.1]
      bag.meal.position.set(mx, -0.058 * sunk + Math.sin(Math.PI * opened) * 0.16 - opened ** 3 * 0.3, mz)
      bag.meal.rotation.set(opened * 0.9, 0, opened * 0.3)
    },
  }
}
