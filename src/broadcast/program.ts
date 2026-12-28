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
  type PerspectiveCamera,
  PMREMGenerator,
  PointLight,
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
import { ANOMALY_TIMING, FILTER, PROP_HIT, QUALITY } from './broadcastConfig.ts'
import { createFieldScene, type FieldScene } from './fieldScenes.ts'
import { createInsertFootage, type InsertFootage } from './insertScenes.ts'
import { CAMERA_INDEXES, type Cut, cutAt, disposeSceneResources, projectBox, smooth, SurfaceLibrary } from './kit.ts'
import { type AnchorPose, createAnchorModel } from './models/people.ts'
import type { ZombieFactory } from './models/zombie.ts'
import type { InsertId, NewsContent, SceneId } from './newsFeed.ts'
import { createStudio } from './studioScene.ts'
import { createHandprint } from './textures.ts'
import { type ActiveEffects, type BroadcastFrame, type CanvasPoint, containsPoint, type Rect, REGIONS, REPORTER_RECT, TV_CANVAS_SIZE, TvCanvas } from './tvCanvas.ts'

/** UI の文字を描き直す間隔（秒）。3D 映像は毎フレーム撮影する。 */
const UI_INTERVAL = 0.03

export interface BroadcastProgram {
  ui: TvCanvas
  /** 自室に現れる怪異が、中継と同じ質感を使うために共有する */
  library: SurfaceLibrary
  /** 中継レンズの手形。自室の TV 画面にも同じものが残る */
  handprint: Texture
  /** TV 画面に貼る完成映像。左上が原点（V が下向き）。 */
  texture: Texture
  render(elapsedSeconds: number, frame: BroadcastFrame): void
  /** その点に、いま異変が起きている小物が映っているか */
  isOnProp(point: CanvasPoint): boolean
  /** GPU に積んだ描画がすべて終わるまで待つ */
  settle(): Promise<void>
  dispose(): void
}

/** 金属や濡れた面へ映り込む、面光源だけの簡単な環境。呼び出し側が RenderTarget ごと解放する。 */
function createEnvironment(renderer: WebGPURenderer, studio: boolean): RenderTarget {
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
  return target
}

const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()))

/**
 * リポーターの顔の中心（m、足元から）と、カメラからの距離。
 * 中継用の投光器で白く飛んだり現場の物に重なったりしないよう、カメラの直前に縮小して置く
 */
const REPORTER = { faceHeight: 1.45, distance: 0.45, light: 0.45 } as const

/** ANM-04 の赤い横ノイズの強さ。手形が付いた瞬間に跳ね上がり、弱く残る。 */
function handprintNoise(seconds: number): number {
  return ANOMALY_TIMING.handprintAt.reduce(
    (sum, at) => (seconds < at ? sum : Math.max(sum, 0.14 + 0.86 * (1 - smooth(at + 0.2, at + 1.3, seconds)))),
    0,
  )
}

/**
 * 番組の送出系統。中継現場とスタジオを別々の RenderTarget へ撮影し、
 * 現像（滲み・トーン）→ UI 合成 → 画質フィルターの順に通して1枚の映像にする。
 */
