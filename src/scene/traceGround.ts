import {
  Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Object3D, PlaneGeometry, Vector3,
} from 'three/webgpu'
import { atan, attribute, cameraPosition, mix, mx_worley_noise_float, normalMap, positionWorld, sin, smoothstep, texture, time, uniform, uv, vec2, vec3 } from 'three/tsl'
import { addCable, addMesh, clamp01, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../broadcast/kit.ts'
import { createAirCrack } from '../broadcast/models/airCrack.ts'
import { brush, tinted } from '../broadcast/models/props.ts'
import { createTrafficCone, createUtilityPole } from '../broadcast/models/street.ts'
import { createPicture, createRandom } from '../broadcast/textures.ts'
import { WALK } from '../core/walker.ts'
import { FLATS } from './apartmentRear.ts'
import { createRelief, roundedBox, sheet } from './shapes.ts'
import { createFixture, type Trace, type TraceHost } from './traceKit.ts'
import { HOME } from './traceThings.ts'
import { type Chasm, RAGGED } from './townMood.ts'

const { PI } = Math

type Point = readonly [number, number]

/** 折れ線を、細かく割って細かく曲げる */
export function wander(points: readonly Point[], seed: number, step = 0.16, reach = 0.2): Point[] {
  const drift = createRelief(seed)
  const line: Point[] = []
  let walked = 0
  for (let i = 1; i < points.length; i++) {
    const [[x0, z0], [x1, z1]] = [points[i - 1], points[i]]
    const long = Math.hypot(x1 - x0, z1 - z0)
    const count = Math.max(1, Math.round(long / step))
    for (let k = 0; k < count; k++) {
      const t = k / count
      const off = drift(walked * 0.7, 3.1) * reach + drift(walked * 3.1, 9.7) * reach * 0.34
      line.push([x0 + (x1 - x0) * t - ((z1 - z0) / long) * off, z0 + (z1 - z0) * t + ((x1 - x0) / long) * off])
      walked += long / count
    }
  }
  return [...line, points[points.length - 1]]
}

/** 路面の高さ。灯荘の敷地は、道より1段高い */
const groundAt = (x: number, z: number): number => (x > 69.2 && z < 59.75 ? 0.055 : 0)

/** 路面の裂け目。wide は口の幅の半分。lava があれば、底が灼けて光る */
export function createFissure(library: SurfaceLibrary, line: readonly Point[], wide: number, seed: number, lava: MeshBasicNodeMaterial | null): Group {
  const object = new Group()
  const drift = createRelief(seed)
  const steps = line.length - 1
  const at = (v: number): { x: number; z: number; nx: number; nz: number; half: number } => {
    const i = Math.min(Math.round(v * steps), steps)
    const [x, z] = line[i]
    const [[ax, az], [bx, bz]] = [line[Math.max(i - 1, 0)], line[Math.min(i + 1, steps)]]
    const long = Math.hypot(bx - ax, bz - az) || 1
    const taper = Math.min(1, Math.min(v, 1 - v) * 9 + 0.04)
    return { x, z, nx: -(bz - az) / long, nz: (bx - ax) / long, half: wide * taper * (1 + 0.55 * drift(i * 0.31, 41)) }
  }
  const asphalt = library.material('asphalt', 0x5e5c5c)
  const dark = new MeshBasicMaterial({ color: 0x020202 })
  const heat = (deep: number, i: number): Color => {
    const k = clamp01(deep + 0.4 * drift(i * 0.9, 5) - 0.25 * Math.abs(drift(i * 2.3, 9)))
    return new Color().setRGB(0.05 + 2.3 * k ** 1.3, 0.004 + 0.92 * k ** 2.6, 0.002 + 0.16 * k ** 4)
  }
  const floor = sheet(6, steps, [0.4, 3], 1, (u, v) => {
    const { x, z, nx, nz, half } = at(v)
    return [x + nx * (u * 2 - 1) * half, 0.024 + groundAt(x, z), z + nz * (u * 2 - 1) * half]
  })
  if (lava) {
    const position = floor.getAttribute('position')
    const tones: number[] = []
    for (let i = 0; i < position.count; i++) {
      const across = Math.abs(((i % 7) / 6) * 2 - 1)
      const tone = heat(0.78 - across * 0.5, i / 7)
      tones.push(tone.r, tone.g, tone.b)
    }
    floor.setAttribute('color', new Float32BufferAttribute(tones, 3))
  }
  addMesh(object, floor, lava ?? dark).castShadow = false
  for (const side of [-1, 1]) {
    // 押し上げられた舗装。割れ口が高く、外へ向かって路面へ下りる
    addMesh(object, sheet(4, steps, [0.4, 3], 1.2, (u, v) => {
      const out = side < 0 ? 1 - u : u
      const { x, z, nx, nz, half } = at(v)
      const lift = 0.085 * clamp01(0.55 + drift(v * steps * 0.12, side * 7 + 20)) * Math.min(1, Math.min(v, 1 - v) * 8)
      const reach = half + out * (0.2 + 0.12 * drift(v * steps * 0.2, side * 9))
      return [x + nx * side * reach, 0.026 + groundAt(x, z) + lift * (1 - out) ** 1.5, z + nz * side * reach]
    }), asphalt).castShadow = false
  }
  const random = createRandom(seed)
  for (let i = 0; i < steps * 0.4; i++) {
    const { x, z, nx, nz, half } = at(random())
    const size = 0.02 + random() ** 2 * 0.07
    const side = (random() < 0.5 ? -1 : 1) * (half + 0.08 + random() * 0.34)
    addMesh(object, worldBox(size * 1.4, size * 0.7, size), asphalt, [x + nx * side, 0.026 + groundAt(x, z) + size * 0.2, z + nz * side], [random(), random() * 6, random()])
  }
  return object
}

/** ANM-17: 電柱が1本、家へもたれて倒れかかっている。道は割れ、舗装の板が段になって浮いている。二夜明けると、灯荘の屋根にもたれている */
export function createQuakeTrace({ library, scene }: TraceHost): Trace {
  let nextCreak = 0
  const poles = [null, { foot: [47.35, 0, 48.6], head: [40.2, 7.4, 48.1] }, { foot: [82.6, 0, 64.9], head: [81.4, 7.1, 56.9] }] as const
  return createFixture((stage) => {
    const { foot, head } = poles[stage as 1 | 2]
    const group = new Group()
    const pole = createUtilityPole(library, true)
    pole.position.fromArray(foot)
    pole.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3().fromArray(head).sub(new Vector3().fromArray(foot)).normalize())
    pole.updateMatrixWorld(true)
    group.add(pole)
    // 切れて垂れた電線
    const rubber = new MeshStandardNodeMaterial({ color: 0x0b0b0c, roughness: 0.6 })
    const tip = (off: number, y: number): Vec3 => new Vector3(off, y, 0.12).applyMatrix4(pole.matrixWorld).toArray() as Vec3
    const down: readonly (readonly [Vec3, Vec3, number])[] = stage === 1
      ? [[tip(-0.85, 9), [43.6, 0.03, 52.6], 0.9], [tip(0.5, 9), [45.6, 0.03, 45.2], 0.7], [tip(0.2, 8.3), [42.4, 0.03, 44.2], 1.1]]
      : [[tip(-0.85, 9), [79.4, 0.03, 60.9], 1.4], [tip(0.5, 9), [84.6, 0.03, 62.2], 1.2]]
    for (const [from, to, sag] of down) addCable(group, from, to, sag, 0.014, rubber)
    // 根元で持ち上がった地面
    const soil = library.material('soil', 0x5c5248)
    const asphalt = library.material('asphalt', 0x6a686a)
    const random = createRandom(170 + stage)
    for (let i = 0; i < 15; i++) {
      const [a, r, size] = [random() * PI * 2, 0.2 + random() * 0.65, 0.12 + random() * 0.34]
      addMesh(group, worldBox(size, 0.09, size * 0.8, 1.2), i % 3 ? asphalt : soil, [foot[0] + Math.cos(a) * r, 0.07 + random() * 0.09, foot[2] + Math.sin(a) * r], [(random() - 0.5) * 0.9, random() * 6, (random() - 0.5) * 0.9])
    }
    // 段になって浮いた、舗装の板
    const slabs: readonly (readonly [number, number, number, number, number, number])[] = stage === 1
      ? [[42.9, 41.2, 1.5, 1.7, 0.09, 0.05], [45.3, 43, 1.3, 1.5, -0.1, 0.04], [42.7, 53.4, 1.4, 1.9, 0.07, -0.08], [45.4, 56.4, 1.5, 1.3, -0.06, 0.09]]
      : [[56, 62.2, 1.6, 1.5, 0.08, 0.06], [63.6, 64.4, 1.7, 1.2, -0.09, 0.05], [74.6, 61.7, 1.5, 1.4, 0.07, 0.08]]
    for (const [x, z, w, d, tiltX, tiltZ] of slabs) addMesh(group, worldBox(w, 0.16, d, 2.4), asphalt, [x, 0.03, z], [tiltX, random(), tiltZ])
    const cracks: readonly (readonly Point[])[] = stage === 1
      ? [[[45.9, 33.6], [44.8, 38], [43.6, 42], [44.6, 46.2], [46.9, 48.6]], [[44.2, 46], [42.6, 50], [43.7, 55], [45.6, 60]], [[43.6, 42], [41.8, 43.4]], [[42.9, 51.4], [45.4, 53.6]]]
      : [[[47, 64.4], [53, 62.6], [59, 64], [66, 62.4], [72, 63.4], [82, 63.8]], [[72, 63.2], [73.4, 60.2], [72.4, 58.2]], [[59, 64], [60.8, 61.2]]]
    cracks.forEach((line, i) => group.add(createFissure(library, wander(line, 171 + i * 7 + stage), i ? 0.028 : 0.055, 172 + i * 3 + stage, null)))
    return { parts: [{ parent: scene, object: group }], stops: stage === 1 ? [{ x: 44, z: 34, yaw: PI }] : [{ x: 60, z: 63, yaw: -PI / 2 }, { x: 74, z: 62, yaw: 0 }] }
  }, {
    show() {
      nextCreak = 1
    },
    update(view, stage) {
      const { foot, head } = poles[stage as 1 | 2]
      const [x, z] = [(foot[0] + head[0]) / 2, (foot[2] + head[2]) / 2]
      const away = view.away(x, z)
      if (view.clock < nextCreak || away > 12) return
      nextCreak = view.clock + 2.4 + Math.random() * 3
      view.cue('creak', x, z, 0.4 + 0.6 * (1 - away / 12))
    },
    // 頭より低い所だけ、通れない
    blocks: (x, z, stage) => (stage === 1 ? x > 45.3 && Math.abs(z - 48.6) < 0.35 : z > 62.4 && Math.abs(x - 82.4) < 0.35),
  })
}

