import { ANOMALIES, type Anomaly, FINALE_OUTCOME, type Outcome, type RoadEnding } from '../anomaly/anomalies.ts'
import { ageDamage, applyOutcome, type Damage, type Ending, hasOmen, NEXT_DAY, TIMELINE, tracesOn } from '../anomaly/escalation.ts'
import { HEAD_START, INTERLUDE } from '../broadcast/broadcastConfig.ts'
import { type CameraIndex, type Cut, cutAt, leadSecondsOf, relaySecondsOf } from '../broadcast/kit.ts'
import { COMMENTARIES, type CommentaryContent } from '../broadcast/commentary.ts'
import { BLUE_SCREENS, type BlueScreen, BULLETINS, type BulletinLines, FINALE, RETRACTION } from '../broadcast/interruptions.ts'
import { type InsertId, LIGHT_NEWS, NEWS, type NewsContent, pageCount } from '../broadcast/newsFeed.ts'
import type { InterludeKind } from '../broadcast/titleCards.ts'
import { AUDIO_POINT, bulletinRect, type BulletinView, type CanvasPoint, CLOCK_RECT, containsPoint, FOOTAGE_REPORTER_RECT, hitTest, newsLayout, PHOTO_RECT, REPORTER_RECT, type RegionId, TICKER_RECT } from '../broadcast/tvCanvas.ts'

export const GAME = {
  /** 放送を見届ける日数 */
  days: 3,
  /** 1日の番組の、普通のニュースの本数 */
  mainSlots: 10,
  /** 1日の番組の、異変の起きないダミー（LIGHT_NEWS）の本数 */
  lightSlots: 2,
  /** 何本目のニュースの後にアイキャッチを挟むか */
  eyecatchAfter: [6],
  /** 何本目のニュースの後に解説を挟むか。アイキャッチと重なるときは、その前に入る */
  commentaryAfter: 9,
  /** 解説に、異変が最大0回・1回・2回現れる比率。必ず異変があると読まれないよう、正常な解説も混ぜる */
  commentaryCountWeights: [3, 4, 3],
  /** アイキャッチで予告する、この後のニュースの本数。異変の起きうるニュースを優先する */
  upcomingHeadlines: 2,
  /** キャスターの出るニュース（スタジオで始まり、ワイプが付く）の割合。残りは、映像と字幕だけで流れる */
  presentedShare: 0.3,
  /**
   * 1日の普通のニュースのうち、異変が1つもない枠の数（最小・最大。一日目は、必ず正常な最初の枠を含む）。
   * ダミーと合わせて、正常な枠が1日の3割ほどになるようにしてある
   */
  normalSlots: [1, 2],
  /**
   * 異変のある枠で、異変が最大1回・2回・3回現れる比率。同時には出さず、指摘された後に次が現れる。
   * 2つ目からは、まだ正常な姿を見せていない文か映像にだけ現れる。残っていなければ、現れないまま終わる
   */
  anomalyCountWeights: [5, 3, 2],
  /** 指摘してから次の異変が現れるまで（最短・最長） */
  reappearSeconds: [2.5, 8],
  /** 1日の中の順番。1に近いほど難易度順に並び、大きいほど入り混じる */
  difficultySpread: 1.6,
  /** 日ごとの選び方。小さいほど、一日目は易しいもの、三日目は難しいものだけになる */
  dayDifficultySpread: 10,
  /**
   * 原稿の1文（または予想表）を出しておく秒数（最短・最長）。枠ごとにばらつかせる。1枠の長さは、これ×文の数。
   * 本文の異変を指摘できる猶予でもあり、流れ去ると放置になる
   */
  pageSeconds: [6.7, 8],
  /** 緊急速報を出しておく秒数。変な速報は、この間に指摘しないと放置になる。指摘すると、訂正を retractionSeconds だけ出す */
  bulletinSeconds: 12,
  retractionSeconds: 5,
  /** 1日に青い画面が映る回数（最小・最大）。三日間で、同じ文言は二度使わない */
  blueScreens: [1, 2],
  /** 青い画面を、枠の始まりと終わりから離す秒数 */
  blueScreenMargin: 4,
  /** 三日目の最後の緊急ニュースで、1文を出しておく秒数。終わり際に差し込み映像が挟まらない長さにする */
  finalePageSeconds: 7.7,
  /** 指摘してから、正誤が分かるまで。合っていても間違っていても同じ長さで、その間は枠の進行も放置の判定も止まる */
  checkingSeconds: 4.6,
  /** 指摘した所の印を消してから、正誤を出すまでの秒数。図鑑の写真に、印を写さないため */
  pointedOffSeconds: 0.35,
  /** 正解後、ノイズが収まって正しいニュースに戻るまで */
  resolvedSeconds: 1.2,
  /** 枠の終わり際に指摘しても、正しいニュースを見せておく最低限の秒数（正解の瞬間から） */
  restoredMinSeconds: 5,
  /** 放置結果を見せてから次枠へ移るまで */
  missedSeconds: 4,
  /** 1日にこの回数の誤指摘でゲームオーバー（1 なら即死）。眠ると0に戻る */
  maxMistakes: 3,
  /** この侵食度でゲームオーバー */
  maxErosion: 3,
  /** 眠るたびに収まる侵食の数。残りは翌日へ持ち越す */
  erosionHealedPerNight: 1,
  /** 差し込み映像に切り替わった直後、直前まで映っていた映像の異変の指摘を認める秒数。過ぎると誤指摘になる */
  insertGraceSeconds: 0.5,
  /** スタジオの全画面から中継へ切り替わった直後、直前まで大きく映っていたキャスターの位置の指摘も認める秒数 */
  leadGraceSeconds: 0.5,
  /** true にすると TV 以外（壁や家具）のクリックも誤指摘に数える */
  countOutsideClicks: false,
} as const

/** 原稿のある1枠。anomalies は前から順に1つずつ現れる候補で、空なら正常な放送。 */
interface ScriptSlotBase {
  /** この枠の放送秒数 */
  seconds: number
  /** 1文を出しておく秒数 */
  pageSeconds: number
  anomalies: readonly Anomaly[]
}

export interface NewsSlot extends ScriptSlotBase {
  kind: 'news'
  content: NewsContent
  /** キャスターの出るニュースか。false なら、映像と字幕だけで流れる。キャスターの異変は、true の枠だけで起きる */
  presented: boolean
  /** この枠に割り込む緊急速報と、現れる時刻（枠の始まりからの秒数）。lines が null なら変な速報で、文面は異変が持つ */
  bulletin?: { id: string; at: number; lines: BulletinLines | null }
  /** この枠の途中で映る青い画面。映っている間、枠の進行は止まる */
  blueScreen?: BlueScreen & { at: number }
  /** 三日目の最後の緊急ニュースか。画面を押すと放送が終わり、最後まで観るとゲームオーバーになる。残り枠には数えない */
  finale?: true
}

