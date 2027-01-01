import { type Node, type Texture, Vector2 } from 'three/webgpu'
import { float, max, min, mix, mx_noise_float, pow, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl'
import { createPicture, type Ctx, type Random } from '../textures.ts'

/** 虹彩の半径と、開ききったときの上下の縁の高さ。目頭から目尻までの半分を 1 とした長さ */
const EYE = { iris: 0.45, upper: 0.6, lower: 0.44 } as const

/** 虹彩に見える、輪になった星雲。黒地へ、淡いガスと、中心から外へ伸びる細い筋だけを、光として重ねる。瞳はシェーダーで抜く。 */
function paintNebula(ctx: Ctx, w: number, _h: number, random: Random): void {
  const r = w / 2
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, w, w)
  ctx.translate(r, r)
  ctx.globalCompositeOperation = 'lighter'
  // 内側の青緑から、外側の赤茶へ移る輪
  const ring = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r)
  for (const [at, tone] of [[0, '#04090b'], [0.12, '#123038'], [0.3, '#1f4a50'], [0.48, '#3c4a40'], [0.64, '#4e3020'], [0.82, '#260e0a'], [1, '#000000']] as const) ring.addColorStop(at, tone)
  ctx.fillStyle = ring
  ctx.fillRect(-r, -r, w, w)
  // 輪に沿って漂う、濃さの違うガスの塊
  for (let i = 0; i < 420; i++) {
    const [a, at] = [random() * Math.PI * 2, 0.3 + random() * 0.56]
    const [x, y, size] = [Math.cos(a) * at * r, Math.sin(a) * at * r, r * (0.03 + random() ** 2 * 0.15)]
    const tone = at < 0.5 ? '70, 138, 142' : at < 0.66 ? '150, 122, 76' : '140, 54, 32'
    const gas = ctx.createRadialGradient(x, y, 0, x, y, size)
    gas.addColorStop(0, `rgba(${tone}, ${0.05 + random() * 0.07})`)
    gas.addColorStop(1, `rgba(${tone}, 0)`)
    ctx.fillStyle = gas
    ctx.fillRect(x - size, y - size, size * 2, size * 2)
  }
  // 中心から外へ吹き流された筋。根元が明るく、先へ行くほど薄れて揺らぐ
  for (let i = 0; i < 2300; i++) {
    const a = random() * Math.PI * 2
    const clump = 0.55 + 0.45 * Math.sin(a * 5 + 1.3) * Math.sin(a * 11 + 0.4)
    const from = 0.27 + random() ** 1.5 * 0.42
    const to = Math.min(from + 0.05 + random() ** 2 * 0.34, 0.97)
    const bend = (random() - 0.5) * 0.14
    const [x0, y0, x1, y1] = [Math.cos(a) * from * r, Math.sin(a) * from * r, Math.cos(a + bend) * to * r, Math.sin(a + bend) * to * r]
    const near = from < 0.46 ? '142, 206, 204' : from < 0.58 ? '214, 190, 138' : '204, 104, 62'
    const far = to < 0.62 ? '186, 150, 92' : '150, 56, 34'
    const strand = ctx.createLinearGradient(x0, y0, x1, y1)
    strand.addColorStop(0, `rgba(${near}, 0)`)
    strand.addColorStop(0.16, `rgba(${near}, ${(0.07 + random() * 0.2) * clump})`)
    strand.addColorStop(1, `rgba(${far}, 0)`)
    ctx.strokeStyle = strand
    ctx.lineWidth = 0.7 + random() ** 3 * 4
    const [am, rm] = [a + bend * 0.5 + (random() - 0.5) * 0.06, ((from + to) / 2) * r]
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.quadraticCurveTo(Math.cos(am) * rm, Math.sin(am) * rm, x1, y1)
    ctx.stroke()
  }
  // ガスの手前に浮く、光を遮る塵の筋
  ctx.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 70; i++) {
    const [a, at] = [random() * Math.PI * 2, r * (0.42 + random() * 0.4)]
    const [x, y, size] = [Math.cos(a) * at, Math.sin(a) * at, r * (0.02 + random() * 0.06)]
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(a + (random() - 0.5) * 0.5)
    ctx.scale(1.9, 0.55)
    const dust = ctx.createRadialGradient(0, 0, 0, 0, 0, size)
    dust.addColorStop(0, `rgba(0, 0, 0, ${0.18 + random() * 0.34})`)
    dust.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = dust
    ctx.fillRect(-size, -size, size * 2, size * 2)
    ctx.restore()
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
   * 目を描く色。p は目の中心を原点に、目頭から目尻までの半分を 1 とした位置。behind は、元からある夜空の色。
   * 閉じている間は、behind をそのまま返す
   */
  over(p: Node<'vec2'>, behind: Node<'vec3'>): Node<'vec3'>
  set(view: EyeView): void
}

