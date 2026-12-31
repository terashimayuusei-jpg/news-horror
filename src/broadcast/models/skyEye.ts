import { type Node, type Texture, Vector2 } from 'three/webgpu'
import { color, exp, float, max, min, mix, pow, smoothstep, sqrt, step, texture, uniform, vec2, vec3 } from 'three/tsl'
import { createPicture, type Ctx, type Random } from '../textures.ts'

/** 虹彩の半径と、まぶたの開ききった高さ。目頭から目尻までの半分を 1 とした長さ */
const EYE = { iris: 0.44, upper: 0.66, lower: 0.46 } as const

/** 放射状の筋・窪み・縁の濃い輪を持つ虹彩。瞳孔は、シェーダーで上に重ねる。 */
function paintIris(ctx: Ctx, w: number, h: number, random: Random): void {
  const r = w / 2
  ctx.translate(r, h / 2)
  const base = ctx.createRadialGradient(0, 0, r * 0.24, 0, 0, r)
  for (const [at, tone] of [[0, '#7a4a1c'], [0.22, '#a8793c'], [0.42, '#7d7a58'], [0.72, '#4d6a70'], [0.9, '#25363c'], [1, '#0b1114']] as const) base.addColorStop(at, tone)
  ctx.fillStyle = base
  ctx.fillRect(-r, -r, w, h)
  const ray = (angle: number, from: number, to: number, bend: number): void => {
    ctx.beginPath()
    ctx.moveTo(Math.cos(angle) * from, Math.sin(angle) * from)
    const middle = (from + to) / 2
    ctx.quadraticCurveTo(Math.cos(angle + bend) * middle, Math.sin(angle + bend) * middle, Math.cos(angle) * to, Math.sin(angle) * to)
    ctx.stroke()
  }
  for (let i = 0; i < 2600; i++) {
    const inner = random() < 0.5
    ctx.strokeStyle = random() < 0.52 ? `rgba(${inner ? '236, 196, 124' : '178, 204, 200'}, ${0.1 + random() * 0.24})` : `rgba(18, 14, 10, ${0.12 + random() * 0.26})`
    ctx.lineWidth = 0.8 + random() * 2.6
    ray(random() * Math.PI * 2, r * (inner ? 0.26 : 0.42 + random() * 0.12), r * (inner ? 0.44 + random() * 0.14 : 0.78 + random() * 0.2), (random() - 0.5) * 0.09)
  }
  // 筋の間の、黒く落ち込んだ窪み
  ctx.fillStyle = 'rgba(10, 8, 6, 0.5)'
  for (let i = 0; i < 46; i++) {
    const [a, at] = [random() * Math.PI * 2, r * (0.46 + random() * 0.2)]
    ctx.beginPath()
    ctx.ellipse(Math.cos(a) * at, Math.sin(a) * at, r * (0.02 + random() * 0.035), r * (0.006 + random() * 0.012), a, 0, Math.PI * 2)
    ctx.fill()
  }
  // 瞳孔を囲む、波打った縁
  ctx.strokeStyle = 'rgba(232, 188, 112, 0.5)'
  ctx.lineWidth = r * 0.012
  ctx.beginPath()
  for (let i = 0; i <= 240; i++) {
    const a = (i / 240) * Math.PI * 2
    const at = r * (0.455 + 0.018 * Math.sin(a * 17) + 0.012 * Math.sin(a * 31 + 2))
    if (i === 0) ctx.moveTo(Math.cos(a) * at, Math.sin(a) * at)
    else ctx.lineTo(Math.cos(a) * at, Math.sin(a) * at)
  }
  ctx.stroke()
}

/** 目頭と目尻から、枝分かれしながら瞳へ這う血管。 */
function paintWhite(ctx: Ctx, w: number, h: number, random: Random): void {
  const base = ctx.createLinearGradient(0, 0, w, 0)
  for (const [at, tone] of [[0, '#8a4f44'], [0.14, '#b08f80'], [0.4, '#b8b0a4'], [0.6, '#b8b0a4'], [0.86, '#ac8a7c'], [1, '#7e463e']] as const) base.addColorStop(at, tone)
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)
  ctx.lineCap = 'round'
  const creep = (x: number, y: number, heading: number, width: number, steps: number): void => {
    for (let i = 0; i < steps && width > 0.5; i++) {
      heading += (random() - 0.5) * 0.7
      const [nx, ny] = [x + Math.cos(heading) * 13, y + Math.sin(heading) * 9]
      ctx.strokeStyle = `rgba(${128 + random() * 34}, 20, 18, ${0.26 + width * 0.07})`
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(nx, ny)
      ctx.stroke()
      x = nx
      y = ny
      width *= 0.965
      if (random() < 0.13) creep(x, y, heading + (random() < 0.5 ? -0.8 : 0.8), width * 0.62, steps - i)
    }
  }
  for (let i = 0; i < 34; i++) {
    const left = i % 2 === 0
    creep(left ? 0 : w, h * (0.06 + random() * 0.88), (left ? 0 : Math.PI) + (random() - 0.5) * 0.7, 2 + random() * 4.4, 22 + random() * 16)
  }
}