/** 解説の1枠。中継や差し込み映像への切り替わりはなく、ほかはニュースと同じように進む。 */
export interface CommentarySlot extends ScriptSlotBase {
  kind: 'commentary'
  content: CommentaryContent
}

/** 異変が現れ、指摘できる枠。残り枠に数える。 */
export type ScriptSlot = NewsSlot | CommentarySlot

/** ニュースの合間のパート。異変は現れず、クリックしても誤指摘に数えない。 */
export interface InterludeSlot {
  kind: InterludeKind
  seconds: number
  /** この後のニュースの正しい見出し。アイキャッチで予告する */
  upcoming: readonly string[]
}

/** 番組の進行表の1つ。 */
export type Slot = ScriptSlot | InterludeSlot

export const isScripted = (slot: Slot): slot is ScriptSlot => slot.kind === 'news' || slot.kind === 'commentary'

/**
 * title: 開始前 / airing: 放送中 / checking: 指摘した直後の「確認中」。正誤はまだ分からない
 * resolved: 正解直後（収まると同じ枠の airing に戻る） / missed: 異変の放置直後
 * blue: 突然の青い画面。指摘はできず、時間が経つと同じ枠の airing に戻る
 * daybreak: 「○日目」の表示。放送はまだ始まらない / walking: コンビニから自宅までの帰り道
 * home: 自室のドアを開ける / indoors: 部屋の中を歩き、弁当を机に置いて、椅子に座るまで
 * seated: 椅子に座り、テレビを点けるまで。終わると放送が始まる / finished: 1日の全枠を生存し就寝待ち
 * sleeping: 就寝演出。終わると翌日の daybreak か、最後の日なら cleared / cleared: クリア結果
 * dying: 失敗演出 / gameover: 失敗結果
 */
export type Phase =
  | 'title'
  | 'daybreak'
  | 'walking'
  | 'home'
  | 'indoors'
  | 'seated'
  | 'airing'
  | 'checking'
  | 'resolved'
  | 'missed'
  | 'blue'
  | 'finished'
  | 'sleeping'
  | 'cleared'
  | 'dying'
  | 'gameover'

/** 効果音など、状態が変わった瞬間にだけ行う処理への合図。 */
export type GameEvent =
  | 'reset'
  | 'daybreak'
  | 'walk'
  | 'home'
  | 'indoors'
  | 'supper'
  | 'seated'
  | 'checking'
  | 'correct'
  | 'mistake'
  | 'world'
  | 'erode'
  | 'dying'
  | 'finished'
  | 'sleep'
  | 'blue'

/** 見逃した異変と、その日（0 から）。翌日からの帰り道に、跡が残る */
export interface Miss {
  id: string
  day: number
}

/** その日を始めた時点の記録。ゲームオーバーの後は、ここからやり直す。 */
interface Checkpoint {
  corrects: number
  missed: number
  mistakes: number
  damage: Damage
  misses: readonly Miss[]
  /** 前日までに流れたニュース・解説・異変・速報・青い画面。三日間で二度は使わない */
  aired: readonly string[]
}

export interface GameState {
  /** 何日目か（0 から） */
  day: number
  checkpoint: Checkpoint
  phase: Phase
  /** 現在の phase に入ってからの秒数 */
  phaseSeconds: number
  /** ドアを開けたのに、コンビニの前へ戻された後か（ANM-19）。1日に1度だけ */
  looped: boolean
  /** 弁当を机に置き始めた時点の phaseSeconds。置くまでは null。indoors の間だけ使う */
  supperAt: number | null
  /** 現在の枠を放送した秒数 */
  slotSeconds: number
  /** 現在の枠で、すでに指摘した異変の数。次に現れるのは anomalies[solvedCount] */
  solvedCount: number
  /** 直前に正しく指摘した時点の slotSeconds */
  solvedAt: number
  /** 次の異変が現れる時点の slotSeconds。もう現れないときは Infinity */
  appearAt: number
  /** いまの異変の演出を進める秒数。HEAD_START から始まり、「確認中」の間も進む。異変がなければ 0 */
  effectSeconds: number
  /** 現在の枠で「確認中」に入った時点の slotSeconds と、止まっていた秒数 */
  holds: readonly { at: number; seconds: number }[]
  /** 「確認中」の指摘。押した時点で決まっていて、確認が終わるまで画面には出さない。found が null なら誤指摘 */
  pending: { found: Anomaly | null; inPicture: boolean; at: CanvasPoint } | null
  /** 現在の枠の青い画面を、もう映したか */
  blueShown: boolean
  /** その日の番組が始まってからの秒数 */
  broadcastSeconds: number
  slotIndex: number
  program: Slot[]
  /** 次に流す番組。放送が終わるかゲームオーバーになったら先に組み、待つ間に映像を準備する。それまでは null */
  upcoming: Slot[] | null
  /** 正しく指摘した数 */
  corrects: number
  /** 放置した異変の数 */
  missed: number
  /** その日の誤指摘の数。前日までの分は checkpoint にある */
  mistakes: number
  /** 直前の誤指摘からの秒数 */
  sinceMistake: number
  damage: Damage
  /** これまでに見逃した異変。その日をやり直すと、その日の分は消える */
  misses: readonly Miss[]
  /** 直前に放置した異変の結果 */
  lastOutcome: Outcome | null
  ending: Ending | null
}

