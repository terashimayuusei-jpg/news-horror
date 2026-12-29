import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardNodeMaterial,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createRelief, projectUv, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, clamp01, markDynamic, smooth, type SurfaceLibrary, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { createBuriedHead } from './characters.ts'
import { brush, tinted } from './props.ts'

/** 畝の間隔と高さ（m） */
const FIELD = { row: 0.62, ridge: 0.13 } as const

/** 頂点の色。葉の模様に掛けて、外の葉ほど濃くする。plain は、模様を使わない遠くの株と切り株の色 */
const LEAF = {
  inner: new Color(1.08, 1.05, 0.9),
  outer: new Color(0.52, 0.68, 0.46),
  tired: new Color(1.05, 0.86, 0.5),
}
const PLAIN = { rib: new Color(0xe6e7d2), heart: new Color(0xc9d08a), green: new Color(0x6f9136), deep: new Color(0x3d6428) }

/** 葉の模様を、頂点の色で染め分ける材質 */
export const createLeafMaterial = (library: SurfaceLibrary): MeshStandardNodeMaterial => new MeshStandardNodeMaterial({ ...library.get('cabbageLeaf'), vertexColors: true, side: DoubleSide })

/** 模様のない、色だけの材質。遠くの株と切り株に使う */
const createPlainMaterial = (): MeshStandardNodeMaterial => new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.75, side: DoubleSide })

