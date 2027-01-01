import { CapsuleGeometry, Color, CylinderGeometry, DoubleSide, Group, MeshLambertMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry } from 'three/webgpu'
import { addMesh, markDynamic, mergeStatic, type Vec3 } from '../broadcast/kit.ts'
import { brush } from '../broadcast/models/props.ts'
import { createBentoPicture } from './roomSurfaces.ts'
import { roundedBox, sheet } from './shapes.ts'

/** 袋の口までの高さと、握った手までの高さ（m） */
const BAG = { rim: 0.17, grip: 0.31 } as const

export interface CarriedBag {
  object: Group
  /** 袋・それを提げた手・中の弁当。部屋で弁当を机に置くときに、別々に動かす */
  film: Group
  hand: Group
  meal: Group
  /** 袖の続き。手元から肩までを、+Y へ長さ1で作ってある。帰り道では映らないので、初めは消してある */
  sleeve: Group
}

/** 袖の端の、手の部品の中での位置 */
export const SLEEVE_END: Vec3 = [0.004, 0.57, 0.378]

/** 弁当の入ったレジ袋と、それを提げた手袋の手。原点は袋の底、+Z が手前（体の側）。 */
export function createCarriedBag(): CarriedBag {
  const [film, hand, meal, sleeve] = [new Group(), new Group(), new Group(), new Group()]
  const vinyl = new MeshLambertMaterial({ color: 0xaeb4b2, side: DoubleSide })
  // 薄い袋。口へ向かって開き、縦に細かく皺が寄る
  addMesh(film, sheet(72, 14, [1, 1], 1, (u, v) => {
    const a = u * Math.PI * 2
    const square = (c: number): number => Math.sign(c) * Math.abs(c) ** 0.55
    const wrinkle = 1 + 0.035 * Math.sin(u * 83 + v * 5) * (0.4 + v) + 0.03 * Math.sin(u * 37 - v * 9)
    const open = 1 + 0.12 * v
    return [square(Math.cos(a)) * 0.128 * wrinkle * open, v * BAG.rim + 0.012 * Math.sin(u * 25) * v, square(Math.sin(a)) * 0.094 * wrinkle * open]
  }), vinyl)
  addMesh(film, new PlaneGeometry(0.25, 0.18).rotateX(-Math.PI / 2), vinyl, [0, 0.002, 0])
  // 持ち手。前と後ろの口から上がって、握った所で1つに寄る
  for (const s of [-1, 1]) {
    for (const side of [-1, 1]) {
      addMesh(film, sheet(3, 14, [1, 1], 1, (u, v) => {
        const wide = 0.026 * (1 - v * 0.7)
        return [side * 0.072 * (1 - v) ** 0.8 + (u - 0.5) * wide * 2, BAG.rim - 0.01 + (BAG.grip - BAG.rim + 0.01) * v, s * (0.098 * (1 - v) ** 1.4 + 0.004) + 0.004 * Math.sin(u * 7 + v * 11)]
      }), vinyl)
    }
  }
  // 口から見える、弁当の蓋とおかず
  const matte = brush(0.7)
  matte(meal, roundedBox([0.215, 0.05, 0.15], 0.012), 0x121314, [0, 0.085, 0])
  addMesh(meal, new PlaneGeometry(0.2, 0.136).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: createBentoPicture('sealed'), roughness: 0.25 }), [0, 0.112, 0])

  // 手袋の手と、コートの袖。指は持ち手を握り込み、袖は体のほうへ伸びる
  const wool = (_x: number, y: number): Color => new Color(0x3b3f49).multiplyScalar(0.86 + 0.28 * Math.abs(Math.sin(y * 520)))
  for (let i = 0; i < 4; i++) {
    const x = -0.033 + i * 0.022
    matte(hand, new CapsuleGeometry(0.0115, 0.034, 5, 12), wool, [x, BAG.grip + 0.012, -0.022], [0.5, 0, 0])
    matte(hand, new CapsuleGeometry(0.0108, 0.026, 5, 12), wool, [x, BAG.grip - 0.008, -0.006], [1.75, 0, 0])
  }
  // 手の甲。手首へ向かって細くなり、指の付け根が盛り上がる
  matte(hand, sheet(28, 18, [1, 1], 1, (u, v) => {
    const a = u * Math.PI * 2
    const round = Math.sqrt(Math.max(1 - (2 * v - 1) ** 4, 0))
    const wide = (0.047 - 0.013 * v) * round
    return [Math.cos(a) * wide, Math.sin(a) * 0.02 * round, -0.03 + v * 0.105]
  }), wool, [0.001, BAG.grip + 0.032, 0], [0.2, 0, 0])
  for (let i = 0; i < 4; i++) matte(hand, new SphereGeometry(0.0118, 14, 10), wool, [-0.031 + i * 0.021, BAG.grip + 0.0315, -0.012])
  matte(hand, new CapsuleGeometry(0.0125, 0.045, 5, 12), wool, [-0.05, BAG.grip + 0.016, 0.004], [0.9, 0, 0.35])
  const cloth = (_x: number, y: number, z: number): Color => new Color(0x46506a).multiplyScalar(0.9 + 0.08 * Math.sin(y * 210) * Math.sin(z * 190))
  const arm: Vec3 = [0.004, BAG.grip + 0.084, 0.132]
  // 袖は、肘へ向かって太くなり、輪に皺が寄る
  matte(hand, sheet(28, 34, [1, 1], 1, (u, v) => {
    const a = u * Math.PI * 2
    const crease = 0.0013 * Math.sin(v * 58 + Math.sin(a * 2) * 2) * (1 - v * 0.6) + 0.0018 * Math.sin(v * 17 + a * 2)
    const r = 0.036 + 0.018 * v + crease
    return [Math.cos(a) * r, v * 0.44 - 0.12, Math.sin(a) * r]
  }), cloth, arm, [0.95, 0, 0])
  matte(hand, new CylinderGeometry(0.038, 0.037, 0.022, 24), (_x, y) => new Color(0x343a4a).multiplyScalar(0.9 + 0.2 * Math.abs(Math.sin(y * 700))), [arm[0], arm[1] - 0.072, arm[2] - 0.1], [0.95, 0, 0])
  matte(sleeve, sheet(28, 24, [1, 1], 1, (u, v) => {
    const a = u * Math.PI * 2
    const r = 0.051 + 0.004 * v + 0.0018 * Math.sin(v * 31 + a * 2)
    return [Math.cos(a) * r, v, Math.sin(a) * r]
  }), cloth)
  sleeve.visible = false
  const object = markDynamic(new Group())
  for (const part of [film, hand, meal, sleeve]) {
    mergeStatic(part)
    object.add(markDynamic(part))
  }
  return { object, film, hand, meal, sleeve }
}
