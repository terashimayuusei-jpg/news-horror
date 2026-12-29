/**
 * 番組映像の調整値と、自室も含めた画質・負荷の設定（QUALITY）をまとめたファイル。
 * 重いときは QUALITY の値を、番組・自室それぞれ上から順に下げる。
 */
export const QUALITY = {
  // ---- 番組映像 ----
  /** 番組の文字と、完成映像の解像度倍率。1 で 1280x720 */
  resolutionScale: 1.5,
  /** 3D 映像を、TV が実際に画面へ映る大きさの何倍で撮るか。上限は resolutionScale */
  shotDensity: 1.3,
  /** スタジオワイプの解像度倍率。番組の 3D 映像の解像度に対する比率 */
  studioScale: 1.25,
  /** 濡れた路面の反射の解像度倍率。3D 映像の解像度に対する比率 */
  reflectionScale: 0.6,
  /** 光の滲みの解像度倍率。完成映像の解像度（resolutionScale）に対する比率。変えると、滲みの広がりも変わる（ワイプはこの半分） */
  bloomScale: 0.5,
  /** 影の解像度（px）。1024 / 2048 / 4096 */
  shadowMapSize: 2048,
  /** 雨粒の数の倍率。0 で雨なし */
  rainScale: 1,
  /** 自動生成テクスチャの解像度（px、2の累乗） */
  textureSize: 1024,
  /** アンチエイリアス。0 または 4 */
  msaa: 4,
  /** 斜めから見たテクスチャの鮮明さ。1〜16 */
  anisotropy: 8,

  // ---- 自室 ----
  /** 画面の画素密度の上限。高 DPI の画面で重いときは 1 まで下げる */
  roomPixelRatio: 2,
  /** TV の光が落とす影の解像度（px）。512 / 1024 / 2048 */
  roomShadowMapSize: 1024,
  /** 自室のアンチエイリアス */
  roomAntialias: true,
} as const

/** 中継カメラ（手持ち風）の動き。 */
export const CAMERA = {
  /** 手ブレの角度（ラジアン）と位置（m） */
  shakeAngle: 0.0022,
  shakePosition: 0.012,
  /** 各ニュースの冒頭に、スタジオを全画面で映す長さ（秒、最短・最長）。本文の1文（GAME.pageSeconds）より短くする */
  leadSeconds: [5, 6.5],
  /** 1文ごとに映像が替わるニュース（cuts）で、最初の1文のうち、スタジオを映す割合 */
  directedLead: 0.5,
  /** 1カットの長さ（秒、最短・最長）。異変の有無とは関係なく切り替わる。長くすると、短い枠に差し込み映像2種が収まらなくなる */
  cutSeconds: [7, 11],
  /** 短いニュースの1カットの長さ（秒、最短・最長） */
  shortCutSeconds: [5, 7],
  /** 差し込み映像の長さ（秒、最短・最長）。1種目は、そのニュース専用の絵として、中継の前に見せる。この間、映像の異変は見えず、指摘もできない */
  insertSeconds: [4, 5.5],
  /** 中継のカットの後に差し込み映像を挟む確率。2種を1度ずつ見せるまでは必ず挟む。短いニュースには、途中では挟まない */
  insertChance: 0.6,
  /** 1カットのあいだに狭める画角の割合。zoomSeconds は最長のカットに合わせる */
  zoomIn: 0.07,
  zoomSeconds: 11,
} as const

/** ニュース以外のパートの長さ（秒）。 */
export const INTERLUDE = {
  /** パート全体の長さ */
  seconds: { opening: 10, eyecatch: 6.5, ending: 8 },
  /** オープニングの、番組タイトルからスタジオの全景へ替わる時刻と、溶けて替わる長さ */
  openingCardSeconds: 4.5,
  dissolveSeconds: 0.5,
  /** エンディングの最後に、画面が暗くなっていく長さ */
  endingFadeSeconds: 1.2,
} as const

/** 小物の異変を指摘できる範囲。 */
export const PROP_HIT = {
  /** 小物の周りに足す余白（px、1280x720 基準） */
  padding: 14,
  /** カメラが切り替わった直後、直前のカメラに映っていた位置の指摘も認める秒数 */
  cutGraceSeconds: 0.5,
} as const

export const ANCHOR_MOTION = {
  blinkSeconds: 0.16,
  blinkMinInterval: 2.2,
  blinkMaxInterval: 5.5,
  /** 1秒あたりの音節数 */
  syllableRate: 7,
  /** 話す→息継ぎ の周期と、そのうち息継ぎの長さ */
  phraseSeconds: 3.4,
  pauseSeconds: 0.6,
  breathSeconds: 4.2,
  /** 手元の原稿へ目を落とす間隔と、その長さ */
  scriptInterval: 6.8,
  scriptSeconds: 1.3,
} as const

/** 解説者の動き。瞬きや口の動きは ANCHOR_MOTION を使う。 */
export const COMMENTATOR_MOTION = {
  /** 指し棒でフリップを指す間隔と、その長さ（秒） */
  pointInterval: 9,
  pointSeconds: 3.4,
} as const

