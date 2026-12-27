import {
  ConeGeometry,
  CylinderGeometry,
  Group,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  SphereGeometry,
  type Texture,
  TorusGeometry,
} from 'three/webgpu'
import { abs, color, float, mix, mx_fractal_noise_float, normalMap, positionLocal, positionWorld, smoothstep, time, uniform, vec2, vec3 } from 'three/tsl'
import { addMesh, glow, markDynamic, type SurfaceLibrary, worldBox } from '../kit.ts'
import { createPicture } from '../textures.ts'
import { addRod } from './street.ts'

const JP_FONT = '"Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", sans-serif'

/** 文字だけの案内板。 */
function createSign(width: number, height: number, seed: number, background: string, ink: string, lines: readonly string[]): Texture {
  return createPicture(width, height, seed, (ctx, w, h) => {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = ink
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const row = h / lines.length
    ctx.font = `900 ${row * 0.6}px ${JP_FONT}`
    lines.forEach((line, i) => ctx.fillText(line, w / 2, row * (i + 0.54), w * 0.9))
  })
}

/** 屋上の天体望遠鏡。原点は架台の足元。 */
export function createTelescope(library: SurfaceLibrary): Group {
  const telescope = new Group()
  const white = library.material('paintedMetal', 0xd9dde0, 0.1)
  const dark = library.material('paintedMetal', 0x2a2e33, 0.5)
  addMesh(telescope, new CylinderGeometry(0.13, 0.17, 1.3, 32), white, [0, 0.65, 0])
  addMesh(telescope, new CylinderGeometry(0.17, 0.17, 0.1, 32), dark, [0, 1.33, 0])
  // 赤道儀と釣り合いおもり
  const mount = new Group()
  mount.position.y = 1.5
  mount.rotation.z = -0.35
  addMesh(mount, worldBox(0.2, 0.32, 0.22), dark)
  addRod(mount, [0, 0, 0], [-0.5, -0.1, 0], 0.02, dark)
  addMesh(mount, new CylinderGeometry(0.09, 0.09, 0.12, 24), dark, [-0.42, -0.085, 0], [0, 0, Math.PI / 2])
  telescope.add(mount)
  // 鏡筒は左上の夜空へ向ける
  const tube = new Group()
  tube.position.set(0.12, 1.76, 0)
  tube.rotation.set(-0.35, 0, 0.62)
  addMesh(tube, new CylinderGeometry(0.135, 0.135, 1.25, 40), white, [0, 0.15, 0])
  addMesh(tube, new CylinderGeometry(0.158, 0.158, 0.3, 40, 1, true), dark, [0, 0.9, 0])
  addMesh(tube, new CylinderGeometry(0.1, 0.135, 0.12, 40), dark, [0, -0.53, 0])
  addMesh(tube, new CylinderGeometry(0.035, 0.035, 0.2, 20), dark, [0, -0.68, 0])
  addMesh(tube, new CylinderGeometry(0.03, 0.03, 0.5, 20), dark, [-0.12, 0.05, 0.14])
  for (const y of [-0.2, 0.45]) addMesh(tube, new TorusGeometry(0.14, 0.014, 10, 40), dark, [0, y, 0], [Math.PI / 2, 0, 0])
  telescope.add(tube)
  return telescope
}

/** 自分が住むアパート。正面は +Z、原点は正面下端の中央。自室は 2 階の左から2つ目。 */
export const OWN_WINDOW = { x: -1.15, y: 4.45, width: 0.74, height: 1.2 } as const

export interface Apartment {
  object: Group
  /** TV の光の強さ（0〜1）。自室の窓だけが光る。null は部屋ごと消灯 */
  setScreenLight(level: number | null): void
}

