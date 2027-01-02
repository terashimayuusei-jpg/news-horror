import { BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, LatheGeometry, MeshStandardNodeMaterial, PlaneGeometry, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three/webgpu'
import { keepGloss } from '../finish.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { projectUv, roundedBox, sheet } from '../../scene/shapes.ts'
import { addMesh, glow, loft, mergeStatic, type Ring, sampleRings, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { addRod } from './street.ts'

const MINCHO_FONT = '"Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'

/** 三角形を1枚ずつ並べた形。corner ごとに位置・法線・模様の位置を渡す。 */
class Blades {
  private readonly position: number[] = []
  private readonly normal: number[] = []
  private readonly uv: number[] = []

  /** 裏からも見えるよう、同じ三角形を裏返してもう1枚置く。 */
  add(corners: readonly [Vector3, Vector3, Vector3], normal: Vector3, u: number, v: number): void {
    for (const order of [[0, 1, 2], [0, 2, 1]]) {
      for (const k of order) {
        this.position.push(...corners[k].toArray())
        this.normal.push(...normal.toArray())
        this.uv.push(u + (k === 1 ? 0.012 : 0), v + (k === 2 ? 0.03 : 0))
      }
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    return geometry
  }
}

/** 指定した所に生えた、細い葉の草の株。height は葉の長さ（m）。 */
export function createGrassTufts(places: readonly Vec3[], leaves: number, height: number, seed: number): BufferGeometry {
  const random = createRandom(seed)
  const blades = new Blades()
  for (const place of places) {
    const size = height * (0.5 + random() * 0.6)
    for (let i = 0; i < leaves; i++) {
      const a = random() * Math.PI * 2
      const base = new Vector3(...place)
      const side = new Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.012)
      const lean = new Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar((random() - 0.3) * size)
      const tip = base.clone().add(lean).add(new Vector3(0, size * (0.6 + random() * 0.4), 0))
      blades.add([base.clone().sub(side), base.clone().add(side), tip], new Vector3(lean.x, size, lean.z).normalize(), random(), random())
    }
  }
  return blades.build()
}

/** 地面に敷いた藁。x・z は広がりの半径（m）。 */
export function createStraw(count: number, radius: readonly [number, number], seed: number): BufferGeometry {
  const random = createRandom(seed)
  const blades = new Blades()
  for (let i = 0; i < count; i++) {
    const [a, r, turn] = [random() * Math.PI * 2, Math.sqrt(random()), random() * Math.PI * 2]
    const at = new Vector3(Math.cos(a) * r * radius[0], random() * 0.02, Math.sin(a) * r * radius[1])
    const along = new Vector3(Math.cos(turn), (random() - 0.35) * 0.22, Math.sin(turn)).multiplyScalar(0.07 + random() * 0.13)
    const side = new Vector3(-Math.sin(turn), 0, Math.cos(turn)).multiplyScalar(0.0045)
    blades.add([at.clone().sub(side), at.clone().add(side), at.clone().add(along)], new Vector3(Math.cos(turn) * 0.3, 1, Math.sin(turn) * 0.3).normalize(), random(), random())
  }
  return blades.build()
}

/** 座板と背板が折れた木製ベンチ。原点は中央の足元、正面は +Z。 */
export function createBrokenBench(library: SurfaceLibrary): Group {
  const bench = new Group()
  const wood = library.material('wood', 0xd8b48c)
  const raw = library.material('wood', 0xffe2b4)
  const iron = library.material('paintedMetal', 0x23282a, 0.7)
  const length = 1.8
  const plank = (y: number, z: number, tilt: number, broken: boolean): void => {
    if (!broken) {
      addMesh(bench, worldBox(length, 0.032, 0.1, 0.9), wood, [0, y, z], [tilt, 0, 0])
      return
    }
    // 右寄りで折れ、短いほうの端が地面へ落ちている
    addMesh(bench, worldBox(1.08, 0.032, 0.1, 0.9), wood, [-0.36, y - 0.012, z], [tilt, 0, -0.025])
    addMesh(bench, worldBox(0.66, 0.032, 0.1, 0.9), wood, [0.5, y - 0.2, z + 0.04], [tilt, 0.12, -0.62])
    for (let i = 0; i < 6; i++) {
      addMesh(bench, new CylinderGeometry(0.001, 0.009, 0.1 + i * 0.012, 5), raw, [0.2 + i * 0.004, y - 0.025, z - 0.042 + i * 0.016], [0, 0, -1.4 - i * 0.07])
    }
  }
  for (const [i, z] of [-0.17, -0.05, 0.07, 0.19].entries()) plank(0.43, z, 0, i > 0)
  plank(0.62, -0.262, 1.36, false)
  plank(0.77, -0.292, 1.36, true)
  for (const x of [-0.72, 0.72]) {
    addRod(bench, [x, 0, 0.2], [x, 0.41, 0.2], 0.02, iron)
    addRod(bench, [x, 0, -0.24], [x, 0.41, -0.2], 0.02, iron)
    addRod(bench, [x, 0.41, 0.22], [x, 0.41, -0.22], 0.02, iron)
    addRod(bench, [x, 0.41, -0.21], [x, 0.86, -0.34], 0.018, iron)
    addMesh(bench, worldBox(0.14, 0.02, 0.62), iron, [x, 0.01, 0])
  }
  // 落ちた木片
  for (const [x, z, r] of [[0.35, 0.5, 0.4], [0.72, 0.62, 1.3], [0.1, 0.7, 2.2]] as const) {
    addMesh(bench, worldBox(0.2, 0.02, 0.045, 0.6), raw, [x, 0.012, z], [0, r, 0])
  }
  return bench
}

/** 葉を落とした冬の木。枝を再帰的に伸ばして1つの geometry にまとめる。 */
export function createBareTree(library: SurfaceLibrary, seed: number, height: number): Group {
  const tree = new Group()
  const random = createRandom(seed)
  const parts: BufferGeometry[] = []
  const grow = (from: Vector3, direction: Vector3, length: number, radius: number, level: number): void => {
    const rings: Ring[] = []
    const point = from.clone()
    const heading = direction.clone()
    const steps = 4
    const joints: Vector3[] = []
    for (let i = 0; i <= steps; i++) {
      // 幹は、根元で張り出す
      const r = radius * (1 - (i / steps) * 0.42) * (level === 0 && i === 0 ? 1.5 : 1)
      rings.push({ center: [point.x, point.y, point.z], rx: r, rz: r })
      joints.push(point.clone())
      heading.x += (random() - 0.5) * 0.32
      heading.z += (random() - 0.5) * 0.32
      heading.y += 0.05
      heading.normalize()
      point.addScaledVector(heading, length / steps)
    }
    parts.push(loft(rings, 0.7, level === 0 ? radius * 0.07 : 0, level === 0 ? 18 : level < 3 ? 7 : 4))
    if (level >= 5) return
    const branches = level === 0 ? 5 : 3
    for (let i = 0; i < branches; i++) {
      const start = joints[level === 0 ? 2 + (i % 3) : 1 + (i % 4)]
      const angle = (i / branches) * Math.PI * 2 + random() * 1.6
      const spread = 0.55 + random() * 0.55
      const next = heading.clone().add(new Vector3(Math.cos(angle) * spread, random() * 0.3, Math.sin(angle) * spread)).normalize()
      grow(start, next, length * (0.58 + random() * 0.2), radius * 0.5, level + 1)
    }
  }
  grow(new Vector3(), new Vector3(0, 1, 0), height * 0.42, height * 0.032, 0)
  // 地面へ潜る根
  for (let i = 0; i < 5; i++) {
    const [a, r] = [(i / 5) * Math.PI * 2 + seed, height * 0.032]
    const at = (reach: number, y: number, size: number): Ring => ({ center: [Math.cos(a) * r * reach, y, Math.sin(a) * r * reach], rx: r * size, rz: r * size })
    parts.push(loft([at(0.7, r * 1.6, 0.4), at(1.35, r * 0.6, 0.42), at(2.1, 0, 0.3), at(3.1, -r * 0.4, 0.14)], 0.7, 0, 8))
  }
  addMesh(tree, mergeGeometries(parts), library.material('bark', 0x8f857a))
  for (const part of parts) part.dispose()
  return tree
}

/** 公園の柵。長さは X 方向。 */
export function createParkFence(library: SurfaceLibrary, length: number): Group {
  const fence = new Group()
  const iron = library.material('paintedMetal', 0x4b5a50, 0.4)
  const parts: BufferGeometry[] = []
  for (const y of [0.18, 1.05]) parts.push(worldBox(length, 0.045, 0.045).translate(0, y, 0))
  for (let x = -length / 2; x <= length / 2; x += 0.13) parts.push(worldBox(0.018, 0.9, 0.018).translate(x, 0.62, 0))
  for (let x = -length / 2; x <= length / 2; x += 2) parts.push(worldBox(0.07, 1.2, 0.07).translate(x, 0.6, 0))
  addMesh(fence, mergeGeometries(parts), iron)
  for (const part of parts) part.dispose()
  return fence
}

export interface Capybara {
  object: Group
  /** 首を上げ下げする支点 */
  head: Group
}

/** 断面を丸から四角へ寄せる。power が大きいほど角張る。loft と同じ分割で作った形だけに使う。 */
function squareOff(geometry: BufferGeometry, rings: readonly Ring[], segments: number, power: number): BufferGeometry {
  const position = geometry.getAttribute('position')
  const steps = position.count / (segments + 1) - 1
  for (let i = 0; i < position.count; i++) {
    const { center, rx, rz } = sampleRings(rings, Math.floor(i / (segments + 1)) / steps)
    const [u, v] = [(position.getX(i) - center[0]) / rx, (position.getY(i) - center[1]) / rz]
    const scale = Math.hypot(u, v) / Math.max((Math.abs(u) ** power + Math.abs(v) ** power) ** (1 / power), 0.001)
    position.setXY(i, center[0] + u * scale * rx, center[1] + v * scale * rz)
  }
  geometry.computeVertexNormals()
  return geometry
}

/** 面から生えた粗い毛。flow は毛の寝る向き、width は毛の太さの半分（m）。輪郭が、つるりとした線にならないようにする。 */
export function growFur(source: BufferGeometry, count: number, length: number, flow: (at: Vector3) => Vector3, random: () => number, width = 0.0026): BufferGeometry {
  const blades = new Blades()
  const index = source.getIndex()
  if (!index) throw new Error('毛を生やす形に、頂点の並びがない')
  const [position, normals] = [source.getAttribute('position'), source.getAttribute('normal')]
  const [at, normal, corner] = [new Vector3(), new Vector3(), new Vector3()]
  for (let i = 0; i < count; i++) {
    const face = Math.floor(random() * (index.count / 3)) * 3
    let [a, b] = [random(), random()]
    if (a + b > 1) [a, b] = [1 - a, 1 - b]
    at.set(0, 0, 0)
    normal.set(0, 0, 0)
    for (const [k, weight] of [a, b, 1 - a - b].entries()) {
      const vertex = index.getX(face + k)
      at.addScaledVector(corner.fromBufferAttribute(position, vertex), weight)
      normal.addScaledVector(corner.fromBufferAttribute(normals, vertex), weight)
    }
    normal.normalize()
    const heading = flow(at)
    heading.addScaledVector(normal, -heading.dot(normal)).normalize().addScaledVector(normal, 0.04 + random() * 0.1)
    heading.x += (random() - 0.5) * 0.3
    const side = new Vector3().crossVectors(heading, normal).normalize().multiplyScalar(width)
    const tip = at.clone().addScaledVector(heading, length * (0.6 + random() * 0.8))
    at.addScaledVector(normal, -0.002)
    blades.add([at.clone().sub(side), at.clone().add(side), tip], normal, random(), random())
  }
  return blades.build()
}

/** 同じ形のカピバラを count 頭。原点は足元、正面は +Z。体長は約 1.1m で、子は縮尺を下げて使う。furry は毛の本数の割合で、減らした分だけ太くする。 */
export function createCapybaras(library: SurfaceLibrary, count: number, furry = 1): Capybara[] {
  const thick = 0.0026 / Math.sqrt(furry)
  const random = createRandom(29)
  const fur = library.material('fur', 0x7a5530)
  const dark = keepGloss(new MeshStandardNodeMaterial({ color: 0x0d0907, roughness: 0.16 }))
  const skin = new MeshStandardNodeMaterial({ color: 0x2a201a, roughness: 0.62 })
  const slab = (z: number, y: number, rx: number, rz: number): Ring => ({ center: [0, y, z], rx, rz })
  const post = (x: number, y: number, z: number, rx: number, rz: number): Ring => ({ center: [x, y, z], rx, rz })
  const body = new Group()
  // 樽のような胴。尻が丸く落ち、腹は前足の後ろで最も低い
  const trunk = loft([slab(-0.525, 0.35, 0.006, 0.008), slab(-0.512, 0.353, 0.075, 0.085), slab(-0.468, 0.359, 0.128, 0.143), slab(-0.38, 0.366, 0.178, 0.191), slab(-0.22, 0.372, 0.205, 0.212), slab(0, 0.362, 0.208, 0.216), slab(0.17, 0.37, 0.192, 0.206), slab(0.3, 0.41, 0.164, 0.19), slab(0.4, 0.458, 0.138, 0.17), slab(0.48, 0.492, 0.115, 0.142), slab(0.55, 0.508, 0.095, 0.112), slab(0.6, 0.51, 0.04, 0.05)], 0.5, 0.003, 32)
  addMesh(body, trunk, fur)
  const back = (at: Vector3): Vector3 => new Vector3(at.x * 0.6, -0.35, -1)
  addMesh(body, growFur(trunk, 3200 * furry, 0.034, back, random, thick), fur)
  const down = (): Vector3 => new Vector3(0, -1, -0.25)
  const foot = (x: number, z: number, toes: number): void => {
    addMesh(body, new SphereGeometry(1, 14, 10), skin, [x, 0.024, z]).scale.set(0.036, 0.024, 0.052)
    for (let i = 0; i < toes; i++) {
      const spread = i / (toes - 1) - 0.5
      addMesh(body, new SphereGeometry(1, 10, 8), skin, [x + spread * 0.066, 0.015, z + 0.052 - Math.abs(spread) * 0.03], [0, spread * 0.7, 0]).scale.set(0.012, 0.014, 0.03)
      addMesh(body, new SphereGeometry(1, 8, 6), dark, [x + spread * 0.084, 0.013, z + 0.08 - Math.abs(spread) * 0.036], [0, spread * 0.7, 0]).scale.set(0.007, 0.008, 0.012)
    }
  }
  for (const s of [-1, 1]) {
    // 後ろ足: 太い腿から、細いかかとへ
    const hind = loft([post(s * 0.09, 0.45, -0.27, 0.05, 0.08), post(s * 0.118, 0.34, -0.28, 0.084, 0.15), post(s * 0.136, 0.22, -0.25, 0.064, 0.108), post(s * 0.142, 0.13, -0.31, 0.041, 0.056), post(s * 0.14, 0.07, -0.325, 0.034, 0.04), post(s * 0.14, 0.02, -0.3, 0.036, 0.05)], 0.4, 0, 20)
    const fore = loft([post(s * 0.08, 0.46, 0.24, 0.045, 0.07), post(s * 0.093, 0.35, 0.25, 0.068, 0.11), post(s * 0.12, 0.23, 0.22, 0.053, 0.074), post(s * 0.124, 0.13, 0.225, 0.037, 0.043), post(s * 0.124, 0.06, 0.235, 0.032, 0.034), post(s * 0.124, 0.02, 0.245, 0.034, 0.04)], 0.4, 0, 20)
    for (const leg of [hind, fore]) {
      addMesh(body, leg, fur)
      addMesh(body, growFur(leg, 260 * furry, 0.026, down, random, thick), fur)
    }
    foot(s * 0.14, -0.285, 3)
    foot(s * 0.124, 0.26, 4)
  }
  mergeStatic(body)

  // 箱のような顔。鼻先まで太いまま、垂直に切れ落ちる
  const head = new Group()
  head.position.set(0, 0.5, 0.4)
  const rings = [slab(-0.09, -0.02, 0.07, 0.085), slab(-0.04, 0.005, 0.104, 0.126), slab(0.05, 0.028, 0.105, 0.124), slab(0.13, 0.026, 0.094, 0.112), slab(0.21, 0.01, 0.083, 0.103), slab(0.29, -0.004, 0.08, 0.098), slab(0.342, -0.01, 0.072, 0.088), slab(0.366, -0.012, 0.045, 0.056), slab(0.372, -0.012, 0.004, 0.006)]
  const skull = squareOff(loft(rings, 0.4, 0, 28), rings, 28, 2.7)
  addMesh(head, skull, fur)
  addMesh(head, growFur(skull, 1300 * furry, 0.016, (at) => new Vector3(at.x, -0.2, -1), random, thick), fur)
  // 鼻: 上寄りの黒い肌と、離れた2つの穴。その下に割れた唇
  addMesh(head, new SphereGeometry(1, 20, 14), skin, [0, 0.036, 0.352]).scale.set(0.052, 0.032, 0.02)
  addMesh(head, worldBox(0.006, 0.05, 0.012), skin, [0, -0.012, 0.366])
  for (const s of [-1, 1]) {
    addMesh(head, new SphereGeometry(1, 12, 8), skin, [s * 0.03, 0.044, 0.366], [0, s * 0.5, s * 0.5]).scale.set(0.012, 0.008, 0.007)
    addMesh(head, new TorusGeometry(0.05, 0.004, 6, 16, Math.PI * 0.55), skin, [s * 0.04, -0.082, 0.33], [0, s * 0.75, s > 0 ? 0.35 : Math.PI * 0.45 - 0.35])
    // 目は高く、後ろ寄り。上まぶたがかぶさる
    addMesh(head, new SphereGeometry(0.019, 18, 14), dark, [s * 0.09, 0.088, 0.108])
    addMesh(head, new SphereGeometry(0.0225, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.36), fur, [s * 0.088, 0.09, 0.106], [0, 0, s * -0.3])
    addMesh(head, new TorusGeometry(0.019, 0.004, 6, 18), skin, [s * 0.093, 0.087, 0.108], [0, Math.PI / 2, 0])
    // 小さく丸い耳
    addMesh(head, new SphereGeometry(1, 16, 12), fur, [s * 0.08, 0.142, -0.028], [0.25, s * 0.5, s * -0.35]).scale.set(0.024, 0.031, 0.011)
    addMesh(head, new SphereGeometry(1, 14, 10), skin, [s * 0.083, 0.142, -0.02], [0.25, s * 0.5, s * -0.35]).scale.set(0.016, 0.022, 0.008)
  }
  mergeStatic(head)
  return Array.from({ length: count }, (_, i) => {
    const object = new Group()
    const neck = i === 0 ? head : head.clone()
    object.add(i === 0 ? body : body.clone(), neck)
    return { object, head: neck }
  })
}

/** 白い菊の花。花びらを3段に重ねる。中心が原点で、+Y を向いて開く。 */
export function createChrysanthemum(seed: number): BufferGeometry {
  const random = createRandom(seed)
  const blades = new Blades()
  for (const [petals, reach, lift] of [[21, 0.05, 0.006], [18, 0.041, 0.018], [14, 0.029, 0.03]] as const) {
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2 + random() * 0.3
      const out = new Vector3(Math.cos(a), 0, Math.sin(a))
      const side = new Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(reach * 0.13)
      const [root, tip] = [out.clone().multiplyScalar(0.004), out.clone().multiplyScalar(reach * (0.9 + random() * 0.2)).setY(lift + random() * 0.006)]
      const middle = root.clone().lerp(tip, 0.72).setY(lift * 0.7)
      const normal = out.clone().multiplyScalar(0.55).setY(1).normalize()
      blades.add([root, middle.clone().add(side), middle.clone().sub(side)], normal, random(), random())
      blades.add([middle.clone().sub(side), middle.clone().add(side), tip], normal, random(), random())
    }
  }
  return blades.build()
}

/** 慰霊碑と、白い花と蝋燭を並べた献花台。原点は碑の正面の足元。 */
export function createMemorial(library: SurfaceLibrary): Group {
  const memorial = new Group()
  const random = createRandom(83)
  const plinth = library.material('granite', 0x8b8a86)
  // 台石は3段。目地で割れた石を並べる
  for (const x of [-0.87, 0, 0.87]) addMesh(memorial, roundedBox([0.862, 0.16, 1.3], 0.011, 1.2), plinth, [x, 0.08, -0.6])
  addMesh(memorial, roundedBox([1.7, 0.16, 0.8], 0.011, 1.2), plinth, [0, 0.24, -0.75])
  addMesh(memorial, roundedBox([1.35, 0.12, 0.56], 0.011, 1.2), library.material('granite', 0x6a6d70), [0, 0.38, -0.75])
  // 竿石: 頭の丸い一枚岩
  const outline = new Shape()
  outline.moveTo(-0.475, 0)
  outline.lineTo(0.475, 0)
  outline.lineTo(0.455, 1.6)
  outline.quadraticCurveTo(0, 1.82, -0.455, 1.6)
  outline.closePath()
  const stone = new ExtrudeGeometry(outline, { depth: 0.22, bevelSize: 0.016, bevelThickness: 0.016, bevelSegments: 2, curveSegments: 16 })
  addMesh(memorial, projectUv(stone, 1.4), library.material('granite', 0x4c5055), [0, 0.44, -0.86])
  // 磨いた面に彫った文字。彫りの上のふちは陰に、下のふちは明るくなる
  const inscription = createPicture(512, 1024, 84, (ctx, w, h, noise) => {
    ctx.fillStyle = '#26292d'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 9000; i++) {
      const v = 24 + noise() * 66
      ctx.fillStyle = `rgba(${v}, ${v}, ${v + 3}, 0.5)`
      ctx.fillRect(noise() * w, noise() * h, 1 + noise() * 2, 1 + noise() * 2)
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const column = (text: string, x: number, top: number, size: number, step: number): void => {
      ctx.font = `700 ${size}px ${MINCHO_FONT}`
      for (const [i, char] of [...text].entries()) {
        for (const [dx, dy, style] of [[-2, -3, '#08090a'], [2, 3, '#7d7f80'], [0, 0, '#a9a69c']] as const) {
          ctx.fillStyle = style
          ctx.fillText(char, x + dx, top + i * step + dy)
        }
      }
    }
    column('慰霊碑', w / 2, 240, 210, 250)
    column('霧ヶ浜線列車事故', w - 62, 150, 44, 60)
    column('霧ヶ浜市 建立', 62, 560, 40, 56)
  })
  addMesh(memorial, new PlaneGeometry(0.66, 1.3), new MeshStandardNodeMaterial({ map: inscription, roughness: 0.3 }), [0, 1.2, -0.6225])
  for (const x of [-0.335, 0.335]) addMesh(memorial, worldBox(0.012, 1.31, 0.008), plinth, [x, 1.2, -0.62])
  for (const y of [0.545, 1.855]) addMesh(memorial, worldBox(0.68, 0.012, 0.008), plinth, [0, y, -0.62])

  // 献花台: 天板から床へ、襞を取って垂らした白布
  const cloth = library.material('cloth', 0x74767a)
  const [w, d, top] = [2.3, 0.5, 0.62]
  addMesh(memorial, roundedBox([w, 0.03, d], 0.01, 0.8), cloth, [0, top - 0.015, 0.32])
  const corners: readonly (readonly [number, number])[] = [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2], [-w / 2, d / 2]]
  const round = 2 * (w + d)
  const drape = sheet(260, 5, [round, top], 0.8, (u, v) => {
    let along = u * round
    let side = 0
    while (side < 3 && along > (side % 2 ? d : w)) along -= side++ % 2 ? d : w
    const t = along / (side % 2 ? d : w)
    const [[ax, az], [bx, bz]] = [corners[side], corners[side + 1]]
    const s = u * round
    const fold = (Math.sin(s * 21) * 0.55 + Math.sin(s * 34 + 1.7) * 0.3 + Math.sin(s * 9 + 0.6) * 0.4) * 0.017 * (1 - v) ** 0.65
    const out = 0.006 + 0.022 * (1 - v) + fold
    // 角では、両側の面の外向きをつなぐ
    const angle = Math.atan2(bx - ax, -(bz - az)) - Math.PI / 2
    const ease = Math.max(0, 1 - (Math.min(t, 1 - t) * (side % 2 ? d : w)) / 0.06) * (Math.PI / 4) * (t > 0.5 ? -1 : 1)
    const [nx, nz] = [Math.sin(angle + ease), Math.cos(angle + ease)]
    return [ax + (bx - ax) * t + nx * out, 0.015 + v * (top - 0.02), 0.32 + az + (bz - az) * t + nz * out]
  })
  addMesh(memorial, drape, cloth)

  const petal = library.material('cloth', 0x74726a)
  const leaf = library.material('plant', 0x2c4a2c)
  const flower = createChrysanthemum(85)
  /** 花首から茎の端まで、葉の付いた1本。 */
  const lay = (from: Vec3, to: Vec3): void => {
    const [head, tail] = [new Vector3(...from), new Vector3(...to)]
    const heading = head.clone().sub(tail).normalize()
    const bloom = addMesh(memorial, flower.clone(), petal, from)
    // 花は、茎の先より少し上を向く
    bloom.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), heading.clone().add(new Vector3(0, 1.2, 0)).normalize())
    bloom.scale.setScalar(1 + random() * 0.35)
    const stem = addMesh(memorial, new CylinderGeometry(0.0035, 0.0045, head.distanceTo(tail), 5), leaf)
    stem.position.copy(head).lerp(tail, 0.5)
    stem.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), heading)
    for (let i = 0; i < 3; i++) {
      const blade = addMesh(memorial, new SphereGeometry(1, 6, 4), leaf, [0, 0, 0], [random() * 0.6, random() * 6.3, 0.5])
      blade.position.copy(head).lerp(tail, 0.2 + i * 0.2)
      blade.scale.set(0.036, 0.003, 0.013)
    }
  }
  // 茎を碑へ向けて、花を手前に重ねる
  for (let i = 0; i < 46; i++) {
    const layer = Math.floor(i / 23)
    const x = -0.84 + ((i % 23) / 22) * 1.68 + (random() - 0.5) * 0.05
    const y = top + 0.022 + layer * 0.028 + random() * 0.012
    const z = 0.47 - layer * 0.07 - random() * 0.07
    lay([x, y, z], [x + (random() - 0.5) * 0.2, top + 0.008 + layer * 0.016, z - 0.3])
  }
  // 両脇の花立て
  for (const s of [-1, 1]) {
    addMesh(memorial, new LatheGeometry([[0, 0], [0.05, 0], [0.056, 0.02], [0.044, 0.05], [0.062, 0.13], [0.05, 0.2], [0.062, 0.235], [0.05, 0.225], [0, 0.2]].map(([r, y]) => new Vector2(r, y)), 24), library.material('granite', 0x5d6266), [s * 1.02, top, 0.2])
    for (let i = 0; i < 9; i++) {
      const [a, r] = [i * 2.4, 0.03 + Math.sqrt(i) * 0.036]
      lay([s * 1.02 + Math.cos(a) * r, top + 0.46 - r * 0.7 + random() * 0.03, 0.2 + Math.sin(a) * r * 0.8], [s * 1.02 + Math.cos(a) * 0.02, top + 0.16, 0.2 + Math.sin(a) * 0.02])
    }
  }
  flower.dispose()
  // 蝋燭と受け皿
  const flame = glow(0xffb255, 4)
  const wax = new MeshStandardNodeMaterial({ color: 0x9d978a, roughness: 0.5 })
  for (const x of [-0.98, -0.66, 0.66, 0.98]) {
    addMesh(memorial, new LatheGeometry([[0, 0], [0.036, 0], [0.044, 0.012], [0.038, 0.012], [0.03, 0.006], [0, 0.006]].map(([r, y]) => new Vector2(r, y)), 20), library.material('paintedMetal', 0x8a7240, 0.5), [x, top, 0.52])
    addMesh(memorial, new LatheGeometry([[0.021, 0], [0.02, 0.15], [0.018, 0.165], [0.013, 0.16], [0, 0.155]].map(([r, y]) => new Vector2(r, y)), 14), wax, [x, top + 0.005, 0.52])
    addMesh(memorial, new CylinderGeometry(0.0014, 0.0014, 0.018, 5), leaf, [x, 0.79, 0.52])
    addMesh(memorial, new LatheGeometry([[0, 0], [0.007, 0.008], [0.0085, 0.016], [0.005, 0.034], [0, 0.05]].map(([r, y]) => new Vector2(r, y)), 10), flame, [x, 0.793, 0.52]).castShadow = false
  }
  return memorial
}
