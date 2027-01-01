// ブラウザの中で動く側。game.mjs が main.ts に差し込み、measure.mjs・click.mjs・walk.mjs などから関数を呼ぶ。
import { ANOMALIES } from '/src/anomaly/anomalies.ts'
import { computeAtmosphere, TIMELINE } from '/src/anomaly/escalation.ts'
import { COMMENTARIES } from '/src/broadcast/commentary.ts'
import { cutAt } from '/src/broadcast/kit.ts'
import { LIGHT_NEWS, NEWS } from '/src/broadcast/newsFeed.ts'
import { FINALE } from '/src/broadcast/interruptions.ts'
import { PASS_KINDS, PassInspector } from '/src/core/profiler.ts'
import { WAY_HOME } from '/src/scene/wayHome.ts'
import { Triangle, Vector3 } from 'three/webgpu'

const PAGE_SECONDS = 7
/** 1場面を何枚ずつ、何巡測るか。初めの数枚は、切り替わりの分を含むので捨てる */
const SAMPLE = { frames: 34, skip: 10, rounds: 2 }
const ALL_NEWS = [...NEWS, ...LIGHT_NEWS]
/** 部屋の TV に映す見本。並び順に左右されないよう、ID で決める */
const SAMPLE_NEWS = NEWS.find(({ id }) => id === 'NRM-24')

const log = (text) => console.log('[verify]', text)
const nextFrame = () => new Promise((done) => requestAnimationFrame(done))
const wait = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000))
const median = (values) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? NaN

