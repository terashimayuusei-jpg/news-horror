import {
  CircleGeometry,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  type Texture,
} from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, clamp01, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom, type Ctx } from '../textures.ts'
import { brush } from './props.ts'

/** 路面の幅の半分と、敷き直した舗装の範囲（X）。 */
export const EXPRESSWAY = { half: 6.4, mat: [-2.6, 1.5] } as const

/** 防音壁に挟まれた高速道路。手前から奥（-Z）へ延びる。 */
export function createExpressway(library: SurfaceLibrary, lanes: readonly number[]): Group {
  const way = new Group()
  addMesh(way, worldBox(13, 0.2, 150, 3), library.material('asphalt', 0xa4a5a8), [0, -0.1, -60]).castShadow = false
  const paint = new MeshStandardNodeMaterial({ ...library.get('concrete'), color: 0xc8c8c2 })
  for (const x of [-5.6, 5.6]) addMesh(way, worldBox(0.16, 0.01, 150), paint, [x, 0.005, -60])
  for (let z = 6; z > -120; z -= 9) for (const x of lanes) addMesh(way, worldBox(0.13, 0.01, 4.5), paint, [x, 0.005, z])
  const steel = library.material('paintedMetal', 0x7d8587, 0.3)
  for (const side of [-1, 1]) {
    addMesh(way, worldBox(0.34, 0.95, 150, 2), library.material('concrete', 0xa3a29c), [side * 6.4, 0.47, -60])
    addMesh(way, worldBox(0.1, 2.3, 150, 2), library.material('shutter', 0x8fa0a0), [side * 6.5, 2.1, -60])
    // H 形の支柱と、板の継ぎ目・天端の笠
    for (let z = 6; z > -110; z -= 4) {
      addMesh(way, worldBox(0.02, 3.3, 0.2), steel, [side * 6.33, 1.65, z])
      addMesh(way, worldBox(0.14, 3.3, 0.03), steel, [side * 6.41, 1.65, z])
      addMesh(way, worldBox(0.03, 0.12, 0.26), steel, [side * 6.32, 1.05, z])
    }
    for (const y of [1.52, 2.08, 2.64]) addMesh(way, worldBox(0.12, 0.035, 150), steel, [side * 6.49, y, -60])
    addMesh(way, worldBox(0.2, 0.08, 150), steel, [side * 6.48, 3.28, -60])
  }
  return way
}

const HOT = new Color(0x1b1b1d)
const ROLLED = new Color(0x2b2c2f)

/** 敷いたばかりの、熱い舗装。from は手前の端の Z、to は敷き均す機械のある奥の端。縁は少し盛り上がり、砕けた粒がこぼれる。 */
export function createFreshMat(from: number, to: number): Group {
  const mat = new Group()
  const [left, right] = EXPRESSWAY.mat
  const relief = createRelief(52)
  const thick = 0.05
  const surface = sheet(60, 130, [1, 1], 1, (u, v) => {
    const edge = Math.min(u, 1 - u) * (right - left)
    const z = from + (to - from) * v
    const high = thick * smooth(0, 0.1, edge) * smooth(0, 0.03, v)
    return [left + (right - left) * u + 0.03 * relief(z * 4, u > 0.5 ? 7 : 3) * (1 - smooth(0, 0.12, edge)), 0.004 + high + 0.004 * relief(u * 60, z * 9), z]
  })
  brush(0.72)(mat, surface, (x, _y, z) => {
    // 車輪で踏んだ所から、つやのある濃い灰色に締まる
    const pressed = smooth(-0.2, 0.25, Math.sin(x * 4.2) + 0.7 - clamp01((from - z) / (from - to)) * 1.1)
    return HOT.clone().lerp(ROLLED, pressed).multiplyScalar(0.88 + 0.22 * relief(x * 22, z * 22) + 0.12 * relief(x * 3, z * 0.7))
  }).castShadow = false
  const random = createRandom(53)
  const crumb = brush(0.8)
  for (let i = 0; i < 260; i++) {
    const z = from - 0.2 - random() * Math.min(9, from - to)
    const side = random() < 0.5 ? left - random() ** 2 * 0.35 : right + random() ** 2 * 0.35
    const r = 0.008 + random() * 0.014
    crumb(mat, new DodecahedronGeometry(r, 0), 0x202022, [side, r * 0.7, z], [random() * 3, random() * 3, 0]).castShadow = false
  }
  return mat
}

