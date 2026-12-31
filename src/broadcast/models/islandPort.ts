import {
  AdditiveBlending,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  Object3D,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  type Texture,
} from 'three/webgpu'
import { color, cos, float, mix, mx_noise_float, positionLocal, positionWorld, sin, smoothstep, time as timeNode, transformNormalToView, uniform, uv, vec3 } from 'three/tsl'
import { projectUv, roundedBox, sheet } from '../../scene/shapes.ts'
import { addMesh, glow, loft, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom, type Ctx } from '../textures.ts'
import { createFoldingTable } from './trainingDummy.ts'
import { brush } from './props.ts'
import { createHouse } from './street.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 離島の港の寸法（m）。海は x > coast.x かつ z < coast.z にある */
export const PORT = {
  coast: { x: -3.4, z: -4.2 },
  sea: -1.5,
  /** 窓の外に見える家の、正面の中央の足元と向き */
  house: { at: [-8.2, 0, -8.6], turn: -Math.PI / 2 + 0.42 },
  /** 測候所の部屋。左右・手前・奥（窓のある壁）と高さ */
  office: { left: -11.6, right: -4.6, front: 11.6, back: 6.4, height: 2.7 },
  /** 測候所の窓の左右・下・上 */
  pane: [-10.15, -7.2, 0.95, 2.35],
} as const

/** 波の向き（X・Z）・波長（m）・高さ（m）・速さ */
const WAVES = [
  [0.42, 0.9, 15, 0.5, 5],
  [-0.2, 0.98, 8.6, 0.27, 3.9],
  [0.72, 0.69, 5.3, 0.15, 3],
  [-0.62, 0.78, 3.1, 0.075, 2.4],
] as const

/** 荒れた海。白波が立ち、岸へ寄せてくる。 */
export function createStormSea(): Mesh {
  const { coast, sea } = PORT
  const [wide, deep] = [150, 150]
  const geometry = new PlaneGeometry(wide, deep, 130, 130).rotateX(-Math.PI / 2)
  const material = new MeshStandardNodeMaterial({ roughness: 0.34 })
  const at = positionLocal.xz
  // 0 を足して、計算の途中の型に揃える
  let [height, slopeX, slopeZ] = [float(0).add(0), float(0).add(0), float(0).add(0)]
  for (const [dx, dz, length, amp, speed] of WAVES) {
    const k = (Math.PI * 2) / length
    const phase = at.x.mul(dx * k).add(at.y.mul(dz * k)).sub(timeNode.mul(speed * k))
    height = height.add(sin(phase).mul(amp))
    const slope = cos(phase).mul(amp * k)
    slopeX = slopeX.add(slope.mul(dx))
    slopeZ = slopeZ.add(slope.mul(dz))
  }
  material.positionNode = positionLocal.add(vec3(0, height, 0))
  const [rise, sx, sz] = [height.toVarying(), slopeX.toVarying(), slopeZ.toVarying()]
  const ripple = mx_noise_float(vec3(positionWorld.xz.mul(1.6), timeNode.mul(1.1)))
  material.normalNode = transformNormalToView(vec3(sx.negate().add(ripple.mul(0.16)), 1, sz.negate().add(ripple.mul(0.12))).normalize())
  // 波頭が崩れて、風下へ白く流れる
  const streaks = mx_noise_float(vec3(positionWorld.x.mul(0.5).add(timeNode.mul(1.4)), positionWorld.z.mul(2.1), timeNode.mul(0.3))).mul(0.5).add(0.5)
  const foam = smoothstep(0.3, 0.85, rise.add(streaks.mul(0.55)).add(ripple.mul(0.16)).sub(0.12)).mul(smoothstep(0.3, 0.75, streaks))
  material.colorNode = mix(mix(color(0x1c2a2c), color(0x3c504c), smoothstep(-0.6, 0.8, rise)), color(0x9ca6a6), foam)
  material.roughnessNode = mix(float(0.32), float(0.9), foam)
  const mesh = addMesh(new Group(), geometry, material, [coast.x + wide / 2, sea, coast.z - deep / 2])
  mesh.castShadow = false
  mesh.frustumCulled = false
  return markDynamic(mesh)
}

