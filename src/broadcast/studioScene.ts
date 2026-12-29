import {
  CanvasTexture,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  HemisphereLight,
  MeshBasicNodeMaterial,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
} from 'three/webgpu'
import { ANCHOR_MOTION, ANOMALY_TIMING, COMMENTATOR_MOTION, QUALITY } from './broadcastConfig.ts'
import { type Chart, CHART_SIZE, drawChart } from './commentary.ts'
import { addMesh, clamp01, createSpot, freezeShadows, glow, mergeStatic, smooth, type SurfaceLibrary, type Vec3, worldBox } from './kit.ts'
import { type CommentatorModel, createLoadedCommentator, DETAIL_LAYER } from './models/characters.ts'
import { type AnchorModel, type AnchorPose, createAnchorModel, createFacelessFigure } from './models/people.ts'
import { createDrips } from './models/phenomena.ts'
import { createPicture, createRandom } from './textures.ts'
import { type CanvasPoint, speechLevel, TV_CANVAS_SIZE, type TvEffect } from './tvCanvas.ts'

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

/** 番組セット。背面の大型モニター・発光パネル・机。 */
function createSet(library: SurfaceLibrary): Group {
  const set = new Group()
  // 全画面のカメラから見て、右端のパネルが主光源の照り返しで白く飛ばないよう、鏡面反射を弱める
  const panel = new MeshPhysicalNodeMaterial({ ...library.get('paintedMetal'), color: 0x1b2b52, metalness: 0.25, specularIntensity: 0.15 })
  const dark = library.material('paintedMetal', 0x0d1426, 0.4)

  // 湾曲した背面壁
  const count = 13
  for (let i = 0; i < count; i++) {
    const a = ((i - (count - 1) / 2) / count) * 1.9
    const x = Math.sin(a) * 4.2
    const z = 1.6 - Math.cos(a) * 4.2
    addMesh(set, worldBox(0.6, 3.4, 0.08, 1.4), panel, [x, 1.7, z], [0, -a, 0])
    const strip = addMesh(set, worldBox(0.035, 3.4, 0.03), glow(i % 3 === 0 ? 0xffffff : 0x4f8cff, 1.4), [
      Math.sin(a + 0.073) * 4.12,
      1.7,
      1.6 - Math.cos(a + 0.073) * 4.12,
    ])
    strip.castShadow = false
  }

  // 夜景を映す大型モニター
  const picture = createPicture(1536, 768, 71, (ctx, w, h, random) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#071433')
    sky.addColorStop(0.6, '#1c4486')
    sky.addColorStop(1, '#0a1c44')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 70; i++) {
      const bw = 30 + random() * 70
      const bh = h * (0.15 + random() * 0.42)
      const x = random() * w
      ctx.fillStyle = `rgba(${8 + random() * 14}, ${20 + random() * 22}, ${52 + random() * 34}, 0.92)`
      ctx.fillRect(x, h - bh, bw, bh)
      for (let k = 0; k < bh / 3; k++) {
        ctx.fillStyle = `rgba(${random() < 0.7 ? '255, 214, 150' : '180, 214, 255'}, ${random() * 0.75})`
        ctx.fillRect(x + 4 + Math.floor((random() * (bw - 8)) / 7) * 7, h - bh + 6 + Math.floor((random() * bh) / 10) * 10, 4, 5)
      }
    }
    // 背景のピントが外れた見え方
    ctx.filter = 'blur(2.5px)'
    ctx.drawImage(ctx.canvas, 0, 0)
    ctx.filter = 'none'
    for (let i = 0; i < 26; i++) {
      const x = random() * w
      const y = h * (0.6 + random() * 0.4)
      const r = 16 + random() * 40
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, 'rgba(255, 210, 150, 0.35)')
      g.addColorStop(1, 'rgba(255, 210, 150, 0)')
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
  })
  addMesh(set, worldBox(3.5, 1.86, 0.1), dark, [-0.35, 1.72, -1.95])
  addMesh(set, new PlaneGeometry(3.36, 1.7), glow(0xffffff, 0.6, picture), [-0.35, 1.72, -1.895])

  // 机: 艶のある天板と、青く光る縁
  const top = library.material('paintedMetal', 0x2a3246, 0.2).clone()
  top.roughness = 0.6
  addMesh(set, new CylinderGeometry(1.5, 1.5, 0.045, 96, 1, false, -0.85, 1.7), top, [0, 0.76, -0.72])
  const front = library.material('paintedMetal', 0xc4cede, 0.15).clone()
  front.side = DoubleSide
  addMesh(set, new CylinderGeometry(1.42, 1.3, 0.74, 96, 1, true, -0.85, 1.7), front, [0, 0.37, -0.72])
  const edge = glow(0x3f86ff, 5)
  edge.side = DoubleSide
  const led = addMesh(set, new CylinderGeometry(1.505, 1.505, 0.016, 96, 1, true, -0.85, 1.7), edge, [0, 0.727, -0.72])
  led.castShadow = false

  // 原稿・マイク・卓上の小物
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
  const black = new MeshStandardNodeMaterial({ color: 0x101113, roughness: 0.5 })
  for (const x of [-0.3, 0.3]) {
    addMesh(set, new CylinderGeometry(0.045, 0.05, 0.02, 28), black, [x, 0.793, 0.43])
    addMesh(set, new CylinderGeometry(0.005, 0.005, 0.2, 10), black, [x, 0.89, 0.43])
    addMesh(set, new CylinderGeometry(0.011, 0.011, 0.05, 14), black, [x, 0.99, 0.42], [-0.4, 0, 0])
  }

  const floor = library.material('paintedMetal', 0x1a2338, 0.3)
  addMesh(set, worldBox(12, 0.1, 12, 2.5), floor, [0, -0.05, 0])
  return set
}

