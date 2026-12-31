import {
  AdditiveBlending,
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  NodeUpdateType,
  Object3D,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  type SpotLight,
  type Texture,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three/webgpu'
import {
  cameraPosition,
  color,
  float,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalMap,
  positionGeometry,
  positionWorld,
  reflector,
  smoothstep,
  texture,
  time,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import { QUALITY } from '../broadcastConfig.ts'
import { addCable, addMesh, createSpot, glow, markDynamic, mergeStatic, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { roundedBox } from '../../scene/shapes.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'
const MINCHO_FONT = '"Noto Serif JP", "BIZ UDPMincho", "Yu Mincho", serif'

export interface WetGround {
  object: Group
  /** 反射を映す路面。反射の撮影には、これ自身は映らない */
  mirror: Mesh
  /** scale は反射の解像度（ウィンドウの画素数に対する倍率）、sharpen は低い解像度でもぼけ幅を保つための補正（ミップの段） */
  setReflectionScale(scale: number, sharpen: number): void
  /** true の間は反射を撮り直さず、前に撮ったものを使う。カメラを切り替えるときは必ず false にする */
  holdReflection(held: boolean): void
  dispose(): void
}

/** 水たまりが街明かりを映す路面。wetness は濡れた面積の割合（0〜1）。 */
export function createWetGround(library: SurfaceLibrary, width: number, length: number, wetness: number, raining: boolean): WetGround {
  const object = new Group()
  const surface = library.get('asphalt')
  const reflection = reflector({ resolutionScale: 0.5, generateMipmaps: true, bounces: false })
  reflection.target.rotateX(-Math.PI / 2)
  object.add(reflection.target)

  const world = positionWorld.xz
  const puddleNoise = mx_fractal_noise_float(world.mul(0.42), 4)
  const puddle = smoothstep(0.5 - wetness, 0.72 - wetness, puddleNoise.mul(0.8).add(0.3))
  const damp = smoothstep(0.1, 0.9, puddle.add(wetness * 0.75))
  const ground = texture(surface.map, world.div(3))
  const micro = texture(surface.normalMap, world.div(3)).xy.mul(2).sub(1)
  const ripple = raining
    ? vec2(
        mx_noise_float(vec3(world.mul(9), time.mul(3.1))),
        mx_noise_float(vec3(world.mul(9).add(31), time.mul(3.1))),
      ).mul(0.35)
    : vec2(0, 0)
  const slope = mix(micro, ripple, puddle)

  // 荒い路面ほど反射を縦に引き伸ばす（濡れたアスファルトの光の筋）
  const spread = mix(float(0.085), float(0.012), puddle)
  const base = reflection.uvNode
  if (!base) throw new Error('反射ノードの uv がありません')
  const sharpened = uniform(0)
  const level = mix(float(3), float(0.8), puddle).add(sharpened).max(0)
  const taps = 7
  let mirrored = vec3(0).add(0)
  for (let i = 0; i < taps; i++) {
    const offset = (i / (taps - 1) - 0.5) * 2
    const shift = vec2(slope.x.mul(0.022), slope.y.mul(0.03).add(spread.mul(offset)))
    mirrored = mirrored.add(reflection.sample(vec2(base.xy).add(shift)).level(level).rgb)
  }
  mirrored = mirrored.div(taps)
  const view = cameraPosition.sub(positionWorld).normalize()
  const fresnel = float(1).sub(view.y.max(0)).pow(5).mul(0.9).add(0.07)

  const material = new MeshStandardNodeMaterial({ metalness: 0 })
  material.colorNode = ground.rgb.mul(mix(float(0.85), float(0.28), damp))
  material.normalNode = normalMap(texture(surface.normalMap, world.div(3)), vec2(1, 1).mul(mix(float(1.1), float(0.15), puddle)))
  material.roughnessNode = mix(texture(surface.roughnessMap, world.div(3)).g, float(0.16), damp.mul(0.85))
  material.emissiveNode = mirrored.mul(fresnel).mul(damp.mul(0.75).add(0.05))
  const plane = addMesh(object, new PlaneGeometry(width, length), material, [0, 0, 0], [-Math.PI / 2, 0, 0])
  plane.castShadow = false
  return {
    object,
    mirror: plane,
    setReflectionScale(scale, sharpen) {
      reflection.reflector.resolutionScale = scale
      sharpened.value = sharpen
    },
    holdReflection(held) {
      reflection.reflector.updateBeforeType = held ? NodeUpdateType.NONE : NodeUpdateType.RENDER
    },
    dispose: () => reflection.dispose(),
  }
}

/** 雨。明かりの近くの雨粒ほど光って見える。 */
export function createRain(count: number, center: Vec3, size: Vec3, lamps: readonly Vec3[]): InstancedMesh {
  const total = Math.max(1, Math.round(count * QUALITY.rainScale))
  const random = createRandom(77)
  const geometry = new CylinderGeometry(0.0035, 0.0035, 0.42, 3, 1, true)
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending })
  // 同じ雨粒を上下二段に積み、一段ぶん落ちたら戻して継ぎ目なく繰り返す
  const height = size[1]
  const mesh = new InstancedMesh(geometry, material, total * 2)
  const matrix = new Matrix4()
  for (let i = 0; i < total; i++) {
    const x = center[0] + (random() - 0.5) * size[0]
    const y = center[1] + (random() - 0.5) * height
    const z = center[2] + (random() - 0.5) * size[2]
    matrix.makeRotationZ(0.07)
    mesh.setMatrixAt(i, matrix.setPosition(x, y, z))
    mesh.setMatrixAt(i + total, matrix.setPosition(x, y + height, z))
  }
  mesh.name = 'rain'
  mesh.visible = QUALITY.rainScale > 0
  mesh.frustumCulled = false
  let light = float(0.035).add(0)
  for (const lamp of lamps) {
    const d = positionWorld.sub(vec3(...lamp)).length()
    light = light.add(float(1.5).div(d.mul(d).add(1.6)))
  }
  material.colorNode = color(0xbfd2ea).mul(light)
  material.opacityNode = float(0.5)
  return mesh
}

/** height は createRain に渡した範囲の高さ。 */
export function updateRain(mesh: InstancedMesh, elapsed: number, height: number): void {
  mesh.position.y = -((elapsed * 9) % height)
}

/** 霧の中に伸びる光の筋。 */
export function createLightCone(radius: number, height: number, tint: number, strength: number): Group {
  const group = new Group()
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    fog: false,
  })
  const down = float(0.5).sub(positionGeometry.y.div(height))
  const haze = mx_fractal_noise_float(positionWorld.mul(1.1).add(vec3(time.mul(0.12), 0, time.mul(0.07))), 3).mul(0.4).add(0.75)
  const view = cameraPosition.sub(positionWorld).normalize()
  const outward = vec3(positionGeometry.x, 0, positionGeometry.z).normalize()
  const edge = view.dot(outward).abs().pow(1.6)
  material.colorNode = color(tint).mul(strength)
  material.opacityNode = float(1).sub(down).pow(2.2).mul(edge).mul(haze).mul(0.5)
  const cone = addMesh(group, new ConeGeometry(radius, height, 48, 12, true), material, [0, -height / 2, 0])
  cone.castShadow = false
  cone.receiveShadow = false
  return group
}

