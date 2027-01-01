import { type BufferGeometry, ConeGeometry, CylinderGeometry, Group, MeshStandardNodeMaterial, NoColorSpace, SphereGeometry, type Texture } from 'three/webgpu'
import { castFigure, type RaisedHand } from './castShadow.ts'
import { float, materialEmissive, mix, normalView, positionLocal, smoothstep, texture, uniform, uv, vec2 } from 'three/tsl'
import { pipe, roundedBox, turned } from '../../scene/shapes.ts'
import { addMesh, glow, markDynamic, mergeStatic, sampleRings, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom, type Ctx } from '../textures.ts'
import { brush } from './props.ts'
import { addRod } from './street.ts'

/** 熱気球の寸法（m）。mouth は袋の口の高さ、top は頂の高さ、radius はいちばん太い所の半径、crowd は ANM-100 の人影の足元の高さ */
export const BALLOON = { mouth: 3.4, top: 19, radius: 7.4, crowd: 7.9 } as const

/** 袋の輪郭（半径, 高さ）。下が絞られた、しずくを逆さにした形 */
const OUTLINE: readonly (readonly [number, number])[] = [[0.95, 3.4], [2.1, 4.7], [3.9, 6.9], [5.7, 9.2], [7, 11.6], [7.4, 13.6], [6.9, 15.7], [5.3, 17.5], [2.9, 18.6], [0.02, 19]]

const GORES = 20

/** 縫い合わせた布の袋。1枚ごとに、外へ少し膨らむ。絵は、中央が正面（+Z）になる */
function createEnvelope(detail: number): BufferGeometry {
  const rows = 9 * detail
  const rings = OUTLINE.map(([r, y]) => ({ center: [0, y, 0] as Vec3, rx: r, rz: r }))
  const profile = Array.from({ length: rows + 1 }, (_, i) => {
    const { center, rx } = sampleRings(rings, i / rows)
    return [Math.max(rx, 0.01), center[1]] as const
  })
  const geometry = turned(profile, GORES * 4)
  const position = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  const { mouth, top } = BALLOON
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const a = Math.atan2(x, z)
    const swell = 1 + 0.028 * Math.abs(Math.sin((a * GORES) / 2))
    position.setXYZ(i, x * swell, y, z * swell)
    uv.setY(i, (y - mouth) / (top - mouth))
  }
  // 絵の中央を正面へ回す。端は、背の継ぎ目に来る
  const across = GORES * 4 + 1
  for (let i = 0; i < uv.count; i++) {
    const column = Math.floor(i / profile.length)
    uv.setX(i, column / (across - 1) + 0.5)
  }
  geometry.computeVertexNormals()
  return geometry
}

/** 袋の布の絵。tones は縦の布の色、band は横の帯 */
function paintCloth(ctx: Ctx, w: number, h: number, tones: readonly string[], band: string | null): void {
  for (let i = 0; i < GORES; i++) {
    const x = (i * w) / GORES
    ctx.fillStyle = tones[i % tones.length]
    ctx.fillRect(x, 0, w / GORES + 1, h)
  }
  if (band) {
    ctx.fillStyle = band
    ctx.fillRect(0, h * 0.2, w, h * 0.05)
    ctx.fillRect(0, h * 0.62, w, h * 0.09)
  }
  for (let i = 0; i < GORES; i++) {
    const x = (i * w) / GORES
    const seam = ctx.createLinearGradient(x, 0, x + w / GORES, 0)
    seam.addColorStop(0, 'rgba(30, 14, 0, 0.5)')
    seam.addColorStop(0.07, 'rgba(30, 14, 0, 0.1)')
    seam.addColorStop(0.5, 'rgba(255, 240, 200, 0.08)')
    seam.addColorStop(0.93, 'rgba(30, 14, 0, 0.1)')
    seam.addColorStop(1, 'rgba(30, 14, 0, 0.5)')
    ctx.fillStyle = seam
    ctx.fillRect(x, 0, w / GORES + 1, h)
  }
  // 横に渡した縫い目と、口の周りの焦げにくい布
  ctx.fillStyle = 'rgba(30, 14, 0, 0.22)'
  for (let i = 1; i < 14; i++) ctx.fillRect(0, (i / 14) * h, w, 2)
  ctx.fillStyle = 'rgba(40, 34, 30, 0.75)'
  ctx.fillRect(0, h * 0.94, w, h * 0.06)
}

