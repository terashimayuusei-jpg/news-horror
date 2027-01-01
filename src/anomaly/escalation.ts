import { clamp01, smooth } from '../broadcast/kit.ts'
import { pulseBeats } from '../broadcast/models/pulse.ts'
import { TICKER_ITEMS } from '../broadcast/newsFeed.ts'
import type { Signal, Ticker } from '../broadcast/tvCanvas.ts'
import type { GameState, Miss } from '../core/gameState.ts'
import { type ErodeOutcome, type FatalEnding, type HauntId, type Outcome, type RoadEnding, type StagedEnding, type WorldOmen, type WorldOutcome, isYardEvent, type YardEvent } from './anomalies.ts'

/** 失敗の種類。fatal 系は異変ごとに決まり、残りは誤指摘と侵食の上限到達。 */
export type Ending = FatalEnding | RoadEnding | 'mistakes' | 'erosion'

/** 演出の時刻（秒）。映像・効果音・字幕がこの値を参照する。 */
export const TIMELINE = {
  windowIntruder: {
    /** 窓を叩く時刻 */
    bangs: [0.2, 0.75, 1.25],
    glance: 0.35,
    /** 窓を破って落ち、床を転がって目の前で止まる */
    shatter: 1.9,
    land: 2.35,
    settle: 3.3,
    message: 3.3,
    messageEnd: 5,
    /** 部屋が明滅するなか、近づきながら立ち上がる */
    rise: 3.9,
    stand: 7.6,
    /** 立ちきって明かりが落ち着き、顔がこちらを捉える */
    aware: 7.9,
    lunge: 8.75,
    blackout: 9.4,
    end: 10.8,
  },
  windowPeeper: {
    /** ガラスを叩く時刻。二度目は姿が見えている */
    knocks: [0.5, 0.86, 1.22, 3.5, 3.78, 4.06],
    message: 0.9,
    messageEnd: 3.6,
    glance: 1.1,
    /** 明かりが途切れた一瞬の後、窓の外に立っている */
    flicker: 2.3,
    appear: 2.55,
    /** ガラスに顔を押し付け、口を開く */
    press: 4.5,
    blackout: 7.2,
    end: 8.6,
  },
  windowFace: {
    message: 1.6,
    messageEnd: 4.2,
    glance: 0.5,
    /** 明かりが沈み、暗がりから白い輪郭が浮かぶ */
    dim: 0.9,
    appear: 1.5,
    /** ガラスに顔を押し付け、ひびが走って割れる */
    press: 3.8,
    cracks: [4.6, 5.3, 5.8],
    shatter: 6.3,
    blackout: 7,
    end: 8.2,
  },
  doorKnocker: {
    message: 1.5,
    messageEnd: 4.6,
    /** 番組と同じ3度のノックの後、激しい連打に変わる */
    knocks: [0.4, 0.92, 1.44],
    turn: 1.6,
    pounds: [3, 3.34, 3.66, 3.96, 4.24, 4.5, 4.75, 4.98, 5.2],
    /** 静まり返ってからノブが回り、開く */
    knob: 5.9,
    open: 7.7,
    blackout: 8.2,
    end: 9.6,
  },
  /** 遠方被害・侵食が起きた瞬間の演出（放置直後の数秒間） */
  omen: { flash: 0.7, quake: 0.5, quakeEnd: 3.8 },
  doorVisitor: { creak: 0.2, turn: 0.35, away: 2.9 },
  /** watched: 画面に一文が割り込む間 */
  watched: { show: 0.5, hide: 1.5 },
  /** leak: 水滴の音に気づき、床へ目を落とす間 */
  leak: { look: 0.5, away: 3 },
  /** heatwave: 赤い光が窓を走る時刻 */
  heatwave: { flash: 0.6 },
  /** underBed: 物音のしたベッドへ目を向ける間 */
  underBed: { look: 0.8, away: 3.1 },
  /** poltergeist: 物が浮き上がり、一斉に飛び散って、荒れた形に落ち着くまで */
  poltergeist: { rise: 0.35, slam: 1.75, settle: 2.9 },
  /** mewing: 玄関の外で鳴く時刻と、振り向いて見るドア。爪を立てる音がして、取っ手が少しだけ下がる */
  mewing: { calls: [0.35, 1.75], turn: 0.75, scratches: [2.5, 2.72, 2.9], knob: 2.1, away: 3.2 },
  /** cabbage: 枕に重い物が落ちる時刻・そちらを見る間・葉の間の目が開く時刻 */
  cabbage: { thump: 0.25, look: 0.6, open: 2.1, away: 3.4 },
  /** shelfFace: 棚の奥で音がする時刻・そちらを見る間・暗がりの目が開く時刻 */
  shelfFace: { stir: 0.25, look: 0.55, open: 2, away: 3.4 },
  /** footprints: 壁に最初の足跡が付く時刻と、次の1歩までの間・目で追い終える時刻 */
  footprints: { first: 0.45, every: 0.42, away: 3.5 },
  /** wallHands: 壁の中で音がする時刻・そちらを見る間・手のひらが押し出され始める時刻 */
  wallHands: { knock: 0.25, look: 0.5, push: 0.9, away: 3.6 },
  /** eyeballs: テレビの裏から転がり出す時刻・そちらを見る間・一斉にこちらを向く時刻 */
  eyeballs: { roll: 0.25, look: 0.5, stare: 2.2, away: 3.6 },
  /** slotArm: 郵便受けの蓋が鳴る時刻・振り向く間・腕が鍵へ届くまで・鍵が回る時刻・こちらへ伸びてくる時刻 */
  slotArm: { clack: 0.2, turn: 0.45, reach: 0.95, touch: 2.05, unlock: 2.35, strike: 2.75, away: 3.4 },
  /** bentoFingers: 弁当の中で音がする時刻・そちらを見る間・指が突き出る時刻・1本がこちらを指す時刻 */
  bentoFingers: { stir: 0.25, look: 0.5, rise: 0.95, point: 2.2, away: 3.6 },
  /** foggedWindow: 窓が曇り始める時刻・そちらを見る間・字が書かれる間・手のひらが叩き付けられる時刻 */
  foggedWindow: { breath: 0.2, look: 0.45, write: 0.9, written: 2.6, slam: 2.85, away: 3.6 },
  /** speakerDrum: 水の音がする時刻・そちらを見る間・窓に変わる時刻・回るのが止まって、顔がこちらを見る時刻 */
  speakerDrum: { gurgle: 0.2, look: 0.45, fill: 0.7, stop: 2, stare: 2.7, away: 3.7 },
  /** intercom: 呼び鈴が鳴る時刻・振り向く間・画面が点く時刻・乱れるたびに顔が近づく時刻・口を開ける時刻 */
  intercom: { ring: 0.15, turn: 0.45, lit: 0.5, steps: [1.35, 1.9, 2.35], open: 2.65, away: 3.6 },
  /** curtain: カーテンが動き出す時刻・そちらを見る間・閉まりきる時刻・裏から押される時刻・口を開ける時刻 */
  curtain: { slide: 0.2, look: 0.4, drawn: 1.25, press: 1.5, open: 2.6, away: 3.6 },
  /** airCrack: 空中のひびが伸びる時刻・そちらを見る間・隙間が開き始める時刻・縁に指が掛かる時刻 */
  airCrack: { cracks: [0.25, 0.95, 1.6], look: 0.5, part: 2, grip: 2.75, away: 3.9 },
  /** needleCeiling: 屋根の音が変わる時刻・見上げる間・針の先が出始める時刻・長い1本が目の前まで突き抜ける時刻 */
  needleCeiling: { patter: 0.15, look: 0.5, pierce: 0.95, stab: 2.6, away: 3.7 },
  /** clawWall: 右の壁を見る間と、内側から引っかかれる時刻 */
  clawWall: { look: 0.5, swipes: [0.75, 1.45, 2.05, 2.75], away: 3.9 },
  /** stormRoom: 突風が吹き込んで強まりきる時刻・TV に割り込む文の出る間・収まり始める時刻 */
  stormRoom: { rise: 1.1, show: 1.5, hide: 3.6, fall: 3.5 },
  /** postcards: 初めの1枚が差し込まれる時刻・玄関へ振り向く間・床のはがきを見る時刻・続けて溢れ出す間 */
  postcards: { first: 0.35, turn: 0.6, down: 1.25, burst: [2.5, 3.6], away: 4 },
  /** wallShadows: 電気スタンドが瞬いて影が増える時刻・壁を見る間 */
  wallShadows: { flickers: [0.55, 1.75, 2.8], look: 0.75, away: 3.9 },
  /** 窓の下の道で起きる出来事（YardEvent）: 窓を見る時刻・起きる時刻・目を戻す時刻 */
  yard: { look: 0.3, show: 1, away: 3.1 },
  /** distantBlast: 音のない閃光と、遅れて届く衝撃 / neighborCall: 隣の声がする時刻 / loudspeaker: 住所を読み上げる時刻 */
  distantBlast: { flash: 0.45, shock: 2.3 },
  neighborCall: { look: 0.7, voice: 0.4, away: 3.1 },
  loudspeaker: { chime: 0.2, voice: 1 },
  /** hush: 音が消え始めてから、テレビの音だけが戻るまで */
  hush: { fall: 0.4, back: 2.9 },
  /** mirrorGuest: テレビが消え、画面に映った人に気づき、振り向いて、戻る時刻 */
  mirrorGuest: { off: 0.35, seen: 0.75, turn: 1.7, back: 2.9, on: 3.3 },
  /** waders: 下の道の足音が止まる時刻・窓から見下ろす間・街灯が瞬いて、列が現れ、近づく時刻 */
  waders: { steps: 0.15, halt: 1.75, look: 0.35, flickers: [1.05, 2.35], away: 3.6 },
  /** gnawed: 窓の外の街並みが齧られる時刻（被害が起きてからの秒数） */
  gnawed: [1.2, 34, 71],
  /** flyingTown: 初めの家が、窓の外へ現れる時刻 */
  flyingTown: 0.5,
  /** breathBehind: 背後で息を吐く時刻 */
  breathBehind: { exhale: 0.7 },
  doorIntruder: { message: 3.5, messageEnd: 8.1, turn: 1.9, unlock: 3.5, open: 4.2, enter: 5, lunge: 7.6, blackout: 8.1, end: 9.4 },
  longNeck: {
    message: 1,
    messageEnd: 4.4,
    /** 首の骨が鳴る時刻。そのたびに、目の高さが上がる */
    cracks: [1.1, 1.9, 2.5, 3, 3.4, 3.75, 4.05],
    /** 天井につかえた頭が、垂れながら振り返り、自分の体と首を見る */
    look: 4.4,
    seen: 5.9,
    /** 血が届かなくなり、視界が縁から狭まる */
    faint: 6.9,
    blackout: 9.9,
    end: 11.3,
  },
  wallEyes: {
    message: 1,
    messageEnd: 4,
    /** 壁の模様が流れ始め、目と顔が増えていく */
    crawl: 0.5,
    spread: 2,
    faces: 2.4,
    full: 6,
    /** TV が、こちらに話しかける間 */
    addresses: [
      { show: 1.5, hide: 2.5, text: 'あなたの ことです' },
      { show: 5.6, hide: 6.5, text: '後ろを 見ないで' },
      { show: 7.3, hide: 8.6, text: 'みんな 知っています' },
    ],
    /** 目を逸らした先（左の壁・右の壁）でも、壁が動いている */
    left: 2.8,
    right: 4.2,
    front: 5.5,
    /** 見つめると閉じていた目が、もう閉じなくなる */
    stare: 6.9,
    /** 部屋が縮み、壁が目の前まで膨らむ */
    press: 7.5,
    blackout: 9.7,
    end: 11,
  },
  signWorker: {
    message: 1.6,
    messageEnd: 4.8,
    /** 背後で重機が動き出し、次第に近く、大きくなる */
    engine: 0.2,
    reverse: 1.3,
    tracks: 2.2,
    breaker: 3.4,
    /** 突然すべての音が消え、耳鳴りだけが残る */
    silence: 6.7,
    /** 振り向くと、すぐ後ろで振りかぶっている */
    turn: 7.9,
    swing: 10.5,
    blackout: 10.74,
    end: 12.4,
  },
  lastTrain: {
    message: 1.1,
    messageEnd: 4.1,
    /** 警報機の鳴り始めと間隔。窓の赤い光も、同じ間隔で入れ替わる */
    bell: 0.3,
    bellEvery: 0.43,
    glance: 0.8,
    front: 3,
    /** 前照灯が近づき、警笛が鳴って、壁にひびが入る */
    lights: 2.4,
    horn: 4.3,
    cracks: [4.8, 5.3, 5.65],
    crash: 5.95,
    blackout: 6.5,
    end: 8.4,
  },
  skyFall: {
    message: 0.9,
    messageEnd: 4,
    /** 地鳴りがして、机の物が浮き上がる */
    rumble: 0.3,
    float: 0.9,
    /** 上下が入れ替わって、天井へ落ちる */
    flip: 2.6,
    land: 3.7,
    /** 窓の外も逆さになっている。家が地面から剥がれ、空へ投げ出される */
    glance: 4.1,
    tear: 5.1,
    out: 6.3,
    /** 遠ざかる町を見上げてから、落ちていく先へ向き直る */
    town: 7.7,
    sky: 10.6,
    blackout: 12.4,
    end: 13.8,
  },
  roomFire: {
    message: 1.7,
    messageEnd: 4.7,
    /** マッチを擦り損ねてから、火が点く時刻 */
    strikes: [0.4, 0.95],
    leave: 1.5,
    turn: 1.3,
    /** ドアの下から火が入り、向き直った時には部屋へ回っている */
    ignite: 2.4,
    back: 5.3,
    /** 煙に巻かれ、膝から崩れる */
    sink: 7,
    blackout: 10,
    end: 11.2,
  },
  sealedFace: {
    message: 1,
    messageEnd: 4,
    mouth: 0.4,
    lids: 1.2,
    /** こじ開けようとする時刻。そのたびに、開く幅が狭くなる */
    struggles: [2.4, 3.8, 5],
    sealed: 6.4,
    blackout: 7.8,
    end: 9,
  },
  /** onset: テレビに自分の部屋が映る / lean: 画面へ引き寄せられる / inside: 自分のいる所が、テレビの映像になる / off: 外の誰かが、テレビを消す */
  tvLoop: { message: 0.8, messageEnd: 3.4, onset: 0.5, lean: 1.5, inside: 3.6, off: 9.2, blackout: 9.55, end: 11 },
  drainHair: {
    message: 0.7,
    messageEnd: 3.8,
    /** 目の前へ水が滴る時刻 */
    drips: [0.1, 0.75, 1.2],
    /** 天井から髪が垂れ、顔の高さを越えるまで */
    drop: 1.1,
    hung: 3.2,
    /** 見上げると、天井一面から生えている */
    look: 2.9,
    /** 顔の両側から巻きつき、足が床を離れる */
    wrap: 4.7,
    lift: 5.6,
    /** 何も見えなくなった後、髪が割れて、目の前に顔がある */
    face: 7.7,
    blackout: 8.75,
    end: 10.1,
  },
  heartGrip: {
    message: 0.8,
    messageEnd: 4,
    /** 自分の胸の写真が、1枚ずつ映る時刻。1枚ごとに、手の骨が心臓へ近づき、最後に掴む */
    shots: [0.45, 1.5, 2.4, 3.2],
    /** 握られる時刻。そのたびに脈が飛ぶ */
    squeezes: [3.25, 4.35, 5.55, 6.5, 7.3],
    /** 見下ろすと、胸から指の骨が出てくる */
    look: 4.55,
    burst: 5.2,
    /** 脈が止まる */
    stop: 7.9,
    blackout: 9.6,
    end: 11,
  },
  mannequins: {
    message: 0.9,
    messageEnd: 4,
    /** 部屋の隅で、硬い足が床を打つ時刻 */
    steps: [0.25, 0.95],
    /** 明かりが途切れるたびに、増えて、近づいている */
    near: [2.2, 3.5, 4.6, 5.6],
    flicker: 0.25,
    /** 目の前の1体を見上げると、その首だけが、こちらへ傾く */
    look: 5.65,
    nod: [6.35, 6.75],
    blackout: 7.4,
    end: 8.8,
  },
  flatline: {
    message: 1.1,
    messageEnd: 4.4,
    /** 番組が消え、画面に脈の線が現れる。線は枠を越えて、壁を走り出す */
    onset: 0.5,
    spread: 1.7,
    around: 4,
    /** 線の先を、目で追う */
    glance: 2.7,
    front: 4.5,
    /** onset からの脈。1秒あたりの拍数・1秒ごとに減る拍数・止まるまでの秒数 */
    pulse: { rate: 1.75, slowing: 0.165, stop: 8 },
    /** 脈が止まり、椅子から崩れ落ちる */
    stop: 8.5,
    slump: 9.1,
    fallen: 10.3,
    blackout: 11.8,
    end: 13.2,
  },
  skyEye: {
    message: 0.8,
    messageEnd: 3.8,
    /** 窓の外が、皮膚に覆われて真っ暗になる */
    cover: 0.3,
    glance: 1.3,
    /** まぶたが開き、部屋の中を探して、目が合う */
    open: 2.6,
    wide: 3.7,
    find: 5.1,
    /** ガラスに押し付けられてひびが走り、割れる */
    cracks: [5.8, 6.3, 6.75],
    shatter: 7.3,
    /** 瞳孔が開ききり、引き寄せられる */
    dilate: 7.45,
    blackout: 9.3,
    end: 10.8,
  },
  resuscitation: {
    message: 0.8,
    messageEnd: 3.8,
    /** 心臓が一度だけ強く打って止まり、床へ崩れる */
    arrest: 0.5,
    fall: 1.2,
    fallen: 2.3,
    /** 硬い足音の後、人形たちが左右と頭の側から覗き込む */
    steps: [2.7, 3, 3.3],
    gather: [3.1, 3.5, 4],
    /** 胸を押し始める時刻と、その間隔（1分に110回） */
    press: 4.6,
    every: 0.545,
    /** 押すのをやめ、頭の側の1体が、口元へ降りてくる */
    breath: 8.2,
    sealed: 9.5,
    blackout: 10.2,
    end: 11.6,
  },
  cupboard: {
    message: 0.8,
    messageEnd: 3.6,
    /** 骨が鳴るたびに、体が畳まれていく。明かりが落ち、気づくと戸棚の中にいる */
    cracks: [0.5, 1, 1.35, 1.65],
    dark: 1.9,
    wake: 2.8,
    /** 右の戸が、ひとりでに閉まる */
    slam: 4.3,
    /** 左を向くと、同じように畳まれた人がいる */
    turn: 4.9,
    eyes: 5.7,
    raise: 6.4,
    /** その手が伸びて、残った戸を引いて閉める */
    reach: 7,
    pull: 8.1,
    shut: 9.2,
    blackout: 10.6,
    end: 12,
  },
  darkEyes: {
    message: 0.8,
    messageEnd: 3.7,
    /** 明かりが瞬いて落ち、テレビも消える */
    flicker: 0.35,
    dark: 1.6,
    /** ベッドの奥の隅で目が開き、閉じて、窓の側で開き直す */
    open: 2.7,
    glance: 3,
    shut: 4.7,
    reopen: 5.5,
    follow: 5.8,
    vanish: 7,
    /** どこにも見えない間、辺りを探す。テレビがひとりでに点くと、目の前にいる */
    search: 7.2,
    lit: 9.1,
    stare: 9.75,
    /** 覆いかぶさってくる */
    grab: 10.9,
    blackout: 11.4,
    end: 12.9,
  },
  bearBurst: {
    message: 0.9,
    messageEnd: 4.2,
    /** ドアの隙間から匂いを嗅ぐ時刻。その音に振り向く */
    sniffs: [0.3, 1.25, 2.3],
    turn: 1.6,
    /** 爪でドアを確かめ、やがて体ごとぶつかる */
    scratches: [3.1, 3.65, 4.1],
    slams: [4.95, 5.75, 6.4],
    /** ドアが破れて、頭から突っ込んでくる */
    burst: 7,
    blackout: 9.2,
    end: 10.7,
  },
  // 帰り道で来る死。どれも、気づいた時には目の前にいる。短く断ち切る
  /** mouth は、口が開ききる時刻 */
  roadBeast: { message: 0, messageEnd: 0, mouth: 0.56, blackout: 0.84, end: 2.9 },
  /** up は見上げる時刻、land は足の裏が着く時刻 */
  roadGiant: { message: 0, messageEnd: 0, up: 0.32, land: 1.3, blackout: 1.27, end: 3.4 },
  /** fall は自販機が倒れる時刻、leap は飛びかかる時刻、claw は爪が届く時刻 */
  roadBear: { message: 0, messageEnd: 0, fall: 0.3, leap: 0.34, claw: 0.98, blackout: 1.22, end: 2.9 },
  /** stop は針が目の前で止まる時刻、drive は突き刺さる時刻 */
  roadNeedle: { message: 0, messageEnd: 0, stop: 0.24, drive: 1, blackout: 1.06, end: 2.8 },
  /** turn は振り返る時刻、hit は着く時刻 */
  roadTrain: { message: 0, messageEnd: 0, turn: 0.26, hit: 1.16, blackout: 1.16, end: 3.2 },
  /** grab は腕が掴む時刻 */
  roadRift: { message: 0, messageEnd: 0, grab: 0.26, blackout: 1.35, end: 3.1 },
  roadPost: { message: 0, messageEnd: 0, grab: 0.2, blackout: 1.1, end: 2.9 },
  /** turn は振り返る時刻、close は顔が届く時刻 */
  roadMirror: { message: 0, messageEnd: 0, turn: 0.2, close: 0.95, blackout: 1.2, end: 3 },
  abduction: {
    message: 0.7,
    messageEnd: 4.1,
    /** 唸りに気づいて、天井を見上げる。継ぎ目が開いて、光が漏れる */
    look: 1.7,
    seams: 2,
    /** 屋根が剥がれて吹き飛び、体が浮き、光に飲まれる */
    tear: 4.7,
    lift: 6.1,
    white: 8.6,
    /** 気を失い、船の中で目を開ける */
    faint: 9.1,
    wake: 10.2,
    /** 顔を下ろして左、右と見回し、正面へ戻る */
    left: 12,
    right: 13.4,
    front: 14.7,
    /** 正面の1体が、屈み込んでくる */
    loom: 14.5,
    blackout: 18.4,
    end: 20,
  },
  spiritedAway: {
    message: 0.8,
    messageEnd: 4,
    /** 鈴の鳴る時刻。2度目で振り向き、3度目は、さっきまで見ていたほうから鳴る */
    bells: [0.3, 1.5, 5.6],
    turn: 1.9,
    /** 誰もいない部屋から、テレビへ向き直る */
    back: 6.2,
    /** 目の前に立っていた神が、屈んで覗き込んでくる */
    loom: 6.75,
    face: 7.9,
    blackout: 10.6,
    end: 12.1,
  },
  capybaraFlood: {
    message: 0.7,
    messageEnd: 4.6,
    /** 明かりが途切れるたびに、増えている。初めは1頭で、間は短くなっていく */
    near: [0.4, 2.7, 4.1, 5.2, 6, 6.6, 7.1, 7.5],
    flicker: 0.2,
    /** 窓の外を見て、テレビへ向き直る */
    glance: 4.3,
    back: 6.3,
    /** 隙間がなくなり、山が目の高さを越えて盛り上がる */
    rise: 7.7,
    blackout: 10,
    end: 11.6,
  },
  drowned: {
    message: 0.7,
    messageEnd: 3.8,
    /** 床が濡れ、足元を見る。水かさが増えて、顔を上げる */
    seep: 0.3,
    look: 0.7,
    rise: 2.6,
    /** 電気スタンドが水に浸かって消える */
    lampOut: 4.9,
    /** 体が浮いて、天井との隙間へ運ばれていく */
    float: 5.4,
    /** 隙間がなくなる */
    close: 9,
    blackout: 14,
    end: 15.6,
  },
  airRaid: {
    message: 1,
    messageEnd: 4.2,
    siren: 0.3,
    glance: 1.3,
    /** 遠くの街へ、光が順に落ちる時刻。音は、近い所ほど早く届く */
    impacts: [2.5, 3.7, 4.6],
    booms: [3.5, 4.3, 5],
    /** 最後の1つが、窓の真ん中で動かずに大きくなる */
    incoming: 5.1,
    burst: 7.3,
    /** 耳鳴りの中で、倒れた床から燃える窓を見上げる */
    fallen: 8.1,
    blackout: 10.6,
    end: 12.2,
  },
  /** 青い画面の文が書き換わり、番組へ戻る時刻 */
  blueScreen: { turn: 2.8, end: 6 },
  mistakes: { blackout: 2.6, end: 4 },
  erosion: { blackout: 4, end: 5.4 },
  /** 「○日目」の表示が消え、部屋が見えてくる */
  daybreak: { appear: 3.2, end: 4.6 },
  /** 帰り道の独り言が出ている間 */
  walk: { line: 1, lineEnd: 5.2 },
  /** 鍵を開けて入る。fade から暗くなり、end までに真っ暗になって、部屋の中へ移る */
  home: { unlock: 0.15, fade: 0.5, open: 1.1, dark: 1.3, end: 1.7 },
  /** 部屋の中を歩く。背中でドアが閉まって暗くなり、人の動きで玄関の灯が点く（light）。line は独り言 */
  indoors: { clear: 0.7, close: 0.95, light: 1.3, line: 1.7, lineEnd: 3.8 },
  /** 弁当を机に置く。袋を持ち上げ、下ろし、口を下げて、手前へ引き抜く */
  supper: { reach: 0.1, land: 0.95, slump: [1.1, 1.5], pull: [1.45, 2.05], end: 2.3 },
  /** 椅子に座る。弁当の蓋を開けると、玄関の灯がひとりでに消え（dim）、テレビを点ける。line は独り言 */
  seated: { across: 1, down: [0.55, 1.4], lid: [1.6, 2.3], dim: [2.5, 3.1], line: 2.9, tvOn: 4.3, end: 5.5 },
  sleep: { tvOff: 0.6, lampOff: 1.8, lieDown: 2.1, eyesClosed: 6.2, end: 7.4 },
} as const

