import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  SphereGeometry,
  Vector3,
} from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { addMesh, type SurfaceLibrary, worldBox } from '../kit.ts'
import { createFacade, createRandom, type Facade } from '../textures.ts'

export interface City {
  object: Group
  update(time: number): void
}

export interface CityOptions {
  seed: number
  /** 街区の広がり（m） */
  depth: number
  /** 建物の高さの倍率。1 で住宅混じりの市街地 */
  scale: number
  /** 奥の看板を隠さないよう、屋上に物を足さない場所（X, Z） */
  bare?: readonly [number, number]
}

const BLOCK = 21
const ROAD_EVERY = 3

/** 夜の市街地。-Z 方向へ広がり、手前ほど低い。窓明かり・街灯・車列・航空障害灯つき。 */
export function createCity(library: SurfaceLibrary, options: CityOptions): City {
  const { seed, depth, scale, bare } = options
  const random = createRandom(seed)
  // 屋上の設備だけの乱数。建物の並びは random で決まるので、ここを変えても動かない
  const detail = createRandom(seed + 300)
  const object = new Group()

  const facades: { facade: Facade; tile: number }[] = [
    { facade: createFacade(seed + 1, '#8a8378', 0.45, false), tile: 25 },
    { facade: createFacade(seed + 2, '#6c7076', 0.52, false), tile: 23 },
    { facade: createFacade(seed + 3, '#50565e', 0.7, true), tile: 28 },
    { facade: createFacade(seed + 4, '#77706a', 0.36, false), tile: 26 },
  ]
  const walls: BufferGeometry[][] = facades.map(() => [])
  const roofs: BufferGeometry[] = []
  const beacons: Vector3[] = []
  const lamps: Vector3[] = []

  const columns = 19
  const rows = Math.floor(depth / BLOCK)
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const x = (col - (columns - 1) / 2) * BLOCK
      const z = -row * BLOCK - 14
      if (col % ROAD_EVERY === 0) {
        lamps.push(new Vector3(x - 6, 7, z), new Vector3(x + 6, 7, z - BLOCK / 2))
        continue
      }
      const distance = row / rows
      const tall = random() ** 2.4
      const height = Math.max(6, (9 + tall * 78 * (0.25 + distance)) * scale * (0.75 + random() * 0.5))
      const w = BLOCK * (0.58 + random() * 0.3)
      const d = BLOCK * (0.58 + random() * 0.3)
      const kind = height > 45 ? 1 + Math.floor(random() * 2) : Math.floor(random() * 4)
      const geometry = worldBox(w, height, d, facades[kind].tile)
      const uv = geometry.getAttribute('uv')
      const shiftU = Math.floor(random() * 8) / 8
      const shiftV = Math.floor(random() * 8) / 8
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + shiftU, uv.getY(i) + shiftV)
      const px = x + (random() - 0.5) * 3
      const pz = z + (random() - 0.5) * 3
      geometry.translate(px, height / 2, pz)
      walls[kind].push(geometry)
      // 屋上: 防水面・塔屋・給水塔・室外機
      roofs.push(worldBox(w + 0.5, 0.9, d + 0.5, 4).translate(px, height + 0.3, pz))
      roofs.push(worldBox(w * 0.34, 3.2, d * 0.3, 4).translate(px + w * 0.15, height + 2, pz - d * 0.1))
      for (let i = 0; i < 4; i++) {
        roofs.push(worldBox(1.4, 1.2, 1.1, 4).translate(px - w * 0.35 + i * 2, height + 1.2, pz + d * 0.25))
      }
      if (height > 52) beacons.push(new Vector3(px - w / 2, height + 2, pz + d / 2), new Vector3(px + w / 2, height + 2, pz + d / 2))
      if (bare && Math.hypot(px - bare[0], pz - bare[1]) < BLOCK / 2) continue
      // 塔屋の笠・立ち上がりの壁・給水塔・アンテナ・配管
      roofs.push(worldBox(w * 0.38, 0.3, d * 0.34, 4).translate(px + w * 0.15, height + 3.7, pz - d * 0.1))
      for (const s of [-1, 1]) {
        roofs.push(worldBox(0.4, 1, d + 0.5, 4).translate(px + (s * (w + 0.1)) / 2, height + 1.2, pz))
        roofs.push(worldBox(w + 0.5, 1, 0.4, 4).translate(px, height + 1.2, pz + (s * (d + 0.1)) / 2))
      }
      if (detail() < 0.6) {
        const [tx, tz] = [px - w * (0.1 + detail() * 0.2), pz - d * (0.1 + detail() * 0.2)]
        roofs.push(new CylinderGeometry(1.1, 1.1, 2.2, 12).translate(tx, height + 3.2, tz))
        for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) roofs.push(worldBox(0.15, 1.5, 0.15, 4).translate(tx + dx, height + 1.4, tz + dz))
      }
      if (detail() < 0.5) roofs.push(worldBox(0.14, 5 + detail() * 4, 0.14, 4).translate(px + w * (0.05 + detail() * 0.2), height + 6, pz - d * 0.1))
      roofs.push(worldBox(w * 0.6, 0.35, 0.35, 4).translate(px - w * 0.1, height + 1, pz + d * 0.1))
    }
  }
  walls.forEach((list, i) => {
    if (list.length === 0) return
    const { facade } = facades[i]
    const material = new MeshStandardNodeMaterial({ ...facade, emissive: 0xffffff, emissiveIntensity: 2.4 })
    addMesh(object, mergeGeometries(list), material)
    for (const geometry of list) geometry.dispose()
  })
  addMesh(object, mergeGeometries(roofs), library.material('concrete', 0x6d7078))
  for (const geometry of roofs) geometry.dispose()
  addMesh(object, worldBox(columns * BLOCK * 1.6, 1, depth * 1.5, 12), library.material('asphalt', 0x8b8d92), [0, -0.5, -depth / 2])

  const points = (list: readonly Vector3[], radius: number, tint: number, intensity: number): { mesh: InstancedMesh; material: MeshBasicNodeMaterial } => {
    const material = new MeshBasicNodeMaterial({ color: new Color(tint).multiplyScalar(intensity) })
    const mesh = new InstancedMesh(new SphereGeometry(radius, 10, 8), material, Math.max(list.length, 1))
    const matrix = new Matrix4()
    list.forEach((p, i) => mesh.setMatrixAt(i, matrix.makeTranslation(p)))
    mesh.count = list.length
    mesh.frustumCulled = false
    object.add(mesh)
    return { mesh, material }
  }
  points(lamps, 0.42, 0xffc58a, 16)
  const beacon = points(beacons, 0.55, 0xff2214, 14)

  // 幹線道路の車列。奥へ行く車は赤い尾灯、手前へ来る車は白い前照灯
  const cars = Array.from({ length: 130 }, () => {
    const lane = Math.floor(random() * 7) * ROAD_EVERY
    return {
      x: (lane - (columns - 1) / 2) * BLOCK,
      incoming: random() < 0.5,
      offset: random() * depth,
      speed: 8 + random() * 7,
    }
  })
  const carGeometry = new BoxGeometry(0.55, 0.45, 0.6)
  const heads = new InstancedMesh(carGeometry, new MeshBasicNodeMaterial({ color: new Color(0xfff2dc).multiplyScalar(15) }), cars.length * 2)
  const tails = new InstancedMesh(carGeometry, new MeshBasicNodeMaterial({ color: new Color(0xff1a10).multiplyScalar(8) }), cars.length * 2)
  heads.frustumCulled = false
  tails.frustumCulled = false
  object.add(heads, tails)
  const matrix = new Matrix4()

  return {
    object,
    update(time) {
      beacon.material.color.set(0xff2214).multiplyScalar(Math.sin(time * 2.1) > -0.2 ? 14 : 0.6)
      let head = 0
      let tail = 0
      for (const car of cars) {
        const travel = (car.offset + time * car.speed) % depth
        const z = car.incoming ? travel - depth : -travel
        const x = car.x + (car.incoming ? 2.6 : -2.6)
        for (const dx of [-0.75, 0.75]) {
          matrix.makeTranslation(x + dx, 0.8, z)
          if (car.incoming) heads.setMatrixAt(head++, matrix)
          else tails.setMatrixAt(tail++, matrix)
        }
      }
      heads.count = head
      tails.count = tail
      heads.instanceMatrix.needsUpdate = true
      tails.instanceMatrix.needsUpdate = true
    },
  }
}
