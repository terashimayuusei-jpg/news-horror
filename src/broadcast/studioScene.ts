import {
  CanvasTexture,
  CapsuleGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  LatheGeometry,
  MeshBasicNodeMaterial,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three/webgpu'
import { ANCHOR_MOTION, ANOMALY_TIMING, COMMENTATOR_MOTION, ON_AIR, QUALITY } from './broadcastConfig.ts'
import { type Chart, CHART_SIZE, drawChart } from './commentary.ts'
import { addMesh, clamp01, createSpot, freezeShadows, glow, mergeStatic, smooth, type SurfaceLibrary, type Vec3, worldBox } from './kit.ts'
import { type CommentatorModel, createLoadedCommentator, DETAIL_LAYER } from './models/characters.ts'
import { type AnchorModel, type AnchorPose, createAnchorModel, createFacelessFigure } from './models/people.ts'
import { createDrips } from './models/phenomena.ts'
import { brush, createBookbinder } from './models/props.ts'
import { createRelief, roundedBox, sheet as bend, turned } from '../scene/shapes.ts'
import { createPicture, createRandom } from './textures.ts'
import { speechLevel } from './speech.ts'
import { type CanvasPoint, TV_CANVAS_SIZE, type TvEffect } from './tvCanvas.ts'

export interface StudioState {
  time: number
  /** 枠が始まってからの秒数 */
  effectSeconds: number
  effect: TvEffect | null
  /** 視聴者の視線の向き（-1〜1、右と上が正） */
  viewer: CanvasPoint
}

/** wipe: 中継の右に出すワイプ / full: 枠の冒頭の全画面 / wide: 番組の始まりと終わりの全景 */
export type StudioShot = 'wipe' | 'full' | 'wide'

export interface Studio {
  scene: Scene
  cameras: Readonly<Record<StudioShot, PerspectiveCamera>>
  /** 撮影したキャスターの姿勢を返す（同じ顔のリポーターが真似るため） */
  update(state: StudioState): AnchorPose
}

/** 2人並ぶときの、中央からのずれ（m） */
const TWIN_OFFSET = 0.31
/** 人影が最初に立つ、壁際の位置（肩に手を置く位置からのずれ） */
const GHOST_FAR = [0.12, 0, -1.15] as const

/** 大型モニターに映す、都心の夜景。遠いビルほど淡く霞む。 */
function paintSkyline(): Texture {
  return createPicture(1536, 768, 71, (ctx, w, h, random) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#050f2a')
    sky.addColorStop(0.45, '#12336c')
    sky.addColorStop(0.72, '#3a5f94')
    sky.addColorStop(1, '#1a3258')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)
    // 遠景・中景・近景の順に、窓の並びを揃えたビルを重ねる
    const layers = [
      { count: 46, low: 0.2, high: 0.44, wide: [26, 52], tone: [34, 62, 108], pitch: 6, lit: 0.34, glow: 0.4 },
      { count: 30, low: 0.2, high: 0.6, wide: [44, 84], tone: [17, 36, 72], pitch: 8, lit: 0.42, glow: 0.62 },
      { count: 17, low: 0.12, high: 0.42, wide: [84, 150], tone: [7, 17, 38], pitch: 11, lit: 0.4, glow: 0.85 },
    ] as const
    for (const { count, low, high, wide, tone, pitch, lit, glow: strength } of layers) {
      for (let i = 0; i < count; i++) {
        const bw = wide[0] + random() * (wide[1] - wide[0])
        const bh = h * (low + random() ** 1.6 * (high - low))
        const x = ((i + random() * 0.8) / count) * (w + 60) - 60
        const top = h - bh
        const side = ctx.createLinearGradient(x, 0, x + bw, 0)
        side.addColorStop(0, `rgb(${tone.map((v) => Math.round(v * 1.25)).join()})`)
        side.addColorStop(0.7, `rgb(${tone.join()})`)
        side.addColorStop(1, `rgb(${tone.map((v) => Math.round(v * 0.6)).join()})`)
        ctx.fillStyle = side
        ctx.fillRect(x, top, bw, bh)
        // 屋上の段と、航空障害灯
        ctx.fillRect(x + bw * 0.25, top - 9, bw * 0.4, 9)
        if (random() < 0.3) {
          ctx.fillRect(x + bw * 0.44, top - 34, 2, 28)
          ctx.fillStyle = 'rgba(255, 78, 60, 0.9)'
          ctx.fillRect(x + bw * 0.44 - 1, top - 37, 4, 4)
        }
        // 階ごとに灯り方が揃う（残業の階は横に続く）
        const warm = random() < 0.6
        for (let y = top + pitch; y < h; y += pitch * 1.5) {
          const floor = random() < 0.16 ? 0.95 : lit * random()
          for (let k = x + pitch * 0.6; k < x + bw - pitch * 0.7; k += pitch) {
            if (random() > floor) continue
            ctx.fillStyle = `rgba(${warm ? '255, 212, 148' : '196, 222, 255'}, ${strength * (0.45 + random() * 0.55)})`
            ctx.fillRect(k, y, pitch * 0.62, pitch * 0.66)
          }
        }
      }
      // 層のあいだに溜まる、街明かりの霞
      const haze = ctx.createLinearGradient(0, h * 0.5, 0, h)
      haze.addColorStop(0, 'rgba(70, 112, 172, 0)')
      haze.addColorStop(1, 'rgba(110, 138, 176, 0.3)')
      ctx.fillStyle = haze
      ctx.fillRect(0, 0, w, h)
    }
    // 背景のピントが外れた見え方
    ctx.filter = 'blur(2px)'
    ctx.drawImage(ctx.canvas, 0, 0)
    ctx.filter = 'none'
    for (let i = 0; i < 44; i++) {
      const [x, y, r] = [random() * w, h * (0.78 + random() * 0.2), 7 + random() * 15]
      const tint = random() < 0.7 ? '255, 206, 142' : random() < 0.5 ? '255, 122, 96' : '190, 222, 255'
      const g = ctx.createRadialGradient(x, y, r * 0.6, x, y, r)
      g.addColorStop(0, `rgba(${tint}, 0.2)`)
      g.addColorStop(0.85, `rgba(${tint}, 0.23)`)
      g.addColorStop(1, `rgba(${tint}, 0)`)
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    // 4×2面を並べたモニターの継ぎ目
    ctx.fillStyle = 'rgba(2, 5, 12, 0.75)'
    for (const x of [1, 2, 3]) ctx.fillRect((w * x) / 4 - 1, 0, 2, h)
    ctx.fillRect(0, h / 2 - 1, w, 2)
  })
}

