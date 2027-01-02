/**
 * 材質の仕上げ。一様な色・一様なつや・完全に滑らかな面はプラスチックに見えるため、
 * 模様のない材質すべてに、汚れ・つやのムラ・細かな凹凸・角の擦れを、シェーダーで足す。
 * 模様は立体のノイズ1枚から取るので、UV のない形でも継ぎ目が出ない。強さは FINISH（broadcastConfig.ts）
 */
import {
  Color,
  Data3DTexture,
  InstancedMesh,
  LinearFilter,
  Material,
  Mesh,
  MeshLambertMaterial,
  MeshLambertNodeMaterial,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  type Node,
  type Object3D,
  RepeatWrapping,
  RGBAFormat,
} from 'three/webgpu'
import { float, luminance, materialColor, materialMetalness, materialRoughness as givenRoughness, mix, modelViewMatrix, normalGeometry, normalView, normalWorldGeometry, positionGeometry, positionWorld, smoothstep, texture3D, vec3, vec4 } from 'three/tsl'
import { bake } from '../core/profiler.ts'
import { FINISH, REALISM } from './broadcastConfig.ts'
import { softenSurface } from './softSurface.ts'
import { createRandom } from './textures.ts'

const SIZE = 64
/** 重ねるノイズの、1辺の升目の数と強さ */
const OCTAVES = [[4, 0.5], [8, 0.28], [16, 0.16], [32, 0.06]] as const

/** 継ぎ目なく繰り返すノイズ。RGB に傾き、A に高さ（平均 0.5）を入れる。 */
function bakeGrain(): Data3DTexture {
  const random = createRandom(188)
  const height = new Float32Array(SIZE ** 3)
  for (const [cells, weight] of OCTAVES) {
    const lattice = Float32Array.from({ length: cells ** 3 }, () => random() - 0.5)
    const spots = Array.from({ length: SIZE }, (_, i) => {
      const at = (i / SIZE) * cells
      const low = Math.floor(at)
      const t = at - low
      return { low, high: (low + 1) % cells, t: t * t * (3 - 2 * t) }
    })
    let voxel = 0
    for (const z of spots) {
      for (const y of spots) {
        const rows = [y.low + z.low * cells, y.high + z.low * cells, y.low + z.high * cells, y.high + z.high * cells].map((row) => row * cells)
        const blends = [(1 - y.t) * (1 - z.t), y.t * (1 - z.t), (1 - y.t) * z.t, y.t * z.t]
        for (const x of spots) {
          let sum = 0
          for (let k = 0; k < 4; k++) sum += blends[k] * (lattice[rows[k] + x.low] * (1 - x.t) + lattice[rows[k] + x.high] * x.t)
          height[voxel++] += sum * weight
        }
      }
    }
  }
  const data = new Uint8Array(SIZE ** 3 * 4)
  const wrap = (i: number): number => (i + SIZE) % SIZE
  const level = (value: number): number => Math.min(Math.max(value * 255, 0), 255)
  for (let z = 0, voxel = 0; z < SIZE; z++) {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++, voxel++) {
        const at = (dx: number, dy: number, dz: number): number => height[wrap(x + dx) + wrap(y + dy) * SIZE + wrap(z + dz) * SIZE * SIZE]
        data[voxel * 4] = level(0.5 + (at(1, 0, 0) - at(-1, 0, 0)) * 3)
        data[voxel * 4 + 1] = level(0.5 + (at(0, 1, 0) - at(0, -1, 0)) * 3)
        data[voxel * 4 + 2] = level(0.5 + (at(0, 0, 1) - at(0, 0, -1)) * 3)
        data[voxel * 4 + 3] = level(0.5 + height[voxel] * 1.9)
      }
    }
  }
  const volume = new Data3DTexture(data, SIZE, SIZE, SIZE)
  volume.format = RGBAFormat
  volume.wrapS = RepeatWrapping
  volume.wrapT = RepeatWrapping
  volume.wrapR = RepeatWrapping
  volume.minFilter = LinearFilter
  volume.magFilter = LinearFilter
  volume.needsUpdate = true
  return volume
}

