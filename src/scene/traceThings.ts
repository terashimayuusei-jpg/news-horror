import { CircleGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, MeshBasicMaterial, MeshStandardNodeMaterial, Object3D, PlaneGeometry, Quaternion, Shape, ShapeGeometry, SphereGeometry, type Texture, Vector3 } from 'three/webgpu'
import { addMesh, clamp01, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3 } from '../broadcast/kit.ts'
import { createFlatDoor, FLAT_DOOR } from '../broadcast/models/corridor.ts'
import { createEyeballs } from '../broadcast/models/eyeballs.ts'
import { createLettering } from '../broadcast/models/goods.ts'
import { createChrysanthemum } from '../broadcast/models/park.ts'
import { OWN_ADDRESS, POSTCARD } from '../broadcast/models/postOffice.ts'
import { brush, createNobori, createSwing } from '../broadcast/models/props.ts'
import { createPicture, createRandom } from '../broadcast/textures.ts'
import { FLATS } from './apartmentRear.ts'
import { ownCardPicture } from './postcards.ts'
import { roundedBox, sheet, turned } from './shapes.ts'
import { createFixture, type Trace, type TraceHost, type TraceStop } from './traceKit.ts'

const JP = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
const MINCHO = '"Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'

/** 灯荘（FLATS の原点）を置く所。wayHome.ts の ROUTE.flats と同じ */
export const HOME = { x: 79, z: 56.8 } as const
/** 2階の廊下から見た玄関の面 */
const DOOR_FACE = HOME.z + FLATS.back - 0.055
const doorX = (room: number): number => HOME.x + FLATS.doors[room][1]

/** 廊下を手前から見る地点 */
const CORRIDOR: TraceStop = { x: HOME.x - 5.4, z: HOME.z - 5.7, yaw: -Math.PI / 2 }

/** 縁のなめらかに波打つ、黒い水の溜まり */
export function createPuddle(material: MeshStandardNodeMaterial, wide: number, long: number, seed: number): Object3D {
  const outline = Array.from({ length: 56 }, (_, i) => {
    const a = (i / 56) * Math.PI * 2
    const reach = 1 + 0.16 * Math.sin(a * 3 + seed) + 0.09 * Math.sin(a * 5 + seed * 2.1) + 0.04 * Math.sin(a * 9)
    return { x: (Math.cos(a) * reach * wide) / 2, y: (Math.sin(a) * reach * long) / 2 }
  })
  const shape = new Shape()
  outline.forEach(({ x, y }, i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)))
  const holder = new Group()
  addMesh(holder, new ShapeGeometry(shape).rotateX(-Math.PI / 2), material).castShadow = false
  return holder
}

const place = (object: Object3D, [x, y, z]: Vec3, turn = 0): Object3D => {
  object.position.set(x, y, z)
  object.rotation.y = turn
  return object
}

/** ANM-33: 商店街のポストから、黒い水が溢れ続けている。二夜明けると、灯荘の郵便受けからも溢れる */
export function createBlackPostTrace({ post, town }: TraceHost): Trace {
  let nextDrip = 0
  const trace = createFixture((stage) => {
    if (stage === 1) return { parts: [], stops: [{ x: 0, z: 8.4, yaw: Math.PI / 2 }] }
    const water = new MeshStandardNodeMaterial({ color: 0x08080a, roughness: 0.17, side: DoubleSide })
    const random = createRandom(332)
    const flow = new Group()
    // 口から、板の面を伝って落ちる筋。座標は、郵便受けの正面が +Z
    for (const y of [1.16, 1.46]) {
      for (let i = 0; i < 4; i++) {
        const x = -0.465 + i * 0.31
        for (let k = 0; k < 3; k++) {
          const [at, wide, long] = [x + (random() - 0.5) * 0.16, 0.012 + random() * 0.026, y - (random() < 0.6 ? 0.92 : 0.96 + random() * 0.1)]
          addMesh(flow, sheet(4, 12, [wide, long], 1, (u, v) => [at + (u - 0.5) * wide * (1 + 0.5 * Math.sin(v * 9 + i + k)) + 0.006 * Math.sin(v * 13 + k), y - long * (1 - v), 0.149 + 0.008 * Math.sin(u * Math.PI)]), water).castShadow = false
        }
      }
    }
    for (let i = 0; i < 7; i++) {
      const x = -0.5 + i * 0.17
      addMesh(flow, sheet(4, 14, [0.05, 0.94], 1, (u, v) => [x + (u - 0.5) * (0.02 + 0.035 * (1 - v)) + 0.012 * Math.sin(v * 8 + i), 0.93 * v, 0.14 + 0.05 * (1 - v) ** 2 + 0.008 * Math.sin(u * Math.PI)]), water).castShadow = false
    }
    flow.add(place(createPuddle(water, 1.9, 1.1, 2), [0.05, 0.036, 0.5]))
    place(flow, [HOME.x + FLATS.stairs.left - 0.62, 0, HOME.z + 1.5], 0.75)
    // 塀の切れ目から道へ流れ出し、道の低いほうへ伸びる
    const stream = new Group()
    addMesh(stream, sheet(6, 40, [0.5, 7], 1, (u, v) => [HOME.x + FLATS.stairs.left - 0.3 - v * 5.6, 0.05 - 0.02 * smooth(0, 0.2, v), HOME.z + 2.2 + 2.9 * smooth(0, 0.42, v) + (u - 0.5) * (0.62 - 0.4 * v) * (1 + 0.24 * Math.sin(v * 21)) + 0.16 * Math.sin(v * 9)]), water).castShadow = false
    return { parts: [{ parent: town.deadEnd, object: flow }, { parent: town.deadEnd, object: stream }], stops: [{ x: 68, z: 63, yaw: -Math.PI / 2 - 0.5 }, { x: 0, z: 8.4, yaw: Math.PI / 2 }] }
  }, {
    show(stage) {
      post.setCorrupted(stage > 0)
      nextDrip = 0
    },
    update(view, stage) {
      if (view.clock < nextDrip) return
      nextDrip = view.clock + 0.5 + Math.random() * 1.1
      for (const [x, z] of stage === 2 ? [[-3.75, 6.6], [71.5, 58.3]] : [[-3.75, 6.6]]) {
        const away = view.away(x, z)
        if (away < 9) view.cue('drip', x, z, (1 - away / 9) ** 1.5)
      }
    },
  })
  return trace
}

