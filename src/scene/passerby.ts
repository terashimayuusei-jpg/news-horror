import { type BufferGeometry, Color, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardNodeMaterial, SphereGeometry, Vector3 } from 'three/webgpu'
import { addMesh, loft, markDynamic, mergeStatic, type Ring, smooth, type SurfaceLibrary, type Vec3 } from '../broadcast/kit.ts'
import { createHead, type Head } from '../broadcast/models/head.ts'
import { createUmbrellaMaker, type UmbrellaMaker } from '../broadcast/models/umbrellaShop.ts'
import { createRelief, sheet } from './shapes.ts'

const { PI } = Math

/** 腕の形。肘と手首の位置（体の座標。右手は -X）と、手の形 */
export interface Arm {
  elbow: Vec3
  wrist: Vec3
  hand?: 'rest' | 'point' | 'grip'
}

export interface PasserbyLook {
  coat: number
  /** 体つき・髪・帽子の違い */
  seed: number
  /** 歩いている途中の姿勢（ラジアン）。書かなければ、両足を揃えて立つ */
  stride?: number
  /** 腕。書かなければ、姿勢に合わせて下ろす */
  arms?: readonly Arm[]
  umbrella?: number
  /** 濡れて貼りついた服と肌 */
  wet?: boolean
  /** 肌の色。書かなければ普通の色 */
  skin?: number
  /** 足を別に動かすか。動かすなら walk を使う */
  walking?: boolean
}

export interface Passerby {
  /** 原点は足元、正面は +Z。背は約1.72m */
  object: Group
  head: Head
  turnHead(yaw: number, pitch?: number): void
  /** 歩かせる。phase は歩行の位相（ラジアン） */
  walk(phase: number): void
}

export const NECK = 1.45
/** 頭の中心の高さ */
export const HEAD = 1.6
const HIP = 0.84
const SKIN = 0xb08468

const ring = (x: number, y: number, z: number, rx: number, rz = rx): Ring => ({ center: [x, y, z], rx, rz })

/** 膝まで隠れる冬のコート。前の合わせ目は、片側が重なる */
function createCoat(seed: number, wet: boolean): BufferGeometry {
  const relief = createRelief(seed)
  const levels = [
    [0.4, 0.222, 0.182], [0.62, 0.205, 0.162], [0.86, 0.187, 0.146], [1.06, 0.168, 0.124], [1.22, 0.186, 0.126], [1.33, 0.182, 0.108], [1.39, 0.128, 0.086], [1.45, 0.071, 0.07],
  ] as const
  const at = (y: number): readonly [number, number] => {
    const next = Math.max(1, levels.findIndex(([top]) => top >= y))
    const [a, b] = [levels[next - 1], levels[next] ?? levels[levels.length - 1]]
    const t = smooth(a[0], b[0], y)
    return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
  }
  return sheet(80, 28, [1.2, 1.1], 0.3, (u, v) => {
    const a = u * PI * 2 + PI
    const [sin, cos] = [Math.sin(a), Math.cos(a)]
    const y = 0.4 + 1.05 * v ** 0.95 + (1 - v) ** 8 * relief(sin * 2, cos * 2) * 0.012
    const [wide, deep] = at(y)
    const loose = 1 - smooth(0.45, 1.05, y)
    const pleat = Math.sin(a * 5 + relief(sin * 2 + 3, v * 3) * 2) * (0.002 + 0.01 * loose) * (wet ? 1.6 : 1) + relief(sin * 6 + cos * 4 + 20, v * 7) * 0.006
    // 合わせ目の段差
    const lap = cos > 0 ? 0.007 * smooth(0.028, 0.02, sin * wide) : 0
    return [sin * (wide + pleat), y, cos * (deep + pleat + lap)]
  })
}