/** 異変の進み方（秒）。 */
export const ANOMALY_TIMING = {
  /** ANM-68: 葉の間の目が開く時刻と、口が動き出す時刻 */
  headOpen: 2.8,
  headSpeak: 7.5,
  /** ANM-69: 顔が本の間へ出てくるまでと、口が動き出す時刻 */
  peekSeconds: 4.5,
  peekSpeak: 9,
  /** ANM-70: 足跡が1つ増える間隔 */
  footstepSeconds: 0.62,
  /** ANM-71: 髪が足元まで伸びきるまでの秒数と、現れたときに既に伸びている割合 */
  hairSeconds: 12,
  hairFrom: 0.16,
  zombieApproachSeconds: 18,
  anchorDelay: 2,
  anchorSeconds: 9,
  /** 首が伸びる長さ（m） */
  anchorNeckStretch: 0.17,
  /** ANM-20: 文が出てから崩れ始めるまでと、崩れきるまで。1文が流れ去る前（GAME.pageSeconds）に収める */
  bodyDelay: 0.6,
  bodySeconds: 4,
  /** ANM-02: 閃光が走る時刻と、キノコ雲が立ち上るまで */
  blastDelay: 2.2,
  blastFlashSeconds: 1.6,
  cloudSeconds: 13,
  /** ANM-03: 地表へ達する時刻 */
  meteorSeconds: 17.4,
  /** ANM-04: 左右の手形が付く時刻と、滴が垂れきるまで */
  handprintAt: [2.4, 3.7],
  handprintDripSeconds: 9,
  /** ANM-05: 自室の窓へ寄りきるまで */
  ownRoomZoomSeconds: 18,
  /** ANM-06: 増水が始まる時刻と、橋を飲み込むまで */
  riverDelay: 2,
  riverSeconds: 11,
  /** ANM-07: 群衆が止まる時刻と、1人が振り向く時間 */
  crowdFreeze: 3.2,
  crowdTurnDelay: 6,
  crowdTurnSeconds: 5.5,
  /** ANM-32: 時計の針が逆に回る速さ（実際の何倍か）。1200 なら長針が3秒で1周する */
  clockRewindRate: 1200,
  /** ANM-45: 巨人が大通りを歩いてくる時間 */
  giantSeconds: 18,
  /** ANM-47: 電車がホームへ入って止まるまで */
  trainSeconds: 11,
  /** ANM-48: 手が縁へ這い上がるまで */
  handsSeconds: 2.5,
  /** ANM-50: 川の中の人が胸まで立ち上がる時間 */
  wadersSeconds: 5,
  /** ANM-51: 影が橋の裏から降りてくる時間 */
  hangSeconds: 3,
  /** ANM-54: 顔になった月が近づき続ける時間 */
  moonSeconds: 16,
  /** ANM-10: 人影が壁際に立つ時刻と、真後ろで肩に手を置く時刻。直前に照明が落ちる */
  ghostAppear: 2.4,
  ghostTouch: 5,
  ghostFlickerSeconds: 0.45,
  /** ANM-11: 目を見開き、視聴者を追い始めるまで */
  stareDelay: 1.2,
  stareSeconds: 2,
  /** ANM-12: 2人目が遅れる秒数 */
  twinLag: 0.5,
  /** ANM-16: 見出しが書き換わり始める時刻と、書き換わりきるまで */
  headlineDelay: 2.4,
  headlineSeconds: 1.1,
  /** ANM-64: 画面の時刻が、1秒ずつ戻るだけの秒数と、その後に速まっていく強さ */
  clockHasteDelay: 5,
  clockHaste: 0.9,
  /** ANM-67: 写真が入れ替わりきるまで */
  photoSeconds: 2.2,
  /** ANM-55〜57: フリップの図表が書き換わりきるまで */
  chartSeconds: 1.6,
  /** ANM-58: 指し棒が視聴者へ向くまで */
  pointSeconds: 1.4,
  /** ANM-59: まぶたが閉じるまで。閉じきった瞬間に、目と口が消える */
  blankSeconds: 0.3,
  /** ANM-27: 扉を3度ずつ叩き始める時刻と、3度の間隔 */
  knockAt: [2.6, 6.4, 10.2, 14],
  knockGap: 0.52,
  /** ANM-28: 警報が声を断ち切る時刻と、音の高さが一巡する秒数 */
  alarmDelay: 1.2,
  alarmCycle: 4.2,
  /** ANM-29: 囁きが混ざり始める時刻と、一度の長さ */
  whisperDelay: 2.5,
  whisperSeconds: 1.15,
  /** ANM-30: 歓声が声に取って代わる時刻 */
  cheerDelay: 0.8,
  /** ANM-27〜30: 枠の終わりに合わせて音を引く時刻 */
  audioEnd: 17.4,
} as const

/** 放送画質フィルター。0 でそれぞれ無効。 */
export const FILTER = {
  /** 画面端での色ズレ（画面幅に対する比率。中央ほど小さい） */
  chromaShift: 0.0014,
  scanlineAlpha: 0.07,
  /** 縦方向の走査線の本数 */
  scanlineCount: 360,
  flicker: 0.025,
  /** 暗部ほど強く出る粒子 */
  grain: 0.05,
  vignette: 0.34,
  /** ANM-04 の赤い横ノイズ。ずれの幅（画面幅に対する比率）と赤みの強さ */
  tearShift: 0.09,
  tearRed: 0.5,
  /** 侵食（ANM-11）で映像が乱れたときに増える粒子 */
  interferenceGrain: 0.3,
  /** 光の滲み */
  bloomStrength: 0.55,
  bloomRadius: 0.65,
  bloomThreshold: 0.9,
} as const