export interface StreetLamp {
  object: Group
  light: SpotLight
  /** 0〜1 の明るさ */
  setLevel(level: number): void
}

/** 防犯灯。position は灯具の位置、電柱などへ取り付ける。 */
export function createStreetLamp(tint: number, intensity: number, height: number, shadow = true): StreetLamp {
  const object = markDynamic(new Group())
  const housing = new MeshStandardNodeMaterial({ color: 0x6f7476, roughness: 0.45, metalness: 0.7 })
  const lens = glow(tint, 26)
  addMesh(object, new CylinderGeometry(0.05, 0.19, 0.12, 28), housing, [0, 0.07, 0])
  const bulb = addMesh(object, new SphereGeometry(0.13, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), lens)
  bulb.castShadow = false
  const light = createSpot(object, tint, intensity, [0, -0.12, 0], [0, -height, 0], 1.12, 26, shadow)
  const cone = createLightCone(height * 0.62, height, tint, 0.16)
  object.add(cone)
  return {
    object,
    light,
    setLevel(level) {
      light.intensity = intensity * level
      lens.emissiveIntensity = 26 * level
      cone.visible = level > 0.35
    },
  }
}

/** コンクリート電柱（腕金・碍子・変圧器・足場ボルト・注意板つき）。 */
export function createUtilityPole(library: SurfaceLibrary, transformer: boolean): Group {
  const pole = new Group()
  const concrete = library.material('concrete', 0xb5b2aa)
  const metal = library.material('paintedMetal', 0x7d8385, 0.6)
  const ceramic = new MeshStandardNodeMaterial({ color: 0xd8d4c8, roughness: 0.25 })
  const shaft = new CylinderGeometry(0.105, 0.165, 9.4, 32, 8)
  const shaftUv = shaft.getAttribute('uv')
  for (let i = 0; i < shaftUv.count; i++) shaftUv.setY(i, shaftUv.getY(i) * 6)
  addMesh(pole, shaft, concrete, [0, 4.7, 0])
  for (const [y, w] of [[8.9, 1.9], [8.2, 1.5]] as const) {
    addMesh(pole, worldBox(w, 0.08, 0.08), metal, [0, y, 0.12])
    for (const x of [-w / 2 + 0.08, 0.28 - w / 2 + 0.3, w / 2 - 0.08]) {
      addMesh(pole, new CylinderGeometry(0.035, 0.055, 0.17, 14), ceramic, [x, y + 0.12, 0.12])
      addMesh(pole, new CylinderGeometry(0.065, 0.065, 0.025, 14), ceramic, [x, y + 0.1, 0.12])
    }
  }
  if (transformer) {
    const tank = library.material('paintedMetal', 0x8f9694, 0.3)
    addMesh(pole, new CylinderGeometry(0.25, 0.25, 0.72, 28), tank, [0.42, 7.2, 0.05])
    addMesh(pole, new CylinderGeometry(0.27, 0.27, 0.05, 28), tank, [0.42, 7.58, 0.05])
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2
      addMesh(pole, worldBox(0.02, 0.5, 0.06), tank, [0.42 + Math.cos(a) * 0.27, 7.2, 0.05 + Math.sin(a) * 0.27], [0, -a + Math.PI / 2, 0])
    }
  }
  for (let i = 0; i < 14; i++) {
    addMesh(pole, new CylinderGeometry(0.009, 0.009, 0.17, 6), metal, [i % 2 ? 0.18 : -0.18, 2.1 + i * 0.42, 0], [0, 0, Math.PI / 2])
  }
  // 巻き付け広告と黄黒の注意帯
  const band = createPicture(512, 512, 3, (ctx, w, h) => {
    ctx.fillStyle = '#d9d2bd'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#1b4c8c'
    ctx.textAlign = 'center'
    for (const x of [128, 384]) {
      ctx.font = `800 62px ${JP_FONT}`
      ctx.fillText('質', x, 110)
      ctx.font = `700 46px ${JP_FONT}`
      ctx.fillText('大', x, 210)
      ctx.fillText('森', x, 280)
      ctx.fillText('屋', x, 350)
      ctx.font = `700 26px ${JP_FONT}`
      ctx.fillText('この先 100m', x, 450)
    }
  })
  addMesh(pole, new CylinderGeometry(0.162, 0.166, 1.25, 32, 1, true), new MeshStandardNodeMaterial({ map: band, roughness: 0.6 }), [0, 2.35, 0])
  const guard = createPicture(256, 128, 4, (ctx, w, h) => {
    ctx.fillStyle = '#d6a51c'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#171614'
    for (let x = -h; x < w; x += 64) {
      ctx.beginPath()
      ctx.moveTo(x, h)
      ctx.lineTo(x + 32, h)
      ctx.lineTo(x + 32 + h, 0)
      ctx.lineTo(x + h, 0)
      ctx.fill()
    }
  })
  addMesh(pole, new CylinderGeometry(0.172, 0.178, 0.85, 32, 1, true), new MeshStandardNodeMaterial({ map: guard, roughness: 0.55 }), [0, 0.62, 0])
  return pole
}

