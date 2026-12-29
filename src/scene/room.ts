import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  FogExp2,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  type Scene,
} from 'three/webgpu'
import { color, float, floor as floorNode, fract, hash, mix, sin, smoothstep, step, texture, time as timeNode, uniform, uv, vec2 } from 'three/tsl'
import type { Atmosphere } from '../anomaly/escalation.ts'
import { createMoonPicture } from '../broadcast/models/moon.ts'
import { bake } from '../core/profiler.ts'

/** 単位はメートル。TV は奥の壁（-Z 側）に置く。 */
export const ROOM = {
  width: 3.6,
  height: 2.4,
  backZ: -2.2,
  frontZ: 2.0,
  standHeight: 0.42,
  standDepth: 0.42,
} as const

/** 奥の壁の窓。x・y は中心 */
export const WINDOW = { x: 1.4, y: 1.65, width: 0.55, height: 0.9 } as const

/** 玄関。プレイヤーの背後（+Z 側の壁）にある。 */
export const DOOR = { x: 0.5, width: 0.8, height: 1.95, corridorDepth: 1.9 } as const

const MOOD = {
  background: 0x030407,
  fogDensity: 0.09,
  ambientSky: 0x36445e,
  ambientGround: 0x0c0907,
  ambientIntensity: 1.6,
  windowColor: 0x6b8fc9,
  windowIntensity: 0.5,
  windowGlass: 0x141f33,
  /** 枕元の電気スタンド。就寝時に消える唯一の明かり */
  lampColor: 0xffb070,
  lampIntensity: 0.45,
  /** 侵食で部屋が染まる色 */
  erosionTint: 0x8a1410,
  fireColor: 0xff3a12,
  fireIntensity: 1.6,
  /** 遠方の爆発の閃光と、真夜中の窓に差す昼の光 */
  flashColor: 0xf4f8ff,
  flashIntensity: 26,
  daylightColor: 0xffe2b0,
  daylightIntensity: 5,
  /** 向かいの建物の、部屋の明かり */
  neighborColor: 0xffd9a0,
  neighborIntensity: 0.9,
  /** ANM-21 の後に窓を走る赤い光 */
  heatColor: 0xff2408,
  heatIntensity: 8,
  /** ANM-23 の後に窓の外を流れる、人の持つ明かり */
  processionColor: 0xffc477,
  petalColor: 0xe6a9bf,
  /** ANM-54 の後に窓の外へ居座る月。中心の位置（ガラスの左下が原点）と半径、室内へ差す光 */
  moonAt: [0.66, 0.56],
  moonRadius: 0.3,
  moonColor: 0xc9d6ff,
  moonIntensity: 1.5,
  corridorColor: 0xa9c4d8,
  corridorIntensity: 5,
} as const

export interface Room {
  bed: Group
  update(atmosphere: Atmosphere): void
}