/** ANM-41: 道の裂け目の底が、赤く灼けて光っている。二夜明けると、裂け目は灯荘の敷地へ入り、階段の下まで来ている */
export function createFissureTrace({ library, scene }: TraceHost): Trace {
  const lava = new MeshBasicNodeMaterial({ fog: false })
  // 冷えて固まった皮が浮き、割れ目だけが明るい
  const heat = uniform(1)
  const crust = smoothstep(0.5, 0.12, mx_worley_noise_float(positionWorld.xz.mul(6.5))).mul(0.62).add(smoothstep(0.55, 0.2, mx_worley_noise_float(positionWorld.xz.mul(17))).mul(0.24))
  lava.colorNode = attribute<'vec3'>('color', 'vec3').mul(crust.oneMinus()).mul(heat)
  const paths: readonly (readonly (readonly Point[])[])[] = [
    [],
    [[[46.6, 34.4], [45.6, 38.4], [46.2, 42], [44.9, 46], [43.2, 49.5], [42.7, 53.6], [44.4, 57.4], [47.2, 60.6]], [[44.9, 46], [46.8, 47.4]], [[42.7, 53.6], [41, 54.4]]],
    [[[47.4, 65.3], [53, 64.4], [58.4, 64.9], [64, 63.8], [69.4, 64.3], [73.2, 61.6], [75.2, 59], [74.6, 57.6]], [[64, 63.8], [65.6, 61.6]], [[73.2, 61.6], [77.4, 61.8]]],
  ]
  let nextRumble = 0
  const spot = (stage: number, x: number, z: number): Point => paths[stage][0].reduce((best, point) => (Math.hypot(point[0] - x, point[1] - z) < Math.hypot(best[0] - x, best[1] - z) ? point : best))
  let near: Point = [44, 46]
  return createFixture((stage) => {
    const group = new Group()
    paths[stage].forEach((line, i) => group.add(createFissure(library, wander(line, 410 + stage * 9 + i), i ? 0.07 : 0.19, 411 + i + stage * 5, lava)))
    return { parts: [{ parent: scene, object: group }], stops: stage === 1 ? [{ x: 44, z: 33, yaw: PI }] : [{ x: 58, z: 63, yaw: -PI / 2 }, { x: 72.5, z: 62, yaw: 0 }] }
  }, {
    show() {
      nextRumble = 0
    },
    update(view, stage) {
      const beat = 0.84 + 0.16 * Math.sin(view.clock * 1.7) * Math.sin(view.clock * 0.61)
      heat.value = beat
      near = spot(stage, view.x, view.z)
      const away = view.away(...near)
      if (away > 14 || view.clock < nextRumble) return
      nextRumble = view.clock + 1.6
      view.cue('rumble', ...near, (1 - away / 14) ** 1.2)
    },
    // 裂け目の近くでは、点の灯が底の火の色になる
    bulb: (_x, stage) => (Math.hypot(near[0] - paths[stage][0][3][0], near[1] - paths[stage][0][3][1]) < 40 ? { at: [near[0], 0.9, near[1]], intensity: 9, tint: 0xff5a1c } : null),
  })
}

