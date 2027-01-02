import {
  CanvasTexture,
  type ColorSpace,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three/webgpu'
import { bake } from '../core/profiler.ts'
import { QUALITY } from './broadcastConfig.ts'

export type Ctx = CanvasRenderingContext2D
export type Random = () => number

export function createRandom(seed: number): Random {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function createContext(width: number, height = width): Ctx {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('テクスチャ用の 2D Canvas を初期化できませんでした')
  return ctx
}

/** 大きすぎる絵を、GPU へ送る前に縮める */
function shrink(ctx: Ctx): Ctx {
  const { canvas } = ctx
  const ratio = QUALITY.pictureSize / Math.max(canvas.width, canvas.height)
  if (ratio >= 1) return ctx
  const smaller = createContext(Math.round(canvas.width * ratio), Math.max(1, Math.round(canvas.height * ratio)))
  smaller.imageSmoothingQuality = 'high'
  smaller.drawImage(canvas, 0, 0, smaller.canvas.width, smaller.canvas.height)
  canvas.width = 0
  canvas.height = 0
  return smaller
}

export function toTexture(full: Ctx, colorSpace: ColorSpace): CanvasTexture {
  const ctx = shrink(full)
  const texture = new CanvasTexture(ctx.canvas)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.colorSpace = colorSpace
  texture.anisotropy = QUALITY.anisotropy
  // GPU へ送り終えた元の絵は使わないため、メモリを空ける。描き直す絵や、clone() で使い回す絵には使えない
  texture.onUpdate = () => {
    ctx.canvas.width = 0
    ctx.canvas.height = 0
  }
  return texture
}

/** 継ぎ目なく並ぶフラクタルノイズ（0〜1）。 */
function createNoise(size: number, period: number, octaves: number, seed: number): Float32Array {
  const random = createRandom(seed)
  const field = new Float32Array(size * size)
  let amplitude = 0.5
  let total = 0
  for (let octave = 0; octave < octaves; octave++) {
    const p = period << octave
    if (p > size) break
    const lattice = Float32Array.from({ length: p * p }, random)
    const cell = size / p
    for (let y = 0; y < size; y++) {
      const gy = y / cell
      const y0 = Math.floor(gy)
      const fy = gy - y0
      const sy = fy * fy * (3 - 2 * fy)
      const row0 = y0 * p
      const row1 = ((y0 + 1) % p) * p
      for (let x = 0; x < size; x++) {
        const gx = x / cell
        const x0 = Math.floor(gx)
        const fx = gx - x0
        const sx = fx * fx * (3 - 2 * fx)
        const x1 = (x0 + 1) % p
        const top = lattice[row0 + x0] * (1 - sx) + lattice[row0 + x1] * sx
        const bottom = lattice[row1 + x0] * (1 - sx) + lattice[row1 + x1] * sx
        field[y * size + x] += (top * (1 - sy) + bottom * sy) * amplitude
      }
    }
    total += amplitude
    amplitude *= 0.55
  }
  for (let i = 0; i < field.length; i++) field[i] /= total
  return field
}

export interface Surface {
  map: Texture
  normalMap: Texture
  roughnessMap: Texture
  /** 隙間の陰。写真の質感だけが持ち、roughnessMap と同じ絵の別の成分を使う */
  aoMap?: Texture
}

interface SurfaceOptions {
  seed: number
  /** 色を塗る。座標は 0〜size */
  color: (ctx: Ctx, size: number, random: Random) => void
  /** 高さを塗る。灰色 128 が基準面で、明るいほど高い */
  height?: (ctx: Ctx, size: number, random: Random) => void
  /** 大きなムラ・細かい粒の強さ */
  mottling?: number
  grain?: number
  /** ノイズによる凹凸と、法線全体の強さ */
  bump?: number
  normalStrength?: number
  roughness: number
  roughnessVariation?: number
  size?: number
}

const sharedNoise = new Map<number, { coarse: Float32Array; fine: Float32Array }>()

/** 大きなムラと細かい粒のノイズ（size×size、0〜1）。素材どうしで使い回す。 */
export function getNoise(size: number): { coarse: Float32Array; fine: Float32Array } {
  const made = sharedNoise.get(size)
  if (made) return made
  const noise = bake('共有ノイズ', () => ({ coarse: createNoise(size, 4, 6, 11), fine: createNoise(size, 64, 4, 23) }))
  sharedNoise.set(size, noise)
  return noise
}

/** 塗った色と高さから Albedo / Normal / Roughness の3枚を焼き込む。 */
export function createSurface(options: SurfaceOptions): Surface {
  return bake('質感（createSurface）', () => paintSurface(options))
}

function paintSurface(options: SurfaceOptions): Surface {
  const {
    seed,
    mottling = 0.25,
    grain = 0.12,
    bump = 0.1,
    normalStrength = 3,
    roughness,
    roughnessVariation = 0.15,
    size = QUALITY.textureSize,
  } = options
  const random = createRandom(seed)
  const color = createContext(size)
  options.color(color, size, random)
  const height = createContext(size)
  height.fillStyle = '#808080'
  height.fillRect(0, 0, size, size)
  options.height?.(height, size, random)

  const { coarse, fine } = getNoise(size)
  const count = size * size
  const offset = Math.floor(random() * count)
  const colorImage = color.getImageData(0, 0, size, size)
  const heightImage = height.getImageData(0, 0, size, size)
  const heights = new Float32Array(count)
  const roughImage = new ImageData(size, size)
  for (let i = 0; i < count; i++) {
    // 行単位でずらし、共有ノイズを素材ごとに違う見た目にする
    const n = (i + offset) % count
    const c = coarse[n] - 0.5
    const f = fine[n] - 0.5
    const h = heightImage.data[i * 4] / 255
    heights[i] = h + f * bump + c * bump
    const shade = 1 + c * 2 * mottling + f * 2 * grain + (random() - 0.5) * grain
    for (let k = 0; k < 3; k++) colorImage.data[i * 4 + k] *= shade
    const r = (roughness + c * 2 * roughnessVariation + (0.5 - h) * 0.2) * 255
    roughImage.data[i * 4] = 255
    roughImage.data[i * 4 + 1] = r
    roughImage.data[i * 4 + 3] = 255
  }
  color.putImageData(colorImage, 0, 0)

  const normalImage = new ImageData(size, size)
  const scale = (normalStrength * size) / 1024
  for (let y = 0; y < size; y++) {
    const up = ((y + size - 1) % size) * size
    const down = ((y + 1) % size) * size
    for (let x = 0; x < size; x++) {
      const dx = (heights[y * size + ((x + size - 1) % size)] - heights[y * size + ((x + 1) % size)]) * scale
      const dy = (heights[down + x] - heights[up + x]) * scale
      const inverse = 1 / Math.hypot(dx, dy, 1)
      const i = (y * size + x) * 4
      normalImage.data[i] = (dx * inverse * 0.5 + 0.5) * 255
      normalImage.data[i + 1] = (dy * inverse * 0.5 + 0.5) * 255
      normalImage.data[i + 2] = (inverse * 0.5 + 0.5) * 255
      normalImage.data[i + 3] = 255
    }
  }
  const normal = createContext(size)
  normal.putImageData(normalImage, 0, 0)
  const rough = createContext(size)
  rough.putImageData(roughImage, 0, 0)
  return {
    map: toTexture(color, SRGBColorSpace),
    normalMap: toTexture(normal, NoColorSpace),
    roughnessMap: toTexture(rough, NoColorSpace),
  }
}

/** 看板・提灯・発光面など、色だけの一枚絵。 */
export function createPicture(
  width: number,
  height: number,
  seed: number,
  paint: (ctx: Ctx, width: number, height: number, random: Random) => void,
): Texture {
  const ctx = createContext(width, height)
  bake('一枚絵（createPicture）', () => paint(ctx, width, height, createRandom(seed)))
  return toTexture(ctx, SRGBColorSpace)
}

/** 右手が触れた所（px）。指は節ごとの肉球で、間は軽くしか触れない */
const HAND = {
  fingers: [
    { from: [166, 268], to: [92, 104], width: 44 },
    { from: [222, 240], to: [194, 44], width: 48 },
    { from: [282, 240], to: [304, 38], width: 48 },
    { from: [338, 266], to: [402, 98], width: 40 },
    { from: [140, 384], to: [40, 268], width: 54 },
  ],
  /** 肉球の始まり・終わり（付け根から先への割合）と太さ */
  pads: [[0.1, 0.27, 0.88], [0.45, 0.61, 0.95], [0.82, 0.98, 1.06]],
  /** 掌: 中心・半径・傾き。指の付け根・親指の丘・小指側の丘・手首側 */
  palm: [[196, 296, 50, 36, -0.3], [256, 284, 62, 36, 0], [316, 300, 48, 38, 0.3], [184, 376, 62, 84, 0.5], [312, 378, 54, 86, -0.18], [252, 436, 86, 32, 0.02]],
} as const

/** 濡れた右手の黒い手形。背景は透明で、上 6 割が手、下が垂れた滴。押された縁に液が溜まり、照りが乗る。 */
export function createHandprint(): Texture {
  return createPicture(512, 768, 404, (ctx, w, h, random) => {
    const { fingers, pads, palm } = HAND
    const capsules = fingers.flatMap(({ from, to, width }) => {
      const at = (t: number): [number, number] => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]
      return [
        ...pads.map(([start, end, scale]) => ({ a: at(start), b: at(end), radius: (width * scale) / 2, light: 1 })),
        { a: at(0), b: at(1), radius: width * 0.36, light: 0.42 },
      ]
    })
    // 皺は液が付かずに抜ける
    const creases = createContext(w, h)
    creases.fillStyle = '#000'
    creases.fillRect(0, 0, w, h)
    creases.strokeStyle = '#fff'
    creases.lineCap = 'round'
    for (const [x0, y0, cx, cy, x1, y1, width] of [
      [150, 344, 240, 296, 362, 330, 5], [160, 356, 262, 352, 336, 420, 5], [222, 306, 168, 384, 232, 462, 6],
      [262, 330, 300, 352, 352, 352, 2.5], [206, 330, 232, 380, 236, 410, 2.5], [286, 392, 312, 410, 350, 404, 2],
    ] as const) {
      creases.lineWidth = width
      creases.beginPath()
      creases.moveTo(x0, y0)
      creases.quadraticCurveTo(cx, cy, x1, y1)
      creases.stroke()
    }
    const folded = creases.getImageData(0, 0, w, h).data
    const { coarse, fine } = getNoise(512)
    const image = ctx.createImageData(w, h)
    for (let y = 0; y < 500; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        // 縁までの深さ（px）。強く触れた所と、軽く触れた所を分けて求める
        let [firm, faint] = [-99, -99]
        for (const { a, b, radius, light } of capsules) {
          const [dx, dy, px, py] = [b[0] - a[0], b[1] - a[1], x - a[0], y - a[1]]
          const t = Math.min(Math.max((px * dx + py * dy) / (dx * dx + dy * dy), 0), 1)
          const depth = radius - Math.hypot(px - dx * t, py - dy * t)
          if (light === 1) firm = Math.max(firm, depth)
          else faint = Math.max(faint, depth)
        }
        for (const [cx, cy, rx, ry, angle] of palm) {
          const [dx, dy] = [x - cx, y - cy]
          const [u, v] = [dx * Math.cos(angle) + dy * Math.sin(angle), dy * Math.cos(angle) - dx * Math.sin(angle)]
          firm = Math.max(firm, (1 - Math.hypot(u / rx, v / ry)) * Math.min(rx, ry))
        }
        const heart = (1 - Math.hypot((x - 252) / 104, (y - 362) / 104)) * 104
        faint = Math.max(faint, heart)
        const broad = coarse[((y * 2) % 512) * 512 + ((x * 2) % 512)] - 0.5
        const grit = fine[(y % 512) * 512 + x] - 0.5
        const wobble = broad * 18 + grit * 7
        const [deep, light] = [firm + wobble, faint + wobble * 1.4]
        const inside = Math.min(Math.max(deep / 2.5, 0), 1)
        // 押し出された液が、縁に筋になって溜まる。中ほどは薄く、皮膚の筋が残る
        const edge = Math.exp(-(((deep - 5) / 4.5) ** 2))
        const ridges = 0.5 + 0.5 * Math.sin(firm * 1.45 + broad * 16)
        const dry = Math.min(Math.max((broad * 1.4 + grit * 1.6 - 0.1) * 5, 0), 1)
        const film = Math.max(0.93 - ridges * 0.1 - dry * 0.45, 0.3)
        const pressed = inside * Math.min(film + edge * 0.3, 1)
        const brushed = Math.min(Math.max(light / 9, 0), 1) * Math.min(Math.max(0.66 + broad * 1.4 + grit * 1.3, 0.2), 0.88)
        image.data[i * 4 + 3] = Math.max(pressed, brushed) * (1 - (folded[i * 4] / 255) * 0.5) * 250
      }
    }
    ctx.putImageData(image, 0, 0)

    // 滴: 細い筋を残して垂れ、先に玉ができる
    const drips: [number, number, number][] = fingers.map(({ to }) => [to[0] + (random() - 0.5) * 14, to[1] + 22, 4 + random() * 4])
    for (let i = 0; i < 10; i++) drips.push([162 + random() * 184, 436 + random() * 24, 3 + random() ** 2 * 8])
    ctx.lineCap = 'round'
    for (const [x, y, width] of drips) {
      const end = Math.min(y + 150 + random() * 340, h - 22)
      const sway = (random() - 0.5) * 18
      const pathX = (t: number): number => x + sway * Math.sin(t * Math.PI * 1.6) + Math.sin(t * 23 + x) * 1.1
      for (let t = 0; t < 1; t += 0.012) {
        // 流れた後は薄く残り、途中で細くなる
        const thick = width * (0.55 + 0.45 * (1 - t) ** 2 + 0.16 * Math.sin(t * 17 + x))
        ctx.strokeStyle = `rgba(0, 0, 0, ${0.62 + 0.3 * t})`
        ctx.lineWidth = thick
        ctx.beginPath()
        ctx.moveTo(pathX(t), y + (end - y) * t)
        ctx.lineTo(pathX(t + 0.012), y + (end - y) * (t + 0.012))
        ctx.stroke()
      }
      ctx.fillStyle = 'rgba(0, 0, 0, 0.97)'
      ctx.beginPath()
      ctx.ellipse(pathX(1), end, width * 0.82 + 1, width * 1.45 + 2, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    // 液の厚みを高さと見なし、左上の光を受ける縁に照りを付ける
    const wet = ctx.getImageData(0, 0, w, h)
    const thickness = Float32Array.from({ length: w * h }, (_, i) => wet.data[i * 4 + 3] / 255)
    const level = (x: number, y: number): number => thickness[Math.min(Math.max(y, 0), h - 1) * w + Math.min(Math.max(x, 0), w - 1)]
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        if (thickness[i] === 0) continue
        const slope = level(x + 3, y + 3) + level(x + 2, y + 4) - level(x - 3, y - 3) - level(x - 2, y - 4)
        const shine = Math.min(Math.max(slope * 0.5, 0), 1) ** 1.8
        const back = Math.min(Math.max(-slope * 0.4, 0), 1) ** 2
        wet.data[i * 4] = 9 + shine * 128 + back * 40
        wet.data[i * 4 + 1] = 6 + shine * 138 + back * 42
        wet.data[i * 4 + 2] = 7 + shine * 154 + back * 50
      }
    }
    ctx.putImageData(wet, 0, 0)
  })
}

