// 帰り道を、コンビニの前から自室まで実際に歩き、途中の写真を撮る（約1分）。使い方:
//   node tools/verify/walk.mjs <写真を置くフォルダ> [look|draw|retry|room|wreck|traces1|traces2|strike|ambush]
// look を付けると歩かず、決めた所からの眺めだけを撮る。draw は、地点ごとの1枚の重さを測る。retry は、ゲームオーバーの後に、その日のコンビニの前から始まるかを確かめる。room は、帰り道を飛ばして、部屋に入ってから放送までを確かめる。wreck は、物が飛び散った後の部屋に帰ったとき。
// strike は、帰り道で待つもの（環境変数 IDS）に捕まった場面を、コマ送りで撮る。ambush は、実際に歩いて、捕まる歩き方では死に、避ける歩き方では帰れることを、1つずつ確かめる（1つ約2分。環境変数 NIGHTS=2 で、二夜明けた道）。
// traces1 と traces2 は、跡の残る異変（環境変数 IDS。書かなければ ANM-50 と 93）を見逃してから、一夜・二夜明けた帰り道を歩く。look と draw では、環境変数 TRACES に '{"ANM-50":1,"ANM-93":1}' のように書くと、跡のある道になる。
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { openGame } from './game.mjs'

const [out, mode = 'walk'] = process.argv.slice(2)
if (!out) {
  console.error('使い方: node tools/verify/walk.mjs <写真を置くフォルダ> [look|draw|retry|room|wreck|traces1|traces2|strike|ambush]')
  process.exit(1)
}
mkdirSync(out, { recursive: true })

