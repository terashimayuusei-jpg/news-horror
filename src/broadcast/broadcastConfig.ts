/**
 * 番組映像の調整値をまとめたファイル。
 * 重いときは QUALITY の値を上から順に下げる。
 */
export const QUALITY = {
  /** 番組映像の解像度倍率。1 で 1280x720 */
  resolutionScale: 1.5,
  /** スタジオワイプの解像度倍率（ワイプの表示サイズに対する倍率） */
  studioScale: 2,
  /** 濡れた路面の反射の解像度倍率。番組映像の解像度に対する比率 */
  reflectionScale: 0.6,
  /** 影の解像度（px）。1024 / 2048 / 4096 */
  shadowMapSize: 2048,
  /** 雨粒の数の倍率。0 で雨なし */
  rainScale: 1,
  /** 自動生成テクスチャの解像度（px、2の累乗） */
  textureSize: 1024,
  /** アンチエイリアス。0 または 4 */
  msaa: 4,
} as const

/** 中継カメラ（手持ち風）の動き。 */
export const CAMERA = {
  /** 手ブレの角度（ラジアン）と位置（m） */
  shakeAngle: 0.0022,
  shakePosition: 0.012,
  /** 1枠のあいだに狭める画角の割合 */
  zoomIn: 0.07,
  zoomSeconds: 18,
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
} as const

/** 異変の進み方（秒）。 */
export const ANOMALY_TIMING = {
  zombieApproachSeconds: 18,
  anchorDelay: 2,
  anchorSeconds: 9,
  /** 首が伸びる長さ（m） */
  anchorNeckStretch: 0.17,
  bodyDelay: 2,
  bodySeconds: 7,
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
  /** 光の滲み */
  bloomStrength: 0.55,
  bloomRadius: 0.65,
  bloomThreshold: 0.9,
} as const
