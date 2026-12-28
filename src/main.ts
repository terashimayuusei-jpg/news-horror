import './style.css'
import {
  ACESFilmicToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  Timer,
  WebGPURenderer,
} from 'three/webgpu'
import { ANOMALIES, effectsOf } from './anomaly/anomalies.ts'
import { type Atmosphere, computeAtmosphere, createTicker, ESCALATION, hasOmen, TIMELINE } from './anomaly/escalation.ts'
import { createSoundManager } from './audio/soundManager.ts'
import { QUALITY } from './broadcast/broadcastConfig.ts'
import { disposeSceneResources } from './broadcast/kit.ts'
import { createBroadcastProgram } from './broadcast/program.ts'
import { loadCharacters } from './broadcast/models/characters.ts'
import { loadZombieFactory } from './broadcast/models/zombie.ts'
import type { BroadcastFrame, CanvasPoint, Signal } from './broadcast/tvCanvas.ts'
import { NEWS } from './broadcast/newsFeed.ts'
import { createGame, GAME, type Game, isScripted } from './core/gameState.ts'
import { createInput } from './core/input.ts'
import { createHaunting } from './scene/haunting.ts'
import { createRoom } from './scene/room.ts'
import { createTv } from './scene/tv.ts'
import { createDebugPanel, createHud } from './ui/hud.ts'

const RENDER = {
  exposure: 1.1,
  fov: 40,
  /** 普段の部屋には長すぎるが、奥の壁を突き破る電車（ANM-46）が、遠くまで続いて見えるようにする（m） */
  far: 60,
  /** ベッド脇に座った目線 */
  eye: [0, 1.1, 0.55],
} as const

/** 番組の状態ごとに、画面が部屋を照らす強さ。 */
const SCREEN_LIGHT: Record<Signal, number> = { standby: 0.45, on: 1, ended: 0.45, lost: 0.6, off: 0 }

