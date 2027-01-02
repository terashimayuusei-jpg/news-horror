/**
 * 番組映像の調整値と、自室も含めた画質・負荷の設定（QUALITY）をまとめたファイル。
 * 重いときは QUALITY の値を、番組・自室それぞれ上から順に下げる。スマートフォンでは、PHONE_QUALITY の値に差し替える。
 */
import { PHONE } from '../core/device.ts'
import type { SceneId } from './newsFeed.ts'
import type { TvEffect } from './tvCanvas.ts'

/**
 * 放送機材を通した映像と音の調整値。カメラのノイズ・レンズ・照明・手ブレ・ピント・回線の乱れ・スピーカーの音質は、まずここを動かす。
 * 強さを 0 にすると、その効果だけが消える。開発中は、キーボードの 0 で全部を切り替えて見比べられる（LIVE_LOOK）
 */
export const ON_AIR = {
  // ---- レンズとノイズ ----
  lens: {
    /** 暗い所ほど強く出る粒子。floor は、明るい所に残る割合。tint は、色の付いたノイズの割合 */
    grain: 0.085,
    grainFloor: 0.1,
    grainTint: 0.4,
    /** 四隅の暗さ */
    vignette: 0.42,
    /** 画面の端だけに出る色収差（角でのずれ。画面幅に対する比率）。中央は、ずれない */
    chroma: 0.0024,
    /** 中継と取材の映像に付く、樽型の歪み。0.05 を超えると、ワイプの縁に裏が見える */
    distortion: 0.035,
    /** 彩度の倍率・暗部を締める量・中間の明暗の差 */
    saturation: 0.88,
    black: 0.008,
    contrast: 0.2,
  },
  // ---- 照明 ----
  /** 夜の現場で、カメラのすぐ横から照らす LED。明るさは現場ごと。書いていない現場には付けない。灯は、リポーターを照らす灯と兼ねる */
  led: {
    color: 0xf1f6ff,
    scenes: { residential: 52, roadwork: 20, memorialSite: 9, lastRun: 7, balloonField: 7, stargazing: 5 } as Partial<Record<SceneId, number>>,
    /** 照らす角度（ラジアン）と縁のぼけ・距離での減り方（2 が実物）・届く限り（m） */
    angle: 0.5,
    penumbra: 0.85,
    decay: 2,
    reach: 16,
    /** レンズから見た位置（m）。右上 */
    offset: [0.16, 0.13, 0],
  },
  /** ニューススタジオの、白くて影の薄い蛍光灯。ambient: 回り込む光 / shadow: 影の濃さ（1 で真っ黒） */
  fluorescent: { color: 0xeaf2ff, ground: 0x8e98a6, ambient: 1.35, key: 13, fill: 11, shadow: 0.5 },
  // ---- カメラの動き ----
  /** 肩に担いだ揺れ（ラジアン）。jolt は、ときどき足を踏み替える揺れの割合 */
  shoulder: { angle: 0.0042, tremor: 0.1, jolt: 0.8, joltEvery: 5.5 },
  /** 電動ズームの、回り始めと止まるまで（全体に対する割合）と、刻みの数・カクつき（1 で、刻みごとに止まる） */
  servo: { from: 0.1, to: 0.92, steps: 9, jerk: 0.6 },
  /** オートフォーカスの迷い。blur: ぼけの半径（px、1280x720 基準） / seconds: 合い直すまで / hunt: 行き過ぎて戻る速さ */
  focus: { blur: 8, seconds: 0.75, hunt: 11 },
  // ---- 回線の乱れ ----
  glitch: {
    /** 映像が止まる長さ（秒）。強さ 0〜1 に応じて、この間を動く */
    freeze: [0.2, 0.5],
    /** 止まる前と、戻るときに、絵が崩れる長さ */
    burst: 0.16,
    /** 戻った後、音が映像から遅れる秒数と、遅れたままの長さ */
    lag: 0.24,
    lagSeconds: 1.4,
    /** 放送中に、異変と関係なく起きる間隔（秒）と強さ。every を null にすると、起きない */
    every: [80, 160] as readonly [number, number] | null,
    strength: [0.25, 0.5],
    /** 異変を見逃した瞬間に起きる強さ */
    missed: 0.9,
  },
  // ---- 音 ----
  sound: {
    /** テレビのスピーカーの音質。この間の高さ（Hz）だけを通し、声の張る所を持ち上げる（dB） */
    band: [290, 4300],
    presence: { at: 1750, gain: 4 },
    /** ピンマイク。胸元で拾うので、低い所がなく、子音が立つ */
    mic: { lowCut: 190, at: 3000, gain: 3.5 },
    /** 軽い圧縮。makeup は、音質を変える前と大きさを揃える倍率 */
    squeeze: { threshold: -24, ratio: 3.5, attack: 0.004, release: 0.16, makeup: 0.8 },
    /** スタジオの空調と、機材のハム（50Hz の倍音） */
    aircon: 0.045,
    hum: 0.011,
    /** 屋外のマイクに当たる風と、人の多い現場のざわめき。現場ごとの割合は soundManager.ts の MIC_AIR */
    wind: 0.13,
    murmur: 0.05,
    /** 放送終了のテスト信号音 */
    testTone: 0.045,
    /** 異変を見逃した瞬間に、テレビと部屋の音が途切れる長さ（秒） */
    missedDrop: 0.4,
  },
} as const

