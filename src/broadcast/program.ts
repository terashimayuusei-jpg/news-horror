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
import { COMMENTARIES } from './commentary.ts'
import { createFieldScene, type FieldScene } from './fieldScenes.ts'
import { createInsertFootage, type InsertFootage } from './insertScenes.ts'
import { CAMERA_INDEXES, type Cut, cutAt, disposeSceneResources, projectBox, smooth, SurfaceLibrary } from './kit.ts'
import { type AnchorPose, createAnchorModel } from './models/people.ts'
import type { ZombieFactory } from './models/zombie.ts'
import type { InsertId, NewsContent, SceneId } from './newsFeed.ts'
import { createCommentarySet, createStudio, type StudioShot } from './studioScene.ts'
import { createHandprint } from './textures.ts'
import { cardLevel } from './titleCards.ts'
import { type ActiveEffects, type BroadcastFrame, type CanvasPoint, type CommentaryFrame, containsPoint, type InterludeFrame, type NewsFrame, type Rect, REGIONS, REPORTER_RECT, TV_CANVAS_SIZE, TvCanvas } from './tvCanvas.ts'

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

/** スタジオの映像の明るさ。ワイプと全画面で揃える */
const STUDIO_EXPOSURE = 0.9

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
  const commentarySet = createCommentarySet(library)
  commentarySet.scene.environment = studioEnvironment.texture
  commentarySet.scene.environmentIntensity = 0.45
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
  studioGrade.exposure.value = STUDIO_EXPOSURE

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
  // スタジオを全画面で映す間は、ワイプを出さない
  const wipeShown = uniform(1)
  const picture = inside.and(wipeShown.greaterThan(0.5)).select(texture(studioGraded.texture, local.clamp(0, 1)).rgb, bloodied)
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
  let lastView = ''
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
  const cueField = (field: FieldScene, frame: NewsFrame, time: number, cut: Cut, pose: AnchorPose): FieldScene => {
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

  /** 本線の映像を撮って現像する。 */
  const shootMain = (scene: Scene, camera: PerspectiveCamera, exposure: number, saturation: number): void => {
    fieldGrade.exposure.value = exposure
    fieldGrade.saturation.value = saturation
    renderer.setRenderTarget(fieldShot)
    renderer.render(scene, camera)
    renderer.setRenderTarget(fieldGraded)
    fieldGrade.quad.render(renderer)
  }

  const bloomRatio = (): number => {
    // 反射と滲みはウィンドウの大きさを基準にするため、番組の解像度へ換算して負荷を一定に保つ
    const ratio = width / renderer.getDrawingBufferSize(windowSize).width
    fieldGrade.haze.setResolutionScale(ratio * QUALITY.bloomScale)
    studioGrade.haze.setResolutionScale(ratio * QUALITY.bloomScale * 0.5)
    return ratio
  }

  const poseStudio = ({ effects, effectSeconds, viewer }: BroadcastFrame, time: number): AnchorPose =>
    studio.update({ time, effectSeconds, effect: effects.anchor ?? null, viewer })

  /** スタジオを画面いっぱいに映す。中継とワイプは映らないため撮らない。 */
  const shootStudio = (frame: BroadcastFrame, time: number, shot: Exclude<StudioShot, 'wipe'>): void => {
    bloomRatio()
    poseStudio(frame, time)
    tearing.value = 0
    wipeShown.value = 0
    shootMain(studio.scene, studio.cameras[shot], STUDIO_EXPOSURE, 1)
  }

  /** 解説者とフリップを映す。ワイプは出さない。 */
  const shootCommentary = ({ commentary, effects, effectSeconds, slotSeconds, viewer }: CommentaryFrame, time: number): void => {
    bloomRatio()
    commentarySet.update({ time, slotSeconds, effectSeconds, effect: effects.anchor ?? null, chartEffect: effects.chart ?? null, chart: commentary.chart, viewer })
    tearing.value = 0
    wipeShown.value = 0
    shootMain(commentarySet.scene, commentarySet.camera, STUDIO_EXPOSURE, 1)
  }

  const shoot = (field: FieldScene, frame: NewsFrame, time: number, cut: Cut): void => {
    if (cut.studio) {
      shootStudio(frame, time, 'full')
      return
    }
    field.setReflectionScale?.(bloomRatio() * QUALITY.reflectionScale)
    wipeShown.value = 1
    const pose = poseStudio(frame, time)
    const { scene, view, exposure, saturation } = cut.insert === null ? cueField(field, frame, time, cut, pose) : cueInsert(frame.news, cut.insert, time, cut)
    shootMain(scene, view.camera, exposure, saturation)
    renderer.setRenderTarget(studioShot)
    renderer.render(studio.scene, studio.cameras.wipe)
    renderer.setRenderTarget(studioGraded)
    studioGrade.quad.render(renderer)
  }

  /** DEV でカメラを固定していれば、そのカメラに差し替えたカット割り。 */
  const directedCut = (newsId: string, slotSeconds: number): Cut => {
    const cut = cutAt(newsId, slotSeconds)
    const { camera } = ui.debug
    if (camera === null) return cut
    if (camera === 'studio') return { ...cut, studio: true, insert: null }
    return camera === 'insert' ? { ...cut, studio: false, insert: cut.insert ?? 0 } : { ...cut, studio: false, camera, insert: null }
  }

  // 小物の異変の画面上の範囲。手ブレやズームに合わせて、撮影のたびに求め直す
  let propRect: Rect | null = null
  let formerPropRect: Rect | null = null
  let lastCut: Cut | null = null

  const trackProp = (field: FieldScene, { effects }: NewsFrame, cut: Cut): void => {
    // 差し込み映像の間は、切り替わる直前の範囲を残す（指摘を認めるかは gameState.ts が決める）
    if (cut.studio) {
      propRect = null
      formerPropRect = null
    } else if (cut.insert === null) {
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

  /** 番組UIを描く。view は画面の構成を表し、映像とずれないよう、変わった瞬間は必ず描き直す。 */
  const drawUi = (time: number, frame: BroadcastFrame, view: string): void => {
    ui.frame = frame
    if (time - lastUi < UI_INTERVAL && view === lastView) return
    lastView = view
    lastUi = time
    ui.draw(time)
    uiTexture.needsUpdate = true
  }

  // 放送中以外と、タイトルが覆っている間は、UI 側が画面全体を塗るため撮影を省く
  const renderNews = (time: number, frame: NewsFrame): void => {
    const { news, slotSeconds } = frame
    const cut = directedCut(news.id, slotSeconds)
    ui.layout = cut.studio ? 'studio' : 'relay'
    if (import.meta.env.DEV) ui.debug.layout = cutAt(news.id, slotSeconds).studio ? 'studio' : 'relay'
    const shown: NewsFrame = cut.insert === null ? frame : { ...frame, news: { ...news, caption: { kind: 'file', place: footage.place(insertOf(news, cut.insert)) } } }
    drawUi(time, shown, `${news.id}/${ui.layout}/${cut.insert}`)
    if (frame.signal !== 'on') return
    const field = fields.get(news.scene)
    if (!field) throw new Error(`準備されていない中継シーン: ${news.scene}`)
    shoot(field, frame, time, cut)
    trackProp(field, frame, cut)
  }

  const forgetProp = (): void => {
    ui.debug.propRect = null
    propRect = null
    formerPropRect = null
  }

  const renderCommentary = (time: number, frame: CommentaryFrame): void => {
    forgetProp()
    ui.layout = 'commentary'
    ui.debug.layout = 'commentary'
    drawUi(time, frame, frame.commentary.id)
    if (frame.signal === 'on') shootCommentary(frame, time)
  }

  const renderInterlude = (time: number, frame: InterludeFrame): void => {
    ui.debug.layout = null
    forgetProp()
    drawUi(time, frame, frame.interlude.kind)
    if (frame.signal === 'on' && cardLevel(frame.interlude) < 1) shootStudio(frame, time, 'wide')
  }

  const render = (now: number, frame: BroadcastFrame): void => {
    // 初回フレームの経過時間はわずかに負になることがある
    const elapsedSeconds = Math.max(now, 0)
    if (frame.interlude) renderInterlude(elapsedSeconds, frame)
    else if (frame.commentary) renderCommentary(elapsedSeconds, frame)
    else renderNews(elapsedSeconds, frame)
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
  const plain = { effects: {}, lookalike: false, studio: false, insert: null }
  const takes = [
    ...[...framings.values()].flatMap((news) => CAMERA_INDEXES.map((camera) => ({ ...plain, news, camera }))),
    ...[...insertNews].map(([id, news]) => ({ ...plain, news, camera: CAMERA_INDEXES[0], insert: news.inserts.indexOf(id) })),
    ...items
      .filter(({ effects }) => effects.video ?? effects.anchor)
      .flatMap((item) => (item.effects.video ? CAMERA_INDEXES : [CAMERA_INDEXES[0]]).map((camera) => ({ ...plain, ...item, camera }))),
    // 冒頭のスタジオの全画面。キャスターの異変は、ここでも起きる
    ...[{ news: items[0].news, effects: {} }, ...items.filter(({ effects }) => effects.anchor)].map((item) => ({ ...plain, ...item, camera: CAMERA_INDEXES[0], studio: true })),
    ...firstLive.map(({ news }) => ({ ...plain, news, lookalike: true, camera: CAMERA_INDEXES[0] })),
  ]
  const still = {
    // 途中から現れる物体も含める
    effectSeconds: ANOMALY_TIMING.crowdTurnDelay,
    broadcastSeconds: 0,
    ticker: { items: [], alert: false },
    recovery: null,
    signal: 'on',
    interference: 0,
    interrupt: null,
    viewer: { x: 0, y: 0 },
  } as const
  for (const { news, effects, lookalike, camera, studio: lead, insert } of takes) {
    const field = fields.get(news.scene)
    if (!field) throw new Error(`準備されていない中継シーン: ${news.scene}`)
    shoot(field, { ...still, interlude: null, commentary: null, news, formerHeadline: news.headline, effects, slotSeconds: 0, page: 0, lookalike }, 0, { studio: lead, camera, seconds: 0, insert })
    renderer.setRenderTarget(null)
    await nextFrame()
  }
  shootStudio({ ...still, effects: {}, lookalike: false, interlude: { kind: 'opening', seconds: 0, upcoming: [] } }, 0, 'wide')
  renderer.setRenderTarget(null)
  await nextFrame()
  // 解説は、普段の顔と、目と口の消えた顔（別の形と材質）を撮る
  for (const effects of [{}, { anchor: 'blankCommentator' }] as const) {
    const [commentary] = COMMENTARIES
    shootCommentary({ ...still, interlude: null, commentary, formerHeadline: commentary.headline, effects, slotSeconds: 0, page: 0, lookalike: false }, 0)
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
      disposeSceneResources(commentarySet.scene)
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
