import { Box3, Group, MeshBasicNodeMaterial, type PerspectiveCamera, Vector3 } from 'three/webgpu'
import { color, float, mix, normalView, normalWorld, positionLocal, smoothstep, uniform } from 'three/tsl'
import { turned } from '../../scene/shapes.ts'
import { ANOMALY_TIMING } from '../broadcastConfig.ts'
import { addMesh, markDynamic, smooth } from '../kit.ts'
import type { FieldScene } from '../fieldKit.ts'
import type { SceneId } from '../newsFeed.ts'

/**
 * ANM-95: いつものニュースの空の遠くに、小さく浮いている円盤。
 * 置く所は、カメラごとの画面の位置（字幕だけのニュースで見える範囲の、左上からの割合）と、幅の割合。
 */
interface Station {
  at: readonly [x: number, y: number]
  width: number
}

const SKIES: Readonly<Partial<Record<SceneId, { haze: number; veil: number; stations: readonly [Station | null, Station | null, Station | null] }>>> = {
  waterside: { haze: 0xc08468, veil: 0.5, stations: [{ at: [0.2, 0.4], width: 0.04 }, { at: [0.27, 0.3], width: 0.04 }, { at: [0.24, 0.66], width: 0.045 }] },
  snowPass: { haze: 0xb0bac6, veil: 0.5, stations: [{ at: [0.62, 0.2], width: 0.038 }, { at: [0.58, 0.13], width: 0.036 }, { at: [0.66, 0.2], width: 0.042 }] },
  cabbageField: { haze: 0x98b4cc, veil: 0.5, stations: [{ at: [0.775, 0.055], width: 0.036 }, null, { at: [0.73, 0.13], width: 0.045 }] },
  yearMarket: { haze: 0x7c6478, veil: 0.45, stations: [{ at: [0.53, 0.27], width: 0.034 }, null, { at: [0.475, 0.28], width: 0.034 }] },
}

/** 円盤までの距離（m）。どの現場でも、いちばん奥の木立や山より手前か、空に重なる */
const FAR = 150

/** 円盤の断面（半径, 高さ）。半径1に揃えてある */
const HULL = [[0, -0.1], [0.3, -0.105], [0.34, -0.13], [0.62, -0.075], [0.97, 0.005], [1, 0.02], [0.96, 0.038], [0.6, 0.085], [0.36, 0.115], [0.33, 0.15], [0.26, 0.215], [0.13, 0.25], [0, 0.256]] as const

/** 空の映る現場にだけ、円盤と、その範囲を足す。 */
export function addDistantUfo(id: SceneId, field: FieldScene): FieldScene {
  const sky = SKIES[id]
  if (!sky) return field
  const { haze, veil, stations } = sky
  const material = new MeshBasicNodeMaterial({ fog: false })
  const glint = uniform(0)
  // 鈍い金属。上は空を映して明るく、下は陰る。遠いので、空の色に霞む
  const lit = mix(color(0x15181d), color(0x8e97a2), smoothstep(-0.5, 0.9, normalWorld.y))
  const sheen = smoothstep(0.93, 1, normalView.x.mul(-0.5).add(normalView.y.mul(0.8))).mul(glint)
  const seam = smoothstep(0.012, 0, positionLocal.y.sub(0.02).abs()).mul(float(0.35))
  material.colorNode = mix(lit.mul(seam.oneMinus()), color(haze), float(veil)).add(sheen.mul(0.35))
  const object = markDynamic(new Group())
  const disc = addMesh(object, turned(HULL, 40), material)
  disc.castShadow = false
  disc.receiveShadow = false
  disc.frustumCulled = false
  field.scene.add(object)

  const range = new Box3()
  const [anchor, side, up, toward] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  let held = ''
  let radius = 0
  /** 放送の画角の中の位置を、1度だけ空の中の位置へ直す。手ブレでは、景色と一緒に動く */
  const settle = (camera: PerspectiveCamera, { at: [x, y], width }: Station): void => {
    camera.updateMatrixWorld()
    const reach = Math.tan((camera.fov * Math.PI) / 360)
    // FOOTAGE_FRAME の中の割合から、ずらす前の画面（1280x720）の座標へ
    const ndc = [(217.6 + x * 880) / 640 - 1, 1 - (93.6 + y * 495) / 360]
    anchor.set(ndc[0] * reach * (16 / 9), ndc[1] * reach, -1).multiplyScalar(FAR).applyMatrix4(camera.matrixWorld)
    camera.matrixWorld.extractBasis(side, up, toward)
    radius = ((width * 880) / 1280) * reach * (16 / 9) * FAR
  }
  const { update } = field
  field.props = { ...field.props, distantUfo: range }
  field.update = (state) => {
    update(state)
    const { cut, effect, effectSeconds, time } = state
    const station = effect === 'distantUfo' && !cut.studio ? stations[cut.camera] : null
    if (!station) {
      held = ''
      object.scale.setScalar(0)
      range.min.set(0, 900, 900)
      range.max.set(0.01, 900.01, 900.01)
      return
    }
    const key = `${cut.camera}/${cut.page}`
    if (held !== key) {
      held = key
      settle(field.view.camera, station)
    }
    // 途中で現れるときは、遠くから近づいてきて止まる。その後は、ゆっくり漂うだけ
    const near = smooth(0, ANOMALY_TIMING.ufoSeconds, effectSeconds)
    const drift = radius * (0.5 * Math.sin(time * 0.21) + (1 - near) * 2.2)
    object.position.copy(anchor).addScaledVector(side, drift).addScaledVector(up, radius * (0.1 * Math.sin(time * 0.47) + (1 - near) * 0.5))
    object.scale.setScalar(radius * (0.25 + 0.75 * near))
    object.rotation.set(0.05 + 0.05 * Math.sin(time * 0.31), time * 0.4, 0.09 * Math.sin(time * 0.26 + 1))
    glint.value = Math.max(0, Math.sin(time * 0.9)) ** 12
    const reach = radius * 1.25
    range.min.copy(object.position).addScalar(-reach)
    range.max.copy(object.position).addScalar(reach)
  }
  return field
}
