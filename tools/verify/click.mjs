// 異変を実際にクリックし、放置もして、判定・図鑑の記録・エラーを確かめる。使い方:
//   node tools/verify/click.mjs ANM-69,ANM-70
//   node tools/verify/click.mjs ANM-69,ANM-70 only   … 放置は流さず、クリックだけを確かめる
import { openGame } from './game.mjs'

const ids = process.argv[2]?.split(',') ?? []
if (ids.length === 0) {
  console.error('使い方: node tools/verify/click.mjs <異変の ID をカンマ区切りで>')
  process.exit(1)
}

const game = await openGame()
let failed = false
const check = (label, passed) => {
  failed ||= !passed
  return `${label}${passed ? '○' : '×'}`
}
try {
  await game.run('start')
  for (const id of ids) {
    // 映像の異変は、差し込み映像の間は指摘できないため、現場が映っている瞬間を待つ
    const spots = await game.run('present', id)
    let miss = null
    if (spots.off) {
      await game.click(...spots.off)
      miss = await game.run('tally')
    }
    const { on, share } = await game.run('aim')
    const before = await game.run('tally')
    await game.click(...on)
    let after = await game.run('tally', id)
    const { checking } = after
    // 写真の変換は別のスレッドで進み、まれに数秒かかる
    for (let i = 0; i < 9 && !after.photo; i++) {
      await game.run('wait', 0.4)
      after = await game.run('tally', id)
    }
    console.log(id, `範囲 ${(share * 100).toFixed(1)}%`, miss ? check('外は誤指摘', miss.mistakes === 1) : '外の点なし', check('確認中', checking && (miss?.checking ?? true)), check('上は正解', after.corrects === before.corrects + 1), check('図鑑の写真', after.photo))
  }
  if (process.argv[3] !== 'only') for (const id of ids) console.log(id, '放置 →', await game.run('leave', id))
  console.log(check('エラーなし', game.errors() === 0))
} finally {
  await game.close()
}
process.exit(failed ? 1 : 0)
