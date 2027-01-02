import { AMBUSH_ENDINGS, type Atmosphere, type Ending, TIMELINE } from '../anomaly/escalation.ts'
import { ANOMALIES } from '../anomaly/anomalies.ts'
import { LIVE_LOOK } from '../broadcast/broadcastConfig.ts'
import { COMMENTARIES } from '../broadcast/commentary.ts'
import { CAMERA_INDEXES } from '../broadcast/kit.ts'
import { BLUE_SCREENS, BULLETINS, FINALE } from '../broadcast/interruptions.ts'
import { LIGHT_NEWS, NEWS } from '../broadcast/newsFeed.ts'
import type { DebugCamera } from '../broadcast/tvCanvas.ts'
import { type Game, GAME, isScripted, type Phase, type Slot } from '../core/gameState.ts'
import type { BenchmarkGroup } from '../core/benchmark.ts'
import { PHONE, settleIn } from '../core/device.ts'
import { type Encyclopedia, ENCYCLOPEDIA } from '../core/encyclopedia.ts'
import type { TvClick } from '../core/input.ts'
import type { HomeStep } from '../scene/homecoming.ts'
import { createButton, createElement, setText } from './dom.ts'
import { createCreditsView } from './creditsView.ts'
import { createEncyclopediaView } from './encyclopediaView.ts'

const HUD = {
  mistakeNoticeSeconds: 1.5,
  /** 放置した結果を、字幕でも説明するか。切ると、部屋と窓と音だけで分からせる（文は、図鑑には残る） */
  explainOutcome: false as boolean,
  /** 図鑑に初めて載った異変の名前を、指摘してから出しておく秒数 */
  recordNoticeSeconds: 4,
} as const

const TITLE = {
  name: '報道違和感ホラー（仮）',
  lead: '仕事を終えた深夜。弁当を買って帰り、寝る前に、最後のニュースを観る。そんな夜が、三日続く。',
  rules: [
    `おかしいと感じた箇所を、テレビの画面かスピーカーで直接${PHONE ? 'タップ' : 'クリック'}する`,
    'おかしな所は、指摘した後に、別の所へまた現れることもある',
    '文章のおかしな所は、その文が流れ去ると見逃したことになる',
    'おかしな所のないニュースは、何もせずに見送る',
    '放送が終わるまで無事なら、眠ることができる。三日目の夜を越せば終わり',
  ],
} as const

/** 帰り道と、部屋に着いたときの独り言 */
const MUTTER = { walk: '「今日も遅くなっちゃったな……」', back: '「ただいま……」', home: '「寝る前にニュースでも見るか」' } as const

/** 帰ってから座るまでの、すること */
const HOME_STEP: Record<HomeStep, { goal: string; button: string }> = {
  supper: { goal: 'テーブルに弁当を置く', button: '弁当を置く' },
  sit: { goal: 'テレビの前の椅子に座る', button: '座る' },
}

const DAY_NAMES = ['一日目', '二日目', '三日目'] as const

