import {
  BoxGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  MeshStandardMaterial,
  type Node,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
} from 'three/webgpu'
import { abs, mix, sin, smoothstep, texture, uv, vec3 } from 'three/tsl'
import { addCable, addMesh, clamp01, markDynamic, mergeStatic, smooth, type Vec3 } from '../broadcast/kit.ts'
import { DOOR, ENTRY_LAMP_AT, LAMP_AT, ROOM, WINDOW } from './room.ts'
import { createBentoPicture, createCanLabel, createIdCard, type RoomSurfaces, TILE } from './roomSurfaces.ts'
import { createRelief, roundedBox, sheet, turned } from './shapes.ts'

/** 寝具と布の色 */
const CLOTH = {
  duvet: 0x39465c,
  linen: 0xa39f98,
  curtain: 0x39465c,
  bag: 0x1c1a1a,
  tie: 0x4c2026,
} as const

const half = (value: number): number => value / 2

/** 木の板。upright は木目を縦に使うか */
const board = (parent: Group, size: Vec3, at: Vec3, material: Material, upright = false, radius = 0.004): Mesh =>
  addMesh(parent, roundedBox(size, radius, TILE.wood, upright), material, at)

/** テレビ台。棚板の段と、奥の背板・録画機・雑誌 */
export function createStand({ wood, plastic, metal, trim }: RoomSurfaces): Group {
  const stand = new Group()
  const z = ROOM.backZ + ROOM.standDepth / 2 + 0.03
  const { standHeight: height, standDepth: depth } = ROOM
  board(stand, [2.1, 0.05, depth], [0, height - 0.025, z], wood)
  board(stand, [2.1, 0.05, depth], [0, 0.05, z], wood)
  for (const x of [-1.025, 0, 1.025]) board(stand, [0.05, height - 0.05, depth - 0.006], [x, half(height - 0.05), z], wood, true)
  // 右側だけ、引き戸が付く
  const front = z + half(depth) - 0.03
  board(stand, [0.49, 0.29, 0.016], [0.77, 0.222, front], wood)
  board(stand, [0.49, 0.29, 0.016], [0.29, 0.222, front - 0.02], wood)
  for (const [x, dz] of [[0.57, 0.008], [0.49, -0.012]] as const) {
    addMesh(stand, new CylinderGeometry(0.02, 0.02, 0.004, 24), metal, [x, 0.222, front + dz], [Math.PI / 2, 0, 0])
  }
  // 録画機と、横に積んだ雑誌
  addMesh(stand, roundedBox([0.43, 0.055, 0.24], 0.005), plastic, [-0.4, 0.108, z + 0.05])
  addMesh(stand, roundedBox([0.41, 0.012, 0.004], 0.001), metal, [-0.4, 0.118, z + 0.171])
  const covers = [0x5a2f2c, 0x8b8578, 0x2f4a55, 0x6d6242].map((color) => new MeshStandardMaterial({ color, roughness: 0.4 }))
  covers.forEach((cover, i) => {
    addMesh(stand, roundedBox([0.21, 0.009, 0.28], 0.002), cover, [-0.84 + i * 0.006, 0.0805 + i * 0.0105, z + 0.03], [0, (i % 2 ? -0.09 : 0.05) * (i + 1) * 0.6, 0])
  })
  // 台の裏へ落ちる配線
  const back = ROOM.backZ + 0.035
  addCable(stand, [0.07, 0.5, back + 0.05], [0.1, 0.08, back], -0.02, 0.004, plastic)
  addCable(stand, [-0.86, 0.5, back + 0.06], [-0.4, 0.1, back + 0.01], 0.05, 0.003, plastic)
  addCable(stand, [0.86, 0.5, back + 0.06], [0.2, 0.09, back + 0.01], 0.05, 0.003, plastic)
  addMesh(stand, roundedBox([0.26, 0.03, 0.045], 0.006), trim, [-0.12, 0.09, back + 0.02])
  mergeStatic(stand)
  return stand
}

export interface Bed {
  object: Group
  /** 布団の持ち上がり（0〜1）。下から押されるように、上面だけが動く */
  setSwell(level: number): void
}

