import {
  AdditiveBlending, CircleGeometry, Color, CylinderGeometry, DoubleSide, FogExp2, Group, HalfFloatType, HemisphereLight, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, LinearSRGBColorSpace, Matrix4, Mesh, MeshBasicMaterial,
  MeshBasicNodeMaterial, MeshLambertNodeMaterial, MeshStandardNodeMaterial, Object3D, PerspectiveCamera, PlaneGeometry, PointLight, RenderTarget, Scene, type Texture, type WebGPURenderer,
} from 'three/webgpu'
import { attribute, float, max, mix, mx_worley_noise_float, normalMap, positionWorld, sin, smoothstep, texture, time, uniform, uv, vec2, vec3 } from 'three/tsl'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import type { YardEvent } from '../anomaly/anomalies.ts'
import { ESCALATION, meatFall, TIMELINE, yardFlicker, yardPass } from '../anomaly/escalation.ts'
import { addCable, addMesh, clamp01, markDynamic, mergeStatic, smooth, type SurfaceLibrary, type Vec3, worldBox } from '../broadcast/kit.ts'
import { finishMaterials } from '../broadcast/finish.ts'
import { REALISM } from '../broadcast/broadcastConfig.ts'
import type { Reflections } from '../broadcast/reflections.ts'
import { createHotAirBalloon } from '../broadcast/models/balloons.ts'
import { castFigure } from '../broadcast/models/castShadow.ts'
import { createLivingJizo } from '../broadcast/models/jizo.ts'
import { createBlockWall, createHouse, createStreetLamp, createUtilityPole } from '../broadcast/models/street.ts'
import { createTrainCar, TRAIN } from '../broadcast/models/train.ts'
import { createCar, createVehiclePaints } from '../broadcast/models/vehicles.ts'
import { tinted } from '../broadcast/models/props.ts'
import { type Ctx, createPicture, createRandom } from '../broadcast/textures.ts'
import { createPasserby, pointingArms } from './passerby.ts'
import { createRelief } from './shapes.ts'
import { createFissure, wander } from './traceGround.ts'

const { PI } = Math

/**
 * 窓の下の道。2階の窓から見下ろした絵を1枚だけ撮り、room.ts が窓に貼る。
 * 原点は窓の真下の地面で、道は -Z の先を左右（X）に通る
 */
const STAGE = {
  size: [352, 576],
  fov: 42,
  eye: 5.2,
  pitch: -0.052,
  /** 何回に1回撮り直すか */
  every: 3,
  /** 道の手前と奥の端。その先に塀と、向かいの建物 */
  road: [-11.4, -17.4],
  wall: -18.7,
  front: -20.6,
  lamp: { x: 1.9, y: 4.7, z: -17.9 },
} as const

/** ANM-74: 降ってくる肉の塊。数・落ちきるまでの秒数・降り始める高さ（m）・窓に当たる1つの番号と、その位置 */
const MEAT = { count: 84, seconds: 0.62, height: 12.5, slap: 7, glass: [0.118, 5.27, -1.02] } as const

interface Act {
  object: Object3D
  /** 向かいの建物の窓を使うか */
  building?: boolean
  update(age: number): void
}

/** 窓の絵の並び。横4・縦4 */
const PANES = { across: 4, down: 4, dark: 0, curtain: 1, clerks: [3, 4, 5], wrong: [6, 7, 8, 9, 10, 11] } as const

/** 向かいの建物の窓の中。人影はカーテン越しで、奥の灯に浮かぶ */
function createPanes(): Texture {
  const cell = 256
  return createPicture(cell * PANES.across, cell * PANES.down, 616, (ctx, w, h, random) => {
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, w, h)
    const paint = (index: number, draw: () => void): void => {
      ctx.save()
      ctx.translate((index % PANES.across) * cell, Math.floor(index / PANES.across) * cell)
      ctx.beginPath()
      ctx.rect(0, 0, cell, cell)
      ctx.clip()
      draw()
      ctx.restore()
    }
    const glow = (inner: string, outer: string): void => {
      const g = ctx.createRadialGradient(cell * 0.5, cell * 0.22, 8, cell * 0.5, cell * 0.45, cell * 0.8)
      g.addColorStop(0, inner)
      g.addColorStop(1, outer)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, cell, cell)
    }
    const folds = (strength: number): void => {
      for (let x = 0; x < cell; x += 6 + random() * 9) {
        ctx.fillStyle = `rgba(60, 30, 8, ${random() * strength})`
        ctx.fillRect(x, 0, 3 + random() * 5, cell)
      }
    }
    /** 足元が窓の下に隠れる、立っている人影 */
    const person = (x: number, tall: number, draw: (c: Ctx) => void, tone = 'rgba(16, 9, 5, 0.92)', blur = 3): void => {
      ctx.save()
      ctx.translate(x, cell * 1.28)
      ctx.scale(tall / 5, -tall / 5)
      ctx.fillStyle = ctx.strokeStyle = tone
      ctx.filter = `blur(${blur}px)`
      draw(ctx)
      ctx.restore()
    }
    const limb = (c: Ctx, width: number, points: readonly (readonly [number, number])[]): void => {
      c.lineCap = c.lineJoin = 'round'
      c.lineWidth = width
      c.beginPath()
      points.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)))
      c.stroke()
    }
    const head = (c: Ctx, x: number, y: number, lean = 0): void => {
      c.beginPath()
      c.ellipse(x, y, 0.33, 0.43, lean, 0, PI * 2)
      c.fill()
    }
    paint(PANES.dark, () => glow('#0c121b', '#04060a'))
    paint(PANES.curtain, () => {
      glow('#ffe2ac', '#8a5320')
      folds(0.5)
    })
    PANES.clerks.forEach((index, i) =>
      paint(index, () => {
        glow('#f2c98a', '#5c3312')
        // 煤けたガラスと、机に向かう影
        person(cell * (0.34 + i * 0.16), 205 - i * 14, (c) => castFigure(c, 'none'), 'rgba(20, 11, 6, 0.95)', 2)
        ctx.fillStyle = 'rgba(12, 7, 4, 0.95)'
        ctx.fillRect(0, cell * 0.78, cell, cell * 0.3)
        ctx.fillRect(cell * (0.62 - i * 0.2), cell * 0.58, cell * 0.2, cell * 0.22)
        ctx.filter = 'blur(11px)'
        for (let k = 0; k < 26; k++) {
          ctx.fillStyle = `rgba(8, 5, 4, ${random() * 0.55})`
          ctx.beginPath()
          ctx.ellipse(random() * cell, random() * cell * 0.4, 10 + random() * 40, 8 + random() * 26, random() * 3, 0, PI * 2)
          ctx.fill()
        }
        ctx.filter = 'none'
      }),
    )
    const wrongs: readonly ((c: Ctx) => void)[] = [
      // 腕が、左右に3本ずつ
      (c) => {
        castFigure(c, 'none')
        for (const s of [-1, 1]) for (const [k, up] of [2.6, 3.6, 4.7].entries()) limb(c, 0.2, [[s * 0.55, 3.7 - k * 0.12], [s * 1.05, up - 0.3], [s * (1.5 + k * 0.1), up]])
      },
      // 首が長く、天井で折れる
      (c) => {
        castFigure(c, 'none')
        c.clearRect(-0.42, 4.12, 0.84, 1.2)
        limb(c, 0.26, [[0, 3.9], [0.14, 4.7], [-0.08, 5.5], [0.3, 6.05], [0.86, 5.9]])
        head(c, 1.08, 5.62, 0.7)
      },
      // 頭が2つ
      (c) => {
        castFigure(c, 'right')
        limb(c, 0.28, [[0.05, 3.9], [-0.55, 4.4]])
        head(c, -0.72, 4.72, 0.45)
      },
      // 腕が床まで届く
      (c) => {
        castFigure(c, 'none')
        limb(c, 0.2, [[0.58, 3.8], [1.25, 3.2], [1.1, 2.1], [1.5, 1.2]])
        limb(c, 0.2, [[-0.58, 3.8], [-1.3, 4.3], [-1.7, 3.2], [-1.5, 1.6]])
      },
      // 頭がなく、肩から上は手だけ
      (c) => {
        castFigure(c, 'both')
        c.clearRect(-0.42, 4.02, 0.84, 1.2)
        for (let k = -2; k <= 2; k++) limb(c, 0.12, [[k * 0.12, 3.9], [k * 0.3, 4.6], [k * 0.36, 5.05 - Math.abs(k) * 0.12]])
      },
      // 横向きに、天井から下がる
      (c) => {
        c.save()
        c.translate(0, 9.1)
        c.scale(1, -1)
        castFigure(c, 'none')
        c.restore()
      },
    ]
    PANES.wrong.forEach((index, i) =>
      paint(index, () => {
        glow(i % 2 ? '#ffe0a6' : '#f0ecd8', i % 2 ? '#8a5320' : '#6a6a58')
        // 消した所が抜けないよう、影だけを別の紙に描いてから重ねる
        const sheetOf = new OffscreenCanvas(cell, cell)
        const paper = sheetOf.getContext('2d')
        if (!paper) return
        paper.translate(cell * (0.42 + (i % 3) * 0.08), cell * 1.24)
        paper.scale(40, -40)
        paper.fillStyle = paper.strokeStyle = '#120a06'
        wrongs[i](paper as unknown as Ctx)
        ctx.filter = 'blur(2.4px)'
        ctx.globalAlpha = 0.94
        ctx.drawImage(sheetOf, 0, 0)
        ctx.globalAlpha = 1
        ctx.filter = 'none'
        folds(0.3)
      }),
    )
  })
}

