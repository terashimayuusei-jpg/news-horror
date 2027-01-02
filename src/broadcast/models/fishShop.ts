import { Color, CylinderGeometry, DoubleSide, Group, MathUtils, MeshStandardNodeMaterial, PlaneGeometry, RepeatWrapping, SphereGeometry } from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, glow, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { addSign, createLettering, createSalmonTray } from './goods.ts'
import { brush } from './props.ts'

/** 1本のままの塩ザケ。頭は +X、背が +Y で、横を向く。長さは約0.76m、原点は胴の中央。 */
export function createWholeSalmon(seed: number): Group {
  const fish = new Group()
  const relief = createRelief(seed)
  const wet = brush(0.36, 0.12)
  const thin = new MeshStandardNodeMaterial({ color: 0x343e44, roughness: 0.5, side: DoubleSide })
  /** 頭から尾までの、胴の高さの半分 */
  const depth = (t: number): number => 0.083 * Math.sin(Math.min(1, t * 1.32 + 0.05) * Math.PI * 0.5) * (1 - 0.8 * Math.max(0, (t - 0.42) / 0.58) ** 1.5)
  const body = sheet(44, 28, [1, 1], 1, (u, v) => {
    const a = v * Math.PI * 2
    const half = depth(u)
    return [0.33 - u * 0.62, Math.cos(a) * half - (u < 0.2 ? (0.2 - u) * 0.05 : 0), Math.sin(a) * half * 0.46]
  })
  // 背は青黒く、腹は銀色。小さな黒い点が散る
  wet(fish, body, (x, y, z) => {
    const back = MathUtils.clamp((y + 0.02) / 0.06, 0, 1)
    const spot = back > 0.3 && relief(x * 95, y * 95 + z * 40) > 0.52 ? 0.45 : 1
    return new Color(0xa6aaa8).lerp(new Color(0x2c3a44), back).multiplyScalar((0.9 + 0.14 * relief(x * 40, y * 60)) * spot)
  })
  const fin = (points: readonly (readonly [number, number])[], lift: number): void => {
    wet(fish, sheet(6, 4, [1, 1], 1, (u, v) => {
      const k = u * (points.length - 1)
      const i = Math.min(points.length - 2, Math.floor(k))
      const [a, b] = [points[i], points[i + 1]]
      const [x, y] = [a[0] + (b[0] - a[0]) * (k - i), a[1] + (b[1] - a[1]) * (k - i)]
      return [x, lift + (y - lift) * v, 0]
    }), 0x39444a).material = thin
  }
  fin([[-0.02, 0.1], [-0.04, 0.125], [-0.1, 0.085], [-0.12, 0.07]], 0.055)
  fin([[-0.12, -0.065], [-0.14, -0.1], [-0.18, -0.075], [-0.2, -0.045]], -0.035)
  fin([[0.06, -0.09], [0.03, -0.125], [0.0, -0.1], [-0.02, -0.08]], -0.06)
  for (const s of [-1, 1]) wet(fish, sheet(6, 5, [1, 1], 1, (u, v) => [-0.28 - u * 0.12, s * (0.012 + v * (0.02 + u * 0.085)), 0]), 0x343e44).material = thin
  // 目とえら
  for (const s of [-1, 1]) {
    wet(fish, new SphereGeometry(0.008, 12, 8).scale(1, 1, 0.5), 0x14181a, [0.285, 0.004, s * 0.0195])
    wet(fish, pipe([[0.225, 0.045, s * 0.03], [0.208, 0.0, s * 0.036], [0.222, -0.045, s * 0.026]], 0.0022, 14, 5), 0x4c5250)
  }
  return fish
}

