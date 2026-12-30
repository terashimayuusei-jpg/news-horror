import { CylinderGeometry, Group, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, RepeatWrapping, type Texture, TorusGeometry } from 'three/webgpu'
import { float, fract, mix, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { roundedBox } from '../../scene/shapes.ts'
import { addMesh, glow, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom, type Ctx } from '../textures.ts'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import { brush } from './props.ts'
import { distanceToLine, pulseRate, pulseWave } from './pulse.ts'
import { addRod } from './street.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
const [UP, DOWN, SAME] = ['#ff6a50', '#4cd888', '#c8ccd2']

function write(ctx: Ctx, text: string, size: number, x: number, y: number, ink: string, align: 'left' | 'center' | 'right' = 'left'): void {
  ctx.fillStyle = ink
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.font = `900 ${size}px ${JP_FONT}`
  ctx.fillText(text, x, y)
}

/** 心電図の線が、画面の左端から右端まで進む秒数 */
const SWEEP_SECONDS = 4.6
/** 線の土台の高さと、跳ねる高さ（画面の高さに対する割合） */
const [BASE, LEAP] = [0.27, 0.42]

export interface ExchangeScreens {
  /** 1日の値動きの図。異変の間は、左から順に心電図へ描き換わる */
  chart: MeshBasicNodeMaterial
  /** 輪に流れる株価の帯。異変の間は、脈拍の知らせになる */
  ribbon: MeshBasicNodeMaterial
  /** pulse は脈が現れてからの秒数。null なら正常。time は帯の流れに使う */
  update(time: number, pulse: number | null): void
}

const grid = (ctx: Ctx, w: number, h: number, ground: string, line: string): void => {
  ctx.fillStyle = ground
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = line
  ctx.lineWidth = 2
  for (let i = 1; i < 12; i++) {
    ctx.beginPath()
    ctx.moveTo((i * w) / 12, h * 0.26)
    ctx.lineTo((i * w) / 12, h * 0.92)
    ctx.stroke()
  }
  for (let i = 0; i < 6; i++) {
    ctx.beginPath()
    ctx.moveTo(0, h * (0.26 + i * 0.132))
    ctx.lineTo(w, h * (0.26 + i * 0.132))
    ctx.stroke()
  }
}

/** NWS-09・ANM-77: 市場の画面。すべての画面が、同じ材質を共有する。 */
export function createExchangeScreens(): ExchangeScreens {
  const quiet = createPicture(1024, 576, 77, (ctx, w, h, random) => {
    grid(ctx, w, h, '#040a12', '#12243a')
    write(ctx, '総合株価', 66, 28, 76, '#e6d8a4')
    write(ctx, '2,841', 104, 640, 80, '#f0f2f4', 'right')
    write(ctx, '+6', 78, w - 28, 80, UP, 'right')
    // 朝から夕方までの、小さな値動き
    const points: [number, number][] = []
    let drift = 0
    for (let i = 0; i <= 150; i++) {
      drift = drift * 0.93 + (random() - 0.5) * 0.075
      points.push([(i / 150) * w, h * (0.61 - drift - 0.035 * Math.sin(i * 0.05) + (random() - 0.5) * 0.012)])
    }
    ctx.beginPath()
    for (const [i, [x, y]] of points.entries()) (i === 0 ? ctx.moveTo : ctx.lineTo).call(ctx, x, y)
    ctx.strokeStyle = '#f0b840'
    ctx.lineWidth = 7
    ctx.lineJoin = 'round'
    ctx.stroke()
    ctx.lineTo(w, h * 0.92)
    ctx.lineTo(0, h * 0.92)
    ctx.fillStyle = 'rgba(240, 184, 64, 0.14)'
    ctx.fill()
    for (const [i, label] of ['始値', '前場', '後場', '終値'].entries()) write(ctx, label, 34, 60 + i * 302, h * 0.96, '#7f8c9c', 'center')
  })
  const alarming = createPicture(1024, 576, 78, (ctx, w, h) => {
    grid(ctx, w, h, '#030806', '#0e2a1c')
    write(ctx, 'あなたの脈拍', 66, 28, 76, '#b8e8c8')
    write(ctx, '毎分', 44, w - 120, 96, '#7fb890', 'right')
  })
  const digits = createPicture(1280, 160, 79, (ctx, w, h) => {
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 10; i++) write(ctx, String(i), 150, (i + 0.5) * 128, h * 0.54, '#ffffff', 'center')
  })
  const seconds = uniform(-1)
  const [tens, ones] = [uniform(0), uniform(0)]
  const at = uv()
  const { pulse: line } = ANOMALY_TIMING
  /** 横の位置に、最後に線が引かれた時の秒数。まだ引かれていない所は負 */
  const drawnAt = seconds.sub(fract(seconds.div(SWEEP_SECONDS).sub(at.x)).mul(SWEEP_SECONDS))
  const step1 = 1 / 1024
  const wave = pulseWave(line, drawnAt)
  const slope = pulseWave(line, drawnAt.add(SWEEP_SECONDS * step1)).sub(wave).mul(LEAP / (step1 * (16 / 9)))
  const [away, around] = [1e3, 3].map((steepest) => distanceToLine(at.y, wave.mul(LEAP).add(BASE), slope, BASE, LEAP, steepest))
  const stopped = smoothstep(line.stop, line.stop + 0.4, drawnAt)
  const ink = mix(vec3(0.2, 1, 0.46), vec3(1, 0.16, 0.1), stopped)
  // 線の先頭は明るく、古い所ほど薄れる。先頭のすぐ先は、描き換えのために消えている
  const age = seconds.sub(drawnAt).div(SWEEP_SECONDS)
  const trace = smoothstep(0.011, 0.003, away).mul(age.mul(-0.75).add(1.25)).add(smoothstep(0.05, 0, around).mul(0.16))
  const digit = (value: typeof tens, left: number) => {
    const local = vec2(at.x.sub(left).div(0.08), at.y.sub(0.76).div(0.2))
    const inside = step(0, local.x).mul(step(local.x, 1)).mul(step(0, local.y)).mul(step(local.y, 1))
    return texture(digits, vec2(value.add(local.x.clamp(0.02, 0.98)).div(10), local.y.clamp(0, 1))).r.mul(inside)
  }
  const readout = digit(tens, 0.6).mul(step(1, tens)).add(digit(ones, 0.67))
  const screen = texture(alarming).rgb.add(ink.mul(trace)).add(mix(vec3(0.62, 1, 0.74), vec3(1, 0.24, 0.16), smoothstep(line.stop, line.stop + 0.1, seconds)).mul(readout))
  const wiped = screen.mul(smoothstep(0.985, 0.955, age))
  const chart = new MeshBasicNodeMaterial()
  chart.colorNode = mix(texture(quiet).rgb, wiped, step(0, drawnAt)).mul(0.82)

  const strip = createPicture(4096, 256, 80, (ctx, w, h) => {
    ctx.fillStyle = '#05070a'
    ctx.fillRect(0, 0, w, h)
    const items = [['食品', '1,204', '+5'], ['鉄道', '3,310', '+8'], ['電機', '2,156', '-3'], ['銀行', '980', '+1'], ['建設', '1,742', '-4'], ['通信', '4,025', '0'], ['化学', '1,388', '-2'], ['小売', '2,670', '+3']] as const
    for (const [i, [name, price, change]] of items.entries()) {
      const x = i * 512
      write(ctx, name, 68, x + 14, 66, '#e9d9a0')
      write(ctx, price, 70, x + 372, 66, '#e8eaec', 'right')
      write(ctx, change, 62, x + 478, 66, change.startsWith('+') ? UP : change.startsWith('-') ? DOWN : SAME, 'right')
    }
    for (let i = 0; i < 4; i++) write(ctx, '視聴中の方の脈拍 低下', 86, i * 1024 + 24, 194, '#ff5a48')
  })
  strip.wrapS = RepeatWrapping
  const [offset, alarmed] = [uniform(0), uniform(0)]
  const ribbon = new MeshBasicNodeMaterial()
  ribbon.colorNode = texture(strip, vec2(at.x.mul(2).add(offset), at.y.mul(0.5).add(mix(float(0.5), float(0), alarmed)))).rgb.mul(0.8)
  return {
    chart,
    ribbon,
    update(time, pulse) {
      seconds.value = pulse ?? -1
      const rate = pulseRate(line, pulse ?? 0)
      tens.value = Math.floor(rate / 10) % 10
      ones.value = rate % 10
      offset.value = (time * 0.025) % 1
      alarmed.value = pulse === null ? 0 : 1
    },
  }
}

