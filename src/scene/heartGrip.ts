import { Color, Group, type Light, Mesh, MeshStandardNodeMaterial, PerspectiveCamera, PlaneGeometry, type PointLight } from 'three/webgpu'
import { lights } from 'three/tsl'
import { gripBeat, gripLevel, TIMELINE } from '../anomaly/escalation.ts'
import { smooth } from '../broadcast/kit.ts'
import { tinted } from '../broadcast/models/props.ts'
import { createOwnFilm } from '../broadcast/models/xray.ts'
import type { FatalScene } from './fatalScenes.ts'
import { createFadingSight, createOwnBody } from './ownBody.ts'
import { turned } from './shapes.ts'

/** ANM-81 の結末の調整値。長さは m */
const GRIP = {
  /** 胸を破って出る指の、真ん中（体の座標）と、根元の輪の半径 */
  at: [0.052, 1.262, 0.082],
  ring: 0.034,
  /** 指の節の長さ */
  joints: [0.05, 0.03, 0.022],
  /** 根元の輪での、指の並ぶ角度（ラジアン）。最後が親指 */
  angles: [-2.55, -1.95, -1.4, -0.85, 0.95],
  film: 0xbfdcff,
  light: [0.3, 0.8],
} as const

/** ANM-81 の結末: テレビに自分の胸の写真が映り、骨の手が下から入って、心臓を掴む。握られるたびに脈が乱れ、見下ろすと、胸から指の骨が出ている。 */
export function createHeartGrip(glare: PointLight, spots: readonly Light[], screen: Mesh<PlaneGeometry>): FatalScene {
  const line = TIMELINE.heartGrip
  const object = new Group()
  const only = [glare, ...spots]
  const { width, height } = screen.geometry.parameters
  const film = createOwnFilm(width / height)
  const onTv = new Mesh(new PlaneGeometry(width, height), film.material)
  onTv.position.copy(screen.position).setZ(screen.position.z + 0.004)
  const body = createOwnBody(only, 0.66)
  const sight = createFadingSight()
  object.add(onTv, body.object, sight.mesh)

  // 胸の内側から、布を破って出てくる指の骨。根元ほど、血で濡れている
  const bone = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.38 })
  bone.lightsNode = lights(only)
  const hand = new Group()
  hand.position.set(...GRIP.at)
  body.object.add(hand)
  const fingers = GRIP.angles.map((angle, i) => {
    const thumb = i === GRIP.angles.length - 1
    const root = new Group()
    root.rotation.z = angle
    const knuckles: Group[] = []
    let parent = root
    for (const [k, length] of GRIP.joints.entries()) {
      const wide = (0.0074 - k * 0.0013) * (thumb ? 1.15 : 1)
      const joint = new Group()
      joint.position.set(k === 0 ? GRIP.ring : 0, 0, k === 0 ? 0 : GRIP.joints[k - 1])
      // 節の両端が太い、細長い骨。先は +Z へ伸びる
      const shape = turned([[0, 0], [wide, 0.002], [wide * 1.05, 0.005], [wide * 0.62, length * 0.3], [wide * 0.58, length * 0.6], [wide * 0.9, length - 0.005], [wide * 0.75, length - 0.001], [0, length]], 14).rotateX(Math.PI / 2)
      const bloody = 0.85 - k * 0.3
      const part = new Mesh(tinted(shape, (_x, _y, z) => {
        const wet = Math.max(bloody - (z / length) * 0.3, 0.05)
        return new Color(0.72 - wet * 0.42, 0.66 - wet * 0.62, 0.52 - wet * 0.49)
      }), bone)
      joint.add(part)
      parent.add(joint)
      parent = joint
      knuckles.push(joint)
    }
    hand.add(root)
    return { knuckles, lag: [0.16, 0.07, 0, 0.1, 0.24][i], curl: thumb ? 0.8 : 1 }
  })
  return {
    object,
    update(t, time, camera) {
      if (!(camera instanceof PerspectiveCamera)) return
      const shot = line.shots.filter((at) => t >= at).length - 1
      const since = shot < 0 ? 0 : t - line.shots[shot]
      const squeeze = gripLevel(t)
      onTv.visible = shot >= 0
      // 1枚ごとに強く光り、次の写真まで、わずかに暗くなっていく
      film.set({ shot, level: 0.62 + 0.3 * Math.exp(-since * 2.2) + 0.5 * Math.exp(-since * 26), beat: gripBeat(t), squeeze, near: smooth(line.shots[1], line.look, t) })
      const looking = t >= line.look
      body.object.scale.setScalar(looking ? 1 : 0)
      body.setStain(smooth(line.burst - 0.25, line.stop, t))
      for (const { knuckles, lag, curl } of fingers) {
        const out = smooth(line.burst + lag, line.burst + lag + 0.3, t)
        knuckles[0].position.z = -0.085 * (1 - out)
        // 開いて出てきて、握るたびに、真ん中へ食い込む
        const bend = curl * (-0.42 + 0.3 * smooth(line.burst + 0.4, line.burst + 0.9, t) + 0.34 * squeeze * out + 0.03 * Math.sin(time * 19 + lag * 40))
        knuckles[0].rotation.y = -bend
        knuckles[1].rotation.y = -0.35 - bend * 0.7
        knuckles[2].rotation.y = -0.22 - bend * 0.3
      }
      glare.color.set(GRIP.film)
      const flash = Math.exp(-since * 9)
      glare.intensity = shot < 0 ? 0 : looking ? GRIP.light[1] * smooth(line.look, line.look + 0.5, t) * (1 - 0.3 * squeeze) : GRIP.light[0] * (0.5 + flash)
      if (looking) glare.position.set(camera.position.x + 0.3, camera.position.y + 0.12, camera.position.z - 0.55)
      else glare.position.set(0, 1.05, -1.35)
      sight.update(Math.min(0.24 * squeeze + 0.3 * smooth(line.squeezes[2], line.stop, t) + 0.75 * smooth(line.stop, line.blackout, t), 1), camera)
    },
  }
}
