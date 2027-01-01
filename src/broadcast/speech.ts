import type { Slot } from '../core/gameState.ts'
import type { CommentaryContent } from './commentary.ts'
import { clamp01 } from './kit.ts'
import type { NewsContent } from './newsFeed.ts'
import type { InterludeKind } from './titleCards.ts'
import { CLIPS, LEVEL_RATE } from './voiceClips.ts'

export const SPEECH = {
  /** 文が画面に出てから、読み始めるまでの秒数 */
  lead: 0.25,
  /** 異変の文を指摘した後、正しい文に替わってから、詫びるまでの秒数 */
  apologyLead: 0.15,
} as const

/** 原稿にない言葉 */
export const APOLOGY = '失礼しました。'
export const FORECAST_LINE = '各地の予想は、ご覧のとおりです。'
/** 崩れた文（ANM-20）の、崩れた所の声 */
export const CORRUPTED_LINE = '見てるぞ。見てるぞ。ドアを開けろ。見てるぞ。'
/** 隣の部屋の声（ANM-14）と、屋外の拡声器（ANM-62） */
export const NEIGHBOR_LINE = 'お名前は？'
export const LOUDSPEAKER_LINE = '西町、三丁目、八。'

/** 原稿のないパートで読む言葉と、読み始める時刻 */
export const INTERLUDE_LINES: Readonly<Record<InterludeKind, { text: string; at: number }>> = {
  opening: { text: 'こんばんは。今夜のニュースをお伝えします。', at: 4.9 },
  link: { text: '続いてのニュースです。', at: 0.35 },
  eyecatch: { text: 'このあとは、こちらのニュースをお伝えします。', at: 1.1 },
  ending: { text: '今夜はここまで。おやすみなさい。', at: 0.9 },
}

/** 読み上げの音声1つ。tools/voice/generate.mjs が作る */
export interface Clip {
  file: string
  seconds: number
  /** LEVEL_RATE 分の1秒ごとの声の大きさ（0〜9 の数字を並べたもの） */
  levels: string
  /** 取材相手の声になっている間（秒）。キャスターだけなら null */
  guest: readonly [number, number] | null
}

/** いま流れている音声と、その頭からの秒数。まだ読み始めていなければ負 */
export interface Speech {
  clip: Clip
  seconds: number
}

const clips = new Map<string, Clip>()
for (const [key, [file, levels, from, to]] of Object.entries(CLIPS)) {
  clips.set(key, { file, levels, seconds: levels.length / LEVEL_RATE, guest: from === undefined || to === undefined ? null : [from, to] })
}

/** だれが読むか。取材相手が映っている間の「」の中は、本人の声になるので、ニュースの ID を返す。 */
export function readerOf(content: NewsContent | CommentaryContent, page: number, text: string): string {
  if ('chart' in content) return 'commentator'
  const { speaker, cuts } = content
  if (!speaker || cuts?.[page] !== speaker.camera) return 'anchor'
  // 「増やす」と答えた企業、のように、本人の言葉ではない「」もある
  return speaker.reporting || text.includes('は「') ? content.id : 'anchor'
}

const missing = new Set<string>()
/** 音声がまだない文は、黙って流す。原稿を変えたら、作り直す。 */
export function clipOf(reader: string, text: string): Clip | null {
  const key = `${reader}|${text}`
  const clip = clips.get(key) ?? null
  if (!clip && import.meta.env.DEV && !missing.has(key)) {
    missing.add(key)
    console.warn(`読み上げの音声がない（tools/voice/generate.mjs で作る）: ${key}`)
  }
  return clip
}

export const speechOf = (reader: string, text: string, seconds: number): Speech | null => {
  const clip = clipOf(reader, text)
  return clip && { clip, seconds }
}

/** 1枠で流れうる、すべての音声 */
export function clipsOf(slot: Slot): Clip[] {
  if (slot.kind !== 'news' && slot.kind !== 'commentary') return [clipOf('anchor', INTERLUDE_LINES[slot.kind].text)].filter((clip) => clip !== null)
  const { content, anomalies } = slot
  const texts = [...content.body, ...(content.forecast ? [FORECAST_LINE] : [])].map((text, page) => clipOf(readerOf(content, page, text), text))
  const reader = slot.kind === 'commentary' ? 'commentator' : 'anchor'
  const altered = anomalies.flatMap(({ target, sentence, patch }) => [
    ...(target === 'body' ? [APOLOGY] : []),
    ...(sentence ? [sentence] : []),
    ...(patch?.corruptedTail ? [CORRUPTED_LINE] : []),
  ])
  return [...texts, ...altered.map((text) => clipOf(reader, text))].filter((clip) => clip !== null)
}

function levelAt({ levels, seconds }: Clip, at: number): number {
  if (at < 0 || at >= seconds) return 0
  const step = at * LEVEL_RATE
  const index = Math.floor(step)
  const [from, to] = [Number(levels[index] ?? 0), Number(levels[index + 1] ?? 0)]
  return clamp01((from + (to - from) * (step - index)) / 9)
}

/** 番組の映像がいま合わせている声。program.ts が、1枚撮るごとに tuneSpeech で合わせる */
let tuned: { speech: Speech | null; time: number } = { speech: null, time: 0 }

export function tuneSpeech(speech: Speech | null, time: number): void {
  tuned = { speech, time }
}

/**
 * 声の大きさ（0〜1）。口の動きと音量メーターが使う。time は、映像の時計での時刻（少し前の大きさも引ける）。
 * who を指定すると、その人が話している間だけの値になる
 */
export function speechLevel(time: number, who?: 'host' | 'guest'): number {
  const { speech } = tuned
  if (!speech) return 0
  const at = speech.seconds + time - tuned.time
  const { guest } = speech.clip
  const guesting = guest !== null && at >= guest[0] && at < guest[1]
  return who && guesting !== (who === 'guest') ? 0 : levelAt(speech.clip, at)
}

/** 読み終えてからの秒数。読んでいる間は負、読むものがなければ -Infinity */
export function pauseSeconds(time: number): number {
  const { speech } = tuned
  return speech ? speech.seconds + time - tuned.time - speech.clip.seconds : -Infinity
}