const ENDING_TEXT: Record<Ending, string> = {
  mistakes: '何が本当か、もう分からない。',
  erosion: 'この部屋は、もう自分の部屋ではない。',
  windowIntruder: '立ち上がったそれと、目が合った。',
  windowPeeper: '映っていたのは、この部屋の窓だった。',
  doorIntruder: '鍵は、閉めたはずだった。',
  longNeck: '伸びきった首の先までは、血が届かなかった。',
  windowFace: '帰宅したときから、ずっと見られていた。',
  doorKnocker: 'ノックは、番組の中からではなかった。',
  wallEyes: '標識は、忠告だった。もう、目を閉じても見える。',
  signWorker: '看板の作業員は、次の現場に来ていただけだった。',
  tvLoop: 'この部屋も、誰かのテレビに映っていた。',
  lastTrain: '表示板の「次は あなた」に、間違いはなかった。',
  skyFall: '逆さまだったのは、表示板ではなかった。',
  roomFire: 'グラフの棒が、1件ぶん伸びた。',
  sealedFace: '目も口もない顔が、もう一つ増えた。',
  drainHair: '管の中で凍っていたのは、水ではなかった。',
  heartGrip: 'その写真は、いま撮られたばかりだった。',
  mannequins: 'この部屋で動かないのは、もう自分だけだった。',
  flatline: '平らな線だけが、朝まで壁に残っていた。',
  skyEye: '観測されていたのは、この部屋のほうだった。',
  resuscitation: '訓練は続いている。次の人形は、よくできているそうだ。',
  cupboard: '戸棚の奥には、もう一人ぶんの場所が空けてあった。',
  darkEyes: '男は、初めからあの家にはいなかった。',
  bearBurst: '今月6件目の目撃場所は、この部屋だった。',
  capybaraFlood: '朝になっても、地球のどこにも、地面は見えなかった。',
  drowned: 'ガラスの内側にいたのは、こちらのほうだった。',
  spiritedAway: '翌朝の番組で、あなたの写真が映し出された。',
  abduction: '屋根のない部屋で、テレビだけが朝まで点いていた。',
  airRaid: '最後まで、テレビを消せなかった。',
  roadBeast: '振り向かなければ、足音のままだった。',
  roadGiant: '道の真ん中は、あれの通り道だった。',
  roadBear: '自販機の裏から、ずっと鼻息が聞こえていた。',
  roadNeedle: '空の音には、見上げてはいけないものもある。',
  roadTrain: 'レールが鳴ったら、線路から降りるものだ。',
  roadRift: '裂け目の前を、近道にしてはいけなかった。',
  roadPost: 'そのポストは、投函を待っていた。',
  roadMirror: '鏡の中のそれは、見ている間だけ近づいてくる。',
}

/** 帰り道と、部屋に着いてからの操作 */
export interface WalkGuide {
  hint(): string
  /** いまの立ち位置でできること */
  step(): HomeStep | null
  act(): void
}

export interface Hud {
  update(atmosphere: Atmosphere): void
  dispose(): void
}

