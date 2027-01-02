import { createButton, createElement } from './dom.ts'

/** 使った素材と道具。ASSETS.md の、表記の要るものと揃える。VOICEVOX Nemo の表記は、利用の条件なので消さない */
const CREDITS: readonly { title: string; items: readonly string[] }[] = [
  { title: '声', items: ['VOICEVOX Nemo'] },
  { title: '人物の素体', items: ['MakeHuman / MPFB2（CC0 1.0）', 'Microsoft Rocketbox（MIT License）'] },
  { title: '質感と環境光', items: ['Poly Haven（CC0 1.0）'] },
  { title: '描画', items: ['three.js（MIT License）'] },
]
const NOTE = 'キャスターや取材を受ける人の声は、すべて合成音声です。登場する人物・団体・地名・出来事は、すべて架空のものです。'

export interface CreditsView {
  open(): void
  close(): void
}

/** クレジット。behind は、開いている間は操作できなくする画面。 */
export function createCreditsView(behind: HTMLElement): CreditsView {
  let view: HTMLElement | null = null
  let opener: Element | null = null

  const close = (): void => {
    if (!view) return
    view.remove()
    view = null
    behind.inert = false
    if (opener instanceof HTMLElement) opener.focus()
  }

  return {
    open() {
      if (view) return
      opener = document.activeElement
      const list = createElement('dl', '')
      for (const { title, items } of CREDITS) list.append(createElement('dt', '', title), ...items.map((item) => createElement('dd', '', item)))
      const back = createButton('戻る', close)
      const actions = createElement('div', 'hud-actions')
      actions.append(back)
      view = createElement('div', 'credits')
      view.setAttribute('role', 'dialog')
      view.ariaModal = 'true'
      view.ariaLabel = 'クレジット'
      view.append(createElement('h1', '', 'クレジット'), list, createElement('p', '', NOTE), actions)
      view.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') close()
      })
      document.body.append(view)
      behind.inert = true
      back.focus()
    },
    close,
  }
}
