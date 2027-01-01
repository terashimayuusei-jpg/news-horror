import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicNodeMaterial, type Node, Vector3, Vector4 } from 'three/webgpu'
import { abs, attribute, color, max, mix, positionGeometry, positionWorld, sin, smoothstep, uniform, vec3 } from 'three/tsl'
import type { Point } from '../../scene/glassPattern.ts'
import { markDynamic } from '../kit.ts'
import { createRandom } from '../textures.ts'
import { createSlotArms } from './slotArm.ts'

export interface AirCrackView {
  /** ひびの伸び（0〜1） */
  spread: number
  /** 隙間の開き（0〜1） */
  gap: number
  /** 隙間の奥から、縁へ指が掛かる度合い（0〜1）。grip を渡して作ったひびだけ */
  grip: number
  /** 部屋の明るさなど、全体の明るさ */
  level: number
  /** ひびを、裏（-Z 側）から見ているか。指は、いつも見ている側へ出る */
  fromBehind?: boolean
}

interface AirCrackShape {
  /** ひびの道筋（m）。原点は object の位置、面は +Z を向く */
  path: readonly Point[]
  /** いちばん開く所の、隙間の半分の幅（m） */
  width: number
  /** 割れ口の線の太さの半分（m） */
  line: number
  seed: number
  /** 隙間の奥の色。省くと、光の届かない暗がり */
  behind?: Node<'vec3'>
  /** 縁に掛かる手の、道筋の上での位置（0〜1）と大きさ（倍率） */
  grip?: { at: number; scale: number }
}

export interface AirCrack {
  object: Group
  set(view: AirCrackView): void
}

/** 隙間の開き方。ひびの両端は閉じたままで、途中だけが口を開ける */
const openness = (s: number): number => {
  const t = Math.min(Math.max((s - 0.2) / 0.68, 0), 1)
  return Math.sin(Math.PI * t) ** 0.8 * (0.82 + 0.18 * Math.sin(s * 23 + 1))
}

/** 折れ線を、割れ口らしい鋭い折れのある細かい線にする。 */
function roughen(path: readonly Point[], random: () => number, rounds: number, amount: number): Point[] {
  let line = [...path]
  for (let k = 0; k < rounds; k++) {
    line = line.flatMap((a, i): Point[] => {
      const b = line[i + 1]
      if (!b) return [a]
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
      const [t, off] = [0.34 + random() * 0.32, (random() - 0.5) * amount]
      return [a, [a[0] + dx * t - dy * off, a[1] + dy * t + dx * off]]
    })
  }
  return line
}

/**
 * ANM-87: 何もない空中を走る、1本のひび。両側の割れ口は同じ形をしていて、途中で細く口を開ける。中は真っ暗。
 * その縁に、内側から指が掛かっている。コンビニの事故現場・放置した後の自室・帰り道で、同じ作りを使う。
 */
