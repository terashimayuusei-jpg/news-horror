import { clamp01, smooth } from '../broadcast/kit.ts'
import { TICKER_ITEMS } from '../broadcast/newsFeed.ts'
import type { Signal, Ticker } from '../broadcast/tvCanvas.ts'
import type { GameState } from '../core/gameState.ts'
import type { ErodeOutcome, FatalEnding, Outcome, WorldOutcome } from './anomalies.ts'

/** 失敗の種類。fatal 系は異変ごとに決まり、残りは誤指摘と侵食の上限到達。 */
export type Ending = FatalEnding | 'mistakes' | 'erosion'

/** 演出の時刻（秒）。映像・効果音・字幕がこの値を参照する。 */
export const TIMELINE = {
  windowIntruder: {
    /** 窓を叩く時刻 */
    bangs: [0.2, 0.75, 1.25],
    glance: 0.35,
    /** 窓を破って落ち、床を転がって目の前で止まる */
    shatter: 1.9,
    land: 2.35,
    settle: 3.3,
    message: 3.3,
    messageEnd: 5,
    /** 部屋が明滅するなか、近づきながら立ち上がる */
    rise: 3.9,
    stand: 7.6,
    /** 立ちきって明かりが落ち着き、顔がこちらを捉える */
    aware: 7.9,
    lunge: 8.75,
    blackout: 9.4,
    end: 10.8,
  },
  doorIntruder: { message: 3.5, messageEnd: 8.1, turn: 1.9, unlock: 3.5, open: 4.2, enter: 5, lunge: 7.6, blackout: 8.1, end: 9.4 },
  tvShadow: { message: 1.3, messageEnd: 6, lost: 0.8, rise: 1.3, reach: 4.6, blackout: 6, end: 7.4 },
  mistakes: { blackout: 2.6, end: 4 },
  erosion: { blackout: 4, end: 5.4 },
  sleep: { tvOff: 0.6, lampOff: 1.8, lieDown: 2.1, eyesClosed: 6.2, end: 7.4 },
} as const

/** 被害が部屋に現れる強さ。 */
export const ESCALATION = {
  /** 爪痕と侵食が現れきるまでの秒数 */
  riseSeconds: 2.5,
  /** 侵食1段階ごとに霧が濃くなる倍率 */
  fogPerErosion: 0.9,
  /** 侵食1段階ごとに部屋の明かりが失われる割合 */
  dimPerErosion: 0.18,
  /** 侵食1段階ごとに広がる黒い染み（0〜1） */
  stainPerErosion: 0.34,
  /** redDarkness の赤みと、視界の端のちらつきの強さ */
  redness: 0.55,
  edgeGlitch: 0.6,
  /** 遠方被害の瞬間に窓へ視線が引かれる角度（ラジアン） */
  glanceYaw: -0.2,
  /** 窓・転がり込んだ床・立ち上がった顔を見る向き（ラジアン） */
  windowView: { yaw: -0.42, pitch: 0.17 },
  floorView: { yaw: -0.24, pitch: -0.24 },
  standView: { yaw: -0.02, pitch: 0.32 },
  /** 立ち上がるあいだの明滅。1秒あたりの切り替え回数と、明るい割合 */
  strobeRate: 5,
  strobeOn: 0.62,
  /** 暗い側の明るさ（0〜1） */
  strobeDark: 0.12,
  /** 玄関を振り向く角度（ラジアン） */
  doorYaw: -2.86,
} as const

interface Aged<T> {
  outcome: T
  /** 発生してからの秒数 */
  age: number
}

/** 放置で積み重なった被害。侵食度は haunts の件数。 */
export interface Damage {
  scars: Aged<WorldOutcome>[]
  haunts: Aged<ErodeOutcome>[]
}

/** 被害を記録し、致命的な場合だけ結末を返す。 */
export function applyOutcome(damage: Damage, outcome: Outcome, maxErosion: number): Ending | null {
  switch (outcome.kind) {
    case 'world':
      damage.scars.push({ outcome, age: 0 })
      return null
    case 'player_erode':
      damage.haunts.push({ outcome, age: 0 })
      return damage.haunts.length >= maxErosion ? 'erosion' : null
    case 'player_fatal':
      return outcome.ending
  }
}

export function ageDamage({ scars, haunts }: Damage, deltaSeconds: number): void {
  for (const entry of [...scars, ...haunts]) entry.age += deltaSeconds
}

/** 被害地域の情報を欠落させ、通常の項目の合間に続報を挟んだティッカー。 */
export function createTicker({ scars }: Damage): Ticker {
  const items = scars.reduce<string[]>(
    (list, { outcome }) => list.map((item) => item.replace(`${outcome.region} 晴れ`, `${outcome.region} ――`)),
    [...TICKER_ITEMS],
  )
  const bulletins = scars.map(({ outcome }) => outcome.bulletin)
  return { items: items.flatMap((item) => [...bulletins, item]), alert: scars.length > 0 }
}

