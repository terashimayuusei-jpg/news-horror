import { CanvasTexture, CylinderGeometry, DoubleSide, Group, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry, SRGBColorSpace, type Texture, TorusGeometry } from 'three/webgpu'
import { bake } from '../../core/profiler.ts'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { renderChildPhoto } from '../childPhoto.ts'
import { addMesh, mergeStatic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture } from '../textures.ts'
import { createLowShelf } from './livingRoom.ts'
import { brush } from './props.ts'

/** NRM-44: 帰りを待つ家の物と、少女の写真。 */

const PHOTO = { width: 224, height: 280 } as const

/** 行方の分からない少女の写真 */
export function createChildPicture(): Texture {
  const canvas = document.createElement('canvas')
  Object.assign(canvas, PHOTO)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('写真用の Canvas を初期化できませんでした')
  bake('少女の写真', () => ctx.putImageData(new ImageData(renderChildPhoto(PHOTO.width, PHOTO.height), PHOTO.width, PHOTO.height), 0, 0))
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** 黄色い通学帽。母親が両手で握る。原点は、つばの前の縁の中央 */
export function createSchoolHat(library: SurfaceLibrary): Group {
  const hat = new Group()
  const relief = createRelief(1131)
  const cloth = library.material('cloth', 0xc09a24).clone()
  cloth.side = DoubleSide
  // 握られて、つばと天井が少し潰れている
  addMesh(hat, sheet(64, 22, [0.6, 0.3], 0.25, (u, v) => {
    const a = u * Math.PI * 2
    const brim = Math.max((0.3 - v) / 0.3, 0)
    const up = Math.max((v - 0.3) / 0.7, 0)
    const r = 0.088 + brim * 0.045 - 0.088 * up ** 3.2
    const crush = 0.012 * relief(Math.cos(a) * 1.6 + 3, Math.sin(a) * 1.6 + up * 2)
    return [Math.sin(a) * (r + crush) * 1.05, -0.012 * brim + 0.096 * Math.sin((up * Math.PI) / 2) + 0.01 * Math.sin(a * 3 + 1) * brim + crush * up, Math.cos(a) * (r + crush)]
  }), cloth)
  brush(0.85)(hat, new TorusGeometry(0.0905, 0.0035, 6, 60).rotateX(Math.PI / 2), 0x8a6c18, [0, 0.004, 0])
  // 顎のゴムが垂れている
  brush(0.7)(hat, pipe([[-0.08, 0, 0.03], [-0.07, -0.09, 0.07], [0, -0.13, 0.085], [0.07, -0.09, 0.07], [0.08, 0, 0.03]], 0.0018, 40, 6), 0xb4b2ac)
  mergeStatic(hat)
  return hat
}

/** 赤いランドセル。原点は底の中央、かぶせは +Z */
export function createRandoseru(): Group {
  const bag = new Group()
  const [leather, metal, matte] = [brush(0.38), brush(0.25, 0.8), brush(0.8)]
  const red = 0x8c1a20
  leather(bag, roundedBox([0.235, 0.3, 0.12], 0.02), red, [0, 0.155, -0.02])
  leather(bag, roundedBox([0.222, 0.235, 0.05], 0.014), 0x84181e, [0, 0.13, 0.06])
  // 前から下まで回り込むかぶせと、縁の縫い目
  const flap = (u: number, v: number): Vec3 => {
    const long = v * 0.47
    const top = 0.17
    const x = (u - 0.5) * (0.24 - 0.05 * Math.max((v - 0.8) / 0.2, 0) ** 2)
    if (long < top) {
      const a = (long / top) * (Math.PI / 2)
      return [x, 0.3 + 0.012 * Math.sin(a), -0.08 + long + 0.005]
    }
    return [x, 0.312 - (long - top) - 0.004, 0.092 + 0.006 * Math.sin(((long - top) / 0.3) * Math.PI)]
  }
  leather(bag, sheet(20, 40, [1, 1], 1, (u, v) => flap(u, 1 - v)), red).castShadow = true
  for (const u of [0.035, 0.965]) matte(bag, pipe(Array.from({ length: 24 }, (_, i): Vec3 => {
    const [x, y, z] = flap(u, 0.06 + (i / 23) * 0.9)
    return [x, y + 0.001, z + 0.001]
  }), 0.001, 60, 4), 0xa8686a)
  // 錠前・肩ひも・脇の金具に下げたお守り
  metal(bag, roundedBox([0.036, 0.03, 0.014], 0.004), 0xa8a8a4, [0, 0.022, 0.088])
  for (const s of [-1, 1]) leather(bag, sheet(3, 24, [1, 1], 1, (u, v) => [s * 0.055 + (u - 0.5) * 0.04, 0.29 - v * 0.24, -0.082 - 0.075 * Math.sin(v * Math.PI)]), 0x7a161c)
  matte(bag, roundedBox([0.03, 0.046, 0.007], 0.004), 0x4a6a9c, [0.128, 0.19, 0.03], [0, Math.PI / 2, 0.06])
  matte(bag, pipe([[0.123, 0.265, 0.02], [0.13, 0.24, 0.028], [0.129, 0.214, 0.03]], 0.0016, 14, 5), 0xc0b8a0)
  mergeStatic(bag)
  return bag
}

/** 子どものクレヨンの絵。0 は家族と太陽、1 は花と蝶 */
function createCrayon(kind: 0 | 1): Texture {
  return createPicture(420, 300, 1140 + kind, (ctx, w, h, random) => {
    ctx.fillStyle = '#aba79a'
    ctx.fillRect(0, 0, w, h)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    // 蝋の掠れた線を、少しずつずらして重ねる
    const draw = (color: string, width: number, points: readonly (readonly [number, number])[]): void => {
      for (let k = 0; k < 4; k++) {
        ctx.globalAlpha = 0.5
        ctx.strokeStyle = color
        ctx.lineWidth = width * (0.5 + random() * 0.4)
        ctx.beginPath()
        for (const [i, [x, y]] of points.entries()) ctx[i === 0 ? 'moveTo' : 'lineTo'](x + (random() - 0.5) * width * 0.7, y + (random() - 0.5) * width * 0.7)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
    }
    const ring = (x: number, y: number, r: number, from = 0, to = 6.5): [number, number][] => Array.from({ length: 22 }, (_, i) => {
      const a = from + ((to - from) * i) / 21
      return [x + Math.cos(a) * r, y + Math.sin(a) * r * 1.05]
    })
    const scribble = (color: string, x: number, y: number, bw: number, bh: number): void => draw(color, 9, Array.from({ length: 16 }, (_, i): [number, number] => [x + (i % 2) * bw, y + (i / 15) * bh]))
    scribble('#4a8a3c', 6, h - 34, w - 14, 26)
    if (kind === 0) {
      draw('#c4482c', 10, ring(362, 52, 26))
      for (let i = 0; i < 9; i++) draw('#c4482c', 6, [[362 + Math.cos(i * 0.7) * 36, 52 + Math.sin(i * 0.7) * 36], [362 + Math.cos(i * 0.7) * 54, 52 + Math.sin(i * 0.7) * 54]])
      for (const [x, tall, cloth, hair] of [[92, 120, '#3c5a9c', '#2c2420'], [178, 112, '#b8648c', '#4a3020'], [256, 76, '#c4a02c', '#2c2420']] as const) {
        const [foot, r] = [h - 30, tall * 0.2]
        const top = foot - tall
        scribble(cloth, x - r * 0.8, top + r * 2, r * 1.6, tall * 0.4)
        draw('#a87454', 7, ring(x, top + r, r))
        draw(hair, 11, ring(x, top + r * 0.8, r, Math.PI, Math.PI * 2))
        for (const s of [-1, 1]) {
          draw('#2c2420', 6, [[x + s * r * 0.35, top + r * 0.9], [x + s * r * 0.35, top + r * 1.02]])
          draw('#a87454', 7, [[x + s * r * 0.8, top + r * 2.4], [x + s * r * 2, top + r * 3.2]])
          draw('#5a4a3c', 8, [[x + s * r * 0.4, top + r * 2 + tall * 0.4], [x + s * r * 0.45, foot]])
        }
        draw('#b0483c', 5, ring(x, top + r * 1.2, r * 0.42, 0.4, 2.7))
      }
    } else {
      for (const [x, y, tone] of [[88, 140, '#c44c5c'], [190, 110, '#c49a2c'], [300, 150, '#8a5ab0']] as const) {
        draw('#4a8a3c', 8, [[x, y + 24], [x + 4, h - 30]])
        for (let i = 0; i < 6; i++) draw(tone, 9, ring(x + Math.cos(i * 1.05) * 24, y + Math.sin(i * 1.05) * 24, 11))
        draw('#b8781c', 11, ring(x, y, 7))
      }
      for (const s of [-1, 1]) draw('#3c7aa8', 8, ring(356 + s * 17, 62, 15))
      draw('#2c2420', 6, [[356, 46], [356, 82]])
    }
  })
}

/** 居間の一角。白い壁に絵が貼られ、低い棚にランドセルが置いてある。壁は Z = 0 で、原点は床の中央 */
export function createChildRoom(library: SurfaceLibrary): Group {
  const room = new Group()
  addMesh(room, worldBox(8, 3, 0.1, 2.4), library.material('interior', 0xa8a294), [0, 1.5, -0.05])
  addMesh(room, worldBox(8, 0.08, 0.02), library.material('wood', 0xa08a70), [0, 0.04, 0.01])
  addMesh(room, worldBox(8, 0.1, 5, 1.2), library.material('wood', 0x9a7c5c), [0, -0.05, 2.4])
  const paper = (map: Texture): MeshStandardNodeMaterial => new MeshStandardNodeMaterial({ map, roughness: 0.92 })
  const tape = brush(0.7)
  for (const [i, [x, y, lean]] of ([[-0.42, 1.36, 0.03], [-0.93, 1.28, -0.05]] as const).entries()) {
    addMesh(room, new PlaneGeometry(0.42, 0.3), paper(createCrayon(i === 0 ? 0 : 1)), [x, y, 0.006], [0, 0, lean])
    for (const s of [-1, 1]) tape(room, new PlaneGeometry(0.05, 0.02), 0x9ab0a8, [x + s * 0.19, y + 0.142 + s * lean * 0.19, 0.008], [0, 0, -s * 0.7])
  }
  const shelf = createLowShelf(library, [1.5, 0.78, 0.34])
  shelf.position.set(-0.72, 0, 0.012)
  room.add(shelf)
  return room
}

/** 肩へ垂れる、母親の髪。体の座標に置く */
export function createShoulderHair(): Group {
  const hair = new Group()
  const strands = brush(0.55)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 44; i++) {
      const [a, k] = [i / 43, (i * 7) % 5]
      const from: Vec3 = [s * (0.052 + a * 0.05), 1.56, 0.05 - a * 0.09]
      const end = 1.275 + 0.024 * Math.sin(i * 2.3) + a * 0.03
      strands(hair, pipe([from, [s * (0.074 + a * 0.05), 1.47, 0.075 - a * 0.085], [s * (0.098 + a * 0.055), 1.385, 0.118 - a * 0.1 + k * 0.002], [s * (0.076 + a * 0.05 + 0.004 * Math.sin(i)), end, 0.146 - a * 0.09 + k * 0.002]], 0.0082 - 0.0011 * k, 22, 6), [0x2a1c14, 0x33221a, 0x241812][i % 3])
    }
  }
  mergeStatic(hair)
  return hair
}

