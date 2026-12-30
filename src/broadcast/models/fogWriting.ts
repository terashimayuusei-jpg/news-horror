import { DataTexture, LinearFilter, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type Vector3Tuple } from 'three/webgpu'
import { mx_noise_float, positionLocal, smoothstep, texture, uniform, uv, vec3 } from 'three/tsl'
import { bake } from '../../core/profiler.ts'
import { createRandom } from '../textures.ts'

type Point = readonly [x: number, y: number]

/** 指で書いたかな。1文字を 1×1 の枠に収め、左上を原点に、筆順どおりに通る点を並べる */
const KANA: Readonly<Record<string, readonly (readonly Point[])[]>> = {
  つ: [[[0.06, 0.36], [0.3, 0.26], [0.56, 0.21], [0.8, 0.29], [0.91, 0.47], [0.82, 0.67], [0.6, 0.81], [0.34, 0.88]]],
  ぎ: [
    [[0.12, 0.27], [0.4, 0.24], [0.7, 0.15]],
    [[0.1, 0.47], [0.42, 0.43], [0.78, 0.33]],
    [[0.35, 0.03], [0.46, 0.25], [0.6, 0.48], [0.72, 0.63]],
    [[0.23, 0.67], [0.2, 0.81], [0.35, 0.93], [0.58, 0.95], [0.75, 0.91]],
    [[0.82, 0.02], [0.89, 0.14]],
    [[0.95, -0.03], [1.02, 0.09]],
  ],
  は: [
    [[0.14, 0.1], [0.09, 0.36], [0.1, 0.67], [0.17, 0.92], [0.25, 0.78]],
    [[0.36, 0.32], [0.62, 0.32], [0.95, 0.26]],
    [[0.69, 0.06], [0.7, 0.35], [0.71, 0.62], [0.68, 0.82], [0.54, 0.93], [0.39, 0.89], [0.37, 0.76], [0.5, 0.69], [0.7, 0.73], [0.96, 0.92]],
  ],
  そ: [
    [[0.22, 0.13], [0.5, 0.12], [0.76, 0.08]],
    [[0.76, 0.08], [0.46, 0.29], [0.08, 0.5]],
    [[0.08, 0.5], [0.5, 0.45], [0.94, 0.39]],
    [[0.94, 0.39], [0.64, 0.5], [0.47, 0.67], [0.51, 0.85], [0.77, 0.94]],
  ],
  っ: [[[0.34, 0.42], [0.5, 0.34], [0.68, 0.32], [0.84, 0.38], [0.89, 0.51], [0.82, 0.64], [0.66, 0.74], [0.5, 0.78]]],
  ち: [
    [[0.12, 0.27], [0.5, 0.24], [0.88, 0.15]],
    [[0.46, 0.03], [0.37, 0.29], [0.22, 0.58], [0.45, 0.46], [0.7, 0.46], [0.86, 0.6], [0.8, 0.79], [0.6, 0.91], [0.34, 0.95]],
  ],
  い: [[[0.14, 0.2], [0.11, 0.46], [0.19, 0.73], [0.31, 0.83], [0.38, 0.68]], [[0.7, 0.26], [0.85, 0.42], [0.9, 0.63]]],
  た: [
    [[0.06, 0.28], [0.35, 0.26], [0.64, 0.19]],
    [[0.38, 0.05], [0.31, 0.4], [0.2, 0.69], [0.06, 0.96]],
    [[0.54, 0.48], [0.72, 0.45], [0.92, 0.43]],
    [[0.52, 0.7], [0.5, 0.83], [0.62, 0.93], [0.8, 0.94], [0.97, 0.89]],
  ],
}

