import {
  type BufferGeometry,
  type ColorRepresentation,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Shape,
  type Texture,
  TorusGeometry,
  Vector2,
} from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, clamp01, glow, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture } from '../textures.ts'
import { type Brush, brush, createClear, tinted } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
const SNOW = 0xc4ccd6

/** どの車も同じ材質で描く。色は頂点に塗り、描画をまとめる。 */
export interface VehiclePaints {
  /** 車体の塗装。周りの景色が、くっきり映る */
  gloss: Brush
  /** 荷台などの、つやの鈍い塗装 */
  satin: Brush
  matte: Brush
  steel: Brush
  /** 乗用車の窓。暗い車内と、反対側の窓の外が透ける */
  window: MeshStandardNodeMaterial
  /** 大きく潰れた車の窓。波打った車内が見えないよう濃くする */
  crushedWindow: MeshStandardNodeMaterial
  /** トラックの窓。中は作っていないので、透けない。上ほど、わずかに明るい */
  glass: Brush
  pane: (x: number, y: number, z: number) => Color
  /** ひびの入った前の窓 */
  cracked: MeshStandardNodeMaterial
  plate: MeshStandardNodeMaterial
  /** 点滅する橙の灯。非常灯と、作業車の回転灯 */
  hazard: MeshStandardNodeMaterial
  /** 点いていない橙の灯 */
  lens: MeshStandardNodeMaterial
  beacon: MeshStandardNodeMaterial
  update(time: number): void
}

/** sky は、窓に映る空の色。 */
export function createVehiclePaints(sky: number): VehiclePaints {
  const cracked = createPicture(512, 256, 88, (ctx, w, h, random) => {
    ctx.fillStyle = '#1b2328'
    ctx.fillRect(0, 0, w, h)
    ctx.lineCap = 'round'
    // 1点から放射に走る筋と、それをつなぐ蜘蛛の巣状の輪
    const [cx, cy] = [w * 0.36, h * 0.44]
    const spokes = Array.from({ length: 23 }, (_, i) => ({ a: (i / 23) * Math.PI * 2 + random() * 0.2, r: 120 + random() * 260 }))
    for (const { a, r } of spokes) {
      ctx.strokeStyle = `rgba(196, 210, 216, ${0.35 + random() * 0.4})`
      ctx.lineWidth = 0.8 + random() * 1.4
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      for (let k = 1; k <= 6; k++) ctx.lineTo(cx + Math.cos(a + (random() - 0.5) * 0.09) * r * (k / 6), cy + Math.sin(a + (random() - 0.5) * 0.09) * r * (k / 6) * 0.7)
      ctx.stroke()
    }
    for (let ring = 1; ring < 8; ring++) {
      spokes.forEach(({ a }, i) => {
        if (random() < 0.3) return
        const next = spokes[(i + 1) % spokes.length].a
        const r = ring * ring * 3.2 + 6 + random() * 6
        ctx.strokeStyle = `rgba(200, 212, 218, ${0.55 - ring * 0.05})`
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7)
        ctx.lineTo(cx + Math.cos(next) * r, cy + Math.sin(next) * r * 0.7)
        ctx.stroke()
      })
    }
    const bruise = ctx.createRadialGradient(cx, cy, 2, cx, cy, 46)
    bruise.addColorStop(0, 'rgba(208, 218, 222, 0.75)')
    bruise.addColorStop(1, 'rgba(208, 218, 222, 0)')
    ctx.fillStyle = bruise
    ctx.fillRect(0, 0, w, h)
  })
  const plate = createPicture(256, 128, 89, (ctx, w, h) => {
    ctx.fillStyle = '#b4b7b1'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#1d5a3c'
    ctx.textAlign = 'center'
    ctx.font = `700 26px ${JP_FONT}`
    ctx.fillText('東都 500', w / 2, 34)
    ctx.font = `900 62px ${JP_FONT}`
    ctx.fillText('・3 08', w / 2 + 4, 102)
  })
  const reflection = createRelief(87)
  const hazard = glow(0xff8a14, 0)
  const beacon = glow(0xff9a14, 0)
  return {
    gloss: brush(0.07),
    satin: brush(0.5),
    matte: brush(0.82),
    steel: brush(0.36, 0.6),
    window: createClear(0x14191b, 0.5, 0.82),
    crushedWindow: createClear(0x14191b, 0.9, 0.94),
    glass: brush(0.05),
    pane: (x, y, z) => new Color(0x0c1013).lerp(new Color(sky), 0.03 + 0.14 * smooth(0.95, 1.45, y + 0.16 * reflection(x * 0.7 + z * 0.5, z * 0.9 + y))),
    cracked: new MeshStandardNodeMaterial({ map: cracked, roughness: 0.12 }),
    plate: new MeshStandardNodeMaterial({ map: plate, roughness: 0.5 }),
    hazard,
    lens: new MeshStandardNodeMaterial({ color: 0xa8601a, roughness: 0.3 }),
    beacon,
    update(time) {
      hazard.emissiveIntensity = time % 0.9 < 0.45 ? 2.6 : 0.02
      beacon.emissiveIntensity = 1.2 + 9 * Math.max(0, Math.sin(time * 6.5)) ** 4
    },
  }
}

