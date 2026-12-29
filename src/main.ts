import './style.css'
import {
  ACESFilmicToneMapping,
  HalfFloatType,
  LinearSRGBColorSpace,
  PCFShadowMap,
  PerspectiveCamera,
  RenderTarget,
  Scene,
  Timer,
  WebGPURenderer,
} from 'three/webgpu'
import { ANOMALIES, effectsOf } from './anomaly/anomalies.ts'
import { type Atmosphere, computeAtmosphere, createTicker, ESCALATION, hasOmen, TIMELINE } from './anomaly/escalation.ts'
import { createSoundManager } from './audio/soundManager.ts'
import { QUALITY } from './broadcast/broadcastConfig.ts'
import { disposeSceneResources, nextFrame } from './broadcast/kit.ts'
import { createBroadcastProgram } from './broadcast/program.ts'
import { DETAIL_LAYER, loadCharacters } from './broadcast/models/characters.ts'
import { loadZombieFactory } from './broadcast/models/zombie.ts'
import type { BroadcastFrame, CanvasPoint, Signal } from './broadcast/tvCanvas.ts'
import { FINALE_TARGET } from './broadcast/interruptions.ts'
import { assertOwnPictures, LIGHT_NEWS, NEWS, type NewsContent } from './broadcast/newsFeed.ts'
import type { BenchmarkGroup, GameView } from './core/benchmark.ts'
import { createGame, GAME, isScripted, type Slot } from './core/gameState.ts'
import { createEncyclopedia, ENCYCLOPEDIA } from './core/encyclopedia.ts'
import { createInput } from './core/input.ts'
import { beginLoadProfile, markLoad, PROFILING, reportLoad } from './core/profiler.ts'
import { createHaunting } from './scene/haunting.ts'
import { createRoom } from './scene/room.ts'
import { createTv } from './scene/tv.ts'
import { createDebugPanel, createHud, type DebugPanel } from './ui/hud.ts'

const RENDER = {
  exposure: 1.1,
  fov: 40,
  /** 普段の部屋には長すぎるが、奥の壁を突き破る電車（ANM-46）が、遠くまで続いて見えるようにする（m） */
  far: 60,
  /** 放送の準備中に、タイトルの裏の部屋を描き直す間隔（秒）。短いほど滑らかで、準備は遅くなる */
  preparingInterval: 0.1,
  /** ベッド脇に座った目線 */
  eye: [0, 1.1, 0.55],
} as const

/** 番組の状態ごとに、画面が部屋を照らす強さ。 */
const SCREEN_LIGHT: Record<Signal, number> = { standby: 0.45, on: 1, ended: 0.45, lost: 0.6, off: 0, blue: 1.25 }

