// 原稿の読み上げを作る。public/audio/voices/*.mp3 と src/broadcast/voiceClips.ts を書き出す。ゲームには含まれない。
//
//   node tools/voice/generate.mjs            足りない文と、配役や読みを変えた文だけを作り、使わなくなった音声を消す
//   node tools/voice/generate.mjs --kana     作らずに、各文の読みと長さを表示する
//
// 先に VOICEVOX Nemo のエンジンを起動しておく（場所は環境変数 VOICEVOX。省くと http://127.0.0.1:50121）。ffmpeg も要る。
// 配役と読みの直しは cast.mjs に書く。

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { join } from 'node:path'
import { GUESTS, HOSTS, READINGS, SPECIAL } from './cast.mjs'

const ENGINE = process.env.VOICEVOX ?? 'http://127.0.0.1:50121'
const ROOT = join(import.meta.dirname, '../..')
const OUT = join(ROOT, 'public/audio/voices')
const TABLE = join(ROOT, 'src/broadcast/voiceClips.ts')
/** 出来上がりの大きさ（声のある所の実効値。最大の振れを1とする）と、作り方の版。変えると、すべて作り直す */
const LOUDNESS = 0.11
const PEAK = 0.9
const VERSION = 1
const RATE = 24000
const LEVEL_RATE = 25
/** 1文の長さの上限（秒）。1文は最短6.7秒で替わるので、これより長ければ速く読む */
const LONGEST = 5.7
/** 声の替わり目の間（秒） */
const TURN = { toGuest: 0.16, toHost: 0.24 }

const dev = /import\.meta\.env\.DEV/g
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context)
    if (url.includes('/src/') && url.endsWith('.ts')) loaded.source = String(loaded.source).replace(dev, 'false')
    return loaded
  },
})
Object.assign(globalThis, { self: globalThis, window: globalThis })
// 初めて作るときは、一覧がまだない
if (!existsSync(TABLE)) writeFileSync(TABLE, `export const LEVEL_RATE = ${LEVEL_RATE}\nexport const CLIPS = {}\n`)
const { collectLines } = await import('./lines.mjs')

const spell = (text) => READINGS.reduce((result, [from, to]) => result.replaceAll(from, to), text)

/** 1文を、話す人ごとに分ける。取材相手の「」の中だけが、本人の声になる */
function partsOf({ reader, text }) {
  const special = SPECIAL[`${reader}|${text}`]
  if (special) return [{ text, voice: special, guest: false }]
  const host = HOSTS[reader]
  if (host) return [{ text, voice: host, guest: false }]
  const guest = GUESTS[reader]
  if (!guest) throw new Error(`声が決まっていない（cast.mjs に書く）: ${reader}`)
  const [, before, quote, after] = text.match(/^(.*?)「(.*)」(.*)$/) ?? []
  if (quote === undefined) return [{ text, voice: guest, guest: true }]
  return [
    { text: `${before}、`, voice: HOSTS.anchor, guest: false },
    { text: quote, voice: guest, guest: true },
    { text: after, voice: HOSTS.anchor, guest: false },
  ].filter((part) => part.text.replaceAll(/[、。]/g, '') !== '')
}