/** 収納付きの木のベッドと、乱れた寝具。左の壁に沿って置く。 */
export function createBed({ wood, cloth, metal }: RoomSurfaces): Bed {
  const bed = new Group()
  const linen = cloth(CLOTH.linen)
  const duvet = cloth(CLOTH.duvet)
  const [midX, midZ] = [-1.3, -0.7]
  board(bed, [0.96, 0.22, 2], [midX, 0.11, midZ], wood, false, 0.008)
  // 部屋の側の引き出し
  for (const z of [-1.2, -0.2]) {
    board(bed, [0.016, 0.17, 0.96], [midX + 0.485, 0.112, z], wood)
    addMesh(bed, roundedBox([0.012, 0.012, 0.13], 0.004), metal, [midX + 0.497, 0.165, z])
  }

  const relief = createRelief(71)
  /** 布の皺（m）。x・y は布の上の位置（m） */
  const wrinkle = (x: number, y: number, depth: number): number => {
    const bent = x * 7 + relief(x * 5, y * 5) * 1.6
    const ridge = Math.exp(-((relief(bent, y * 3.1 + 9) / 0.24) ** 2))
    return depth * (ridge + relief(x * 9 + 4, y * 10) * 0.2)
  }

  // マットレス。敷布の上面だけ、皺を寄せる
  addMesh(bed, roundedBox([0.92, 0.185, 1.94], 0.045, TILE.cloth), linen, [midX, 0.3125, midZ])
  addMesh(
    bed,
    sheet(22, 36, [0.82, 1.84], TILE.cloth, (u, v) => {
      const [x, z] = [(u - 0.5) * 0.82, (0.5 - v) * 1.84]
      const rim = smooth(0, 0.12, Math.min(u, 1 - u, v, 1 - v))
      return [midX + x, 0.403 + rim * (0.004 + Math.max(wrinkle(x * 1.2, z * 0.8, 0.009), 0)), midZ + z]
    }),
    linen,
  )

  // 頭の形に窪んだ枕
  const pillow = new Group()
  pillow.position.set(midX, 0.452, -1.4)
  pillow.rotation.set(0.1, 0.05, 0)
  for (const side of [1, -1]) {
    addMesh(
      pillow,
      sheet(26, 18, [0.6, 0.38], TILE.cloth, (u, v) => {
        const [x, z] = [u * 2 - 1, (v * 2 - 1) * -side]
        const plump = ((1 - Math.abs(x) ** 2.6) * (1 - Math.abs(z) ** 2.4)) ** 0.52
        const dent = Math.exp(-((x + 0.06) ** 2 * 5 + (z - 0.1) ** 2 * 2.6))
        const crease = wrinkle(x * 0.42 + 3, z * 0.3, 0.013) * plump
        const y = side > 0 ? plump * (0.088 - 0.042 * dent) + crease : -plump * 0.045
        // 角だけが張り出し、辺は内へ引かれる
        return [0.305 * x * (1 - 0.07 * (1 - z * z) * x * x), y, 0.185 * z * (1 - 0.1 * (1 - x * x) * z * z)]
      }),
      linen,
    )
  }
  bed.add(pillow)

  // 掛け布団。部屋の側と足元へ垂れ、頭の側は敷布と重ねて折り返す
  const cover = markDynamic(new Group())
  const base = 0.41
  cover.position.set(0, base, 0)
  const [arc, drop] = [0.075, 0.13]
  /** 端まで平らに進み、丸く曲がって垂れる道筋。t は端からの距離（m、正が垂れた側） */
  const overhang = (t: number): { out: number; down: number; tilt: number } => {
    const bend = (arc * Math.PI) / 2
    if (t <= 0) return { out: t, down: 0, tilt: 0 }
    if (t < bend) return { out: Math.sin(t / arc) * arc, down: (1 - Math.cos(t / arc)) * arc, tilt: t / arc }
    return { out: arc, down: arc + t - bend, tilt: Math.PI / 2 }
  }
  const reach = (arc * Math.PI) / 2 + drop
  const [wallX, sideX, footZ, headZ] = [-1.785, -0.895, 0.215, -1.02]
  const across = sideX - wallX + reach
  const along = footZ - headZ + reach
  const quilt = 0.3
  /** 布団の表面。s は壁から、t は足元の端からの、布に沿った距離（m） */
  const surface = (s: number, t: number, lift: number): Vec3 => {
    const side = overhang(s - (sideX - wallX))
    const foot = overhang(reach - t)
    const puff = (Math.abs(Math.sin((s / quilt) * Math.PI)) * Math.abs(Math.sin((t / quilt) * Math.PI))) ** 0.45
    const hem = clamp01(Math.min(s, across - s, t, along - t) / 0.05) ** 0.5
    const slump = relief(s * 2.6 + 11, t * 2.3) * 0.02
    const high = hem * (0.034 + puff * 0.024 + slump + wrinkle(s * 0.8 + 6, t * 0.7, 0.017)) + lift
    const normal = [Math.sin(side.tilt), Math.cos(side.tilt) * Math.cos(foot.tilt), Math.sin(foot.tilt)]
    const length = Math.hypot(...normal)
    const down = Math.min(side.down + foot.down, arc + drop)
    return [sideX + side.out + (normal[0] / length) * high, 0.022 - down + (normal[1] / length) * high, footZ + foot.out + (normal[2] / length) * high]
  }
  addMesh(
    cover,
    sheet(54, 62, [across, along], TILE.cloth, (u, v) => surface(u * across, v * along, 0)),
    duvet,
  )
  const folded = 0.21
  addMesh(
    cover,
    sheet(54, 16, [across, folded + 0.09], TILE.cloth, (u, v) => {
      // 縁を下から巻き上げ、布団の上へ重ねる
      const s = u * across
      const roll = clamp01(v / 0.3)
      const [x, y, z] = surface(s, along - 0.055 - folded * clamp01((v - 0.3) / 0.7), 0.011)
      if (roll >= 1) return [x, y, z]
      const angle = roll * Math.PI
      return [x, y - (1 + Math.cos(angle)) * 0.032, z - Math.sin(angle) * 0.045]
    }),
    cloth(CLOTH.linen, true),
  )
  bed.add(cover)
  mergeStatic(bed)
  return {
    object: bed,
    setSwell(level) {
      cover.scale.y = 1 + level * 0.55
    },
  }
}

