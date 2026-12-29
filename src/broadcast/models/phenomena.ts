import {
  AdditiveBlending,
  BackSide,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  NormalBlending,
  type Node,
  PlaneGeometry,
  type Texture,
  Vector2,
} from 'three/webgpu'
import {
  abs,
  Break,
  cameraPosition,
  color,
  cos,
  float,
  Fn,
  fract,
  hash,
  If,
  instanceIndex,
  Loop,
  max,
  min,
  mix,
  modelWorldMatrixInverse,
  normalLocal,
  normalView,
  normalWorld,
  positionGeometry,
  positionLocal,
  screenCoordinate,
  sin,
  smoothstep,
  texture,
  time,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { createNoiseVolume, createPuffVolume } from '../../scene/noiseVolume.ts'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import { clamp01, markDynamic, smooth, type Vec3 } from '../kit.ts'

export interface Phenomenon {
  object: Group
  /** progress は現れてから終わるまで（0〜1）。null は不在 */
  setProgress(progress: number | null): void
}

/** キノコ雲の形（m）。傘の輪の半径と高さ・瘤の大きさ・光を足し合わせる刻みの上限 */
const CLOUD = {
  ringRadius: 25,
  ringHeight: 66,
  puff: 13,
  steps: 44,
  /** 煙が湧き上がる速さ（m/秒） */
  rise: 2.2,
} as const

/** 市街地の奥に立ち上るキノコ雲。原点は爆心の地表、高さは約 100m。煙の厚みを、視線に沿って足し合わせて描く。 */
export function createMushroomCloud(): Phenomenon {
  const object = markDynamic(new Group())
  const heat = uniform(1)
  const puffAt = createPuffVolume()
  const { ringRadius, ringHeight, puff, steps, rise } = CLOUD

  /** 瘤を付ける前の、滑らかな輪郭までの距離。内側は負 */
  const outline = (p: Node<'vec3'>): Node<'float'> => {
    const r = p.xz.length()
    const crown = vec2(r.div(37), p.y.sub(77).div(20)).length().sub(1).mul(20)
    const ring = vec2(r.sub(ringRadius), p.y.sub(ringHeight)).length().sub(14)
    const girth = p.y.max(0).div(-8).exp().mul(12).add(smoothstep(36, 60, p.y).mul(6)).add(8.5)
    const stem = max(r.sub(girth).mul(0.85), p.y.sub(74))
    const skirt = vec2(r.div(40), p.y.sub(2).div(9)).length().sub(1).mul(9)
    return min(min(crown, ring), min(stem, skirt))
  }
  /** 瘤の高さ（0〜1）。湧き上がって見えるよう、模様は上へ流れる */
  const billow = (p: Node<'vec3'>): Node<'float'> => {
    const flow = vec3(p.x, p.y.sub(time.mul(rise)), p.z).div(puff)
    return puffAt(flow).mul(0.78).add(puffAt(flow.mul(3.3)).mul(0.22))
  }
  const swell = (p: Node<'vec3'>): Node<'float'> => smoothstep(40, 62, p.y).mul(9).add(9)

  const marched = Fn(() => {
    const origin = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz
    const ray = positionGeometry.sub(origin).normalize().toVar()
    // 刻みの縞が見えないよう、始点を画素ごとにずらす
    const gone = hash(screenCoordinate.x.add(screenCoordinate.y.mul(1931))).mul(1.4).toVar()
    const light = vec3(0).toVar()
    const clear = float(1).toVar()
    Loop(steps, () => {
      const p = positionGeometry.add(ray.mul(gone)).toVar()
      const rough = outline(p).toVar()
      const depth = swell(p).toVar()
      const away = rough.sub(depth.mul(0.75)).toVar()
      // 瘤の届かない所は、模様を読まずに飛ばす
      If(away.lessThan(1.5), () => {
        const height = billow(p).toVar()
        away.assign(rough.sub(height.sub(0.25).mul(depth)))
        If(away.lessThan(1), () => {
          // 光の来る側へ少し進んだ所との差で、面の向きを知る
          const lit = vec3(-0.45, 0.75, 0.48).mul(3.2)
          const ahead = p.add(lit).toVar()
          const facing = outline(ahead).sub(billow(ahead).sub(0.25).mul(depth)).sub(away).div(3.2)
          const shade = facing.mul(0.5).add(0.45).clamp(0, 1).mul(smoothstep(0.22, 0.68, height).mul(0.85).add(0.15))
          const smoke = mix(color(0x0b0706), color(0x8a6552), shade.pow(1.3))
          // 芯と傘の裏ほど熱く、瘤の谷間から火が覗く
          const core = smoothstep(47, 6, p.xz.length()).mul(smoothstep(100, 42, p.y)).mul(0.9).add(0.1)
          const ember = smoothstep(0.58, 0.26, height).pow(1.4).mul(core).mul(heat)
          const fire = mix(color(0xff2a04), color(0xffa838), ember.min(1)).mul(ember.mul(3))
          const under = color(0xff5a1c).mul(core).mul(shade.oneMinus()).mul(heat).mul(0.09)
          // 地面と交わる線が出ないよう、根元は薄れさせる
          const taken = away.oneMinus().div(2.4).clamp(0, 1).mul(0.8).mul(smoothstep(-1, 9, p.y)).mul(clear).toVar()
          light.addAssign(smoke.add(fire).add(under).mul(taken))
          clear.subAssign(taken)
        })
      })
      gone.addAssign(max(away.mul(0.72), 0.9))
      If(clear.lessThan(0.04).or(gone.greaterThan(118)), () => {
        Break()
      })
    })
    const cover = clear.oneMinus()
    return vec4(light.div(max(cover, 0.001)), smoothstep(0, 0.94, cover))
  })
  const material = new MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false })
  material.colorNode = marched()
  // 煙を包む、くびれのない殻。くびれさせると、重なった面で二重に計算してしまう
  const hull = [[0, -3], [50, -3], [54, 50], [54, 88], [34, 108], [0, 110]].map(([x, y]) => new Vector2(x, y))
  const plume = new Mesh(new LatheGeometry(hull, 28), material)
  object.add(plume)

  // 地表を走る衝撃波の土煙
  const ringMaterial = new MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending })
  const ringFade = uniform(0)
  const around = vec3(positionGeometry.x.mul(9), uv().y.mul(1.5).sub(time.mul(0.4)), positionGeometry.z.mul(9))
  const dust = puffAt(around).mul(1.3)
  ringMaterial.colorNode = mix(color(0xff6a2a), color(0xffc890), dust.min(1)).mul(dust)
  ringMaterial.opacityNode = smoothstep(uv().y.sub(0.1), uv().y.add(0.35), dust.mul(0.95)).mul(float(1).sub(uv().y).pow(1.3)).mul(ringFade)
  const ring = new Mesh(new CylinderGeometry(1.06, 1, 1, 96, 1, true), ringMaterial)
  object.add(ring)

  return {
    object,
    setProgress(progress) {
      object.visible = progress !== null
      if (progress === null) return
      const grow = 1 - (1 - clamp01(progress)) ** 2.4
      plume.scale.set(0.25 + grow * 1.05, 0.12 + grow * 0.92, 0.25 + grow * 1.05)
      heat.value = 1.5 - grow * 0.75
      const spread = 12 + 190 * clamp01(progress * 2.2)
      ring.scale.set(spread, 16, spread)
      ring.position.y = 8
      ringFade.value = 0.9 * (1 - smooth(0.12, 0.45, progress))
    },
  }
}

