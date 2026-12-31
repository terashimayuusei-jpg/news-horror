// スマートフォンの表示で開き、タップ・見回し・縦持ちを確かめて、画面を撮る。使い方:
//   node tools/verify/phone.mjs <写真を置くフォルダ> [異変の ID] [webgl]
// webgl を付けると、WebGPU のない端末として開く。実機の速さやメモリの上限は、ここでは確かめられない。
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { openGame, ROOT } from './game.mjs'

const [out, id = 'ANM-68', webgl] = process.argv.slice(2)
if (!out) {
  console.error('使い方: node tools/verify/phone.mjs <写真を置くフォルダ> [異変の ID] [webgl]')
  process.exit(1)
}
mkdirSync(out, { recursive: true })

const game = await openGame(ROOT, webgl ? '?webgl' : '', true)
let failed = false
const check = (label, passed) => {
  failed ||= !passed
  console.log(`${passed ? '○' : '×'} ${label}`)
}
const shoot = (name) => game.shoot(join(out, `${name}.jpg`))
/** 横向きの画面の座標を、縦に持ったときの座標に直す */
const upright = ([x, y]) => [390 - y, x]
const tapButton = async (text) => {
  const at = await game.evaluate(`(() => { const box = [...document.querySelectorAll('button')].find((button) => button.textContent.startsWith(${JSON.stringify(text)})).getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2] })()`)
  await game.touch(at)
  await game.run('wait', 0.6)
}
try {
  check('スマートフォンとして開く', await game.evaluate(`document.documentElement.hasAttribute('data-phone')`))
  await shoot('title')
  await tapButton('異変の図鑑')
  await shoot('book')
  await tapButton('戻る')
  await game.hold(true)
  await shoot('title-upright')
  await game.hold(false)
  // 準備が済むまで、ここで待つ
  await game.run('wait', 0)
  const { texture, buffer } = await game.evaluate('__gpuBytes')
  console.log(`準備が済むまで ${await game.run('readySeconds')}秒・GPU のテクスチャ 約${Math.round(texture / 1e6)}MB・形など 約${Math.round(buffer / 1e6)}MB`)
  const kinds = Object.entries(await game.evaluate('__gpuKinds')).sort(([, a], [, b]) => b - a).slice(0, 20)
  console.log(kinds.map(([kind, bytes]) => `  ${Math.round(bytes / 1e6)}MB ${kind}`).join('\n'))
  if (process.env.ONLY_MEMORY) process.exit(await game.close())
  await tapButton('ニュースを観る')
  await game.run('start')
  for (const turned of [false, true]) {
    await game.hold(turned)
    await game.run('present', id)
    await game.run('wait', 1.5)
    if (!turned) await shoot('found')
    const { on } = await game.run('aim')
    const before = await game.run('tally')
    await game.touch(turned ? upright(on) : on)
    await game.run('wait', 0.3)
    await shoot(turned ? 'air-upright' : 'air')
    check(`${turned ? '縦' : '横'}持ちのタップで、異変を指摘できる`, (await game.run('tally')).corrects === before.corrects + 1)
  }
  await game.hold(false)
  const still = await game.run('tally')
  await game.touch([600, 300], [250, 200])
  await game.run('wait', 1)
  const moved = await game.run('tally')
  check('指で引いても、指摘にならない', moved.corrects === still.corrects && moved.mistakes === still.mistakes)
  await shoot('looked')
  await game.evaluate(`{ const panel = document.querySelector('.debug-panel'); panel.style.display = ''; panel.open = true; panel.querySelectorAll('details')[2].open = true }`)
  await shoot('panel')
  check('エラーなし', game.errors() === 0)
} finally {
  await game.close()
}
process.exit(failed ? 1 : 0)
