import { BoxGeometry, type BufferGeometry, CircleGeometry, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Path, PlaneGeometry, Quaternion, Shape, SphereGeometry, TorusGeometry, Vector3 } from 'three/webgpu'
import { pipe, roundedBox, turned } from '../../scene/shapes.ts'
import { addMesh, glow, markDynamic, mergeStatic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom, type Ctx } from '../textures.ts'
import { type Brush, brush } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
const MINCHO_FONT = '"Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'

/** 店の寸法（m）。原点は店の正面の床で、店の中が -Z、通りが +Z。 */
export const CLOCK_SHOP = { half: 2.7, depth: 4.4, height: 2.75, window: { left: -2.25, right: 0.65, bottom: 0.68, top: 2.3 }, bench: 0.78 } as const

type DialStyle = 0 | 1 | 2

/** 文字盤3種（算用数字・ローマ数字・線だけ）を横に並べた1枚 */
function paintDials(ctx: Ctx, _w: number, h: number): void {
  const roman = ['Ⅻ', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ', 'Ⅺ']
  for (const style of [0, 1, 2]) {
    ctx.save()
    ctx.translate(h * (style + 0.5), h / 2)
    ctx.fillStyle = ['#b4b0a2', '#a89c80', '#a9adad'][style]
    ctx.fillRect(-h / 2, -h / 2, h, h)
    ctx.strokeStyle = ctx.fillStyle = '#1c1a17'
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2
      ctx.lineWidth = i % 5 ? 2.5 : style === 2 ? 11 : 6
      ctx.beginPath()
      ctx.moveTo(Math.sin(a) * h * 0.465, -Math.cos(a) * h * 0.465)
      ctx.lineTo(Math.sin(a) * h * (i % 5 ? 0.44 : style === 2 ? 0.37 : 0.43), -Math.cos(a) * h * (i % 5 ? 0.44 : style === 2 ? 0.37 : 0.43))
      ctx.stroke()
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `700 ${h * 0.12}px ${style ? MINCHO_FONT : JP_FONT}`
    if (style < 2) for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      ctx.fillText(style ? roman[i] : String(i || 12), Math.sin(a) * h * 0.355, -Math.cos(a) * h * 0.355)
    }
    ctx.restore()
  }
}

interface ClockSpot {
  at: Vec3
  turn: number
  r: number
  style: DialStyle
  /** round: 丸い枠 / octagon: 八角の振り子時計 / square: 角ばった枠 / mantel: 窓辺の置き時計 */
  kind: 'round' | 'octagon' | 'square' | 'mantel'
}

/** 壁や棚から、文字盤の面までの距離（m） */
const FACE = { round: 0.038, octagon: 0.0615, square: 0.037, mantel: 0.047 } as const

/** 店の時計。どれも正しい時刻を指し、振り子が揺れる。 */
const CLOCKS: readonly ClockSpot[] = [
  // 左の壁。取材のとき店主の頭の後ろになる、窓寄りの所は空けておく
  ...([[-3.85, 1.98, 0.14, 0, 'round'], [-1.12, 2.1, 0.12, 2, 'square'], [-1.14, 1.55, 0.14, 1, 'octagon'], [-1.68, 1.95, 0.17, 1, 'octagon'], [-2.2, 2.12, 0.13, 0, 'round'], [-2.22, 1.62, 0.13, 2, 'round'], [-2.74, 1.9, 0.15, 1, 'octagon'], [-3.86, 1.5, 0.1, 2, 'square'], [-3.25, 2.05, 0.13, 0, 'square'], [-3.3, 1.55, 0.14, 0, 'round']] as const)
    .map(([z, y, r, style, kind]): ClockSpot => ({ at: [-2.7, y, z], turn: Math.PI / 2, r, style, kind })),
  // 奥の壁
  ...([[-1.95, 1.95, 0.15, 1, 'octagon'], [-1.42, 2.14, 0.13, 0, 'round'], [-1.4, 1.66, 0.12, 2, 'square'], [-0.88, 1.98, 0.16, 1, 'octagon'], [-0.34, 2.14, 0.12, 2, 'round'], [-0.34, 1.68, 0.13, 0, 'round'], [0.2, 1.95, 0.15, 1, 'octagon'], [0.74, 2.1, 0.14, 0, 'square'], [0.76, 1.62, 0.12, 1, 'round']] as const)
    .map(([x, y, r, style, kind]): ClockSpot => ({ at: [x, y, -4.4], turn: 0, r, style, kind })),
  // 正面の壁の、店の内側
  ...([[0.94, 1.98, 0.14, 0, 'round'], [0.94, 1.5, 0.13, 1, 'octagon']] as const).map(([x, y, r, style, kind]): ClockSpot => ({ at: [x, y, -0.07], turn: Math.PI, r, style, kind })),
  // 窓辺の棚。通りへ向けてある
  ...([[-1.95, 0.085, 1], [-1.42, 0.07, 0], [0.12, 0.075, 2], [0.42, 0.06, 1]] as const).map(([x, r, style]): ClockSpot => ({ at: [x, CLOCK_SHOP.window.bottom + 0.076 + r * 1.2, -0.2], turn: 0, r, style, kind: 'mantel' })),
]