const NAMES = ['灯原電機', '北川製鋼', '東川食品', '新町百貨', '霧浜鉄道', '南区建設', '西海運輸', '青葉製薬', '白峰紙業', '港北化学', '三ツ橋銀', '大谷機械', '川本自動', '日向繊維', '山吹硝子', '朝霧通信'] as const

/** 銘柄の並ぶ株価ボードの絵。 */
function createPricePicture(seed: number): Texture {
  return createPicture(1536, 1024, seed, (ctx, w, h, random) => {
    ctx.fillStyle = '#04070a'
    ctx.fillRect(0, 0, w, h)
    const [columns, rows] = [4, 11]
    for (let c = 0; c < columns; c++) {
      for (let r = 0; r < rows; r++) {
        const [x, y] = [(c * w) / columns, (r * h) / rows]
        ctx.fillStyle = r % 2 ? '#0a1118' : '#070c12'
        ctx.fillRect(x + 4, y + 3, w / columns - 8, h / rows - 6)
        const roll = random()
        const [mark, tone] = roll < 0.46 ? ['+', UP] : roll < 0.86 ? ['-', DOWN] : ['', SAME]
        write(ctx, NAMES[(c * 5 + r * 3 + seed) % NAMES.length], 42, x + 14, y + h / rows / 2, '#e6d8a4')
        write(ctx, String(300 + Math.floor(random() * 4600)), 44, x + 292, y + h / rows / 2, tone, 'right')
        write(ctx, mark ? `${mark}${1 + Math.floor(random() * 9)}` : '0', 40, x + w / columns - 16, y + h / rows / 2, tone, 'right')
      }
    }
  })
}

