import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  type Camera,
  CatmullRomCurve3,
  Color,
  DataTexture,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  NoColorSpace,
  type Object3D,
  Quaternion,
  RepeatWrapping,
  SkinnedMesh,
  SRGBColorSpace,
  type Texture,
  TubeGeometry,
  Uint16BufferAttribute,
  Vector3,
} from 'three/webgpu'
import { float, length, mix, smoothstep, texture, uniform, uv, vec3 } from 'three/tsl'
import type { Vec3 } from '../kit.ts'

/**
 * 立てこもり犯。`turning_man.glb` に、頭の形から作った目出し帽をかぶせる。
 * 使い方と、試し撮りで決めた構図・灯は docs/standoff.md にある。
 */
export const STANDOFF = {
  /** 立ち位置（窓の中心が X = 0、外壁の面が Z = 0、2階の床が Y = 3.2）と、体の向き（ラジアン） */
  at: [-0.225, 3.2, -0.56],
  turn: -1.24,
  /** 中継カメラの位置。動かさず、ズームだけで寄る */
  camera: [1.6, 1.7, 14],
  /** 引き・寄りきったとき・その後もゆっくり寄った最後の画角（度） */
  wideFov: 19,
  closeFov: 1.02,
  creep: 0.2,
  /** ズームの始まりと終わり、気づく前の瞬きの時刻（枠の始まりからの秒数）と、瞬きの間隔 */
  zoomFrom: 1,
  zoomTo: 4,
  blinkAt: 4.75,
  blinkEvery: 4.3,
  /** 横顔のアップになってから、カメラに気づくまでの秒数 */
  noticeAfter: 2.4,
  /** 気づいてから、目が動ききるまで・険しい顔になるまでの秒数と、首が動き始める遅れ */
  eyeSeconds: 0.12,
  frownSeconds: 0.2,
  headDelay: 0.06,
  /** 首が追いつく速さ（1秒あたり）と、振り向く角度（ラジアン） */
  headRate: 13,
  headTurn: 0.76,
  /** 瞳が動ける限界の角度（ラジアン） */
  eyeYaw: 0.62,
  eyePitch: 0.4,
  /** 目の骨の正面に対する、瞳のずれ（ラジアン） */
  pupilPitch: 0.075,
  cloth: 0x25262b,
  coat: 0x6b6d72,
  trousers: 0x5a5c60,
  shirt: 0x08080a,
  /** 帽子・上着・ズボンの明るさと、肌の色 */
  shade: 0.75,
  skin: 0xf0e4dc,
} as const

// 頭のモデルを写し取る格子。首から額までは高さごと、額から上は仰角ごとに、頭の軸からの半径を持つ
const HEM_Y = 1.375
const CROWN_Y = 1.6
const NECK_ROWS = 58
const CROWN_ROWS = 40
const ROWS = NECK_ROWS + CROWN_ROWS
const COLUMNS = 176
/** 布の浮き（m） */
const CLOTH_GAP = 0.0032
/** 目の穴の中心の高さ */
const EYE_Y = 1.604

const axisZ = (y: number): number => 0.012 - 0.035 * MathUtils.clamp((1.56 - y) / 0.12, 0, 1)

/** 目の穴の縁までの、おおよその距離。負なら穴の中。眉まで見える、横長の1つの穴 */
function eyeHole(x: number, y: number): number {
  const u = Math.abs(x / 0.0625)
  const v = Math.abs((y - 1.6125) / (0.0305 - 0.006 * Math.exp(-(x * x) / 0.00014)))
  return ((u ** 2.8 + v ** 2.8) ** (1 / 2.8) - 1) * 0.026
}

/** 名前の重なりを避けるために読み込み時に付く番号を除いた名前 */
const plainName = (node: Object3D): string => node.name.replace(/_\d+$/, '')

let knitCache: { shade: Texture; relief: Texture } | null = null