function addClock(parent: Group, wood: MeshStandardNodeMaterial, brass: Brush, dials: MeshStandardNodeMaterial, { at, turn, r, style, kind }: ClockSpot): void {
  const clock = new Group()
  if (kind === 'round') addMesh(clock, turned([[r * 1.2, 0], [r * 1.22, 0.03], [r * 1.12, 0.055], [r * 1.02, 0.05], [r, 0.036], [0, 0.036]], 36), wood, [0, 0, 0], [Math.PI / 2, 0, 0])
  else if (kind === 'square') addMesh(clock, roundedBox([r * 2.5, r * 2.7, 0.07], 0.012, 0.6), wood, [0, 0, 0])
  else if (kind === 'mantel') {
    addMesh(clock, roundedBox([r * 2.8, 0.025, 0.12], 0.006, 0.6), wood, [0, -r * 1.2 - 0.008, 0])
    addMesh(clock, new CylinderGeometry(r * 1.2, r * 1.2, 0.09, 32).rotateX(Math.PI / 2), wood)
    addMesh(clock, worldBox(r * 2.4, r * 1.2, 0.09, 0.6), wood, [0, -r * 0.6, 0])
  } else {
    addMesh(clock, new CylinderGeometry(r * 1.34, r * 1.4, 0.06, 8).rotateY(Math.PI / 8).rotateX(Math.PI / 2), wood, [0, 0, 0.03])
    // 振り子の見える、下の箱
    addMesh(clock, roundedBox([r * 1.5, r * 1.75, 0.06], 0.01, 0.6), wood, [0, -r * 1.85, 0.02])
    addMesh(clock, new PlaneGeometry(r * 1.02, r * 1.1), new MeshBasicNodeMaterial({ color: 0x080706 }), [0, -r * 1.92, 0.0505])
  }
  const face = FACE[kind]
  const disc = new CircleGeometry(r, 40)
  const uv = disc.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + style) / 3)
  addMesh(clock, disc, dials, [0, 0, face]).castShadow = false
  brass(clock, new TorusGeometry(r * 1.01, r * 0.045, 8, 40), 0x9a7b3c, [0, 0, face])
  brass(clock, new CylinderGeometry(r * 0.05, r * 0.05, 0.012, 10).rotateX(Math.PI / 2), 0x2a241a, [0, 0, face + 0.006])
  clock.position.set(...at)
  clock.rotation.y = turn
  parent.add(clock)
}

