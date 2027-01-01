import { type Camera, Group, Mesh, MeshBasicNodeMaterial, type Node, PerspectiveCamera, PlaneGeometry } from 'three/webgpu'
import { float, fract, max, mix, positionLocal, sin, smoothstep, step, uniform, vec2, vec3 } from 'three/tsl'
import { loopDepth, TIMELINE } from '../anomaly/escalation.ts'
import { smooth } from '../broadcast/kit.ts'
import type { FatalScene } from './fatalScenes.ts'
import { type OwnRoomPhoto, PANE_SCALE } from './ownRoomPhoto.ts'

const LOOP = {
  /** 目の前に貼る面の、目からの距離（m） */
  away: 0.07,
  /** 何重まで描くか。その奥は、ぼんやりした光にする */
  layers: 6,
  /** 1重ごとに、映像として褪せていく割合 */
  fade: 0.93,
  lines: 250,
} as const

/** ANM-43 の結末: 自分の部屋が映ったテレビへ引き込まれ、自分のいる所が、次々にテレビの中の映像になっていく。 */
export function createTvLoop(photo: OwnRoomPhoto, screen: Mesh<PlaneGeometry>): FatalScene {
  const line = TIMELINE.tvLoop
  /** 引いた深さの端数（0〜1）・画面が潰れて消える度合い・砂嵐・時間 */
  const [zoom, off, snow, clock] = [uniform(0), uniform(0), uniform(0), uniform(0)]
  // どちらの面も、画面の高さを1とした大きさで作る
  const flat = vec2(positionLocal.x.mul(9 / 16), positionLocal.y.negate()).add(0.5)
  const crushed = vec2(flat.x, flat.y.sub(0.5).div(off.oneMinus().max(0.003)).add(0.5))
  const center = vec2(...photo.center)
  const scale = float(1 / PANE_SCALE).pow(zoom)
  // 1重外の部屋から塗り重ねる。外の部屋にいる自分の頭は、外へ出るにつれて、手前に現れる
  const here = crushed.sub(center).mul(scale).add(center)
  const at = photo.outward(here)
  const depth = Math.log2(1 / PANE_SCALE)
  const level = zoom.mul(depth).sub(depth)
  const apart = here.sub(0.5).abs()
  const outer = max(step(0.5, max(apart.x, apart.y)), smoothstep(0.35, 0.85, zoom))
  const layer = (from: Node<'vec2'>, i: number): Node<'vec3'> => {
    if (i === LOOP.layers) return vec3(0.1, 0.14, 0.2)
    return photo.paint(from, (next) => layer(next, i + 1).mul(vec3(0.97, 1, 1.05)).mul(LOOP.fade), level.add(i * depth).max(0), i === 0 ? outer : undefined)
  }
  const noise = fract(sin(flat.mul(vec2(640, 360)).floor().dot(vec2(12.9898, 78.233)).add(clock.mul(91))).mul(43758.5453))
  const scan = sin(flat.y.mul(LOOP.lines * Math.PI * 2)).mul(0.11).add(0.94)
  // ゆっくり流れる、明るい帯
  const bar = smoothstep(0.16, 0, fract(flat.y.sub(clock.mul(0.23))).sub(0.5).abs()).mul(0.14).add(1)
  const corner = smoothstep(0.95, 0.4, flat.sub(0.5).length())
  const picture = mix(layer(at, 0).mul(LOOP.fade ** -1), vec3(noise.mul(0.4)), snow).mul(scan).mul(bar).mul(corner.mul(0.55).add(0.45))
  // 消えるときは、1本の光る線に潰れて、途切れる
  const within = step(crushed.y.sub(0.5).abs(), 0.5)
  const beam = smoothstep(0.012, 0, flat.y.sub(0.5).abs()).mul(smoothstep(0.55, 0.1, flat.x.sub(0.5).abs().add(smoothstep(0.75, 1, off).mul(0.5)))).mul(smoothstep(0.3, 0.9, off)).mul(3)
  const material = new MeshBasicNodeMaterial({ fog: false })
  material.colorNode = mix(vec3(0), picture.mul(off.mul(2).add(1)), within).add(vec3(0.85, 0.93, 1).mul(beam))

  const object = new Group()
  // テレビの画面に重ねる面と、自分の目の前を塞ぐ面
  const onTv = new Mesh(new PlaneGeometry(16 / 9, 1), material)
  const { height } = screen.geometry.parameters
  onTv.scale.setScalar(height)
  onTv.position.copy(screen.position).setZ(screen.position.z + 0.004)
  const onEye = new Mesh(new PlaneGeometry(6, 1.02), material)
  onEye.frustumCulled = false
  onEye.renderOrder = 1000
  object.add(onTv, onEye)
  return {
    object,
    update(t, time, camera: Camera) {
      const inside = t >= line.inside
      onTv.visible = !inside && t >= line.onset
      onEye.visible = inside
      clock.value = time % 60
      const gone = loopDepth(t)
      zoom.value = gone % 1
      off.value = smooth(line.off, line.off + 0.34, t)
      // 1つ外へ出るたびに、一瞬だけ砂嵐が走る
      const since = gone < 0.02 ? t - line.inside : Math.min((gone % 1) / Math.max((loopDepth(t + 0.01) - gone) / 0.01, 0.1), t - line.inside)
      snow.value = inside ? (gone < 1 ? 0.6 : 0.4) * (1 - smooth(0.02, 0.17, since)) : 0.9 * (1 - smooth(line.onset, line.onset + 0.3, t))
      if (!inside || !(camera instanceof PerspectiveCamera)) return
      onEye.scale.setScalar(2 * LOOP.away * Math.tan((camera.fov * Math.PI) / 360))
      onEye.position.set(0, 0, -LOOP.away).applyQuaternion(camera.quaternion).add(camera.position)
      onEye.quaternion.copy(camera.quaternion)
    },
  }
}