/** 電柱どうしを結ぶ電線の束。 */
export function addPowerLines(parent: Object3D, from: Vec3, to: Vec3): void {
  const rubber = new MeshStandardNodeMaterial({ color: 0x0b0b0c, roughness: 0.6 })
  for (const [dx, y, sag] of [[-0.85, 9.1, 0.35], [-0.35, 9.1, 0.38], [0.85, 9.1, 0.33], [-0.65, 8.4, 0.42], [0.65, 8.4, 0.45], [0.12, 6.3, 0.5], [0.16, 5.9, 0.6]] as const) {
    addCable(parent, [from[0] + dx, y, from[2]], [to[0] + dx, y, to[2]], sag, 0.014, rubber)
  }
}

export interface HouseOptions {
  width: number
  depth: number
  wall: number
  seed: number
  litWindows: number
}

/** カーテン越しに灯る窓。 */
function createWindowPicture(seed: number, lit: boolean): Texture {
  return createPicture(256, 256, seed, (ctx, w, h, random) => {
    ctx.fillStyle = lit ? '#e2a75c' : '#0a0e14'
    ctx.fillRect(0, 0, w, h)
    for (let x = 0; x < w; x += 7) {
      const v = random()
      ctx.fillStyle = lit ? `rgba(92, 46, 12, ${v * 0.5})` : `rgba(70, 82, 98, ${v * 0.25})`
      ctx.fillRect(x, 0, 7, h)
    }
    if (lit) {
      const g = ctx.createRadialGradient(w * 0.6, h * 0.25, 10, w * 0.5, h * 0.4, w * 0.75)
      g.addColorStop(0, 'rgba(255, 238, 196, 0.75)')
      g.addColorStop(1, 'rgba(60, 24, 4, 0.55)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
    }
  })
}

const windowPanes = new WeakMap<SurfaceLibrary, Map<string, MeshStandardNodeMaterial>>()

/** 窓ガラスの材質。同じ窓は、中継と帰り道で使い回す。灯のない窓は、ほとんど黒なので4種類だけにする */
function windowPane(library: SurfaceLibrary, seed: number, intensity: number): MeshStandardNodeMaterial {
  let panes = windowPanes.get(library)
  if (!panes) windowPanes.set(library, (panes = new Map()))
  const look = intensity > 0 ? seed : Math.abs(seed) % 4
  const key = `${look}:${intensity}`
  let pane = panes.get(key)
  if (!pane) {
    pane = glow(0xffffff, intensity, createWindowPicture(look, intensity > 0))
    pane.roughness = 0.12
    panes.set(key, pane)
  }
  return pane
}

/** 二階建ての木造住宅。正面は +X、原点は正面下端の中央。 */
export function createHouse(library: SurfaceLibrary, options: HouseOptions): Group {
  const { width, depth, wall, seed, litWindows } = options
  const random = createRandom(seed)
  const house = new Group()
  const plaster = library.material('plaster', wall)
  const concrete = library.material('concrete', 0x8a8a86)
  const tile = library.material('roofTile')
  const frame = library.material('paintedMetal', 0x3a3c40, 0.5)
  const pale = library.material('paintedMetal', 0xc4c6c2)
  const h = 5.6
  addMesh(house, worldBox(depth, 0.4, width), concrete, [-depth / 2, 0.2, 0])
  addMesh(house, worldBox(depth, h, width, 2.4), plaster, [-depth / 2, 0.4 + h / 2, 0])
  addMesh(house, worldBox(depth + 0.04, 0.12, width + 0.04), frame, [-depth / 2, 3.2, 0])

  // 切妻屋根: 軒を張り出させた三角柱
  const roof = new Shape()
  roof.moveTo(-width / 2 - 0.55, 0)
  roof.lineTo(0, width * 0.27)
  roof.lineTo(width / 2 + 0.55, 0)
  roof.lineTo(width / 2 + 0.55, -0.12)
  roof.lineTo(-width / 2 - 0.55, -0.12)
  const gable = new ExtrudeGeometry(roof, { depth: depth + 0.9, bevelEnabled: false })
  addMesh(house, gable, plaster, [-depth - 0.45, h + 0.4, 0], [0, Math.PI / 2, 0])
  const slope = Math.atan2(width * 0.27, width / 2 + 0.55)
  const run = Math.hypot(width / 2 + 0.55, width * 0.27)
  for (const s of [-1, 1]) {
    addMesh(house, worldBox(depth + 0.95, 0.09, run, 1.8), tile, [-depth / 2, h + 0.47 + (width * 0.27) / 2, (s * (width / 2 + 0.55)) / 2], [s * slope, 0, 0])
  }
  addMesh(house, new CylinderGeometry(0.1, 0.1, depth + 0.95, 14), tile, [-depth / 2, h + 0.5 + width * 0.27, 0], [0, 0, Math.PI / 2])
  // 妻側の破風板と、軒先の雨樋
  for (const s of [-1, 1]) {
    addMesh(house, worldBox(0.05, 0.2, run + 0.05), pale, [0.47, h + 0.4 + (width * 0.27) / 2, (s * (width / 2 + 0.55)) / 2], [s * slope, 0, 0])
    addMesh(house, worldBox(depth + 0.95, 0.09, 0.1), frame, [-depth / 2, h + 0.36, s * (width / 2 + 0.58)])
  }
  addMesh(house, worldBox(0.04, 0.42, 0.62), frame, [0.02, h + 0.95, 0])
  for (let i = 0; i < 4; i++) addMesh(house, worldBox(0.05, 0.03, 0.54), pale, [0.04, h + 0.82 + i * 0.09, 0], [0, 0, 0.5])
  addMesh(house, new CylinderGeometry(0.04, 0.04, h, 10), pale, [0.06, 0.4 + h / 2, width / 2 - 0.15])
  for (const y of [1.3, 3.6, 5.3]) addMesh(house, worldBox(0.07, 0.05, 0.13), frame, [0.05, y, width / 2 - 0.15])
  // 一階と二階の間の庇
  addMesh(house, worldBox(0.62, 0.05, width + 0.3, 1.8), tile, [0.27, 3.26, 0], [0, 0, -0.32])
  addMesh(house, worldBox(0.05, 0.1, width + 0.3), pale, [0.56, 3.13, 0])

  let index = 0
  for (const y of [1.65, 4.5]) {
    for (const z of [-width * 0.27, width * 0.24]) {
      if (y < 2 && z > 0) {
        // 玄関: 枠・扉・把手・郵便受け・段
        addMesh(house, worldBox(0.06, 2.1, 1.0), library.material('wood', 0x6a5140), [0.03, 1.45, z])
        for (const dz of [-0.55, 0.55]) addMesh(house, worldBox(0.12, 2.2, 0.09), frame, [0.05, 1.5, z + dz])
        for (const dz of [-0.17, 0.17]) addMesh(house, worldBox(0.02, 1.7, 0.03), frame, [0.065, 1.5, z + dz])
        addMesh(house, worldBox(0.05, 0.3, 0.03), library.material('paintedMetal', 0x6a6e70, 0.4), [0.1, 1.4, z + 0.38])
        addMesh(house, worldBox(0.12, 0.24, 0.32), pale, [0.08, 1.5, z - 0.85])
        addMesh(house, worldBox(0.7, 0.2, 1.5), concrete, [0.35, 0.1, z])
        addMesh(house, worldBox(0.9, 0.09, 1.7), frame, [0.4, 2.72, z])
        const porch = addMesh(house, new SphereGeometry(0.08, 16, 12), glow(0xffc47a, litWindows > 0 ? 9 : 0), [0.12, 2.45, z + 0.7])
        porch.castShadow = false
        continue
      }
      const lit = index++ < litWindows
      const w = 1.5 + random() * 0.4
      const wh = 1.15
      const pane = windowPane(library, seed * 7 + index, lit ? 1.5 : 0)
      addMesh(house, new PlaneGeometry(w, wh), pane, [0.03, y, z], [0, Math.PI / 2, 0])
      for (const dz of [-w / 2, 0, w / 2]) addMesh(house, worldBox(0.07, wh + 0.1, 0.05), frame, [0.05, y, z + dz])
      for (const dy of [-wh / 2, wh / 2]) addMesh(house, worldBox(0.09, 0.05, w + 0.06), frame, [0.05, y + dy, z])
      // 雨戸の戸袋と、窓の下枠
      addMesh(house, worldBox(0.13, wh + 0.12, 0.62), pale, [0.07, y, z - w / 2 - 0.36])
      for (const dz of [-0.16, 0, 0.16]) addMesh(house, worldBox(0.02, wh, 0.02), frame, [0.14, y, z - w / 2 - 0.36 + dz])
      addMesh(house, worldBox(0.16, 0.04, w + 0.12), pale, [0.08, y - wh / 2 - 0.05, z])
      if (y > 2) addMesh(house, worldBox(0.34, 0.05, w + 0.9), frame, [0.17, y + wh / 2 + 0.16, z - 0.3], [0, 0, -0.16])
    }
  }
  const unit = createOutdoorUnit(library, false)
  unit.position.set(0.24, 0.7, -width * 0.27)
  unit.rotation.y = Math.PI / 2
  house.add(unit)
  addMesh(house, worldBox(0.07, 1.9, 0.08), pale, [0.04, 1.75, -width * 0.27 + 0.62])
  return house
}

/** 笠木つきのブロック塀。長さは Z 方向。 */
export function createBlockWall(library: SurfaceLibrary, length: number, height: number): Group {
  const wall = new Group()
  addMesh(wall, worldBox(0.13, height, length, 1.6), library.material('blockWall'), [0, height / 2, 0])
  addMesh(wall, worldBox(0.19, 0.07, length, 1.6), library.material('concrete'), [0, height + 0.035, 0])
  return wall
}

/** 絵の一部（px）だけを貼った板。1枚の絵を、いくつもの部品で使い回す。 */
function pictureCard(w: number, h: number, [x, y, pw, ph]: readonly [number, number, number, number], [width, height]: readonly [number, number]): BufferGeometry {
  const card = new PlaneGeometry(w, h)
  const uv = card.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * pw) / width, 1 - (y + (1 - uv.getY(i)) * ph) / height)
  return card
}