/** 防波堤にぶつかって、間を置いて噴き上がるしぶき。風で左へ流される。 */
export function createSeaSpray(): { object: InstancedMesh; update(time: number): void } {
  const count = 150
  const random = createRandom(961)
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const [from, soft] = [uv().sub(0.5), uv().sub(0.5).length().mul(2).oneMinus().max(0)]
  material.colorNode = color(0xa4aeb2)
  material.opacityNode = soft.pow(1.5).mul(mx_noise_float(vec3(from.mul(7), timeNode.mul(0.7))).mul(0.5).add(0.5)).mul(0.62)
  const object = markDynamic(new InstancedMesh(new PlaneGeometry(1, 1), material, count))
  object.frustumCulled = false
  object.raycast = () => {}
  const seeds = Array.from({ length: count }, (_, i) => ({ burst: i % 5, x: random(), up: 3.2 + random() * 4.6, back: random() * 1.2, size: 0.35 + random() * 1.1, drift: 1.6 + random() * 2.4, wait: random() * 0.35 }))
  const pose = new Object3D()
  return {
    object,
    update(time) {
      seeds.forEach(({ burst, x, up, back, size, drift, wait }, i) => {
        const cycle = time / 5.5 + burst * 0.2
        const t = (cycle % 1) * 5.5 - wait
        const spot = createRandom(Math.floor(cycle) * 7 + burst)()
        const live = t > 0 && t < 1.9
        pose.position.set(PORT.coast.x + 1.5 + spot * 13 + (x - 0.5) * 4.2 - drift * t, PORT.sea + 1.2 + up * t - 3.6 * t * t, PORT.coast.z - 0.4 - back)
        pose.scale.setScalar(live ? size * (0.6 + t * 1.1) * smooth(1.9, 1.1, t) : 0)
        pose.rotation.z = i
        pose.updateMatrix()
        object.setMatrixAt(i, pose.matrix)
      })
      object.instanceMatrix.needsUpdate = true
    },
  }
}

/** 風に飛ばされる木の葉と小枝。右から左へ横切る。 */
export function createFlyingLeaves(count: number): { object: InstancedMesh; update(time: number): void } {
  const random = createRandom(962)
  const material = new MeshStandardNodeMaterial({ color: 0x4a5432, roughness: 0.9, side: DoubleSide })
  const object = markDynamic(new InstancedMesh(new PlaneGeometry(0.11, 0.05), material, count))
  object.frustumCulled = false
  object.raycast = () => {}
  const seeds = Array.from({ length: count }, () => ({ y: 0.3 + random() * 4.6, z: -7 + random() * 11, speed: 9 + random() * 8, phase: random() * 30, spin: 5 + random() * 9 }))
  const pose = new Object3D()
  return {
    object,
    update(time) {
      seeds.forEach(({ y, z, speed, phase, spin }, i) => {
        const x = 12 - ((time * speed + phase * 3) % 34)
        pose.position.set(x, y + 0.35 * Math.sin(time * 2.3 + phase), z)
        pose.rotation.set(time * spin, phase, time * spin * 0.7)
        pose.updateMatrix()
        object.setMatrixAt(i, pose.matrix)
      })
      object.instanceMatrix.needsUpdate = true
    },
  }
}

export interface Palm {
  object: Group
  update(time: number): void
}

