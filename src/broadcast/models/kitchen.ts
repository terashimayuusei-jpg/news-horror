import { Color, CylinderGeometry, Group, MeshPhysicalNodeMaterial, PlaneGeometry, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, glow, markDynamic, mergeStatic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { FOLDED } from './foldedMan.ts'
import { addFaucet } from './plumbing.ts'
import { brush } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 勝手に開く吊り戸棚。中の広さは、異変の人がちょうど収まる大きさ。at は内側の底の中央で、いちばん手前（m） */
export const CUPBOARD = { at: [0.08, 1.46, 0.4], board: 0.02 } as const

/** 流しの台の高さと奥行き（m） */
const COUNTER = { height: 0.84, depth: 0.58 } as const

/** 古い住宅の台所。流し・こんろ・吊り戸棚の並び・窓。奥の壁は z = 0、部屋の側が +Z で、原点は床。勝手に開く戸棚の所は、空けてある。 */
export function createKitchen(library: SurfaceLibrary): Group {
  const room = new Group()
  const [matte, gloss, steel] = [brush(0.85), brush(0.35), brush(0.32, 0.65)]
  addMesh(room, worldBox(7, 0.1, 6, 1.4), library.material('wood', 0x9a7a56), [0, -0.05, 2.6])
  const wall = library.material('interior', 0xa39b88)
  addMesh(room, worldBox(7, 2.6, 0.1, 2.4), wall, [0, 1.3, -0.05])
  for (const s of [-1, 1]) addMesh(room, worldBox(0.1, 2.6, 6, 2.4), wall, [s * 2.15, 1.3, 2.6])
  addMesh(room, worldBox(7, 0.08, 6, 2.4), library.material('interior', 0x8d877a), [0, 2.6, 2.6]).castShadow = false
  // 流しの前のタイル
  const tiles = createPicture(512, 512, 84, (ctx, w, h, random) => {
    ctx.fillStyle = '#6d6a60'
    ctx.fillRect(0, 0, w, h)
    const pitch = w / 5
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        const level = 0.93 + random() * 0.1
        ctx.fillStyle = `rgb(${158 * level}, ${164 * level}, ${156 * level})`
        ctx.fillRect(x * pitch + 2.5, y * pitch + 2.5, pitch - 5, pitch - 5)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)'
        ctx.fillRect(x * pitch + 5, y * pitch + 5, pitch - 10, 3)
      }
    }
  })
  const glazed = glow(0x000000, 0, tiles)
  glazed.color.set(0xffffff)
  glazed.roughness = 0.3
  for (let i = 0; i < 8; i++) addMesh(room, new PlaneGeometry(0.5375, 0.5375), glazed, [-1.88 + i * 0.5375, COUNTER.height + 0.27, 0.004]).castShadow = false

  // 流しの台。引き出しと、開き戸
  const panel = library.material('wood', 0xa78a66)
  const { height, depth } = COUNTER
  addMesh(room, worldBox(4.2, 0.09, depth - 0.08, 1.2), library.material('wood', 0x4e4032), [0, 0.045, depth / 2 - 0.04])
  addMesh(room, worldBox(4.2, height - 0.12, depth - 0.03, 1.2), panel, [0, (height + 0.06) / 2, depth / 2 - 0.015])
  for (let i = 0; i < 7; i++) {
    const x = -1.86 + i * 0.6
    const drawer = i % 3 === 1
    for (const [y, tall] of drawer ? [[0.71, 0.15], [0.545, 0.15], [0.29, 0.33]] as const : [[0.445, 0.67]] as const) {
      addMesh(room, roundedBox([0.588, tall, 0.02], 0.004, 0.9, !drawer), panel, [x, y, depth - 0.004])
      steel(room, pipe([[-0.05, 0, 0], [-0.045, 0, 0.018], [0.045, 0, 0.018], [0.05, 0, 0]], 0.0042, 14, 7), 0x9a9da0, drawer ? [x, y + tall / 2 - 0.035, depth + 0.006] : [x + (i % 2 ? 0.2 : -0.2), 0.7, depth + 0.006])
    }
  }
  const top = library.material('paintedMetal', 0x8e9496, 0.75)
  addMesh(room, roundedBox([4.2, 0.035, depth + 0.03], 0.008, 1.1), top, [0, height - 0.004, depth / 2 + 0.01])
  // 流しの鉢は、縁と暗い底で見せる
  steel(room, roundedBox([0.72, 0.012, 0.42], 0.005), 0xa4a9ab, [-0.95, height + 0.016, 0.31])
  matte(room, roundedBox([0.66, 0.006, 0.36], 0.003), (_, _y, z) => new Color(0x55595a).multiplyScalar(0.7 - z * 1.1), [-0.95, height + 0.021, 0.31])
  const tap = new Group()
  addFaucet(tap, steel, matte)
  tap.position.set(-0.95, 0.36, 0.0)
  room.add(tap)
  // 水切りの籠と、伏せた皿・湯呑み
  for (let i = 0; i < 9; i++) steel(room, new CylinderGeometry(0.0022, 0.0022, 0.3, 6).rotateX(Math.PI / 2), 0xa4a9ab, [-0.44 + i * 0.045, height + 0.032, 0.3])
  for (const y of [0.032, 0.11]) steel(room, pipe([[-0.46, y, 0.14], [-0.06, y, 0.14], [-0.06, y, 0.46], [-0.46, y, 0.46]].map(([x, dy, z]): Vec3 => [x, height + dy, z]), 0.003, 50, 6, true), 0xa4a9ab)
  for (let i = 0; i < 5; i++) gloss(room, turned([[0, 0], [0.05, 0.002], [0.098, 0.014], [0.1, 0.017], [0.05, 0.007], [0, 0.005]], 30).rotateX(1.35), i % 2 ? 0xa6aaa6 : 0x8fa0a8, [-0.4 + i * 0.045, height + 0.125, 0.29])
  for (const [i, x] of [-0.15, -0.09].entries()) gloss(room, turned([[0.036, 0.0], [0.034, 0.05], [0.024, 0.074], [0, 0.076]], 24), i ? 0x6c7f72 : 0x9c8a70, [x, height + 0.036, 0.24 + i * 0.1])

  // こんろと、鍋
  steel(room, roundedBox([0.58, 0.05, 0.44], 0.012), 0x55595b, [0.78, height + 0.04, 0.32])
  for (const s of [-1, 1]) {
    steel(room, new TorusGeometry(0.075, 0.008, 8, 32).rotateX(Math.PI / 2), 0x2c2e30, [0.78 + s * 0.145, height + 0.072, 0.3])
    for (let i = 0; i < 5; i++) steel(room, worldBox(0.055, 0.012, 0.007).translate(0.085, 0, 0).rotateY((i / 5) * Math.PI * 2), 0x26282a, [0.78 + s * 0.145, height + 0.08, 0.3])
    matte(room, new CylinderGeometry(0.019, 0.021, 0.02, 20).rotateX(Math.PI / 2), 0x1c1e20, [0.78 + s * 0.15, height + 0.038, 0.548])
  }
  gloss(room, turned([[0, 0.002], [0.1, 0.002], [0.112, 0.014], [0.114, 0.11], [0.118, 0.114], [0.115, 0.118], [0.06, 0.134], [0, 0.138]], 44), 0x7a3a2c, [0.635, height + 0.086, 0.3])
  matte(room, new SphereGeometry(0.014, 16, 12), 0x1a1c1e, [0.635, height + 0.234, 0.3])
  for (const s of [-1, 1]) matte(room, pipe([[0.11, 0, -0.03], [0.142, 0.004, -0.022], [0.142, 0.004, 0.022], [0.11, 0, 0.03]], 0.0055, 16, 8).rotateY(s > 0 ? 0 : Math.PI), 0x1a1c1e, [0.635, height + 0.18, 0.3])
  gloss(room, turned([[0, 0.002], [0.078, 0.002], [0.086, 0.012], [0.088, 0.075], [0.091, 0.077], [0.084, 0.077], [0.082, 0.016], [0, 0.01]], 40), 0x9ba0a2, [0.925, height + 0.086, 0.3])
  matte(room, pipe([[0, 0, 0.085], [0, 0.012, 0.13], [0, 0.02, 0.25]], 0.0095, 14, 10), 0x2c241e, [0.925, height + 0.145, 0.3], [0, 0.7, 0])

  // 吊り戸棚の並び。真ん中の1つだけ、別に作る
  const { at: [cx, cy, cz], board } = CUPBOARD
  const [wide, tall] = [FOLDED.width + board * 2, FOLDED.height + board * 2]
  for (const [from, to] of [[-1.9, cx - wide / 2 - 0.006], [cx + wide / 2 + 0.006, 1.95]] as const) {
    const [long, middle] = [to - from, (from + to) / 2]
    addMesh(room, worldBox(long, tall, cz - 0.004, 1.2), panel, [middle, cy + FOLDED.height / 2, cz / 2])
    const count = Math.max(Math.round(long / 0.44), 1)
    for (let i = 0; i < count; i++) {
      const [w, x] = [long / count, from + ((i + 0.5) * long) / count]
      addMesh(room, roundedBox([w - 0.008, tall - 0.012, 0.02], 0.004, 0.9, true), panel, [x, cy + FOLDED.height / 2, cz + 0.008])
      steel(room, pipe([[0, -0.05, 0], [0, -0.045, 0.018], [0, 0.045, 0.018], [0, 0.05, 0]], 0.0042, 14, 7), 0x9a9da0, [x + (i % 2 ? -1 : 1) * (w / 2 - 0.04), cy + 0.09, cz + 0.018])
    }
  }
  // 戸棚の下の、レードルと布巾
  steel(room, new CylinderGeometry(0.005, 0.005, 0.86, 10).rotateZ(Math.PI / 2), 0x9a9da0, [cx + 0.02, cy - 0.075, 0.12])
  for (const [i, x] of [-0.34, -0.25, -0.16].entries()) {
    steel(room, pipe([[0, 0.012, 0], [0, 0, 0.006], [0, -0.03, 0.002], [0, -0.21, 0]], 0.0038, 16, 7), 0xa4a9ab, [cx + x, cy - 0.075, 0.12])
    steel(room, i === 1 ? roundedBox([0.07, 0.085, 0.004], 0.0015) : new SphereGeometry(0.036, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI).scale(1, 0.8, 1), 0xa4a9ab, [cx + x, cy - (i === 1 ? 0.32 : 0.285), 0.122])
  }
  const relief = createRelief(85)
  matte(room, sheet(22, 24, [1, 1], 1, (u, v) => [cx + 0.2 + (u - 0.5) * 0.24, cy - 0.07 - (1 - v) * 0.27, 0.132 + 0.007 * Math.sin(u * 21) * (1 - v) + 0.003 * relief(u * 6, v * 5)]), (x, y) => new Color(Math.abs(((x * 26) % 1) - 0.5) < 0.07 || Math.abs(((y * 26) % 1) - 0.5) < 0.07 ? 0x8a4438 : 0xa6a294))
  // 左の窓と、薄いカーテン越しの昼の光
  const day = createPicture(128, 256, 86, (ctx, w, h) => {
    const light = ctx.createLinearGradient(0, 0, 0, h)
    light.addColorStop(0, '#c2d2de')
    light.addColorStop(1, '#9aa89c')
    ctx.fillStyle = light
    ctx.fillRect(0, 0, w, h)
    for (let x = 0; x < w; x += 9) {
      ctx.fillStyle = `rgba(60, 72, 78, ${0.08 + 0.1 * ((x * 7) % 5) / 5})`
      ctx.fillRect(x, 0, 4, h)
    }
  })
  addMesh(room, new PlaneGeometry(1, 0.95).rotateY(Math.PI / 2), glow(0xffffff, 0.75, day), [-2.09, 1.52, 1.35]).castShadow = false
  const frame = library.material('wood', 0x6e543a)
  for (const s of [-1, 1]) {
    addMesh(room, roundedBox([0.05, 1.05, 0.06], 0.006, 0.9, true), frame, [-2.07, 1.52, 1.35 + s * 0.52])
    addMesh(room, roundedBox([0.05, 0.06, 1.1], 0.006, 0.9), frame, [-2.07, 1.52 + s * 0.5, 1.35])
  }
  // 右奥の冷蔵庫と、貼った暦
  gloss(room, roundedBox([0.6, 1.66, 0.6], 0.02), 0x8d9594, [1.75, 0.83, 0.92])
  gloss(room, worldBox(0.602, 0.006, 0.602), 0x3a3e3e, [1.75, 1.14, 0.92])
  for (const y of [1.0, 1.3]) steel(room, roundedBox([0.02, 0.18, 0.022], 0.006), 0x9a9da0, [1.5, y, 1.232])
  const calendar = createPicture(256, 320, 87, (ctx, w, h) => {
    ctx.fillStyle = '#b8b6ac'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#54707c'
    ctx.fillRect(12, 12, w - 24, 104)
    ctx.fillStyle = '#6c5a40'
    ctx.beginPath()
    ctx.moveTo(12, 116)
    ctx.lineTo(96, 52)
    ctx.lineTo(150, 92)
    ctx.lineTo(196, 62)
    ctx.lineTo(w - 12, 116)
    ctx.fill()
    ctx.fillStyle = '#30343a'
    ctx.font = `900 34px ${JP_FONT}`
    ctx.fillText('12月', 16, 156)
    ctx.font = `700 19px ${JP_FONT}`
    for (let i = 0; i < 31; i++) ctx.fillText(String(i + 1), 18 + ((i + 2) % 7) * 33, 186 + Math.floor((i + 2) / 7) * 26)
  })
  const paper = glow(0x000000, 0, calendar)
  paper.color.set(0xd8d8d4)
  paper.roughness = 0.9
  addMesh(room, new PlaneGeometry(0.2, 0.25), paper, [1.72, 1.44, 1.2235])
  return room
}

