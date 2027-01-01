import { BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry } from 'three/webgpu'
import { attribute, mix, smoothstep, vec3 } from 'three/tsl'
import { shatterPane } from '../../scene/glassPattern.ts'
import { pipe, roundedBox, sheet } from '../../scene/shapes.ts'
import { addMesh, glow, markDynamic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { createLettering } from './goods.ts'
import { type Brush, brush } from './props.ts'

/** 店の寸法（m）。窓ガラスは z=0 にあり、店内は z が負の側 */
export const STORE = {
  width: 9,
  depth: 7.4,
  /** 窓の上の端 */
  glass: 2.5,
  /** 車が突き破った、入り口の範囲 */
  gap: [-0.62, 1.86],
  /** 割れて抜けた窓の範囲（左・下・右・上）と、物の当たった所 */
  pane: [-2.56, 0.16, -0.76, 2.42],
  hit: [-1.5, 1.42, 0.045],
} as const

const PACKS = [0xa03a2c, 0xb48a2c, 0x3c6a54, 0x34587e, 0xa8a498, 0x8a4a68, 0xb0622c, 0x5c7c3a, 0x4a3c34]

/** 袋菓子・箱・容器を1つ置く。原点は底。 */
function addItem(parent: Group, matte: Brush, gloss: Brush, at: Vec3, rotation: Vec3, random: () => number): void {
  const [kind, tone] = [random(), PACKS[Math.floor(random() * PACKS.length)]]
  if (kind < 0.4) {
    // 袋。まん中がふくらみ、上下の口が平たい
    const [w, h] = [0.085 + random() * 0.03, 0.2 + random() * 0.05]
    gloss(parent, sheet(6, 8, [1, 1], 1, (u, v) => {
      const a = u * Math.PI * 2
      const fat = 0.035 * Math.sin(Math.PI * v) ** 0.55
      return [Math.cos(a) * w, v * h, Math.sin(a) * fat + 0.002 * Math.sign(Math.sin(a))]
    }), (_x, y) => new Color(y > h * 0.36 && y < h * 0.66 ? 0xb4ae9c : tone), at, rotation)
  } else if (kind < 0.72) matte(parent, roundedBox([0.1 + random() * 0.06, 0.13 + random() * 0.08, 0.045], 0.004).translate(0, 0.085, 0), tone, at, rotation)
  else {
    const [r, h] = [0.033 + random() * 0.012, 0.13 + random() * 0.09]
    gloss(parent, new CylinderGeometry(r, r * 0.96, h, 14).translate(0, h / 2, 0), (_x, y) => new Color(y > h * 0.86 ? 0x8c9092 : tone), at, rotation)
  }
}

/** 商品の並んだ両面の棚。原点は床の中央で、長さは Z 方向。 */
function createGondola(matte: Brush, gloss: Brush, long: number, random: () => number, filled: number): Group {
  const unit = new Group()
  const metal = 0x9a9c98
  gloss(unit, roundedBox([0.05, 1.42, long], 0.006), metal, [0, 0.71, 0])
  gloss(unit, roundedBox([0.74, 0.14, long], 0.01), 0x5a5e60, [0, 0.07, 0])
  for (let row = 0; row < 4; row++) {
    const y = 0.16 + row * 0.33
    const deep = 0.35 - row * 0.03
    for (const s of [-1, 1]) {
      gloss(unit, roundedBox([deep, 0.02, long], 0.004), metal, [s * (deep / 2 + 0.02), y, 0])
      matte(unit, worldBox(0.006, 0.035, long), 0xb09a34, [s * (deep + 0.025), y, 0])
      for (let z = -long / 2 + 0.08; z < long / 2 - 0.05; z += 0.125) {
        if (random() < filled) addItem(unit, matte, gloss, [s * (deep - 0.06), y + 0.012, z], [0, (s * Math.PI) / 2 + (random() - 0.5) * 0.2, 0], random)
      }
    }
  }
  return unit
}

/** コンビニ。車が窓ガラスを割って入った姿か、intact なら、いつもの姿（帰り道の始まり）。正面は +Z、原点は間口の中央の地面。 */
export function createConvenienceStore(library: SurfaceLibrary, intact = false): Group {
  const store = new Group()
  const [matte, gloss, steel] = [brush(0.82), brush(0.42), brush(0.34, 0.6)]
  const random = createRandom(801)
  const { width: w, depth: d, glass: top, gap, pane } = STORE
  const wall = library.material('plaster', 0xa8a69c)
  const inner = library.material('interior', 0xaaa89e)

  // 箱になった建物。床は明るいタイル、天井には蛍光灯が並ぶ
  addMesh(store, worldBox(w, 0.06, d, 0.9), library.material('interior', 0x9c9a92, 0.1), [0, -0.01, -d / 2])
  addMesh(store, worldBox(w, 0.08, d, 2.4), inner, [0, 2.78, -d / 2]).castShadow = false
  addMesh(store, worldBox(w, 2.8, 0.12, 2.4), inner, [0, 1.4, -d])
  for (const s of [-1, 1]) addMesh(store, worldBox(0.16, 3.6, d, 2.4), wall, [s * (w / 2 + 0.06), 1.8, -d / 2])
  addMesh(store, worldBox(w + 0.28, 0.12, d + 0.5, 2.4), library.material('concrete', 0x8e8c86, 0.1), [0, 3.64, -d / 2 + 0.1])
  for (const x of [-3, 0, 3]) for (const z of [-1.4, -3.4, -5.4]) addMesh(store, new PlaneGeometry(1.5, 0.3).rotateX(Math.PI / 2), glow(0xeef4ff, 1.5), [x, 2.735, z]).castShadow = false

  // 看板の帯
  matte(store, roundedBox([w + 0.3, 0.94, 0.34], 0.02), 0x8a8e8e, [0, 3.12, 0.12])
  addMesh(store, new PlaneGeometry(w + 0.2, 0.8), glow(0xffffff, 0.6, createPicture(2048, 178, 802, (ctx, pw, ph) => {
    ctx.fillStyle = '#b4b2a4'
    ctx.fillRect(0, 0, pw, ph)
    ctx.fillStyle = '#1c5a5c'
    ctx.fillRect(0, ph * 0.72, pw, ph * 0.16)
    ctx.fillStyle = '#b8862a'
    ctx.fillRect(0, ph * 0.9, pw, ph * 0.1)
    ctx.fillStyle = '#1c5a5c'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '900 104px "Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
    ctx.fillText('ともしびストア', pw * 0.5, ph * 0.38)
  })), [0, 3.12, 0.292]).castShadow = false

  // 窓の枠と、残ったガラス。入り口の所だけ、枠ごと押し曲げられている
  const frame = 0x4a4e50
  const posts = [-w / 2 + 0.04, pane[0] - 0.04, pane[2] + 0.04, gap[1], 3.2, w / 2 - 0.04]
  for (const x of posts) steel(store, roundedBox([0.08, top, 0.1], 0.008), frame, [x, top / 2, 0])
  steel(store, roundedBox([w, 0.16, 0.12], 0.01), frame, [0, top + 0.06, 0])
  for (const [a, b] of [[posts[0], posts[2]], [posts[3], posts[5]]]) steel(store, roundedBox([b - a, 0.14, 0.12], 0.01), frame, [(a + b) / 2, 0.07, 0])
  // 割れた窓の板は、createBrokenPane で作る
  const clear = new MeshStandardNodeMaterial({ color: 0x9fb0b4, roughness: 0.5, transparent: true, opacity: 0.13, depthWrite: false, side: DoubleSide })
  for (const [a, b] of [[posts[0], posts[1]], ...(intact ? [[posts[1], posts[2]]] : []), [posts[3], posts[4]], [posts[4], posts[5]]]) addMesh(store, new PlaneGeometry(b - a - 0.08, top - 0.14), clear, [(a + b) / 2, top / 2 + 0.07, 0]).castShadow = false
  if (intact) {
    // 閉まった自動ドア
    for (const [a, b] of [[gap[0], (gap[0] + gap[1]) / 2], [(gap[0] + gap[1]) / 2, gap[1]]]) {
      for (const x of [a + 0.03, b - 0.03]) steel(store, roundedBox([0.05, top, 0.05], 0.006), frame, [x, top / 2, -0.05])
      steel(store, roundedBox([b - a, 0.09, 0.05], 0.006), frame, [(a + b) / 2, 0.09, -0.05])
      addMesh(store, new PlaneGeometry(b - a - 0.1, top - 0.2), clear, [(a + b) / 2, top / 2, -0.05]).castShadow = false
      matte(store, new PlaneGeometry(0.34, 0.1), 0x1c5a5c, [(a + b) / 2, 1.25, -0.02])
    }
  } else {
    steel(store, pipe([[gap[0] + 0.04, top, 0], [gap[0] + 0.1, 1.9, -0.12], [gap[0] + 0.02, 1.2, -0.5], [gap[0] + 0.16, 0.6, -0.86], [gap[0] + 0.1, 0.05, -1.1]], 0.032, 30, 6), frame)
    steel(store, pipe([[0.1, top, 0], [0.5, 2.2, -0.16], [1, 2.12, -0.3], [1.5, 2.3, -0.14], [1.84, top, 0]], 0.03, 30, 6), frame)
    // 枠に残った、割れ残りのガラス
    const jag = new MeshStandardNodeMaterial({ color: 0xa8bcc0, roughness: 0.12, metalness: 0.2, side: DoubleSide })
    for (let i = 0; i < 15; i++) {
      const x = gap[0] + 0.2 + i * 0.145
      const long = 0.08 + random() ** 2 * 0.36
      addMesh(store, sheet(2, 1, [1, 1], 1, (u, v) => [(u - 0.5) * 0.13 * (1 - v) + v * (random() - 0.5) * 0.05, -v * long, 0]), jag, [x, top, 0.01])
    }
  }

  // 棚。車の前の1台は、押されて斜めに倒れかかっている
  for (const x of intact ? [-3.5, -0.9, 3] : [-3.5, 3]) {
    const shelf = createGondola(matte, gloss, 3.2, random, 0.94)
    shelf.position.set(x, 0, -3.3)
    store.add(shelf)
  }
  if (!intact) {
    const fallen = createGondola(matte, gloss, 2.6, random, 0.34)
    fallen.position.set(0.72, 0.05, -2.75)
    fallen.rotation.set(-0.95, 1.42, 0, 'YXZ')
    store.add(fallen)
    // 床へ落ちた商品
    for (let i = 0; i < 74; i++) {
      const [a, r] = [random() * Math.PI * 2, 0.5 + random() * 1.5]
      const at: Vec3 = [0.45 + Math.cos(a) * r * 1.15, 0.055, -2.7 + Math.sin(a) * r * 0.75]
      addItem(store, matte, gloss, at, [Math.PI / 2, 0, random() * 6], random)
    }
  }
  // 奥の壁の、飲み物の冷蔵棚
  steel(store, roundedBox([7.4, 2.2, 0.6], 0.02), 0x5a5e60, [0, 1.1, -d + 0.36])
  addMesh(store, new PlaneGeometry(7.1, 1.9), glow(0xffffff, 0.9, createPicture(2048, 548, 803, (ctx, pw, ph, roll) => {
    ctx.fillStyle = '#8c9ca4'
    ctx.fillRect(0, 0, pw, ph)
    for (let row = 0; row < 5; row++) {
      const base = ((row + 0.94) * ph) / 5
      for (let x = 8; x < pw - 8; x += 21) {
        const h = 66 + roll() * 24
        ctx.fillStyle = ['#8a3a2c', '#36583c', '#a88434', '#34506e', '#6c5a48', '#a4a294'][Math.floor(x / 63 + row * 2.7) % 6]
        ctx.fillRect(x, base - h, 17, h)
        ctx.fillRect(x + 5, base - h - 9, 7, 9)
        ctx.fillStyle = 'rgba(226, 226, 214, 0.55)'
        ctx.fillRect(x, base - h * 0.62, 17, h * 0.26)
      }
      ctx.fillStyle = '#50585c'
      ctx.fillRect(0, base, pw, 7)
    }
    ctx.fillStyle = '#2c3032'
    for (let i = 0; i <= 8; i++) ctx.fillRect((i * (pw - 12)) / 8, 0, 12, ph)
  })), [0, 1.12, -d + 0.67]).castShadow = false

  // 店の前の、ごみ箱と車止め
  for (const [i, tone] of [0x5a6a5c, 0x5a6070, 0x74684c].entries()) {
    matte(store, roundedBox([0.44, 0.92, 0.42], 0.03), tone, [-4.1 + i * 0.47, 0.46, 0.5])
    matte(store, roundedBox([0.24, 0.12, 0.02], 0.008), 0x121414, [-4.1 + i * 0.47, 0.74, 0.708])
  }
  for (const x of [-3.4, 3.4]) matte(store, roundedBox([1.7, 0.12, 0.14], 0.03), 0x9c9a92, [x, 0.06, 1.5])
  return store
}

/** 飛んできた物で割れて、真ん中の抜けた窓。枠に噛んだ破片だけが、尖ったまま残っている。 */
export function createBrokenPane(): Group {
  const random = createRandom(871)
  const { pane, hit } = STORE
  const [left, low, right, high] = pane
  const [faceAt, faceTone, lineAt, lineSide]: number[][] = [[], [], [], []]
  for (const { outline, reach } of shatterPane(pane, [hit[0], hit[1]], 15, random)) {
    const onFrame = ([ax, ay]: readonly [number, number], [bx, by]: readonly [number, number]): boolean => [left, right].some((x) => Math.abs(ax - x) + Math.abs(bx - x) < 1e-6) || [low, high].some((y) => Math.abs(ay - y) + Math.abs(by - y) < 1e-6)
    const edges = outline.map((a, i) => [a, outline[(i + 1) % outline.length]] as const)
    if (reach < 0.3 || !edges.some(([a, b]) => onFrame(a, b))) continue
    // 破片ごとに傾きが違い、空を白く映したり、透けたりする
    const tone = 0.07 + random() ** 2 * 0.3
    for (let i = 1; i < outline.length - 1; i++) {
      for (const [x, y] of [outline[0], outline[i], outline[i + 1]]) {
        faceAt.push(x, y, 0)
        faceTone.push(tone * (0.45 + 0.55 * ((y - low) / (high - low))))
      }
    }
    for (const [a, b] of edges) {
      if (onFrame(a, b)) continue
      const long = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (long < 1e-4) continue
      const width = 0.0035 + random() * 0.003
      const [nx, ny] = [(-(b[1] - a[1]) / long) * width, ((b[0] - a[0]) / long) * width]
      for (const [[x, y], side] of [[a, 1], [a, -1], [b, -1], [a, 1], [b, -1], [b, 1]] as const) {
        lineAt.push(x + nx * side, y + ny * side, 0.002)
        lineSide.push(side)
      }
    }
  }
  const build = (at: number[], name: string, values: number[], material: MeshBasicNodeMaterial, order: number): Mesh => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(at, 3))
    geometry.setAttribute(name, new Float32BufferAttribute(values, 1))
    const mesh = markDynamic(new Mesh(geometry, material))
    mesh.renderOrder = order
    return mesh
  }
  const surface = (): MeshBasicNodeMaterial => new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide })
  const face = surface()
  face.colorNode = vec3(0.6, 0.7, 0.76)
  face.opacityNode = attribute<'float'>('tone', 'float')
  // 割れ口は、厚みの緑がかった白と、その影
  const edge = surface()
  const side = attribute<'float'>('side', 'float')
  edge.colorNode = mix(vec3(0.05, 0.1, 0.1), vec3(0.62, 0.78, 0.74), smoothstep(-0.2, 0.15, side))
  edge.opacityNode = smoothstep(1, 0.6, side.abs()).mul(0.85)
  const window = new Group()
  window.add(build(faceAt, 'tone', faceTone, face, 1), build(lineAt, 'side', lineSide, edge, 2))
  return window
}