/** 机の寸法（m）。中心から見て、左右に 0.85rad ずつ広がる扇形。中心は、キャスターの後ろの z */
const DESK = { z: -0.72, half: 0.85, top: 0.7825 } as const

/** 扇形の机。艶を抑えた天板・光る縁・金属の帯・裏から光るパネル。 */
function createDesk(): Group {
  const desk = new Group()
  const satin = brush(0.5, 0.1)
  const alloy = brush(0.42, 0.55)
  const { half, top } = DESK
  /** 半径 r の弧から、キャスターの背中側の直線までを切り出した板 */
  const slab = (r: number, thick: number): ExtrudeGeometry => {
    const points = Array.from({ length: 49 }, (_, i) => {
      const a = (i / 48 - 0.5) * 2 * half * (1 - 0.02 / r)
      return new Vector2(Math.sin(a) * r, -Math.cos(a) * r)
    })
    points.push(new Vector2(0.4, -0.36), new Vector2(-0.4, -0.36))
    const bevel = Math.min(0.008, thick / 3)
    return new ExtrudeGeometry(new Shape(points), { depth: thick - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 1 })
  }
  const lay = (geometry: ExtrudeGeometry, y: number): ExtrudeGeometry => geometry.rotateX(-Math.PI / 2).translate(0, y, 0) as ExtrudeGeometry
  /** 断面（半径, 高さ）を、机の弧に沿って回した面 */
  const band = (profile: readonly (readonly [number, number])[], from = -half, length = half * 2, segments = 72): LatheGeometry =>
    new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), segments, from, length)

  // 天板: 紺の板に、縁から8cm内側へ細い金属を埋める
  satin(desk, lay(slab(1.49, 0.034), top - 0.026), 0x222d47)
  alloy(desk, band([[1.415, top + 0.0006], [1.409, top + 0.0006]]), 0x9fabc0)
  // 天板の下の、奥まった隙間が青く光る
  const edge = glow(0x3f86ff, 3.4)
  addMesh(desk, band([[1.478, 0.718], [1.478, 0.744]]), edge).castShadow = false
  alloy(desk, band([[1.43, 0.612], [1.468, 0.612], [1.476, 0.62], [1.476, 0.71], [1.468, 0.718], [1.4, 0.718]]), 0x8d98ac)
  // 裏から照らすパネル。上ほど明るい磨りガラスを、縦の枠で区切る
  const frosted = createPicture(256, 256, 73, (ctx, w, h) => {
    const light = ctx.createLinearGradient(0, 0, 0, h)
    light.addColorStop(0, '#5c8ad8')
    light.addColorStop(0.2, '#2c589f')
    light.addColorStop(0.7, '#132c5e')
    light.addColorStop(1, '#0a1836')
    ctx.fillStyle = light
    ctx.fillRect(0, 0, w, h)
    const across = ctx.createLinearGradient(0, 0, w, 0)
    across.addColorStop(0, 'rgba(2, 8, 24, 0.55)')
    across.addColorStop(0.16, 'rgba(2, 8, 24, 0)')
    across.addColorStop(0.84, 'rgba(2, 8, 24, 0)')
    across.addColorStop(1, 'rgba(2, 8, 24, 0.55)')
    ctx.fillStyle = across
    ctx.fillRect(0, 0, w, h)
  })
  const lit = glow(0xffffff, 0.42, frosted)
  lit.roughness = 0.6
  const count = 9
  for (let i = 0; i < count; i++) {
    const [from, length] = [-half + (i / count) * half * 2, (half * 2) / count]
    addMesh(desk, band([[1.335, 0.1], [1.425, 0.604]], from + 0.012, length - 0.024, 8), lit)
    // 枠: 少し前へ出た縦の材
    if (i > 0) {
      const post = alloy(desk, worldBox(0.022, 0.53, 0.03), 0x7f8ba0, [Math.sin(from) * 1.383, 0.355, Math.cos(from) * 1.383])
      post.rotation.set(0.177, from, 0, 'YXZ')
    }
  }
  satin(desk, band([[1.33, 0.606], [1.44, 0.606]]), 0x0b1122)
  alloy(desk, band([[1.28, 0.106], [1.34, 0.106], [1.348, 0.098], [1.344, 0.066], [1.3, 0.062]]), 0x7f8ba0)
  satin(desk, band([[1.27, 0], [1.27, 0.07]]), 0x070b16)
  // 両端をふさぐ袖板
  for (const s of [-1, 1]) {
    const [inner, outer] = [new Vector3(s * 0.4, 0, 0.36), new Vector3(s * Math.sin(half) * 1.46, 0, Math.cos(half) * 1.46)]
    const panel = satin(desk, roundedBox([inner.distanceTo(outer), 0.735, 0.035], 0.006), 0x1a2439)
    panel.position.copy(inner).lerp(outer, 0.5).setY(0.37)
    panel.rotation.y = Math.atan2(-(outer.z - inner.z), outer.x - inner.x)
  }
  desk.position.z = DESK.z
  return desk
}