/** 自販機の絵: 上に商品の棚、下の左に広告、右に金額の表示。 */
const MACHINE_PICTURE = { size: [768, 960], shelf: [0, 0, 768, 700], poster: [0, 700, 500, 260], price: [520, 720, 200, 80] } as const

function createMachinePicture(seed: number): Texture {
  const { size, shelf, poster, price } = MACHINE_PICTURE
  return createPicture(size[0], size[1], seed, (ctx, _w, _h, random) => {
    const [, , w, h] = shelf
    const back = ctx.createLinearGradient(0, 0, 0, h)
    back.addColorStop(0, '#a9b6c2')
    back.addColorStop(1, '#7f8c98')
    ctx.fillStyle = back
    ctx.fillRect(0, 0, w, h)
    const labels = ['#a3202a', '#1f569a', '#c98e1e', '#2a6f44', '#50301f', '#c9c6b8', '#22262b', '#6a2f6a']
    const rowHeight = h / 3
    for (let row = 0; row < 3; row++) {
      const hot = row === 2
      const floor = (row + 1) * rowHeight - 58
      // 棚の上の灯りと、奥の陰
      const shade = ctx.createLinearGradient(0, row * rowHeight, 0, floor)
      shade.addColorStop(0, 'rgba(236, 244, 250, 0.5)')
      shade.addColorStop(0.3, 'rgba(236, 244, 250, 0)')
      shade.addColorStop(1, 'rgba(20, 26, 34, 0.42)')
      ctx.fillStyle = shade
      ctx.fillRect(0, row * rowHeight, w, rowHeight)
      let label = 0
      for (let i = 0; i < 10; i++) {
        // 同じ商品が2つずつ並ぶことが多い
        if (i === 0 || random() < 0.62) label = Math.floor(random() * labels.length)
        const bottle = row === 0 || (row === 1 && i > 5)
        const x = 22 + i * 73
        const [cw, ch] = bottle ? [46, 156] : [48, 112]
        const top = floor - ch
        ctx.fillStyle = 'rgba(12, 16, 22, 0.4)'
        ctx.fillRect(x + 5, top + 10, cw + 5, ch - 8)
        ctx.fillStyle = bottle ? (random() < 0.5 ? '#5e4a24' : '#8fa39a') : '#8e959b'
        if (bottle) {
          ctx.beginPath()
          ctx.moveTo(x, floor)
          ctx.lineTo(x, top + 50)
          ctx.quadraticCurveTo(x, top + 28, x + cw * 0.32, top + 20)
          ctx.lineTo(x + cw * 0.68, top + 20)
          ctx.quadraticCurveTo(x + cw, top + 28, x + cw, top + 50)
          ctx.lineTo(x + cw, floor)
          ctx.fill()
          ctx.fillStyle = '#d6dadb'
          ctx.fillRect(x + cw * 0.31, top, cw * 0.38, 20)
        } else {
          ctx.beginPath()
          ctx.roundRect(x, top, cw, ch, 7)
          ctx.fill()
        }
        const [ly, lh] = bottle ? [top + 60, 62] : [top + 9, ch - 18]
        ctx.fillStyle = labels[label]
        ctx.fillRect(x, ly, cw, lh)
        ctx.fillStyle = 'rgba(238, 234, 222, 0.85)'
        ctx.beginPath()
        ctx.ellipse(x + cw / 2, ly + lh * 0.4, cw * 0.3, lh * 0.18, label, 0, Math.PI * 2)
        ctx.fill()
        for (let k = 0; k < 3; k++) ctx.fillRect(x + 9, ly + lh * 0.68 + k * 6, cw - 18 - k * 6, 2.5)
        // 筒の丸み
        const round = ctx.createLinearGradient(x, 0, x + cw, 0)
        round.addColorStop(0, 'rgba(4, 6, 10, 0.62)')
        round.addColorStop(0.24, 'rgba(255, 255, 255, 0.34)')
        round.addColorStop(0.45, 'rgba(0, 0, 0, 0)')
        round.addColorStop(1, 'rgba(4, 6, 10, 0.68)')
        ctx.fillStyle = round
        ctx.fillRect(x, bottle ? top + 34 : top, cw, floor - (bottle ? top + 34 : top))
      }
      // 棚板と、値札・ボタンの帯
      ctx.fillStyle = '#30363d'
      ctx.fillRect(0, floor, w, 58)
      ctx.fillStyle = '#9aa3ab'
      ctx.fillRect(0, floor, w, 5)
      for (let i = 0; i < 10; i++) {
        const x = 18 + i * 73
        ctx.fillStyle = '#c9ccc8'
        ctx.fillRect(x, floor + 10, 56, 16)
        ctx.fillStyle = '#22262b'
        ctx.font = `700 14px ${JP_FONT}`
        ctx.textAlign = 'center'
        ctx.fillText(random() < 0.5 ? '130円' : '160円', x + 28, floor + 23)
        ctx.fillStyle = hot ? '#b03a2c' : '#2c62a8'
        ctx.beginPath()
        ctx.roundRect(x + 4, floor + 32, 48, 18, 5)
        ctx.fill()
        ctx.fillStyle = 'rgba(255, 255, 255, 0.4)'
        ctx.fillRect(x + 9, floor + 35, 38, 4)
      }
      ctx.fillStyle = hot ? '#a5281e' : '#1f4f94'
      ctx.fillRect(w - 168, row * rowHeight + 4, 160, 26)
      ctx.fillStyle = '#f0f0ea'
      ctx.font = `800 19px ${JP_FONT}`
      ctx.fillText(hot ? 'あったか〜い' : 'つめた〜い', w - 88, row * rowHeight + 24)
    }

    const [px, py, pw, ph] = poster
    const sky = ctx.createLinearGradient(px, py, px + pw, py + ph)
    sky.addColorStop(0, '#5a2412')
    sky.addColorStop(1, '#a8561f')
    ctx.fillStyle = sky
    ctx.fillRect(px, py, pw, ph)
    ctx.fillStyle = '#ead9b8'
    ctx.textAlign = 'left'
    ctx.font = `900 74px ${JP_FONT}`
    ctx.fillText('冬の、', px + 34, py + 104)
    ctx.fillText('一服。', px + 34, py + 196)
    ctx.fillStyle = '#3a1c10'
    ctx.beginPath()
    ctx.roundRect(px + 340, py + 56, 88, 168, 12)
    ctx.fill()
    ctx.fillStyle = '#d8b06a'
    ctx.fillRect(px + 340, py + 96, 88, 66)
    ctx.fillStyle = 'rgba(255, 246, 226, 0.3)'
    ctx.fillRect(px + 354, py + 56, 12, 168)

    const [dx, dy, dw, dh] = price
    ctx.fillStyle = '#06120a'
    ctx.fillRect(dx, dy, dw, dh)
    ctx.fillStyle = '#6fd884'
    ctx.textAlign = 'right'
    ctx.font = `700 58px ${JP_FONT}`
    ctx.fillText('0', dx + dw - 20, dy + 62)
  })
}

