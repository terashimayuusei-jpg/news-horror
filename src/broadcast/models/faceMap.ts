import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGFormat, type Texture } from 'three/webgpu'
import { bake } from '../../core/profiler.ts'
import { createFaceRelief } from './characters.ts'

let baked: Texture | null | undefined

function createFaceMap(): Texture | null {
  const relief = createFaceRelief()
  if (!relief) return null
  const { width, height, closed, open } = relief
  const data = new Uint16Array(width * height * 2)
  for (let i = 0; i < width * height; i++) data.set([DataUtils.toHalfFloat(closed[i]), DataUtils.toHalfFloat(open[i])], i * 2)
  const map = new DataTexture(data, width, height, RGFormat, HalfFloatType)
  map.minFilter = LinearFilter
  map.magFilter = LinearFilter
  map.needsUpdate = true
  return map
}

/**
 * 顔の起伏を、口を閉じた姿（R）と開いた姿（G）で持つ表。絵の縦横は 0.7 : 1。
 * 1つだけ作り、壁の幻覚・インターホンの画面・布に浮く人の形で共有する。外部モデルが読めなければ null。
 */
export function getFaceMap(): Texture | null {
  baked ??= bake('顔の起伏', createFaceMap)
  return baked
}
