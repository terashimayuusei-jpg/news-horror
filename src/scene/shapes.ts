import { BoxGeometry, BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, LatheGeometry, TubeGeometry, Vector2, Vector3 } from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Vec3 } from '../broadcast/kit.ts'
import { createRandom } from '../broadcast/textures.ts'

/**
 * 面の向きに合わせ、実寸で模様を貼り直す。tile は1枚分の長さ（m）、upright は木目などを縦に使うか。
 * 壁のように並べて貼る物は、部屋の座標のまま渡すと、模様が隣とつながる。
 */
export function projectUv(source: BufferGeometry, tile: number, upright = false, shift = 0): BufferGeometry {
  const geometry = source.getIndex() ? source.toNonIndexed() : source
  const position = geometry.getAttribute('position')
  const uv = new Float32Array(position.count * 2)
  const [a, b, c, normal] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  for (let i = 0; i < position.count; i += 3) {
    const corners = [a, b, c].map((corner, k) => corner.fromBufferAttribute(position, i + k))
    normal.copy(b).sub(a).cross(c.clone().sub(a))
    const [nx, ny, nz] = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)]
    for (const [k, { x, y, z }] of corners.entries()) {
      const at = nx > ny && nx > nz ? [z, y] : ny > nz ? [x, z] : [x, y]
      const [u, v] = upright ? [at[1], at[0]] : at
      uv.set([u / tile + shift, v / tile + shift * 1.7], (i + k) * 2)
    }
  }
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return geometry
}

/**
 * 角を丸めた箱。模様は実寸で貼り、板ごとに違う所を使う。
 * 丸みの細かさは半径に合わせ、数mm の部品はただの箱にする（部屋の描画は、三角形の数で重くなる）。
 */
export function roundedBox([w, h, d]: Vec3, radius: number, tile = 1, upright = false): BufferGeometry {
  const corner = Math.min(radius, w / 2.01, h / 2.01, d / 2.01)
  const geometry = corner < 0.0025 ? new BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, corner < 0.012 ? 1 : 3, corner)
  return projectUv(geometry, tile, upright, (w * 7.3 + h * 3.1 + d * 5.7) % 1)
}

/** 点をなめらかに結ぶ管。取っ手・ホース・紐・水道管に使う。 */
export const pipe = (points: readonly Vec3[], radius: number, steps = 20, sides = 8, closed = false): BufferGeometry =>
  new TubeGeometry(new CatmullRomCurve3(points.map((point) => new Vector3(...point)), closed), steps, radius, sides, closed)

/** 断面（半径, 高さ）を Y 軸の周りに回した形。 */
export function turned(profile: readonly (readonly [number, number])[], segments = 24): BufferGeometry {
  return new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    segments,
  )
}

/** 角の丸い四角の断面を持つ器。profile は（正面までの幅の半分, 高さ）で、[幅, 奥行き] の比で潰す。家電の胴に使う。 */
export function shell(profile: readonly (readonly [number, number])[], [wide, deep]: readonly [number, number], corner = 4, segments = 48): BufferGeometry {
  const geometry = turned(profile, segments)
  const position = geometry.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)]
    const a = Math.atan2(z, x)
    const swell = (Math.abs(Math.cos(a)) ** corner + Math.abs(Math.sin(a)) ** corner) ** (-1 / corner)
    position.setXYZ(i, x * swell * wide, position.getY(i), z * swell * deep)
  }
  geometry.computeVertexNormals()
  // 面の継ぎ目を後ろへ回す
  return geometry.rotateY(Math.PI)
}

/** 布や紙のように曲がった面。at は u・v（0〜1）の位置を返し、u × v の向きが表になる。size は模様を貼る実寸（m）。 */
export function sheet(columns: number, rows: number, size: readonly [number, number], tile: number, at: (u: number, v: number) => Vec3): BufferGeometry {
  const position: number[] = []
  const uv: number[] = []
  const index: number[] = []
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const [u, v] = [i / columns, j / rows]
      position.push(...at(u, v))
      uv.push((u * size[0]) / tile, (v * size[1]) / tile)
    }
  }
  const row = columns + 1
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const k = j * row + i
      index.push(k, k + 1, k + row, k + 1, k + row + 1, k + row)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** 布の皺などに使う、なだらかなムラ（-1〜1）。1 進むごとに別の値へ移る。 */
export function createRelief(seed: number): (x: number, y: number) => number {
  const size = 32
  const random = createRandom(seed)
  const lattice = Float32Array.from({ length: size * size }, () => random() * 2 - 1)
  const at = (x: number, y: number): number => lattice[(((y % size) + size) % size) * size + (((x % size) + size) % size)]
  return (x, y) => {
    const [x0, y0] = [Math.floor(x), Math.floor(y)]
    const [fx, fy] = [x - x0, y - y0]
    const [sx, sy] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)]
    const top = at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx
    const bottom = at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx
    return top * (1 - sy) + bottom * sy
  }
}
