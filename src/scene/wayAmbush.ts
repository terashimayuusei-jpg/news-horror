import type { PerspectiveCamera } from 'three/webgpu'
import type { AmbushId } from '../anomaly/escalation.ts'
import { loadLate, type LateCharacterId } from '../broadcast/models/characters.ts'
import type { Ambush, Eye } from './ambushKit.ts'
import { createBearAmbush, createBeastAmbush, createGiantAmbush, createNeedleAmbush } from './ambushNextDay.ts'
import { createMirrorAmbush, createPostAmbush, createRailAmbush, createRiftAmbush } from './ambushTraces.ts'
import type { Lamp, TraceHost, TraceStop, TraceView } from './traceKit.ts'

const MAKERS: Readonly<Record<AmbushId, (host: TraceHost, camera: PerspectiveCamera) => Ambush>> = {
  'ANM-38': createBeastAmbush,
  'ANM-45': createGiantAmbush,
  'ANM-91': createBearAmbush,
  'ANM-88': createNeedleAmbush,
  'ANM-47': createRailAmbush,
  'ANM-87': createRiftAmbush,
  'ANM-33': createPostAmbush,
  'ANM-35': createMirrorAmbush,
}

/** その日にだけ読む人物 */
const MODELS: Readonly<Partial<Record<AmbushId, LateCharacterId>>> = { 'ANM-38': 'beast', 'ANM-45': 'giant' }

export interface WayAmbush {
  /** その日に待つものを作る。準備で写しておく地点を返す。もう作ってあるか、何も待っていなければ空 */
  build(id: AmbushId | null): Promise<readonly TraceStop[]>
  /** 1枚ぶん進める。捕まった瞬間だけ true。struck は、もう捕まった後か。restarted は、歩き始めか */
  walk(id: AmbushId | null, view: TraceView, stage: number, struck: boolean, restarted: boolean): boolean
  /** 捕まった後の姿にする。返すのは、顔を照らす灯の置き所 */
  strike(id: AmbushId, seconds: number, eye: Eye, stage: number): Lamp
}

/**
 * 帰り道で待っているもの（ANM-38・45・88・91 と、一部の跡）。1日に1つまで。
 * どれも、音と景色で気づいて避けられる。避けずに捕まると、ジャンプスケアとともにその日が終わる
 */
export function createWayAmbush(host: TraceHost, camera: PerspectiveCamera): WayAmbush {
  const made = new Map<AmbushId, Ambush>()
  let live: AmbushId | null = null
  return {
    async build(id) {
      if (!id || made.has(id)) return []
      const model = MODELS[id]
      if (model) await loadLate([model])
      const ambush = MAKERS[id](host, camera)
      const stops = ambush.build()
      ambush.begin(false)
      made.set(id, ambush)
      return stops
    },
    walk(id, view, stage, struck, restarted) {
      if (live !== id || restarted) {
        // 前の日に待っていたものも、片付ける
        for (const other of new Set([live, id])) if (other) made.get(other)?.begin(other === id)
        live = id
      }
      return !struck && id !== null && (made.get(id)?.walk(view, stage) ?? false)
    },
    strike: (id, seconds, eye, stage) => made.get(id)?.strike(seconds, camera, eye, stage) ?? { at: eye.at, intensity: 0 },
  }
}
