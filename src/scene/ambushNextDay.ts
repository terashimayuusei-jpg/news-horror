import { CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, type PerspectiveCamera, PlaneGeometry, type Object3D } from 'three/webgpu'
import { max, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl'
import { TIMELINE } from '../anomaly/escalation.ts'
import { clamp01, markDynamic, mergeStatic, smooth, type Vec3 } from '../broadcast/kit.ts'
import { createSightingMap } from '../broadcast/models/bearTown.ts'
import { createBear, createVisitant } from '../broadcast/models/characters.ts'
import { createNeedleMesh, createSteel, createStuckNeedles, type NeedleSpot, setNeedle } from '../broadcast/models/needles.ts'
import { brush } from '../broadcast/models/props.ts'
import { createRandom } from '../broadcast/textures.ts'
import { ahead, type Ambush, shudder, turnHead, yawTo } from './ambushKit.ts'
import type { TraceHost } from './traceKit.ts'

const { PI } = Math

/** 途中で現れる物。隠している間も、準備のときに描けるよう、シーンへは初めから入れておく */
function hide(object: Object3D): void {
  object.visible = false
}

/** ANM-38: 枝道から灯荘まで、自分の足音に、4本足の音が重なる。止まると、向こうも1歩だけ遅れて止まる。振り向かずに帰れば、階段の下で離れていく */
export function createBeastAmbush({ scene }: TraceHost): Ambush {
  /** ついて来る区間（X）・振り向いて死ぬまでに聞こえる長さ（m）・間の長さ（m。初めと終わり）・見えてしまう向き（ラジアン）・4本足の歩幅（m） */
  const RULE = { from: 6, until: 70.6, warning: 3.4, behind: [5.4, 2.5], seen: 0.78, stride: 0.41 } as const
  const beast = createVisitant('beast')
  const object = markDynamic(beast?.object ?? new Group())
  /** 歩いた跡。獣は、この上をついて来る */
  let trail: { x: number; z: number; at: number }[] = []
  let [began, steps, still, echoed, nextPant, over] = [-1, 0, 0, false, 0, false]
  let spot: readonly [number, number] = [0, 0]
  return {
    build() {
      scene.add(object)
      return [0.1, 0.5].map((struck) => ({ x: 40, z: 32, yaw: -PI / 2, struck }))
    },
    begin() {
      hide(object)
      trail = []
      ;[began, steps, still, echoed, nextPant, over] = [-1, 0, 0, false, 0, false]
      spot = [0, 0]
    },
    walk(view) {
      const { x, z, distance, clock, delta } = view
      const last = trail[trail.length - 1]
      if (!last || distance - last.at > 0.12) trail.push({ x, z, at: distance })
      if (over) return false
      if (began < 0) {
        if (x > RULE.from && z > 28) began = distance
        return false
      }
      const walked = distance - began
      const near = smooth(0, 85, walked)
      const back = distance - (RULE.behind[0] + (RULE.behind[1] - RULE.behind[0]) * near)
      const at = trail.findLast((point) => point.at <= back) ?? trail[0]
      spot = [at.x, at.z]
      const level = 0.3 + 0.7 * near
      const count = Math.floor(walked / RULE.stride)
      if (count > steps) {
        steps = count
        ;[still, echoed] = [0, false]
        view.cue('paws', ...spot, level)
      } else {
        still += delta
        // 止まった後に、1歩だけ余る
        if (still > 0.42 && !echoed) {
          echoed = true
          view.cue('paws', ...spot, level)
          nextPant = clock + 1.1
        }
        if (echoed && clock > nextPant) {
          nextPant = clock + 2.4
          view.cue('pant', ...spot, level)
        }
      }
      if (x > RULE.until) {
        over = true
        view.cue('pant', ...spot, 1)
        return false
      }
      return walked > RULE.warning && Math.abs(view.bearing(...spot)) < RULE.seen
    },
    strike(t, camera, eye) {
      const { mouth, blackout } = TIMELINE.roadBeast
      // 準備のときは、真後ろにいることにする
      const yaw = spot[0] === 0 ? eye.yaw : yawTo(eye, ...spot)
      turnHead(camera, eye, { yaw, pitch: 0.02 }, smooth(0, 0.12, t))
      // Lunge は、原点から 1.6m 先・高さ 1.5m の目へ、1.2秒で大口を開けて届く
      object.visible = true
      // 届いた後は、喉の奥が画面を覆うまで被さる
      const swallow = smooth(mouth - 0.08, blackout, t)
      const [x, , z] = ahead(eye, yaw, 1.6 - 0.3 * swallow)
      object.position.set(x, eye.at[1] - 1.5, z)
      object.rotation.y = yaw
      beast?.pose('Lunge', 1.2 - mouth + t, false)
      shudder(camera, t, 0.5 + 2 * smooth(mouth - 0.1, mouth + 0.1, t))
      const [lx, ly, lz] = ahead(eye, yaw + 0.5, 0.35, 0.28)
      return { at: [lx, ly, lz], intensity: 1.7, tint: 0xffe6cc }
    },
  }
}

/** ANM-45: 西の道で、地面が一定の間隔で揺れ、そのたびに街灯が弱まる。道の真ん中に濃くなる影から出れば、足は少し先へ落ち、やがて去る */
export function createGiantAmbush({ scene, unrest }: TraceHost): Ambush {
  /** 揺れる時刻・落ちる時刻・そのときに見る時刻（秒）、影の下と見なす、中央からの幅（m）、大きさ（倍率）、残す距離（m） */
  const RULE = { from: -25, beats: [0, 1.5, 2.8, 3.9, 4.8], land: 5.7, judge: 4.95, half: 1.45, scale: 0.3, beside: 7.5 } as const
  const giant = createVisitant('giant')
  const object = markDynamic(new Group())
  if (giant) {
    giant.object.scale.setScalar(RULE.scale)
    object.add(giant.object)
  }
  // 影。足の裏の形に、縁がぼける
  const depth = uniform(0)
  const shade = new MeshBasicNodeMaterial({ color: 0x010102, transparent: true, depthWrite: false })
  const p = uv().sub(0.5).mul(2)
  const heel = p.sub(vec2(0, -0.45)).mul(vec2(1.5, 1.75)).length()
  const ball = p.sub(vec2(0.04, 0.34)).mul(vec2(1.12, 1.5)).length()
  shade.opacityNode = max(smoothstep(1, 0.45, heel), smoothstep(1, 0.4, ball)).mul(depth)
  const shadow = markDynamic(new Mesh(new PlaneGeometry(3.3, 5.6).rotateX(-PI / 2), shade))
  shadow.rotation.y = -PI / 2
  shadow.renderOrder = 3
  let [since, beat, landed, spotX] = [-1, 0, false, 0]
  return {
    build() {
      scene.add(object, shadow)
      return [0.1, 1].map((struck) => ({ x: -12, z: 0, yaw: -PI / 2, struck }))
    },
    begin() {
      hide(object)
      hide(shadow)
      ;[since, beat, landed] = [-1, 0, false]
    },
    walk(view) {
      const { x, z, delta } = view
      if (since < 0) {
        if (x > RULE.from && x < -4 && Math.abs(z) < 3) since = 0
        return false
      }
      if (since > 14) return false
      since += delta
      if (beat < RULE.beats.length && since >= RULE.beats[beat]) {
        beat++
        view.cue('quake', x - 30 + beat * 5, 0, beat / 6)
      }
      const tremble = RULE.beats.reduce<number>((sum, at, i) => sum + (since > at ? Math.exp(-5 * (since - at)) * ((i + 1) / 7) : 0), 0)
      const gone = smooth(8.4, 10.4, since)
      unrest.dark = 0.94 * (beat / RULE.beats.length) * (since < RULE.land ? 1 - 0.5 * Math.exp(-7 * (since - RULE.beats[Math.max(beat - 1, 0)])) : 1) * (1 - gone)
      unrest.shake = tremble + (since > RULE.land ? 2.4 * Math.exp(-2.6 * (since - RULE.land)) : 0)
      // 頭の上の影は、落ちる場所が決まるまで、歩く人についてくる
      if (since < RULE.judge) spotX = x
      shadow.visible = since > 1.4 && since < RULE.land
      shadow.position.set(spotX, 0.045, 0)
      const close = smooth(1.4, RULE.judge, since)
      depth.value = 0.25 + 0.72 * close
      shadow.scale.setScalar(1.7 - 0.7 * close)
      if (since >= RULE.judge && !landed) {
        landed = true
        if (Math.abs(z) < RULE.half) return true
        // 避けた人の、少し先へ落ちる
        spotX = Math.min(x + RULE.beside, 0)
      }
      if (landed) {
        const since2 = since - RULE.land
        object.visible = since2 < 4
        object.position.set(spotX, 0, 0)
        object.rotation.y = PI / 2
        // 踏んだ足は、しばらくして持ち上がり、去っていく
        giant?.pose('Stomp', since2 < 1.9 ? 2.2 + Math.min(since2, 1.7) : 2.2 - (since2 - 1.9), false)
        if (since2 >= 0 && since2 < delta) view.cue('quake', spotX, 0, 1.4)
      }
      return false
    },
    strike(t, camera, eye) {
      const { up, land } = TIMELINE.roadGiant
      // 見上げるまでは残す。準備でも、ここで影を写しておく
      shadow.visible = t < 0.2
      turnHead(camera, eye, { yaw: eye.yaw, pitch: 1.28 }, smooth(0.04, up, t), 0.05)
      object.visible = true
      const [x, , z] = ahead(eye, eye.yaw, 0.5)
      object.position.set(x, eye.at[1] - 0.12, z)
      object.rotation.y = eye.yaw + PI
      giant?.pose('Stomp', 2.2 - land + t, false)
      shudder(camera, t, 0.4 + 1.6 * smooth(0.3, land, t))
      unrest.dark = 0.94
      // 灯は、落ちてくる足の裏を下から追う
      const high = 1 - clamp01(t / land)
      const [lx, , lz] = ahead(eye, eye.yaw + 0.9, 1.4)
      return { at: [lx, eye.at[1] - 0.5 + 2.6 * high, lz], intensity: 26 + 160 * high, tint: 0xcfd8ea }
    },
  }
}

/** 爪が目の前を裂く跡。camera に付けて、上から下へ引く */
function createSlash(): { object: Mesh; setDrawn(level: number): void } {
  const drawn = uniform(0)
  const material = new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: DoubleSide, fog: false })
  const p = uv()
  const from = p.y.oneMinus()
  // 4本の筋。中ほどが太く、抜けるほど細い
  const lane = p.x.mul(4).add(from.mul(from).mul(0.35))
  const off = lane.fract().sub(0.5).abs()
  const thick = from.mul(PI).sin().max(0).pow(0.6).mul(0.27)
  const cut = smoothstep(thick, thick.mul(0.72), off).mul(smoothstep(drawn, drawn.sub(0.06), from))
  const edge = smoothstep(thick.mul(0.45), thick, off)
  material.colorNode = vec3(0.24, 0.012, 0.01).mul(edge)
  material.opacityNode = cut
  const object = new Mesh(new PlaneGeometry(0.24, 0.17), material)
  object.renderOrder = 60
  object.position.z = -0.12
  object.rotation.z = -0.42
  object.raycast = () => {}
  return {
    object,
    setDrawn(level) {
      object.visible = level > 0
      drawn.value = level * 1.06
    },
  }
}