/** 編み目の明暗と起伏。1度だけ作る */
function knit(): { shade: Texture; relief: Texture } {
  if (knitCache) return knitCache
  const size = 512
  const stitch = size / 16
  const height = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const across = Math.abs(((x / stitch) % 1) - 0.5) * 2
      const along = (y / stitch + across * 0.75 + 1) % 1
      const arc = Math.sqrt(Math.max(0, 1 - ((across - 0.5) / 0.5) ** 2))
      const loop = Math.sqrt(Math.max(0, 1 - ((along - 0.5) / 0.56) ** 2))
      height[y * size + x] = arc * (0.55 + 0.45 * loop) * (Math.floor(x / stitch) % 4 < 2 ? 1 : 0.72)
    }
  }
  const at = (x: number, y: number): number => height[((y + size) % size) * size + ((x + size) % size)]
  let seed = 5
  const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647

  const shade = new Uint8Array(size * size * 4)
  const relief = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const value = (0.35 + 0.65 * at(x, y)) * (0.86 + 0.14 * random()) * 255
      shade.set([value, value, value, 255], i)
      const dx = (at(x - 1, y) - at(x + 1, y)) * 5
      const dy = (at(x, y - 1) - at(x, y + 1)) * 5
      const scale = 127.5 / Math.hypot(dx, dy, 1)
      relief.set([dx * scale + 127.5, dy * scale + 127.5, scale + 127.5, 255], i)
    }
  }
  const toTexture = (data: Uint8Array<ArrayBuffer>, colorSpace: string): Texture => {
    const map = new DataTexture(data, size, size)
    map.wrapS = map.wrapT = RepeatWrapping
    map.magFilter = LinearFilter
    map.minFilter = LinearMipmapLinearFilter
    map.generateMipmaps = true
    map.anisotropy = 8
    map.colorSpace = colorSpace
    map.needsUpdate = true
    return map
  }
  knitCache = { shade: toTexture(shade, SRGBColorSpace), relief: toTexture(relief, NoColorSpace) }
  return knitCache
}

/** 布の下になる皮膚を除いた頭。残すと、薄い布を突き抜ける。頂点は元の形と共有する */
function openSkin(source: BufferGeometry, index: BufferAttribute): BufferGeometry {
  const position = source.getAttribute('position')
  const shown = (i: number): boolean =>
    position.getZ(i) > 0.02 && Math.abs(position.getY(i) - 1.605) < 0.07 && eyeHole(position.getX(i), position.getY(i)) < 0.0085
  const kept: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    if (corners.some(shown)) kept.push(...corners)
  }
  const face = new BufferGeometry()
  for (const [name, attribute] of Object.entries(source.attributes)) face.setAttribute(name, attribute)
  face.morphAttributes = source.morphAttributes
  face.morphTargetsRelative = source.morphTargetsRelative
  return face.setIndex(kept)
}