/** 燃えながら落ちる巨大隕石。原点は岩の中心、半径は約 1。 */
export function createMeteor(): Phenomenon {
  const object = markDynamic(new Group())
  const noiseAt = createNoiseVolume()
  const puffAt = createPuffVolume()
  const p = positionGeometry
  // 大きく欠けた塊に、空気で削られた指の跡のような窪みを付ける
  const shape = (at: Node<'vec3'>): Node<'float'> => noiseAt(at.mul(1.25), 2).mul(0.34).sub(puffAt(at.mul(2.4)).mul(0.13))
  const rock = new MeshBasicNodeMaterial({ fog: false })
  rock.positionNode = positionLocal.add(normalLocal.mul(shape(p)))
  const relief = (at: Node<'vec3'>): Node<'float'> => shape(at).add(noiseAt(at.mul(7), 3).mul(0.05))
  const height = relief(p)
  // 下で燃える空気に照らされる面ほど明るい
  const below = vec3(0.1, -0.05, 0.03)
  const lean = height.sub(relief(p.add(below))).mul(9)
  const front = smoothstep(0.55, -1, p.y.sub(lean.mul(0.25)))
  const lit = front.mul(1.1).add(lean).clamp(0, 1.6)
  const vein = smoothstep(0.05, 0, abs(noiseAt(p.mul(2.3).add(vec3(0, time.mul(0.05), 0)), 3)))
  const crust = mix(color(0x0b0706), color(0x5a3422), height.mul(1.6).add(0.55).clamp(0, 1))
  rock.colorNode = crust
    .mul(lit.mul(1.5).add(0.25))
    .add(color(0xff3c0a).mul(vein).mul(front.mul(1.6).add(0.35)))
    .add(mix(color(0xe02a04), color(0xffb050), front.pow(2)).mul(front.pow(2.2)).mul(lean.mul(0.8).add(0.75).clamp(0.12, 1.5)).mul(1.25))
  object.add(new Mesh(new IcosahedronGeometry(1, 30), rock))

  const blaze = (): MeshBasicNodeMaterial => new MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending })
  // 炎と煙の尾。外側ほど薄い筒を重ねる
  const tail = (radius: number, length: number, tint: number, strength: number, veil = false): void => {
    const material = blaze()
    const up = uv().y
    const flow = noiseAt(vec3(p.x.mul(2.6), p.y.mul(0.62).sub(time.mul(2.4)), p.z.mul(2.6)).add(radius * 7), 4)
    const edge = abs(normalWorld.z).pow(1.6)
    material.colorNode = mix(color(tint), color(0xffd890), float(1).sub(up).pow(6)).mul(strength)
    // 先へ行くほど、炎が舌のように千切れる
    material.opacityNode = float(1).sub(up).pow(1.4).mul(smoothstep(up.mul(0.5).sub(0.4), up.mul(0.4).add(0.45), flow)).mul(edge).mul(smoothstep(0, 0.2, up))
    if (veil) {
      // 足し合わせるだけだと、奥の月が白く透ける。岩の後ろ側の1枚で隠す
      material.blending = NormalBlending
      material.side = BackSide
      material.colorNode = mix(color(tint), color(0xff8a30), smoothstep(-0.3, 0.5, flow)).mul(strength)
      material.opacityNode = smoothstep(0.85, 0.4, up.sub(flow.mul(0.2))).mul(smoothstep(0.08, 0.17, up)).mul(smoothstep(0.05, 0.45, abs(normalWorld.z)))
    }
    const mesh = new Mesh(new CylinderGeometry(radius * 0.32, radius, length, 48, 1, true), material)
    mesh.position.y = length / 2 - 0.35
    object.add(mesh)
  }
  tail(1.1, 5, 0xb02404, 0.9, true)
  tail(1.05, 5.5, 0xff5a18, 1.2)
  tail(1.4, 4.2, 0xff2c08, 0.8)
  tail(0.7, 7, 0xff8a30, 1.4)

  // 剥がれて後ろへ流れる、燃えかすの筋
  const shed = blaze()
  const id = float(instanceIndex)
  const [lot, side, pace] = [hash(id), hash(id.add(71)), hash(id.add(143))]
  const life = fract(time.mul(pace.mul(0.35).add(0.3)).add(lot))
  const turn = side.mul(Math.PI * 2)
  const out = life.mul(0.45).add(0.75).add(lot.mul(0.35))
  shed.positionNode = vec3(
    cos(turn).mul(out).add(p.x.mul(pace.mul(0.014).add(0.007))),
    life.mul(5.5).sub(0.6).add(p.y.mul(pace.mul(0.3).add(0.12))),
    sin(turn).mul(out),
  )
  shed.colorNode = mix(color(0xffb060), color(0xff3a08), life).mul(1.3)
  shed.opacityNode = smoothstep(0.5, 0, abs(uv().x.sub(0.5))).mul(smoothstep(0, 0.25, uv().y)).mul(smoothstep(1, 0.4, uv().y)).mul(life.oneMinus()).mul(smoothstep(0, 0.1, life))
  const cinders = new InstancedMesh(new PlaneGeometry(1, 1), shed, 46)
  cinders.frustumCulled = false
  const still = new Matrix4()
  for (let i = 0; i < cinders.count; i++) cinders.setMatrixAt(i, still)
  object.add(cinders)

  return {
    object,
    setProgress(progress) {
      object.visible = progress !== null
    },
  }
}

