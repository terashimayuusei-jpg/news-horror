import {
  AdditiveBlending,
  BufferAttribute,
  type Camera,
  DataTexture,
  Group,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  type Mesh,
  MeshBasicNodeMaterial,
  type Node,
  PlaneGeometry,
  RedFormat,
  type Texture,
} from 'three/webgpu'
import { attribute, color, cos, float, floor, fract, hash, instanceIndex, mix, mod, positionGeometry, positionWorld, sin, smoothstep, step, texture, time as timeNode, uniform, uv, vec2, vec3 } from 'three/tsl'
import { addMesh, clamp01, smooth, type Vec3 } from '../broadcast/kit.ts'
import { createRandom } from '../broadcast/textures.ts'
import { bake } from '../core/profiler.ts'
import type { NoiseVolume } from './noiseVolume.ts'
import { ROOM } from './room.ts'

/** 炎の計算と見た目。格子を細かくすると、読み込みが遅くなる */
const FIRE = {
  /** 計算の格子（横・縦） */
  grid: [104, 168],
  /** 繰り返す連番の枚数（縦横のコマ数の積）と、つなぎ目で重ねる枚数、1秒あたりの枚数 */
  sheet: [8, 8],
  overlap: 14,
  rate: 30,
  /** 火の粉の数 */
  embers: 170,
  /** 明るさ */
  intensity: 1.55,
} as const

/** 炎1つの位置・幅と高さ・燃え始めるまでの秒数 */
export interface Flame {
  at: Vec3
  size: readonly [number, number]
  delay: number
}

export interface Fire {
  object: Group
  /** seconds は火が点いてからの秒数（点く前は負）、smoke は煙の濃さ（0〜1） */
  update(seconds: number, smoke: number, camera: Camera): void
}

/**
 * 熱い空気が昇って渦を巻く流れを計算し、温度の連番を1枚に焼く。
 * 毎回同じ炎になるので、描くときは時刻だけから決まる。
 */