export function createAirCrack({ path, width, line, seed, behind, grip }: AirCrackShape): AirCrack {
  const random = createRandom(seed)
  const main = roughen(path, random, 4, 0.42)
  const [first, last] = [main[0], main[main.length - 1]]
  const span = Math.hypot(last[0] - first[0], last[1] - first[1])
  /** 隙間の開く向き。道筋の全体に直角で、折れのどこでも同じ。だから、両側の割れ口が噛み合う */
  const [ux, uy] = [-(last[1] - first[1]) / span, (last[0] - first[0]) / span]
  const lengths = main.map((p, i) => (i === 0 ? 0 : Math.hypot(p[0] - main[i - 1][0], p[1] - main[i - 1][1])))
  const total = lengths.reduce((sum, long) => sum + long, 0)
  let passed = 0
  const along = lengths.map((long) => (passed += long) / total)

  const [holeAt, holeLip]: number[][] = [[], []]
  const [lineAt, lineLip, lineAcross]: number[][] = [[], [], []]
  const [filmAt, filmLip, filmTone]: number[][] = [[], [], []]
  /** 線を1本引く。edge は隙間のどちらの縁に沿うか（±1）、open はその縁の開き、s は伸びてくる順 */
  const addLine = (a: Point, b: Point, edge: number, opens: readonly [number, number], reach: readonly [number, number], thick: readonly [number, number]): void => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (long < 1e-5) return
    let [nx, ny] = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long]
    // 光を拾う側を、いつも隙間へ向ける
    if ((nx * ux + ny * uy) * edge > 0) [nx, ny] = [-nx, -ny]
    for (const [end, side] of [[0, 1], [0, -1], [1, -1], [0, 1], [1, -1], [1, 1]] as const) {
      const p = end ? b : a
      lineAt.push(p[0], p[1], 0.002)
      lineLip.push(edge * opens[end], reach[end], side)
      lineAcross.push(nx * thick[end] * side, ny * thick[end] * side)
    }
  }

  for (let i = 1; i < main.length; i++) {
    const [a, b] = [main[i - 1], main[i]]
    const [sa, sb] = [along[i - 1], along[i]]
    const [oa, ob] = [openness(sa), openness(sb)]
    for (const [p, side, o, s] of [[a, 1, oa, sa], [a, -1, oa, sa], [b, -1, ob, sb], [a, 1, oa, sa], [b, -1, ob, sb], [b, 1, ob, sb]] as const) {
      holeAt.push(p[0], p[1], 0.001)
      holeLip.push(side * o, s, side)
    }
    const taper = (s: number): number => line * (0.3 + 0.7 * Math.sin(Math.PI * Math.min(s + 0.18, 1)) ** 0.7)
    for (const edge of [-1, 1]) addLine(a, b, edge, [oa, ob], [sa, sb], [taper(sa), taper(sb)])
  }
  // 縁から枝分かれして、細くなって消える短いひび。根元には、浮いた面が白んで見える
  const branch = (from: Point, heading: number, long: number, edge: number, open: number, s: number, thick: number, deep: number): void => {
    const end: Point = [from[0] + Math.cos(heading) * long, from[1] + Math.sin(heading) * long]
    const twig = roughen([from, end], random, 3, 0.34)
    for (let i = 1; i < twig.length; i++) {
      const [t0, t1] = [(i - 1) / (twig.length - 1), i / (twig.length - 1)]
      const fade = (t: number): number => thick * (1 - t) ** 0.8 + 0.0001
      addLine(twig[i - 1], twig[i], edge, [open, open], [s + t0 * 0.1, s + t1 * 0.1], [fade(t0), fade(t1)])
    }
    if (deep > 0 && random() < 0.6) branch(twig[3 + Math.floor(random() * 3)], heading + (random() < 0.5 ? -1 : 1) * (0.45 + random() * 0.5), long * 0.5, edge, open, s + 0.05, thick * 0.6, deep - 1)
    const side = heading + (random() < 0.5 ? -1 : 1) * (0.22 + random() * 0.3)
    const corner: Point = [from[0] + Math.cos(side) * long * 0.7, from[1] + Math.sin(side) * long * 0.7]
    const tone = 0.25 + random() * 0.75
    for (const [p, t] of [[from, tone], [twig[5], tone * 0.35], [corner, 0]] as const) {
      filmAt.push(p[0], p[1], 0.0015)
      filmLip.push(edge * open, s, 0)
      filmTone.push(t)
    }
  }
  const way = Math.atan2(last[1] - first[1], last[0] - first[0])
  const forks = 11
  for (let k = 0; k < forks; k++) {
    const i = Math.min(Math.round(((k + 0.3 + random() * 0.6) / forks) * (main.length - 1)), main.length - 2)
    const edge = random() < 0.5 ? -1 : 1
    branch(main[i], way + edge * (0.3 + random() * 0.85), span * (0.05 + random() ** 2 * 0.2), edge, openness(along[i]), along[i], line * (0.45 + random() * 0.35), 1)
  }

  const [spread, gap, level] = [uniform(0), uniform(0), uniform(1)]
  const buffer = (data: Readonly<Record<string, readonly [number[], number]>>): BufferGeometry => {
    const geometry = new BufferGeometry()
    for (const [name, [values, size]] of Object.entries(data)) geometry.setAttribute(name, new Float32BufferAttribute(values, size))
    return geometry
  }
  const surface = (): MeshBasicNodeMaterial => new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false })
  /** lip は（縁の開き・伸びてくる順・線の中での左右） */
  const lip = attribute<'vec3'>('lip', 'vec3')
  const parted = positionGeometry.add(vec3(ux, uy, 0).mul(lip.x).mul(gap.mul(width)))
  const reached = smoothstep(0, 0.02, spread.mul(1.12).sub(lip.y))

  const hole = surface()
  hole.positionNode = parted
  hole.colorNode = (behind ?? vec3(0.003, 0.003, 0.0035)).mul(behind ? level : 1)
  hole.opacityNode = reached

  const film = surface()
  film.positionNode = parted
  film.colorNode = vec3(0.66, 0.74, 0.8).mul(level)
  film.opacityNode = attribute<'float'>('tone', 'float').pow(1.4).mul(0.34).mul(reached)

  const lines = surface()
  lines.positionNode = parted.add(vec3(attribute<'vec2'>('across', 'vec2'), 0))
  // 割れ口の厚み。隙間の側が光を拾い、外側は暗く沈む。光り方は、場所ごとにむらがある
  const shine = sin(positionGeometry.x.mul(31).add(sin(positionGeometry.y.mul(47)).mul(2))).mul(0.35).add(0.65)
  lines.colorNode = mix(color(0x05070a), color(0xdfeaf0).mul(shine), smoothstep(-0.25, 0.2, lip.z)).mul(level)
  lines.opacityNode = smoothstep(1, 0.5, abs(lip.z)).mul(reached)

  const object = new Group()
  for (const [i, mesh] of [
    new Mesh(buffer({ position: [filmAt, 3], lip: [filmLip, 3], tone: [filmTone, 1] }), film),
    new Mesh(buffer({ position: [holeAt, 3], lip: [holeLip, 3] }), hole),
    new Mesh(buffer({ position: [lineAt, 3], lip: [lineLip, 3], across: [lineAcross, 2] }), lines),
  ].entries()) {
    mesh.frustumCulled = false
    mesh.renderOrder = 2 + i
    mesh.raycast = () => {}
    object.add(mesh)
  }

  // 隙間の奥から、縁に掛かる指。面より奥にある分は描かない
  const plane = uniform(new Vector4(0, 0, 1, 0))
  const hand = markDynamic(new Group())
  const arms = grip
    ? createSlotArms(1, (skin) => {
        skin.maskNode = max(positionWorld.dot(plane.xyz).sub(plane.w), 0).greaterThan(0)
      })
    : []
  if (grip) {
    const i = along.findIndex((s) => s >= grip.at)
    hand.position.set(main[i][0], main[i][1], 0)
    // 手の X を、指の掛かる縁（下側）へ、Y をひびに沿わせる
    hand.rotation.z = Math.atan2(-uy, -ux)
    hand.scale.setScalar(grip.scale)
    hand.add(arms[0].object)
    hand.traverse((part) => {
      part.castShadow = false
      part.receiveShadow = false
    })
    object.add(hand)
  }
  const [facing, origin] = [new Vector3(), new Vector3()]
  const back = new Vector3(-1, 0, 0)
  return {
    object,
    set(view) {
      spread.value = view.spread
      gap.value = view.gap
      level.value = view.level
      if (!grip) return
      hand.visible = view.grip > 0
      if (!hand.visible) return
      const front = view.fromBehind ? -1 : 1
      hand.scale.z = grip.scale * front
      object.updateWorldMatrix(true, false)
      facing.set(0, 0, front).transformDirection(object.matrixWorld)
      plane.value.set(facing.x, facing.y, facing.z, facing.dot(origin.setFromMatrixPosition(object.matrixWorld)) + 0.001)
      // 奥から滑り出て、縁を越えてから、指の腹で押さえる
      const out = view.grip
      const tip = -0.115 + 0.108 * out
      arms[0].setPose({
        path: [new Vector3(-0.02, 0, tip - 1.1), new Vector3(-0.012, 0, tip - 0.4), new Vector3(-0.002, 0, tip)],
        reach: 1,
        back,
        curl: (finger) => (finger === 4 ? 0.2 : [0.86, 0.94, 0.9, 0.78][finger] * (0.35 + 0.65 * out)),
        spread: 1.15,
      })
    },
  }
}