/** 頭の面を格子へ写し取り、くぼみを張った布のように埋めた半径と、骨の重みを借りる頂点の番号 */
function measureHead(source: BufferGeometry, index: BufferAttribute): { radius: Float32Array; nearest: Int32Array } {
  const position = source.getAttribute('position')
  let radius = new Float32Array(ROWS * COLUMNS)
  const nearest = new Int32Array(ROWS * COLUMNS).fill(-1)
  const cell = (row: number, column: number): number =>
    MathUtils.clamp(row, 0, ROWS - 1) * COLUMNS + MathUtils.euclideanModulo(column, COLUMNS)

  const mark = (x: number, y: number, z: number, vertex: number): void => {
    if (y < HEM_Y) return
    const depth = z - axisZ(y)
    const flat = Math.hypot(x, depth)
    const below = y < CROWN_Y
    const row = below
      ? ((y - HEM_Y) / (CROWN_Y - HEM_Y)) * NECK_ROWS
      : NECK_ROWS + (Math.atan2(y - CROWN_Y, flat) / (Math.PI / 2)) * (CROWN_ROWS - 1)
    const distance = below ? flat : Math.hypot(flat, y - CROWN_Y)
    const k = cell(Math.round(row), Math.round((Math.atan2(x, depth) / (Math.PI * 2)) * COLUMNS))
    if (distance > radius[k]) {
      radius[k] = distance
      nearest[k] = vertex
    }
  }
  // 三角形の中の10点を写す。頂点だけでは、格子に隙間が残る
  const samples = [
    [1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5],
    [0.33, 0.33, 0.34], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6],
  ]
  const a = new Vector3()
  const b = new Vector3()
  const c = new Vector3()
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i))
    b.fromBufferAttribute(position, index.getX(i + 1))
    c.fromBufferAttribute(position, index.getX(i + 2))
    for (const [u, v, w] of samples) {
      mark(a.x * u + b.x * v + c.x * w, a.y * u + b.y * v + c.y * w, a.z * u + b.z * v + c.z * w, index.getX(i))
    }
  }

  // 写らなかった升は、隣から埋める
  for (let pass = 0; pass < 40; pass++) {
    for (let row = 0; row < ROWS; row++) {
      for (let column = 0; column < COLUMNS; column++) {
        const k = cell(row, column)
        if (nearest[k] >= 0) continue
        const around = [cell(row + 1, column), cell(row - 1, column), cell(row, column + 1), cell(row, column - 1)].filter((n) => radius[n] > 0)
        if (around.length < 2) continue
        radius[k] = around.reduce((sum, n) => sum + radius[n], 0) / around.length
        nearest[k] = nearest[around[around.length - 1]]
      }
    }
  }
  // 首の下は、裾へ向けてわずかに広げる
  for (let column = 0; column < COLUMNS; column++) {
    let first = 0
    while (first < NECK_ROWS && nearest[cell(first, column)] < 0) first++
    for (let row = first - 1; row >= 0; row--) {
      radius[cell(row, column)] = radius[cell(row + 1, column)] + 0.001
      nearest[cell(row, column)] = nearest[cell(row + 1, column)]
    }
  }

  const blur = (from: Float32Array): Float32Array<ArrayBuffer> => {
    const to = new Float32Array(from.length)
    for (let row = 0; row < ROWS; row++) {
      for (let column = 0; column < COLUMNS; column++) {
        const sides = from[cell(row + 1, column)] + from[cell(row - 1, column)] + from[cell(row, column + 1)] + from[cell(row, column - 1)]
        to[cell(row, column)] = sides * 0.2 + from[cell(row, column)] * 0.2
      }
    }
    return to
  }
  const skin = radius.slice()
  for (let pass = 0; pass < 70; pass++) {
    const smoothed = blur(radius)
    radius = radius.map((value, k) => Math.max(value - 0.00004, smoothed[k]))
  }
  for (let pass = 0; pass < 14; pass++) radius = blur(radius).map((value, k) => Math.max(value, skin[k] - 0.0012))
  radius = blur(blur(radius))
  // 頭のてっぺんは1点に集まるので、半径を揃える
  const top = (ROWS - 1) * COLUMNS
  radius.fill(radius.subarray(top).reduce((sum, value) => sum + value, 0) / COLUMNS, top)
  return { radius, nearest }
}

/** 首に寄るしわと、頭の布のわずかなたるみ（m） */
function slack(row: number, angle: number): number {
  const wave = (x: number, y: number): number =>
    Math.sin(x * 3.1 + y * 1.7) * 0.5 + Math.sin(x * 5.3 - y * 2.9 + 1.3) * 0.3 + Math.sin(x * 1.3 + y * 6.1 + 4) * 0.2
  const y = row < NECK_ROWS ? HEM_Y + ((CROWN_Y - HEM_Y) * row) / NECK_ROWS : CROWN_Y + ((row - NECK_ROWS) / CROWN_ROWS) * 0.12
  const neck = MathUtils.clamp((1.52 - y) / 0.05, 0, 1)
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  return neck * 0.003 * Math.sin(y * 330 + 2.2 * wave(s * 2, c * 2) + 1) + 0.0011 * wave(s * 4 + y * 30, c * 4 + y * 22)
}