/** old は外葉の濃さ（0〜1）。縁は乾いて、ところどころ黄ばむ。 */
function paintLeaf(geometry: BufferGeometry, old: number, phase: number): BufferGeometry {
  const uv = geometry.getAttribute('uv')
  const colors = new Float32Array(uv.count * 3)
  const base = LEAF.inner.clone().lerp(LEAF.outer, old)
  const tone = new Color()
  for (let i = 0; i < uv.count; i++) {
    const [across, v] = [Math.abs(uv.getX(i) * 2 - 1), uv.getY(i)]
    tone.copy(base).lerp(LEAF.tired, old * smooth(0.75, 1, Math.max(across, v)) * (0.25 + 0.25 * Math.sin(v * 7 + phase * 3)))
    // 根元は、重なった葉の陰になる
    tone.multiplyScalar(0.72 + 0.28 * smooth(0, 0.35, v)).toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}

interface Blade {
  /** 根元の向き（Y 軸の周り）と、軸からの距離 */
  angle: number
  base: number
  length: number
  /** 根元の傾きと、先までに増える傾き（真上が0、ラジアン） */
  tilt: number
  bend: number
  halfWidth: number
  /** 縁が内側へ起き上がる強さと、縁の波打ち（m） */
  cup: number
  wave: number
  old: number
  detail: number
}

/** 軸が反りながら伸びる、1枚の葉。 */
function createBlade({ angle, base, length, tilt, bend, halfWidth, cup, wave, old, detail }: Blade): BufferGeometry {
  const spine: { r: number; y: number; lean: number }[] = []
  let [r, y] = [base, 0.015]
  for (let j = 0; j <= detail; j++) {
    const lean = tilt + bend * (j / detail)
    spine.push({ r, y, lean })
    r += (Math.sin(lean) * length) / detail
    y += (Math.cos(lean) * length) / detail
  }
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const geometry = sheet(detail, detail, [1, 1], 1, (u, v) => {
    const { r: along, y: height, lean } = spine[Math.round(v * detail)]
    const across = u * 2 - 1
    // 根元で細く、先は丸い
    const width = halfWidth * (v < 0.6 ? 0.42 + 0.58 * smooth(0, 0.6, v) : Math.sqrt(1 - ((v - 0.6) / 0.415) ** 2))
    const edge = Math.max(Math.abs(across) ** 2.5, v ** 6)
    const ruffle = wave * edge * Math.sin(v * 13 + across * 2.4 + angle * 7) + wave * 0.45 * Math.sin(v * 7 + across * 4 + angle * 3)
    const lift = cup * across * across * width + ruffle
    const out = along - Math.cos(lean) * lift
    const side = across * width
    return [sin * out + cos * side, Math.max(height + Math.sin(lean) * lift, 0.004), cos * out - sin * side]
  })
  return paintLeaf(geometry, old, angle)
}

/** 芯を包んで閉じた葉。spread は包む角度、belly は胴の太さの倍率、close は先が芯の上へ倒れ込む度合い。 */
function createWrap(angle: number, outer: number, high: number, spread: number, belly: number, detail: number, close: number): BufferGeometry {
  // 太さは高さだけで決める。葉ごとに変えると、内側の葉の白い軸が、外の葉を突き抜けて穴に見える
  const radius = (y: number): number => (0.032 + 0.068 * Math.sin(Math.PI * (0.16 + (y / 0.345) * 0.62))) * belly
  const geometry = sheet(detail, detail, [1, 1], 1, (u, v) => {
    const across = u * 2 - 1
    const fold = smooth(0.62, 1, v) * close
    const edge = Math.max(Math.abs(across) ** 4, v ** 6)
    const ruffle = edge * (0.2 + 0.8 * outer ** 2) * (0.007 + 0.006 * Math.sin(across * 6 + v * 9 + angle * 5))
    const r = (radius(high * v) + outer * 0.036) * (1 - fold) + ruffle
    const theta = angle + across * spread * (0.45 + 0.55 * Math.min(1, v * 2))
    // 葉の先は丸く、両端ほど低い
    const y = high * (v - 0.05 * v * across * across + 0.012 * v ** 5 * Math.sin(across * 5 + angle * 3)) - fold * high * 0.05 * Math.cos(across) + ruffle * 0.5
    return [Math.sin(theta) * r, y, Math.cos(theta) * r]
  })
  return paintLeaf(geometry, outer * 0.42, angle)
}

const mergeAll = (parts: readonly BufferGeometry[]): BufferGeometry => {
  const merged = mergeGeometries([...parts])
  for (const part of parts) part.dispose()
  return merged
}

/** 地面へ広がる外葉。front を渡すと、正面（+Z）の葉だけを低く寝かせる。 */
const createOuterLeaves = (random: () => number, count: number, detail: number, openFront = false): BufferGeometry[] =>
  Array.from({ length: count }, (_, k) => {
    const angle = k * 2.4 + random() * 0.35
    const low = openFront && Math.cos(angle) > 0.1
    return createBlade({
      angle,
      base: 0.05,
      length: 0.29 + random() * 0.09,
      tilt: low ? 1.35 : 0.62 + (k / count) * 0.45,
      bend: low ? 0.3 : 0.72 + random() * 0.4,
      halfWidth: 0.115 + random() * 0.025,
      cup: 0.35,
      wave: 0.017,
      old: 0.45 + (k / count) * 0.55,
      detail,
    })
  })

/** 巻いた白菜1株。planted なら、畑に生えたまま外葉を広げた姿になる。 */
export function createCabbageGeometry(seed: number, planted: boolean, detail = 12): BufferGeometry {
  const random = createRandom(seed)
  const parts: BufferGeometry[] = []
  // 葉の隙間から奥が抜けないよう、芯を入れる
  parts.push(paintLeaf(turned([[0.02, 0.01], [0.07, 0.06], [0.08, 0.14], [0.07, 0.23], [0.04, 0.29], [0, 0.3]], 14), 0.3, 0))
  const wraps = detail > 9 ? 10 : 6
  for (let k = 0; k < wraps; k++) {
    const outer = k / (wraps - 1)
    parts.push(createWrap(k * 2.4 + random() * 0.3, outer, 0.345 - outer * 0.05 + random() * 0.025, 1.05 + outer * 0.35, 1, detail, 0.66 - outer * 0.3))
  }
  if (planted) parts.push(...createOuterLeaves(random, detail > 9 ? 10 : 7, detail))
  return mergeAll(parts)
}

/** 遠くの株。形は、胴と、開いた葉の縁だけ。coarse なら、さらに数px にしか映らない畑の分になる。 */
function createFarCabbage(coarse: boolean): BufferGeometry {
  const ball = coarse ? turned([[0.11, 0.1], [0.1, 0.24], [0, 0.3]], 5) : turned([[0.08, 0.02], [0.12, 0.13], [0.105, 0.23], [0.055, 0.285], [0, 0.295]], 8)
  const skirt = coarse ? turned([[0.09, 0.12], [0.3, 0.15]], 6) : turned([[0.09, 0.03], [0.2, 0.19], [0.3, 0.15]], 9)
  const position = skirt.getAttribute('position')
  for (let i = 0; i < position.count; i++) position.setY(i, position.getY(i) + Math.sin(i * 2.1) * 0.035)
  skirt.computeVertexNormals()
  tinted(ball, (x, y, z) => PLAIN.rib.clone().lerp(PLAIN.green, 0.8 + 0.2 * Math.sin(Math.atan2(x, z) * 3) * smooth(0.28, 0.1, y)))
  tinted(skirt, (x, y) => PLAIN.green.clone().lerp(PLAIN.deep, clamp01(0.35 + Math.sin(x * 40) * 0.25 + y * 2)))
  return mergeAll([ball, skirt])
}

/** 収穫した白菜1つ。原点は根元。 */
export const createSingleCabbage = (library: SurfaceLibrary, seed: number): Object3D => markDynamic(addMesh(new Group(), createCabbageGeometry(seed, false, 20), createLeafMaterial(library)))

export interface CabbageField {
  object: Group
  /** 株を1つだけ抜いておく所。頭の混じった白菜と入れ替える */
  spots: readonly Object3D[]
}

/** 畝を立てた白菜畑。harvested に入る株は収穫済みで、切り株だけが残る。spots の株は、1つずつ隠せる。 */
export function createCabbageField(
  library: SurfaceLibrary,
  { seed, columns, from, to, step, harvested, spots, dense }: {
    seed: number
    columns: number
    /** 奥行きの範囲（Z） */
    from: number
    to: number
    /** 株の間隔（m） */
    step: number
    harvested: (x: number, z: number) => boolean
    /** 列の番号と、株の番号（手前が0） */
    spots: readonly (readonly [column: number, step: number])[]
    /** この距離までの株は、葉まで作り込む。カメラの足元の点から測る。middle が0なら、すべて遠くの株になる */
    dense: { x: number; z: number; near: number; middle: number }
  },
): CabbageField {
  const object = new Group()
  const random = createRandom(seed)
  const relief = createRelief(seed)
  const half = (columns - 1) / 2
  const wide = columns * FIELD.row
  const soil = library.material('soil', 0xf6dfc2)
  // 畝の山と、鍬の跡の凹凸
  const ground = sheet(columns * 6, Math.round((to - from) / 0.16), [wide, to - from], 1.7, (u, v) => {
    const [x, z] = [(u - 0.5) * wide, to + (from - to) * v]
    const ridge = Math.cos((x / FIELD.row) * Math.PI * 2) * 0.5 + 0.5
    return [x, ridge ** 0.7 * FIELD.ridge + relief(x * 7, z * 7) * 0.022 + relief(x * 19 + 5, z * 17) * 0.01, z]
  })
  addMesh(object, ground, soil).castShadow = false

  const leaf = createLeafMaterial(library)
  const plain = createPlainMaterial()
  const near = [1, 2, 3].map((seed) => ({ geometry: createCabbageGeometry(seed, true, 14), places: [] as Matrix4[] }))
  const middle = [4, 5].map((seed) => ({ geometry: createCabbageGeometry(seed, true, 6), places: [] as Matrix4[] }))
  const far = { geometry: createFarCabbage(dense.middle === 0), places: [] as Matrix4[] }
  const stumps: BufferGeometry[] = []
  const swappable: Object3D[] = []
  const up = new Vector3(0, 1, 0)
  const steps = Math.floor((to - from) / step)
  for (let c = 0; c < columns; c++) {
    for (let s = 0; s < steps; s++) {
      const [x, z] = [(c - half) * FIELD.row + (random() - 0.5) * 0.06, to - 0.2 - s * step + (random() - 0.5) * 0.07]
      const [turn, size, kind] = [random() * 6.28, 0.9 + random() * 0.24, random()]
      const y = FIELD.ridge * 0.9
      if (harvested(x, z)) {
        const stump = tinted(new CylinderGeometry(0.032, 0.026, 0.05, 9), (_, h) => (h > 0.02 ? PLAIN.heart : PLAIN.green))
        stumps.push(stump.translate(x, y + 0.02, z))
        // 切り落とした外葉が、足元に残る
        for (let k = 0; k < kind * 2.4; k++) {
          const fallen = createBlade({ angle: turn + k * 2.6, base: 0.03, length: 0.2 + kind * 0.08, tilt: 1.35, bend: 0.25, halfWidth: 0.08, cup: 0.3, wave: 0.012, old: 0.8, detail: 6 })
          tinted(fallen, PLAIN.green.clone().lerp(PLAIN.deep, random()).lerp(new Color(0x8a7a44), random() * 0.7))
          stumps.push(fallen.translate(x, y - 0.005, z))
        }
        continue
      }
      const matrix = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(up, turn), new Vector3(size, size, size))
      const spot = spots.findIndex(([column, order]) => column === c && order === s)
      if (spot >= 0) {
        const single = markDynamic(addMesh(object, near[spot % near.length].geometry.clone(), leaf))
        single.applyMatrix4(matrix)
        swappable[spot] = single
        continue
      }
      const distance = Math.hypot(x - dense.x, z - dense.z)
      const model = distance < dense.near ? near[Math.floor(kind * near.length)] : distance < dense.middle ? middle[Math.floor(kind * middle.length)] : far
      model.places.push(matrix)
    }
  }
  if (stumps.length > 0) addMesh(object, mergeAll(stumps.map((part) => (part.getIndex() ? part.toNonIndexed() : part))), plain)
  for (const { geometry, places } of [...near, ...middle, far]) {
    const mesh = markDynamic(new InstancedMesh(geometry, geometry === far.geometry ? plain : leaf, Math.max(places.length, 1)))
    mesh.count = places.length
    for (const [i, matrix] of places.entries()) {
      mesh.setMatrixAt(i, matrix)
      // 株ごとに、色を少しずつ変える
      const shade = 0.82 + random() * 0.3
      mesh.setColorAt(i, new Color(shade * (0.96 + random() * 0.12), shade, shade * 0.95))
    }
    mesh.castShadow = geometry !== far.geometry
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    object.add(mesh)
  }
  return { object, spots: swappable }
}

