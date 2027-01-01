import { Bone, BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, Group, LatheGeometry, Matrix4, Mesh, MeshStandardNodeMaterial, Skeleton, SkinnedMesh, SphereGeometry, Uint16BufferAttribute, Vector2, Vector3 } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createRelief } from '../../scene/shapes.ts'
import { clamp01, loft, markDynamic, type Ring, smooth, type SurfaceLibrary } from '../kit.ts'
import { createBuriedHead } from './characters.ts'
import { createWetHair, SODDEN } from './drumLoad.ts'
import { tinted } from './props.ts'

/** 腕の長さ（m。手首まで）と、腕を曲げる骨の数。人の腕より長い */
const ARM = { length: 1.02, bones: 13 } as const

/** 指の付け根の位置・開き・節の長さ・太さ。腕は +Z へ伸び、手の甲は +Y を向く。最後は親指 */
const FINGERS = [
  { at: [-0.031, 0, 0.098], fan: 0.13, joints: [0.05, 0.034, 0.028], radius: 0.0082 },
  { at: [-0.0105, 0.003, 0.104], fan: 0.04, joints: [0.056, 0.039, 0.03], radius: 0.0086 },
  { at: [0.0105, 0.002, 0.101], fan: -0.05, joints: [0.052, 0.036, 0.029], radius: 0.0083 },
  { at: [0.03, -0.001, 0.09], fan: -0.16, joints: [0.042, 0.028, 0.025], radius: 0.0072 },
  { at: [-0.034, -0.008, 0.03], fan: 0.75, joints: [0.046, 0.036, 0.03], radius: 0.0102 },
] as const

const FIRST_FINGER = ARM.bones + 1

/** 腕に沿った位置から、2本の骨と、後のほうの重みを決める */
type Weigh = (z: number) => readonly [a: number, b: number, share: number]

/** 全頂点の骨と重みを、位置から決める。 */
function bind(geometry: BufferGeometry, weigh: Weigh): BufferGeometry {
  const position = geometry.getAttribute('position')
  const [index, weight] = [new Uint16Array(position.count * 4), new Float32Array(position.count * 4)]
  for (let i = 0; i < position.count; i++) {
    const [a, b, share] = weigh(position.getZ(i))
    index.set([a, b, 0, 0], i * 4)
    weight.set([1 - share, share, 0, 0], i * 4)
  }
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(index, 4))
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weight, 4))
  return geometry
}

/** 腕・掌・指を1つにした形。指は、付け根を原点にして +Z へ真っ直ぐ伸ばした形で作る。 */
function createArmGeometry(): BufferGeometry {
  const relief = createRelief(76)
  const ring = (z: number, rx: number, ry: number, x = 0, y = 0): Ring => ({ center: [x, y, z], rx, rz: ry })
  // 血の気のない肌。指先と関節だけが、鬱血して黒ずむ
  const skin = (x: number, y: number, z: number, bruise: number): Color => {
    const mottled = 0.86 + 0.16 * relief(x * 60 + 3, z * 34) + 0.1 * relief(x * 190, z * 150 + y * 160)
    const vein = Math.exp(-((relief(x * 34 + 9, z * 9) / 0.07) ** 2)) * 0.32
    return new Color(0x8f8a7c).multiplyScalar(mottled).lerp(new Color(0x4a5360), vein).lerp(new Color(0x3c2428), bruise)
  }
  const { length, bones } = ARM
  const pitch = length / (bones - 1)
  const parts = [
    bind(
      tinted(loft([ring(0, 0.034, 0.03), ring(0.2, 0.033, 0.028), ring(0.45, 0.036, 0.03), ring(0.62, 0.0385, 0.031), ring(0.82, 0.029, 0.024), ring(0.95, 0.0225, 0.0175), ring(1.02, 0.024, 0.0165), ring(1.05, 0.03, 0.0165), ring(1.085, 0.0395, 0.0155), ring(1.106, 0.0415, 0.014), ring(1.118, 0.036, 0.0105), ring(1.125, 0.022, 0.005), ring(1.127, 0.004, 0.002)], 0.4, 0, 24), (x, y, z) => {
        // 手の甲に、筋が浮く
        const tendon = z > 1.04 && y > 0.004 ? 0.12 * Math.cos(x * 300) ** 8 : 0
        return skin(x, y, z, 0.1 * smooth(0.95, 1.12, z) - tendon)
      }),
      (z) => {
        const along = Math.min(Math.max(z / pitch, 0), bones - 1)
        const low = Math.min(Math.floor(along), bones - 2)
        return [low, low + 1, smooth(0, 1, along - low)]
      },
    ),
  ]
  for (const [i, { at: [x0, y0, z0], joints: [a, b, c], radius: r }] of FINGERS.entries()) {
    const first = FIRST_FINGER + i * 3
    const total = a + b + c
    const finger = tinted(loft([ring(-0.02, r * 0.05, r * 0.05), ring(-0.017, r * 0.6, r * 0.55), ring(-0.01, r * 1.02, r * 0.95), ring(0.003, r * 1.24, r * 1.2), ring(a * 0.55, r * 0.9, r * 0.88), ring(a, r * 1.13, r * 1.06), ring(a + b * 0.5, r * 0.86, r * 0.84), ring(a + b, r * 1.02, r * 0.95), ring(a + b + c * 0.6, r * 0.9, r * 0.78), ring(total - 0.002, r * 0.55, r * 0.45), ring(total + 0.0015, r * 0.1, r * 0.1)], 0.4, 0, 16), (x, y, z) => skin(x + i * 0.05, y, z + 1, 0.12 + 0.5 * smooth(a + b, total, z) + 0.25 * Math.exp(-(((z - a) / 0.006) ** 2))))
    const weigh: Weigh = (z) => (z < a + b * 0.5 ? [first, first + 1, smooth(a - 0.007, a + 0.007, z)] : [first + 1, first + 2, smooth(a + b - 0.006, a + b + 0.006, z)])
    // 長く伸びて割れた爪
    const nail = tinted(new SphereGeometry(1, 10, 8).scale(r * 0.72, r * 0.3, 0.0115).translate(0, r * 0.62, total - 0.005), (x, _y, z) => new Color(0x6a5c44).multiplyScalar(0.7 + 0.3 * relief(x * 900 + i, z * 300)))
    // 付け根が原点の形に骨を割り当ててから、手の上の位置へ移す
    parts.push(bind(finger, weigh).translate(x0, y0, length + z0), bind(nail, () => [first + 2, first + 2, 0]).translate(x0, y0, length + z0))
  }
  return mergeGeometries(parts.map((part) => {
    part.deleteAttribute('uv')
    return part
  }))
}