/**
 * ANM-23: 火の出た後の外壁。窓の所は抜いてあり、奥の灯と人影が見える。
 * 煤は窓から上へ扇形に伸び、火の最も強かった窓の真上だけは、煤まで焼けて白く抜けている
 */
function createBurntFront(library: SurfaceLibrary, { left, wide, tall }: { left: number; wide: number; tall: number }, spots: readonly Vec3[]): Group {
  const group = new Group()
  const [w, h] = [1280, Math.round((1280 * tall) / wide)]
  const unit = w / wide
  const wall = createPicture(w, h, 617, (sheetOf, _w, _h, random) => {
    let ctx: Ctx = sheetOf
    /** 別の紙に描き、1度だけぼかして重ねる。1つずつぼかすと、何十秒もかかる */
    const softly = (blur: number, draw: () => void): void => {
      const layer = new OffscreenCanvas(w, h)
      const brushed = layer.getContext('2d')
      if (!brushed) return
      ctx = brushed as unknown as Ctx
      draw()
      ctx = sheetOf
      ctx.filter = `blur(${blur}px)`
      ctx.drawImage(layer, 0, 0)
      ctx.filter = 'none'
    }
    const at = (x: number, y: number): [number, number] => [(x - left) * unit, (tall - y) * unit]
    const blob = (x: number, y: number, rx: number, ry: number, color: string, turn = 0): void => {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.ellipse(x, y, rx, ry, turn, 0, PI * 2)
      ctx.fill()
    }
    /** ぎざぎざの縁をした、剥がれ落ちた所 */
    const ragged = (x: number, y: number, size: number, flat: number): void => {
      ctx.beginPath()
      for (let i = 0; i <= 26; i++) {
        const [a, r] = [(i / 26) * PI * 2, size * (0.55 + random() * 0.6)]
        ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * flat)
      }
      ctx.closePath()
    }
    ctx.fillStyle = '#6a6862'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 900; i++) blob(random() * w, random() * h, 6 + random() * 40, 4 + random() * 22, `rgba(${random() < 0.5 ? '96, 94, 88' : '52, 50, 47'}, 0.07)`, random() * 3)
    // 塗装が熱で浮いて剥がれ、下地のモルタルとれんが色が出ている
    for (let i = 0; i < 46; i++) {
      const [sx, sy] = spots[Math.floor(random() * spots.length)]
      const [x, y] = at(sx + (random() - 0.5) * 3, sy + 0.4 + random() * 1.9)
      const size = 10 + random() * 42
      ragged(x + 2, y + 3, size, 0.7)
      ctx.fillStyle = 'rgba(12, 10, 9, 0.75)'
      ctx.fill()
      ragged(x, y, size, 0.7)
      ctx.fillStyle = random() < 0.35 ? '#4d3a30' : '#55504a'
      ctx.fill()
    }
    // 煤。窓の上の縁から立ち上がり、広がりながら薄れる
    softly(7, () => spots.forEach(([sx, sy], n) => {
      const [x, y] = at(sx, sy + 0.72)
      const fierce = [1, 0.72, 1, 0.55, 0.9, 1, 0.66, 1, 0.8, 1, 0.9, 0.6][n % 12]
      for (let i = 0; i < 210; i++) {
        const up = random() ** 0.8
        const sway = (random() - 0.5) * (2 + up * 1.5) * unit
        blob(x + sway, y - up * 2.5 * unit * fierce, 8 + random() * 24, 16 + random() * 46, `rgba(5, 4, 4, ${(0.3 * (1 - up) + 0.045) * fierce})`)
      }
      // 炎の舐めた跡の、細い舌
      for (let i = 0; i < 9; i++) {
        const from = x + (i / 8 - 0.5) * 2 * unit
        const long = (0.7 + random() * 1.5) * unit * fierce
        ctx.beginPath()
        ctx.moveTo(from - 13, y + 8)
        ctx.quadraticCurveTo(from + (random() - 0.5) * 50, y - long * 0.6, from + (random() - 0.5) * 46, y - long)
        ctx.quadraticCurveTo(from + 18, y - long * 0.5, from + 15, y + 8)
        ctx.fillStyle = 'rgba(2, 2, 2, 0.5)'
        ctx.fill()
      }
      if (fierce < 1) return
      // 火が最も強かった所は、煤まで焼けて白い
      for (let i = 0; i < 16; i++) blob(x + (random() - 0.5) * 1.1 * unit, y - (0.16 + random() * 0.5) * unit, 9 + random() * 18, 10 + random() * 16, 'rgba(146, 138, 126, 0.15)')
    }))
    // 放水で洗われた筋
    for (let i = 0; i < 90; i++) {
      const [sx, sy] = spots[Math.floor(random() * spots.length)]
      const [x, y] = at(sx + (random() - 0.5) * 2.2, sy - 0.8)
      const long = (0.3 + random() * 1.1) * unit
      const g = ctx.createLinearGradient(0, y, 0, y + long)
      const tone = random() < 0.6 ? '6, 5, 5' : '132, 128, 118'
      g.addColorStop(0, `rgba(${tone}, 0.5)`)
      g.addColorStop(1, `rgba(${tone}, 0)`)
      ctx.fillStyle = g
      ctx.fillRect(x, y, 2 + random() * 5, long)
    }
    // ひび。窓の角から、斜めに走る
    ctx.strokeStyle = 'rgba(4, 3, 3, 0.85)'
    for (const [sx, sy] of spots) {
      for (const s of [-1, 1]) {
        if (random() < 0.35) continue
        let [x, y] = at(sx + s * 1.07, sy + 0.78)
        ctx.lineWidth = 1.4 + random() * 1.6
        ctx.beginPath()
        ctx.moveTo(x, y)
        for (let i = 0; i < 8; i++) ctx.lineTo((x += s * (3 + random() * 15)), (y -= 6 + random() * 16))
        ctx.stroke()
      }
    }
    // 窓を抜く。縁には、割れ残ったガラスが牙のように残る
    for (const [sx, sy] of spots) {
      const [x, y] = at(sx, sy)
      const [hw, hh] = [1.06 * unit, 0.77 * unit]
      ctx.fillStyle = '#060505'
      ctx.fillRect(x - hw - 7, y - hh - 7, hw * 2 + 14, hh * 2 + 14)
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillRect(x - hw, y - hh, hw * 2, hh * 2)
      ctx.globalCompositeOperation = 'source-over'
      const shard = (px: number, py: number, dx: number, dy: number, size: number): void => {
        ctx.fillStyle = random() < 0.5 ? '#4a4a48' : '#1a1715'
        ctx.beginPath()
        ctx.moveTo(px - dy * size * 0.6, py - dx * size * 0.6)
        ctx.lineTo(px + dx * size * (0.9 + random() * 1.3) + (random() - 0.5) * size, py + dy * size * (0.9 + random() * 1.3) + (random() - 0.5) * size)
        ctx.lineTo(px + dy * size * 0.6, py + dx * size * 0.6)
        ctx.fill()
      }
      for (let i = 0; i < 9; i++) {
        shard(x + (random() * 2 - 1) * hw, y + hh, 0, -1, 3 + random() ** 3 * 15)
        shard(x + (random() * 2 - 1) * hw, y - hh, 0, 1, 2 + random() ** 3 * 13)
        shard(x - hw, y + (random() * 2 - 1) * hh, 1, 0, 2 + random() ** 3 * 11)
        shard(x + hw, y + (random() * 2 - 1) * hh, -1, 0, 2 + random() ** 3 * 11)
      }
      // 焼け落ちて垂れた、ブラインドと天井の下地
      ctx.strokeStyle = '#0b0908'
      for (let i = 0; i < 5; i++) {
        const from = x + (random() * 2 - 1) * hw * 0.9
        ctx.lineWidth = 2 + random() * 3
        ctx.beginPath()
        ctx.moveTo(from, y - hh)
        ctx.quadraticCurveTo(from + (random() - 0.5) * 60, y - hh + 20, from + (random() - 0.5) * 90, y - hh + 24 + random() * 50)
        ctx.stroke()
      }
    }
  })
  const front = new MeshBasicNodeMaterial({ transparent: true, alphaTest: 0.5 })
  const paint = texture(wall, uv())
  // 街灯の届く下ほど、青白く明るい
  front.colorNode = paint.rgb.mul(vec3(0.72, 0.8, 1)).mul(mix(0.62, 0.3, smoothstep(0.1, 0.95, uv().y)))
  front.opacityNode = paint.a
  addMesh(group, new PlaneGeometry(wide, tall), front, [left + wide / 2, tall / 2, STAGE.front + 0.16]).castShadow = false

  // 焼け落ちた天井や家具が、外へ掻き出されている
  const random = createRandom(23)
  const heap = new Group()
  const [char, ash] = [library.material('bark', 0x3a332f), library.material('concrete', 0x6a6560)]
  for (let i = 0; i < 190; i++) {
    const x = -2.6 + random() * 7.6
    const pile = Math.exp(-(((x - 1.6) / 1.9) ** 2))
    const beam = random() < 0.16
    const piece = addMesh(heap, beam ? worldBox(0.9 + random() * 0.9, 0.09, 0.1) : worldBox(0.1 + random() * 0.32, 0.07 + random() * 0.16, 0.1 + random() * 0.26), random() < 0.66 ? char : ash, [x, 0.12 + random() ** 1.6 * 0.62 * pile, STAGE.wall - 1.25 + random() * 0.85])
    piece.rotation.set((random() - 0.5) * 0.9, random() * PI, (random() - 0.5) * 1.1)
  }
  // 立ち入りを禁じる帯
  const post = new MeshStandardNodeMaterial({ color: 0xb8461c, roughness: 0.6 })
  for (const x of [-3.2, 0.55, 3.35, 6.4]) addMesh(heap, new CylinderGeometry(0.035, 0.035, 1, 8), post, [x, 0.55, STAGE.wall + 0.35])
  mergeStatic(heap)
  group.add(heap)
  const stripes = createPicture(256, 32, 618, (ctx, cw, ch) => {
    ctx.fillStyle = '#c9a31c'
    ctx.fillRect(0, 0, cw, ch)
    ctx.fillStyle = '#121110'
    for (let x = -32; x < cw + 32; x += 64) {
      ctx.beginPath()
      ctx.moveTo(x, ch)
      ctx.lineTo(x + 32, 0)
      ctx.lineTo(x + 64, 0)
      ctx.lineTo(x + 32, ch)
      ctx.fill()
    }
  })
  const tape = new MeshLambertNodeMaterial({ side: DoubleSide })
  tape.colorNode = texture(stripes, vec2(uv().x.mul(4).fract(), uv().y)).rgb
  for (const [a, b, sag] of [[-3.2, 0.55, 0.16], [0.55, 3.35, 0.1], [3.35, 6.4, 0.2]] as const) {
    const band = new PlaneGeometry(b - a, 0.075, 12, 1)
    const position = band.getAttribute('position')
    for (let i = 0; i < position.count; i++) position.setY(i, position.getY(i) - sag * (1 - ((position.getX(i) * 2) / (b - a)) ** 2))
    addMesh(group, band, tape, [(a + b) / 2, 0.95, STAGE.wall + 0.39]).castShadow = false
  }
  // まだ、くすぶっている
  const haze = createPicture(256, 256, 619, (ctx, cw, ch, roll) => {
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, cw, ch)
    ctx.filter = 'blur(10px)'
    for (let i = 0; i < 130; i++) {
      const [x, y, r] = [roll() * cw, roll() * ch, 8 + roll() * 26]
      ctx.fillStyle = `rgba(255, 255, 255, ${0.06 + roll() * 0.16})`
      for (const ox of [-cw, 0, cw]) for (const oy of [-ch, 0, ch]) {
        ctx.beginPath()
        ctx.arc(x + ox, y + oy, r, 0, PI * 2)
        ctx.fill()
      }
    }
  })
  const smoke = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const up = uv().y
  const puff = texture(haze, vec2(uv().x.mul(0.7).add(up.mul(0.3)), up.mul(0.8).sub(time.mul(0.055))).fract()).r.mul(texture(haze, vec2(uv().x.mul(1.1).sub(time.mul(0.013)), up.mul(1.3).sub(time.mul(0.1))).fract()).r).mul(3.4)
  const edge = uv().x.sub(0.5).abs().sub(up.mul(0.24)).sub(0.05)
  smoke.colorNode = mix(vec3(0.17, 0.1, 0.055), vec3(0.055, 0.06, 0.075), smoothstep(0, 0.45, up))
  smoke.opacityNode = puff.mul(smoothstep(0.2, 0, edge)).mul(smoothstep(0, 0.1, up)).mul(smoothstep(1, 0.35, up)).mul(0.8).clamp(0, 0.8)
  for (const n of [1, 2, 5, 6]) {
    const [x, y] = spots[n]
    addMesh(group, new PlaneGeometry(3, 5), smoke, [x, y + 2.9, STAGE.front + 0.4 + n * 0.02]).castShadow = false
  }
  return group
}

