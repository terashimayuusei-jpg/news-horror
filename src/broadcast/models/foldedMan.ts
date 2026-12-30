import { type BufferGeometry, Color, Group, SphereGeometry, Vector3 } from 'three/webgpu'
import { createRelief, turned } from '../../scene/shapes.ts'
import { addMesh, loft, markDynamic, mergeStatic, type Ring, smooth, type SurfaceLibrary, type Vec3 } from '../kit.ts'
import { createBuriedHead, SHELF_PALLOR } from './characters.ts'
import { brush } from './props.ts'
import { createSlotArms } from './slotArm.ts'

/** 折りたたまれた人が収まる、戸棚の内側の大きさ（m） */
export const FOLDED = { width: 0.84, height: 0.56, depth: 0.36 } as const

export interface FoldedPose {
  /** 1 で目を閉じ、0 で開き、負で見開く */
  blink: number
  gaze: number
  gazeY: number
  mouth: number
  /** 頭がこちらへ起きてくる度合い（0〜1） */
  raise: number
  /** 息（-1〜1） */
  breath: number
  /** 膝の間から手が出て、戸へ伸びる度合い（0〜1）と、その届く先（この物の座標） */
  reach: number
  hand: Vec3
  /** 指の曲がり（ラジアン） */
  curl: number
}

export interface FoldedMan {
  /** 原点は、戸棚の内側の底の中央で、いちばん手前。奥は -Z、戸は +Z の側 */
  object: Group
  setPose(pose: FoldedPose): void
}

/** 関節をたどって太さの変わる、手足の1本 */
const limb = (points: readonly (readonly [x: number, y: number, z: number, r: number, flat?: number])[]): Ring[] => points.map(([x, y, z, r, flat = 1]) => ({ center: [x, y, z], rx: r, rz: r * flat }))

/** 横（+X）へ伸びる部位。loft は横向きの軸で断面がねじれるので、縦に張ってから倒す。r は幅、flat は厚みの割合 */
const flatLimb = (points: Parameters<typeof limb>[0], segments: number): BufferGeometry =>
  loft(points.map(([x, y, z, r, flat = 1]) => ({ center: [-y, x, z], rx: r * flat, rz: r })), 0.4, 0, segments).rotateZ(-Math.PI / 2)

