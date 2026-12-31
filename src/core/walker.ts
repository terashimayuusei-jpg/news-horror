import { MathUtils } from 'three/webgpu'
import { createElement } from '../ui/dom.ts'
import { isTurned, PHONE } from './device.ts'

export const WALK = {
  /** 歩く速さと、急ぐ速さ（m/秒） */
  speed: 2.1,
  hurry: 3.5,
  /** 足が止まるまで・動き出すまでの鋭さ */
  damping: 9,
  /** 1歩の長さ（m） */
  stride: 0.74,
  /** 1px 動かしたときに、視線が回る角度（ラジアン）。指は、画面の幅に対する角度 */
  mouse: 0.0021,
  drag: 4.2,
  maxPitch: 1.25,
  /** スマートフォンの、歩くための輪の半径（px） */
  stick: 58,
  /** 初めに手元の袋を見下ろす向きと、前を向くまでの秒数 */
  glance: -0.78,
  raise: [1.5, 3.1],
} as const

/** 歩ける所。長方形をつないで、道にする */
export interface Area {
  x: readonly [number, number]
  z: readonly [number, number]
}

export interface WalkPlan {
  /** 初めに立つ所と、向き。pitch から、しばらくして前を向く */
  start: { x: number; z: number; yaw: number; pitch: number }
  areas: readonly Area[]
  /** 立っている人など、途中で現れる邪魔な物があるか */
  blocks?(x: number, z: number): boolean
  /** 歩く速さの倍率 */
  speed?: number
}

export interface Walker {
  readonly x: number
  readonly z: number
  readonly yaw: number
  readonly pitch: number
  /** 歩いた長さ（m）。足音と、体の揺れに使う */
  readonly distance: number
  /** 今の速さ（m/秒） */
  readonly pace: number
  /** plan の初めに立ち、歩けるようにする */
  begin(plan: WalkPlan): void
  /** マウスは留めたまま、歩けなくする */
  hold(): void
  /** seconds は、歩き始めてからの秒数 */
  update(deltaSeconds: number, seconds: number): void
  /** マウスを画面の中に留め、動かすだけで見回せるようにする。ボタンを押した中で呼ぶ */
  capture(): void
  release(): void
  /** 操作の案内。歩き始めたら、空になる */
  hint(): string
  dispose(): void
}

const KEYS: Readonly<Record<string, readonly [number, number]>> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
}

/** 決定のキー */
const ACT_KEYS: ReadonlySet<string> = new Set(['KeyE', 'Enter', 'Space'])

const inside = ({ x, z }: Area, px: number, pz: number): boolean => px >= x[0] && px <= x[1] && pz >= z[0] && pz <= z[1]