/** 番組セット。背面の大型モニター・発光パネル・机。 */
function createSet(library: SurfaceLibrary): Group {
  const set = new Group()
  // 全画面のカメラから見て、右端のパネルが主光源の照り返しで白く飛ばないよう、鏡面反射を弱める
  const ribbed = new MeshPhysicalNodeMaterial({ ...library.get('paintedMetal'), color: 0x34508f, metalness: 0.25, specularIntensity: 0.15 })
  const satin = brush(0.6, 0.1)
  const alloy = brush(0.45, 0.5)
  const black = brush(0.5)

  // 手前の机を先に作る。先に描かれ、裏に隠れる壁の陰影を計算せずに済む
  set.add(createDesk())

  // 湾曲した背面壁。丸みのある縦のひだを並べたパネルのあいだに、奥まった灯が入る。
  // ひだは3面だけで作り、丸みは法線で見せる（細かく割ると、全景で重い）
  const count = 13
  for (let i = 0; i < count; i++) {
    const a = ((i - (count - 1) / 2) / count) * 1.9
    const wall = new Group()
    for (let k = 0; k < 5; k++) addMesh(wall, new CylinderGeometry(0.058, 0.058, 3.3, 3, 1, true, -Math.PI / 2, Math.PI).scale(1, 1, 0.6), ribbed, [(k - 2) * 0.116, 1.77, 0.01])
    alloy(wall, roundedBox([0.585, 0.022, 0.05], 0.004), 0x5a6884, [0, 0.128, 0.03])
    satin(wall, worldBox(0.585, 0.115, 0.03), 0x0e1629, [0, 0.0575, 0.022])
    wall.position.set(Math.sin(a) * 4.2, 0, 1.6 - Math.cos(a) * 4.2)
    wall.rotation.y = -a
    set.add(wall)
    const seam = a + 0.073
    const lamp = new Group()
    addMesh(lamp, worldBox(0.035, 3.4, 0.03), glow(i % 3 === 0 ? 0xffffff : 0x4f8cff, 1.4), [0, 1.7, 0]).castShadow = false
    // 灯の両脇を挟む、金属の溝
    for (const s of [-1, 1]) alloy(lamp, worldBox(0.007, 3.4, 0.055), 0x3c4860, [s * 0.0215, 1.7, 0.002])
    lamp.position.set(Math.sin(seam) * 4.12, 0, 1.6 - Math.cos(seam) * 4.12)
    lamp.rotation.y = -seam
    set.add(lamp)
  }

  // 夜景を映す大型モニター。細い縁と、壁から浮かせる台
  black(set, roundedBox([3.5, 1.86, 0.075], 0.014), 0x0a0e18, [-0.35, 1.72, -1.9625])
  for (const s of [-1, 1]) {
    alloy(set, worldBox(3.5, 0.007, 0.01), 0x46536c, [-0.35, 1.72 + s * 0.9265, -1.928])
    alloy(set, worldBox(0.007, 1.86, 0.01), 0x46536c, [-0.35 + s * 1.7465, 1.72, -1.928])
  }
  const video = glow(0xffffff, 0.6, paintSkyline())
  video.roughness = 0.7
  addMesh(set, new PlaneGeometry(3.42, 1.78), video, [-0.35, 1.72, -1.9245]).renderOrder = -1

  // 原稿・マイク
  const script = createPicture(256, 360, 72, (ctx, w, h, random) => {
    ctx.fillStyle = '#a9a8a2'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#2a2a2c'
    for (let x = 226; x > 24; x -= 20) ctx.fillRect(x, 26, 6, 120 + random() * 190)
  })
  const paper = new MeshStandardNodeMaterial({ map: script, roughness: 0.9, side: DoubleSide })
  for (let i = 0; i < 3; i++) {
    addMesh(set, new PlaneGeometry(0.21, 0.297), paper, [0.01 * i, 0.785 + i * 0.0015, 0.37], [-Math.PI / 2, 0, 0.05 - i * 0.045])
  }
  for (const x of [-0.3, 0.3]) {
    black(set, new CylinderGeometry(0.045, 0.05, 0.02, 28), 0x101113, [x, 0.793, 0.43])
    black(set, new CylinderGeometry(0.005, 0.005, 0.2, 10), 0x101113, [x, 0.89, 0.43])
    black(set, new CylinderGeometry(0.011, 0.011, 0.05, 14), 0x101113, [x, 0.99, 0.42], [-0.4, 0, 0])
  }

  // 艶のある床と、机を載せる丸い台。台の縁に細い灯が回る
  const floor = library.material('paintedMetal', 0x1a2338, 0.3)
  addMesh(set, worldBox(12, 0.1, 12, 2.5), floor, [0, -0.11, 0])
  const riser = new Group()
  satin(riser, turned([[2.02, -0.06], [2.05, -0.055], [2.05, -0.012], [2.04, -0.002], [2.03, 0], [0, 0]], 96), (x, _, z) => new Color(Math.hypot(x, z) > 1.94 ? 0x35435f : 0x18213a))
  addMesh(riser, turned([[2.052, -0.045], [2.052, -0.03]], 96), glow(0x3f86ff, 1.6)).castShadow = false
  riser.position.z = DESK.z + 0.1
  set.add(riser)
  return set
}

/** 全景でだけ見える、両脇の壁。ワイプと全画面には映らない位置に置く。天井と吊り照明は、どのカメラにも映らないので作らない。 */
function createSurroundings(library: SurfaceLibrary): Group {
  const group = new Group()
  const dark = library.material('paintedMetal', 0x0d1426, 0.4)
  const alloy = brush(0.45, 0.5)
  for (const side of [-1, 1]) {
    addMesh(group, worldBox(0.12, 4.2, 6, 2.5), dark, [side * 4.6, 2, 0.6])
    // 縦のひだのある吸音の壁
    const wing = new Group()
    for (let i = 0; i < 10; i++) addMesh(wing, new CylinderGeometry(0.08, 0.08, 4.2, 3, 1, true, -Math.PI / 2, Math.PI).scale(1, 1, 0.6), dark, [(i - 4.5) * 0.16, 0, 0.06])
    wing.position.set(side * 3.95, 2, -1.3)
    wing.rotation.y = side * -0.75
    group.add(wing)
    // 壁際で縦に光る柱。金属の枠に収める
    addMesh(group, worldBox(0.07, 3, 0.07), glow(0x4f8cff, 1.6), [side * 3.45, 1.6, -0.72]).castShadow = false
    for (const s of [-1, 1]) alloy(group, worldBox(0.02, 3.04, 0.1), 0x3c4860, [side * 3.45 + s * 0.047, 1.6, -0.72])
    for (const y of [0.05, 3.13]) alloy(group, roundedBox([0.15, 0.1, 0.13], 0.011), 0x3c4860, [side * 3.45, y, -0.72])
  }
  return group
}

