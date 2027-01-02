import { type BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, HalfFloatType, HemisphereLight, LinearFilter, LinearMipmapLinearFilter, LinearSRGBColorSpace, Mesh, MeshStandardNodeMaterial, type Node, type Object3D, OrthographicCamera, RenderTarget, Scene, SphereGeometry, SpotLight, type WebGPURenderer } from 'three/webgpu'
import { keepGloss } from '../finish.ts'
import { color, float, max, mix, mx_noise_float, positionGeometry, smoothstep, vec2 } from 'three/tsl'
import { createRelief, sheet } from '../../scene/shapes.ts'
import { addMesh, loft, markDynamic, mergeStatic, type Ring, smooth, type SurfaceLibrary, type Vec3 } from '../kit.ts'
import { createRandom } from '../textures.ts'
import { createFaceGeometry, FACE } from './head.ts'

/** 川から上がった、ずぶ濡れの人（ANM-50）。背の高さは約1.62m で、正面は +Z、原点は足元 */
const SOAKED = {
  /** 体の形の種類。並べるときは、順に使い回す */
  variants: 3,
  /** 首の付け根の高さ */
  neck: 1.4,
  head: 1.53,
  robe: 0x6a716e,
  skin: 0x7f8a84,
  /** 窓の絵。1体の幅・高さ（m）と、画素数。並べる数は variants */
  picture: { wide: 0.86, high: 1.78, width: 256, height: 512 },
} as const

export interface SoakedFigure {
  object: Group
  /** 体に対する、頭の向き（ラジアン。上は正） */
  look(yaw: number, pitch: number): void
}

export interface SoakedKit {
  /** 形と材質は使い回す。index で、体つきが変わる */
  create(index: number): SoakedFigure
}

const ring = (x: number, y: number, z: number, rx: number, rz = rx): Ring => ({ center: [x, y, z], rx, rz })

/** 体に張りついた、裾の長い衣。脚の形が透け、裾はほつれて重く垂れる */
function createRobe(seed: number): BufferGeometry {
  const relief = createRelief(seed)
  const levels = [
    [0.13, 0.215, 0.17], [0.45, 0.19, 0.145], [0.82, 0.185, 0.14], [1.02, 0.155, 0.115], [1.2, 0.165, 0.118], [1.32, 0.162, 0.095], [1.385, 0.112, 0.075], [1.42, 0.062, 0.06],
  ] as const
  const at = (y: number): readonly [number, number] => {
    const next = Math.max(1, levels.findIndex(([top]) => top >= y))
    const [a, b] = [levels[next - 1], levels[next] ?? levels[levels.length - 1]]
    const t = smooth(a[0], b[0], y)
    return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
  }
  return sheet(88, 34, [1.2, 1.3], 0.5, (u, v) => {
    const a = u * Math.PI * 2 + Math.PI
    const [sin, cos] = [Math.sin(a), Math.cos(a)]
    // u の端どうしをつなぐため、ムラは輪の上で引く
    const worn = relief(sin * 3 + 9, cos * 3 + 9)
    const y = 0.13 + 1.29 * v ** 0.94 + (1 - v) ** 6 * worn * 0.06
    const [wide, deep] = at(y)
    const loose = 1 - smooth(0.35, 1.15, y)
    const pleat = Math.sin(a * 11 + relief(sin * 2 + 3, v * 4) * 2.6) * (0.004 + 0.012 * loose) + relief(sin * 7 + cos * 4 + 20, v * 9) * 0.008
    // 脚の間へ、布が吸い込まれる
    const legs = Math.exp(-((sin / 0.3) ** 2)) * loose * smooth(0.05, 0.3, 1 - loose + 0.25) * 0.045
    return [sin * (wide + pleat), y, cos * (deep + pleat - legs)]
  })
}

