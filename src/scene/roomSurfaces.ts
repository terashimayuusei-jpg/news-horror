import { type ColorRepresentation, Color, DoubleSide, MeshLambertMaterial, MeshStandardMaterial, NoColorSpace, type Texture } from 'three/webgpu'
import { createPicture, createSurface, type Ctx, type Random, type Surface } from '../broadcast/textures.ts'
import { oakGrain } from '../broadcast/photoSurfaces.ts'
import { bake } from '../core/profiler.ts'

/** 模様1枚分の長さ（m） */
export const TILE = {
  /** 壁紙の1巾 */
  wall: 0.92,
  floor: 1.2,
  wood: 0.9,
  cloth: 0.16,
  enamel: 0.8,
} as const

/** 布の絵の平均の明るさ。掛ける色をこれで割り、指定した色に見せる */
const CLOTH_LEVEL = 0.8

const FONT = '"Noto Sans JP", "Yu Gothic UI", Meiryo, sans-serif'

const fill = (ctx: Ctx, size: number, style: string | CanvasGradient): void => {
  ctx.fillStyle = style
  ctx.fillRect(0, 0, size, size)
}

const PLANKS = 8

/** 床板の継ぎ目。段ごとに2か所（0〜1） */
const plankJoints = (row: number): readonly [number, number] => {
  const first = (row * 0.37 + 0.08) % 0.5
  return [first, first + 0.5]
}

/** 織物調のビニール壁紙。壁・天井と、壊れる壁・壁の幻覚で共有する。 */
const createWallpaper = (): Surface => {
  const threads = (ctx: Ctx, size: number, random: Random, alpha: number): void => {
    for (let i = 0; i < 15000; i++) {
      const v = random() < 0.5 ? 20 : 235
      ctx.fillStyle = `rgba(${v}, ${v}, ${v}, ${alpha * random()})`
      const [x, y, length] = [random() * size, random() * size, 5 + random() * 17]
      if (random() < 0.5) ctx.fillRect(x, y, length, 2)
      else ctx.fillRect(x, y, 2, length)
    }
  }
  return createSurface({
    seed: 61,
    color(ctx, size, random) {
      fill(ctx, size, '#78736b')
      threads(ctx, size, random, 0.13)
      // 巾の継ぎ目は、わずかに黒ずむ
      ctx.fillStyle = 'rgba(38, 33, 27, 0.35)'
      ctx.fillRect(0, 0, 1.5, size)
    },
    height(ctx, size, random) {
      threads(ctx, size, random, 0.5)
      ctx.fillStyle = 'rgba(30, 30, 30, 0.8)'
      ctx.fillRect(0, 0, 2, size)
    },
    mottling: 0.07,
    grain: 0.05,
    bump: 0.1,
    normalStrength: 1.25,
    roughness: 0.95,
  })
}

/** 木目の筋。length は筋の長さ、y0〜y1 の間に引く */
function strokeGrain(ctx: Ctx, random: Random, count: number, size: number, y0: number, y1: number, tone: (dark: boolean) => string): void {
  for (let i = 0; i < count; i++) {
    const y = y0 + random() * (y1 - y0)
    const bend = (random() - 0.5) * (y1 - y0) * 0.12
    ctx.strokeStyle = tone(random() < 0.62)
    ctx.lineWidth = 0.5 + random() ** 3 * 3
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.bezierCurveTo(size * 0.33, y + bend, size * 0.66, y - bend, size, y)
    ctx.stroke()
  }
}

/** 床板を1枚ずつ、木目の写真の別の所から切り出して並べる。levels は、板ごとの明るさの差を付けるか */
function layPlanks(ctx: Ctx, size: number, grain: HTMLCanvasElement, levels: boolean): void {
  const h = size / PLANKS
  const tall = grain.height / PLANKS
  for (let row = 0; row < PLANKS; row++) {
    const [a, b] = plankJoints(row)
    for (const [x, w] of [[a, b - a], [b, 1 - b], [0, a]] as const) {
      // 端で切れる板は、反対の端の続きなので、同じ所から切り出す
      const pick = (row * 31 + (x === a ? 0 : 17)) % 11
      ctx.drawImage(grain, x * grain.width, (pick / 10) * (grain.height - tall), w * grain.width, tall, x * size, row * h, w * size, h)
      if (!levels) continue
      ctx.fillStyle = `rgba(0, 0, 0, ${0.26 - pick * 0.026})`
      ctx.fillRect(x * size, row * h, w * size, h)
    }
  }
}