/** 反射する縞の札と、足元の砕石で汚れた色。 */
const machineCoat = (tone: number, seed: number): ((x: number, y: number, z: number) => Color) => {
  const relief = createRelief(seed)
  const base = new Color(tone)
  return (x, y, z) => base.clone().multiplyScalar(0.84 + 0.12 * relief(x * 3 + z, y * 4) - 0.16 * Math.max(0, relief(x * 11, y * 9 + z * 7)))
}

export interface RoadRoller {
  /** 進む向きは Z。原点は中央の地面 */
  object: Group
  /** travel は、置いた親の原点から進んだ距離（m） */
  setTravel(travel: number): void
}

/** 前後の鉄の輪で舗装を締め固める機械。 */
export function createRoadRoller(): RoadRoller {
  const object = markDynamic(new Group())
  const body = new Group()
  const gloss = brush(0.4, 0.15)
  const matte = brush(0.8)
  const steel = brush(0.4, 0.35)
  const orange = machineCoat(0xb4600e, 61)
  const dark = 0x1d2022
  const radius = 0.62
  const relief = createRelief(62)
  const drums = [-1.32, 1.32].map((z) => {
    const drum = markDynamic(new Group())
    // 熱い合材が、薄く貼り付いた鉄の輪
    steel(drum, new CylinderGeometry(radius, radius, 1.56, 72, 24, true).rotateZ(Math.PI / 2), (x, y, at) => {
      const a = Math.atan2(y, at)
      const stuck = smooth(0.15, 0.8, 0.7 * relief(a * 6 + 9, x * 9) + 0.6 * relief(a * 14 + 4, x * 24))
      return new Color(0x8a8780).lerp(new Color(0x2c2a28), 0.15 + stuck * 0.6)
    })
    for (const s of [-1, 1]) {
      matte(drum, new CylinderGeometry(radius - 0.002, radius - 0.002, 0.02, 64).rotateZ(Math.PI / 2), 0x3a3b3a, [s * 0.74, 0, 0])
      for (let i = 0; i < 6; i++) steel(drum, new CylinderGeometry(0.022, 0.022, 0.03, 6).rotateZ(Math.PI / 2), 0x9a9ea0, [s * 0.775, Math.sin((i / 6) * Math.PI * 2) * 0.24, Math.cos((i / 6) * Math.PI * 2) * 0.24])
    }
    mergeStatic(drum)
    drum.position.set(0, radius, z)
    object.add(drum)
    // 輪を抱える腕・水をまく管・こびりつきを落とす板
    for (const s of [-1, 1]) {
      gloss(body, roundedBox([0.07, 0.24, 1.0], 0.03), orange, [s * 0.86, radius + 0.06, z * 0.82])
      gloss(body, new CylinderGeometry(0.15, 0.15, 0.08, 24).rotateZ(Math.PI / 2), orange, [s * 0.865, radius, z])
    }
    gloss(body, roundedBox([1.78, 0.16, 0.34], 0.04), orange, [0, radius * 2 + 0.1, z * 0.9])
    matte(body, roundedBox([1.5, 0.12, 0.03], 0.008), dark, [0, radius + 0.36, z + Math.sign(z) * 0.56], [Math.sign(z) * 0.5, 0, 0])
    steel(body, new CylinderGeometry(0.018, 0.018, 1.5, 10).rotateZ(Math.PI / 2), 0x9a9ea0, [0, radius * 2 + 0.03, z + Math.sign(z) * 0.26])
    return drum
  })
  // 機関部と、くびれた車体の中央
  gloss(body, roundedBox([1.24, 0.72, 1.5], 0.09), orange, [0, 1.42, 0.86])
  for (let i = 0; i < 7; i++) matte(body, worldBox(0.012, 0.03, 0.8), dark, [0.624, 1.22 + i * 0.07, 0.9])
  for (let i = 0; i < 7; i++) matte(body, worldBox(0.012, 0.03, 0.8), dark, [-0.624, 1.22 + i * 0.07, 0.9])
  matte(body, roundedBox([0.8, 0.42, 0.02], 0.006), dark, [0, 1.42, 1.615])
  gloss(body, roundedBox([1.2, 0.42, 1.5], 0.05), orange, [0, 1.12, -0.72])
  matte(body, roundedBox([0.7, 0.5, 0.5], 0.04), dark, [0, 0.86, 0])
  // 運転席・ハンドル・日よけの屋根
  matte(body, roundedBox([0.5, 0.12, 0.46], 0.05), 0x26292b, [0, 1.52, -0.46])
  matte(body, roundedBox([0.5, 0.56, 0.12], 0.05), 0x26292b, [0, 1.8, -0.24], [0.14, 0, 0])
  gloss(body, roundedBox([0.62, 0.42, 0.16], 0.04), orange, [0, 1.5, -1.24], [0.2, 0, 0])
  steel(body, pipe(Array.from({ length: 24 }, (_, i): Vec3 => [Math.cos((i / 24) * Math.PI * 2) * 0.19, 1.86 + Math.sin((i / 24) * Math.PI * 2) * 0.07, -1.02 + Math.sin((i / 24) * Math.PI * 2) * 0.16]), 0.014, 48, 7, true), 0x222527)
  steel(body, pipe([[0, 1.86, -1.02], [0, 1.66, -1.18]], 0.02, 4, 8), 0x222527)
  for (const x of [-0.58, 0.58]) for (const z of [-1.3, 0.02]) steel(body, roundedBox([0.055, 1.5, 0.055], 0.012), 0x2a2d2f, [x, 2.06, z])
  gloss(body, roundedBox([1.42, 0.07, 1.68], 0.03), orange, [0, 2.84, -0.62])
  // 反射する縞と、前照灯
  const stripes = new MeshStandardNodeMaterial({ map: createStripes(), roughness: 0.45 })
  for (const s of [-1, 1]) addMesh(body, new PlaneGeometry(1.5, 0.11), stripes, [0, radius * 2 + 0.1, s * (1.19 + 0.172)], [0, s > 0 ? 0 : Math.PI, 0])
  for (const s of [-1, 1]) steel(body, turned([[0, 0.05], [0.06, 0.045], [0.07, 0]], 20).rotateX(Math.PI / 2), 0xb8bec0, [s * 0.5, 2.7, 0.24])
  mergeStatic(body)
  object.add(body)
  return {
    object,
    setTravel(travel) {
      for (const drum of drums) drum.rotation.x = travel / radius
      object.position.z = travel
    },
  }
}

