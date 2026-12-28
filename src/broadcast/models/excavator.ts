import {
  BoxGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  MeshStandardNodeMaterial,
  type Object3D,
  Shape,
  TubeGeometry,
  Vector3,
} from 'three/webgpu'
import { addMesh, markDynamic, mergeStatic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createSurface, type Ctx, type Random } from '../textures.ts'
import { addRod } from './street.ts'

/** 使い込まれた重機の塗装。角と擦れた所は地金と錆が出て、下ほど泥が付く */
function createWornPaint(): MeshStandardNodeMaterial {
  const chips = (ctx: Ctx, size: number, random: Random, paint: (ctx: Ctx, x: number, y: number, r: number) => void): void => {
    for (let i = 0; i < 520; i++) paint(ctx, random() * size, random() * size, 0.6 + random() ** 7 * 13)
  }
  const blot = (ctx: Ctx, x: number, y: number, r: number): void => {
    ctx.beginPath()
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2
      const reach = r * (0.55 + 0.45 * Math.abs(Math.sin(k * 7.3 + x)))
      ctx.lineTo(x + Math.cos(a) * reach * 1.4, y + Math.sin(a) * reach)
    }
    ctx.fill()
  }
  return new MeshStandardNodeMaterial({
    ...createSurface({
      seed: 42,
      size: 512,
      color(ctx, size, random) {
        ctx.fillStyle = '#b8780f'
        ctx.fillRect(0, 0, size, size)
        for (let i = 0; i < 260; i++) {
          ctx.strokeStyle = `rgba(${random() < 0.6 ? '50, 34, 18' : '232, 190, 120'}, ${0.1 + random() * 0.3})`
          ctx.lineWidth = 0.5 + random() * 1.8
          const [x, y] = [random() * size, random() * size]
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x + (random() - 0.5) * 160, y + (random() - 0.5) * 40)
          ctx.stroke()
        }
        chips(ctx, size, random, (c, x, y, r) => {
          c.fillStyle = 'rgba(74, 36, 16, 0.85)'
          blot(c, x, y, r * 1.25)
          c.fillStyle = r > 7 ? '#4b4742' : '#5a2c14'
          blot(c, x, y, r * 0.8)
        })
        for (let i = 0; i < 150; i++) {
          const [x, y, r] = [random() * size, random() * size, 16 + random() * 90]
          const mud = ctx.createRadialGradient(x, y, 0, x, y, r)
          mud.addColorStop(0, 'rgba(46, 35, 24, 0.7)')
          mud.addColorStop(1, 'rgba(62, 46, 30, 0)')
          ctx.fillStyle = mud
          ctx.fillRect(x - r, y - r, r * 2, r * 2)
        }
      },
      height(ctx, size, random) {
        ctx.fillStyle = '#909090'
        ctx.fillRect(0, 0, size, size)
        ctx.fillStyle = '#5c5c5c'
        chips(ctx, size, random, blot)
      },
      mottling: 0.35,
      bump: 0.14,
      normalStrength: 2.2,
      roughness: 0.55,
      roughnessVariation: 0.3,
    }),
    metalness: 0.25,
    side: DoubleSide,
  })
}

/**
 * ショベルカーから引きちぎられた腕。原点は両手で握る所で、+X の先にバケットが付き、爪は +Z を向く。
 * 全長はおよそ1.9m。
 */