/** 風に煽られる、南の島の椰子。葉は風下（-X）へなびく。 */
export function createPalm(library: SurfaceLibrary, seed: number, height: number): Palm {
  const object = new Group()
  const random = createRandom(seed)
  const lean = 0.22 * height
  const trunk = [0, 0.25, 0.5, 0.75, 1].map((t) => ({ center: [-lean * t * t, height * t, 0] as Vec3, rx: 0.17 - 0.07 * t, rz: 0.17 - 0.07 * t }))
  addMesh(object, loft(trunk, 0.5, 0.008, 14), library.material('bark', 0x8c8070))
  const [position, index]: [number[], number[]] = [[], []]
  const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3): void => {
    const base = position.length / 3
    position.push(...a, ...b, ...c, ...d)
    index.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2 + random() * 0.4
    const [reach, rise] = [1.9 + random() * 0.7, 0.35 + random() * 0.6]
    // 葉の軸。風に押されて、どの葉も風下へ曲がる
    const spine = (t: number): Vec3 => {
      const blown = t * t * 1.5
      return [Math.cos(a) * reach * t * 0.75 - blown, rise * t * 2 * (1 - t * 0.9) - t * t * 0.55, Math.sin(a) * reach * t * 0.75]
    }
    const steps = 20
    for (let k = 1; k < steps; k++) {
      const [p, q] = [spine(k / steps), spine((k + 0.7) / steps)]
      const long = 0.62 * Math.sin(Math.PI * Math.min(0.12 + (k / steps) * 0.95, 1)) + 0.08
      for (const s of [-1, 1]) {
        const [dx, dz] = [-Math.sin(a) * s * long * 0.6 - long * 0.55, Math.cos(a) * s * long * 0.6]
        quad(p, q, [q[0] + dx, q[1] - long * (0.35 + random() * 0.25), q[2] + dz], [p[0] + dx * 0.96, p[1] - long * 0.42, p[2] + dz * 0.96])
      }
    }
  }
  const leaf = new BufferGeometry()
  leaf.setAttribute('position', new Float32BufferAttribute(position, 3))
  leaf.setIndex(index)
  leaf.computeVertexNormals()
  const crown = markDynamic(new Group())
  addMesh(crown, leaf, new MeshStandardNodeMaterial({ color: 0x4c5c34, roughness: 0.75, side: DoubleSide }))
  crown.position.set(-lean, height - 0.05, 0)
  object.add(crown)
  const phase = seed * 1.7
  return {
    object,
    update(time) {
      const gust = 0.5 + 0.5 * Math.sin(time * 0.9 + phase) * Math.sin(time * 0.37 + 1)
      crown.rotation.set(0.05 * Math.sin(time * 9 + phase), 0.07 * Math.sin(time * 6.1 + phase), 0.1 + 0.16 * gust + 0.05 * Math.sin(time * 11.3 + phase))
    },
  }
}

/** ANM-92: 空に浮いている家。2階の窓の1つだけに明かりが残り、人が立っている。原点は家の中心。 */
export function createFlyingHouse(library: SurfaceLibrary): Group {
  const object = new Group()
  const [width, depth] = [6.4, 6]
  const house = createHouse(library, { width, depth, wall: 0x9c978a, seed: 965, litWindows: 1 })
  // 引きちぎれた土台と、垂れ下がる管
  const rough = library.material('soil', 0x6c5c48)
  const under = sheet(18, 14, [6, 6], 2, (u, v) => {
    const [x, z] = [u - 0.5, v - 0.5]
    const bulge = Math.max(0, 1 - (2 * x) ** 4) * Math.max(0, 1 - (2 * z) ** 4)
    return [x * depth, -(0.15 + 0.9 * bulge * (0.65 + 0.35 * Math.sin(u * 17 + v * 9) * Math.cos(v * 14))), z * width]
  })
  addMesh(house, under, rough, [-depth / 2, 0, 0])
  const shadowed = new MeshBasicNodeMaterial({ color: 0x140c06, side: DoubleSide })
  const figure = new Shape()
  // 肩から上と、窓に付けた片手
  figure.moveTo(-0.27, -0.55)
  figure.quadraticCurveTo(-0.27, 0.02, -0.08, 0.05)
  figure.absarc(0, 0.2, 0.125, -2.3, -0.84, true)
  figure.quadraticCurveTo(0.2, 0.03, 0.25, -0.1)
  figure.lineTo(0.31, 0.2)
  figure.lineTo(0.4, 0.2)
  figure.lineTo(0.36, -0.55)
  addMesh(house, new ShapeGeometry(figure, 10), shadowed, [0.045, 4.42, -width * 0.27 + 0.32], [0, Math.PI / 2, 0]).castShadow = false
  house.position.set(depth / 2, -3.4, 0)
  object.add(house)
  mergeStatic(object)
  object.traverse((part) => {
    part.castShadow = false
    part.frustumCulled = false
  })
  return markDynamic(object)
}

