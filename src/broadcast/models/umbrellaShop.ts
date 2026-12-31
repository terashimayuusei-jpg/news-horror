import { Color, type ColorRepresentation, CylinderGeometry, DoubleSide, Group, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry } from 'three/webgpu'
import { abs, color, floor, fract, hash, positionWorld, smoothstep, uniform, vec2 } from 'three/tsl'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, glow, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createRandom } from '../textures.ts'
import { addSign, createLettering } from './goods.ts'
import { brush, tinted } from './props.ts'

const RIBS = 8
/** 開いた傘の半径と、丸みの高さ（m） */
export const UMBRELLA = { radius: 0.6, high: 0.27 } as const

/** 傘の布の上の点。angle は向き、r は中心から縁までを 0〜1 とした位置。骨の間の布は、縁ほど内へくぼむ */
export function canopyAt(angle: number, r: number): Vec3 {
  const { radius, high } = UMBRELLA
  const between = Math.abs(Math.sin((angle * RIBS) / 2))
  const reach = radius * r * (1 - 0.075 * between * r ** 2)
  return [Math.cos(angle) * reach, high * (1 - r ** 2.1) - 0.018 * between * Math.sin(Math.PI * r * 0.9), Math.sin(angle) * reach]
}

export type UmbrellaMaker = {
  /** 開いた傘。原点は縁の高さの中央で、柄は -Y へ伸びる */
  open(tone: ColorRepresentation, trim: ColorRepresentation): Group
  /** 閉じた傘。原点は柄の端で、先は -Y */
  closed(tone: ColorRepresentation): Group
}

export function createUmbrellaMaker(): UmbrellaMaker {
  const cloth = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.62, side: DoubleSide })
  const [steel, wood] = [brush(0.3, 0.65), brush(0.45)]
  const handle = (parent: Group, y: number): void => {
    wood(parent, pipe([[0, y + 0.1, 0], [0, y, 0], [0.012, y - 0.045, 0], [0.045, y - 0.07, 0], [0.08, y - 0.045, 0], [0.086, y - 0.01, 0]], 0.0125, 30, 12), 0x6a4022)
  }
  return {
    open(tone, trim) {
      const umbrella = new Group()
      const [base, edge] = [new Color(tone), new Color(trim)]
      // 縁の色が替わる所で布を分け、境目をはっきりさせる
      for (const [r0, r1, rows, dyed] of [[0.01, 0.8, 12, base], [0.8, 0.88, 2, edge], [0.88, 1, 2, base]] as const) {
        addMesh(umbrella, tinted(sheet(96, rows, [1, 1], 1, (u, v) => canopyAt(-u * Math.PI * 2, r0 + (r1 - r0) * v)), (x, _y, z) => {
          const rib = Math.abs(Math.sin((Math.atan2(z, x) * RIBS) / 2))
          return dyed.clone().multiplyScalar(0.78 + 0.22 * Math.min(rib * 5, 1))
        }), cloth)
      }
      steel(umbrella, new CylinderGeometry(0.006, 0.006, 0.86, 10), 0x9a9ea0, [0, UMBRELLA.high - 0.4, 0])
      steel(umbrella, new CylinderGeometry(0.004, 0.009, 0.07, 10), 0x9a9ea0, [0, UMBRELLA.high + 0.03, 0])
      for (let i = 0; i < RIBS; i++) {
        const a = (i / RIBS) * Math.PI * 2
        const along = [0.02, 0.3, 0.6, 0.85, 1.03].map((r): Vec3 => {
          const [x, y, z] = canopyAt(a, r)
          return [x, y - 0.007, z]
        })
        steel(umbrella, pipe(along, 0.0026, 18, 5), 0x8d9193)
        const [x, y, z] = canopyAt(a, 0.5)
        steel(umbrella, pipe([[0, 0.02, 0], [x, y - 0.008, z]], 0.0022, 4, 5), 0x8d9193)
        steel(umbrella, new SphereGeometry(0.006, 8, 6), 0xa4a8aa, canopyAt(a, 1.03))
      }
      handle(umbrella, UMBRELLA.high - 0.82)
      return umbrella
    },
    closed(tone) {
      const umbrella = new Group()
      const base = new Color(tone)
      addMesh(umbrella, tinted(sheet(48, 12, [1, 1], 1, (u, v) => {
        const a = -u * Math.PI * 2
        const r = (0.012 + 0.036 * v ** 0.75) * (1 + 0.3 * Math.sin(a * RIBS + v * 2.4))
        return [Math.cos(a) * r, -0.78 + v * 0.62, Math.sin(a) * r]
      }), (x, y, z) => base.clone().multiplyScalar(0.55 + 0.45 * Math.min(Math.hypot(x, z) / 0.05, 1) + 0.04 * Math.sin(y * 40))), cloth)
      steel(umbrella, new CylinderGeometry(0.0055, 0.0055, 0.86, 8), 0x9a9ea0, [0, -0.42, 0])
      handle(umbrella, 0)
      return umbrella
    },
  }
}