/** isReady は、放送の準備が済んだか。済む前に開始を選ばれたら、済むまで待って始める。guide は、帰り道と部屋を歩く操作の案内。 */
export function createHud(game: Game, isReady: () => boolean, encyclopedia: Encyclopedia, guide: WalkGuide): Hud {
  const { state } = game
  const edge = createElement('div', 'hud-edge')
  const blackout = createElement('div', 'hud-blackout')
  const status = createElement('div', 'hud-status')
  const message = createElement('div', 'hud-message')
  const screen = createElement('div', 'hud-screen')
  const prompt = createButton('', () => guide.act())
  prompt.className = 'hud-prompt'
  prompt.hidden = true
  document.body.append(edge, blackout, status, message, prompt, screen)
  const encyclopediaView = createEncyclopediaView(encyclopedia, screen)
  const creditsView = createCreditsView(screen)

  const actions = (...buttons: HTMLButtonElement[]): HTMLElement => {
    const row = createElement('div', 'hud-actions')
    row.append(...buttons)
    return row
  }
  const encyclopediaButton = (): HTMLButtonElement =>
    createButton(`異変の図鑑　${encyclopedia.count()} / ${ENCYCLOPEDIA.slots}`, () => encyclopediaView.open())
  const retryActions = (text: string, retry: () => void): HTMLElement =>
    actions(createButton(text, retry), encyclopediaButton(), createButton('タイトルへ', () => game.toTitle()))

  /** 「○日目」に添える、前の晩からの続き。 */
  const daybreakText = (): string => {
    const { scars, haunts } = state.damage
    if (state.day === 0) return '仕事が終わった。弁当を買って、帰ろう。'
    if (haunts.length > 0) return '眠っても、部屋の異変は消えていなかった。'
    if (scars.length > 0) return '窓の外は、昨日までと同じではない。'
    return 'また、帰りが遅くなった。'
  }

  const list = (className: string, items: readonly string[]): HTMLElement => {
    const element = createElement('ul', className)
    element.append(...items.map((item) => createElement('li', '', item)))
    return element
  }

  const recordText = (): string => {
    // 現れないまま枠が終わった異変は数えない
    const anomalies = state.corrects + state.missed
    return `指摘した異変 ${state.corrects} / ${anomalies}　　誤指摘 ${state.checkpoint.mistakes + state.mistakes}　　侵食 ${state.damage.haunts.length}`
  }

  let waiting = false
  const startButton = createButton('', () => {
    settleIn()
    waiting = true
    startWhenReady()
  })
  const startWhenReady = (): void => {
    if (waiting && isReady()) {
      waiting = false
      game.start()
    }
    startButton.disabled = waiting
    setText(startButton, waiting ? '準備中……' : 'はじめる')
  }

  /** 画面全体を覆う案内。放送中は何も出さない。 */
  const screenContent = (phase: Phase): HTMLElement[] => {
    switch (phase) {
      case 'title':
        return [
          createElement('h1', '', TITLE.name),
          createElement('p', '', TITLE.lead),
          list('hud-rules', TITLE.rules),
          actions(startButton, encyclopediaButton(), createButton('クレジット', () => creditsView.open())),
        ]
      case 'daybreak':
        return [createElement('h1', '', DAY_NAMES[state.day]), createElement('p', '', daybreakText())]
      case 'finished':
        return [actions(createButton('寝る', () => game.sleep()))]
      case 'cleared': {
        const { scars, haunts } = state.damage
        const reports = scars.map(({ outcome }) => `${outcome.region}　${outcome.report}`)
        const morning = haunts.length > 0 ? '眠りに落ちる直前まで、部屋の異変は続いていた。' : '静かに、眠りに落ちた。'
        return [
          createElement('h1', '', '三日間を、無事に終えた'),
          createElement('p', '', morning),
          createElement('h2', '', '世界の被害状況'),
          reports.length > 0 ? list('hud-reports', reports) : createElement('p', '', '被害の報告はありません。'),
          createElement('p', 'hud-record', recordText()),
          retryActions('もう一度観る', () => game.start()),
        ]
      }
      case 'gameover':
        return [
          createElement('h1', '', 'GAME OVER'),
          createElement('p', 'hud-record', DAY_NAMES[state.day]),
          createElement('p', '', state.ending ? ENDING_TEXT[state.ending] : ''),
          createElement('p', 'hud-record', recordText()),
          retryActions(`${DAY_NAMES[state.day]}からやり直す`, () => game.retryDay()),
        ]
      default:
        return []
    }
  }

  /** 図鑑に初めて載った異変の名前。指摘した直後だけ出す */
  const recordNotice = (): string => {
    const slot = game.current()
    if (state.solvedCount === 0 || !isScripted(slot) || state.slotSeconds - state.solvedAt >= HUD.recordNoticeSeconds) return ''
    const { id, name } = slot.anomalies[state.solvedCount - 1]
    return encyclopedia.latest() === id ? `図鑑に記録した ――「${name}」` : ''
  }

  const messageText = (): string => {
    switch (state.phase) {
      case 'daybreak':
        return state.phaseSeconds >= TIMELINE.daybreak.appear && !isReady() ? '準備中……' : ''
      case 'walking':
        return state.phaseSeconds >= TIMELINE.walk.line && state.phaseSeconds < TIMELINE.walk.lineEnd ? MUTTER.walk : ''
      case 'indoors':
        return state.phaseSeconds >= TIMELINE.indoors.line && state.phaseSeconds < TIMELINE.indoors.lineEnd ? MUTTER.back : ''
      case 'seated':
        return state.phaseSeconds >= TIMELINE.seated.line && state.phaseSeconds < TIMELINE.seated.end - 0.6 ? MUTTER.home : ''
      case 'airing':
        return state.sinceMistake < HUD.mistakeNoticeSeconds ? '……気のせいだったようだ。' : recordNotice()
      case 'checking':
        return '確認中……'
      case 'resolved':
        return `異変を指摘した。その箇所が、元に戻っていく。\n${recordNotice()}`.trimEnd()
      case 'missed':
        return HUD.explainOutcome ? (state.lastOutcome?.message ?? '') : ''
      case 'dying': {
        const fatal = state.ending && state.ending !== 'mistakes' && state.ending !== 'erosion' ? TIMELINE[state.ending] : null
        const shown = fatal && state.phaseSeconds >= fatal.message && state.phaseSeconds < fatal.messageEnd
        return shown && HUD.explainOutcome ? (state.lastOutcome?.message ?? '') : ''
      }
      case 'finished':
        return state.day + 1 < GAME.days ? '今夜の放送は終わった。もう、眠れる。' : '最後の放送が終わった。もう、眠れる。'
      default:
        return ''
    }
  }

  let shownPhase: Phase | null = null

  return {
    update(atmosphere) {
      startWhenReady()
      const { phase } = state
      if (phase !== shownPhase) {
        shownPhase = phase
        encyclopediaView.close()
        creditsView.close()
        screen.replaceChildren(...screenContent(phase))
        screen.dataset.phase = phase
        // 前の画面のボタンにフォーカスが残らないよう、主な操作へ移す
        screen.querySelector('button')?.focus()
      }
      const onAir = phase === 'airing' || phase === 'checking' || phase === 'resolved' || phase === 'missed' || phase === 'blue'
      const isCounted = (slot: Slot): boolean => isScripted(slot) && !(slot.kind === 'news' && slot.finale)
      setText(
        status,
        onAir
          ? `${DAY_NAMES[state.day]}　残り ${state.program.slice(state.slotIndex).filter(isCounted).length} 枠　誤指摘 ${state.mistakes}/${GAME.maxMistakes}　侵食 ${state.damage.haunts.length}/${GAME.maxErosion}`
          : phase === 'walking'
            ? `${DAY_NAMES[state.day]}　${guide.hint()}`
            : phase === 'indoors'
              ? `${HOME_STEP[state.supperAt === null ? 'supper' : 'sit'].goal}　　${guide.hint()}`
              : '',
      )
      const step = guide.step()
      prompt.hidden = step === null
      if (step) setText(prompt, `${HOME_STEP[step].button}${PHONE ? '' : '　［クリック / E］'}`)
      setText(message, messageText())
      edge.style.opacity = atmosphere.edgeGlitch.toFixed(3)
      blackout.style.opacity = atmosphere.blackout.toFixed(3)
    },
    dispose() {
      encyclopediaView.close()
      creditsView.close()
      for (const element of [edge, blackout, status, message, prompt, screen]) element.remove()
    },
  }
}