/** 話し手の瞬きと口の動き。どちらも 0〜1。 */
function createSpeechMotion(): (time: number) => { blink: number; mouth: number } {
  let nextBlink: number = ANCHOR_MOTION.blinkMinInterval
  let mouth = 0
  let previous = 0
  return (time) => {
    const delta = Math.min(Math.max(time - previous, 0), 0.1)
    previous = time
    if (time >= nextBlink + ANCHOR_MOTION.blinkSeconds) {
      const { blinkMinInterval: min, blinkMaxInterval: max } = ANCHOR_MOTION
      nextBlink = time + min + Math.random() * (max - min)
    }
    const blink = time >= nextBlink ? Math.sin(((time - nextBlink) / ANCHOR_MOTION.blinkSeconds) * Math.PI) : 0
    // 音節ごとに開き具合を変え、口が目標へ遅れて追いつくようにする
    mouth += (speechLevel(time, 'host') - mouth) * (1 - Math.exp(-delta * 26))
    return { blink, mouth }
  }
}

export function createStudio(library: SurfaceLibrary, aspect: number): Studio {
  const scene = new Scene()
  scene.background = new Color(0x060a16)
  const set = createSet(library)
  set.add(createSurroundings(library))
  mergeStatic(set)
  scene.add(set)
  const anchor: AnchorModel = createAnchorModel(library)
  scene.add(anchor.object)

  // 異変で現れるもの。普段は隠しておく
  const twin = createAnchorModel(library)
  const ghost = createFacelessFigure(library)
  const drips = createDrips(
    [
      [-0.045, 1.5, 0.108], [0.03, 1.505, 0.11], [0.062, 1.49, 0.085], [0, 1.352, 0.098], [-0.086, 1.4, 0.01],
      [0.086, 1.41, 0.01], [-0.2, 1.13, 0.07], [0.19, 1.14, 0.07], [-0.235, 0.93, 0.09], [0.235, 0.94, 0.09], [0.01, 0.96, 0.15],
    ],
    0.785,
  )
  const censor = addMesh(scene, new PlaneGeometry(0.2, 0.235), new MeshBasicNodeMaterial({ color: 0x000000 }))
  censor.castShadow = false
  scene.add(twin.object, ghost.object, drips.mesh)

  // 天井一面の蛍光灯。四方から回り込む白い光で、影は薄い。正面やや上の主光源と、反対側の補助光・背後からの縁取りで、形だけを残す
  const { color: tube, ground, ambient, key: keyLevel, fill: fillLevel, shadow } = ON_AIR.fluorescent
  const ceiling = new HemisphereLight(tube, ground, ambient)
  scene.add(ceiling)
  const key = createSpot(scene, tube, keyLevel, [-1.5, 2.9, 2.7], [0, 1.25, 0], 0.5, 12)
  key.shadow.radius = 6
  key.shadow.intensity = shadow
  const fill = createSpot(scene, tube, fillLevel, [2.1, 2.2, 2.6], [0, 1.25, 0], 0.55, 12, false)
  const rim = createSpot(scene, 0xb8ccff, 13, [1.3, 3, -1.6], [0, 1.35, 0], 0.5, 9)
  createSpot(scene, 0xffffff, 8, [-1.5, 3, -1.5], [0, 1.35, 0], 0.5, 9, false)
  // 天板からの照り返し。顎の下の影を和らげる
  const bounce = new PointLight(tube, 1.1, 4)
  bounce.position.set(0, 0.95, 1.3)
  scene.add(bounce)
  // 背面の壁だけを青く染める。前へ漏れると、体をすり抜けてキャスターの顎の下まで青く照らす
  const wash = createSpot(scene, 0x3a74ff, 5, [0, 0.6, -1.2], [0, 0.6, -2.6], 1.5, 7, false)
  wash.penumbra = 0.3
  wash.decay = 2
  // 影は1フレームに1灯ずつ、交互に描き直す
  const shadowed = freezeShadows(scene)
  let turn = 0
  const lights = [key, fill, rim, bounce, wash, ceiling].map((light) => ({ light, intensity: light.intensity }))

  const { width, height } = TV_CANVAS_SIZE
  const cameras = {
    wipe: new PerspectiveCamera(18.8, aspect, 0.1, 40),
    full: new PerspectiveCamera(23, width / height, 0.1, 40),
    wide: new PerspectiveCamera(29, width / height, 0.1, 40),
  }
  cameras.full.layers.enable(DETAIL_LAYER)
  cameras.wide.layers.enable(DETAIL_LAYER)
  // 見出しと本文の帯に隠れない、上寄りの範囲の中央に被写体を置く
  cameras.full.setViewOffset(width, height, 0, 104, width, height)
  const speech = createSpeechMotion()
  /** 2人目が遅れて真似るための、直近の姿勢 */
  let history: { time: number; pose: AnchorPose }[] = []

  return {
    scene,
    cameras,
    update({ time, effectSeconds, effect, viewer }) {
      turn = (turn + 1) % shadowed.length
      shadowed[turn].shadow.needsUpdate = true
      const { blink, mouth } = speech(time)
      const { anchorDelay, anchorSeconds, stareDelay, stareSeconds, twinLag, ghostAppear, ghostTouch, ghostFlickerSeconds } = ANOMALY_TIMING
      const warp = effect === 'distortedAnchor' ? smooth(0, 1, clamp01((effectSeconds - anchorDelay) / anchorSeconds)) : 0
      const stare = effect === 'stareAnchor' ? smooth(stareDelay, stareDelay + stareSeconds, effectSeconds) : 0
      // 普段はときどき手元の原稿へ目を落とす
      const { scriptInterval, scriptSeconds } = ANCHOR_MOTION
      const script = time % scriptInterval
      const reading = smooth(0, 0.3, script) * (1 - smooth(scriptSeconds - 0.3, scriptSeconds, script)) * (1 - warp) * (effect === 'stareAnchor' ? 0 : 1)
      const sway = (Math.sin(time * 1.7) * 0.022 + Math.sin(time * 0.6) * 0.02 + mouth * 0.012) * (1 - warp * 0.7) + 0.03
      const pose: AnchorPose = {
        breath: Math.sin((time * Math.PI * 2) / ANCHOR_MOTION.breathSeconds),
        // 見つめている間は瞬きをせず、目を見開く
        blink: Math.max(blink, reading * 0.45) * (1 - warp) * (1 - stare) - stare * 0.75,
        mouth: mouth * (1 - warp),
        warp,
        grow: effect === 'distortedAnchor' ? Math.min(Math.max(effectSeconds - anchorDelay - anchorSeconds, 0) * ANOMALY_TIMING.anchorGrow, ANOMALY_TIMING.anchorGrowMax) : 0,
        gaze: Math.sin(time * 0.37) * 0.25 * (1 - stare) + viewer.x * 1.5 * stare,
        gazeY: viewer.y * stare - reading,
        soak: effect === 'soakedAnchor' ? 1 : 0,
        nod: sway * (1 - stare) + reading * 0.15 - viewer.y * 0.14 * stare,
        turn: Math.sin(time * 0.43) * 0.05 * (1 - warp) * (1 - stare) + viewer.x * 0.3 * stare,
      }
      anchor.setPose(pose)

      twin.object.visible = effect === 'twinAnchor'
      anchor.object.position.x = twin.object.visible ? -TWIN_OFFSET : 0
      twin.object.position.x = TWIN_OFFSET
      history = history.filter((entry) => entry.time > time - twinLag - 0.2 && entry.time < time)
      history.push({ time, pose })
      twin.setPose((history.findLast((entry) => entry.time <= time - twinLag) ?? history[0]).pose)

      // 照明が落ちるたびに、人影の位置が変わっている
      const haunted = effect === 'studioGhost'
      const touching = effectSeconds >= ghostTouch
      ghost.object.visible = haunted && effectSeconds >= ghostAppear
      if (touching) ghost.object.position.set(0, 0, 0)
      else ghost.object.position.set(...GHOST_FAR)
      ghost.object.rotation.z = Math.sin(time * 0.8) * 0.004
      ghost.setReach(touching)
      const cut = haunted && [ghostAppear, ghostTouch].some((at) => Math.abs(effectSeconds - at) < ghostFlickerSeconds / 2)
      const dim = cut ? 0.05 : haunted && effectSeconds > ghostAppear ? 0.78 + 0.08 * Math.sin(time * 31) * Math.sin(time * 7) : 1
      // 天井の灯が落ちても、机とモニターの明かりは残る
      for (const { light, intensity } of lights) light.intensity = light === ceiling ? intensity * (0.5 + 0.5 * dim) : intensity * dim

      drips.update(effect === 'soakedAnchor' ? time : null)

      // 黒塗りは顔の動きに合わせて付いていく
      censor.visible = effect === 'censoredAnchor'
      censor.position.set(anchor.head.position.x + pose.turn * 0.09, anchor.head.position.y - 0.012 - pose.nod * 0.09, 0.17)
      for (const camera of [cameras.wipe, cameras.full]) {
        camera.position.set(Math.sin(time * 0.31) * 0.006, 1.36 + Math.sin(time * 0.23) * 0.004, 3.35)
        camera.lookAt(0, 1.272, 0)
      }
      // 全景は、クレーンで吊ったようにゆっくり横へ流れ続ける
      cameras.wide.position.set(0.75 + Math.sin(time * 0.13) * 0.4, 1.75, 5.4)
      cameras.wide.lookAt(0, 1.2, -0.3)
      return pose
    },
  }
}