function bakeFlames(): Texture {
  const [w, h] = FIRE.grid
  const [columns, rows] = FIRE.sheet
  const { overlap } = FIRE
  const count = columns * rows
  const size = w * h
  const random = createRandom(55)
  let [u, v, heat] = [new Float32Array(size), new Float32Array(size), new Float32Array(size)]
  let [u2, v2, heat2] = [new Float32Array(size), new Float32Array(size), new Float32Array(size)]
  let [pressure, pressure2] = [new Float32Array(size), new Float32Array(size)]
  const [divergence, curl] = [new Float32Array(size), new Float32Array(size)]
  // 燃える面。横に並ぶ火元が、それぞれ別の周期で強弱を繰り返す
  const jets = Array.from({ length: 7 }, (_, i) => ({ x: w * (0.3 + (i / 6) * 0.4), rate: 0.12 + random() * 0.22, phase: random() * 9, half: w * (0.045 + random() * 0.04) }))

  const step = (tick: number): void => {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x
        // 浮力で昇り、熱の縁の渦を強めて、舌のような形を保つ
        curl[i] = (v[i + 1] - v[i - 1] - u[i + w] + u[i - w]) * 0.5
        v[i] += heat[i] * 0.62 - 0.012
      }
    }
    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const i = y * w + x
        const gx = (Math.abs(curl[i + 1]) - Math.abs(curl[i - 1])) * 0.5
        const gy = (Math.abs(curl[i + w]) - Math.abs(curl[i - w])) * 0.5
        const inverse = 0.42 / (Math.sqrt(gx * gx + gy * gy) + 1e-4)
        u[i] += gy * inverse * curl[i]
        v[i] -= gx * inverse * curl[i]
      }
    }
    // 空気は縮まないので、流れの湧き出しを圧力で打ち消す
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) divergence[y * w + x] = (u[y * w + x + 1] - u[y * w + x - 1] + v[(y + 1) * w + x] - v[(y - 1) * w + x]) * 0.5
    for (let pass = 0; pass < 16; pass++) {
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x
          pressure2[i] = (pressure[i - 1] + pressure[i + 1] + pressure[i - w] + pressure[i + w] - divergence[i]) * 0.25
        }
      }
      ;[pressure, pressure2] = [pressure2, pressure]
    }
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x
        u[i] -= (pressure[i + 1] - pressure[i - 1]) * 0.5
        v[i] -= (pressure[i + w] - pressure[i - w]) * 0.5
      }
    }
    // 流れに乗せて運び、冷ます
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x
        const px = Math.min(Math.max(x - u[i], 0.5), w - 1.5)
        const py = Math.min(Math.max(y - v[i], 0.5), h - 1.5)
        const [x0, y0] = [px | 0, py | 0]
        const [fx, fy] = [px - x0, py - y0]
        const k = y0 * w + x0
        const [a, b, c, d] = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy]
        u2[i] = (u[k] * a + u[k + 1] * b + u[k + w] * c + u[k + w + 1] * d) * 0.985
        v2[i] = (v[k] * a + v[k + 1] * b + v[k + w] * c + v[k + w + 1] * d) * 0.985
        const warm = heat[k] * a + heat[k + 1] * b + heat[k + w] * c + heat[k + w + 1] * d
        heat2[i] = Math.max(warm - 0.018 - 0.05 * warm * warm, 0)
      }
    }
    ;[u, u2] = [u2, u]
    ;[v, v2] = [v2, v]
    ;[heat, heat2] = [heat2, heat]
    for (const { x: at, rate, phase, half } of jets) {
      const power = 0.62 + 0.38 * Math.sin(tick * rate + phase) * Math.sin(tick * rate * 0.37 + phase * 2)
      const center = at + Math.sin(tick * rate * 0.6 + phase) * w * 0.025
      for (let y = 1; y < 7; y++) {
        for (let x = Math.max(Math.floor(center - half), 1); x < Math.min(center + half, w - 1); x++) {
          const fall = 1 - ((x - center) / half) ** 2
          const i = y * w + x
          heat[i] = Math.max(heat[i], power * fall * (0.85 + random() * 0.3))
          u[i] += (random() - 0.5) * 1.3
        }
      }
    }
  }

  const frames: Float32Array[] = []
  for (let tick = 0; tick < 70 + (count + overlap) * 2; tick++) {
    step(tick)
    if (tick >= 70 && tick % 2 === 1) frames.push(heat.slice())
  }
  const sheet = new Uint8Array(size * count)
  for (let n = 0; n < count; n++) {
    const [left, top] = [(n % columns) * w, Math.floor(n / columns) * h]
    // 最初の数枚に続きの絵を重ね、最後から最初へ途切れず戻す
    const carry = n < overlap ? 1 - n / overlap : 0
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        const value = frames[n][i] * (1 - carry) + (carry > 0 ? frames[count + n][i] * carry : 0)
        const edge = Math.min(x, w - 1 - x, (h - 1 - y) * 0.5) / 7
        sheet[(top + y) * w * columns + left + x] = 255 * clamp01(value) * clamp01(edge)
      }
    }
  }
  const baked = new DataTexture(sheet, w * columns, h * rows, RedFormat)
  baked.minFilter = LinearFilter
  baked.magFilter = LinearFilter
  baked.needsUpdate = true
  return baked
}

