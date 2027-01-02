import { Box3, Color, type FogExp2, type HemisphereLight, InstancedMesh, type Material, Mesh, MeshBasicMaterial, MeshStandardNodeMaterial, type Object3D, type Scene, type Texture, Vector3, Vector4 } from 'three/webgpu'
import { float, fract, materialColor, max, min, mix, positionWorld, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { REALISM } from '../broadcast/broadcastConfig.ts'
import type { Sky } from '../broadcast/fieldKit.ts'

/** 見逃した異変が変える、町全体の様子。何もなければ CALM */
export interface TownMood {
  /** 電気が来ているか。false なら、街灯も店も遠くの町も消える（ANM-57） */
  power: boolean
  /** 停電の間の、204号室の窓の明るさ（0〜1）。null は消えている */
  home: number | null
  /** 人の住む灯がないか。街灯だけは点いている（ANM-52） */
  empty: boolean
  /** 看板の名前が、塗りつぶされているか（ANM-14） */
  inked: boolean
  /** 水に浸かった高さ（m）。0 は浸かっていない（ANM-06） */
  flood: number
  /** 真昼になっているか（ANM-63） */
  noon: boolean
  /** 抜け落ちて、無くなった地面の範囲。null は無事（ANM-40） */
  chasm: Chasm | null
  /** 南の空の、燃える赤さ（0〜1。ANM-03） */
  blaze: number
}

/** 地面の抜けた範囲（m）。縁は、edge のぶんだけ波打つ */
export interface Chasm {
  x: readonly [number, number]
  z: readonly [number, number]
}

/** 抜けた縁の乱れ。町の側（シェーダー）と、崖の形（traceGround.ts）で同じ式を使う。t は縁に沿った位置（m） */
export const RAGGED = [[1.9, 0.16], [5.3, 0.07], [13.7, 0.03]] as const

export const CALM: Readonly<TownMood> = { power: true, home: null, empty: false, inked: false, flood: 0, noon: false, chasm: null, blaze: 0 }

/** 町の看板と窓の材質に付ける印。townKit.ts が付ける */
export const SIGNS = 'signs'
/** 停電の間も消えない灯の材質に付ける印。灯荘の廊下の灯 */
export const HOME_LIGHT = 'homeLight'

const LOOK = {
  night: { fog: 0x0c0f16, density: 0.019, sky: 0x5a6c90, ground: 0x2c2620, light: 2.3, environment: 0.11 },
  noon: { fog: 0xa9bccb, density: 0.0042, sky: 0xbcd4f2, ground: 0x8c8272, light: 3.1, environment: 0.6 },
  /** 昼の、遠くの山とビルの明るさ。灯を計算しない絵なので、ここで上げる */
  farNoon: [4.6, 4.9, 5.2],
} as const

/** 縁の波打ちの分まで含めた、抜け落ちた範囲の余白（m） */
const RIM = 0.5

/** その物の面が、抜け落ちた範囲に掛かっているか。掛からない物まで穴あきの材質にすると、町全体が約5ms 重くなる */
function reaches(part: Mesh, chasm: Chasm): boolean {
  const hole = new Box3(new Vector3(chasm.x[0] - RIM, -0.4, chasm.z[0] - RIM), new Vector3(chasm.x[1] + RIM, 0.4, chasm.z[1] + RIM))
  part.updateWorldMatrix(true, false)
  if (part instanceof InstancedMesh) {
    part.computeBoundingBox()
    return part.boundingBox !== null && part.boundingBox.clone().applyMatrix4(part.matrixWorld).intersectsBox(hole)
  }
  const { geometry, matrixWorld } = part
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  if (!geometry.boundingBox?.clone().applyMatrix4(matrixWorld).intersectsBox(hole)) return false
  const { position } = geometry.attributes
  const { index } = geometry
  const face = new Box3()
  const corner = new Vector3()
  for (let i = 0; i < (index ?? position).count; i += 3) {
    face.makeEmpty()
    for (let k = i; k < i + 3; k++) face.expandByPoint(corner.fromBufferAttribute(position, index ? index.getX(k) : k).applyMatrix4(matrixWorld))
    if (face.intersectsBox(hole)) return true
  }
  return false
}

export interface TownDress {
  /** 物の材質と、空・霧を、その様子に合わせる。様子が変わるときだけ呼ぶ */
  wear(mood: Readonly<TownMood>): void
}

/** 店の名前を塗りつぶす濃さ（0〜1）。町の絵の、看板と袖看板の並ぶ所だけに掛かる。並びは townKit.ts の layOut と同じ */
function inkOver() {
  const px = vec2(uv().x, float(1).sub(uv().y)).mul(2048)
  /** 1枚ごとの枠の中の位置（0〜1）と、枠ごとの癖 */
  const board = vec2(fract(px.x.div(512)), fract(px.y.sub(336).div(80)))
  const blade = vec2(fract(px.x.div(102)), fract(px.y.sub(1144).div(232)))
  const inBoards = smoothstep(335, 336, px.y).mul(smoothstep(1137, 1136, px.y))
  const inBlades = smoothstep(1143, 1144, px.y).mul(smoothstep(1609, 1608, px.y))
  // 刷毛で横に塗った跡。縁と両端が、少し乱れる
  const rough = sin(px.x.mul(0.05)).mul(0.02).add(sin(px.x.mul(0.017).add(px.y.mul(0.05))).mul(0.035))
  const edge = sin(px.y.mul(0.5)).mul(0.005).add(sin(px.y.mul(0.17).add(px.x.mul(0.004))).mul(0.012))
  const wide = smoothstep(0.44, 0.425, board.x.sub(0.5).add(edge).abs()).mul(smoothstep(0.4, 0.36, board.y.sub(0.5).add(rough).abs()))
  const tall = smoothstep(0.41, 0.36, blade.x.sub(0.5).add(edge.mul(2)).abs()).mul(smoothstep(0.455, 0.44, blade.y.sub(0.5).add(rough).abs()))
  return min(inBoards.mul(wide).add(inBlades.mul(tall)), 1)
}

/**
 * 町の物の材質を、丸ごと着替えさせる。放送と共有している材質は書き換えず、町の物だけに別の材質を割り当てる。
 * roots は、着替える物の入った区画。photoShare は、空の光のうち、夜の街の写真から取る割合
 */
export function createTownDress(scene: Scene, roots: readonly Object3D[], far: Object3D, sky: Sky, ground: HemisphereLight, photoShare: number, screen: (level: number | null) => void): TownDress {
  const own = new WeakMap<Mesh, Material>()
  const spare = new Map<string, WeakMap<Material, Material>>()
  const level = uniform(1)
  const gap = uniform(new Vector4())
  const fog = scene.fog as FogExp2

  /** 浸かった所は、赤茶けて暗く、水の引いた線が残る */
  const stain = () => {
    const wave = sin(positionWorld.x.mul(1.7).add(positionWorld.z.mul(0.9))).mul(0.018).add(sin(positionWorld.x.mul(7.3).sub(positionWorld.z.mul(6.1))).mul(0.01))
    const height = level.add(wave).sub(positionWorld.y)
    const under = smoothstep(0, 0.02, height)
    const line = smoothstep(0.13, 0, height).mul(under)
    // 何度か引きかけて止まった、薄い線
    const older = max(smoothstep(0.02, 0, height.sub(0.31).abs()), smoothstep(0.014, 0, height.sub(0.52).abs()))
    const soaked = mix(vec3(0.42, 0.115, 0.08), vec3(0.17, 0.03, 0.022), max(line, older.mul(0.6)))
    return mix(vec3(1), soaked, under)
  }

  /** 抜け落ちた範囲の外か */
  const solid = () => {
    const { x, y, z } = positionWorld
    const [[a, p], [b, q], [c, r]] = RAGGED
    const wave = (t: typeof x) => sin(t.mul(a)).mul(p).add(sin(t.mul(b)).mul(q)).add(sin(t.mul(c)).mul(r))
    const [alongX, alongZ] = [wave(x), wave(z)]
    const inside = x.greaterThan(gap.x.add(alongZ)).and(x.lessThan(gap.y.add(alongZ))).and(z.greaterThan(gap.z.add(alongX))).and(z.lessThan(gap.w.add(alongX)))
    return inside.and(y.lessThan(0.4)).and(y.greaterThan(-0.4)).not()
  }

  const cut = (source: Material, { power, empty, inked, flood, chasm }: Readonly<TownMood>): Material => {
    if (source.userData[HOME_LIGHT]) return source
    const signs = source.userData[SIGNS] === true
    if (source instanceof MeshStandardNodeMaterial) {
      const shines = signs || source.emissive.getHex() > 0 || source.emissiveNode !== null
      const dark = shines && (!power || (empty && signs))
      const wet = flood > 0 && !shines && !source.transparent
      const holed = chasm !== null && !shines && !source.transparent
      if (!dark && !wet && !holed && !(inked && signs)) return source
      const made = source.clone()
      if (holed) made.maskNode = solid()
      if (wet) made.colorNode = (source.colorNode ? vec3(source.colorNode as unknown as ReturnType<typeof vec3>) : materialColor).mul(stain())
      if (inked && signs) {
        const bare = mix(texture(source.map as Texture, uv()).rgb, vec3(0.004), inkOver())
        made.colorNode = bare.mul(vec3(source.color.r, source.color.g, source.color.b))
        if (source.emissiveNode) made.emissiveNode = (source.emissiveNode as unknown as ReturnType<typeof vec3>).mul(float(1).sub(inkOver()))
      }
      if (dark) {
        made.emissiveNode = null
        made.emissive.setHex(0)
      }
      return made
    }
    if (source instanceof MeshBasicMaterial && !power) {
      const made = source.clone()
      // 遠くのビルは、影絵になる
      made.color.multiplyScalar(source.map && !source.transparent ? 0.018 : 0)
      return made
    }
    return source
  }

  const dressed = (source: Material, mood: Readonly<TownMood>, key: string): Material => {
    let made = spare.get(key)
    if (!made) spare.set(key, (made = new WeakMap()))
    let material = made.get(source)
    if (!material) made.set(source, (material = cut(source, mood)))
    return material
  }

  const swap = (root: Object3D, mood: Readonly<TownMood>, key: string): void =>
    root.traverse((part) => {
      if (!(part instanceof Mesh) || Array.isArray(part.material)) return
      let plain = own.get(part)
      if (!plain) own.set(part, (plain = part.material as Material))
      if (!key) part.material = plain
      else if (mood.chasm && !reaches(part, mood.chasm)) part.material = dressed(plain, { ...mood, chasm: null }, key.replace(/\+?holed/, ''))
      else part.material = dressed(plain, mood, key)
    })

  let worn = ''
  /** 遠景の、元の色 */
  const distant = new Map<MeshBasicMaterial, Color>()
  return {
    wear(mood) {
      const { power, empty, inked, flood, noon, chasm, blaze, home } = mood
      const key = [power ? '' : 'dark', empty ? 'empty' : '', inked ? 'inked' : '', flood > 0 ? 'wet' : '', chasm ? 'holed' : ''].filter(Boolean).join('+')
      level.value = flood || 1
      if (chasm) gap.value.set(chasm.x[0], chasm.x[1], chasm.z[0], chasm.z[1])
      if (key || worn) {
        for (const root of roots) swap(root, mood, key)
        // 遠くの町は、灯が消えるだけ
        const skyline = !power || empty ? 'dark' : ''
        far.traverse((part) => {
          // 山は、もとから灯がない
          if (part instanceof Mesh && part.material instanceof MeshBasicMaterial && part.material.vertexColors) return
          if (part instanceof Mesh) swap(part, { ...CALM, power: skyline === '' }, skyline)
        })
      }
      worn = key

      const look = noon ? LOOK.noon : LOOK.night
      fog.color.setHex(look.fog)
      fog.density = look.density * REALISM.fog
      ;(scene.background as Color).setHex(look.fog)
      scene.environmentIntensity = look.environment
      ground.color.setHex(look.sky)
      ground.groundColor.setHex(look.ground)
      ground.intensity = look.light * (1 - photoShare)
      sky.set({ stars: noon ? 0 : 1, day: noon ? 1 : 0, blaze })
      far.traverse((part) => {
        if (!(part instanceof Mesh) || !(part.material instanceof MeshBasicMaterial)) return
        if (!part.material.map && !part.material.vertexColors) return
        let color = distant.get(part.material)
        if (!color) distant.set(part.material, (color = part.material.color.clone()))
        part.material.color.copy(color)
        if (noon) part.material.color.multiply(new Color(...LOOK.farNoon))
      })
      screen(home)
    },
  }
}
