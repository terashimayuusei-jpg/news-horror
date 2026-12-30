import { Color, CylinderGeometry, Group, SphereGeometry } from 'three/webgpu'
import { sheet, turned } from '../../scene/shapes.ts'
import { addMesh, clamp01, loft, markDynamic, mergeStatic, type Ring, smooth, type SurfaceLibrary } from '../kit.ts'
import { brush } from './props.ts'

export interface MannequinLook {
  coat: number
  trousers: number
  /** null なら、襟元に何も巻かない */
  scarf: number | null
}

export interface MannequinPose {
  /** 頭の向き（右・上、ラジアン） */
  turn: number
  tilt: number
  /** 右腕・左腕を前へ上げる角度と、肘を曲げる角度 */
  raise: readonly [right: number, left: number]
  bend: readonly [right: number, left: number]
}

export interface Mannequin {
  /** 原点は足元、正面は +Z */
  object: Group
  setPose(pose: MannequinPose): void
  /** 形と材質を共有する、もう1体 */
  copy(): Mannequin
}

const SIDES = ['right', 'left'] as const
/** 肩・肘・首の高さ（m） */
const JOINT = { shoulder: 1.375, elbow: 0.275, neck: 1.5 } as const

const ring = (x: number, y: number, z: number, rx: number, rz = rx): Ring => ({ center: [x, y, z], rx, rz })

/** 造作を省いた頭。眼窩・鼻筋・唇の起伏だけがある */
function createFeaturelessHead(): SphereGeometry {
  const head = new SphereGeometry(1, 48, 40)
  const position = head.getAttribute('position')
  const bump = (x: number, y: number, cx: number, cy: number, w: number, h: number): number => Math.exp(-(((x - cx) / w) ** 2) - ((y - cy) / h) ** 2)
  for (let i = 0; i < position.count; i++) {
    const [ux, uy, uz] = [position.getX(i), position.getY(i), position.getZ(i)]
    // 顎へ細くなり、後頭部が張り出す
    const jaw = smooth(0.15, -1, uy)
    const [x, y] = [ux * 0.074 * (1 - jaw * 0.36), uy * 0.116]
    let z = uz * (uz > 0 ? 0.086 : 0.102) * (1 - jaw * (uz > 0 ? 0.08 : 0.5))
    if (uz > 0) {
      const front = smooth(0, 0.5, uz)
      z += front * (0.017 * bump(x, y, 0, -0.022, 0.0095, 0.02) + 0.009 * bump(x, y, 0, 0.004, 0.007, 0.024) + 0.006 * bump(x, y, 0, -0.056, 0.02, 0.008) + 0.006 * bump(x, y, 0, -0.088, 0.018, 0.013) + 0.005 * bump(x, y, 0, 0.034, 0.05, 0.011))
      for (const s of [-1, 1]) z -= front * 0.0095 * bump(x, y, s * 0.029, 0.012, 0.017, 0.012)
    }
    position.setXYZ(i, x, y, z)
  }
  head.computeVertexNormals()
  return head
}

function wrap(object: Group): Mannequin {
  const part = (name: string): Group => {
    const found = object.getObjectByName(name)
    if (!(found instanceof Group)) throw new Error(`マネキンの部品 ${name} がありません`)
    return found
  }
  const head = part('head')
  const arms = SIDES.map((side) => ({ shoulder: part(`${side}Shoulder`), elbow: part(`${side}Elbow`), outward: side === 'left' ? 1 : -1 }))
  return {
    object,
    setPose({ turn, tilt, raise, bend }) {
      head.rotation.set(-tilt, turn, 0)
      for (const [i, { shoulder, elbow, outward }] of arms.entries()) {
        shoulder.rotation.set(-raise[i], 0, outward * 0.09 * Math.cos(raise[i]))
        elbow.rotation.x = -bend[i]
      }
    },
    copy: () => wrap(object.clone(true)),
  }
}

