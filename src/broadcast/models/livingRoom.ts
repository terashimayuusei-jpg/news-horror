import { CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry, TorusGeometry } from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, glow, loft, mergeStatic, type Ring, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { brush } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 燃焼筒が赤く灼ける、丸い石油ストーブ。原点は床。lit を false にすると、火の消えた、煤けた姿になる。 */
export function createStove(lit = true): Group {
  const object = new Group()
  const enamel = brush(0.32)
  const steel = brush(0.35, 0.6)
  enamel(object, turned([[0, 0.02], [0.3, 0.02], [0.31, 0.035], [0.305, 0.055], [0.285, 0.07], [0.28, 0.2], [0.265, 0.232], [0.2, 0.245], [0.17, 0.235]], 56), (_, y) => new Color(y < 0.06 ? 0x3a3c3e : lit ? 0xe2dccb : 0x5c564c))
  steel(object, turned([[0.165, 0.235], [0.16, 0.255], [0.13, 0.262], [0.13, 0.28]], 48), 0x4a4d50)
  // 赤く灼けた燃焼筒。細かい穴の開いた金網で、上ほど明るい
  const mesh = !lit ? new MeshStandardNodeMaterial({ color: 0x17130f, roughness: 0.9 }) : glow(0xffffff, 1.15, createPicture(512, 256, 6, (ctx, w, h) => {
    const heat = ctx.createLinearGradient(0, h, 0, 0)
    heat.addColorStop(0, '#5a1206')
    heat.addColorStop(0.3, '#c23c0c')
    heat.addColorStop(0.75, '#f0701c')
    heat.addColorStop(1, '#ff9a3c')
    ctx.fillStyle = heat
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(40, 6, 0, 0.62)'
    for (let y = 0; y < 22; y++) for (let x = 0; x < 44; x++) ctx.fillRect(x * (w / 44) + (y % 2) * 6, y * (h / 22), 5, 6)
    ctx.fillRect(0, h * 0.5, w, 5)
  }))
  addMesh(object, new CylinderGeometry(0.112, 0.112, 0.25, 40, 1, true), mesh, [0, 0.4, 0]).castShadow = false
  steel(object, turned([[0.118, 0.52], [0.118, 0.535], [0.06, 0.548], [0, 0.55]], 40), 0x6a4a3a)
  // 天板と、やかんを置く輪
  enamel(object, turned([[0, 0.592], [0.2, 0.592], [0.212, 0.6], [0.212, 0.612], [0.2, 0.618], [0, 0.614]], 56), lit ? 0xd8d2c2 : 0x3c3832)
  for (const r of [0.07, 0.13]) steel(object, new TorusGeometry(r, 0.003, 6, 40), 0x8a8c8e, [0, 0.617, 0], [Math.PI / 2, 0, 0])
  // 囲いの網。前は開き戸で、取っ手が付く
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2
    steel(object, new CylinderGeometry(0.0035, 0.0035, 0.37, 6), 0xb4b8ba, [Math.sin(a) * 0.215, 0.415, Math.cos(a) * 0.215])
  }
  for (const y of [0.24, 0.33, 0.415, 0.5, 0.592]) steel(object, new TorusGeometry(0.215, 0.0045, 6, 56), 0xb4b8ba, [0, y, 0], [Math.PI / 2, 0, 0])
  for (const s of [-1, 1]) {
    steel(object, new CylinderGeometry(0.007, 0.007, 0.38, 10), 0x9a9ea0, [s * 0.215, 0.415, 0])
    steel(object, pipe([[s * 0.215, 0.6, 0], [s * 0.23, 0.68, 0], [s * 0.17, 0.77, 0], [0, 0.8, 0]], 0.005, 14, 7), 0x9a9ea0, undefined, [-0.9, 0, 0]).position.set(0, 0.23, 0.47)
  }
  // 火力のつまみ・目盛り・油量の窓
  enamel(object, turned([[0, 0.03], [0.02, 0.03], [0.026, 0.024], [0.03, 0], [0.033, -0.01]], 28), 0x26282a, [0, 0.135, 0.285], [Math.PI / 2, 0, 0])
  enamel(object, worldBox(0.004, 0.02, 0.004), 0xe8e4d8, [0, 0.148, 0.316])
  enamel(object, new TorusGeometry(0.043, 0.002, 6, 36, Math.PI * 1.4), 0xb03a20, [0, 0.135, 0.2835], [0, 0, -0.63])
  enamel(object, roundedBox([0.05, 0.022, 0.006], 0.002), 0x26282a, [0.13, 0.14, 0.25], [0, 0.48, 0])
  enamel(object, roundedBox([0.024, 0.012, 0.004], 0.001), 0xc83020, [0.131, 0.14, 0.253], [0, 0.48, 0])
  return object
}