/**
 * てかりを抑えた粗さ。どの面も同じようにてかると、プラスチックに見える。
 * 滑らかな塗装や樹脂は鈍いつやに、半端なつやの物は、つや消しにする。水・ガラス・車の塗装（粗さ 0.13 以下）は、そのまま残す
 */
const { satin, polished, matte, metal } = REALISM.plain
const calmed = mix(
  mix(givenRoughness, givenRoughness.max(satin), smoothstep(0.13, 0.2, givenRoughness)),
  givenRoughness.max(matte),
  smoothstep(polished, polished + 0.25, givenRoughness),
)
const calmedMetal = mix(givenRoughness, givenRoughness.max(metal), smoothstep(0.17, 0.28, givenRoughness))
const materialRoughness = mix(calmed, calmedMetal, smoothstep(0.15, 0.6, materialMetalness)).mul(REALISM.roughness).clamp(0, 1) as Node<'float'>

/** 濡れた物・目・果物など、つやが要る材質。てかりを抑える仕上げの対象から外す */
export function keepGloss<T extends MeshStandardNodeMaterial>(material: T): T {
  material.roughnessNode = givenRoughness
  return material
}
/** 絵の具のような鮮やかさを、少し抑えた色 */
const calmColor = mix(vec3(luminance(materialColor.rgb)), materialColor.rgb, REALISM.plain.saturation)

export type FinishPlace = keyof typeof FINISH.places

interface Finish {
  color: Node<'vec4'>
  roughness: Node<'float'>
  normal: Node<'vec3'>
}

