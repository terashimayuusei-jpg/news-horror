import { BoxGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, MeshStandardNodeMaterial, Path, PlaneGeometry, Shape, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet } from '../../scene/shapes.ts'
import { addMesh, glow, type SurfaceLibrary, type Vec3 } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { createDriverCap } from './driverCap.ts'
import { brush, tinted } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 運転台。原点は前面の窓の真下の床で、運転士は -Z を向く。窓の外は、ホームと線路がそのまま見える。 */
export function createDriverCab(library: SurfaceLibrary): Group {
  const cab = new Group()
  const [resin, matte, steel] = [brush(0.5), brush(0.85), brush(0.3, 0.6)]
  const wall = library.material('paintedMetal', 0x8d9488, 0.1)
  const dark = library.material('paintedMetal', 0x24282a, 0.2)
  // 前面の枠。左に大きな窓、右に細い窓が開く
  const front = new Shape()
  front.moveTo(-1.35, 0)
  front.lineTo(1.35, 0)
  front.lineTo(1.35, 2.5)
  front.lineTo(-1.35, 2.5)
  for (const [x0, x1] of [[-1.12, 0.52], [0.66, 1.14]] as const) {
    const [y0, y1, r] = [0.98, 2.1, 0.07]
    const hole = new Path()
    hole.moveTo(x0 + r, y0)
    hole.lineTo(x1 - r, y0)
    hole.quadraticCurveTo(x1, y0, x1, y0 + r)
    hole.lineTo(x1, y1 - r)
    hole.quadraticCurveTo(x1, y1, x1 - r, y1)
    hole.lineTo(x0 + r, y1)
    hole.quadraticCurveTo(x0, y1, x0, y1 - r)
    hole.lineTo(x0, y0 + r)
    hole.quadraticCurveTo(x0, y0, x0 + r, y0)
    front.holes.push(hole)
  }
  addMesh(cab, new ExtrudeGeometry(front, { depth: 0.07, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 8 }), wall, [0, 0, 0])
  for (const s of [-1, 1]) addMesh(cab, new BoxGeometry(0.06, 2.5, 2.6), wall, [s * 1.33, 1.25, 1.35])
  addMesh(cab, new BoxGeometry(2.7, 0.05, 2.6), wall, [0, 2.45, 1.35])
  // 窓の外のワイパー
  matte(cab, pipe([[0.42, 0.98, -0.03], [0.1, 1.03, -0.035], [-0.2, 1.045, -0.035]], 0.008, 12, 6), 0x0c0d0e)
  matte(cab, pipe([[0.12, 1.02, -0.045], [-0.52, 1.05, -0.045]], 0.006, 6, 6), 0x0c0d0e)
  // 日除け
  resin(cab, roundedBox([1.3, 0.2, 0.012], 0.005), 0x33422f, [-0.3, 2.06, 0.13], [0.16, 0, 0])

  // 机。手前へ下がる計器の面と、平らな面
  const desk = new Shape()
  ;[[0, 0.3], [0.62, 0.3], [0.62, 0.9], [0.3, 0.92], [0.12, 1.12], [0, 1.12]].forEach(([z, y], i) => (i ? desk.lineTo(-z, y) : desk.moveTo(-z, y)))
  addMesh(cab, new ExtrudeGeometry(desk, { depth: 2.5, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }).rotateY(Math.PI / 2), library.material('paintedMetal', 0x4d5653, 0.05), [-1.25, 0, 0.09])
  const slant = (x: number, along: number): Vec3 => [x, 1.12 - along * 0.2 + 0.012, 0.21 + along * 0.18 + 0.01]
  const tilt = -Math.atan2(0.18, 0.2)

  // 丸い計器2つ。止まっているので、速度の針は0を指す
  const face = (unit: string, marks: readonly string[], red: number): MeshStandardNodeMaterial => glow(0xffffff, 0.34, createPicture(320, 320, 311 + marks.length, (ctx, w) => {
    ctx.fillStyle = '#0c0e0f'
    ctx.fillRect(0, 0, w, w)
    ctx.translate(w / 2, w / 2)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const angle = (t: number): number => -2.2 + t * 4.4
    for (let i = 0; i <= (marks.length - 1) * 5; i++) {
      const t = i / ((marks.length - 1) * 5)
      const a = angle(t)
      ctx.strokeStyle = t >= red ? '#c0453a' : '#c4c6ba'
      ctx.lineWidth = i % 5 ? 3 : 6
      ctx.beginPath()
      ctx.moveTo(Math.sin(a) * 146, -Math.cos(a) * 146)
      ctx.lineTo(Math.sin(a) * (i % 5 ? 134 : 124), -Math.cos(a) * (i % 5 ? 134 : 124))
      ctx.stroke()
    }
    ctx.fillStyle = '#c4c6ba'
    ctx.font = `700 32px ${JP_FONT}`
    marks.forEach((mark, i) => {
      const a = angle(i / (marks.length - 1))
      ctx.fillText(mark, Math.sin(a) * 98, -Math.cos(a) * 98)
    })
    ctx.font = `600 26px ${JP_FONT}`
    ctx.fillText(unit, 0, 62)
  }))
  const dials: readonly (readonly [number, MeshStandardNodeMaterial, number])[] = [
    [-0.42, face('km/h', ['0', '20', '40', '60', '80', '100', '120'], 0.92), -2.2],
    [-0.16, face('kPa', ['0', '200', '400', '600', '800', '1000'], 0.88), 0.6],
  ]
  for (const [x, material, needle] of dials) {
    const dial = new Group()
    addMesh(dial, new CircleGeometry(0.085, 40), material, [0, 0, 0.004]).castShadow = false
    resin(dial, new TorusGeometry(0.09, 0.009, 10, 40), 0x111314)
    resin(dial, new BoxGeometry(0.0045, 0.07, 0.002).translate(0, 0.026, 0), 0xc86a2c, [0, 0, 0.008], [0, 0, -needle])
    resin(dial, new CylinderGeometry(0.009, 0.009, 0.006, 16).rotateX(Math.PI / 2), 0x16181a, [0, 0, 0.009])
    dial.position.set(...slant(x, 0.5))
    dial.rotation.x = tilt
    cab.add(dial)
  }
  // 表示灯と押しボタン・切り替えの釦
  const lamps = createPicture(384, 160, 316, (ctx, w, h) => {
    ctx.fillStyle = '#0a0c0d'
    ctx.fillRect(0, 0, w, h)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `800 30px ${JP_FONT}`
    ;['戸閉', '回送', '電源', '空調', '保安', '予備'].forEach((name, i) => {
      const [x, y] = [12 + (i % 3) * 124, 12 + Math.floor(i / 3) * 74]
      const on = i === 0 || i === 1 || i === 4
      ctx.fillStyle = on ? ['#8c6a24', '#7a8a86', '', '', '#2c7a48'][i] : '#1a1f20'
      ctx.fillRect(x, y, 112, 62)
      ctx.fillStyle = on ? '#101010' : '#4a5252'
      ctx.fillText(name, x + 56, y + 33)
    })
  })
  const board = addMesh(cab, new PlaneGeometry(0.27, 0.1125), glow(0xffffff, 0.75, lamps), slant(0.11, 0.42), [tilt, 0, 0])
  board.castShadow = false
  for (let i = 0; i < 5; i++) {
    steel(cab, new CylinderGeometry(0.013, 0.014, 0.012, 16), 0x9a9ea0, slant(0.0 + i * 0.055, 0.88), [Math.PI / 2 + tilt, 0, 0])
    resin(cab, new CylinderGeometry(0.009, 0.009, 0.018, 14), [0x8c2f24, 0x24282a, 0x24282a, 0x2f5f80, 0x9a8a3a][i], slant(0.0 + i * 0.055, 0.88), [Math.PI / 2 + tilt, 0, 0])
  }
  // 左手で握る、T字の把手
  const lever = new Group()
  resin(lever, roundedBox([0.12, 0.03, 0.24], 0.01), 0x1c2022, [0, 0.015, 0])
  steel(lever, pipe([[0, 0.03, 0], [0, 0.1, 0.02], [0, 0.17, 0.03]], 0.012, 10, 10), 0xa4a8aa)
  resin(lever, roundedBox([0.2, 0.034, 0.04], 0.015), 0x141618, [0, 0.18, 0.032])
  lever.position.set(-0.72, 0.92, 0.55)
  cab.add(lever)
  // 受話器と、渦を巻いたコード
  const phone = new Group()
  resin(phone, roundedBox([0.07, 0.03, 0.24], 0.012), 0x1a1d1f, [0, 0.05, 0])
  for (const z of [-0.09, 0.09]) resin(phone, roundedBox([0.075, 0.05, 0.065], 0.016), 0x1a1d1f, [0, 0.032, z])
  resin(phone, pipe(Array.from({ length: 90 }, (_, i): Vec3 => [0.05 + i * 0.0014 + Math.sin(i * 1.4) * 0.011, 0.02 + Math.cos(i * 1.4) * 0.011, 0.1]), 0.0028, 180, 5), 0x16181a)
  phone.position.set(0.52, 0.92, 0.55)
  phone.rotation.y = 0.2
  cab.add(phone)
  const cap = createDriverCap(library)
  cap.position.set(0.24, 0.925, 0.6)
  cap.rotation.y = Math.PI - 0.5
  cab.add(cap)
  // 右の柱の、注意書きと非常の把手
  const note = createPicture(200, 300, 317, (ctx, w, h) => {
    ctx.fillStyle = '#a8a89c'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#26303a'
    ctx.textAlign = 'center'
    ctx.font = `800 36px ${JP_FONT}`
    ;['出発', '進行', '指差', '確認'].forEach((line, i) => ctx.fillText(line, w / 2, 62 + i * 64))
  })
  addMesh(cab, new PlaneGeometry(0.095, 0.14), new MeshStandardNodeMaterial({ map: note, roughness: 0.8 }), [0.59, 1.72, 0.086])
  addMesh(cab, new BoxGeometry(2.5, 0.06, 0.02), dark, [0, 0.95, 0.088])
  return cab
}