export interface Game {
  readonly state: Readonly<GameState>
  current(): Slot
  /** いま放送に現れている異変 */
  activeAnomaly(): Anomaly | null
  /** いま流れている文の番号。原稿の文の数と同じなら予想表 */
  page(): number
  /** いま画面に出ている緊急速報 */
  bulletin(): BulletinView | null
  /** 画面の座標が、いまの画面構成でどの領域に当たるか。原稿のないパートでは null */
  regionAt(point: CanvasPoint): RegionId | null
  update(deltaSeconds: number): void
  /** onProp は、異変の起きている小物の上をクリックしたか */
  report(region: RegionId | null, point: CanvasPoint | null, onProp: boolean): void
  /** 一日目から始める。 */
  start(): void
  /** ゲームオーバーになった日の最初から、番組を組み直してやり直す。 */
  retryDay(): void
  toTitle(): void
  /** 帰り道で、自室のドアの前に着いた */
  arrive(): void
  /** 帰り道で待っていたものに、捕まった */
  caught(ending: RoadEnding): void
  /** 提げてきた弁当を、机に置く */
  putDown(): void
  /** テレビの前の椅子に座る。弁当を置き終えた後にだけ効く */
  sitDown(): void
  /** 放送終了後にだけ効く */
  sleep(): void
  /**
   * DEV 専用: 現在の枠を、指定したニュースや解説の正常な放送か、指定した異変1つの放送に差し替える。
   * 放送中でなければ最初からやり直す。
   */
  debugPlay(id: string): void
  /** DEV 専用: 異変が最大で指定した回数まで続けて現れる枠を、その場で組む。 */
  debugPlayMany(count: number): void
  /** DEV 専用: 今のニュースを、キャスターの有無を変えて頭から流す。以降にパネルから流すニュースにも効く。 */
  debugPresent(presented: boolean): void
  /** DEV 専用: 普通の速報（BLT-xx）・青い画面（BLU-xx）・三日目の最後の緊急ニュース（FIN-01）を、すぐに起こす。 */
  debugInterrupt(id: string): void
  /** DEV 専用: 現在の枠を、原稿のないパートに差し替える。 */
  debugInterlude(kind: InterludeKind): void
  /** DEV 専用: 現在の枠をすぐに終わらせる。異変が現れていれば放置になる。 */
  debugEndSlot(): void
  /** DEV 専用: 指定した異変を放置した結果をすぐに起こす。 */
  debugMiss(id: string): void
  /** DEV 専用: 指定した日（0 から）の最初へ移る。被害と見逃した記録は今のまま持ち込むので、放置してから翌日へ移ると、帰り道の跡を見られる。 */
  debugDay(day: number): void
  /** DEV 専用: 指定した異変だけを見逃した、翌日の帰り道から始める。ほかの被害と記録は消す。 */
  debugWake(id: string): void
  /** DEV 専用: 帰り道を飛ばして、自室のドアを開ける所から始める。 */
  debugGoHome(): void
  /** DEV 専用: 弁当を置き終えて、椅子に座る所から始める。 */
  debugSit(): void
  /** DEV 専用: 今日の番組を生存して終えた状態にする。last なら最後の日として扱う。 */
  debugFinish(last?: boolean): void
}

/** DEV 専用: 指定した異変が現れるまでの秒数 */
const DEBUG_LEAD_SECONDS = 1.5

function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

const DIFFICULTY_RANK: Readonly<Record<Anomaly['difficulty'], number>> = { easy: 0, medium: 1, hard: 2 }

/** 指定した時点（slotSeconds）から後に、「確認中」で止まっていた秒数。止まっている間も、映像は動き続ける */
const heldSince = ({ holds }: Readonly<GameState>, from: number): number => holds.reduce((sum, { at, seconds }) => sum + (at >= from ? seconds : 0), 0)

/** いま流れている枠の始まりからの、映像の秒数。枠の進行と違い、「確認中」の間も進む */
export const footageSeconds = (state: Readonly<GameState>): number => state.slotSeconds + heldSince(state, 0)

/** いまの文が画面に出てからの、映像の秒数 */
export const sentenceSeconds = (state: Readonly<GameState>, page: number, pageSeconds: number): number => {
  const from = page * pageSeconds
  return state.slotSeconds - from + heldSince(state, from)
}

/** 直前に正しく指摘してからの、映像の秒数。その指摘の「確認中」は含まない */
export const correctedSeconds = ({ slotSeconds, solvedAt, holds }: Readonly<GameState>): number =>
  slotSeconds - solvedAt + holds.reduce((sum, { at, seconds }) => sum + (at > solvedAt ? seconds : 0), 0)

/** いま放送に出ているカット。経過秒には「確認中」の間も入るので、カメラも、その中の動きも止まらない */
export function currentCut(state: Readonly<GameState>, { content, presented, pageSeconds }: Pick<NewsSlot, 'content' | 'presented' | 'pageSeconds'>): Cut {
  const cut = cutAt(content, state.slotSeconds, presented, pageSeconds)
  return { ...cut, seconds: cut.seconds + heldSince(state, state.slotSeconds - cut.seconds) }
}

const isBodyAnomaly = (anomaly: Anomaly | null | undefined): boolean => anomaly?.target === 'body'

const randomIn = ([min, max]: readonly [number, number]): number => min + Math.random() * (max - min)

function createSlot(content: NewsContent | CommentaryContent, anomalies: readonly Anomaly[], presented: boolean): ScriptSlot {
  const pageSeconds = randomIn(GAME.pageSeconds)
  const base = { seconds: pageCount(content) * pageSeconds, pageSeconds, anomalies }
  return 'chart' in content ? { ...base, kind: 'commentary', content } : { ...base, kind: 'news', content, presented }
}

/** next はこの後に続くニュース。 */
function createInterlude(kind: InterludeKind, next: readonly NewsContent[] = []): InterludeSlot {
  const upcoming = [...next].sort((a, b) => Number(LIGHT_NEWS.includes(a)) - Number(LIGHT_NEWS.includes(b))).slice(0, GAME.upcomingHeadlines)
  return { kind, seconds: INTERLUDE.seconds[kind], upcoming: upcoming.map(({ headline }) => headline) }
}

/** 重みに比例した確率で、添字を1つ選ぶ。 */
function pickWeighted(weights: readonly number[]): number {
  let rest = Math.random() * weights.reduce((sum, weight) => sum + weight, 0)
  return Math.max(weights.findIndex((weight) => (rest -= weight) < 0), 0)
}

/**
 * leads の先頭に近い異変を主役に、contents の先頭に近いものから合うニュースや解説を選び、fillers から後に続く異変を足して1枠を組む。
 * 後に続くのは、本文と映像の異変だけ。見出しやキャスターは、正常な姿がもう画面に出ているため
 * presented が false（キャスターの出ないニュース）なら、キャスターの異変は選ばない。
 * 同じ枠では、対象の領域が同じ異変と、2つ目の致命的な異変は選ばない。合う異変が足りなければ count より少なくなる。
 */
function pickAnomalySlot(
  leads: readonly Anomaly[],
  fillers: readonly Anomaly[],
  contents: readonly (NewsContent | CommentaryContent)[],
  count: number,
  presented: boolean,
): ScriptSlot | null {
  const isShown = ({ target }: Anomaly): boolean => target !== 'anchor' || presented
  for (const lead of leads.filter(isShown)) {
    const content = contents.find(lead.fits)
    if (!content) continue
    const anomalies = [lead]
    for (const next of fillers.filter(isShown)) {
      if (anomalies.length >= count) break
      const clash = anomalies.some(
        ({ target, outcome }) => target === next.target || (outcome.kind === 'player_fatal' && next.outcome.kind === 'player_fatal'),
      )
      if (!clash && (next.target === 'body' || next.target === 'video') && !next.leadOnly && next.fits(content)) anomalies.push(next)
    }
    return createSlot(content, anomalies, presented)
  }
  return null
}