/** 針と振り子をまとめて動かす。1本ずつ描くと、描画が何十回にも増える。 */
function createHands(): { object: Group; update(seconds: number, time: number): void } {
  const object = markDynamic(new Group())
  const black = new MeshStandardNodeMaterial({ color: 0x0d0c0b, roughness: 0.6 })
  const brass = new MeshStandardNodeMaterial({ color: 0xb08a42, roughness: 0.32, metalness: 0.7 })
  const hand = (length: number, width: number): BufferGeometry => {
    const shape = new Shape()
    ;[[-width, -length * 0.18], [width, -length * 0.18], [width * 1.3, length * 0.55], [0, length], [-width * 1.3, length * 0.55]].forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)))
    return new ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false })
  }
  const swinging = CLOCKS.filter(({ kind }) => kind === 'octagon')
  const bob = turned([[0.17, 0], [0.16, 0.03], [0, 0.04]], 18).rotateX(Math.PI / 2).translate(0, -0.86, 0)
  const hours = new InstancedMesh(hand(0.55, 0.045), black, CLOCKS.length)
  const minutes = new InstancedMesh(hand(0.84, 0.03), black, CLOCKS.length)
  const bobs = new InstancedMesh(bob, brass, swinging.length)
  for (const mesh of [hours, minutes, bobs]) {
    mesh.frustumCulled = false
    object.add(mesh)
  }
  const place = ({ at, turn, r, kind }: ClockSpot, drop: number, out: number): Matrix4 =>
    new Matrix4().compose(new Vector3(...at), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn), new Vector3(1, 1, 1))
      .multiply(new Matrix4().makeTranslation(0, drop * r, FACE[kind] + out))
      .multiply(new Matrix4().makeScale(r, r, 0.3))
  const [hourAt, minuteAt] = [CLOCKS.map((spot) => place(spot, 0, 0.004)), CLOCKS.map((spot) => place(spot, 0, 0.009))]
  const bobAt = swinging.map((spot) => place(spot, -1.42, -0.007))
  const [turned3, spin] = [new Matrix4(), new Matrix4()]
  const settle = (mesh: InstancedMesh, places: readonly Matrix4[], angle: (i: number) => number): void => {
    places.forEach((at, i) => mesh.setMatrixAt(i, turned3.copy(at).multiply(spin.makeRotationZ(angle(i)))))
    mesh.instanceMatrix.needsUpdate = true
  }
  return {
    object,
    update(seconds, time) {
      settle(hours, hourAt, () => (-seconds / 43200) * Math.PI * 2)
      settle(minutes, minuteAt, () => (-seconds / 3600) * Math.PI * 2)
      settle(bobs, bobAt, (i) => 0.24 * Math.sin(time * (4.4 + i * 0.35) + i * 1.7))
    },
  }
}

/** 歯車。歯の数だけ、縁に四角い歯が立つ。輪の内側は、軸を支える腕だけを残して抜いてある。 */
export function createGear(r: number, teeth: number, thick: number, arms: number): BufferGeometry {
  const shape = new Shape()
  for (let i = 0; i < teeth; i++) {
    for (const [f, reach] of [[0, 0.93], [0.22, 1], [0.5, 1], [0.72, 0.93]] as const) {
      const a = ((i + f) / teeth) * Math.PI * 2
      if (i === 0 && f === 0) shape.moveTo(Math.sin(a) * r * reach, Math.cos(a) * r * reach)
      else shape.lineTo(Math.sin(a) * r * reach, Math.cos(a) * r * reach)
    }
  }
  for (let i = 0; i < arms; i++) {
    const [a0, a1] = [(i / arms) * Math.PI * 2 + 0.16, ((i + 1) / arms) * Math.PI * 2 - 0.16]
    const hole = new Path()
    hole.absarc(0, 0, r * 0.78, a0, a1, false)
    hole.absarc(0, 0, r * 0.26, a1 - 0.2, a0 + 0.2, true)
    shape.holes.push(hole)
  }
  return new ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -thick / 2)
}

