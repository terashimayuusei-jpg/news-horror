import { CylinderGeometry, Group, type Material, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry, SRGBColorSpace, CanvasTexture, TorusGeometry } from 'three/webgpu'
import { pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, markDynamic, mergeStatic, type SurfaceLibrary, worldBox } from '../kit.ts'
import { createCatPhoto } from '../petPhoto.ts'
import { createPicture } from '../textures.ts'
import { brush } from './props.ts'
import { createOutdoorUnit } from './street.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 猫が出ていった窓の位置（m）。原点は庭の中央、壁は Z = wall */
export const CAT_HOME = { wall: -2.4, window: { x: 1.05, width: 1.7, sill: 0.42, height: 1.75 } } as const

/** 飼い猫の器。水と、小魚の形の餌。原点は底の中央 */
export function createCatBowls(): Group {
  const bowls = new Group()
  const [gloss, matte] = [brush(0.3), brush(0.85)]
  for (const [i, [x, tone]] of ([[-0.13, 0x7c98a4], [0.13, 0xa87870]] as const).entries()) {
    gloss(bowls, turned([[0, 0.006], [0.085, 0.004], [0.096, 0.012], [0.082, 0.058], [0.076, 0.058], [0.07, 0.022], [0, 0.018]], 36), tone, [x, 0, 0])
    if (i === 0) addMesh(bowls, new CylinderGeometry(0.076, 0.076, 0.002, 32), new MeshStandardNodeMaterial({ color: 0x2c3a40, roughness: 0.08 }), [x, 0.045, 0])
    else for (let k = 0; k < 70; k++) {
      const [a, r] = [k * 2.4, Math.sqrt(k / 70) * 0.062]
      matte(bowls, new SphereGeometry(0.0095, 7, 5).scale(1.2, 0.55, 0.8), [0x7a4c28, 0x8c5a30, 0x6a3e20][k % 3], [x + Math.cos(a) * r, 0.036 + (1 - r / 0.062) * 0.018, Math.sin(a) * r], [0, k, 0])
    }
  }
  return bowls
}

export interface CatHome {
  object: Group
  /** 開いた窓のカーテンを、風で揺らす */
  update(time: number): void
}