/** 布の笠の電気スタンド。light は笠の光の色（消灯時は黒に近い）。 */
export function createLamp({ metal, plastic, cloth }: RoomSurfaces, light: Node<'vec3'>): Group {
  const lamp = new Group()
  const [x, y, z] = LAMP_AT
  addMesh(lamp, turned([[0, 0], [0.09, 0], [0.09, 0.008], [0.082, 0.014], [0.03, 0.02], [0.022, 0.026], [0, 0.026]], 28), plastic, [x, 0, z])
  addMesh(lamp, new CylinderGeometry(0.0085, 0.0085, 0.9, 16), plastic, [x, 0.47, z])
  addMesh(lamp, turned([[0, 0], [0.017, 0], [0.02, 0.03], [0.017, 0.048], [0, 0.05]], 20), metal, [x, y - 0.1, z])
  // 引き紐
  addMesh(lamp, new CylinderGeometry(0.0012, 0.0012, 0.13, 6), metal, [x + 0.035, y - 0.13, z + 0.03])
  addMesh(lamp, new SphereGeometry(0.0055, 8, 6), metal, [x + 0.035, y - 0.198, z + 0.03])
  addCable(lamp, [x, 0.012, z - 0.08], [x + 0.38, 0.012, ROOM.backZ + 0.03], -0.001, 0.003, plastic)

  // 布越しの明かり。電球の高さがいちばん明るく、上下の縁と、骨の影は暗い
  const shade = new MeshBasicNodeMaterial({ side: DoubleSide })
  const weave = texture(cloth(0xffffff).map!, uv().mul(3)).r
  const at = uv().y
  const bulb = smoothstep(0.62, 0, abs(at.sub(0.42)))
  const ribs = smoothstep(0.985, 1, abs(sin(uv().x.mul(Math.PI * 6)))).mul(0.22).oneMinus()
  const deep = mix(vec3(0.62, 0.42, 0.3), vec3(1.32, 1.22, 1.1), bulb)
  shade.colorNode = light.mul(deep).mul(ribs).mul(weave.mul(0.5).add(0.6))
  const cone = addMesh(lamp, new CylinderGeometry(0.06, 0.1, 0.16, 36, 1, true), shade, [x, y, z])
  cone.castShadow = false
  const hem = new MeshBasicNodeMaterial()
  hem.colorNode = light.mul(vec3(0.34, 0.2, 0.13))
  for (const [radius, dy] of [[0.0605, 0.079], [0.1003, -0.079]] as const) addMesh(lamp, new TorusGeometry(radius, 0.0022, 4, 32), hem, [x, y + dy, z], [Math.PI / 2, 0, 0]).castShadow = false
  mergeStatic(lamp)
  return lamp
}

/** 引き違いの窓の枠と、半開きのカーテン。ガラスの絵は room.ts が貼る。 */
export function createWindowFittings({ sash, trim, cloth, metal }: RoomSurfaces): Group {
  const fittings = new Group()
  const { x, y, width, height } = WINDOW
  const wall = ROOM.backZ
  // 額縁。壁から少し浮かせ、開口は狭めない
  const [casing, thick] = [0.038, 0.034]
  for (const s of [-1, 1]) {
    addMesh(fittings, roundedBox([casing, height + casing * 2, thick], 0.004), trim, [x + s * half(width + casing), y, wall + half(thick) - 0.004])
    addMesh(fittings, roundedBox([width, casing, thick], 0.004), trim, [x, y + s * half(height + casing), wall + half(thick) - 0.004])
  }
  addMesh(fittings, roundedBox([width + casing * 2 + 0.03, 0.016, 0.044], 0.005), trim, [x, y - half(height) - casing - 0.004, wall + 0.02])
  // 2枚の障子。真ん中の框が重なり、錠が付く
  const [rail, face] = [0.013, wall + 0.0165]
  for (const s of [-1, 1]) {
    addMesh(fittings, roundedBox([rail, height, 0.013], 0.003), sash, [x + s * half(width - rail), y, face])
    addMesh(fittings, roundedBox([width, rail, 0.013], 0.003), sash, [x, y + s * half(height - rail), face])
  }
  addMesh(fittings, roundedBox([0.03, height, 0.016], 0.003), sash, [x, y, wall + 0.02])
  addMesh(fittings, roundedBox([0.004, height - 0.03, 0.004], 0.001), trim, [x + 0.008, y, wall + 0.0285])
  addMesh(fittings, roundedBox([0.02, 0.05, 0.01], 0.004), metal, [x, y - 0.02, wall + 0.032])
  addMesh(fittings, new TorusGeometry(0.014, 0.0045, 5, 10, Math.PI), metal, [x + 0.004, y - 0.012, wall + 0.04], [0, 0, -Math.PI / 2])

  // カーテンレールと、寄せて束ねていない布
  const top = 2.185
  addMesh(fittings, new CylinderGeometry(0.009, 0.009, 0.74, 14), sash, [1.415, top, wall + 0.075], [0, 0, Math.PI / 2])
  for (const end of [1.045, 1.785]) addMesh(fittings, new SphereGeometry(0.015, 12, 8), sash, [end, top, wall + 0.075])
  for (const at of [1.1, 1.74]) addMesh(fittings, roundedBox([0.014, 0.03, 0.075], 0.003), sash, [at, top + 0.004, wall + 0.037])
  const curtain = cloth(CLOTH.curtain, true)
  const relief = createRelief(72)
  const drape = (from: number, to: number, pleats: number, bottom: number): void => {
    const width = to - from
    const [columns, rows] = [Math.round(pleats * 14), 14]
    const geometry = sheet(columns, rows, [width * 2.4, top - bottom], TILE.cloth, (u, v) => {
      const low = 1 - v
      // 上は細かくつまみ、下へ行くほど襞が大きく不揃いになる
      const phase = u * pleats * Math.PI * 2 + relief(u * 3, low * 1.4) * low * 1.5
      const deep = 0.015 + low * 0.013 + relief(u * pleats + 5, low * 1.1) * 0.006 * low
      const pinch = 1 - 0.05 * Math.sin(low * Math.PI)
      const middle = from + half(width)
      return [middle + (u - 0.5) * width * pinch + Math.sin(phase * 2) * 0.0075, bottom + v * (top - 0.012 - bottom), wall + 0.077 + Math.tanh(Math.sin(phase) * 1.5) * deep]
    })
    addMesh(fittings, geometry, curtain)
    for (let i = 0; i <= pleats; i++) {
      addMesh(fittings, new TorusGeometry(0.013, 0.0018, 4, 10), metal, [from + 0.008 + (i / pleats) * (width - 0.016), top - 0.002, wall + 0.075], [0, Math.PI / 2, 0])
    }
  }
  drape(1.08, 1.302, 4, 1.065)
  drape(1.684, 1.782, 2, 1.07)
  mergeStatic(fittings)
  return fittings
}

