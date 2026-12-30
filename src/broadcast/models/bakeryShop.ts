import { CapsuleGeometry, Color, CylinderGeometry, DoubleSide, Group, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry } from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet } from '../../scene/shapes.ts'
import { addMesh, glow, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { addSign, type Bread, createLettering } from './goods.ts'
import { brush } from './props.ts'

/** 通りに面したパン店。大きな窓から、棚に並んだパンと灯が見える。正面は +Z、原点は間口の中央の地面。間口は 5.4m。 */
export function createBakeryFront(library: SurfaceLibrary): Group {
  const front = new Group()
  const random = createRandom(701)
  const [matte, steel] = [brush(0.85), brush(0.35, 0.6)]
  const [w, h, d] = [5.4, 5.6, 4]
  const brick = library.material('brick', 0xb08a74)
  const wood = library.material('wood', 0x6c4630)
  // 1階は、窓（x -2.3〜0.5）と戸口（x 0.9〜1.9）を空ける
  addMesh(front, worldBox(w, h - 2.7, d, 1.6), brick, [0, 2.7 + (h - 2.7) / 2, -d / 2])
  for (const [x0, x1] of [[-2.7, -2.3], [0.5, 0.9], [1.9, 2.7]] as const) addMesh(front, worldBox(x1 - x0, 2.7, 0.24, 1.6), brick, [(x0 + x1) / 2, 1.35, -0.12])
  addMesh(front, worldBox(2.8, 0.62, 0.24, 1.6), brick, [-0.9, 0.31, -0.12])
  for (const s of [-1, 1]) addMesh(front, worldBox(0.2, 2.7, d, 1.6), brick, [s * (w / 2 - 0.1), 1.35, -d / 2])
  addMesh(front, worldBox(w, 2.7, 0.1, 2.4), library.material('interior', 0xb49a78), [0, 1.35, -3.2])
  addMesh(front, worldBox(w, 0.06, 3.2, 1.2), wood, [0, 0.02, -1.6])
  addMesh(front, worldBox(w, 0.08, 3.2), library.material('interior', 0xb0a48c), [0, 2.66, -1.6]).castShadow = false
  // 窓と戸の枠
  for (const [x, y, sx, sy] of [[-0.9, 0.66, 2.9, 0.08], [-0.9, 2.56, 2.9, 0.1], [-2.3, 1.6, 0.08, 1.98], [0.5, 1.6, 0.08, 1.98], [-0.9, 1.6, 0.05, 1.9], [0.9, 1.25, 0.08, 2.5], [1.9, 1.25, 0.08, 2.5], [1.4, 2.5, 1.08, 0.1]] as const) addMesh(front, roundedBox([sx, sy, 0.12], 0.01, 1.2, sy > sx), wood, [x, y, 0])
  const glass = new MeshStandardNodeMaterial({ color: 0xa4b4b8, roughness: 0.06, transparent: true, opacity: 0.12 })
  addMesh(front, new PlaneGeometry(2.8, 1.9), glass, [-0.9, 1.6, -0.02]).castShadow = false
  // 開いた扉
  const door = new Group()
  for (const x of [0.04, 0.88]) addMesh(door, roundedBox([0.09, 2.36, 0.05], 0.01, 1.2, true), wood, [x, 1.2, 0])
  for (const y of [0.16, 1, 2.34]) addMesh(door, roundedBox([0.9, y < 0.2 ? 0.26 : 0.09, 0.05], 0.01, 1.2), wood, [0.46, y, 0])
  addMesh(door, new PlaneGeometry(0.8, 2.1), glass, [0.46, 1.2, 0]).castShadow = false
  door.position.set(1.88, 0, 0.02)
  door.rotation.y = -0.4
  front.add(door)
  // 看板と縞の日よけ
  addMesh(front, roundedBox([4.6, 0.6, 0.1], 0.015, 1.4), wood, [-0.1, 3.5, 0.06])
  addMesh(front, new PlaneGeometry(4.1, 0.46), glow(0xffffff, 0.55, createLettering([4.1, 0.46], '#6a4630', '#c8b490', ['こむぎ堂 パン工房'])), [-0.1, 3.5, 0.116])
  const stripes = createPicture(512, 64, 702, (ctx, pw, ph) => {
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = i % 2 ? '#a89c84' : '#7a2c22'
      ctx.fillRect((i * pw) / 14, 0, pw / 14 + 1, ph)
    }
  })
  addMesh(front, sheet(36, 6, [1, 1], 1, (u, v) => [(u - 0.5) * 4.9 - 0.1, v < 0.17 ? 2.5 + v * 0.7 : 2.62 + (v - 0.17) * 0.62, 1.12 - Math.max(0, v - 0.17) * 1.32 + 0.01 * Math.sin(u * 50) * (1 - v)]), new MeshStandardNodeMaterial({ map: stripes, roughness: 0.85, side: DoubleSide }))
  // 2階の窓と、窓辺の花の箱
  for (const x of [-1.5, 1.3]) {
    addMesh(front, new PlaneGeometry(1.1, 1), glow(0xffd8a0, 0.35), [x, 4.55, 0.012]).castShadow = false
    for (const [dx, dy, sx, sy] of [[0, 0.52, 1.24, 0.08], [0, -0.52, 1.24, 0.08], [-0.58, 0, 0.08, 1.1], [0.58, 0, 0.08, 1.1], [0, 0, 0.05, 1]] as const) addMesh(front, worldBox(sx, sy, 0.08, 1.2), wood, [x + dx, 4.55 + dy, 0.03])
    matte(front, roundedBox([1.2, 0.18, 0.2], 0.02), 0x5a3a28, [x, 3.98, 0.12])
    for (let i = 0; i < 34; i++) matte(front, new SphereGeometry(0.035 + random() * 0.03, 6, 5), i % 4 ? new Color(0x3c5a34).multiplyScalar(0.6 + random() * 0.6) : 0xa04a5a, [x + (random() - 0.5) * 1.1, 4.1 + random() * 0.12, 0.14 + (random() - 0.5) * 0.14])
  }
  // 窓辺の棚に並んだパン。遠目なので、丸い山だけを作る
  for (let row = 0; row < 3; row++) {
    const y = 0.74 + row * 0.42
    addMesh(front, roundedBox([2.7, 0.03, 0.4], 0.008, 0.9), wood, [-0.9, y, -0.5 - row * 0.16])
    for (let i = 0; i < 15; i++) matte(front, new SphereGeometry(1, 14, 9).scale(0.07 + random() * 0.012, 0.05, 0.065), new Color(0xc48a44).lerp(new Color(0x8a4c1c), random() * 0.7), [-2.12 + i * 0.176, y + 0.045, -0.46 - row * 0.16 + (i % 2) * 0.05])
  }
  for (const x of [-1.8, -0.6, 0.4, 1.6]) {
    steel(front, new CylinderGeometry(0.005, 0.005, 0.5, 5), 0x2a2624, [x, 2.4, -1.4])
    addMesh(front, new SphereGeometry(0.075, 18, 12), glow(0xffce8c, 3), [x, 2.12, -1.4]).castShadow = false
  }
  // 店の前の立て看板と、鉢植え
  const easel = new Group()
  for (const s of [-1, 1]) addMesh(easel, roundedBox([0.04, 1.06, 0.04], 0.006, 1, true), wood, [s * 0.3, 0.52, 0], [-0.1, 0, 0])
  addMesh(easel, roundedBox([0.62, 0.8, 0.03], 0.008, 1), wood, [0, 0.6, 0.015], [-0.1, 0, 0])
  addSign(easel, [0, 0.6, 0.034], [0.54, 0.72], ['新作', 'あんバター', '1日100個'], '#26302a', '#b8b49c', -0.1)
  easel.position.set(-2.1, 0, 1.15)
  easel.rotation.y = 0.24
  front.add(easel)
  return front
}

