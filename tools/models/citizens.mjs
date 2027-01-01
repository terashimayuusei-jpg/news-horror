// 冬服の一般の人々 public/models/citizens.glb を作る。ゲームには含まれない。
//
//   node tools/models/citizens.mjs <素材のフォルダ>
//
// 素材は Microsoft Rocketbox（MIT。ASSETS.md）。<素材のフォルダ>/<人物の名前>/ に .fbx と *_color.tga を、<素材のフォルダ>/anim/ に動きの .fbx を置く。
// 6人を1つの絵と1つの材質にまとめ、上着を冬物に作り替え、骨を22本に減らす。ffmpeg も要る。

import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const SOURCE = process.argv[2]
if (!SOURCE) throw new Error('素材のフォルダを指定してください')
const OUT = join(import.meta.dirname, '../../public/models/citizens.glb')

// FBXLoader は、絵を読む支度だけブラウザの物を使う。絵は自分で読むので、形だけを合わせる
const ignore = () => {}
const element = () => ({ addEventListener: ignore, removeEventListener: ignore, style: {} })
Object.assign(globalThis, { self: globalThis, window: globalThis, document: { createElementNS: element } })
const { AnimationMixer, Matrix4, Quaternion, Vector3 } = await import('three')
const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js')

/** 面の分類。染められる物は、絵を明暗だけにしておき、ゲームの中で頂点の色を掛ける（characters.ts の citizenPalette） */
const PART = { fixed: 0, coat: 1, trousers: 2, scarf: 3, shoes: 4 }
/** 染められる所の、絵の明るさの平均（リニア）。ゲームの側でも同じ値で割る */
const MEAN = 0.45

/**
 * 番号は、体の面のつながりを大きい順に並べたもの。書いていない面は、元の色のまま使う。
 * long は、上着を膝丈のコートへ伸ばす分（伸ばし始める高さ・伸ばした裾の高さ・裾の広がり。m）
 */
const PEOPLE = [
  { name: 'Medical_Male_01', male: true, coat: [2, 5, 6, 9, 10, 12, 13, 16, 17, 22, 23, 24], trousers: [3, 4], scarf: [11], shoes: [7, 8, 14, 15], drop: [18, 19, 20, 21, 25, 26, 27, 28, 29, 30, 31], wrap: true },
  { name: 'Business_Male_02', male: true, coat: [2, 5, 6, 9, 10, 19, 20, 21, 22, 26, 27, 28], trousers: [3, 4], long: [1.1, 0.5, 0.035], wrap: false },
  { name: 'Male_Adult_03', male: true, coat: [2, 5, 6, 13, 14, 15, 16], trousers: [3, 4], wrap: true },
  { name: 'Female_Adult_05', male: false, coat: [2, 5, 6, 10, 11, 16, 22, 23, 26], trousers: [3, 4, 12, 13], long: [1.12, 0.52, 0.05], wrap: true },
  { name: 'Female_Adult_09', male: false, coat: [2, 7, 8, 11, 19, 22, 29, 30], trousers: [3, 4, 20, 21], drop: [23, 24, 25, 26, 27, 28, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45], wrap: true, darkHair: true },
  { name: 'Business_Female_03', male: false, coat: [2, 3, 4, 11, 12, 15, 24, 30, 31, 51], trousers: [5, 8, 9, 10, 13, 14, 18, 25, 32], long: [1.1, 0.42, 0.04], wrap: false },
]
const CLIPS = {
  male: { Walk: 'm_walk_neutral_02', Idle: 'm_idle_neutral_01' },
  female: { Walk: 'f_walk_neutral_02', Idle: 'f_idle_neutral_02' },
}
/** 1秒あたりの姿勢の数 */
const RATE = { Walk: 30, Idle: 8 }

/** 残す骨。親・元の骨。指と顔の骨は、手と頭に含める */
const SIDES = ['Left', 'Right'].flatMap((side) => {
  const from = (name) => `Bip01_${side[0]}_${name}`
  return [
    [`${side}Shoulder`, 'Spine2', from('Clavicle')], [`${side}Arm`, `${side}Shoulder`, from('UpperArm')], [`${side}ForeArm`, `${side}Arm`, from('Forearm')], [`${side}Hand`, `${side}ForeArm`, from('Hand')],
    [`${side}UpLeg`, 'Hips', from('Thigh')], [`${side}Leg`, `${side}UpLeg`, from('Calf')], [`${side}Foot`, `${side}Leg`, from('Foot')], [`${side}ToeBase`, `${side}Foot`, from('Toe0')],
  ]
})
const BONES = [['Hips', null, 'Bip01_Pelvis'], ['Spine', 'Hips', 'Bip01_Spine'], ['Spine1', 'Spine', 'Bip01_Spine1'], ['Spine2', 'Spine1', 'Bip01_Spine2'], ['Neck', 'Spine2', 'Bip01_Neck'], ['Head', 'Neck', 'Bip01_Head'], ...SIDES]
const BONE = Object.fromEntries(BONES.map(([name], i) => [name, i]))