const createFloorboard = (): Surface => {
  const [grain, relief] = [oakGrain('#5a4230'), oakGrain('#808080')]
  return createSurface({
    seed: 62,
    color(ctx, size, random) {
      const h = size / PLANKS
      if (grain) layPlanks(ctx, size, grain, true)
      for (let row = 0; row < PLANKS; row++) {
        const [a, b] = plankJoints(row)
        if (!grain) {
          ctx.save()
          ctx.beginPath()
          ctx.rect(0, row * h, size, h)
          ctx.clip()
          for (const [x, w] of [[a, b - a], [b, 1 - b], [0, a]] as const) {
            // 端で切れる板は、反対の端の続きなので同じ色にする
            const v = 0.86 + ((row * 31 + (x === a ? 0 : 17)) % 11) * 0.028
            ctx.fillStyle = `rgb(${80 * v}, ${57 * v}, ${40 * v})`
            ctx.fillRect(x * size, row * h, w * size, h)
          }
          strokeGrain(ctx, random, 70, size, row * h, (row + 1) * h, (dark) => (dark ? `rgba(34, 20, 11, ${random() * 0.42})` : `rgba(132, 98, 68, ${random() * 0.25})`))
          ctx.restore()
        }
        ctx.fillStyle = 'rgba(14, 8, 5, 0.85)'
        ctx.fillRect(0, row * h, size, 2)
        for (const x of [a, b]) ctx.fillRect(x * size, row * h, 1.5, h)
      }
      // 歩いた所に付く、細かい擦り傷
      for (let i = 0; i < 130; i++) {
        ctx.strokeStyle = `rgba(150, 122, 96, ${random() * 0.16})`
        ctx.lineWidth = 0.6 + random() * 0.8
        const [x, y] = [random() * size, random() * size]
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + (random() - 0.5) * 130, y + (random() - 0.5) * 60)
        ctx.stroke()
      }
    },
    height(ctx, size, random) {
      if (relief) layPlanks(ctx, size, relief, false)
      else strokeGrain(ctx, random, 420, size, 0, size, (dark) => (dark ? `rgba(70, 70, 70, ${random() * 0.3})` : `rgba(190, 190, 190, ${random() * 0.2})`))
      const h = size / PLANKS
      ctx.fillStyle = '#181818'
      for (let row = 0; row < PLANKS; row++) {
        ctx.fillRect(0, row * h, size, 3)
        for (const x of plankJoints(row)) ctx.fillRect(x * size, row * h, 2, h)
      }
    },
    mottling: 0.12,
    grain: 0.08,
    bump: 0.03,
    normalStrength: 1.6,
    roughness: 0.52,
    roughnessVariation: 0.22,
  })
}

