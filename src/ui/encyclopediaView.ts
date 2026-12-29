import { ANOMALIES, type Anomaly } from '../anomaly/anomalies.ts'
import { type Encyclopedia, ENCYCLOPEDIA } from '../core/encyclopedia.ts'
import { createButton, createElement } from './dom.ts'

/** 1行に並べる枠の数。style.css の .encyclopedia-grid と揃える */
const COLUMNS = 10

const TARGET_TEXT: Record<Anomaly['target'], string> = {
  video: '映像',
  anchor: 'キャスター・解説者',
  chart: '解説の図表',
  headline: '見出し',
  body: '本文',
  audio: '音声',
  bulletin: '緊急速報',
  photo: '写真',
  clock: '画面の時刻',
}

const DIFFICULTY_TEXT: Record<Anomaly['difficulty'], string> = {
  easy: '気づきやすい',
  medium: '注意していれば気づく',
  hard: '気づきにくい',
}

const OUTCOME_TEXT: Record<Anomaly['outcome']['kind'], string> = {
  world: '遠くの街に、被害が及ぶ',
  player_erode: 'この部屋が、侵される',
  player_fatal: '命を落とす',
}

/** 矢印キーなどで動く先。端では止まる */
const MOVES: Readonly<Record<string, (index: number) => number>> = {
  ArrowLeft: (index) => index - 1,
  ArrowRight: (index) => index + 1,
  ArrowUp: (index) => (index < COLUMNS ? index : index - COLUMNS),
  ArrowDown: (index) => (index + COLUMNS < ENCYCLOPEDIA.slots ? index + COLUMNS : index),
  Home: () => 0,
  End: () => ENCYCLOPEDIA.slots - 1,
}

const byNumber = new Map(ANOMALIES.map((anomaly) => [Number(anomaly.id.slice('ANM-'.length)), anomaly]))

function createPhoto(source: string): HTMLImageElement {
  const image = document.createElement('img')
  image.src = source
  // 名前は、枠の読み上げと説明の見出しにある
  image.alt = ''
  return image
}

export interface EncyclopediaView {
  open(): void
  close(): void
}

/** 異変の図鑑。左に全枠、右に選んだ枠の説明を出す。behind は、開いている間は操作できなくする画面。 */
export function createEncyclopediaView(encyclopedia: Encyclopedia, behind: HTMLElement): EncyclopediaView {
  let view: HTMLElement | null = null
  let opener: Element | null = null

  const detailOf = (index: number): HTMLElement[] => {
    const anomaly = byNumber.get(index + 1)
    const number = createElement('p', 'encyclopedia-number', `No. ${index + 1}`)
    const frame = createElement('div', 'encyclopedia-photo')
    if (!anomaly) {
      return [frame, number, createElement('h2', '', '――'), createElement('p', '', 'この枠の異変は、まだどこにも現れていない。')]
    }
    const known = encyclopedia.has(anomaly.id)
    const photo = known ? encyclopedia.photoOf(anomaly.id) : null
    if (photo) frame.append(createPhoto(photo))
    else frame.textContent = known ? '写真は残っていない' : '？'
    const facts = createElement('dl', '')
    const addFact = (label: string, ...texts: string[]): void =>
      facts.append(createElement('dt', '', label), ...texts.map((text) => createElement('dd', '', text)))
    addFact('現れる所', TARGET_TEXT[anomaly.target])
    addFact('違和感', DIFFICULTY_TEXT[anomaly.difficulty])
    if (known) addFact('見逃すと', OUTCOME_TEXT[anomaly.outcome.kind], anomaly.outcome.message)
    return [frame, number, createElement('h2', '', known ? anomaly.name : '？？？'), facts]
  }

  const createCell = (index: number, select: (index: number) => void): HTMLButtonElement => {
    const anomaly = byNumber.get(index + 1)
    const known = anomaly !== undefined && encyclopedia.has(anomaly.id)
    const cell = createButton('', () => select(index))
    cell.tabIndex = -1
    cell.dataset.state = known ? 'found' : anomaly ? 'unknown' : 'vacant'
    if (known && encyclopedia.isUnread(anomaly.id)) cell.dataset.unread = ''
    cell.setAttribute('aria-label', `${index + 1}番 ${known ? anomaly.name : anomaly ? '見つけていない異変' : '空き'}`)
    const photo = known ? encyclopedia.photoOf(anomaly.id) : null
    if (photo) cell.append(createPhoto(photo))
    else cell.textContent = String(index + 1)
    return cell
  }

  /** 開いたときに選んでおく枠。見つけたばかりのもの、なければ最初に見つかるもの */
  const firstShown = (): number => {
    const numbers = [...byNumber].filter(([, { id }]) => encyclopedia.has(id))
    const [number] = numbers.find(([, { id }]) => encyclopedia.isUnread(id)) ?? numbers[0] ?? [1]
    return number - 1
  }

  const close = (): void => {
    if (!view) return
    view.remove()
    view = null
    behind.inert = false
    encyclopedia.markAllRead()
    if (opener instanceof HTMLElement) opener.focus()
  }

  return {
    open() {
      if (view) return
      opener = document.activeElement
      const detail = createElement('div', 'encyclopedia-detail')
      const grid = createElement('div', 'encyclopedia-grid')
      let selected = firstShown()
      const select = (index: number): void => {
        cells[selected].tabIndex = -1
        cells[selected].ariaPressed = 'false'
        selected = index
        cells[index].tabIndex = 0
        cells[index].ariaPressed = 'true'
        cells[index].focus()
        detail.replaceChildren(...detailOf(index))
      }
      const cells = Array.from({ length: ENCYCLOPEDIA.slots }, (_, index) => createCell(index, select))
      grid.append(...cells)
      grid.addEventListener('keydown', (event) => {
        const move = MOVES[event.key]
        if (!move) return
        event.preventDefault()
        select(Math.min(Math.max(move(selected), 0), cells.length - 1))
      })

      const header = createElement('div', 'encyclopedia-header')
      header.append(
        createElement('h1', '', '異変の図鑑'),
        createElement('p', '', `${encyclopedia.count()} / ${ENCYCLOPEDIA.slots}`),
        createButton('戻る', close),
      )
      view = createElement('div', 'encyclopedia')
      view.setAttribute('role', 'dialog')
      view.ariaModal = 'true'
      view.ariaLabel = '異変の図鑑'
      view.append(header, grid, detail)
      view.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') close()
      })
      document.body.append(view)
      behind.inert = true
      select(selected)
    },
    close,
  }
}
