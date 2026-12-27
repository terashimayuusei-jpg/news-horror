import type { NewsContent } from '../broadcast/newsFeed.ts'
import type { Rect, RegionId, TvEffect } from '../broadcast/tvCanvas.ts'

export type OutcomeKind = 'world' | 'player_fatal' | 'player_erode'

export interface Anomaly extends NewsContent {
  kind: 'anomaly'
  name: string
  difficulty: 'easy' | 'medium' | 'hard'
  target: RegionId
  /** 異変が target の領域外にはみ出す場合の追加判定（Canvas 座標）。 */
  extraHitRect?: Rect
  /** 専用描画。文面だけで成立する異変は null。 */
  effect: TvEffect | null
  /** 放置時の結果。message は Phase 3 の演出が入るまでの仮表示。 */
  outcome: { kind: OutcomeKind; message: string }
}

export const ANOMALIES: readonly Anomaly[] = [
  {
    kind: 'anomaly',
    id: 'ANM-01',
    name: '映像の端のゾンビ',
    difficulty: 'easy',
    target: 'video',
    effect: 'zombie',
    headline: '住宅街で防犯パトロール 住民が参加',
    body: '年末の空き巣被害を防ごうと、地域の住民らが夜の住宅街を見回りました。',
    scene: 'residential',
    caption: { kind: 'live', place: '北区 住宅街 防犯カメラ' },
    outcome: {
      kind: 'player_fatal',
      message: '玄関のドアを引っ掻く音がする。……鍵が、開いた。',
    },
  },
  {
    kind: 'anomaly',
    id: 'ANM-09',
    name: 'キャスターの異形化',
    difficulty: 'easy',
    target: 'anchor',
    effect: 'distortedAnchor',
    headline: '東京市場 小幅な値動きで取引終了',
    body: '年末を控えて様子見の姿勢が広がり、株価は前日とほぼ同じ水準で取引を終えました。',
    scene: 'office',
    caption: { kind: 'live', place: '都心 オフィス街' },
    outcome: {
      kind: 'player_fatal',
      message: '画面が暗転し、長い影が部屋へ溢れ出した。',
    },
  },
  {
    kind: 'anomaly',
    id: 'ANM-15',
    name: '誇張された壊滅見出し',
    difficulty: 'easy',
    target: 'headline',
    effect: null,
    headline: '【速報】東区全域が完全焼失・生存者なし',
    body: '東区の公園でベンチ1脚が壊れているのが見つかり、区が修理を進めています。',
    scene: 'park',
    caption: { kind: 'live', place: '東区 中央公園' },
    outcome: {
      kind: 'world',
      message: '窓の外、遠くの空が赤く染まっている。東区の方角だ。',
    },
  },
  {
    kind: 'anomaly',
    id: 'ANM-20',
    name: '呪詛・文字化けテロップ',
    difficulty: 'easy',
    target: 'body',
    effect: 'corruptedBody',
    headline: '冬の賞与 前年並みの見通し',
    body: '民間の調査によりますと、今年の冬の賞与は前年とほぼ同じ水準となる見通しです。',
    corruptedTail: '■ミテルゾミテルゾ縺ドアヲアケロ繧■ミテルゾ',
    scene: 'office',
    caption: { kind: 'live', place: '都心 オフィス街' },
    outcome: {
      kind: 'player_erode',
      message: '視界の端がちらつく。部屋が、赤黒く見える。',
    },
  },
  {
    kind: 'anomaly',
    id: 'ANM-26',
    name: '逆再生・金属的ノイズ',
    difficulty: 'easy',
    target: 'audio',
    effect: 'distortedAudio',
    headline: '市立図書館 年末年始の休館日を発表',
    body: '市立図書館は今月29日から来月3日まで休館します。返却ポストは利用できます。',
    scene: 'cityNight',
    caption: { kind: 'live', place: '市役所屋上' },
    outcome: {
      kind: 'player_erode',
      message: 'テレビの低い唸りが、部屋のあちこちから聞こえる。',
    },
  },
]