export interface SlotArmPose {
  /** 腕の通り道。先頭が郵便受けの内側で、最後が指の付け根の届く先 */
  path: readonly Vector3[]
  /** 通り道のうち、手が進んだ割合（0〜1） */
  reach: number
  /** 手の甲の向く方向 */
  back: Vector3
  /** 指の曲がり（ラジアン。0 で真っ直ぐ、正で掌の側へ） */
  curl(finger: number): number
  /** 指の開き（倍率） */
  spread: number
  /** 腕の長さ（倍率）。省くと1。手の大きさは変わらない */
  stretch?: number
}

export interface SlotArm {
  /** 原点は部屋や現場の原点に合わせる。path も同じ座標で渡す */
  object: Group
  setPose(pose: SlotArmPose): void
}

/** ANM-76: 郵便受けから伸びる腕。集合住宅の廊下と、放置した後の自室で同じ物を使う。複数作るときは、形と材質を使い回す。adjust で、材質に手を加えられる。 */
export function createSlotArms(count: number, adjust?: (skin: MeshStandardNodeMaterial) => void): SlotArm[] {
  const geometry = createArmGeometry()
  const material = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.6 })
  adjust?.(material)
  return Array.from({ length: count }, () => createSlotArm(geometry, material))
}

/** ANM-48 の手の、縁に沿った位置（m）・ホームへ伸びる長さ・這い出し始める遅れ（秒） */
const CLIMBERS = [
  { z: 0, reach: 0.46, delay: 0 }, { z: -1.15, reach: 0.3, delay: 2.4 }, { z: -2.5, reach: 0.42, delay: 1.2 },
] as const

/**
 * ANM-48: 線路の下から、ホームへ這い上がる何組もの手。床を掻いて、少しずつ伸びてくる。腕の間には、濡れた髪の頭と、黒い服の肩が覗く。手前の1人だけが、顔を上げている。
 * 縁は X=0 で、-X 側がホーム。原点は縁の上の、手前の組。
 */
