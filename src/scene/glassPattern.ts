export type Point = readonly [number, number]

/** 凸多角形を、直線の片側（n・p <= d）で切り取る。 */
export function clip(polygon: readonly Point[], nx: number, ny: number, d: number): Point[] {
  const result: Point[] = []
  for (const [i, a] of polygon.entries()) {
    const b = polygon[(i + 1) % polygon.length]
    const [da, db] = [a[0] * nx + a[1] * ny - d, b[0] * nx + b[1] * ny - d]
    if (da <= 0) result.push(a)
    if (da < 0 !== db < 0 && da !== db) {
      const t = da / (da - db)
      result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  }
  return result
}

/** 破片の輪を切る所。中心からの遠さ（m、最短・最長）と、そこで割れる確率 */
const CUTS = [[0.014, 0.045, 1], [0.06, 0.15, 0.85], [0.19, 0.38, 0.65], [0.5, 0.85, 0.45]] as const

export interface Shard {
  outline: Point[]
  /** 割れ始めの点から、破片の真ん中までの遠さ（m） */
  reach: number
}

/**
 * 板ガラスの割れ方。1点から不揃いな間隔で筋が走り、筋と筋の間が、ばらばらの遠さと傾きで折れる。
 * 同じ遠さで輪につなぐと、蜘蛛の巣の絵に見えるため、隣どうしの切れ目を揃えない。rect は左・下・右・上。
 */
export function shatterPane([left, low, right, high]: readonly [number, number, number, number], [ix, iy]: Point, rays: number, random: () => number): Shard[] {
  const between = (from: number, to: number): number => from + (to - from) * random()
  const shares = Array.from({ length: rays }, () => 0.3 + random() ** 1.6 * 1.7)
  const total = shares.reduce((sum, share) => sum + share, 0)
  const shards: Shard[] = []
  const add = (outline: Point[]): void => {
    if (outline.length < 3) return
    const [cx, cy] = [outline.reduce((sum, [x]) => sum + x, 0) / outline.length, outline.reduce((sum, [, y]) => sum + y, 0) / outline.length]
    shards.push({ outline, reach: Math.hypot(cx - ix, cy - iy) })
  }
  let turn = random() * Math.PI * 2
  for (const share of shares) {
    const [from, to] = [turn, turn + Math.min((share / total) * Math.PI * 2, 2.9)]
    turn += (share / total) * Math.PI * 2
    let rest: Point[] = [[left, low], [right, low], [right, high], [left, high]]
    for (const [nx, ny] of [[Math.sin(from), -Math.cos(from)], [-Math.sin(to), Math.cos(to)]]) rest = clip(rest, nx, ny, nx * ix + ny * iy)
    const middle = (from + to) / 2
    for (const [near, far, chance] of CUTS) {
      if (random() > chance) continue
      const tilt = middle + between(-0.62, 0.62)
      const [nx, ny] = [Math.cos(tilt), Math.sin(tilt)]
      const d = nx * ix + ny * iy + between(near, far)
      add(clip(rest, nx, ny, d))
      rest = clip(rest, -nx, -ny, -d)
      if (rest.length < 3) break
    }
    if (rest.length < 3) continue
    // 遠くの広い破片は、途中で枝分かれした筋が、もう1本走る
    if (to - from > 0.3 && random() < 0.75) {
      const split = middle + between(-0.3, 0.3)
      const start = between(0.1, 0.4)
      const [px, py] = [ix + Math.cos(middle) * start, iy + Math.sin(middle) * start]
      const [nx, ny] = [Math.sin(split), -Math.cos(split)]
      const d = nx * px + ny * py
      add(clip(rest, nx, ny, d))
      add(clip(rest, -nx, -ny, -d))
    } else add(rest)
  }
  return shards
}