/** 肌の見える所。首・手・足 */
function addSkin(parent: Group, skin: MeshStandardNodeMaterial, arms: readonly (readonly [hand: Vec3, side: number])[]): void {
  addMesh(parent, loft([ring(0, SOAKED.neck - 0.03, 0, 0.056, 0.055), ring(0, SOAKED.neck + 0.06, 0.004, 0.047), ring(0, SOAKED.neck + 0.12, 0.008, 0.05)], 0.4, 0, 16), skin)
  for (const [[x, y, z], s] of arms) {
    addMesh(parent, loft([ring(x, y + 0.09, z - 0.005, 0.024, 0.02), ring(x, y + 0.02, z, 0.025, 0.018), ring(x + s * 0.004, y - 0.045, z + 0.004, 0.034, 0.015), ring(x + s * 0.004, y - 0.085, z + 0.008, 0.03, 0.012)], 0.4, 0, 12), skin)
    for (let k = 0; k < 4; k++) {
      const fx = x + s * 0.004 + (k - 1.5) * 0.0155
      const long = [0.07, 0.082, 0.078, 0.062][k]
      addMesh(parent, loft([ring(fx, y - 0.075, z + 0.008, 0.0085), ring(fx, y - 0.08 - long * 0.5, z + 0.012, 0.0075), ring(fx, y - 0.08 - long, z + 0.02, 0.005)], 0.4, 0, 8), skin)
    }
    addMesh(parent, loft([ring(x - s * 0.02, y - 0.01, z + 0.008, 0.012), ring(x - s * 0.042, y - 0.05, z + 0.02, 0.0095), ring(x - s * 0.044, y - 0.085, z + 0.026, 0.006)], 0.4, 0, 8), skin)
  }
  for (const s of [-1, 1]) {
    addMesh(parent, loft([ring(s * 0.085, 0.26, -0.01, 0.045), ring(s * 0.088, 0.1, -0.015, 0.034), ring(s * 0.09, 0.055, 0.005, 0.038, 0.045)], 0.4, 0, 12), skin)
    addMesh(parent, new SphereGeometry(1, 16, 10), skin, [s * 0.095, 0.032, 0.05], [0.12, s * 0.14, 0]).scale.set(0.042, 0.034, 0.105)
    for (let k = 0; k < 5; k++) addMesh(parent, new SphereGeometry(1, 8, 6), skin, [s * (0.078 + k * 0.0155), 0.016, 0.158 - k * k * 0.0032]).scale.set(0.009, 0.011, 0.018)
  }
}

/** 頭に張りつき、胸まで垂れた濡れ髪。先の尖った平たい束を重ね、顔の前は片側だけ寄せる */
function createWetHair(seed: number, material: MeshStandardNodeMaterial): Group {
  const random = createRandom(seed)
  const hair = new Group()
  const veiled = seed % 2 === 0 ? 1 : -1
  /** 頭の中心から見た、髪の通り道。v は根元（0）から、下へ long（m）まで */
  const path = (a: number, v: number, long: number, lift: number): Vec3 => {
    const [sin, cos] = [Math.sin(a), Math.cos(a)]
    // 初めの3割で頭の丸みを回り、そこから真下へ落ちる
    const over = Math.min(v / 0.3, 1)
    const down = Math.max(v - 0.3, 0) / 0.7
    const out = Math.sin(over * Math.PI * 0.5) ** 0.8
    const settle = smooth(0.15, 0.5, down)
    return [sin * out * (0.086 + lift + settle * 0.022), 0.127 + lift - (1 - Math.cos(over * Math.PI * 0.5)) * 0.115 - down * (long - 0.12), cos * out * (0.1 + lift + settle * 0.03) - 0.012]
  }
  for (const [layer, count] of [[0, 34], [1, 40], [2, 26]] as const) {
    for (let n = 0; n < count; n++) {
      const around = ((n + random() * 0.7) / count) * Math.PI * 2 - Math.PI
      const open = around * veiled > 0 ? 0.24 : 0.62
      if (Math.abs(around) < open && random() < 0.94) continue
      const front = Math.max(0, Math.cos(around))
      const long = (0.4 + random() * 0.17 - front * 0.07) * (layer === 2 ? 0.8 : 1)
      const half = (Math.PI / count) * (1.15 + random() * 0.7)
      const [lift, sway, curl] = [0.002 + layer * 0.0042 + random() * 0.003, (random() - 0.5) * 0.3, random() * 6]
      addMesh(hair, sheet(5, 14, [1, 1], 1, (u, v) => {
        const across = u * 2 - 1
        // 束は下へ行くほど細くなり、先で尖る
        const slim = 1 - 0.55 * smooth(0.3, 0.75, v) - 0.42 * smooth(0.72, 1, v)
        const a = around + across * half * slim + sway * v * v + Math.sin(v * 7 + curl) * 0.025 * v
        return path(a, v, long, lift + (1 - across * across) * 0.005 * (0.4 + v * 0.8))
      }), material).castShadow = false
    }
  }
  mergeStatic(hair)
  return hair
}

