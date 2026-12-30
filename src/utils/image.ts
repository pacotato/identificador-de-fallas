import exifr from 'exifr';
import type { ExifHints, PreparedImage, VisualSignature } from '../types';

const MAX_DIMENSION = 1600;
const LENS_DIMENSION = 900;
const THUMB_DIMENSION = 280;

async function extractExifHints(file: File): Promise<ExifHints | null> {
  try {
    const data = await exifr.parse(file, {
      pick: ['DateTimeOriginal', 'CreateDate', 'ModifyDate', 'Make', 'Model'],
      gps: true,
    });
    if (!data || typeof data !== 'object') return null;

    const hints: ExifHints = {};
    const rawDate = data.DateTimeOriginal ?? data.CreateDate ?? data.ModifyDate;
    if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
      hints.dateTaken = rawDate.toISOString().slice(0, 10);
      hints.year = rawDate.getFullYear();
    } else if (typeof rawDate === 'string') {
      const match = rawDate.match(/(\d{4})[:-](\d{2})[:-](\d{2})/);
      if (match) {
        hints.dateTaken = `${match[1]}-${match[2]}-${match[3]}`;
        hints.year = Number(match[1]);
      }
    }

    if (
      typeof data.latitude === 'number' &&
      typeof data.longitude === 'number' &&
      Number.isFinite(data.latitude) &&
      Number.isFinite(data.longitude)
    ) {
      hints.latitude = data.latitude;
      hints.longitude = data.longitude;
    }

    const cameraParts = [data.Make, data.Model]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim());
    if (cameraParts.length > 0) {
      hints.camera = Array.from(new Set(cameraParts)).join(' ');
    }

    if (!hints.dateTaken && hints.latitude === undefined && !hints.camera) {
      return null;
    }

    return hints;
  } catch {
    return null;
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo decodificar la imagen seleccionada.'));
    img.src = src;
  });
}

function renderScaledDataUrl(
  img: HTMLImageElement,
  maxDimension: number,
  quality: number
): { dataUrl: string; width: number; height: number } {
  const ratio = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * ratio));
  const height = Math.max(1, Math.round(img.naturalHeight * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tu navegador no permite procesar la imagen en canvas.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return { dataUrl, width, height };
}

/**
 * Computes a lightweight 100% local visual fingerprint in <5ms:
 * - 64-bit horizontal gradient difference hash (dHash, 16 hex chars)
 * - 8x8 normalized RGB spatial grid (192 floats)
 */
function computeVisualSignature(img: HTMLImageElement): VisualSignature {
  // 1) 9x8 grayscale for 64-bit dHash
  const hashCanvas = document.createElement('canvas');
  hashCanvas.width = 9;
  hashCanvas.height = 8;
  const hCtx = hashCanvas.getContext('2d');
  if (!hCtx) {
    throw new Error('No se pudo calcular la firma visual.');
  }
  // Fill white background so transparent PNGs match server-side sharp flattening
  hCtx.fillStyle = '#ffffff';
  hCtx.fillRect(0, 0, 9, 8);
  hCtx.drawImage(img, 0, 0, 9, 8);
  const hPixels = hCtx.getImageData(0, 0, 9, 8).data;

  const bits: number[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const i1 = (y * 9 + x) * 4;
      const i2 = (y * 9 + x + 1) * 4;
      const lum1 = 0.299 * hPixels[i1] + 0.587 * hPixels[i1 + 1] + 0.114 * hPixels[i1 + 2];
      const lum2 = 0.299 * hPixels[i2] + 0.587 * hPixels[i2 + 1] + 0.114 * hPixels[i2 + 2];
      bits.push(lum1 > lum2 ? 1 : 0);
    }
  }

  let dHash = '';
  for (let i = 0; i < 64; i += 4) {
    const nibble = (bits[i] << 3) | (bits[i + 1] << 2) | (bits[i + 2] << 1) | bits[i + 3];
    dHash += nibble.toString(16);
  }

  // 2) 8x8 RGB spatial descriptor (192 values)
  const gridCanvas = document.createElement('canvas');
  gridCanvas.width = 8;
  gridCanvas.height = 8;
  const gCtx = gridCanvas.getContext('2d');
  if (!gCtx) {
    throw new Error('No se pudo calcular el descriptor de color.');
  }
  gCtx.fillStyle = '#ffffff';
  gCtx.fillRect(0, 0, 8, 8);
  gCtx.drawImage(img, 0, 0, 8, 8);
  const gPixels = gCtx.getImageData(0, 0, 8, 8).data;

  const colorVec: number[] = [];
  for (let i = 0; i < gPixels.length; i += 4) {
    colorVec.push(
      Math.round((gPixels[i] / 255) * 1000) / 1000,
      Math.round((gPixels[i + 1] / 255) * 1000) / 1000,
      Math.round((gPixels[i + 2] / 255) * 1000) / 1000
    );
  }

  return { dHash, colorVec };
}