/** ANM-40: いつもの道が、途中で崖になって抜け落ちている。端に残った1m ほどを通って、よけていく */
export function createChasmTrace({ library, scene, mood }: TraceHost): Trace {
  const holes = [null, { x: [43.15, 47.9], z: [46.2, 51.6] }, { x: [61.4, 66.8], z: [62.1, 66.6] }] as const satisfies readonly (Chasm | null)[]
  const wave = (t: number): number => RAGGED.reduce((sum, [rate, deep]) => sum + Math.sin(t * rate) * deep, 0)
  let nextFall = 0
  return createFixture((stage) => {
    const { x: [x0, x1], z: [z0, z1] } = holes[stage as 1 | 2]
    const group = new Group()
    const rough = createRelief(400 + stage)
    // 縁を一周する。町の側の抜けた縁と、同じ式で波打たせる
    const rim = (u: number): { at: Point; out: Point } => {
      const t = (u % 1) * 4
      const f = t % 1
      const [w, d] = [x1 - x0, z1 - z0]
      if (t < 1) return { at: [x0 + w * f, z0 + wave(x0 + w * f)], out: [0, -1] }
      if (t < 2) return { at: [x1 + wave(z0 + d * f), z0 + d * f], out: [1, 0] }
      if (t < 3) return { at: [x1 - w * f, z1 + wave(x1 - w * f)], out: [0, 1] }
      return { at: [x0 + wave(z1 - d * f), z1 - d * f], out: [-1, 0] }
    }
    const deep = 17
    const [road, bed, clay, black] = [new Color(0x4a4a4e), new Color(0x6a5e4e), new Color(0x4a3524), new Color(0x000000)]
    const wall = sheet(176, 34, [2, 8], 1.4, (u, v) => {
      const { at: [x, z], out } = rim(u)
      const down = v ** 1.6 * deep
      // 上は舗装の板がせり出し、その下は土がえぐれる
      const bulge = down < 0.02 ? -0.03 : down < 0.24 ? -0.02 : 0.1 + 0.34 * rough(u * 60, down * 1.3) + 0.16 * rough(u * 190, down * 4) - down * 0.05
      return [x + out[0] * bulge, 0.012 - down, z + out[1] * bulge]
    })
    tinted(wall, (_x, y) => {
      const down = -y
      const tone = down < 0.2 ? road.clone() : down < 0.55 ? bed.clone() : clay.clone()
      return tone.lerp(black, smooth(0.6, 11, down))
    })
    addMesh(group, wall, new MeshStandardNodeMaterial({ ...library.get('soil'), vertexColors: true, side: DoubleSide })).castShadow = false
    const pit = addMesh(group, new PlaneGeometry(x1 - x0 + 3, z1 - z0 + 3).rotateX(-PI / 2), new MeshBasicMaterial({ color: 0x000000, fog: false }), [(x0 + x1) / 2, -deep + 0.4, (z0 + z1) / 2])
    pit.castShadow = false
    // 途中で折れて垂れた水道管と、縁に引っかかった舗装のかけら
    const pipe = library.material('paintedMetal', 0x5c6a70, 0.5)
    const mx = (x0 + x1) / 2
    addMesh(group, new CylinderGeometry(0.09, 0.09, 1.7, 14), pipe, [mx + 1, -1.05, z0 + 0.5], [PI / 2 - 0.22, 0, 0])
    addMesh(group, new CylinderGeometry(0.09, 0.09, 1.3, 14), pipe, [mx + 1.05, -1, z1 - 0.45], [PI / 2 + 0.3, 0, 0])
    const asphalt = library.material('asphalt', 0x6a686a)
    const random = createRandom(401)
    for (let i = 0; i < 26; i++) {
      const { at: [x, z], out } = rim(random())
      const size = 0.05 + random() ** 2 * 0.2
      addMesh(group, worldBox(size * 1.3, 0.05 + size * 0.2, size, 1.2), asphalt, [x + out[0] * (0.1 + random() * 0.4), 0.03, z + out[1] * (0.1 + random() * 0.4)], [random() * 0.4, random() * 6, random() * 0.4])
    }
    // 縁に、誰かが置いた三角コーンが1つ。もう1つは、底へ落ちかけて引っかかっている
    const cone = createTrafficCone(library)
    const [warned, lost] = [cone.clone(), cone.clone()]
    warned.position.set(stage === 1 ? x0 - 0.42 : mx - 1.4, 0, stage === 1 ? z0 - 0.5 : z0 - 0.42)
    lost.position.set(mx - 0.8, -1.7, z1 - 0.16)
    lost.rotation.set(1.1, 0, 0.7)
    group.add(warned, lost)
    return { parts: [{ parent: scene, object: group }], stops: stage === 1 ? [{ x: 44, z: 40, yaw: PI }, { x: 42.4, z: 48, yaw: PI }] : [{ x: 57, z: 63, yaw: -PI / 2 }, { x: 64, z: 61.4, yaw: PI }] }
  }, {
    show(stage) {
      nextFall = 2
      if (stage > 0) mood.chasm = holes[stage as 1 | 2]
    },
    update(view, stage) {
      const { x, z } = holes[stage as 1 | 2]
      const [px, pz] = [(x[0] + x[1]) / 2, (z[0] + z[1]) / 2]
      const away = view.away(px, pz)
      if (away > 9 || view.clock < nextFall) return
      nextFall = view.clock + 2.6 + Math.random() * 3.4
      view.cue('stone', px, pz, 0.35 + 0.4 * (1 - away / 9))
    },
    blocks(x, z, stage) {
      const hole = holes[stage as 1 | 2]
      const spare = 0.24
      return x > hole.x[0] - spare && x < hole.x[1] + spare && z > hole.z[0] - spare && z < hole.z[1] + spare
    },
  })
}

