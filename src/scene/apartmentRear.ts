import { CylinderGeometry, Group, Mesh, MeshStandardNodeMaterial, PlaneGeometry, type Texture } from 'three/webgpu'
import { addMesh, glow, type SurfaceLibrary, type Vec3, worldBox } from '../broadcast/kit.ts'
import { createCorridorLamp, createDoorstep, createFlatDoor, createRailing } from '../broadcast/models/corridor.ts'
import { createLettering } from '../broadcast/models/goods.ts'
import { OWN_ADDRESS } from '../broadcast/models/postOffice.ts'
import { type Brush, brush } from '../broadcast/models/props.ts'
import { addRod } from '../broadcast/models/street.ts'
import { createPicture } from '../broadcast/textures.ts'
import { roundedBox } from './shapes.ts'
import { HOME_LIGHT } from './townMood.ts'

/**
 * 灯荘の寸法（m）。原点は、createApartment と同じ、窓のある側の壁の中央の地面。
 * 部屋の玄関は裏（-Z）にあり、正面から見て左（-X）の外階段から、2階の廊下を奥（+X）まで進む
 */
export const FLATS = {
  half: 5.6,
  /** 玄関の並ぶ壁の位置と、廊下の手すりの位置 */
  back: -5,
  rail: -6.32,
  floor: 3.15,
  stairs: { left: -6.85, right: -5.65, foot: 0.3, top: -4.6, steps: 17 },
  /** 手前から順に、玄関の位置。最後が自室 */
  doors: [['201', -4.1], ['202', -1.35], ['203', 1.4], ['204', 4.15]],
  /** 廊下の天井の蛍光灯 */
  lamps: [-2.7, 2.8],
  ceiling: 6.12,
} as const

/** 外階段の、その位置での高さ。z は FLATS の座標 */
export function stairLevel(z: number): number {
  const { foot, top } = FLATS.stairs
  return FLATS.floor * Math.min(Math.max((foot - z) / (foot - top), 0), 1)
}

/** 鉄の外階段。段板の間は抜けていて、下の地面が見える。 */
function addStairs(parent: Group, library: SurfaceLibrary): void {
  const { left, right, foot, top, steps } = FLATS.stairs
  const steel = library.material('paintedMetal', 0x55605e, 0.4)
  const tread = library.material('paintedMetal', 0x7a807c, 0.5)
  const [middle, wide] = [(left + right) / 2, right - left]
  const [run, rise] = [(foot - top) / steps, FLATS.floor / steps]
  for (let i = 0; i < steps; i++) {
    const [y, z] = [rise * (i + 1), foot - run * (i + 0.5)]
    addMesh(parent, worldBox(wide - 0.1, 0.03, run + 0.03, 0.6), tread, [middle, y - 0.015, z])
    addMesh(parent, worldBox(wide - 0.1, 0.05, 0.012), steel, [middle, y - 0.03, z + run / 2 + 0.015])
  }
  const long = Math.hypot(foot - top, FLATS.floor)
  const slope = Math.atan2(FLATS.floor, foot - top)
  for (const x of [left + 0.03, right - 0.03]) addMesh(parent, worldBox(0.05, 0.24, long), steel, [x, FLATS.floor / 2 - 0.04, (foot + top) / 2], [slope, 0, 0])
  // 手すり。両側とも、段に沿って上がる
  for (const x of [left + 0.03, right - 0.03]) {
    for (const lift of [0.45, 0.9]) addRod(parent, [x, lift + rise, foot - run / 2], [x, FLATS.floor + lift, top], lift > 0.6 ? 0.021 : 0.012, steel)
    for (let i = 0; i <= steps; i += 2) {
      const z = foot - run * Math.min(i + 0.5, steps)
      const y = stairLevel(z)
      addRod(parent, [x, y, z], [x, y + 0.92, z], 0.013, steel)
    }
  }
}