/** 被害が部屋に現れる強さ。 */
export const ESCALATION = {
  /** 帰ってから、立って部屋を歩く間の画角（座っているときへの倍率）。狭いままでは、足元が見えず歩きにくい */
  standingFov: 1.42,
  /** 爪痕と侵食が現れきるまでの秒数 */
  riseSeconds: 2.5,
  /** 侵食1段階ごとに霧が濃くなる倍率 */
  fogPerErosion: 0.9,
  /** 侵食1段階ごとに部屋の明かりが失われる割合 */
  dimPerErosion: 0.18,
  /** 侵食1段階ごとに広がる黒い染み（0〜1） */
  stainPerErosion: 0.34,
  /** redDarkness の赤みと、視界の端のちらつきの強さ */
  redness: 0.55,
  edgeGlitch: 0.6,
  /** 遠方被害の瞬間に窓へ視線が引かれる角度（ラジアン） */
  glanceYaw: -0.2,
  /** 窓・転がり込んだ床・立ち上がった顔を見る向き（ラジアン） */
  windowView: { yaw: -0.42, pitch: 0.17 },
  /** gnawed で、身を乗り出して窓の外の街並みを見る向き（ラジアン） */
  outsideView: { yaw: -0.5, pitch: 0.13 },
  /** 窓の下の道で、街灯が瞬く間隔と、電車・気球・車が、もう1度現れる間隔（秒） */
  yardFlickerEvery: 24,
  yardTrainEvery: 38,
  yardPeekEvery: 34,
  yardCarEvery: 9,
  /** neighborCall・loudspeaker が、その後も聞こえる間隔（秒） */
  neighborEvery: 27,
  speakerEvery: 36,
  /** mirrorGuest で、画面がまた暗く落ちる間隔と、暗い長さ（秒） */
  mirrorEvery: 25,
  mirrorSeconds: 1.15,
  /** 隣の部屋の声がする、左の壁を見る向き（ラジアン） */
  callView: { yaw: 0.72, pitch: 0.06 },
  /** distantBlast の後に、窓の外へ残る赤み */
  blastRemain: 0.34,
  /** waders の街灯が、その後も瞬いて、列が近づく間隔（秒）と、近づく回数 */
  wadersEvery: 27,
  wadersLater: 3,
  /** 窓の外の街並みへ目を凝らす画角（平常時への倍率） */
  outsideFov: 0.5,
  floorView: { yaw: -0.24, pitch: -0.24 },
  standView: { yaw: -0.02, pitch: 0.32 },
  /** 立ち上がるあいだの明滅。1秒あたりの切り替え回数と、明るい割合 */
  strobeRate: 5,
  strobeOn: 0.62,
  /** 暗い側の明るさ（0〜1） */
  strobeDark: 0.12,
  /** 玄関を振り向く角度（ラジアン）。gapYaw は少しだけ開いた隙間を見る向き */
  doorYaw: -2.86,
  gapYaw: -3.03,
  /** doorVisitor: 影が見える間と、その後のドアの開き具合 */
  gapOpen: 0.5,
  gapRemain: 0.12,
  /** 玄関からの侵入者が、歩いて近づく割合。残りは一気に飛びかかる */
  intruderWalk: 0.72,
  /** 地鳴りによる視界の揺れ（m） */
  quakeShake: 0.014,
  /** daylight が窓に残る強さ（0〜1）。発生直後は 1 まで明るくなる */
  daylightRemain: 0.45,
  /** breathBehind で上乗せされる霧の濃さ */
  breathFog: 1.6,
  /** rewind で部屋と電気スタンドの明かりが失われる割合 */
  rewindDim: 0.22,
  rewindLampDim: 0.45,
  /** watched の後に残る TV のノイズ（0〜1）。割り込みの間は 1 になる */
  interferenceRemain: 0.4,
  /** leak の水溜まりを見る向き（ラジアン） */
  leakView: { yaw: -0.08, pitch: -0.3 },
  /** 水滴が落ちる間隔と、天井から床へ届くまで（秒） */
  dripEvery: 2.3,
  dripFall: 0.7,
  /** underBed のベッドを見る向き（ラジアン）と、一呼吸の長さ（秒） */
  bedView: { yaw: 0.6, pitch: -0.2 },
  bedBreathEvery: 4.4,
  /** cabbage の枕を見る向き（ラジアン） */
  pillowView: { yaw: 0.52, pitch: -0.24 },
  /** shelfFace の棚の奥と、footprints の壁を見る向き（ラジアン） */
  shelfView: { yaw: 0.14, pitch: -0.26 },
  climbView: { yaw: 0.3, pitch: [-0.06, 0.2] },
  /** footprints が壁を登りきる歩数と、その後、天井を近づいてくる歩数・間隔（秒） */
  climbSteps: 6,
  creepSteps: 7,
  creepEvery: 10,
  /** wallHands の壁を見る向きと、mannequins で覗き込む顔・囲む顔を見上げる角度（ラジアン） */
  wallView: { yaw: 0.3, pitch: 0.17 },
  mannequinView: 0.57,
  /** eyeballs のテレビ台と床を見る向き（ラジアン）。初めに転がり出る数と、その後に増える数・間隔（秒） */
  eyesView: { yaw: 0.02, pitch: -0.4 },
  eyesFirst: 9,
  eyesLater: 5,
  eyesEvery: 13,
  /** slotArm の郵便受けを見る向き（ラジアン） */
  slotView: { yaw: -2.7, pitch: -0.07 },
  /** flatline で線を目で追う角度と、床から見上げる倒れた目線（ラジアン） */
  lineView: 0.62,
  collapsedView: { yaw: 0.1, pitch: 0.12, roll: 1.05 },
  mannequinGlance: 0.17,
  /** bentoFingers の弁当を見る向き（ラジアン） */
  bentoView: { yaw: -0.46, pitch: -0.4 },
  /** speakerDrum のスピーカーを見る向き（ラジアン） */
  drumView: { yaw: -0.349, pitch: -0.214 },
  /** speakerDrum の顔が、その後もこちらを見る間隔（秒） */
  drumStareEvery: 17,
  /** intercom の室内機を見る向き（ラジアン）。その後も鳴る間隔と、画面が点いている長さ（秒） */
  intercomView: { yaw: 2.92, pitch: 0.2 },
  intercomEvery: 24,
  intercomLit: 5,
  /** curtain が、その後も窓を覆っている割合 */
  curtainRemain: 0.62,
  /** airCrack を見る向き（ラジアン）と、その後、指が縁を掴み直す間隔（秒） */
  crackView: { yaw: 0.4, pitch: 0.2 },
  crackPeekEvery: 19,
  /** needleCeiling で見上げる角度（ラジアン）と、その後、針が1本ずつ落ちてくる間隔（秒）と本数 */
  needleView: 0.62,
  needleEvery: 12,
  needleDrops: 7,
  /** clawWall の壁を見る向き（ラジアン）と、その後、爪の跡が1つずつ増える間隔（秒）と数 */
  clawView: { yaw: -0.86, pitch: 0.12 },
  clawEvery: 16,
  clawLater: 7,
  /** stormRoom の揺れの大きさ（m とラジアン）・その後、突風が繰り返す間隔（秒）と、初めの突風に対する強さ */
  gustShake: 0.011,
  gustRoll: 0.012,
  gustEvery: 17,
  gustRemain: 0.5,
  /** postcards の、床を見下ろす角度（ラジアン）・初めに溢れる枚数・その後に増える間隔（秒）と1度の枚数・全部の枚数 */
  cardView: -0.74,
  cardFirst: 15,
  cardEvery: 9,
  cardBatch: 3,
  cardMax: 105,
  /** wallShadows の壁を見る向き（ラジアン）と、その後、影が1人ずつ増える間隔（秒）・全部の人数 */
  shadowView: { yaw: -1, pitch: 0.03 },
  shadowEvery: 19,
  shadowMax: 8,
  /** flyingTown で、近くを飛ぶ家が横切る間隔と、横切るのにかかる長さ（秒） */
  flightEvery: 21,
  flightSeconds: 5.5,
  /** cupboard の中で、隣の人を見る向き（ラジアン） */
  neighborView: { yaw: 1.32, pitch: -0.02 },
  /** darkEyes で、目の開く隅を見る角度（左・右、ラジアン）・目の前の男を見上げる角度と、消えた後の部屋の明るさ */
  lurkYaw: [0.6, -0.5],
  loomView: { yaw: -0.22, pitch: 0.27 },
  lurkDark: 0.16,
  /** resuscitation で、床から見上げる目線（左右・上下・傾き、ラジアン）と、目の位置のずれ（m） */
  supineView: { yaw: 0.04, pitch: 1.2, roll: 0.06 },
  supineAt: [0, -0.8, 0.28],
  /** tvLoop で、画面に触れるまで引き寄せられる高さと奥行き（m）と、画面を正面に捉える角度（ラジアン） */
  loopAt: [-0.19, -1.6],
  loopPitch: 0.07,
  /** longNeck で、首が伸びきったときの目の高さのずれ（m）と、振り返って自分の体を見るときの、目のずれと向き（ラジアン） */
  neckReach: 1.05,
  neckAt: [0.8, 0.98, -0.78],
  neckView: { yaw: 2.42, pitch: -0.66 },
  /** heartGrip で、自分の胸を見下ろす角度（ラジアン） */
  chestView: -1.32,
  /** skyFall で、天井へ落ちたときの目の高さのずれと、空へ投げ出された後の目の位置のずれ（m） */
  flippedEye: 0.62,
  skyAt: [0, 40, 0],
  /** drainHair で見上げる角度（ラジアン）と、吊り上げられる高さ（m） */
  hairView: 0.66,
  hairLift: 0.42,
  /** earWhisper が耳元で繰り返される間隔（秒） */
  whisperEvery: 8.5,
  /** doorKnocker でドアへ寄ってノブを見る向き（ラジアン） */
  knobView: { yaw: -2.95, pitch: -0.02 },
  /** wallEyes で目を逸らす先（左の壁・右の壁）の角度（ラジアン） */
  averted: [0.95, -0.95],
  /** signWorker で真後ろを振り向く角度（ラジアン） */
  behindYaw: -3.02,
  /** wallEyes で部屋が縮むときと、signWorker で振りかぶった姿を見上げるときの画角（平常時への倍率） */
  shrunkFov: 1.5,
  workerFov: 1.5,
  /** signWorker の重機と、lastTrain の電車が近づくときの視界の揺れ（m） */
  machineShake: 0.012,
  trainShake: 0.022,
  /** airRaid で、窓を見上げる倒れた目線（左右・上下・傾き、ラジアン）と、爆風の後の煙の濃さ */
  fallenView: { yaw: -0.5, pitch: 0.34, roll: 0.5 },
  blastDust: 1.6,
  /** abduction で、破れた天井と、空の船を見上げる角度（ラジアン）。船の中での目の位置のずれ（m） */
  skyward: [0.95, 1.3],
  shipAt: [0, 40, 0],
  /** 停電したときに残る部屋の明るさ（0〜1） */
  outageDark: 0.03,
  /** roomFire の煙の濃さ（霧の倍率に足す） */
  smoke: 3.2,
  /** ゆっくり暗転する結末。ほかは断ち切るように暗転する */
  slowBlackouts: ['longNeck', 'heartGrip', 'skyFall', 'drowned', 'capybaraFlood', 'mistakes', 'erosion', 'roomFire', 'sealedFace', 'flatline', 'skyEye', 'resuscitation', 'cupboard', 'airRaid'] as readonly Ending[],
} as const