/** 台に載せて動きを確かめている、柱時計の中身。歯車が噛み合って回り、下で振り子が揺れる。原点は台の上、正面は +Z。 */
function createMovement(): { object: Group; update(time: number): void } {
  const object = markDynamic(new Group())
  const [brass, steel, wood] = [brush(0.3, 0.7), brush(0.28, 0.75), brush(0.7)]
  const frame = new Group()
  // 前後の板をつなぐ柱と、木の台
  wood(frame, roundedBox([0.3, 0.03, 0.2], 0.008), 0x4a3222, [0, 0.015, 0])
  for (const x of [-0.12, 0.12]) wood(frame, roundedBox([0.03, 0.26, 0.05], 0.006), 0x5a3e2a, [x, 0.15, 0])
  for (const x of [-0.105, 0.105]) for (const y of [0.29, 0.52]) brass(frame, new CylinderGeometry(0.007, 0.007, 0.1, 12).rotateX(Math.PI / 2), 0xa8843e, [x, y, 0])
  const plate = new Shape()
  plate.moveTo(-0.125, 0.27)
  for (const [x, y] of [[0.125, 0.27], [0.125, 0.54], [0.09, 0.57], [-0.09, 0.57], [-0.125, 0.54]] as const) plate.lineTo(x, y)
  const window = new Path()
  window.absarc(0, 0.42, 0.085, 0, Math.PI * 2, true)
  plate.holes.push(window)
  brass(frame, new ExtrudeGeometry(plate, { depth: 0.004, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 1, curveSegments: 24 }), 0x7c6438, [0, 0, -0.045])
  for (const x of [-0.105, 0.105]) brass(frame, roundedBox([0.022, 0.3, 0.004], 0.0015), 0xa8843e, [x, 0.42, 0.045])
  for (const y of [0.3, 0.54]) brass(frame, roundedBox([0.24, 0.022, 0.004], 0.0015), 0xa8843e, [0, y, 0.045])
  steel(frame, pipe([[0, 0.545, 0.05], [0.02, 0.55, 0.055], [0.028, 0.53, 0.055]], 0.003, 12, 6), 0x8c9092)
  mergeStatic(frame)
  object.add(frame)
  // 噛み合う歯車。歯数の比で、回る速さと向きが決まる
  const gears = ([[-0.045, 0.36, 0.062, 64, 0.02, 1], [0.034, 0.402, 0.03, 30, 0.02, -64 / 30], [0.034, 0.402, 0.05, 56, 0.002, -64 / 30], [-0.036, 0.452, 0.036, 40, 0.002, (64 / 30) * 1.4], [0.028, 0.498, 0.034, 30, -0.018, (-64 / 30) * 1.4 * 1.33]] as const).map(([x, y, r, teeth, z, ratio]) => {
    const gear = markDynamic(new Group())
    brass(gear, createGear(r, teeth, 0.004, r > 0.045 ? 5 : 4), 0x8f7440)
    steel(gear, new CylinderGeometry(0.0035, 0.0035, 0.1, 10).rotateX(Math.PI / 2), 0x9a9ea0, [0, 0, -z])
    brass(gear, new CylinderGeometry(r * 0.2, r * 0.2, 0.012, 14).rotateX(Math.PI / 2), 0x7c6438)
    mergeStatic(gear)
    gear.position.set(x, y, z)
    object.add(gear)
    return { gear, ratio }
  })
  const pendulum = markDynamic(new Group())
  steel(pendulum, new CylinderGeometry(0.0022, 0.0022, 0.33, 8), 0x9a9ea0, [0, -0.165, 0])
  brass(pendulum, turned([[0.035, -0.002], [0.034, 0.005], [0, 0.009]], 32), 0x8f7440, [0, -0.33, 0], [Math.PI / 2, 0, 0])
  mergeStatic(pendulum)
  pendulum.position.set(0, 0.5, 0.062)
  object.add(pendulum)
  return {
    object,
    update(time) {
      // 振り子が振れるたびに、歯1つぶんだけ進んでは止まる
      const beat = time * 1.55
      const step = Math.floor(beat) + Math.min(1, (beat % 1) * 5)
      for (const { gear, ratio } of gears) gear.rotation.z = step * 0.035 * ratio
      pendulum.rotation.z = 0.13 * Math.sin(beat * Math.PI)
    },
  }
}

export interface ClockShop {
  object: Group
  /** seconds は、番組の時刻（0時からの秒） */
  update(seconds: number, time: number): void
}