/** ANM-91: 枝道の自販機が、鼻息とともに揺れている。入口の地図の印は「今夜」、この道にある。離れた側を通れば、出てこない */
export function createBearAmbush({ library, scene, town, machine }: TraceHost, camera: PerspectiveCamera): Ambush {
  /** 自販機の位置と、近すぎる範囲（m）・揺れる間隔（秒） */
  const home = machine.position.clone()
  const RULE = { from: 6.5, half: 1.95, near: 32.5, every: 1.5 } as const
  const bear = createBear('bear')
  const object = markDynamic(new Group())
  if (bear) {
    bear.object.scale.setScalar(1.5)
    object.add(bear.object)
  }
  const signs = new Group()
  const slash = createSlash()
  let [nextRattle, rattled, over] = [0, -9, false]
  /** 正面の下の縁を軸に、手前へ倒す */
  const topple = (angle: number, tilt = 0): void => {
    const hinge = 0.33
    machine.rotation.set(angle, 0, tilt)
    machine.position.set(home.x, home.y + Math.sin(angle) * hinge, home.z + hinge - Math.cos(angle) * hinge)
  }
  return {
    build() {
      scene.add(object)
      camera.add(slash.object)
      const map = createSightingMap(library)
      map.setApproach(3)
      map.object.position.set(8.2, 0, 35.5)
      map.object.rotation.y = PI + 0.42
      // 中から押し出された缶が、道まで転がっている
      const can = brush(0.35, 0.4)
      const cans = new Group()
      const random = createRandom(914)
      for (let i = 0; i < 13; i++) {
        const [x, z] = [home.x + (random() - 0.5) * 3, home.z + 0.9 + random() ** 1.4 * 3.4]
        can(cans, new CylinderGeometry(0.033, 0.033, 0.12, 12).rotateZ(PI / 2), [0xa03028, 0x2c4a7c, 0xb8b4a4, 0x3a5c3c][i % 4], [x, 0.05 + (z < 29.4 ? 0.1 : 0), z], [0, random() * 6, 0])
      }
      mergeStatic(cans)
      signs.add(markDynamic(map.object), markDynamic(cans))
      town.branch.add(markDynamic(signs))
      return [{ x: 5, z: 32, yaw: -PI / 2 - 0.3 }, ...[0.2, 0.7, 1.1].map((struck) => ({ x: 16.4, z: 31.5, yaw: -PI / 2, struck }))]
    },
    begin(waiting) {
      hide(object)
      slash.setDrawn(0)
      topple(0)
      signs.visible = waiting
      ;[nextRattle, rattled, over] = [0, -9, false]
    },
    walk(view) {
      const { x, z, clock } = view
      const inBranch = z > 28 && z < 36 && x > RULE.from && x < 40
      if (inBranch && !over && clock > nextRattle) {
        const near = clamp01(1.15 - view.away(home.x, home.z) / 15)
        nextRattle = clock + RULE.every * (1.15 - 0.45 * near)
        rattled = clock
        view.cue('rattle', home.x, home.z, near)
        view.cue('snort', home.x, home.z, near)
      }
      const since = clock - rattled
      const jolt = since < 0.5 ? Math.exp(-5 * since) : 0
      topple(0.045 * jolt * Math.abs(Math.sin(since * 27)), 0.03 * jolt * Math.sin(since * 41))
      if (!over && x > home.x + 3.4 && z > 28) over = true
      return !over && inBranch && Math.abs(x - home.x) < RULE.half && z < RULE.near
    },
    strike(t, view, eye) {
      const { fall, leap, claw, blackout } = TIMELINE.roadBear
      const yaw = yawTo(eye, home.x, home.z - 0.2)
      turnHead(view, eye, { yaw, pitch: 0.02 + 0.1 * smooth(leap, claw, t) }, smooth(0, 0.16, t))
      topple(1.42 * clamp01(t / fall) ** 2)
      // 倒れた自販機を踏み越えて、立ち上がりながら来る
      const come = smooth(leap - 0.12, claw, t) ** 1.25
      const [fx, fy, fz] = [home.x, 0.35, home.z - 0.35]
      const [ex, , ez] = ahead(eye, yaw, 1.36)
      object.visible = true
      object.position.set(fx + (ex - fx) * come, fy + (eye.at[1] - 1.08 - fy) * come + 0.2 * Math.sin(PI * come), fz + (ez - fz) * come)
      object.rotation.set(-0.3 * Math.sin(PI * 0.85 * come), yaw, 0.1 * come, 'YXZ')
      bear?.pose('Walk', 0.25 + t * 1.9, true)
      slash.setDrawn(smooth(claw, blackout - 0.03, t))
      shudder(view, t, 0.6 + 2.2 * smooth(claw - 0.12, claw, t))
      const [lx, ly, lz] = ahead(eye, yaw - 0.6, 0.5, 0.5)
      return { at: [lx, ly, lz] as Vec3, intensity: 5, tint: 0xfff0dc }
    },
  }
}

