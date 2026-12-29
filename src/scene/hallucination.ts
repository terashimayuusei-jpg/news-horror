import {
  DataTexture,
  DataUtils,
  FloatType,
  Group,
  HalfFloatType,
  LinearFilter,
  type Mesh,
  MeshStandardNodeMaterial,
  NearestFilter,
  type Node,
  PlaneGeometry,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  RGFormat,
  type Texture,
  Vector3,
  Vector4,
} from 'three/webgpu'
import { color, cos, exp, float, fract, mix, normalize, positionGeometry, positionWorld, screenUV, select, sin, smoothstep, step, texture, time as timeNode, transformNormalToView, uniform, vec2, vec3 } from 'three/tsl'
import { QUALITY } from '../broadcast/broadcastConfig.ts'
import { addMesh, type Vec3 } from '../broadcast/kit.ts'
import { createFaceRelief } from '../broadcast/models/characters.ts'
import { createRandom, getNoise } from '../broadcast/textures.ts'
import { bake } from '../core/profiler.ts'
import type { NoiseVolume } from './noiseVolume.ts'
import { ROOM, WINDOW } from './room.ts'
import { TILE } from './roomSurfaces.ts'

/** ANM-34 の結末で、壁に現れるものの量と強さ。長さは m */
const HALLUCINATION = {
  /** 1平方メートルあたりの目の数と、目の幅（最小・最大） */
  density: 11,
  eyeWidth: [0.1, 0.4],
  /** 目の位置を引く表の細かさ（1m あたり） */
  resolution: 220,
  /** 壁の模様（筋）の深さと、息をする膨らみ、浮き出る顔の高さ */
  groove: 0.0034,
  breath: 0.05,
  face: 0.2,
  /** 最後に壁が迫る距離 */
  swell: 0.95,
  /** 目の周りの色 */
  flesh: 0x5c2a24,
  /** 暗がりでも目だけが見える明るさ */
  glow: 0.13,
  /** 見つめると目が閉じる、視界の中央の範囲（画面の高さを1とした半径） */
  shy: [0.2, 0.42],
  /** 目が見る先（プレイヤーの頭） */
  viewer: [0, 1.1, 0.5],
} as const

/** 壁1枚。X・Y は壁の中心を原点とする位置 */
interface Side {
  size: readonly [number, number]
  at: Vec3
  turn: Vec3
  /** 浮き出る顔の位置（X, Y）・高さ・傾き（ラジアン） */
  faces: readonly (readonly [number, number, number, number])[]
  /** 窓の範囲（X の最小・最大、Y の最小・最大） */
  hole?: readonly [number, number, number, number]
}

export interface HallucinationState {
  /** 壁の模様の強さ・目の広がり・顔の浮き出し（0〜1） */
  level: number
  eyes: number
  faces: number
  /** 見つめても目が閉じなくなった度合いと、壁の迫り（0〜1） */
  stare: number
  press: number
}

export interface Hallucination {
  object: Group
  update(state: HallucinationState): void
}

/** 縦を少し縮めた距離。目の並びと、目を囲む筋の両方で使う */
const FLATTEN = 1.45