export interface CommentaryState {
  time: number
  /** 解説が始まってからの秒数 */
  slotSeconds: number
  /** 異変が現れてからの秒数 */
  effectSeconds: number
  /** 解説者と図表の異変 */
  effect: TvEffect | null
  chartEffect: TvEffect | null
  chart: Chart
  viewer: CanvasPoint
}

export interface CommentarySet {
  scene: Scene
  camera: PerspectiveCamera
  update(state: CommentaryState): void
}

/** 解説のセットの配置（m）。解説者の足元、フリップの中央、カメラの目線の高さと距離 */
const COMMENTARY = {
  guestX: -0.76,
  board: [0.405, 1.235, 0],
  eyeY: 1.16,
  distance: 3.35,
  fov: 23,
  /** 冒頭にスタジオ全体を見せてから、寄りきるまでの秒数と、始めに離れておく距離（m） */
  dollySeconds: 4.5,
  dollyFrom: 1.5,
} as const

/** 解説者の左手首と、指し棒を向ける点（解説者の足元が原点）。rest: 手元 / chart: フリップ / viewer: 視聴者 */
const POINTING: Readonly<Record<'rest' | 'chart' | 'viewer', { hand: Vec3; aim: Vec3 }>> = {
  rest: { hand: [0.2, 0.95, 0.27], aim: [0.42, 1.28, 0.36] },
  chart: { hand: [0.25, 1.03, 0.25], aim: [0.64, 1.17, 0.05] },
  // 先端が見えるよう、レンズの正面から少しだけ外す
  viewer: { hand: [0.16, 1.17, 0.42], aim: [0.56, 1.36, 1.3] },
}

