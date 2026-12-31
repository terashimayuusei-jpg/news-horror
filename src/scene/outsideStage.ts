import {
  AdditiveBlending, CircleGeometry, Color, CylinderGeometry, FogExp2, Group, HalfFloatType, HemisphereLight, InstancedBufferAttribute, InstancedMesh, LinearSRGBColorSpace, type Material, Matrix4, Mesh, MeshBasicMaterial,
  MeshBasicNodeMaterial, MeshLambertNodeMaterial, MeshStandardNodeMaterial, Object3D, PerspectiveCamera, PlaneGeometry, PointLight, RenderTarget, Scene, type Texture, type WebGPURenderer,
} from 'three/webgpu'
import { attribute, float, max, mix, mx_worley_noise_float, normalMap, positionWorld, sin, smoothstep, texture, time, uniform, uv, vec2, vec3 } from 'three/tsl'
import type { YardEvent } from '../anomaly/anomalies.ts'
import { copiedRooms, ESCALATION, TIMELINE, yardFlicker, yardPass } from '../anomaly/escalation.ts'
import { addCable, addMesh, clamp01, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../broadcast/kit.ts'
import { createHotAirBalloon } from '../broadcast/models/balloons.ts'
import { castFigure } from '../broadcast/models/castShadow.ts'
import { createLivingJizo } from '../broadcast/models/jizo.ts'
import { createBlockWall, createHouse, createStreetLamp, createUtilityPole } from '../broadcast/models/street.ts'
import { createTrainCar, TRAIN } from '../broadcast/models/train.ts'
import { createCar, createVehiclePaints } from '../broadcast/models/vehicles.ts'
import { type Ctx, createPicture, createRandom } from '../broadcast/textures.ts'
import { createPasserby, pointingArms } from './passerby.ts'
import { createFissure, wander } from './traceGround.ts'
import { createCrow } from './tracePeople.ts'

const { PI } = Math

/**
 * 窓の下の道。2階の窓から見下ろした絵を1枚だけ撮り、room.ts が窓に貼る。
 * 原点は窓の真下の地面で、道は -Z の先を左右（X）に通る
 */
const STAGE = {
  size: [352, 576],
  fov: 42,
  eye: 5.2,
  pitch: -0.052,
  /** 何回に1回撮り直すか */
  every: 3,
  /** 道の手前と奥の端。その先に塀と、向かいの建物 */
  road: [-11.4, -17.4],
  wall: -18.7,
  front: -20.6,
  lamp: { x: 1.9, y: 4.7, z: -17.9 },
} as const

interface Act {
  object: Object3D
  /** 向かいの建物の窓を使うか */
  building?: boolean
  update(age: number): void
}

/** 窓の絵の並び。横4・縦4 */
const PANES = { across: 4, down: 4, dark: 0, curtain: 1, room: 2, clerks: [3, 4, 5], wrong: [6, 7, 8, 9, 10, 11] } as const

/** 向かいの建物の窓の中。人影はカーテン越しで、奥の灯に浮かぶ */
function createPanes(): Texture {
  const cell = 256
  return createPicture(cell * PANES.across, cell * PANES.down, 616, (ctx, w, h, random) => {
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, w, h)
    const paint = (index: number, draw: () => void): void => {
      ctx.save()
      ctx.translate((index % PANES.across) * cell, Math.floor(index / PANES.across) * cell)
      ctx.beginPath()
      ctx.rect(0, 0, cell, cell)
      ctx.clip()
      draw()
      ctx.restore()
    }
    const glow = (inner: string, outer: string): void => {
      const g = ctx.createRadialGradient(cell * 0.5, cell * 0.22, 8, cell * 0.5, cell * 0.45, cell * 0.8)
      g.addColorStop(0, inner)
      g.addColorStop(1, outer)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, cell, cell)
    }
    const folds = (strength: number): void => {
      for (let x = 0; x < cell; x += 6 + random() * 9) {
        ctx.fillStyle = `rgba(60, 30, 8, ${random() * strength})`
        ctx.fillRect(x, 0, 3 + random() * 5, cell)
      }
    }
    /** 足元が窓の下に隠れる、立っている人影 */
    const person = (x: number, tall: number, draw: (c: Ctx) => void, tone = 'rgba(16, 9, 5, 0.92)', blur = 3): void => {
      ctx.save()
      ctx.translate(x, cell * 1.28)
      ctx.scale(tall / 5, -tall / 5)
      ctx.fillStyle = ctx.strokeStyle = tone
      ctx.filter = `blur(${blur}px)`
      draw(ctx)
      ctx.restore()
    }
    const limb = (c: Ctx, width: number, points: readonly (readonly [number, number])[]): void => {
      c.lineCap = c.lineJoin = 'round'
      c.lineWidth = width
      c.beginPath()
      points.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)))
      c.stroke()
    }
    const head = (c: Ctx, x: number, y: number, lean = 0): void => {
      c.beginPath()
      c.ellipse(x, y, 0.33, 0.43, lean, 0, PI * 2)
      c.fill()
    }
    paint(PANES.dark, () => glow('#0c121b', '#04060a'))
    paint(PANES.curtain, () => {
      glow('#ffe2ac', '#8a5320')
      folds(0.5)
    })
    // この部屋を、窓の外から覗いた姿。奥にテレビ、手前に、背中を向けて座る人
    paint(PANES.room, () => {
      glow('#121c2c', '#05070c')
      const beam = ctx.createRadialGradient(cell * 0.4, cell * 0.46, 6, cell * 0.4, cell * 0.46, cell * 0.55)
      beam.addColorStop(0, 'rgba(120, 176, 255, 0.85)')
      beam.addColorStop(1, 'rgba(40, 70, 130, 0)')
      ctx.fillStyle = beam
      ctx.fillRect(0, 0, cell, cell)
      ctx.fillStyle = '#d8ecff'
      ctx.fillRect(cell * 0.2, cell * 0.3, cell * 0.42, cell * 0.27)
      ctx.fillStyle = '#2a59a8'
      ctx.fillRect(cell * 0.2, cell * 0.49, cell * 0.42, cell * 0.05)
      ctx.fillStyle = '#39445a'
      ctx.fillRect(cell * 0.27, cell * 0.34, cell * 0.12, cell * 0.14)
      ctx.fillStyle = '#0a0d14'
      ctx.fillRect(cell * 0.12, cell * 0.6, cell * 0.58, cell * 0.1)
      const lamp = ctx.createRadialGradient(cell * 0.85, cell * 0.36, 2, cell * 0.85, cell * 0.36, cell * 0.24)
      lamp.addColorStop(0, '#ffdca0')
      lamp.addColorStop(0.2, 'rgba(255, 170, 80, 0.55)')
      lamp.addColorStop(1, 'rgba(255, 150, 60, 0)')
      ctx.fillStyle = lamp
      ctx.fillRect(cell * 0.6, 0, cell * 0.4, cell)
      ctx.filter = 'blur(1.4px)'
      ctx.fillStyle = '#020305'
      ctx.beginPath()
      ctx.ellipse(cell * 0.45, cell * 0.58, cell * 0.085, cell * 0.11, 0, 0, PI * 2)
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(cell * 0.2, cell)
      ctx.quadraticCurveTo(cell * 0.24, cell * 0.72, cell * 0.45, cell * 0.68)
      ctx.quadraticCurveTo(cell * 0.66, cell * 0.72, cell * 0.7, cell)
      ctx.fill()
    })
    PANES.clerks.forEach((index, i) =>
      paint(index, () => {
        glow('#f2c98a', '#5c3312')
        // 煤けたガラスと、机に向かう影
        person(cell * (0.34 + i * 0.16), 205 - i * 14, (c) => castFigure(c, 'none'), 'rgba(20, 11, 6, 0.95)', 2)
        ctx.fillStyle = 'rgba(12, 7, 4, 0.95)'
        ctx.fillRect(0, cell * 0.78, cell, cell * 0.3)
        ctx.fillRect(cell * (0.62 - i * 0.2), cell * 0.58, cell * 0.2, cell * 0.22)
        for (let k = 0; k < 26; k++) {
          ctx.fillStyle = `rgba(8, 5, 4, ${random() * 0.35})`
          ctx.beginPath()
          ctx.ellipse(random() * cell, random() * cell * 0.4, 10 + random() * 40, 8 + random() * 26, random() * 3, 0, PI * 2)
          ctx.fill()
        }
      }),
    )
    const wrongs: readonly ((c: Ctx) => void)[] = [
      // 腕が、左右に3本ずつ
      (c) => {
        castFigure(c, 'none')
        for (const s of [-1, 1]) for (const [k, up] of [2.6, 3.6, 4.7].entries()) limb(c, 0.2, [[s * 0.55, 3.7 - k * 0.12], [s * 1.05, up - 0.3], [s * (1.5 + k * 0.1), up]])
      },
      // 首が長く、天井で折れる
      (c) => {
        castFigure(c, 'none')
        c.clearRect(-0.42, 4.12, 0.84, 1.2)
        limb(c, 0.26, [[0, 3.9], [0.14, 4.7], [-0.08, 5.5], [0.3, 6.05], [0.86, 5.9]])
        head(c, 1.08, 5.62, 0.7)
      },
      // 頭が2つ
      (c) => {
        castFigure(c, 'right')
        limb(c, 0.28, [[0.05, 3.9], [-0.55, 4.4]])
        head(c, -0.72, 4.72, 0.45)
      },
      // 腕が床まで届く
      (c) => {
        castFigure(c, 'none')
        limb(c, 0.2, [[0.58, 3.8], [1.25, 3.2], [1.1, 2.1], [1.5, 1.2]])
        limb(c, 0.2, [[-0.58, 3.8], [-1.3, 4.3], [-1.7, 3.2], [-1.5, 1.6]])
      },
      // 頭がなく、肩から上は手だけ
      (c) => {
        castFigure(c, 'both')
        c.clearRect(-0.42, 4.02, 0.84, 1.2)
        for (let k = -2; k <= 2; k++) limb(c, 0.12, [[k * 0.12, 3.9], [k * 0.3, 4.6], [k * 0.36, 5.05 - Math.abs(k) * 0.12]])
      },
      // 横向きに、天井から下がる
      (c) => {
        c.save()
        c.translate(0, 9.1)
        c.scale(1, -1)
        castFigure(c, 'none')
        c.restore()
      },
    ]
    PANES.wrong.forEach((index, i) =>
      paint(index, () => {
        glow(i % 2 ? '#ffe0a6' : '#f0ecd8', i % 2 ? '#8a5320' : '#6a6a58')
        // 消した所が抜けないよう、影だけを別の紙に描いてから重ねる
        const sheetOf = new OffscreenCanvas(cell, cell)
        const paper = sheetOf.getContext('2d')
        if (!paper) return
        paper.translate(cell * (0.42 + (i % 3) * 0.08), cell * 1.24)
        paper.scale(40, -40)
        paper.fillStyle = paper.strokeStyle = '#120a06'
        wrongs[i](paper as unknown as Ctx)
        ctx.filter = 'blur(2.4px)'
        ctx.globalAlpha = 0.94
        ctx.drawImage(sheetOf, 0, 0)
        ctx.globalAlpha = 1
        ctx.filter = 'none'
        folds(0.3)
      }),
    )
  })
}

