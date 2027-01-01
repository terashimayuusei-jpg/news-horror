import type { CommentaryContent } from '../broadcast/commentary.ts'
import type { BulletinLines } from '../broadcast/interruptions.ts'
import type { CameraIndex } from '../broadcast/kit.ts'
import type { NewsContent, SceneId } from '../broadcast/newsFeed.ts'
import type { ActiveEffects, RegionId, TvEffect } from '../broadcast/tvCanvas.ts'

/**
 * 遠方被害が自室に届く形。
 * fire: 遠くの空が赤く燃え続ける / flash: 窓の外が一瞬白く光る / quake: 地鳴りと部屋の揺れ
 * siren: 防災無線のサイレンが鳴り続ける / daylight: 真夜中の窓が昼の色に染まる
 * double: 以降の中継に、キャスターと同じ顔のリポーターが立つ
 * dark: 窓の外の明かりが消え失せる / crowded: 窓の外の部屋に残らず明かりが点き、ざわめきが続く
 * heatwave: 窓の向こうを赤い光が走る / procession: 明かりを持った人の列が、窓の外を同じ方角へ流れ続ける
 * season: 真冬の窓の外に花びらが舞い続ける / laughter: 窓の外の笑い声が遠ざかり、ときどき戻ってくる
 * moon: 大きくなった月が、窓のすぐ外まで降りてきて居座る / cough: 窓の外が咳であふれ、明かりが一つずつ消えていく
 * flyingTown: 明かりの点いた家が、窓の外を飛んでいく / gnawed: 何かが建物を噛み砕く音が続き、街並みに食い千切られた跡が増えていく
 */
/**
 * 窓の下の道で起きること。放送で見逃したことが、そのまま道で起きる。scene/outsideStage.ts が描く
 * gazer: 街灯の下から見上げる1人 / creepingJizo: 街灯が瞬くたびに近づく地蔵 / blackGutter: 側溝から広がる黒い水
 * redFlood: 道に溢れる赤い水 / backward: 人も車も、後ろ向きに進む / groundFire: 光る裂け目が伸びてくる
 * strayTrain: 線路のない道を、満員の電車が通る / balloonPeek: 歯を剥いた気球が、窓を覗く / meatRain: 空から、肉の塊が降り続ける
 * charred: 焼け焦げた建物の窓に、明かりと人影 / pointed: 道に立つ全員が、この窓を指す
 * misshapen: 向かいの窓の人影の、腕や首の数が合わない / carsVanish: 道の途中で、車が消えていく
 */
export const YARD_EVENTS = [
  'gazer', 'creepingJizo', 'blackGutter', 'redFlood', 'backward', 'groundFire', 'strayTrain', 'balloonPeek', 'meatRain', 'charred', 'pointed', 'misshapen', 'carsVanish',
] as const
export type YardEvent = (typeof YARD_EVENTS)[number]
export const isYardEvent = (id: string): id is YardEvent => (YARD_EVENTS as readonly string[]).includes(id)

/** distantBlast: 音のない閃光と、遅れて届く衝撃 / neighborCall: 隣の部屋から、名前を尋ねる声 / hush: 街の音が、すべて消える */
export type WorldOmen =
  | YardEvent
  | 'distantBlast'
  | 'neighborCall'
  | 'hush'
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
  | 'moon'
  | 'cough'
  | 'flyingTown'
  | 'gnawed'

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
 * poltergeist: 部屋の物が浮いて飛び散り、荒れたまま残る / mewing: 玄関の外で、人の声が猫のように鳴き続ける
 * cabbage: ベッドの枕に、人の顔を包んだ白菜が載り、こちらを見ている
 * shelfFace: テレビ台の棚の奥に顔があり、目でこちらを追う / footprints: 濡れた素足の跡が、壁から天井へ登っていく
 * wallHands: 奥の壁紙を、内側から手のひらが押し続ける / eyeballs: テレビ台と床に目玉が転がり、こちらを見て、1つずつ増える
 * slotArm: 玄関の郵便受けから腕が伸びて、内側の鍵を探し、蓋が鳴り続ける
 * bentoFingers: 食べかけの弁当の中で、焼けた指が動き、1本がこちらを指す / foggedWindow: 窓が曇って「ついた」と書かれ、手のひらの跡が残る
 * speakerDrum: 右のスピーカーの丸い所が洗濯機の窓になり、中で顔が回る
 * intercom: 玄関脇のインターホンが鳴り、画面の顔が近づく。その後も鳴り続ける / curtain: カーテンがひとりでに閉まり、裏から人の形が押す
 * clawWall: 右の壁紙が、内側から引っかかれて裂け、4本ずつの爪の跡が増え続ける
 * waders: 川から上がった人の列が、窓の下の道に立ち、街灯が瞬くたびに近づいている
 * stormRoom: 部屋が暴風で揺れ、紙が舞い、突風が間を空けて繰り返す
 * postcards: 玄関の郵便受けから、この部屋宛てのはがきが差し込まれ、床に積もり続ける
 * wallShadows: 電気スタンドが瞬くたびに、そこにいない人の影が、壁に1人ずつ増える
 * airCrack: テレビの左手前の空中にひびが走り、裂けた隙間の奥から指が掛かる。その後も、間を置いて掴み直す / needleCeiling: 天井から針の先が突き出し、増え続けて、1本ずつ落ちる
 * windowRain: 自室の窓にだけ、雨が降り続ける / loudspeaker: 屋外のスピーカーが、この部屋の住所を読み上げる
 * mirrorGuest: 玄関の姿見の中にだけ、人が立っている / condolence: 供花を抱えた喪服の人が、玄関に立つ
 */
export type HauntId =
  | YardEvent
  | 'windowRain'
  | 'loudspeaker'
  | 'mirrorGuest'
  | 'condolence'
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
  | 'poltergeist'
  | 'mewing'
  | 'cabbage'
  | 'shelfFace'
  | 'footprints'
  | 'wallHands'
  | 'eyeballs'
  | 'slotArm'
  | 'bentoFingers'
  | 'foggedWindow'
  | 'speakerDrum'
  | 'intercom'
  | 'curtain'
  | 'airCrack'
  | 'needleCeiling'
  | 'clawWall'
  | 'waders'
  | 'stormRoom'
  | 'postcards'
  | 'wallShadows'

