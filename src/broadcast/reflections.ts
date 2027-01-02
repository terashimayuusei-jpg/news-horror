/**
 * 映り込みの環境。周りに何も映らないと、金属も塗装もプラスチックに見えるため、昼の屋外・室内・夜の街を用意する。
 * 夜だけは写真（HDRI。Poly Haven・CC0）を使い、つやのほかに、空の光の一部も写真から取る。
 * 昼と室内は、つやにだけ使い、面の明るさは各現場の照明に任せる（明るさの調整をやり直さずに済み、計算も1回減る）
 */
import {
  BackSide,
  BoxGeometry,
  Color,
  DataUtils,
  type DataTexture,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  type NodeBuilder,
  PMREMGenerator,
  PMREMNode,
  type RenderTarget,
  Scene,
  type Texture,
  SphereGeometry,
  type WebGPURenderer,
} from 'three/webgpu'
import { float, luminance, mix, mx_fractal_noise_float, positionLocal, smoothstep, vec3 } from 'three/tsl'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { bake } from '../core/profiler.ts'
import { FINISH, REALISM } from './broadcastConfig.ts'
import { disposeSceneResources, type Vec3 } from './kit.ts'

/** lateNight は、夜の映り込みだけを使う所。空の光が途中で変わる現場と、窓の内側の部屋 */
export type Surroundings = 'day' | 'room' | 'night' | 'lateNight'

const NIGHT_PHOTO = 'hdri/cobblestone_street_night_1k.hdr'

/** 夜の街の写真を読む。読めなければ null で、自動生成の夜を使う */
export async function loadNightPhoto(): Promise<DataTexture | null> {
  try {
    return await new HDRLoader().loadAsync(`${import.meta.env.BASE_URL}${NIGHT_PHOTO}`)
  } catch (error) {
    console.warn('夜の街の HDRI を読めないので、自動生成の夜を使う', error)
    return null
  }
}

/** 街灯の強すぎる光を抑え、周りの平均の明るさを返す */
function calmLamps(photo: DataTexture): number {
  const { data, width, height } = photo.image as { data: Uint16Array; width: number; height: number }
  /** 球の面積で重みを付けた平均 */
  const measure = (limit: number): number => {
    let [sum, area] = [0, 0]
    const top = DataUtils.toHalfFloat(Math.min(limit, 65000))
    for (let y = 0; y < height; y++) {
      const weight = Math.sin(((y + 0.5) / height) * Math.PI)
      for (let i = y * width * 4, end = i + width * 4; i < end; i += 4) {
        // 正の値だけなので、半精度のまま大小を比べられる
        for (let k = i; k < i + 3; k++) if (data[k] > top) data[k] = top
        sum += (DataUtils.fromHalfFloat(data[i]) * 0.2126 + DataUtils.fromHalfFloat(data[i + 1]) * 0.7152 + DataUtils.fromHalfFloat(data[i + 2]) * 0.0722) * weight
      }
      area += weight * width
    }
    return sum / area
  }
  const mean = measure(measure(Infinity) * REALISM.hdri.lampLimit)
  photo.needsUpdate = true
  return mean
}

/** つやに映す環境。面の明るさを求める呼び出し（粗さ 1 の固定値）には、ambient の割合だけを返す。scale は、平均を1に揃える倍率 */
class ReflectionNode extends PMREMNode {
  private readonly scale: number
  private readonly ambient: number

  static get type(): string {
    return 'ReflectionNode'
  }

  constructor(value: Texture, scale = 1, ambient = 0) {
    super(value)
    this.scale = scale
    this.ambient = ambient
  }

  setup(builder: NodeBuilder): Node | null {
    const { getTextureLevel } = builder.context as { getTextureLevel?: (node: Node) => Node & { isConstNode?: boolean } }
    const roughness = getTextureLevel?.(this)
    const spread = !roughness || roughness.isConstNode
    if (spread && this.ambient === 0) return vec3(0)
    const seen = vec3(super.setup(builder) as Node<'vec3'>).mul(this.scale)
    const around = this.scale === 1 ? seen : mix(vec3(luminance(seen)), seen, REALISM.hdri.tint)
    if (spread) return around.mul(this.ambient)
    const { polished, dull } = FINISH.reflection
    return around.mul(mix(float(polished), float(dull), smoothstep(0.02, 0.35, roughness as Node<'float'>)))
  }
}