/** 進行表に組む前の1枠。どのニュースから選び、異変を最大いくつ重ねるか。 */
interface SlotPlan {
  source: 'main' | 'light'
  count: number
}

/** 1日のニュースの並び。番組は普通のニュースで始まり、その後にダミーを混ぜる。 */
function planNewsSlots(day: number): SlotPlan[] {
  const [minNormal, maxNormal] = GAME.normalSlots
  const normals = minNormal + Math.floor(Math.random() * (maxNormal - minNormal + 1))
  const repeat = (length: number, plan: (i: number) => SlotPlan): SlotPlan[] => Array.from({ length }, (_, i) => plan(i))
  const mains = repeat(GAME.mainSlots, (i) => ({ source: 'main', count: i < normals ? 0 : 1 + pickWeighted(GAME.anomalyCountWeights) }))
  const lights = repeat(GAME.lightSlots, () => ({ source: 'light', count: 0 }))
  const [first, ...rest] = day === 0 ? mains : shuffle(mains)
  return [first, ...shuffle([...rest, ...lights])]
}

/**
 * 毎回ちがう組み合わせを選ぶ。一日目の最初の1枠は「普通の放送」の基準として必ず正常にする。
 * 異変は、早い日ほど、また1日の中でも早い枠ほど、易しいものが出やすい。重ねられるニュースの少ない異変も
 * 埋もれないよう、主役は難易度だけを見て選ぶ。ニュースも異変も、三日間で二度は使わない（aired）。
 */
function createNewsSlots(day: number, aired: readonly string[]): ScriptSlot[] {
  const plans = planNewsSlots(day)
  let unusedNews: readonly NewsContent[] = [...NEWS, ...LIGHT_NEWS].filter(({ id }) => !aired.includes(id))
  const sourceOf = (news: NewsContent): SlotPlan['source'] => (LIGHT_NEWS.includes(news) ? 'light' : 'main')
  const risky = unusedNews.filter((news) => sourceOf(news) !== 'light')
  /** 目安の難易度に近い順。ばらつきを混ぜ、日や枠で決まりきらないようにする */
  const nearest = (items: readonly Anomaly[], rank: number, spread: number): Anomaly[] =>
    items
      .map((item) => ({ item, order: Math.abs(DIFFICULTY_RANK[item.difficulty] - rank) + Math.random() * spread }))
      .sort((a, b) => a.order - b.order)
      .map(({ item }) => item)
  // 翌日の帰り道で結末が来る異変は、最後の日には流さない
  const tooLate: readonly string[] = day + 1 >= GAME.days ? NEXT_DAY : []
  const drawn = nearest(ANOMALIES.filter(({ id, fits }) => !aired.includes(id) && !tooLate.includes(id) && risky.some(fits)), day, GAME.dayDifficultySpread)
  let leads: readonly Anomaly[] = nearest(drawn.splice(0, plans.filter(({ count }) => count > 0).length), 0, GAME.difficultySpread)
  let fillers: readonly Anomaly[] = shuffle(drawn)
  /** 今日すでに使った映像。同じ映像のニュースは、ほかに選べる限り、同じ日に流さない */
  const seen = new Set<InsertId>()
  const isRepeat = ({ inserts }: NewsContent): boolean => inserts.some((id) => seen.has(id))
  const presentedCount = Math.floor(plans.length * GAME.presentedShare + Math.random())
  const presented = shuffle(plans.map((_, i) => i < presentedCount))
  return plans.map(({ source, count }, i) => {
    const contents = shuffle(unusedNews.filter((news) => sourceOf(news) === source)).sort((a, b) => Number(isRepeat(a)) - Number(isRepeat(b)))
    const slot =
      (count > 0 ? pickAnomalySlot([...leads, ...fillers], fillers, contents, count, presented[i]) : null) ??
      createSlot(contents[0], [], presented[i])
    leads = leads.filter((anomaly) => !slot.anomalies.includes(anomaly))
    fillers = fillers.filter((anomaly) => !slot.anomalies.includes(anomaly))
    unusedNews = unusedNews.filter((news) => news !== slot.content)
    if (slot.kind === 'news') for (const id of slot.content.inserts) seen.add(id)
    return slot
  })
}

/** 解説の1枠。最初に現れるのは解説だけの異変から選び、続きはニュースで使わなかった異変も混ぜる。 */
function createCommentarySlot(aired: readonly string[]): ScriptSlot {
  const contents = shuffle(COMMENTARIES.filter(({ id }) => !aired.includes(id)))
  const pool = shuffle(ANOMALIES.filter(({ id, fits }) => !aired.includes(id) && contents.some(fits)))
  const leads = pool.filter(({ fits }) => !NEWS.some(fits))
  const count = pickWeighted(GAME.commentaryCountWeights)
  return (count > 0 ? pickAnomalySlot(leads, pool, contents, count, true) : null) ?? createSlot(contents[0], [], true)
}

/** 枠の冒頭の、スタジオの全画面の長さ。 */
const leadOf = (slot: ScriptSlot): number => (slot.kind === 'news' ? leadSecondsOf(slot.content, slot.presented, slot.pageSeconds) : 0)

/** 中継現場が初めて映る時刻。 */
const relayStartOf = (slot: ScriptSlot): number => (slot.kind === 'news' ? relaySecondsOf(slot.content, slot.presented, slot.pageSeconds) : 0)

/** 枠で使った内容・異変・速報・青い画面のID。変な速報のIDは、異変と同じになる。 */
const idsOf = (slots: readonly Slot[]): string[] =>
  slots.filter(isScripted).flatMap((slot) => {
    const cutIns = slot.kind === 'news' ? [slot.bulletin, slot.blueScreen].flatMap((item) => item?.id ?? []) : []
    return [slot.content.id, ...new Set([...slot.anomalies.map(({ id }) => id), ...cutIns])]
  })

const pickOne = <T>(items: readonly T[]): T | undefined => items[Math.floor(Math.random() * items.length)]

/** 普通の速報、または変な速報（異変）を、枠の途中に重ねる。 */
function withBulletin(slot: NewsSlot, item: (typeof BULLETINS)[number] | Anomaly): NewsSlot {
  const at = randomIn([leadOf(slot) + 1, slot.seconds - GAME.bulletinSeconds - 0.5])
  return 'lines' in item
    ? { ...slot, bulletin: { ...item, at } }
    : { ...slot, bulletin: { id: item.id, at, lines: null }, anomalies: [item] }
}

