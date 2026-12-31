import {
  AdditiveBlending, BoxGeometry, CylinderGeometry, DoubleSide, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Object3D, PlaneGeometry, Quaternion,
  RepeatWrapping, Vector3,
} from 'three/webgpu'
import { float, positionGeometry, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { addMesh, clamp01, markDynamic, smooth, type Vec3 } from '../broadcast/kit.ts'
import { createFacedEnvelopes } from '../broadcast/models/balloons.ts'
import { createLettering } from '../broadcast/models/goods.ts'
import { brush } from '../broadcast/models/props.ts'
import { createPicture, createRandom } from '../broadcast/textures.ts'
import { FLATS } from './apartmentRear.ts'
import { roundedBox } from './shapes.ts'
import { createFixture, type Trace, type TraceHost, turnBetween } from './traceKit.ts'
import { createPuddle, HOME } from './traceThings.ts'

const { PI } = Math
/** 灯荘の敷地の中央 */
const YARD = { x: 78.4, z: 55.6 } as const

/** ANM-57: 町じゅうが停電している。街灯も自販機も遠くのビルも消え、204号室の窓だけに灯がある。二夜明けると、誰かがテレビを観ている */
export function createOutageTrace({ mood, tour }: TraceHost): Trace {
  return createFixture(() => ({ parts: [], stops: tour }), {
    same: true,
    show(stage) {
      if (stage > 0) Object.assign(mood, { power: false, home: stage === 1 ? 0.5 : 0.9 })
    },
  })
}

/** ANM-63: 真昼の道。青空なのに街灯はついたままで、誰もいない */
export function createNoonTrace({ mood, tour }: TraceHost): Trace {
  return createFixture(() => ({ parts: [], stops: tour }), {
    same: true,
    show(stage) {
      if (stage > 0) mood.noon = true
    },
  })
}

/** ANM-03: 南の空の下で、大きな穴が光っている。灰が、音もなく降り続ける。二夜明けると、穴は町のすぐ外まで来ている */
export function createImpactTrace({ scene, mood }: TraceHost): Trace {
  /** 穴の光と煙。[位置, 幅] */
  const spots = [null, { at: [30, -6, 420], wide: 300 }, { at: [50, -8, 250], wide: 300 }] as const
  const ember = uniform(1)
  /** 降る灰。周りの箱の中だけを、繰り返し使う */
  const ASH = { count: 460, box: [13, 7, 13], fall: 0.42 } as const
  let flakes: InstancedMesh | null = null
  const seeds: { at: Vec3; turn: Euler; size: number }[] = []
  const [pose, turn, size, at] = [new Matrix4(), new Quaternion(), new Vector3(), new Vector3()]
  const wrap = (v: number, wide: number): number => ((v % wide) + wide) % wide
  const drift = (x: number, z: number, clock: number, eye: number): void => {
    if (!flakes) return
    const [w, h, d] = ASH.box
    seeds.forEach((seed, i) => {
      const sway = Math.sin(clock * 0.7 + i) * 0.25
      at.set(x - w / 2 + wrap(seed.at[0] + sway + clock * 0.16 - x + w / 2, w), eye - 1.6 + wrap(seed.at[1] - clock * ASH.fall * (0.7 + seed.size * 12), h), z - d / 2 + wrap(seed.at[2] + clock * 0.1 - z + d / 2, d))
      seed.turn.x += 0.012
      // 目の前に来たものは、大きな板に見えるので消す
      const near = Math.hypot(at.x - x, at.z - z)
      flakes?.setMatrixAt(i, pose.compose(at, turn.setFromEuler(seed.turn), size.setScalar(seed.size * smooth(0.7, 1.6, near))))
    })
    flakes.instanceMatrix.needsUpdate = true
  }
  const level = (x: number, z: number): number => (x > HOME.x + FLATS.stairs.left - 1 && z < HOME.z + FLATS.stairs.foot ? FLATS.floor : 0)
  let [column, light]: (ReturnType<typeof createPicture> | null)[] = [null, null]
  return createFixture((stage) => {
    column ??= createPicture(1024, 768, 31, (ctx, w, h, random) => {
      ctx.clearRect(0, 0, w, h)
      // 下は細く、上で大きく広がって流される煙。下ほど、穴の火に照らされる
      for (let i = 0; i < 520; i++) {
        const up = random() ** 0.8
        const spread = 60 + up ** 1.5 * 300
        const x = w * 0.46 + up ** 2 * 190 + (random() + random() - 1) * spread
        const y = h * 0.965 - up * h * 0.86
        const r = 18 + up * 74 * (0.5 + random() * 0.7)
        const heat = Math.max(0, 1 - up * 1.9) * (0.4 + random() * 0.6)
        const g = ctx.createRadialGradient(x, y - r * 0.2, 0, x, y, r)
        const tone = `${Math.round(24 + heat * 150)}, ${Math.round(24 + heat * 38)}, ${Math.round(32 + heat * 2)}`
        g.addColorStop(0, `rgba(${tone}, ${0.34 * (1 - up * 0.45)})`)
        g.addColorStop(1, `rgba(${tone}, 0)`)
        ctx.fillStyle = g
        ctx.fillRect(x - r, y - r, r * 2, r * 2)
      }
    })
    light ??= createPicture(1024, 256, 32, (ctx, w, h, random) => {
      ctx.fillStyle = '#000000'
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      ctx.save()
      ctx.translate(w / 2, h * 0.86)
      ctx.scale(1, 0.42)
      const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.5)
      for (const [stop, tone] of [[0, '#ffb070'], [0.12, '#d8481a'], [0.35, '#4a1006'], [1, '#000000']] as const) halo.addColorStop(stop, tone)
      ctx.fillStyle = halo
      ctx.fillRect(-w, -w, w * 2, w * 2)
      ctx.restore()
      // 穴の縁。めくれ上がった地面が、影になって並ぶ
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = '#fff0c0'
      ctx.beginPath()
      ctx.ellipse(w / 2, h * 0.845, w * 0.15, h * 0.034, 0, 0, PI * 2)
      ctx.fill()
      ctx.fillStyle = '#000000'
      ctx.beginPath()
      ctx.moveTo(w * 0.28, h)
      for (let i = 0; i <= 40; i++) {
        const t = i / 40
        ctx.lineTo(w * (0.28 + t * 0.44), h * (0.9 - 0.03 * Math.sin(PI * t) - (random() * 0.05 + 0.01) * Math.sin(PI * t)))
      }
      ctx.lineTo(w * 0.72, h)
      ctx.fill()
    })
    const spot = spots[stage as 1 | 2]
    const far = new Group()
    const smoke = new MeshBasicNodeMaterial({ map: column, transparent: true, depthWrite: false, fog: false })
    const burning = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: AdditiveBlending })
    burning.colorNode = texture(light, uv()).rgb.mul(ember).mul(stage === 1 ? 1.3 : 1.9)
    const { at: [x, y, z], wide } = spot
    addMesh(far, new PlaneGeometry(wide * 1.7, wide * 0.42), burning, [x, y + wide * 0.17, z + 3], [0, PI, 0])
    addMesh(far, new PlaneGeometry(wide, wide * 0.75), smoke, [x, y + wide * 0.36, z], [0, PI, 0])
    for (const part of far.children) {
      part.renderOrder = 1
      part.castShadow = part.receiveShadow = false
    }
    const parts: { parent: Object3D; object: Object3D }[] = [{ parent: scene, object: far }]
    if (!flakes) {
      const random = createRandom(33)
      const flake = new PlaneGeometry(1, 0.7)
      flakes = new InstancedMesh(flake, new MeshBasicMaterial({ color: 0x807a74, side: DoubleSide }), ASH.count)
      for (let i = 0; i < ASH.count; i++) seeds.push({ at: [random() * 60, random() * 60, random() * 60], turn: new Euler(random() * 6, random() * 6, random() * 6), size: 0.008 + random() ** 2 * 0.017 })
      flakes.frustumCulled = false
      flakes.castShadow = false
      markDynamic(flakes)
      scene.add(flakes)
    }
    return { parts, stops: [{ x: 0, z: 0, yaw: PI }, { x: 44, z: 40, yaw: PI }] }
  }, {
    show(stage) {
      if (flakes) flakes.visible = stage > 0
      if (stage > 0) mood.blaze = stage === 1 ? 0.045 : 0.16
    },
    update({ x, z, clock }) {
      ember.value = 0.86 + 0.14 * Math.sin(clock * 1.3) * Math.sin(clock * 2.9)
      drift(x, z, clock, level(x, z) + 1.56)
    },
  })
}