/** 見逃したことにする異変。環境変数 IDS に 'ANM-33,ANM-60' のように書くと、選べる */
const TRACED = (process.env.IDS ?? 'ANM-50,ANM-93').split(',')
/** 帰り道で待つものごとの、捕まる歩き方と、避ける歩き方（道順の一部を差し替える）。trace は、跡として道に残るものか */
const until = (path, name) => path.slice(0, path.findIndex(([leg]) => leg === name) + 1)
const follow = async (game, legs) => {
  for (const [, x, z] of legs) await game.run('walkTo', x, z)
}
/** 見逃してから眠った回数（1か2）。跡の死だけ、2でも待っている */
const NIGHTS = Number(process.env.NIGHTS ?? 1)
const AMBUSHES = {
  'ANM-38': { live: {}, die: async (game, path) => { await follow(game, until(path, 'branch')); await game.run('face', 2, 32, 0) } },
  'ANM-45': { live: { road: [['road', -27, 2], ['road2', -3, 2]] }, die: (game) => follow(game, [['road', -24, 0], ['road2', 0, 0]]) },
  'ANM-91': { live: { branch: [['far', 12, 33.1], ['branch', 22, 33.1]] }, die: (game, path) => follow(game, until(path, 'branch')) },
  'ANM-88': { live: {}, die: async (game, path) => { await follow(game, [...until(path, 'lane'), ['road', 44, 42]]); await game.run('face', 44, 60, 0.7); await game.run('wait', 0.3) } },
  'ANM-47': { trace: true, live: { houses: [['side', 42.3, 42], ['houses', 42.3, 59]], yard: [['verge', 50, 61.1], ['yard', 70, 61.1]] }, die: (game, path) => follow(game, [...until(path, 'lane'), ...(NIGHTS === 1 ? [['rails', 44, 56]] : [['corner', 44, 63], ['rails', 66, 63]])]) },
  'ANM-87': { trace: true, live: { houses: [['side', 43.2, 43], ['houses', 43.2, 50]] }, die: (game, path) => follow(game, [...until(path, 'lane'), ['rift', 45.6, 46]]) },
  'ANM-33': { trace: true, live: {}, die: (game, path) => follow(game, [...until(path, 'crossing'), ['post', -2.5, 6.6]]) },
  'ANM-35': { trace: true, live: {}, die: async (game, path) => { await follow(game, [...until(path, 'lane'), ['road', 44, 41]]); for (let i = 0; i < 30 && (await game.run('whereabouts')).phase === 'walking'; i++) await game.run('face', 41.3, 48.5, 0.15) } },
}
// 眺めと重さだけなら、番組の準備を待たない
const game = await openGame(undefined, mode === 'look' || mode === 'draw' || mode === 'strike' ? '?way' : '')
let failed = false
const check = (label, passed) => {
  failed ||= !passed
  console.log(`${passed ? '○' : '×'} ${label}`)
}
/** 部屋を歩いて弁当を置き、椅子に座って、放送が始まるまで */
const settle = async (name) => {
  await game.run('untilPhase', 'indoors')
  await game.run('wait', 0.5)
  await shoot(`${name}_0`)
  const before = await game.evaluate('__pipelines')
  await game.run('wait', 1.2)
  await shoot(`${name}_1`)
  await game.run('wait', 0.8)
  await game.run('face', 0, 0.62, -0.5)
  await shoot(`${name}_1b`)
  await game.run('face', 0.5, 9, 0.1)
  await shoot(`${name}_1c`)
  await game.run('wait', 0.4)
  const legs = [await game.run('walkTo', 0.7, -0.5, 0.2)]
  await game.run('face', 0.78, -1.13, -0.6)
  await shoot(`${name}_2`)
  check(`弁当を置ける（${(await game.run('whereabouts')).prompt}）`, (await game.run('whereabouts')).prompt.startsWith('弁当を置く'))
  await game.run('press')
  for (const [i, seconds] of [0.55, 0.55, 0.55, 0.45].entries()) {
    await game.run('wait', seconds)
    await shoot(`${name}_3${'abcd'[i]}`)
  }
  await game.run('wait', 0.8)
  await game.run('face', 0.78, -1.13, -0.6)
  await shoot(`${name}_3e`)
  await game.run('wait', 0.4)
  legs.push(await game.run('walkTo', 0.5, -0.2, 0.2))
  await game.run('face', 0, 0.62, -0.6)
  await shoot(`${name}_4`)
  check(`椅子に座れる（${(await game.run('whereabouts')).prompt}）`, (await game.run('whereabouts')).prompt.startsWith('座る'))
  await game.run('press')
  for (const [i, seconds] of [0.5, 0.6, 1.1, 1.2, 1.1].entries()) {
    await game.run('wait', seconds)
    await shoot(`${name}_5${'abcde'[i]}`)
  }
  await game.run('untilPhase', 'airing')
  await game.run('wait', 0.5)
  await shoot(`${name}_6`)
  check('座ると、放送が始まる', (await game.run('whereabouts')).phase === 'airing')
  const added = (await game.evaluate('__pipelines')) - before
  check(`部屋の中で作られたパイプライン ${added}`, added === 0)
  console.log(`部屋の、いちばん長い引っかかり ${Math.max(...legs.map(({ longest }) => longest)).toFixed(0)}ms`)
}
const shoot = (name) => game.shoot(join(out, `${name}.jpg`))
try {
  await game.run('wait', 0)
  const { texture } = await game.evaluate('__gpuBytes')
  console.log(`準備が済むまで ${await game.run('readySeconds')}秒・GPU のテクスチャ 約${Math.round(texture / 1e6)}MB`)
  const plan = await game.evaluate(`import('/src/scene/wayHome.ts').then(({ WAY_HOME: { areas, path } }) => ({ areas, path }))`)
  if (process.env.TRACES) await game.run('layTraces', JSON.parse(process.env.TRACES))
  if (mode === 'strike') {
    await game.evaluate(`document.head.insertAdjacentHTML('beforeend', '<style>body * { visibility: hidden !important } canvas { visibility: visible !important }</style>')`)
    const { endings, lines } = await game.evaluate(`import('/src/anomaly/escalation.ts').then(({ AMBUSH_ENDINGS, TIMELINE }) => ({ endings: AMBUSH_ENDINGS, lines: TIMELINE }))`)
    for (const id of process.env.IDS ? TRACED : Object.keys(AMBUSHES)) {
      const stops = await game.run('layTraces', AMBUSHES[id].trace ? { [id]: 1 } : {}, id)
      const stand = process.env.VIEWS ? JSON.parse(process.env.VIEWS) : stops.find(({ struck }) => struck !== undefined)
      const { blackout } = lines[endings[id]]
      for (let i = 0; i < 9; i++) {
        await game.run('lookOnWay', { ...stand, struck: Number(((blackout * (i + 0.4)) / 8.6).toFixed(3)) })
        await shoot(`${id}_${i}`)
      }
    }
  } else if (mode === 'ambush') {
    for (const id of process.env.IDS ? TRACED : Object.keys(AMBUSHES)) {
      const { die, live } = AMBUSHES[id]
      const before = await game.evaluate('__pipelines')
      await game.run('wakeWithTraces', [id], NIGHTS)
      await game.run('beginWalk', '')
      const ready = await game.evaluate('__pipelines')
      await die(game, plan.path)
      await game.run('untilPhase', 'dying')
      const late = (await game.evaluate('__pipelines')) - ready
      check(`${id} 捕まるまでに作られたパイプライン ${late}`, late === 0)
      await game.run('wait', 0.5)
      await shoot(`${id}_die_0`)
      await game.run('untilPhase', 'gameover')
      await game.run('wait', 0.3)
      await shoot(`${id}_die_1`)
      check(`${id} 誤ると捕まる（${(await game.run('whereabouts')).ending}）`, (await game.run('whereabouts')).ending?.startsWith('road') ?? false)
      await game.evaluate(`[...document.querySelectorAll('button')].find((button) => button.offsetParent && button.textContent.includes('やり直'))?.click()`)
      await game.run('beginWalk', '')
      check(`${id} コンビニの前から、やり直せる`, (await game.run('whereabouts')).distance === 0)
      const made = await game.evaluate('__pipelines')
      for (const [name, x, z] of plan.path.flatMap((leg) => live[leg[0]] ?? [leg])) {
        await game.run('walkTo', x, z)
        if ((await game.run('whereabouts')).phase !== 'walking') break
        await shoot(`${id}_live_${name}`)
      }
      const { phase } = await game.run('whereabouts')
      check(`${id} 避ければ帰れる（${phase}）`, phase === 'home' || phase === 'indoors')
      const added = (await game.evaluate('__pipelines')) - made
      check(`${id} 歩いている間に作られたパイプライン ${added}（日の準備を含めて ${made - before}）`, added === 0)
    }
  } else if (mode === 'draw') for (const line of await game.run('measureWay')) console.log(line)
  else if (mode === 'room' || mode === 'wreck') {
    await game.run('enterRoom', mode === 'wreck')
    await settle(mode)
  } else if (mode === 'retry') {
    await game.run('start')
    console.log(await game.run('leave', 'ANM-78'))
    await shoot('retry_0')
    await game.evaluate(`[...document.querySelectorAll('button')].find((button) => button.offsetParent && button.textContent.includes('やり直'))?.click()`)
    await game.run('beginWalk', '')
    const { x, z, distance } = await game.run('whereabouts')
    check(`やり直しが、コンビニの前から始まる（${x.toFixed(1)}, ${z.toFixed(1)}）`, z > 2 && distance === 0)
    await game.run('wait', 3)
    await shoot('retry_1')
  } else if (mode === 'look') {
    await game.evaluate(`document.head.insertAdjacentHTML('beforeend', '<style>body * { visibility: hidden !important } canvas { visibility: visible !important }</style>')`)
    const views = process.env.VIEWS ? JSON.parse(process.env.VIEWS) : { 0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7 }
    for (const [name, pose] of Object.entries(views)) {
      await game.run('lookOnWay', pose)
      await shoot(`look_${name}`)
    }
    if (process.env.VIEWS) process.exit(await game.close())
    const { looked, found } = await game.run('findClips', plan.areas)
    console.log(`歩ける所の端 ${looked}か所のうち、物が目の前（24cm 以内）に来る所: ${found.length}`, found.slice(0, 12).join(' / '))
  } else {
    if (mode.startsWith('traces')) await game.run('wakeWithTraces', TRACED, Number(mode.slice(6)))
    await game.run('beginWalk', ...(mode === 'walk' ? [] : ['']))
    await game.run('wait', 0.4)
    await shoot('00_bag')
    await game.run('wait', 3.2)
    await shoot('01_store')
    const total = { seconds: 0, longest: 0, slow: 0, frames: 0, added: 0 }
    // 曲がり角・灯荘の前・階段・2階の廊下・自室のドアの前を、順にたどる
    // 道が抜け落ちていれば、残った端を通る。同じ道を繰り返す跡なら、もう1周する
    const [night, holed] = [Number(mode.slice(6)), mode.startsWith('traces') && TRACED.includes('ANM-40')]
    const around = !holed ? {} : night === 1 ? { houses: [['edge', 42.35, 45], ['houses', 42.35, 52.4]] } : { yard: [['edge', 60, 61.35], ['past', 68, 61.35], ['yard', 72.75, 62.4]] }
    const once = plan.path.flatMap((leg) => around[leg[0]] ?? [leg])
    const route = mode.startsWith('traces') && TRACED.includes('ANM-19') ? [...once, ['again', -30, 0], ...once.map(([name, ...at]) => [`${name}_2`, ...at])] : once
    for (const [i, [name, x, z]] of route.entries()) {
      const leg = await game.run('walkTo', x, z)
      for (const key of Object.keys(total)) total[key] = key === 'longest' ? Math.max(total[key], leg[key]) : total[key] + leg[key]
      if (leg.phase === 'walking') await game.run('wait', 0.3)
      if (route !== once && name === 'door') await game.run('wait', 4)
      await shoot(`${String(i + 2).padStart(2, '0')}_${name}`)
      // 通り過ぎてから振り返ると、人の列がこちらを向いている
      const back = { traces1: { turn: [1.5, 20] }, traces2: { yard: [64, 64.4] } }[mode]?.[name]
      if (back) {
        await game.run('face', ...back, 0)
        await shoot(`${String(i + 2).padStart(2, '0')}_${name}_back`)
      }
    }
    const { phase, distance } = await game.run('whereabouts')
    check(`自室のドアに着く（${distance.toFixed(0)}m・急いで ${total.seconds.toFixed(0)}秒）`, phase === 'home' || phase === 'indoors')
    console.log(`いちばん長い引っかかり ${total.longest.toFixed(0)}ms・34ms を超えた枚数 ${total.slow}/${total.frames}`)
    check(`歩いている間に作られたパイプライン ${total.added}`, total.added === 0)
    await settle('99')
  }
  check('エラーなし', game.errors() === 0)
} finally {
  await game.close()
}
process.exit(failed ? 1 : 0)