/** やかん。原点は底の中央、注ぎ口は +X。 */
export function createKettlePot(): Group {
  const kettle = new Group()
  const [steel, black] = [brush(0.24, 0.75), brush(0.5)]
  steel(kettle, turned([[0, 0], [0.1, 0], [0.112, 0.008], [0.118, 0.04], [0.11, 0.085], [0.082, 0.118], [0.052, 0.128], [0.052, 0.134], [0.046, 0.142], [0.02, 0.15], [0, 0.151]], 40), 0xb8bcbe)
  black(kettle, new SphereGeometry(0.013, 16, 12), 0x17191b, [0, 0.162, 0])
  steel(kettle, loft([[0.09, 0.045, 0.024], [0.135, 0.075, 0.018], [0.165, 0.115, 0.013], [0.182, 0.13, 0.012]].map(([x, y, r]): Ring => ({ center: [x, y, 0], rx: r, rz: r })), 0.4, 0, 16), 0xb0b4b6)
  black(kettle, pipe([[-0.085, 0.11, 0], [-0.075, 0.2, 0], [0, 0.235, 0], [0.075, 0.2, 0], [0.085, 0.11, 0]], 0.008, 24, 8), 0x1c1e20)
  mergeStatic(kettle)
  return kettle
}

/** 居間の窓。左右の2枚のガラス戸。中心は、床からの高さ y に置く */
export const PANES = { x: -0.15, y: 1.5, width: 1.72, height: 1.3 } as const

