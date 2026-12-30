import { AdditiveBlending, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, PlaneGeometry, SphereGeometry, Vector3 } from 'three/webgpu'
import { color, smoothstep, uv } from 'three/tsl'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, glow, markDynamic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createRandom } from '../textures.ts'
import { createGrassTufts } from './park.ts'
import { brush } from './props.ts'
import { addRod } from './street.ts'

/** 丘の地面の高さ（m）。奥は、街のある低い所へ下っていく */
export const lookoutLevel = (x: number, z: number): number => -0.022 * Math.max(0, -5 - z) ** 1.7 - 0.012 * Math.max(0, Math.abs(x) - 6) ** 1.6

/** 街を見下ろす丘の、草の広場。 */
export function createLookout(library: SurfaceLibrary): Group {
  const hill = new Group()
  const relief = createRelief(461)
  addMesh(hill, sheet(60, 50, [44, 34], 3, (u, v) => {
    const [x, z] = [(u - 0.5) * 44, 9 - v * 34]
    return [x, lookoutLevel(x, z) + relief(x * 0.6, z * 0.6) * 0.05 - 0.03, z]
  }), library.material('soil', 0x7c8a5c)).castShadow = false
  const random = createRandom(462)
  const tufts = Array.from({ length: 170 }, (): Vec3 => {
    const [x, z] = [(random() - 0.5) * 17, 2 - random() * 11]
    return [x, lookoutLevel(x, z) - 0.02, z]
  })
  addMesh(hill, createGrassTufts(tufts, 14, 0.2, 463), library.material('plant', 0x5c6a3c))
  // 縁に沿った、丸太の低い柵
  const log = library.material('bark', 0x8a7a64)
  for (let x = -14; x <= 14; x += 2) addMesh(hill, new CylinderGeometry(0.07, 0.08, 0.9, 10), log, [x, lookoutLevel(x, -6.4) + 0.42, -6.4])
  for (let x = -14; x < 14; x += 2) addRod(hill, [x, lookoutLevel(x, -6.4) + 0.72, -6.4], [x + 2, lookoutLevel(x + 2, -6.4) + 0.72, -6.4], 0.05, log, 8)
  return hill
}

/** 丘の下に広がる、遠い街の灯。 */
export function createTownLights(count: number): InstancedMesh {
  const lights = markDynamic(new InstancedMesh(new SphereGeometry(0.42, 5, 3), glow(0xffcf94, 1.5), count))
  lights.castShadow = false
  const [random, pose] = [createRandom(464), new Matrix4()]
  for (let i = 0; i < count; i++) {
    // 通りに沿って、筋のように並ぶ
    const street = Math.floor(random() * 11)
    const along = (random() - 0.5) * 330
    const z = -150 - street * 15 + along * 0.05 * ((street % 3) - 1) - random() * 4
    lights.setMatrixAt(i, pose.makeScale(1, 0.6 + random() * 0.9, 1).setPosition(along, -27 + random() * 2, z))
  }
  return lights
}

