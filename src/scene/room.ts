import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  FogExp2,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  type Scene,
} from 'three/webgpu'

/** 単位はメートル。TV は奥の壁（-Z 側）に置く。 */
export const ROOM = {
  width: 3.6,
  height: 2.4,
  backZ: -2.2,
  frontZ: 2.0,
  standHeight: 0.42,
  standDepth: 0.42,
} as const

const MOOD = {
  background: 0x030407,
  fogDensity: 0.09,
  ambientSky: 0x36445e,
  ambientGround: 0x0c0907,
  ambientIntensity: 1.6,
  windowColor: 0x6b8fc9,
  windowIntensity: 0.5,
  windowGlass: 0x141f33,
} as const

export function createRoom(scene: Scene): void {
  scene.background = new Color(MOOD.background)
  scene.fog = new FogExp2(MOOD.background, MOOD.fogDensity)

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
  ): Mesh => {
    const mesh = new Mesh(new BoxGeometry(...size), material)
    mesh.position.set(...position)
    mesh.castShadow = true
    mesh.receiveShadow = true
    room.add(mesh)
    return mesh
  }

  const depth = ROOM.frontZ - ROOM.backZ
  const midZ = (ROOM.frontZ + ROOM.backZ) / 2
  const t = 0.1
  box([ROOM.width, t, depth], [0, -t / 2, midZ], floor)
  box([ROOM.width, t, depth], [0, ROOM.height + t / 2, midZ], wall)
  box([ROOM.width, ROOM.height, t], [0, ROOM.height / 2, ROOM.backZ - t / 2], wall)
  box([ROOM.width, ROOM.height, t], [0, ROOM.height / 2, ROOM.frontZ + t / 2], wall)
  for (const side of [-1, 1]) {
    box([t, ROOM.height, depth], [side * (ROOM.width / 2 + t / 2), ROOM.height / 2, midZ], wall)
  }

  // テレビ台
  const standZ = ROOM.backZ + ROOM.standDepth / 2 + 0.03
  box([2.1, 0.05, ROOM.standDepth], [0, ROOM.standHeight - 0.025, standZ], wood)
  box([2.1, 0.05, ROOM.standDepth], [0, 0.05, standZ], wood)
  for (const x of [-1.025, 0, 1.025]) {
    box([0.05, ROOM.standHeight - 0.05, ROOM.standDepth], [x, (ROOM.standHeight - 0.05) / 2, standZ], wood)
  }

  // ベッド（左の壁沿い）
  box([0.96, 0.22, 2.0], [-1.3, 0.11, -0.7], wood)
  box([0.92, 0.2, 1.94], [-1.3, 0.32, -0.7], linen)
  box([0.98, 0.1, 1.3], [-1.3, 0.45, -0.37], fabric)
  const pillow = box([0.6, 0.12, 0.36], [-1.3, 0.47, -1.4], linen)
  pillow.rotation.x = 0.12

  // 窓と半開きのカーテン（奥の壁の右側）
  const glass = new Mesh(
    new PlaneGeometry(0.55, 0.9),
    new MeshBasicMaterial({ color: MOOD.windowGlass }),
  )
  glass.position.set(1.4, 1.65, ROOM.backZ + 0.01)
  room.add(glass)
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

  scene.add(new HemisphereLight(MOOD.ambientSky, MOOD.ambientGround, MOOD.ambientIntensity))
  const windowLight = new PointLight(MOOD.windowColor, MOOD.windowIntensity, 4, 2)
  windowLight.position.set(1.4, 1.7, ROOM.backZ + 0.35)
  scene.add(windowLight)
}
