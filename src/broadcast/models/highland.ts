import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Shape,
  SphereGeometry,
} from 'three/webgpu'
import { createRelief, roundedBox, sheet } from '../../scene/shapes.ts'
import { addMesh, glow, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { createGrassTufts } from './park.ts'
import { brush } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
const SNOW = 0xe4ebf3
/** 柵の位置（Z）と、雪かきをした道の幅（Z の範囲） */
export const HIGHLAND = { fenceZ: 2.2, path: [2.7, 3.9], snowDepth: 0.12 } as const

const relief = createRelief(92)

/** 雪原の高さ（m）。柵の手前の道だけ、雪が除けてある */
export function snowLevel(x: number, z: number): number {
  const far = smooth(4, 16, Math.hypot(x, z - 1))
  const rolling = 0.03 * relief(x * 0.5, z * 0.5) + 0.012 * relief(x * 1.7, z * 1.7) + far * 0.55 * relief(x * 0.09 + 3, z * 0.09)
  const [from, to] = HIGHLAND.path
  const cleared = smooth(from - 0.22, from + 0.05, z) * (1 - smooth(to - 0.05, to + 0.22, z))
  // 除けた雪は、道の両脇に盛り上がる
  const bank = 0.13 * (Math.exp(-(((z - from + 0.3) / 0.17) ** 2)) + Math.exp(-(((z - to - 0.3) / 0.2) ** 2))) * (0.75 + 0.4 * relief(x * 2.3, z))
  return rolling * (1 - cleared) + bank - cleared * (HIGHLAND.snowDepth - 0.02) + cleared * 0.012 * relief(x * 5, z * 5)
}

/** 一面の雪原。 */
export function createSnowField(): Group {
  const field = new Group()
  // 手前ほど細かく分ける
  const surface = sheet(120, 150, [1, 1], 1, (u, v) => {
    const z = 9 - 0.0001 - (v * 0.55 + v ** 4 * 0.45) * 90
    const x = (u - 0.5) * (18 + (9 - z) * 1.5)
    return [x, snowLevel(x, z), z]
  })
  brush(0.86)(field, surface, (x, y, z) => {
    const [from, to] = HIGHLAND.path
    const path = smooth(from - 0.1, from + 0.1, z) * (1 - smooth(to - 0.1, to + 0.1, z))
    return new Color(SNOW).multiplyScalar(0.96 + 0.05 * relief(x * 3, z * 3)).lerp(new Color(0xa9a79c), path * (0.55 + 0.3 * relief(x * 4 + 2, z * 4 + y)))
  }).castShadow = false
  // 雪の上へ先だけ出た枯れ草
  const random = createRandom(93)
  const places = Array.from({ length: 60 }, (): Vec3 => {
    const [x, z] = [(random() - 0.5) * 16, 1.4 - random() * 16]
    return [x, snowLevel(x, z) - 0.01, z]
  })
  brush(0.92)(field, createGrassTufts(places, 5, 0.2, 93), 0x9a8658).material = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.92, side: DoubleSide })
  return field
}