/** 机の周りの物。ANM-65 の後は、1つずつ飛び散る（wreck.ts） */
/** まだ手を付けていない弁当の中身の名前 */
export const FRESH_MEAL = 'freshMeal'
export type BelongingId = 'table' | 'bento' | 'can' | 'remote' | 'card' | 'bag'
export type Belongings = Readonly<Record<BelongingId, Group>>

/** ローテーブルの上の、弁当を置く所 */
export const SUPPER_AT: Vec3 = [0.78, 0.315, -1.13]

/** 玄関の天井灯。glow は、乳白色のかさの色 */
export function createEntryLamp({ trim }: RoomSurfaces, glow: Node<'vec3'>): Group {
  const lamp = new Group()
  addMesh(lamp, turned([[0, -0.022], [0.088, -0.022], [0.092, -0.016], [0.092, 0], [0, 0]], 32), trim, ENTRY_LAMP_AT)
  const shade = new MeshBasicNodeMaterial()
  shade.colorNode = glow
  addMesh(lamp, turned([[0, -0.062], [0.04, -0.058], [0.066, -0.046], [0.08, -0.022]], 32), shade, ENTRY_LAMP_AT).castShadow = false
  return lamp
}

/** テレビの前の、布張りの座面の椅子。原点は座面の中心の真下で、テレビ（-Z）を向く。帰ってから座るまでの間だけ映る */
export function createChair({ wood, cloth }: RoomSurfaces): Group {
  const chair = new Group()
  const [seat, wide, deep] = [0.42, 0.42, 0.4]
  // 前の脚は座面まで、後ろの脚は背もたれまで伸びて、少し後ろへ倒れる
  for (const s of [-1, 1]) {
    addMesh(chair, new CylinderGeometry(0.017, 0.012, seat - 0.02, 14), wood, [s * 0.18, half(seat - 0.02), -0.17])
    addMesh(chair, new CylinderGeometry(0.017, 0.012, seat, 14), wood, [s * 0.18, half(seat), 0.185], [-0.05, 0, 0])
    addMesh(chair, new CylinderGeometry(0.013, 0.017, 0.4, 14), wood, [s * 0.18, seat + 0.19, 0.213], [0.17, 0, 0])
    board(chair, [0.016, 0.032, 0.34], [s * 0.18, seat - 0.045, 0.005], wood)
    board(chair, [0.012, 0.02, 0.34], [s * 0.18, 0.17, 0.005], wood)
  }
  for (const z of [-0.17, 0.185]) board(chair, [0.35, 0.032, 0.016], [0, seat - 0.045, z], wood)
  // 使い込んで、真ん中のへこんだ座面
  const cushion = cloth(0x5a5348)
  addMesh(chair, sheet(16, 16, [wide, deep], TILE.cloth, (u, v) => {
    const [x, y] = [u * 2 - 1, v * 2 - 1]
    const edge = ((1 - Math.abs(x) ** 8) * (1 - Math.abs(y) ** 8)) ** 0.5
    return [half(wide) * x, seat - 0.022 + edge * (0.045 - 0.016 * Math.exp(-(x * x + y * y) * 2.4)), -half(deep) * y]
  }), cushion)
  board(chair, [wide - 0.02, 0.02, deep - 0.02], [0, seat - 0.028, 0], wood)
  // 背に沿って曲がった、2枚の板
  for (const [y, tall] of [[seat + 0.33, 0.085], [seat + 0.18, 0.05]] as const) {
    for (const face of [-1, 1]) {
      addMesh(chair, sheet(14, 3, [0.38, tall], TILE.wood, (u, v) => {
        const x = (u * 2 - 1) * face
        return [0.19 * x, y + (v - 0.5) * tall, 0.213 + (y - seat - 0.19) * 0.17 + 0.03 * (1 - x * x) + face * 0.008]
      }), wood)
    }
    board(chair, [0.36, 0.008, 0.014], [0, y + half(tall), 0.232 + (y - seat - 0.19) * 0.17], wood)
  }
  mergeStatic(chair)
  return chair
}