/** 全景でだけ見える、天井の照明と両脇の壁。ワイプと全画面には映らない位置に置く。 */
function createSurroundings(library: SurfaceLibrary): Group {
  const group = new Group()
  const dark = library.material('paintedMetal', 0x0d1426, 0.4)
  const steel = library.material('paintedMetal', 0x2c3442, 0.5)
  const lamp = glow(0xdfe9ff, 2.2)
  addMesh(group, worldBox(12, 0.1, 9, 2.5), dark, [0, 4.1, 0])
  for (const side of [-1, 1]) {
    addMesh(group, worldBox(0.12, 4.2, 6, 2.5), dark, [side * 4.6, 2, 0.6])
    addMesh(group, worldBox(1.6, 4.2, 0.12, 2.5), dark, [side * 3.95, 2, -1.3], [0, side * -0.75, 0])
    // 壁際で縦に光る柱
    addMesh(group, worldBox(0.07, 3, 0.07), glow(0x4f8cff, 1.6), [side * 3.45, 1.6, -0.72]).castShadow = false
  }
  // 照明を吊る2本の梁
  for (const z of [-1.5, 0.4]) {
    for (const y of [3.42, 3.62]) addMesh(group, new CylinderGeometry(0.025, 0.025, 8.4, 10), steel, [0, y, z], [0, 0, Math.PI / 2])
    for (let i = 0; i < 7; i++) {
      const x = (i - 3) * 1.15
      addMesh(group, new CylinderGeometry(0.075, 0.1, 0.24, 18), dark, [x, 3.25, z], [0.45, 0, 0])
      addMesh(group, new CylinderGeometry(0.07, 0.07, 0.012, 18), lamp, [x, 3.135, z - 0.055], [0.45, 0, 0]).castShadow = false
    }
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
    mouth += (speechLevel(time) - mouth) * (1 - Math.exp(-delta * 26))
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

  // 三点照明: 正面やや上の主光源、反対側の補助光、背後からの縁取り
  scene.add(new HemisphereLight(0xbcd0ff, 0x3a3430, 0.75))
  const key = createSpot(scene, 0xfff1e2, 19, [-1.5, 2.9, 2.7], [0, 1.25, 0], 0.5, 12)
  key.shadow.radius = 6
  const fill = createSpot(scene, 0xdce8ff, 8, [2.1, 2.2, 2.6], [0, 1.25, 0], 0.55, 12, false)
  const rim = createSpot(scene, 0xb8ccff, 13, [1.3, 3, -1.6], [0, 1.35, 0], 0.5, 9)
  createSpot(scene, 0xffffff, 8, [-1.5, 3, -1.5], [0, 1.35, 0], 0.5, 9, false)
  // 天板からの照り返し。顎の下の影を和らげる
  const bounce = new PointLight(0xffeedd, 1.1, 4)
  bounce.position.set(0, 0.95, 1.3)
  scene.add(bounce)
  // 背面の壁だけを青く染める。前へ漏れると、体をすり抜けてキャスターの顎の下まで青く照らす
  const wash = createSpot(scene, 0x3a74ff, 5, [0, 0.6, -1.2], [0, 0.6, -2.6], 1.5, 7, false)
  wash.penumbra = 0.3
  wash.decay = 2
  // 影は1フレームに1灯ずつ、交互に描き直す
  const shadowed = freezeShadows(scene)
  let turn = 0
  const lights = [key, fill, rim, bounce, wash].map((light) => ({ light, intensity: light.intensity }))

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
      for (const { light, intensity } of lights) light.intensity = intensity * dim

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

/** 解説スタジオ。報道のセットと違い、木の壁と本棚、鉢植えのある落ち着いた部屋にする。 */
function createCommentaryRoom(library: SurfaceLibrary, boardWidth: number, boardHeight: number): Group {
  const set = new Group()
  const [boardX, boardY, boardZ] = COMMENTARY.board
  const slat = library.material('wood', 0xb98a5c)
  const deep = library.material('wood', 0x6b4a30)
  const top = library.material('wood', 0xd8b288)
  const plaster = new MeshStandardNodeMaterial({ color: 0x8d7c66, roughness: 0.95 })
  const dark = library.material('paintedMetal', 0x2a2420, 0.4)
  const random = createRandom(55)

  // 壁: 漆喰の面と、間隔を空けた縦の木格子。上から間接照明で照らす
  addMesh(set, worldBox(8, 3.4, 0.08, 2.4), plaster, [0, 1.7, -1.95])
  for (let i = 0; i < 26; i++) addMesh(set, worldBox(0.055, 3.4, 0.07, 1.2), slat, [0.05 + i * 0.13, 1.7, -1.85])
  addMesh(set, worldBox(8, 0.05, 0.05), glow(0xffcf96, 1.6), [0, 2.62, -1.78]).castShadow = false
  addMesh(set, worldBox(8, 0.8, 0.3, 1.6), deep, [0, 3.04, -1.74])
  addMesh(set, worldBox(9, 0.1, 7, 1.6), deep, [0, -0.05, 0])

  // 解説者の後ろの本棚。段ごとに本と小物を並べる
  const [shelfX, shelfWidth] = [-1.16, 1.9]
  for (const x of [-shelfWidth / 2, 0, shelfWidth / 2]) addMesh(set, worldBox(0.04, 2.3, 0.3, 1.2), deep, [shelfX + x, 1.15, -1.72])
  const covers = [0x4a2723, 0x27363b, 0x786a52, 0x353f2c, 0x5a3d24, 0x2b282d].map((color) => new MeshStandardNodeMaterial({ color, roughness: 0.75 }))
  for (let row = 0; row < 6; row++) {
    const y = 0.12 + row * 0.42
    addMesh(set, worldBox(shelfWidth, 0.03, 0.3, 1.2), deep, [shelfX, y, -1.72])
    if (row === 5) break
    for (const side of [-1, 1]) {
      let x = shelfX + (side < 0 ? -shelfWidth / 2 : 0) + 0.04
      const end = x + shelfWidth / 2 - (0.12 + random() * 0.3)
      while (x < end) {
        const [w, h] = [0.022 + random() * 0.03, 0.22 + random() * 0.12]
        addMesh(set, worldBox(w, h, 0.19), covers[Math.floor(random() * covers.length)], [x + w / 2, y + 0.015 + h / 2, -1.68])
        x += w + 0.002
      }
    }
  }

  // 右奥の鉢植えと、床置きの明かり
  const leaf = new MeshStandardNodeMaterial({ color: 0x3f6238, roughness: 0.6, side: DoubleSide })
  const pot = new MeshStandardNodeMaterial({ color: 0xd8d0c2, roughness: 0.7 })
  addMesh(set, new CylinderGeometry(0.17, 0.13, 0.34, 28), pot, [1.62, 0.17, -1.1])
  for (let i = 0; i < 34; i++) {
    const angle = i * 2.4
    const lean = 0.25 + random() * 0.75
    const length = 0.4 + random() * 0.35
    const blade = addMesh(set, new SphereGeometry(1, 10, 6), leaf, [1.62 + Math.sin(angle) * lean * 0.3, 0.75 + (i / 34) * 1.25, -1.1 + Math.cos(angle) * lean * 0.3], [0, angle, 0])
    blade.rotation.set(lean, angle, 0, 'YXZ')
    blade.scale.set(0.055, length * 0.42, 0.006)
  }
  addMesh(set, new CylinderGeometry(0.012, 0.02, 1.4, 12), library.material('wood', 0x7a5a3c), [1.62, 0.95, -1.1])

  // 解説者とフリップが共有する木の机
  addMesh(set, worldBox(3.1, 0.045, 0.72, 1.3), top, [0.08, 0.76, 0.24])
  addMesh(set, worldBox(2.94, 0.7, 0.05, 1.3), slat, [0.08, 0.385, 0.5])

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
  return { object, setPose: ({ blank, ...pose }) => setPose({ ...pose, warp: blank ? 1 : 0, soak: 0 }) }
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
  addMesh(scene, new PlaneGeometry(boardWidth, boardHeight), face, [boardX, boardY, boardZ]).castShadow = false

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
