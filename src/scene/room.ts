import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  FogExp2,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  type Scene,
} from 'three/webgpu'
import { color, float, floor as floorNode, hash, mix, step, uniform, uv } from 'three/tsl'
import type { Atmosphere } from '../anomaly/escalation.ts'

/** 単位はメートル。TV は奥の壁（-Z 側）に置く。 */
export const ROOM = {
  width: 3.6,
  height: 2.4,
  backZ: -2.2,
  frontZ: 2.0,
  standHeight: 0.42,
  standDepth: 0.42,
} as const

/** 奥の壁の窓。x・y は中心 */
export const WINDOW = { x: 1.4, y: 1.65, width: 0.55, height: 0.9 } as const

/** 玄関。プレイヤーの背後（+Z 側の壁）にある。 */
export const DOOR = { x: 0.5, width: 0.8, height: 1.95, corridorDepth: 1.9 } as const

const MOOD = {
  background: 0x030407,
  fogDensity: 0.09,
  ambientSky: 0x36445e,
  ambientGround: 0x0c0907,
  ambientIntensity: 1.6,
  windowColor: 0x6b8fc9,
  windowIntensity: 0.5,
  windowGlass: 0x141f33,
  /** 枕元の電気スタンド。就寝時に消える唯一の明かり */
  lampColor: 0xffb070,
  lampIntensity: 0.45,
  /** 侵食で部屋が染まる色 */
  erosionTint: 0x8a1410,
  fireColor: 0xff3a12,
  fireIntensity: 1.6,
  corridorColor: 0xa9c4d8,
  corridorIntensity: 5,
} as const

export interface Room {
  bed: Group
  update(atmosphere: Atmosphere): void
}

