import { CylinderGeometry, Group, type Material, MeshStandardNodeMaterial, PlaneGeometry, type Texture } from 'three/webgpu'
import { roundedBox } from '../../scene/shapes.ts'
import { addMesh, glow, markDynamic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, type Ctx } from '../textures.ts'
import { brush, createRoomPicture, type PropModel } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

const slope = (ctx: Ctx, w: number, h: number, stops: readonly (readonly [number, string])[]): void => {
  const gradient = ctx.createLinearGradient(0, 0, 0, h)
  for (const [at, tone] of stops) gradient.addColorStop(at, tone)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, w, h)
}

/** 売り場のテレビに流れる見本の映像: 紅葉の湖・夕焼けの海・花畑 */
function createDemoPicture(kind: number): Texture {
  return createPicture(640, 360, 380 + kind, (ctx, w, h, random) => {
    if (kind === 0) {
      slope(ctx, w, h, [[0, '#3f78b4'], [0.45, '#a8c4d4'], [0.55, '#4a7a9c'], [1, '#1c4460']])
      for (const flip of [1, -1]) {
        ctx.save()
        ctx.translate(0, h * 0.55)
        ctx.scale(1, flip)
        ctx.globalAlpha = flip > 0 ? 0.45 : 1
        for (let i = 0; i < 1100; i++) {
          const x = random() * w
          const tall = 20 + 62 * Math.abs(Math.sin(x * 0.011 + 1)) + random() * 20
          ctx.fillStyle = ['#a83a18', '#c8761c', '#8a2414', '#b89428', '#4a5a24'][Math.floor(random() * 5)]
          ctx.beginPath()
          ctx.ellipse(x, random() * tall, 4 + random() * 6, 3 + random() * 5, 0, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }
    } else if (kind === 1) {
      slope(ctx, w, h, [[0, '#243a78'], [0.35, '#b0604c'], [0.55, '#e0a050'], [0.56, '#5a4458'], [1, '#141c3c']])
      ctx.fillStyle = '#e8c890'
      ctx.beginPath()
      ctx.arc(w * 0.62, h * 0.5, 30, 0, Math.PI * 2)
      ctx.fill()
      for (let i = 0; i < 170; i++) {
        const y = h * (0.57 + random() ** 1.4 * 0.43)
        ctx.fillStyle = `rgba(236, 184, 116, ${0.5 * random()})`
        ctx.fillRect(w * 0.62 + (random() - 0.5) * (y - h * 0.5) * 2.2, y, 12 + random() * 40, 2)
      }
    } else {
      slope(ctx, w, h, [[0, '#3c7cc0'], [0.4, '#a4c8dc'], [0.41, '#5c7a3c'], [1, '#2c4a1c']])
      for (let i = 0; i < 3200; i++) {
        const near = random() ** 0.6
        ctx.fillStyle = ['#c8a020', '#c0587c', '#b8b4a8', '#a83028'][Math.floor(random() * 4)]
        ctx.beginPath()
        ctx.arc(random() * w, h * (0.42 + near * 0.58), 0.8 + near ** 2 * 5, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  })
}

/** 画面に、普段の絵か、テレビを観ている誰かの部屋（ANM-43）を映す。 */
function createScreens(parent: Group, target: Group): { add(size: readonly [number, number], at: Vec3, normal: Material): void; setCorrupted(corrupted: boolean): void } {
  const room = glow(0xffffff, 1.15, createRoomPicture())
  room.color.set(0x181818)
  const pairs: { set(corrupted: boolean): void }[] = []
  parent.add(target)
  return {
    add(size, at, normal) {
      const faces = [normal, room].map((material) => markDynamic(addMesh(target, new PlaneGeometry(...size), material, at)))
      const set = (corrupted: boolean): void => {
        faces[0].visible = !corrupted
        faces[1].visible = corrupted
      }
      set(false)
      pairs.push({ set })
    },
    setCorrupted(corrupted) {
      for (const pair of pairs) pair.set(corrupted)
    },
  }
}

/** 家電量販店の、テレビの並んだ売り場。正面は +Z、原点は壁ぎわの床。幅は約6m */
export function createTvCorner(library: SurfaceLibrary): PropModel {
  const object = new Group()
  const target = new Group()
  const screens = createScreens(object, target)
  const [matte, gloss, steel] = [brush(0.8), brush(0.3), brush(0.35, 0.6)]
  addMesh(object, worldBox(7, 3.2, 0.1, 2.4), library.material('interior', 0x9c9ea4), [0, 1.6, -0.05])
  matte(object, worldBox(7, 0.36, 0.06), 0x8c1a1c, [0, 2.86, 0.04])
  const sign = createPicture(1400, 90, 384, (ctx, w, h) => {
    ctx.fillStyle = '#8c1a1c'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#c8c2b0'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 66px ${JP_FONT}`
    for (const x of [0.17, 0.5, 0.83]) ctx.fillText('冬のボーナス大商談会', w * x, h * 0.54, w * 0.31)
  })
  addMesh(object, new PlaneGeometry(6.6, 0.34), new MeshStandardNodeMaterial({ map: sign, roughness: 0.7 }), [0, 2.86, 0.075])
  addMesh(object, roundedBox([6.6, 0.46, 0.62], 0.02, 1), library.material('paintedMetal', 0x5c6064), [0, 0.23, 0.36])
  gloss(object, worldBox(6.64, 0.016, 0.66), 0x1c1e22, [0, 0.468, 0.36])
  const demos = [0, 1, 2].map((kind) => {
    const picture = glow(0xffffff, 1.0, createDemoPicture(kind))
    picture.color.set(0x181818)
    return picture
  })
  const prices = ['98,000', '128,000', '74,800', '158,000', '89,800', '112,000', '64,800']
  const cards = createPicture(256, 128 * prices.length, 385, (ctx, w) => {
    for (const [i, price] of prices.entries()) {
      ctx.fillStyle = i % 2 ? '#b8a02c' : '#bdb7a6'
      ctx.fillRect(0, i * 128, w, 128)
      ctx.fillStyle = '#a01818'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `900 62px ${JP_FONT}`
      ctx.fillText(price, w / 2, i * 128 + 52, w * 0.92)
      ctx.font = `700 30px ${JP_FONT}`
      ctx.fillText('円（税込）', w / 2, i * 128 + 102)
    }
  })
  const card = new MeshStandardNodeMaterial({ map: cards, roughness: 0.7 })
  // 誰かの部屋に替わるのは、下の段の中央の1台だけ（すべて替えると、画面のどこを押しても正解になる）
  const watched = 1
  const addSet = (i: number, w: number, [x, y, z]: Vec3, standing: boolean): void => {
    const h = (w * 9) / 16
    gloss(object, roundedBox([w + 0.024, h + 0.034, 0.05], 0.008), 0x101214, [x, y - 0.004, z])
    if (i === watched) screens.add([w, h], [x, y, z + 0.0262], demos[i % 3])
    else addMesh(object, new PlaneGeometry(w, h), demos[i % 3], [x, y, z + 0.0262]).castShadow = false
    if (standing) {
      steel(object, roundedBox([w * 0.42, 0.012, 0.24], 0.005), 0x3a3e42, [x, 0.482, z])
      steel(object, worldBox(0.08, y - h / 2 - 0.47, 0.03), 0x3a3e42, [x, (y - h / 2 + 0.47) / 2, z - 0.01])
    }
    const face = new PlaneGeometry(0.24, 0.12)
    const uv = face.getAttribute('uv')
    for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / prices.length)
    addMesh(object, face, card, [x + w * 0.34, y - h / 2 - 0.085, z + (standing ? 0.16 : 0.03)])
  }
  for (const [i, x] of [-2.05, -0.35, 1.35].entries()) addSet(i, 1.45, [x, 1.0, 0.34], true)
  for (const [i, x] of [-2.35, -1.1, 0.15, 1.4].entries()) addSet(i + 3, 1.1, [x, 2.05, 0.06], false)
  return { object, target, setCorrupted: screens.setCorrupted }
}

/** 調査会社の壁の画面。普段は調査のグラフを映す。正面は +Z、原点は画面の中央 */
export function createSurveyScreen(library: SurfaceLibrary): PropModel {
  const object = new Group()
  const target = new Group()
  const screens = createScreens(object, target)
  const chart = createPicture(1024, 576, 386, (ctx, w, h) => {
    ctx.fillStyle = '#0e1a30'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#c4ccd6'
    ctx.textBaseline = 'middle'
    ctx.font = `900 58px ${JP_FONT}`
    ctx.fillText('冬の賞与　企業500社の回答', 48, 74)
    for (const [i, [label, share, tone]] of ([['前年と変わらない', 6, '#4a86c4'], ['増やす', 2, '#c08a2c'], ['減らす', 1, '#a84a3c'], ['決まっていない', 1, '#6c7684']] as const).entries()) {
      const y = 176 + i * 104
      ctx.fillStyle = '#aeb8c4'
      ctx.font = `700 36px ${JP_FONT}`
      ctx.fillText(label, 48, y, 280)
      ctx.fillStyle = '#1a2a48'
      ctx.fillRect(344, y - 30, 560, 60)
      ctx.fillStyle = tone
      ctx.fillRect(344, y - 30, 80 * share, 60)
      ctx.fillStyle = '#c4ccd6'
      ctx.font = `900 44px ${JP_FONT}`
      ctx.fillText(`${share}割`, 920, y)
    }
  })
  const picture = glow(0xffffff, 0.95, chart)
  picture.color.set(0x181818)
  addMesh(object, roundedBox([1.98, 1.13, 0.06], 0.012), library.material('paintedMetal', 0x17191c, 0.3), [0, 0, -0.035])
  screens.add([1.92, 1.08], [0, 0, 0], picture)
  brush(0.4, 0.5)(object, new CylinderGeometry(0.004, 0.004, 0.5, 6), 0x202224, [0.7, -0.8, -0.05])
  return { object, target, setCorrupted: screens.setCorrupted }
}