/** 焦げ茶の木目の化粧板。テレビ台・ベッド・ローテーブル */
const createWalnut = (): Surface => {
  const [grain, relief] = [oakGrain('#3b281a'), oakGrain('#808080')]
  return createSurface({
    seed: 63,
    color(ctx, size, random) {
      if (grain) {
        ctx.drawImage(grain, 0, 0, size, size)
        return
      }
      fill(ctx, size, '#3f2a1b')
      strokeGrain(ctx, random, 380, size, 0, size, (dark) => (dark ? `rgba(16, 9, 5, ${random() * 0.5})` : `rgba(112, 78, 50, ${random() * 0.28})`))
      // 板目の山形
      for (let i = 0; i < 5; i++) {
        const [x, y, tall] = [random() * size, size * (0.1 + i * 0.2), size * (0.03 + random() * 0.03)]
        for (let k = 1; k < 8; k++) {
          ctx.strokeStyle = `rgba(20, 11, 6, ${0.34 - k * 0.035})`
          ctx.lineWidth = 1 + random() * 1.4
          ctx.beginPath()
          ctx.ellipse(x, y, size * 0.05 * k * 1.5, (tall * k) / 7, 0, 0, Math.PI * 2)
          ctx.stroke()
        }
      }
    },
    height(ctx, size, random) {
      if (relief) ctx.drawImage(relief, 0, 0, size, size)
      else strokeGrain(ctx, random, 380, size, 0, size, (dark) => (dark ? `rgba(40, 40, 40, ${random() * 0.4})` : `rgba(200, 200, 200, ${random() * 0.25})`))
    },
    mottling: 0.16,
    grain: 0.08,
    bump: 0.02,
    normalStrength: 1.3,
    roughness: 0.46,
    roughnessVariation: 0.14,
  })
}

/** 平織りの布。寝具・カーテン・鞄で、色を掛けて使う。 */
const createCloth = (): Surface => {
  const count = 64
  const weave = (ctx: Ctx, size: number, low: string, high: string): void => {
    fill(ctx, size, low)
    const cell = size / count
    ctx.fillStyle = high
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        const over = (row + col) % 2 === 0
        const [x, y] = [col * cell, row * cell]
        if (over) ctx.fillRect(x - 1, y + 1.5, cell + 2, cell - 3)
        else ctx.fillRect(x + 1.5, y - 1, cell - 3, cell + 2)
      }
    }
  }
  return createSurface({
    seed: 64,
    size: 512,
    color: (ctx, size) => weave(ctx, size, '#bcbcbc', '#eeeeee'),
    height: (ctx, size) => weave(ctx, size, '#5a5a5a', '#a8a8a8'),
    mottling: 0.06,
    grain: 0.1,
    bump: 0.1,
    normalStrength: 1.2,
    roughness: 0.97,
    roughnessVariation: 0.04,
  })
}

/** 焼き付け塗装の鋼板。玄関ドアと、塗装した金物 */
const createEnamel = (): Surface =>
  createSurface({
    seed: 65,
    size: 512,
    color(ctx, size, random) {
      fill(ctx, size, '#e4e4e2')
      for (let i = 0; i < 46; i++) {
        ctx.strokeStyle = `rgba(50, 50, 48, ${random() * 0.22})`
        ctx.lineWidth = 0.5 + random() * 0.7
        const [x, y] = [random() * size, random() * size]
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + (random() - 0.5) * 60, y + (random() - 0.5) * 60)
        ctx.stroke()
      }
    },
    mottling: 0.06,
    grain: 0.03,
    bump: 0.35,
    normalStrength: 1.1,
    roughness: 0.5,
    roughnessVariation: 0.18,
  })

export interface RoomSurfaces {
  /** 壁紙の絵。壊れる壁（wallBreak.ts）と壁の幻覚（hallucination.ts）でも使う */
  wallpaper: Texture
  /** 窓の外の街並みの絵（createTownPicture） */
  town: Texture
  /** 壁紙・布・つやの鈍い樹脂は、つやの計算を省いた材質にする。画面の大半を占め、部屋の描画の重さをほぼ決めるため */
  wall: MeshLambertMaterial
  floor: MeshStandardMaterial
  wood: MeshStandardMaterial
  /** 巾木・窓枠・スイッチなどの、つやの鈍い樹脂とアルミ */
  trim: MeshLambertMaterial
  sash: MeshStandardMaterial
  metal: MeshStandardMaterial
  /** 黒い樹脂 */
  plastic: MeshLambertMaterial
  /** 布。thick は、薄い面を裏からも見せるか */
  cloth(color: ColorRepresentation, thin?: boolean): MeshLambertMaterial
  enamel(color: ColorRepresentation, metalness?: number): MeshStandardMaterial
}