/** ANM-53: 空いっぱいに、同じ顔の気球が浮いている。どれも、歩く人のほうを向く */
export function createBalloonsTrace({ scene }: TraceHost): Trace {
  interface Swarm {
    meshes: InstancedMesh[]
    spots: { at: Vec3; size: number; yaw: number; phase: number; mesh: number; index: number }[]
  }
  const swarms: Swarm[] = []
  const place = new Object3D()
  const face = (swarm: Swarm, x: number, z: number, clock: number, ease: number): void => {
    for (const spot of swarm.spots) {
      const [px, py, pz] = spot.at
      const wanted = Math.atan2(x - px, z - pz)
      spot.yaw += turnBetween(spot.yaw, wanted) * ease
      place.position.set(px, py + Math.sin(clock * 0.25 + spot.phase) * 0.8, pz)
      // 顔が見えるよう、少しうつむく
      place.rotation.set(0.28, spot.yaw, Math.sin(clock * 0.2 + spot.phase) * 0.03, 'YXZ')
      place.scale.setScalar(spot.size)
      place.updateMatrix()
      swarm.meshes[spot.mesh].setMatrixAt(spot.index, place.matrix)
    }
    for (const mesh of swarm.meshes) mesh.instanceMatrix.needsUpdate = true
  }
  let cloth: ReturnType<typeof createFacedEnvelopes> | null = null
  return createFixture((stage) => {
    cloth ??= createFacedEnvelopes()
    const { geometry, materials } = cloth
    const random = createRandom(530 + stage)
    const count = stage === 1 ? 16 : 46
    const spots: Swarm['spots'] = []
    // 道の先の空に、必ず見えるもの。残りは、町の上へ散らす
    const sure: Vec3[] = stage === 1
      ? [[2, 10, -72], [-7, 9, 104], [16, 14, 112], [40, 10, 118], [62, 16, 124], [104, 9, 44], [112, 11, 68], [30, 12, -30]]
      : [[2, 6, -58], [-14, 14, -74], [-9, 8, 92], [9, 13, 100], [38, 7, 104], [54, 12, 112], [44, 26, 96], [106, 7, 62], [100, 10, 40], [66, 11, 18], [84, 9, 14], [22, 13, 66], [64, 9, 92], [24, 9, 0]]
    for (let i = 0; spots.length < count && i < 900; i++) {
      const at: Vec3 = sure[i] ?? [-70 + random() * 210, 12 + random() * 30, -80 + random() * 210]
      if (spots.some(({ at: [x, y, z] }) => Math.hypot(x - at[0], (y - at[1]) * 1.4, z - at[2]) < 17)) continue
      const mesh = spots.length % 2
      spots.push({ at, size: 0.72 + random() * 0.4, yaw: random() * 6, phase: random() * 6, mesh, index: Math.floor(spots.length / 2) })
    }
    const meshes = materials.map((material, i) => {
      // 夜の町の上なので、火の消えかけた明るさにする
      material.emissiveIntensity = 0.13
      material.fog = false
      const mesh = new InstancedMesh(geometry, material, Math.max(1, spots.filter((spot) => spot.mesh === i).length))
      mesh.frustumCulled = false
      mesh.castShadow = mesh.receiveShadow = false
      return mesh
    })
    const swarm = { meshes, spots }
    swarms[stage] = swarm
    // かごと、つなぐ綱
    const [basket, rope] = [new MeshStandardNodeMaterial({ color: 0x3a2a1a, roughness: 0.9 }), new MeshStandardNodeMaterial({ color: 0x14100c, roughness: 0.9 })]
    const hung = new Group()
    for (const { at: [x, y, z], size } of spots) {
      addMesh(hung, new BoxGeometry(1.5 * size, 1.1 * size, 1.5 * size), basket, [x, y + 0.6 * size, z])
      for (const s of [-1, 1]) addMesh(hung, new CylinderGeometry(0.03, 0.03, 2.4 * size, 4), rope, [x + s * 0.7 * size, y + 2.3 * size, z])
    }
    hung.traverse((part) => {
      part.castShadow = false
    })
    face(swarm, 0, 0, 0, 1)
    return {
      parts: [...meshes.map((object) => ({ parent: scene as Object3D, object: object as Object3D })), { parent: scene, object: hung }],
      stops: [{ x: 0, z: 0, yaw: PI }, { x: 44, z: 40, yaw: PI }],
    }
  }, {
    show(stage) {
      if (swarms[stage]) face(swarms[stage], 0, 0, 0, 1)
    },
    update({ x, z, clock, delta }, stage) {
      face(swarms[stage], x, z, clock, Math.min(1, delta * 1.6))
    },
  })
}

