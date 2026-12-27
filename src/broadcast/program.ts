import {
  BackSide,
  BoxGeometry,
  CanvasTexture,
  Color,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  NodeMaterial,
  PMREMGenerator,
  QuadMesh,
  RenderTarget,
  Scene,
  SRGBColorSpace,
  type Texture,
  Vector2,
  type WebGPURenderer,
} from 'three/webgpu'
import {
  acesFilmicToneMapping,
  dot,
  float,
  fract,
  luminance,
  mix,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { FILTER, QUALITY } from './broadcastConfig.ts'
import { createFieldScene, type FieldScene } from './fieldScenes.ts'
import { disposeSceneResources, SurfaceLibrary } from './kit.ts'
import type { ZombieFactory } from './models/zombie.ts'
import type { SceneId } from './newsFeed.ts'
import { createStudio } from './studioScene.ts'
import { type BroadcastFrame, REGIONS, TV_CANVAS_SIZE, TvCanvas } from './tvCanvas.ts'

/** UI の文字を描き直す間隔（秒）。3D 映像は毎フレーム撮影する。 */
const UI_INTERVAL = 0.03

export interface BroadcastProgram {
  ui: TvCanvas
  /** 自室に現れる怪異が、中継と同じ質感を使うために共有する */
  library: SurfaceLibrary
  /** TV 画面に貼る完成映像。左上が原点（V が下向き）。 */
  texture: Texture
  render(elapsedSeconds: number, frame: BroadcastFrame): void
  /** GPU に積んだ描画がすべて終わるまで待つ */
  settle(): Promise<void>
  dispose(): void
}

/** 金属や濡れた面へ映り込む、面光源だけの簡単な環境。 */
function createEnvironment(renderer: WebGPURenderer, studio: boolean): Texture {
  const scene = new Scene()
  const box = new BoxGeometry(1, 1, 1)
  const add = (tint: number, intensity: number, scale: [number, number, number], position: [number, number, number]): void => {
    const mesh = new Mesh(box, new MeshBasicNodeMaterial({ color: new Color(tint).multiplyScalar(intensity), side: BackSide }))
    mesh.scale.set(...scale)
    mesh.position.set(...position)
    scene.add(mesh)
  }
  add(studio ? 0x1c2a4c : 0x141a26, studio ? 0.5 : 0.35, [20, 10, 20], [0, 2, 0])
  if (studio) {
    add(0xffffff, 9, [3, 0.2, 1.4], [-2.4, 5, 3])
    add(0xcfe0ff, 6, [2.4, 0.2, 1.2], [3, 4.6, 3])
    add(0x4f86ff, 4, [6, 1.6, 0.2], [0, 2, -6])
  } else {
    add(0xffc890, 5, [0.7, 0.3, 0.7], [-3, 5, -4])
    add(0xbcd4ff, 3, [0.7, 0.3, 0.7], [4, 5, 3])
  }
  const generator = new PMREMGenerator(renderer)
  const target = generator.fromScene(scene, 0.02)
  generator.dispose()
  disposeSceneResources(scene)
  return target.texture
}

const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()))

/**
 * 番組の送出系統。中継現場とスタジオを別々の RenderTarget へ撮影し、
 * 現像（滲み・トーン）→ UI 合成 → 画質フィルターの順に通して1枚の映像にする。
 */
