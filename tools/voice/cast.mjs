// 読み上げの配役と、読みの直し。変えたら node tools/voice/generate.mjs で作り直す（変わった文だけが作られる）。

/** VOICEVOX Nemo の声。数字は、エンジンでの番号 */
const VOICES = {
  女声1: 10005, 女声2: 10007, 女声3: 10004, 女声4: 10003, 女声5: 10008, 女声6: 10006,
  男声1: 10001, 男声2: 10000, 男声3: 10002,
}

/** pitch: 声の高さ（-0.15〜0.15） / speed: 話す速さ / intonation: 抑揚 */
const voice = (name, { pitch = 0, speed = 1, intonation = 1 } = {}) => ({ speaker: VOICES[name], pitch, speed, intonation })

export const HOSTS = {
  anchor: voice('男声3', { speed: 1.12, intonation: 0.95 }),
  commentator: voice('男声2', { pitch: -0.03, speed: 1.05, intonation: 1.05 }),
}

/** 取材に答える人。「」の中だけを話す。リポーター（NRM-43）は、自分の番の文をすべて話す */
export const GUESTS = {
  'NRM-02': voice('男声2', { pitch: 0.03, speed: 1.1, intonation: 1.3 }), // 商店会長 63
  'NRM-03': voice('男声2', { pitch: -0.05, speed: 1.05 }), // 工事の責任者 51
  'NRM-04': voice('男声1', { speed: 0.95 }), // 天文台の職員 39
  'NRM-06': voice('男声1', { pitch: -0.04, speed: 0.98 }), // 水道局
  'NWS-07': voice('男声2', { pitch: -0.02, speed: 1.12, intonation: 1.2 }), // 焼き鳥店 58
  'NWS-10': voice('男声1', { pitch: -0.02, speed: 0.9, intonation: 0.85 }), // 司書 38
  'NWS-11': voice('男声2', { pitch: 0.02, speed: 1.15, intonation: 1.1 }), // 給油所 45
  'NWS-15': voice('男声1', { pitch: -0.03, speed: 1 }), // 公園緑地課 39
  'NWS-17': voice('男声1', { pitch: -0.06, speed: 1, intonation: 1.1 }), // 消防署 41
  'NWS-18': voice('男声2', { pitch: -0.06, speed: 1, intonation: 0.75 }), // 住民 52
  'NWS-20': voice('男声1', { pitch: -0.05, speed: 1.02, intonation: 0.9 }), // 調査会社 44
  'NWS-22': voice('男声2', { pitch: -0.04, speed: 0.95 }), // 合鍵店 64
  'NWS-28': voice('男声1', { pitch: 0.04, speed: 0.98, intonation: 1.2 }), // 飼育員 34
  'NRM-22': voice('男声2', { pitch: -0.01, speed: 1.02, intonation: 0.9 }), // 医師 52
  'NRM-23': voice('男声1', { pitch: -0.02, speed: 0.92, intonation: 0.8 }), // 猫の飼い主 42
  'NRM-24': voice('男声2', { pitch: 0.04, speed: 1, intonation: 1.35 }), // 白菜農家 63
  'NRM-25': voice('男声2', { pitch: -0.03, speed: 0.92, intonation: 1.1 }), // 宿の管理人 58
  'NRM-28': voice('男声2', { pitch: 0.05, speed: 0.84, intonation: 1.15 }), // 笠を編む人 78
  'NRM-30': voice('男声1', { pitch: 0.02, speed: 1, intonation: 1.1 }), // 水族館の飼育員 34
  'NRM-31': voice('男声2', { pitch: -0.05, speed: 0.9, intonation: 1 }), // 運転士 65
  'NRM-33': voice('男声2', { pitch: 0.03, speed: 0.86, intonation: 1.05 }), // 時計店 74
  'NRM-34': voice('男声2', { pitch: 0, speed: 1.05 }), // 郵便局長 57
  'NRM-36': voice('男声1', { pitch: 0.03, speed: 1.05, intonation: 1.3 }), // 気球の操縦士 36
  'NRM-37': voice('男声2', { pitch: 0.02, speed: 1.18, intonation: 1.4 }), // 鮮魚店 61
  'NRM-38': voice('男声2', { pitch: -0.04, speed: 0.97, intonation: 1.1 }), // 市長 63
  'NRM-40': voice('男声2', { pitch: 0.04, speed: 0.92, intonation: 1 }), // 傘の修理店 71
  'NRM-42': voice('男声2', { pitch: -0.01, speed: 1.08, intonation: 0.95 }), // 研究者 58
  'NRM-43': voice('男声1', { speed: 1, intonation: 1.1 }), // リポーター
  'NRM-44': voice('女声4', { pitch: -0.01, speed: 0.92, intonation: 0.9 }), // 母親
  'DMY-02': voice('男声2', { pitch: 0.01, speed: 1.1, intonation: 1.25 }), // 鮮魚店 66
  'DMY-05': voice('男声1', { pitch: -0.03, speed: 0.96, intonation: 1.1 }), // 俳優 38
  'DMY-11': voice('男声2', { pitch: 0.03, speed: 1, intonation: 1.2 }), // いちご農園
}

/** 文ごとに、配役と違う読み方をするもの */
export const SPECIAL = {
  'room|お名前は？': voice('男声3', { pitch: -0.08, speed: 0.8, intonation: 0.35 }),
  'room|西町、三丁目、八。': voice('女声4', { pitch: 0, speed: 0.78, intonation: 0.5 }),
  'anchor|見てるぞ。見てるぞ。ドアを開けろ。見てるぞ。': voice('男声3', { pitch: -0.1, speed: 0.95, intonation: 0.2 }),
  'commentator|見てるぞ。見てるぞ。ドアを開けろ。見てるぞ。': voice('男声2', { pitch: -0.12, speed: 0.95, intonation: 0.2 }),
}

/** 読み間違いの直し。前から順に置き換える。字幕の文は変わらない */
export const READINGS = [
  ['1箱', 'ひとはこ'],
  ['明日の未明', 'あすの未明'],
  ['音も響きます', 'おとも響きます'],
  ['霧ヶ浜線', 'きりがはま線'],
  ['三毛猫', 'みけねこ'],
  ['開いていた窓', 'あいていた窓'],
  ['柵', 'さく'],
  ['峠道', 'とうげみち'],
  ['菅', 'すげ'],
  ['4時間近く', '4時間ちかく'],
  ['港町', 'みなとまち'],
  ['市は午前', 'いちは午前'],
  ['40棟', 'よんじゅっとう'],
  ['潮見島', 'しおみじま'],
  ['大鍋', 'おおなべ'],
  ['午前4時の間', '午前4時のあいだ'],
  ['以上の方', '以上のかた'],
  ['暮らす方', '暮らすかた'],
  ['気になる方', '気になるかた'],
  ['灯ノ原市', 'ひのはら市'],
  ['西都市', 'せいと市'],
]
