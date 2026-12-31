import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  type Camera,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  MeshLambertMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  type PointLight,
  Quaternion,
  type Texture,
  TorusGeometry,
  Vector3,
} from 'three/webgpu'
import { atan, color, float, floor, fract, hash, mix, mx_noise_float, normalLocal, positionLocal, sin, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl'
import { ESCALATION, TIMELINE } from '../anomaly/escalation.ts'
import { addMesh, mergeStatic, smooth } from '../broadcast/kit.ts'
import { bakeVisitant, createVisitant } from '../broadcast/models/characters.ts'
import { createRandom } from '../broadcast/textures.ts'
import type { FatalScene } from './fatalScenes.ts'
import { ROOM } from './room.ts'
import { TILE } from './roomSurfaces.ts'
import { projectUv, sheet, turned } from './shapes.ts'

/** ANM-95 の結末の調整値。長さは m */
const SHIP = {
  /** 部屋の真上に浮く船の、底の高さ・半径・光の口の半径 */
  y: 13.5,
  radius: 10,
  mouth: 1.35,
  beamColor: 0xdcecff,
  /** 天井の隙間から差す光と、屋根が飛んだ後の光。船の中で、頭の上から照らす灯 */
  leak: 5,
  beam: 15,
  lampColor: 0xc4dcd2,
  lamp: 3.1,
  /** 吹き飛ぶ天井の、割れ方（横・奥行きの枚数） */
  tiles: [8, 9],
  papers: 26,
  motes: 150,
} as const

/**
 * 船の中で、台を囲む宇宙人。angle は正面からの角度（ラジアン、右が正）、away は目からの距離（m）、
 * bow は屈み込む動き（Loom）を何秒の姿で止めておくか
 */
const WATCHERS = [
  { angle: 0, away: 0.95, bow: 0 },
  { angle: -0.72, away: 1.22, bow: 1.5 },
  { angle: 0.7, away: 1.28, bow: 1.1 },
  { angle: -1.32, away: 1.12, bow: 2.1 },
  { angle: 1.36, away: 1.14, bow: 1.9 },
  { angle: -2.05, away: 1.25, bow: 1.2 },
  { angle: 2.1, away: 1.2, bow: 1.6 },
] as const

/** 暗がりに並ぶ、奥の列（角度・距離・身長の倍率） */
const CROWD = [
  [-0.34, 2.2, 1], [0.33, 2.3, 1.05], [-1.02, 2.1, 0.96], [1.02, 2.15, 1.02], [-1.68, 2.15, 1.04], [1.72, 2.05, 0.97],
  [0.02, 2.75, 1.08], [-0.62, 2.8, 1], [0.66, 2.75, 0.94], [-1.32, 2.7, 1.06], [1.36, 2.8, 1.02], [-0.18, 2.6, 0.9], [2.3, 2.2, 1], [-2.35, 2.2, 1.03],
] as const

/** 船の底。同心の段と、放射状の骨、間に並ぶ小さな灯。光の口から照り返す光だけで見せる。 */
function createHull(): { object: Group; setTime(time: number): void } {
  const object = new Group()
  const { radius: R, mouth } = SHIP
  const seconds = uniform(0)
  const steel = new MeshBasicNodeMaterial({ fog: false, side: DoubleSide })
  const p = positionLocal
  const r = p.xz.length()
  const turn = atan(p.z, p.x).div(Math.PI * 2).add(0.5)
  const toward = vec3(0, -2.6, 0).sub(p)
  const spread = toward.length()
  const facing = normalLocal.dot(toward.div(spread)).abs()
  // 板の継ぎ目。外へ行くほど、枚数が増える
  const ring = floor(r.mul(1.15))
  const across = fract(turn.mul(ring.mul(9).add(14)))
  const seam = smoothstep(0.03, 0.055, across).mul(smoothstep(0.97, 0.945, across)).mul(smoothstep(0.03, 0.07, fract(r.mul(1.15))))
  const plate = hash(floor(turn.mul(ring.mul(9).add(14))).add(ring.mul(131)))
  const worn = mx_noise_float(p.mul(1.7)).mul(0.22).add(mx_noise_float(p.mul(7)).mul(0.1)).add(1)
  const light = facing.mul(9).div(spread.mul(spread).mul(0.42).add(1))
  const base = mix(color(0x3a4046), color(0x6c747a), plate.mul(0.8)).mul(worn).mul(seam.mul(0.75).add(0.25))
  // 段の奥に並ぶ灯。1周するように、順に明るむ
  const cells = turn.mul(48)
  const port = smoothstep(0.34, 0.22, vec2(fract(cells).sub(0.5).mul(1.1), r.sub(6.15).mul(1.8)).length())
  const wave = sin(turn.mul(Math.PI * 4).sub(seconds.mul(1.8))).mul(0.5).add(0.5)
  steel.colorNode = base.mul(light).mul(color(SHIP.beamColor)).add(color(0xffb46a).mul(port).mul(wave.mul(0.9).add(0.2)))
  const profile = [[mouth, 0.9], [mouth, 0.02], [mouth + 0.05, 0], [mouth + 0.45, 0.02], [mouth + 0.5, 0.06], [mouth + 0.52, 0.4], [2.7, 0.44], [2.74, 0.2], [4.1, 0.34], [4.15, 0.38], [4.2, 0.85], [5.5, 0.98], [5.55, 1.3], [6.8, 1.42], [6.84, 1.2], [6.9, 1.16], [8.9, 1.75], [8.95, 1.8], [9, 2.1], [R, 2.5], [R + 0.1, 2.7], [R - 0.4, 3.1]] as const
  addMesh(object, turned(profile, 120), steel)
  const random = createRandom(953)
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2
    const rib = new BoxGeometry(1.2, 0.16, i % 5 === 0 ? 0.26 : 0.09).translate(4.85, 0.9, 0).rotateY(a)
    addMesh(object, rib, steel)
  }
  for (let i = 0; i < 90; i++) {
    const [a, at] = [random() * Math.PI * 2, i < 34 ? 2.15 + random() * 0.45 : 7 + random() * 1.8]
    const [w, h, d] = [0.1 + random() * 0.35, 0.06 + random() * 0.18, 0.08 + random() * 0.3]
    addMesh(object, new BoxGeometry(w, h, d).translate(at, i < 34 ? 0.4 : 1.2 + (at - 7) * 0.29, 0).rotateY(a), steel)
  }
  mergeStatic(object)
  // 光の口。絞りの羽根の向こうが、白く光る
  const glow = new MeshBasicNodeMaterial({ fog: false, side: DoubleSide })
  const from = uv().sub(0.5).length().mul(2)
  const blade = fract(atan(uv().y.sub(0.5), uv().x.sub(0.5)).div(Math.PI * 2).add(from.mul(0.22)).mul(9))
  glow.colorNode = color(SHIP.beamColor).mul(mix(float(6), float(0.7).add(blade.mul(0.8)), smoothstep(0.5, 0.56, from)))
  addMesh(object, new CircleGeometry(mouth, 64), glow, [0, 0.5, 0], [Math.PI / 2, 0, 0])
  return { object, setTime: (time) => void (seconds.value = time) }
}

