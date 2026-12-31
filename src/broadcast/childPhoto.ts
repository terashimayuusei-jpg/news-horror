/**
 * NRM-44: 行方の分からない少女の写真。黄色い通学帽と赤いランドセルの、引き伸ばしたスナップ写真に見せる。
 * 頭の半分の高さをおよそ1とした立体を、1画素ずつ光をたどって描く。1度だけ焼き込む。
 */

type V3 = readonly [number, number, number]
type Part = 'skin' | 'hair' | 'hat' | 'band' | 'cardigan' | 'collar' | 'strap' | 'none'

const VIEW = { eye: [0.5, 0.05, 9.2], target: [0.05, -0.32, 0], fov: 24 } as const
const SUN: V3 = [-0.52, 0.6, 0.61]
/** 首をかしげる角度と、横を向く角度 */
const POSE = { tilt: 0.075, turn: -0.17 } as const

const clamp01 = (v: number): number => Math.min(Math.max(v, 0), 1)
const step = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** Math.hypot は遅いので、平方根で求める */
const long = (x: number, y: number, z: number): number => Math.sqrt(x * x + y * y + z * z)
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2])
  return [a[0] / l, a[1] / l, a[2] / l]
}
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/** 滑らかにつなぐ和と、滑らかに削る差 */
const join = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}
const carve = (a: number, b: number, k: number): number => -join(-a, b, k)
const blob = (x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): number => {
  const px = (x - cx) / rx
  const py = (y - cy) / ry
  const pz = (z - cz) / rz
  const k0 = long(px, py, pz)
  const k1 = long(px / rx, py / ry, pz / rz)
  return k1 === 0 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1
}
const rod = (x: number, y: number, z: number, a: V3, b: V3, r: number): number => {
  const [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const [px, py, pz] = [x - a[0], y - a[1], z - a[2]]
  const t = clamp01((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz))
  return long(px - bx * t, py - by * t, pz - bz * t) - r
}

/** 乱数の表。1画素に何十回も引くので、先に作っておく */
const TABLE = Float32Array.from({ length: 4096 }, (_, i) => {
  const s = Math.sin(i * 127.1) * 43758.5453
  return s - Math.floor(s)
})
const hash = (x: number, y: number): number => TABLE[(x * 157 + y * 1373) & 4095]
const noise = (x: number, y: number): number => {
  const [ix, iy] = [Math.floor(x), Math.floor(y)]
  const [fx, fy] = [step(0, 1, x - ix), step(0, 1, y - iy)]
  return (hash(ix, iy) * (1 - fx) + hash(ix + 1, iy) * fx) * (1 - fy) + (hash(ix, iy + 1) * (1 - fx) + hash(ix + 1, iy + 1) * fx) * fy
}

const [ct, st, cr, sr] = [Math.cos(POSE.turn), Math.sin(POSE.turn), Math.cos(POSE.tilt), Math.sin(POSE.tilt)]
/** 頭の向きに合わせた座標。首の付け根を中心に回す */
function toHead(x: number, y: number, z: number): V3 {
  const py = y + 1
  const [rx, ry] = [x * cr + py * sr, -x * sr + py * cr]
  return [rx * ct - z * st, ry - 1, rx * st + z * ct]
}

/** 肩の高さの調整 */
const LIFT = 0.2

const found: { part: Part } = { part: 'none' }

function face(x: number, y: number, z: number): number {
  const s = Math.abs(x)
  let d = blob(x, y, z, 0, 0.1, -0.06, 0.8, 0.94, 0.92)
  d = join(d, blob(s, y, z, 0.29, -0.33, 0.4, 0.37, 0.34, 0.38), 0.3)
  d = join(d, blob(x, y, z, 0, -0.66, 0.46, 0.21, 0.19, 0.26), 0.36)
  // 眼窩の浅い窪み・鼻・口元の膨らみ・下唇の下の窪み
  d = carve(d, blob(s, y, z, 0.33, -0.01, 1.04, 0.22, 0.14, 0.17), 0.2)
  d = join(d, blob(x, y, z, 0, -0.1, 0.835, 0.05, 0.2, 0.075), 0.12)
  d = join(d, blob(x, y, z, 0, -0.24, 0.905, 0.074, 0.058, 0.085), 0.08)
  d = join(d, blob(s, y, z, 0.075, -0.265, 0.85, 0.045, 0.038, 0.05), 0.05)
  d = join(d, blob(x, y, z, 0, -0.45, 0.77, 0.2, 0.1, 0.09), 0.14)
  return d
}

function hair(x: number, y: number, z: number): number {
  const s = Math.abs(x)
  // おかっぱ。横と後ろは、顎の高さで内へ巻く
  let d = blob(x, y, z, 0, 0.12, -0.1, 1, 1.06, 1.03)
  d = join(d, blob(s, y, z, 0.66, -0.4, 0.06, 0.29, 0.62, 0.44), 0.24)
  d = join(d, blob(x, y, z, 0, -0.35, -0.42, 0.86, 0.6, 0.5), 0.2)
  // 遠い間は、細かい毛の流れを省く
  if (d > 0.15) return d - 0.04
  const around = Math.atan2(x, z + 0.1)
  d += 0.05 * (noise(around * 9 + 30, y * 1.1) - 0.5) * step(0.4, -0.5, y) + 0.02 * (noise(around * 31 + 60, y * 0.8) - 0.5)
  // 顔の出る所を空ける。前髪は眉の上まで
  const lip = 0.15 - 0.03 * s + 0.055 * (noise(x * 13 + 40, 1) - 0.5) + 0.07 * (noise(x * 34 + 9, 5) - 0.5)
  const open = Math.max(y - lip, s - (0.62 - 0.09 * step(-0.1, -0.7, y) + 0.05 * (noise(y * 7, x > 0 ? 3 : 8) - 0.5)), 0.12 - z)
  return carve(d, open, 0.03)
}

function dress(x: number, raised: number, z: number): number {
  const y = raised - LIFT
  let d = blob(x, y, z, 0, -2.62, -0.28, 1.12, 1.24, 0.62)
  d = join(d, rod(x, y, z, [-0.84, -1.78, -0.26], [0.84, -1.78, -0.26], 0.27), 0.32)
  d = join(d, rod(x, y, z, [-0.98, -1.86, -0.26], [-1.24, -3.2, -0.1], 0.27), 0.16)
  return join(d, rod(x, y, z, [0.98, -1.86, -0.26], [1.24, -3.2, -0.1], 0.27), 0.16)
}

function field(x: number, y: number, z: number): number {
  // 頭からも体からも離れた所は、包む球との距離だけで済ませる
  const far = Math.min(long(x, y - 0.1, z) - 1.6, long(x, y + 2.6, z + 0.2) - 1.75)
  if (far > 0.25) return far
  const [hx, hy, hz] = toHead(x, y, z)
  let best = 9
  let part: Part = 'none'
  const put = (d: number, name: Part): void => {
    if (d < best) [best, part] = [d, name]
  }
  if (y > -1.6) {
    const skin = face(hx, hy, hz)
    put(skin, 'skin')
    if (y < -0.6) put(rod(x, y, z, [0, -0.7, -0.16], [0, -1.7, -0.24], 0.265), 'skin')
    put(hair(hx, hy, hz), 'hair')
    // 通学帽。深くかぶり、つばは一周して、少し下がる
    const r = Math.hypot(hx, hz + 0.1)
    const angle = Math.atan2(hz + 0.1, hx)
    // 布の皺とへこみ。触れるほど近いときだけ計算する
    const crease = Math.abs(long(hx, (hy - 0.5) * 1.25, hz + 0.1) - 1.08) > 0.2 ? 0 : 0.035 * (noise(angle * 2.2 + 20, hy * 2.4) - 0.5) + 0.016 * (noise(angle * 6 + 20, hy * 7) - 0.5)
    const crown = Math.max(blob(hx, hy, hz, 0, 0.5, -0.1, 1.07, 0.84 + 0.05 * hx, 1.09) + crease, 0.5 - hy)
    put(crown - 0.012, hy < 0.64 ? 'band' : 'hat')
    const drop = 0.52 - (r - 1.02) * 0.5 + 0.035 * Math.sin(angle * 3 + 0.6) + 0.02 * Math.sin(angle * 7)
    const brim = Math.max(Math.abs(hy - drop) - 0.022, r - 1.4, 1 - r)
    put(brim * 0.85, 'hat')
    // 顎のゴム
    put(Math.abs(hz - 0.1) < 0.6 ? Math.max(Math.abs(skin - 0.012) - 0.01, Math.abs(hz - 0.24 - (hy + 0.7) * 0.05) - 0.014, hy + 0.3) : 9, 'collar')
  }
  if (y < -0.95) {
    const d = dress(x, y, z)
    // 前立ての重なりと、編み目の畝
    put(d + 0.006 * Math.sin(x * 60) * step(-1.6, -1.9, y) - 0.02 * step(0.1, 0.06, Math.abs(x + 0.02)), 'cardigan')
    // 丸襟
    const s = Math.abs(x)
    const flap = Math.max(d - 0.05, Math.hypot(s - 0.235, (y + 1.7 - LIFT) * 1.15, z - 0.12) - 0.27 - 0.06 * step(0.1, 0.35, s), 0.03 - s, -(z + 0.3))
    put(flap, 'collar')
    // ランドセルの肩ひも
    const web = Math.abs(s - 0.63 - (y + 1.7 - LIFT) * -0.05)
    put(Math.max(d - 0.085, web - 0.13, -(z + 0.35)), 'strap')
  }
  found.part = part
  return best
}

function normalAt(x: number, y: number, z: number): V3 {
  const e = 0.004
  const d = field(x, y, z)
  return unit([field(x + e, y, z) - d, field(x, y + e, z) - d, field(x, y, z + e) - d])
}

/** 顔の色。目・眉・唇・頬の赤みは、正面から見た位置で塗る */
function paintFace(x: number, y: number, z: number): { tone: V3; shine: number } {
  let tone: V3 = mix([0.7, 0.455, 0.33], [0.78, 0.53, 0.4], noise(x * 6 + 30, y * 6 + 30))
  const s = Math.abs(x)
  const side = x < 0 ? -1 : 1
  if (z < 0.25) return { tone, shine: 0.05 }
  tone = mix(tone, [0.76, 0.34, 0.25], 0.55 * Math.exp(-(((s - 0.43) / 0.2) ** 2) - ((y + 0.3) / 0.15) ** 2))
  tone = mix(tone, [0.84, 0.47, 0.36], 0.3 * Math.exp(-((x / 0.09) ** 2) - ((y + 0.25) / 0.07) ** 2))
  tone = mix(tone, [0.28, 0.12, 0.08], 0.75 * Math.exp(-(((s - 0.042) / 0.018) ** 2) - ((y + 0.297) / 0.011) ** 2))
  // 眉
  const arch = 0.185 - 0.35 * (s - 0.31) ** 2
  tone = mix(tone, [0.16, 0.1, 0.075], 0.6 * step(0.024, 0.006, Math.abs(y - arch)) * step(0.17, 0.23, s) * step(0.53, 0.45, s))
  // 目。笑って、下のまぶたが少し上がっている
  const [ex, ey] = [(s - 0.315) / 0.14, y + 0.03 + 0.05 * (s - 0.315)]
  const upper = 0.069 * Math.max(1 - Math.abs(ex + 0.06) ** 2.3, 0) - 0.006 * ex
  const lower = -0.037 * Math.max(1 - Math.abs(ex) ** 2.6, 0) - 0.006 * ex
  const inside = Math.abs(ex) < 1 ? step(-0.006, 0.006, Math.min(upper - ey, ey - lower)) : 0
  let shine = 0.08
  // 二重の線と、まぶたの影
  tone = mix(tone, [0.5, 0.29, 0.21], 0.55 * Math.exp(-(((ey - upper - 0.034) / 0.009) ** 2)) * step(1.05, 0.7, Math.abs(ex)))
  tone = mix(tone, [0.62, 0.38, 0.29], 0.35 * Math.exp(-(((ey - lower + 0.026) / 0.014) ** 2)) * step(1, 0.6, Math.abs(ex)))
  if (inside > 0) {
    // 瞳は、カメラを見る向き
    const gx = (s - 0.315) * side + 0.01
    const iris = Math.hypot(gx, ey - 0.012)
    let ball: V3 = mix([0.6, 0.56, 0.53], [0.45, 0.34, 0.3], step(0.6, 1, Math.abs(ex)))
    ball = mix(ball, [0.055, 0.03, 0.02], step(0.071, 0.06, iris))
    ball = mix(ball, [0.12, 0.06, 0.034], step(0.058, 0.04, iris) * step(0.03, -0.05, ey))
    ball = mix(ball, [0.012, 0.01, 0.01], step(0.034, 0.026, iris))
    ball = mix(ball, [0.2, 0.15, 0.13], 0.75 * step(0.036, 0, upper - ey))
    ball = mix(ball, [1.5, 1.5, 1.5], step(0.02, 0.011, Math.hypot(gx + 0.026, ey - 0.034)))
    tone = mix(tone, ball, inside)
    shine = 0.02
  }
  // まつげの生え際
  if (Math.abs(ex) < 1.12) {
    tone = mix(tone, [0.05, 0.03, 0.025], 0.92 * step(0.0145, 0.005, Math.abs(ey - upper - 0.004)) * step(1.12, 0.95, Math.abs(ex)))
    tone = mix(tone, [0.3, 0.17, 0.13], 0.5 * step(0.01, 0.002, Math.abs(ey - lower + 0.002)) * step(1, 0.5, Math.abs(ex)))
  }
  // 口。端の上がった、歯の少しのぞく笑顔
  const m = x / 0.18
  if (Math.abs(m) < 1.25) {
    const curve = -0.47 + 0.036 * m * m
    const open = 0.012 * Math.max(1 - m * m * 1.3, 0)
    const top = curve + 0.013 + open * 0.55 + 0.026 * Math.max(1 - Math.abs(m) ** 1.7, 0) - 0.01 * Math.exp(-((m / 0.16) ** 2))
    const bottom = curve - 0.006 - open - 0.043 * Math.max(1 - m * m, 0)
    const lips = step(-0.007, 0.005, Math.min(top - y, y - bottom)) * step(1.04, 0.86, Math.abs(m))
    tone = mix(tone, [0.72, 0.3, 0.27], 0.55 * lips)
    tone = mix(tone, [0.66, 0.6, 0.55], step(-0.004, 0.005, open - Math.abs(y - curve)))
    tone = mix(tone, [0.24, 0.07, 0.06], 0.85 * step(0.009, 0.002, Math.abs(y - curve + open)) * step(1.06, 0.9, Math.abs(m)))
    tone = mix(tone, [0.42, 0.18, 0.15], 0.6 * Math.exp(-(((Math.abs(m) - 1.05) / 0.07) ** 2) - ((y - curve) / 0.02) ** 2))
    if (lips > 0.5) shine = 0.25
  }
  return { tone, shine }
}

/** 影の落ち方。帽子のつばが、額と頬の上に影を作る */
function sunlight(x: number, y: number, z: number): number {
  let lit = 1
  for (let t = 0.05, i = 0; i < 22 && t < 2.4; i++) {
    const d = field(x + SUN[0] * t, y + SUN[1] * t, z + SUN[2] * t)
    lit = Math.min(lit, (7 * d) / t + 0.5)
    if (lit < 0.02) return 0
    t += Math.min(Math.max(d, 0.03), 0.3)
  }
  return step(0, 1, lit)
}

/** ピントの外れた背景。通学路の植え込みと、奥の明るい道 */
function backdrop(u: number, v: number): V3 {
  const leaf = noise(u * 5 + 3, v * 5) * 0.6 + noise(u * 11, v * 11 + 7) * 0.4
  let tone = mix([0.1, 0.17, 0.06], [0.36, 0.46, 0.18], leaf)
  tone = mix(tone, [0.72, 0.78, 0.74], step(0.55, 0.05, v + 0.22 * noise(u * 4, 2) - 0.1) * 0.75)
  tone = mix(tone, [0.52, 0.49, 0.44], step(0.72, 0.86, v))
  for (let i = 0; i < 16; i++) {
    const [bx, by, r] = [hash(i, 3), hash(i, 7) * 0.62, 0.028 + 0.03 * hash(i, 11)]
    tone = mix(tone, [0.86, 0.88, 0.6], 0.3 * step(r, r * 0.72, Math.hypot((u - bx) * 0.8, v - by)))
  }
  return tone
}

function shade(px: number, py: number, pz: number): V3 {
  const normal = normalAt(px, py, pz)
  field(px, py, pz)
  const { part } = found
  const [x, y, z] = toHead(px, py, pz)
  let [tone, shine, soft]: [V3, number, number] = [[0.5, 0.5, 0.5], 0.05, 0]
  let n = normal
  if (part === 'skin') {
    ;({ tone, shine } = paintFace(x, y, z))
    soft = 0.32
  } else if (part === 'hair') {
    // 毛の流れ。頭の周りの角度ごとに、明るさとつやを変える
    const a = Math.atan2(x, z + 0.1)
    const strand = noise(a * 42, y * 1.3) * 0.6 + noise(a * 110, y * 2) * 0.4
    tone = mix([0.008, 0.006, 0.006], [0.042, 0.027, 0.02], strand)
    n = unit([normal[0] + (strand - 0.5) * 0.5, normal[1], normal[2]])
    shine = 0.5 * strand
  } else if (part === 'hat' || part === 'band') {
    tone = mix([0.66, 0.42, 0.03], [0.78, 0.53, 0.05], noise(x * 5 + 30, y * 5))
    const seam = step(0.02, 0.006, Math.abs(Math.sin(Math.atan2(x, z + 0.1) * 3)) * 0.4)
    if (part === 'hat' && y > 0.64) tone = mix(tone, [0.6, 0.4, 0.03], seam * 0.6)
    if (part === 'band') tone = [0.68, 0.43, 0.03]
    if (part === 'band' && Math.abs(y - 0.63) < 0.012) tone = [0.5, 0.33, 0.03]
    soft = 0.2
  } else if (part === 'cardigan') {
    tone = mix([0.02, 0.032, 0.075], [0.036, 0.052, 0.11], noise(px * 40, py * 40))
    for (const by of [-1.86, -2.26]) if (Math.hypot(px + 0.02, py - by) < 0.045) tone = [0.62, 0.6, 0.55]
  } else if (part === 'collar') {
    tone = [0.62, 0.61, 0.6]
    soft = 0.15
  } else if (part === 'strap') {
    tone = [0.46, 0.022, 0.026]
    tone = mix(tone, [0.33, 0.016, 0.02], noise(px * 9, py * 9))
    const edge = Math.abs(Math.abs(Math.abs(px) - 0.63 - (py + 1.7 - LIFT) * -0.05) - 0.105)
    if (edge < 0.008) tone = [0.42, 0.09, 0.08]
    shine = 0.4
  }
  const lambert = dot(n, SUN)
  const direct = clamp01((lambert + soft) / (1 + soft)) * sunlight(px + normal[0] * 0.02, py + normal[1] * 0.02, pz + normal[2] * 0.02)
  // くぼみほど暗い
  let open = 1
  for (const h of [0.16, 0.42]) open -= Math.max(h * 0.9 - field(px + normal[0] * h, py + normal[1] * h, pz + normal[2] * h), 0) * 0.9
  open = clamp01(open)
  const sky = (0.5 + 0.5 * normal[1]) * 0.3 + 0.13
  const ground = (0.5 - 0.5 * normal[1]) * 0.16 + clamp01(normal[2]) * 0.12
  const view = unit([VIEW.eye[0] - px, VIEW.eye[1] - py, VIEW.eye[2] - pz])
  const half = unit([view[0] + SUN[0], view[1] + SUN[1], view[2] + SUN[2]])
  const gloss = shine * Math.max(dot(n, half), 0) ** 28 * direct * 1.2
  const light: V3 = [direct * 1.3 + (sky * 0.92 + ground * 1.05) * open, direct * 1.18 + (sky + ground * 0.92) * open, direct * 0.96 + (sky * 1.12 + ground * 0.72) * open]
  // 肌の影は、赤みを帯びる
  const warm = part === 'skin' ? 0.05 * (1 - direct) * open : 0
  return [tone[0] * light[0] + gloss + warm, tone[1] * light[1] + gloss + warm * 0.3, tone[2] * light[2] + gloss]
}

/** 1画素ずつ描いた、sRGB の絵。width × height × 4 */
export function renderChildPhoto(width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
  const forward = unit([VIEW.target[0] - VIEW.eye[0], VIEW.target[1] - VIEW.eye[1], VIEW.target[2] - VIEW.eye[2]])
  const right = unit(cross(forward, [0, 1, 0]))
  const up = cross(right, forward)
  const reach = Math.tan((VIEW.fov * Math.PI) / 360)
  const linear = new Float32Array(width * height * 3)
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const [sx, sy] = [((i + 0.5) / width - 0.5) * 2 * reach * (width / height), (0.5 - (j + 0.5) / height) * 2 * reach]
      const ray = unit([forward[0] + right[0] * sx + up[0] * sy, forward[1] + right[1] * sx + up[1] * sy, forward[2] + right[2] * sx + up[2] * sy])
      let t = 7.4
      let hit = false
      // 人の輪郭から離れた画素は、背景だけにする
      const [ax, ay] = [VIEW.eye[0] + ray[0] * 9.2, VIEW.eye[1] + ray[1] * 9.2]
      const near = Math.hypot(ax, ay - 0.15) < 1.62 || (ay < -1 && Math.abs(ax) < 1.6)
      for (let k = 0; near && k < 60 && t < 11; k++) {
        const d = field(VIEW.eye[0] + ray[0] * t, VIEW.eye[1] + ray[1] * t, VIEW.eye[2] + ray[2] * t)
        if (d < 0.003) {
          hit = true
          break
        }
        t += d * 0.8
      }
      const tone = hit ? shade(VIEW.eye[0] + ray[0] * t, VIEW.eye[1] + ray[1] * t, VIEW.eye[2] + ray[2] * t) : backdrop(i / width, j / height)
      linear.set(tone, (j * width + i) * 3)
    }
  }
  // 引き伸ばした写真らしく、ぼかして、粒と、隅の暗さを乗せる
  const soft = new Float32Array(linear.length)
  const kernel = [0.06, 0.24, 0.4, 0.24, 0.06]
  const blur = (from: Float32Array, to: Float32Array, dx: number, dy: number): void => {
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        for (let c = 0; c < 3; c++) {
          let sum = 0
          for (let k = -2; k <= 2; k++) sum += kernel[k + 2] * from[(Math.min(Math.max(j + dy * k, 0), height - 1) * width + Math.min(Math.max(i + dx * k, 0), width - 1)) * 3 + c]
          to[(j * width + i) * 3 + c] = sum
        }
      }
    }
  }
  blur(linear, soft, 1, 0)
  blur(soft, linear, 0, 1)
  const out = new Uint8ClampedArray(width * height * 4)
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const corner = 1 - 0.34 * Math.hypot((i / width - 0.5) * 1.1, j / height - 0.5) ** 2 * 2
      const grain = noise(i * 0.8, j * 0.8) - 0.5
      for (let c = 0; c < 3; c++) {
        const v = linear[(j * width + i) * 3 + c] * corner
        const toned = v < 0.55 ? v : 0.55 + 0.45 * (1 - Math.exp(-(v - 0.55) / 0.45))
        // 褪せた黒と、わずかな黄ばみ
        out[(j * width + i) * 4 + c] = 255 * (0.035 + 0.93 * clamp01(toned) ** (1 / 2.2)) + grain * 13 + (noise(i * 0.5 + c * 40, j * 0.5) - 0.5) * 9 + [4, 1, -7][c]
      }
      out[(j * width + i) * 4 + 3] = 255
    }
  }
  return out
}
