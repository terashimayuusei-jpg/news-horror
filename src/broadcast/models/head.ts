import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardNodeMaterial,
  SphereGeometry,
} from 'three/webgpu'
import {
  abs,
  color,
  float,
  max,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalMap,
  positionGeometry,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl'
import { addMesh, smooth, type SurfaceLibrary } from '../kit.ts'

/** 顔の各部の位置（m、頭の中心が原点、+Z が正面）。形状とシェーダーで共有する。 */
export const FACE = { eyeX: 0.0305, eyeY: 0.012, browY: 0.0335, mouthY: -0.0545 } as const

const gauss = (x: number, y: number, cx: number, cy: number, sx: number, sy: number): number =>
  Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2)

/** 単位球の方向を顔の表面へ写す。 */
function facePoint(dx: number, dy: number, dz: number): [number, number, number] {
  const jaw = smooth(0.05, 1, -dy)
  const width = 0.0755 * (1 - 0.3 * jaw) * (1 + 0.03 * smooth(0, 0.6, dy))
  const depth = dz > 0 ? 0.094 * (1 - 0.06 * jaw) : 0.1 * (1 - 0.32 * jaw)
  // 球のままだと卵形になるため、側面をわずかに平らにする
  let x = Math.sign(dx) * Math.abs(dx) ** 0.9 * width
  const y = dy * (dy > 0 ? 0.115 : 0.112)
  let z = dz * depth
  const front = smooth(0.1, 0.55, dz)
  if (front > 0) {
    const ax = Math.abs(x)
    let lift = 0
    // 鼻筋・鼻先・小鼻
    const bridge = smooth(0.03, -0.022, y) * smooth(-0.036, -0.026, y)
    lift += Math.exp(-((x / 0.0085) ** 2)) * (0.004 + 0.015 * bridge) * smooth(0.04, 0.02, y) * smooth(-0.04, -0.028, y)
    lift += gauss(x, y, 0, -0.0215, 0.0095, 0.0085) * 0.006
    lift += gauss(ax, y, 0.0115, -0.0255, 0.0055, 0.006) * 0.0055
    // 眼窩・眉・頬
    lift -= gauss(ax, y, FACE.eyeX - 0.003, FACE.eyeY + 0.002, 0.0165, 0.0105) * 0.0085
    lift += gauss(ax, y, FACE.eyeX, FACE.eyeY - 0.001, 0.0115, 0.0075) * 0.0045
    lift += gauss(ax, y, 0.028, 0.034, 0.024, 0.008) * 0.0038
    lift += gauss(ax, y, 0.043, -0.012, 0.017, 0.016) * 0.0035
    lift -= gauss(ax, y, 0.043, -0.046, 0.014, 0.018) * 0.0028
    // 唇・人中・顎
    lift += gauss(x, y, 0, FACE.mouthY + 0.0052, 0.018, 0.0042) * 0.0046
    lift += gauss(x, y, 0, FACE.mouthY - 0.0062, 0.015, 0.0046) * 0.005
    lift -= gauss(x, y, 0, FACE.mouthY, 0.021, 0.0016) * 0.003
    lift -= gauss(x, y, 0, -0.039, 0.0035, 0.007) * 0.0018
    lift -= gauss(x, y, 0, -0.071, 0.016, 0.0055) * 0.004
    lift += gauss(x, y, 0, -0.088, 0.017, 0.012) * 0.0065
    z += lift * front
  }
  if (dz < 0 && dy > 0) z *= 1.05
  x *= 1 - 0.05 * gauss(0, y, 0, 0.035, 1, 0.02) * smooth(0.3, 0.7, dz)
  return [x, y, z]
}

export function createFaceGeometry(detail: number): BufferGeometry {
  const geometry = new SphereGeometry(1, detail, Math.round(detail * 0.75))
  const position = geometry.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    position.setXYZ(i, ...facePoint(position.getX(i), position.getY(i), position.getZ(i)))
  }
  geometry.computeVertexNormals()
  return geometry
}

