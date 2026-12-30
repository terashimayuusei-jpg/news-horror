import {
  BoxGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  TorusGeometry,
} from 'three/webgpu'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import { addMesh, clamp01, glow, markDynamic, mergeStatic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createSurface, type Ctx, type Random } from '../textures.ts'
import type { ApproachingModel } from './props.ts'
import { addRod } from './street.ts'

/** 車体の寸法（m）と前照灯の位置。原点は線路の中央・ホームの床の高さで、正面は +Z。 */
export const TRAIN = {
  width: 2.4,
  bottom: -0.28,
  top: 2.52,
  length: 24,
  lamp: { x: 0.86, y: 0.3 },
} as const

/** 角の丸い、裾のわずかにすぼまった車体の断面。inset だけ内側に取る */
function bodyShape(inset: number, bottom: number = TRAIN.bottom, top: number = TRAIN.top): Shape {
  const half = TRAIN.width / 2 - inset
  const [low, high, shoulder] = [bottom + inset, top - inset, 0.42]
  const shape = new Shape()
  shape.moveTo(-half + 0.1, low)
  shape.lineTo(half - 0.1, low)
  shape.quadraticCurveTo(half - 0.03, low, half - 0.02, low + 0.1)
  shape.lineTo(half, low + 0.55)
  shape.lineTo(half, high - shoulder)
  shape.bezierCurveTo(half, high - 0.16, half - 0.2, high - 0.03, half - 0.62, high - 0.01)
  shape.lineTo(-half + 0.62, high - 0.01)
  shape.bezierCurveTo(-half + 0.2, high - 0.03, -half, high - 0.16, -half, high - shoulder)
  shape.lineTo(-half, low + 0.55)
  shape.lineTo(-half + 0.02, low + 0.1)
  shape.quadraticCurveTo(-half + 0.03, low, -half + 0.1, low)
  return shape
}

