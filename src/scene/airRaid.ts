import { CustomBlending, Mesh, MeshBasicNodeMaterial, type Node, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type PointLight, type Texture, type Vector3Tuple } from 'three/webgpu'
import { atan, color, exp, float, max, mix, sin, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { TIMELINE } from '../anomaly/escalation.ts'
import { smooth } from '../broadcast/kit.ts'
import type { FatalScene } from './fatalScenes.ts'
import { createPuffVolume, type NoiseVolume } from './noiseVolume.ts'
import { OUTSIDE, ROOM, WINDOW } from './room.ts'
import type { WindowBreak } from './windowBreak.ts'

/** 窓の外の空襲。位置と長さは、夜空の板（OUTSIDE）の左下を原点にした m */
const RAID = {
  /** 街並みの稜線の高さ */
  horizon: 0.57,
  /** 落ちる順の、着弾する位置の X・火球の半径・落ちてくる傾き（横／縦） */
  strikes: [
    { x: 1.42, size: 0.13, slant: 0.42 },
    { x: 0.86, size: 0.17, slant: 0.3 },
    { x: 1.2, size: 0.26, slant: 0.36 },
  ],
  /** 光が夜空を横切る秒数 */
  fallSeconds: 0.85,
  /** この部屋へ来る光が見える位置 */
  incoming: [1.33, 1.5],
  /** 部屋を照らす、着弾の光と、割れた窓から差す火の色 */
  flashColor: 0xffd9a8,
  fireColor: 0xff6a1e,
  blastLight: 34,
  fireLight: 5.5,
} as const

/** 温度（0〜）に応じた炎の色。暗い赤 → 橙 → 白 */
const flameColor = (heat: Node<'float'>): Node<'vec3'> =>
  color(0xb01404)
    .mul(smoothstep(0, 0.35, heat).mul(0.9))
    .add(color(0xff7a1c).mul(smoothstep(0.2, 0.8, heat).mul(1.5)))
    .add(color(0xffe6b8).mul(smoothstep(0.65, 1.5, heat).mul(3.2)))

/** 街へ落ちる光・立ち上る火球と煙・雲の照り返し・こちらへ来る最後の光。town は窓の外の街並みの絵。 */
export function createAirRaid(glare: PointLight, noiseAt: NoiseVolume, town: Texture, windowBreak: WindowBreak): FatalScene {
  const line = TIMELINE.airRaid
  const puffAt = createPuffVolume()
  const [seconds, approach, blast] = [uniform(0), uniform(0), uniform(-1)]
  const at = uv().mul(vec2(OUTSIDE.width, OUTSIDE.height))
  const picture = texture(town)
  const sky = smoothstep(0.72, 0.95, picture.r)
  const billow = (p: Node<'vec3'>): Node<'float'> => puffAt(p).mul(0.74).add(puffAt(p.mul(3.1)).mul(0.26))
  const cloud = smoothstep(-0.12, 0.5, noiseAt(vec3(at.x.mul(1.5), at.y.mul(3.4), seconds.mul(0.03).add(5)), 4))

  // 光は足し合わせ、煙は後ろを覆う
  let light: Node<'vec3'> = vec3(0)
  let smoke: Node<'vec3'> = vec3(0)
  let clear: Node<'float'> = float(1)
  for (const [i, { x, size, slant }] of RAID.strikes.entries()) {
    const age = seconds.sub(line.impacts[i])
    const lit = step(0, age)
    // 落ちてくる弾頭と、空に残る光の筋
    const fallen = age.div(RAID.fallSeconds).add(1)
    const height = float(OUTSIDE.height * 1.05 - RAID.horizon).mul(fallen.oneMinus().max(0))
    const ground = vec2(x, RAID.horizon)
    const along = vec2(slant, 1).normalize()
    const head = ground.add(vec2(slant, 1).mul(height))
    const away = at.sub(head)
    const behind = away.dot(along)
    const across = away.sub(along.mul(behind)).length()
    const ripple = noiseAt(vec3(at.mul(9), seconds.mul(2)), 2).mul(0.35).add(1)
    const trail = exp(across.div(behind.max(0).mul(0.014).add(0.0045)).pow(2).negate())
      .mul(exp(behind.mul(-2.1)))
      .mul(step(0, behind))
      .mul(ripple)
    const tip = exp(away.length().div(0.013).pow(2).negate()).mul(5).add(exp(away.length().mul(-34)).mul(0.9))
    const flying = step(0, fallen).mul(lit.oneMinus())
    light = light.add(color(0xffb060).mul(trail.mul(1.7).mul(step(0, fallen)).mul(exp(age.max(0).mul(-4))))).add(color(0xfff2dc).mul(tip).mul(flying))

    // 火球は、膨らみながら昇り、冷えて煙になる
    const grow = exp(age.max(0).mul(-2.6)).oneMinus()
    const radius = grow.mul(0.72).add(0.28).mul(size)
    const center = ground.add(vec2(0, age.max(0).sqrt().mul(size * 0.95)))
    const local = at.sub(center).div(radius)
    const swirl = billow(vec3(local.x.mul(1.25), local.y.mul(1.25).sub(age.mul(0.55)), age.mul(0.3).add(i * 1.7)))
    // 昇った煙の下に、くびれた柱が残る
    const column = vec2(at.x.sub(x).div(size * 0.5), at.y.sub(RAID.horizon).div(size).sub(0.4).div(1.1)).length()
    const reach = float(local.length()).min(column.add(0.12))
    const body = smoothstep(0, 0.3, reach.oneMinus().add(swirl.sub(0.45).mul(0.85))).mul(lit)
    const heat = exp(age.max(0).mul(-0.85)).mul(1.9).mul(swirl.oneMinus().mul(1.15).add(0.12)).sub(reach.mul(0.25)).max(0)
    const base = exp(at.sub(ground).mul(vec2(1, 1.7)).length().div(size).mul(-1.4)).mul(lit)
    const soot = mix(color(0x050303), color(0x4a2415), swirl.mul(base.add(0.25)))
    smoke = mix(smoke, soot.add(flameColor(heat)), body)
    clear = clear.mul(body.oneMinus())
    // 着弾の閃光が、空と雲の腹を照らし、街の火が残る
    const flash = exp(age.max(0).mul(-3.4)).mul(lit)
    const spread = exp(at.sub(ground).length().mul(-1.7))
    light = light
      .add(mix(color(0xff7a30), color(0xfff0d8), flash).mul(spread).mul(flash.mul(2.6).add(lit.mul(0.16))).mul(cloud.mul(0.9).add(0.35)))
      .add(color(0xff5a18).mul(base).mul(sin(seconds.mul(9).add(i * 2)).mul(0.12).add(0.8)).mul(0.9))
  }

  // こちらへ来る光。動かず、大きさだけが増していく
  const target = at.sub(vec2(...RAID.incoming))
  const girth = float(0.0105).div(float(1.03).sub(approach).max(0.03).pow(1.25))
  const gap = target.length()
  const turn = atan(target.y, target.x)
  const flare = noiseAt(vec3(turn.sin().mul(2.4), turn.cos().mul(2.4), seconds.mul(3.1)), 2).mul(0.55).add(1)
  const present = step(0.001, approach)
  const plasma = target.sub(vec2(girth.mul(0.7), girth.mul(2.1))).mul(vec2(1.5, 0.62)).length().div(girth.mul(2.2))
  const burning = smoothstep(1.1, 0, plasma.add(noiseAt(vec3(target.div(girth.mul(1.6)), seconds.mul(6)), 3).mul(0.55)))
  light = light
    .add(color(0xffffff).mul(exp(gap.div(girth).pow(2).negate()).mul(9).mul(present)))
    .add(color(0xffc27a).mul(exp(gap.div(girth.mul(3.2).mul(flare)).negate()).mul(2.4)).mul(present))
    .add(color(0xff7424).mul(burning).mul(1.6).mul(present))
    .add(color(0x9fb6ff).mul(exp(gap.mul(-2.2)).mul(approach.pow(3)).mul(0.7)))

  // 弾けた後は、窓の外がすべて炎と煙になる
  const burnt = step(0, blast)
  const cooled = blast.max(0)
  const roll = billow(vec3(at.x.mul(1.5), at.y.mul(1.5).sub(cooled.mul(0.9)), cooled.mul(0.25)))
  const flicker = noiseAt(vec3(at.x.mul(3.2), at.y.mul(1.7).sub(cooled.mul(2.6)), cooled.mul(0.8)), 4)
  const rage = roll.oneMinus().mul(1.25).add(flicker.mul(0.7)).sub(at.y.sub(RAID.horizon).mul(smoothstep(0, 2.4, cooled)).mul(0.42))
  const inferno = flameColor(rage.mul(exp(cooled.mul(-0.75)).mul(1.5).add(0.42)).max(0)).add(color(0x140806))

  const unlit = smoothstep(0.1, 0.25, picture.g).mul(sky.oneMinus()).mul(smoothstep(line.impacts[2], line.impacts[2] + 0.1, seconds))
  const far = smoke.mul(clear.oneMinus()).add(light.mul(clear.mul(0.75).add(0.25))).mul(sky)
  // 街並みの縁も、背後の火でわずかに明るむ。電気は、最後の着弾で落ちる
  const near = light.mul(sky.oneMinus()).mul(0.07)
  const cover = max(clear.oneMinus().mul(sky), unlit)
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor })
  material.colorNode = mix(vec4(far.add(near), cover), vec4(inferno, 1), burnt)
  const view = new Mesh(new PlaneGeometry(OUTSIDE.width, OUTSIDE.height), material)
  view.position.set(OUTSIDE.x, OUTSIDE.y, OUTSIDE.z + 0.01)

  const lampAt: Vector3Tuple = [WINDOW.x - 0.12, WINDOW.y, ROOM.backZ + 0.3]
  return {
    object: view,
    update(t, time) {
      seconds.value = t
      approach.value = smooth(line.incoming, line.burst + 0.5, t) * 0.55 + 0.5 * Math.min(Math.max((t - line.incoming) / (line.burst - line.incoming), 0), 1) ** 3
      blast.value = t - line.burst
      const broken = t >= line.burst
      // 近づく爆風のたびに、窓ガラスのひびが伸びる
      const cracks = line.booms.reduce((sum, at, i) => sum + (i === 0 ? 0 : 0.3 * smooth(at, at + 0.12, t)), 0)
      windowBreak.update(cracks + 0.35 * smooth(line.burst - 0.7, line.burst, t), broken ? t - line.burst : null, broken ? 1 : 0.6)
      const glint = Math.max(0, ...line.impacts.map((at, i) => (t >= at ? Math.exp((at - t) * 3.4) * (1.6 + i * 1.6) : 0)))
      const flutter = 0.8 + 0.12 * Math.sin(time * 13.7) + 0.08 * Math.sin(time * 29.3)
      glare.color.set(broken ? RAID.fireColor : RAID.flashColor)
      glare.intensity = broken
        ? RAID.blastLight * Math.exp((line.burst - t) * 3.2) + RAID.fireLight * flutter
        : glint + 16 * smooth(line.incoming, line.burst, t) ** 3
      glare.position.set(...lampAt)
    },
  }
}
