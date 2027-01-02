/**
 * 接地の陰。物と床の境目や、物どうしの隙間に光が届かない分を、映像の奥行きから求めて暗くする。
 * これがないと、置いた物が浮いて見える。粗い解像度で計算し、粗いまま、奥行きの近い画素どうしで馴らす。
 * 馴らしを映像と同じ解像度で行うと、それだけで約1ms かかった
 */
import { type DepthTexture, type Node, NodeMaterial, type PerspectiveCamera, QuadMesh, RenderTarget, Vector2, Vector4, type WebGPURenderer } from 'three/webgpu'
import { float, Fn, interleavedGradientNoise, ivec2, Loop, mix, screenCoordinate, texture, textureLoad, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { CONTACT } from './broadcastConfig.ts'

export interface ContactShade {
  /** 映像に掛ける明るさ（0〜1）。映像を貼る四角の中で使う */
  level: Node<'float'>
  setSize(width: number, height: number): void
  render(renderer: WebGPURenderer, camera: PerspectiveCamera): void
  dispose(): void
}

export function createContactShade(depth: DepthTexture): ContactShade {
  // 陰と、馴らすときに使う奥行きを入れる
  const target = new RenderTarget(1, 1, { depthBuffer: false })
  target.texture.name = '接地の陰'
  const smooth = new RenderTarget(1, 1, { depthBuffer: false })
  smooth.texture.name = '接地の陰（馴らし）'
  const size = uniform(new Vector2(1, 1))
  const half = uniform(new Vector2(1, 1))
  /** 画面の位置から、カメラから見た向きを求める値 */
  const lens = uniform(new Vector4())
  const near = uniform(0.1)
  const far = uniform(100)

  /** at（左上が原点の 0〜1）にある物までの距離（m） */
  const distanceAt = (at: Node<'vec2'>): Node<'float'> => {
    const pixel = ivec2(at.clamp(0, 0.9999).mul(size))
    const raw = float(textureLoad(depth, pixel).r)
    return near.mul(far).div(far.sub(raw.mul(far.sub(near)))) as Node<'float'>
  }
  /** 奥行きを読んだ画素の中心。ずらしたまま使うと、浅い角度で見る路面に縞が出る */
  const centerOf = (at: Node<'vec2'>): Node<'vec2'> => at.clamp(0, 0.9999).mul(size).floor().add(0.5).div(size) as Node<'vec2'>
  const placeAt = (at: Node<'vec2'>, distance: Node<'float'>): Node<'vec3'> =>
    vec3(at.x.mul(2).sub(1).add(lens.z).mul(lens.x).mul(distance), float(1).sub(at.y.mul(2)).add(lens.w).mul(lens.y).mul(distance), distance.negate())

  const { samples, reach, turns, bias, strength, distanceLimit } = CONTACT
  const material = new NodeMaterial()
  material.fragmentNode = Fn(() => {
    const at = centerOf(uv()).toVar()
    const distance = distanceAt(at).toVar()
    const here = placeAt(at, distance).toVar()
    const texel = vec2(1).div(size)
    // 縁をまたがないよう、奥行きの近い側の隣から面の向きを求める
    const side = (step: Node<'vec2'>): Node<'vec3'> => {
      const [a, b] = [at.add(step), at.sub(step)]
      const [da, db] = [distanceAt(a).toVar(), distanceAt(b).toVar()]
      return da.sub(distance).abs().lessThan(db.sub(distance).abs()).select(placeAt(a, da).sub(here), here.sub(placeAt(b, db))) as Node<'vec3'>
    }
    const normal = side(vec2(0, texel.y)).cross(side(vec2(texel.x, 0))).normalize().toVar()
    const spin = interleavedGradientNoise(screenCoordinate.xy).mul(Math.PI * 2).toVar()
    const aspect = size.y.div(size.x)
    const radius = distance.mul(reach).mul(lens.y).mul(2).toVar()
    const total = float(0).toVar()
    Loop(samples, ({ i }) => {
      const t = float(i).add(0.5).div(samples)
      const angle = t.mul(turns * Math.PI * 2).add(spin)
      const spot = centerOf(at.add(vec2(angle.cos().mul(aspect), angle.sin()).mul(t.mul(reach)))).toVar()
      const gap = placeAt(spot, distanceAt(spot)).sub(here).toVar()
      const far2 = gap.dot(gap).toVar()
      const near2 = float(1).sub(far2.div(radius.mul(radius))).max(0)
      total.addAssign(gap.dot(normal).sub(distance.mul(bias)).max(0).div(far2.sqrt().add(radius.mul(0.02))).mul(near2))
    })
    const shade = float(1).sub(total.div(samples).mul(strength)).clamp(0, 1)
    return vec4(mix(shade, float(1), distance.div(distanceLimit).clamp(0, 1)), distance.div(distanceLimit).clamp(0, 1).sqrt(), 0, 1)
  })()
  const quad = new QuadMesh(material)

  /** 縦横4画素の、奥行きの近い所だけを平均する。ざらつきの模様が、4画素で一巡するため */
  const smoothing = new NodeMaterial()
  smoothing.fragmentNode = Fn(() => {
    const at = uv()
    const own = texture(target.texture, at).toVar()
    const sum = own.r.mul(0.5).toVar()
    const weight = float(0.5).toVar()
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const found = texture(target.texture, at.add(vec2(x, y).div(half)))
      const close = float(1).sub(found.g.sub(own.g).abs().mul(CONTACT.edge)).max(0.001)
      sum.addAssign(found.r.mul(close))
      weight.addAssign(close)
    }
    return vec4(sum.div(weight).clamp(0, 1), 0, 0, 1)
  })()
  const smoothQuad = new QuadMesh(smoothing)

  return {
    level: texture(smooth.texture).r as unknown as Node<'float'>,
    setSize(width, height) {
      size.value.set(width, height)
      half.value.set(Math.ceil(width * CONTACT.scale), Math.ceil(height * CONTACT.scale))
      for (const each of [target, smooth]) each.setSize(half.value.x, half.value.y)
    },
    render(renderer, camera) {
      const m = camera.projectionMatrix.elements
      lens.value.set(1 / m[0], 1 / m[5], m[8], m[9])
      near.value = camera.near
      far.value = camera.far
      renderer.setRenderTarget(target)
      quad.render(renderer)
      renderer.setRenderTarget(smooth)
      smoothQuad.render(renderer)
    },
    dispose() {
      for (const each of [target, smooth]) each.dispose()
      for (const each of [material, smoothing]) each.dispose()
    },
  }
}