export interface QuakingCupboard {
  /** 置く場所は CUPBOARD.at */
  object: Group
  /** left・right は戸の開き（ラジアン）、shake は棚の中の食器の揺れ（0〜1）、dishes が false なら食器がない */
  set(pose: { left: number; right: number; shake: number; seconds: number; dishes: boolean }): void
}

/** 振動で戸の開く吊り戸棚。中には、食器が積んである。 */
export function createQuakingCupboard(library: SurfaceLibrary): QuakingCupboard {
  const object = markDynamic(new Group())
  const { width: w, height: h, depth: d } = FOLDED
  const { board } = CUPBOARD
  const [panel, inner] = [library.material('wood', 0xa78a66), library.material('wood', 0x7c6348)]
  const box = new Group()
  for (const s of [-1, 1]) {
    addMesh(box, roundedBox([board, h + board * 2, d], 0.003, 0.9, true), panel, [s * (w + board) * 0.5, h / 2, -d / 2])
    addMesh(box, roundedBox([w, board, d], 0.003, 0.9), inner, [0, h / 2 + (s * (h + board)) / 2, -d / 2])
  }
  addMesh(box, worldBox(w, h, 0.012, 0.9), inner, [0, h / 2, -d + 0.006])
  mergeStatic(box)
  object.add(box)
  const steel = brush(0.32, 0.65)
  const doors = ([-1, 1] as const).map((s) => {
    const door = new Group()
    door.position.set(s * (w / 2 + board), h / 2, 0.01)
    const wide = w / 2 + board - 0.002
    addMesh(door, roundedBox([wide, h + board * 2 - 0.012, 0.02], 0.004, 0.9, true), panel, [(-s * wide) / 2, 0, 0])
    steel(door, pipe([[0, -0.05, 0], [0, -0.045, 0.018], [0, 0.045, 0.018], [0, 0.05, 0]], 0.0042, 14, 7), 0x9a9da0, [-s * (wide - 0.04), -0.19, 0.01])
    // 裏の丁番
    for (const y of [-0.2, 0.2]) steel(door, roundedBox([0.045, 0.03, 0.012], 0.004), 0x9a9da0, [-s * 0.035, y, -0.014])
    mergeStatic(door)
    object.add(door)
    return door
  })
  // 棚板と、積んだ皿・椀・湯呑み
  const shelf = new Group()
  addMesh(shelf, roundedBox([w - 0.004, 0.016, d - 0.04], 0.003, 0.9), inner, [0, h * 0.5, -d / 2 - 0.01])
  mergeStatic(shelf)
  object.add(shelf)
  const random = createRandom(86)
  const [glaze, lacquer] = [brush(0.3), brush(0.25)]
  const bowl = turned([[0, 0.006], [0.024, 0.004], [0.026, 0], [0.03, 0.006], [0.055, 0.032], [0.064, 0.058], [0.0615, 0.058], [0.052, 0.034], [0.026, 0.012], [0, 0.01]], 28)
  const plate = turned([[0, 0.003], [0.05, 0], [0.056, 0.005], [0.102, 0.02], [0.103, 0.023], [0.055, 0.0085], [0, 0.007]], 32)
  const cup = turned([[0, 0.004], [0.026, 0], [0.03, 0.006], [0.036, 0.075], [0.034, 0.075], [0.028, 0.01], [0, 0.009]], 26)
  const stacks = ([['plate', -0.27, 0, 7], ['bowl', -0.1, 0, 4], ['cup', 0.02, 0, 1], ['cup', 0.105, 0, 1], ['bowl', 0.24, 0, 3], ['cup', -0.31, 1, 1], ['cup', -0.225, 1, 1], ['plate', -0.06, 1, 5], ['bowl', 0.13, 1, 3], ['cup', 0.25, 1, 1], ['cup', 0.335, 1, 1]] as const).map(([kind, x, row, count], i) => {
    const pile = new Group()
    const tones = kind === 'plate' ? [0xa9aca8, 0x92a2ac] : kind === 'bowl' ? [0x7e3a2c, 0x35302c, 0x9aa49a] : [0x6c7f72, 0x9c8a70, 0x5f7288, 0x9a6a54]
    const tone = tones[Math.floor(random() * tones.length)]
    for (let k = 0; k < count; k++) (kind === 'bowl' ? lacquer : glaze)(pile, (kind === 'plate' ? plate : kind === 'bowl' ? bowl : cup).clone(), tone, [(random() - 0.5) * 0.004, k * (kind === 'plate' ? 0.0085 : 0.019), 0])
    mergeStatic(pile)
    const [y, z] = [row * (h * 0.5 + 0.008), -0.13 - random() * 0.05]
    pile.position.set(x, y, z)
    object.add(pile)
    return { pile, x, y, seed: i * 1.7 }
  })
  return {
    object,
    set({ left, right, shake, seconds, dishes }) {
      doors[0].rotation.y = -left
      doors[1].rotation.y = right
      shelf.visible = dishes
      for (const { pile, x, y, seed } of stacks) {
        pile.visible = dishes
        pile.position.x = x + Math.sin(seconds * 47 + seed) * 0.0016 * shake
        pile.position.y = y + Math.abs(Math.sin(seconds * 39 + seed * 2)) * 0.0022 * shake
        pile.rotation.z = Math.sin(seconds * 43 + seed) * 0.012 * shake
      }
    },
  }
}