/** 焼きたてを並べた店内の棚。新作の段が、いちばん手前にある。原点は床で、正面は +Z。幅は 2.4m。 */
export function createBreadShelf(library: SurfaceLibrary, bread: Bread): Group {
  const shelf = new Group()
  const [matte, crust] = [brush(0.85), brush(0.55)]
  const random = createRandom(711)
  const relief = createRelief(711)
  const wood = library.material('wood', 0xa87a50)
  const [w] = [2.4]
  // 3段の棚が、上へ行くほど奥へ下がる
  for (const [y, z] of [[0.82, 0.1], [1.2, -0.26], [1.56, -0.5]] as const) {
    addMesh(shelf, roundedBox([w, 0.04, 0.5], 0.01, 0.9), wood, [0, y - 0.02, z])
    addMesh(shelf, worldBox(w, y, 0.03, 0.9), library.material('wood', 0x8a5f3e), [0, y / 2 - 0.02, z - 0.2])
  }
  addMesh(shelf, worldBox(w, 0.78, 0.03, 0.9), wood, [0, 0.4, 0.33])
  // 手前: 新作のあんバターと、メロンパン
  const [near, top] = [new Group(), 0.82]
  bread.tray(near, -0.36, 0, 1.5, 0.42)
  for (let i = 0; i < 12; i++) {
    const bun = bread.bun(i)
    bun.position.set(-0.98 + (i % 6) * 0.225, 0.018, -0.09 + Math.floor(i / 6) * 0.19)
    bun.rotation.y = (random() - 0.5) * 0.3
    near.add(bun)
  }
  bread.tray(near, 0.8, 0, 0.72, 0.42)
  for (let i = 0; i < 6; i++) bread.melon(near, i, [0.58 + (i % 3) * 0.21, 0.03, -0.09 + Math.floor(i / 3) * 0.19], random() * 3)
  near.position.set(0, top, 0.1)
  shelf.add(near)
  addSign(shelf, [-0.5, top + 0.075, 0.345], [0.62, 0.17], ['新作 あんバター', '1日100個限定 240円'], '#b8b098', '#7a2018', -0.16)
  addSign(shelf, [0.8, top + 0.065, 0.345], [0.4, 0.14], ['メロンパン', '180円'], '#b8b098', '#4a2a18', -0.16)
  // 中段: 山形の食パン。上段: 籠に立てた長いパン
  for (let i = 0; i < 6; i++) {
    const loaf = bread.loaf(i)
    loaf.position.set(-0.98 + i * 0.34, 1.2, -0.24)
    loaf.rotation.y = (random() - 0.5) * 0.12
    loaf.scale.setScalar(0.86)
    shelf.add(loaf)
  }
  addSign(shelf, [0.98, 1.29, -0.03], [0.32, 0.13], ['食パン', '320円'], '#b8b098', '#4a2a18', -0.16)
  for (const [k, x] of [-0.75, 0.05, 0.82].entries()) {
    const cane = 0x8a6236
    for (let r = 0; r < 6; r++) matte(shelf, pipe(Array.from({ length: 24 }, (_, i): Vec3 => { const a = (i / 24) * Math.PI * 2; return [x + Math.cos(a) * (0.2 + r * 0.008), 1.575 + r * 0.034, -0.48 + Math.sin(a) * (0.13 + r * 0.005)] }), 0.015, 48, 6, true), cane)
    for (let i = 0; i < 9; i++) {
      const [bx, bz, lean] = [x - 0.14 + (i % 5) * 0.07, -0.54 + Math.floor(i / 5) * 0.09, (random() - 0.5) * 0.24]
      const long = 0.42 + random() * 0.08
      // 斜めの切り込みが、白く開いている
      crust(shelf, new CapsuleGeometry(0.029, long, 8, 18, 14).translate(0, long / 2, 0), (px, y, pz) => new Color(0xb4712c).lerp(new Color(0xd9b884), Math.max(0, Math.sin(y * 70 + px * 30 + k)) ** 6 * (pz > 0 ? 0.8 : 0.1)).multiplyScalar(0.88 + 0.16 * relief(px * 60, y * 40)), [bx, 1.6, bz], [-0.12, 0, lean])
    }
  }
  addSign(shelf, [0.44, 1.66, -0.25], [0.32, 0.13], ['フランスパン', '280円'], '#b8b098', '#4a2a18', -0.16)
  return shelf
}

