import { Data3DTexture, DataUtils, HalfFloatType, LinearFilter, type Node, RedFormat, RepeatWrapping } from 'three/webgpu'
import { float, texture3D, vec3 } from 'three/tsl'
import { createRandom } from '../broadcast/textures.ts'
import { bake } from '../core/profiler.ts'

/** 1辺の升目の数と、1升あたりの細かさ。この升目の数ごとに、同じ模様が繰り返す */
const [CELLS, DETAIL] = [8, 12]

/** 継ぎ目なく繰り返す、立体のなだらかなノイズ（-1〜1）。 */
function bakeVolume(): Data3DTexture {
  const random = createRandom(61)
  // 升目の角ごとの、模様の傾く向き
  const slopes = new Float32Array(CELLS ** 3 * 3)
  for (let i = 0; i < slopes.length; i += 3) {
    const [height, turn] = [random() * 2 - 1, random() * Math.PI * 2]
    const flat = Math.sqrt(1 - height * height)
    slopes.set([Math.cos(turn) * flat, Math.sin(turn) * flat, height], i)
  }
  const size = CELLS * DETAIL
  const data = new Uint16Array(size ** 3)
  const parts = Array.from({ length: DETAIL }, (_, i) => (i + 0.5) / DETAIL)
  const fades = parts.map((t) => t * t * t * (t * (t * 6 - 15) + 10))
  const corners = new Int32Array(8)
  for (let cell = 0; cell < CELLS ** 3; cell++) {
    const [cx, cy, cz] = [cell % CELLS, Math.floor(cell / CELLS) % CELLS, Math.floor(cell / CELLS ** 2)]
    for (let k = 0; k < 8; k++) {
      const [x, y, z] = [(cx + (k & 1)) % CELLS, (cy + ((k >> 1) & 1)) % CELLS, (cz + (k >> 2)) % CELLS]
      corners[k] = (x + y * CELLS + z * CELLS ** 2) * 3
    }
    for (let k = 0; k < DETAIL; k++) {
      for (let j = 0; j < DETAIL; j++) {
        for (let i = 0; i < DETAIL; i++) {
          let sum = 0
          for (let c = 0; c < 8; c++) {
            const [right, up, far] = [c & 1, (c >> 1) & 1, c >> 2]
            const weight = (right ? fades[i] : 1 - fades[i]) * (up ? fades[j] : 1 - fades[j]) * (far ? fades[k] : 1 - fades[k])
            const at = corners[c]
            sum += weight * (slopes[at] * (parts[i] - right) + slopes[at + 1] * (parts[j] - up) + slopes[at + 2] * (parts[k] - far))
          }
          data[cx * DETAIL + i + (cy * DETAIL + j) * size + (cz * DETAIL + k) * size * size] = DataUtils.toHalfFloat(sum * 1.4)
        }
      }
    }
  }
  const volume = new Data3DTexture(data, size, size, size)
  volume.format = RedFormat
  volume.type = HalfFloatType
  volume.wrapS = RepeatWrapping
  volume.wrapT = RepeatWrapping
  volume.wrapR = RepeatWrapping
  volume.minFilter = LinearFilter
  volume.magFilter = LinearFilter
  volume.needsUpdate = true
  return volume
}

/** 煙の瘤の模様。1辺の升目の数と、焼く細かさ */
const [PUFF_CELLS, PUFF_SIZE] = [4, 64]

/** 継ぎ目なく繰り返す、丸い瘤が寄り集まった模様（0〜1。瘤の頂ほど大きく、谷ほど小さい）。 */
function bakePuffs(): Data3DTexture {
  const random = createRandom(62)
  const total = new Float32Array(PUFF_SIZE ** 3)
  // 大きな瘤の上に、小さな瘤を重ねる
  for (const [cells, weight] of [[PUFF_CELLS, 0.62], [PUFF_CELLS * 2, 0.26], [PUFF_CELLS * 4, 0.12]] as const) {
    const centers = Float32Array.from({ length: cells ** 3 * 3 }, random)
    const wrap = (i: number): number => (i + cells) % cells
    for (let z = 0, voxel = 0; z < PUFF_SIZE; z++) {
      for (let y = 0; y < PUFF_SIZE; y++) {
        for (let x = 0; x < PUFF_SIZE; x++, voxel++) {
          const [px, py, pz] = [((x + 0.5) / PUFF_SIZE) * cells, ((y + 0.5) / PUFF_SIZE) * cells, ((z + 0.5) / PUFF_SIZE) * cells]
          const [cx, cy, cz] = [Math.floor(px), Math.floor(py), Math.floor(pz)]
          let nearest = 9
          for (let k = cz - 1; k <= cz + 1; k++) {
            for (let j = cy - 1; j <= cy + 1; j++) {
              for (let i = cx - 1; i <= cx + 1; i++) {
                const at = (wrap(i) + wrap(j) * cells + wrap(k) * cells ** 2) * 3
                const distance = (i + centers[at] - px) ** 2 + (j + centers[at + 1] - py) ** 2 + (k + centers[at + 2] - pz) ** 2
                if (distance < nearest) nearest = distance
              }
            }
          }
          total[voxel] += Math.max(1 - nearest, 0) * weight
        }
      }
    }
  }
  const texture = new Data3DTexture(Uint8Array.from(total, (value) => value * 255), PUFF_SIZE, PUFF_SIZE, PUFF_SIZE)
  texture.format = RedFormat
  texture.minFilter = LinearFilter
  texture.magFilter = LinearFilter
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.wrapR = RepeatWrapping
  texture.unpackAlignment = 1
  texture.needsUpdate = true
  return texture
}

let puffs: Data3DTexture | null = null

/** at の位置の、煙の瘤の高さ（0〜1）。1 進むごとに、大きな瘤が1つ並ぶ */
export function createPuffVolume(): (at: Node<'vec3'>) => Node<'float'> {
  const volume = (puffs ??= bake('煙の瘤', bakePuffs))
  return (at) => texture3D(volume, at.div(PUFF_CELLS)).level(float(0)).r
}

/** at の位置のノイズを、細かさを2倍ずつ変えて octaves 回重ねた値 */
export type NoiseVolume = (at: Node<'vec3'>, octaves: number) => Node<'float'>

/** 焼いたノイズ。番組と自室で使い回す */
let shared: Data3DTexture | null = null

/**
 * mx_fractal_noise_float の代わりに、焼いたノイズを octaves 回重ねる関数を作る。
 * 画面いっぱいに映る物は、毎フレーム計算すると重いため、こちらを使う
 */
export function createNoiseVolume(): NoiseVolume {
  const volume = (shared ??= bake('立体のノイズ', bakeVolume))
  return (at, octaves) => {
    let total: Node<'float'> = float(0)
    for (let i = 0; i < octaves; i++) {
      // 重ねる模様どうしの升目が揃わないよう、ずらす
      const shifted = at.mul(2 ** i).add(vec3(i * 3.7, i * 1.9, i * 5.3))
      total = total.add(texture3D(volume, shifted.div(CELLS)).level(float(0)).r.mul(0.5 ** i))
    }
    return total
  }
}
