// 素材の再設計で、前後を見比べるための撮影。使い方:
//   node tools/capture/capture.mjs <名前> [relay,footage,insert,anomaly,studio,text,interrupt,room,damage,ending,news,aftermath]
// 3つ目の引数に結末の名前（airRaid など）を付けると、ending はその1つだけを撮る。news には、ニュースの ID（NRM-24 など。カンマで区切ると、まとめて撮れる）を必ず付ける。
// aftermath には、異変の ID（ANM-50 など）を必ず付ける。放置した後の部屋と窓だけを撮る。
// 撮影は tools/capture/out/<名前>/ に入る（Git には入れない）。区分を省くと、すべて撮る。
//
// ゲームのソースは書き換えず、配信するときだけ撮影用の処理（driver.js）を差し込む。
// 開発サーバー（npm run dev）とは別のポートなので、動かしたままでよい。

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../..')
const GROUPS = ['relay', 'footage', 'insert', 'anomaly', 'studio', 'text', 'interrupt', 'room', 'damage', 'ending', 'news', 'first', 'aftermath']
const PORT = 5199
/** これだけ何の知らせもなければ、止まったとみなす（秒）。準備と結末が、それぞれ1分ほどかかる。 */
const SILENCE_SECONDS = 240
const BROWSERS = [
  process.env.CAPTURE_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
]

const fail = (message) => {
  console.error(message)
  process.exit(1)
}

const [name, list, only = ''] = process.argv.slice(2)
const groups = list ? list.split(',') : GROUPS.filter((group) => !['news', 'aftermath'].includes(group))
const unknown = groups.filter((group) => !GROUPS.includes(group))
if (!name || !/^[\w.-]+$/.test(name) || /^\.+$/.test(name) || unknown.length > 0) {
  fail(`使い方: node tools/capture/capture.mjs <名前（英数字）> [${GROUPS.join(',')}]${unknown.length > 0 ? `\n知らない区分: ${unknown}` : ''}`)
}
const out = join(HERE, 'out', name)
// 比べる元の撮影を、うっかり上書きしない
const taken = groups.filter((group) => existsSync(join(out, group)))
if (taken.length > 0) fail(`${out} には ${taken} の撮影がもうある。別の名前にするか、消してからやり直す。`)
const browser = BROWSERS.find((path) => path && existsSync(path))
if (!browser) fail('Chrome か Edge が見つからない。環境変数 CAPTURE_BROWSER に場所を書く。')

/** ソースの決まった1か所を差し替える。元の行が変わっていたら、黙って撮らずに止める。 */
const patch = (code, from, to) => {
  if (code.split(from).length !== 2) throw new Error(`差し込む場所が見つからない（capture.mjs を直す）: ${from}`)
  return code.replace(from, () => to)
}

const readBody = async (request) => {
  const parts = []
  for await (const part of request) parts.push(part)
  return Buffer.concat(parts)
}

let settle
const finished = new Promise((done) => (settle = done))
let errors = 0
let saved = 0
let heardAt = Date.now()