interface Aged<T> {
  outcome: T
  /** 発生してからの秒数 */
  age: number
}

/** 放置で積み重なった被害。侵食度は haunts の件数。 */
export interface Damage {
  scars: Aged<WorldOutcome>[]
  haunts: Aged<ErodeOutcome>[]
}

/** 被害を記録し、致命的な場合だけ結末を返す。 */
export function applyOutcome(damage: Damage, outcome: Outcome, maxErosion: number): Ending | null {
  switch (outcome.kind) {
    case 'world':
      damage.scars.push({ outcome, age: 0 })
      return null
    case 'player_erode':
      damage.haunts.push({ outcome, age: 0 })
      return damage.haunts.length >= maxErosion ? 'erosion' : null
    case 'player_fatal':
      return outcome.ending
  }
}

export function ageDamage({ scars, haunts }: Damage, deltaSeconds: number): void {
  for (const entry of [...scars, ...haunts]) entry.age += deltaSeconds
}

export function hasOmen({ scars }: Damage, id: WorldOmen): boolean {
  return scars.some(({ outcome }) => outcome.omen === id)
}

/** 被害地域の情報を欠落させ、通常の項目の合間に続報を挟んだティッカー。 */
export function createTicker({ scars }: Damage): Ticker {
  const items = scars.reduce<string[]>(
    (list, { outcome }) => list.map((item) => item.replace(`${outcome.region} 晴れ`, `${outcome.region} ――`)),
    [...TICKER_ITEMS],
  )
  const bulletins = scars.map(({ outcome }) => outcome.bulletin)
  return { items: items.flatMap((item) => [...bulletins, item]), alert: scars.length > 0 }
}

/** 天井の高さ（m）。scene/room.ts の ROOM.height と同じ */
const ROOM_HEIGHT = 2.4

/** 1フレーム分の部屋の様子。room / haunting / tv / hud はこの値を映すだけにする。 */
export interface Atmosphere {
  /** 平常時に対する霧の濃さ */
  fog: number
  /** 平常時に対する部屋全体と電気スタンドの明るさ */
  ambient: number
  lamp: number
  redness: number
  /** 窓の外の火災の赤み・白い閃光・昼の光 */
  fire: number
  flash: number
  daylight: number
  /** 窓の外の明かりが消えた度合いと、すべての部屋に明かりが点いた度合い */
  darkness: number
  crowded: number
  /** 普段から灯っている窓の外の明かりが、一つずつ消えた度合い */
  unlit: number
  /** 窓の外を走る赤い光・流れていく人の明かり・舞う花びら */
  heat: number
  procession: number
  petals: number
  /** 窓の外へ降りてきた月の高さ（0〜1） */
  moon: number
  /** 窓の外を家が飛び始めてからの秒数（null は不在）と、街並みに付いた食い千切られた跡の数。端数は、噛みつく途中 */
  flyingTown: number | null
  gnawed: number
  stain: number
  /** 部屋の物が浮き上がってからの秒数。飛び散った後も増え続け、荒れたまま残る。null は無事 */
  wreck: number | null
  /** 枕の上の白菜が現れてからの秒数。null は不在 */
  cabbage: number | null
  /** テレビ台の棚の奥に顔が現れてからの秒数と、壁に足跡が付き始めてからの秒数。null は不在 */
  shelfFace: number | null
  footprints: number | null
  /** 奥の壁を、内側から手が押し始めてからの秒数。null は不在 */
  wallHands: number | null
  /** テレビの裏から目玉が転がり出してからの秒数。null は不在 */
  eyeballs: number | null
  /** 郵便受けから腕が伸びる演出の秒数。null は不在 */
  slotArm: number | null
  /** 弁当の中で指が動き始めてからの秒数と、窓が曇り始めてからの秒数。null は不在 */
  bentoFingers: number | null
  foggedWindow: number | null
  /** 右のスピーカーに水が満ち始めてからの秒数。null は不在 */
  speakerDrum: number | null
  /** インターホンが鳴り始めてからの秒数と、カーテンが動き始めてからの秒数。null は不在 */
  intercom: number | null
  curtain: number | null
  /** 空中にひびが走り始めてからの秒数と、天井から針が出始めてからの秒数。null は不在 */
  airCrack: number | null
  needleCeiling: number | null
  /** 右の壁が、内側から引っかかれ始めてからの秒数。null は不在 */
  clawWall: number | null
  /** 下の道に、濡れた人の列が来てからの秒数。null は不在 */
  waders: number | null
  /** 窓の下の道で起きている出来事と、それぞれの、始まってからの秒数 */
  yard: Readonly<Partial<Record<YardEvent, number>>>
  /** 自室の窓にだけ降る雨の強さ（0〜1） */
  windowRain: number
  /** 暗くなったテレビの画面に映る、後ろの人。level は映り込みの濃さ（0〜1）、near は何歩近づいたか。null は不在 */
  reflection: { level: number; near: number } | null
  /** 玄関先に、供花を抱えた人が立っているか */
  mourner: boolean
  /** 部屋に突風が吹き始めてからの秒数。null は不在 */
  stormRoom: number | null
  /** 郵便受けから、はがきが差し込まれ始めてからの秒数と、壁に影が増え始めてからの秒数。null は不在 */
  postcards: number | null
  wallShadows: number | null
  /** ベッドの布団が、下からの息で持ち上がる度合い */
  bedSwell: number
  /** 天井からの水滴と、床の水溜まりの広がり */
  leak: number
  /** TV 画面に付いた手形の濃さ */
  handprints: number
  signal: Signal
  /** 番組映像に乗るノイズの強さ */
  interference: number
  /** 番組に割り込む一文。null は割り込みなし */
  interrupt: string | null
  /** 玄関ドアの開き具合。負の値は、部屋の内側へ破られた度合い */
  door: number
  /** 叩かれたドアの震えと、ノブの回り具合（0〜1） */
  doorShake: number
  knob: number
  /** 人の動きで点く、玄関の灯の明るさ（0〜1） */
  entryLight: number
  /** 振り向いたときに、ドアへ当たる TV の照り返し（0〜1） */
  doorLight: number
  /** 侵入者の進み具合。null は不在 */
  intruder: number | null
  /** 窓からの侵入が始まってからの秒数。null は不在 */
  breakIn: number | null
  /** 窓に張り付く人物が現れる演出の秒数。null は不在 */
  peeper: number | null
  /** 白い顔が窓に現れる演出の秒数。null は不在 */
  paleFace: number | null
  /** 専用の見せ場がある結末と、始まってからの秒数。null は不在 */
  staged: { ending: StagedEnding; seconds: number } | null
  /** 奥の壁が突き破られてからの秒数。null は無事 */
  crash: number | null
  /** 画角（平常時への倍率） */
  fov: number
  /** 帰ってから座るまでの、立っている度合い。apart は椅子からの離れ方、raised は目の高さ（どちらも 0〜1）。null は座っている */
  standing: { apart: number; raised: number } | null
  /** 帰ってから放送が始まるまでの弁当。placed は置き始めてからの秒数（null は手に提げている）、opened は蓋の開き。null は普段どおり机にある */
  supper: { placed: number | null; opened: number } | null
  /** 帰り道にいて、部屋がまだ見えないか */
  outside: boolean
  /** 自室のドアへ向き直った割合（0〜1） */
  facingDoor: number
  /** 帰り道に残っている、見逃した異変の跡 */
  traces: Traces
  /** 帰り道で待っている、命を奪いに来るもの。1日に1つまで。null は、何も待っていない */
  ambush: AmbushId | null
  /** それに捕まってからの秒数。null は、まだ捕まっていない */
  struck: number | null
  /** 迫ってきた顔で TV が隠れている。この間は、番組を撮らない */
  tvHidden: boolean
  /** 視界の傾き（ラジアン） */
  roll: number
  /** 目の位置が、水の中にある度合い（0〜1）。部屋の霧が、水の色になる */
  submerged: number
  /** 耳が塞がり、TV の音がこもる度合い（0〜1） */
  muffle: number
  /** 鳴り続ける音と残響が、一切聞こえないか。結末の効果音だけは残る */
  deafened: boolean
  /** 玄関先に影が立っているか */
  visitor: boolean
  /** haste は視線が向きに追いつく速さの倍率 */
  view: { yaw: number; pitch: number; freedom: number; haste: number }
  /** 目線の位置のずれ（m） */
  eyeOffset: [number, number, number]
  edgeGlitch: number
  blackout: number
}

/** 帰り道に跡を残す異変。一度に残る数は限られるので、先に書いたものから残す */
export const TRACED = [
  'ANM-50', 'ANM-93',
  // 道や町の姿が変わるもの
  'ANM-40', 'ANM-41', 'ANM-47', 'ANM-17', 'ANM-49', 'ANM-87', 'ANM-19', 'ANM-57', 'ANM-63', 'ANM-03', 'ANM-52', 'ANM-06', 'ANM-94', 'ANM-53', 'ANM-14',
  // 人と、窓と、鳥
  'ANM-07', 'ANM-13', 'ANM-56', 'ANM-58', 'ANM-23', 'ANM-36', 'ANM-44', 'ANM-74',
  // 道端の物
  'ANM-25', 'ANM-35', 'ANM-37', 'ANM-39', 'ANM-61', 'ANM-75', 'ANM-99', 'ANM-33', 'ANM-18', 'ANM-60', 'ANM-62', 'ANM-67', 'ANM-11', 'ANM-31',
] as const
export type TraceId = (typeof TRACED)[number]

/** 見逃した異変が、帰り道に残す跡。値は、見逃してから眠った回数で、進むほど自宅に近づく。書いていないものは、まだ無い */
export type Traces = Readonly<Partial<Record<TraceId, number>>>

/** 一度に残す跡の数。多すぎると、1つずつが目立たない */
const TRACE_LIMIT = 10
const CROWD = ['ANM-50', 'ANM-07', 'ANM-13', 'ANM-56', 'ANM-58', 'ANM-23'] as const satisfies readonly TraceId[]
/** 一緒に残すと、つじつまが合わないか、同じ所で重なるもの。それぞれ、最大の数まで */
const TRACE_GROUPS: readonly { ids: readonly TraceId[]; most: number }[] = [
  { ids: CROWD, most: 2 },
  // 町の明るさ
  { ids: ['ANM-57', 'ANM-63', 'ANM-52', 'ANM-03'], most: 1 },
  // 道の真ん中
  { ids: ['ANM-40', 'ANM-41', 'ANM-47', 'ANM-17'], most: 1 },
  { ids: ['ANM-49', 'ANM-06'], most: 1 },
  // 窓の灯
  { ids: ['ANM-44', 'ANM-52'], most: 1 },
  { ids: ['ANM-44', 'ANM-57'], most: 1 },
  { ids: ['ANM-44', 'ANM-63'], most: 1 },
  // 夜の人は、昼の町にも、誰もいない町にも、崖の上にも立たない
  ...CROWD.flatMap((id) => (['ANM-63', 'ANM-40'] as const).map((other) => ({ ids: [id, other], most: 1 }))),
  { ids: ['ANM-23', 'ANM-52'], most: 1 },
  { ids: ['ANM-23', 'ANM-57'], most: 1 },
]

/** 指定した日（0 から）の帰り道に残る跡。一日目は、必ず何もない */
export function tracesOn(day: number, misses: readonly Miss[]): Traces {
  const kept: [TraceId, number][] = []
  for (const id of TRACED) {
    const nights = Math.max(0, ...misses.filter((miss) => miss.id === id).map((miss) => day - miss.day))
    const crowded = TRACE_GROUPS.some(({ ids, most }) => ids.includes(id) && kept.filter(([other]) => ids.includes(other)).length >= most)
    if (nights > 0 && !crowded && kept.length < TRACE_LIMIT) kept.push([id, nights])
  }
  return Object.fromEntries(kept)
}

/** 見逃した翌日の帰り道で、死が来る異変。最後の日には流さない（翌日の帰り道がないため）。先に書いたものを優先する */
export const NEXT_DAY = ['ANM-38', 'ANM-45', 'ANM-91', 'ANM-88'] as const
/** 帰り道に残る跡のうち、近づき方や見つめ方を誤ると、命を奪われるもの。上の4つが待っていない日に、1つだけが牙を剥く */
const TRAPS = ['ANM-35', 'ANM-87', 'ANM-47', 'ANM-33'] as const satisfies readonly TraceId[]
export type AmbushId = (typeof NEXT_DAY)[number] | (typeof TRAPS)[number]

/** 帰り道で待つものと、その結末 */
export const AMBUSH_ENDINGS: Readonly<Record<AmbushId, RoadEnding>> = {
  'ANM-38': 'roadBeast',
  'ANM-45': 'roadGiant',
  'ANM-91': 'roadBear',
  'ANM-88': 'roadNeedle',
  'ANM-47': 'roadTrain',
  'ANM-87': 'roadRift',
  'ANM-33': 'roadPost',
  'ANM-35': 'roadMirror',
}

/** 指定した日（0 から）の帰り道で待つもの。NEXT_DAY は、見逃した翌日だけ。避ければ、それで終わりになる */
export function ambushOn(day: number, misses: readonly Miss[], traces: Traces = tracesOn(day, misses)): AmbushId | null {
  return NEXT_DAY.find((id) => misses.some((miss) => miss.id === id && day - miss.day === 1)) ?? TRAPS.find((id) => traces[id] !== undefined) ?? null
}

/** 次に歩く帰り道で待つもの。日の決め方は tracesAhead と同じ */
export function ambushAhead({ phase, day, misses, checkpoint }: Pick<GameState, 'phase' | 'day' | 'misses' | 'checkpoint'>): AmbushId | null {
  if (phase === 'finished' || phase === 'sleeping') return ambushOn(day + 1, misses)
  return ambushOn(day, phase === 'gameover' || phase === 'dying' ? checkpoint.misses : misses)
}

/** 次に歩く帰り道に残る跡。放送が終わったら翌日の、ゲームオーバーならその日の最初の道になる */
export function tracesAhead({ phase, day, misses, checkpoint }: Pick<GameState, 'phase' | 'day' | 'misses' | 'checkpoint'>): Traces {
  if (phase === 'finished' || phase === 'sleeping') return tracesOn(day + 1, misses)
  return tracesOn(day, phase === 'gameover' || phase === 'dying' ? checkpoint.misses : misses)
}

/** 弁当が、普段どおり机の上に開いているか。 */
export const isServed = ({ supper }: Atmosphere): boolean => supper === null || supper.opened > 0

/** 不規則な瞬断。seed ごとに異なるタイミングで 0 か 1 になる。 */
function blink(time: number, seed: number, onRatio: number): number {
  const v = Math.sin((Math.floor(time * 11) + seed) * 127.1) * 43758.5453
  return v - Math.floor(v) < onRatio ? 1 : 0
}

/** ベッドの下の一呼吸。吸って膨らみ、吐いて沈む。age は発生してからの秒数。 */
function bedBreath(age: number): number {
  const phase = (age % ESCALATION.bedBreathEvery) / ESCALATION.bedBreathEvery
  return smooth(0, 0.36, phase) * (1 - smooth(0.42, 0.86, phase))
}

/**
 * ゲーム状態だけから部屋の様子を求める。値を持ち越さないため、
 * 状態を作り直せば部屋・放送・演出もすべて初期状態に戻る。
 */