/** ANM-31: 同じのぼりが、道の両側に並ぶ。二夜明けると、灯荘の前まで続いている */
export function createFlagsTrace({ library, nobori, town }: TraceHost): Trace {
  let model: Group | null = null
  const flag = (): Object3D => {
    if (!model) {
      model = createNobori(library, '人売出').object
      // 1本ずつ動かないので、並べてからまとめる
      model.traverse((part) => void delete part.userData.dynamic)
    }
    return model.clone()
  }
  return createFixture((stage) => {
    const rows: Record<'arcade' | 'laneSouth' | 'deadEnd', Group> = { arcade: new Group(), laneSouth: new Group(), deadEnd: new Group() }
    if (stage === 1) {
      for (let z = 9.6; z < 47; z += 1.75) {
        for (const s of [-1, 1]) {
          // 枝道の口と、ポスト・時計の前は空ける
          if ((s > 0 && (Math.abs(z - 32) < 3.6 || Math.abs(z - 17.2) < 1.2)) || (z > 25.4 && z < 26)) continue
          rows.arcade.add(place(flag(), [s * 3.42, 0.06, z], s > 0 ? Math.PI + 0.35 : Math.PI - 0.35))
        }
      }
      return { parts: [{ parent: town.arcade, object: rows.arcade }], stops: [{ x: 0, z: 6, yaw: Math.PI }] }
    }
    for (let z = 37.4; z < 60; z += 2) for (const s of [-1, 1]) if (Math.abs(z - 42.3) > 1.4 && !(s < 0 && Math.abs(z - 45.6) < 1.4)) rows.laneSouth.add(place(flag(), [44 + s * 2.62, 0.02, z], s > 0 ? Math.PI + 0.35 : Math.PI - 0.35))
    for (let x = 49.4; x < 70; x += 2) for (const s of [-1, 1]) rows.deadEnd.add(place(flag(), [x, 0.02, 63 + s * 2.5], s > 0 ? -Math.PI / 2 + 0.35 : -Math.PI / 2 - 0.35))
    return { parts: [{ parent: town.laneSouth, object: rows.laneSouth }, { parent: town.deadEnd, object: rows.deadEnd }], stops: [{ x: 44, z: 34, yaw: Math.PI }, { x: 46, z: 63, yaw: -Math.PI / 2 }] }
  }, {
    keep: true,
    show(stage) {
      for (const { object } of nobori) object.visible = stage === 0
    },
  })
}

/** 自販機の、取り出し口の中央と、正面の向き */
const MACHINES = [
  { at: [17.27, 0.36, 28.2], turn: 0 },
  { at: [41.1, 0.29, 45.63], turn: Math.PI / 2 },
] as const

/** ANM-75: 自販機の取り出し口に、目玉が詰まっている。前に立つと、1つがこぼれて足元へ転がる */
export function createVendingEyesTrace({ town }: TraceHost): Trace {
  const PILE = 15
  const packs: { eyes: ReturnType<typeof createEyeballs>; spots: { at: Vec3; size: number; roll: Quaternion }[]; fallen: number | null }[] = []
  const target = new Vector3()
  const roll = new Quaternion()
  return createFixture((stage) => {
    const { at: [mx, my, mz], turn } = MACHINES[stage - 1]
    const eyes = createEyeballs(PILE + 1)
    const random = createRandom(750 + stage)
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
    const spots = Array.from({ length: PILE + 1 }, (_, i) => {
      // 口の幅に沿って積み重なり、何個かは、下の縁からはみ出している
      const row = Math.floor(i / 6)
      const [across, up, out] = [-0.26 + (i % 6) * 0.104 + (row % 2) * 0.05 + (random() - 0.5) * 0.02, -0.075 + row * 0.068, 0.05 - row * 0.018 + random() * 0.02]
      const size = 0.036 + random() * 0.008
      return { at: [mx + across * cos + out * sin, my + up, mz - across * sin + out * cos] as Vec3, size, roll: new Quaternion().setFromAxisAngle(new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), random() * 6) }
    })
    packs[stage - 1] = { eyes, spots, fallen: null }
    const [x, z] = [mx + sin * 2.4, mz + cos * 2.4]
    return { parts: [{ parent: stage === 1 ? town.branch : town.laneSouth, object: eyes.mesh }], stops: [{ x, z, yaw: turn }] }
  }, {
    keep: true,
    show() {
      for (const pack of packs) pack.fallen = null
    },
    update(view, stage) {
      packs.slice(0, stage).forEach((pack, k) => {
        const { at: [mx, , mz], turn } = MACHINES[k]
        const away = view.away(mx, mz)
        if (away > 26) return
        if (pack.fallen === null && away < 3.1) {
          pack.fallen = view.clock
          view.cue('roll', mx, mz, 1)
        }
        target.set(view.x, 1.5, view.z)
        const age = pack.fallen === null ? 0 : view.clock - pack.fallen
        pack.spots.forEach(({ at, size, roll: rest }, i) => {
          if (i < PILE) {
            // 近づくと、奥から順に、瞳がこちらへ向く
            pack.eyes.set(i, at, size, rest, target, smooth(9 - (i % 5) * 0.8, 5 - (i % 5) * 0.6, away))
            return
          }
          const t = clamp01(age / 1.7)
          const [out, side] = [0.12 + 1.15 * (1 - (1 - t) ** 2), 0.18 * t]
          const fall = clamp01(age / 0.24)
          const y = Math.max(size, at[1] - (at[1] - size) * fall ** 2)
          const spot: Vec3 = [mx + Math.sin(turn) * out + Math.cos(turn) * side, y, mz + Math.cos(turn) * out - Math.sin(turn) * side]
          roll.setFromAxisAngle(new Vector3(Math.cos(turn), 0, -Math.sin(turn)), (out / size) * 0.8)
          pack.eyes.set(i, spot, pack.fallen === null ? 0 : size, roll, target, smooth(0.86, 1, t))
        })
        pack.eyes.commit(0.35 + 0.4 * smooth(8, 3, away))
      })
    },
  })
}