export interface EyeView {
  /** 0 で閉じ、1 で見開く */
  open: number
  /** 視線（X, Y）。±1 で、瞳が端へ寄りきる */
  gaze: readonly [number, number]
  /** 瞳孔の開き。0.12 で針の先、1 で虹彩を覆い尽くす */
  pupil: number
}

export interface SkyEye {
  /**
   * 目を描く色。p は目の中心を原点に、目頭から目尻までの半分を 1 とした位置。behind は、まだ開いていない所の色。
   * まぶたは、behind の上に襞だけが薄く浮く
   */
  over(p: Node<'vec2'>, behind: Node<'vec3'>): Node<'vec3'>
  set(view: EyeView): void
}

/** 虹彩と白目の絵。どの目も同じ絵を使うので、1度だけ作る */
let pictures: readonly [iris: Texture, white: Texture] | null = null

/** ANM-78: 空いっぱいの目。天文台の空と望遠鏡の映像、放置した後の自室の窓で、同じ物を使う。ANM-87 のひびの奥にもいる。 */
export function createSkyEye(): SkyEye {
  pictures ??= [createPicture(1024, 1024, 78, paintIris), createPicture(1024, 512, 79, paintWhite)]
  const [irisMap, whiteMap] = pictures
  const [open, pupil, gaze] = [uniform(0), uniform(0.4), uniform(new Vector2())]
  return {
    over(p, behind) {
      // 目頭から目尻へ弧を描く、上下のまぶたの縁
      const arch = pow(max(float(1).sub(p.x.mul(p.x)), 0), 0.72)
      const above = arch.mul(open).mul(EYE.upper).sub(p.y)
      const below = p.y.add(arch.mul(open).mul(EYE.lower))
      const depth = min(above, below)
      const inside = smoothstep(0, 0.016, depth).mul(step(p.x.abs(), 1))

      const ball = sqrt(max(float(1).sub(p.dot(p).div(1.5)), 0.02))
      const q = p.sub(gaze)
      const away = q.length().div(EYE.iris)
      // 瞳孔が開くと、虹彩の筋が外へ押し縮められる
      const stretched = away.sub(pupil).div(float(1.02).sub(pupil)).mul(0.72).add(0.28)
      const iris = texture(irisMap, q.div(away.mul(EYE.iris).max(0.001)).mul(stretched.clamp(0, 1)).mul(0.5).add(0.5)).rgb
      const white = texture(whiteMap, p.mul(vec2(0.5, 0.72)).add(0.5)).rgb
      const seen = mix(white, iris.mul(1.25), smoothstep(1.03, 0.96, away))
      const dark = mix(seen, vec3(0.0015), smoothstep(pupil.add(0.035), pupil.sub(0.015), away))
      // まぶたの落とす影と、球の丸み
      const lit = dark.mul(ball.mul(0.95).add(0.05)).mul(smoothstep(-0.02, 0.26, above).mul(0.82).add(0.18))
      const rim = mix(color(0x8a4238), lit, smoothstep(0.012, 0.055, depth.add(smoothstep(-0.1, 0.1, p.y).mul(0.02))))
      const spark = (at: readonly [number, number], size: number): Node<'float'> => smoothstep(size, size * 0.45, q.sub(vec2(...at)).length())
      const wet = rim.add(spark([-0.14, 0.17], 0.052).mul(0.9)).add(spark([0.1, -0.2], 0.024).mul(0.35))

      // まぶたの襞。目が開くほど、皮膚の張りが見える
      const outside = depth.negate()
      const fold = (gap: Node<'float'>, at: number, wide: number): Node<'float'> => exp(gap.negate().sub(at).div(wide).pow(2).negate())
      const crease = fold(above, 0.12, 0.018).add(fold(above, 0.22, 0.03).mul(0.6)).add(fold(below, 0.11, 0.022).mul(0.7)).add(fold(below, 0.2, 0.03).mul(0.4))
      const near = smoothstep(0.42, 0, outside).mul(smoothstep(1.35, 0.8, p.x.abs())).mul(smoothstep(0, 0.35, open))
      const skin = color(0x6e4438).mul(float(0.26).sub(crease.mul(0.2)).max(0.02)).mul(near)
      return mix(behind.mul(near.oneMinus()).add(skin), wet, inside)
    },
    set(view) {
      open.value = view.open
      pupil.value = view.pupil
      gaze.value.x = view.gaze[0] * 0.42
      gaze.value.y = view.gaze[1] * 0.2
    },
  }
}
