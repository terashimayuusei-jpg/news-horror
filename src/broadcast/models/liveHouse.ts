import { AdditiveBlending, CapsuleGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Quaternion, SphereGeometry, Vector3 } from 'three/webgpu'
import { sheet, pipe, roundedBox, turned } from '../../scene/shapes.ts'
import { addMesh, glow, loft, markDynamic, mergeStatic, type Ring, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { brush, tinted } from './props.ts'

/** 舞台の床の高さと、前の縁の位置（Z）・客席の床 */
export const LIVE = { stage: 1.3, edge: -6 } as const
const TINTS = [0xff4fa0, 0x4f8cff, 0xffb84a] as const

export interface LiveStage {
  object: Group
  update(time: number): void
}

/** 大きな会場の舞台。奥の画面・骨組み・左右の画面と音響、上で首を振る光の筋。 */
export function createLiveStage(library: SurfaceLibrary): LiveStage {
  const object = new Group()
  const [matte, metal] = [brush(0.75), brush(0.32, 0.7)]
  const { stage, edge } = LIVE
  addMesh(object, worldBox(26, stage, 9, 2), library.material('paintedMetal', 0x20222a, 0.2), [0, stage / 2, edge - 4.5])
  for (let i = 0; i < 26; i++) matte(object, roundedBox([0.97, stage - 0.16, 0.05], 0.01), 0x262832, [-12.5 + i, stage / 2 - 0.02, edge + 0.03])
  // 客席へ延びた花道
  addMesh(object, worldBox(2.2, stage, 5, 2), library.material('paintedMetal', 0x20222a, 0.2), [0, stage / 2, edge + 2.5])
  for (const s of [-1, 1]) addMesh(object, worldBox(0.05, 0.05, 5), glow(0x5c9cff, 1.6), [s * 1.1, stage, edge + 2.5]).castShadow = false
  addMesh(object, worldBox(26, 0.05, 0.05), glow(0xff5cae, 1.4), [0, stage, edge + 0.05]).castShadow = false
  const picture = createPicture(1280, 400, 601, (ctx, w, h, roll) => {
    const wash = ctx.createLinearGradient(0, 0, w, h)
    for (const [at, tone] of [[0, '#1b1a6a'], [0.35, '#7a1f86'], [0.65, '#a02c70'], [1, '#134a86']] as const) wash.addColorStop(at, tone)
    ctx.fillStyle = wash
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 26; i++) {
      ctx.strokeStyle = `rgba(255, 214, 246, ${0.08 + roll() * 0.22})`
      ctx.lineWidth = 3 + roll() * 12
      ctx.beginPath()
      const y = roll() * h
      ctx.moveTo(0, y)
      ctx.bezierCurveTo(w * 0.3, y - 160 + roll() * 320, w * 0.65, y - 160 + roll() * 320, w, roll() * h)
      ctx.stroke()
    }
    for (let i = 0; i < 130; i++) {
      ctx.fillStyle = `rgba(255, 232, 252, ${0.15 + roll() * 0.5})`
      ctx.beginPath()
      ctx.arc(roll() * w, roll() * h, 1 + roll() ** 3 * 13, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)'
    for (let x = 0; x < w; x += 6) ctx.fillRect(x, 0, 2, h)
    for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 2)
  })
  addMesh(object, new PlaneGeometry(17, 5.3), glow(0xffffff, 0.8, picture), [0, stage + 3.6, edge - 8.4]).castShadow = false
  const side = createPicture(400, 640, 602, (ctx, w, h) => {
    const wash = ctx.createLinearGradient(0, 0, 0, h)
    wash.addColorStop(0, '#2a1a6a')
    wash.addColorStop(1, '#8a2470')
    ctx.fillStyle = wash
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#c8bcd8'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '900 118px "Noto Sans JP", "BIZ UDPGothic", sans-serif'
    ctx.fillText('LIVE', w / 2, h * 0.42, w * 0.86)
    ctx.font = '900 58px "Noto Sans JP", "BIZ UDPGothic", sans-serif'
    ctx.fillText('年末スペシャル', w / 2, h * 0.58, w * 0.86)
  })
  const sideGlow = glow(0xffffff, 0.6, side)
  for (const s of [-1, 1]) {
    addMesh(object, new PlaneGeometry(3.2, 5.1), sideGlow, [s * 11, stage + 3.5, edge - 3], [0, -s * 0.22, 0]).castShadow = false
    for (let k = 0; k < 8; k++) matte(object, roundedBox([1.3, 0.5, 0.7], 0.03), 0x17181d, [s * 8.2, 8.4 - k * 0.53, edge + 0.4 + k * k * 0.012], [k * 0.05, 0, 0])
  }
  // 太鼓・鍵盤と、並んだ音響装置
  matte(object, roundedBox([3, 0.4, 2.2], 0.02), 0x24252c, [0, stage + 0.2, edge - 6])
  for (const [x, y, z, r, h, lying] of [[0, 0.75, -5.6, 0.34, 0.44, true], [-0.72, 0.7, -5.8, 0.24, 0.42, false], [0.74, 0.7, -5.8, 0.24, 0.42, false], [-0.24, 1.24, -5.8, 0.17, 0.22, false], [0.24, 1.24, -5.8, 0.17, 0.22, false]] as const) {
    matte(object, new CylinderGeometry(r, r, h, 28), (_, py) => new Color(Math.abs(py) > h * 0.47 ? 0xb8b4aa : 0x7a1c2a), [x, stage + y, edge + z], [lying ? Math.PI / 2 : 0.12, 0, 0])
  }
  for (const [x, y, tilt] of [[-1, 1.6, 0.2], [0.98, 1.7, -0.2], [1.2, 1.2, 0]] as const) {
    metal(object, turned([[0, 0.03], [0.05, 0.024], [0.28, -0.006], [0, 0]], 30), 0xb08c3c, [x, stage + y, edge - 6], [0.12, 0, tilt])
    metal(object, new CylinderGeometry(0.012, 0.012, y - 0.3, 6), 0x8c9094, [x, stage + 0.3 + (y - 0.3) / 2, edge - 6])
  }
  for (const x of [-4.2, -3, 3, 4.2]) {
    matte(object, roundedBox([1.1, 1.5, 0.5], 0.03), 0x1c1d22, [x, stage + 0.75, edge - 5.8])
    matte(object, worldBox(0.98, 0.96, 0.01), 0x3c3a3e, [x, stage + 0.6, edge - 5.545])
  }
  for (const x of [-5.4, -2.6, 2.6, 5.4]) matte(object, roundedBox([0.8, 0.4, 0.46], 0.03), 0x191a1f, [x, stage + 0.16, edge - 0.6], [-0.5, 0, 0])
  // 骨組みと灯
  for (const z of [-1, -5]) {
    for (const [dy, dz] of [[0, 0], [0.4, -0.22], [0.4, 0.22]] as const) metal(object, new CylinderGeometry(0.045, 0.045, 25, 8).rotateZ(Math.PI / 2), 0x7c8086, [0, 9 + dy, edge + z + dz])
    for (let i = 0; i < 50; i++) metal(object, new CylinderGeometry(0.022, 0.022, 0.62, 5), 0x7c8086, [-12.2 + i * 0.5, 9.2, edge + z + (i % 2 ? 0.1 : -0.1)], [0, 0, i % 2 ? 0.75 : -0.75])
  }
  mergeStatic(object)

  const beam = new MeshBasicNodeMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, side: DoubleSide })
  const heads = Array.from({ length: 12 }, (_, i) => {
    const head = markDynamic(new Group())
    const tint = TINTS[(i + Math.floor(i / 6)) % 3]
    const shaft = new Mesh(tinted(new CylinderGeometry(0.16, 1.5, 9.5, 24, 6, true).translate(0, -4.75, 0), (_x, y) => new Color(tint).multiplyScalar(0.1 * (1 + y / 9.5) ** 1.4)), beam)
    const bulb = new Mesh(new CircleGeometry(0.17, 18).rotateX(Math.PI / 2), glow(tint, 3))
    head.add(shaft, bulb)
    head.position.set(-10 + (i % 6) * 4, 8.95, edge + (i < 6 ? -1 : -5))
    object.add(head)
    return head
  })
  return {
    object,
    update(time) {
      for (const [i, head] of heads.entries()) {
        head.rotation.x = (i < 6 ? -0.34 : 0.1) + Math.sin(time * 0.8 + i * 0.7) * 0.22
        head.rotation.z = Math.sin(time * 0.62 + i * 1.3) * 0.34
      }
    },
  }
}