/** ANM-94: 灯荘の周りを、渦の壁が囲んで回っている。中へ入ると、風がぴたりと止む。二夜明けると、壁は建物のすぐ外まで縮んでいる */
export function createStormTrace({ scene }: TraceHost): Trace {
  const clock = uniform(0)
  const radii = [0, 17.6, 14.4] as const
  let papers: InstancedMesh[] = []
  let scraps: { a: number; y: number; r: number; speed: number; spin: number }[] = []
  let nextGust = 0
  let inside = false
  const place = new Object3D()
  const blow = (stage: number, t: number): void => {
    const mesh = papers[stage]
    if (!mesh) return
    scraps.forEach(({ a, y, r, speed, spin }, i) => {
      const turn = a - t * speed
      place.position.set(YARD.x + Math.cos(turn) * (radii[stage as 1 | 2] + r), y + Math.sin(t * 1.7 + i) * 0.5, YARD.z + Math.sin(turn) * (radii[stage as 1 | 2] + r))
      place.rotation.set(t * spin, turn, t * spin * 0.7)
      place.updateMatrix()
      mesh.setMatrixAt(i, place.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
  }
  let streaks: ReturnType<typeof createPicture> | null = null
  return createFixture((stage) => {
    // 横へ長く引き伸ばされた、雲と砂の筋
    streaks ??= createPicture(1024, 512, 94, (ctx, w, h, random) => {
      ctx.fillStyle = '#4a4a4a'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 1500; i++) {
        const [x, y, long, thick] = [random() * w, random() * h, 60 + random() ** 2 * 420, 1 + random() ** 3 * 15]
        const tone = Math.round(random() * 255)
        ctx.strokeStyle = `rgba(${tone}, ${tone}, ${tone}, ${0.05 + random() * 0.14})`
        ctx.lineWidth = thick
        ctx.lineCap = 'round'
        for (const shift of [-w, 0]) {
          ctx.beginPath()
          ctx.moveTo(x + shift, y)
          ctx.quadraticCurveTo(x + shift + long / 2, y - 16, x + shift + long, y - 30)
          ctx.stroke()
        }
      }
    })
    streaks.wrapS = streaks.wrapT = RepeatWrapping
    const walls = new Group()
    const radius = radii[stage as 1 | 2]
    const high = 34
    for (const [i, [grow, speed, repeat, strength]] of ([[0, 0.052, 3, 0.94], [1.5, 0.031, 2, 0.8]] as const).entries()) {
      const wind = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false })
      const p = uv()
      const [slow, fast] = [
        texture(streaks, vec2(p.x.mul(repeat).add(clock.mul(speed)), p.y.mul(1.1).add(i * 0.37))).r,
        texture(streaks, vec2(p.x.mul(repeat * 2).add(clock.mul(speed * 2.3)), p.y.mul(2.7).sub(clock.mul(0.05)))).r,
      ]
      // 絵の濃淡は、暗い側に寄っているので広げる
      const thick = slow.mul(0.62).add(fast.mul(0.38)).pow(0.45)
      // 地面の近くは砂を巻いて明るく、上は夜へ溶ける
      const y = positionGeometry.y.add(high / 2)
      wind.colorNode = vec3(0.105, 0.11, 0.125).mul(smoothstep(0.2, 0.75, thick).mul(1.15).add(0.12)).mul(smoothstep(high, 0, y).mul(1.15).add(0.2))
      wind.opacityNode = smoothstep(0.18, 0.5, thick).mul(strength).mul(smoothstep(high, high * 0.35, y)).mul(smoothstep(float(-0.05), 0.7, y))
      // 渦は、上ほど広がる
      const wall = new Mesh(new CylinderGeometry(radius * 1.5 + grow, radius + grow, high, 72, 8, true), wind)
      wall.position.set(YARD.x, high / 2, YARD.z)
      wall.renderOrder = 4 + i
      wall.castShadow = wall.receiveShadow = false
      wall.frustumCulled = false
      walls.add(wall)
    }
    const random = createRandom(941)
    scraps = Array.from({ length: 90 }, () => ({ a: random() * PI * 2, y: 0.3 + random() ** 1.5 * 9, r: random() * 1.6 - 0.2, speed: 0.55 + random() * 0.4, spin: 2 + random() * 5 }))
    const mesh = new InstancedMesh(new PlaneGeometry(0.21, 0.28), new MeshStandardNodeMaterial({ color: 0x9a968a, roughness: 0.95, side: DoubleSide }), scraps.length)
    mesh.frustumCulled = false
    mesh.castShadow = false
    papers[stage] = mesh
    blow(stage, 0)
    return { parts: [{ parent: scene, object: walls }, { parent: scene, object: mesh }], stops: [{ x: 46, z: 63, yaw: -PI / 2 }, { x: 74, z: 61, yaw: 0 }] }
  }, {
    show() {
      nextGust = 0
      inside = false
    },
    update(view, stage) {
      clock.value = view.clock
      blow(stage, view.clock)
      const radius = radii[stage as 1 | 2]
      const off = view.away(YARD.x, YARD.z) - radius
      // 壁を越える瞬間に、ひときわ大きく吹いて、中では止む
      const now = off < 0
      if (now !== inside && view.distance > 0) {
        inside = now
        view.cue('gust', YARD.x, YARD.z, 1)
        nextGust = view.clock + 1.5
      }
      if (off < 0 || view.clock < nextGust) return
      nextGust = view.clock + 1.15
      const level = clamp01(1 - off / 34) ** 1.3
      if (level > 0.02) view.cue('gust', YARD.x, YARD.z, level * 0.6)
    },
  })
}

