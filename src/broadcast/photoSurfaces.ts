/**
 * 写真から作られた質感（Poly Haven・CC0。配布元は ASSETS.md）。面積の広いアスファルト・コンクリート・塗り壁・木に使う。
 * 掛ける色や照明は、もとの自動生成の質感に合わせて決めてあるので、写真の平均の色と粗さを、そこへ揃えてから使う。
 * 読み込めなければ、自動生成の質感（textures.ts の SURFACES）のまま動く
 */
import { Color, NoColorSpace, SRGBColorSpace, type Texture } from 'three/webgpu'
import { bake } from '../core/profiler.ts'
import { REALISM } from './broadcastConfig.ts'
import { createContext, type Ctx, type Surface, type SurfaceId, toTexture } from './textures.ts'

const FOLDER = 'textures/polyhaven'
const SETS = {
  asphalt: 'asphalt_01',
  concrete: 'concrete_floor_worn_001',
  plaster: 'painted_plaster_wall',
  oak: 'oak_veneer_01',
} as const
type SetName = keyof typeof SETS
/** 色・法線（OpenGL の向き。three と同じ）・隙間の陰と粗さ（ARM） */
const KINDS = ['diff', 'nor_gl', 'arm'] as const

/** 写真の使い方。tone と roughness は、揃える先の平均。contrast は、写真の濃淡の強さ（1で写真のまま） */
interface Look {
  set: SetName
  tone: string
  roughness: number
  contrast: number
  /** 凹凸の強さ（1で写真のまま） */
  relief: number
  /** 目立つ汚れを薄める。壁に濃い汚れが並ぶと、手の跡のような異変に見える */
  cleaned?: boolean
  /** 木目を横向きにする。家具や板は、木目が U に沿う前提で貼ってある */
  turned?: boolean
}

const LOOKS: Partial<Record<SurfaceId, Look>> = {
  asphalt: { set: 'asphalt', tone: '#4d4e4f', roughness: 0.86, contrast: 2.2, relief: 1.8 },
  concrete: { set: 'concrete', tone: '#898883', roughness: 0.88, contrast: 2, relief: 1.5 },
  plaster: { set: 'plaster', tone: '#b0a99a', roughness: 0.93, contrast: 2.2, relief: 2.5, cleaned: true },
  // 屋内の壁は、雨だれや染みが見えると廃墟になる
  interior: { set: 'plaster', tone: '#b5afa2', roughness: 0.93, contrast: 0.35, relief: 1 },
  wood: { set: 'oak', tone: '#724e30', roughness: 0.74, contrast: 0.6, relief: 0.6, turned: true },
}
export const PHOTO_SURFACES = Object.keys(LOOKS) as SurfaceId[]

const photos = new Map<string, ImageBitmap>()
const photoOf = (set: SetName, kind: (typeof KINDS)[number]): ImageBitmap | undefined => photos.get(`${SETS[set]}_${kind}_1k.jpg`)