/** 口の弧の半径と、正面から端までの角度（ラジアン） */
const SMILE = { radius: 178, half: Math.PI * 0.34 } as const

/** 開ききった口の、上の線から下までの深さ */
const GAPE = 132
/** 目の位置（X・Y）と、縦横の半径 */
const EYE = { x: 122, y: -96, rx: 36, ry: 62 } as const

/** 絵の上の点を、顔の中の位置へ移す。布は横に約46m、縦に約21m（輪郭に沿った長さ）あるので、絵の縦横を実寸に合わせる */
const facePlane = (w: number, h: number) => ({ x: w / 2, y: h * 0.41, sx: w / 2048, sy: (h / 1024) * 1.08 })

/** 顔。opened は、目と口が開ききった姿。開いた所のほかは、どちらも同じ（ANM-53） */
function paintFace(ctx: Ctx, w: number, h: number, opened: boolean): void {
  ctx.save()
  const { x, y, sx, sy } = facePlane(w, h)
  ctx.translate(x, y)
  ctx.scale(sx, sy)
  const ink = '#120904'
  const oval = (cx: number, cy: number, rx: number, ry: number): void => {
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  for (const s of [-1, 1]) {
    ctx.fillStyle = ink
    oval(s * EYE.x, EYE.y, EYE.rx, EYE.ry)
    if (opened) paintEyeball(ctx, s)
  }
  ctx.fillStyle = 'rgba(214, 92, 40, 0.55)'
  for (const s of [-1, 1]) oval(s * 238, 44, 52, 36)
  if (opened) paintTeeth(ctx)
  ctx.strokeStyle = ink
  ctx.lineCap = 'round'
  ctx.lineWidth = 34
  ctx.beginPath()
  ctx.arc(0, 0, SMILE.radius, Math.PI / 2 - SMILE.half, Math.PI / 2 + SMILE.half)
  ctx.stroke()
  ctx.restore()
}

/** 縦に長い目の形に収まった、人の眼球。瞳は、下の会場を見下ろす */
function paintEyeball(ctx: Ctx, side: number): void {
  const random = createRandom(531 + side)
  const { x, y, rx, ry } = EYE
  ctx.save()
  ctx.beginPath()
  ctx.ellipse(side * x, y, rx - 4, ry - 4, 0, 0, Math.PI * 2)
  ctx.clip()
  ctx.translate(side * x, y)
  const white = ctx.createRadialGradient(0, 4, 8, 0, 4, ry)
  white.addColorStop(0, '#c4b9a2')
  white.addColorStop(0.55, '#a8977f')
  white.addColorStop(1, '#4a2c20')
  ctx.fillStyle = white
  ctx.fillRect(-rx, -ry, rx * 2, ry * 2)
  // 縁から瞳へ伸びる血管
  ctx.strokeStyle = 'rgba(138, 32, 24, 0.5)'
  for (let i = 0; i < 26; i++) {
    const a = random() * Math.PI * 2
    ctx.lineWidth = 0.7 + random() * 1.3
    ctx.beginPath()
    let [px, py] = [Math.cos(a) * rx, Math.sin(a) * ry]
    ctx.moveTo(px, py)
    for (let k = 0; k < 4; k++) {
      px = px * 0.84 + (random() - 0.5) * 9
      py = py * 0.84 + (random() - 0.5) * 9
      ctx.lineTo(px, py)
    }
    ctx.stroke()
  }
  const iris = ctx.createRadialGradient(0, 10, 9, 0, 10, 25)
  iris.addColorStop(0, '#6a4a26')
  iris.addColorStop(0.7, '#3c2612')
  iris.addColorStop(1, '#140b06')
  ctx.fillStyle = iris
  ctx.beginPath()
  ctx.arc(0, 10, 25, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#050302'
  ctx.beginPath()
  ctx.arc(0, 10, 11, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(236, 232, 220, 0.85)'
  ctx.beginPath()
  ctx.ellipse(-8, 0, 4.5, 6, 0.3, 0, Math.PI * 2)
  ctx.fill()
  // 上の縁が落とす影
  const lid = ctx.createLinearGradient(0, -ry, 0, -ry * 0.3)
  lid.addColorStop(0, 'rgba(10, 4, 2, 0.95)')
  lid.addColorStop(1, 'rgba(10, 4, 2, 0)')
  ctx.fillStyle = lid
  ctx.fillRect(-rx, -ry, rx * 2, ry)
  ctx.restore()
}

/** 目と口の中の、開いていく順番の絵。暗い所ほど先に開き、白い所は開かない。 */
function createOpeningPicture(): Texture {
  const picture = createPicture(1024, 512, 354, (ctx, w, h) => {
    const image = ctx.createImageData(w, h)
    const { x: cx, y: cy, sx, sy } = facePlane(w, h)
    const reach = SMILE.radius * SMILE.half
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const [x, y] = [(i + 0.5 - cx) / sx, (j + 0.5 - cy) / sy]
        let order = 1
        const [u, v] = [(Math.abs(x) - EYE.x) / EYE.rx, (y - EYE.y) / EYE.ry]
        if (Math.abs(u) < 1) order = Math.min(1, Math.abs(v) / Math.sqrt(1 - u * u))
        const along = Math.atan2(x, y) * SMILE.radius
        const deep = Math.hypot(x, y) - SMILE.radius
        // 上の唇の線に隠れる所までは、初めから開いていることにする
        if (Math.abs(along) < reach && deep > -14) order = Math.min(1, Math.max(deep, 0) / (GAPE * Math.sqrt(1 - (along / reach) ** 2)))
        image.data.set([order * 255, order * 255, order * 255, 255], (j * w + i) * 4)
      }
    }
    ctx.putImageData(image, 0, 0)
  })
  picture.colorSpace = NoColorSpace
  return picture
}

/** 開いた口の中に並ぶ、人の上の歯。歯ぐきの影から生え、中央の2本がいちばん大きく、奥へ行くほど狭く暗い。下には舌が見える。 */
function paintTeeth(ctx: Ctx): void {
  const random = createRandom(53)
  const { radius, half } = SMILE
  const gap = GAPE
  // 弧に沿った位置（s は正面から測った長さ、d は弧から下への深さ）を、口の中の点へ移す
  const at = (s: number, d: number): [number, number] => {
    const a = s / radius
    return [Math.sin(a) * (radius + d), Math.cos(a) * (radius + d)]
  }
  const reach = radius * half
  // 口の開きは、端へ行くほど狭い
  const open = (s: number): number => gap * Math.sqrt(Math.max(1 - (s / reach) ** 2, 0))
  ctx.save()
  ctx.beginPath()
  for (let i = 0; i <= 40; i++) ctx.lineTo(...at(-reach + (i / 40) * reach * 2, 0))
  for (let i = 40; i >= 0; i--) {
    const s = -reach + (i / 40) * reach * 2
    ctx.lineTo(...at(s, open(s)))
  }
  ctx.closePath()
  ctx.fillStyle = '#120403'
  ctx.fill()
  ctx.clip()
  // 喉の暗がりの手前に、濡れた舌と、下の唇の裏
  const tongue = ctx.createRadialGradient(0, radius + gap * 1.02, 10, 0, radius + gap * 1.02, 120)
  tongue.addColorStop(0, '#7c302a')
  tongue.addColorStop(0.55, '#4a1814')
  tongue.addColorStop(1, 'rgba(18, 4, 3, 0)')
  ctx.fillStyle = tongue
  ctx.fillRect(-reach, radius, reach * 2, gap * 1.4)
  ctx.strokeStyle = 'rgba(30, 6, 4, 0.8)'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(0, radius + gap * 0.62)
  ctx.lineTo(0, radius + gap)
  ctx.stroke()
  // 中央の門歯から奥歯まで。幅と長さは、人の歯の比
  const widths = [38, 30, 33, 29, 28, 30, 28]
  const lengths = [41, 35, 40, 34, 32, 29, 26]
  for (const side of [-1, 1]) {
    let from = 0.8
    for (const [i, width] of widths.entries()) {
      const to = from + width * (0.96 + random() * 0.06)
      const long = lengths[i] * (0.95 + random() * 0.1)
      const slip = (random() - 0.5) * 2.4
      const p = (t: number, d: number): [number, number] => at(side * (from + (to - from) * t), d + slip)
      const shade = 1 - 0.1 * i
      const tone = (r: number, g: number, b: number): string => `rgb(${Math.round(r * shade)}, ${Math.round(g * shade)}, ${Math.round(b * shade)})`
      const fill = ctx.createLinearGradient(...p(0.5, 4), ...p(0.5, long))
      fill.addColorStop(0, tone(128, 98, 62))
      fill.addColorStop(0.28, tone(180, 158, 118))
      fill.addColorStop(0.75, tone(206, 190, 156))
      fill.addColorStop(1, tone(168, 156, 136))
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.moveTo(...p(0.14, 0))
      ctx.bezierCurveTo(...p(0.02, long * 0.35), ...p(-0.01, long * 0.7), ...p(0.07, long * 0.95))
      // 犬歯だけ、先が少し尖る
      ctx.quadraticCurveTo(...p(0.5, long * (i === 2 ? 1.16 : 1.05)), ...p(0.93, long * 0.95))
      ctx.bezierCurveTo(...p(1.01, long * 0.7), ...p(0.98, long * 0.35), ...p(0.86, 0))
      ctx.fill()
      // 歯の縦の膨らみと、隣の歯との境の影
      ctx.strokeStyle = 'rgba(232, 222, 196, 0.35)'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(...p(0.36, long * 0.4))
      ctx.quadraticCurveTo(...p(0.32, long * 0.6), ...p(0.36, long * 0.84))
      ctx.stroke()
      ctx.strokeStyle = 'rgba(58, 30, 16, 0.75)'
      ctx.lineWidth = 1.8
      ctx.beginPath()
      ctx.moveTo(...p(1, 6))
      ctx.quadraticCurveTo(...p(1.01, long * 0.6), ...p(1, long * 0.96))
      ctx.stroke()
      // 歯ぐき。根元を、弓なりに縁取る
      ctx.fillStyle = `rgb(${Math.round(112 * shade)}, ${Math.round(46 * shade)}, ${Math.round(42 * shade)})`
      ctx.beginPath()
      ctx.moveTo(...p(-0.03, -4))
      ctx.lineTo(...p(-0.03, 15))
      ctx.quadraticCurveTo(...p(0.5, 5), ...p(1.03, 15))
      ctx.lineTo(...p(1.03, -4))
      ctx.fill()
      from = to
    }
  }
  ctx.restore()
}

/** ANM-53 の顔の、袋だけ。空を埋めるほど並べるため、形も絵も粗くしてある。縫い目より下のかごは、小さな箱で足りる */
export function createFacedEnvelopes(): { geometry: BufferGeometry; materials: readonly MeshStandardNodeMaterial[] } {
  return {
    geometry: createEnvelope(1),
    materials: [['#c8562a', '#d8a23c'], ['#3c6a8c', '#b8c4c0']].map((tones) => {
      const cloth = clothMaterial(createPicture(1024, 512, 353, (ctx, w, h) => {
        paintCloth(ctx, w, h, tones, null)
        paintFace(ctx, w, h, true)
      }))
      return cloth
    }),
  }
}

export interface HotAirBalloon {
  object: Group
  target: Group
  setCorrupted(corrupted: boolean): void
  /** ANM-53: 異変の顔の、目と口の開き（0〜1）。決めなければ、開ききった姿 */
  setOpening(level: number): void
  /** バーナーの炎の強さ（0〜1）。袋も、内側から照らされる */
  setFlame(level: number): void
  /** ANM-100: 炎で布に透ける、中の人影の数（端数は、現れかけの濃さ）。haunted で作った気球だけ */
  setCrowd(count: number): void
}

export interface BalloonLook {
  tones: readonly string[]
  band: string | null
  /** 顔を描くか */
  smile?: boolean
  /** ANM-100 で、中の人影が透ける1機か */
  haunted?: boolean
  basket: number
}

/** 人影の立つ所（正面から見た横の位置）と高さ（m）。現れる順 */
const CROWD: readonly { at: number; tall: number; lean: number; raised: RaisedHand }[] = [
  { at: 1.5, tall: 5.6, lean: 0.03, raised: 'none' },
  { at: -1.9, tall: 5.1, lean: -0.05, raised: 'right' },
  { at: 3.7, tall: 4.9, lean: 0.05, raised: 'none' },
  { at: -0.2, tall: 6, lean: 0, raised: 'left' },
  { at: -3.8, tall: 5, lean: -0.02, raised: 'both' },
]

/** 布に落ちた人影の絵。赤が濃さ、緑が現れる順番。炎が足元の下にあるので、影は大きく、縁がにじむ */
function createCrowdPicture(): Texture {
  const picture = createPicture(1024, 768, 356, (ctx, w, h) => {
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, w, h)
    const scale = w / 12
    CROWD.forEach(({ at, tall, lean, raised }, i) => {
      ctx.save()
      ctx.translate(w / 2 + at * scale, h * 0.97)
      ctx.scale((tall / 5) * scale, (-tall / 5) * scale)
      ctx.rotate(lean)
      const tone = `rgb(255, ${Math.round(((i + 0.5) / CROWD.length) * 255)}, 0)`
      ctx.fillStyle = tone
      ctx.strokeStyle = tone
      ctx.globalCompositeOperation = 'lighten'
      ctx.filter = 'blur(7px)'
      // 手を上げて、内側から布に触れている者が混ざる
      castFigure(ctx, raised)
      ctx.restore()
    })
  })
  // 順番の値がずれないよう、色として読み替えない
  picture.colorSpace = NoColorSpace
  return picture
}