/** 1枚の絵への並べ方。体を3列2段、その下に頭と、透ける髪の房を6つずつ */
const ATLAS = { size: 2048, body: 680, head: 340 }
const cellOf = (person, material) => {
  if (material === 0) return [(person % 3) * ATLAS.body, Math.floor(person / 3) * ATLAS.body, ATLAS.body]
  return [person * ATLAS.head, ATLAS.body * 2 + (material - 1) * ATLAS.head, ATLAS.head]
}

const smooth = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}
const toLinear = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4))
const toByte = (v) => Math.round(255 * Math.min(Math.max(v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055, 0), 1))

function readFbx(file) {
  const bytes = readFileSync(file)
  const warn = console.warn
  console.warn = ignore
  const model = new FBXLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  console.warn = warn
  model.updateMatrixWorld(true)
  return model
}

/** 圧縮のない TGA を、size 四方に縮めて読む。値はリニアの RGB と、そのままの A */
function readTga(file, size) {
  const bytes = readFileSync(file)
  const [width, height, depth] = [bytes.readUInt16LE(12), bytes.readUInt16LE(14), bytes[16] / 8]
  if (bytes[2] !== 2) throw new Error(`${file} は、圧縮のない TGA ではありません`)
  const fromTop = (bytes[17] & 32) !== 0
  const pixels = new Float32Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [x0, x1] = [Math.floor((x * width) / size), Math.max(Math.floor(((x + 1) * width) / size), Math.floor((x * width) / size) + 1)]
    const [y0, y1] = [Math.floor((y * height) / size), Math.max(Math.floor(((y + 1) * height) / size), Math.floor((y * height) / size) + 1)]
    const sum = [0, 0, 0, 0]
    for (let sy = y0; sy < y1; sy++) for (let sx = x0; sx < x1; sx++) {
      const at = 18 + bytes[0] + ((fromTop ? sy : height - 1 - sy) * width + sx) * depth
      for (let c = 0; c < 3; c++) sum[c] += toLinear[bytes[at + 2 - c]]
      sum[3] += depth === 4 ? bytes[at + 3] / 255 : 1
    }
    const count = (x1 - x0) * (y1 - y0)
    for (let c = 0; c < 4; c++) pixels[(y * size + x) * 4 + c] = sum[c] / count
  }
  return pixels
}