function toBroadcastFrame(game: Game, { signal, interference, interrupt }: Atmosphere, viewer: CanvasPoint): BroadcastFrame {
  const { phase, phaseSeconds, slotSeconds, broadcastSeconds, damage } = game.state
  const slot = game.current()
  // 指摘されると外れ、ニュース本来の内容に戻る
  const anomaly = game.activeAnomaly()
  const effects = effectsOf(anomaly)
  // 放置の結果が始まったら、音声の異変は自室の音に譲る
  if (phase === 'missed' || phase === 'dying') delete effects.audio
  const base = {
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
  return slot.kind === 'commentary'
    ? { ...script, commentary: { ...slot.content, ...shown } }
    : { ...script, commentary: null, news: { ...slot.content, ...shown } }
}

/** 番組映像の生成には数秒かかるため、その間だけ表示する。 */
function showLoading(container: HTMLElement): () => void {
  const message = document.createElement('p')
  message.className = 'loading'
  message.textContent = '受信中……'
  container.append(message)
  return () => message.remove()
}

async function start(container: HTMLElement): Promise<() => Promise<void>> {
  const renderer = new WebGPURenderer({ antialias: QUALITY.roomAntialias })
  await renderer.init()
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = RENDER.exposure
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  container.append(renderer.domElement)

  const scene = new Scene()
  const camera = new PerspectiveCamera(RENDER.fov, 1, 0.05, RENDER.far)
  camera.position.set(...RENDER.eye)
  const room = createRoom(scene)
  const hideLoading = showLoading(container)
  const [createZombie] = await Promise.all([loadZombieFactory(), loadCharacters()])
  const program = await createBroadcastProgram(
    renderer,
    [
      ...NEWS.map((news) => ({ news, effects: {} })),
      ...ANOMALIES.flatMap((anomaly) => {
        const news = NEWS.find(anomaly.fits)
        return news ? [{ news, effects: effectsOf(anomaly) }] : []
      }),
    ],
    createZombie,
  )
  const tv = createTv(scene, program.texture, program.handprint)
  const haunting = createHaunting(scene, program.library, createZombie)
  const sound = createSoundManager()

  const game = createGame({
    onEvent(event) {
      if (event === 'reset') input.reset()
      sound.play(event, game.state)
    },
    log(message) {
      if (import.meta.env.DEV) console.info(`[news] ${message}`)
    },
  })
  const hud = createHud(game)

  const { debug } = program.ui
  const debugPanel = import.meta.env.DEV
    ? createDebugPanel(
        game,
        () => {
          debug.showRegions = !debug.showRegions
        },
        (camera) => {
          debug.camera = camera
        },
      )
    : null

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
  }
  resize()
  window.addEventListener('resize', resize)

  const stage = (atmosphere: Atmosphere, elapsedSeconds: number): void => {
    room.update(atmosphere)
    tv.object.visible = atmosphere.crash === null
    tv.update(elapsedSeconds, SCREEN_LIGHT[atmosphere.signal], atmosphere.handprints)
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

  // 初回の描画準備で止まる時間を、番組の経過時間に含めない。
  // 怪異が現れる瞬間にも止まらないよう、玄関側と TV 側を一度ずつ描いておく
  const opening = computeAtmosphere(game.state, 0)
  program.render(0, toBroadcastFrame(game, opening, input.gaze()))
  const previews: { yaw: number; scene: Partial<Atmosphere> }[] = [
    { yaw: ESCALATION.doorYaw, scene: { door: 1, intruder: 0.5 } },
    { yaw: 0, scene: { shadow: 0.5, stain: 1, leak: 1 } },
    { yaw: 0, scene: { breakIn: TIMELINE.windowIntruder.aware } },
    { yaw: ESCALATION.windowView.yaw, scene: { peeper: TIMELINE.windowPeeper.press } },
    { yaw: ESCALATION.windowView.yaw, scene: { paleFace: TIMELINE.windowFace.shatter } },
    { yaw: 0, scene: { staged: { ending: 'wallEyes', seconds: TIMELINE.wallEyes.stare } } },
    { yaw: ESCALATION.behindYaw, scene: { door: 1, staged: { ending: 'signWorker', seconds: TIMELINE.signWorker.swing } } },
    { yaw: 0, scene: { staged: { ending: 'lastTrain', seconds: TIMELINE.lastTrain.cracks[2] } } },
    { yaw: 0, scene: { crash: 0.2, staged: { ending: 'lastTrain', seconds: TIMELINE.lastTrain.crash + 0.2 } } },
    { yaw: 0, scene: { staged: { ending: 'ceilingShade', seconds: TIMELINE.ceilingShade.near[2] } } },
    { yaw: ESCALATION.doorYaw, scene: { staged: { ending: 'roomFire', seconds: TIMELINE.roomFire.back } } },
    { yaw: 0, scene: { staged: { ending: 'sealedFace', seconds: TIMELINE.sealedFace.struggles[1] } } },
  ]
  for (const { yaw, scene: preview } of previews) {
    camera.rotation.y = yaw
    stage({ ...opening, ...preview }, 0)
    renderer.render(scene, camera)
  }
  input.reset()
  stage(opening, 0)
  renderer.render(scene, camera)
  await program.settle()
  hideLoading()

  const timer = new Timer()
  timer.connect(document)
  await renderer.setAnimationLoop((time) => {
    timer.update(time)
    const delta = timer.getDelta()
    const elapsed = timer.getElapsed()
    game.update(delta)
    const atmosphere = computeAtmosphere(game.state, elapsed)
    const frame = toBroadcastFrame(game, atmosphere, input.gaze())
    input.update(delta, atmosphere.view)
    stage(atmosphere, elapsed)
    hud.update(atmosphere)
    debugPanel?.update()
    sound.update(elapsed, game.state, atmosphere, frame)
    program.render(elapsed, frame)
    renderer.render(scene, camera)
  })

  return async () => {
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
}

const container = document.querySelector<HTMLDivElement>('#app')
if (!container) throw new Error('#app が見つかりません')

const app = start(container).catch((error: unknown) => {
  console.error(error)
  const message = document.createElement('p')
  message.className = 'fatal-error'
  message.textContent = '描画を初期化できませんでした。GPU ドライバーとブラウザを確認してください。'
  container.replaceChildren(message)
  return null
})

if (import.meta.hot) {
  import.meta.hot.accept()
  import.meta.hot.dispose(async () => {
    const dispose = await app
    await dispose?.()
  })
}
