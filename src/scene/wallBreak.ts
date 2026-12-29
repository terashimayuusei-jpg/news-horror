import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  type Texture,
  Vector3,
} from 'three/webgpu'
import { attribute, color, cos, cross, dot, max, mix, mx_fractal_noise_float, positionGeometry, positionWorld, sin, smoothstep, step, texture, time as timeNode, uniform, uv, vec3 } from 'three/tsl'
import { addMesh, clamp01, smooth } from '../broadcast/kit.ts'
import { createRandom } from '../broadcast/textures.ts'
import { ROOM, WINDOW } from './room.ts'
import { TILE } from './roomSurfaces.ts'

/** 奥の壁の割れ方。長さは m、時刻は突き破られてからの秒数 */
const WALL_BREAK = {
  /** 電車の先頭が当たる位置（X, Y） */
  impact: [0, 1.25],
  thickness: 0.1,
  cells: 170,
  chunks: 700,
  splinters: 46,
  /** 破片が飛ぶ速さ（m/秒）。電車（fatalScenes.ts）より速くしないと、車体にめり込む */
  speed: [6, 12],
  /** 衝撃が壁の端へ伝わる速さ（m/秒） */
  shock: 22,
  plaster: 0xb9b2a4,
  timber: 0x8a6a45,
  black: 0x060708,
  light: 0xffe6bd,
  dust: 0x8f8472,
} as const

export interface WallBreak {
  object: Group
  /** cracks はひびの広がり（0〜1）、light は隙間から漏れる光、seconds は突き破られてからの秒数 */
  update(cracks: number, light: number, seconds: number | null): void
}

export type Point = readonly [number, number]