/** 人物1体の三角形を読む。頂点は、骨の初期姿勢での位置（m。正面は +Z） */
function readPerson({ name, coat, trousers, scarf = [], shoes = [], drop = [] }) {
  const model = readFbx(join(SOURCE, name, `${name}.fbx`))
  let mesh = null
  model.traverse((node) => {
    if (node.isSkinnedMesh) mesh = node
  })
  const { geometry, skeleton, bindMatrix } = mesh
  const { position, normal, uv, skinIndex, skinWeight } = geometry.attributes
  const material = new Uint8Array(position.count)
  for (const group of geometry.groups) material.fill(group.materialIndex, group.start, group.start + group.count)

  const bind = new Map(skeleton.bones.map((bone, i) => [bone.name, skeleton.boneInverses[i].clone().invert()]))
  const kept = new Map(BONES.map(([, , from], i) => [from, i]))
  const target = skeleton.bones.map((bone) => {
    let at = bone
    while (at && !kept.has(at.name)) at = at.parent
    return at ? kept.get(at.name) : 0
  })

  // 絵の上でつながっている面ごとにまとめる
  const parent = Array.from({ length: position.count / 3 }, (_, i) => i)
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  const seen = new Map()
  for (let i = 0; i < position.count; i++) {
    const triangle = Math.floor(i / 3)
    const key = [material[i], position.getX(i).toFixed(2), position.getY(i).toFixed(2), position.getZ(i).toFixed(2), uv.getX(i).toFixed(4), uv.getY(i).toFixed(4)].join()
    if (seen.has(key)) parent[find(triangle)] = find(seen.get(key))
    else seen.set(key, triangle)
  }
  const islands = new Map()
  for (let t = 0; t < parent.length; t++) {
    if (material[t * 3] !== 0) continue
    const root = find(t)
    islands.set(root, [...(islands.get(root) ?? []), t])
  }
  const part = new Int8Array(parent.length)
  for (const [i, triangles] of [...islands.values()].sort((a, b) => b.length - a.length).entries()) {
    const kind = drop.includes(i) ? -1 : coat.includes(i) ? PART.coat : trousers.includes(i) ? PART.trousers : scarf.includes(i) ? PART.scarf : shoes.includes(i) ? PART.shoes : PART.fixed
    for (const t of triangles) part[t] = kind
  }

  const vertices = Array.from({ length: position.count }, (_, i) => {
    const weights = new Map()
    for (let k = 0; k < 4; k++) {
      const weight = skinWeight.getComponent(i, k)
      if (weight > 0) weights.set(target[skinIndex.getComponent(i, k)], (weights.get(target[skinIndex.getComponent(i, k)]) ?? 0) + weight)
    }
    return {
      at: new Vector3().fromBufferAttribute(position, i).applyMatrix4(bindMatrix).multiplyScalar(0.01),
      normal: new Vector3().fromBufferAttribute(normal, i).transformDirection(bindMatrix),
      uv: [uv.getX(i), 1 - uv.getY(i)],
      weights,
      material: material[i],
      part: part[Math.floor(i / 3)],
    }
  })
  const triangles = Array.from({ length: part.length }, (_, t) => vertices.slice(t * 3, t * 3 + 3)).filter(([a]) => a.part >= 0)
  const joints = BONES.map(([, , from]) => {
    const [at, turn] = [new Vector3(), new Quaternion()]
    bind.get(from).decompose(at, turn, new Vector3())
    return { at: at.multiplyScalar(0.01), turn }
  })
  return { model, triangles, joints }
}

/** 上着を、法線の向きへ少し膨らませて厚くする。同じ場所の頂点は、揃って動かす */
function thicken(triangles, amount) {
  const around = new Map()
  const keyOf = ({ at }) => at.toArray().map((value) => value.toFixed(4)).join()
  const padded = triangles.flat().filter(({ part }) => part === PART.coat)
  for (const vertex of padded) around.set(keyOf(vertex), (around.get(keyOf(vertex)) ?? new Vector3()).add(vertex.normal))
  const moves = padded.map((vertex) => around.get(keyOf(vertex)).clone().normalize().multiplyScalar(amount))
  for (const [i, vertex] of padded.entries()) vertex.at.add(moves[i])
}

/** 格子状の面を三角形にする。at(u, v) は位置、weigh は骨の割合、map は絵の中の位置 */
function grid(columns, rows, part, at, weigh, map) {
  const vertexAt = (u, v) => {
    const e = 1e-3
    const spot = at(u, v)
    const normal = at(u + e, v).sub(at(u - e, v)).cross(at(u, v + e).sub(at(u, v - e))).normalize()
    return { at: spot, normal, uv: map(u, v), weights: weigh(spot), material: 0, part }
  }
  const points = Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: columns + 1 }, (_, i) => vertexAt(i / columns, j / rows)))
  const triangles = []
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const [a, b, c, d] = [points[j][i], points[j][i + 1], points[j + 1][i + 1], points[j + 1][i]]
    triangles.push([a, b, c], [a, c, d])
  }
  return triangles
}

/** 背中の、平らな布の所。mirrored に繰り返して、足した布の模様に使う */
const clothAt = (u, v) => {
  const fold = (t) => 1 - Math.abs((((t % 2) + 2) % 2) - 1)
  return [0.42 + fold(u) * 0.16, 0.14 + fold(v) * 0.17]
}

