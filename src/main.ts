import './style.css'
import {
  ACESFilmicToneMapping,
  HalfFloatType,
  LinearSRGBColorSpace,
  MathUtils,
  PCFShadowMap,
  PerspectiveCamera,
  RenderTarget,
  Scene,
  Timer,
  WebGPURenderer,
} from 'three/webgpu'
import { ANOMALIES, effectsOf, type FatalEnding, FINALE_OUTCOME, type HauntId, isYardEvent, type YardEvent } from './anomaly/anomalies.ts'
import { ambushAhead, type Atmosphere, computeAtmosphere, createTicker, ESCALATION, hasOmen, TIMELINE, tracesAhead, tracesOn } from './anomaly/escalation.ts'
import { createSoundManager } from './audio/soundManager.ts'
import { LIVE_LOOK, ON_AIR, QUALITY, REALISM } from './broadcast/broadcastConfig.ts'
import { finishMaterials } from './broadcast/finish.ts'
import { disposeSceneResources, nextFrame } from './broadcast/kit.ts'
import { createBroadcastProgram } from './broadcast/program.ts'
import { loadPhotos } from './broadcast/photoSurfaces.ts'
import { loadNightPhoto } from './broadcast/reflections.ts'
import { DETAIL_LAYER, loadCharacters } from './broadcast/models/characters.ts'
import { receivedBytes } from './broadcast/models/loadModel.ts'
import { loadZombieFactory } from './broadcast/models/zombie.ts'
import { APOLOGY, CORRUPTED_LINE, FORECAST_LINE, INTERLUDE_LINES, readerOf, SPEECH, type Speech, speechOf } from './broadcast/speech.ts'
import type { BroadcastFrame, CanvasPoint, Signal } from './broadcast/tvCanvas.ts'
import { FINALE, FINALE_TARGET } from './broadcast/interruptions.ts'
import { assertOwnPictures, LIGHT_NEWS, NEWS, type NewsContent } from './broadcast/newsFeed.ts'
import type { BenchmarkGroup, GameView } from './core/benchmark.ts'
import { correctedSeconds, createGame, currentCut, footageSeconds, GAME, isScripted, sentenceSeconds, type Slot } from './core/gameState.ts'
import { createEncyclopedia, ENCYCLOPEDIA } from './core/encyclopedia.ts'
import { isTurned, PHONE, viewSize } from './core/device.ts'
import { createInput, VIEW } from './core/input.ts'
import { createWalker, WALK } from './core/walker.ts'
import { beginLoadProfile, markLoad, PROFILING, reportLoad } from './core/profiler.ts'
import { createHaunting } from './scene/haunting.ts'
import { createRoom } from './scene/room.ts'
import { createOutsideStage } from './scene/outsideStage.ts'
import { createOwnRoomPhoto } from './scene/ownRoomPhoto.ts'
import { createReflection } from './scene/reflection.ts'
import { createTv } from './scene/tv.ts'
import { createHomecoming, type HomeStep, ROOM_WALK, type Stand } from './scene/homecoming.ts'
import { createSoakedKit, shootSoaked, type SoakedKit } from './broadcast/models/soakedFigures.ts'
import { createWayHome, WAY_HOME, type WayHome, type WayMood } from './scene/wayHome.ts'
import { createWayView } from './scene/wayView.ts'
import { createDebugPanel, createHud, type DebugPanel } from './ui/hud.ts'

const RENDER = {
  exposure: 1.1,
  fov: 40,
  /** スマートフォンで、放送中だけテレビへ寄る画角の倍率と、寄る速さ。部屋を見せる場面では、元の画角に戻る */
  phoneZoom: 0.62,
  phoneZoomSpeed: 3,
  /** 普段の部屋には長すぎるが、奥の壁を突き破る電車（ANM-46）が、遠くまで続いて見えるようにする（m） */
  far: 60,
  /** 放送の準備中に、タイトルの裏の部屋を描き直す間隔（秒）。短いほど滑らかで、準備は遅くなる */
  preparingInterval: 0.1,
  /** ベッド脇に座った目線 */
  eye: [0, 1.1, 0.55],
} as const

/** 準備で写す、部屋に立っている姿 */
const STANDING = { standing: { apart: 1, raised: 1 }, fov: ESCALATION.standingFov, signal: 'off' } as const

/** 番組の状態ごとに、画面が部屋を照らす強さ。 */
const SCREEN_LIGHT: Record<Signal, number> = { standby: 0.45, on: 1, ended: 0.45, lost: 0.6, off: 0, blue: 1.25 }

/** いま流れている読み上げ。異変の文は、字幕に出ているとおりに読む。結果を見せる間と青い画面の間は、黙る。 */
function speechIn(game: GameView): Speech | null {
  const { state } = game
  if (state.phase !== 'airing' && state.phase !== 'checking' && state.phase !== 'resolved') return null
  const slot = game.current()
  if (!isScripted(slot)) {
    const { text, at } = INTERLUDE_LINES[slot.kind]
    return speechOf('anchor', text, state.slotSeconds - at)
  }
  const { content, pageSeconds, anomalies } = slot
  const page = game.page()
  const host = slot.kind === 'commentary' ? 'commentator' : 'anchor'
  const anomaly = game.activeAnomaly()
  // 本文の異変を指摘されたら、正しい文は読み直さず、詫びるだけにする
  const solved = state.solvedCount > 0 ? anomalies[state.solvedCount - 1] : null
  if (solved?.target === 'body' && Math.floor(state.solvedAt / pageSeconds) === page) return speechOf(host, APOLOGY, correctedSeconds(state) - SPEECH.apologyLead)
  const seconds = sentenceSeconds(state, page, pageSeconds) - SPEECH.lead
  const sentence = content.body[page] ?? FORECAST_LINE
  if (anomaly?.sentence && page < content.body.length) return speechOf(host, anomaly.sentence, seconds)
  const speech = speechOf(readerOf(content, page, sentence), sentence, seconds)
  const broken = anomaly?.patch?.corruptedTail
  if (!speech || !broken || page >= content.body.length) return speech
  // 字幕の崩れている所まで来たら、声も替わる
  const turn = speech.clip.seconds * (1 - [...broken].length / [...sentence].length)
  return seconds < turn ? speech : speechOf(host, CORRUPTED_LINE, seconds - turn)
}