/** ANM-47 の線路。段階ごとの、伸びる向き・中央の位置・端から端まで */
export const RAIL_SPANS = [null, { axis: 'z', at: 44, from: 34.8, to: 81.2 }, { axis: 'x', at: 63, from: 46.4, to: 88 }] as const

/** ANM-47: 線路のない道に、線路が敷かれている。上を歩くとレールが鳴り始め、見えない電車が通り過ぎる。二夜明けると、灯荘の前を通っている */
export function createRailTrace({ library, scene, unrest }: TraceHost): Trace {
  /** 鳴り始めてから、通り過ぎるまでの秒数 */
  const HUM = 5.2
  let [walked, since] = [0, -1]
  let nextHum = 0
  const spans = RAIL_SPANS
  return createFixture((stage) => {
    const { axis, at, from, to } = spans[stage as 1 | 2]
    const long = to - from
    const line = new Group()
    const rail = library.material('paintedMetal', 0x9a948e, 0.9)
    const rust = library.material('paintedMetal', 0x6a4632, 0.5)
    const sleeper = library.material('concrete', 0x76746e)
    const gravel = library.material('gravel', 0x77736c)
    const seam = library.material('asphalt', 0x4c4a4c)
    // 舗装を剥がした跡に、砂利と枕木が見える
    addMesh(line, sheet(6, Math.round(long * 3), [2.3, long], 1.6, (u, v) => {
      const edge = Math.abs(u * 2 - 1)
      const wave = edge > 0.9 ? 0.06 * Math.sin(v * long * 2.3) + 0.04 * Math.sin(v * long * 7.1) : 0
      return [(u * 2 - 1) * (1.16 + wave), 0.024 + 0.012 * (1 - edge), (v - 0.5) * long]
    }), gravel).castShadow = false
    for (const s of [-1, 1]) {
      addMesh(line, worldBox(0.07, 0.03, long), rail, [s * 0.535, 0.105, 0])
      addMesh(line, worldBox(0.026, 0.07, long), rust, [s * 0.535, 0.06, 0])
      addMesh(line, worldBox(0.13, 0.014, long), rust, [s * 0.535, 0.045, 0])
      addMesh(line, worldBox(0.05, 0.03, long), seam, [s * 1.2, 0.02, 0])
    }
    for (let z = -long / 2 + 0.3; z < long / 2; z += 0.62) addMesh(line, worldBox(1.86, 0.03, 0.22), sleeper, [0, 0.034, z]).castShadow = false
    if (axis === 'x') line.rotation.y = PI / 2
    line.position.set(axis === 'x' ? (from + to) / 2 : at, 0, axis === 'x' ? at : (from + to) / 2)
    // 警笛を鳴らせの標識
    const post = new Group()
    const [gloss, matte] = [brush(0.45), brush(0.7)]
    gloss(post, new CylinderGeometry(0.03, 0.03, 2.3, 10), 0x8a8e90, [0, 1.15, 0])
    for (const s of [-1, 1]) {
      matte(post, roundedBox([1.1, 0.15, 0.02], 0.004), 0xb49a2c, [0, 2.2, 0.03], [0, 0, s * 0.72])
      for (const k of [-0.36, 0, 0.36]) matte(post, roundedBox([0.17, 0.152, 0.004], 0.001), 0x101010, [Math.cos(s * 0.72) * k, 2.2 + Math.sin(s * 0.72) * k, 0.042], [0, 0, s * 0.72])
    }
    post.position.set(stage === 1 ? 46.4 : 49.4, 0, stage === 1 ? 36.6 : 60.85)
    post.rotation.y = stage === 1 ? PI : -PI / 2
    return { parts: [{ parent: scene, object: line }, { parent: scene, object: post }], stops: stage === 1 ? [{ x: 44, z: 33, yaw: PI }] : [{ x: 47, z: 63, yaw: -PI / 2 }] }
  }, {
    show() {
      ;[walked, since, nextHum] = [0, -1, 0]
    },
    update(view, stage) {
      const { axis, at, from, to } = spans[stage as 1 | 2]
      const [along, across] = axis === 'x' ? [view.x, view.z] : [view.z, view.x]
      if (Math.abs(across - at) < 1.28 && along > from && along < to) walked += view.delta
      if (since < 0) {
        // しばらく線路の上を歩いたら、足元が鳴り始める。走る人も、次の角に着く前に電車が来る
        if (walked > 2.2) since = 0
        return
      }
      if (since > HUM + 3) {
        unrest.rail = null
        return
      }
      since += view.delta
      unrest.rail = { since, comes: HUM }
      // 後ろから近づいて、追い越していく
      const ahead = (since - HUM) * 24
      const place: Point = axis === 'x' ? [view.x + ahead, at] : [at, view.z + ahead]
      if (since < HUM && view.clock >= nextHum) {
        nextHum = view.clock + 0.42
        view.cue('rail', ...place, clamp01(since / HUM) ** 1.5)
      } else if (since >= HUM && nextHum < Infinity) {
        nextHum = Infinity
        view.cue('pass', ...place, 1)
      }
    },
  })
}

