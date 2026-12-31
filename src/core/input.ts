import {
  MathUtils,
  type Object3D,
  type PerspectiveCamera,
  Raycaster,
  type Scene,
  Vector2,
} from 'three/webgpu'
import { type CanvasPoint, type RegionId, TV_CANVAS_SIZE } from '../broadcast/tvCanvas.ts'
import type { Tv } from '../scene/tv.ts'
import { isTurned } from './device.ts'

export const VIEW = {
  basePitch: MathUtils.degToRad(-4),
  maxYaw: MathUtils.degToRad(6),
  maxPitch: MathUtils.degToRad(4),
  /** スマートフォンでテレビへ寄っている間に、余分に見回せる角度。寄る前に見えていた所まで届く */
  nearYaw: MathUtils.degToRad(12),
  nearPitch: MathUtils.degToRad(7),
  damping: 4,
  /** 指で画面の端から端まで引いたとき、見回せる範囲の何倍を動かすか */
  dragReach: 1.5,
} as const

export interface TvClick {
  source: 'screen' | 'speaker' | 'bed' | 'none'
  region: RegionId | null
  /** Canvas 座標。画面以外のクリックでは null。 */
  point: CanvasPoint | null
}

/** CanvasTexture は flipY=true のため、UV の V は Canvas の Y と逆向き。 */
export function uvToCanvas(uv: Vector2): CanvasPoint {
  return { x: uv.x * TV_CANVAS_SIZE.width, y: (1 - uv.y) * TV_CANVAS_SIZE.height }
}

/** 演出による視線の向き。freedom はマウスで見回せる割合（0〜1）、haste は追従の速さの倍率。 */
export interface ViewPose {
  yaw: number
  pitch: number
  freedom: number
  haste: number
}

export interface Input {
  /** near は、テレビへ寄っている割合（0〜1） */
  update(deltaSeconds: number, view: ViewPose, near: number): void
  /** 視線の向き。普段見回せる端が ±1（右と上が正） */
  gaze(): CanvasPoint
  /** 視線を正面へ即座に戻す */
  reset(): void
  dispose(): void
}

interface InputOptions {
  canvas: HTMLCanvasElement
  camera: PerspectiveCamera
  scene: Scene
  tv: Tv
  bed: Object3D
  /** 番組画面の座標が、いまの画面構成でどの領域に当たるか */
  regionAt: (point: CanvasPoint) => RegionId | null
  onClick: (click: TvClick) => void
}

export function createInput({ canvas, camera, scene, tv, bed, regionAt, onClick }: InputOptions): Input {
  const raycaster = new Raycaster()
  const pointer = new Vector2()
  camera.rotation.set(VIEW.basePitch, 0, 0, 'YXZ')

  const toNdc = (event: MouseEvent): Vector2 => {
    const rect = canvas.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    // 縦に持たれている間は、映像が右へ90度回っている
    return isTurned() ? new Vector2(y * 2 - 1, x * 2 - 1) : new Vector2(x * 2 - 1, 1 - y * 2)
  }

  const pick = (ndc: Vector2): TvClick => {
    camera.updateMatrixWorld()
    raycaster.setFromCamera(ndc, camera)
    // 部屋全体を対象にし、手前の家具に隠れた TV は反応させない
    const hit = raycaster.intersectObjects(scene.children, true)[0]
    if (hit?.object === tv.screen && hit.uv) {
      const point = uvToCanvas(hit.uv)
      return { source: 'screen', region: regionAt(point), point }
    }
    let node: Object3D | null = hit?.object ?? null
    while (node) {
      if (tv.speakers.some((speaker) => speaker === node)) {
        return { source: 'speaker', region: 'audio', point: null }
      }
      if (node === bed) return { source: 'bed', region: null, point: null }
      node = node.parent
    }
    return { source: 'none', region: null, point: null }
  }

  /** 指で触れている位置。マウスでは使わない */
  let touched: Vector2 | null = null
  const handleDown = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' && event.isPrimary) touched = toNdc(event)
  }
  const handleMove = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch') {
      pointer.copy(toNdc(event))
      return
    }
    if (!touched || !event.isPrimary) return
    // 指では、景色をつかんで引く。離しても、その向きのまま
    const next = toNdc(event)
    pointer.sub(next.clone().sub(touched).multiplyScalar(VIEW.dragReach)).clampScalar(-1, 1)
    touched = next
  }
  const handleLeave = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') touched = null
    else pointer.set(0, 0)
  }
  const handleClick = (event: MouseEvent): void => {
    onClick(pick(toNdc(event)))
  }

  canvas.addEventListener('pointerdown', handleDown)
  canvas.addEventListener('pointermove', handleMove)
  canvas.addEventListener('pointerleave', handleLeave)
  canvas.addEventListener('click', handleClick)

  return {
    update(deltaSeconds, view, near) {
      const { rotation } = camera
      rotation.y = MathUtils.damp(
        rotation.y,
        view.yaw - pointer.x * (VIEW.maxYaw + VIEW.nearYaw * near) * view.freedom,
        VIEW.damping * view.haste,
        deltaSeconds,
      )
      rotation.x = MathUtils.damp(
        rotation.x,
        VIEW.basePitch + view.pitch + pointer.y * (VIEW.maxPitch + VIEW.nearPitch * near) * view.freedom,
        VIEW.damping * view.haste,
        deltaSeconds,
      )
    },
    gaze() {
      const { rotation } = camera
      return {
        x: MathUtils.clamp(-rotation.y / VIEW.maxYaw, -1, 1),
        y: MathUtils.clamp((rotation.x - VIEW.basePitch) / VIEW.maxPitch, -1, 1),
      }
    },
    reset() {
      pointer.set(0, 0)
      camera.rotation.set(VIEW.basePitch, 0, 0, 'YXZ')
    },
    dispose() {
      canvas.removeEventListener('pointerdown', handleDown)
      canvas.removeEventListener('pointermove', handleMove)
      canvas.removeEventListener('pointerleave', handleLeave)
      canvas.removeEventListener('click', handleClick)
    },
  }
}