function createFinish(volume: Data3DTexture, place: FinishPlace): Finish {
  const { grime, splash, streaks } = FINISH.places[place]
  // 動く物でも模様が流れないよう、形の中の位置から取る
  const at = positionGeometry.toVarying('v_finishAt')
  const [across, down] = [at.dFdx(), at.dFdy()]
  /** 1画素の大きさ（m） */
  const pixel = across.length().max(down.length()).max(1e-6)
  const grain = (spot: Node<'vec3'>): Node<'vec4'> => texture3D(volume, spot).level(float(0)) as unknown as Node<'vec4'>
  /** 模様が1画素より細かくなる距離では、ちらつかないよう消す */
  const visible = (tile: number): Node<'float'> => float(1).sub(smoothstep((tile / SIZE) * 0.7, (tile / SIZE) * 3, pixel))

  const broad = grain(at.div(FINISH.tiles.broad)).a
  const middleSeen = visible(FINISH.tiles.middle)
  const fineSeen = visible(FINISH.tiles.fine)
  // 消えている所では、同じ1点を読む。離れた点をばらばらに読むと、引きの映像が重くなる
  // 平らな面に同じ模様が縦横に並んで見えないよう、斜めに切る
  const slanted = vec3(at.x.mul(0.8).add(at.y.mul(0.36)).add(at.z.mul(0.48)), at.y.mul(0.8).sub(at.x.mul(0.6)), at.z.mul(0.88).sub(at.x.mul(0.29)).sub(at.y.mul(0.38)))
  const middle = grain(slanted.div(FINISH.tiles.middle).mul(middleSeen.greaterThan(0).select(float(1), float(0))))
  const fine = grain(at.div(FINISH.tiles.fine).mul(fineSeen.greaterThan(0).select(float(1), float(0))))
  const smudge = middle.a.sub(0.5).mul(middleSeen)

  // 床や路面は、低い灯を浅い角度で受けるので、わずかなむらやうねりでも木漏れ日のような斑になる。水平な面では 0 にする
  const notFloor = smoothstep(0.6, 0.95, normalWorldGeometry.y).oneMinus()
  // 屋外では、雨が汚れを縦の筋に流す。上下に長く伸ばした模様を、立った面にだけ付ける
  const upright = smoothstep(0.75, 0.35, normalWorldGeometry.y.abs())
  const streak = streaks > 0 ? smoothstep(0.5, 0.95, grain(at.mul(vec3(4.2, 0.2, 4.2)).div(FINISH.tiles.broad)).a.add(smudge.mul(0.25))).mul(upright).mul(streaks) : float(0)
  const mud = splash > 0 ? smoothstep(0.42, 0, positionWorld.y).mul(smoothstep(0.3, 0.7, broad.add(smudge))).mul(notFloor).mul(splash) : float(0)
  // 細かな点の汚れ。大きなむらの濃い所に集まる
  const specks = smoothstep(0.58, 0.95, fine.a).mul(fineSeen).mul(smoothstep(0.4, 0.75, broad)).mul(grime)

  // 出っ張った角は擦れて色が薄くなり、へこんだ隅には汚れが溜まる
  const facing = normalGeometry.toVarying('v_finishFacing')
  const bend = facing.dFdx().dot(across).add(facing.dFdy().dot(down)).div(pixel.mul(pixel))
  const worn = smoothstep(70, 260, bend).mul(notFloor).mul(smoothstep(0.42, 0.72, smudge.add(0.5))).mul(FINISH.wear)
  const pooled = smoothstep(-20, -140, bend).mul(0.5)
  // つやのある塗装やガラスは、雨で流れて汚れが残りにくい
  const clinging = smoothstep(0.15, 0.6, materialRoughness).mul(0.75).add(0.25)
  const soiled = streak.add(mud).add(specks).mul(clinging).add(pooled).clamp(0, 1)

  // 上を向いた面には、薄く埃が積もる
  const dust = normalWorldGeometry.y.max(0).mul(broad).mul(FINISH.dust)

  const shade = float(1).add(broad.sub(0.5).add(smudge.mul(0.5)).mul(FINISH.mottle))
  const tint = mix(vec3(shade), vec3(...new Color(FINISH.grimeTint).toArray()).mul(shade), soiled).mul(worn.add(1))
  // ガラスや磨いた面を曇らせない
  const dulling = smoothstep(0.05, 0.4, materialRoughness).mul(0.85).add(0.15)

  // つやのない面のむらを強くすると、路面に木漏れ日のような斑が出る
  const uneven = smoothstep(0.7, 0.3, materialRoughness).mul(0.85).add(0.15).mul(FINISH.gloss)

  const strength = mix(float(FINISH.relief.glossy), float(FINISH.relief.matte), smoothstep(0.3, 0.85, materialRoughness)).mul(smoothstep(0.08, 0.3, materialRoughness))
  const slope = middle.rgb.sub(0.5).mul(middleSeen).mul(notFloor).mul(FINISH.relief.waves).add(fine.rgb.sub(0.5).mul(fineSeen)).mul(strength.mul(2))
  const lean = modelViewMatrix.mul(vec4(slope, 0)).xyz as Node<'vec3'>

  return {
    color: vec4(calmColor.mul(tint), 1) as unknown as Node<'vec4'>,
    roughness: materialRoughness
      .mul(smudge.add(broad.sub(0.5)).mul(dulling).mul(uneven).add(1))
      .add(soiled.mul(0.25).add(dust.mul(smoothstep(0.8, 0.5, materialRoughness))).add(fine.a.sub(0.5).mul(fineSeen).mul(0.08)).mul(dulling))
      .clamp(0.04, 1) as Node<'float'>,
    // 面に沿った向きの傾きだけを使う
    normal: normalView.sub(lean.sub(normalView.mul(lean.dot(normalView)))).normalize() as Node<'vec3'>,
  }
}