export async function createBroadcastProgram(
  renderer: WebGPURenderer,
  sceneIds: readonly SceneId[],
  createZombie: ZombieFactory,
): Promise<BroadcastProgram> {
  const width = Math.round(TV_CANVAS_SIZE.width * QUALITY.resolutionScale)
  const height = Math.round(TV_CANVAS_SIZE.height * QUALITY.resolutionScale)
  const wipe = REGIONS.anchor
  const targets: RenderTarget[] = []
  const createTarget = (w: number, h: number, samples = 0): RenderTarget => {
    const target = new RenderTarget(w, h, { type: HalfFloatType, samples })
    targets.push(target)
    return target
  }
  const studioWidth = Math.round(wipe.w * QUALITY.studioScale)
  const studioHeight = Math.round(wipe.h * QUALITY.studioScale)
  const fieldShot = createTarget(width, height, QUALITY.msaa)
  const studioShot = createTarget(studioWidth, studioHeight, QUALITY.msaa)
  const fieldGraded = createTarget(width, height)
  const studioGraded = createTarget(studioWidth, studioHeight)
  const composed = createTarget(width, height)
  const output = createTarget(width, height)
  output.texture.generateMipmaps = true
  output.texture.minFilter = LinearMipmapLinearFilter
  output.texture.magFilter = LinearFilter
  output.texture.anisotropy = 8

  const library = new SurfaceLibrary()
  const fieldEnvironment = createEnvironment(renderer, false)
  const studio = createStudio(library, wipe.w / wipe.h)
  studio.scene.environment = createEnvironment(renderer, true)
  studio.scene.environmentIntensity = 0.55
  await nextFrame()
  const fields = new Map<SceneId, FieldScene>()
  for (const id of new Set(sceneIds)) {
    const field = createFieldScene(id, library, createZombie)
    field.scene.environment = fieldEnvironment
    field.scene.environmentIntensity = 0.5
    fields.set(id, field)
    // 生成中も画面が固まりきらないよう、1シーンごとに譲る
    await nextFrame()
  }

  const ui = new TvCanvas(QUALITY.resolutionScale)
  const uiTexture = new CanvasTexture(ui.canvas)
  uiTexture.colorSpace = SRGBColorSpace
  uiTexture.flipY = false

  // ---- 現像 ----
  const createGrade = (shot: RenderTarget) => {
    const exposure = uniform(1)
    const saturation = uniform(1)
    const source = texture(shot.texture)
    const haze = bloom(source, FILTER.bloomStrength, FILTER.bloomRadius, FILTER.bloomThreshold)
    const lit = acesFilmicToneMapping(source.rgb.add(haze.rgb), exposure) as Node<'vec3'>
    const material = new NodeMaterial()
    material.fragmentNode = vec4(mix(vec3(luminance(lit)), lit, saturation), 1)
    return { material, quad: new QuadMesh(material), exposure, saturation, haze }
  }
  const fieldGrade = createGrade(fieldShot)
  const studioGrade = createGrade(studioShot)
  studioGrade.exposure.value = 0.9

  // ---- UI 合成 ----
  const at = uv()
  const local = at.mul(vec2(TV_CANVAS_SIZE.width, TV_CANVAS_SIZE.height)).sub(vec2(wipe.x, wipe.y)).div(vec2(wipe.w, wipe.h))
  const inside = local.x.greaterThan(0).and(local.x.lessThan(1)).and(local.y.greaterThan(0)).and(local.y.lessThan(1))
  const picture = inside.select(texture(studioGraded.texture, local.clamp(0, 1)).rgb, texture(fieldGraded.texture).rgb)
  const overlay = texture(uiTexture)
  const composeMaterial = new NodeMaterial()
  composeMaterial.fragmentNode = vec4(mix(picture, overlay.rgb, overlay.a), 1)
  const composeQuad = new QuadMesh(composeMaterial)

  // ---- 放送画質フィルター ----
  const seed = uniform(0)
  const flicker = uniform(1)
  const centered = at.sub(0.5)
  const shift = centered.mul(FILTER.chromaShift * 2)
  const split = vec3(
    texture(composed.texture, at.sub(shift)).r,
    texture(composed.texture, at).g,
    texture(composed.texture, at.add(shift)).b,
  )
  // 走査線や粒子は、見た目の明るさに近いガンマ空間で掛ける
  let signal = split.max(0).pow(1 / 2.2)
  const pixel = at.mul(vec2(TV_CANVAS_SIZE.width, TV_CANVAS_SIZE.height)).floor()
  const noise = fract(sin(dot(pixel, vec2(12.9898, 78.233)).add(seed)).mul(43758.5453)).sub(0.5)
  const darkness = float(1).sub(luminance(signal)).pow(1.5)
  signal = signal.add(noise.mul(FILTER.grain).mul(darkness.mul(0.85).add(0.15)))
  const line = sin(at.y.mul(FILTER.scanlineCount * Math.PI * 2)).mul(0.5).add(0.5)
  signal = signal.mul(float(1).sub(line.mul(FILTER.scanlineAlpha)))
  const corner = smoothstep(0.38, 0.78, centered.mul(vec2(1.08, 0.94)).length())
  signal = signal.mul(float(1).sub(corner.mul(FILTER.vignette))).mul(flicker)
  const filterMaterial = new NodeMaterial()
  filterMaterial.fragmentNode = vec4(signal.max(0).pow(2.2), 1)
  const filterQuad = new QuadMesh(filterMaterial)

  let lastUi = -Infinity
  const windowSize = new Vector2()

  const shoot = (field: FieldScene, frame: BroadcastFrame, time: number): void => {
    // 反射と滲みはウィンドウの大きさを基準にするため、番組の解像度へ換算して負荷を一定に保つ
    const ratio = width / renderer.getDrawingBufferSize(windowSize).width
    field.setReflectionScale?.(ratio * QUALITY.reflectionScale)
    fieldGrade.haze.setResolutionScale(ratio * 0.5)
    studioGrade.haze.setResolutionScale(ratio * 0.25)
    field.update({ time, slotSeconds: frame.slotSeconds, zombie: frame.effect === 'zombie' })
    studio.update({ time, distortSeconds: frame.effect === 'distortedAnchor' ? frame.slotSeconds : null })
    fieldGrade.exposure.value = field.exposure
    fieldGrade.saturation.value = field.saturation
    renderer.setRenderTarget(fieldShot)
    renderer.render(field.scene, field.view.camera)
    renderer.setRenderTarget(studioShot)
    renderer.render(studio.scene, studio.camera)
    renderer.setRenderTarget(fieldGraded)
    fieldGrade.quad.render(renderer)
    renderer.setRenderTarget(studioGraded)
    studioGrade.quad.render(renderer)
  }

  const render = (now: number, frame: BroadcastFrame): void => {
    // 初回フレームの経過時間はわずかに負になることがある
    const elapsedSeconds = Math.max(now, 0)
    ui.frame = frame
    if (elapsedSeconds - lastUi >= UI_INTERVAL) {
      lastUi = elapsedSeconds
      ui.draw(elapsedSeconds)
      uiTexture.needsUpdate = true
    }
    // 放送中以外は UI 側が画面全体を塗るため、撮影を省く
    if (frame.signal === 'on') {
      const field = fields.get(frame.news.scene)
      if (!field) throw new Error(`準備されていない中継シーン: ${frame.news.scene}`)
      shoot(field, frame, elapsedSeconds)
    }
    seed.value = (elapsedSeconds * 61.7) % 97
    flicker.value =
      1 - FILTER.flicker * (0.5 + 0.5 * Math.sin(elapsedSeconds * 11.3) * Math.sin(elapsedSeconds * 4.7))
    renderer.setRenderTarget(composed)
    composeQuad.render(renderer)
    renderer.setRenderTarget(output)
    filterQuad.render(renderer)
    renderer.setRenderTarget(null)
  }

  // 初めて映る瞬間に止まらないよう、全シーンを一度ずつ撮影しておく
  for (const [id, field] of fields) {
    shoot(field, {
      news: { id: '', headline: '', body: '', scene: id, caption: { kind: 'live', place: '' } },
      effect: 'zombie',
      slotSeconds: 0,
      broadcastSeconds: 0,
      ticker: { items: [], alert: false },
      recovery: null,
      signal: 'on',
      debugHitRect: null,
    }, 0)
    renderer.setRenderTarget(null)
    await nextFrame()
  }

  return {
    ui,
    library,
    texture: output.texture,
    render,
    async settle() {
      // 1画素の読み戻しは、それまでの描画の完了を待つ
      await renderer.readRenderTargetPixelsAsync(output, 0, 0, 1, 1)
    },
    dispose() {
      for (const field of fields.values()) {
        field.dispose()
        disposeSceneResources(field.scene)
      }
      disposeSceneResources(studio.scene)
      for (const { material, haze } of [fieldGrade, studioGrade]) {
        haze.dispose()
        material.dispose()
      }
      composeMaterial.dispose()
      filterMaterial.dispose()
      uiTexture.dispose()
      for (const target of targets) target.dispose()
    },
  }
}