/** 上着の裾を膝まで伸ばし、脚に当たらない所まで広げる。腿の動きに、ほどほどに付いて動く */
function lengthen(triangles, [top, hem, flare]) {
  const BINS = 48
  const sleeved = ({ weights }) => [...weights.keys()].some((bone) => /Arm|Hand|Shoulder/.test(BONES[bone][0]))
  const torso = triangles.flat().filter((vertex) => vertex.part !== PART.coat && !sleeved(vertex))
  const bends = (vertex) => vertex.part === PART.coat && vertex.at.y < top && !sleeved(vertex)
  /** その高さで、脚と腰がいちばん外まで出ている所。脚の間は、両隣をつなぐ */
  const reaches = new Map()
  const reachAt = (y, angle) => {
    const level = Math.round(y / 0.03)
    if (!reaches.has(level)) {
      const far = new Float32Array(BINS)
      for (const { at } of torso) {
        if (Math.abs(at.y - level * 0.03) > 0.05) continue
        const bin = Math.floor((Math.atan2(at.x, at.z) / (Math.PI * 2) + 1) * BINS) % BINS
        far[bin] = Math.max(far[bin], Math.hypot(at.x, at.z))
      }
      reaches.set(level, Array.from(far, (_, i) => {
        let most = 0
        for (let k = -9; k <= 9; k++) most = Math.max(most, far[(i + k + BINS) % BINS] * Math.cos((k / BINS) * Math.PI * 2))
        return most
      }))
    }
    const turn = (angle / (Math.PI * 2) + 1) * BINS - 0.5
    const [hull, i] = [reaches.get(level), Math.floor(turn)]
    return hull[i % BINS] + (hull[(i + 1) % BINS] - hull[i % BINS]) * (turn - i)
  }

  // 伸ばす所だけ、面を細かく割る
  const between = (a, b) => {
    const weights = new Map()
    for (const { weights: from } of [a, b]) for (const [bone, weight] of from) weights.set(bone, (weights.get(bone) ?? 0) + weight / 2)
    return { ...a, at: a.at.clone().lerp(b.at, 0.5), normal: a.normal.clone().add(b.normal).normalize(), uv: a.uv.map((value, i) => (value + b.uv[i]) / 2), weights }
  }
  let parts = triangles
  for (let i = 0; i < 2; i++) {
    parts = parts.flatMap((triangle) => {
      if (!triangle.some(bends)) return [triangle]
      const [a, b, c] = triangle
      const [ab, bc, ca] = [between(a, b), between(b, c), between(c, a)]
      return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]
    })
  }
  // いまの裾の高さ。前と後ろで違うので、割った後の頂点から、向きごとに測って均す
  const found = new Float32Array(BINS).fill(top)
  for (const vertex of parts.flat()) {
    if (!bends(vertex)) continue
    const bin = Math.floor((Math.atan2(vertex.at.x, vertex.at.z) / (Math.PI * 2) + 1) * BINS) % BINS
    found[bin] = Math.min(found[bin], vertex.at.y)
  }
  const near = (values, i, reach) => Array.from({ length: reach * 2 + 1 }, (_, k) => values[(i + k - reach + BINS) % BINS])
  const filled = Array.from(found, (low, i) => Math.min(low, ...(low > top - 0.08 ? near(found, i, 2) : [])))
  const lows = filled.map((_, i) => near(filled, i, 2).reduce((sum, low) => sum + low, 0) / 5)
  const lowAt = (angle) => {
    const turn = (angle / (Math.PI * 2) + 1) * BINS - 0.5
    const i = Math.floor(turn)
    return lows[i % BINS] + (lows[(i + 1) % BINS] - lows[i % BINS]) * (turn - i)
  }
  return parts.map((triangle) => triangle.map((vertex) => {
    if (!bends(vertex)) return vertex
    const { at, normal } = vertex
    const angle = Math.atan2(at.x, at.z)
    const low = lowAt(angle)
    // 裾の近くは、同じ高さに揃える
    const t = at.y < low + 0.012 ? 1 : Math.min((top - at.y) / (top - low), 1)
    const y = Math.max(at.y - (low - hem) * t ** 1.6, hem - 0.004)
    const now = Math.hypot(at.x, at.z)
    const fold = 0.008 * Math.sin(angle * 7 + 1.3) + 0.005 * Math.sin(angle * 13 + 4)
    // 裏地は、表より少し内側へ
    const inner = normal.x * at.x + normal.z * at.z < 0 ? 0.008 : 0
    const wide = Math.max(now + flare * t, now + (reachAt(y, angle) + 0.016 + flare * 0.6 - now) * smooth(0.1, 0.5, t)) + fold * t - inner
    const leg = smooth(0.25, 1, t) * 0.8
    const left = smooth(-0.07, 0.07, at.x)
    const weights = new Map([...vertex.weights].map(([bone, weight]) => [bone, weight * (1 - smooth(0.1, 0.4, t))]))
    const add = (bone, weight) => weights.set(bone, (weights.get(bone) ?? 0) + weight * smooth(0.1, 0.4, t))
    add(BONE.Hips, 1 - leg)
    add(BONE.LeftUpLeg, leg * left)
    add(BONE.RightUpLeg, leg * (1 - left))
    return { ...vertex, at: new Vector3(Math.sin(angle) * wide, y, Math.cos(angle) * wide), weights }
  }))
}

