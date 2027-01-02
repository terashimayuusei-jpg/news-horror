import {
  BackSide,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  type Node,
  RingGeometry,
  SphereGeometry,
} from 'three/webgpu'
import { keepGloss } from '../finish.ts'
import { abs, attribute, float, mix, positionLocal, sin, smoothstep, uniform, vec3 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createRelief, pipe } from '../../scene/shapes.ts'
import { addMesh, clamp01, markDynamic, smooth, type SurfaceLibrary, type Vec3 } from '../kit.ts'
import { createPicture } from '../textures.ts'
import { type BuriedHead, createBuriedHead, type Dye } from './characters.ts'
import { tinted } from './props.ts'

/** 洗濯槽の半径と奥行き・窓の半径・水面の高さ（窓の中心から）。長さは m */
const TUB = { radius: 0.232, depth: 0.29, window: 0.172, water: -0.068 } as const
/** 回る布の色と大きさ */
const CLOTHS = [
  { tone: 0xa9aca6, r: 0.078 },
  { tone: 0x4a6488, r: 0.07 },
  { tone: 0x9c8466, r: 0.074 },
  { tone: 0x8c9498, r: 0.066 },
  { tone: 0x6c3a3c, r: 0.06 },
  { tone: 0xaeada4, r: 0.072 },
] as const
/** 水に浸かって、血の気の抜けた肌 */
export const SODDEN: Dye = { tint: 0xb4c0b8, gain: 2 }
/** 頭の中心の、首の切れ目からの高さ */
const HEAD_CENTER = 0.21

/** 布と頭が、槽の中で回る位置。壁に貼り付いて昇り、頂の手前で剥がれて落ちる。p は 0〜1 で1周。 */
function tumble(p: number, reach: number): readonly [number, number] {
  const [low, high] = [-2.1, 0.75]
  const climb = 0.64
  if (p < climb) {
    const a = low + (high - low) * (p / climb)
    return [Math.cos(a) * reach, Math.sin(a) * reach]
  }
  const t = (p - climb) / (1 - climb)
  const [x0, y0, x1, y1] = [Math.cos(high) * reach, Math.sin(high) * reach, Math.cos(low) * reach, Math.sin(low) * reach]
  return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t ** 1.8 + 0.03 * Math.sin(t * Math.PI)]
}

/** 皺の寄った、濡れた布の塊。 */
function createWad(r: number, seed: number): SphereGeometry {
  const relief = createRelief(830 + seed)
  const wad = new SphereGeometry(1, 46, 30)
  const position = wad.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const crease = 1 - Math.abs(relief(x * 2.4 + seed * 5, z * 2.4 + y * 2)) * 1.7
    const swell = r * (0.84 + 0.22 * crease + 0.12 * relief(x * 5 + seed, z * 5 - y * 4))
    position.setXYZ(i, x * swell * 1.25, y * swell * 0.85, z * swell)
  }
  wad.computeVertexNormals()
  return wad
}

/** 頭に貼り付いて、肩の下まで垂れる濡れた髪。顔の片側にも、何本か掛かる。 */
export function createWetHair(): Mesh {
  const relief = createRelief(837)
  const strands = Array.from({ length: 74 }, (_, i) => {
    const a = i * 2.39996
    // 額の正面だけは、まばらにする
    const face = Math.cos(a) > 0.62
    const tail = face ? 0.34 + (i % 3) * 0.14 : 0.86 + (i % 5) * 0.12
    const points = Array.from({ length: 12 }, (_, k): Vec3 => {
      const t = (k / 11) * tail
      const down = Math.min(t * 1.75, 1.62)
      const swirl = a + relief(i * 1.7, t * 3) * 0.32 + (face ? 0.6 * t * Math.sign(Math.sin(a) || 1) : 0)
      const r = Math.sin(down)
      const hang = Math.max(t * 1.75 - 1.62, 0) * 0.13
      return [Math.sin(swirl) * r * 0.095, 0.226 + Math.cos(down) * 0.104 - hang, 0.004 + Math.cos(swirl) * r * 0.119 - hang * 0.2]
    })
    return pipe(points, 0.0022 + (i % 4) * 0.0006, 20, 4)
  })
  const hair = new Mesh(mergeGeometries(strands), keepGloss(new MeshStandardNodeMaterial({ color: 0x15110f, roughness: 0.28 })))
  for (const strand of strands) strand.dispose()
  return hair
}

export interface DrumState {
  /** 洗濯槽が回った量（周） */
  turn: number
  /** 水面の揺れ（0〜1） */
  slosh: number
  /** null なら、布だけが回る */
  face: {
    /** 回る布に混じっている（0）〜 窓へ貼り付いている（1） */
    press: number
    blink: number
    gaze: number
    mouth: number
    tilt: number
  } | null
}