/** すりガラス越しの台所。奥の電球と、窓辺に並ぶ物の影がにじむ */
function createKitchenPicture(): Texture {
  return createPicture(128, 136, 922, (ctx, w, h) => {
    ctx.fillStyle = '#6a4a24'
    ctx.fillRect(0, 0, w, h)
    const bulb = ctx.createRadialGradient(w * 0.36, h * 0.2, 4, w * 0.36, h * 0.2, w)
    bulb.addColorStop(0, '#ffe2a8')
    bulb.addColorStop(0.35, '#d99f55')
    bulb.addColorStop(1, 'rgba(70, 44, 20, 0)')
    ctx.fillStyle = bulb
    ctx.fillRect(0, 0, w, h)
    ctx.filter = 'blur(4px)'
    for (const [x, top, wide, tint] of [[0.12, 0.62, 0.11, '#31502f'], [0.27, 0.7, 0.13, '#5a2a18'], [0.62, 0.56, 0.1, '#24384a'], [0.76, 0.74, 0.2, '#6d6a5c']] as const) {
      ctx.fillStyle = tint
      ctx.fillRect(x * w, top * h, wide * w, h)
    }
    ctx.fillStyle = '#3a2814'
    ctx.fillRect(0, h * 0.94, w, h)
    ctx.filter = 'none'
  })
}

/** 玄関脇の、すりガラスの小窓と格子。lit は、中の台所に灯がついているか */
function addKitchenWindow(parent: Group, library: SurfaceLibrary, x: number, lit: boolean): void {
  const frame = library.material('paintedMetal', 0x5c6260, 0.4)
  const y = FLATS.floor + 1.5
  addMesh(parent, new PlaneGeometry(0.62, 0.66), lit ? glow(0xffffff, 0.5, createKitchenPicture()) : glow(0xe8b878, 0.012), [x, y, FLATS.back - 0.012], [0, Math.PI, 0]).castShadow = false
  for (const s of [-1, 1]) {
    addMesh(parent, worldBox(0.04, 0.74, 0.07), frame, [x + s * 0.33, y, FLATS.back - 0.03])
    addMesh(parent, worldBox(0.7, 0.04, 0.07), frame, [x, y + s * 0.35, FLATS.back - 0.03])
  }
  for (let i = -3; i <= 3; i++) addMesh(parent, worldBox(0.012, 0.66, 0.012), frame, [x + i * 0.085, y, FLATS.back - 0.07])
}

/** 階段の脇に立つ、8世帯ぶんの郵便受け。204 の札だけ、名前が書かれていない。正面は +Z、原点は足元 */
function createMailboxes(matte: Brush, gloss: Brush): Group {
  const stand = new Group()
  for (const x of [-0.56, 0.56]) gloss(stand, new CylinderGeometry(0.025, 0.025, 1.5, 10), 0x50585a, [x, 0.75, -0.04])
  gloss(stand, roundedBox([1.28, 0.62, 0.26], 0.01), 0x8a908c, [0, 1.24, 0])
  matte(stand, worldBox(1.4, 0.03, 0.42), 0x5a6062, [0, 1.6, 0.03])
  const names = ['101', '102', '103', '104', '201', '202', '203', '204']
  const owners = ['井上', '', '大塚', '木村', '', '長谷', '森下', '']
  names.forEach((name, i) => {
    const [x, y] = [-0.465 + (i % 4) * 0.31, i < 4 ? 1.09 : 1.39]
    gloss(stand, roundedBox([0.29, 0.28, 0.012], 0.004), 0xa8aca6, [x, y, 0.134])
    matte(stand, roundedBox([0.21, 0.026, 0.004], 0.002), 0x0a0b0b, [x, y + 0.07, 0.142])
    gloss(stand, roundedBox([0.02, 0.05, 0.02], 0.004), 0x6c7274, [x + 0.115, y - 0.06, 0.146])
    const label = new MeshStandardNodeMaterial({ map: createLettering([0.17, 0.07], '#b9b8ac', '#1d2224', [owners[i] ? `${name} ${owners[i]}` : name]), roughness: 0.8 })
    addMesh(stand, new PlaneGeometry(0.17, 0.07), label, [x - 0.02, y - 0.02, 0.1425])
  })
  return stand
}