/** 水に長く浸かった顔。血の気がなく、落ち窪んだ目が濁り、口がわずかに開いている */
function createDrownedFace(): MeshStandardNodeMaterial {
  const p = positionGeometry
  const front = smoothstep(0.02, 0.05, p.z)
  const ax = p.x.abs()
  const oval = (x: Node<'float'>, y: Node<'float'>, w: number, h: number): Node<'float'> => vec2(x.div(w), y.div(h)).length()
  const mottled = mx_noise_float(p.mul(46)).mul(0.5).add(0.5)
  const [ex, ey] = [ax.sub(FACE.eyeX), p.y.sub(FACE.eyeY)]
  const socket = smoothstep(1.35, 0.15, oval(ex, ey.sub(0.001), 0.025, 0.02)).mul(front)
  const eye = smoothstep(1.05, 0.85, oval(ex, ey, 0.0125, 0.0052)).mul(front)
  const pupil = smoothstep(1.1, 0.5, oval(ex, ey.sub(0.0008), 0.0045, 0.0045))
  const my = p.y.sub(FACE.mouthY)
  const lips = smoothstep(1.15, 0.8, oval(p.x, my, 0.021, 0.0095)).mul(front)
  const gap = smoothstep(1.1, 0.75, oval(p.x, my.add(0.001), 0.0155, 0.0052)).mul(front)
  const cheek = smoothstep(1.4, 0.3, oval(ax.sub(0.05), p.y.add(0.035), 0.022, 0.034)).mul(front)
  const material = new MeshStandardNodeMaterial({ metalness: 0 })
  let skin: Node<'vec3'> = mix(color(0x97a3a0), color(0x6f7f80), mottled)
  skin = mix(skin, color(0x4f5f66), cheek.mul(0.5))
  skin = mix(skin, color(0x141a20), socket.mul(0.9))
  skin = mix(skin, color(0x39424c), lips.mul(0.75))
  skin = mix(skin, color(0x030405), gap)
  skin = mix(skin, mix(color(0x8d9794), color(0x4a5455), pupil), eye.mul(0.8))
  material.colorNode = skin
  material.roughnessNode = mix(float(0.42), float(0.2), max(eye, mottled.mul(0.4)))
  return material
}

const kits = new WeakMap<SurfaceLibrary, SoakedKit>()

/** 列に並ぶ、ずぶ濡れの人を作る道具。形も材質も使い回すので、川・窓の下・帰り道で1つだけ作る。 */
export function createSoakedKit(library: SurfaceLibrary): SoakedKit {
  const made = kits.get(library)
  if (made) return made
  const kit = buildSoakedKit(library)
  kits.set(library, kit)
  return kit
}

function buildSoakedKit(library: SurfaceLibrary): SoakedKit {
  // 水を含んだ布と肌。街灯をわずかに照り返す
  const robe = library.material('cloth', SOAKED.robe).clone()
  Object.assign(robe, { roughnessMap: null, roughness: 0.42 })
  const skin = keepGloss(new MeshStandardNodeMaterial({ color: SOAKED.skin, roughness: 0.36 }))
  const scalp = keepGloss(new MeshStandardNodeMaterial({ color: 0x090808, roughness: 0.3 }))
  const locks = keepGloss(new MeshStandardNodeMaterial({ color: 0x0c0b0b, roughness: 0.34, side: DoubleSide }))
  // 耳は髪に隠れる
  const visage = new Mesh(createFaceGeometry(56), createDrownedFace())
  const cap = new SphereGeometry(1, 28, 20)

  const bodies = Array.from({ length: SOAKED.variants }, (_, i) => {
    const body = new Group()
    addMesh(body, createRobe(520 + i * 7), robe)
    const drop = [0, 0.03, -0.02][i]
    const arms = [-1, 1].map((s): readonly [Vec3, number] => [[s * (0.222 + 0.012 * ((i + s) % 2)), 0.72 + drop + s * 0.012 * i, 0.05 + 0.03 * ((i + (s > 0 ? 1 : 0)) % 2)], s])
    for (const [[x, y, z], s] of arms) {
      // 袖。手首の先まで、口が開いて垂れる
      addMesh(body, loft([ring(s * 0.07, 1.352, 0, 0.022, 0.03), ring(s * 0.125, 1.33, 0, 0.04, 0.05), ring(s * 0.172, 1.27, 0, 0.042, 0.05), ring(s * 0.2, 1.05, z * 0.3, 0.039, 0.045), ring(x, y + 0.18, z * 0.8, 0.043, 0.054), ring(x, y + 0.045, z * 0.9, 0.05, 0.078)], 0.4, 0.004, 28), robe)
    }
    addSkin(body, skin, arms)
    mergeStatic(body)
    const head = new Group()
    head.add(visage.clone())
    addMesh(head, cap, scalp, [0, 0.014, -0.012]).scale.set(0.083, 0.113, 0.094)
    head.traverse((part) => {
      part.castShadow = false
    })
    return { body, head, hair: createWetHair(31 + i, locks) }
  })
  return {
    create(index) {
      const { body, head: source, hair: strands } = bodies[index % bodies.length]
      const object = markDynamic(new Group())
      const [head, hair] = [source.clone(), strands.clone()]
      for (const part of [head, hair]) {
        part.position.set(0, SOAKED.head, 0.022)
        part.rotation.order = 'YXZ'
      }
      object.add(body.clone(), head, hair)
      object.traverse((part: Object3D) => markDynamic(part))
      const tilt = ((index * 5) % 3 - 1) * 0.09
      return {
        object,
        look(yaw, pitch) {
          head.rotation.set(-pitch, yaw, tilt)
          // 垂れた髪は、顔を上げても、背中へ食い込まない
          hair.rotation.set(-pitch * 0.22, yaw, tilt * 0.4)
        },
      }
    },
  }
}

