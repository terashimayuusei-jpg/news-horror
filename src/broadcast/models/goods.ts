import { type BufferGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, MeshStandardNodeMaterial, PlaneGeometry, RingGeometry, SphereGeometry, type Texture, TorusGeometry } from 'three/webgpu'
import { createRelief, pipe, roundedBox, sheet, turned } from '../../scene/shapes.ts'
import { addMesh, type SurfaceLibrary, type Vec3 } from '../kit.ts'
import { createPicture, createRandom } from '../textures.ts'
import { brush } from './props.ts'

/** 差し込み映像と、ダミーのニュースの現場で共有する商品。 */

export type PlushBears = (parent: Group, at: Vec3, size: number, tone: number, scarf: number, turn: number) => void

/** 首に布を巻いた、くまのぬいぐるみ。高さは size × 約0.31m。原点は足元で、正面は +Z。 */
export function createPlushBears(): PlushBears {
  const fluffy = brush(0.95)
  const gloss = brush(0.2, 0, true)
  const relief = createRelief(65)
  const furry = (radius: number, scale: Vec3): BufferGeometry => {
    const ball = new SphereGeometry(radius, 26, 18)
    const position = ball.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
      const swell = 1 + 0.018 * relief(x * 120 + 7, y * 120 + z * 90)
      position.setXYZ(i, x * swell * scale[0], y * swell * scale[1], z * swell * scale[2])
    }
    ball.computeVertexNormals()
    return ball
  }
  return (parent, at, size, tone, scarf, turn) => {
    const bear = new Group()
    const fur = (x: number, y: number, z: number): Color => new Color(tone).multiplyScalar(0.92 + 0.1 * relief(x * 150, y * 150 + z * 110))
    const pale = new Color(tone).lerp(new Color(0xfff8ec), 0.7)
    fluffy(bear, furry(0.088, [1.02, 0.96, 0.92]), fur, [0, 0.082, 0])
    fluffy(bear, furry(0.058, [1, 1, 0.5]), pale, [0, 0.078, 0.06])
    fluffy(bear, furry(0.086, [1.12, 0.94, 0.96]), fur, [0, 0.212, 0.004])
    for (const s of [-1, 1]) {
      fluffy(bear, furry(0.03, [1, 1, 0.6]), fur, [s * 0.067, 0.283, 0])
      fluffy(bear, new SphereGeometry(0.018, 14, 10).scale(1, 1, 0.5), pale, [s * 0.067, 0.283, 0.013])
      fluffy(bear, furry(0.03, [0.85, 1.4, 0.9]), fur, [s * 0.09, 0.105, 0.034], [-0.5, 0, s * 0.55])
      fluffy(bear, furry(0.037, [0.95, 0.95, 1.25]), fur, [s * 0.056, 0.032, 0.078], [0, s * 0.25, 0])
      fluffy(bear, new SphereGeometry(0.022, 14, 10).scale(1, 1, 0.35), pale, [s * 0.066, 0.034, 0.121], [0, s * 0.25, 0])
      gloss(bear, new SphereGeometry(0.0095, 14, 10), 0x1a1210, [s * 0.038, 0.222, 0.081])
      gloss(bear, new SphereGeometry(0.0028, 8, 6), 0xffffff, [s * 0.038 - 0.003, 0.2265, 0.0892])
      fluffy(bear, new SphereGeometry(0.014, 12, 8).scale(1, 0.7, 0.3), 0xe89a90, [s * 0.062, 0.198, 0.0735], [0, s * 0.6, 0])
    }
    fluffy(bear, furry(0.03, [1.15, 0.85, 0.7]), pale, [0, 0.196, 0.079])
    gloss(bear, new SphereGeometry(0.0085, 14, 10).scale(1.3, 0.85, 0.8), 0x3a2018, [0, 0.206, 0.099])
    gloss(bear, pipe([[-0.013, 0.19, 0.0985], [-0.007, 0.1855, 0.1], [0, 0.184, 0.1005], [0.007, 0.1855, 0.1], [0.013, 0.19, 0.0985]], 0.0014, 14, 5), 0x3a2018)
    // 首に巻いた、色違いの布
    fluffy(bear, new TorusGeometry(0.06, 0.014, 10, 30).rotateX(Math.PI / 2), scarf, [0, 0.146, 0.008])
    fluffy(bear, roundedBox([0.024, 0.055, 0.01], 0.004), scarf, [0.034, 0.118, 0.078], [-0.12, 0, 0.2])
    bear.position.set(...at)
    bear.rotation.y = turn
    bear.scale.setScalar(size)
    parent.add(bear)
  }
}

