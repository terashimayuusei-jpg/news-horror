import {
  MathUtils,
  type Object3D,
  type PerspectiveCamera,
  Raycaster,
  type Scene,
  Vector2,
} from 'three/webgpu'
import { type CanvasPoint, hitTest, type RegionId, TV_CANVAS_SIZE } from '../broadcast/tvCanvas.ts'
import type { Tv } from '../scene/tv.ts'

const VIEW = {
  basePitch: MathUtils.degToRad(-4),
  maxYaw: MathUtils.degToRad(6),
  maxPitch: MathUtils.degToRad(4),
  damping: 4,
} as const

export interface TvClick {
  source: 'screen' | 'speaker' | 'none'
  region: RegionId | null
  /** Canvas 座標。画面以外のクリックでは null。 */
  point: CanvasPoint | null
}

/** CanvasTexture は flipY=true のため、UV の V は Canvas の Y と逆向き。 */
export function uvToCanvas(uv: Vector2): CanvasPoint {
  return { x: uv.x * TV_CANVAS_SIZE.width, y: (1 - uv.y) * TV_CANVAS_SIZE.height }
}

export interface Input {
  update(deltaSeconds: number): void
  dispose(): void
}

interface InputOptions {
  canvas: HTMLCanvasElement
  camera: PerspectiveCamera
  scene: Scene
  tv: Tv
  onClick: (click: TvClick) => void
}

export function createInput({ canvas, camera, scene, tv, onClick }: InputOptions): Input {
  const raycaster = new Raycaster()
  const pointer = new Vector2()
  camera.rotation.set(VIEW.basePitch, 0, 0, 'YXZ')

  const toNdc = (event: MouseEvent): Vector2 => {
    const rect = canvas.getBoundingClientRect()
    return new Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    )
  }

  const pick = (ndc: Vector2): TvClick => {
    camera.updateMatrixWorld()
    raycaster.setFromCamera(ndc, camera)
    // 部屋全体を対象にし、手前の家具に隠れた TV は反応させない
    const hit = raycaster.intersectObjects(scene.children, true)[0]
    if (hit?.object === tv.screen && hit.uv) {
      const point = uvToCanvas(hit.uv)
      return { source: 'screen', region: hitTest(point), point }
    }
    let node: Object3D | null = hit?.object ?? null
    while (node) {
      if (tv.speakers.some((speaker) => speaker === node)) {
        return { source: 'speaker', region: 'audio', point: null }
      }
      node = node.parent
    }
    return { source: 'none', region: null, point: null }
  }

  const handleMove = (event: PointerEvent): void => {
    pointer.copy(toNdc(event))
  }
  const handleLeave = (): void => {
    pointer.set(0, 0)
  }
  const handleClick = (event: MouseEvent): void => {
    onClick(pick(toNdc(event)))
  }

  canvas.addEventListener('pointermove', handleMove)
  canvas.addEventListener('pointerleave', handleLeave)
  canvas.addEventListener('click', handleClick)

  return {
    update(deltaSeconds) {
      const { rotation } = camera
      rotation.y = MathUtils.damp(rotation.y, -pointer.x * VIEW.maxYaw, VIEW.damping, deltaSeconds)
      rotation.x = MathUtils.damp(
        rotation.x,
        VIEW.basePitch + pointer.y * VIEW.maxPitch,
        VIEW.damping,
        deltaSeconds,
      )
    },
    dispose() {
      canvas.removeEventListener('pointermove', handleMove)
      canvas.removeEventListener('pointerleave', handleLeave)
      canvas.removeEventListener('click', handleClick)
    },
  }
}