/** 定年の祝いの花束。原点は握る所で、花は +Y に開く。 */
export function createBouquet(): Group {
  const bouquet = new Group()
  const random = createRandom(318)
  const relief = createRelief(319)
  const [petal, leaf] = [brush(0.75), brush(0.7)]
  const wrap = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.6, side: DoubleSide })
  const rose = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.75, side: DoubleSide })
  // 重ねた包み紙と、結んだ帯
  for (const [turn, tone, size] of [[0, 0xa8a496, 1], [0.7, 0x8a5a62, 0.93]] as const) {
    addMesh(bouquet, tinted(sheet(60, 12, [1, 0.4], 1, (u, v) => {
      const a = u * Math.PI * 2 + turn
      const r = (0.024 + 0.115 * v ** 1.25) * size * (1 + 0.1 * v * Math.sin(a * 7 + turn))
      return [Math.sin(a) * r, -0.06 + v * (0.3 + 0.035 * Math.sin(a * 3 + turn)), Math.cos(a) * r * 0.86]
    }), (x, y, z) => new Color(tone).multiplyScalar(0.86 + 0.16 * relief(x * 30, z * 30 + y * 12))), wrap)
  }
  petal(bouquet, new TorusGeometry(0.031, 0.008, 8, 30).rotateX(Math.PI / 2), 0x9a7a34, [0, 0.005, 0])
  for (const s of [-1, 1]) petal(bouquet, pipe([[0, 0.005, 0.036], [s * 0.035, 0.022, 0.05], [s * 0.045, -0.002, 0.052], [0, 0.005, 0.04], [s * 0.03, -0.07, 0.05]], 0.0055, 24, 6), 0x9a7a34)
  // 花: 薔薇のように巻いた物と、小さな白い花
  const tones = [0xb04a3c, 0xc88a4a, 0xb86a78, 0xb8a44c, 0xa83c4a]
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4
    const r = 0.033 * Math.sqrt(i)
    const [x, y, z] = [Math.sin(a) * r, 0.302 - r * 0.42, Math.cos(a) * r * 0.86]
    const size = 0.026 + random() * 0.004
    const tone = new Color(tones[(i * 3) % tones.length])
    // 渦の外側ほど低く開く。縁は明るく、花びらの奥は暗く塗り、巻いた形を見せる
    const spin = random() * 6.283
    addMesh(bouquet, tinted(sheet(64, 4, [0.2, 0.05], 1, (u, v) => {
      const turn = spin + u * 21
      const wave = 1 + 0.07 * Math.sin(turn * 2.6)
      const spread = size * (0.1 + 0.95 * u) * (1 + 0.4 * u * v) * wave
      return [x + Math.sin(turn) * spread, y + size * ((v - 1) * 0.95 + 0.5 - 0.62 * u ** 2), z + Math.cos(turn) * spread]
    }), (px, py, pz) => {
      const out = Math.min(1, Math.hypot(px - x, pz - z) / size)
      const rim = (py - y) / size + 0.62 * out ** 2 + 0.45
      return tone.clone().multiplyScalar(0.22 + 0.9 * Math.max(0, Math.min(1, rim)) ** 1.6)
    }), rose)
    // 花びらの隙間から、下の葉や包み紙が透けて見えないようにする
    petal(bouquet, new SphereGeometry(size * 0.98, 14, 8).scale(1, 0.75, 1), tone.clone().multiplyScalar(0.3), [x, y - size * 0.86, z])
  }
  for (let i = 0; i < 46; i++) {
    const [a, r] = [random() * 6.283, 0.05 + random() * 0.085]
    const at: Vec3 = [Math.sin(a) * r, 0.282 - r * 0.32 + random() * 0.03, Math.cos(a) * r * 0.86]
    if (i % 2) petal(bouquet, new SphereGeometry(0.0065, 7, 5), 0xb4b2a4, at)
    else leaf(bouquet, new SphereGeometry(1, 8, 5).scale(0.013, 0.003, 0.03), new Color(0x3a5c34).multiplyScalar(0.7 + random() * 0.5), at, [0.5 + random() * 0.5, a, 0])
  }
  return bouquet
}
