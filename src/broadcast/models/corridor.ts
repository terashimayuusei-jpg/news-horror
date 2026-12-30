import { CylinderGeometry, Group, PlaneGeometry, SphereGeometry } from 'three/webgpu'
import { roundedBox, turned } from '../../scene/shapes.ts'
import { addMesh, glow, markDynamic, mergeStatic, type SurfaceLibrary, worldBox } from '../kit.ts'
import { createPicture } from '../textures.ts'
import { brush } from './props.ts'
import { addRod } from './street.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 玄関ドアの寸法（m）。slot は郵便受けの口の高さと大きさ */
export const FLAT_DOOR = { width: 0.86, height: 2, slot: { y: 0.98, width: 0.27, height: 0.07 } } as const

export interface FlatDoor {
  /** 原点は床で、ドアの面の中央。正面は +Z */
  object: Group
  /** 郵便受けの蓋の開き（0〜1）。上の縁を軸に、外へ持ち上がる */
  lift(open: number): void
}

/** 古い集合住宅の玄関。ドア・部屋番号・呼び鈴・電気のメーター。 */
export function createFlatDoor(library: SurfaceLibrary, room: string, tint: number): FlatDoor {
  const object = new Group()
  const steel = library.material('paintedMetal', tint, 0.25)
  const frame = library.material('paintedMetal', 0x6f7472, 0.3)
  const metal = brush(0.32, 0.7)
  const matte = brush(0.7)
  const { width: w, height: h, slot } = FLAT_DOOR
  addMesh(object, roundedBox([w, h, 0.04], 0.004, 1.2), steel, [0, h / 2, 0])
  for (const s of [-1, 1]) {
    addMesh(object, roundedBox([0.06, h + 0.06, 0.1], 0.005, 1.2), frame, [s * (w / 2 + 0.03), (h + 0.06) / 2, 0])
    addMesh(object, roundedBox([0.012, h - 0.34, 0.006], 0.002), steel, [s * 0.3, h / 2, 0.022])
  }
  addMesh(object, roundedBox([w + 0.12, 0.06, 0.1], 0.005, 1.2), frame, [0, h + 0.03, 0])
  addMesh(object, worldBox(w, 0.012, 0.1), frame, [0, 0.006, 0.01])
  // 郵便受けの枠と、暗い口。蓋は、上の縁で留まる
  for (const s of [-1, 1]) {
    metal(object, roundedBox([slot.width + 0.05, 0.016, 0.016], 0.004), 0xa8acae, [0, slot.y + s * (slot.height / 2 + 0.008), 0.026])
    metal(object, roundedBox([0.016, slot.height + 0.03, 0.016], 0.004), 0xa8acae, [s * (slot.width / 2 + 0.013), slot.y, 0.026])
  }
  matte(object, new PlaneGeometry(slot.width, slot.height), 0x040404, [0, slot.y, 0.0215])
  // 取っ手・鍵穴・覗き穴
  const knobX = w / 2 - 0.09
  metal(object, roundedBox([0.05, 0.2, 0.01], 0.004), 0xb4b7b8, [knobX, 1.0, 0.025])
  metal(object, turned([[0.016, 0], [0.014, 0.02], [0.013, 0.034], [0.026, 0.044], [0.03, 0.058], [0.024, 0.072], [0, 0.076]], 28), 0xb4b7b8, [knobX, 1.03, 0.028], [Math.PI / 2, 0, 0])
  matte(object, roundedBox([0.004, 0.012, 0.002], 0.001), 0x0a0a0a, [knobX, 0.94, 0.031])
  metal(object, turned([[0.014, 0], [0.014, 0.004], [0.008, 0.006], [0.007, 0.002]], 20), 0x9a9da0, [0, 1.5, 0.02], [Math.PI / 2, 0, 0])
  matte(object, new CylinderGeometry(0.007, 0.007, 0.003, 14), 0x08090a, [0, 1.5, 0.022], [Math.PI / 2, 0, 0])
  // 部屋番号の札と、名前のない表札
  const plate = createPicture(256, 160, Number(room), (ctx, pw, ph) => {
    ctx.fillStyle = '#a9aca8'
    ctx.fillRect(0, 0, pw, ph)
    ctx.fillStyle = '#23282a'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 104px ${JP_FONT}`
    ctx.fillText(room, pw / 2, ph * 0.54)
  })
  const label = glow(0x000000, 0, plate)
  label.color.set(0xd8d8d4)
  label.roughness = 0.6
  addMesh(object, new PlaneGeometry(0.16, 0.1), label, [0, 1.72, 0.0225])
  const side = -w / 2 - 0.24
  matte(object, roundedBox([0.17, 0.07, 0.014], 0.004), 0xa8a496, [side, 1.62, 0.0])
  matte(object, roundedBox([0.15, 0.05, 0.004], 0.002), 0xb6b3a6, [side, 1.62, 0.008])
  // 呼び鈴
  matte(object, roundedBox([0.075, 0.115, 0.022], 0.008), 0x9c988a, [side, 1.36, 0.004])
  matte(object, roundedBox([0.032, 0.022, 0.006], 0.003), 0x55524a, [side, 1.33, 0.016])
  // 電気のメーターと、床へ下りる管
  const meterX = w / 2 + 0.34
  matte(object, roundedBox([0.24, 0.34, 0.09], 0.02), 0x8d9290, [meterX, 1.72, 0.03])
  metal(object, turned([[0.082, 0], [0.082, 0.03], [0.07, 0.052], [0, 0.058]], 32), 0x5c6466, [meterX, 1.77, 0.074], [Math.PI / 2, 0, 0])
  matte(object, new CylinderGeometry(0.062, 0.062, 0.002, 28), 0xb4b6ae, [meterX, 1.77, 0.131], [Math.PI / 2, 0, 0])
  matte(object, roundedBox([0.07, 0.016, 0.003], 0.001), 0x16181a, [meterX, 1.785, 0.133])
  for (const dx of [-0.05, 0.05]) addRod(object, [meterX + dx, 0, 0.01], [meterX + dx, 1.56, 0.01], 0.011, frame)
  mergeStatic(object)

  const flap = new Group()
  metal(flap, roundedBox([slot.width - 0.006, slot.height - 0.004, 0.005], 0.002), 0x9fa3a5, [0, -slot.height / 2, 0])
  metal(flap, roundedBox([slot.width - 0.05, 0.006, 0.005], 0.002), 0x7f8486, [0, -slot.height + 0.014, 0.004])
  mergeStatic(flap)
  flap.position.set(0, slot.y + slot.height / 2, 0.028)
  object.add(markDynamic(flap))
  return {
    object,
    lift(open) {
      flap.rotation.x = -open * 1.25
    },
  }
}

/** 廊下の手すり。長さは Z 方向、原点は床。 */
export function createRailing(library: SurfaceLibrary, length: number): Group {
  const railing = new Group()
  const concrete = library.material('weathered', 0xa9a79e)
  const steel = library.material('paintedMetal', 0x6a7474, 0.4)
  addMesh(railing, worldBox(0.12, 0.42, length, 2.2), concrete, [0, 0.21, 0])
  addMesh(railing, roundedBox([0.07, 0.045, length], 0.012, 1.2), steel, [0, 1.16, 0])
  addMesh(railing, roundedBox([0.045, 0.03, length], 0.006, 1.2), steel, [0, 0.52, 0])
  for (let z = -length / 2 + 0.06; z < length / 2; z += 0.125) addMesh(railing, worldBox(0.014, 0.62, 0.014), steel, [0, 0.83, z])
  return railing
}

/** 天井の、裸の蛍光灯。原点は天井。 */
export function createCorridorLamp(library: SurfaceLibrary, lit: number): Group {
  const lamp = new Group()
  addMesh(lamp, roundedBox([0.1, 0.05, 0.68], 0.01), library.material('paintedMetal', 0xa9aca6), [0, -0.025, 0]).castShadow = false
  addMesh(lamp, new CylinderGeometry(0.015, 0.015, 0.58, 14), glow(0xe8f4ea, lit), [0, -0.068, 0], [Math.PI / 2, 0, 0]).castShadow = false
  return lamp
}

/** 玄関先に置かれた、暮らしの物。kind で中身が変わる。原点は床。 */
export function createDoorstep(library: SurfaceLibrary, kind: number): Group {
  const spot = new Group()
  const [matte, gloss] = [brush(0.8), brush(0.4)]
  if (kind % 3 === 0) {
    // 傘立てと傘
    metalBucket(spot)
    for (const [x, z, tint, lean] of [[-0.03, 0.02, 0x24344c, 0.08], [0.04, -0.02, 0x6a2426, -0.1]] as const) {
      gloss(spot, new CylinderGeometry(0.02, 0.008, 0.62, 10), tint, [x, 0.42, z], [0, 0, lean])
      matte(spot, new CylinderGeometry(0.009, 0.009, 0.14, 8), 0x2a1c12, [x - lean * 0.38, 0.79, z], [0, 0, lean])
    }
  } else if (kind % 3 === 1) {
    // 枯れかけた鉢植え
    gloss(spot, turned([[0, 0], [0.085, 0], [0.12, 0.17], [0.13, 0.18], [0.128, 0.2], [0.11, 0.2], [0.108, 0.17], [0, 0.165]], 28), 0x8a4a30, [0, 0, 0])
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4
      matte(spot, new SphereGeometry(1, 8, 6).scale(0.024, 0.004, 0.09), i % 3 ? 0x40582c : 0x6e6030, [Math.sin(a) * 0.06, 0.24 + (i % 4) * 0.035, Math.cos(a) * 0.06], [-0.5 - (i % 3) * 0.2, a, 0])
    }
  } else {
    // 畳んだ段ボールと、空き瓶のケース
    addMesh(spot, roundedBox([0.03, 0.62, 0.5], 0.004, 0.8), library.material('cardboard', 0xb09468), [-0.05, 0.31, 0], [0, 0, 0.09])
    matte(spot, roundedBox([0.24, 0.24, 0.34], 0.012), 0xa86a18, [0.14, 0.12, 0])
    for (let i = 0; i < 6; i++) gloss(spot, new CylinderGeometry(0.013, 0.03, 0.26, 12), 0x2c4a30, [0.09 + (i % 2) * 0.1, 0.23, -0.1 + Math.floor(i / 2) * 0.1])
  }
  return spot

  function metalBucket(parent: Group): void {
    gloss(parent, turned([[0, 0], [0.09, 0], [0.1, 0.36], [0.106, 0.37], [0.1, 0.38], [0.094, 0.36], [0.085, 0.02], [0, 0.018]], 24), 0x4c5658, [0, 0, 0])
  }
}
