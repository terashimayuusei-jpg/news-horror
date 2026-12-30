// 確認用に、ゲームを配信してブラウザで開く。measure.mjs と click.mjs が使う。
// ゲームのソースは書き換えず、配信するときだけ、page.js から触るための入口を main.ts に差し込む。
import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmdirSync, symlinkSync, unlinkSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const HERE = dirname(fileURLToPath(import.meta.url))
export const ROOT = resolve(HERE, '../..')
const PORT = 5198
const DEBUG_PORT = 9338
/** これだけ待っても終わらなければ、止まったとみなす（秒） */
const LIMIT_SECONDS = 240
const BROWSERS = [
  process.env.CAPTURE_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
]

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const remove = (path) => rm(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch((error) => console.warn(`一時フォルダを消せなかった: ${error.message}`))

export function findBrowser() {
  const browser = BROWSERS.find((path) => path && existsSync(path))
  if (!browser) throw new Error('Chrome か Edge が見つからない。環境変数 CAPTURE_BROWSER に場所を書く。')
  return browser
}

/** 比べる元のコミットを、一時フォルダへ取り出す。いまの作業中のファイルには触らない。 */
export function checkout(commit) {
  const root = mkdtempSync(join(tmpdir(), 'news-horror-base-'))
  const archive = join(root, 'base.tar')
  execFileSync('git', ['archive', '--format=tar', '-o', archive, commit], { cwd: ROOT })
  execFileSync('tar', ['-xf', 'base.tar'], { cwd: root })
  unlinkSync(archive)
  const modules = join(root, 'node_modules')
  symlinkSync(join(ROOT, 'node_modules'), modules, 'junction')
  // Git に入れていないモデル。ないと仮モデルになり、重さが変わる
  const zombie = 'public/models/zombie.glb'
  if (existsSync(join(ROOT, zombie))) {
    mkdirSync(dirname(join(root, zombie)), { recursive: true })
    copyFileSync(join(ROOT, zombie), join(root, zombie))
  }
  return {
    root,
    async dispose() {
      // つないだ先の node_modules を消さないよう、先に外す
      rmdirSync(modules)
      await remove(root)
    },
  }
}

const COUNT_PIPELINES = `globalThis.__pipelines = 0; globalThis.__pipelineNames = []
for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) {
  const create = GPUDevice.prototype[name]
  GPUDevice.prototype[name] = function (descriptor) { globalThis.__pipelines++; globalThis.__pipelineNames.push(descriptor.label); return create.call(this, descriptor) }
}`

const verify = {
  name: 'verify',
  enforce: 'pre',
  resolveId: (id) => (id === 'virtual:verify' ? '\0virtual:verify' : undefined),
  load: (id) => (id === '\0virtual:verify' ? readFileSync(join(HERE, 'page.js'), 'utf8') : undefined),
  transformIndexHtml: () => [{ tag: 'script', injectTo: 'head-prepend', children: COUNT_PIPELINES }],
  transform(code, id) {
    if (!id.endsWith('/src/main.ts')) return
    const spot = 'const teardown = async'
    if (code.split(spot).length !== 2) throw new Error(`差し込む場所が見つからない（game.mjs を直す）: ${spot}`)
    return code.replace(spot, () => `globalThis.__verify = preparing.then(async () => {
    const readyAt = performance.now()
    const { createPage } = await import('virtual:verify')
    // 比べる元のコミットには、図鑑がまだないことがある
    const book = typeof encyclopedia === 'undefined' ? null : encyclopedia
    return createPage({ game, program, stage, camera, renderer, scene, tv, toBroadcastFrame, input, encyclopedia: book, loop, readyAt, gather: typeof gather === 'undefined' ? null : gather })
  })
  ${spot}`)
  },
}

/** root のゲームを開き、番組の準備が済むまで待つ。query は URL に付ける文字（'?profile' など）。run は page.js の関数を呼び、返り値を受け取る。 */
export async function openGame(root = ROOT, query = '') {
  const server = await createServer({
    configFile: false,
    root,
    base: './',
    cacheDir: join(ROOT, `node_modules/.vite-verify${root === ROOT ? '' : '-base'}`),
    logLevel: 'error',
    server: { host: '127.0.0.1', port: PORT, strictPort: true, hmr: false, watch: null, fs: { strict: false } },
    plugins: [verify],
  })
  await server.listen()
  const profile = mkdtempSync(join(tmpdir(), 'news-horror-verify-'))
  const browser = spawn(findBrowser(), [
    '--headless=new', `--user-data-dir=${profile}`, `--remote-debugging-port=${DEBUG_PORT}`, '--enable-unsafe-webgpu',
    '--window-size=1920,1080', '--force-device-scale-factor=1', '--no-first-run', '--mute-audio', `http://127.0.0.1:${PORT}/${query}`,
  ], { stdio: 'ignore' })
  const closed = new Promise((done) => browser.once('close', done))
  let errors = 0
  const close = async () => {
    browser.kill()
    await closed
    await server.close()
    await remove(profile)
  }
  try {
    let tab
    for (let i = 0; i < 60 && !tab; i++) {
      await sleep(300)
      // 開き終わるまでは、つながらない
      tab = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`).then((response) => response.json()).then((tabs) => tabs.find(({ type, url }) => type === 'page' && url.includes(`:${PORT}`)), () => undefined)
    }
    if (!tab) throw new Error('ブラウザが開かない')
    const socket = new WebSocket(tab.webSocketDebuggerUrl)
    await new Promise((done, failed) => {
      socket.onopen = done
      socket.onerror = () => failed(new Error('ブラウザにつながらない'))
    })
    const waiting = new Map()
    let sent = 0
    socket.onmessage = ({ data }) => {
      const { id, method, params, result, error } = JSON.parse(data)
      if (id) {
        waiting.get(id)?.(error ? { failure: error.message } : result)
        waiting.delete(id)
      } else if (method === 'Runtime.exceptionThrown' || (method === 'Runtime.consoleAPICalled' && params.type === 'error')) {
        errors += 1
        console.error('  ERR', method === 'Runtime.exceptionThrown' ? params.exceptionDetails.exception?.description : params.args.map((arg) => arg.value ?? arg.description).join(' '))
      } else if (method === 'Runtime.consoleAPICalled' && params.args[0]?.value === '[verify]') console.log(params.args[1].value)
      else if (method === 'Runtime.consoleAPICalled' && params.type === 'warning' && String(params.args[0]?.value).startsWith('図鑑')) console.warn('  警告', params.args.map((arg) => arg.value ?? arg.description).join(' '))
      else if (method === 'Runtime.consoleAPICalled' && String(params.args[0]?.value).startsWith('[profile]')) console.log(params.args[0].value)
    }
    const send = (method, params = {}) => new Promise((done, failed) => {
      const id = ++sent
      const limit = setTimeout(() => failed(new Error(`${LIMIT_SECONDS}秒待っても終わらない: ${method}`)), LIMIT_SECONDS * 1000)
      waiting.set(id, (result) => {
        clearTimeout(limit)
        if (result.failure) failed(new Error(result.failure))
        else done(result)
      })
      socket.send(JSON.stringify({ id, method, params }))
    })
    const evaluate = async (expression) => {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
      return result.value
    }
    await send('Runtime.enable')
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
    for (let i = 0; !(await evaluate('!!globalThis.__verify')); i++) {
      if (i > 200) throw new Error('ゲームが始まらない')
      await sleep(200)
    }
    return {
      run: (name, ...args) => evaluate(`__verify.then((page) => page[${JSON.stringify(name)}](...${JSON.stringify(args)}))`),
      async click(x, y) {
        for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
      },
      errors: () => errors,
      close,
    }
  } catch (error) {
    await close()
    throw error
  }
}