/** ANM-49: 灯荘の塀の中にだけ、水が張っている。門の所で、水が壁のように立っている。二夜明けると、1階が沈み、階段の途中まで来ている */
export function createSunkenTrace({ scene }: TraceHost): Trace {
  const levels = [0, 0.56, 1.22] as const
  const [x0, x1, z0, z1] = [69.3, 86.4, 47.3, 59.55]
  /** 門の切れ目 */
  const gate = [71, 76] as const
  let walked = 0
  let wasIn = false
  const within = (x: number, z: number): boolean => x > x0 && x < x1 && z > z0 && z < z1 + 0.2
  /** 階段は、水面の上へ出る */
  const wading = (x: number, z: number, level: number): boolean => within(x, z) && !(x < HOME.x + FLATS.stairs.right + 0.2 && z < HOME.z + FLATS.stairs.foot - (level / FLATS.floor) * (FLATS.stairs.foot - FLATS.stairs.top))
  return createFixture((stage) => {
    const level = levels[stage as 1 | 2]
    const ripple = (px: typeof positionWorld.xz) =>
      vec2(
        sin(px.x.mul(3.1).add(time.mul(1.1))).mul(0.05).add(sin(px.y.mul(5.7).add(px.x.mul(2.2)).sub(time.mul(1.5))).mul(0.035)),
        sin(px.y.mul(3.7).sub(time.mul(0.9))).mul(0.05).add(sin(px.x.mul(6.3).sub(px.y.mul(1.9)).add(time.mul(1.3))).mul(0.035)),
      )
    const surface = new MeshStandardNodeMaterial({ color: 0x070d10, roughness: 0.12, transparent: true, opacity: 0.86, depthWrite: false })
    surface.normalNode = normalMap(vec3(ripple(positionWorld.xz), 1).normalize().mul(0.5).add(0.5), vec2(1, 1))
    const top = new Mesh(new PlaneGeometry(x1 - x0, z1 - z0).rotateX(-PI / 2), surface)
    top.position.set((x0 + x1) / 2, level, (z0 + z1) / 2)
    top.renderOrder = 3
    // 門に立つ、水の面。縁だけが、灯を拾って白い
    const face = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide })
    const p = uv()
    const wave = sin(p.x.mul(31).add(time.mul(1.4))).mul(0.5).add(sin(p.x.mul(13).sub(time.mul(0.9)).add(p.y.mul(6)))).mul(0.5)
    const crest = smoothstep(0.93, 0.985, p.y.add(wave.mul(0.012)))
    face.colorNode = mix(vec3(0.012, 0.024, 0.03), vec3(0.03, 0.05, 0.058), wave.mul(0.5).add(0.5).mul(p.y)).add(vec3(0.24, 0.29, 0.3).mul(crest))
    face.opacityNode = mix(0.84, 0.95, crest)
    const [w, x] = [gate[1] - gate[0], (gate[0] + gate[1]) / 2]
    const standing = new Mesh(new PlaneGeometry(w, level, 1, 1), face)
    standing.position.set(x, level / 2, z1)
    standing.renderOrder = 4
    // 浮いている物。郵便受けのちらしと、誰かの靴
    const [matte, gloss] = [brush(0.85), brush(0.5)]
    const floats = new Group()
    const random = createRandom(490 + stage)
    for (let i = 0; i < 16; i++) matte(floats, new PlaneGeometry(0.15, 0.21).rotateX(-PI / 2), [0xa8a496, 0x9a7a4a, 0x7a8a96][i % 3], [71 + random() * 12, level + 0.006, 57.4 + random() * 1.9], [0, random() * 6, 0])
    for (const [sx, sz, turn] of [[74.9, 58.6, 0.4], [75.3, 58.2, 2.1]] as const) gloss(floats, roundedBox([0.09, 0.07, 0.26], 0.03), 0x17181c, [sx, level + 0.01, sz], [0.1, turn, 0.2])
    for (const mesh of [top, standing]) mesh.castShadow = mesh.receiveShadow = false
    return { parts: [top, standing, floats].map((object) => ({ parent: scene as Object3D, object: object as Object3D })), stops: [{ x: 73.4, z: 62.4, yaw: 0 }, { x: 77, z: 51.2, yaw: -PI / 2 }] }
  }, {
    show() {
      walked = 0
      wasIn = false
    },
    update(view, stage) {
      const now = wading(view.x, view.z, levels[stage as 1 | 2])
      if (now && (!wasIn || view.distance - walked > WALK.stride)) {
        walked = view.distance
        view.cue('wetStep', view.x + Math.sin(view.yaw) * 0.1, view.z, wasIn ? 0.8 : 1)
      }
      wasIn = now
    },
  })
}