/** 仕事帰りのまま置かれた物: ローテーブル・食べかけの弁当・缶・社員証・リモコンと、鞄に掛けたネクタイ */
export function createBelongings(surfaces: RoomSurfaces): Belongings {
  const { wood, plastic, metal, trim, cloth } = surfaces
  const top = SUPPER_AT[1]
  /** at を回転の中心にした1つの物。中の部品は、部屋の座標のまま置く */
  const items: Group[] = []
  const item = (at: Vec3): Group => {
    const holder = new Group()
    holder.position.set(...at)
    const parts = new Group()
    parts.position.set(-at[0], -at[1], -at[2])
    holder.add(parts)
    items.push(holder)
    return parts
  }
  const table = item([0.85, 0.16, -1.15])
  board(table, [0.6, 0.03, 0.36], [0.85, 0.3, -1.15], wood, false, 0.007)
  for (const [x, z] of [[0.6, -1.28], [1.1, -1.28], [0.6, -1.02], [1.1, -1.02]] as const) {
    addMesh(table, new CylinderGeometry(0.017, 0.011, 0.29, 18), wood, [x, 0.145, z])
  }
  for (const z of [-1.28, -1.02]) board(table, [0.48, 0.03, 0.014], [0.85, 0.27, z], wood)

  // 弁当
  const [bx, , bz] = SUPPER_AT
  const bento = item([bx, top + 0.018, bz])
  addMesh(bento, roundedBox([0.2, 0.03, 0.14], 0.007), plastic, [bx, top + 0.015, bz])
  const meal = new PlaneGeometry(0.184, 0.126)
  addMesh(bento, meal, new MeshStandardMaterial({ map: createBentoPicture('eaten'), roughness: 0.7 }), [bx, top + 0.0305, bz], [-Math.PI / 2, 0, 0])
  // 蓋を開けたばかりで、まだ手を付けていない中身。上に重ねておき、放送が始まると外す
  addMesh(bento, meal, new MeshStandardMaterial({ map: createBentoPicture('fresh'), roughness: 0.7 }), [bx, top + 0.0311, bz], [-Math.PI / 2, 0, 0]).name = FRESH_MEAL
  for (const s of [-1, 1]) {
    addMesh(bento, roundedBox([0.2, 0.01, 0.007], 0.002), plastic, [bx, top + 0.033, bz + s * 0.0665])
    addMesh(bento, roundedBox([0.007, 0.01, 0.14], 0.002), plastic, [bx + s * 0.0965, top + 0.033, bz])
  }
  const sticks = new MeshStandardMaterial({ color: 0xa98a60, roughness: 0.8 })
  for (const [i, turn] of [0.1, 0.17].entries()) {
    addMesh(bento, roundedBox([0.205, 0.005, 0.005], 0.0015), sticks, [bx + 0.03, top + 0.041, bz + 0.012 + i * 0.011], [0, turn, 0.004])
  }

  // 缶。胴の上下がすぼまり、飲み口が開いている
  const label = new MeshStandardMaterial({ map: createCanLabel(), roughness: 0.32, metalness: 0.55 })
  const can: Vec3 = [1, top, -1.18]
  const drink = item([can[0], top + 0.058, can[2]])
  addMesh(drink, new CylinderGeometry(0.033, 0.033, 0.098, 28, 1, true), label, [can[0], top + 0.058, can[2]], [0, 2.2, 0])
  addMesh(drink, turned([[0, 0.004], [0.022, 0.003], [0.0255, 0], [0.0275, 0.002], [0.033, 0.0092]], 28), metal, can)
  addMesh(drink, turned([[0.033, 0.1069], [0.0285, 0.114], [0.0275, 0.1165], [0.0262, 0.1165], [0.0252, 0.113], [0, 0.113]], 28), metal, can)
  const hole = addMesh(drink, new CylinderGeometry(0.0085, 0.0085, 0.0006, 20), plastic, [can[0] + 0.003, top + 0.1135, can[2] + 0.012])
  hole.scale.x = 0.8
  addMesh(drink, new TorusGeometry(0.0062, 0.0015, 4, 12), metal, [can[0] - 0.001, top + 0.1155, can[2] - 0.006], [Math.PI / 2 - 0.12, 0, 0])

  // リモコン
  const remote = new Group()
  remote.position.set(0.66, top + 0.0095, -1.205)
  remote.rotation.y = 0.5
  addMesh(remote, roundedBox([0.044, 0.018, 0.165], 0.007), plastic)
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 3; col++) addMesh(remote, roundedBox([0.0075, 0.003, 0.006], 0.001), row === 0 && col === 0 ? metal : trim, [(col - 1) * 0.0118, 0.0095, -0.066 + row * 0.0145 + (row > 3 ? 0.008 : 0)])
  }
  item([0.66, top + 0.0095, -1.205]).add(remote)

  // 社員証と、丸まった首紐
  const cord = cloth(0x23405f)
  const card = item([1.02, top + 0.004, -1.06])
  addMesh(card, roundedBox([0.055, 0.0025, 0.086], 0.001), trim, [0.985, top + 0.002, -1.045], [0, -0.35, 0])
  addMesh(card, new PlaneGeometry(0.05, 0.079), new MeshStandardMaterial({ map: createIdCard(), roughness: 0.35 }), [0.985, top + 0.0036, -1.045], [-Math.PI / 2, 0, -0.35])
  for (const [radius, dx, dz] of [[0.045, 0.075, -0.035], [0.037, 0.082, -0.03], [0.05, 0.068, -0.028]] as const) {
    const loop = addMesh(card, new TorusGeometry(radius, 0.0032, 4, 28), cord, [0.985 + dx, top + 0.003, -1.045 + dz], [Math.PI / 2, 0, radius * 40])
    loop.scale.set(1.15, 0.8, 1)
  }

  // 床に立てかけた、くたびれた鞄
  const nylon = cloth(CLOTH.bag)
  const bag = new Group()
  bag.position.set(1.4, 0.14, -1.55)
  bag.rotation.y = -0.5
  const relief = createRelief(73)
  for (const side of [1, -1]) {
    addMesh(
      bag,
      sheet(18, 12, [0.4, 0.28], TILE.cloth * 0.7, (u, v) => {
        const [x, y] = [u * 2 - 1, v * 2 - 1]
        const plump = ((1 - Math.abs(x) ** 9) * (1 - Math.abs(y) ** 7)) ** 0.5
        const sag = 0.75 + 0.25 * (1 - v) + relief(u * 4 + side, v * 4) * 0.13 + relief(u * 11, v * 9 + side) * 0.05
        const slump = (relief(u * 3 + 8, 2) * 0.012 - 0.01 * (1 - x * x)) * v
        return [0.2 * x * side, 0.14 * y + slump, side * 0.058 * plump * sag]
      }),
      nylon,
    )
  }
  // 前のポケット・口金の線・持ち手
  addMesh(
    bag,
    sheet(12, 8, [0.33, 0.15], TILE.cloth * 0.7, (u, v) => {
      const [x, y] = [u * 2 - 1, v * 2 - 1]
      const plump = ((1 - Math.abs(x) ** 10) * (1 - Math.abs(y) ** 8)) ** 0.5
      return [0.165 * x, -0.045 + 0.075 * y, 0.047 + plump * (0.021 + relief(u * 6 + 3, v * 5) * 0.003)]
    }),
    nylon,
  )
  addMesh(bag, roundedBox([0.3, 0.005, 0.005], 0.002), metal, [0, 0.026, 0.066])
  addMesh(bag, roundedBox([0.006, 0.024, 0.004], 0.0015), metal, [0.142, 0.012, 0.069])
  for (const s of [-1, 1]) {
    const handle = addMesh(bag, new TorusGeometry(0.062, 0.0065, 6, 16, Math.PI), nylon, [0, 0.118, s * 0.03], [s * 0.5 + 0.12, 0, 0])
    handle.scale.y = 0.85
    for (const x of [-0.062, 0.062]) addMesh(bag, roundedBox([0.02, 0.05, 0.006], 0.002), nylon, [x, 0.095, s * 0.05])
  }
  // 緩めて外したネクタイ
  const tie = cloth(CLOTH.tie, true)
  addMesh(
    bag,
    sheet(4, 20, [0.07, 0.36], TILE.cloth * 0.6, (u, v) => {
      const width = 0.021 + 0.017 * (1 - v)
      const tip = v < 0.06 ? (Math.abs(u * 2 - 1) * (0.06 - v)) / 0.06 : 0
      const over = clamp01((v - 0.62) / 0.38)
      const angle = over * Math.PI * 0.85
      return [-0.1 + (u - 0.5) * 2 * width + Math.sin(v * 5) * 0.008, -0.085 + Math.min(v, 0.62) * 0.36 + Math.sin(angle) * 0.022 + tip * 0.02, 0.076 - (1 - Math.cos(angle)) * 0.055 + Math.sin(v * 9 + u) * 0.002]
    }),
    tie,
  )
  item([1.4, 0.14, -1.55]).add(bag)
  for (const holder of items) mergeStatic(holder)
  const [tableItem, bentoItem, canItem, remoteItem, cardItem, bagItem] = items
  return { table: tableItem, bento: bentoItem, can: canItem, remote: remoteItem, card: cardItem, bag: bagItem }
}

