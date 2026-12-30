import { Color, CylinderGeometry, Group, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, glow, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { createCeilingPanel } from './library.ts'
import { createStove } from './livingRoom.ts'
import { brush } from './props.ts'
import { createTruck, type VehiclePaints } from './vehicles.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 倉庫の中の寸法（m）。door は、奥の壁に開いた扉の左右の端と高さ */
export const HALL = { left: -5.2, right: 5.2, back: -9, front: 7, height: 5.4, door: { from: -1.7, to: 2.7, height: 4 }, burnt: { x: -0.25, z: -1.5 } } as const

/** 消火器。原点は底の中央。 */
export function createExtinguisher(): Group {
  const object = new Group()
  const [gloss, steel, matte] = [brush(0.3), brush(0.3, 0.7), brush(0.8)]
  gloss(object, turned([[0, 0.004], [0.074, 0.004], [0.08, 0.016], [0.08, 0.33], [0.068, 0.375], [0.036, 0.405], [0.026, 0.42], [0, 0.42]], 32), 0xa31912)
  gloss(object, new CylinderGeometry(0.0808, 0.0808, 0.13, 32, 1, true), 0xb4aea0, [0, 0.2, 0])
  steel(object, new CylinderGeometry(0.02, 0.024, 0.05, 16), 0x9a9ea0, [0, 0.44, 0])
  for (const [y, tilt] of [[0.49, -0.24], [0.462, 0.1]] as const) steel(object, roundedBox([0.17, 0.012, 0.026], 0.004), 0x35393c, [0.045, y, 0], [0, 0, tilt])
  matte(object, pipe([[-0.02, 0.44, 0], [-0.12, 0.42, 0.01], [-0.135, 0.28, 0.03], [-0.1, 0.13, 0.05]], 0.011, 20, 8), 0x17191a)
  matte(object, turned([[0.013, 0], [0.02, -0.07], [0.017, -0.075], [0, -0.075]], 14), 0x17191a, [-0.1, 0.135, 0.05])
  return object
}

/** 焦げて崩れた段ボール箱の山。およそ10箱。原点は床の中央 */
export function createCharredCartons(seed: number): Group {
  const object = new Group()
  const matte = brush(0.95)
  const relief = createRelief(seed)
  const random = createRandom(seed)
  // 上と内側ほど黒く、下の端に、元の段ボールの色が残る
  const char = (x: number, y: number, z: number): Color => {
    const burn = smooth(-0.24, 0.02, y + 0.14 * relief(x * 9 + seed, z * 9 + y * 6))
    return new Color(0x8c6a42).lerp(new Color(0x0c0a09), Math.min(1, burn * 1.15)).multiplyScalar(0.8 + 0.35 * relief(x * 30, y * 30 + z * 17))
  }
  const boxes: readonly (readonly [x: number, y: number, z: number, w: number, h: number, d: number, turn: number, lean: number])[] = [
    [-0.55, 0, 0.05, 0.56, 0.42, 0.46, 0.1, 0], [0.04, 0, -0.08, 0.52, 0.46, 0.5, -0.08, 0.02], [0.62, 0, 0.1, 0.54, 0.38, 0.44, 0.22, -0.03],
    [-0.3, 0.42, -0.03, 0.5, 0.36, 0.42, 0.28, 0.08], [0.3, 0.42, 0, 0.48, 0.32, 0.42, -0.2, -0.12], [-0.02, 0.74, -0.02, 0.44, 0.24, 0.38, 0.5, 0.16],
    [-0.95, 0, 0.5, 0.42, 0.26, 0.36, 0.7, 0.05], [0.98, 0, 0.56, 0.4, 0.24, 0.36, -0.6, -0.1], [0.18, 0, 0.58, 0.44, 0.2, 0.34, 0.16, 0.04],
  ]
  for (const [x, y, z, w, h, d, turn, lean] of boxes) {
    // 側の面を波打たせ、上のふちは焼け落ちて、高さが揃わない
    const wall = sheet(44, 6, [1, 1], 1, (u, v) => {
      const a = (1 - u) * Math.PI * 2
      const [c, s] = [Math.cos(a), Math.sin(a)]
      const k = 1 / Math.max(Math.abs(c), Math.abs(s))
      const ragged = 1 - 0.42 * v ** 2 * Math.max(0, 0.35 + relief(a * 1.7 + x * 5, seed + z * 3))
      const warp = 1 + 0.05 * relief(a * 3 + x, v * 4 + y * 7)
      return [c * k * w * 0.5 * warp, v * h * ragged - h * 0.5, s * k * d * 0.5 * warp]
    })
    matte(object, wall, char, [x, y + h / 2, z], [0, turn, lean])
    matte(object, worldBox(w * 0.94, h * 0.6, d * 0.94), 0x060505, [x, y + h * 0.3, z], [0, turn, lean])
    for (let i = 0; i < 3; i++) matte(object, worldBox(0.1 + random() * 0.16, 0.006, 0.08 + random() * 0.1), 0x0d0b0a, [x + (random() - 0.5) * w * 0.7, y + h * 0.62 + random() * 0.03, z + (random() - 0.5) * d * 0.7], [(random() - 0.5) * 0.8, random() * 3, (random() - 0.5) * 0.8])
  }
  // 周りに散った灰と、焦げた紙切れ
  for (let i = 0; i < 90; i++) {
    const [a, r] = [random() * Math.PI * 2, 0.7 + random() * 0.95]
    matte(object, worldBox(0.02 + random() * 0.08, 0.004, 0.02 + random() * 0.06), [0x0a0908, 0x1c1916, 0x3a342c][i % 3], [Math.cos(a) * r, 0.004 + random() * 0.006, Math.sin(a) * r * 0.75], [0, random() * 3, 0])
  }
  return object
}

/** 消防のポンプ車。前が +X、原点は中央の地面。 */
export function createFireEngine(library: SurfaceLibrary, paints: VehiclePaints): Group {
  const { object } = createTruck(library, paints, 0x94100c, 'grit')
  const { gloss, matte, steel } = paints
  const red = 0x94100c
  // 荷台を覆う車体。側面は、銀色の巻き上げ扉
  gloss(object, roundedBox([4.86, 1.42, 2.16], 0.04), red, [-0.86, 1.78, 0])
  for (const s of [-1, 1]) {
    for (const [x, w] of [[-2.45, 1.3], [-0.98, 1.3], [0.5, 1.36]] as const) {
      steel(object, roundedBox([w, 1.02, 0.02], 0.006), 0x7e8488, [x, 1.72, s * 1.086])
      for (let i = 0; i < 9; i++) steel(object, worldBox(w - 0.03, 0.02, 0.012), 0x9aa0a4, [x, 1.28 + i * 0.11, s * 1.1])
      matte(object, worldBox(w * 0.8, 0.03, 0.02), 0x1a1c1e, [x, 1.235, s * 1.106])
    }
    gloss(object, worldBox(6.4, 0.11, 0.01), 0xa8a69e, [0.1, 1.12, s * 1.092])
    // 吸水のホースと、上に載せたはしご
    matte(object, pipe([[-3, 2.62, s * 0.86], [-1, 2.66, s * 0.88], [1.2, 2.62, s * 0.86]], 0.07, 20, 12), 0x1a1c1d)
    addMesh(object, new SphereGeometry(0.075, 16, 10), paints.lens, [-3.25, 2.3, s * 0.98]).castShadow = false
  }
  for (const z of [-0.26, 0.26]) steel(object, worldBox(4.4, 0.05, 0.05), 0xa8adb0, [-0.9, 2.68, z])
  for (let i = 0; i < 13; i++) steel(object, new CylinderGeometry(0.014, 0.014, 0.5, 8).rotateX(Math.PI / 2), 0xa8adb0, [-2.95 + i * 0.34, 2.68, 0])
  const label = createPicture(1024, 128, 420, (ctx, w, h) => {
    ctx.fillStyle = '#94100c'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#c4bfae'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 96px ${JP_FONT}`
    ctx.fillText('南消防署', w / 2, h * 0.54, w * 0.7)
  })
  const plate = new MeshStandardNodeMaterial({ map: label, roughness: 0.4 })
  for (const s of [-1, 1]) addMesh(object, new PlaneGeometry(1.86, 0.2), plate, [-0.95, 2.36, s * 1.086], [0, s > 0 ? 0 : Math.PI, 0])
  // 屋根の赤い灯
  matte(object, roundedBox([0.34, 0.06, 1.76], 0.02), 0x16181a, [2.3, 2.5, 0])
  const lamp = glow(0xff2414, 1.5)
  addMesh(object, roundedBox([0.3, 0.2, 1.7], 0.07), lamp, [2.3, 2.62, 0]).castShadow = false
  // 後ろの、巻いたホース
  matte(object, new TorusGeometry(0.3, 0.07, 10, 32), 0xa49c84, [-3.36, 1.7, 0.45], [0, Math.PI / 2, 0])
  return object
}

/** 荷物を積んだ棚。長さは Z 方向で、正面は +X。 */
function createRack(library: SurfaceLibrary, length: number, seed: number): Group {
  const rack = new Group()
  const random = createRandom(seed)
  const steel = library.material('paintedMetal', 0x2c5c94, 0.5)
  const beam = library.material('paintedMetal', 0xb0601c, 0.4)
  const cards = [0xb98f5e, 0xa87e50, 0xc49c6c].map((tint) => library.material('cardboard', tint))
  const tape = brush(0.5)
  const count = Math.round(length / 2.4)
  for (let i = 0; i <= count; i++) for (const x of [-0.5, 0.5]) addMesh(rack, worldBox(0.08, 3.7, 0.08), steel, [x, 1.85, (i / count - 0.5) * length])
  for (const y of [0.16, 1.4, 2.64]) {
    addMesh(rack, worldBox(1, 0.04, length, 1.4), library.material('wood', 0xa89068), [0, y, 0])
    for (const x of [-0.5, 0.5]) addMesh(rack, worldBox(0.05, 0.1, length), beam, [x, y - 0.05, 0])
    for (let z = -length / 2 + 0.4; z < length / 2 - 0.3; z += 0.62) {
      if (random() < 0.12) continue
      const [w, h] = [0.44 + random() * 0.12, 0.36 + random() * 0.5]
      const at: Vec3 = [0.06 + random() * 0.08, y + 0.02 + h / 2, z]
      addMesh(rack, worldBox(0.72, h, w, 0.9), cards[Math.floor(random() * 3)], at)
      tape(rack, worldBox(0.004, h * 0.36, 0.06), 0xb4a07c, [at[0] + 0.361, at[1] + h * 0.3, z])
    }
  }
  return rack
}

/** 火の出た倉庫の中。奥の扉は、煙を出すために開け放してある。 */
export function createWarehouseHall(library: SurfaceLibrary): Group {
  const hall = new Group()
  const { left, right, back, front, height, door, burnt } = HALL
  const depth = front - back
  const mid = (front + back) / 2
  addMesh(hall, worldBox(right - left, 0.1, depth, 2.4), library.material('concrete', 0x8c8c86), [0, -0.05, mid])
  const wall = library.material('paintedMetal', 0x8c9294, 0.1)
  const rib = brush(0.7, 0.2)
  for (const x of [left, right]) {
    addMesh(hall, worldBox(0.1, height, depth, 2.6), wall, [x, height / 2, mid])
    for (let z = back + 0.4; z < front; z += 0.8) rib(hall, worldBox(0.05, height, 0.1), 0x6c7274, [x - Math.sign(x) * 0.07, height / 2, z])
  }
  // 扉の両脇と上の壁・巻き上げた戸
  for (const [from, to] of [[left, door.from], [door.to, right]] as const) addMesh(hall, worldBox(to - from, height, 0.12, 2.6), wall, [(from + to) / 2, height / 2, back])
  addMesh(hall, worldBox(door.to - door.from, height - door.height, 0.12, 2.6), wall, [(door.from + door.to) / 2, (height + door.height) / 2, back])
  rib(hall, new CylinderGeometry(0.24, 0.24, door.to - door.from, 20).rotateZ(Math.PI / 2), 0x5c6266, [(door.from + door.to) / 2, door.height + 0.2, back + 0.25])
  for (const x of [door.from, door.to]) rib(hall, worldBox(0.1, door.height, 0.18), 0x4c5256, [x, door.height / 2, back + 0.1])
  addMesh(hall, worldBox(right - left, 0.1, depth, 2.6), wall, [0, height, mid]).castShadow = false
  // 鉄骨の梁と、天井の灯
  for (let z = back + 1.5; z < front; z += 3.2) {
    rib(hall, worldBox(right - left, 0.26, 0.14), 0x3c4246, [0, height - 0.35, z])
    for (const x of [-1.6, 2]) {
      const panel = createCeilingPanel(library, z > -4 && z < 0 ? 0.9 : 0.6)
      panel.position.set(x, height - 0.52, z)
      hall.add(panel)
    }
  }
  for (const [x, turn, seed] of [[left + 0.75, 0, 421], [right - 0.75, Math.PI, 422]] as const) {
    const rack = createRack(library, 12, seed)
    rack.position.set(x, 0, -2.4)
    rack.rotation.y = turn
    hall.add(rack)
  }

  // 焦げた床と、まかれた水・消火の粉
  const stain = createPicture(1024, 1024, 423, (ctx, w, h, random) => {
    ctx.clearRect(0, 0, w, h)
    for (let i = 0; i < 260; i++) {
      const [a, r] = [random() * Math.PI * 2, random() ** 0.7 * w * 0.36]
      const size = 40 + random() * 90
      const [x, y] = [w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r]
      const soot = ctx.createRadialGradient(x, y, 0, x, y, size)
      soot.addColorStop(0, `rgba(8, 6, 5, ${0.34 * (1 - r / (w * 0.42))})`)
      soot.addColorStop(1, 'rgba(8, 6, 5, 0)')
      ctx.fillStyle = soot
      ctx.fillRect(x - size, y - size, size * 2, size * 2)
    }
    for (let i = 0; i < 1500; i++) {
      const [a, r] = [random() * 1.9 + 0.2, (0.2 + random() * 0.26) * w]
      ctx.fillStyle = `rgba(176, 172, 160, ${0.05 + random() * 0.22})`
      ctx.beginPath()
      ctx.arc(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, 1 + random() * 7, 0, Math.PI * 2)
      ctx.fill()
    }
  })
  addMesh(hall, new PlaneGeometry(4.6, 4.2).rotateX(-Math.PI / 2), new MeshStandardNodeMaterial({ map: stain, transparent: true, depthWrite: false, roughness: 0.75 }), [burnt.x, 0.004, burnt.z + 0.3]).castShadow = false
  const relief = createRelief(424)
  const puddle = new MeshStandardNodeMaterial({ color: 0x14171a, roughness: 0.08, metalness: 0.1 })
  for (const [x, z, r] of [[burnt.x + 1.5, burnt.z + 1.1, 0.75], [burnt.x - 0.9, burnt.z + 1.75, 0.6], [burnt.x + 0.5, burnt.z + 2.3, 0.42]] as const) {
    const edge = sheet(40, 1, [1, 1], 1, (u, v) => {
      const a = u * Math.PI * 2
      const reach = r * v * (1 + 0.34 * relief(Math.cos(a) * 1.6 + x, Math.sin(a) * 1.6 + z))
      return [Math.cos(a) * reach, 0, -Math.sin(a) * reach * 0.6]
    })
    addMesh(hall, edge, puddle, [x, 0.007, z]).castShadow = false
  }
  const cartons = createCharredCartons(425)
  cartons.position.set(burnt.x, 0, burnt.z)
  hall.add(cartons)
  // 荷物のすぐ隣に置かれていた、煤けたストーブ
  const stove = createStove(false)
  stove.position.set(burnt.x + 1.32, 0, burnt.z - 0.3)
  hall.add(stove)
  for (const [x, z, turn] of [[burnt.x - 1.55, burnt.z + 0.75, 0.6], [burnt.x - 1.32, burnt.z + 0.98, -0.4]] as const) {
    const extinguisher = createExtinguisher()
    extinguisher.position.set(x, 0, z)
    extinguisher.rotation.y = turn
    hall.add(extinguisher)
  }
  return hall
}