/** 鮮魚店の店先と中。氷を敷いた台・奥の冷蔵の棚・吊るした塩ザケ・店の名の看板。原点は間口の中央の地面で、通りの側が +Z。間口は 5.6m。 */
export function createFishShop(library: SurfaceLibrary): Group {
  const shop = new Group()
  const random = createRandom(521)
  const [matte, wet, steel] = [brush(0.85), brush(0.3, 0, true), brush(0.35, 0.7)]
  const [w, deep, high] = [5.6, 4.2, 2.75]
  // 奥と横の壁は、白いタイル張り
  const tiles = createPicture(512, 512, 522, (ctx, pw, ph, roll) => {
    ctx.fillStyle = '#6c7472'
    ctx.fillRect(0, 0, pw, ph)
    for (let i = 0; i < 8; i++) for (let k = 0; k < 8; k++) {
      const shade = 152 + roll() * 14
      ctx.fillStyle = `rgb(${shade}, ${shade + 5}, ${shade + 2})`
      ctx.fillRect(i * 64 + 2, k * 64 + 2, 60, 60)
    }
  })
  tiles.wrapS = tiles.wrapT = RepeatWrapping
  const wall = new MeshStandardNodeMaterial({ map: tiles, roughness: 0.32 })
  addMesh(shop, sheet(1, 1, [w / 0.8, high / 0.8], 1, (u, v) => [(u - 0.5) * w, v * high, -deep]), wall)
  for (const s of [-1, 1]) addMesh(shop, sheet(1, 1, [deep / 0.8, high / 0.8], 1, (u, v) => [(s * w) / 2, v * high, s < 0 ? -u * deep : -deep + u * deep]), wall)
  addMesh(shop, worldBox(w, 0.08, deep, 1.6), library.material('concrete', 0x7c807c, 0.1), [0, -0.035, -deep / 2])
  addMesh(shop, worldBox(w + 0.6, 0.1, deep, 2.4), library.material('interior', 0x9a9c96), [0, high + 0.05, -deep / 2]).castShadow = false
  for (const s of [-1, 1]) addMesh(shop, worldBox(0.34, high + 1.2, 0.3, 2.4), library.material('weathered', 0x9a948a), [s * (w / 2 + 0.17), (high + 1.2) / 2, -0.1])
  // 看板と、短い日よけ
  addMesh(shop, roundedBox([w + 0.7, 0.72, 0.16], 0.02, 1.4), library.material('wood', 0x7a5a3c), [0, high + 0.62, 0.02])
  addSign(shop, [0, high + 0.62, 0.105], [w * 0.74, 0.58], ['鮮魚 魚政'], '#7a6244', '#1c1612')
  const stripes = createPicture(512, 64, 523, (ctx, pw, ph) => {
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = i % 2 ? '#a8a598' : '#1c4470'
      ctx.fillRect((i * pw) / 16, 0, pw / 16 + 1, ph)
    }
  })
  addMesh(shop, sheet(40, 5, [1, 1], 1, (u, v) => [(u - 0.5) * (w + 0.5), high + 0.22 - (1 - v) * 0.34, 0.1 + (1 - v) * 0.72 + 0.008 * Math.sin(u * 60) * (1 - v)]), new MeshStandardNodeMaterial({ map: stripes, roughness: 0.85, side: DoubleSide }))
  // 通りへ張り出した、氷の台。手前へ傾け、切り身と丸ごとの魚を並べる
  const icy = createRelief(524)
  const bench = new Group()
  addMesh(bench, worldBox(w - 0.5, 0.58, 1.05, 1.2), library.material('paintedMetal', 0x6c7a80, 0.4), [0, 0.29, 0])
  wet(bench, sheet(120, 24, [1, 1], 1, (u, v) => {
    const [x, z] = [(u - 0.5) * (w - 0.56), 0.5 - v]
    return [x, 0.66 - z * 0.24 + 0.018 * icy(x * 26, z * 26) + 0.012 * icy(x * 60, z * 60), z]
  }), (x, _y, z) => new Color(0x9caab0).multiplyScalar(0.86 + 0.18 * icy(x * 50, z * 50)))
  steel(bench, roundedBox([w - 0.46, 0.1, 0.03], 0.008), 0x9ca2a4, [0, 0.55, 0.53])
  for (const [x, turn] of [[-1.55, 0.03], [0.12, -0.02]] as const) {
    const tray = createSalmonTray()
    tray.position.set(x, 0.655, 0.02)
    tray.rotation.set(0.235, turn, 0)
    bench.add(tray)
  }
  for (let i = 0; i < 4; i++) {
    const fish = createWholeSalmon(530 + i)
    fish.position.set(1.72 + (i % 2) * 0.05, 0.77 - (-0.36 + i * 0.22) * 0.24, -0.36 + i * 0.22)
    fish.rotation.set(-Math.PI / 2 + 0.235, 0, 0.04 * (i % 3) - 0.04)
    bench.add(fish)
  }
  addSign(bench, [-1.55, 0.72, 0.5], [0.52, 0.2], ['サケ切り身', '1切れ 280円'], '#b8b29a', '#1c3c7a', -0.2)
  addSign(bench, [0.12, 0.72, 0.5], [0.52, 0.2], ['甘塩ザケ', '1切れ 300円'], '#b8b29a', '#a02018', -0.2)
  addSign(bench, [1.72, 0.72, 0.5], [0.5, 0.2], ['新巻ザケ 1本', '4,800円'], '#b8b29a', '#a02018', -0.2)
  bench.position.set(0, 0, 0.15)
  shop.add(bench)
  // 軒の内側に、縄で吊るした塩ザケ
  addMesh(shop, new CylinderGeometry(0.018, 0.018, w - 0.4, 12).rotateZ(Math.PI / 2), library.material('paintedMetal', 0x8a9092, 0.6), [0, 2.5, -0.75])
  for (let i = 0; i < 5; i++) {
    const [fish, x] = [createWholeSalmon(540 + i), 0.75 + i * 0.36]
    fish.position.set(x, 1.98, -0.75)
    fish.rotation.set(0, 0.5 + (random() - 0.5) * 0.5, -Math.PI / 2)
    shop.add(fish)
    matte(shop, pipe([[x, 2.5, -0.75], [x + 0.012, 2.43, -0.75], [x, 2.36, -0.75]], 0.007, 8, 6), 0x9a8252)
  }
  // 奥の冷蔵の棚と、発泡スチロールの箱
  addMesh(shop, worldBox(3.2, 1.95, 0.6, 1.2), library.material('paintedMetal', 0x8c9496, 0.3), [-0.9, 0.98, -deep + 0.32])
  for (let i = 0; i < 3; i++) {
    const y = 0.5 + i * 0.5
    addMesh(shop, new PlaneGeometry(3, 0.42), glow(0xb4c4c8, 0.32), [-0.9, y + 0.2, -deep + 0.625]).castShadow = false
    steel(shop, roundedBox([3.02, 0.03, 0.22], 0.006), 0x9ca2a4, [-0.9, y - 0.02, -deep + 0.72])
    for (let k = 0; k < 11; k++) {
      const x = -2.26 + k * 0.27
      wet(shop, roundedBox([0.21, 0.035, 0.15], 0.012), [0xa08a80, 0xa85c3c, 0x8c9498, 0xb09a88][(k + i * 3) % 4], [x, y + 0.02, -deep + 0.74])
      matte(shop, roundedBox([0.22, 0.012, 0.16], 0.004), 0xa4aaa8, [x, y + 0.002, -deep + 0.74])
    }
  }
  for (const [x, y, z, turn] of [[1.6, 0, -3.4, 0.05], [1.62, 0.3, -3.4, -0.04], [1.58, 0.6, -3.42, 0.08], [2.2, 0, -3.3, -0.1], [2.2, 0.3, -3.32, 0.02], [-2.3, 0, 0.98, 0.1], [-2.28, 0.3, 0.96, 0]] as const) {
    matte(shop, roundedBox([0.52, 0.26, 0.38], 0.02), 0x9ca2a0, [x, y + 0.13, z], [0, turn, 0])
    matte(shop, roundedBox([0.54, 0.035, 0.4], 0.012), 0xa8aeac, [x, y + 0.277, z], [0, turn, 0])
    addSign(shop, [x + Math.sin(turn) * 0.193, y + 0.14, z + Math.cos(turn) * 0.193], [0.3, 0.1], ['鮮魚'], '#9ca2a0', '#1c3c7a')
  }
  // 壁の短冊と、裸電球
  const slip = createLettering([0.34, 0.12], '#b0a98f', '#2a2018', ['本日のおすすめ'])
  addMesh(shop, new PlaneGeometry(0.5, 0.18), new MeshStandardNodeMaterial({ map: slip, roughness: 0.85 }), [1.95, 2.0, -deep + 0.02])
  for (const [i, text] of ['ブリ 切り身 380円', 'タラ 切り身 260円', 'イクラ しょうゆ漬け', 'あら汁セット 450円'].entries()) addSign(shop, [1.95, 1.78 - i * 0.18, -deep + 0.02], [0.92, 0.14], [text], '#b0a98f', '#2a2018')
  for (const at of BULBS) {
    matte(shop, new CylinderGeometry(0.004, 0.004, high - at[1], 5), 0x181818, [at[0], (high + at[1]) / 2, at[2]])
    matte(shop, turned([[0.02, 0.06], [0.05, 0.05], [0.17, -0.03], [0.175, -0.035], [0.05, 0.035], [0, 0.04]], 28), 0x2c5a48, at)
    addMesh(shop, new SphereGeometry(0.042, 14, 10), glow(0xffcf90, 4), [at[0], at[1] - 0.02, at[2]]).castShadow = false
  }
  return shop
}

const BULBS: readonly Vec3[] = [[-1.7, 2.2, 0.05], [-0.1, 2.2, 0.05], [2.45, 2.2, 0.05]]