export function createRoom(scene: Scene): Room {
  scene.background = new Color(MOOD.background)
  const fog = new FogExp2(MOOD.background, MOOD.fogDensity)
  scene.fog = fog

  const room = new Group()
  const wall = new MeshStandardMaterial({ color: 0x77726a, roughness: 0.95 })
  const wood = new MeshStandardMaterial({ color: 0x3b2618, roughness: 0.5 })
  const floor = new MeshStandardMaterial({ color: 0x4a3525, roughness: 0.6 })
  const fabric = new MeshStandardMaterial({ color: 0x39465c, roughness: 1 })
  const linen = new MeshStandardMaterial({ color: 0xa39f98, roughness: 0.95 })
  const leather = new MeshStandardMaterial({ color: 0x14110f, roughness: 0.45 })
  const metal = new MeshStandardMaterial({ color: 0xa8adb3, roughness: 0.3, metalness: 0.9 })

  const box = (
    size: [number, number, number],
    position: [number, number, number],
    material: MeshStandardMaterial | MeshBasicMaterial,
    parent: Group = room,
  ): Mesh => {
    const mesh = new Mesh(new BoxGeometry(...size), material)
    mesh.position.set(...position)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }

  const depth = ROOM.frontZ - ROOM.backZ
  const midZ = (ROOM.frontZ + ROOM.backZ) / 2
  const t = 0.1
  box([ROOM.width, t, depth], [0, -t / 2, midZ], floor)
  box([ROOM.width, t, depth], [0, ROOM.height + t / 2, midZ], wall)
  // 奥の壁: 窓の左右と上下。壁際の家具とともに、ANM-46 の結末で突き破られる
  const backZ = ROOM.backZ - t / 2
  const wallEdge = ROOM.width / 2
  const windowLeft = WINDOW.x - WINDOW.width / 2
  const windowRight = WINDOW.x + WINDOW.width / 2
  const sill = WINDOW.y - WINDOW.height / 2
  const lintel = WINDOW.y + WINDOW.height / 2
  const backWall = new Group()
  room.add(backWall)
  box([windowLeft + wallEdge, ROOM.height, t], [(windowLeft - wallEdge) / 2, ROOM.height / 2, backZ], wall, backWall)
  box([wallEdge - windowRight, ROOM.height, t], [(windowRight + wallEdge) / 2, ROOM.height / 2, backZ], wall, backWall)
  box([WINDOW.width, sill, t], [WINDOW.x, sill / 2, backZ], wall, backWall)
  box([WINDOW.width, ROOM.height - lintel, t], [WINDOW.x, (ROOM.height + lintel) / 2, backZ], wall, backWall)
  for (const side of [-1, 1]) {
    box([t, ROOM.height, depth], [side * (ROOM.width / 2 + t / 2), ROOM.height / 2, midZ], wall)
  }

  // 玄関のある背後の壁: ドアの左右と上
  const frontZ = ROOM.frontZ + t / 2
  const doorLeft = DOOR.x - DOOR.width / 2
  const doorRight = DOOR.x + DOOR.width / 2
  const half = ROOM.width / 2
  box([doorLeft + half, ROOM.height, t], [(doorLeft - half) / 2, ROOM.height / 2, frontZ], wall)
  box([half - doorRight, ROOM.height, t], [(doorRight + half) / 2, ROOM.height / 2, frontZ], wall)
  box([DOOR.width, ROOM.height - DOOR.height, t], [DOOR.x, (ROOM.height + DOOR.height) / 2, frontZ], wall)

  // ドアの外の共用廊下
  const corridorZ = ROOM.frontZ + t + DOOR.corridorDepth / 2
  const corridorWidth = DOOR.width + 0.5
  box([corridorWidth, t, DOOR.corridorDepth], [DOOR.x, -t / 2, corridorZ], floor)
  box([corridorWidth, t, DOOR.corridorDepth], [DOOR.x, ROOM.height + t / 2, corridorZ], wall)
  box([corridorWidth, ROOM.height, t], [DOOR.x, ROOM.height / 2, corridorZ + DOOR.corridorDepth / 2], wall)
  for (const side of [-1, 1]) {
    box([t, ROOM.height, DOOR.corridorDepth], [DOOR.x + (side * corridorWidth) / 2, ROOM.height / 2, corridorZ], wall)
  }
  const door = new Group()
  door.position.set(doorRight, 0, frontZ)
  const steel = new MeshStandardMaterial({ color: 0x3c4a4c, roughness: 0.55, metalness: 0.3 })
  box([DOOR.width, DOOR.height, 0.04], [-DOOR.width / 2, DOOR.height / 2, 0], steel, door)
  const knob = box([0.03, 0.14, 0.05], [0.09 - DOOR.width, 1.0, -0.035], metal, door)
  room.add(door)

  // テレビ台
  const standZ = ROOM.backZ + ROOM.standDepth / 2 + 0.03
  box([2.1, 0.05, ROOM.standDepth], [0, ROOM.standHeight - 0.025, standZ], wood, backWall)
  box([2.1, 0.05, ROOM.standDepth], [0, 0.05, standZ], wood, backWall)
  for (const x of [-1.025, 0, 1.025]) {
    box([0.05, ROOM.standHeight - 0.05, ROOM.standDepth], [x, (ROOM.standHeight - 0.05) / 2, standZ], wood, backWall)
  }

  // ベッド（左の壁沿い）
  const bed = new Group()
  box([0.96, 0.22, 2.0], [-1.3, 0.11, -0.7], wood, bed)
  box([0.92, 0.2, 1.94], [-1.3, 0.32, -0.7], linen, bed)
  const blanket = box([0.98, 0.1, 1.3], [-1.3, 0.45, -0.37], fabric, bed)
  const pillow = box([0.6, 0.12, 0.36], [-1.3, 0.47, -1.4], linen, bed)
  pillow.rotation.x = 0.12
  room.add(bed)

  // 枕元の電気スタンド
  const shadeColor = new Color(MOOD.lampColor)
  const shade = new MeshBasicMaterial({ color: shadeColor })
  const lampAt = [-1.35, 1.0, ROOM.backZ + 0.2] as const
  for (const [radius, height, y] of [[0.09, 0.02, 0.01], [0.01, 0.92, 0.47]] as const) {
    const part = new Mesh(new CylinderGeometry(radius, radius, height, 20), leather)
    part.position.set(lampAt[0], y, lampAt[2])
    backWall.add(part)
  }
  const lampShade = new Mesh(new CylinderGeometry(0.06, 0.1, 0.16, 24), shade)
  lampShade.position.set(...lampAt)
  backWall.add(lampShade)

  // 窓と半開きのカーテン（奥の壁の右側）
  // 遠方被害の後は、街並みの影の向こうで空が赤く燃える
  const fire = uniform(0)
  const daylight = uniform(0)
  const flash = uniform(0)
  const darkness = uniform(0)
  const crowded = uniform(0)
  const heat = uniform(0)
  const procession = uniform(0)
  const petals = uniform(0)
  const moon = uniform(0)
  const skyline = hash(floorNode(uv().x.mul(11))).mul(0.16).add(0.1)
  const burning = step(skyline, uv().y).mul(float(1).sub(uv().y).pow(1.6)).mul(fire)
  const glassMaterial = new MeshBasicNodeMaterial()
  // 昼の光と閃光は、街並みの影だけを残して空を塗り替える
  const above = step(skyline, uv().y).mul(0.75).add(0.25)
  // 建物の窓が一部屋ずつ点く。crowded が 1 で、残らず点いた状態になる
  const cell = uv().mul(vec2(33, 60))
  const pane = step(0.3, fract(cell.x)).mul(step(0.42, fract(cell.y))).mul(float(1).sub(step(skyline, uv().y)))
  const roomId = floorNode(cell.x).add(floorNode(cell.y).mul(57))
  const lit = pane.mul(step(hash(roomId), crowded.mul(1.01).sub(0.005))).mul(hash(roomId.add(911)).mul(0.5).add(0.2))
  const dusk = mix(color(MOOD.windowGlass), color(MOOD.fireColor), burning)
  const night = mix(dusk, color(MOOD.neighborColor), lit).mul(float(1).sub(darkness.mul(0.93)))
  // 通りを同じ方角へ流れていく明かりの列。3列がそれぞれの速さで歩く
  const lane = uv().y.mul(34)
  const street = vec2(uv().x.mul(17).add(timeNode.mul(floorNode(lane).mul(0.13).add(0.45))), lane)
  const walker = hash(floorNode(street.x).add(floorNode(lane).mul(57)))
  const torch = smoothstep(0.34, 0.08, fract(street).sub(0.5).length()).mul(step(walker, 0.62)).mul(step(1, lane)).mul(step(lane, 4))
  const walked = mix(night, color(MOOD.processionColor), torch.mul(procession))
  // 下から上へ舞う花びら
  const drift = vec2(uv().x.mul(10).add(sin(uv().y.mul(7).add(timeNode.mul(0.7))).mul(0.5)).add(timeNode.mul(0.3)), uv().y.mul(16).add(100).sub(timeNode.mul(0.8).mod(100)))
  const petal = hash(floorNode(drift.x).add(floorNode(drift.y).mul(131)))
  const blossom = smoothstep(0.3, 0.2, fract(drift).sub(0.5).mul(vec2(1, 1.5)).length()).mul(step(petal, 0.16))
  const strewn = mix(walked, color(MOOD.petalColor).mul(petal.mul(3).add(0.35)), blossom.mul(petals))
  // 街並みの影の後ろから昇り、窓を塞ぐほど大きい月
  const moonAt = vec2(MOOD.moonAt[0], moon.mul(MOOD.moonAt[1] + MOOD.moonRadius + 0.1).sub(MOOD.moonRadius + 0.1))
  const disc = uv().sub(moonAt).div(vec2((MOOD.moonRadius * WINDOW.height) / WINDOW.width, MOOD.moonRadius))
  const surface = texture(bake('月', () => createMoonPicture(512, true)), disc.mul(0.5).add(0.5)).rgb
  const rim = smoothstep(1, 0.985, disc.length())
  const moonGlow = color(MOOD.moonColor).mul(smoothstep(2.2, 0.9, disc.length()).pow(2).mul(0.16))
  const moonlit = strewn.add(moonGlow.mul(step(skyline, uv().y)).mul(moon))
  const watched = mix(moonlit, surface.mul(1.1), rim.mul(step(skyline, uv().y)).mul(step(0.001, moon)))
  const noon = mix(watched, color(MOOD.daylightColor), daylight.mul(above))
  const scorched = mix(noon, color(MOOD.heatColor).mul(1.6), heat.mul(above))
  glassMaterial.colorNode = mix(scorched, color(MOOD.flashColor).mul(3), flash.mul(above))
  const glass = new Mesh(new PlaneGeometry(WINDOW.width, WINDOW.height), glassMaterial)
  glass.position.set(WINDOW.x, WINDOW.y, ROOM.backZ + 0.01)
  room.add(glass)
  // 襲来の時だけ窓の絵を外し、外に立つものが見えるよう奥の夜空に替える
  const outside = new Mesh(new PlaneGeometry(2.4, 2.6), glassMaterial)
  outside.position.set(WINDOW.x + 0.5, WINDOW.y + 0.2, ROOM.backZ - 1.2)
  outside.visible = false
  room.add(outside)
  box([0.03, 0.9, 0.03], [1.4, 1.65, ROOM.backZ + 0.02], metal, backWall)
  for (let i = 0; i < 4; i++) {
    box([0.055, 1.1, 0.05], [1.12 + i * 0.05, 1.62, ROOM.backZ + 0.06 + (i % 2) * 0.02], fabric, backWall)
  }

  // 仕事帰りの小物: 鞄・ローテーブル・缶・コンビニ弁当
  const bag = box([0.4, 0.28, 0.12], [1.4, 0.14, -1.55], leather)
  bag.rotation.y = -0.5
  box([0.6, 0.03, 0.36], [0.85, 0.3, -1.15], wood)
  for (const [x, z] of [[0.6, -1.28], [1.1, -1.28], [0.6, -1.02], [1.1, -1.02]] as const) {
    box([0.03, 0.29, 0.03], [x, 0.145, z], wood)
  }
  box([0.2, 0.04, 0.14], [0.78, 0.335, -1.13], leather)
  const can = new Mesh(new CylinderGeometry(0.033, 0.033, 0.12, 20), metal)
  can.position.set(1.0, 0.375, -1.18)
  can.castShadow = true
  room.add(can)

  scene.add(room)

  const ambientSky = new Color(MOOD.ambientSky)
  const ambientGround = new Color(MOOD.ambientGround)
  const background = new Color(MOOD.background)
  const erosionTint = new Color(MOOD.erosionTint)
  const windowColor = new Color(MOOD.windowColor)
  const fireColor = new Color(MOOD.fireColor)
  const daylightColor = new Color(MOOD.daylightColor)
  const flashColor = new Color(MOOD.flashColor)
  const moonColor = new Color(MOOD.moonColor)
  const heatColor = new Color(MOOD.heatColor)
  const ambient = new HemisphereLight(MOOD.ambientSky, MOOD.ambientGround, MOOD.ambientIntensity)
  const windowLight = new PointLight(MOOD.windowColor, MOOD.windowIntensity, 4, 2)
  windowLight.position.set(1.4, 1.7, ROOM.backZ + 0.35)
  const lampLight = new PointLight(MOOD.lampColor, MOOD.lampIntensity, 3, 2)
  lampLight.position.set(lampAt[0] + 0.05, lampAt[1] + 0.05, lampAt[2] + 0.18)
  const corridorLight = new PointLight(MOOD.corridorColor, 0, 4.5, 2)
  corridorLight.position.set(DOOR.x + 0.2, 2.15, ROOM.frontZ + 1.5)
  scene.add(ambient, windowLight, lampLight, corridorLight)

  return {
    bed,
    update(atmosphere) {
      const { redness } = atmosphere
      fog.density = MOOD.fogDensity * atmosphere.fog
      fog.color.copy(background).lerp(erosionTint, redness * 0.12)
      ambient.intensity = MOOD.ambientIntensity * atmosphere.ambient
      ambient.color.copy(ambientSky).lerp(erosionTint, redness)
      ambient.groundColor.copy(ambientGround).lerp(erosionTint, redness * 0.3)
      lampLight.intensity = MOOD.lampIntensity * atmosphere.lamp
      shade.color.copy(shadeColor).multiplyScalar(0.03 + 0.97 * atmosphere.lamp)
      const opened = atmosphere.breakIn !== null || atmosphere.peeper !== null || atmosphere.paleFace !== null
      backWall.visible = atmosphere.crash === null
      glass.visible = !opened && atmosphere.crash === null
      outside.visible = opened
      fire.value = atmosphere.fire
      daylight.value = atmosphere.daylight
      flash.value = atmosphere.flash
      darkness.value = atmosphere.darkness
      crowded.value = atmosphere.crowded
      heat.value = atmosphere.heat
      procession.value = atmosphere.procession
      petals.value = atmosphere.petals
      moon.value = atmosphere.moon
      // 下から押されるように、布団の上面だけが持ち上がる
      blanket.scale.y = 1 + atmosphere.bedSwell * 0.7
      windowLight.color
        .copy(windowColor)
        .lerp(fireColor, atmosphere.fire)
        .lerp(moonColor, atmosphere.moon)
        .lerp(daylightColor, atmosphere.daylight)
        .lerp(heatColor, atmosphere.heat)
        .lerp(flashColor, atmosphere.flash)
      windowLight.intensity =
        MOOD.windowIntensity * (1 - 0.95 * atmosphere.darkness) +
        MOOD.neighborIntensity * atmosphere.crowded +
        (MOOD.fireIntensity - MOOD.windowIntensity) * atmosphere.fire +
        MOOD.moonIntensity * atmosphere.moon +
        MOOD.daylightIntensity * atmosphere.daylight +
        MOOD.heatIntensity * atmosphere.heat +
        MOOD.flashIntensity * atmosphere.flash
      door.rotation.y = atmosphere.door * 1.75 + atmosphere.doorShake * 0.012
      knob.rotation.z = atmosphere.knob * 1.25
      corridorLight.intensity = MOOD.corridorIntensity * atmosphere.door
    },
  }
}