/** 自動販売機。正面は +Z。扉の窓の奥に棚が並び、下に広告・硬貨口・取り出し口がある。 */
export function createVendingMachine(library: SurfaceLibrary, body: number, seed: number): Group {
  const machine = new Group()
  const shell = library.material('paintedMetal', body)
  const dark = library.material('paintedMetal', 0x16181b)
  const steel = library.material('paintedMetal', 0x8d9296, 0.6)
  const { size, shelf, poster, price } = MACHINE_PICTURE
  // 箱と扉の間には、細い隙間がある
  addMesh(machine, roundedBox([1, 1.78, 0.55], 0.018, 2), shell, [0, 0.97, -0.075])
  addMesh(machine, worldBox(0.96, 1.72, 0.03), dark, [0, 0.97, 0.21])
  addMesh(machine, worldBox(0.94, 0.08, 0.6), dark, [0, 0.04, -0.03])
  for (const x of [-0.4, 0.4]) for (const z of [-0.26, 0.24]) addMesh(machine, new CylinderGeometry(0.03, 0.04, 0.05, 10), steel, [x, 0.02, z])
  // 扉: 窓を囲む枠と、下の面
  for (const x of [-0.46, 0.46]) addMesh(machine, roundedBox([0.08, 1.74, 0.13], 0.011, 2), shell, [x, 0.985, 0.287])
  addMesh(machine, roundedBox([0.9, 0.09, 0.13], 0.011, 2), shell, [0, 1.812, 0.287])
  addMesh(machine, worldBox(0.86, 0.86, 0.12), shell, [0, 0.545, 0.282])
  const picture = glow(0xffffff, 0.5, createMachinePicture(seed))
  const card = (w: number, h: number, part: readonly [number, number, number, number], at: Vec3): void => {
    addMesh(machine, pictureCard(w, h, part, size), picture, at).castShadow = false
  }
  card(0.85, 0.79, shelf, [0, 1.372, 0.262])
  // 棚板のふちが、商品の前へ出る
  for (let row = 0; row < 3; row++) addMesh(machine, worldBox(0.84, 0.01, 0.06), steel, [0, 1.767 - (row + 1) * (0.79 / 3) + 0.066, 0.292])
  addMesh(machine, worldBox(0.55, 0.3, 0.012), steel, [-0.125, 0.8, 0.345])
  card(0.525, 0.275, poster, [-0.125, 0.8, 0.3525])
  // 硬貨口・紙幣口・返却レバー
  addMesh(machine, roundedBox([0.22, 0.4, 0.03], 0.008, 2), dark, [0.3, 0.75, 0.35])
  card(0.12, 0.048, price, [0.29, 0.9, 0.3665])
  addMesh(machine, worldBox(0.13, 0.03, 0.02), steel, [0.29, 0.82, 0.366])
  addMesh(machine, worldBox(0.1, 0.006, 0.022), dark, [0.29, 0.82, 0.367])
  addMesh(machine, new CylinderGeometry(0.024, 0.024, 0.02, 18), steel, [0.26, 0.73, 0.367], [Math.PI / 2, 0, 0])
  addMesh(machine, worldBox(0.004, 0.026, 0.024), dark, [0.26, 0.73, 0.367])
  addMesh(machine, roundedBox([0.03, 0.055, 0.03], 0.008, 2), steel, [0.35, 0.735, 0.37])
  addMesh(machine, worldBox(0.09, 0.06, 0.02), steel, [0.3, 0.6, 0.36])
  addMesh(machine, worldBox(0.075, 0.045, 0.024), dark, [0.3, 0.598, 0.36])
  // 取り出し口: 枠と、奥へ傾いた蓋
  addMesh(machine, worldBox(0.7, 0.24, 0.02), dark, [-0.03, 0.34, 0.336])
  for (const [y, h] of [[0.47, 0.03], [0.21, 0.035]] as const) addMesh(machine, worldBox(0.74, h, 0.045), steel, [-0.03, y, 0.35])
  for (const x of [-0.385, 0.325]) addMesh(machine, worldBox(0.03, 0.24, 0.045), steel, [x, 0.34, 0.35])
  addMesh(machine, worldBox(0.66, 0.2, 0.012), new MeshStandardNodeMaterial({ color: 0x23272c, roughness: 0.18 }), [-0.03, 0.35, 0.352], [-0.12, 0, 0])
  return machine
}

