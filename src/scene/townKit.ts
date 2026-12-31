import { BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, type Mesh, MeshStandardNodeMaterial, type Object3D, PlaneGeometry, type Texture, Vector3 } from 'three/webgpu'
import { attribute, texture, uv } from 'three/tsl'
import { addMesh, type SurfaceLibrary, turnUv, type Vec3, worldBox } from '../broadcast/kit.ts'
import { tinted } from '../broadcast/models/props.ts'
import { createPicture, type SurfaceId } from '../broadcast/textures.ts'
import { SIGNS } from './townMood.ts'

/**
 * 帰り道の建物を組む道具。塗り分けは頂点の色で行い、窓・看板・札は1枚の絵にまとめる。
 * 何軒建てても、材質が増えないので、描画の回数は変わらない
 */
export interface TownKit {
  /** 質感のある箱。position は中央 */
  box(parent: Object3D, surface: SurfaceId, tone: number, size: Vec3, at: Vec3, look?: { turn?: Vec3; tile?: number; upright?: boolean }): Mesh
  /** 任意の形 */
  form(parent: Object3D, surface: SurfaceId, tone: number, geometry: BufferGeometry, at?: Vec3, turn?: Vec3): Mesh
  rod(parent: Object3D, tone: number, from: Vec3, to: Vec3, radius: number, sides?: number): void
  /** 平らな面の集まり。それぞれ、軒に沿う辺から左回りに並べる */
  faces(parent: Object3D, surface: SurfaceId, tone: number, polygons: readonly (readonly Vec3[])[], tile?: number): Mesh
  /** 絵の一部を貼った板。正面は +X で、size は幅と高さ。level は光る強さ */
  card(parent: Object3D, part: PicturePart, size: readonly [number, number], at: Vec3, level?: number, turn?: number): Mesh
}

/** 町の絵の中の1枚。x・y・w・h は px */
type Rect = readonly [x: number, y: number, w: number, h: number]
export type PicturePart = `lit${number}` | `dark${number}` | `board${number}` | `blade${number}` | 'laundry' | 'showcase' | 'office' | 'closed' | 'gate' | 'road' | 'frost' | 'paper' | 'tobacco' | 'machine'

export interface ShopName {
  name: string
  /** 袖看板の短い名前 */
  short: string
  ground: string
  ink: string
}

export const SHOP_NAMES: readonly ShopName[] = [
  ['丸福青果店', '青果', '#1d6b3a'], ['喫茶こもれび', '喫茶', '#6b3a1d'], ['さくら薬局', '薬', '#1b7a86'], ['肉のたけだ', '精肉', '#a31f22'],
  ['中村書店', '本', '#244c8c'], ['はきもの大和屋', 'はきもの', '#4b2a66'], ['御菓子司 松月', '和菓子', '#e4dcc6', '#3a1a16'], ['田中電器', '電器', '#b0561a'],
  ['理容ミナト', '理容', '#d8dcdc', '#1c3a78'], ['クリーニング白糸', '洗濯', '#2f6f8c'], ['手芸のあさひ', '手芸', '#8a3f5c'], ['金物 山崎', '金物', '#4f5a34'],
  ['写真のヒノデ', '写真', '#8c6a1c'], ['豆腐 石橋', '豆腐', '#d9d6c8', '#20302a'], ['花の みずき', '花', '#3f6b46'], ['寝具の大村', '寝具', '#34507a'],
  ['めがねの小出', 'めがね', '#dcd8c8', '#8a1d1d'], ['文具オカモト', '文具', '#a83a24'], ['麺処 とおの', '麺', '#1c1c1e', '#d8c48a'], ['スナック 灯', '灯', '#3a1f4a', '#f0b8c8'],
  ['居酒屋 ひぐらし', '酒', '#2a1a14', '#e8d8b0'], ['北村歯科医院', '歯科', '#d6e0e0', '#1c6a72'], ['みなみ不動産', '不動産', '#c8a024', '#22180c'], ['自転車のハヤマ', '自転車', '#2a6a3c'],
  ['米 藤井商店', '米', '#ddd6c0', '#6a1c1c'], ['酒の角屋', '酒', '#22304a'], ['囲碁サロン 天元', '囲碁', '#2f3a34'], ['あゆみ学習塾', '学習塾', '#d8d8d4', '#a02a2a'],
  ['洋品のマツバ', '洋品', '#7a4a6a'], ['おもちゃの国', '玩具', '#c04a28'], ['惣菜 ふじ', '惣菜', '#c8862a', '#2a140a'], ['茶舗 緑園', '茶', '#2c4a2c', '#d8d8b0'],
  ['美容室 リーフ', '美容室', '#d8d0c8', '#3c5a48'], ['整骨院 西町', '整骨院', '#d4dcd8', '#2a5a9a'], ['印章 文字屋', 'はんこ', '#8a2020'], ['タイヤの島田', 'タイヤ', '#d0a81c', '#141414'],
  ['コインランドリー', '洗濯', '#dfe6ea', '#1d5c9c'], ['たばこ 西野', 'たばこ', '#a8241e'], ['灯ノ原信用組合', '信用組合', '#d6d8d4', '#1c4a7a'], ['パーマ ハルミ', 'パーマ', '#c87a8a', '#2c1018'],
].map(([name, short, ground, ink = '#f4f2ea']) => ({ name, short, ground, ink }))

