import { CircleGeometry, CylinderGeometry, Group, Mesh, MeshBasicNodeMaterial, type Node, PlaneGeometry } from 'three/webgpu'
import { color, exp, float, hash, max, mix, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { roundedBox, turned } from '../../scene/shapes.ts'
import { mergeStatic, type Vec3 } from '../kit.ts'
import { createPicture } from '../textures.ts'
import { getFaceMap } from './faceMap.ts'
import { brush } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 室内機の大きさと、画面の大きさ・中心の高さ（m） */
export const INTERCOM = { width: 0.205, height: 0.215, screen: [0.166, 0.108], screenY: 0.036 } as const

export interface IntercomPicture {
  /** 画面の明るさ（0〜1） */
  lit: number
  /** 顔の近さ。0 で通路の奥、1 で画面いっぱい。null なら誰もいない */
  near: number | null
  /** 口の開きと、目の光り方（0〜1） */
  mouth: number
  eyes: number
  /** 映像の乱れ（0〜1） */
  noise: number
  seconds: number
}

export interface Intercom {
  /** 原点は壁の面で、室内機の中央。正面は +Z */
  object: Group
  set(picture: IntercomPicture): void
}

/** 玄関のカメラが映す、夜の外廊下。赤外線で撮るので、色がない。 */
const createPorchPicture = () => createPicture(640, 416, 85, (ctx, w, h, random) => {
  ctx.fillStyle = '#171a19'
  ctx.fillRect(0, 0, w, h)
  const [cx, cy] = [w * 0.5, h * 0.43]
  /** 奥の壁（t = 0）から手前（t = 1）へ広がる四角 */
  const frame = (t: number): readonly [number, number, number, number] => {
    const s = 0.2 * (1 - t) + 1.45 * t
    return [cx - w * 0.5 * s, cy - h * 0.52 * s, cx + w * 0.5 * s, cy + h * 0.62 * s]
  }
  const steps = 60
  for (let i = steps; i >= 0; i--) {
    const t = (i / steps) ** 2
    const [x0, y0, x1, y1] = frame(t)
    // 赤外線の灯は、近い所しか照らさない
    const level = 58 + 134 * t ** 0.55
    ctx.fillStyle = `rgb(${level * 0.92}, ${level}, ${level * 0.96})`
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
    ctx.fillStyle = `rgba(0, 0, 0, ${0.3 * (1 - t)})`
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
  }
  const [a0, b0, a1, b1] = frame(0)
  ctx.fillStyle = '#343a37'
  ctx.fillRect(a0, b0, a1 - a0, b1 - b0)
  // 床と壁の境・左の壁のドア・右の手すり
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)'
  ctx.lineWidth = 4
  const [n0, m0, n1, m1] = frame(1)
  for (const [x, y, ex, ey] of [[a0, b1, n0, m1], [a1, b1, n1, m1], [a0, b0, n0, m0], [a1, b0, n1, m0]] as const) {
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(ex, ey)
    ctx.stroke()
  }
  for (const [near, far] of [[0.52, 0.24], [0.14, 0.07]] as const) {
    const [p, q] = [frame(near), frame(far)]
    ctx.fillStyle = `rgba(${88 + near * 110}, ${96 + near * 114}, ${91 + near * 112}, 1)`
    ctx.beginPath()
    ctx.moveTo(p[0], p[3])
    ctx.lineTo(p[0], p[1] + (p[3] - p[1]) * 0.2)
    ctx.lineTo(q[0], q[1] + (q[3] - q[1]) * 0.2)
    ctx.lineTo(q[0], q[3])
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = 'rgba(8, 10, 9, 0.9)'
    ctx.fillRect(q[0] + (p[0] - q[0]) * 0.2 - 3, (p[1] + p[3] + q[1] + q[3]) / 4, 6, 14 * near + 4)
  }
  for (let i = 0; i < 13; i++) {
    const [x, , , y1] = frame((i / 12) ** 2 * 0.85 + 0.02)
    const right = w - x
    const top = y1 - (y1 - cy) * 0.55
    ctx.strokeStyle = `rgba(20, 24, 22, 0.8)`
    ctx.lineWidth = 1 + i * 0.5
    ctx.beginPath()
    ctx.moveTo(right, y1)
    ctx.lineTo(right, top)
    ctx.stroke()
  }
  // 手前の、傘立てと敷物
  ctx.fillStyle = 'rgba(14, 16, 15, 0.75)'
  ctx.beginPath()
  ctx.ellipse(cx, h * 1.02, w * 0.3, h * 0.12, 0, 0, Math.PI * 2)
  ctx.fill()
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = `rgba(${random() < 0.5 ? '255, 255, 255' : '0, 0, 0'}, ${random() * 0.1})`
    ctx.fillRect(random() * w, random() * h, 2, 2)
  }
})