/** 向かいの建物。窓の1枚ずつに、絵と明るさを割り当てられる */
function createBuilding(library: SurfaceLibrary): { object: Group; count: number; soot: Object3D; set(index: number, pane: number, level: number): void } {
  const object = new Group()
  const shell = new Group()
  const [x0, x1, floors, high] = [-3.4, 9.2, 3, 3.05]
  const [wide, mid] = [x1 - x0, (x0 + x1) / 2]
  addMesh(shell, worldBox(wide, floors * high + 0.9, 5, 3), library.material('plaster', 0x7d7a74), [mid, (floors * high + 0.9) / 2, STAGE.front - 2.5])
  const [trim, frame] = [library.material('concrete', 0x8c8a84), new MeshStandardNodeMaterial({ color: 0x5b6064, roughness: 0.5, metalness: 0.5 })]
  const columns = 4
  const spots: Vec3[] = []
  for (let floor = 0; floor < floors; floor++) {
    addMesh(shell, worldBox(wide + 0.12, 0.16, 0.3), trim, [mid, floor * high + high + 0.02, STAGE.front + 0.1])
    for (let k = 0; k < columns; k++) {
      const x = x0 + (k + 0.5) * (wide / columns)
      const y = floor * high + 1.72
      spots.push([x, y, STAGE.front + 0.03])
      for (const s of [-1, 1]) addMesh(shell, worldBox(0.07, 1.62, 0.1), frame, [x + s * 1.09, y, STAGE.front + 0.05])
      addMesh(shell, worldBox(0.05, 1.56, 0.07), frame, [x, y, STAGE.front + 0.06])
      for (const s of [-1, 1]) addMesh(shell, worldBox(2.25, 0.07, 0.14), frame, [x, y + s * 0.8, STAGE.front + 0.07])
    }
  }
  mergeStatic(shell)
  object.add(shell)
  const count = spots.length
  const material = new MeshBasicNodeMaterial()
  const look = new InstancedBufferAttribute(new Float32Array(count * 2), 2)
  const pane = attribute<'vec2'>('look', 'vec2')
  const picture = createPanes()
  const column = pane.x.mod(PANES.across)
  const row = pane.x.div(PANES.across).floor()
  const at = vec2(uv().x.mul(0.98).add(0.01).add(column).div(PANES.across), float(1).sub(uv().y.oneMinus().mul(0.98).add(0.01).add(row).div(PANES.down)))
  material.colorNode = texture(picture, at).rgb.mul(pane.y)
  const geometry = new PlaneGeometry(2.14, 1.56)
  geometry.setAttribute('look', look)
  const windows = new InstancedMesh(geometry, material, count)
  spots.forEach((spot, i) => windows.setMatrixAt(i, new Matrix4().makeTranslation(...spot)))
  windows.frustumCulled = false
  object.add(windows)
  const soot = createBurntFront(library, { left: x0, wide, tall: floors * high + 0.9 }, spots)
  soot.visible = false
  object.add(soot)
  return {
    object,
    count,
    soot,
    set(index, cell, level) {
      if (look.getX(index) === cell && Math.abs(look.getY(index) - level) < 0.002) return
      look.setXY(index, cell, level)
      look.needsUpdate = true
    },
  }
}

