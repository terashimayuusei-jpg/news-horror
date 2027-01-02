import { Color, CylinderGeometry, Group, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry } from 'three/webgpu'
import { color, smoothstep, time as timeNode, uv, vec3 } from 'three/tsl'
import { createNoiseVolume } from '../../scene/noiseVolume.ts'
import { createRelief, pipe, roundedBox, turned } from '../../scene/shapes.ts'
import { addMesh, markDynamic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { brush, tinted } from './props.ts'
import { addRod } from './street.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 焼き台に並ぶ串の本数・間隔（m）・肉の中心の高さ */
export const GRILL = { sticks: 11, pitch: 0.11, y: 0.184 } as const

export interface SkewerGrill {
  object: Group
  /** 串ごとの、刺してある肉とねぎ */
  meats: Group[]
}

/** 炭火の焼き台と、並んだ串。原点は台の底の中央、長さは X 方向。 */
export function createSkewerGrill(): SkewerGrill {
  const object = new Group()
  const random = createRandom(29)
  const relief = createRelief(29)
  const iron = brush(0.6, 0.3)
  const matte = brush(0.75)
  const glazed = brush(0.34)
  const meats: Group[] = []
  // 煤けた鉄の台。縁を外へ折り返してある
  const soot = (x: number, y: number, z: number): Color => new Color(0x34373a).multiplyScalar(0.75 + 0.35 * relief(x * 9 + z * 5, y * 14 + z * 7))
  for (const s of [-1, 1]) {
    iron(object, roundedBox([1.31, 0.16, 0.022], 0.004), soot, [0, 0.082, s * 0.165])
    iron(object, roundedBox([1.35, 0.014, 0.05], 0.005), soot, [0, 0.163, s * 0.18])
    iron(object, roundedBox([0.022, 0.16, 0.33], 0.004), soot, [s * 0.645, 0.082, 0])
    iron(object, pipe([[s * 0.655, 0.12, -0.07], [s * 0.7, 0.122, -0.06], [s * 0.7, 0.122, 0.06], [s * 0.655, 0.12, 0.07]], 0.007, 16, 8), 0x2a2c2e)
    // 串を渡す丸い棒
    iron(object, new CylinderGeometry(0.0055, 0.0055, 1.28, 10), 0x55504a, [0, 0.166, s * 0.115 - 0.015], [0, 0, Math.PI / 2])
  }
  // 積んだ炭。割れ目の奥が赤く熾っている
  const ember = new MeshBasicNodeMaterial({ vertexColors: true })
  const ash = new Color(0x171513)
  const hot = new Color(0.8, 0.09, 0.012)
  for (let i = 0; i < 64; i++) {
    const [r, long] = [0.018 + random() * 0.012, 0.05 + random() * 0.05]
    const heat = random() * 0.5
    const lump = new CylinderGeometry(r, r * (0.8 + random() * 0.2), long, 9, 5)
    const position = lump.getAttribute('position')
    for (let k = 0; k < position.count; k++) {
      const [x, y, z] = [position.getX(k), position.getY(k), position.getZ(k)]
      const swell = 1 + 0.2 * relief(x * 90 + i, y * 50 + z * 90)
      position.setXYZ(k, x * swell, y, z * swell)
    }
    addMesh(object, tinted(lump, (x, y, z) => ash.clone().lerp(hot, Math.min(1, Math.max(0, relief(x * 60 + i * 3, y * 45 + z * 60) * 1.9 + heat - 0.62)))), ember, [-0.58 + random() * 1.16, 0.06 + random() * 0.05, -0.12 + random() * 0.24], [random() * 3, random() * 3, Math.PI / 2 + random()]).castShadow = false
  }
  const lit = [0xa8683a, 0x96552c, 0xb87a48].map((tint) => new Color(tint))
  const char = new Color(0x24140c)
  for (let i = 0; i < GRILL.sticks; i++) {
    const x = (i - (GRILL.sticks - 1) / 2) * GRILL.pitch
    const lean = (random() - 0.5) * 0.05
    const [stick, food] = [new Group(), new Group()]
    stick.add(food)
    meats.push(food)
    matte(stick, new CylinderGeometry(0.0034, 0.0026, 0.52, 7, 6), (_, y) => new Color(0xd2b078).lerp(new Color(0x3a2414), y < -0.2 ? 0.8 : 0), [0, 0, 0.07], [Math.PI / 2, 0, 0])
    for (let k = 0; k < 5; k++) {
      const z = -0.13 + k * 0.053
      if (i % 3 === 0 && k % 2 === 1) {
        // 輪切りの長ねぎ。筒の中の巻きと、網の焦げ目
        const leek = turned([[0, -0.018], [0.007, -0.0175], [0.0075, -0.0195], [0.0125, -0.019], [0.0165, -0.0195], [0.0185, -0.017], [0.0185, 0], [0.0185, 0.017], [0.0165, 0.0195], [0.0125, 0.019], [0.0075, 0.0195], [0.007, 0.0175], [0, 0.018]], 20)
        glazed(food, leek, (px, py, pz) => {
          const ring = Math.hypot(px, pz)
          return new Color(ring < 0.008 ? 0x9fb068 : ring < 0.014 ? 0xdfe0b4 : 0xc3cf8c).lerp(char, Math.max(0, relief(py * 130 + i, Math.atan2(pz, px) * 1.6 + k)) * 0.8)
        }, [0, 0, z], [0, random() * 0.4, Math.PI / 2 + (random() - 0.5) * 0.2])
        continue
      }
      // 不揃いに切った鶏肉。角の丸い塊に、たれの照りと焦げ
      const meat = new SphereGeometry(1, 16, 12)
      const position = meat.getAttribute('position')
      const seed = i * 7 + k * 3
      const [w, h, d] = [0.028 + random() * 0.006, 0.019 + random() * 0.004, 0.025 + random() * 0.004]
      const squash = (value: number): number => Math.sign(value) * Math.abs(value) ** 0.68
      for (let n = 0; n < position.count; n++) {
        const [px, py, pz] = [position.getX(n), position.getY(n), position.getZ(n)]
        const swell = 0.94 + 0.17 * relief(px * 1.7 + seed, py * 1.7 + pz * 1.9) + 0.06 * relief(px * 5 + pz * 4, py * 5 + seed)
        position.setXYZ(n, squash(px) * w * swell, squash(py) * h * swell, squash(pz) * d * swell)
      }
      meat.computeVertexNormals()
      const tone = lit[(i + k) % 3]
      glazed(food, meat, (px, py, pz) => {
        const edge = Math.max(0, Math.hypot(px / w, py / h, pz / d) - 1.12) * 1.5
        const burn = Math.max(0, relief(px * 80 + seed, pz * 80 + py * 60) - 0.12) * 1.25 + edge
        return tone.clone().multiplyScalar(0.9 + 0.35 * relief(px * 190 + pz * 60, py * 190 + seed)).lerp(char, Math.min(0.88, burn))
      }, [(random() - 0.5) * 0.006, 0, z], [(random() - 0.5) * 0.3, (random() - 0.5) * 0.4, (random() - 0.5) * 0.5])
    }
    stick.position.set(x, GRILL.y, 0)
    stick.rotation.set(0, lean, random() * 0.6 - 0.3)
    object.add(stick)
  }
  return { object, meats }
}

/** 台から立ち上る煙。何枚かの板を、奥行きをずらして重ねる。原点は煙の根元の中央。 */
export function createSmoke([w, h]: readonly [number, number], layers: number, tone: number, strength: number): Group {
  const smoke = markDynamic(new Group())
  const noiseAt = createNoiseVolume()
  for (let i = 0; i < layers; i++) {
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
    const at = uv()
    const rise = timeNode.mul(0.24 + i * 0.05)
    // 上へ行くほど、横へ流れてほどける
    const drift = noiseAt(vec3(at.y.mul(1.4).sub(rise.mul(0.5)), i * 3.3, 1), 1).mul(at.y).mul(0.34)
    const wisp = noiseAt(vec3(at.x.add(drift).mul(4.2), at.y.mul(1.9).sub(rise), i * 5.1), 3).mul(0.5).add(0.5)
    const side = smoothstep(0, 0.3, at.x).mul(smoothstep(1, 0.7, at.x))
    const high = smoothstep(0, 0.1, at.y).mul(smoothstep(1, 0.25, at.y))
    material.colorNode = color(tone)
    material.opacityNode = smoothstep(0.46, 0.86, wisp).mul(side).mul(high).mul(strength)
    const plane = new Mesh(new PlaneGeometry(w, h), material)
    plane.position.set(0, h / 2, (i - (layers - 1) / 2) * 0.12)
    plane.raycast = () => {}
    smoke.add(plane)
  }
  return smoke
}

const MENU = ['ねぎま', 'もも', 'つくね', '砂肝', '手羽先', 'なんこつ', '月見', '冷やしトマト', 'お新香', 'おにぎり', '赤だし', '熱燗'] as const

/** カウンターの高さと前の縁・奥の壁の位置（m） */
export const BAR = { counter: 0.8, front: 0.42, wall: -1.75 } as const

/** 店の中。カウンター・酒の並ぶ棚・短冊・排煙のフード。原点は、焼き台を置くカウンターの下の床。客の側が +Z。 */
export function createGrillBar(library: SurfaceLibrary): Group {
  const bar = new Group()
  const random = createRandom(79)
  const [timber, deep, plank] = [library.material('wood', 0x8a5f3a), library.material('wood', 0x5c3c26), library.material('wood', 0xa67a4e)]
  addMesh(bar, worldBox(9, 0.1, 9, 2), library.material('concrete', 0x5c564e), [0, -0.05, 0])
  addMesh(bar, worldBox(9, 3, 0.1, 2.4), library.material('interior', 0x9a8262), [0, 1.5, BAR.wall - 0.05])
  for (const s of [-1, 1]) addMesh(bar, worldBox(0.1, 3, 9, 2.4), library.material('interior', 0x8f785a), [s * 3.1, 1.5, 0])
  addMesh(bar, worldBox(9, 0.08, 9, 2.4), library.material('interior', 0x4a3a2c), [0, 2.72, 0]).castShadow = false
  // 腰の高さまでの板張りと、柱・梁
  for (let i = 0; i < 26; i++) addMesh(bar, roundedBox([0.225, 0.95, 0.02], 0.005, 0.9, true), i % 3 ? timber : plank, [-2.9 + i * 0.232, 0.48, BAR.wall + 0.012])
  for (const x of [-2.1, 1.75]) addMesh(bar, roundedBox([0.11, 2.7, 0.11], 0.008, 0.9, true), deep, [x, 1.35, BAR.wall + 0.06])
  addMesh(bar, roundedBox([6.2, 0.16, 0.12], 0.01, 0.9), deep, [0, 2.38, BAR.wall + 0.07])

  // カウンター。客の側が一段高い
  const { counter, front } = BAR
  addMesh(bar, roundedBox([5.2, 0.05, 0.62], 0.008, 1.1), library.material('paintedMetal', 0x7c8284, 0.6), [0, counter - 0.025, 0])
  addMesh(bar, roundedBox([5.3, 0.055, 0.42], 0.014, 1.1), plank, [0, counter + 0.13, front + 0.1])
  addMesh(bar, roundedBox([5.2, 0.12, 0.03], 0.006, 1.1), deep, [0, counter + 0.045, front - 0.08])
  for (let i = 0; i < 24; i++) addMesh(bar, roundedBox([0.212, counter + 0.08, 0.025], 0.005, 0.9, true), i % 4 ? timber : deep, [-2.53 + i * 0.22, (counter + 0.08) / 2, front + 0.12])
  const steel = library.material('paintedMetal', 0xa0a4a6, 0.8)
  for (const x of [-1.7, -0.9, 0.75, 1.6]) {
    addMesh(bar, turned([[0, 0.02], [0.17, 0.018], [0.18, 0.008], [0.18, 0]], 32), steel, [x, 0, front + 0.72])
    addRod(bar, [x, 0, front + 0.72], [x, 0.6, front + 0.72], 0.02, steel)
    addMesh(bar, turned([[0, 0.6], [0.16, 0.6], [0.172, 0.615], [0.17, 0.655], [0.14, 0.675], [0, 0.68]], 36), library.material('cloth', 0x7a2a22), [x, 0, front + 0.72])
  }

  // 排煙のフードと、天井へ抜ける管
  const hood = library.material('paintedMetal', 0x5e6365, 0.7)
  addMesh(bar, new CylinderGeometry(0.32, 0.98, 0.42, 4, 1, true).rotateY(Math.PI / 4).scale(1, 1, 0.55), hood, [0, 2.22, -0.08])
  addMesh(bar, worldBox(1.4, 0.07, 0.78), hood, [0, 1.99, -0.08])
  addMesh(bar, new CylinderGeometry(0.16, 0.16, 0.4, 24), hood, [0, 2.55, -0.08])

  // 奥の棚の酒瓶・徳利・重ねた皿
  const [glassy, gloss, matte] = [brush(0.1), brush(0.28), brush(0.75)]
  const bottle = turned([[0, 0], [0.044, 0], [0.046, 0.008], [0.046, 0.19], [0.04, 0.225], [0.019, 0.27], [0.0165, 0.33], [0.019, 0.334], [0.019, 0.348], [0, 0.35]], 18)
  const labels = [0xb0a88e, 0x8c2a22, 0x9c8c52, 0x2e4a72, 0xa49c8a]
  for (const [row, y] of [1.22, 1.62].entries()) {
    addMesh(bar, roundedBox([3.5, 0.03, 0.24], 0.006, 0.9), plank, [-0.18, y, BAR.wall + 0.13])
    for (const x of [-1.5, -0.2, 1.1]) addMesh(bar, roundedBox([0.03, 0.12, 0.2], 0.005, 0.9), deep, [x, y - 0.07, BAR.wall + 0.12])
    for (let i = 0; i < 25; i++) {
      const x = -1.78 + i * 0.132 + (random() - 0.5) * 0.014
      const kind = random()
      if (kind < 0.62) {
        const glass = [0x2c3a1e, 0x4a2a14, 0x24361f, 0x1d2c44, 0x38281a][Math.floor(random() * 5)]
        const wrap = labels[Math.floor(random() * labels.length)]
        const cap = random() < 0.5 ? 0x9a8a4a : 0x7a2620
        glassy(bar, bottle.clone(), (_, py) => new Color(py > 0.31 ? cap : py > 0.055 && py < 0.165 ? wrap : glass), [x, y + 0.015, BAR.wall + 0.13 + (random() - 0.5) * 0.03])
      } else if (kind < 0.82) {
        gloss(bar, turned([[0, 0], [0.03, 0], [0.038, 0.03], [0.037, 0.075], [0.016, 0.115], [0.017, 0.14], [0.023, 0.15], [0, 0.146]], 18), [0x8f8a7c, 0x3c4a58, 0x5a4434][i % 3], [x, y + 0.015, BAR.wall + 0.14])
      } else if (row === 0) {
        for (let k = 0; k < 6; k++) gloss(bar, turned([[0, 0.002], [0.03, 0], [0.058, 0.012], [0.06, 0.016], [0, 0.008]], 24), k % 2 ? 0x9a968a : 0x47596c, [x, y + 0.016 + k * 0.012, BAR.wall + 0.14])
      }
    }
  }

  // 短冊の品書き。1枚の絵に並べ、1枚ずつ切り出して貼る
  const strips = createPicture(1536, 512, 80, (ctx, w, h) => {
    const wide = w / MENU.length
    for (const [i, name] of MENU.entries()) {
      ctx.fillStyle = i % 4 === 2 ? '#b8892f' : '#b3a988'
      ctx.fillRect(i * wide, 0, wide, h)
      ctx.fillStyle = '#7e2018'
      ctx.fillRect(i * wide, 0, wide, 16)
      ctx.fillStyle = '#1f1712'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const size = Math.min(92, 440 / name.length)
      ctx.font = `800 ${size}px ${JP_FONT}`
      for (const [k, char] of [...name].entries()) {
        ctx.save()
        ctx.translate((i + 0.5) * wide, 34 + size * (k + 0.55))
        // 長音は、縦書きでは縦の棒になる
        if (char === 'ー') ctx.rotate(Math.PI / 2)
        ctx.fillText(char, 0, 0)
        ctx.restore()
      }
    }
  })
  const paper = new MeshStandardNodeMaterial({ map: strips, roughness: 0.85 })
  for (const i of MENU.keys()) {
    const strip = new PlaneGeometry(0.125, 0.5)
    const at = strip.getAttribute('uv')
    for (let k = 0; k < at.count; k++) at.setX(k, (i + at.getX(k)) / MENU.length)
    addMesh(bar, strip, paper, [-1.62 + i * 0.262, 2.06, BAR.wall + 0.022 + (i % 3) * 0.002], [0, 0, (random() - 0.5) * 0.05]).castShadow = false
  }

  // カウンターの上の、たれの壺・薬味・箸立て・重ねた小皿・ジョッキ
  const relief = createRelief(29)
  gloss(bar, turned([[0, 0.002], [0.05, 0.002], [0.066, 0.02], [0.074, 0.06], [0.068, 0.1], [0.06, 0.112], [0.065, 0.122], [0.062, 0.128], [0.055, 0.12], [0.056, 0.106], [0, 0.106]], 36), (px, py, pz) => (Math.hypot(px, pz) < 0.057 && py > 0.1 ? new Color(0x2a1208) : new Color(0x5a3420).lerp(new Color(0x1f140e), py > 0.085 + 0.012 * relief(px * 30, pz * 30) ? 0.7 : 0)), [0.86, counter, 0.04])
  matte(bar, new CylinderGeometry(0.006, 0.0075, 0.2, 10), 0xb98f5a, [0.895, counter + 0.17, 0.04], [0, 0, -0.45])
  const top = counter + 0.158
  const set = (x: number): void => {
    const at = (dx: number, dz: number): Vec3 => [x + dx, top, front + 0.12 + dz]
    gloss(bar, turned([[0, 0], [0.034, 0], [0.036, 0.09], [0.033, 0.09], [0.031, 0.01], [0, 0.008]], 24), 0x3a2418, at(0, 0))
    for (let i = 0; i < 9; i++) matte(bar, new CylinderGeometry(0.0022, 0.0032, 0.2, 6), 0xa87c4a, [x + Math.cos(i * 2.4) * 0.018, top + 0.105, front + 0.12 + Math.sin(i * 2.4) * 0.018], [Math.sin(i) * 0.12, 0, Math.cos(i * 1.7) * 0.12])
    gloss(bar, turned([[0, 0], [0.024, 0], [0.026, 0.05], [0.018, 0.078], [0.013, 0.085], [0.013, 0.1], [0, 0.102]], 20), (_, py) => new Color(py > 0.078 ? 0x8c2a20 : 0x2a160c), at(0.085, 0.02))
    gloss(bar, turned([[0, 0], [0.017, 0], [0.018, 0.05], [0.014, 0.056], [0.012, 0.07], [0, 0.072]], 18), (_, py) => new Color(py > 0.055 ? 0xa03020 : 0x9c4a28), at(0.135, 0.01))
  }
  for (const x of [-1.3, 1.25]) set(x)
  for (let k = 0; k < 5; k++) gloss(bar, turned([[0, 0.002], [0.032, 0], [0.062, 0.011], [0.064, 0.015], [0, 0.008]], 28), k % 2 ? 0x8f8b80 : 0x47596c, [-0.98, top + k * 0.011, front + 0.1])
  return bar
}
