import type { CameraIndex } from './kit.ts'

/** 中継と取材映像の現場の種類。作り方は fieldScenes.ts、取材映像は reportScenes.ts にある。 */
export type SceneId =
  | 'cityNight'
  | 'shoppingStreet'
  | 'residential'
  | 'park'
  | 'office'
  | 'highway'
  | 'river'
  | 'station'
  | 'cabbageField'
  | 'library'
  | 'highland'
  | 'backyard'

/**
 * 同じ現場を別の構図・別の題材で撮る指定。
 * sky: cityNight の屋上から夜空と望遠鏡を見上げる / drill: park で行う防災訓練
 * zoo: park の一角の、動物園の獣舎 / memorial: park の慰霊碑と献花台 / apartment: residential の突き当たりの集合住宅
 */
export type ShotId = 'sky' | 'drill' | 'zoo' | 'memorial' | 'apartment'

/**
 * 中継の合間に挟む、題材だけを見せる映像（insertScenes.ts）。中継現場は映らない。
 * wardOffice・cityHall・broadcaster は建物の外観、ほかは品物や室内の寄り
 */
export type InsertId =
  | 'goods'
  | 'sale'
  | 'wardOffice'
  | 'cityHall'
  | 'broadcaster'
  | 'bookshelf'
  | 'heater'
  | 'lock'
  | 'tap'
  | 'thermometer'
  | 'market'
  | 'officeRoom'
  | 'controlRoom'
  | 'emergencyButton'
  | 'starChart'
  | 'ducks'
  | 'supplies'
  | 'feed'
  | 'signal'
  | 'bulbs'
  | 'pub'
  | 'busStop'
  | 'lottery'
  | 'roadGear'
  | 'observatory'
  | 'ledTubes'
  | 'waterMeter'
  | 'patrolGear'
  | 'cartons'
  | 'winterWear'
  | 'instrumentShelter'
  | 'departureBoard'
  | 'securityCamera'
  | 'waterMonitor'
  | 'yakitori'
  | 'closedShop'
  | 'tradingDesk'
  | 'studyRoom'
  | 'returnPost'
  | 'fuelPump'
  | 'kettle'
  | 'ladder'
  | 'lumber'
  | 'windowLock'
  | 'firstAid'
  | 'noticeBoard'
  | 'antenna'
  | 'money'
  | 'appliances'
  | 'washer'
  | 'zooGate'
  | 'roadBoard'
  | 'flowers'
  | 'salmon'
  | 'snowfall'
  | 'concert'
  | 'certificate'
  | 'popupShop'
  | 'bakery'
  | 'vegetables'
  | 'ramen'

/** 映像枠の左上に出す表示。live は中継、file は収録・資料映像、report はその題材のために取材した映像。 */
export interface VideoCaption {
  kind: 'live' | 'file' | 'report'
  place: string
}

/** 予想表の1列。 */
export interface Forecast {
  area: string
  /** 天気と、最高 / 最低気温 */
  weather: string
  temperature: string
  /** 降水確率 */
  rain: string
}

/** 映像の左に重ねて出す写真の札。写真は petPhoto.ts の1種だけ */
export interface NewsPhoto {
  title: string
  /** 写真の下に添える特徴 */
  notes: string
}

/** 取材を受けた人。camera に映っている間、名前の札を出す */
export interface NewsSpeaker {
  camera: CameraIndex
  role: string
  name: string
}

/** 原稿のあるパート（ニュースと解説）に共通する内容。書くのは正しい内容だけで、異変は anomalies.ts の patch と effect で重ねる。 */
export interface ScriptContent {
  id: string
  headline: string
  /** 原稿。1文ずつ順に流れ、流れた文は戻らない。1行（全角39字）に収め、長さで異変と見分けられないようにする */
  body: readonly string[]
  /** 流れている文の末尾から置き換わっていく文面（corruptedBody 用）。 */
  corruptedTail?: string
  /** 原稿を読み終えた後に出す、各地の予想表。 */
  forecast?: readonly Forecast[]
}

/** ニュースの本体。 */
export interface NewsContent extends ScriptContent {
  scene: SceneId
  shot?: ShotId
  caption: VideoCaption
  /** 小物の異変が起きる構図には付けない（写真に隠れる） */
  photo?: NewsPhoto
  /**
   * 現場とは別の映像。1つ目は、ほかのニュースでは使わない専用の絵で、放送の頭に見せる。2つ目は途中で挟み、使い回してよい。
   * 原稿の内容と食い違わないものを選び、異変と紛らわしくしない。
   * 普通のニュース（原稿は6文）は2種、短いニュース（3文）と、cuts を書いたニュースは1種
   */
  inserts: readonly [InsertId, InsertId] | readonly [InsertId]
  /**
   * 題材のためだけに作った現場で、原稿の1文ごとに映す映像（現場のカメラの番号か、差し込み映像）。文の内容に合わせる。
   * 省くと、使い回しの現場を cutAt の並びで映す
   */
  cuts?: readonly (CameraIndex | 'insert')[]
  speaker?: NewsSpeaker
}

/** 原稿を送る回数。予想表も1回に数える。 */
export const pageCount = ({ body, forecast }: ScriptContent): number => body.length + (forecast ? 1 : 0)

