import sharp from 'sharp';
import type { VisualSignature } from './types.js';

/**
 * Computes the exact same visual fingerprint as the browser canvas implementation:
 * - 64-bit horizontal gradient difference hash (dHash, 16 hex chars) from a 9x8 frame
 * - 8x8 normalized RGB spatial grid (192 floats in 0..1)
 */
export async function computeVisualSignatureFromBuffer(
  imageBuffer: Buffer
): Promise<VisualSignature> {
  const [hashRaw, gridRaw] = await Promise.all([
    sharp(imageBuffer)
      .rotate()
      .resize(9, 8, { fit: 'fill' })
      .removeAlpha()
      .toColorspace('srgb')
      .raw()
      .toBuffer(),
    sharp(imageBuffer)
      .rotate()
      .resize(8, 8, { fit: 'fill' })
      .removeAlpha()
      .toColorspace('srgb')
      .raw()
      .toBuffer(),
  ]);

  const bits: number[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const i1 = (y * 9 + x) * 3;
      const i2 = (y * 9 + x + 1) * 3;
      const lum1 = 0.299 * hashRaw[i1] + 0.587 * hashRaw[i1 + 1] + 0.114 * hashRaw[i1 + 2];
      const lum2 = 0.299 * hashRaw[i2] + 0.587 * hashRaw[i2 + 1] + 0.114 * hashRaw[i2 + 2];
      bits.push(lum1 > lum2 ? 1 : 0);
    }
  }

  let dHash = '';
  for (let i = 0; i < 64; i += 4) {
    const nibble = (bits[i] << 3) | (bits[i + 1] << 2) | (bits[i + 2] << 1) | bits[i + 3];
    dHash += nibble.toString(16);
  }

  const colorVec: number[] = [];
  for (let i = 0; i < gridRaw.length; i += 3) {
    colorVec.push(
      Math.round((gridRaw[i] / 255) * 1000) / 1000,
      Math.round((gridRaw[i + 1] / 255) * 1000) / 1000,
      Math.round((gridRaw[i + 2] / 255) * 1000) / 1000
    );
  }

  return { dHash, colorVec };
}