const fill = (ctx: Ctx, size: number, style: string): void => {
  ctx.fillStyle = style
  ctx.fillRect(0, 0, size, size)
}

/** 端をまたぐ物を反対側にも描き、並べたときの継ぎ目をなくす。reach は中心から端までの長さ。 */
function wrapped(size: number, x: number, y: number, reach: number, draw: (x: number, y: number) => void): void {
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) {
      const [px, py] = [x + dx, y + dy]
      if (px + reach > 0 && px - reach < size && py + reach > 0 && py - reach < size) draw(px, py)
    }
  }
}

/** 先へ行くほど細くなるひび。 */
function strokeCrack(ctx: Ctx, size: number, random: Random, width: number): void {
  let x = random() * size
  let y = random() * size
  let angle = random() * Math.PI * 2
  const points: [number, number][] = [[0, 0]]
  const steps = 14 + Math.floor(random() * 22)
  const [startX, startY] = [x, y]
  for (let i = 0; i < steps; i++) {
    angle += (random() - 0.5) * 1.3
    x += Math.cos(angle) * size * 0.018
    y += Math.sin(angle) * size * 0.018
    points.push([x - startX, y - startY])
  }
  wrapped(size, startX, startY, size * 0.6, (px, py) => {
    for (let i = 0; i < steps; i++) {
      ctx.lineWidth = width * (1 - (i / steps) * 0.75)
      ctx.beginPath()
      ctx.moveTo(px + points[i][0], py + points[i][1])
      ctx.lineTo(px + points[i + 1][0], py + points[i + 1][1])
      ctx.stroke()
    }
  })
}

/** 縁のぼけた染み。rgb は "r, g, b"、radius は 1枚の幅に対する大きさ。 */
function paintStains(ctx: Ctx, size: number, random: Random, count: number, rgb: string, alpha: number, radius: readonly [number, number]): void {
  for (let i = 0; i < count; i++) {
    const r = size * (radius[0] + random() * (radius[1] - radius[0]))
    const strength = alpha * (0.3 + random() * 0.7)
    wrapped(size, random() * size, random() * size, r, (x, y) => {
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
      gradient.addColorStop(0, `rgba(${rgb}, ${strength})`)
      gradient.addColorStop(0.55, `rgba(${rgb}, ${strength * 0.45})`)
      gradient.addColorStop(1, `rgba(${rgb}, 0)`)
      ctx.fillStyle = gradient
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    })
  }
}