const ATLAS = 2048
/** 窓の絵の数（灯る窓・暗い窓） */
export const PANES = 12
const FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
const MINCHO = '"Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'

/** 絵の中の置き場所 */
function layOut(): ReadonlyMap<PicturePart, Rect> {
  const spots = new Map<PicturePart, Rect>()
  for (let i = 0; i < PANES; i++) {
    spots.set(`lit${i}`, [i * 168, 0, 160, 160])
    spots.set(`dark${i}`, [i * 168, 168, 160, 160])
  }
  SHOP_NAMES.forEach((_, i) => {
    spots.set(`board${i}`, [(i % 4) * 512 + 2, 336 + Math.floor(i / 4) * 80, 508, 76])
    spots.set(`blade${i}`, [(i % 20) * 102, 1144 + Math.floor(i / 20) * 232, 96, 224])
  })
  const rest: readonly (readonly [PicturePart, Rect])[] = [
    ['laundry', [0, 1612, 600, 210]], ['showcase', [608, 1612, 420, 210]], ['office', [1036, 1612, 420, 210]], ['closed', [1464, 1612, 150, 210]],
    ['road', [1622, 1612, 420, 210]], ['gate', [0, 1830, 1000, 150]], ['frost', [1008, 1830, 150, 150]], ['paper', [1166, 1830, 210, 150]], ['tobacco', [1384, 1830, 320, 150]], ['machine', [1712, 1830, 120, 210]],
  ]
  for (const [part, rect] of rest) spots.set(part, rect)
  return spots
}

type Ctx = Parameters<Parameters<typeof createPicture>[3]>[0]

/** 1つの枠の中だけに描く。枠の左上を原点にする */
function within(ctx: Ctx, [x, y, w, h]: Rect, paint: (w: number, h: number) => void): void {
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.translate(x, y)
  paint(w, h)
  ctx.restore()
}