/** 段ごとに雪を載せた針葉樹。枝の先は垂れて、下から葉の色が覗く。 */
function createSnowyConifer(seed: number, height: number): BufferGeometry {
  const random = createRandom(seed)
  const [layers, sides] = [11, 26]
  const position: number[] = []
  const colors: number[] = []
  const index: number[] = []
  const [green, white] = [new Color(0x26332b), new Color(SNOW)]
  const tone = new Color()
  for (let k = 0; k < layers; k++) {
    const rise = k / layers
    const [r, y, tall] = [height * 0.2 * (1 - rise) ** 0.9 + 0.06, height * (0.08 + rise * 0.86), height * 0.15]
    const base = position.length / 3
    const phase = random() * 6
    // 内側の陰・枝の先・雪の載った面・幹の際
    const rings = [[0.5, 0.25, 0], [1, 0, 0.35], [0.86, 0.16, 0.95], [0.5, 0.55, 1], [0.05, 1, 1]] as const
    const boughs = Array.from({ length: sides + 1 }, () => 0.86 + random() * 0.24)
    boughs[sides] = boughs[0]
    for (const [wide, lift, snow] of rings) {
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2
        const bough = boughs[i] * (0.84 + 0.16 * Math.cos(a * 7 + phase))
        const spread = r * wide * (wide > 0.4 ? bough : 1)
        const droop = wide > 0.8 ? r * 0.34 * bough : 0
        position.push(Math.cos(a) * spread, y + lift * tall - droop, Math.sin(a) * spread)
        const bare = snow < 0.5 ? 0 : 0.42 * Math.max(0, Math.sin(a * 5 + phase * 2 + k) - 0.25)
        tone.copy(green).lerp(white, Math.max(0, snow - bare - random() * 0.12)).toArray(colors, colors.length)
      }
    }
    const row = sides + 1
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < sides; i++) {
      const at = base + j * row + i
      index.push(at, at + row, at + 1, at + 1, at + row, at + row + 1)
    }
  }
  const tree = new BufferGeometry()
  tree.setAttribute('position', new Float32BufferAttribute(position, 3))
  tree.setAttribute('color', new Float32BufferAttribute(colors, 3))
  tree.setIndex(index)
  tree.computeVertexNormals()
  return tree
}

/** 雪をかぶった林。places は足元の X・Z と高さ、level は地面の高さ */
export function createSnowyWood(places: readonly (readonly [x: number, z: number, height: number])[], level = snowLevel): Group {
  const wood = new Group()
  const material = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.95, side: DoubleSide })
  places.forEach(([x, z, height], i) => addMesh(wood, createSnowyConifer(200 + i, height), material, [x, level(x, z) - 0.1, z]))
  return wood
}

/** 雪の載った丸太の柵。長さは X 方向で、立ち入り禁止の札が下がる。 */
export function createSnowFence(library: SurfaceLibrary, from: number, to: number): Group {
  const fence = new Group()
  const wood = library.material('wood', 0x8a6a4c)
  const matte = brush(0.88)
  const pitch = 1.7
  for (let x = from; x <= to + 0.01; x += pitch) {
    const y = snowLevel(x, HIGHLAND.fenceZ)
    addMesh(fence, new CylinderGeometry(0.062, 0.07, 1.1, 14), wood, [x, y + 0.37, HIGHLAND.fenceZ])
    matte(fence, new SphereGeometry(0.075, 14, 8).scale(1, 0.62, 1), SNOW, [x, y + 0.925, HIGHLAND.fenceZ])
    if (x + pitch > to + 0.01) continue
    for (const high of [0.36, 0.72]) {
      addMesh(fence, new CylinderGeometry(0.042, 0.045, pitch + 0.06, 12).rotateZ(Math.PI / 2), wood, [x + pitch / 2, y + high, HIGHLAND.fenceZ + 0.05])
      matte(fence, roundedBox([pitch - 0.16, 0.05, 0.075], 0.022), SNOW, [x + pitch / 2, y + high + 0.05, HIGHLAND.fenceZ + 0.05])
    }
  }
  const notice = createPicture(512, 256, 4, (ctx, w, h) => {
    ctx.fillStyle = '#f4f0e2'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#a8261e'
    ctx.fillRect(0, 0, w, 62)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#ffffff'
    ctx.font = `900 40px ${JP_FONT}`
    ctx.fillText('草原 保護区域', w / 2, 34)
    ctx.fillStyle = '#26221c'
    ctx.font = `900 66px ${JP_FONT}`
    ctx.fillText('立ち入り禁止', w / 2, 160, w * 0.9)
  })
  const [x, y] = [from + pitch * 2.5, snowLevel(from + pitch * 2.5, HIGHLAND.fenceZ) + 0.52]
  addMesh(fence, roundedBox([0.62, 0.32, 0.018], 0.006), wood, [x, y, HIGHLAND.fenceZ + 0.115])
  addMesh(fence, new PlaneGeometry(0.58, 0.29), new MeshStandardNodeMaterial({ map: notice, roughness: 0.7 }), [x, y, HIGHLAND.fenceZ + 0.126])
  return fence
}

