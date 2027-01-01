import type { TraceId, Traces } from '../anomaly/escalation.ts'
import type { Walker } from '../core/walker.ts'
import { createDevouredTrace, createWadersTrace } from './traceApproach.ts'
import {
  createBirdsTrace, createCustomerTrace, createMisshapenTrace, createPointingTrace, createSoakedTrace, createStoppedTrace, createStrayJizoTrace, createWindowsTrace,
} from './tracePeople.ts'
import { CALM } from './townMood.ts'
import { createBalloonsTrace, createEmptyTrace, createImpactTrace, createInkTrace, createNoonTrace, createOutageTrace, createStormTrace, createTideTrace } from './traceSky.ts'
import { createChasmTrace, createFissureTrace, createMonitorTrace, createQuakeTrace, createRailTrace, createRiftTrace, createSunkenTrace } from './traceGround.ts'
import { type Lamp, STILL, type Trace, type TraceCue, type TraceHost, type TraceStop, type TraceView, turnBetween } from './traceKit.ts'
import {
  createAjarTrace, createBlackPostTrace, createCatBillTrace, createCondolenceTrace, createDoorsTrace, createExtraStepTrace, createFlagsTrace, createMailTrace, createMirrorTrace, createNoticeTrace, createSwingTrace, createVendingEyesTrace,
  createWantedTrace, createWatchingTrace,
} from './traceThings.ts'

/** 画面の端から、見えないと見なすまでの余白（ラジアン） */
const MARGIN = 0.14

/** 跡の作り方。先に書いたものほど、点の灯を先に借りる */
const MAKERS: Readonly<Record<TraceId, (host: TraceHost) => Trace>> = {
  'ANM-50': createWadersTrace,
  'ANM-93': createDevouredTrace,
  'ANM-11': createWatchingTrace,
  'ANM-18': createDoorsTrace,
  'ANM-25': createExtraStepTrace,
  'ANM-31': createFlagsTrace,
  'ANM-33': createBlackPostTrace,
  'ANM-35': createMirrorTrace,
  'ANM-37': createSwingTrace,
  'ANM-39': createCondolenceTrace,
  'ANM-60': createWantedTrace,
  'ANM-61': createAjarTrace,
  'ANM-62': createNoticeTrace,
  'ANM-67': createCatBillTrace,
  'ANM-75': createVendingEyesTrace,
  'ANM-99': createMailTrace,
  'ANM-07': createStoppedTrace,
  'ANM-13': createSoakedTrace,
  'ANM-23': createCustomerTrace,
  'ANM-36': createStrayJizoTrace,
  'ANM-44': createWindowsTrace,
  'ANM-56': createMisshapenTrace,
  'ANM-58': createPointingTrace,
  'ANM-74': createBirdsTrace,
  'ANM-03': createImpactTrace,
  'ANM-06': createTideTrace,
  'ANM-14': createInkTrace,
  'ANM-52': createEmptyTrace,
  'ANM-53': createBalloonsTrace,
  'ANM-57': createOutageTrace,
  'ANM-63': createNoonTrace,
  'ANM-94': createStormTrace,
  'ANM-17': createQuakeTrace,
  'ANM-40': createChasmTrace,
  'ANM-41': createFissureTrace,
  'ANM-43': createMonitorTrace,
  'ANM-47': createRailTrace,
  'ANM-49': createSunkenTrace,
  'ANM-87': createRiftTrace,
  // 道の姿は変えず、同じ道をもう1度歩かせる（gameState.ts）
  'ANM-19': () => ({ build: () => [], show() {} }),
}
const IDS = Object.keys(MAKERS) as TraceId[]

export interface WayTraces {
  /** この跡に要る物を作る。準備で写しておく地点を返す。すべて作ってあれば空 */
  build(traces: Traces): readonly TraceStop[]
  /** 作ってある跡だけを見せる。moved は、影を描き直すべきか。view と cues は、道で待つもの（wayAmbush.ts）も続けて使う */
  update(deltaSeconds: number, walker: Pick<Walker, 'x' | 'z' | 'yaw' | 'pitch' | 'distance'>, traces: Traces, halfView: number): { restarted: boolean; readonly moved: boolean; cues: readonly TraceCue[]; view: TraceView }
  bulb(x: number): Lamp | null
  blocks(x: number, z: number): boolean
}

/** 見逃した異変が、翌日の帰り道に残す跡。座標は帰り道のもの */
export function createWayTraces(host: TraceHost): WayTraces {
  // 防犯の貼り紙は、いつも貼ってある
  const made = new Map<TraceId, Trace>([['ANM-11', MAKERS['ANM-11'](host)]])
  /** いま見えている跡と、その段階。まだ作っていない跡は入れない */
  let live: { trace: Trace; stage: number }[] = []
  let shown = ''
  let clock = 0
  const stageOf = (traces: Traces, id: TraceId): number => Math.min(traces[id] ?? 0, 2)
  return {
    build(traces) {
      const stops = IDS.flatMap((id) => {
        const stage = stageOf(traces, id)
        if (stage === 0) return []
        const trace = made.get(id) ?? MAKERS[id](host)
        made.set(id, trace)
        return [...trace.build(stage)]
      })
      if (stops.length > 0) shown = ''
      return stops
    },
    update(delta, { x, z, yaw, pitch, distance }, traces, halfView) {
      const wanted = IDS.map((id) => stageOf(traces, id)).join('')
      let moved = false
      const restarted = shown !== wanted || distance === 0
      // 跡の段階が変わるか、歩き直したら、すべてを初めの姿へ戻す
      if (restarted) {
        live = []
        Object.assign(host.mood, CALM)
        Object.assign(host.unrest, STILL)
        for (const id of IDS) {
          const trace = made.get(id)
          if (!trace) continue
          const stage = stageOf(traces, id)
          trace.show(stage)
          if (stage > 0) live.push({ trace, stage })
        }
        shown = wanted
        moved = true
        clock = 0
      }
      clock += delta
      const cues: TraceCue[] = []
      const bearing = (px: number, pz: number): number => -turnBetween(yaw + Math.PI, Math.atan2(px - x, pz - z))
      const away = (px: number, pz: number): number => Math.hypot(px - x, pz - z)
      const view: TraceView = {
        x,
        z,
        yaw,
        pitch,
        distance,
        delta,
        clock,
        away,
        bearing,
        hidden: (px, pz) => Math.abs(bearing(px, pz)) > halfView + MARGIN + 0.4 / Math.max(away(px, pz), 0.4),
        cue: (kind, px, pz, level) => void cues.push({ kind, pan: Math.sin(bearing(px, pz)), level }),
        moved: () => {
          moved = true
        },
      }
      for (const { trace, stage } of live) trace.update?.(view, stage)
      return {
        restarted,
        get moved() {
          return moved
        },
        cues,
        view,
      }
    },
    bulb(x) {
      for (const { trace, stage } of live) {
        const lamp = trace.bulb?.(x, stage)
        if (lamp) return lamp
      }
      return null
    },
    blocks: (x, z) => live.some(({ trace, stage }) => trace.blocks?.(x, z, stage) ?? false),
  }
}
