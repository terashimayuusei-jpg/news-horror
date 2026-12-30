import { Color, CylinderGeometry, Group, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry } from 'three/webgpu'
import { roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, glow, type SurfaceLibrary, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { addSign, createLettering } from './goods.ts'
import { createClothedTable } from './lottery.ts'
import { brush } from './props.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 駅前の交番。赤い丸い灯・ガラスの引き戸・中の机と地図・外の掲示板。正面は +Z、原点は戸口の地面。 */
export function createPoliceBox(library: SurfaceLibrary): Group {
  const box = new Group()
  const [matte, dark, steel] = [brush(0.8), brush(0.4), brush(0.35, 0.6)]
  const [w, d, h] = [4.4, 3.4, 3.1]
  const wall = library.material('plaster', 0xb4aea2)
  // 戸口（幅2m・高さ2.2m）を空けた、正面の壁
  for (const s of [-1, 1]) {
    addMesh(box, worldBox(1.2, h, 0.2, 2.4), wall, [s * 1.6, h / 2, -0.1])
    addMesh(box, worldBox(0.2, h, d, 2.4), wall, [s * (w / 2 - 0.1), h / 2, -d / 2])
  }
  addMesh(box, worldBox(2, h - 2.25, 0.2, 2.4), wall, [0, 2.25 + (h - 2.25) / 2, -0.1])
  addMesh(box, worldBox(w, h, 0.2, 2.4), library.material('interior', 0xa8a698), [0, h / 2, -d])
  addMesh(box, worldBox(w + 0.5, 0.2, d + 0.7, 2), library.material('concrete', 0x8c8a84), [0, h + 0.1, -d / 2 + 0.15])
  addMesh(box, worldBox(w - 0.2, 0.04, d, 1.4), library.material('interior', 0x8c8a80, 0.2), [0, 0.02, -d / 2])
  addMesh(box, worldBox(w - 0.3, 0.05, d - 0.3), library.material('interior', 0xa4a49c), [0, h - 0.28, -d / 2]).castShadow = false
  addMesh(box, worldBox(3, 0.12, 1.3, 1.4), library.material('granite', 0x8c8a86), [0, 0.02, 0.6])
  // 紺の帯に、白い文字
  matte(box, roundedBox([w + 0.1, 0.56, 0.1], 0.015), 0x1c3056, [0, 2.62, 0.04])
  addMesh(box, new PlaneGeometry(2.3, 0.44), glow(0xffffff, 0.4, createLettering([2.3, 0.44], '#1c3056', '#b8bcc0', ['西都駅前交番'])), [-0.72, 2.62, 0.0955])
  addMesh(box, new PlaneGeometry(1.2, 0.32), glow(0xffffff, 0.4, createLettering([1.2, 0.32], '#1c3056', '#b8bcc0', ['KOBAN'])), [1.3, 2.62, 0.0955])
  // 戸の上の、赤い灯
  steel(box, new CylinderGeometry(0.02, 0.02, 0.34, 10).rotateX(Math.PI / 2), 0x7c8084, [0, 3.02, 0.2])
  addMesh(box, new SphereGeometry(0.15, 28, 20), glow(0xd01c14, 1.3), [0, 3.02, 0.42]).castShadow = false
  steel(box, turned([[0.09, 0.15], [0.05, 0.19], [0, 0.2]], 20), 0x7c8084, [0, 3.0, 0.42])
  // ガラスの引き戸。片側だけ開いている
  const pane = new MeshStandardNodeMaterial({ color: 0x8fa4b0, roughness: 0.08, transparent: true, opacity: 0.2 })
  for (const [x, z] of [[-0.52, -0.04], [-0.42, -0.1]] as const) {
    for (const s of [-1, 1]) steel(box, roundedBox([0.05, 2.2, 0.04], 0.006), 0x8c9296, [x + s * 0.48, 1.12, z])
    for (const y of [0.06, 0.9, 2.2]) steel(box, roundedBox([1, 0.06, 0.04], 0.006), 0x8c9296, [x, y, z])
    addMesh(box, new PlaneGeometry(0.92, 2.1), pane, [x, 1.13, z]).castShadow = false
  }
  // 中の机・椅子・地図・時計のない壁
  matte(box, roundedBox([1.6, 0.05, 0.7], 0.01), 0x8a8e8c, [0.1, 0.76, -1.7])
  matte(box, worldBox(1.52, 0.7, 0.04), 0x7a8082, [0.1, 0.38, -1.42])
  dark(box, roundedBox([0.24, 0.07, 0.18], 0.02), 0x2a2c30, [-0.4, 0.82, -1.62])
  matte(box, worldBox(0.3, 0.05, 0.22), 0x3a5272, [0.45, 0.81, -1.62], [0, 0.2, 0])
  addMesh(box, new PlaneGeometry(1.7, 1.15), new MeshStandardNodeMaterial({ roughness: 0.7, map: createPicture(850, 575, 621, (ctx, pw, ph, roll) => {
    ctx.fillStyle = '#a4a690'
    ctx.fillRect(0, 0, pw, ph)
    ctx.strokeStyle = '#c0bca8'
    for (let i = 0; i < 34; i++) {
      ctx.lineWidth = 3 + roll() * 9
      ctx.beginPath()
      if (i % 2) { const x = roll() * pw; ctx.moveTo(x, 0); ctx.lineTo(x + (roll() - 0.5) * 160, ph) }
      else { const y = roll() * ph; ctx.moveTo(0, y); ctx.lineTo(pw, y + (roll() - 0.5) * 120) }
      ctx.stroke()
    }
    ctx.strokeStyle = '#7a94a8'
    ctx.lineWidth = 22
    ctx.beginPath()
    ctx.moveTo(0, ph * 0.72)
    ctx.bezierCurveTo(pw * 0.3, ph * 0.5, pw * 0.6, ph * 0.95, pw, ph * 0.7)
    ctx.stroke()
    ctx.fillStyle = '#2a3440'
    ctx.font = `900 40px ${JP_FONT}`
    ctx.fillText('駅周辺の案内図', 26, 54)
  }) }), [0.1, 1.65, -d + 0.11])
  // 外の掲示板と植え込み
  steel(box, roundedBox([1.02, 0.82, 0.05], 0.01), 0x6c7276, [-1.58, 1.42, 0.03])
  for (const [k, [lines, ground, ink]] of ([[['迷子・落とし物は', '交番へ'], '#a8a48c', '#1c3056'], [['年末は', '戸締まりを確実に'], '#9c5a48', '#c4beb0']] as const).entries()) addSign(box, [-1.82 + k * 0.48, 1.42, 0.06], [0.44, 0.7], lines, ground, ink)
  const random = createRandom(622)
  for (const s of [-1, 1]) {
    matte(box, roundedBox([0.9, 0.34, 0.36], 0.03), 0x8c8478, [s * 1.72, 0.17, 0.42])
    for (let i = 0; i < 60; i++) matte(box, new SphereGeometry(0.05 + random() * 0.035, 6, 5), new Color(0x3c5a34).multiplyScalar(0.6 + random() * 0.6), [s * 1.72 + (random() - 0.5) * 0.8, 0.36 + random() * 0.2, 0.42 + (random() - 0.5) * 0.28])
  }
  return box
}

/** 額に入った表彰状。幅は約0.44m、原点は中央で、正面は +Z。 */
export function createAwardFrame(library: SurfaceLibrary): Group {
  const frame = new Group()
  addMesh(frame, roundedBox([0.46, 0.35, 0.022], 0.006, 0.4), library.material('wood', 0x7a4c2a), [0, 0, -0.012])
  addMesh(frame, new PlaneGeometry(0.4, 0.29), new MeshStandardNodeMaterial({ roughness: 0.5, map: createPicture(800, 580, 623, (ctx, w, h) => {
    ctx.fillStyle = '#b4ac94'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#9a7a34'
    ctx.lineWidth = 10
    ctx.strokeRect(24, 24, w - 48, h - 48)
    ctx.lineWidth = 3
    ctx.strokeRect(40, 40, w - 80, h - 80)
    ctx.fillStyle = '#1c1814'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '900 88px "Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'
    ctx.fillText('表彰状', w / 2, 120)
    ctx.font = '700 34px "Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'
    ;['あなたは 迷子の児童を', 'すみやかに保護されました', 'ここにその功績をたたえます', '西都警察署長'].forEach((line, i) => ctx.fillText(line, w / 2, 224 + i * 74, w * 0.8))
    ctx.strokeStyle = '#a02a20'
    ctx.lineWidth = 5
    ctx.strokeRect(w * 0.76, 414, 66, 66)
  }) }), [0, 0, 0.0005])
  return frame
}

/** 表彰の会場の机。布を掛け、額・盾・花を並べる。原点は床で、正面は +Z。 */
export function createAwardTable(library: SurfaceLibrary): Group {
  const table = createClothedTable(library, [2.2, 0.8, 0.6])
  const [matte, gold] = [brush(0.8), brush(0.34, 0.75)]
  const frame = createAwardFrame(library)
  frame.scale.setScalar(1.25)
  frame.position.set(-0.45, 1.03, 0.02)
  frame.rotation.x = -0.16
  table.add(frame)
  matte(table, roundedBox([0.5, 0.03, 0.14], 0.006), 0x3a2418, [-0.45, 0.815, 0.04])
  // 記念の盾
  matte(table, roundedBox([0.24, 0.32, 0.03], 0.02), 0x4a2416, [0.32, 0.985, 0], [-0.14, 0, 0])
  gold(table, roundedBox([0.18, 0.24, 0.012], 0.012), 0xb08c3c, [0.32, 0.99, 0.02], [-0.14, 0, 0])
  addSign(table, [0.32, 0.995, 0.0275], [0.13, 0.06], ['表彰'], '#a88a48', '#2a1a10', -0.14)
  matte(table, roundedBox([0.28, 0.03, 0.12], 0.008), 0x3a2012, [0.32, 0.815, 0.02])
  // 紅白の胸章を載せた盆
  gold(table, new CylinderGeometry(0.13, 0.11, 0.018, 36), 0x8a7440, [0.78, 0.81, 0.08])
  for (let i = 0; i < 18; i++) matte(table, roundedBox([0.03, 0.01, 0.022], 0.004), i % 2 ? 0xa8242c : 0xb4aea2, [0.78 + Math.cos(i * 0.349) * 0.05, 0.83, 0.08 - Math.sin(i * 0.349) * 0.05], [0.3, i * 0.349, 0])
  return table
}

/** 警察署の壁に掛けた旗。原点は上端の中央。 */
export function createStationFlag(): Group {
  const flag = new Group()
  const [matte, gold] = [brush(0.85), brush(0.34, 0.75)]
  gold(flag, new CylinderGeometry(0.014, 0.014, 1.5, 14).rotateZ(Math.PI / 2), 0xa8883c)
  for (const s of [-1, 1]) gold(flag, new SphereGeometry(0.03, 16, 12), 0xa8883c, [s * 0.76, 0, 0])
  matte(flag, sheet(30, 20, [1, 1], 1, (u, v) => [(u - 0.5) * 1.4, -0.02 - (1 - v) * 0.95, 0.02 * Math.sin(u * 16) * (1.2 - v)]), (x, y) => {
    const star = Math.hypot(x, y + 0.48)
    return new Color(y < -0.92 ? 0xa8883c : star < 0.2 && star > 0.14 ? 0xa8883c : 0x243c6c)
  })
  return flag
}