const createStripes = (): Texture =>
  createPicture(512, 64, 54, (ctx, w, h) => {
    ctx.fillStyle = '#b4b0a2'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#a01c16'
    for (let x = -64; x < w; x += 64) {
      ctx.beginPath()
      ctx.moveTo(x, h)
      ctx.lineTo(x + 32, h)
      ctx.lineTo(x + 32 + h, 0)
      ctx.lineTo(x + h, 0)
      ctx.fill()
    }
  })

/** 合材を敷き均す機械を、後ろ（+Z）から見た姿。原点は、敷き均す板の下の地面。 */
export function createPaver(library: SurfaceLibrary): Group {
  const paver = new Group()
  const gloss = brush(0.42, 0.15)
  const matte = brush(0.8)
  const steel = brush(0.36, 0.65)
  const green = machineCoat(0x9a7a18, 63)
  const [left, right] = EXPRESSWAY.mat
  const wide = right - left
  const middle = (left + right) / 2
  // 敷き均す板と、その上の足場・手すり
  steel(paver, roundedBox([wide, 0.22, 0.42], 0.02), 0x5a5e60, [middle, 0.17, -0.1])
  gloss(paver, roundedBox([wide - 0.1, 0.34, 0.3], 0.03), green, [middle, 0.45, -0.16])
  addMesh(paver, worldBox(wide, 0.04, 0.42, 1), library.material('paintedMetal', 0x6c7174, 0.5), [middle, 0.36, 0.26])
  addMesh(paver, new PlaneGeometry(wide - 0.1, 0.11), new MeshStandardNodeMaterial({ map: createStripes(), roughness: 0.45 }), [middle, 0.3, 0.48])
  for (const x of [left + 0.12, middle - 0.55, middle + 0.55, right - 0.12]) steel(paver, pipe([[x, 0.36, 0.42], [x, 1.24, 0.42]], 0.018, 3, 8), 0x2a2d2f)
  for (const s of [-1, 1]) {
    const [a, b] = [middle + s * 0.55, middle + s * (wide / 2 - 0.12)]
    for (const y of [0.8, 1.24]) steel(paver, pipe([[a, y, 0.42], [b, y, 0.42]], 0.018, 3, 8), 0x2a2d2f)
    // 腕と、左右の操作盤
    gloss(paver, roundedBox([0.12, 0.22, 2.6], 0.03), green, [middle + s * 1.18, 0.72, -1.4], [-0.08, 0, 0])
    gloss(paver, roundedBox([0.3, 0.24, 0.14], 0.03), green, [middle + s * 1.5, 1.32, 0.1], [-0.4, 0, 0])
    steel(paver, pipe([[middle + s * 1.5, 0.6, 0], [middle + s * 1.5, 1.24, 0.08]], 0.022, 3, 8), 0x2a2d2f)
    // 履帯
    matte(paver, roundedBox([0.36, 0.62, 2.7], 0.28), 0x1b1d1e, [middle + s * 0.82, 0.33, -2.1])
    for (let i = 0; i < 14; i++) matte(paver, worldBox(0.4, 0.03, 0.06), 0x101112, [middle + s * 0.82, 0.03, -3.3 + i * 0.18])
  }
  // 車体・運転台・屋根・排気の筒
  gloss(paver, roundedBox([2.1, 0.78, 2.5], 0.07), green, [middle, 1.06, -1.9])
  matte(paver, roundedBox([1.7, 0.46, 0.02], 0.006), 0x1c1f20, [middle, 1.08, -0.642])
  for (let i = 0; i < 6; i++) steel(paver, worldBox(1.6, 0.018, 0.02), 0x54595b, [middle, 0.9 + i * 0.07, -0.634])
  for (const s of [-1, 1]) matte(paver, roundedBox([0.46, 0.6, 0.42], 0.06), 0x25282a, [middle + s * 0.6, 1.72, -1.3])
  gloss(paver, roundedBox([1.7, 0.34, 0.3], 0.05), green, [middle, 1.6, -2.1], [0.3, 0, 0])
  for (const x of [-0.98, 0.98]) for (const z of [-0.85, -2.7]) steel(paver, roundedBox([0.06, 1.55, 0.06], 0.012), 0x2a2d2f, [middle + x, 2.2, z])
  gloss(paver, roundedBox([2.3, 0.08, 2.3], 0.035), green, [middle, 3, -1.78])
  steel(paver, new CylinderGeometry(0.06, 0.06, 0.9, 16), 0x3a3d3f, [middle + 0.72, 1.86, -2.9])
  // 前の受け箱に盛られた合材
  for (const s of [-1, 1]) gloss(paver, roundedBox([0.07, 0.7, 1.7], 0.02), green, [middle + s * 1.42, 0.92, -4], [0, 0, s * -0.35])
  const relief = createRelief(64)
  matte(paver, sheet(20, 14, [1, 1], 1, (u, v) => [middle + (u - 0.5) * 2.7, 0.7 + 0.5 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) + 0.08 * relief(u * 9, v * 7), -3.2 - v * 1.6]), 0x19191b)
  return paver
}

