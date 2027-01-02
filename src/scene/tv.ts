import {
  Color,
  CylinderGeometry,
  Frustum,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  type Node,
  type PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  type Scene,
  SpotLight,
  type Texture,
  TorusGeometry,
  Vector3,
} from 'three/webgpu'
import type { Rect } from '../broadcast/tvCanvas.ts'
import { float, mix, rotate, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { QUALITY } from '../broadcast/broadcastConfig.ts'
import { addMesh, mergeStatic } from '../broadcast/kit.ts'
import { ROOM } from './room.ts'
import type { RoomSurfaces } from './roomSurfaces.ts'
import { roundedBox, turned } from './shapes.ts'
import { TOPPLED, toppleLevel } from './wreck.ts'

const TV = {
  screenWidth: 1.36,
  screenHeight: 0.765,
  bezel: 0.03,
  bodyDepth: 0.06,
  centerZ: ROOM.backZ + 0.22,
  neckHeight: 0.08,
  speakerX: 0.88,
} as const

const TV_LIGHT = {
  color: 0x9db8e8,
  spotIntensity: 9,
  bounceIntensity: 1.1,
  flicker: 0.07,
  /** 電源ランプ。映っている間は緑、消えている間は赤 */
  lampOn: 0x2f8f4c,
  lampOff: 0xb02318,
} as const

export interface Tv {
  /** 筐体・画面・スピーカー。照明は含まない */
  object: Group
  screen: Mesh<PlaneGeometry>
  speakers: readonly Group[]
  /** 画面の一部でも、カメラに映っているか */
  isInView(camera: PerspectiveCamera): boolean
  /** 正面から見たとき、画面が何 px の幅に映るか。viewHeight は描画先の高さ（px） */
  widthOnView(camera: PerspectiveCamera, viewHeight: number): number
  /** 画面が、いま映像のどこに映っているか（左上を原点とし、幅と高さを1とした割合） */
  boundsOnView(camera: PerspectiveCamera): Rect
  /** power は画面が部屋を照らす強さ、handprints は画面に付いた手形の濃さ（いずれも 0〜1）、wreck は部屋の物が飛び散り始めてからの秒数 */
  update(elapsedSeconds: number, power: number, handprints: number, wreck: number | null): void
  /** 暗くなった画面への映り込みの濃さ（0〜1）と、その絵。update の後に呼ぶ */
  reflect(level: number, picture: Texture | null): void
}

/** 画面の外側に付く手形（画面の UV。左下が原点）。文字を読む邪魔にならない位置に置く。 */
const PRINTS = [
  { x: 0.13, y: 0.57, roll: 0.3, mirror: 1 },
  { x: 0.52, y: 0.47, roll: -0.22, mirror: -1 },
] as const
/** 手形の大きさ（m） */
const PRINT_SIZE = [0.17, 0.255] as const
/** 手形の絵の縮小段階（映る大きさに合わせる）と、縁の照り・液の膜の明るさ */
const [PRINT_LEVEL, PRINT_SHEEN, PRINT_FILM] = [1.8, 0.55, 0.02]

/** 画面の大きさと、中心の位置 */
export const SCREEN = { width: TV.screenWidth, height: TV.screenHeight, y: ROOM.standHeight + TV.neckHeight + TV.screenHeight / 2 + TV.bezel, z: TV.centerZ + TV.bodyDepth / 2 + 0.002 } as const

/** picture は番組の完成映像（broadcast/program.ts の出力）、handprint は手形の一枚絵、reflection は暗い画面に映る部屋の絵。 */
export function createTv(scene: Scene, picture: Texture, handprint: Texture, reflection: Texture, { plastic, metal }: RoomSurfaces): Tv {
  // 前面の縁は、画面の光を拾うつやのある樹脂
  const gloss = new MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.24 })
  const cabinet = new MeshLambertMaterial({ color: 0x3c3e44 })
  // 音声の異変で指摘する場所なので、暗い部屋でも輪郭が分かる明るさにする
  const baffle = new MeshLambertMaterial({ color: 0x4a4c52 })
  const cone = new MeshLambertMaterial({ color: 0x36363b })
  const rubber = new MeshLambertMaterial({ color: 0x232327 })

  const object = new Group()
  scene.add(object)
  const bodyHeight = TV.screenHeight + TV.bezel * 2
  const centerY = ROOM.standHeight + TV.neckHeight + bodyHeight / 2

  // 筐体。背中は薄い縁より一段厚く、放熱の穴と端子の蓋がある
  const { screenWidth, bezel, bodyDepth, centerZ } = TV
  const width = screenWidth + bezel * 2
  const front = centerZ + bodyDepth / 2
  const shell = new Group()
  object.add(shell)
  addMesh(shell, roundedBox([width, bodyHeight, bodyDepth - 0.002], 0.007), plastic, [0, centerY, centerZ - 0.001])
  addMesh(shell, roundedBox([width * 0.72, bodyHeight * 0.62, 0.05], 0.014), plastic, [0, centerY - bodyHeight * 0.12, centerZ - 0.045])
  for (const side of [-1, 1]) {
    addMesh(shell, roundedBox([bezel, bodyHeight, 0.012], 0.0045), gloss, [side * (width / 2 - bezel / 2), centerY, front])
    addMesh(shell, roundedBox([screenWidth + 0.006, bezel, 0.012], 0.0045), gloss, [0, centerY + side * (bodyHeight / 2 - bezel / 2), front])
  }
  addMesh(shell, roundedBox([0.05, 0.0035, 0.002], 0.0008), metal, [0, centerY - bodyHeight / 2 + bezel * 0.5, front + 0.0062])
  addMesh(shell, roundedBox([0.1, TV.neckHeight + 0.02, 0.04], 0.01), gloss, [0, ROOM.standHeight + TV.neckHeight / 2, centerZ - 0.006])
  addMesh(shell, roundedBox([0.5, 0.012, 0.22], 0.005), gloss, [0, ROOM.standHeight + 0.006, centerZ])
  addMesh(shell, roundedBox([0.16, 0.012, 0.1], 0.005), gloss, [0, ROOM.standHeight + 0.015, centerZ - 0.006])
  mergeStatic(shell)
  const [lampOn, lampOff] = [new Color(TV_LIGHT.lampOn), new Color(TV_LIGHT.lampOff)]
  const pilot = new MeshBasicMaterial({ color: lampOff })
  addMesh(object, new CylinderGeometry(0.0024, 0.0024, 0.002, 14), pilot, [width / 2 - 0.05, centerY - bodyHeight / 2 + bezel * 0.5, front + 0.006], [Math.PI / 2, 0, 0]).castShadow = false

  // RenderTarget は左上が原点のため、V を反転して貼る
  const screenMaterial = new MeshBasicNodeMaterial({ fog: false })
  // 手形は別の板にせず画面の材質に重ね、クリック判定を遮らないようにする
  const [grime, lit] = [uniform(0), uniform(1)]
  let shown: Node<'vec3'> = texture(picture, uv().flipY()).rgb
  for (const { x, y, roll, mirror } of PRINTS) {
    const at = uv().sub(vec2(x, y)).mul(vec2(TV.screenWidth, TV.screenHeight))
    const local = rotate(at, float(-roll)).div(vec2(PRINT_SIZE[0] * mirror, PRINT_SIZE[1])).add(0.5)
    const inside = step(0, local.x).mul(step(local.x, 1)).mul(step(0, local.y)).mul(step(local.y, 1))
    const print = texture(handprint, local).level(float(PRINT_LEVEL))
    // 黒いだけだと夜景に紛れるので、画面の光が液の縁で散って、うっすら光る
    shown = mix(shown, print.rgb.mul(PRINT_SHEEN).add(PRINT_FILM).mul(lit), print.a.mul(inside).mul(grime).mul(0.92))
  }
  // 暗くなった画面に映る、後ろの部屋（ANM-35）。画面の奥から撮った絵なので、左右を返して貼る
  const mirrored = uniform(0)
  const behind = texture(reflection, vec2(uv().x.oneMinus(), uv().y.oneMinus()))
  screenMaterial.colorNode = mix(shown, behind.rgb.mul(vec3(0.34, 0.38, 0.46)).add(vec3(0.0016, 0.0019, 0.0026)), mirrored)
  const screen = new Mesh(new PlaneGeometry(TV.screenWidth, TV.screenHeight), screenMaterial)
  screen.position.set(0, centerY, TV.centerZ + TV.bodyDepth / 2 + 0.002)
  object.add(screen)

  // 2ウェイのスピーカー。低音の紙の皿と、高音の丸い振動板
  const speakers = [-1, 1].map((side) => {
    const speaker = new Group()
    speaker.position.set(side * TV.speakerX, ROOM.standHeight + 0.17, TV.centerZ)
    addMesh(speaker, roundedBox([0.2, 0.332, 0.2], 0.007), cabinet, [0, 0.004, 0])
    addMesh(speaker, roundedBox([0.186, 0.318, 0.006], 0.0028), baffle, [0, 0.004, 0.1])
    const face = 0.103
    // 皿: 外枠 → ゴムの縁 → 奥へ窪む紙 → 中央の丸い蓋
    const at = [0, -0.05, face] as const
    addMesh(speaker, turned([[0.0745, 0], [0.0745, 0.007], [0.0695, 0.011], [0.066, 0.008]], 32), metal, at, [Math.PI / 2, 0, 0])
    addMesh(speaker, new TorusGeometry(0.0605, 0.0058, 6, 32), rubber, [0, -0.05, face + 0.0065])
    addMesh(speaker, turned([[0.0565, 0.0095], [0.044, 0.0062], [0.024, 0.0015], [0, 0.0005]], 32), cone, at, [Math.PI / 2, 0, 0])
    addMesh(speaker, turned([[0.0235, 0.0014], [0.019, 0.0052], [0.011, 0.0078], [0, 0.0087]], 24), rubber, at, [Math.PI / 2, 0, 0])
    const high = [0, 0.09, face] as const
    addMesh(speaker, turned([[0.036, 0], [0.036, 0.003], [0.033, 0.004], [0.019, 0.0005]], 28), rubber, high, [Math.PI / 2, 0, 0])
    addMesh(speaker, turned([[0.0145, 0], [0.012, 0.0055], [0.0065, 0.0088], [0, 0.01]], 20), metal, high, [Math.PI / 2, 0, 0])
    for (const x of [-1, 1]) {
      for (const y of [-0.137, -0.05 + 0.075, 0.143]) addMesh(speaker, new CylinderGeometry(0.0032, 0.0032, 0.002, 8), metal, [x * 0.08, y, face], [Math.PI / 2, 0, 0])
    }
    addMesh(speaker, roundedBox([0.032, 0.006, 0.0015], 0.0006), metal, [0, -0.141, face + 0.0005])
    for (const x of [-0.075, 0.075]) for (const z of [-0.075, 0.075]) addMesh(speaker, new CylinderGeometry(0.011, 0.011, 0.01, 10), rubber, [x, -0.165, z])
    mergeStatic(speaker)
    object.add(speaker)
    return speaker
  })

  // 画面から部屋へ落ちる光と、壁への弱い照り返し
  const spot = new SpotLight(TV_LIGHT.color, TV_LIGHT.spotIntensity, 6, 1.2, 1, 2)
  spot.position.set(0, centerY, TV.centerZ + 0.1)
  spot.target.position.set(0, 0.6, 1)
  spot.castShadow = true
  spot.shadow.mapSize.set(QUALITY.roomShadowMapSize, QUALITY.roomShadowMapSize)
  spot.shadow.camera.near = 0.05
  // テレビの画面は広い光源なので、影の縁はぼける
  spot.shadow.radius = 3
  spot.shadow.bias = -0.0005
  spot.shadow.normalBias = 0.02
  const bounce = new PointLight(TV_LIGHT.color, TV_LIGHT.bounceIntensity, 4, 2)
  bounce.position.set(0, centerY + 0.35, TV.centerZ + 0.9)
  scene.add(spot, spot.target, bounce)

  const frustum = new Frustum()
  const toClip = new Matrix4()
  return {
    object,
    screen,
    speakers,
    isInView(camera) {
      if (!object.visible) return false
      camera.updateMatrixWorld()
      frustum.setFromProjectionMatrix(toClip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem)
      return frustum.intersectsObject(screen)
    },
    widthOnView(camera, viewHeight) {
      const distance = camera.position.z - screen.position.z
      return (TV.screenWidth / (2 * distance * Math.tan((camera.fov * Math.PI) / 360))) * viewHeight
    },
    boundsOnView(camera) {
      camera.updateMatrixWorld()
      screen.updateWorldMatrix(true, false)
      const { width, height } = screen.geometry.parameters
      const corners = [-0.5, 0.5].flatMap((x) =>
        [-0.5, 0.5].map((y) => screen.localToWorld(new Vector3(x * width, y * height, 0)).project(camera)),
      )
      const xs = corners.map(({ x }) => (x + 1) / 2)
      const ys = corners.map(({ y }) => (1 - y) / 2)
      const [x, y] = [Math.min(...xs), Math.min(...ys)]
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
    },
    update(elapsedSeconds, power, handprints, wreck) {
      // 飛び散った後は、TV が斜めを向き、左のスピーカーが倒れている。画面も音も、指摘できるまま残す
      const toppled = toppleLevel(wreck)
      const yaw = toppled * TOPPLED.tv
      object.rotation.y = yaw
      object.position.set(-Math.sin(yaw) * TV.centerZ, 0, (1 - Math.cos(yaw)) * TV.centerZ)
      const [shiftX, shiftY] = TOPPLED.speakerShift
      speakers[0].rotation.z = toppled * TOPPLED.speaker
      speakers[0].position.set(-TV.speakerX + shiftX * toppled, ROOM.standHeight + 0.17 + shiftY * toppled, TV.centerZ)
      grime.value = handprints
      lit.value = power
      pilot.color.copy(power > 0 ? lampOn : lampOff)
      const flicker =
        power * (1 + TV_LIGHT.flicker * Math.sin(elapsedSeconds * 5.3) * Math.sin(elapsedSeconds * 1.7))
      spot.intensity = TV_LIGHT.spotIntensity * flicker
      bounce.intensity = TV_LIGHT.bounceIntensity * flicker
    },
    reflect(level, seen) {
      mirrored.value = level
      if (seen) behind.value = seen
      spot.intensity *= 1 - level
      bounce.intensity *= 1 - level * 0.92
    },
  }
}