export interface CarLook {
  shape: 'sedan' | 'wagon'
  paint: ColorRepresentation
  seed: number
  /** 前と後ろが潰れて縮んだ長さ（m） */
  front?: number
  rear?: number
  hazard?: boolean
  /** 屋根とボンネットに積もった雪の厚さ（m） */
  snow?: number
}

/** 前後の窓の傾きと、屋根の範囲。いずれも、後ろの端から前の端までを 0〜1 とした位置 */
const SHAPES = {
  sedan: { length: 4.5, high: 1.43, cabin: [0.12, 0.76], roof: [0.3, 0.55] },
  wagon: { length: 4.1, high: 1.55, cabin: [0.012, 0.79], roof: [0.075, 0.6] },
} as const
const WIDE = 0.85
const WHEEL = { radius: 0.31, arch: 0.375, front: 0.8, rear: 0.82 } as const

/** タイヤと、5本の輻の輪。軸は Z 方向。 */
function addWheel(parent: Group, { matte, steel }: VehiclePaints, [x, y, z]: Vec3, radius: number, wide: number, turn: number): void {
  const wheel = new Group()
  const [r, w] = [radius, wide / 2]
  matte(wheel, turned([[r * 0.62, -w], [r * 0.93, -w], [r, -w * 0.72], [r, w * 0.72], [r * 0.93, w], [r * 0.62, w]], 36).rotateX(Math.PI / 2), 0x191a1b)
  matte(wheel, new CylinderGeometry(r * 0.64, r * 0.64, w * 1.5, 24).rotateX(Math.PI / 2), 0x202224)
  steel(wheel, new TorusGeometry(r * 0.63, r * 0.045, 8, 36), 0x9a9ea0, [0, 0, Math.sign(z) * w * 0.94])
  for (let i = 0; i < 5; i++) steel(wheel, roundedBox([r * 0.6, r * 0.17, 0.02], 0.004).translate(r * 0.33, 0, 0).rotateZ((i / 5) * Math.PI * 2), 0x8f9395, [0, 0, Math.sign(z) * w * 0.86])
  steel(wheel, new CylinderGeometry(r * 0.17, r * 0.17, 0.03, 16).rotateX(Math.PI / 2), 0x8f9395, [0, 0, Math.sign(z) * w * 0.88])
  wheel.position.set(x, y, z)
  wheel.rotation.y = turn
  parent.add(wheel)
}

