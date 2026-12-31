import { Color, DoubleSide, Group, InstancedMesh, Matrix4, MeshBasicMaterial, SphereGeometry } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { addMesh, clamp01, worldBox } from '../broadcast/kit.ts'
import { tinted } from '../broadcast/models/props.ts'
import { createPicture, createRandom } from '../broadcast/textures.ts'
import { createRelief, sheet } from './shapes.ts'

/** 町を囲む遠景。中心と、山・ビルまでの距離（m） */
const SKYLINE = {
  center: [18, 24],
  mountains: { radius: 620, low: 70, high: 186, peaks: 34 },
  /** ビルを建てない、町の範囲（x・z） */
  town: { x: [-72, 136], z: [-66, 124] },
  buildings: 180,
  /** 道の先に山が見えるよう、道の延長線の左右は空ける。[道, 位置, 空ける幅]。gapDepth より遠くには、低い建物だけを置く */
  gaps: [['x', 0, 26], ['x', 44, 26], ['z', 0, 26], ['z', 63, 20]],
  gapDepth: 130,
  gapHeight: 20,
  spread: 300,
  /** 航空障害灯が1回瞬く秒数 */
  blink: 2.4,
} as const

export interface Skyline {
  object: Group
  update(time: number): void
}

/** 夜のマンションの壁。1枚に、8列・8階ぶんの窓が並ぶ。灯を計算しないので、明るさはここで決める */
function createMansionPicture(seed: number, wall: string, kind: 'veranda' | 'stairs' | 'office'): ReturnType<typeof createPicture> {
  return createPicture(512, 512, seed, (ctx, size, _h, random) => {
    ctx.fillStyle = wall
    ctx.fillRect(0, 0, size, size)
    const cell = size / 8
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const [x, y] = [col * cell, row * cell]
        const lit = random() < (kind === 'office' ? 0.14 : 0.34)
        const tone = lit ? ['#c89a58', '#d8b478', '#a8b4bc', '#b87c48', '#e0c890'][Math.floor(random() * 5)] : '#05070b'
        ctx.fillStyle = tone
        ctx.globalAlpha = lit ? 0.55 + random() * 0.45 : 1
        if (kind === 'veranda') {
          ctx.fillRect(x + 6, y + 12, cell - 12, cell * 0.44)
          ctx.globalAlpha = 1
          ctx.fillStyle = 'rgba(120, 130, 146, 0.2)'
          ctx.fillRect(x, y + cell * 0.6, cell, cell * 0.3)
        } else if (kind === 'stairs') {
          ctx.fillRect(x + 16, y + 14, cell - 32, cell * 0.5)
          ctx.globalAlpha = 1
          // 外廊下の蛍光灯
          if (col === 3) {
            ctx.fillStyle = '#8c9c98'
            ctx.fillRect(x + 6, y + 8, cell - 12, 5)
          }
        } else {
          ctx.fillRect(x + 2, y + 14, cell - 4, cell * 0.5)
          ctx.globalAlpha = 1
        }
      }
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
      ctx.fillRect(0, (row + 1) * cell - 4, size, 4)
    }
  })
}

