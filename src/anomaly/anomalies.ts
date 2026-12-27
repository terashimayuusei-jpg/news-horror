import type { NewsContent } from '../broadcast/newsFeed.ts'
import type { Rect, RegionId, TvEffect } from '../broadcast/tvCanvas.ts'

/** 放置の瞬間に字幕で出す文面は、どの結果も message に書く。 */
export interface WorldOutcome {
  kind: 'world'
  message: string
  /** 被害を受けた地域。以降のテロップからこの地域の情報が欠ける。 */
  region: string
  /** 以降のテロップに流れ続ける続報 */
  bulletin: string
  /** クリア時の「世界の被害状況」に載せる文 */
  report: string
}

/** 部屋に残り続ける異常。redDarkness: 赤暗い視界と心拍 / surroundHum: 全方位の唸りと明滅 */
export type HauntId = 'redDarkness' | 'surroundHum'

export interface ErodeOutcome {
  kind: 'player_erode'
  message: string
  haunt: HauntId
}

/**
 * windowIntruder: 窓を破って転がり込み、明滅の中で立ち上がって飛びかかってくる
 * doorIntruder: 玄関からの襲来（ANM-16 / 27 用） / tvShadow: TV から影が溢れて停電
 */
export type FatalEnding = 'windowIntruder' | 'doorIntruder' | 'tvShadow'

export interface FatalOutcome {
  kind: 'player_fatal'
  message: string
  ending: FatalEnding
}

export type Outcome = WorldOutcome | ErodeOutcome | FatalOutcome

export interface Anomaly extends NewsContent {
  kind: 'anomaly'
  name: string
  difficulty: 'easy' | 'medium' | 'hard'
  target: RegionId
  /** 異変が target の領域外にはみ出す場合の追加判定（Canvas 座標）。 */
  extraHitRect?: Rect
  /** 専用描画。文面だけで成立する異変は null。 */
  effect: TvEffect | null
  /** 放置時の結果。適用と演出は escalation.ts が行う。 */
  outcome: Outcome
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
      message: '窓から、何かが転がり込んできた。',
      ending: 'windowIntruder',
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
      ending: 'tvShadow',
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
      region: '東区',
      bulletin: '東区全域で火災 生存者の情報なし',
      report: '全域が焼失。生存者なし。',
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
      haunt: 'redDarkness',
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
      haunt: 'surroundHum',
    },
  },
]
