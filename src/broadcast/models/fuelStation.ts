import { BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardNodeMaterial, PlaneGeometry, type Texture } from 'three/webgpu'
import { createRelief, pipe, roundedBox, turned } from '../../scene/shapes.ts'
import { addMesh, glow, loft, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture } from '../textures.ts'
import { createPressedHand } from './pressedHand.ts'
import { type Brush, brush, tinted } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

const printed = (map: Texture): MeshStandardNodeMaterial => new MeshStandardNodeMaterial({ map, roughness: 0.6, side: DoubleSide })

/** 1行ずつ、大きさと色を変えて書いた札。 */
function placard(width: number, height: number, background: string, lines: readonly { text: string; at: number; size: number; ink: string }[]): Texture {
  return createPicture(width, height, 11, (ctx, w, h) => {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, w, h)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const { text, at, size, ink } of lines) {
      ctx.fillStyle = ink
      ctx.font = `900 ${size * h}px ${JP_FONT}`
      ctx.fillText(text, w / 2, at * h, w * 0.92)
    }
  })
}

/** 灯油の容器の寸法（m）。幅・高さ・奥行き */
export const CAN = { width: 0.34, height: 0.34, depth: 0.19 } as const

/** 樹脂の色。光が透けて、灯油の入っている所だけ濃く見える */
const resinAt = (y: number): Color => new Color(0xb52a20).lerp(new Color(0x82170f), y < 0.225 ? 0.55 : 0).multiplyScalar(0.86 + y * 0.42)

/** 赤い灯油の容器を作る関数。何個作っても、材質と札は共有する。原点は底の中央で、正面は +Z。 */
export function createFuelCans(): { resin: Brush; can: () => Group } {
  const resin = brush(0.36)
  const label = printed(placard(512, 150, '#b9b3a5', [{ text: '灯油　火気厳禁', at: 0.53, size: 0.56, ink: '#b01414' }]))
  const { width, height, depth } = CAN
  return {
    resin,
    can() {
      const can = new Group()
      const body = roundedBox([width, height, depth], 0.026)
      resin(can, body.translate(0, height / 2, 0), (_, y) => resinAt(y))
      // 胴の角に沿う補強と、肩の段
      for (const s of [-1, 1]) {
        for (const x of [-1, 1]) resin(can, roundedBox([0.01, height - 0.09, 0.008], 0.003), 0xa81c15, [x * (width / 2 - 0.022), height / 2, s * (depth / 2 + 0.001)])
        resin(can, pipe([[s * 0.088, height - 0.008, 0], [s * 0.087, height + 0.035, 0], [s * 0.07, height + 0.068, 0], [0, height + 0.074, 0]], 0.0155, 14, 12), 0xb8221a)
      }
      // 給油口の太い蓋と、空気抜きの小さな蓋。縁には滑り止めの筋
      for (const [x, r, tall] of [[-0.128, 0.03, 0.034], [0.136, 0.016, 0.022]] as const) {
        resin(can, new CylinderGeometry(r * 0.95, r * 1.06, 0.022, 24), 0xb8221a, [x, height + 0.006, 0])
        resin(can, turned([[r * 1.06, 0], [r * 1.04, tall - 0.004], [r * 0.92, tall], [0, tall]], 28), 0xaaa79d, [x, height + 0.016, 0])
        for (let k = 0; k < 18; k++) resin(can, worldBox(0.0022, tall * 0.72, 0.003), 0x8f8c84, [x + Math.sin((k / 18) * Math.PI * 2) * r * 1.055, height + 0.016 + tall * 0.42, Math.cos((k / 18) * Math.PI * 2) * r * 1.055], [0, (k / 18) * Math.PI * 2, 0])
      }
      addMesh(can, new PlaneGeometry(0.2, 0.058), label, [0, 0.058, depth / 2 + 0.0008])
      return can
    },
  }
}

