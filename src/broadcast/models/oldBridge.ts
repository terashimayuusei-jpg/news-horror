import { BoxGeometry, type BufferGeometry, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4, MeshStandardNodeMaterial, Quaternion, Shape, SphereGeometry, Vector3 } from 'three/webgpu'
import { projectUv } from '../../scene/shapes.ts'
import { addMesh, type SurfaceLibrary, type Vec3, worldBox } from '../kit.ts'
import { createSurface } from '../textures.ts'
import { addRod } from './street.ts'

/** 古い鉄の橋の寸法（m）。原点は橋の中央の路面、橋は X の向きに架かる。 */
export const OLD_BRIDGE = { half: 2.1, span: 11.2, panel: 1.6, rise: 2.5, chord: 0.24 } as const

/** 塗り重ねた緑の塗装が剥がれ、赤錆の浮いた鋼板。1枚で 2m 四方 */
function createRustedSteel(): MeshStandardNodeMaterial {
  return new MeshStandardNodeMaterial({
    ...createSurface({
      seed: 321,
      size: 512,
      color(ctx, size, random) {
        ctx.fillStyle = '#5c6f66'
        ctx.fillRect(0, 0, size, size)
        for (let i = 0; i < 260; i++) {
          ctx.fillStyle = random() < 0.5 ? 'rgba(120, 138, 126, 0.16)' : 'rgba(44, 56, 50, 0.18)'
          ctx.fillRect(random() * size, random() * size, 10 + random() * 60, 4 + random() * 26)
        }
        // 剥がれた所。縁に、浮いた塗膜の明るい線が残る
        for (let i = 0; i < 46; i++) {
          const [x, y, r] = [random() * size, random() * size, 3 + random() ** 3.4 * 40]
          for (const [grow, tone] of [[1.16, 'rgba(116, 126, 112, 0.4)'], [1, 'rgba(82, 60, 46, 0.85)'], [0.66, 'rgba(98, 66, 46, 0.8)'], [0.3, 'rgba(60, 42, 34, 0.7)']] as const) {
            ctx.fillStyle = tone
            for (const [dx, dy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]] as const) {
              ctx.beginPath()
              for (let k = 0; k < 11; k++) {
                const a = (k / 11) * Math.PI * 2
                const reach = r * grow * (0.72 + 0.36 * Math.sin(k * 5.3 + i * 2.1))
                ctx.lineTo(x + dx + Math.cos(a) * reach * 1.25, y + dy + Math.sin(a) * reach)
              }
              ctx.fill()
            }
          }
          // 雨が引いた、錆の筋
          const drip = ctx.createLinearGradient(0, y, 0, y + r * 3.4)
          drip.addColorStop(0, 'rgba(96, 62, 42, 0.45)')
          drip.addColorStop(1, 'rgba(96, 62, 42, 0)')
          ctx.fillStyle = drip
          ctx.fillRect(x - r * 0.4, y, r * 0.8, r * 3.4)
        }
        for (let i = 0; i < 5000; i++) {
          ctx.fillStyle = random() < 0.6 ? 'rgba(84, 58, 42, 0.3)' : 'rgba(160, 160, 146, 0.16)'
          ctx.fillRect(random() * size, random() * size, 1 + random() * 2.4, 1 + random() * 2.4)
        }
      },
      mottling: 0.25,
      bump: 0.12,
      roughness: 0.8,
      roughnessVariation: 0.2,
    }),
    metalness: 0.12,
  })
}

/** 二点を結ぶ、H形に見える鋼材（腹板と両側の板） */
function addStrut(parent: Group, from: Vec3, to: Vec3, [wide, deep]: readonly [number, number], material: MeshStandardNodeMaterial, solid = false): void {
  const [a, b] = [new Vector3(...from), new Vector3(...to)]
  const length = a.distanceTo(b)
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize())
  const at = a.add(b).multiplyScalar(0.5)
  const parts: readonly (readonly [number, number, number])[] = solid ? [[wide, deep, 0]] : [[0.018, deep * 0.9, 0], [wide, 0.022, deep / 2], [wide, 0.022, -deep / 2]]
  for (const [w, d, z] of parts) {
    const mesh = addMesh(parent, worldBox(w, length, d).translate(0, 0, z), material)
    mesh.position.copy(at)
    mesh.quaternion.copy(turn)
  }
}