/** 七三分けの短髪。生え際の内側だけ三角形を残し、縁へ向けて厚みをなくす。 */
function createHairGeometry(detail: number): BufferGeometry {
  const source = new SphereGeometry(1, detail, Math.round(detail * 0.75))
  const p = source.getAttribute('position')
  const uvSource = source.getAttribute('uv')
  const index = source.getIndex()
  if (!index) throw new Error('髪の元形状に index がありません')
  const position: number[] = []
  const uvs: number[] = []
  const coverage: number[] = []
  for (let i = 0; i < p.count; i++) {
    const [dx, dy, dz] = [p.getX(i), p.getY(i), p.getZ(i)]
    const [x, y, z] = facePoint(dx, dy, dz)
    const side = smooth(0.35, 0.95, Math.abs(dx))
    // 正面は額の上、横はもみあげ、後ろは襟足まで
    const frontLine = 0.071 - 0.012 * smooth(-0.03, 0.05, x) + 0.008 * Math.sin(x * 160) * 0.25
    const sideLine = 0.004 + 0.05 * smooth(-0.1, 0.5, dz)
    const backLine = -0.06
    let line = dz > 0 ? frontLine * (1 - side) + sideLine * side : sideLine
    if (dz < 0) line = sideLine + (backLine - sideLine) * smooth(0, -0.45, dz)
    const cover = (y - line) / 0.022
    coverage.push(cover)
    const body = smooth(0, 1, cover)
    const crown = smooth(0.35, 0.95, dy)
    const part = Math.exp(-(((x + 0.028) / 0.006) ** 2)) * crown * smooth(-0.3, 0.3, dz)
    const strand = Math.sin(Math.atan2(dx, dz) * 46 + dy * 9) * 0.0012 + Math.sin(dx * 95 + dz * 21) * 0.0009
    const thickness = body * (0.005 + 0.017 * crown + 0.006 * smooth(0, 0.8, dz) * crown - 0.008 * part + strand)
    const scale = 1 + thickness / Math.hypot(x, y, z)
    position.push(x * scale, y * scale, z * scale)
    uvs.push(uvSource.getX(i) * 5, uvSource.getY(i))
  }
  const kept: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    if (coverage[a] > -0.1 && coverage[b] > -0.1 && coverage[c] > -0.1) kept.push(a, b, c)
  }
  source.dispose()
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(kept)
  geometry.computeVertexNormals()
  return geometry
}

export interface Head {
  group: Group
  /**
   * blink・mouth・warp は 0〜1。warp は目と口が黒く縦に裂ける度合い、blink は負にすると目を見開く。
   * gaze・gazeY は瞳の向き（右と上が正）
   */
  setExpression(expression: { blink: number; mouth: number; warp: number; gaze: number; gazeY?: number }): void
  /** 髪と肌がびしょ濡れになった度合い（0〜1） */
  setSoak(amount: number): void
}