export function createEdgeHands(library: SurfaceLibrary): { object: Group; update(seconds: number | null, eye: Vector3): void } {
  const object = markDynamic(new Group())
  const arms = createSlotArms(CLIMBERS.length * 2).map((arm, i) => {
    object.add(arm.object)
    // 左右の手は、鏡に映した形
    arm.object.scale.z = i % 2 ? -1 : 1
    return { arm, climber: CLIMBERS[Math.floor(i / 2)], side: i % 2 ? -1 : 1, lag: (i % 2) * 1.6 }
  })
  const head = createBuriedHead(library, SODDEN)
  const dark = new MeshStandardNodeMaterial({ color: 0x0e0f12, roughness: 0.62 })
  const hair = createWetHair()
  // 首から下は、濡れて貼り付いた黒い服
  const shoulders = new LatheGeometry([[0.045, 0.05], [0.058, -0.01], [0.09, -0.045], [0.185, -0.085], [0.225, -0.16], [0.215, -0.5], [0.2, -1.1]].map(([x, y]) => new Vector2(x, y)), 24).scale(1, 1, 0.7)
  const skull = new SphereGeometry(0.097, 20, 16).scale(1, 1.1, 1.16).translate(0, 0.222, 0.004)
  const climbers = CLIMBERS.map((_, i) => {
    const [figure, face] = [new Group(), new Group()]
    figure.add(new Mesh(shoulders, dark), face)
    if (i === 0) face.add(head.object, hair)
    else face.add(new Mesh(skull, dark), new Mesh(hair.geometry, hair.material))
    object.add(figure)
    return { figure, face }
  })
  object.scale.setScalar(1.4)
  const back = new Vector3(0, 1, 0)
  return {
    object,
    update(seconds, eye) {
      object.visible = seconds !== null
      if (seconds === null) return
      for (const { arm, climber, side, lag } of arms) {
        const t = Math.max(seconds - climber.delay * 0.3, 0)
        // 掻いては止まり、また掻く。左右の手は交互に出る
        const beat = (t + lag) / 3.2
        const pulled = Math.floor(beat) + smooth(0, 0.3, beat % 1)
        const far = climber.reach * (0.72 + 0.28 * (1 - Math.exp(-pulled * 0.3))) + (side > 0 ? 0.05 : 0)
        const claw = Math.sin(Math.min((beat % 1) / 0.3, 1) * Math.PI)
        const z = (climber.z + side * 0.21) * side
        // 手のひらの形が見えるよう、指先は手前へ向ける
        const toward = 0.24 * side
        arm.setPose({
          path: [new Vector3(0.24, -0.6, z), new Vector3(0.18, -0.16, z), new Vector3(0.03, 0.1, z), new Vector3(-far * 0.6, 0.085, z + toward * 0.5), new Vector3(-far, 0.028, z + toward)],
          reach: 1,
          back,
          curl: (finger) => [0.24, 0.16, 0.2, 0.28, 0.2][finger] + claw * 0.35,
          spread: 2.3,
          stretch: 1.1,
        })
      }
      // 手前の1人は、カメラを見ている。後ろは、うなだれたまま。ごくゆっくり、体が上がってくる
      const rise = smooth(0, 44, seconds)
      for (const [i, { figure, face }] of climbers.entries()) {
        figure.position.set(0.2 - 0.05 * rise, -0.2 + (0.16 - i * 0.03) * rise + 0.006 * Math.sin(seconds * 1.1 + i), CLIMBERS[i].z)
        figure.rotation.set(0, -Math.PI / 2, 0.16)
        const turn = Math.atan2(eye.x - object.position.x - 0.28, eye.z - object.position.z) + Math.PI / 2
        if (i === 0) face.rotation.set(-0.08, turn, 0.14, 'YXZ')
        else face.rotation.set(0.62, 0.3 - i * 0.25, 0.1, 'YXZ')
      }
      head.setPose({ blink: -0.5, gaze: 0, gazeY: 0.1, mouth: 0 })
    },
  }
}

function createSlotArm(geometry: BufferGeometry, material: MeshStandardNodeMaterial): SlotArm {
  const object = markDynamic(new Group())
  const { length, bones } = ARM
  const pitch = length / (bones - 1)
  // 腕の骨は、つながずに通り道の上へ1本ずつ並べる。指だけが、手首の骨にぶら下がる
  const chain = Array.from({ length: bones }, (_, i) => {
    const bone = new Bone()
    bone.position.z = i * pitch
    return bone
  })
  const wrist = chain[bones - 1]
  const spare = new Bone()
  const fingers = FINGERS.map(({ at, joints }) => {
    const [a, b, c] = [new Bone(), new Bone(), new Bone()]
    a.position.set(at[0], at[1], at[2])
    b.position.z = joints[0]
    c.position.z = joints[1]
    a.add(b)
    b.add(c)
    wrist.add(a)
    return [a, b, c] as const
  })
  const mesh = new SkinnedMesh(geometry, material)
  for (const bone of [...chain, spare]) mesh.add(bone)
  mesh.updateMatrixWorld(true)
  mesh.bind(new Skeleton([...chain, spare, ...fingers.flat()]))
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  object.add(mesh)

  const [at, along, side, up] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  const basis = new Matrix4()
  return {
    object,
    setPose({ path, reach, back, curl, spread, stretch = 1 }) {
      const curve = new CatmullRomCurve3([...path])
      curve.arcLengthDivisions = 48
      const total = curve.getLength()
      const start = curve.getPointAt(0)
      const into = curve.getTangentAt(0)
      for (const [i, bone] of chain.entries()) {
        const s = clamp01(reach) * total - (bones - 1 - i) * pitch * stretch
        if (s <= 0) {
          // まだ郵便受けの奥にある分は、真っ直ぐ後ろへ続く
          at.copy(start).addScaledVector(into, s)
          along.copy(into)
        } else {
          curve.getPointAt(Math.min(s / total, 1), at)
          curve.getTangentAt(Math.min(s / total, 1), along)
        }
        side.crossVectors(back, along).normalize()
        up.crossVectors(along, side)
        bone.position.copy(at)
        bone.quaternion.setFromRotationMatrix(basis.makeBasis(side, up, along))
        bone.scale.z = bone === wrist ? 1 : stretch
      }
      for (const [i, joints] of fingers.entries()) {
        const bend = curl(i)
        const thumb = i === FINGERS.length - 1
        joints[0].rotation.set(thumb ? bend * 0.35 : bend, -FINGERS[i].fan * spread, thumb ? -0.7 : 0, 'YXZ')
        joints[1].rotation.x = bend * 0.95
        joints[2].rotation.x = bend * 0.6
      }
    },
  }
}