export interface LensPrints {
  /** 中継カメラの子として置く */
  object: Group
  /** seconds は枠が始まってからの秒数。null は不在 */
  update(seconds: number | null): void
}

/** レンズの内側に張り付く濡れた手形。picture は createHandprint の一枚絵。 */
export function createLensPrints(picture: Texture): LensPrints {
  const object = markDynamic(new Group())
  const { handprintAt, handprintDripSeconds } = ANOMALY_TIMING
  const layout = [
    { x: -0.036, y: -0.004, roll: 0.2, mirror: 1 },
    { x: 0.112, y: -0.022, roll: -0.12, mirror: -1 },
  ]
  const prints = layout.map(({ x, y, roll, mirror }) => {
    const reveal = uniform(0)
    const strength = uniform(0)
    const material = new MeshBasicNodeMaterial({ map: picture, transparent: true, depthTest: false, depthWrite: false, fog: false, side: DoubleSide })
    const ink = texture(picture, uv())
    // 濡れた膜の照り。暗いホームでも、輪郭が拾える明るさにする
    material.colorNode = ink.rgb.mul(0.8)
    // 滴は上から下へ、時間をかけて伸びる
    material.opacityNode = ink.a.mul(smoothstep(float(1).sub(reveal), float(1.03).sub(reveal), uv().y)).mul(strength)
    const mesh = new Mesh(new PlaneGeometry(0.136, 0.204), material)
    mesh.position.set(x, y, -0.5)
    mesh.rotation.z = roll
    mesh.renderOrder = 20
    object.add(mesh)
    return { mesh, mirror, reveal, strength }
  })
  return {
    object,
    update(seconds) {
      object.visible = seconds !== null
      if (seconds === null) return
      prints.forEach(({ mesh, mirror, reveal, strength }, i) => {
        const age = seconds - handprintAt[i]
        const hit = smooth(0, 0.09, age)
        strength.value = hit
        reveal.value = 0.64 + 0.36 * clamp01(age / handprintDripSeconds) ** 0.7
        const press = 1.18 - 0.18 * hit
        mesh.scale.set(press * mirror, press, 1)
      })
    },
  }
}