/** ON_AIR の効果を掛けるか。開発中の見比べにだけ書き換える */
export const LIVE_LOOK = { on: true }

/**
 * 見た目の写実さの調整値。まずここを動かす。どれも 1 が標準で、全場面に同じ割合で掛かる
 */
export const REALISM = {
  /** 露出。映像（中継・スタジオ）と、画面に直接描く場面（自室・帰り道） */
  exposure: { broadcast: 1, view: 1 },
  /** 霧の濃さ。濃くすると、遠くに映る異変が見えにくくなる */
  fog: 1,
  /** 粗さの倍率。上げるほど、てかりが減る */
  roughness: 1,
  /** 夜の街の HDRI（public/hdri）。level: 映り込みの明るさ / tint: 写真の色を残す割合 / ambient: 空の光のうち、写真から取る割合 / lampLimit: 街灯の明るさの上限（平均に対する比。高いと、面に光の斑が出る） */
  hdri: { level: 1, tint: 0.6, ambient: 0.5, lampLimit: 40 },
  /**
   * 絵を貼っていない物のてかり。上げるほど、鈍くなる（0〜1）。濡れた物・水・ガラス・車の塗装には効かない
   * satin: 塗装・樹脂・陶器など、滑らかな物の粗さの下限 / polished: 粗さがこれを超える物は、matte まで上げる / metal: 金属の下限 / saturation: 鮮やかさ
   */
  plain: { satin: 0.5, polished: 0.3, matte: 0.8, metal: 0.4, saturation: 0.9 },
} as const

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
  /** 物の境目や隙間に付ける、接地の陰 */
  contactShade: true,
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
  contactShade: false,
  roomPixelRatio: 1.5,
  roomShadowMapSize: 512,
}

export const QUALITY: Readonly<typeof PC_QUALITY> = { ...PC_QUALITY, ...(PHONE ? PHONE_QUALITY : {}) }