export function computeAtmosphere(state: Readonly<GameState>, time: number): Atmosphere {
  const { scars, haunts } = state.damage
  const rise = ({ age }: { age: number }): number => smooth(0, ESCALATION.riseSeconds, age)
  const erosion = haunts.reduce((sum, haunt) => sum + rise(haunt), 0)
  const hauntLevel = (id: HauntId): number => Math.max(0, ...haunts.filter((h) => h.outcome.haunt === id).map(rise))
  const omenLevel = (id: WorldOmen): number => Math.max(0, ...scars.filter((s) => s.outcome.omen === id).map(rise))
  const red = hauntLevel('redDarkness')
  const rewound = hauntLevel('rewind')
  const underBed = haunts.find(({ outcome }) => outcome.haunt === 'underBed')
  const wreck = haunts.find(({ outcome }) => outcome.haunt === 'poltergeist')
  const ageOf = (id: HauntId): number | null => haunts.find(({ outcome }) => outcome.haunt === id)?.age ?? null
  const scarAge = (id: WorldOmen): number | null => scars.find(({ outcome }) => outcome.omen === id)?.age ?? null
  const t = state.phaseSeconds

  const a: Atmosphere = {
    fog: 1 + erosion * ESCALATION.fogPerErosion + hauntLevel('breathBehind') * ESCALATION.breathFog,
    ambient: Math.max(1 - erosion * ESCALATION.dimPerErosion - rewound * ESCALATION.rewindDim, 0.3),
    lamp: 1 - rewound * ESCALATION.rewindLampDim,
    redness: red * ESCALATION.redness,
    fire: Math.max(omenLevel('fire'), omenLevel('distantBlast') * ESCALATION.blastRemain),
    flash: 0,
    daylight: omenLevel('daylight') * ESCALATION.daylightRemain,
    darkness: Math.max(omenLevel('dark'), omenLevel('hush')),
    crowded: omenLevel('crowded'),
    unlit: omenLevel('cough'),
    heat: 0,
    procession: omenLevel('procession'),
    petals: omenLevel('season'),
    moon: omenLevel('moon'),
    flyingTown: scarAge('flyingTown'),
    gnawed: gnawCount(scarAge('gnawed')),
    stain: clamp01(erosion * ESCALATION.stainPerErosion),
    wreck: wreck ? wreck.age : null,
    cabbage: ageOf('cabbage'),
    shelfFace: ageOf('shelfFace'),
    footprints: ageOf('footprints'),
    wallHands: ageOf('wallHands'),
    eyeballs: ageOf('eyeballs'),
    slotArm: null,
    bentoFingers: ageOf('bentoFingers'),
    foggedWindow: ageOf('foggedWindow'),
    speakerDrum: ageOf('speakerDrum'),
    intercom: ageOf('intercom'),
    curtain: ageOf('curtain'),
    airCrack: ageOf('airCrack'),
    needleCeiling: ageOf('needleCeiling'),
    clawWall: ageOf('clawWall'),
    waders: ageOf('waders'),
    yard: yardOf(state.damage),
    windowRain: hauntLevel('windowRain'),
    reflection: reflectionAt(ageOf('mirrorGuest')),
    mourner: false,
    stormRoom: ageOf('stormRoom'),
    postcards: ageOf('postcards'),
    wallShadows: ageOf('wallShadows'),
    bedSwell: underBed ? bedBreath(underBed.age) : 0,
    leak: hauntLevel('leak'),
    handprints: hauntLevel('handprints'),
    signal: 'on',
    interference: hauntLevel('watched') * ESCALATION.interferenceRemain,
    interrupt: null,
    door: hauntLevel('doorVisitor') * ESCALATION.gapRemain,
    doorShake: 0,
    knob: 0,
    doorLight: 0,
    intruder: null,
    breakIn: null,
    peeper: null,
    paleFace: null,
    staged: null,
    crash: null,
    fov: 1,
    outside: false,
    facingDoor: 0,
    traces: tracesOn(state.day, state.misses),
    ambush: null,
    struck: null,
    entryLight: 0,
    standing: null,
    supper: null,
    tvHidden: false,
    roll: 0,
    submerged: 0,
    muffle: 0,
    deafened: false,
    visitor: false,
    view: { yaw: 0, pitch: 0, freedom: 1, haste: 1 },
    eyeOffset: [0, 0, 0],
    edgeGlitch: red * ESCALATION.edgeGlitch,
    blackout: 0,
  }

  // 侵食中は電気スタンドがときどき瞬断し、発生直後は激しく明滅する
  if (haunts.length > 0) {
    const fresh = haunts.some(({ age }) => age < ESCALATION.riseSeconds)
    const unstable = fresh || Math.sin(time * 0.9) + Math.sin(time * 2.3) > 1.75 - haunts.length * 0.3
    if (unstable) a.lamp *= 0.15 + 0.85 * blink(time, 3, 0.5)
  }

  switch (state.phase) {
    case 'title':
      a.signal = 'standby'
      break
    case 'daybreak': {
      const { appear, end } = TIMELINE.daybreak
      a.signal = 'off'
      a.outside = a.tvHidden = true
      a.blackout = 1 - smooth(appear, end, t)
      break
    }
    case 'walking':
      a.signal = 'off'
      a.outside = a.tvHidden = true
      // 道をもう1度歩かされる間（ANM-19）は、待っていない。避けた後だから
      if (!state.looped) a.ambush = ambushOn(state.day, state.misses, a.traces)
      break
    case 'home': {
      const { fade, dark } = TIMELINE.home
      a.signal = 'off'
      a.outside = a.tvHidden = true
      a.facingDoor = smooth(0, dark * 0.8, t)
      a.blackout = smooth(fade, dark, t)
      break
    }
    case 'indoors': {
      const { clear, close, light } = TIMELINE.indoors
      a.entryLight = t < light ? 0 : 0.35 + 0.65 * smooth(light, light + 0.5, t)
      a.signal = 'off'
      a.standing = { apart: 1, raised: 1 }
      a.supper = { placed: state.supperAt === null ? null : t - state.supperAt, opened: 0 }
      a.fov = ESCALATION.standingFov
      a.door = 0.55 * (1 - smooth(0.15, close, t))
      a.blackout = 1 - smooth(0, clear, t)
      break
    }
    case 'seated': {
      const { across, down, lid, dim, tvOn } = TIMELINE.seated
      a.entryLight = 1 - smooth(dim[0], dim[1], t)
      a.signal = t < tvOn ? 'off' : 'standby'
      const raised = 1 - smooth(down[0], down[1], t)
      if (raised > 0) a.standing = { apart: 1 - smooth(0, across, t), raised }
      a.supper = { placed: TIMELINE.supper.end, opened: smooth(lid[0], lid[1], t) }
      a.fov = 1 + (ESCALATION.standingFov - 1) * (1 - smooth(0.3, down[1] + 0.4, t))
      break
    }
    case 'airing':
    case 'checking':
    case 'resolved':
      break
    case 'missed': {
      const outcome = state.lastOutcome
      if (outcome?.kind === 'world') {
        // double だけは窓の外ではなく、TV の中で起きる
        if (isYardEvent(outcome.omen)) applyYard(a, t)
        else {
          if (outcome.omen !== 'double' && outcome.omen !== 'neighborCall') a.view.yaw = ESCALATION.glanceYaw * smooth(0.2, 1, t) * (1 - smooth(2.8, 3.8, t))
          applyOmen(a, outcome.omen, t, time)
        }
      } else if (outcome?.kind === 'player_erode' && isYardEvent(outcome.haunt)) {
        applyYard(a, t)
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'windowRain') {
        // 濡れていくのが、自分の窓だけだと気づく
        const near = smooth(0.3, 1.2, t) * (1 - smooth(3.1, 3.9, t))
        a.view = { yaw: near * ESCALATION.windowView.yaw, pitch: near * ESCALATION.windowView.pitch, freedom: 1 - near, haste: 1.6 }
        a.eyeOffset = [near * 0.3, near * 0.1, near * -0.55]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'loudspeaker') {
        const near = smooth(0.4, 1.1, t) * (1 - smooth(3, 3.8, t))
        a.view = { yaw: near * ESCALATION.windowView.yaw, pitch: near * ESCALATION.windowView.pitch, freedom: 1 - near, haste: 1.5 }
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'mirrorGuest') {
        applyMirrorGuest(a, t)
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'condolence') {
        applyVisitor(a, t)
        a.mourner = a.visitor
        a.doorLight = 0.5 * smooth(0.4, 1.4, t) * (1 - smooth(3, 3.6, t))
        a.visitor = false
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'doorVisitor') {
        applyVisitor(a, t)
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'watched') {
        const { show, hide } = TIMELINE.watched
        if (t >= show && t < hide) a.interrupt = '見ているのが分かります'
        a.interference = Math.max(a.interference, smooth(show - 0.3, show, t) * (1 - smooth(hide, hide + 1.2, t)))
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'leak') {
        const { look, away } = TIMELINE.leak
        const down = smooth(look, look + 0.8, t) * (1 - smooth(away, away + 0.8, t))
        a.view = { yaw: down * ESCALATION.leakView.yaw, pitch: down * ESCALATION.leakView.pitch, freedom: 1 - down, haste: 1.4 }
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'underBed') {
        const { look, away } = TIMELINE.underBed
        const toBed = smooth(look, look + 0.7, t) * (1 - smooth(away, away + 0.7, t))
        const { yaw, pitch } = ESCALATION.bedView
        a.view = { yaw: toBed * yaw, pitch: toBed * pitch, freedom: 1 - toBed, haste: 1.6 }
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'earWhisper') {
        // 囁かれた耳（右）から、思わず身を引く
        const flinch = smooth(0.15, 0.5, t) * (1 - smooth(1.6, 2.8, t))
        a.view = { yaw: flinch * 0.1, pitch: 0, freedom: 1 - flinch, haste: 1.6 }
        a.eyeOffset = [flinch * -0.07, flinch * -0.015, 0]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'breathBehind') {
        // 振り向けずに身を固くする
        const { exhale } = TIMELINE.breathBehind
        const tense = smooth(exhale, exhale + 0.4, t) * (1 - smooth(exhale + 1.8, exhale + 2.8, t))
        a.view.freedom = 1 - tense
        a.eyeOffset = [Math.sin(time * 41) * 0.0025 * tense, tense * -0.02, tense * -0.06]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'rewind') {
        // 巻き戻しのように映像が乱れる
        a.interference = Math.max(a.interference, 1 - smooth(0.9, 1.6, t))
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'poltergeist') {
        const { rise, slam } = TIMELINE.poltergeist
        // 浮いた物に釘付けになり、飛んできた缶から身を伏せる
        const frozen = smooth(rise, rise + 0.5, t) * (1 - smooth(slam + 0.9, slam + 1.8, t))
        const duck = smooth(slam, slam + 0.12, t) * (1 - smooth(slam + 0.35, slam + 1.3, t))
        const jolt = t >= slam ? Math.exp((slam - t) * 3.5) * 0.02 : 0
        a.view = { yaw: frozen * -0.06 + duck * 0.1, pitch: frozen * -0.05, freedom: 1 - frozen, haste: 1.8 }
        a.eyeOffset = [duck * -0.09 + Math.sin(time * 67) * jolt, duck * -0.06 + Math.sin(time * 83) * jolt, 0]
        if (t > rise && t < slam + 0.8) a.lamp *= 0.3 + 0.7 * blink(time, 5, 0.6)
        a.interference = Math.max(a.interference, 0.6 * smooth(rise, slam, t) * (1 - smooth(slam + 0.3, slam + 1.2, t)))
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'mewing') {
        applyMewing(a, t, time)
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'cabbage') {
        // 枕元で音がして目をやると、白菜が載っている。身を乗り出したところで、目が開く
        const { look, open, away } = TIMELINE.cabbage
        const toPillow = smooth(look, look + 0.7, t) * (1 - smooth(away, away + 0.7, t))
        const recoil = smooth(open + 0.15, open + 0.4, t)
        const near = smooth(look + 0.4, open, t) * (1 - recoil * 0.6) * toPillow
        const { yaw, pitch } = ESCALATION.pillowView
        a.view = { yaw: toPillow * yaw, pitch: toPillow * pitch, freedom: 1 - toPillow, haste: 1.8 }
        a.eyeOffset = [near * -0.3, near * -0.1, near * -0.5]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'shelfFace') {
        // 棚の奥を確かめようと身をかがめたところで、目が開く
        const { look, open, away } = TIMELINE.shelfFace
        const down = smooth(look, look + 0.7, t) * (1 - smooth(away, away + 0.7, t))
        const near = smooth(look + 0.4, open, t) * (1 - smooth(open + 0.2, open + 0.5, t) * 0.45) * down
        const { yaw, pitch } = ESCALATION.shelfView
        a.view = { yaw: down * yaw, pitch: down * pitch, freedom: 1 - down, haste: 1.8 }
        a.eyeOffset = [near * -0.22, near * -0.38, near * -0.85]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'footprints') {
        // 壁を登っていく足跡を、目で追ってしまう
        const { first, every, away } = TIMELINE.footprints
        const watching = smooth(first, first + 0.6, t) * (1 - smooth(away, away + 0.7, t))
        const climbed = smooth(first + every, first + every * ESCALATION.climbSteps, t)
        const { yaw, pitch } = ESCALATION.climbView
        a.view = { yaw: watching * yaw, pitch: watching * (pitch[0] + (pitch[1] - pitch[0]) * climbed), freedom: 1 - watching, haste: 1.6 }
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'wallHands') {
        // 膨らんだ壁紙に顔を寄せ、手だと分かって身を引く
        const { look, push, away } = TIMELINE.wallHands
        const watching = smooth(look, look + 0.6, t) * (1 - smooth(away, away + 0.7, t))
        const near = smooth(push, push + 1, t) * (1 - smooth(push + 2, push + 2.3, t) * 0.7) * watching
        const { yaw, pitch } = ESCALATION.wallView
        a.view = { yaw: watching * yaw, pitch: watching * pitch, freedom: 1 - watching, haste: 1.8 }
        a.eyeOffset = [near * -0.2, near * 0.16, near * -0.75]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'eyeballs') {
        // 転がる物を目で追い、一斉に見つめ返されて身を引く
        const { look, stare, away } = TIMELINE.eyeballs
        const down = smooth(look, look + 0.6, t) * (1 - smooth(away, away + 0.7, t))
        const near = smooth(look + 0.3, stare, t) * (1 - smooth(stare + 0.1, stare + 0.35, t) * 0.5) * down
        const { yaw, pitch } = ESCALATION.eyesView
        a.view = { yaw: down * yaw, pitch: down * pitch, freedom: 1 - down, haste: 1.8 }
        a.eyeOffset = [0, near * -0.3, near * -0.8]
        a.fov = 1 - 0.14 * near
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'slotArm') {
        applySlotArm(a, t, time)
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'bentoFingers') {
        // 音のした弁当に身を乗り出し、指さされて身を引く
        const { look, rise, point, away } = TIMELINE.bentoFingers
        const down = smooth(look, look + 0.6, t) * (1 - smooth(away, away + 0.7, t))
        const near = smooth(look + 0.2, rise + 0.5, t) * (1 - smooth(point + 0.3, point + 0.55, t) * 0.4) * down
        const { yaw, pitch } = ESCALATION.bentoView
        a.view = { yaw: down * yaw, pitch: down * pitch - near * 0.24, freedom: 1 - down, haste: 1.9 }
        a.eyeOffset = [near * 0.52, near * -0.3, near * -1.12]
        a.fov = 1 - 0.22 * near
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'foggedWindow') {
        // 書かれていく字を読もうと顔を寄せ、手のひらに打たれて身を引く
        const { look, write, slam, away } = TIMELINE.foggedWindow
        const watching = smooth(look, look + 0.6, t) * (1 - smooth(away, away + 0.7, t))
        const near = smooth(write, write + 1.4, t) * (1 - smooth(slam, slam + 0.16, t) * 0.55) * watching
        const { yaw, pitch } = ESCALATION.windowView
        a.view = { yaw: watching * yaw - near * 0.02, pitch: watching * pitch - near * 0.035, freedom: 1 - watching, haste: 1.8 }
        a.eyeOffset = [near * 0.55, near * 0.28, near * -0.95]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'speakerDrum') {
        // 回る物が何か確かめようと顔を寄せ、目が合って身を引く
        const { look, fill, stare, away } = TIMELINE.speakerDrum
        const down = smooth(look, look + 0.6, t) * (1 - smooth(away, away + 0.7, t))
        const near = smooth(fill, stare - 0.1, t) * (1 - smooth(stare + 0.25, stare + 0.5, t) * 0.4) * down
        const { yaw, pitch } = ESCALATION.drumView
        a.view = { yaw: down * yaw, pitch: down * pitch, freedom: 1 - down, haste: 1.8 }
        a.eyeOffset = [near * 0.64, near * -0.41, near * -1.74]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'intercom') {
        // 誰が来たのか確かめようと画面へ寄り、口が開いたところで身を引く
        const { turn, lit, steps, open, away } = TIMELINE.intercom
        const back = smooth(turn, turn + 0.6, t) * (1 - smooth(away, away + 0.6, t))
        const near = smooth(lit + 0.3, steps[2], t) * (1 - smooth(open + 0.1, open + 0.3, t) * 0.3) * back
        const { yaw, pitch } = ESCALATION.intercomView
        a.view = { yaw: back * yaw, pitch: back * pitch + near * 0.06, freedom: 1 - back, haste: 2.4 }
        a.eyeOffset = [near * -0.2, near * 0.21, near * 0.86]
        a.fov = 1 - 0.2 * near
        a.doorLight = back * 0.35
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'curtain') {
        // 閉まったカーテンへ近づき、顔だと分かって身を引く
        const { look, drawn, open, away } = TIMELINE.curtain
        const watching = smooth(look, look + 0.6, t) * (1 - smooth(away, away + 0.7, t))
        const near = smooth(drawn, open - 0.1, t) * (1 - smooth(open + 0.15, open + 0.4, t) * 0.4) * watching
        const { yaw, pitch } = ESCALATION.windowView
        a.view = { yaw: watching * yaw - near * 0.06, pitch: watching * pitch - near * 0.03, freedom: 1 - watching, haste: 1.8 }
        a.eyeOffset = [near * 0.6, near * 0.36, near * -1.15]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'airCrack') {
        // 何もない所に走るひびへ顔を寄せ、縁に指が掛かって身を引く
        const { cracks, look, grip, away } = TIMELINE.airCrack
        const watching = smooth(look, look + 0.55, t) * (1 - smooth(away, away + 0.7, t))
        const near = smooth(cracks[1], grip - 0.15, t) * (1 - smooth(grip + 0.25, grip + 0.5, t) * 0.5) * watching
        const { yaw, pitch } = ESCALATION.crackView
        a.view = { yaw: watching * yaw, pitch: watching * pitch, freedom: 1 - watching, haste: 2 }
        a.eyeOffset = [near * -0.24, near * 0.2, near * -0.62]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'needleCeiling') {
        // 天井を見上げ、目の前まで突き抜けた針から身を引く
        const { look, stab, away } = TIMELINE.needleCeiling
        const up = smooth(look, look + 0.55, t) * (1 - smooth(away, away + 0.8, t))
        const flinch = smooth(stab, stab + 0.12, t) * up
        a.view = { yaw: 0, pitch: up * ESCALATION.needleView - flinch * 0.3, freedom: 1 - up, haste: 2 }
        a.eyeOffset = [0, flinch * -0.05, flinch * 0.16]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'clawWall') {
        // 音のする壁へ耳を寄せ、紙が裂けて身を引く
        const { look, swipes, away } = TIMELINE.clawWall
        const watching = smooth(look, look + 0.5, t) * (1 - smooth(away, away + 0.7, t))
        const near = smooth(look + 0.2, swipes[2], t) * (1 - smooth(swipes[3], swipes[3] + 0.2, t) * 0.7) * watching
        const jolt = Math.max(0, ...swipes.map((at) => (t >= at ? Math.exp((at - t) * 8) : 0))) * watching
        const { yaw, pitch } = ESCALATION.clawView
        a.view = { yaw: watching * yaw, pitch: watching * pitch, freedom: 1 - watching, haste: 2 }
        a.eyeOffset = [near * 0.42 + Math.sin(time * 71) * jolt * 0.004, near * 0.16, near * -0.36]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'waders') {
        // 止まった足音を確かめようと、窓から下の道を見下ろし、近づかれて身を引く
        const { look, flickers, away } = TIMELINE.waders
        const near = smooth(look, look + 0.8, t) * (1 - smooth(away, away + 0.7, t))
        const recoil = smooth(flickers[1] + 0.12, flickers[1] + 0.4, t) * near
        const { yaw, pitch } = ESCALATION.outsideView
        a.view = { yaw: near * yaw, pitch: near * (pitch - 0.05), freedom: 1 - near, haste: 1.8 }
        a.eyeOffset = [near * 0.36, near * 0.12, near * -0.7 + recoil * 0.1]
        a.fov = 1 - (1 - ESCALATION.outsideFov) * near
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'stormRoom') {
        // 鳴る窓と TV の間で、身を固くする
        const { rise, show, hide, fall } = TIMELINE.stormRoom
        const tense = smooth(0.2, rise, t) * (1 - smooth(fall, fall + 0.8, t))
        a.view = { yaw: tense * ESCALATION.windowView.yaw * 0.4, pitch: tense * 0.05, freedom: 1 - tense, haste: 1.8 }
        if (t >= show && t < hide) a.interrupt = '台風の中心は　いま　この部屋です'
        a.interference = Math.max(a.interference, 0.5 * smooth(0.3, show, t) * (1 - smooth(hide, hide + 1, t)))
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'postcards') {
        // 蓋の音に振り向き、落ちた1枚の宛名を読もうと屈む。顔を上げる前に、次々と溢れてくる
        const { turn, down, burst, away } = TIMELINE.postcards
        const back = smooth(turn, turn + 0.6, t) * (1 - smooth(away, away + 0.6, t))
        const low = smooth(down, down + 0.55, t) * (1 - smooth(burst[0] + 0.1, burst[0] + 0.5, t) * 0.62) * back
        const { yaw, pitch } = ESCALATION.slotView
        a.view = { yaw: back * yaw, pitch: back * pitch + low * (ESCALATION.cardView - pitch), freedom: 1 - back, haste: 2.4 }
        a.eyeOffset = [low * 0.16, low * -0.5, back * 0.2 + low * 0.12]
        a.fov = 1 - 0.16 * low
        a.doorLight = back * 2.2
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'wallShadows') {
        // 影のほうへ向くと、瞬くたびに増えている
        const { flickers, look, away } = TIMELINE.wallShadows
        const watching = smooth(look, look + 0.6, t) * (1 - smooth(away, away + 0.7, t))
        const recoil = smooth(flickers[2], flickers[2] + 0.2, t) * watching
        const { yaw, pitch } = ESCALATION.shadowView
        a.view = { yaw: watching * yaw, pitch: watching * pitch, freedom: 1 - watching, haste: 2 }
        a.eyeOffset = [watching * -0.35 - recoil * 0.12, 0, watching * 0.1]
      } else if (outcome?.kind === 'player_erode' && outcome.haunt === 'surroundHum') {
        // TV の電源が勝手に入り切りを繰り返す
        if (t > 0.3 && t < 3 && blink(time * 0.45, 9, 0.5) === 0) a.signal = 'off'
      }
      break
    }
    case 'blue':
      a.signal = 'blue'
      break
    case 'finished':
      a.signal = 'ended'
      break
    case 'sleeping':
    case 'cleared':
      applySleep(a, state.phase === 'cleared' ? TIMELINE.sleep.end : t)
      break
    case 'dying':
    case 'gameover':
      if (state.ending) applyEnding(a, state.ending, state.phase === 'gameover' ? TIMELINE[state.ending].end : t, time)
      break
  }
  // 突風のたびに、部屋ごと揺れて、明かりが瞬く
  if (a.stormRoom !== null) {
    const { level } = stormGust(a.stormRoom)
    const { gustShake, gustRoll } = ESCALATION
    const [x, y, z] = a.eyeOffset
    a.eyeOffset = [x + (Math.sin(time * 23) + 0.5 * Math.sin(time * 41)) * level * gustShake, y + Math.sin(time * 31) * level * gustShake * 0.7, z]
    a.roll += (Math.sin(time * 5.3) + 0.4 * Math.sin(time * 13)) * level * gustRoll
    if (level > 0.3) a.lamp *= 0.3 + 0.7 * blink(time, 17, 0.68)
  }
  // 瞬いた灯が戻ると、影が増えている
  if (a.wallShadows !== null) {
    const { since } = shadowCount(a.wallShadows)
    if (since < 0.34) a.lamp *= since < 0.16 || (since > 0.22 && since < 0.29) ? 0.03 : 0.7
  }
  return a
}

