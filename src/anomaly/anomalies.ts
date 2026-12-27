import type { NewsContent, SceneId, ShotId } from '../broadcast/newsFeed.ts'
import type { ActiveEffects, Rect, RegionId, TvEffect } from '../broadcast/tvCanvas.ts'

/**
 * 遠方被害が自室に届く形。
 * fire: 遠くの空が赤く燃え続ける / flash: 窓の外が一瞬白く光る / quake: 地鳴りと部屋の揺れ
 * siren: 防災無線のサイレンが鳴り続ける / daylight: 真夜中の窓が昼の色に染まる
 * double: 以降の中継に、キャスターと同じ顔のリポーターが立つ
 * dark: 窓の外の明かりが消え失せる / crowded: 窓の外の部屋に残らず明かりが点き、ざわめきが続く
 * heatwave: 窓の向こうを赤い光が走る / procession: 明かりを持った人の列が、窓の外を同じ方角へ流れ続ける
 * season: 真冬の窓の外に花びらが舞い続ける / laughter: 窓の外の笑い声が遠ざかり、ときどき戻ってくる
 */
export type WorldOmen =
  | 'fire'
  | 'flash'
  | 'quake'
  | 'siren'
  | 'daylight'
  | 'double'
  | 'dark'
  | 'crowded'
  | 'heatwave'
  | 'procession'
  | 'season'
  | 'laughter'

/** 放置の瞬間に字幕で出す文面は、どの結果も message に書く。 */
export interface WorldOutcome {
  kind: 'world'
  message: string
  omen: WorldOmen
  /** 被害を受けた地域。以降のテロップからこの地域の情報が欠ける。 */
  region: string
  /** 以降のテロップに流れ続ける続報 */
  bulletin: string
  /** クリア時の「世界の被害状況」に載せる文 */
  report: string
}

/**
 * 部屋に残り続ける異常。redDarkness: 赤暗い視界と心拍 / surroundHum: 全方位の唸りと明滅
 * handprints: TV 画面の外側に付いた黒い手形 / doorVisitor: 玄関先に立つ影と、閉まりきらないドア
 * breathBehind: 背後の息遣いと濃い霧 / watched: 視聴者に宛てた一文と、強まる TV のノイズ
 * leak: 天井からの水滴と床の黒い水溜まり / rewind: 番組が1枠巻き戻り、明かりが一段暗くなる
 * underBed: ベッドの下の息と衣擦れ、持ち上がる布団 / earWhisper: 左右の耳元で繰り返される囁き
 */
export type HauntId =
  | 'redDarkness'
  | 'surroundHum'
  | 'handprints'
  | 'doorVisitor'
  | 'breathBehind'
  | 'watched'
  | 'leak'
  | 'rewind'
  | 'underBed'
  | 'earWhisper'

export interface ErodeOutcome {
  kind: 'player_erode'
  message: string
  haunt: HauntId
}

/**
 * windowIntruder: 窓を破って転がり込み、明滅の中で立ち上がって飛びかかってくる
 * windowPeeper: 窓を叩き、ガラスに張り付いて覗き込む
 * doorIntruder: 玄関の鍵が開き、入ってくる / tvShadow: TV から影が溢れて停電
 * windowFace: 造作のない白い顔が窓に押し付けられ、ガラスが割れる
 * doorKnocker: 番組で鳴っていたノックが玄関で鳴り、ノブが回って開く
 */
export type FatalEnding = 'windowIntruder' | 'windowPeeper' | 'doorIntruder' | 'tvShadow' | 'windowFace' | 'doorKnocker'

export interface FatalOutcome {
  kind: 'player_fatal'
  message: string
  ending: FatalEnding
}

export type Outcome = WorldOutcome | ErodeOutcome | FatalOutcome