/** ANM-99: ポストに、204号室宛てのはがきが詰まっている。二夜明けると、自室の郵便受けの前にも散らばる */
export function createMailTrace({ town }: TraceHost): Trace {
  return createFixture((stage) => {
    const random = createRandom(9900 + stage)
    const { width, height } = POSTCARD
    const face = new PlaneGeometry(width, height)
    const uv = face.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / 2)
    const material = new MeshStandardNodeMaterial({ map: ownCardPicture(), roughness: 0.85, side: DoubleSide })
    const spots: { at: Vec3; turn: Vec3 }[] = []
    if (stage === 1) {
      // 口からはみ出して重なる束と、足元の山。ポストの正面は、向き 0.9
      const [px, pz, turn] = [-3.75, 6.6, 0.9]
      const local = (x: number, y: number, z: number): Vec3 => [px + x * Math.cos(turn) + z * Math.sin(turn), y, pz - x * Math.sin(turn) + z * Math.cos(turn)]
      for (let i = 0; i < 17; i++) spots.push({ at: local((random() - 0.5) * 0.15, 1.066 + i * 0.0021, 0.215 + random() * 0.03), turn: [-Math.PI / 2 + 0.34 + random() * 0.1, turn + (random() - 0.5) * 0.5, 0] })
      for (let i = 0; i < 120; i++) {
        const [a, r] = [(random() - 0.5) * 3, 0.24 + random() ** 1.4 * 1.05]
        const pile = 0.09 * smooth(0.9, 0.2, r) * random()
        spots.push({ at: local(Math.sin(a) * r, 0.135 - 0.1 * smooth(0.5, 0.62, r * Math.cos(a)) + pile + i * 0.0001, Math.cos(a) * r), turn: [-Math.PI / 2 + (random() - 0.5) * 0.5 * smooth(0, 0.05, pile), random() * 6.3, 0] })
      }
    } else {
      const x = doorX(3)
      for (let i = 0; i < 9; i++) spots.push({ at: [x + (random() - 0.5) * 0.16, FLATS.floor + 0.975 + i * 0.0026, DOOR_FACE - 0.035 - random() * 0.02], turn: [-Math.PI / 2 - 0.3 - random() * 0.12, Math.PI + (random() - 0.5) * 0.3, 0] })
      for (let i = 0; i < 90; i++) spots.push({ at: [x + (random() + random() - 1) * 1.1, FLATS.floor + 0.006 + i * 0.0003, DOOR_FACE - 0.06 - random() ** 1.3 * 0.9], turn: [-Math.PI / 2, random() < 0.5 ? Math.PI + (random() - 0.5) : random() * 6.3, 0] })
    }
    const cards = new InstancedMesh(face, material, spots.length)
    const pose = new Object3D()
    pose.rotation.order = 'YXZ'
    spots.forEach(({ at, turn }, i) => {
      pose.position.set(...at)
      pose.rotation.set(...turn)
      pose.updateMatrix()
      cards.setMatrixAt(i, pose.matrix)
    })
    cards.castShadow = false
    cards.receiveShadow = true
    cards.computeBoundingSphere()
    return { parts: [{ parent: stage === 1 ? town.arcade : town.deadEnd, object: cards }], stops: [stage === 1 ? { x: 0, z: 8.4, yaw: Math.PI / 2 } : CORRIDOR] }
  }, { keep: true })
}

/** 電柱に巻く貼り紙。facing は、読む人のいる向き（南が 0、東が π/2） */
interface Bill {
  section: 'west' | 'laneNorth' | 'laneSouth' | 'deadEnd'
  pole: readonly [number, number]
  facing: number
  y: number
}

const stick = ({ pole: [x, z], facing, y }: Bill, [wide, tall]: readonly [number, number], material: MeshStandardNodeMaterial): Object3D => {
  const holder = new Group()
  // 目の高さより上は、巻き付け広告の上に貼る
  const radius = y > 1.72 ? 0.1695 : 0.168 - (y / 9.4) * 0.06
  const arc = wide / radius
  addMesh(holder, new CylinderGeometry(radius - 0.004, radius, tall, 14, 1, true, -arc / 2, arc), material).castShadow = false
  // 四隅の粘着テープ
  const tape = brush(0.7)
  for (const s of [-1, 1]) for (const t of [-1, 1]) tape(holder, new CylinderGeometry(radius + 0.002, radius + 0.003, 0.03, 4, 1, true, s * (arc / 2 - 0.1) - 0.17, 0.34), 0x9a937c, [0, t * (tall / 2 - 0.006), 0]).castShadow = false
  return place(holder, [x, y, z], facing)
}