/** 写真を読んでおく。質感を作り始める前に待つ */
export async function loadPhotos(): Promise<void> {
  const files = Object.values(SETS).flatMap((name) => KINDS.map((kind) => `${name}_${kind}_1k.jpg`))
  await Promise.all(
    files.map(async (file) => {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}${FOLDER}/${file}`)
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        // 法線や粗さの値が変わらないよう、色の変換をさせない
        photos.set(file, await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))
      } catch (error) {
        console.warn(`写真の質感を読めないので、自動生成の質感を使う: ${file}`, error)
      }
    }),
  )
}

/** 質感を作り終えたら、元の写真を手放す */
export function releasePhotos(): void {
  for (const photo of photos.values()) photo.close()
  photos.clear()
}

function draw(photo: ImageBitmap, turned: boolean): Ctx {
  const ctx = createContext(photo.width, photo.height)
  if (turned) {
    ctx.translate(photo.width, 0)
    ctx.rotate(Math.PI / 2)
  }
  ctx.drawImage(photo, 0, 0)
  ctx.resetTransform()
  return ctx
}

/** 0〜255 の値ごとの置き換え先を、色の3成分それぞれに作って当てる */
function remap(ctx: Ctx, change: (value: number, channel: number, mean: number) => number): Ctx {
  const { width, height } = ctx.canvas
  const image = ctx.getImageData(0, 0, width, height)
  const { data } = image
  for (let channel = 0; channel < 3; channel++) {
    let sum = 0
    for (let i = channel; i < data.length; i += 4) sum += data[i]
    const mean = sum / (width * height)
    const table = Uint8ClampedArray.from({ length: 256 }, (_, value) => change(value, channel, mean))
    for (let i = channel; i < data.length; i += 4) data[i] = table[data[i]]
  }
  ctx.putImageData(image, 0, 0)
  return ctx
}

/** 平均の色を tone に揃える。濃淡は、平均との比で残す */
function matchTone(ctx: Ctx, tone: string, contrast: number, cleaned = false): Ctx {
  const { r, g, b } = new Color(tone).getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace)
  return remap(ctx, (value, channel, mean) => {
    const shade = (value / mean) ** contrast
    const dark = Math.max(1 - shade, 0)
    return [r, g, b][channel] * 255 * (cleaned ? shade + dark - dark / (1 + dark * 5) : shade)
  })
}

/** 絵を時計回りに90度回した分、傾きの向きも回す。上（+Y）を向いていた傾きは、右（+X）を向く */
function turnNormals(ctx: Ctx): Ctx {
  const image = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
  const { data } = image
  for (let i = 0; i < data.length; i += 4) {
    const [x, y] = [data[i], data[i + 1]]
    data[i] = y
    data[i + 1] = 255 - x
  }
  ctx.putImageData(image, 0, 0)
  return ctx
}

/** 傾きの強さを変える。長さは、シェーダーが揃え直す */
const raise = (ctx: Ctx, relief: number): Ctx =>
  remap(ctx, (value, channel) => (channel === 2 ? value : 127.5 + (value - 127.5) * relief))

/** id の質感を写真から作る。写真がなければ null。reuse は、同じ写真を別の色で使うときに、法線と粗さの絵を使い回すための置き場 */
export function createPhotoSurface(id: SurfaceId, reuse: Map<string, Texture>): Surface | null {
  const look = LOOKS[id]
  if (!look) return null
  const { set, turned = false, cleaned, roughness, contrast, relief, tone } = look
  const [color, normal, arm] = KINDS.map((kind) => photoOf(set, kind))
  if (!color || !normal || !arm) return null
  const shared = (kind: string, make: () => Ctx): Texture => {
    const key = `${set}/${kind}`
    const found = reuse.get(key) ?? toTexture(make(), NoColorSpace)
    reuse.set(key, found)
    return found
  }
  return bake('写真の質感', () => {
    // R は隙間の陰、G は粗さ。B（金属）は使わない
    const packed = shared('arm', () => remap(draw(arm, turned), (value, channel, mean) => [value, roughness * REALISM.roughness * 255 + value - mean, 0][channel]))
    return {
      map: toTexture(matchTone(draw(color, turned), tone, contrast, cleaned), SRGBColorSpace),
      normalMap: shared(`normal/${relief}`, () => raise(turned ? turnNormals(draw(normal, true)) : draw(normal, false), relief)),
      roughnessMap: packed,
      aoMap: packed,
    }
  })
}

/** 横向きの木目の写真を、平均の色を揃えて返す。自室の床板と家具の絵を描く材料にする。写真がなければ null */
export function oakGrain(tone: string, contrast = 1): HTMLCanvasElement | null {
  const photo = photoOf('oak', 'diff')
  return photo ? matchTone(draw(photo, true), tone, contrast).canvas : null
}