/** どのニュースも、異変なしで流れることも、異変が重なることもある。異変の起きないニュースは LIGHT_NEWS に書く。 */
export const NEWS: readonly NewsContent[] = [
  {
    id: 'NRM-01',
    headline: '明日は広く晴れ 朝の冷え込みに注意',
    body: [
      '明日は高気圧に覆われ、日中も平年並みの気温となる見込みです。',
      '市内の最高気温は11度、朝の最低気温は2度の予想です。',
      '北部では氷点下1度まで下がり、霜の降りる所もあるでしょう。',
      '朝の通勤や通学の時間帯は、手袋やマフラーがあると安心です。',
      '雨の心配はほとんどなく、洗濯物は外に干せそうです。',
    ],
    forecast: [
      { area: '市内', weather: '晴れ', temperature: '11℃ / 2℃', rain: '0%' },
      { area: '北部', weather: '晴れ', temperature: '9℃ / -1℃', rain: '10%' },
      { area: '沿岸', weather: '晴れ時々曇り', temperature: '12℃ / 4℃', rain: '10%' },
      { area: '隣県', weather: '晴れ', temperature: '10℃ / 1℃', rain: '0%' },
    ],
    scene: 'cityNight',
    caption: { kind: 'live', place: '市役所屋上' },
    inserts: ['thermometer', 'winterWear'],
  },
  {
    id: 'NRM-02',
    headline: '駅前商店街 歳末大売り出し始まる',
    body: [
      '今年も恒例の歳末セールが始まり、夕方まで多くの買い物客で賑わいました。',
      '店先には、正月飾りや鏡餅、数の子などが並んでいます。',
      '商店街によりますと、参加しているのはおよそ60の店舗です。',
      '買い物をした人には、福引きの抽選券が配られます。',
      '福引きの1等は、温泉旅館のペア宿泊券だということです。',
      '売り出しは今月30日まで、毎日午前10時から行われます。',
    ],
    scene: 'shoppingStreet',
    caption: { kind: 'live', place: '駅前商店街' },
    inserts: ['goods', 'lottery'],
  },
  {
    id: 'NRM-03',
    headline: '深夜の高速道路 一部区間で集中工事',
    body: [
      '環状高速の一部区間で、午前0時から5時まで夜間通行止めが実施されます。',
      '傷んだ舗装をはがし、新しいアスファルトに敷き直す工事です。',
      '工事は交通量の少ない時間帯を選んで、集中的に行われます。',
      '通行止めの間は、並行する国道へ迂回するよう案内されています。',
      '国道では、ふだんより10分ほど多く時間がかかる見込みです。',
      '道路会社は、時間に余裕を持った運転を呼びかけています。',
    ],
    scene: 'highway',
    caption: { kind: 'live', place: '環状高速 工事区間' },
    inserts: ['controlRoom', 'roadGear'],
  },
  {
    id: 'NRM-04',
    headline: '市立天文台 今冬の観望会を発表',
    body: [
      '市立天文台は、来月中旬に市民向けの天体観望会を開くと発表しました。',
      '当日は、口径50センチの望遠鏡で冬の星座や星雲を観察します。',
      '職員による解説もあり、初めての人でも楽しめる内容です。',
      '定員は40人で、事前の申し込みが必要です。参加費はかかりません。',
      '小学生以下の子どもは、保護者と一緒に参加してください。',
      '曇りや雨の場合は、館内のプラネタリウムに変更されます。',
    ],
    scene: 'cityNight',
    shot: 'sky',
    caption: { kind: 'live', place: '市立天文台 屋上' },
    inserts: ['starChart', 'observatory'],
  },
  {
    id: 'NRM-05',
    headline: '都心オフィス街 省エネ照明の導入進む',
    body: [
      '都心のオフィス街で、省エネ型の新しいLED照明への切り替えが進んでいます。',
      '業界団体の調査では、導入を終えたビルは全体の7割を超えました。',
      '従来の蛍光灯に比べ、照明の電力消費はおよそ半分になります。',
      '人のいない場所の明かりを、自動で落とす仕組みも広がっています。',
      '一方で、古い建物では配線の工事費が課題となっています。',
      '団体は、補助制度の活用を呼びかけていくとしています。',
    ],
    scene: 'office',
    caption: { kind: 'live', place: '都心 オフィス街' },
    inserts: ['ledTubes', 'officeRoom'],
  },
  {
    id: 'NRM-06',
    headline: '水道管の凍結 けさ市内で相次ぐ',
    body: [
      '気温が氷点下になる夜は、水道管の凍結に注意が必要です。',
      '特に、屋外でむき出しになっている水道管は凍りやすくなります。',
      'けさは市内でも、蛇口から出た水がそのまま氷になっていました。',
      '担当者は「まず保温材や、厚手の布を巻いてください」と話します。',
      '凍ってしまった場合は、ぬるま湯をゆっくりかけて溶かします。',
      '担当者は「熱湯は管が破裂します。絶対にかけないで」と呼びかけます。',
    ],
    scene: 'backyard',
    caption: { kind: 'report', place: '市内北区 住宅の裏庭' },
    inserts: ['tap'],
    // 屋外の水道管 → 裏庭 → 凍った蛇口 → 担当者の話 → 蛇口 → 担当者の話
    cuts: ['insert', 0, 1, 2, 1, 2],
    speaker: { camera: 2, role: '市水道局', name: '西尾 大輔さん' },
  },
  {
    id: 'NWS-01',
    headline: '住宅街で防犯パトロール 住民が参加',
    body: [
      '年末の空き巣被害を防ごうと、住民らが夜の住宅街を見回りました。',
      '参加したのは、町内会の会員や警察官などおよそ20人です。',
      '2つの班に分かれ、懐中電灯を手に1時間ほど歩きました。',
      '門灯の消えている家には、点灯を呼びかけるチラシを配りました。',
      '参加者は「顔見知りが増えるのも、見回りの良さです」と話しています。',
      '見回りは今月末まで、週に2回続けられるということです。',
    ],
    scene: 'residential',
    caption: { kind: 'live', place: '北区 住宅街 防犯カメラ' },
    inserts: ['patrolGear', 'lock'],
  },
  {
    id: 'NWS-02',
    headline: '南区の倉庫でボヤ けが人なし',
    body: [
      '今夜、南区の倉庫で、段ボールなどが焦げる小火がありました。',
      '火は従業員が消火器で消し止め、けが人はいません。',
      '消防によりますと、焦げたのは床と段ボール箱およそ10個です。',
      '周辺の住宅への影響はなく、避難した人もいませんでした。',
      '倉庫では、暖房器具の近くに荷物が置かれていたということです。',
      '消防は、燃えやすい物を暖房器具から離すよう呼びかけています。',
    ],
    scene: 'cityNight',
    caption: { kind: 'live', place: '南区 倉庫街付近' },
    inserts: ['cartons', 'heater'],
  },
  {
    id: 'NWS-03',
    headline: '今夜は流星群が見頃 各地で観察',
    body: [
      '流星群の活動が、今夜から明日の未明にかけて最も活発になります。',
      '空の暗い場所では、1時間に30個ほどの流れ星が見られそうです。',
      '特定の方角ではなく、空全体を広く眺めるのがこつです。',
      '目が暗さに慣れるまで、15分ほど待つと見つけやすくなります。',
      '望遠鏡や双眼鏡は必要なく、肉眼で楽しむことができます。',
      '夜は冷え込みます。暖かい服装で、夜空を見上げてみてください。',
    ],
    scene: 'cityNight',
    shot: 'sky',
    caption: { kind: 'live', place: '市立天文台 屋上' },
    inserts: ['starChart', 'winterWear'],
  },
  {
    id: 'NWS-04',
    headline: '終電後の駅ホーム 安全点検進む',
    body: [
      '年末年始の混雑に備え、鉄道各社が駅のホームで設備の点検を進めています。',
      '点検の対象は、非常停止ボタンや案内表示、点字ブロックなどです。',
      '作業は、利用者のいない終電後の時間帯に行われます。',
      '中央駅では、作業員がホームの端から順に確認していきました。',
      'これまでのところ、設備に異常は見つかっていません。',
      '点検は、今月中にすべての駅で終わる予定です。',
    ],
    scene: 'station',
    caption: { kind: 'live', place: '中央駅 3番線ホーム' },
    inserts: ['emergencyButton', 'departureBoard'],
  },
  {
    id: 'NWS-05',
    headline: '不審者の目撃相次ぐ 戸締まり呼びかけ',
    body: [
      '市内の住宅街で不審な人物の目撃が相次ぎ、警察が見回りを強めています。',
      '目撃の通報は、今週に入ってから合わせて5件です。',
      'いずれも夜遅い時間帯で、被害は確認されていません。',
      '警察は、防犯カメラの映像を調べるなどして確認を進めています。',
      '短い時間の外出でも、玄関や窓に鍵を掛けてください。',
      '不審な人を見かけたときは、近づかずに110番通報をお願いします。',
    ],
    scene: 'residential',
    caption: { kind: 'live', place: '市内 目撃現場付近' },
    inserts: ['securityCamera', 'lock'],
  },
  {
    id: 'NWS-06',
    headline: '北川の水位計を点検 異常なし',
    body: [
      '大雨の時期に備え、北川で水位計の点検が行われました。',
      '市の職員が、橋の下に取り付けた計測器の動きを確かめました。',
      '現在の水位は平常で、川の流れは穏やかです。',
      '水位の情報は、市のホームページで10分ごとに更新されています。',
      '市は来月、上流にも新しい水位計を1台設置する予定です。',
      '担当者は「早めの避難に役立ててほしい」と話しています。',
    ],
    scene: 'river',
    caption: { kind: 'live', place: '北川 新北川橋' },
    inserts: ['cityHall', 'waterMonitor'],
  },
  {
    id: 'NWS-07',
    headline: '年末の繁華街 人出は昨年並み',
    body: [
      '繁華街の深夜の人出は、昨年とほぼ同じ水準となっています。',
      '通りには、忘年会帰りの会社員や学生のグループが行き交っています。',
      '飲食店の組合によりますと、予約の数も昨年並みだということです。',
      '少人数で早めに切り上げる客が多いのが、今年の特徴です。',
      'タクシー会社は、週末に向けて車の数を増やす予定です。',
      '警察は、飲酒運転を絶対にしないよう呼びかけています。',
    ],
    scene: 'shoppingStreet',
    caption: { kind: 'live', place: '繁華街 ライブカメラ' },
    inserts: ['pub', 'yakitori'],
  },
  {
    id: 'NWS-08',
    headline: '深夜の駅前通り 人通りまばら',
    body: [
      '西都市の駅前通りです。まもなく日付が変わります。',
      '人の姿はほとんどなく、落ち着いた夜となっています。',
      'この時間は多くの店が閉まり、開いているのは一部の飲食店だけです。',
      '駅前のバス乗り場も、今夜の運行をすべて終えました。',
      '市によりますと、年末の人出は大みそかの夜に最も多くなります。',
      '大みそかには、通りの一部が歩行者専用になる予定です。',
    ],
    scene: 'shoppingStreet',
    caption: { kind: 'live', place: '西都市 駅前通り' },
    inserts: ['closedShop', 'busStop'],
  },
  {
    id: 'NWS-09',
    headline: '東京市場 小幅な値動きで取引終了',
    body: [
      'きょうの東京市場は、小幅な値動きのまま取引を終えました。',
      '年末を控えて様子見の姿勢が広がり、株価は前日とほぼ同じ水準です。',
      '取引の量も少なく、1日を通して落ち着いた展開でした。',
      '業種別では、食品や鉄道の株がわずかに値上がりしました。',
      '為替も大きな動きはなく、狭い範囲での取引が続いています。',
      '市場関係者は「年内はこの傾向が続きそうだ」と話しています。',
    ],
    scene: 'office',
    caption: { kind: 'live', place: '都心 オフィス街' },
    inserts: ['tradingDesk', 'market'],
  },
  {
    id: 'NWS-10',
    headline: '市の図書館 夜間開館を来月から試行',
    body: [
      '市は来月から、市立図書館の夜間開館を試験的に始めます。',
      '週に2日、閉館時刻を午後7時から午後9時まで2時間延ばします。',
      '仕事や学校の帰りに、本を探しに立ち寄る人を増やすのがねらいです。',
      '司書は「夜は静かで、ゆっくり本を選ぶのに向いています」と話します。',
      '夜間も貸し出しができ、書庫にある古い本も取り寄せられます。',
      '司書は「仕事の後に、ひと息つける場所にしたい」と話しています。',
    ],
    scene: 'library',
    caption: { kind: 'report', place: '市立図書館' },
    inserts: ['studyRoom'],
    // 自習室 → 閲覧席 → 書架 → 司書の話 → 書架 → 司書の話
    cuts: ['insert', 0, 1, 2, 1, 2],
    speaker: { camera: 2, role: '司書', name: '森本 健さん（38）' },
  },
  {
    id: 'NWS-11',
    headline: '灯油価格 3週ぶりに小幅な値下がり',
    body: [
      '灯油の店頭価格は、先週に比べてわずかに下がりました。',
      '値下がりは3週ぶりで、18リットル当たり10円ほど安くなっています。',
      '原油の価格が落ち着いていることが、主な理由です。',
      '来週の価格は、ほぼ横ばいになると見込まれています。',
      '灯油は、専用の容器に入れて火の気のない場所で保管してください。',
      '昨年の冬に残った古い灯油は、故障の原因になるため使えません。',
    ],
    scene: 'office',
    caption: { kind: 'live', place: '都心 オフィス街' },
    inserts: ['fuelPump', 'heater'],
  },
  {
    id: 'NWS-12',
    headline: '夜間の道路補修 今週末で終了へ',
    body: [
      '環状高速で続いていた路面の補修は、今週末で終わる見込みです。',
      '作業は先月から、夜間の時間帯に限って行われてきました。',
      'これまでに、予定していた区間の9割で補修が終わっています。',
      '大きなトラブルはなく、作業は予定どおり順調に進みました。',
      '残る区間では、舗装の仕上げと白線の引き直しを行います。',
      '週明けからは、すべての車線が通常どおり通れるようになります。',
    ],
    scene: 'highway',
    caption: { kind: 'live', place: '環状高速 工事区間' },
    inserts: ['controlRoom', 'roadGear'],
  },
  {
    id: 'NWS-13',
    headline: '全国的に乾燥注意報 火の元に注意',
    body: [
      '雨の少ない日が続き、各地に乾燥注意報が出ています。',
      '空気が乾くと、小さな火でも燃え広がりやすくなります。',
      '寝る前には、ストーブやコンロの火が消えているか確かめましょう。',
      'たばこの吸い殻は、水に浸してから捨てるようにしてください。',
      'コンセントの周りにたまったほこりも、火災の原因になります。',
      '室内では、加湿器や濡れたタオルで湿度を保つのも効果的です。',
    ],
    scene: 'cityNight',
    caption: { kind: 'live', place: '市役所屋上' },
    inserts: ['heater', 'kettle'],
  },
  {
    id: 'NWS-14',
    headline: '商店街の街路灯点検 住民らが参加',
    body: [
      '中央区の商店街で、街路灯の一斉点検が行われました。',
      '地域の住民と商店主ら15人が、夜の通りを歩いて回りました。',
      '明かりを一つずつ見上げ、切れている物がないかを確かめます。',
      '点検の結果、80基のうち2基で電球の交換が必要と分かりました。',
      '電球は、今週中に新しい物へ取り替えられる予定です。',
      '商店街は「安心して歩ける通りにしたい」と話しています。',
    ],
    scene: 'shoppingStreet',
    caption: { kind: 'live', place: '中央区 商店街' },
    inserts: ['ladder', 'bulbs'],
  },
  {
    id: 'NWS-15',
    headline: '東区の公園でベンチ破損 区が修理へ',
    body: [
      '東区の公園で、ベンチ1脚が壊れているのが見つかりました。',
      '壊れていたのは座面の板で、散歩をしていた人が気づきました。',
      '区によりますと、設置から20年がたち、木が傷んでいたということです。',
      'けがをした人はなく、ほかの遊具などに異常はありません。',
      '区は、壊れたベンチを使わないよう張り紙で知らせています。',
      '修理は、来週中に終わる予定だということです。',
    ],
    scene: 'park',
    caption: { kind: 'live', place: '東区 中央公園' },
    inserts: ['wardOffice', 'lumber'],
  },
  {
    id: 'NWS-16',
    headline: '玄関の無施錠に注意 空き巣被害の4割',
    body: [
      '空き巣被害の約4割は、鍵の掛かっていない玄関や窓からの侵入でした。',
      '警察が、今年市内で起きた被害を調べてまとめたものです。',
      'ごみ出しなど、数分の外出の間に狙われた例もありました。',
      '被害の多い時間帯は、住人が仕事などで留守にする昼間です。',
      '補助の鍵を付けると、侵入に時間がかかり防犯に役立ちます。',
      '警察は、出かける前にもう一度鍵を確かめるよう呼びかけています。',
    ],
    scene: 'residential',
    caption: { kind: 'live', place: '市内 住宅街' },
    inserts: ['lock', 'windowLock'],
  },
  {
    id: 'NWS-17',
    headline: '西区で防災訓練 住民らが避難手順を確認',
    body: [
      '西区で市の防災訓練が行われ、およそ200人の住民が参加しました。',
      '訓練は、大きな地震が起きたという想定で行われました。',
      '参加者は、近所で声を掛け合いながら公園まで避難しました。',
      '会場では、消火器の使い方や応急手当ての方法も学びました。',
      '備蓄の水や食料は、最低でも3日分が必要とされています。',
      '市は、来年度も各区で同じ訓練を行うことにしています。',
    ],
    scene: 'park',
    shot: 'drill',
    caption: { kind: 'file', place: '西区 防災訓練' },
    inserts: ['supplies', 'firstAid'],
  },
  {
    id: 'NWS-18',
    headline: '住民の48%が「隣人と話す機会がない」と回答',
    body: [
      '市が行った近所づきあいの調査で、結果がまとまりました。',
      '「隣人と話す機会がない」と答えた人は、全体の48%でした。',
      '調査は今年の秋、市内の1000世帯を対象に行われたものです。',
      '理由としては「生活の時間帯が違う」が最も多くなっています。',
      '一方「あいさつはする」と答えた人は、7割を超えました。',
      '市は、住民が気軽に集まれる催しを増やしたいとしています。',
    ],
    scene: 'residential',
    caption: { kind: 'file', place: '東川市 住宅街' },
    inserts: ['cityHall', 'noticeBoard'],
  },
  {
    id: 'NWS-19',
    headline: '今夜の放送は24時まで 明朝は5時から',
    body: [
      '今夜の放送は、予定どおり24時で終了します。',
      'このあとは、最新のニュースと天気を順にお伝えします。',
      '放送の終了後は、設備の点検のため電波を止めます。',
      '明日の朝の放送は、いつもどおり5時に始まります。',
      '朝の番組では、交通情報と各地の天気を詳しくお伝えします。',
      '番組へのご意見は、ホームページでも受け付けています。',
    ],
    scene: 'cityNight',
    caption: { kind: 'live', place: '市役所屋上' },
    inserts: ['broadcaster', 'antenna'],
  },
  {
    id: 'NWS-20',
    headline: '冬の賞与 前年並みの見通し',
    body: [
      '今年の冬の賞与は、前年とほぼ同じ水準となる見通しです。',
      '民間の調査会社が、国内の企業およそ500社の回答をまとめました。',
      '前年より「増やす」と答えた企業は、全体の2割でした。',
      '最も多かったのは「前年と変わらない」で、6割を占めています。',
      '使い道としては、貯蓄や旅行を挙げる人が目立ちました。',
      '調査会社は「慎重な企業が多い」と分析しています。',
    ],
    scene: 'office',
    caption: { kind: 'live', place: '都心 オフィス街' },
    inserts: ['officeRoom', 'money'],
  },
  {
    id: 'NWS-21',
    headline: 'あすの天気 各地とも冬晴れ続く',
    body: [
      'あすは冬型の気圧配置が緩み、各地で穏やかに晴れるでしょう。',
      '沿岸では時々雲が広がりますが、雨の降る所は少ない見込みです。',
      '風は弱く、日なたでは寒さが和らいで感じられそうです。',
      '朝は冷え込みます。車の窓の凍結に気をつけてください。',
      '続いて、各地の予想気温と降水確率をお伝えします。',
    ],
    forecast: [
      { area: '市内', weather: '晴れ', temperature: '11℃ / 2℃', rain: '0%' },
      { area: '北部', weather: '晴れ', temperature: '9℃ / -1℃', rain: '10%' },
      { area: '沿岸', weather: '晴れ時々曇り', temperature: '12℃ / 4℃', rain: '10%' },
      { area: '隣県', weather: '晴れ', temperature: '10℃ / 1℃', rain: '0%' },
    ],
    scene: 'cityNight',
    caption: { kind: 'live', place: '市役所屋上' },
    inserts: ['instrumentShelter', 'thermometer'],
  },
  {
    id: 'NWS-22',
    headline: '防犯コラム 帰宅後の施錠を習慣に',
    body: [
      '帰宅したら、まず施錠の確認を。きょうの防犯コラムです。',
      '荷物を置く前に鍵を閉めると、閉め忘れを防ぐことができます。',
      '玄関だけでなく、窓やベランダの鍵も忘れずに確かめましょう。',
      '高い階の部屋でも、ベランダから入られた例があります。',
      '郵便物をためないことも、留守を知られないための工夫です。',
      '寝る前にもう一度、家じゅうの鍵を見て回ると安心です。',
    ],
    scene: 'residential',
    caption: { kind: 'live', place: '市内 住宅街' },
    inserts: ['lock', 'windowLock'],
  },
  {
    id: 'NWS-23',
    headline: '駅前ビルの年末セール きょうから',
    body: [
      '新町の駅前ビルで、きょうから年末セールが始まりました。',
      '初日は開店前から、大勢の買い物客が列を作りました。',
      '衣料品や家電など、およそ80の売り場が参加しています。',
      '目玉は、数量限定の福袋と冬物のコートだということです。',
      '買い物客は「毎年楽しみにしています」と話していました。',
      'セールは今月31日まで、午前10時から午後8時まで開かれます。',
    ],
    scene: 'shoppingStreet',
    caption: { kind: 'live', place: '新町 駅前通り' },
    inserts: ['sale', 'appliances'],
  },
  {
    id: 'NWS-24',
    headline: '季節の便り 北川の水辺から',
    body: [
      '冬の北川に、今年も渡り鳥が飛来しています。',
      '市の調査では、これまでにおよそ300羽が確認されました。',
      '多いのはカモの仲間で、水草などを食べて冬を越します。',
      '水辺の冷え込みは厳しく、見に行く際は防寒が必要です。',
      '鳥を驚かせないよう、離れた場所から静かに観察してください。',
      '見頃は来月まで続き、春には北の地方へ帰っていきます。',
    ],
    scene: 'river',
    caption: { kind: 'live', place: '北川 新北川橋' },
    inserts: ['ducks', 'winterWear'],
  },
  {
    id: 'NWS-25',
    headline: '集合住宅の騒音 調査結果まとまる',
    body: [
      '集合住宅の騒音について、市が相談の内容をまとめました。',
      '最も多かったのは、夜間の足音に関する相談でした。',
      '次いで、洗濯機や掃除機の音、話し声の順となっています。',
      '床に厚手の敷物を敷くと、足音は伝わりにくくなります。',
      '管理組合は、夜10時以降の生活音への配慮を呼びかけています。',
      '市は、当事者同士で話す前に窓口へ相談するよう勧めています。',
    ],
    scene: 'residential',
    shot: 'apartment',
    caption: { kind: 'file', place: '市内 集合住宅' },
    inserts: ['cityHall', 'washer'],
  },
  {
    id: 'NWS-26',
    headline: '市立図書館 年末年始の休館日を発表',
    body: [
      '市立図書館は、今月29日から来月3日まで休館します。',
      '新年は4日の午前9時から、通常どおり開館する予定です。',
      '休館中も、本の返却ポストはいつでも利用できます。',
      'CDやDVDは、破損を防ぐため開館日に窓口へ返してください。',
      '休館前は、1人が借りられる冊数を10冊から15冊に増やします。',
      'インターネットでの本の予約は、休館中も受け付けます。',
    ],
    scene: 'cityNight',
    caption: { kind: 'live', place: '市役所屋上' },
    inserts: ['bookshelf', 'returnPost'],
  },
  {
    id: 'NWS-27',
    headline: '中央駅 ホーム照明の交換が完了',
    body: [
      '中央駅で進められていた、ホームの照明の交換が終わりました。',
      '新しい照明は、合わせて120台の省エネ型LEDです。',
      '消費電力は、これまでの半分ほどに減るということです。',
      '足元が明るくなり、段差や隙間も見やすくなりました。',
      '交換の作業は、利用者の少ない夜間に進められました。',
      '鉄道会社は、ほかの駅でも順次交換する計画です。',
    ],
    scene: 'station',
    caption: { kind: 'live', place: '中央駅 3番線ホーム' },
    inserts: ['emergencyButton', 'ledTubes'],
  },
  {
    id: 'NWS-28',
    headline: '市立動物園 カピバラの赤ちゃん誕生',
    body: [
      '市立動物園で、カピバラの赤ちゃんが2頭生まれました。',
      '体重はどちらも1.5キロほどで、元気に育っています。',
      '母親のそばを離れず、寄り添って過ごしているということです。',
      '生まれて数日で、もう柔らかい草を食べ始めました。',
      '動物園は来月、2頭の名前を来園者から募集します。',
      '飼育員は「温かく見守ってください」と話しています。',
    ],
    scene: 'park',
    shot: 'zoo',
    caption: { kind: 'file', place: '市立動物園 夜間公開' },
    inserts: ['feed', 'zooGate'],
  },
  {
    id: 'NWS-29',
    headline: '深夜の道路情報 各方面とも順調',
    body: [
      '主要道路の情報です。現在、目立った渋滞はありません。',
      '市内の中心部も、各方面とも順調に流れています。',
      '環状高速の工事区間では、速度を落として走行してください。',
      '橋の上や日陰では、路面が凍結するおそれがあります。',
      '長い時間運転するときは、2時間ごとに休憩を取りましょう。',
      '帰省の車による混雑は、今月30日ごろがピークとなる見込みです。',
    ],
    scene: 'highway',
    caption: { kind: 'live', place: '環状高速 工事区間' },
    inserts: ['controlRoom', 'roadBoard'],
  },
  {
    id: 'NWS-30',
    headline: '霧ヶ浜線事故から10年 現場で追悼式',
    body: [
      '霧ヶ浜線の事故から10年となり、現場の近くで追悼式が行われました。',
      '遺族や関係者が献花台に花を手向け、静かに黙とうをささげました。',
      '遺族の代表は「忘れた日は一日もありません」と述べました。',
      '鉄道会社の社長も出席し、改めて安全への誓いを述べました。',
      '事故のあと、現場の周辺には新しい信号の設備が整えられました。',
      '慰霊碑の前には、夜になっても花を供える人の姿がありました。',
    ],
    scene: 'park',
    shot: 'memorial',
    caption: { kind: 'file', place: '霧ヶ浜 慰霊碑前' },
    inserts: ['flowers', 'signal'],
  },
  {
    id: 'NRM-21',
    headline: '勝手に開く戸棚 原因は水道工事の振動',
    body: [
      '東区の住宅街で、戸棚が勝手に開くという相談が相次いでいます。',
      '「ポルターガイストではないか」と、不安がる声もありました。',
      '市が調べたところ、原因は近くの水道工事の振動と分かりました。',
      '工事は今月で終わり、その後は揺れも収まる見込みです。',
      '市は、扉の留め具を無料で配り、心配な家には職員が伺います。',
      '相談した住民は「原因が分かって安心しました」と話しています。',
    ],
    scene: 'residential',
    caption: { kind: 'live', place: '東区 住宅街' },
    inserts: ['cityHall', 'noticeBoard'],
  },
  {
    id: 'NRM-22',
    headline: '冬のせき風邪 市内で患者増える',
    body: [
      '発熱やせきの続く風邪が、市内で流行の兆しを見せています。',
      '人口41万人の市で、先週受診した人はおよそ1200人でした。',
      '前の週と比べて2割増えましたが、例年の冬と同じ程度です。',
      'ほとんどの人は軽い症状で、1週間ほどで治っています。',
      '市は、手洗いと部屋の換気をこまめに行うよう呼びかけています。',
      'せきが2週間以上続くときは、早めに医療機関を受診してください。',
    ],
    scene: 'cityNight',
    caption: { kind: 'live', place: '市役所屋上' },
    inserts: ['firstAid', 'cityHall'],
  },
  {
    id: 'NRM-23',
    headline: '迷い猫「ミケ」 飼い主が情報求める',
    body: [
      '市内の集合住宅で、飼い猫の「ミケ」がいなくなりました。',
      '3歳のメスの三毛猫で、赤い首輪に鈴を付けています。',
      'おとといの夜、開いていた窓から外へ出たとみられます。',
      '人によく慣れていて、名前を呼ぶと鳴いて返事をするそうです。',
      '似た猫を見かけたら、追いかけずに市の窓口へ連絡してください。',
      '飼い主は「家族みんなで帰りを待っています」と話しています。',
    ],
    scene: 'residential',
    shot: 'apartment',
    caption: { kind: 'file', place: '市内 集合住宅' },
    photo: { title: 'さがしています', notes: 'ミケ　メス 3歳　赤い首輪に鈴' },
    inserts: ['windowLock', 'cityHall'],
  },
  {
    id: 'NRM-24',
    headline: '白菜が豊作 1玉150円の店も',
    body: [
      '今年は白菜が豊作で、例年より2割ほど安くなっています。',
      '市の北にある畑では、収穫が最盛期を迎えています。',
      '秋に晴れの日が続き、葉が隙間なく詰まって、よく育ちました。',
      '農家の男性は「ひとつ4キロはある。持つと腕にきます」と笑います。',
      '夜に冷え込むほど、葉は凍るまいと糖をため、甘くなるそうです。',
      '農家の男性は「芯まで甘い。鍋で食べてほしい」と話しています。',
    ],
    scene: 'cabbageField',
    caption: { kind: 'report', place: '市内北区の白菜畑' },
    inserts: ['vegetables'],
    // 店先の白菜 → 畑 → 葉の詰まった株 → 農家の話 → 株 → 農家の話
    cuts: ['insert', 0, 1, 2, 1, 2],
    speaker: { camera: 2, role: '白菜農家', name: '大沢 茂さん（63）' },
  },
  {
    id: 'NRM-25',
    headline: '隣県の高原で初雪 一面の銀世界',
    body: [
      '隣県の高原で、けさ、今年初めての雪が降りました。',
      '昨日まで枯れ草色だった草原が、朝には一面の銀世界です。',
      '積もった雪は、午前8時の時点で12センチに達しました。',
      '宿の管理人は「例年より10日ほど早いですね」と話します。',
      '柵の向こうは保護区域で、まだ誰も足を踏み入れていません。',
      '宿の管理人は「足跡のない雪原は、今朝だけの景色です」と話しています。',
    ],
    scene: 'highland',
    caption: { kind: 'report', place: '隣県の高原（けさ）' },
    inserts: ['snowfall'],
    // 展望広場 → 雪原 → 積雪の標柱 → 管理人の話 → 雪原 → 管理人の話
    cuts: ['insert', 0, 1, 2, 0, 2],
    speaker: { camera: 2, role: '高原荘 管理人', name: '草間 実さん（58）' },
  },
]