function createAtlas(spots: ReadonlyMap<PicturePart, Rect>): Texture {
  return createPicture(ATLAS, ATLAS, 931, (ctx, _w, _h, random) => {
    const draw = (part: PicturePart, paint: (w: number, h: number) => void): void => {
      const rect = spots.get(part)
      if (!rect) throw new Error(`町の絵に ${part} がない`)
      within(ctx, rect, paint)
    }
    const fill = (tone: string, x: number, y: number, w: number, h: number): void => {
      ctx.fillStyle = tone
      ctx.fillRect(x, y, w, h)
    }
    const write = (text: string, tone: string, size: number, x: number, y: number, wide: number, font = FONT): void => {
      ctx.fillStyle = tone
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `900 ${size}px ${font}`
      ctx.fillText(text, x, y, wide)
    }

    // 灯る窓。カーテンの色と閉め方、障子、ブラインドで変える
    const curtains = ['#d8984c', '#c9b27a', '#b87a52', '#8fa08a', '#d8c49a', '#b86a4a', '#9aa4b0', '#c88a3c', '#d0ac74', '#c2a088', '#a8b48c', '#dcb060']
    for (let i = 0; i < PANES; i++) {
      draw(`lit${i}`, (w, h) => {
        fill('#e8c488', 0, 0, w, h)
        const lamp = ctx.createRadialGradient(w * 0.5, h * 0.12, 4, w * 0.5, h * 0.3, w * 0.9)
        lamp.addColorStop(0, '#fff0cc')
        lamp.addColorStop(0.5, 'rgba(232, 186, 116, 0.7)')
        lamp.addColorStop(1, 'rgba(120, 70, 30, 0.9)')
        ctx.fillStyle = lamp
        ctx.fillRect(0, 0, w, h)
        if (i % 4 === 3) {
          // 障子
          ctx.globalAlpha = 0.72
          fill('#f0dcb0', 0, 0, w, h)
          ctx.globalAlpha = 1
          for (let k = 0; k <= 6; k++) fill('#4a2c14', (k * w) / 6 - 2, 0, 3, h)
          for (let k = 0; k <= 4; k++) fill('#4a2c14', 0, (k * h) / 4 - 2, w, 3)
        } else if (i % 4 === 2) {
          // 下ろしたブラインド
          for (let y = 0; y < h; y += 8) fill(`rgba(96, 74, 48, ${0.5 + random() * 0.2})`, 0, y, w, 5)
        } else {
          // 左右から引いたカーテン。少しだけ開いた物もある
          const open = i % 4 === 0 ? 0.06 : 0.3
          for (let x = 0; x < w; x += 4) {
            const at = x / w
            if (Math.abs(at - 0.55) < open / 2) continue
            ctx.globalAlpha = 0.62 + 0.3 * Math.sin(x * 0.32 + i) ** 2
            fill(curtains[i], x, 0, 4, h)
          }
          ctx.globalAlpha = 1
          if (i % 4 === 1) for (const [x, tall] of [[0.46, 0.24], [0.56, 0.36], [0.63, 0.18]]) fill('#3a2412', x * w, h * (1 - tall), w * 0.07, h)
        }
      })
      draw(`dark${i}`, (w, h) => {
        fill('#0a0e14', 0, 0, w, h)
        const [r, g, b] = [[70, 78, 92], [84, 76, 66], [58, 70, 74], [86, 86, 88]][i % 4]
        const shut = [1, 0.62, 0.34, 0][i % 4]
        for (let x = 0; x < w; x += 4) {
          const at = Math.abs(x / w - 0.5) * 2
          if (at < 1 - shut) continue
          const fold = 0.26 + 0.3 * Math.sin(x * 0.3 + i) ** 2 + random() * 0.08
          fill(`rgb(${r * fold}, ${g * fold}, ${b * fold})`, x, 0, 4, h)
        }
        const sky = ctx.createLinearGradient(0, 0, w, h)
        sky.addColorStop(0, 'rgba(96, 112, 140, 0.34)')
        sky.addColorStop(0.5, 'rgba(96, 112, 140, 0.03)')
        sky.addColorStop(1, 'rgba(0, 0, 0, 0.3)')
        ctx.fillStyle = sky
        ctx.fillRect(0, 0, w, h)
      })
    }

    SHOP_NAMES.forEach(({ name, short, ground, ink }, i) => {
      const font = i % 3 === 1 ? MINCHO : FONT
      draw(`board${i}`, (w, h) => {
        fill(ground, 0, 0, w, h)
        ctx.strokeStyle = ink
        ctx.lineWidth = 2
        ctx.globalAlpha = 0.5
        if (i % 2) ctx.strokeRect(6, 6, w - 12, h - 12)
        else fill(ink, 0, h - 9, w, 3)
        ctx.globalAlpha = 1
        write(name, ink, 46, w / 2, h / 2 + 1, w - 50, font)
      })
      draw(`blade${i}`, (w, h) => {
        // 白地の看板は、地と字のうち暗いほうの色で書く
        const deep = new Color(ground).getHSL({ h: 0, s: 0, l: 0 }).l < new Color(ink).getHSL({ h: 0, s: 0, l: 0 }).l ? ground : ink
        fill(i % 2 ? ground : '#e4e0d2', 0, 0, w, h)
        const chars = [...short]
        const size = Math.min(70, (h - 24) / chars.length)
        chars.forEach((char, k) => write(char, i % 2 ? ink : deep, size * 0.92, w / 2, h / 2 + (k - (chars.length - 1) / 2) * size, w - 12, font))
      })
    })

    // 洗濯機と乾燥機の並ぶ、明るい店の中
    draw('laundry', (w, h) => {
      const back = ctx.createLinearGradient(0, 0, 0, h)
      back.addColorStop(0, '#f2f6f4')
      back.addColorStop(0.7, '#c2ccca')
      back.addColorStop(1, '#8a9492')
      ctx.fillStyle = back
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 9; i++) {
        for (const [y, s] of [[34, 54], [98, 58]]) {
          fill('#9aa6a8', 24 + i * 62, y, 56, s)
          fill('#5c686c', 24 + i * 62, y, 56, 8)
          ctx.beginPath()
          ctx.arc(52 + i * 62, y + s / 2 + 5, 17, 0, Math.PI * 2)
          ctx.fillStyle = '#1c2428'
          ctx.fill()
          ctx.strokeStyle = '#dfe6e6'
          ctx.lineWidth = 4
          ctx.stroke()
        }
      }
      fill('#6c7674', 0, 164, w, 46)
      for (let i = 0; i < 4; i++) fill('#b0683a', 120 + i * 90, 160, 60, 20)
    })
    // 灯を落とした、店の窓。品物の影だけが見える
    draw('showcase', (w, h) => {
      const dim = ctx.createLinearGradient(0, 0, 0, h)
      dim.addColorStop(0, '#0c1014')
      dim.addColorStop(1, '#2a2620')
      ctx.fillStyle = dim
      ctx.fillRect(0, 0, w, h)
      for (let row = 0; row < 3; row++) {
        const y = 78 + row * 52
        fill('#3c362c', 12, y, w - 24, 5)
        for (let x = 20; x < w - 40; x += 18 + random() * 22) fill(['#4a3a2e', '#34424a', '#4c4a3a', '#46302e'][Math.floor(random() * 4)], x, y - 16 - random() * 24, 12 + random() * 14, 42)
      }
      const sheen = ctx.createLinearGradient(0, 0, w, h)
      sheen.addColorStop(0, 'rgba(120, 136, 160, 0.3)')
      sheen.addColorStop(0.4, 'rgba(120, 136, 160, 0.02)')
      ctx.fillStyle = sheen
      ctx.fillRect(0, 0, w, h)
    })
    // ブラインドを下ろした、事務所の窓
    draw('office', (w, h) => {
      fill('#141a20', 0, 0, w, h)
      for (let y = 4; y < h; y += 9) fill(`rgba(${120 + random() * 20}, 126, 124, 0.5)`, 0, y, w, 5)
      for (let i = 1; i < 4; i++) fill('#0c1014', (i * w) / 4 - 2, 0, 4, h)
    })
    draw('closed', (w, h) => {
      fill('#cfcabb', 0, 0, w, h)
      write('本日は', '#3a2a22', 30, w / 2, h * 0.3, w - 16, MINCHO)
      write('閉店', '#8a1d1d', 52, w / 2, h * 0.55, w - 16, MINCHO)
      write('しました', '#3a2a22', 28, w / 2, h * 0.79, w - 16, MINCHO)
    })
    draw('road', (w, h) => {
      fill('#c8c8c0', 0, 0, w, h)
      fill('#b8481c', 0, 0, w, 62)
      write('工事中', '#f0eee6', 46, w / 2, 33, w - 20)
      write('この先 通り抜け', '#1c1c1c', 40, w / 2, 104, w - 24)
      write('できません', '#1c1c1c', 44, w / 2, 160, w - 24)
    })
    draw('gate', (w, h) => {
      fill('#8e1c1c', 0, 0, w, h)
      ctx.strokeStyle = '#d8b050'
      ctx.lineWidth = 7
      ctx.strokeRect(10, 10, w - 20, h - 20)
      write('駅前商店街', '#f0e6c8', 98, w / 2, h / 2 + 4, w - 120, MINCHO)
    })
    draw('frost', (w, h) => {
      const pale = ctx.createLinearGradient(0, 0, 0, h)
      pale.addColorStop(0, '#d8c08c')
      pale.addColorStop(1, '#8c6c40')
      ctx.fillStyle = pale
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 900; i++) fill(`rgba(255, 246, 220, ${random() * 0.16})`, random() * w, random() * h, 4, 4)
    })
    draw('paper', (w, h) => {
      fill('#c4beac', 0, 0, w, h)
      for (const [x, tone] of [[8, '#a03a2c'], [76, '#2c5a7a'], [144, '#b08a2c']] as const) {
        fill(tone, x, 12, 58, 78)
        for (let y = 100; y < h - 8; y += 9) fill('#5a5648', x, y, 30 + random() * 28, 3)
      }
    })
    draw('tobacco', (w, h) => {
      fill('#1a1512', 0, 0, w, h)
      for (let row = 0; row < 4; row++) for (let i = 0; i < 17; i++) fill(['#a8a294', '#8a2a24', '#2c4a72', '#a8842c', '#4a6a4a'][Math.floor(random() * 5)], 8 + i * 18, 12 + row * 34, 14, 26)
    })
    draw('machine', (w, h) => {
      fill('#b8bcbc', 0, 0, w, h)
      fill('#e8ece8', 8, 10, w - 16, 120)
      for (let row = 0; row < 3; row++) for (let i = 0; i < 7; i++) fill(['#9a3428', '#2f5a3c', '#b08c30', '#36567c', '#75523c'][Math.floor(random() * 5)], 14 + i * 14, 18 + row * 38, 9, 28)
      fill('#4a5052', 14, 146, 60, 44)
    })
  })
}