export interface DrumLoad {
  /** 原点は、窓のガラスの中央。奥が -Z */
  object: Group
  set(state: DrumState): void
}

/** ANM-83: 洗濯槽の中。水・回る布・それに混じる頭。selfLit は、灯の届かない所で使うときの、自ら光る強さ。snug は、布を槽の内へ寄せる割合（外を覆う胴がないとき）。 */
export function createDrumLoad(library: SurfaceLibrary, selfLit = 0, snug = 1): DrumLoad {
  const object = markDynamic(new Group())
  const painted = (roughness: number, metalness = 0): MeshStandardNodeMaterial => {
    const material = new MeshStandardNodeMaterial({ vertexColors: true, roughness, metalness })
    if (selfLit > 0) material.emissiveNode = attribute<'vec3'>('color', 'vec3').mul(selfLit)
    return material
  }
  const { radius, depth, window, water } = TUB

  // 穴の並ぶ、鋼の洗濯槽
  const drum = new Group()
  const holes = createPicture(1024, 256, 838, (ctx, w, h) => {
    ctx.fillStyle = '#74797b'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(${i % 2 ? '190, 196, 198' : '40, 44, 46'}, 0.08)`
      ctx.fillRect(0, (i * 47) % h, w, 3)
    }
    for (let row = 0; row < 8; row++) {
      for (let i = 0; i < 48; i++) {
        const [x, y] = [((i + (row % 2) / 2) / 48) * w, (row + 0.5) * (h / 8)]
        ctx.fillStyle = '#060707'
        ctx.beginPath()
        ctx.ellipse(x, y, 4.6, 6.4, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = 'rgba(200, 206, 208, 0.4)'
        ctx.lineWidth = 1.4
        ctx.stroke()
      }
    }
  })
  const steel = new MeshStandardNodeMaterial({ map: holes, roughness: 0.42, metalness: 0.35, side: BackSide })
  const plate = createPicture(512, 512, 839, (ctx, w) => {
    const c = w / 2
    const shade = ctx.createRadialGradient(c, c, 10, c, c, c)
    for (const [at, tone] of [[0, '#8a8f91'], [0.24, '#5c6163'], [0.28, '#7d8284'], [0.9, '#585d5f'], [1, '#2a2d2e']] as const) shade.addColorStop(at, tone)
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, w, w)
    ctx.fillStyle = '#070808'
    for (let ring = 0; ring < 5; ring++) {
      for (let i = 0; i < 12 + ring * 7; i++) {
        const [a, r] = [((i + (ring % 2) / 2) / (12 + ring * 7)) * Math.PI * 2, 86 + ring * 34]
        ctx.beginPath()
        ctx.arc(c + Math.cos(a) * r, c + Math.sin(a) * r, 4.4, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    for (let i = 0; i < 3; i++) {
      ctx.save()
      ctx.translate(c, c)
      ctx.rotate((i / 3) * Math.PI * 2)
      ctx.fillStyle = 'rgba(190, 196, 198, 0.4)'
      ctx.fillRect(30, -9, 200, 18)
      ctx.restore()
    }
  })
  const back = new MeshStandardNodeMaterial({ map: plate, roughness: 0.45, metalness: 0.3 })
  if (selfLit > 0) {
    for (const material of [steel, back]) {
      material.emissive.setScalar(selfLit)
      material.emissiveMap = material.map
    }
  }
  addMesh(drum, new CylinderGeometry(radius, radius, depth, 64, 1, true).rotateX(Math.PI / 2), steel, [0, 0, -depth / 2 - 0.02])
  addMesh(drum, new CircleGeometry(radius, 64), back, [0, 0, -depth - 0.018])
  const fins = Array.from({ length: 3 }, (_, i) => {
    const fin = new SphereGeometry(1, 16, 12).scale(0.052, 0.026, depth * 0.47).translate(radius - 0.018, 0, -depth / 2 - 0.02)
    return tinted(fin.rotateZ((i / 3) * Math.PI * 2 + 0.6), 0x8d9294)
  })
  addMesh(drum, mergeGeometries(fins), painted(0.4, 0.2))
  // 窓の縁の、ゴムのひだ
  addMesh(object, tinted(new RingGeometry(window - 0.004, radius + 0.02, 64, 1), 0x3a3e40), painted(0.8), [0, 0, -0.016])
  object.add(drum)

  const cotton = painted(0.62)
  const wads = CLOTHS.map(({ tone, r }, i) => addMesh(object, tinted(createWad(r, i), (x, y, z) => new Color(tone).multiplyScalar(0.72 + 0.28 * smooth(0.5, 1.1, Math.hypot(x, y, z) / r))), cotton))

  const head: BuriedHead = createBuriedHead(library, SODDEN)
  const centered = new Group()
  centered.position.y = -HEAD_CENTER
  centered.add(head.object, createWetHair())
  const swimmer = new Group()
  swimmer.add(centered)
  object.add(swimmer)
  if (selfLit > 0) {
    // 部屋の灯が届かない所でも、顔だけは見分けられるようにする
    const lit = new Map<Material, Material>()
    head.object.traverse((part) => {
      if (!(part instanceof Mesh)) return
      // 染め直した肌は、色を計算で決めている
      if (part.material instanceof MeshStandardNodeMaterial && part.material.colorNode) {
        part.material.emissiveNode = (part.material.colorNode as Node<'vec4'>).rgb.mul(selfLit * 1.2)
        return
      }
      if (!(part.material instanceof MeshStandardMaterial)) return
      let own = lit.get(part.material)
      if (!own) {
        const copy = part.material.clone()
        copy.emissive.copy(copy.color).multiplyScalar(selfLit * 1.5)
        copy.emissiveMap = copy.map
        own = copy
        lit.set(part.material, own)
      }
      part.material = own
    })
  }
  object.traverse((part) => {
    part.frustumCulled = false
    part.castShadow = false
  })

  // 窓の内側の水。波打つ水面と、縁に寄る泡
  const [phase, sway, bright] = [uniform(0), uniform(1), uniform(selfLit > 0 ? selfLit * 0.8 : 0.5)]
  const pool = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const at = positionLocal
  const surface = float(water)
    .add(at.x.mul(sin(phase.mul(2.1))).mul(0.16).mul(sway))
    .add(sin(at.x.mul(34).add(phase.mul(7))).mul(0.0045).mul(sway))
    .add(sin(at.x.mul(71).sub(phase.mul(9))).mul(0.0022).mul(sway))
  const under = surface.sub(at.y)
  // 丸い泡が、大きさを変えながら並ぶ
  const bubble = abs(sin(at.x.mul(118).add(sin(at.x.mul(31)).mul(1.4)))).mul(sin(at.x.mul(53).add(1)).mul(0.3).add(0.7))
  const foam = smoothstep(-0.0015, 0.0015, under.add(bubble.mul(0.007))).mul(smoothstep(0.034, 0.002, under))
  pool.colorNode = mix(vec3(0.2, 0.27, 0.29), vec3(0.62, 0.68, 0.7), foam).mul(bright)
  pool.opacityNode = mix(smoothstep(0, 0.004, under).mul(0.4), float(0.78), foam)
  const film = addMesh(object, new CircleGeometry(window, 56), pool, [0, 0, -0.012])
  film.castShadow = false
  film.receiveShadow = false
  film.renderOrder = 1

  return {
    object,
    set({ turn, slosh, face }) {
      drum.rotation.z = turn * Math.PI * 2
      phase.value = turn * 2.2
      sway.value = slosh
      for (const [i, wad] of wads.entries()) {
        const p = (((turn * 0.92 + i / wads.length + 0.06 * Math.sin(i * 5)) % 1) + 1) % 1
        const [x, y] = tumble(p, radius - CLOTHS[i].r * 0.95 - (i % 2) * 0.03)
        // 顔が窓を塞ぐときは、布は底へ溜まる
        const aside = face ? face.press : 0
        const [restX, restY] = [(i - 2.5) * 0.055, -0.15 + (i % 2) * 0.03]
        wad.scale.setScalar(snug)
        wad.position.set((x + (restX - x) * aside) * snug, (y + (restY - y) * aside) * snug, -0.1 - (i % 3) * 0.055 - aside * 0.06)
        wad.rotation.set(turn * 3.1 + i * 2, turn * 2.3 + i, turn * 6.28 + i * 1.3)
      }
      swimmer.visible = face !== null
      if (!face) return
      const p = (((turn * 0.92 + 0.44) % 1) + 1) % 1
      const [x, y] = tumble(p, 0.108)
      const press = clamp01(face.press)
      const loose = 1 - press
      const roll = Math.sin(turn * 2.1) * 0.7
      swimmer.position.set(x * loose, y * loose - 0.004 * press, -0.135 * loose - 0.097 * press)
      swimmer.rotation.set(0.5 * Math.sin(turn * 3.7) * loose + 0.03 * press, roll * loose, (turn * 6.28 * 0.92 + 1) % (Math.PI * 2) * loose + face.tilt * press)
      swimmer.scale.set(1, 1, 1 - 0.1 * press)
      head.setPose({ blink: face.blink, gaze: face.gaze, gazeY: 0, mouth: face.mouth })
    },
  }
}