export interface CabbageHead {
  object: Group
  /** 指摘できる部分（顔） */
  target: Object3D
  /** planted なら、畑に生えたように外葉を広げる。tilt は顔を上へ向ける角度、lift は周りの葉から浮かせる高さ（m）。blink は1で目を閉じる。gaze は瞳の向き（-1〜1）、mouth は口の開き */
  setPose(pose: { planted: boolean; tilt: number; lift: number; blink: number; gaze: number; gazeY: number; mouth: number }): void
}

/** ANM-68: 葉の間から人の顔が覗く白菜。原点は根元、顔は +Z。放置すると、同じ物が自室の枕に載る。 */
export function createCabbageHead(library: SurfaceLibrary): CabbageHead {
  const object = markDynamic(new Group())
  const target = new Group()
  const leaf = createLeafMaterial(library)
  const face = createBuriedHead(library)
  face.object.position.set(0, 0.012, -0.012)
  target.add(face.object)
  const random = createRandom(68)
  // 顔だけを残して、横と後ろから包む
  const wraps = [Math.PI, 2.3, -2.3, 1.72, -1.72, 2.8, -2.8].map((angle, k) => createWrap(angle, 0.4 + k * 0.1, 0.33 - k * 0.008, 0.7, 1.24, 16, 0.1))
  // 後ろから頭の上を越えて、額まで被さる葉
  const hood = [0, 0.62, -0.62].map((turn, k) => {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
    const cover = sheet(16, 18, [1, 1], 1, (u, v) => {
      const across = (u * 2 - 1) * 1.05
      const edge = Math.max(Math.abs(u * 2 - 1) ** 4, v ** 7)
      const swell = 1 + k * 0.035 + edge * (0.05 + 0.07 * Math.sin(u * 9 + v * 6 + k * 2))
      const arc = -0.35 + v * (2.72 - Math.abs(turn) * 0.5) * (1 - 0.1 * across * across)
      const [x, y, z] = [Math.sin(across) * 0.106 * swell, 0.17 + Math.sin(arc) * 0.152 * swell * Math.cos(across * 0.7), -0.008 - Math.cos(arc) * 0.13 * swell * Math.cos(across)]
      return [x * cos + z * sin, y, z * cos - x * sin]
    })
    return paintLeaf(cover, 0.12 + k * 0.1, k)
  })
  // あごの下を隠す、寝た葉
  const collar = [-0.95, 0, 0.95].map((angle) =>
    createBlade({ angle, base: 0.05, length: 0.11, tilt: 1.05, bend: 0.2, halfWidth: 0.075, cup: 0.3, wave: 0.006, old: 0.25, detail: 12 }))
  addMesh(target, mergeAll([...wraps, ...hood, ...collar]), leaf)
  const skirt = addMesh(object, mergeAll(createOuterLeaves(random, 11, 12, true)), leaf)
  object.add(target)
  object.traverse((part) => {
    part.raycast = () => {}
    part.frustumCulled = false
  })
  return {
    object,
    target: face.object,
    setPose({ planted, tilt, lift, ...pose }) {
      target.rotation.x = -tilt
      target.position.y = lift
      skirt.visible = planted
      face.setPose(pose)
    },
  }
}