/** 異変が絶対に起きない、どうでもいいニュース（ダミー）。短いニュースと同じ長さで流れる。異変と紛らわしいことは書かない。 */
export const LIGHT_NEWS: readonly NewsContent[] = [
  {
    id: 'DMY-01',
    headline: '人気キャラの期間限定店 連日大盛況',
    body: [
      '人気キャラクターの商品を集めた期間限定の店が、大盛況です。',
      'いちばん人気のぬいぐるみは、開店から1時間で売り切れました。',
      '店は来月10日まで、駅前ビルの3階で開かれています。',
    ],
    scene: 'shoppingStreet',
    caption: { kind: 'live', place: '駅前商店街' },
    inserts: ['popupShop'],
  },
  {
    id: 'DMY-02',
    headline: 'サケの切り身 去年より1割値上がり',
    body: [
      '食卓でおなじみのサケの切り身が、去年より1割ほど値上がりです。',
      '市内の鮮魚店では、1切れ280円前後で並んでいます。',
      '店主は「それでも、いちばんよく売れる魚です」と話します。',
    ],
    scene: 'shoppingStreet',
    caption: { kind: 'live', place: '駅前商店街' },
    inserts: ['salmon'],
  },
  {
    id: 'DMY-04',
    headline: '人気歌手の年末ライブ 1万人が大合唱',
    body: [
      '人気歌手の年末恒例のライブが開かれ、1万人が集まりました。',
      'アンコールでは、会場全体で代表曲を大合唱しました。',
      '来年は、デビュー20周年の記念公演を予定しているそうです。',
    ],
    scene: 'cityNight',
    caption: { kind: 'live', place: '市役所屋上' },
    inserts: ['concert'],
  },
  {
    id: 'DMY-05',
    headline: '人気俳優がお手柄 迷子を交番へ',
    body: [
      '人気俳優が迷子の男の子を交番に送り届け、警察から表彰されました。',
      'ロケの休憩中に、泣いている男の子に気づいたということです。',
      '俳優は「無事に家族と会えて良かったです」と話していました。',
    ],
    scene: 'office',
    caption: { kind: 'live', place: '都心 オフィス街' },
    inserts: ['certificate'],
  },
  {
    id: 'DMY-06',
    headline: '行列のできるパン店 新作はあんバター',
    body: [
      '行列のできるパン店に、新作のあんバターパンが登場しました。',
      '甘さを控えたつぶあんに、厚切りのバターを挟んであります。',
      '1日100個の限定で、昼前には売り切れるということです。',
    ],
    scene: 'shoppingStreet',
    caption: { kind: 'live', place: '駅前商店街' },
    inserts: ['bakery'],
  },
  {
    id: 'DMY-08',
    headline: 'ご当地ラーメン祭り 3日で2万杯',
    body: [
      '各地のラーメンを集めた催しが、大勢の人でにぎわいました。',
      '3日間で売れたのは、合わせておよそ2万杯に上ります。',
      'いちばんの人気は、昔ながらのしょうゆ味だったそうです。',
    ],
    scene: 'shoppingStreet',
    caption: { kind: 'live', place: '駅前商店街' },
    inserts: ['ramen'],
  },
]