/** 凸多角形を、直線の片側（n・p <= d）で切り取る。 */
export function clip(polygon: readonly Point[], nx: number, ny: number, d: number): Point[] {
  const result: Point[] = []
  for (const [i, a] of polygon.entries()) {
    const b = polygon[(i + 1) % polygon.length]
    const [da, db] = [a[0] * nx + a[1] * ny - d, b[0] * nx + b[1] * ny - d]
    if (da <= 0) result.push(a)
    if (da < 0 !== db < 0 && da !== db) {
      const t = da / (da - db)
      result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  }
  return result
}

/** 衝撃の中心ほど細かい、壁の割れ目（ボロノイ図）。窓は避ける。 */
function fracture(random: () => number): Point[][] {
  const [cx, cy] = WALL_BREAK.impact
  const half = ROOM.width / 2
  const seeds: Point[] = []
  while (seeds.length < WALL_BREAK.cells) {
    const angle = random() * Math.PI * 2
    const radius = random() ** 1.35 * 2.3
    const [x, y] = [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]
    if (Math.abs(x) < half && y > 0 && y < ROOM.height) seeds.push([x, y])
  }
  const [left, right] = [WINDOW.x - WINDOW.width / 2, WINDOW.x + WINDOW.width / 2]
  const [sill, lintel] = [WINDOW.y - WINDOW.height / 2, WINDOW.y + WINDOW.height / 2]
  // 窓の周りの4枚の壁（X の最小・最大、Y の最小・最大）
  const panels = [[-half, left, 0, ROOM.height], [right, half, 0, ROOM.height], [left, right, 0, sill], [left, right, lintel, ROOM.height]] as const
  return panels.flatMap(([x0, x1, y0, y1]) =>
    seeds.flatMap((seed) => {
      let cell: Point[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
      for (const other of seeds) {
        if (other === seed || cell.length < 3) continue
        const [nx, ny] = [other[0] - seed[0], other[1] - seed[1]]
        cell = clip(cell, nx, ny, (other[0] ** 2 + other[1] ** 2 - seed[0] ** 2 - seed[1] ** 2) / 2)
      }
      return cell.length >= 3 ? [cell] : []
    }),
  )
}

/** 塗装・石膏・木・黒い樹脂の見分け。頂点の shade に入れる */
const SHADE = { paint: 0, plaster: 1, timber: 2, black: 3 } as const

/** 奥の壁が、テレビごと突き破られて飛び散る。飛び方は経過秒だけから、GPU で求める。 */
export function createWallBreak(wallpaper: Texture): WallBreak {
  const random = createRandom(46)
  const { impact, thickness, chunks, splinters, speed, shock } = WALL_BREAK
  const object = new Group()
  const cells = fracture(random)

  const [positions, pivots, velocities, spins, shades]: number[][] = [[], [], [], [], []]
  const between = (from: number, to: number): number => from + (to - from) * random()
  /** 三角形の並びを、1つの破片として加える */
  const addPiece = (triangles: readonly (readonly [Vector3, Vector3, Vector3, number])[], pivot: Vector3, haste: number): void => {
    const [dx, dy] = [pivot.x - impact[0], pivot.y - impact[1]]
    const reach = Math.hypot(dx, dy)
    const forward = between(speed[0], speed[1]) * haste * Math.exp(-reach * 0.28)
    const velocity = [dx * between(1.2, 3) + between(-0.8, 0.8), dy * between(1, 2.4) + between(0, 2.2), forward]
    const axis = new Vector3(between(-1, 1), between(-1, 1), between(-0.5, 0.5)).normalize()
    const rate = between(3, 11) * haste
    for (const [a, b, c, shade] of triangles) {
      for (const corner of [a, b, c]) {
        positions.push(...corner.toArray())
        pivots.push(...pivot.toArray())
        velocities.push(...velocity, reach / shock)
        spins.push(...axis.toArray(), rate)
        shades.push(shade)
      }
    }
  }
  const front = ROOM.backZ
  for (const cell of cells) {
    const pivot = new Vector3(cell.reduce((sum, p) => sum + p[0], 0) / cell.length, cell.reduce((sum, p) => sum + p[1], 0) / cell.length, front - thickness / 2)
    const triangles: [Vector3, Vector3, Vector3, number][] = []
    const at = ([x, y]: Point, z: number): Vector3 => new Vector3(x, y, z)
    for (const [i, a] of cell.entries()) {
      const b = cell[(i + 1) % cell.length]
      if (i > 0 && i < cell.length - 1) {
        triangles.push([at(cell[0], front), at(a, front), at(b, front), SHADE.paint])
        triangles.push([at(cell[0], front - thickness), at(b, front - thickness), at(a, front - thickness), SHADE.plaster])
      }
      triangles.push([at(a, front), at(a, front - thickness), at(b, front - thickness), SHADE.plaster], [at(a, front), at(b, front - thickness), at(b, front), SHADE.plaster])
    }
    addPiece(triangles, pivot, 1)
  }
  /** 角の崩れた箱。瓦礫・木片・家具に使う */
  const addBlock = (pivot: Vector3, size: Vector3, tilt: number, jitter: number, shade: number, haste: number): void => {
    const corners = Array.from({ length: 8 }, (_, i) =>
      new Vector3(i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, i & 4 ? 0.5 : -0.5)
        .addScalar(0)
        .add(new Vector3(between(-jitter, jitter), between(-jitter, jitter), between(-jitter, jitter)))
        .multiply(size)
        .applyAxisAngle(new Vector3(0, 0, 1), tilt)
        .add(pivot),
    )
    const faces = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]
    addPiece(faces.flatMap(([a, b, c, d]) => [[corners[a], corners[b], corners[c], shade] as const, [corners[a], corners[c], corners[d], shade] as const]), pivot, haste)
  }
  for (let i = 0; i < chunks; i++) {
    const [angle, radius] = [random() * Math.PI * 2, Math.sqrt(random()) * 1.5]
    const size = 0.008 + 0.055 * random() ** 3
    const pivot = new Vector3(impact[0] + Math.cos(angle) * radius, Math.max(impact[1] + Math.sin(angle) * radius, 0.05), front - random() * thickness)
    addBlock(pivot, new Vector3(size, size * between(0.5, 1), size * between(0.5, 1)), 0, 0.3, random() < 0.75 ? SHADE.plaster : SHADE.paint, between(0.7, 1.5))
  }
  for (let i = 0; i < splinters; i++) {
    const pivot = new Vector3(between(-1.2, 1.2), between(0.2, 2.2), front - 0.04)
    addBlock(pivot, new Vector3(between(0.012, 0.045), between(0.12, 0.75), between(0.01, 0.035)), between(-0.5, 0.5), 0.22, SHADE.timber, between(0.8, 1.2))
  }
  // 突き飛ばされるテレビとテレビ台
  addBlock(new Vector3(-0.28, 0.85, front + 0.25), new Vector3(0.6, 0.66, 0.05), 0.08, 0.03, SHADE.black, 0.95)
  addBlock(new Vector3(0.3, 0.8, front + 0.25), new Vector3(0.56, 0.66, 0.05), -0.12, 0.03, SHADE.black, 1.1)
  for (const x of [-0.8, -0.1, 0.65]) {
    addBlock(new Vector3(x, 0.4, front + 0.24), new Vector3(0.7, 0.05, 0.42), between(-0.3, 0.3), 0.05, SHADE.timber, 1)
    addBlock(new Vector3(x, 0.1, front + 0.24), new Vector3(0.7, 0.05, 0.42), between(-0.3, 0.3), 0.05, SHADE.timber, 0.95)
  }

  const debris = new BufferGeometry()
  debris.setAttribute('position', new Float32BufferAttribute(positions, 3))
  debris.setAttribute('pivot', new Float32BufferAttribute(pivots, 3))
  debris.setAttribute('launch', new Float32BufferAttribute(velocities, 4))
  debris.setAttribute('spin', new Float32BufferAttribute(spins, 4))
  debris.setAttribute('shade', new Float32BufferAttribute(shades, 1))
  const elapsed = uniform(0)
  const [pivot, launch, spin, shade] = [attribute<'vec3'>('pivot', 'vec3'), attribute<'vec4'>('launch', 'vec4'), attribute<'vec4'>('spin', 'vec4'), attribute<'float'>('shade', 'float')]
  const flying = max(elapsed.sub(launch.w), 0)
  const arm = positionGeometry.sub(pivot)
  const angle = flying.mul(spin.w)
  const turned = arm.mul(cos(angle)).add(cross(spin.xyz, arm).mul(sin(angle))).add(spin.xyz.mul(dot(spin.xyz, arm)).mul(cos(angle).oneMinus()))
  const flight = launch.xyz.mul(flying).add(vec3(0, flying.mul(flying).mul(-4.9), 0))
  const moved = pivot.add(turned).add(flight)
  const rubble = new MeshStandardNodeMaterial({ roughness: 0.95, flatShading: true })
  rubble.positionNode = vec3(moved.x, max(moved.y, 0.01), moved.z)
  const grain = mx_fractal_noise_float(positionGeometry.mul(vec3(26, 26, 60)), 4)
  const paint = texture(wallpaper, positionGeometry.xy.div(TILE.wall)).rgb
  const plaster = color(WALL_BREAK.plaster).mul(grain.mul(0.5).add(0.85))
  const timber = color(WALL_BREAK.timber).mul(mx_fractal_noise_float(positionGeometry.mul(vec3(70, 9, 70)), 3).mul(0.7).add(0.8))
  rubble.colorNode = mix(mix(mix(paint, plaster, step(0.5, shade)), timber, step(1.5, shade)), color(WALL_BREAK.black), step(2.5, shade))
  const wreck = new Mesh(debris, rubble)
  object.add(wreck)

  // 割れる前の壁に走る、ひび。奥の光が漏れる
  const [crackAt, crackSide, crackReach]: number[][] = [[], [], []]
  for (const cell of cells) {
    for (const [i, a] of cell.entries()) {
      const b = cell[(i + 1) % cell.length]
      // 隣の破片と共有する辺なので、片側だけ描く
      const interior = Math.abs(a[0] - b[0]) > 1e-6 && Math.abs(a[1] - b[1]) > 1e-6
      if (!interior || a[0] > b[0]) continue
      const reach = Math.hypot((a[0] + b[0]) / 2 - impact[0], (a[1] + b[1]) / 2 - impact[1])
      if (random() < reach * 0.3) continue
      const length = Math.hypot(b[0] - a[0], b[1] - a[1])
      const half = Math.max(0.014 - reach * 0.006, 0.003) * between(0.5, 1.2)
      const [nx, ny] = [(-(b[1] - a[1]) / length) * half, ((b[0] - a[0]) / length) * half]
      const quad = [[a, 1], [a, -1], [b, -1], [a, 1], [b, -1], [b, 1]] as const
      for (const [[x, y], side] of quad) {
        crackAt.push(x + nx * side, y + ny * side, front + 0.004)
        crackSide.push(side)
        crackReach.push(Math.hypot(x - impact[0], y - impact[1]))
      }
    }
  }
  const cracks = new BufferGeometry()
  cracks.setAttribute('position', new Float32BufferAttribute(crackAt, 3))
  cracks.setAttribute('side', new Float32BufferAttribute(crackSide, 1))
  cracks.setAttribute('reach', new Float32BufferAttribute(crackReach, 1))
  const [spread, leak] = [uniform(0), uniform(0)]
  const fissure = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const reach = attribute<'float'>('reach', 'float')
  const ragged = mx_fractal_noise_float(positionGeometry.mul(38), 3).mul(0.6)
  const across = attribute<'float'>('side', 'float').add(ragged).abs()
  const opened = smoothstep(0, 0.35, spread.mul(2.3).sub(reach))
  fissure.opacityNode = smoothstep(0.95, 0.6, across).mul(opened)
  fissure.colorNode = mix(color(0x0a0908), color(WALL_BREAK.light).mul(2.6), smoothstep(0.55, 0.1, across).mul(leak).mul(smoothstep(1.7, 0.2, reach)))
  const fissures = new Mesh(cracks, fissure)
  object.add(fissures)

  // 前照灯に照らされて膨らむ粉塵
  const [thick, bright] = [uniform(0), uniform(0)]
  const plume = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const puff = mx_fractal_noise_float(vec3(positionWorld.xy.mul(2.6), positionWorld.z.add(timeNode.mul(1.6))), 5)
  const round = uv().sub(0.5).length().mul(2)
  plume.opacityNode = smoothstep(1, 0.1, round.add(puff.mul(0.9))).mul(thick)
  plume.colorNode = color(WALL_BREAK.dust).mul(puff.mul(0.55).add(0.5)).mul(bright)
  const flare = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending })
  flare.colorNode = color(WALL_BREAK.light).mul(round.oneMinus().max(0).pow(2.2)).mul(bright)
  const puffs = Array.from({ length: 12 }, (_, i) => {
    const angle = (i / 12) * Math.PI * 2 + between(-0.2, 0.2)
    const mesh = addMesh(object, new PlaneGeometry(1.5, 1.5), plume)
    return { mesh, x: impact[0] + Math.cos(angle) * between(0.7, 1.35), y: impact[1] + Math.sin(angle) * between(0.5, 1), speed: between(0.8, 3.4), size: between(0.6, 1.1) }
  })
  const burst = addMesh(object, new PlaneGeometry(4, 4), flare)

  for (const part of [wreck, fissures, burst, ...puffs.map(({ mesh }) => mesh)]) {
    // 破片は GPU で動くため、元の形による描画の省略をしない
    part.frustumCulled = false
    part.castShadow = false
    part.receiveShadow = false
    part.raycast = () => {}
  }
  return {
    object,
    update(crackLevel, light, seconds) {
      const broken = seconds !== null
      wreck.visible = broken
      fissures.visible = !broken && crackLevel > 0
      spread.value = crackLevel
      leak.value = light
      const t = seconds ?? 0
      elapsed.value = t
      thick.value = 0.62 * smooth(0, 0.12, t)
      bright.value = 0.55 * smooth(0, 0.06, t)
      for (const { mesh, x, y, speed: pace, size } of puffs) {
        mesh.visible = broken
        mesh.position.set(x * (1 + t * 0.5), y * (1 + t * 0.3), front + 0.1 + pace * t)
        mesh.scale.setScalar(size * (0.35 + 1.6 * clamp01(t / 0.5)))
      }
      burst.visible = broken
      burst.position.set(impact[0], impact[1] - 0.3, front + 0.15 + t * 3)
    },
  }
}