/** 収穫した白菜を詰めた段ボール箱。原点は底の中央、題字は +Z の面。 */
export function createCabbageBox(library: SurfaceLibrary, seed: number, leaf: MeshStandardNodeMaterial): Group {
  const box = new Group()
  const [w, h, d] = [0.52, 0.3, 0.36]
  const card = library.material('cardboard', 0xe6cda4)
  for (const s of [-1, 1]) {
    addMesh(box, roundedBox([w, h, 0.012], 0.003, 0.5), card, [0, h / 2, (s * d) / 2])
    addMesh(box, roundedBox([0.012, h, d], 0.003, 0.5), card, [(s * w) / 2, h / 2, 0])
    // 開いた蓋
    addMesh(box, roundedBox([w, 0.15, 0.008], 0.002, 0.5), card, [0, h + 0.035, s * (d / 2 + 0.064)], [s * 1.05, 0, 0])
  }
  addMesh(box, worldBox(w, 0.01, d, 0.5), card, [0, 0.01, 0])
  const label = createPicture(384, 200, seed, (ctx, width, height) => {
    ctx.fillStyle = '#e0c497'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#24713c'
    ctx.font = '900 92px "Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('白 菜', width / 2, 74)
    ctx.font = '700 34px "Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
    ctx.fillText('北区 共同出荷', width / 2, 158)
  })
  addMesh(box, new PlaneGeometry(0.4, 0.2), new MeshStandardNodeMaterial({ map: label, roughness: 0.9 }), [0, h * 0.48, d / 2 + 0.0075])
  for (const [i, [x, z]] of ([[-0.13, -0.07], [0.12, -0.06], [-0.12, 0.09], [0.13, 0.08]] as const).entries()) {
    addMesh(box, createCabbageGeometry(seed + i, false, 8), leaf, [x, 0.05, z], [(i - 1.5) * 0.08, i * 1.9, (i % 2) * 0.16 - 0.08])
  }
  return box
}