/** ひびの奥に見える、別の街。傾いた塔が、逆さまの空まで並んでいる */
function createOtherCity(): ReturnType<typeof createPicture> {
  return createPicture(1024, 1024, 87, (ctx, w, h, random) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h)
    for (const [stop, tone] of [[0, '#12060a'], [0.36, '#5c1410'], [0.5, '#e0853c'], [0.62, '#5a1a12'], [1, '#080406']] as const) sky.addColorStop(stop, tone)
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)
    // 遠い順に、上からも下からも塔が生える
    for (let row = 0; row < 5; row++) {
      const near = row / 4
      for (let i = 0; i < 26 - row * 3; i++) {
        const hanging = random() < 0.42
        const wide = 14 + near * 46 + random() * 20
        const tall = h * (0.1 + near * 0.24 + random() * 0.16)
        const x = random() * (w + 80) - 40
        ctx.save()
        ctx.translate(x, hanging ? h * (0.1 - near * 0.12) : h * (0.9 + near * 0.12))
        ctx.rotate((random() - 0.5) * 0.22)
        if (hanging) ctx.scale(1, -1)
        const tone = Math.round(70 - near * 62)
        ctx.fillStyle = `rgb(${tone + 14}, ${Math.round(tone * 0.42)}, ${Math.round(tone * 0.34)})`
        ctx.beginPath()
        ctx.moveTo(-wide / 2, 60)
        ctx.lineTo(-wide * 0.4, -tall)
        ctx.lineTo(wide * (random() - 0.5) * 0.5, -tall - wide * 0.8)
        ctx.lineTo(wide * 0.4, -tall)
        ctx.lineTo(wide / 2, 60)
        ctx.fill()
        // すべての窓に、同じ色の灯
        ctx.fillStyle = `rgba(255, 214, 128, ${0.35 + near * 0.55})`
        const step = 7 + near * 9
        for (let y = -tall + step; y < 10; y += step) for (let k = -wide * 0.32; k < wide * 0.3; k += step * 0.8) if (random() < 0.62) ctx.fillRect(k, y, step * 0.34, step * 0.48)
        ctx.restore()
      }
    }
  })
}