const CLOTHS = [0x24405e, 0x7a2430, 0x2f5a48, 0x8a6a2c, 0x5a3c64, 0x37393e, 0x8c4a58, 0x4c6c7c]

/** 通りへ間口を開けた、傘の修理店。正面は +Z、原点は間口の中央の地面。間口は 5m で、軒は z 1.55 まで張り出す。 */
export function createUmbrellaShop(library: SurfaceLibrary, maker: UmbrellaMaker): Group {
  const shop = new Group()
  const random = createRandom(821)
  const [w, d] = [5, 3.6]
  const timber = library.material('wood', 0x5c4030)
  const plank = library.material('wood', 0x7c5a42)
  const [matte, steel] = [brush(0.85), brush(0.35, 0.6)]
  // 土間と壁。2階は板張りで、窓に明かりがともる
  addMesh(shop, worldBox(w, 0.12, d + 1.2, 1.4), library.material('concrete', 0x78746c, 0.1), [0, 0, -d / 2 + 0.6])
  addMesh(shop, worldBox(w, 2.7, 0.1, 2.4), library.material('interior', 0xb09468), [0, 1.35, -d])
  for (const s of [-1, 1]) addMesh(shop, worldBox(0.12, 5.2, d, 1.2), plank, [s * w / 2, 2.6, -d / 2])
  addMesh(shop, worldBox(w, 2.4, d, 1.1), plank, [0, 3.95, -d / 2])
  for (const [x, y, sx, sy] of [[-2.42, 1.35, 0.16, 2.7], [2.42, 1.35, 0.16, 2.7], [0, 2.66, 5, 0.2]] as const) addMesh(shop, roundedBox([sx, sy, 0.16], 0.01, 1.2, sy > sx), timber, [x, y, 0])
  for (const x of [-1.2, 1.3]) {
    addMesh(shop, new PlaneGeometry(1.4, 0.9), glow(0xffcf90, 0.55), [x, 4.1, 0.012]).castShadow = false
    for (const dx of [-0.72, -0.24, 0.24, 0.72]) addMesh(shop, worldBox(0.05, 1, 0.06, 1), timber, [x + dx, 4.1, 0.03])
    for (const dy of [-0.48, 0.48]) addMesh(shop, worldBox(1.5, 0.06, 0.08, 1), timber, [x, 4.1 + dy, 0.03])
  }
  // 瓦をのせた屋根と、波板の軒
  addMesh(shop, sheet(60, 10, [1, 1], 1, (u, v) => [(u - 0.5) * 5.7, 5.05 + v * 1.1 + 0.028 * Math.abs(Math.sin(u * 60)), 0.55 - v * 2.4]), new MeshStandardNodeMaterial({ color: 0x3c4348, roughness: 0.4, side: DoubleSide }))
  const tin = new MeshStandardNodeMaterial({ color: 0x4e625c, roughness: 0.38, metalness: 0.35, side: DoubleSide })
  addMesh(shop, sheet(150, 4, [1, 1], 1, (u, v) => [(u - 0.5) * 5.3, 2.52 + v * 0.42 + 0.014 * Math.sin(u * 230), 1.6 - v * 1.6]), tin)
  for (const x of [-2.4, 0, 2.4]) addMesh(shop, pipe([[x, 2.1, 0.06], [x, 2.44, 1.35]], 0.018, 6, 8), timber)
  addMesh(shop, roundedBox([5.3, 0.07, 0.05], 0.008, 1.2), timber, [0, 2.47, 1.52])
  // 屋号の看板
  addMesh(shop, roundedBox([3.5, 0.56, 0.07], 0.012, 1.2), timber, [-0.2, 3.28, 0.2], [0.08, 0, 0])
  addMesh(shop, new PlaneGeometry(3.3, 0.42), glow(0xffffff, 0.4, createLettering([3.3, 0.42], '#4c3424', '#c4b088', ['鳥越洋傘店　修理・張り替え'])), [-0.2, 3.28, 0.24], [0.08, 0, 0]).castShadow = false

  // 梁に吊るした傘と、壁の棚
  for (const [row, z] of [-0.5, -1.9].entries()) {
    steel(shop, new CylinderGeometry(0.012, 0.012, 4.7, 8).rotateZ(Math.PI / 2), 0x55595a, [0, 2.34, z])
    for (let i = 0; i < 15; i++) {
      const umbrella = maker.closed(CLOTHS[Math.floor(random() * CLOTHS.length)])
      umbrella.position.set(-2.15 + i * 0.305 + (random() - 0.5) * 0.06, 2.28, z)
      umbrella.rotation.set((random() - 0.5) * 0.08, random() * 6, (random() - 0.5) * 0.08)
      shop.add(umbrella)
    }
    if (row === 1) continue
    for (const x of [-1.5, 0.1, 1.6]) {
      matte(shop, turned([[0.02, 0.1], [0.03, 0.09], [0.12, 0], [0.115, 0], [0.02, 0.085]], 24), 0x3a5048, [x, 2.2, -1.15])
      addMesh(shop, new SphereGeometry(0.045, 16, 12), glow(0xffc884, 5), [x, 2.18, -1.15]).castShadow = false
    }
  }
  // 骨を直す台。奥に、直した傘を立てた桶が並ぶ
  addMesh(shop, roundedBox([2.2, 0.06, 0.7], 0.01, 1), library.material('wood', 0x9c7450), [-1.15, 0.78, -0.75])
  for (const x of [-2.15, -0.15]) addMesh(shop, roundedBox([0.08, 0.72, 0.6], 0.01, 1, true), timber, [x, 0.4, -0.75])
  for (let i = 0; i < 16; i++) steel(shop, pipe([[0, 0, 0], [0.3, 0.006 + random() * 0.01, 0.01], [0.56, 0, 0]], 0.003, 6, 5), 0x9a9ea0, [-2.1 + random() * 0.7, 0.816, -1 + random() * 0.5], [0, (random() - 0.5) * 0.9, 0])
  matte(shop, roundedBox([0.34, 0.16, 0.22], 0.012), 0x5a3a28, [-0.45, 0.89, -0.85])
  for (const x of [0.75, 1.5]) {
    matte(shop, turned([[0, 0], [0.17, 0], [0.2, 0.42], [0.185, 0.42], [0.16, 0.02], [0, 0.02]], 28), 0x6c5238, [x, 0.06, -0.6])
    for (let i = 0; i < 6; i++) {
      const [a, umbrella] = [(i / 6) * Math.PI * 2, maker.closed(CLOTHS[(i * 3 + (x > 1 ? 1 : 0)) % CLOTHS.length])]
      umbrella.position.set(x + Math.cos(a) * 0.13, 0.95, -0.6 + Math.sin(a) * 0.13)
      umbrella.rotation.set(Math.sin(a) * 0.09, random() * 6, -Math.cos(a) * 0.09)
      shop.add(umbrella)
    }
  }
  addSign(shop, [2.05, 1.5, 0.1], [0.36, 0.9], ['傘', '骨一本', '三百円'], '#a89e84', '#3a2418')
  return shop
}