export interface ErodeOutcome {
  kind: 'player_erode'
  message: string
  haunt: HauntId
}

/**
 * windowIntruder: 窓を破って転がり込み、明滅の中で立ち上がって飛びかかってくる
 * windowPeeper: 窓を叩き、ガラスに張り付いて覗き込む
 * doorIntruder: 玄関の鍵が開き、入ってくる / longNeck: 首の骨が鳴るたびに目が天井へ近づき、見下ろすと、自分の首が長く伸びている。頭まで血が届かず、暗くなる
 * windowFace: 造作のない白い顔が窓に押し付けられ、ガラスが割れる
 * doorKnocker: 番組で鳴っていたノックが玄関で鳴り、ノブが回って開く
 * wallEyes: 壁の模様が目と顔になって流れ、テレビに話しかけられ、壁ごと迫ってくる
 * signWorker: 背後で重機の音が膨らんで途切れ、振り向くと、ショベルの腕を振りかぶった作業員がいる
 * lastTrain: 踏切の音とともに、電車が奥の壁を突き破る / skyFall: 上下が入れ替わって天井へ落ち、家ごと、夜空へ落ちていく
 * roomFire: ドアの外で火を点けられ、炎と煙に巻かれる
 * sealedFace: 自分の口とまぶたが、皮膚で塞がっていく / drainHair: 天井から濡れた髪が垂れ、顔に巻きついて引き上げられる。何も見えなくなった後、逆さの顔が目の前に出る
 * heartGrip: テレビに自分の胸の写真が映り、骨の手が心臓を掴む。見下ろすと、胸から指の骨が出ている
 * mannequins: 明かりが瞬くたびに、暗い部屋のマネキンが増え、囲まれて、上から覗き込まれる
 * flatline: 自分の脈の線がテレビから壁へ走り出し、次第に遅くなって、平らになる
 * skyEye: 窓の外が真っ暗になり、窓いっぱいの目が開く。目が合うとガラスが割れ、開いた瞳孔に飲み込まれる
 * resuscitation: 胸が止まって床に倒れ、覗き込む人形たちに胸を押され、樹脂の口で息を塞がれる
 * cupboard: 体が音を立てて畳まれ、気づくと戸棚の中にいる。隣で畳まれている人が、手を伸ばして戸を閉める
 * darkEyes: 明かりが落ち、部屋の隅で、窓にいなかった男の目が開く。瞬くたびに場所を変え、テレビが点くと、目の前に立っている
 * bearBurst: 玄関の外で鼻息がし、ドアを引っかく音が体当たりに変わり、ドアを破って、熊ではない何かが頭から突っ込んでくる
 * abduction: 天井の継ぎ目から光が漏れ、屋根ごと吹き飛んで、空の船へ吸い上げられる。気がつくと船の中で、大勢に囲まれている
 * spiritedAway: 背後で鈴が鳴り、振り向いても誰もいない。向き直ると、目の前に神がいて、顔を覗き込まれる
 * capybaraFlood: 部屋にいる1頭のカピバラが、明かりの瞬くたびに増え、窓の外まで埋まって、目の前まで積み上がる
 * drowned: 床から水が満ち、天井との隙間が消える。水の底で、水槽の魚が泳いでいる
 * tvLoop: 観ているテレビに、観ている自分の背中が映る。そこへ引き込まれ、自分のいる部屋が、次々に、外のテレビの映像になっていく
 * airRaid: 窓の外へ光が次々に落ち、最後の1つがこの部屋へ来る（異変ではなく、三日目の最後の緊急ニュースの結末）
 *
 * 異変1つに結末1つ。同じ結末を、別の異変で使い回さない。
 */
export type FatalEnding =
  | 'windowIntruder'
  | 'windowPeeper'
  | 'doorIntruder'
  | 'windowFace'
  | 'doorKnocker'
  | StagedEnding

/** 専用の見せ場を fatalScenes.ts が描く結末 */
export type StagedEnding = 'longNeck' | 'wallEyes' | 'signWorker' | 'lastTrain' | 'skyFall' | 'roomFire' | 'sealedFace' | 'drainHair' | 'heartGrip' | 'mannequins' | 'flatline' | 'skyEye' | 'resuscitation' | 'cupboard' | 'darkEyes' | 'bearBurst' | 'abduction' | 'spiritedAway' | 'capybaraFlood' | 'drowned' | 'tvLoop' | 'airRaid'

/**
 * 帰り道で来る死。放送の夜ではなく、見逃した後の帰り道で、ジャンプスケアとともに来る（scene/wayAmbush.ts）。
 * roadBeast: 後ろをついて来る4本足の音へ振り向くと、目の前に口がある（ANM-38）
 * roadGiant: 揺れが来ても道の真ん中にいると、足の裏が落ちてくる（ANM-45）
 * roadBear: 揺れる自販機の前を通ると、倒して飛び出してくる（ANM-91）
 * roadNeedle: 風を切る音に空を見上げると、針が目へ落ちてくる（ANM-88）
 * roadTrain: 鳴り出した線路の上に残っていると、電車が来る（ANM-47）
 * roadRift: 空中の裂け目の前へ寄ると、中から腕に引き込まれる（ANM-87）
 * roadPost: 黒い水の溢れるポストへ寄ると、口から腕が出る（ANM-33）
 * roadMirror: カーブミラーの人を見つめ続けると、真後ろに来ている（ANM-35）
 */