/** 開いた右手。掌の中心を原点に、指の長さを含めて約 1 の高さで描く。[点, 太さの半分] */
const PALM: readonly (readonly [readonly Point[], number])[] = [
  [[[-0.12, 0.12], [0.1, 0.1], [0.12, 0.28], [-0.1, 0.3]], 0.13],
  [[[-0.2, -0.04], [-0.29, -0.4]], 0.052],
  [[[-0.07, -0.08], [-0.09, -0.52]], 0.056],
  [[[0.06, -0.07], [0.09, -0.5]], 0.055],
  [[[0.18, 0], [0.28, -0.34]], 0.047],
  [[[-0.24, 0.24], [-0.42, 0.02]], 0.058],
]

export interface Writing {
  /** 縦書きの1文字ずつ。at は枠の左上、size は枠の一辺（m。面の左上が原点で、Y は下向き） */
  letters: readonly { char: string; at: Point; size: number }[]
  /** 書き終えた後に叩き付けられる手のひら。中心と高さ（m） */
  palm: { at: Point; size: number; turn: number } | null
}

/** 書く順番のうち、文字に使う割合。残りは、垂れるしずくと手のひらに使う */
const LETTERS_END = 0.72

/** 書き順と線の濃さを焼いた絵。R は書かれる順番（0〜1）、G は線の濃さ。 */
function bakeWriting({ letters, palm }: Writing, [w, h]: Point, seed: number): DataTexture {
  const scale = 512 / Math.max(w, h)
  const [columns, rows] = [Math.round(w * scale), Math.round(h * scale)]
  const [order, cover] = [new Float32Array(columns * rows).fill(1), new Float32Array(columns * rows)]
  const random = createRandom(seed)
  /** 1点を、触れた指の太さで写す。先に触れた順番を残す */
  const stamp = (x: number, y: number, radius: number, at: number, strength: number): void => {
    const [px, py, r] = [x * scale, y * scale, radius * scale]
    const reach = r * 1.7
    for (let j = Math.max(0, Math.floor(py - reach)); j <= Math.min(rows - 1, py + reach); j++) {
      for (let i = Math.max(0, Math.floor(px - reach)); i <= Math.min(columns - 1, px + reach); i++) {
        const away = Math.hypot(i - px, j - py) / r
        const level = strength * Math.min(1, Math.max(0, (1.35 - away) / 0.5))
        const k = j * columns + i
        if (away < 1.7 && (cover[k] < 0.02 || at < order[k])) order[k] = Math.min(order[k], at)
        if (level > cover[k]) cover[k] = level
      }
    }
  }
  /** 点をなめらかに結んで、from から to の順番で書く */
  const write = (points: readonly Point[], radius: number, from: number, to: number, strength: number): void => {
    const at = (k: number): Point => points[Math.min(Math.max(k, 0), points.length - 1)]
    const steps = (points.length - 1) * 60
    for (let s = 0; s <= steps; s++) {
      const x = (s / steps) * (points.length - 1)
      const i = Math.min(Math.floor(x), points.length - 2)
      const f = x - i
      const spline = (axis: 0 | 1): number => {
        const [a, b, c, d] = [at(i - 1)[axis], at(i)[axis], at(i + 1)[axis], at(i + 2)[axis]]
        return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
      }
      stamp(spline(0), spline(1), radius * (0.93 + 0.07 * Math.sin(s * 0.13 + seed)), from + (to - from) * (s / steps), strength)
    }
  }

  const strokes = letters.flatMap(({ char, at: [x, y], size }) => KANA[char].map((points) => ({ size, points: points.map(([px, py]): Point => [x + px * size + (random() - 0.5) * size * 0.02, y + py * size + (random() - 0.5) * size * 0.02]) })))
  const drips: { from: Point; at: number; long: number; radius: number }[] = []
  for (const [i, { points, size }] of strokes.entries()) {
    const [from, to] = [(i / strokes.length) * LETTERS_END, ((i + 0.86) / strokes.length) * LETTERS_END]
    write(points, size * 0.044, from, to, 1)
    // 線の終わりと低い所に水が溜まり、垂れていく
    const low = points.reduce((a, b) => (b[1] > a[1] ? b : a))
    if (random() < 0.72) drips.push({ from: low, at: to, long: size * (0.25 + random() * 0.95), radius: size * (0.012 + random() * 0.01) })
  }
  if (palm) {
    const { at: [x, y], size, turn } = palm
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
    for (const [points, radius] of PALM) write(points.map(([px, py]): Point => [x + (px * cos - py * sin) * size, y + (px * sin + py * cos) * size]), radius * size, LETTERS_END + 0.06, LETTERS_END + 0.061, 0.94)
    for (const px of [-0.16, 0.02, 0.2]) drips.push({ from: [x + px * size, y + 0.4 * size], at: LETTERS_END + 0.07, long: size * (0.3 + random() * 0.6), radius: size * 0.016 })
  }
  for (const { from: [x, y], at, long, radius } of drips) write([[x, y], [x + (random() - 0.5) * 0.006, y + long * 0.5], [x + (random() - 0.5) * 0.008, y + long]], radius, at + 0.03, Math.min(at + 0.27, 0.995), 0.8)

  const data = new Uint8Array(columns * rows * 4)
  for (let k = 0; k < order.length; k++) data.set([order[k] * 255, cover[k] * 255, 0, 255], k * 4)
  const map = new DataTexture(data, columns, rows)
  map.magFilter = LinearFilter
  map.minFilter = LinearFilter
  map.needsUpdate = true
  return map
}