export function createRoomSurfaces(): RoomSurfaces {
  const wallpaper = createWallpaper()
  const [cloth, enamel] = [createCloth(), createEnamel()]
  // 壁紙と布は粗さのムラが見えないため、その絵は使わない
  for (const { roughnessMap } of [wallpaper, cloth]) roughnessMap.dispose()
  return {
    wallpaper: wallpaper.map,
    town: bake('窓の外の街並み', createTownPicture),
    wall: new MeshLambertMaterial({ map: wallpaper.map, normalMap: wallpaper.normalMap }),
    floor: new MeshStandardMaterial({ ...createFloorboard() }),
    wood: new MeshStandardMaterial({ ...createWalnut() }),
    trim: new MeshLambertMaterial({ color: 0x8d877c }),
    sash: new MeshStandardMaterial({ color: 0x8f959b, roughness: 0.38, metalness: 0.75 }),
    metal: new MeshStandardMaterial({ color: 0xa8adb3, roughness: 0.3, metalness: 0.9 }),
    plastic: new MeshLambertMaterial({ color: 0x0e0e10 }),
    cloth: (color, thin = false) =>
      new MeshLambertMaterial({ map: cloth.map, normalMap: cloth.normalMap, color: new Color(color).multiplyScalar(1 / CLOTH_LEVEL), ...(thin && { side: DoubleSide }) }),
    enamel: (color, metalness = 0.25) => new MeshStandardMaterial({ ...enamel, color, metalness }),
  }
}

/**
 * 窓の外の街並み。色ではなく、描き分けの元になる値を焼く。
 * R: 建物の面の明るさ（空は 1）、G: 窓明かりの強さ、B: 部屋の番号（小さい順に灯る。窓以外は 1）
 */