const kits = new WeakMap<SurfaceLibrary, TownKit>()

export function createTownKit(library: SurfaceLibrary): TownKit {
  const known = kits.get(library)
  if (known) return known
  const spots = layOut()
  const atlas = createAtlas(spots)
  const signs = new MeshStandardNodeMaterial({ map: atlas, color: 0x8c8c8c, roughness: 0.72 })
  signs.userData[SIGNS] = true
  // 光る強さは、板ごとに頂点の色の R へ入れてある
  signs.emissiveNode = texture(atlas, uv()).rgb.mul(attribute<'vec3'>('color', 'vec3').x)
  const materials = new Map<SurfaceId, MeshStandardNodeMaterial>()
  const materialOf = (id: SurfaceId): MeshStandardNodeMaterial => {
    let material = materials.get(id)
    if (!material) {
      material = new MeshStandardNodeMaterial({ ...library.get(id), vertexColors: true })
      if (id === 'cloth') material.side = DoubleSide
      materials.set(id, material)
    }
    return material
  }
  const form: TownKit['form'] = (parent, surface, tone, geometry, at, turn) => addMesh(parent, tinted(geometry, tone), materialOf(surface), at, turn)
  const kit: TownKit = {
    form,
    box(parent, surface, tone, [w, h, d], at, { turn, tile = 2, upright = false } = {}) {
      const geometry = worldBox(w, h, d, tile)
      return form(parent, surface, tone, upright ? turnUv(geometry) : geometry, at, turn)
    },
    rod(parent, tone, from, to, radius, sides = 6) {
      const [a, b] = [new Vector3(...from), new Vector3(...to)]
      const mesh = form(parent, 'paintedMetal', tone, new CylinderGeometry(radius, radius, a.distanceTo(b), sides))
      mesh.position.copy(a).lerp(b, 0.5)
      mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.sub(a).normalize())
    },
    faces(parent, surface, tone, polygons, tile = 2) {
      const [positions, normals, uvs]: [number[], number[], number[]] = [[], [], []]
      for (const polygon of polygons) {
        const points = polygon.map((point) => new Vector3(...point))
        const along = points[1].clone().sub(points[0]).normalize()
        const normal = along.clone().cross(points[2].clone().sub(points[0])).normalize()
        const up = normal.clone().cross(along)
        for (let i = 1; i < points.length - 1; i++) {
          for (const point of [points[0], points[i], points[i + 1]]) {
            positions.push(point.x, point.y, point.z)
            normals.push(normal.x, normal.y, normal.z)
            const from = point.clone().sub(points[0])
            uvs.push(from.dot(along) / tile, from.dot(up) / tile)
          }
        }
      }
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
      geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
      geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
      return form(parent, surface, tone, geometry)
    },
    card(parent, part, size, at, level = 0, turn = 0) {
      const rect = spots.get(part)
      if (!rect) throw new Error(`町の絵に ${part} がない`)
      const [x, y, w, h] = rect
      const geometry = new PlaneGeometry(...size)
      const map = geometry.getAttribute('uv')
      for (let i = 0; i < map.count; i++) map.setXY(i, (x + 1 + map.getX(i) * (w - 2)) / ATLAS, 1 - (y + 1 + (1 - map.getY(i)) * (h - 2)) / ATLAS)
      const mesh = addMesh(parent, tinted(geometry, new Color(level, 0, 0)), signs, at, [0, Math.PI / 2 + turn, 0])
      mesh.castShadow = false
      if (part.startsWith('lit')) mesh.userData.lit = size
      return mesh
    },
  }
  kits.set(library, kit)
  return kit
}

/** 建物の列を、道に沿って端から順に建てる。line は正面の位置、from は列の始まり、facing は正面の向き */
export function buildRow<T extends { wide: number }>(parent: Object3D, looks: readonly T[], build: (look: T, index: number) => Group, { line, from, facing }: { line: number; from: number; facing: 'east' | 'west' | 'north' | 'south' }): void {
  let at = from
  looks.forEach((look, i) => {
    const building = build(look, i)
    const along = at + look.wide / 2
    const [x, z, turn] = {
      east: [line, along, 0], west: [line, along, Math.PI], north: [along, line, Math.PI / 2], south: [along, line, -Math.PI / 2],
    }[facing]
    building.position.set(x, 0, z)
    building.rotation.y = turn
    parent.add(building)
    at += look.wide
  })
}
