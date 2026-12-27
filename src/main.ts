import './style.css'
import {
  ACESFilmicToneMapping,
  Light,
  type Material,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  Timer,
  WebGPURenderer,
} from 'three/webgpu'
import { type Atmosphere, computeAtmosphere, createTicker, ESCALATION, TIMELINE } from './anomaly/escalation.ts'
import { createSoundManager } from './audio/soundManager.ts'
import { createBroadcastProgram } from './broadcast/program.ts'
import { loadZombieFactory } from './broadcast/models/zombie.ts'
import type { BroadcastFrame, Signal } from './broadcast/tvCanvas.ts'
import { ALL_NEWS, createGame, GAME, type Game } from './core/gameState.ts'
import { createInput } from './core/input.ts'
import { createHaunting } from './scene/haunting.ts'
import { createRoom } from './scene/room.ts'
import { createTv } from './scene/tv.ts'
import { createDebugPanel, createHud } from './ui/hud.ts'

const RENDER = {
  maxPixelRatio: 2,
  exposure: 1.1,
  fov: 40,
  /** ベッド脇に座った目線 */
  eye: [0, 1.1, 0.55],
} as const

/** 番組の状態ごとに、画面が部屋を照らす強さ。 */
const SCREEN_LIGHT: Record<Signal, number> = { standby: 0.45, on: 1, ended: 0.45, lost: 0.6, off: 0 }

function disposeScene(scene: Scene): void {
  const materials = new Set<Material>()
  scene.traverse((object) => {
    if (object instanceof Mesh) {
      object.geometry.dispose()
      for (const material of [object.material].flat()) materials.add(material)
    } else if (object instanceof Light) {
      object.dispose()
    }
  })
  for (const material of materials) material.dispose()
}

function toBroadcastFrame(game: Game, { signal }: Atmosphere): BroadcastFrame {
  const { phase, phaseSeconds, slotSeconds, broadcastSeconds, damage } = game.state
  const item = game.current()
  const anomaly = item.kind === 'anomaly' ? item : null
  return {
    news: item,
    effect: phase === 'resolved' ? null : (anomaly?.effect ?? null),
    slotSeconds,
    broadcastSeconds,
    ticker: createTicker(damage),
    recovery: phase === 'resolved' ? Math.min(phaseSeconds / GAME.resolvedSeconds, 1) : null,
    signal,
    debugHitRect: anomaly?.extraHitRect ?? null,
  }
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
  const renderer = new WebGPURenderer({ antialias: true })
  await renderer.init()
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = RENDER.exposure
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  container.append(renderer.domElement)

  const scene = new Scene()
  const camera = new PerspectiveCamera(RENDER.fov, 1, 0.05, 20)
  camera.position.set(...RENDER.eye)
  const room = createRoom(scene)
  const hideLoading = showLoading(container)
  const createZombie = await loadZombieFactory()
  const program = await createBroadcastProgram(
    renderer,
    ALL_NEWS.map((news) => news.scene),
    createZombie,
  )
  const tv = createTv(scene, program.texture)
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
    ? createDebugPanel(game, () => {
        debug.showRegions = !debug.showRegions
      })
    : null

  const input = createInput({
    canvas: renderer.domElement,
    camera,
    scene,
    tv,
    bed: room.bed,
    onClick(click) {
      if (click.source === 'bed') game.sleep()
      game.report(click.region, click.point)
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, RENDER.maxPixelRatio))
    renderer.setSize(width, height)
  }
  resize()
  window.addEventListener('resize', resize)

  const stage = (atmosphere: Atmosphere, elapsedSeconds: number): void => {
    room.update(atmosphere)
    tv.update(elapsedSeconds, SCREEN_LIGHT[atmosphere.signal])
    const [x, y, z] = atmosphere.eyeOffset
    camera.position.set(RENDER.eye[0] + x, RENDER.eye[1] + y, RENDER.eye[2] + z)
    haunting.update(atmosphere, elapsedSeconds, camera)
  }

  // 初回の描画準備で止まる時間を、番組の経過時間に含めない。
  // 怪異が現れる瞬間にも止まらないよう、玄関側と TV 側を一度ずつ描いておく
  const opening = computeAtmosphere(game.state, 0)
  program.render(0, toBroadcastFrame(game, opening))
  const previews = [
    { yaw: ESCALATION.doorYaw, scene: { door: 1, intruder: 0.5 } },
    { yaw: 0, scene: { shadow: 0.5, stain: 1 } },
    { yaw: 0, scene: { breakIn: TIMELINE.windowIntruder.aware } },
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
    const frame = toBroadcastFrame(game, atmosphere)
    input.update(delta, atmosphere.view)
    stage(atmosphere, elapsed)
    hud.update(atmosphere)
    debugPanel?.update()
    sound.update(elapsed, game.state, atmosphere, frame.effect === 'distortedAudio')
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
    disposeScene(scene)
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
