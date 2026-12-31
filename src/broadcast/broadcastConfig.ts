/**
 * 番組映像の調整値と、自室も含めた画質・負荷の設定（QUALITY）をまとめたファイル。
 * 重いときは QUALITY の値を、番組・自室それぞれ上から順に下げる。スマートフォンでは、PHONE_QUALITY の値に差し替える。
 */
import { PHONE } from '../core/device.ts'
import type { TvEffect } from './tvCanvas.ts'

const PC_QUALITY = {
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
  /** 人物の .glb の絵の、1辺の上限（px）。これより大きい絵だけを縮める */
  modelTextureSize: 4096,
  /** 看板などの絵（createPicture）の、1辺の上限（px） */
  pictureSize: 4096,
  /** アンチエイリアス。0 または 4 */
  msaa: 4,
  /** 斜めから見たテクスチャの鮮明さ。1〜16 */
  anisotropy: 8,
  /** 何フレームに1度、番組を撮るか。2 なら、画面の更新の半分になる */
  shotEvery: 1,

  // ---- 自室 ----
  /** 画面の画素密度の上限。高 DPI の画面で重いときは 1 まで下げる */
  roomPixelRatio: 2,
  /** TV の光が落とす影の解像度（px）。512 / 1024 / 2048 */
  roomShadowMapSize: 1024,
  /** 自室のアンチエイリアス */
  roomAntialias: true,
}

/** スマートフォンの画質。画面が小さいので、細かさよりも、メモリと負荷を減らすことを優先する */
const PHONE_QUALITY: Partial<typeof PC_QUALITY> = {
  resolutionScale: 1,
  shotDensity: 1,
  studioScale: 1,
  reflectionScale: 0.5,
  shadowMapSize: 768,
  rainScale: 0.6,
  textureSize: 512,
  modelTextureSize: 512,
  pictureSize: 512,
  anisotropy: 4,
  shotEvery: 2,
  roomPixelRatio: 1.5,
  roomShadowMapSize: 512,
}

export const QUALITY: Readonly<typeof PC_QUALITY> = { ...PC_QUALITY, ...(PHONE ? PHONE_QUALITY : {}) }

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
  /** 差し込み映像の長さ（秒、最短・最長）。1種目は、そのニュース専用の絵として、中継の前に見せる。この間、映像の異変は見えず、指摘もできない */
  insertSeconds: [4, 5.5],
  /** 中継のカットの後に差し込み映像を挟む確率。2種を1度ずつ見せるまでは必ず挟む */
  insertChance: 0.6,
  /** 1カットのあいだに狭める画角の割合。zoomSeconds は最長のカットに合わせる */
  zoomIn: 0.07,
  zoomSeconds: 11,
} as const