/** 乗用車。前が +X、原点は中央の地面。front と rear で、ぶつかって潰れた姿になる。 */
export function createCar(paints: VehiclePaints, { shape, paint, seed, front = 0, rear = 0, hazard = false, snow = 0 }: CarLook): Group {
  const car = new Group()
  const { gloss, matte, steel, window, crushedWindow, cracked, plate } = paints
  const { length, high, cabin, roof } = SHAPES[shape]
  const relief = createRelief(seed)
  const axles = [length / 2 - WHEEL.front, -length / 2 + WHEEL.rear]

  /** 潰れ方。端ほど縮み、片側が深く、上の板は持ち上がって折れる */
  const dent = ([x, y, z]: Vec3): Vec3 => {
    for (const [end, depth] of [[1, front], [-1, rear]] as const) {
      const reach = 0.75 + depth * 1.1
      const t = clamp01((x * end - (length / 2 - reach)) / reach)
      if (depth === 0 || t === 0) continue
      const lopsided = 1 + 0.45 * (z / WIDE) * (seed % 2 ? 1 : -1)
      const rough = relief(z * 3.1 + 9, y * 4.2) * 0.13 + relief(z * 8, y * 9 + 5) * 0.05
      x -= end * (depth * lopsided * t ** 1.25 + rough * t * Math.min(1, depth * 2.6))
      const upper = smooth(0.62, 0.8, y)
      y += upper * depth * (0.42 * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.12 * relief(x * 6, z * 5)) - (1 - upper) * depth * 0.08 * t
      z *= 1 + 0.07 * depth * t * relief(x * 5, y * 6)
    }
    return [x, y, z]
  }
  /** 置く場所まで動かしてから、車体と一緒に潰す */
  const shaped = (geometry: BufferGeometry, at: Vec3 = [0, 0, 0], rotation: Vec3 = [0, 0, 0]): BufferGeometry => {
    geometry.rotateX(rotation[0]).rotateY(rotation[1]).rotateZ(rotation[2]).translate(...at)
    if (front === 0 && rear === 0) return geometry
    const position = geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) position.setXYZ(i, ...dent([position.getX(i), position.getY(i), position.getZ(i)]))
    geometry.computeVertexNormals()
    return geometry
  }
  const base = new Color(paint)
  const grime = createRelief(seed + 40)
  // 裾ほど、泥はねで黒ずむ
  const coat = (x: number, y: number, z: number): Color => base.clone().multiplyScalar(0.62 + 0.38 * smooth(0.18, 0.62, y + 0.12 * grime(x * 3, z * 3 + y * 5)))
  const span = (s: number): number => (s - 0.5) * length

  // 胴。車輪の上は、丸く切り欠く
  const deck = (s: number): number => {
    const [g0, g1] = cabin
    if (s > g1) return 0.93 - 0.21 * ((s - g1) / (1 - g1)) ** 1.7
    if (s < g0) return 0.96 - 0.07 * (1 - s / g0) ** 2
    return 0.96 - 0.03 * (s - g0) / (g1 - g0)
  }
  const half = (s: number): number => WIDE * (1 - 0.13 * Math.abs(2 * s - 1) ** 6)
  const sill = (s: number): number => Math.max(0.21, ...axles.map((axle) => Math.sqrt(Math.max(0, WHEEL.arch ** 2 - (span(s) - axle) ** 2)) + (Math.abs(span(s) - axle) < WHEEL.arch ? WHEEL.radius - 0.02 : 0)))
  const EDGE = 0.4
  const body = (u: number, s: number, lift = 0): Vec3 => {
    const side = u < 0.5 ? -1 : 1
    const k = Math.abs(2 * u - 1)
    const wide = half(s) + lift
    if (k > EDGE) {
      const t = (1 - k) / (1 - EDGE)
      const y = sill(s) + (deck(s) - 0.035 - sill(s)) * t
      // 扉の中ほどに、稜線が1本走る
      const crease = 0.012 * Math.exp(-(((y - 0.74) / 0.05) ** 2))
      return [span(s), y, side * (wide * (1 - 0.045 * t ** 4 - 0.05 * (1 - smooth(0.18, 0.62, y))) + crease)]
    }
    const q = k / EDGE
    return [span(s), deck(s) + 0.028 * (1 - q * q) - 0.035 * q ** 7 + lift, side * q * wide * 0.955]
  }
  gloss(car, shaped(sheet(30, 84, [1, 1], 1, body)), coat)
  matte(car, shaped(roundedBox([length - 0.9, 0.62, WIDE * 2 - 0.22], 0.02), [0, 0.52, 0]), 0x0c0d0e)
  // 前後の面。胴の切り口に、縁をぴったり合わせる
  const faceAt = (w: number, a: number, end: number, lift = 0): Vec3 => {
    const s = end > 0 ? 1 : 0
    const q = Math.abs(w)
    const top = deck(s) + 0.028 * (1 - q * q) - 0.035 * q ** 7
    const y = 0.21 + a * (top - 0.21)
    const wide = half(s) * (1 - 0.045 * a ** 4 - 0.05 * (1 - smooth(0.18, 0.62, y)))
    const swell = 0.12 * (1 - q ** 4) * (1 - a ** 7) * (0.72 + 0.28 * Math.sin(Math.PI * Math.min(1, a * 1.5)))
    return [end * (length / 2 + swell + lift), y, w * wide]
  }
  /** 面の一部に重ねる板。w は車幅、a は高さの範囲 */
  const plating = (end: number, [w0, w1]: readonly [number, number], [a0, a1]: readonly [number, number], lift: number, columns = 12, rows = 3): BufferGeometry =>
    shaped(end > 0
      ? sheet(rows, columns, [1, 1], 1, (u, v) => faceAt(w0 + (w1 - w0) * v, a0 + (a1 - a0) * u, end, lift))
      : sheet(columns, rows, [1, 1], 1, (u, v) => faceAt(w0 + (w1 - w0) * u, a0 + (a1 - a0) * v, end, lift)))
  for (const end of [1, -1]) {
    gloss(car, plating(end, [-1, 1], [0, 1], 0, 28, 12), coat)
    matte(car, plating(end, [-0.93, 0.93], [0.02, 0.2], 0.006, 20, 2), 0x17191b)
    // 緩衝材の上端の溝
    matte(car, plating(end, [-0.97, 0.97], [end > 0 ? 0.56 : 0.5, end > 0 ? 0.575 : 0.515], 0.004, 20, 1), 0x101213)
    if (end > 0) {
      matte(car, plating(end, [-0.5, 0.5], [0.64, 0.86], 0.006, 14, 2), 0x121416)
      for (const a of [0.69, 0.75, 0.81]) steel(car, plating(end, [-0.49, 0.49], [a, a + 0.018], 0.014, 14, 1), 0x6d7376)
    }
    const plateAt = faceAt(0, end > 0 ? 0.33 : 0.62, end, 0.012)
    addMesh(car, shaped(new PlaneGeometry(0.33, 0.165), plateAt, [0, (end * Math.PI) / 2, 0]), plate)
    for (const s of [-1, 1]) {
      const across = (from: number, to: number): readonly [number, number] => (s > 0 ? [from, to] : [-to, -from])
      const turnSignal = hazard ? paints.hazard : paints.lens
      if (end > 0) {
        steel(car, plating(end, across(0.55, 0.97), [0.64, 0.88], 0.01, 8, 4), (_x, y, z) => new Color(0x7d868b).lerp(new Color(0xd4dadc), 0.5 + 0.5 * Math.sin(y * 90 + z * 40)))
        addMesh(car, plating(end, across(0.8, 0.96), [0.66, 0.74], 0.016, 4, 1), turnSignal).castShadow = false
      } else {
        gloss(car, plating(end, across(0.6, 0.98), [0.62, 0.88], 0.012, 8, 4), (_x, y) => new Color(0x7a120e).lerp(new Color(0xb02a20), smooth(0.72, 0.84, y)))
        addMesh(car, plating(end, across(0.62, 0.8), [0.64, 0.72], 0.018, 4, 1), turnSignal).castShadow = false
        steel(car, plating(end, across(0.81, 0.96), [0.64, 0.72], 0.018, 4, 1), 0xaab0b2)
      }
    }
  }

  // 屋根の下。窓の面を1枚で作り、柱と屋根を重ねる
  const slope = (t: number): number => 1 - (1 - clamp01(t)) ** 1.45
  const cabinAt = (u: number, s: number, lift = 0): Vec3 => {
    const rise = Math.min(slope((s - cabin[0]) / (roof[0] - cabin[0])), slope((cabin[1] - s) / (cabin[1] - roof[1])))
    const crown = 0.035 * (((s - (roof[0] + roof[1]) / 2) / 0.3) ** 2)
    const [c, q] = [Math.cos(Math.PI * u), Math.sin(Math.PI * u)]
    const up = Math.max(q, 0) ** 0.52
    const low = deck(s) - 0.012
    const y = low + (high - crown - low) * rise * up
    return [span(s), y + lift * (0.3 + up), -Math.sign(c) * Math.abs(c) ** 0.44 * (half(s) * 0.945 + lift) * (1 - 0.2 * rise * up)]
  }
  const patch = (columns: number, rows: number, [u0, u1]: readonly [number, number], [s0, s1]: readonly [number, number], lift: number): BufferGeometry =>
    shaped(sheet(columns, rows, [1, 1], 1, (u, v) => cabinAt(u0 + (u1 - u0) * u, s0 + (s1 - s0) * v, lift)))
  addMesh(car, patch(30, 40, [0, 1], cabin, 0), front > 0.5 ? crushedWindow : window)
  // 車内。窓の下の暗い面から、座席の背もたれと枕・計器盤・ハンドルが出ている
  const [dark, cloth] = [0x0a0b0c, 0x1c1d20]
  matte(car, shaped(sheet(24, 54, [1, 1], 1, (u, v) => body(0.3 + u * 0.4, cabin[0] + (cabin[1] - cabin[0]) * v, front || rear ? 0.022 : 0.004))), dark)
  for (const [s, top] of [[0.49, 1.19], [0.25, 1.12]] as const) for (const z of [-0.37, 0.37]) {
    matte(car, shaped(roundedBox([0.11, top - 0.93, 0.46], 0.04), [span(s), (top + 0.93) / 2, z], [0, 0, 0.16]), cloth)
    matte(car, shaped(roundedBox([0.07, 0.11, 0.24], 0.03), [span(s) - 0.035, top + 0.055, z], [0, 0, 0.16]), cloth)
  }
  matte(car, shaped(roundedBox([0.34, 0.07, 1.34], 0.03), [span(cabin[1]) - 0.52, 0.965, 0]), 0x131416)
  matte(car, shaped(new TorusGeometry(0.165, 0.014, 8, 28), [span(cabin[1]) - 0.76, 1.03, 0.37], [0, Math.PI / 2, 0.35]), 0x101113)
  /** 屋根と柱。外は塗装、車内から見える裏は内張り */
  const panel = (...area: Parameters<typeof patch>): void => {
    gloss(car, patch(...area), coat)
    const lining = patch(area[0], area[1], area[2], area[3], area[4] - 0.008)
    lining.setIndex([...lining.index!.array].reverse())
    lining.computeVertexNormals()
    matte(car, lining, 0x26282a).castShadow = false
  }
  panel(14, 14, [0.225, 0.775], [roof[0] - 0.012, roof[1] + 0.014], 0.012)
  for (const mirror of [false, true]) {
    const across = (from: number, to: number): readonly [number, number] => (mirror ? [1 - to, 1 - from] : [from, to])
    panel(3, 14, across(0.2, 0.262), [roof[1], cabin[1] + 0.004], 0.012)
    panel(4, 12, across(shape === 'sedan' ? 0.12 : 0.16, 0.29), [cabin[0] - 0.004, roof[0]], 0.012)
    const pillars = shape === 'sedan' ? [0.43] : [0.42, 0.2]
    for (const at of pillars) matte(car, patch(8, 1, across(0, 0.25), [at - 0.011, at + 0.011], 0.009), 0x121314)
    panel(3, 14, across(0.19, 0.24), [roof[0], roof[1]], 0.0125)
  }
  if (front > 0) {
    const pane = patch(16, 12, [0.29, 0.71], [roof[1] + 0.012, cabin[1] - 0.012], 0.008)
    const uvs = pane.getAttribute('uv')
    for (let i = 0; i < uvs.count; i++) uvs.setY(i, 1 - uvs.getY(i))
    addMesh(car, pane, cracked)
  }

  // 扉の合わせ目・取っ手・後写鏡・裾
  for (const side of [0, 1]) {
    const across = (t: number): number => (side ? 1 - t : t)
    for (const s of shape === 'sedan' ? [0.255, 0.43, 0.675] : [0.24, 0.42, 0.69]) {
      const seam = sheet(6, 1, [1, 1], 1, (u, v) => body(side ? 0.7 + u * 0.27 : 0.03 + u * 0.27, s + (v - 0.5) * 0.0022, 0.0035))
      matte(car, shaped(seam), 0x141516).castShadow = false
    }
    for (const s of [0.29, 0.46]) {
      const [x, y, z] = body(across(0.255), s, 0.012)
      gloss(car, shaped(roundedBox([0.17, 0.028, 0.03], 0.01), [x, y, z]), coat)
    }
    const z = side ? 1 : -1
    gloss(car, shaped(roundedBox([0.1, 0.13, 0.2], 0.035), [span(cabin[1]) - 0.32, 1.02, z * 0.94], [0, -z * 0.15, 0]), coat)
  }
  mergeStatic(car)
  axles.forEach((x, i) => {
    const bent = i === 0 ? front : rear
    for (const z of [-1, 1]) addWheel(car, paints, [x + (i === 0 ? -1 : 1) * bent * 0.12, WHEEL.radius, z * 0.74], WHEEL.radius, 0.2, i === 0 && front ? 0.32 : 0)
  })
  if (snow > 0) {
    const rough = createRelief(seed + 70)
    const thick = (u: number, v: number): number => snow * (0.72 + 0.4 * rough(u * 5, v * 6)) * Math.min(1, Math.min(u, 1 - u, v, 1 - v) * 9) ** 0.5
    matte(car, shaped(sheet(20, 22, [1, 1], 1, (u, v) => cabinAt(0.2 + u * 0.6, roof[0] - 0.02 + (roof[1] - roof[0] + 0.05) * v, 0.006 + thick(u, v)))), SNOW)
    matte(car, shaped(sheet(20, 14, [1, 1], 1, (u, v) => {
      const [x, y, z] = body(0.32 + u * 0.36, cabin[1] + 0.015 + (0.97 - cabin[1]) * v)
      return [x, y + 0.006 + thick(u, v) * 0.85, z]
    })), SNOW)
  }
  return car
}