/** 縁のぼけた1本の雨だれ。(x, y) から下へ、だんだん薄くなる。 */
function streak(ctx: Ctx, size: number, x: number, y: number, width: number, length: number, rgb: string, alpha: number): void {
  for (const top of [y, y - size]) {
    if (top + length < 0) continue
    const gradient = ctx.createLinearGradient(0, top, 0, top + length)
    gradient.addColorStop(0, `rgba(${rgb}, 0)`)
    gradient.addColorStop(0.06, `rgba(${rgb}, ${alpha / 3})`)
    gradient.addColorStop(0.4, `rgba(${rgb}, ${alpha / 5})`)
    gradient.addColorStop(1, `rgba(${rgb}, 0)`)
    ctx.fillStyle = gradient
    for (const k of [1, 0.6, 0.25]) ctx.fillRect(x - (width * k) / 2, top, width * k, length)
  }
}

/** 壁を伝った雨の跡。高さも幅もばらばらの、細く薄い筋にする。 */
function paintStreaks(ctx: Ctx, size: number, random: Random, alpha: number, count = 70): void {
  for (let i = 0; i < count; i++) {
    const width = 2 + random() ** 3 * size * 0.03
    const length = size * (0.08 + random() ** 2 * 0.6)
    streak(ctx, size, random() * size, random() * size, width, length, '22, 23, 20', alpha * (0.2 + random() * 0.8))
  }
}

/** 細かい粒。tone は明るさの範囲（0〜255）、span は粒の大きさの範囲（px）。 */
function paintGrains(ctx: Ctx, size: number, random: Random, count: number, tone: readonly [number, number], alpha: number, span: readonly [number, number]): void {
  for (let i = 0; i < count; i++) {
    const v = Math.round(tone[0] + random() * (tone[1] - tone[0]))
    ctx.fillStyle = `rgba(${v}, ${v}, ${v}, ${alpha})`
    const s = span[0] + random() * (span[1] - span[0])
    ctx.fillRect(random() * size, random() * size, s, s)
  }
}

/** 縦に流れる短い毛や繊維。tone は明るさの範囲、span は長さの範囲（px）。 */
function paintFibers(ctx: Ctx, size: number, random: Random, count: number, tone: readonly [number, number], alpha: number, span: readonly [number, number], sway: number): void {
  ctx.lineCap = 'round'
  for (let i = 0; i < count; i++) {
    const v = Math.round(tone[0] + random() * (tone[1] - tone[0]))
    ctx.strokeStyle = `rgba(${v}, ${v}, ${v}, ${alpha})`
    ctx.lineWidth = 0.7 + random() * 1.3
    const length = span[0] + random() * (span[1] - span[0])
    const [bend, lean] = [(random() - 0.5) * sway, (random() - 0.5) * sway]
    wrapped(size, random() * size, random() * size, length, (x, y) => {
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.quadraticCurveTo(x + bend, y + length / 2, x + lean, y + length)
      ctx.stroke()
    })
  }
}

/** 布地。織り目は映る大きさでは見えないため、糸の太さのムラだけを縦横に重ねる。 */
function paintThreads(ctx: Ctx, size: number, random: Random, base: number, contrast: number): void {
  fill(ctx, size, `rgb(${base}, ${base}, ${base})`)
  for (let i = 0; i < size; i += 2) {
    for (const across of [true, false]) {
      const v = random() < 0.5 ? 255 : 0
      ctx.fillStyle = `rgba(${v}, ${v}, ${v}, ${random() ** 2 * contrast})`
      // 糸は途中で太さが変わる
      const [from, length] = [random() * size, size * (0.04 + random() * 0.26)]
      for (const start of [from, from - size]) {
        if (across) ctx.fillRect(start, i, length, 2)
        else ctx.fillRect(i, start, 2, length)
      }
    }
  }
}

/** 布や膜の、縁のぼけた皺を高さに描く。 */
function paintCreases(ctx: Ctx, size: number, random: Random, count: number, alpha: number): void {
  ctx.lineCap = 'round'
  for (let i = 0; i < count; i++) {
    const v = random() < 0.5 ? 255 : 0
    const length = size * (0.15 + random() * 0.35)
    const [angle, bend] = [random() * Math.PI, (random() - 0.5) * size * 0.12]
    const width = 6 + random() * 20
    const [dx, dy] = [Math.cos(angle) * length, Math.sin(angle) * length]
    wrapped(size, random() * size, random() * size, length, (x, y) => {
      for (const k of [1, 0.7, 0.45, 0.2]) {
        ctx.strokeStyle = `rgba(${v}, ${v}, ${v}, ${alpha / 4})`
        ctx.lineWidth = width * k
        ctx.beginPath()
        ctx.moveTo(x - dx / 2, y - dy / 2)
        ctx.quadraticCurveTo(x + bend, y - bend, x + dx / 2, y + dy / 2)
        ctx.stroke()
      }
    })
  }
}

/** 半分ずつずらして積んだ段を描く。端で切れる段は、左右で同じ番号になる。 */
function eachBlock(size: number, rows: number, columns: number, draw: (x: number, y: number, w: number, h: number, index: number) => void): void {
  const [w, h] = [size / columns, size / rows]
  for (let row = 0; row < rows; row++) {
    for (let col = row % 2 ? -1 : 0; col < columns; col++) {
      draw((col + (row % 2) / 2) * w, row * h, w, h, row * columns + ((col + columns) % columns))
    }
  }
}

const cracks = (seed: number, style: string, width: number, count = 11) => (ctx: Ctx, size: number): void => {
  const random = createRandom(seed)
  ctx.strokeStyle = style
  ctx.lineCap = 'round'
  for (let i = 0; i < count; i++) strokeCrack(ctx, size, random, width * (0.5 + random()))
}

/** 打ち放しの壁の、型枠の継ぎ目と、締め付け金具の跡（1枚に縦横2枚の型枠）。 */
const FORMWORK = { panels: 2, holes: [0.22, 0.78], radius: 0.007 } as const

function eachFormworkHole(size: number, draw: (x: number, y: number) => void): void {
  const { panels, holes } = FORMWORK
  const places = Array.from({ length: panels }, (_, i) => holes.map((hole) => ((i + hole) * size) / panels)).flat()
  for (const y of places) for (const x of places) draw(x, y)
}

/** 重なり合う砕石を、下の物から順に渡す。level は積み重なりの高さ、tone は石ごとの色の差（いずれも 0〜1）。 */
function eachStone(size: number, draw: (path: Path2D, level: number, tone: number) => void): void {
  const random = createRandom(31)
  const count = 1500
  for (let i = 0; i < count; i++) {
    const r = size * (0.012 + random() * 0.014)
    const tone = random()
    const corners = Array.from({ length: 6 }, (_, k): [number, number] => {
      const [a, reach] = [((k + random() * 0.7) / 6) * Math.PI * 2, r * (0.7 + random() * 0.45)]
      return [Math.cos(a) * reach, Math.sin(a) * reach]
    })
    wrapped(size, random() * size, random() * size, r * 1.2, (x, y) => {
      const path = new Path2D()
      for (const [dx, dy] of corners) path.lineTo(x + dx, y + dy)
      path.closePath()
      draw(path, i / count, tone)
    })
  }
}

/** 点字ブロックの突起（1枚に 5 x 5）。 */
function eachStud(size: number, draw: (path: Path2D) => void): void {
  for (let i = 0; i < 25; i++) {
    const path = new Path2D()
    path.arc(((i % 5) + 0.5) * (size / 5), (Math.floor(i / 5) + 0.5) * (size / 5), size * 0.062, 0, Math.PI * 2)
    draw(path)
  }
}

/** 縦に長い樹皮の片を渡す。上下左右の端は、反対側とつながる。 */
function eachBarkPlate(size: number, draw: (path: Path2D, tone: number) => void): void {
  const random = createRandom(32)
  const columns = 21
  const width = size / columns
  for (let column = 0; column < columns; column++) {
    let y = random() * size
    const end = y + size
    while (y < end) {
      const length = Math.min(size * (0.16 + random() * 0.4), end - y)
      const edge = Array.from({ length: 14 }, () => (random() - 0.5) * width * 0.5)
      const [half, tone] = [width * (0.4 + random() * 0.16), random()]
      wrapped(size, (column + 0.5) * width, y + length / 2, Math.max(length, width), (px, py) => {
        const path = new Path2D()
        for (let k = 0; k < 14; k++) {
          const down = k < 7
          const t = (down ? k : 13 - k) / 6
          const taper = Math.min(1, Math.sin(Math.PI * (0.03 + t * 0.94)) * 2.6)
          path.lineTo(px + (down ? 1 : -1) * half * taper + edge[k] * 0.6, py + (t - 0.5) * length * 0.96)
        }
        path.closePath()
        draw(path, tone)
      })
      y += length
    }
  }
}