/** postcards で、i 枚目（0 から）が差し込まれる時刻。初めの1枚の後に一度途切れ、続けて溢れ、その後も数枚ずつ届く。 */
export function cardAt(i: number): number {
  const { first, burst: [from, to], away } = TIMELINE.postcards
  const { cardFirst, cardEvery, cardBatch } = ESCALATION
  if (i === 0) return first
  if (i < cardFirst) return from + (to - from) * ((i - 1) / (cardFirst - 1)) ** 0.7
  const later = i - cardFirst
  return away + 5 + Math.floor(later / cardBatch) * cardEvery + (later % cardBatch) * 0.42
}

/** postcards で、これまでに差し込まれた枚数。 */
export function cardCount(age: number): number {
  let count = 0
  while (count < ESCALATION.cardMax && cardAt(count) <= age) count++
  return count
}

/** wallShadows で、これまでに現れた影の数と、最後に灯が瞬いてからの秒数。 */
export function shadowCount(age: number): { count: number; since: number } {
  const { flickers, away } = TIMELINE.wallShadows
  const { shadowEvery, shadowMax } = ESCALATION
  const later = Array.from({ length: shadowMax - flickers.length }, (_, i) => away + 9 + i * shadowEvery)
  const passed = [...flickers, ...later].filter((at) => age >= at)
  return { count: passed.length, since: passed.length === 0 ? Infinity : age - passed[passed.length - 1] }
}

/** drowned で、部屋に満ちた水の高さ（m）。 */
export function floodLevel(t: number): number {
  const line = TIMELINE.drowned
  const steps = [[line.seep, 0], [line.seep + 0.5, 0.012], [line.rise, 0.13], [line.lampOut, 0.98], [line.float, 1.13], [line.close - 0.7, 2.24], [line.close, ROOM_HEIGHT]] as const
  const next = steps.findIndex(([at]) => t < at)
  if (next === 0) return 0
  if (next < 0) return ROOM_HEIGHT
  const [[from, low], [to, high]] = [steps[next - 1], steps[next]]
  return low + (high - low) * ((t - from) / (to - from))
}

/** airCrack の縁に、指が掛かっている度合い（0〜1）と、何度目か。初めの後は、いったん奥へ引き、間を置いて掴み直す。 */
export function crackPeek(age: number): { grip: number; index: number } {
  const { grip, away } = TIMELINE.airCrack
  const first = away + 2
  if (age < first) return { grip: smooth(grip, grip + 0.16, age), index: 0 }
  const index = Math.floor((age - first) / ESCALATION.crackPeekEvery)
  const since = age - first - index * ESCALATION.crackPeekEvery
  // ゆっくり緩んで暗がりへ戻り、しばらくして、また掛かる
  return { grip: 1 - smooth(6, 8.5, since) * (1 - smooth(ESCALATION.crackPeekEvery - 0.3, ESCALATION.crackPeekEvery, since)), index }
}

/** needleCeiling で、これまでに落ちた針の本数と、最後の1本が落ち始めてからの秒数。 */
export function needleDrop(age: number): { count: number; since: number } {
  const passed = age - TIMELINE.needleCeiling.away - 4
  const count = Math.min(Math.max(Math.ceil(passed / ESCALATION.needleEvery), 0), ESCALATION.needleDrops)
  return { count, since: count === 0 ? 0 : passed - (count - 1) * ESCALATION.needleEvery }
}

/** clawWall で、これまでに引っかいた回数。端数は、いま引いている途中。初めの4回の後は、間を置いて1回ずつ増える。 */
export function clawStrokes(age: number): number {
  const { swipes, away } = TIMELINE.clawWall
  const { clawEvery, clawLater } = ESCALATION
  const later = Array.from({ length: clawLater }, (_, i) => away + 6 + i * clawEvery)
  return [...swipes, ...later].reduce((sum, at) => sum + clamp01((age - at) / 0.42), 0)
}

/** gnawed で、街並みに付いた食い千切られた跡の数。端数は、いま噛みついている途中。 */
export function gnawCount(age: number | null): number {
  return age === null ? 0 : TIMELINE.gnawed.reduce((sum, at) => sum + clamp01((age - at) / 0.16), 0)
}

/** waders で、街灯が瞬いた回数（1回目で列が現れ、その後は、瞬くたびに近づく）と、最後に瞬いてからの秒数。 */
export function wadersNear(age: number): { count: number; since: number } {
  const { flickers, away } = TIMELINE.waders
  const { wadersEvery, wadersLater } = ESCALATION
  const passed = [...flickers, ...Array.from({ length: wadersLater }, (_, i) => away + 12 + i * wadersEvery)].filter((at) => age >= at)
  return { count: passed.length, since: passed.length === 0 ? Infinity : age - passed[passed.length - 1] }
}

/** stormRoom の突風。index は何度目か（0 は初めの突風）、progress は1度の間の進み具合（0〜1）、level は強さ（0〜1）。 */
export function stormGust(age: number): { index: number; progress: number; level: number } {
  const { rise, fall } = TIMELINE.stormRoom
  const { gustEvery, gustRemain } = ESCALATION
  const later = age - fall - 7
  if (later < 0) return { index: 0, progress: clamp01(age / (fall + 1)), level: smooth(0.1, rise, age) * (1 - smooth(fall, fall + 1.1, age)) }
  const since = later % gustEvery
  return { index: 1 + Math.floor(later / gustEvery), progress: clamp01(since / 4), level: gustRemain * smooth(0, 1, since) * (1 - smooth(2.2, 4, since)) }
}

/** footprints が付いている歩数。壁を登りきると、天井を伝って、間を置きながら近づいてくる。 */
export function footprintCount(age: number): number {
  const { first, every } = TIMELINE.footprints
  if (age < first) return 0
  const climbed = Math.floor((age - first) / every) + 1
  const { climbSteps, creepSteps, creepEvery } = ESCALATION
  return Math.min(climbed, climbSteps) + Math.min(Math.floor(Math.max(age - first - every * climbSteps, 0) / creepEvery), creepSteps)
}

/** 次第に間隔の変わる脈の時刻。gap は初めの間隔、rate は1拍ごとの伸び縮み、least は間隔の下限 */
function pulsesOf(from: number, until: number, gap: number, rate: number, least = 0): number[] {
  const beats: number[] = []
  for (let at = from, every = gap; at < until; at += every, every = Math.max(every * rate, least)) beats.push(at)
  return beats
}
/** 直前の拍からの、膨らんで静まる強さ（0〜1） */
const throb = (beats: readonly number[], t: number): number => {
  const last = beats.findLast((at) => at <= t)
  return last === undefined ? 0 : Math.exp((last - t) * 5)
}

/** longNeck の脈。首が伸びるほど、間が空く */
export const NECK_BEATS: readonly number[] = pulsesOf(0.5, TIMELINE.longNeck.blackout, 0.62, 1.085)
export const neckBeat = (t: number): number => throb(NECK_BEATS, t)
/** longNeck で、首が伸びた度合い（0〜1）。骨が鳴るたびに一息に伸び、その後もじわじわ伸び続ける */
export function neckRise(t: number): number {
  const { cracks, faint } = TIMELINE.longNeck
  const jumps = cracks.reduce((sum, at) => sum + smooth(at, at + 0.26, t), 0) / cracks.length
  return jumps * 0.93 + 0.07 * smooth(cracks[0], faint, t)
}

/** heartGrip で、心臓が握られている強さ（0〜1）。最後は、握ったまま離さない */
export function gripLevel(t: number): number {
  const { squeezes } = TIMELINE.heartGrip
  const index = squeezes.findLastIndex((at) => at <= t)
  if (index < 0) return 0
  const since = t - squeezes[index]
  const eased = index === squeezes.length - 1 ? 1 : 1 - 0.72 * smooth(0.45, 0.95, since)
  return smooth(0, 0.13, since) * eased + (index > 0 ? 0.28 : 0) * (1 - smooth(0, 0.13, since))
}
/** heartGrip の脈。怖さで速くなり、握られた瞬間だけ飛ぶ */
export const GRIP_BEATS: readonly number[] = pulsesOf(0.3, TIMELINE.heartGrip.stop, 0.8, 0.94, 0.44).filter((at) => !TIMELINE.heartGrip.squeezes.some((squeeze) => at > squeeze - 0.05 && at < squeeze + 0.42))
export const gripBeat = (t: number): number => throb(GRIP_BEATS, t)

/** tvLoop で、自分のいる部屋から何重外まで、テレビの映像になったか。初めはゆっくりで、次第に速くなる。 */
export function loopDepth(t: number): number {
  const since = t - TIMELINE.tvLoop.inside - 0.6
  return since <= 0 ? 0 : 0.22 * since ** 2.2
}

/** speakerDrum の顔が、窓に寄ってこちらを見ている度合い（0〜1）。初めの一度の後も、間を置いて繰り返す。 */
export function drumStare(age: number): number {
  const { stop, stare, away } = TIMELINE.speakerDrum
  const gaze = (since: number): number => smooth(stop, stare, since) * (1 - smooth(away + 0.8, away + 2.2, since))
  return Math.max(gaze(age), age > away + 3 ? gaze(age % ESCALATION.drumStareEvery) : 0)
}

/** intercom で、何度目の呼び鈴か（index）と、鳴ってからの秒数。初めの一度の後も、間を置いて鳴る。 */
export function intercomCall(age: number): { index: number; since: number } {
  const { intercomEvery } = ESCALATION
  const { ring } = TIMELINE.intercom
  const index = Math.floor(Math.max(age - ring, 0) / intercomEvery)
  return { index, since: age - ring - index * intercomEvery }
}

/** eyeballs で、転がり出ている目玉の数。初めの一群の後は、間を置いて1つずつ増える。 */
export function eyeballCount(age: number): number {
  const { eyesFirst, eyesLater, eyesEvery } = ESCALATION
  return eyesFirst + Math.min(Math.floor(Math.max(age, 0) / eyesEvery), eyesLater)
}

/** resuscitation で胸が押し込まれている深さ（0〜1）。強く押して、素早く戻る。 */
export function compressionAt(t: number): number {
  const { press, every, breath } = TIMELINE.resuscitation
  if (t < press || t >= breath) return 0
  const phase = ((t - press) % every) / every
  return smooth(0, 0.26, phase) * (1 - smooth(0.34, 0.8, phase))
}

/** 遠方被害が起きた瞬間に、自室へ届くもの。 */
/** 窓から下の道を見下ろす。出来事そのものは、yard の秒数から outsideStage.ts が描く。 */
function applyYard(a: Atmosphere, t: number): void {
  const { look, away } = TIMELINE.yard
  const near = smooth(look, look + 0.75, t) * (1 - smooth(away, away + 0.8, t))
  const { yaw, pitch } = ESCALATION.outsideView
  a.view = { yaw: near * yaw, pitch: near * pitch, freedom: 1 - near, haste: 1.9 }
  a.eyeOffset = [near * 0.36, near * 0.12, near * -0.62]
  a.fov = 1 - (1 - ESCALATION.outsideFov) * near
}

/** いま窓の下の道で起きている出来事と、始まってからの秒数。 */
function yardOf({ scars, haunts }: Damage): Partial<Record<YardEvent, number>> {
  const yard: Partial<Record<YardEvent, number>> = {}
  for (const { outcome, age } of scars) if (isYardEvent(outcome.omen)) yard[outcome.omen] = age
  for (const { outcome, age } of haunts) if (isYardEvent(outcome.haunt)) yard[outcome.haunt] = age
  return yard
}

/** 窓の下の街灯が瞬いた回数と、最後に瞬いてからの秒数。1回目は窓を見た直後で、その後は決まった間隔ごと。 */
export function yardFlicker(age: number): { count: number; since: number } {
  const { show, away } = TIMELINE.yard
  if (age < show) return { count: 0, since: Infinity }
  const [later, every] = [age - away - 10, ESCALATION.yardFlickerEvery]
  return later < 0 ? { count: 1, since: age - show } : { count: 2 + Math.floor(later / every), since: later % every }
}

/** every 秒ごとに繰り返す出来事の、いまの回と、始まってからの秒数。1回目は、窓を見る lead 秒前に始まる。 */
export function yardPass(age: number, lead: number, every: number): { index: number; t: number } {
  const since = age - TIMELINE.yard.show + lead
  return since < 0 ? { index: -1, t: 0 } : { index: Math.floor(since / every), t: since % every }
}

/** meatRain の i 個目が、地面に落ちる時刻。初めは続けて落ち、その後は、間を空けて降り続ける。 */
export function meatFall(i: number): number {
  const rush = [0.15, 0.55, 0.8, 1.05, 1.3, 1.45, 1.75, 2.1, 2.6, 3]
  const later = i - rush.length + 1
  return TIMELINE.yard.show + (later <= 0 ? rush[i] : 3 + later * 1.7 + Math.sin(i * 12.9898) * 0.8)
}

/** それまでに落ちた肉の数 */
function meatLanded(age: number): number {
  let count = 0
  while (meatFall(count) <= age) count += 1
  return count
}

/** 窓の下の道で、音を立てる区切りの回数。増えた瞬間に鳴らす。 */
export function yardBeat(event: YardEvent, age: number): number {
  switch (event) {
    case 'gazer':
    case 'creepingJizo':
    case 'pointed':
      return yardFlicker(age).count
    case 'strayTrain':
      return yardPass(age, 0.7, ESCALATION.yardTrainEvery).index + 1
    case 'balloonPeek':
      return yardPass(age, 0.8, ESCALATION.yardPeekEvery).index + 1
    case 'carsVanish':
      return yardPass(age, 0.4, ESCALATION.yardCarEvery).index + 1
    case 'backward':
      return yardPass(age, 1.6, 15).index + 1
    case 'misshapen':
      return Math.floor(age / 23) + 1
    case 'blackGutter':
      return Math.floor(age / 7) + 1
    case 'redFlood':
      return Math.floor(age / 3.4) + 1
    case 'groundFire':
      return Math.floor(age / 5) + 1
    case 'meatRain':
      return meatLanded(age)
    case 'charred':
      return Math.floor(age / 19) + 1
  }
}