/** 帰り道と部屋を歩く操作。onAct は、決定のキー（E・Enter・スペース）を押したとき。PC はキーとマウス、スマートフォンは画面の左半分で歩き、右半分で見回す。 */
export function createWalker(canvas: HTMLCanvasElement, first: WalkPlan, onAct: () => void): Walker {
  let plan = first
  const { start } = first
  let [x, z, yaw] = [start.x, start.z, start.yaw]
  let pitch = start.pitch
  let [vx, vz, distance] = [0, 0, 0]
  let active = false
  let looked = false
  const held = new Set<string>()

  const look = (dx: number, dy: number): void => {
    if (!active) return
    looked ||= Math.abs(dx) + Math.abs(dy) > 0.002
    yaw -= dx
    pitch = MathUtils.clamp(pitch - dy, -WALK.maxPitch, WALK.maxPitch)
  }

  // ---- PC ----
  const isLocked = (): boolean => document.pointerLockElement === canvas
  const capture = (): void => {
    if (PHONE || isLocked()) return
    // 留められない所では、押したまま動かして見回す。古いブラウザは Promise を返さない
    const asked: Promise<void> | undefined = canvas.requestPointerLock()
    asked?.catch((error: unknown) => console.info('マウスを留められないので、押したまま動かして見回します', error))
  }
  const release = (): void => {
    if (isLocked()) document.exitPointerLock()
  }
  const handleKeyDown = (event: KeyboardEvent): void => {
    held.add(event.code)
    if (!active) return
    if (event.code in KEYS || event.code === 'Space') event.preventDefault()
    if (!event.repeat && ACT_KEYS.has(event.code)) onAct()
  }
  const handleKeyUp = (event: KeyboardEvent): void => {
    held.delete(event.code)
  }

  // ---- スマートフォン ----
  const ring = createElement('div', 'walk-stick')
  const knob = createElement('div', '')
  ring.append(knob)
  if (PHONE) document.body.append(ring)
  /** 縦に持たれている間は、映像が右へ90度回っている */
  const viewPoint = ({ clientX, clientY }: PointerEvent): [number, number] => (isTurned() ? [clientY, window.innerWidth - clientX] : [clientX, clientY])
  const viewWidth = (): number => (isTurned() ? window.innerHeight : window.innerWidth)
  let stick: { id: number; from: [number, number]; push: [number, number] } | null = null
  let gaze: { id: number; at: [number, number] } | null = null
  const showStick = (): void => {
    const [left, top] = stick ? stick.from : [viewWidth() * 0.16, (isTurned() ? window.innerWidth : window.innerHeight) * 0.7]
    const [dx, dy] = stick ? stick.push : [0, 0]
    ring.style.transform = `translate(${left}px, ${top}px)`
    ring.dataset.held = String(stick !== null)
    knob.style.transform = `translate(${dx * WALK.stick}px, ${-dy * WALK.stick}px)`
  }

  const handleDown = (event: PointerEvent): void => {
    if (!active) return
    if (event.pointerType !== 'touch') {
      capture()
      return
    }
    const at = viewPoint(event)
    if (at[0] < viewWidth() / 2) stick ??= { id: event.pointerId, from: at, push: [0, 0] }
    else gaze ??= { id: event.pointerId, at }
  }
  const handleMove = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch') {
      if (isLocked() || event.buttons > 0) look(event.movementX * WALK.mouse, event.movementY * WALK.mouse)
      return
    }
    const at = viewPoint(event)
    if (stick?.id === event.pointerId) {
      const [dx, dy] = [(at[0] - stick.from[0]) / WALK.stick, (stick.from[1] - at[1]) / WALK.stick]
      const reach = Math.max(Math.hypot(dx, dy), 1)
      stick.push = [dx / reach, dy / reach]
    } else if (gaze?.id === event.pointerId) {
      const turn = WALK.drag / viewWidth()
      // 部屋と同じく、景色をつかんで引くように回す
      look((gaze.at[0] - at[0]) * turn, (gaze.at[1] - at[1]) * turn)
      gaze.at = at
    }
  }
  const handleUp = (event: PointerEvent): void => {
    if (stick?.id === event.pointerId) stick = null
    if (gaze?.id === event.pointerId) gaze = null
  }
  const letGo = (): void => {
    held.clear()
    stick = gaze = null
  }

  canvas.addEventListener('pointerdown', handleDown)
  canvas.addEventListener('pointermove', handleMove)
  for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const) canvas.addEventListener(type, handleUp)
  window.addEventListener('keydown', handleKeyDown)
  window.addEventListener('keyup', handleKeyUp)
  window.addEventListener('blur', letGo)

  const setActive = (next: boolean): void => {
    active = next
    ring.hidden = !next
  }
  setActive(false)

  return {
    get x() {
      return x
    },
    get z() {
      return z
    },
    get yaw() {
      return yaw
    },
    get pitch() {
      return pitch
    },
    get distance() {
      return distance
    },
    get pace() {
      return Math.hypot(vx, vz)
    },
    begin(next) {
      plan = next
      ;({ x, z, yaw, pitch } = plan.start)
      ;[vx, vz, distance] = [0, 0, 0]
      looked = false
      stick = gaze = null
      setActive(true)
    },
    hold() {
      letGo()
      setActive(false)
    },
    update(deltaSeconds, seconds) {
      if (!active) return
      // 自分で見回し始めたら、そこから任せる
      const [from, to] = WALK.raise
      if (!looked && seconds < to) pitch = plan.start.pitch * (1 - MathUtils.smootherstep(seconds, from, to))
      let [side, ahead] = stick ? stick.push : [0, 0]
      for (const code of held) {
        side += KEYS[code]?.[0] ?? 0
        ahead += KEYS[code]?.[1] ?? 0
      }
      const push = Math.min(Math.hypot(side, ahead), 1) / Math.max(Math.hypot(side, ahead), 1e-6)
      const hurrying = held.has('ShiftLeft') || held.has('ShiftRight') || (stick !== null && Math.hypot(...stick.push) > 0.97)
      const speed = (hurrying ? WALK.hurry : WALK.speed) * (plan.speed ?? 1) * push
      const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
      vx = MathUtils.damp(vx, (side * cos - ahead * sin) * speed, WALK.damping, deltaSeconds)
      vz = MathUtils.damp(vz, (-side * sin - ahead * cos) * speed, WALK.damping, deltaSeconds)
      // 壁に当たったら、沿って滑る
      const allowed = (px: number, pz: number): boolean => plan.areas.some((area) => inside(area, px, pz)) && (!plan.blocks?.(px, pz) || plan.blocks(x, z))
      const [nx, nz] = [x + vx * deltaSeconds, z + vz * deltaSeconds]
      const [fx, fz] = [x, z]
      if (allowed(nx, z)) x = nx
      else vx = 0
      if (allowed(x, nz)) z = nz
      else vz = 0
      distance += Math.hypot(x - fx, z - fz)
      if (PHONE) showStick()
    },
    capture,
    release() {
      release()
      letGo()
      setActive(false)
    },
    hint() {
      if (distance > 3) return ''
      if (PHONE) return '画面の左側で歩き、右側で見回す'
      return `W A S D か矢印キーで歩く　Shift で急ぐ　マウス${isLocked() ? '' : 'を押したまま動かすと'}で見回す`.replace('とで', 'と')
    },
    dispose() {
      release()
      canvas.removeEventListener('pointerdown', handleDown)
      canvas.removeEventListener('pointermove', handleMove)
      for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const) canvas.removeEventListener(type, handleUp)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', letGo)
      ring.remove()
    },
  }
}
