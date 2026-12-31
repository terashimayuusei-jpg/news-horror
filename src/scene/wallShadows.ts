import { Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu'
import { color, sin, smoothstep, texture, uniform, uv, vec2 } from 'three/tsl'
import { shadowCount } from '../anomaly/escalation.ts'
import type { Vec3 } from '../broadcast/kit.ts'
import { castFigure, type RaisedHand } from '../broadcast/models/castShadow.ts'
import { createPicture } from '../broadcast/textures.ts'
import { ROOM } from './room.ts'

const SHAPES: readonly RaisedHand[] = ['none', 'left', 'both', 'right']
/** 壁紙からの浮き（m）。壁の幻覚（6mm）と窓ガラス（10mm）の間 */
const LIFT = 0.0075
const [LEFT, RIGHT, BACK] = [-ROOM.width / 2 + LIFT, ROOM.width / 2 - LIFT, ROOM.backZ + LIFT]

/** 影の立つ所（足元）・背の高さ（m）・形。増える順。電気スタンドから遠い影ほど、大きい */
const PLACES: readonly { at: Vec3; turn: number; tall: number; shape: number }[] = [
  { at: [RIGHT, 0, -0.95], turn: -Math.PI / 2, tall: 1.92, shape: 0 },
  { at: [RIGHT, 0, -0.32], turn: -Math.PI / 2, tall: 2.06, shape: 1 },
  { at: [RIGHT, 0, -1.55], turn: -Math.PI / 2, tall: 1.8, shape: 2 },
  { at: [-1.06, 0, BACK], turn: 0, tall: 1.95, shape: 0 },
  { at: [0.92, 0, BACK], turn: 0, tall: 1.86, shape: 3 },
  { at: [LEFT, 0, -0.85], turn: Math.PI / 2, tall: 1.9, shape: 1 },
  { at: [-0.42, 0, BACK], turn: 0, tall: 2.04, shape: 0 },
  { at: [0.34, 0, BACK], turn: 0, tall: 2, shape: 2 },
]

/** ANM-100: 電気スタンドが瞬くたびに、1人ずつ増える、そこにいない人の影。 */
export function createWallShadows(): { object: Group; update(age: number, lamp: number, time: number): void } {
  const object = new Group()
  const cell = 256
  const picture = createPicture(cell * SHAPES.length, 640, 1003, (ctx, w, h) => {
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, w, h)
    ctx.filter = 'blur(5px)'
    SHAPES.forEach((shape, i) => {
      ctx.save()
      ctx.beginPath()
      ctx.rect(i * cell, 0, cell, h)
      ctx.clip()
      ctx.translate((i + 0.5) * cell, h - 14)
      ctx.scale(112, -112)
      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = '#ffffff'
      castFigure(ctx, shape)
      ctx.restore()
    })
  })
  const seconds = uniform(0)
  const shadows = PLACES.map(({ at, turn, tall, shape }, i) => {
    const level = uniform(0)
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false })
    // 誰も動いていないのに、息をするように揺れる
    const sway = sin(seconds.mul(0.9).add(i * 2.1)).mul(uv().y.pow(2)).mul(0.012)
    const cast = texture(picture, vec2(uv().x.add(sway).clamp(0.01, 0.99).add(shape).div(SHAPES.length), uv().y)).r
    material.colorNode = color(0x020204)
    // 足元ほど濃く、頭は灯がにじんで薄い
    material.opacityNode = cast.mul(smoothstep(1.5, 0, uv().y).mul(0.3).add(0.5)).mul(level)
    const height = (tall * 640) / (112 * 5)
    const mesh = new Mesh(new PlaneGeometry((height * cell) / 640, height), material)
    mesh.position.set(at[0], height / 2 - 0.02, at[2])
    mesh.rotation.y = turn
    mesh.raycast = () => {}
    mesh.frustumCulled = false
    object.add(mesh)
    return level
  })
  return {
    object,
    update(age, lamp, time) {
      seconds.value = time
      const { count } = shadowCount(age)
      // 灯が消えている間は、影もない
      for (const [i, level] of shadows.entries()) level.value = i < count ? Math.min(lamp * 1.4, 1) : 0
    },
  }
}
