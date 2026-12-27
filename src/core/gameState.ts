import { ANOMALIES, type Anomaly, type Outcome } from '../anomaly/anomalies.ts'
import { ageDamage, applyOutcome, type Damage, type Ending, TIMELINE } from '../anomaly/escalation.ts'
import { NORMAL_NEWS, type NormalNews } from '../broadcast/newsFeed.ts'
import { type CanvasPoint, containsPoint, type RegionId, TICKER_RECT } from '../broadcast/tvCanvas.ts'

export const GAME = {
  /** 1枠の放送秒数 */
  slotSeconds: 18,
  /** 正解後、次枠へ移るまで */
  resolvedSeconds: 1.2,
  /** 放置結果を見せてから次枠へ移るまで */
  missedSeconds: 4,
  /** この回数の誤指摘でゲームオーバー（1 なら即死） */
  maxMistakes: 3,
  /** この侵食度でゲームオーバー */
  maxErosion: 3,
  /** 連打による二重カウントを防ぐ間隔 */
  mistakeCooldownSeconds: 0.5,
  /** true にすると TV 以外（壁や家具）のクリックも誤指摘に数える */
  countOutsideClicks: false,
} as const

export type ProgramItem = NormalNews | Anomaly

export const ALL_NEWS: readonly ProgramItem[] = [...NORMAL_NEWS, ...ANOMALIES]

/**
 * title: 開始前 / airing: 放送中 / resolved: 正解直後 / missed: 異変の放置直後
 * finished: 全枠を生存し就寝待ち / sleeping: 就寝演出 / cleared: クリア結果
 * dying: 失敗演出 / gameover: 失敗結果
 */
export type Phase =
  | 'title'
  | 'airing'
  | 'resolved'
  | 'missed'
  | 'finished'
  | 'sleeping'
  | 'cleared'
  | 'dying'
  | 'gameover'

/** 効果音など、状態が変わった瞬間にだけ行う処理への合図。 */
export type GameEvent =
  | 'reset'
  | 'correct'
  | 'mistake'
  | 'world'
  | 'erode'
  | 'dying'
  | 'finished'
  | 'sleep'

export interface GameState {
  phase: Phase
  /** 現在の phase に入ってからの秒数 */
  phaseSeconds: number
  /** 現在の枠を放送した秒数 */
  slotSeconds: number
  /** 番組が始まってからの秒数 */
  broadcastSeconds: number
  slotIndex: number
  program: ProgramItem[]
  /** 正しく指摘した数 */
  corrects: number
  mistakes: number
  /** 直前の誤指摘からの秒数 */
  sinceMistake: number
  damage: Damage
  /** 直前に放置した異変の結果 */
  lastOutcome: Outcome | null
  ending: Ending | null
}

export interface Game {
  readonly state: Readonly<GameState>
  current(): ProgramItem
  update(deltaSeconds: number): void
  report(region: RegionId | null, point: CanvasPoint | null): void
  /** 最初から放送を始める。リトライも同じ。 */
  start(): void
  toTitle(): void
  /** 放送終了後にだけ効く */
  sleep(): void
  /** DEV 専用: 現在の枠を指定ニュースに差し替える。放送中でなければ最初からやり直す。 */
  debugPlay(id: string): void
  /** DEV 専用: 指定した異変を放置した結果をすぐに起こす。 */
  debugMiss(id: string): void
  /** DEV 専用: 番組を生存して終えた状態にする。 */
  debugFinish(): void
}

function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/** 最初の1枠は「普通の放送」の基準として必ず正常ニュースにする。 */
function createProgram(): ProgramItem[] {
  const [opening, ...restNormal] = shuffle(NORMAL_NEWS)
  return [opening, ...shuffle([...restNormal, ...ANOMALIES])]
}

function createState(): GameState {
  return {
    phase: 'title',
    phaseSeconds: 0,
    slotSeconds: 0,
    broadcastSeconds: 0,
    slotIndex: 0,
    program: createProgram(),
    corrects: 0,
    mistakes: 0,
    sinceMistake: Infinity,
    damage: { scars: [], haunts: [] },
    lastOutcome: null,
    ending: null,
  }
}

interface GameOptions {
  onEvent: (event: GameEvent) => void
  log: (message: string) => void
}