/** mirrorGuest で、画面が落ちた回数（はじめの1回を除く）。 */
export function reflectionTurn(age: number): number {
  return Math.max(0, Math.floor((age - TIMELINE.mirrorGuest.on - 12) / ESCALATION.mirrorEvery) + 1)
}

/** 暗くなった画面の映り込み。間を置いて画面が落ちるたびに、後ろの人が近づいている。 */
function reflectionAt(age: number | null): Atmosphere['reflection'] {
  if (age === null) return null
  const { off, on } = TIMELINE.mirrorGuest
  if (age < on) return age < off ? null : { level: smooth(off, off + 0.25, age) * (1 - smooth(on - 0.12, on, age)), near: 0 }
  const { mirrorEvery, mirrorSeconds } = ESCALATION
  const since = age - on - 12
  const t = since % mirrorEvery
  if (since < 0 || t > mirrorSeconds) return null
  return { level: smooth(0, 0.07, t) * (1 - smooth(mirrorSeconds - 0.08, mirrorSeconds, t)), near: Math.min(2, reflectionTurn(age)) }
}

/** 消えた画面に映った人に気づいて振り向くと、誰もいない。 */
function applyMirrorGuest(a: Atmosphere, t: number): void {
  const { off, seen, turn, back } = TIMELINE.mirrorGuest
  const staring = smooth(off, seen, t) * (1 - smooth(turn, turn + 0.2, t))
  const behind = smooth(turn, turn + 0.5, t) * (1 - smooth(back, back + 0.6, t))
  a.view = { yaw: behind * ESCALATION.behindYaw, pitch: 0, freedom: 1 - Math.max(staring, behind), haste: 2.6 }
  a.eyeOffset = [0, 0, staring * -0.5]
  a.fov = 1 - 0.2 * staring
  a.doorLight = behind * 0.5
}

function applyOmen(a: Atmosphere, omen: WorldOmen, t: number, time: number): void {
  const line = TIMELINE.omen
  switch (omen) {
    case 'flash':
      a.flash = smooth(line.flash, line.flash + 0.08, t) * (1 - smooth(line.flash + 0.35, line.flash + 2.2, t))
      break
    case 'quake': {
      const strength = smooth(line.quake, line.quake + 0.9, t) * (1 - smooth(line.quakeEnd - 1.5, line.quakeEnd, t))
      const shake = strength * ESCALATION.quakeShake
      a.eyeOffset = [Math.sin(time * 37) * shake, Math.sin(time * 53) * shake * 0.7, Math.sin(time * 29) * shake * 0.5]
      if (strength > 0.3) a.lamp *= 0.35 + 0.65 * blink(time, 13, 0.7)
      break
    }
    case 'distantBlast': {
      const { flash, shock } = TIMELINE.distantBlast
      a.flash = smooth(flash, flash + 0.05, t) * (1 - smooth(flash + 0.25, flash + 1.7, t))
      const strength = smooth(shock, shock + 0.08, t) * (1 - smooth(shock + 0.5, shock + 1.7, t))
      const shake = strength * ESCALATION.quakeShake * 1.7
      a.eyeOffset = [Math.sin(time * 43) * shake, Math.sin(time * 61) * shake * 0.8, Math.sin(time * 31) * shake * 0.5]
      if (strength > 0.2) a.lamp *= 0.3 + 0.7 * blink(time, 17, 0.6)
      break
    }
    case 'neighborCall': {
      // 壁の向こうの声に、耳を寄せる
      const { look, away } = TIMELINE.neighborCall
      const near = smooth(look, look + 0.7, t) * (1 - smooth(away, away + 0.7, t))
      const { yaw, pitch } = ESCALATION.callView
      a.view = { yaw: near * yaw, pitch: near * pitch, freedom: 1 - near, haste: 1.6 }
      a.eyeOffset = [near * -0.22, 0, near * -0.12]
      break
    }
    case 'hush':
      // 音が消えて、自分の耳だけが鳴る
      a.muffle = smooth(TIMELINE.hush.fall, TIMELINE.hush.fall + 0.5, t) * (1 - smooth(TIMELINE.hush.back, TIMELINE.hush.back + 0.8, t))
      break
    case 'daylight':
      a.daylight = Math.max(a.daylight, smooth(0.4, 1.6, t) * (1 - (1 - ESCALATION.daylightRemain) * smooth(2.6, 4, t)))
      break
    case 'crowded':
      // 一部屋ずつ、次々に点いていく
      a.crowded = smooth(0.6, 3, t)
      break
    case 'heatwave': {
      const { flash } = TIMELINE.heatwave
      a.heat = smooth(flash, flash + 0.12, t) * (1 - smooth(flash + 0.4, flash + 2, t))
      break
    }
    case 'laughter':
      // 明かりが一斉に点き、笑い声が遠ざかるにつれて消えていく
      a.crowded = Math.max(a.crowded, smooth(0.4, 1.1, t) * (1 - smooth(1.8, 3.6, t)))
      break
    case 'cough':
      // 起き出した部屋の明かりが、咳に合わせて一つずつ消えていく
      a.crowded = Math.max(a.crowded, 0.6 * smooth(0.3, 0.9, t) * (1 - smooth(1.4, 3.7, t)))
      a.unlit = smooth(3.2, 3.9, t)
      break
    case 'moon':
      // 街並みの影から昇り、こちらを見下ろして止まる
      a.moon = smooth(line.flash, line.flash + 2.6, t)
      break
    case 'gnawed': {
      // 噛み砕かれるたびに、床まで響く
      const jolt = Math.max(0, ...[0, 0.95, 1.7].map((delay) => t - TIMELINE.gnawed[0] - delay).map((since) => (since >= 0 ? Math.exp(-since * 5) : 0)))
      // 窓の外の音を確かめようと、身を乗り出す
      const near = smooth(0.2, 1.1, t) * (1 - smooth(3.2, 4.1, t))
      a.view = { yaw: near * ESCALATION.outsideView.yaw, pitch: near * ESCALATION.outsideView.pitch, freedom: 1 - near, haste: 1.8 }
      a.eyeOffset = [near * 0.36 + Math.sin(time * 61) * jolt * 0.006, near * 0.12 + Math.sin(time * 47) * jolt * 0.007, near * -0.7]
      a.fov = 1 - (1 - ESCALATION.outsideFov) * near
      break
    }
    case 'flyingTown':
      a.view.yaw *= 1.9
      a.view.pitch = 0.12 * smooth(0.2, 1, t) * (1 - smooth(2.8, 3.8, t))
      a.fov = 1 - 0.25 * smooth(0.2, 1, t) * (1 - smooth(2.8, 3.8, t))
      break
    case 'fire':
    case 'siren':
    case 'double':
    case 'dark':
    case 'procession':
    case 'season':
      break
  }
}

/** 物音に振り向くと、開いた隙間に影が立っている。向き直ると、もういない。 */
function applyVisitor(a: Atmosphere, t: number): void {
  const { creak, turn, away } = TIMELINE.doorVisitor
  const back = smooth(turn, turn + 0.7, t) * (1 - smooth(away, away + 0.6, t))
  a.view = { yaw: back * ESCALATION.gapYaw, pitch: back * 0.05, freedom: 1 - back, haste: 2.4 }
  a.eyeOffset = [back * -0.05, back * 0.12, back * -0.3]
  a.door = Math.max(smooth(creak, creak + 0.9, t) * ESCALATION.gapOpen * (1 - smooth(away + 0.2, away + 0.9, t)), a.door)
  a.visitor = t < away + 0.6
}

/** 猫の鳴き真似に振り向く。ドアは閉まったまま、内側へ軋み、取っ手が少しだけ下がる。 */
function applyMewing(a: Atmosphere, t: number, time: number): void {
  const { turn, scratches, knob, away } = TIMELINE.mewing
  const back = smooth(turn, turn + 0.7, t) * (1 - smooth(away, away + 0.6, t))
  a.view = { yaw: back * ESCALATION.doorYaw, pitch: back * -0.06, freedom: 1 - back, haste: 2.2 }
  a.eyeOffset = [back * -0.05, back * 0.06, back * -0.25]
  a.doorLight = back * 0.7
  a.knob = 0.4 * smooth(knob, knob + 0.5, t) * (1 - smooth(away - 0.15, away, t))
  a.doorShake = Math.max(0, ...scratches.map((at) => (t >= at ? Math.exp((at - t) * 12) : 0))) * 0.35 * Math.sin(time * 74)
}

/** 蓋の音に振り向くと、郵便受けから腕が伸びて、鍵を回している。鍵が鳴ると、腕がこちらへ伸びてくる。 */
function applySlotArm(a: Atmosphere, t: number, time: number): void {
  const { turn, unlock, strike, away } = TIMELINE.slotArm
  const back = smooth(turn, turn + 0.6, t) * (1 - smooth(away, away + 0.6, t))
  const recoil = smooth(strike + 0.03, strike + 0.2, t) * back
  const { yaw, pitch } = ESCALATION.slotView
  a.slotArm = t
  a.view = { yaw: back * yaw, pitch: back * pitch, freedom: 1 - back, haste: 2.4 }
  a.eyeOffset = [back * -0.05, back * -0.02, back * 0.32 - recoil * 0.16]
  a.doorLight = back * 1.5
  a.doorShake = (t >= unlock ? Math.exp((unlock - t) * 9) : 0) * 0.3 * Math.sin(time * 74)
}

function applySleep(a: Atmosphere, t: number): void {
  const { tvOff, lampOff, lieDown, eyesClosed } = TIMELINE.sleep
  a.signal = t < tvOff ? 'ended' : 'off'
  if (t >= lampOff) {
    a.lamp = 0
    a.ambient *= 0.45
  }
  // ベッドへ横になり、天井を見上げてから目を閉じる
  const lie = smooth(lieDown, eyesClosed - 1, t)
  a.view = { yaw: lie * 0.35, pitch: lie * 0.75, freedom: 1 - smooth(0, lieDown, t), haste: 1 }
  a.eyeOffset = [lie * -0.95, lie * -0.42, lie * -0.35]
  // 一度まばたきしてから閉じきる
  const drowsy = smooth(lieDown + 1.7, lieDown + 2.1, t) * (1 - smooth(lieDown + 2.2, lieDown + 2.7, t))
  a.blackout = Math.max(drowsy * 0.75, smooth(eyesClosed - 0.9, eyesClosed, t))
}

const ROAD_IDS = Object.fromEntries(Object.entries(AMBUSH_ENDINGS).map(([id, ending]) => [ending, id])) as Record<RoadEnding, AmbushId>