function toBroadcastFrame(game: GameView, { signal, interference, interrupt }: Atmosphere, viewer: CanvasPoint): BroadcastFrame {
  const { phase, phaseSeconds, slotSeconds, broadcastSeconds, damage, pending } = game.state
  const slot = game.current()
  // 指摘されると外れ、ニュース本来の内容に戻る
  const anomaly = game.activeAnomaly()
  const effects = effectsOf(anomaly)
  // 放置の結果が始まったら、音声の異変は自室の音に譲り、時刻は（番組ごと戻った後の）正しい時刻を映す
  if (phase === 'missed' || phase === 'dying') {
    delete effects.audio
    delete effects.clock
  }
  const blue = phase === 'blue' && slot.kind === 'news' ? slot.blueScreen : undefined
  const base = {
    blueScreen: blue ? { ...blue, turned: phaseSeconds - TIMELINE.blueScreen.turn } : null,
    effects,
    effectSeconds: game.state.effectSeconds,
    broadcastSeconds,
    ticker: createTicker(damage),
    recovery: phase === 'resolved' ? Math.min(phaseSeconds / GAME.resolvedSeconds, 1) : null,
    signal,
    speech: signal === 'on' ? speechIn(game) : null,
    interference,
    interrupt,
    lookalike: hasOmen(damage, 'double'),
    pointed: phase === 'checking' && pending && phaseSeconds < GAME.checkingSeconds - GAME.pointedOffSeconds ? { at: pending.at, seconds: phaseSeconds } : null,
    viewer,
  }
  if (!isScripted(slot)) return { ...base, interlude: { kind: slot.kind, seconds: slotSeconds, upcoming: slot.upcoming } }
  const page = game.page()
  const script = { ...base, interlude: null, slotSeconds: footageSeconds(game.state), page }
  const shown = {
    ...anomaly?.patch,
    body: slot.content.body.map((sentence, i) => (i === page ? (anomaly?.sentence ?? sentence) : sentence)),
  }
  if (slot.kind === 'commentary') return { ...script, commentary: { ...slot.content, ...shown } }
  const urgent = slot.finale === true
  const news = { ...slot.content, ...shown }
  const relay = { ...script, commentary: null, presented: slot.presented, bulletin: game.bulletin(), urgent, news, cut: currentCut(game.state, slot) }
  if (!urgent || page < FINALE_TARGET.page) return relay
  // 緊急ニュースの終わりは、自室の窓を見上げる中継（ANM-05 と同じ映像）に替わる
  const { scene, caption } = FINALE_TARGET
  return { ...relay, effects: { video: 'ownRoom' }, effectSeconds: slotSeconds - FINALE_TARGET.page * slot.pageSeconds, news: { ...news, scene, caption } }
}

/** 進行表に出るニュース。 */
const newsOf = (slots: readonly Slot[]): NewsContent[] => slots.flatMap((slot) => (slot.kind === 'news' ? [slot.content] : []))

/** 番組映像の生成には数秒かかるため、その間だけ表示する。 */
function showLoading(container: HTMLElement): () => void {
  const message = document.createElement('p')
  message.className = 'loading'
  message.textContent = '受信中……'
  container.append(message)
  // 回線が遅いと、人物のモデルに時間がかかる。止まって見えないよう、読んだ量を出す
  const counting = window.setInterval(() => {
    const megabytes = Math.floor(receivedBytes() / 1e6)
    if (megabytes > 0) message.textContent = `受信中……　${megabytes} MB`
  }, 500)
  return () => {
    window.clearInterval(counting)
    message.remove()
  }
}