/** ANM-52: 人のいる灯が、どこにもない。町の入り口の看板は「人口 1人」で、コンビニのレジには弁当が1つだけ残っている。二夜明けると、0人になる */
export function createEmptyTrace({ town, mood, tour }: TraceHost): Trace {
  return createFixture((stage) => {
    const [matte, steel] = [brush(0.75), brush(0.4, 0.5)]
    const board = new Group()
    for (const s of [-1, 1]) steel(board, new CylinderGeometry(0.045, 0.045, 2.7, 10), 0x7c8284, [s * 0.92, 1.35, -0.04])
    matte(board, roundedBox([2.4, 1.28, 0.05], 0.012), 0x5a6062, [0, 1.95, 0])
    // 人口の行だけ、上から貼り替えてある
    const paper = (size: readonly [number, number], ground: string, ink: string, lines: readonly string[]): MeshStandardNodeMaterial => new MeshStandardNodeMaterial({ map: createLettering(size, ground, ink, lines), roughness: 0.7 })
    addMesh(board, new PlaneGeometry(2.3, 0.52), paper([2.3, 0.52], '#1c4a5c', '#c4c8c4', ['ようこそ 灯ノ原市へ']), [0, 2.29, 0.027])
    addMesh(board, new PlaneGeometry(2.3, 0.62), paper([2.3, 0.62], '#b4b4a8', '#1a2022', [`人口　${stage === 1 ? 1 : 0}人`]), [0, 1.68, 0.027])
    board.position.set(-5.4, 0, -3.35)
    board.rotation.y = -PI / 2 + 0.45

    // レジの台と、弁当の入った袋
    const till = new Group()
    matte(till, roundedBox([1.9, 0.94, 0.62], 0.02), 0x8c8a80, [0, 0.47, 0])
    matte(till, roundedBox([1.98, 0.04, 0.7], 0.012), 0x5c5a54, [0, 0.96, 0])
    matte(till, roundedBox([0.4, 0.1, 0.38], 0.02), 0x24282a, [-0.55, 1.03, 0])
    matte(till, roundedBox([0.34, 0.26, 0.03], 0.01), 0x1a1e20, [-0.55, 1.25, 0.05], [-0.25, 0, 0])
    steel(till, roundedBox([0.29, 0.055, 0.21], 0.02), 0x1c1a18, [0.32, 1.012, 0.08], [0, 0.12, 0])
    matte(till, roundedBox([0.272, 0.012, 0.192], 0.004), 0xb8b2a0, [0.32, 1.044, 0.08], [0, 0.12, 0])
    for (const [x, z, w, d, tone] of [[0.25, 0.05, 0.12, 0.15, 0xc8c4b8], [0.38, 0.03, 0.09, 0.07, 0xa0522c], [0.39, 0.12, 0.08, 0.06, 0x5c7a34]] as const) matte(till, roundedBox([w, 0.014, d], 0.005), tone, [x, 1.053, z + 0.02], [0, 0.12, 0])
    till.position.set(-29.6, 0.03, 5.5)
    till.rotation.y = PI
    return { parts: [{ parent: town.west, object: board }, { parent: town.west, object: till }], stops: stage === 1 ? tour : [] }
  }, {
    show(stage) {
      if (stage > 0) mood.empty = true
    },
  })
}