/** 中継カメラ（手持ち風）の動き。 */
export const CAMERA = {
  /** 手ブレの位置（m）。角度は ON_AIR.shoulder */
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
  /** ANM-70: 足跡が1つ増える間隔 */
  footstepSeconds: 0.62,
  /** ANM-71: 髪が伸びきるまでの秒数と、現れたときに既に伸びている割合 */
  hairSeconds: 36,
  hairFrom: 0.5,
  /** ANM-73: マネキンが次の1歩を踏み出すまでの間（秒）と、歩幅（m） */
  mannequinStepEvery: 6,
  mannequinStep: 0.22,
  /** ANM-77: 値動きの線に現れる脈。1秒あたりの拍数・1秒ごとに減る拍数・止まる時刻（秒） */
  pulse: { rate: 1.25, slowing: 0.055, stop: 13.2 },
  /** ANM-78: 空の目の瞳が広がりきるまでの秒数と、閉じる間隔 */
  skyEye: { seconds: 44, blinkEvery: 15 },
  /** ANM-80: 窓に字が書かれ始める時刻と、しずくまで垂れきる時刻 */
  fogWriting: { start: 0.4, end: 10 },
  /** ANM-82: 人形が息を始める・目を開ける・こちらを向き始める時刻 */
  breathingDummy: { breath: 0.2, eyes: 2.2, turn: 4.4 },
  /** ANM-85: 通路の奥の顔が、映像の乱れるたびに近づく時刻 */
  intercomFace: { steps: [1.2, 3, 4.8, 6.6] },
  /** ANM-87: 空中のひびが、少しずつ開ききるまでの秒数 */
  airCrack: 40,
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
  /** ANM-42: 看板を抜け出した作業員の足跡が、付き始める時刻と、1歩ごとの間隔 */
  bootsFrom: 2.2,
  bootSeconds: 1.05,
  /** ANM-01: 怪物が灯荘の廊下を歩く速さ（m/秒）と、次の1体が来るまでの秒数 */
  zombiePace: 1.35,
  zombieEvery: 10,
  anchorDelay: 2,
  anchorSeconds: 9,
  /** 首が伸びる長さ（m） */
  anchorNeckStretch: 0.17,
  /** その後も伸び続ける速さ（m/秒）と、伸びきる長さ（m） */
  anchorGrow: 0.0042,
  anchorGrowMax: 0.2,
  /** ANM-02: 閃光が走る時刻と、キノコ雲が立ち上るまで */
  blastDelay: 2.2,
  blastFlashSeconds: 1.6,
  cloudSeconds: 32,
  /** ANM-03: 1つの隕石が空を横切る秒数と、次の1つまでの間 */
  meteorFall: 2.1,
  meteorPeriod: 9,
  /** ANM-04: レンズの隅に手形が滲む時刻と、滴が垂れきるまで */
  handprintAt: 0,
  handprintDripSeconds: 20,
  /** ANM-04: 水槽の窓に、水の側から手形が付く時刻。初めの3つは映り始めから付いていて、後から少しずつ増える */
  glassPrintAt: [0, 0, 0, 9, 17, 26],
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
  /** ANM-06: 水が赤くなり、上がりきるまでの秒数。見ている間は変わったと気づかない遅さにする */
  riverSeconds: 66,
  /** ANM-07: 群衆が止まる時刻と、1人が振り向く時間 */
  crowdFreeze: 3.2,
  crowdTurnDelay: 6,
  crowdTurnSeconds: 5.5,
  /** ANM-32: 時計の針が逆に回る速さ（実際の何倍か）。1200 なら長針が3秒で1周する */
  clockRewindRate: 1200,
  /** ANM-45: 巨人が、少しずつ近づき続ける時間 */
  giantSeconds: 62,
  /** ANM-47: 電車がホームへ入って止まるまで */
  trainSeconds: 11,
  /** ANM-50: 川の中の人が胸まで立ち上がる時間 */
  wadersSeconds: 5,
  /** ANM-53: 気球の目と口が、開ききるまでの秒数 */
  grinSeconds: 46,
  /** ANM-54: 月が大きくなり続ける時間 */
  moonSeconds: 64,
  /** ANM-74: 空の鳥が、すべて一点に集まりきるまで */
  flockSeconds: 38,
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
  /** ANM-29: 囁きが混ざり始める時刻と、一度の長さ・読み終える声に重なる秒数 */
  whisperDelay: 2.5,
  whisperSeconds: 1.15,
  whisperOverlap: 0.2,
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
  zombie: 2.3,
  mushroomCloud: 12,
  meteor: 0.35,
  handprints: 1.4,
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
  burningCrack: 3.2,
  emptySign: 3.4,
  ghostTrain: 4.5,
  edgeHands: 2,
  waders: 4,
  grinningBalloon: 4,
  redRiver: 12,
  growingMoon: 4,
  thisRoomRow: 1.6,
  notHumanShare: 1.6,
  zeroForecast: 1.6,
  pointingCommentator: 1.4,
  blankCommentator: 0.4,
  rewindingClock: 3,
  humanPhoto: 2.2,
  shelfFace: 3.4,
  drainHair: 4,
  mannequin: 1,
  flockBall: 4,
  slotArms: 1.8,
  pulseChart: 4.7,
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

/** 材質の仕上げ（finish.ts）と映り込み（reflections.ts）。物がプラスチックに見えないようにする。 */
export const FINISH = {
  /** 模様1枚分の長さ（m）。broad: 汚れのむら / middle: 手の跡や塗りのむら / fine: きめ */
  tiles: { broad: 1.9, middle: 0.57, fine: 0.021 },
  /** grime: 点の汚れの濃さ / streaks: 雨だれの筋 / splash: 地面から 40cm までの泥はね */
  places: {
    outdoor: { grime: 0.5, streaks: 0.42, splash: 0.42 },
    /** 屋外の看板や表示板。字が読みにくくならないよう、控えめにする */
    sign: { grime: 0.15, streaks: 0.14, splash: 0.2 },
    /** 雪の積もった現場。泥はねや雨だれが雪に付くと、汚れた布に見える */
    snow: { grime: 0, streaks: 0, splash: 0 },
    indoor: { grime: 0.2, streaks: 0, splash: 0 },
  },
  grimeTint: 0xa89c8a,
  /** 同じ形がこの数以上並ぶ物には、仕上げを掛けない */
  crowd: 60,
  /** 色のむらと、つやのむらの幅 */
  mottle: 0.09,
  gloss: 0.26,
  /** 角の擦れの明るさと、上を向いた面に積もる埃が、つやを消す強さ */
  wear: 0.35,
  dust: 0.14,
  /** きめの深さ。つやのある材質と、つやのない材質。waves は、面の大きなうねりの割合（強いと、紙粘土に見える） */
  relief: { glossy: 0.03, matte: 0.2, waves: 0.12 },
  /** 映り込みの明るさ。現場の空の光に対する比。磨いた面と、つやのない面 */
  reflection: { polished: 1.1, dull: 0.6 },
  /** 室内は、照明や窓が近くにある分だけ、映り込みを強める */
  indoorReflection: 1.6,
} as const

/** 人の肌と布の、光の受け方（softSurface.ts）。 */
export const SOFT = {
  /** 陰の側へ光が染みる幅。赤ほど深く染みる */
  skinBleed: [0.42, 0.16, 0.08],
  /** 布の縁で、毛羽が拾う光の強さ */
  clothFuzz: 0.75,
} as const

/** 接地の陰（contactShade.ts）。 */
export const CONTACT = {
  /** 映像に対する解像度の比 */
  scale: 0.3,
  /** 調べる点の数と、渦に並べるときの周回数 */
  samples: 8,
  turns: 3,
  /** 陰の届く範囲。画面の高さに対する比 */
  reach: 0.05,
  /** 平らな面に陰が出ないようにする余裕。距離に対する比 */
  bias: 0.0012,
  strength: 2.6,
  /** これより遠い所には付けない（m） */
  distanceLimit: 40,
  /** 奥行きの違う画素を混ぜない強さ */
  edge: 60,
} as const

/** 放送画質フィルター。0 でそれぞれ無効。粒子・周辺減光・色収差は ON_AIR.lens。 */
export const FILTER = {
  scanlineAlpha: 0.07,
  /** 縦方向の走査線の本数 */
  scanlineCount: 360,
  flicker: 0.025,
  /** 侵食（ANM-11）で映像が乱れたときに増える粒子 */
  interferenceGrain: 0.3,
  /** 光の滲み */
  bloomStrength: 0.55,
  bloomRadius: 0.65,
  bloomThreshold: 0.9,
} as const