/** 背を倒した、布張りの寝椅子。頭が +Z、足が -Z。膝掛けが載っている */
export function createDeckChair(library: SurfaceLibrary, tone: number, blanket: number | null): Group {
  const chair = new Group()
  const pole = library.material('paintedMetal', 0x5c6266, 0.6)
  const bed = (v: number): readonly [number, number] => (v < 0.5 ? [0.42 - v * 0.1, -0.62 + v * 1.3] : [0.37 + (v - 0.5) * 0.92, 0.03 + (v - 0.5) * 1.3])
  addMesh(chair, sheet(8, 26, [0.5, 1.5], 0.9, (u, v) => {
    const [y, z] = bed(1 - v)
    return [(u - 0.5) * 0.5, y - 0.05 * Math.sin(u * Math.PI), z]
  }), library.material('canvas', tone))
  for (const s of [-1, 1]) {
    addRod(chair, [s * 0.26, bed(0)[0], bed(0)[1]], [s * 0.26, bed(0.5)[0], bed(0.5)[1]], 0.014, pole, 8)
    addRod(chair, [s * 0.26, bed(0.5)[0], bed(0.5)[1]], [s * 0.26, bed(1)[0], bed(1)[1]], 0.014, pole, 8)
    addRod(chair, [s * 0.26, 0, -0.5], [s * 0.26, 0.56, 0.3], 0.013, pole, 8)
    addRod(chair, [s * 0.26, 0, 0.42], [s * 0.26, 0.4, -0.3], 0.013, pole, 8)
    addMesh(chair, roundedBox([0.05, 0.025, 0.42], 0.01), library.material('wood', 0x8a6440), [s * 0.29, 0.58, 0.16])
  }
  for (const v of [0, 1]) addRod(chair, [-0.26, ...bed(v)], [0.26, ...bed(v)], 0.014, pole, 8)
  if (blanket !== null) {
    const fold = createRelief(465)
    addMesh(chair, sheet(20, 18, [0.7, 0.9], 0.7, (u, v) => {
      const x = (u - 0.5) * 0.72
      const drop = Math.max(0, Math.abs(x) - 0.25)
      const [y, z] = bed(0.55 - v * 0.55)
      return [x * (1 - drop * 0.5), y + 0.035 - drop * 2.6 + 0.012 * fold(x * 8, v * 6), z]
    }), library.material('cloth', blanket))
  }
  return chair
}

/** 三脚に載せて空へ向けた、星を撮るためのカメラ。レンズは -Z の上を向く */
export function createSkyCamera(library: SurfaceLibrary): Group {
  const rig = new Group()
  const [steel, resin, glass] = [library.material('paintedMetal', 0x3c4044, 0.5), brush(0.55), brush(0.1, 0.2)]
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4
    addRod(rig, [Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4], [Math.cos(a) * 0.05, 1.12, Math.sin(a) * 0.05], 0.013, steel, 8)
  }
  addMesh(rig, new CylinderGeometry(0.03, 0.045, 0.16, 16), steel, [0, 1.17, 0])
  const body = new Group()
  resin(body, roundedBox([0.15, 0.1, 0.07], 0.016), 0x15171a)
  resin(body, roundedBox([0.055, 0.035, 0.06], 0.01), 0x15171a, [0, 0.062, 0])
  resin(body, turned([[0, 0], [0.036, 0], [0.038, 0.05], [0.043, 0.055], [0.043, 0.1], [0.039, 0.1], [0.036, 0.09], [0, 0.088]], 28).rotateX(-Math.PI / 2), 0x1c1e21, [0, -0.002, -0.034])
  glass(body, new SphereGeometry(0.036, 20, 8).scale(1, 1, 0.3), 0x202c48, [0, -0.002, -0.122])
  addMesh(body, new PlaneGeometry(0.075, 0.05), glow(0x7a1410, 0.8), [0, 0, 0.0362]).castShadow = false
  body.position.set(0, 1.3, 0)
  body.rotation.x = 0.8
  rig.add(body)
  return rig
}

/** 目を暗さに慣らしたまま使う、赤い灯のランタン。原点は底 */
export function createRedLantern(): Group {
  const lantern = new Group()
  const resin = brush(0.5)
  resin(lantern, turned([[0, 0], [0.055, 0], [0.058, 0.03], [0.04, 0.036], [0, 0.036]], 24), 0x24282b)
  addMesh(lantern, new CylinderGeometry(0.036, 0.036, 0.09, 24), glow(0xff2a14, 1.9), [0, 0.08, 0]).castShadow = false
  resin(lantern, turned([[0, 0.125], [0.044, 0.125], [0.03, 0.15], [0, 0.152]], 24), 0x24282b)
  resin(lantern, pipe([[-0.045, 0.13, 0], [-0.04, 0.2, 0], [0, 0.22, 0], [0.04, 0.2, 0], [0.045, 0.13, 0]], 0.004, 20, 6), 0x5c6266)
  return lantern
}