/** ANM-87 の裂け目。段階ごとの、中央・向き・長さの半分 */
export const RIFT_SPOTS = [null, { at: [46.5, 2.7, 45.4], turn: PI - 0.12, radius: 3 }, { at: [78.6, 2.7, 61.2], turn: -PI / 2 - 0.2, radius: 3.1 }] as const

/** ANM-87: 道の空中に、大きなひびが走っている。裂けた隙間の奥に、別の街が見える。二夜明けると、灯荘の前の空中が割れている */
export function createRiftTrace({ scene }: TraceHost): Trace {
  let city: ReturnType<typeof createPicture> | null = null
  const spots = RIFT_SPOTS
  let nextTick = 0
  return createFixture((stage) => {
    city ??= createOtherCity()
    const far = city
    const { at, turn, radius } = spots[stage as 1 | 2]
    // 穴は窓のように働く。歩くと、奥の景色はずっと遠くにあるように動く
    const seen = positionWorld.sub(cameraPosition).normalize()
    const picture = texture(far, vec2(atan(seen.x, seen.z).mul(9 / (2 * PI)).fract(), seen.y.mul(1.25).add(0.42).clamp(0.01, 0.99))).rgb.mul(0.95)
    const crack = createAirCrack({ path: [[-1, 0.62], [-0.52, 0.2], [-0.06, 0.1], [0.4, -0.22], [0.98, -0.34]].map(([x, y]) => [x * radius, y * radius] as const), width: 0.34, line: 0.011, seed: 871, behind: picture })
    crack.set({ spread: 1, gap: 1, grip: 0, level: 0.9 })
    crack.object.position.fromArray(at)
    crack.object.rotation.y = turn
    markDynamic(crack.object)
    return { parts: [{ parent: scene, object: crack.object }], stops: stage === 1 ? [{ x: 44, z: 38, yaw: PI }] : [{ x: 70, z: 63, yaw: -PI / 2 }] }
  }, {
    show() {
      nextTick = 0
    },
    update(view, stage) {
      const [x, , z] = spots[stage as 1 | 2].at
      const away = view.away(x, z)
      if (away > 10 || view.clock < nextTick) return
      nextTick = view.clock + 1.3
      // 奥の街から、風が漏れてくる
      view.cue('gust', x, z, 0.4 * (1 - away / 10))
    },
  })
}

