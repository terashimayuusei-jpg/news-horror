import {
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
} from 'three/webgpu'
import { ANCHOR_MOTION, ANOMALY_TIMING } from './broadcastConfig.ts'
import { addMesh, clamp01, createSpot, glow, mergeStatic, smooth, type SurfaceLibrary, worldBox } from './kit.ts'
import { type AnchorModel, type AnchorPose, createAnchorModel, createFacelessFigure } from './models/people.ts'
import { createDrips } from './models/phenomena.ts'
import { createPicture } from './textures.ts'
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
  const lights = [key, fill, rim, bounce, wash].map((light) => ({ light, intensity: light.intensity }))

  const { width, height } = TV_CANVAS_SIZE
  const cameras = {
    wipe: new PerspectiveCamera(18.8, aspect, 0.1, 40),
    full: new PerspectiveCamera(23, width / height, 0.1, 40),
    wide: new PerspectiveCamera(29, width / height, 0.1, 40),
  }
  // 見出しと本文の帯に隠れない、上寄りの範囲の中央に被写体を置く
  cameras.full.setViewOffset(width, height, 0, 104, width, height)
  let nextBlink: number = ANCHOR_MOTION.blinkMinInterval
  let mouth = 0
  let previous = 0
  /** 2人目が遅れて真似るための、直近の姿勢 */
  let history: { time: number; pose: AnchorPose }[] = []

  return {
    scene,
    cameras,
    update({ time, effectSeconds, effect, viewer }) {
      const delta = Math.min(Math.max(time - previous, 0), 0.1)
      previous = time
      if (time >= nextBlink + ANCHOR_MOTION.blinkSeconds) {
        const { blinkMinInterval: min, blinkMaxInterval: max } = ANCHOR_MOTION
        nextBlink = time + min + Math.random() * (max - min)
      }
      const blink = time >= nextBlink ? Math.sin(((time - nextBlink) / ANCHOR_MOTION.blinkSeconds) * Math.PI) : 0
      // 音節ごとに開き具合を変え、口が目標へ遅れて追いつくようにする
      mouth += (speechLevel(time) - mouth) * (1 - Math.exp(-delta * 26))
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
