import { AdditiveBlending, CircleGeometry, CylinderGeometry, Group, MeshBasicMaterial, MeshStandardNodeMaterial, type Object3D, SphereGeometry, type Texture } from 'three/webgpu'
import { place } from '../broadcast/fieldKit.ts'
import { addCable, addMesh, type SurfaceLibrary, type Vec3, worldBox } from '../broadcast/kit.ts'
import { createTrafficCone, createUtilityPole } from '../broadcast/models/street.ts'
import { createPicture } from '../broadcast/textures.ts'
import { createTownKit } from './townKit.ts'

/** 電柱。arm は、街灯の灯具の位置（電柱から。m）で、腕木は道を横切る向きに付く */
export interface Pole {
  at: readonly [number, number]
  /** 道の向き */
  road: 'x' | 'z'
  arm?: readonly [number, number]
  tint?: number
}

/** 街灯の高さ（m） */
export const LAMP_HEIGHT = 5.4

/** 灯の落ちた所の地面に敷く、淡い光。本物の灯が届いていない、遠くの街灯に使う */
export function createPoolPicture(): Texture {
  return createPicture(128, 128, 921, (ctx, w) => {
    const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2)
    g.addColorStop(0, '#6a6a6a')
    g.addColorStop(0.45, '#2c2c2c')
    g.addColorStop(1, '#000000')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, w)
  })
}

export interface StreetWorks {
  /** 電柱と電線、街灯の形を並べる。far は、歩いて行けない所の街灯。地面の光も一緒に置く */
  poles(parent: Object3D, line: readonly Pole[], options?: { from?: Pole; far?: boolean }): void
  /** 商店街の入り口の門。間口は X 方向 */
  arch(): Group
  /** 工事の柵。幅は X 方向で、手前は +Z */
  roadblock(): Group
  /** 柵の警告灯を、瞬かせる */
  update(time: number): void
}