/** 夜の居間。窓・カーテン・壁・床。窓の壁は z = 0、部屋の側が +Z で、原点は床。 */
export function createLivingRoom(library: SurfaceLibrary): Group {
  const room = new Group()
  addMesh(room, worldBox(9, 0.1, 8, 1.4), library.material('wood', 0xa07c56), [0, -0.05, 3.4])
  const wall = library.material('interior', 0xa39a86)
  const { x: cx, y: cy, width, height } = PANES
  const [left, right, low, high] = [cx - width / 2, cx + width / 2, cy - height / 2, cy + height / 2]
  addMesh(room, worldBox(left + 3, 2.6, 0.12, 2.4), wall, [(left - 3) / 2, 1.3, -0.06])
  addMesh(room, worldBox(3 - right, 2.6, 0.12, 2.4), wall, [(right + 3) / 2, 1.3, -0.06])
  addMesh(room, worldBox(width, low, 0.12, 2.4), wall, [cx, low / 2, -0.06])
  addMesh(room, worldBox(width, 2.6 - high, 0.12, 2.4), wall, [cx, (2.6 + high) / 2, -0.06])
  for (const s of [-1, 1]) addMesh(room, worldBox(0.1, 2.6, 8, 2.4), wall, [s * 3, 1.3, 3.4])
  addMesh(room, worldBox(9, 0.08, 8, 2.4), library.material('interior', 0x8f897c), [0, 2.64, 3.4]).castShadow = false
  const trim = library.material('wood', 0x6e4c32)
  addMesh(room, worldBox(6, 0.09, 0.02, 1.2), trim, [0, 0.045, 0.01])
  // 窓枠と、2枚の戸の框・召し合わせの錠
  const alloy = library.material('paintedMetal', 0x7f8688, 0.6)
  for (const s of [-1, 1]) {
    addMesh(room, roundedBox([0.06, height + 0.12, 0.17], 0.008, 0.9, true), trim, [cx + s * (width / 2 + 0.03), cy, -0.03])
    addMesh(room, roundedBox([width + 0.12, 0.06, 0.2], 0.008, 0.9), trim, [cx, cy + s * (height / 2 + 0.03), -0.02])
    const [middle, half] = [cx + (s * width) / 4, width / 4 + 0.012]
    const z = s < 0 ? -0.075 : -0.045
    for (const t of [-1, 1]) {
      addMesh(room, worldBox(0.036, height, 0.026), alloy, [middle + t * (half - 0.018), cy, z])
      addMesh(room, worldBox(half * 2, 0.042, 0.026), alloy, [middle, cy + t * (height / 2 - 0.021), z])
    }
  }
  addMesh(room, roundedBox([0.05, 0.028, 0.024], 0.006), alloy, [cx, cy - 0.08, -0.028])
  // カーテンレールと、左右に寄せて束ねたカーテン
  addMesh(room, new CylinderGeometry(0.014, 0.014, width + 0.7, 14).rotateZ(Math.PI / 2), trim, [cx, high + 0.17, 0.1])
  const cloth = library.material('cloth', 0x6d7a63).clone()
  cloth.side = DoubleSide
  for (const s of [-1, 1]) {
    addMesh(room, sheet(64, 30, [1.4, 1.75], 0.5, (u, v) => {
      const y = high + 0.15 - (1 - v) * 1.72
      const tie = Math.exp(-(((y - 1.12) / 0.2) ** 2))
      const wide = 0.33 * (1 - 0.5 * tie)
      return [cx + s * (width / 2 + 0.13 + 0.05 * tie) + (u - 0.5) * wide * s, y, 0.1 + 0.032 * Math.sin(u * 44 + Math.sin(v * 5) * 0.7) * (1 - 0.45 * tie)]
    }), cloth)
    addMesh(room, new TorusGeometry(0.088, 0.012, 6, 30).scale(1, 1, 0.55).rotateX(Math.PI / 2), trim, [cx + s * (width / 2 + 0.18), 1.12, 0.1])
  }
  // 窓の外の、向かいの家並みと街灯
  const night = createPicture(1024, 768, 81, (ctx, w, h, random) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#141d30')
    sky.addColorStop(1, '#33405a')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 7; i++) {
      const [x, wide, top] = [i * 155 - 30 + random() * 40, 120 + random() * 70, h * (0.46 + random() * 0.14)]
      ctx.fillStyle = ['#10151f', '#151b26', '#0e121a'][i % 3]
      ctx.beginPath()
      ctx.moveTo(x, h)
      ctx.lineTo(x, top + 34)
      ctx.lineTo(x + wide / 2, top)
      ctx.lineTo(x + wide, top + 34)
      ctx.lineTo(x + wide, h)
      ctx.fill()
      if (random() < 0.6) {
        // 曇ったガラス越しなので、灯は滲んで見える
        const [wx, wy, level] = [x + wide * 0.4, top + 76, 0.35 + random() * 0.4]
        const lit = ctx.createRadialGradient(wx, wy, 6, wx, wy, 46)
        lit.addColorStop(0, `rgba(255, 206, 138, ${level})`)
        lit.addColorStop(0.4, `rgba(255, 200, 130, ${level * 0.45})`)
        lit.addColorStop(1, 'rgba(255, 196, 126, 0)')
        ctx.fillStyle = lit
        ctx.fillRect(wx - 46, wy - 46, 92, 92)
      }
    }
    for (const [x, y] of [[250, 330], [810, 360]] as const) {
      const lamp = ctx.createRadialGradient(x, y, 0, x, y, 130)
      lamp.addColorStop(0, 'rgba(255, 226, 176, 0.95)')
      lamp.addColorStop(0.1, 'rgba(255, 214, 150, 0.4)')
      lamp.addColorStop(1, 'rgba(255, 200, 130, 0)')
      ctx.fillStyle = lamp
      ctx.fillRect(x - 130, y - 130, 260, 260)
    }
  })
  addMesh(room, new PlaneGeometry(4.4, 3.3), new MeshBasicNodeMaterial({ map: night }), [cx, cy + 0.1, -1.2]).castShadow = false
  // コンセントと、差したままの電源コード
  const paint = brush(0.5)
  paint(room, roundedBox([0.075, 0.12, 0.008], 0.003), 0xa8a498, [1.02, 0.32, 0.005])
  for (const y of [0.29, 0.345]) for (const s of [-1, 1]) paint(room, worldBox(0.003, 0.012, 0.002), 0x1c1c1c, [1.02 + s * 0.006, y, 0.0095])
  return room
}