/** 氷を敷いた浅い箱に、3列に並べたサケの切り身。幅は約1.5m、奥行きは約0.9m。 */
export function createSalmonTray(): Group {
  const object = new Group()
  const random = createRandom(61)
  const relief = createRelief(61)
  const wet = brush(0.3, 0, true)
  const steel = brush(0.35, 0.7)
  // 砕いた氷と、それを受ける浅い箱
  wet(object, sheet(96, 56, [1, 1], 1, (u, v) => {
    const [x, z] = [(u - 0.5) * 1.5, (0.5 - v) * 0.86]
    const edge = Math.min(1, (0.5 - Math.abs(u - 0.5)) * 16, (0.5 - Math.abs(v - 0.5)) * 10)
    return [x, 0.012 + edge * (0.034 + 0.014 * relief(x * 34, z * 34) + 0.01 * relief(x * 80 + 3, z * 80)), z]
  }), (x, _, z) => new Color(0xb9c8d0).multiplyScalar(0.84 + 0.2 * relief(x * 70, z * 70)))
  for (const s of [-1, 1]) {
    steel(object, roundedBox([1.56, 0.07, 0.02], 0.006), 0xb4babc, [0, 0.035, s * 0.44])
    steel(object, roundedBox([0.02, 0.07, 0.9], 0.006), 0xb4babc, [s * 0.77, 0.035, 0])
  }
  // 身の筋。手前の縁に、銀色の皮が付く
  const flesh = new MeshStandardNodeMaterial({ roughness: 0.42, map: createPicture(768, 384, 61, (ctx, w, h, roll) => {
    ctx.fillStyle = '#d9602f'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = roll() < 0.5 ? 'rgba(238, 130, 78, 0.12)' : 'rgba(176, 60, 24, 0.1)'
      ctx.beginPath()
      ctx.ellipse(roll() * w, roll() * h, 20 + roll() * 60, 6 + roll() * 16, roll() * 3, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.lineCap = 'round'
    for (let x = -120; x < w + 60; x += 40 + roll() * 12) {
      ctx.strokeStyle = `rgba(250, 206, 172, ${0.55 + roll() * 0.3})`
      ctx.lineWidth = 4 + roll() * 4
      ctx.beginPath()
      ctx.moveTo(x, h)
      ctx.quadraticCurveTo(x + 90 + roll() * 14, h * 0.62, x + 66, h * 0.44)
      ctx.quadraticCurveTo(x + 96, h * 0.2, x + 40 + roll() * 16, 0)
      ctx.stroke()
    }
    const skin = ctx.createLinearGradient(0, h * 0.84, 0, h)
    skin.addColorStop(0, 'rgba(240, 214, 196, 0)')
    skin.addColorStop(0.25, '#cfc4bc')
    skin.addColorStop(0.45, '#a3abb0')
    skin.addColorStop(1, '#3f494f')
    ctx.fillStyle = skin
    ctx.fillRect(0, h * 0.84, w, h * 0.16)
  }) })
  const fillet = (long: number, wide: number): BufferGeometry => sheet(28, 18, [1, 1], 1, (u, v) => {
    const taper = (1 - 0.5 * u ** 1.8) * Math.sqrt(Math.max(0, 1 - Math.abs(2 * u - 1) ** 7))
    const across = v * 2 - 1
    const rise = Math.max(0, 1 - Math.abs(across) ** 5) ** 0.5 * Math.max(0, 1 - Math.abs(2 * u - 1) ** 9) ** 0.5
    return [(u - 0.5) * long, rise * 0.03 + 0.003 * Math.sin(u * 60) * rise, -across * wide * 0.5 * taper + 0.05 * (u - 0.4) ** 2]
  })
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 6; i++) {
      const at: Vec3 = [-0.57 + i * 0.226 + (row % 2) * 0.03, 0.066 + (random() - 0.5) * 0.006, -0.27 + row * 0.255]
      addMesh(object, fillet(0.205 + random() * 0.014, 0.135 + random() * 0.012), flesh, at, [0.34, (random() - 0.5) * 0.16, (random() - 0.5) * 0.06])
    }
    // 切り身の列を仕切る、緑の飾り葉
    wet(object, sheet(150, 1, [1, 1], 1, (u, v) => [(u - 0.5) * 1.44, 0.03 + v * (0.062 + 0.02 * Math.abs(((u * 37) % 1) * 2 - 1)), -0.37 + row * 0.255 - v * 0.02]), (_, y) => new Color(0x2c7a34).multiplyScalar(0.7 + y * 5))
  }
  return object
}