/** 1フレーム分の部屋の様子。room / haunting / tv / hud はこの値を映すだけにする。 */
export interface Atmosphere {
  /** 平常時に対する霧の濃さ */
  fog: number
  /** 平常時に対する部屋全体と電気スタンドの明るさ */
  ambient: number
  lamp: number
  redness: number
  /** 窓の外の火災の赤み */
  fire: number
  stain: number
  signal: Signal
  /** 玄関ドアの開き具合 */
  door: number
  /** 侵入者の進み具合。null は不在 */
  intruder: number | null
  /** 窓からの侵入が始まってからの秒数。null は不在 */
  breakIn: number | null
  /** TV から溢れる影の大きさ。null は不在 */
  shadow: number | null
  /** haste は視線が向きに追いつく速さの倍率 */
  view: { yaw: number; pitch: number; freedom: number; haste: number }
  /** 目線の位置のずれ（m） */
  eyeOffset: [number, number, number]
  edgeGlitch: number
  blackout: number
}

/** 不規則な瞬断。seed ごとに異なるタイミングで 0 か 1 になる。 */
function blink(time: number, seed: number, onRatio: number): number {
  const v = Math.sin((Math.floor(time * 11) + seed) * 127.1) * 43758.5453
  return v - Math.floor(v) < onRatio ? 1 : 0
}

/**
 * ゲーム状態だけから部屋の様子を求める。値を持ち越さないため、
 * 状態を作り直せば部屋・放送・演出もすべて初期状態に戻る。
 */
export function computeAtmosphere(state: Readonly<GameState>, time: number): Atmosphere {
  const { scars, haunts } = state.damage
  const rise = ({ age }: { age: number }): number => smooth(0, ESCALATION.riseSeconds, age)
  const erosion = haunts.reduce((sum, haunt) => sum + rise(haunt), 0)
  const red = Math.max(0, ...haunts.filter((h) => h.outcome.haunt === 'redDarkness').map(rise))
  const t = state.phaseSeconds

  const a: Atmosphere = {
    fog: 1 + erosion * ESCALATION.fogPerErosion,
    ambient: Math.max(1 - erosion * ESCALATION.dimPerErosion, 0.3),
    lamp: 1,
    redness: red * ESCALATION.redness,
    fire: Math.max(0, ...scars.map(rise)),
    stain: clamp01(erosion * ESCALATION.stainPerErosion),
    signal: 'on',
    door: 0,
    intruder: null,
    breakIn: null,
    shadow: null,
    view: { yaw: 0, pitch: 0, freedom: 1, haste: 1 },
    eyeOffset: [0, 0, 0],
    edgeGlitch: red * ESCALATION.edgeGlitch,
    blackout: 0,
  }

  // 侵食中は電気スタンドがときどき瞬断し、発生直後は激しく明滅する
  if (haunts.length > 0) {
    const fresh = haunts.some(({ age }) => age < ESCALATION.riseSeconds)
    const unstable = fresh || Math.sin(time * 0.9) + Math.sin(time * 2.3) > 1.75 - haunts.length * 0.3
    if (unstable) a.lamp = 0.15 + 0.85 * blink(time, 3, 0.5)
  }

  switch (state.phase) {
    case 'title':
      a.signal = 'standby'
      break
    case 'airing':
    case 'resolved':
      break
    case 'missed': {
      const outcome = state.lastOutcome
      if (outcome?.kind === 'world') {
        a.view.yaw = ESCALATION.glanceYaw * smooth(0.2, 1, t) * (1 - smooth(2.8, 3.8, t))
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'surroundHum') {
        // TV の電源が勝手に入り切りを繰り返す
        if (t > 0.3 && t < 3 && blink(time * 0.45, 9, 0.5) === 0) a.signal = 'off'
      }
      break
    }
    case 'finished':
      a.signal = 'ended'
      break
    case 'sleeping':
    case 'cleared':
      applySleep(a, state.phase === 'cleared' ? TIMELINE.sleep.end : t)
      break
    case 'dying':
    case 'gameover':
      if (state.ending) applyEnding(a, state.ending, state.phase === 'gameover' ? TIMELINE[state.ending].end : t, time)
      break
  }
  return a
}

function applySleep(a: Atmosphere, t: number): void {
  const { tvOff, lampOff, lieDown, eyesClosed } = TIMELINE.sleep
  a.signal = t < tvOff ? 'ended' : 'off'
  if (t >= lampOff) {
    a.lamp = 0
    a.ambient *= 0.45
  }
  // ベッドへ横になり、天井を見上げてから目を閉じる
  const lie = smooth(lieDown, eyesClosed - 1, t)
  a.view = { yaw: lie * 0.35, pitch: lie * 0.75, freedom: 1 - smooth(0, lieDown, t), haste: 1 }
  a.eyeOffset = [lie * -0.95, lie * -0.42, lie * -0.35]
  // 一度まばたきしてから閉じきる
  const drowsy = smooth(lieDown + 1.7, lieDown + 2.1, t) * (1 - smooth(lieDown + 2.2, lieDown + 2.7, t))
  a.blackout = Math.max(drowsy * 0.75, smooth(eyesClosed - 0.9, eyesClosed, t))
}

