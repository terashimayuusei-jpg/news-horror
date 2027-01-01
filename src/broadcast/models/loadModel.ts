import { Material, Mesh, Texture } from 'three/webgpu'
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { QUALITY } from '../broadcastConfig.ts'

/** 読み終えた量（バイト）。読み込み中の表示に使う */
const received = new Map<string, number>()
export const receivedBytes = (): number => [...received.values()].reduce((sum, bytes) => sum + bytes, 0)

/** 大きすぎる絵を、GPU へ送る前に縮める */
async function shrinkTextures(gltf: GLTF, limit: number): Promise<void> {
  const textures = new Set<Texture>()
  gltf.scene.traverse((node) => {
    if (!(node instanceof Mesh)) return
    for (const material of [node.material].flat()) {
      if (!(material instanceof Material)) continue
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value)
    }
  })
  // 同じ絵を、複数のテクスチャで使い回していることがある
  const shrunk = new Map<ImageBitmap, Promise<ImageBitmap>>()
  await Promise.all(
    [...textures].map(async (texture) => {
      const image: unknown = texture.image
      if (!(image instanceof ImageBitmap)) return
      const ratio = limit / Math.max(image.width, image.height)
      if (ratio >= 1) return
      let smaller = shrunk.get(image)
      if (!smaller) {
        smaller = createImageBitmap(image, {
          resizeWidth: Math.round(image.width * ratio),
          resizeHeight: Math.round(image.height * ratio),
          resizeQuality: 'high',
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none',
        })
        shrunk.set(image, smaller)
      }
      texture.image = await smaller
      texture.needsUpdate = true
    }),
  )
  for (const image of shrunk.keys()) image.close()
}

/** public/ の .glb を読み込む。絵は QUALITY.modelTextureSize の scale 倍までに縮める。 */
export async function loadModel(url: string, scale = 1): Promise<GLTF> {
  const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}${url}`, ({ loaded }) => received.set(url, loaded))
  await shrinkTextures(gltf, QUALITY.modelTextureSize * scale)
  return gltf
}