/** 手。手首から先は -Y、手のひらは +X を向く */
function addHand(parent: Group, skin: MeshStandardNodeMaterial, kind: NonNullable<Arm['hand']>, side: number, place: Matrix4): void {
  const add = (rings: Ring[], sides: number): void => void addMesh(parent, loft(rings, 0.4, 0, sides).applyMatrix4(place), skin)
  add([ring(0, 0.05, 0, 0.021, 0.026), ring(0, -0.012, 0, 0.02, 0.028), ring(0, -0.055, 0.002, 0.016, 0.039), ring(0, -0.088, 0.002, 0.013, 0.037)], 14)
  for (let k = 0; k < 4; k++) {
    const z = 0.029 - k * 0.0185
    const long = [0.066, 0.076, 0.071, 0.056][k]
    const curl = kind === 'rest' ? 0.35 : kind === 'point' && k === 0 ? 0 : 1.65
    // 付け根から3つの節で曲がる
    let [x, y, bend] = [0, -0.084, 0]
    const joints: Ring[] = [ring(x, y, z, 0.0094)]
    for (const [share, girth] of [[0.42, 0.0088], [0.32, 0.008], [0.26, 0.0058]] as const) {
      bend += curl * (kind === 'rest' ? 0.6 : 0.95)
      x += -side * Math.sin(bend) * long * share
      y -= Math.cos(bend) * long * share
      joints.push(ring(x, y, z, girth))
    }
    add(joints, 8)
  }
  const tucked = kind !== 'rest'
  add([ring(0, -0.02, 0.026, 0.0125), ring(-side * (tucked ? 0.018 : 0.006), -0.055, 0.044, 0.0105), ring(-side * (tucked ? 0.034 : 0.012), -0.088, tucked ? 0.026 : 0.05, 0.0072)], 8)
}

/** 前に伸びた靴の形。原点は足首の真下の地面 */
function createShoe(): BufferGeometry {
  return loft([ring(0, 0.05, -0.07, 0.02, 0.026), ring(0, 0.055, -0.055, 0.036, 0.046), ring(0, 0.056, 0, 0.041, 0.05), ring(0, 0.038, 0.075, 0.045, 0.034), ring(0, 0.03, 0.14, 0.041, 0.026), ring(0, 0.026, 0.175, 0.02, 0.014)], 0.4, 0, 16)
}

/** 股から先。swing は股、knee は膝の曲がり（ラジアン）。原点は股 */
function addLeg(parent: Group, trousers: MeshStandardNodeMaterial, leather: MeshStandardNodeMaterial, swing: number, knee: number): void {
  const [thigh, shin] = [0.41, 0.38]
  const joint = new Vector3(0, -Math.cos(swing) * thigh, -Math.sin(swing) * thigh)
  const low = swing + knee
  const ankle = joint.clone().add(new Vector3(0, -Math.cos(low) * shin, -Math.sin(low) * shin))
  const mid = joint.clone().lerp(ankle, 0.5)
  addMesh(parent, loft([ring(0, 0.03, 0, 0.082, 0.088), ring(0, joint.y * 0.5, joint.z * 0.5, 0.071, 0.078), ring(0, joint.y, joint.z, 0.06, 0.066), ring(0, mid.y, mid.z - 0.006, 0.058, 0.064), ring(0, ankle.y, ankle.z, 0.053, 0.06)], 0.3, 0.004, 18), trousers)
  const shoe = addMesh(parent, createShoe(), leather, [0, ankle.y, ankle.z])
  shoe.rotation.x = low * 0.85
  shoe.position.add(new Vector3(0, -0.05, 0).applyAxisAngle(new Vector3(1, 0, 0), low * 0.85))
}

interface Stuff {
  leather: MeshStandardNodeMaterial
  skins: Map<number, MeshStandardNodeMaterial>
  cloths: Map<number, MeshStandardNodeMaterial>
  makeUmbrella: UmbrellaMaker
}
const shelves = new WeakMap<SurfaceLibrary, Stuff>()

/** 歩いている途中の、片腕の形。swing は前が正 */
const swung = (side: number, swing: number): Arm => {
  const [upper, lower] = [0.29, 0.25]
  const bend = 0.28 + Math.max(0, swing) * 0.5
  const [x, y, z] = [side * 0.235, 1.3 - Math.cos(swing) * upper, Math.sin(swing) * upper]
  return { elbow: [x, y, z], wrist: [side * 0.238, y - Math.cos(swing + bend) * lower, z + Math.sin(swing + bend) * lower] }
}