/** 自室の玄関の、郵便受けの口。高さと大きさ（m） */
export const SLOT = { y: 0.93, width: 0.232, height: 0.058 } as const

export interface FrontDoor {
  object: Group
  /** open は開いた角度（ラジアン）、lever は取っ手の下がり（0〜1）、slot は郵便受けの蓋の開き（0〜1） */
  setPose(open: number, lever: number, slot: number): void
}

/** 鋼のドア。蝶番は右側（+X）にあり、廊下へ開く。 */
export function createFrontDoor({ metal, enamel, plastic }: RoomSurfaces): FrontDoor {
  const door = markDynamic(new Group())
  const { width, height } = DOOR
  door.position.set(DOOR.x + half(width), 0, ROOM.frontZ + 0.05)
  const steel = enamel(0x46565a, 0.3)
  const middle = -half(width)
  addMesh(door, roundedBox([width - 0.006, height - 0.006, 0.04], 0.004, TILE.enamel), steel, [middle, half(height), 0])
  const face = -0.02
  // 鋼板のプレスの筋
  for (const x of [middle - 0.24, middle + 0.24]) addMesh(door, roundedBox([0.012, height - 0.3, 0.005], 0.002, TILE.enamel), steel, [x, half(height), face])

  // 取っ手と、上下の錠。つまみは縦（施錠）になっている
  const lockX = 0.09 - width
  addMesh(door, roundedBox([0.048, 0.25, 0.008], 0.004), metal, [lockX, 1.05, face - 0.003])
  addMesh(door, new CylinderGeometry(0.019, 0.021, 0.012, 28), metal, [lockX, 1.125, face - 0.01], [Math.PI / 2, 0, 0])
  addMesh(door, roundedBox([0.009, 0.032, 0.02], 0.004), metal, [lockX, 1.125, face - 0.022])
  addMesh(door, roundedBox([0.044, 0.07, 0.008], 0.004), metal, [lockX, 1.42, face - 0.003])
  addMesh(door, roundedBox([0.009, 0.032, 0.024], 0.004), metal, [lockX, 1.42, face - 0.016])
  // 覗き穴・新聞受け・ドアチェーン・ドアクローザー
  addMesh(door, turned([[0.0125, 0], [0.0125, 0.004], [0.0075, 0.006], [0.006, 0.004]], 24), metal, [middle, 1.5, face - 0.002], [-Math.PI / 2, 0, 0])
  addMesh(door, new CylinderGeometry(0.0065, 0.0065, 0.003, 18), plastic, [middle, 1.5, face - 0.003], [Math.PI / 2, 0, 0])
  addMesh(door, roundedBox([0.27, 0.082, 0.01], 0.004), metal, [middle, SLOT.y, face - 0.003])
  addMesh(door, new BoxGeometry(SLOT.width, SLOT.height, 0.002), plastic, [middle, SLOT.y, face - 0.0085])
  // 新聞受けの蓋。上の縁で留まり、部屋の側へ持ち上がる
  const flap = markDynamic(new Group())
  flap.position.set(middle, SLOT.y + SLOT.height / 2, face - 0.011)
  addMesh(flap, roundedBox([SLOT.width + 0.004, SLOT.height + 0.003, 0.005], 0.002), metal, [0, -SLOT.height / 2, 0])
  door.add(flap)
  addMesh(door, roundedBox([0.12, 0.018, 0.008], 0.003), metal, [lockX + 0.04, 1.3, face - 0.003])
  addMesh(door, roundedBox([0.2, 0.045, 0.03], 0.008), metal, [-0.17, height - 0.065, face - 0.012])
  for (let i = 0; i < 9; i++) {
    const link = addMesh(door, new TorusGeometry(0.0062, 0.0013, 4, 10), metal, [lockX + 0.1, 1.29 - i * 0.0095, face - 0.009], [0, i % 2 ? Math.PI / 2 : 0, 0])
    link.scale.y = 1.25
  }
  const lever = markDynamic(new Group())
  lever.position.set(lockX, 1, face)
  addMesh(lever, new CylinderGeometry(0.0105, 0.0125, 0.042, 22), metal, [0, 0, -0.024], [Math.PI / 2, 0, 0])
  addMesh(lever, roundedBox([0.125, 0.02, 0.014], 0.0068), metal, [0.05, 0, -0.045])
  door.add(lever)
  mergeStatic(lever)
  mergeFixed(door)
  return {
    object: door,
    setPose(open, turn, slot) {
      door.rotation.y = open
      flap.rotation.x = slot * 1.2
      lever.rotation.z = -turn * 0.85
    },
  }
}

