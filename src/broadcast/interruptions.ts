import type { NewsContent } from './newsFeed.ts'

/** 番組に割り込むものの文面。緊急速報・青い画面・三日目の最後の緊急ニュース。変な速報は、異変として anomalies.ts に書く。 */

/** 速報の2行。1行は全角17字まで（ワイプの横の狭い帯で、字が詰まらない長さ） */
export type BulletinLines = readonly [string, string]

/** 普通の緊急速報。現場の映像や天気と食い違わず、異変と紛らわしくない内容にする。 */
export const BULLETINS: readonly { id: string; lines: BulletinLines }[] = [
  { id: 'BLT-01', lines: ['北部で震度3の地震がありました', '津波の心配はありません'] },
  { id: 'BLT-02', lines: ['西区の一部で停電　およそ300世帯', '倒木が原因とみられます'] },
  { id: 'BLT-03', lines: ['離島フェリー　あすは始発から欠航', '強風のため、再開の見通しは未定'] },
  { id: 'BLT-04', lines: ['隣県の山間部に大雪警報', '路面の凍結や、雪崩に注意してください'] },
]

/** 変な速報を指摘した後に出す訂正。 */
export const RETRACTION: BulletinLines = ['先ほどの速報は、誤りでした', 'おわびして、取り消します']

/** 青い画面の2行。1行は全角20字まで */
type BlueLines = readonly [string, string]

export interface BlueScreen {
  id: string
  /** 何かの記録や通告のような文と、途中で書き換わる文。後のほうで、この部屋に関わることだと分かる */
  before: BlueLines
  after: BlueLines
}

/** 突然映る青い画面。誰が何のために出しているのかは説明しない。■ は伏せられた名前。指摘する物ではなく、時間が経つと直る。 */
export const BLUE_SCREENS: readonly BlueScreen[] = [
  { id: 'BLU-01', before: ['■が前進を開始', '到着まで残り3キロメートル'], after: ['■が前進を継続', '到着まで残り4メートル'] },
  { id: 'BLU-02', before: ['■の収容室が開いています', '職員の応答はありません'], after: ['■は人の声を覚えました', '呼ばれても返事をしないでください'] },
  { id: 'BLU-03', before: ['この地域の住民　41万人', 'うち人間　40万9998人'], after: ['この地域の住民　41万人', 'うち人間　1人'] },
  { id: 'BLU-04', before: ['■への給餌が途絶えています', '最後の給餌から19日'], after: ['■への給餌を再開します', '対象　この部屋'] },
  { id: 'BLU-05', before: ['地下の掘削音が停止', '■は地表に到達した模様'], after: ['■の現在位置　床下', '足を床から離してください'] },
  { id: 'BLU-06', before: ['複製が完了しました', '原本との差異　なし'], after: ['原本の回収に向かっています', '玄関を開けてお待ちください'] },
  { id: 'BLU-07', before: ['観察開始から1万1680日', '対象はまだ気づいていません'], after: ['対象がこの画面を見ています', '観察を終了し、処分に移ります'] },
]

/**
 * 三日目の最後に割り込む緊急ニュース。画面を押すと放送が終わって眠れる。最後まで観ると、攻撃が始まる。
 * 押せば助かることが、原稿だけで分かるようにする。地名は架空。
 */
export const FINALE: NewsContent = {
  id: 'FIN-01',
  headline: '【緊急】灯ノ原市に攻撃開始か',
  scene: 'cityNight',
  caption: { kind: 'live', place: '灯ノ原市 上空' },
  inserts: ['antenna', 'cityHall'],
  body: [
    '放送終了後ですが、番組を再開して、緊急のニュースをお伝えします。',
    '灯ノ原市の上空で、複数の光が確認されました。攻撃とみられます。',
    '光は、明かりを目指して落ちてきます。すぐに、テレビを消してください。',
    '繰り返します。画面に触れて、いますぐ、この放送を終わらせてください。',
    'まだ、テレビの点いている部屋が、1つだけ残っています。',
    '画面に触れてください。……どうして、まだ、観ているのですか。',
  ],
}

/** 緊急ニュースの途中で、中継が市街地から自室の窓へ替わる。page はその文の番号 */
export const FINALE_TARGET = {
  page: 4,
  scene: 'residential',
  caption: { kind: 'live', place: '灯ノ原市 残り1部屋' },
} as const satisfies Pick<NewsContent, 'scene' | 'caption'> & { page: number }
