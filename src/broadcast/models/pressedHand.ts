import type { BufferGeometry } from 'three/webgpu'
import { sheet } from '../../scene/shapes.ts'
import { clamp01, smooth } from '../kit.ts'

/** 右手の形（m）。原点は掌の中央で、指は +Y へ伸びる。from から to への丸い棒の半径と、押し出される高さ */
const HAND = [
  { from: [-0.021, -0.036], to: [-0.022, 0.022], radius: 0.026, lift: 0.0155 },
  { from: [0.021, -0.036], to: [0.021, 0.018], radius: 0.025, lift: 0.0145 },
  { from: [-0.033, 0.04], to: [-0.046, 0.116], radius: 0.0092, lift: 0.0165 },
  { from: [-0.011, 0.046], to: [-0.013, 0.131], radius: 0.0096, lift: 0.0175 },
  { from: [0.011, 0.043], to: [0.02, 0.121], radius: 0.0092, lift: 0.0165 },
  { from: [0.031, 0.032], to: [0.05, 0.093], radius: 0.0078, lift: 0.015 },
  { from: [-0.036, -0.022], to: [-0.08, 0.034], radius: 0.0112, lift: 0.0155 },
] as const

/** 手形を含む面の大きさ（m） */
const FACE = { width: 0.25, height: 0.26, middle: 0.034 } as const

/** 掌の中央からの位置で、面が押し出される高さ（m）。指の間では、膜のように引きつれる */
function liftAt(x: number, y: number): number {
  let sum = 0
  for (const { from, to, radius, lift } of HAND) {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
    const t = clamp01(((x - from[0]) * dx + (y - from[1]) * dy) / (dx * dx + dy * dy))
    const away = Math.hypot(x - from[0] - dx * t, y - from[1] - dy * t)
    const height = away < radius ? 0.72 + 0.28 * Math.sqrt(1 - (away / radius) ** 2) : 0.72 * Math.exp((radius - away) / 0.0085)
    sum += (height * lift) ** 5
  }
  return sum ** 0.2
}

interface PressedHandOptions {
  /** 升目の大きさ（m）。小さいほど細かい */
  cell: number
  left: boolean
  /** 傾き（ラジアン） */
  turn: number
  scale: number
}

/**
 * 薄い面を内側から押す手の起伏。平らな所は Z=0、押された所は +Z へ出る。
 * mesh の scale.z が押す強さになり、弱めると面の中へ引いていく。
 */
export function createPressedHand({ cell, left, turn, scale }: PressedHandOptions): BufferGeometry {
  const [w, h] = [FACE.width * scale, FACE.height * scale]
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  return sheet(Math.round(w / cell), Math.round(h / cell), [1, 1], 1, (u, v) => {
    const [x, y] = [(u - 0.5) * w, (v - 0.5) * h]
    const [px, py] = [(x * c + y * s) / scale, (y * c - x * s) / scale + FACE.middle]
    const edge = smooth(0, 0.14, Math.min(u, v, 1 - u, 1 - v))
    return [x, y, liftAt(left ? -px : px, py) * edge * scale]
  })
}

/** 押す強さ（0に近い値〜1）。じわりと押し、息をつくように緩めて、また押す。seed で手ごとにずらす。 */
export function pushOf(seconds: number, seed: number): number {
  const beat = seconds * (1.15 + (seed % 3) * 0.17) + seed * 1.9
  const strain = 0.76 + 0.24 * Math.sin(beat) * Math.sin(beat * 0.37 + 1)
  // 面が潰れて法線が消えないよう、0 にはしない
  return Math.max(smooth(0, 1.5, seconds - (seed % 4) * 0.28) * strain, 0.004)
}
