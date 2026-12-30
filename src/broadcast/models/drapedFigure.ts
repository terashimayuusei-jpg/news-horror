import { Color, DataTexture, DataUtils, DoubleSide, HalfFloatType, LinearFilter, Mesh, MeshLambertNodeMaterial, MeshStandardNodeMaterial, type Node, PlaneGeometry, RedFormat, type Texture } from 'three/webgpu'
import { cos, float, mix, positionGeometry, sin, smoothstep, texture, transformNormalToView, uniform, vec2, vec3 } from 'three/tsl'
import { bake } from '../../core/profiler.ts'
import { getFaceMap } from './faceMap.ts'

type Limb = readonly [x0: number, y0: number, x1: number, y1: number, radius: number, depth: number]

/** 布の裏に立つ人の範囲（m。原点は足元の中央） */
const FIGURE = { width: 1.04, height: 1.76, cell: 0.004, face: { y: 1.5, tall: 0.3, depth: 0.112 } } as const

const both = (limbs: readonly Limb[]): Limb[] => limbs.flatMap(([x0, y0, x1, y1, r, d]): Limb[] => [[x0, y0, x1, y1, r, d], [-x0, y0, -x1, y1, r, d]])

/** 体を、丸い棒の集まりで表す。両手を顔の横へ上げ、掌を布に押し付けている */
const LIMBS: readonly Limb[] = [
  [0, 1.49, 0, 1.56, 0.088, 0.07], [0, 1.42, 0, 1.3, 0.055, 0.045],
  [0, 1.25, 0, 0.98, 0.128, 0.07], [0, 0.93, 0, 0.88, 0.125, 0.046],
  ...both([
    [0, 1.3, 0.165, 1.27, 0.06, 0.06],
    [0.085, 0.82, 0.1, 0.5, 0.066, 0.046], [0.1, 0.44, 0.105, 0.1, 0.045, 0.028],
    [0.19, 1.27, 0.29, 1.05, 0.042, 0.055], [0.29, 1.05, 0.31, 1.3, 0.033, 0.075],
  ]),
]

/** 掌と指。張りついた布に形が残るよう、体よりぼかさない */
const HANDS: readonly Limb[] = [
  ...both([
    [0.31, 1.33, 0.312, 1.385, 0.04, 0.105],
    [0.287, 1.405, 0.274, 1.478, 0.0095, 0.105], [0.303, 1.41, 0.299, 1.497, 0.0098, 0.108], [0.32, 1.408, 0.327, 1.487, 0.0095, 0.105], [0.336, 1.398, 0.353, 1.46, 0.0082, 0.1],
    [0.278, 1.345, 0.24, 1.402, 0.0112, 0.1],
  ]),
]

/** 人の形に張った布の高さ（m）。間は、膜のように引きつれる */
function createBodyMap(): Texture {
  const { width, height, cell } = FIGURE
  const [columns, rows] = [Math.round(width / cell), Math.round(height / cell)]
  /** 棒の集まりを、間に膜を張った高さにする。power が大きいほど、棒の形が残る */
  const stretch = (limbs: readonly Limb[], power: number): Float32Array => {
    const out = new Float32Array(columns * rows)
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        const [x, y] = [(i + 0.5) * cell - width / 2, (j + 0.5) * cell]
        let sum = 0
        for (const [x0, y0, x1, y1, radius, depth] of limbs) {
          const [dx, dy] = [x1 - x0, y1 - y0]
          const t = Math.min(Math.max(((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy), 0), 1)
          const away = Math.hypot(x - x0 - dx * t, y - y0 - dy * t)
          const slack = 0.014 + radius * 0.5
          const lift = away < radius ? 0.6 + 0.4 * Math.sqrt(1 - (away / radius) ** 2) : 0.6 * Math.exp((radius - away) / slack)
          sum += (lift * depth) ** power
        }
        out[j * columns + i] = sum ** (1 / power)
      }
    }
    return out
  }
  /** 布の厚みと張りの分だけ、段差をならす。reach は、ならす幅の半分（画素） */
  const soften = (source: Float32Array, reach: number): Float32Array => {
    let from = source
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 0], [0, 1]]) {
      const to = new Float32Array(from.length)
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < columns; i++) {
          let sum = 0
          for (let k = -reach; k <= reach; k++) sum += from[Math.min(Math.max(j + k * dy, 0), rows - 1) * columns + Math.min(Math.max(i + k * dx, 0), columns - 1)]
          to[j * columns + i] = sum / (reach * 2 + 1)
        }
      }
      from = to
    }
    return from
  }
  const [trunk, palms] = [soften(stretch(LIMBS, 4), 4), soften(stretch(HANDS, 5), 1)]
  const data = new Uint16Array(columns * rows)
  for (let i = 0; i < data.length; i++) data[i] = DataUtils.toHalfFloat((trunk[i] ** 5 + palms[i] ** 5) ** 0.2)
  const map = new DataTexture(data, columns, rows, RedFormat, HalfFloatType)
  map.minFilter = LinearFilter
  map.magFilter = LinearFilter
  // 1画素が2バイトなので、1行が4の倍数にならない幅もある
  map.unpackAlignment = 2
  map.needsUpdate = true
  return map
}

