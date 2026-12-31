import { DoubleSide, Group, InstancedMesh, Mesh, MeshBasicNodeMaterial, MeshLambertMaterial, Object3D, type PlaneGeometry as Plane, PlaneGeometry, type PointLight, type Texture } from 'three/webgpu'
import { cameraPosition, color, float, mix, positionWorld, reflect, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl'
import { floodLevel, TIMELINE } from '../anomaly/escalation.ts'
import { smooth, type Vec3 } from '../broadcast/kit.ts'
import { createBreath, createFishes, createRipples } from '../broadcast/models/aquarium.ts'
import { createRandom } from '../broadcast/textures.ts'
import type { FatalScene } from './fatalScenes.ts'
import { createNoiseVolume } from './noiseVolume.ts'
import { ROOM } from './room.ts'
import { sheet } from './shapes.ts'

const FLOOD = {
  /** 沈んだ部屋を照らす、水の中の光 */
  lamp: [0.4, 1.8, 0],
  color: 0x7cc0cc,
  light: 1.7,
  papers: 11,
} as const

/** 部屋に張った水の面。上からは、テレビの映り込む暗い水。下からは、鏡のように光を返す。 */
function createSurface(screen: Mesh<Plane>, picture: Texture) {
  const noiseAt = createNoiseVolume()
  const [seconds, rough] = [uniform(0), uniform(0)]
  const at = positionWorld.xz
  const ripple = (shift: number) => noiseAt(vec3(at.mul(1.9), seconds.mul(0.42).add(shift)), 3).add(noiseAt(vec3(at.mul(6.5), seconds.mul(0.9).add(shift)), 2).mul(0.3))
  const under = step(cameraPosition.y, positionWorld.y)
  const normal = vec3(ripple(0).mul(rough), 1, ripple(17).mul(rough)).normalize().mul(under.mul(-2).add(1))
  const sight = positionWorld.sub(cameraPosition).normalize()
  const facing = sight.dot(normal).negate().clamp(0, 1)
  const bounced = reflect(sight, normal)
  const { width, height } = screen.geometry.parameters
  const { x, y, z } = screen.position
  const hit = positionWorld.add(bounced.mul(positionWorld.z.sub(z).div(bounced.z.min(-0.05).negate())))
  const seen = vec2(hit.x.sub(x).div(width).add(0.5), hit.y.sub(y).div(height).add(0.5))
  const within = smoothstep(0.52, 0.48, seen.x.sub(0.5).abs()).mul(smoothstep(0.52, 0.48, seen.y.sub(0.5).abs()))
  // 水に沈んだ所は、上からは映らない
  const reachable = mix(step(positionWorld.y, hit.y), float(1), under)
  const mirrored = texture(picture, vec2(seen.x, seen.y.oneMinus()).clamp(0, 1)).level(float(2)).rgb.mul(within).mul(reachable)
  const above = facing.oneMinus().pow(4).mul(0.9).add(0.07)
  // 下から浅い角度で見上げると、水面はすべてを映し返す
  const below = smoothstep(0.8, 0.55, facing).mul(0.8).add(0.12)
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide })
  const glint = smoothstep(0.1, 0.42, ripple(5)).mul(0.05)
  material.colorNode = mirrored.mul(mix(above, below, under)).add(mix(color(0x04090b), color(0x0b2a32).mul(glint.mul(9).add(0.75)), under))
  material.opacityNode = mix(facing.oneMinus().pow(2).mul(0.4).add(0.56), below.mul(0.6).add(0.36), under)
  const mesh = new Mesh(new PlaneGeometry(ROOM.width, ROOM.frontZ - ROOM.backZ), material)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.z = (ROOM.frontZ + ROOM.backZ) / 2
  return { mesh, seconds, rough }
}

/** ANM-98: 床から天井まで、部屋に満ちる水。沈むと、水槽にいた魚が、テレビの前を横切る。 */
export function createDrowned(glare: PointLight, screen: Mesh<Plane>, picture: Texture): FatalScene {
  const line = TIMELINE.drowned
  const { lamp, color: tint, light, papers: sheets } = FLOOD
  const object = new Group()
  const surface = createSurface(screen, picture)
  const fishes = createFishes('bedroom')
  const breath = createBreath([0, 0, 0])
  const half = ROOM.width / 2 - 0.012
  const [wide, deep, mid] = [ROOM.width, ROOM.frontZ - ROOM.backZ, (ROOM.frontZ + ROOM.backZ) / 2]
  const ripples = createRipples([
    { size: [wide, deep], at: [0, 0.006, mid], turn: [-Math.PI / 2, 0, 0] },
    { size: [wide, deep], at: [0, ROOM.height - 0.004, mid], turn: [Math.PI / 2, 0, 0] },
    { size: [deep, ROOM.height], at: [-half, ROOM.height / 2, mid], turn: [0, Math.PI / 2, 0] },
    { size: [deep, ROOM.height], at: [half, ROOM.height / 2, mid], turn: [0, -Math.PI / 2, 0] },
  ], 3)
  // 浮き上がり、やがて漂い始める紙
  const papers = new InstancedMesh(
    sheet(6, 8, [0.148, 0.21], 1, (u, v) => [(u - 0.5) * 0.148, 0.007 * Math.sin(u * 3.4) * Math.sin(v * 5), (v - 0.5) * 0.21]),
    new MeshLambertMaterial({ color: 0x8e8c84, side: DoubleSide }),
    sheets,
  )
  papers.frustumCulled = false
  const random = createRandom(1009)
  const drifts = Array.from({ length: sheets }, () => ({ at: [(random() - 0.5) * 2.9, 0, -1.75 + random() * 1.7] as Vec3, wave: random() * 6.28, sink: 0.12 + random() * 1.05 }))
  const pose = new Object3D()
  object.add(surface.mesh, fishes.object, breath.object, ripples.object, papers)
  return {
    object,
    update(t, time, { position: eye }) {
      const level = floodLevel(t)
      const sunk = smooth(line.close, line.close + 1, t)
      surface.mesh.position.y = Math.max(level, 0.003)
      surface.mesh.visible = level < ROOM.height - 0.01
      surface.seconds.value = time
      surface.rough.value = 0.035 + 0.075 * smooth(line.rise, line.float, t)
      fishes.update(time)
      // 水に沈みきるまでは、どこにもいない
      fishes.object.scale.setScalar(t >= line.close - 1.2 ? 1 : 0)
      breath.object.position.set(eye.x + 0.05, eye.y - 0.2, eye.z - 0.42)
      breath.object.scale.setScalar(sunk > 0 ? 1 : 0)
      breath.update(time)
      ripples.setLevel(0.75 * smooth(line.float, line.close + 0.5, t))
      for (const [i, { at: [x, , z], wave, sink }] of drifts.entries()) {
        const loose = smooth(line.close - 0.4, line.blackout + 1, t) * sink
        pose.position.set(x + 0.09 * Math.sin(time * 0.4 + wave), Math.max(level - 0.006 - loose, 0.004), z + 0.09 * Math.cos(time * 0.33 + wave))
        const tilt = 0.05 + loose * 1.1
        pose.rotation.set(Math.sin(time * 0.7 + wave) * tilt, wave + time * 0.07, Math.cos(time * 0.6 + wave) * tilt)
        pose.scale.setScalar(level > 0.02 ? 1 : 0)
        pose.updateMatrix()
        papers.setMatrixAt(i, pose.matrix)
      }
      papers.instanceMatrix.needsUpdate = true
      glare.color.set(tint)
      glare.intensity = light * smooth(line.float, line.close + 0.6, t)
      glare.position.set(...lamp)
    },
  }
}