/** 暗がりに並ぶ列。2通りの姿の軽い形を、大きさと向きを変えて並べる。 */
function createLurkers(): Group {
  const object = new Group()
  const skin = new MeshLambertMaterial({ color: 0x74807a, vertexColors: true })
  const matrix = new Matrix4()
  for (const half of [0, 1]) {
    const geometry = bakeVisitant(half === 0 ? 0 : 1.2, 0.013)
    if (!geometry) continue
    const row = CROWD.filter((_, i) => i % 2 === half)
    const bodies = new InstancedMesh(geometry, skin, row.length)
    for (const [i, [angle, away, tall]] of row.entries()) {
      const turn = new Quaternion().setFromEuler(new Euler(0, -angle, Math.sin(i * 7 + half) * 0.05))
      bodies.setMatrixAt(i, matrix.compose(new Vector3(Math.sin(angle) * away, 0, -Math.cos(angle) * away), turn, new Vector3().setScalar(tall)))
    }
    bodies.frustumCulled = false
    object.add(bodies)
  }
  return object
}

/** 船の中。湿った骨組みの、丸い部屋。頭の上に、輪の形の灯がある。原点は、目の真下の床。 */
function createChamber(eye: number): Group {
  const object = new Group()
  const wet = new MeshStandardNodeMaterial({ roughness: 0.34, metalness: 0.25, side: BackSide })
  const p = positionLocal
  const cloudy = mx_noise_float(p.mul(2.3)).mul(0.5).add(mx_noise_float(p.mul(9)).mul(0.25)).add(0.5)
  wet.colorNode = mix(color(0x1c2623), color(0x93a89f), cloudy).mul(smoothstep(0, 1.6, p.y).mul(0.6).add(0.4))
  wet.roughnessNode = mix(float(0.62), float(0.26), cloudy)
  // 肋骨のような骨組みが、天井の1点へ集まる
  addMesh(object, sheet(192, 30, [1, 1], 1, (u, v) => {
    const a = u * Math.PI * 2
    const rib = Math.abs(Math.sin(a * 8)) ** 0.35
    const rise = v * Math.PI * 0.5
    const r = 3.4 * Math.cos(rise) ** 0.62 + 0.02
    const inward = 1 - (1 - rib) * 0.13 - 0.02 * Math.sin(v * 46 + Math.sin(a * 5))
    return [Math.sin(a) * r * inward, 3.3 * Math.sin(rise), Math.cos(a) * r * inward]
  }), wet)
  const ground = new MeshStandardNodeMaterial({ color: 0x1a201e, roughness: 0.3, metalness: 0.2 })
  addMesh(object, new CircleGeometry(3.4, 48), ground, [0, 0, 0], [-Math.PI / 2, 0, 0])
  // 頭の上の灯。輪が3重になり、真ん中は暗い穴
  const lit = new MeshBasicNodeMaterial({ color: 0xd8efe4, fog: false })
  const shade = new MeshStandardNodeMaterial({ color: 0x2a322f, roughness: 0.4, metalness: 0.4 })
  for (const [r, w] of [[0.62, 0.035], [0.44, 0.02], [0.2, 0.028]] as const) {
    addMesh(object, new TorusGeometry(r, w, 10, 72), lit, [0, eye + 1.75, -0.35], [Math.PI / 2, 0, 0])
    addMesh(object, new TorusGeometry(r + w * 1.8, w * 1.1, 10, 72), shade, [0, eye + 1.76, -0.35], [Math.PI / 2, 0, 0])
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    addMesh(object, new CylinderGeometry(0.012, 0.02, 0.8, 8), shade, [Math.sin(a) * 0.5, eye + 2.1, -0.35 + Math.cos(a) * 0.5], [Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5])
  }
  mergeStatic(object)
  return object
}

