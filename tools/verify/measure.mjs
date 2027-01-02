// 読み込みと描画の負荷を測る。使い方:
//   node tools/verify/measure.mjs load [--base <コミット>]        番組の準備が済むまでの秒数
//   node tools/verify/measure.mjs profile                         準備の内訳（段階ごとに GPU を待つので、普段より遅い）
//   node tools/verify/measure.mjs draw [絞り込み] [--base <コミット>]  1枚の重さ（GPU の ms）。絞り込みは正規表現
//   node tools/verify/measure.mjs pipelines [絞り込み]           準備の後に作られるパイプライン（0が正しい）。全部だと2分を超えるので、ID で分ける
//   node tools/verify/measure.mjs outcomes [絞り込み]            怪異と結末を1つずつ準備しては流し、足りないパイプラインを数える。reverse か reverse:絞り込み で逆の順
//   node tools/verify/measure.mjs days                            三日間とやり直しの、日替わりの待ちとパイプライン
// draw の場面の名前: ニュースの ID と番号（NRM-25_1 など）・異変の ID と番号（ANM-70_1）・残る怪異（haunt-footprints）・結末（end-drainHair_0.9）。
// --base を付けると「前・後・後・前」の順に測る。値は回によって1〜2割揺れる。ほかのアプリや撮影と重ねない。
import { checkout, openGame, ROOT } from './game.mjs'

const args = process.argv.slice(2)
const baseAt = args.indexOf('--base')
const [commit] = baseAt < 0 ? [] : args.splice(baseAt, 2).slice(1)
const [mode, filter = ''] = args
if (!['load', 'profile', 'draw', 'pipelines', 'outcomes', 'days'].includes(mode) || (baseAt >= 0 && !commit)) {
  console.error('使い方: node tools/verify/measure.mjs <load|profile|draw|pipelines|outcomes|days> [絞り込み] [--base <コミット>]')
  process.exit(1)
}

const base = commit ? checkout(commit) : null
let failed = false
try {
  for (const [name, root] of base ? [['前', base.root], ['後', ROOT], ['後', ROOT], ['前', base.root]] : [['いま', ROOT]]) {
    const game = await openGame(root, mode === 'profile' ? '?profile' : mode === 'load' ? '?same' : '')
    try {
      console.log(`[${name}] 準備が済むまで ${await game.run('readySeconds')}秒`)
      if (mode === 'draw') for (const line of await game.run('measureDraw', filter)) console.log(`[${name}] ${line}`)
      const counters = { pipelines: 'countPipelines', outcomes: 'countOutcomes', days: 'playDays' }
      if (mode in counters) {
        const added = await game.run(counters[mode], filter)
        console.log(`放送中に作られたパイプライン: ${added}`)
        failed ||= added > 0
      }
      failed ||= game.errors() > 0
    } finally {
      await game.close()
    }
  }
} finally {
  await base?.dispose()
}
process.exit(failed ? 1 : 0)