/** 集合住宅の1階。掃き出し窓が片側だけ開いていて、カーテンが揺れる。 */
export function createCatHome(library: SurfaceLibrary): CatHome {
  const object = markDynamic(new Group())
  const set = new Group()
  const { wall, window: pane } = CAT_HOME
  const plaster = library.material('plaster', 0xb0a894)
  const [left, right, top] = [pane.x - pane.width / 2, pane.x + pane.width / 2, pane.sill + pane.height]
  // 窓の周りを空けた外壁
  for (const [from, to] of [[-9, left], [right, 9]] as const) addMesh(set, worldBox(to - from, 6, 0.2, 2.4), plaster, [(from + to) / 2, 3, wall - 0.1])
  addMesh(set, worldBox(pane.width, pane.sill, 0.2, 2.4), plaster, [pane.x, pane.sill / 2, wall - 0.1])
  addMesh(set, worldBox(pane.width, 6 - top, 0.2, 2.4), plaster, [pane.x, (6 + top) / 2, wall - 0.1])
  // 2階の床の帯と、張り出したベランダ
  addMesh(set, worldBox(18, 0.22, 0.9, 2), library.material('concrete', 0x9a968c), [0, 2.92, wall + 0.42])
  for (let i = 0; i < 62; i++) addMesh(set, worldBox(0.02, 0.95, 0.02), library.material('paintedMetal', 0x6a7074, 0.4), [-8.9 + i * 0.29, 3.5, wall + 0.84])
  addMesh(set, worldBox(18, 0.05, 0.05), library.material('paintedMetal', 0x6a7074, 0.4), [0, 3.98, wall + 0.84])
  // アルミの窓枠・閉じた側のガラス・奥の暗い部屋
  const alu = library.material('paintedMetal', 0x8e9496, 0.5)
  for (const [x, y, w, h] of [[pane.x, top, pane.width + 0.1, 0.07], [pane.x, pane.sill, pane.width + 0.1, 0.07], [left, pane.sill + pane.height / 2, 0.07, pane.height], [right, pane.sill + pane.height / 2, 0.07, pane.height]] as const) addMesh(set, worldBox(w, h, 0.16), alu, [x, y, wall])
  addMesh(set, worldBox(pane.width + 0.5, 0.05, 0.24), alu, [pane.x, pane.sill - 0.05, wall + 0.08])
  const glass = new MeshStandardNodeMaterial({ color: 0x20292e, roughness: 0.09, metalness: 0.2 })
  const sash = (x: number, z: number): void => {
    const w = pane.width / 2
    addMesh(set, new PlaneGeometry(w - 0.06, pane.height - 0.1), glass, [x, pane.sill + pane.height / 2, z])
    for (const s of [-1, 1]) addMesh(set, worldBox(0.045, pane.height - 0.06, 0.035), alu, [x + s * (w / 2 - 0.02), pane.sill + pane.height / 2, z])
    for (const s of [-1, 1]) addMesh(set, worldBox(w, 0.05, 0.035), alu, [x, pane.sill + pane.height / 2 + s * (pane.height / 2 - 0.05), z])
  }
  // 左の戸を右へ寄せ、左の半分を開けてある
  sash(pane.x + pane.width / 4, wall + 0.03)
  sash(pane.x + pane.width / 4 - 0.1, wall - 0.03)
  addMesh(set, worldBox(3.4, 2.6, 0.05, 2), library.material('interior', 0x6a5c4a), [pane.x, 1.4, wall - 2.2])
  addMesh(set, worldBox(3.4, 0.05, 2.2, 1), library.material('wood', 0x8a6844), [pane.x, pane.sill - 0.02, wall - 1.2])
  // 踏み石・室外機・雨どい・物干し・鉢
  const stone = library.material('granite', 0x8e8a80)
  addMesh(set, roundedBox([0.95, 0.24, 0.42], 0.05, 1), stone, [pane.x - 0.3, 0.1, wall + 0.42])
  const unit = createOutdoorUnit(library, true)
  unit.position.set(-0.75, 0.32, wall + 0.26)
  set.add(unit)
  const resin = brush(0.55)
  resin(set, pipe([[-1.55, 0, wall + 0.06], [-1.55, 5.6, wall + 0.06]], 0.04, 2, 14), 0x8a8474)
  for (const y of [0.6, 2, 3.4]) resin(set, new TorusGeometry(0.043, 0.008, 6, 20).rotateX(Math.PI / 2), 0x5c584e, [-1.55, y, wall + 0.06])
  resin(set, pipe([[-0.98, 0.38, wall + 0.3], [-1.12, 0.5, wall + 0.08], [-1.12, 2.3, wall + 0.05]], 0.026, 24, 10), 0xaaa594)
  for (const [x, z, r, tone] of [[2.25, wall + 0.42, 0.15, 0x8a4a30], [2.62, wall + 0.5, 0.12, 0x6a7468], [2.36, wall + 0.85, 0.1, 0x9a5638]] as const) {
    resin(set, turned([[0, 0], [r * 0.7, 0], [r, r * 1.5], [r * 1.08, r * 1.5], [r * 1.08, r * 1.7], [r * 0.95, r * 1.7], [r * 0.9, r * 1.45], [0, r * 1.45]], 28), tone, [x, 0, z])
    for (let i = 0; i < 16; i++) {
      const [a, lean] = [i * 2.4, 0.25 + (i % 5) * 0.14]
      resin(set, sheet(2, 8, [1, 1], 1, (u, v) => [(u - 0.5) * 0.035 * Math.sin(Math.PI * Math.min(v + 0.12, 1)) , v * 0.34 * Math.cos(lean * v), v * 0.34 * Math.sin(lean * v)]), i % 3 ? 0x4c6a3a : 0x5e7c44, [x, r * 1.5, z], [0, a, 0])
    }
  }
  const bowls = createCatBowls()
  bowls.position.set(pane.x - 0.28, 0.222, wall + 0.46)
  set.add(bowls)
  mergeStatic(set)
  object.add(set)

  // レースと、厚手のカーテン。開いた側だけが、風をはらむ
  const lace = new MeshStandardNodeMaterial({ color: 0xb4b2a8, roughness: 0.9, transparent: true, opacity: 0.82, side: 2 })
  const cloth: Material = library.material('cloth', 0x8a7a5c)
  const flutter = [[left + 0.24, 0.5, lace, 0.05, 0.16], [left + 0.02, 0.2, cloth, -0.08, 0.06]].map(([x, w, material, z, swing], k) => {
    const [at, wide, deep, reach] = [x as number, w as number, z as number, swing as number]
    const drape = sheet(44, 18, [1, 1], 1, (u, v) => {
      const fall = 1 - v
      return [(u - 0.5) * wide, (v - 1) * (pane.height - 0.1), 0.022 * Math.sin(u * wide * 70 + k) * (0.5 + fall * 0.5) + reach * fall ** 2]
    })
    const curtain = markDynamic(new Group())
    addMesh(curtain, drape, material as Material).castShadow = false
    curtain.position.set(at, top - 0.05, wall + deep - 0.06)
    object.add(curtain)
    return { curtain, reach }
  })
  return {
    object,
    update(time) {
      for (const [i, { curtain, reach }] of flutter.entries()) {
        curtain.rotation.x = -reach * (0.9 + 0.6 * Math.sin(time * 0.9 + i) + 0.3 * Math.sin(time * 2.3 + i))
        curtain.rotation.y = 0.05 * Math.sin(time * 1.3 + i * 2)
      }
    },
  }
}