/** 屋根が吹き飛び、空の船へ吸い上げられて、中で囲まれる。 */
export function createAbduction(glare: PointLight, wallpaper: Texture): FatalScene {
  const line = TIMELINE.abduction
  const object = new Group()
  const outside = new Group()
  const aboard = new Group()
  object.add(outside, aboard)
  const random = createRandom(951)
  const [matrix, place, turn, size, euler] = [new Matrix4(), new Vector3(), new Quaternion(), new Vector3(), new Euler()]

  // 天井は、裏の下地ごと四角く割れる。壁紙の柄は、割れる前の天井と同じ位置で貼る
  const [columns, rows] = SHIP.tiles
  const [wide, deep] = [ROOM.width / columns, (ROOM.frontZ - ROOM.backZ) / rows]
  const paper = new MeshLambertMaterial({ map: wallpaper })
  const board = new MeshLambertMaterial({ color: 0x6a5c4a })
  const tiles = Array.from({ length: columns * rows }, (_, i) => {
    const x = ((i % columns) + 0.5) * wide - ROOM.width / 2
    const z = (Math.floor(i / columns) + 0.5) * deep + ROOM.backZ
    const tile = new Group()
    addMesh(tile, projectUv(new BoxGeometry(wide, 0.012, deep).translate(x, ROOM.height + 0.006, z), TILE.wall).translate(-x, -ROOM.height, -z), paper)
    addMesh(tile, new BoxGeometry(wide * 0.98, 0.07, deep * 0.98), board, [0, 0.05, 0])
    outside.add(tile)
    return {
      tile,
      x,
      z,
      delay: Math.hypot(x, z) * 0.16 + random() * 0.14,
      push: [x * (0.5 + random() * 0.7) + random() - 0.5, 3 + random() * 2.5, z * (0.5 + random() * 0.7) + random() - 0.5] as const,
      spin: [random() * 7 - 3.5, random() * 5 - 2.5, random() * 7 - 3.5] as const,
      shiver: random() * 9,
    }
  })
  const strength = uniform(0)
  const leak = new MeshBasicNodeMaterial({ fog: false })
  leak.colorNode = color(SHIP.beamColor).mul(strength.mul(5))
  const above = addMesh(outside, new PlaneGeometry(ROOM.width, ROOM.frontZ - ROOM.backZ), leak, [0, ROOM.height + 0.16, (ROOM.frontZ + ROOM.backZ) / 2], [Math.PI / 2, 0, 0])

  const ship = createHull()
  ship.object.position.set(0, SHIP.y, 0)
  outside.add(ship.object)
  // 部屋へ降りる光の柱。塵の筋が、上へ流れる
  const beam = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false })
  const rush = uniform(0)
  const streak = mx_noise_float(vec3(uv().x.mul(26), uv().y.mul(3).sub(rush), 3)).mul(0.5).add(0.5)
  beam.colorNode = color(SHIP.beamColor).mul(streak.pow(2).mul(0.15).add(0.02)).mul(smoothstep(0, 0.35, uv().y).mul(0.9).add(0.1)).mul(strength)
  for (const [low, high] of [[2.5, 1.25], [1.5, 0.8]] as const) addMesh(outside, new CylinderGeometry(high, low, SHIP.y - 2.2, 48, 1, true), beam, [0, (SHIP.y + 2.6) / 2, 0]).frustumCulled = false
  const halo = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false, side: DoubleSide })
  const fade = uv().sub(0.5).length().mul(2).oneMinus().max(0)
  halo.colorNode = color(SHIP.beamColor).mul(fade.pow(3).mul(1.1).add(fade.pow(9).mul(2.5))).mul(strength)
  addMesh(outside, new PlaneGeometry(11, 11), halo, [0, SHIP.y - 0.4, 0], [Math.PI / 2, 0, 0])

  // 光に吸われて昇る塵と、紙
  const dust = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false, side: DoubleSide })
  dust.colorNode = color(SHIP.beamColor).mul(smoothstep(0.5, 0.1, uv().sub(0.5).length())).mul(0.8)
  const motes = new InstancedMesh(new PlaneGeometry(1, 1), dust, SHIP.motes)
  const papers = new InstancedMesh(new PlaneGeometry(0.21, 0.297, 3, 3), new MeshLambertMaterial({ color: 0xb8b4a8, side: DoubleSide }), SHIP.papers)
  const floating = (count: number, reach: number, quick: number) =>
    Array.from({ length: count }, () => ({ a: random() * Math.PI * 2, r: 0.35 + random() ** 0.7 * reach, y: random(), speed: quick * (0.6 + random() * 0.8), spin: random() * 6 - 3, big: 0.008 + random() ** 3 * 0.022 }))
  const [moteSpots, paperSpots] = [floating(SHIP.motes, 1.5, 1.4), floating(SHIP.papers, 1.2, 1)]
  for (const swarm of [motes, papers]) {
    swarm.frustumCulled = false
    outside.add(swarm)
  }

  const [shipX, shipY, shipZ] = ESCALATION.shipAt
  const [EYE, EYE_Z] = [1.1, 0.55]
  aboard.position.set(shipX, shipY, shipZ + EYE_Z)
  aboard.add(createChamber(EYE), createLurkers())
  const watchers = WATCHERS.flatMap(({ angle, away, bow }, i) => {
    const alien = createVisitant('alien')
    if (!alien) return []
    alien.object.position.set(Math.sin(angle) * away, 0, -Math.cos(angle) * away)
    alien.object.rotation.y = -angle
    aboard.add(alien.object)
    return [{ alien, bow, phase: i * 1.37 }]
  })

  // 光の口へ飲まれるときの、視界を埋める白
  const whiteout = new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false })
  const white = uniform(0)
  whiteout.colorNode = vec3(3)
  whiteout.opacityNode = white
  const veil = addMesh(object, new PlaneGeometry(2, 2), whiteout)
  veil.renderOrder = 10

  return {
    object,
    update(t, time, camera: Camera) {
      const inside = t >= line.faint
      outside.visible = !inside && t >= line.seams
      aboard.visible = inside
      white.value = inside ? 0 : smooth(line.white - 0.75, line.white - 0.1, t)
      veil.visible = !inside && t > line.white - 0.8
      veil.position.set(0, 0, -0.3).applyQuaternion(camera.quaternion).add(camera.position)
      veil.quaternion.copy(camera.quaternion)
      if (inside) {
        glare.color.set(SHIP.lampColor)
        glare.intensity = SHIP.lamp * (1 + 0.04 * Math.sin(time * 9))
        glare.position.set(shipX - 0.3, shipY + EYE + 0.62, shipZ + EYE_Z + 0.12)
        for (const [i, { alien, bow, phase }] of watchers.entries()) {
          // 正面の1体だけが、最後に屈み込む。ほかは、覗き込んだ姿のまま、わずかに揺れる
          if (i === 0 && t >= line.loom) alien.pose('Loom', (t - line.loom) * 1.2, false)
          else if (i === 0) alien.pose('Idle', 0, false)
          else alien.pose('Loom', bow + 0.28 * Math.sin(time * 0.8 + phase), false)
        }
        return
      }
      if (!outside.visible) return
      const opened = smooth(line.seams, line.tear, t) ** 1.6
      const torn = t - line.tear
      strength.value = torn > 0 ? 1 + 1.4 * Math.exp(-torn * 2) : opened
      rush.value = time * 0.9
      ship.setTime(time)
      above.visible = torn < 0.12
      ship.object.visible = torn > 0
      ship.object.rotation.y = time * 0.05
      for (const { tile, x, z, delay, push, spin, shiver } of tiles) {
        const since = Math.max(torn - delay, 0)
        const quake = opened * 0.006 * Math.sin(time * 55 + shiver)
        tile.scale.set(1 - 0.09 * opened, 1, 1 - 0.09 * opened)
        tile.position.set(x + push[0] * since * 1.5, ROOM.height + quake + 0.03 * opened * Math.abs(Math.sin(shiver)) + push[1] * since + 5 * since ** 2, z + push[2] * since * 1.5)
        tile.rotation.set(spin[0] * since + quake, spin[1] * since, spin[2] * since + quake * 2)
        tile.visible = since < 1.6
      }
      const flow = Math.max(torn, 0)
      for (const [i, { a, r, y, speed, big }] of moteSpots.entries()) {
        const high = ((y * 11 + flow * speed * (1.2 + flow * 0.5)) % 11) + 0.3
        place.set(Math.cos(a + flow * 0.2) * r, high, 0.2 + Math.sin(a + flow * 0.2) * r)
        motes.setMatrixAt(i, matrix.compose(place, camera.quaternion, size.setScalar(torn > 0 ? big : 0)))
      }
      motes.instanceMatrix.needsUpdate = true
      for (const [i, { a, r, y, speed, spin }] of paperSpots.entries()) {
        const since = Math.max(flow - y * 2.4, 0)
        place.set(Math.cos(a + since * 0.5) * r, 0.2 + since * speed * 1.4 + since ** 2 * 0.7, 0.3 + Math.sin(a + since * 0.5) * r)
        turn.setFromEuler(euler.set(spin * since + a, spin * 0.7 * since, a * 2 + since))
        papers.setMatrixAt(i, matrix.compose(place, turn, size.setScalar(since > 0 ? 1 : 0)))
      }
      papers.instanceMatrix.needsUpdate = true
      glare.color.set(SHIP.beamColor)
      glare.intensity = torn > 0 ? SHIP.beam * (1 + Math.exp(-torn * 3)) : SHIP.leak * opened * (0.8 + 0.2 * Math.sin(time * 31))
      glare.position.set(0, torn > 0 ? 3.3 : ROOM.height - 0.25, -0.2)
    },
  }
}
