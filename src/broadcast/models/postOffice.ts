import {
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  type Texture,
  TorusGeometry,
  Vector3,
} from 'three/webgpu'
import { roundedBox } from '../../scene/shapes.ts'
import { addMesh, markDynamic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom, type Ctx } from '../textures.ts'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import { type Brush, brush, type PropModel } from './props.ts'
import { addRod } from './street.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
const MINCHO_FONT = '"Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'

/** はがきの大きさ（m） */
export const POSTCARD = { width: 0.1, height: 0.148 } as const

/** 年賀はがきの絵。横に4種: 宛名の面が2種と、裏の面が2種。cell は1種分の幅（px）。 */
export function createCardPicture(cell = 200): Texture {
  return createPicture(cell * 4, Math.round(cell * 1.48), 351, (ctx, width, h, random) => {
    const w = width / 4
    ctx.scale(w / 200, h / 296)
    const paper = (i: number): void => {
      ctx.setTransform(w / 200, 0, 0, h / 296, i * w, 0)
      ctx.fillStyle = '#c2beb0'
      ctx.fillRect(0, 0, 200, 296)
    }
    /** 筆で書いた字に見える、縦の書き流し */
    const scrawl = (c: Ctx, x: number, y: number, size: number, count: number): void => {
      c.strokeStyle = '#23211f'
      c.lineCap = 'round'
      for (let i = 0; i < count; i++) {
        const top = y + i * size * 1.12
        for (let k = 0; k < 5; k++) {
          c.lineWidth = size * (0.06 + random() * 0.07)
          c.beginPath()
          const [ax, ay] = [x + (random() - 0.5) * size * 0.8, top + random() * size * 0.85]
          c.moveTo(ax, ay)
          c.lineTo(random() < 0.5 ? x + (random() - 0.5) * size * 0.9 : ax, ay + (random() - 0.25) * size * 0.6)
          c.stroke()
        }
      }
    }
    for (const i of [0, 1]) {
      paper(i)
      ctx.strokeStyle = '#b8382e'
      ctx.lineWidth = 2.4
      for (let k = 0; k < 7; k++) ctx.strokeRect(88 + k * 14.6 + (k > 2 ? 4 : 0), 18, 11, 17)
      // 額面の印と、年賀の朱書き
      ctx.fillStyle = i ? '#b04a5c' : '#b8382e'
      ctx.fillRect(14, 16, 44, 52)
      ctx.fillStyle = '#c2beb0'
      ctx.beginPath()
      ctx.arc(36, 40, 13, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#b8382e'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `900 17px ${MINCHO_FONT}`
      ctx.fillText('年', 36, 84)
      ctx.fillText('賀', 36, 104)
      scrawl(ctx, 166, 56, 17, i ? 9 : 11)
      scrawl(ctx, 104, 72, 32, 5)
      scrawl(ctx, 30, 150, 12, 8)
      ctx.fillStyle = '#b8382e'
      ctx.fillRect(12, 282, 176, 2)
    }
    paper(2)
    ctx.fillStyle = '#b0382c'
    ctx.beginPath()
    ctx.arc(136, 92, 42, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#4c6a8c'
    ctx.beginPath()
    ctx.moveTo(0, 230)
    ctx.quadraticCurveTo(66, 190, 88, 128)
    ctx.lineTo(112, 128)
    ctx.quadraticCurveTo(136, 190, 200, 230)
    ctx.fill()
    ctx.fillStyle = '#cfccc2'
    ctx.beginPath()
    ctx.moveTo(77, 156)
    ctx.lineTo(88, 128)
    ctx.lineTo(112, 128)
    ctx.lineTo(123, 156)
    ctx.lineTo(110, 148)
    ctx.lineTo(100, 160)
    ctx.lineTo(90, 148)
    ctx.fill()
    ctx.fillStyle = '#23211f'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 34px ${MINCHO_FONT}`
    ;[...'賀正'].forEach((letter, k) => ctx.fillText(letter, 34, 44 + k * 44))
    scrawl(ctx, 100, 246, 10, 4)
    paper(3)
    // 松と梅の枝
    ctx.strokeStyle = '#4a3426'
    ctx.lineWidth = 7
    ctx.beginPath()
    ctx.moveTo(-6, 214)
    ctx.quadraticCurveTo(66, 236, 96, 186)
    ctx.quadraticCurveTo(116, 160, 156, 170)
    ctx.stroke()
    for (const [x, y, r] of [[60, 212, 15], [98, 182, 17], [132, 164, 14], [84, 232, 12], [152, 176, 12]] as const) {
      ctx.fillStyle = '#b4485c'
      for (let k = 0; k < 5; k++) {
        ctx.beginPath()
        ctx.arc(x + Math.cos(k * 1.257) * r * 0.62, y + Math.sin(k * 1.257) * r * 0.62, r * 0.52, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = '#d0a83c'
      ctx.beginPath()
      ctx.arc(x, y, r * 0.22, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#23211f'
    ctx.font = `900 38px ${MINCHO_FONT}`
    ;[...'謹賀新年'].forEach((letter, k) => ctx.fillText(letter, 160 - Math.floor(k / 2) * 48, 40 + (k % 2) * 46))
    scrawl(ctx, 34, 40, 11, 7)
  })
}

/** はがきの面。column は createCardPicture の何種目か */
export function cardFace(column: number, width: number = POSTCARD.width, height: number = POSTCARD.height): BufferGeometry {
  const face = new PlaneGeometry(width, height)
  const uv = face.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setX(i, (column + uv.getX(i)) / 4)
  return face
}

export const cardMaterial = (cell?: number): MeshStandardNodeMaterial => new MeshStandardNodeMaterial({ map: createCardPicture(cell), roughness: 0.8 })

/** 立てて並べた、はがきの束。長さは X 方向で、原点は底の中央。front に付けるのは、いちばん手前の1枚の面 */
function addCardRow(parent: Group, matte: Brush, faces: MeshStandardNodeMaterial, [x, y, z]: Vec3, length: number, seed: number): void {
  const random = createRandom(seed)
  const lean = 0.12
  let at = -length / 2
  while (at < length / 2) {
    // 数十枚ずつの塊。紙の端が揃いきらず、段になって見える
    const thick = 0.012 + random() * 0.03
    matte(parent, worldBox(thick * 0.94, POSTCARD.width * (0.97 + random() * 0.03), POSTCARD.height), [0xb2ae9f, 0xaaa594, 0xb8b4a6][Math.floor(random() * 3)], [x + at + thick / 2, y + POSTCARD.width / 2 + random() * 0.004, z + (random() - 0.5) * 0.004], [0, 0, -lean])
    at += thick
  }
  const face = addMesh(parent, cardFace(Math.floor(random() * 2)), faces, [x + length / 2 + 0.008, y + POSTCARD.width / 2, z])
  face.rotation.set(0, Math.PI / 2, 0)
  face.rotateX(lean)
  face.rotateZ(Math.PI / 2)
}

/** はがきを立てて詰める、樹脂の浅い箱 */
function addTray(parent: Group, matte: Brush, faces: MeshStandardNodeMaterial, [x, y, z]: Vec3, tone: number, filled: number, seed: number): void {
  const [w, h, d] = [0.52, 0.12, 0.32]
  matte(parent, worldBox(w, 0.012, d), tone, [x, y + 0.006, z])
  for (const s of [-1, 1]) {
    matte(parent, roundedBox([w, h, 0.012], 0.004), tone, [x, y + h / 2, z + (s * d) / 2])
    matte(parent, roundedBox([0.012, h * (s > 0 ? 0.8 : 1), d], 0.004), tone, [x + (s * w) / 2, y + (h * (s > 0 ? 0.8 : 1)) / 2, z])
    if (filled > 0) addCardRow(parent, matte, faces, [x - 0.02 - (1 - filled) * 0.2, y + 0.014, z + s * 0.077], (w - 0.08) * filled, seed + s)
  }
}

export interface SortingMachine {
  object: Group
  /** 帯の上を流れるはがきを進める */
  update(time: number): void
}

const MACHINE = { length: 4.4, belt: 1.02, pockets: 14 } as const

/** 宛名を読み取って分ける機械。長さは X 方向、操作する側が +Z、原点は足元の中央。はがきは -X から流れ、手前の口へ落ちる。 */
export function createSortingMachine(library: SurfaceLibrary, faces: MeshStandardNodeMaterial): SortingMachine {
  const object = new Group()
  const { length, belt, pockets } = MACHINE
  const [matte, steel] = [brush(0.7), brush(0.38, 0.6)]
  const shell = library.material('paintedMetal', 0x9aa2a4, 0.2)
  const blue = library.material('paintedMetal', 0x2c4f78, 0.2)
  addMesh(object, roundedBox([length, 0.74, 0.8], 0.02), shell, [0, 0.45, -0.1])
  matte(object, worldBox(length - 0.1, 0.08, 0.7), 0x1c2022, [0, 0.04, -0.1])
  addMesh(object, worldBox(length, 0.05, 0.42), blue, [0, 0.85, -0.29])
  // 上の面。奥の溝を帯が走り、立てたはがきを運ぶ
  steel(object, worldBox(length, 0.02, 0.36), 0x767c7e, [0, belt - 0.1, -0.3])
  for (const z of [-0.36, -0.3]) matte(object, worldBox(length - 0.5, 0.05, 0.006), 0x24282a, [0, belt - 0.06, z])
  for (let i = 0; i <= pockets; i++) {
    const x = -length / 2 + 0.62 + i * 0.26
    steel(object, new CylinderGeometry(0.03, 0.03, 0.05, 18), 0x8d9496, [x, belt - 0.06, -0.255])
    matte(object, new CylinderGeometry(0.008, 0.008, 0.056, 8), 0x2a2d2f, [x, belt - 0.056, -0.255])
  }
  // 手前へ傾いた受け口。仕切りの間に、分けられたはがきが重なっていく
  const random = createRandom(352)
  for (let i = 0; i <= pockets; i++) {
    const x = -length / 2 + 0.55 + i * 0.26
    steel(object, worldBox(0.008, 0.2, 0.34), 0x9aa0a2, [x, 0.9, 0.12], [0.34, 0, 0])
    if (i === pockets) continue
    steel(object, worldBox(0.25, 0.006, 0.34), 0x6d7375, [x + 0.13, 0.84, 0.11], [0.34, 0, 0])
    steel(object, worldBox(0.25, 0.05, 0.008), 0x9aa0a2, [x + 0.13, 0.79, 0.275], [0.34, 0, 0])
    const count = 0.012 + random() * 0.07
    matte(object, worldBox(0.148, count, 0.1), 0xb2ae9f, [x + 0.13, 0.846 + count / 2, 0.16], [0.34, 0, 0])
    const top = addMesh(object, cardFace(Math.floor(random() * 4)), faces, [x + 0.13, 0.848 + count, 0.16 + count * 0.34])
    top.rotation.set(0.34 - Math.PI / 2, 0, 0)
    top.rotateZ(Math.PI / 2 + (random() - 0.5) * 0.08)
    matte(object, worldBox(0.13, 0.036, 0.004), 0xb9b6a6, [x + 0.13, 0.745, 0.303])
  }
  // 読み取りの箱と、操作盤
  addMesh(object, roundedBox([0.52, 0.5, 0.6], 0.03), blue, [-length / 2 + 0.3, belt + 0.12, -0.2])
  const panel = createPicture(256, 160, 353, (ctx, w, h) => {
    ctx.fillStyle = '#0c1a24'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#5e98a4'
    ctx.font = `700 26px ${JP_FONT}`
    ctx.textBaseline = 'middle'
    ctx.fillText('区分中', 18, 28)
    for (let i = 0; i < 9; i++) ctx.fillRect(18 + i * 25, h - 18 - (i * 37) % 62, 16, (i * 37) % 62 + 4)
    ctx.fillStyle = '#5c9a62'
    ctx.fillRect(w - 46, 16, 28, 24)
  })
  addMesh(object, new PlaneGeometry(0.3, 0.19), new MeshStandardNodeMaterial({ color: 0x111111, emissive: 0xffffff, emissiveMap: panel, emissiveIntensity: 0.9, roughness: 0.9 }), [-length / 2 + 0.3, belt + 0.18, 0.102])
  for (const [i, tone] of [0x3f8a4a, 0xa83428, 0xb08a2c].entries()) matte(object, new CylinderGeometry(0.014, 0.014, 0.016, 14).rotateX(Math.PI / 2), tone, [-length / 2 + 0.2 + i * 0.1, belt + 0.03, 0.106])
  for (const x of [-1.2, 0, 1.2]) for (const z of [0.302]) matte(object, worldBox(1.1, 0.42, 0.006), 0x8b9395, [x, 0.42, z])

  const count = 34
  const flow = new InstancedMesh(cardFace(0, POSTCARD.height, POSTCARD.width), faces, count)
  flow.frustumCulled = false
  markDynamic(flow)
  object.add(flow)
  const [matrix, turn, unit] = [new Matrix4(), new Quaternion(), new Vector3(1, 1, 1)]
  const up = new Vector3(0, 1, 0)
  return {
    object,
    update(time) {
      const span = length - 0.7
      for (let i = 0; i < count; i++) {
        const t = (i / count + (time * 1.5) / span) % 1
        const jitter = Math.sin(i * 12.9 + Math.floor(i / count + (time * 1.5) / span) * 4.1)
        turn.setFromAxisAngle(up, 0.03 * jitter)
        flow.setMatrixAt(i, matrix.compose(new Vector3(-length / 2 + 0.52 + t * span, belt - 0.02 + 0.004 * jitter, -0.325 + 0.004 * jitter), turn, unit))
      }
      flow.instanceMatrix.needsUpdate = true
    },
  }
}

/** 手で分ける棚。町ごとの升に、はがきが差してある。正面は +Z、原点は足元の中央。 */
export function createPigeonholes(library: SurfaceLibrary, faces: MeshStandardNodeMaterial, seed: number): Group {
  const object = new Group()
  const matte = brush(0.75)
  const random = createRandom(seed)
  const [columns, rows, cell] = [9, 6, [0.17, 0.18]] as const
  const [w, h] = [columns * cell[0], rows * cell[1]]
  const wood = library.material('wood', 0xa88a64)
  const y0 = 0.82
  addMesh(object, worldBox(w + 0.04, h, 0.012, 0.9), wood, [0, y0 + h / 2, -0.14])
  for (let i = 0; i <= columns; i++) addMesh(object, worldBox(0.014, h, 0.26, 0.9), wood, [-w / 2 + i * cell[0], y0 + h / 2, 0])
  for (let j = 0; j <= rows; j++) addMesh(object, worldBox(w + 0.014, 0.014, 0.27, 0.9), wood, [0, y0 + j * cell[1], 0])
  addMesh(object, roundedBox([w + 0.1, 0.04, 0.6], 0.008, 0.9), wood, [0, y0 - 0.03, 0.12])
  for (const s of [-1, 1]) for (const z of [-0.1, 0.36]) addMesh(object, worldBox(0.05, y0 - 0.05, 0.05, 0.9), wood, [s * (w / 2), (y0 - 0.05) / 2, z])
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const [x, y] = [-w / 2 + (i + 0.5) * cell[0], y0 + j * cell[1] + 0.007]
      matte(object, worldBox(0.11, 0.024, 0.003), 0xb4b09c, [x, y + 0.158, 0.137])
      if (random() < 0.12) continue
      const thick = 0.01 + random() * 0.09
      matte(object, worldBox(POSTCARD.width, thick, 0.148), [0xb2ae9f, 0xaaa594][i % 2], [x + (random() - 0.5) * 0.02, y + thick / 2, 0.02 + random() * 0.03])
    }
  }
  // 台に広げた、分ける途中のはがき
  for (let i = 0; i < 7; i++) {
    const card = addMesh(object, cardFace(Math.floor(random() * 4)), faces, [-0.5 + i * 0.16, y0 - 0.006 + i * 0.0004, 0.27 + random() * 0.05])
    card.rotation.set(-Math.PI / 2, 0, (random() - 0.5) * 0.5)
  }
  for (const x of [-0.62, 0.62]) matte(object, worldBox(0.148, 0.09, 0.1), 0xb2ae9f, [x, y0 + 0.035, 0.3], [0, 0.1, 0])
  return object
}

/** 箱を段に積んで運ぶ、網の台車。正面は +Z、原点は足元の中央。 */
export function createMailCart(faces: MeshStandardNodeMaterial, seed: number): Group {
  const object = new Group()
  const [matte, steel] = [brush(0.65), brush(0.4, 0.6)]
  const [w, d, h] = [0.62, 0.42, 1.36]
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) {
    steel(object, new CylinderGeometry(0.014, 0.014, h, 10), 0x8d9496, [x, 0.12 + h / 2, z])
    matte(object, new TorusGeometry(0.036, 0.018, 8, 18), 0x1f2224, [x, 0.055, z])
  }
  for (const y of [0.13, 0.53, 0.93]) {
    steel(object, worldBox(w, 0.016, d), 0x757b7d, [0, y, 0])
    addTray(object, matte, faces, [0, y + 0.012, 0], y > 0.5 ? 0x2f5f86 : 0x8a8f8c, 0.5 + ((seed * 7 + y * 10) % 5) * 0.11, seed + Math.round(y * 100))
    addTray(object, matte, faces, [0, y + 0.146, 0], 0x2f5f86, 0.55 + ((seed * 3 + y * 20) % 4) * 0.13, seed + Math.round(y * 200))
  }
  for (let i = 1; i < 9; i++) steel(object, new CylinderGeometry(0.004, 0.004, w, 6).rotateZ(Math.PI / 2), 0x8d9496, [0, 0.12 + (i * h) / 9, -d / 2])
  for (const x of [-w / 2, w / 2]) steel(object, new CylinderGeometry(0.014, 0.014, d, 10).rotateX(Math.PI / 2), 0x8d9496, [x, 0.12 + h, 0])
  return object
}

/** 窓口の台と、天井から下がる案内。台の長さは X 方向で、客の側が +Z、原点は足元の中央。 */
export function createPostCounter(library: SurfaceLibrary, faces: MeshStandardNodeMaterial, length: number): Group {
  const object = new Group()
  const matte = brush(0.7)
  addMesh(object, worldBox(length, 0.92, 0.5, 1.2), library.material('wood', 0x8a6c4a), [0, 0.46, 0])
  addMesh(object, roundedBox([length + 0.08, 0.045, 0.62], 0.012, 1), library.material('wood', 0xb09470), [0, 0.95, 0.02])
  addMesh(object, worldBox(length, 0.07, 0.012), library.material('paintedMetal', 0xb0302a), [0, 0.78, 0.256])
  const sign = createPicture(768, 160, 354, (ctx, w, h) => {
    ctx.fillStyle = '#98241f'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#c9c4b6'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 86px ${JP_FONT}`
    ctx.fillText('〒 年賀状 受付中', w / 2, h / 2 + 4)
  })
  const board = new MeshStandardNodeMaterial({ map: sign, roughness: 0.8, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.25 })
  addMesh(object, new PlaneGeometry(1.7, 0.354), board, [0, 2.36, 0.03])
  matte(object, worldBox(1.74, 0.39, 0.04), 0x74201c, [0, 2.36, 0.005])
  for (const x of [-0.7, 0.7]) matte(object, new CylinderGeometry(0.006, 0.006, 0.46, 6), 0x585c5e, [x, 2.78, 0.005])
  // 台の上の、はがきの見本と、のり・朱肉の皿
  for (let i = 0; i < 4; i++) {
    const card = addMesh(object, cardFace(i), faces, [-0.5 + i * 0.13, 1.048, -0.05])
    card.rotation.x = -0.24
  }
  matte(object, worldBox(0.54, 0.02, 0.06), 0x5a4632, [-0.305, 0.983, -0.06])
  matte(object, roundedBox([0.24, 0.16, 0.18], 0.012), 0x3a4146, [0.75, 1.055, -0.02])
  matte(object, new CylinderGeometry(0.028, 0.03, 0.09, 18), 0x3f7a5c, [0.3, 1.02, 0.1])
  return object
}

/** 自室の宛名。ANM-99 の画面と、自室へ届き続けるはがきで同じ字を使う */
export const OWN_ADDRESS = ['西町3丁目8', '灯荘 204号室'] as const

const ADDRESSES = [
  '本町2丁目14', '港町5丁目3 201号室', '緑町1丁目9', '東町6丁目22', '南町4丁目17 305号室', '川端町8', '桜木町2丁目5', '北町7丁目11', '中町3丁目20 102号室', '泉町1丁目6',
  '旭町9丁目2', '寺町4丁目13', '新町2丁目8 406号室', '松原町15', '栄町5丁目19', '丘町3丁目1', '浜町6丁目7', '幸町2丁目24 103号室', '坂町1丁目12', '山手町10',
] as const

export interface AddressMonitor extends PropModel {
  /** time は放送の時計、since は異変が現れてからの秒数（null は正常）。読み取るたびに、宛名が1行ずつ下へ送られる */
  update(time: number, since: number | null): void
}

/** 仕分けの機械が読み取った宛名を、上から順に映す画面。正面は +Z、原点は足元。 */
export function createAddressMonitor(): AddressMonitor {
  const [object, target] = [markDynamic(new Group()), new Group()]
  object.add(target)
  const [matte, steel] = [brush(0.6), brush(0.4, 0.6)]
  const [w, h, y] = [1.12, 0.7, 1.62]
  matte(target, roundedBox([w + 0.06, h + 0.06, 0.05], 0.012), 0x1b1f22, [0, y, -0.028])
  steel(object, new CylinderGeometry(0.025, 0.025, y, 14), 0x8d9496, [0, y / 2, -0.06])
  steel(object, roundedBox([0.62, 0.03, 0.42], 0.01), 0x7c8486, [0, 0.015, -0.06])
  addRod(object, [0, 0.5, -0.06], [0.2, 0.03, 0.08], 0.01, new MeshStandardNodeMaterial({ color: 0x7c8486, roughness: 0.4, metalness: 0.6 }), 8)
  const canvas = document.createElement('canvas')
  canvas.width = 896
  canvas.height = 560
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D Canvas を使えません')
  const picture = new CanvasTexture(canvas)
  picture.colorSpace = SRGBColorSpace
  picture.anisotropy = 4
  const face = addMesh(target, new PlaneGeometry(w, h), new MeshStandardNodeMaterial({ color: 0x050505, emissive: 0xffffff, emissiveMap: picture, emissiveIntensity: 0.85, roughness: 0.95 }), [0, y, 0.001])
  face.castShadow = false
  const rows = 5
  let drawn = ''
  const lineAt = (index: number, from: number): string => (index >= from ? `${OWN_ADDRESS[0]} ${OWN_ADDRESS[1]}` : ADDRESSES[(((index * 7) % ADDRESSES.length) + ADDRESSES.length) % ADDRESSES.length])
  return {
    object,
    target,
    setCorrupted() {},
    update(time, since) {
      const every = ANOMALY_TIMING.addressEvery
      const latest = Math.floor(time / every)
      const from = since === null ? Infinity : Math.floor((time - since) / every) + 1
      const lines = Array.from({ length: rows }, (_, i) => lineAt(latest - i, from))
      const key = `${latest}/${lines.join('/')}`
      if (key === drawn) return
      drawn = key
      ctx.fillStyle = '#0b1a26'
      ctx.fillRect(0, 0, 896, 560)
      ctx.fillStyle = '#1d4a66'
      ctx.fillRect(0, 0, 896, 78)
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      ctx.fillStyle = '#b4c4c8'
      ctx.font = `800 44px ${JP_FONT}`
      ctx.fillText('宛名の読み取り', 26, 42)
      lines.forEach((line, i) => {
        const row = 126 + i * 94
        if (i === 0) {
          ctx.fillStyle = '#17384c'
          ctx.fillRect(0, row - 46, 896, 92)
        }
        ctx.fillStyle = i === 0 ? '#c4ccc8' : '#8ea4ac'
        ctx.font = `800 62px ${JP_FONT}`
        ctx.fillText(line, 26, row + 3, 844)
      })
      picture.needsUpdate = true
    },
  }
}