function toBroadcastFrame(game: GameView, { signal, interference, interrupt }: Atmosphere, viewer: CanvasPoint): BroadcastFrame {
  const { phase, phaseSeconds, slotSeconds, broadcastSeconds, damage } = game.state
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
    effectSeconds: anomaly ? slotSeconds - game.state.appearAt : 0,
    broadcastSeconds,
    ticker: createTicker(damage),
    recovery: phase === 'resolved' ? Math.min(phaseSeconds / GAME.resolvedSeconds, 1) : null,
    signal,
    interference,
    interrupt,
    lookalike: hasOmen(damage, 'double'),
    viewer,
  }
  if (!isScripted(slot)) return { ...base, interlude: { kind: slot.kind, seconds: slotSeconds, upcoming: slot.upcoming } }
  const page = game.page()
  const script = { ...base, interlude: null, formerHeadline: slot.content.headline, slotSeconds, page }
  const shown = {
    ...anomaly?.patch,
    body: slot.content.body.map((sentence, i) => (i === page ? (anomaly?.sentence ?? sentence) : sentence)),
  }
  if (slot.kind === 'commentary') return { ...script, commentary: { ...slot.content, ...shown } }
  const urgent = slot.finale === true
  const news = { ...slot.content, ...shown }
  const relay = { ...script, commentary: null, presented: slot.presented, bulletin: game.bulletin(), urgent, news, pageSeconds: slot.pageSeconds }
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
  return () => message.remove()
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
  renderer.toneMappingExposure = RENDER.exposure
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  container.append(renderer.domElement)

  const scene = new Scene()
  const camera = new PerspectiveCamera(RENDER.fov, 1, 0.05, RENDER.far)
  camera.position.set(...RENDER.eye)
  camera.layers.enable(DETAIL_LAYER)
  const room = createRoom(scene)
  const hideLoading = showLoading(container)
  if (PROFILING) await markLoad('自室 生成')
  const [createZombie] = await Promise.all([loadZombieFactory(), loadCharacters()])
  if (PROFILING) await markLoad('人物の .glb')
  const cancel = new AbortController()
  const program = createBroadcastProgram(
    renderer,
    [
      ...[...NEWS, ...LIGHT_NEWS].map((news) => ({ news, effects: {} })),
      ...ANOMALIES.flatMap((anomaly) => {
        const news = NEWS.find(anomaly.fits)
        return news ? [{ news, effects: effectsOf(anomaly) }] : []
      }),
    ],
    createZombie,
    cancel.signal,
  )
  const tv = createTv(scene, program.texture, program.handprint, room.surfaces)
  const haunting = createHaunting(scene, program.library, createZombie, room.surfaces, tv.screen, program.texture)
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

  const encyclopedia = createEncyclopedia()
  const game = createGame({
    isReady,
    onEvent(event) {
      if (event === 'reset') input.reset()
      sound.play(event, game.state)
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
  const hud = createHud(game, isReady, encyclopedia)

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
      if (click.source === 'bed') game.sleep()
      game.report(click.region, click.point, click.point !== null && program.isOnProp(click.point))
      if (import.meta.env.DEV) {
        debug.lastPoint = click.point
        debugPanel?.show(click)
      }
    },
  })

  const resize = (): void => {
    const { innerWidth: width, innerHeight: height } = window
    if (width === 0 || height === 0) return
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY.roomPixelRatio))
    renderer.setSize(width, height)
    program.setDisplayWidth(tv.widthOnView(camera, renderer.domElement.height))
  }
  resize()
  window.addEventListener('resize', resize)

  const stage = (atmosphere: Atmosphere, elapsedSeconds: number): void => {
    room.update(atmosphere)
    tv.object.visible = atmosphere.crash === null
    tv.update(elapsedSeconds, SCREEN_LIGHT[atmosphere.signal], atmosphere.handprints, atmosphere.wreck)
    const [x, y, z] = atmosphere.eyeOffset
    camera.position.set(RENDER.eye[0] + x, RENDER.eye[1] + y, RENDER.eye[2] + z)
    camera.rotation.z = atmosphere.roll
    const fov = RENDER.fov * atmosphere.fov
    if (camera.fov !== fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    haunting.update(atmosphere, elapsedSeconds, camera)
  }

  // タイトルに映る部屋だけを、先に描けるようにする
  const opening = computeAtmosphere(game.state, 0)
  stage(opening, 0)
  await renderer.compileAsync(scene, camera)
  program.render(0, toBroadcastFrame(game, opening, input.gaze()))
  renderer.render(scene, camera)
  await program.settle()
  hideLoading()
  if (PROFILING) await markLoad('タイトルの表示')

  // 怪異が現れる瞬間に止まらないよう、玄関側と TV 側を一度ずつ描いておく
  const previews: { yaw: number; pitch?: number; scene: Partial<Atmosphere> }[] = [
    { yaw: ESCALATION.doorYaw, scene: { door: 1, intruder: 0.5 } },
    { yaw: 0, scene: { shadow: 0.5, stain: 1, leak: 1 } },
    { yaw: 0, scene: { wreck: TIMELINE.poltergeist.slam } },
    { yaw: ESCALATION.pillowView.yaw, pitch: ESCALATION.pillowView.pitch, scene: { cabbage: TIMELINE.cabbage.away } },
    { yaw: ESCALATION.shelfView.yaw, pitch: ESCALATION.shelfView.pitch, scene: { shelfFace: TIMELINE.shelfFace.away } },
    { yaw: ESCALATION.climbView.yaw, pitch: ESCALATION.climbView.pitch[1], scene: { footprints: 60 } },
    { yaw: 0, scene: { breakIn: TIMELINE.windowIntruder.aware } },
    { yaw: ESCALATION.windowView.yaw, scene: { peeper: TIMELINE.windowPeeper.press } },
    { yaw: ESCALATION.windowView.yaw, scene: { paleFace: TIMELINE.windowFace.cracks[2] } },
    { yaw: ESCALATION.windowView.yaw, scene: { paleFace: TIMELINE.windowFace.shatter } },
    { yaw: 0, scene: { staged: { ending: 'wallEyes', seconds: TIMELINE.wallEyes.stare } } },
    { yaw: ESCALATION.behindYaw, pitch: 0.27, scene: { door: 1, staged: { ending: 'signWorker', seconds: TIMELINE.signWorker.swing } } },
    { yaw: 0, scene: { staged: { ending: 'lastTrain', seconds: TIMELINE.lastTrain.cracks[2] } } },
    { yaw: 0, scene: { crash: 0.2, staged: { ending: 'lastTrain', seconds: TIMELINE.lastTrain.crash + 0.2 } } },
    { yaw: 0, scene: { staged: { ending: 'ceilingShade', seconds: TIMELINE.ceilingShade.near[2] } } },
    { yaw: ESCALATION.doorYaw, scene: { staged: { ending: 'roomFire', seconds: TIMELINE.roomFire.back } } },
    { yaw: ESCALATION.windowView.yaw, scene: { staged: { ending: 'airRaid', seconds: TIMELINE.airRaid.incoming } } },
    { yaw: ESCALATION.windowView.yaw, scene: { staged: { ending: 'airRaid', seconds: TIMELINE.airRaid.burst + 0.2 } } },
    { yaw: 0, scene: { staged: { ending: 'sealedFace', seconds: TIMELINE.sealedFace.struggles[1] } } },
    { yaw: 0, pitch: ESCALATION.hairView, scene: { staged: { ending: 'drainHair', seconds: TIMELINE.drainHair.lift } } },
  ]
  let previewing = false
  /**
   * previews を1フレームに1つずつ用意して draw に渡す。
   * 影は1フレームに1度しか描かれないため、まとめず、その間はタイトルの裏の部屋も描かない
   */
  const visitPreviews = async (draw: () => void): Promise<void> => {
    previewing = true
    for (const { yaw, pitch = 0, scene: preview } of previews) {
      await nextFrame()
      cancel.signal.throwIfAborted()
      const { x, y } = camera.rotation
      camera.rotation.x = x + pitch
      camera.rotation.y = yaw
      stage({ ...opening, ...preview }, 0)
      draw()
      camera.rotation.x = x
      camera.rotation.y = y
    }
    previewing = false
  }

  /** タイトルの裏で、放送と結末に映りうるすべての場面を準備する。 */
  const prepare = async (): Promise<void> => {
    const compiling: Promise<void>[] = []
    await visitPreviews(() => compiling.push(renderer.compileAsync(scene, camera)))
    const today = game.state.program
    await Promise.all([program.build(newsOf(today)), ...compiling])
    await program.rehearse()
    // 画面に出さないよう、同じ形式の小さな撮影先へ描く
    const offscreen = new RenderTarget(1, 1, { type: HalfFloatType, samples: renderer.samples, colorSpace: LinearSRGBColorSpace })
    await visitPreviews(() => {
      renderer.setRenderTarget(offscreen)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
    })
    offscreen.dispose()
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

  let gathering: Promise<void> | null = null
  /** 日が替わるかやり直すと、番組が変わる。新しい番組の取材現場と差し込み映像を作り足す。 */
  const prepareToday = (): void => {
    const today = game.state.program
    if (!prepared || gathering || readyProgram === today) return
    gathering = program
      .prepareNews(newsOf(today))
      .then(() => {
        readyProgram = today
      })
      .catch(abandon)
      .finally(() => {
        gathering = null
      })
  }

  const timer = new Timer()
  timer.connect(document)
  let drawnAt = -Infinity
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
    input.update(delta, atmosphere.view)
    stage(atmosphere, elapsed)
    hud.update(atmosphere)
    debugPanel?.update()
    sound.update(elapsed, game.state, atmosphere, frame)
    // 振り向くなどして TV が映らない間は、番組を撮らない
    if (!atmosphere.tvHidden && tv.isInView(camera)) program.render(elapsed, frame)
    renderer.render(scene, camera)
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
    timer.dispose()
    input.dispose()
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