async function start(container: HTMLElement): Promise<() => Promise<void>> {
  if (import.meta.env.DEV) assertOwnPictures()
  const renderer = new WebGPURenderer({ antialias: QUALITY.roomAntialias })
  await renderer.init()
  if (PROFILING) {
    beginLoadProfile(renderer)
    await markLoad('ページと描画装置の初期化')
  }
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = RENDER.exposure * REALISM.exposure.view
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  container.append(renderer.domElement)

  const scene = new Scene()
  const camera = new PerspectiveCamera(RENDER.fov, 1, 0.05, RENDER.far)
  camera.position.set(...RENDER.eye)
  camera.layers.enable(DETAIL_LAYER)
  const hideLoading = showLoading(container)
  const [nightPhoto] = await Promise.all([loadNightPhoto(), loadPhotos()])
  if (PROFILING) await markLoad('写真の質感と HDRI')
  const room = createRoom(scene)
  if (PROFILING) await markLoad('自室 生成')
  const [createZombie] = await Promise.all([loadZombieFactory(), loadCharacters()])
  if (PROFILING) await markLoad('人物の .glb')
  const cancel = new AbortController()
  const ownRoom = createOwnRoomPhoto()
  const program = createBroadcastProgram(
    renderer,
    nightPhoto,
    [
      ...[...NEWS, ...LIGHT_NEWS, FINALE, { ...FINALE, ...FINALE_TARGET }].map((news) => ({ news, effects: {} })),
      ...ANOMALIES.flatMap((anomaly) => {
        const news = NEWS.find(anomaly.fits)
        return news ? [{ news, effects: effectsOf(anomaly) }] : []
      }),
    ],
    createZombie,
    ownRoom,
    cancel.signal,
  )
  program.reflections.apply(scene, 'lateNight')
  const reflection = createReflection()
  const tv = createTv(scene, program.texture, program.handprint, reflection.pictures[0], room.surfaces)
  const haunting = createHaunting(scene, program.library, createZombie, room.surfaces, tv.screen, program.texture, ownRoom)
  const outsideStage = createOutsideStage(program.library, () => program.reflections, room.yard)
  const homecoming = createHomecoming(scene, room.surfaces)
  if (PROFILING) await markLoad('自室の怪異・結末 生成')
  const sound = createSoundManager()

  /** 番組の準備が済んだか。済むまでは、タイトルだけを映す */
  let prepared = false
  /** 取材現場と差し込み映像まで準備の済んだ進行表 */
  let readyProgram: readonly Slot[] | null = null
  const isReady = (): boolean => prepared && readyProgram === game.state.program
  /** テレビを写真に撮る。番組は描き直さないので、最後に放送した瞬間が写る */
  const photographTv = (): Promise<ImageBitmap> => {
    // 表示中の絵は読み出せないため、同じ部屋をもう一度描き、その場で写し取る
    renderer.render(scene, camera)
    const { width, height } = renderer.domElement
    const { x, y, w, h } = tv.boundsOnView(camera)
    const { photo } = ENCYCLOPEDIA
    return createImageBitmap(renderer.domElement, x * width, y * height, w * width, h * height, { resizeWidth: photo.width, resizeHeight: photo.height })
  }

  const walker = createWalker(renderer.domElement, WAY_HOME, () => act())
  /** 部屋の中の、いまの立ち位置でできること */
  const homeStep = (): HomeStep | null => {
    const { phase, phaseSeconds, supperAt } = game.state
    if (phase !== 'indoors' || (supperAt !== null && phaseSeconds - supperAt < TIMELINE.supper.end)) return null
    return homecoming.within(walker, supperAt !== null)
  }
  const act = (): void => {
    const step = homeStep()
    if (step === 'supper') game.putDown()
    if (step === 'sit') game.sitDown()
  }
  /** 帰り道。番組と材質を共有するので、番組のセットができてから作る */
  let wayHome: WayHome | null = null
  const wayView = createWayView(renderer)
  /** 最後に足音を鳴らした歩数 */
  let steps = 0

  /** 放送事故。映像が崩れて一瞬止まり、音もしばらくずれる。intensity は 0〜1 */
  const triggerBroadcastGlitch = (intensity: number): void => sound.breakUp(program.triggerBroadcastGlitch(intensity))
  /** 次に回線が乱れるまでの秒数。異変の手がかりにならないよう、乱数だけで決める */
  let calm = ON_AIR.glitch.every ? MathUtils.randFloat(...ON_AIR.glitch.every) : Infinity
  const breakUpSometimes = (delta: number, frame: BroadcastFrame): void => {
    const { every, strength: [least, most] } = ON_AIR.glitch
    // 現場の映像が出ている間だけ。「確認中」や結果を見せる間は待つ
    if (!every || !LIVE_LOOK.on || game.state.phase !== 'airing' || frame.interlude || frame.commentary || frame.urgent || frame.cut.studio || frame.cut.insert !== null) return
    calm -= delta
    if (calm > 0) return
    triggerBroadcastGlitch(MathUtils.randFloat(least, most))
    calm = MathUtils.randFloat(...every)
  }

  const encyclopedia = createEncyclopedia()
  const game = createGame({
    isReady,
    onEvent(event) {
      if (event === 'reset' || event === 'home') input.reset()
      // マウスは、ボタンを押した中でしか留められない。歩き始める前の、眠る時とやり直す時に頼んでおく
      if (event === 'daybreak' || event === 'sleep') walker.capture()
      if (event === 'walk') {
        steps = 0
        walker.begin({ ...WAY_HOME, blocks: (x, z) => wayHome?.blocks(x, z) ?? false })
      }
      if (event === 'home') walker.hold()
      if (event === 'indoors') {
        steps = 0
        walker.begin(ROOM_WALK)
      }
      sound.play(event, game.state)
      if ((event === 'world' || event === 'erode') && LIVE_LOOK.on) triggerBroadcastGlitch(ON_AIR.glitch.missed)
    },
    onFound(id, inPicture) {
      encyclopedia.record(id)
      if (!inPicture || encyclopedia.photoOf(id)) return
      encyclopedia.attachPhoto(id, photographTv()).catch((error: unknown) => console.warn('図鑑の写真を残せませんでした', error))
    },
    log(message) {
      if (import.meta.env.DEV) console.info(`[news] ${message}`)
    },
  })
  const hud = createHud(game, isReady, encyclopedia, { hint: () => walker.hint(), step: homeStep, act })

  const { debug } = program.ui
  // 準備の前に放送を始められないよう、パネルは準備が済んでから出す
  let debugPanel: DebugPanel | null = null
  const openDebugPanel = (): DebugPanel =>
    createDebugPanel(
      game,
      () => {
        debug.showRegions = !debug.showRegions
      },
      (camera) => {
        debug.camera = camera
      },
      (group) => {
        measure(group).catch((error: unknown) => console.error('[profile] 計測に失敗しました', error))
      },
      encyclopedia,
    )

  const input = createInput({
    canvas: renderer.domElement,
    camera,
    scene,
    tv,
    bed: room.bed,
    regionAt: (point) => game.regionAt(point),
    onClick(click) {
      if (game.state.phase === 'walking') return
      if (game.state.phase === 'indoors') {
        act()
        return
      }
      if (click.source === 'bed') game.sleep()
      game.report(click.region, click.point, click.point !== null && program.isOnProp(click.point))
      if (import.meta.env.DEV) {
        debug.lastPoint = click.point
        debugPanel?.show(click)
      }
    },
  })

  /** テレビへ寄っている割合（0〜1）。スマートフォンの放送中だけ 1 になる */
  let near = 0
  const fovNear = (amount: number): number => RENDER.fov * MathUtils.lerp(1, RENDER.phoneZoom, amount)

  const resize = (): void => {
    const { width, height } = viewSize()
    if (width === 0 || height === 0) return
    document.documentElement.toggleAttribute('data-turned', isTurned())
    camera.aspect = width / height
    // 番組は、いちばん大きく映るときに合わせた細かさで撮る
    camera.fov = fovNear(PHONE ? 1 : 0)
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY.roomPixelRatio))
    renderer.setSize(width, height)
    program.setDisplayWidth(tv.widthOnView(camera, renderer.domElement.height))
    wayHome?.resize(camera.aspect)
  }
  document.documentElement.toggleAttribute('data-phone', PHONE)
  resize()
  window.addEventListener('resize', resize)

  /** stand は、帰ってから座るまでの、立っている所 */
  const stage = (atmosphere: Atmosphere, elapsedSeconds: number, stand: Stand = walker): void => {
    room.update(atmosphere)
    tv.object.visible = atmosphere.crash === null
    tv.update(elapsedSeconds, SCREEN_LIGHT[atmosphere.signal], atmosphere.handprints, atmosphere.wreck)
    tv.reflect(atmosphere.reflection?.level ?? 0, atmosphere.reflection && reflection.pictures[atmosphere.reflection.near])
    const [x, y, z] = atmosphere.eyeOffset
    camera.position.set(RENDER.eye[0] + x, RENDER.eye[1] + y, RENDER.eye[2] + z)
    homecoming.place(camera, atmosphere, stand)
    homecoming.update(atmosphere, stand)
    camera.rotation.z = atmosphere.roll
    const fov = fovNear(near) * atmosphere.fov
    if (camera.fov !== fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    haunting.update(atmosphere, elapsedSeconds, camera)
    outsideStage.shoot(renderer, atmosphere.yard)
  }

  // タイトルに映る部屋だけを、先に描けるようにする
  const opening = computeAtmosphere(game.state, 0)
  stage(opening, 0)
  finishMaterials(scene, 'indoor')
  await renderer.compileAsync(scene, camera)
  program.render(0, toBroadcastFrame(game, opening, input.gaze()))
  renderer.render(scene, camera)
  await program.settle()
  hideLoading()
  if (PROFILING) await markLoad('タイトルの表示')

  // 怪異が現れる瞬間に止まらないよう、映りうる場面を一度ずつ描いておく。of は、その場面が起きる怪異か結末。書いていないものは、どの日にも準備する
  const previews: { of?: HauntId | FatalEnding; yaw: number; pitch?: number; stand?: Pick<Stand, 'x' | 'z'>; scene: Partial<Atmosphere> }[] = [
    // 帰ってきた部屋。提げた袋・見上げた玄関の灯・机に置くところ・蓋を開けるところ
    { yaw: 0, pitch: 1.2, stand: ROOM_WALK.start, scene: { ...STANDING, entryLight: 1 } },
    { yaw: 0, pitch: -0.7, stand: ROOM_WALK.start, scene: { ...STANDING, door: 0.5, supper: { placed: null, opened: 0 } } },
    { yaw: -0.2, pitch: -0.75, stand: { x: 0.7, z: -0.4 }, scene: { ...STANDING, supper: { placed: TIMELINE.supper.slump[0], opened: 0 } } },
    { yaw: 0, stand: ROOM_WALK.start, scene: { ...STANDING, supper: { placed: TIMELINE.supper.end, opened: 0.4 } } },
    { yaw: ESCALATION.doorYaw, scene: { door: 1, intruder: 0.5 } },
    { of: 'doorVisitor', yaw: ESCALATION.doorYaw, scene: { door: 1, visitor: true } },
    { of: 'condolence', yaw: ESCALATION.doorYaw, scene: { door: 1, mourner: true } },
    { yaw: 0, scene: { stain: 1, leak: 1 } },
    { of: 'poltergeist', yaw: 0, scene: { wreck: TIMELINE.poltergeist.slam } },
    { of: 'cabbage', yaw: ESCALATION.pillowView.yaw, pitch: ESCALATION.pillowView.pitch, scene: { cabbage: TIMELINE.cabbage.away } },
    { of: 'shelfFace', yaw: ESCALATION.shelfView.yaw, pitch: ESCALATION.shelfView.pitch, scene: { shelfFace: TIMELINE.shelfFace.away } },
    { of: 'footprints', yaw: ESCALATION.climbView.yaw, pitch: ESCALATION.climbView.pitch[1], scene: { footprints: 60 } },
    { of: 'wallHands', yaw: ESCALATION.wallView.yaw, pitch: ESCALATION.wallView.pitch, scene: { wallHands: TIMELINE.wallHands.away } },
    { of: 'eyeballs', yaw: ESCALATION.eyesView.yaw, pitch: ESCALATION.eyesView.pitch, scene: { eyeballs: TIMELINE.eyeballs.away } },
    { of: 'slotArm', yaw: ESCALATION.slotView.yaw, pitch: ESCALATION.slotView.pitch, scene: { doorLight: 1, slotArm: TIMELINE.slotArm.strike } },
    { of: 'bentoFingers', yaw: ESCALATION.bentoView.yaw, pitch: ESCALATION.bentoView.pitch, scene: { bentoFingers: TIMELINE.bentoFingers.point } },
    { of: 'foggedWindow', yaw: ESCALATION.windowView.yaw, scene: { foggedWindow: TIMELINE.foggedWindow.away } },
    { of: 'speakerDrum', yaw: ESCALATION.drumView.yaw, pitch: ESCALATION.drumView.pitch, scene: { speakerDrum: TIMELINE.speakerDrum.stare } },
    { of: 'intercom', yaw: ESCALATION.intercomView.yaw, pitch: ESCALATION.intercomView.pitch, scene: { doorLight: 0.35, intercom: TIMELINE.intercom.away } },
    { of: 'curtain', yaw: ESCALATION.windowView.yaw, scene: { curtain: TIMELINE.curtain.away } },
    { of: 'airCrack', yaw: ESCALATION.crackView.yaw, pitch: ESCALATION.crackView.pitch, scene: { airCrack: TIMELINE.airCrack.grip + 0.3 } },
    { of: 'needleCeiling', yaw: 0, pitch: ESCALATION.needleView, scene: { needleCeiling: TIMELINE.needleCeiling.stab + 0.3 } },
    { of: 'clawWall', yaw: ESCALATION.clawView.yaw, pitch: ESCALATION.clawView.pitch, scene: { clawWall: 60 } },
    { of: 'stormRoom', yaw: ESCALATION.windowView.yaw * 0.4, scene: { stormRoom: TIMELINE.stormRoom.rise + 0.6 } },
    { of: 'postcards', yaw: ESCALATION.slotView.yaw, pitch: ESCALATION.cardView, scene: { doorLight: 2.2, postcards: TIMELINE.postcards.away } },
    { of: 'postcards', yaw: 0, scene: { postcards: 60 } },
    { of: 'wallShadows', yaw: ESCALATION.shadowView.yaw, scene: { wallShadows: 200 } },
    { of: 'windowIntruder', yaw: ESCALATION.windowView.yaw, scene: { breakIn: TIMELINE.windowIntruder.bangs[1] + 0.1 } },
    { of: 'windowIntruder', yaw: 0, scene: { breakIn: TIMELINE.windowIntruder.aware } },
    { of: 'windowPeeper', yaw: ESCALATION.windowView.yaw, scene: { peeper: TIMELINE.windowPeeper.press } },
    { of: 'windowFace', yaw: ESCALATION.windowView.yaw, scene: { paleFace: TIMELINE.windowFace.cracks[2] } },
    { of: 'windowFace', yaw: ESCALATION.windowView.yaw, scene: { paleFace: TIMELINE.windowFace.shatter } },
    { of: 'wallEyes', yaw: 0, scene: { staged: { ending: 'wallEyes', seconds: TIMELINE.wallEyes.stare } } },
    { of: 'signWorker', yaw: ESCALATION.behindYaw, pitch: 0.27, scene: { door: 1, eyeOffset: [0, 0.08, -0.95], fov: ESCALATION.workerFov, staged: { ending: 'signWorker', seconds: TIMELINE.signWorker.swing } } },
    { of: 'signWorker', yaw: ESCALATION.behindYaw, pitch: 0.27, scene: { door: 1, eyeOffset: [0, 0.08, -0.95], fov: ESCALATION.workerFov, staged: { ending: 'signWorker', seconds: TIMELINE.signWorker.blackout - 0.4 } } },
    { of: 'lastTrain', yaw: 0, scene: { staged: { ending: 'lastTrain', seconds: TIMELINE.lastTrain.cracks[2] } } },
    { of: 'lastTrain', yaw: 0, scene: { crash: 0.2, staged: { ending: 'lastTrain', seconds: TIMELINE.lastTrain.crash + 0.2 } } },
    { of: 'longNeck', yaw: ESCALATION.neckView.yaw, pitch: ESCALATION.neckView.pitch, scene: { eyeOffset: [...ESCALATION.neckAt], fov: 1.3, staged: { ending: 'longNeck', seconds: TIMELINE.longNeck.faint } } },
    { of: 'skyFall', yaw: 0, scene: { wreck: 0.8, staged: { ending: 'skyFall', seconds: TIMELINE.skyFall.flip } } },
    { of: 'skyFall', yaw: 0, pitch: -1.2, scene: { eyeOffset: [...ESCALATION.skyAt], fov: 1.5, staged: { ending: 'skyFall', seconds: TIMELINE.skyFall.town + 1 } } },
    { of: 'roomFire', yaw: ESCALATION.doorYaw, scene: { staged: { ending: 'roomFire', seconds: TIMELINE.roomFire.back } } },
    { of: 'tvLoop', yaw: 0, scene: { staged: { ending: 'tvLoop', seconds: 2 } } },
    { of: 'tvLoop', yaw: 0, scene: { staged: { ending: 'tvLoop', seconds: 6 } } },
    { of: 'airRaid', yaw: ESCALATION.windowView.yaw, scene: { staged: { ending: 'airRaid', seconds: TIMELINE.airRaid.incoming } } },
    { of: 'airRaid', yaw: ESCALATION.windowView.yaw, scene: { staged: { ending: 'airRaid', seconds: TIMELINE.airRaid.burst + 0.2 } } },
    { of: 'sealedFace', yaw: 0, scene: { staged: { ending: 'sealedFace', seconds: TIMELINE.sealedFace.struggles[1] } } },
    { of: 'drainHair', yaw: 0, pitch: ESCALATION.hairView, scene: { staged: { ending: 'drainHair', seconds: TIMELINE.drainHair.lift } } },
    { of: 'drainHair', yaw: 0, scene: { staged: { ending: 'drainHair', seconds: TIMELINE.drainHair.face + 0.4 } } },
    { of: 'heartGrip', yaw: 0, scene: { staged: { ending: 'heartGrip', seconds: TIMELINE.heartGrip.shots[3] } } },
    { of: 'heartGrip', yaw: 0, pitch: ESCALATION.chestView, scene: { staged: { ending: 'heartGrip', seconds: TIMELINE.heartGrip.stop } } },
    { of: 'mannequins', yaw: 0, scene: { staged: { ending: 'mannequins', seconds: TIMELINE.mannequins.near[2] } } },
    { of: 'flatline', yaw: 0, scene: { staged: { ending: 'flatline', seconds: TIMELINE.flatline.front } } },
    { of: 'skyEye', yaw: ESCALATION.windowView.yaw, scene: { staged: { ending: 'skyEye', seconds: TIMELINE.skyEye.cracks[2] } } },
    { of: 'skyEye', yaw: ESCALATION.windowView.yaw, scene: { staged: { ending: 'skyEye', seconds: TIMELINE.skyEye.shatter + 0.1 } } },
    { of: 'resuscitation', yaw: 0, pitch: ESCALATION.supineView.pitch, scene: { eyeOffset: [...ESCALATION.supineAt], staged: { ending: 'resuscitation', seconds: TIMELINE.resuscitation.press } } },
    { of: 'cupboard', yaw: ESCALATION.neighborView.yaw, scene: { staged: { ending: 'cupboard', seconds: TIMELINE.cupboard.pull } } },
    { of: 'darkEyes', yaw: ESCALATION.lurkYaw[0], scene: { staged: { ending: 'darkEyes', seconds: TIMELINE.darkEyes.glance } } },
    { of: 'darkEyes', yaw: ESCALATION.loomView.yaw, pitch: ESCALATION.loomView.pitch, scene: { staged: { ending: 'darkEyes', seconds: TIMELINE.darkEyes.stare } } },
    { of: 'bearBurst', yaw: ESCALATION.doorYaw, scene: { door: -1, eyeOffset: [-0.05, 0, -0.75], staged: { ending: 'bearBurst', seconds: TIMELINE.bearBurst.burst + 1 } } },
    { of: 'abduction', yaw: 0, pitch: ESCALATION.skyward[0], scene: { fov: 1.5, staged: { ending: 'abduction', seconds: TIMELINE.abduction.tear - 0.3 } } },
    { of: 'abduction', yaw: 0, pitch: ESCALATION.skyward[1], scene: { fov: 1.5, staged: { ending: 'abduction', seconds: TIMELINE.abduction.lift } } },
    { of: 'abduction', yaw: 0, pitch: 0.24, scene: { eyeOffset: [...ESCALATION.shipAt], fov: 1.5, staged: { ending: 'abduction', seconds: TIMELINE.abduction.front } } },
    { of: 'spiritedAway', yaw: ESCALATION.behindYaw, scene: { staged: { ending: 'spiritedAway', seconds: TIMELINE.spiritedAway.turn + 1.5 } } },
    { of: 'spiritedAway', yaw: 0, scene: { staged: { ending: 'spiritedAway', seconds: TIMELINE.spiritedAway.face + 1 } } },
    { of: 'capybaraFlood', yaw: 0, scene: { staged: { ending: 'capybaraFlood', seconds: TIMELINE.capybaraFlood.near[1] + 0.3 } } },
    { of: 'capybaraFlood', yaw: ESCALATION.windowView.yaw, pitch: ESCALATION.windowView.pitch, scene: { staged: { ending: 'capybaraFlood', seconds: TIMELINE.capybaraFlood.rise } } },
    { of: 'drowned', yaw: 0, pitch: -0.46, scene: { staged: { ending: 'drowned', seconds: TIMELINE.drowned.rise } } },
    { of: 'drowned', yaw: 0, pitch: 0.36, scene: { eyeOffset: [0, 1.2, 0], staged: { ending: 'drowned', seconds: TIMELINE.drowned.close - 0.4 } } },
    { of: 'drowned', yaw: 0, scene: { submerged: 1, staged: { ending: 'drowned', seconds: TIMELINE.drowned.close + 2 } } },
  ]
  let previewing = false
  /**
   * shots を1フレームに1つずつ用意して draw に渡す。
   * 影は1フレームに1度しか描かれないため、まとめず、その間はタイトルの裏の部屋も描かない
   */
  const visitPreviews = async (shots: typeof previews, draw: () => void): Promise<void> => {
    for (const { yaw, pitch = 0, stand, scene: preview } of shots) {
      // 放送を始めた後は、眠る演出や結果の画面が止まって見えないよう、合間に部屋を1枚描く
      if (prepared) await nextFrame()
      previewing = true
      await nextFrame()
      cancel.signal.throwIfAborted()
      const { x, y } = camera.rotation
      // いまの視線には足さない。結末で上を向いたままだと、見せたい物が画面から外れて準備されない
      camera.rotation.x = VIEW.basePitch + pitch
      camera.rotation.y = yaw
      stage({ ...opening, ...preview }, 0, stand && { ...stand, yaw, pitch, distance: 0, pace: 0 })
      draw()
      camera.rotation.x = x
      camera.rotation.y = y
      if (prepared) {
        await nextFrame()
        previewing = false
      }
    }
    previewing = false
  }

  const previewed = new Set<(typeof previews)[number]>()
  /** この進行表で起こりうる怪異と結末のうち、まだ準備していないもの */
  const previewsOf = (slots: readonly Slot[]): typeof previews => {
    const ids = new Set<string>(slots.some((slot) => slot.kind === 'news' && slot.finale) ? [FINALE_OUTCOME.ending] : [])
    for (const slot of slots) {
      if (!isScripted(slot)) continue
      for (const { outcome } of slot.anomalies) {
        if (outcome.kind === 'player_erode') ids.add(outcome.haunt)
        if (outcome.kind === 'player_fatal') ids.add(outcome.ending)
      }
    }
    return previews.filter((shot) => !previewed.has(shot) && (!shot.of || ids.has(shot.of)))
  }
  /** 部屋を動かし終えたら返す。返した準備は、番組の準備と重ねて進む */
  const compileRoom = async (shots: typeof previews): Promise<Promise<void>[]> => {
    const compiling: Promise<void>[] = []
    await visitPreviews(shots, () => {
      // 怪異や結末で、後から作られる物にも仕上げを掛ける
      finishMaterials(scene, 'indoor')
      compiling.push(renderer.compileAsync(scene, camera))
    })
    return compiling
  }
  /** 画面に出さないよう、同じ形式の小さな撮影先へ描いて、残りの準備を済ませる */
  const rehearseRoom = async (shots: typeof previews): Promise<void> => {
    const offscreen = new RenderTarget(1, 1, { type: HalfFloatType, samples: renderer.samples, colorSpace: LinearSRGBColorSpace })
    await visitPreviews(shots, () => {
      renderer.setRenderTarget(offscreen)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
    })
    offscreen.dispose()
    for (const shot of shots) previewed.add(shot)
  }

  let soakedKit: SoakedKit | null = null
  const kitOfSoaked = (): SoakedKit => (soakedKit ??= createSoakedKit(program.library))
  let soakedShot = false
  /** ANM-50 が流れる日に、窓の下の道へ立つ人の列を撮っておく */
  const shootWaders = async (slots: readonly Slot[]): Promise<void> => {
    if (soakedShot || !slots.some((slot) => isScripted(slot) && slot.anomalies.some(({ outcome }) => outcome.kind === 'player_erode' && outcome.haunt === 'waders'))) return
    await shootSoaked(renderer, kitOfSoaked(), room.crowd)
    soakedShot = true
  }

  let reflected = false
  let photographed = false
  /** この進行表で見逃しうる、窓の下の道の出来事と、テレビへの映り込みを用意する */
  const prepareOutcomes = async (slots: readonly Slot[]): Promise<void> => {
    const events = new Set<YardEvent>()
    let [mirrored, looped] = [false, false]
    for (const slot of slots) {
      if (!isScripted(slot)) continue
      for (const { outcome } of slot.anomalies) {
        if (outcome.kind === 'world' && isYardEvent(outcome.omen)) events.add(outcome.omen)
        if (outcome.kind === 'player_fatal' && outcome.ending === 'tvLoop') looped = true
        if (outcome.kind !== 'player_erode') continue
        if (isYardEvent(outcome.haunt)) events.add(outcome.haunt)
        else if (outcome.haunt === 'mirrorGuest') mirrored = true
      }
    }
    await outsideStage.prepare(renderer, events)
    if (looped && !photographed) {
      photographed = true
      previewing = true
      try {
        await nextFrame()
        stage({ ...opening, signal: 'on', ambient: 2.6, lamp: 1, doorLight: 0.5 }, 0)
        await ownRoom.shoot(renderer, scene, tv.screen, program.library)
      } finally {
        previewing = false
      }
    }
    if (!mirrored || reflected) return
    reflected = true
    // 撮る間だけ部屋を整えるので、画面には描かない
    previewing = true
    try {
      await nextFrame()
      stage({ ...opening, ambient: 5, lamp: 1, doorLight: 1.6 }, 0)
      // 絵を貼る画面そのものは、写せない
      tv.object.visible = false
      await reflection.shoot(renderer, scene, program.library, kitOfSoaked())
    } finally {
      previewing = false
    }
  }

  /** 帰り道を作り、道の途中の何か所かから写して、歩いている間に止まらないようにする。 */
  const prepareWalk = async (): Promise<void> => {
    const way = createWayHome(program.library, program.reflections, kitOfSoaked, () => program.humanPhoto())
    wayHome = way
    way.resize(camera.aspect)
    await visitWay(way, way.stops, { traces: tracesOn(0, []), ambush: null })
    // 現像のシェーダーも、歩き出す前に作る。画面には、すぐ後に描く部屋が出る
    await nextFrame()
    wayView.render(way.scene, way.camera)
    renderer.render(scene, camera)
  }
  /** 道の途中の何か所かから写す */
  const visitWay = async (way: WayHome, stops: WayHome['stops'], mood: Omit<WayMood, 'struck'>): Promise<void> => {
    const standAt = ({ x, z, yaw, struck }: WayHome['stops'][number], pitch: number): void => void way.update(0, 0, { x, z, yaw, pitch, distance: 0, pace: 0 }, 0, { ...mood, struck: struck ?? null })
    const compiling: Promise<void>[] = []
    for (const stop of stops) {
      await nextFrame()
      cancel.signal.throwIfAborted()
      standAt(stop, 0)
      compiling.push(renderer.compileAsync(way.scene, way.camera))
    }
    await Promise.all(compiling)
    const offscreen = new RenderTarget(1, 1, { type: HalfFloatType, samples: renderer.samples, colorSpace: LinearSRGBColorSpace })
    for (const [i, stop] of stops.entries()) {
      await nextFrame()
      cancel.signal.throwIfAborted()
      // 手元の袋は、見下ろしたときだけ映る
      standAt(stop, i === 0 ? WALK.glance : 0)
      renderer.setRenderTarget(offscreen)
      renderer.render(way.scene, way.camera)
      renderer.setRenderTarget(null)
    }
    offscreen.dispose()
  }

  /** タイトルの裏で、一日目の放送と結末に映りうるすべての場面を準備する。 */
  const prepare = async (): Promise<void> => {
    const today = game.state.program
    const shots = previewsOf(today)
    const compiling = await compileRoom(shots)
    await Promise.all([program.build(newsOf(today)), ...compiling])
    await program.rehearse()
    await prepareWalk()
    if (PROFILING) await markLoad('帰り道')
    await shootWaders(today)
    await prepareOutcomes(today)
    if (PROFILING) await markLoad('窓の下の道と映り込み')
    await rehearseRoom(shots)
    await program.settle()
    // 最初の1枚は写し取りに時間がかかるため、放送中に止まらないよう、ここで一度済ませる
    await encyclopedia.warmUp(photographTv())
    if (PROFILING) {
      await markLoad('自室の怪異・結末 撮影')
      reportLoad()
    }
    readyProgram = today
    prepared = true
    if (import.meta.env.DEV) debugPanel = openDebugPanel()
  }

  /** 見逃した異変の跡が、次の帰り道に増えるときだけ、作って写しておく */
  const prepareTraces = async (): Promise<void> => {
    if (!wayHome) return
    const [traces, ambush] = [tracesAhead(game.state), ambushAhead(game.state)]
    const stops = await wayHome.buildTraces(traces, ambush)
    if (stops.length > 0) await visitWay(wayHome, stops, { traces, ambush })
  }

  let gathering: Promise<void> | null = null
  /** この進行表で要る、取材現場・差し込み映像・怪異・結末のうち、まだない分を作り足す。 */
  const gather = async (slots: readonly Slot[]): Promise<void> => {
    const shots = previewsOf(slots)
    const compiling = await compileRoom(shots)
    await Promise.all([program.prepareNews(newsOf(slots)), ...compiling])
    await shootWaders(slots)
    await prepareOutcomes(slots)
    await rehearseRoom(shots)
    await prepareTraces()
  }
  /** 日が替わるかやり直すと、番組が変わる。新しい番組に要る物を作り足す。次の番組が決まっていれば、眠るかやり直すのを待たずに始める。 */
  const prepareToday = (): void => {
    const today = game.state.upcoming ?? game.state.program
    if (!prepared || gathering || readyProgram === today) return
    gathering = gather(today)
      .then(() => {
        readyProgram = today
      })
      .catch(abandon)
      .finally(() => {
        gathering = null
      })
  }

  /** DEV 専用: 放送事故と音の演出を、数字のキーで試す。Shift を押しながらだと、3 と 4 は正常版になる */
  const handleTestKey = ({ code, shiftKey, repeat }: KeyboardEvent): void => {
    if (repeat) return
    if (code === 'Digit1') triggerBroadcastGlitch(shiftKey ? 0.35 : 0.9)
    if (code === 'Digit2') sound.triggerAudioDrop(1.5)
    if (code === 'Digit3') sound.triggerChime('bulletin', !shiftKey)
    if (code === 'Digit4') sound.triggerChime('testTone', !shiftKey)
    if (code === 'Digit0') LIVE_LOOK.on = !LIVE_LOOK.on
  }
  if (import.meta.env.DEV) {
    window.addEventListener('keydown', handleTestKey)
    Object.assign(window, { triggerBroadcastGlitch, triggerAudioDrop: sound.triggerAudioDrop, triggerChime: sound.triggerChime })
  }

  const timer = new Timer()
  timer.connect(document)
  let drawnAt = -Infinity
  let frames = 0
  const loop = (time: number): void => {
    if (previewing || (!prepared && time - drawnAt < RENDER.preparingInterval * 1000)) return
    drawnAt = time
    timer.update(time)
    const delta = timer.getDelta()
    const elapsed = timer.getElapsed()
    game.update(delta)
    prepareToday()
    const atmosphere = computeAtmosphere(game.state, elapsed)
    const frame = toBroadcastFrame(game, atmosphere, input.gaze())
    const { phase } = game.state
    const watching = PHONE && (phase === 'airing' || phase === 'checking' || phase === 'resolved' || phase === 'blue')
    near = MathUtils.damp(near, watching ? 1 : 0, RENDER.phoneZoomSpeed, delta)
    if (phase === 'walking') walker.update(delta, game.state.phaseSeconds)
    else if (phase === 'indoors') {
      // 弁当を置く間は、足を止める
      const { supperAt, phaseSeconds } = game.state
      if (supperAt === null || phaseSeconds - supperAt >= TIMELINE.supper.end) walker.update(delta, phaseSeconds)
      const step = Math.floor(walker.distance / WALK.stride)
      if (step > steps) sound.step('floor', walker.pace, step)
      steps = step
    } else if (phase !== 'daybreak' && phase !== 'sleeping' && phase !== 'home') walker.release()
    if (phase === 'walking' && wayHome) {
      const step = Math.floor(walker.distance / WALK.stride)
      if (step > steps) sound.step(wayHome.footing(walker), walker.pace, step)
      steps = step
      if (wayHome.isHome(walker)) game.arrive()
    }
    if (!atmosphere.outside) {
      if (atmosphere.standing) homecoming.look(camera, atmosphere, walker)
      else input.update(delta, atmosphere.view, near)
      stage(atmosphere, elapsed)
    }
    hud.update(atmosphere)
    debugPanel?.update()
    sound.update(elapsed, game.state, atmosphere, frame)
    breakUpSometimes(delta, frame)
    // 振り向くなどして TV が映らない間は、番組を撮らない
    if (!atmosphere.tvHidden && frames++ % QUALITY.shotEvery === 0 && tv.isInView(camera)) program.render(elapsed, frame)
    if (!atmosphere.outside) renderer.render(scene, camera)
    else if (wayHome && atmosphere.blackout < 1) {
      const { cues, caught } = wayHome.update(elapsed, delta, walker, atmosphere.facingDoor, atmosphere)
      for (const cue of cues) sound.trace(cue)
      if (caught) game.caught(caught)
      wayView.render(wayHome.scene, wayHome.camera)
    }
    if (!atmosphere.outside) wayView.release()
  }
  await renderer.setAnimationLoop(loop)
  const preparing = prepare()

  let measuring = false
  /** DEV 専用: 進行を止めて場面ごとの負荷を測り、表をコンソールへ出す。終わるとタイトルへ戻る。 */
  async function measure(group: BenchmarkGroup): Promise<void> {
    if (!import.meta.env.DEV || measuring) return
    measuring = true
    game.toTitle()
    try {
      const { runBenchmark } = await import('./core/benchmark.ts')
      const report = await runBenchmark(group, game.state, {
        renderer,
        setCamera(shot) {
          debug.camera = shot
        },
        draw(view, time) {
          timer.update(time)
          const elapsed = timer.getElapsed()
          const atmosphere = computeAtmosphere(view.state, elapsed)
          // 視線の追従は待たず、演出の向きへそのまま向ける
          input.reset()
          camera.rotation.y = atmosphere.view.yaw
          camera.rotation.x += atmosphere.view.pitch
          stage(atmosphere, elapsed)
          if (!atmosphere.tvHidden && tv.isInView(camera)) program.render(elapsed, toBroadcastFrame(view, atmosphere, input.gaze()))
          renderer.render(scene, camera)
        },
      })
      console.info(report)
    } finally {
      input.reset()
      await renderer.setAnimationLoop(loop)
      measuring = false
    }
  }

  const teardown = async (): Promise<void> => {
    cancel.abort()
    // 作りかけの物を残さないよう、準備が終わるか打ち切られるのを待つ。失敗は下で知らせる
    await Promise.allSettled([preparing, gathering])
    await renderer.setAnimationLoop(null)
    window.removeEventListener('resize', resize)
    window.removeEventListener('keydown', handleTestKey)
    timer.dispose()
    input.dispose()
    walker.dispose()
    wayHome?.dispose()
    wayView.dispose()
    hud.dispose()
    sound.dispose()
    debugPanel?.dispose()
    disposeSceneResources(scene)
    program.dispose()
    await renderer.dispose()
    renderer.domElement.remove()
  }
  let disposing: Promise<void> | null = null
  const dispose = (): Promise<void> => (disposing ??= teardown())
  /** 準備に失敗したら、放送を続けられない。片付けて知らせる。 */
  function abandon(error: unknown): void {
    if (cancel.signal.aborted) return
    // 片付けは準備の終わりを待つので、ここで待つと、互いに待ち合って止まる
    void dispose().then(() => showFatal(container, error))
  }
  preparing.catch(abandon)
  return dispose
}

function showFatal(container: HTMLElement, error: unknown): void {
  console.error(error)
  const message = document.createElement('p')
  message.className = 'fatal-error'
  message.textContent = '描画を初期化できませんでした。GPU ドライバーとブラウザを確認してください。'
  container.replaceChildren(message)
}

const container = document.querySelector<HTMLDivElement>('#app')
if (!container) throw new Error('#app が見つかりません')

const app = start(container).catch((error: unknown) => {
  showFatal(container, error)
  return null
})

if (import.meta.hot) {
  import.meta.hot.accept()
  import.meta.hot.dispose(async () => {
    const dispose = await app
    await dispose?.()
  })
}