const withBlueScreen = (slot: NewsSlot, screen: BlueScreen): NewsSlot => ({
  ...slot,
  blueScreen: { ...screen, at: randomIn([GAME.blueScreenMargin, slot.seconds - GAME.blueScreenMargin]) },
})

/**
 * 緊急速報と青い画面を、ニュースの枠へ割り込ませる。ダミーの最中にも起きる。
 * 普通の速報と変な速報は、三日間のどこかで1回ずつ。異変と重ならないよう、異変のない枠にだけ出す。
 */
function addInterruptions(day: number, aired: readonly string[], slots: readonly ScriptSlot[]): ScriptSlot[] {
  const result = [...slots]
  const isUnused = ({ id }: { id: string }): boolean => !aired.includes(id)
  /** 条件に合う枠を1つ選び、割り込ませる。一日目の最初の枠は「普通の放送」の基準なので、何も起こさない */
  const cutIn = (allowed: (slot: NewsSlot) => boolean, change: (slot: NewsSlot) => NewsSlot): void => {
    const index = pickOne(result.flatMap((slot, i) => (i > 0 && slot.kind === 'news' && !slot.bulletin && !slot.blueScreen && allowed(slot) ? [i] : [])))
    const slot = index === undefined ? null : result[index]
    if (index !== undefined && slot?.kind === 'news') result[index] = change(slot)
  }
  for (const kind of [BULLETINS, ANOMALIES.filter(({ target }) => target === 'bulletin')]) {
    // まだ流れていなければ、残りの日数に合わせた確率で流す。最後の日には必ず流れる
    const item = kind.every(isUnused) && Math.random() < 1 / (GAME.days - day) ? pickOne<(typeof BULLETINS)[number] | Anomaly>(kind) : undefined
    if (item) cutIn(({ anomalies }) => anomalies.length === 0, (slot) => withBulletin(slot, item))
  }
  const [fewest, most] = GAME.blueScreens
  const count = fewest + Math.floor(Math.random() * (most - fewest + 1))
  for (const screen of shuffle(BLUE_SCREENS.filter(isUnused)).slice(0, count)) cutIn(() => true, (slot) => withBlueScreen(slot, screen))
  return result
}

const createFinale = (): NewsSlot => {
  const pageSeconds = GAME.finalePageSeconds
  return { kind: 'news', content: FINALE, presented: false, seconds: pageCount(FINALE) * pageSeconds, pageSeconds, anomalies: [], finale: true }
}

/** オープニングで始まり、ニュースの前ごとに「続いてのニュースです」と言い、途中に解説とアイキャッチを挟み、エンディングで終わる、1日の進行表。最後の日だけ、その後に緊急ニュースが割り込む。 */
function createProgram(day: number, aired: readonly string[]): Slot[] {
  const slots = addInterruptions(day, aired, createNewsSlots(day, aired))
  const commentary = createCommentarySlot([...aired, ...idsOf(slots)])
  const isBreak = (count: number): boolean => GAME.eyecatchAfter.some((after) => after === count)
  const body = slots.flatMap((slot, i): Slot[] => [
    ...(i > 0 ? [createInterlude('link')] : []),
    slot,
    ...(i + 1 === GAME.commentaryAfter ? [commentary] : []),
    ...(isBreak(i + 1) ? [createInterlude('eyecatch', slots.slice(i + 1).flatMap((next) => (next.kind === 'news' ? [next.content] : [])))] : []),
  ])
  return [createInterlude('opening'), ...body, createInterlude('ending'), ...(day + 1 >= GAME.days ? [createFinale()] : [])]
}

const describe = (slot: Slot): string => {
  if (!isScripted(slot)) return slot.kind
  const [id, ...rest] = idsOf([slot])
  return `${id} [${rest.join(', ') || '正常'}]`
}

/** 進む秒数を共有しないよう、記録ごと写す。 */
const copyDamage = ({ scars, haunts }: Damage): Damage => ({
  scars: scars.map((entry) => ({ ...entry })),
  haunts: haunts.map((entry) => ({ ...entry })),
})

const NEW_GAME: Checkpoint = { corrects: 0, missed: 0, mistakes: 0, damage: { scars: [], haunts: [] }, misses: [], aired: [] }

/** checkpoint の続きとして、その日の最初の状態を作る。 */
function createState(day = 0, checkpoint: Checkpoint = NEW_GAME): GameState {
  return {
    day,
    checkpoint,
    phase: 'title',
    looped: false,
    phaseSeconds: 0,
    slotSeconds: 0,
    solvedCount: 0,
    solvedAt: 0,
    appearAt: Infinity,
    effectSeconds: 0,
    supperAt: null,
    holds: [],
    pending: null,
    blueShown: false,
    broadcastSeconds: 0,
    slotIndex: 0,
    program: createProgram(day, checkpoint.aired),
    upcoming: null,
    corrects: checkpoint.corrects,
    missed: checkpoint.missed,
    mistakes: 0,
    sinceMistake: Infinity,
    damage: copyDamage(checkpoint.damage),
    misses: checkpoint.misses,
    lastOutcome: null,
    ending: null,
  }
}

interface GameOptions {
  onEvent: (event: GameEvent) => void
  /** 異変の指摘に成功したとき。inPicture は、その異変がいま TV に映っているか（切り替わった直後の猶予では false） */
  onFound: (id: string, inPicture: boolean) => void
  log: (message: string) => void
  /** 今の進行表の映像が、準備できているか。できるまで「○日目」のまま放送を始めない */
  isReady: () => boolean
}