/** ニュース以外のパートの長さ（秒）。 */
export const INTERLUDE = {
  /** パート全体の長さ */
  seconds: { opening: 10, link: 2.6, eyecatch: 6.5, ending: 8 },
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
  hairSeconds: 24,
  hairFrom: 0.16,
  /** ANM-73: マネキンが次の1歩を踏み出すまでの間（秒）と、歩幅（m） */
  mannequinStepEvery: 2.4,
  mannequinStep: 0.22,
  /** ANM-74: 群れが顔の形に集まるまでの秒数と、口が開き始める・開ききる時刻 */
  flockSeconds: 3.2,
  flockOpen: 4.6,
  flockGape: 9,
  /** ANM-75: 抽選器がひとりでに1回まわり、目玉が1つ出るまでの秒数 */
  drawSeconds: 1.6,
  /** ANM-76: 腕が伸びきるまでの秒数と、手探りをやめて、こちらを指さす時刻 */
  armSeconds: 4,
  armPoint: 8,
  /** ANM-77: 値動きの線に現れる脈。1秒あたりの拍数・1秒ごとに減る拍数・止まる時刻（秒） */
  pulse: { rate: 1.25, slowing: 0.055, stop: 13.2 },
  /** ANM-78: 空の目が開き始める・開ききる時刻と、辺りを探した後、カメラを見つける時刻 */
  skyEye: { open: 0.4, wide: 3, find: 7 },
  /** ANM-79: 串の肉が、1組ずつ指に替わる間（秒。映像が切り替わる間にだけ替わる）と、揃って手招きを始める時刻 */
  fingerEvery: 3,
  fingerBeckon: 14,
  /** ANM-80: 窓に字が書かれ始める時刻と、しずくまで垂れきる時刻 */
  fogWriting: { start: 0.4, end: 10 },
  /** ANM-81: 写真の中から骨の手が伸びる・肋骨を掴んで揺さぶる・頭骨がせり上がる・口を開ける時刻 */
  chestFilm: { hands: 0.3, grab: 2.2, skull: 4, gape: 7.2 },
  /** ANM-82: 人形が息を始める・目を開ける・こちらを向く・手を上げる時刻 */
  breathingDummy: { breath: 0.2, eyes: 2.2, turn: 4.4, reach: 7.6 },
  /** ANM-83: 洗濯槽が止まり始める・止まる・顔が窓に貼り付く・目が開く・口が動く時刻 */
  drumFace: { slow: 2.4, stop: 4.6, press: 5.2, open: 6.6, speak: 7.6 },
  /** ANM-84: 戸が開ききる・閉じていた目が開く・頭が起きる・手が戸へ伸びる時刻 */
  foldedMan: { open: 0.7, eyes: 3, raise: 4.6, reach: 7 },
  /** ANM-85: 通路の奥の顔が、映像の乱れるたびに近づく時刻と、口を開ける時刻 */
  intercomFace: { steps: [1.2, 3, 4.8, 6.6], open: 8 },
  /** ANM-86: 影が布に透ける・体の形が浮く・口を開ける・横へ動く時刻 */
  sheetFigure: { shade: 0.2, press: 2.4, open: 5.4, move: 8 },
  /** ANM-87: 窓のひびが空中へ伸びる時刻・破片が抜け始める時刻と抜けきるまでの秒数・奥の目が開く時刻 */
  airCrack: { cracks: [0.3, 1.9, 3.6], fall: 5.6, span: 1.6, eye: 7.6 },
  /** ANM-88: 刺さった針が増えきるまでの秒数 */
  needleSeconds: 16,
  /** ANM-90: 1つの映像の中で、歩いていた物が足を止める時刻と、撮っている窓へ向き直るまでの秒数 */
  wrongBear: { halt: 3.6, stare: 2 },
  /** ANM-91: 目撃マップに、新しい印が滲み出し始める時刻と、1つごとの間隔（秒）。3つ増える */
  mapApproach: { from: 0.6, every: 7 },
  /** ANM-94: 進路図の線が曲がり始める時刻と、灯ノ原市へ向ききるまでの秒数 */
  bentCourse: { from: 0.6, seconds: 26 },
  /** ANM-95: 円盤が、遠くの空から近づいてきて止まるまでの秒数 */
  ufoSeconds: 4,
  /** ANM-96: 捜索の映像に替わってから（もう貼りついている）、額の目が開き始める・笑い始める・鈴が鳴る時刻（秒） */
  cling: { brow: 1, smile: 1.9, bell: 1.3 },
  /** ANM-98: 広間の魚が、画面の外から泳いで入ってくるまでの秒数 */
  floodSeconds: 3,
  /** ANM-99: 読み取った宛名が、1つずつ入れ替わる間隔（秒） */
  addressEvery: 1.25,
  /** ANM-100: 炎が上がるたびに、布に映る人影が増えきるまでの秒数 */
  balloonShadows: 28,
  /** ANM-41: 補修したひびが、裂けて開ききるまでの秒数 */
  crackSeconds: 3.2,
  /** ANM-42: 看板を抜け出した作業員の足跡が、付き始める時刻と、1歩ごとの間隔 */
  bootsFrom: 2.2,
  bootSeconds: 1.05,
  /** ANM-01: ゾンビが、道の奥から歩み寄ってくる時間 */
  zombieApproachSeconds: 52,
  anchorDelay: 2,
  anchorSeconds: 9,
  /** 首が伸びる長さ（m） */
  anchorNeckStretch: 0.17,
  /** ANM-02: 閃光が走る時刻と、キノコ雲が立ち上るまで */
  blastDelay: 2.2,
  blastFlashSeconds: 1.6,
  cloudSeconds: 32,
  /** ANM-03: 地表へ達する時刻。放送中には落ちきらず、近づき続ける */
  meteorSeconds: 72,
  /** ANM-04: 左右の手形が付く時刻と、滴が垂れきるまで */
  handprintAt: [2.4, 3.7],
  handprintDripSeconds: 9,
  /** ANM-04: 水槽の窓に、内側から手形が付く時刻。レンズに付くより前から始まり、その後も増える */
  glassPrintAt: [0.3, 0.75, 1.35, 1.9, 5.2, 6.1, 6.7, 7.9, 8.4, 9.6, 10.1, 11.3, 12.4, 13],
  /** ANM-34: 補助標識まで書き換わる時刻。次に映像が切り替わったときに替わる */
  signWatched: 5,
  /** ANM-35: 鏡の中の人が、道の奥から目の前へ来るまで */
  strangerSeconds: 34,
  /** ANM-36: 1体多い地蔵が、首を回し始める時刻と、目を開く時刻。息の間隔 */
  jizoTurn: 1.5,
  jizoOpen: 6.5,
  jizoBreath: 3.4,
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
  giantSeconds: 62,
  /** ANM-47: 電車がホームへ入って止まるまで */
  trainSeconds: 11,
  /** ANM-48: 手が縁へ這い上がるまで */
  handsSeconds: 2.5,
  /** ANM-50: 川の中の人が胸まで立ち上がる時間 */
  wadersSeconds: 5,
  /** ANM-51: 影が橋の裏から降りてくる時間 */
  hangSeconds: 3,
  /** ANM-54: 顔になった月が近づき続ける時間 */
  moonSeconds: 44,
  /** ANM-10: 人影が壁際に立つ時刻と、真後ろで肩に手を置く時刻。直前に照明が落ちる */
  ghostAppear: 2.4,
  ghostTouch: 5,
  ghostFlickerSeconds: 0.45,
  /** ANM-11: 目を見開き、視聴者を追い始めるまで */
  stareDelay: 1.2,
  stareSeconds: 2,
  /** ANM-12: 2人目が遅れる秒数 */
  twinLag: 0.5,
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
  /** ANM-27: 扉を3度ずつ叩き始める時刻・次の3度までの間・3度の間隔 */
  knockFrom: 1.2,
  knockEvery: 3.8,
  knockGap: 0.52,
  /** ANM-28: 警報が声を断ち切る時刻と、音の高さが一巡する秒数 */
  alarmDelay: 1.2,
  alarmCycle: 4.2,
  /** ANM-29: 囁きが混ざり始める時刻と、一度の長さ */
  whisperDelay: 2.5,
  whisperSeconds: 1.15,
  /** ANM-30: 歓声が声に取って代わる時刻 */
  cheerDelay: 0.8,
} as const