export interface Singer {
  object: Group
  update(time: number): void
}

/** 後ろから照らされて、影になった歌手。片手でマイクを持ち、もう一方の手を客席へ上げる。原点は足元で、正面は +Z。 */
export function createSinger(): Singer {
  const object = markDynamic(new Group())
  const [cloth, hair, skin] = [brush(0.42, 0.25), brush(0.72), brush(0.6)]
  const ring = (y: number, rx: number, rz: number, z = 0): Ring => ({ center: [0, y, z], rx, rz })
  const spark = createRandom(611)
  cloth(object, loft([ring(0.02, 0.36, 0.34), ring(0.3, 0.29, 0.27), ring(0.7, 0.19, 0.165), ring(0.94, 0.165, 0.13), ring(1.06, 0.122, 0.096), ring(1.24, 0.155, 0.11), ring(1.36, 0.168, 0.085), ring(1.42, 0.07, 0.06)], 0.3, 0.012, 48), () => new Color(0x5c6c9c).multiplyScalar(0.55 + spark() * 0.9))
  skin(object, new CylinderGeometry(0.045, 0.052, 0.12, 18), 0x9c7058, [0, 1.46, 0])
  skin(object, new SphereGeometry(1, 28, 20).scale(0.082, 0.108, 0.092), 0x9c7058, [0, 1.6, 0.01])
  // 肩より下まで垂れた髪
  // 頭頂から毛先まで1枚の面で作り、細い筋は、起伏と色のむらで見せる
  const streak = (u: number): number => Math.sin(u * 61) * 0.5 + Math.sin(u * 143 + 1) * 0.3 + Math.sin(u * 311 + 2) * 0.2
  hair(object, sheet(220, 44, [1, 1], 1, (u, v) => {
    const a = Math.PI + (u - 0.5) * 3.9
    const down = 1 - v
    // 上の3割は頭の丸み、その下は肩へ流れて、毛先ですぼむ
    const crown = Math.min(1, down / 0.3)
    const swell = down < 0.3 ? Math.sin((crown * Math.PI) / 2) : 1 + Math.sin(Math.min(1, (down - 0.3) / 0.62) * Math.PI) * 0.34 - Math.max(0, down - 0.86) * 1.6
    const r = 0.104 * swell * (1 + streak(u) * 0.035 * Math.min(1, down * 3))
    const y = down < 0.3 ? 1.738 - (1 - Math.cos((crown * Math.PI) / 2)) * 0.118 : 1.62 - ((down - 0.3) / 0.7) * (0.5 + streak(u * 0.37) * 0.035)
    return [Math.sin(a) * r, y, Math.cos(a) * r * 1.02 - 0.014 - Math.max(0, down - 0.3) * 0.02]
  }), (x, y, z) => new Color(0x4a3026).multiplyScalar(0.72 + 0.4 * (streak(Math.atan2(-x, -(z + 0.014)) / 3.9 + 0.5) * 0.5 + 0.5) + 0.18 * Math.exp(-(((y - 1.66) / 0.03) ** 2))))
  // マイクを持つ右腕
  skin(object, pipe([[-0.155, 1.34, 0], [-0.25, 1.16, 0.06], [-0.2, 1.2, 0.17], [-0.075, 1.44, 0.17]], 0.031, 24, 12), 0x9c7058)
  hair(object, new CapsuleGeometry(0.017, 0.12, 4, 12), 0x18181a, [-0.045, 1.49, 0.16], [0.5, 0, -0.5])
  hair(object, new SphereGeometry(0.03, 14, 10), 0x5a5c60, [-0.012, 1.555, 0.125])
  mergeStatic(object)
  const arm = markDynamic(new Group())
  skin(arm, pipe([[0, 0, 0], [0.13, 0.13, 0.05], [0.2, 0.32, 0.1], [0.22, 0.42, 0.12]], 0.03, 24, 12), 0x9c7058)
  skin(arm, new SphereGeometry(1, 14, 10).scale(0.022, 0.05, 0.036), 0x9c7058, [0.225, 0.47, 0.125], [0.2, 0, -0.1])
  mergeStatic(arm)
  arm.position.set(0.15, 1.35, 0)
  object.add(arm)
  return {
    object,
    update(time) {
      object.rotation.z = Math.sin(time * 1.9) * 0.025
      object.rotation.y = Math.sin(time * 0.6) * 0.22
      arm.rotation.z = -0.1 + Math.sin(time * 1.9) * 0.18
    },
  }
}