/** 袋の布。内側の炎に照らされて光り、縁へ向かって暗くなる。 */
function clothMaterial(map: Texture): MeshStandardNodeMaterial {
  const cloth = glow(0xffffff, 1, map)
  cloth.roughness = 0.8
  cloth.emissiveNode = materialEmissive.mul(mix(0.26, 1.02, smoothstep(0.04, 0.95, normalView.z)))
  return cloth
}

/** 地上につないだ熱気球。正面は +Z、原点は籠の底の中央。 */
export function createHotAirBalloon(library: SurfaceLibrary, { tones, band, smile = false, haunted = false, basket }: BalloonLook, detail = 3): HotAirBalloon {
  const object = markDynamic(new Group())
  const target = new Group()
  const [wide, tall] = smile ? [2048, 1024] : [512, 256]
  const paint = (corrupted: boolean): MeshStandardNodeMaterial =>
    clothMaterial(createPicture(wide, tall, 355, (ctx, w, h) => {
      paintCloth(ctx, w, h, tones, band)
      if (smile) paintFace(ctx, w, h, corrupted)
    }))
  const shape = createEnvelope(detail)
  const skins = smile ? [paint(false), paint(true)] : [paint(false)]
  const opening = uniform(1)
  if (smile) {
    // 閉じた顔の上に、開いた所だけを重ねる。縁には、暗い線が残る
    const [calm, opened] = skins
    const order = texture(createOpeningPicture(), uv()).r
    const edge = opening.mul(0.97)
    const shown = smoothstep(edge.add(0.015), edge.sub(0.015), order)
    const rim = smoothstep(edge.sub(0.16), edge.sub(0.03), order)
    const [closed, open] = [calm, opened].map(({ map }) => texture(map as Texture, uv()).rgb)
    const face = mix(closed, open.mul(rim.mul(0.85).oneMinus()), shown)
    opened.emissiveMap = null
    opened.map = null
    opened.colorNode = face.mul(0.25)
    opened.emissiveNode = materialEmissive.mul(face).mul(mix(0.26, 1.02, smoothstep(0.04, 0.95, normalView.z)))
  }
  // 中の人影は、布を透かした光を遮る。立つ所は、袋の太くなる手前の高さ
  const [crowd, burning] = [uniform(0), uniform(0)]
  if (haunted) {
    const cast = texture(createCrowdPicture(), vec2(positionLocal.x.div(12).add(0.5), positionLocal.y.sub(BALLOON.crowd).div(9).add(0.03)))
    const shown = smoothstep(0, 0.12, crowd.div(CROWD.length).sub(cast.g).add(0.1))
    const inside = smoothstep(0, 0.4, positionLocal.z).mul(smoothstep(0, 0.2, positionLocal.y.sub(BALLOON.crowd))).mul(smoothstep(9, 8.8, positionLocal.y.sub(BALLOON.crowd)))
    for (const skin of skins) skin.emissiveNode = materialEmissive.mul(mix(0.26, 1.02, smoothstep(0.04, 0.95, normalView.z))).mul(float(1).sub(cast.r.mul(shown).mul(inside).mul(burning).mul(0.62)))
  }
  const envelopes = skins.map((skin, i) => {
    const mesh = addMesh(target, i ? shape.clone() : shape, skin)
    mesh.castShadow = false
    mesh.visible = i === 0
    return mesh
  })

  // 籠。縦に編んだ籐と、革の縁
  const [matte, steel] = [brush(0.85), brush(0.35, 0.7)]
  const rig = new Group()
  const [w, h, d] = [1.5, 1.12, 1.15]
  addMesh(rig, roundedBox([w, h, d], 0.05, 0.5), library.material('cardboard', basket), [0, h / 2, 0])
  for (let i = 0; i < 11; i++) for (const z of [-d / 2, d / 2]) matte(rig, new CylinderGeometry(0.02, 0.02, h - 0.1, 5), 0x4a3018, [-w / 2 + 0.1 + i * 0.13, h / 2, z])
  for (let i = 0; i < 8; i++) for (const x of [-w / 2, w / 2]) matte(rig, new CylinderGeometry(0.02, 0.02, h - 0.1, 5), 0x4a3018, [x, h / 2, -d / 2 + 0.12 + i * 0.13])
  for (const y of [0.05, 0.42, 0.78]) matte(rig, roundedBox([w + 0.04, 0.05, d + 0.04], 0.02), 0x3a2616, [0, y, 0])
  matte(rig, roundedBox([w + 0.1, 0.11, d + 0.1], 0.05), 0x2f2018, [0, h, 0])
  // 支柱・燃焼器の枠・綱
  const frame = 2.16
  const rope = library.material('paintedMetal', 0x4a4640, 0.2)
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      const top: Vec3 = [x * 0.42, frame, z * 0.32]
      matte(rig, pipe([[x * (w / 2 - 0.08), h, z * (d / 2 - 0.08)], top], 0.03, 2, 8), 0x2a2c30)
      addRod(rig, top, [x * 0.68, BALLOON.mouth + 0.1, z * 0.68], 0.012, rope, 4)
      addRod(rig, top, [x * 0.2, BALLOON.mouth + 0.05, z * 0.93], 0.012, rope, 4)
    }
  }
  steel(rig, roundedBox([0.92, 0.05, 0.05], 0.015), 0x7c8284, [0, frame, -0.32])
  steel(rig, roundedBox([0.92, 0.05, 0.05], 0.015), 0x7c8284, [0, frame, 0.32])
  for (const x of [-1, 1]) {
    steel(rig, roundedBox([0.05, 0.05, 0.68], 0.015), 0x7c8284, [x * 0.44, frame, 0])
    // 二連の燃焼器。巻いた管の中で、燃料が気化する
    for (let k = 0; k < 6; k++) steel(rig, pipe(Array.from({ length: 16 }, (_, i): Vec3 => [x * 0.18 + Math.cos((i / 16) * Math.PI * 2) * 0.12, frame + 0.02 + k * 0.045, Math.sin((i / 16) * Math.PI * 2) * 0.12]), 0.012, 28, 5, true), 0x8c8476)
    steel(rig, new CylinderGeometry(0.075, 0.09, 0.16, 16), 0x5a5e60, [x * 0.18, frame - 0.06, 0])
  }
  mergeStatic(rig)
  target.add(rig)

  const flameMaterial = glow(0xffa030, 2.4)
  const core = glow(0xffe6a8, 3.6)
  const flames = [-1, 1].map((x) => {
    const flame = markDynamic(new Group())
    flame.position.set(x * 0.18, frame + 0.26, 0)
    for (const [r, tall2, material] of [[0.13, 1.5, flameMaterial], [0.07, 0.9, core]] as const) {
      const cone = addMesh(flame, new ConeGeometry(r, tall2, 14, 4, true).translate(0, tall2 / 2, 0), material)
      cone.castShadow = false
      cone.receiveShadow = false
    }
    target.add(flame)
    return flame
  })
  object.add(target)
  return {
    object,
    target,
    setCorrupted(corrupted) {
      envelopes[0].visible = !(corrupted && smile)
      if (smile) envelopes[1].visible = corrupted
    },
    setOpening(level) {
      opening.value = level
    },
    setFlame(level) {
      for (const [i, flame] of flames.entries()) flame.scale.set(0.5 + level * 0.6, Math.max(level, 0.02) * (1 + 0.12 * Math.sin(level * 60 + i)), 0.5 + level * 0.6)
      for (const skin of skins) skin.emissiveIntensity = 0.24 + level * 0.62
      // 炎が弱い間は、影も薄れて見えない
      burning.value = smooth(0.45, 0.95, level)
    },
    setCrowd(count) {
      crowd.value = count
    },
  }
}