/** 切り石を積んだ橋脚。上流と下流の側が、水を切る形に尖る。top は上端の高さ。 */
function addPier(parent: Group, library: SurfaceLibrary, x: number, top: number, height: number): void {
  const stone = library.material('blockWall', 0x9a958a)
  const wet = library.material('blockWall', 0x4c4d42)
  const outline = (w: number, d: number, nose: number): Shape => {
    const shape = new Shape()
    ;[[-w, -d], [0, -d - nose], [w, -d], [w, d], [0, d + nose], [-w, d]].forEach(([px, py], i) => (i ? shape.lineTo(px, py) : shape.moveTo(px, py)))
    return shape
  }
  const block = (shape: Shape, depth: number): BufferGeometry => projectUv(new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }).rotateX(-Math.PI / 2), 1.9, true)
  addMesh(parent, block(outline(0.72, 2.2, 0.75), height - 0.3), stone, [x, top - height, 0])
  addMesh(parent, block(outline(0.86, 2.36, 0.8), 0.26), library.material('concrete', 0x9a978d), [x, top - 0.3, 0])
  // 水に浸かる裾と、根を守る石
  addMesh(parent, block(outline(0.74, 2.22, 0.76), 1.15), wet, [x, top - height, 0])
}

/** NRM-32: 架け替えの決まった、築100年の鉄の橋。clearance は路面から川底まで。 */
export function createOldBridge(library: SurfaceLibrary, spans: number, clearance: number): Group {
  const bridge = new Group()
  const steel = createRustedSteel()
  const { half, span, panel, rise, chord } = OLD_BRIDGE
  const total = spans * span
  const rivets: { at: Vec3; out: number }[] = []
  // 路面: 擦り減った床版と、端の低い縁石
  addMesh(bridge, worldBox(total, 0.2, half * 2 - 0.25, 2.4), library.material('concrete', 0x807d74), [0, -0.1, 0])
  for (const s of [-1, 1]) addMesh(bridge, worldBox(total, 0.16, 0.16), library.material('concrete', 0x8f8c82), [0, 0.06, s * (half - 0.24)])
  // 床版の下: 縦に4本、横に1区画ごとの桁。間を斜めの棒でつなぐ
  for (const z of [-1.35, -0.45, 0.45, 1.35]) {
    addMesh(bridge, worldBox(total, 0.26, 0.02), steel, [0, -0.33, z])
    addMesh(bridge, worldBox(total, 0.02, 0.16), steel, [0, -0.46, z])
  }
  for (let i = 0; i < spans; i++) {
    const left = -total / 2 + i * span + 0.16
    const count = Math.round((span - 0.32) / panel)
    const step = (span - 0.32) / count
    for (let k = 0; k <= count; k++) {
      const x = left + k * step
      addMesh(bridge, worldBox(0.02, 0.44, half * 2), steel, [x, -0.42, 0])
      addMesh(bridge, worldBox(0.2, 0.024, half * 2), steel, [x, -0.64, 0])
      if (k < count) for (const s of [-1, 1]) addRod(bridge, [x, -0.6, -s * (half - 0.1)], [x + step, -0.6, s * (half - 0.1)], 0.02, steel, 6)
    }
    // 上の弦材は、中ほどが高く、両端へ下がる
    const top = (k: number): number => (k === 0 || k === count ? 0 : rise * (1 - 0.3 * ((k / count - 0.5) * 2) ** 2))
    for (const s of [-1, 1]) {
      const z = s * half
      addMesh(bridge, worldBox(span - 0.2, chord, 0.02), steel, [left + (span - 0.32) / 2, -0.2, z - s * 0.08])
      addMesh(bridge, worldBox(span - 0.2, chord, 0.02), steel, [left + (span - 0.32) / 2, -0.2, z + s * 0.08])
      addMesh(bridge, worldBox(span - 0.2, 0.02, 0.24), steel, [left + (span - 0.32) / 2, -0.2 - chord / 2, z])
      for (let k = 0; k < count; k++) {
        const [x0, x1] = [left + k * step, left + (k + 1) * step]
        addStrut(bridge, [x0, top(k) - (k === 0 ? 0.2 : 0), z], [x1, top(k + 1) - (k === count - 1 ? 0.2 : 0), z], [0.2, 0.2], steel)
        if (k > 0) addStrut(bridge, [x0, -0.2, z], [x0, top(k), z], [0.13, 0.13], steel)
        // 斜材は、中央へ向かって下がる
        if (k > 0 && k < count - 1) {
          const down = k < count / 2
          addStrut(bridge, [down ? x0 : x1, top(down ? k : k + 1), z], [down ? x1 : x0, -0.2, z], [0.1, 0.05], steel, true)
        }
      }
      // 節の当て板と、その鋲
      for (let k = 0; k <= count; k++) {
        const x = left + k * step
        for (const y of k === 0 || k === count ? [-0.16] : [-0.14, top(k) - 0.04]) {
          addMesh(bridge, new BoxGeometry(0.5, 0.36, 0.014), steel, [x, y, z + s * 0.105])
          if (s > 0) for (let n = 0; n < 12; n++) rivets.push({ at: [x - 0.2 + (n % 4) * 0.133, y - 0.12 + Math.floor(n / 4) * 0.12, z + 0.113], out: s })
        }
      }
      if (s > 0) for (let x = left + 0.1; x < left + span - 0.4; x += 0.2) for (const dy of [-0.08, 0.08]) rivets.push({ at: [x, -0.2 + dy, z + 0.091], out: s })
      // 内側の欄干
      for (const y of [0.5, 0.95]) addMesh(bridge, worldBox(span - 0.2, 0.06, 0.05), steel, [left + (span - 0.32) / 2, y, z - s * 0.13])
    }
  }
  for (let i = 1; i < spans; i++) {
    const x = -total / 2 + i * span
    addPier(bridge, library, x, -0.68, clearance)
    // 桁を受ける、鉄の台
    for (const s of [-1, 1]) addMesh(bridge, worldBox(0.9, 0.1, 0.34), steel, [x, -0.62, s * half])
  }
  const heads = new InstancedMesh(new SphereGeometry(0.018, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), steel, rivets.length)
  rivets.forEach(({ at }, i) => heads.setMatrixAt(i, new Matrix4().makeTranslation(...at)))
  bridge.add(heads)
  return bridge
}

