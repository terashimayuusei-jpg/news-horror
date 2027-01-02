import {
  type Camera,
  CanvasTexture,
  type DataTexture,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  NodeMaterial,
  type PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  QuadMesh,
  RenderTarget,
  Scene,
  SpotLight,
  SRGBColorSpace,
  type Texture,
  Vector2,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu'
import {
  acesFilmicToneMapping,
  dot,
  float,
  fract,
  luminance,
  mix,
  positionGeometry,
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
import { markLoad, PROFILING } from '../core/profiler.ts'
import type { OwnRoomPhoto } from '../scene/ownRoomPhoto.ts'
import { ANOMALY_TIMING, FILTER, LIVE_LOOK, ON_AIR, PROP_HIT, QUALITY, REALISM } from './broadcastConfig.ts'
import { type Breakup, breakupAt, createCameraSignal, planBreakup, throughLens } from './cameraSignal.ts'
import { COMMENTARIES } from './commentary.ts'
import { createContactShade } from './contactShade.ts'
import type { FieldScene } from './fieldKit.ts'
import { createFieldScene } from './fieldScenes.ts'
import { finishMaterials } from './finish.ts'
import { createInsertFootage, type InsertFootage } from './insertScenes.ts'
import { CAMERA_INDEXES, type CameraIndex, type Cut, disposeSceneResources, nextFrame, projectBox, SurfaceLibrary } from './kit.ts'
import { type AnchorModel, type AnchorPose, createAnchorModel } from './models/people.ts'
import type { ZombieFactory } from './models/zombie.ts'
import type { InsertId, NewsContent, SceneId } from './newsFeed.ts'
import { createCatPhoto, type HumanPhoto, stageHumanPhoto } from './petPhoto.ts'
import { PHOTO_SURFACES, releasePhotos } from './photoSurfaces.ts'
import { createReflections, type Reflections, type Surroundings } from './reflections.ts'
import { tuneSpeech } from './speech.ts'
import { type CommentarySet, createCommentarySet, createStudio, type Studio, type StudioShot } from './studioScene.ts'
import { createHandprint } from './textures.ts'
import { cardLevel } from './titleCards.ts'
import { type ActiveEffects, type BroadcastFrame, type CanvasPoint, type CommentaryFrame, containsPoint, type InterludeFrame, type NewsFrame, newsLayout, type Rect, REGIONS, REPORTER_RECT, TV_CANVAS_SIZE, TvCanvas } from './tvCanvas.ts'

/** 後ろから見た自室（ANM-43）の、画面としての明るさ */
const OWN_ROOM_GLOW = 1.25

/** UI の文字を描き直す間隔（秒）。3D 映像は毎フレーム撮影する。 */
const UI_INTERVAL = 0.03

export interface BroadcastProgram {
  ui: TvCanvas
  /** 自室に現れる怪異が、中継と同じ質感を使うために共有する */
  library: SurfaceLibrary
  /** 映り込みの環境。帰り道でも使う */
  reflections: Reflections
  /** ANM-67 の写真。放送の準備が済むまでは null */
  humanPhoto(): HTMLCanvasElement | null
  /** 中継レンズの手形。自室の TV 画面にも同じものが残る */
  handprint: Texture
  /** TV 画面に貼る完成映像。左上が原点（V が下向き）。 */
  texture: Texture
  render(elapsedSeconds: number, frame: BroadcastFrame): void
  /** 回線の乱れ（放送事故）を起こす。intensity は 0〜1。音も合わせるため、起きることの中身を返す */
  triggerBroadcastGlitch(intensity: number): Breakup
  /** TV が画面に映る幅（px）に合わせて、3D 映像の解像度を決める */
  setDisplayWidth(pixels: number): void
  /** その点に、いま異変が起きている小物が映っているか */
  isOnProp(point: CanvasPoint): boolean
  /**
   * 放送の準備。build → rehearse の順に1度ずつ呼ぶ。終わるまで、frame.signal が 'on' の映像は描けない。
   * build: 夜の中継現場とスタジオ、today のニュースの取材現場と差し込み映像を作り、映りうる全場面のシェーダーを並行して作る /
   * rehearse: 全場面を一度ずつ撮り、影などの残りの準備を済ませる
   */
  build(today: readonly NewsContent[]): Promise<void>
  rehearse(): Promise<void>
  /** 日が替わったときに、まだ作っていない取材現場と差し込み映像だけを作り足す。build と rehearse の後に呼ぶ */
  prepareNews(today: readonly NewsContent[]): Promise<void>
  /** GPU に積んだ描画がすべて終わるまで待つ */
  settle(): Promise<void>
  dispose(): void
}

/** 映り込む環境を、照明から見分けられない現場。雨の港町は、日差しのない昼の屋外。空の光が途中で変わる所と屋内には、夜の写真の光を足さない */
const SURROUNDINGS: Partial<Record<SceneId, Surroundings>> = { rainyTown: 'day', skyDeck: 'lateNight', warehouse: 'lateNight', liveHouse: 'lateNight' }

/** 雪の積もった現場 */
const SNOWY: ReadonlySet<SceneId> = new Set<SceneId>(['highland', 'snowPass', 'jizoRoad'])

/** 読み込み中に、シェーダー・影・テクスチャの準備のために写す1枚 */
interface Take {
  news: NewsContent
  effects: ActiveEffects
  lookalike: boolean
  camera: CameraIndex
  studio: boolean
}

/** 本線に写す1枚。exposure と saturation は現像に使う */
interface Shot {
  scene: Scene
  camera: PerspectiveCamera
  exposure: number
  saturation: number
  /** 番組UIの帯に隠れず、映像が見える範囲の下端（番組画面の座標） */
  bottom: number
  /** 中継と取材のカメラだけが持つ。樽型の歪みと、ピントのぼけ（0〜1） */
  distortion?: number
  defocus?: number
}

/** スタジオの映像の明るさ。ワイプと全画面で揃える */
const STUDIO_EXPOSURE = 0.9

/** 番組の準備で作る、重いシーンの一式 */
interface Sets {
  studio: Studio
  commentary: CommentarySet
  /** ANM-12 の後、どの中継にも立つ同じ顔のリポーター。1体を使い回し、撮影するシーンへ移す */
  reporter: AnchorModel
  fields: Map<SceneId, FieldScene>
  /** 撮影用の灯。普段は、夜の現場の LED（ON_AIR.led）。リポーターが立つ間は、その顔を照らす */
  crewLights: Map<SceneId, CrewLight>
  footage: InsertFootage
  /** ANM-67 の写真に写る人物の舞台。準備のときに1枚だけ撮る */
  humanPhoto: HumanPhoto
}

/**
 * リポーターの顔の中心（m、足元から）と、カメラからの距離。
 * 中継用の投光器で白く飛んだり現場の物に重なったりしないよう、カメラの直前に縮小して置く
 */
const REPORTER = { faceHeight: 1.45, distance: 0.45, light: 0.45 } as const

/** 覆いの内側の余白（番組画面の px）。映像が歪んでも、ワイプの縁に、覆いが見えないようにする */
const COVER_INSET = 8

type CrewLight = PointLight | SpotLight

/** カメラのすぐ横から照らす LED。レンズの向きへ、手ブレごと付いていく。level は明るさ */
function aimLed(light: CrewLight, camera: PerspectiveCamera, level: number): void {
  light.intensity = level
  if (!(light instanceof SpotLight)) return
  const { offset, color, angle, penumbra, decay, reach } = ON_AIR.led
  light.color.setHex(color)
  light.angle = angle
  light.penumbra = penumbra
  light.decay = decay
  light.distance = reach
  light.position.set(...offset).applyQuaternion(camera.quaternion).add(camera.position)
  light.target.position.set(0, 0, -6).applyQuaternion(camera.quaternion).add(camera.position)
}

/**
 * ワイプに隠れる所を、奥の物まで計算しないよう最初に塞ぐ、見えない覆い。
 * 路面の反射（別のカメラで撮る）には出さない
 */
function createWipeCover(isShown: (camera: Camera | null) => boolean): Mesh {
  const { x, y, w, h } = REGIONS.anchor
  const toClip = (px: number, py: number): [number, number, number] => [(px / TV_CANVAS_SIZE.width) * 2 - 1, 1 - (py / TV_CANVAS_SIZE.height) * 2, 0]
  const [left, top] = toClip(x + COVER_INSET, y + COVER_INSET)
  const [right, bottom] = toClip(x + w - COVER_INSET, y + h - COVER_INSET)
  const geometry = new PlaneGeometry(right - left, top - bottom).translate((left + right) / 2, (top + bottom) / 2, 0)
  const material = new MeshBasicNodeMaterial({ colorWrite: false, fog: false })
  const size = uniform(1).onObjectUpdate(({ camera }) => (isShown(camera) ? 1 : 0))
  material.vertexNode = vec4(positionGeometry.xy.mul(size), 0, 1)
  const cover = new Mesh(geometry, material)
  cover.renderOrder = -1
  cover.frustumCulled = false
  return cover
}

/**
 * 番組の送出系統。中継現場とスタジオを別々の RenderTarget へ撮影し、
 * 現像（滲み・トーン）→ UI 合成 → 画質フィルターの順に通して1枚の映像にする。
 */
export function createBroadcastProgram(
  renderer: WebGPURenderer,
  nightPhoto: DataTexture | null,
  items: readonly { news: NewsContent; effects: ActiveEffects }[],
  createZombie: ZombieFactory,
  ownRoom: Pick<OwnRoomPhoto, 'paint'>,
  cancel: AbortSignal,
): BroadcastProgram {
  /** 画面の更新に1度譲る。準備の途中で破棄されたら、そこで打ち切る */
  const pause = async (label: string): Promise<void> => {
    await nextFrame()
    if (PROFILING) await markLoad(label)
    cancel.throwIfAborted()
  }

  const width = Math.round(TV_CANVAS_SIZE.width * QUALITY.resolutionScale)
  const height = Math.round(TV_CANVAS_SIZE.height * QUALITY.resolutionScale)
  const wipe = REGIONS.anchor
  const targets: RenderTarget[] = []
  /** name は、DEV の計測（profiler.ts）がパスを見分けるのに使う */
  const createTarget = (w: number, h: number, samples = 0, name = ''): RenderTarget => {
    const target = new RenderTarget(w, h, { type: HalfFloatType, samples })
    target.texture.name = name
    targets.push(target)
    return target
  }
  /**
   * 映像を撮る先。自室の描画先と形式が同じだと、three の内部で描画条件を共有する。
   * 色空間も揃えておかないと、並行してシェーダーを作ったときに別物と見なされ、描くときに作り直しになる
   */
  const createShotTarget = (w: number, h: number, name: string): RenderTarget => {
    const target = createTarget(w, h, QUALITY.msaa, name)
    target.texture.colorSpace = LinearSRGBColorSpace
    return target
  }
  // 3D 映像の解像度は setDisplayWidth で決め直す
  const fieldShot = createShotTarget(width, height, '中継')
  // 奥行きを直接読むので、読み方の違う WebGL 2 と、負荷を抑えるスマートフォンでは付けない
  const contact = QUALITY.contactShade && (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? createContactShade((fieldShot.depthTexture = new DepthTexture(width, height))) : null
  const studioShot = createShotTarget(wipe.w, wipe.h, 'ワイプ')
  /** 路面の反射と同じ形式の撮影先。シェーダーを先に作るときだけ使い、何も写さない */
  const reflectionLike = createTarget(1, 1)
  const fieldGraded = createTarget(width, height)
  const studioGraded = createTarget(wipe.w, wipe.h)
  const composed = createTarget(width, height)
  const output = createTarget(width, height)
  output.texture.generateMipmaps = true
  output.texture.minFilter = LinearMipmapLinearFilter
  output.texture.magFilter = LinearFilter
  output.texture.anisotropy = QUALITY.anisotropy

  const library = new SurfaceLibrary()
  // どの日にも使うので、先に作って、元の写真を手放す
  for (const id of PHOTO_SURFACES) library.get(id)
  releasePhotos()
  const reflections = createReflections(renderer, nightPhoto)
  const handprint = createHandprint()
  /** 写真の中のテレビに、1枚前の完成映像を映し返す */
  const ownRoomView = ownRoom.paint(vec2(uv().x, uv().y.oneMinus()), (inner) => texture(output.texture, inner).rgb).mul(OWN_ROOM_GLOW)
  let sets: Sets | null = null
  /** ワイプの裏を覆って撮るカメラ。ワイプのない映像では、覆わない */
  let covered: Camera | null = null
  const createCover = (): Mesh => createWipeCover((camera) => camera === covered)

  /** 生成の済んだセット。放送中とその準備のときだけ使う */
  const onSet = (): Sets => {
    if (!sets) throw new Error('番組のセットが、まだ用意されていません')
    return sets
  }

  /** 作ったが、まだ一度も撮っていない中継現場 */
  const unshotFields = new Set<SceneId>()

  /** 中継現場。まだなければ作る。放送では先に準備してあり、ここで作るのは、確認用の操作で呼び出したときだけ。 */
  const fieldOf = (id: SceneId): FieldScene => {
    const { fields, crewLights } = onSet()
    const ready = fields.get(id)
    if (ready) return ready
    const field = createFieldScene(id, { library, createZombie, handprint, ownRoom: ownRoomView })
    const around = reflections.apply(field.scene, SURROUNDINGS[id])
    finishMaterials(field.scene, SNOWY.has(id) ? 'snow' : around === 'room' ? 'indoor' : 'outdoor')
    field.scene.add(createCover())
    fields.set(id, field)
    // 照明の数が変わらないよう、普段は明るさ 0 で置いておく
    const crewLight = ON_AIR.led.scenes[id] ? new SpotLight(0xfff0e0, 0, 1.5, 1.2, 0.5, 1.6) : new PointLight(0xfff0e0, 0, 1.5, 1.6)
    field.scene.add(crewLight)
    if (crewLight instanceof SpotLight) field.scene.add(crewLight.target)
    crewLights.set(id, crewLight)
    unshotFields.add(id)
    return field
  }

  const ui = new TvCanvas(QUALITY.resolutionScale)
  const uiTexture = new CanvasTexture(ui.canvas)
  uiTexture.colorSpace = SRGBColorSpace
  uiTexture.flipY = false

  /** ON_AIR の効果を掛けるか（LIVE_LOOK） */
  const look = uniform(1)
  // ---- 現像 ----
  const createGrade = (shot: RenderTarget, shade: Node<'float'> | null = null) => {
    const exposure = uniform(1)
    const saturation = uniform(1)
    const source = texture(shot.texture)
    const haze = bloom(source, FILTER.bloomStrength, FILTER.bloomRadius, FILTER.bloomThreshold)
    const lit = acesFilmicToneMapping((shade ? source.rgb.mul(shade) : source.rgb).add(haze.rgb), exposure) as Node<'vec3'>
    // 報道の画らしく、色を少し抜き、黒を締める。明暗の差は、見た目の明るさに近いガンマ空間で付ける
    const { black, contrast } = ON_AIR.lens
    const toned = mix(vec3(luminance(lit)), lit, saturation).max(0).pow(1 / 2.2).toVar()
    const firm = toned.sub(black).max(0).div(1 - black).min(1).toVar()
    const graded = mix(firm, firm.mul(firm).mul(float(3).sub(firm.mul(2))), contrast)
    const material = new NodeMaterial()
    material.fragmentNode = vec4(mix(toned, graded, look).pow(2.2), 1)
    return { material, quad: new QuadMesh(material), exposure, saturation, haze }
  }
  const fieldGrade = createGrade(fieldShot, contact?.level)
  const studioGrade = createGrade(studioShot)
  studioGrade.exposure.value = STUDIO_EXPOSURE * REALISM.exposure.broadcast

  // ---- UI 合成 ----
  const at = uv()
  const local = at.mul(vec2(TV_CANVAS_SIZE.width, TV_CANVAS_SIZE.height)).sub(vec2(wipe.x, wipe.y)).div(vec2(wipe.w, wipe.h))
  const inside = local.x.greaterThan(0).and(local.x.lessThan(1)).and(local.y.greaterThan(0)).and(local.y.lessThan(1))
  const signalIn = createCameraSignal(fieldGraded.texture)
  const relay = signalIn.color
  // スタジオを全画面で映す間は、ワイプを出さない
  const wipeShown = uniform(1)
  const picture = inside.and(wipeShown.greaterThan(0.5)).select(texture(studioGraded.texture, local.clamp(0, 1)).rgb, relay)
  const overlay = texture(uiTexture)
  const composeMaterial = new NodeMaterial()
  composeMaterial.fragmentNode = vec4(mix(picture, overlay.rgb, overlay.a), 1)
  const composeQuad = new QuadMesh(composeMaterial)

  // ---- 放送画質フィルター ----
  const seed = uniform(0)
  const interference = uniform(0)
  const flicker = uniform(1)
  const centered = at.sub(0.5)
  const { chroma, grain, grainFloor, grainTint, vignette } = ON_AIR.lens
  // 中央は全くずれず、端へ向かうほど急にずれる。0.5 は、中心から角までの長さの2乗
  const edge = dot(centered, centered).div(0.5)
  const shift = centered.mul(edge).mul(chroma * 2).mul(look)
  const split = vec3(
    texture(composed.texture, at.sub(shift)).r,
    texture(composed.texture, at).g,
    texture(composed.texture, at.add(shift)).b,
  )
  // 走査線や粒子は、見た目の明るさに近いガンマ空間で掛ける
  let signal = split.max(0).pow(1 / 2.2)
  const pixel = at.mul(vec2(TV_CANVAS_SIZE.width, TV_CANVAS_SIZE.height)).floor()
  const noiseOf = (phase: number) => fract(sin(dot(pixel, vec2(12.9898, 78.233)).add(seed.add(phase))).mul(43758.5453)).sub(0.5)
  const noise = noiseOf(0).toVar()
  // 感度を上げて撮った映像のノイズ。暗い所ほど強く、わずかに色が付く
  const darkness = float(1).sub(luminance(signal)).max(0).pow(2)
  const speckle = vec3(noise).add(vec3(noiseOf(3.7), 0, noiseOf(8.3)).mul(grainTint))
  signal = signal.add(speckle.mul(look.mul(grain)).mul(darkness.mul(1 - grainFloor).add(grainFloor))).add(noise.mul(interference))
  const line = sin(at.y.mul(FILTER.scanlineCount * Math.PI * 2)).mul(0.5).add(0.5)
  signal = signal.mul(float(1).sub(line.mul(FILTER.scanlineAlpha)))
  const corner = smoothstep(0.3, 0.84, centered.mul(vec2(1.08, 0.94)).length())
  signal = signal.mul(float(1).sub(corner.mul(look.mul(vignette)))).mul(flicker)
  const filterMaterial = new NodeMaterial()
  filterMaterial.fragmentNode = vec4(signal.max(0).pow(2.2), 1)
  const filterQuad = new QuadMesh(filterMaterial)

  let lastUi = -Infinity
  let lastView = ''
  const windowSize = new Vector2()

  /** 手ブレに関わらず、画面の決まった位置に上半身が映るよう立たせる。 */
  const placeReporter = (camera: PerspectiveCamera, light: CrewLight): void => {
    const { reporter } = onSet()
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
    if (!(light instanceof SpotLight)) return
    // LED の狭い光ではなく、顔の前の小さな灯にする
    light.distance = 1.5
    light.decay = 1.6
    light.angle = 1.2
    light.color.setHex(0xfff0e0)
    light.target.position.copy(reporter.object.position).add(new Vector3(0, faceHeight * scale, 0))
  }

  const insertOf = ({ inserts }: NewsContent, order: number): InsertId => inserts[order % inserts.length]

  /** 差し込み映像を写す準備をする。 */
  const cueInsert = (news: NewsContent, order: number, time: number, cut: Cut): InsertFootage => {
    const { footage } = onSet()
    footage.update(insertOf(news, order), Math.floor(order / news.inserts.length), time, cut)
    return footage
  }

  /** 中継現場を写す準備をする。 */
  const cueField = (field: FieldScene, frame: NewsFrame, time: number, cut: Cut, pose: AnchorPose): FieldScene => {
    const { reporter, crewLights } = onSet()
    field.update({ time, cut, effectSeconds: frame.effectSeconds, effect: frame.effects.video ?? null, broadcastSeconds: frame.broadcastSeconds })
    const crewLight = crewLights.get(frame.news.scene)
    if (!crewLight) throw new Error(`準備されていない中継シーン: ${frame.news.scene}`)
    const present = frame.lookalike && frame.news.caption.kind === 'live'
    reporter.object.visible = present
    aimLed(crewLight, field.view.camera, LIVE_LOOK.on ? (ON_AIR.led.scenes[frame.news.scene] ?? 0) : 0)
    if (present) {
      field.scene.add(reporter.object)
      crewLight.intensity = REPORTER.light
      placeReporter(field.view.camera, crewLight)
      // キャスターと同じ口の動きで、こちらへ話している
      reporter.setPose({ ...pose, warp: 0, soak: 0, gazeY: 0 })
    }
    return field
  }

  /** 放送に出ている映像の、レンズの歪みとピントのぼけ */
  let optics = { distortion: 0, defocus: 0 }

  /** 本線の映像を撮って現像する。 */
  const shootMain = ({ scene, camera, exposure, saturation, bottom, distortion = 0, defocus = 0 }: Shot): void => {
    fieldGrade.exposure.value = exposure * REALISM.exposure.broadcast
    fieldGrade.saturation.value = saturation * (LIVE_LOOK.on ? ON_AIR.lens.saturation : 1)
    optics = { distortion, defocus }
    fieldShot.scissor.set(0, 0, fieldShot.width, Math.ceil((bottom / TV_CANVAS_SIZE.height) * fieldShot.height))
    fieldShot.scissorTest = true
    renderer.setRenderTarget(fieldShot)
    renderer.render(scene, camera)
    fieldShot.scissorTest = false
    contact?.render(renderer, camera)
    renderer.setRenderTarget(fieldGraded)
    fieldGrade.quad.render(renderer)
  }

  /** 滲みの広がりは解像度で変わるため、3D 映像の解像度に関わらず一定に保つ */
  const fixBloom = (): void => {
    // 滲みの解像度はウィンドウの大きさを基準に決まるので、番組の解像度へ換算する
    const ratio = width / renderer.getDrawingBufferSize(windowSize).width
    fieldGrade.haze.setResolutionScale(ratio * QUALITY.bloomScale)
    studioGrade.haze.setResolutionScale(ratio * QUALITY.bloomScale * 0.5)
  }

  const poseStudio = ({ effects, effectSeconds, viewer }: BroadcastFrame, time: number): AnchorPose =>
    onSet().studio.update({ time, effectSeconds, effect: effects.anchor ?? null, viewer })

  /** スタジオを画面いっぱいに映す準備をする。中継とワイプは映らないため撮らない。 */
  const cueStudio = (frame: BroadcastFrame, time: number, shot: Exclude<StudioShot, 'wipe'>): Shot => {
    fixBloom()
    poseStudio(frame, time)
    wipeShown.value = 0
    const { studio } = onSet()
    return { scene: studio.scene, camera: studio.cameras[shot], exposure: STUDIO_EXPOSURE, saturation: 1, bottom: shot === 'full' ? REGIONS.headline.y : TV_CANVAS_SIZE.height }
  }

  /** 解説者とフリップを映す準備をする。ワイプは出さない。 */
  const cueCommentary = ({ commentary, effects, effectSeconds, slotSeconds, viewer }: CommentaryFrame, time: number): Shot => {
    fixBloom()
    const set = onSet().commentary
    set.update({ time, slotSeconds, effectSeconds, effect: effects.anchor ?? null, chartEffect: effects.chart ?? null, chart: commentary.chart, viewer })
    wipeShown.value = 0
    return { scene: set.scene, camera: set.camera, exposure: STUDIO_EXPOSURE, saturation: 1, bottom: TV_CANVAS_SIZE.height }
  }

  /** ニュースの本線を映す準備をする。posed は、中継に立つリポーターが真似るキャスターの姿勢。省くと、今の姿勢を求める。 */
  const cueNews = (field: FieldScene, frame: NewsFrame, time: number, cut: Cut, posed?: AnchorPose): Shot => {
    if (cut.studio) return cueStudio(frame, time, 'full')
    // 濡れた路面のない現場でも、滲みの解像度は必ず合わせ直す
    fixBloom()
    const reflected = fieldShot.width * QUALITY.reflectionScale
    field.setReflectionScale?.(reflected / renderer.getDrawingBufferSize(windowSize).width, Math.log2(fieldShot.width / width))
    wipeShown.value = frame.presented ? 1 : 0
    const pose = posed ?? poseStudio(frame, time)
    const { scene, view, exposure, saturation } = cut.insert === null ? cueField(field, frame, time, cut, pose) : cueInsert(frame.news, cut.insert, time, cut)
    view.setFilling(!frame.presented)
    covered = !frame.presented ? null : view.camera
    // 貼りつく神（ANM-96）は、替わった瞬間の顔が命なので、ピントを迷わせない
    const defocus = frame.effects.video === 'clingingGod' ? 0 : view.defocus
    return { scene, camera: view.camera, exposure, saturation, bottom: frame.presented ? REGIONS.headline.y : TV_CANVAS_SIZE.height, distortion: ON_AIR.lens.distortion, defocus }
  }

  /** 直前に撮ったワイプ。同じ映像が続く間は、ワイプと路面の反射を1フレームおきに、交互に撮り直す */
  let lastWipe: { view: string; pose: AnchorPose; fresh: boolean } | null = null

  const shootWipe = (): void => {
    const { studio } = onSet()
    renderer.setRenderTarget(studioShot)
    renderer.render(studio.scene, studio.cameras.wipe)
    renderer.setRenderTarget(studioGraded)
    studioGrade.quad.render(renderer)
  }

  const shootNews = (field: FieldScene, frame: NewsFrame, time: number, cut: Cut): void => {
    if (cut.studio) {
      lastWipe = null
      shootMain(cueNews(field, frame, time, cut))
      return
    }
    const view = `${frame.news.id}/${cut.insert ?? ''}/${cut.camera}/${frame.effects.video ?? ''}`
    const steady = lastWipe?.view === view ? lastWipe : null
    const held = steady?.fresh ? steady : null
    const pose = held?.pose ?? poseStudio(frame, time)
    lastWipe = { view, pose, fresh: held === null }
    field.holdReflection?.(steady !== null && held === null)
    shootMain(cueNews(field, frame, time, cut, pose))
    field.holdReflection?.(false)
    if (!held && frame.presented) shootWipe()
  }

  // 回線の乱れ。止まっている間は、直前の映像を出したままにする。画面の構成が替わったら、すぐに動き出す
  let breakup: { plan: Breakup; from: number | null } | null = null
  let lastPicture = ''
  /** picture は、いまの映像の見分け */
  const isHeld = (time: number, picture: string): boolean => {
    const same = picture === lastPicture
    lastPicture = picture
    return same && breakup !== null && breakup.from !== null && breakupAt(breakup.plan, time - breakup.from).frozen
  }

  /** DEV でカメラを固定していれば、そのカメラに差し替えたカット割り。 */
  const directedCut = ({ cut }: NewsFrame): Cut => {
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
    const { news, presented } = frame
    const cut = directedCut(frame)
    ui.layout = newsLayout(cut, presented)
    if (import.meta.env.DEV) ui.debug.layout = newsLayout(frame.cut, presented)
    const caption: NewsContent['caption'] = cut.insert === null ? (cut.camera === news.clip?.camera ? news.clip : news.caption) : { kind: 'file', place: onSet().footage.place(insertOf(news, cut.insert)) }
    const speaker = !cut.studio && cut.insert === null && cut.camera === news.speaker?.camera ? news.speaker : undefined
    drawUi(time, { ...frame, news: { ...news, caption, speaker } }, `${news.id}/${ui.layout}/${cut.insert}/${speaker?.name ?? ''}/${caption.place}`)
    if (frame.signal !== 'on') return
    const field = fieldOf(news.scene)
    if (isHeld(time, `${news.id}/${ui.layout}/${cut.insert}/${cut.camera}/${frame.effects.video ?? ''}`)) {
      // 乱れるのは中継の回線だけなので、ワイプのスタジオは動き続ける
      if (!cut.studio && presented) {
        poseStudio(frame, time)
        shootWipe()
      }
      lastWipe = null
      return
    }
    shootNews(field, frame, time, cut)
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
    if (frame.signal === 'on' && !isHeld(time, frame.commentary.id)) shootMain(cueCommentary(frame, time))
  }

  const renderInterlude = (time: number, frame: InterludeFrame): void => {
    ui.debug.layout = null
    forgetProp()
    drawUi(time, frame, frame.interlude.kind)
    if (frame.signal === 'on' && cardLevel(frame.interlude) < 1 && !isHeld(time, frame.interlude.kind)) shootMain(cueStudio(frame, time, 'wide'))
  }

  const setDisplayWidth = (pixels: number): void => {
    const scale = Math.min((pixels * QUALITY.shotDensity) / TV_CANVAS_SIZE.width, QUALITY.resolutionScale)
    for (const target of [fieldShot, fieldGraded]) target.setSize(Math.round(TV_CANVAS_SIZE.width * scale), Math.round(TV_CANVAS_SIZE.height * scale))
    // シェーダーを並行して作っている最中だと、奥行きの形式が分からなくなって失敗するため、すぐに作り直す
    renderer.initRenderTarget(fieldShot)
    contact?.setSize(fieldShot.width, fieldShot.height)
    // 大きさを変えると中身が消えるため、ワイプは次のフレームで必ず撮り直す
    lastWipe = null
    lastPicture = ''
    const wipeScale = scale * QUALITY.studioScale
    for (const target of [studioShot, studioGraded]) target.setSize(Math.round(wipe.w * wipeScale), Math.round(wipe.h * wipeScale))
    renderer.initRenderTarget(studioShot)
  }

  const render = (now: number, frame: BroadcastFrame): void => {
    // 初回フレームの経過時間はわずかに負になることがある
    const elapsedSeconds = Math.max(now, 0)
    tuneSpeech(frame.speech, elapsedSeconds)
    if (frame.interlude) renderInterlude(elapsedSeconds, frame)
    else if (frame.commentary) renderCommentary(elapsedSeconds, frame)
    else renderNews(elapsedSeconds, frame)
    if (breakup) {
      breakup.from ??= elapsedSeconds
      if (elapsedSeconds - breakup.from > breakup.plan.freeze + breakup.plan.burst * 2) breakup = null
    }
    // 崩れ方は、1秒に15回だけ替わる。毎回替わると、ただの砂嵐に見える
    signalIn.set({ ...optics, breakup: breakup?.from != null ? breakupAt(breakup.plan, elapsedSeconds - breakup.from).level : 0, seed: Math.floor(elapsedSeconds * 15) % 61 })
    look.value = LIVE_LOOK.on ? 1 : 0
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

  // 初めて映る瞬間に止まらないよう、全現場・全カメラを一度ずつ撮影しておく。差し込み映像は、その日の分だけを別に準備する。
  // 固定した影に異変の物体が焼き付かないよう、各シーンは異変のない状態から撮る
  const sceneIds = [...new Set(items.map(({ news }) => news.scene))]
  /**
   * 取材現場は、流す日にだけ作る。初めに作っておくのは、先頭のニュースの現場（スタジオの準備でも使う）と、
   * cuts のない緊急ニュースの現場（三日目は作る物が多く、間に合わなくなる）
   */
  const permanentIds = sceneIds.filter((id) => id === items[0].news.scene || items.some(({ news }) => news.scene === id && !news.cuts))
  const firstLive = sceneIds.flatMap((id) => items.find(({ news }) => news.scene === id && news.caption.kind === 'live') ?? [])
  // 現場ごとに、2カメ・3カメからも撮る
  const framings = new Map(items.map(({ news }) => [news.scene, news]))
  const plain = { effects: {}, lookalike: false, studio: false }
  const takes: readonly Take[] = [
    ...[...framings.values()].flatMap((news) => CAMERA_INDEXES.map((camera) => ({ ...plain, news, camera }))),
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
    speech: null, interrupt: null,
    blueScreen: null,
    pointed: null,
    viewer: { x: 0, y: 0 },
  } as const
  /** takes の1枚を映す準備をする。 */
  const cueTake = ({ news, effects, lookalike, camera, studio: lead }: Take): { field: FieldScene; frame: NewsFrame; cut: Cut } => {
    const cut: Cut = { studio: lead, camera, seconds: 0, insert: null }
    return {
      field: fieldOf(news.scene),
      frame: { ...still, interlude: null, commentary: null, presented: true, bulletin: null, urgent: false, news, effects, slotSeconds: 0, cut, page: 0, lookalike },
      cut,
    }
  }
  const [firstCommentary] = COMMENTARIES
  // 解説は、普段の顔と、目と口の消えた顔（別の形と材質）を撮る
  const commentaryTakes: readonly CommentaryFrame[] = [{}, { anchor: 'blankCommentator' as const }].map((effects) => ({
    ...still, interlude: null, commentary: firstCommentary, effects, slotSeconds: 0, page: 0, lookalike: false,
  }))

  /** 撮影先 target へ写すときのシェーダーを作る。写す物の一覧は、呼んだ時点の見た目で決まる。 */
  const compileShot = ({ scene, camera }: Pick<Shot, 'scene' | 'camera'>, target: RenderTarget): Promise<void> => {
    renderer.setRenderTarget(target)
    const done = renderer.compileAsync(scene, camera)
    renderer.setRenderTarget(null)
    return done
  }

  /** この現場のニュースで映りうるすべての場面（異変を含む）のシェーダーを作る。 */
  const compileScene = async (id: SceneId): Promise<void> => {
    const running: Promise<void>[] = []
    let mirrored: Shot | null = null
    for (const take of takes) {
      if (take.news.scene !== id) continue
      if (cancel.aborted) break
      const { field, frame, cut } = cueTake(take)
      const shot = cueNews(field, frame, 0, cut)
      const mirror = shot.scene === field.scene ? field.mirror : undefined
      if (mirror) {
        // 路面のシェーダーを作ると反射の撮影が走るため、反射に映る物を先に済ませる
        mirror.visible = false
        running.push(compileShot(shot, reflectionLike))
        mirrored = shot
      }
      running.push(compileShot(shot, fieldShot))
      if (mirror) mirror.visible = true
      await nextFrame()
    }
    await Promise.all(running)
    if (mirrored) await compileShot(mirrored, fieldShot)
  }

  /** シェーダーを作ったが、まだ一度も撮っていない差し込み映像 */
  const unshot = new Set<InsertId>()

  /** 差し込み映像を1枚映す準備をする。画角外の物も描かれるので、もう一方の画角の分も済む */
  const cueSet = (id: InsertId): Pick<Shot, 'scene' | 'camera'> => {
    const { footage } = onSet()
    footage.update(id, 0, 0, { studio: false, camera: CAMERA_INDEXES[0], seconds: 0, insert: 0 })
    return { scene: footage.scene, camera: footage.view.camera }
  }

  /** まだ作っていない差し込み映像を作り、シェーダーを並行して作る。 */
  const buildInserts = async (ids: readonly InsertId[]): Promise<void> => {
    const compiling: Promise<void>[] = []
    try {
      for (const id of ids) {
        if (onSet().footage.has(id)) continue
        compiling.push(compileShot(cueSet(id), fieldShot))
        unshot.add(id)
        await pause('差し込み映像 生成')
      }
    } finally {
      await Promise.all(compiling)
    }
  }

  const rehearseInserts = async (): Promise<void> => {
    for (const id of unshot) {
      rehearseShot(cueSet(id))
      unshot.delete(id)
      await pause('差し込み映像 撮影')
    }
  }

  /** まだない現場を作り、シェーダーを並行して作る。 */
  const buildFields = async (ids: readonly SceneId[]): Promise<void> => {
    // シェーダーの作成は GPU 側で進むため、次の現場を作っている間に重ねる
    const compiling: Promise<void>[] = []
    try {
      for (const id of ids) {
        if (onSet().fields.has(id)) continue
        fieldOf(id)
        await pause(`中継 ${id} 生成`)
        compiling.push(compileScene(id))
      }
    } finally {
      await Promise.all(compiling)
    }
  }

  const rehearseFields = async (): Promise<void> => {
    for (const take of takes) {
      const { news, effects, camera, studio: lead } = take
      // シェーダーは3台ぶん作ってある。異変の影は、1台で撮れば足りる
      if (!unshotFields.has(news.scene) || (effects.video && camera !== CAMERA_INDEXES[0])) continue
      const { field, frame, cut } = cueTake(take)
      rehearseShot(cueNews(field, frame, 0, cut))
      await pause(lead ? 'スタジオ 撮影' : `中継 ${news.scene} 撮影${effects.video ? '（異変）' : ''}`)
    }
    unshotFields.clear()
  }

  const prepareNews = async (today: readonly NewsContent[]): Promise<void> => {
    await Promise.all([buildInserts(today.flatMap(({ inserts }) => inserts)), buildFields(today.map(({ scene }) => scene))])
    await rehearseFields()
    await rehearseInserts()
  }

  const build = async (today: readonly NewsContent[]): Promise<void> => {
    const studio = createStudio(library, wipe.w / wipe.h)
    reflections.apply(studio.scene, 'room')
    finishMaterials(studio.scene, 'indoor')
    const reporter = createAnchorModel(library, 128)
    reporter.object.traverse((part) => {
      part.castShadow = false
    })
    await pause('スタジオ 生成')
    const commentary = createCommentarySet(library)
    reflections.apply(commentary.scene, 'room')
    finishMaterials(commentary.scene, 'indoor')
    await pause('解説 生成')
    const footage = createInsertFootage(library)
    reflections.apply(footage.scene, 'room')
    footage.scene.add(createCover())
    sets = { studio, commentary, reporter, fields: new Map(), crewLights: new Map(), footage, humanPhoto: stageHumanPhoto(renderer, library) }

    const compiling = commentaryTakes.map((frame) => compileShot(cueCommentary(frame, 0), fieldShot))
    compiling.push(onSet().humanPhoto.compile(), buildInserts(today.flatMap(({ inserts }) => inserts)))
    try {
      await buildFields([...permanentIds, ...today.map(({ scene }) => scene)])
    } finally {
      await Promise.all(compiling)
    }
    await pause('シェーダーの作成')
  }

  /** 絵は使わないため、画素の計算を省いて写す。影と反射は、いつもどおり描かれる */
  const rehearseShot = ({ scene, camera }: Pick<Shot, 'scene' | 'camera'>): void => {
    fieldShot.scissor.set(0, 0, 1, 1)
    fieldShot.scissorTest = true
    renderer.setRenderTarget(fieldShot)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    fieldShot.scissorTest = false
  }

  const rehearse = async (): Promise<void> => {
    ui.photos = { cat: createCatPhoto(), human: await onSet().humanPhoto.develop() }
    await pause('迷い猫の写真')
    // ワイプ・現像・UI 合成は、最初の1枚で済む
    const first = cueTake(takes[0])
    shootNews(first.field, first.frame, 0, first.cut)
    renderer.setRenderTarget(null)
    await pause('最初の撮影（ワイプ・現像）')
    await rehearseFields()
    rehearseShot(cueStudio({ ...still, effects: {}, lookalike: false, interlude: { kind: 'opening', seconds: 0, upcoming: [] } }, 0, 'wide'))
    await pause('スタジオ 撮影')
    for (const frame of commentaryTakes) {
      rehearseShot(cueCommentary(frame, 0))
      await pause('解説 撮影')
    }
    await rehearseInserts()
  }

  return {
    ui,
    library,
    reflections,
    humanPhoto: () => ui.photos?.human ?? null,
    handprint,
    texture: output.texture,
    build,
    rehearse,
    prepareNews,
    render,
    setDisplayWidth,
    triggerBroadcastGlitch(intensity) {
      const plan = planBreakup(intensity)
      breakup = { plan, from: null }
      return plan
    },
    isOnProp(shown) {
      // 範囲は歪む前の映像で測ってあるので、押した点のほうを直す
      const point = LIVE_LOOK.on ? throughLens(shown, optics.distortion) : shown
      if (propRect && containsPoint(propRect, point)) return true
      const justCut = lastCut !== null && lastCut.seconds < PROP_HIT.cutGraceSeconds
      return justCut && formerPropRect !== null && containsPoint(formerPropRect, point)
    },
    async settle() {
      // 1画素の読み戻しは、それまでの描画の完了を待つ
      await renderer.readRenderTargetPixelsAsync(output, 0, 0, 1, 1)
    },
    dispose() {
      if (sets) {
        for (const field of sets.fields.values()) {
          field.dispose()
          disposeSceneResources(field.scene)
        }
        for (const { scene } of [sets.footage, sets.studio, sets.commentary]) disposeSceneResources(scene)
      }
      for (const { material, haze } of [fieldGrade, studioGrade]) {
        haze.dispose()
        material.dispose()
      }
      composeMaterial.dispose()
      filterMaterial.dispose()
      uiTexture.dispose()
      handprint.dispose()
      library.dispose()
      reflections.dispose()
      contact?.dispose()
      for (const target of targets) target.dispose()
    },
  }
}