export function createGame({ onEvent, onFound, log, isReady }: GameOptions): Game {
  const state = createState()
  const current = (): Slot => state.program[state.slotIndex]
  const activeAnomaly = (): Anomaly | null => {
    const slot = current()
    return isScripted(slot) && state.slotSeconds >= state.appearAt ? (slot.anomalies[state.solvedCount] ?? null) : null
  }

  const page = (): number => {
    const slot = current()
    if (!isScripted(slot)) return 0
    const { content, pageSeconds } = slot
    // 本文の異変が出ている間は、放置の結果を見せるときも、その文を画面に残す
    const seconds = isBodyAnomaly(activeAnomaly()) ? state.appearAt + pageSeconds / 2 : state.slotSeconds
    return Math.min(Math.floor(seconds / pageSeconds), pageCount(content) - 1)
  }

  const bulletin = (): BulletinView | null => {
    const slot = current()
    if (slot.kind !== 'news' || !slot.bulletin) return null
    const { at, lines } = slot.bulletin
    const { slotSeconds, solvedCount, solvedAt } = state
    if (solvedCount > 0) return slotSeconds < solvedAt + GAME.retractionSeconds ? { lines: RETRACTION, seconds: slotSeconds - at } : null
    const shown = lines ?? activeAnomaly()?.patch?.bulletin
    return shown && slotSeconds >= at && slotSeconds < at + GAME.bulletinSeconds ? { lines: shown, seconds: slotSeconds - at } : null
  }

  /** 本文の異変が現れられる時刻。文の途中で書き換わらないよう、文が出る瞬間に合わせる。 */
  const bodyAppearances = ({ content, pageSeconds }: ScriptSlot, anomaly: Anomaly): number[] => {
    const pages = anomaly.patch?.forecast ? [content.body.length] : [...content.body.keys()]
    return pages.map((index) => index * pageSeconds)
  }

  /** 決まったカメラに切り替わった瞬間にだけ現れる異変の、現れられる時刻。 */
  const cutAppearances = ({ content, pageSeconds }: ScriptSlot, camera: CameraIndex): number[] =>
    'cuts' in content && content.cuts ? content.cuts.flatMap((shot, index) => (shot === camera ? [index * pageSeconds] : [])) : []

  const enter = (phase: Phase): void => {
    state.phase = phase
    state.phaseSeconds = 0
  }

  /** まだ一度も映っていないカメラに切り替わる時刻。正常な姿を見せていないので、後から異変を出せる。 */
  const unseenCuts = ({ content, pageSeconds }: ScriptSlot): number[] =>
    'cuts' in content && content.cuts ? content.cuts.flatMap((shot, index, cuts) => (shot !== 'insert' && !cuts.slice(0, index).includes(shot) ? [index * pageSeconds] : [])) : []

  /** 最初の異変が現れる時刻。正常な姿が目の前で替わらないよう、その領域が初めて映る瞬間に合わせる。 */
  const firstAppearance = (slot: ScriptSlot): number => {
    const { anomalies: [first] } = slot
    if (!first) return Infinity
    if (slot.kind === 'news' && slot.bulletin) return slot.bulletin.at
    if (isBodyAnomaly(first)) return shuffle(bodyAppearances(slot, first))[0]
    if (first.onCut !== undefined) return shuffle(cutAppearances(slot, first.onCut))[0] ?? Infinity
    // 写真の札は、スタジオの間だけ出ていない
    return first.target === 'video' ? relayStartOf(slot) : first.target === 'photo' ? leadOf(slot) : 0
  }

  /** 指摘された後、次の異変が現れる時刻。まだ流れていない文か、まだ映っていない映像が残っていないなら、もう現れない。 */
  const nextAppearance = (slot: ScriptSlot): number => {
    const next = slot.anomalies[state.solvedCount]
    if (!next) return Infinity
    const soonest = state.slotSeconds + randomIn(GAME.reappearSeconds)
    const moments = isBodyAnomaly(next) ? bodyAppearances(slot, next) : next.onCut !== undefined ? cutAppearances(slot, next.onCut) : unseenCuts(slot)
    return moments.find((start) => start >= soonest) ?? Infinity
  }

  /** 現在の枠を頭から放送する。 */
  const airSlot = (): void => {
    state.slotSeconds = 0
    state.solvedCount = 0
    state.solvedAt = 0
    state.holds = []
    state.blueShown = false
    const slot = current()
    state.appearAt = isScripted(slot) ? firstAppearance(slot) : Infinity
    enter('airing')
    log(`放送 ${state.slotIndex + 1}/${state.program.length}: ${describe(slot)}`)
  }

  /** 状態を丸ごと作り直す。部屋・放送・侵食はすべて状態から描くため、これで初期化が済む。 */
  const reset = (day?: number, checkpoint?: Checkpoint): void => {
    Object.assign(state, createState(day, checkpoint))
    onEvent('reset')
  }

  /** program を渡すと、組み直さずにその進行表で始める。 */
  const startDay = (day: number, checkpoint?: Checkpoint, program?: Slot[]): void => {
    reset(day, checkpoint)
    if (program) state.program = program
    enter('daybreak')
    onEvent('daybreak')
    log(`${day + 1}日目: ${state.program.map(describe).join(' / ')}`)
  }

  const isLastDay = (): boolean => state.day + 1 >= GAME.days

  /** その日までに流れた物。翌日の番組からは外す */
  const airedByNow = (): string[] => [...state.checkpoint.aired, ...idsOf(state.program)]

  /** 眠って翌日へ進む。被害と記録は持ち越し、古い侵食から順に収まる。 */
  const nextDay = (): void => {
    const { corrects, missed, mistakes, damage, misses, checkpoint } = state
    startDay(state.day + 1, {
      corrects,
      missed,
      mistakes: checkpoint.mistakes + mistakes,
      damage: { scars: damage.scars, haunts: damage.haunts.slice(GAME.erosionHealedPerNight) },
      misses,
      aired: airedByNow(),
    }, state.upcoming ?? undefined)
  }

  const die = (ending: Ending): void => {
    state.ending = ending
    enter('dying')
    onEvent('dying')
    log(`ゲームオーバー: ${ending}`)
  }

  const finish = (): void => {
    enter('finished')
    if (!isLastDay()) state.upcoming = createProgram(state.day + 1, airedByNow())
    onEvent('finished')
    log(`${state.day + 1}日目 全枠終了: 生存`)
  }

  const nextSlot = (): void => {
    if (state.slotIndex + 1 >= state.program.length) {
      finish()
      return
    }
    state.slotIndex++
    airSlot()
  }

  /** 直前のニュース（または解説）をもう一度挟み、番組の時計も1枠分戻す。残り枠は減らない。 */
  const rewindSlot = (): void => {
    const replay = state.program.slice(0, state.slotIndex).findLast(isScripted) ?? createSlot(NEWS[0], [], true)
    state.program.splice(state.slotIndex + 1, 0, replay)
    state.broadcastSeconds = Math.max(state.broadcastSeconds - replay.seconds, 0)
  }

  const endAiring = (): void => {
    const slot = current()
    if (slot.kind === 'news' && slot.finale) {
      state.lastOutcome = FINALE_OUTCOME
      die(FINALE_OUTCOME.ending)
      return
    }
    const anomaly = activeAnomaly()
    if (!anomaly) {
      nextSlot()
      return
    }
    const { outcome } = anomaly
    state.missed++
    log(`放置 ${anomaly.id} [${outcome.kind}] ${outcome.message}`)
    state.lastOutcome = outcome
    const ending = applyOutcome(state.damage, outcome, GAME.maxErosion)
    if (ending) {
      die(ending)
      return
    }
    state.misses = [...state.misses, { id: anomaly.id, day: state.day }]
    if (outcome.kind === 'player_erode' && outcome.haunt === 'rewind') rewindSlot()
    enter('missed')
    onEvent(outcome.kind === 'world' ? 'world' : 'erode')
  }

  /** 「確認中」を終えて、正誤を出す。 */
  const judge = (): void => {
    const slot = current()
    const { pending } = state
    state.pending = null
    if (!pending || !isScripted(slot)) return
    const { found, inPicture } = pending
    if (found) {
      log(`正解: ${found.id} (${found.target})`)
      state.corrects++
      state.solvedCount++
      state.solvedAt = state.slotSeconds
      state.appearAt = nextAppearance(slot)
      enter('resolved')
      onEvent('correct')
      onFound(found.id, inPicture)
      return
    }
    state.mistakes++
    state.sinceMistake = 0
    log(`誤指摘 ${state.mistakes}/${GAME.maxMistakes}: ${slot.content.id}`)
    enter('airing')
    if (state.mistakes >= GAME.maxMistakes) die('mistakes')
    else onEvent('mistake')
  }

  const ensureOnAir = (): void => {
    const { phase } = state
    if (phase === 'airing' || phase === 'checking' || phase === 'resolved' || phase === 'missed' || phase === 'blue') return
    if (phase !== 'daybreak' && phase !== 'walking' && phase !== 'home' && phase !== 'indoors' && phase !== 'seated') reset()
    airSlot()
  }

  const replaceSlot = (slot: Slot): void => {
    ensureOnAir()
    state.program[state.slotIndex] = slot
    airSlot()
  }

  /** デバッグパネルから流すニュースに、キャスターを出すか */
  let debugPresented = false

  /** 速報や青い画面を試すための、異変のない枠 */
  const plainSlot = (): NewsSlot => {
    const slot = createSlot(shuffle([...NEWS, ...LIGHT_NEWS])[0], [], debugPresented)
    if (slot.kind !== 'news') throw new Error('ニュースの枠を組めませんでした')
    return slot
  }

  const debugBulletin = (item: Parameters<typeof withBulletin>[1]): void => {
    const slot = withBulletin(plainSlot(), item)
    replaceSlot(slot)
    state.slotSeconds = Math.max((slot.bulletin?.at ?? 0) - DEBUG_LEAD_SECONDS, 0)
  }

  const debugInterrupt = (id: string): void => {
    const [normal, screen] = [BULLETINS, BLUE_SCREENS].map((items) => items.find((item) => item.id === id))
    if (normal && 'lines' in normal) debugBulletin(normal)
    else if (screen && 'before' in screen) {
      const slot = withBlueScreen(plainSlot(), screen)
      replaceSlot(slot)
      state.slotSeconds = Math.max((slot.blueScreen?.at ?? 0) - DEBUG_LEAD_SECONDS, 0)
    } else if (id === FINALE.id) replaceSlot(createFinale())
    else throw new Error(`未定義の割り込みID: ${id}`)
  }

  const debugPlay = (id: string): void => {
    const anomaly = ANOMALIES.find((item) => item.id === id)
    if (anomaly?.target === 'bulletin') {
      debugBulletin(anomaly)
      return
    }
    const [content] = shuffle(anomaly ? [...NEWS, ...COMMENTARIES].filter(anomaly.fits) : [...NEWS, ...LIGHT_NEWS, ...COMMENTARIES].filter((item) => item.id === id))
    if (!content) throw new Error(`未定義のニュースID: ${id}`)
    replaceSlot(createSlot(content, anomaly ? [anomaly] : [], debugPresented || anomaly?.target === 'anchor'))
    // 現れる直前まで進め、確認のたびに待たずに済むようにする
    if (anomaly) state.slotSeconds = Math.max(state.appearAt - DEBUG_LEAD_SECONDS, 0)
  }

  return {
    state,
    current,
    activeAnomaly,
    page,
    bulletin,
    regionAt(point) {
      const slot = current()
      if (!isScripted(slot)) return null
      if (bulletin() && slot.kind === 'news' && containsPoint(bulletinRect(slot.presented), point)) return 'bulletin'
      if (activeAnomaly()?.target === 'clock' && containsPoint(CLOCK_RECT, point)) return 'clock'
      if (slot.kind === 'commentary') return hitTest(point, 'commentary')
      const layout = newsLayout(cutAt(slot.content, state.slotSeconds, slot.presented, slot.pageSeconds), slot.presented)
      if (slot.content.photo && layout !== 'studio' && containsPoint(PHOTO_RECT, point)) return 'photo'
      return hitTest(point, layout)
    },
    start() {
      // タイトルの裏で準備の済んだ番組があれば、そのまま流す
      startDay(0, undefined, state.phase === 'title' ? state.program : undefined)
    },
    retryDay() {
      startDay(state.day, state.checkpoint, state.upcoming ?? undefined)
    },
    update(deltaSeconds) {
      state.phaseSeconds += deltaSeconds
      state.sinceMistake += deltaSeconds
      if (state.phase === 'daybreak' && !isReady()) state.phaseSeconds = Math.min(state.phaseSeconds, TIMELINE.daybreak.appear)
      if (state.phase === 'seated' && !isReady()) state.phaseSeconds = Math.min(state.phaseSeconds, TIMELINE.seated.line)
      // 部屋の怪異は、帰り道を歩く間に、見ていない所で進めない
      if (state.phase !== 'walking') ageDamage(state.damage, deltaSeconds)
      const { phase, phaseSeconds } = state
      if (phase === 'airing' || phase === 'checking' || phase === 'resolved' || phase === 'missed' || phase === 'blue' || phase === 'dying') {
        state.broadcastSeconds += deltaSeconds
      }
      if (phase === 'airing' || phase === 'resolved') state.slotSeconds += deltaSeconds
      if (phase === 'checking') state.holds = state.holds.map((hold, i) => (i === state.holds.length - 1 ? { ...hold, seconds: hold.seconds + deltaSeconds } : hold))
      const shown = activeAnomaly()
      state.effectSeconds = shown ? (shown.effect ? (HEAD_START[shown.effect] ?? 0) : 0) + state.slotSeconds - state.appearAt + heldSince(state, state.appearAt) : 0
      if (phase === 'airing') {
        const slot = current()
        const { seconds } = slot
        if (slot.kind === 'news' && slot.blueScreen && !state.blueShown && state.slotSeconds >= slot.blueScreen.at) {
          state.blueShown = true
          enter('blue')
          onEvent('blue')
          log(`青い画面 ${slot.blueScreen.id}`)
          return
        }
        const { solvedCount, solvedAt, appearAt } = state
        const anomaly = activeAnomaly()
        // 本文の異変は、その文が流れ去ると放置になる。速報は、消えると放置になる。ほかは、枠の終わりまで指摘できる
        const end = isBodyAnomaly(anomaly) && isScripted(slot)
          ? Math.min(seconds, appearAt + slot.pageSeconds)
          : anomaly?.target === 'bulletin'
            ? Math.min(seconds, appearAt + GAME.bulletinSeconds)
          : !anomaly && solvedCount > 0
            ? Math.max(seconds, solvedAt + GAME.restoredMinSeconds)
            : seconds
        if (state.slotSeconds >= end) endAiring()
      } else if (phase === 'checking' && phaseSeconds >= GAME.checkingSeconds) judge()
      else if (phase === 'resolved' && phaseSeconds >= GAME.resolvedSeconds) enter('airing')
      else if (phase === 'missed' && phaseSeconds >= GAME.missedSeconds) nextSlot()
      else if (phase === 'blue' && phaseSeconds >= TIMELINE.blueScreen.end) enter('airing')
      else if (phase === 'dying' && state.ending && phaseSeconds >= TIMELINE[state.ending].end) {
        enter('gameover')
        state.upcoming = createProgram(state.day, state.checkpoint.aired)
      }
      else if (phase === 'daybreak' && phaseSeconds >= TIMELINE.daybreak.end) {
        enter('walking')
        onEvent('walk')
      } else if (phase === 'home' && phaseSeconds >= TIMELINE.home.end && !state.looped && tracesOn(state.day, state.misses)['ANM-19']) {
        // 同じ1本が繰り返される。帰り道も、もう1度
        state.looped = true
        enter('walking')
        onEvent('walk')
      } else if (phase === 'home' && phaseSeconds >= TIMELINE.home.end) {
        state.supperAt = null
        enter('indoors')
        onEvent('indoors')
      } else if (phase === 'seated' && phaseSeconds >= TIMELINE.seated.end) airSlot()
      else if (phase === 'sleeping' && phaseSeconds >= TIMELINE.sleep.end) {
        if (isLastDay()) enter('cleared')
        else nextDay()
      }
    },
    report(region, point, onProp) {
      if (state.phase !== 'airing') return
      const slot = current()
      if (!isScripted(slot)) return
      // 緊急ニュースは、画面のどこを押しても放送が終わる
      if (slot.kind === 'news' && slot.finale) {
        if (region !== null) finish()
        return
      }
      // 変な速報を指摘した後の、訂正の文は数えない
      if (region === 'bulletin' && state.solvedCount > 0) return
      // 差し込み映像の間は中継現場が映っていないため、映像の異変は指摘できない
      const cut = slot.kind === 'news' ? cutAt(slot.content, state.slotSeconds, slot.presented, slot.pageSeconds) : null
      const offAir = cut !== null && cut.insert !== null && cut.seconds >= GAME.insertGraceSeconds
      const active = activeAnomaly()
      const found = active?.target === 'video' && offAir ? null : active
      const presented = slot.kind === 'news' && slot.presented
      const justAfterLead = presented && cut !== null && !cut.studio && state.slotSeconds - leadOf(slot) < GAME.leadGraceSeconds
      const hit = found && (region === found.target || (found.target === 'anchor' && region === 'video' && justAfterLead))
      // 映像と字幕だけの画面では、小物が見出しや字幕に重なるため、小物の上なら領域を問わない
      const propUnderText = found?.prop && onProp && slot.kind === 'news' && !slot.presented
      const right = propUnderText || (hit && (!found.prop || onProp)) ? found : null
      if (!right) {
        if (region === null && !GAME.countOutsideClicks) return
        // 遠方被害の続報は異変と紛らわしいため、クリックしても誤指摘に数えない
        if (presented && state.damage.scars.length > 0 && point && containsPoint(TICKER_RECT, point)) return
        // 同じ顔のリポーターも、すでに起きた被害の爪痕として数えない
        const relaying = slot.kind === 'news' && !offAir && cut !== null && !cut.studio && slot.content.caption.kind === 'live'
        if (relaying && hasOmen(state.damage, 'double') && point && containsPoint(presented ? REPORTER_RECT : FOOTAGE_REPORTER_RECT, point)) return
      }
      const cutAway = right?.target === 'video' ? cut !== null && cut.insert !== null : right?.target === 'anchor' && region === 'video'
      state.pending = { found: right, inPicture: !cutAway, at: point ?? AUDIO_POINT }
      state.holds = [...state.holds, { at: state.slotSeconds, seconds: 0 }]
      log(`確認中: ${slot.content.id} (${region ?? 'none'})`)
      enter('checking')
      onEvent('checking')
    },
    toTitle() {
      reset()
    },
    arrive() {
      if (state.phase !== 'walking') return
      enter('home')
      onEvent('home')
    },
    caught(ending) {
      if (state.phase !== 'walking') return
      state.lastOutcome = null
      die(ending)
    },
    putDown() {
      if (state.phase !== 'indoors' || state.supperAt !== null) return
      state.supperAt = state.phaseSeconds
      onEvent('supper')
    },
    sitDown() {
      const { phase, phaseSeconds, supperAt } = state
      if (phase !== 'indoors' || supperAt === null || phaseSeconds - supperAt < TIMELINE.supper.end) return
      enter('seated')
      onEvent('seated')
    },
    sleep() {
      if (state.phase !== 'finished') return
      enter('sleeping')
      onEvent('sleep')
    },
    debugPlay,
    debugPlayMany(count) {
      const queue = shuffle(ANOMALIES)
      const slot = pickAnomalySlot(queue, queue, shuffle(NEWS), count, debugPresented)
      if (slot) replaceSlot(slot)
    },
    debugPresent(presented) {
      debugPresented = presented
      const slot = current()
      if (slot.kind === 'news') replaceSlot({ ...slot, presented })
    },
    debugInterrupt,
    debugInterlude(kind) {
      replaceSlot(createInterlude(kind, shuffle(NEWS)))
    },
    debugEndSlot() {
      if (state.phase === 'airing') endAiring()
    },
    debugMiss(id) {
      debugPlay(id)
      state.slotSeconds = Math.max(state.appearAt, current().seconds)
      endAiring()
    },
    debugDay(day) {
      startDay(day, { ...NEW_GAME, damage: copyDamage(state.damage), misses: state.misses })
    },
    debugWake(id) {
      startDay(1, { ...NEW_GAME, misses: [{ id, day: 0 }] })
    },
    debugGoHome() {
      if (state.phase !== 'walking' && state.phase !== 'daybreak') startDay(state.day, state.checkpoint, state.phase === 'title' ? state.program : undefined)
      enter('home')
      onEvent('home')
    },
    debugSit() {
      enter('seated')
      onEvent('seated')
    },
    debugFinish(last = false) {
      ensureOnAir()
      if (last) state.day = GAME.days - 1
      finish()
    },
  }
}