/** 風雨で縁のめくれた紙。しわと、端の汚れを足す */
function weather(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number): void {
  for (let i = 0; i < 9; i++) {
    ctx.strokeStyle = random() < 0.5 ? 'rgba(255, 252, 240, 0.12)' : 'rgba(40, 34, 20, 0.12)'
    ctx.lineWidth = 1 + random() * 3
    ctx.beginPath()
    ctx.moveTo(random() * w, 0)
    ctx.quadraticCurveTo(random() * w, h / 2, random() * w, h)
    ctx.stroke()
  }
  const stain = ctx.createLinearGradient(0, h * 0.8, 0, h)
  stain.addColorStop(0, 'rgba(90, 76, 44, 0)')
  stain.addColorStop(1, 'rgba(90, 76, 44, 0.3)')
  ctx.fillStyle = stain
  ctx.fillRect(0, 0, w, h)
}

const createWantedPicture = (): Texture => createPicture(560, 800, 601, (ctx, w, h, random) => {
  ctx.fillStyle = '#b6b2a4'
  ctx.fillRect(0, 0, w, h)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const write = (text: string, y: number, size: number, tone = '#191818', font = JP): void => {
    ctx.fillStyle = tone
    ctx.font = `900 ${size}px ${font}`
    ctx.fillText(text, w / 2, y, w - 50)
  }
  ctx.fillStyle = '#8a1c18'
  ctx.fillRect(0, 0, w, 118)
  write('情報をお寄せください', 62, 52, '#d8d4c4')
  // 部屋の扉の写真。前に、誰かが立っている
  const [px, py, pw, ph] = [120, 142, 320, 300]
  const wall = ctx.createLinearGradient(px, py, px + pw, py)
  wall.addColorStop(0, '#5c5e58')
  wall.addColorStop(1, '#3c3e3a')
  ctx.fillStyle = wall
  ctx.fillRect(px, py, pw, ph)
  ctx.fillStyle = '#46524e'
  ctx.fillRect(px + 96, py + 34, 128, ph - 34)
  ctx.fillStyle = '#8d9088'
  ctx.fillRect(px + 142, py + 62, 36, 22)
  ctx.save()
  ctx.beginPath()
  ctx.rect(px, py, pw, ph)
  ctx.clip()
  ctx.filter = 'blur(5px)'
  ctx.fillStyle = '#121312'
  ctx.beginPath()
  ctx.ellipse(px + 164, py + 128, 34, 42, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(px + 164, py + 290, 84, 124, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  write('灯荘 204号室の方', 496, 56)
  write('最後に見た人は いませんか', 566, 40)
  write('声・物音・部屋の明かり', 634, 36, '#33302a')
  write('どんなことでも かまいません', 684, 36, '#33302a')
  ctx.fillStyle = '#191818'
  ctx.fillRect(50, 720, w - 100, 3)
  write('西町三丁目 町内会', 757, 34)
  weather(ctx, w, h, random)
})

/** ANM-60: 電柱に、204号室の住人の情報を求める貼り紙。二夜明けると、行き止まりの道にも増える */
export function createWantedTrace({ town }: TraceHost): Trace {
  let material: MeshStandardNodeMaterial | null = null
  const bills: readonly (readonly Bill[])[] = [
    [{ section: 'west', pole: [-20.2, -3.15], facing: 0, y: 1.42 }, { section: 'laneNorth', pole: [47.1, 28.4], facing: -Math.PI / 2, y: 1.42 }, { section: 'laneSouth', pole: [47.1, 40.2], facing: -Math.PI / 2, y: 1.42 }],
    [{ section: 'laneSouth', pole: [40.8, 52], facing: Math.PI / 2, y: 1.42 }, { section: 'deadEnd', pole: [57, 65.9], facing: -Math.PI / 2, y: 1.42 }, { section: 'deadEnd', pole: [77.4, 65.9], facing: -2.3, y: 1.42 }],
  ]
  return createFixture((stage) => {
    material ??= new MeshStandardNodeMaterial({ map: createWantedPicture(), roughness: 0.85, side: DoubleSide })
    const paper = material
    return {
      parts: bills[stage - 1].map((bill) => ({ parent: town[bill.section], object: stick(bill, [0.33, 0.471], paper) })),
      stops: stage === 1 ? [{ x: -20, z: 0, yaw: 0 }, { x: 44.6, z: 30, yaw: -Math.PI / 2 }] : [{ x: 44, z: 54, yaw: Math.PI / 2 }, { x: 54, z: 62.6, yaw: Math.PI + 0.6 }],
    }
  }, { keep: true })
}

const createCatBill = (photo: HTMLCanvasElement | null): Texture => createPicture(560, 800, 671, (ctx, w, h, random) => {
  ctx.fillStyle = '#b9b39d'
  ctx.fillRect(0, 0, w, h)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const write = (text: string, y: number, size: number, tone = '#221c18'): void => {
    ctx.fillStyle = tone
    ctx.font = `900 ${size}px ${JP}`
    ctx.fillText(text, w / 2, y, w - 46)
  }
  write('さがしています', 70, 72, '#9c241c')
  ctx.fillStyle = '#d2cdbc'
  ctx.fillRect(38, 128, 484, 370)
  if (photo) ctx.drawImage(photo, 48, 138, 464, 350)
  write('ミケ', 556, 84)
  write('メス 3歳　赤い首輪に鈴', 632, 38)
  write('名前を呼ぶと 返事をします', 690, 38)
  write('見つけても 追いかけないでください', 752, 32, '#9c241c')
  weather(ctx, w, h, random)
})

/** ANM-67: 同じ人間の写真の「迷い猫」の貼り紙。二夜明けると、灯荘の近くに増える */
export function createCatBillTrace({ town, humanPhoto }: TraceHost): Trace {
  let material: MeshStandardNodeMaterial | null = null
  const bills: readonly (readonly Bill[])[] = [
    [{ section: 'west', pole: [-3.5, -3.5], facing: -0.8, y: 1.42 }, { section: 'laneSouth', pole: [47.1, 40.2], facing: -Math.PI / 2, y: 2 }, { section: 'laneSouth', pole: [40.8, 67.8], facing: 2.5, y: 1.42 }],
    [{ section: 'laneSouth', pole: [40.8, 52], facing: Math.PI / 2, y: 2 }, { section: 'deadEnd', pole: [57, 65.9], facing: -2.1, y: 2 }, { section: 'deadEnd', pole: [77.4, 65.9], facing: -2.3, y: 2 }],
  ]
  return createFixture((stage) => {
    material ??= new MeshStandardNodeMaterial({ map: createCatBill(humanPhoto()), roughness: 0.85, side: DoubleSide })
    const paper = material
    return {
      parts: bills[stage - 1].map((bill) => ({ parent: town[bill.section], object: stick(bill, [0.33, 0.471], paper) })),
      stops: stage === 1 ? [{ x: -6, z: 0, yaw: -0.6 }, { x: 44.6, z: 42, yaw: -Math.PI / 2 }] : [{ x: 44, z: 54, yaw: Math.PI / 2 }, { x: 54, z: 62.6, yaw: Math.PI + 0.6 }],
    }
  }, { keep: true })
}

/** ANM-62: 町内会の掲示板に、204号室への知らせ。二夜明けると、同じ紙が、廊下のすべての玄関に貼られている */
export function createNoticeTrace({ town }: TraceHost): Trace {
  let material: MeshStandardNodeMaterial | null = null
  const paper = (): MeshStandardNodeMaterial => (material ??= new MeshStandardNodeMaterial({
    roughness: 0.85,
    map: createPicture(600, 840, 621, (ctx, w, h, random) => {
      ctx.fillStyle = '#b4b0a2'
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = '#2a2622'
      ctx.lineWidth = 6
      ctx.strokeRect(24, 24, w - 48, h - 48)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const write = (text: string, y: number, size: number, tone = '#1c1a18'): void => {
        ctx.fillStyle = tone
        ctx.font = `900 ${size}px ${MINCHO}`
        ctx.fillText(text, w / 2, y, w - 90)
      }
      write('お知らせ', 104, 78)
      ctx.fillRect(70, 160, w - 140, 4)
      write(OWN_ADDRESS[1], 236, 74, '#8a1a16')
      write('の方へ', 320, 52)
      write('今夜も 同じ時刻に', 440, 52)
      write('お部屋へ うかがいます', 516, 52)
      write('明かりは つけたままで', 634, 46)
      write('お待ちください', 700, 46)
      weather(ctx, w, h, random)
    }),
  }))
  return createFixture((stage) => {
    const parts: { parent: Object3D; object: Object3D }[] = []
    if (stage === 1) {
      const sheetOf = new Group()
      // 掲示板の紙の上に、1枚だけ新しい紙が重なる
      addMesh(sheetOf, new PlaneGeometry(0.5, 0.7), paper(), [0.02, 1.4, 0.043], [0, 0, -0.02]).castShadow = false
      const pin = brush(0.4)
      for (const x of [-0.2, 0.24]) pin(sheetOf, new SphereGeometry(0.011, 8, 6), 0xa82018, [x, 1.725, 0.047])
      parts.push({ parent: town.laneSouth, object: place(sheetOf, [47.2, 0, 48.4], Math.PI + 0.6) })
      return { parts, stops: [{ x: 45, z: 46.6, yaw: 0.9 - Math.PI }] }
    }
    const pasted = new Group()
    for (const room of [0, 1, 2, 3]) addMesh(pasted, new PlaneGeometry(0.24, 0.336), paper(), [doorX(room) + 0.02, FLATS.floor + 1.33, DOOR_FACE - 0.004], [0, Math.PI, room % 2 ? 0.03 : -0.02]).castShadow = false
    parts.push({ parent: town.deadEnd, object: pasted })
    return { parts, stops: [CORRIDOR] }
  }, { keep: true })
}

/** 菊を挿した花立て。原点は床で、正面は +Z */
function createFlowerStand(library: SurfaceLibrary, seed: number, name: string): Group {
  const stand = new Group()
  const random = createRandom(seed)
  const matte = brush(0.8)
  const petals = [library.material('cloth', 0x8c8a80), library.material('cloth', 0x8a7430)]
  const leaf = library.material('plant', 0x2c4a2c)
  // 竹の三脚と、花を挿す籠
  for (const [x, z] of [[-0.2, 0.1], [0.2, 0.1], [0, -0.13]] as const) {
    const leg = matte(stand, new CylinderGeometry(0.011, 0.013, 0.66, 8), 0x6a6438, [x * 0.7, 0.32, z * 0.7])
    leg.rotation.set(z * 0.9, 0, -x * 0.9)
  }
  matte(stand, turned([[0.09, 0.5], [0.13, 0.52], [0.16, 0.7], [0.17, 0.72], [0.15, 0.72], [0.11, 0.56], [0, 0.55]], 24), 0x4a3a22)
  // 白と黄の菊を、丸い山になるように挿す
  const flower = createChrysanthemum(seed + 1)
  const up = new Vector3(0, 1, 0)
  for (let i = 0; i < 40; i++) {
    const [a, r] = [i * 2.39996, Math.sqrt((i + 0.5) / 40)]
    const out = new Vector3(Math.cos(a) * r * 0.29, 0.34 * Math.sqrt(1 - (r * 0.86) ** 2), Math.sin(a) * r * 0.24)
    const head = out.clone().add(new Vector3(0, 0.74, 0))
    const bloom = addMesh(stand, flower.clone(), petals[i % 5 === 2 ? 1 : 0], [head.x, head.y, head.z])
    bloom.quaternion.setFromUnitVectors(up, out.normalize())
    bloom.scale.setScalar(1.1 + random() * 0.35)
  }
  for (let i = 0; i < 26; i++) {
    const a = i * 1.1
    addMesh(stand, new SphereGeometry(1, 6, 4), leaf, [Math.cos(a) * 0.21, 0.76 + random() * 0.18, Math.sin(a) * 0.18], [0.5, -a, 0.6]).scale.set(0.085, 0.004, 0.026)
  }
  // 名札。宛名だけで、差出人はない
  matte(stand, roundedBox([0.15, 0.5, 0.016], 0.003), 0x8a7d60, [0, 0.47, 0.2])
  const label = createPicture(150, 500, seed, (ctx, w, h) => {
    ctx.fillStyle = '#a89c7e'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#16120e'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const parts = [...name.matchAll(/\d+|\S/g)].map(([part]) => part)
    const step = (h - 40) / parts.length
    parts.forEach((part, i) => {
      ctx.font = `900 ${Math.min(step * 0.92, 92) * (part.length > 2 ? 0.72 : 1)}px ${MINCHO}`
      ctx.fillText(part, w / 2, 20 + (i + 0.5) * step)
    })
  })
  addMesh(stand, new PlaneGeometry(0.146, 0.49), new MeshStandardNodeMaterial({ map: label, roughness: 0.8 }), [0, 0.47, 0.2085]).castShadow = false
  return stand
}

/** ANM-39: 204号室の前に、名前の入った供花。二夜明けると、廊下の端まで並ぶ */
export function createCondolenceTrace({ library, town }: TraceHost): Trace {
  return createFixture((stage) => {
    const row = new Group()
    const floor = FLATS.floor
    const at = stage === 1 ? [HOME.x + 3.32] : [HOME.x + 2.35, HOME.x + 0.65, HOME.x - 0.4, HOME.x - 2.1, HOME.x - 3.2]
    at.forEach((x, i) => row.add(place(createFlowerStand(library, 390 + i + stage * 10, '204号室様'), [x, floor, HOME.z + FLATS.back - 0.27], Math.PI + (stage === 1 ? 0.25 : 0.1))))
    if (stage === 1) {
      // 扉の前の、香炉と、燃え残りの線香
      const matte = brush(0.7)
      const bowl = new Group()
      matte(bowl, turned([[0, 0], [0.05, 0], [0.075, 0.03], [0.07, 0.065], [0.062, 0.062], [0.06, 0.05], [0, 0.05]], 24), 0x3a4644)
      for (const [x, z] of [[-0.012, 0], [0.01, 0.008], [0.004, -0.014]] as const) {
        matte(bowl, new CylinderGeometry(0.0016, 0.0016, 0.09, 5), 0x4a5a34, [x, 0.09, z])
        addMesh(bowl, new SphereGeometry(0.0035, 6, 5), new MeshBasicMaterial({ color: 0xff5a20 }), [x, 0.136, z]).castShadow = false
      }
      row.add(place(bowl, [HOME.x + 3.5, floor, HOME.z + FLATS.back - 0.62]))
    }
    return { parts: [{ parent: town.deadEnd, object: row }], stops: [CORRIDOR, { x: HOME.x + 1, z: HOME.z - 5.7, yaw: -Math.PI / 2 }] }
  }, { keep: true })
}

/** ANM-61: アパートのドアが、全部少し開いている。通り過ぎて目を離すと、もう少し開く */
export function createAjarTrace({ library, town }: TraceHost): Trace {
  const { width: w, height: h, slot } = FLAT_DOOR
  interface Leaf {
    pivot: Group
    x: number
    upper: boolean
    open: number
    wanted: number
    rest: number
  }
  const leaves: Leaf[] = []
  return createFixture(() => {
    const rows = new Group()
    const hollow = new MeshBasicMaterial({ color: 0x010101 })
    const [upper, lower] = [library.material('paintedMetal', 0x6c7a78, 0.25), library.material('paintedMetal', 0x5a6664, 0.25)]
    const metal = brush(0.32, 0.7)
    const matte = brush(0.7)
    for (const [floor, count] of [[FLATS.floor, 3], [0, 4]] as const) {
      for (let room = 0; room < count; room++) {
        const x = doorX(room)
        const base = floor > 0
        // 元の扉の前に、暗い口と、手前へ開いた扉を重ねる。奥は、何も見えない
        const face = base ? DOOR_FACE - 0.012 : HOME.z + FLATS.back - 0.052
        addMesh(rows, new PlaneGeometry(w, h), hollow, [x, floor + h / 2, face], [0, Math.PI, 0]).castShadow = false
        const pivot = markDynamic(new Group())
        pivot.position.set(x + w / 2, floor, face - 0.012)
        addMesh(pivot, roundedBox([w, h - 0.01, 0.036], 0.004, 1.2), base ? upper : lower, [-w / 2, h / 2, 0])
        if (base) {
          matte(pivot, new PlaneGeometry(slot.width, slot.height), 0x040404, [-w / 2, slot.y, -0.0195], [0, Math.PI, 0]).castShadow = false
          addMesh(pivot, new PlaneGeometry(0.16, 0.1), new MeshStandardNodeMaterial({ map: createLettering([0.16, 0.1], '#a0a39f', '#23282a', [FLATS.doors[room][0]]), roughness: 0.6 }), [-w / 2, 1.72, -0.0195], [0, Math.PI, 0]).castShadow = false
        }
        for (const s of [-1, 1]) metal(pivot, turned([[0.016, 0], [0.014, 0.02], [0.013, 0.034], [0.026, 0.044], [0.03, 0.058], [0.024, 0.072], [0, 0.076]], 20), 0x9a9d9e, [-w + 0.09, 1.03, s * 0.018], [s * Math.PI / 2, 0, 0])
        mergeStatic(pivot)
        rows.add(pivot)
        const rest = 0.2 + ((room * 7 + count) % 5) * 0.035
        leaves.push({ pivot, x, upper: base, open: rest, wanted: rest, rest })
      }
    }
    return { parts: [{ parent: town.deadEnd, object: rows }], stops: [CORRIDOR, { x: HOME.x + 3, z: HOME.z - 5.7, yaw: Math.PI / 2 }] }
  }, {
    same: true,
    show() {
      for (const leaf of leaves) {
        leaf.open = leaf.wanted = leaf.rest
        leaf.pivot.rotation.y = -leaf.open
      }
    },
    update(view) {
      for (const leaf of leaves) {
        const z = HOME.z + FLATS.back
        if (leaf.upper && leaf.wanted === leaf.rest && view.z < HOME.z - 4 && view.x > leaf.x + 1.1 && view.hidden(leaf.x, z)) {
          leaf.wanted = 0.82
          view.cue('creak', leaf.x, z, 1)
        }
        if (Math.abs(leaf.wanted - leaf.open) < 0.002) continue
        leaf.open += (leaf.wanted - leaf.open) * Math.min(1, view.delta * 1.4)
        leaf.pivot.rotation.y = -leaf.open
      }
    },
  })
}

/** ANM-18: 廊下のドアが増え、204号室がいくつもある。鍵が合うのは、一番奥だけ */
export function createDoorsTrace({ library, town }: TraceHost): Trace {
  return createFixture((stage) => {
    const row = new Group()
    // 玄関脇の小窓の上に、もとからあったように立つ
    for (const x of stage === 1 ? [2.79] : [-2.69, 0.06]) row.add(place(createFlatDoor(library, '204', 0x62706e).object, [HOME.x + x, FLATS.floor, HOME.z + FLATS.back - 0.115], Math.PI))
    return { parts: [{ parent: town.deadEnd, object: row }], stops: [CORRIDOR] }
  }, { keep: true })
}

/** ANM-37: 道にブランコがある。通ると、誰も乗っていない片方だけが揺れ出す。二夜明けると、灯荘の窓の下へ移っている */
export function createSwingTrace({ library, town }: TraceHost): Trace {
  const spots = [{ at: [1.2, -6.6], turn: 0.18, near: 11 }, { at: [81.6, 57.95], turn: 0, near: 12 }] as const
  const swings: ReturnType<typeof createSwing>[] = []
  let started: number | null = null
  let nextCreak = 0
  const angleAt = (t: number): number => 0.62 * smooth(0, 4, t) * Math.sin(t * 2.35)
  return createFixture((stage) => {
    const swing = createSwing(library)
    const { at: [x, z], turn } = spots[stage - 1]
    place(swing.object, [x, stage === 2 ? 0.03 : 0, z], turn)
    swings[stage] = swing
    return { parts: [{ parent: stage === 1 ? town.north : town.deadEnd, object: swing.object }], stops: [stage === 1 ? { x: 0, z: 0, yaw: 0 } : { x: 78, z: 63, yaw: -0.5 }] }
  }, {
    show(stage) {
      started = null
      swings[stage]?.setAngle(0)
    },
    update(view, stage) {
      const { at: [x, z], near } = spots[stage - 1]
      const away = view.away(x, z)
      if (started === null) {
        if (away > near) return
        started = view.clock
        nextCreak = 1.2
      }
      if (away > 34) return
      const t = view.clock - started
      swings[stage].setAngle(angleAt(t))
      view.moved()
      if (t > nextCreak) {
        // 揺れの折り返しごとに、金具が軋む
        nextCreak = t + Math.PI / 2.35
        view.cue('swing', x, z, Math.max(0, 1 - away / 30) ** 1.6)
      }
    },
    blocks(x, z, stage) {
      const { at: [sx, sz] } = spots[stage - 1]
      return Math.abs(x - sx) < 1.5 && Math.abs(z - sz) < 1
    },
  })
}

/** 防犯の貼り紙を貼る所。[区画, x, y, z, 向き] */
const WATCHES = [['laneSouth', 47.755, 1.02, 52.9, -Math.PI / 2], ['laneSouth', 47.755, 1.02, 57.3, -Math.PI / 2], ['deadEnd', 69.105, 1.02, 58.6, -Math.PI / 2]] as const
const POSTER = [0.62, 0.86] as const

/** ANM-11: いつも貼ってある防犯の貼り紙の目が、通る人を追う */
export function createWatchingTrace({ town }: TraceHost): Trace {
  const picture = createPicture(620, 860, 111, (ctx, w, h, random) => {
    ctx.fillStyle = '#a89c34'
    ctx.fillRect(0, 0, w, h)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const write = (text: string, y: number, size: number, tone: string): void => {
      ctx.fillStyle = tone
      ctx.font = `900 ${size}px ${JP}`
      ctx.fillText(text, w / 2, y, w - 40)
    }
    ctx.fillStyle = '#14130f'
    ctx.fillRect(0, 0, w, 150)
    write('見ているぞ', 80, 104, '#b0a43c')
    // 太い縁取りの、両目
    for (const s of [-1, 1]) {
      const x = w / 2 + s * 145
      ctx.fillStyle = '#14130f'
      ctx.beginPath()
      ctx.moveTo(x - s * 128, 392)
      ctx.quadraticCurveTo(x - s * 20, 232, x + s * 142, 300)
      ctx.quadraticCurveTo(x + s * 96, 470, x - s * 30, 460)
      ctx.quadraticCurveTo(x - s * 98, 446, x - s * 128, 392)
      ctx.fill()
      ctx.fillStyle = '#b9b7ac'
      ctx.beginPath()
      ctx.ellipse(x, 372, 98, 62, s * -0.14, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#14130f'
      ctx.lineWidth = 22
      ctx.beginPath()
      ctx.moveTo(x - s * 124, 268)
      ctx.quadraticCurveTo(x + s * 10, 186, x + s * 148, 216)
      ctx.stroke()
    }
    write('地域の目が 守ります', 588, 56, '#14130f')
    write('空き巣・不審者に注意', 668, 48, '#14130f')
    ctx.fillStyle = '#14130f'
    ctx.fillRect(0, 740, w, 120)
    write('西町三丁目 町内会', 800, 50, '#b0a43c')
    weather(ctx, w, h, random)
  })
  const paper = new MeshStandardNodeMaterial({ map: picture, roughness: 0.6 })
  const ink = new MeshBasicMaterial({ color: 0x080808 })
  const [wide, tall] = POSTER
  const pupils = WATCHES.map(([section, x, y, z, turn]) => {
    const holder = markDynamic(new Group())
    addMesh(holder, new PlaneGeometry(wide, tall), paper).castShadow = false
    const pair = new Group()
    for (const s of [-1, 1]) addMesh(pair, new CircleGeometry(0.043, 24), ink, [s * 0.145, (0.5 - 372 / 860) * tall, 0.002]).castShadow = false
    mergeStatic(pair)
    holder.add(markDynamic(pair))
    place(holder, [x, y, z], turn)
    town[section].add(holder)
    return { pair, x, y, z, turn, seen: 0 }
  })
  return {
    build: () => [],
    show() {
      for (const pupil of pupils) {
        pupil.pair.position.set(0, 0, 0)
        pupil.seen = 0
      }
    },
    update(view) {
      for (const pupil of pupils) {
        const away = view.away(pupil.x, pupil.z)
        if (away > 16) continue
        // 白目の中に収まる範囲で、相手のいる向きへ寄せる。少し遅れて付いてくる
        const across = (view.x - pupil.x) * Math.cos(pupil.turn) - (view.z - pupil.z) * Math.sin(pupil.turn)
        const depth = Math.max(0.6, (view.x - pupil.x) * Math.sin(pupil.turn) + (view.z - pupil.z) * Math.cos(pupil.turn))
        const wanted = 0.054 * Math.max(-1, Math.min(1, (across / depth) * 0.8))
        const rate = Math.min(1, view.delta * 9)
        pupil.pair.position.x += (wanted - pupil.pair.position.x) * rate
        pupil.pair.position.y += (0.012 * smooth(4, 1.5, away) - pupil.pair.position.y) * rate
      }
    },
  }
}

/** ANM-25: 足音が、1人分多い。立ち止まると、1歩だけ遅れて止まる */
export function createExtraStepTrace(): Trace {
  let [stride, idle, owed, last, delay] = [0, 0, false, 0, -1]
  let side = 1
  return {
    build: () => [],
    show() {
      ;[stride, idle, owed, last, delay] = [0, 0, false, 0, -1]
    },
    update(view, stage) {
      const moved = view.distance - last
      last = view.distance
      // 一夜明けた日は枝道から、二夜明けた日は初めから付いてくる
      if (stage === 1 && view.x < 6) return
      const step = Math.floor((view.distance + 0.31) / 0.74)
      /** 体のすぐ後ろの、左右どちらか */
      const at = (): [number, number] => [view.x + Math.sin(view.yaw) * 1.1 + Math.cos(view.yaw) * side * 0.7, view.z + Math.cos(view.yaw) * 1.1 - Math.sin(view.yaw) * side * 0.7]
      const level = 0.5 + 0.2 * stage
      if (step > stride) {
        stride = step
        if (step % 23 === 0) side = -side
        owed = true
        view.cue('step', ...at(), level)
      }
      idle = moved > 0.0004 ? 0 : idle + view.delta
      if (owed && idle > 0.42) {
        owed = false
        delay = 0.32
        view.cue('step', ...at(), level * 1.1)
      }
      if (delay > 0 && (delay -= view.delta) <= 0 && stage === 2) view.cue('breath', ...at(), 0.8)
    },
  }
}

/** ANM-35 のカーブミラーの位置（X, Z）と、歩く人との距離で決まる、映る人の近さ（0〜1） */
export const MIRROR_AT = [41.3, 48.5] as const
export const mirrorNearness = (stage: number, away: number): number => clamp01((stage === 2 ? 0.34 : 0.12) + (stage === 2 ? 0.62 : 0.6) * smooth(13, 2.6, away))

/** ANM-35: カーブミラーの中にだけ、後ろに人がいる。近づくほど、その人も近づいている */
export function createMirrorTrace({ mirror }: TraceHost): Trace {
  return {
    build: () => [{ x: 44, z: 44, yaw: Math.PI }],
    show(stage) {
      mirror.setCorrupted(stage > 0)
      mirror.setNearness(0)
    },
    update(view, stage) {
      const away = view.away(...MIRROR_AT)
      mirror.setNearness(mirrorNearness(stage, away))
    },
  }
}