function createTownPicture(): Texture {
  const picture = createPicture(512, 840, 66, (ctx, w, h, random) => {
    const y = (v: number): number => (1 - v) * h
    const face = (value: number): string => `rgb(${value}, 0, 255)`
    const block = (left: number, right: number, bottom: number, top: number, value: number): void => {
      ctx.fillStyle = face(value)
      ctx.fillRect(left * w, y(top), (right - left) * w, y(bottom) - y(top))
    }
    /** 部屋の窓。カーテンの隙間や、窓枠の影も描く */
    const pane = (px: number, py: number, pw: number, ph: number): void => {
      const [id, level] = [Math.floor(random() * 248), 90 + random() * 150]
      const lit = (k: number): string => `rgb(26, ${level * k}, ${id})`
      ctx.fillStyle = lit(0.8)
      ctx.fillRect(px, py, pw, ph)
      const drawn = random()
      ctx.fillStyle = lit(0.45)
      if (drawn < 0.7) ctx.fillRect(px, py, pw * (0.2 + drawn * 0.5), ph)
      ctx.fillStyle = lit(1)
      ctx.fillRect(px + pw * 0.6, py, pw * 0.4, ph * 0.35)
      ctx.fillStyle = face(20)
      ctx.fillRect(px + pw / 2 - 0.7, py, 1.4, ph)
    }
    fill(ctx, h, 'rgb(255, 0, 255)')

    // 遠くのビル。もやで少し明るい
    for (let x = -0.02; x < 1; ) {
      const width = 0.05 + random() * 0.09
      const top = 0.15 + random() ** 2 * 0.12
      block(x, x + width, 0, top, 104 + random() * 22)
      for (let row = 0.02; row < top - 0.015; row += 0.0125) {
        for (let col = 0.008; col < width - 0.01; col += 0.0135) {
          ctx.fillStyle = `rgb(84, ${60 + random() * 70}, ${Math.floor(20 + random() * 228)})`
          ctx.fillRect((x + col) * w, y(row + 0.007), w * 0.007, h * 0.0055)
        }
      }
      x += width + random() * 0.02
    }
    // 鉄塔
    ctx.strokeStyle = face(96)
    ctx.lineWidth = 1.6
    ctx.beginPath()
    for (const s of [-1, 1]) {
      ctx.moveTo((0.62 + s * 0.022) * w, y(0.2))
      ctx.lineTo(0.62 * w, y(0.33))
    }
    for (let i = 0; i < 6; i++) {
      const [low, high] = [0.022 * (1 - i / 7), 0.022 * (1 - (i + 1) / 7)]
      ctx.moveTo((0.62 - low) * w, y(0.2 + i * 0.019))
      ctx.lineTo((0.62 + high) * w, y(0.219 + i * 0.019))
    }
    ctx.stroke()

    // 向かいの団地。ベランダと、階段室
    const [left, right, top, floors, homes] = [0.04, 0.56, 0.222, 5, 6]
    block(left, right, 0, top, 62)
    block(left + 0.01, right - 0.01, top, top + 0.006, 44)
    block(0.13, 0.2, top, top + 0.026, 54)
    for (const x of [0.29, 0.4]) {
      ctx.fillStyle = face(48)
      ctx.fillRect(x * w, y(top + 0.03), 1.5, h * 0.03)
      ctx.fillRect(x * w - 6, y(top + 0.03), 13, 1.4)
      ctx.fillRect(x * w - 4, y(top + 0.025), 9, 1.4)
    }
    const [tall, wide] = [(top - 0.03) / floors, (right - left) / homes]
    for (let f = 0; f < floors; f++) {
      const base = 0.026 + f * tall
      for (let n = 0; n < homes; n++) {
        const x = left + n * wide
        block(x + 0.004, x + wide - 0.004, base, base + tall * 0.84, 30)
        pane((x + 0.011) * w, y(base + tall * 0.74), wide * 0.44 * w, tall * 0.7 * h)
        pane((x + wide * 0.64) * w, y(base + tall * 0.74), wide * 0.25 * w, tall * 0.42 * h)
        if (random() < 0.4) {
          // 干したままの洗濯物
          for (let k = 0; k < 3; k++) block(x + 0.014 + k * 0.013, x + 0.024 + k * 0.013, base + tall * (0.38 + random() * 0.1), base + tall * 0.66, 74 + random() * 30)
        }
      }
      // ベランダの手すり壁は、下ほど影になる
      const rail = ctx.createLinearGradient(0, y(base + tall * 0.34), 0, y(base - tall * 0.06))
      rail.addColorStop(0, face(92))
      rail.addColorStop(1, face(60))
      ctx.fillStyle = rail
      ctx.fillRect(left * w, y(base + tall * 0.34), (right - left) * w, tall * 0.4 * h)
      for (let n = 1; n < homes; n++) block(left + n * wide - 0.002, left + n * wide + 0.002, base, base + tall * 0.9, 40)
    }

    // 手前の家々。屋根の傾きと、軒の影
    for (const [x0, x1, eaves, ridge] of [[0.55, 0.79, 0.092, 0.142], [0.76, 1.03, 0.108, 0.168]] as const) {
      block(x0 + 0.012, x1 - 0.012, 0, eaves, 58)
      ctx.fillStyle = face(34)
      ctx.beginPath()
      ctx.moveTo((x0 - 0.008) * w, y(eaves))
      ctx.lineTo((x0 + 0.06) * w, y(ridge))
      ctx.lineTo((x1 - 0.06) * w, y(ridge))
      ctx.lineTo((x1 + 0.008) * w, y(eaves))
      ctx.fill()
      ctx.strokeStyle = face(48)
      ctx.lineWidth = 1
      for (let k = 1; k < 5; k++) {
        const v = eaves + ((ridge - eaves) * k) / 5
        ctx.beginPath()
        ctx.moveTo((x0 + 0.0136 * k) * w, y(v))
        ctx.lineTo((x1 - 0.0136 * k) * w, y(v))
        ctx.stroke()
      }
      pane((x0 + 0.035) * w, y(eaves - 0.016), w * 0.055, h * 0.026)
      pane((x0 + 0.13) * w, y(eaves - 0.016), w * 0.06, h * 0.026)
      pane((x0 + 0.05) * w, y(eaves - 0.056), w * 0.07, h * 0.03)
    }
    // 庭木
    for (let i = 0; i < 260; i++) {
      const [angle, radius] = [random() * Math.PI * 2, Math.sqrt(random())]
      ctx.fillStyle = face(20 + random() * 26)
      ctx.beginPath()
      ctx.ellipse((0.555 + Math.cos(angle) * radius * 0.045) * w, y(0.075 + Math.sin(angle) * radius * 0.045), 3 + random() * 4, 2 + random() * 3, random() * 3, 0, Math.PI * 2)
      ctx.fill()
    }
    block(0, 1, 0, 0.018, 26)

    // 電柱と電線
    ctx.fillStyle = face(16)
    ctx.fillRect(0.845 * w, y(0.335), 7, h)
    ctx.fillRect(0.845 * w - 26, y(0.322), 60, 4)
    ctx.fillRect(0.845 * w - 20, y(0.302), 48, 3.5)
    ctx.fillRect(0.845 * w + 9, y(0.285), 13, 26)
    for (const dx of [-24, -9, 17, 30]) ctx.fillRect(0.845 * w + dx, y(0.328), 3.5, 6)
    ctx.strokeStyle = face(18)
    ctx.lineWidth = 1.5
    for (const [v, far, sag] of [[0.327, 0.352, 0.02], [0.322, 0.34, 0.024], [0.303, 0.312, 0.022], [0.28, 0.275, 0.026]] as const) {
      ctx.beginPath()
      ctx.moveTo(-4, y(far))
      ctx.quadraticCurveTo(0.42 * w, y((v + far) / 2 - sag * 2), 0.85 * w, y(v))
      ctx.quadraticCurveTo(0.94 * w, y(v - sag * 0.4), w + 4, y(v + 0.004))
      ctx.stroke()
    }
  })
  picture.colorSpace = NoColorSpace
  return picture
}

