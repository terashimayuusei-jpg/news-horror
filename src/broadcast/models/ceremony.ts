import { CylinderGeometry, DoubleSide, Group, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry, type Texture, TorusGeometry } from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, markDynamic, mergeStatic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom, type Ctx } from '../textures.ts'
import { brush, type PropModel } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
const SERIF = '"Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'

/** 昔の街の写真の題。順に、路面電車の通り・木造の商店街・建ったばかりの市役所・渡し舟の川 */
export const OLD_TOWN = ['路面電車の通り', '新町の商店街', '完成した市役所', '渡し舟のあった川'] as const

const grey = (level: number, alpha = 1): string => `rgba(${Math.round(level * 1.02)}, ${Math.round(level * 0.95)}, ${Math.round(level * 0.82)}, ${alpha})`

/** 褪せた白黒の、昔の街の写真。kind は OLD_TOWN の番号 */
export function createOldTownPhoto(kind: number): Texture {
  return createPicture(768, 540, 470 + kind, (ctx, w, h, random) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.6)
    sky.addColorStop(0, grey(168))
    sky.addColorStop(1, grey(206))
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)
    const ground = h * 0.66
    /** 瓦屋根の木造の家。x は左の端、back が大きいほど遠く、霞む */
    const house = (x: number, base: number, wide: number, tall: number, back: number): void => {
      const tone = 74 + back * 60 + random() * 26
      ctx.fillStyle = grey(tone + 34)
      ctx.fillRect(x, base - tall, wide, tall)
      ctx.fillStyle = grey(tone * 0.7)
      ctx.beginPath()
      ctx.moveTo(x - wide * 0.09, base - tall)
      ctx.lineTo(x + wide * 0.13, base - tall * 1.32)
      ctx.lineTo(x + wide * 0.87, base - tall * 1.32)
      ctx.lineTo(x + wide * 1.09, base - tall)
      ctx.fill()
      ctx.fillStyle = grey(tone * 0.5)
      const panes = Math.max(2, Math.round(wide / 34))
      for (let i = 0; i < panes; i++) {
        ctx.fillRect(x + ((i + 0.16) * wide) / panes, base - tall * 0.86, (wide / panes) * 0.68, tall * 0.24)
        ctx.fillRect(x + ((i + 0.1) * wide) / panes, base - tall * 0.44, (wide / panes) * 0.8, tall * 0.44)
      }
    }
    const pole = (x: number, base: number, tall: number): void => {
      ctx.fillStyle = grey(52)
      ctx.fillRect(x - 3, base - tall, 6, tall)
      for (const y of [0.06, 0.14]) ctx.fillRect(x - 26, base - tall * (1 - y), 52, 4)
    }
    ctx.fillStyle = grey(140)
    ctx.fillRect(0, ground, w, h - ground)
    if (kind === 0) {
      for (let i = 0; i < 9; i++) house(-30 + i * 92, ground - 6, 84, 96 + random() * 40, 0.7)
      // 電車: 丸みのある屋根・並んだ窓・前の灯
      ctx.fillStyle = grey(66)
      ctx.beginPath()
      ctx.roundRect(250, 208, 330, 188, [26, 26, 6, 6])
      ctx.fill()
      ctx.fillStyle = grey(158)
      ctx.fillRect(250, 316, 330, 62)
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = grey(196)
        ctx.fillRect(268 + i * 50, 238, 40, 58)
      }
      ctx.fillStyle = grey(40)
      ctx.fillRect(262, 394, 306, 14)
      for (const x of [306, 356, 476, 526]) {
        ctx.beginPath()
        ctx.arc(x, 404, 17, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.strokeStyle = grey(44)
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(398, 208)
      ctx.lineTo(438, 152)
      ctx.moveTo(0, 150)
      ctx.lineTo(w, 154)
      ctx.stroke()
      ctx.strokeStyle = grey(84)
      for (const y of [414, 428]) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y + 4)
        ctx.stroke()
      }
      pole(160, 412, 320)
      pole(676, 412, 320)
    } else if (kind === 1) {
      // 奥へ続く通りの両側に、店の日よけと看板が並ぶ
      ctx.fillStyle = grey(172)
      ctx.beginPath()
      ctx.moveTo(346, 300)
      ctx.lineTo(422, 300)
      ctx.lineTo(640, h)
      ctx.lineTo(128, h)
      ctx.fill()
      for (const s of [-1, 1]) {
        for (let i = 4; i >= 0; i--) {
          const near = 1 / (1 + i * 0.62)
          const x = 384 + s * (28 + 230 * near)
          const base = 300 + 170 * near
          const [wide, tall] = [176 * near, 250 * near]
          house(s < 0 ? x - wide : x, base, wide, tall, (1 - near) * 0.8)
          ctx.fillStyle = grey(196 - i * 8)
          ctx.fillRect(s < 0 ? x - wide : x, base - tall * 0.56, wide, tall * 0.1)
          ctx.fillStyle = grey(212)
          ctx.fillRect(x - 9 * near + s * 10 * near, base - tall * 1.05, 18 * near, tall * 0.42)
        }
      }
      ctx.strokeStyle = grey(70)
      ctx.lineWidth = 2.5
      for (let i = 0; i < 4; i++) {
        const y = 118 + i * 44
        ctx.beginPath()
        ctx.moveTo(210 + i * 34, y)
        ctx.quadraticCurveTo(384, y + 34, 558 - i * 34, y)
        ctx.stroke()
      }
    } else if (kind === 2) {
      // 3階建ての白い庁舎と、時計の付いた塔
      ctx.fillStyle = grey(204)
      ctx.fillRect(96, 190, 576, 190)
      ctx.fillRect(330, 92, 108, 110)
      ctx.fillStyle = grey(120)
      ctx.fillRect(88, 182, 592, 12)
      ctx.fillRect(322, 84, 124, 12)
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < 14; i++) {
          if (row === 2 && (i === 6 || i === 7)) continue
          ctx.fillStyle = grey(70 + random() * 24)
          ctx.fillRect(112 + i * 40, 206 + row * 58, 24, 38)
        }
      }
      ctx.fillStyle = grey(60)
      ctx.fillRect(350, 316, 70, 64)
      ctx.fillStyle = grey(232)
      ctx.beginPath()
      ctx.arc(384, 138, 27, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = grey(40)
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(384, 118)
      ctx.lineTo(384, 138)
      ctx.lineTo(398, 146)
      ctx.stroke()
      for (let i = 0; i < 26; i++) {
        ctx.fillStyle = grey(74 + random() * 40)
        ctx.beginPath()
        ctx.arc(40 + random() * 690, 384 + random() * 16, 14 + random() * 14, 0, Math.PI * 2)
        ctx.fill()
      }
    } else {
      // 川と、岸の家並み・渡し舟
      for (let i = 0; i < 11; i++) house(-20 + i * 74, 268, 66, 52 + random() * 26, 0.9)
      ctx.fillStyle = grey(128)
      ctx.fillRect(0, 266, w, h - 266)
      for (let i = 0; i < 620; i++) {
        const y = 270 + random() ** 1.5 * 260
        ctx.fillStyle = grey(random() < 0.55 ? 186 : 86, 0.35)
        ctx.fillRect(random() * w, y, (y - 240) * 0.24, 2)
      }
      ctx.fillStyle = grey(44)
      ctx.beginPath()
      ctx.moveTo(236, 372)
      ctx.quadraticCurveTo(390, 440, 566, 360)
      ctx.lineTo(540, 412)
      ctx.quadraticCurveTo(390, 452, 270, 414)
      ctx.fill()
      ctx.lineWidth = 6
      ctx.strokeStyle = grey(56)
      ctx.beginPath()
      ctx.moveTo(500, 220)
      ctx.lineTo(560, 470)
      ctx.stroke()
      ctx.fillStyle = grey(150)
      for (const [x, y] of [[330, 372], [392, 384], [444, 378]] as const) ctx.fillRect(x - 18, y - 24, 36, 34)
    }
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = grey(random() < 0.5 ? 20 : 235, 0.06)
      ctx.fillRect(random() * w, random() * h, 2, 2)
    }
    const fade = ctx.createRadialGradient(w / 2, h / 2, h * 0.4, w / 2, h / 2, h * 0.9)
    fade.addColorStop(0, 'rgba(206, 190, 150, 0)')
    fade.addColorStop(1, 'rgba(206, 190, 150, 0.4)')
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, w, h)
  })
}

