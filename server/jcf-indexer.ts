import 'dotenv/config';
import { getDb, invalidateDHashCache, loadSeedSnapshotIfEmptyAsync } from './db.js';
import { fetchReferenceImageAsBase64 } from './lens.js';
import { computeMultiVisualSignaturesFromBuffer } from './visual.js';
import type { FallaCategory } from './types.js';

interface JcfGalleryItem {
  src?: string;
  thumb?: string;
  title?: string;
  caption?: string | false;
}

const ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  agrave: 'à',
  egrave: 'è',
  ograve: 'ò',
  ntilde: 'ñ',
  ccedil: 'ç',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  Agrave: 'À',
  Egrave: 'È',
  Ograve: 'Ò',
  Ntilde: 'Ñ',
  Ccedil: 'Ç',
};

function decodeEntities(raw: string): string {
  return raw
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&([a-zA-Z]+);/g, (m, name) => ENTITY_MAP[name] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

function extractCommissionFromFilename(src: string): string | null {
  try {
    const file = decodeURIComponent(src.split('/').pop() ?? '').replace(/\.(jpe?g|png|webp)$/i, '');
    const m = file.match(/^(?:19|20)\d{2}[-_ ](.+)$/);
    if (!m) return null;
    const cleaned = m[1].replace(/[-_]+/g, ' ').trim();
    if (/^(grande|infa|infantil|ninot|indultat|resized|\d+)$/i.test(cleaned)) return null;
    return cleaned.length >= 4 ? cleaned : null;
  } catch {
    return null;
  }
}

async function indexPage(
  pageUrl: string,
  category: FallaCategory
): Promise<{ found: number; added: number; skipped: number }> {
  const res = await fetch(pageUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; IdentificadorDeFallas/1.0)' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${pageUrl}`);
  const html = await res.text();
  const match = html.match(/data-gallery-images='([^']+)'/);
  if (!match) throw new Error(`No data-gallery-images found on ${pageUrl}`);
  const items = JSON.parse(match[1]) as JcfGalleryItem[];

  const db = getDb();
  const existingUrls = new Set(
    (
      db.prepare('SELECT thumb_url FROM reference_images').all() as Array<{ thumb_url: string }>
    ).map((r) => r.thumb_url)
  );
  const insert = db.prepare(`
    INSERT OR IGNORE INTO reference_images (
      id, source, title, year, commission, artist, motto, category, section,
      page_url, thumb_url, lat, lng, dhash, v_dhash, top_dhash, color_vec, indexed_at
    ) VALUES (?, 'jcf', ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?)
  `);

  const nowIso = new Date().toISOString();
  let added = 0;
  let skipped = 0;

  for (const item of items) {
    const src = item.src?.trim();
    if (!src || !/^https?:\/\//i.test(src) || existingUrls.has(src)) {
      skipped++;
      continue;
    }
    const yearMatch = `${item.title ?? ''} ${src}`.match(/\b(19[3-9]\d|20[0-3]\d)\b/);
    const year = yearMatch ? Number(yearMatch[1]) : null;
    const rawCaption = typeof item.caption === 'string' ? decodeEntities(item.caption) : '';
    const commission =
      rawCaption && rawCaption !== 'false' && rawCaption.length >= 3
        ? rawCaption
        : extractCommissionFromFilename(src);

    const id = `jcf-${category}-${year ?? 'x'}-${Buffer.from(src).toString('base64url').slice(0, 18)}`;
    const title = [
      `Ninot Indultat ${category === 'infantil' ? 'Infantil ' : ''}${year ?? ''}`.trim(),
      commission ? `— ${commission}` : '',
    ]
      .filter(Boolean)
      .join(' ');

    try {
      const b64 = await fetchReferenceImageAsBase64(src, 320);
      if (!b64) {
        skipped++;
        continue;
      }
      const sig = await computeMultiVisualSignaturesFromBuffer(Buffer.from(b64, 'base64'));
      const info = insert.run(
        id,
        title,
        year,
        commission,
        null,
        null,
        category,
        'Ninot Indultat',
        pageUrl,
        src,
        sig.dHash,
        sig.vHash,
        sig.topHash,
        JSON.stringify(sig.colorVec),
        nowIso
      );
      if (info.changes > 0) {
        existingUrls.add(src);
        added++;
      } else {
        skipped++;
      }
    } catch {
      skipped++;
    }
  }

  return { found: items.length, added, skipped };
}

async function run(): Promise<void> {
  await loadSeedSnapshotIfEmptyAsync();
  const grandes = await indexPage(
    'https://www.fallas.com/historico-ninots-indultados/',
    'grande'
  );
  const infantiles = await indexPage(
    'https://www.fallas.com/historia/ninots-indultats-infantils/',
    'infantil'
  );
  invalidateDHashCache();
  console.log('[jcf] Grandes:', JSON.stringify(grandes));
  console.log('[jcf] Infantiles:', JSON.stringify(infantiles));
  console.log(`[jcf] Total added: ${grandes.added + infantiles.added}`);
}

void run();