export interface DebugPanel {
  show(click: TvClick): void
  update(): void
  dispose(): void
}

/** DEV 専用。呼び出し側で import.meta.env.DEV を確認すること。 */
export function createDebugPanel(
  game: Game,
  onToggleRegions: () => void,
  onSelectCamera: (camera: DebugCamera) => void,
  onBenchmark: (group: BenchmarkGroup) => void,
  encyclopedia: Encyclopedia,
): DebugPanel {
  // 画面を隠さないよう、パネルも各行も、初めは畳んでおく
  const panel = document.createElement('details')
  panel.className = 'debug-panel'
  const info = document.createElement('pre')
  const row = (label: string, entries: readonly (readonly [string, () => void])[]): HTMLElement => {
    const element = document.createElement('details')
    const buttons = createElement('div', '')
    element.append(createElement('summary', '', label), buttons)
    for (const [text, action] of entries) {
      const button = createButton(text, () => {
        action()
        button.blur()
      })
      buttons.append(button)
    }
    return element
  }
  panel.append(
    createElement('summary', '', 'デバッグ'),
    info,
    row('正常', [...NEWS, ...COMMENTARIES].map(({ id }) => [id, () => game.debugPlay(id)] as const)),
    row('ダミー', LIGHT_NEWS.map(({ id }) => [id, () => game.debugPlay(id)] as const)),
    row('異変', ANOMALIES.map(({ id }) => [id, () => game.debugPlay(id)] as const)),
    row('割り込み', [
      ...BULLETINS.map(({ id }) => [`速報 ${id}`, () => game.debugInterrupt(id)] as const),
      ...BLUE_SCREENS.map(({ id }) => [`青 ${id}`, () => game.debugInterrupt(id)] as const),
      ['三日目の最後', () => game.debugInterrupt(FINALE.id)],
    ]),
    row('連続', [1, 2, 3].map((count) => [`最大${count}回`, () => game.debugPlayMany(count)] as const)),
    row('放置', ANOMALIES.map(({ id, outcome }) => [`${outcome.kind} ${id}`, () => game.debugMiss(id)] as const)),
    row('パート', [
      ['オープニング', () => game.debugInterlude('opening')],
      ['つなぎ', () => game.debugInterlude('link')],
      ['アイキャッチ', () => game.debugInterlude('eyecatch')],
      ['エンディング', () => game.debugInterlude('ending')],
    ]),
    row('画面', [
      ['映像と字幕だけ', () => game.debugPresent(false)],
      ['キャスターあり', () => game.debugPresent(true)],
    ]),
    row('カメラ', [
      ['自動', () => onSelectCamera(null)],
      ...CAMERA_INDEXES.map((index) => [`${index + 1}カメ`, () => onSelectCamera(index)] as const),
      ['スタジオ', () => onSelectCamera('studio')],
      ['差し込み', () => onSelectCamera('insert')],
    ]),
    row('負荷', [
      ['中継・スタジオ', () => onBenchmark('relay')],
      ['差し込み', () => onBenchmark('insert')],
      ['映像の異変', () => onBenchmark('anomaly')],
      ['結末', () => onBenchmark('ending')],
    ]),
    row('図鑑', [
      ['すべて記録', () => encyclopedia.debugFill()],
      ['空にする', () => encyclopedia.debugClear()],
    ]),
    row('帰り道の死', ANOMALIES.filter(({ id }) => id in AMBUSH_ENDINGS).map(({ id, name }) => [`${id} ${name}`, () => game.debugWake(id)] as const)),
    row('日', DAY_NAMES.map((name, day) => [name, () => game.debugDay(day)] as const)),
    row('進行', [
      ['家に着く', () => game.debugGoHome()],
      ['テレビの前に座る', () => {
        game.debugGoHome()
        game.debugSit()
      }],
      ['枠を終える', () => game.debugEndSlot()],
      ['放送終了', () => game.debugFinish()],
      ['就寝クリア', () => {
        game.debugFinish(true)
        game.sleep()
      }],
      ['タイトル', () => game.toTitle()],
    ]),
  )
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
      const slot = game.current()
      const anomalies = isScripted(slot) ? slot.anomalies : []
      const name = isScripted(slot) ? slot.content.id : slot.kind
      const targets = anomalies.map((anomaly, index) => `${anomaly.id}:${anomaly.target}${index < state.solvedCount ? '(済)' : anomaly === game.activeAnomaly() ? '(出現中)' : ''}`)
      setText(
        info,
        `${name} [${targets.join(' ') || '正常'}] ${state.phase} ${state.phaseSeconds.toFixed(1)}s\n${clickText}\n[H] 領域枠の表示切替\n[1] 通信の乱れ（Shift で弱く） [2] 突然の無音\n[3] 狂った速報音 [4] 狂ったテスト信号（Shift で正常）\n[0] 放送機材の効果: ${LIVE_LOOK.on ? 'あり' : 'なし'}`,
      )
    },
    dispose() {
      window.removeEventListener('keydown', handleKey)
      panel.remove()
    },
  }
}