/** 窓の外の絵。R・G・B は濡れた人の色、A は形。左から順に、variants 体が並ぶ */
export function createSoakedTarget(): RenderTarget {
  const { width, height } = SOAKED.picture
  const target = new RenderTarget(width * SOAKED.variants, height, { type: HalfFloatType, colorSpace: LinearSRGBColorSpace, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter })
  target.texture.name = '窓の下の人の列'
  return target
}
export const SOAKED_CELLS = SOAKED.variants
/** 絵の1体分の、幅と高さの比 */
export const SOAKED_ASPECT = SOAKED.picture.wide / SOAKED.picture.high

/** 街灯の下でこちらを見上げる姿を、2階の窓の高さから1枚だけ撮る。放送中は、撮った絵を窓に貼るだけで済む。 */
export async function shootSoaked(renderer: WebGPURenderer, kit: SoakedKit, target: RenderTarget): Promise<void> {
  const { wide, high } = SOAKED.picture
  const scene = new Scene()
  for (let i = 0; i < SOAKED.variants; i++) {
    const { object, look } = kit.create(i)
    object.position.x = (i - (SOAKED.variants - 1) / 2) * wide
    object.rotation.y = (i - 1) * -0.12
    look((i - 1) * 0.1, 0.42)
    scene.add(object)
  }
  // 見下ろしても、足元から頭までが枠に収まる
  const half = (wide * SOAKED.variants) / 2
  const camera = new OrthographicCamera(-half, half, high / 2, -high / 2, 0.1, 20)
  const pitch = 0.4
  camera.position.set(0, 0.83 + Math.sin(pitch) * 6, Math.cos(pitch) * 6)
  camera.lookAt(0, 0.83, 0)
  const lamp = new SpotLight(0xdbe7ff, 62, 0, 1, 0.6, 2)
  lamp.position.set(0.35, 3.7, 3)
  lamp.target.position.set(0, 0.6, 0)
  scene.add(lamp, lamp.target, new HemisphereLight(0x6a7ca0, 0x15181c, 0.9))
  const former = renderer.getClearColor(new Color())
  const formerAlpha = renderer.getClearAlpha()
  renderer.setRenderTarget(target)
  const compiled = renderer.compileAsync(scene, camera)
  renderer.setRenderTarget(null)
  await compiled
  renderer.setClearColor(0x000000, 0)
  renderer.setRenderTarget(target)
  renderer.render(scene, camera)
  renderer.setRenderTarget(null)
  renderer.setClearColor(former, formerAlpha)
}

/** 蓋のずれたマンホールの、開いた口に溜まる黒い水と、周りへ広がる水。原点は路面の口の中央 */
export function createOpenManhole(library: SurfaceLibrary): Group {
  const object = new Group()
  const water = new MeshStandardNodeMaterial({ color: 0x030507, roughness: 0.06 })
  const wet = new MeshStandardNodeMaterial({ color: 0x0b0d10, roughness: 0.12, transparent: true, opacity: 0.72, depthWrite: false })
  const iron = library.material('concrete', 0x5e6062)
  addMesh(object, new CylinderGeometry(0.245, 0.245, 0.006, 32), water, [0, 0.022, 0]).castShadow = false
  const lid = addMesh(object, new CylinderGeometry(0.25, 0.25, 0.035, 28), iron, [-0.42, 0.05, 0.16], [0, 0.4, 0.11])
  lid.castShadow = false
  // 溢れた水。縁の形を崩した円
  const spill = sheet(96, 1, [1, 1], 1, (u, v) => {
    const a = u * Math.PI * 2
    const r = v * (0.86 + 0.13 * Math.sin(a * 2 + 0.8) + 0.09 * Math.sin(a * 3 + 2.1) + 0.05 * Math.sin(a * 5 + 0.4) + 0.02 * Math.sin(a * 11))
    return [Math.cos(a) * r, 0.016, Math.sin(a) * r + 0.25 * v]
  })
  addMesh(object, spill, wet).castShadow = false
  mergeStatic(object)
  return object
}