/** 本棚。段ごとに、題名の入った本と小物を並べる。 */
function createBookcase(library: SurfaceLibrary, random: () => number): Group {
  const bookcase = new Group()
  const deep = library.material('wood', 0x7d5a3c)
  const [width, depth] = [1.9, 0.3]
  addMesh(bookcase, roundedBox([width + 0.04, 2.34, 0.012], 0.002, 1.2, true), library.material('wood', 0xa07c56), [0, 1.17, -depth / 2 - 0.004])
  for (const x of [-width / 2, 0, width / 2]) addMesh(bookcase, roundedBox([0.036, 2.34, depth], 0.004, 1.2, true), deep, [x, 1.17, 0])
  addMesh(bookcase, roundedBox([width + 0.09, 0.04, depth + 0.04], 0.008, 1.2), deep, [0, 2.36, 0.01])
  addMesh(bookcase, roundedBox([width, 0.1, 0.02], 0.004, 1.2), deep, [0, 0.05, 0.125])

  const covers = ['#5c2a26', '#2c4048', '#8c7a5c', '#3c4a30', '#6a4628', '#34303a', '#a49a82', '#4a2f38']
  const books = createBookbinder(55, covers, random, { detail: 0.6, shade: 0xc4baa8 })
  const matte = brush(0.8)
  const gloss = brush(0.35)
  const relief = createRelief(55)
  /** 段の空いた所に置く小物。原点は棚板の上 */
  const ornaments: readonly ((parent: Group) => void)[] = [
    // 書類箱
    (parent) => {
      for (let i = 0; i < 2; i++) {
        matte(parent, roundedBox([0.078, 0.27, 0.2], 0.004), i ? 0x6d6250 : 0x4e5a54, [-0.042 + i * 0.084, 0.136, 0])
        matte(parent, worldBox(0.05, 0.07, 0.002), 0xb7ad94, [-0.042 + i * 0.084, 0.18, 0.101])
        matte(parent, turned([[0.013, 0], [0.013, 0.003], [0.008, 0.003]], 16), 0x8d7a4c, [-0.042 + i * 0.084, 0.06, 0.1], [Math.PI / 2, 0, 0])
      }
    },
    // 地球儀
    (parent) => {
      const at = 0.155
      gloss(parent, turned([[0, 0.002], [0.055, 0.002], [0.056, 0.01], [0.02, 0.022], [0.009, 0.045]], 24), 0x3a281a)
      gloss(parent, new SphereGeometry(0.088, 32, 22), (x, y, z) => new Color(relief(x * 21 + 3, y * 21 + z * 25) > 0.12 && Math.abs(y) < 0.074 ? 0x8d8256 : 0x3f5f6c), [0, at, 0], [0, 0, -0.41])
      gloss(parent, new TubeGeometry(new CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => new Vector3(Math.sin(0.41 + (i / 12) * Math.PI) * 0.1, at + Math.cos(0.41 + (i / 12) * Math.PI) * 0.1, 0))), 24, 0.004, 6), 0x9a7c42)
    },
    // 横に積んだ本
    (parent) => {
      let y = 0
      for (let i = 0; i < 4; i++) {
        const thick = 0.024 + random() * 0.014
        const long = 0.23 - i * 0.012
        books.bind(parent, [thick, long, 0.17], Math.PI / 2).position.set(long / 2 + (random() - 0.5) * 0.016, y + thick / 2, 0)
        y += thick
      }
    },
    // 釉のかかった壺
    (parent) => gloss(parent, turned([[0, 0.002], [0.036, 0.002], [0.044, 0.012], [0.074, 0.075], [0.072, 0.115], [0.044, 0.152], [0.03, 0.166], [0.032, 0.184], [0.038, 0.19], [0.031, 0.188], [0.024, 0.165]], 32), (x, y, z) => new Color(0x4e6660).lerp(new Color(0x2b2a24), clamp01((y - 0.118 - 0.018 * relief(Math.atan2(z, x) * 2.2, 1)) * 60))),
  ]
  // 下の段から [左, 右]。解説者の頭と首の周りに丸い物を置かない（もう1つの頭や、体の一部に見える）
  const [files, globe, stack, jar] = ornaments
  const plan = [[stack, jar], [files, stack], [jar, files], [stack, files], [files, globe]]
  for (let row = 0; row < 6; row++) {
    const y = 0.12 + row * 0.42
    if (row < 5) addMesh(bookcase, roundedBox([width, 0.028, depth], 0.005, 1.2), deep, [0, y, 0])
    if (row === 5) break
    for (const [k, side] of [-1, 1].entries()) {
      const left = (side < 0 ? -width / 2 : 0) + 0.024
      const right = left + width / 2 - 0.048
      // 本の列は、左から始まる段と、右へ寄せた段がある
      const room = 0.2 + random() * 0.16
      const start = random() < 0.4 ? left + room : left
      let x = start
      while (x < start + (right - left) - room) {
        const [w, h] = [0.022 + random() * 0.026, 0.22 + random() * 0.11]
        books.bind(bookcase, [w, h, 0.19], (random() - 0.5) * 0.012).position.set(x + w / 2, y + 0.0145, 0.03 + random() * 0.02)
        x += w + 0.002
      }
      const shelf = new Group()
      plan[row][k](shelf)
      shelf.position.set(start > left ? left + room * 0.47 : x + (right - x) * 0.5, y + 0.0145, 0.04)
      bookcase.add(shelf)
    }
  }
  return bookcase
}

/** 右奥の鉢植え。中央の葉脈で折れ、先へ垂れる細長い葉を、幹の周りに段々に付ける。 */
function createPottedPlant(random: () => number): Group {
  const plant = new Group()
  const matte = brush(0.7)
  const leaf = brush(0.5)
  matte(plant, turned([[0, 0.002], [0.125, 0.002], [0.132, 0.012], [0.168, 0.3], [0.178, 0.305], [0.18, 0.338], [0.17, 0.342], [0.16, 0.336], [0.156, 0.306], [0, 0.302]], 36), (x, y, z) => new Color(y > 0.29 && Math.hypot(x, z) < 0.158 ? 0x2a1e14 : 0xc2b8a6))
  matte(plant, new TubeGeometry(new CatmullRomCurve3([new Vector3(0, 0.28, 0), new Vector3(0.025, 0.7, 0.01), new Vector3(-0.015, 1.2, -0.01), new Vector3(0.01, 1.72, 0)]), 20, 0.017, 8), (_, y) => new Color(0x7a5f40).multiplyScalar(0.8 + 0.25 * Math.sin(y * 90)))
  const [tip, base] = [new Color(0x6a9650), new Color(0x3a6236)]
  for (let i = 0; i < 40; i++) {
    const height = 0.72 + (i / 40) * 1.02
    const [length, wide, rise, droop] = [0.42 + random() * 0.26, 0.04 + random() * 0.014, 0.5 + (i / 40) * 0.75 + random() * 0.25, 0.5 + random() * 0.5]
    const shade = 0.75 + random() * 0.45
    // 葉は両面とも見えるので、裏は向きを逆にして重ねる
    for (const face of [1, -1]) {
      const blade = bend(2, 7, [1, 1], 1, (u, v) => {
        const across = (u - 0.5) * 2 * face
        const width = wide * Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.88)) ** 0.7
        const t = v * length
        return [across * width, t * Math.sin(rise) - droop * t * t * 1.5 + Math.abs(across) * width * 0.4, t * Math.cos(rise) * (1 + 0.25 * v)]
      })
      leaf(plant, blade, (x, _, z) => base.clone().lerp(tip, clamp01(z / length)).multiplyScalar(shade * (Math.abs(x) < 0.004 ? 1.25 : 1)), [0, height, 0], [0, i * 2.4 + random() * 0.4, 0])
    }
  }
  return plant
}

