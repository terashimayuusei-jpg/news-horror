import type { Node } from 'three/webgpu'
import { exp, float, fract, max, mix, step } from 'three/tsl'

/** 次第に遅くなり、stop で止まる脈。rate は初めの1秒あたりの拍数、slowing は1秒ごとに減る拍数、stop は止まる秒数 */
export interface PulseLine {
  rate: number
  slowing: number
  stop: number
}

/** 1拍の中で、線がいちばん高く跳ねる所 */
const PEAK = 0.285

/** 経過秒までに打った拍の数（小数）。 */
export function pulsePhase({ rate, slowing, stop }: PulseLine, seconds: number): number {
  const t = Math.min(Math.max(seconds, 0), stop)
  return rate * t - (slowing * t * t) / 2
}

/** 1分あたりの脈。止まった後は 0。 */
export function pulseRate({ rate, slowing, stop }: PulseLine, seconds: number): number {
  return seconds >= stop ? 0 : Math.round(60 * (rate - slowing * Math.max(seconds, 0)))
}

/** 線が跳ねる時刻の一覧。音を合わせるのに使う。 */
export function pulseBeats(line: PulseLine): number[] {
  const beats: number[] = []
  for (let n = 0; ; n++) {
    // rate・t − slowing・t²/2 ＝ n ＋ PEAK を解く
    const inside = line.rate ** 2 - 2 * line.slowing * (n + PEAK)
    const at = inside < 0 ? Infinity : (line.rate - Math.sqrt(inside)) / line.slowing
    if (at >= line.stop) return beats
    beats.push(at)
  }
}

/** 心電図の線の高さ（跳ねた所が約1）。seconds は脈が始まってからの秒数で、始まる前と止まった後は平らになる。 */
export function pulseWave({ rate, slowing, stop }: PulseLine, seconds: Node<'float'>): Node<'float'> {
  const t = seconds.clamp(0, stop)
  const phase = fract(t.mul(rate).sub(t.mul(t).mul(slowing / 2)))
  const bump = (at: number, width: number, height: number): Node<'float'> => exp(phase.sub(at).div(width).pow(2).negate()).mul(height)
  const beat = bump(0.17, 0.03, 0.13).add(bump(PEAK - 0.028, 0.011, -0.16)).add(bump(PEAK, 0.013, 1)).add(bump(PEAK + 0.03, 0.013, -0.3)).add(bump(0.52, 0.05, 0.24))
  return mix(float(0), beat, step(0, seconds).mul(step(seconds, stop)))
}

/** 高さ wave の線からの隔たりを、線の傾きで割って求める。急に跳ねる所でも、線の太さが揃う。slope は、横へ1進む間の高さの変化。base と leap は、線の土台と跳ねる高さ。滲みには steepest を小さく渡し、跳ねる所の周りへ広がりすぎないようにする */
export function distanceToLine(y: Node<'float'>, wave: Node<'float'>, slope: Node<'float'>, base: number, leap: number, steepest = 1e3): Node<'float'> {
  const capped = slope.clamp(-steepest, steepest)
  const near = y.sub(wave).abs().div(capped.mul(capped).add(1).sqrt())
  // 急な所では隔たりを小さく見積もるので、跳ねる範囲の外まで光が伸びないようにする
  return max(near, y.sub(base + leap), float(base - leap * 0.3).sub(y))
}