/** 積もった雪の深さを読む標柱。原点は雪の表面で、柱はその下の地面から立つ。 */
export function createSnowGauge(library: SurfaceLibrary): Group {
  const gauge = new Group()
  const [top, bottom] = [1.0, -HIGHLAND.snowDepth]
  const height = top - bottom
  const scale = createPicture(160, 1280, 6, (ctx, w, h) => {
    ctx.fillStyle = '#f3f2ec'
    ctx.fillRect(0, 0, w, h)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'right'
    ctx.font = `900 62px ${JP_FONT}`
    const perCm = h / (height * 100)
    for (let cm = 1; cm < height * 100; cm++) {
      const y = h - cm * perCm
      const major = cm % 10 === 0
      ctx.fillStyle = major ? '#b3221a' : '#23262a'
      ctx.fillRect(0, y - (major ? 3.5 : 1.8), major ? 66 : cm % 5 === 0 ? 48 : 28, major ? 7 : 3.6)
      if (major) ctx.fillText(String(cm), w - 8, y)
    }
  })
  const wood = library.material('paintedMetal', 0xe8e6de)
  addMesh(gauge, roundedBox([0.13, height, 0.05], 0.006), wood, [0, (top + bottom) / 2, 0])
  addMesh(gauge, new PlaneGeometry(0.122, height - 0.01), new MeshStandardNodeMaterial({ map: scale, roughness: 0.6 }), [0, (top + bottom) / 2, 0.0262])
  const matte = brush(0.88)
  matte(gauge, new SphereGeometry(0.075, 16, 8).scale(1, 0.5, 0.46), SNOW, [0, top + 0.012, 0])
  return gauge
}

/** 屋根に雪の積もった、丸太造りの宿。正面は +Z、原点は正面下端の中央。 */
export function createLodge(library: SurfaceLibrary): Group {
  const lodge = new Group()
  const log = library.material('wood', 0xb98f66)
  const dark = library.material('wood', 0x4c3524)
  const [width, depth, wall] = [7.4, 5, 2.6]
  addMesh(lodge, worldBox(width - 0.1, wall, depth - 0.1), dark, [0, wall / 2, -depth / 2])
  for (let i = 0; i < 12; i++) {
    const y = 0.12 + i * 0.215
    addMesh(lodge, new CylinderGeometry(0.112, 0.112, width + 0.5, 10).rotateZ(Math.PI / 2), log, [0, y, 0])
    addMesh(lodge, new CylinderGeometry(0.112, 0.112, depth + 0.5, 10).rotateX(Math.PI / 2), log, [width / 2, y + 0.1, -depth / 2])
  }
  // 切妻の三角と、厚く積もった雪
  const [rise, eave] = [2.1, 0.7]
  const gable = new Shape()
  gable.moveTo(-width / 2, 0)
  gable.lineTo(0, rise * (width / (width + eave * 2)))
  gable.lineTo(width / 2, 0)
  addMesh(lodge, new ExtrudeGeometry(gable, { depth, bevelEnabled: false }), dark, [0, wall, -depth])
  const half = width / 2 + eave
  const slope = Math.atan2(rise, half)
  const run = Math.hypot(rise, half)
  const matte = brush(0.86)
  for (const s of [-1, 1]) {
    const at = (lift: number): Vec3 => [(s * half) / 2 + s * Math.sin(slope) * lift, wall - 0.12 + rise / 2 + Math.cos(slope) * lift, -depth / 2 + 0.1]
    addMesh(lodge, worldBox(run, 0.1, depth + 1.3), dark, at(0), [0, 0, -s * slope])
    matte(lodge, roundedBox([run + 0.12, 0.3, depth + 1.42], 0.13), SNOW, at(0.19), [0, 0, -s * slope])
  }
  addMesh(lodge, worldBox(0.62, 1.5, 0.62, 1), library.material('blockWall', 0x8a7a6c), [1.7, wall + rise * 0.8, -3])
  matte(lodge, roundedBox([0.74, 0.18, 0.74], 0.08), SNOW, [1.7, wall + rise * 0.8 + 0.82, -3])
  // 灯のともる窓と、入り口
  const frame = library.material('wood', 0xc8a678)
  for (const [x, w] of [[-2.35, 1.3], [2.3, 1.5]] as const) {
    addMesh(lodge, worldBox(w + 0.16, 1.16, 0.08), frame, [x, 1.5, 0.1])
    addMesh(lodge, new PlaneGeometry(w, 1), glow(0xffc988, 0.75), [x, 1.5, 0.143]).castShadow = false
    for (const dx of [-w / 6, w / 6]) addMesh(lodge, worldBox(0.045, 1, 0.03), frame, [x + dx, 1.5, 0.15])
    addMesh(lodge, worldBox(w, 0.045, 0.03), frame, [x, 1.55, 0.15])
    matte(lodge, roundedBox([w + 0.24, 0.1, 0.2], 0.04), SNOW, [x, 0.98, 0.18])
  }
  addMesh(lodge, worldBox(1.1, 2.1, 0.08), frame, [0, 1.05, 0.1])
  addMesh(lodge, worldBox(0.94, 1.98, 0.06), dark, [0, 1, 0.13])
  const plate = createPicture(512, 144, 8, (ctx, w, h) => {
    ctx.fillStyle = '#5c4028'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#f6f0dc'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 92px ${JP_FONT}`
    ctx.fillText('高原荘', w / 2, h * 0.54)
  })
  addMesh(lodge, new PlaneGeometry(1.9, 0.53), new MeshStandardNodeMaterial({ map: plate, roughness: 0.8 }), [0, 2.55, 0.16])
  return lodge
}