/** 傘の柄の、握りの付け根。原点は createUmbrellaMaker の開いた傘と同じ */
export const GRIP: Vec3 = [0, -0.46, 0]

/** 傘を、開いたまま雨に当てる台。原点は地面で、top の高さで柄を挟む。 */
export function createTestStand(top: number): Group {
  const stand = new Group()
  const wood = brush(0.7)
  wood(stand, new CylinderGeometry(0.022, 0.026, top, 10), 0x5c4230, [0, top / 2, 0])
  wood(stand, new CylinderGeometry(0.034, 0.034, 0.22, 12), 0x4a3426, [0, top - 0.06, 0])
  for (let i = 0; i < 4; i++) wood(stand, roundedBox([0.36, 0.045, 0.06], 0.008).translate(0.18, 0.03, 0).rotateY((i * Math.PI) / 2 + 0.4), 0x5c4230)
  return stand
}

/** 雨粒の筋の材質。曇った空より、少しだけ明るい。 */
export const createRainStreak = (): MeshBasicNodeMaterial => new MeshBasicNodeMaterial({ color: 0x9aa6b4, transparent: true, opacity: 0.32, depthWrite: false })

/** 雨の輪が広がる水たまり。rain は雨の強さ（0〜1）。 */
export function createPuddles(spots: readonly (readonly [Vec3, readonly [number, number]])[]): { object: Group; update(time: number, rain: number): void } {
  const object = new Group()
  const [clock, rain] = [uniform(0), uniform(1)]
  const water = new MeshStandardNodeMaterial({ color: 0x12161a, roughness: 0.08, metalness: 0.15 })
  const ripple = (scale: number, shift: number) => {
    const p = positionWorld.xz.mul(scale).add(shift)
    const cell = floor(p)
    const seed = hash(cell.x.mul(57).add(cell.y.mul(131)).add(4000))
    const life = clock.mul(1.7).add(seed.mul(9))
    const drop = hash(floor(life).add(seed.mul(800)))
    const age = fract(life)
    const away = fract(p).sub(vec2(drop.mul(0.4).add(0.3), fract(drop.mul(7.3)).mul(0.4).add(0.3))).length()
    return smoothstep(0.045, 0, abs(away.sub(age.mul(0.3)))).mul(age.oneMinus())
  }
  water.emissiveNode = color(0x9cacbc).mul(ripple(4.2, 0).add(ripple(5.7, 3.4)).mul(rain).mul(0.35))
  const shore = createRelief(823)
  for (const [i, [at, [w, d]]] of spots.entries()) {
    addMesh(object, sheet(48, 1, [1, 1], 1, (u, v) => {
      const a = -u * Math.PI * 2
      const r = v * (0.72 + 0.4 * shore(Math.cos(a) * 1.6 + i * 7 + 4, Math.sin(a) * 1.6 + 4))
      return [Math.cos(a) * r * w, 0, Math.sin(a) * r * d]
    }), water, at).castShadow = false
  }
  return {
    object,
    update(time, amount) {
      clock.value = time
      rain.value = amount
    },
  }
}