const centered = (ctx: Ctx, text: string, x: number, y: number, size: number, tone: string, wide: number, serif = false): void => {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `900 ${size}px ${serif ? SERIF : JP_FONT}`
  ctx.fillStyle = tone
  ctx.fillText(text, x, y, wide)
}

/** 舞台に並ぶ、街の数字の札。先頭が人口で、次は ANM-52 のときの人口。残りは異変と関係のない、ただの数字 */
const FACTS: readonly (readonly [title: string, value: string])[] = [
  ['人口', '41万人'], ['人口', '1人'], ['面積', '182km²'], ['世帯数', '19万'], ['公園', '214か所'], ['小学校', '38校'],
  ['市の木', 'くすのき'], ['市の花', 'さざんか'], ['市の鳥', 'かわせみ'], ['橋', '163本'], ['図書館', '9館'],
]

/** 札の大きさ（m）と、足元から札の中央までの高さ */
const PLATE = { width: 1, height: 0.62, center: 0.44 } as const

/** 札の番号（FACTS）と、立てる所 */
export interface FactSpot {
  fact: number
  at: Vec3
  turn: number
  scale?: number
}

export interface TownFacts {
  /** 人口の札。異変では「1人」になる */
  population: PropModel
  /** ほかの札を、まとめて立てる */
  createCluster(spots: readonly FactSpot[]): Group
}