/** 壁の各点から、いちばん近い目の中心・幅の半分・乱数を引く表。 */
function scatterEyes({ size: [w, h], hole, faces }: Side, seed: number): Texture {
  const { density, eyeWidth, resolution } = HALLUCINATION
  const random = createRandom(seed)
  const eyes: Vector4[] = []
  const goal = Math.round(w * h * density)
  for (let i = 0; eyes.length < goal && i < goal * 80; i++) {
    const half = (eyeWidth[0] + (eyeWidth[1] - eyeWidth[0]) * random() ** 2.4) / 2
    const eye = new Vector4((random() - 0.5) * w, (random() - 0.5) * h, half, random())
    if (hole && eye.x > hole[0] - half - 0.12 && eye.x < hole[1] + half && eye.y > hole[2] - half && eye.y < hole[3] + half) continue
    // 浮き出る顔には、目を重ねない
    if (faces.some(([x, y, tall]) => Math.hypot((eye.x - x) / 0.36, (eye.y - y) / 0.5) < tall + half * 1.6)) continue
    if (eyes.some((other) => Math.hypot(other.x - eye.x, (other.y - eye.y) * FLATTEN) < other.z + eye.z)) continue
    eyes.push(eye)
  }
  const [columns, rows] = [Math.round(w * resolution), Math.round(h * resolution)]
  const data = new Float32Array(columns * rows * 4)
  const toX = (i: number): number => ((i + 0.5) / columns - 0.5) * w
  const toY = (j: number): number => ((j + 0.5) / rows - 0.5) * h
  // 全部の目と比べると遅いので、区画ごとに、いちばん近くなりうる目だけへ絞る
  const block = 16
  const reach = Math.hypot(((block / 2) * w) / columns, ((block / 2) * h * FLATTEN) / rows)
  for (let top = 0; top < rows; top += block) {
    for (let left = 0; left < columns; left += block) {
      const [cx, cy] = [toX(left + block / 2 - 0.5), toY(top + block / 2 - 0.5)]
      const away = eyes.map((eye) => Math.hypot(cx - eye.x, (cy - eye.y) * FLATTEN))
      const limit = Math.min(...eyes.map((eye, k) => (away[k] + reach) / eye.z))
      const near = eyes.filter((eye, k) => (away[k] - reach) / eye.z <= limit)
      for (let j = top; j < Math.min(top + block, rows); j++) {
        for (let i = left; i < Math.min(left + block, columns); i++) {
          const [x, y] = [toX(i), toY(j)]
          let nearest = near[0]
          let shortest = Infinity
          for (const eye of near) {
            const [dx, dy] = [x - eye.x, (y - eye.y) * FLATTEN]
            const distance = (dx * dx + dy * dy) / (eye.z * eye.z)
            if (distance >= shortest) continue
            nearest = eye
            shortest = distance
          }
          nearest.toArray(data, (j * columns + i) * 4)
        }
      }
    }
  }
  const table = new DataTexture(data, columns, rows, RGBAFormat, FloatType)
  table.minFilter = NearestFilter
  table.magFilter = NearestFilter
  table.needsUpdate = true
  return table
}

/** 顔の起伏を、口を閉じた姿（R）と開いた姿（G）で持つ表。 */
function createFaceMap(): Texture | null {
  const relief = createFaceRelief()
  if (!relief) return null
  const { width, height, closed, open } = relief
  const data = new Uint16Array(width * height * 2)
  for (let i = 0; i < width * height; i++) data.set([DataUtils.toHalfFloat(closed[i]), DataUtils.toHalfFloat(open[i])], i * 2)
  const map = new DataTexture(data, width, height, RGFormat, HalfFloatType)
  map.minFilter = LinearFilter
  map.magFilter = LinearFilter
  map.needsUpdate = true
  return map
}

/** 筋の流れを決める、継ぎ目のないなだらかなムラ（0〜1）。毎フレーム計算すると重いので、1枚に焼いて重ねる。 */
function createStreamMap(): Texture {
  const { coarse } = getNoise(QUALITY.textureSize)
  const [source, size, reach] = [QUALITY.textureSize, 256, 5]
  const step = source / size
  const data = new Uint16Array(size * size)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let sum = 0
      for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) sum += coarse[((j * step + y + source) % source) * source + ((i * step + x + source) % source)]
      data[j * size + i] = DataUtils.toHalfFloat(sum / (reach * 2 + 1) ** 2)
    }
  }
  const map = new DataTexture(data, size, size, RedFormat, HalfFloatType)
  map.wrapS = RepeatWrapping
  map.wrapT = RepeatWrapping
  map.minFilter = LinearFilter
  map.magFilter = LinearFilter
  map.needsUpdate = true
  return map
}

/**
 * 部屋の壁が、息をし、模様を流し、目を開き、顔を押し出す。
 * 同じ壁紙を貼った板を重ね、頂点の膨らみと、高さの傾きから求めた向きだけで見せる。
 */