/** 水滴の形。上が尖り、下が丸い。半径 1 の球とほぼ同じ大きさ */
export function createDropGeometry(): LatheGeometry {
  const profile = [[0, -1], [0.45, -0.9], [0.82, -0.58], [1, -0.12], [0.88, 0.34], [0.58, 0.82], [0.28, 1.3], [0.09, 1.75], [0, 1.95]] as const
  return new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), 14)
}

/** 透き通った水滴。向こうが透け、縁と、光を集める底だけが明るい。brightness は周りの明るさ */
export function createDropMaterial(brightness: number): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const rim = float(1).sub(normalView.z.clamp(0, 1)).pow(2)
  const sparkle = smoothstep(0.88, 0.97, normalView.dot(vec3(-0.46, 0.5, 0.73)))
  const gathered = smoothstep(0.15, 0.95, normalView.y.negate())
  material.colorNode = color(0x46566c).mul(rim.mul(0.9).add(0.15)).add(color(0x9db4d0).mul(gathered).mul(0.55)).add(sparkle).mul(brightness)
  material.opacityNode = rim.mul(0.55).add(gathered.mul(0.35)).add(sparkle).add(0.25).min(1)
  return material
}

export interface Drips {
  mesh: InstancedMesh
  /** seconds は滴り始めてからの秒数。null は不在 */
  update(seconds: number | null): void
}

/** ANM-13: 髪や肩の先（sources）に溜まっては落ちる水滴。floor は落ちて消える高さ。 */
export function createDrips(sources: readonly Vec3[], floor: number): Drips {
  const mesh = new InstancedMesh(createDropGeometry(), createDropMaterial(2.6), sources.length)
  mesh.frustumCulled = false
  const matrix = new Matrix4()
  return {
    mesh,
    update(seconds) {
      mesh.visible = seconds !== null
      if (seconds === null) return
      sources.forEach(([x, y, z], i) => {
        // 膨らむ間は先端に留まり、重くなると落ちる
        const period = 0.85 + ((i * 0.37) % 1) * 0.9
        const local = (seconds + i * 0.61) % period
        const swell = period * 0.55
        const fall = Math.max(local - swell, 0)
        const height = y - 4.9 * fall ** 2
        const size = height < floor ? 0 : 0.0048 * smooth(0, swell, local)
        const stretch = 1.2 + Math.min(fall * 14, 3)
        matrix.makeScale(size, size * stretch, size).setPosition(x, height, z)
        mesh.setMatrixAt(i, matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}