let baked: Texture | null = null

interface DrapeOptions {
  /** 布の幅と高さ（m）。原点は、上の縁の中央 */
  size: readonly [number, number]
  /** 縦横の分割数 */
  segments: readonly [number, number]
  /** 布の上の縁から、裏に立つ人の足元までの深さ（m）と、人の大きさの倍率 */
  drop: number
  scale: number
  /** 人のいない所の、布の襞（m）。p は布の上の位置 */
  folds(p: Node<'vec2'>): Node<'float'>
  /** 押された所で、襞が伸びる度合い（0〜1） */
  taut: number
  tint: number
  /** 布の織り目の絵と、1枚分の長さ（m）・濃さ（0〜1） */
  weave?: { map: Texture; tile: number; level: number }
  /** 縁を折り返して縫った跡を付けるか */
  hemmed?: boolean
  /** 部屋で使うときは、つやの計算を省く */
  matte: boolean
}

export interface DrapedFigure {
  mesh: Mesh
  /** press は押す強さ、at は布の中央からの横のずれ（m）、mouth は口の開き、shade は日に透ける影の濃さ（どれも 0〜1。at を除く）。stretch は布の広げ方（1 で全幅。人の形は縮まない） */
  set(pose: { press: number; at: number; mouth: number; shade: number; stretch?: number }): void
}