/** 前輪が切れて曲がった事故車などから落ちた、割れた樹脂と硝子。at を中心に散らばる。 */
export function addDebris(parent: Group, { matte, steel }: VehiclePaints, [x, y, z]: Vec3, spread: number, count: number, tone: number, random: () => number): void {
  for (let i = 0; i < count; i++) {
    const [a, r] = [random() * Math.PI * 2, spread * random() ** 0.7]
    const size = 0.006 + random() ** 4 * 0.055
    const at: Vec3 = [x + Math.cos(a) * r, y + 0.004 + size * 0.12, z + Math.sin(a) * r]
    const shard = new Shape([new Vector2(-size, -size * random()), new Vector2(size * (0.4 + random()), -size * 0.5), new Vector2(size * random(), size)])
    const chip = new ExtrudeGeometry(shard, { depth: 0.002 + size * 0.1, bevelEnabled: false }).rotateX(-Math.PI / 2)
    const pick = random()
    ;(pick < 0.35 ? steel : matte)(parent, chip, pick < 0.35 ? 0xa8b4b8 : pick < 0.62 ? 0x1b1d1e : tone, at, [random() * 0.24, random() * 6, random() * 0.24])
  }
}

/** 道路会社の巡回車。黄色い車体に、回転灯と文字の出る板を載せる。前が +X。 */
export function createPatrolCar(paints: VehiclePaints, message: Texture): Group {
  const car = createCar(paints, { shape: 'wagon', paint: 0xb88a10, seed: 12, hazard: true })
  const { matte } = paints
  matte(car, roundedBox([0.3, 0.07, 1.25], 0.02), 0x1b1d1f, [-0.2, 1.6, 0])
  for (const s of [-1, 1]) addMesh(car, roundedBox([0.22, 0.12, 0.34], 0.04), paints.beacon, [-0.2, 1.69, s * 0.42]).castShadow = false
  // 後ろを向いた、折りたたみの表示板
  matte(car, roundedBox([0.09, 0.62, 1.34], 0.02), 0x1b1d1f, [-0.5, 1.98, 0])
  addMesh(car, new PlaneGeometry(1.24, 0.52), glow(0xffffff, 1.1, message), [-0.548, 1.98, 0], [0, -Math.PI / 2, 0]).castShadow = false
  // 車体の横に巻いた、斜めの縞
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) matte(car, worldBox(0.12, 0.15, 0.006), 0x26292b, [-1.3 + i * 0.3, 0.6, s * (WIDE + 0.004)], [0, 0, 0.5])
  return car
}