/** 橋のたもとの、親柱と門灯。原点は足元。 */
export function createBridgePost(library: SurfaceLibrary, plate: MeshStandardNodeMaterial): Group {
  const post = new Group()
  const stone = library.material('granite', 0x8d8a82)
  addMesh(post, worldBox(0.52, 0.24, 0.52, 1), stone, [0, 0.12, 0])
  addMesh(post, worldBox(0.4, 1.25, 0.4, 1), stone, [0, 0.86, 0])
  addMesh(post, worldBox(0.5, 0.12, 0.5, 1), stone, [0, 1.54, 0])
  addMesh(post, new CylinderGeometry(0.05, 0.34, 0.16, 4, 1).rotateY(Math.PI / 4), stone, [0, 1.68, 0])
  addMesh(post, worldBox(0.2, 0.72, 0.012, 1), plate, [0, 0.92, 0.206])
  return post
}

/** 上流で建設の進む、新しい橋。T形の橋脚と、張り出した桁・足場・吊り上げる機械。原点は川の水面で、橋脚は X に並ぶ。 */
export function createNewBridge(library: SurfaceLibrary, deck: number): Group {
  const works = new Group()
  const fresh = library.material('concrete', 0xb4b4ae)
  const steel = library.material('paintedMetal', 0x8b9396, 0.4)
  const orange = library.material('paintedMetal', 0xb8602a, 0.15)
  const rebar = library.material('paintedMetal', 0x5c3a28, 0.4)
  for (const [i, x] of [-7.4, 0.6, 8.6].entries()) {
    addMesh(works, worldBox(1.5, deck - 1.2, 1.9), fresh, [x, (deck - 1.2) / 2 - 1, 0])
    const head = new Shape()
    ;[[-0.95, 0], [0.95, 0], [2.4, 0.95], [2.4, 1.3], [-2.4, 1.3], [-2.4, 0.95]].forEach(([z, y], k) => (k ? head.lineTo(z, y) : head.moveTo(z, y)))
    addMesh(works, projectUv(new ExtrudeGeometry(head, { depth: 1.5, bevelEnabled: false }).rotateY(Math.PI / 2), 2), fresh, [x - 0.75, deck - 2.2, 0])
    // 型枠の継ぎ目
    for (let y = 0.6; y < deck - 2.4; y += 1.2) addMesh(works, worldBox(1.52, 0.02, 1.92), library.material('concrete', 0x83837d), [x, y, 0])
    if (i === 2) continue
    addMesh(works, worldBox(8, 0.7, 4.6), fresh, [x + (i ? 1.2 : 0.2), deck - 0.52, 0])
    addMesh(works, worldBox(8, 0.3, 5.4), fresh, [x + (i ? 1.2 : 0.2), deck - 0.06, 0])
  }
  // 伸びた鉄筋
  for (const x of [5.82, 5.95]) for (let z = -2.4; z <= 2.4; z += 0.2) addMesh(works, new CylinderGeometry(0.018, 0.018, 1.1, 5).rotateZ(Math.PI / 2), rebar, [x, deck - (x > 5.9 ? 0.05 : 0.55), z])
  for (const x of [8.1, 8.35, 8.6, 8.85, 9.1]) for (const z of [-2, -1.4, -0.8, 0, 0.8, 1.4, 2]) addMesh(works, new CylinderGeometry(0.02, 0.02, 1, 5), rebar, [x, deck - 0.5, z])
  // 足場と手すり
  for (const z of [-2.75, 2.75]) {
    for (let x = -11; x <= 5.8; x += 1.4) addMesh(works, new CylinderGeometry(0.025, 0.025, 1.2, 6), orange, [x, deck + 0.6, z])
    for (const y of [0.55, 1.1]) addMesh(works, worldBox(16.8, 0.05, 0.03), orange, [-2.6, deck + y, z])
  }
  const frame = (x: number): void => {
    for (const dx of [-1.15, 1.15]) for (const z of [-1.3, 1.3]) addMesh(works, new CylinderGeometry(0.03, 0.03, deck - 1.4, 6), steel, [x + dx, (deck - 1.4) / 2 - 0.4, z])
    for (let y = 1; y < deck - 2; y += 1.5) for (const z of [-1.3, 1.3]) {
      addMesh(works, worldBox(2.3, 0.04, 0.04), steel, [x, y, z])
      addRod(works, [x - 1.15, y, z], [x + 1.15, y + 1.5, z], 0.018, steel, 5)
    }
  }
  frame(8.6)
  // 吊り上げる機械: 組んだ柱と、斜めに伸びた腕・吊り荷
  const boom = (from: Vector3, to: Vector3, size: number): void => {
    const axis = to.clone().sub(from)
    const side = new Vector3(0, 0, 1)
    const up = axis.clone().cross(side).normalize()
    const count = Math.round(axis.length() / (size * 1.5))
    const at = (t: number, a: number, b: number): Vec3 => from.clone().addScaledVector(axis, t).addScaledVector(side, (a * size) / 2).addScaledVector(up, (b * size) / 2).toArray()
    for (const a of [-1, 1]) for (const b of [-1, 1]) addRod(works, at(0, a, b), at(1, a, b), 0.035, orange, 5)
    for (let i = 0; i < count; i++) {
      const [t0, t1] = [i / count, (i + 1) / count]
      const flip = i % 2 ? 1 : -1
      for (const s of [-1, 1]) {
        addRod(works, at(t0, s, flip), at(t1, s, -flip), 0.018, orange, 4)
        addRod(works, at(t0, flip, s), at(t1, -flip, s), 0.018, orange, 4)
      }
    }
  }
  const [foot, tip] = [new Vector3(12.6, 2.2, -3), new Vector3(4.6, 14.6, -3)]
  boom(foot, tip, 0.7)
  addRod(works, tip.toArray(), [4.6, 8.9, -3], 0.02, rebar, 5)
  addMesh(works, worldBox(0.3, 0.45, 0.22), orange, [4.6, 8.8, -3])
  for (const x of [4, 5.2]) addRod(works, [4.6, 8.6, -3], [x, 7.9, -3], 0.012, rebar, 4)
  addMesh(works, worldBox(1.7, 0.22, 0.22), steel, [4.6, 7.8, -3])
  addMesh(works, worldBox(3.4, 1.5, 2.6), orange, [13.4, 2, -3])
  return works
}