/** 割れたガラスの、細かな粒。[中心, 広がり] の組ごとに、中心ほど多く散る。 */
export function createGlassCrumbs(spots: readonly (readonly [Vec3, readonly [number, number], number])[]): Group {
  const crumbs = new Group()
  const random = createRandom(806)
  const shine = brush(0.1, 0.35)
  for (const [[x, y, z], [w, d], count] of spots) {
    for (let i = 0; i < count; i++) {
      const [a, r] = [random() * Math.PI * 2, random() ** 0.62]
      const size = 0.007 + random() ** 3 * 0.02
      shine(crumbs, worldBox(size, size * 0.7, size * (0.7 + random() * 0.6)), random() < 0.3 ? 0xb4c8cc : 0x7f979c, [x + Math.cos(a) * r * w, y + size * 0.35, z + Math.sin(a) * r * d], [random(), random() * 3, random()])
    }
  }
  return crumbs
}

/** 店の前に張った、黄色い規制の帯。 */
export function createCordon(posts: readonly Vec3[]): Group {
  const cordon = new Group()
  const tape = new MeshStandardNodeMaterial({ map: createLettering([2.4, 0.07], '#b08c1c', '#17150c', ['立入禁止　　立入禁止　　立入禁止']), roughness: 0.6, side: DoubleSide })
  for (let i = 1; i < posts.length; i++) {
    const [a, b] = [posts[i - 1], posts[i]]
    addMesh(cordon, sheet(24, 2, [1, 1], 1, (u, v) => {
      const sag = 0.09 * Math.sin(Math.PI * u)
      const twist = 0.5 * Math.sin(u * 5 + i)
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - sag + (v - 0.5) * 0.075 * Math.cos(twist), a[2] + (b[2] - a[2]) * u + (v - 0.5) * 0.075 * Math.sin(twist)]
    }), tape)
  }
  return cordon
}