/** 顔の造作はシェーダーで描き、瞬き・口の動き・裂け目を uniform で動かす。 */
export function createHead(library: SurfaceLibrary, dead: boolean, detail: number): Head {
  const blink = uniform(dead ? 0.25 : 0)
  const mouth = uniform(dead ? 0.9 : 0)
  const warp = uniform(0)
  const gaze = uniform(0)
  const gazeY = uniform(0)
  const soak = uniform(0)

  const p = positionGeometry
  const front = smoothstep(0.02, 0.05, p.z)
  const ax = abs(p.x)
  const ex = ax.sub(FACE.eyeX)
  const ey = p.y.sub(FACE.eyeY)
  const ellipse = (x: typeof ex, y: typeof ex, w: number | typeof ex, h: number | typeof ex) =>
    vec2(x.div(w), y.div(h)).length()

  // 目: まぶたの曲線の内側だけ白目と黒目を見せる
  const curve = float(1).sub(ex.div(0.0152).pow(2)).max(0)
  const upper = curve.mul(mix(0.0068, -0.0032, blink)).add(ex.mul(0.05))
  const lower = curve.mul(blink.min(0).mul(0.0034).sub(0.0036)).add(ex.mul(0.05))
  const eyeMask = smoothstep(0.0004, -0.0004, ey.sub(upper))
    .mul(smoothstep(-0.0004, 0.0004, ey.sub(lower)))
    .mul(smoothstep(0, 0.04, curve))
    .mul(front)
  const irisX = p.x.sub(p.x.sign().mul(FACE.eyeX)).sub(gaze.mul(0.003))
  const irisY = ey.sub(gazeY.mul(0.002))
  const iris = vec2(irisX, irisY.sub(0.0008)).length()
  const lash = smoothstep(0.002, 0.0006, abs(ey.sub(upper)))
    .mul(smoothstep(0, 0.12, curve))
    .mul(front)
  const crease = smoothstep(0.0012, 0.0002, abs(ey.sub(upper).sub(0.0032)))
    .mul(smoothstep(0.1, 0.5, curve))
    .mul(front)
    .mul(0.35)

  const browCurve = float(FACE.browY).add(ex.mul(0.1)).sub(ex.div(0.02).pow(2).mul(0.003))
  const brow = smoothstep(0.0046, 0.0016, abs(p.y.sub(browCurve)))
    .mul(smoothstep(0.0205, 0.013, abs(ex)))
    .mul(front)
    .mul(mx_noise_float(p.mul(vec3(1400, 300, 1))).mul(0.3).add(0.75))

  const my = p.y.sub(FACE.mouthY)
  const lips = smoothstep(1.08, 0.82, ellipse(p.x, my.add(0.0008), 0.0225, mix(0.0092, 0.0125, mouth))).mul(front)
  const lipLine = smoothstep(0.001, 0.0002, abs(my.add(abs(p.x).mul(0.06)).sub(0.0006)))
    .mul(smoothstep(0.0235, 0.019, ax))
    .mul(front)
  const opening = smoothstep(1.05, 0.88, ellipse(p.x, my.add(mouth.mul(0.002)), mix(0.012, 0.0165, mouth), mouth.mul(0.0068).add(0.0001)))
    .mul(smoothstep(0.02, 0.12, mouth))
    .mul(front)
  const teeth = smoothstep(0, 0.0012, my.sub(mouth.mul(0.0022))).mul(opening)
  const nostril = smoothstep(1.1, 0.6, ellipse(ax.sub(0.0062), p.y.add(0.0315), 0.0036, 0.0022)).mul(front)

  // 異形化: 目と口が縦に裂け、奥へ落ち込む
  const slitEdge = mx_fractal_noise_float(p.mul(260), 3).mul(0.1)
  const slitGrow = smoothstep(0, 1, warp)
  const eyeSlit = ellipse(ax.sub(mix(0.03, 0.034, warp)), p.y.sub(mix(0.012, 0.01, warp)), mix(0.004, 0.0105, slitGrow), mix(0.004, 0.038, slitGrow))
  const mouthSlit = ellipse(p.x, p.y.sub(mix(-0.055, -0.071, warp)), mix(0.004, 0.0145, slitGrow), mix(0.003, 0.036, slitGrow))
  const slitDistance = eyeSlit.min(mouthSlit).add(slitEdge)
  const slit = smoothstep(1.05, 0.9, slitDistance).mul(front).mul(smoothstep(0, 0.12, warp))
  const wound = smoothstep(1.75, 1, slitDistance).mul(front).mul(smoothstep(0.1, 0.5, warp))

  // 肌: 血色のムラ・ひげの青み・細かい凹凸
  const blotch = mx_fractal_noise_float(p.mul(38), 4)
  const pores = mx_noise_float(p.mul(900))
  const cheeks = smoothstep(1.5, 0.2, ellipse(ax.sub(0.04), p.y.add(0.018), 0.022, 0.02)).mul(front)
  const beard = smoothstep(-0.03, -0.06, p.y).mul(smoothstep(-0.01, 0.03, p.z)).mul(0.1)
  let skin = dead
    ? mix(color(0x6d7361), color(0x3f4a3a), smoothstep(-0.25, 0.35, blotch))
    : mix(color(0xcfa083), color(0xc08e72), blotch.mul(0.5).add(0.4))
        .add(cheeks.mul(vec3(0.018, -0.008, -0.008)))
        .mul(float(1).sub(beard))
  skin = skin.mul(pores.mul(0.05).add(1))
  if (dead) {
    // 落ち窪んだ目と血の跡
    const hollow = smoothstep(1.5, 0.4, ellipse(ex, ey, 0.02, 0.016)).mul(front)
    skin = skin.mul(float(1).sub(hollow.mul(0.85)))
    const blood = smoothstep(1.7, 0.6, ellipse(p.x.add(blotch.mul(0.01)), p.y.add(0.075), 0.022, 0.034)).mul(front)
    skin = mix(skin, color(0x2a0503), blood.mul(0.85))
  }

  const sclera = dead ? color(0xb9bfae) : color(0xb9afa8)
  const irisColor = dead ? color(0x8f9789) : color(0x1c0f09)
  let surface = mix(skin, color(dead ? 0x3a201c : 0xa75d52), lips.mul(0.62))
  surface = mix(surface, color(0x22100c), max(lipLine.mul(0.75), nostril.mul(0.85)))
  surface = mix(surface, color(0x090404), opening)
  surface = mix(surface, color(dead ? 0x6b6243 : 0xcfc6b8), teeth.mul(0.8))
  surface = mix(surface, sclera, eyeMask)
  surface = mix(surface, irisColor, smoothstep(0.0072, 0.0064, iris).mul(eyeMask))
  surface = mix(surface, color(0x020202), smoothstep(0.0034, 0.0027, iris).mul(eyeMask))
  surface = mix(surface, color(0x140c0a), max(max(lash, crease), brow.mul(dead ? 0.2 : 0.9)))
  surface = mix(surface, color(0x260806), wound.mul(0.85))
  surface = mix(surface, color(0x000000), slit)

  const material = new MeshStandardNodeMaterial({ metalness: 0 })
  const wetness = max(eyeMask, lips.mul(0.4))
  // 水が筋になって顔を伝う
  const rivulet = smoothstep(-0.25, 0.25, mx_noise_float(p.mul(vec3(210, 22, 210)))).mul(0.55).add(0.45).mul(soak)
  material.colorNode = surface.mul(float(1).sub(rivulet.mul(0.2)))
  const dry = mix(float(dead ? 0.6 : 0.47).add(pores.mul(0.06)), 0.1, wetness)
  material.roughnessNode = mix(mix(dry, 0.13, rivulet), 1, slit)
  // 瞳に写る照明
  const catchLight = smoothstep(0.0011, 0.0005, vec2(irisX.sub(0.0018), irisY.sub(0.0026)).length())
  material.emissiveNode = vec3(1).mul(catchLight).mul(eyeMask).mul(dead ? 0.5 : 0.9).mul(float(1).sub(slit))

  const jawDrop = smoothstep(FACE.mouthY + 0.002, -0.075, p.y).mul(front).mul(mouth).mul(0.0055)
  const sink = slit.mul(-0.02)
  const longer = p.y.mul(warp).mul(0.22)
  material.positionNode = p.add(vec3(0, longer.sub(jawDrop), sink))

  const group = new Group()
  addMesh(group, createFaceGeometry(detail), material)

  if (!dead) {
    const hairSurface = library.get('hair')
    const hair = new MeshStandardNodeMaterial({ map: hairSurface.map, roughness: 0.42 })
    hair.normalNode = normalMap(texture(hairSurface.normalMap, uv()), vec2(1.2, 1.2))
    // 濡れると色が沈んで艶が出て、頭に張り付く
    hair.colorNode = texture(hairSurface.map, uv()).rgb.mul(mix(1, 0.42, soak))
    hair.roughnessNode = mix(0.42, 0.14, soak)
    hair.positionNode = positionGeometry.mul(float(1).sub(soak.mul(0.035))).add(vec3(0, positionGeometry.y.mul(warp).mul(0.22), 0))
    addMesh(group, createHairGeometry(detail), hair)
  }

  const earMaterial = new MeshStandardNodeMaterial({ color: dead ? 0x59604f : 0xbd8265, roughness: 0.55 })
  for (const side of [-1, 1]) {
    const ear = new Mesh(new SphereGeometry(1, 24, 18), earMaterial)
    ear.scale.set(0.007, 0.03, 0.017)
    ear.position.set(side * 0.0765, 0.002, -0.008)
    ear.rotation.set(-0.15, side * 0.35, side * -0.12)
    ear.castShadow = true
    group.add(ear)
  }

  return {
    group,
    setExpression(expression) {
      blink.value = expression.blink
      mouth.value = expression.mouth
      warp.value = expression.warp
      gaze.value = expression.gaze
      gazeY.value = expression.gazeY ?? 0
    },
    setSoak(amount) {
      soak.value = amount
    },
  }
}