/** NRM-33: 年内で閉める時計店。通りから見える正面と、時計の並んだ店の中・修理の机。 */
export function createClockShop(library: SurfaceLibrary): ClockShop {
  const object = new Group()
  const { half, depth, height, window: glass, bench } = CLOCK_SHOP
  const [brass, resin, matte, steel] = [brush(0.32, 0.65), brush(0.45), brush(0.85), brush(0.3, 0.65)]
  const wood = library.material('wood', 0x6a472e)
  const pale = library.material('wood', 0x8a6644)

  // 部屋: 板張りの床と腰板・クリーム色の壁
  addMesh(object, worldBox(half * 2, 0.06, depth, 1.4), library.material('wood', 0x7a5a40), [0, -0.01, -depth / 2])
  const cream = library.material('interior', 0xa79a80)
  addMesh(object, worldBox(half * 2, height, 0.1, 2.4), cream, [0, height / 2, -depth - 0.05])
  for (const s of [-1, 1]) addMesh(object, worldBox(0.1, height, depth, 2.4), cream, [s * (half + 0.05), height / 2, -depth / 2])
  addMesh(object, worldBox(half * 2, 0.06, depth, 2.4), library.material('interior', 0x8f887a), [0, height, -depth / 2]).castShadow = false
  addMesh(object, worldBox(half * 2, 0.82, 0.03, 1), wood, [0, 0.41, -depth + 0.015])
  for (const s of [-1, 1]) addMesh(object, worldBox(0.03, 0.82, depth, 1), wood, [s * (half - 0.015), 0.41, -depth / 2])

  // 正面: 窓と扉のまわりの壁・木の枠
  const outer = library.material('plaster', 0x8d8574)
  const wall = (x0: number, x1: number, y0: number, y1: number): void => {
    addMesh(object, worldBox(x1 - x0, y1 - y0, 0.14, 2.4), outer, [(x0 + x1) / 2, (y0 + y1) / 2, 0])
  }
  wall(-half - 0.1, glass.left, 0, height)
  wall(glass.left, glass.right, 0, glass.bottom)
  wall(glass.left, glass.right, glass.top, height)
  wall(glass.right, 1.24, 0, height)
  wall(1.24, 2.14, 2.2, height)
  wall(2.14, half + 0.1, 0, height)
  const frame = (x: number, y: number, w: number, h: number): void => {
    addMesh(object, roundedBox([w, h, 0.18], 0.008, 1, h > w), wood, [x, y, 0.01])
  }
  const middle = (glass.left + glass.right) / 2
  for (const y of [glass.bottom, glass.top]) frame(middle, y, glass.right - glass.left + 0.12, 0.07)
  for (const x of [glass.left, middle, glass.right]) frame(x, (glass.bottom + glass.top) / 2, 0.06, glass.top - glass.bottom)
  frame(middle, 2.0, glass.right - glass.left, 0.035)
  // 扉。上半分がガラスで、鈴と「営業中」の札が下がる
  for (const x of [1.25, 2.13]) frame(x, 1.1, 0.07, 2.2)
  frame(1.69, 2.2, 0.95, 0.07)
  for (const x of [1.34, 2.04]) addMesh(object, roundedBox([0.1, 2.1, 0.045], 0.006, 1, true), pale, [x, 1.06, -0.01])
  for (const [y, h] of [[0.42, 0.8], [2.05, 0.12], [1.12, 0.08]] as const) addMesh(object, roundedBox([0.62, h, 0.043], 0.006, 1), pale, [1.69, y, -0.01])
  brass(object, pipe([[2.02, 0.98, 0.03], [2.02, 1, 0.07], [2.02, 1.16, 0.07], [2.02, 1.18, 0.03]], 0.009, 20, 10), 0xa8843e)
  const pane = new MeshStandardNodeMaterial({ color: 0x9fb4b8, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.1, depthWrite: false })
  for (const [x, w, y, h] of [[middle, glass.right - glass.left, (glass.bottom + glass.top) / 2, glass.top - glass.bottom], [1.69, 0.6, 1.58, 0.84]] as const) addMesh(object, new PlaneGeometry(w, h), pane, [x, y, 0.02]).castShadow = false

  // 看板と、上から照らす灯具・日よけ
  const sign = createPicture(1024, 176, 331, (ctx, w, h, random) => {
    ctx.fillStyle = '#1b2c4c'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = `rgba(${random() < 0.5 ? '8, 14, 26' : '90, 104, 130'}, 0.14)`
      ctx.fillRect(random() * w, random() * h, 2 + random() * 26, 1.5)
    }
    ctx.strokeStyle = '#8f7a48'
    ctx.lineWidth = 5
    ctx.strokeRect(12, 12, w - 24, h - 24)
    ctx.fillStyle = '#b9ab80'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 104px ${MINCHO_FONT}`
    ctx.fillText('山 田 時 計 店', w / 2 + 40, h / 2 + 4)
    ctx.font = `700 25px ${MINCHO_FONT}`
    ctx.fillText('時計・修理', 110, h / 2 - 20)
    ctx.fillText('創業八十二年', 110, h / 2 + 22)
  })
  addMesh(object, roundedBox([5.3, 0.86, 0.12], 0.02, 1), wood, [0, 3.24, 0.1])
  const board = glow(0xffffff, 0.2, sign)
  board.color.set(0xc0c0c0)
  board.roughness = 0.7
  addMesh(object, new PlaneGeometry(5.16, 0.74), board, [0, 3.24, 0.165])
  addMesh(object, worldBox(5.6, 1.5, 0.2, 2.4), outer, [0, 3.4, -0.06])
  addMesh(object, worldBox(5.7, 0.1, 0.4, 1), library.material('concrete', 0x86837a), [0, 4.16, 0])
  for (const x of [-1.7, 0, 1.7]) {
    steel(object, pipe([[x, 3.78, 0.05], [x, 3.92, 0.18], [x, 3.92, 0.42], [x, 3.86, 0.5]], 0.012, 16, 8), 0x3a3e40)
    steel(object, turned([[0.02, 0.07], [0.035, 0.06], [0.08, 0], [0.074, 0], [0.03, 0.055]], 20), 0x2c3032, [x, 3.78, 0.5])
    addMesh(object, new SphereGeometry(0.026, 12, 8), glow(0xffe2b0, 5), [x, 3.79, 0.5]).castShadow = false
  }
  // 日よけは、布を巻き上げてある
  addMesh(object, new CylinderGeometry(0.07, 0.07, 5.2, 18).rotateZ(Math.PI / 2), library.material('canvas', 0x34503f), [0, 2.72, 0.16])
  // 閉店の貼り紙
  const notice = createPicture(360, 480, 332, (ctx, w, h) => {
    ctx.fillStyle = '#b3af9f'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#26231f'
    ctx.textAlign = 'center'
    ctx.font = `900 48px ${MINCHO_FONT}`
    ctx.fillText('閉店の', w / 2, 74)
    ctx.fillText('お知らせ', w / 2, 132)
    ctx.font = `700 28px ${MINCHO_FONT}`
    ;['今年いっぱいで', '店を閉じます', '八十二年の間', 'ありがとう', 'ございました'].forEach((line, i) => ctx.fillText(line, w / 2, 206 + i * 42))
    ctx.fillText('店主', w - 62, h - 36)
  })
  addMesh(object, new PlaneGeometry(0.36, 0.48), new MeshStandardNodeMaterial({ map: notice, roughness: 0.85 }), [glass.right - 0.29, 1.5, 0.035], [0, 0, 0.012])

  // 窓辺の飾り棚と、置き時計
  addMesh(object, roundedBox([2.8, 0.03, 0.26], 0.006, 1), pale, [middle, glass.bottom + 0.04, -0.2])
  const dials = new MeshStandardNodeMaterial({ map: createPicture(1536, 512, 333, paintDials), roughness: 0.7 })
  const random = createRandom(334)

  // 修理の机: 天板・引き出し・上の道具
  const deskAt: Vec3 = [-1.25, bench, -0.72]
  addMesh(object, roundedBox([2.1, 0.045, 0.72], 0.01, 1), wood, [deskAt[0], bench - 0.022, deskAt[2]])
  for (const s of [-1, 1]) addMesh(object, worldBox(0.42, bench - 0.05, 0.6, 1), pale, [deskAt[0] + s * 0.78, (bench - 0.05) / 2, deskAt[2]])
  matte(object, roundedBox([0.62, 0.006, 0.44], 0.003), 0x3c5a48, [-1.35, bench + 0.004, -0.76])
  // 首の曲がる電灯
  resin(object, turned([[0, 0], [0.075, 0], [0.075, 0.014], [0.02, 0.028], [0.012, 0.04], [0, 0.04]], 28), 0x26423a, [-0.45, bench, -0.62])
  steel(object, pipe([[-0.45, bench + 0.03, -0.62], [-0.4, bench + 0.26, -0.6], [-0.56, bench + 0.44, -0.66], [-0.72, bench + 0.46, -0.7]], 0.009, 30, 8), 0x8c9092)
  resin(object, turned([[0.02, 0.05], [0.04, 0.045], [0.085, 0], [0.078, 0], [0.034, 0.04]], 26), 0x26423a, [-0.76, bench + 0.42, -0.71], [0.2, 0, 0.35])
  addMesh(object, new SphereGeometry(0.03, 14, 10), glow(0xffe8c0, 4), [-0.765, bench + 0.425, -0.71]).castShadow = false
  // 覆いのガラス・部品皿・ねじ回しの台・拡大鏡
  const dome = new MeshStandardNodeMaterial({ color: 0xa8bcc0, roughness: 0.05, transparent: true, opacity: 0.2, depthWrite: false })
  for (const [x, z, r] of [[-1.98, -0.62, 0.05], [-1.86, -0.86, 0.04]] as const) {
    addMesh(object, turned([[r, 0], [r, r * 1.1], [r * 0.7, r * 1.7], [0.006, r * 1.9], [0.008, r * 2.15], [0, r * 2.2]], 28), dome, [x, bench, z]).castShadow = false
    brass(object, new CylinderGeometry(r * 0.72, r * 0.72, 0.008, 28), 0xa8843e, [x, bench + 0.006, z])
    for (let i = 0; i < 4; i++) brass(object, createGear(r * 0.24, 16, 0.002, 3).rotateX(Math.PI / 2), i % 2 ? 0x8f7440 : 0x9a9ea0, [x + Math.sin(i * 1.7) * r * 0.36, bench + 0.012, z + Math.cos(i * 1.7) * r * 0.36])
  }
  matte(object, new CylinderGeometry(0.055, 0.06, 0.045, 28), 0x4a3324, [-0.95, bench + 0.022, -0.56])
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2
    const [x, z] = [-0.95 + Math.sin(a) * 0.04, -0.56 + Math.cos(a) * 0.04]
    brass(object, new CylinderGeometry(0.0045, 0.0045, 0.075, 8), [0xa8843e, 0x8c9092][i % 2], [x, bench + 0.08, z])
    resin(object, new CylinderGeometry(0.0055, 0.0055, 0.01, 8), [0x8c2f24, 0x2f5f80, 0x9a8a3a, 0x3f6a44][i % 4], [x, bench + 0.112, z])
  }
  resin(object, turned([[0.019, 0], [0.024, 0.006], [0.02, 0.034], [0.015, 0.036], [0.012, 0.012]], 22), 0x121314, [-1.12, bench + 0.004, -0.58], [0, 0, 0])
  steel(object, pipe([[-1.62, bench + 0.012, -0.5], [-1.55, bench + 0.016, -0.56], [-1.49, bench + 0.01, -0.6]], 0.0022, 8, 6), 0xa4a8aa)
  steel(object, pipe([[-1.62, bench + 0.012, -0.5], [-1.558, bench + 0.02, -0.55], [-1.487, bench + 0.011, -0.598]], 0.0022, 8, 6), 0xa4a8aa)
  for (let i = 0; i < 14; i++) brass(object, createGear(0.007 + random() * 0.009, 14, 0.0016, 3).rotateX(Math.PI / 2), i % 3 ? 0x8f7440 : 0x9a9ea0, [-1.52 + random() * 0.36, bench + 0.009, -0.92 + random() * 0.1])
  const movement = createMovement()
  movement.object.position.set(-1.32, bench + 0.006, -0.74)
  movement.object.rotation.y = Math.PI
  object.add(movement.object)

  // ガラスの陳列台
  const caseAt: Vec3 = [1.2, 0, -3]
  addMesh(object, worldBox(1.7, 0.62, 0.55, 1), wood, [caseAt[0], 0.31, caseAt[2]])
  addMesh(object, new BoxGeometry(1.66, 0.3, 0.51), dome, [caseAt[0], 0.78, caseAt[2]]).castShadow = false
  for (const y of [0.63, 0.94]) addMesh(object, roundedBox([1.72, 0.025, 0.57], 0.006, 1), y > 0.9 ? dome : pale, [caseAt[0], y, caseAt[2]])
  for (let i = 0; i < 12; i++) {
    const [x, z] = [caseAt[0] - 0.7 + (i % 6) * 0.28, caseAt[2] - 0.1 + Math.floor(i / 6) * 0.2]
    matte(object, new CylinderGeometry(0.035, 0.04, 0.05, 18), 0x5a5148, [x, 0.67, z])
    brass(object, new TorusGeometry(0.034, 0.008, 6, 22).scale(1, 1, 2.2), [0x6a4630, 0x9a9ea0, 0x2a2624][i % 3], [x, 0.71, z], [0.5, 0, 0])
    steel(object, new CylinderGeometry(0.019, 0.019, 0.008, 20), 0xa8aaa8, [x, 0.733, z + 0.03], [0.9, 0, 0])
  }

  for (const spot of CLOCKS) addClock(object, wood, brass, dials, spot)
  const hands = createHands()
  object.add(hands.object)
  // 天井の灯。乳白色の丸い笠
  for (const x of [-1.3, 1.1]) {
    addMesh(object, new SphereGeometry(0.13, 24, 16), glow(0xffe4b8, 1.5), [x, 2.46, -2.1]).castShadow = false
    steel(object, new CylinderGeometry(0.01, 0.01, 0.2, 8), 0x8a7040, [x, 2.66, -2.1])
  }
  return {
    object,
    update(seconds, time) {
      hands.update(seconds, time)
      movement.update(time)
    },
  }
}