export async function createBroadcastProgram(
  renderer: WebGPURenderer,
  items: readonly { news: NewsContent; effects: ActiveEffects }[],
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
  output.texture.anisotropy = QUALITY.anisotropy

  const library = new SurfaceLibrary()
  const fieldEnvironment = createEnvironment(renderer, false)
  const studioEnvironment = createEnvironment(renderer, true)
  targets.push(fieldEnvironment, studioEnvironment)
  const studio = createStudio(library, wipe.w / wipe.h)
  studio.scene.environment = studioEnvironment.texture
  studio.scene.environmentIntensity = 0.55
  await nextFrame()
  const fields = new Map<SceneId, FieldScene>()
  const handprint = createHandprint()
  // ANM-12 の後、どの中継にも立つ同じ顔のリポーター。1体を使い回し、撮影するシーンへ移す
  const reporter = createAnchorModel(library, 128)
  reporter.object.traverse((part) => {
    part.castShadow = false
  })
  const crewLights = new Map<SceneId, PointLight>()
  for (const id of new Set(items.map(({ news }) => news.scene))) {
    const field = createFieldScene(id, { library, createZombie, handprint })
    field.scene.environment = fieldEnvironment.texture
    field.scene.environmentIntensity = 0.5
    fields.set(id, field)
    // 照明の数が変わらないよう、普段は明るさ 0 で置いておく
    const crewLight = new PointLight(0xfff0e0, 0, 1.5, 1.6)
    field.scene.add(crewLight)
    crewLights.set(id, crewLight)
    // 生成中も画面が固まりきらないよう、1シーンごとに譲る
    await nextFrame()
  }

  const footage = createInsertFootage(library, new Set(items.flatMap(({ news }) => news.inserts)))
  footage.scene.environment = fieldEnvironment.texture
  footage.scene.environmentIntensity = 0.5
  await nextFrame()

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
  // 中継映像だけを、横帯ごとに赤くずらす
  const tearing = uniform(0)
  const tearSeed = uniform(0)
  const band = fract(sin(at.y.mul(150).floor().mul(12.9898).add(tearSeed)).mul(43758.5453))
  const tear = smoothstep(0.8, 1, band).mul(tearing)
  const relay = texture(fieldGraded.texture, vec2(at.x.add(tear.mul(FILTER.tearShift)).min(1), at.y)).rgb
  const bloodied = relay.mul(vec3(1, float(1).sub(tear.mul(0.7)), float(1).sub(tear.mul(0.7)))).add(vec3(FILTER.tearRed, 0.01, 0.015).mul(tear).mul(luminance(relay).mul(1.4).add(0.3)))
  const picture = inside.select(texture(studioGraded.texture, local.clamp(0, 1)).rgb, bloodied)
  const overlay = texture(uiTexture)
  const composeMaterial = new NodeMaterial()
  composeMaterial.fragmentNode = vec4(mix(picture, overlay.rgb, overlay.a), 1)
  const composeQuad = new QuadMesh(composeMaterial)

  // ---- 放送画質フィルター ----
  const seed = uniform(0)
  const interference = uniform(0)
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
  signal = signal.add(noise.mul(FILTER.grain).mul(darkness.mul(0.85).add(0.15))).add(noise.mul(interference))
  const line = sin(at.y.mul(FILTER.scanlineCount * Math.PI * 2)).mul(0.5).add(0.5)
  signal = signal.mul(float(1).sub(line.mul(FILTER.scanlineAlpha)))
  const corner = smoothstep(0.38, 0.78, centered.mul(vec2(1.08, 0.94)).length())
  signal = signal.mul(float(1).sub(corner.mul(FILTER.vignette))).mul(flicker)
  const filterMaterial = new NodeMaterial()
  filterMaterial.fragmentNode = vec4(signal.max(0).pow(2.2), 1)
  const filterQuad = new QuadMesh(filterMaterial)

  let lastUi = -Infinity
  let lastInsert: number | null = null
  const windowSize = new Vector2()

  /** 手ブレに関わらず、画面の決まった位置に上半身が映るよう立たせる。 */
  const placeReporter = (camera: PerspectiveCamera, light: PointLight): void => {
    const { faceHeight, distance } = REPORTER
    const metersPerPixel = (Math.tan((camera.fov * Math.PI) / 360) * 2 * distance) / TV_CANVAS_SIZE.height
    // 画角で大きさが変わらないよう、体のほうを縮尺で合わせる
    const scale = metersPerPixel / 0.00295
    const { x, y, w } = REPORTER_RECT
    const [axisX, axisY] = [TV_CANVAS_SIZE.width / 2 - (camera.view?.offsetX ?? 0), TV_CANVAS_SIZE.height / 2 - (camera.view?.offsetY ?? 0)]
    reporter.object.scale.setScalar(scale)
    reporter.object.position
      .set((x + w / 2 - axisX) * metersPerPixel, (axisY - (y + 62)) * metersPerPixel - faceHeight * scale, -distance)
      .applyQuaternion(camera.quaternion)
      .add(camera.position)
    reporter.object.quaternion.copy(camera.quaternion)
    light.position.set(-0.03, 0.075, -0.135).applyQuaternion(camera.quaternion).add(camera.position)
  }

  const insertOf = ({ inserts }: NewsContent, order: number): InsertId => inserts[order % inserts.length]

  /** 差し込み映像を写す準備をする。 */
  const cueInsert = (news: NewsContent, order: number, time: number, cut: Cut): InsertFootage => {
    footage.update(insertOf(news, order), Math.floor(order / news.inserts.length), time, cut)
    tearing.value = 0
    return footage
  }

  /** 中継現場を写す準備をする。 */
  const cueField = (field: FieldScene, frame: BroadcastFrame, time: number, cut: Cut, pose: AnchorPose): FieldScene => {
    field.update({ time, cut, effectSeconds: frame.effectSeconds, shot: frame.news.shot ?? null, effect: frame.effects.video ?? null, broadcastSeconds: frame.broadcastSeconds })
    tearing.value = frame.effects.video === 'handprints' ? handprintNoise(frame.effectSeconds) : 0
    tearSeed.value = Math.floor(time * 13) % 89
    const crewLight = crewLights.get(frame.news.scene)
    if (!crewLight) throw new Error(`準備されていない中継シーン: ${frame.news.scene}`)
    const present = frame.lookalike && frame.news.caption.kind === 'live'
    reporter.object.visible = present
    crewLight.intensity = present ? REPORTER.light : 0
    if (present) {
      field.scene.add(reporter.object)
      placeReporter(field.view.camera, crewLight)
      // キャスターと同じ口の動きで、こちらへ話している
      reporter.setPose({ ...pose, warp: 0, soak: 0, gazeY: 0 })
    }
    return field
  }

  const shoot = (field: FieldScene, frame: BroadcastFrame, time: number, cut: Cut): void => {
    // 反射と滲みはウィンドウの大きさを基準にするため、番組の解像度へ換算して負荷を一定に保つ
    const ratio = width / renderer.getDrawingBufferSize(windowSize).width
    field.setReflectionScale?.(ratio * QUALITY.reflectionScale)
    fieldGrade.haze.setResolutionScale(ratio * QUALITY.bloomScale)
    studioGrade.haze.setResolutionScale(ratio * QUALITY.bloomScale * 0.5)
    const pose = studio.update({ time, effectSeconds: frame.effectSeconds, effect: frame.effects.anchor ?? null, viewer: frame.viewer })
    const { scene, view, exposure, saturation } = cut.insert === null ? cueField(field, frame, time, cut, pose) : cueInsert(frame.news, cut.insert, time, cut)
    fieldGrade.exposure.value = exposure
    fieldGrade.saturation.value = saturation
    renderer.setRenderTarget(fieldShot)
    renderer.render(scene, view.camera)
    renderer.setRenderTarget(studioShot)
    renderer.render(studio.scene, studio.camera)
    renderer.setRenderTarget(fieldGraded)
    fieldGrade.quad.render(renderer)
    renderer.setRenderTarget(studioGraded)
    studioGrade.quad.render(renderer)
  }

  /** DEV でカメラを固定していれば、そのカメラに差し替えたカット割り。 */
  const directedCut = (newsId: string, slotSeconds: number): Cut => {
    const cut = cutAt(newsId, slotSeconds)
    const { camera } = ui.debug
    if (camera === null) return cut
    return camera === 'insert' ? { ...cut, insert: cut.insert ?? 0 } : { ...cut, camera, insert: null }
  }

  // 小物の異変の画面上の範囲。手ブレやズームに合わせて、撮影のたびに求め直す
  let propRect: Rect | null = null
  let formerPropRect: Rect | null = null
  let lastCut: Cut | null = null

  const trackProp = (field: FieldScene, { effects }: BroadcastFrame, cut: Cut): void => {
    // 差し込み映像の間は、切り替わる直前の範囲を残す（指摘を認めるかは gameState.ts が決める）
    if (cut.insert === null) {
      const box = effects.video && field.props?.[effects.video]
      if (lastCut?.camera !== cut.camera) formerPropRect = propRect
      if (!box || lastCut?.insert !== null) formerPropRect = null
      const rect = box ? projectBox(field.view.camera, box) : null
      const { padding } = PROP_HIT
      propRect = rect && { x: rect.x - padding, y: rect.y - padding, w: rect.w + padding * 2, h: rect.h + padding * 2 }
    }
    lastCut = cut
    ui.debug.propRect = propRect
  }

  const render = (now: number, frame: BroadcastFrame): void => {
    // 初回フレームの経過時間はわずかに負になることがある
    const elapsedSeconds = Math.max(now, 0)
    const { news } = frame
    const cut = directedCut(news.id, frame.slotSeconds)
    ui.frame = cut.insert === null ? frame : { ...frame, news: { ...news, caption: { kind: 'file', place: footage.place(insertOf(news, cut.insert)) } } }
    // 映像と左上の表示がずれないよう、切り替わった瞬間は必ず描き直す
    if (elapsedSeconds - lastUi >= UI_INTERVAL || cut.insert !== lastInsert) {
      lastInsert = cut.insert
      lastUi = elapsedSeconds
      ui.draw(elapsedSeconds)
      uiTexture.needsUpdate = true
    }
    // 放送中以外は UI 側が画面全体を塗るため、撮影を省く
    if (frame.signal === 'on') {
      const field = fields.get(news.scene)
      if (!field) throw new Error(`準備されていない中継シーン: ${news.scene}`)
      shoot(field, frame, elapsedSeconds, cut)
      trackProp(field, frame, cut)
    }
    interference.value = frame.interference * FILTER.interferenceGrain
    seed.value = (elapsedSeconds * 61.7) % 97
    flicker.value =
      1 - FILTER.flicker * (0.5 + 0.5 * Math.sin(elapsedSeconds * 11.3) * Math.sin(elapsedSeconds * 4.7))
    renderer.setRenderTarget(composed)
    composeQuad.render(renderer)
    renderer.setRenderTarget(output)
    filterQuad.render(renderer)
    renderer.setRenderTarget(null)
  }

  // 初めて映る瞬間に止まらないよう、全構図・全カメラ・差し込み映像を一度ずつ撮影しておく。
  // 固定した影に異変の物体が焼き付かないよう、各シーンは異変のない状態から撮る
  const firstLive = [...fields.keys()].flatMap((id) => items.find(({ news }) => news.scene === id && news.caption.kind === 'live') ?? [])
  // 構図（現場と shot の組）ごとに、2カメ・3カメからも撮る
  const framings = new Map(items.map(({ news }) => [`${news.scene}/${news.shot ?? ''}`, news]))
  const insertNews = new Map(items.flatMap(({ news }) => news.inserts.map((id) => [id, news] as const)))
  const takes = [
    ...[...framings.values()].flatMap((news) => CAMERA_INDEXES.map((camera) => ({ news, effects: {}, lookalike: false, camera, insert: null }))),
    ...[...insertNews].map(([id, news]) => ({ news, effects: {}, lookalike: false, camera: CAMERA_INDEXES[0], insert: news.inserts.indexOf(id) })),
    ...items
      .filter(({ effects }) => effects.video ?? effects.anchor)
      .flatMap((item) => (item.effects.video ? CAMERA_INDEXES : [CAMERA_INDEXES[0]]).map((camera) => ({ ...item, lookalike: false, camera, insert: null }))),
    ...firstLive.map(({ news }) => ({ news, effects: {}, lookalike: true, camera: CAMERA_INDEXES[0], insert: null })),
  ]
  for (const { news, effects, lookalike, camera, insert } of takes) {
    const field = fields.get(news.scene)
    if (!field) throw new Error(`準備されていない中継シーン: ${news.scene}`)
    shoot(field, {
      news,
      formerHeadline: news.headline,
      effects,
      // 途中から現れる物体も含める
      slotSeconds: 0,
      page: 0,
      effectSeconds: ANOMALY_TIMING.crowdTurnDelay,
      broadcastSeconds: 0,
      ticker: { items: [], alert: false },
      recovery: null,
      signal: 'on',
      interference: 0,
      interrupt: null,
      lookalike,
      viewer: { x: 0, y: 0 },
    }, 0, { camera, seconds: 0, insert })
    renderer.setRenderTarget(null)
    await nextFrame()
  }

  return {
    ui,
    library,
    handprint,
    texture: output.texture,
    render,
    isOnProp(point) {
      if (propRect && containsPoint(propRect, point)) return true
      const justCut = lastCut !== null && lastCut.seconds < PROP_HIT.cutGraceSeconds
      return justCut && formerPropRect !== null && containsPoint(formerPropRect, point)
    },
    async settle() {
      // 1画素の読み戻しは、それまでの描画の完了を待つ
      await renderer.readRenderTargetPixelsAsync(output, 0, 0, 1, 1)
    },
    dispose() {
      for (const field of fields.values()) {
        field.dispose()
        disposeSceneResources(field.scene)
      }
      disposeSceneResources(footage.scene)
      disposeSceneResources(studio.scene)
      for (const { material, haze } of [fieldGrade, studioGrade]) {
        haze.dispose()
        material.dispose()
      }
      composeMaterial.dispose()
      filterMaterial.dispose()
      uiTexture.dispose()
      handprint.dispose()
      library.dispose()
      for (const target of targets) target.dispose()
    },
  }
}