const FLAKES = { height: 7, count: 240 } as const

export interface Flakes {
  object: Group
  update(time: number): void
}

/** 舞う雪。上下に2つ重ねて、途切れずに降らせる。 */
export function createFlakes(center: Vec3): Flakes {
  const object = new Group()
  const random = createRandom(94)
  const white = new MeshBasicNodeMaterial({ color: 0xeef3f8, fog: false })
  for (let i = 0; i < FLAKES.count; i++) {
    const [x, y, z, r] = [(random() - 0.5) * 12, random() * FLAKES.height, (random() - 0.5) * 11, 0.006 + random() * 0.009]
    for (const lift of [0, FLAKES.height]) {
      const flake = addMesh(object, new SphereGeometry(r, 5, 4), white, [x, y + lift, z])
      flake.castShadow = false
      flake.receiveShadow = false
    }
  }
  mergeStatic(object)
  markDynamic(object)
  return {
    object,
    update(time) {
      object.position.set(center[0] + 0.25 * Math.sin(time * 0.6), center[1] - ((time * 0.7) % FLAKES.height), center[2])
    },
  }
}

/** 柵へ立てかけた、雪かきの道具。原点は先の下端。 */
export function createSnowShovel(library: SurfaceLibrary): Group {
  const shovel = new Group()
  addMesh(shovel, new CylinderGeometry(0.014, 0.016, 1.05, 12), library.material('wood', 0xc8a678), [0, 0.86, 0])
  const plastic = library.material('paintedMetal', 0x2f6fae, 0.3)
  addMesh(shovel, roundedBox([0.14, 0.032, 0.034], 0.014), plastic, [0, 1.38, 0])
  addMesh(shovel, sheet(14, 8, [0.4, 0.4], 0.4, (u, v) => {
    const x = (u - 0.5) * 0.4
    return [x, v * 0.4, 0.05 * (1 - (x / 0.2) ** 2) * (1 - v * 0.4)]
  }), new MeshStandardNodeMaterial({ color: 0x2f6fae, roughness: 0.5, side: DoubleSide }))
  return shovel
}