/** エアコンの室外機。正面は +Z、原点は箱の中心。fine は、大きく映る所だけに使う細かい格子。 */
export function createOutdoorUnit(library: SurfaceLibrary, fine: boolean): Group {
  const unit = new Group()
  const casing = library.material('paintedMetal', 0xb4b7b4)
  const dark = library.material('paintedMetal', 0x1c1f22)
  addMesh(unit, fine ? roundedBox([0.75, 0.55, 0.28], 0.02, 2) : worldBox(0.75, 0.55, 0.28), casing)
  // 送風口: 奥の羽根が、丸い格子の向こうに見える
  const [x, r] = [-0.1, 0.215]
  addMesh(unit, new CylinderGeometry(r, r, 0.012, fine ? 36 : 18), dark, [x, 0.01, 0.14], [Math.PI / 2, 0, 0])
  const rings = fine ? 6 : 2
  for (let i = 1; i <= rings; i++) addMesh(unit, new TorusGeometry((r * i) / rings, i === rings ? 0.011 : 0.0045, fine ? 5 : 4, fine ? 36 : 18), casing, [x, 0.01, 0.152])
  for (let i = 0; i < (fine ? 8 : 2); i++) addMesh(unit, worldBox(r * 2, 0.007, 0.006), casing, [x, 0.01, 0.151], [0, 0, (i * Math.PI) / (fine ? 8 : 2)])
  addMesh(unit, new CylinderGeometry(0.04, 0.04, 0.014, 14), casing, [x, 0.01, 0.153], [Math.PI / 2, 0, 0])
  // 天板のふち・側面の扉・配管のふた
  addMesh(unit, worldBox(0.77, 0.018, 0.3), casing, [0, 0.28, 0])
  addMesh(unit, worldBox(0.006, 0.5, 0.004), dark, [0.16, 0, 0.141])
  if (!fine) return unit
  for (let i = 0; i < 7; i++) addMesh(unit, worldBox(0.13, 0.008, 0.005), dark, [0.265, -0.2 + i * 0.024, 0.1415])
  addMesh(unit, worldBox(0.13, 0.05, 0.004), dark, [0.265, 0.2, 0.1415])
  for (const s of [-1, 1]) addMesh(unit, worldBox(0.1, 0.03, 0.3), dark, [s * 0.26, -0.29, 0])
  return unit
}

/** 規制コーン。原点は底面。 */
export function createTrafficCone(library: SurfaceLibrary): Group {
  const cone = new Group()
  const plastic = library.material('paintedMetal', 0xd8401a)
  const base = new MeshStandardNodeMaterial({ color: 0x141414, roughness: 0.9 })
  const reflective = new MeshStandardNodeMaterial({ color: 0xf2f2ee, roughness: 0.35, emissive: 0xffffff, emissiveIntensity: 0.08 })
  addMesh(cone, worldBox(0.38, 0.035, 0.38), base, [0, 0.018, 0])
  addMesh(cone, new LatheGeometry([[0.15, 0.03], [0.135, 0.06], [0.035, 0.66], [0.026, 0.7], [0, 0.705]].map(([x, y]) => new Vector2(x, y)), 36), plastic)
  for (const [y, h] of [[0.3, 0.1], [0.47, 0.09]] as const) {
    const radius = (at: number): number => 0.135 - ((at - 0.06) / 0.6) * 0.1 + 0.002
    addMesh(cone, new CylinderGeometry(radius(y + h / 2), radius(y - h / 2), h, 36, 1, true), reflective, [0, y, 0])
  }
  return cone
}

