import { BoxGeometry, Color, FogExp2, Group, HemisphereLight, type Material, Mesh, MeshBasicNodeMaterial, MeshStandardMaterial, type Node, PlaneGeometry, PointLight, type Scene } from 'three/webgpu'
import { atan, color, cos, float, floor as floorNode, fract, hash, max, mix, sin, smoothstep, step, texture, time as timeNode, uniform, uv, vec2, vec3 } from 'three/tsl'
import { type Atmosphere, cardAt, cardCount, ESCALATION, isServed, stormGust, TIMELINE } from '../anomaly/escalation.ts'
import { addMesh, markDynamic, mergeStatic, smooth, type Vec3 } from '../broadcast/kit.ts'
import { createMoonPicture } from '../broadcast/models/moon.ts'
import { bake } from '../core/profiler.ts'
import { createBed, createEntryLamp, createFixtures, createFrontDoor, createLamp, createStand, createWindowFittings } from './furniture.ts'
import { createRoomSurfaces, type RoomSurfaces, TILE } from './roomSurfaces.ts'
import { projectUv } from './shapes.ts'
import { createScattering, TOPPLED, toppleLevel } from './wreck.ts'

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

/** 枕元の電気スタンドの、笠の位置 */
export const LAMP_AT = [-1.35, 1, ROOM.backZ + 0.2] as const

/** 襲来や空襲のときに、窓の奥へ立てる夜空の板。位置は中心 */
export const OUTSIDE = { width: 2.4, height: 2.6, x: WINDOW.x + 0.5, y: WINDOW.y + 0.2, z: ROOM.backZ - 1.2 } as const

/** 玄関。プレイヤーの背後（+Z 側の壁）にある。 */
export const DOOR = { x: 0.5, width: 0.8, height: 1.95, corridorDepth: 1.9 } as const
/** 玄関の天井の、人の動きで点く灯の位置 */
export const ENTRY_LAMP_AT: Vec3 = [DOOR.x, ROOM.height, 1.45]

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
  /** 普段から明かりの点いている部屋の割合 */
  neighborLit: 0.07,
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
  /** ANM-93 の後に、窓の外の街並みへ付く、食い千切られた跡。中心（ガラスの左下が原点）と半径（m） */
  bites: [[0.42, 0.172, 0.08], [0.255, 0.18, 0.062], [0.335, 0.098, 0.052]],
  /** ANM-98 の結末で、水に沈んだ部屋の色 */
  waterColor: 0x0a2b33,
  corridorColor: 0xa9c4d8,
  corridorIntensity: 5,
  /** 帰ってから座るまでの間だけ点く、玄関の灯と、その間に暗がりへ慣れた目の明るさ */
  entryColor: 0xffd0a0,
  entryIntensity: 8,
  entryAmbient: 1.2,
} as const

export interface Room {
  bed: Group
  /** 部屋の材質。壁紙の絵は、壊れる壁と、壁の幻覚でも使う */
  surfaces: RoomSurfaces
  update(atmosphere: Atmosphere): void
}

/** 郵便受けの蓋の開き。一度鳴ってから、腕に押し上げられ、引っ込むと落ちる。 */
function slotLift(t: number | null): number {
  if (t === null) return 0
  const { clack, reach, away } = TIMELINE.slotArm
  const rattle = 0.4 * smooth(clack - 0.1, clack, t) * (1 - smooth(clack + 0.05, clack + 0.14, t))
  return Math.max(rattle, smooth(reach - 0.35, reach, t) * (1 - smooth(away + 0.35, away + 0.5, t)))
}

/** 郵便受けの蓋の開き（ANM-99）。はがきが差し込まれるたびに、押し上げられる。 */
function cardLift(age: number | null): number {
  if (age === null) return 0
  const count = cardCount(age)
  const since = count === 0 ? Infinity : age - cardAt(count - 1)
  return 0.5 * smooth(0, 0.08, since) * (1 - smooth(0.3, 0.42, since))
}

