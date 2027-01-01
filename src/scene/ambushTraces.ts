import { DoubleSide, Group, LatheGeometry, Mesh, MeshStandardNodeMaterial, type PerspectiveCamera, Vector2, Vector3 } from 'three/webgpu'
import { TIMELINE } from '../anomaly/escalation.ts'
import { clamp01, markDynamic, smooth, type Vec3 } from '../broadcast/kit.ts'
import { createBuriedHead, SHELF_PALLOR } from '../broadcast/models/characters.ts'
import { createLongHair } from '../broadcast/models/longHair.ts'
import { createSlotArms, type SlotArm } from '../broadcast/models/slotArm.ts'
import { createTrainCar, TRAIN } from '../broadcast/models/train.ts'
import { createRandom } from '../broadcast/textures.ts'
import { ahead, type Ambush, type Eye, shudder, turnHead, yawTo } from './ambushKit.ts'
import { RAIL_SPANS, RIFT_SPOTS } from './traceGround.ts'
import type { TraceHost } from './traceKit.ts'
import { MIRROR_AT, mirrorNearness } from './traceThings.ts'

const { PI } = Math
const UP = new Vector3(0, 1, 0)

/** ANM-47: 鳴り始めた線路の上を、後ろからの光が照らしていく。線路から降りれば、見えない電車は通り過ぎるだけ。残っていると、見えるようになる */
export function createRailAmbush({ library, scene, unrest }: TraceHost): Ambush {
  /** 線路の上と見なす、中央からの幅（m）・車体を道の高さへ合わせる高さ（m） */
  const RULE = { half: 1.28, lift: 0.62 } as const
  const train = markDynamic(new Group())
  const { hit, turn } = TIMELINE.roadTrain
  let judged = false
  return {
    build() {
      train.add(createTrainCar(library, true))
      scene.add(train)
      return [0.2, 0.8].map((struck) => ({ x: 44, z: 52, yaw: PI, struck }))
    },
    begin() {
      train.visible = false
      judged = false
    },
    walk(view, stage) {
      unrest.lamp = null
      const { rail } = unrest
      const span = RAIL_SPANS[stage as 1 | 2]
      if (!rail || !span) return false
      const [along, across] = span.axis === 'x' ? [view.x, view.z] : [view.z, view.x]
      const left = rail.comes - rail.since
      // 前照灯が、後ろから足元を照らす
      if (left > -0.15) {
        const back = along - 2.4 - Math.max(left, 0) * 2.3
        const bright = smooth(0.8, rail.comes, rail.since)
        unrest.lamp = { at: span.axis === 'x' ? [back, 1.5, span.at] : [span.at, 1.5, back], intensity: 70 * bright ** 2, tint: 0xfff2d4 }
      }
      // 決まるのは、電車が見え始める一瞬だけ。その後に横切っても、撥ねられない
      if (judged || left > hit) return false
      judged = true
      return Math.abs(across - span.at) < RULE.half && along > span.from && along < span.to
    },
    strike(t, camera, eye, stage) {
      const span = RAIL_SPANS[stage as 1 | 2] ?? RAIL_SPANS[1]
      const onX = span.axis === 'x'
      const yaw = onX ? PI / 2 : 0
      turnHead(camera, eye, { yaw, pitch: 0.04 }, smooth(0, turn, t))
      const far = 46 * (1 - t / hit) + 0.35
      train.visible = true
      train.rotation.y = onX ? PI / 2 : 0
      const front = (onX ? eye.at[0] : eye.at[2]) - far
      train.position.set(onX ? front : span.at, RULE.lift, onX ? span.at : front)
      shudder(camera, t, 0.4 + 2 * clamp01(t / hit) ** 2)
      const lampAt = front + Math.min(far * 0.5, 3)
      return { at: onX ? [lampAt, RULE.lift + TRAIN.lamp.y + 0.5, span.at + 0.3] : [span.at + 0.3, RULE.lift + TRAIN.lamp.y + 0.5, lampAt], intensity: 46, tint: 0xfff2d4 }
    },
  }
}

/** 腕を、from から to（手首の位置）へ伸ばす。way は、初めに伸びる向き。腕は、根元が from を離れない長さまで伸びる */
function reachFor(arms: readonly SlotArm[], from: readonly Vec3[], way: Vec3, to: (i: number) => Vec3, reach: (i: number) => number, curl: number, back: (i: number) => Vector3 = () => UP): void {
  for (const [i, arm] of arms.entries()) {
    const start = new Vector3(...from[i % from.length])
    const aim = new Vector3(...to(i))
    const span = start.distanceTo(aim)
    const out = new Vector3(...way).multiplyScalar(span * 0.3)
    const inner = start.clone().addScaledVector(new Vector3(...way), -0.3)
    const sway = new Vector3(0, 0.1 * Math.sin(i * 2.1 + 1) * Math.min(span, 1), 0)
    arm.object.visible = true
    arm.setPose({
      path: [inner, start, start.clone().add(out).add(sway), aim],
      reach: reach(i),
      back: back(i),
      curl: (finger) => curl * [1, 0.85, 0.9, 1.1, 0.8][finger],
      spread: 1.5 - curl,
      stretch: Math.max(1, (span + 0.25) * reach(i)),
    })
  }
}