/** ANM-43: 道端に捨てられたテレビが点いていて、歩いている自分の後ろ姿が映っている。二夜明けると、灯荘の階段の下にあり、映っている自分だけが振り返る */
export function createMonitorTrace({ scene, monitor }: TraceHost): Trace {
  const spots = [null, { at: [41.75, 0.05, 45.1], turn: 2.54 }, { at: [70.75, 0.03, 60.35], turn: -0.64 }] as const
  const screens: Mesh[] = []
  const dim = uniform(1)
  return createFixture((stage) => {
    const { at, turn } = spots[stage as 1 | 2]
    const set = new Group()
    const [shell, dark, matte] = [brush(0.5), brush(0.35), brush(0.85)]
    // 台にしたビールの箱と、古いブラウン管のテレビ
    matte(set, roundedBox([0.62, 0.32, 0.44], 0.02), 0x7a5a1c, [0, 0.16, 0])
    for (let i = 0; i < 4; i++) matte(set, roundedBox([0.1, 0.18, 0.01], 0.004), 0x2a1e0a, [-0.225 + i * 0.15, 0.17, 0.221])
    shell(set, roundedBox([0.74, 0.58, 0.22], 0.03), 0x2c2d30, [0, 0.62, 0.12])
    shell(set, roundedBox([0.58, 0.46, 0.34], 0.05), 0x222326, [0, 0.61, -0.12])
    dark(set, roundedBox([0.56, 0.46, 0.02], 0.02), 0x0a0a0c, [-0.05, 0.635, 0.232])
    for (const y of [0.78, 0.7]) dark(set, new CylinderGeometry(0.024, 0.026, 0.024, 16).rotateX(PI / 2), 0x7c7e80, [0.29, y, 0.236])
    for (let i = 0; i < 6; i++) dark(set, roundedBox([0.08, 0.008, 0.004], 0.001), 0x0a0a0c, [0.29, 0.6 - i * 0.02, 0.232])
    const glass = new MeshBasicNodeMaterial({ fog: false })
    const p = uv()
    // 走査線と、横へ流れる乱れ
    const slip = smoothstep(0.985, 1, sin(p.y.mul(9).sub(time.mul(0.8)))).mul(0.02).mul(sin(time.mul(31)))
    const shot = texture(monitor.picture, vec2(p.x.add(slip), p.y.oneMinus())).rgb
    const grey = shot.dot(vec3(0.3, 0.55, 0.15)).pow(0.8)
    const line = sin(p.y.mul(500)).mul(0.13).add(0.87)
    const corner = smoothstep(0.78, 0.4, p.sub(0.5).mul(vec2(1, 1)).length())
    glass.colorNode = vec3(0.62, 0.78, 0.86).mul(grey.mul(1.5).add(0.03)).mul(line).mul(corner).mul(dim)
    // 画面は、少しだけ手前へ膨らむ
    const bulge = sheet(16, 12, [0.52, 0.41], 1, (u, v) => [(u - 0.5) * 0.52, (v - 0.5) * 0.41, 0.03 * (1 - (u * 2 - 1) ** 2) * (1 - (v * 2 - 1) ** 2)])
    const uvs = bulge.getAttribute('uv')
    const position = bulge.getAttribute('position')
    for (let i = 0; i < uvs.count; i++) uvs.setXY(i, position.getX(i) / 0.52 + 0.5, position.getY(i) / 0.41 + 0.5)
    const screen = markDynamic(new Mesh(bulge, glass))
    screen.position.set(-0.05, 0.635, 0.243)
    screen.castShadow = false
    screens[stage] = screen
    mergeStatic(set)
    set.add(screen)
    set.position.fromArray(at)
    set.rotation.y = turn
    return { parts: [{ parent: scene, object: set }], stops: stage === 1 ? [{ x: 43.6, z: 42, yaw: PI - 0.6 }] : [{ x: 70, z: 62.6, yaw: 0.2 }] }
  }, {
    show(stage) {
      const spot = spots[stage as 0 | 1 | 2]
      monitor.place = spot ? [spot.at[0], spot.at[2]] : null
      monitor.screen = screens[stage] ?? null
      monitor.turned = 0
    },
    update(view, stage) {
      const [x, , z] = spots[stage as 1 | 2].at
      dim.value = 0.86 + 0.14 * Math.sin(view.clock * 23) * Math.sin(view.clock * 7.3)
      if (stage < 2) return
      // 近くまで来ると、映っている自分だけが振り返る
      const near = view.away(x, z) < 3.4 && Math.abs(view.bearing(x, z)) < 0.7
      monitor.turned = clamp01(monitor.turned + (near ? 1 : -0.6) * view.delta * 1.1)
    },
  })
}
