/**
 * 人の肌と布の、光の受け方。標準の計算のままだと、肌は塗った人形に、布は塩ビに見える。
 * 肌: 光が中へ染みて、陰との境目が赤くにじむ / 布: 縁の毛羽が光を拾い、つやが出ない。強さは SOFT（broadcastConfig.ts）
 */
import { type LightingModel, type Material, type Node, type NodeBuilder, PhysicalLightingModel } from 'three/webgpu'
import { diffuseContribution, normalView, positionViewDirection, vec3 } from 'three/tsl'
import { SOFT } from './broadcastConfig.ts'

type DirectInput = Parameters<LightingModel['direct']>[0]

/** 標準の計算に、外から回り込む光を足す。 */
class SoftLightingModel extends PhysicalLightingModel {
  private readonly extra: (facing: Node<'float'>) => Node<'vec3'>

  constructor(extra: (facing: Node<'float'>) => Node<'vec3'>) {
    super()
    this.extra = extra
  }

  direct(input: DirectInput, builder: NodeBuilder): void {
    super.direct(input, builder)
    const light = input as unknown as { lightDirection: Node<'vec3'>; lightColor: Node<'vec3'> }
    const added = this.extra(normalView.dot(light.lightDirection) as Node<'float'>)
      .mul(light.lightColor)
      .mul(diffuseContribution)
      .mul(1 / Math.PI)
    ;(input.reflectedLight.directDiffuse as unknown as { addAssign(value: Node): void }).addAssign(added)
  }
}

const skin = (facing: Node<'float'>): Node<'vec3'> => {
  const wrap = vec3(...SOFT.skinBleed)
  return facing.add(wrap).div(wrap.add(1)).max(0).pow(1.5).sub(facing.max(0)).max(0) as Node<'vec3'>
}

const cloth = (facing: Node<'float'>): Node<'vec3'> => {
  const edge = normalView.dot(positionViewDirection).clamp().oneMinus().pow(3).mul(SOFT.clothFuzz)
  return vec3(facing.add(0.3).div(1.3).max(0).mul(edge))
}

const KINDS: [RegExp, () => LightingModel][] = [
  [/^skin$/, () => new SoftLightingModel(skin)],
  [/^(suit|coat|trousers|shirt|tie|vest|jacket|cloth|rag|citizen|lining)$/, () => new SoftLightingModel(cloth)],
]

/** 色を染め直した材質は、名前の代わりに、元の材質の名前をここへ書いておく */
export const noteSurface = (material: Material, name: string): void => {
  material.userData.surface = name
}

/** 人の肌か布なら、光の受け方を替えて true を返す。 */
export function softenSurface(material: Material): boolean {
  const name = String(material.userData.surface ?? material.name)
  const make = KINDS.find(([pattern]) => pattern.test(name))?.[1]
  if (!make) return false
  // ノードを使わない材質でも、描くときに three がそのまま写す
  ;(material as Material & { setupLightingModel?: () => LightingModel }).setupLightingModel = make
  return true
}