function applyEnding(a: Atmosphere, ending: Ending, t: number, time: number): void {
  const { blackout } = TIMELINE[ending]
  switch (ending) {
    case 'windowIntruder': {
      const line = TIMELINE.windowIntruder
      a.breakIn = t
      const { windowView, floorView, standView, strobeRate, strobeOn, strobeDark } = ESCALATION
      // 窓 → 転がり込んだ床 → 立ち上がるにつれて見上げる
      const toWindow = smooth(line.glance, line.glance + 0.5, t)
      const toFloor = smooth(line.shatter + 0.15, line.settle - 0.3, t)
      const up = smooth(line.rise + 0.3, line.stand - 0.9, t)
      const aim = (axis: 'yaw' | 'pitch'): number => {
        const low = windowView[axis] * toWindow + (floorView[axis] - windowView[axis]) * toFloor
        return low + (standView[axis] - low) * up
      }
      a.view = { yaw: aim('yaw'), pitch: aim('pitch'), freedom: 1 - smooth(0, line.shatter, t), haste: 2.2 }

      // 物音のした窓へ身を乗り出し、転がり込まれると後ずさる
      const peer = smooth(line.glance, line.shatter - 0.3, t) * (1 - smooth(line.shatter + 0.05, line.land + 0.2, t))
      const retreat = smooth(line.shatter + 0.1, line.settle, t)
      const hit = smooth(line.lunge + 0.1, line.lunge + 0.25, t)
      const shake = hit * 0.012
      a.eyeOffset = [
        peer * 0.4 + Math.sin(time * 71) * shake,
        peer * 0.2 - retreat * 0.08 + Math.sin(time * 83) * shake,
        retreat * 0.4 - peer * 0.8 + hit * 0.08,
      ]

      if (t > line.shatter) a.lamp *= 0.4 + 0.6 * blink(time * 0.6, 5, 0.75)
      if (t > line.settle && t < line.stand) {
        // 見えない間に大きくなっているよう、TV もスタンドもまとめて落とす
        const lit = blink((t * strobeRate) / 11, 2, strobeOn)
        if (lit === 0) {
          a.signal = 'off'
          a.lamp = 0
          a.ambient *= strobeDark
        }
      }
      break
    }
    case 'doorIntruder': {
      const line = TIMELINE.doorIntruder
      const turn = smooth(line.turn, line.turn + 1.4, t)
      a.view = { yaw: turn * ESCALATION.doorYaw, pitch: turn * 0.05, freedom: 1 - smooth(0.5, line.turn, t), haste: 1 }
      a.eyeOffset = [turn * -0.05, turn * 0.12, turn * -0.65]
      a.door = smooth(line.open, line.open + 1.5, t)
      a.intruder =
        t < line.turn ? null : 0.72 * clamp01((t - line.enter) / (line.lunge - line.enter)) + 0.28 * smooth(line.lunge, blackout, t)
      if (t > line.unlock) a.lamp *= blink(time, 5, 0.7)
      break
    }
    case 'tvShadow': {
      const line = TIMELINE.tvShadow
      a.signal = t < line.lost ? 'on' : 'lost'
      a.shadow = t < line.rise ? null : 0.6 * smooth(line.rise, line.reach, t) + 0.4 * smooth(line.reach, blackout, t)
      a.fog += 7 * smooth(line.rise, blackout, t)
      a.ambient *= 1 - 0.9 * smooth(line.lost, line.rise + 1, t)
      if (t > line.lost) a.lamp = t < line.rise + 0.6 ? blink(time, 5, 0.4) : 0
      a.view.freedom = 1 - smooth(line.rise, line.reach, t)
      break
    }
    case 'mistakes':
      // 何が本当か分からなくなり、視界が揺らいで途切れる
      a.edgeGlitch = Math.max(a.edgeGlitch, smooth(0, blackout, t))
      a.view.pitch = Math.sin(time * 3.1) * 0.03 * smooth(0, blackout, t)
      a.view.yaw = Math.sin(time * 2.3) * 0.05 * smooth(0, blackout, t)
      if (t > 1.2) a.signal = blink(time, 7, 0.5) ? 'lost' : 'on'
      break
    case 'erosion':
      // 部屋そのものが染みと霧に飲まれる
      a.stain = Math.max(a.stain, smooth(0, blackout, t))
      a.fog += 6 * smooth(0.5, blackout, t)
      a.redness = Math.max(a.redness, 0.9 * smooth(0, 2, t))
      a.edgeGlitch = Math.max(a.edgeGlitch, 0.8 * smooth(0, 2, t))
      a.lamp *= 1 - smooth(1.5, 3, t)
      if (t > 1.5) a.signal = 'lost'
      break
  }
  // 襲来と停電は断ち切るように、それ以外はゆっくり暗転する
  const sudden = ending !== 'mistakes' && ending !== 'erosion'
  a.blackout = smooth(sudden ? blackout - 0.08 : blackout - 1, blackout, t)
  // 暗転した後まで番組の声や砂嵐を残さない
  if (t >= blackout) a.signal = 'off'
}