/** 目の前へ集まる手。places は、視線からの横と縦のずれ（m）。掌は、顔のほうを向く */
function seize(held: Eye, places: readonly (readonly [number, number])[], far: number): { to: (i: number) => Vec3; back: (i: number) => Vector3 } {
  const { yaw, pitch } = held
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)]
  return {
    to(i) {
      const [side, rise] = places[i]
      const [x, y, z] = ahead(held, yaw, far + i * 0.02, rise + far * Math.tan(pitch))
      return [x + cos * side, y, z - sin * side]
    },
    back(i) {
      const [side, rise] = places[i]
      const size = Math.hypot(side, rise)
      return new Vector3((cos * side) / size, rise / size + 0.25, (-sin * side) / size).normalize()
    },
  }
}

/** ANM-87: 空中の裂け目の前へ寄ると、奥から腕が伸びてくる。離れて通れば、届かない */
export function createRiftAmbush({ scene }: TraceHost): Ambush {
  /** 腕が出始める距離と、届いてしまう距離（m） */
  const RULE = { far: 6.5, near: 2.3 } as const
  const arms = createSlotArms(5)
  let nextCall = 0
  const centerOf = (stage: number): { at: Vec3; out: Vec3 } => {
    const { at: [x, y, z], turn } = RIFT_SPOTS[stage as 1 | 2] ?? RIFT_SPOTS[1]
    return { at: [x, y + 0.1, z], out: [Math.sin(turn), 0, Math.cos(turn)] }
  }
  const gaps = ({ at: [x, y, z] }: { at: Vec3 }): Vec3[] => [[-0.5, 0.18], [0.25, -0.05], [-0.1, 0.06], [0.6, -0.16], [-0.85, 0.3]].map(([side, rise]) => [x + side * 0.9, y + rise, z])
  return {
    build() {
      for (const { object } of arms) scene.add(object)
      return [{ x: 44, z: 43.5, yaw: PI + 0.7, struck: 0.15 }, { x: 44, z: 43.5, yaw: PI + 0.7, struck: 0.9 }]
    },
    begin() {
      for (const { object } of arms) object.visible = false
      nextCall = 0
    },
    walk(view, stage) {
      const center = centerOf(stage)
      const [cx, cy, cz] = center.at
      const away = view.away(cx, cz)
      const lure = smooth(RULE.far, RULE.near, away)
      if (lure <= 0) {
        for (const { object } of arms) object.visible = false
        return false
      }
      const way: Vec3 = [(view.x - cx) / away, -0.25, (view.z - cz) / away]
      const wave = (i: number): number => 0.08 * Math.sin(view.clock * 1.7 + i * 2.3)
      // 手前へ伸ばして、宙を探る
      reachFor(arms, gaps(center), way, (i) => [cx + way[0] * 1.5 + (i - 2) * 0.24, cy - 0.5 + wave(i), cz + way[2] * 1.5 + wave(i + 3)], (i) => 0.36 + 0.44 * lure + wave(i), 0.35 + 0.25 * Math.sin(view.clock * 2.4))
      if (view.clock > nextCall) {
        nextCall = view.clock + 1.1
        view.cue('whisper', cx, cz, lure)
      }
      return away < RULE.near
    },
    strike(t, camera, eye, stage) {
      const { grab, blackout } = TIMELINE.roadRift
      const center = centerOf(stage)
      const [cx, cy, cz] = center.at
      const yaw = yawTo(eye, cx, cz)
      turnHead(camera, eye, { yaw, pitch: 0.42 }, smooth(0, 0.18, t), 0.16 * smooth(grab, blackout, t))
      // 掴まれたまま、裂け目の中へ引き上げられる
      const pulled = 0.62 * smooth(grab + 0.12, blackout + 0.05, t) ** 1.6
      const [x, y, z] = eye.at
      camera.position.set(x + (cx - x) * pulled, y + (cy - y) * pulled, z + (cz - z) * pulled)
      const held: Eye = { at: [camera.position.x, camera.position.y, camera.position.z], yaw, pitch: camera.rotation.x }
      const way: Vec3 = [Math.sin(yaw), -0.3, Math.cos(yaw)]
      // 目の前で開いた手が、顔を包むように閉じる
      const close = smooth(grab - 0.06, grab + 0.3, t)
      const { to, back } = seize(held, [[-0.2, 0.02], [0.21, -0.01], [-0.13, -0.15], [0.1, 0.16], [0.07, -0.18]], 0.62 - 0.33 * close)
      reachFor(arms, gaps(center), way, to, (i) => clamp01(0.45 + (t / grab) * 0.55 - i * 0.03), 0.15 + 0.6 * close, back)
      shudder(camera, t, 0.4 + 1.6 * smooth(grab - 0.05, grab, t))
      const [lx, ly, lz] = ahead(held, yaw + 1.2, 0.4, 0.3)
      return { at: [lx, ly, lz], intensity: 1.25, tint: 0xe6ecf4 }
    },
  }
}