export interface FogGlass {
  mesh: Mesh
  /** fog はガラスの曇り、progress は書き進んだ割合（いずれも 0〜1） */
  set(fog: number, progress: number): void
}

/** ANM-80: 曇った窓ガラスと、そこへ指で書かれていく字。居間の窓と、放置した後の自室の窓で使う。tone は曇りの色。原点は面の中央。 */
export function createFogGlass(size: Point, writing: Writing, tone: Vector3Tuple, seed: number): FogGlass {
  const map = bake('曇り窓の字', () => bakeWriting(writing, size, seed))
  const [fog, progress] = [uniform(0), uniform(0)]
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false })
  // 絵は、左上から下へ並べてある
  const drawn = texture(map, uv().flipY())
  // 下ほど濃く曇り、粒の大きさにムラがある。所々、しずくの通った跡が残る
  const at = positionLocal
  // 指の拭い方にはムラがあり、線の縁は揃わない
  const wiped = smoothstep(0.28, 0.66, drawn.g.add(mx_noise_float(at.mul(48).add(seed)).mul(0.2)))
  const written = wiped.mul(smoothstep(drawn.r.sub(0.004), drawn.r.add(0.004), progress))
  const mottle = mx_noise_float(at.mul(4.5).add(seed)).mul(0.6).add(mx_noise_float(at.mul(21)).mul(0.4)).mul(0.5).add(0.5)
  const grain = mx_noise_float(at.mul(260)).mul(0.5).add(0.5)
  const trail = smoothstep(0.42, 0.62, mx_noise_float(vec3(at.x.mul(46), at.y.mul(1.7), seed)))
  const height = uv().y
  const thick = mottle.mul(0.16).add(height.oneMinus().mul(0.2)).add(0.6).sub(trail.mul(0.2)).mul(grain.mul(0.22).add(0.86))
  // 拭われた縁に寄った水が、わずかに光る
  const bead = smoothstep(0.08, 0.4, written).mul(smoothstep(0.9, 0.5, written))
  material.colorNode = vec3(...tone).mul(mottle.mul(0.16).add(0.88)).mul(bead.mul(0.5).add(1))
  material.opacityNode = thick.mul(written.mul(0.9).oneMinus()).add(bead.mul(0.14)).mul(fog).clamp(0, 1)
  const mesh = new Mesh(new PlaneGeometry(...size), material)
  mesh.raycast = () => {}
  return {
    mesh,
    set(level, part) {
      fog.value = level
      progress.value = part
    },
  }
}