export interface TankHand {
  /** 容器と同じ座標。正面の面に重なる */
  object: Group
}

/** ANM-72: 容器の樹脂を、内側から押す片手。角に寄せ、指の形がかろうじて分かるだけ浮かせる。動かない。 */
export function createTankHand(resin: Brush): TankHand {
  const object = new Group()
  const [x, y] = [0.052, 0.17]
  const relief = createPressedHand({ cell: 0.0024, left: false, turn: -0.34, scale: 0.72 }).toNonIndexed()
  // 平らな所は容器の面に任せ、盛り上がった所だけを重ねる
  const [position, normal] = [relief.getAttribute('position'), relief.getAttribute('normal')]
  const [points, normals]: [number[], number[]] = [[], []]
  for (let i = 0; i < position.count; i += 3) {
    if (Math.max(position.getZ(i), position.getZ(i + 1), position.getZ(i + 2)) < 0.0005) continue
    for (let k = i; k < i + 3; k++) {
      points.push(position.getX(k), position.getY(k), position.getZ(k))
      normals.push(normal.getX(k), normal.getY(k), normal.getZ(k))
    }
  }
  relief.dispose()
  const raised = new BufferGeometry()
  raised.setAttribute('position', new Float32BufferAttribute(points, 3))
  raised.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  // 胴の広い面は、上下の縁の色をつないだ濃淡になっている。同じ濃淡に揃える
  const [low, high] = [0.026, CAN.height - 0.026]
  const [dark, light] = [resinAt(low), resinAt(high)]
  const sample = resin(new Group(), tinted(raised, 0xffffff), (_, v) => dark.clone().lerp(light, (v + y - low) / (high - low)))
  const hand = new Mesh(sample.geometry, sample.material)
  hand.position.set(x, y, CAN.depth / 2 - 0.0001)
  hand.scale.z = 0.5
  hand.castShadow = true
  hand.receiveShadow = true
  object.add(hand)
  return { object }
}