export function createPage({ game, program, stage, camera, renderer, scene, tv, toBroadcastFrame, input, encyclopedia, way, loop, readyAt, gather }) {
  /** 帰り道も部屋も歩かず、すぐに着いて、弁当を置き、座ったことにする */
  const hurryHome = () => {
    if (game.state.phase === 'walking') game.arrive()
    // 比べる元のコミットには、部屋の中を歩く所がまだないことがある
    game.putDown?.()
    game.sitDown?.()
  }
  /** 眺めと重さの確認で、帰り道に映す跡 */
  let traces = {}
  /** 帰り道で待つもの */
  let ambush = null
  // ---- 決めた場面を1枚ずつ描く ----
  const newsSlot = (content, anomaly = null, presented = false) => ({ kind: 'news', content, presented, seconds: 60, pageSeconds: PAGE_SECONDS, anomalies: anomaly ? [anomaly] : [] })
  const viewOf = (slot, seconds, anomaly = null, effect = 0, change = {}, page = 0) => ({
    state: { ...game.state, phase: 'airing', phaseSeconds: seconds, slotSeconds: seconds, solvedCount: 0, appearAt: anomaly ? seconds - effect : Infinity, effectSeconds: effect, holds: [], broadcastSeconds: seconds, program: [slot], slotIndex: 0, damage: { scars: [], haunts: [] }, ending: null, ...change },
    current: () => slot,
    activeAnomaly: () => anomaly,
    page: () => page,
    bulletin: () => null,
  })
  const damaged = (outcome, age) => ({ damage: outcome.kind === 'world' ? { scars: [{ outcome, age }], haunts: [] } : { scars: [], haunts: [{ outcome, age }] } })
  let clock = 20
  const draw = (view) => {
    clock += 1 / 60
    const atmosphere = computeAtmosphere(view.state, clock)
    input.reset()
    camera.rotation.y = atmosphere.view.yaw
    camera.rotation.x += atmosphere.view.pitch
    stage(atmosphere, clock)
    if (!atmosphere.tvHidden && tv.isInView(camera)) program.render(clock, toBroadcastFrame(view, atmosphere, input.gaze()))
    renderer.render(scene, camera)
  }
  const missed = (outcome, age, news = SAMPLE_NEWS) => viewOf(newsSlot(news), 14, null, 0, { phase: 'missed', phaseSeconds: age, lastOutcome: outcome, ...damaged(outcome, age) })
  /** そのカメラが映り始める時刻 */
  const cameraAt = (news, camera) => {
    for (let t = 0; t < 40; t += 0.2) {
      const [from, to] = [t, t + 1].map((at) => cutAt(news, at, false, PAGE_SECONDS))
      if ([from, to].every((cut) => !cut.studio && cut.insert === null && cut.camera === camera)) return t + 0.4
    }
    return null
  }

  /** すべてのニュースと異変を準備する */
  const prepareAll = () => (gather ? gather([...ALL_NEWS.map((news) => newsSlot(news)), ...ANOMALIES.map((anomaly) => newsSlot(SAMPLE_NEWS, anomaly)), { ...newsSlot(FINALE), finale: true }]) : program.prepareNews?.(ALL_NEWS))

  /** 測れる場面の一覧。初めの4つは、前後や回ごとの揺れを見るための基準で、必ず測る */
  const scenesFor = (filter) => {
    const scenes = {
      'studio': () => viewOf(newsSlot(SAMPLE_NEWS, null, true), 2),
      'NRM-24': () => viewOf(newsSlot(NEWS.find(({ id }) => id === 'NRM-24'), null, true), cameraAt(NEWS.find(({ id }) => id === 'NRM-24'), 0)),
      'NRM-32': () => viewOf(newsSlot(NEWS.find(({ id }) => id === 'NRM-32'), null, true), cameraAt(NEWS.find(({ id }) => id === 'NRM-32'), 0)),
      'commentary': () => viewOf({ kind: 'commentary', content: COMMENTARIES[0], seconds: 60, pageSeconds: PAGE_SECONDS, anomalies: [] }, 12),
    }
    if (!filter) return scenes
    const wanted = new RegExp(filter)
    const add = (name, view) => {
      if (wanted.test(name)) scenes[name] = view
    }
    for (const camera of [0, 1, 2]) {
      for (const news of ALL_NEWS) {
        const at = cameraAt(news, camera)
        if (at !== null) add(`${news.id}_${camera + 1}`, () => viewOf(newsSlot(news), at))
      }
      for (const anomaly of ANOMALIES.filter(({ target }) => target === 'video')) {
        const news = NEWS.find(anomaly.fits)
        const at = news ? cameraAt(news, camera) : null
        if (at !== null) add(`${anomaly.id}_${camera + 1}`, () => viewOf(newsSlot(news, anomaly), at, anomaly, 10))
      }
    }
    for (const { outcome } of ANOMALIES) {
      const name = outcome.kind === 'world' ? outcome.omen : outcome.haunt
      if (outcome.kind === 'player_fatal' || !name) continue
      add(`haunt-${name}`, (i) => missed(outcome, 2.1 + i / 60))
      add(`haunt-${name}-after`, () => viewOf(newsSlot(SAMPLE_NEWS), 12, null, 0, damaged(outcome, 40)))
    }
    for (const [ending, line] of Object.entries(TIMELINE)) {
      if (typeof line !== 'object' || !('blackout' in line)) continue
      for (const share of [0.35, 0.55, 0.75, 0.9]) add(`end-${ending}_${share}`, (i) => viewOf(newsSlot(SAMPLE_NEWS), 14, null, 0, { phase: 'dying', ending, phaseSeconds: line.blackout * share + i / 60 }))
    }
    return scenes
  }

  /** 放置した後の怪異と、結末の場面。その日に準備した分だけで足りているかを数える */
  const outcomeViews = ({ outcome }, news = SAMPLE_NEWS) => {
    if (outcome.kind !== 'player_fatal') return [...[0.2, 1.4, 1.8, 2.6, 4].map((age) => missed(outcome, age, news)), viewOf(newsSlot(news), 14, null, 0, damaged(outcome, 40))]
    const { blackout } = TIMELINE[outcome.ending]
    return [0.1, 0.25, 0.4, 0.55, 0.7, 0.8, 0.9, 0.97].map((share) => viewOf(newsSlot(news), 14, null, 0, { phase: 'dying', ending: outcome.ending, phaseSeconds: blackout * share }))
  }

  /** 進行表を、放送どおりに描いていく。候補の異変を放置したときの部屋も描く */
  const tour = async (name) => {
    const before = globalThis.__pipelines
    await renderer.setAnimationLoop(null)
    for (const slot of game.state.program) {
      if (slot.kind !== 'news') continue
      for (let t = 0.3; t < slot.seconds; t += 1.5) {
        await nextFrame()
        draw(viewOf(slot, t, null, 0, {}, Math.floor(t / slot.pageSeconds)))
      }
    }
    // 部屋の TV には、この日に流れるニュースを映す。準備していない現場を映すと、その分まで数えてしまう
    const today = game.state.program.find((slot) => slot.kind === 'news').content
    for (const anomaly of game.state.program.flatMap((slot) => slot.anomalies ?? [])) {
      const start = globalThis.__pipelines
      for (const view of outcomeViews(anomaly, today)) {
        await nextFrame()
        draw(view)
      }
      if (globalThis.__pipelines > start) log(`  ${anomaly.id} の結果で +${globalThis.__pipelines - start}`)
    }
    await renderer.setAnimationLoop(loop)
    // 止めていた分の時間が、最初の1枚でまとめて進む。それが済んでから戻る
    for (let i = 0; i < 3; i++) await nextFrame()
    const added = globalThis.__pipelines - before
    log(`${name}: 放送中に +${added}（取材映像 ${game.state.program.filter((slot) => slot.kind === 'news' && slot.content.cuts).map((slot) => slot.content.id).join(' ') || 'なし'}）`)
    return added
  }

  // ---- 実際のクリック ----
  let playing = null
  /** 指摘が正解になる点（on）と、いちばん遠い誤指摘になる点（off）。座標はページの px（スマートフォンを縦に持っていても、横長の画面での値） */
  const aim = () => {
    const bounds = tv.boundsOnView(camera)
    const [on, off] = [[], []]
    for (let y = 20; y < 720; y += 14) {
      for (let x = 20; x < 1280; x += 20) {
        const point = { x, y }
        const region = game.regionAt(point)
        const hit = playing.prop ? program.isOnProp(point) : region === playing.target
        if (hit) on.push(point)
        else if (region !== null && region !== 'bulletin') off.push(point)
      }
    }
    if (on.length === 0) return { on: null, off: null, share: 0 }
    // 範囲の端を選ぶと、視点が少し動いただけで外れるため、重心にいちばん近い点を狙う
    const [midX, midY] = ['x', 'y'].map((axis) => on.reduce((sum, point) => sum + point[axis], 0) / on.length)
    const away = ({ x, y }) => Math.hypot(x - midX, y - midY)
    const center = on.reduce((best, point) => (away(point) < away(best) ? point : best))
    const far = off.sort((a, b) => Math.hypot(b.x - center.x, b.y - center.y) - Math.hypot(a.x - center.x, a.y - center.y))[0]
    const toPage = ({ x, y }) => [(bounds.x + (bounds.w * x) / 1280) * renderer.domElement.clientWidth, (bounds.y + (bounds.h * y) / 720) * renderer.domElement.clientHeight]
    return { on: toPage(center), off: far ? toPage(far) : null, share: on.length / (on.length + off.length) }
  }
  const until = async (test, seconds, what) => {
    for (const start = performance.now(); !test(); await nextFrame()) {
      if (performance.now() - start > seconds * 1000) throw new Error(`待っても起きない: ${what}`)
    }
  }
  /** 異変が映っていて、すぐには切り替わらないか */
  const isShown = () => {
    if (game.state.phase !== 'airing' || game.activeAnomaly()?.id !== playing.id) return false
    if (playing.target !== 'video') return aim().on !== null
    const slot = game.current()
    const [now, soon] = [0, 1.2].map((ahead) => cutAt(slot.content, game.state.slotSeconds + ahead, slot.presented, slot.pageSeconds))
    return !now.studio && now.insert === null && now.seconds > 0.6 && soon.insert === null && soon.camera === now.camera && aim().on !== null
  }

  return {
    readySeconds: () => (readyAt / 1000).toFixed(1),
    async measureDraw(filter) {
      await renderer.setAnimationLoop(null)
      await prepareAll()
      const inspector = new PassInspector(renderer)
      renderer.inspector = inspector
      const scenes = scenesFor(filter)
      const rows = Object.fromEntries(Object.keys(scenes).map((name) => [name, []]))
      for (let round = 0; round < SAMPLE.rounds; round++) {
        for (const [name, view] of Object.entries(scenes)) {
          const takes = []
          for (let i = 0; i < SAMPLE.frames; i++) {
            await nextFrame()
            inspector.recording = i >= SAMPLE.skip
            const start = performance.now()
            draw(view(i))
            const cpu = performance.now() - start
            const { triangles } = renderer.info.render
            if (inspector.recording) takes.push(inspector.take().then((gpu) => gpu && { ...gpu, cpu, triangles }))
            inspector.recording = false
          }
          rows[name].push(...(await Promise.all(takes)).filter(Boolean))
        }
      }
      return Object.entries(rows).map(([name, takes]) => {
        const totals = takes.map((take) => PASS_KINDS.reduce((sum, kind) => sum + take[kind], 0)).sort((a, b) => a - b)
        const total = median(totals)
        // 窓の下の道のように、数回に1回だけ撮る物は、中央値に出ない
        const heavy = totals[Math.floor(totals.length * 0.85)]
        const of = (kind) => median(takes.map((take) => take[kind]))
        const passes = PASS_KINDS.map((kind) => `${kind} ${of(kind).toFixed(1)}`).join('  ')
        return `${name.padEnd(28)} 合計 ${total.toFixed(1)}ms（重い1枚 ${heavy.toFixed(1)}）  ${passes}  CPU ${of('cpu').toFixed(1)}  三角形 ${Math.round(of('triangles') / 1000)}千`
      })
    },
    /** 全ニュースの準備を済ませた後、映りうる場面をひと通り描いて、増えた数を数える */
    async countPipelines(filter) {
      const wanted = new RegExp(filter)
      await renderer.setAnimationLoop(null)
      await prepareAll()
      const before = globalThis.__pipelines
      const seen = async (name, count, view) => {
        const start = globalThis.__pipelines
        for (let i = 0; i < count; i++) {
          await nextFrame()
          draw(view(i))
        }
        if (globalThis.__pipelines > start) log(`  ${name} で +${globalThis.__pipelines - start}（${globalThis.__pipelineNames.slice(start - globalThis.__pipelines).join(' ')}）`)
      }
      for (const news of ALL_NEWS) if (wanted.test(news.id)) for (const presented of [true, false]) for (const t of [2, 9, 14, 20, 26, 33]) await seen(`${news.id} ${t}秒`, 1, () => viewOf(newsSlot(news, null, presented), t))
      for (const anomaly of ANOMALIES) {
        if (!wanted.test(anomaly.id)) continue
        const news = NEWS.find(anomaly.fits)
        if (news) for (const presented of [true, false]) await seen(anomaly.id, 2, () => viewOf(newsSlot(news, anomaly, presented), 14, anomaly, 5))
        const { outcome } = anomaly
        if (outcome.kind === 'player_fatal') continue
        for (const age of [0.2, 1.4, 1.8, 2.6]) await seen(`${anomaly.id} 放置 ${age}秒`, 2, () => missed(outcome, age))
        await seen(`${anomaly.id} 放置の後`, 2, () => viewOf(newsSlot(SAMPLE_NEWS), 14, null, 0, damaged(outcome, 20)))
      }
      return globalThis.__pipelines - before
    },
    /** 怪異と結末を、起きる日にだけ準備しても足りるかを、1つずつ準備しては流して数える。先に準備した物に助けられて見落とさないよう、逆順でも数える */
    async countOutcomes(filter) {
      await renderer.setAnimationLoop(null)
      let added = 0
      const [seen, order] = [new Set(), ANOMALIES.filter(({ id }) => new RegExp(filter.replace(/^reverse:?/, '')).test(id))]
      if (filter.startsWith('reverse')) order.reverse()
      for (const anomaly of order) {
        const { kind, haunt, ending } = anomaly.outcome
        const key = kind === 'world' ? anomaly.id : (haunt ?? ending)
        if (seen.has(key)) continue
        seen.add(key)
        let [last, longest, watching] = [performance.now(), 0, true]
        const watch = () => {
          const now = performance.now()
          longest = Math.max(longest, now - last)
          last = now
          if (watching) requestAnimationFrame(watch)
        }
        watch()
        await gather([newsSlot(SAMPLE_NEWS, anomaly)])
        watch()
        watching = false
        if (longest > 500) log(`  ${anomaly.id}（${key}）の準備で、引っかかり ${longest.toFixed(0)}ms`)
        for (const [i, view] of outcomeViews(anomaly).entries()) {
          const start = globalThis.__pipelines
          await nextFrame()
          draw(view)
          const more = globalThis.__pipelines - start
          if (more > 0) log(`  ${anomaly.id}（${key}）の結果の ${i + 1} 枚目で +${more}（${globalThis.__pipelineNames.slice(-more).join('・')}）`)
          added += more
        }
      }
      return added
    },
    async playDays() {
      let added = 0
      const enter = async (name, act) => {
        const before = globalThis.__pipelines
        const start = performance.now()
        let [last, longest] = [start, 0]
        act()
        while (['title', 'daybreak', 'walking', 'home', 'indoors', 'seated', 'finished', 'sleeping'].includes(game.state.phase)) {
          const now = await nextFrame()
          hurryHome()
          longest = Math.max(longest, now - last)
          last = now
        }
        log(`${name}: 放送まで ${((performance.now() - start) / 1000).toFixed(1)}秒（引っかかり 最長 ${longest.toFixed(0)}ms・準備で +${globalThis.__pipelines - before}）`)
        added += await tour(name)
      }
      const sleep = () => {
        game.debugFinish()
        game.sleep()
      }
      await enter('一日目', () => game.start())
      // ゲームオーバーの画面を2秒見てから、やり直す
      game.debugMiss('ANM-78')
      await until(() => game.state.phase === 'gameover', 25, 'ゲームオーバー')
      await wait(2)
      await enter('やり直し', () => game.retryDay())
      await enter('二日目', sleep)
      await enter('三日目', sleep)
      return added
    },
    wait,
    /** 帰り道を飛ばして、放送まで進める。歩いている途中からでもよい */
    async start() {
      if (game.state.phase === 'title') game.start()
      await until(() => {
        hurryHome()
        return game.state.phase === 'airing'
      }, 25, '放送')
      const panel = document.querySelector('.debug-panel')
      if (panel) panel.style.display = 'none'
    },
    /** 見逃した異変の跡を作り、この後の眺めと重さの確認に映す */
    async layTraces(next, waiting = null) {
      traces = next
      ambush = waiting
      return way.home.buildTraces(next, waiting)
    },
    /** 見逃した異変の跡が残る日の朝から始める。day は、見逃してから眠った回数 */
    wakeWithTraces(ids, day) {
      game.state.misses = ids.map((id) => ({ id, day: 0 }))
      game.debugDay(day)
    },
    /** 帰り道の、決めた所からの眺めを映し続ける。数字だけなら、準備で使う地点 */
    async lookOnWay(pose, turning = 0) {
      await renderer.setAnimationLoop(null)
      const { x, z, yaw, pitch = 0, distance = 0, pace = 0, struck = null } = typeof pose === 'number' ? way.home.stops[pose] : pose
      // 灯の付け替えが落ち着くまで進める
      const show = (delta) => {
        way.home.update(20, delta, { x, z, yaw, pitch, distance, pace }, turning, { traces, ambush, struck })
        way.home.shoot(renderer)
        renderer.render(way.home.scene, way.home.camera)
      }
      for (let i = 0; i < 4; i++) show(1)
      await renderer.setAnimationLoop(() => show(0))
      for (let i = 0; i < 4; i++) await nextFrame()
    },
    /** 帰り道の1枚の重さ。準備で使う地点ごと */
    async measureWay() {
      await renderer.setAnimationLoop(null)
      const inspector = new PassInspector(renderer)
      renderer.inspector = inspector
      const lines = []
      for (const [i, { x, z, yaw }] of way.home.stops.entries()) {
        const takes = []
        for (let frame = 0; frame < SAMPLE.frames; frame++) {
          await nextFrame()
          inspector.recording = frame >= SAMPLE.skip
          const start = performance.now()
          way.home.update(20 + frame / 60, 1 / 60, { x, z, yaw, pitch: 0, distance: 0, pace: 0 }, 0, { traces, ambush, struck: null })
          renderer.render(way.home.scene, way.home.camera)
          const cpu = performance.now() - start
          const { triangles, drawCalls } = renderer.info.render
          if (inspector.recording) takes.push(inspector.take().then((gpu) => gpu && { ...gpu, cpu, triangles, drawCalls }))
          inspector.recording = false
        }
        const done = (await Promise.all(takes)).filter(Boolean)
        const of = (kind) => median(done.map((take) => take[kind]))
        lines.push(`地点${i}  合計 ${median(done.map((take) => PASS_KINDS.reduce((sum, kind) => sum + take[kind], 0))).toFixed(1)}ms  ${PASS_KINDS.filter((kind) => of(kind) > 0).map((kind) => `${kind} ${of(kind).toFixed(1)}`).join('  ')}  CPU ${of('cpu').toFixed(1)}  三角形 ${Math.round(of('triangles') / 1000)}千  描画 ${of('drawCalls')}`)
      }
      return lines
    },
    /** 帰り道の操作の値と、いまの局面 */
    whereabouts: () => ({ phase: game.state.phase, ending: game.state.ending, prompt: document.querySelector('.hud-prompt:not([hidden])')?.textContent ?? '', x: way.walker.x, z: way.walker.z, yaw: way.walker.yaw, pitch: way.walker.pitch, distance: way.walker.distance }),
    /** 歩き始めるまで待つ */
    async beginWalk(act = 'start') {
      // 音は、初めの操作で使えるようになる。歩き出してから準備が走ると、引っかかりに数えてしまう
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }))
      if (act) game[act]()
      await until(() => game.state.phase === 'walking', 40, '帰り道')
    },
    /** 決めた地点のほうを向く */
    async face(x, z, pitch) {
      const { walker } = way
      for (let i = 0; i < 90; i++) {
        await nextFrame()
        const wanted = Math.atan2(walker.x - x, walker.z - z)
        const off = Math.atan2(Math.sin(wanted - walker.yaw), Math.cos(wanted - walker.yaw))
        renderer.domElement.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', buttons: 1, movementX: Math.round((-off * 0.15) / 0.0021), movementY: Math.round(((walker.pitch - pitch) * 0.15) / 0.0021) }))
        if (Math.abs(off) + Math.abs(walker.pitch - pitch) < 0.03) break
      }
    },
    untilPhase: (phase) => until(() => game.state.phase === phase, 12, phase),
    /** 決定のキーを押す */
    press: () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' })),
    /** 帰り道を飛ばして、部屋に入った所から始める。wrecked なら、物が飛び散った後の部屋にする */
    async enterRoom(wrecked = false) {
      if (wrecked) {
        // その日の番組の準備が済むまで、「○日目」の間に待つ
        game.debugDay(0)
        await until(() => game.state.phase === 'walking', 40, '帰り道')
        game.state.damage.haunts.push({ outcome: ANOMALIES.find(({ id }) => id === 'ANM-65').outcome, age: 60 })
      }
      game.debugGoHome()
      await until(() => game.state.phase === 'indoors', 12, '部屋')
    },
    /** キーとマウスで、決めた地点を順にたどる。途中の写真を撮れるよう、着くたびに戻る */
    async walkTo(x, z, within = 0.35) {
      const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code }))
      const { walker } = way
      const before = globalThis.__pipelines
      let [last, longest, slow, frames] = [performance.now(), 0, 0, 0]
      key('keydown', 'KeyW')
      // 部屋は狭いので、急がない
      if (game.state.phase === 'walking') key('keydown', 'ShiftLeft')
      const from = performance.now()
      let near = Infinity
      const { phase } = game.state
      while (game.state.phase === phase && near > within) {
        const now = await nextFrame()
        longest = Math.max(longest, now - last)
        if (now - last > 34) {
          slow += 1
          log(`  ${(now - last).toFixed(0)}ms の引っかかり（${walker.x.toFixed(1)}, ${walker.z.toFixed(1)}）`)
        }
        frames += 1
        last = now
        near = Math.hypot(x - walker.x, z - walker.z)
        const wanted = Math.atan2(walker.x - x, walker.z - z)
        const off = Math.atan2(Math.sin(wanted - walker.yaw), Math.cos(wanted - walker.yaw))
        renderer.domElement.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', buttons: 1, movementX: Math.round((-off * 0.12) / 0.0021), movementY: Math.round(walker.pitch * 40) }))
        if (now - from > 30000) throw new Error(`たどり着けない: ${x},${z}（いま ${walker.x.toFixed(2)},${walker.z.toFixed(2)}）`)
      }
      key('keyup', 'KeyW')
      key('keyup', 'ShiftLeft')
      return { seconds: (performance.now() - from) / 1000, longest, slow, frames, added: globalThis.__pipelines - before, phase: game.state.phase }
    },
    /** 歩ける所の端から、物にめり込まないかを調べる。目の近くまで面が来る地点を返す */
    findClips(areas) {
      // 手に提げた袋を、調べる所から離しておく
      way.home.update(0, 0, { x: -400, z: -400, yaw: 0, pitch: 0, distance: 0, pace: 0 }, 0, { traces, ambush, struck: null })
      way.home.scene.updateMatrixWorld(true)
      // 歩ける所の近くにある三角形だけを、1m のます目に分けておく
      const reach = 0.24
      const cells = new Map()
      const inside = (x, z) => areas.some(({ x: [x0, x1], z: [z0, z1] }) => x > x0 - 1 && x < x1 + 1 && z > z0 - 1 && z < z1 + 1)
      way.home.scene.traverse((object) => {
        if (!object.isMesh || object.isInstancedMesh || object.material.transparent) return
        const { position } = object.geometry.attributes
        const { index } = object.geometry
        const at = (k) => new Vector3().fromBufferAttribute(position, index ? index.getX(k) : k).applyMatrix4(object.matrixWorld)
        for (let k = 0; k < (index ?? position).count; k += 3) {
          const face = new Triangle(at(k), at(k + 1), at(k + 2))
          const span = (axis) => [Math.min(face.a[axis], face.b[axis], face.c[axis]) - reach, Math.max(face.a[axis], face.b[axis], face.c[axis]) + reach]
          const [[x0, x1], [y0, y1], [z0, z1]] = [span('x'), span('y'), span('z')]
          if (y0 > 5.2 || y1 < 0.75) continue
          for (let x = Math.floor(x0); x <= x1; x++) {
            for (let z = Math.floor(z0); z <= z1; z++) {
              if (!inside(x + 0.5, z + 0.5)) continue
              const key = `${x},${z}`
              if (!cells.has(key)) cells.set(key, [])
              cells.get(key).push(face)
            }
          }
        }
      })
      const found = []
      let looked = 0
      const [spot, near] = [new Vector3(), new Vector3()]
      for (const { x: [x0, x1], z: [z0, z1] } of areas) {
        const edge = []
        const step = 0.7
        for (let x = x0; x <= x1; x += step) edge.push([x, z0], [x, z1])
        for (let z = z0; z <= z1; z += step) edge.push([x0, z], [x1, z])
        for (const [x, z] of edge) {
          looked += 1
          // 目の高さと、腰の高さ
          const eye = WAY_HOME.levelAt(x, z) + 1.56
          const faces = cells.get(`${Math.floor(x)},${Math.floor(z)}`) ?? []
          const gaps = [eye, eye - 0.75].flatMap((y) => faces.map((face) => face.closestPointToPoint(spot.set(x, y, z), near).distanceTo(spot)))
          const gap = gaps.reduce((a, b) => Math.min(a, b), Infinity)
          if (gap < reach) found.push([x, z, gap].map((value) => Number(value.toFixed(2))).join(', '))
        }
      }
      return { looked, found }
    },
    async present(id) {
      playing = ANOMALIES.find((anomaly) => anomaly.id === id)
      if (!playing) throw new Error(`異変 ${id} がない`)
      // 映像を作る間に、出番の短い異変が過ぎてしまわないよう、先に準備しておく
      const news = NEWS.find(playing.fits)
      if (news) {
        await renderer.setAnimationLoop(null)
        await gather([newsSlot(news, playing)])
        await renderer.setAnimationLoop(loop)
        for (let i = 0; i < 3; i++) await nextFrame()
      }
      game.debugPresent(playing.target === 'anchor')
      game.debugPlay(id)
      game.state.mistakes = 0
      game.state.sinceMistake = Infinity
      await until(isShown, 25, `${id} が映る`)
      return aim()
    },
    /** 誤指摘の後に、改めて狙う */
    async aim() {
      await until(isShown, 25, `${playing.id} が映る`)
      return aim()
    },
    /** 直前のクリックの結果。「確認中」に入ったかも返し、正誤が出るまで待つ。異変の ID がなければ（誤指摘なら）、ゲームの時計を進めて待ちを省く */
    async tally(id) {
      await wait(0.15)
      const checking = game.state.phase === 'checking'
      if (!id) for (let i = 0; i < 80 && game.state.phase === 'checking'; i++) game.update(0.1)
      await until(() => game.state.phase !== 'checking', 8, '正誤が出る')
      const { corrects, mistakes } = game.state
      return { checking, corrects, mistakes, photo: id ? Boolean(encyclopedia.photoOf(id)) : false }
    },
    /** 放置した後の演出を、実際の速さで流す */
    async leave(id) {
      // ゲームオーバーの後は、異変を呼び出す前に放送へ戻す
      if (game.state.phase === 'gameover') game.retryDay()
      game.debugMiss(id)
      const { phase, lastOutcome } = game.state
      await until(() => !['missed', 'dying'].includes(game.state.phase), 25, `${id} の結果の終わり`)
      return `${phase} → ${game.state.phase} 「${lastOutcome?.message ?? ''}」`
    },
  }
}