/** ANM-55: 燃え広がる炎と、壁の焦げ・火の粉・天井から降りてくる煙。 */
export function createFire(flames: readonly Flame[], noiseAt: NoiseVolume): Fire {
  const object = new Group()
  const sheet = bake('炎の流体', bakeFlames)
  const [columns, rows] = FIRE.sheet
  const [w, h] = FIRE.grid
  const age = uniform(0)

  // 炎。板ごとにずらした連番を、隣のコマと混ぜて滑らかに動かす
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false })
  const seed = attribute<'float'>('seed', 'float')
  const at = uv()
  const waver = noiseAt(vec3(at.x.mul(7), at.y.mul(6).sub(timeNode.mul(3.2)), seed.mul(17)), 3)
  const bent = at.add(vec2(waver.mul(0.018), waver.mul(0.02)).mul(smoothstep(0, 0.35, at.y)))
  const flipped = mix(bent.x, bent.x.oneMinus(), step(0.5, fract(seed.mul(7.31))))
  const inner = vec2(flipped.clamp(1.5 / w, 1 - 1.5 / w), bent.y.clamp(1.5 / h, 1 - 1.5 / h))
  const frame = timeNode.mul(FIRE.rate).add(seed.mul(64))
  const heatAt = (n: Node<'float'>): Node<'float'> => {
    const index = mod(n, columns * rows)
    return texture(sheet, inner.add(vec2(mod(index, columns), floor(index.div(columns)))).div(vec2(columns, rows))).r
  }
  const heat = mix(heatAt(floor(frame)), heatAt(floor(frame).add(1)), fract(frame))
  // 煤の光る色。冷えた縁の暗い赤から、火元の淡い黄色まで
  const ember = mix(vec3(0.24, 0.012, 0), vec3(0.95, 0.17, 0.012), smoothstep(0.04, 0.32, heat))
  const flame = mix(ember, vec3(1, 0.47, 0.085), smoothstep(0.24, 0.58, heat))
  const core = mix(flame, vec3(1, 0.78, 0.36), smoothstep(0.5, 0.95, heat))
  // 火元のすぐ上は、まだ煤が光らず透けている
  const foot = at.x.sub(0.5).mul(2.6).pow(2).mul(0.1).add(0.035)
  const clear = smoothstep(0, 0.12, at.y.sub(foot).add(waver.mul(0.09)))
  material.colorNode = core.mul(smoothstep(0.02, 0.2, heat)).mul(heat.mul(0.9).add(0.35)).mul(clear).mul(FIRE.intensity)
  const boards = flames.map(({ at: position, size, delay }, i) => {
    // 連番の炎は板の中央にあるので、板を大きめに取る
    const geometry = new PlaneGeometry(size[0] * 2.1, size[1] * 1.5)
    geometry.translate(0, size[1] * 0.71, 0)
    geometry.setAttribute('seed', new BufferAttribute(new Float32Array(4).fill((i * 0.618) % 1), 1))
    return { mesh: addMesh(object, geometry, material, position), delay }
  })

  // 燃え移った壁の煤。火元から上へ、なめらかに黒ずんで、ところどころが燻る
  const char = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const spot = positionWorld
  const flake = noiseAt(vec3(spot.x.mul(3.1), spot.y.mul(1.5), spot.z.mul(3.1)), 5)
  const eaten = age.mul(0.4).sub(spot.y.mul(0.3)).sub(attribute<'float'>('late', 'float')).sub(positionGeometry.x.abs().mul(0.85)).add(flake.mul(0.32))
  char.opacityNode = smoothstep(-0.1, 0.75, eaten).mul(0.94)
  char.colorNode = color(0x050403)
  const half = ROOM.width / 2
  const walls: readonly { at: Vec3; turn: number; width: number; late: number }[] = [
    { at: [0.5, 1.2, ROOM.frontZ - 0.012], turn: Math.PI, width: 2.3, late: 0 },
    { at: [half - 0.012, 1.2, 0.6], turn: -Math.PI / 2, width: 2.4, late: 0.7 },
    { at: [-half + 0.012, 1.2, -0.6], turn: Math.PI / 2, width: 2.6, late: 0.85 },
    { at: [1, 1.2, ROOM.backZ + 0.014], turn: 0, width: 1.5, late: 1 },
    { at: [-1.2, 1.2, ROOM.backZ + 0.014], turn: 0, width: 1.2, late: 1.15 },
  ]
  const burns = walls.map(({ at: position, turn, width, late }) => {
    const geometry = new PlaneGeometry(width, ROOM.height)
    geometry.setAttribute('late', new BufferAttribute(new Float32Array(4).fill(late), 1))
    return addMesh(object, geometry, char, position, [0, turn, 0])
  })

  // 渦に乗って舞い上がる火の粉
  const spark = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false })
  const pick = (n: number): Node<'float'> => hash(instanceIndex.add(n * 977))
  const life = fract(timeNode.mul(pick(1).mul(0.35).add(0.28)).add(pick(2)))
  const sway = sin(life.mul(9).add(pick(3).mul(20))).mul(0.16).add(sin(timeNode.mul(3).add(pick(4).mul(30))).mul(0.05))
  spark.positionNode = positionGeometry
    .mul(pick(5).mul(1.2).add(0.6))
    .add(vec3(pick(6).sub(0.5).mul(3.2).add(sway), life.mul(2.5), pick(7).mul(3.9).add(-2).add(cos(life.mul(7).add(pick(8).mul(20))).mul(0.14))))
  spark.colorNode = mix(color(0xffb45a), color(0xff3a08), life).mul(3.2).mul(smoothstep(1, 0.6, life)).mul(smoothstep(1, 0.3, uv().sub(0.5).length().mul(2)))
  spark.opacityNode = smoothstep(0, 1, age.mul(0.5).sub(pick(9).mul(1.6)))
  const embers = new InstancedMesh(new PlaneGeometry(0.0042, 0.009), spark, FIRE.embers)
  for (let i = 0; i < FIRE.embers; i++) embers.setMatrixAt(i, new Matrix4())
  object.add(embers)

  // 天井に溜まり、下から照らされながら降りてくる煙
  const thick = uniform(0)
  const smoke = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false })
  const drift = vec3(spot.x.mul(1.3).add(timeNode.mul(0.16)), spot.y.mul(1.7).sub(timeNode.mul(0.3)), spot.z.mul(1.3).add(timeNode.mul(0.11)))
  const billow = noiseAt(drift.add(noiseAt(drift.mul(1.7), 2).mul(0.5)), 5)
  const level = spot.y.sub(float(2.5).sub(thick.mul(2.1))).add(billow.mul(0.5))
  const fringe = smoothstep(0, 0.16, at.x).mul(smoothstep(1, 0.84, at.x))
  smoke.opacityNode = smoothstep(-0.1, 0.75, level).mul(0.82).mul(smoothstep(0, 0.12, thick)).mul(fringe)
  // 煙の下側ほど、炎の色を映す
  smoke.colorNode = mix(color(0x4a1c08), color(0x0a0706), smoothstep(-0.1, 0.6, level.add(billow.mul(0.35)))).mul(billow.mul(0.5).add(0.85))
  const veils = [0.75, 1.35, 2].map((distance) => ({ distance, mesh: addMesh(object, new PlaneGeometry(5.4, 3), smoke) }))

  const parts: Mesh[] = [embers, ...boards.map(({ mesh }) => mesh), ...burns, ...veils.map(({ mesh }) => mesh)]
  for (const part of parts) part.frustumCulled = false
  return {
    object,
    update(seconds, density, camera) {
      age.value = Math.max(seconds, 0)
      thick.value = density
      embers.visible = seconds > 0.4
      for (const [i, { mesh, delay }] of boards.entries()) {
        const grown = smooth(delay, delay + 1.5, seconds)
        mesh.visible = grown > 0
        mesh.scale.set(0.3 + grown * 0.7, (0.12 + grown * 0.88) * (1 + 0.05 * Math.sin(seconds * 3.1 + i * 2)), 1)
        mesh.rotation.y = Math.atan2(camera.position.x - mesh.position.x, camera.position.z - mesh.position.z)
      }
      for (const burn of burns) burn.visible = seconds > 0
      const heading = camera.rotation.y
      for (const { distance, mesh } of veils) {
        mesh.visible = density > 0
        mesh.position.set(camera.position.x - Math.sin(heading) * distance, 1.5, camera.position.z - Math.cos(heading) * distance)
        mesh.rotation.y = heading
      }
    },
  }
}
