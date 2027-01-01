import { Box3, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshLambertNodeMaterial, MeshStandardNodeMaterial, Quaternion, Vector3 } from 'three/webgpu'
import { type Cut, markDynamic, smooth, type SurfaceLibrary, type Vec3 } from '../kit.ts'
import { createCapybaras } from './park.ts'

/** ANM-97: 増え続けるカピバラ。放送の獣舎と、放置した後の自室で同じ物を使う。同じ姿勢のまま、まとめて描く。 */
export interface CapybaraHerd {
  object: Group
  /** i 頭目を置く。turn は向き（ラジアン）、size は大きさ（0 なら見えない）、tip は前後の傾き。置き終えたら commit を呼ぶ */
  put(i: number, at: Vec3, turn: number, size: number, tip?: number): void
  /** count を渡すと、その頭数だけを描く */
  commit(count?: number): void
}

const matte = ({ map, normalMap, normalScale, color, vertexColors, side }: MeshStandardNodeMaterial): MeshLambertNodeMaterial =>
  new MeshLambertNodeMaterial({ map, normalMap, normalScale, color, vertexColors, side })

/** furry は毛の本数の割合。何十頭も並ぶときは減らす。dull は、画面を埋めるときのための、つやを計算しない材質 */
export function createCapybaraHerd(library: SurfaceLibrary, count: number, furry: number, dull = false): CapybaraHerd {
  const object = markDynamic(new Group())
  const [model] = createCapybaras(library, 1, furry)
  model.object.updateMatrixWorld(true)
  const parts: { mesh: InstancedMesh; local: Matrix4 }[] = []
  model.object.traverse((part) => {
    if (!(part instanceof Mesh)) return
    const mesh = new InstancedMesh(part.geometry, dull && part.material instanceof MeshStandardNodeMaterial && part.material.roughness > 0.5 ? matte(part.material) : part.material, count)
    mesh.frustumCulled = false
    mesh.castShadow = true
    mesh.receiveShadow = true
    parts.push({ mesh, local: part.matrixWorld.clone() })
    object.add(mesh)
  })
  const [whole, matrix, place, spin, scale, euler] = [new Matrix4(), new Matrix4(), new Vector3(), new Quaternion(), new Vector3(), new Euler()]
  return {
    object,
    put(i, at, turn, size, tip = 0) {
      whole.compose(place.set(...at), spin.setFromEuler(euler.set(tip, turn, 0, 'YXZ')), scale.setScalar(size))
      for (const { mesh, local } of parts) mesh.setMatrixAt(i, matrix.multiplyMatrices(whole, local))
    },
    commit(shown = count) {
      for (const { mesh } of parts) {
        mesh.count = shown
        mesh.instanceMatrix.needsUpdate = true
      }
    },
  }
}

interface Extra {
  at: Vec3
  turn: number
  size: number
  /** 異変が現れてから、何秒で増えるか */
  when: number
  /** 湯や藁の陰から、少しずつ上がってくる高さ（m）。0 なら、映像が替わる間に増えている */
  rise: number
  /** 範囲に数えるカメラ */
  seen: readonly number[]
}