export async function prepareImageFile(file: File): Promise<PreparedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Por favor, sube un archivo de imagen válido (JPG, PNG o WEBP).');
  }

  const exif = await extractExifHints(file);
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await loadImageElement(objectUrl);
    const main = renderScaledDataUrl(img, MAX_DIMENSION, 0.88);
    // Compact <= 450 KB copy specifically sized for SerpApi's 500 KB Image API limit
    let lens = renderScaledDataUrl(img, LENS_DIMENSION, 0.78);
    let lensBase64 = lens.dataUrl.replace(/^data:image\/jpeg;base64,/, '');
    if (lensBase64.length * 0.75 > 450 * 1024) {
      lens = renderScaledDataUrl(img, 680, 0.68);
      lensBase64 = lens.dataUrl.replace(/^data:image\/jpeg;base64,/, '');
    }

    const thumb = renderScaledDataUrl(img, THUMB_DIMENSION, 0.72);
    const visualSignature = computeVisualSignature(img);
    const base64 = main.dataUrl.replace(/^data:image\/jpeg;base64,/, '');

    return {
      fileName: file.name || 'falla.jpg',
      mimeType: 'image/jpeg',
      base64,
      lensBase64,
      previewUrl: main.dataUrl,
      thumbDataUrl: thumb.dataUrl,
      width: main.width,
      height: main.height,
      exif,
      visualSignature,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function buildPreparedFromCanvas(
  canvas: HTMLCanvasElement,
  prev: PreparedImage
): PreparedImage {
  const mainRatio = Math.min(1, MAX_DIMENSION / Math.max(canvas.width, canvas.height));
  const w = Math.max(1, Math.round(canvas.width * mainRatio));
  const h = Math.max(1, Math.round(canvas.height * mainRatio));

  const mainCanvas = document.createElement('canvas');
  mainCanvas.width = w;
  mainCanvas.height = h;
  const mCtx = mainCanvas.getContext('2d');
  if (!mCtx) throw new Error('Canvas no disponible.');
  mCtx.fillStyle = '#ffffff';
  mCtx.fillRect(0, 0, w, h);
  mCtx.drawImage(canvas, 0, 0, w, h);
  const mainUrl = mainCanvas.toDataURL('image/jpeg', 0.88);

  const scaleToDataUrl = (maxDim: number, q: number): string => {
    const r = Math.min(1, maxDim / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * r));
    const ch = Math.max(1, Math.round(h * r));
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext('2d');
    if (!ctx) return mainUrl;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(mainCanvas, 0, 0, cw, ch);
    return c.toDataURL('image/jpeg', q);
  };

  let lensUrl = scaleToDataUrl(LENS_DIMENSION, 0.78);
  let lensBase64 = lensUrl.replace(/^data:image\/jpeg;base64,/, '');
  if (lensBase64.length * 0.75 > 450 * 1024) {
    lensUrl = scaleToDataUrl(680, 0.68);
    lensBase64 = lensUrl.replace(/^data:image\/jpeg;base64,/, '');
  }
  const thumbUrl = scaleToDataUrl(THUMB_DIMENSION, 0.72);

  // Recompute dHash & colorVec from transformed canvas (white background)
  const hC = document.createElement('canvas');
  hC.width = 9;
  hC.height = 8;
  const hCtx = hC.getContext('2d');
  const bits: number[] = [];
  if (hCtx) {
    hCtx.fillStyle = '#ffffff';
    hCtx.fillRect(0, 0, 9, 8);
    hCtx.drawImage(mainCanvas, 0, 0, 9, 8);
    const hp = hCtx.getImageData(0, 0, 9, 8).data;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const i1 = (y * 9 + x) * 4;
        const i2 = (y * 9 + x + 1) * 4;
        const lum1 = 0.299 * hp[i1] + 0.587 * hp[i1 + 1] + 0.114 * hp[i1 + 2];
        const lum2 = 0.299 * hp[i2] + 0.587 * hp[i2 + 1] + 0.114 * hp[i2 + 2];
        bits.push(lum1 > lum2 ? 1 : 0);
      }
    }
  }
  let dHash = '';
  for (let i = 0; i < 64; i += 4) {
    const nibble = (bits[i] << 3) | (bits[i + 1] << 2) | (bits[i + 2] << 1) | bits[i + 3];
    dHash += nibble.toString(16);
  }

  const gC = document.createElement('canvas');
  gC.width = 8;
  gC.height = 8;
  const gCtx = gC.getContext('2d');
  const colorVec: number[] = [];
  if (gCtx) {
    gCtx.fillStyle = '#ffffff';
    gCtx.fillRect(0, 0, 8, 8);
    gCtx.drawImage(mainCanvas, 0, 0, 8, 8);
    const gp = gCtx.getImageData(0, 0, 8, 8).data;
    for (let i = 0; i < gp.length; i += 4) {
      colorVec.push(
        Math.round((gp[i] / 255) * 1000) / 1000,
        Math.round((gp[i + 1] / 255) * 1000) / 1000,
        Math.round((gp[i + 2] / 255) * 1000) / 1000
      );
    }
  }

  return {
    ...prev,
    mimeType: 'image/jpeg',
    base64: mainUrl.replace(/^data:image\/jpeg;base64,/, ''),
    lensBase64,
    previewUrl: mainUrl,
    thumbDataUrl: thumbUrl,
    width: w,
    height: h,
    visualSignature: { dHash, colorVec },
  };
}

export async function rotatePreparedImage(prev: PreparedImage): Promise<PreparedImage> {
  const img = await loadImageElement(prev.previewUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalHeight;
  canvas.height = img.naturalWidth;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas no disponible.');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  return buildPreparedFromCanvas(canvas, prev);
}

export async function cropPreparedImage(
  prev: PreparedImage,
  rect: { x: number; y: number; w: number; h: number }
): Promise<PreparedImage> {
  const img = await loadImageElement(prev.previewUrl);
  const sx = Math.max(0, Math.round(rect.x * img.naturalWidth));
  const sy = Math.max(0, Math.round(rect.y * img.naturalHeight));
  const sw = Math.max(32, Math.min(img.naturalWidth - sx, Math.round(rect.w * img.naturalWidth)));
  const sh = Math.max(32, Math.min(img.naturalHeight - sy, Math.round(rect.h * img.naturalHeight)));
  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas no disponible.');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  return buildPreparedFromCanvas(canvas, prev);
}
