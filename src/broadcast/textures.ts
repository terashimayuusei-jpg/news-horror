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

function createContext(width: number, height = width): Ctx {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('テクスチャ用の 2D Canvas を初期化できませんでした')
  return ctx
}

function toTexture(ctx: Ctx, colorSpace: ColorSpace): CanvasTexture {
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

/** 濡れた右手の黒い手形。背景は透明で、上 6 割が手、下が垂れた滴。 */
export function createHandprint(): Texture {
  return createPicture(512, 768, 404, (ctx, w, h, random) => {
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const ink = (alpha: number): string => `rgba(6, 4, 5, ${alpha})`
    // 指: 付け根から先へ、節ごとに太さと濃さを変えて押し付ける
    const fingers = [
      { from: [168, 262], to: [92, 100], width: 47 },
      { from: [222, 236], to: [196, 40], width: 50 },
      { from: [280, 236], to: [302, 34], width: 50 },
      { from: [334, 262], to: [400, 92], width: 43 },
      { from: [142, 372], to: [36, 262], width: 54 },
    ] as const
    const drips: [number, number, number][] = []
    for (const { from, to, width } of fingers) {
      const dx = to[0] - from[0]
      const dy = to[1] - from[1]
      for (const [start, end, scale] of [[0.08, 0.32, 0.86], [0.42, 0.66, 0.94], [0.78, 1, 1]] as const) {
        ctx.strokeStyle = ink(0.9)
        ctx.lineWidth = width * scale
        ctx.beginPath()
        ctx.moveTo(from[0] + dx * start, from[1] + dy * start)
        ctx.lineTo(from[0] + dx * end, from[1] + dy * end)
        ctx.stroke()
      }
      ctx.strokeStyle = ink(0.55)
      ctx.lineWidth = width * 0.66
      ctx.beginPath()
      ctx.moveTo(from[0], from[1])
      ctx.lineTo(to[0], to[1])
      ctx.stroke()
      drips.push([to[0] + (random() - 0.5) * 14, to[1] + 10, 5 + random() * 5])
    }
    // 掌: 指の付け根・親指の丘・小指側の丘
    ctx.fillStyle = ink(0.92)
    for (const [x, y, rx, ry, angle] of [[250, 284, 116, 48, 0.02], [190, 366, 72, 86, 0.45], [312, 372, 66, 92, -0.2], [250, 420, 92, 42, 0]] as const) {
      ctx.beginPath()
      ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = ink(0.6)
    ctx.beginPath()
    ctx.ellipse(252, 346, 86, 80, 0, 0, Math.PI * 2)
    ctx.fill()
    // 皮膚の筋とかすれで、べた塗りを崩す
    ctx.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 1500; i++) {
      ctx.fillStyle = `rgba(0, 0, 0, ${random() * 0.4})`
      ctx.beginPath()
      ctx.arc(random() * w, random() * 480, random() ** 3 * 8 + 0.6, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)'
    for (const [x0, y0, cx, cy, x1, y1] of [[150, 330, 250, 300, 350, 318], [168, 352, 262, 350, 322, 408], [214, 300, 176, 380, 222, 452]] as const) {
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      ctx.quadraticCurveTo(cx, cy, x1, y1)
      ctx.stroke()
    }
    ctx.globalCompositeOperation = 'source-over'
    // 滴: 途中で細くなり、先に玉ができる
    for (let i = 0; i < 9; i++) drips.push([160 + random() * 190, 420 + random() * 30, 4 + random() * 7])
    for (const [x, y, width] of drips) {
      const end = Math.min(y + 180 + random() * 330, h - 20)
      const sway = (random() - 0.5) * 16
      ctx.strokeStyle = ink(0.86)
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.bezierCurveTo(x + sway, y + (end - y) * 0.3, x - sway, y + (end - y) * 0.7, x + sway * 0.4, end)
      ctx.stroke()
      ctx.fillStyle = ink(0.95)
      ctx.beginPath()
      ctx.ellipse(x + sway * 0.4, end, width * 0.8, width * 1.3, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(190, 200, 214, 0.5)'
      ctx.beginPath()
      ctx.arc(x + sway * 0.4 - width * 0.25, end - width * 0.4, width * 0.22, 0, Math.PI * 2)
      ctx.fill()
    }
  })
}

const fill = (ctx: Ctx, size: number, style: string): void => {
  ctx.fillStyle = style
  ctx.fillRect(0, 0, size, size)
}

/** 枝分かれするひび。 */
function strokeCrack(ctx: Ctx, size: number, random: Random, width: number): void {
  let x = random() * size
  let y = random() * size
  let angle = random() * Math.PI * 2
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(x, y)
  const steps = 14 + Math.floor(random() * 22)
  for (let i = 0; i < steps; i++) {
    angle += (random() - 0.5) * 1.3
    x += Math.cos(angle) * size * 0.018
    y += Math.sin(angle) * size * 0.018
    ctx.lineTo(x, y)
  }
  ctx.stroke()
}

/** 上から垂れた雨染み。 */
function paintDrips(ctx: Ctx, size: number, random: Random, alpha: number): void {
  for (let i = 0; i < 46; i++) {
    const x = random() * size
    const length = size * (0.1 + random() * 0.6)
    const gradient = ctx.createLinearGradient(0, 0, 0, length)
    gradient.addColorStop(0, `rgba(10, 12, 10, ${alpha * random()})`)
    gradient.addColorStop(1, 'rgba(10, 12, 10, 0)')
    ctx.fillStyle = gradient
    ctx.fillRect(x, 0, 2 + random() * size * 0.02, length)
  }
}

const cracks = (seed: number, style: string, width: number) => (ctx: Ctx, size: number): void => {
  const random = createRandom(seed)
  ctx.strokeStyle = style
  ctx.lineJoin = 'round'
  for (let i = 0; i < 11; i++) strokeCrack(ctx, size, random, width * (0.5 + random()))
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
        // 補修跡
        ctx.fillStyle = 'rgba(28, 29, 31, 0.55)'
        ctx.fillRect(size * 0.12, size * 0.55, size * 0.3, size * 0.22)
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

  /** 住宅街のブロック塀（1枚で 4段 x 2列強） */
  blockWall: () =>
    createSurface({
      seed: 2,
      color(ctx, size, random) {
        fill(ctx, size, '#6d6d68')
        const h = size / 8
        const w = size / 4
        for (let row = 0; row < 8; row++) {
          for (let col = -1; col < 4; col++) {
            const v = 116 + random() * 34
            ctx.fillStyle = `rgb(${v}, ${v * 0.985}, ${v * 0.94})`
            ctx.fillRect(col * w + ((row % 2) * w) / 2 + 3, row * h + 3, w - 6, h - 6)
          }
        }
        paintDrips(ctx, size, random, 0.75)
        const moss = ctx.createLinearGradient(0, size * 0.8, 0, size)
        moss.addColorStop(0, 'rgba(34, 44, 24, 0)')
        moss.addColorStop(1, 'rgba(34, 44, 24, 0.7)')
        ctx.fillStyle = moss
        ctx.fillRect(0, 0, size, size)
      },
      height(ctx, size) {
        ctx.fillStyle = '#3c3c3c'
        ctx.fillRect(0, 0, size, size)
        const h = size / 8
        const w = size / 4
        ctx.fillStyle = '#909090'
        for (let row = 0; row < 8; row++) {
          for (let col = -1; col < 4; col++) {
            ctx.fillRect(col * w + ((row % 2) * w) / 2 + 4, row * h + 4, w - 8, h - 8)
          }
        }
      },
      mottling: 0.4,
      roughness: 0.92,
    }),

  concrete: () =>
    createSurface({
      seed: 3,
      color(ctx, size, random) {
        fill(ctx, size, '#8b8a85')
        paintDrips(ctx, size, random, 0.6)
        cracks(9, 'rgba(40, 40, 38, 0.6)', 1.5)(ctx, size)
        for (let i = 0; i < 900; i++) {
          ctx.fillStyle = `rgba(40, 40, 38, ${random() * 0.6})`
          ctx.beginPath()
          ctx.arc(random() * size, random() * size, random() * 3.5, 0, Math.PI * 2)
          ctx.fill()
        }
      },
      height: cracks(9, '#303030', 2),
      mottling: 0.45,
      bump: 0.3,
      roughness: 0.88,
    }),

  /** 吹き付け塗装の外壁 */
  plaster: () =>
    createSurface({
      seed: 4,
      color(ctx, size, random) {
        fill(ctx, size, '#b9b2a3')
        paintDrips(ctx, size, random, 0.45)
      },
      mottling: 0.25,
      bump: 0.7,
      normalStrength: 4,
      roughness: 0.94,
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
        paintDrips(ctx, size, random, 0.7)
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

  /** 建物の細かい金属・塗装部材 */
  paintedMetal: () =>
    createSurface({
      seed: 9,
      color(ctx, size, random) {
        fill(ctx, size, '#c9ccce')
        paintDrips(ctx, size, random, 0.35)
        for (let i = 0; i < 240; i++) {
          ctx.strokeStyle = `rgba(40, 42, 44, ${random() * 0.4})`
          ctx.lineWidth = 0.5 + random()
          const x = random() * size
          const y = random() * size
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x + (random() - 0.5) * 90, y + (random() - 0.5) * 20)
          ctx.stroke()
        }
      },
      mottling: 0.12,
      bump: 0.05,
      roughness: 0.42,
    }),

  /** スーツ生地の綾織り */
  suit: () =>
    createSurface({
      seed: 10,
      size: 512,
      color(ctx, size) {
        fill(ctx, size, '#ffffff')
        ctx.strokeStyle = 'rgba(120, 124, 140, 0.55)'
        ctx.lineWidth = 2
        for (let i = -size; i < size; i += 8) {
          ctx.beginPath()
          ctx.moveTo(i, 0)
          ctx.lineTo(i + size, size)
          ctx.stroke()
        }
      },
      height(ctx, size) {
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 3
        for (let i = -size; i < size; i += 8) {
          ctx.beginPath()
          ctx.moveTo(i, 0)
          ctx.lineTo(i + size, size)
          ctx.stroke()
        }
      },
      mottling: 0.1,
      normalStrength: 1.2,
      roughness: 0.85,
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

/** 窓が並ぶビル外壁。1枚に横 8 x 縦 8 の窓。 */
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
      paintDrips(ctx, size, random, 0.3)
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < columns; col++) {
          const [x, y, w, h] = windowRect(size, col, row)
          ctx.fillStyle = '#23272c'
          ctx.fillRect(x - 3, y - 3, w + 6, h + 6)
          ctx.fillStyle = '#0c1118'
          ctx.fillRect(x, y, w, h)
        }
      }
    },
    height(ctx, size) {
      fill(ctx, size, '#a0a0a0')
      ctx.fillStyle = '#404040'
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < columns; col++) ctx.fillRect(...windowRect(size, col, row))
      }
    },
    roughness: 0.75,
  })
  const size = QUALITY.textureSize
  const emissiveMap = createPicture(size, size, seed + 100, (ctx, width, _height, random) => {
    fill(ctx, width, '#000000')
    for (let row = 0; row < rows; row++) {
      // オフィスは階ごとにまとまって点灯する
      const floorLit = random() < litRatio
      for (let col = 0; col < columns; col++) {
        if (ribbon ? !floorLit || random() < 0.2 : random() > litRatio) continue
        const [x, y, w, h] = windowRect(width, col, row)
        const warm = random() < (ribbon ? 0.25 : 0.72)
        const level = 0.35 + random() * 0.65
        const [r, g, b] = warm ? [255, 196, 118] : [206, 228, 255]
        const gradient = ctx.createLinearGradient(0, y, 0, y + h)
        gradient.addColorStop(0, `rgb(${r * level}, ${g * level}, ${b * level})`)
        gradient.addColorStop(1, `rgb(${r * level * 0.45}, ${g * level * 0.42}, ${b * level * 0.4})`)
        ctx.fillStyle = gradient
        ctx.fillRect(x, y, w, h)
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'
        // 室内の家具・カーテン・窓枠の影
        if (random() < 0.6) ctx.fillRect(x, y + h * 0.65, w * random(), h * 0.35)
        if (random() < 0.4) ctx.fillRect(x, y, w * 0.25 * random(), h)
        ctx.fillRect(x + w / 2 - 2, y, 4, h)
      }
    }
  })
  return { ...surface, emissiveMap }
}