/** 目出し帽の布と、目の穴の縁。頭と同じ骨で動く */
function createCloth(head: SkinnedMesh, index: BufferAttribute): BufferGeometry[] {
  const source: BufferGeometry = head.geometry
  const { radius, nearest } = measureHead(source, index)
  const sample = (row: number, column: number): number =>
    radius[Math.min(ROWS - 1, row) * COLUMNS + MathUtils.euclideanModulo(column, COLUMNS)]
  /** 格子の上の位置（端数も可）にあたる、布の表面 */
  const surface = (row: number, column: number): Vec3 => {
    const angle = (column / COLUMNS) * Math.PI * 2
    const r0 = Math.min(ROWS - 1, Math.floor(row))
    const c0 = Math.floor(column)
    const lower = MathUtils.lerp(sample(r0, c0), sample(r0, c0 + 1), column - c0)
    const upper = MathUtils.lerp(sample(r0 + 1, c0), sample(r0 + 1, c0 + 1), column - c0)
    const reach = MathUtils.lerp(lower, upper, row - r0) + CLOTH_GAP + slack(row, angle)
    if (row <= NECK_ROWS) {
      const y = HEM_Y + ((CROWN_Y - HEM_Y) * row) / NECK_ROWS
      return [reach * Math.sin(angle), y, axisZ(y) + reach * Math.cos(angle)]
    }
    const rise = ((row - NECK_ROWS) / (CROWN_ROWS - 1)) * (Math.PI / 2)
    const flat = reach * Math.cos(rise)
    return [flat * Math.sin(angle), CROWN_Y + reach * Math.sin(rise), axisZ(CROWN_Y) + flat * Math.cos(angle)]
  }

  const joints = source.getAttribute('skinIndex')
  const weights = source.getAttribute('skinWeight')
  const positions: number[] = []
  const uvs: number[] = []
  const skinIndex: number[] = []
  const skinWeight: number[] = []
  /** 目の穴の縁までの距離。後頭部では1 */
  const open: number[] = []
  const stride = COLUMNS + 1
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column <= COLUMNS; column++) {
      const turn = column % COLUMNS
      const point = surface(row, turn)
      positions.push(...point)
      uvs.push((column / COLUMNS) * 9, (row < NECK_ROWS ? row * 0.0038 : NECK_ROWS * 0.0038 + (row - NECK_ROWS) * 0.0047) / 0.068)
      open.push(Math.cos((column / COLUMNS) * Math.PI * 2) > 0.2 ? eyeHole(point[0], point[1]) : 1)
      const vertex = nearest[row * COLUMNS + turn]
      for (let i = 0; i < 4; i++) {
        skinIndex.push(joints.getComponent(vertex, i))
        skinWeight.push(weights.getComponent(vertex, i))
      }
    }
  }

  // 穴の縁をまたぐ三角形は、縁の線で切る
  const edges = new Map<string, number>()
  const cut = (a: number, b: number): number => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`
    const known = edges.get(key)
    if (known !== undefined) return known
    const t = open[a] / (open[a] - open[b])
    const added = positions.length / 3
    for (let i = 0; i < 3; i++) positions.push(MathUtils.lerp(positions[a * 3 + i], positions[b * 3 + i], t))
    for (let i = 0; i < 2; i++) uvs.push(MathUtils.lerp(uvs[a * 2 + i], uvs[b * 2 + i], t))
    for (let i = 0; i < 4; i++) {
      skinIndex.push(skinIndex[a * 4 + i])
      skinWeight.push(skinWeight[a * 4 + i])
    }
    edges.set(key, added)
    return added
  }
  const faces: number[] = []
  for (let row = 0; row < ROWS - 1; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      const near = row * stride + column
      const far = near + stride
      for (const corners of [[near, near + 1, far + 1], [near, far + 1, far]]) {
        const outline: number[] = []
        corners.forEach((a, i) => {
          const b = corners[(i + 1) % 3]
          if (open[a] >= 0) outline.push(a)
          if (open[a] >= 0 !== open[b] >= 0) outline.push(cut(a, b))
        })
        for (let i = 2; i < outline.length; i++) faces.push(outline[0], outline[i - 1], outline[i])
      }
    }
  }
  const cloth = new BufferGeometry()
  cloth.setAttribute('position', new Float32BufferAttribute(positions, 3))
  cloth.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  cloth.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndex, 4))
  cloth.setAttribute('skinWeight', new Float32BufferAttribute(skinWeight, 4))
  cloth.setIndex(faces)
  cloth.computeVertexNormals()
  // 後頭部の継ぎ目で、陰影を途切れさせない
  const normals = cloth.getAttribute('normal')
  const [left, right] = [new Vector3(), new Vector3()]
  for (let row = 0; row < ROWS; row++) {
    const a = row * stride
    left.fromBufferAttribute(normals, a).add(right.fromBufferAttribute(normals, a + COLUMNS)).normalize()
    normals.setXYZ(a, left.x, left.y, left.z)
    normals.setXYZ(a + COLUMNS, left.x, left.y, left.z)
  }

  /** 正面から見た位置（x, y）にあたる布の表面を、少しずつ近づけて求める */
  const surfaceAt = (x: number, y: number): Vector3 => {
    let column = (Math.asin(MathUtils.clamp(x / 0.1, -0.95, 0.95)) / (Math.PI * 2)) * COLUMNS
    let row = y < CROWN_Y ? ((y - HEM_Y) / (CROWN_Y - HEM_Y)) * NECK_ROWS : NECK_ROWS + (y - CROWN_Y) / 0.0048
    const at = (r: number, c: number): Vec3 => surface(Math.max(0, r), MathUtils.euclideanModulo(c, COLUMNS))
    const step = 0.05
    for (let pass = 0; pass < 25; pass++) {
      const here = at(row, column)
      const up = at(row + step, column)
      const side = at(row, column + step)
      const [xr, yr] = [(up[0] - here[0]) / step, (up[1] - here[1]) / step]
      const [xc, yc] = [(side[0] - here[0]) / step, (side[1] - here[1]) / step]
      const determinant = xr * yc - xc * yr
      const [dx, dy] = [x - here[0], y - here[1]]
      row += (0.7 * (dx * yc - xc * dy)) / determinant
      column += (0.7 * (xr * dy - yr * dx)) / determinant
    }
    return new Vector3(...at(row, column))
  }
  const rim: Vector3[] = []
  for (let i = 0; i < 96; i++) {
    const angle = (i / 96) * Math.PI * 2
    let inside = 0
    let outside = 0.09
    for (let pass = 0; pass < 24; pass++) {
      const middle = (inside + outside) / 2
      if (eyeHole(Math.cos(angle) * middle, EYE_Y + Math.sin(angle) * middle) < 0) inside = middle
      else outside = middle
    }
    rim.push(surfaceAt(Math.cos(angle) * inside, EYE_Y + Math.sin(angle) * inside))
  }
  const hem = new TubeGeometry(new CatmullRomCurve3(rim, true), 160, 0.0021, 8, true)
  const count = hem.getAttribute('position').count
  const headBone = head.skeleton.bones.findIndex((bone) => plainName(bone) === 'Head')
  hem.setAttribute('skinIndex', new Uint16BufferAttribute(Array.from({ length: count }, () => [headBone, 0, 0, 0]).flat(), 4))
  hem.setAttribute('skinWeight', new Float32BufferAttribute(Array.from({ length: count }, () => [1, 0, 0, 0]).flat(), 4))
  const along = hem.getAttribute('uv')
  for (let i = 0; i < count; i++) along.setXY(i, along.getX(i) * 4, along.getY(i) * 0.25)
  return [cloth, hem]
}

export interface StandoffPose {
  /** 0 = 横を見ている / 1 = カメラを見ている */
  look: number
  /** 首の振り向き（0〜1） */
  turn: number
  /** 眉を寄せた険しさ（0〜1） */
  frown: number
  blink: number
  /** 頭のわずかな揺れ（ラジアン） */
  sway: number
  /** 顔を上げる角度と、首をかしげる角度（ラジアン）。自室で覗き込むときだけ使う */
  raise?: number
  tilt?: number
}

export interface StandoffShot {
  position: Vec3
  target: Vec3
  fov: number
  roll: number
}

const ease = (from: number, to: number, value: number): number => MathUtils.smoothstep(value, from, to)

/**
 * 犯人の動き。
 * @param seconds 映像が始まってからの秒数
 * @param noticed カメラに気づいてからの秒数。気づく前は負
 */
export function standoffPose(seconds: number, noticed: number): StandoffPose {
  const { blinkAt, blinkEvery, eyeSeconds, frownSeconds, headDelay, headRate } = STANDOFF
  /** いちばん近い瞬きからの秒数 */
  const fromBlink = MathUtils.euclideanModulo(seconds - blinkAt + blinkEvery / 2, blinkEvery) - blinkEvery / 2
  return {
    look: ease(0, eyeSeconds, noticed),
    turn: noticed > headDelay ? 1 - Math.exp((headDelay - noticed) * headRate) : 0,
    frown: ease(0, frownSeconds, noticed),
    // 睨み始めたら、瞬きをしない
    blink: noticed >= 0 ? 0 : Math.max(0, 1 - Math.abs(fromBlink) / 0.11),
    sway: 0.012 * Math.sin(seconds * 1.3),
  }
}

/** 外から窓へ寄っていく中継カメラ。引数は standoffPose と同じ。time は手ブレの時計で、カットをまたいで続くものを渡すと、継ぎ目が出ない */
export function standoffShot(seconds: number, noticed: number, time = seconds): StandoffShot {
  const { at, camera, wideFov, closeFov, creep, zoomFrom, zoomTo } = STANDOFF
  const linear = ease(zoomFrom, zoomTo, seconds)
  const zoom = linear * 0.6 + 0.4 * ease(0, 1, linear)
  const fov = wideFov * (closeFov / wideFov) ** zoom * (1 - creep * ease(zoomTo + 0.2, zoomTo + 4.4, seconds))
  /** 1 = 引き / 0 = 寄りきり */
  const wide = Math.max(0, (fov - closeFov) / (wideFov - closeFov))
  const shake = MathUtils.degToRad(0.013 * fov + 0.01) * 14.6
  const x = shake * (Math.sin(time * 2.1) + 0.6 * Math.sin(time * 4.7 + 1) + 0.25 * Math.sin(time * 11.3))
  const y = shake * (Math.sin(time * 1.7 + 2) + 0.6 * Math.sin(time * 5.3) + 0.25 * Math.sin(time * 12.9 + 1))
  // 振り向いた顔を、少し遅れて追う
  const follow = ease(0.1, 1.1, noticed)
  return {
    position: [...camera],
    target: [
      MathUtils.lerp(at[0] - 0.075, 0.2, wide) + 0.052 * follow + x,
      MathUtils.lerp(4.8, 4.75, wide) - 0.012 * follow + y,
      -0.55 * (1 - wide),
    ],
    fov,
    roll: MathUtils.degToRad(0.25) * Math.sin(time * 0.9),
  }
}

export interface StandoffMan {
  /** 姿勢を決める。体のアニメーション（Idle）を進めた後、camera を動かした後に呼ぶ */
  setPose(pose: StandoffPose, camera: Camera): void
  /** 暗がりで目だけを光らせる。glow は目の明るさ、pupil は瞳の奥の照り返し（0〜1） */
  setGlow(glow: number, pupil: number): void
}

/**
 * `turning_man.glb` の複製（cloneSkinned したもの）を、立てこもり犯に仕立てる。
 * 材質と頭の面は複製してから変えるので、同じモデルを使うほかの人物には影響しない。
 */
export function dressStandoffMan(root: Object3D): StandoffMan {
  const meshes: Mesh[] = []
  const bones = new Map<string, Bone>()
  root.traverse((node) => {
    if (node instanceof Mesh) meshes.push(node)
    if (node instanceof Bone) bones.set(plainName(node), node)
  })
  const boneOf = (name: string): Bone => {
    const found = bones.get(name)
    if (!found) throw new Error(`turning_man.glb に骨 ${name} がありません`)
    return found
  }

  const glow = uniform(0)
  const pupil = uniform(0)
  let eye: MeshStandardNodeMaterial | null = null
  const colors: Readonly<Record<string, Color>> = {
    Coat: new Color(STANDOFF.coat).multiplyScalar(STANDOFF.shade),
    Trousers: new Color(STANDOFF.trousers).multiplyScalar(STANDOFF.shade),
    Shirt: new Color(STANDOFF.shirt),
    Head: new Color(STANDOFF.skin),
  }
  let head: SkinnedMesh | null = null
  for (const mesh of meshes) {
    const name = plainName(mesh)
    const [material] = [mesh.material].flat()
    if (['Hair', 'Tie', 'Buttons', 'Teeth', 'Tongue'].includes(name)) mesh.visible = false
    if (!(material instanceof MeshStandardMaterial)) continue
    if (name in colors) {
      const dyed = material.clone()
      dyed.color.copy(colors[name])
      if (name === 'Head') {
        // つやがあると、暗い所でまぶたが光って見える
        dyed.roughnessMap = null
        dyed.roughness = 1
      }
      mesh.material = dyed
    }
    if (name === 'Head' && mesh instanceof SkinnedMesh) head = mesh
    if (name.endsWith('Eyeball') && material.map) {
      eye ??= createEyeMaterial(material, material.map)
      mesh.material = eye
    }
  }
  const index = head?.geometry.getIndex()
  if (!head || !index) throw new Error('turning_man.glb に頭のメッシュがありません')

  function createEyeMaterial(source: MeshStandardMaterial, map: Texture): MeshStandardNodeMaterial {
    // まぶたと重なった所がちらつかないよう、眼球をわずかに奥とみなす
    const material = new MeshStandardNodeMaterial({
      map, normalMap: source.normalMap, roughness: 0.07, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 30,
    })
    const fromCenter = length(uv().sub(0.5))
    const ball = texture(map).rgb.pow(vec3(1.5, 1.1, 1.1)).mul(vec3(1.05, 1, 0.86))
    const lit = ball.mul(smoothstep(float(0.5), float(0.2), fromCenter).mul(0.55).add(0.45))
    material.emissiveNode = mix(lit, vec3(1, 0.93, 0.78), smoothstep(float(0.085), float(0.05), fromCenter).mul(pupil)).mul(glow)
    return material
  }

  const { shade, relief } = knit()
  const wool = new MeshStandardNodeMaterial({ map: shade, normalMap: relief, roughness: 0.96, side: DoubleSide })
  wool.color.set(STANDOFF.cloth).multiplyScalar(STANDOFF.shade)
  wool.normalScale.set(0.9, 0.9)
  for (const geometry of createCloth(head, index)) {
    const mesh = new SkinnedMesh(geometry, wool)
    mesh.name = 'Balaclava'
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.raycast = () => {}
    mesh.bind(head.skeleton, head.bindMatrix)
    head.parent?.add(mesh)
  }
  head.geometry = openSkin(head.geometry, index)

  // 骨を直接回すと、体のアニメーションに上書きされる。手前に関節を挟んで、そちらを回す
  const joint = (name: string): Group => {
    const bone = boneOf(name)
    const group = new Group()
    group.position.copy(bone.position)
    bone.parent?.add(group)
    bone.position.set(0, 0, 0)
    group.add(bone)
    return group
  }
  const neck = joint('Neck')
  const skull = joint('Head')
  const eyes = [boneOf('LeftEye'), boneOf('RightEye')]

  const ahead = new Quaternion().setFromEuler(new Euler(0.13, -0.05, 0))
  const aim = new Quaternion()
  const base = new Quaternion()
  const euler = new Euler()
  const toCamera = new Vector3()
  const from = new Vector3()
  const setMorph = (name: string, value: number): void => {
    for (const { morphTargetDictionary, morphTargetInfluences } of meshes) {
      const i = morphTargetDictionary?.[name]
      if (i !== undefined && morphTargetInfluences) morphTargetInfluences[i] = value
    }
  }
  return {
    setPose({ look, turn, frown, blink, sway, raise = 0, tilt = 0 }, camera) {
      neck.rotation.set(0.04, 0.16 * turn, 0)
      skull.rotation.set(0.12 + 0.13 * turn + sway - raise, STANDOFF.headTurn * turn, -0.07 * turn + tilt)
      const wide = Math.max(0, 0.38 * frown - blink)
      for (const side of ['Left', 'Right']) {
        setMorph(`eyeBlink${side}`, blink)
        setMorph(`eyeWide${side}`, wide)
      }
      setMorph('browInnerUp', -1.35 * frown)
      // 首が回っている間も、瞳はカメラを捉え続ける
      root.updateWorldMatrix(true, true)
      camera.getWorldPosition(toCamera)
      const target = toCamera.clone()
      for (const bone of eyes) {
        bone.quaternion.copy(ahead)
        if (look <= 0 || !bone.parent) continue
        bone.parent.getWorldQuaternion(base).invert()
        toCamera.copy(target).sub(bone.getWorldPosition(from)).normalize().applyQuaternion(base)
        euler.set(
          MathUtils.clamp(-Math.asin(toCamera.y) + STANDOFF.pupilPitch, -STANDOFF.eyePitch, STANDOFF.eyePitch),
          MathUtils.clamp(Math.atan2(toCamera.x, toCamera.z), -STANDOFF.eyeYaw, STANDOFF.eyeYaw),
          0,
          'YXZ',
        )
        bone.quaternion.slerp(aim.setFromEuler(euler), look)
      }
    },
    setGlow(brightness, reflection) {
      glow.value = brightness
      pupil.value = reflection
    },
  }
}