export interface Bread {
  /** 木の浅い盆 */
  tray(parent: Group, x: number, z: number, w: number, d: number): void
  /** 山形の食パン。order で焼き色のムラを変える */
  loaf(order: number): Group
  /** つぶあんとバターを挟んだパン。order で焼き色のムラを変える */
  bun(order: number): Group
  /** 格子の筋を付けたメロンパン */
  melon(parent: Group, order: number, at: Vec3, turn: number): void
}

export function createBread(library: SurfaceLibrary): Bread {
  const relief = createRelief(66)
  const crust = brush(0.5)
  const matte = brush(0.8)
  const soft = brush(0.35)
  const wood = library.material('wood', 0xe0b888)
  /** 焼き色。level が高いほど濃い */
  const baked = (level: number, x: number, y: number, z: number): Color =>
    new Color(0xe6bd7c).lerp(new Color(0x96501c), Math.max(0, Math.min(1, level + 0.16 * relief(x * 40, z * 40 + y * 30))))
  return {
    tray(parent, x, z, w, d) {
      addMesh(parent, roundedBox([w, 0.018, d], 0.006, 0.6), wood, [x, 0.009, z])
      for (const s of [-1, 1]) {
        addMesh(parent, roundedBox([w, 0.036, 0.014], 0.005, 0.6), wood, [x, 0.022, z + (s * d) / 2])
        addMesh(parent, roundedBox([0.014, 0.036, d], 0.005, 0.6), wood, [x + (s * w) / 2, 0.022, z])
      }
    },
    loaf(i) {
      const loaf = new Group()
      crust(loaf, roundedBox([0.2, 0.13, 0.28], 0.018), (px, y, z) => baked(0.35 + y * 2.2, px, y, z), [0, 0.065, 0])
      for (const s of [-1, 1]) crust(loaf, new SphereGeometry(1, 26, 18).scale(0.106, 0.075, 0.078), (px, y, z) => baked(0.42 + y * 7, px + i, y, z), [0, 0.128, s * 0.068])
      return loaf
    },
    bun(i) {
      const bun = new Group()
      const half = (lift: number, high: number, tilt: number, level: number): void => {
        crust(bun, new SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.09, high, 0.066), (px, y, pz) => baked(level + (y / high) * 0.5, px + i, y, pz), [0, lift, -0.006], [tilt, 0, 0])
      }
      crust(bun, new SphereGeometry(1, 28, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.088, 0.03, 0.064), (px, y, pz) => baked(0.3, px, y, pz), [0, 0.03, 0])
      matte(bun, new CylinderGeometry(1, 1, 1, 28).scale(0.079, 0.004, 0.056), 0xe8d3a8, [0, 0.032, 0])
      const paste = new SphereGeometry(1, 30, 14).scale(0.082, 0.013, 0.063)
      const position = paste.getAttribute('position')
      for (let k = 0; k < position.count; k++) position.setY(k, position.getY(k) * (1 + 0.35 * relief(position.getX(k) * 130 + i, position.getZ(k) * 130)))
      paste.computeVertexNormals()
      soft(bun, paste, (px, _, pz) => new Color(0x4a1c1c).multiplyScalar(0.8 + 0.5 * relief(px * 160, pz * 160)), [0, 0.042, 0.007])
      soft(bun, roundedBox([0.11, 0.014, 0.075], 0.003), 0xf4dc84, [0, 0.058, 0.012], [-0.14, 0, 0])
      half(0.064, 0.042, -0.14, 0.35)
      return bun
    },
    melon(parent, i, at, turn) {
      const dome = new SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(0.082, 0.056, 0.082)
      const position = dome.getAttribute('position')
      const groove = (x: number, z: number): number => {
        const cut = (value: number): number => Math.max(0, 1 - Math.abs(((value / 0.03) % 1 + 1.5) % 1 - 0.5) * 9)
        return Math.min(1, cut(x + z * 0.35) + cut(z - x * 0.35))
      }
      for (let k = 0; k < position.count; k++) position.setY(k, position.getY(k) - 0.005 * groove(position.getX(k), position.getZ(k)))
      dome.computeVertexNormals()
      matte(parent, dome, (px, y, pz) => new Color(0xf0cf7e).lerp(new Color(0xc98f3a), Math.min(1, groove(px, pz) * 0.75 + Math.max(0, 0.2 - y * 6) + 0.12 * relief(px * 90 + i, pz * 90))), at, [0, turn, 0])
    },
  }
}