/** つやを計算しない材質（布・葉・樹脂など）の仕上げ。何枚も重なる物が多いので、大きなむらと埃だけにする */
function createPlainTint(volume: Data3DTexture): Node<'vec4'> {
  const broad = (texture3D(volume, positionGeometry.div(FINISH.tiles.broad)).level(float(0)) as unknown as Node<'vec4'>).a
  const settled = normalWorldGeometry.y.max(0).mul(broad).mul(FINISH.dust * 0.5)
  const tint = mix(vec3(float(1).add(broad.sub(0.5).mul(FINISH.mottle * 1.3))), vec3(...new Color(FINISH.grimeTint).toArray()), settled)
  return vec4(calmColor.mul(tint), 1) as unknown as Node<'vec4'>
}

let volume: Data3DTexture | null = null
let plainTint: Node<'vec4'> | null = null
const finishes = new Map<FinishPlace, Finish>()
const finished = new WeakSet<Material>()

const finishOf = (place: FinishPlace): Finish => {
  let made = finishes.get(place)
  if (!made) {
    volume ??= bake('材質の仕上げ', bakeGrain)
    made = createFinish(volume, place)
    finishes.set(place, made)
  }
  return made
}

/** ノードを使わない材質も、描くときに three がノードの材質へ写すので、同じ名前で足せる */
type Finishable = Material & { color: Color; map?: unknown; emissive: Color; emissiveIntensity: number; normalMap: unknown; roughnessMap?: unknown; bumpMap: unknown; colorNode?: Node | null; roughnessNode?: Node | null; normalNode?: Node | null }

const isFinishable = (material: Material): material is Finishable =>
  material instanceof MeshStandardNodeMaterial || material instanceof MeshStandardMaterial || material instanceof MeshLambertMaterial || material instanceof MeshLambertNodeMaterial

/** 人物の目や歯。汚れが付くと、異変に見える */
const CLEAN = /eye|cornea|teeth|tongue|mouth|brow|lash/i

/** 仕上げを掛けない物の userData に付ける印 */
export const UNFINISHED = 'unfinished'

/** 光る物・透ける物・切り抜きの葉や髪・模様を焼いてある材質には掛けない */
const isPlain = (material: Finishable): boolean =>
  !CLEAN.test(material.name) &&
  !material.transparent &&
  material.alphaTest === 0 &&
  !material.normalMap &&
  !material.bumpMap &&
  !material.roughnessMap &&
  !(material.emissiveIntensity > 0 && material.emissive.r + material.emissive.g + material.emissive.b > 0)

/** root の中の、模様のない材質すべてを仕上げる。シェーダーを作る前に呼ぶ。同じ材質には1度しか掛けない。 */
export function finishMaterials(root: Object3D, place: Exclude<FinishPlace, 'sign'>): void {
  root.traverse((object) => {
    if (!(object instanceof Mesh) || object.userData[UNFINISHED] === true) return
    // 面の向きを持たない形（粒や線）には、汚れの付きようがない
    if (!object.geometry.attributes.normal) return
    // 畑の白菜や雪の粒のように、何十も並ぶ小さな物。細かな汚れは見えず、重くなるだけ
    if (object instanceof InstancedMesh && object.count >= FINISH.crowd) return
    for (const material of (Array.isArray(object.material) ? object.material : [object.material]) as Material[]) {
      if (finished.has(material) || !isFinishable(material)) continue
      finished.add(material)
      // 人の肌と布は、自分の模様を持っているので、光の受け方だけを替える
      if (softenSurface(material)) {
        material.needsUpdate = true
        continue
      }
      if (!isPlain(material)) continue
      if (material instanceof MeshLambertMaterial || material instanceof MeshLambertNodeMaterial) {
        material.colorNode ??= plainTint ??= createPlainTint((volume ??= bake('材質の仕上げ', bakeGrain)))
        material.needsUpdate = true
        continue
      }
      const { color, roughness, normal } = finishOf(place === 'outdoor' && material.map ? 'sign' : place)
      // 自分で色やつやを決めている材質は、そこだけ任せる
      material.colorNode ??= color
      material.normalNode ??= normal
      material.roughnessNode ??= roughness
      material.needsUpdate = true
    }
  })
}