/** 首に巻いた襟巻きと、胸へ垂れた片端 */
function createWrap(triangles, neck, seed) {
  const chest = triangles.flat().filter(({ at }) => Math.abs(at.x) < 0.14 && at.y < neck.y && at.z > 0)
  const frontAt = (x, y) => {
    let far = 0
    for (const { at } of chest) if (Math.abs(at.y - y) < 0.035 && Math.abs(at.x - x) < 0.055) far = Math.max(far, at.z)
    return far
  }
  const ring = (u, v) => {
    const [a, b] = [u * Math.PI * 2, v * Math.PI * 2]
    // 前は低く、喉元へ垂れる。布のたるみで、太さが場所ごとに変わる
    const front = Math.max(Math.cos(a), 0)
    const thick = 0.027 + 0.005 * Math.sin(a * 3 + seed) + 0.003 * Math.sin(a * 7 + b * 2 + seed) + front * 0.004
    const r = 0.088 + Math.cos(b) * thick + 0.0025 * Math.sin(b * 5 + a * 2)
    return new Vector3(Math.sin(a) * r, neck.y + 0.022 - 0.034 * front + Math.sin(b) * thick * 1.35, neck.z + 0.014 + Math.cos(a) * r * 1.08)
  }
  const side = seed % 2 === 0 ? 1 : -1
  const rows = Array.from({ length: 10 }, (_, j) => frontAt(side * 0.045, neck.y - 0.04 - j * 0.035))
  for (let j = 1; j < rows.length; j++) rows[j] = Math.max(rows[j], rows[j - 1] - 0.001)
  const tail = (u, v) => {
    const t = Math.min(Math.max(v, 0), 1) * (rows.length - 1)
    const j = Math.min(Math.floor(t), rows.length - 2)
    const across = (u - 0.5) * (0.072 + 0.018 * v)
    const lying = rows[j] + (rows[j + 1] - rows[j]) * (t - j)
    return new Vector3(side * (0.045 + 0.012 * v) + across, neck.y - 0.02 - v * 0.33, Math.max(lying + 0.014 + 0.004 * Math.sin(u * 14) - Math.abs(across) * 0.2, 0.05))
  }
  const hang = ({ y }) => {
    const up = smooth(neck.y - 0.05, neck.y + 0.03, y) * 0.55
    return new Map([[BONE.Spine2, 1 - up], [BONE.Neck, up]])
  }
  return [
    ...grid(36, 12, PART.scarf, ring, hang, (u, v) => clothAt(u * 5, v)),
    ...grid(6, 10, PART.scarf, (u, v) => tail(u, v), () => new Map([[BONE.Spine2, 1]]), (u, v) => clothAt(u * 0.6, v * 2)).map(([a, b, c]) => {
      const flip = (vertex) => ({ ...vertex, normal: vertex.normal.clone().multiplyScalar(vertex.normal.z < 0 ? -1 : 1) })
      const facing = b.at.clone().sub(a.at).cross(c.at.clone().sub(a.at)).z > 0
      return facing ? [flip(a), flip(b), flip(c)] : [flip(a), flip(c), flip(b)]
    }),
  ]
}