/** ニュースに重ねる異変1つ。1つの報道に何度か現れることはあるが、同時に出るのは1つだけ。 */
export interface Anomaly {
  id: string
  name: string
  difficulty: 'easy' | 'medium' | 'hard'
  target: RegionId
  /** 異変が target の領域外にはみ出す場合の追加判定（Canvas 座標）。 */
  extraHitRect?: Rect
  /** 専用の描画と音。文面だけで成立する異変は null。 */
  effect: TvEffect | null
  /** このニュースに重ねても成立するか。映像の異変は、対応する現場でしか描けない。 */
  fits: (news: NewsContent) => boolean
  /** 差し替える文面。指摘されると外れ、ニュース本来の文面に戻る。 */
  patch?: Partial<Pick<NewsContent, 'headline' | 'corruptedTail' | 'forecast'>>
  /** 原稿のうち1文だけを差し替える文面。どの文に入るかは、現れるときに決まる（gameState.ts）。1行（全角39字）に収める */
  sentence?: string
  /** 放置時の結果。適用と演出は escalation.ts が行う。 */
  outcome: Outcome
}

/** 異変の描画と音を、対象の領域に割り当てる。 */
export function effectsOf(anomaly: Anomaly | null): ActiveEffects {
  return anomaly?.effect ? { [anomaly.target]: anomaly.effect } : {}
}

const anywhere = (): boolean => true
const at = (scene: SceneId, shot?: ShotId) => (news: NewsContent): boolean => news.scene === scene && news.shot === shot
const only = (...ids: readonly string[]) => (news: NewsContent): boolean => ids.includes(news.id)