/** 荷台に箱を積んだ軽トラック。原点は車体の中央の真下、前は +X。 */
export function createKeiTruck(library: SurfaceLibrary): Group {
  const truck = new Group()
  const white = new MeshStandardNodeMaterial({ color: 0xd9dcda, roughness: 0.38, metalness: 0.1 })
  const paint = brush(0.55)
  const glass = new MeshStandardNodeMaterial({ color: 0x1b2429, roughness: 0.12, metalness: 0.4 })
  const [length, width] = [3.35, 1.46]
  // 運転台。前の窓は、上ほど後ろへ寝る
  const cab = roundedBox([1.18, 1.18, width], 0.07, 2)
  const position = cab.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const rise = smooth(-0.02, 0.59, position.getY(i))
    if (position.getX(i) > 0) position.setX(i, position.getX(i) - rise * 0.3)
    position.setZ(i, position.getZ(i) * (1 - rise * 0.07))
  }
  cab.computeVertexNormals()
  addMesh(truck, cab, white, [length / 2 - 0.6, 1.13, 0])
  const front = length / 2 - 0.01
  addMesh(truck, roundedBox([0.02, 0.5, 1.2], 0.008, 1), glass, [front - 0.165, 1.43, 0], [0, 0, 0.44])
  for (const s of [-1, 1]) {
    // 横の窓・扉の合わせ目・取っ手・前照灯・ミラー
    addMesh(truck, roundedBox([0.62, 0.38, 0.012], 0.004, 1), glass, [front - 0.72, 1.44, s * (width / 2 - 0.031)], [s * -0.07, 0, 0])
    for (const x of [front - 1.06, front - 0.33]) addMesh(truck, worldBox(0.008, 0.62, 0.006), library.material('paintedMetal', 0x5a5f60, 0.3), [x, 0.93, s * (width / 2)])
    paint(truck, roundedBox([0.13, 0.03, 0.02], 0.006, 1), 0x2a2c2d, [front - 0.93, 1.16, s * (width / 2 + 0.006)])
    addMesh(truck, roundedBox([0.03, 0.17, 0.25], 0.02, 1), new MeshStandardNodeMaterial({ color: 0xe9eef0, roughness: 0.15, metalness: 0.5 }), [front + 0.005, 0.82, s * 0.52])
    paint(truck, roundedBox([0.03, 0.06, 0.12], 0.01, 1), 0xd07a1e, [front + 0.006, 0.7, s * 0.55])
    paint(truck, roundedBox([0.05, 0.2, 0.13], 0.02, 1), 0x25282a, [front - 0.2, 1.42, s * (width / 2 + 0.12)])
    for (const x of [front - 0.52, -length / 2 + 0.55]) {
      paint(truck, new TorusGeometry(0.2, 0.072, 12, 28), 0x1c1c1d, [x, 0.27, s * (width / 2 - 0.09)])
      addMesh(truck, new CylinderGeometry(0.15, 0.15, 0.07, 20), library.material('paintedMetal', 0xb9bdbd, 0.6), [x, 0.27, s * (width / 2 - 0.075)], [Math.PI / 2, 0, 0])
    }
  }
  paint(truck, roundedBox([0.09, 0.2, width - 0.02], 0.03, 1), 0x33373a, [front, 0.5, 0])
  paint(truck, roundedBox([0.012, 0.1, 0.34], 0.003, 1), 0xe8c820, [front + 0.052, 0.52, 0])
  paint(truck, worldBox(length - 0.2, 0.14, 0.7), 0x26282a, [-0.05, 0.42, 0])
  // 荷台と、3方のあおり
  const [bed, middle] = [1.98, -length / 2 + 1]
  addMesh(truck, roundedBox([bed, 0.06, width], 0.01, 2), white, [middle, 0.66, 0])
  for (const s of [-1, 1]) {
    addMesh(truck, roundedBox([bed, 0.28, 0.03], 0.01, 2), white, [middle, 0.83, s * (width / 2 - 0.015)])
    for (let i = 0; i < 4; i++) addMesh(truck, roundedBox([0.05, 0.24, 0.02], 0.006, 1), white, [middle - 0.75 + i * 0.5, 0.82, s * (width / 2 + 0.008)])
  }
  addMesh(truck, roundedBox([0.03, 0.28, width], 0.01, 2), white, [-length / 2 + 0.015, 0.83, 0])
  // 運転台を守る鳥居
  for (const z of [-0.6, 0, 0.6]) addMesh(truck, new CylinderGeometry(0.018, 0.018, 0.95, 8), white, [middle + bed / 2 - 0.04, 1.16, z])
  for (const y of [1.3, 1.62]) addMesh(truck, new CylinderGeometry(0.018, 0.018, 1.24, 8), white, [middle + bed / 2 - 0.04, y, 0], [Math.PI / 2, 0, 0])
  // 2段に積んだ箱。上の段は、1つ少ない
  const leaf = createLeafMaterial(library)
  for (let i = 0; i < 10; i++) {
    const [upper, side] = [i >= 6, i % 2 === 0 ? -1 : 1]
    const box = createCabbageBox(library, 40, leaf)
    box.position.set(middle - 0.62 + Math.floor((upper ? i - 6 : i) / 2) * 0.6, upper ? 1.0 : 0.69, side * 0.32)
    box.rotation.y = side < 0 ? Math.PI : 0
    truck.add(box)
  }
  return truck
}

