import { MeshBasicNodeMaterial, type Node, Vector2 } from 'three/webgpu'
import { exp, float, mix, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { createPicture, type Ctx, type Random } from '../textures.ts'

/** 写真の縦横の画素数 */
const FILM = { width: 1024, height: 1200 } as const
/** 頭骨の絵の画素数と、上顎の歯の下端・顎の付け根の高さ */
const SKULL = { width: 640, height: 800, bite: 556, hinge: 440 } as const

const gray = (level: number, alpha = 1): string => `rgba(${Math.round(level * 0.93)}, ${Math.round(level * 0.98)}, ${level}, ${alpha})`

/** 1本の骨。両端が膨らみ、縁は白く、芯は暗い。 */
function drawBone(ctx: Ctx, [x0, y0]: readonly [number, number], [x1, y1]: readonly [number, number], from: number, to: number, level = 200): void {
  const long = Math.hypot(x1 - x0, y1 - y0)
  const waist = Math.min(from, to) * 0.62
  ctx.save()
  ctx.translate(x0, y0)
  ctx.rotate(Math.atan2(y1 - y0, x1 - x0))
  ctx.beginPath()
  ctx.moveTo(0, -from)
  ctx.bezierCurveTo(long * 0.16, -from * 0.95, long * 0.24, -waist, long * 0.5, -waist)
  ctx.bezierCurveTo(long * 0.76, -waist, long * 0.84, -to * 0.95, long, -to)
  ctx.quadraticCurveTo(long + to * 0.7, 0, long, to)
  ctx.bezierCurveTo(long * 0.84, to * 0.95, long * 0.76, waist, long * 0.5, waist)
  ctx.bezierCurveTo(long * 0.24, waist, long * 0.16, from * 0.95, 0, from)
  ctx.quadraticCurveTo(-from * 0.7, 0, 0, -from)
  ctx.closePath()
  ctx.fillStyle = gray(level * 0.62, 0.92)
  ctx.fill()
  ctx.lineWidth = Math.max(waist * 0.5, 1)
  ctx.strokeStyle = gray(Math.min(level * 1.16, 255), 0.85)
  ctx.stroke()
  // 骨髄の通る、暗い芯
  ctx.beginPath()
  ctx.ellipse(long * 0.5, 0, long * 0.3, waist * 0.32, 0, 0, Math.PI * 2)
  ctx.fillStyle = gray(level * 0.3, 0.55)
  ctx.fill()
  ctx.restore()
}

/** 指の節の長さ（先へ3つ）・掌の骨の長さ・開き。小指側から順に、最後は親指 */
const FINGERS = [
  { palm: 0.5, joints: [0.32, 0.2, 0.17], fan: -0.3 },
  { palm: 0.57, joints: [0.41, 0.27, 0.19], fan: -0.12 },
  { palm: 0.62, joints: [0.44, 0.3, 0.2], fan: 0.02 },
  { palm: 0.64, joints: [0.4, 0.24, 0.18], fan: 0.17 },
  { palm: 0.42, joints: [0.33, 0.26], fan: 0.85 },
] as const

/** 骨の手。wrist から heading の向きへ伸び、size は掌から指先までの約6割の長さ。hook は、先の節ほど内へ折れる強さ。 */
function drawHand(ctx: Ctx, wrist: readonly [number, number], heading: number, size: number, side: 1 | -1, hook: number, spread = 1): void {
  const go = ([x, y]: readonly [number, number], angle: number, long: number): readonly [number, number] => [x + Math.cos(angle) * long, y + Math.sin(angle) * long]
  // 手首の小さな骨
  for (let i = 0; i < 8; i++) {
    const [row, column] = [Math.floor(i / 4), (i % 4) - 1.5]
    const [x, y] = go(go(wrist, heading, size * (0.05 + row * 0.12)), heading + Math.PI / 2, column * size * 0.105)
    ctx.beginPath()
    ctx.ellipse(x, y, size * 0.066, size * 0.056, heading + i, 0, Math.PI * 2)
    ctx.fillStyle = gray(128, 0.9)
    ctx.fill()
    ctx.lineWidth = size * 0.014
    ctx.strokeStyle = gray(222, 0.8)
    ctx.stroke()
  }
  for (const [i, { palm, joints, fan }] of FINGERS.entries()) {
    let angle = heading + side * fan * spread
    let from = go(go(wrist, heading, size * (i === 4 ? 0.06 : 0.2)), heading + Math.PI / 2, side * (i - 1.6) * size * 0.1)
    let to = go(from, angle, size * palm)
    drawBone(ctx, from, to, size * 0.046, size * 0.052, 196)
    for (const [k, joint] of joints.entries()) {
      // 折れた節は、手前を向くぶん短く、濃く写る
      angle += side * hook * (i === 4 ? 0.3 : 0.16 + k * 0.13) * (i % 2 ? 0.8 : 1.15)
      from = go(to, angle, size * 0.024)
      to = go(from, angle, size * joint * (1 - hook * 0.16 * k))
      drawBone(ctx, from, to, size * (0.046 - k * 0.007), size * (0.04 - k * 0.009), 206 + k * 12)
    }
  }
}

/** 頭骨の、上顎の歯までの部分。 */
function paintCranium(ctx: Ctx, w: number, _h: number, random: Random): void {
  const c = w / 2
  const { bite } = SKULL
  const outline = (): void => {
    ctx.beginPath()
    ctx.moveTo(c - 150, bite - 40)
    ctx.bezierCurveTo(c - 176, 480, c - 214, 450, c - 226, 392)
    ctx.bezierCurveTo(c - 244, 330, c - 262, 290, c - 256, 214)
    ctx.bezierCurveTo(c - 244, 78, c - 130, 24, c, 24)
    ctx.bezierCurveTo(c + 130, 24, c + 244, 78, c + 256, 214)
    ctx.bezierCurveTo(c + 262, 290, c + 244, 330, c + 226, 392)
    ctx.bezierCurveTo(c + 214, 450, c + 176, 480, c + 150, bite - 40)
    ctx.quadraticCurveTo(c, bite, c - 150, bite - 40)
    ctx.closePath()
  }
  outline()
  const bone = ctx.createRadialGradient(c, 220, 40, c, 260, 330)
  for (const [at, level] of [[0, 92], [0.55, 112], [0.8, 158], [1, 214]] as const) bone.addColorStop(at, gray(level, 0.95))
  ctx.fillStyle = bone
  ctx.fill()
  ctx.save()
  outline()
  ctx.clip()
  // 骨の厚みのムラと、内側を走る血管の溝
  for (let i = 0; i < 260; i++) {
    const [x, y, r] = [random() * w, 20 + random() * 520, 12 + random() * 46]
    const spot = ctx.createRadialGradient(x, y, 0, x, y, r)
    const level = random() < 0.5 ? 40 : 220
    spot.addColorStop(0, gray(level, 0.055))
    spot.addColorStop(1, gray(level, 0))
    ctx.fillStyle = spot
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  ctx.lineCap = 'round'
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = gray(48, 0.28)
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(c + s * (214 - i * 6), 300 - i * 12)
      ctx.quadraticCurveTo(c + s * (170 - i * 20), 180 - i * 12, c + s * (70 + i * 22), 70 + i * 22)
      ctx.stroke()
    }
  }
  ctx.restore()
  ctx.lineWidth = 9
  ctx.strokeStyle = gray(236, 0.85)
  outline()
  ctx.stroke()
  // 頬骨の弓と、眉の上の隆起
  for (const s of [-1, 1]) {
    ctx.strokeStyle = gray(226, 0.7)
    ctx.lineWidth = 20
    ctx.beginPath()
    ctx.moveTo(c + s * 232, 356)
    ctx.quadraticCurveTo(c + s * 226, 420, c + s * 128, 440)
    ctx.stroke()
    ctx.lineWidth = 16
    ctx.beginPath()
    ctx.moveTo(c + s * 30, 262)
    ctx.quadraticCurveTo(c + s * 116, 216, c + s * 210, 274)
    ctx.stroke()
  }
  // 眼窩。奥ほど暗く、縁だけが白い
  for (const s of [-1, 1]) {
    const [x, y] = [c + s * 112, 326]
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(s * 0.12)
    const socket = ctx.createRadialGradient(0, 4, 10, 0, 0, 84)
    socket.addColorStop(0, gray(1, 1))
    socket.addColorStop(0.72, gray(8, 1))
    socket.addColorStop(1, gray(46, 0.96))
    ctx.fillStyle = socket
    ctx.beginPath()
    ctx.ellipse(0, 0, 78, 68, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.lineWidth = 9
    ctx.strokeStyle = gray(240, 0.9)
    ctx.stroke()
    ctx.restore()
  }
  // 鼻の穴と、中の仕切り
  ctx.beginPath()
  ctx.moveTo(c, 362)
  ctx.bezierCurveTo(c - 26, 384, c - 50, 428, c - 42, 456)
  ctx.quadraticCurveTo(c - 20, 474, c, 458)
  ctx.quadraticCurveTo(c + 20, 474, c + 42, 456)
  ctx.bezierCurveTo(c + 50, 428, c + 26, 384, c, 362)
  ctx.fillStyle = gray(6, 0.98)
  ctx.fill()
  ctx.lineWidth = 7
  ctx.strokeStyle = gray(226, 0.8)
  ctx.stroke()
  ctx.lineWidth = 5
  ctx.strokeStyle = gray(150, 0.8)
  ctx.beginPath()
  ctx.moveTo(c + 2, 372)
  ctx.lineTo(c - 2, 456)
  ctx.stroke()
  drawTeeth(ctx, c, bite - 4, 1)
}

/** 横一列の歯。way は、歯茎から伸びる向き（1 で下、-1 で上） */
function drawTeeth(ctx: Ctx, c: number, edge: number, way: 1 | -1): void {
  const widths = [27, 23, 24, 25, 25, 28]
  for (const s of [-1, 1]) {
    let x = 0
    for (const [i, wide] of widths.entries()) {
      const long = [54, 48, 56, 44, 40, 36][i]
      const rise = i ** 2 * 1.2
      const left = s > 0 ? c + x : c - x - wide
      const top = way > 0 ? edge - long - rise : edge + rise
      ctx.beginPath()
      ctx.roundRect(left + 1.5, top, wide - 3, long, [8, 8, 8, 8])
      ctx.fillStyle = gray(240, 0.95)
      ctx.fill()
      // 歯の根と、中の神経
      ctx.beginPath()
      const root = way > 0 ? top : top + long
      ctx.moveTo(left + 4, root)
      ctx.quadraticCurveTo(left + wide / 2, root - way * 62, left + wide - 4, root)
      ctx.fillStyle = gray(196, 0.75)
      ctx.fill()
      ctx.fillStyle = gray(70, 0.6)
      ctx.fillRect(left + wide / 2 - 1.5, way > 0 ? top - 24 : top + long * 0.4, 3, long * 0.6 + 20)
      x += wide
    }
  }
}

/** 下顎。 */
function paintJaw(ctx: Ctx, w: number, _h: number): void {
  const c = w / 2
  const { bite, hinge } = SKULL
  ctx.beginPath()
  ctx.moveTo(c - 214, hinge - 30)
  ctx.bezierCurveTo(c - 216, hinge + 90, c - 196, 620, c - 158, 668)
  ctx.bezierCurveTo(c - 110, 724, c - 60, 748, c, 748)
  ctx.bezierCurveTo(c + 60, 748, c + 110, 724, c + 158, 668)
  ctx.bezierCurveTo(c + 196, 620, c + 216, hinge + 90, c + 214, hinge - 30)
  ctx.lineTo(c + 172, hinge)
  ctx.bezierCurveTo(c + 166, 540, c + 152, 590, c + 138, 606)
  ctx.quadraticCurveTo(c, 634, c - 138, 606)
  ctx.bezierCurveTo(c - 152, 590, c - 166, 540, c - 172, hinge)
  ctx.closePath()
  const bone = ctx.createLinearGradient(0, 580, 0, 750)
  bone.addColorStop(0, gray(120, 0.95))
  bone.addColorStop(0.75, gray(150, 0.95))
  bone.addColorStop(1, gray(228, 0.95))
  ctx.fillStyle = bone
  ctx.fill()
  ctx.lineWidth = 8
  ctx.strokeStyle = gray(232, 0.8)
  ctx.stroke()
  drawTeeth(ctx, c, bite + 6, -1)
}

/** 片側の肋骨の通り道。i は上からの番号、t は背骨から脇を回って前へ来るまで（0〜1） */
function ribPoint(i: number, t: number, side: 1 | -1): readonly [number, number] {
  const { width } = FILM
  const wide = 250 + 150 * Math.min(i / 4.5, 1) ** 0.7
  const top = 216 + i * 78
  const a = t * Math.PI
  // 背中側はなだらかに下がり、脇で折り返して、前側はさらに下へ回り込む
  return [width / 2 + side * (44 + Math.sin(a * 0.78) ** 0.9 * wide), top + 34 * Math.sin(t * 2.4) + t ** 2.1 * (150 + i * 9)]
}

/** 正面から撮った胸。黒い肺の上に、肋骨・鎖骨・背骨・心臓の影が重なる。 */
function paintChest(ctx: Ctx, w: number, h: number, random: Random): void {
  ctx.fillStyle = gray(5)
  ctx.fillRect(0, 0, w, h)
  const c = w / 2
  const soft = (blur: number, level: number, alpha: number, trace: () => void): void => {
    ctx.save()
    ctx.filter = `blur(${blur}px)`
    ctx.fillStyle = gray(level, alpha)
    ctx.beginPath()
    trace()
    ctx.fill()
    ctx.restore()
  }
  // 体の輪郭
  soft(16, 78, 1, () => {
    ctx.moveTo(c - 108, -40)
    ctx.bezierCurveTo(c - 118, 90, c - 330, 96, c - 560, 170)
    ctx.lineTo(c - 560, 520)
    ctx.bezierCurveTo(c - 470, 560, c - 452, 900, c - 462, h + 40)
    ctx.lineTo(c + 462, h + 40)
    ctx.bezierCurveTo(c + 452, 900, c + 470, 560, c + 560, 520)
    ctx.lineTo(c + 560, 170)
    ctx.bezierCurveTo(c + 330, 96, c + 118, 90, c + 108, -40)
  })
  // 空気を含んで黒く写る肺
  for (const s of [-1, 1] as const) {
    for (const [blur, level, alpha] of [[14, 14, 0.95], [40, 9, 0.6]] as const) {
      soft(blur, level, alpha, () => {
        ctx.moveTo(c + s * 80, 250)
        ctx.bezierCurveTo(c + s * 130, 150, c + s * 270, 158, c + s * 330, 300)
        ctx.bezierCurveTo(c + s * 404, 480, c + s * 420, 780, c + s * 412, 948)
        ctx.quadraticCurveTo(c + s * 270, s < 0 ? 800 : 850, c + s * 96, s < 0 ? 890 : 930)
        ctx.closePath()
      })
    }
  }
  // 心臓と大血管。向かって右へ張り出す
  soft(20, 150, 0.86, () => {
    ctx.moveTo(c - 66, 330)
    ctx.bezierCurveTo(c - 96, 500, c - 128, 640, c - 104, 900)
    ctx.lineTo(c + 250, 920)
    ctx.bezierCurveTo(c + 268, 760, c + 150, 620, c + 92, 520)
    ctx.quadraticCurveTo(c + 112, 400, c + 62, 330)
  })
  // 横隔膜の下は白い
  soft(12, 172, 0.9, () => {
    ctx.moveTo(-20, h + 20)
    ctx.lineTo(-20, 1010)
    ctx.quadraticCurveTo(c - 380, 990, c - 372, 962)
    ctx.quadraticCurveTo(c - 240, 806, c - 60, 910)
    ctx.quadraticCurveTo(c + 40, 940, c + 110, 940)
    ctx.quadraticCurveTo(c + 260, 850, c + 372, 990)
    ctx.quadraticCurveTo(c + 380, 1020, w + 20, 1030)
    ctx.lineTo(w + 20, h + 20)
  })
  // 肺の中の血管
  ctx.lineCap = 'round'
  const branch = (x: number, y: number, heading: number, width: number): void => {
    for (let i = 0; i < 7 && width > 0.8; i++) {
      const [nx, ny] = [x + Math.cos(heading) * 26, y + Math.sin(heading) * 26]
      ctx.strokeStyle = gray(150, 0.16 + width * 0.012)
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(nx, ny)
      ctx.stroke()
      ;[x, y] = [nx, ny]
      heading += (random() - 0.5) * 0.5
      width *= 0.84
      if (random() < 0.42) branch(x, y, heading + (random() < 0.5 ? -0.7 : 0.7), width * 0.75)
    }
  }
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) branch(c + s * 92, 520 + i * 14, (s > 0 ? 0 : Math.PI) + s * (-0.9 + i * 0.26), 9 + random() * 6)
  // 背骨
  for (let i = 0; i < 15; i++) {
    const y = 20 + i * 80
    ctx.fillStyle = gray(178, 0.42)
    ctx.beginPath()
    ctx.roundRect(c - 46, y, 92, 62, 12)
    ctx.fill()
    ctx.strokeStyle = gray(224, 0.34)
    ctx.lineWidth = 5
    ctx.stroke()
    ctx.fillStyle = gray(226, 0.3)
    ctx.beginPath()
    ctx.ellipse(c, y + 42, 9, 20, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  // 肋骨。背中側は濃く、前側は淡い
  for (const s of [-1, 1] as const) {
    for (let i = 0; i < 10; i++) {
      const trace = (from: number, to: number, shift: number): void => {
        ctx.beginPath()
        for (let k = 0; k <= 40; k++) {
          const [x, y] = ribPoint(i, from + ((to - from) * k) / 40, s)
          if (k === 0) ctx.moveTo(x, y + shift)
          else ctx.lineTo(x, y + shift)
        }
        ctx.stroke()
      }
      ctx.lineCap = 'butt'
      for (const [from, to, body, rim] of [[0, 0.62, 0.34, 0.5], [0.62, 0.94, 0.2, 0.28]] as const) {
        ctx.strokeStyle = gray(188, body)
        ctx.lineWidth = 30
        trace(from, to, 0)
        ctx.strokeStyle = gray(232, rim)
        ctx.lineWidth = 4
        for (const shift of [-14, 14]) trace(from, to, shift)
      }
    }
    // 肩甲骨の縁・鎖骨・腕の付け根
    ctx.strokeStyle = gray(190, 0.3)
    ctx.lineWidth = 9
    ctx.beginPath()
    ctx.moveTo(c + s * 384, 236)
    ctx.quadraticCurveTo(c + s * 330, 460, c + s * 404, 560)
    ctx.lineTo(c + s * 470, 300)
    ctx.stroke()
    drawBone(ctx, [c + s * 486, 286], [c + s * 560, 700], 58, 40, 172)
    ctx.beginPath()
    ctx.ellipse(c + s * 470, 268, 62, 58, 0, 0, Math.PI * 2)
    ctx.fillStyle = gray(150, 0.8)
    ctx.fill()
    ctx.strokeStyle = gray(222, 0.7)
    ctx.lineWidth = 7
    ctx.stroke()
    ctx.lineCap = 'round'
    for (const [wide, level, alpha] of [[34, 190, 0.6], [8, 236, 0.4]] as const) {
      ctx.strokeStyle = gray(level, alpha)
      ctx.lineWidth = wide
      ctx.beginPath()
      ctx.moveTo(c + s * 62, 262)
      ctx.bezierCurveTo(c + s * 160, 276, c + s * 250, 150, c + s * 426, 186)
      ctx.stroke()
    }
  }
  // 向きを示す印
  ctx.fillStyle = gray(236)
  ctx.font = '800 54px Arial, sans-serif'
  ctx.fillText('R', 44, 84)
  // 粒子
  for (let i = 0; i < 26000; i++) {
    ctx.fillStyle = gray(random() < 0.5 ? 0 : 255, 0.05)
    ctx.fillRect(random() * w, random() * h, 2, 2)
  }
}

/** 胸の中から伸びて、肋骨を掴む両手。 */
function paintGrip(ctx: Ctx, w: number, h: number): void {
  const c = w / 2
  for (const s of [-1, 1] as const) {
    const wrist = [c + s * 236, 846] as const
    const heading = -Math.PI / 2 + s * 0.06
    drawBone(ctx, [c + s * 176, h + 60], [wrist[0] - 20, wrist[1]], 40, 32, 190)
    drawBone(ctx, [c + s * 250, h + 60], [wrist[0] + 28, wrist[1]], 32, 34, 190)
    drawHand(ctx, wrist, heading, 292, s > 0 ? -1 : 1, 0.75, 1.15)
  }
}

export interface ChestFilm {
  material: MeshBasicNodeMaterial
  /** hands・skull は、胸の中からせり上がる度合い（0〜1）。pull は、掴んだ肋骨を内から揺さぶる強さ（-1〜1）、jaw は口の開き */
  set(state: { hands: number; skull: number; pull: number; jaw: number }): void
}

/** ANM-81: 胸のレントゲン写真。普段は、ただの胸の写真。lit は、裏から当てる灯の強さ。 */
export function createChestFilm(lit: number): ChestFilm {
  const chest = createPicture(FILM.width, FILM.height, 810, paintChest)
  const grip = createPicture(FILM.width, FILM.height, 811, paintGrip)
  const cranium = createPicture(SKULL.width, SKULL.height, 812, paintCranium)
  const jaw = createPicture(SKULL.width, SKULL.height, 813, paintJaw)
  const [hands, skull, pull, open] = [uniform(0), uniform(0), uniform(0), uniform(0)]
  const at = uv()
  // 掴まれた所の肋骨が、内から引かれて歪む
  const near = (x: number): Node<'float'> => exp(at.sub(vec2(x, 0.5)).mul(vec2(5.5, 4.6)).length().pow(2).negate())
  const bent = at.add(vec2(near(0.27).sub(near(0.73)).mul(pull).mul(0.022), near(0.27).add(near(0.73)).mul(pull).mul(0.03)))
  const base = texture(chest, bent).rgb
  const rise = float(1).sub(hands).mul(0.5)
  const held = texture(grip, bent.add(vec2(0, rise)))
  const palms = held.a.mul(smoothstep(0, 0.25, hands)).mul(smoothstep(-0.02, 0.02, bent.y.add(rise)))
  // 頭骨は、背骨の前へせり上がる
  const seat = vec2(0.5, skull.mul(0.36).add(0.2))
  const q = at.sub(seat).div(vec2(0.42, 0.42 * (FILM.width / FILM.height) * (SKULL.height / SKULL.width))).add(0.5)
  const inside = (p: typeof q) => smoothstep(0, 0.01, p.x).mul(smoothstep(1, 0.99, p.x)).mul(smoothstep(0, 0.01, p.y)).mul(smoothstep(1, 0.99, p.y))
  const lower = q.add(vec2(0, open.mul(0.13)))
  const [upperBone, lowerBone] = [texture(cranium, q), texture(jaw, lower)]
  const shown = smoothstep(0, 0.5, skull)
  const jawMask = lowerBone.a.mul(inside(lower)).mul(shown)
  const skullMask = upperBone.a.mul(inside(q)).mul(shown)
  const withHands = mix(base, base.mul(0.24).add(held.rgb.mul(0.92)), palms)
  const withJaw = mix(withHands, withHands.mul(0.1).add(lowerBone.rgb.mul(0.95)), jawMask)
  const seen = mix(withJaw, withJaw.mul(0.05).add(upperBone.rgb), skullMask)
  const material = new MeshBasicNodeMaterial()
  material.colorNode = seen.mul(vec3(0.82, 0.95, 1)).add(vec3(0.004, 0.007, 0.01)).mul(lit)
  return {
    material,
    set(state) {
      hands.value = state.hands
      skull.value = state.skull
      pull.value = state.pull
      open.value = state.jaw
    },
  }
}

type Point = readonly [number, number]
interface Stance {
  /** 頭の傾きと、肩からのずれ */
  tilt: number
  head: Point
  /** 肘・手首の位置（肩からの px）と、手の向き。右腕・左腕の順 */
  arms: readonly { elbow: Point; wrist: Point; heading: number; size: number }[]
  /** 膝・足首の、腰からの位置 */
  legs: readonly { knee: Point; ankle: Point }[]
  jaw: number
}

/** 壁の中に立つ骨の、3つの姿。横を向いて立つ・こちらを向く・壁の内側へ両手を付く */
const STANCES: readonly Stance[] = [
  { tilt: -0.34, head: [-16, 0], arms: [{ elbow: [-34, 150], wrist: [-26, 290], heading: 1.6, size: 60 }, { elbow: [34, 152], wrist: [44, 290], heading: 1.5, size: 60 }], legs: [{ knee: [-34, 214], ankle: [-40, 420] }, { knee: [34, 214], ankle: [38, 420] }], jaw: 0 },
  { tilt: 0.3, head: [12, 2], arms: [{ elbow: [-52, 140], wrist: [-76, 270], heading: 1.9, size: 62 }, { elbow: [60, 122], wrist: [84, 6], heading: -1.4, size: 78 }], legs: [{ knee: [-40, 214], ankle: [-52, 420] }, { knee: [34, 214], ankle: [46, 420] }], jaw: 0.35 },
  { tilt: 0.04, head: [0, 14], arms: [{ elbow: [-70, 88], wrist: [-78, -52], heading: -1.72, size: 104 }, { elbow: [70, 84], wrist: [82, -66], heading: -1.42, size: 108 }], legs: [{ knee: [-38, 214], ankle: [-44, 420] }, { knee: [38, 214], ankle: [42, 420] }], jaw: 1 },
]
/** 骨の絵の、1つの姿の幅と高さ（px）と、実寸の高さ（m） */
const FIGURE = { width: 512, height: 1024, tall: 2.1 } as const

function paintStances(ctx: Ctx): void {
  const [cranium, jaw] = [paintCranium, paintJaw].map((paint) => {
    const canvas = document.createElement('canvas')
    canvas.width = SKULL.width
    canvas.height = SKULL.height
    const own = canvas.getContext('2d')
    if (!own) throw new Error('Canvas 2D が使えません')
    paint(own, SKULL.width, SKULL.height, () => 0.5)
    return canvas
  })
  for (const [i, { tilt, head, arms, legs, jaw: open }] of STANCES.entries()) {
    ctx.save()
    ctx.translate(FIGURE.width * (i + 0.5), 0)
    const [shoulderY, hipY] = [268, 560]
    // 背骨と骨盤
    for (let k = 0; k < 20; k++) {
      const y = 226 + k * 17.5
      ctx.fillStyle = gray(150, 0.9)
      ctx.strokeStyle = gray(226, 0.7)
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.roundRect(-9 - k * 0.35, y, 18 + k * 0.7, 13, 4)
      ctx.fill()
      ctx.stroke()
      drawBone(ctx, [-16 - k * 0.3, y + 7], [16 + k * 0.3, y + 7], 2.2, 2.2, 190)
    }
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(s * 10, hipY - 8)
      ctx.bezierCurveTo(s * 30, hipY - 44, s * 78, hipY - 56, s * 80, hipY - 18)
      ctx.bezierCurveTo(s * 80, hipY + 16, s * 56, hipY + 22, s * 52, hipY + 50)
      ctx.quadraticCurveTo(s * 34, hipY + 78, s * 12, hipY + 56)
      ctx.quadraticCurveTo(s * 34, hipY + 26, s * 10, hipY - 8)
      ctx.fillStyle = gray(140, 0.85)
      ctx.fill()
      ctx.strokeStyle = gray(232, 0.85)
      ctx.lineWidth = 4
      ctx.stroke()
      // 肋骨
      for (let k = 0; k < 11; k++) {
        const [y, wide] = [264 + k * 17, 40 + 36 * Math.min(k / 5, 1) ** 0.6 - Math.max(k - 7, 0) * 5]
        ctx.lineWidth = 6
        ctx.strokeStyle = gray(206, 0.8)
        ctx.beginPath()
        ctx.moveTo(s * 9, y)
        ctx.bezierCurveTo(s * wide * 0.8, y - 14, s * wide * 1.16, y + 12, s * wide, y + 30)
        if (k < 8) ctx.quadraticCurveTo(s * wide * 0.7, y + 46, s * 8, y + 34)
        ctx.stroke()
      }
      drawBone(ctx, [s * 8, shoulderY - 8], [s * 82, shoulderY - 14], 5, 6, 214)
    }
    for (const [k, { knee, ankle }] of legs.entries()) {
      const hip: Point = [k ? 58 : -58, hipY + 26]
      const [kneeAt, ankleAt]: Point[] = [[knee[0] * 1.15, hipY + knee[1]], [ankle[0] * 1.1, hipY + ankle[1]]]
      drawBone(ctx, hip, kneeAt, 14, 15, 206)
      drawBone(ctx, kneeAt, ankleAt, 14, 9, 206)
      drawBone(ctx, [kneeAt[0] + (k ? 12 : -12), kneeAt[1] + 6], [ankleAt[0] + (k ? 11 : -11), ankleAt[1]], 5, 5, 190)
      for (let toe = 0; toe < 5; toe++) drawBone(ctx, [ankleAt[0] + (toe - 2) * 5, ankleAt[1] + 12], [ankleAt[0] + (toe - 2) * 9 + (k ? 8 : -8), ankleAt[1] + 42], 4, 3, 200)
    }
    for (const [k, { elbow, wrist, heading, size }] of arms.entries()) {
      const s = k ? 1 : -1
      const shoulder: Point = [s * 84, shoulderY - 6]
      const [elbowAt, wristAt]: Point[] = [elbow, wrist].map(([x, y]): Point => [shoulder[0] + x, shoulder[1] + y])
      drawBone(ctx, shoulder, elbowAt, 12, 10, 208)
      drawBone(ctx, [elbowAt[0] - 4, elbowAt[1]], [wristAt[0] - 6, wristAt[1]], 7, 7, 206)
      drawBone(ctx, [elbowAt[0] + 5, elbowAt[1]], [wristAt[0] + 6, wristAt[1]], 7, 6, 206)
      drawHand(ctx, wristAt, heading, size, heading < 0 ? (s > 0 ? -1 : 1) : s > 0 ? 1 : -1, 0.12)
    }
    ctx.translate(head[0], 236 + head[1])
    ctx.rotate(tilt)
    ctx.scale(0.235, 0.235)
    ctx.drawImage(jaw, -SKULL.width / 2, -SKULL.height + 40 + open * 74)
    ctx.drawImage(cranium, -SKULL.width / 2, -SKULL.height + 40)
    ctx.restore()
  }
}

export interface WallBones {
  /** 壁に重ねる面の大きさ（m） */
  size: readonly [width: number, height: number]
  material: MeshBasicNodeMaterial
  /** stance は姿の番号。level は明るさ（0 で消える）、drift は、面の中でのずれ */
  set(state: { stance: number; level: number; drift: number }): void
}

/** ANM-81: 放置した後、自室の壁に透けて見える骨。壁の紙の裏から、青白く光る。 */
export function createWallBones(): WallBones {
  const map = createPicture(FIGURE.width * STANCES.length, FIGURE.height, 814, paintStances)
  const [stance, level] = [uniform(0), uniform(0)]
  const drift = uniform(new Vector2())
  const at = uv().add(drift)
  const column = at.x.clamp(0.004, 0.996).add(stance).div(STANCES.length)
  const bones = texture(map, vec2(column, at.y))
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  // 骨の周りには、体の厚みが淡く写る
  const flesh = exp(uv().sub(vec2(0.5, 0.5)).mul(vec2(3.1, 1.9)).length().pow(4).negate())
  material.colorNode = vec3(0.5, 0.78, 1).mul(bones.rgb.mul(bones.a).mul(1.5).add(flesh.mul(0.035))).mul(level)
  material.opacityNode = smoothstep(0, 0.02, level).mul(bones.a.mul(0.75).add(flesh.mul(0.45)))
  return {
    size: [FIGURE.tall * (FIGURE.width / FIGURE.height), FIGURE.tall],
    material,
    set(state) {
      stance.value = state.stance
      level.value = state.level
      drift.value.set(state.drift, 0)
    },
  }
}