/** 短いニュースか。原稿は3文 */
export const isShort = ({ body }: NewsContent): boolean => body.length <= 3

/** 専用の絵をまだ作っていないニュース。作ったら、inserts の先頭に置いて、ここから消す（CLAUDE.md §9 の 7-5b）。 */
const PENDING_PICTURES: ReadonlySet<string> = new Set([
  'NRM-01', 'NRM-02', 'NRM-04', 'NRM-21', 'NRM-22', 'NRM-23', 'NWS-03', 'NWS-04', 'NWS-06', 'NWS-07',
  'NWS-12', 'NWS-13', 'NWS-15', 'NWS-18', 'NWS-20', 'NWS-22', 'NWS-24', 'NWS-25', 'NWS-26',
  'NWS-27', 'NWS-28', 'NWS-29',
])

/** DEV 専用: 専用の絵（inserts の先頭）が、ほかのニュースと重なっていたら止める。 */
export function assertOwnPictures(): void {
  const owners = new Map<InsertId, string>()
  for (const { id, inserts } of [...NEWS, ...LIGHT_NEWS]) {
    if (PENDING_PICTURES.has(id)) continue
    const owner = owners.get(inserts[0])
    if (owner) throw new Error(`専用の絵 ${inserts[0]} が、${owner} と ${id} で重なっています`)
    owners.set(inserts[0], id)
  }
}

/** 最下部を流れるティッカー。異変と紛れないよう、当たり障りのない内容だけにする。 */
export const TICKER_ITEMS: readonly string[] = [
  'あすの市内 晴れ 最高11度 最低2度',
  '各区の天気 北区 晴れ・東区 晴れ・南区 晴れ・西区 晴れ',
  '市営バス 年末年始は休日ダイヤで運行',
  '年賀状の受け付け 各郵便局で続く',
  '市民マラソン 来月10日から参加者募集',
]
