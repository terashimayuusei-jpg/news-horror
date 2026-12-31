import type { Ctx } from '../textures.ts'

/** 手を上げている側。none は、両手を下ろして立つ */
export type RaisedHand = 'none' | 'left' | 'right' | 'both'

/** 立っている人の影を、足元を原点に描く。Y は上向きで、身長は5。色は fillStyle と strokeStyle を使う。気球の布（ANM-100）と自室の壁で共有 */
export function castFigure(ctx: Ctx, raised: RaisedHand): void {
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const limb = (width: number, points: readonly (readonly [number, number])[]): void => {
    ctx.lineWidth = width
    ctx.beginPath()
    points.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.stroke()
  }
  // 頭・首・肩から腰までの胴・脚
  ctx.beginPath()
  ctx.ellipse(0, 4.55, 0.31, 0.41, 0, 0, Math.PI * 2)
  ctx.fill()
  limb(0.34, [[0, 4.35], [0, 3.9]])
  ctx.beginPath()
  ctx.moveTo(-0.62, 3.86)
  ctx.quadraticCurveTo(0, 4.12, 0.62, 3.86)
  ctx.quadraticCurveTo(0.56, 3.1, 0.42, 2.3)
  ctx.lineTo(-0.42, 2.3)
  ctx.quadraticCurveTo(-0.56, 3.1, -0.62, 3.86)
  ctx.fill()
  for (const s of [-1, 1]) limb(0.36, [[s * 0.2, 2.4], [s * 0.23, 1.2], [s * 0.22, 0.1]])
  for (const s of [-1, 1]) {
    const up = raised === 'both' || raised === (s > 0 ? 'right' : 'left')
    limb(0.21, up ? [[s * 0.58, 3.7], [s * 0.86, 3.1], [s * 0.94, 4.05]] : [[s * 0.6, 3.7], [s * 0.72, 2.9], [s * 0.7, 2.1]])
    if (up) for (let k = 0; k < 4; k++) limb(0.065, [[s * 0.94, 4.1], [s * 0.94 + (k - 1.5) * 0.1, 4.48 - Math.abs(k - 1.5) * 0.05]])
  }
}
