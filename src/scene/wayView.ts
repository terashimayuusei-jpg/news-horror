/**
 * 帰り道の現像。映像をいったん別の面に描き、接地の陰（contactShade.ts）を掛けてから画面へ出す。
 * 大きな面を使うので、歩いている間だけ持つ。陰を付けない環境では、そのまま画面に描く
 */
import { DepthTexture, HalfFloatType, LinearSRGBColorSpace, type PerspectiveCamera, RenderPipeline, RenderTarget, type Scene, Vector2, type WebGPURenderer } from 'three/webgpu'
import { texture, vec4 } from 'three/tsl'
import { QUALITY } from '../broadcast/broadcastConfig.ts'
import { type ContactShade, createContactShade } from '../broadcast/contactShade.ts'

export interface WayView {
  render(scene: Scene, camera: PerspectiveCamera): void
  /** 歩き終えたら、面のメモリを空ける。シェーダーは、次の日も使うので残す */
  release(): void
  dispose(): void
}

export function createWayView(renderer: WebGPURenderer): WayView {
  const shaded = QUALITY.contactShade && (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true
  const size = new Vector2()
  let made: { target: RenderTarget; contact: ContactShade; output: RenderPipeline } | null = null

  const open = (): NonNullable<typeof made> => {
    // 自室と同じ形式にして、先に作ったシェーダーを使い回す
    const target = new RenderTarget(1, 1, { type: HalfFloatType, samples: renderer.samples, colorSpace: LinearSRGBColorSpace })
    target.texture.name = '帰り道'
    const contact = createContactShade((target.depthTexture = new DepthTexture(1, 1)))
    return { target, contact, output: new RenderPipeline(renderer, vec4(texture(target.texture).rgb.mul(contact.level), 1)) }
  }
  const resize = (width: number, height: number): void => {
    if (!made || (made.target.width === width && made.target.height === height)) return
    made.target.setSize(width, height)
    made.contact.setSize(width, height)
  }
  return {
    render(scene, camera) {
      if (!shaded) {
        renderer.render(scene, camera)
        return
      }
      const { target, contact, output } = (made ??= open())
      renderer.getDrawingBufferSize(size)
      resize(size.x, size.y)
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      contact.render(renderer, camera)
      renderer.setRenderTarget(null)
      output.render()
    },
    release: () => resize(1, 1),
    dispose() {
      if (!made) return
      made.output.dispose()
      made.contact.dispose()
      made.target.depthTexture?.dispose()
      made.target.dispose()
      made = null
    },
  }
}