/** ANM-86: 裏に誰もいないのに、人の形に膨らむ布。物干しのシーツと、放置した後の自室のカーテンで使う。 */
export function createDrapedFigure({ size: [w, h], segments, drop, scale, folds, taut, tint, weave, hemmed = false, matte }: DrapeOptions): DrapedFigure {
  const body = (baked ??= bake('布に浮く人の形', createBodyMap))
  const face = getFaceMap()
  const [press, at, mouth, shade, stretch] = [uniform(0), uniform(0), uniform(0), uniform(0), uniform(1)]
  const { width, height, face: head } = FIGURE
  const inside = (p: Node<'vec2'>): Node<'vec2'> => p.mul(vec2(stretch, 1)).sub(vec2(at, -drop)).div(scale)
  /** 裏の人の高さ（m） */
  const figure = (p: Node<'vec2'>): Node<'float'> => {
    const q = inside(p)
    const uvs = q.div(vec2(width, height)).add(vec2(0.5, 0))
    const edge = smoothstep(0, 0.1, uvs.x).mul(smoothstep(1, 0.9, uvs.x)).mul(smoothstep(0, 0.05, uvs.y)).mul(smoothstep(1, 0.91, uvs.y))
    const flat = texture(body, uvs.clamp(0, 1)).level(float(0)).r.mul(edge)
    if (!face) return flat.mul(scale)
    const spot = q.sub(vec2(0, head.y)).div(vec2(head.tall * 0.7, head.tall)).add(0.5)
    const relief = texture(face, spot.clamp(0, 1)).level(float(0))
    // 顔の縁に段が立たないよう、頭の丸みとなめらかにつなぐ
    const near = flat.mul(0.55).add(0.0005)
    const front = mix(relief.r, relief.g, mouth).mul(head.depth)
    const lean = front.sub(flat).div(near).mul(0.5).add(0.5).clamp(0, 1)
    return mix(flat, front, lean).add(near.mul(lean).mul(lean.oneMinus())).mul(scale)
  }
  const surface = (p: Node<'vec2'>): Node<'float'> => {
    const pushed = figure(p).mul(press)
    // 押された所は張り、襞が消える
    return folds(p).mul(smoothstep(0, 0.05, pushed).mul(taut).oneMinus()).add(pushed)
  }
  const material = matte ? new MeshLambertNodeMaterial({ side: DoubleSide }) : new MeshStandardNodeMaterial({ side: DoubleSide, roughness: 0.9 })
  const p = positionGeometry.xy
  material.positionNode = positionGeometry.add(vec3(0, 0, surface(p)))
  const step = 0.003
  const [here, right, up] = [surface(p), surface(p.add(vec2(step, 0))), surface(p.add(vec2(0, step)))]
  material.normalNode = transformNormalToView(vec3(here.sub(right).div(step), here.sub(up).div(step), 1).normalize())
  // 日に透けて映る、人の影。縁は、布から離れているほどぼける
  const cast = smoothstep(0.006, 0.034, figure(p)).mul(shade)
  const woven: Node<'vec3'> = weave ? mix(vec3(1), texture(weave.map, p.mul(vec2(stretch, 1)).div(weave.tile)).rgb.mul(1.25), weave.level) : vec3(1)
  /** 縁から d の所の縫い目。折り返した内側は、2枚重なって日を通しにくい */
  const hem = (d: Node<'float'>): Node<'float'> => smoothstep(0.034, 0.031, d).mul(0.09).add(smoothstep(0.0035, 0.001, d.sub(0.031).abs()).mul(0.2))
  const seams = hemmed ? hem(p.x.abs().negate().add(w / 2)).add(hem(p.y.add(h))).clamp(0, 0.3).oneMinus() : float(1)
  material.colorNode = vec3(...new Color(tint).toArray()).mul(woven).mul(seams).mul(cast.mul(0.62).oneMinus())
  const mesh = new Mesh(new PlaneGeometry(w, h, ...segments).translate(0, -h / 2, 0), material)
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  return {
    mesh,
    set(pose) {
      press.value = pose.press
      at.value = pose.at
      mouth.value = pose.mouth
      shade.value = pose.shade
      stretch.value = pose.stretch ?? 1
      mesh.scale.x = pose.stretch ?? 1
    },
  }
}

/** 風を受けて、下ほど大きく揺れる襞。clock は時刻、gust は風の強さ（0〜1） */
export const windFolds = (clock: Node<'float'>, gust: Node<'float'>, seed: number) => (p: Node<'vec2'>): Node<'float'> => {
  const low = p.y.negate().clamp(0, 3)
  const wave = sin(p.x.mul(5.1).add(p.y.mul(1.3)).sub(clock.mul(1.7)).add(seed)).mul(0.6).add(sin(p.x.mul(9.7).sub(p.y.mul(0.8)).sub(clock.mul(2.6)).add(seed * 2)).mul(0.28)).add(cos(p.y.mul(3.4).sub(clock.mul(2.1)).add(seed)).mul(0.3))
  // 洗濯ばさみの間でたるみ、そこから縦の襞が下りる
  const pinched = sin(p.x.mul(13.1).add(seed)).mul(0.011).mul(smoothstep(1.3, 0, low).add(0.35)).add(sin(p.x.mul(31).add(sin(low.mul(2.3)).mul(0.9)).add(seed * 3)).mul(0.0042))
  return wave.mul(low.mul(0.028).add(0.004)).mul(gust).add(low.mul(low).mul(gust).mul(0.03)).add(pinched)
}