/** 骨組みに白いビニールを張った温室。長さは Z 方向。 */
export function createGreenhouse(library: SurfaceLibrary, length: number): Group {
  const house = new Group()
  const [radius, high] = [2.6, 2.7]
  const film = new MeshStandardNodeMaterial({ color: 0xdfe6e6, roughness: 0.4, side: DoubleSide })
  const arch = (u: number, r = radius): readonly [number, number] => {
    const a = Math.PI * (1 - u)
    return [Math.cos(a) * r, Math.sin(a) ** 0.72 * high]
  }
  addMesh(house, sheet(20, Math.round(length * 2), [8, length], 1, (u, v) => {
    const [x, y] = arch(u)
    // 骨と骨の間で、少したるむ
    const slack = 1 - 0.018 * Math.sin(v * length * Math.PI) ** 2
    return [x * slack, y * slack, (v - 0.5) * length]
  }), film)
  const steel = library.material('paintedMetal', 0x9ea5a6, 0.6)
  for (let i = 0; i <= length; i++) {
    const points = Array.from({ length: 13 }, (_, k) => arch(k / 12, radius + 0.02))
    for (let k = 1; k < points.length; k++) {
      const [[x0, y0], [x1, y1]] = [points[k - 1], points[k]]
      addMesh(house, worldBox(Math.hypot(x1 - x0, y1 - y0) + 0.02, 0.035, 0.035), steel, [(x0 + x1) / 2, (y0 + y1) / 2 + 0.01, i - length / 2], [0, 0, Math.atan2(y1 - y0, x1 - x0)])
    }
  }
  // 妻面と、開いた出入口
  addMesh(house, sheet(20, 4, [5, 3], 1, (u, v) => {
    const [x, y] = arch(u)
    return [x, y * v, length / 2]
  }), film)
  addMesh(house, worldBox(1.3, 1.95, 0.03), library.material('paintedMetal', 0x2c3530, 0.2), [0, 0.98, length / 2 + 0.02])
  return house
}

