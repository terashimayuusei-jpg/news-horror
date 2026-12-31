import { Group, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, type PerspectiveCamera, SphereGeometry, type Texture } from 'three/webgpu'
import { texture, uniform } from 'three/tsl'
import { roundedBox } from '../../scene/shapes.ts'
import { addMesh, glow, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createPicture, type Ctx } from '../textures.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** スマートフォンを縦に構えた映像の、横と縦の比 */
const UPRIGHT = 9 / 16

/** 縦の映像の左右を塗る、黒い2枚の板。カメラのすぐ前に付いて回るので、後ろの物は描かれずに済む。 */
export function createPillarBars(): { object: Group; follow(camera: PerspectiveCamera): void } {
  const object = markDynamic(new Group())
  const black = new MeshBasicNodeMaterial({ color: 0x000000, fog: false })
  const [far, wide] = [0.4, 4]
  const bars = [-1, 1].map(() => {
    const bar = markDynamic(addMesh(object, new PlaneGeometry(wide, wide), black))
    bar.castShadow = false
    bar.receiveShadow = false
    bar.frustumCulled = false
    bar.renderOrder = -10
    return bar
  })
  return {
    object,
    follow(camera) {
      camera.updateMatrixWorld()
      object.position.copy(camera.position)
      object.quaternion.copy(camera.quaternion)
      // 映像のうち、ワイプと帯を避けた範囲（FOOTAGE_FRAME）の中央に、縦長の窓を残す
      const reach = Math.tan((camera.fov * Math.PI) / 360) * far
      const [middle, half] = [0.0489 * reach, 0.6875 * UPRIGHT * reach]
      bars.forEach((bar, i) => {
        const side = i * 2 - 1
        bar.position.set(middle + side * (half + wide / 2), 0, -far)
      })
    },
  }
}

/** 目撃マップの大きさ（m）と、絵の画素数 */
const MAP = { size: [1.6, 1.2], pixels: [1024, 768] } as const

/** 正しい目撃の場所（px と日付）。どれも、山沿いの北側 */
const SIGHTINGS = [[232, 246, '4日'], [402, 214, '11日'], [548, 262, '17日'], [706, 208, '23日'], [842, 254, '28日']] as const

/** ANM-91 で増えていく印（px と日付）。正しい印と同じ形のまま、山から市街地の真ん中へ下りてくる */
const APPROACH = [[628, 372, '29日'], [556, 478, '30日'], [612, 566, '今夜']] as const