/** 向かいの建物。窓の1枚ずつに、絵と明るさを割り当てられる */
function createBuilding(library: SurfaceLibrary): { object: Group; count: number; soot: Object3D; set(index: number, pane: number, level: number): void } {
  const object = new Group()
  const shell = new Group()
  const [x0, x1, floors, high] = [-3.4, 9.2, 3, 3.05]
  const [wide, mid] = [x1 - x0, (x0 + x1) / 2]
  addMesh(shell, worldBox(wide, floors * high + 0.9, 5, 3), library.material('plaster', 0x7d7a74), [mid, (floors * high + 0.9) / 2, STAGE.front - 2.5])
  const [trim, frame] = [library.material('concrete', 0x8c8a84), new MeshStandardNodeMaterial({ color: 0x5b6064, roughness: 0.5, metalness: 0.5 })]
  const columns = 4
  const spots: Vec3[] = []
  for (let floor = 0; floor < floors; floor++) {
    addMesh(shell, worldBox(wide + 0.12, 0.16, 0.3), trim, [mid, floor * high + high + 0.02, STAGE.front + 0.1])
    for (let k = 0; k < columns; k++) {
      const x = x0 + (k + 0.5) * (wide / columns)
      const y = floor * high + 1.72
      spots.push([x, y, STAGE.front + 0.03])
      for (const s of [-1, 1]) addMesh(shell, worldBox(0.07, 1.62, 0.1), frame, [x + s * 1.09, y, STAGE.front + 0.05])
      addMesh(shell, worldBox(0.05, 1.56, 0.07), frame, [x, y, STAGE.front + 0.06])
      for (const s of [-1, 1]) addMesh(shell, worldBox(2.25, 0.07, 0.14), frame, [x, y + s * 0.8, STAGE.front + 0.07])
    }
  }
  mergeStatic(shell)
  object.add(shell)
  const count = spots.length
  const material = new MeshBasicNodeMaterial()
  const look = new InstancedBufferAttribute(new Float32Array(count * 2), 2)
  const pane = attribute<'vec2'>('look', 'vec2')
  const picture = createPanes()
  const column = pane.x.mod(PANES.across)
  const row = pane.x.div(PANES.across).floor()
  const at = vec2(uv().x.mul(0.98).add(0.01).add(column).div(PANES.across), float(1).sub(uv().y.oneMinus().mul(0.98).add(0.01).add(row).div(PANES.down)))
  material.colorNode = texture(picture, at).rgb.mul(pane.y)
  const geometry = new PlaneGeometry(2.14, 1.56)
  geometry.setAttribute('look', look)
  const windows = new InstancedMesh(geometry, material, count)
  spots.forEach((spot, i) => windows.setMatrixAt(i, new Matrix4().makeTranslation(...spot)))
  windows.frustumCulled = false
  object.add(windows)
  // 火の出た窓から、上へ伸びた煤。焼けた建物のときだけ見せる
  const soot = new Group()
  const smear = createPicture(256, 512, 617, (ctx, w, h, random) => {
    ctx.clearRect(0, 0, w, h)
    ctx.filter = 'blur(9px)'
    for (let i = 0; i < 240; i++) {
      const up = random()
      ctx.fillStyle = `rgba(4, 3, 3, ${0.32 * (1 - up) + 0.03})`
      ctx.beginPath()
      ctx.ellipse(w / 2 + (random() - 0.5) * w * (0.5 + up * 0.24), h * (0.98 - up * 0.9), 14 + random() * 26, 20 + random() * 44, 0, 0, PI * 2)
      ctx.fill()
    }
  })
  const stain = new MeshBasicMaterial({ map: smear, transparent: true, depthWrite: false })
  for (const [x, y] of spots) addMesh(soot, new PlaneGeometry(3.3, 3.1), stain, [x, y + 1.35, STAGE.front + 0.14]).castShadow = false
  // 建物の全体も、黒く焼けている
  addMesh(soot, new PlaneGeometry(wide, floors * high + 0.9), new MeshBasicMaterial({ color: 0x050404, transparent: true, opacity: 0.62, depthWrite: false }), [mid, (floors * high + 0.9) / 2, STAGE.front + 0.012]).castShadow = false
  soot.visible = false
  object.add(soot)
  return {
    object,
    count,
    soot,
    set(index, cell, level) {
      if (look.getX(index) === cell && Math.abs(look.getY(index) - level) < 0.002) return
      look.setXY(index, cell, level)
      look.needsUpdate = true
    },
  }
}