export interface OutsideStage {
  /** その日に起こりうる出来事の物を作り、シェーダーまで済ませる */
  prepare(renderer: WebGPURenderer, events: Iterable<YardEvent>): Promise<void>
  /** いま起きている出来事があれば、窓の下の道を撮る */
  shoot(renderer: WebGPURenderer, yard: Readonly<Partial<Record<YardEvent, number>>>): void
}

export function createOutsideTarget(): RenderTarget {
  const target = new RenderTarget(...STAGE.size, { type: HalfFloatType, colorSpace: LinearSRGBColorSpace, samples: 4 })
  target.texture.name = '窓の下の道'
  return target
}

export function createOutsideStage(library: SurfaceLibrary, reflections: () => Reflections, target: RenderTarget): OutsideStage {
  let scene: Scene | null = null
  let lamp: ReturnType<typeof createStreetLamp> | null = null
  let building: ReturnType<typeof createBuilding> | null = null
  const homes = new Group()
  /** 足元を照らす、もう1つの灯。裂け目や、電車の窓の光に使う */
  const spill = new PointLight(0xffffff, 0, 16, 1.6)
  const camera = new PerspectiveCamera(STAGE.fov, STAGE.size[0] / STAGE.size[1], 0.5, 90)
  camera.position.set(0, STAGE.eye, 0)
  camera.rotation.x = STAGE.pitch
  const acts = new Map<YardEvent, Act>()
  let frames = 0
  /** 街灯の明るさ。出来事ごとに、瞬かせる */
  let glare = 1
  const { road, wall, front } = STAGE

  const build = (): Scene => {
    const made = new Scene()
    made.fog = new FogExp2(0x0b0e15, 0.012 * REALISM.fog)
    made.add(new HemisphereLight(0x5a6c90, 0x2a2620, 1.5), spill)
    reflections().apply(made, 'night')
    const ground = new Group()
    const [near, far] = road
    addMesh(ground, worldBox(60, 0.1, near - far, 3), library.material('asphalt', 0x77757a), [0, -0.05, (near + far) / 2])
    // 手前の歩道と、奥の歩道。縁石と側溝の蓋
    for (const [z, deep] of [[near + 2.4, 4.8], [far - 1, 2]] as const) addMesh(ground, worldBox(60, 0.16, deep, 2), library.material('paving', 0x7c7a76), [0, 0.02, z])
    const curb = library.material('concrete', 0x96948e)
    for (const z of [near, far]) addMesh(ground, worldBox(60, 0.18, 0.16, 1), curb, [0, 0.03, z])
    for (let i = 0; i < 24; i++) addMesh(ground, worldBox(0.92, 0.03, 0.3, 1), curb, [-12 + i, 0.012, far + 0.24])
    const paint = library.material('concrete', 0xd8d8d2)
    for (const z of [near - 0.55, far + 0.62]) addMesh(ground, worldBox(60, 0.012, 0.12), paint, [0, 0.004, z]).castShadow = false
    const pole = createUtilityPole(library, true)
    pole.position.set(STAGE.lamp.x + 0.36, 0, STAGE.lamp.z - 0.35)
    ground.add(pole)
    const rubber = new MeshStandardNodeMaterial({ color: 0x0b0b0c, roughness: 0.6 })
    for (const [y, z] of [[8.9, 0], [8.2, 0.1], [7.3, 0.2]] as const) for (const s of [-1, 1]) addCable(ground, [STAGE.lamp.x + 0.36, y, STAGE.lamp.z - 0.3 + z], [s * 24, y - 0.4, STAGE.lamp.z + z], 0.7, 0.018, rubber)
    mergeStatic(ground)
    made.add(ground)
    for (let i = 0; i < 4; i++) {
      const fence = createBlockWall(library, 6.6, 1.35)
      fence.position.set(-10.2 + i * 6.8, 0, wall)
      fence.rotation.y = PI / 2
      homes.add(fence)
    }
    for (const [x, seed, lit, tone] of [[-6.6, 21, 0, 0xaab2b4], [1.6, 34, 1, 0xbfa995], [9.8, 27, 0, 0xb7b9a8]] as const) {
      const house = createHouse(library, { width: 7.4, depth: 7, wall: tone, seed, litWindows: lit })
      house.position.set(x, 0, front - 0.4)
      house.rotation.y = -PI / 2
      homes.add(house)
    }
    mergeStatic(homes)
    made.add(homes)
    lamp = createStreetLamp(0xdce8ff, 150, STAGE.lamp.y)
    lamp.object.position.set(STAGE.lamp.x, STAGE.lamp.y, STAGE.lamp.z + 0.4)
    lamp.light.target.position.set(-0.8, -STAGE.lamp.y, 3)
    lamp.light.shadow.mapSize.set(1024, 1024)
    made.add(lamp.object)
    return made
  }

  /** 街灯の瞬き。真っ暗になった間に、立つ所を変える */
  const flicker = (since: number): void => {
    glare = Math.min(glare, since < 0.13 ? 0 : since < 0.2 ? 0.7 : since < 0.27 ? 0.08 : 1)
  }

  /** 街灯を背にした人の、こちら側の顔が分かるだけの、淡い夜の光 */
  const moonOn = (x: number, z: number): void => {
    spill.color.setHex(0xa9c0e8)
    spill.position.set(x + 0.9, 4.4, z + 3.4)
    spill.intensity = 38 * glare
  }

  /** gloss が null の濁った水は、つやを計算しない。街灯を映すと、赤い色が白く飛ぶ */
  const water = (tone: number, { gloss, churn }: { gloss: number | null; churn: number }): MeshStandardNodeMaterial | MeshLambertNodeMaterial => {
    const look = { color: tone, transparent: true, depthWrite: false }
    const surface = gloss === null ? new MeshLambertNodeMaterial(look) : new MeshStandardNodeMaterial({ ...look, roughness: gloss })
    const p = positionWorld.xz
    const wave = vec2(
      sin(p.x.mul(1.7).add(time.mul(churn))).mul(0.16).add(sin(p.y.mul(3.1).add(p.x.mul(1.3)).sub(time.mul(churn * 1.6))).mul(0.1)),
      sin(p.y.mul(2.3).sub(time.mul(churn * 0.8))).mul(0.2).add(sin(p.x.mul(4.3).sub(p.y.mul(1.7)).add(time.mul(churn * 1.9))).mul(0.09)),
    )
    surface.normalNode = normalMap(vec3(wave, 1).normalize().mul(0.5).add(0.5), vec2(1, 1))
    return surface
  }

  const makers: Readonly<Record<YardEvent, () => Act>> = {
    gazer() {
      const person = createPasserby(library, { coat: 0x343a44, seed: 7 })
      const spots = [[1.05, -16.1], [2.05, -14.6], [0.95, -13], [1.45, -11.9]] as const
      return {
        object: person.object,
        update(age) {
          const { count, since } = yardFlicker(age)
          person.object.visible = count > 0
          if (count === 0) return
          flicker(since)
          const [x, z] = spots[Math.min(count, spots.length) - 1]
          person.object.position.set(x, 0, z)
          person.object.rotation.y = Math.atan2(-x, -z)
          // 首をかしげたまま、見上げている
          person.turnHead(0, -Math.atan2(STAGE.eye - 1.6, Math.hypot(x, z)))
          person.head.group.rotation.z = 0.1 + 0.12 * Math.min(count - 1, 3)
          moonOn(x, z)
        },
      }
    },
    creepingJizo() {
      const jizo = createLivingJizo(library)
      const spots = [[0.95, -17], [2, -15.6], [1.1, -14.2], [1.75, -12.9], [1.3, -11.8]] as const
      return {
        object: jizo.object,
        update(age) {
          const { count, since } = yardFlicker(age)
          jizo.object.visible = count > 0
          if (count === 0) return
          flicker(since)
          const step = Math.min(count, spots.length)
          const [x, z] = spots[step - 1]
          jizo.object.position.set(x, 0, z)
          jizo.object.scale.setScalar(1.7)
          jizo.object.rotation.set(-0.12 * smooth(2, 5, step), Math.atan2(-x, -z), 0)
          jizo.setPose({ turn: 0, open: step > 1 ? 1 : 0 })
          moonOn(x, z)
        },
      }
    },
    pointed() {
      const group = new Group()
      const spots = [[1.2, -16.3], [2.6, -15.4], [0.8, -14.4], [1.9, -13.5], [-0.6, -14.9], [1.1, -12.4]] as const
      const people = spots.map(([x, z], i) => {
        const person = createPasserby(library, { coat: [0x343a44, 0x4a3c34, 0x2c3a34, 0x4a4650, 0x504a3c, 0x2e3440][i], seed: i + 3, arms: pointingArms(Math.atan2(STAGE.eye - 1.33, Math.hypot(x, z))) })
        person.object.position.set(x, 0, z)
        person.object.rotation.y = Math.atan2(-x, -z)
        person.turnHead(0, -0.2)
        group.add(person.object)
        return person
      })
      return {
        object: group,
        update(age) {
          const { count, since } = yardFlicker(age)
          if (count > 0) flicker(since)
          moonOn(1.5, -13.8)
          people.forEach(({ object }, i) => (object.visible = count > 0 && i < 2 + count))
        },
      }
    },
    blackGutter() {
      const spread = uniform(0)
      const surface = water(0x050505, { gloss: 0.14, churn: 0.5 })
      const p = positionWorld
      // 奥の側溝から、手前へ広がる。縁は、指のように伸びる
      const edge = sin(p.x.mul(1.9)).mul(0.5).add(sin(p.x.mul(4.7).add(1.3)).mul(0.24)).add(sin(p.x.mul(11)).mul(0.08))
      const reach = p.z.sub(road[1]).sub(0.24).abs()
      surface.opacityNode = smoothstep(0, 0.05, spread.add(edge.mul(spread.min(1.5)).mul(0.26)).sub(reach)).mul(0.96)
      const pool = new Mesh(new PlaneGeometry(26, 11).rotateX(-PI / 2), surface)
      pool.position.set(0, 0.016, road[1] + 3.4)
      pool.receiveShadow = true
      return {
        object: pool,
        update(age) {
          const t = age - TIMELINE.yard.show + 0.5
          spread.value = t < 0 ? 0 : 0.4 + 2.5 * smooth(0, 3, t) + 4.1 * smooth(4, 150, t)
        },
      }
    },
    redFlood() {
      const group = new Group()
      const surface = water(0x5a0604, { gloss: null, churn: 1.5 })
      surface.opacity = 0.97
      const drift = positionWorld.xz.add(vec2(time.mul(-1.3), 0))
      // 流れの筋と、濁った泡
      const foam = smoothstep(0.75, 0.15, mx_worley_noise_float(drift.mul(vec2(0.24, 1.1)))).mul(0.55).add(smoothstep(0.5, 0.1, mx_worley_noise_float(drift.mul(vec2(0.9, 4.2)).add(7))).mul(0.45))
      surface.colorNode = mix(vec3(0.045, 0.002, 0.0015), vec3(0.2, 0.016, 0.011), foam)
      const flood = new Mesh(new PlaneGeometry(44, 16).rotateX(-PI / 2), surface)
      flood.receiveShadow = true
      group.add(flood)
      // 坂の上（右）へ流されていく物
      const box = library.material('cardboard', 0x8a6a44)
      const drifting = [0, 1, 2, 3].map((i) => {
        const thing = new Mesh(i % 2 ? worldBox(0.7, 0.4, 0.5) : new CylinderGeometry(0.2, 0.2, 0.62, 16).rotateZ(PI / 2), i % 2 ? box : library.material('paintedMetal', 0x46606a))
        thing.castShadow = true
        group.add(thing)
        return thing
      })
      return {
        object: group,
        update(age) {
          const t = age - TIMELINE.yard.show + 0.7
          group.visible = t > 0
          const level = 0.1 + 0.55 * smooth(0, 3, t) + 0.75 * smooth(5, 110, t)
          flood.position.set(0, level, -14.6)
          drifting.forEach((thing, i) => {
            thing.position.set(((t * (1 + i * 0.13) + i * 5.1) % 18) - 9, level + 0.04 + 0.05 * Math.sin(t * 1.7 + i), -13 - i * 1.15)
            thing.rotation.set(0.2 * Math.sin(t + i), t * 0.2 + i, 0.16 * Math.sin(t * 1.3 + i * 2))
          })
        },
      }
    },
    backward() {
      const group = new Group()
      const people = [[0x3a4250, 3, -12.7, 0], [0x55483a, 8, -16.7, 7.4]] as const
      const walkers = people.map(([coat, seed, z, off]) => {
        const person = createPasserby(library, { coat, seed, walking: true })
        person.object.position.z = z
        group.add(person.object)
        return { person, z, off }
      })
      const car = createCar(createVehiclePaints(0x141c2c), { shape: 'wagon', paint: 0x8c969c, seed: 4 })
      mergeStatic(car)
      const beams = headlights()
      car.add(beams)
      markDynamic(car)
      car.position.z = -14.9
      group.add(car)
      return {
        object: group,
        update(age) {
          const t = age - TIMELINE.yard.show + 2.2
          for (const [i, { person, off }] of walkers.entries()) {
            // 顔は右を向いたまま、左へ下がっていく。もう1人は、その逆
            const way = i ? -1 : 1
            const at = (((t * 1.05 + off) % 13) + 13) % 13
            person.object.position.x = way * (6.5 - at - (i ? 0 : 3.4 * smooth(3, 0, t)))
            person.object.rotation.y = way * (PI / 2)
            person.walk(-t * 1.05 * (PI / 0.74))
          }
          moonOn(1.2, -13.6)
          const { t: since } = yardPass(age, 1.6, 15)
          car.position.x = 8.5 - since * 4.2
          car.visible = car.position.x > -9
        },
      }
    },
    groundFire() {
      const lava = new MeshBasicNodeMaterial({ fog: false })
      const lines = [
        [[-7, -16.8], [-3.4, -15.9], [-0.6, -16.4], [1.4, -15]], [[1.4, -15], [2, -13.6], [0.7, -12.4], [1, -11.2]], [[-0.6, -16.4], [-1.2, -14.4], [-0.5, -12.9]], [[2, -13.6], [4.4, -13], [7, -14]],
      ] as const
      const heat = uniform(1)
      const crust = smoothstep(0.5, 0.12, mx_worley_noise_float(positionWorld.xz.mul(4))).mul(0.5)
      lava.colorNode = attribute<'vec3'>('color', 'vec3').mul(crust.oneMinus()).mul(heat).mul(1.4)
      const group = new Group()
      const cracks = lines.map((line, i) => {
        const crack = createFissure(library, wander(line, 61 + i), i < 2 ? 0.3 : 0.2, 62 + i * 3, lava)
        mergeStatic(crack)
        group.add(markDynamic(crack))
        return crack
      })
      return {
        object: group,
        update(age) {
          const { show, away } = TIMELINE.yard
          const starts = [show - 0.2, show + 0.9, away + 14, away + 36]
          cracks.forEach((crack, i) => (crack.visible = age >= starts[i]))
          heat.value = 0.88 + 0.12 * Math.sin(age * 2.1) * Math.sin(age * 0.9)
          if (age < starts[0]) return
          spill.color.setHex(0xff5a1c)
          spill.position.set(0.9, 1, -14.4)
          spill.intensity = Math.max(spill.intensity, 24 * heat.value)
        },
      }
    },
    strayTrain() {
      const group = new Group()
      const first = createTrainCar(library, true)
      mergeStatic(first)
      const cars = [first, first.clone(), first.clone()]
      const gap = TRAIN.length + 0.5
      cars.forEach((car, i) => {
        car.rotation.y = PI / 2
        car.position.set(-i * gap, 0.62, 0)
        group.add(car)
      })
      group.position.z = -14.5
      markDynamic(group)
      return {
        object: group,
        update(age) {
          const { t } = yardPass(age, 0.7, ESCALATION.yardTrainEvery)
          const x = age < TIMELINE.yard.show - 0.7 ? -99 : -26 + t * 22
          group.position.x = x
          group.visible = x > -40 && x < 90
          if (!group.visible) return
          // 窓の明かりが、道を流れていく
          spill.color.setHex(0xffe6b8)
          spill.position.set(0, 1.6, -12)
          spill.intensity = Math.max(spill.intensity, x > 12 && x < 66 ? 26 + 12 * Math.sin(t * 40) : 6)
        },
      }
    },
    balloonPeek() {
      const { object, setCorrupted, setFlame } = createHotAirBalloon(library, { tones: ['#d23a2c', '#e8b23a', '#d23a2c', '#f0e6d2'], band: null, smile: true, basket: 0x7a5a34 }, 2)
      // 口に並ぶ歯まで、窓の右半分に収まる大きさ
      object.scale.setScalar(0.17)
      const peek = new Group()
      peek.add(object)
      markDynamic(peek)
      setCorrupted(true)
      return {
        object: peek,
        update(age) {
          const { t } = yardPass(age, 0.8, ESCALATION.yardPeekEvery)
          const risen = age < TIMELINE.yard.show - 0.8 ? 0 : smooth(0, 1.7, t) * (1 - smooth(6.5, 10, t))
          peek.visible = risen > 0
          if (!peek.visible) return
          // 顔が、目の高さに来る
          peek.position.set(1.12 + 0.05 * Math.sin(t * 0.7), -2.3 + risen * 4.7, -9.2 + 0.5 * smooth(1.5, 4, t))
          peek.rotation.set(0.05, -0.08 + 0.05 * Math.sin(t * 0.5), 0.05 * Math.sin(t * 0.9))
          setFlame(0.55 + 0.45 * Math.max(0, Math.sin(t * 1.9)))
        },
      }
    },
    meatRain() {
      const group = new Group()
      const random = createRandom(740)
      const { count, seconds, height } = MEAT
      // 筋と脂の混じった肉の塊。3種を、向きと大きさを変えて使い回す
      const flesh = new MeshLambertNodeMaterial({ vertexColors: true })
      const lumps = [0, 1, 2].map((kind) => {
        const relief = [createRelief(81 + kind), createRelief(91 + kind)]
        const geometry = mergeVertices(new IcosahedronGeometry(1, 9).deleteAttribute('normal').deleteAttribute('uv'), 0.001)
        const position = geometry.getAttribute('position')
        const [long, flat] = [[1.35, 0.72], [1, 0.85], [1.7, 0.56]][kind]
        for (let i = 0; i < position.count; i++) {
          const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
          const swell = 1 + 0.3 * relief[0](x * 1.3 + 4, y * 1.3 + z * 1.1) + 0.13 * relief[1](x * 3.4, z * 3.2 + y * 2.3)
          position.setXYZ(i, x * swell * long, y * swell * flat, z * swell)
        }
        geometry.computeVertexNormals()
        tinted(geometry, (x, y, z) => {
          // 長手に走る筋と、その間の脂
          const grain = relief[1](x * 1.1, y * 7 + z * 5)
          const fat = smooth(0.3, 0.5, relief[0](x * 1.5 + 9, z * 3.4 + y * 4.2) + 0.25 * relief[1](x * 5, y * 9 + z * 7))
          return new Color(0x560b0c).lerp(new Color(0x1f0304), 0.5 + 0.5 * grain).lerp(new Color(0x7d5a48), fat * 0.7)
        })
        const mesh = new InstancedMesh(geometry, flesh, Math.ceil(count / 3))
        mesh.frustumCulled = false
        mesh.castShadow = true
        group.add(mesh)
        return mesh
      })
      // 落ちた所に広がる血
      const blood = new MeshLambertNodeMaterial({ color: 0x300304, transparent: true, depthWrite: false })
      const from = uv().sub(0.5)
      const around = from.y.atan(from.x)
      const rim = sin(around.mul(5).add(1)).mul(0.03).add(sin(around.mul(11)).mul(0.022)).add(sin(around.mul(23).add(2)).mul(0.014)).add(0.38)
      blood.opacityNode = smoothstep(0, 0.025, rim.sub(from.length())).mul(0.94)
      const pools = new InstancedMesh(new PlaneGeometry(2, 2).rotateX(-PI / 2), blood, count)
      pools.frustumCulled = false
      pools.renderOrder = 1
      group.add(pools)
      // 1つは、この窓に当たり、血を引いて滑り落ちる
      const wet = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.4, emissive: 0x1c0404 })
      const slapped = addMesh(group, lumps[1].geometry, wet)
      const smear = new MeshBasicNodeMaterial({ color: 0x140202, transparent: true, depthWrite: false })
      const streak = sin(uv().x.mul(21)).mul(0.5).add(sin(uv().x.mul(47)).mul(0.5)).mul(0.16)
      smear.opacityNode = smoothstep(0.5, 0.36, uv().x.sub(0.5).abs()).mul(smoothstep(1, 0.86, uv().y.add(streak.mul(0.7)))).mul(streak.add(0.72)).clamp(0, 0.92)
      const trail = addMesh(group, new PlaneGeometry(1, 1).translate(0, -0.5, 0), smear)
      for (const part of [slapped, trail]) part.castShadow = part.receiveShadow = false
      // 初めの何個かは、窓から見える所へ落ちる
      const spots = Array.from({ length: count }, (_, i) => ({
        x: i < 9 ? 0.7 + random() * 1.9 : -3 + random() * 7.4,
        z: i < 9 ? -12.4 - random() * 4 : road[0] - 0.2 - random() * 7,
        size: (i < 9 ? 0.2 : 0.13) + random() * 0.16,
        turn: [random() * 6, random() * 6, random() * 6] as const,
      }))
      const placer = new Object3D()
      return {
        object: group,
        update(age) {
          for (let i = 0; i < count; i++) {
            const since = age - meatFall(i)
            const { x, z, size, turn } = spots[i]
            const fall = clamp01(since / seconds + 1)
            const landed = Math.max(since, 0)
            // 潰れて、ぶるりと震える
            const squash = since < 0 ? 0 : 0.26 + 0.3 * Math.exp(-landed * 7) * Math.cos(landed * 24)
            placer.position.set(x, height * (1 - fall) + size * 0.34, z)
            placer.rotation.set(since < 0 ? turn[0] + since * 7 : turn[0] * 0.08, turn[1], since < 0 ? turn[2] + since * 5 : turn[2] * 0.05)
            placer.scale.set(size * (1 + squash * 0.7), size * (1 - squash), size * (1 + squash * 0.7))
            if (since < -seconds) placer.scale.setScalar(0)
            placer.updateMatrix()
            lumps[i % 3].setMatrixAt(Math.floor(i / 3), placer.matrix)
            placer.position.set(x, 0.012 + (z > road[0] - 0.1 || z < road[1] ? 0.1 : 0) + i * 0.0007, z)
            placer.rotation.set(0, turn[1], 0)
            placer.scale.setScalar(since < 0 ? 0 : size * (1.5 * (1 - Math.exp(-landed * 14)) + 2.6 * (1 - Math.exp(-landed * 0.3))))
            placer.updateMatrix()
            pools.setMatrixAt(i, placer.matrix)
          }
          for (const mesh of [...lumps, pools]) mesh.instanceMatrix.needsUpdate = true
          const hit = age - meatFall(MEAT.slap)
          const [x, y, z] = MEAT.glass
          const slid = hit < 0 ? 0 : 0.03 * (1 - Math.exp(-hit * 3)) + 0.012 * hit
          slapped.visible = trail.visible = hit > -0.1 && slid < 0.9
          // 当たる直前は、向こうから飛んでくる
          slapped.position.set(x, y - slid, z + Math.min(hit, 0) * 9)
          slapped.scale.set(0.05 * (hit < 0 ? 1 : 1.3), 0.05 * (hit < 0 ? 1 : 1.25), 0.05 * (hit < 0 ? 1 : 0.5))
          slapped.rotation.set(0.3, 0.7, 0.5 + slid)
          trail.position.set(x, y + 0.05, z - 0.02)
          trail.scale.set(0.105, hit < 0 ? 0.0001 : slid + 0.05, 1)
          moonOn(1.4, -13.5)
        },
      }
    },
    carsVanish() {
      const group = new Group()
      // 道に空いた、底の見えない穴。車は、ここで途切れる
      const hole = new Mesh(new CircleGeometry(1, 40).rotateX(-PI / 2), new MeshBasicMaterial({ color: 0x000000, fog: false }))
      const position = hole.geometry.getAttribute('position')
      const random = createRandom(400)
      for (let i = 1; i < position.count; i++) {
        const k = 1 + (random() - 0.5) * 0.16
        position.setXYZ(i, position.getX(i) * k, 0, position.getZ(i) * k)
      }
      hole.scale.set(3.1, 1, 2.9)
      hole.position.set(3.3, 0.02, -14.5)
      group.add(hole)
      const rim = library.material('asphalt', 0x8a888c)
      for (let i = 0; i < 34; i++) {
        const a = random() * PI * 2
        addMesh(group, worldBox(0.2 + random() * 0.6, 0.1, 0.2 + random() * 0.3), rim, [3.3 + Math.cos(a) * 3.15, 0.06, -14.5 + Math.sin(a) * 2.95], [random() * 0.5, random() * 6, random() * 0.5])
      }
      mergeStatic(group)
      const paints = createVehiclePaints(0x141c2c)
      const cars = ([['sedan', 0x9aa0a4], ['wagon', 0x6a2a26], ['sedan', 0x2c3a52]] as const).map(([shape, paint], i) => {
        const car = createCar(paints, { shape, paint, seed: 11 + i })
        mergeStatic(car)
        car.add(headlights())
        markDynamic(car)
        group.add(car)
        return car
      })
      return {
        object: group,
        update(age) {
          const { index, t } = yardPass(age, 0.4, ESCALATION.yardCarEvery)
          cars.forEach((car, i) => {
            car.visible = index >= 0 && index % cars.length === i && t < 2.6
            if (!car.visible) return
            const x = -8.5 + t * 8
            // 前輪が縁を越えると、前から落ちる
            const tipped = clamp01((x + 0.5) / 5)
            car.position.set(x - tipped * 1.2, -7.5 * tipped ** 1.7, -14.5 - (i - 1) * 0.5)
            car.rotation.z = -1.25 * tipped ** 0.8
          })
        },
      }
    },
    charred() {
      const lit = [1, 2, 4, 6, 7, 9, 10]
      return {
        object: new Group(),
        building: true,
        update(age) {
          if (!building) return
          const t = age - TIMELINE.yard.show + 0.9
          building.soot.visible = true
          for (let i = 0; i < building.count; i++) {
            const at = lit.indexOf(i)
            const on = at >= 0 && t > at * 0.3 + 0.3
            // 中の人は、ときどき別の所に立っている
            const who = PANES.clerks[(at + Math.floor((age + at * 5) / 17)) % PANES.clerks.length]
            building.set(i, on ? who : PANES.dark, on ? 1.35 : 0.6)
          }
        },
      }
    },
    misshapen() {
      return {
        object: new Group(),
        building: true,
        update(age) {
          if (!building) return
          const t = age - TIMELINE.yard.show + 0.5
          for (let i = 0; i < building.count; i++) {
            const on = t > ((i * 7) % 12) * 0.2
            const who = PANES.wrong[(i * 5 + Math.floor(age / 23)) % PANES.wrong.length]
            building.set(i, on ? who : PANES.dark, on ? 1 : 0.7)
          }
        },
      }
    },
  }

  /** 前照灯と、霧に伸びる光。車の座標で、前が +X */
  const headlights = (): Group => {
    const group = new Group()
    const glowing = new MeshBasicMaterial({ color: new Color(6, 5.6, 4.6) })
    const beam = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending })
    beam.colorNode = vec3(0.5, 0.46, 0.36).mul(max(uv().x.oneMinus(), 0).pow(1.8)).mul(smoothstep(0.5, 0.05, uv().y.sub(0.5).abs())).mul(0.6)
    for (const z of [-0.62, 0.62]) {
      addMesh(group, new CircleGeometry(0.1, 14).rotateY(PI / 2), glowing, [2.27, 0.66, z]).castShadow = false
      addMesh(group, new PlaneGeometry(4.6, 1.5).rotateX(-PI / 2), beam, [4.6, 0.05, z]).castShadow = false
    }
    markDynamic(group)
    return group
  }

  const show = (yard: Readonly<Partial<Record<YardEvent, number>>>): void => {
    glare = 1
    spill.intensity = 0
    let windows = false
    if (building) building.soot.visible = false
    for (const [id, act] of acts) {
      const age = yard[id]
      act.object.visible = age !== undefined
      if (age === undefined) continue
      act.update(age)
      if (act.building) windows = true
    }
    if (building) building.object.visible = windows
    homes.visible = !windows
    lamp?.setLevel(glare)
  }

  const draw = (renderer: WebGPURenderer): void => {
    if (!scene) return
    const former = renderer.getClearColor(new Color())
    const formerAlpha = renderer.getClearAlpha()
    renderer.setClearColor(0x000000, 0)
    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    renderer.setClearColor(former, formerAlpha)
  }

  return {
    async prepare(renderer, events) {
      const fresh = [...new Set(events)].filter((id) => !acts.has(id))
      if (fresh.length === 0) return
      scene ??= build()
      for (const id of fresh) {
        const act = makers[id]()
        if (act.building && !building) {
          building = createBuilding(library)
          scene.add(building.object)
        }
        acts.set(id, act)
        scene.add(act.object)
      }
      finishMaterials(scene, 'outdoor')
      // 途中で現れる物まで、一度ずつ映しておく。画面の外にある部品も、準備の間だけは描く（通り過ぎる電車の、後ろの部品など）
      const culled: Object3D[] = []
      for (const id of fresh) {
        acts.get(id)?.object.traverse((part) => {
          if (part.frustumCulled) culled.push(part)
          part.frustumCulled = false
        })
      }
      const takes = fresh.flatMap((id) => [TIMELINE.yard.show + 1.2, 70].map((age) => ({ [id]: age })))
      // シェーダーは並行して作る。1場面ずつ待つと、その分だけ延びる
      await Promise.all(takes.map((take) => {
        show(take)
        renderer.setRenderTarget(target)
        const compiled = renderer.compileAsync(scene as Scene, camera)
        renderer.setRenderTarget(null)
        return compiled
      }))
      for (const take of takes) {
        show(take)
        draw(renderer)
        await new Promise<void>((done) => requestAnimationFrame(() => done()))
      }
      for (const part of culled) part.frustumCulled = true
    },
    shoot(renderer, yard) {
      if (!scene || Object.keys(yard).length === 0 || frames++ % STAGE.every !== 0) return
      show(yard)
      draw(renderer)
    },
  }
}