export type RoadEnding = 'roadBeast' | 'roadGiant' | 'roadBear' | 'roadNeedle' | 'roadTrain' | 'roadRift' | 'roadPost' | 'roadMirror'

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
  /** 小物の異変。領域全体ではなく、その小物の上をクリックしたときだけ正解にする（範囲は fieldScenes.ts の props） */
  prop?: true
  /** 同じ枠では、必ず最初の異変にする。どのカメラから見ても、初めから起きていないと成り立たない異変 */
  leadOnly?: true
  /** 現場が初めて映る時からではなく、映像がこのカメラに切り替わった瞬間に現れる異変（cuts のあるニュースだけ） */
  onCut?: CameraIndex
  /** 専用の描画と音。文面だけで成立する異変は null。 */
  effect: TvEffect | null
  /** このニュースや解説に重ねても成立するか。映像の異変は、対応する現場でしか描けない。 */
  fits: (content: NewsContent | CommentaryContent) => boolean
  /** 差し替える文面。指摘されると外れ、ニュース本来の文面に戻る。 */
  patch?: Partial<Pick<NewsContent, 'headline' | 'corruptedTail' | 'forecast' | 'caption'>> & {
    /** 変な緊急速報の文面。target が 'bulletin' の異変だけに書く */
    bulletin?: BulletinLines
  }
  /** 原稿のうち1文だけを差し替える文面。どの文に入るかは、現れるときに決まる（gameState.ts）。1行（全角39字）に収める */
  sentence?: string
  /** 放置時の結果。適用と演出は escalation.ts が行う。 */
  outcome: Outcome
}

/** 異変の描画と音を、対象の領域に割り当てる。 */
export function effectsOf(anomaly: Anomaly | null): ActiveEffects {
  return anomaly?.effect ? { [anomaly.target]: anomaly.effect } : {}
}

type Fits = Anomaly['fits']

/** ニュースにも解説にも重ねられる。キャスターの異変は、解説には映らないため使わない */
const anywhere: Fits = () => true
const inNews: Fits = (content) => 'scene' in content
const inCommentary: Fits = (content) => 'chart' in content
const at = (scene: SceneId): Fits => (content) => 'scene' in content && content.scene === scene
/** 変な緊急速報。ニュースではなく速報に現れるため、進行表へは gameState.ts が別に組み込む */
const inBulletin: Fits = () => false
const anyOf = (...scenes: readonly SceneId[]): Fits => (content) => 'scene' in content && scenes.includes(content.scene)
const only = (...ids: readonly string[]): Fits => ({ id }) => ids.includes(id)