/** 「さがしています」の貼り紙がある、集合住宅の掲示板。正面は +Z、原点は足元。 */
export function createCatBoard(library: SurfaceLibrary): Group {
  const board = new Group()
  const metal = library.material('paintedMetal', 0x5b5148, 0.4)
  for (const x of [-0.78, 0.78]) addMesh(board, new CylinderGeometry(0.035, 0.035, 2.05, 16), metal, [x, 1.02, 0])
  addMesh(board, roundedBox([1.62, 1.08, 0.07], 0.012), metal, [0, 1.38, 0])
  addMesh(board, worldBox(1.5, 0.96, 0.01, 0.5), library.material('cloth', 0x5a7060), [0, 1.38, 0.036])
  addMesh(board, roundedBox([1.86, 0.05, 0.34], 0.015), metal, [0, 1.99, 0.05])
  const page = (width: number, height: number, map: Parameters<typeof material>[0], x: number, y: number, turn: number): void => {
    addMesh(board, new PlaneGeometry(width, height), material(map), [x, y, 0.044], [0, 0, turn])
  }
  const material = (map: CanvasTexture | ReturnType<typeof createPicture>): MeshStandardNodeMaterial => new MeshStandardNodeMaterial({ map, roughness: 0.8 })
  // 猫の写真が入るので、送った後も消えない Canvas に、自分で描く
  const canvas = document.createElement('canvas')
  canvas.width = 560
  canvas.height = 792
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('貼り紙の Canvas を初期化できませんでした')
  ctx.fillStyle = '#b8b2a2'
  ctx.fillRect(0, 0, 560, 792)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#9a1c18'
  ctx.font = `900 78px ${JP_FONT}`
  ctx.fillText('さがしています', 280, 74, 510)
  ctx.drawImage(createCatPhoto(), 40, 134, 480, 360)
  ctx.fillStyle = '#1e1e1c'
  ctx.font = `900 66px ${JP_FONT}`
  ctx.fillText('ミケ（メス 3歳）', 280, 552, 500)
  ctx.font = `700 40px ${JP_FONT}`
  for (const [i, line] of ['三毛猫・赤い首輪に鈴', '人に慣れています', '見かけた方は 市の窓口へ'].entries()) ctx.fillText(line, 280, 630 + i * 54, 500)
  const poster = new CanvasTexture(canvas)
  poster.colorSpace = SRGBColorSpace
  poster.anisotropy = 8
  page(0.6, 0.85, poster, -0.02, 1.38, 0.012)
  for (const [i, [title, lines, x, y, w, h, tone]] of ([['清掃のお知らせ', 4, -0.53, 1.5, 0.32, 0.44, '#a8b0ac'], ['自転車置き場', 3, 0.52, 1.6, 0.34, 0.32, '#b4aa8c'], ['ごみの出し方', 5, 0.52, 1.2, 0.34, 0.42, '#b2aea4']] as const).entries()) {
    page(w, h, createPicture(320, Math.round((320 * h) / w), 430 + i, (paint, pw, ph) => {
      paint.fillStyle = tone
      paint.fillRect(0, 0, pw, ph)
      paint.fillStyle = '#26302e'
      paint.textAlign = 'center'
      paint.textBaseline = 'middle'
      paint.font = `900 40px ${JP_FONT}`
      paint.fillText(title, pw / 2, 46, pw - 30)
      paint.fillStyle = 'rgba(38, 48, 46, 0.55)'
      for (let k = 0; k < lines * 2; k++) paint.fillRect(28, 92 + k * 30, pw - 56 - (k % 3) * 34, 9)
    }), x, y, (i - 1) * 0.02)
  }
  const pin = brush(0.35)
  for (const [x, y] of [[-0.29, 1.78], [0.25, 1.79], [-0.29, 0.98], [0.25, 0.99], [-0.53, 1.7], [0.52, 1.74], [0.52, 1.39]] as const) pin(board, new SphereGeometry(0.011, 10, 8), 0xa03028, [x, y, 0.05])
  return board
}