/** 道に沿って並ぶ物を作る。同じ材質と形を、どの道でも使い回す。 */
export function createStreetWorks(library: SurfaceLibrary, poolPicture: Texture): StreetWorks {
  const kit = createTownKit(library)
  const post = createUtilityPole(library, true)
  const plain = createUtilityPole(library, false)
  const rubber = new MeshStandardNodeMaterial({ color: 0x0b0b0c, roughness: 0.6 })
  const lenses = new Map<number, MeshBasicMaterial>()
  const pools = new Map<number, MeshBasicMaterial>()
  const once = (cache: Map<number, MeshBasicMaterial>, tint: number, create: () => MeshBasicMaterial): MeshBasicMaterial => {
    let material = cache.get(tint)
    if (!material) cache.set(tint, (material = create()))
    return material
  }
  const warning = new MeshBasicMaterial({ color: 0xff6a18 })
  const cone = createTrafficCone(library)

  const wire = (parent: Object3D, a: Pole, b: Pole): void => {
    const end = ({ at: [x, z], road }: Pole, off: number, y: number): Vec3 => (road === 'z' ? [x + off, y, z] : [x, y, z + off])
    // 道の向きが変わる所でも、線がねじれないように、端の並びを合わせる
    const flip = a.road !== b.road && (a.at[0] - b.at[0]) * (a.at[1] - b.at[1]) > 0 ? -1 : 1
    for (const [off, y, sag] of [[-0.85, 9.1, 0.35], [-0.35, 9.1, 0.38], [0.85, 9.1, 0.33], [0.65, 8.4, 0.45], [0.12, 6.3, 0.5]] as const) addCable(parent, end(a, off, y), end(b, off * flip, y), sag, 0.014, rubber)
  }

  return {
    poles(parent, line, { from, far = false } = {}) {
      let last = from
      line.forEach((pole, i) => {
        const { at: [x, z], road, arm, tint = 0xe4efff } = pole
        place(parent, (i % 2 ? plain : post).clone(), [x, 0, z], road === 'z' ? 0 : Math.PI / 2)
        if (last) wire(parent, last, pole)
        last = pole
        if (!arm) return
        const [dx, dz] = arm
        const long = Math.hypot(dx, dz)
        const lamp = new Group()
        kit.box(lamp, 'paintedMetal', 0x777c7e, [long, 0.05, 0.05], [-long / 2, 0.12, 0])
        kit.box(lamp, 'paintedMetal', 0x6f7476, [0.34, 0.09, 0.24], [0, 0.08, 0])
        addMesh(lamp, worldBox(0.28, 0.05, 0.18), once(lenses, tint, () => new MeshBasicMaterial({ color: tint })), [0, 0.02, 0]).castShadow = false
        place(parent, lamp, [x + dx, LAMP_HEIGHT, z + dz], Math.atan2(-dz, dx))
        if (!far) return
        const material = once(pools, tint, () => new MeshBasicMaterial({ map: poolPicture, color: tint, transparent: true, blending: AdditiveBlending, depthWrite: false }))
        const pool = addMesh(parent, new CircleGeometry(6.6, 24).rotateX(-Math.PI / 2), material, [x + dx, 0.03, z + dz])
        pool.castShadow = pool.receiveShadow = false
        pool.renderOrder = 2
      })
    },
    arch() {
      const arch = new Group()
      const [red, pale] = [0x9c2a22, 0xc8c2b0]
      for (const s of [-1, 1]) {
        kit.form(arch, 'paintedMetal', pale, new CylinderGeometry(0.13, 0.15, 6.4, 16), [s * 4.02, 3.2, 0])
        kit.form(arch, 'paintedMetal', red, new CylinderGeometry(0.2, 0.22, 0.5, 16), [s * 4.02, 0.25, 0])
        kit.box(arch, 'concrete', 0x9a9890, [0.7, 0.14, 0.7], [s * 4.02, 0.07, 0])
        // 丸い灯
        kit.form(arch, 'paintedMetal', red, new CylinderGeometry(0.1, 0.1, 0.12, 12), [s * 4.02, 6.46, 0])
        const lamp = addMesh(arch, new SphereGeometry(0.2, 16, 12), once(lenses, 0xffe2b0, () => new MeshBasicMaterial({ color: 0xffe2b0 })), [s * 4.02, 6.7, 0])
        lamp.castShadow = false
      }
      // 鉄骨の梁と、弓なりの上の縁
      for (const y of [5, 5.98]) kit.box(arch, 'paintedMetal', pale, [8, 0.08, 0.3], [0, y, 0])
      const rise = (x: number): number => 6.05 + 0.62 * Math.cos((x / 4) * (Math.PI / 2))
      for (let i = 0; i < 12; i++) {
        const [a, b] = [-4 + (i * 8) / 12, -4 + ((i + 1) * 8) / 12]
        kit.rod(arch, red, [a, rise(a), 0], [b, rise(b), 0], 0.05, 8)
        kit.rod(arch, pale, [a, 5.98, 0], [a, rise(a), 0], 0.02)
      }
      kit.box(arch, 'paintedMetal', red, [6.3, 0.98, 0.16], [0, 5.49, 0])
      for (const s of [-1, 1]) kit.card(arch, 'gate', [6.1, 0.9], [0, 5.49, s * 0.085], 0.8, s > 0 ? -Math.PI / 2 : Math.PI / 2)
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) kit.rod(arch, pale, [s * (3.2 + i * 0.2), i % 2 ? 5 : 5.98, 0], [s * (3.4 + i * 0.2), i % 2 ? 5.98 : 5, 0], 0.018)
      return arch
    },
    roadblock() {
      const block = new Group()
      for (let i = 0; i < 4; i++) {
        const x = -2.7 + i * 1.8
        for (const y of [0.55, 0.9]) {
          // 斜めの縞の代わりに、橙と白を交互に
          for (let k = 0; k < 6; k++) kit.box(block, 'paintedMetal', k % 2 ? 0xc8c6be : 0xc85a1c, [0.265, 0.2, 0.03], [x - 0.6625 + k * 0.265, y, 0])
        }
        for (const s of [-1, 1]) {
          for (const lean of [-1, 1]) kit.rod(block, 0xa8a294, [x + s * 0.7, 1.05, 0.02 * lean], [x + s * 0.7, 0, 0.32 * lean], 0.022)
          kit.box(block, 'canvas', 0x6a6658, [0.34, 0.14, 0.24], [x + s * 0.7, 0.08, 0.36])
        }
        kit.form(block, 'paintedMetal', 0x2c2c2c, new CylinderGeometry(0.05, 0.05, 0.05, 10), [x, 1.05, 0])
        addMesh(block, new SphereGeometry(0.055, 10, 8), warning, [x, 1.12, 0]).castShadow = false
      }
      // 案内の看板
      kit.box(block, 'paintedMetal', 0x5c6062, [1.5, 0.8, 0.04], [0.9, 1.5, 0.1])
      kit.card(block, 'road', [1.44, 0.74], [0.9, 1.5, 0.125], 0.05, -Math.PI / 2)
      for (const s of [-1, 1]) kit.rod(block, 0x5c6062, [0.9 + s * 0.68, 0, 0.1], [0.9 + s * 0.68, 1.2, 0.1], 0.02)
      for (const [x, z] of [[-3.3, 0.8], [-1.1, 1], [2.9, 0.9]]) place(block, cone.clone(), [x, 0, z])
      return block
    },
    update(time) {
      warning.color.setHex(0xff6a18).multiplyScalar((time * 0.9) % 1 < 0.45 ? 1 : 0.12)
    },
  }
}
