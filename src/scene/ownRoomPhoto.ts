import { type Camera, Group, HalfFloatType, LinearMipmapLinearFilter, LinearSRGBColorSpace, type Mesh, MeshBasicNodeMaterial, type Node, NoBlending, PerspectiveCamera, type PlaneGeometry, RenderTarget, type Scene, type WebGPURenderer } from 'three/webgpu'
import { texture, vec2, vec3, vec4 } from 'three/tsl'
import { markDynamic, type SurfaceLibrary } from '../broadcast/kit.ts'
import { createPedestrian, TURNING_PEDESTRIAN } from '../broadcast/models/people.ts'
import { SCREEN } from './tv.ts'

/**
 * 自室でテレビを観ている自分を、後ろから撮った写真（ANM-43）。
 * 写真の中のテレビの画面だけを透かしておき、いま流れている番組や、同じ写真をはめ込む
 */
const SHOT = {
  size: [1024, 576],
  /** カメラの位置。テレビの正面を、傾けずに向く */
  eye: [-0.2, 1.52, 1.9],
  /** 写す範囲の、上の端・高さ（1m 先での長さ） */
  top: 0.14,
  height: 0.62,
  /** 椅子に座った自分の、頭の位置 */
  self: [0.04, 1.11, 0.5],
} as const

const GLARE = vec4(0.9, 0.9, 0.9, 1)
const WIDTH = (SHOT.height * 16) / 9
const AWAY = SHOT.eye[2] - SCREEN.z
/** 写真の中の、テレビの画面の範囲（左上が原点。幅と高さを1とした割合） */
const PANE = {
  x: ((-SCREEN.width / 2 - SHOT.eye[0]) / AWAY + WIDTH / 2) / WIDTH,
  y: (SHOT.top - (SCREEN.y + SCREEN.height / 2 - SHOT.eye[1]) / AWAY) / SHOT.height,
  w: SCREEN.width / AWAY / WIDTH,
  h: SCREEN.height / AWAY / SHOT.height,
} as const
/** 1枚の写真から、その中のテレビまでの縮み */
export const PANE_SCALE = (PANE.w + PANE.h) / 2

export interface OwnRoomPhoto {
  /** at は写真の中の位置（左上が原点）。テレビの画面には inner を映す。inner に渡る位置は、画面の中の位置（左上が原点）。solid は、写真そのものの濃さ（0〜1） */
  paint(at: Node<'vec2'>, inner: (at: Node<'vec2'>) => Node<'vec3'>, level?: Node<'float'>, solid?: Node<'float'>): Node<'vec3'>
  /** 画面の中の位置から、その画面を写した写真の中の位置へ */
  outward(at: Node<'vec2'>): Node<'vec2'>
  /** 何重に入れ子にしても動かない1点 */
  center: readonly [x: number, y: number]
  /** 部屋を撮る。部屋は、撮りたい明るさに整えておく */
  shoot(renderer: WebGPURenderer, scene: Scene, screen: Mesh<PlaneGeometry>, library: SurfaceLibrary): Promise<void>
}

export function createOwnRoomPhoto(): OwnRoomPhoto {
  const target = new RenderTarget(...SHOT.size, { type: HalfFloatType, samples: 4, colorSpace: LinearSRGBColorSpace, generateMipmaps: true, minFilter: LinearMipmapLinearFilter })
  target.texture.name = '後ろから見た自室'
  const [origin, size] = [vec2(PANE.x, PANE.y), vec2(PANE.w, PANE.h)]
  return {
    center: [PANE.x / (1 - PANE.w), PANE.y / (1 - PANE.h)],
    outward: (at) => origin.add(at.mul(size)),
    paint(at, inner, level, solid) {
      const sample = texture(target.texture, at.clamp(0.001, 0.999))
      // 髪の縁に残る、強すぎる光の粒を抑える
      const shot = (level ? sample.level(level) : sample).min(GLARE)
      const seen = solid ? shot.mul(solid) : shot
      return seen.rgb.add(inner(at.sub(origin).div(size)).mul(seen.a.oneMinus()))
    },
    async shoot(renderer, scene, screen, library) {
      const people = new Group()
      const [x, y, z] = SHOT.self
      const self = createPedestrian(library, TURNING_PEDESTRIAN)
      self.object.position.set(x, y - 1.6, z)
      self.object.rotation.y = Math.PI
      self.stand()
      people.add(self.object)
      markDynamic(people)
      scene.add(people)
      const camera: Camera = aim()
      // 画面の所だけ、透けた穴にして残す。手前の頭に隠れる所は、穴にならない
      const shown = screen.material
      const hole = new MeshBasicNodeMaterial({ transparent: true, blending: NoBlending, fog: false })
      hole.colorNode = vec3(0)
      hole.opacity = 0
      screen.material = hole
      try {
        renderer.setRenderTarget(target)
        const compiled = renderer.compileAsync(scene, camera)
        renderer.setRenderTarget(null)
        await compiled
        renderer.setRenderTarget(target)
        renderer.render(scene, camera)
        renderer.setRenderTarget(null)
      } finally {
        screen.material = shown
        scene.remove(people)
        hole.dispose()
      }
    },
  }
}

/** テレビを真正面から撮り、上下だけをずらして切り取るカメラ。傾けないので、画面が四角いまま写る */
function aim(): PerspectiveCamera {
  const half = Math.max(SHOT.top, SHOT.height - SHOT.top)
  const camera = new PerspectiveCamera((Math.atan(half) * 360) / Math.PI, WIDTH / (half * 2), 0.05, 12)
  camera.position.set(...SHOT.eye)
  camera.setViewOffset(WIDTH, half * 2, 0, half - SHOT.top, WIDTH, SHOT.height)
  camera.updateMatrixWorld()
  return camera
}
