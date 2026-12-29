/// <reference lib="webworker" />

/** 図鑑の写真を、放送を止めないよう別のスレッドで WebP に変換する。new Worker で動かす。 */
export interface EncodeRequest {
  picture: ImageBitmap
  quality: number
}

/** photo は data: の URL */
export type EncodeReply = { photo: string } | { error: string }

async function encode({ picture, quality }: EncodeRequest): Promise<string> {
  const canvas = new OffscreenCanvas(picture.width, picture.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D Canvas を作れませんでした')
  context.drawImage(picture, 0, 0)
  picture.close()
  return new FileReaderSync().readAsDataURL(await canvas.convertToBlob({ type: 'image/webp', quality }))
}

const reply = (message: EncodeReply): void => self.postMessage(message)

self.onmessage = ({ data }: MessageEvent<EncodeRequest>) => {
  encode(data).then(
    (photo) => reply({ photo }),
    (error: unknown) => reply({ error: String(error) }),
  )
}