export function createExcavatorArm(library: SurfaceLibrary): Group {
  const arm = markDynamic(new Group())
  const parts = new Group()
  arm.add(parts)
  const paint = createWornPaint()
  const chrome = new MeshStandardNodeMaterial({ color: 0xc9ced2, roughness: 0.16, metalness: 0.95 })
  const steel = library.material('paintedMetal', 0x4a4643, 0.5)
  const rubber = library.material('paintedMetal', 0x0c0c0d)
  const outline = (points: readonly (readonly [number, number])[]): Shape => {
    const shape = new Shape()
    for (const [i, [x, y]] of points.entries()) {
      if (i === 0) shape.moveTo(x, y)
      else shape.lineTo(x, y)
    }
    return shape
  }
  /** XY 平面の輪郭を、Z 方向の厚みを持つ鋼板にする */
  const plate = (parent: Object3D, points: readonly (readonly [number, number])[], thickness: number, z: number, material = paint, bevel = 0.008): void => {
    const geometry = new ExtrudeGeometry(outline(points), { depth: thickness, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 })
    const uv = geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.6, uv.getY(i) * 1.6)
    addMesh(parent, geometry, material, [0, 0, z - thickness / 2])
  }
  const pin = (parent: Object3D, x: number, y: number, length: number, radius = 0.026): void => {
    addMesh(parent, new CylinderGeometry(radius, radius, length, 20), steel, [x, y, 0], [Math.PI / 2, 0, 0])
    for (const s of [-1, 1]) addMesh(parent, new CylinderGeometry(radius * 1.55, radius * 1.55, 0.014, 6), steel, [x, y, (s * length) / 2], [Math.PI / 2, 0, 0])
  }

  // 箱形の腕。根元が太く、先へ細くなる
  plate(parts, [[-0.62, -0.055], [-0.5, -0.085], [0.1, -0.075], [0.92, -0.05], [0.98, 0], [0.92, 0.05], [0.1, 0.085], [-0.42, 0.115], [-0.6, 0.07]], 0.11, 0)
  // 溶接した補強板と、銘板の跡
  for (const z of [-0.066, 0.066]) {
    plate(parts, [[-0.6, -0.06], [-0.3, -0.07], [-0.24, 0], [-0.32, 0.09], [-0.58, 0.07]], 0.012, z, paint, 0.003)
    plate(parts, [[0.72, -0.045], [0.96, -0.035], [0.98, 0], [0.96, 0.04], [0.72, 0.05], [0.66, 0]], 0.012, z, paint, 0.003)
  }
  for (const [x, y] of [[-0.52, 0], [0.92, 0]] as const) pin(parts, x, y, 0.19, 0.03)
  // ちぎれた根元の、めくれた鋼板
  for (const [i, z] of [-0.045, -0.01, 0.035].entries()) {
    const shard = addMesh(parts, new BoxGeometry(0.12 + i * 0.03, 0.05, 0.008), steel, [-0.67, -0.02 + i * 0.03, z], [0.3 * (i - 1), 0.25 * (i - 1), 0.35 - i * 0.4])
    shard.castShadow = false
  }

  // バケットシリンダーと、伸びたロッド
  for (const s of [-0.045, 0.045]) plate(parts, [[-0.34, 0.09], [-0.2, 0.09], [-0.23, 0.17], [-0.3, 0.17]], 0.014, s)
  pin(parts, -0.265, 0.145, 0.13, 0.018)
  addRod(parts, [-0.25, 0.146, 0], [0.32, 0.158, 0], 0.036, paint)
  addMesh(parts, new CylinderGeometry(0.043, 0.043, 0.045, 24), steel, [0.32, 0.158, 0], [0, 0, Math.PI / 2 + 0.02])
  addRod(parts, [0.32, 0.158, 0], [0.72, 0.166, 0], 0.019, chrome)
  addMesh(parts, new CylinderGeometry(0.035, 0.035, 0.06, 20), steel, [0.73, 0.166, 0], [Math.PI / 2, 0, 0])
  // リンク
  for (const z of [-0.075, 0.075]) {
    plate(parts, [[0.7, 0.19], [0.75, 0.19], [0.82, -0.02], [0.76, -0.03]], 0.016, z, steel, 0.003)
    plate(parts, [[0.71, 0.145], [0.75, 0.19], [1.07, 0.14], [1.06, 0.09]], 0.016, z * 0.8, steel, 0.003)
  }
  pin(parts, 0.79, -0.005, 0.18, 0.018)
  pin(parts, 1.04, 0.115, 0.18, 0.02)

  // 油圧ホース。根元でちぎれて垂れる
  const hose = (points: readonly Vec3[]): void => {
    const curve = new CatmullRomCurve3(points.map((point) => new Vector3(...point)))
    addMesh(parts, new TubeGeometry(curve, 48, 0.0095, 10), rubber)
    const [end] = points
    addMesh(parts, new CylinderGeometry(0.014, 0.014, 0.03, 12), steel, end, [0, 0, 0.4])
  }
  for (const s of [-1, 1]) {
    hose([[0.28, 0.2, s * 0.02], [0.05, 0.225, s * 0.05], [-0.25, 0.2, s * 0.066], [-0.5, 0.14, s * 0.07], [-0.66, 0.02, s * 0.085], [-0.71, -0.14, s * 0.07], [-0.69, -0.27 - s * 0.05, s * 0.05]])
    hose([[-0.2, 0.17, s * 0.03], [-0.36, 0.19, s * 0.075], [-0.56, 0.1, s * 0.09], [-0.65, -0.06, s * 0.05], [-0.62, -0.2 - s * 0.04, s * 0.02]])
  }

  // バケット。手前（+Z）へ開いた口に、爪が並ぶ
  const bucket = new Group()
  bucket.position.set(1.02, 0.05, 0)
  parts.add(bucket)
  const width = 0.42
  /** 側面の輪郭（奥行き Z, 高さ Y）。背から底を回って刃先まで */
  const shell: readonly (readonly [number, number])[] = [[0.1, 0.09], [-0.06, 0.1], [-0.17, 0.05], [-0.23, -0.06], [-0.22, -0.18], [-0.14, -0.28], [0, -0.33], [0.16, -0.33], [0.24, -0.32]]
  const sides = new Shape()
  for (const [i, [z, y]] of shell.entries()) {
    if (i === 0) sides.moveTo(z, y)
    else sides.lineTo(z, y)
  }
  for (const x of [-0.02, width - 0.02]) {
    const cheek = new ExtrudeGeometry(sides, { depth: 0.016, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 })
    const uv = cheek.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.6, uv.getY(i) * 1.6)
    // 輪郭の X を奥行き Z へ向ける
    addMesh(bucket, cheek, paint, [x + 0.016, 0, 0], [0, -Math.PI / 2, 0])
  }
  for (const [i, [z, y]] of shell.entries()) {
    if (i === 0) continue
    const [pz, py] = shell[i - 1]
    const length = Math.hypot(z - pz, y - py)
    // 刃先に近い底板は、土で磨かれて地金が出ている
    addMesh(bucket, worldBox(width, 0.018, length + 0.012, 0.62), i > 6 ? steel : paint, [width / 2 - 0.02, (y + py) / 2, (z + pz) / 2], [-Math.atan2(y - py, z - pz), 0, 0])
  }
  addMesh(bucket, worldBox(width + 0.03, 0.03, 0.07, 0.62), steel, [width / 2 - 0.02, -0.325, 0.26])
  for (const z of [0.02, 0.1]) for (const x of [0.06, 0.32]) addMesh(bucket, worldBox(0.02, 0.16, 0.06, 0.62), paint, [x, 0.12, z - 0.09])
  for (let i = 0; i < 4; i++) {
    const x = 0.01 + (i / 3) * (width - 0.06)
    addMesh(bucket, new BoxGeometry(0.058, 0.05, 0.09), steel, [x, -0.322, 0.3])
    // 先のすぼまった爪
    const tooth = new CylinderGeometry(0.008, 0.036, 0.16, 4, 1)
    addMesh(bucket, tooth, steel, [x, -0.326, 0.41], [Math.PI / 2, Math.PI / 4, 0])
  }
  mergeStatic(parts)
  return arm
}