/** 冬物を着た、白いマネキン。関節で動かせる。 */
export function createMannequin(library: SurfaceLibrary, { coat, trousers, scarf }: MannequinLook): Mannequin {
  const object = markDynamic(new Group())
  const shell = brush(0.42)
  const matte = brush(0.7)
  const wool = library.material('cloth', coat)
  const white = 0x9c9790

  // コート。裾へ広がり、前で打ち合わせる
  const torso = [ring(0, 0.6, 0, 0.196, 0.135), ring(0, 0.62, 0, 0.198, 0.137), ring(0, 0.85, 0, 0.18, 0.122), ring(0, 1.04, 0, 0.16, 0.108), ring(0, 1.2, 0, 0.176, 0.112), ring(0, 1.33, -0.002, 0.188, 0.102), ring(0, 1.4, -0.006, 0.168, 0.08), ring(0, 1.445, -0.008, 0.105, 0.064), ring(0, 1.47, -0.008, 0.066, 0.056)]
  addMesh(object, loft(torso, 0.4, 0.003, 44), wool)
  /** コートの前の面の Z */
  const frontAt = (x: number, y: number): number => {
    const k = Math.max(torso.findIndex(({ center }) => center[1] > y), 1)
    const [low, high] = [torso[k - 1], torso[k]]
    const t = clamp01((y - low.center[1]) / (high.center[1] - low.center[1]))
    const mixed = (from: number, to: number): number => from + (to - from) * t
    return mixed(low.center[2], high.center[2]) + mixed(low.rz, high.rz) * Math.sqrt(Math.max(1 - (x / mixed(low.rx, high.rx)) ** 2, 0))
  }
  const shade = new Color(coat).multiplyScalar(0.3)
  // 右前の重なり・縁の影・襟・ボタン・腰のポケット
  addMesh(object, sheet(4, 28, [0.09, 0.6], 0.4, (u, v) => {
    const [y, x] = [0.605 + v * 0.62, -0.04 + u * 0.085]
    return [x, y, frontAt(x, y) + 0.0075 * Math.sin(Math.min(u * 1.2, 1) * Math.PI * 0.5)]
  }), wool)
  matte(object, sheet(1, 28, [1, 1], 1, (u, v) => {
    const [y, x] = [0.605 + v * 0.62, 0.0445 + u * 0.004]
    return [x, y, frontAt(x, y) + 0.0075 - u * 0.005]
  }), shade)
  for (const s of [-1, 1]) {
    const lapel = (grow: number, lift: number) => sheet(8, 18, [0.12, 0.26], 0.4, (u, v) => {
      const y = 1.19 + v * 0.25 - grow
      const inner = 0.006 + 0.046 * v ** 1.4
      const wide = (0.01 + 0.066 * Math.sin(Math.min(v * 1.3, 1) * Math.PI * 0.6)) * (v > 0.94 ? 0.75 : 1) + grow
      const x = s * (inner + (s > 0 ? u : 1 - u) * wide)
      return [x, y, frontAt(x, y) + lift]
    })
    matte(object, lapel(0.004, 0.0075), shade)
    addMesh(object, lapel(0, 0.0105), wool)
    matte(object, sheet(6, 2, [1, 1], 1, (u, v) => {
      const [x, y] = [s * 0.112 + (u - 0.5) * 0.085, 0.9 + (v - 0.5) * 0.02 + s * (u - 0.5) * 0.02]
      return [x, y, frontAt(x, y) + 0.006]
    }), shade)
  }
  // 首を囲む、立ち上がった襟
  addMesh(object, sheet(40, 5, [0.5, 0.07], 0.4, (u, v) => {
    const a = (0.11 + u * 0.78) * Math.PI * 2
    const r = 0.086 - v * 0.012
    return [Math.sin(a) * r, 1.432 + v * 0.062 - Math.max(Math.cos(a), 0) * 0.02, -0.008 + Math.cos(a) * r * 0.92]
  }), wool)
  for (let i = 0; i < 4; i++) {
    const y = 1.13 - i * 0.125
    matte(object, turned([[0.0135, 0], [0.013, 0.003], [0.009, 0.006], [0, 0.006]], 20).rotateX(Math.PI / 2), 0x1a1412, [0.012, y, frontAt(0.012, y) + 0.0075])
  }
  // 脚と、つま先立ちにならない平らな足
  for (const s of [-1, 1]) {
    addMesh(object, loft([ring(s * 0.082, 0.11, -0.012, 0.047, 0.052), ring(s * 0.082, 0.3, -0.006, 0.052, 0.058), ring(s * 0.08, 0.5, 0, 0.062, 0.068), ring(s * 0.076, 0.72, 0, 0.078, 0.08)], 0.4, 0.002, 24), library.material('cloth', trousers))
    shell(object, loft([ring(s * 0.084, 0.13, -0.014, 0.032, 0.036), ring(s * 0.084, 0.07, -0.014, 0.031, 0.04), ring(s * 0.086, 0.03, 0.012, 0.034, 0.06), ring(s * 0.09, 0.008, 0.045, 0.038, 0.095), ring(s * 0.09, 0.001, 0.045, 0.034, 0.09)], 0.4, 0, 20), white)
  }
  if (scarf !== null) {
    const knit = library.material('knit', scarf)
    addMesh(object, sheet(48, 9, [0.5, 0.1], 0.16, (u, v) => {
      const a = u * Math.PI * 2
      const r = 0.062 + Math.sin(v * Math.PI) * 0.032 + 0.004 * Math.sin(a * 7 + v * 5)
      return [Math.sin(a) * r * 1.08, 1.435 + v * 0.085 - Math.max(Math.cos(a), 0) * 0.03, Math.cos(a) * r * 1.02 + Math.max(Math.cos(a), 0) * 0.02]
    }), knit)
    addMesh(object, sheet(8, 16, [0.12, 0.36], 0.16, (u, v) => [0.055 + (u - 0.5) * 0.1 + v * 0.012, 1.44 - v * 0.36, 0.1 + 0.045 * smooth(0, 0.3, v) - Math.abs(u - 0.5) * 0.03 + 0.005 * Math.sin(u * 9)]), knit)
  }

  const head = new Group()
  head.name = 'head'
  head.position.set(0, JOINT.neck, -0.006)
  shell(head, loft([ring(0, -0.06, 0, 0.052, 0.052), ring(0, 0, 0.002, 0.045, 0.047), ring(0, 0.06, 0.008, 0.043, 0.047), ring(0, 0.1, 0.012, 0.045, 0.05)], 0.4, 0, 28), white)
  shell(head, createFeaturelessHead(), white, [0, 0.158, 0.016])
  // 首のつなぎ目
  matte(head, new CylinderGeometry(0.0462, 0.0462, 0.0018, 28), 0x3f3d39, [0, 0.022, 0.0035])
  mergeStatic(head)
  object.add(markDynamic(head))

  for (const side of SIDES) {
    const s = side === 'left' ? 1 : -1
    const shoulder = new Group()
    shoulder.name = `${side}Shoulder`
    shoulder.position.set(s * 0.174, JOINT.shoulder, -0.006)
    addMesh(shoulder, loft([ring(s * -0.034, 0.024, 0, 0.012, 0.03), ring(s * -0.012, 0.01, 0, 0.04, 0.052), ring(s * 0.002, -0.026, 0, 0.049, 0.057), ring(s * 0.007, -0.08, 0, 0.05, 0.056), ring(s * 0.008, -0.2, 0, 0.046, 0.05), ring(s * 0.008, -JOINT.elbow, 0, 0.045, 0.049)], 0.4, 0.003, 28), wool)
    const elbow = new Group()
    elbow.name = `${side}Elbow`
    elbow.position.set(s * 0.008, -JOINT.elbow, 0)
    addMesh(elbow, loft([ring(0, 0.035, 0, 0.04, 0.043), ring(0, 0, 0, 0.0465, 0.05), ring(0, -0.12, 0.002, 0.043, 0.046), ring(0, -0.235, 0.004, 0.041, 0.044), ring(0, -0.24, 0.004, 0.03, 0.033)], 0.4, 0.002, 28), wool)
    // 揃えて伸ばした、硬い指
    shell(elbow, loft([ring(0, -0.225, 0.004, 0.02, 0.023), ring(0, -0.26, 0.004, 0.018, 0.026), ring(0, -0.3, 0.005, 0.0145, 0.037), ring(0, -0.335, 0.006, 0.0125, 0.038)], 0.4, 0, 20), white)
    for (const [k, long] of [0.072, 0.082, 0.077, 0.06].entries()) {
      const z = 0.034 - k * 0.0185
      shell(elbow, loft([ring(0, -0.325, z, 0.0082), ring(s * -0.003, -0.325 - long * 0.5, z * 1.06, 0.0077), ring(s * -0.009, -0.325 - long, z * 1.08, 0.005), ring(s * -0.01, -0.328 - long, z * 1.08, 0.001)], 0.4, 0, 12), white)
    }
    shell(elbow, loft([ring(s * -0.004, -0.27, 0.026, 0.01), ring(s * -0.012, -0.31, 0.048, 0.009), ring(s * -0.016, -0.345, 0.056, 0.0065), ring(s * -0.016, -0.35, 0.057, 0.001)], 0.4, 0, 12), white)
    mergeStatic(elbow)
    shoulder.add(markDynamic(elbow))
    mergeStatic(shoulder)
    object.add(markDynamic(shoulder))
  }
  mergeStaticInside(object)
  return wrap(object)
}

/** 動く物の印を付けたまま、その中の動かない部分だけをまとめる。 */
function mergeStaticInside(object: Group): void {
  object.userData.dynamic = false
  mergeStatic(object)
  markDynamic(object)
}
