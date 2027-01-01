// 撮影の中身。capture.mjs が、準備の済んだゲームへ差し込む。
// 前後を見比べられるよう、時計と乱数を1枚ごとに同じ値へ戻す。

import { ANOMALIES } from '/src/anomaly/anomalies.ts'
import { computeAtmosphere, TIMELINE } from '/src/anomaly/escalation.ts'
import { COMMENTARIES } from '/src/broadcast/commentary.ts'
import { HEAD_START } from '/src/broadcast/broadcastConfig.ts'
import { BLUE_SCREENS, BULLETINS, FINALE, RETRACTION } from '/src/broadcast/interruptions.ts'
import { LIGHT_NEWS, NEWS } from '/src/broadcast/newsFeed.ts'
import { GAME } from '/src/core/gameState.ts'

/** 部屋の TV に映す見本。並び順に左右されないよう、ID で決める */
const SAMPLE = NEWS.find(({ id }) => id === 'NRM-24')

const FRAME_SECONDS = 1 / 60
const START_CLOCK = 20
/** 番組は、4K の画面で TV が映る幅で撮る（フルHD では約807px） */
const DISPLAY_WIDTH = 1920
/** 番組を TV の正面から、画面いっぱいに撮る */
const TV_ONLY = { tv: true }

/** 自室の寄り: [名前, 目の位置, 左右の向き, 上下の向き, 画角] */
const ROOM_CLOSEUPS = [
  ['bed', [-0.2, 1.1, 0.4], 0.95, -0.35, 45],
  ['pillow-lamp', [-0.7, 1.0, -0.9], 0.45, -0.2, 45],
  ['window', [1.2, 1.55, -1.0], -0.12, 0, 55],
  ['table', [0.9, 0.9, -0.3], 0, -0.62, 45],
  ['bag', [1.2, 0.5, -0.7], -0.2, -0.3, 45],
  ['tv-left', [-0.5, 0.85, -0.9], 0.35, -0.15, 50],
  ['tv-right', [0.6, 0.85, -0.9], -0.25, -0.15, 50],
  ['stand', [0, 0.6, -0.8], 0, -0.3, 60],
  ['ceiling', [0, 1.1, 0.5], 0, 0.8, 60],
  ['left-wall', [0.6, 1.2, 0], 1.57, 0, 60],
  ['door', [0.3, 1.2, 0.3], 3.05, -0.05, 60],
]
/** 自室で視線を隅へ動かしたとき: [名前, 左右, 上下] */
const ROOM_GAZES = [
  ['left-up', 0.105, 0.07],
  ['right-up', -0.105, 0.07],
  ['left-down', 0.105, -0.07],
  ['right-down', -0.105, -0.07],
]

const post = (path, body = '') => fetch(path, { method: 'POST', body })
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))