/** 壁に掛けた、丸い湿度計。針は50%の辺りを指す。原点は文字盤の中央。 */
export function createHygrometer(): Group {
  const meter = new Group()
  const wood = brush(0.45)
  wood(meter, turned([[0, 0], [0.128, 0], [0.135, 0.008], [0.132, 0.03], [0.118, 0.036], [0.114, 0.022], [0, 0.022]], 56).rotateX(Math.PI / 2), 0x6a4426)
  const dial = createPicture(640, 640, 82, (ctx, w, h) => {
    ctx.fillStyle = '#b4ae9c'
    ctx.fillRect(0, 0, w, h)
    ctx.translate(w / 2, h / 2)
    const at = (percent: number): number => ((percent - 50) / 100) * Math.PI * 1.5 - Math.PI / 2
    for (const [from, to, tint] of [[0, 40, '#b88a3c'], [40, 60, '#5c8a52'], [60, 100, '#4a7296']] as const) {
      ctx.strokeStyle = tint
      ctx.lineWidth = 34
      ctx.beginPath()
      ctx.arc(0, 0, 252, at(from), at(to))
      ctx.stroke()
    }
    ctx.fillStyle = '#23201c'
    ctx.strokeStyle = '#23201c'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let p = 0; p <= 100; p += 5) {
      const [c, s, long] = [Math.cos(at(p)), Math.sin(at(p)), p % 10 ? 18 : 34]
      ctx.lineWidth = p % 10 ? 3 : 6
      ctx.beginPath()
      ctx.moveTo(c * 226, s * 226)
      ctx.lineTo(c * (226 - long), s * (226 - long))
      ctx.stroke()
      if (p % 20 === 0) {
        ctx.font = `800 46px ${JP_FONT}`
        ctx.fillText(String(p), c * 156, s * 156)
      }
    }
    ctx.font = `800 44px ${JP_FONT}`
    ctx.fillText('湿度 %', 0, 196)
    for (const [text, p] of [['乾燥', 14], ['適湿', 50], ['多湿', 86]] as const) {
      ctx.save()
      ctx.translate(Math.cos(at(p)) * 252, Math.sin(at(p)) * 252)
      ctx.rotate(at(p) + Math.PI / 2)
      ctx.fillStyle = '#e8e2d0'
      ctx.font = `800 27px ${JP_FONT}`
      ctx.fillText(text, 0, 0)
      ctx.restore()
    }
  })
  const face = new CircleGeometry(0.114, 48)
  addMesh(meter, face, new MeshStandardNodeMaterial({ map: dial, roughness: 0.9 }), [0, 0, 0.0235]).castShadow = false
  const hand = brush(0.4)
  hand(meter, worldBox(0.0035, 0.088, 0.002).translate(0, 0.034, 0), 0x8c1c14, [0, 0, 0.028], [0, 0, -0.1])
  hand(meter, turned([[0.008, 0], [0.008, 0.005], [0, 0.007]], 18).rotateX(Math.PI / 2), 0x2a241c, [0, 0, 0.026])
  return meter
}

