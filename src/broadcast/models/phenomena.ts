import {
  AdditiveBlending,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  SplineCurve,
  type Texture,
  Vector2,
} from 'three/webgpu'
import {
  abs,
  color,
  float,
  mix,
  mx_fractal_noise_float,
  normalLocal,
  normalWorld,
  positionGeometry,
  positionLocal,
  smoothstep,
  texture,
  time,
  uniform,
  uv,
  vec3,
} from 'three/tsl'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import { clamp01, markDynamic, smooth, type Vec3 } from '../kit.ts'

export interface Phenomenon {
  object: Group
  /** progress は現れてから終わるまで（0〜1）。null は不在 */
  setProgress(progress: number | null): void
}

/** 市街地の奥に立ち上るキノコ雲。原点は爆心の地表、高さは約 100m。 */
export function createMushroomCloud(): Phenomenon {
  const object = markDynamic(new Group())
  const heat = uniform(1)
  const profile = new SplineCurve(
    ([[0, 0], [30, 0], [40, 4], [31, 10], [15, 14], [9.5, 25], [9, 42], [13, 53], [29, 55], [41, 63], [44, 74], [37, 87], [20, 97], [0, 100]] as const)
      .map(([x, y]) => new Vector2(x, y)),
  ).getPoints(110)
  for (const point of profile) point.x = Math.max(point.x, 0)

  // 煙が湧き上がって見えるよう、模様だけを上へ流す
  const p = positionGeometry
  const billow = abs(mx_fractal_noise_float(vec3(p.x, p.y.sub(time.mul(3.2)), p.z).mul(0.055), 4))
  const material = new MeshBasicNodeMaterial({ fog: false, side: DoubleSide })
  material.positionNode = positionLocal.add(normalLocal.mul(billow.mul(15).sub(2)))
  const crease = smoothstep(0.24, 0, billow).pow(1.7)
  const light = normalWorld.dot(vec3(-0.45, 0.75, 0.48)).mul(0.5).add(0.5)
  const smoke = mix(color(0x1a100d), color(0x8a6654), light.mul(billow.mul(1.6).add(0.35)).min(1))
  // 傘の裏と柄の芯ほど熱い
  const core = smoothstep(96, 38, p.y).mul(0.75).add(0.25)
  const fire = mix(color(0xff3a08), color(0xffc46a), crease).mul(crease.mul(core).mul(heat).mul(3.4))
  material.colorNode = smoke.add(fire)
  object.add(new Mesh(new LatheGeometry(profile, 110), material))

  // 地表を走る衝撃波の土煙
  const ringMaterial = new MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending })
  const ringFade = uniform(0)
  const dust = mx_fractal_noise_float(p.mul(4).add(vec3(0, time.mul(-0.5), 0)), 4).mul(0.7).add(0.6)
  ringMaterial.colorNode = color(0xff9a52).mul(dust)
  ringMaterial.opacityNode = float(1).sub(uv().y).pow(1.6).mul(ringFade)
  const ring = new Mesh(new CylinderGeometry(1.06, 1, 1, 96, 6, true), ringMaterial)
  object.add(ring)

  return {
    object,
    setProgress(progress) {
      object.visible = progress !== null
      if (progress === null) return
      const grow = 1 - (1 - clamp01(progress)) ** 2.4
      object.children[0].scale.set(0.25 + grow * 1.05, 0.12 + grow * 0.92, 0.25 + grow * 1.05)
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
  const p = positionGeometry
  const rough = mx_fractal_noise_float(p.mul(1.5), 5)
  const rock = new MeshBasicNodeMaterial({ fog: false })
  rock.positionNode = positionLocal.add(normalLocal.mul(rough.mul(0.42)))
  // 進行方向（下）の面ほど白熱し、ひび割れから炎が覗く
  const front = smoothstep(0.35, -0.95, p.y.add(rough.mul(0.5)))
  const vein = smoothstep(0.1, 0, abs(mx_fractal_noise_float(p.mul(3.1).add(vec3(0, time.mul(0.12), 0)), 4)))
  rock.colorNode = mix(color(0x120907), color(0x4a2415), rough.add(0.5))
    .add(color(0xff4a10).mul(vein).mul(2.6))
    .add(mix(color(0xff5a14), color(0xffe0a0), front).mul(front.pow(2)).mul(2.4))
  object.add(new Mesh(new IcosahedronGeometry(1, 24), rock))

  // 炎と煙の尾。外側ほど薄い筒を重ねる
  const tail = (radius: number, length: number, tint: number, strength: number): void => {
    const material = new MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending })
    const up = uv().y
    const flow = mx_fractal_noise_float(vec3(p.x.mul(2.2), p.y.mul(0.8).sub(time.mul(2.4)), p.z.mul(2.2)), 4)
    const edge = abs(normalWorld.z).pow(1.5)
    material.colorNode = mix(color(tint), color(0xffd890), float(1).sub(up).pow(5)).mul(strength)
    material.opacityNode = float(1).sub(up).pow(1.5).mul(smoothstep(-0.45, 0.5, flow)).mul(edge).mul(smoothstep(0, 0.06, up))
    const mesh = new Mesh(new CylinderGeometry(radius * 0.32, radius, length, 48, 24, true), material)
    mesh.position.y = length / 2 - 0.35
    object.add(mesh)
  }
  tail(1.05, 5.5, 0xff5a18, 1.5)
  tail(1.4, 4.2, 0xff2c08, 0.8)
  tail(0.7, 7, 0xff8a30, 1.6)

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
    material.colorNode = ink.rgb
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

export interface Drips {
  mesh: InstancedMesh
  /** seconds は滴り始めてからの秒数。null は不在 */
  update(seconds: number | null): void
}

/** ANM-13: 髪や肩の先（sources）に溜まっては落ちる水滴。floor は落ちて消える高さ。 */
export function createDrips(sources: readonly Vec3[], floor: number): Drips {
  const geometry = new IcosahedronGeometry(1, 2)
  const material = new MeshBasicNodeMaterial({ color: 0xc4d6ea, transparent: true, opacity: 0.75 })
  const mesh = new InstancedMesh(geometry, material, sources.length)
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
