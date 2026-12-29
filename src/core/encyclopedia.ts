import { ANOMALIES } from '../anomaly/anomalies.ts'
import type { EncodeReply, EncodeRequest } from './photoEncoder.ts'

export const ENCYCLOPEDIA = {
  /** 図鑑の枠の数。異変は、番号と同じ枠に入る（ANM-68 は68番） */
  slots: 100,
  /** 指摘した瞬間の写真。100枚を足しても、保存できる上限（約5MB）に収まる大きさにする */
  photo: { width: 480, height: 270, quality: 0.7 },
} as const

/** 保存する場所と形式。形式を変えるときは version を上げ、古い記録を読めるようにする */
const STORAGE = { key: 'news-horror:encyclopedia', version: 1 } as const
const photoKey = (id: string): string => `${STORAGE.key}:${id}`

interface SaveData {
  version: number
  /** 見つけた順の、異変の ID */
  found: string[]
}

/** 指摘に成功した異変の記録。日が替わっても、ゲームを閉じても残る。 */
export interface Encyclopedia {
  has(id: string): boolean
  /** 見つけた異変の数 */
  count(): number
  photoOf(id: string): string | null
  /** 直前の指摘で初めて見つけた異変。前にも見つけた異変なら null */
  latest(): string | null
  /** 見つけてから、まだ図鑑を開いていない異変か */
  isUnread(id: string): boolean
  markAllRead(): void
  record(id: string): void
  attachPhoto(id: string, picture: Promise<ImageBitmap>): Promise<void>
  /** 写真の変換を一度だけ動かし、結果は捨てる。 */
  warmUp(picture: Promise<ImageBitmap>): Promise<void>
  /** DEV 専用: 作成済みの異変を、写真なしですべて記録する。 */
  debugFill(): void
  /** DEV 専用: 記録と写真をすべて消す。 */
  debugClear(): void
}

function isSaveData(value: unknown): value is SaveData {
  if (typeof value !== 'object' || value === null || !('version' in value) || !('found' in value)) return false
  const { version, found } = value
  return version === STORAGE.version && Array.isArray(found) && found.every((id) => typeof id === 'string')
}

/** 保存できない環境（容量不足・保存の禁止）でも、遊んでいる間の記録は残す。 */
function save(key: string, text: string): void {
  try {
    localStorage.setItem(key, text)
  } catch (error) {
    console.warn('図鑑を保存できませんでした', error)
  }
}

function load(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch (error) {
    console.warn('図鑑を読み込めませんでした', error)
    return null
  }
}

function loadFound(): string[] {
  const text = load(STORAGE.key)
  if (text === null) return []
  try {
    const data: unknown = JSON.parse(text)
    if (isSaveData(data)) return data.found
    console.warn('図鑑の記録の形式が違います', data)
  } catch (error) {
    console.warn('図鑑の記録が壊れています', error)
  }
  // 次の記録で上書きされる前に、読めなかった元の記録を残しておく
  save(`${STORAGE.key}.unreadable`, text)
  return []
}

function encode(picture: ImageBitmap): Promise<string> {
  const worker = new Worker(new URL('./photoEncoder.ts', import.meta.url), { type: 'module' })
  return new Promise<string>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<EncodeReply>) => ('photo' in data ? resolve(data.photo) : reject(new Error(data.error)))
    worker.onerror = ({ message }) => reject(new Error(message))
    worker.postMessage({ picture, quality: ENCYCLOPEDIA.photo.quality } satisfies EncodeRequest, [picture])
  }).finally(() => worker.terminate())
}

export function createEncyclopedia(): Encyclopedia {
  const found = new Set(loadFound())
  const photos = new Map<string, string>()
  for (const id of found) {
    const photo = load(photoKey(id))
    if (photo) photos.set(id, photo)
  }
  const unread = new Set<string>()
  let latest: string | null = null
  const store = (): void => save(STORAGE.key, JSON.stringify({ version: STORAGE.version, found: [...found] } satisfies SaveData))

  return {
    has: (id) => found.has(id),
    // 今の版にない異変の記録も、消さずに持っておく。数には入れない
    count: () => ANOMALIES.filter(({ id }) => found.has(id)).length,
    photoOf: (id) => photos.get(id) ?? null,
    latest: () => latest,
    isUnread: (id) => unread.has(id),
    markAllRead: () => unread.clear(),
    record(id) {
      latest = found.has(id) ? null : id
      if (latest === null) return
      found.add(id)
      unread.add(id)
      store()
    },
    async attachPhoto(id, picture) {
      const photo = await encode(await picture)
      photos.set(id, photo)
      save(photoKey(id), photo)
    },
    async warmUp(picture) {
      try {
        await encode(await picture)
      } catch (error) {
        // 写真が撮れなくても、放送は始められる
        console.warn('図鑑の写真を試し撮りできませんでした', error)
      }
    },
    debugFill() {
      for (const { id } of ANOMALIES) found.add(id)
      store()
    },
    debugClear() {
      for (const id of found) localStorage.removeItem(photoKey(id))
      localStorage.removeItem(STORAGE.key)
      found.clear()
      photos.clear()
      unread.clear()
      latest = null
    },
  }
}
