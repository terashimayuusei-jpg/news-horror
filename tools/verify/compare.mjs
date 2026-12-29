// 2回の撮影を画素で見比べ、変わった写真を大きい順に出す。使い方:
//   node tools/verify/compare.mjs <前の名前> <後の名前> [区分]
// 名前は tools/capture/out/ の中のもの。「中央」は、見出しと字幕を除いた範囲。文字だけの違いなら0になる。
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findBrowser, ROOT } from './game.mjs'

const OUT = join(ROOT, 'tools/capture/out')
const [before, after, only] = process.argv.slice(2)
const roots = [before, after].map((name) => name && join(OUT, name))
if (!roots.every((root) => root && existsSync(root))) {
  console.error(`使い方: node tools/verify/compare.mjs <前の名前> <後の名前> [区分]（${OUT} にある名前）`)
  process.exit(1)
}
const [old, now] = roots.map((root) => new Set(readdirSync(root, { recursive: true }).map((file) => file.replaceAll('\\', '/')).filter((file) => file.endsWith('.jpg') && (!only || file.startsWith(`${only}/`)))))
const shared = [...old].filter((file) => now.has(file))
console.log(`共通 ${shared.length}枚・前だけ ${old.size - shared.length}枚・後だけ ${now.size - shared.length}枚`)
if (shared.length === 0) process.exit(1)

/** ブラウザの中で動く。1枚ずつ読み込み、8段階を超えて違う画素の割合を出す */
const inPage = async (files) => {
  const pixels = async (side, file) => {
    const image = await createImageBitmap(await (await fetch(`/${side}/${file}`)).blob())
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true })
    context.drawImage(image, 0, 0)
    return context.getImageData(0, 0, image.width, image.height)
  }
  const rows = []
  const queue = [...files]
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const [a, b] = await Promise.all([pixels(0, file), pixels(1, file)])
      let [changed, middle, largest] = [0, 0, 0]
      for (let i = 0; i < a.data.length; i += 4) {
        const gap = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]))
        largest = Math.max(largest, gap)
        if (gap <= 8) continue
        changed += 1
        const y = i / 4 / a.width / a.height
        if (y > 0.2 && y < 0.8) middle += 1
      }
      rows.push({ file, changed: changed / (a.width * a.height), middle: middle / (a.width * a.height), largest })
    }
  }))
  await fetch('/done', { method: 'POST', body: JSON.stringify(rows) })
}

let settle
const finished = new Promise((done) => (settle = done))
const server = createServer(async (request, response) => {
  const path = decodeURIComponent(request.url.slice(1))
  if (path === '') {
    response.setHeader('content-type', 'text/html; charset=utf-8')
    response.end(`<script>(${inPage})(${JSON.stringify(shared)}).catch((error) => fetch('/done', { method: 'POST', body: JSON.stringify(String(error)) }))</script>`)
  } else if (path === 'done') {
    const parts = []
    for await (const part of request) parts.push(part)
    response.end()
    settle(JSON.parse(Buffer.concat(parts)))
  } else {
    const file = path.slice(2)
    const known = /^[01]\//.test(path) && shared.includes(file)
    response.statusCode = known ? 200 : 404
    response.end(known ? readFileSync(join(roots[Number(path[0])], file)) : undefined)
  }
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const profile = mkdtempSync(join(tmpdir(), 'news-horror-compare-'))
const browser = spawn(findBrowser(), ['--headless=new', `--user-data-dir=${profile}`, '--no-first-run', `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore' })
const closed = new Promise((done) => browser.once('close', done))
const limit = setTimeout(() => settle('時間切れ'), 240_000)
const rows = await finished
clearTimeout(limit)
browser.kill()
await closed
server.closeAllConnections()
server.close()
await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch((error) => console.warn(`一時フォルダを消せなかった: ${error.message}`))
if (!Array.isArray(rows)) {
  console.error(`失敗: ${rows}`)
  process.exit(1)
}
const changed = rows.filter(({ largest }) => largest > 0).sort((a, b) => b.middle - a.middle || b.changed - a.changed)
console.log(`画素まで一致 ${rows.length - changed.length}枚`)
for (const { file, changed: share, middle, largest } of changed.slice(0, 40)) console.log(`${file.padEnd(36)} 全体 ${(share * 100).toFixed(2)}%  中央 ${(middle * 100).toFixed(2)}%  最大 ${largest}`)
if (changed.length > 40) console.log(`ほか ${changed.length - 40}枚`)
