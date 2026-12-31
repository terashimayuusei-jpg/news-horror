import { HalfFloatType, LinearSRGBColorSpace, MathUtils, type Object3D, PerspectiveCamera, RenderTarget, type Scene, type WebGPURenderer } from 'three/webgpu'
import type { SurfaceLibrary } from '../broadcast/kit.ts'
import type { Walker } from '../core/walker.ts'
import { createPasserby, type Passerby } from './passerby.ts'
import type { Monitor } from './traceKit.ts'

const SHOT = {
  size: [336, 264],
  fov: 50,
  /** 自分の後ろへ下がる長さと、カメラの高さ（m） */
  behind: 2.5,
  height: 2.2,
  /** この距離まで近づいたら写す（m） */
  within: 11,
  /** 何回に1回写し直すか */
  every: 4,
} as const

export interface OwnBack {
  monitor: Monitor
  /** 歩いている人の立つ所と向きを伝える */
  follow(walker: Pick<Walker, 'x' | 'z' | 'yaw' | 'distance'>, level: number): void
  /** hand は、写す間だけ隠す手元の物 */
  shoot(renderer: WebGPURenderer, hand: Object3D): void
  dispose(): void
}

/** ANM-43: 帰り道を歩く自分を、少し後ろから見下ろして写す。テレビに近い間だけ働く */
export function createOwnBack(library: SurfaceLibrary, scene: Scene): OwnBack {
  // 写す回数を減らすため、画面の多重サンプリングに合わせるのは、初めて写すとき
  const target = new RenderTarget(...SHOT.size, { type: HalfFloatType, colorSpace: LinearSRGBColorSpace })
  const camera = new PerspectiveCamera(SHOT.fov, SHOT.size[0] / SHOT.size[1], 0.1, 90)
  const monitor: Monitor = { picture: target.texture, screen: null, place: null, turned: 0 }
  let person: Passerby | null = null
  let frames = 0
  let fresh = false
  const at = { x: 0, z: 0, yaw: 0, distance: 0, level: 0 }
  return {
    monitor,
    follow({ x, z, yaw, distance }, level) {
      Object.assign(at, { x, z, yaw, distance, level })
      // 歩き始める前（準備のとき）は、必ず1枚写す
      if (distance === 0) fresh = true
    },
    shoot(renderer, hand) {
      const { place, screen, turned } = monitor
      if (!place || !screen) return
      const close = Math.hypot(place[0] - at.x, place[1] - at.z) < SHOT.within
      if (!close || (!fresh && frames++ % SHOT.every !== 0)) return
      fresh = false
      if (!person) {
        person = createPasserby(library, { coat: 0x6478a8, seed: 43, walking: true })
        person.object.traverse((part) => {
          part.castShadow = false
        })
        scene.add(person.object)
      }
      const [ax, az] = [-Math.sin(at.yaw), -Math.cos(at.yaw)]
      person.object.visible = true
      person.object.position.set(at.x, at.level, at.z)
      person.object.rotation.y = Math.atan2(ax, az) + turned * 2
      person.turnHead(turned * 1.1, 0)
      person.walk((at.distance / 0.74) * Math.PI)
      // 道からはみ出すと、壁の中から写してしまう
      const alongEnd = place[1] > 58
      const back = [at.x - ax * SHOT.behind, at.z - az * SHOT.behind] as const
      camera.position.set(
        alongEnd ? MathUtils.clamp(back[0], 43, 86) : MathUtils.clamp(back[0], 42.3, 45.7),
        at.level + SHOT.height,
        alongEnd ? MathUtils.clamp(back[1], 61.3, 64.7) : MathUtils.clamp(back[1], 30.5, 64),
      )
      camera.lookAt(at.x + ax * 0.7, at.level + 1.12, at.z + az * 0.7)
      const held = hand.visible
      hand.visible = screen.visible = false
      target.samples = renderer.samples
      const previous = renderer.getRenderTarget()
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(previous)
      hand.visible = held
      screen.visible = true
      person.object.visible = false
    },
    dispose() {
      target.dispose()
    },
  }
}