/** 奥の壁を覆う、株価ボードと値動きの大画面。原点は床で、中央の画面の真下。 */
export function createPriceWall(library: SurfaceLibrary, chart: MeshBasicNodeMaterial): { object: Group; screen: Group } {
  const object = new Group()
  const frame = library.material('paintedMetal', 0x1e2226, 0.6)
  const screen = new Group()
  addMesh(object, worldBox(4.5, 2.62, 0.16), frame, [0, 2.95, -0.1])
  addMesh(screen, new PlaneGeometry(4.3, 2.42), chart, [0, 2.95, 0]).castShadow = false
  object.add(screen)
  for (const s of [-1, 1]) {
    // 左右のボードは、中央へ向けて少し折れている
    const wing = new Group()
    addMesh(wing, worldBox(4.2, 2.9, 0.14), frame, [0, 0, -0.09])
    const map = createPricePicture(s < 0 ? 81 : 82)
    const lamps = glow(0xffffff, 0.62, map)
    lamps.color.set(0x141414)
    lamps.roughness = 0.95
    addMesh(wing, new PlaneGeometry(4, 2.68), lamps).castShadow = false
    wing.position.set(s * 4.35, 2.95, 0.4)
    wing.rotation.y = -s * 0.2
    object.add(wing)
  }
  addMesh(object, worldBox(13, 0.5, 0.12, 1.6), library.material('wood', 0x6a5040), [0, 1.25, -0.1])
  return { object, screen }
}

