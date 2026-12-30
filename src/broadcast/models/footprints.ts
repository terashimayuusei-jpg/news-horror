import { InstancedMesh, type Material, Matrix4, PlaneGeometry, type Texture, Vector3 } from 'three/webgpu'
import { markDynamic, type Vec3 } from '../kit.ts'
import { createPicture, type Ctx } from '../textures.ts'

/** 右の素足の裏（px）。つま先が上。指は 中心X・中心Y・横・縦 の半径 */
const SOLE = {
  size: [256, 512],
  toes: [[74, 86, 27, 35], [120, 62, 17, 25], [154, 76, 15, 22], [182, 101, 14, 19], [206, 134, 12, 17]],
} as const

/** 絵に対する足の長さの割合 */
const SOLE_SPAN = 0.85

/** 足の裏の輪郭をなぞる。grow は太らせる幅（px） */
function traceSole(grow: number): Path2D {
  const sole = new Path2D()
  const g = grow
  sole.moveTo(84 - g, 415)
  sole.bezierCurveTo(82 - g, 474 + g, 174 + g, 474 + g, 176 + g, 415)
  sole.bezierCurveTo(176 + g, 366, 190 + g, 318, 198 + g, 250)
  sole.bezierCurveTo(206 + g, 188 - g, 180, 140 - g, 128, 136 - g)
  sole.bezierCurveTo(76 - g, 134 - g, 54 - g, 178, 60 - g, 226)
  sole.bezierCurveTo(68 - g, 284, 98 - g, 306, 96 - g, 346)
  sole.bezierCurveTo(94 - g, 376, 85 - g, 392, 84 - g, 415)
  for (const [x, y, rx, ry] of SOLE.toes) {
    sole.moveTo(x + rx + g, y)
    sole.ellipse(x, y, rx + g, ry + g, 0, 0, Math.PI * 2)
  }
  return sole
}

/** 雪に沈んだ素足の跡。中は青く陰り、縁に雪が盛り上がる。 */
export const createSnowSole = (): Texture =>
  createPicture(...SOLE.size, 70, (ctx, w, h) => {
    ctx.filter = 'blur(5px)'
    ctx.fillStyle = 'rgba(250, 252, 255, 0.85)'
    ctx.fill(traceSole(15))
    ctx.filter = 'blur(2px)'
    ctx.fillStyle = 'rgb(116, 138, 180)'
    ctx.fill(traceSole(2))
    ctx.filter = 'none'
    // 朝日の側の縁ほど、深い陰になる
    ctx.save()
    ctx.clip(traceSole(1))
    ctx.filter = 'blur(12px)'
    ctx.strokeStyle = 'rgb(50, 66, 106)'
    ctx.lineWidth = 30
    ctx.translate(-9, 5)
    ctx.stroke(traceSole(8))
    ctx.translate(18, -8)
    ctx.strokeStyle = 'rgba(206, 218, 238, 0.8)'
    ctx.lineWidth = 16
    ctx.stroke(traceSole(9))
    ctx.restore()
    ctx.clearRect(0, 0, w, 6)
    ctx.clearRect(0, h - 6, w, 6)
  })