/** 染められる所の絵を、明暗だけにする。明るさの平均を MEAN に揃える */
function bleach(pixels, size, triangles) {
  for (const kind of [PART.coat, PART.trousers, PART.scarf, PART.shoes]) {
    const mask = new Uint8Array(size * size)
    for (const [a, b, c] of triangles) {
      if (a.part !== kind || a.material !== 0) continue
      const [p, q, r] = [a, b, c].map(({ uv: [u, v] }) => [u * size, v * size])
      const area = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])
      if (area === 0) continue
      const [x0, x1] = [Math.min(p[0], q[0], r[0]), Math.max(p[0], q[0], r[0])].map(Math.floor)
      const [y0, y1] = [Math.min(p[1], q[1], r[1]), Math.max(p[1], q[1], r[1])].map(Math.floor)
      for (let y = Math.max(y0 - 2, 0); y <= Math.min(y1 + 2, size - 1); y++) for (let x = Math.max(x0 - 2, 0); x <= Math.min(x1 + 2, size - 1); x++) {
        const [w, h] = [x + 0.5, y + 0.5]
        const s = ((q[0] - w) * (r[1] - h) - (r[0] - w) * (q[1] - h)) / area
        const t = ((r[0] - w) * (p[1] - h) - (p[0] - w) * (r[1] - h)) / area
        // 縁で元の色がにじまないよう、少し外まで含める
        const margin = -2.5 / Math.sqrt(Math.abs(area))
        if (s >= margin && t >= margin && 1 - s - t >= margin) mask[y * size + x] = 1
      }
    }
    const light = (i) => pixels[i * 4] * 0.2126 + pixels[i * 4 + 1] * 0.7152 + pixels[i * 4 + 2] * 0.0722
    const marked = [...mask.keys()].filter((i) => mask[i])
    if (marked.length === 0) continue
    const sorted = marked.map(light).sort((a, b) => a - b)
    const mean = sorted[Math.floor(sorted.length * 0.55)]
    for (const i of marked) {
      const level = Math.min((light(i) / mean) * MEAN, 1)
      pixels.set([level, level, level], i * 4)
    }
  }
}

/** 髪を黒に近づける。肌は明るいので、明るさで分ける */
function darkenHair(pixels, size, face) {
  for (let i = 0; i < pixels.length; i += 4) {
    const [x, y] = [((i / 4) % size) / size, Math.floor(i / 4 / size) / size]
    // 眉・目・唇はそのまま残す
    if (face && Math.hypot((x - 0.5) / 0.15, (y - 0.34) / 0.14) < 1) continue
    const [r, g, b] = pixels.subarray(i, i + 3)
    const light = r * 0.2126 + g * 0.7152 + b * 0.0722
    const teal = g > r * 1.15
    const keep = teal ? 0.08 : 0.16 + 0.84 * smooth(0.13, 0.3, light)
    const grey = 1 - smooth(0.13, 0.3, light)
    for (const [c, value] of [r, g, b].entries()) pixels[i + c] = (value + (light - value) * (teal ? 1 : grey * 0.55)) * keep
  }
}

/** 動きを、回転のない初期姿勢の骨へ移す。前へ進む分は除き、足を床に着ける */
function retarget(model, joints, file, rate) {
  const source = readFbx(join(SOURCE, 'anim', `${file}.fbx`))
  const [clip] = source.animations
  clip.tracks = clip.tracks.filter(({ name }) => name.endsWith('.quaternion') || name === 'Bip01.position')
  const mixer = new AnimationMixer(model)
  mixer.clipAction(clip).play()
  const nodes = BONES.map(([, , from]) => model.getObjectByName(from))
  const count = Math.round(clip.duration * rate)
  const times = Array.from({ length: count + 1 }, (_, i) => (i / count) * clip.duration)
  const rests = joints.map(({ turn }) => turn.clone().invert())
  const frames = times.map((time) => {
    mixer.setTime(Math.min(time, clip.duration - 1e-4))
    model.updateMatrixWorld(true)
    const world = nodes.map((node, i) => node.getWorldQuaternion(new Quaternion()).multiply(rests[i]))
    return {
      hips: nodes[0].getWorldPosition(new Vector3()).multiplyScalar(0.01),
      low: Math.min(...['LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase'].map((name) => nodes[BONE[name]].getWorldPosition(new Vector3()).y * 0.01 - joints[BONE[name]].at.y)),
      turns: BONES.map(([, parent], i) => (parent === null ? world[i] : world[BONE[parent]].clone().invert().multiply(world[i]))),
    }
  })
  mixer.stopAllAction()
  const [first, last] = [frames[0].hips.clone(), frames[frames.length - 1].hips.clone()]
  const centre = frames.reduce((sum, { hips }, i) => sum.add(hips.clone().sub(last.clone().sub(first).multiplyScalar(i / count))), new Vector3()).divideScalar(frames.length)
  const low = Math.min(...frames.map((frame) => frame.low))
  const stride = Math.hypot(last.x - first.x, last.z - first.z)
  for (const [i, { hips, turns }] of frames.entries()) {
    hips.sub(last.clone().sub(first).multiplyScalar(i / count))
    hips.set(hips.x - centre.x, hips.y - low + (last.y - first.y) * (i / count), hips.z - centre.z + joints[0].at.z)
    // 隣の姿勢と、回り方の向きを揃える
    if (i > 0) for (const [k, turn] of turns.entries()) if (turn.dot(frames[i - 1].turns[k]) < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w)
  }
  return { times, frames, stride }
}

