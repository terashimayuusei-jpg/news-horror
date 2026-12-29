import { clamp01, smooth } from '../broadcast/kit.ts'
import { TICKER_ITEMS } from '../broadcast/newsFeed.ts'
import type { Signal, Ticker } from '../broadcast/tvCanvas.ts'
import type { GameState } from '../core/gameState.ts'
import type { ErodeOutcome, FatalEnding, HauntId, Outcome, StagedEnding, WorldOmen, WorldOutcome } from './anomalies.ts'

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
  windowPeeper: {
    /** ガラスを叩く時刻。二度目は姿が見えている */
    knocks: [0.5, 0.86, 1.22, 3.5, 3.78, 4.06],
    message: 0.9,
    messageEnd: 3.6,
    glance: 1.1,
    /** 明かりが途切れた一瞬の後、窓の外に立っている */
    flicker: 2.3,
    appear: 2.55,
    /** ガラスに顔を押し付け、口を開く */
    press: 4.5,
    blackout: 7.2,
    end: 8.6,
  },
  windowFace: {
    message: 1.6,
    messageEnd: 4.2,
    glance: 0.5,
    /** 明かりが沈み、暗がりから白い輪郭が浮かぶ */
    dim: 0.9,
    appear: 1.5,
    /** ガラスに顔を押し付け、ひびが走って割れる */
    press: 3.8,
    cracks: [4.6, 5.3, 5.8],
    shatter: 6.3,
    blackout: 7,
    end: 8.2,
  },
  doorKnocker: {
    message: 1.5,
    messageEnd: 4.6,
    /** 番組と同じ3度のノックの後、激しい連打に変わる */
    knocks: [0.4, 0.92, 1.44],
    turn: 1.6,
    pounds: [3, 3.34, 3.66, 3.96, 4.24, 4.5, 4.75, 4.98, 5.2],
    /** 静まり返ってからノブが回り、開く */
    knob: 5.9,
    open: 7.7,
    blackout: 8.2,
    end: 9.6,
  },
  /** 遠方被害・侵食が起きた瞬間の演出（放置直後の数秒間） */
  omen: { flash: 0.7, quake: 0.5, quakeEnd: 3.8 },
  doorVisitor: { creak: 0.2, turn: 0.35, away: 2.9 },
  /** watched: 画面に一文が割り込む間 */
  watched: { show: 0.5, hide: 1.5 },
  /** leak: 水滴の音に気づき、床へ目を落とす間 */
  leak: { look: 0.5, away: 3 },
  /** heatwave: 赤い光が窓を走る時刻 */
  heatwave: { flash: 0.6 },
  /** underBed: 物音のしたベッドへ目を向ける間 */
  underBed: { look: 0.8, away: 3.1 },
  /** poltergeist: 物が浮き上がり、一斉に飛び散って、荒れた形に落ち着くまで */
  poltergeist: { rise: 0.35, slam: 1.75, settle: 2.9 },
  /** mewing: 玄関の外で鳴く時刻と、振り向いて見るドア。爪を立てる音がして、取っ手が少しだけ下がる */
  mewing: { calls: [0.35, 1.75], turn: 0.75, scratches: [2.5, 2.72, 2.9], knob: 2.1, away: 3.2 },
  /** cabbage: 枕に重い物が落ちる時刻・そちらを見る間・葉の間の目が開く時刻 */
  cabbage: { thump: 0.25, look: 0.6, open: 2.1, away: 3.4 },
  /** shelfFace: 棚の奥で音がする時刻・そちらを見る間・暗がりの目が開く時刻 */
  shelfFace: { stir: 0.25, look: 0.55, open: 2, away: 3.4 },
  /** footprints: 壁に最初の足跡が付く時刻と、次の1歩までの間・目で追い終える時刻 */
  footprints: { first: 0.45, every: 0.42, away: 3.5 },
  /** breathBehind: 背後で息を吐く時刻 */
  breathBehind: { exhale: 0.7 },
  doorIntruder: { message: 3.5, messageEnd: 8.1, turn: 1.9, unlock: 3.5, open: 4.2, enter: 5, lunge: 7.6, blackout: 8.1, end: 9.4 },
  tvShadow: { message: 1.3, messageEnd: 6, lost: 0.8, rise: 1.3, reach: 4.6, blackout: 6, end: 7.4 },
  wallEyes: {
    message: 1,
    messageEnd: 4,
    /** 壁の模様が流れ始め、目と顔が増えていく */
    crawl: 0.5,
    spread: 2,
    faces: 2.4,
    full: 6,
    /** TV が、こちらに話しかける間 */
    addresses: [
      { show: 1.5, hide: 2.5, text: 'あなたの ことです' },
      { show: 5.6, hide: 6.5, text: '後ろを 見ないで' },
      { show: 7.3, hide: 8.6, text: 'みんな 知っています' },
    ],
    /** 目を逸らした先（左の壁・右の壁）でも、壁が動いている */
    left: 2.8,
    right: 4.2,
    front: 5.5,
    /** 見つめると閉じていた目が、もう閉じなくなる */
    stare: 6.9,
    /** 部屋が縮み、壁が目の前まで膨らむ */
    press: 7.5,
    blackout: 9.7,
    end: 11,
  },
  signWorker: {
    message: 1.6,
    messageEnd: 4.8,
    /** 背後で重機が動き出し、次第に近く、大きくなる */
    engine: 0.2,
    reverse: 1.3,
    tracks: 2.2,
    breaker: 3.4,
    /** 突然すべての音が消え、耳鳴りだけが残る */
    silence: 6.7,
    /** 振り向くと、すぐ後ろで振りかぶっている */
    turn: 7.9,
    swing: 10.5,
    blackout: 10.74,
    end: 12.4,
  },
  lastTrain: {
    message: 1.1,
    messageEnd: 4.1,
    /** 警報機の鳴り始めと間隔。窓の赤い光も、同じ間隔で入れ替わる */
    bell: 0.3,
    bellEvery: 0.43,
    glance: 0.8,
    front: 3,
    /** 前照灯が近づき、警笛が鳴って、壁にひびが入る */
    lights: 2.4,
    horn: 4.3,
    cracks: [4.8, 5.3, 5.65],
    crash: 5.95,
    blackout: 6.5,
    end: 8.4,
  },
  ceilingShade: {
    message: 1.4,
    messageEnd: 4.4,
    /** 天井を、頭の上から前へ歩いていく足音 */
    steps: [0.3, 0.75, 1.2, 1.65, 2.1, 2.55],
    look: 0.7,
    down: 2.6,
    /** 明かりが途切れるたびに、近づいている */
    near: [3.3, 4.6, 5.7],
    flicker: 0.22,
    /** 天地が入れ替わる間 */
    flip: 6.6,
    flipped: 8.1,
    blackout: 8.9,
    end: 10.2,
  },
  roomFire: {
    message: 1.7,
    messageEnd: 4.7,
    /** マッチを擦り損ねてから、火が点く時刻 */
    strikes: [0.4, 0.95],
    leave: 1.5,
    turn: 1.3,
    /** ドアの下から火が入り、向き直った時には部屋へ回っている */
    ignite: 2.4,
    back: 5.3,
    /** 煙に巻かれ、膝から崩れる */
    sink: 7,
    blackout: 10,
    end: 11.2,
  },
  sealedFace: {
    message: 1,
    messageEnd: 4,
    mouth: 0.4,
    lids: 1.2,
    /** こじ開けようとする時刻。そのたびに、開く幅が狭くなる */
    struggles: [2.4, 3.8, 5],
    sealed: 6.4,
    blackout: 7.8,
    end: 9,
  },
  drainHair: {
    message: 0.7,
    messageEnd: 3.8,
    /** 目の前へ水が滴る時刻 */
    drips: [0.1, 0.75, 1.2],
    /** 天井から髪が垂れ、顔の高さを越えるまで */
    drop: 1.1,
    hung: 3.2,
    /** 見上げると、天井一面から生えている */
    look: 2.9,
    /** 顔の両側から巻きつき、足が床を離れる */
    wrap: 4.7,
    lift: 5.6,
    blackout: 7.5,
    end: 8.8,
  },
  airRaid: {
    message: 1,
    messageEnd: 4.2,
    siren: 0.3,
    glance: 1.3,
    /** 遠くの街へ、光が順に落ちる時刻。音は、近い所ほど早く届く */
    impacts: [2.5, 3.7, 4.6],
    booms: [3.5, 4.3, 5],
    /** 最後の1つが、窓の真ん中で動かずに大きくなる */
    incoming: 5.1,
    burst: 7.3,
    /** 耳鳴りの中で、倒れた床から燃える窓を見上げる */
    fallen: 8.1,
    blackout: 10.6,
    end: 12.2,
  },
  /** 青い画面の文が書き換わり、番組へ戻る時刻 */
  blueScreen: { turn: 2.8, end: 6 },
  mistakes: { blackout: 2.6, end: 4 },
  erosion: { blackout: 4, end: 5.4 },
  /** 「○日目」の表示が消え、部屋が見えてくる */
  daybreak: { appear: 3.2, end: 4.6 },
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
  /** 玄関を振り向く角度（ラジアン）。gapYaw は少しだけ開いた隙間を見る向き */
  doorYaw: -2.86,
  gapYaw: -3.03,
  /** doorVisitor: 影が見える間と、その後のドアの開き具合 */
  gapOpen: 0.5,
  gapRemain: 0.12,
  /** 玄関からの侵入者が、歩いて近づく割合。残りは一気に飛びかかる */
  intruderWalk: 0.72,
  /** 地鳴りによる視界の揺れ（m） */
  quakeShake: 0.014,
  /** daylight が窓に残る強さ（0〜1）。発生直後は 1 まで明るくなる */
  daylightRemain: 0.45,
  /** breathBehind で上乗せされる霧の濃さ */
  breathFog: 1.6,
  /** rewind で部屋と電気スタンドの明かりが失われる割合 */
  rewindDim: 0.22,
  rewindLampDim: 0.45,
  /** watched の後に残る TV のノイズ（0〜1）。割り込みの間は 1 になる */
  interferenceRemain: 0.4,
  /** leak の水溜まりを見る向き（ラジアン） */
  leakView: { yaw: -0.08, pitch: -0.3 },
  /** 水滴が落ちる間隔と、天井から床へ届くまで（秒） */
  dripEvery: 2.3,
  dripFall: 0.7,
  /** underBed のベッドを見る向き（ラジアン）と、一呼吸の長さ（秒） */
  bedView: { yaw: 0.6, pitch: -0.2 },
  bedBreathEvery: 4.4,
  /** cabbage の枕を見る向き（ラジアン） */
  pillowView: { yaw: 0.52, pitch: -0.24 },
  /** shelfFace の棚の奥と、footprints の壁を見る向き（ラジアン） */
  shelfView: { yaw: 0.14, pitch: -0.26 },
  climbView: { yaw: 0.3, pitch: [-0.06, 0.2] },
  /** footprints が壁を登りきる歩数と、その後、天井を近づいてくる歩数・間隔（秒） */
  climbSteps: 6,
  creepSteps: 7,
  creepEvery: 10,
  /** drainHair で見上げる角度（ラジアン）と、吊り上げられる高さ（m） */
  hairView: 0.66,
  hairLift: 0.42,
  /** earWhisper が耳元で繰り返される間隔（秒） */
  whisperEvery: 8.5,
  /** doorKnocker でドアへ寄ってノブを見る向き（ラジアン） */
  knobView: { yaw: -2.95, pitch: -0.02 },
  /** wallEyes で目を逸らす先（左の壁・右の壁）の角度（ラジアン） */
  averted: [0.95, -0.95],
  /** signWorker で真後ろを振り向く角度（ラジアン） */
  behindYaw: -3.02,
  /** wallEyes で部屋が縮むときと、signWorker で振りかぶった姿を見上げるときの画角（平常時への倍率） */
  shrunkFov: 1.5,
  workerFov: 1.5,
  /** signWorker の重機と、lastTrain の電車が近づくときの視界の揺れ（m） */
  machineShake: 0.012,
  trainShake: 0.022,
  /** airRaid で、窓を見上げる倒れた目線（左右・上下・傾き、ラジアン）と、爆風の後の煙の濃さ */
  fallenView: { yaw: -0.5, pitch: 0.34, roll: 0.5 },
  blastDust: 1.6,
  /** 停電したときに残る部屋の明るさ（0〜1） */
  outageDark: 0.03,
  /** roomFire の煙の濃さ（霧の倍率に足す） */
  smoke: 3.2,
  /** ゆっくり暗転する結末。ほかは断ち切るように暗転する */
  slowBlackouts: ['mistakes', 'erosion', 'roomFire', 'sealedFace', 'drainHair', 'airRaid'] as readonly Ending[],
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