/** 灯油の計量機。原点は島の上面。 */
export function createKeroseneDispenser(library: SurfaceLibrary): Group {
  const machine = new Group()
  const paint = brush(0.4)
  const rubber = brush(0.75)
  const metal = brush(0.32, 0.6)
  const relief = createRelief(72)
  paint(machine, roundedBox([0.72, 1.32, 0.46], 0.03), (x, y, z) => new Color(0xb4b8b6).multiplyScalar(1 - 0.24 * Math.max(0, -0.42 - y) - 0.035 * relief(x * 6, y * 3 + z * 6)), [0, 0.72, 0])
  rubber(machine, roundedBox([0.68, 0.08, 0.42], 0.01), 0x26292b, [0, 0.04, 0])
  paint(machine, roundedBox([0.78, 0.3, 0.52], 0.04), 0x1f57a6, [0, 1.53, 0])
  addMesh(machine, new PlaneGeometry(0.64, 0.22), printed(placard(640, 220, '#1f57a6', [{ text: '灯　油', at: 0.54, size: 0.72, ink: '#c4c8c6' }])), [0, 1.53, 0.2612])
  // 表示部。奥まった黒い窓に、量と金額が並ぶ
  rubber(machine, roundedBox([0.58, 0.34, 0.03], 0.012), 0x1d2123, [0, 1.17, 0.222])
  const digits = createPicture(640, 352, 12, (ctx, w, h) => {
    ctx.fillStyle = '#0b1411'
    ctx.fillRect(0, 0, w, h)
    for (const [row, [name, value, unit]] of ([['金額', '1,980', '円'], ['数量', '18.00', 'L']] as const).entries()) {
      const y = h * (0.28 + row * 0.46)
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      ctx.fillStyle = '#8fb09c'
      ctx.font = `700 40px ${JP_FONT}`
      ctx.fillText(name, 26, y)
      ctx.fillText(unit, w - 62, y + 18)
      ctx.textAlign = 'right'
      ctx.fillStyle = '#b4f0c8'
      ctx.font = `900 112px ${JP_FONT}`
      ctx.fillText(value, w - 78, y + 4)
    }
  })
  const lit = glow(0xffffff, 0.55, digits)
  lit.roughness = 0.9
  addMesh(machine, new PlaneGeometry(0.52, 0.286), lit, [0, 1.17, 0.2378]).castShadow = false
  // 点検の扉・通気口・注意書き
  for (const x of [-0.3, 0.3]) rubber(machine, worldBox(0.004, 0.62, 0.004), 0x70777a, [x, 0.48, 0.2295])
  for (const y of [0.17, 0.79]) rubber(machine, worldBox(0.604, 0.004, 0.004), 0x70777a, [0, y, 0.2295])
  for (let i = 0; i < 6; i++) rubber(machine, worldBox(0.24, 0.008, 0.004), 0x3a3e40, [-0.1, 0.23 + i * 0.021, 0.2305])
  addMesh(machine, new PlaneGeometry(0.3, 0.15), printed(placard(512, 256, '#a9a598', [{ text: '火気厳禁', at: 0.38, size: 0.42, ink: '#b01c1c' }, { text: 'エンジン停止', at: 0.78, size: 0.22, ink: '#26282a' }])), [-0.1, 0.6, 0.232])
  // 横のノズル掛けと、輪になって垂れるホース
  rubber(machine, roundedBox([0.07, 0.3, 0.16], 0.016), 0x1c1f21, [0.385, 1.06, 0.05])
  metal(machine, pipe([[0.44, 0.93, 0.05], [0.44, 1, 0.052], [0.442, 1.08, 0.06], [0.445, 1.13, 0.085]], 0.012, 14, 12), 0xb6babc)
  paint(machine, loft([{ center: [0.445, 1.1, 0.07], rx: 0.02, rz: 0.022 }, { center: [0.445, 1.17, 0.09], rx: 0.025, rz: 0.034 }, { center: [0.445, 1.24, 0.1], rx: 0.02, rz: 0.024 }], 0.4, 0, 20), 0x1f57a6)
  rubber(machine, pipe([[0.445, 1.24, 0.1], [0.47, 1.32, 0.12], [0.55, 1.24, 0.14], [0.58, 0.8, 0.12], [0.56, 0.36, 0.08], [0.49, 0.24, 0.02], [0.43, 0.42, -0.05], [0.4, 0.95, -0.09], [0.37, 1.3, -0.1]], 0.0145, 90, 10), 0x15171a)
  addMesh(machine, worldBox(0.03, 0.05, 0.05), library.material('paintedMetal', 0x8c9092, 0.5), [0.37, 1.31, -0.1])
  return machine
}

/** 車の給油機。左右に3本ずつノズルが掛かる。原点は島の上面。 */
export function createPetrolPump(library: SurfaceLibrary): Group {
  const pump = new Group()
  const paint = brush(0.4)
  const rubber = brush(0.7)
  addMesh(pump, roundedBox([0.95, 1.5, 0.5], 0.03, 1), library.material('paintedMetal', 0xd9dbd8), [0, 0.75, 0])
  paint(pump, roundedBox([1.02, 0.42, 0.56], 0.04), 0xc23a22, [0, 1.72, 0])
  rubber(pump, roundedBox([0.62, 0.36, 0.02], 0.01), 0x15191b, [-0.1, 1.24, 0.252])
  addMesh(pump, new PlaneGeometry(0.86, 0.26), printed(placard(640, 194, '#c23a22', [{ text: '北丸石油', at: 0.54, size: 0.68, ink: '#fbf6ea' }])), [0, 1.72, 0.2815])
  for (const [i, tone] of [0xc23a22, 0xd8a21c, 0x2a8a4c].entries()) {
    const x = -0.3 + i * 0.22
    rubber(pump, roundedBox([0.13, 0.28, 0.06], 0.014), 0x1b1e20, [x, 0.82, 0.27])
    paint(pump, loft([{ center: [x, 0.74, 0.33], rx: 0.022, rz: 0.022 }, { center: [x, 0.86, 0.335], rx: 0.028, rz: 0.034 }, { center: [x, 0.95, 0.31], rx: 0.02, rz: 0.02 }], 0.4, 0, 16), tone)
    rubber(pump, pipe([[x, 0.95, 0.31], [x + 0.03, 1.02, 0.36], [x + 0.05, 0.7, 0.42], [x + 0.04, 0.26, 0.38], [x, 0.18, 0.3], [x - 0.01, 0.4, 0.262]], 0.013, 50, 8), 0x15171a)
  }
  return pump
}