const capture = {
  name: 'capture',
  enforce: 'pre',
  resolveId: (id) => (id === 'virtual:capture' ? '\0virtual:capture' : undefined),
  load: (id) => (id === '\0virtual:capture' ? readFileSync(join(HERE, 'driver.js'), 'utf8') : undefined),
  transform(code, id) {
    try {
      if (id.endsWith('/src/main.ts')) {
        const sized = patch(code, 'const { width, height } = viewSize()', 'const [width, height] = [1920, 1080]')
        // 決まったニュースや結末だけを撮るときは、その現場と、部屋の TV に映す見本のニュースの現場だけを準備する
        const near = '[...[...NEWS, ...LIGHT_NEWS].filter(({ id }) => new URLSearchParams(location.search).get("only").split(",").concat("NRM-24").includes(id)).map(({ scene }) => scene)].includes(news.scene)'
        const chosen = !groups.every((group) => ['news', 'ending', 'aftermath'].includes(group)) ? sized : patch(
          patch(sized, '...[...NEWS, ...LIGHT_NEWS, FINALE, { ...FINALE, ...FINALE_TARGET }].map((news) => ({ news, effects: {} })),', `...[...NEWS, ...LIGHT_NEWS].filter((news) => ${near}).map((news) => ({ news, effects: {} })),`),
          'return news ? [{ news, effects: effectsOf(anomaly) }] : []', `return news && ${near} ? [{ news, effects: effectsOf(anomaly) }] : []`)
        return patch(
          chosen,
          'const teardown = async',
          `preparing
            .then(async () => {
              await renderer.setAnimationLoop(null)
              const { run } = await import('virtual:capture')
              await run({ game, program, stage, camera, renderer, scene, tv, toBroadcastFrame, input, shootWaders, prepareOutcomes })
            })
            .catch((error) => fetch('/__fatal', { method: 'POST', body: String(error?.stack ?? error) }))
          const teardown = async`,
        )
      }
      if (id.endsWith('/src/broadcast/program.ts')) {
        return patch(code, 'if (camera === null) return cut', 'if (camera === null) return globalThis.__captureCut ?? cut')
      }
      // three の内部の ID は乱数で作られる。撮影の固定した乱数で作ると、別の絵の ID と重なり、絵が入れ替わったり、シェーダーが壊れたりする。
      // 絵が変わらないよう、固定した乱数も同じ数だけ進めておく
      if (/[\\/]three\.core-[^\\/]*\.js/.test(id)) {
        return `const nativeRandom = Math.random.bind(Math)\nconst idRandom = () => (Math.random(), nativeRandom())\n${patch(code, 'function generateUUID() {', 'function generateUUID() { const Math = { random: idRandom }')}`
      }
      // 固定した影は、先に撮った場面の姿が残る。撮る順番で絵が変わらないよう、毎回描き直す
      if (id.endsWith('/src/broadcast/kit.ts')) return patch(code, 'object.shadow.autoUpdate = false', 'object.shadow.autoUpdate = true')
    } catch (error) {
      settle(error.message)
      throw error
    }
  },
  configureServer({ middlewares }) {
    const receive = (path, handle) =>
      middlewares.use(path, async (request, response) => {
        heardAt = Date.now()
        try {
          handle(await readBody(request), decodeURIComponent(request.url.slice(1)))
          response.end('ok')
        } catch (error) {
          response.statusCode = 500
          response.end()
          settle(String(error))
        }
      })
    receive('/__save', (body, file) => {
      const path = resolve(out, file)
      if (!path.startsWith(out + sep)) throw new Error(`保存先が外にある: ${file}`)
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, body)
      saved += 1
    })
    receive('/__log', (body) => console.log(String(body)))
    receive('/__error', (body) => {
      errors += 1
      console.error(`ERR ${body}`)
    })
    receive('/__fatal', (body) => settle(String(body)))
    receive('/__done', () => settle(null))
  },
}

const server = await createServer({
  configFile: false,
  root: ROOT,
  base: './',
  cacheDir: join(ROOT, 'node_modules/.vite-capture'),
  logLevel: 'warn',
  server: { host: '127.0.0.1', port: PORT, strictPort: true, hmr: false, watch: null },
  plugins: [capture],
})
await server.listen()

const profile = mkdtempSync(join(tmpdir(), 'news-horror-capture-'))
const page = spawn(
  browser,
  [
    '--headless=new',
    `--user-data-dir=${profile}`,
    '--enable-unsafe-webgpu',
    '--window-size=1920,1080',
    '--force-device-scale-factor=1',
    '--no-first-run',
    '--mute-audio',
    `http://127.0.0.1:${PORT}/?groups=${groups}&only=${encodeURIComponent(only)}`,
  ],
  { stdio: 'ignore' },
)
const closed = new Promise((done) => page.once('close', done))
page.once('error', (error) => settle(String(error)))
page.once('exit', (code) => settle(`ブラウザが途中で閉じた（${code}）`))
process.once('SIGINT', () => settle('中断した'))
const watchdog = setInterval(() => {
  if (Date.now() - heardAt > SILENCE_SECONDS * 1000) settle(`${SILENCE_SECONDS}秒のあいだ、撮影が進まない`)
}, 5000)

console.log('準備中（1分ほど）…')
const problem = await finished
clearInterval(watchdog)
if (page.pid !== undefined && page.exitCode === null) {
  page.kill()
  await closed
}
await server.close()
// 閉じた直後は、Windows がファイルをつかんでいることがある
await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch((error) => console.warn(`一時プロファイルを消せなかった: ${error.message}`))

if (problem) console.error(`失敗: ${problem}`)
console.log(`${saved}枚 → ${out}${errors > 0 ? `（失敗 ${errors}枚）` : ''}`)
process.exit(problem || errors > 0 ? 1 : 0)