/** 動く物の中の、動かない部品だけをまとめる。 */
function mergeFixed(object: Group): void {
  object.userData.dynamic = false
  mergeStatic(object)
  object.userData.dynamic = true
}

/**
 * 巾木・廻り縁・コンセント・スイッチ・ドア枠と、ドアの外の共用廊下の設備。
 * back は奥の壁と一緒に消える物、entrance は振り向いたときだけ映る物
 */
export function createFixtures({ trim, metal, plastic, enamel }: RoomSurfaces): { back: Group; room: Group; entrance: Group; ceiling: Group } {
  const [back, room, entrance, ceiling] = [new Group(), new Group(), new Group(), new Group()]
  const { width, height, backZ, frontZ } = ROOM
  const depth = frontZ - backZ
  const middleZ = half(frontZ + backZ)
  // 煤や染みの板（壁から5〜14mm）より大きく張り出さない厚みにする
  const [tall, thick] = [0.062, 0.009]
  addMesh(back, roundedBox([width, tall, thick], 0.003), trim, [0, half(tall), backZ + half(thick)])
  addMesh(back, roundedBox([width, 0.022, 0.012], 0.004), trim, [0, height - 0.011, backZ + 0.006])
  for (const s of [-1, 1]) {
    addMesh(room, roundedBox([thick, tall, depth], 0.003), trim, [s * half(width - thick), half(tall), middleZ])
    addMesh(room, roundedBox([0.012, 0.022, depth], 0.004), trim, [s * (half(width) - 0.006), height - 0.011, middleZ])
  }
  const [doorLeft, doorRight] = [DOOR.x - half(DOOR.width), DOOR.x + half(DOOR.width)]
  for (const [from, to] of [[-half(width), doorLeft - 0.05], [doorRight + 0.05, half(width)]] as const) {
    addMesh(entrance, roundedBox([to - from, tall, thick], 0.003), trim, [half(from + to), half(tall), frontZ - half(thick)])
  }
  addMesh(entrance, roundedBox([width, 0.022, 0.012], 0.004), trim, [0, height - 0.011, frontZ - 0.006])

  // ドア枠と、玄関の沓摺
  const steel = enamel(0x3a474a, 0.3)
  for (const x of [doorLeft - 0.022, doorRight + 0.022]) addMesh(entrance, roundedBox([0.05, DOOR.height + 0.05, 0.018], 0.003, TILE.enamel), steel, [x, half(DOOR.height + 0.05), frontZ])
  addMesh(entrance, roundedBox([DOOR.width + 0.094, 0.05, 0.018], 0.003, TILE.enamel), steel, [DOOR.x, DOOR.height + 0.025, frontZ])
  addMesh(entrance, roundedBox([DOOR.width, 0.008, 0.1], 0.002), metal, [DOOR.x, 0.002, frontZ + 0.05])

  /** 壁に付くプレート。holes は差し込み口の数（0 ならスイッチ） */
  const plate = (parent: Group, at: Vec3, turn: number, holes: number): void => {
    const object = new Group()
    object.position.set(...at)
    object.rotation.y = turn
    addMesh(object, roundedBox([0.07, 0.12, 0.008], 0.003), trim, [0, 0, 0.004])
    if (holes === 0) addMesh(object, roundedBox([0.045, 0.09, 0.006], 0.002), trim, [0, 0, 0.008], [0.05, 0, 0])
    for (let i = 0; i < holes; i++) for (const x of [-0.0065, 0.0065]) addMesh(object, roundedBox([0.0022, 0.009, 0.001], 0.0004), plastic, [x, 0.02 - i * 0.04, 0.0082])
    parent.add(object)
  }
  plate(back, [1.32, 0.24, backZ], 0, 2)
  plate(room, [-half(width), 0.62, 0.52], Math.PI / 2, 2)
  plate(entrance, [doorLeft - 0.17, 1.2, frontZ], Math.PI, 0)
  // 火災の感知器
  addMesh(ceiling, turned([[0, -0.034], [0.024, -0.034], [0.03, -0.02], [0.05, -0.014], [0.052, 0], [0, 0]], 24), trim, [-0.95, height, -1.35])

  // 廊下の天井灯・巾木・配管の扉
  const corridorZ = frontZ + 0.1 + half(DOOR.corridorDepth)
  const tube = new MeshBasicMaterial({ color: 0xcfe2ee })
  addMesh(entrance, roundedBox([0.14, 0.05, 0.66], 0.012), trim, [DOOR.x + 0.2, height - 0.025, corridorZ + 0.4])
  addMesh(entrance, new CylinderGeometry(0.014, 0.014, 0.6, 14), tube, [DOOR.x + 0.2, height - 0.062, corridorZ + 0.4], [Math.PI / 2, 0, 0]).castShadow = false
  const farZ = corridorZ + half(DOOR.corridorDepth) - 0.05
  addMesh(entrance, roundedBox([DOOR.width + 0.4, 0.09, 0.012], 0.003), trim, [DOOR.x, 0.045, farZ - 0.004])
  addMesh(entrance, roundedBox([0.5, 1.5, 0.018], 0.004, TILE.enamel), steel, [DOOR.x - 0.06, 0.95, farZ - 0.006])
  addMesh(entrance, roundedBox([0.02, 0.07, 0.02], 0.004), metal, [DOOR.x + 0.13, 0.98, farZ - 0.018])
  mergeStatic(back)
  mergeStatic(entrance)
  return { back, room, entrance, ceiling }
}