/** 具を載せたしょうゆラーメンの丼を、1杯ずつ作る。原点は丼の底で、直径は約0.32m。 */
export function createRamenBowls(): () => Group {
  const random = createRandom(68)
  const relief = createRelief(68)
  const glaze = brush(0.18)
  const wet = brush(0.32, 0, true)
  const matte = brush(0.75)
  const soup = new MeshStandardNodeMaterial({ roughness: 0.12, map: createPicture(512, 512, 68, (ctx, w, h, roll) => {
    ctx.fillStyle = '#6a3410'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 150; i++) {
      const [x, y, r] = [roll() * w, roll() * h, 3 + roll() ** 3 * 26]
      ctx.fillStyle = 'rgba(206, 132, 40, 0.34)'
      ctx.strokeStyle = 'rgba(246, 190, 96, 0.5)'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
  }) })
  const swirl = new MeshStandardNodeMaterial({ roughness: 0.7, side: DoubleSide, map: createPicture(256, 256, 1, (ctx, w, h) => {
    ctx.fillStyle = '#f6f2ea'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#e0607c'
    ctx.lineWidth = 17
    ctx.lineCap = 'round'
    ctx.beginPath()
    for (let k = 0; k <= 60; k++) {
      const [a, r] = [k * 0.17, 10 + k * 1.15]
      ctx.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r)
    }
    ctx.stroke()
  }) })
  return () => {
    const bowl = new Group()
    glaze(bowl, turned([[0, 0.012], [0.056, 0.012], [0.058, 0], [0.066, 0], [0.066, 0.016], [0.1, 0.034], [0.138, 0.07], [0.158, 0.112], [0.162, 0.124], [0.157, 0.125], [0.15, 0.108], [0.13, 0.07], [0, 0.05]], 56), (px, y, pz) => {
      const r = Math.hypot(px, pz)
      return new Color(y > 0.108 && r > 0.15 ? 0xa8221c : y < 0.02 && r > 0.05 ? 0xa8221c : 0xece6d8)
    })
    addMesh(bowl, new CircleGeometry(0.147, 48), soup, [0, 0.1, 0], [-Math.PI / 2, 0, 0])
    // 縮れた麺。手前の半分で、汁から盛り上がる
    for (let i = 0; i < 46; i++) {
      const [a, off] = [-0.5 + random() * 1, (random() - 0.5) * 0.19]
      const [nx, nz] = [Math.cos(a), Math.sin(a)]
      const reach = Math.sqrt(Math.max(0.001, 0.0185 - off * off)) * 0.94
      const phase = random() * 6
      const points = Array.from({ length: 13 }, (_, k): Vec3 => {
        const t = (k / 12) * 2 - 1
        const along = t * reach
        const wave = 0.0045 * Math.sin(k * 1.9 + phase)
        const [px, pz] = [nx * along - nz * (off + wave), nz * along + nx * (off + wave)]
        return [px, 0.1 + 0.014 * (1 - t ** 6) * (0.4 + 0.6 * random()) - 0.003, pz + 0.004]
      })
      wet(bowl, pipe(points, 0.0027, 34, 6), new Color(0xe9c574).multiplyScalar(0.86 + random() * 0.2))
    }
    // チャーシュー。脂の層が渦を巻く
    for (const [cx, cz, tilt, lift] of [[-0.062, -0.05, 0.34, 0.124], [-0.092, 0.012, 0.3, 0.121]] as const) {
      wet(bowl, new CylinderGeometry(0.047, 0.045, 0.009, 40, 1).translate(0, 0, 0), 0x9a5a34, [cx, lift, cz], [tilt, 0, -0.16])
      const face = new RingGeometry(0.001, 0.0465, 48, 12).rotateX(-Math.PI / 2)
      wet(bowl, face, (px, _, pz) => {
        const [r, angle] = [Math.hypot(px, pz) / 0.0465, Math.atan2(pz, px)]
        const layer = Math.sin(r * 13 - angle + relief(px * 60, pz * 60) * 1.2)
        return r > 0.93 ? new Color(0x5c2a14) : new Color(0xb87650).lerp(new Color(0xf0d2b0), layer > 0.5 ? 0.85 : 0.06 + 0.14 * relief(px * 140, pz * 140))
      }, [cx, lift + 0.0051, cz], [tilt, 0, -0.16])
    }
    // 半熟の卵
    for (const [ex, ez, spin] of [[0.05, -0.066, 0.4], [0.088, -0.022, 0.9]] as const) {
      const egg = new Group()
      glaze(egg, new SphereGeometry(1, 26, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.034, 0.024, 0.026), 0xc99a6a)
      glaze(egg, new CircleGeometry(1, 32).rotateX(-Math.PI / 2).scale(0.034, 1, 0.026), 0xf2ead8, [0, 0.0002, 0])
      glaze(egg, new SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.017, 0.004, 0.0165), 0xf09a1c, [0.002, 0.0004, 0])
      egg.position.set(ex, 0.124, ez)
      egg.rotation.set(0.42, spin, 0)
      bowl.add(egg)
    }
    // 縁に立てた海苔・なると・メンマ・刻みねぎ
    for (const [nx, lean] of [[-0.03, -0.24], [0.026, -0.3]] as const) matte(bowl, sheet(5, 6, [1, 1], 1, (u, v) => [nx + (u - 0.5) * 0.085, 0.09 + v * 0.105, -0.118 + lean * v * 0.12 + 0.004 * Math.sin(u * 5)]), (px, y) => new Color(0x16241a).multiplyScalar(0.8 + 0.5 * relief(px * 120, y * 120)))
    addMesh(bowl, new CylinderGeometry(0.025, 0.025, 0.007, 28), swirl, [0.045, 0.125, 0.052], [0.2, 0.4, -0.08])
    for (let i = 0; i < 6; i++) wet(bowl, roundedBox([0.062, 0.008, 0.013], 0.003), new Color(0xb98a42).multiplyScalar(0.85 + random() * 0.25), [0.096 + (random() - 0.5) * 0.014, 0.122 + i * 0.0022, 0.018 + i * 0.008], [0, 1.1 + random() * 0.4, (random() - 0.5) * 0.2])
    for (let i = 0; i < 34; i++) {
      const [a, r] = [random() * Math.PI * 2, Math.sqrt(random()) * 0.042]
      wet(bowl, new TorusGeometry(0.0052, 0.0019, 5, 10), random() < 0.6 ? 0x74a83c : 0xc8dc9c, [-0.02 + Math.cos(a) * r, 0.121 + random() * 0.01, 0.062 + Math.sin(a) * r * 0.7], [Math.PI / 2 + (random() - 0.5) * 1.2, (random() - 0.5) * 0.9, 0])
    }
    return bowl
  }
}

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 文字だけの札や看板の絵。行を縦に等分して並べる。 */
export function createLettering([w, h]: readonly [number, number], ground: string, ink: string, lines: readonly string[]): Texture {
  return createPicture(1024, Math.round((1024 * h) / w), 1, (ctx, pw, ph) => {
    ctx.fillStyle = ground
    ctx.fillRect(0, 0, pw, ph)
    ctx.fillStyle = ink
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const size = Math.min((ph / lines.length) * 0.66, (pw * 0.9) / Math.max(...lines.map((line) => line.length)))
    ctx.font = `900 ${size}px ${JP_FONT}`
    lines.forEach((line, i) => ctx.fillText(line, pw / 2, (ph * (i + 0.53)) / lines.length, pw * 0.92))
  })
}

/** 紙や板に刷った札。正面は +Z で、原点は中央。 */
export function addSign(parent: Group, at: Vec3, size: readonly [number, number], lines: readonly string[], ground: string, ink: string, lean = 0): void {
  addMesh(parent, new PlaneGeometry(...size), new MeshStandardNodeMaterial({ map: createLettering(size, ground, ink, lines), roughness: 0.8, side: DoubleSide }), at, [lean, 0, 0])
}