async function ask(path, body) {
  const response = await fetch(`${ENGINE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  if (!response.ok) throw new Error(`エンジンが応えない（${response.status}）: ${path}`)
  return response
}

const queryOf = async ({ text, voice }, hurry) => {
  const query = await (await ask(`/audio_query?speaker=${voice.speaker}&text=${encodeURIComponent(spell(text))}`)).json()
  return { ...query, speedScale: voice.speed * hurry, pitchScale: voice.pitch, intonationScale: voice.intonation, prePhonemeLength: 0.02, postPhonemeLength: 0.06, outputSamplingRate: RATE, outputStereo: false }
}

async function speak(part, hurry) {
  const wav = Buffer.from(await (await ask(`/synthesis?speaker=${part.voice.speaker}`, await queryOf(part, hurry))).arrayBuffer())
  const start = wav.indexOf('data') + 8
  const samples = Float32Array.from({ length: (wav.length - start) >> 1 }, (_, i) => wav.readInt16LE(start + i * 2) / 32768)
  // 声の大きさは人によって違うので、声のある所だけで揃える
  const loud = []
  for (let i = 0; i + 480 <= samples.length; i += 480) {
    const power = samples.subarray(i, i + 480).reduce((sum, v) => sum + v * v, 0) / 480
    if (power > 1e-4) loud.push(power)
  }
  const level = Math.sqrt(loud.reduce((sum, v) => sum + v, 0) / loud.length)
  const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
  const gain = Math.min(LOUDNESS / level, PEAK / peak)
  return samples.map((v) => v * gain)
}

async function record(line) {
  const parts = partsOf(line)
  const render = async (hurry) => {
    const chunks = []
    const guest = []
    let length = 0
    const push = (samples) => {
      chunks.push(samples)
      length += samples.length
    }
    for (const [i, part] of parts.entries()) {
      if (i > 0) push(new Float32Array(Math.round((part.guest ? TURN.toGuest : TURN.toHost) * RATE)))
      const from = length
      push(await speak(part, hurry))
      if (part.guest) guest.push(from / RATE, length / RATE)
    }
    const samples = new Float32Array(length)
    let at = 0
    for (const chunk of chunks) {
      samples.set(chunk, at)
      at += chunk.length
    }
    return { samples, guest }
  }
  const natural = await render(1)
  const seconds = natural.samples.length / RATE
  return seconds > LONGEST ? { ...(await render((seconds / LONGEST) * 1.01)), hurried: seconds } : natural
}

/** LEVEL_RATE 分の1秒ごとの大きさ。口の動きとメーターに使う */
function levelsOf(samples) {
  const size = RATE / LEVEL_RATE
  return Array.from({ length: Math.ceil(samples.length / size) }, (_, i) => {
    const frame = samples.subarray(i * size, (i + 1) * size)
    const level = Math.sqrt(frame.reduce((sum, v) => sum + v * v, 0) / frame.length)
    return Math.min(9, Math.round((level / (LOUDNESS * 1.7)) ** 0.8 * 9))
  }).join('')
}

function encode(samples, file) {
  const pcm = Buffer.alloc(samples.length * 2)
  samples.forEach((v, i) => pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', 'pipe:0', '-c:a', 'libmp3lame', '-b:a', '56k', '-map_metadata', '-1', file], { input: pcm })
}

const lines = await collectLines()

if (process.argv.includes('--kana')) {
  for (const line of lines) {
    const kana = []
    for (const part of partsOf(line)) kana.push((await queryOf(part, 1)).kana.replaceAll(/['/_]/g, ''))
    console.log(`${line.reader}\t${line.text}\n\t${kana.join(' ｜ ')}`)
  }
} else {
  mkdirSync(OUT, { recursive: true })
  const former = new Map([...readFileSync(TABLE, 'utf8').matchAll(/^ {2}'(.+)': \['(\w+)', '(\d*)'(.*)\],$/gm)].map(([row, , file]) => [file, row]))
  const rows = []
  const used = new Set()
  let made = 0
  let bytes = 0
  for (const line of lines) {
    const key = `${line.reader}|${line.text}`
    const recipe = JSON.stringify([VERSION, LOUDNESS, LONGEST, TURN, partsOf(line).map((part) => ({ ...part, text: spell(part.text) }))])
    const name = createHash('sha256').update(recipe).digest('hex').slice(0, 12)
    const file = join(OUT, `${name}.mp3`)
    used.add(`${name}.mp3`)
    const known = former.get(name)
    if (known && existsSync(file)) rows.push(known)
    else {
      const { samples, guest, hurried } = await record(line)
      encode(samples, file)
      rows.push(`  '${key}': ['${name}', '${levelsOf(samples)}'${guest.map((at) => `, ${at.toFixed(2)}`).join('')}],`)
      made += 1
      if (hurried) console.log(`長いので速く読む（${hurried.toFixed(1)}秒 → ${(samples.length / RATE).toFixed(1)}秒）: ${key}`)
    }
    bytes += readFileSync(file).length
  }
  const stale = readdirSync(OUT).filter((file) => !used.has(file))
  for (const file of stale) rmSync(join(OUT, file))
  writeFileSync(TABLE, `// tools/voice/generate.mjs が作る。手では直さない。声: VOICEVOX Nemo

/** 1秒あたりの、声の大きさの数 */
export const LEVEL_RATE = ${LEVEL_RATE}

/** 「読む人|文」ごとの、ファイル名・声の大きさ・取材相手の声の始まりと終わり（秒） */
export const CLIPS: Readonly<Record<string, readonly [file: string, levels: string, guestFrom?: number, guestTo?: number]>> = {
${rows.join('\n')}
}
`)
  console.log(`${lines.length}文: 新しく${made}・消した${stale.length}・合計 ${(bytes / 1e6).toFixed(1)}MB`)
}