export function createConeBar(length: number): Group {
  const bar = new Group()
  const picture = createPicture(512, 32, 5, (ctx, w, h) => {
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#1a1a18' : '#e0b21e'
      ctx.fillRect((i * w) / 8, 0, w / 8, h)
    }
  })
  const material = new MeshStandardNodeMaterial({ map: picture, roughness: 0.5 })
  const geometry = new CylinderGeometry(0.018, 0.018, length, 14).rotateZ(Math.PI / 2)
  addMesh(bar, geometry, material)
  const uvs = geometry.getAttribute('uv')
  const position = geometry.getAttribute('position')
  for (let i = 0; i < uvs.count; i++) uvs.setXY(i, position.getX(i) / length + 0.5, 0.5)
  for (const x of [-length / 2, length / 2]) {
    addMesh(bar, new TorusGeometry(0.045, 0.011, 8, 20), material, [x, 0, 0], [Math.PI / 2, 0, 0])
  }
  return bar
}

export interface LanternRow {
  object: Group
  /** 風で揺らす */
  sway(time: number): void
}

/** 通りに吊るした提灯。同じ文字の物どうしを1回で描く。phase は揺れるタイミングのずれ。fine を切ると、数の多い帰り道のための粗い形になる。 */
export function createLanterns(library: SurfaceLibrary, places: readonly { at: Vec3; turn: number; label: number; phase: number }[], labels: readonly string[] = LANTERN_LABELS, fine = true): LanternRow {
  const object = markDynamic(new Group())
  const batches = labels.map((text, label) => {
    const members = places.filter((place) => place.label % labels.length === label)
    const model = createLantern(library, text, fine)
    mergeStatic(model)
    const meshes = model.children.flatMap((part) => {
      if (!(part instanceof Mesh)) return []
      part.updateMatrix()
      const mesh = new InstancedMesh(part.geometry.applyMatrix4(part.matrix), part.material, members.length)
      mesh.castShadow = part.castShadow
      mesh.receiveShadow = part.receiveShadow
      mesh.frustumCulled = false
      object.add(mesh)
      return [mesh]
    })
    return { members, meshes }
  })
  const pose = new Object3D()
  const sway = (time: number): void => {
    for (const { members, meshes } of batches) {
      members.forEach(({ at, turn, phase }, i) => {
        pose.position.set(...at)
        pose.rotation.set(Math.sin(time * 1.05 + phase * 1.7) * 0.05, turn, Math.sin(time * 1.3 + phase) * 0.07 + Math.sin(time * 0.47 + phase * 0.3) * 0.05)
        pose.updateMatrix()
        for (const mesh of meshes) mesh.setMatrixAt(i, pose.matrix)
      })
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true
    }
  }
  sway(0)
  return { object, sway }
}

const LANTERN_LABELS = ['歳末', '大売出', '祝'] as const
const lanternPictures = new WeakMap<SurfaceLibrary, Map<string, Texture>>()

/** 赤提灯。原点は吊り元。 */
function createLantern(library: SurfaceLibrary, text: string, fine: boolean): Group {
  const pictures = lanternPictures.get(library) ?? new Map<string, Texture>()
  lanternPictures.set(library, pictures)
  let picture = pictures.get(text)
  if (!picture) {
    picture = createPicture(512, 512, 40 + Math.max(0, (LANTERN_LABELS as readonly string[]).indexOf(text)), (ctx, w, h, random) => {
      const g = ctx.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, '#8a1509')
      g.addColorStop(0.5, '#ff5a30')
      g.addColorStop(1, '#8a1509')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
      // 和紙の繊維
      for (let k = 0; k < 900; k++) {
        ctx.strokeStyle = `rgba(255, 214, 170, ${random() * 0.2})`
        ctx.lineWidth = 1
        const x = random() * w
        const y = random() * h
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + (random() - 0.5) * 50, y + (random() - 0.5) * 14)
        ctx.stroke()
      }
      ctx.fillStyle = '#1a0504'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const chars = [...text]
      const step = Math.min(150, 380 / chars.length)
      ctx.font = `900 ${step * 0.92}px ${MINCHO_FONT}`
      for (const cx of [128, 384]) {
        chars.forEach((char, k) => ctx.fillText(char, cx, h / 2 + (k - (chars.length - 1) / 2) * step))
      }
      for (let y = 0; y < h; y += 26) {
        ctx.fillStyle = 'rgba(60, 6, 2, 0.6)'
        ctx.fillRect(0, y, w, 4)
      }
    })
    pictures.set(text, picture)
  }
  const lantern = new Group()
  const profile = Array.from({ length: fine ? 53 : 27 }, (_, i) => {
    const t = i / (fine ? 52 : 26)
    const bulge = Math.sin(Math.PI * (0.12 + t * 0.76))
    return new Vector2(0.075 + bulge * 0.12 + Math.abs(Math.sin(t * Math.PI * 13)) * 0.006, -0.56 + t * 0.48)
  })
  const paper = glow(0xffffff, 2.6, picture)
  paper.roughness = 0.8
  const shade = addMesh(lantern, new LatheGeometry(profile, fine ? 28 : 18), paper)
  shade.castShadow = false
  const black = new MeshStandardNodeMaterial({ color: 0x0d0b0a, roughness: 0.4 })
  addMesh(lantern, new CylinderGeometry(0.115, 0.115, 0.045, 28), black, [0, -0.06, 0])
  addMesh(lantern, new CylinderGeometry(0.115, 0.115, 0.045, 28), black, [0, -0.58, 0])
  addMesh(lantern, new CylinderGeometry(0.004, 0.004, 0.06, 6), black, [0, -0.02, 0])
  return lantern
}

export interface ShopOptions {
  width: number
  name: string
  sign: string
  lit: boolean
  seed: number
}