/** 解説スタジオ。報道のセットと違い、木の壁と本棚、鉢植えのある落ち着いた部屋にする。 */
function createCommentaryRoom(library: SurfaceLibrary, boardWidth: number, boardHeight: number): Group {
  const set = new Group()
  const [boardX, boardY, boardZ] = COMMENTARY.board
  const slat = library.material('wood', 0xb98a5c)
  const deep = library.material('wood', 0x6b4a30)
  const top = library.material('wood', 0xd8b288)
  const dark = library.material('paintedMetal', 0x2a2420, 0.4)
  const random = createRandom(55)

  // 壁: 漆喰の面と、角を丸めた縦の木格子。上から間接照明で照らす
  addMesh(set, worldBox(8, 3.4, 0.08, 2.4), library.material('interior', 0x9c8a72), [0, 1.7, -1.95])
  for (let i = 0; i < 26; i++) addMesh(set, roundedBox([0.055, 3.4, 0.07], 0.007, 1.2, true), slat, [0.05 + i * 0.13, 1.7, -1.85])
  addMesh(set, worldBox(8, 0.05, 0.05), glow(0xffcf96, 1.6), [0, 2.62, -1.78]).castShadow = false
  addMesh(set, roundedBox([8, 0.8, 0.3], 0.01, 1.6), deep, [0, 3.04, -1.74])
  addMesh(set, worldBox(9, 0.1, 7, 1.6), deep, [0, -0.05, 0])

  const bookcase = createBookcase(library, random)
  bookcase.position.set(-1.16, 0, -1.72)
  set.add(bookcase)
  const plant = createPottedPlant(random)
  plant.position.set(1.62, 0, -1.1)
  set.add(plant)

  // 解説者とフリップが共有する木の机。前面は、金属の線で区切った縦の羽目板
  const brass = brush(0.4, 0.55)
  addMesh(set, roundedBox([3.1, 0.045, 0.72], 0.012, 1.3), top, [0.08, 0.76, 0.24])
  brass(set, worldBox(3.04, 0.006, 0.004), 0x9a7c46, [0.08, 0.734, 0.585])
  addMesh(set, roundedBox([3, 0.05, 0.64], 0.006, 1.3), deep, [0.08, 0.712, 0.24])
  addMesh(set, worldBox(2.94, 0.7, 0.03, 1.3), deep, [0.08, 0.35, 0.49])
  for (let i = 0; i < 36; i++) addMesh(set, roundedBox([0.072, 0.6, 0.024], 0.006, 1.2, true), slat, [0.08 + (i - 17.5) * 0.081, 0.385, 0.513])
  addMesh(set, roundedBox([2.96, 0.08, 0.05], 0.006, 1.3), deep, [0.08, 0.04, 0.505])
  for (const s of [-1, 1]) addMesh(set, roundedBox([0.04, 0.7, 0.62], 0.006, 1.2, true), deep, [0.08 + s * 1.47, 0.35, 0.24])

  // 手元の原稿・湯呑み・卓上マイク
  const paper = new MeshStandardNodeMaterial({ color: 0xb9b5aa, roughness: 0.9 })
  for (let i = 0; i < 3; i++) addMesh(set, worldBox(0.21, 0.0016, 0.297), paper, [-0.9 + i * 0.012, 0.784 + i * 0.0018, 0.4], [0, 0.12 - i * 0.07, 0])
  const cup = new MeshStandardNodeMaterial({ color: 0x4d6b66, roughness: 0.4 })
  addMesh(set, new CylinderGeometry(0.036, 0.03, 0.085, 28), cup, [-0.4, 0.826, 0.36])
  addMesh(set, new CylinderGeometry(0.031, 0.031, 0.002, 24), new MeshStandardNodeMaterial({ color: 0x5d6b2c, roughness: 0.25 }), [-0.4, 0.868, 0.36])
  addMesh(set, new CylinderGeometry(0.04, 0.045, 0.018, 28), dark, [-0.62, 0.791, 0.46])
  addMesh(set, new CylinderGeometry(0.004, 0.004, 0.17, 10), dark, [-0.62, 0.875, 0.45], [-0.12, 0, 0])
  addMesh(set, new CapsuleGeometry(0.012, 0.03, 6, 14), dark, [-0.62, 0.97, 0.435], [-0.5, 0, 0])

  // フリップ: 木の縁の板と、机に立てる足
  addMesh(set, worldBox(boardWidth + 0.03, boardHeight + 0.03, 0.018, 1.2), deep, [boardX, boardY, boardZ - 0.012])
  for (const side of [-1, 1]) {
    addMesh(set, worldBox(0.035, 0.16, 0.03, 1.2), deep, [boardX + side * boardWidth * 0.34, 0.86, boardZ - 0.03])
    addMesh(set, worldBox(0.05, 0.02, 0.22, 1.2), deep, [boardX + side * boardWidth * 0.34, 0.793, boardZ])
  }
  return set
}

/** 外部モデルが読めないときの、キャスターの仮モデルを流用した解説者。腕は動かず、消える顔は裂けた顔で代える。 */
function createSubstituteCommentator(library: SurfaceLibrary): CommentatorModel {
  const { object, setPose } = createAnchorModel(library)
  return { object, setPose: ({ blank, ...pose }) => setPose({ ...pose, warp: blank ? 1 : 0, grow: 0, soak: 0 }) }
}

