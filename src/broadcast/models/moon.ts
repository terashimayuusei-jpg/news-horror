import { AdditiveBlending, CanvasTexture, CircleGeometry, Group, MeshBasicNodeMaterial, PlaneGeometry, SRGBColorSpace, type Texture } from 'three/webgpu'
import { color, uv } from 'three/tsl'
import { bake } from '../../core/profiler.ts'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import { addMesh, clamp01, markDynamic, smooth } from '../kit.ts'
import { createRandom, getNoise } from '../textures.ts'
import type { PropModel } from './props.ts'

export interface Moon extends PropModel {
  /** 異変の間、月が近づいてくる。seconds は現れてからの秒数で、null なら元の大きさ */
  update(seconds: number | null): void
}

/** 月の海。実際の月の表側の配置に合わせてある（X, Y, 半径。月の半径が1、上が北） */
const MARIA = [
  [-0.27, 0.52, 0.3], [0.26, 0.45, 0.17], [0.42, 0.15, 0.2], [0.8, 0.28, 0.09], [0.71, -0.06, 0.15], [0.52, -0.26, 0.1],
  [-0.68, 0.24, 0.27], [-0.62, -0.05, 0.22], [-0.6, -0.4, 0.12], [-0.27, -0.33, 0.2], [-0.36, -0.12, 0.17], [0, 0.82, 0.12], [0.04, 0.05, 0.1],
] as const
/** 光条を伸ばす新しいクレーター（X, Y, 半径, 光条の長さ） */
const RAYED = [[-0.14, -0.68, 0.032, 0.85], [-0.33, 0.16, 0.034, 0.34], [-0.6, 0.13, 0.016, 0.2], [0.62, -0.42, 0.014, 0.26], [0.33, 0.72, 0.014, 0.2]] as const
/** 太陽の向き。わずかに斜めから照らし、起伏の影を残す */
const SUN = [-0.5, 0.36, 0.79] as const
/** 起伏の誇張 */
const RELIEF = 1.5

interface Terrain {
  height: Float32Array
  albedo: Float32Array
}

/** 画素の番号から、月の半径を1とした位置へ */
const toPosition = (size: number) => (i: number): number => ((i + 0.5) / size) * 2 - 1

/** 海の色と、クレーターを1つずつ刻んだ高さ。 */
function createTerrain(size: number): Terrain {
  const count = size * size
  const { coarse, fine } = getNoise(size)
  const random = createRandom(54)
  const height = new Float32Array(count)
  const albedo = new Float32Array(count)
  const at = toPosition(size)

  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const n = j * size + i
      const [x, y] = [at(i), -at(j)]
      if (x * x + y * y > 1) continue
      const [c, f] = [coarse[n] - 0.5, fine[n] - 0.5]
      let lava = 0
      for (const [mx, my, r] of MARIA) lava = Math.max(lava, 1.5 - Math.sqrt((x - mx) ** 2 + (y - my) ** 2) / r)
      const sea = smooth(0.3, 0.8, lava + c * 2.8 + f * 0.35)
      const swirl = coarse[(n * 3 + 77777) % count] - 0.5
      albedo[n] = (0.56 + swirl * 0.34) * (1 - sea) + (0.2 + swirl * 0.2) * sea + f * 0.09
      height[n] = c * 0.03 * (1 - sea * 0.85) + f * 0.004 - sea * 0.006
    }
  }

  /** 縁の盛り上がった、すり鉢状の窪みを刻む */
  const stamp = (cx: number, cy: number, r: number, fresh: number): void => {
    const cz = Math.sqrt(Math.max(1 - cx * cx - cy * cy, 0))
    const reach = r * 1.7
    const from = (v: number): number => Math.max(Math.floor(((v + 1) / 2) * size), 0)
    const [i0, i1, j0, j1] = [from(cx - reach), Math.min(from(cx + reach) + 1, size - 1), from(-cy - reach), Math.min(from(-cy + reach) + 1, size - 1)]
    const depth = r * 0.15 * Math.min(1, 0.05 / r + 0.35)
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const [x, y] = [at(i), -at(j)]
        const s = x * x + y * y
        if (s > 1) continue
        const n = j * size + i
        const d = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2 + (Math.sqrt(1 - s) - cz) ** 2) / r * (1 + (fine[n] - 0.5) * 0.22)
        if (d > 1.7) continue
        const rim = Math.exp(-(((d - 1) / (d < 1 ? 0.16 : 0.3)) ** 2))
        const bowl = d < 1 ? Math.max(d * d - 1, -0.72) : 0
        const peak = r > 0.035 && d < 0.3 ? (1 - d / 0.3) * 0.45 : 0
        height[n] += depth * (bowl + rim * 0.34 + peak)
        albedo[n] += fresh * (rim * 0.1 + (d < 1 ? 0.05 : 0))
      }
    }
  }
  for (let k = 0; k < 5200; k++) {
    const angle = random() * Math.PI * 2
    const spread = Math.sqrt(random()) * 0.985
    const [x, y] = [Math.cos(angle) * spread, Math.sin(angle) * spread]
    const r = Math.min(0.0044 * (random() + 1e-4) ** -0.58, 0.08)
    const n = from01(y) * size + Math.min(Math.floor(((x + 1) / 2) * size), size - 1)
    // 溶岩で埋まった海には、大きなクレーターが少ない
    if (albedo[n] < 0.36 && random() < 0.72) continue
    stamp(x, y, r, random() < 0.12 ? 1 : 0.15)
  }
  function from01(y: number): number {
    return Math.min(Math.floor(((1 - y) / 2) * size), size - 1)
  }
  for (const [cx, cy, r, length] of RAYED) {
    stamp(cx, cy, r, 1.6)
    const spokes = Array.from({ length: 64 }, () => random() ** 3)
    for (let n = 0; n < count; n++) {
      const [x, y] = [at(n % size), -at(Math.floor(n / size))]
      const d = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2)
      if (d > length || d < r * 0.8) continue
      const spoke = ((Math.atan2(y - cy, x - cx) / Math.PI + 1) / 2) * spokes.length
      const [a, f] = [Math.floor(spoke) % spokes.length, spoke - Math.floor(spoke)]
      const ray = spokes[a] * (1 - f) + spokes[(a + 1) % spokes.length] * f
      albedo[n] += ray * (1 - d / length) ** 1.6 * 0.42 * clamp01(0.4 + (coarse[n] - 0.3) * 2)
    }
  }

  return { height, albedo }
}