export const ANOMALIES: readonly Anomaly[] = [
  {
    id: 'ANM-01',
    name: '自宅へ入っていく怪物',
    difficulty: 'medium',
    target: 'video',
    effect: 'zombie',
    fits: at('residential'),
    outcome: {
      kind: 'player_fatal',
      message: '窓が割れた。……さっき、この建物へ入っていったものだ。',
      ending: 'windowIntruder',
    },
  },
  {
    id: 'ANM-02',
    name: '核戦争級のボヤ騒ぎ',
    difficulty: 'easy',
    target: 'video',
    effect: 'mushroomCloud',
    fits: at('warehouse'),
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
    name: '山の向こうへ落ちる隕石',
    difficulty: 'medium',
    target: 'video',
    effect: 'meteor',
    fits: at('stargazing'),
    outcome: {
      kind: 'world',
      omen: 'distantBlast',
      message: '音のしない光。……遅れて、部屋が揺れた。',
      region: '隣県 沿岸部',
      bulletin: '【速報】隣県沿岸部に隕石が相次ぎ落下 一帯と連絡取れず',
      report: '隕石が次々と落ち、壊滅。海岸線が消えた。',
    },
  },
  {
    id: 'ANM-04',
    name: 'レンズに張り付く手形',
    difficulty: 'medium',
    target: 'video',
    effect: 'handprints',
    fits: at('aquarium'),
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
    patch: { caption: { kind: 'live', place: '西町3丁目8 灯荘 204号室' } },
    outcome: {
      kind: 'player_fatal',
      message: '窓を、誰かが叩いている。',
      ending: 'windowPeeper',
    },
  },
  {
    id: 'ANM-06',
    name: '逆流する赤い川',
    difficulty: 'hard',
    target: 'video',
    effect: 'redRiver',
    fits: at('oldBridge'),
    outcome: {
      kind: 'world',
      omen: 'redFlood',
      message: '下の道に、赤い水が溢れている。水は、坂の上へ流れていく。',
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
    fits: at('yearMarket'),
    outcome: {
      kind: 'player_erode',
      message: '窓の下の道に、誰かが立ち止まっている。……こちらを見上げている。',
      haunt: 'gazer',
    },
  },
  {
    id: 'ANM-08',
    name: '深夜の太陽',
    difficulty: 'hard',
    target: 'video',
    effect: 'midnightSun',
    fits: at('skyDeck'),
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
    fits: inNews,
    outcome: {
      kind: 'player_fatal',
      message: '首の骨が、鳴った。……目の高さが、少しずつ上がっていく。',
      ending: 'longNeck',
    },
  },
  {
    id: 'ANM-10',
    name: 'スタジオ背後の霊障',
    difficulty: 'easy',
    target: 'anchor',
    effect: 'studioGhost',
    fits: inNews,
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
    fits: inNews,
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
    fits: inNews,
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
    fits: inNews,
    outcome: {
      kind: 'player_erode',
      message: '窓に、雨が当たっている。外の道は、乾いている。',
      haunt: 'windowRain',
    },
  },
  {
    id: 'ANM-14',
    name: '黒塗り検閲された顔',
    difficulty: 'hard',
    target: 'anchor',
    effect: 'censoredAnchor',
    fits: inNews,
    outcome: {
      kind: 'world',
      omen: 'neighborCall',
      message: '隣の部屋から、声がする。……お名前は、と聞いている。',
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
    patch: { headline: '明日未明にかけて発生した大地震' },
    outcome: {
      kind: 'world',
      omen: 'quake',
      message: '部屋が揺れている。……明日の、はずだったのに。',
      region: '南部 沿岸地方',
      bulletin: '【速報】明日未明の大地震が先ほど発生 被害は発表済みのとおり',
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
    patch: { headline: '今夜の放送はあなたが目を閉じるまで終わりません' },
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
    fits: only('NWS-22'),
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
      omen: 'charred',
      message: '向かいの建物が、焼け焦げている。窓には明かりが点いて、誰かが働いている。',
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
      message: '窓の外に、桜の花びらが舞っている。……真冬の、夜なのに。',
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
  {
    id: 'ANM-31',
    name: 'のぼり旗の1文字違い',
    difficulty: 'hard',
    target: 'video',
    effect: 'bannerText',
    prop: true,
    fits: at('yearMarket'),
    outcome: {
      kind: 'world',
      omen: 'procession',
      message: '窓の外を、大勢が黙って歩いていく。列の先に、市が立っている。',
      region: '港町商店街',
      bulletin: '港町商店街の歳末売り出し 住民の在庫は残りわずかです',
      report: '住民が全員売り切れた。買い手は分かっていない。',
    },
  },
  {
    id: 'ANM-32',
    name: '逆に回る街頭時計',
    difficulty: 'medium',
    target: 'video',
    effect: 'reverseClock',
    prop: true,
    fits: at('clockShop'),
    outcome: {
      kind: 'player_erode',
      message: '下の道を、車も人も、後ろ向きに進んでいく。',
      haunt: 'backward',
    },
  },
  {
    id: 'ANM-33',
    name: '黒い水が溢れるポスト',
    difficulty: 'medium',
    target: 'video',
    effect: 'blackPostBox',
    prop: true,
    fits: at('postOffice'),
    outcome: {
      kind: 'player_erode',
      message: '下の道の側溝から、黒い水が溢れている。ポストと同じ水だ。',
      haunt: 'blackGutter',
    },
  },
  {
    id: 'ANM-34',
    name: '「見るな」の道路標識',
    difficulty: 'medium',
    target: 'video',
    effect: 'stopSign',
    prop: true,
    fits: at('oldTunnel'),
    outcome: {
      kind: 'player_fatal',
      message: '見てしまった。……壁が、見返している。',
      ending: 'wallEyes',
    },
  },
  {
    id: 'ANM-35',
    name: 'カーブミラーにだけ映る人',
    difficulty: 'hard',
    target: 'video',
    effect: 'mirrorStranger',
    prop: true,
    fits: at('oldTunnel'),
    outcome: {
      kind: 'player_erode',
      message: '消えたテレビの画面に、誰かが映っている。……振り向いても、誰もいない。',
      haunt: 'mirrorGuest',
    },
  },
  {
    id: 'ANM-36',
    name: '1体多い地蔵',
    difficulty: 'hard',
    target: 'video',
    effect: 'extraJizo',
    prop: true,
    fits: at('jizoRoad'),
    outcome: {
      kind: 'player_erode',
      message: '下の道に、地蔵が1体立っている。さっきまで、なかったはずだ。',
      haunt: 'creepingJizo',
    },
  },
  {
    id: 'ANM-37',
    name: '無人で揺れるブランコ',
    difficulty: 'medium',
    target: 'video',
    effect: 'emptySwing',
    prop: true,
    fits: at('benchPark'),
    outcome: {
      kind: 'player_erode',
      message: '耳元で、小さな子どもが囁いた。……ついて来たらしい。',
      haunt: 'earWhisper',
    },
  },
  {
    id: 'ANM-38',
    name: '破られた獣舎の柵',
    difficulty: 'hard',
    target: 'video',
    effect: 'brokenCage',
    prop: true,
    fits: at('capybaraYard'),
    outcome: {
      kind: 'world',
      omen: 'dark',
      message: '窓の外の明かりが、端から順に消えていく。何かが、近づいている。',
      region: '動物園周辺',
      bulletin: '市立動物園の柵が破られ、何かが逃走中 明かりを消して声を出さないでください',
      report: '逃げ出したものに襲われ、明かりの点いた家から順に消えた。',
    },
  },
  {
    id: 'ANM-39',
    name: '全員がこちらを見る参列者',
    difficulty: 'medium',
    target: 'video',
    effect: 'staringMourners',
    prop: true,
    fits: at('memorialSite'),
    outcome: {
      kind: 'player_erode',
      message: '玄関のドアが、少し開いている。喪服の誰かが、花を抱えて立っている。',
      haunt: 'condolence',
    },
  },
  {
    id: 'ANM-40',
    name: '「道なし」の電光板',
    difficulty: 'medium',
    target: 'video',
    effect: 'roadless',
    prop: true,
    fits: at('snowPass'),
    outcome: {
      kind: 'world',
      omen: 'carsVanish',
      message: '車の音が、途中で消えた。……下の道の先が、ない。',
      region: '環状高速 沿線',
      bulletin: '【速報】環状高速の先で道路が消失 走行中の車と連絡が取れません',
      report: '表示のとおり、道路が消えた。その先の町へ行く道はもうない。',
    },
  },
  {
    id: 'ANM-41',
    name: '火を噴く路面の裂け目',
    difficulty: 'medium',
    target: 'video',
    effect: 'burningCrack',
    prop: true,
    fits: at('pileup'),
    outcome: {
      kind: 'world',
      omen: 'groundFire',
      message: '下の道に、赤く光る裂け目が走った。街まで、届いていた。',
      region: '環状高速 東側',
      bulletin: '環状高速の裂け目が東側の市街地へ拡大 火の勢いは衰えていません',
      report: '裂け目が市街地へ達し、一帯が燃え落ちた。',
    },
  },
  {
    id: 'ANM-42',
    name: '看板から消えた作業員',
    difficulty: 'hard',
    target: 'video',
    effect: 'emptySign',
    prop: true,
    fits: at('roadwork'),
    outcome: {
      kind: 'player_fatal',
      message: 'すぐ後ろで、工事が始まった。……こんな時間に、この部屋で。',
      ending: 'signWorker',
    },
  },
  {
    id: 'ANM-43',
    name: '自室が映る街頭ビジョン',
    difficulty: 'medium',
    target: 'video',
    effect: 'roomOnVision',
    prop: true,
    fits: at('bonusSeason'),
    outcome: {
      kind: 'player_fatal',
      message: 'テレビに、この部屋が映っている。……それを観ている、自分の背中も。',
      ending: 'tvLoop',
    },
  },
  {
    id: 'ANM-44',
    name: '全室の窓に立つ人影',
    difficulty: 'medium',
    target: 'video',
    effect: 'crowdedWindows',
    prop: true,
    fits: at('skyDeck'),
    outcome: {
      kind: 'world',
      omen: 'crowded',
      message: '向かいの建物の窓にも、残らず明かりが点いた。どの窓にも、誰かがいる。',
      region: '都心 オフィス街',
      bulletin: '都心のビル街で、全室に人影 入館の記録はなく、呼びかけにも応じません',
      report: 'すべての窓が、立ち尽くす人で埋まった。帰る人はいない。',
    },
  },
  {
    id: 'ANM-45',
    name: 'ビルの谷間を歩く巨人',
    difficulty: 'hard',
    target: 'video',
    effect: 'giant',
    prop: true,
    fits: at('skyDeck'),
    outcome: {
      kind: 'world',
      omen: 'quake',
      message: '重い足音がする。一歩ごとに、部屋が揺れている。',
      region: '都心 大通り',
      bulletin: '【速報】都心の大通りで建物の倒壊相次ぐ 巨大な人影は現在も移動中',
      report: '巨大な何かに踏み潰された。足跡は郊外へ続いている。',
    },
  },
  {
    id: 'ANM-46',
    name: '「あなた 方面」の案内板',
    difficulty: 'medium',
    target: 'video',
    effect: 'boundForYou',
    prop: true,
    fits: at('lastRun'),
    outcome: {
      kind: 'player_fatal',
      message: '踏切の音がする。……この部屋に、踏切などない。',
      ending: 'lastTrain',
    },
  },
  {
    id: 'ANM-47',
    name: '終電後に来た満員電車',
    difficulty: 'easy',
    target: 'video',
    effect: 'ghostTrain',
    prop: true,
    fits: at('lastRun'),
    outcome: {
      kind: 'world',
      omen: 'strayTrain',
      message: '窓の下を、電車が通り過ぎていく。線路は、ないはずだ。',
      region: '中央駅 周辺',
      bulletin: '中央駅に運行記録のない電車が到着 降りた乗客には近づかないでください',
      report: '降りてきた乗客が街を埋め、住民と入れ替わった。',
    },
  },
  {
    id: 'ANM-48',
    name: 'ホームへ這い上がる手',
    difficulty: 'easy',
    target: 'video',
    effect: 'edgeHands',
    prop: true,
    fits: at('lastRun'),
    outcome: {
      kind: 'player_erode',
      message: 'ベッドの下で、何かが動いた。縁を掴んで、這い上がろうとしている。',
      haunt: 'underBed',
    },
  },
  {
    id: 'ANM-49',
    name: '「水位 100m」の表示板',
    difficulty: 'hard',
    target: 'video',
    effect: 'hundredMeters',
    prop: true,
    fits: at('oldBridge'),
    outcome: {
      kind: 'player_erode',
      message: '天井から、水が落ちてくる。水は、もうこの部屋の上まで来ている。',
      haunt: 'leak',
    },
  },
  {
    id: 'ANM-50',
    name: '川の中に立つ人の列',
    difficulty: 'medium',
    target: 'video',
    effect: 'waders',
    prop: true,
    fits: at('oldBridge'),
    outcome: {
      kind: 'player_erode',
      message: '濡れた足音が、下の道で止まった。……川から、上がってきた。',
      haunt: 'waders',
    },
  },
  {
    id: 'ANM-51',
    name: '上下が逆さの表示板',
    difficulty: 'medium',
    target: 'video',
    effect: 'flippedBoard',
    prop: true,
    fits: at('oldBridge'),
    outcome: {
      kind: 'player_fatal',
      message: '机の上の物が、浮いている。……落ちる先が、入れ替わった。',
      ending: 'skyFall',
    },
  },
  {
    id: 'ANM-52',
    name: '「人口 1人」の札',
    difficulty: 'hard',
    target: 'video',
    effect: 'populationOne',
    prop: true,
    fits: at('jubilee'),
    outcome: {
      kind: 'world',
      omen: 'hush',
      message: '街の音が、消えた。この街に残っているのは、1人だけだ。',
      region: '西都市 全域',
      bulletin: '西都市の人口は現在1人です 残っている方は、窓に近づかないでください',
      report: '市民が1人を残して消えた。残った1人は、この部屋にいる。',
    },
  },
  {
    id: 'ANM-53',
    name: '目と口を開ける気球',
    difficulty: 'hard',
    target: 'video',
    effect: 'grinningBalloon',
    prop: true,
    fits: at('balloonField'),
    outcome: {
      kind: 'world',
      omen: 'balloonPeek',
      message: '窓の外に、大きな顔がある。……あの気球と、同じ顔だ。',
      region: '西都市 中心街',
      bulletin: '西都市の中心街で、笑いの止まらない人が急増 気球を見上げないでください',
      report: '気球を見た人が全員、同じ顔で笑い続けている。',
    },
  },
  {
    id: 'ANM-54',
    name: '大きくなる月',
    difficulty: 'medium',
    target: 'video',
    effect: 'growingMoon',
    prop: true,
    fits: at('stargazing'),
    outcome: {
      kind: 'world',
      message: '窓の外が、明るすぎる。……月が、すぐそこまで降りてきた。',
      omen: 'moon',
      region: '湾岸 埋立地',
      bulletin: '湾岸の埋立地で記録的な高潮 月までの距離は発表を差し控えます',
      report: '月に引き寄せられた海の底へ沈んだ。月は、まだ近づいている。',
    },
  },
  {
    id: 'ANM-55',
    name: '図表に載る「この部屋」',
    difficulty: 'easy',
    target: 'chart',
    effect: 'thisRoomRow',
    fits: only('EXP-01'),
    outcome: {
      kind: 'player_fatal',
      message: 'ドアの外で、マッチを擦る音がした。……今夜の1件は、この部屋だ。',
      ending: 'roomFire',
    },
  },
  {
    id: 'ANM-56',
    name: '100%を超える「人以外」',
    difficulty: 'medium',
    target: 'chart',
    effect: 'notHumanShare',
    fits: only('EXP-02'),
    outcome: {
      kind: 'world',
      omen: 'misshapen',
      message: '向かいの窓に、残らず明かりが点いた。……人影の、腕の数が合わない。',
      region: '市営団地',
      bulletin: '市営団地の全室に入居者を確認 うち37%は人ではありません 訪問には応じないでください',
      report: '住民の37%が人ではなくなった。割合は、今も増えている。',
    },
  },
  {
    id: 'ANM-57',
    name: '今夜で途切れる予測',
    difficulty: 'medium',
    target: 'chart',
    effect: 'zeroForecast',
    fits: only('EXP-03'),
    outcome: {
      kind: 'world',
      omen: 'dark',
      message: '窓の外の明かりが、一斉に消えた。予測のとおりだ。',
      region: '市内 全世帯',
      bulletin: '市内の電力需要は0になりました 使う人が残っていないためとみられます',
      report: '午前0時に電気を使う人がいなくなった。予測は的中した。',
    },
  },
  {
    id: 'ANM-58',
    name: '視聴者を指す解説者',
    difficulty: 'easy',
    target: 'anchor',
    effect: 'pointingCommentator',
    fits: inCommentary,
    outcome: {
      kind: 'player_erode',
      message: '下の道に、人が並んでいる。全員が、この窓を指している。',
      haunt: 'pointed',
    },
  },
  {
    id: 'ANM-59',
    name: '目と口の消えた解説者',
    difficulty: 'medium',
    target: 'anchor',
    effect: 'blankCommentator',
    fits: inCommentary,
    outcome: {
      kind: 'player_fatal',
      message: '口が、開かない。……まぶたも、くっついていく。',
      ending: 'sealedFace',
    },
  },
  {
    id: 'ANM-60',
    name: '死後の調査を語る解説',
    difficulty: 'hard',
    target: 'body',
    effect: null,
    fits: inCommentary,
    sentence: '実は、私が亡くなった昨年の冬の調査でも、まったく同じ傾向でした。',
    outcome: {
      kind: 'player_erode',
      message: '首の後ろに、冷たい息がかかった。解説の声が、画面の中からではない。',
      haunt: 'breathBehind',
    },
  },
  {
    id: 'ANM-61',
    name: '鍵が開いたという速報',
    difficulty: 'easy',
    target: 'bulletin',
    effect: null,
    fits: inBulletin,
    patch: { bulletin: ['市内すべての部屋の鍵が開きました', 'まもなく、係の者がうかがいます'] },
    outcome: {
      kind: 'player_erode',
      message: '玄関のドアが、少し開いている。……係の者が、立っている。',
      haunt: 'doorVisitor',
    },
  },
  {
    id: 'ANM-62',
    name: 'この部屋だけに流れる速報',
    difficulty: 'easy',
    target: 'bulletin',
    effect: null,
    fits: inBulletin,
    patch: { bulletin: ['この部屋にだけ、お伝えしています', 'もう少し、画面に近づいてください'] },
    outcome: {
      kind: 'player_erode',
      message: '外のスピーカーが、住所を読み上げている。……この部屋の住所だ。',
      haunt: 'loudspeaker',
    },
  },
  {
    id: 'ANM-63',
    name: '夜が終了したという速報',
    difficulty: 'easy',
    target: 'bulletin',
    effect: null,
    fits: inBulletin,
    patch: { bulletin: ['市内の夜は、先ほど終了しました', '窓の外を、見ないでください'] },
    outcome: {
      kind: 'world',
      omen: 'daylight',
      message: 'カーテンの隙間が明るい。……夜が、本当に終わっている。',
      region: '市内',
      bulletin: '市内の夜は終了しました 次の夜の予定はありません',
      report: '夜が来なくなった。誰も眠れない。',
    },
  },
  {
    id: 'ANM-64',
    name: '巻き戻る画面の時刻',
    difficulty: 'hard',
    target: 'clock',
    effect: 'rewindingClock',
    fits: anywhere,
    outcome: {
      kind: 'player_erode',
      message: '同じ映像が、もう一度流れ始める。……時計は、間違っていなかった。',
      haunt: 'rewind',
    },
  },
  {
    id: 'ANM-65',
    name: '全国で起きるポルターガイスト',
    difficulty: 'medium',
    target: 'headline',
    effect: 'poltergeistNews',
    fits: only('NRM-21'),
    patch: { headline: 'ポルターガイスト 全国各地で発生' },
    outcome: {
      kind: 'player_erode',
      message: '机の上の物が、ひとりでに浮き上がった。',
      haunt: 'poltergeist',
    },
  },
  {
    id: 'ANM-66',
    name: '人口を超えた感染者',
    difficulty: 'hard',
    target: 'body',
    effect: null,
    fits: only('NRM-22'),
    sentence: '人口41万人の市で、これまでに感染した人は52万人になりました。',
    outcome: {
      kind: 'world',
      omen: 'cough',
      message: '窓の外のあちこちで、咳が聞こえる。……明かりが、消えていく。',
      region: '北区',
      bulletin: '市の感染者52万人 人口を超え、なお増加中 北区は応答なし',
      report: '感染者が人口を超えた。明かりの消えた街に、咳だけが残る。',
    },
  },
  {
    id: 'ANM-67',
    name: '迷い猫の写真に写る人間',
    difficulty: 'easy',
    target: 'photo',
    effect: 'humanPhoto',
    fits: (content) => 'photo' in content,
    outcome: {
      kind: 'player_erode',
      message: '玄関の外で、猫が鳴いている。……人の声だ。',
      haunt: 'mewing',
    },
  },
  {
    id: 'ANM-68',
    name: '白菜に混じる頭',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'cabbageHead',
    fits: at('cabbageField'),
    outcome: {
      kind: 'player_erode',
      message: 'ベッドの枕に、白菜が置いてある。……葉の間で、何かがまばたきした。',
      haunt: 'cabbage',
    },
  },
  {
    id: 'ANM-69',
    name: '本の隙間から覗く顔',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'shelfFace',
    fits: at('library'),
    outcome: {
      kind: 'player_erode',
      message: 'テレビの下の棚で、何かが動いた。……奥の暗がりから、顔がこちらを見ている。',
      haunt: 'shelfFace',
    },
  },
  {
    id: 'ANM-70',
    name: '誰もいない雪原の足跡',
    difficulty: 'medium',
    target: 'video',
    prop: true,
    effect: 'snowFootprints',
    fits: at('highland'),
    outcome: {
      kind: 'player_erode',
      message: '足音がする。……濡れた裸足の足跡が、ひとりでに、壁を登っていく。',
      haunt: 'footprints',
    },
  },
  {
    id: 'ANM-71',
    name: '蛇口から垂れる髪',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'drainHair',
    fits: at('backyard'),
    outcome: {
      kind: 'player_fatal',
      message: '天井で、水の滴る音がする。……濡れた髪が、垂れてきた。',
      ending: 'drainHair',
    },
  },
  {
    id: 'ANM-72',
    name: '容器の内側から押す手',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'tankHands',
    fits: at('fuelStation'),
    outcome: {
      kind: 'player_erode',
      message: '壁紙が、膨らんでいる。……内側から、手のひらが押している。',
      haunt: 'wallHands',
    },
  },
  {
    id: 'ANM-73',
    name: '台を降りて来るマネキン',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'mannequin',
    fits: at('saleFloor'),
    outcome: {
      kind: 'player_fatal',
      message: '部屋の隅で、硬い足音がした。……明かりが、瞬き始める。',
      ending: 'mannequins',
    },
  },
  {
    id: 'ANM-74',
    name: '一点に集まる鳥の群れ',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'flockBall',
    fits: at('waterside'),
    outcome: {
      kind: 'world',
      omen: 'meatRain',
      message: '鳥の声が、いっせいに止んだ。……空から、肉の塊が降ってくる。',
      region: '西区',
      bulletin: '西区の上空に集まった鳥の大群が消える 空からの落下物が続く',
      report: '空から肉の塊が降り続け、誰も外へ出られない。',
    },
  },
  {
    id: 'ANM-75',
    name: '抽選器から出る目玉',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'lotteryEyes',
    fits: at('lotteryHall'),
    outcome: {
      kind: 'player_erode',
      message: 'テレビの裏で、何かが転がる音がする。……目玉が、一斉にこちらを向いた。',
      haunt: 'eyeballs',
    },
  },
  {
    id: 'ANM-76',
    name: '郵便受けから伸びる腕',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'slotArms',
    fits: at('corridor'),
    outcome: {
      kind: 'player_erode',
      message: '玄関の郵便受けが、開く音がした。……腕が、内側の鍵を探している。',
      haunt: 'slotArm',
    },
  },
  {
    id: 'ANM-77',
    name: '「脈拍」になった株価',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'pulseChart',
    fits: at('exchange'),
    outcome: {
      kind: 'player_fatal',
      message: 'テレビの線が、自分の胸の音と、同じ速さで跳ねている。……遅くなっていく。',
      ending: 'flatline',
    },
  },
  {
    id: 'ANM-78',
    name: '空に開く目',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'skyEye',
    fits: at('starDome'),
    outcome: {
      kind: 'player_fatal',
      message: '窓の外が、急に真っ暗になった。……夜空が、まばたきをした。',
      ending: 'skyEye',
    },
  },
  {
    id: 'ANM-79',
    name: '串に刺さった指',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'fingerSkewers',
    fits: at('grillBar'),
    outcome: {
      kind: 'player_erode',
      message: '食べかけの弁当が、内側から持ち上がった。……指が、こちらを指している。',
      haunt: 'bentoFingers',
    },
  },
  {
    id: 'ANM-80',
    name: '曇った窓に書かれる字',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'fogWriting',
    fits: at('livingRoom'),
    outcome: {
      kind: 'player_erode',
      message: '部屋の窓が、曇っていく。……誰もいないのに、指の跡が動いている。',
      haunt: 'foggedWindow',
    },
  },
  {
    id: 'ANM-81',
    name: '心臓を握る骨の手',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'chestFilm',
    fits: at('clinic'),
    outcome: {
      kind: 'player_fatal',
      message: 'テレビに、胸の写真が映っている。……動いている心臓は、自分のものだ。',
      ending: 'heartGrip',
    },
  },
  {
    id: 'ANM-82',
    name: '息をする訓練人形',
    difficulty: 'medium',
    target: 'video',
    prop: true,
    effect: 'breathingDummy',
    fits: at('gymnasium'),
    outcome: {
      kind: 'player_fatal',
      message: '胸が、急に動かなくなった。……誰かが、床を歩いてくる。',
      ending: 'resuscitation',
    },
  },
  {
    id: 'ANM-83',
    name: '洗濯槽で回る顔',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'drumFace',
    fits: at('washroom'),
    outcome: {
      kind: 'player_erode',
      message: 'スピーカーの中で、水の音がする。……丸い窓に、顔が映った。',
      haunt: 'speakerDrum',
    },
  },
  {
    id: 'ANM-84',
    name: '戸棚に畳まれた人',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'foldedMan',
    fits: at('kitchen'),
    outcome: {
      kind: 'player_fatal',
      message: '骨の鳴る音がする。……自分の、体からだ。',
      ending: 'cupboard',
    },
  },
  {
    id: 'ANM-85',
    name: '画面へ近づいてくる客',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'intercomFace',
    fits: at('keyShop'),
    outcome: {
      kind: 'player_erode',
      message: 'インターホンが鳴った。……画面に、うちの玄関が映っている。',
      haunt: 'intercom',
    },
  },
  {
    id: 'ANM-86',
    name: 'シーツに浮く人の形',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'sheetFigure',
    fits: at('rooftop'),
    outcome: {
      kind: 'player_erode',
      message: 'カーテンが、ひとりでに閉まっていく。……裏に、誰かがいる。',
      haunt: 'curtain',
    },
  },
  {
    id: 'ANM-87',
    name: '空中へ走るひび',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'airCrack',
    fits: at('crashedStore'),
    outcome: {
      kind: 'player_erode',
      message: '乾いた音がした。……テレビの前の空気に、ひびが入っている。',
      haunt: 'airCrack',
    },
  },
  {
    id: 'ANM-88',
    name: '針の雨',
    difficulty: 'medium',
    target: 'video',
    prop: true,
    effect: 'needleRain',
    fits: at('rainyTown'),
    outcome: {
      kind: 'player_erode',
      message: '屋根を叩く雨の音が、金属の音に変わった。……天井から、針の先が出ている。',
      haunt: 'needleCeiling',
    },
  },
  {
    id: 'ANM-89',
    name: '誰もいない窓',
    difficulty: 'medium',
    target: 'video',
    prop: true,
    leadOnly: true,
    effect: 'emptyWindow',
    fits: at('siege'),
    outcome: {
      kind: 'player_fatal',
      message: '窓には、誰もいなかった。……この家の中で、床が鳴った。',
      ending: 'darkEyes',
    },
  },
  {
    id: 'ANM-90',
    name: '熊ではない何か',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'wrongBear',
    fits: at('bearTown'),
    outcome: {
      kind: 'player_fatal',
      message: '玄関の外で、何かが匂いを嗅いでいる。……人の大きさでは、ない。',
      ending: 'bearBurst',
    },
  },
  {
    id: 'ANM-91',
    name: '下りてくる目撃地点',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'mapApproach',
    fits: at('bearTown'),
    outcome: {
      kind: 'player_erode',
      message: '壁の中で、爪を研ぐ音がする。……山からは、ずっと離れているのに。',
      haunt: 'clawWall',
    },
  },
  {
    id: 'ANM-92',
    name: '空に浮く家',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'flyingHouse',
    fits: at('islandPort'),
    outcome: {
      kind: 'world',
      omen: 'flyingTown',
      message: '窓の外を、明かりの点いた家が横切った。……中の人が、こちらを見ていた。',
      region: '潮見島',
      bulletin: '潮見島の住宅 すべて所在不明 市の上空で目撃相次ぐ',
      report: '街の家が、明かりを点けたまま空を流れている。まだ、誰も降りてこない。',
    },
  },
  {
    id: 'ANM-93',
    name: '食い荒らされた家',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'bittenHouse',
    fits: at('islandPort'),
    outcome: {
      kind: 'world',
      omen: 'gnawed',
      message: '遠くで、建物の砕ける音がした。……噛んで、飲み込む音が続いた。',
      region: '南の離島',
      bulletin: '建物が噛み砕かれる被害 離島から市内へ 住民は屋内に',
      report: '街の建物が、少しずつ食べられている。噛む音は、まだ続いている。',
    },
  },
  {
    id: 'ANM-94',
    name: '曲がる進路',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'bentCourse',
    fits: at('islandPort'),
    outcome: {
      kind: 'player_erode',
      message: '窓が鳴り、部屋が軋み始めた。……中心が、ここへ来る。',
      haunt: 'stormRoom',
    },
  },
  {
    id: 'ANM-95',
    name: '空の円盤',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'distantUfo',
    fits: anyOf('waterside', 'snowPass', 'cabbageField', 'yearMarket'),
    outcome: {
      kind: 'player_fatal',
      message: '天井が、低く唸っている。……継ぎ目から、白い光が漏れてきた。',
      ending: 'abduction',
    },
  },
  {
    id: 'ANM-96',
    name: '森の神',
    difficulty: 'easy',
    target: 'video',
    prop: true,
    onCut: 0,
    effect: 'clingingGod',
    fits: at('forestSearch'),
    outcome: {
      kind: 'player_fatal',
      message: 'すぐ後ろで、鈴が鳴った。……この部屋に、鈴はない。',
      ending: 'spiritedAway',
    },
  },
  {
    id: 'ANM-97',
    name: '増えるカピバラ',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'capybaraCrowd',
    fits: at('capybaraYard'),
    outcome: {
      kind: 'player_fatal',
      message: 'テレビの脇に、カピバラが1頭、座っている。……さっきまで、いなかった。',
      ending: 'capybaraFlood',
    },
  },
  {
    id: 'ANM-98',
    name: '水の中の水族館',
    difficulty: 'hard',
    target: 'video',
    effect: 'floodedHall',
    fits: at('aquarium'),
    outcome: {
      kind: 'player_fatal',
      message: '足元が、冷たい。……床に、水が張っている。',
      ending: 'drowned',
    },
  },
  {
    id: 'ANM-99',
    name: '同じ宛名の年賀状',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'sameAddress',
    fits: at('postOffice'),
    outcome: {
      kind: 'player_erode',
      message: '郵便受けに、はがきが差し込まれた。……西町3丁目8、灯荘204号室。この部屋だ。',
      haunt: 'postcards',
    },
  },
  {
    id: 'ANM-100',
    name: '気球に透ける人影',
    difficulty: 'hard',
    target: 'video',
    prop: true,
    effect: 'balloonShadows',
    fits: at('balloonField'),
    outcome: {
      kind: 'player_erode',
      message: '電気スタンドが、一度だけ瞬いた。……壁に、誰かの影が映っている。',
      haunt: 'wallShadows',
    },
  },
]

/** 三日目の最後の緊急ニュースを、最後まで観てしまった結果。 */
export const FINALE_OUTCOME: FatalOutcome = {
  kind: 'player_fatal',
  message: '窓の外で、サイレンが鳴り始めた。……光が、落ちてくる。',
  ending: 'airRaid',
}