/** 折り鶴や小さな人形など、棚の上の小物。原点は棚の上面 */
export function createKeepsakes(): Group {
  const set = new Group()
  const [matte, gloss] = [brush(0.85), brush(0.35)]
  // うさぎのぬいぐるみ
  const rabbit = 0xb0a296
  for (const [at, size] of [[[0, 0.06, 0], [0.05, 0.062, 0.046]], [[0, 0.145, 0.008], [0.042, 0.04, 0.038]], [[-0.03, 0.02, 0.045], [0.022, 0.02, 0.034]], [[0.03, 0.02, 0.045], [0.022, 0.02, 0.034]], [[-0.02, 0.215, 0], [0.012, 0.045, 0.008]], [[0.02, 0.212, -0.002], [0.012, 0.045, 0.008]], [[-0.05, 0.085, 0.02], [0.016, 0.034, 0.016]], [[0.05, 0.085, 0.02], [0.016, 0.034, 0.016]]] as const) matte(set, new SphereGeometry(1, 24, 16).scale(size[0], size[1], size[2]), rabbit, [...at])
  for (const s of [-1, 1]) gloss(set, new SphereGeometry(0.0042, 10, 8), 0x141010, [s * 0.016, 0.152, 0.043])
  matte(set, new SphereGeometry(0.0045, 10, 8), 0x8c5a58, [0, 0.14, 0.047])
  // 色鉛筆の入った缶
  gloss(set, turned([[0, 0], [0.032, 0], [0.032, 0.085], [0.03, 0.085], [0.03, 0.01], [0, 0.01]], 28), 0x7894a4, [0.15, 0, 0.01])
  for (let i = 0; i < 9; i++) matte(set, new CylinderGeometry(0.0035, 0.0035, 0.15, 6), [0xa83c34, 0x3c6aa0, 0xb8942c, 0x4a8a4c, 0x8a5a9c][i % 5], [0.15 + Math.cos(i * 2.2) * 0.018, 0.088, 0.01 + Math.sin(i * 2.2) * 0.018], [Math.sin(i * 2.2) * 0.14, 0, -Math.cos(i * 2.2) * 0.14])
  mergeStatic(set)
  return set
}