export interface LiveCrowd {
  object: Group
  update(time: number): void
}

/** 色とりどりの棒を振る客席。同じ形をまとめて描き、棒と腕だけを揃って揺らす。 */
export function createLiveCrowd(places: readonly Vec3[], seed: number): LiveCrowd {
  const object = markDynamic(new Group())
  const random = createRandom(seed)
  const matte = brush(0.85)
  const body = new Group()
  // 何百人も並ぶので、頭と肩の輪郭だけを、少ない面で作る
  matte(body, new SphereGeometry(0.115, 9, 7).scale(0.92, 1.12, 1), 0x14100f, [0, 1.56, 0])
  matte(body, turned([[0.21, 0.7], [0.25, 1.16], [0.22, 1.32], [0.09, 1.4], [0.05, 1.47]], 9).scale(1, 1, 0.55), 0x20202a)
  mergeStatic(body)
  const [first] = body.children
  if (!(first instanceof Mesh)) throw new Error('客の形がまとまっていない')
  const people = new InstancedMesh(first.geometry, first.material, places.length)
  const armShape = new Group()
  matte(armShape, pipe([[0, 0, 0], [0.05, 0.2, -0.06], [0.03, 0.46, -0.08]], 0.038, 4, 5), 0x20202a)
  matte(armShape, new SphereGeometry(0.045, 6, 4), 0x7a5a48, [0.03, 0.49, -0.08])
  mergeStatic(armShape)
  const [limb] = armShape.children
  if (!(limb instanceof Mesh)) throw new Error('腕の形がまとまっていない')
  const holders = places.map(([x, y, z], i) => ({ x, y, z, size: 0.94 + random() * 0.12, side: random() < 0.5 ? -1 : 1, late: random() * 0.5, tone: Math.floor(random() * 3), i }))
  const arms = new InstancedMesh(limb.geometry, limb.material, places.length)
  const sticks = TINTS.map((tint, tone) => ({ tone, mesh: new InstancedMesh(new CapsuleGeometry(0.017, 0.24, 2, 6).translate(0.03, 0.68, -0.08), glow([0xff70b4, 0x57b8ff, 0xffd45a][tone] ?? tint, 2.2), holders.filter((holder) => holder.tone === tone).length) }))
  const [pose, at, turn, scale, axis] = [new Matrix4(), new Vector3(), new Quaternion(), new Vector3(), new Vector3(0, 0, 1)]
  for (const { x, y, z, size, i } of holders) people.setMatrixAt(i, pose.compose(at.set(x, y, z), turn.identity(), scale.setScalar(size)))
  for (const mesh of [people, arms, ...sticks.map((stick) => stick.mesh)]) {
    mesh.castShadow = false
    mesh.frustumCulled = false
    object.add(mesh)
  }
  for (const mesh of [arms, ...sticks.map((stick) => stick.mesh)]) mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  return {
    object,
    update(time) {
      const counts = [0, 0, 0]
      for (const { x, y, z, size, side, late, tone, i } of holders) {
        turn.setFromAxisAngle(axis, Math.sin(time * 1.9 - late + z * 0.1) * 0.34)
        pose.compose(at.set(x + side * 0.22 * size, y + 1.28 * size, z), turn, scale.set(side * size, size, size))
        arms.setMatrixAt(i, pose)
        sticks[tone].mesh.setMatrixAt(counts[tone]++, pose)
      }
      arms.instanceMatrix.needsUpdate = true
      for (const { mesh } of sticks) mesh.instanceMatrix.needsUpdate = true
    },
  }
}