/** シャッターを下ろした商店。正面は +X、原点は正面下端の中央。 */
export function createShop(library: SurfaceLibrary, options: ShopOptions): Group {
  const { width, name, sign, lit, seed } = options
  const shop = new Group()
  const random = createRandom(seed)
  const height = 6.2 + random() * 1.8
  const wall = library.material(random() < 0.5 ? 'plaster' : 'weathered', [0xb7ab98, 0x9fa4a2, 0xa8917c][Math.floor(random() * 3)])
  const metal = library.material('paintedMetal', 0x6d7173, 0.5)
  addMesh(shop, worldBox(6, height, width, 2.6), wall, [-3, height / 2, 0])
  addMesh(shop, worldBox(0.12, 2.5, width - 0.5, 2.5), library.material('shutter', [0xb9c2c0, 0x8fa39c, 0xb0a48e][seed % 3]), [0.02, 1.25, 0])
  for (const z of [-width / 2 + 0.16, width / 2 - 0.16]) addMesh(shop, worldBox(0.24, 2.7, 0.18), metal, [0.04, 1.35, z])
  addMesh(shop, worldBox(0.34, 0.3, width - 0.3), metal, [0.1, 2.68, 0])

  const board = createPicture(1024, 200, seed, (ctx, w, h) => {
    ctx.fillStyle = sign
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)'
    ctx.lineWidth = 6
    ctx.strokeRect(12, 12, w - 24, h - 24)
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `900 118px ${JP_FONT}`
    ctx.fillText(name, w / 2, h / 2 + 6, w - 90)
  })
  const panel = addMesh(shop, worldBox(0.16, 0.8, width - 0.4), metal, [0.18, 3.35, 0])
  panel.castShadow = true
  addMesh(shop, new PlaneGeometry(width - 0.5, 0.7), glow(0xffffff, lit ? 0.6 : 0, board), [0.268, 3.35, 0], [0, Math.PI / 2, 0])

  // 看板の枠と、上から照らす腕つきの灯具
  for (const dy of [-0.4, 0.4]) addMesh(shop, worldBox(0.22, 0.05, width - 0.36), metal, [0.2, 3.35 + dy, 0])
  for (const z of [-width * 0.3, 0, width * 0.3]) {
    addMesh(shop, worldBox(0.42, 0.03, 0.03), metal, [0.32, 3.86, z], [0, 0, 0.16])
    addMesh(shop, new CylinderGeometry(0.03, 0.07, 0.1, 10), metal, [0.53, 3.85, z])
  }
  // 日よけの幌
  const awning = createPicture(512, 128, seed + 9, (ctx, w, h) => {
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = i % 2 ? '#c9c0ae' : sign
      ctx.fillRect((i * w) / 16, 0, w / 16, h)
    }
  })
  const cloth = new MeshStandardNodeMaterial({ map: awning, roughness: 0.9, side: DoubleSide })
  addMesh(shop, new PlaneGeometry(width - 0.3, 1.15, 1, 1), cloth, [0.6, 2.72, 0], [-1.15, 0, 0]).rotation.set(0, Math.PI / 2, 0)
  shop.children[shop.children.length - 1].rotateX(-1.05)
  // 幌の垂れと骨組み
  addMesh(shop, new PlaneGeometry(width - 0.3, 0.12), cloth, [1.1, 2.375, 0], [0, Math.PI / 2, 0])
  for (const z of [-width / 2 + 0.17, width / 2 - 0.17]) {
    addRod(shop, [0.1, 3, z], [1.1, 2.43, z], 0.014, metal)
    addRod(shop, [0.1, 2.44, z], [1.1, 2.43, z], 0.012, metal)
  }
  // 屋上の笠木・階の境の水切り・縦樋
  const trim = library.material('concrete', 0x8d8b85)
  addMesh(shop, worldBox(0.2, 0.16, width + 0.04), trim, [0.02, height + 0.04, 0])
  addMesh(shop, worldBox(0.12, 0.1, width), trim, [0.05, 4, 0])
  addMesh(shop, new CylinderGeometry(0.045, 0.045, height, 10), metal, [0.07, height / 2, width / 2 - 0.05])

  // 二階の窓
  for (const z of [-width * 0.24, width * 0.24]) {
    const on = lit && random() < 0.6
    addMesh(shop, new PlaneGeometry(1.2, 1.1), windowPane(library, seed + Math.round(z * 10), on ? 1.2 : 0), [0.02, 5, z], [0, Math.PI / 2, 0])
    for (const dz of [-0.62, 0, 0.62]) addMesh(shop, worldBox(0.07, 1.2, 0.05), metal, [0.04, 5, z + dz])
    for (const dy of [-0.57, 0.57]) addMesh(shop, worldBox(0.1, 0.06, 1.3), metal, [0.04, 5 + dy, z])
    // 窓台・庇・手すり
    addMesh(shop, worldBox(0.2, 0.07, 1.44), trim, [0.09, 4.38, z])
    addMesh(shop, worldBox(0.34, 0.05, 1.5), metal, [0.17, 5.72, z], [0, 0, -0.14])
    for (const y of [4.55, 4.85]) addMesh(shop, worldBox(0.025, 0.025, 1.3), metal, [0.17, y, z])
    for (let i = 0; i <= 6; i++) addMesh(shop, worldBox(0.018, 0.42, 0.018), metal, [0.17, 4.63, z - 0.65 + (i * 1.3) / 6])
  }
  // 袖看板
  const blade = createPicture(160, 512, seed + 20, (ctx, w, h) => {
    ctx.fillStyle = '#f0eee6'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = sign
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const chars = [...name].slice(0, 5)
    ctx.font = `900 ${Math.min(92, 440 / chars.length)}px ${JP_FONT}`
    chars.forEach((char, i) => ctx.fillText(char, w / 2, (h * (i + 0.5)) / chars.length))
  })
  const z = -width / 2 + 0.2
  const blades = glow(0xffffff, lit ? 0.7 : 0.02, blade)
  addMesh(shop, worldBox(0.62, 1.75, 0.16), metal, [0.52, 4.75, z])
  addMesh(shop, new PlaneGeometry(0.54, 1.66), blades, [0.52, 4.75, z + 0.085])
  addMesh(shop, new PlaneGeometry(0.54, 1.66), blades, [0.52, 4.75, z - 0.085], [0, Math.PI, 0])
  return shop
}

/** 向きを指定した点へ、二点を結ぶ円柱を置く。 */
export function addRod(parent: Group, from: Vec3, to: Vec3, radius: number, material: MeshStandardNodeMaterial, segments = 12): void {
  const a = new Vector3(...from)
  const b = new Vector3(...to)
  const rod = addMesh(parent, new CylinderGeometry(radius, radius, a.distanceTo(b), segments), material)
  rod.position.copy(a).lerp(b, 0.5)
  rod.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.sub(a).normalize())
}