export interface OutsideStage {
  /** その日に起こりうる出来事の物を作り、シェーダーまで済ませる */
  prepare(renderer: WebGPURenderer, events: Iterable<YardEvent>): Promise<void>
  /** いま起きている出来事があれば、窓の下の道を撮る */
  shoot(renderer: WebGPURenderer, yard: Readonly<Partial<Record<YardEvent, number>>>): void
}

export function createOutsideTarget(): RenderTarget {
  const target = new RenderTarget(...STAGE.size, { type: HalfFloatType, colorSpace: LinearSRGBColorSpace, samples: 4 })
  target.texture.name = '窓の下の道'
  return target
}

export function createOutsideStage(library: SurfaceLibrary, environment: () => Texture, target: RenderTarget): OutsideStage {
  let scene: Scene | null = null
  let lamp: ReturnType<typeof createStreetLamp> | null = null
  let building: ReturnType<typeof createBuilding> | null = null
  const homes = new Group()
  /** 足元を照らす、もう1つの灯。裂け目や、電車の窓の光に使う */
  const spill = new PointLight(0xffffff, 0, 16, 1.6)
  const camera = new PerspectiveCamera(STAGE.fov, STAGE.size[0] / STAGE.size[1], 0.5, 90)
  camera.position.set(0, STAGE.eye, 0)
  camera.rotation.x = STAGE.pitch
  const acts = new Map<YardEvent, Act>()
  let frames = 0
  /** 街灯の明るさ。出来事ごとに、瞬かせる */
  let glare = 1
  const { road, wall, front } = STAGE

  const build = (): Scene => {
    const made = new Scene()
    made.fog = new FogExp2(0x0b0e15, 0.012)
    made.environment = environment()
    made.environmentIntensity = 0.32
    made.add(new HemisphereLight(0x5a6c90, 0x2a2620, 1.5), spill)
    const ground = new Group()
    const [near, far] = road
    addMesh(ground, worldBox(60, 0.1, near - far, 3), library.material('asphalt', 0x77757a), [0, -0.05, (near + far) / 2])
    // 手前の歩道と、奥の歩道。縁石と側溝の蓋
    for (const [z, deep] of [[near + 2.4, 4.8], [far - 1, 2]] as const) addMesh(ground, worldBox(60, 0.16, deep, 2), library.material('paving', 0x7c7a76), [0, 0.02, z])
    const curb = library.material('concrete', 0x96948e)
    for (const z of [near, far]) addMesh(ground, worldBox(60, 0.18, 0.16, 1), curb, [0, 0.03, z])
    for (let i = 0; i < 24; i++) addMesh(ground, worldBox(0.92, 0.03, 0.3, 1), curb, [-12 + i, 0.012, far + 0.24])
    const paint = library.material('concrete', 0xd8d8d2)
    for (const z of [near - 0.55, far + 0.62]) addMesh(ground, worldBox(60, 0.012, 0.12), paint, [0, 0.004, z]).castShadow = false
    const pole = createUtilityPole(library, true)
    pole.position.set(STAGE.lamp.x + 0.36, 0, STAGE.lamp.z - 0.35)
    ground.add(pole)
    const rubber = new MeshStandardNodeMaterial({ color: 0x0b0b0c, roughness: 0.6 })
    for (const [y, z] of [[8.9, 0], [8.2, 0.1], [7.3, 0.2]] as const) for (const s of [-1, 1]) addCable(ground, [STAGE.lamp.x + 0.36, y, STAGE.lamp.z - 0.3 + z], [s * 24, y - 0.4, STAGE.lamp.z + z], 0.7, 0.018, rubber)
    mergeStatic(ground)
    made.add(ground)
    for (let i = 0; i < 4; i++) {
      const fence = createBlockWall(library, 6.6, 1.35)
      fence.position.set(-10.2 + i * 6.8, 0, wall)
      fence.rotation.y = PI / 2
      homes.add(fence)
    }
    for (const [x, seed, lit, tone] of [[-6.6, 21, 0, 0xaab2b4], [1.6, 34, 1, 0xbfa995], [9.8, 27, 0, 0xb7b9a8]] as const) {
      const house = createHouse(library, { width: 7.4, depth: 7, wall: tone, seed, litWindows: lit })
      house.position.set(x, 0, front - 0.4)
      house.rotation.y = -PI / 2
      homes.add(house)
    }
    mergeStatic(homes)
    made.add(homes)
    lamp = createStreetLamp(0xdce8ff, 150, STAGE.lamp.y)
    lamp.object.position.set(STAGE.lamp.x, STAGE.lamp.y, STAGE.lamp.z + 0.4)
    lamp.light.target.position.set(-0.8, -STAGE.lamp.y, 3)
    lamp.light.shadow.mapSize.set(1024, 1024)
    made.add(lamp.object)
    return made
  }

  /** 街灯の瞬き。真っ暗になった間に、立つ所を変える */
  const flicker = (since: number): void => {
    glare = Math.min(glare, since < 0.13 ? 0 : since < 0.2 ? 0.7 : since < 0.27 ? 0.08 : 1)
  }

  /** 街灯を背にした人の、こちら側の顔が分かるだけの、淡い夜の光 */
  const moonOn = (x: number, z: number): void => {
    spill.color.setHex(0xa9c0e8)
    spill.position.set(x + 0.9, 4.4, z + 3.4)
    spill.intensity = 38 * glare
  }

  /** gloss が null の濁った水は、つやを計算しない。街灯を映すと、赤い色が白く飛ぶ */
  const water = (tone: number, { gloss, churn }: { gloss: number | null; churn: number }): MeshStandardNodeMaterial | MeshLambertNodeMaterial => {
    const look = { color: tone, transparent: true, depthWrite: false }
    const surface = gloss === null ? new MeshLambertNodeMaterial(look) : new MeshStandardNodeMaterial({ ...look, roughness: gloss })
    const p = positionWorld.xz
    const wave = vec2(
      sin(p.x.mul(1.7).add(time.mul(churn))).mul(0.16).add(sin(p.y.mul(3.1).add(p.x.mul(1.3)).sub(time.mul(churn * 1.6))).mul(0.1)),
      sin(p.y.mul(2.3).sub(time.mul(churn * 0.8))).mul(0.2).add(sin(p.x.mul(4.3).sub(p.y.mul(1.7)).add(time.mul(churn * 1.9))).mul(0.09)),
    )
    surface.normalNode = normalMap(vec3(wave, 1).normalize().mul(0.5).add(0.5), vec2(1, 1))
    return surface
  }

  const makers: Readonly<Record<YardEvent, () => Act>> = {
    gazer() {
      const person = createPasserby(library, { coat: 0x343a44, seed: 7 })
      const spots = [[1.05, -16.1], [2.05, -14.6], [0.95, -13], [1.45, -11.9]] as const
      return {
        object: person.object,
        update(age) {
          const { count, since } = yardFlicker(age)
          person.object.visible = count > 0
          if (count === 0) return
          flicker(since)
          const [x, z] = spots[Math.min(count, spots.length) - 1]
          person.object.position.set(x, 0, z)
          person.object.rotation.y = Math.atan2(-x, -z)
          // 首をかしげたまま、見上げている
          person.turnHead(0, -Math.atan2(STAGE.eye - 1.6, Math.hypot(x, z)))
          person.head.group.rotation.z = 0.1 + 0.12 * Math.min(count - 1, 3)
          moonOn(x, z)
        },
      }
    },
    creepingJizo() {
      const jizo = createLivingJizo(library)
      const spots = [[0.95, -17], [2, -15.6], [1.1, -14.2], [1.75, -12.9], [1.3, -11.8]] as const
      return {
        object: jizo.object,
        update(age) {
          const { count, since } = yardFlicker(age)
          jizo.object.visible = count > 0
          if (count === 0) return
          flicker(since)
          const step = Math.min(count, spots.length)
          const [x, z] = spots[step - 1]
          jizo.object.position.set(x, 0, z)
          jizo.object.scale.setScalar(1.7)
          jizo.object.rotation.set(-0.12 * smooth(2, 5, step), Math.atan2(-x, -z), 0)
          jizo.setPose({ turn: 0, open: step > 1 ? 1 : 0 })
          moonOn(x, z)
        },
      }
    },
    pointed() {
      const group = new Group()
      const spots = [[1.2, -16.3], [2.6, -15.4], [0.8, -14.4], [1.9, -13.5], [-0.6, -14.9], [1.1, -12.4]] as const
      const people = spots.map(([x, z], i) => {
        const person = createPasserby(library, { coat: [0x343a44, 0x4a3c34, 0x2c3a34, 0x4a4650, 0x504a3c, 0x2e3440][i], seed: i + 3, arms: pointingArms(Math.atan2(STAGE.eye - 1.33, Math.hypot(x, z))) })
        person.object.position.set(x, 0, z)
        person.object.rotation.y = Math.atan2(-x, -z)
        person.turnHead(0, -0.2)
        group.add(person.object)
        return person
      })
      return {
        object: group,
        update(age) {
          const { count, since } = yardFlicker(age)
          if (count > 0) flicker(since)
          moonOn(1.5, -13.8)
          people.forEach(({ object }, i) => (object.visible = count > 0 && i < 2 + count))
        },
      }
    },
    blackGutter() {
      const spread = uniform(0)
      const surface = water(0x050505, { gloss: 0.14, churn: 0.5 })
      const p = positionWorld
      // 奥の側溝から、手前へ広がる。縁は、指のように伸びる
      const edge = sin(p.x.mul(1.9)).mul(0.5).add(sin(p.x.mul(4.7).add(1.3)).mul(0.24)).add(sin(p.x.mul(11)).mul(0.08))
      const reach = p.z.sub(road[1]).sub(0.24).abs()
      surface.opacityNode = smoothstep(0, 0.05, spread.add(edge.mul(spread.min(1.5)).mul(0.26)).sub(reach)).mul(0.96)
      const pool = new Mesh(new PlaneGeometry(26, 11).rotateX(-PI / 2), surface)
      pool.position.set(0, 0.016, road[1] + 3.4)
      pool.receiveShadow = true
      return {
        object: pool,
        update(age) {
          const t = age - TIMELINE.yard.show + 0.5
          spread.value = t < 0 ? 0 : 0.4 + 2.5 * smooth(0, 3, t) + 4.1 * smooth(4, 150, t)
        },
      }
    },
    redFlood() {
      const group = new Group()
      const surface = water(0x5a0604, { gloss: null, churn: 1.5 })
      surface.opacity = 0.97
      const drift = positionWorld.xz.add(vec2(time.mul(-1.3), 0))
      // 流れの筋と、濁った泡
      const foam = smoothstep(0.75, 0.15, mx_worley_noise_float(drift.mul(vec2(0.24, 1.1)))).mul(0.55).add(smoothstep(0.5, 0.1, mx_worley_noise_float(drift.mul(vec2(0.9, 4.2)).add(7))).mul(0.45))
      surface.colorNode = mix(vec3(0.045, 0.002, 0.0015), vec3(0.2, 0.016, 0.011), foam)
      const flood = new Mesh(new PlaneGeometry(44, 16).rotateX(-PI / 2), surface)
      flood.receiveShadow = true
      group.add(flood)
      // 坂の上（右）へ流されていく物
      const box = library.material('cardboard', 0x8a6a44)
      const drifting = [0, 1, 2, 3].map((i) => {
        const thing = new Mesh(i % 2 ? worldBox(0.7, 0.4, 0.5) : new CylinderGeometry(0.2, 0.2, 0.62, 16).rotateZ(PI / 2), i % 2 ? box : library.material('paintedMetal', 0x46606a))
        thing.castShadow = true
        group.add(thing)
        return thing
      })
      return {
        object: group,
        update(age) {
          const t = age - TIMELINE.yard.show + 0.7
          group.visible = t > 0
          const level = 0.1 + 0.55 * smooth(0, 3, t) + 0.75 * smooth(5, 110, t)
          flood.position.set(0, level, -14.6)
          drifting.forEach((thing, i) => {
            thing.position.set(((t * (1 + i * 0.13) + i * 5.1) % 18) - 9, level + 0.04 + 0.05 * Math.sin(t * 1.7 + i), -13 - i * 1.15)
            thing.rotation.set(0.2 * Math.sin(t + i), t * 0.2 + i, 0.16 * Math.sin(t * 1.3 + i * 2))
          })
        },
      }
    },
    backward() {
      const group = new Group()
      const people = [[0x3a4250, 3, -12.7, 0], [0x55483a, 8, -16.7, 7.4]] as const
      const walkers = people.map(([coat, seed, z, off]) => {
        const person = createPasserby(library, { coat, seed, walking: true })
        person.object.position.z = z
        group.add(person.object)
        return { person, z, off }
      })
      const car = createCar(createVehiclePaints(0x141c2c), { shape: 'wagon', paint: 0x8c969c, seed: 4 })
      mergeStatic(car)
      const beams = headlights()
      car.add(beams)
      markDynamic(car)
      car.position.z = -14.9
      group.add(car)
      return {
        object: group,
        update(age) {
          const t = age - TIMELINE.yard.show + 2.2
          for (const [i, { person, off }] of walkers.entries()) {
            // 顔は右を向いたまま、左へ下がっていく。もう1人は、その逆
            const way = i ? -1 : 1
            const at = (((t * 1.05 + off) % 13) + 13) % 13
            person.object.position.x = way * (6.5 - at - (i ? 0 : 3.4 * smooth(3, 0, t)))
            person.object.rotation.y = way * (PI / 2)
            person.walk(-t * 1.05 * (PI / 0.74))
          }
          moonOn(1.2, -13.6)
          const { t: since } = yardPass(age, 1.6, 15)
          car.position.x = 8.5 - since * 4.2
          car.visible = car.position.x > -9
        },
      }
    },
    groundFire() {
      const lava = new MeshBasicNodeMaterial({ fog: false })
      const lines = [
        [[-7, -16.8], [-3.4, -15.9], [-0.6, -16.4], [1.4, -15]], [[1.4, -15], [2, -13.6], [0.7, -12.4], [1, -11.2]], [[-0.6, -16.4], [-1.2, -14.4], [-0.5, -12.9]], [[2, -13.6], [4.4, -13], [7, -14]],
      ] as const
      const heat = uniform(1)
      const crust = smoothstep(0.5, 0.12, mx_worley_noise_float(positionWorld.xz.mul(4))).mul(0.5)
      lava.colorNode = attribute<'vec3'>('color', 'vec3').mul(crust.oneMinus()).mul(heat).mul(1.4)
      const group = new Group()
      const cracks = lines.map((line, i) => {
        const crack = createFissure(library, wander(line, 61 + i), i < 2 ? 0.3 : 0.2, 62 + i * 3, lava)
        mergeStatic(crack)
        group.add(markDynamic(crack))
        return crack
      })
      return {
        object: group,
        update(age) {
          const { show, away } = TIMELINE.yard
          const starts = [show - 0.2, show + 0.9, away + 14, away + 36]
          cracks.forEach((crack, i) => (crack.visible = age >= starts[i]))
          heat.value = 0.88 + 0.12 * Math.sin(age * 2.1) * Math.sin(age * 0.9)
          if (age < starts[0]) return
          spill.color.setHex(0xff5a1c)
          spill.position.set(0.9, 1, -14.4)
          spill.intensity = Math.max(spill.intensity, 24 * heat.value)
        },
      }
    },
    strayTrain() {
      const group = new Group()
      const first = createTrainCar(library, true)
      mergeStatic(first)
      const cars = [first, first.clone(), first.clone()]
      const gap = TRAIN.length + 0.5
      cars.forEach((car, i) => {
        car.rotation.y = PI / 2
        car.position.set(-i * gap, 0.62, 0)
        group.add(car)
      })
      group.position.z = -14.5
      markDynamic(group)
      return {
        object: group,
        update(age) {
          const { t } = yardPass(age, 0.7, ESCALATION.yardTrainEvery)
          const x = age < TIMELINE.yard.show - 0.7 ? -99 : -26 + t * 22
          group.position.x = x
          group.visible = x > -40 && x < 90
          if (!group.visible) return
          // 窓の明かりが、道を流れていく
          spill.color.setHex(0xffe6b8)
          spill.position.set(0, 1.6, -12)
          spill.intensity = Math.max(spill.intensity, x > 12 && x < 66 ? 26 + 12 * Math.sin(t * 40) : 6)
        },
      }
    },
    balloonPeek() {
      const { object, setCorrupted, setFlame } = createHotAirBalloon(library, { tones: ['#d23a2c', '#e8b23a', '#d23a2c', '#f0e6d2'], band: null, smile: true, basket: 0x7a5a34 }, 2)
      const size = 0.44
      object.scale.setScalar(size)
      const peek = new Group()
      peek.add(object)
      markDynamic(peek)
      setCorrupted(true)
      return {
        object: peek,
        update(age) {
          const { t } = yardPass(age, 0.8, ESCALATION.yardPeekEvery)
          const risen = age < TIMELINE.yard.show - 0.8 ? 0 : smooth(0, 1.7, t) * (1 - smooth(6.5, 10, t))
          peek.visible = risen > 0
          if (!peek.visible) return
          // 袋の中心（約11m）が、目の高さより少し上に来る
          peek.position.set(1.1 + 0.25 * Math.sin(t * 0.7), -12 + risen * 7.7, -14.3 + 0.7 * smooth(1.5, 4, t))
          peek.rotation.set(0.05, -0.08 + 0.05 * Math.sin(t * 0.5), 0.05 * Math.sin(t * 0.9))
          setFlame(0.55 + 0.45 * Math.max(0, Math.sin(t * 1.9)))
        },
      }
    },
    flock() {
      const { body, head, eye, plumage } = createCrow(true)
      const random = createRandom(740)
      const spots: { at: Vec3; size: number }[] = []
      for (const [y, z] of [[8.35, 0.02], [7.7, 0.12]] as const) for (let i = 0; i < 15; i++) spots.push({ at: [-6 + i * 0.86 + random() * 0.4, y - 0.42 + 0.0045 * (i - 7) ** 2, STAGE.lamp.z + z], size: 1.7 })
      for (let i = 0; i < 22; i++) spots.push({ at: [-6 + i * 0.6 + random() * 0.3, 1.36, wall], size: 1.7 })
      for (let i = 0; i < 64; i++) spots.push({ at: [-4.6 + random() * 9.6, 0.02, road[0] - 0.3 - random() * 5.4], size: 1.5 + random() * 0.4 })
      const order = spots.map((_, i) => i).sort(() => random() - 0.5)
      const shine = new MeshBasicMaterial({ color: 0xffe2a0 })
      const [bodies, heads, eyes] = ([[body, plumage], [head, plumage], [eye, shine]] as const).map(([geometry, material]) => {
        const mesh = new InstancedMesh(geometry, material as Material, spots.length)
        mesh.frustumCulled = false
        mesh.castShadow = material !== shine
        return mesh
      })
      const group = new Group()
      group.add(bodies, heads, eyes)
      const turner = new Object3D()
      order.forEach((from, i) => {
        const { at: [x, y, z], size } = spots[from]
        const face = Math.atan2(-x, -z)
        const turn = face + (random() - 0.5) * 2.4
        turner.rotation.set(0, turn, 0)
        turner.scale.setScalar(size)
        turner.position.set(x, y, z)
        turner.updateMatrix()
        bodies.setMatrixAt(i, turner.matrix)
        // 体の向きは揃わないのに、顔だけは、すべてこの窓を向く
        turner.position.set(x + Math.sin(turn) * 0.075 * size, y + 0.265 * size, z + Math.cos(turn) * 0.075 * size)
        turner.rotation.set(-Math.atan2(STAGE.eye - y, Math.hypot(x, z)), face, 0, 'YXZ')
        turner.updateMatrix()
        heads.setMatrixAt(i, turner.matrix)
        eyes.setMatrixAt(i, turner.matrix)
      })
      return {
        object: group,
        update(age) {
          const t = age - TIMELINE.yard.show + 0.6
          const count = t < 0 ? 0 : Math.round(Math.min(spots.length, 14 + 46 * smooth(0, 2.4, t) + 80 * smooth(5, 90, t)))
          bodies.count = heads.count = eyes.count = count
          group.visible = count > 0
        },
      }
    },
    carsVanish() {
      const group = new Group()
      // 道に空いた、底の見えない穴。車は、ここで途切れる
      const hole = new Mesh(new CircleGeometry(1, 40).rotateX(-PI / 2), new MeshBasicMaterial({ color: 0x000000, fog: false }))
      const position = hole.geometry.getAttribute('position')
      const random = createRandom(400)
      for (let i = 1; i < position.count; i++) {
        const k = 1 + (random() - 0.5) * 0.16
        position.setXYZ(i, position.getX(i) * k, 0, position.getZ(i) * k)
      }
      hole.scale.set(3.1, 1, 2.9)
      hole.position.set(3.3, 0.02, -14.5)
      group.add(hole)
      const rim = library.material('asphalt', 0x8a888c)
      for (let i = 0; i < 34; i++) {
        const a = random() * PI * 2
        addMesh(group, worldBox(0.2 + random() * 0.6, 0.1, 0.2 + random() * 0.3), rim, [3.3 + Math.cos(a) * 3.15, 0.06, -14.5 + Math.sin(a) * 2.95], [random() * 0.5, random() * 6, random() * 0.5])
      }
      mergeStatic(group)
      const paints = createVehiclePaints(0x141c2c)
      const cars = ([['sedan', 0x9aa0a4], ['wagon', 0x6a2a26], ['sedan', 0x2c3a52]] as const).map(([shape, paint], i) => {
        const car = createCar(paints, { shape, paint, seed: 11 + i })
        mergeStatic(car)
        car.add(headlights())
        markDynamic(car)
        group.add(car)
        return car
      })
      return {
        object: group,
        update(age) {
          const { index, t } = yardPass(age, 0.4, ESCALATION.yardCarEvery)
          cars.forEach((car, i) => {
            car.visible = index >= 0 && index % cars.length === i && t < 2.6
            if (!car.visible) return
            const x = -8.5 + t * 8
            // 前輪が縁を越えると、前から落ちる
            const tipped = clamp01((x + 0.5) / 5)
            car.position.set(x - tipped * 1.2, -7.5 * tipped ** 1.7, -14.5 - (i - 1) * 0.5)
            car.rotation.z = -1.25 * tipped ** 0.8
          })
        },
      }
    },
    charred() {
      const lit = [1, 2, 4, 6, 7, 9, 10]
      return {
        object: new Group(),
        building: true,
        update(age) {
          if (!building) return
          const t = age - TIMELINE.yard.show + 0.9
          building.soot.visible = true
          for (let i = 0; i < building.count; i++) {
            const at = lit.indexOf(i)
            const on = at >= 0 && t > at * 0.3 + 0.3
            // 中の人は、ときどき別の所に立っている
            const who = PANES.clerks[(at + Math.floor((age + at * 5) / 17)) % PANES.clerks.length]
            building.set(i, on ? who : PANES.dark, on ? 2.1 : 0.6)
          }
        },
      }
    },
    ownRoom() {
      const order = [1, 5, 2, 6, 9, 0, 4, 10, 8, 7, 11, 3]
      return {
        object: new Group(),
        building: true,
        update(age) {
          if (!building) return
          // はじめは1つ。間を置いて、同じ部屋が増えていく
          const count = copiedRooms(age)
          order.forEach((index, i) => {
            const shown = i < count
            building?.set(index, shown ? PANES.room : PANES.dark, shown ? 1.15 + 0.16 * Math.sin(age * 9) * Math.sin(age * 3.7) : 0.7)
          })
        },
      }
    },
    misshapen() {
      return {
        object: new Group(),
        building: true,
        update(age) {
          if (!building) return
          const t = age - TIMELINE.yard.show + 0.5
          for (let i = 0; i < building.count; i++) {
            const on = t > ((i * 7) % 12) * 0.2
            const who = PANES.wrong[(i * 5 + Math.floor(age / 23)) % PANES.wrong.length]
            building.set(i, on ? who : PANES.dark, on ? 1 : 0.7)
          }
        },
      }
    },
  }

  /** 前照灯と、霧に伸びる光。車の座標で、前が +X */
  const headlights = (): Group => {
    const group = new Group()
    const glowing = new MeshBasicMaterial({ color: new Color(6, 5.6, 4.6) })
    const beam = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending })
    beam.colorNode = vec3(0.5, 0.46, 0.36).mul(max(uv().x.oneMinus(), 0).pow(1.8)).mul(smoothstep(0.5, 0.05, uv().y.sub(0.5).abs())).mul(0.6)
    for (const z of [-0.62, 0.62]) {
      addMesh(group, new CircleGeometry(0.1, 14).rotateY(PI / 2), glowing, [2.27, 0.66, z]).castShadow = false
      addMesh(group, new PlaneGeometry(4.6, 1.5).rotateX(-PI / 2), beam, [4.6, 0.05, z]).castShadow = false
    }
    markDynamic(group)
    return group
  }

  const show = (yard: Readonly<Partial<Record<YardEvent, number>>>): void => {
    glare = 1
    spill.intensity = 0
    let windows = false
    if (building) building.soot.visible = false
    for (const [id, act] of acts) {
      const age = yard[id]
      act.object.visible = age !== undefined
      if (age === undefined) continue
      act.update(age)
      if (act.building) windows = true
    }
    if (building) building.object.visible = windows
    homes.visible = !windows
    lamp?.setLevel(glare)
  }

  const draw = (renderer: WebGPURenderer): void => {
    if (!scene) return
    const former = renderer.getClearColor(new Color())
    const formerAlpha = renderer.getClearAlpha()
    renderer.setClearColor(0x000000, 0)
    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    renderer.setClearColor(former, formerAlpha)
  }

  return {
    async prepare(renderer, events) {
      const fresh = [...new Set(events)].filter((id) => !acts.has(id))
      if (fresh.length === 0) return
      scene ??= build()
      for (const id of fresh) {
        const act = makers[id]()
        if (act.building && !building) {
          building = createBuilding(library)
          scene.add(building.object)
        }
        acts.set(id, act)
        scene.add(act.object)
      }
      // 途中で現れる物まで、一度ずつ映しておく。画面の外にある部品も、準備の間だけは描く（通り過ぎる電車の、後ろの部品など）
      const culled: Object3D[] = []
      for (const id of fresh) {
        acts.get(id)?.object.traverse((part) => {
          if (part.frustumCulled) culled.push(part)
          part.frustumCulled = false
        })
      }
      const takes = fresh.flatMap((id) => [TIMELINE.yard.show + 1.2, 70].map((age) => ({ [id]: age })))
      // シェーダーは並行して作る。1場面ずつ待つと、その分だけ延びる
      await Promise.all(takes.map((take) => {
        show(take)
        renderer.setRenderTarget(target)
        const compiled = renderer.compileAsync(scene as Scene, camera)
        renderer.setRenderTarget(null)
        return compiled
      }))
      for (const take of takes) {
        show(take)
        draw(renderer)
        await new Promise<void>((done) => requestAnimationFrame(() => done()))
      }
      for (const part of culled) part.frustumCulled = true
    },
    shoot(renderer, yard) {
      if (!scene || Object.keys(yard).length === 0 || frames++ % STAGE.every !== 0) return
      show(yard)
      draw(renderer)
    },
  }
}