export function createHallucination(noiseAt: NoiseVolume, wallpaper: Texture): Hallucination {
  const object = new Group()
  const [level, eyes, faces, stare, press] = [uniform(0), uniform(0), uniform(0), uniform(0), uniform(0)]
  const faceMap = bake('壁の幻覚', createFaceMap)
  const streamMap = bake('壁の幻覚', createStreamMap)
  const depth = ROOM.frontZ - ROOM.backZ
  const [half, middle, middleZ, gap] = [ROOM.width / 2, ROOM.height / 2, (ROOM.frontZ + ROOM.backZ) / 2, 0.006]
  const hole = [WINDOW.x - WINDOW.width / 2, WINDOW.x + WINDOW.width / 2, WINDOW.y - WINDOW.height / 2 - middle, WINDOW.y + WINDOW.height / 2 - middle] as const
  const sides: readonly Side[] = [
    { size: [ROOM.width, ROOM.height], at: [0, middle, ROOM.backZ + gap], turn: [0, 0, 0], hole, faces: [[-0.3, 0.42, 0.52, 0.12], [0.42, 0.45, 0.46, -0.18], [-1.2, 0.3, 0.56, -0.1]] },
    { size: [depth, ROOM.height], at: [-half + gap, middle, middleZ], turn: [0, Math.PI / 2, 0], faces: [[0.66, 0.24, 0.74, 0.12], [0.12, 0.46, 0.6, -0.2], [1.3, 0.42, 0.62, 0.05]] },
    { size: [depth, ROOM.height], at: [half - gap, middle, middleZ], turn: [0, -Math.PI / 2, 0], faces: [[-0.66, 0.24, 0.74, -0.1], [-0.1, 0.46, 0.58, 0.18], [-1.3, 0.05, 0.62, -0.04]] },
    { size: [ROOM.width, depth], at: [0, ROOM.height - gap, middleZ], turn: [Math.PI / 2, 0, 0], faces: [[0.2, -1.05, 0.7, 0], [-0.85, -0.6, 0.62, 0.3], [1, -0.4, 0.62, -0.2]] },
  ]

  const meshes = sides.map((side, n): Mesh => {
    const { size } = side
    const table = bake('壁の幻覚', () => scatterEyes(side, 340 + n))
    const span = vec2(...size)
    const clock = timeNode.mul(0.12).add(n * 5)
    const streamAt = (at: Node<'vec2'>): Node<'float'> => texture(streamMap, at).level(float(0)).r

    /** 遠目にも分かる起伏（m）: 息・浮き出る顔・迫ってくる膨らみ */
    const bulk = (p: Node<'vec2'>): Node<'float'> => {
      const wave = sin(p.x.mul(2.3).add(timeNode.mul(0.41)).add(n)).mul(sin(p.y.mul(2.9).sub(timeNode.mul(0.53)).add(n * 2))).mul(0.5).add(0.5)
      const inhale = sin(timeNode.mul(1.25).add(p.x.mul(1.4)).add(n)).mul(0.5).add(0.5)
      let total: Node<'float'> = wave.mul(inhale.mul(0.65).add(0.35)).mul(level).mul(HALLUCINATION.breath)
      const edge = p.div(span).mul(2)
      const pillow = edge.x.pow(2).oneMinus().mul(edge.y.pow(2).oneMinus()).max(0).pow(0.6)
      total = total.add(pillow.mul(wave.mul(0.5).add(0.7)).mul(press).mul(HALLUCINATION.swell))
      if (!faceMap) return total
      for (const [i, [x, y, tall, tilt]] of side.faces.entries()) {
        // 壁の裏を這うように、少しずつ動く
        const crawl = vec2(sin(clock.mul(3.1).add(i * 2.4)), cos(clock.mul(2.3).add(i * 1.7))).mul(0.05)
        const local = p.sub(vec2(x, y)).sub(crawl)
        const turned = vec2(local.x.mul(Math.cos(tilt)).add(local.y.mul(Math.sin(tilt))), local.y.mul(Math.cos(tilt)).sub(local.x.mul(Math.sin(tilt))))
        const found = texture(faceMap, turned.div(vec2(tall * 0.7, tall)).add(0.5)).level(float(0))
        // それぞれが別の調子で、何かを喋り続けている
        const talk = sin(timeNode.mul(7.3 + i * 1.9).add(n * 2 + i)).mul(sin(timeNode.mul(2.7 + i).add(i * 4))).mul(0.5).add(0.5)
        const emerged = smoothstep(i * 0.22, i * 0.22 + 0.5, faces)
        total = total.add(mix(found.r, found.g, talk).mul(emerged).mul(HALLUCINATION.face * (tall / 0.6)))
      }
      return total
    }

    /** いちばん近い目。at は幅の半分を1とした位置、ring は目を囲む筋の距離 */
    const eyeAt = (p: Node<'vec2'>) => {
      const found = texture(table, p.div(span).add(0.5)).level(float(0))
      const [size01, seed] = [found.z, found.w]
      const offset = p.sub(found.xy).div(size01)
      const tilt = seed.sub(0.5).mul(1.2)
      const at = vec2(offset.x.mul(cos(tilt)).add(offset.y.mul(sin(tilt))), offset.y.mul(cos(tilt)).sub(offset.x.mul(sin(tilt))))
      const order = fract(seed.mul(57.31)).mul(0.8)
      const born = smoothstep(order, order.add(0.2), eyes)
      return { center: found.xy, size: size01, seed, at, ring: offset.mul(vec2(1, FLATTEN)).length(), born }
    }
    type Eye = ReturnType<typeof eyeAt>
    // 見つめると閉じ、視界の端でだけ開いている。やがて、見つめても閉じなくなる
    const aside = screenUV.sub(0.5).mul(vec2(16 / 9, 1)).length()
    const openness = ({ seed, born }: Eye): Node<'float'> => {
      const blink = smoothstep(0.03, 0.07, fract(timeNode.mul(seed.mul(0.13).add(0.12)).add(seed.mul(31))))
      return born.mul(smoothstep(HALLUCINATION.shy[0], HALLUCINATION.shy[1], aside).max(stare)).mul(blink)
    }
    /** まぶたの縁からの距離。目の内側が正 */
    const insetOf = ({ at }: Eye, open: Node<'float'>): Node<'float'> => at.x.pow(2).oneMinus().mul(open).mul(at.y.step(0).mul(-0.2).add(0.68)).sub(at.y.abs())
    /** まぶたの線は、目尻と目頭で消える */
    const withinLids = ({ at }: Eye): Node<'float'> => smoothstep(1, 0.72, at.x.abs())

    /** 壁の表面の細かい起伏（m）: 流れる筋・目の膨らみ・まぶた */
    const detail = (p: Node<'vec2'>, eye: Eye, open: Node<'float'>, inset: Node<'float'>): Node<'float'> => {
      const stream = streamAt(p.mul(0.36).add(vec2(clock.mul(0.17), clock.mul(0.06)))).add(streamAt(p.mul(0.27).add(0.37).sub(vec2(clock.mul(0.07), clock.mul(0.13))))).sub(1).mul(9)
      // 目の並びから生まれた筋が、目を中心に渦を巻く
      const phase = stream.mul(3.4).add(eye.ring.mul(eyes.mul(11).add(3))).sub(timeNode.mul(1.5))
      const ridge = sin(phase).add(sin(phase.mul(2.07).add(1)).mul(0.35))
      const strength = level.mul(smoothstep(0.25, 0.7, eye.ring).mul(0.75).add(0.25))
      const lump = exp(eye.ring.pow(2).mul(-2.4)).mul(eye.size).mul(0.3).mul(eye.born)
      const rim = exp(inset.div(0.11).pow(2).negate()).mul(eye.size).mul(0.075).mul(smoothstep(0.02, 0.3, open)).mul(withinLids(eye))
      const skin = ridge.mul(strength).mul(HALLUCINATION.groove).add(lump).add(rim)
      // 眼球は、まぶたの奥で丸く濡れている
      const ball = eye.at.length().pow(2).mul(0.5).oneMinus().max(0).sqrt().mul(eye.size).mul(0.42).sub(eye.size.mul(0.14))
      return mix(skin, ball, smoothstep(0, 0.06, inset))
    }

    const material = new MeshStandardNodeMaterial()
    const p = positionGeometry.xy
    material.positionNode = positionGeometry.add(vec3(0, 0, bulk(p)))
    // 高さの傾きは、隣の画素との差から求める（高さを何度も計算すると重い）
    const eye = eyeAt(p)
    const open = openness(eye)
    const inset = insetOf(eye, open)
    const height = bulk(p).add(detail(p, eye, open, inset))
    const [px, py] = [p.dFdx(), p.dFdy()]
    const [hx, hy] = [height.dFdx(), height.dFdy()]
    const area = px.x.mul(py.y).sub(px.y.mul(py.x))
    const slope = vec2(hx.mul(py.y).sub(hy.mul(px.y)), hy.mul(px.x).sub(hx.mul(py.x))).div(area.abs().max(1e-9).mul(area.sign())).clamp(-3, 3)
    material.normalNode = transformNormalToView(normalize(vec3(slope.negate(), 1)))

    const inside = smoothstep(0, 0.05, inset)
    // 筋の底ほど暗く、目の周りは皮膚の色に変わる
    const flesh = exp(eye.ring.pow(2).mul(-1.7)).mul(eye.born).mul(0.85)
    const crease = smoothstep(0.12, 0, inset.abs()).mul(eye.born).mul(withinLids(eye)).mul(0.6)
    const stain = streamAt(p.mul(0.9).add(0.2)).sub(0.4).mul(0.7).mul(level).oneMinus()
    // 壁紙の模様は、後ろの壁と同じ位置に重ねる（room.ts の貼り方に合わせる）
    const { x: wx, y: wy, z: wz } = positionWorld
    const paper = texture(wallpaper, (side.turn[0] !== 0 ? vec2(wx, wz) : side.turn[1] === 0 ? vec2(wx, wy) : vec2(wz, wy)).div(TILE.wall)).rgb
    const skin = mix(paper, color(HALLUCINATION.flesh), flesh).mul(stain).mul(crease.oneMinus())
    // 瞳は、どの壁からもプレイヤーを追う
    const local = new Vector3(...HALLUCINATION.viewer).sub(new Vector3(...side.at))
    const [right, up] = side.turn[0] !== 0 ? [local.x, local.z] : side.turn[1] === 0 ? [local.x, local.y] : [-Math.sign(side.turn[1]) * local.z, local.y]
    const forward = side.turn[0] !== 0 ? -local.y : side.turn[1] === 0 ? local.z : Math.sign(side.turn[1]) * local.x
    const gaze = normalize(vec3(vec2(right, up).sub(eye.center), forward)).xy
    const tremor = vec2(sin(timeNode.mul(5.3).add(eye.seed.mul(90))).mul(sin(timeNode.mul(1.7).add(eye.seed.mul(40)))), sin(timeNode.mul(4.1).add(eye.seed.mul(70)))).mul(0.045)
    const q = eye.at.mul(vec2(1.7, 1.7)).sub(gaze.mul(vec2(0.55, 0.3))).sub(tremor)
    const r = q.length()
    const fibers = noiseAt(vec3(q.y.atan(q.x).mul(6), r.mul(3).add(eye.seed.mul(20)), 0), 2).mul(0.4).add(0.6)
    const veins = smoothstep(0.08, 0.36, noiseAt(vec3(eye.at.mul(vec2(3.2, 4.6)), eye.seed.mul(19)), 3)).mul(smoothstep(0.4, 1.3, r))
    const white = mix(vec3(0.8, 0.74, 0.64), vec3(0.5, 0.08, 0.06), veins.mul(0.85))
    const iris = mix(vec3(0.17, 0.085, 0.035).mul(fibers), vec3(0.015, 0.008, 0.008), smoothstep(0.34, 0.44, r))
    // 目の外では計算を省く
    const ball = select(inset.greaterThan(-0.01), mix(iris, white, smoothstep(0.41, 0.47, r)).mul(smoothstep(0.12, 0.17, r)).mul(smoothstep(0, 0.3, inset).mul(0.8).add(0.2)), vec3(0))
    material.colorNode = mix(skin, ball, inside)
    material.emissiveNode = ball.mul(inside).mul(HALLUCINATION.glow)
    material.roughnessNode = mix(0.95, 0.07, inside)
    if (side.hole) {
      material.alphaTest = 0.5
      const [x0, x1, y0, y1] = side.hole
      material.opacityNode = step(x0, p.x).mul(step(p.x, x1)).mul(step(y0, p.y)).mul(step(p.y, y1)).oneMinus()
    }
    const mesh = addMesh(object, new PlaneGeometry(...size, Math.round(size[0] * 28), Math.round(size[1] * 28)), material, side.at, side.turn)
    mesh.frustumCulled = false
    // 裏に隠れる部屋の壁を計算せずに済むよう、先に描く
    mesh.renderOrder = -1
    return mesh
  })

  return {
    object,
    update(state) {
      level.value = state.level
      eyes.value = state.eyes
      faces.value = state.faces
      stare.value = state.stare
      press.value = state.press
      for (const mesh of meshes) mesh.visible = state.level > 0
    },
  }
}