/** ANM-33: 黒い水の溢れるポストの中から、叩く音がする。すぐ前まで寄らなければ、何も出てこない */
export function createPostAmbush({ scene, post }: TraceHost): Ambush {
  const RULE = { far: 7, peek: 3.5, near: 1.75 } as const
  const arms = createSlotArms(3)
  const at = post.object.position
  const turn = post.object.rotation.y
  const out: Vec3 = [Math.sin(turn), 0, Math.cos(turn)]
  /** 投函口（高さ 0.95m）の、横の位置と高さ */
  const mouth = (side: number, rise: number): Vec3 => [at.x + Math.cos(turn) * side + out[0] * 0.17, at.y + rise, at.z - Math.sin(turn) * side + out[2] * 0.17]
  const mouths = [mouth(-0.075, 0.955), mouth(0.08, 0.952), mouth(0, 0.948)]
  let nextRap = 0
  return {
    build() {
      for (const { object } of arms) scene.add(object)
      return [0.1, 0.8].map((struck) => ({ x: -2.5, z: 7.6, yaw: 0.9, struck }))
    },
    begin() {
      for (const { object } of arms) object.visible = false
      nextRap = 0
    },
    walk(view) {
      const away = view.away(at.x, at.z)
      if (away < RULE.far && view.clock > nextRap) {
        const near = 1 - away / RULE.far
        nextRap = view.clock + 1.7 - near
        view.cue('rap', at.x, at.z, 0.4 + 0.6 * near)
      }
      const lure = smooth(RULE.peek, RULE.near, away)
      if (lure <= 0) for (const { object } of arms) object.visible = false
      // 口の縁に、指だけが掛かる
      else reachFor(arms, mouths, out, (i) => [mouths[i][0] + out[0] * 0.5, mouths[i][1] - 0.2, mouths[i][2] + out[2] * 0.5], () => 0.52 + 0.14 * lure, 0.9)
      return away < RULE.near
    },
    strike(t, camera, eye) {
      const { grab, blackout } = TIMELINE.roadPost
      const [mx, my, mz] = mouth(0, 0.95)
      const yaw = yawTo(eye, mx, mz)
      const [x, y, z] = eye.at
      // 掴まれて、投函口の目の前まで引き寄せられる
      const pulled = smooth(grab + 0.12, blackout + 0.04, t) ** 1.4
      const [tx, ty, tz] = [mx + out[0] * 0.48, my + 0.04, mz + out[2] * 0.48]
      const pitch = Math.atan2(my - y, Math.hypot(mx - x, mz - z)) * (1 - 0.9 * pulled)
      turnHead(camera, eye, { yaw, pitch: pitch + 0.08 }, smooth(0, 0.14, t), -0.12 * smooth(grab, blackout, t))
      camera.position.set(x + (tx - x) * pulled, y + (ty - y) * pulled, z + (tz - z) * pulled)
      const held: Eye = { at: [camera.position.x, camera.position.y, camera.position.z], yaw, pitch: camera.rotation.x }
      const close = smooth(grab - 0.05, grab + 0.26, t)
      const { to, back } = seize(held, [[-0.18, 0.05], [0.19, 0.03], [0.02, -0.17]], 0.6 - 0.32 * close)
      reachFor(arms, mouths, out, to, (i) => clamp01(0.35 + (t / grab) * 0.65 - i * 0.04), 0.12 + 0.62 * close, back)
      shudder(camera, t, 0.4 + 1.8 * smooth(grab - 0.05, grab, t))
      const [lx, ly, lz] = ahead(held, yaw + 1.1, 0.4, 0.35)
      return { at: [lx, ly, lz], intensity: 2.2, tint: 0xfff0dc }
    },
  }
}