/** 式典の舞台に並ぶ、街の数字の札。どれも同じ緑の札で、人口もその1枚。正面は +Z、原点は足元の中央。 */
export function createTownFacts(library: SurfaceLibrary): TownFacts {
  const [columns, rows, wide, tall] = [3, 4, 400, 248]
  const face = new MeshStandardNodeMaterial({ roughness: 0.6, map: createPicture(columns * wide, rows * tall, 476, (ctx) => {
    for (const [i, [title, value]] of FACTS.entries()) {
      const [x, y] = [(i % columns) * wide, Math.floor(i / columns) * tall]
      ctx.fillStyle = '#0c4a34'
      ctx.fillRect(x, y, wide, tall)
      ctx.strokeStyle = '#a8965a'
      ctx.lineWidth = 4
      ctx.strokeRect(x + 9, y + 9, wide - 18, tall - 18)
      centered(ctx, title, x + wide / 2, y + 52, 50, '#b4b0a4', wide - 60)
      ctx.fillStyle = '#082c20'
      ctx.fillRect(x + 24, y + 90, wide - 48, 134)
      centered(ctx, value, x + wide / 2, y + 160, 92, '#c8ac3c', wide - 72)
    }
  }) })
  const plate = (fact: number): PlaneGeometry => {
    const geometry = new PlaneGeometry(PLATE.width, PLATE.height)
    const uv = geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ((fact % columns) + uv.getX(i)) / columns, 1 - (Math.floor(fact / columns) + 1 - uv.getY(i)) / rows)
    return geometry
  }
  const wood = library.material('wood', 0x8a6238)
  const frame = (parent: Group): void => {
    addMesh(parent, roundedBox([PLATE.width + 0.06, PLATE.height + 0.06, 0.04], 0.01, 0.8), wood, [0, PLATE.center, 0])
    for (const s of [-1, 1]) addMesh(parent, worldBox(0.035, PLATE.center, 0.3, 0.8), wood, [s * 0.36, (PLATE.center - PLATE.height / 2) / 2, -0.04]).scale.y = (PLATE.center - PLATE.height / 2) / PLATE.center
  }
  const object = markDynamic(new Group())
  const target = new Group()
  const faces = [0, 1].map((fact) => markDynamic(addMesh(target, plate(fact), face, [0, PLATE.center, 0.0215])))
  frame(target)
  mergeStatic(target)
  object.add(target)
  const setCorrupted = (corrupted: boolean): void => {
    faces[0].visible = !corrupted
    faces[1].visible = corrupted
  }
  setCorrupted(false)
  return {
    population: { object, target, setCorrupted },
    createCluster(spots) {
      const cluster = new Group()
      for (const { fact, at, turn, scale = 1 } of spots) {
        const stand = new Group()
        frame(stand)
        addMesh(stand, plate(fact), face, [0, PLATE.center, 0.0215])
        stand.position.set(...at)
        stand.rotation.y = turn
        stand.scale.setScalar(scale)
        cluster.add(stand)
      }
      mergeStatic(cluster)
      return cluster
    },
  }
}