export interface ShakenGlass {
  object: Group
  set(shake: number, seconds: number): void
}

/** 振動を確かめるために置いた、水の入ったコップ。水面に輪が立つ。原点は底の中央。 */
export function createShakenGlass(): ShakenGlass {
  const object = markDynamic(new Group())
  const glass = new MeshPhysicalNodeMaterial({ color: 0xdfe8ea, roughness: 0.06, transparent: true, opacity: 0.26 })
  addMesh(object, turned([[0, 0.004], [0.03, 0], [0.032, 0.005], [0.0365, 0.112], [0.0345, 0.112], [0.0305, 0.012], [0, 0.011]], 36), glass).castShadow = false
  const rings = 26
  const surface = turned(Array.from({ length: rings + 1 }, (_, i): [number, number] => [(1 - i / rings) * 0.0335, 0.076]), 40)
  const water = addMesh(object, surface, new MeshPhysicalNodeMaterial({ color: 0x8fa6ac, roughness: 0.08, transparent: true, opacity: 0.62 }))
  water.castShadow = false
  const position = surface.getAttribute('position')
  return {
    object,
    set(shake, seconds) {
      for (let i = 0; i < position.count; i++) {
        const r = Math.hypot(position.getX(i), position.getZ(i))
        position.setY(i, 0.076 + shake * 0.0013 * Math.cos(r * 620 - seconds * 21) * (1 - (r / 0.0335) ** 4))
      }
      position.needsUpdate = true
      surface.computeVertexNormals()
    },
  }
}