/** ANM-06: 町じゅうの壁に、赤い水の引いた跡がある。二夜明けると、跡は背より高い */
export function createTideTrace({ mood, scene, tour }: TraceHost): Trace {
  let nextDrip = 0
  const drops = [[-3.4, 12.3], [3.6, 25], [18, 28.6], [41.3, 40.2], [46.9, 52.4], [58, 60.2], [72.2, 58.4]] as [number, number][]
  return createFixture(() => {
    // 引き残った、浅い水。つやを強くすると、空を映して、赤ではなく薄紫に見える
    const water = new MeshStandardNodeMaterial({ color: 0x340604, roughness: 0.62, transparent: true, opacity: 0.8, depthWrite: false })
    const pools = new Group()
    const random = createRandom(6)
    for (const [x, z] of [...drops, [-22, 1.8], [-8, -1.6], [1, 20], [9, 33.6], [28, 31], [45, 34], [43, 58], [51, 64], [65, 62.2]] as const) {
      const pool = createPuddle(water, 1.2 + random() * 1.6, 0.8 + random() * 1.1, x)
      pool.position.set(x, 0.026, z)
      pool.rotation.y = random() * 3
      pools.add(pool)
    }
    return { parts: [{ parent: scene, object: pools }], stops: tour }
  }, {
    same: true,
    show(stage) {
      nextDrip = 0
      if (stage > 0) mood.flood = stage === 1 ? 1.12 : 2.05
    },
    update(view) {
      if (view.clock < nextDrip) return
      nextDrip = view.clock + 0.5 + Math.random() * 0.9
      const near = [...drops].sort((a, b) => view.away(...a) - view.away(...b))[0]
      const away = view.away(...near)
      if (away < 9) view.cue('drip', ...near, (1 - away / 9) * 0.8)
    },
  })
}