/** 折り目のある金の屏風。原点は床の中央で、正面は +Z。 */
export function createGoldScreen(panels: number): Group {
  const screen = new Group()
  const [wide, tall] = [0.78, 2.1]
  const leaf = createPicture(512, 1024, 477, (ctx, w, h, random) => {
    ctx.fillStyle = '#96742c'
    ctx.fillRect(0, 0, w, h)
    // 四角い金箔の継ぎ目と、わずかな色の違い
    for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) {
      ctx.fillStyle = `rgba(${random() < 0.5 ? '196, 158, 70' : '96, 70, 22'}, ${0.05 + random() * 0.12})`
      ctx.fillRect(x * 128, y * 128, 128, 128)
      ctx.strokeStyle = 'rgba(70, 50, 14, 0.3)'
      ctx.strokeRect(x * 128, y * 128, 128, 128)
    }
  })
  const gold = new MeshStandardNodeMaterial({ map: leaf, roughness: 0.5, metalness: 0.35, side: DoubleSide })
  const rim = brush(0.4)
  for (let i = 0; i < panels; i++) {
    const turn = i % 2 ? -0.42 : 0.42
    const x = (i - (panels - 1) / 2) * wide * Math.cos(turn)
    const fold = new Group()
    addMesh(fold, new PlaneGeometry(wide, tall), gold, [0, tall / 2, 0])
    for (const y of [0.02, tall - 0.02]) rim(fold, worldBox(wide, 0.04, 0.03), 0x2a120e, [0, y, 0])
    for (const s of [-1, 1]) rim(fold, worldBox(0.03, tall, 0.03), 0x2a120e, [s * (wide / 2 - 0.015), tall / 2, 0])
    fold.position.set(x, 0, 0)
    fold.rotation.y = turn
    screen.add(fold)
  }
  return screen
}

/** 演台とマイク・水差し。原点は床の中央で、正面は +Z。 */
export function createLectern(library: SurfaceLibrary): Group {
  const stand = new Group()
  const wood = library.material('wood', 0x7c5030)
  const [matte, steel] = [brush(0.7), brush(0.3, 0.7)]
  addMesh(stand, roundedBox([0.96, 0.05, 0.56], 0.014, 0.9), wood, [0, 1.05, 0], [0.06, 0, 0])
  addMesh(stand, roundedBox([0.82, 1.02, 0.42], 0.014, 0.9, true), wood, [0, 0.52, -0.02])
  addMesh(stand, roundedBox([0.9, 0.07, 0.5], 0.014, 0.9), wood, [0, 0.035, -0.01])
  matte(stand, new CylinderGeometry(0.13, 0.13, 0.012, 40).rotateX(Math.PI / 2), 0xa8893c, [0, 0.64, 0.195])
  matte(stand, new TorusGeometry(0.08, 0.012, 10, 40), 0x5a3a20, [0, 0.64, 0.2])
  for (const s of [-1, 1]) {
    steel(stand, pipe([[s * 0.05, 1.08, 0.12], [s * 0.06, 1.24, 0.12], [s * 0.05, 1.36, 0.02]], 0.006, 18, 8), 0x3c4044)
    matte(stand, new CylinderGeometry(0.014, 0.011, 0.07, 14), 0x15171a, [s * 0.05, 1.385, 0], [-0.7, 0, 0])
  }
  return stand
}

/** 台に活けた、紅白の花と松。原点は床。高さは約1.5m */
export function createStageFlowers(library: SurfaceLibrary, seed: number): Group {
  const set = new Group()
  const random = createRandom(seed)
  const [matte, gloss] = [brush(0.85), brush(0.3)]
  addMesh(set, new CylinderGeometry(0.17, 0.2, 0.62, 24), library.material('wood', 0x5c3a24), [0, 0.31, 0])
  gloss(set, turned([[0, 0], [0.09, 0], [0.15, 0.1], [0.13, 0.24], [0.1, 0.27], [0.09, 0.26], [0, 0.2]], 28), 0x3c4a5c, [0, 0.62, 0])
  for (let i = 0; i < 26; i++) {
    const [a, r] = [i * 2.4, 0.07 + 0.34 * Math.sqrt(random())]
    const head: Vec3 = [Math.cos(a) * r, 1.0 + (0.4 - r) * 0.9 + random() * 0.16, Math.sin(a) * r * 0.8]
    matte(set, pipe([[0, 0.86, 0], [head[0] * 0.5, 0.96, head[2] * 0.5], head], 0.004, 8, 5), 0x4a6234)
    // 花びらを段に重ねた、丸い花
    const tone = [0xb83038, 0xbab4a6, 0xb83038, 0xc09a3c][i % 4]
    for (let ring = 0; ring < 3; ring++) {
      const count = 9 - ring * 2
      for (let k = 0; k < count; k++) {
        const b = (k / count) * Math.PI * 2 + ring
        const spread = 0.042 - ring * 0.012
        matte(set, new SphereGeometry(0.02, 6, 4).scale(1, 0.42, 0.62), tone, [head[0] + Math.cos(b) * spread, head[1] + ring * 0.011, head[2] + Math.sin(b) * spread], [0, -b, 0.4 + ring * 0.3])
      }
    }
  }
  for (let i = 0; i < 70; i++) {
    const a = random() * Math.PI * 2
    const lean = 0.35 + random() * 0.8
    matte(set, new CylinderGeometry(0.001, 0.004, 0.34, 4).translate(0, 0.17, 0), 0x3a5a30, [Math.cos(a) * 0.05, 0.9, Math.sin(a) * 0.05], [Math.sin(a) * lean, 0, -Math.cos(a) * lean])
  }
  return set
}