/** 気球を地面へつなぐ綱と、砂袋 */
export function addTethers(parent: Group, library: SurfaceLibrary, [x, y, z]: Vec3, reach: number): void {
  const rope = library.material('cloth', 0x9a927c)
  const matte = brush(0.9)
  for (const [dx, dz] of [[-1, 0.55], [1, 0.55], [0.35, -1]] as const) {
    addRod(parent, [x + dx * 0.5, y + 0.9, z + dz * 0.4], [x + dx * reach, 0.05, z + dz * reach], 0.014, rope, 5)
    matte(parent, new SphereGeometry(0.2, 12, 8).scale(1, 0.55, 0.8), 0x5c5444, [x + dx * reach, 0.1, z + dz * reach])
  }
}

/** 袋に風を送る、大きな送風機。正面は +Z、原点は足元。 */
export function createInflator(library: SurfaceLibrary): Group {
  const object = new Group()
  const [matte, steel] = [brush(0.6), brush(0.35, 0.7)]
  const red = library.material('paintedMetal', 0xa8301f, 0.3)
  addMesh(object, turned([[0.52, -0.12], [0.55, -0.1], [0.55, 0.1], [0.52, 0.12], [0.5, 0.1], [0.5, -0.1], [0.52, -0.12]], 40).rotateX(Math.PI / 2), red, [0, 0.72, 0])
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    matte(object, worldBox(0.13, 0.44, 0.012), 0x2a2c30, [Math.sin(a) * 0.25, 0.72 + Math.cos(a) * 0.25, 0], [0.4, 0, -a])
  }
  for (let i = 1; i < 6; i++) steel(object, pipe(Array.from({ length: 24 }, (_, k): Vec3 => [Math.cos((k / 24) * Math.PI * 2) * i * 0.086, 0.72 + Math.sin((k / 24) * Math.PI * 2) * i * 0.086, 0.115]), 0.004, 36, 4, true), 0x8c9092)
  steel(object, new CylinderGeometry(0.07, 0.07, 0.24, 16).rotateX(Math.PI / 2), 0x5c6062, [0, 0.72, -0.05])
  matte(object, roundedBox([0.36, 0.28, 0.32], 0.04), 0x2c3034, [0, 0.42, -0.34])
  for (const x of [-0.36, 0.36]) {
    addRod(object, [x * 0.8, 0.3, 0], [x, 0.03, 0.34], 0.018, red, 8)
    addRod(object, [x * 0.8, 0.3, 0], [x, 0.03, -0.5], 0.018, red, 8)
  }
  return object
}