/**
 * 月の表側の一枚絵。地形の高さから、太陽光の陰影を焼き込む。
 * face では、同じ地形の中に、落ち窪んだ目・鼻筋・裂けた口が盛り上がる（ANM-54）。
 */
export function createMoonPicture(size: number, face: boolean, terrain: Readonly<Terrain> = createTerrain(size)): Texture {
  const count = size * size
  const at = toPosition(size)
  const { coarse, fine } = getNoise(size)
  const height = terrain.height.slice()
  const albedo = terrain.albedo.slice()
  if (face) {
    for (let n = 0; n < count; n++) {
      const [px, py] = [at(n % size), -at(Math.floor(n / size))]
      if (px * px + py * py > 1) continue
      // 輪郭を岩の割れ方に合わせて崩す
      const x = px + (coarse[n] - 0.5) * 0.09 + (fine[n] - 0.5) * 0.012
      const y = py + (coarse[(n + 54321) % count] - 0.5) * 0.09 + (fine[(n + 999) % count] - 0.5) * 0.012
      const s = x < 0 ? -1 : 1
      // 眼窩。底は闇に沈み、中央の峰だけが瞳のように光を返す
      const [ex, ey] = [x - s * 0.33, y - 0.19]
      const e = Math.hypot((ex + s * ey * 0.35) / 0.2, (ey - s * ex * 0.3) / 0.15)
      const pupil = Math.hypot(x - s * 0.305, y - 0.175) / 0.027
      height[n] += 0.034 * Math.exp(-(((e - 1.1) / 0.22) ** 2)) - (e < 1 ? 0.1 * (1 - e * e) : 0)
      albedo[n] *= 0.035 + 0.965 * smooth(0.55, 1.15, e)
      if (pupil < 1) albedo[n] = Math.max(albedo[n], 0.95 * (1 - pupil * pupil))
      // 目へ向かって落ち込む眉の尾根と、こけた頬
      height[n] += 0.042 * Math.exp(-(((y - 0.31 - Math.abs(x) * 0.3) / 0.045) ** 2)) * smooth(0.66, 0.45, Math.abs(x)) * smooth(0.03, 0.12, Math.abs(x))
      height[n] -= 0.06 * Math.exp(-(((x - s * 0.56) / 0.12) ** 2) - ((y + 0.12) / 0.17) ** 2)
      // 鼻は、潰れた2つの穴だけが残る
      height[n] += 0.03 * Math.exp(-((x / 0.05) ** 2)) * smooth(0.26, 0.1, y) * smooth(-0.14, -0.06, y)
      const nostril = Math.hypot((x - s * (0.032 - (y + 0.12) * 0.25)) / 0.024, (y + 0.12) / 0.046)
      if (nostril < 1) {
        height[n] -= 0.03 * (1 - nostril * nostril)
        albedo[n] *= 0.05 + 0.95 * nostril ** 3
      }
      // 頬まで裂けて笑う口。上下の縁から、欠けた岩が歯のように並ぶ
      const half = 1 - (x / 0.6) ** 2
      if (half <= 0) continue
      const lip = -0.5 + 0.62 * x * x
      const open = 0.125 * half ** 0.6
      const v = (y - lip) / open
      const row = Math.floor(x * 17 + (v > 0 ? 0 : 0.5) + 100)
      const across = Math.abs((x * 17 + (v > 0 ? 0 : 0.5) + 100) % 1 - 0.5) * 2
      const tooth = 0.62 - (0.34 + 0.24 * coarse[(row * 9173) % count]) * (1 - across ** 2.4)
      if (Math.abs(v) < 1) {
        const rock = smooth(tooth, tooth + 0.12, Math.abs(v)) * smooth(1, 0.86, across)
        height[n] += 0.03 * rock * Math.sqrt(1 - across * across) - 0.09 * smooth(1, 0.8, Math.abs(v)) * (1 - rock * 0.8)
        albedo[n] = 0.006 + rock * (0.5 + (fine[n] - 0.5) * 0.4)
      } else height[n] += 0.045 * Math.exp(-(((Math.abs(v) - 1.25) / 0.35) ** 2)) * clamp01(half * 3)
    }
  }

  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('月の絵の 2D Canvas を初期化できませんでした')
  const image = ctx.createImageData(size, size)
  const slope = size / 4
  const toByte = (v: number): number => 255 * clamp01(v) ** (1 / 2.2)
  for (let j = 1; j < size - 1; j++) {
    for (let i = 1; i < size - 1; i++) {
      const n = j * size + i
      const [x, y] = [at(i), -at(j)]
      // 縁の外側も、縁の色を延ばして塗る
      const r = Math.max(Math.sqrt(x * x + y * y), 1e-6)
      const k = Math.min(1, 0.985 / r)
      const [sx, sy] = [x * k, y * k]
      const z = Math.sqrt(1 - sx * sx - sy * sy)
      const source = k < 1 ? Math.floor(((1 - sy) / 2) * size) * size + Math.floor(((sx + 1) / 2) * size) : n
      const dx = (height[source + 1] - height[source - 1]) * slope * RELIEF
      const dy = (height[source - size] - height[source + size]) * slope * RELIEF
      const [nx, ny, nz] = [sx - dx * z, sy - dy * z, z]
      const length = Math.sqrt(nx * nx + ny * ny + nz * nz)
      const light = Math.max((nx * SUN[0] + ny * SUN[1] + nz * SUN[2]) / length, 0)
      // 月面は、縁まで明るさが落ちにくい
      const shade = (light / (light + Math.max(nz / length, 0.12))) * 1.3 * smooth(0, 0.12, light)
      const value = Math.max(albedo[source], 0) * shade
      image.data[n * 4] = toByte(value)
      image.data[n * 4 + 1] = toByte(value * 0.965)
      image.data[n * 4 + 2] = toByte(value * 0.9)
      image.data[n * 4 + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  const picture = new CanvasTexture(canvas)
  picture.colorSpace = SRGBColorSpace
  picture.anisotropy = 8
  return picture
}

/** 天文台の夜空の月。正面は +Z。ANM-54 では、地形が顔になって近づいてくる。 */
export function createMoon(radius: number): Moon {
  const object = markDynamic(new Group())
  const target = new Group()
  const terrain = bake('月', () => createTerrain(1024))
  const [plain, face] = [false, true].map((grinning) => {
    const material = new MeshBasicNodeMaterial({ map: bake('月', () => createMoonPicture(1024, grinning, terrain)), fog: false })
    return addMesh(target, new CircleGeometry(radius, 96), material)
  })
  // 薄い雲と空気に滲む光
  const haze = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false })
  const fade = uv().sub(0.5).length().mul(2).oneMinus().max(0)
  haze.colorNode = color(0xc9d2e6).mul(fade.pow(2.6).mul(0.34))
  const halo = addMesh(object, new PlaneGeometry(radius * 5.2, radius * 5.2), haze, [0, 0, -radius * 0.05])
  object.add(target)
  const show = (corrupted: boolean): void => {
    plain.visible = !corrupted
    face.visible = corrupted
  }
  show(false)
  return {
    object,
    target,
    setCorrupted: show,
    update(seconds) {
      const scale = seconds === null ? 1 : 1 + 0.9 * clamp01(seconds / ANOMALY_TIMING.moonSeconds)
      target.scale.setScalar(scale)
      halo.scale.setScalar(scale)
    },
  }
}