/** ANM-88: 住宅街の道に、針が刺さっている。空から風を切る音が3度する。見上げなければ、目の前の道に刺さって終わる */
export function createNeedleAmbush({ scene }: TraceHost): Ambush {
  /** 音のする時刻と、落ちる時刻（秒）・見上げたと見なす向き（ラジアン）・見上げたときに落ちてくる本数 */
  const RULE = { from: 39, whistles: [0, 1.6, 3.2], lands: 4.9, grace: 0.45, up: 0.34, swarm: 170 } as const
  const steel = createSteel()
  // 空に止まる針は、暗い鋼にする。街灯の色を返す筋だけが光る
  const dark = createSteel()
  dark.color.set(0x8a929c)
  dark.emissiveIntensity = 0.05
  dark.metalness = 0.35
  dark.roughness = 0.3
  const falling = createNeedleMesh(dark, RULE.swarm)
  /** 見上げた人を囲んで止まる針。視線からの、横と縦のずれ（ラジアン）・遅れ・距離（m）・長さ（m） */
  const swarm = ((random) => Array.from({ length: RULE.swarm }, (_, i) => ({
    side: i === 0 ? 0 : (random() - 0.5) * 1.9,
    rise: i === 0 ? 0 : (random() - 0.5) * 1.25,
    late: i === 0 ? 0 : random() * 0.1,
    far: i === 0 ? 0.13 : 0.34 + random() ** 1.5 * 2.6,
    long: i === 0 ? 0.42 : 0.5 + random() * 0.4,
  })))(createRandom(882))
  const thick = 0.011
  let [since, heard, landed] = [-1, 0, false]
  let spot: Vec3 = [44, 0, 46]
  const stuckField = new Group()
  return {
    build() {
      const random = createRandom(881)
      const spots = Array.from({ length: 74 }, (): NeedleSpot => {
        const side = random() < 0.5 ? -1 : 1
        return { at: [44 + side * (0.75 + random() ** 0.8 * 1.7), 0, 35.5 + random() * 26], lean: [(random() - 0.5) * 0.3, 1, (random() - 0.5) * 0.3], long: 0.5 + random() * 0.5 }
      })
      const field = createStuckNeedles(steel, spots, 0.0075)
      field.setAmount(1)
      stuckField.add(field.mesh)
      scene.add(markDynamic(stuckField), falling)
      return [{ x: 44, z: 36, yaw: PI }, { x: 44, z: 44, yaw: PI, struck: 0.5 }]
    },
    begin(waiting) {
      stuckField.visible = waiting
      hide(falling)
      ;[since, heard, landed] = [-1, 0, false]
    },
    walk(view) {
      const { x, z, yaw, pitch, delta } = view
      if (since < 0) {
        if (x > 40 && z > RULE.from && z < 58) since = 0
        return false
      }
      if (since > RULE.lands + 3) return false
      since += delta
      if (heard < RULE.whistles.length && since >= RULE.whistles[heard]) {
        heard++
        view.cue('whistle', x, z - 0.5, 0.45 + heard * 0.18)
      }
      if (since > RULE.grace && since < RULE.lands && pitch > RULE.up) return true
      if (since < RULE.lands - 0.3) spot = [x - Math.sin(yaw) * 1.9, 0, z - Math.cos(yaw) * 1.9]
      // 見上げなかった人の、目の前に刺さる
      falling.visible = since > RULE.lands - 0.25
      falling.count = 1
      const drop = Math.max(RULE.lands - since, 0)
      const ring = 0.05 * Math.exp(-3 * Math.max(since - RULE.lands, 0)) * Math.sin(since * 70)
      setNeedle(falling, 0, { at: [spot[0], drop * 90, spot[2]], lean: [0.06 + ring, 1, 0.04], long: 1.5 }, thick)
      falling.instanceMatrix.needsUpdate = true
      if (!landed && drop === 0) {
        landed = true
        view.cue('stuck', spot[0], spot[2], 1)
      }
      return false
    },
    strike(t, camera, eye) {
      const { stop, drive, blackout } = TIMELINE.roadNeedle
      const pitch = Math.max(eye.pitch, 0.62)
      turnHead(camera, eye, { yaw: eye.yaw, pitch }, smooth(0, 0.14, t))
      // 空いっぱいの針が落ちてきて、瞳の手前で一斉に止まる。震えながら、少しずつ近づく
      const along = (far: number, side: number, rise: number): Vec3 => {
        const [forward, lift] = [Math.cos(pitch) * far - Math.sin(pitch) * rise, Math.sin(pitch) * far + Math.cos(pitch) * rise]
        const [sin, cos] = [Math.sin(eye.yaw), Math.cos(eye.yaw)]
        return [camera.position.x - sin * forward + cos * side, camera.position.y + lift, camera.position.z - cos * forward - sin * side]
      }
      for (const [i, { side, rise, late, far, long }] of swarm.entries()) {
        const arrive = stop + late
        const hover = far * (1 - 0.35 * smooth(arrive, drive, t))
        const reach = t < arrive ? 40 * (1 - t / arrive) + hover : hover * (1 - 1.1 * smooth(drive, blackout, t) ** 2)
        const shiver = t > arrive ? Math.sin(t * 90 + i) * 0.0014 : 0
        const at = along(reach, Math.tan(side) * reach + shiver, Math.tan(rise) * reach)
        // 先は目を、尻は空を向く
        const tail = along(reach + 1, Math.tan(side) * (reach + 0.75) + 0.2, Math.tan(rise) * (reach + 0.75) + 0.3)
        setNeedle(falling, i, { at, lean: [tail[0] - at[0], tail[1] - at[1], tail[2] - at[2]], long }, thick * (i === 0 ? 0.34 : 0.3))
      }
      falling.visible = true
      falling.count = swarm.length
      falling.instanceMatrix.needsUpdate = true
      shudder(camera, t, t > stop ? 0.35 : 0)
      return { at: along(0.1, -0.4, -0.25), intensity: 1.6, tint: 0xe8f0ff }
    },
  }
}