export function createGame({ onEvent, log }: GameOptions): Game {
  const state = createState()
  const current = (): ProgramItem => state.program[state.slotIndex]

  const enter = (phase: Phase): void => {
    state.phase = phase
    state.phaseSeconds = 0
    if (phase === 'airing') {
      state.slotSeconds = 0
      log(`放送 ${state.slotIndex + 1}/${state.program.length}: ${current().id}`)
    }
  }

  /** 状態を丸ごと作り直す。部屋・放送・侵食はすべて状態から描くため、これで初期化が済む。 */
  const reset = (): void => {
    Object.assign(state, createState())
    onEvent('reset')
  }

  const start = (): void => {
    reset()
    enter('airing')
  }

  const die = (ending: Ending): void => {
    state.ending = ending
    enter('dying')
    onEvent('dying')
    log(`ゲームオーバー: ${ending}`)
  }

  const finish = (): void => {
    enter('finished')
    onEvent('finished')
    log('全枠終了: 生存')
  }

  const nextSlot = (): void => {
    if (state.slotIndex + 1 >= state.program.length) {
      finish()
      return
    }
    state.slotIndex++
    enter('airing')
  }

  const endAiring = (): void => {
    const item = current()
    if (item.kind === 'normal') {
      nextSlot()
      return
    }
    const { outcome } = item
    log(`放置 ${item.id} [${outcome.kind}] ${outcome.message}`)
    state.lastOutcome = outcome
    const ending = applyOutcome(state.damage, outcome, GAME.maxErosion)
    if (ending) {
      die(ending)
      return
    }
    enter('missed')
    onEvent(outcome.kind === 'world' ? 'world' : 'erode')
  }

  const ensureOnAir = (): void => {
    const { phase } = state
    if (phase !== 'airing' && phase !== 'resolved' && phase !== 'missed') start()
  }

  const debugPlay = (id: string): void => {
    const item = ALL_NEWS.find((news) => news.id === id)
    if (!item) throw new Error(`未定義のニュースID: ${id}`)
    ensureOnAir()
    state.program[state.slotIndex] = item
    enter('airing')
  }

  return {
    state,
    current,
    start,
    update(deltaSeconds) {
      state.phaseSeconds += deltaSeconds
      state.sinceMistake += deltaSeconds
      ageDamage(state.damage, deltaSeconds)
      const { phase, phaseSeconds } = state
      if (phase === 'airing' || phase === 'resolved' || phase === 'missed' || phase === 'dying') {
        state.broadcastSeconds += deltaSeconds
      }
      if (phase === 'airing') {
        state.slotSeconds += deltaSeconds
        if (state.slotSeconds >= GAME.slotSeconds) endAiring()
      } else if (phase === 'resolved' && phaseSeconds >= GAME.resolvedSeconds) nextSlot()
      else if (phase === 'missed' && phaseSeconds >= GAME.missedSeconds) nextSlot()
      else if (phase === 'dying' && state.ending && phaseSeconds >= TIMELINE[state.ending].end) enter('gameover')
      else if (phase === 'sleeping' && phaseSeconds >= TIMELINE.sleep.end) enter('cleared')
    },
    report(region, point) {
      if (state.phase !== 'airing') return
      const item = current()
      if (item.kind === 'anomaly') {
        const { target, extraHitRect } = item
        const inExtra = point && extraHitRect ? containsPoint(extraHitRect, point) : false
        if (region === target || inExtra) {
          log(`正解: ${item.id} (${target})`)
          state.corrects++
          enter('resolved')
          onEvent('correct')
          return
        }
      }
      if (region === null && !GAME.countOutsideClicks) return
      // 遠方被害の続報は異変と紛らわしいため、クリックしても誤指摘に数えない
      if (state.damage.scars.length > 0 && point && containsPoint(TICKER_RECT, point)) return
      if (state.sinceMistake < GAME.mistakeCooldownSeconds) return
      state.mistakes++
      state.sinceMistake = 0
      log(`誤指摘 ${state.mistakes}/${GAME.maxMistakes}: ${item.id} (${region ?? 'none'})`)
      if (state.mistakes >= GAME.maxMistakes) die('mistakes')
      else onEvent('mistake')
    },
    toTitle() {
      reset()
    },
    sleep() {
      if (state.phase !== 'finished') return
      enter('sleeping')
      onEvent('sleep')
    },
    debugPlay,
    debugMiss(id) {
      debugPlay(id)
      state.slotSeconds = GAME.slotSeconds
      endAiring()
    },
    debugFinish() {
      ensureOnAir()
      finish()
    },
  }
}