export type TruckBed = 'box' | 'recovery' | 'grit'

export interface Truck {
  /** 前が +X、原点は中央の地面 */
  object: Group
  /** 傾いた荷台の上。recovery だけが使う。X は荷台に沿い、前の端が原点 */
  bed: Group
}

const TRUCK = { front: 3.35, back: -3.3, wide: 1.04, bed: 1.02 } as const
/** 荷台を後ろへ傾けた角度と、荷台の長さ（m） */
export const RECOVERY = { tilt: 0.2, length: 5.2 } as const

/** 中型のトラック。箱の荷室・車を載せる荷台・砂をまく荷台の3通りがある。 */
export function createTruck(library: SurfaceLibrary, paints: VehiclePaints, paint: ColorRepresentation, kind: TruckBed): Truck {
  const object = new Group()
  const { gloss, satin, matte, steel, glass, plate } = paints
  const base = new Color(paint)
  const relief = createRelief(33)
  const coat = (x: number, y: number, z: number): Color => base.clone().multiplyScalar(0.62 + 0.38 * smooth(0.55, 1.15, y + 0.15 * relief(x * 3, z * 3 + y * 4)))
  const { front, back, wide } = TRUCK
  // 運転台。横から見た形を車幅へ伸ばし、角を丸める
  const outline = new Shape([[1.72, 0.62], [front - 0.02, 0.62], [front, 1.42], [front - 0.3, 2.3], [front - 0.48, 2.42], [1.86, 2.42], [1.72, 2.3]].map(([x, y]) => new Vector2(x, y)))
  const cab = new ExtrudeGeometry(outline, { depth: wide * 2 - 0.1, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3, curveSegments: 6 }).translate(0, 0, -wide + 0.05)
  gloss(object, cab, coat)
  const lean = Math.atan2(0.3, 0.88)
  const pane = (_x: number, y: number, z: number): Color => paints.pane(0, 1.2 + y * 0.35, z)
  glass(object, roundedBox([0.03, 0.76, 1.78], 0.012), pane, [front - 0.09, 1.88, 0], [0, 0, lean])
  for (const s of [-1, 1]) {
    glass(object, new ExtrudeGeometry(new Shape([[2.12, 1.5], [front - 0.12, 1.5], [front - 0.33, 2.2], [2.12, 2.2]].map(([x, y]) => new Vector2(x, y))), { depth: 0.012, bevelEnabled: false }), (_x, y, z) => pane(0, y - 1.85, z), [0, 0, s * (wide + 0.004) - 0.006])
    for (const x of [2.02, front - 0.06]) matte(object, worldBox(0.012, 1.5, 0.008), 0x1a1c1d, [x, 1.42, s * (wide + 0.001)])
    matte(object, roundedBox([0.17, 0.035, 0.03], 0.01), 0x1a1c1d, [2.16, 1.36, s * (wide + 0.012)])
    // 後写鏡と、その腕
    matte(object, pipe([[front - 0.2, 2.24, s * wide], [front + 0.02, 2.2, s * (wide + 0.2)], [front + 0.02, 1.7, s * (wide + 0.2)]], 0.014, 14, 7), 0x17191a)
    matte(object, roundedBox([0.07, 0.38, 0.2], 0.03), 0x17191a, [front, 1.94, s * (wide + 0.24)])
    steel(object, roundedBox([0.06, 0.2, 0.34], 0.03), 0xa2a9ad, [front + 0.035, 0.96, s * 0.74])
    addMesh(object, roundedBox([0.06, 0.12, 0.1], 0.02), paints.hazard, [front + 0.03, 0.96, s * 0.96]).castShadow = false
    addMesh(object, roundedBox([0.05, 0.13, 0.12], 0.015), paints.hazard, [back - 0.05, 0.78, s * 0.62]).castShadow = false
    gloss(object, roundedBox([0.05, 0.13, 0.24], 0.015), 0x8c1712, [back - 0.05, 0.78, s * 0.84])
  }
  matte(object, roundedBox([0.05, 0.42, 1.3], 0.012), 0x1a1c1e, [front + 0.035, 1.24, 0])
  for (let i = 0; i < 4; i++) steel(object, worldBox(0.02, 0.02, 1.2), 0x84898c, [front + 0.066, 1.1 + i * 0.095, 0])
  matte(object, roundedBox([0.2, 0.32, wide * 2 + 0.02], 0.05), 0x23272a, [front - 0.01, 0.62, 0])
  addMesh(object, new PlaneGeometry(0.33, 0.165), plate, [front + 0.093, 0.62, 0], [0, Math.PI / 2, 0])
  addMesh(object, new PlaneGeometry(0.33, 0.165), plate, [back - 0.076, 0.8, 0], [0, -Math.PI / 2, 0])
  // 車台・燃料の缶・後ろの突入防止枠
  for (const z of [-0.42, 0.42]) matte(object, worldBox(front - back - 0.5, 0.2, 0.09), 0x202224, [-0.2, 0.78, z])
  matte(object, worldBox(0.06, 0.24, 1.9), 0x202224, [back, 0.78, 0])
  steel(object, roundedBox([0.07, 0.11, 1.98], 0.01), 0x7c8285, [back - 0.02, 0.5, 0])
  for (const z of [-0.6, 0.6]) matte(object, worldBox(0.05, 0.3, 0.05), 0x202224, [back, 0.62, z])
  steel(object, new CylinderGeometry(0.22, 0.22, 0.8, 24).rotateZ(Math.PI / 2), 0x868c8f, [0.75, 0.66, 0.84])
  matte(object, roundedBox([0.7, 0.36, 0.34], 0.02), 0x26292b, [0.75, 0.66, -0.84])
  for (const x of [2.42, -1.95]) for (const z of [-1, 1]) {
    addWheel(object, paints, [x, 0.42, z * 0.9], 0.42, 0.24, 0)
    if (x < 0) addWheel(object, paints, [x, 0.42, z * 0.62], 0.42, 0.24, 0)
    matte(object, sheet(10, 1, [1, 0.3], 1, (u, v) => {
      const a = Math.PI * (1 - u)
      return [x + Math.cos(a) * 0.52, 0.44 + Math.sin(a) * 0.5, z * 0.92 + (v - 0.5) * -0.3]
    }), 0x191b1c)
  }

  const bed = markDynamic(new Group())
  const deck = library.material('paintedMetal', 0x8c9194, 0.4)
  if (kind === 'box') {
    // 波板の荷室。後ろの扉は、合わせ目と、縦の留め棒が付く
    const [from, to, tall] = [back, 1.6, 2.15]
    const mid = (from + to) / 2
    satin(object, roundedBox([to - from, tall, wide * 2 + 0.06], 0.02), (x, y, z) => new Color(0x9aa0a2).multiplyScalar(0.82 + 0.16 * smooth(-1, -0.5, y) + 0.06 * relief(x * 2 + z, y * 2)), [mid, TRUCK.bed + tall / 2, 0])
    for (const z of [-1, 1]) for (let x = from + 0.15; x < to; x += 0.28) steel(object, worldBox(0.05, tall - 0.2, 0.02), 0x8a9093, [x, TRUCK.bed + tall / 2, z * (wide + 0.036)])
    for (const y of [0.05, tall - 0.05]) steel(object, worldBox(to - from + 0.02, 0.09, wide * 2 + 0.1), 0x74797c, [mid, TRUCK.bed + y, 0])
    matte(object, worldBox(0.006, tall - 0.2, 0.02), 0x1c1e1f, [from - 0.003, TRUCK.bed + tall / 2, 0])
    for (const z of [-0.78, -0.2, 0.2, 0.78]) steel(object, new CylinderGeometry(0.015, 0.015, tall - 0.16, 10), 0xa0a6a8, [from - 0.025, TRUCK.bed + tall / 2, z])
    for (const z of [-0.78, 0.78]) steel(object, roundedBox([0.03, 0.05, 0.26], 0.008), 0xa0a6a8, [from - 0.04, TRUCK.bed + 0.62, z * 0.86])
    // 潰れて外れかけた、左の扉
    satin(object, sheet(10, 14, [1, 2], 1, (u, v) => [from - 0.02 - 0.3 * u ** 2 - 0.06 * Math.max(0, relief(u * 3, v * 4)), TRUCK.bed + 0.08 + v * (tall - 0.18), 0.06 + u * (wide - 0.1)]), 0x90969a)
  } else if (kind === 'recovery') {
    const { length } = RECOVERY
    addMesh(bed, worldBox(length, 0.09, wide * 2 + 0.04, 1), deck, [-length / 2, 0, 0])
    for (const z of [-1, 1]) {
      satin(bed, roundedBox([length, 0.16, 0.06], 0.015), base, [-length / 2, 0.05, z * (wide + 0.03)])
      for (let i = 0; i < 9; i++) addMesh(bed, roundedBox([0.14, 0.04, 0.02], 0.006), i % 2 ? paints.hazard : library.material('paintedMetal', 0x9a2018), [-0.3 - i * 0.55, 0.05, z * (wide + 0.066)]).castShadow = false
      matte(bed, worldBox(length - 0.3, 0.12, 0.1), 0x1d2022, [-length / 2, -0.1, z * 0.42])
      // 押し上げる油圧の棒
      steel(object, pipe([[0.4, 0.82, z * 0.42], [-1, 1.24, z * 0.42]], 0.035, 2, 12), 0xb0b6b8)
    }
    for (let i = 0; i < 11; i++) steel(bed, worldBox(0.05, 0.02, wide * 2 - 0.2), 0x6d7376, [-0.25 - i * 0.46, 0.055, 0])
    // 前の枠と、綱を巻く機械
    satin(bed, roundedBox([0.08, 0.6, wide * 2], 0.02), base, [0.02, 0.34, 0])
    steel(bed, new CylinderGeometry(0.11, 0.11, 0.42, 24).rotateX(Math.PI / 2), 0x5e6467, [-0.22, 0.2, 0])
    for (const z of [-0.24, 0.24]) matte(bed, new CylinderGeometry(0.17, 0.17, 0.03, 24).rotateX(Math.PI / 2), 0x202325, [-0.22, 0.2, z])
    mergeStatic(bed)
    bed.position.set(1.42, TRUCK.bed + 0.62, 0)
    bed.rotation.z = RECOVERY.tilt
  } else {
    // 砂と薬剤を積む、口の開いた荷台
    for (const z of [-1, 1]) {
      satin(object, roundedBox([4.8, 0.75, 0.07], 0.015), coat, [-0.85, TRUCK.bed + 0.48, z * wide])
      for (let i = 0; i < 6; i++) satin(object, roundedBox([0.07, 0.7, 0.05], 0.012), coat, [-3.1 + i * 0.9, TRUCK.bed + 0.48, z * (wide + 0.045)])
    }
    for (const x of [-3.22, 1.52]) satin(object, roundedBox([0.07, 0.8, wide * 2], 0.015), coat, [x, TRUCK.bed + 0.5, 0])
    addMesh(object, worldBox(4.8, 0.08, wide * 2), deck, [-0.85, TRUCK.bed + 0.06, 0])
    matte(object, sheet(14, 24, [2, 5], 1, (u, v) => {
      const heap = Math.sin(Math.PI * u) ** 0.7 * Math.sin(Math.PI * v) ** 0.6
      return [-3.2 + v * 4.7, TRUCK.bed + 0.55 + heap * 0.42 + 0.05 * relief(u * 7, v * 9), (u - 0.5) * (wide * 2 - 0.08)]
    }), 0x9c9484)
  }
  object.add(bed)
  if (kind !== 'box') {
    matte(object, roundedBox([0.2, 0.06, 1.7], 0.02), 0x1b1d1f, [2.3, 2.5, 0])
    for (const s of [-1, 1]) addMesh(object, turned([[0.1, 0], [0.098, 0.1], [0.07, 0.145], [0, 0.16]], 18), paints.beacon, [2.3, 2.53, s * 0.62]).castShadow = false
  }
  return { object, bed }
}

