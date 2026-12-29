import {
  BoxGeometry,
  CylinderGeometry,
  Frustum,
  Group,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardMaterial,
  type Node,
  type PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  type Scene,
  SpotLight,
  type Texture,
} from 'three/webgpu'
import { color, float, mix, rotate, step, texture, uniform, uv, vec2 } from 'three/tsl'
import { QUALITY } from '../broadcast/broadcastConfig.ts'
import { ROOM } from './room.ts'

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
} as const

export interface Tv {
  /** 筐体・画面・スピーカー。照明は含まない */
  object: Group
  screen: Mesh
  speakers: readonly Group[]
  /** 画面の一部でも、カメラに映っているか */
  isInView(camera: PerspectiveCamera): boolean
  /** 正面から見たとき、画面が何 px の幅に映るか。viewHeight は描画先の高さ（px） */
  widthOnView(camera: PerspectiveCamera, viewHeight: number): number
  /** power は画面が部屋を照らす強さ、handprints は画面に付いた手形の濃さ（いずれも 0〜1） */
  update(elapsedSeconds: number, power: number, handprints: number): void
}

/** 画面の外側に付く手形（画面の UV。左下が原点）。文字を読む邪魔にならない位置に置く。 */
const PRINTS = [
  { x: 0.13, y: 0.57, roll: 0.3, mirror: 1 },
  { x: 0.52, y: 0.47, roll: -0.22, mirror: -1 },
] as const
/** 手形の大きさ（m） */
const PRINT_SIZE = [0.17, 0.255] as const

/** picture は番組の完成映像（broadcast/program.ts の出力）、handprint は手形の一枚絵。 */
export function createTv(scene: Scene, picture: Texture, handprint: Texture): Tv {
  const plastic = new MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.35 })
  const grille = new MeshStandardMaterial({ color: 0x4a4c52, roughness: 0.9 })
  const cone = new MeshStandardMaterial({ color: 0x08080a, roughness: 0.6 })

  const object = new Group()
  scene.add(object)
  const bodyHeight = TV.screenHeight + TV.bezel * 2
  const centerY = ROOM.standHeight + TV.neckHeight + bodyHeight / 2

  const addBox = (
    parent: Group,
    size: [number, number, number],
    position: [number, number, number],
    material: MeshStandardMaterial,
  ): void => {
    const mesh = new Mesh(new BoxGeometry(...size), material)
    mesh.position.set(...position)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
  }

  addBox(object, [TV.screenWidth + TV.bezel * 2, bodyHeight, TV.bodyDepth], [0, centerY, TV.centerZ], plastic)
  addBox(object, [0.1, TV.neckHeight, 0.05], [0, ROOM.standHeight + TV.neckHeight / 2, TV.centerZ], plastic)
  addBox(object, [0.5, 0.015, 0.22], [0, ROOM.standHeight + 0.0075, TV.centerZ], plastic)

  // RenderTarget は左上が原点のため、V を反転して貼る
  const screenMaterial = new MeshBasicNodeMaterial({ fog: false })
  // 手形は別の板にせず画面の材質に重ね、クリック判定を遮らないようにする
  const grime = uniform(0)
  let shown: Node<'vec3'> = texture(picture, uv().flipY()).rgb
  for (const { x, y, roll, mirror } of PRINTS) {
    const at = uv().sub(vec2(x, y)).mul(vec2(TV.screenWidth, TV.screenHeight))
    const local = rotate(at, float(-roll)).div(vec2(PRINT_SIZE[0] * mirror, PRINT_SIZE[1])).add(0.5)
    const inside = step(0, local.x).mul(step(local.x, 1)).mul(step(0, local.y)).mul(step(local.y, 1))
    shown = mix(shown, color(0x040304), texture(handprint, local).level(float(0)).a.mul(inside).mul(grime).mul(0.88))
  }
  screenMaterial.colorNode = shown
  const screen = new Mesh(new PlaneGeometry(TV.screenWidth, TV.screenHeight), screenMaterial)
  screen.position.set(0, centerY, TV.centerZ + TV.bodyDepth / 2 + 0.002)
  object.add(screen)

  const speakers = [-1, 1].map((side) => {
    const speaker = new Group()
    speaker.position.set(side * TV.speakerX, ROOM.standHeight + 0.17, TV.centerZ)
    addBox(speaker, [0.2, 0.34, 0.2], [0, 0, 0], grille)
    for (const [radius, y] of [[0.07, -0.05], [0.032, 0.09]] as const) {
      const driver = new Mesh(new CylinderGeometry(radius, radius, 0.012, 28), cone)
      driver.rotation.x = Math.PI / 2
      driver.position.set(0, y, 0.104)
      speaker.add(driver)
    }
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
    update(elapsedSeconds, power, handprints) {
      grime.value = handprints
      const flicker =
        power * (1 + TV_LIGHT.flicker * Math.sin(elapsedSeconds * 5.3) * Math.sin(elapsedSeconds * 1.7))
      spot.intensity = TV_LIGHT.spotIntensity * flicker
      bounce.intensity = TV_LIGHT.bounceIntensity * flicker
    },
  }
}
