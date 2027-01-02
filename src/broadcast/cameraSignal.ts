/**
 * カメラのレンズと、中継の回線を通った映像。樽型の歪み・ピントのぼけ・回線の乱れを、番組UIを重ねる前の映像にだけ掛ける。
 * 見出しや字幕は放送局で重ねるので、歪まず、崩れない。強さは ON_AIR。
 */
import type { Node, Texture } from 'three/webgpu'
import { clamp, dot, float, floor, Fn, fract, If, Loop, mix, sin, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { LIVE_LOOK, ON_AIR } from './broadcastConfig.ts'
import { clamp01 } from './kit.ts'
import { type CanvasPoint, TV_CANVAS_SIZE } from './tvCanvas.ts'

const { width, height } = TV_CANVAS_SIZE
/** 画面の中心から角までの長さ（px） */
const CORNER = Math.hypot(width, height) / 2
/** ぼかすときに拾う点の数と、次の点までの回転（黄金角） */
const [TAPS, GOLDEN] = [14, 2.39996]

/** 画面の点に、レンズを通る前の映像のどこが写っているか（番組画面の座標）。角は動かず、中央がわずかに膨らむ */
export function throughLens({ x, y }: CanvasPoint, distortion: number): CanvasPoint {
  const [dx, dy] = [x - width / 2, y - height / 2]
  const ratio = (1 + distortion * ((dx * dx + dy * dy) / CORNER ** 2)) / (1 + distortion)
  return { x: width / 2 + dx * ratio, y: height / 2 + dy * ratio }
}

/** 一度の回線の乱れ。絵が崩れる → 止まる → 崩れながら戻る → しばらく音が遅れる */
export interface Breakup {
  intensity: number
  /** 映像が止まる秒数と、その前後で崩れる秒数 */
  freeze: number
  burst: number
  /** 戻った後に、音が遅れる秒数 */
  lag: number
}

export function planBreakup(strength: number): Breakup {
  const intensity = clamp01(strength)
  const { freeze: [least, most], burst, lag } = ON_AIR.glitch
  return { intensity, freeze: least + (most - least) * intensity, burst, lag: lag * intensity }
}

/** 乱れ始めてから seconds 秒後の、崩れの強さと、映像が止まっているか */
export function breakupAt({ intensity, freeze, burst }: Breakup, seconds: number): { level: number; frozen: boolean } {
  if (seconds < 0 || seconds >= freeze + burst * 2) return { level: 0, frozen: false }
  const frozen = seconds >= burst * 0.5 && seconds < burst + freeze
  // 止まっている間も、崩れた四角がいくつか残る
  return { level: intensity * (seconds >= burst && seconds < burst + freeze ? 0.3 : 1), frozen }
}

export interface CameraSignal {
  /** UI を重ねる前の映像の色 */
  color: Node<'vec3'>
  /** distortion は樽型の歪み、defocus はピントのぼけ（0〜1）、breakup は崩れの強さ（0〜1）、seed は崩れ方の種 */
  set(state: { distortion: number; defocus: number; breakup: number; seed: number }): void
}

const random = (at: Node<'vec2'>, seed: Node<'float'>): Node<'float'> => fract(sin(dot(at, vec2(12.9898, 78.233)).add(seed)).mul(43758.5453)) as Node<'float'>

export function createCameraSignal(picture: Texture): CameraSignal {
  const distortion = uniform(0)
  const defocus = uniform(0)
  const breakup = uniform(0)
  const seed = uniform(0)
  const aspect = width / height
  const read = (at: Node<'vec2'>): Node<'vec3'> => texture(picture, clamp(at, vec2(0.001), vec2(0.999))).level(float(0)).rgb as Node<'vec3'>

  const color = Fn(() => {
    const centered = uv().sub(0.5)
    const radius = dot(centered.mul(vec2(width, height)), centered.mul(vec2(width, height))).div(CORNER ** 2)
    const at = centered.mul(distortion.mul(radius).add(1).div(distortion.add(1))).add(0.5).toVar()
    const broken = float(0).toVar()
    If(breakup.greaterThan(0), () => {
      // 帯ごとに横へずれ、四角いブロックの中身が粗くなって、別の所の絵と入れ替わる
      const band = floor(at.y.mul(45))
      const torn = random(vec2(band, 3.1), seed).greaterThan(breakup.mul(0.3).oneMinus())
      at.x.addAssign(torn.select(random(vec2(band, 8.7), seed).sub(0.5).mul(breakup).mul(0.22), 0))
      const block = floor(at.mul(vec2(40, 22.5)))
      // 崩れは、近くのブロックに固まって出る
      const patch = random(floor(block.div(vec2(5, 3))), seed.add(1.7))
      broken.assign(random(block, seed).add(patch).greaterThan(breakup.mul(0.8).oneMinus().mul(2)).select(1, 0))
      If(broken.greaterThan(0), () => {
        const cells = vec2(160, 90)
        at.assign(floor(at.mul(cells)).add(0.5).div(cells).add(vec2(random(block, seed.add(4.3)).sub(0.5).mul(0.3), 0)))
      })
    })
    const sharp = read(at).toVar()
    If(defocus.greaterThan(0.01), () => {
      const total = sharp.toVar()
      const reach = defocus.mul(ON_AIR.focus.blur / height)
      Loop(TAPS, ({ i }) => {
        const angle = float(i).mul(GOLDEN)
        const spread = float(i).add(1).div(TAPS).sqrt().mul(reach)
        total.addAssign(read(at.add(vec2(angle.cos().div(aspect), angle.sin()).mul(spread))))
      })
      sharp.assign(total.div(TAPS + 1))
    })
    If(broken.greaterThan(0), () => {
      // 色の情報だけが届かなかったブロック
      const block = floor(uv().mul(vec2(40, 22.5)))
      const lost = random(block, seed.add(9.1))
      sharp.assign(mix(sharp, vec3(dot(sharp, vec3(0.3, 0.6, 0.1))).mul(mix(vec3(0.75, 1.3, 0.8), vec3(1.25, 0.7, 1.2), lost.greaterThan(0.6).select(1, 0))), lost.greaterThan(0.35).select(0.75, 0)))
    })
    return sharp
  })() as Node<'vec3'>

  return {
    color,
    set(state) {
      const on = LIVE_LOOK.on ? 1 : 0
      distortion.value = state.distortion * on
      defocus.value = state.defocus * on
      breakup.value = state.breakup
      seed.value = state.seed
    },
  }
}