/** ANM-84: 戸棚の中に、手足を畳んで収まっている人。放送の戸棚と、放置した後の結末で同じ物を使う。 */
export function createFoldedMan(library: SurfaceLibrary): FoldedMan {
  const object = markDynamic(new Group())
  const body = new Group()
  const [shirt, trousers] = [library.material('cloth', 0x6c6a5e), library.material('cloth', 0x2e3138)]
  // 背を天井に、尻を左の壁に押し付けて、丸まっている
  addMesh(body, loft(limb([[-0.27, 0.1, -0.2, 0.05], [-0.28, 0.13, -0.2, 0.115, 0.95], [-0.29, 0.25, -0.21, 0.125, 0.9], [-0.24, 0.38, -0.22, 0.13, 0.85], [-0.12, 0.45, -0.215, 0.125, 0.8], [-0.03, 0.43, -0.195, 0.112, 0.85], [0.025, 0.395, -0.165, 0.092], [0.06, 0.375, -0.14, 0.066], [0.075, 0.37, -0.132, 0.058]]), 0.4, 0.004, 32), shirt)
  // 両脚。膝が顔の横まで来て、足首は手前で交わる
  addMesh(body, loft(limb([[-0.27, 0.12, -0.16, 0.05], [-0.26, 0.14, -0.13, 0.085], [-0.21, 0.27, -0.09, 0.08], [-0.15, 0.4, -0.06, 0.07], [-0.12, 0.455, -0.045, 0.064], [-0.085, 0.45, -0.035, 0.062], [-0.055, 0.36, -0.03, 0.062], [-0.02, 0.22, -0.035, 0.052], [0.02, 0.1, -0.045, 0.041], [0.03, 0.075, -0.047, 0.036]]), 0.4, 0.0035, 24), trousers)
  addMesh(body, loft(limb([[-0.3, 0.1, -0.12, 0.05], [-0.31, 0.11, -0.09, 0.08], [-0.33, 0.22, -0.06, 0.077], [-0.335, 0.33, -0.05, 0.068], [-0.325, 0.39, -0.045, 0.064], [-0.295, 0.395, -0.04, 0.062], [-0.255, 0.31, -0.035, 0.06], [-0.19, 0.18, -0.035, 0.05], [-0.13, 0.085, -0.04, 0.04], [-0.115, 0.068, -0.042, 0.035]]), 0.4, 0.0035, 24), trousers)
  // 素足と、膝を抱えた腕。血の気がなく、関節だけが黒ずむ
  const relief = createRelief(84)
  const flesh = brush(0.62)
  const skin = (bruise = 0) => (x: number, y: number, z: number): Color =>
    new Color(0x928c7e).multiplyScalar(0.88 + 0.16 * relief(x * 50 + 3, y * 50 + z * 40)).lerp(new Color(0x4a3438), bruise + 0.12 * Math.max(relief(x * 21, z * 21 + y * 17), 0))
  for (const [x, y, z, turn] of [[0.045, 0.045, -0.05, 0.35], [-0.095, 0.038, -0.045, 0.1]] as const) {
    const foot = new Group()
    flesh(foot, flatLimb([[-0.043, 0.004, 0, 0.012], [-0.036, 0.006, 0, 0.026, 0.95], [-0.01, 0.014, 0, 0.033, 1.02], [0.045, 0.012, 0, 0.034, 0.92], [0.1, -0.002, 0, 0.04, 0.58], [0.145, -0.011, 0, 0.042, 0.36], [0.172, -0.014, 0, 0.038, 0.27], [0.181, -0.015, 0, 0.026, 0.2]], 28), skin(0.1))
    for (let i = 0; i < 5; i++) flesh(foot, new SphereGeometry(1, 14, 10).scale(0.021 - i * 0.0015, 0.0105 - i * 0.0006, 0.0098 - i * 0.0008), skin(0.3), [0.186 - i * i * 0.0021, -0.014, 0.028 - i * 0.0142])
    foot.position.set(x, y, z)
    foot.rotation.y = turn
    body.add(foot)
  }
  addMesh(body, loft(limb([[0.03, 0.45, -0.16, 0.03], [0.045, 0.43, -0.13, 0.055], [0.02, 0.36, -0.06, 0.05], [-0.02, 0.32, -0.005, 0.046], [-0.03, 0.31, 0.005, 0.044]]), 0.4, 0.003, 20), shirt)
  flesh(body, loft(limb([[-0.02, 0.322, -0.01, 0.035], [-0.035, 0.305, 0.006, 0.037], [-0.1, 0.27, 0.022, 0.033], [-0.18, 0.225, 0.022, 0.026], [-0.225, 0.2, 0.015, 0.0235, 0.75], [-0.255, 0.186, 0.012, 0.033, 0.5], [-0.285, 0.17, 0.008, 0.034, 0.42], [-0.3, 0.162, 0.004, 0.026, 0.35]]), 0.4, 0, 20), skin(0.05))
  for (let i = 0; i < 4; i++) {
    const [x, y] = [-0.292 + i * 0.006, 0.186 - i * 0.0165]
    flesh(body, flatLimb([[x - 0.066, y - 0.02, -0.034, 0.003], [x - 0.062, y - 0.018, -0.026, 0.007], [x - 0.045, y - 0.012, -0.006, 0.0078], [x - 0.02, y - 0.004, 0.006, 0.0086], [x + 0.012, y + 0.004, 0.006, 0.0085]], 12), skin(0.22))
  }
  mergeStatic(body)
  object.add(body)

  // 頭は右の奥で横倒しになり、耳が肩に付いている。首が、ありえない所で折れている
  const neck = new Group()
  neck.position.set(0.1, 0.37, -0.13)
  const head = createBuriedHead(library, SHELF_PALLOR)
  head.object.position.y = -0.03
  neck.add(head.object)
  // 首の切れ目を隠す、襟
  addMesh(neck, turned([[0.056, 0.012], [0.064, 0.016], [0.069, 0.004], [0.078, -0.02], [0.084, -0.042]], 32), shirt).castShadow = false
  object.add(neck)

  const [arm] = createSlotArms(1)
  object.add(arm.object)
  const [root, elbow, tip, back] = [new Vector3(-0.02, 0.33, -0.24), new Vector3(), new Vector3(), new Vector3()]
  const rest = new Vector3(0.16, 0.16, -0.2)
  return {
    object,
    setPose({ blink, gaze, gazeY, mouth, raise, breath, reach, hand, curl }) {
      body.scale.set(1, 1 + breath * 0.006, 1 + breath * 0.01)
      head.setPose({ blink, gaze, gazeY, mouth })
      // 横倒しの頭が、ぎくしゃくと起きてくる
      neck.position.z = -0.13 + 0.045 * raise
      neck.rotation.set(-0.12 + 0.1 * raise, -0.1 + 0.12 * raise, -1.42 + 0.34 * raise + breath * 0.008)
      arm.object.visible = reach > 0
      if (reach === 0) return
      const out = smooth(0, 1, reach)
      tip.copy(rest).lerp(back.set(...hand), out)
      elbow.copy(root).lerp(tip, 0.5)
      elbow.x += 0.09
      elbow.y += 0.03
      elbow.z -= 0.03
      arm.setPose({ path: [root, elbow.clone(), tip.clone()], reach: 1, back: back.set(0, 1, 0.25).normalize(), curl: (finger) => curl * (0.85 + finger * 0.08), spread: 1.1 })
    },
  }
}