export function createApartment(library: SurfaceLibrary): Apartment {
  const object = markDynamic(new Group())
  const width = 11.2
  const height = 6.3
  const plaster = library.material('plaster', 0xa9a294)
  const frame = library.material('paintedMetal', 0x34373b, 0.5)
  const pale = library.material('paintedMetal', 0xb4b7b4)
  addMesh(object, worldBox(width, height, 5, 2.4), plaster, [0, height / 2, -2.5])
  addMesh(object, worldBox(width + 0.5, 0.22, 5.6), library.material('concrete', 0x77777a), [0, height + 0.1, -2.4])
  addMesh(object, worldBox(width + 0.04, 0.16, 0.08), library.material('concrete', 0x8a8a86), [0, 3.15, 0.02])
  addMesh(object, worldBox(width, 0.5, 0.06, 1.6), library.material('blockWall'), [0, 0.25, 0.02])

  const dark = new MeshStandardNodeMaterial({ color: 0x0b1018, roughness: 0.12 })
  const curtain = new MeshStandardNodeMaterial({ color: 0x39465c, roughness: 1 })
  // TV を背に、こちらを向いて座る人影まで見える室内
  const room = createPicture(256, 416, 505, (ctx, w, h) => {
    const wall = ctx.createLinearGradient(0, 0, 0, h)
    wall.addColorStop(0, '#5d7fb0')
    wall.addColorStop(0.55, '#9dc0ea')
    wall.addColorStop(1, '#dcecff')
    ctx.fillStyle = wall
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(18, 28, 48, 0.55)'
    ctx.fillRect(w * 0.6, h * 0.16, w * 0.24, h * 0.7)
    ctx.filter = 'blur(3px)'
    ctx.fillStyle = '#060a12'
    ctx.beginPath()
    ctx.ellipse(w * 0.55, h * 0.55, w * 0.125, h * 0.098, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(w * 0.5, h * 0.6, w * 0.1, h * 0.1)
    ctx.beginPath()
    ctx.moveTo(w * 0.2, h)
    ctx.quadraticCurveTo(w * 0.22, h * 0.7, w * 0.46, h * 0.67)
    ctx.lineTo(w * 0.64, h * 0.67)
    ctx.quadraticCurveTo(w * 0.88, h * 0.7, w * 0.9, h)
    ctx.fill()
    ctx.filter = 'none'
  })
  const lit = glow(0xffffff, 1, room)
  const xs = [-4.3, OWN_WINDOW.x, 1.75, 4.5]
  for (const y of [1.55, OWN_WINDOW.y]) {
    for (const x of xs) {
      const own = x === OWN_WINDOW.x && y === OWN_WINDOW.y
      const { width: w, height: h } = OWN_WINDOW
      const pane = addMesh(object, new PlaneGeometry(w, h), own ? lit : dark, [x, y, 0.015])
      pane.castShadow = false
      for (const dx of [-w / 2, 0, w / 2]) addMesh(object, worldBox(0.045, h + 0.08, 0.07), frame, [x + dx, y, 0.03])
      for (const dy of [-h / 2, h / 2]) addMesh(object, worldBox(w + 0.08, 0.05, 0.1), frame, [x, y + dy, 0.03])
      // 自室と同じ、半開きのカーテン
      if (own) for (let i = 0; i < 4; i++) addMesh(object, worldBox(0.06, h - 0.02, 0.012), curtain, [x - w / 2 + 0.05 + i * 0.06, y, 0.024])
      addMesh(object, worldBox(0.75, 0.55, 0.3), pale, [x + 1.1, y - 0.95, 0.17])
    }
  }
  addMesh(object, new CylinderGeometry(0.045, 0.045, height, 12), pale, [-2.7, height / 2, 0.08])
  return {
    object,
    setScreenLight(level) {
      lit.emissiveIntensity = level === null ? 0 : 0.25 + level * 1.5
      lit.color.setHex(level === null ? 0x0a0c10 : 0x888888)
    },
  }
}

export interface WorkTruck {
  object: Group
  update(time: number): void
}

/** 道路規制の作業車。荷台の矢印板と回転灯が +Z を向く。 */
export function createWorkTruck(library: SurfaceLibrary): WorkTruck {
  const object = new Group()
  const yellow = library.material('paintedMetal', 0xd59a16, 0.1)
  const dark = library.material('paintedMetal', 0x1d2023, 0.4)
  const rubber = new MeshStandardNodeMaterial({ color: 0x0c0c0d, roughness: 0.9 })
  addMesh(object, worldBox(2.1, 0.18, 5.6), dark, [0, 0.75, -2.4])
  addMesh(object, worldBox(2.15, 0.62, 3.6), yellow, [0, 1.15, -1.7])
  addMesh(object, worldBox(2.1, 1.7, 1.6), yellow, [0, 1.72, -4.5])
  addMesh(object, worldBox(1.8, 0.62, 0.04), dark, [0, 2.1, -3.69])
  for (const x of [-0.92, 0.92]) {
    for (const z of [-0.9, -4.5]) {
      addMesh(object, new CylinderGeometry(0.42, 0.42, 0.28, 32), rubber, [x, 0.42, z], [0, 0, Math.PI / 2])
      addMesh(object, new CylinderGeometry(0.2, 0.2, 0.29, 20), library.material('paintedMetal', 0x9a9d9f, 0.6), [x, 0.42, z], [0, 0, Math.PI / 2])
    }
    const lamp = addMesh(object, worldBox(0.3, 0.14, 0.03), glow(0xff1c10, 4), [x * 0.9, 0.98, 0.12])
    lamp.castShadow = false
  }
  // 荷台の後ろに立てた矢印板
  const arrows = createPicture(1024, 512, 61, (ctx, w, h) => {
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#ffb01e'
    for (let i = 0; i < 3; i++) {
      for (let k = -5; k <= 5; k++) {
        for (let layer = 0; layer < 3; layer++) {
          ctx.beginPath()
          ctx.arc(130 + i * 310 + Math.abs(k) * 34 + layer * 38, h / 2 + k * 40, 14, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
  })
  addMesh(object, worldBox(2.2, 1.18, 0.1), dark, [0, 2.4, 0.02])
  const board = glow(0xffffff, 0, arrows)
  addMesh(object, new PlaneGeometry(2.06, 1.04), board, [0, 2.4, 0.08])
  for (const x of [-0.8, 0.8]) addMesh(object, worldBox(0.07, 0.6, 0.07), dark, [x, 1.6, 0])
  const beacon = glow(0xff9a14, 0)
  for (const x of [-0.75, 0.75]) addMesh(object, new CylinderGeometry(0.09, 0.1, 0.17, 20), beacon, [x, 2.68, -4.4])
  return {
    object,
    update(time) {
      board.emissiveIntensity = time % 1.3 < 0.85 ? 2.4 : 0.05
      beacon.emissiveIntensity = 2 + 14 * Math.max(0, Math.sin(time * 6.5)) ** 4
    },
  }
}

/** 門型の案内標識。原点は路面の中央。 */
export function createGantry(library: SurfaceLibrary, span: number): Group {
  const gantry = new Group()
  const steel = library.material('paintedMetal', 0x7d8587, 0.5)
  for (const x of [-span / 2, span / 2]) addMesh(gantry, worldBox(0.26, 6.4, 0.26), steel, [x, 3.2, 0])
  for (const y of [5.4, 6.3]) addMesh(gantry, worldBox(span, 0.14, 0.14), steel, [0, y, 0])
  for (let x = -span / 2; x < span / 2; x += 0.9) addRod(gantry, [x, 5.4, 0], [x + 0.9, 6.3, 0], 0.03, steel)
  const message = createSign(1024, 320, 62, '#050505', '#ffa51e', ['集中工事 夜間通行止', '0時 ― 5時'])
  addMesh(gantry, worldBox(5.2, 1.66, 0.2), steel, [-1.2, 5.6, 0.18])
  addMesh(gantry, new PlaneGeometry(5, 1.5), glow(0xffffff, 1.5, message), [-1.2, 5.6, 0.29])
  return gantry
}

export interface RiverWater {
  object: Group
  /** flood は 0 で平常、1 で橋を飲み込む赤い濁流。offset は流れた距離（m） */
  setFlow(offset: number, flood: number): void
}

/** 川面。-Z 側が上流で、普段は手前へ流れてくる。bridgeZ の橋脚まわりには泡が立つ。 */
export function createRiverWater(width: number, length: number, bridgeZ: number): RiverWater {
  const object = markDynamic(new Group())
  const travel = uniform(0)
  const surge = uniform(0)
  const world = positionWorld.xz
  // 模様を流れの向きへ引き伸ばす
  const streak = vec3(world.x.mul(0.75), world.y.sub(travel).mul(0.2), time.mul(0.12))
  const swell = mx_fractal_noise_float(streak, 4)
  const ripple = vec3(world.x.mul(2.6), world.y.sub(travel).mul(1.1), time.mul(0.5))
  const slope = vec2(
    mx_fractal_noise_float(ripple, 3).add(swell.mul(0.5)),
    mx_fractal_noise_float(ripple.add(vec3(19, 7, 0)), 3).add(swell.mul(0.5)),
  ).mul(mix(float(0.32), float(0.55), surge))

  const material = new MeshStandardNodeMaterial({ metalness: 0 })
  const calm = mix(color(0x0b1417), color(0x22343a), swell.add(0.5))
  const blood = mix(color(0x3a0204), color(0x7c0806), swell.mul(1.2).add(0.5))
  const wake = smoothstep(5, 0, abs(world.y.sub(bridgeZ))).mul(surge)
  const foam = smoothstep(0.34, 0.66, swell.add(slope.x.mul(0.45)).add(wake.mul(0.22))).mul(surge)
  material.colorNode = mix(mix(calm, blood, surge), color(0x8a3a34), foam.mul(0.7))
  // 夜の照明だけでは沈むため、赤い水自体をわずかに光らせる
  material.emissiveNode = blood.mul(surge).mul(0.14)
  material.roughnessNode = mix(float(0.16), float(0.6), foam)
  material.normalNode = normalMap(vec3(slope, 1).normalize().mul(0.5).add(0.5), vec2(1, 1))
  material.positionNode = positionLocal.add(vec3(0, swell.mul(surge.mul(0.45).add(0.06)), 0))
  const geometry = new PlaneGeometry(width, length, 90, 160).rotateX(-Math.PI / 2)
  addMesh(object, geometry, material).castShadow = false
  return {
    object,
    setFlow(offset, flood) {
      travel.value = offset
      surge.value = flood
    },
  }
}

/** 欄干のある桁橋。長さは X 方向、原点は橋面の中央。 */
export function createBridge(library: SurfaceLibrary, span: number, clearance: number): Group {
  const bridge = new Group()
  const concrete = library.material('concrete', 0xa6a49c)
  const rail = library.material('paintedMetal', 0x5f7a70, 0.4)
  addMesh(bridge, worldBox(span, 0.5, 4.4), concrete, [0, -0.25, 0])
  addMesh(bridge, worldBox(span, 0.55, 3.2), library.material('concrete', 0x86857f), [0, -0.75, 0])
  for (const x of [-span * 0.2, span * 0.2]) addMesh(bridge, worldBox(0.95, clearance + 2, 3), concrete, [x, -1 - (clearance + 2) / 2, 0])
  for (const z of [-2.1, 2.1]) {
    addMesh(bridge, worldBox(span, 0.18, 0.2), concrete, [0, 0.09, z])
    for (const y of [0.6, 1.05]) addMesh(bridge, worldBox(span, 0.07, 0.07), rail, [0, y, z])
    for (let x = -span / 2; x <= span / 2; x += 1.1) addMesh(bridge, worldBox(0.07, 1, 0.07), rail, [x, 0.55, z])
  }
  return bridge
}

/** 水位を読む量水標。原点は平常時の水面。 */
export function createWaterGauge(height: number): Group {
  const gauge = new Group()
  const scale = createPicture(128, 1024, 63, (ctx, w, h) => {
    ctx.fillStyle = '#e8e8e2'
    ctx.fillRect(0, 0, w, h)
    ctx.font = `900 64px ${JP_FONT}`
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 ? '#c22a20' : '#16181c'
      ctx.fillRect(0, (i * h) / 10, w * 0.42, h / 20)
      ctx.fillText(String(5 - i * 0.5).slice(-1), w * 0.56, ((i + 0.62) * h) / 10)
    }
  })
  addMesh(gauge, new PlaneGeometry(0.34, height), new MeshStandardNodeMaterial({ map: scale, roughness: 0.6 }), [0, height / 2, 0])
  return gauge
}

/** 屋根つきのホーム。線路は +X 側、奥行きは -Z 方向。原点はホーム端の床面。 */
export function createPlatform(library: SurfaceLibrary, length: number): Group {
  const platform = new Group()
  const concrete = library.material('concrete', 0x9c9b96)
  const steel = library.material('paintedMetal', 0x8d979b, 0.4)
  const z = -length / 2 + 6
  addMesh(platform, worldBox(6, 1.1, length, 2.4), concrete, [-3, -0.55, z])
  // 点字ブロックと白線
  const tactile = createPicture(256, 256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#c99a1c'
    ctx.fillRect(0, 0, w, h)
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        const [cx, cy] = [26 + x * 51, 26 + y * 51]
        const dome = ctx.createRadialGradient(cx - 4, cy - 5, 2, cx, cy, 18)
        dome.addColorStop(0, '#f4cb55')
        dome.addColorStop(1, '#8f6a0c')
        ctx.fillStyle = dome
        ctx.beginPath()
        ctx.arc(cx, cy, 17, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.strokeStyle = '#7a5c10'
    ctx.lineWidth = 4
    ctx.strokeRect(0, 0, w, h)
  })
  addMesh(platform, worldBox(0.4, 0.012, length, 0.4), new MeshStandardNodeMaterial({ map: tactile, roughness: 0.75 }), [-0.95, 0.006, z])
  addMesh(platform, worldBox(0.12, 0.01, length), library.material('paintedMetal', 0xe4e4de), [-0.5, 0.005, z])
  addMesh(platform, worldBox(0.3, 0.1, length), library.material('concrete', 0xb9b7b0), [-0.13, -0.04, z])

  // 線路と向かいの擁壁
  addMesh(platform, worldBox(5, 0.2, length, 1.4), library.material('soil', 0x8d8780), [2.5, -1.2, z])
  for (const x of [0.75, 1.85]) addMesh(platform, worldBox(0.07, 0.15, length), library.material('paintedMetal', 0xb9a99a, 0.8), [x, -0.98, z])
  for (let k = 6; k > 6 - length; k -= 0.65) addMesh(platform, worldBox(1.9, 0.12, 0.2), concrete, [1.3, -1.08, k])
  addMesh(platform, worldBox(0.3, 5, length, 1.6), library.material('blockWall', 0xa9aaa6), [4.6, 1.2, z])

  // 屋根・柱・蛍光灯
  addMesh(platform, worldBox(5.6, 0.12, length, 2), library.material('paintedMetal', 0x6e7679, 0.2), [-2.7, 3.25, z])
  addMesh(platform, worldBox(0.16, 0.3, length), steel, [0.05, 3.1, z])
  const tube = glow(0xe6f2ff, 7)
  for (let k = 3; k > 6 - length; k -= 5) {
    addMesh(platform, worldBox(0.24, 3.2, 0.24), steel, [-3.1, 1.6, k])
    addMesh(platform, worldBox(5.4, 0.18, 0.14), steel, [-2.7, 3.1, k])
    addMesh(platform, worldBox(0.24, 0.07, 1.4), steel, [-1.6, 3.12, k - 2.4])
    addMesh(platform, worldBox(0.07, 0.04, 1.25), tube, [-1.6, 3.07, k - 2.4]).castShadow = false
  }
  // 吊り下げの駅名標
  const name = createSign(1024, 300, 65, '#f2f3ef', '#1a2a3c', ['3番線　霧ヶ浜 方面'])
  addMesh(platform, worldBox(2.1, 0.62, 0.14), steel, [-1.9, 2.66, -3.4])
  addMesh(platform, new PlaneGeometry(2, 0.54), glow(0xffffff, 0.55, name), [-1.9, 2.66, -3.325])
  for (const x of [-2.7, -1.1]) addMesh(platform, worldBox(0.04, 0.3, 0.04), steel, [x, 3.05, -3.4])
  return platform
}

/** 工事用のバルーン投光器。原点は足元、明かりは高さ 3.4m。 */
export function createBalloonLight(library: SurfaceLibrary): Group {
  const stand = new Group()
  const steel = library.material('paintedMetal', 0x8b9193, 0.5)
  addMesh(stand, new CylinderGeometry(0.035, 0.035, 3.1, 14), steel, [0, 1.55, 0])
  addMesh(stand, new ConeGeometry(0.4, 0.5, 3, 1, true), steel, [0, 0.25, 0])
  const balloon = addMesh(stand, new SphereGeometry(0.36, 32, 24), new MeshBasicNodeMaterial({ color: 0xfff6e6 }), [0, 3.4, 0])
  balloon.scale.y = 0.72
  balloon.castShadow = false
  return stand
}