export const ANOMALIES: readonly Anomaly[] = [
  {
    id: 'ANM-01',
    name: '映像の端のゾンビ',
    difficulty: 'easy',
    target: 'video',
    effect: 'zombie',
    fits: at('residential'),
    outcome: {
      kind: 'player_fatal',
      message: '窓から、何かが転がり込んできた。',
      ending: 'windowIntruder',
    },
  },
  {
    id: 'ANM-02',
    name: '核戦争級のボヤ騒ぎ',
    difficulty: 'easy',
    target: 'video',
    effect: 'mushroomCloud',
    fits: at('cityNight'),
    outcome: {
      kind: 'world',
      omen: 'flash',
      message: '窓の外が、一瞬だけ真っ白になった。',
      region: '南区',
      bulletin: '南区の情報は取得できません',
      report: '地図から消失。原因は「ボヤ」と発表。',
    },
  },
  {
    id: 'ANM-03',
    name: '垂直落下する巨大隕石',
    difficulty: 'easy',
    target: 'video',
    effect: 'meteor',
    fits: at('cityNight', 'sky'),
    outcome: {
      kind: 'world',
      omen: 'quake',
      message: '遠い地鳴り。部屋が、かすかに揺れている。',
      region: '隣県 沿岸部',
      bulletin: '【速報】隣県沿岸部が壊滅 直径数キロの落下物か',
      report: '落下物により壊滅。海岸線が消えた。',
    },
  },
  {
    id: 'ANM-04',
    name: 'レンズに張り付く手形',
    difficulty: 'easy',
    target: 'video',
    effect: 'handprints',
    fits: at('station'),
    outcome: {
      kind: 'player_erode',
      message: 'テレビの画面に、黒い手形が付いている。……外側から。',
      haunt: 'handprints',
    },
  },
  {
    id: 'ANM-05',
    name: '自室を見上げる中継',
    difficulty: 'medium',
    target: 'video',
    effect: 'ownRoom',
    fits: at('residential'),
    outcome: {
      kind: 'player_fatal',
      message: '窓を、誰かが叩いている。',
      ending: 'windowPeeper',
    },
  },
  {
    id: 'ANM-06',
    name: '逆流する赤い川',
    difficulty: 'medium',
    target: 'video',
    effect: 'redRiver',
    fits: at('river'),
    outcome: {
      kind: 'world',
      omen: 'siren',
      message: '遠くで、防災無線のサイレンが鳴り始めた。',
      region: '北川流域',
      bulletin: '北川流域の市町村と通信途絶 川には近づかないでください',
      report: '全市町村と通信途絶。水は今も上流へ流れている。',
    },
  },
  {
    id: 'ANM-07',
    name: '静止した群衆と振り向く1人',
    difficulty: 'medium',
    target: 'video',
    effect: 'frozenCrowd',
    fits: at('shoppingStreet'),
    outcome: {
      kind: 'player_erode',
      message: '玄関のドアが、少し開いている。誰かが立っている。',
      haunt: 'doorVisitor',
    },
  },
  {
    id: 'ANM-08',
    name: '深夜の太陽',
    difficulty: 'hard',
    target: 'video',
    effect: 'midnightSun',
    fits: at('shoppingStreet'),
    outcome: {
      kind: 'world',
      omen: 'daylight',
      message: 'カーテンの隙間が明るい。まだ、真夜中のはずなのに。',
      region: '西都市',
      bulletin: '西都市に異常高温警報 日没の見込みなし',
      report: '昼夜が崩壊。太陽が沈まない。',
    },
  },
  {
    id: 'ANM-09',
    name: 'キャスターの異形化',
    difficulty: 'easy',
    target: 'anchor',
    effect: 'distortedAnchor',
    fits: anywhere,
    outcome: {
      kind: 'player_fatal',
      message: '画面が暗転し、長い影が部屋へ溢れ出した。',
      ending: 'tvShadow',
    },
  },
  {
    id: 'ANM-10',
    name: 'スタジオ背後の霊障',
    difficulty: 'easy',
    target: 'anchor',
    effect: 'studioGhost',
    fits: anywhere,
    outcome: {
      kind: 'player_erode',
      message: '首の後ろに、冷たい息がかかった。',
      haunt: 'breathBehind',
    },
  },
  {
    id: 'ANM-11',
    name: '視聴者を追い続ける視線',
    difficulty: 'medium',
    target: 'anchor',
    effect: 'stareAnchor',
    fits: anywhere,
    outcome: {
      kind: 'player_erode',
      message: 'テレビの映りが悪い。……今、こちらに話しかけたのか？',
      haunt: 'watched',
    },
  },
  {
    id: 'ANM-12',
    name: '増殖する双子キャスター',
    difficulty: 'medium',
    target: 'anchor',
    effect: 'twinAnchor',
    fits: anywhere,
    outcome: {
      kind: 'world',
      omen: 'double',
      message: '同じ声が、少し遅れてもう一度聞こえた。',
      region: '報道各局',
      bulletin: '各地の中継先で、出演者の取り違えが相次いでいます',
      report: '出演者が全員、同じ顔になった。',
    },
  },
  {
    id: 'ANM-13',
    name: '室内でずぶ濡れのキャスター',
    difficulty: 'hard',
    target: 'anchor',
    effect: 'soakedAnchor',
    fits: anywhere,
    outcome: {
      kind: 'player_erode',
      message: '天井から、水が落ちてくる。床の水溜まりが黒い。',
      haunt: 'leak',
    },
  },
  {
    id: 'ANM-14',
    name: '黒塗り検閲された顔',
    difficulty: 'hard',
    target: 'anchor',
    effect: 'censoredAnchor',
    fits: anywhere,
    outcome: {
      kind: 'world',
      omen: 'dark',
      message: '窓の外の明かりが、一つ残らず消えた。',
      region: '中央区',
      bulletin: '中央区の全住民の記録が見つかりません 該当する区は存在しないとの回答',
      report: '住民の記録がすべて消失。区があったことを誰も覚えていない。',
    },
  },
  {
    id: 'ANM-15',
    name: '誇張された壊滅見出し',
    difficulty: 'easy',
    target: 'headline',
    effect: null,
    fits: only('NWS-15'),
    patch: { headline: '【速報】東区全域が完全焼失・生存者なし' },
    outcome: {
      kind: 'world',
      omen: 'fire',
      message: '窓の外、遠くの空が赤く染まっている。東区の方角だ。',
      region: '東区',
      bulletin: '東区全域で火災 生存者の情報なし',
      report: '全域が焼失。生存者なし。',
    },
  },
  {
    id: 'ANM-16',
    name: '視聴者への名指し警告',
    difficulty: 'easy',
    target: 'headline',
    effect: 'namedWarning',
    fits: anywhere,
    patch: { headline: '【緊急】今テレビを観ているあなた、玄関の鍵は閉めましたか' },
    outcome: {
      kind: 'player_fatal',
      message: '玄関の鍵が、外から開いた。',
      ending: 'doorIntruder',
    },
  },
  {
    id: 'ANM-17',
    name: '未来の確定災害見出し',
    difficulty: 'medium',
    target: 'headline',
    effect: 'futureDisaster',
    fits: anywhere,
    patch: { headline: '明日正午に発生した大地震の被害まとめ（すでに確定）' },
    outcome: {
      kind: 'world',
      omen: 'quake',
      message: '部屋が揺れている。……明日の、はずだったのに。',
      region: '南部 沿岸地方',
      bulletin: '【速報】明日正午の大地震が先ほど発生 被害は発表済みのとおり',
      report: '翌日の大地震が前夜に発生。被害は見出しのとおり。',
    },
  },
  {
    id: 'ANM-18',
    name: '148%の統計見出し',
    difficulty: 'hard',
    target: 'headline',
    effect: 'impossibleStat',
    fits: anywhere,
    patch: { headline: '住民の148%が「隣人を見たことがない」と回答' },
    outcome: {
      kind: 'world',
      omen: 'crowded',
      message: '向かいの建物の窓に、残らず明かりが点いた。大勢の声がする。',
      region: '東川市',
      bulletin: '東川市を全面封鎖 住民の数が戸籍の1.5倍を超え、なお増加中',
      report: '人口が増え続け、市ごと封鎖された。',
    },
  },
  {
    id: 'ANM-19',
    name: '番組終了を否定する見出し',
    difficulty: 'hard',
    target: 'headline',
    effect: 'endlessBroadcast',
    fits: anywhere,
    patch: { headline: '【特別編成】今夜の放送はあなたが目を閉じるまで終わりません' },
    outcome: {
      kind: 'player_erode',
      message: '時計が戻っている。このニュースは、さっき観たはずだ。',
      haunt: 'rewind',
    },
  },
  {
    id: 'ANM-20',
    name: '呪詛・文字化けテロップ',
    difficulty: 'easy',
    target: 'body',
    effect: 'corruptedBody',
    fits: (news) => news.forecast === undefined,
    patch: { corruptedTail: '■ミテルゾミテルゾ縺ドアヲアケロ繧■ミテルゾ' },
    outcome: {
      kind: 'player_erode',
      message: '視界の端がちらつく。部屋が、赤黒く見える。',
      haunt: 'redDarkness',
    },
  },
  {
    id: 'ANM-21',
    name: '異常高温の天気テロップ',
    difficulty: 'medium',
    target: 'body',
    effect: 'heatForecast',
    fits: (news) => news.forecast !== undefined,
    patch: {
      forecast: [
        { area: '市内', weather: '晴れ', temperature: '11℃ / 2℃', rain: '0%' },
        { area: '北部', weather: '晴れ', temperature: '9℃ / -1℃', rain: '10%' },
        { area: '沿岸', weather: '晴れ時々曇り', temperature: '12℃ / 4℃', rain: '10%' },
        { area: '隣県', weather: '晴れ', temperature: '240℃ / 198℃', rain: '100%（鉛）' },
      ],
    },
    outcome: {
      kind: 'world',
      omen: 'heatwave',
      message: '窓の向こうを、赤い光が走った。',
      region: '隣県 内陸部',
      bulletin: '【気象】隣県内陸部で240度を観測 鉛の雨は明け方まで続く見込み',
      report: '熱波で壊滅。予報は的中した。',
    },
  },
  {
    id: 'ANM-22',
    name: '自室の行動を実況する本文',
    difficulty: 'medium',
    target: 'body',
    effect: 'roomReport',
    fits: only('NWS-01', 'NWS-16', 'NWS-22'),
    sentence: '22時過ぎに仕事から帰宅した住人は、鞄を置いたまま画面を見つめています。',
    outcome: {
      kind: 'player_fatal',
      message: '窓の外に、白いものが浮かんでいる。',
      ending: 'windowFace',
    },
  },
  {
    id: 'ANM-23',
    name: '焼失ビルの通常営業',
    difficulty: 'hard',
    target: 'body',
    effect: 'burntBuilding',
    fits: only('NWS-23'),
    sentence: '昨日全焼し更地になった駅前ビルで、今朝も通常どおり開店セールが行われました。',
    outcome: {
      kind: 'world',
      omen: 'procession',
      message: '窓の外を、大勢の足音が同じ方角へ歩いていく。',
      region: '新町',
      bulletin: '新町の駅前ビル跡地で行方不明者相次ぐ 跡地には近づかないでください',
      report: '住民が焼け跡へ入り続け、誰も出てこない。',
    },
  },
  {
    id: 'ANM-24',
    name: '季節・地理の破綻',
    difficulty: 'hard',
    target: 'body',
    effect: 'brokenSeason',
    fits: only('NWS-24'),
    sentence: '記録的猛暑で海開きが行われ、サクラ前線が北極から地下300mに到達しました。',
    outcome: {
      kind: 'world',
      omen: 'season',
      message: '窓の外に、花びらが舞っている。下から、上へ。',
      region: '隣県 山間部',
      bulletin: '【気象】隣県山間部は猛暑のち流氷 地下300mで桜が満開 標高は毎時更新します',
      report: '季節と地形が崩壊。地図が毎時書き換わっている。',
    },
  },
  {
    id: 'ANM-25',
    name: '1人暮らしの2人目の足音',
    difficulty: 'hard',
    target: 'body',
    effect: 'secondTenant',
    fits: only('NWS-25'),
    sentence: '1人暮らしの部屋から2人分の足音が確認されたため、監視を続けています。',
    outcome: {
      kind: 'player_erode',
      message: 'ベッドの下から、息が聞こえる。……一人暮らしのはずだ。',
      haunt: 'underBed',
    },
  },
  {
    id: 'ANM-26',
    name: '逆再生・金属的ノイズ',
    difficulty: 'easy',
    target: 'audio',
    effect: 'distortedAudio',
    fits: anywhere,
    outcome: {
      kind: 'player_erode',
      message: 'テレビの低い唸りが、部屋のあちこちから聞こえる。',
      haunt: 'surroundHum',
    },
  },
  {
    id: 'ANM-27',
    name: '音声に混ざるドアノック',
    difficulty: 'easy',
    target: 'audio',
    effect: 'doorKnock',
    fits: anywhere,
    outcome: {
      kind: 'player_fatal',
      message: 'テレビからではない。玄関のドアが、叩かれている。',
      ending: 'doorKnocker',
    },
  },
  {
    id: 'ANM-28',
    name: '平和なニュースに緊急サイレン',
    difficulty: 'medium',
    target: 'audio',
    effect: 'emergencyAlarm',
    fits: anywhere,
    outcome: {
      kind: 'world',
      omen: 'siren',
      message: '窓の外でも、サイレンが鳴り始めた。',
      region: '湾岸区',
      bulletin: '湾岸区で原因不明の大規模な混乱 現地へは向かわないでください',
      report: '住民が一斉に逃げ出した。何から逃げたのかは不明。',
    },
  },
  {
    id: 'ANM-29',
    name: 'ニュースの合間の低い囁き',
    difficulty: 'medium',
    target: 'audio',
    effect: 'whisper',
    fits: anywhere,
    outcome: {
      kind: 'player_erode',
      message: '耳元で、誰かが囁いた。',
      haunt: 'earWhisper',
    },
  },
  {
    id: 'ANM-30',
    name: '追悼ニュースと陽気な歓声',
    difficulty: 'hard',
    target: 'audio',
    effect: 'cheerfulMourning',
    fits: only('NWS-30'),
    outcome: {
      kind: 'world',
      omen: 'laughter',
      message: '窓の外を、大勢の笑い声が遠ざかっていく。',
      region: '霧ヶ浜',
      bulletin: '霧ヶ浜で住民の所在不明相次ぐ 笑いながら歩いていく姿を複数が目撃',
      report: '住民が笑いながら町を出て、一人も戻らない。',
    },
  },
]
