import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Vector3 } from 'three/webgpu'
import { keepGloss } from '../finish.ts'
import { attribute, color, mix, normalView, smoothstep, uniform, vec3 } from 'three/tsl'
import { markDynamic } from '../kit.ts'

export interface LongHair {
  mesh: Mesh
  /** 根元から毛先まで、どこまで伸びたか（0〜1） */
  setGrowth(level: number): void
}

interface HairOptions {
  /** false なら、灯を計算しない。目の前を覆うとき、重くなるため */
  lit?: boolean
  /** false なら、初めから伸びきっている。描く前に奥を省けるので、軽い */
  grows?: boolean
}

/** 濡れた長い髪。strands は根元から毛先への道筋、radius は束の太さ、steps は1本の分割数。伸びていく様子は、毛先から先を描かないことで見せる。 */
export function createLongHair(strands: readonly (readonly Vector3[])[], radius: number, steps: number, { lit = true, grows = true }: HairOptions = {}): LongHair {
  const sides = 3
  const position: number[] = []
  const normal: number[] = []
  const along: number[] = []
  const strand: number[] = []
  const index: number[] = []
  const [side, front, out] = [new Vector3(), new Vector3(), new Vector3()]
  strands.forEach((points, n) => {
    const curve = new CatmullRomCurve3([...points])
    const base = position.length / 3
    // 束ごとに、伸びる速さが少しずつ違う
    const pace = 1 + ((n * 0.618) % 1) * 0.35
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const at = curve.getPoint(t)
      const heading = curve.getTangent(t)
      side.set(1, 0, 0).addScaledVector(heading, -heading.x)
      if (side.lengthSq() < 0.05) side.set(0, 0, 1).addScaledVector(heading, -heading.z)
      side.normalize()
      front.crossVectors(side, heading).normalize()
      const r = radius * (0.7 + ((n * 0.37) % 1) * 0.6) * (1 - 0.75 * t ** 3)
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2
        out.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(front, Math.sin(a))
        position.push(at.x + out.x * r, at.y + out.y * r, at.z + out.z * r)
        normal.push(out.x, out.y, out.z)
        along.push(t * pace)
        strand.push((n * 0.7549) % 1)
        if (i === steps) continue
        const [here, next] = [base + i * sides + k, base + i * sides + ((k + 1) % sides)]
        index.push(here, here + sides, next, next, here + sides, next + sides)
      }
    }
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  geometry.setAttribute('along', new Float32BufferAttribute(along, 1))
  geometry.setAttribute('strand', new Float32BufferAttribute(strand, 1))
  geometry.setIndex(index)
  const grown = uniform(0)
  const material = lit ? keepGloss(new MeshStandardNodeMaterial({ color: 0x0d0b0a, roughness: 0.3 })) : new MeshBasicNodeMaterial({ fog: false })
  if (!lit) {
    // 濡れた束に、部屋のわずかな光が横縞の艶になって並ぶ。縞の高さは、束ごとにずれる
    const along = attribute<'float'>('along', 'float')
    const bands = smoothstep(0.25, 1, along.mul(17).add(attribute<'float'>('strand', 'float').mul(2.8)).sin()).mul(along.mul(61).sin().mul(0.3).add(0.7))
    const facing = smoothstep(-0.2, 0.9, normalView.dot(vec3(-0.45, 0.35, 0.82)))
    material.colorNode = mix(color(0x08080a), color(0x3c475c), bands.mul(facing))
  }
  if (grows) material.maskNode = attribute<'float'>('along', 'float').lessThan(grown)
  const mesh = markDynamic(new Mesh(geometry, material))
  mesh.castShadow = false
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  return {
    mesh,
    setGrowth(level) {
      grown.value = level * 1.36
    },
  }
}