/** 星雲の絵。どの目も同じ絵を使うので、1度だけ作る */
let nebula: Texture | null = null

/**
 * ANM-78: 星雲と見分けのつかない、空の目。天文台の空と望遠鏡の映像、放置した後の自室の窓で、同じ物を使う。
 * まぶたも白目も描かない。瞳は星の消えた穴、虹彩は輪の星雲、まぶたは空を隠す塵の帯。glow は、ガスの明るさ。
 */
export function createSkyEye(glow = 1): SkyEye {
  nebula ??= createPicture(1024, 1024, 78, paintNebula)
  const map = nebula
  const [open, pupil, gaze] = [uniform(0), uniform(0.4), uniform(new Vector2())]
  return {
    over(p, behind) {
      // 上下の縁は弧を描き、塵のように崩れて滲む
      const rough = mx_noise_float(vec3(p.mul(vec2(3.1, 4.6)), 7.8)).mul(0.07).add(mx_noise_float(vec3(p.mul(vec2(8.5, 12)), 2.1)).mul(0.03))
      const arch = pow(max(float(1).sub(p.x.mul(p.x)), 0), 0.78)
      const depth = min(arch.mul(open).mul(EYE.upper).sub(p.y), p.y.add(arch.mul(open).mul(EYE.lower))).add(rough.mul(open))
      const awake = smoothstep(0, 0.25, open)
      const inside = smoothstep(-0.015, 0.14, depth).mul(awake)

      const q = p.sub(gaze)
      const away = q.length().div(EYE.iris)
      // 瞳が開くと、ガスの筋が外へ押し縮められる
      const stretched = away.sub(pupil).div(float(1.04).sub(pupil)).mul(0.74).add(0.26)
      const gas = texture(map, q.div(away.mul(EYE.iris).max(0.001)).mul(stretched.clamp(0, 1)).mul(0.5).add(0.5)).rgb
      const iris = gas.mul(smoothstep(1.06, 0.9, away)).mul(1.7 * glow)
      // 白目の所は、青みの霞がごく薄くかかった夜空
      const haze = vec3(0.05, 0.066, 0.09).mul(smoothstep(0.02, 0.4, depth)).mul(float(1).sub(p.x.abs().mul(0.55))).mul(glow)
      const hole = smoothstep(pupil.sub(0.1), pupil.add(0.07), away)
      const seen = mix(behind.mul(0.45).add(haze), iris.add(behind.mul(0.25)), smoothstep(1.08, 0.94, away)).mul(hole)
      // 瞳に映る、1つだけ明るい星
      const near = q.sub(vec2(-0.13, 0.15)).length()
      const star = smoothstep(0.022, 0.004, near).mul(1.5).add(smoothstep(0.11, 0, near).pow(3).mul(0.3)).mul(glow)

      // 縁の外は、塵が星を隠して暗く沈む。縁の際だけ、ガスの赤みを拾う
      const lid = smoothstep(0.34, 0.02, depth.negate()).mul(smoothstep(1.3, 0.75, p.x.abs())).mul(awake)
      const rim = smoothstep(0.1, 0, depth.sub(0.02).abs()).mul(smoothstep(1.05, 0.5, p.x.abs())).mul(awake)
      const veil = behind.mul(lid.mul(0.82).oneMinus()).add(vec3(0.085, 0.034, 0.024).mul(rim).mul(glow))
      return mix(veil, seen.add(star), inside)
    },
    set(view) {
      open.value = view.open
      pupil.value = view.pupil
      gaze.value.x = view.gaze[0] * 0.42
      gaze.value.y = view.gaze[1] * 0.2
    },
  }
}
