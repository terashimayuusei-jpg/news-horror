import {
  BackSide,
  Box3,
  Color,
  FogExp2,
  type Group,
  Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  Scene,
  SphereGeometry,
} from 'three/webgpu'
import { color, float, fract, mix, mx_cell_noise_float, mx_fractal_noise_float, positionLocal, smoothstep, time as timeNode, uniform, vec3 } from 'three/tsl'
import type { Cut, FieldCamera, Vec3 } from './kit.ts'
import type { ShotId } from './newsFeed.ts'
import type { TvEffect } from './tvCanvas.ts'

export interface FieldState {
  time: number
  cut: Cut
  /** 今の異変が現れてからの秒数 */
  effectSeconds: number
  shot: ShotId | null
  effect: TvEffect | null
  /** 番組が始まってからの秒数。街頭時計を画面右上の時刻に合わせる */
  broadcastSeconds: number
}

/** view は放送に出ているカメラ。view・exposure・saturation は、カット割り・構図・異変に応じて update が切り替える。 */
export interface FieldScene {
  scene: Scene
  view: FieldCamera
  /** 露出と彩度。中継機材ごとの画の違いを出す */
  exposure: number
  saturation: number
  /** 小物の異変が起きる物の範囲（シーン内の位置）。画面上の判定は、放送に出ているカメラで投影して求める */
  props?: Readonly<Partial<Record<TvEffect, Box3>>>
  update(state: FieldState): void
  /** 濡れた路面と、その反射の解像度。反射を使うシーンだけが持つ */
  mirror?: Mesh
  setReflectionScale?(scale: number, sharpen: number): void
  holdReflection?(held: boolean): void
  dispose(): void
}

export interface Sky {
  /** いずれも 0〜1。day: 真昼の青空 / stars: 星 / blaze: 地平から広がる炎の色 */
  set(levels: { day?: number; stars?: number; blaze?: number }): void
}

/** 街明かりで下側が染まった、雲のある夜空。 */
export function addSky(scene: Object3D, zenith: number, horizon: number, cloud: number): Sky {
  const day = uniform(0)
  const stars = uniform(0)
  const blaze = uniform(0)
  const material = new MeshBasicNodeMaterial({ side: BackSide, fog: false, depthWrite: false })
  const direction = positionLocal.normalize()
  const up = direction.y.max(0)
  const base = mix(color(horizon), color(zenith), smoothstep(0, 0.42, up))
  // 雲は頭上に広がる平らな層なので、地平へ近づくほど横に薄く重なって見える
  const layer = direction.xz.div(up.add(0.16)).mul(1.15)
  const noise = mx_fractal_noise_float(vec3(layer.x.add(timeNode.mul(0.006)), up.mul(1.5), layer.y), 5)
  const density = smoothstep(-0.08, 0.5, noise)
  // 街明かりは雲の薄い縁を通り、厚い所は暗く沈む
  const clouds = density.mul(density.mul(-0.75).add(1.35)).mul(cloud).mul(float(1).sub(up))
  // 星は方角を細かい升目に分け、ごく一部の升目の中心にだけ置く
  const cell = direction.mul(170)
  const seed = mx_cell_noise_float(cell)
  const star = smoothstep(0.965, 1, seed)
    .mul(smoothstep(0.34, 0.05, fract(cell).sub(0.5).length()))
    .mul(float(1).sub(clouds.min(1)))
    .mul(stars)
  const night = base.add(color(horizon).mul(clouds)).add(vec3(0.8, 0.9, 1.1).mul(star).mul(1.6))
  const burning = night.add(color(0xff5a1c).mul(blaze).mul(smoothstep(0.75, 0, up)).mul(clouds.mul(0.8).add(0.35)))
  const noon = mix(mix(color(0x86b4dc), color(0x2f74c4), smoothstep(0, 0.5, up)), color(0xffffff), clouds.min(1).mul(0.7))
  material.colorNode = mix(burning, noon, day)
  const sky = new Mesh(new SphereGeometry(700, 48, 24), material)
  // 建物などに隠れる所の雲を計算せずに済むよう、不透明な物の最後に描く
  sky.renderOrder = 1
  scene.add(sky)
  return {
    set(levels) {
      day.value = levels.day ?? 0
      stars.value = levels.stars ?? 0
      blaze.value = levels.blaze ?? 0
    },
  }
}

export function baseScene(fogColor: number, density: number): Scene {
  const scene = new Scene()
  scene.background = new Color(fogColor)
  scene.fog = new FogExp2(fogColor, density)
  return scene
}

/** 影と描画をまとめられるよう、異変の起きない小物を向きを付けて置く。 */
export function place(parent: Object3D, object: Group, position: Vec3, turn = 0): void {
  object.position.set(...position)
  object.rotation.y = turn
  parent.add(object)
}

/** 動く物の範囲を、今の位置に合わせて測り直す。 */
export function track(box: Box3, object: Object3D): void {
  object.updateWorldMatrix(true, true)
  box.setFromObject(object)
}

/** 置いた物がシーンの中で占める範囲。隠してある異変の姿も含む。 */
export function boundsOf(object: Object3D): Box3 {
  object.updateWorldMatrix(true, true)
  return new Box3().setFromObject(object)
}