/** 株価の流れる輪と、その下の丸いカウンター。原点は床。 */
export function createTickerRing(library: SurfaceLibrary, { ribbon, chart }: ExchangeScreens): { object: Group; ring: Group; screens: Group } {
  const object = new Group()
  const [ring, screens] = [new Group(), new Group()]
  const steel = library.material('paintedMetal', 0x9aa0a4, 0.7)
  const dark = library.material('paintedMetal', 0x23282c, 0.5)
  const [radius, height] = [2.05, 0.5]
  addMesh(ring, new CylinderGeometry(radius, radius, height, 96, 1, true), ribbon, [0, 2.95, 0]).castShadow = false
  for (const s of [-1, 1]) {
    addMesh(ring, new TorusGeometry(radius, 0.035, 10, 96), steel, [0, 2.95 + s * (height / 2 + 0.02), 0], [Math.PI / 2, 0, 0])
    addMesh(ring, new TorusGeometry(radius - 0.12, 0.05, 6, 72), dark, [0, 2.95 + s * (height / 2 + 0.01), 0], [Math.PI / 2, 0, 0])
  }
  addMesh(ring, new CylinderGeometry(radius - 0.04, radius - 0.04, height, 72, 1, true).scale(-1, 1, 1), dark, [0, 2.95, 0])
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3
    addRod(ring, [Math.cos(a) * (radius - 0.1), 3.2, Math.sin(a) * (radius - 0.1)], [Math.cos(a) * 0.9, 5, Math.sin(a) * 0.9], 0.014, steel)
  }
  // カウンター。木の天板の下に、縦の溝の入った腰板が回る
  const wood = library.material('wood', 0x9c7a5c)
  addMesh(object, new CylinderGeometry(1.5, 1.5, 0.05, 72), wood, [0, 0.98, 0])
  addMesh(object, new CylinderGeometry(1.36, 1.36, 0.95, 72, 1, true), library.material('paintedMetal', 0x4a525a, 0.3), [0, 0.475, 0])
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2
    addMesh(object, worldBox(0.02, 0.9, 0.02), steel, [Math.sin(a) * 1.37, 0.48, Math.cos(a) * 1.37], [0, a, 0])
  }
  addMesh(object, new CylinderGeometry(1.42, 1.42, 0.09, 72, 1, true), dark, [0, 0.05, 0])
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.18
    const unit = createMonitor(library, i % 2 === 0 ? chart : null, i)
    unit.position.set(Math.sin(a) * 1.12, 1.005, Math.cos(a) * 1.12)
    unit.rotation.y = a
    ;(i % 2 === 0 ? screens : object).add(unit)
  }
  object.add(ring, screens)
  return { object, ring, screens }
}

const lists = new WeakMap<SurfaceLibrary, MeshStandardNodeMaterial>()

/** 銘柄の一覧を映す画面の材質。どの机でも使い回す。 */
function listScreen(library: SurfaceLibrary): MeshStandardNodeMaterial {
  let screen = lists.get(library)
  if (!screen) {
    screen = glow(0xffffff, 0.5, createPricePicture(83))
    screen.color.set(0x141414)
    screen.roughness = 0.95
    lists.set(library, screen)
  }
  return screen
}

/** 卓上の画面。chart が null なら、銘柄の一覧を映す。原点は台の下。 */
export function createMonitor(library: SurfaceLibrary, chart: MeshBasicNodeMaterial | null, seed = 0): Group {
  const unit = new Group()
  const dark = library.material('paintedMetal', 0x1c2024, 0.4)
  addMesh(unit, roundedBox([0.24, 0.014, 0.18], 0.005), dark, [0, 0.007, -0.02])
  addMesh(unit, roundedBox([0.05, 0.2, 0.03], 0.006), dark, [0, 0.11, -0.05])
  addMesh(unit, roundedBox([0.6, 0.355, 0.032], 0.008), dark, [0, 0.33, -0.018], [-0.05, 0, 0])
  const panel = new PlaneGeometry(0.568, 0.32)
  if (!chart) {
    // 一覧は、画面ごとに違う所を映す
    const map = panel.getAttribute('uv')
    for (let i = 0; i < map.count; i++) map.setXY(i, map.getX(i) * 0.5 + (seed % 2) * 0.5, map.getY(i) * 0.42 + (seed % 3) * 0.27)
  }
  addMesh(unit, panel, chart ?? listScreen(library), [0, 0.33, 0.0005], [-0.05, 0, 0]).castShadow = false
  return unit
}

