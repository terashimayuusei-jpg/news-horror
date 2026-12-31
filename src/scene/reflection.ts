import { Group, HalfFloatType, LinearSRGBColorSpace, PerspectiveCamera, RenderTarget, type Scene, type Texture, type WebGPURenderer } from 'three/webgpu'
import { markDynamic, type SurfaceLibrary } from '../broadcast/kit.ts'
import type { SoakedKit } from '../broadcast/models/soakedFigures.ts'
import { type Arm, createPasserby } from './passerby.ts'
import { SCREEN } from './tv.ts'

/**
 * 暗くなったテレビの画面への、部屋の映り込み（ANM-35）。
 * 映り込みを毎フレーム撮らずに済むよう、後ろの人が近づいた3段階を、準備のときに1枚ずつ撮っておく
 */
const REFLECTION = {
  size: [512, 288],
  /** 椅子に座った自分の、頭の位置 */
  self: [0, 1.07, 0.6],
  /** 後ろの人の立つ所（X・Z）と、かがみ・首の向き */
  guest: [
    { at: [0.62, 1.5], bow: 0, look: [0, -0.1] },
    { at: [-0.5, 1.15], bow: 0.05, look: [-0.1, -0.24] },
    { at: [0.27, 0.98], bow: 0.3, look: [0.12, -0.3] },
  ],
} as const

export interface Reflection {
  /** 近づいた段階ごとの絵。撮る前は真っ黒 */
  pictures: readonly Texture[]
  /** 部屋を、画面の奥から撮る。部屋は、撮りたい明るさに整えておく */
  shoot(renderer: WebGPURenderer, scene: Scene, library: SurfaceLibrary, kit: SoakedKit): Promise<void>
}

export function createReflection(): Reflection {
  const targets = REFLECTION.guest.map((_, i) => {
    const target = new RenderTarget(...REFLECTION.size, { type: HalfFloatType, samples: 4, colorSpace: LinearSRGBColorSpace })
    target.texture.name = `テレビへの映り込み ${i}`
    return target
  })
  return {
    pictures: targets.map(({ texture }) => texture),
    async shoot(renderer, scene, library, kit) {
      const people = new Group()
      const [x, y, z] = REFLECTION.self
      const self = createPasserby(library, { coat: 0x1c212b, seed: 3, skin: 0x191513, arms: [-1, 1].map((s): Arm => ({ elbow: [s * 0.24, 0.95, 0], wrist: [s * 0.2, 0.62, 0.08] })) })
      self.object.position.set(x, y - 1.6, z)
      self.object.rotation.y = Math.PI
      const guest = kit.create(1)
      people.add(self.object, guest.object)
      markDynamic(people)
      scene.add(people)
      // 目を、画面に対して裏側へ折り返した所から撮る。画面の手前にある物だけが映る
      const depth = z - SCREEN.z
      const camera = new PerspectiveCamera((Math.atan(SCREEN.height / 2 / depth) * 360) / Math.PI, SCREEN.width / SCREEN.height, depth + 0.03, 12)
      camera.position.set(0, SCREEN.y, SCREEN.z - depth)
      camera.rotation.y = Math.PI
      for (const [i, target] of targets.entries()) {
        const { at, bow, look } = REFLECTION.guest[i]

        guest.object.position.set(at[0], 0, at[1])
        guest.object.rotation.set(bow, Math.PI, 0, 'YXZ')
        guest.look(look[0], look[1])
        renderer.setRenderTarget(target)
        const compiled = renderer.compileAsync(scene, camera)
        renderer.setRenderTarget(null)
        await compiled
        renderer.setRenderTarget(target)
        renderer.render(scene, camera)
        renderer.setRenderTarget(null)
      }
      scene.remove(people)
    },
  }
}