function paintMark(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.fillStyle = '#e8e4d8'
  ctx.beginPath()
  ctx.arc(x, y, r * 1.24, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#b81c14'
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

/** 印と日付。正しい目撃の場所にも、増えていく印にも使う */
function paintSighting(ctx: Ctx, x: number, y: number, date: string): void {
  paintMark(ctx, x, y, 17)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `800 28px ${JP_FONT}`
  ctx.lineWidth = 6
  ctx.strokeStyle = '#d8d6c6'
  ctx.strokeText(date, x, y + 42)
  ctx.fillStyle = '#6c100c'
  ctx.fillText(date, x, y + 42)
}

function createMapPicture(): Texture {
  return createPicture(...MAP.pixels, 910, (ctx, w, h, random) => {
    ctx.fillStyle = '#a7aa9a'
    ctx.fillRect(0, 0, w, h)
    // 北の山。等高線を重ねる
    const foot = (x: number): number => 330 + 26 * Math.sin(x / 90) + 14 * Math.sin(x / 37 + 1)
    ctx.fillStyle = '#6f8a5e'
    ctx.beginPath()
    ctx.moveTo(0, 90)
    ctx.lineTo(w, 90)
    for (let x = w; x >= 0; x -= 12) ctx.lineTo(x, foot(x))
    ctx.fill()
    ctx.lineWidth = 1.6
    for (let i = 1; i < 9; i++) {
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(48, 62, 34, 0.75)' : 'rgba(48, 62, 34, 0.4)'
      ctx.beginPath()
      for (let x = 0; x <= w; x += 8) {
        const y = foot(x) - i * 26 - 13 * Math.sin(x / (52 + i * 4) + i * 1.3)
        if (x === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
    // 市街地の区画
    for (let y = 392; y < h - 74; y += 21) {
      for (let x = 14; x < w; x += 26) {
        if (y < foot(x) + 34 + random() * 40 || random() < 0.13) continue
        ctx.fillStyle = random() < 0.2 ? '#8b8d86' : '#96978d'
        ctx.fillRect(x + random() * 3, y + random() * 3, 14 + random() * 7, 10 + random() * 6)
      }
    }
    const line = (points: readonly (readonly [number, number])[], tone: string, width: number): void => {
      ctx.strokeStyle = tone
      ctx.lineWidth = width
      ctx.lineJoin = 'round'
      ctx.beginPath()
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      ctx.stroke()
    }
    line([[300, 90], [322, 210], [286, 330], [330, 450], [300, 580], [340, 768]], '#5c86a4', 13)
    const roads = [[[0, 440], [330, 424], [700, 452], [1024, 420]], [[0, 590], [420, 572], [1024, 604]], [[520, 340], [534, 560], [510, 768]], [[790, 330], [778, 600], [800, 768]]] as const
    for (const road of roads) line(road, '#63655f', 11)
    for (const road of roads) line(road, '#c9c6b8', 7)
    line([[0, 520], [500, 512], [1024, 534]], '#3c3e3c', 5)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `700 34px ${JP_FONT}`
    ctx.fillStyle = '#26331c'
    ctx.fillText('北部（山沿い）', 150, 140)
    ctx.fillStyle = '#2c2e2c'
    ctx.fillText('西区', 130, 496)
    ctx.fillText('東区', 900, 496)
    ctx.fillText('中央', 440, 646)
    for (const [x, y, date] of SIGHTINGS) paintSighting(ctx, x, y, date)
    ctx.fillStyle = '#23402c'
    ctx.fillRect(0, 0, w, 90)
    ctx.fillStyle = '#c8c8b8'
    ctx.font = `900 52px ${JP_FONT}`
    ctx.fillText('クマの目撃マップ　12月', w / 2, 47)
    ctx.fillStyle = '#bdbbab'
    ctx.fillRect(0, h - 72, w, 72)
    paintMark(ctx, 60, h - 36, 16)
    ctx.fillStyle = '#26282a'
    ctx.font = `700 34px ${JP_FONT}`
    ctx.textAlign = 'left'
    ctx.fillText('目撃された場所（5件）', 96, h - 35)
    ctx.textAlign = 'right'
    ctx.fillText('市 農林課', w - 40, h - 35)
  })
}

/** 増える印の1つ分。地図の絵の 160px 四方を、2倍の細かさで描く */
const PATCH = 160
const createMarkPicture = (date: string): Texture =>
  createPicture(PATCH * 2, PATCH * 2, 911, (ctx) => {
    ctx.clearRect(0, 0, PATCH * 2, PATCH * 2)
    ctx.scale(2, 2)
    paintSighting(ctx, PATCH / 2, PATCH / 2, date)
  })

export interface SightingMap {
  /** 原点は板の中央の足元。板の中心の高さは、立て札で 1.45m */
  object: Group
  /** 印の増える所。ANM-91 の指摘の範囲 */
  target: Group
  /** 地面に立てる脚を見せるか */
  setLegs(standing: boolean): void
  /** 増えた印の数（0〜3）。端数は、滲み出てくる途中 */
  setApproach(count: number): void
}

export const MAP_HEIGHT = 1.45

/** クマが目撃された場所の地図。市の対策室の壁に掛かる。 */
export function createSightingMap(library: SurfaceLibrary): SightingMap {
  const object = new Group()
  const [w, h] = MAP.size
  const board = new Group()
  addMesh(board, roundedBox([w + 0.07, h + 0.07, 0.035], 0.008, 1), library.material('paintedMetal', 0x8c9290, 0.4), [0, MAP_HEIGHT, 0])
  addMesh(board, new PlaneGeometry(w, h), new MeshStandardNodeMaterial({ map: createMapPicture(), roughness: 0.75 }), [0, MAP_HEIGHT, 0.019])
  const legs = new Group()
  for (const s of [-1, 1]) addMesh(legs, worldBox(0.06, MAP_HEIGHT + 0.55, 0.05), library.material('wood', 0x7a6a54), [s * (w / 2 - 0.12), (MAP_HEIGHT + 0.55) / 2, -0.05])
  mergeStatic(legs)
  markDynamic(legs)
  object.add(board, legs)
  const at = ([x, y]: readonly [number, number]): Vec3 => [(x / MAP.pixels[0] - 0.5) * w, MAP_HEIGHT + (0.5 - y / MAP.pixels[1]) * h, 0.024]
  const target = new Group()
  // 指摘の範囲は、印の通り道
  for (const point of [[410, 306], [700, 664]] as const) {
    const corner = new Mesh(new PlaneGeometry(0.001, 0.001))
    corner.position.set(...at(point))
    corner.visible = false
    markDynamic(corner)
    target.add(corner)
  }
  object.add(target)
  const size = (PATCH / MAP.pixels[0]) * w
  const marks = APPROACH.map(([x, y, date], i) => {
    const picture = createMarkPicture(date)
    const shown = uniform(0)
    const material = new MeshStandardNodeMaterial({ map: picture, transparent: true, depthWrite: false, roughness: 0.75 })
    material.opacityNode = texture(picture).a.mul(shown)
    const mark = markDynamic(addMesh(object, new PlaneGeometry(size, size), material, at([x, y])))
    mark.castShadow = false
    mark.renderOrder = i + 1
    mark.frustumCulled = false
    return shown
  })
  markDynamic(object)
  mergeStatic(board)
  return {
    object,
    target,
    setLegs(standing) {
      legs.visible = standing
    },
    setApproach(count) {
      for (const [i, mark] of marks.entries()) mark.value = smooth(0, 1, count - i)
    },
  }
}

/**
 * 住民の撮った縦の映像を流す画面。中は浅い箱で、同じクマを小さく、薄く潰して入れて映す。原点は画面の下端の中央。
 * 潰しても、正面からは映像に見える（面の向きも手前へ揃うので、画面らしく平たい陰影になる）
 */
export const PHONE_SCREEN = { width: 1.12, height: 0.66, deep: 0.1, scale: 0.059, ground: 0.224 } as const

export interface PhoneMonitor {
  object: Group
  /** 縦の映像の出る面。ANM-90 の指摘の範囲 */
  target: Group
  /** クマを歩かせる所。1 が、実物の 1m */
  stage: Group
}

/** 2階の窓から見下ろした通り。画面の中の映像で、実際の中継の現場（createBearTown）と同じ並び */
function createStreetPicture(): Texture {
  return createPicture(1024, 603, 913, (ctx, pw, ph, random) => {
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, pw, ph)
    const half = (ph * UPRIGHT) / 2
    ctx.beginPath()
    ctx.rect(pw / 2 - half, 0, half * 2, ph)
    ctx.clip()
    const [eye, lens, level] = [5.2, 1300, ph * 0.2]
    const at = (x: number, y: number, z: number): [number, number] => [pw / 2 + (x / z) * lens, level + ((eye - y) / z) * lens]
    const area = (tone: string, points: readonly Vec3[]): void => {
      ctx.fillStyle = tone
      ctx.beginPath()
      points.forEach(([x, y, z], i) => (i ? ctx.lineTo(...at(x, y, z)) : ctx.moveTo(...at(x, y, z))))
      ctx.fill()
    }
    ctx.fillStyle = '#8f9a9e'
    ctx.fillRect(0, 0, pw, ph)
    ctx.fillStyle = '#59645a'
    ctx.beginPath()
    ctx.moveTo(0, level + 20)
    for (let x = 0; x <= pw; x += 8) ctx.lineTo(x, level - 62 - 18 * Math.sin(x / 47) - 7 * Math.sin(x / 13))
    ctx.lineTo(pw, level + 20)
    ctx.fill()
    area('#6c6a60', [[-40, 0, 11], [40, 0, 11], [40, 0, 300], [-40, 0, 300]])
    area('#5a5c5e', [[-2.4, 0, 11], [2.4, 0, 11], [2.4, 0, 120], [-2.4, 0, 120]])
    for (const s of [-1, 1]) area('#a8a89e', [[s * 2.1, 0, 11], [s * 2.2, 0, 11], [s * 2.2, 0, 120], [s * 2.1, 0, 120]])
    for (const z of [62, 54, 46, 38, 30, 22, 14]) {
      for (const s of [-1, 1]) {
        const [wall, shade] = [['#857f72', '#6f7a80', '#8a7f74', '#7a7d78'][(z + s) & 3], ['#625d54', '#525b60', '#665e56', '#5a5c58'][(z + s) & 3]]
        const x = s * 4.6
        area(shade, [[x, 0, z], [x, 5.6, z], [x, 5.6, z + 6], [x, 0, z + 6]])
        area(wall, [[x, 0, z], [x, 5.6, z], [x + s * 7, 5.6, z], [x + s * 7, 0, z]])
        area('#3a3f45', [[x - s * 0.5, 5.4, z - 0.4], [x + s * 3.5, 7.4, z - 0.4], [x + s * 7.4, 5.4, z - 0.4]])
        area('#454b52', [[x - s * 0.5, 5.4, z - 0.4], [x + s * 3.5, 7.4, z - 0.4], [x + s * 3.5, 7.4, z + 6], [x - s * 0.5, 5.4, z + 6]])
        for (const [y, k] of [[1.1, 1.2], [3.9, 1.2], [3.9, 3.8]] as const) area('#252c33', [[x, y, z + k], [x, y + 1.1, z + k], [x, y + 1.1, z + k + 1.5], [x, y, z + k + 1.5]])
        area('#77766e', [[s * 3, 0, z], [s * 3, 1.3, z], [s * 3, 1.3, z + 6.4], [s * 3, 0, z + 6.4]])
      }
    }
    for (const [x, z] of [[-2.7, 42], [-2.7, 19]] as const) area('#7c7a74', [[x - 0.13, 0, z], [x - 0.1, 9, z], [x + 0.1, 9, z], [x + 0.13, 0, z]])
    ctx.strokeStyle = 'rgba(28, 30, 32, 0.8)'
    ctx.lineWidth = 1.5
    for (const y of [8.6, 8.2]) {
      ctx.beginPath()
      ctx.moveTo(...at(-2.7, y, 12))
      ctx.lineTo(...at(-2.7, y, 90))
      ctx.stroke()
    }
    // スマートフォンらしい、粗い粒
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = random() < 0.5 ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.07)'
      ctx.fillRect(pw / 2 - half + random() * half * 2, random() * ph, 2, 2)
    }
  })
}

export function createPhoneMonitor(library: SurfaceLibrary): PhoneMonitor {
  const object = new Group()
  const { width: w, height: h, deep, ground, scale } = PHONE_SCREEN
  const shell = library.material('paintedMetal', 0x24272a, 0.2)
  const rim = 0.032
  for (const s of [-1, 1]) {
    addMesh(object, roundedBox([rim, h + rim * 2, deep], 0.006), shell, [s * (w / 2 + rim / 2), h / 2, -deep / 2])
    addMesh(object, roundedBox([w, rim, deep], 0.006), shell, [0, h / 2 + (s * (h + rim)) / 2, -deep / 2])
  }
  addMesh(object, new PlaneGeometry(w + rim, h + rim), glow(0xffffff, 0.62, createStreetPicture()), [0, h / 2, -deep + 0.004]).castShadow = false
  addMesh(object, new PlaneGeometry(w + rim, h + rim).rotateY(Math.PI), shell, [0, h / 2, -deep])
  const plate = createPicture(512, 64, 914, (ctx, pw, ph) => {
    ctx.fillStyle = '#1c1f22'
    ctx.fillRect(0, 0, pw, ph)
    ctx.fillStyle = '#a8aca8'
    ctx.font = `700 34px ${JP_FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('住民の撮影した映像　けさ', pw / 2, ph / 2 + 2)
  })
  addMesh(object, new PlaneGeometry(0.6, 0.075), new MeshStandardNodeMaterial({ map: plate, roughness: 0.6 }), [0, -0.095, -0.028])
  addMesh(object, roundedBox([0.64, 0.09, 0.02], 0.005), shell, [0, -0.095, -0.04])
  addMesh(object, new SphereGeometry(0.006, 10, 8), glow(0xff3a1c, 3), [w / 2 - 0.02, h + rim / 2, 0.002]).castShadow = false
  const target = new Group()
  for (const s of [-1, 1]) {
    const corner = new Mesh(new PlaneGeometry(0.001, 0.001))
    corner.position.set((s * h * UPRIGHT) / 2, h * (0.33 + s * 0.17), -deep / 2)
    corner.visible = false
    target.add(corner)
  }
  object.add(markDynamic(target))
  const stage = markDynamic(new Group())
  stage.position.set(0, ground, -deep * 0.5)
  stage.scale.set(scale, scale, scale * 0.12)
  object.add(stage)
  mergeStatic(object)
  markDynamic(object)
  return { object, target, stage }
}