/** ANM-35: 鏡の中の人は、見つめている間だけ近づく。映らなくなるまで見ていると、真後ろに来ている */
export function createMirrorAmbush({ library, scene, mirror }: TraceHost, _camera: PerspectiveCamera): Ambush {
  /** 見つめていられる秒数・見ていると見なす、視線の中心からのずれ（ラジアン）・鏡の高さと、見える距離（m） */
  const RULE = { limit: 3.4, within: 0.15, high: 2.75, far: 15 } as const
  const object = markDynamic(new Group())
  const head = createBuriedHead(library, SHELF_PALLOR)
  let [stared, nextCall] = [0, 0]
  return {
    build() {
      object.add(head.object)
      const random = createRandom(351)
      const strands = Array.from({ length: 720 }, (): Vector3[] => {
        // 左目だけを空けて、顔の半ばまで垂れる
        const a = (random() * 2 - 1) * PI
        const side = Math.sign(a) * Math.max(Math.abs(a), (a < 0 ? 0.52 : 0.02) + random() * 0.4)
        const [sin, cos, wide] = [Math.sin(side), Math.cos(side), 1 + random() * 0.14]
        const [phase, low] = [random() * 6, -0.55 - random() * 0.5]
        return [
          new Vector3(sin * 0.012, 0.306, cos * 0.012 - 0.012),
          new Vector3(sin * 0.05 * wide, 0.296, cos * 0.058 * wide - 0.008),
          new Vector3(sin * 0.088 * wide, 0.245, cos * 0.106 * wide),
          new Vector3(sin * 0.1 * wide, 0.15, cos * 0.124 * wide),
          new Vector3(sin * 0.1 * wide, 0.05, cos * 0.126 * wide),
          new Vector3(sin * 0.1 * wide + 0.006 * Math.sin(phase), -0.08, cos * 0.114 * wide),
          new Vector3(sin * 0.12 * wide + 0.014 * Math.sin(phase), low * 0.5, cos * 0.11),
          new Vector3(sin * 0.13 + 0.02 * Math.sin(phase + 1), low, cos * 0.1),
        ]
      })
      const hair = createLongHair(strands, 0.0024, 20, { lit: false, grows: false })
      // 首から下は、暗がりに沈んだ黒い服
      const body = new LatheGeometry([[0.05, 0.03], [0.062, -0.03], [0.085, -0.075], [0.19, -0.13], [0.225, -0.2], [0.22, -0.5], [0.26, -1.3]].map(([x, y]) => new Vector2(x, y)), 28)
      body.scale(1, 1, 0.62)
      object.add(new Mesh(body, new MeshStandardNodeMaterial({ color: 0x0c0d10, roughness: 0.95, side: DoubleSide })))
      object.add(hair.mesh)
      scene.add(object)
      return [0.1, 0.9].map((struck) => ({ x: 44, z: 44, yaw: PI, struck }))
    },
    begin() {
      object.visible = false
      ;[stared, nextCall] = [0, 0]
    },
    walk(view, stage) {
      const away = view.away(...MIRROR_AT)
      const rise = Math.atan2(RULE.high - 1.56, away)
      const looking = away < RULE.far && Math.hypot(view.bearing(...MIRROR_AT), view.pitch - rise) < RULE.within
      stared = Math.max(stared + (looking ? view.delta : -0.4 * view.delta), 0)
      const near = mirrorNearness(stage, away)
      mirror.setNearness(near + (1 - near) * clamp01(stared / RULE.limit))
      if (looking && view.clock > nextCall) {
        nextCall = view.clock + 0.95
        // 声は鏡からではなく、背中の側から聞こえる
        view.cue('whisper', view.x + Math.sin(view.yaw) * 2, view.z + Math.cos(view.yaw) * 2, clamp01(stared / RULE.limit))
      }
      return stared > RULE.limit
    },
    strike(t, camera, eye) {
      const { turn, close, blackout } = TIMELINE.roadMirror
      const yaw = eye.yaw + PI * 0.999
      turnHead(camera, eye, { yaw, pitch: 0 }, smooth(0, turn, t))
      const press = smooth(turn + 0.18, close, t)
      const [x, y, z] = ahead(eye, yaw, 0.52 - 0.25 * press, -0.15 + 0.02 * press)
      object.visible = true
      object.position.set(x, y, z)
      object.rotation.set(0, yaw, 0.1 + 0.16 * press)
      head.setPose({ blink: -0.9, gaze: 0, gazeY: 0, mouth: 0.15 + 1.25 * smooth(turn + 0.1, close, t) })
      shudder(camera, t, 0.3 + 1.5 * smooth(turn, close, t) + 2 * smooth(close, blackout, t))
      const [lx, ly, lz] = ahead(eye, yaw - 0.9, 0.2, -0.16)
      return { at: [lx, ly, lz], intensity: 0.55, tint: 0xe2ecff }
    },
  }
}
