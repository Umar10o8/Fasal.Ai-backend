import sharp from 'sharp'
import { env } from '../config/env.js'

const SIZE = 128

/**
 * Two simple measurements on a 128 px copy of the picture. This is not a model:
 * it catches documents, screenshots and blank frames, not other plants.
 *   plantFraction: share of pixels in leaf colours (green through yellow to brown,
 *     with some saturation and brightness).
 *   texture: standard deviation of the grey picture, 0 for one flat colour.
 * `pixels` is raw RGB, 3 bytes a pixel. Exported for tests.
 */
export function measureLeaf(pixels) {
  const count = Math.floor(pixels.length / 3)
  if (count === 0) return { plantFraction: 0, texture: 0 }
  let plant = 0
  let sum = 0
  let sumSquares = 0
  for (let i = 0; i < count * 3; i += 3) {
    const r = pixels[i]
    const g = pixels[i + 1]
    const b = pixels[i + 2]
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const delta = max - min
    let hue = 0
    if (delta > 0) {
      if (max === r) hue = 60 * (((g - b) / delta) % 6)
      else if (max === g) hue = 60 * ((b - r) / delta + 2)
      else hue = 60 * ((r - g) / delta + 4)
      if (hue < 0) hue += 360
    }
    const saturation = max === 0 ? 0 : delta / max
    const value = max / 255
    if (hue >= 15 && hue <= 170 && saturation >= 0.18 && value >= 0.15) plant += 1
    const grey = 0.299 * r + 0.587 * g + 0.114 * b
    sum += grey
    sumSquares += grey * grey
  }
  const mean = sum / count
  return {
    plantFraction: plant / count,
    texture: Math.sqrt(Math.max(0, sumSquares / count - mean * mean)),
  }
}

/** True unless the measurements say the picture is probably not a leaf. Exported for tests. */
export function looksLikeLeaf({ plantFraction, texture }, limits = env.leafCheck) {
  return plantFraction >= limits.minPlantFraction && texture >= limits.minTexture
}

/**
 * Whether the uploaded photo is likely a leaf. Resolves to true when the picture
 * cannot be measured: a failed check must never add a false warning.
 */
export async function likelyLeaf(buffer) {
  try {
    const pixels = await sharp(buffer).rotate().resize(SIZE, SIZE, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer()
    return looksLikeLeaf(measureLeaf(pixels))
  } catch (err) {
    console.warn('[leaf-check] could not measure the photo:', err.message)
    return true
  }
}