// ---- glTF の書き出し

const chunks = []
let length = 0
const gltf = { asset: { version: '2.0', generator: 'tools/models/citizens.mjs', copyright: 'Copyright (c) 2020 Microsoft (MIT License, Microsoft Rocketbox)' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], skins: [], animations: [], materials: [], textures: [], images: [], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }], accessors: [], bufferViews: [], buffers: [] }
function addView(bytes, target) {
  const pad = (4 - (length % 4)) % 4
  chunks.push(Buffer.alloc(pad), bytes)
  gltf.bufferViews.push({ buffer: 0, byteOffset: length + pad, byteLength: bytes.length, ...(target && { target }) })
  length += pad + bytes.length
  return gltf.bufferViews.length - 1
}
const TYPES = { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4' }
function addAccessor(array, size, target, bounds = false) {
  const componentType = array instanceof Float32Array ? 5126 : array instanceof Uint16Array ? 5123 : 5121
  const accessor = { bufferView: addView(Buffer.from(array.buffer, array.byteOffset, array.byteLength), target), componentType, count: array.length / size, type: TYPES[size] }
  if (bounds) {
    accessor.min = Array.from({ length: size }, () => Infinity)
    accessor.max = Array.from({ length: size }, () => -Infinity)
    for (const [i, value] of array.entries()) {
      accessor.min[i % size] = Math.min(accessor.min[i % size], value)
      accessor.max[i % size] = Math.max(accessor.max[i % size], value)
    }
  }
  gltf.accessors.push(accessor)
  return gltf.accessors.length - 1
}

const atlas = Buffer.alloc(ATLAS.size * ATLAS.size * 4)
for (const [person, look] of PEOPLE.entries()) {
  const { model, triangles: read, joints } = readPerson(look)
  const folder = join(SOURCE, look.name)
  for (const [material, kind] of ['body', 'head', 'opacity'].entries()) {
    const file = readdirSync(folder).find((name) => name.endsWith(`${kind}_color.tga`))
    const [left, top, size] = cellOf(person, material)
    const pixels = readTga(join(folder, file), size)
    if (kind === 'body') bleach(pixels, size, read)
    else if (look.darkHair) darkenHair(pixels, size, kind === 'head')
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const [from, to] = [(y * size + x) * 4, ((top + y) * ATLAS.size + left + x) * 4]
      for (let c = 0; c < 3; c++) atlas[to + c] = toByte(pixels[from + c])
      atlas[to + 3] = kind === 'opacity' ? Math.round(pixels[from + 3] * 255) : 255
    }
  }

  thicken(read, 0.008)
  let triangles = look.long ? lengthen(read, look.long) : read
  if (look.wrap) triangles = [...triangles, ...createWrap(triangles, joints[BONE.Neck].at, person)]

  // 同じ頂点をまとめる
  const known = new Map()
  const index = []
  const columns = { position: [], normal: [], uv: [], joints: [], weights: [], part: [] }
  for (const vertex of triangles.flat()) {
    const [left, top, size] = cellOf(person, vertex.material)
    const spot = vertex.uv.map((value, axis) => ([left, top][axis] + 0.5 + Math.min(Math.max(value, 0), 1) * (size - 1)) / ATLAS.size)
    const weights = [...vertex.weights].filter(([, weight]) => weight > 0).sort((a, b) => b[1] - a[1]).slice(0, 4)
    const total = weights.reduce((sum, [, weight]) => sum + weight, 0)
    while (weights.length < 4) weights.push([0, 0])
    const row = { position: vertex.at.toArray(), normal: vertex.normal.toArray(), uv: spot, joints: weights.map(([bone]) => bone), weights: weights.map(([, weight]) => weight / total), part: [vertex.part] }
    const key = Object.values(row).flat().map((value) => value.toFixed(4)).join()
    if (!known.has(key)) {
      known.set(key, known.size)
      for (const [name, values] of Object.entries(row)) columns[name].push(...values)
    }
    index.push(known.get(key))
  }
  const attributes = {
    POSITION: addAccessor(Float32Array.from(columns.position), 3, 34962, true),
    NORMAL: addAccessor(Float32Array.from(columns.normal), 3, 34962),
    TEXCOORD_0: addAccessor(Float32Array.from(columns.uv), 2, 34962),
    JOINTS_0: addAccessor(Uint8Array.from(columns.joints), 4, 34962),
    WEIGHTS_0: addAccessor(Float32Array.from(columns.weights), 4, 34962),
    _PART: addAccessor(Float32Array.from(columns.part), 1, 34962),
  }
  gltf.meshes.push({ name: look.name, primitives: [{ attributes, indices: addAccessor(Uint16Array.from(index), 1, 34963), material: 0 }] })

  const base = gltf.nodes.length
  const root = { name: `citizen${person}`, children: [base + 1, base + 2] }
  gltf.scenes[0].nodes.push(base)
  gltf.nodes.push(root, { name: `body${person}`, mesh: person, skin: person })
  for (const [i, [name, parent]] of BONES.entries()) {
    const children = BONES.flatMap(([, owner], k) => (owner === name ? [base + 2 + k] : []))
    const from = parent === null ? new Vector3() : joints[BONE[parent]].at
    gltf.nodes.push({ name: `${name}${person}`, translation: joints[i].at.clone().sub(from).toArray(), ...(children.length > 0 && { children }) })
  }
  const inverse = new Float32Array(BONES.length * 16)
  for (const [i, { at }] of joints.entries()) new Matrix4().makeTranslation(-at.x, -at.y, -at.z).toArray(inverse, i * 16)
  gltf.skins.push({ joints: BONES.map((_, i) => base + 2 + i), skeleton: base + 2, inverseBindMatrices: addAccessor(inverse, 16) })

  const strides = Object.entries(CLIPS[look.male ? 'male' : 'female']).map(([clip, file]) => {
    const { times, frames, stride } = retarget(model, joints, file, RATE[clip])
    const input = addAccessor(Float32Array.from(times), 1, undefined, true)
    const samplers = [{ input, output: addAccessor(Float32Array.from(frames.flatMap(({ hips }) => hips.toArray())), 3) }]
    const channels = [{ sampler: 0, target: { node: base + 2, path: 'translation' } }]
    for (let i = 0; i < BONES.length; i++) {
      channels.push({ sampler: samplers.length, target: { node: base + 2 + i, path: 'rotation' } })
      samplers.push({ input, output: addAccessor(Float32Array.from(frames.flatMap(({ turns }) => turns[i].toArray())), 4) })
    }
    gltf.animations.push({ name: `${clip}${person}`, samplers, channels })
    return `${clip} ${times[times.length - 1].toFixed(2)}秒・${stride.toFixed(2)}m`
  })
  console.log(`${person} ${look.name}: ${index.length / 3}面 ${known.size}頂点 ${strides.join(' / ')}`)
}