/** 解説パートのセット。左に解説者、右に図表のフリップ。照明が混ざらないよう、キャスターとは別のシーンにする。 */
export function createCommentarySet(library: SurfaceLibrary): CommentarySet {
  const scene = new Scene()
  scene.background = new Color(0x120d09)
  const { board, guestX, eyeY, distance, fov } = COMMENTARY
  const metersPerPixel = (Math.tan((fov * Math.PI) / 360) * 2 * distance) / TV_CANVAS_SIZE.height
  const [boardWidth, boardHeight] = [CHART_SIZE.width * metersPerPixel, CHART_SIZE.height * metersPerPixel]
  const set = createCommentaryRoom(library, boardWidth, boardHeight)
  mergeStatic(set)
  scene.add(set)
  const [boardX, boardY, boardZ] = board

  // 図表は、放送の解像度の画素とほぼ1対1になる細かさで描く
  const canvas = document.createElement('canvas')
  const detail = QUALITY.resolutionScale * 1.25
  canvas.width = Math.round(CHART_SIZE.width * detail)
  canvas.height = Math.round(CHART_SIZE.height * detail)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D Canvas を初期化できませんでした')
  ctx.scale(detail, detail)
  const sheet = new CanvasTexture(canvas)
  sheet.colorSpace = SRGBColorSpace
  sheet.anisotropy = QUALITY.anisotropy
  // 照明で白く飛んで読めなくならないよう、明るさを固定する
  const face = new MeshBasicNodeMaterial({ map: sheet, color: 0xc4c4c4 })
  const sheetMesh = addMesh(scene, new PlaneGeometry(boardWidth, boardHeight), face, [boardX, boardY, boardZ])
  sheetMesh.castShadow = false
  // 先に描き、裏に隠れる壁の陰影を計算しない
  sheetMesh.renderOrder = -1

  const guest = createLoadedCommentator() ?? createSubstituteCommentator(library)
  guest.object.position.x = guestX
  scene.add(guest.object)

  scene.add(new HemisphereLight(0xffeedd, 0x4a3a2c, 0.95))
  createSpot(scene, 0xfff0df, 19, [guestX - 1.3, 2.7, 2.7], [guestX, 1.25, 0], 0.45, 12).shadow.radius = 6
  createSpot(scene, 0xe4ecff, 7, [guestX + 1.8, 2.2, 2.6], [guestX, 1.25, 0], 0.5, 12, false)
  createSpot(scene, 0xffe2c0, 10, [guestX + 0.9, 2.9, -1.5], [guestX, 1.35, 0], 0.5, 9, false)
  // 本棚と壁を照らす暖かい明かり
  createSpot(scene, 0xffc98c, 9, [-1.2, 3, 0.4], [-1.1, 1.1, -1.8], 0.75, 9, false)
  createSpot(scene, 0xffc98c, 11, [1.2, 3, 0.4], [1.1, 1.3, -1.8], 0.75, 9, false)
  const bounce = new PointLight(0xffeedd, 0.9, 3)
  bounce.position.set(guestX, 0.95, 1.2)
  scene.add(bounce)

  const { width, height } = TV_CANVAS_SIZE
  const camera = new PerspectiveCamera(fov, width / height, 0.1, 40)
  camera.layers.enable(DETAIL_LAYER)
  const speech = createSpeechMotion()
  let drawn = ''

  const blend = (from: Vec3, to: Vec3, t: number): Vec3 => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t]

  return {
    scene,
    camera,
    update({ time, slotSeconds, effectSeconds, effect, chartEffect, chart, viewer }) {
      const { pointSeconds, blankSeconds, chartSeconds } = ANOMALY_TIMING
      // 書き換わりきった後は、描き直さない
      const key = `${chart.title}/${chartEffect}/${chartEffect ? Math.min(effectSeconds, chartSeconds).toFixed(2) : ''}`
      if (key !== drawn) {
        drawn = key
        drawChart(ctx, chart, chartEffect, effectSeconds)
        sheet.needsUpdate = true
      }

      const { blink, mouth } = speech(time)
      const accuse = effect === 'pointingCommentator' ? smooth(0, pointSeconds, effectSeconds) : 0
      const closing = effect === 'blankCommentator' ? smooth(0, blankSeconds, effectSeconds) : 0
      const blank = effect === 'blankCommentator' && effectSeconds >= blankSeconds
      // ときどきフリップへ目をやりながら、棒で指す
      const { pointInterval, pointSeconds: showSeconds } = COMMENTATOR_MOTION
      const phase = time % pointInterval
      const showing = smooth(0, 0.8, phase) * (1 - smooth(showSeconds - 0.8, showSeconds, phase)) * (1 - accuse)
      const { rest, chart: onChart, viewer: onViewer } = POINTING
      const drift: Vec3 = [Math.sin(time * 1.1) * 0.05, Math.sin(time * 1.7) * 0.04, 0]
      const chartAim: Vec3 = [onChart.aim[0] + drift[0], onChart.aim[1] + drift[1], onChart.aim[2]]
      guest.setPose({
        breath: Math.sin((time * Math.PI * 2) / ANCHOR_MOTION.breathSeconds),
        blink: Math.max(blink * (1 - accuse), closing) - accuse * 0.8,
        mouth: mouth * (1 - accuse),
        blank,
        gaze: (Math.sin(time * 0.41) * 0.2 + showing * 1.1) * (1 - accuse) + (0.1 + viewer.x) * accuse,
        gazeY: viewer.y * 0.5 * accuse,
        nod: (Math.sin(time * 1.5) * 0.02 + mouth * 0.014 + 0.03) * (1 - accuse) + accuse * 0.06,
        turn: (0.19 + Math.sin(time * 0.47) * 0.04 + showing * 0.25) * (1 - accuse) + (0.22 + viewer.x * 0.12) * accuse,
        hand: blend(blend(rest.hand, onChart.hand, showing), onViewer.hand, accuse),
        aim: blend(blend(rest.aim, chartAim, showing), onViewer.aim, accuse),
      })
      // 冒頭はスタジオを広く見せ、ゆっくり寄っていく
      const { dollySeconds, dollyFrom } = COMMENTARY
      const away = dollyFrom * (1 - smooth(0, dollySeconds, slotSeconds))
      camera.position.set(Math.sin(time * 0.29) * 0.006, eyeY + 0.03 + Math.sin(time * 0.21) * 0.004, distance + away)
      camera.lookAt(0, eyeY, 0)
    },
  }
}
