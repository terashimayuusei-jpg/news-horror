// 番組の構成を、ブラウザを使わずに何百回も組んで確かめる（数秒）。使い方:
//   node tools/verify/program.mjs [回数]
// 決まりに反するもの（長すぎる文・重複・合わない異変・収まらない映像）があれば「不良」に数え、失敗で終わる。
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'

// 開発版だけの処理を省き、ブラウザの外でも読み込めるようにする
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context)
    if (url.includes('/src/') && url.endsWith('.ts')) loaded.source = String(loaded.source).replaceAll('import.meta.env.DEV', 'false')
    return loaded
  },
})
globalThis.self = globalThis
globalThis.window = globalThis

const { createGame, GAME, isScripted } = await import('../../src/core/gameState.ts')
const { ANOMALIES } = await import('../../src/anomaly/anomalies.ts')
const { assertOwnPictures, LIGHT_NEWS, NEWS } = await import('../../src/broadcast/newsFeed.ts')
const { cutAt } = await import('../../src/broadcast/kit.ts')
const { clipOf, SPEECH } = await import('../../src/broadcast/speech.ts')
const { collectLines } = await import('../voice/lines.mjs')

const RUNS = Number(process.argv[2] ?? 600)
/** 1日目を実際に進めて、映像の異変が見える秒数を測る回数 */
const PLAYS = 100
const LINE_LENGTH = 39
const SHORTEST_PAGE = GAME.pageSeconds[0]
/** 専用の絵・取材映像の絵・2種目の絵が、最低限映っているべき秒数 */
const SHOWN = { own: 3.9, directed: 3.3, second: 1.5 }

let faults = 0
const fault = (...message) => {
  faults += 1
  console.log('不良:', ...message)
}
const ALL_NEWS = [...NEWS, ...LIGHT_NEWS]
const newGame = () => createGame({ onFound() {}, onEvent() {}, log() {}, isReady: () => true })

// ---- 原稿と映像 ----
/** 専用の絵ではなく現場から始める例外（ユーザーの指定） */
const OPENS_ON_SCENE = new Set(['NRM-41'])
assertOwnPictures()
for (const { id, body } of ALL_NEWS) for (const sentence of body) if ([...sentence].length > LINE_LENGTH) fault('文が長い', id, sentence)
for (const { id, sentence } of ANOMALIES) if (sentence && [...sentence].length > LINE_LENGTH) fault('文が長い', id, sentence)
for (const [i, { id }] of ANOMALIES.entries()) if (id !== `ANM-${String(i + 1).padStart(2, '0')}`) fault('番号が続いていない', id)
for (const news of ALL_NEWS) {
  for (const presented of [true, false]) {
    const cuts = []
    const seconds = (news.body.length + (news.forecast ? 1 : 0)) * SHORTEST_PAGE
    for (let t = 0; t < seconds; t += 0.05) {
      const cut = cutAt(news, t, presented, SHORTEST_PAGE)
      const kind = cut.studio ? 'スタジオ' : cut.insert === null ? `カメラ${cut.camera + 1}` : `差し込み${cut.insert}`
      if (cuts.at(-1)?.kind === kind) cuts.at(-1).seconds += 0.05
      else cuts.push({ kind, seconds: 0.05 })
    }
    if (!OPENS_ON_SCENE.has(news.id) && cuts[presented ? 1 : 0].kind !== '差し込み0') fault('専用の絵で始まらない', news.id)
    for (const order of news.inserts.keys()) {
      const least = order > 0 ? SHOWN.second : news.cuts ? SHOWN.directed : SHOWN.own
      const shown = cuts.find(({ kind }) => kind === `差し込み${order}`)?.seconds ?? 0
      if (shown < least) fault('差し込み映像が短い', news.id, `${order + 1}種目 ${shown.toFixed(1)}秒`)
    }
  }
}

// ---- 読み上げ ----
for (const { reader, text } of await collectLines()) {
  const clip = clipOf(reader, text)
  if (!clip) fault('読み上げの音声がない（tools/voice/generate.mjs で作る）', `${reader}|${text}`)
  else if (!existsSync(new URL(`../../public/audio/voices/${clip.file}.mp3`, import.meta.url))) fault('音声のファイルがない', clip.file, text)
  else if (SPEECH.lead + clip.seconds > SHORTEST_PAGE - 0.5) fault('読み上げが長い', text, `${clip.seconds.toFixed(1)}秒`)
}

/** 帰り道も部屋も歩かず、すぐに着いたことにして、放送の初めまで進める */
const goHome = (game) => {
  for (let i = 0; i < 300 && game.state.phase !== 'airing'; i++) {
    game.update(0.1)
    if (game.state.phase === 'walking') game.arrive()
    game.putDown()
    game.sitDown()
  }
  if (game.state.phase !== 'airing') throw new Error(`放送が始まらない: ${game.state.phase}`)
}