const image = execFileSync('ffmpeg', ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${ATLAS.size}x${ATLAS.size}`, '-i', '-', '-c:v', 'libwebp', '-quality', '90', '-f', 'webp', '-'], { input: atlas, maxBuffer: 1 << 28 })
gltf.images.push({ mimeType: 'image/webp', bufferView: addView(image) })
gltf.textures.push({ sampler: 0, extensions: { EXT_texture_webp: { source: 0 } } })
gltf.extensionsUsed = ['EXT_texture_webp']
gltf.extensionsRequired = ['EXT_texture_webp']
gltf.materials.push({ name: 'citizen', alphaMode: 'MASK', alphaCutoff: 0.4, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.82 } })
gltf.buffers.push({ byteLength: length })

const padded = (bytes, fill) => Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4, fill)])
const json = padded(Buffer.from(JSON.stringify(gltf)), 0x20)
const binary = padded(Buffer.concat(chunks), 0)
const header = Buffer.alloc(12)
header.write('glTF', 0)
header.writeUInt32LE(2, 4)
header.writeUInt32LE(12 + 8 + json.length + 8 + binary.length, 8)
const chunk = (type, bytes) => {
  const head = Buffer.alloc(8)
  head.writeUInt32LE(bytes.length, 0)
  head.write(type, 4, 'latin1')
  return Buffer.concat([head, bytes])
}
writeFileSync(OUT, Buffer.concat([header, chunk('JSON', json), chunk('BIN\0', binary)]))
console.log(`${OUT} ${(statSync(OUT).size / 1e6).toFixed(1)}MB（絵 ${(image.length / 1e6).toFixed(1)}MB）`)