export function createRoom(scene: Scene): Room {
  scene.background = new Color(MOOD.background)
  const fog = new FogExp2(MOOD.background, MOOD.fogDensity)
  scene.fog = fog

  const room = new Group()
  const surfaces = createRoomSurfaces()
  /** 壁・床・天井の板。模様が隣の板とつながるよう、部屋の座標で貼る */
  const slab = (size: Vec3, at: Vec3, material: Material, parent: Group = room, tile: number = TILE.wall, upright = false): void => {
    addMesh(parent, projectUv(new BoxGeometry(...size).translate(...at), tile, upright), material)
  }
  const { wall, floor } = surfaces
  const depth = ROOM.frontZ - ROOM.backZ
  const midZ = (ROOM.frontZ + ROOM.backZ) / 2
  const t = 0.1
  slab([ROOM.width, t, depth], [0, -t / 2, midZ], floor, room, TILE.floor, true)
  // 天井は、ANM-95 の結末で吹き飛ぶ
  const ceiling = markDynamic(new Group())
  slab([ROOM.width, t, depth], [0, ROOM.height + t / 2, midZ], wall, ceiling)
  room.add(ceiling)
  // 奥の壁: 窓の左右と上下。壁際の家具とともに、ANM-46 の結末で突き破られる
  const backZ = ROOM.backZ - t / 2
  const wallEdge = ROOM.width / 2
  const windowLeft = WINDOW.x - WINDOW.width / 2
  const windowRight = WINDOW.x + WINDOW.width / 2
  const sill = WINDOW.y - WINDOW.height / 2
  const lintel = WINDOW.y + WINDOW.height / 2
  const backWall = new Group()
  room.add(backWall)
  slab([windowLeft + wallEdge, ROOM.height, t], [(windowLeft - wallEdge) / 2, ROOM.height / 2, backZ], wall, backWall)
  slab([wallEdge - windowRight, ROOM.height, t], [(windowRight + wallEdge) / 2, ROOM.height / 2, backZ], wall, backWall)
  slab([WINDOW.width, sill, t], [WINDOW.x, sill / 2, backZ], wall, backWall)
  slab([WINDOW.width, ROOM.height - lintel, t], [WINDOW.x, (ROOM.height + lintel) / 2, backZ], wall, backWall)
  for (const side of [-1, 1]) {
    slab([t, ROOM.height, depth], [side * (ROOM.width / 2 + t / 2), ROOM.height / 2, midZ], wall)
  }

  // 玄関のある背後の壁: ドアの左右と上
  const frontZ = ROOM.frontZ + t / 2
  const doorLeft = DOOR.x - DOOR.width / 2
  const doorRight = DOOR.x + DOOR.width / 2
  const half = ROOM.width / 2
  slab([doorLeft + half, ROOM.height, t], [(doorLeft - half) / 2, ROOM.height / 2, frontZ], wall)
  slab([half - doorRight, ROOM.height, t], [(doorRight + half) / 2, ROOM.height / 2, frontZ], wall)
  slab([DOOR.width, ROOM.height - DOOR.height, t], [DOOR.x, (ROOM.height + DOOR.height) / 2, frontZ], wall)

  // ドアの外の共用廊下
  const corridorZ = ROOM.frontZ + t + DOOR.corridorDepth / 2
  const corridorWidth = DOOR.width + 0.5
  const vinyl = new MeshStandardMaterial({ color: 0x4a4f50, roughness: 0.5 })
  slab([corridorWidth, t, DOOR.corridorDepth], [DOOR.x, -t / 2, corridorZ], vinyl)
  slab([corridorWidth, t, DOOR.corridorDepth], [DOOR.x, ROOM.height + t / 2, corridorZ], wall)
  slab([corridorWidth, ROOM.height, t], [DOOR.x, ROOM.height / 2, corridorZ + DOOR.corridorDepth / 2], wall)
  for (const side of [-1, 1]) {
    slab([t, ROOM.height, DOOR.corridorDepth], [DOOR.x + (side * corridorWidth) / 2, ROOM.height / 2, corridorZ], wall)
  }
  const door = createFrontDoor(surfaces)
  const fixtures = createFixtures(surfaces)
  ceiling.add(fixtures.ceiling)

  const shadeLight = uniform(new Color(MOOD.lampColor))
  const bed = createBed(surfaces)
  // 電気スタンドは、足元を中心に倒れる
  const lampStand = markDynamic(new Group())
  const lamp = createLamp(surfaces, shadeLight.rgb)
  lampStand.position.set(LAMP_AT[0], 0, LAMP_AT[2])
  lamp.position.set(-LAMP_AT[0], 0, -LAMP_AT[2])
  lampStand.add(lamp)
  const belongings = createScattering(surfaces)
  backWall.add(createStand(surfaces), lampStand, createWindowFittings(surfaces), fixtures.back)
  room.add(bed.object, door.object, fixtures.room, markDynamic(fixtures.entrance), belongings.object)
  // 揃って消える奥の壁・揺れるドア・クリックできるベッドと、普段は映らない玄関は、部屋の他の物とまとめない
  mergeStatic(backWall)
  markDynamic(backWall)
  markDynamic(bed.object)
  mergeStatic(room)

  // 窓の外
  // 遠方被害の後は、街並みの影の向こうで空が赤く燃える
  const fire = uniform(0)
  const daylight = uniform(0)
  const flash = uniform(0)
  const darkness = uniform(0)
  const crowded = uniform(0)
  const unlit = uniform(0)
  const heat = uniform(0)
  const procession = uniform(0)
  const petals = uniform(0)
  const moon = uniform(0)
  // 街並みの絵。建物の面の明るさと、窓明かりの強さ・灯る順番が入っている
  const printed = texture(surfaces.town)
  // 食い千切られた所は、建物が消えて空になる
  const gnawed = uniform(0)
  const pane = uv().mul(vec2(WINDOW.width, WINDOW.height))
  let [eaten, torn]: Node<'float'>[] = [float(0), float(0)]
  for (const [i, [x, y, radius]] of MOOD.bites.entries()) {
    const from = pane.sub(vec2(x, y))
    // 食い千切られた縁。大小の裂け目を、一周に重ねる
    const around = atan(from.y, from.x).div(Math.PI * 2)
    const rip = (count: number): Node<'float'> => around.mul(count).add(i * 0.37).fract().sub(0.5).abs()
    const jaw = rip(7).mul(0.5).add(rip(17).mul(0.36)).add(0.84).mul(radius)
    const [reach, bitten] = [jaw.mul(gnawed.sub(i).clamp(0, 1).mul(0.3).add(0.7)), step(i + 0.01, gnawed)]
    eaten = max(eaten, step(from.length(), reach).mul(bitten))
    // 断面は下側の縁だけに出す。上側は電線の切れ端にも掛かり、点線が浮いて見える
    torn = max(torn, step(from.length(), reach.add(0.005)).mul(step(from.y, radius * -0.15)).mul(bitten))
  }
  const town = vec3(mix(printed.r, float(1), eaten), printed.g.mul(eaten.oneMinus()), printed.b)
  const sky = smoothstep(0.72, 0.95, town.r)
  const burning = sky.mul(float(1).sub(uv().y).pow(1.6)).mul(fire)
  const glassMaterial = new MeshBasicNodeMaterial()
  // 昼の光と閃光は、街並みに陰影を残して空を塗り替える
  const above = mix(town.r.mul(0.55).add(0.06), float(1), sky)
  // 建物の窓が一部屋ずつ点く。crowded が 1 で、残らず点いた状態になる
  const lit = town.g.mul(0.95).mul(step(town.b, max(crowded.sub(0.001), unlit.oneMinus().mul(MOOD.neighborLit).sub(0.001))))
  // 夜空は、街の明かりを映して地平ほど明るい
  // 齧られた縁には、砕けた断面が白く残る
  const stump = torn.sub(eaten).mul(sky.oneMinus())
  const gloom = color(MOOD.windowGlass).mul(mix(town.r.mul(1.1).add(0.1), uv().y.oneMinus().pow(1.5).mul(1.1).add(0.75), sky))
  const dusk = mix(gloom, color(MOOD.fireColor), burning.add(town.r.mul(fire).mul(sky.oneMinus()).mul(0.12)))
  const night = mix(dusk.add(color(MOOD.windowColor).mul(stump.mul(0.2))), color(MOOD.neighborColor), lit).mul(float(1).sub(darkness.mul(0.93)))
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
  const moonlit = strewn.add(moonGlow.mul(sky).mul(moon))
  const watched = mix(moonlit, surface.mul(1.1), rim.mul(sky).mul(step(0.001, moon)))
  // 明かりの点いた家が、回りながら右から左へ流れていく。near は、ガラスのすぐ外を横切る1軒の進み具合（0〜1）
  const [flown, near, gale] = [uniform(0), uniform(0), uniform(0)]
  const houseAt = (base: Node<'vec3'>, center: Node<'vec2'>, size: number, turn: Node<'float'>, shown: Node<'float'>, peopled: boolean): Node<'vec3'> => {
    const from = pane.sub(center)
    const p = vec2(from.x.mul(cos(turn)).add(from.y.mul(sin(turn))), from.y.mul(cos(turn)).sub(from.x.mul(sin(turn)))).div(size)
    const inside = (cx: number, cy: number, w: number, h: number) => step(p.x.sub(cx).abs(), float(w)).mul(step(p.y.sub(cy).abs(), float(h)))
    const roof = step(0.42, p.y).mul(step(p.y, p.x.abs().mul(-0.62).add(1.02)))
    const body = inside(0, -0.05, 0.82, 0.5).max(roof).max(inside(0.4, 0.86, 0.09, 0.2))
    // 引きちぎれた土台
    const roots = step(p.y, -0.5).mul(step(sin(p.x.mul(19)).mul(0.08).add(sin(p.x.mul(7.3)).mul(0.1)).sub(0.74), p.y)).mul(step(p.x.abs(), 0.76))
    const panes = inside(-0.42, 0.12, 0.17, 0.17).max(inside(0.36, 0.12, 0.17, 0.17)).max(inside(0.36, -0.32, 0.17, 0.13))
    const frames = inside(-0.42, 0.12, 0.014, 0.17).max(inside(0.36, 0.12, 0.014, 0.17)).max(inside(0.36, -0.32, 0.014, 0.13))
    // 窓辺に立って、こちらを見ている人
    const head = step(p.sub(vec2(-0.34, 0.15)).length(), 0.045)
    const figure = peopled ? head.max(step(p.sub(vec2(-0.34, 0)).div(vec2(0.075, 0.1)).length(), 1)) : float(0)
    const wall = mix(color(0x070b13), color(0x1e2838), smoothstep(-0.8, 0.5, p.y).mul(roof.mul(0.55).oneMinus()))
    const seen = mix(wall, color(MOOD.neighborColor).mul(0.92), panes.mul(frames.oneMinus()).mul(figure.mul(step(p.x, 0)).oneMinus()))
    return mix(base, seen, body.max(roots).mul(shown))
  }
  const started = step(0.001, flown)
  let sailed: Node<'vec3'> = watched
  for (const [x, y, size, speed] of [[0.1, 0.79, 0.026, 0.006], [0.47, 0.7, 0.036, 0.0085]] as const) {
    sailed = houseAt(sailed, vec2(fract(flown.mul(-speed / 0.8).add(x / 0.8)).mul(0.8).sub(0.1), sin(flown.mul(0.4).add(x * 20)).mul(0.012).add(y)), size, flown.mul(0.13).add(x * 9), started, false)
  }
  sailed = houseAt(sailed, vec2(near.mul(-0.95).add(0.76), near.sub(0.5).pow(2).mul(-0.3).add(0.47)), 0.15, near.mul(1.1).sub(0.62), step(0.001, near).mul(step(near, 0.999)), true)
  // 暴風のときに、ガラスを斜めに走る雨
  const slant = vec2(uv().x.mul(24).add(uv().y.mul(17)), uv().y.mul(2.6).sub(uv().x.mul(2.2)).add(timeNode.mul(6)))
  const drop = hash(floorNode(slant.x).add(floorNode(slant.y).mul(71)))
  const lashed = smoothstep(0.42, 0.05, fract(slant.x).sub(0.5).abs()).mul(smoothstep(0, 0.6, fract(slant.y))).mul(smoothstep(1, 0.8, fract(slant.y))).mul(step(drop, 0.34))
  const soaked = sailed.add(color(MOOD.windowColor).mul(lashed.mul(gale).mul(0.32)))
  const noon = mix(soaked, color(MOOD.daylightColor), daylight.mul(above))
  const scorched = mix(noon, color(MOOD.heatColor).mul(1.6), heat.mul(above))
  glassMaterial.colorNode = mix(scorched, color(MOOD.flashColor).mul(3), flash.mul(above))
  const glass = new Mesh(new PlaneGeometry(WINDOW.width, WINDOW.height), glassMaterial)
  glass.position.set(WINDOW.x, WINDOW.y, ROOM.backZ + 0.01)
  room.add(glass)
  // 襲来の時だけ窓の絵を外し、外に立つものが見えるよう奥の夜空に替える
  const outside = new Mesh(new PlaneGeometry(OUTSIDE.width, OUTSIDE.height), glassMaterial)
  outside.position.set(OUTSIDE.x, OUTSIDE.y, OUTSIDE.z)
  outside.visible = false
  room.add(outside)
  scene.add(room)

  const ambientSky = new Color(MOOD.ambientSky)
  const ambientGround = new Color(MOOD.ambientGround)
  const background = new Color(MOOD.background)
  const erosionTint = new Color(MOOD.erosionTint)
  const waterColor = new Color(MOOD.waterColor)
  const windowColor = new Color(MOOD.windowColor)
  const fireColor = new Color(MOOD.fireColor)
  const daylightColor = new Color(MOOD.daylightColor)
  const flashColor = new Color(MOOD.flashColor)
  const moonColor = new Color(MOOD.moonColor)
  const heatColor = new Color(MOOD.heatColor)
  const shadeColor = new Color(MOOD.lampColor)
  const ambient = new HemisphereLight(MOOD.ambientSky, MOOD.ambientGround, MOOD.ambientIntensity)
  const windowLight = new PointLight(MOOD.windowColor, MOOD.windowIntensity, 4, 2)
  windowLight.position.set(1.4, 1.7, ROOM.backZ + 0.35)
  const lampLight = new PointLight(MOOD.lampColor, MOOD.lampIntensity, 3, 2)
  lampLight.position.set(LAMP_AT[0] + 0.05, LAMP_AT[1] + 0.05, LAMP_AT[2] + 0.18)
  const corridorLight = new PointLight(MOOD.corridorColor, 0, 4.5, 2)
  corridorLight.position.set(DOOR.x + 0.2, 2.15, ROOM.frontZ + 1.5)
  scene.add(ambient, windowLight, lampLight, corridorLight)
  const corridorColor = new Color(MOOD.corridorColor)
  const entryColor = new Color(MOOD.entryColor)
  const entryGlow = uniform(0)
  ceiling.add(createEntryLamp(surfaces, color(MOOD.entryColor).mul(entryGlow.add(0.02))))

  return {
    bed: bed.object,
    surfaces,
    update(atmosphere) {
      const { redness } = atmosphere
      fog.density = MOOD.fogDensity * atmosphere.fog
      fog.color.copy(background).lerp(erosionTint, redness * 0.12).lerp(waterColor, atmosphere.submerged)
      const { entryLight } = atmosphere
      ambient.intensity = MOOD.ambientIntensity * atmosphere.ambient * (1 + MOOD.entryAmbient * entryLight)
      ambient.color.copy(ambientSky).lerp(erosionTint, redness)
      ambient.groundColor.copy(ambientGround).lerp(erosionTint, redness * 0.3)
      lampLight.intensity = MOOD.lampIntensity * atmosphere.lamp
      shadeLight.value.copy(shadeColor).multiplyScalar((atmosphere.staged?.ending === 'darkEyes' ? 0.002 : 0.03) + 0.97 * atmosphere.lamp)
      const opened = atmosphere.breakIn !== null || atmosphere.peeper !== null || atmosphere.paleFace !== null || atmosphere.staged?.ending === 'airRaid' || atmosphere.staged?.ending === 'skyEye' || (atmosphere.staged?.ending === 'capybaraFlood' && atmosphere.staged.seconds >= TIMELINE.capybaraFlood.near[3])
      backWall.visible = atmosphere.crash === null
      const { staged } = atmosphere
      ceiling.visible = staged?.ending !== 'abduction' || staged.seconds < TIMELINE.abduction.seams
      glass.visible = !opened && atmosphere.crash === null
      outside.visible = opened
      fire.value = atmosphere.fire
      daylight.value = atmosphere.daylight
      flash.value = atmosphere.flash
      darkness.value = atmosphere.darkness
      crowded.value = atmosphere.crowded
      unlit.value = atmosphere.unlit
      heat.value = atmosphere.heat
      procession.value = atmosphere.procession
      petals.value = atmosphere.petals
      moon.value = atmosphere.moon
      gnawed.value = atmosphere.gnawed
      flown.value = atmosphere.flyingTown ?? 0
      const since = (atmosphere.flyingTown ?? 0) - TIMELINE.flyingTown
      near.value = since > 0 ? Math.min((since % ESCALATION.flightEvery) / ESCALATION.flightSeconds, 1) : 0
      gale.value = atmosphere.stormRoom === null ? 0 : 0.4 * Math.min(atmosphere.stormRoom, 1) + 0.6 * stormGust(atmosphere.stormRoom).level
      bed.setSwell(atmosphere.bedSwell)
      belongings.update(atmosphere.wreck, isServed(atmosphere))
      const toppled = toppleLevel(atmosphere.wreck) * TOPPLED.lamp
      lampStand.rotation.z = toppled
      lampLight.position.x = LAMP_AT[0] + 0.05 - Math.sin(toppled) * LAMP_AT[1]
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
      door.setPose(atmosphere.door * 1.75 + atmosphere.doorShake * 0.012, atmosphere.knob, Math.max(slotLift(atmosphere.slotArm), cardLift(atmosphere.postcards)))
      // 玄関の灯は、廊下の灯を部屋の中へ移して兼ねる。灯を足すと、すべての材質が重くなる。灯が点くのは、ドアが閉まった後だけ
      const entered = entryLight > 0
      corridorLight.position.set(entered ? ENTRY_LAMP_AT[0] : DOOR.x + 0.2, entered ? ENTRY_LAMP_AT[1] - 0.12 : 2.15, entered ? ENTRY_LAMP_AT[2] : ROOM.frontZ + 1.5)
      corridorLight.color.copy(entered ? entryColor : corridorColor)
      corridorLight.distance = entered ? 9 : 4.5
      corridorLight.intensity = entered ? MOOD.entryIntensity * entryLight : MOOD.corridorIntensity * Math.abs(atmosphere.door)
      entryGlow.value = entryLight
    },
  }
}