/** 灯荘の、窓とは反対の側。外階段・2階の廊下と玄関・郵便受け・建物の名前の札。 */
export function createApartmentRear(library: SurfaceLibrary): Group {
  const rear = new Group()
  const [matte, gloss] = [brush(0.8), brush(0.45, 0.3)]
  const { half, back, rail, floor, stairs, doors, lamps, ceiling } = FLATS
  const concrete = library.material('concrete', 0x8c8b86)
  const steel = library.material('paintedMetal', 0x55605e, 0.4)
  addStairs(rear, library)

  // 2階の廊下と踊り場、雨よけの屋根
  const [left, right] = [stairs.left, half]
  addMesh(rear, worldBox(right - left, 0.18, back - rail + 0.06, 1.6), concrete, [(left + right) / 2, floor - 0.09, (back + rail) / 2])
  addMesh(rear, worldBox(-half - left, 0.18, stairs.top - back + 0.02, 1.6), concrete, [(left - half) / 2, floor - 0.09, (back + stairs.top) / 2])
  addMesh(rear, worldBox(right - left + 0.3, 0.12, back - rail + 0.4, 2.4), concrete, [(left + right) / 2, ceiling + 0.06, (back + rail) / 2 - 0.1])
  addMesh(rear, worldBox(right - left + 0.3, 0.2, 0.05), steel, [(left + right) / 2, ceiling + 0.08, rail - 0.32])
  for (const x of [left + 0.1, -2.6, 1.4, right - 0.1]) {
    addRod(rear, [x, 0, rail + 0.03], [x, floor - 0.18, rail + 0.03], 0.055, steel)
    addRod(rear, [x, floor, rail + 0.03], [x, ceiling, rail + 0.03], 0.035, steel)
  }
  const along = createRailing(library, right - left)
  along.position.set((left + right) / 2, floor, rail + 0.06)
  along.rotation.y = Math.PI / 2
  rear.add(along)
  for (const [x, from, to] of [[right - 0.06, back, rail], [left + 0.06, stairs.top, rail]] as const) {
    const side = createRailing(library, from - to)
    side.position.set(x, floor, (from + to) / 2)
    rear.add(side)
  }

  const tints = [0x6c7a78, 0x6c7a78, 0x6c7a78, 0x62706e]
  doors.forEach(([room, x], i) => {
    const door = createFlatDoor(library, room, tints[i]).object
    door.position.set(x, floor, back - 0.03)
    door.rotation.y = Math.PI
    rear.add(door)
    addKitchenWindow(rear, library, x + 1.42, i === 1)
    if (i === 3) return
    const spot = createDoorstep(library, i)
    spot.position.set(x - 0.86, floor, back - 0.2)
    rear.add(spot)
  })
  // 1階の玄関。廊下の床を庇にして、暗がりに並ぶ
  for (const [, x] of doors) addMesh(rear, roundedBox([0.86, 2, 0.05], 0.004, 1.2), library.material('paintedMetal', 0x5a6664, 0.25), [x, 1, back - 0.02])
  for (const x of lamps) {
    const lamp = createCorridorLamp(library, 2.2)
    lamp.traverse((part) => {
      if (part instanceof Mesh && part.material instanceof MeshStandardNodeMaterial && part.material.emissive.getHex() > 0) part.material.userData[HOME_LIGHT] = true
    })
    lamp.position.set(x, ceiling, (back + rail) / 2)
    lamp.rotation.y = Math.PI / 2
    rear.add(lamp)
  }

  // 階段の上がり口の、郵便受けと、建物の名前
  const boxes = createMailboxes(matte, gloss)
  boxes.position.set(stairs.left - 0.62, 0, 1.5)
  boxes.rotation.y = 0.75
  rear.add(boxes)
  const board = (at: Vec3, size: readonly [number, number], lines: readonly string[], ground: string, ink: string): void => {
    matte(rear, roundedBox([size[0] + 0.05, size[1] + 0.05, 0.03], 0.006), 0x3c4040, at)
    addMesh(rear, new PlaneGeometry(...size), new MeshStandardNodeMaterial({ map: createLettering(size, ground, ink, lines), roughness: 0.6 }), [at[0], at[1], at[2] + 0.018])
  }
  board([-3.7, 2.62, 0.05], [1.5, 0.42], ['灯　荘'], '#aeb0a4', '#1e2a28')
  board([-3.29, 2.2, 0.05], [0.9, 0.2], [OWN_ADDRESS[0]], '#1c3f74', '#c2c6c4')
  return rear
}