let clock = START_CLOCK
let seed = 0
const rewind = () => {
  clock = START_CLOCK
  seed = 1
}
/** 毎回同じ並びの乱数（mulberry32） */
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export async function run({ game, program, stage, camera, renderer, scene, tv, toBroadcastFrame, input, shootWaders, prepareOutcomes }) {
  Math.random = random
  // 水面や炎の揺れは three の時計（TSL の time）で動くので、撮影の時計に合わせる
  const { nodeFrame } = renderer._nodes
  const advance = nodeFrame.update.bind(nodeFrame)
  nodeFrame.update = (delta) => {
    advance(delta)
    nodeFrame.time = clock
  }
  program.setDisplayWidth(DISPLAY_WIDTH)

  const newsSlot = (content, anomaly = null, presented = true) => ({ kind: 'news', content, presented, seconds: 60, pageSeconds: 7, anomalies: anomaly ? [anomaly] : [] })
  /** ANM-43 で使う、後ろから見た自室の写真。初めの1回だけ撮る */
  const shootOwnRoom = () => prepareOutcomes([newsSlot(SAMPLE, ANOMALIES.find(({ id }) => id === 'ANM-43'))])
  const commentarySlot = (content) => ({ kind: 'commentary', content, seconds: 60, pageSeconds: 7, anomalies: [] })
  /** 放送の一場面。Game の代わりに、番組と部屋の描画へ渡す。 */
  const viewOf = (slot, slotSeconds, anomaly = null, effectSeconds = 0, change = {}, { page = 0, bulletin = null } = {}) => ({
    state: {
      ...game.state,
      phase: 'airing',
      phaseSeconds: slotSeconds,
      slotSeconds,
      solvedCount: 0,
      appearAt: anomaly ? slotSeconds - effectSeconds : Infinity,
      effectSeconds,
      holds: [],
      broadcastSeconds: slotSeconds,
      program: [slot],
      slotIndex: 0,
      damage: { scars: [], haunts: [] },
      misses: [],
      ending: null,
      ...change,
    },
    current: () => slot,
    activeAnomaly: () => anomaly,
    page: () => page,
    bulletin: () => bulletin,
  })
  const setCut = (camera, { studio = false, seconds = 3, insert = null, page = undefined } = {}) => {
    globalThis.__captureCut = { studio, camera, seconds, insert, page }
  }

  /** mode: tv（TV の正面）/ eye・yaw・pitch・fov（寄り）/ bright（露出の倍率） */
  const draw = (view, mode) => {
    clock += FRAME_SECONDS
    const atmosphere = computeAtmosphere(view.state, clock)
    if (mode.bright) atmosphere.blackout = 0
    input.reset()
    camera.rotation.y = atmosphere.view.yaw + (mode.yaw ?? 0)
    camera.rotation.x += atmosphere.view.pitch + (mode.pitch ?? 0)
    stage(atmosphere, clock)
    if (mode.tv) {
      const { x, y, z } = tv.screen.getWorldPosition(camera.position.clone())
      camera.position.set(x, y, z + 1)
      camera.rotation.set(0, 0, 0)
      camera.fov = (Math.atan(0.765 / 2) * 360) / Math.PI
      camera.updateProjectionMatrix()
    } else if (mode.eye) {
      camera.position.set(...mode.eye)
      camera.rotation.set(mode.pitch, mode.yaw, 0)
      camera.fov = mode.fov
      camera.updateProjectionMatrix()
    }
    if (!atmosphere.tvHidden) program.render(clock, toBroadcastFrame(view, atmosphere, input.gaze()))
    const exposure = renderer.toneMappingExposure
    renderer.toneMappingExposure = exposure * (mode.bright ?? 1)
    renderer.render(scene, camera)
    renderer.toneMappingExposure = exposure
  }
  const save = async (name) => {
    const blob = await new Promise((resolve) => renderer.domElement.toBlob(resolve, 'image/jpeg', 0.92))
    if (!blob) throw new Error('画面を読み出せない')
    const response = await post(`/__save/${encodeURIComponent(`${name}.jpg`)}`, blob)
    if (!response.ok) throw new Error('保存できない')
  }
  /** 前の1枚の名残を消す。ワイプと反射を撮る番も、スタジオを1度映すと初めに戻る。 */
  const reset = async () => {
    rewind()
    const cut = globalThis.__captureCut
    setCut(0, { studio: true })
    await nextFrame()
    draw(viewOf(newsSlot(SAMPLE), 3), {})
    globalThis.__captureCut = cut
    rewind()
  }
  /** 1枚撮る。ワイプと反射は1フレームおきに描かれるので、数フレーム進めてから写す。 */
  const shoot = async (name, view, mode, frames = 5) => {
    try {
      await reset()
      for (let i = 0; i < frames; i++) {
        await nextFrame()
        draw(view, mode)
      }
      await save(name)
    } catch (error) {
      await post('/__error', `${name}: ${error?.stack ?? error}`)
    }
  }

  const groups = {
    /** 3つ目の引数の ID のニュースの、専用の映像・映像の異変・放置した後の部屋 */
    async news() {
      const ids = new URLSearchParams(location.search).get('only').split(',').filter((id) => !(id in TIMELINE) && !id.startsWith('ANM-'))
      for (const id of ids) {
        const news = [...NEWS, ...LIGHT_NEWS].find((entry) => entry.id === id)
        if (!news) throw new Error(`ニュース ${id} がない`)
        for (const presented of [true, false]) {
          const layout = presented ? 'relay' : 'footage'
          for (const camera of [0, 1, 2]) {
            setCut(camera)
            await shoot(`news/${id}_${layout}_${camera + 1}`, viewOf(newsSlot(news, null, presented), 14), TV_ONLY)
          }
        }
        // 同じカメラの2回目が、別の画になる現場（スマートフォンの映像など）のために、後の文でも撮る
        const again = news.cuts ? news.cuts.findLastIndex((shot) => shot === 0) : -1
        const later = (slot, anomaly, effectSeconds, name) => {
          setCut(0, { page: again, seconds: anomaly ? 6 : 3 })
          return shoot(name, viewOf(slot, 34, anomaly, effectSeconds, {}, { page: again }), TV_ONLY)
        }
        if (again > 0) {
          await later(newsSlot(news, null, false), null, 0, `news/${id}_later`)
          for (const anomaly of ANOMALIES.filter((entry) => entry.target === 'video' && entry.fits(news))) await later(newsSlot(news, anomaly, false), anomaly, 7.5, `news/${anomaly.id}_later`)
        }
        for (const camera of [1, 2]) {
          const page = news.cuts ? news.cuts.lastIndexOf(camera) : -1
          if (page < 0 || news.cuts.indexOf(camera) === page) continue
          setCut(camera, { page, seconds: 4 })
          await shoot(`news/${id}_later_${camera + 1}`, viewOf(newsSlot(news, null, false), 34, null, 0, {}, { page }), TV_ONLY)
        }
        for (const order of news.inserts.keys()) {
          setCut(0, { seconds: 2, insert: order })
          await shoot(`news/${id}_insert_${order + 1}`, viewOf(newsSlot(news, null, false), 3), TV_ONLY)
        }
        for (const anomaly of ANOMALIES.filter((entry) => entry.target === 'video' && entry.fits(news))) {
          for (const camera of [0, 1, 2]) {
            for (const seconds of [1, 5, 12]) {
              setCut(camera)
              await shoot(`news/${anomaly.id}_${camera + 1}_${seconds}`, viewOf(newsSlot(news, anomaly, false), 20, anomaly, seconds), TV_ONLY)
            }
          }
          program.ui.debug.showRegions = true
          for (const camera of [0, 1, 2]) {
            setCut(camera)
            await shoot(`news/${anomaly.id}_${camera + 1}_target`, viewOf(newsSlot(news, anomaly, true), 20, anomaly, 12), TV_ONLY)
          }
          program.ui.debug.showRegions = false
          const { outcome } = anomaly
          if (outcome.kind === 'player_fatal') continue
          const after = (age, change = {}) => viewOf(newsSlot(SAMPLE), 14, null, 0, { damage: outcome.kind === 'world' ? { scars: [{ outcome, age }], haunts: [] } : { scars: [], haunts: [{ outcome, age }] }, ...change })
          for (const age of [0.9, 1.8, 2.6, 3.2]) await shoot(`news/${anomaly.id}_after_${age}`, after(age, { phase: 'missed', phaseSeconds: age, lastOutcome: outcome }), {})
          await shoot(`news/${anomaly.id}_remains`, after(20), {})
          await shoot(`news/${anomaly.id}_remains-left`, after(20), { yaw: 0.52, pitch: -0.2 })
          await shoot(`news/${anomaly.id}_remains-above`, after(80), { yaw: 0.2, pitch: 0.55 })
        }
      }
    },
    /** 中継の全構図 × 3カメラ */
    async relay() {
      const framings = new Map(NEWS.map((news) => [news.scene, news]))
      for (const [name, news] of framings) {
        for (const camera of [0, 1, 2]) {
          setCut(camera)
          await shoot(`relay/${name}_${camera + 1}`, viewOf(newsSlot(news), 14), TV_ONLY)
        }
      }
    },
    /** 映像と字幕だけの画面で、全構図・差し込み映像・小物の異変 */
    async footage() {
      const framings = new Map(NEWS.map((news) => [news.scene, news]))
      for (const [name, news] of framings) {
        for (const camera of [0, 1, 2]) {
          setCut(camera)
          await shoot(`footage/${name}_${camera + 1}`, viewOf(newsSlot(news, null, false), 14), TV_ONLY)
        }
      }
      for (const [id, { news, order }] of new Map([...NEWS, ...LIGHT_NEWS].flatMap((news) => news.inserts.map((id, order) => [id, { news, order }])))) {
        for (const variant of [0, 1]) {
          setCut(0, { seconds: 2, insert: order + variant * news.inserts.length })
          await shoot(`footage/insert-${id}_${variant + 1}`, viewOf(newsSlot(news, null, false), 14), TV_ONLY)
        }
      }
      program.ui.debug.showRegions = true
      for (const anomaly of ANOMALIES.filter(({ target }) => target === 'video')) {
        const news = NEWS.find(anomaly.fits)
        for (const camera of [0, 1, 2]) {
          setCut(camera)
          await shoot(`footage/${anomaly.id}_${camera + 1}`, viewOf(newsSlot(news, anomaly, false), 20, anomaly, 12), TV_ONLY)
        }
      }
      program.ui.debug.showRegions = false
    },
    /** 差し込み映像 × 2画角 */
    async insert() {
      const done = new Set()
      for (const news of [...NEWS, ...LIGHT_NEWS]) {
        for (const [order, id] of news.inserts.entries()) {
          if (done.has(id)) continue
          done.add(id)
          for (const variant of [0, 1]) {
            setCut(0, { seconds: 2, insert: order + variant * news.inserts.length })
            await shoot(`insert/${id}_${variant + 1}`, viewOf(newsSlot(news), 14), TV_ONLY)
          }
        }
      }
    },
    /** 映像の異変 × 3カメラ */
    async anomaly() {
      for (const anomaly of ANOMALIES.filter(({ target }) => target === 'video')) {
        const news = NEWS.find(anomaly.fits)
        for (const camera of [0, 1, 2]) {
          setCut(camera)
          await shoot(`anomaly/${anomaly.id}_${anomaly.effect}_${camera + 1}`, viewOf(newsSlot(news, anomaly), 20, anomaly, 12), TV_ONLY)
        }
      }
    },
    /** すべての異変の、初めて映った瞬間（_0）と、映像の異変が進みきった頃（_1）。初めから異変の姿になっているかを見る */
    async first() {
      await shootOwnRoom()
      const wanted = new URLSearchParams(location.search).get('only')?.split(',').filter(Boolean) ?? []
      for (const anomaly of ANOMALIES.filter(({ id, target }) => target !== 'bulletin' && (wanted.length === 0 || wanted.includes(id)))) {
        const { id, target, effect, patch } = anomaly
        const news = NEWS.find(anomaly.fits)
        const content = news ?? COMMENTARIES.find(anomaly.fits)
        const slot = news ? newsSlot(news, anomaly, target === 'anchor') : commentarySlot(content)
        const start = HEAD_START[effect] ?? 0
        const page = patch?.forecast ? content.body.length : 2
        for (const camera of target === 'video' ? [0, 1, 2] : [0]) {
          setCut(camera, { studio: target === 'anchor', seconds: 0.1 })
          await shoot(`first/${id}_${camera + 1}_0`, viewOf(slot, 14, anomaly, start, {}, { page }), TV_ONLY, 3)
        }
        if (target !== 'video' && target !== 'anchor') continue
        const last = anomaly.onCut ?? 0
        setCut(last, { seconds: 6 })
        await shoot(`first/${id}_${last + 1}_1`, viewOf(slot, 40, anomaly, start + 34, {}, { page: 4 }), TV_ONLY, 3)
      }
    },
    /** スタジオ・解説・オープニングなどと、キャスターとフリップの異変 */
    async studio() {
      setCut(0, { studio: true, seconds: 2 })
      await shoot('studio/full', viewOf(newsSlot(NEWS[1]), 3), TV_ONLY)
      for (const anomaly of ANOMALIES.filter(({ target }) => target === 'anchor')) {
        const news = NEWS.find(anomaly.fits)
        if (news) await shoot(`studio/${anomaly.id}`, viewOf(newsSlot(news, anomaly), 20, anomaly, 9), TV_ONLY)
      }
      globalThis.__captureCut = null
      for (const [kind, seconds] of [['opening', 2], ['opening', 7], ['link', 1.5], ['eyecatch', 3], ['ending', 3]]) {
        await shoot(`studio/${kind}_${seconds}`, viewOf({ kind, seconds: 60, upcoming: [] }, seconds), TV_ONLY)
      }
      for (const [i, commentary] of COMMENTARIES.entries()) {
        for (const seconds of i === 0 ? [0.5, 14, 22] : [20]) {
          await shoot(`studio/${commentary.id}_${seconds}`, viewOf(commentarySlot(commentary), seconds), TV_ONLY)
        }
      }
      for (const anomaly of ANOMALIES.filter(({ target }) => target === 'chart' || target === 'anchor')) {
        const commentary = COMMENTARIES.find(anomaly.fits)
        if (commentary) await shoot(`studio/${anomaly.id}`, viewOf(commentarySlot(commentary), 24, anomaly, 8), TV_ONLY)
      }
    },
    /** 見出し・本文・時刻・写真の異変と、写真の出るニュースの正常な姿（中継・字幕だけ・差し込みの3通り） */
    async text() {
      program.ui.debug.showRegions = true
      for (const anomaly of ANOMALIES.filter(({ target, effect }) => target === 'photo' || target === 'clock' || ((target === 'headline' || target === 'body') && effect !== 'corruptedBody'))) {
        const news = NEWS.find(anomaly.fits)
        if (!news) continue
        for (const presented of [true, false]) {
          setCut(0)
          await shoot(`text/${anomaly.id}_${presented ? 'relay' : 'footage'}`, viewOf(newsSlot(news, anomaly, presented), 20, anomaly, 9, {}, { page: anomaly.patch?.forecast ? news.body.length : 2 }), TV_ONLY)
        }
      }
      program.ui.debug.showRegions = false
      const news = NEWS.find(({ photo }) => photo)
      for (const presented of [true, false]) {
        const name = presented ? 'relay' : 'footage'
        setCut(1)
        await shoot(`text/photo_${name}`, viewOf(newsSlot(news, null, presented), 14), TV_ONLY)
        for (const insert of [0, 1]) {
          setCut(0, { seconds: 2, insert })
          await shoot(`text/photo_${name}_insert${insert + 1}`, viewOf(newsSlot(news, null, presented), 14), TV_ONLY)
        }
      }
      setCut(0)
      await shoot('text/photo_eye', viewOf(newsSlot(news, null, false), 14), {})
      const human = ANOMALIES.find(({ target }) => target === 'photo')
      await shoot('text/photo_eye_human', viewOf(newsSlot(news, human, false), 14, human, 9), {})
    },
    /** 緊急速報・青い画面・三日目の最後の緊急ニュース */
    async interrupt() {
      setCut(0)
      const texts = [...BULLETINS.map(({ id, lines }) => [id, lines]), ...ANOMALIES.flatMap(({ id, patch }) => (patch?.bulletin ? [[id, patch.bulletin]] : [])), ['retraction', RETRACTION]]
      for (const [i, [id, lines]] of texts.entries()) {
        for (const presented of i === 0 ? [true, false] : [i % 2 === 0]) {
          await shoot(`interrupt/${id}_${presented ? 'relay' : 'footage'}`, viewOf(newsSlot(NEWS[i], null, presented), 14, null, 0, {}, { bulletin: { lines, seconds: 4 } }), TV_ONLY)
        }
      }
      const { turn, end } = TIMELINE.blueScreen
      for (const [i, screen] of BLUE_SCREENS.entries()) {
        const slot = { ...newsSlot(SAMPLE, null, false), blueScreen: { ...screen, at: 5 } }
        for (const [name, seconds] of [['before', 1], ['after', turn + 1], ['last', end - 0.05]]) {
          await shoot(`interrupt/${screen.id}_${name}`, viewOf(slot, 14, null, 0, { phase: 'blue', phaseSeconds: seconds }), i === 0 && name === 'last' ? {} : TV_ONLY)
        }
      }
      globalThis.__captureCut = null
      const finale = { ...newsSlot(FINALE, null, false), pageSeconds: GAME.finalePageSeconds, finale: true }
      for (const page of FINALE.body.keys()) {
        for (const part of [2, 5]) {
          const seconds = page * finale.pageSeconds + part
          await shoot(`interrupt/finale_${page + 1}_${part}`, viewOf(finale, seconds, null, 0, {}, { page }), TV_ONLY)
        }
      }
    },
    /** 自室。near は遊ぶときの明るさ、bright は形を見るために露出を上げたもの。 */
    async room() {
      setCut(0)
      const view = viewOf(newsSlot(SAMPLE), 14)
      await shoot('room/eye', view, {})
      await shoot('room/bright-eye', view, { bright: 4 })
      await shoot('room/title', viewOf(newsSlot(SAMPLE), 0, null, 0, { phase: 'title' }), {})
      for (const [name, yaw, pitch] of ROOM_GAZES) await shoot(`room/gaze-${name}`, view, { yaw, pitch })
      for (const [name, eye, yaw, pitch, fov] of ROOM_CLOSEUPS) {
        await shoot(`room/near-${name}`, view, { eye, yaw, pitch, fov })
        await shoot(`room/bright-${name}`, view, { eye, yaw, pitch, fov, bright: 5 })
      }
    },
    /** 3つ目の引数の ID の異変を放置した後の部屋。起きた瞬間から順に、席からと、窓への寄り */
    async aftermath() {
      setCut(0)
      const only = new URLSearchParams(location.search).get('only').split(',')
      for (const anomaly of ANOMALIES.filter((entry) => only.includes(entry.id))) {
        const { id, outcome } = anomaly
        await shootWaders([newsSlot(SAMPLE, anomaly)])
        await prepareOutcomes([newsSlot(SAMPLE, anomaly)])
        const after = (age, change = {}) => viewOf(newsSlot(SAMPLE), 14, null, 0, { damage: outcome.kind === 'world' ? { scars: [{ outcome, age }], haunts: [] } : { scars: [], haunts: [{ outcome, age }] }, ...change })
        for (const age of [0.6, 1.2, 1.8, 2.42, 2.8, 3.4, 4.2]) await shoot(`aftermath/${id}_${age}`, after(age, { phase: 'missed', phaseSeconds: age, lastOutcome: outcome }), {})
        for (const age of [20, 50, 80]) await shoot(`aftermath/${id}_window_${age}`, after(age), { eye: [1.2, 1.55, -1.0], yaw: -0.12, pitch: -0.12, fov: 55 })
        await shoot(`aftermath/${id}_seat`, after(80), {})
        // 間を置いて、画面が落ちる瞬間（ANM-35）
        if (outcome.haunt === 'mirrorGuest') for (const age of [15.9, 40.9]) await shoot(`aftermath/${id}_again_${age}`, after(age), {})
      }
    },
    /** 放置の被害で、自室と窓の外に起きること（1種につき2枚）と、就寝 */
    async damage() {
      setCut(0)
      const seen = new Set()
      for (const { outcome } of ANOMALIES) {
        const key = outcome.kind === 'world' ? outcome.omen : outcome.kind === 'player_erode' ? outcome.haunt : null
        if (!key || seen.has(key)) continue
        seen.add(key)
        await prepareOutcomes([newsSlot(SAMPLE, { outcome })])
        for (const age of [1.4, 2.6]) {
          const entry = { outcome, age }
          const damage = outcome.kind === 'world' ? { scars: [entry], haunts: [] } : { scars: [], haunts: [entry] }
          await shoot(`damage/${key}_${age}`, viewOf(newsSlot(SAMPLE), 14, null, 0, { phase: 'missed', phaseSeconds: age, lastOutcome: outcome, damage }), {})
        }
      }
      // 飛び散る瞬間と、荒れたまま残る部屋
      const wrecked = (age, change = {}) => viewOf(newsSlot(SAMPLE), 14, null, 0, { damage: { scars: [], haunts: [{ outcome: { kind: 'player_erode', message: '', haunt: 'poltergeist' }, age }] }, ...change })
      for (const age of [1.85, 1.95, 2.1]) await shoot(`damage/poltergeist_${age}`, wrecked(age, { phase: 'missed', phaseSeconds: age, lastOutcome: { kind: 'player_erode', message: '', haunt: 'poltergeist' } }), {}, 1)
      await shoot('damage/poltergeist_after', wrecked(20), {})
      await shoot('damage/poltergeist_after-bright', wrecked(20), { bright: 4 })
      await shoot('damage/poltergeist_after-wide', wrecked(20), { eye: [0, 1.5, 0.9], yaw: 0, pitch: -0.25, fov: 70, bright: 4 })
      for (const seconds of [3.5, 5]) {
        await shoot(`damage/sleep_${seconds}`, viewOf(newsSlot(SAMPLE), 14, null, 0, { phase: 'sleeping', phaseSeconds: seconds }), {})
      }
    },
    /** 結末を通しで動かし、暗転までを8枚（1つだけ撮るときは24枚）に分けて写す */
    async ending() {
      await shootOwnRoom()
      setCut(0)
      const slot = newsSlot(SAMPLE)
      const step = 1 / 20
      const only = new URLSearchParams(location.search).get('only').split(',').filter((id) => id in TIMELINE)
      const count = only.length > 0 ? 24 : 8
      for (const [ending, line] of Object.entries(TIMELINE)) {
        if (typeof line === 'number' || !('blackout' in line) || (only.length > 0 && !only.includes(ending))) continue
        try {
          await reset()
          let taken = 0
          for (let t = 0; taken < count; t += step) {
            await nextFrame()
            clock += step - FRAME_SECONDS
            draw(viewOf(slot, 14, null, 0, { phase: 'dying', ending, phaseSeconds: t, broadcastSeconds: 14 + t }), {})
            if (t < ((taken + 1) / (count + 0.1)) * line.blackout) continue
            taken += 1
            await save(`ending/${ending}_${taken}_${t.toFixed(1)}`)
          }
        } catch (error) {
          await post('/__error', `${ending}: ${error?.stack ?? error}`)
        }
      }
    },
  }

  for (const name of new URLSearchParams(location.search).get('groups').split(',')) {
    const start = performance.now()
    await groups[name]()
    await post('/__log', `${name}: ${Math.round((performance.now() - start) / 1000)}秒`)
  }
  await post('/__done')
}