/** 増える順。湯船の頭と、藁の束の後ろの子から始まり、庭・小屋の屋根・柵の外の園路まで広がる */
const EXTRAS: readonly Extra[] = [
  { at: [0.6, 0.1, -0.3], turn: 0.2, size: 0.4, when: 0.6, rise: 0.3, seen: [0, 1] },
  { at: [-2.05, -0.2, 0.42], turn: 1.2, size: 0.92, when: 1.2, rise: 0.5, seen: [0] },
  { at: [0.1, 0.1, -0.32], turn: 0.5, size: 0.38, when: 3.6, rise: 0.3, seen: [0, 1] },
  { at: [-1.3, -0.2, 0.66], turn: 0.9, size: 0.86, when: 4.4, rise: 0.5, seen: [0] },
  { at: [-1.05, -0.21, -0.3], turn: 0.4, size: 0.9, when: 7, rise: 0.5, seen: [0] },
  { at: [1, 0.09, -0.3], turn: -0.3, size: 0.4, when: 8.4, rise: 0.3, seen: [0, 1] },
  { at: [-0.4, 0, -1.35], turn: 0.5, size: 0.98, when: 0, rise: 0, seen: [0, 2] },
  { at: [-1.5, 0, -4.3], turn: 0.3, size: 1.02, when: 0.5, rise: 0, seen: [2] },
  { at: [0.3, 0, -1.5], turn: 0.1, size: 0.94, when: 2, rise: 0, seen: [0, 1, 2] },
  { at: [-0.1, 0, -4.7], turn: 0.1, size: 0.97, when: 2.5, rise: 0, seen: [2] },
  { at: [1.85, 0, -0.1], turn: -0.7, size: 0.92, when: 4, rise: 0, seen: [0, 1] },
  { at: [-1.95, 1.02, -1.2], turn: 0.7, size: 0.8, when: 5, rise: 0, seen: [0] },
  { at: [0.85, 0, -4.2], turn: -0.2, size: 1, when: 5, rise: 0, seen: [2] },
  { at: [-0.35, 0, 0.75], turn: 0.9, size: 0.9, when: 7, rise: 0, seen: [0, 1] },
  { at: [-0.85, 0, -3.8], turn: 0.4, size: 0.95, when: 7.5, rise: 0, seen: [2] },
  { at: [1.05, 0, -1.45], turn: -0.2, size: 0.96, when: 8, rise: 0, seen: [0, 1] },
  { at: [-1.05, 0, -1.55], turn: 0.4, size: 0.9, when: 9, rise: 0, seen: [0, 2] },
  { at: [0.4, 0, -3.6], turn: 0, size: 1.03, when: 10, rise: 0, seen: [2] },
  { at: [-2.4, 0, -4.4], turn: 0.5, size: 1, when: 11, rise: 0, seen: [0, 2] },
  { at: [-0.7, 0, -0.55], turn: 0.7, size: 0.93, when: 11, rise: 0, seen: [0] },
  { at: [1.6, 0, 0.75], turn: -0.5, size: 0.88, when: 12, rise: 0, seen: [0, 1] },
]

/** 映像が替わるたびに増える、柵の奥の園路と庭の群れ。木立と飼育員の立つ所は避ける */
const CROWD: readonly Extra[] = Array.from({ length: 64 }, (_, i) => {
  const lot = (k: number): number => {
    const value = Math.sin((i + 1) * 127.1 + k * 311.7) * 43758.5453
    return value - Math.floor(value)
  }
  const row = Math.floor(i / 8)
  const x = ((i % 8) - 3.5) * 0.86 + (row % 2) * 0.43 + (lot(0) - 0.5) * 0.3
  const z = -2.75 - row * 0.92 - lot(1) * 0.34
  return { at: [x, 0, z], turn: (lot(2) - 0.5) * 1.5, size: 0.84 + lot(3) * 0.24, when: 13 + ((i * 37) % 64) * 0.42, rise: 0, seen: [0, 2] }
})
const ALL = [...EXTRAS, ...CROWD]

export interface GrowingHerd {
  object: Group
  /** effectSeconds が負なら、1頭も増えていない。戻り値は、いま数が変わったかの目印 */
  update(cut: Cut, effectSeconds: number): string
  /** 増えた分の範囲 */
  bounds: Box3
}

/** ANM-97: 獣舎で増えていくカピバラ */
export function createGrowingHerd(library: SurfaceLibrary): GrowingHerd {
  const herd = createCapybaraHerd(library, ALL.length, 0.4)
  const bounds = new Box3()
  const [low, high] = [new Vector3(), new Vector3()]
  return {
    object: herd.object,
    bounds,
    update(cut, effectSeconds) {
      bounds.makeEmpty()
      // 立っている物は、いまの映像に替わった時までに増えた分だけ。目の前で急に現れない
      const before = effectSeconds - cut.seconds
      let [standing, shown] = [0, 0]
      for (const { at: [x, y, z], turn, size, when, rise, seen } of ALL) {
        const up = rise > 0 ? smooth(when, when + 2.6, effectSeconds) : before >= when ? 1 : 0
        if (up <= 0) continue
        if (rise === 0) standing++
        herd.put(shown++, [x, y - rise * (1 - up), z], turn, size)
        if (up < 0.5 || !seen.includes(cut.camera)) continue
        bounds.expandByPoint(low.set(x - 0.3 * size, Math.max(y, 0), z - 0.35 * size))
        bounds.expandByPoint(high.set(x + 0.3 * size, y + 0.72 * size, z + 0.4 * size))
      }
      herd.commit(shown)
      return `${standing}`
    },
  }
}