/** 価格を掲げた、背の高い看板。原点は地面。 */
export function createPriceSign(library: SurfaceLibrary): Group {
  const sign = new Group()
  const steel = library.material('paintedMetal', 0x9aa0a2, 0.5)
  for (const s of [-1, 1]) addMesh(sign, new CylinderGeometry(0.055, 0.055, 4.4, 16), steel, [s * 0.62, 2.2, 0])
  addMesh(sign, roundedBox([1.62, 2.7, 0.2], 0.03, 1), library.material('paintedMetal', 0xe2e3df), [0, 2.95, 0])
  const map = createPicture(640, 1056, 13, (ctx, w, h) => {
    ctx.fillStyle = '#c23a22'
    ctx.fillRect(0, 0, w, h * 0.2)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#fbf6ea'
    ctx.font = `900 118px ${JP_FONT}`
    ctx.fillText('北丸石油', w / 2, h * 0.105, w * 0.9)
    for (const [i, [name, price, ground]] of ([['レギュラー', '168', '#16324e'], ['軽油', '147', '#16324e'], ['灯油 18L', '1980', '#1f57a6']] as const).entries()) {
      const top = h * (0.215 + i * 0.262)
      ctx.fillStyle = ground
      ctx.fillRect(14, top, w - 28, h * 0.25)
      ctx.fillStyle = '#e9eef2'
      ctx.font = `800 62px ${JP_FONT}`
      ctx.fillText(name, w / 2, top + h * 0.05)
      ctx.fillStyle = '#ffe27a'
      ctx.font = `900 158px ${JP_FONT}`
      ctx.fillText(price, w / 2, top + h * 0.162)
    }
  })
  const face = printed(map)
  face.emissiveMap = map
  face.emissive.set(0xffffff)
  face.emissiveIntensity = 0.16
  addMesh(sign, new PlaneGeometry(1.52, 2.5), face, [0, 2.95, 0.102])
  addMesh(sign, roundedBox([1.7, 0.26, 0.6], 0.03, 1), library.material('concrete', 0xa8a69e), [0, 0.13, 0])
  return sign
}

