/**
 * スマートフォンやタブレットで開いたか。画質（QUALITY）と操作・画面の並べ方を切り替える。
 * デスクトップ版（Electron）は、タッチ画面の PC でも、いつもの画質のままにする。
 * 番組の構成の試算（tools/verify/program.mjs）は、画面のない所で動く
 */
export const PHONE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches && !navigator.userAgent.includes('Electron')

/** 縦に持たれているか。画面を横長のまま90度回して映す（style.css の data-turned）ので、回転を止めている端末でも、横に持てば遊べる */
export const isTurned = (): boolean => PHONE && window.innerHeight > window.innerWidth

/** ゲームを映す大きさ。縦に持たれている間は、縦と横を入れ替える */
export function viewSize(): { width: number; height: number } {
  const { innerWidth, innerHeight } = window
  return isTurned() ? { width: innerHeight, height: innerWidth } : { width: innerWidth, height: innerHeight }
}

let awake: WakeLockSentinel | null = null
const report = (error: unknown): void => console.info('この端末では使えません', error)

/** 観ているだけの間に、画面が消えないようにする。裏に回ると外れるので、戻るたびに頼み直す */
function keepAwake(): void {
  if (document.hidden || (awake && !awake.released) || !('wakeLock' in navigator)) return
  navigator.wakeLock.request('screen').then((lock) => {
    awake = lock
  }, report)
}

/** スマートフォンで遊び始めるときに、ボタンを押した中で呼ぶ。全画面にし、画面が消えないようにする。どちらも、できない端末ではそのまま続ける */
export function settleIn(): void {
  if (!PHONE) return
  if (document.fullscreenEnabled && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(report)
  document.removeEventListener('visibilitychange', keepAwake)
  document.addEventListener('visibilitychange', keepAwake)
  keepAwake()
}
