import { ALL_NEWS, type Game, GAME, type GameOverReason } from '../core/gameState.ts'
import type { TvClick } from '../core/input.ts'

const HUD = {
  mistakeNoticeSeconds: 1.5,
} as const

const GAME_OVER_TEXT: Record<Exclude<GameOverReason, 'fatal'>, string> = {
  mistakes: '何が本当か、もう分からない。',
  erosion: 'この部屋は、もう自分の部屋ではない。',
}

function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text
}

export interface Hud {
  update(): void
  dispose(): void
}

export function createHud(game: Game): Hud {
  const { state } = game
  const status = document.createElement('div')
  status.className = 'hud-status'
  const message = document.createElement('div')
  message.className = 'hud-message'
  document.body.append(status, message)

  const messageText = (): string => {
    const item = game.current()
    const outcome = item.kind === 'anomaly' ? item.outcome.message : ''
    switch (state.phase) {
      case 'airing':
        return state.sinceMistake < HUD.mistakeNoticeSeconds ? '……気のせいだったようだ。' : ''
      case 'resolved':
        return '異変を指摘した。'
      case 'missed':
        return outcome
      case 'finished':
        return '今夜の放送は終わった。\nもう、眠れる。'
      case 'gameover': {
        const reason = state.gameOverReason
        const text = reason && reason !== 'fatal' ? GAME_OVER_TEXT[reason] : outcome
        return `${text}\nGAME OVER`
      }
    }
  }

  return {
    update() {
      const remaining =
        state.phase === 'finished' ? 0 : state.program.length - state.slotIndex
      setText(
        status,
        `残り ${remaining} 枠　誤指摘 ${state.mistakes}/${GAME.maxMistakes}　侵食 ${state.erosion}/${GAME.maxErosion}`,
      )
      setText(message, messageText())
    },
    dispose() {
      status.remove()
      message.remove()
    },
  }
}

export interface DebugPanel {
  show(click: TvClick): void
  update(): void
  dispose(): void
}

/** DEV 専用。呼び出し側で import.meta.env.DEV を確認すること。 */
export function createDebugPanel(game: Game, onToggleRegions: () => void): DebugPanel {
  const panel = document.createElement('div')
  panel.className = 'debug-panel'
  const info = document.createElement('pre')
  const buttons = document.createElement('div')
  for (const { id } of ALL_NEWS) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = id
    button.addEventListener('click', () => {
      game.debugPlay(id)
      button.blur()
    })
    buttons.append(button)
  }
  panel.append(info, buttons)
  document.body.append(panel)
  let clickText = 'click: -'

  const handleKey = (event: KeyboardEvent): void => {
    if (event.code === 'KeyH' && !event.repeat) onToggleRegions()
  }
  window.addEventListener('keydown', handleKey)

  return {
    show({ source, region, point }) {
      const coords = point ? `(${Math.round(point.x)}, ${Math.round(point.y)})` : '-'
      clickText = `click: ${region ?? 'none'} / ${source} / ${coords}`
    },
    update() {
      const { state } = game
      const item = game.current()
      const target = item.kind === 'anomaly' ? item.target : '正常'
      setText(
        info,
        `${item.id} [${target}] ${state.phase} ${state.phaseSeconds.toFixed(1)}s\n${clickText}\n[H] 領域枠の表示切替`,
      )
    },
    dispose() {
      window.removeEventListener('keydown', handleKey)
      panel.remove()
    },
  }
}