/** 蒸気の出る、丸い加湿器。原点は底の中央。吹き出し口の高さは HUMIDIFIER_TOP。 */
export const HUMIDIFIER_TOP = 0.3
export function createHumidifier(): Group {
  const unit = new Group()
  const [shell, dark] = [brush(0.35), brush(0.5)]
  shell(unit, turned([[0, 0], [0.085, 0], [0.098, 0.01], [0.112, 0.06], [0.114, 0.12], [0.1, 0.2], [0.07, 0.262], [0.04, 0.286], [0.03, 0.3], [0.022, 0.3], [0.02, 0.285], [0, 0.284]], 48), (_x, y) => new Color(y < 0.085 ? 0x5f6e66 : 0xa9a99f))
  dark(unit, new TorusGeometry(0.113, 0.0022, 6, 56), 0x3c423f, [0, 0.086, 0], [Math.PI / 2, 0, 0])
  dark(unit, turned([[0, 0.004], [0.014, 0.003], [0.016, 0]], 20).rotateX(Math.PI / 2), 0x23282a, [0, 0.045, 0.107], [0.18, 0, 0])
  addMesh(unit, new SphereGeometry(0.0035, 10, 8), glow(0x6fd08a, 0.9), [0.03, 0.045, 0.105])
  return unit
}

/** 窓の下の低い棚。原点は床で、壁が z = 0。 */
export function createLowShelf(library: SurfaceLibrary, [w, h, d]: Vec3): Group {
  const shelf = new Group()
  const wood = library.material('wood', 0x8d6642)
  addMesh(shelf, roundedBox([w, 0.028, d], 0.005, 0.9), wood, [0, h - 0.014, d / 2])
  addMesh(shelf, roundedBox([w - 0.03, 0.022, d - 0.02], 0.004, 0.9), wood, [0, 0.07, d / 2])
  for (const x of [-w / 2 + 0.013, -w / 6, w / 6, w / 2 - 0.013]) addMesh(shelf, roundedBox([0.024, h - 0.03, d - 0.01], 0.004, 0.9, true), wood, [x, (h - 0.03) / 2, d / 2])
  addMesh(shelf, worldBox(w, h, 0.012), library.material('wood', 0x5c4028), [0, h / 2, 0.008])
  const random = createRandom(83)
  const matte = brush(0.7)
  const covers = [0x7a3a30, 0x3a5670, 0x54704a, 0x9a8a5c, 0x54485e, 0x8a8478]
  for (const [i, from] of [-w / 2 + 0.05, w / 6 + 0.035].entries()) {
    for (let x = from, k = 0; k < 11 + i * 2; k++) {
      const [thick, tall] = [0.014 + random() * 0.018, 0.2 + random() * 0.07]
      matte(shelf, roundedBox([thick, tall, 0.16], 0.002), covers[Math.floor(random() * covers.length)], [x + thick / 2, 0.081 + tall / 2, d - 0.1])
      x += thick + 0.0015
    }
  }
  for (let k = 0; k < 3; k++) matte(shelf, roundedBox([0.24 - k * 0.03, 0.07, 0.2], 0.012), [0x7c6a50, 0x8a8478, 0x5c6a60][k], [0, 0.116 + k * 0.071, d - 0.13], [0, k * 0.07, 0])
  return shelf
}

/** 室内に干した、濡れたタオル。長さは X 方向、原点は竿の中央。 */
export function createDryingRail(library: SurfaceLibrary, length: number): Group {
  const rail = new Group()
  const steel = library.material('paintedMetal', 0x9aa0a2, 0.8)
  addMesh(rail, new CylinderGeometry(0.011, 0.011, length, 12).rotateZ(Math.PI / 2), steel)
  for (const s of [-1, 1]) {
    addMesh(rail, new CylinderGeometry(0.01, 0.01, 1.42, 12), steel, [(s * length) / 2, -0.71, 0])
    addMesh(rail, new CylinderGeometry(0.01, 0.01, 0.46, 12).rotateX(Math.PI / 2), steel, [(s * length) / 2, -1.41, 0])
  }
  const tones = [0x7d8ea0, 0xa89c88, 0x8f6a62]
  for (const [i, tone] of tones.entries()) {
    const cloth = library.material('cloth', tone).clone()
    cloth.side = DoubleSide
    const [x, wide, drop] = [(i - 1) * length * 0.31, length * 0.27, 0.56 + (i % 2) * 0.1]
    addMesh(rail, sheet(26, 34, [wide, drop * 2], 0.34, (u, v) => {
      // 竿に掛かって、前後へ垂れる
      const along = (v - 0.46) * drop * 2
      const over = Math.min(Math.abs(along) / 0.022, 1)
      const sway = 0.008 * Math.sin(u * 13 + i * 2) * Math.min(Math.abs(along) * 3, 1)
      return [x + (u - 0.5) * wide * (1 - 0.05 * Math.abs(along)), 0.014 - Math.max(Math.abs(along) - 0.018, 0) + 0.004 * Math.sin(u * 9 + i) * over, Math.sign(along) * 0.016 * over + sway]
    }), cloth)
  }
  return rail
}

