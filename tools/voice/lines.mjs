// 読み上げる文をすべて集める。generate.mjs が音声を作り、tools/verify/program.mjs が、音声の抜けを確かめる。
// 原稿の TypeScript をそのまま読み込むので、呼ぶ前に import.meta.env.DEV の置き換え（registerHooks）が要る。

const SRC = new URL('../../src/', import.meta.url).href

/** { reader, text } の一覧。reader は、anchor・commentator・room（部屋で聞く声）か、取材相手の出るニュースの ID */
export async function collectLines() {
  const [{ ANOMALIES }, { NEWS, LIGHT_NEWS }, { COMMENTARIES }, { FINALE }, speech] = await Promise.all(
    ['anomaly/anomalies.ts', 'broadcast/newsFeed.ts', 'broadcast/commentary.ts', 'broadcast/interruptions.ts', 'broadcast/speech.ts'].map((path) => import(SRC + path)),
  )
  const lines = new Map()
  const add = (reader, text) => lines.set(`${reader}|${text}`, { reader, text })
  for (const content of [...NEWS, ...LIGHT_NEWS, ...COMMENTARIES, FINALE]) {
    content.body.forEach((text, page) => add(speech.readerOf(content, page, text), text))
    if (content.forecast) add('anchor', speech.FORECAST_LINE)
  }
  // 異変の文は、重なりうる番組（ニュースか解説）の声で作る
  for (const { sentence, fits } of ANOMALIES) {
    if (!sentence) continue
    if (NEWS.some(fits)) add('anchor', sentence)
    if (COMMENTARIES.some(fits)) add('commentator', sentence)
  }
  for (const reader of ['anchor', 'commentator']) for (const text of [speech.APOLOGY, speech.CORRUPTED_LINE]) add(reader, text)
  for (const { text } of Object.values(speech.INTERLUDE_LINES)) add('anchor', text)
  add('room', speech.NEIGHBOR_LINE)
  add('room', speech.LOUDSPEAKER_LINE)
  return [...lines.values()]
}
