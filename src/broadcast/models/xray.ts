import { MeshBasicNodeMaterial, type Node, type Texture } from 'three/webgpu'
import { mix, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { createPicture, type Ctx, type Random } from '../textures.ts'

/** 写真の縦横の画素数 */
const FILM = { width: 1024, height: 1200 } as const

type Point = readonly [number, number]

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

/** 心臓の形。握られて、指の当たる所がくびれている。大きさは FILM の画素 */
function traceHeart(ctx: Ctx): void {
  ctx.beginPath()
  ctx.moveTo(520, 470)
  ctx.bezierCurveTo(450, 500, 418, 570, 420, 640)
  ctx.quadraticCurveTo(448, 690, 418, 742)
  ctx.bezierCurveTo(424, 850, 540, 930, 640, 940)
  ctx.bezierCurveTo(740, 944, 800, 890, 796, 812)
  ctx.quadraticCurveTo(752, 760, 772, 700)
  ctx.bezierCurveTo(756, 600, 700, 500, 628, 470)
  ctx.quadraticCurveTo(575, 448, 520, 470)
  ctx.closePath()
}

/** 握られた心臓と、上へ抜ける血管 */
function paintHeart(ctx: Ctx): void {
  ctx.lineCap = 'round'
  const curve = ([from, bend, to]: readonly [Point, Point, Point]): void => {
    ctx.beginPath()
    ctx.moveTo(from[0], from[1])
    ctx.quadraticCurveTo(bend[0], bend[1], to[0], to[1])
    ctx.stroke()
  }
  for (const [path, wide] of [[[[566, 490], [548, 400], [600, 330]], 62], [[[618, 486], [650, 420], [724, 400]], 46], [[[508, 500], [488, 420], [484, 330]], 40]] as const) {
    for (const [extra, level, alpha] of [[8, 232, 0.5], [0, 150, 0.9]] as const) {
      ctx.strokeStyle = gray(level, alpha)
      ctx.lineWidth = wide + extra
      curve(path)
    }
  }
  traceHeart(ctx)
  const flesh = ctx.createRadialGradient(600, 700, 40, 600, 710, 250)
  for (const [at, level] of [[0, 78], [0.6, 100], [1, 168]] as const) flesh.addColorStop(at, gray(level, 0.94))
  ctx.fillStyle = flesh
  ctx.fill()
  ctx.strokeStyle = gray(236, 0.75)
  ctx.lineWidth = 6
  ctx.stroke()
  // 表面を走る血管
  ctx.lineWidth = 5
  ctx.strokeStyle = gray(222, 0.5)
  for (const path of [[[560, 480], [600, 660], [704, 880]], [[590, 600], [520, 700], [500, 830]], [[640, 740], [700, 740], [752, 660]]] as const) curve(path)
}

/** 下から伸びて、心臓を握る手の骨。指は両側から回り込む。 */
function paintHand(ctx: Ctx, _w: number, h: number): void {
  // 腕と手首
  drawBone(ctx, [596, h + 60], [604, 1108], 30, 30, 200)
  drawBone(ctx, [684, h + 60], [676, 1110], 26, 28, 200)
  for (let i = 0; i < 8; i++) {
    ctx.beginPath()
    ctx.ellipse(588 + (i % 4) * 34, i < 4 ? 1082 : 1052, 19, 16, i, 0, Math.PI * 2)
    ctx.fillStyle = gray(140, 0.95)
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = gray(236, 0.9)
    ctx.stroke()
  }
  // 掌の骨と指。小指から人差し指までが左と正面から、親指が右から回り込む
  const fingers: readonly (readonly Point[])[] = [
    [[592, 1034], [474, 930], [392, 850], [386, 764], [438, 706]],
    [[616, 1032], [532, 898], [452, 776], [456, 668], [520, 620]],
    [[642, 1032], [608, 886], [570, 738], [574, 618], [622, 556]],
    [[668, 1034], [686, 890], [694, 750], [680, 636], [640, 580]],
    [[690, 1050], [800, 950], [848, 836], [772, 742]],
  ]
  for (const joints of fingers) {
    for (let k = 0; k + 1 < joints.length; k++) {
      const [[x0, y0], [x1, y1]] = [joints[k], joints[k + 1]]
      // 節の間は、軟骨の分だけ空く
      const gap = 7 / Math.hypot(x1 - x0, y1 - y0)
      drawBone(ctx, [x0 + (x1 - x0) * gap, y0 + (y1 - y0) * gap], [x1 - (x1 - x0) * gap, y1 - (y1 - y0) * gap], 17 - k * 2.2, 16 - k * 2.6, 218 + k * 8)
    }
  }
}

/** ANM-81: 手の骨と、握られた心臓 */
function paintGrip(ctx: Ctx, w: number, h: number): void {
  paintHeart(ctx)
  paintHand(ctx, w, h)
}

/** 指を開いて、下から伸びてくる手の骨 */
function paintOpenHand(ctx: Ctx, _w: number, h: number): void {
  drawBone(ctx, [600, h + 60], [606, 1116], 30, 30, 200)
  drawBone(ctx, [684, h + 60], [674, 1116], 26, 28, 200)
  drawHand(ctx, [640, 1104], -Math.PI / 2, 330, 1, 0.35, 1.25)
}

export interface ChestFilm {
  material: MeshBasicNodeMaterial
  /** gripped なら、手の骨が、心臓を握っている */
  set(gripped: boolean): void
}

/** ANM-81: 胸のレントゲン写真。普段は、ただの胸の写真。lit は、裏から当てる灯の強さ。 */
export function createChestFilm(lit: number): ChestFilm {
  const chest = createPicture(FILM.width, FILM.height, 810, paintChest)
  const grip = createPicture(FILM.width, FILM.height, 811, paintGrip)
  const shown = uniform(0)
  const at = uv()
  // ほかの骨と同じ淡さで、重ねて写す
  const held = texture(grip, at)
  const base = texture(chest, at).rgb
  const seen = mix(base, base.mul(0.35).add(held.rgb.mul(0.72)), held.a.mul(shown))
  const material = new MeshBasicNodeMaterial()
  material.colorNode = seen.mul(vec3(0.82, 0.95, 1)).add(vec3(0.004, 0.007, 0.01)).mul(lit)
  return {
    material,
    set(gripped) {
      shown.value = gripped ? 1 : 0
    },
  }
}

export interface OwnFilm {
  material: MeshBasicNodeMaterial
  /**
   * shot は何枚目の写真か（0: 手はまだない・1: 手が下から入る・2: 心臓の真下・3: 握っている）、level は明るさ、
   * beat は心臓の膨らみ、squeeze は握る強さ、near は心臓への寄り（どれも 0〜1）
   */
  set(state: { shot: number; level: number; beat: number; squeeze: number; near: number }): void
}

/** ANM-81 の結末: テレビの画面に映る、自分の胸の写真。1枚ごとに、手の骨が心臓へ近づく。at は、画面の中の位置（左上が原点） */
export function createOwnFilm(aspect: number): OwnFilm {
  const [chest, heart, open, closed] = ([[816, paintChest], [817, paintHeart], [818, paintOpenHand], [819, paintHand]] as const).map(([seed, paint]) => createPicture(FILM.width, FILM.height, seed, paint))
  const [level, beat, squeeze, near, reach, held, here] = [uniform(0), uniform(0), uniform(0), uniform(0), uniform(0), uniform(0), uniform(0)]
  // 心臓の真ん中（写真の uv）
  const middle = vec2(0.586, 0.415)
  const flat = vec2(uv().x.sub(0.5).mul(aspect * (FILM.height / FILM.width)).add(0.5), uv().y)
  const at = flat.sub(middle).div(near.mul(0.75).add(1)).add(middle)
  const frame = smoothstep(0, 0.006, at.x).mul(smoothstep(1, 0.994, at.x))
  const inside = (p: Node<'vec2'>): Node<'float'> => step(0, p.x).mul(step(p.x, 1)).mul(step(0, p.y)).mul(step(p.y, 1))
  const layer = (map: Texture, p: Node<'vec2'>): Node<'vec4'> => {
    const seen = texture(map, p)
    return vec4(seen.rgb, seen.a.mul(inside(p)))
  }
  const over = (base: Node<'vec3'>, top: Node<'vec4'>): Node<'vec3'> => mix(base, base.mul(0.35).add(top.rgb.mul(0.72)), top.a)
  // 握られるたびに、心臓はくびれ、指は中へ食い込む
  const round = at.sub(middle)
  const pumped = round.div(beat.mul(0.075).add(1)).div(squeeze.mul(-0.14).add(1))
  const grasp = round.div(squeeze.mul(-0.09).add(1)).add(middle)
  let seen: Node<'vec3'> = texture(chest, at).rgb
  seen = over(seen, layer(heart, pumped.add(middle)))
  const coming = layer(open, at.add(vec2(0.02, reach)))
  seen = over(seen, vec4(coming.rgb, coming.a.mul(here)))
  const grip = layer(closed, grasp)
  seen = over(seen, vec4(grip.rgb, grip.a.mul(held)))
  const material = new MeshBasicNodeMaterial({ fog: false })
  material.colorNode = seen.mul(vec3(0.82, 0.95, 1)).add(vec3(0.004, 0.007, 0.01)).mul(frame).mul(level)
  return {
    material,
    set(state) {
      level.value = state.level
      beat.value = state.beat
      squeeze.value = state.squeeze
      near.value = state.near
      here.value = state.shot === 1 || state.shot === 2 ? 1 : 0
      reach.value = state.shot === 1 ? 0.3 : 0.05
      held.value = state.shot >= 3 ? 1 : 0
    },
  }
}