/** 霞んだ山並み。near ほど濃い。 */
export function createMountains(seed: number, width: number, height: number, tone: number): Group {
  const relief = createRelief(seed)
  const ridge = (x: number): number => 0.62 + relief(x * 3.1, 0.5) * 0.3 + relief(x * 9.7, 3) * 0.09 + relief(x * 31, 7) * 0.025
  const parent = new Group()
  const material = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 1, side: DoubleSide })
  const face = sheet(110, 7, [1, 1], 1, (u, v) => {
    const x = u * 6
    return [(u - 0.5) * width, ridge(x) * height * v, (relief(x * 6, v * 4) * 0.1 - v * 0.5) * height]
  })
  const base = new Color(tone)
  tinted(face, (x, y) => base.clone().multiplyScalar(0.86 + 0.2 * (y / height) + relief(x * 0.12, y * 0.2) * 0.12))
  addMesh(parent, face, material)
  return parent
}

/** 遠くの防風林の並木。 */
export function createTreeLine(seed: number, length: number): Group {
  const random = createRandom(seed)
  const parts: BufferGeometry[] = []
  for (let x = -length / 2; x < length / 2; x += 1.5 + random() * 1.6) {
    const [size, tall] = [1 + random() * 0.8, 5 + random() * 4]
    // 杉のように、段ごとに枝の先が張り出す
    const layers = 9
    const profile = Array.from({ length: layers * 2 + 1 }, (_, k): [number, number] => {
      const rise = k / (layers * 2)
      return [size * (1 - rise) ** 0.75 * (k % 2 === 0 ? 1 : 0.68) + 0.02, tall * (0.1 + rise * 0.9)]
    })
    const crown = turned(profile, 11)
    const position = crown.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      const push = 0.72 + random() * 0.5
      position.setXYZ(i, position.getX(i) * push, position.getY(i) + (random() - 0.5) * 0.4, position.getZ(i) * push)
    }
    crown.computeVertexNormals()
    const tone = new Color(0x3c4a36).multiplyScalar(0.8 + random() * 0.4)
    parts.push(tinted(crown.translate(x, 0, (random() - 0.5) * 3), (_, y) => tone.clone().multiplyScalar(0.7 + 0.5 * (y / tall))))
  }
  const parent = new Group()
  addMesh(parent, mergeAll(parts), new MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 }))
  return parent
}

/** 取材のマイク。風よけのスポンジと、局名の札。原点はスポンジの中心で、柄は -Y へ伸びる。 */
export function createReporterMic(library: SurfaceLibrary): Group {
  const mic = new Group()
  const foam = projectUv(new SphereGeometry(0.036, 24, 18).scale(1, 1.22, 1), 0.05)
  addMesh(mic, foam, library.material('cloth', 0x2a2d33))
  const paint = brush(0.45)
  paint(mic, new CylinderGeometry(0.014, 0.017, 0.24, 16), 0x17181b, [0, -0.15, 0])
  const logo = createPicture(256, 160, 5, (ctx, width, height) => {
    ctx.fillStyle = '#10204c'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#ffffff'
    ctx.font = '900 56px "Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('東都', width / 2, 50)
    ctx.fillText('放送', width / 2, 112)
  })
  addMesh(mic, new BoxGeometry(0.066, 0.044, 0.066), new MeshStandardNodeMaterial({ map: logo, roughness: 0.5 }), [0, -0.072, 0])
  return mic
}