/** 曇ったガラスの向こうに、隙間なく詰まった人影。どれもこちらを向いて動かない。 */
function paintRiders(ctx: Ctx, x: number, y: number, w: number, h: number, random: Random, head: number): void {
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  const room = ctx.createLinearGradient(0, y, 0, y + h)
  room.addColorStop(0, '#c9cfae')
  room.addColorStop(0.14, '#99a283')
  room.addColorStop(1, '#3c4434')
  ctx.fillStyle = room
  ctx.fillRect(x, y, w, h)
  for (let row = 0; row < 3; row++) {
    const near = row / 2
    // 奥の列ほど淡く、手前の列はガラスに触れて輪郭が立つ
    ctx.filter = `blur(${head * (0.2 - near * 0.13)}px)`
    const step = head * (2.1 + near * 0.35)
    for (let cx = x - random() * step; cx < x + w + step; cx += step * (0.85 + random() * 0.3)) {
      const r = head * (0.78 + near * 0.22) * (0.92 + random() * 0.16)
      const cy = y + h * (0.24 + near * 0.13) + (random() - 0.5) * head * 1.1
      const v = 52 - near * 40
      ctx.fillStyle = `rgb(${v}, ${v * 1.02}, ${v * 0.86})`
      ctx.beginPath()
      ctx.ellipse(cx, cy + r * 3.6, r * 2.05, r * 2.6, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillRect(cx - r * 0.42, cy, r * 0.84, r * 2)
      ctx.beginPath()
      ctx.ellipse(cx, cy, r * 0.82, r * 1.12, 0, 0, Math.PI * 2)
      ctx.fill()
      // 目の高さだけが、かすかに白い
      if (near === 1 && random() < 0.6) {
        ctx.fillStyle = 'rgba(214, 214, 186, 0.5)'
        for (const s of [-1, 1]) {
          ctx.beginPath()
          ctx.ellipse(cx + s * r * 0.33, cy - r * 0.02, r * 0.1, r * 0.06, 0, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
  }
  // 息と皮脂で曇った下側と、内側からの手の跡
  ctx.filter = `blur(${head * 0.5}px)`
  for (let i = 0; i < w / head / 1.6; i++) {
    ctx.fillStyle = `rgba(150, 160, 134, ${0.12 + random() * 0.2})`
    ctx.beginPath()
    ctx.ellipse(x + random() * w, y + h * (0.55 + random() * 0.4), head * (0.7 + random()), head * (0.5 + random() * 0.6), 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.filter = `blur(${head * 0.05}px)`
  for (let i = 0; i < w / head / 7; i++) {
    const [px, py, size, tilt] = [x + random() * w, y + h * (0.5 + random() * 0.32), head * 0.42, (random() - 0.5) * 0.8]
    ctx.save()
    ctx.translate(px, py)
    ctx.rotate(tilt)
    ctx.fillStyle = 'rgba(196, 192, 168, 0.62)'
    ctx.beginPath()
    ctx.ellipse(0, 0, size * 0.55, size * 0.62, 0, 0, Math.PI * 2)
    ctx.fill()
    for (let f = 0; f < 5; f++) {
      const a = (f - 2) * 0.27 - (f === 0 ? 0.5 : 0)
      ctx.beginPath()
      ctx.ellipse(Math.sin(a) * size * 0.98, -Math.cos(a) * size * (f === 0 ? 0.5 : 1), size * 0.12, size * 0.4, a, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }
  ctx.restore()
}

/** 客を降ろした後の車内。向かいの窓・つり革・空いた座席の背が見える。 */
function paintEmpty(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  const room = ctx.createLinearGradient(0, y, 0, y + h)
  room.addColorStop(0, '#b8b6a4')
  room.addColorStop(0.2, '#8f8d7e')
  room.addColorStop(1, '#6f6b5e')
  ctx.fillStyle = room
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = '#1a1e22'
  for (let at = x + h * 0.12; at < x + w; at += h * 0.95) ctx.fillRect(at, y + h * 0.3, h * 0.78, h * 0.36)
  // つり革
  ctx.strokeStyle = '#4e4a40'
  ctx.lineWidth = Math.max(1, h * 0.014)
  for (let at = x + h * 0.08; at < x + w; at += h * 0.17) {
    ctx.beginPath()
    ctx.moveTo(at, y + h * 0.08)
    ctx.lineTo(at, y + h * 0.2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(at, y + h * 0.24, h * 0.034, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.fillStyle = '#5a4440'
  ctx.fillRect(x, y + h * 0.76, w, h * 0.24)
  ctx.fillStyle = '#6e5650'
  for (let at = x; at < x + w; at += h * 0.4) ctx.fillRect(at + 1, y + h * 0.78, h * 0.4 - 2, h * 0.2)
  ctx.restore()
}

/** 通勤電車1両。原点は TRAIN のとおり。crowded は、人を詰め込んだ臨時の電車（ANM-47）。false は、客を降ろした回送。 */
export function createTrainCar(library: SurfaceLibrary, crowded: boolean): Group {
  const target = new Group()
  const fill = crowded ? paintRiders : paintEmpty
  const { width, bottom, top, length, lamp } = TRAIN
  const half = width / 2

  // ステンレスの外板。横のビードと、雨だれ・ブレーキの粉の汚れ
  const steel = new MeshStandardNodeMaterial({
    ...createSurface({
      seed: 471,
      size: 512,
      color(ctx, size, random) {
        ctx.fillStyle = '#9aa0a3'
        ctx.fillRect(0, 0, size, size)
        for (let i = 0; i < 900; i++) {
          ctx.fillStyle = `rgba(${random() < 0.5 ? '40, 34, 28' : '210, 214, 216'}, ${0.03 + random() * 0.05})`
          ctx.fillRect(0, random() * size, size, 1)
        }
        for (let i = 0; i < 70; i++) {
          const [x, y, h] = [random() * size, random() * size, 40 + random() * 200]
          const drip = ctx.createLinearGradient(0, y, 0, y + h)
          drip.addColorStop(0, 'rgba(42, 32, 24, 0.4)')
          drip.addColorStop(1, 'rgba(42, 32, 24, 0)')
          ctx.fillStyle = drip
          ctx.fillRect(x, y, 1 + random() * 5, h)
        }
      },
      height(ctx, size) {
        for (let y = 0; y < size; y += size / 8) {
          const bead = ctx.createLinearGradient(0, y, 0, y + size / 20)
          bead.addColorStop(0, '#808080')
          bead.addColorStop(0.5, '#c8c8c8')
          bead.addColorStop(1, '#808080')
          ctx.fillStyle = bead
          ctx.fillRect(0, y, size, size / 20)
        }
      },
      bump: 0.05,
      normalStrength: 2.2,
      roughness: 0.42,
      roughnessVariation: 0.2,
    }),
    metalness: 0.65,
  })
  const [dark, rubber] = [library.material('paintedMetal', 0x1c1e20, 0.35), library.material('paintedMetal', 0x0a0a0b)]
  const glass = new MeshStandardNodeMaterial({ color: 0x030405, roughness: 0.09, metalness: 0.2 })
  const red = library.material('paintedMetal', 0x6d1518, 0.15)
  const grille = library.material('paintedMetal', 0x55585a, 0.45)

  // 車体。前の角だけ丸める
  const [bevel, size] = [0.2, 0.13]
  const hull = new ExtrudeGeometry(bodyShape(size), { depth: length - bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: size, bevelSegments: 8, curveSegments: 10 })
  addMesh(target, hull, steel, [0, 0, -length])

  // 前面。黒いガラスの面に、窓・行先表示・帯・灯りを組む
  const face = new Group()
  target.add(face)
  const mask = new Shape()
  const [mx, my0, my1] = [half - 0.19, 0.12, top - 0.24]
  mask.moveTo(-mx + 0.1, my0)
  mask.lineTo(mx - 0.1, my0)
  mask.quadraticCurveTo(mx, my0, mx, my0 + 0.1)
  mask.lineTo(mx, my1 - 0.34)
  mask.quadraticCurveTo(mx - 0.02, my1, mx - 0.42, my1)
  mask.lineTo(-mx + 0.42, my1)
  mask.quadraticCurveTo(-mx + 0.02, my1, -mx, my1 - 0.34)
  mask.lineTo(-mx, my0 + 0.1)
  mask.quadraticCurveTo(-mx, my0, -mx + 0.1, my0)
  addMesh(face, new ShapeGeometry(mask, 10), glass, [0, 0, 0.006])

  // 運転台の窓の奥。乗務員室まで人が詰まっている
  const cab = createPicture(1024, 560, 25, (ctx, w, h, random) => {
    if (crowded) paintRiders(ctx, 0, 0, w, h, random, 74)
    else {
      // 誰もいない運転台。奥の仕切りの窓から、車内の灯が漏れる
      ctx.fillStyle = '#0c0f11'
      ctx.fillRect(0, 0, w, h)
      for (const [x, wide] of [[90, 200], [410, 190], [730, 200]] as const) {
        ctx.fillStyle = '#6a695c'
        ctx.fillRect(x, 110, wide, 250)
        ctx.fillStyle = '#8a8878'
        ctx.fillRect(x, 110, wide, 60)
      }
      ctx.fillStyle = '#1c2226'
      ctx.fillRect(0, 420, w, h - 420)
    }
    // 上ほど暗い日除けの帯と、縁の影
    const shade = ctx.createLinearGradient(0, 0, 0, h)
    shade.addColorStop(0, 'rgba(0, 0, 0, 0.85)')
    shade.addColorStop(0.18, 'rgba(0, 0, 0, 0.08)')
    shade.addColorStop(0.75, 'rgba(0, 0, 0, 0.1)')
    shade.addColorStop(1, 'rgba(0, 0, 0, 0.9)')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, w, h)
    ctx.filter = 'blur(10px)'
    ctx.strokeStyle = '#000000'
    ctx.lineWidth = 34
    ctx.strokeRect(0, 0, w, h)
    ctx.filter = 'none'
    ctx.fillStyle = '#020202'
    for (const x of [0.33, 0.655]) ctx.fillRect(w * x, 0, 16, h)
  })
  const pane = new MeshStandardNodeMaterial({ color: 0x020303, emissive: 0xffffff, emissiveMap: cab, emissiveIntensity: 1.7, roughness: 0.07 })
  addMesh(face, new PlaneGeometry(1.86, 1.02), pane, [0, 1.42, 0.012])
  const led = createPicture(512, 128, 26, (ctx, w, h) => {
    ctx.fillStyle = '#040302'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#ff7a1c'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = "700 92px 'Yu Gothic', 'Hiragino Sans', sans-serif"
    ctx.fillText(crowded ? '臨　時' : '回　送', w / 2, h / 2 + 4)
    // LED の粒
    ctx.fillStyle = 'rgba(0, 0, 0, 0.62)'
    for (let x = 0; x < w; x += 6) ctx.fillRect(x, 0, 2, h)
    for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 2)
  })
  addMesh(face, new PlaneGeometry(0.72, 0.18), new MeshStandardNodeMaterial({ color: 0x020202, emissive: 0xffffff, emissiveMap: led, emissiveIntensity: 2.6, roughness: 0.2 }), [0, 2.1, 0.012])

  // ワイパー
  for (const [x, lean] of [[-0.55, 0.42], [0.5, 0.42]] as const) {
    addRod(face, [x, 0.86, 0.04], [x + Math.sin(lean) * 0.62, 0.86 + Math.cos(lean) * 0.62, 0.035], 0.009, rubber)
    addRod(face, [x + 0.12, 1.12, 0.03], [x + 0.36, 1.6, 0.03], 0.008, rubber)
    addMesh(face, new CylinderGeometry(0.03, 0.03, 0.05, 12), rubber, [x, 0.86, 0.02], [Math.PI / 2, 0, 0])
  }
  // 帯・非常扉の目地・手すり
  addMesh(face, new BoxGeometry(mx * 2 - 0.02, 0.07, 0.02), red, [0, 0.69, 0.006])
  for (const s of [-1, 1]) {
    addMesh(face, new BoxGeometry(0.012, 1.95, 0.012), rubber, [s * 0.32, 1.1, 0.014])
    addRod(face, [s * 0.42, 0.24, 0.05], [s * 0.42, 0.62, 0.05], 0.012, steel)
    addRod(face, [s * (half - 0.1), 0.5, 0.02], [s * (half - 0.1), 1.2, 0.02], 0.014, steel)
    // 前照灯と尾灯をまとめた灯具
    const box: Vec3 = [s * lamp.x, lamp.y, 0.012]
    addMesh(face, new BoxGeometry(0.34, 0.2, 0.05), rubber, box)
    for (const dx of [-0.075, 0.075]) {
      const at: Vec3 = [box[0] + dx, box[1], 0.04]
      addMesh(face, new CylinderGeometry(0.056, 0.05, 0.025, 28), glow(0xfff1d2, crowded ? 10 : 0.5), at, [Math.PI / 2, 0, 0])
      addMesh(face, new TorusGeometry(0.06, 0.009, 10, 28), steel, [at[0], at[1], 0.05])
    }
  }

  // 台枠・排障器・連結器
  addMesh(face, worldBox(width - 0.24, 0.16, 0.3), dark, [0, bottom + 0.02, -0.02])
  for (let i = 0; i < 4; i++) addMesh(face, new BoxGeometry(width - 0.5, 0.018, 0.06), dark, [0, bottom + 0.1 - i * 0.045, 0.14])
  const skirt = new Shape()
  skirt.moveTo(-half + 0.2, bottom)
  skirt.lineTo(-half + 0.36, -0.86)
  skirt.lineTo(-0.36, -0.86)
  skirt.lineTo(-0.3, -0.52)
  skirt.lineTo(0.3, -0.52)
  skirt.lineTo(0.36, -0.86)
  skirt.lineTo(half - 0.36, -0.86)
  skirt.lineTo(half - 0.2, bottom)
  addMesh(face, new ExtrudeGeometry(skirt, { depth: 0.03, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }), grille, [0, 0, -0.02], [0.1, 0, 0])
  addMesh(face, worldBox(0.24, 0.24, 0.5), dark, [0, -0.44, 0.12])
  addMesh(face, worldBox(0.3, 0.3, 0.12), steel, [0, -0.44, 0.4])
  addMesh(face, new CylinderGeometry(0.05, 0.05, 0.14, 16), rubber, [0.07, -0.42, 0.45], [Math.PI / 2, 0, 0])
  for (const x of [-0.62, -0.5, 0.5, 0.62]) addRod(face, [x, -0.36, 0.06], [x * 0.8, -0.66, 0.16], 0.02, rubber)

  // 側面。1枚に扉4組と窓を並べ、同じ人影が繰り返さないようにする
  const [sideTop, sideHeight] = [2.12, 1.96]
  const doors = [2.6, 8.8, 15, 21.2]
  const toX = (w: number, metres: number): number => (metres / length) * w
  const windows = (w: number, h: number): [number, number, number, number][] => {
    const row = (metres: number, y: number): number => (y / metres) * h
    const list: [number, number, number, number][] = []
    for (const [i, at] of doors.entries()) {
      for (const dx of [-0.36, 0.36]) list.push([toX(w, at + dx - 0.24), row(sideHeight, 0.22), toX(w, 0.48), row(sideHeight, 0.86)])
      if (i === doors.length - 1) continue
      for (const n of [0, 1]) list.push([toX(w, at + 0.95 + n * 2.16), row(sideHeight, 0.24), toX(w, 2.06), row(sideHeight, 0.82)])
    }
    return list
  }
  const paintSide = (lit: boolean) => (ctx: Ctx, w: number, h: number, random: Random): void => {
    ctx.fillStyle = lit ? '#000000' : '#8f9598'
    ctx.fillRect(0, 0, w, h)
    if (!lit) {
      for (const at of doors) {
        ctx.fillStyle = '#7f868a'
        ctx.fillRect(toX(w, at - 0.68), h * 0.05, toX(w, 1.36), h * 0.95)
        ctx.fillStyle = '#17181a'
        for (const dx of [-0.68, -0.006, 0.67]) ctx.fillRect(toX(w, at + dx), h * 0.05, 3, h)
      }
      ctx.fillStyle = '#6d1518'
      ctx.fillRect(0, h * 0.64, w, h * 0.055)
      for (let i = 0; i < 320; i++) {
        const [x, y, length] = [random() * w, random() * h, h * (0.1 + random() * 0.4)]
        const drip = ctx.createLinearGradient(0, y, 0, y + length)
        drip.addColorStop(0, 'rgba(38, 30, 24, 0.35)')
        drip.addColorStop(1, 'rgba(38, 30, 24, 0)')
        ctx.fillStyle = drip
        ctx.fillRect(x, y, 1 + random() * 3, length)
      }
    }
    for (const [x, y, ww, hh] of windows(w, h)) {
      ctx.fillStyle = lit ? '#000000' : '#0b0c0d'
      ctx.fillRect(x - 5, y - 5, ww + 10, hh + 10)
      if (lit) fill(ctx, x, y, ww, hh, random, h * 0.062)
      else {
        ctx.fillStyle = '#050607'
        ctx.fillRect(x, y, ww, hh)
      }
    }
  }
  const [paint, light] = [false, true].map((lit) => createPicture(crowded ? 4096 : 2048, crowded ? 336 : 168, 27, paintSide(lit)))
  const side = new MeshStandardNodeMaterial({ map: paint, emissive: 0xffffff, emissiveMap: light, emissiveIntensity: 0.75, roughness: 0.38, metalness: 0.35, side: DoubleSide })
  for (const s of [-1, 1]) addMesh(target, new PlaneGeometry(length - 0.5, sideHeight), side, [s * (half + 0.004), sideTop - sideHeight / 2, -length / 2 - 0.2], [0, (s * Math.PI) / 2, 0])

  // 屋根の冷房装置と、床下の機器・台車
  for (const z of [-5, -12, -19]) addMesh(target, worldBox(1.5, 0.26, 2.6), grille, [0, top + 0.08, z])
  for (const z of [-2.8, -8, -11, -14.5, -21]) {
    const truck = z === -2.8 || z === -21
    addMesh(target, worldBox(truck ? 1.7 : 1.9, 0.42, truck ? 2.4 : 1.8), dark, [0, -0.58, z])
    if (!truck) continue
    for (const dz of [-0.9, 0.9]) addMesh(target, new CylinderGeometry(0.4, 0.4, 1.6, 28), grille, [0, -0.72, z + dz], [0, 0, Math.PI / 2])
  }
  mergeStatic(target)
  return target
}

/** ANM-47: 終電後の線路へ、乗客を詰め込んだまま入ってくる通勤電車。実在しない車両で、結末 lastTrain とも共有する。 */
export function createGhostTrain(library: SurfaceLibrary): ApproachingModel {
  const object = markDynamic(new Group())
  const target = createTrainCar(library, true)
  object.add(target)
  return {
    object,
    target,
    update(seconds) {
      object.visible = seconds !== null
      if (seconds === null) return
      // 霧の奥から現れ、速度を落としてホームの途中で止まる
      const { trainSeconds } = ANOMALY_TIMING
      const rest = 1 - clamp01(seconds / trainSeconds)
      target.position.z = -40 * rest * rest
    },
  }
}
