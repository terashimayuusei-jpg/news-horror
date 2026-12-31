import { DoubleSide, InstancedMesh, MeshLambertMaterial, Object3D, PlaneGeometry, type Texture } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { cardAt, ESCALATION } from '../anomaly/escalation.ts'
import { clamp01, smooth, type Vec3 } from '../broadcast/kit.ts'
import { OWN_ADDRESS, POSTCARD } from '../broadcast/models/postOffice.ts'
import { createPicture, createRandom } from '../broadcast/textures.ts'
import { SLOT } from './furniture.ts'
import { DOOR, ROOM } from './room.ts'

const MINCHO = '"Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'

/** 縦書き。算用数字は、続きを1字分の幅に収める */
function writeDown(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number): void {
  let row = y
  for (const [part] of text.matchAll(/\d+|\S/g)) {
    ctx.font = `700 ${part.length > 2 ? size * 0.74 : size}px ${MINCHO}`
    ctx.fillText(part, x, row)
    row += size * 1.1
  }
}

/** この部屋宛てのはがき。左が宛名の面、右が裏の文面 */
const createOwnCard = () => createPicture(800, 592, 991, (ctx, w, h, random) => {
  ctx.fillStyle = '#b4ae9e'
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = random() < 0.5 ? 'rgba(96, 84, 60, 0.09)' : 'rgba(220, 214, 196, 0.12)'
    ctx.fillRect(random() * w, random() * h, 1 + random() * 7, 1)
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.strokeStyle = '#a8342a'
  ctx.lineWidth = 4
  for (let k = 0; k < 7; k++) ctx.strokeRect(172 + k * 29 + (k > 2 ? 8 : 0), 30, 22, 34)
  ctx.fillStyle = '#a8342a'
  ctx.fillRect(28, 30, 84, 100)
  ctx.fillStyle = '#b8b2a2'
  ctx.beginPath()
  ctx.arc(70, 80, 26, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#a8342a'
  writeDown(ctx, '年賀', 70, 162, 32)
  ctx.fillStyle = '#1c1a1c'
  writeDown(ctx, OWN_ADDRESS[0], 336, 112, 42)
  writeDown(ctx, OWN_ADDRESS[1].replace(' ', ''), 280, 150, 42)
  writeDown(ctx, 'お住まいの方様', 190, 128, 58)
  // 差出人の住所も、同じ
  writeDown(ctx, `${OWN_ADDRESS[0]}${OWN_ADDRESS[1].replace(' ', '')}`, 60, 268, 21)
  writeDown(ctx, '同じく　住まいの者', 112, 260, 26)
  ctx.fillStyle = '#1c1a1c'
  writeDown(ctx, 'あけまして', 710, 96, 60)
  writeDown(ctx, 'いま', 590, 130, 60)
  writeDown(ctx, 'むかっています', 500, 110, 60)
})

let ownCard: Texture | null = null
/** 自室と帰り道で、同じ1枚を使う */
export const ownCardPicture = (): Texture => (ownCard ??= createOwnCard())

/** ANM-99: 郵便受けから差し込まれ、床に積もり続ける、この部屋宛てのはがき。tidy は、机が元の場所にあるか */
export function createPostcards(): { mesh: InstancedMesh; update(age: number, tidy: boolean): void } {
  const count = ESCALATION.cardMax
  const { width, height } = POSTCARD
  const sides = [0, 1].map((column) => {
    const face = new PlaneGeometry(width, height)
    const uv = face.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setX(i, (column + uv.getX(i)) / 2)
    return column === 0 ? face.translate(0, 0, 0.0002) : face.rotateY(Math.PI).translate(0, 0, -0.0002)
  })
  const mesh = new InstancedMesh(mergeGeometries(sides.map((side) => side.rotateX(-Math.PI / 2))), new MeshLambertMaterial({ map: ownCardPicture(), side: DoubleSide }), count)
  mesh.frustumCulled = false
  mesh.castShadow = false
  mesh.raycast = () => {}
  const random = createRandom(997)
  const middle = DOOR.x
  const door = ROOM.frontZ - 0.02
  const cards = Array.from({ length: count }, (_, i) => {
    const wide = Math.min(i / 26, 1)
    // 何枚かは、床を滑って、テレビの前まで来る。さらに何枚かは、頭の横を飛んで、机の上に落ちる
    const [far, flying] = [i > 7 && i % 3 === 0, i > ESCALATION.cardFirst && i % 3 === 1]
    const at: Vec3 = far
      ? [-0.62 + random() * 1.02, 0, -1.5 + random() * 1.35]
      : flying ? [0.66 + random() * 0.4, 0, -1.28 + random() * 0.26]
      : [middle + (random() - 0.5) * (0.24 + wide * 0.62), 0, 1.42 + (random() - 0.5) * (0.2 + wide * 0.75)]
    // 初めの1枚は、宛名を上にして、読める向きで止まる
    const first = i === 0
    return {
      born: cardAt(i),
      far,
      flying,
      at: first ? [middle - 0.05, 0, 1.4] as Vec3 : at,
      from: middle + (random() - 0.5) * 0.1,
      turn: (far || flying ? 0 : Math.PI) + (first ? 0.12 : (random() - 0.5) * (far ? 1.1 : 1.9)),
      over: !first && random() < 0.3,
      spin: (random() - 0.5) * 9,
    }
  })
  const pose = new Object3D()
  pose.rotation.order = 'YXZ'
  return {
    mesh,
    update(age, tidy) {
      for (const [i, { born, far, flying, at, from, turn, over, spin }] of cards.entries()) {
        const t = age - born
        if (flying) {
          const u = clamp01((t - 0.2) / 1.5)
          const rest = (tidy ? 0.318 : 0.003) + i * 0.00035
          const flutter = Math.sin(Math.PI * u)
          pose.position.set(from + (at[0] - from) * u + 0.12 * flutter * Math.sin(u * 9 + i), SLOT.y + (rest - SLOT.y) * u ** 2 + 0.62 * flutter, door - height + (at[2] - door + height) * smooth(0, 1, u))
          pose.rotation.set(flutter * Math.sin(u * 11 + i) * 1.1, turn + spin * 0.3 * (1 - u), (over ? Math.PI : 0) + flutter * Math.cos(u * 9 + i) * 1.3)
          pose.scale.setScalar(t > 0 ? 1 : 0)
          pose.updateMatrix()
          mesh.setMatrixAt(i, pose.matrix)
          continue
        }
        // 口から半分のぞいて止まり、押し出されて落ち、床を滑る
        const pushed = smooth(0, 0.14, t) * 0.55 + smooth(0.2, 0.3, t) * 0.45
        const fall = clamp01((t - 0.28) / 0.46)
        const slide = 1 - (1 - clamp01((t - 0.28) / (far ? 1.9 : 0.8))) ** 2.6
        const lie = smooth(0.7, 1, fall)
        const start = door - height * pushed
        const ground = 0.003 + i * 0.00035
        pose.position.set(from + (at[0] - from) * slide, SLOT.y + (ground - SLOT.y) * fall ** 1.7 + 0.05 * Math.sin(fall * Math.PI) * Math.sin(i), start + (at[2] - start) * slide)
        pose.rotation.set((1 - lie) * fall * Math.sin(i * 1.7) * 1.2, turn + spin * 0.12 * (1 - slide), (over ? Math.PI * smooth(0.1, 0.9, fall) : 0) + (1 - lie) * fall * Math.cos(i * 2.3) * 0.9)
        pose.scale.setScalar(t > 0 ? 1 : 0)
        pose.updateMatrix()
        mesh.setMatrixAt(i, pose.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}