/** 布団を掛けたこたつと、籠のみかん。原点は床。 */
export function createKotatsu(library: SurfaceLibrary): Group {
  const kotatsu = new Group()
  const quilt = library.material('cloth', 0x86505a)
  const [half, height] = [0.52, 0.37]
  const relief = createRelief(84)
  addMesh(kotatsu, sheet(96, 14, [4.6, 0.9], 0.6, (u, v) => {
    const a = u * Math.PI * 2
    const [c, s] = [Math.cos(a), Math.sin(a)]
    // 角の丸い四角のまま、裾へ広がる
    const square = (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** -0.2
    const out = half * 0.98 + (1 - v) ** 1.5 * 0.42
    const fold = 0.03 * Math.sin(a * 16 + relief(a * 2, 1) * 2) * (1 - v) * 1.3
    return [s * square * (out + fold), 0.012 + v * (height - 0.02), c * square * (out + fold)]
  }), quilt)
  addMesh(kotatsu, roundedBox([half * 2 + 0.08, 0.035, half * 2 + 0.08], 0.014, 1), library.material('wood', 0x7a5233), [0, height + 0.012, 0])
  const [weave, peel] = [brush(0.8), brush(0.5)]
  const top = height + 0.03
  weave(kotatsu, turned([[0, 0.004], [0.09, 0], [0.13, 0.03], [0.145, 0.06], [0.138, 0.062], [0.12, 0.03], [0, 0.012]], 36), (x, y, z) => new Color(0x8a6238).multiplyScalar(0.75 + 0.35 * Math.abs(Math.sin(Math.atan2(z, x) * 22 + (y > 0.03 ? 1.5 : 0)))), [0.1, top, 0.02])
  for (const [i, [x, y, z]] of ([[0.05, 0.05, 0], [0.13, 0.05, -0.04], [0.15, 0.05, 0.05], [0.07, 0.05, 0.08], [0.1, 0.1, 0.03]] as const).entries()) {
    peel(kotatsu, new SphereGeometry(0.04, 20, 14).scale(1, 0.8, 1), (px, py, pz) => new Color(0xc4661a).multiplyScalar(0.88 + 0.16 * relief(px * 300 + i * 9, py * 300 + pz * 260)), [x, top + y, z], [i, i * 2, 0])
    peel(kotatsu, new SphereGeometry(0.005, 8, 6).scale(1, 0.5, 1), 0x5a6a34, [x, top + y + 0.032, z])
  }
  const glaze = brush(0.3)
  glaze(kotatsu, turned([[0, 0.003], [0.022, 0.001], [0.03, 0.02], [0.032, 0.07], [0.029, 0.07], [0.027, 0.056], [0, 0.055]], 24), (_x, y) => new Color(y > 0.054 && y < 0.058 ? 0x6a7a34 : 0x5c6c74), [-0.2, top, 0.14])
  // 畳んだ新聞とリモコン
  const flat = brush(0.85)
  for (let k = 0; k < 3; k++) flat(kotatsu, roundedBox([0.27, 0.004, 0.2], 0.001), k % 2 ? 0x8a877c : 0x9a968a, [-0.24, top + 0.003 + k * 0.0042, -0.2], [0, 0.3 + k * 0.01, 0])
  flat(kotatsu, roundedBox([0.045, 0.018, 0.16], 0.005), 0x25282b, [-0.02, top + 0.01, 0.3], [0, 0.5, 0])
  return kotatsu
}
