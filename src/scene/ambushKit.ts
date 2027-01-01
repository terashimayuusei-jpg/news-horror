import { MathUtils, type PerspectiveCamera } from 'three/webgpu'
import type { Vec3 } from '../broadcast/kit.ts'
import type { Lamp, TraceStop, TraceView } from './traceKit.ts'

/** 捕まった瞬間の、目の位置と向き。yaw 0 は北（-Z）、pitch は見上げる向きが正 */
export interface Eye {
  at: Vec3
  yaw: number
  pitch: number
}

/** 帰り道で待っているもの。避け方を誤った瞬間に、目の前へ来る */
export interface Ambush {
  /** 要る物を作り、準備で写しておく地点を返す。1度だけ呼ばれる */
  build(): readonly TraceStop[]
  /** 歩き始める前の姿にする。waiting が false なら、この日は待たないので、前触れの物も隠す */
  begin(waiting: boolean): void
  /** 歩いている間。捕まったら true。stage は、跡の進み具合（1か2） */
  walk(view: TraceView, stage: number): boolean
  /** 捕まってからの姿。camera を動かし、顔を照らす灯の置き所を返す */
  strike(seconds: number, camera: PerspectiveCamera, eye: Eye, stage: number): Lamp
}

/** yaw の向きへ、水平に進んだ所 */
export const ahead = ({ at: [x, y, z] }: Eye, yaw: number, far: number, rise = 0): Vec3 => [x - Math.sin(yaw) * far, y + rise, z - Math.cos(yaw) * far]

/** 目の位置から、その地点を向く yaw */
export const yawTo = ({ at: [x, , z] }: Eye, px: number, pz: number): number => Math.atan2(x - px, z - pz)

/** 視線を、from から to へ、近い側から回す */
export function turnHead(camera: PerspectiveCamera, { yaw, pitch }: Eye, to: { yaw: number; pitch: number }, share: number, roll = 0): void {
  const swing = Math.atan2(Math.sin(to.yaw - yaw), Math.cos(to.yaw - yaw))
  camera.rotation.set(MathUtils.lerp(pitch, to.pitch, share), yaw + swing * share, roll)
}

/** 手で押さえても止まらない、体の震え */
export function shudder(camera: PerspectiveCamera, seconds: number, level: number): void {
  camera.position.x += Math.sin(seconds * 83) * 0.008 * level
  camera.position.y += Math.sin(seconds * 97 + 1) * 0.008 * level
  camera.rotation.z += Math.sin(seconds * 71 + 2) * 0.014 * level
}