export const SURFACES = {
  asphalt: () =>
    createSurface({
      seed: 1,
      color(ctx, size, random) {
        fill(ctx, size, '#4b4c4e')
        for (let i = 0; i < 26000; i++) {
          const v = 40 + random() * 100
          ctx.fillStyle = `rgba(${v}, ${v}, ${v * 0.97}, 0.55)`
          const s = 1 + random() * 3
          ctx.fillRect(random() * size, random() * size, s, s)
        }
        // 油の染みと、擦れて白けた所
        paintStains(ctx, size, random, 9, '18, 18, 20', 0.4, [0.02, 0.09])
        paintStains(ctx, size, random, 7, '150, 150, 148', 0.14, [0.08, 0.2])
        cracks(5, 'rgba(12, 12, 13, 0.9)', 3)(ctx, size)
      },
      height(ctx, size, random) {
        for (let i = 0; i < 26000; i++) {
          const v = 90 + random() * 90
          ctx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.6)`
          const s = 1 + random() * 3
          ctx.fillRect(random() * size, random() * size, s, s)
        }
        cracks(5, '#101010', 4)(ctx, size)
      },
      bump: 0.25,
      normalStrength: 2.4,
      roughness: 0.86,
    }),

  /** ブロック塀（1枚で 8段 x 4列） */
  blockWall: () =>
    createSurface({
      seed: 2,
      color(ctx, size, random) {
        fill(ctx, size, '#63625d')
        const tones = Array.from({ length: 32 }, () => 118 + random() * 26)
        eachBlock(size, 8, 4, (x, y, w, h, index) => {
          const v = tones[index]
          ctx.fillStyle = `rgb(${v}, ${v * 0.985}, ${v * 0.945})`
          ctx.fillRect(x + 3, y + 3, w - 6, h - 6)
          ctx.fillStyle = 'rgba(255, 252, 240, 0.1)'
          ctx.fillRect(x + 3, y + 3, w - 6, 3)
          ctx.fillStyle = 'rgba(0, 0, 0, 0.22)'
          ctx.fillRect(x + 3, y + h - 7, w - 6, 4)
        })
        // 骨材の穴と、目地から染み出した白い粉、目地に付いた苔
        paintGrains(ctx, size, random, 9000, [30, 70], 0.35, [1, 3])
        paintGrains(ctx, size, random, 6000, [170, 215], 0.22, [1, 2.5])
        for (let i = 0; i < 16; i++) {
          const y = (Math.floor(random() * 8) * size) / 8
          streak(ctx, size, random() * size, y, 6 + random() * 26, size * (0.03 + random() * 0.09), '205, 203, 196', 0.4 * random())
        }
        for (let i = 0; i < 26; i++) {
          const y = (Math.floor(random() * 8) * size) / 8
          const r = 8 + random() * 34
          wrapped(size, random() * size, y, r, (px, py) => {
            const moss = ctx.createRadialGradient(px, py, 0, px, py, r)
            moss.addColorStop(0, 'rgba(48, 56, 34, 0.5)')
            moss.addColorStop(1, 'rgba(48, 56, 34, 0)')
            ctx.fillStyle = moss
            ctx.fillRect(px - r, py - r * 0.4, r * 2, r * 0.8)
          })
        }
        paintStreaks(ctx, size, random, 0.5)
      },
      height(ctx, size, random) {
        fill(ctx, size, '#3c3c3c')
        const levels = Array.from({ length: 32 }, () => 136 + random() * 16)
        eachBlock(size, 8, 4, (x, y, w, h, index) => {
          for (const [inset, drop] of [[3, 48], [5, 20], [8, 0]] as const) {
            const v = levels[index] - drop
            ctx.fillStyle = `rgb(${v}, ${v}, ${v})`
            ctx.fillRect(x + inset, y + inset, w - inset * 2, h - inset * 2)
          }
        })
        paintGrains(ctx, size, random, 9000, [40, 90], 0.35, [1, 3])
      },
      mottling: 0.22,
      bump: 0.16,
      roughness: 0.92,
    }),

  /** 古いれんがの壁（1枚で 14段 x 5列。1.1m 四方） */
  brick: () =>
    createSurface({
      seed: 41,
      color(ctx, size, random) {
        fill(ctx, size, '#6d675c')
        const tones = Array.from({ length: 70 }, (): [number, number, number] => {
          const v = 0.72 + random() * 0.42
          return random() < 0.16 ? [74 * v, 54 * v, 50 * v] : [128 * v, 72 * v, 54 * v]
        })
        eachBlock(size, 14, 5, (x, y, w, h, index) => {
          const [r, g, b] = tones[index]
          ctx.fillStyle = `rgb(${r}, ${g}, ${b})`
          ctx.fillRect(x + 5, y + 5, w - 10, h - 10)
          ctx.fillStyle = 'rgba(0, 0, 0, 0.2)'
          ctx.fillRect(x + 5, y + h - 11, w - 10, 6)
        })
        paintGrains(ctx, size, random, 9000, [30, 70], 0.3, [1, 3.5])
        paintGrains(ctx, size, random, 5000, [160, 205], 0.16, [1, 3])
        // 目地から染み出した白い粉と、湿った所の黒ずみ・苔
        for (let i = 0; i < 22; i++) {
          const y = (Math.floor(random() * 14) * size) / 14
          streak(ctx, size, random() * size, y, 5 + random() * 20, size * (0.04 + random() * 0.14), '206, 202, 190', 0.42 * random())
        }
        paintStains(ctx, size, random, 12, '22, 22, 20', 0.3, [0.05, 0.16])
        paintStains(ctx, size, random, 10, '58, 68, 38', 0.3, [0.04, 0.11])
        paintStreaks(ctx, size, random, 0.5)
      },
      height(ctx, size, random) {
        fill(ctx, size, '#343434')
        const levels = Array.from({ length: 70 }, () => 128 + random() * 34)
        eachBlock(size, 14, 5, (x, y, w, h, index) => {
          for (const [inset, drop] of [[4, 44], [6, 18], [9, 0]] as const) {
            const v = levels[index] - drop
            ctx.fillStyle = `rgb(${v}, ${v}, ${v})`
            ctx.fillRect(x + inset, y + inset, w - inset * 2, h - inset * 2)
          }
        })
        paintGrains(ctx, size, random, 11000, [40, 96], 0.34, [1, 4])
      },
      mottling: 0.2,
      bump: 0.18,
      roughness: 0.88,
    }),

  /** 歩道や広場の平板（1枚で 8 x 8） */
  paving: () =>
    createSurface({
      seed: 14,
      color(ctx, size, random) {
        fill(ctx, size, '#55534d')
        const s = size / 8
        for (let i = 0; i < 64; i++) {
          const [x, y, v] = [(i % 8) * s, Math.floor(i / 8) * s, 116 + random() * 22]
          ctx.fillStyle = `rgb(${v}, ${v * 0.985}, ${v * 0.95})`
          ctx.fillRect(x + 2, y + 2, s - 4, s - 4)
        }
        paintGrains(ctx, size, random, 16000, [60, 190], 0.2, [1, 3])
        paintStains(ctx, size, random, 16, '40, 39, 35', 0.3, [0.03, 0.12])
        paintStains(ctx, size, random, 26, '34, 33, 31', 0.6, [0.003, 0.008])
      },
      height(ctx, size, random) {
        fill(ctx, size, '#484848')
        const s = size / 8
        for (let i = 0; i < 64; i++) {
          const [x, y, v] = [(i % 8) * s, Math.floor(i / 8) * s, 132 + random() * 16]
          for (const [inset, drop] of [[2, 36], [4, 12], [6, 0]] as const) {
            ctx.fillStyle = `rgb(${v - drop}, ${v - drop}, ${v - drop})`
            ctx.fillRect(x + inset, y + inset, s - inset * 2, s - inset * 2)
          }
        }
      },
      mottling: 0.18,
      bump: 0.14,
      roughness: 0.9,
    }),

  /** 床・縁石・橋などのコンクリート。向きのある汚れは付けない */
  concrete: () =>
    createSurface({
      seed: 3,
      color(ctx, size, random) {
        fill(ctx, size, '#8a8984')
        paintStains(ctx, size, random, 12, '196, 194, 186', 0.16, [0.06, 0.2])
        paintStains(ctx, size, random, 16, '46, 45, 41', 0.24, [0.04, 0.16])
        paintGrains(ctx, size, random, 12000, [70, 190], 0.14, [1, 3])
        cracks(9, 'rgba(40, 40, 38, 0.5)', 1.4, 6)(ctx, size)
        for (let i = 0; i < 700; i++) {
          ctx.fillStyle = `rgba(40, 40, 38, ${random() * 0.5})`
          ctx.beginPath()
          ctx.arc(random() * size, random() * size, random() ** 2 * 3, 0, Math.PI * 2)
          ctx.fill()
        }
      },
      height: cracks(9, '#383838', 1.8, 6),
      mottling: 0.26,
      bump: 0.22,
      roughness: 0.88,
    }),

  /** 雨ざらしの、打ち放しの外壁 */
  weathered: () =>
    createSurface({
      seed: 15,
      color(ctx, size, random) {
        fill(ctx, size, '#8c8b86')
        const { panels, radius } = FORMWORK
        const s = size / panels
        for (let i = 0; i < panels * panels; i++) {
          const v = random() < 0.5 ? 255 : 0
          ctx.fillStyle = `rgba(${v}, ${v}, ${v}, ${random() * 0.07})`
          ctx.fillRect((i % panels) * s, Math.floor(i / panels) * s, s, s)
        }
        paintStains(ctx, size, random, 14, '44, 44, 40', 0.22, [0.05, 0.18])
        paintGrains(ctx, size, random, 9000, [60, 190], 0.14, [1, 3])
        // 雨の跡は、継ぎ目と金具の穴から垂れる
        for (let i = 0; i < 46; i++) {
          const y = (Math.floor(random() * panels) * size) / panels
          streak(ctx, size, random() * size, y, 3 + random() ** 2 * 30, size * (0.06 + random() ** 2 * 0.36), '24, 25, 22', 0.75 * random())
        }
        paintStreaks(ctx, size, random, 0.4, 40)
        ctx.strokeStyle = 'rgba(38, 38, 35, 0.7)'
        ctx.lineWidth = 3
        for (let i = 0; i < panels; i++) {
          ctx.strokeRect(i * s, -4, s, size + 8)
          ctx.strokeRect(-4, i * s, size + 8, s)
        }
        eachFormworkHole(size, (x, y) => {
          streak(ctx, size, x, y, size * radius * 1.6, size * (0.05 + random() * 0.12), '30, 28, 24', 0.7)
          ctx.fillStyle = 'rgba(40, 40, 37, 0.8)'
          ctx.beginPath()
          ctx.arc(x, y, size * radius, 0, Math.PI * 2)
          ctx.fill()
        })
      },
      height(ctx, size) {
        const { panels, radius } = FORMWORK
        const s = size / panels
        ctx.strokeStyle = '#4c4c4c'
        ctx.lineWidth = 4
        for (let i = 0; i < panels; i++) {
          ctx.strokeRect(i * s, -4, s, size + 8)
          ctx.strokeRect(-4, i * s, size + 8, s)
        }
        ctx.fillStyle = '#383838'
        eachFormworkHole(size, (x, y) => {
          ctx.beginPath()
          ctx.arc(x, y, size * radius, 0, Math.PI * 2)
          ctx.fill()
        })
      },
      mottling: 0.2,
      bump: 0.16,
      roughness: 0.88,
    }),

  /** 吹き付け塗装の外壁 */
  plaster: () =>
    createSurface({
      seed: 4,
      color(ctx, size, random) {
        fill(ctx, size, '#b6afa0')
        paintStains(ctx, size, random, 14, '70, 66, 54', 0.2, [0.05, 0.2])
        paintStreaks(ctx, size, random, 0.42, 60)
      },
      mottling: 0.14,
      bump: 0.7,
      normalStrength: 4,
      roughness: 0.94,
    }),

  /** 屋内の壁や天井。塗り壁の細かい肌だけで、汚れは付けない */
  interior: () =>
    createSurface({
      seed: 16,
      size: 512,
      color(ctx, size, random) {
        fill(ctx, size, '#b5afa2')
        paintStains(ctx, size, random, 6, '90, 84, 70', 0.07, [0.1, 0.25])
      },
      mottling: 0.05,
      grain: 0.05,
      bump: 0.22,
      normalStrength: 2.4,
      roughness: 0.92,
      roughnessVariation: 0.05,
    }),

  roofTile: () =>
    createSurface({
      seed: 5,
      color(ctx, size, random) {
        fill(ctx, size, '#17191d')
        const n = 8
        const s = size / n
        for (let row = 0; row < n; row++) {
          for (let col = 0; col < n; col++) {
            const v = 46 + random() * 26
            const g = ctx.createLinearGradient(col * s, 0, (col + 1) * s, 0)
            g.addColorStop(0, `rgb(${v * 0.5}, ${v * 0.52}, ${v * 0.58})`)
            g.addColorStop(0.5, `rgb(${v}, ${v * 1.03}, ${v * 1.12})`)
            g.addColorStop(1, `rgb(${v * 0.5}, ${v * 0.52}, ${v * 0.58})`)
            ctx.fillStyle = g
            ctx.fillRect(col * s, row * s, s, s - 5)
          }
        }
      },
      height(ctx, size) {
        const n = 8
        const s = size / n
        for (let row = 0; row < n; row++) {
          for (let col = 0; col < n; col++) {
            const g = ctx.createLinearGradient(col * s, 0, (col + 1) * s, 0)
            g.addColorStop(0, '#303030')
            g.addColorStop(0.5, '#e0e0e0')
            g.addColorStop(1, '#303030')
            ctx.fillStyle = g
            ctx.fillRect(col * s, row * s, s, s)
            ctx.fillStyle = 'rgba(0, 0, 0, 0.75)'
            ctx.fillRect(col * s, (row + 1) * s - 8, s, 8)
          }
        }
      },
      normalStrength: 7,
      roughness: 0.42,
    }),

  /** 商店のシャッター（横波） */
  shutter: () =>
    createSurface({
      seed: 6,
      color(ctx, size, random) {
        fill(ctx, size, '#8d9290')
        const n = 32
        for (let i = 0; i < n; i++) {
          ctx.fillStyle = 'rgba(20, 22, 22, 0.55)'
          ctx.fillRect(0, (i * size) / n, size, size / n / 5)
        }
        paintStreaks(ctx, size, random, 0.6)
        for (let i = 0; i < 60; i++) {
          const x = random() * size
          const y = size * (0.7 + random() * 0.3)
          const r = 4 + random() * 34
          const g = ctx.createRadialGradient(x, y, 0, x, y, r)
          g.addColorStop(0, `rgba(104, 52, 22, ${0.2 + random() * 0.5})`)
          g.addColorStop(1, 'rgba(104, 52, 22, 0)')
          ctx.fillStyle = g
          ctx.fillRect(x - r, y - r, r * 2, r * 2)
        }
      },
      height(ctx, size) {
        const n = 32
        for (let i = 0; i < n; i++) {
          const y = (i * size) / n
          const g = ctx.createLinearGradient(0, y, 0, y + size / n)
          g.addColorStop(0, '#202020')
          g.addColorStop(0.3, '#c8c8c8')
          g.addColorStop(0.8, '#c8c8c8')
          g.addColorStop(1, '#202020')
          ctx.fillStyle = g
          ctx.fillRect(0, y, size, size / n)
        }
      },
      normalStrength: 5,
      roughness: 0.48,
    }),

  wood: () =>
    createSurface({
      seed: 7,
      color(ctx, size, random) {
        fill(ctx, size, '#7a5434')
        for (let i = 0; i < 420; i++) {
          const y = random() * size
          const dark = random() < 0.6
          ctx.strokeStyle = dark
            ? `rgba(40, 23, 12, ${random() * 0.5})`
            : `rgba(168, 124, 82, ${random() * 0.35})`
          ctx.lineWidth = 0.6 + random() * 3
          ctx.beginPath()
          ctx.moveTo(0, y)
          const bend = (random() - 0.5) * 26
          ctx.bezierCurveTo(size * 0.33, y + bend, size * 0.66, y - bend, size, y)
          ctx.stroke()
        }
        for (let i = 0; i < 6; i++) {
          const x = random() * size
          const y = random() * size
          for (let r = 20; r > 2; r -= 4) {
            ctx.strokeStyle = 'rgba(34, 18, 9, 0.6)'
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.ellipse(x, y, r * 1.8, r * 0.7, 0, 0, Math.PI * 2)
            ctx.stroke()
          }
        }
      },
      height(ctx, size, random) {
        for (let i = 0; i < 420; i++) {
          const v = random() * 255
          ctx.strokeStyle = `rgba(${v}, ${v}, ${v}, 0.4)`
          ctx.lineWidth = 1 + random() * 2.5
          const y = random() * size
          ctx.beginPath()
          ctx.moveTo(0, y)
          ctx.lineTo(size, y)
          ctx.stroke()
        }
      },
      roughness: 0.72,
    }),

  /** 土と枯れ草・落ち葉 */
  soil: () =>
    createSurface({
      seed: 8,
      color(ctx, size, random) {
        fill(ctx, size, '#5b4c39')
        for (let i = 0; i < 15000; i++) {
          const v = random()
          ctx.fillStyle = `rgba(${60 + v * 80}, ${50 + v * 66}, ${36 + v * 46}, 0.5)`
          const s = 1 + random() * 4
          ctx.fillRect(random() * size, random() * size, s, s)
        }
        for (let i = 0; i < 2600; i++) {
          ctx.strokeStyle = `rgba(${108 + random() * 44}, ${98 + random() * 34}, 52, 0.65)`
          ctx.lineWidth = 1.4
          const x = random() * size
          const y = random() * size
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x + (random() - 0.5) * 26, y + (random() - 0.5) * 26)
          ctx.stroke()
        }
        for (let i = 0; i < 190; i++) {
          ctx.fillStyle = `rgba(${112 + random() * 60}, ${54 + random() * 38}, 22, 0.9)`
          ctx.beginPath()
          ctx.ellipse(random() * size, random() * size, 7, 4, random() * 6, 0, Math.PI * 2)
          ctx.fill()
        }
      },
      bump: 1.1,
      mottling: 0.55,
      normalStrength: 4,
      roughness: 0.95,
    }),

  /** 線路の砕石 */
  gravel: () =>
    createSurface({
      seed: 24,
      size: 512,
      color(ctx, size) {
        fill(ctx, size, '#2c2a27')
        eachStone(size, (path, level, tone) => {
          const v = 78 + level * 50 + tone * 50
          ctx.fillStyle = `rgb(${v}, ${v * 0.95}, ${v * 0.88})`
          ctx.fill(path)
          ctx.strokeStyle = 'rgba(18, 17, 15, 0.55)'
          ctx.lineWidth = 1.5
          ctx.stroke(path)
        })
      },
      height(ctx, size) {
        fill(ctx, size, '#202020')
        eachStone(size, (path, level) => {
          const v = 70 + level * 150
          ctx.fillStyle = `rgb(${v}, ${v}, ${v})`
          ctx.fill(path)
        })
      },
      mottling: 0.12,
      bump: 0.12,
      normalStrength: 5,
      roughness: 0.95,
    }),

  /** 点字ブロック */
  tactile: () =>
    createSurface({
      seed: 64,
      size: 512,
      color(ctx, size) {
        ctx.fillStyle = '#a87c18'
        ctx.fillRect(0, 0, size, size)
        eachStud(size, (path) => {
          ctx.fillStyle = '#c39a34'
          ctx.fill(path)
          ctx.strokeStyle = 'rgba(70, 48, 8, 0.7)'
          ctx.lineWidth = 4
          ctx.stroke(path)
        })
        ctx.strokeStyle = '#4e3a0e'
        ctx.lineWidth = 7
        ctx.strokeRect(0, 0, size, size)
      },
      height(ctx, size) {
        ctx.fillStyle = '#606060'
        ctx.fillRect(0, 0, size, size)
        eachStud(size, (path) => {
          ctx.filter = 'blur(5px)'
          ctx.fillStyle = '#e8e8e8'
          ctx.fill(path)
          ctx.filter = 'none'
        })
        ctx.strokeStyle = '#202020'
        ctx.lineWidth = 7
        ctx.strokeRect(0, 0, size, size)
      },
      mottling: 0.14,
      bump: 0.06,
      normalStrength: 5,
      roughness: 0.78,
    }),

  /** 樹皮。縦に割れた皮が重なる */
  bark: () =>
    createSurface({
      seed: 25,
      size: 512,
      color(ctx, size) {
        fill(ctx, size, '#3a332c')
        eachBarkPlate(size, (path, tone) => {
          const v = 104 + tone * 48
          ctx.fillStyle = `rgb(${v}, ${v * 0.93}, ${v * 0.85})`
          ctx.fill(path)
        })
        paintFibers(ctx, size, createRandom(26), 1500, [40, 190], 0.2, [8, 40], 8)
      },
      height(ctx, size) {
        fill(ctx, size, '#303030')
        eachBarkPlate(size, (path, tone) => {
          const v = 128 + tone * 60
          ctx.fillStyle = `rgb(${v}, ${v}, ${v})`
          ctx.fill(path)
        })
        paintFibers(ctx, size, createRandom(26), 1500, [20, 230], 0.25, [8, 40], 8)
      },
      mottling: 0.2,
      bump: 0.2,
      normalStrength: 6,
      roughness: 0.95,
    }),

  /** 建物の細かい金属・塗装部材 */
  paintedMetal: () =>
    createSurface({
      seed: 9,
      color(ctx, size, random) {
        fill(ctx, size, '#c9ccce')
        paintStreaks(ctx, size, random, 0.16, 30)
        paintStains(ctx, size, random, 8, '60, 60, 58', 0.08, [0.04, 0.16])
        for (let i = 0; i < 260; i++) {
          ctx.strokeStyle = `rgba(40, 42, 44, ${random() ** 2 * 0.4})`
          ctx.lineWidth = 0.5 + random() * 0.7
          const x = random() * size
          const y = random() * size
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x + (random() - 0.5) * 60, y + (random() - 0.5) * 24)
          ctx.stroke()
        }
      },
      mottling: 0.035,
      grain: 0.05,
      bump: 0.02,
      roughness: 0.56,
      roughnessVariation: 0.08,
    }),

  /** スーツ生地の細かい綾織り。服だけに使う */
  suit: () =>
    createSurface({
      seed: 10,
      size: 512,
      color(ctx, size, random) {
        fill(ctx, size, '#e6e7ea')
        ctx.lineWidth = 1.4
        for (let i = -size; i < size; i += 4) {
          const v = 178 + random() * 34
          ctx.strokeStyle = `rgba(${v}, ${v}, ${v + 6}, 0.5)`
          ctx.beginPath()
          ctx.moveTo(i, 0)
          ctx.lineTo(i + size, size)
          ctx.stroke()
        }
      },
      height(ctx, size) {
        ctx.strokeStyle = '#a8a8a8'
        ctx.lineWidth = 1.6
        for (let i = -size; i < size; i += 4) {
          ctx.beginPath()
          ctx.moveTo(i, 0)
          ctx.lineTo(i + size, size)
          ctx.stroke()
        }
      },
      mottling: 0.1,
      normalStrength: 1.4,
      roughness: 0.85,
    }),

  /** 平織りの布。敷物・カーテン・衣服・椅子の張り地 */
  cloth: () =>
    createSurface({
      seed: 17,
      size: 512,
      color: (ctx, size, random) => paintThreads(ctx, size, random, 218, 0.06),
      height(ctx, size, random) {
        paintThreads(ctx, size, random, 128, 0.05)
        paintCreases(ctx, size, random, 12, 0.3)
      },
      mottling: 0.08,
      grain: 0.08,
      normalStrength: 2,
      roughness: 0.92,
      roughnessVariation: 0.05,
    }),

  /** 毛糸の編み地。1枚に 16×16 の編み目が並ぶ */
  knit: () => {
    const stitches = (ctx: Ctx, size: number, light: string, dark: string): void => {
      fill(ctx, size, dark)
      const cell = size / 16
      ctx.lineCap = 'round'
      for (let y = -1; y <= 16; y++) {
        for (let x = 0; x < 16; x++) {
          for (const s of [-1, 1]) {
            const at = [(x + 0.5 + s * 0.38) * cell, y * cell, (x + 0.5 + s * 0.1) * cell, (y + 0.95) * cell] as const
            const yarn = ctx.createLinearGradient(at[0] - cell * 0.2, 0, at[0] + cell * 0.2, 0)
            yarn.addColorStop(0, dark)
            yarn.addColorStop(0.5, light)
            yarn.addColorStop(1, dark)
            ctx.strokeStyle = yarn
            ctx.lineWidth = cell * 0.4
            ctx.beginPath()
            ctx.moveTo(at[0], at[1])
            ctx.lineTo(at[2], at[3])
            ctx.stroke()
          }
        }
      }
    }
    return createSurface({
      seed: 18,
      size: 256,
      color: (ctx, size) => stitches(ctx, size, '#f4f4f4', '#8a8a8a'),
      height: (ctx, size) => stitches(ctx, size, '#d0d0d0', '#404040'),
      mottling: 0.06,
      grain: 0.14,
      normalStrength: 5,
      roughness: 0.96,
      roughnessVariation: 0.03,
    })
  },

  /** テントの幕・土のう・ごみ袋など、皺の寄る厚手の膜 */
  canvas: () =>
    createSurface({
      seed: 18,
      size: 512,
      color(ctx, size, random) {
        fill(ctx, size, '#dedcd6')
        paintStains(ctx, size, random, 12, '96, 90, 74', 0.22, [0.05, 0.2])
        paintStreaks(ctx, size, random, 0.22, 24)
      },
      height(ctx, size, random) {
        paintCreases(ctx, size, random, 46, 0.5)
      },
      mottling: 0.1,
      normalStrength: 5,
      roughness: 0.72,
    }),

  /** 段ボール。中芯の縦筋と、紙の繊維・擦れ */
  cardboard: () =>
    createSurface({
      seed: 19,
      size: 512,
      color(ctx, size, random) {
        fill(ctx, size, '#dcdad5')
        for (let x = 0; x < size; x += 8) {
          ctx.fillStyle = `rgba(70, 58, 40, ${0.05 + random() * 0.05})`
          ctx.fillRect(x, 0, 3, size)
        }
        paintFibers(ctx, size, random, 900, [90, 250], 0.16, [4, 14], 12)
        paintStains(ctx, size, random, 10, '84, 70, 50', 0.16, [0.03, 0.14])
        for (let i = 0; i < 26; i++) {
          ctx.strokeStyle = `rgba(250, 246, 236, ${random() * 0.4})`
          ctx.lineWidth = 1 + random() * 2
          const [x, y] = [random() * size, random() * size]
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x + (random() - 0.5) * 50, y + (random() - 0.5) * 16)
          ctx.stroke()
        }
      },
      height(ctx, size) {
        for (let x = 0; x < size; x += 8) {
          ctx.fillStyle = '#747474'
          ctx.fillRect(x, 0, 3, size)
        }
      },
      mottling: 0.1,
      grain: 0.06,
      normalStrength: 1.6,
      roughness: 0.9,
      roughnessVariation: 0.05,
    }),

  /** 事務所の床のタイルカーペット（1枚で 4 x 4。向きを互い違いに敷く） */
  carpet: () =>
    createSurface({
      seed: 20,
      size: 512,
      color(ctx, size, random) {
        fill(ctx, size, '#d2d2d2')
        const s = size / 4
        for (let i = 0; i < 16; i++) {
          const [x, y] = [(i % 4) * s, Math.floor(i / 4) * s]
          const v = (i + Math.floor(i / 4)) % 2 ? 222 : 200
          ctx.fillStyle = `rgb(${v}, ${v}, ${v})`
          ctx.fillRect(x, y, s, s)
        }
        paintGrains(ctx, size, random, 30000, [110, 255], 0.5, [1, 3])
        ctx.strokeStyle = 'rgba(40, 40, 40, 0.35)'
        ctx.lineWidth = 1
        for (let i = 0; i < 4; i++) {
          ctx.strokeRect(i * s, -2, s, size + 4)
          ctx.strokeRect(-2, i * s, size + 4, s)
        }
      },
      height: (ctx, size, random) => paintGrains(ctx, size, random, 30000, [60, 200], 0.6, [1, 3]),
      mottling: 0.14,
      normalStrength: 2.4,
      roughness: 0.96,
      roughnessVariation: 0.04,
    }),

  /** 短い毛並み。縦（V）の向きに流れる */
  fur: () =>
    createSurface({
      seed: 21,
      size: 512,
      color(ctx, size, random) {
        fill(ctx, size, '#b4b0aa')
        paintFibers(ctx, size, random, 6500, [84, 255], 0.5, [12, 34], 9)
      },
      height: (ctx, size, random) => paintFibers(ctx, size, random, 6500, [40, 240], 0.55, [12, 34], 9),
      mottling: 0.3,
      normalStrength: 3.4,
      roughness: 0.88,
    }),

  /** 葉・竹など。縦に走る葉脈と、色のムラ */
  plant: () =>
    createSurface({
      seed: 22,
      size: 512,
      color(ctx, size, random) {
        fill(ctx, size, '#cfcfca')
        paintStains(ctx, size, random, 18, '70, 74, 40', 0.3, [0.04, 0.16])
        paintFibers(ctx, size, random, 700, [120, 250], 0.26, [60, 200], 5)
      },
      height: (ctx, size, random) => paintFibers(ctx, size, random, 700, [70, 200], 0.35, [60, 200], 5),
      mottling: 0.24,
      normalStrength: 2,
      roughness: 0.62,
    }),

  /** 白菜の葉1枚。下が根元で、白く太い軸から、枝分かれする葉脈が縁へ伸びる */
  cabbageLeaf: () => {
    /** 軸と葉脈。widen は太さの倍率 */
    const veins = (ctx: Ctx, size: number, random: Random, tone: (depth: number) => string, widen: number): void => {
      ctx.lineCap = 'round'
      const branch = (x: number, y: number, angle: number, length: number, width: number, depth: number): void => {
        const steps = 9
        for (let i = 0; i < steps; i++) {
          const [px, py] = [x, y]
          // 縁へ向かうほど、上へ反る
          angle += (angle > -Math.PI / 2 ? -1 : 1) * 0.035 + (random() - 0.5) * 0.16
          x += Math.cos(angle) * (length / steps)
          y += Math.sin(angle) * (length / steps)
          ctx.strokeStyle = tone(depth)
          ctx.lineWidth = Math.max(width * (1 - i / steps) * widen, 0.8)
          ctx.beginPath()
          ctx.moveTo(px, py)
          ctx.lineTo(x, y)
          ctx.stroke()
          if (depth < 2 && i > 0) {
            const side = random() < 0.5 ? 1 : -1
            branch(x, y, angle + side * (0.6 + random() * 0.5), length * (0.42 - depth * 0.08) * (1 - i / 14), width * 0.5, depth + 1)
          }
        }
      }
      for (let k = 0; k < 15; k++) {
        const y = size * (0.86 - k * 0.055)
        const reach = size * (0.52 - k * 0.018)
        for (const side of [-1, 1]) branch(size / 2, y, -Math.PI / 2 + side * (1.05 - k * 0.03), reach, size * (0.017 - k * 0.0006), 0)
      }
    }
    /** 根元ほど太い軸 */
    const rib = (ctx: Ctx, size: number, tone: string, blur: number, widen: number): void => {
      ctx.filter = `blur(${blur}px)`
      ctx.fillStyle = tone
      ctx.beginPath()
      ctx.moveTo(size * (0.5 - 0.34 * widen), size * 1.03)
      ctx.bezierCurveTo(size * (0.5 - 0.27 * widen), size * 0.72, size * (0.5 - 0.09 * widen), size * 0.5, size * 0.495, size * 0.06)
      ctx.lineTo(size * 0.505, size * 0.06)
      ctx.bezierCurveTo(size * (0.5 + 0.09 * widen), size * 0.5, size * (0.5 + 0.27 * widen), size * 0.72, size * (0.5 + 0.34 * widen), size * 1.03)
      ctx.fill()
      ctx.filter = 'none'
    }
    return createSurface({
      seed: 68,
      size: 1024,
      color(ctx, size, random) {
        fill(ctx, size, '#7d9c3a')
        paintStains(ctx, size, random, 46, '96, 128, 38', 0.5, [0.04, 0.13])
        paintStains(ctx, size, random, 34, '168, 188, 84', 0.4, [0.03, 0.1])
        rib(ctx, size, 'rgba(196, 210, 130, 0.75)', size * 0.05, 1.25)
        veins(ctx, size, createRandom(9), (depth) => ['rgba(214, 224, 164, 0.6)', 'rgba(182, 200, 116, 0.32)', 'rgba(168, 190, 100, 0.2)'][depth], 1)
        rib(ctx, size, '#eceee0', size * 0.014, 0.82)
        // 軸を縦に走る、薄い筋
        for (let i = 0; i < 26; i++) {
          const x = (random() - 0.5) * 0.4
          ctx.strokeStyle = `rgba(${random() < 0.5 ? '214, 220, 190' : '250, 250, 244'}, 0.4)`
          ctx.lineWidth = 1 + random() * 3
          ctx.beginPath()
          ctx.moveTo(size * (0.5 + x), size)
          ctx.quadraticCurveTo(size * (0.5 + x * 0.5), size * 0.7, size * (0.5 + x * 0.08), size * (0.35 + random() * 0.2))
          ctx.stroke()
        }
      },
      height(ctx, size, random) {
        // 葉脈の間が、膨らんで縮れる
        for (let i = 0; i < 620; i++) {
          const [x, y, r] = [random() * size, random() * size, size * (0.016 + random() * 0.032)]
          const swell = ctx.createRadialGradient(x, y, 0, x, y, r)
          swell.addColorStop(0, 'rgba(205, 205, 205, 0.5)')
          swell.addColorStop(1, 'rgba(205, 205, 205, 0)')
          ctx.fillStyle = swell
          ctx.fillRect(x - r, y - r, r * 2, r * 2)
        }
        veins(ctx, size, createRandom(9), () => 'rgba(84, 84, 84, 0.3)', 1.3)
        rib(ctx, size, '#b4b4b4', size * 0.02, 0.8)
      },
      mottling: 0.1,
      grain: 0.05,
      bump: 0.03,
      normalStrength: 5,
      roughness: 0.52,
      roughnessVariation: 0.1,
    })
  },

  /** 御影石。白・灰・黒の粒が混ざる */
  granite: () =>
    createSurface({
      seed: 23,
      size: 512,
      color(ctx, size, random) {
        fill(ctx, size, '#a09f9b')
        paintGrains(ctx, size, random, 16000, [150, 235], 0.5, [1, 4])
        paintGrains(ctx, size, random, 9000, [30, 90], 0.5, [1, 3.4])
        paintStains(ctx, size, random, 6, '60, 60, 56', 0.14, [0.08, 0.2])
      },
      height: (ctx, size, random) => paintGrains(ctx, size, random, 7000, [96, 124], 0.5, [1, 3]),
      mottling: 0.12,
      bump: 0.05,
      normalStrength: 1.4,
      roughness: 0.58,
      roughnessVariation: 0.1,
    }),

  /** 汚れて裂けた衣服 */
  rag: () =>
    createSurface({
      seed: 12,
      size: 512,
      color(ctx, size, random) {
        fill(ctx, size, '#8c897a')
        for (let i = 0; i < 70; i++) {
          const x = random() * size
          const y = random() * size
          const r = 14 + random() * 70
          const blood = random() < 0.45
          const g = ctx.createRadialGradient(x, y, 0, x, y, r)
          g.addColorStop(0, blood ? 'rgba(56, 8, 6, 0.8)' : 'rgba(26, 24, 16, 0.7)')
          g.addColorStop(1, 'rgba(26, 14, 10, 0)')
          ctx.fillStyle = g
          ctx.fillRect(x - r, y - r, r * 2, r * 2)
        }
      },
      height(ctx, size, random) {
        for (let i = 0; i < 40; i++) {
          const x = random() * size
          ctx.strokeStyle = random() < 0.5 ? 'rgba(20, 20, 20, 0.6)' : 'rgba(240, 240, 240, 0.5)'
          ctx.lineWidth = 4 + random() * 12
          ctx.beginPath()
          ctx.moveTo(x, 0)
          ctx.bezierCurveTo(x + 40, size * 0.3, x - 40, size * 0.6, x + 20, size)
          ctx.stroke()
        }
      },
      mottling: 0.5,
      roughness: 0.95,
    }),

  /** 毛流れ */
  hair: () =>
    createSurface({
      seed: 13,
      size: 512,
      color(ctx, size, random) {
        fill(ctx, size, '#18120f')
        for (let i = 0; i < 2400; i++) {
          const v = random()
          ctx.strokeStyle = `rgba(${28 + v * 46}, ${20 + v * 34}, ${16 + v * 26}, 0.6)`
          ctx.lineWidth = 0.6 + random()
          const x = random() * size
          ctx.beginPath()
          ctx.moveTo(x, 0)
          ctx.bezierCurveTo(x + 9, size * 0.3, x - 9, size * 0.7, x, size)
          ctx.stroke()
        }
      },
      height(ctx, size, random) {
        for (let i = 0; i < 1600; i++) {
          const v = random() * 255
          ctx.strokeStyle = `rgba(${v}, ${v}, ${v}, 0.6)`
          ctx.lineWidth = 0.8 + random() * 2
          const x = random() * size
          ctx.beginPath()
          ctx.moveTo(x, 0)
          ctx.bezierCurveTo(x + 9, size * 0.3, x - 9, size * 0.7, x, size)
          ctx.stroke()
        }
      },
      mottling: 0.2,
      normalStrength: 3.5,
      roughness: 0.4,
    }),
} as const

export type SurfaceId = keyof typeof SURFACES

export interface Facade extends Surface {
  emissiveMap: Texture
}

/** 窓が並ぶビル外壁。1枚に横 8 x 縦 8 の窓。階ごとの目地・窓台・方立まで描く。 */
export function createFacade(seed: number, wall: string, litRatio: number, ribbon: boolean): Facade {
  const columns = 8
  const rows = 8
  const windowRect = (size: number, col: number, row: number): [number, number, number, number] => {
    const w = size / columns
    const h = size / rows
    return ribbon
      ? [col * w + w * 0.03, row * h + h * 0.26, w * 0.94, h * 0.52]
      : [col * w + w * 0.2, row * h + h * 0.2, w * 0.6, h * 0.56]
  }
  const surface = createSurface({
    seed,
    color(ctx, size, random) {
      fill(ctx, size, wall)
      const [w, h] = [size / columns, size / rows]
      // 外壁の板ごとの、わずかな色の違い
      for (let i = 0; i < columns * rows; i++) {
        const v = random() < 0.5 ? 255 : 0
        ctx.fillStyle = `rgba(${v}, ${v}, ${v}, ${random() * 0.06})`
        ctx.fillRect((i % columns) * w, Math.floor(i / columns) * h, w, h)
      }
      paintStains(ctx, size, random, 12, '30, 30, 28', 0.2, [0.05, 0.16])
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < columns; col++) {
          const [x, y, ww, wh] = windowRect(size, col, row)
          // 窓台の両端から垂れた雨の跡
          for (const at of [x, x + ww]) streak(ctx, size, at, y + wh + 4, 5 + random() * 7, h * (0.2 + random() * 0.5), '18, 18, 16', 0.8 * random())
          ctx.fillStyle = '#23272c'
          ctx.fillRect(x - 3, y - 3, ww + 6, wh + 6)
          // 消えた窓のガラス。上ほど夜空を映して明るい
          const glass = ctx.createLinearGradient(0, y, 0, y + wh)
          glass.addColorStop(0, '#1a222d')
          glass.addColorStop(1, '#090d13')
          ctx.fillStyle = glass
          ctx.fillRect(x, y, ww, wh)
          ctx.fillStyle = 'rgba(235, 232, 220, 0.28)'
          ctx.fillRect(x - 6, y + wh + 3, ww + 12, 4)
          ctx.fillStyle = 'rgba(0, 0, 0, 0.4)'
          ctx.fillRect(x - 6, y + wh + 7, ww + 12, 4)
        }
      }
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
      for (let row = 0; row < rows; row++) ctx.fillRect(0, row * h, size, 3)
      if (!ribbon) for (let col = 0; col < columns; col++) ctx.fillRect(col * w, 0, 2, size)
    },
    height(ctx, size) {
      fill(ctx, size, '#a0a0a0')
      const [w, h] = [size / columns, size / rows]
      ctx.fillStyle = '#686868'
      for (let row = 0; row < rows; row++) ctx.fillRect(0, row * h, size, 4)
      if (!ribbon) for (let col = 0; col < columns; col++) ctx.fillRect(col * w, 0, 3, size)
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < columns; col++) {
          const [x, y, ww, wh] = windowRect(size, col, row)
          ctx.fillStyle = '#e0e0e0'
          ctx.fillRect(x - 6, y + wh + 2, ww + 12, 8)
          ctx.fillStyle = '#404040'
          ctx.fillRect(x, y, ww, wh)
        }
      }
    },
    mottling: 0.18,
    roughness: 0.75,
  })
  const size = QUALITY.textureSize
  const emissiveMap = createPicture(size, size, seed + 100, (ctx, width, _height, random) => {
    // どの窓が点くかは random、部屋の中の様子は detail で決める（様子を直しても、点く窓が変わらない）
    const detail = createRandom(seed + 200)
    fill(ctx, width, '#000000')
    for (let row = 0; row < rows; row++) {
      // オフィスは階ごとにまとまって点灯する
      const floorLit = random() < litRatio
      for (let col = 0; col < columns; col++) {
        if (ribbon ? !floorLit || random() < 0.2 : random() > litRatio) continue
        const [x, y, w, h] = windowRect(width, col, row)
        const warm = random() < (ribbon ? 0.25 : 0.72)
        const level = 0.3 + random() * 0.5
        const [r, g, b] = warm ? [255, 196, 118] : [206, 228, 255]
        const shade = (k: number): string => `rgb(${r * level * k}, ${g * level * k * 0.97}, ${b * level * k * 0.93})`
        // 奥の壁は天井の明かりから離れるほど暗い
        const gradient = ctx.createLinearGradient(0, y, 0, y + h)
        gradient.addColorStop(0, shade(0.95))
        gradient.addColorStop(0.45, shade(0.6))
        gradient.addColorStop(1, shade(0.26))
        ctx.fillStyle = gradient
        ctx.fillRect(x, y, w, h)
        // 天井の蛍光灯
        ctx.fillStyle = shade(1.6)
        for (let i = 0; i < 2; i++) ctx.fillRect(x + w * (0.08 + i * 0.5 + detail() * 0.06), y + h * 0.05, w * 0.3, Math.max(2, h * 0.035))
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'
        // 室内の家具・カーテン・窓枠の影
        if (random() < 0.6) ctx.fillRect(x, y + h * 0.65, w * random(), h * 0.35)
        if (random() < 0.4) ctx.fillRect(x, y, w * 0.25 * random(), h)
        for (let i = 0; i < 3; i++) ctx.fillRect(x + w * detail() * 0.9, y + h * (0.5 + detail() * 0.25), w * (0.04 + detail() * 0.12), h)
        // 途中まで下ろしたブラインド
        if (detail() < 0.45) {
          const drop = h * (0.2 + detail() * 0.6)
          ctx.fillStyle = 'rgba(0, 0, 0, 0.42)'
          for (let k = 0; k < drop; k += 5) ctx.fillRect(x, y + k, w, 3)
        }
        ctx.fillStyle = 'rgba(0, 0, 0, 0.85)'
        ctx.fillRect(x + w / 2 - 2, y, 4, h)
        // 家具の影が、窓の下へはみ出した分を消す
        ctx.fillStyle = '#000000'
        ctx.fillRect(x - 2, y + h, w + 4, h * 0.5)
      }
    }
  })
  return { ...surface, emissiveMap }
}