/** 缶の胴に巻くラベル。 */
export function createCanLabel(): Texture {
  return createPicture(512, 256, 67, (ctx, w, h, random) => {
    fill(ctx, w, '#c9ccd0')
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = `rgba(${random() < 0.5 ? '255, 255, 255' : '90, 94, 100'}, ${random() * 0.16})`
      ctx.fillRect(random() * w, 0, 1, h)
    }
    ctx.fillStyle = '#1c3d6e'
    ctx.fillRect(0, h * 0.12, w, h * 0.1)
    ctx.fillRect(0, h * 0.8, w, h * 0.06)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const x of [w * 0.25, w * 0.75]) {
      ctx.fillStyle = '#1c3d6e'
      ctx.beginPath()
      ctx.ellipse(x, h * 0.5, 54, 62, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#d2a94c'
      ctx.lineWidth = 4
      ctx.stroke()
      ctx.fillStyle = '#f2ead2'
      ctx.font = `900 62px ${FONT}`
      ctx.fillText('麦', x, h * 0.47)
      ctx.font = `700 15px ${FONT}`
      ctx.fillText('生ビール', x, h * 0.67)
    }
  })
}

/** 食べかけの弁当を、真上から見た絵。 */
/** full は、まだ手を付けていない弁当を、街灯の映り込む透明な蓋ごしに見た絵にする */
export function createBentoPicture(state: 'sealed' | 'fresh' | 'eaten'): Texture {
  const full = state !== 'eaten'
  return createPicture(512, 358, 68, (ctx, w, h, random) => {
    fill(ctx, w, '#17120f')
    const dot = (x: number, y: number, rx: number, ry: number, style: string, turn = 0): void => {
      ctx.fillStyle = style
      ctx.beginPath()
      ctx.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2)
      ctx.fill()
    }
    // ご飯。eaten は、左上から半分ほど食べてある
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(22, 22, 250, h - 44, 18)
    ctx.clip()
    for (let i = 0; i < 3600; i++) {
      const [x, y] = [22 + random() * 250, 22 + random() * (h - 44)]
      const eaten = Math.hypot((x - 30) / 182, (y - 30) / 168) < 0.86 + random() * 0.2
      if (eaten && !full) continue
      const v = 188 + random() * 52
      dot(x, y, 5.4, 2.5, `rgb(${v}, ${v * 0.985}, ${v * 0.93})`, random() * 3)
    }
    dot(168, 196, 17, 16, '#7d1f22')
    dot(163, 190, 7, 6, '#a5383a')
    for (let i = 0; i < 60; i++) dot(168 + (random() - 0.5) * 130, 196 + (random() - 0.5) * 110, 2.4, 1.4, '#1a1614', random() * 3)
    ctx.restore()
    ctx.fillStyle = '#2a231e'
    ctx.fillRect(280, 14, 8, h - 28)
    // 唐揚げ
    for (const [x, y, r] of [[340, 78, 38], [424, 96, 42], [368, 142, 32]] as const) {
      // 1つは食べ終えて、衣のかけらだけが残る
      if (!full && x === 340) {
        for (let i = 0; i < 16; i++) dot(x + (random() - 0.5) * 60, y + (random() - 0.5) * 44, 1.5 + random() * 2.5, 1 + random() * 2, '#8a5426', random() * 3)
        continue
      }
      for (let i = 0; i < 90; i++) {
        const [angle, radius] = [random() * Math.PI * 2, Math.sqrt(random()) * r]
        const v = 0.55 + random() * 0.6
        dot(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius * 0.82, 5 + random() * 7, 4 + random() * 5, `rgb(${148 * v}, ${84 * v}, ${36 * v})`, random() * 3)
      }
    }
    // ポテトサラダと、レタス・漬物
    for (let i = 0; i < (full ? 150 : 84); i++) dot((full ? 334 : 346) + (random() - 0.5) * (full ? 74 : 46), 258 + (random() - 0.5) * 74, 6 + random() * 6, 5 + random() * 4, `rgb(${198 + random() * 30}, ${186 + random() * 24}, ${132 + random() * 30})`)
    for (let i = 0; i < 9; i++) dot(334 + (random() - 0.5) * 60, 258 + (random() - 0.5) * 60, 5, 3, random() < 0.5 ? '#b5562c' : '#5d8a3a', random() * 3)
    for (let i = 0; i < 60; i++) dot(442 + (random() - 0.5) * 66, 190 + (random() - 0.5) * 36, 12, 5, `rgb(${50 + random() * 40}, ${88 + random() * 44}, 34)`, random() * 3)
    for (let i = 0; i < 26; i++) dot(440 + (random() - 0.5) * 60, 278 + (random() - 0.5) * 54, 14, 6, `rgb(${196 + random() * 30}, ${158 + random() * 20}, 34)`, random() * 3)
    if (state !== 'sealed') return
    const sheen = ctx.createLinearGradient(0, 0, w, h)
    sheen.addColorStop(0.3, 'rgba(210, 220, 230, 0)')
    sheen.addColorStop(0.42, 'rgba(210, 220, 230, 0.32)')
    sheen.addColorStop(0.5, 'rgba(210, 220, 230, 0)')
    fill(ctx, w, sheen)
  })
}

/** 社員証。 */
export function createIdCard(): Texture {
  return createPicture(192, 300, 69, (ctx, w, h) => {
    fill(ctx, h, '#cfd2d4')
    ctx.fillStyle = '#24466f'
    ctx.fillRect(0, 0, w, 52)
    ctx.fillStyle = '#e6e9ec'
    ctx.font = `700 24px ${FONT}`
    ctx.textAlign = 'center'
    ctx.fillText('社員証', w / 2, 35)
    ctx.fillStyle = '#8f9aa6'
    ctx.fillRect(52, 72, 88, 108)
    ctx.fillStyle = '#3a4048'
    ctx.beginPath()
    ctx.ellipse(96, 116, 21, 26, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(96, 180, 38, 34, 0, Math.PI, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#5c646c'
    for (const [y, width] of [[204, 96], [224, 120], [240, 76]] as const) ctx.fillRect((w - width) / 2, y, width, 8)
    ctx.fillStyle = '#1b1e22'
    for (let x = 26; x < 166; x += 5) ctx.fillRect(x, 262, x % 3 === 0 ? 3 : 1.6, 24)
  })
}
