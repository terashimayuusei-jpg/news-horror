/** fieldScenes.ts が用意する中継現場の種類。 */
export type SceneId = 'cityNight' | 'shoppingStreet' | 'residential' | 'park' | 'office'

/** 映像枠の左上に出す表示。live は中継、file は収録・資料映像。 */
export interface VideoCaption {
  kind: 'live' | 'file'
  place: string
}

export interface NewsContent {
  id: string
  headline: string
  body: string
  /** 放送中に body の末尾から置き換わっていく文面（corruptedBody 用）。 */
  corruptedTail?: string
  scene: SceneId
  caption: VideoCaption
}

export interface NormalNews extends NewsContent {
  kind: 'normal'
}

export const NORMAL_NEWS: readonly NormalNews[] = [
  {
    kind: 'normal',
    id: 'NRM-01',
    headline: '明日は広く晴れ 朝の冷え込みに注意',
    body: '明日は高気圧に覆われ、日中も平年並みの気温となる見込みです。',
    scene: 'cityNight',
    caption: { kind: 'live', place: '市役所屋上' },
  },
  {
    kind: 'normal',
    id: 'NRM-02',
    headline: '駅前商店街 歳末大売り出し始まる',
    body: '今年も恒例の歳末セールが始まり、夕方まで多くの買い物客で賑わいました。',
    scene: 'shoppingStreet',
    caption: { kind: 'live', place: '駅前商店街' },
  },
]

/** 最下部を流れるティッカー。異変と紛れないよう、当たり障りのない内容だけにする。 */
export const TICKER_ITEMS: readonly string[] = [
  'あすの市内 晴れ 最高11度 最低2度',
  '各区の天気 北区 晴れ・東区 晴れ・南区 晴れ・西区 晴れ',
  '市営バス 年末年始は休日ダイヤで運行',
  '年賀状の受け付け 各郵便局で続く',
  '市民マラソン 来月10日から参加者募集',
]