/** 式典の椅子の列。原点は床、背が +Z。count 脚が X に並ぶ */
export function createChairRow(count: number): Group {
  const row = new Group()
  const [cloth, steel] = [brush(0.9), brush(0.35, 0.6)]
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * 0.56
    cloth(row, roundedBox([0.44, 0.05, 0.42], 0.02), 0x5c2a30, [x, 0.45, 0])
    cloth(row, roundedBox([0.43, 0.34, 0.035], 0.016), 0x5c2a30, [x, 0.74, 0.21], [0.12, 0, 0])
    for (const s of [-1, 1]) {
      steel(row, new CylinderGeometry(0.011, 0.011, 0.92, 6), 0x8a8e90, [x + s * 0.2, 0.46, 0.2], [0.1, 0, 0])
      steel(row, new CylinderGeometry(0.011, 0.011, 0.44, 6), 0x8a8e90, [x + s * 0.2, 0.22, -0.18])
    }
  }
  return row
}

/** 写真の展示の壁。題を添えた昔の写真を、2段に掛ける。幅は約4.4m、正面は +Z。 */
export function createPhotoWall(library: SurfaceLibrary): Group {
  const wall = new Group()
  addMesh(wall, worldBox(6.4, 3, 0.08, 2.4), library.material('interior', 0xa09c92), [0, 1.5, -0.05])
  const photos = OLD_TOWN.map((_, i) => new MeshStandardNodeMaterial({ map: createOldTownPhoto(i), roughness: 0.5 }))
  const labels = createPicture(512, 256, 478, (ctx, w, h) => {
    ctx.fillStyle = '#a8a498'
    ctx.fillRect(0, 0, w, h)
    for (const [i, title] of OLD_TOWN.entries()) centered(ctx, title, w / 2, 34 + i * 64, 42, '#26241f', w - 30)
  })
  const label = new MeshStandardNodeMaterial({ map: labels, roughness: 0.8 })
  const wood = brush(0.6)
  for (let i = 0; i < 10; i++) {
    const [x, y] = [-2.36 + (i % 5) * 1.18, i < 5 ? 2.04 : 1.12]
    const kind = (i * 3 + Math.floor(i / 5)) % 4
    wood(wall, roundedBox([0.94, 0.7, 0.03], 0.008), 0x3a2a1e, [x, y, 0.005])
    wood(wall, worldBox(0.88, 0.64, 0.004), 0xaca698, [x, y, 0.021])
    addMesh(wall, new PlaneGeometry(0.74, 0.52), photos[kind], [x, y, 0.0245])
    const plate = new PlaneGeometry(0.3, 0.0375)
    const uv = plate.getAttribute('uv')
    for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (kind + 1 - uv.getY(k)) / 4)
    addMesh(wall, plate, label, [x, y - 0.405, 0.012])
  }
  return wall
}

/** 舞台の幕と、式典の題を書いた横長の看板。原点は舞台の床の中央。 */
export function createStageBackdrop(library: SurfaceLibrary, width: number): Group {
  const stage = new Group()
  const fold = createRelief(479)
  addMesh(stage, sheet(150, 6, [width, 4.6], 1.2, (u, v) => {
    const x = (u - 0.5) * width
    return [x, v * 4.6, 0.09 * Math.sin(x * 9 + fold(x * 1.4, v) * 1.2)]
  }), library.material('cloth', 0x6c1a20), [0, 0, -0.2])
  const title = createPicture(1536, 200, 480, (ctx, w, h) => {
    ctx.fillStyle = '#b4ae9e'
    ctx.fillRect(0, 0, w, h)
    for (let x = 0; x < w; x += 64) {
      ctx.fillStyle = (x / 64) % 2 ? '#a81c1e' : '#b4ae9e'
      ctx.fillRect(x, 0, 64, 16)
      ctx.fillRect(x, h - 16, 64, 16)
    }
    centered(ctx, '西都市 市制70年 記念式典', w / 2, h * 0.53, 112, '#1c1a18', w - 120, true)
  })
  addMesh(stage, new PlaneGeometry(5.4, 0.7), new MeshStandardNodeMaterial({ map: title, roughness: 0.8 }), [0, 3.35, 0.2])
  addMesh(stage, worldBox(5.5, 0.8, 0.05), library.material('wood', 0x7c5030), [0, 3.35, 0.16])
  return stage
}