/** 進路図の大きさ（m）と、絵の画素数 */
const SCREEN = { size: [1.52, 1], pixels: [1216, 800] } as const
/** 島と、正しい進路（px）。東の海へ抜ける */
const COURSE = [[430, 560], [610, 520], [812, 470], [1030, 400]] as const
/** ANM-94 の進路。同じ線が少しずつ向きを変え、灯ノ原市の上で止まる */
const BENT = [[430, 560], [500, 456], [414, 344], [282, 262]] as const
/** 予報の円の半径（px）と、添える時刻 */
const RINGS = [[50, '朝'], [68, '昼'], [86, '夜']] as const

function drawDashed(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.setLineDash([14, 10])
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])
}

function createChartPicture(): Texture {
  return createPicture(...SCREEN.pixels, 966, (ctx, w, h) => {
    ctx.fillStyle = '#16324c'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = 'rgba(150, 180, 200, 0.16)'
    ctx.lineWidth = 2
    for (let x = 80; x < w; x += 152) ctx.strokeRect(x, -4, 0.1, h + 8)
    for (let y = 150; y < h; y += 152) ctx.strokeRect(-4, y, w + 8, 0.1)
    // 本土の海岸線
    ctx.fillStyle = '#5c6c4c'
    ctx.strokeStyle = '#8c9a78'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(-10, 90)
    ctx.lineTo(720, 90)
    for (let i = 0; i <= 40; i++) {
      const t = i / 40
      ctx.lineTo(720 - 730 * t + 16 * Math.sin(t * 31), 132 + 260 * t ** 0.8 + 24 * Math.sin(t * 19) + 9 * Math.sin(t * 57))
    }
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(430, 560, 30, 19, -0.4, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#c4c8c0'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.font = `700 36px ${JP_FONT}`
    ctx.fillText('潮見島', 350, 612)
    ctx.fillText('灯ノ原市', 180, 206)
    ctx.fillRect(274, 244, 16, 16)
    // いまの位置
    ctx.strokeStyle = '#a84838'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.arc(430, 560, 52, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#0e2034'
    ctx.fillRect(0, 0, w, 90)
    ctx.fillStyle = '#c8ccc8'
    ctx.font = `900 50px ${JP_FONT}`
    ctx.fillText('台風27号　進路図', w / 2, 47)
  })
}

/** 予報の円と、時刻。絵の 256px が、進路図の 256px に当たる */
const createRingPicture = (r: number, label: string): Texture =>
  createPicture(256, 256, 967, (ctx) => {
    ctx.clearRect(0, 0, 256, 256)
    ctx.strokeStyle = '#c8ccc4'
    ctx.lineWidth = 5
    drawDashed(ctx, 128, 104, r)
    ctx.fillStyle = '#c8ccc4'
    ctx.beginPath()
    ctx.arc(128, 104, 9, 0, Math.PI * 2)
    ctx.fill()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `700 34px ${JP_FONT}`
    ctx.fillText(label, 128, 104 + Math.min(r + 30, 128))
  })

export interface ForecastScreen {
  /** 原点は足元。画面の中心の高さは SCREEN_HEIGHT */
  object: Group
  /** ANM-94 の指摘の範囲 */
  target: Group
  /** 屋外の案内板として、柱と屋根を付けるか */
  setPosts(standing: boolean): void
  /** 進路の曲がり具合。0 なら正しく東へ抜け、1 で灯ノ原市に止まる */
  setBend(level: number): void
}

export const SCREEN_HEIGHT = 1.62

/** 台風の進路図。町の案内板と、測候所の壁とで使う。 */
export function createForecastScreen(library: SurfaceLibrary): ForecastScreen {
  const object = new Group()
  const [w, h] = SCREEN.size
  const shell = library.material('paintedMetal', 0x3c444a, 0.3)
  const frame = new Group()
  addMesh(frame, roundedBox([w + 0.1, h + 0.1, 0.09], 0.012, 1), shell, [0, SCREEN_HEIGHT, -0.05])
  const picture = glow(0xffffff, 0.8, createChartPicture())
  picture.roughness = 0.8
  addMesh(frame, new PlaneGeometry(w, h), picture, [0, SCREEN_HEIGHT, 0.001]).castShadow = false
  const posts = new Group()
  for (const s of [-1, 1]) addMesh(posts, new CylinderGeometry(0.04, 0.045, SCREEN_HEIGHT + h / 2 + 0.2, 14), shell, [s * (w / 2 + 0.09), (SCREEN_HEIGHT + h / 2 + 0.2) / 2, -0.05])
  addMesh(posts, roundedBox([w + 0.36, 0.05, 0.36], 0.012, 1), shell, [0, SCREEN_HEIGHT + h / 2 + 0.2, 0.04], [0.1, 0, 0])
  addMesh(posts, roundedBox([w + 0.1, 0.16, 0.05], 0.01, 1), shell, [0, SCREEN_HEIGHT - h / 2 - 0.2, -0.05])
  const name = createPicture(640, 64, 969, (ctx, pw, ph) => {
    ctx.fillStyle = '#2a3238'
    ctx.fillRect(0, 0, pw, ph)
    ctx.fillStyle = '#b8beba'
    ctx.font = `800 38px ${JP_FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('潮見島　災害対策本部', pw / 2, ph / 2 + 2)
  })
  addMesh(posts, new PlaneGeometry(1.3, 0.13), new MeshStandardNodeMaterial({ map: name, roughness: 0.7 }), [0, SCREEN_HEIGHT - h / 2 - 0.2, -0.023])
  for (const part of [frame, posts]) mergeStatic(part)
  markDynamic(posts)
  object.add(frame, posts)
  const at = ([x, y]: readonly [number, number], z: number): Vec3 => [(x / SCREEN.pixels[0] - 0.5) * w, SCREEN_HEIGHT + (0.5 - y / SCREEN.pixels[1]) * h, z]
  const overlay = (map: Texture): MeshBasicNodeMaterial => new MeshBasicNodeMaterial({ map, transparent: true, depthWrite: false })
  const layer = (mesh: Mesh, order: number): Mesh => {
    mesh.castShadow = false
    mesh.renderOrder = order
    mesh.frustumCulled = false
    return markDynamic(mesh)
  }
  // 正しい進路も曲がった進路も、同じ線と円で描く。形の違いからは見分けられない
  const pale = new MeshBasicNodeMaterial({ color: 0xc8ccc4 })
  const links = RINGS.map(() => layer(addMesh(object, new PlaneGeometry(1, 0.0075).translate(0.5, 0, 0), pale), 1))
  const rings = RINGS.map(([r, label]) => layer(addMesh(object, new PlaneGeometry((256 / SCREEN.pixels[0]) * w, (256 / SCREEN.pixels[1]) * h), overlay(createRingPicture(r, label))), 2))
  // 指摘の範囲は、進路の描かれた所
  const target = new Group()
  for (const point of [[200, 170], [1120, 640]] as const) {
    const corner = new Mesh(new PlaneGeometry(0.001, 0.001))
    corner.position.set(...at(point, 0.01))
    corner.visible = false
    target.add(markDynamic(corner))
  }
  object.add(target)
  markDynamic(object)
  return {
    object,
    target,
    setPosts(standing) {
      posts.visible = standing
    },
    setBend(level) {
      const t = smooth(0, 1, level)
      const nodes = COURSE.map(([x, y], i) => at([x + (BENT[i][0] - x) * t, y + (BENT[i][1] - y) * t], 0.006))
      for (const [i, link] of links.entries()) {
        const [[x0, y0, z0], [x1, y1]] = [nodes[i], nodes[i + 1]]
        link.position.set(x0, y0, z0)
        link.rotation.z = Math.atan2(y1 - y0, x1 - x0)
        link.scale.x = Math.hypot(x1 - x0, y1 - y0)
        // 円の中心は、絵の中央より 24px 上にある
        rings[i].position.set(x1, y1 - (24 / SCREEN.pixels[1]) * h, z0 + 0.001 + i * 0.0005)
      }
    },
  }
}

/** 測候所の部屋。窓の外に、港と家が見える。 */
export function createWeatherOffice(library: SurfaceLibrary): Group {
  const office = new Group()
  const { left, right, front, back, height } = PORT.office
  const [pl, pr, low, high] = PORT.pane
  const wall = library.material('interior', 0x9c9a8c)
  const [w, d, x, z] = [right - left, front - back, (left + right) / 2, (front + back) / 2]
  addMesh(office, worldBox(w, 0.08, d, 1.6), library.material('carpet', 0x5c6064), [x, 0.02, z])
  addMesh(office, worldBox(w, 0.08, d, 2.4), wall, [x, height, z])
  for (const side of [left, right]) addMesh(office, worldBox(0.1, height, d, 2.4), wall, [side, height / 2, z])
  addMesh(office, worldBox(w, height, 0.1, 2.4), wall, [x, height / 2, front])
  // 窓のある壁
  addMesh(office, projectUv(worldBox(pl - left, height, 0.12).translate((pl + left) / 2, height / 2, back), 2.4), wall)
  addMesh(office, projectUv(worldBox(right - pr, height, 0.12).translate((pr + right) / 2, height / 2, back), 2.4), wall)
  addMesh(office, projectUv(worldBox(pr - pl, low, 0.12).translate((pl + pr) / 2, low / 2, back), 2.4), wall)
  addMesh(office, projectUv(worldBox(pr - pl, height - high, 0.12).translate((pl + pr) / 2, (height + high) / 2, back), 2.4), wall)
  const sash = library.material('paintedMetal', 0x8c9294, 0.5)
  for (const y of [low, high]) addMesh(office, worldBox(pr - pl + 0.06, 0.05, 0.16), sash, [(pl + pr) / 2, y, back])
  for (const at of [pl, (pl + pr) / 2, pr]) addMesh(office, worldBox(0.05, high - low, 0.1), sash, [at, (low + high) / 2, back])
  // 養生のテープ
  const tape = brush(0.8)
  for (const s of [0, 1]) {
    const [cx, half] = [pl + ((pr - pl) * (s * 2 + 1)) / 4, (pr - pl) / 4]
    for (const k of [-1, 1]) tape(office, worldBox(Math.hypot(half * 2, high - low), 0.045, 0.004), 0xa8a48c, [cx, (low + high) / 2, back + 0.02], [0, 0, k * Math.atan2(high - low, half * 2)])
  }
  const glass = new MeshStandardNodeMaterial({ color: 0x6c7c84, roughness: 0.12, transparent: true, opacity: 0.13, depthWrite: false })
  const pane = addMesh(office, new PlaneGeometry(pr - pl, high - low), glass, [(pl + pr) / 2, (low + high) / 2, back + 0.01])
  pane.castShadow = false
  // 窓際の机と、観測の道具
  const table = createFoldingTable(library, [2.3, 0.72, 0.6])
  table.position.set(-8.9, 0.06, back + 0.62)
  office.add(table)
  const [resin, steel] = [brush(0.45), brush(0.35, 0.5)]
  resin(office, roundedBox([0.34, 0.16, 0.2], 0.012), 0x2c3034, [-9.6, 0.86, back + 0.55])
  steel(office, new CylinderGeometry(0.0022, 0.0022, 0.5, 6), 0x9a9ea0, [-9.74, 1.16, back + 0.52], [0, 0, 0.2])
  addMesh(office, new PlaneGeometry(0.1, 0.04), glow(0xe0a040, 0.7), [-9.54, 0.88, back + 0.652]).castShadow = false
  for (let i = 0; i < 3; i++) resin(office, roundedBox([0.21, 0.004, 0.297], 0.001), 0x9c9a90, [-8.75 + i * 0.12, 0.785 + i * 0.003, back + 0.62], [0, 0.3 - i * 0.25, 0])
  resin(office, new CylinderGeometry(0.04, 0.036, 0.09, 24), 0x7c5040, [-8.2, 0.83, back + 0.6])
  // 壁の丸い気圧計
  steel(office, new CylinderGeometry(0.13, 0.13, 0.04, 40).rotateX(Math.PI / 2), 0x8a7444, [-10.75, 1.75, back + 0.08])
  resin(office, new CylinderGeometry(0.112, 0.112, 0.01, 40).rotateX(Math.PI / 2), 0xaaa898, [-10.75, 1.75, back + 0.102])
  resin(office, roundedBox([0.007, 0.09, 0.003], 0.001), 0x1c1c1c, [-10.73, 1.79, back + 0.109], [0, 0, -0.6])
  return office
}

/** 港の岸壁と、海沿いの低い塀・係留の杭・係留の綱。 */
export function createQuay(library: SurfaceLibrary): Group {
  const quay = new Group()
  const { coast, sea } = PORT
  const concrete = library.material('concrete', 0x84868a)
  const ground = library.material('asphalt', 0x7c8086).clone()
  ground.roughness = 0.4
  // 陸は L 字。家と測候所のある西側と、手前の岸壁
  addMesh(quay, worldBox(90, 0.4, 70, 2.4), ground, [coast.x - 45, -0.2, -20]).castShadow = false
  addMesh(quay, worldBox(80, 0.4, 24, 2.4), ground, [coast.x + 40, -0.2, coast.z + 12]).castShadow = false
  addMesh(quay, worldBox(80, 3, 0.5, 2.4), concrete, [coast.x + 40, sea, coast.z + 0.2])
  addMesh(quay, worldBox(0.5, 3, 60, 2.4), concrete, [coast.x - 0.2, sea, coast.z - 30])
  addMesh(quay, worldBox(80, 0.75, 0.42, 1.8), concrete, [coast.x + 40, 0.37, coast.z + 0.45])
  addMesh(quay, worldBox(0.42, 0.75, 60, 1.8), concrete, [coast.x - 0.4, 0.37, coast.z - 30])
  const paint = brush(0.7)
  for (let i = 0; i < 5; i++) {
    const x = coast.x + 2.2 + i * 3.6
    paint(quay, new CylinderGeometry(0.15, 0.19, 0.42, 22), 0xa87a24, [x, 0.21, coast.z + 1.5])
    paint(quay, new SphereGeometry(0.19, 22, 12).scale(1, 0.5, 1), 0xa87a24, [x, 0.43, coast.z + 1.5])
  }
  return quay
}

/** 岬の灯台。灯が回るたびに、遠くで光る。 */
export function createLighthouse(library: SurfaceLibrary): { object: Group; update(time: number): void } {
  const object = new Group()
  addMesh(object, new SphereGeometry(6, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.5, 0.34, 1), library.material('granite', 0x5c5c58), [0, -1.9, 0])
  addMesh(object, new CylinderGeometry(1.1, 1.6, 9, 28), library.material('plaster', 0xa4a8a8), [0, 4.5, 0])
  addMesh(object, new CylinderGeometry(1.5, 1.5, 0.25, 28), library.material('concrete', 0x8c9092), [0, 9.1, 0])
  addMesh(object, new CylinderGeometry(0.75, 0.75, 1.3, 20), glow(0xffe6b0, 1.6), [0, 9.9, 0]).castShadow = false
  addMesh(object, new SphereGeometry(0.95, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), library.material('paintedMetal', 0x7c2c24, 0.3), [0, 10.5, 0])
  const flare = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false })
  const level = uniform(0)
  flare.colorNode = color(0xffe2b0).mul(uv().sub(0.5).length().mul(2).oneMinus().max(0).pow(3)).mul(level)
  const halo = markDynamic(addMesh(object, new PlaneGeometry(7, 7), flare, [0, 9.9, 1.2]))
  halo.castShadow = false
  return {
    object,
    update(time) {
      level.value = 0.08 + 0.5 * Math.max(0, Math.sin(time * 1.1)) ** 8
    },
  }
}