/** 合材を均す、柄の長い道具。原点は先の下端。 */
export function createAsphaltRake(library: SurfaceLibrary): Group {
  const rake = new Group()
  addMesh(rake, new CylinderGeometry(0.015, 0.016, 1.55, 10), library.material('wood', 0xb89468), [0, 0.8, 0])
  brush(0.5, 0.5)(rake, roundedBox([0.62, 0.1, 0.02], 0.005), 0x4c5052, [0, 0.05, 0])
  return rake
}

/** 路面から抜き取った、円柱の見本。黒い舗装の下に、砕石の層が続く。cracked なら、上から割れが走る。 */
export function createPavementCore(seed: number, [radius, tall]: readonly [number, number], cracked: boolean): Group {
  const core = new Group()
  const around = Math.PI * 2 * radius
  const scale = 3600
  const speckle = (ctx: Ctx, w: number, h: number, count: number, size: number, light: number, random: () => number): void => {
    for (let i = 0; i < count; i++) {
      const [x, y, r, v] = [random() * w, random() * h, size * (0.35 + random() ** 2), light * (0.5 + random() * 0.7)]
      ctx.fillStyle = `rgb(${v * (1 + random() * 0.08)}, ${v}, ${v * (0.88 + random() * 0.1)})`
      ctx.beginPath()
      const corners = 5 + Math.floor(random() * 4)
      for (let k = 0; k < corners; k++) {
        const a = (k / corners) * Math.PI * 2 + random() * 0.5
        ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * (0.6 + random() * 0.4))
      }
      ctx.fill()
    }
  }
  const layers = [[0.36, '#1c1c1e', 24, 118], [0.28, '#232325', 38, 104], [0.36, '#5b554b', 52, 132]] as const
  const side = createPicture(Math.round(around * scale), Math.round(tall * scale), seed, (ctx, w, h, random) => {
    let top = 0
    for (const [share, tone, size, light] of layers) {
      const deep = share * h
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, top, w, deep + 1)
      ctx.clip()
      ctx.translate(0, top)
      ctx.fillStyle = tone
      ctx.fillRect(0, 0, w, deep)
      speckle(ctx, w, deep, Math.round((w * deep) / (size * size * 2.2)), size, light, random)
      speckle(ctx, w, deep, Math.round((w * deep) / 260), 6, light * 0.75, random)
      ctx.restore()
      top += deep
    }
    if (!cracked) return
    for (const [at, deep, wide] of [[0.3, 0.86, 26], [0.36, 0.42, 14], [0.62, 0.55, 18]] as const) {
      let x = at * w
      ctx.strokeStyle = '#040405'
      ctx.lineJoin = 'round'
      for (let y = 0; y < h * deep; y += 14) {
        const next = x + (random() - 0.5) * 26
        ctx.lineWidth = wide * (1 - y / (h * deep)) + 2
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(next, y + 14)
        ctx.stroke()
        x = next
      }
    }
  })
  const top = createPicture(512, 512, seed + 1, (ctx, w, h, random) => {
    ctx.fillStyle = '#1e1e20'
    ctx.fillRect(0, 0, w, h)
    speckle(ctx, w, h, 420, 17, 122, random)
    if (!cracked) return
    ctx.strokeStyle = '#040405'
    ctx.lineWidth = 9
    ctx.beginPath()
    ctx.moveTo(0, h * 0.42)
    for (let x = 0; x <= w; x += 24) ctx.lineTo(x, h * (0.42 + 0.14 * (x / w)) + (random() - 0.5) * 34)
    ctx.stroke()
  })
  addMesh(core, new CylinderGeometry(radius, radius, tall, 72, 1, true), new MeshStandardNodeMaterial({ map: side, roughness: 0.55 }), [0, tall / 2, 0])
  addMesh(core, new CircleGeometry(radius, 72).rotateX(-Math.PI / 2), new MeshStandardNodeMaterial({ map: top, roughness: 0.6 }), [0, tall, 0])
  return core
}