/** ANM-14: 店の看板・町名の札・灯荘の札と表札が、すべて黒く塗りつぶされている */
export function createInkTrace({ mood, town, tour }: TraceHost): Trace {
  return createFixture(() => {
    const ink = new MeshStandardNodeMaterial({ color: 0x030303, roughness: 0.5 })
    const random = createRandom(14)
    const strips: { parent: Object3D; object: Object3D }[] = []
    /** 札の面のすぐ前へ、刷毛で引いた帯を重ねる。upright は、縦に塗るか */
    const smear = (parent: Object3D, [x, y, z]: Vec3, [w, h]: readonly [number, number], turn: number, upright = false): void => {
      const strip = new Group()
      for (let i = 0; i < 4; i++) {
        const [a, b] = upright ? [w / 4, h * (0.93 + random() * 0.08)] : [w * (0.93 + random() * 0.08), h / 3.4]
        addMesh(strip, new PlaneGeometry(a * 1.12, b), ink, upright ? [(i - 1.5) * (w / 4), (random() - 0.5) * h * 0.04, i * 0.0004] : [(random() - 0.5) * w * 0.05, (i - 1.5) * (h / 4), i * 0.0004]).castShadow = false
      }
      strip.position.set(x, y, z)
      strip.rotation.y = turn
      strips.push({ parent, object: strip })
    }
    // 電柱の町名の札
    for (const [parent, x, z, turn] of [[town.laneNorth, 47.1, 28.4, 0], [town.laneSouth, 47.1, 40.2, PI], [town.laneSouth, 40.8, 52, PI], [town.deadEnd, 57, 65.9, PI]] as const) smear(parent, [x, 1.36, z + Math.cos(turn) * 0.176], [0.128, 0.53], turn, true)
    // 灯荘の名前と住所、2階の表札
    smear(town.deadEnd, [HOME.x - 3.7, 2.62, HOME.z + 0.075], [1.42, 0.34], 0)
    smear(town.deadEnd, [HOME.x - 3.29, 2.2, HOME.z + 0.075], [0.84, 0.15], 0)
    // 郵便受けの名札。204 だけは、読めるまま残る
    const boxes = new Group()
    for (let i = 0; i < 7; i++) smear(boxes, [-0.485 + (i % 4) * 0.31, i < 4 ? 1.07 : 1.37, 0.1435], [0.166, 0.066], 0)
    boxes.add(...strips.splice(-7).map(({ object }) => object))
    boxes.position.set(HOME.x + FLATS.stairs.left - 0.62, 0, HOME.z + 1.5)
    boxes.rotation.y = 0.75
    strips.push({ parent: town.deadEnd, object: boxes })
    return { parts: strips, stops: tour }
  }, {
    same: true,
    show(stage) {
      if (stage > 0) mood.inked = true
    },
  })
}