/** 濡れた素足の跡。土踏まずは触れず、縁に水が溜まる。色は使わず、濃さだけを見る。 */
export const createWetSole = (): Texture =>
  createPicture(...SOLE.size, 71, (ctx, _w, _h, random) => {
    const wash = (target: Ctx): void => {
      target.fillStyle = 'rgba(255, 255, 255, 0.8)'
      target.fill(traceSole(-3))
      target.save()
      target.clip(traceSole(-2))
      target.filter = 'blur(5px)'
      target.strokeStyle = '#ffffff'
      target.lineWidth = 11
      target.stroke(traceSole(-3))
      target.restore()
    }
    ctx.filter = 'blur(1.5px)'
    wash(ctx)
    // 乾いた斑と、垂れた滴
    ctx.filter = 'blur(3px)'
    ctx.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = `rgba(0, 0, 0, ${0.1 + random() * 0.35})`
      ctx.beginPath()
      ctx.ellipse(70 + random() * 130, 150 + random() * 290, 4 + random() * 13, 3 + random() * 9, random() * 3, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalCompositeOperation = 'source-over'
  })

/** 泥の付いた長靴の跡。靴底の溝が残る。 */
export const createBootSole = (): Texture =>
  createPicture(...SOLE.size, 72, (ctx, _w, _h, random) => {
    ctx.filter = 'blur(1.5px)'
    ctx.fillStyle = 'rgba(158, 132, 100, 0.95)'
    for (const [x, y, rx, ry] of [[130, 150, 62, 84], [126, 236, 50, 92], [122, 404, 46, 58]] as const) {
      ctx.beginPath()
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalCompositeOperation = 'destination-out'
    for (let y = 84; y < 460; y += 30) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.85)'
      ctx.fillRect(56, y, 146, 10)
    }
    ctx.fillRect(56, 312, 146, 30)
    // 乾いて欠けた所
    ctx.filter = 'blur(3px)'
    for (let i = 0; i < 44; i++) {
      ctx.fillStyle = `rgba(0, 0, 0, ${0.15 + random() * 0.45})`
      ctx.beginPath()
      ctx.ellipse(60 + random() * 140, 70 + random() * 390, 4 + random() * 16, 3 + random() * 10, random() * 3, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalCompositeOperation = 'source-over'
  })

/** 1歩の足跡。at は足の中央、toe はつま先の向き、normal は踏んだ面の向き、left は左足か */
export interface Step {
  at: Vector3
  toe: Vector3
  normal: Vector3
  left: boolean
}

export interface Footprints {
  mesh: InstancedMesh
  /** 最初の count 歩だけを見せる */
  setCount(count: number): void
}

/** 並んだ足跡。material は両面を描くもの。まだ踏んでいない所は、大きさを0にしておく（消すと、準備のときに描かれない）。length は足の長さ（m） */
export function createFootprints(material: Material, length: number, steps: readonly Step[]): Footprints {
  const long = length / SOLE_SPAN
  const mesh = markDynamic(new InstancedMesh(new PlaneGeometry(long / 2, long), material, steps.length))
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  const placed = steps.map(({ at, toe, normal, left }) => {
    // 左足は、裏から見せて左右を反転する（負の倍率で反転すると、陰影の向きまで裏返る）
    const [y, z] = [toe.clone().normalize(), normal.clone().normalize().multiplyScalar(left ? -1 : 1)]
    const x = new Vector3().crossVectors(y, z)
    return new Matrix4().makeBasis(x, y, z).setPosition(at)
  })
  const hidden = new Matrix4().makeScale(0, 0, 0)
  let shown = -1
  return {
    mesh,
    setCount(count) {
      if (count === shown) return
      shown = count
      placed.forEach((matrix, i) => mesh.setMatrixAt(i, i < count ? matrix : hidden))
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}

interface Walk {
  from: Vec3
  to: Vec3
  /** 踏む面の向き */
  normal: Vec3
  /** 1歩の長さと、左右の開き（m） */
  stride: number
  spread: number
}

/** from から to へ、左右の足で歩いた跡。settle は、足跡を面の起伏に沿わせる。 */
export function walk({ from, to, normal: facing, stride, spread }: Walk, settle: (at: Vector3) => void = () => {}): Step[] {
  const [start, normal] = [new Vector3(...from), new Vector3(...facing)]
  const heading = new Vector3(...to).sub(start)
  const total = heading.length()
  heading.normalize()
  const side = new Vector3().crossVectors(normal, heading)
  return Array.from({ length: Math.floor(total / stride + 1e-6) + 1 }, (_, i) => {
    const left = i % 2 === 0
    const out = left ? 1 : -1
    // 1歩ごとに、わずかにふらつく
    const at = start.clone().addScaledVector(heading, i * stride).addScaledVector(side, out * spread + Math.sin(i * 2.7) * 0.03)
    settle(at)
    const toe = heading.clone().addScaledVector(side, out * 0.14 + Math.sin(i * 1.9) * 0.08)
    return { at, toe, normal, left }
  })
}
