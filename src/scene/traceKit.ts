import { Group, type Matrix4, type Object3D, type Scene, type Texture } from 'three/webgpu'
import { markDynamic, mergeStatic, type SurfaceLibrary, type Vec3 } from '../broadcast/kit.ts'
import type { CurveMirror, PropModel } from '../broadcast/models/props.ts'
import type { SoakedKit } from '../broadcast/models/soakedFigures.ts'
import type { TownMood } from './townMood.ts'

/** 跡が立てる音の種類 */
export type TraceSound = 'wetStep' | 'chew' | 'step' | 'breath' | 'roll' | 'creak' | 'drip' | 'swing' | 'stone' | 'flutter' | 'gust' | 'rail' | 'pass' | 'rumble' | 'paws' | 'pant' | 'quake' | 'rattle' | 'snort' | 'whistle' | 'stuck' | 'rap' | 'whisper'

/** 跡が立てる音。pan は左右（-1〜1）、level は大きさ（0〜1） */
export interface TraceCue {
  kind: TraceSound
  pan: number
  level: number
}

/** 準備で写しておく地点 */
export interface TraceStop {
  x: number
  z: number
  yaw: number
  /** 待っていたものに捕まった場面を写すなら、その秒数 */
  struck?: number
}

/** 灯のともる窓1枚 */
export interface Pane {
  matrix: Matrix4
  size: readonly [number, number]
}

/** 歩く人の後ろ姿を写し取る仕組み。place を入れると、その場所の近くを歩く間だけ、写し直す */
export interface Monitor {
  readonly picture: Texture
  /** 写す間だけ隠す、テレビの画面 */
  screen: Object3D | null
  place: readonly [number, number] | null
  /** 写っている人が、振り返っている度合い（0〜1） */
  turned: number
}

/** 跡を入れる区画と、普段の物を欠けさせる口 */
export interface TraceHost {
  library: SurfaceLibrary
  scene: Scene
  town: Readonly<Record<'west' | 'north' | 'arcade' | 'branch' | 'laneNorth' | 'laneSouth' | 'deadEnd' | 'rear', Group>>
  /** もとから道にある、放送と同じ物 */
  post: PropModel
  nobori: readonly PropModel[]
  mirror: CurveMirror
  /** 灯のともる窓。行列は中央で、+Z が外を向く */
  panes(): readonly Pane[]
  soaked(): SoakedKit
  /** 町全体の様子。show(stage) で書き換える。歩き始めるたびに、先に普段の値へ戻る */
  mood: TownMood
  /** 後ろから歩く人を写す、道端のテレビ（ANM-43） */
  monitor: Monitor
  /** 枝道の自販機。普段は動かない（ANM-91） */
  machine: Group
  /** 歩く人を待つものと、跡が分け合う様子。歩き始めるたびに戻る */
  unrest: Unrest
  /** 町全体が変わる跡で、準備のときに写しておく地点 */
  tour: readonly TraceStop[]
  /** ANM-67 の写真。番組の準備が済む前は、まだない */
  humanPhoto(): HTMLCanvasElement | null
  /** その家だけを欠いた並びに替える。初めて呼ばれたときに作る */
  clear(house: 'lane' | 'beside', gone: boolean): void
}

/** 帰り道に1つだけある点の灯の、置き所と明るさ */
export interface Lamp {
  at: Vec3
  intensity: number
  tint?: number
}

/** 道に起きている、ひとときの乱れ */
export interface Unrest {
  /** 地面の揺れ（0〜1） */
  shake: number
  /** 街灯が弱まった度合い（0〜1） */
  dark: number
  /** 線路が鳴り始めてからの秒数と、電車が来る時刻。鳴っていなければ null（ANM-47） */
  rail: { since: number; comes: number } | null
  /** 点の灯を借りるなら、その置き所。跡よりも先に使う */
  lamp: Lamp | null
}

export const STILL: Readonly<Unrest> = { shake: 0, dark: 0, rail: null, lamp: null }

/** 1枚分の、歩いている人から見た様子 */
export interface TraceView {
  x: number
  z: number
  yaw: number
  /** 見上げる向きが正 */
  pitch: number
  /** 歩いた長さ（m） */
  distance: number
  delta: number
  /** この道を歩き始めてからの秒数 */
  clock: number
  away(px: number, pz: number): number
  /** 正面から右回りの角度。右が正 */
  bearing(px: number, pz: number): number
  /** 体の幅の分も、画面の外に出ているか */
  hidden(px: number, pz: number): boolean
  /** そこから音を立てる */
  cue(kind: TraceSound, px: number, pz: number, level: number): void
  /** 物が動いたので、影を描き直す */
  moved(): void
}

/** 見逃した異変1つが残す跡。stage は見逃してから眠った回数（1か2）で、進むほど灯荘に近づく */
export interface Trace {
  /** 要る物を作る。準備で写しておく地点を返す。もう作ってあれば空 */
  build(stage: number): readonly TraceStop[]
  /** その段階の、初めの姿にする。0 は、跡のない普段の姿 */
  show(stage: number): void
  update?(view: TraceView, stage: number): void
  /** 帰り道に1つだけある点の灯を借りるなら、その位置と明るさ */
  bulb?(x: number, stage: number): Lamp | null
  /** そこには、人や物が立っているか */
  blocks?(x: number, z: number, stage: number): boolean
}

export const turnBetween = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from))

/** 段階ごとの物。parent の区画へ入れる */
interface Setting {
  parts: readonly { parent: Object3D; object: Object3D }[]
  stops: readonly TraceStop[]
}

/** 物を作って出し入れするだけの跡。made は、段階 stage で足す物。keep なら、前の段階の物も残したまま足す。same なら、どの段階でも同じ物を使う */
export function createFixture(made: (stage: number) => Setting, { keep = false, same = false, ...rest }: Omit<Partial<Trace>, 'build'> & { keep?: boolean; same?: boolean } = {}): Trace {
  const built = new Map<number, readonly Object3D[]>()
  return {
    ...rest,
    build(stage) {
      const stops: TraceStop[] = []
      for (const at of same ? [1] : keep ? [1, 2].slice(0, stage) : [stage]) {
        if (built.has(at)) continue
        const { parts, stops: added } = made(at)
        for (const { parent, object } of parts) {
          if (object instanceof Group) mergeStatic(object)
          parent.add(markDynamic(object))
        }
        built.set(at, parts.map(({ object }) => object))
        stops.push(...added)
      }
      return stops
    },
    show(stage) {
      for (const [at, objects] of built) for (const object of objects) object.visible = stage > 0 && (keep || same ? at <= stage : at === stage)
      rest.show?.(stage)
    },
  }
}
