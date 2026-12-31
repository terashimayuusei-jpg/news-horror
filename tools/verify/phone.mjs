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
  // 描画の初期化が遅い回は、タイトルのボタンがまだ出ていない
  for (let i = 0; i < 60 && !(await game.evaluate(`document.querySelector('.hud-actions button') !== null`)); i++) await new Promise((done) => setTimeout(done, 500))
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
  await tapButton('はじめる')
  await game.run('beginWalk', '')
  // 左の輪で歩き、右で見回す。横に持っても、縦に持っても、同じ向きに動く
  await game.run('wait', 3.4)
  for (const turned of [false, true]) {
    await game.hold(turned)
    const turn = turned ? upright : (at) => at
    const from = await game.run('whereabouts')
    // コンビニの前は、道の向かいまで約5m しかない。横持ちで前へ進み、縦持ちで同じ所まで下がる
    const [begin, end] = turned ? [200, 270] : [270, 200]
    await game.press(turn([150, begin]), turn([150, end]), 1.5)
    const ahead = await game.run('whereabouts')
    const went = (from.z - ahead.z) * (turned ? -1 : 1)
    check(`${turned ? '縦持ちで、左の輪を下へ引くと後ろへ下がる' : '横持ちで、左の輪を上へ引くと前へ進む'}（${went.toFixed(1)}m）`, went > 1.5 && Math.abs(ahead.x - from.x) < 0.4)
    await game.touch(turn([600, 200]), turn([660, 200]))
    const looked = await game.run('whereabouts')
    check(`${turned ? '縦' : '横'}持ちで、右側を引くと見回せる（${(looked.yaw - ahead.yaw).toFixed(2)}）`, Math.abs(looked.yaw - ahead.yaw) > 0.1 && Math.abs(looked.z - ahead.z) < 0.4)
    await shoot(turned ? 'walk-upright' : 'walk')
    await game.touch(turn([660, 200]), turn([600, 200]))
  }
  // 部屋に入り、机まで歩いて弁当を置き、椅子に座る
  await game.hold(false)
  await game.run('enterRoom')
  await game.run('wait', 1.8)
  await shoot('room')
  await game.press([150, 270], [150, 200], 2.2)
  await shoot('room-table')
  await tapButton('弁当を置く')
  await game.run('wait', 2.6)
  await game.press([150, 230], [150, 290], 0.5)
  await shoot('room-chair')
  await tapButton('座る')
  await game.run('wait', 1)
  check('部屋の中で、ボタンを押して弁当を置き、椅子に座れる', (await game.run('whereabouts')).phase === 'seated')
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