/**
 * 玄関を映す、インターホンの室内機。鍵の店の見本と、自室の壁で同じ物を使う。
 * 顔は、共有の起伏を赤外線の灯で照らした明るさで描く。目だけが、灯を跳ね返して白く光る
 */
export function createIntercom(): Intercom {
  const object = new Group()
  const [shell, dark, metal] = [brush(0.55), brush(0.3), brush(0.4, 0.5)]
  const { width: w, height: h, screen: [sw, sh], screenY } = INTERCOM
  shell(object, roundedBox([w, h, 0.024], 0.007), 0x98978f, [0, 0, 0.012])
  dark(object, roundedBox([sw + 0.02, sh + 0.018, 0.004], 0.0018), 0x0b0c0d, [0, screenY, 0.0245])
  // 通話と解錠のボタン・音の出る穴・小さな灯
  const low = -h / 2 + 0.034
  shell(object, roundedBox([0.05, 0.022, 0.006], 0.003), 0x7d8480, [0, low, 0.0255])
  for (const x of [-0.052, 0.052]) shell(object, new CylinderGeometry(0.0085, 0.0085, 0.005, 20).rotateX(Math.PI / 2), 0x86857e, [x, low, 0.0255])
  for (let i = 0; i < 12; i++) dark(object, new CircleGeometry(0.0013, 8), 0x101112, [0.075 + (i % 3) * 0.006, low - 0.009 + Math.floor(i / 3) * 0.006, 0.0243])
  metal(object, turned([[0, 0.002], [0.002, 0.0016], [0.0024, 0]], 12).rotateX(Math.PI / 2), 0x4a9a5c, [-0.085, low, 0.0243])
  mergeStatic(object)

  const [lit, near, shown, mouth, eyes, noise, clock] = [uniform(0), uniform(0), uniform(0), uniform(0), uniform(0), uniform(0), uniform(0)]
  const porch = createPorchPicture()
  const face = getFaceMap()
  // 走査線ごとの横ずれと、広角のレンズの歪み
  const raw = uv()
  const line = raw.y.mul(104).floor()
  const tear = hash(line.mul(0.37).add(clock.mul(24).floor().mul(7.1))).sub(0.5).mul(noise.pow(2)).mul(0.24)
  const at = vec2(raw.x.add(tear), raw.y)
  const centered = at.sub(0.5).mul(vec2(sw / sh, 1))
  const warped = centered.mul(centered.length().pow(2).mul(0.22).add(1))
  let level: Node<'float'> = texture(porch, at.sub(0.5).mul(centered.length().pow(2).mul(0.12).add(0.94)).add(0.5)).g
  if (face) {
    /** 顔の高さ（画面の高さを1とした大きさ）。奥では小さく、目の前で画面からはみ出す */
    const tall = mix(float(0.17), float(2.35), near.pow(2.2))
    const sway = vec2(sin(clock.mul(1.3)).mul(0.012), sin(clock.mul(0.9)).mul(0.008)).mul(near.add(0.2))
    const middle = vec2(mix(float(-0.02), float(0.03), near), mix(float(0.06), float(-0.1), near)).add(sway)
    const q = warped.sub(middle).div(tall)
    const spot = q.div(vec2(0.7, 1)).add(0.5)
    const reliefAt = (offset: Node<'vec2'>) => {
      const found = texture(face, spot.add(offset).clamp(0, 1)).level(float(0))
      return mix(found.r, found.g, mouth)
    }
    const step = 0.012
    const here = reliefAt(vec2(0, 0))
    const slope = vec2(here.sub(reliefAt(vec2(step, 0))), here.sub(reliefAt(vec2(0, step)))).div(step)
    // カメラの脇の灯が正面から当たるので、こちらを向いた面ほど白い
    const facing = vec3(slope.mul(vec2(0.62, 0.5)), 1).normalize().z
    const skin = facing.pow(2.1).mul(here.mul(0.62).add(0.3)).mul(near.mul(0.5).add(0.62))
    // 髪と肩は、灯を返さない
    const hair = smoothstep(1.06, 0.86, q.sub(vec2(0, 0.07)).div(vec2(0.37, 0.47)).length())
    const shoulders = smoothstep(1.05, 0.9, q.sub(vec2(0, -1.02)).div(vec2(0.95, 0.62)).length())
    const covered = mix(level, float(0.018), max(hair, shoulders).mul(shown))
    const flesh = smoothstep(0.1, 0.24, here).mul(shown)
    let lighted: Node<'float'> = mix(covered, skin, flesh)
    // 眼窩の底で、瞳だけが光る
    for (const side of [-1, 1]) {
      const eye = q.sub(vec2(side * 0.0875, 0.118)).div(vec2(1.35, 1))
      const socket = exp(eye.length().div(0.036).pow(2).negate())
      const pupil = smoothstep(0.0125, 0.0075, eye.length())
      lighted = mix(lighted, float(0.02), socket.mul(0.93).mul(shown))
      lighted = lighted.add(pupil.add(exp(eye.length().div(0.02).pow(2).negate()).mul(0.22)).mul(eyes).mul(shown))
    }
    // 開いた口の奥
    const gape = q.sub(vec2(0, -0.188)).div(vec2(0.07, mouth.mul(0.112).add(0.004)))
    lighted = mix(lighted, float(0.006), smoothstep(1.1, 0.8, gape.length()).mul(smoothstep(0.04, 0.3, mouth)).mul(shown))
    level = lighted
  }
  const grain = hash(raw.x.mul(166).floor().add(raw.y.mul(108).floor().mul(190)).add(clock.mul(20).floor().mul(31))).sub(0.5)
  const vignette = centered.length().pow(2).mul(0.75).oneMinus().clamp(0, 1)
  const gray = level.mul(vignette).add(grain.mul(noise.mul(0.5).add(0.05))).mul(sin(raw.y.mul(330)).mul(0.05).add(0.95)).max(0)
  const caption = createPicture(640, 416, 86, (ctx, cw) => {
    ctx.fillStyle = '#ffffff'
    ctx.textBaseline = 'top'
    ctx.font = `900 34px ${JP_FONT}`
    ctx.fillText('玄関', 22, 18)
    ctx.textAlign = 'right'
    ctx.font = `800 26px ${JP_FONT}`
    ctx.fillText('録画中', cw - 22, 22)
    ctx.beginPath()
    ctx.arc(cw - 122, 38, 8, 0, Math.PI * 2)
    ctx.fill()
  })
  const material = new MeshBasicNodeMaterial()
  const image = gray.mul(vec3(0.86, 1, 0.95)).add(texture(caption, raw).r.mul(0.62))
  // 消えている間は、黒い面が部屋をわずかに映す
  material.colorNode = mix(color(0x0a0c0f), image, lit)
  const screen = new Mesh(new PlaneGeometry(sw, sh), material)
  screen.position.set(0, screenY, 0.0268)
  screen.raycast = () => {}
  object.add(screen)
  return {
    object,
    set(picture) {
      lit.value = picture.lit
      near.value = picture.near ?? 0
      shown.value = picture.near === null ? 0 : 1
      mouth.value = picture.mouth
      eyes.value = picture.eyes
      noise.value = picture.noise
      clock.value = picture.seconds
    },
  }
}

/** 玄関の外に付く、カメラと呼び出しボタン。原点は壁の面で、正面は +Z。 */
export function createDoorCamera(at: Vec3 = [0, 0, 0]): Group {
  const object = new Group()
  const [shell, dark] = [brush(0.45, 0.3), brush(0.15)]
  shell(object, roundedBox([0.092, 0.135, 0.024], 0.008), 0x6c7174, [0, 0, 0.012])
  dark(object, roundedBox([0.07, 0.046, 0.003], 0.0014), 0x0c0d0e, [0, 0.034, 0.0245])
  dark(object, turned([[0, 0.006], [0.007, 0.0045], [0.011, 0.001], [0.014, 0.0015], [0.0145, 0]], 28).rotateX(Math.PI / 2), 0x1a2028, [0, 0.034, 0.0258])
  shell(object, new CylinderGeometry(0.0165, 0.0175, 0.005, 32).rotateX(Math.PI / 2), 0x9a9d9c, [0, -0.028, 0.0255])
  for (let i = 0; i < 5; i++) dark(object, roundedBox([0.03, 0.0018, 0.001], 0.0004), 0x101112, [0, -0.052 - i * 0.0034, 0.0243])
  object.position.set(...at)
  return object
}