/** 町を囲む、冬の山並みと、住宅街の向こうのマンションやビル。霧と灯を計算しない、遠くの絵として描く。 */
export function createSkyline(): Skyline {
  const object = new Group()
  const [cx, cz] = SKYLINE.center
  const far = (material: MeshBasicMaterial, geometry: Parameters<typeof addMesh>[1], order: number): void => {
    const mesh = addMesh(object, geometry, material)
    mesh.castShadow = mesh.receiveShadow = false
    // 建物に隠れる所を塗らずに済むよう、町の後に描く
    mesh.renderOrder = order
  }

  // 山。頂に、うっすらと雪が残る
  const { radius, low, high } = SKYLINE.mountains
  const relief = createRelief(941)
  const place = createRandom(940)
  // 峰を1つずつ並べ、いちばん高い峰の斜面をつなぐ
  const peaks = Array.from({ length: SKYLINE.mountains.peaks }, (_, i) => ({ at: ((i + place() * 0.8) / SKYLINE.mountains.peaks) * Math.PI * 2, high: low + (high - low) * place() ** 0.8, slope: 0.42 + place() * 0.3 }))
  // 南へまっすぐ延びる2本の道の先に、必ず見える峰
  peaks.push({ at: 1.58, high: 172, slope: 0.4 })
  const crest = (a: number): { height: number; side: number } => {
    const best = { height: 0, side: 0 }
    for (const peak of peaks) {
      const off = Math.atan2(Math.sin(a - peak.at), Math.cos(a - peak.at))
      const height = peak.high - Math.abs(off) * radius * peak.slope
      if (height > best.height) Object.assign(best, { height, side: off })
    }
    return best
  }
  const rise = (a: number): number => Math.max(crest(a).height, low * 0.7) + relief(a * 24 + 200, 2) * 7 + relief(a * 80 + 600, 5) * 3
  const range = sheet(720, 16, [1, 1], 1, (u, v) => {
    const a = u * Math.PI * 2
    const r = radius + v * 90
    return [cx + Math.cos(a) * r, -60 + (rise(a) + 60) * v, cz + Math.sin(a) * r]
  })
  const [foot, snow] = [new Color(0x0d1119), new Color(0x5a6880)]
  tinted(range, (x, y, z) => {
    const a = Math.atan2(z - cz, x - cx)
    const height = Math.max(y, 0) / high
    // 峰の片側だけに月の光が当たり、谷の筋が斜めに走る
    const { side } = crest(a < 0 ? a + Math.PI * 2 : a)
    const fold = relief(a * 40 + Math.sign(side) * y * 0.05 + 300, y * 0.02 + 3) + relief(a * 110 - y * 0.06 + 700, y * 0.06 + 9) * 0.6
    const rough = clamp01((side > 0 ? 0.68 : 0.3) + fold * 0.24)
    return foot.clone().lerp(snow, clamp01((height - 0.16) * 1.5) * (0.14 + rough * 0.86))
  })
  far(new MeshBasicMaterial({ vertexColors: true, fog: false, side: DoubleSide }), range, 0.8)

  // ビル。町から離れるほど高い
  const random = createRandom(942)
  const walls = [createMansionPicture(943, '#12161e', 'veranda'), createMansionPicture(944, '#171a20', 'stairs'), createMansionPicture(945, '#0e131b', 'office')]
  const blocks: ReturnType<typeof worldBox>[][] = walls.map(() => [])
  const tops: [number, number, number][] = []
  const { x: [x0, x1], z: [z0, z1] } = SKYLINE.town
  for (let i = 0; i < SKYLINE.buildings; i++) {
    // 四角い町の外側の帯に、偏りなく散らす
    const [side, along, out] = [i % 4, random(), random() ** 1.3 * SKYLINE.spread]
    const x = side < 2 ? x0 - out + along * (x1 - x0 + out * 2) : side === 2 ? x0 - out : x1 + out
    const z = side >= 2 ? z0 - out + along * (z1 - z0 + out * 2) : side === 0 ? z0 - out : z1 + out
    const full = 11 + random() ** 2.6 * 62 * (0.35 + out / SKYLINE.spread)
    const inGap = SKYLINE.gaps.some(([axis, at, half]) => Math.abs((axis === 'x' ? x : z) - at) < half)
    const height = inGap ? Math.min(full, SKYLINE.gapHeight) : full
    const [w, d] = [12 + random() * 20, 10 + random() * 9]
    const kind = height > 40 ? 2 : Math.floor(random() * 2)
    if (inGap && out < SKYLINE.gapDepth) continue
    // 1階ぶんを約3m にして、絵の1枚に8階を入れる
    const block = worldBox(w, height, d, 24)
    const uv = block.getAttribute('uv')
    const [du, dv] = [Math.floor(random() * 8) / 8, Math.floor(random() * 8) / 8]
    for (let k = 0; k < uv.count; k++) uv.setXY(k, k >= 8 && k < 16 ? 0.002 : uv.getX(k) + du, k >= 8 && k < 16 ? 0.002 : uv.getY(k) + dv)
    blocks[kind].push(block.rotateY((random() - 0.5) * 0.5 + (side >= 2 ? Math.PI / 2 : 0)).translate(x, height / 2, z))
    if (random() < 0.6) blocks[kind].push(worldBox(w * 0.25, 3, d * 0.4, 400).translate(x, height + 1.5, z))
    if (height > 44) tops.push([x, height + 3.4, z])
  }
  blocks.forEach((list, i) => {
    if (list.length === 0) return
    far(new MeshBasicMaterial({ map: walls[i], fog: false }), mergeGeometries(list), 0.6)
    for (const geometry of list) geometry.dispose()
  })

  // 航空障害灯
  const red = new MeshBasicMaterial({ color: 0xff2a18, fog: false })
  const beacons = new InstancedMesh(new SphereGeometry(0.55, 8, 6), red, Math.max(tops.length, 1))
  tops.forEach((at, i) => beacons.setMatrixAt(i, new Matrix4().makeTranslation(...at)))
  beacons.count = tops.length
  beacons.frustumCulled = false
  object.add(beacons)

  return {
    object,
    update(time) {
      const beat = (time / SKYLINE.blink) % 1
      red.color.setHex(0xff2a18).multiplyScalar(0.25 + 0.95 * Math.max(Math.sin(beat * Math.PI), 0) ** 2)
    },
  }
}