/** 明るさは、周りの平均をおよそ1とした比 */
function paintSurroundings(kind: 'day' | 'room' | 'night'): Scene {
  const scene = new Scene()
  const direction = positionLocal.normalize()
  const up = direction.y
  const cloud = mx_fractal_noise_float(direction.mul(vec3(2.2, 5, 2.2)), 4)
  // 地平の際に並ぶ、建物や木立の影。塗装に映ると、面の丸みが分かる
  const skyline = smoothstep(0.015, -0.015, up.sub(mx_fractal_noise_float(direction.xz.normalize().mul(5), 3).mul(0.16).add(kind === 'day' ? 0.24 : 0.1)))
  const ground = smoothstep(0.01, -0.03, up)
  const heaven = {
    day: mix(vec3(1.75, 1.8, 1.85), vec3(0.5, 0.78, 1.25), smoothstep(0, 0.65, up)).add(smoothstep(0, 0.45, cloud).mul(0.9)),
    room: mix(vec3(0.5, 0.48, 0.45), vec3(0.95, 0.93, 0.9), smoothstep(0.35, 0.6, up)).mul(cloud.mul(0.5).add(1)),
    night: mix(vec3(1.5, 1.05, 0.75), vec3(0.16, 0.2, 0.32), smoothstep(0, 0.4, up)).add(cloud.max(0).mul(0.25)),
  }[kind]
  const [dark, floor] = { day: [vec3(0.3, 0.32, 0.33), vec3(0.42, 0.39, 0.35)], room: [vec3(0.2, 0.17, 0.15), vec3(0.3, 0.26, 0.22)], night: [vec3(0.06, 0.06, 0.08), vec3(0.14, 0.13, 0.13)] }[kind]
  const material = new MeshBasicNodeMaterial({ side: BackSide })
  material.colorNode = mix(mix(heaven, dark, skyline.mul(kind === 'room' ? 0.7 : 1)), floor, ground)
  scene.add(new Mesh(new SphereGeometry(20, 48, 32), material))

  const box = new BoxGeometry(1, 1, 1)
  const shine = (tint: number, level: number, size: Vec3, at: Vec3): void => {
    const lamp = new Mesh(box, new MeshBasicNodeMaterial({ color: new Color(tint).multiplyScalar(level) }))
    lamp.scale.set(...size)
    lamp.position.set(...at)
    lamp.lookAt(0, 0, 0)
    scene.add(lamp)
  }
  if (kind === 'day') shine(0xfff0d8, 14, [3.4, 3.4, 0.1], [-8, 9, 9])
  if (kind === 'room') {
    for (const x of [-3.2, 3.2]) for (const z of [-3, 3]) shine(0xfff8ee, 12, [3, 0.5, 0.1], [x, 5.5, z])
    shine(0xe4eeff, 4.5, [2.2, 3, 0.1], [-9, 1.6, 2.5])
    shine(0xe4eeff, 4.5, [2.2, 3, 0.1], [-9, 1.6, -0.2])
  }
  if (kind === 'night') {
    for (const [x, z] of [[-4, -5], [5, 4], [-6, 6], [8, -7]] as const) shine(x < 0 ? 0xffc890 : 0xd4e2ff, 34, [0.8, 0.5, 0.1], [x, 4.6, z])
    for (let i = 0; i < 14; i++) shine(i % 3 === 0 ? 0xcfe0ff : 0xffcf8a, 7, [0.45, 0.6, 0.1], [Math.cos(i * 2.4) * 12, 0.9 + (i % 4) * 1.1, Math.sin(i * 2.4) * 12])
  }
  return scene
}

export interface Reflections {
  /** scene に映り込みを付ける。強さは、その現場の空の明るさに合わせる。kind を省くと照明から見分け、選んだ物を返す */
  apply(scene: Scene, kind?: Surroundings): Surroundings
  /** 夜の空の光のうち、写真から取る割合。その分だけ、空の光（HemisphereLight）を弱める。apply は自分で弱める */
  nightAmbient: number
  dispose(): void
}

const luminanceOf = ({ r, g, b }: Color): number => r * 0.2126 + g * 0.7152 + b * 0.0722

/** 影を落とす日差しがあれば昼、空の光が弱ければ夜、残りは室内とみなす */
function surroundingsOf(sunny: boolean, ambient: HemisphereLight | null): Surroundings {
  if (ambient && luminanceOf(ambient.color) < 0.2) return 'night'
  return sunny ? 'day' : 'room'
}

export function createReflections(renderer: WebGPURenderer, night: DataTexture | null): Reflections {
  // シェーダーを並行して作る間に焼くと、three の内部で同じ描画条件の撮影先が消え、作成に失敗する。始めに全種類を済ませておく
  const nodes = new Map<Surroundings, ReflectionNode>()
  const targets: RenderTarget[] = []
  const generator = new PMREMGenerator(renderer)
  const nightAmbient = night ? REALISM.hdri.ambient : 0
  for (const kind of ['day', 'room', 'night'] as const) {
    if (kind === 'night' && night) {
      const scale = REALISM.hdri.level / bake('夜の街の HDRI', () => calmLamps(night))
      const target = generator.fromEquirectangular(night)
      night.dispose()
      targets.push(target)
      nodes.set('night', new ReflectionNode(target.texture, scale, nightAmbient))
      nodes.set('lateNight', new ReflectionNode(target.texture, scale))
      continue
    }
    const scene = paintSurroundings(kind)
    const target = generator.fromScene(scene, 0.01)
    disposeSceneResources(scene)
    targets.push(target)
    const node = new ReflectionNode(target.texture)
    nodes.set(kind, node)
    if (kind === 'night') nodes.set('lateNight', node)
  }
  generator.dispose()
  return {
    nightAmbient,
    apply(scene, kind) {
      let ambient: HemisphereLight | null = null
      let sunny = false
      scene.traverse((object) => {
        if (object instanceof HemisphereLight) ambient ??= object
        if (object instanceof DirectionalLight && object.castShadow && object.intensity >= 0.8) sunny = true
      })
      const sky = ambient as HemisphereLight | null
      const chosen = kind ?? surroundingsOf(sunny, sky)
      scene.environmentNode = nodes.get(chosen) ?? null
      scene.environmentIntensity = ((sky ? sky.intensity * luminanceOf(sky.color) : 0.3) / Math.PI) * (chosen === 'room' ? FINISH.indoorReflection : 1)
      if (chosen === 'night' && sky) sky.intensity *= 1 - nightAmbient
      return chosen
    },
    dispose() {
      for (const target of targets) target.dispose()
      nodes.clear()
    },
  }
}