export function createRoom(scene: Scene): Room {
  scene.background = new Color(MOOD.background)
  const fog = new FogExp2(MOOD.background, MOOD.fogDensity)
  scene.fog = fog

  const room = new Group()
  const wall = new MeshStandardMaterial({ color: 0x77726a, roughness: 0.95 })
  const wood = new MeshStandardMaterial({ color: 0x3b2618, roughness: 0.5 })
  const floor = new MeshStandardMaterial({ color: 0x4a3525, roughness: 0.6 })
  const fabric = new MeshStandardMaterial({ color: 0x39465c, roughness: 1 })
  const linen = new MeshStandardMaterial({ color: 0xa39f98, roughness: 0.95 })
  const leather = new MeshStandardMaterial({ color: 0x14110f, roughness: 0.45 })
  const metal = new MeshStandardMaterial({ color: 0xa8adb3, roughness: 0.3, metalness: 0.9 })

  const box = (
    size: [number, number, number],
    position: [number, number, number],
    material: MeshStandardMaterial | MeshBasicMaterial,
    parent: Group = room,
  ): Mesh => {
    const mesh = new Mesh(new BoxGeometry(...size), material)
    mesh.position.set(...position)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }

  const depth = ROOM.frontZ - ROOM.backZ
  const midZ = (ROOM.frontZ + ROOM.backZ) / 2
  const t = 0.1
  box([ROOM.width, t, depth], [0, -t / 2, midZ], floor)
  box([ROOM.width, t, depth], [0, ROOM.height + t / 2, midZ], wall)
  // 奥の壁: 窓の左右と上下
  const backZ = ROOM.backZ - t / 2
  const wallEdge = ROOM.width / 2
  const windowLeft = WINDOW.x - WINDOW.width / 2
  const windowRight = WINDOW.x + WINDOW.width / 2
  const sill = WINDOW.y - WINDOW.height / 2
  const lintel = WINDOW.y + WINDOW.height / 2
  box([windowLeft + wallEdge, ROOM.height, t], [(windowLeft - wallEdge) / 2, ROOM.height / 2, backZ], wall)
  box([wallEdge - windowRight, ROOM.height, t], [(windowRight + wallEdge) / 2, ROOM.height / 2, backZ], wall)
  box([WINDOW.width, sill, t], [WINDOW.x, sill / 2, backZ], wall)
  box([WINDOW.width, ROOM.height - lintel, t], [WINDOW.x, (ROOM.height + lintel) / 2, backZ], wall)
  for (const side of [-1, 1]) {
    box([t, ROOM.height, depth], [side * (ROOM.width / 2 + t / 2), ROOM.height / 2, midZ], wall)
  }

  // 玄関のある背後の壁: ドアの左右と上
  const frontZ = ROOM.frontZ + t / 2
  const doorLeft = DOOR.x - DOOR.width / 2
  const doorRight = DOOR.x + DOOR.width / 2
  const half = ROOM.width / 2
  box([doorLeft + half, ROOM.height, t], [(doorLeft - half) / 2, ROOM.height / 2, frontZ], wall)
  box([half - doorRight, ROOM.height, t], [(doorRight + half) / 2, ROOM.height / 2, frontZ], wall)
  box([DOOR.width, ROOM.height - DOOR.height, t], [DOOR.x, (ROOM.height + DOOR.height) / 2, frontZ], wall)

  // ドアの外の共用廊下
  const corridorZ = ROOM.frontZ + t + DOOR.corridorDepth / 2
  const corridorWidth = DOOR.width + 0.5
  box([corridorWidth, t, DOOR.corridorDepth], [DOOR.x, -t / 2, corridorZ], floor)
  box([corridorWidth, t, DOOR.corridorDepth], [DOOR.x, ROOM.height + t / 2, corridorZ], wall)
  box([corridorWidth, ROOM.height, t], [DOOR.x, ROOM.height / 2, corridorZ + DOOR.corridorDepth / 2], wall)
  for (const side of [-1, 1]) {
    box([t, ROOM.height, DOOR.corridorDepth], [DOOR.x + (side * corridorWidth) / 2, ROOM.height / 2, corridorZ], wall)
  }
  const door = new Group()
  door.position.set(doorRight, 0, frontZ)
  const steel = new MeshStandardMaterial({ color: 0x3c4a4c, roughness: 0.55, metalness: 0.3 })
  box([DOOR.width, DOOR.height, 0.04], [-DOOR.width / 2, DOOR.height / 2, 0], steel, door)
  box([0.03, 0.14, 0.05], [0.09 - DOOR.width, 1.0, -0.035], metal, door)
  room.add(door)

  // テレビ台
  const standZ = ROOM.backZ + ROOM.standDepth / 2 + 0.03
  box([2.1, 0.05, ROOM.standDepth], [0, ROOM.standHeight - 0.025, standZ], wood)
  box([2.1, 0.05, ROOM.standDepth], [0, 0.05, standZ], wood)
  for (const x of [-1.025, 0, 1.025]) {
    box([0.05, ROOM.standHeight - 0.05, ROOM.standDepth], [x, (ROOM.standHeight - 0.05) / 2, standZ], wood)
  }

  // ベッド（左の壁沿い）
  const bed = new Group()
  box([0.96, 0.22, 2.0], [-1.3, 0.11, -0.7], wood, bed)
  box([0.92, 0.2, 1.94], [-1.3, 0.32, -0.7], linen, bed)
  box([0.98, 0.1, 1.3], [-1.3, 0.45, -0.37], fabric, bed)
  const pillow = box([0.6, 0.12, 0.36], [-1.3, 0.47, -1.4], linen, bed)
  pillow.rotation.x = 0.12
  room.add(bed)

  // 枕元の電気スタンド
  const shadeColor = new Color(MOOD.lampColor)
  const shade = new MeshBasicMaterial({ color: shadeColor })
  const lampAt = [-1.35, 1.0, ROOM.backZ + 0.2] as const
  for (const [radius, height, y] of [[0.09, 0.02, 0.01], [0.01, 0.92, 0.47]] as const) {
    const part = new Mesh(new CylinderGeometry(radius, radius, height, 20), leather)
    part.position.set(lampAt[0], y, lampAt[2])
    room.add(part)
  }
  const lampShade = new Mesh(new CylinderGeometry(0.06, 0.1, 0.16, 24), shade)
  lampShade.position.set(...lampAt)
  room.add(lampShade)

  // 窓と半開きのカーテン（奥の壁の右側）
  // 遠方被害の後は、街並みの影の向こうで空が赤く燃える
  const fire = uniform(0)
  const skyline = hash(floorNode(uv().x.mul(11))).mul(0.16).add(0.1)
  const burning = step(skyline, uv().y).mul(float(1).sub(uv().y).pow(1.6)).mul(fire)
  const glassMaterial = new MeshBasicNodeMaterial()
  glassMaterial.colorNode = mix(color(MOOD.windowGlass), color(MOOD.fireColor), burning)
  const glass = new Mesh(new PlaneGeometry(WINDOW.width, WINDOW.height), glassMaterial)
  glass.position.set(WINDOW.x, WINDOW.y, ROOM.backZ + 0.01)
  room.add(glass)
  // 襲来の時だけ窓の絵を外し、外に立つものが見えるよう奥の夜空に替える
  const outside = new Mesh(new PlaneGeometry(2.4, 2.6), glassMaterial)
  outside.position.set(WINDOW.x + 0.5, WINDOW.y + 0.2, ROOM.backZ - 1.2)
  outside.visible = false
  room.add(outside)
  box([0.03, 0.9, 0.03], [1.4, 1.65, ROOM.backZ + 0.02], metal)
  for (let i = 0; i < 4; i++) {
    box([0.055, 1.1, 0.05], [1.12 + i * 0.05, 1.62, ROOM.backZ + 0.06 + (i % 2) * 0.02], fabric)
  }

  // 仕事帰りの小物: 鞄・ローテーブル・缶・コンビニ弁当
  const bag = box([0.4, 0.28, 0.12], [1.4, 0.14, -1.55], leather)
  bag.rotation.y = -0.5
  box([0.6, 0.03, 0.36], [0.85, 0.3, -1.15], wood)
  for (const [x, z] of [[0.6, -1.28], [1.1, -1.28], [0.6, -1.02], [1.1, -1.02]] as const) {
    box([0.03, 0.29, 0.03], [x, 0.145, z], wood)
  }
  box([0.2, 0.04, 0.14], [0.78, 0.335, -1.13], leather)
  const can = new Mesh(new CylinderGeometry(0.033, 0.033, 0.12, 20), metal)
  can.position.set(1.0, 0.375, -1.18)
  can.castShadow = true
  room.add(can)

  scene.add(room)

  const ambientSky = new Color(MOOD.ambientSky)
  const ambientGround = new Color(MOOD.ambientGround)
  const background = new Color(MOOD.background)
  const erosionTint = new Color(MOOD.erosionTint)
  const windowColor = new Color(MOOD.windowColor)
  const fireColor = new Color(MOOD.fireColor)
  const ambient = new HemisphereLight(MOOD.ambientSky, MOOD.ambientGround, MOOD.ambientIntensity)
  const windowLight = new PointLight(MOOD.windowColor, MOOD.windowIntensity, 4, 2)
  windowLight.position.set(1.4, 1.7, ROOM.backZ + 0.35)
  const lampLight = new PointLight(MOOD.lampColor, MOOD.lampIntensity, 3, 2)
  lampLight.position.set(lampAt[0] + 0.05, lampAt[1] + 0.05, lampAt[2] + 0.18)
  const corridorLight = new PointLight(MOOD.corridorColor, 0, 4.5, 2)
  corridorLight.position.set(DOOR.x + 0.2, 2.15, ROOM.frontZ + 1.5)
  scene.add(ambient, windowLight, lampLight, corridorLight)

  return {
    bed,
    update(atmosphere) {
      const { redness } = atmosphere
      fog.density = MOOD.fogDensity * atmosphere.fog
      fog.color.copy(background).lerp(erosionTint, redness * 0.12)
      ambient.intensity = MOOD.ambientIntensity * atmosphere.ambient
      ambient.color.copy(ambientSky).lerp(erosionTint, redness)
      ambient.groundColor.copy(ambientGround).lerp(erosionTint, redness * 0.3)
      lampLight.intensity = MOOD.lampIntensity * atmosphere.lamp
      shade.color.copy(shadeColor).multiplyScalar(0.03 + 0.97 * atmosphere.lamp)
      glass.visible = atmosphere.breakIn === null
      outside.visible = !glass.visible
      fire.value = atmosphere.fire
      windowLight.color.copy(windowColor).lerp(fireColor, atmosphere.fire)
      windowLight.intensity = MOOD.windowIntensity + (MOOD.fireIntensity - MOOD.windowIntensity) * atmosphere.fire
      door.rotation.y = atmosphere.door * 1.75
      corridorLight.intensity = MOOD.corridorIntensity * atmosphere.door
    },
  }
}