/** 路面に残ったタイヤの跡。points は車の通った道筋（X・Z）で、左右2本の帯になる。 */
export function createSkid(points: readonly (readonly [x: number, z: number])[], tone: number): BufferGeometry[] {
  const relief = createRelief(17)
  return [-0.72, 0.72].map((side) => {
    const steps = points.length - 1
    const strip = sheet(1, steps, [0.2, 1], 1, (u, v) => {
      const i = Math.round(v * steps)
      const [[ax, az], [bx, bz]] = [points[Math.max(i - 1, 0)], points[Math.min(i + 1, steps)]]
      const long = Math.hypot(bx - ax, bz - az)
      const [nx, nz] = [-(bz - az) / long, (bx - ax) / long]
      const at = side + (u - 0.5) * 0.17
      return [points[i][0] + nx * at, 0.007, points[i][1] + nz * at]
    })
    // 掛かり始めは薄く、かすれながら濃くなる
    return tinted(strip, (x, _y, z) => new Color(tone).multiplyScalar(1 + 0.8 * Math.max(0, relief(x * 9, z * 3))))
  })
}

export interface SquadCar {
  /** 前が +X、原点は中央の地面 */
  object: Group
  update(time: number): void
}

/** 住宅街を見回る警察の車。上が白、下が黒で、屋根の赤い灯が回る。 */
export function createSquadCar(paints: VehiclePaints): SquadCar {
  const white = new Color(0xa4a8aa)
  const car = createCar(paints, { shape: 'sedan', paint: white, seed: 14 })
  // 扉の中ほどから下の塗装だけを、黒に塗り替える
  const [black, tone] = [new Color(0x101214), new Color()]
  car.updateMatrixWorld(true)
  car.traverse((part) => {
    if (!(part instanceof Mesh)) return
    const [position, colors] = [part.geometry.getAttribute('position'), part.geometry.getAttribute('color')]
    if (!colors) return
    for (let i = 0; i < colors.count; i++) {
      tone.fromBufferAttribute(colors, i)
      const painted = Math.abs(tone.r / white.r - tone.g / white.g) < 0.02 && Math.abs(tone.g / white.g - tone.b / white.b) < 0.02 && tone.g > white.g * 0.5
      if (painted && position.getY(i) + part.position.y < 0.74) colors.setXYZ(i, black.r, black.g, black.b)
    }
  })
  const { matte } = paints
  matte(car, roundedBox([0.2, 0.05, 1.16], 0.02), 0x1b1d1f, [-0.1, 1.45, 0])
  const lamp = glow(0xff2414, 1)
  for (const s of [-1, 1]) addMesh(car, roundedBox([0.2, 0.11, 0.46], 0.04), lamp, [-0.1, 1.53, s * 0.33]).castShadow = false
  matte(car, roundedBox([0.18, 0.1, 0.18], 0.02), 0x8c9092, [-0.1, 1.52, 0])
  const sign = createPicture(256, 80, 92, (ctx, w, h) => {
    ctx.fillStyle = '#a4a8aa'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#16181b'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 60px ${JP_FONT}`
    ctx.fillText('東都警察', w / 2, h * 0.54, w - 16)
  })
  const label = new MeshStandardNodeMaterial({ map: sign, roughness: 0.5 })
  for (const s of [-1, 1]) addMesh(car, new PlaneGeometry(0.62, 0.17), label, [-0.05, 0.84, s * (WIDE + 0.012)], [0, s > 0 ? 0 : Math.PI, 0])
  // 前を照らす灯
  for (const s of [-1, 1]) addMesh(car, new PlaneGeometry(0.24, 0.08), glow(0xfff0d0, 1.4), [2.262, 0.66, s * 0.6], [0, Math.PI / 2, 0]).castShadow = false
  mergeStatic(car)
  return {
    object: car,
    update(time) {
      lamp.emissiveIntensity = 0.7 + 3.4 * Math.max(0, Math.sin(time * 5.4)) ** 3
    },
  }
}