function applyEnding(a: Atmosphere, ending: Ending, t: number, time: number): void {
  const { blackout } = TIMELINE[ending]
  /** 結末の途中で、目を閉じている度合い */
  let closed = 0
  switch (ending) {
    case 'roadBeast':
    case 'roadGiant':
    case 'roadBear':
    case 'roadNeedle':
    case 'roadTrain':
    case 'roadRift':
    case 'roadPost':
    case 'roadMirror':
      // 帰り道のまま。描くのは scene/wayAmbush.ts
      a.outside = a.tvHidden = true
      a.ambush = ROAD_IDS[ending]
      a.struck = t
      break
    case 'windowIntruder': {
      const line = TIMELINE.windowIntruder
      a.breakIn = t
      const { windowView, floorView, standView, strobeRate, strobeOn, strobeDark } = ESCALATION
      // 窓 → 転がり込んだ床 → 立ち上がるにつれて見上げる
      const toWindow = smooth(line.glance, line.glance + 0.5, t)
      const toFloor = smooth(line.shatter + 0.15, line.settle - 0.3, t)
      const up = smooth(line.rise + 0.3, line.stand - 0.9, t)
      const aim = (axis: 'yaw' | 'pitch'): number => {
        const low = windowView[axis] * toWindow + (floorView[axis] - windowView[axis]) * toFloor
        return low + (standView[axis] - low) * up
      }
      a.view = { yaw: aim('yaw'), pitch: aim('pitch'), freedom: 1 - smooth(0, line.shatter, t), haste: 2.2 }

      // 物音のした窓へ身を乗り出し、転がり込まれると後ずさる
      const peer = smooth(line.glance, line.shatter - 0.3, t) * (1 - smooth(line.shatter + 0.05, line.land + 0.2, t))
      const retreat = smooth(line.shatter + 0.1, line.settle, t)
      const hit = smooth(line.lunge + 0.1, line.lunge + 0.25, t)
      a.tvHidden = hit === 1
      const shake = hit * 0.012
      a.eyeOffset = [
        peer * 0.4 + Math.sin(time * 71) * shake,
        peer * 0.2 - retreat * 0.08 + Math.sin(time * 83) * shake,
        retreat * 0.4 - peer * 0.8 + hit * 0.08,
      ]

      if (t > line.shatter) a.lamp *= 0.4 + 0.6 * blink(time * 0.6, 5, 0.75)
      if (t > line.settle && t < line.stand) {
        // 見えない間に大きくなっているよう、TV もスタンドもまとめて落とす
        const lit = blink((t * strobeRate) / 11, 2, strobeOn)
        if (lit === 0) {
          a.signal = 'off'
          a.lamp = 0
          a.ambient *= strobeDark
        }
      }
      break
    }
    case 'windowPeeper': {
      const line = TIMELINE.windowPeeper
      const { windowView } = ESCALATION
      a.peeper = t
      const look = smooth(line.glance, line.glance + 0.6, t)
      // 目を離せないまま、窓へ引き寄せられる
      const drawn = smooth(line.press, blackout - 0.6, t)
      const lean = 0.55 * smooth(line.glance + 0.3, line.appear, t) + 0.45 * drawn
      a.view = {
        yaw: look * windowView.yaw + drawn * 0.22,
        pitch: look * windowView.pitch + drawn * 0.06,
        freedom: 1 - look,
        haste: 1.8,
      }
      a.eyeOffset = [lean * 1.25, lean * 0.42, lean * -1.5]
      if (t > line.flicker && t < line.appear) {
        a.signal = 'off'
        a.lamp = 0
        a.ambient *= 0.1
      } else if (t >= line.appear) a.lamp *= 0.35 + 0.35 * blink(time, 5, 0.8)
      break
    }
    case 'windowFace': {
      const line = TIMELINE.windowFace
      const { windowView } = ESCALATION
      a.paleFace = t
      const look = smooth(line.glance, line.glance + 0.8, t)
      // 正体を確かめようと、窓へ近づいてしまう
      const lean = smooth(line.appear, line.press + 0.6, t)
      const recoil = smooth(line.shatter, line.shatter + 0.2, t)
      a.view = {
        yaw: look * windowView.yaw + lean * 0.16,
        pitch: look * windowView.pitch + lean * 0.04,
        freedom: 1 - look,
        haste: 1.5,
      }
      a.eyeOffset = [lean * 1.15, lean * 0.5, lean * -1.6 + recoil * 0.25]
      const dimmed = smooth(line.dim, line.appear, t)
      a.lamp *= 1 - dimmed * 0.75
      a.ambient *= 1 - dimmed * 0.55
      break
    }
    case 'doorKnocker': {
      const line = TIMELINE.doorKnocker
      const { doorYaw, knobView } = ESCALATION
      const turn = smooth(line.turn, line.turn + 1.2, t)
      // 音が止むと、確かめるようにノブへ目を寄せる
      const near = smooth(line.knob - 0.5, line.knob + 0.7, t)
      a.view = { yaw: turn * (doorYaw + (knobView.yaw - doorYaw) * near), pitch: turn * 0.05 + near * knobView.pitch, freedom: 1 - smooth(0.4, line.turn, t), haste: 1.5 }
      const hit = (times: readonly number[], fade: number): number => Math.max(0, ...times.map((at) => (t >= at ? Math.exp((at - t) * fade) : 0)))
      const pound = hit(line.pounds, 9)
      a.doorShake = Math.max(pound, hit(line.knocks, 14) * 0.25) * Math.sin(time * 74)
      a.doorLight = turn
      // 一度戻してから、ゆっくり最後まで回す
      const test = smooth(line.knob, line.knob + 0.35, t) * (1 - smooth(line.knob + 0.45, line.knob + 0.7, t))
      a.knob = Math.max(test * 0.45, smooth(line.knob + 0.85, line.open - 0.1, t))
      a.door = smooth(line.open, blackout + 0.15, t)
      a.eyeOffset = [turn * -0.05, turn * 0.12 - near * 0.1 + pound * Math.sin(time * 61) * 0.004, turn * -0.45 + near * 0.6]
      if (t > line.pounds[0]) a.lamp *= 0.3 + 0.7 * blink(time, 5, 0.75)
      break
    }
    case 'doorIntruder': {
      const line = TIMELINE.doorIntruder
      const turn = smooth(line.turn, line.turn + 1.4, t)
      a.view = { yaw: turn * ESCALATION.doorYaw, pitch: turn * 0.05, freedom: 1 - smooth(0.5, line.turn, t), haste: 1 }
      a.eyeOffset = [turn * -0.05, turn * 0.12, turn * -0.65]
      a.door = smooth(line.open, line.open + 1.5, t)
      a.intruder =
        t < line.turn
          ? null
          : ESCALATION.intruderWalk * clamp01((t - line.enter) / (line.lunge - line.enter)) + (1 - ESCALATION.intruderWalk) * smooth(line.lunge, blackout, t)
      if (t > line.unlock) a.lamp *= blink(time, 5, 0.7)
      break
    }
    case 'longNeck': {
      const line = TIMELINE.longNeck
      a.staged = { ending, seconds: t }
      const { neckReach, neckAt, neckView } = ESCALATION
      const rise = neckRise(t)
      const look = smooth(line.look, line.seen, t)
      const faint = smooth(line.faint, blackout, t)
      // 骨が鳴るたびに、頭が左右へ振れる
      const jolt = line.cracks.reduce((sum, at, i) => sum + (t >= at ? (i % 2 ? 1 : -1) * Math.exp((at - t) * 4.5) : 0), 0)
      // 上がっていく間は、下に残った画面から目が離れない
      a.view = {
        yaw: 0.05 * jolt + neckView.yaw * look + 0.03 * Math.sin(time * 0.8) * look,
        pitch: -0.34 * rise * (1 - look) + neckView.pitch * look - 0.12 * faint,
        freedom: 1 - smooth(0.3, line.cracks[0], t),
        haste: 2.4,
      }
      a.roll = 0.07 * jolt + 0.07 * Math.sin(time * 0.75) * look + 0.16 * faint
      a.fov = 1 + 0.3 * look - 0.02 * neckBeat(t)
      a.eyeOffset = [0.02 * jolt + neckAt[0] * look + 0.02 * Math.sin(time * 0.8) * look, rise * neckReach * (1 - look) + neckAt[1] * look + 0.012 * Math.sin(time * 1.1) * look - 0.1 * faint, 0.08 * rise * (1 - look) + neckAt[2] * look]
      a.muffle = 0.5 * rise + 0.5 * smooth(line.seen, line.faint, t)
      a.lamp *= 1 - 0.45 * rise
      a.tvHidden = look > 0.95
      break
    }
    case 'wallEyes': {
      const line = TIMELINE.wallEyes
      a.staged = { ending, seconds: t }
      a.interrupt = line.addresses.find(({ show, hide }) => t >= show && t < hide)?.text ?? null
      if (a.interrupt === null && blink(time, 8, 0.82) === 0) a.interference = 0.7
      // 見つめた壁は止まって見える。目を逸らすたび、視界の端で動く
      const [left, right] = ESCALATION.averted
      const toLeft = smooth(line.left, line.left + 0.7, t) * (1 - smooth(line.right, line.right + 0.8, t))
      const toRight = smooth(line.right, line.right + 0.8, t) * (1 - smooth(line.front, line.front + 0.7, t))
      // TV の声が遠のき、囁きだけがはっきり聞こえる
      a.muffle = smooth(line.crawl, line.spread, t) * 0.85
      a.view = { yaw: toLeft * left + toRight * right, pitch: (toLeft + toRight) * 0.1 + Math.sin(time * 0.8) * 0.02, freedom: 1 - smooth(line.crawl, line.spread, t), haste: 1.7 }
      const shrink = smooth(line.press, blackout, t)
      // 引き伸ばされた部屋が、呼吸に合わせて縮んでいく
      a.fov = 1 - 0.12 * smooth(line.spread, line.stare, t) + 0.03 * Math.sin(time * 1.3) * smooth(line.crawl, line.full, t) + (ESCALATION.shrunkFov - 0.88) * shrink
      a.roll = Math.sin(time * 0.9) * 0.035 * smooth(line.spread, line.full, t)
      a.eyeOffset = [0, 0, shrink * -0.2]
      a.lamp *= 1 - 0.5 * smooth(line.crawl, line.spread, t)
      break
    }
    case 'signWorker': {
      const line = TIMELINE.signWorker
      a.staged = { ending, seconds: t }
      const silent = t >= line.silence
      // 音が大きくなるにつれて、部屋ごと震える
      const roar = silent ? 0 : smooth(line.engine, line.silence, t) ** 1.6
      a.muffle = roar
      const shake = roar * ESCALATION.machineShake
      const turn = smooth(line.turn, line.turn + 1.3, t)
      a.view = { yaw: turn * ESCALATION.behindYaw, pitch: turn * 0.27, freedom: 1 - smooth(line.engine, line.reverse, t), haste: 1.5 }
      a.eyeOffset = [Math.sin(time * 67) * shake, turn * 0.08 + Math.sin(time * 59) * shake, turn * -0.95 + Math.sin(time * 43) * shake * 0.6]
      a.fov = 1 + (ESCALATION.workerFov - 1) * turn
      a.doorShake = roar * Math.sin(time * 61)
      if (roar > 0.25) a.lamp *= 1 - roar * 0.8 * (1 - blink(time, 5, 0.6))
      if (silent) {
        a.deafened = true
        a.lamp *= 0.25
        a.door = 0.9
      }
      break
    }
    case 'lastTrain': {
      const line = TIMELINE.lastTrain
      a.staged = { ending, seconds: t }
      const toWindow = smooth(line.glance, line.glance + 0.7, t) * (1 - smooth(line.front, line.front + 0.6, t))
      const { windowView } = ESCALATION
      a.view = { yaw: toWindow * windowView.yaw, pitch: toWindow * windowView.pitch * 0.5, freedom: 1 - smooth(line.bell, line.glance, t), haste: 1.8 }
      const near = smooth(line.lights, line.crash, t)
      a.muffle = Math.max(smooth(line.bell, line.glance, t) * 0.6, near)
      const crashed = t >= line.crash
      const shake = (near ** 2 + (crashed ? 1.6 : 0)) * ESCALATION.trainShake
      a.eyeOffset = [Math.sin(time * 61) * shake, Math.sin(time * 73) * shake, near * -0.08 + Math.sin(time * 47) * shake * 0.5]
      // 左右の警報灯が、鐘に合わせて入れ替わる
      const beat = (t - line.bell) / line.bellEvery
      if (beat > 0) a.heat = smooth(line.bell, line.glance, t) * (Math.floor(beat) % 2 === 0 ? 0.42 : 0.2) * (0.55 + 0.45 * Math.sin((beat % 1) * Math.PI))
      a.flash = near ** 2 * 0.5 * (0.8 + 0.2 * Math.sin(time * 23))
      if (t > line.horn) {
        a.lamp *= blink(time, 5, 0.55)
        a.signal = blink(time, 8, 0.6) ? 'on' : 'lost'
      }
      if (crashed) {
        a.crash = t - line.crash
        a.signal = 'off'
        a.lamp = 0
      }
      break
    }
    case 'skyFall': {
      const line = TIMELINE.skyFall
      const { windowView, flippedEye, skyAt } = ESCALATION
      a.staged = { ending, seconds: t }
      if (t < line.out) {
        // 浮いた物は、落ちる先が替わるまで、宙に留まる
        if (t > line.float) a.wreck = Math.min((t - line.float) * 0.8, TIMELINE.poltergeist.slam - 0.15)
        const falling = clamp01((t - line.flip) / (line.land - line.flip)) ** 2
        const thud = t >= line.land ? Math.exp((line.land - t) * 4) : 0
        const torn = smooth(line.tear, line.out, t)
        const shake = 0.006 * smooth(line.rumble, line.flip, t) + 0.045 * thud + 0.05 * torn ** 2
        const glance = smooth(line.glance, line.glance + 0.6, t)
        a.view = {
          yaw: windowView.yaw * glance,
          pitch: 0.16 * smooth(line.float, line.flip, t) * (1 - falling) - 0.12 * thud + windowView.pitch * glance,
          freedom: 1 - smooth(line.rumble, line.float, t),
          haste: 2.2,
        }
        a.roll = Math.PI * falling + 0.05 * thud + Math.sin(time * 31) * shake * 0.5
        a.eyeOffset = [Math.sin(time * 67) * shake, falling * flippedEye + 0.04 * smooth(line.float, line.flip, t) + Math.sin(time * 79) * shake, Math.sin(time * 53) * shake - 0.5 * glance]
        a.fov = 1 + 0.2 * falling
        if (t > line.rumble) a.lamp *= blink(time, 5, 0.7)
        if (t > line.flip) a.signal = blink(time, 8, 0.72) ? 'on' : 'lost'
        if (t > line.tear) a.lamp *= 0.3
        closed = smooth(line.out - 0.07, line.out, t)
        break
      }
      const [town, sky] = [smooth(line.town, line.town + 1.3, t), smooth(line.sky, line.sky + 0.9, t)]
      const wind = 0.006 + 0.01 * smooth(line.out, line.sky, t)
      // 初めは、頭の上に広がる逆さの町。次に、落ちてきたほうを見上げ、最後に、落ちていく先の空へ向き直る
      a.view = { yaw: 0.14 * Math.sin(time * 0.5) * town * (1 - sky), pitch: (-0.5 - 0.72 * town) * (1 - sky) + 1.05 * sky, freedom: 0, haste: t < line.out + 0.3 ? 30 : 2.6 }
      a.roll = Math.PI + 0.1 * Math.sin(time * 0.7) + 0.5 * (town - sky)
      a.eyeOffset = [skyAt[0] + Math.sin(time * 41) * wind, skyAt[1] + Math.sin(time * 47) * wind, skyAt[2]]
      a.fov = 1.45 + 0.1 * sky
      a.tvHidden = true
      a.lamp = 0
      a.signal = 'off'
      closed = 1 - smooth(line.out, line.out + 0.18, t)
      break
    }
    case 'roomFire': {
      const line = TIMELINE.roomFire
      a.staged = { ending, seconds: t }
      const turn = smooth(line.turn, line.turn + 1, t) * (1 - smooth(line.back, line.back + 1, t))
      const sink = smooth(line.sink, line.sink + 1.6, t)
      // 咳き込むたびに、頭が揺れる
      const cough = smooth(line.back, line.back + 1, t) * Math.max(Math.sin(time * 5.2), 0) ** 6
      a.view = { yaw: turn * ESCALATION.doorYaw + sink * 0.12, pitch: turn * -0.06 - sink * 0.16 - cough * 0.05, freedom: 1 - smooth(0.4, line.turn, t), haste: 1.6 }
      a.eyeOffset = [turn * -0.05, turn * 0.12 - sink * 0.62 - cough * 0.02, turn * -0.5]
      a.roll = sink * 0.32
      a.fog += ESCALATION.smoke * smooth(line.ignite + 1, blackout, t)
      a.redness = Math.max(a.redness, 0.7 * smooth(line.ignite, line.back, t))
      if (t > line.back + 0.4) {
        // 熱で、明かりと TV が落ちる
        a.lamp *= blink(time, 5, 0.4) * (1 - smooth(line.back + 0.8, line.sink, t))
        a.signal = t < line.sink ? 'lost' : 'off'
      }
      break
    }
    case 'tvLoop': {
      const line = TIMELINE.tvLoop
      a.staged = { ending, seconds: t }
      if (t > line.onset - 0.2 && t < line.onset) a.signal = 'lost'
      // 画面の中の自分を確かめようと、目が離せなくなる。最後は、画面に吸い込まれる
      const near = smooth(line.lean, line.inside, t) ** 2
      const [y, z] = ESCALATION.loopAt
      a.view = { yaw: 0, pitch: near * ESCALATION.loopPitch, freedom: 1 - smooth(line.onset, line.lean, t), haste: 2 }
      a.eyeOffset = [0, near * y, near * z]
      a.muffle = near * 0.8
      a.lamp *= 1 - 0.7 * smooth(line.onset, line.inside, t)
      a.tvHidden = t >= line.inside
      break
    }
    case 'sealedFace': {
      const line = TIMELINE.sealedFace
      a.staged = { ending, seconds: t }
      a.muffle = smooth(line.mouth, line.sealed, t)
      // もがいて頭を振る
      const panic = smooth(line.lids, line.struggles[2], t) * (1 - smooth(line.sealed, blackout, t))
      a.view = { yaw: Math.sin(time * 2.7) * 0.09 * panic, pitch: Math.sin(time * 3.9) * 0.05 * panic - 0.05 * panic, freedom: 1 - smooth(line.mouth, line.lids, t), haste: 1.8 }
      a.roll = Math.sin(time * 2.1) * 0.05 * panic
      break
    }
    case 'drainHair': {
      const line = TIMELINE.drainHair
      a.staged = { ending, seconds: t }
      const up = smooth(line.look, line.look + 1, t)
      const caught = smooth(line.wrap, line.lift, t)
      const lift = smooth(line.lift, line.face - 0.2, t)
      // 首を引かれるたびに、体ごと跳ねる。顔が現れる前に、力が抜けたように静まる
      const limp = smooth(line.face - 0.75, line.face - 0.3, t)
      const pull = lift * (0.5 + 0.5 * Math.max(0, Math.sin((t - line.lift) * 7.5)) * (1 - limp))
      const struck = t >= line.face ? Math.exp((line.face - t) * 5) : 0
      a.view = { yaw: Math.sin(time * 5.3) * 0.05 * caught * (1 - limp), pitch: (up * ESCALATION.hairView - caught * 0.2) * (1 - limp) + 0.07 * limp, freedom: 1 - smooth(line.drop, line.look, t), haste: 1.5 + limp * 2 }
      a.eyeOffset = [Math.sin(time * 6.1) * 0.012 * caught * (1 - limp) + Math.sin(time * 71) * 0.012 * struck, pull * ESCALATION.hairLift + lift * 0.15 + Math.sin(time * 83) * 0.012 * struck, up * -0.08]
      a.roll = Math.sin(time * 4.3) * 0.09 * lift * (1 - limp) + Math.sin(time * 57) * 0.02 * struck
      a.muffle = caught
      if (t > line.drop) a.lamp *= 0.35 + 0.65 * blink(time, 7, 0.65)
      a.ambient *= 1 - 0.35 * up
      // 見上げて髪で塞がってからは、番組を撮らない（画面の上の縁が、最後に映ったまま少し覗くだけになる）
      a.tvHidden = t > line.look + 0.9
      break
    }
    case 'heartGrip': {
      const line = TIMELINE.heartGrip
      a.staged = { ending, seconds: t }
      const look = smooth(line.look, line.look + 0.7, t)
      const [beat, grip] = [gripBeat(t), gripLevel(t)]
      const weak = smooth(line.stop, blackout, t)
      // 握られるたびに、体が折れ、視界が縮む
      const pain = grip * smooth(line.shots[3], line.shots[3] + 0.1, t)
      a.view = { yaw: 0.02 * Math.sin(time * 37) * pain, pitch: ESCALATION.chestView * look - 0.05 * pain - 0.1 * weak, freedom: 1 - smooth(line.shots[0], line.shots[1], t), haste: 2 }
      a.fov = 1 + 0.12 * look - 0.03 * beat - 0.07 * pain
      a.roll = 0.03 * Math.sin(time * 2.1) * pain + 0.22 * weak
      a.eyeOffset = [0.004 * Math.sin(time * 61) * pain, -0.03 * pain + 0.05 * look, -0.02 * pain]
      a.muffle = smooth(line.shots[0], line.look, t) * 0.8
      a.deafened = t >= line.stop
      a.lamp *= 1 - 0.6 * smooth(line.shots[0], line.shots[2], t)
      a.tvHidden = t >= line.shots[0]
      break
    }
    case 'mannequins': {
      const line = TIMELINE.mannequins
      a.staged = { ending, seconds: t }
      const last = line.near[line.near.length - 1]
      const up = smooth(line.look, line.look + 0.55, t)
      const shrink = smooth(last, last + 0.2, t)
      a.view = { yaw: 0, pitch: ESCALATION.mannequinGlance * smooth(line.near[0], line.near[1], t) + up * (ESCALATION.mannequinView - ESCALATION.mannequinGlance), freedom: 1 - smooth(0.3, line.near[0], t), haste: 2 }
      a.eyeOffset = [0, shrink * -0.06, shrink * 0.05]
      if (line.near.some((at) => t > at - line.flicker && t < at)) {
        a.signal = 'off'
        a.lamp = 0
        a.ambient *= ESCALATION.outageDark
      } else if (t >= line.near[0]) {
        a.lamp *= 0.5
        a.ambient *= 0.7
      }
      break
    }
    case 'flatline': {
      const line = TIMELINE.flatline
      a.staged = { ending, seconds: t }
      const since = t - line.onset
      if (since > 0) a.signal = 'off'
      // 脈が打つたびに視界が膨らみ、間が空くほど暗く沈む
      const last = pulseBeats(line.pulse).filter((at) => at <= since).at(-1)
      const beat = last === undefined ? 0 : Math.exp((last - since) * 5)
      const weak = smooth(line.front - 0.5, line.stop, t)
      const fall = smooth(line.slump, line.fallen, t) ** 1.6
      const toLeft = smooth(line.glance, line.glance + 0.7, t) * (1 - smooth(line.front, line.front + 0.8, t))
      const { collapsedView, lineView, trainShake } = ESCALATION
      a.view = {
        yaw: toLeft * lineView + fall * collapsedView.yaw,
        pitch: weak * -0.05 * (1 - fall) + fall * collapsedView.pitch,
        freedom: 1 - smooth(line.onset, line.spread, t),
        haste: 1.7,
      }
      a.fov = 1 - 0.035 * beat * (1 - fall)
      a.roll = weak * 0.05 * Math.sin(time * 1.1) * (1 - fall) + fall * collapsedView.roll
      a.eyeOffset = [fall * -0.3 + Math.sin(time * 67) * beat * trainShake * 0.12, fall * -0.88 - weak * 0.04, 0]
      a.muffle = smooth(line.onset, line.spread, t)
      a.lamp *= 1 - 0.8 * smooth(line.spread, line.front, t)
      a.ambient *= 1 - 0.55 * smooth(line.spread, line.stop, t)
      a.deafened = t >= line.stop
      a.fog += weak * 0.8 * (1 - beat)
      break
    }
    case 'skyEye': {
      const line = TIMELINE.skyEye
      const { windowView } = ESCALATION
      a.staged = { ending, seconds: t }
      const look = smooth(line.glance, line.glance + 0.7, t)
      // 何があるのか確かめようと窓へ寄り、目が合って身を引き、最後は瞳孔へ吸い寄せられる
      const lean = smooth(line.glance + 0.5, line.wide, t) * 0.62
      const recoil = 0.2 * smooth(line.find, line.find + 0.15, t) * (1 - smooth(line.dilate, line.dilate + 0.5, t))
      const drawn = smooth(line.dilate, blackout, t) ** 1.5
      const near = lean + (1 - lean) * drawn
      const pulse = Math.max(0, ...[...line.cracks, line.shatter].map((at) => (t >= at ? Math.exp((at - t) * 8) : 0)))
      a.view = { yaw: look * windowView.yaw + near ** 4 * 0.27, pitch: look * windowView.pitch - near ** 4 * 0.1, freedom: 1 - look, haste: 1.6 }
      a.eyeOffset = [near * 1.3 + Math.sin(time * 71) * pulse * 0.01, near * 0.5 + Math.sin(time * 83) * pulse * 0.01, near * -2.1 + recoil]
      a.roll = drawn * 0.16
      a.muffle = smooth(line.cover, line.open, t) * 0.8
      a.lamp *= 1 - 0.75 * smooth(line.cover, line.open, t)
      a.ambient *= 1 - 0.5 * smooth(line.cover, line.open, t)
      if (t >= line.find && t < line.shatter && blink(time, 6, 0.8) === 0) a.interference = 0.7
      break
    }
    case 'resuscitation': {
      const line = TIMELINE.resuscitation
      const { supineView, supineAt } = ESCALATION
      a.staged = { ending, seconds: t }
      const clutch = smooth(line.arrest, line.arrest + 0.2, t) * (1 - smooth(line.fall, line.fallen, t))
      const down = smooth(line.fall, line.fallen, t) ** 1.7
      const landed = t >= line.fallen ? Math.exp((line.fallen - t) * 7) : 0
      // 胸を押されるたびに、体が沈んで跳ねる
      const push = compressionAt(t)
      a.view = {
        yaw: down * supineView.yaw,
        pitch: clutch * -0.34 + down * supineView.pitch - push * 0.05,
        freedom: 1 - smooth(line.arrest, line.fall, t),
        haste: 2.6,
      }
      a.eyeOffset = [
        supineAt[0] * down + Math.sin(time * 71) * landed * 0.012,
        supineAt[1] * down - clutch * 0.1 - push * 0.045,
        supineAt[2] * down - clutch * 0.06,
      ]
      a.roll = down * supineView.roll + clutch * 0.07 + push * 0.02
      a.fov = 1 + 0.1 * push
      a.muffle = smooth(line.arrest, line.fall, t) * 0.85
      a.lamp *= 1 - 0.35 * down
      a.ambient *= 1 - 0.25 * down
      a.fog += 0.7 * smooth(line.breath, line.sealed, t)
      a.tvHidden = t > line.fallen + 0.6
      break
    }
    case 'cupboard': {
      const line = TIMELINE.cupboard
      const { neighborView } = ESCALATION
      a.staged = { ending, seconds: t }
      const boxed = t >= line.wake
      if (!boxed) {
        // 骨が鳴るたびに、体が勝手に小さく畳まれる
        const folded = line.cracks.reduce((sum, at) => sum + smooth(at, at + 0.09, t), 0) / line.cracks.length
        const jolt = Math.max(0, ...line.cracks.map((at) => (t >= at ? Math.exp((at - t) * 12) : 0)))
        a.view = { yaw: 0, pitch: folded * -0.42 - jolt * 0.06, freedom: 1 - folded, haste: 4 }
        a.eyeOffset = [folded * -0.1 + jolt * 0.02, folded * -0.42, folded * 0.05]
        a.roll = folded * 0.55 + jolt * 0.05
        a.blackout = smooth(line.dark - 0.06, line.dark, t)
        break
      }
      const turned = smooth(line.turn, line.turn + 0.9, t)
      const slammed = t >= line.slam ? Math.exp((line.slam - t) * 6) : 0
      const closed = t >= line.shut ? Math.exp((line.shut - t) * 6) : 0
      const dread = smooth(line.reach, line.blackout, t)
      a.view = { yaw: 0.16 + turned * (neighborView.yaw - 0.16), pitch: turned * neighborView.pitch, freedom: 0, haste: 3 }
      a.eyeOffset = [Math.sin(time * 71) * (slammed + closed) * 0.004, Math.sin(time * 2.6) * 0.003 + Math.sin(time * 83) * (slammed + closed) * 0.004, 0]
      a.roll = 0.05
      a.fov = 1.12
      // 戸棚の中には、部屋の灯がほとんど届かない
      a.lamp *= 0.05
      a.ambient *= 0.22
      a.muffle = 0.45 + 0.4 * smooth(line.pull, line.shut, t)
      a.blackout = Math.max(1 - smooth(line.wake, line.wake + 0.5, t), 0.35 * dread * closed)
      a.tvHidden = t > line.turn + 1.1
      break
    }
    case 'darkEyes': {
      const line = TIMELINE.darkEyes
      const { lurkYaw: [left, right], loomView } = ESCALATION
      a.staged = { ending, seconds: t }
      const lost = smooth(line.search, line.search + 0.35, t)
      const back = smooth(line.lit - 0.75, line.lit - 0.25, t)
      // 目を追って左、右。見失って部屋を見回し、テレビへ戻る。前に立つ胴が見え、それから顔を見上げる
      const up = smooth(line.stare - 0.3, line.stare, t)
      const eyes = left * smooth(line.glance, line.glance + 0.6, t) + (right - left) * smooth(line.follow, line.follow + 0.4, t)
      const searching = 0.75 * Math.sin((t - line.search) * 4.2 - 0.7)
      const near = t >= line.stare ? Math.exp((line.stare - t) * 5) : 0
      a.view = {
        yaw: (eyes + (searching - eyes) * lost) * (1 - back) + loomView.yaw * (0.5 * back + 0.5 * up),
        pitch: loomView.pitch * up + 0.04 * smooth(line.glance, line.glance + 0.6, t) + 0.04 * Math.sin(time * 1.9) * lost * (1 - back),
        freedom: 1 - smooth(line.dark, line.glance, t),
        haste: 2.2,
      }
      a.eyeOffset = [Math.sin(time * 73) * near * 0.006, Math.sin(time * 2.4) * 0.004 + Math.sin(time * 81) * near * 0.006, 0.05 * near]
      if (t < line.dark) {
        if (t > line.flicker) a.lamp *= blink(time, 9, 0.45)
        break
      }
      a.lamp = 0
      a.ambient *= ESCALATION.lurkDark
      a.signal = t < line.lit ? 'off' : 'lost'
      break
    }
    case 'bearBurst': {
      const line = TIMELINE.bearBurst
      a.staged = { ending, seconds: t }
      const hit = (times: readonly number[], fade: number): number => Math.max(0, ...times.map((at) => (t >= at ? Math.exp((at - t) * fade) : 0)))
      const turn = smooth(line.turn, line.turn + 0.9, t)
      const slam = hit(line.slams, 6)
      const broken = t >= line.burst
      const recoil = smooth(line.burst, line.burst + 0.35, t)
      const crash = broken ? Math.exp((line.burst - t) * 3) : 0
      // 引っかく音に耳を澄ませ、ぶつかられるたびに身がすくむ。破られると、のけぞる
      a.view = { yaw: turn * ESCALATION.doorYaw, pitch: turn * -0.04 + recoil * 0.05, freedom: 1 - smooth(0.6, line.turn, t), haste: 2.6 }
      a.eyeOffset = [
        turn * -0.05 + Math.sin(time * 67) * (slam * 0.008 + crash * 0.016),
        turn * 0.06 - recoil * 0.06 + Math.sin(time * 81) * (slam * 0.008 + crash * 0.016),
        turn * -0.55 - recoil * 0.2,
      ]
      a.doorShake = Math.max(slam, hit(line.scratches, 5) * 0.35) * Math.sin(time * 74)
      // 体当たりのたびに、錠が歪んで隙間が開いていく
      const bent = line.slams.filter((at) => t >= at).length
      a.door = broken ? -1 * smooth(line.burst, line.burst + 0.14, t) : -0.02 * bent - 0.05 * slam
      a.doorLight = turn
      if (t > line.scratches[0]) a.lamp *= 0.3 + 0.7 * blink(time, 5, 0.72)
      break
    }
    case 'abduction': {
      const line = TIMELINE.abduction
      const { skyward, shipAt } = ESCALATION
      a.staged = { ending, seconds: t }
      if (t < line.faint) {
        const look = smooth(line.look, line.look + 1.1, t)
        const torn = t >= line.tear ? Math.exp((line.tear - t) * 1.6) : 0
        // 引き寄せる力が勝つまでは、少しだけ浮いて留まる
        const rise = 0.12 * smooth(line.tear + 0.5, line.lift, t) + 10.4 * Math.max(0, (t - line.lift) / (line.white - line.lift)) ** 2.6
        const shake = 0.004 * look + 0.004 * smooth(line.seams, line.tear, t) + 0.03 * torn
        a.view = { yaw: 0.12 * Math.sin(time * 0.9) * look, pitch: skyward[0] * look + (skyward[1] - skyward[0]) * smooth(line.lift - 0.4, line.lift + 0.8, t), freedom: 1 - look, haste: 2.2 }
        a.eyeOffset = [Math.sin(time * 67) * shake, rise + Math.sin(time * 79) * shake, Math.sin(time * 53) * shake]
        a.roll = 0.5 * smooth(line.lift, line.white, t) ** 2
        a.fov = 1 + 0.5 * look
        a.interference = Math.max(a.interference, 0.5 * smooth(0.4, line.seams, t))
        if (t > line.seams) a.lamp *= blink(time, 8, 0.45)
        if (t > line.tear) {
          a.lamp = 0
          a.signal = 'lost'
        }
        a.tvHidden = look > 0.95
        break
      }
      // 船の中。まぶたが一度落ちかけてから、開ききる
      const down = smooth(line.left - 0.8, line.left + 0.1, t)
      const [left, right, front] = [line.left, line.right, line.front].map((from) => smooth(from, from + 0.7, t))
      const near = smooth(line.loom + 1.2, line.blackout, t)
      a.view = {
        yaw: 0.95 * left - 1.95 * right + front + 0.02 * Math.sin(time * 1.7),
        pitch: skyward[1] + (0.13 - skyward[1]) * down - 0.13 * near,
        freedom: 0,
        haste: t < line.wake ? 30 : 2.4,
      }
      a.eyeOffset = [shipAt[0], shipAt[1] + Math.sin(time * 1.6) * 0.004, shipAt[2]]
      a.roll = 0.1 * (1 - down) + 0.02 * Math.sin(time * 0.7)
      a.fov = 1.5 - 0.2 * front
      a.tvHidden = true
      a.lamp = 0
      a.signal = 'off'
      closed = 1 - 0.75 * smooth(line.wake, line.wake + 0.5, t) + 0.6 * smooth(line.wake + 0.55, line.wake + 0.8, t) - 0.85 * smooth(line.wake + 0.85, line.wake + 1.5, t)
      break
    }
    case 'spiritedAway': {
      const line = TIMELINE.spiritedAway
      a.staged = { ending, seconds: t }
      const turn = smooth(line.turn, line.turn + 1.1, t)
      const back = smooth(line.back, line.back + 0.75, t)
      const caught = t >= line.back + 0.45 ? Math.exp((line.back + 0.45 - t) * 2.4) : 0
      const drawn = smooth(line.face, line.blackout, t)
      // 誰もいない部屋を、右から左へ確かめる
      const search = 0.32 * Math.sin((t - line.turn - 1) * 1.7) * smooth(line.turn + 1, line.turn + 1.6, t) * (1 - back)
      a.view = {
        yaw: (ESCALATION.behindYaw + search) * turn * (1 - back) + 0.02 * Math.sin(time * 1.3),
        pitch: 0.02 * turn - 0.02 * back + 0.05 * drawn,
        freedom: 1 - turn,
        haste: t < line.back ? 2 : 4,
      }
      a.eyeOffset = [Math.sin(time * 63) * caught * 0.006, Math.sin(time * 2.1) * 0.004 + Math.sin(time * 79) * caught * 0.006, 0.09 * caught - 0.03 * drawn]
      a.fov = 1 - 0.1 * drawn
      a.tvHidden = t > line.face + 0.5
      // 向き直る間に、番組の音が遠のく。画面は、点いたまま動かない
      a.muffle = smooth(line.turn, line.back, t) * 0.9
      if (t > line.bells[1]) a.lamp *= 1 - 0.75 * smooth(line.bells[1], line.back, t)
      a.ambient *= 1 - 0.35 * back
      break
    }
    case 'capybaraFlood': {
      const line = TIMELINE.capybaraFlood
      const { windowView } = ESCALATION
      a.staged = { ending, seconds: t }
      const window = smooth(line.glance, line.glance + 0.6, t) * (1 - smooth(line.back, line.back + 0.6, t))
      const buried = smooth(line.rise, line.blackout, t)
      a.view = {
        yaw: windowView.yaw * window + 0.015 * Math.sin(time * 1.4),
        pitch: windowView.pitch * window - 0.06 * smooth(line.near[1], line.near[1] + 0.6, t) * (1 - window) + 0.1 * buried,
        freedom: 1 - smooth(line.near[1], line.glance, t),
        haste: 2.2,
      }
      // 四方から押されて、体が浮く
      const press = smooth(line.near[6], line.blackout, t)
      a.eyeOffset = [Math.sin(time * 2.3) * 0.012 * press, 0.04 * press + Math.sin(time * 3.1) * 0.006 * press, 0.05 * press]
      a.roll = Math.sin(time * 1.7) * 0.03 * press
      a.muffle = 0.9 * smooth(line.near[3], line.blackout, t)
      a.tvHidden = t > line.rise + 0.6
      if (line.near.some((at) => t > at - line.flicker && t < at)) {
        a.lamp = 0
        a.ambient *= ESCALATION.outageDark
        a.signal = 'off'
      }
      break
    }
    case 'drowned': {
      const line = TIMELINE.drowned
      a.staged = { ending, seconds: t }
      const level = floodLevel(t)
      const down = smooth(line.look, line.look + 0.6, t) * (1 - smooth(line.rise, line.rise + 0.9, t))
      const gasp = smooth(line.float + 1.2, line.close - 0.6, t) * (1 - smooth(line.close - 0.1, line.close + 0.7, t))
      const sunk = smooth(line.close, line.close + 0.7, t)
      const sinking = smooth(line.close + 0.3, line.blackout - 0.6, t)
      const afloat = smooth(line.float - 0.4, line.float + 0.6, t)
      // 水面から顔を出して浮き、天井で行き場がなくなると、沈んでいく
      const eye = Math.min(Math.max(1.1, level + 0.085), ROOM_HEIGHT - 0.07) - 1.02 * sinking
      a.view = {
        yaw: 0.12 * Math.sin(time * 0.9) * afloat * (1 - sinking * 0.7),
        pitch: -0.46 * down + 0.36 * gasp - 0.04 * sunk,
        freedom: 1 - smooth(line.look, line.look + 0.5, t),
        haste: 1.8,
      }
      a.eyeOffset = [Math.sin(time * 0.8) * 0.05 * afloat, eye - 1.1 + Math.sin(time * 1.9) * 0.012 * afloat, 0.05 * afloat - 0.1 * sinking]
      a.roll = Math.sin(time * 0.75) * 0.055 * afloat + 0.12 * sinking
      if (t > line.lampOut - 0.5) a.lamp *= t < line.lampOut ? blink(time, 9, 0.5) : 0
      a.interference = Math.max(a.interference, 0.35 * smooth(line.lampOut - 1.6, line.lampOut, t) * (1 - 0.6 * sunk))
      a.submerged = t >= line.close - 0.05 ? 1 : 0
      a.fog += 3 * a.submerged
      a.muffle = Math.max(0.3 * smooth(line.float, line.close - 1, t), 0.93 * a.submerged)
      break
    }
    case 'airRaid': {
      const line = TIMELINE.airRaid
      const { windowView, fallenView, blastDust } = ESCALATION
      a.staged = { ending, seconds: t }
      const look = smooth(line.glance, line.glance + 0.7, t)
      // 光を確かめようと窓へ寄り、最後の1つに気づいて足が止まる
      const lean = smooth(line.glance + 0.4, line.incoming, t)
      const [strike, fall] = [t >= line.burst, smooth(line.burst, line.fallen, t)]
      a.view = {
        yaw: look * windowView.yaw + lean * 0.12 + fall * (fallenView.yaw - windowView.yaw - 0.12),
        pitch: look * windowView.pitch + lean * 0.05 + fall * (fallenView.pitch - windowView.pitch - 0.05),
        freedom: 1 - look,
        haste: strike ? 5 : 1.6,
      }
      const boom = Math.max(0, ...line.booms.map((at, i) => (t >= at ? Math.exp((at - t) * 3.2) * (0.5 + i * 0.4) : 0)))
      const roar = strike ? 0 : smooth(line.incoming, line.burst, t) ** 2
      const shake = (boom + roar * 1.6) * ESCALATION.trainShake * 0.6
      const breath = Math.sin(time * 2.2) * 0.012 * fall
      a.eyeOffset = [
        lean * 0.8 * (1 - fall) + Math.sin(time * 61) * shake - fall * 0.1,
        lean * 0.35 * (1 - fall) + Math.sin(time * 73) * shake - fall * 0.72 + breath,
        lean * -1.1 * (1 - fall) + Math.sin(time * 47) * shake * 0.5 + fall * 0.15,
      ]
      a.roll = fall * fallenView.roll
      // 夜空は暗いまま残し、街の火だけで染めていく。閃光と、こちらへ来る光は airRaid.ts が描く
      a.flash = strike ? Math.exp((line.burst - t) * 2.6) : 0
      a.fire = Math.max(a.fire, 0.45 * line.impacts.reduce((sum, at) => sum + smooth(at, at + 0.8, t) / line.impacts.length, 0))
      if (t >= line.impacts[1]) a.lamp *= t < line.impacts[2] ? blink(time, 5, 0.6) : 0
      if (t >= line.impacts[2]) a.signal = t < line.incoming ? 'lost' : 'off'
      if (strike) {
        a.deafened = true
        a.ambient *= 0.45
        a.redness = Math.max(a.redness, 0.35)
        a.fog += blastDust * smooth(line.burst, line.fallen, t)
      }
      break
    }
    case 'mistakes':
      // 何が本当か分からなくなり、視界が揺らいで途切れる
      a.edgeGlitch = Math.max(a.edgeGlitch, smooth(0, blackout, t))
      a.view.pitch = Math.sin(time * 3.1) * 0.03 * smooth(0, blackout, t)
      a.view.yaw = Math.sin(time * 2.3) * 0.05 * smooth(0, blackout, t)
      if (t > 1.2) a.signal = blink(time, 7, 0.5) ? 'lost' : 'on'
      break
    case 'erosion':
      // 部屋そのものが染みと霧に飲まれる
      a.stain = Math.max(a.stain, smooth(0, blackout, t))
      a.fog += 6 * smooth(0.5, blackout, t)
      a.redness = Math.max(a.redness, 0.9 * smooth(0, 2, t))
      a.edgeGlitch = Math.max(a.edgeGlitch, 0.8 * smooth(0, 2, t))
      a.lamp *= 1 - smooth(1.5, 3, t)
      if (t > 1.5) a.signal = 'lost'
      break
  }
  // 襲来と停電は断ち切るように、それ以外はゆっくり暗転する
  const sudden = !ESCALATION.slowBlackouts.includes(ending)
  a.blackout = Math.max(closed, smooth(sudden ? blackout - 0.08 : blackout - 1, blackout, t))
  // 暗転した後まで番組の声や砂嵐を残さない
  if (t >= blackout) a.signal = 'off'
}