/** 奥の工房。3段の窯の窓が赤く光り、横の台車に焼き上がりが並ぶ。原点は窯の正面の床で、正面は +Z。 */
export function createBakeryOven(library: SurfaceLibrary, bread: Bread): Group {
  const room = new Group()
  const [steel, dark, matte] = [brush(0.34, 0.65), brush(0.45), brush(0.85)]
  const [w, h, d] = [2.1, 2.05, 1.2]
  steel(room, roundedBox([w, h, d], 0.03), 0x7c8286, [0, h / 2 + 0.06, -d / 2])
  for (let i = 0; i < 3; i++) {
    const y = 0.62 + i * 0.5
    dark(room, roundedBox([1.56, 0.36, 0.05], 0.015), 0x24262a, [-0.18, y, 0.01])
    // 窓の奥で、焼けていくパン
    addMesh(room, new PlaneGeometry(1.3, 0.2), glow(0xffffff, 1.5, createPicture(1040, 160, 720 + i, (ctx, pw, ph, roll) => {
      const heat = ctx.createLinearGradient(0, 0, 0, ph)
      heat.addColorStop(0, '#6a2408')
      heat.addColorStop(0.7, '#b85a14')
      heat.addColorStop(1, '#5a2008')
      ctx.fillStyle = heat
      ctx.fillRect(0, 0, pw, ph)
      for (let k = 0; k < 9; k++) {
        const [x, r] = [66 + k * 114, 46 + roll() * 7]
        const dome = ctx.createRadialGradient(x - 8, ph * 0.52, 6, x, ph * 0.74, r)
        dome.addColorStop(0, '#d8913c')
        dome.addColorStop(1, '#6c2f0c')
        ctx.fillStyle = dome
        ctx.beginPath()
        ctx.ellipse(x, ph * 0.86, r, r * 0.95, 0, Math.PI, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = '#2a1006'
      ctx.fillRect(0, ph * 0.86, pw, ph * 0.14)
    })), [-0.18, y + 0.01, 0.037]).castShadow = false
    steel(room, new CylinderGeometry(0.014, 0.014, 1.3, 12).rotateZ(Math.PI / 2), 0xa4a8aa, [-0.18, y - 0.13, 0.08])
    for (const s of [-1, 1]) steel(room, roundedBox([0.03, 0.03, 0.06], 0.006), 0x8c9092, [-0.18 + s * 0.6, y - 0.13, 0.05])
    // 温度の目盛りと、つまみ
    dark(room, roundedBox([0.26, 0.12, 0.02], 0.006), 0x101214, [0.83, y + 0.07, 0.01])
    addMesh(room, new PlaneGeometry(0.2, 0.075), glow(0xffffff, 0.8, createLettering([0.2, 0.075], '#160806', '#c8542c', [['210℃', '200℃', '230℃'][i]])), [0.83, y + 0.07, 0.021]).castShadow = false
    for (const s of [-1, 1]) dark(room, new CylinderGeometry(0.032, 0.036, 0.03, 20).rotateX(Math.PI / 2), 0x1c1e20, [0.83 + s * 0.06, y - 0.08, 0.015])
  }
  steel(room, roundedBox([0.7, 0.9, 0.7], 0.02), 0x747a7e, [0, h + 0.45, -0.7])
  // 焼き上がりを冷ます台車
  const rack = new Group()
  for (const x of [-0.34, 0.34]) for (const z of [-0.24, 0.24]) steel(rack, new CylinderGeometry(0.014, 0.014, 1.7, 8), 0x94989a, [x, 0.9, z])
  for (let i = 0; i < 5; i++) {
    const y = 0.36 + i * 0.31
    steel(rack, roundedBox([0.7, 0.014, 0.5], 0.004), 0x55595c, [0, y, 0])
    for (let k = 0; k < 8; k++) {
      if (i === 2) continue
      matte(rack, new SphereGeometry(1, 16, 10).scale(0.072, 0.05, 0.062), new Color(0xc88c46).lerp(new Color(0x8a4818), ((k * 5 + i * 3) % 7) / 9), [-0.255 + (k % 4) * 0.17, y + 0.045, -0.12 + Math.floor(k / 4) * 0.22])
    }
    if (i === 2) for (let k = 0; k < 2; k++) {
      const loaf = bread.loaf(k)
      loaf.position.set(-0.17 + k * 0.34, y + 0.008, 0)
      loaf.scale.setScalar(0.88)
      rack.add(loaf)
    }
  }
  for (const x of [-0.32, 0.32]) for (const z of [-0.22, 0.22]) dark(rack, new CylinderGeometry(0.04, 0.04, 0.03, 16).rotateZ(Math.PI / 2), 0x1c1d1f, [x, 0.04, z])
  rack.position.set(1.62, 0, 0.35)
  rack.rotation.y = -0.3
  room.add(rack)
  // 粉をふった作業台と、丸めた生地
  addMesh(room, roundedBox([1.5, 0.05, 0.7], 0.012, 0.9), library.material('wood', 0xc4a070), [-1.35, 0.88, 1.15], [0, 0.2, 0])
  steel(room, worldBox(1.36, 0.8, 0.58), 0x6c7276, [-1.35, 0.45, 1.15], [0, 0.2, 0])
  for (let i = 0; i < 10; i++) matte(room, new SphereGeometry(1, 18, 12).scale(0.06, 0.038, 0.06), 0xb8ac90, [-1.8 + (i % 5) * 0.19, 0.93, 1.13 + Math.floor(i / 5) * 0.17 - (i % 5) * 0.035])
  matte(room, new CylinderGeometry(0.03, 0.03, 0.42, 18).rotateZ(Math.PI / 2), 0xa8845a, [-1.05, 0.935, 1.32], [0, 0.6, 0])
  return room
}