/** 帰り道に立つ、冬のコートの人。体は1つにまとめ、頭だけが後から動く。肌と靴の材質は、全員で使い回す */
export function createPasserby(library: SurfaceLibrary, { coat, seed, stride, arms, umbrella, wet = false, skin: tone = SKIN, walking = false }: PasserbyLook): Passerby {
  let stuff = shelves.get(library)
  if (!stuff) shelves.set(library, (stuff = { leather: new MeshStandardNodeMaterial({ color: 0x0d0c0c, roughness: 0.4 }), skins: new Map(), cloths: new Map(), makeUmbrella: createUmbrellaMaker() }))
  const { leather, skins, cloths, makeUmbrella } = stuff
  const once = (cache: Map<number, MeshStandardNodeMaterial>, key: number, make: () => MeshStandardNodeMaterial): MeshStandardNodeMaterial => {
    let material = cache.get(key)
    if (!material) cache.set(key, (material = make()))
    return material
  }
  const skin = once(skins, tone, () => new MeshStandardNodeMaterial({ color: tone, roughness: 0.55 }))
  const clothOf = (hex: number): MeshStandardNodeMaterial => {
    const dry = library.material('cloth', hex)
    if (!wet) return dry
    return once(cloths, hex, () => {
      const soaked = dry.clone()
      return Object.assign(soaked, { roughnessMap: null, roughness: 0.3 })
    })
  }
  const cloth = clothOf(coat)
  const trousers = library.material('suit', 0x23242a)

  const object = new Group()
  const body = new Group()
  object.add(body)
  addMesh(body, createCoat(900 + seed * 7, wet), cloth)
  addMesh(body, loft([ring(0, NECK - 0.05, 0, 0.056, 0.055), ring(0, NECK + 0.04, 0.006, 0.05), ring(0, HEAD - 0.02, 0.004, 0.053)], 0.4, 0, 16), skin)
  // 立てた襟か、巻いた襟巻き
  const lighter = new Color(coat).offsetHSL(0, 0.05, 0.07).getHex()
  if (seed % 3 === 1) {
    addMesh(body, loft([ring(0, NECK - 0.045, 0.004, 0.086, 0.084), ring(0, NECK - 0.02, 0.008, 0.104, 0.1), ring(0, NECK + 0.018, 0.01, 0.1, 0.098), ring(0, NECK + 0.045, 0.012, 0.074, 0.076)], 0.3, 0.02, 32), clothOf(lighter))
    addMesh(body, loft([ring(0.045, NECK - 0.01, 0.1, 0.034, 0.014), ring(0.055, NECK - 0.14, 0.134, 0.042, 0.012), ring(0.058, NECK - 0.32, 0.139, 0.046, 0.009)], 0.3, 0.01, 16), clothOf(lighter))
  } else {
    addMesh(body, sheet(36, 4, [0.5, 0.08], 0.3, (u, v) => {
      const a = 0.32 + u * (PI * 2 - 0.64)
      const r = 0.074 + 0.018 * Math.sin(v * PI) + 0.01 * v
      return [Math.sin(a) * r, NECK - 0.035 + v * (0.075 + 0.012 * Math.cos(a)), Math.cos(a) * r + 0.004]
    }), cloth)
  }
  for (let i = 0; i < 4; i++) {
    const y = 1.24 - i * 0.16
    addMesh(body, new CylinderGeometry(0.0115, 0.0115, 0.006, 10).rotateX(PI / 2), leather, [-0.035, y, [0.139, 0.135, 0.145, 0.161][i]]).castShadow = false
  }

  const step = stride === undefined ? null : Math.sin(stride)
  const reach = arms ?? [-1, 1].map((s): Arm => (step === null ? { elbow: [s * 0.236, 1.03, -0.015], wrist: [s * 0.228, 0.79, 0.03] } : swung(s, s * step * 0.42)))
  for (const { elbow, wrist, hand = 'rest' } of reach) {
    const s = Math.sign(elbow[0]) || 1
    const [e, w] = [new Vector3(...elbow), new Vector3(...wrist)]
    const top = new Vector3(s * 0.176, Math.min(1.315, elbow[1] + 0.32), -0.004)
    const upper = top.clone().lerp(e, 0.4)
    const along = w.clone().sub(e).normalize()
    const cuff = w.clone().addScaledVector(along, -0.02)
    addMesh(body, loft([
      ring(s * 0.08, top.y + 0.028, 0, 0.026, 0.034), ring(s * 0.132, top.y + 0.022, 0, 0.045, 0.054), { center: top.toArray(), rx: 0.057, rz: 0.064 }, { center: upper.toArray(), rx: 0.054, rz: 0.06 },
      { center: elbow, rx: 0.049, rz: 0.053 }, { center: e.clone().lerp(w, 0.5).toArray(), rx: 0.045, rz: 0.048 }, { center: cuff.toArray(), rx: 0.043, rz: 0.045 }, { center: w.clone().addScaledVector(along, -0.035).toArray(), rx: 0.034, rz: 0.036 },
    ], 0.3, 0.008, 18), cloth)
    // 手は、前腕の延長へ
    const down = along.clone().negate()
    const inward = new Vector3(1, 0, 0)
    const front = new Vector3().crossVectors(inward, down).normalize()
    inward.crossVectors(down, front).normalize()
    addHand(body, skin, hand, s, new Matrix4().makeBasis(inward, down, front).setPosition(w))
  }

  const legs = [-1, 1].map((s) => {
    const leg = new Group()
    leg.position.set(s * 0.088, HIP, 0)
    body.add(leg)
    if (walking) {
      addLeg(leg, trousers, leather, 0, 0.06)
      mergeStatic(leg)
      return markDynamic(leg)
    }
    const swing = step === null ? 0 : s * step * 0.42
    addLeg(leg, trousers, leather, swing, step === null ? 0.02 : 0.1 + Math.max(0, Math.cos(stride ?? 0) * -s) * 0.55)
    return leg
  })

  const head = createHead(library, false, 48)
  head.group.scale.setScalar(1.1)
  head.group.rotation.order = 'YXZ'
  head.group.position.set(0, HEAD, 0.012)
  if (wet) head.setSoak(1)
  if (tone !== SKIN) head.group.traverse((part) => {
    if (part instanceof Mesh) part.material = skin
  })
  if (seed % 3 === 2) {
    // 毛糸の帽子
    const knit = clothOf(lighter)
    addMesh(head.group, sheet(40, 14, [0.6, 0.2], 0.12, (u, v) => {
      const a = -u * PI * 2
      const t = v * PI * 0.5
      const rib = 0.0012 * Math.sin(u * PI * 60) + 0.004 * smooth(0.22, 0.16, v)
      return [Math.sin(-a) * (0.09 + rib) * Math.cos(t * 0.98), 0.034 + Math.sin(t) * 0.108, Math.cos(a) * (0.108 + rib) * Math.cos(t * 0.98) - 0.008]
    }), knit)
    addMesh(head.group, new SphereGeometry(0.018, 12, 8), knit, [0, 0.146, -0.008])
  }
  mergeStatic(head.group)
  body.add(markDynamic(head.group))

  if (umbrella !== undefined) {
    const grip = reach.find(({ hand }) => hand === 'grip')?.wrist ?? [0.15, 1.27, 0.2]
    const open = makeUmbrella.open(umbrella, new Color(umbrella).multiplyScalar(0.7))
    open.position.set(grip[0], grip[1] + 0.53, grip[2] + 0.05)
    open.rotation.set(-0.05, 0, 0.06)
    body.add(open)
  }
  mergeStatic(object)
  return {
    object,
    head,
    turnHead(yaw, pitch = 0) {
      head.group.rotation.set(-pitch, yaw, 0)
    },
    walk(phase) {
      const s = Math.sin(phase)
      body.position.y = Math.abs(Math.cos(phase)) * 0.018 - 0.012
      body.rotation.y = s * 0.04
      legs.forEach((leg, i) => {
        leg.rotation.x = (i ? 1 : -1) * s * 0.36
      })
    },
  }
}

/** 傘をさす腕と、下ろした腕 */
export const UMBRELLA_ARMS: readonly Arm[] = [
  { elbow: [-0.236, 1.03, -0.01], wrist: [-0.23, 0.79, 0.03] },
  { elbow: [0.262, 1.09, 0.045], wrist: [0.17, 1.28, 0.19], hand: 'grip' },
]

/** 右腕を伸ばして、正面の、pitch（ラジアン。上が正）の方を指す */
export const pointingArms = (pitch: number): readonly Arm[] => {
  const along = (far: number): Vec3 => [-0.2 + far * 0.05, 1.325 + Math.sin(pitch) * far, Math.cos(pitch) * far]
  return [{ elbow: along(0.3), wrist: along(0.56), hand: 'point' }, { elbow: [0.236, 1.03, -0.01], wrist: [0.23, 0.79, 0.03] }]
}
