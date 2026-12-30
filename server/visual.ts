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

export interface MultiVisualSignature extends VisualSignature {
  /** 64-bit vertical gradient difference hash (8x9), resilient to horizontal shifts/crops */
  vHash: string;
  /** 64-bit horizontal dHash of the top 60% ("remate"), resilient to crowds covering the base */
  topHash: string;
}

function hashHorizontal9x8(raw: Buffer): string {
  const bits: number[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const i1 = (y * 9 + x) * 3;
      const i2 = (y * 9 + x + 1) * 3;
      const lum1 = 0.299 * raw[i1] + 0.587 * raw[i1 + 1] + 0.114 * raw[i1 + 2];
      const lum2 = 0.299 * raw[i2] + 0.587 * raw[i2 + 1] + 0.114 * raw[i2 + 2];
      bits.push(lum1 > lum2 ? 1 : 0);
    }
  }
  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += ((bits[i] << 3) | (bits[i + 1] << 2) | (bits[i + 2] << 1) | bits[i + 3]).toString(16);
  }
  return hex;
}

function hashVertical8x9(raw: Buffer): string {
  const bits: number[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const i1 = (y * 8 + x) * 3;
      const i2 = ((y + 1) * 8 + x) * 3;
      const lum1 = 0.299 * raw[i1] + 0.587 * raw[i1 + 1] + 0.114 * raw[i1 + 2];
      const lum2 = 0.299 * raw[i2] + 0.587 * raw[i2 + 1] + 0.114 * raw[i2 + 2];
      bits.push(lum1 > lum2 ? 1 : 0);
    }
  }
  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += ((bits[i] << 3) | (bits[i + 1] << 2) | (bits[i + 2] << 1) | bits[i + 3]).toString(16);
  }
  return hex;
}

/**
 * Computes full multi-hash perceptual signatures (horizontal dHash, vertical vHash,
 * top-60% remate topHash, and 8x8 RGB spatial grid) — 100% local CPU, 0 AI tokens.
 */
export async function computeMultiVisualSignaturesFromBuffer(
  imageBuffer: Buffer
): Promise<MultiVisualSignature> {
  const base = await sharp(imageBuffer).rotate().removeAlpha().toColorspace('srgb').toBuffer();
  const meta = await sharp(base).metadata();
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  const topH = Math.max(16, Math.round(h * 0.6));

  const [hRaw, vRaw, gridRaw, topRaw] = await Promise.all([
    sharp(base).resize(9, 8, { fit: 'fill' }).raw().toBuffer(),
    sharp(base).resize(8, 9, { fit: 'fill' }).raw().toBuffer(),
    sharp(base).resize(8, 8, { fit: 'fill' }).raw().toBuffer(),
    w >= 16 && h >= 24
      ? sharp(base).extract({ left: 0, top: 0, width: w, height: topH }).resize(9, 8, { fit: 'fill' }).raw().toBuffer()
      : sharp(base).resize(9, 8, { fit: 'fill' }).raw().toBuffer(),
  ]);

  const colorVec: number[] = [];
  for (let i = 0; i < gridRaw.length; i += 3) {
    colorVec.push(
      Math.round((gridRaw[i] / 255) * 1000) / 1000,
      Math.round((gridRaw[i + 1] / 255) * 1000) / 1000,
      Math.round((gridRaw[i + 2] / 255) * 1000) / 1000
    );
  }

  return {
    dHash: hashHorizontal9x8(hRaw),
    vHash: hashVertical8x9(vRaw),
    topHash: hashHorizontal9x8(topRaw),
    colorVec,
  };
}