/** 給油所の事務所。ガラス張りの正面が +Z を向く。原点は正面下端の中央。 */
export function createStationShop(library: SurfaceLibrary): Group {
  const shop = new Group()
  const wall = library.material('paintedMetal', 0xe2e2dc)
  const frame = library.material('paintedMetal', 0x575c5f, 0.5)
  const [w, h] = [7.2, 3]
  addMesh(shop, worldBox(w, h, 4, 2.2), wall, [0, h / 2, -2.06])
  addMesh(shop, roundedBox([w + 0.4, 0.62, 0.5], 0.03, 1), library.material('paintedMetal', 0xc23a22), [0, h + 0.05, 0.1])
  addMesh(shop, new PlaneGeometry(3.2, 0.46), printed(placard(1024, 147, '#c23a22', [{ text: 'オイル　タイヤ　洗車', at: 0.54, size: 0.62, ink: '#fbf6ea' }])), [-1.4, h + 0.05, 0.3525])
  // 店の中。棚に並ぶオイル缶とカウンターが、ガラス越しに見える
  const inside = createPicture(1024, 440, 14, (ctx, iw, ih, random) => {
    const g = ctx.createLinearGradient(0, 0, 0, ih)
    g.addColorStop(0, '#e8e2cf')
    g.addColorStop(1, '#8d8674')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, iw, ih)
    ctx.fillStyle = '#fffbea'
    for (const x of [90, 420, 760]) ctx.fillRect(x, 18, 190, 14)
    for (const x of [40, 330]) {
      ctx.fillStyle = '#6d6a62'
      ctx.fillRect(x, 96, 250, 290)
      for (let row = 0; row < 4; row++) {
        for (let k = 0; k < 9; k++) {
          ctx.fillStyle = ['#b8382a', '#28598f', '#d0a02c', '#dadad2', '#2f7a50'][Math.floor(random() * 5)]
          ctx.fillRect(x + 10 + k * 26, 112 + row * 70, 21, 44)
        }
        ctx.fillStyle = '#3c3a36'
        ctx.fillRect(x, 158 + row * 70, 250, 7)
      }
    }
    ctx.fillStyle = '#7a5c3e'
    ctx.fillRect(650, 250, 340, 190)
    ctx.fillStyle = '#26292c'
    ctx.fillRect(730, 196, 84, 58)
  })
  const window = glow(0xffffff, 0.5, inside)
  window.roughness = 0.16
  addMesh(shop, new PlaneGeometry(5, 2.15), window, [-0.8, 1.35, 0.01]).castShadow = false
  for (const x of [-3.3, -2.05, -0.8, 0.45, 1.7]) addMesh(shop, worldBox(0.06, 2.25, 0.09), frame, [x, 1.35, 0.03])
  for (const y of [0.26, 2.44]) addMesh(shop, worldBox(5.06, 0.07, 0.09), frame, [-0.8, y, 0.03])
  // 整備場のシャッター
  addMesh(shop, worldBox(1.5, 2.3, 0.05, 2.2), library.material('shutter', 0xb4b9b8), [2.7, 1.2, 0.02])
  for (const s of [-1, 1]) addMesh(shop, worldBox(0.08, 2.4, 0.12), frame, [2.7 + s * 0.78, 1.2, 0.04])
  return shop
}

/** 島を覆う屋根。原点は地面で、柱は島の中央に立つ。 */
export function createCanopy(library: SurfaceLibrary, [w, d]: readonly [number, number], columns: readonly Vec3[]): Group {
  const canopy = new Group()
  const white = library.material('paintedMetal', 0xdfe1de)
  const y = 4.3
  addMesh(canopy, worldBox(w, 0.12, d, 1.6), white, [0, y, 0])
  for (const s of [-1, 1]) {
    addMesh(canopy, roundedBox([w + 0.1, 0.62, 0.12], 0.02, 1), library.material('paintedMetal', 0xc23a22), [0, y + 0.22, (s * d) / 2])
    addMesh(canopy, roundedBox([0.12, 0.62, d + 0.1], 0.02, 1), library.material('paintedMetal', 0xc23a22), [(s * w) / 2, y + 0.22, 0])
  }
  for (const [x, , z] of columns) {
    addMesh(canopy, roundedBox([0.3, y, 0.3], 0.03, 1), white, [x, y / 2, z])
    addMesh(canopy, roundedBox([0.33, 0.7, 0.33], 0.03, 1), library.material('paintedMetal', 0xc89a1c), [x, 0.4, z])
  }
  const lamp = glow(0xf6f9ff, 2.2)
  for (let x = -w / 2 + 1.2; x < w / 2; x += 2.2) for (const z of [-d / 4, d / 4]) addMesh(canopy, worldBox(1.1, 0.04, 0.32), lamp, [x, y - 0.075, z]).castShadow = false
  return canopy
}