/** 異変の演出が続きうる、いちばん長い秒数（HEAD_START・1枠の長さ・「確認中」の合計）。音は、ここまで鳴らし続ける */
export const EFFECT_LIMIT = 84

/**
 * 異変が初めて映るとき、演出を何秒進めておくか。正常な姿から替わる所を見せず、初めから異変の姿で映す。
 * 書いていない異変は、0秒目からもう異変と分かる。その後の動きは、ANOMALY_TIMING のとおりに進む
 */
export const HEAD_START: Partial<Record<TvEffect, number>> = {
  zombie: 9,
  mushroomCloud: 12,
  meteor: 22,
  handprints: 1.4,
  redRiver: 5,
  frozenCrowd: 3.3,
  distortedAnchor: 6,
  studioGhost: 2.7,
  stareAnchor: 3.2,
  emergencyAlarm: 1.4,
  whisper: 2.5,
  cheerfulMourning: 1.4,
  reverseClock: 2,
  mirrorStranger: 3,
  emptySwing: 5,
  staringMourner: 2.4,
  burningCrack: 3.2,
  emptySign: 3.4,
  giant: 20,
  ghostTrain: 4.5,
  edgeHands: 2.5,
  waders: 4,
  hangingShade: 3,
  moonFace: 4,
  thisRoomRow: 1.6,
  notHumanShare: 1.6,
  zeroForecast: 1.6,
  pointingCommentator: 1.4,
  blankCommentator: 0.4,
  rewindingClock: 3,
  humanPhoto: 2.2,
  shelfFace: 3.4,
  drainHair: 4,
  mannequin: 6.6,
  flockFace: 2.8,
  slotArms: 1.8,
  pulseChart: 2.4,
  skyEye: 2,
  fingerSkewers: 3,
  fogWriting: 1.6,
  chestFilm: 1.6,
  breathingDummy: 1.5,
  drumFace: 2.4,
  foldedMan: 0.8,
  sheetFigure: 2.2,
  airCrack: 2.1,
  needleRain: 1.2,
  mapApproach: 7.6,
  bentCourse: 9,
  flyingHouse: 4,
  distantUfo: 4,
  capybaraCrowd: 1.4,
  floodedHall: 3,
  sameAddress: 3,
}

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