export function hasOmen({ scars }: Damage, id: WorldOmen): boolean {
  return scars.some(({ outcome }) => outcome.omen === id)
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
  /** 窓の外の火災の赤み・白い閃光・昼の光 */
  fire: number
  flash: number
  daylight: number
  /** 窓の外の明かりが消えた度合いと、すべての部屋に明かりが点いた度合い */
  darkness: number
  crowded: number
  /** 普段から灯っている窓の外の明かりが、一つずつ消えた度合い */
  unlit: number
  /** 窓の外を走る赤い光・流れていく人の明かり・舞う花びら */
  heat: number
  procession: number
  petals: number
  /** 窓の外へ降りてきた月の高さ（0〜1） */
  moon: number
  stain: number
  /** 部屋の物が浮き上がってからの秒数。飛び散った後も増え続け、荒れたまま残る。null は無事 */
  wreck: number | null
  /** 枕の上の白菜が現れてからの秒数。null は不在 */
  cabbage: number | null
  /** テレビ台の棚の奥に顔が現れてからの秒数と、壁に足跡が付き始めてからの秒数。null は不在 */
  shelfFace: number | null
  footprints: number | null
  /** ベッドの布団が、下からの息で持ち上がる度合い */
  bedSwell: number
  /** 天井からの水滴と、床の水溜まりの広がり */
  leak: number
  /** TV 画面に付いた手形の濃さ */
  handprints: number
  signal: Signal
  /** 番組映像に乗るノイズの強さ */
  interference: number
  /** 番組に割り込む一文。null は割り込みなし */
  interrupt: string | null
  /** 玄関ドアの開き具合 */
  door: number
  /** 叩かれたドアの震えと、ノブの回り具合（0〜1） */
  doorShake: number
  knob: number
  /** 振り向いたときに、ドアへ当たる TV の照り返し（0〜1） */
  doorLight: number
  /** 侵入者の進み具合。null は不在 */
  intruder: number | null
  /** 窓からの侵入が始まってからの秒数。null は不在 */
  breakIn: number | null
  /** 窓に張り付く人物が現れる演出の秒数。null は不在 */
  peeper: number | null
  /** 白い顔が窓に現れる演出の秒数。null は不在 */
  paleFace: number | null
  /** 専用の見せ場がある結末と、始まってからの秒数。null は不在 */
  staged: { ending: StagedEnding; seconds: number } | null
  /** 奥の壁が突き破られてからの秒数。null は無事 */
  crash: number | null
  /** 画角（平常時への倍率） */
  fov: number
  /** 迫ってきた顔で TV が隠れている。この間は、番組を撮らない */
  tvHidden: boolean
  /** 視界の傾き（ラジアン） */
  roll: number
  /** 耳が塞がり、TV の音がこもる度合い（0〜1） */
  muffle: number
  /** 鳴り続ける音と残響が、一切聞こえないか。結末の効果音だけは残る */
  deafened: boolean
  /** 玄関先に影が立っているか */
  visitor: boolean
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

/** ベッドの下の一呼吸。吸って膨らみ、吐いて沈む。age は発生してからの秒数。 */
function bedBreath(age: number): number {
  const phase = (age % ESCALATION.bedBreathEvery) / ESCALATION.bedBreathEvery
  return smooth(0, 0.36, phase) * (1 - smooth(0.42, 0.86, phase))
}

/**
 * ゲーム状態だけから部屋の様子を求める。値を持ち越さないため、
 * 状態を作り直せば部屋・放送・演出もすべて初期状態に戻る。
 */
export function computeAtmosphere(state: Readonly<GameState>, time: number): Atmosphere {
  const { scars, haunts } = state.damage
  const rise = ({ age }: { age: number }): number => smooth(0, ESCALATION.riseSeconds, age)
  const erosion = haunts.reduce((sum, haunt) => sum + rise(haunt), 0)
  const hauntLevel = (id: HauntId): number => Math.max(0, ...haunts.filter((h) => h.outcome.haunt === id).map(rise))
  const omenLevel = (id: WorldOmen): number => Math.max(0, ...scars.filter((s) => s.outcome.omen === id).map(rise))
  const red = hauntLevel('redDarkness')
  const rewound = hauntLevel('rewind')
  const underBed = haunts.find(({ outcome }) => outcome.haunt === 'underBed')
  const wreck = haunts.find(({ outcome }) => outcome.haunt === 'poltergeist')
  const ageOf = (id: HauntId): number | null => haunts.find(({ outcome }) => outcome.haunt === id)?.age ?? null
  const t = state.phaseSeconds

  const a: Atmosphere = {
    fog: 1 + erosion * ESCALATION.fogPerErosion + hauntLevel('breathBehind') * ESCALATION.breathFog,
    ambient: Math.max(1 - erosion * ESCALATION.dimPerErosion - rewound * ESCALATION.rewindDim, 0.3),
    lamp: 1 - rewound * ESCALATION.rewindLampDim,
    redness: red * ESCALATION.redness,
    fire: omenLevel('fire'),
    flash: 0,
    daylight: omenLevel('daylight') * ESCALATION.daylightRemain,
    darkness: omenLevel('dark'),
    crowded: omenLevel('crowded'),
    unlit: omenLevel('cough'),
    heat: 0,
    procession: omenLevel('procession'),
    petals: omenLevel('season'),
    moon: omenLevel('moon'),
    stain: clamp01(erosion * ESCALATION.stainPerErosion),
    wreck: wreck ? wreck.age : null,
    cabbage: ageOf('cabbage'),
    shelfFace: ageOf('shelfFace'),
    footprints: ageOf('footprints'),
    bedSwell: underBed ? bedBreath(underBed.age) : 0,
    leak: hauntLevel('leak'),
    handprints: hauntLevel('handprints'),
    signal: 'on',
    interference: hauntLevel('watched') * ESCALATION.interferenceRemain,
    interrupt: null,
    door: hauntLevel('doorVisitor') * ESCALATION.gapRemain,
    doorShake: 0,
    knob: 0,
    doorLight: 0,
    intruder: null,
    breakIn: null,
    peeper: null,
    paleFace: null,
    staged: null,
    crash: null,
    fov: 1,
    tvHidden: false,
    roll: 0,
    muffle: 0,
    deafened: false,
    visitor: false,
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
    if (unstable) a.lamp *= 0.15 + 0.85 * blink(time, 3, 0.5)
  }

  switch (state.phase) {
    case 'title':
      a.signal = 'standby'
      break
    case 'daybreak': {
      const { appear, end } = TIMELINE.daybreak
      a.signal = 'standby'
      a.blackout = 1 - smooth(appear, end, t)
      break
    }
    case 'airing':
    case 'resolved':
      break
    case 'missed': {
      const outcome = state.lastOutcome
      if (outcome?.kind === 'world') {
        // double だけは窓の外ではなく、TV の中で起きる
        if (outcome.omen !== 'double') a.view.yaw = ESCALATION.glanceYaw * smooth(0.2, 1, t) * (1 - smooth(2.8, 3.8, t))
        applyOmen(a, outcome.omen, t, time)
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'doorVisitor') {
        applyVisitor(a, t)
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'watched') {
        const { show, hide } = TIMELINE.watched
        if (t >= show && t < hide) a.interrupt = '見ているのが分かります'
        a.interference = Math.max(a.interference, smooth(show - 0.3, show, t) * (1 - smooth(hide, hide + 1.2, t)))
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'leak') {
        const { look, away } = TIMELINE.leak
        const down = smooth(look, look + 0.8, t) * (1 - smooth(away, away + 0.8, t))
        a.view = { yaw: down * ESCALATION.leakView.yaw, pitch: down * ESCALATION.leakView.pitch, freedom: 1 - down, haste: 1.4 }
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'underBed') {
        const { look, away } = TIMELINE.underBed
        const toBed = smooth(look, look + 0.7, t) * (1 - smooth(away, away + 0.7, t))
        const { yaw, pitch } = ESCALATION.bedView
        a.view = { yaw: toBed * yaw, pitch: toBed * pitch, freedom: 1 - toBed, haste: 1.6 }
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'earWhisper') {
        // 囁かれた耳（右）から、思わず身を引く
        const flinch = smooth(0.15, 0.5, t) * (1 - smooth(1.6, 2.8, t))
        a.view = { yaw: flinch * 0.1, pitch: 0, freedom: 1 - flinch, haste: 1.6 }
        a.eyeOffset = [flinch * -0.07, flinch * -0.015, 0]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'breathBehind') {
        // 振り向けずに身を固くする
        const { exhale } = TIMELINE.breathBehind
        const tense = smooth(exhale, exhale + 0.4, t) * (1 - smooth(exhale + 1.8, exhale + 2.8, t))
        a.view.freedom = 1 - tense
        a.eyeOffset = [Math.sin(time * 41) * 0.0025 * tense, tense * -0.02, tense * -0.06]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'rewind') {
        // 巻き戻しのように映像が乱れる
        a.interference = Math.max(a.interference, 1 - smooth(0.9, 1.6, t))
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'poltergeist') {
        const { rise, slam } = TIMELINE.poltergeist
        // 浮いた物に釘付けになり、飛んできた缶から身を伏せる
        const frozen = smooth(rise, rise + 0.5, t) * (1 - smooth(slam + 0.9, slam + 1.8, t))
        const duck = smooth(slam, slam + 0.12, t) * (1 - smooth(slam + 0.35, slam + 1.3, t))
        const jolt = t >= slam ? Math.exp((slam - t) * 3.5) * 0.02 : 0
        a.view = { yaw: frozen * -0.06 + duck * 0.1, pitch: frozen * -0.05, freedom: 1 - frozen, haste: 1.8 }
        a.eyeOffset = [duck * -0.09 + Math.sin(time * 67) * jolt, duck * -0.06 + Math.sin(time * 83) * jolt, 0]
        if (t > rise && t < slam + 0.8) a.lamp *= 0.3 + 0.7 * blink(time, 5, 0.6)
        a.interference = Math.max(a.interference, 0.6 * smooth(rise, slam, t) * (1 - smooth(slam + 0.3, slam + 1.2, t)))
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'mewing') {
        applyMewing(a, t, time)
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'cabbage') {
        // 枕元で音がして目をやると、白菜が載っている。身を乗り出したところで、目が開く
        const { look, open, away } = TIMELINE.cabbage
        const toPillow = smooth(look, look + 0.7, t) * (1 - smooth(away, away + 0.7, t))
        const recoil = smooth(open + 0.15, open + 0.4, t)
        const near = smooth(look + 0.4, open, t) * (1 - recoil * 0.6) * toPillow
        const { yaw, pitch } = ESCALATION.pillowView
        a.view = { yaw: toPillow * yaw, pitch: toPillow * pitch, freedom: 1 - toPillow, haste: 1.8 }
        a.eyeOffset = [near * -0.3, near * -0.1, near * -0.5]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'shelfFace') {
        // 棚の奥を確かめようと身をかがめたところで、目が開く
        const { look, open, away } = TIMELINE.shelfFace
        const down = smooth(look, look + 0.7, t) * (1 - smooth(away, away + 0.7, t))
        const near = smooth(look + 0.4, open, t) * (1 - smooth(open + 0.2, open + 0.5, t) * 0.45) * down
        const { yaw, pitch } = ESCALATION.shelfView
        a.view = { yaw: down * yaw, pitch: down * pitch, freedom: 1 - down, haste: 1.8 }
        a.eyeOffset = [near * -0.22, near * -0.38, near * -0.85]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'footprints') {
        // 壁を登っていく足跡を、目で追ってしまう
        const { first, every, away } = TIMELINE.footprints
        const watching = smooth(first, first + 0.6, t) * (1 - smooth(away, away + 0.7, t))
        const climbed = smooth(first + every, first + every * ESCALATION.climbSteps, t)
        const { yaw, pitch } = ESCALATION.climbView
        a.view = { yaw: watching * yaw, pitch: watching * (pitch[0] + (pitch[1] - pitch[0]) * climbed), freedom: 1 - watching, haste: 1.6 }
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'surroundHum') {
        // TV の電源が勝手に入り切りを繰り返す
        if (t > 0.3 && t < 3 && blink(time * 0.45, 9, 0.5) === 0) a.signal = 'off'
      }
      break
    }
    case 'blue':
      a.signal = 'blue'
      break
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

/** footprints が付いている歩数。壁を登りきると、天井を伝って、間を置きながら近づいてくる。 */
export function footprintCount(age: number): number {
  const { first, every } = TIMELINE.footprints
  if (age < first) return 0
  const climbed = Math.floor((age - first) / every) + 1
  const { climbSteps, creepSteps, creepEvery } = ESCALATION
  return Math.min(climbed, climbSteps) + Math.min(Math.floor(Math.max(age - first - every * climbSteps, 0) / creepEvery), creepSteps)
}

/** 遠方被害が起きた瞬間に、自室へ届くもの。 */
function applyOmen(a: Atmosphere, omen: WorldOmen, t: number, time: number): void {
  const line = TIMELINE.omen
  switch (omen) {
    case 'flash':
      a.flash = smooth(line.flash, line.flash + 0.08, t) * (1 - smooth(line.flash + 0.35, line.flash + 2.2, t))
      break
    case 'quake': {
      const strength = smooth(line.quake, line.quake + 0.9, t) * (1 - smooth(line.quakeEnd - 1.5, line.quakeEnd, t))
      const shake = strength * ESCALATION.quakeShake
      a.eyeOffset = [Math.sin(time * 37) * shake, Math.sin(time * 53) * shake * 0.7, Math.sin(time * 29) * shake * 0.5]
      if (strength > 0.3) a.lamp *= 0.35 + 0.65 * blink(time, 13, 0.7)
      break
    }
    case 'daylight':
      a.daylight = Math.max(a.daylight, smooth(0.4, 1.6, t) * (1 - (1 - ESCALATION.daylightRemain) * smooth(2.6, 4, t)))
      break
    case 'crowded':
      // 一部屋ずつ、次々に点いていく
      a.crowded = smooth(0.6, 3, t)
      break
    case 'heatwave': {
      const { flash } = TIMELINE.heatwave
      a.heat = smooth(flash, flash + 0.12, t) * (1 - smooth(flash + 0.4, flash + 2, t))
      break
    }
    case 'laughter':
      // 明かりが一斉に点き、笑い声が遠ざかるにつれて消えていく
      a.crowded = Math.max(a.crowded, smooth(0.4, 1.1, t) * (1 - smooth(1.8, 3.6, t)))
      break
    case 'cough':
      // 起き出した部屋の明かりが、咳に合わせて一つずつ消えていく
      a.crowded = Math.max(a.crowded, 0.6 * smooth(0.3, 0.9, t) * (1 - smooth(1.4, 3.7, t)))
      a.unlit = smooth(3.2, 3.9, t)
      break
    case 'moon':
      // 街並みの影から昇り、こちらを見下ろして止まる
      a.moon = smooth(line.flash, line.flash + 2.6, t)
      break
    case 'fire':
    case 'siren':
    case 'double':
    case 'dark':
    case 'procession':
    case 'season':
      break
  }
}

/** 物音に振り向くと、開いた隙間に影が立っている。向き直ると、もういない。 */
function applyVisitor(a: Atmosphere, t: number): void {
  const { creak, turn, away } = TIMELINE.doorVisitor
  const back = smooth(turn, turn + 0.7, t) * (1 - smooth(away, away + 0.6, t))
  a.view = { yaw: back * ESCALATION.gapYaw, pitch: back * 0.05, freedom: 1 - back, haste: 2.4 }
  a.eyeOffset = [back * -0.05, back * 0.12, back * -0.3]
  a.door = Math.max(smooth(creak, creak + 0.9, t) * ESCALATION.gapOpen * (1 - smooth(away + 0.2, away + 0.9, t)), a.door)
  a.visitor = t < away + 0.6
}

/** 猫の鳴き真似に振り向く。ドアは閉まったまま、内側へ軋み、取っ手が少しだけ下がる。 */
function applyMewing(a: Atmosphere, t: number, time: number): void {
  const { turn, scratches, knob, away } = TIMELINE.mewing
  const back = smooth(turn, turn + 0.7, t) * (1 - smooth(away, away + 0.6, t))
  a.view = { yaw: back * ESCALATION.doorYaw, pitch: back * -0.06, freedom: 1 - back, haste: 2.2 }
  a.eyeOffset = [back * -0.05, back * 0.06, back * -0.25]
  a.doorLight = back * 0.7
  a.knob = 0.4 * smooth(knob, knob + 0.5, t) * (1 - smooth(away - 0.15, away, t))
  a.doorShake = Math.max(0, ...scratches.map((at) => (t >= at ? Math.exp((at - t) * 12) : 0))) * 0.35 * Math.sin(time * 74)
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
      a.tvHidden = hit === 1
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
    case 'windowPeeper': {
      const line = TIMELINE.windowPeeper
      const { windowView } = ESCALATION
      a.peeper = t
      const look = smooth(line.glance, line.glance + 0.6, t)
      // 目を離せないまま、窓へ引き寄せられる
      const drawn = smooth(line.press, blackout - 0.6, t)
      const lean = 0.55 * smooth(line.glance + 0.3, line.appear, t) + 0.45 * drawn
      a.view = {
        yaw: look * windowView.yaw + drawn * 0.22,
        pitch: look * windowView.pitch + drawn * 0.06,
        freedom: 1 - look,
        haste: 1.8,
      }
      a.eyeOffset = [lean * 1.25, lean * 0.42, lean * -1.5]
      if (t > line.flicker && t < line.appear) {
        a.signal = 'off'
        a.lamp = 0
        a.ambient *= 0.1
      } else if (t >= line.appear) a.lamp *= 0.35 + 0.35 * blink(time, 5, 0.8)
      break
    }
    case 'windowFace': {
      const line = TIMELINE.windowFace
      const { windowView } = ESCALATION
      a.paleFace = t
      const look = smooth(line.glance, line.glance + 0.8, t)
      // 正体を確かめようと、窓へ近づいてしまう
      const lean = smooth(line.appear, line.press + 0.6, t)
      const recoil = smooth(line.shatter, line.shatter + 0.2, t)
      a.view = {
        yaw: look * windowView.yaw + lean * 0.16,
        pitch: look * windowView.pitch + lean * 0.04,
        freedom: 1 - look,
        haste: 1.5,
      }
      a.eyeOffset = [lean * 1.15, lean * 0.5, lean * -1.6 + recoil * 0.25]
      const dimmed = smooth(line.dim, line.appear, t)
      a.lamp *= 1 - dimmed * 0.75
      a.ambient *= 1 - dimmed * 0.55
      break
    }
    case 'doorKnocker': {
      const line = TIMELINE.doorKnocker
      const { doorYaw, knobView } = ESCALATION
      const turn = smooth(line.turn, line.turn + 1.2, t)
      // 音が止むと、確かめるようにノブへ目を寄せる
      const near = smooth(line.knob - 0.5, line.knob + 0.7, t)
      a.view = { yaw: turn * (doorYaw + (knobView.yaw - doorYaw) * near), pitch: turn * 0.05 + near * knobView.pitch, freedom: 1 - smooth(0.4, line.turn, t), haste: 1.5 }
      const hit = (times: readonly number[], fade: number): number => Math.max(0, ...times.map((at) => (t >= at ? Math.exp((at - t) * fade) : 0)))
      const pound = hit(line.pounds, 9)
      a.doorShake = Math.max(pound, hit(line.knocks, 14) * 0.25) * Math.sin(time * 74)
      a.doorLight = turn
      // 一度戻してから、ゆっくり最後まで回す
      const test = smooth(line.knob, line.knob + 0.35, t) * (1 - smooth(line.knob + 0.45, line.knob + 0.7, t))
      a.knob = Math.max(test * 0.45, smooth(line.knob + 0.85, line.open - 0.1, t))
      a.door = smooth(line.open, blackout + 0.15, t)
      a.eyeOffset = [turn * -0.05, turn * 0.12 - near * 0.1 + pound * Math.sin(time * 61) * 0.004, turn * -0.45 + near * 0.6]
      if (t > line.pounds[0]) a.lamp *= 0.3 + 0.7 * blink(time, 5, 0.75)
      break
    }
    case 'doorIntruder': {
      const line = TIMELINE.doorIntruder
      const turn = smooth(line.turn, line.turn + 1.4, t)
      a.view = { yaw: turn * ESCALATION.doorYaw, pitch: turn * 0.05, freedom: 1 - smooth(0.5, line.turn, t), haste: 1 }
      a.eyeOffset = [turn * -0.05, turn * 0.12, turn * -0.65]
      a.door = smooth(line.open, line.open + 1.5, t)
      a.intruder =
        t < line.turn
          ? null
          : ESCALATION.intruderWalk * clamp01((t - line.enter) / (line.lunge - line.enter)) + (1 - ESCALATION.intruderWalk) * smooth(line.lunge, blackout, t)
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
    case 'wallEyes': {
      const line = TIMELINE.wallEyes
      a.staged = { ending, seconds: t }
      a.interrupt = line.addresses.find(({ show, hide }) => t >= show && t < hide)?.text ?? null
      if (a.interrupt === null && blink(time, 8, 0.82) === 0) a.interference = 0.7
      // 見つめた壁は止まって見える。目を逸らすたび、視界の端で動く
      const [left, right] = ESCALATION.averted
      const toLeft = smooth(line.left, line.left + 0.7, t) * (1 - smooth(line.right, line.right + 0.8, t))
      const toRight = smooth(line.right, line.right + 0.8, t) * (1 - smooth(line.front, line.front + 0.7, t))
      // TV の声が遠のき、囁きだけがはっきり聞こえる
      a.muffle = smooth(line.crawl, line.spread, t) * 0.85
      a.view = { yaw: toLeft * left + toRight * right, pitch: (toLeft + toRight) * 0.1 + Math.sin(time * 0.8) * 0.02, freedom: 1 - smooth(line.crawl, line.spread, t), haste: 1.7 }
      const shrink = smooth(line.press, blackout, t)
      // 引き伸ばされた部屋が、呼吸に合わせて縮んでいく
      a.fov = 1 - 0.12 * smooth(line.spread, line.stare, t) + 0.03 * Math.sin(time * 1.3) * smooth(line.crawl, line.full, t) + (ESCALATION.shrunkFov - 0.88) * shrink
      a.roll = Math.sin(time * 0.9) * 0.035 * smooth(line.spread, line.full, t)
      a.eyeOffset = [0, 0, shrink * -0.2]
      a.lamp *= 1 - 0.5 * smooth(line.crawl, line.spread, t)
      break
    }
    case 'signWorker': {
      const line = TIMELINE.signWorker
      a.staged = { ending, seconds: t }
      const silent = t >= line.silence
      // 音が大きくなるにつれて、部屋ごと震える
      const roar = silent ? 0 : smooth(line.engine, line.silence, t) ** 1.6
      a.muffle = roar
      const shake = roar * ESCALATION.machineShake
      const turn = smooth(line.turn, line.turn + 1.3, t)
      a.view = { yaw: turn * ESCALATION.behindYaw, pitch: turn * 0.27, freedom: 1 - smooth(line.engine, line.reverse, t), haste: 1.5 }
      a.eyeOffset = [Math.sin(time * 67) * shake, turn * 0.08 + Math.sin(time * 59) * shake, turn * -0.95 + Math.sin(time * 43) * shake * 0.6]
      a.fov = 1 + (ESCALATION.workerFov - 1) * turn
      a.doorShake = roar * Math.sin(time * 61)
      if (roar > 0.25) a.lamp *= 1 - roar * 0.8 * (1 - blink(time, 5, 0.6))
      if (silent) {
        a.deafened = true
        a.lamp *= 0.25
        a.door = 0.9
      }
      break
    }
    case 'lastTrain': {
      const line = TIMELINE.lastTrain
      a.staged = { ending, seconds: t }
      const toWindow = smooth(line.glance, line.glance + 0.7, t) * (1 - smooth(line.front, line.front + 0.6, t))
      const { windowView } = ESCALATION
      a.view = { yaw: toWindow * windowView.yaw, pitch: toWindow * windowView.pitch * 0.5, freedom: 1 - smooth(line.bell, line.glance, t), haste: 1.8 }
      const near = smooth(line.lights, line.crash, t)
      a.muffle = Math.max(smooth(line.bell, line.glance, t) * 0.6, near)
      const crashed = t >= line.crash
      const shake = (near ** 2 + (crashed ? 1.6 : 0)) * ESCALATION.trainShake
      a.eyeOffset = [Math.sin(time * 61) * shake, Math.sin(time * 73) * shake, near * -0.08 + Math.sin(time * 47) * shake * 0.5]
      // 左右の警報灯が、鐘に合わせて入れ替わる
      const beat = (t - line.bell) / line.bellEvery
      if (beat > 0) a.heat = smooth(line.bell, line.glance, t) * (Math.floor(beat) % 2 === 0 ? 0.42 : 0.2) * (0.55 + 0.45 * Math.sin((beat % 1) * Math.PI))
      a.flash = near ** 2 * 0.5 * (0.8 + 0.2 * Math.sin(time * 23))
      if (t > line.horn) {
        a.lamp *= blink(time, 5, 0.55)
        a.signal = blink(time, 8, 0.6) ? 'on' : 'lost'
      }
      if (crashed) {
        a.crash = t - line.crash
        a.signal = 'off'
        a.lamp = 0
      }
      break
    }
    case 'ceilingShade': {
      const line = TIMELINE.ceilingShade
      a.staged = { ending, seconds: t }
      // 頭の上から前へ、足音を目で追う
      const up = smooth(line.look, line.look + 0.6, t) * (1 - smooth(line.down, line.down + 0.5, t))
      const last = line.near[line.near.length - 1]
      // 逆さの顔は目の高さより低い所を近づき、目の前で同じ高さまで上がって来る
      const met = smooth(line.near[0], line.near[1], t) * (1 - smooth(last + 0.3, last + 1.4, t))
      a.view = { yaw: up * 0.05, pitch: up * 0.6 - met * 0.15 + 0.07 * smooth(last + 1, last + 2, t), freedom: 1 - smooth(0.3, line.look, t), haste: 2 }
      a.eyeOffset = [0, 0, smooth(line.near[1], line.near[1] + 0.3, t) * 0.08]
      a.roll = Math.PI * smooth(line.flip, line.flipped, t)
      const cut = line.near.some((at) => t > at - line.flicker && t < at)
      if (cut) {
        a.signal = 'off'
        a.lamp = 0
        a.ambient *= ESCALATION.outageDark
      } else if (t >= line.near[0]) {
        a.lamp *= 0.3
        a.ambient *= t < last ? 0.6 : 0.4
      }
      break
    }
    case 'roomFire': {
      const line = TIMELINE.roomFire
      a.staged = { ending, seconds: t }
      const turn = smooth(line.turn, line.turn + 1, t) * (1 - smooth(line.back, line.back + 1, t))
      const sink = smooth(line.sink, line.sink + 1.6, t)
      // 咳き込むたびに、頭が揺れる
      const cough = smooth(line.back, line.back + 1, t) * Math.max(Math.sin(time * 5.2), 0) ** 6
      a.view = { yaw: turn * ESCALATION.doorYaw + sink * 0.12, pitch: turn * -0.06 - sink * 0.16 - cough * 0.05, freedom: 1 - smooth(0.4, line.turn, t), haste: 1.6 }
      a.eyeOffset = [turn * -0.05, turn * 0.12 - sink * 0.62 - cough * 0.02, turn * -0.5]
      a.roll = sink * 0.32
      a.fog += ESCALATION.smoke * smooth(line.ignite + 1, blackout, t)
      a.redness = Math.max(a.redness, 0.7 * smooth(line.ignite, line.back, t))
      if (t > line.back + 0.4) {
        // 熱で、明かりと TV が落ちる
        a.lamp *= blink(time, 5, 0.4) * (1 - smooth(line.back + 0.8, line.sink, t))
        a.signal = t < line.sink ? 'lost' : 'off'
      }
      break
    }
    case 'sealedFace': {
      const line = TIMELINE.sealedFace
      a.staged = { ending, seconds: t }
      a.muffle = smooth(line.mouth, line.sealed, t)
      // もがいて頭を振る
      const panic = smooth(line.lids, line.struggles[2], t) * (1 - smooth(line.sealed, blackout, t))
      a.view = { yaw: Math.sin(time * 2.7) * 0.09 * panic, pitch: Math.sin(time * 3.9) * 0.05 * panic - 0.05 * panic, freedom: 1 - smooth(line.mouth, line.lids, t), haste: 1.8 }
      a.roll = Math.sin(time * 2.1) * 0.05 * panic
      break
    }
    case 'drainHair': {
      const line = TIMELINE.drainHair
      a.staged = { ending, seconds: t }
      const up = smooth(line.look, line.look + 1, t)
      const caught = smooth(line.wrap, line.lift, t)
      const lift = smooth(line.lift, line.blackout, t)
      // 首を引かれるたびに、体ごと跳ねる
      const pull = lift * (0.5 + 0.5 * Math.max(0, Math.sin((t - line.lift) * 7.5)))
      a.view = { yaw: Math.sin(time * 5.3) * 0.05 * caught, pitch: up * ESCALATION.hairView - caught * 0.2, freedom: 1 - smooth(line.drop, line.look, t), haste: 1.5 }
      a.eyeOffset = [Math.sin(time * 6.1) * 0.012 * caught, pull * ESCALATION.hairLift + lift * 0.15, up * -0.08]
      a.roll = Math.sin(time * 4.3) * 0.09 * lift
      a.muffle = caught
      if (t > line.drop) a.lamp *= 0.35 + 0.65 * blink(time, 7, 0.65)
      a.ambient *= 1 - 0.35 * up
      break
    }
    case 'airRaid': {
      const line = TIMELINE.airRaid
      const { windowView, fallenView, blastDust } = ESCALATION
      a.staged = { ending, seconds: t }
      const look = smooth(line.glance, line.glance + 0.7, t)
      // 光を確かめようと窓へ寄り、最後の1つに気づいて足が止まる
      const lean = smooth(line.glance + 0.4, line.incoming, t)
      const [strike, fall] = [t >= line.burst, smooth(line.burst, line.fallen, t)]
      a.view = {
        yaw: look * windowView.yaw + lean * 0.12 + fall * (fallenView.yaw - windowView.yaw - 0.12),
        pitch: look * windowView.pitch + lean * 0.05 + fall * (fallenView.pitch - windowView.pitch - 0.05),
        freedom: 1 - look,
        haste: strike ? 5 : 1.6,
      }
      const boom = Math.max(0, ...line.booms.map((at, i) => (t >= at ? Math.exp((at - t) * 3.2) * (0.5 + i * 0.4) : 0)))
      const roar = strike ? 0 : smooth(line.incoming, line.burst, t) ** 2
      const shake = (boom + roar * 1.6) * ESCALATION.trainShake * 0.6
      const breath = Math.sin(time * 2.2) * 0.012 * fall
      a.eyeOffset = [
        lean * 0.8 * (1 - fall) + Math.sin(time * 61) * shake - fall * 0.1,
        lean * 0.35 * (1 - fall) + Math.sin(time * 73) * shake - fall * 0.72 + breath,
        lean * -1.1 * (1 - fall) + Math.sin(time * 47) * shake * 0.5 + fall * 0.15,
      ]
      a.roll = fall * fallenView.roll
      // 夜空は暗いまま残し、街の火だけで染めていく。閃光と、こちらへ来る光は airRaid.ts が描く
      a.flash = strike ? Math.exp((line.burst - t) * 2.6) : 0
      a.fire = Math.max(a.fire, 0.45 * line.impacts.reduce((sum, at) => sum + smooth(at, at + 0.8, t) / line.impacts.length, 0))
      if (t >= line.impacts[1]) a.lamp *= t < line.impacts[2] ? blink(time, 5, 0.6) : 0
      if (t >= line.impacts[2]) a.signal = t < line.incoming ? 'lost' : 'off'
      if (strike) {
        a.deafened = true
        a.ambient *= 0.45
        a.redness = Math.max(a.redness, 0.35)
        a.fog += blastDust * smooth(line.burst, line.fallen, t)
      }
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
  const sudden = !ESCALATION.slowBlackouts.includes(ending)
  a.blackout = smooth(sudden ? blackout - 0.08 : blackout - 1, blackout, t)
  // 暗転した後まで番組の声や砂嵐を残さない
  if (t >= blackout) a.signal = 'off'
}