// ---- 三日間の構成 ----
const days = Array.from({ length: GAME.days }, () => ({ seconds: 0, slots: 0, risky: 0, candidates: 0, reports: 0 }))
for (let run = 0; run < RUNS; run++) {
  const game = newGame()
  game.start()
  const used = new Set()
  for (const [day, total] of days.entries()) {
    for (const slot of game.state.program) {
      total.seconds += slot.seconds
      if (!isScripted(slot) || slot.finale) continue
      total.slots += 1
      total.candidates += slot.anomalies.length
      if (slot.anomalies.length > 0) total.risky += 1
      if (slot.content.cuts) total.reports += 1
      for (const id of [slot.content.id, ...slot.anomalies.map((anomaly) => anomaly.id)]) {
        if (used.has(id)) fault('三日間で重複', id)
        used.add(id)
      }
      for (const anomaly of slot.anomalies) if (anomaly.target !== 'bulletin' && !anomaly.fits(slot.content)) fault('合わない異変', anomaly.id, slot.content.id)
    }
    if (day === GAME.days - 1) continue
    game.debugFinish()
    game.sleep()
    game.update(100)
    if (game.state.day !== day + 1) throw new Error(`日が進まない: ${game.state.phase}`)
  }
}

// ---- 映像の異変が見える秒数（差し込み映像とスタジオの間を除く） ----
const seen = []
for (let run = 0; run < PLAYS; run++) {
  const game = newGame()
  game.start()
  goHome(game)
  let [current, seconds] = [null, 0]
  for (let i = 0; i < 12000 && !['finished', 'dying', 'gameover'].includes(game.state.phase); i++) {
    game.update(0.1)
    if (game.state.phase === 'blue') continue
    const anomaly = game.state.phase === 'airing' ? game.activeAnomaly() : null
    if (anomaly !== current) {
      if (current?.target === 'video') seen.push({ id: current.id, seconds })
      ;[current, seconds] = [anomaly, 0]
    }
    if (anomaly?.target !== 'video') continue
    const { content, presented, pageSeconds } = game.current()
    const cut = cutAt(content, game.state.slotSeconds, presented, pageSeconds)
    if (!cut.studio && cut.insert === null) seconds += 0.1
  }
}
// ---- 異変が現れてから数秒で必ず指摘したときに、1日に現れる異変の数と、正誤が出るまでの流れ ----
const found = { shown: 0, later: 0 }
for (let run = 0; run < PLAYS; run++) {
  const game = newGame()
  game.start()
  goHome(game)
  let [wait, former, solved] = [0, null, 0]
  for (let i = 0; i < 12000 && !['finished', 'dying', 'gameover'].includes(game.state.phase); i++) {
    game.update(0.1)
    const { phase, corrects, mistakes } = game.state
    if (mistakes > 0) fault('正しい指摘が誤指摘になった', former?.id)
    if (phase !== 'airing') continue
    if (corrects > solved) solved = corrects
    const anomaly = game.activeAnomaly()
    if (anomaly !== former) {
      wait = anomaly?.target === 'body' ? 2 : 2 + Math.random() * 12
      if (anomaly) found.shown += 1
      if (anomaly && game.state.solvedCount > 0) {
        found.later += 1
        const { content, pageSeconds } = game.current()
        const page = Math.floor(game.state.slotSeconds / pageSeconds + 0.001)
        if (anomaly.target === 'video' && anomaly.onCut === undefined && content.cuts.slice(0, page).includes(content.cuts[page])) fault('映っていた場所に、後から異変が現れた', anomaly.id, content.id)
      }
      former = anomaly
    }
    if (!anomaly) continue
    wait -= 0.1
    const slot = game.current()
    const cut = slot.kind === 'news' ? cutAt(slot.content, game.state.slotSeconds, slot.presented, slot.pageSeconds) : null
    if (wait > 0 || (anomaly.target === 'video' && (cut.studio || cut.insert !== null))) continue
    game.report(anomaly.target, { x: 0, y: 0 }, true)
    if (game.state.phase !== 'checking') fault('確認中に入らない', anomaly.id)
    const { slotSeconds } = game.state
    game.report('headline', { x: 0, y: 0 }, false)
    game.update(GAME.checkingSeconds - 0.2)
    if (game.state.phase !== 'checking' || game.state.slotSeconds !== slotSeconds || game.activeAnomaly() !== anomaly) fault('確認中に進んだ', anomaly.id)
  }
}

seen.sort((a, b) => a.seconds - b.seconds)

console.log(`ニュース ${NEWS.length}本（取材映像 ${ALL_NEWS.filter(({ cuts }) => cuts).length}本）・ダミー ${LIGHT_NEWS.length}本・異変 ${ANOMALIES.length}個（死亡 ${ANOMALIES.filter(({ outcome }) => outcome.kind === 'player_fatal').length}）`)
for (const [day, { seconds, slots, risky, candidates, reports }] of days.entries()) {
  console.log(`${day + 1}日目: ${Math.round(seconds / RUNS)}秒・異変の候補 ${(candidates / RUNS).toFixed(1)}個・正常な枠 ${Math.round((1 - risky / slots) * 100)}%・取材映像 ${(reports / RUNS).toFixed(1)}本`)
}
console.log(`映像の異変が見える秒数: 中央 ${seen[seen.length >> 1].seconds.toFixed(1)}・短い順に ${seen.slice(0, 4).map(({ id, seconds }) => `${id} ${seconds.toFixed(1)}`).join('、')}`)
console.log(`数秒で指摘し続けたとき: 1日目に現れる異変 ${(found.shown / PLAYS).toFixed(1)}個（うち、同じ枠の2つ目以降 ${(found.later / PLAYS).toFixed(1)}個）`)
console.log(`不良 ${faults}件`)
process.exit(faults > 0 ? 1 : 0)
