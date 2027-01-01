import {
  AdditiveBlending,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  PlaneGeometry,
  type Texture,
  Vector2,
  Vector3,
} from 'three/webgpu'
import {
  Break,
  cameraPosition,
  color,
  float,
  Fn,
  hash,
  If,
  Loop,
  max,
  min,
  mix,
  modelWorldMatrixInverse,
  normalView,
  positionGeometry,
  screenCoordinate,
  smoothstep,
  texture,
  time,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { createPuffVolume } from '../../scene/noiseVolume.ts'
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

export interface Fireball {
  object: Group
  /**
   * seconds は現れてからの秒数で、null なら見えない。spot は、番組の座標から空の上の位置を求める。
   * from から to へ落ちる。戻り値は、落ちた瞬間の光の強さ（0〜1）
   */
  update(seconds: number | null, spot: (x: number, y: number) => Vector3, from: readonly [number, number], to: readonly [number, number], eye: Vector3): number
}

/** ANM-03: 空を横切って、山の向こうへ落ちる隕石。光る点と細い尾だけで、後に煙の筋が残る。間を空けて、いくつも落ちる。 */
export function createFireball(): Fireball {
  const object = markDynamic(new Group())
  const puffAt = createPuffVolume()
  const { meteorFall, meteorPeriod } = ANOMALY_TIMING
  const [burnt, age, flash] = [uniform(0), uniform(0), uniform(0)]
  const glowing = (): MeshBasicNodeMaterial => new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false, side: DoubleSide })
  const across = uv().y.sub(0.5).abs().mul(2)
  // 光る尾。頭は青白く、後ろほど橙へ冷える
  const streak = glowing()
  streak.colorNode = mix(color(0xff7a2c), color(0xe8f4ff), uv().x.pow(3)).mul(2.6)
  streak.opacityNode = uv().x.pow(2.2).mul(smoothstep(1, 0, across.div(uv().x.mul(0.85).add(0.12)))).mul(burnt)
  // 通った跡に残る煙。上の風で、少しずつ崩れて薄れる
  const trail = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: DoubleSide })
  const torn = puffAt(vec3(uv().x.mul(7), uv().y.mul(0.9).add(age.mul(0.02)), age.mul(0.05)))
  trail.colorNode = mix(color(0x5c6274), color(0xffa860), age.mul(-1.3).exp())
  trail.opacityNode = smoothstep(1, 0.1, across.add(torn.mul(age.mul(0.1).min(0.6)))).mul(uv().x.mul(0.7).add(0.12)).mul(smoothstep(meteorPeriod - 1, 0.4, age)).mul(0.5)
  // 頭の滲みと、落ちた所から広がる光
  const halo = (tint: number, level: Node<'float'>): MeshBasicNodeMaterial => {
    const material = glowing()
    const fade = uv().sub(0.5).length().mul(2).oneMinus().max(0)
    material.colorNode = color(tint).mul(fade.pow(3.4).mul(0.55).add(fade.pow(22).mul(9))).mul(level)
    return material
  }
  const plane = new PlaneGeometry(1, 1)
  const part = (material: MeshBasicNodeMaterial): Mesh => {
    const mesh = new Mesh(plane, material)
    mesh.matrixAutoUpdate = false
    mesh.frustumCulled = false
    object.add(mesh)
    return mesh
  }
  const impact = part(halo(0xffc890, flash))
  const smoke = part(trail)
  const tail = part(streak)
  const head = part(halo(0xfff0d8, burnt))
  const [a, b, along, side, out, middle] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  /** 2点を結ぶ、こちらを向いた帯 */
  const band = (mesh: Mesh, wide: number, eye: Vector3): void => {
    along.copy(b).sub(a)
    middle.copy(a).add(b).multiplyScalar(0.5)
    out.copy(eye).sub(middle).normalize()
    side.crossVectors(out, along).normalize().multiplyScalar(wide)
    mesh.matrix.makeBasis(along, side, out).setPosition(middle)
    mesh.matrixWorldNeedsUpdate = true
  }
  const dot = (mesh: Mesh, at: Vector3, wide: number, tall: number, eye: Vector3): void => {
    out.copy(eye).sub(at).normalize()
    side.set(0, 1, 0).cross(out).normalize()
    along.copy(out).cross(side).normalize()
    mesh.matrix.makeBasis(side.multiplyScalar(wide), along.multiplyScalar(tall), out).setPosition(at)
    mesh.matrixWorldNeedsUpdate = true
  }
  return {
    object,
    update(seconds, spot, from, to, eye) {
      object.visible = seconds !== null
      if (seconds === null) return 0
      const number = Math.floor(seconds / meteorPeriod)
      const clock = seconds - number * meteorPeriod
      // 1つごとに、落ちる所をずらす
      const shift = [0, -90, 70, -40, 110][number % 5]
      const at = (t: number): Vector3 => spot(from[0] + shift * 0.6 + (to[0] - from[0] + shift * 0.4) * t, from[1] + (to[1] - from[1]) * t)
      const fall = clock / meteorFall
      const reached = Math.min(fall, 1)
      burnt.value = fall < 1 ? smooth(0, 0.12, fall) * (0.85 + 0.15 * Math.sin(seconds * 61)) * (0.55 + fall * 0.75) : 0
      age.value = Math.max(clock - reached * meteorFall * 0.5, 0)
      a.copy(at(Math.max(reached - 0.2, 0)))
      b.copy(at(reached))
      dot(head, b, 46, 46, eye)
      band(tail, 6, eye)
      a.copy(at(0))
      b.copy(at(Math.max(reached - 0.03, 0.001)))
      band(smoke, 5 + age.value * 1.3, eye)
      const since = clock - meteorFall
      const light = since < 0 ? 0 : smooth(0, 0.07, since) * Math.exp(-since * 1.7)
      flash.value = light * 2.4 + (since > 0 || number > 0 ? 0.16 : 0)
      dot(impact, at(1.02), 460, 250, eye)
      return light
    },
  }
}

export interface LensPrints {
  /** 中継カメラの子として置く */
  object: Group
  /** seconds は枠が始まってからの秒数。null は不在 */
  update(seconds: number | null): void
}

/** レンズの内側の隅に、薄く残る濡れた手形。picture は createHandprint の一枚絵。 */
export function createLensPrints(picture: Texture): LensPrints {
  const object = markDynamic(new Group())
  const { handprintAt, handprintDripSeconds } = ANOMALY_TIMING
  const prints = [{ x: 0.084, y: -0.032, roll: -0.5, mirror: 0.4 }].map(({ x, y, roll, mirror }) => {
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
      prints.forEach(({ mesh, mirror, reveal, strength }) => {
        const age = seconds - handprintAt
        strength.value = 0.5 * smooth(0, 1.2, age)
        reveal.value = 0.64 + 0.2 * clamp01(age / handprintDripSeconds) ** 0.7
        mesh.scale.set(mirror, Math.abs(mirror), 1)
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