/** 広げた敷物と、水筒・重ねたカップ・手袋。 */
export function createStarPicnic(library: SurfaceLibrary): Group {
  const set = new Group()
  const [gloss, matte] = [brush(0.3, 0.4), brush(0.8)]
  const fold = createRelief(466)
  addMesh(set, sheet(24, 18, [1.9, 1.4], 0.6, (u, v) => {
    const [x, z] = [(u - 0.5) * 1.9, (0.5 - v) * 1.4]
    return [x, 0.02 + 0.014 * fold(x * 3, z * 3), z]
  }), library.material('cloth', 0x7a3a34))
  gloss(set, turned([[0, 0], [0.042, 0], [0.044, 0.02], [0.044, 0.2], [0.032, 0.225], [0.034, 0.23], [0.034, 0.27], [0, 0.275]], 28), (_x, y) => new Color(y > 0.22 ? 0x1a1c1f : 0x26406c), [0.42, 0.03, 0.12])
  for (const [x, z] of [[0.6, 0.2], [0.55, -0.06]] as const) gloss(set, turned([[0, 0], [0.028, 0], [0.036, 0.06], [0.033, 0.06], [0.026, 0.006], [0, 0.006]], 22), 0x9a9c96, [x, 0.03, z])
  for (const s of [0, 1]) matte(set, roundedBox([0.1, 0.03, 0.19], 0.014), 0x4c5a6c, [-0.2 + s * 0.13, 0.045, 0.3], [0, 0.3 + s * 0.4, 0])
  matte(set, worldBox(0.36, 0.2, 0.18), 0x4a5a40, [-0.62, 0.13, -0.32], [0, 0.4, 0])
  const lantern = createRedLantern()
  lantern.position.set(0.1, 0.03, 0.02)
  set.add(lantern)
  return set
}

export interface ShootingStars {
  object: Group
  /** spot は、画面上の位置（番組の座標）に当たる、空の上の点を返す */
  update(time: number, spot: (x: number, y: number) => Vector3, eye: Vector3): void
}

/** 1点から放射状に流れる、細い流れ星。現れる所と時刻は毎回変わる。 */
export function createShootingStars(count: number): ShootingStars {
  const object = markDynamic(new Group())
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false, side: DoubleSide })
  // 先が明るく、尾へ向かって細く消える
  const across = uv().y.sub(0.5).abs().mul(2)
  material.colorNode = color(0xdfe8ff).mul(1.7)
  material.opacityNode = uv().x.pow(2.4).mul(smoothstep(1, 0.1, across.div(uv().x.mul(0.8).add(0.2))))
  const streaks = Array.from({ length: count }, () => {
    const streak = new Mesh(new PlaneGeometry(1, 1).translate(-0.5, 0, 0), material)
    streak.matrixAutoUpdate = false
    streak.frustumCulled = false
    object.add(streak)
    return streak
  })
  const lot = (n: number): number => {
    const value = Math.sin(n * 127.1) * 43758.5453
    return value - Math.floor(value)
  }
  const [head, tail, along, side, out] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  const [period, seconds] = [3.7, 0.6]
  return {
    object,
    update(time, spot, eye) {
      for (const [i, streak] of streaks.entries()) {
        const clock = time + 0.5 + (i * period) / count
        const seed = Math.floor(clock / period) * 7 + i * 3
        const progress = (clock % period) / seconds
        // 位置を行列で直に決めるため、描画へ伝える印を自分で付ける
        streak.matrixWorldNeedsUpdate = true
        if (progress >= 1) {
          streak.matrix.makeScale(0, 0, 0)
          continue
        }
        // 流れの元は、画面の右上の外
        const [x, y] = [120 + lot(seed) * 560, 95 + lot(seed + 1) * 210]
        const [dx, dy] = [x - 900, y + 420]
        const reach = Math.hypot(dx, dy)
        const [ux, uy] = [dx / reach, dy / reach]
        const travel = 60 + 150 * progress
        const length = (40 + 60 * lot(seed + 2)) * Math.min(1, progress * 3)
        head.copy(spot(x + ux * travel, y + uy * travel))
        tail.copy(spot(x + ux * (travel - length), y + uy * (travel - length)))
        out.copy(eye).sub(head).normalize()
        along.copy(head).sub(tail)
        const size = along.length()
        side.crossVectors(out, along.normalize()).multiplyScalar(2.1 * Math.sin(Math.min(1, progress * 1.08) * Math.PI))
        streak.matrix.makeBasis(along.clone().multiplyScalar(size), side, out).setPosition(head)
      }
    },
  }
}
