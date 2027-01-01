import { BufferAttribute, BufferGeometry, type Camera, CatmullRomCurve3, Group, type Light, Mesh, MeshStandardNodeMaterial, PerspectiveCamera, type PointLight, Vector3 } from 'three/webgpu'
import { lights, vec3, vertexColor } from 'three/tsl'
import { neckBeat, TIMELINE } from '../anomaly/escalation.ts'
import { smooth } from '../broadcast/kit.ts'
import type { FatalScene } from './fatalScenes.ts'
import { createFadingSight, createOwnBody } from './ownBody.ts'

/** ANM-09 の結末の、自分の首。長さは m */
const NECK = {
  rings: 120,
  sides: 56,
  /** 襟元・伸びた所・顎の下の半径 */
  radius: [0.072, 0.036, 0.046],
  /** 背骨の節の数と、出っ張り */
  bones: 26,
  knuckle: 0.0035,
  color: 0xc4cedd,
  light: 0.9,
  lamp: [0.35, 1.5, -0.35],
} as const

/** ANM-09 の結末: 骨が鳴るたびに目が天井へ近づく。垂れた頭が振り返ると、椅子に座った自分の体から、首が長く伸びている。そこまでは、血が届かない。 */
export function createLongNeck(glare: PointLight, spots: readonly Light[]): FatalScene {
  const line = TIMELINE.longNeck
  const object = new Group()
  const only = [glare, ...spots]
  const body = createOwnBody(only, 0.66)
  const sight = createFadingSight()
  object.add(body.object, sight.mesh)

  const { rings, sides, radius, bones, knuckle } = NECK
  const count = (rings + 1) * (sides + 1)
  const geometry = new BufferGeometry()
  const position = new BufferAttribute(new Float32Array(count * 3), 3)
  const tint = new BufferAttribute(new Float32Array(count * 3), 3)
  geometry.setAttribute('position', position)
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(count * 3), 3))
  geometry.setAttribute('color', tint)
  const index: number[] = []
  for (let i = 0; i < rings; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * (sides + 1) + k
      index.push(a, a + 1, a + sides + 1, a + 1, a + sides + 2, a + sides + 1)
    }
  }
  geometry.setIndex(index)
  /** 首の s（0 で襟元、1 で顎の下）・周りの角度（0 で喉、π で背骨）での、半径と色 */
  const shape = (s: number, angle: number): number => {
    const wide = radius[0] + (radius[1] - radius[0]) * smooth(0, 0.13, s) + (radius[2] - radius[1]) * smooth(0.8, 1, s)
    const back = Math.max(-Math.cos(angle), 0) ** 6
    const front = Math.max(Math.cos(angle), 0) ** 5
    // 背骨の節・気管の輪・喉仏・左右の筋
    const bump = back * knuckle * (0.4 + Math.abs(Math.sin(s * bones * Math.PI)) ** 0.6) + front * 0.0012 * Math.sin(s * bones * 4.2)
    const apple = Math.max(Math.cos(angle), 0) ** 8 * 0.011 * Math.exp(-(((s - 0.84) / 0.03) ** 2))
    const cord = 0.0035 * Math.exp(-(((Math.abs(Math.sin(angle * 0.5)) - 0.47 - 0.12 * s) / 0.07) ** 2))
    return wide + bump + apple + cord
  }
  for (let i = 0; i <= rings; i++) {
    for (let k = 0; k <= sides; k++) {
      const [s, angle] = [i / rings, (k / sides) * Math.PI * 2]
      // 伸びきって血の気の引いた肌に、節の赤みと、青い血管が浮く
      const worn = smooth(0.08, 0.3, s) * (1 - smooth(0.86, 1, s))
      const rough = 0.5 + 0.5 * Math.sin(s * 91 + Math.sin(angle * 3 + s * 17) * 2)
      const vein = Math.max(0, ...[0.95, 2.2, 4.1, 5.35].map((at, v) => Math.exp(-(((angle - at - 0.3 * Math.sin(s * (8 + v * 2) + v)) / 0.1) ** 2)))) * worn
      const red = Math.max(-Math.cos(angle), 0) ** 4 * Math.abs(Math.sin(s * bones * Math.PI)) * 0.3
      const pale = 0.06 * rough
      tint.setXYZ(i * (sides + 1) + k, 0.64 - worn * 0.08 - vein * 0.3 + red * 0.15 - pale, 0.47 - worn * 0.03 - vein * 0.17 - red * 0.5 - pale, 0.39 + worn * 0.02 - vein * 0.02 - red * 0.35 - pale)
    }
  }
  const skin = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.56 })
  skin.lightsNode = lights(only)
  // 光の回らない側も、暗がりに沈みきらない
  skin.emissiveNode = vertexColor().mul(vec3(0.05, 0.055, 0.07))
  const neck = new Mesh(geometry, skin)
  neck.frustumCulled = false
  object.add(neck)

  const [at, along, aside, front, out, ahead, left] = Array.from({ length: 7 }, () => new Vector3())
  const points = Array.from({ length: 6 }, () => new Vector3())
  const curve = new CatmullRomCurve3(points)
  /** 襟元から天井の下まで立ち上がり、弧を描いて、振り返った頭の後ろへつながる */
  const bend = ({ position: eye, quaternion }: Camera, time: number): void => {
    const { collar } = body
    ahead.set(0, 0, -1).applyQuaternion(quaternion)
    left.set(-ahead.z, 0, ahead.x).negate().normalize()
    const [root, low, high, crest, near, end] = points
    const sway = 0.012 * Math.sin(time * 0.9)
    // 襟の真ん中から出す
    root.set(collar.x, collar.y - 0.06, collar.z - 0.02)
    low.set(collar.x - 0.015, collar.y + 0.3, collar.z + 0.015)
    high.set(collar.x + 0.05 + sway, collar.y + 0.72, collar.z + 0.02)
    near.copy(eye).addScaledVector(left, 0.27).addScaledVector(ahead, 0.16)
    near.y = eye.y + 0.06
    crest.lerpVectors(high, near, 0.46)
    crest.y = Math.max(high.y, near.y) + 0.06 + sway
    end.copy(eye).addScaledVector(ahead, -0.16)
    end.y = eye.y - 0.05
    curve.updateArcLengths()
    for (let i = 0; i <= rings; i++) {
      const s = i / rings
      curve.getPoint(s, at)
      curve.getTangent(s, along)
      // 喉は、体の正面（-Z）から、弧の内側へ向く
      front.set(0.25 * s, -0.9 * s, -1).addScaledVector(along, -(0.25 * s * along.x - 0.9 * s * along.y - along.z)).normalize()
      aside.crossVectors(along, front).normalize()
      for (let k = 0; k <= sides; k++) {
        const angle = (k / sides) * Math.PI * 2
        const r = shape(s, angle)
        out.copy(at).addScaledVector(front, Math.cos(angle) * r).addScaledVector(aside, Math.sin(angle) * r)
        position.setXYZ(i * (sides + 1) + k, out.x, out.y, out.z)
      }
    }
    position.needsUpdate = true
    geometry.computeVertexNormals()
  }
  return {
    object,
    update(t, time, camera) {
      if (!(camera instanceof PerspectiveCamera)) return
      const looking = t >= line.look
      // 見下ろすまでは、自分の体は目に入らない
      for (const part of [body.object, neck]) part.scale.setScalar(looking ? 1 : 0)
      if (looking) bend(camera, time)
      glare.color.set(NECK.color)
      glare.intensity = NECK.light * smooth(line.look, line.seen, t)
      glare.position.set(...NECK.lamp)
      // 拍の間が空くほど、視界が縁から狭まる
      const faint = smooth(line.faint, line.blackout, t)
      sight.update(Math.min(0.28 * smooth(line.cracks[2], line.faint, t) + 0.72 * faint - 0.13 * neckBeat(t) * (1 - faint), 1), camera)
    },
  }
}