/** 画面の並ぶ事務机。原点は床、座る側は +Z。charts は、値動きの図を映す画面の番号。 */
export function createDealerDesk(library: SurfaceLibrary, chart: MeshBasicNodeMaterial, charts: readonly number[], seed: number): { object: Group; screens: Group } {
  const object = new Group()
  const screens = new Group()
  const [matte, gloss] = [brush(0.75), brush(0.35)]
  const random = createRandom(seed)
  addMesh(object, roundedBox([2, 0.035, 0.8], 0.008, 1.2), library.material('wood', 0xa88a6c), [0, 0.72, 0])
  for (const s of [-1, 1]) addMesh(object, worldBox(0.04, 0.7, 0.74), library.material('paintedMetal', 0x5c646a, 0.3), [s * 0.95, 0.35, 0])
  addMesh(object, worldBox(1.9, 0.5, 0.02), library.material('paintedMetal', 0x5c646a, 0.3), [0, 0.45, -0.34])
  for (let i = 0; i < 3; i++) {
    const showing = charts.includes(i)
    const unit = createMonitor(library, showing ? chart : null, seed + i)
    unit.position.set((i - 1) * 0.63, 0.738, -0.14 + Math.abs(i - 1) * 0.07)
    unit.rotation.y = -(i - 1) * 0.24
    ;(showing ? screens : object).add(unit)
  }
  // キーボード・受話器・湯呑み・綴じた書類
  gloss(object, roundedBox([0.44, 0.018, 0.15], 0.005), 0x26292d, [-0.06, 0.748, 0.2], [0.03, 0, 0])
  for (let r = 0; r < 4; r++) for (let c = 0; c < 14; c++) matte(object, worldBox(0.024, 0.008, 0.024), 0x4c5157, [-0.06 + (c - 6.5) * 0.0295, 0.761, 0.15 + r * 0.032])
  gloss(object, roundedBox([0.055, 0.03, 0.095], 0.014), 0x2a2d31, [0.27, 0.753, 0.21], [0, -0.1, 0])
  gloss(object, roundedBox([0.18, 0.05, 0.2], 0.012), 0x34383d, [-0.62, 0.763, 0.2], [0.12, 0.2, 0])
  gloss(object, roundedBox([0.05, 0.035, 0.21], 0.016), 0x24272b, [-0.675, 0.805, 0.21], [0.12, 0.2, 0])
  gloss(object, new CylinderGeometry(0.036, 0.03, 0.085, 28), 0x7c8c94, [0.5, 0.78, 0.18])
  for (let i = 0; i < 5; i++) matte(object, roundedBox([0.21, 0.006, 0.297], 0.001), i === 4 ? 0x9aa29c : 0xaaa89e, [0.76 + random() * 0.012, 0.742 + i * 0.0065, 0.14], [0, (random() - 0.5) * 0.12, 0])
  object.add(screens)
  return { object, screens }
}

/** 背もたれの付いた事務椅子。原点は床、正面は -Z。 */
export function createOfficeChair(library: SurfaceLibrary): Group {
  const chair = new Group()
  const cloth = library.material('cloth', 0x34404e)
  const dark = library.material('paintedMetal', 0x22262a, 0.4)
  addMesh(chair, roundedBox([0.48, 0.08, 0.46], 0.035, 0.6), cloth, [0, 0.46, 0])
  addMesh(chair, roundedBox([0.44, 0.52, 0.07], 0.034, 0.6), cloth, [0, 0.82, 0.24], [0.12, 0, 0])
  addMesh(chair, roundedBox([0.06, 0.36, 0.03], 0.01), dark, [0, 0.6, 0.27], [0.1, 0, 0])
  addMesh(chair, new CylinderGeometry(0.03, 0.03, 0.34, 14), dark, [0, 0.27, 0])
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    const foot: Vec3 = [Math.sin(a) * 0.27, 0.06, Math.cos(a) * 0.27]
    addRod(chair, [0, 0.11, 0], foot, 0.018, dark)
    addMesh(chair, new CylinderGeometry(0.028, 0.028, 0.03, 14), dark, [foot[0], 0.028, foot[2]], [0, 0, Math.PI / 2])
  }
  return chair
}
