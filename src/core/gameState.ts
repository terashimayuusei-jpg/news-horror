import { ANOMALIES, type Anomaly } from '../anomaly/anomalies.ts'
import { NORMAL_NEWS, type NormalNews } from '../broadcast/newsFeed.ts'
import { type CanvasPoint, containsPoint, type RegionId } from '../broadcast/tvCanvas.ts'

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
 * airing: 放送中 / resolved: 正解直後 / missed: 異変の放置直後
 * finished: 全枠を生存 / gameover: 失敗
 */
export type Phase = 'airing' | 'resolved' | 'missed' | 'finished' | 'gameover'
export type GameOverReason = 'mistakes' | 'erosion' | 'fatal'

export interface GameState {
  phase: Phase
  /** 現在の phase に入ってからの秒数 */
  phaseSeconds: number
  slotIndex: number
  program: ProgramItem[]
  mistakes: number
  /** 直前の誤指摘からの秒数 */
  sinceMistake: number
  erosion: number
  gameOverReason: GameOverReason | null
}

export interface Game {
  readonly state: Readonly<GameState>
  current(): ProgramItem
  update(deltaSeconds: number): void
  report(region: RegionId | null, point: CanvasPoint | null): void
  /** DEV 専用: 現在の枠を指定ニュースに差し替える。終了後なら最初からやり直す。 */
  debugPlay(id: string): void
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
    phase: 'airing',
    phaseSeconds: 0,
    slotIndex: 0,
    program: createProgram(),
    mistakes: 0,
    sinceMistake: Infinity,
    erosion: 0,
    gameOverReason: null,
  }
}

export function createGame(log: (message: string) => void): Game {
  const state = createState()
  const current = (): ProgramItem => state.program[state.slotIndex]

  const enter = (phase: Phase): void => {
    state.phase = phase
    state.phaseSeconds = 0
    if (phase === 'airing') {
      log(`放送 ${state.slotIndex + 1}/${state.program.length}: ${current().id}`)
    }
  }

  const gameOver = (reason: GameOverReason): void => {
    state.gameOverReason = reason
    enter('gameover')
    log(`ゲームオーバー: ${reason}`)
  }

  const nextSlot = (): void => {
    if (state.slotIndex + 1 >= state.program.length) {
      enter('finished')
      log('全枠終了: 生存')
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
    const { kind, message } = item.outcome
    log(`放置 ${item.id} [${kind}] ${message}`)
    if (kind === 'player_fatal') {
      gameOver('fatal')
      return
    }
    if (kind === 'player_erode' && ++state.erosion >= GAME.maxErosion) {
      gameOver('erosion')
      return
    }
    enter('missed')
  }

  enter('airing')

  return {
    state,
    current,
    update(deltaSeconds) {
      state.phaseSeconds += deltaSeconds
      state.sinceMistake += deltaSeconds
      if (state.phase === 'airing' && state.phaseSeconds >= GAME.slotSeconds) endAiring()
      else if (state.phase === 'resolved' && state.phaseSeconds >= GAME.resolvedSeconds) nextSlot()
      else if (state.phase === 'missed' && state.phaseSeconds >= GAME.missedSeconds) nextSlot()
    },
    report(region, point) {
      if (state.phase !== 'airing') return
      const item = current()
      if (item.kind === 'anomaly') {
        const { target, extraHitRect } = item
        const inExtra = point && extraHitRect ? containsPoint(extraHitRect, point) : false
        if (region === target || inExtra) {
          log(`正解: ${item.id} (${target})`)
          enter('resolved')
          return
        }
      }
      if (region === null && !GAME.countOutsideClicks) return
      if (state.sinceMistake < GAME.mistakeCooldownSeconds) return
      state.mistakes++
      state.sinceMistake = 0
      log(`誤指摘 ${state.mistakes}/${GAME.maxMistakes}: ${item.id} (${region ?? 'none'})`)
      if (state.mistakes >= GAME.maxMistakes) gameOver('mistakes')
    },
    debugPlay(id) {
      const item = ALL_NEWS.find((news) => news.id === id)
      if (!item) throw new Error(`未定義のニュースID: ${id}`)
      if (state.phase === 'gameover' || state.phase === 'finished') {
        Object.assign(state, createState())
      }
      state.program[state.slotIndex] = item
      enter('airing')
    },
  }
}