/** 台所の食卓。手前に、食器と新聞を置く。原点は床。 */
export function createDiningTable(library: SurfaceLibrary): Group {
  const table = new Group()
  const wood = library.material('wood', 0x8a6440)
  addMesh(table, roundedBox([1.5, 0.035, 0.8], 0.01, 1), wood, [0, 0.7, 0])
  for (const x of [-0.66, 0.66]) for (const z of [-0.32, 0.32]) addMesh(table, roundedBox([0.055, 0.69, 0.055], 0.008, 1, true), wood, [x, 0.345, z])
  const [glaze, matte] = [brush(0.3), brush(0.9)]
  // 小皿と、蜜柑の籠
  glaze(table, turned([[0, 0.003], [0.04, 0], [0.045, 0.005], [0.078, 0.018], [0.079, 0.021], [0.044, 0.0085], [0, 0.007]], 32), 0x98a4a6, [0.1, 0.7175, 0.02])
  const relief = createRelief(88)
  for (const [i, [x, y, z]] of ([[0.44, 0.035, -0.05], [0.52, 0.035, 0.0], [0.45, 0.035, 0.05], [0.48, 0.085, 0.0]] as const).entries()) glaze(table, new SphereGeometry(0.036, 20, 14).scale(1, 0.82, 1), (px, py, pz) => new Color(0xb8621c).multiplyScalar(0.88 + 0.16 * relief(px * 300 + i * 9, py * 300 + pz * 260)), [x, 0.7175 + y, z], [i, i * 2, 0])
  for (let k = 0; k < 3; k++) matte(table, roundedBox([0.29, 0.004, 0.2], 0.001), k % 2 ? 0x86837a : 0x97938a, [0.08, 0.7195 + k * 0.0042, 0.27], [0, 0.18 + k * 0.015, 0])
  return table
}
