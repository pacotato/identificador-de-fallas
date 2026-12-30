import 'dotenv/config';
import sharp from 'sharp';
import {
  exportSeedSnapshot,
  getDatabaseStats,
  getDb,
  loadSeedSnapshotIfEmptyAsync,
  upsertReferenceImage,
} from './db.js';
import { computeVisualSignatureFromBuffer } from './visual.js';
import type { FallaCategory, ReferenceSource } from './types.js';

const USER_AGENT =
  'IdentificadorDeFallas/1.0 (https://github.com/pacotato/identificador-de-fallas)';

function decodeHtml(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function getExistingUrlsAndIds(source: ReferenceSource): {
  ids: Set<string>;
  urls: Set<string>;
} {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, thumb_url FROM reference_images WHERE source = ?')
    .all(source) as Array<{ id: string; thumb_url: string }>;
  const ids = new Set<string>();
  const urls = new Set<string>();
  for (const r of rows) {
    ids.add(r.id);
    if (r.thumb_url) {
      urls.add(r.thumb_url);
      urls.add(r.thumb_url.replace(/^http:\/\//i, 'https://'));
      urls.add(r.thumb_url.replace(/-\d+x\d+(?=\.(?:jpe?g|png|webp)$)/i, ''));
    }
  }
  return { ids, urls };
}

async function fetchImageBuffer(url: string): Promise<Buffer | null> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'image/*,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (ct && !ct.startsWith('image/')) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength < 2500 || buf.byteLength > 12 * 1024 * 1024) return null;
    // Quick sharp sanity check for min dimensions
    const meta = await sharp(buf).metadata().catch(() => null);
    if (!meta || (meta.width ?? 0) < 160 || (meta.height ?? 0) < 140) return null;
    return buf;
  } catch {
    return null;
  }
}

async function runPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let cursor = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (cursor < items.length) {
        const idx = cursor++;
        await worker(items[idx]);
      }
    })
  );
}

/**
 * 1) Álbumes Fotos Fallas Bayarri (1955–2000, 46 unbroken historical years!)
 * Authentic scans from the iconic València printed annual albums (Finezas, Llop, Ramón Peris, etc.)
 */
export async function indexFotosFallasBayarri(maxNew = 900): Promise<{
  added: number;
  processed: number;
}> {
  const { ids, urls } = getExistingUrlsAndIds('bayarri');
  const r = await fetch(
    'https://public-api.wordpress.com/rest/v1.1/sites/fotosfallasbayarri.wordpress.com/posts/?number=100&_fields=ID,title,URL,content',
    { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(15000) }
  );
  if (!r.ok) {
    console.warn('[bayarri] API error:', r.status);
    return { added: 0, processed: 0 };
  }
  const data = (await r.json()) as {
    posts?: Array<{ ID: number; title?: string; URL?: string; content?: string }>;
  };

  interface Candidate {
    id: string;
    title: string;
    year: number;
    commission: string | null;
    artist: string | null;
    motto: string | null;
    category: FallaCategory;
    section: string | null;
    pageUrl: string;
    thumbUrl: string;
  }

  const candidates: Candidate[] = [];
  const seen = new Set<string>();

  for (const post of data.posts ?? []) {
    const rawTitle = decodeHtml(post.title ?? '').trim();
    if (/LISTADO|CATÁLOGO|CONTENIDO|EXISTENCIAS/i.test(rawTitle)) continue;
    const yrMatch = rawTitle.match(/\b(19[4-9]\d|200[0-5])\b/);
    if (!yrMatch) continue;
    const year = Number(yrMatch[1]);

    const content = post.content ?? '';
    const plain = decodeHtml(content.replace(/<[^>]+>/g, '\n')).replace(/\r/g, '');
    const premierMatch = plain.match(/PRIMER\s+PREMIO[.—–\-\s]*Falla\s+(?:de\s+la\s+)?([^,\n.]+)(?:,\s*del\s+artista\s+([^\n.,]+))?/i);
    const firstArtist = premierMatch?.[2]?.trim() ?? null;
    const firstComm = premierMatch?.[1]?.trim() ?? null;

    // Extract clean image URLs (prefer ?w=800 max or original jpeg without WP resize trash)
    const rawImgs = Array.from(
      content.matchAll(/<img[^>]+src="([^"]+)"[^>]*>/gi)
    ).map((m) => m[1]);

    let imgIdx = 0;
    for (const rawUrl of rawImgs) {
      if (!/\.(?:jpe?g|png|webp)(?:\?|$)/i.test(rawUrl)) continue;
      if (/logo|avatar|icon|emoji|smiley|paypal|whatsapp|boton/i.test(rawUrl)) continue;
      const cleanUrl = rawUrl.replace(/\?.*$/, '');
      if (seen.has(cleanUrl) || urls.has(cleanUrl) || urls.has(rawUrl)) continue;
      seen.add(cleanUrl);
      imgIdx++;
      const id = `bayarri-${year}-${imgIdx}`;
      if (ids.has(id)) continue;

      const isInfantil = /infantil/i.test(cleanUrl);
      const isCover = imgIdx === 1;
      candidates.push({
        id,
        title: isCover && firstComm
          ? `Álbum Fotos Fallas Bayarri ${year} — Portada (${firstComm})`
          : `Álbum Fotos Fallas Bayarri ${year} — pág. ${imgIdx}`,
        year,
        commission: isCover && firstComm ? firstComm : null,
        artist: isCover && firstArtist ? firstArtist : null,
        motto: null,
        category: isInfantil ? 'infantil' : 'grande',
        section: 'Álbum Bayarri',
        pageUrl: post.URL ?? 'https://fotosfallasbayarri.wordpress.com/',
        thumbUrl: cleanUrl,
      });
      if (candidates.length >= maxNew) break;
    }
    if (candidates.length >= maxNew) break;
  }

  console.log(`[bayarri] Found ${candidates.length} new historical album scans (1955–2000).`);
  let processed = 0;
  let added = 0;

  await runPool(candidates, 4, async (item) => {
    processed++;
    const buf = await fetchImageBuffer(item.thumbUrl);
    if (!buf) return;
    try {
      const sig = await computeVisualSignatureFromBuffer(buf);
      upsertReferenceImage({
        id: item.id,
        source: 'bayarri',
        title: item.title,
        year: item.year,
        commission: item.commission,
        artist: item.artist,
        motto: item.motto,
        category: item.category,
        section: item.section,
        pageUrl: item.pageUrl,
        thumbUrl: item.thumbUrl,
        lat: null,
        lng: null,
        visualSignature: sig,
      });
      added++;
      if (added % 50 === 0) {
        console.log(`[bayarri] Progress: +${added}/${candidates.length} (${processed} processed)`);
      }
    } catch {
      // skip
    }
  });

  console.log(`[bayarri] Done: +${added} added (${processed} processed).`);
  return { added, processed };
}

interface CendraMetaEntry {
  commission: string;
  artist: string | null;
  motto: string | null;
  section: string | null;
  category: FallaCategory;
}

function parseCendraStructuredBlocks(plainText: string): CendraMetaEntry[] {
  const entries: CendraMetaEntry[] = [];
  const regex =
    /FALLA\s+([^\n]{3,90})\s*\n\s*ARTISTA:\s*([^\n]{2,90})(?:\s*\n\s*LEMA:\s*([^\n]{2,110}))?(?:\s*\n\s*SECCI[OÓ]N\s*[:\s]*([^\n]{2,60}))?/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(plainText)) !== null) {
    const comm = m[1].replace(/\s+/g, ' ').trim();
    const artist = m[2].replace(/\s+/g, ' ').trim();
    const motto = m[3]?.replace(/\s+/g, ' ').trim() ?? null;
    const section = m[4]?.replace(/\s+/g, ' ').trim() ?? null;
    if (comm.length >= 3) {
      entries.push({
        commission: comm,
        artist: artist.length >= 2 ? artist : null,
        motto,
        section,
        category: /infantil/i.test(comm) ? 'infantil' : 'grande',
      });
    }
  }
  return entries;
}

function parseCommissionFromCendraFilename(url: string): {
  commission: string | null;
  section: string | null;
  isInfantil: boolean;
} {
  const base = decodeURIComponent(url.split('/').pop() ?? '')
    .replace(/-\d+x\d+(?=\.(?:jpe?g|png|webp)$)/i, '')
    .replace(/\.(?:jpe?g|png|webp)$/i, '');

  const isInfantil = /(?:^|[-_])(inf|infantil)(?:[-_]|$)/i.test(base);
  let section: string | null = null;
  if (/^SE[-_]/i.test(base)) section = 'Sección Especial';
  else if (/^1A[-_]/i.test(base)) section = '1ªA';
  else if (/^1B[-_]/i.test(base)) section = '1ªB';
  else if (/ayuntamiento|ajuntament/i.test(base)) section = 'Fuera de concurso';

  const cleaned = base
    .replace(/^(SE|1A|1B|2A|2B|3A|I|INF)[-_]+/i, '')
    .replace(/[-_]+\d+P[-_].*$/i, '')
    .replace(/[-_\d]+$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\bLAJUNTAMENT\b/gi, "L'AJUNTAMENT")
    .replace(/\bDALTEA\b/gi, "D'ALTEA")
    .replace(/\bDELX\b/gi, "D'ELX")
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length < 4 || /^(img|dsc|foto|image|scan|archivo|untitled)/i.test(cleaned)) {
    return { commission: null, section, isInfantil };
  }
  // Title-case all-caps filenames cleanly
  const pretty = cleaned === cleaned.toUpperCase()
    ? cleaned
        .toLowerCase()
        .replace(/(^|[\s\-'])\p{L}/gu, (c) => c.toUpperCase())
    : cleaned;
  return { commission: pretty.slice(0, 90), section, isInfantil };
}

/**
 * 2) Cendra Digital Historical Retrospectives (1975–2005)
 * Harvests "Hace XX años: las Fallas de 19XX", "Fotografías Fallas grandes/infantiles de València 19XX",
 * and dedicated historical falla articles with rich structured metadata!
 */
export async function indexCendraDigitalHistorical(maxNew = 1500): Promise<{
  added: number;
  processed: number;
}> {
  const { ids, urls } = getExistingUrlsAndIds('cendra');
  const postMap = new Map<
    number,
    { id: number; title: string; link: string; content: string; year: number }
  >();

  const queries = [
    'Fotografías Fallas grandes de València',
    'Fotografías Fallas infantiles de València',
    'Hace años las Fallas de 19',
    'Hace años las Fallas de 200',
    'Fallas grandes de 199',
    'Fallas grandes de 198',
    'Fallas de 197',
    'Falla 196',
    'Falla 197',
    'Falla 198',
    'Falla 199',
  ];

  for (const q of queries) {
    for (let page = 1; page <= 3; page++) {
      try {
        const r = await fetch(
          `https://www.cendradigital.com/wp-json/wp/v2/posts?search=${encodeURIComponent(q)}&per_page=100&page=${page}&_fields=id,title,link,content`,
          { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(15000) }
        );
        if (!r.ok) break;
        const arr = (await r.json()) as Array<{
          id: number;
          link: string;
          title?: { rendered?: string };
          content?: { rendered?: string };
        }>;
        if (!Array.isArray(arr) || arr.length === 0) break;

        for (const p of arr) {
          const t = decodeHtml(p.title?.rendered ?? '').trim();
          const yrMatch = t.match(/\b(19[2-9]\d|200[0-6])\b/);
          if (!yrMatch) continue;
          if (!/falla|falles|ninot|especial|ayuntamiento|ajuntament|pilar|jordana|convento/i.test(t)) continue;
          if (/burriana|elda|denia|fogueres|hogueras|sagunt|gandia|alzira|torrent|benidorm|alicante|fallec|nos ha dejado|desped|fallera mayor|corte de honor|presentaci[oó]n|exaltaci[oó]n|video|vídeo|tr[aá]iler/i.test(t)) {
            continue;
          }
          postMap.set(p.id, {
            id: p.id,
            title: t,
            link: p.link.replace(/^http:\/\//i, 'https://'),
            content: p.content?.rendered ?? '',
            year: Number(yrMatch[1]),
          });
        }
        if (arr.length < 100) break;
      } catch {
        break;
      }
    }
  }

  console.log(`[cendra-hist] Found ${postMap.size} historical retrospective posts (incl. Grandes & Infantiles!).`);

  interface Candidate {
    id: string;
    title: string;
    year: number;
    commission: string | null;
    artist: string | null;
    motto: string | null;
    category: FallaCategory;
    section: string | null;
    pageUrl: string;
    thumbUrl: string;
  }

  const candidates: Candidate[] = [];
  const seenUrls = new Set<string>();
  const perFallaAngleCount = new Map<string, number>();

  for (const post of Array.from(postMap.values()).sort((a, b) => a.year - b.year)) {
    const plain = decodeHtml(post.content.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, ''));
    const blocks = parseCendraStructuredBlocks(plain);
    const postIsInfantil = /\binfantil(?:es)?\b/i.test(post.title);
    const postSingleArtist = post.title.match(/,\s*de\s+([A-ZÁÉÍÓÚÑ][^.,]{3,50})$/i)?.[1]?.trim() ?? null;
    const postSingleComm = post.title.match(/Falla\s+([^,0-9]+?)\s+(?:de\s+)?\b19\d\d\b/i)?.[1]?.trim() ?? null;

    // Walk HTML keeping track of the nearest preceding FALLA/ARTISTA/LEMA heading
    const imgMatches = Array.from(
      post.content.matchAll(/<img[^>]+src="([^"]+)"[^>]*>/gi)
    );

    let imgIdx = 0;
    for (const match of imgMatches) {
      const rawUrl = match[1];
      // Skip TIFF (slow/unsupported by browsers) and non-images
      if (!/\.(?:jpe?g|png|webp)(?:\?|$)/i.test(rawUrl)) continue;
      if (/logo|banner|avatar|icon|publi|anuncio|cartel|whatsapp/i.test(rawUrl)) continue;

      const httpsUrl = rawUrl.replace(/^http:\/\//i, 'https://').split('?')[0];
      const fullUrl = httpsUrl.replace(/-\d+x\d+(?=\.(?:jpe?g|png|webp)$)/i, '');
      if (seenUrls.has(fullUrl) || urls.has(fullUrl) || urls.has(httpsUrl)) continue;
      seenUrls.add(fullUrl);

      // Extract nearest heading text before this <img> (last 500 chars)
      const pos = match.index ?? 0;
      const preceding = decodeHtml(
        post.content.slice(Math.max(0, pos - 600), pos).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(?:p|div|h\d)>/gi, '\n').replace(/<[^>]+>/g, '')
      );
      const localBlock = parseCendraStructuredBlocks(preceding).pop() ?? null;

      imgIdx++;
      const id = `cendra-h-${post.id}-${imgIdx}`;
      if (ids.has(id)) continue;

      const fromFn = parseCommissionFromCendraFilename(httpsUrl);
      let matchedBlock: CendraMetaEntry | null = null;
      if (fromFn.commission && blocks.length > 0) {
        const fnNorm = fromFn.commission.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const fnTokens = fnNorm.split(/\s+/).filter((w) => w.length >= 4 && !['plaza', 'placa', 'falla', 'calle'].includes(w));
        let bestHits = 0;
        for (const b of blocks) {
          const bNorm = b.commission.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          const hits = fnTokens.filter((tok) => bNorm.includes(tok)).length;
          if (hits > bestHits) {
            bestHits = hits;
            matchedBlock = b;
          }
        }
        if (bestHits === 0) matchedBlock = null;
      }

      const commission = matchedBlock?.commission ?? fromFn.commission ?? localBlock?.commission ?? postSingleComm;
      const artist = matchedBlock?.artist ?? localBlock?.artist ?? postSingleArtist;
      const motto = matchedBlock?.motto ?? localBlock?.motto ?? null;
      const section = matchedBlock?.section ?? localBlock?.section ?? fromFn.section;
      const category: FallaCategory =
        postIsInfantil || fromFn.isInfantil || matchedBlock?.category === 'infantil' || localBlock?.category === 'infantil'
          ? 'infantil'
          : 'grande';

      // Cap angles per commission+year+category at 4 so every year stays broad & balanced
      if (commission) {
        const angleKey = `${post.year}|${commission.toLowerCase().slice(0, 32)}|${category}`;
        const prev = perFallaAngleCount.get(angleKey) ?? 0;
        if (prev >= 4) continue;
        perFallaAngleCount.set(angleKey, prev + 1);
      }

      candidates.push({
        id,
        title: commission
          ? `${commission} (${post.year})${motto ? ` — «${motto}»` : ''}`
          : `${post.title} (${imgIdx})`,
        year: post.year,
        commission,
        artist,
        motto,
        category,
        section,
        pageUrl: post.link,
        thumbUrl: httpsUrl,
      });

      if (candidates.length >= maxNew) break;
    }
    if (candidates.length >= maxNew) break;
  }

  console.log(`[cendra-hist] Selected ${candidates.length} new historical monument photos (oldest years first!).`);
  let processed = 0;
  let added = 0;

  await runPool(candidates, 6, async (item) => {
    processed++;
    let buf = await fetchImageBuffer(item.thumbUrl);
    let finalUrl = item.thumbUrl;
    if (!buf && /-\d+x\d+\.(?:jpe?g|png|webp)$/i.test(item.thumbUrl)) {
      const altUrl = item.thumbUrl.replace(/-\d+x\d+(?=\.(?:jpe?g|png|webp)$)/i, '');
      buf = await fetchImageBuffer(altUrl);
      if (buf) finalUrl = altUrl;
    }
    if (!buf) return;
    try {
      const sig = await computeVisualSignatureFromBuffer(buf);
      upsertReferenceImage({
        id: item.id,
        source: 'cendra',
        title: item.title,
        year: item.year,
        commission: item.commission,
        artist: item.artist,
        motto: item.motto,
        category: item.category,
        section: item.section,
        pageUrl: item.pageUrl,
        thumbUrl: finalUrl,
        lat: null,
        lng: null,
        visualSignature: sig,
      });
      added++;
      if (added % 100 === 0) {
        console.log(`[cendra-hist] Progress: +${added}/${candidates.length} (${processed} processed)`);
      }
    } catch {
      // skip
    }
  });

  console.log(`[cendra-hist] Done: +${added} added (${processed} processed).`);
  return { added, processed };
}

/**
 * 3) FotosFallas.com missing years 2000, 2001, 2002 (Grandes + Infantiles!)
 */
export async function indexFotosFallas2000to2002(): Promise<{
  added: number;
  processed: number;
}> {
  const { ids, urls } = getExistingUrlsAndIds('fotosfallas');
  const COMMISSION_SLUGS: Array<[RegExp, string]> = [
    [/convent|conv/i, 'Convento Jerusalén - Matemático Marzal'],
    [/pilar/i, 'Plaza del Pilar'],
    [/jordana|naj/i, 'Na Jordana'],
    [/sueca/i, 'Sueca - Literato Azorín'],
    [/cuba/i, 'Cuba - Literato Azorín'],
    [/merced|merce/i, 'Plaza de la Merced'],
    [/ayunta|ayto/i, 'Plaza del Ayuntamiento'],
    [/expos/i, 'Exposición - Micer Mascó'],
    [/gaeta|duc/i, 'Duque de Gaeta - Pobla de Farnals'],
    [/almir/i, 'Almirante Cadarso - Conde de Altea'],
    [/esparter/i, 'Espartero - Gran Vía Ramón y Cajal'],
    [/campanar|antiga/i, "L'Antiga de Campanar"],
    [/pizarro|ciril/i, 'Pizarro - Cirilo Amorós'],
    [/ferrov|bailen/i, 'Bailén - Xàtiva (Ferroviaria)'],
    [/ciscar/i, 'Císcar - Burriana'],
    [/justo|pastor/i, 'Santos Justo y Pastor'],
    [/malva/i, 'Malvarrosa'],
    [/mercat|mercad/i, 'Mercado Central'],
    [/sanvic|vicent/i, 'San Vicente - Periodista Azzati'],
    [/salva/i, 'Grabador Esteve - Cirilo Amorós'],
    [/gozalbo/i, 'Gozalbo - Conde de Altea'],
    [/reino/i, 'Reino de Valencia - Duque de Calabria'],
    [/maestro/i, 'Maestro Gozalbo'],
    [/pedreg/i, 'El Pedregar'],
    [/obisp/i, 'Obispo Amigó - Cuenca'],
    [/arxid|archid/i, 'Archiduque Carlos - Chiva'],
    [/ceram/i, 'Ceramista Ros - José María Mortes Lerma'],
    [/lo\s*rat|ratpenat/i, 'Lo Rat Penat'],
  ];

  const inferComm = (fn: string): string | null => {
    for (const [re, name] of COMMISSION_SLUGS) {
      if (re.test(fn)) return name;
    }
    return null;
  };

  interface Candidate {
    id: string;
    title: string;
    year: number;
    commission: string | null;
    category: FallaCategory;
    pageUrl: string;
    thumbUrl: string;
  }

  const candidates: Candidate[] = [];
  const seen = new Set<string>();

  for (const yr of [2000, 2001, 2002]) {
    for (const file of ['', 'index-i.htm']) {
      const pageUrl = `https://www.fotosfallas.com/fotos_fallas${yr}/${file}`;
      try {
        const r = await fetch(pageUrl, {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) continue;
        const html = await r.text();
        const rawImgs = Array.from(
          html.matchAll(/(?:src|href)="([^"]+\.jpe?g)"/gi)
        ).map((m) => m[1]);

        for (const rel of rawImgs) {
          const fn = rel.split('/').pop() ?? '';
          // Skip UI chrome & tiny thumbnails (tnf*)
          if (/^tn/i.test(fn) || /titulo|index_|btn_|cabecera|logo|banner|fondo/i.test(rel)) continue;
          const absUrl = new URL(rel, pageUrl).toString();
          if (seen.has(absUrl) || urls.has(absUrl)) continue;
          seen.add(absUrl);

          const isInf = file === 'index-i.htm' || /inf/i.test(fn);
          const comm = inferComm(fn);
          const safeId = `ff-${yr}-${fn.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
          if (ids.has(safeId)) continue;

          candidates.push({
            id: safeId,
            title: comm
              ? `${comm} (${yr})${isInf ? ' · Infantil' : ''}`
              : `Falla de València ${yr}${isInf ? ' · Infantil' : ''} — ${fn.replace(/\.jpe?g$/i, '')}`,
            year: yr,
            commission: comm,
            category: isInf ? 'infantil' : 'grande',
            pageUrl,
            thumbUrl: absUrl,
          });
        }
      } catch {
        // skip
      }
    }
  }

  console.log(`[fotosfallas-2000-02] Found ${candidates.length} new photos.`);
  let processed = 0;
  let added = 0;
  await runPool(candidates, 4, async (item) => {
    processed++;
    const buf = await fetchImageBuffer(item.thumbUrl);
    if (!buf) return;
    try {
      const sig = await computeVisualSignatureFromBuffer(buf);
      upsertReferenceImage({
        id: item.id,
        source: 'fotosfallas',
        title: item.title,
        year: item.year,
        commission: item.commission,
        artist: null,
        motto: null,
        category: item.category,
        section: 'Archivo FotosFallas',
        pageUrl: item.pageUrl,
        thumbUrl: item.thumbUrl,
        lat: null,
        lng: null,
        visualSignature: sig,
      });
      added++;
    } catch {
      // skip
    }
  });
  console.log(`[fotosfallas-2000-02] Done: +${added} added (${processed} processed).`);
  return { added, processed };
}

/**
 * 4) Europeana Expanded (paginated sweep across all historical Fallas/Ninots/BIVALDI/MDC queries)
 */
export async function indexEuropeanaExpanded(maxNew = 250): Promise<{
  added: number;
  processed: number;
}> {
  const { ids, urls } = getExistingUrlsAndIds('europeana');
  const queries = [
    '(falla OR fallas OR falles) AND valencia',
    'ninot valencia',
    'falla valencia 193',
    'falla valencia 194',
    'falla valencia 195',
    'falles sant josep',
  ];

  interface EurItem {
    id: string;
    title: string;
    year: number | null;
    pageUrl: string;
    thumbUrl: string;
  }

  const candidates: EurItem[] = [];
  const seen = new Set<string>();

  for (const q of queries) {
    for (let start = 1; start <= 201 && candidates.length < maxNew; start += 100) {
      try {
        const u = new URL('https://api.europeana.eu/record/v2/search.json');
        u.searchParams.set('wskey', 'api2demo');
        u.searchParams.set('query', q);
        u.searchParams.set('qf', 'TYPE:IMAGE');
        u.searchParams.set('rows', '100');
        u.searchParams.set('start', String(start));
        u.searchParams.set('media', 'true');

        const res = await fetch(u.toString(), {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) break;
        const json = (await res.json()) as {
          totalResults?: number;
          items?: Array<{
            id?: string;
            title?: string[];
            year?: string[];
            edmPreview?: string[];
            guid?: string;
            dataProvider?: string[];
          }>;
        };
        const items = json.items ?? [];
        if (items.length === 0) break;

        for (const item of items) {
          const rawId = item.id?.trim();
          const thumbUrl = item.edmPreview?.[0]?.trim();
          const title = item.title?.[0]?.trim();
          if (!rawId || !thumbUrl || !title) continue;
          if (!/fall[ae]s?|fault|ninot|val[eè]nc/i.test(title)) continue;
          if (/fallera\s+mayor|ofrenda|ofrena|masclet|indumentaria|traje|fuego|pirotecn|retrato|reina/i.test(title)) continue;

          const yrStr = item.year?.[0] ?? title;
          const yrMatch = yrStr.match(/\b(18[89]\d|19\d\d|20[0-2]\d)\b/);
          const year = yrMatch ? Number(yrMatch[1]) : null;
          if (year !== null && year >= 2000) continue;

          const id = `eur-${rawId.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`;
          if (ids.has(id) || seen.has(id) || urls.has(thumbUrl)) continue;
          seen.add(id);

          const provider = item.dataProvider?.[0]?.trim();
          candidates.push({
            id,
            title: provider ? `${title} (${provider})` : title,
            year,
            pageUrl: item.guid?.trim() || `https://www.europeana.eu/item${rawId}`,
            thumbUrl,
          });
        }
        if (start + 100 > (json.totalResults ?? 0)) break;
      } catch {
        break;
      }
    }
  }

  console.log(`[europeana-exp] Found ${candidates.length} new historical archival items.`);
  let processed = 0;
  let added = 0;
  await runPool(candidates, 4, async (item) => {
    processed++;
    const buf = await fetchImageBuffer(item.thumbUrl);
    if (!buf) return;
    try {
      const sig = await computeVisualSignatureFromBuffer(buf);
      upsertReferenceImage({
        id: item.id,
        source: 'europeana',
        title: item.title,
        year: item.year,
        commission: null,
        artist: null,
        motto: null,
        category: 'grande',
        section: 'Archivo Europeana',
        pageUrl: item.pageUrl,
        thumbUrl: item.thumbUrl,
        lat: null,
        lng: null,
        visualSignature: sig,
      });
      added++;
    } catch {
      // skip
    }
  });
  console.log(`[europeana-exp] Done: +${added} added (${processed} processed).`);
  return { added, processed };
}

/**
 * 5) José Soriano Izquierdo unindexed WP pages (1923–1999)
 * Strictly skips comics/Jaimito/Guerrero del Antifaz to keep ONLY genuine historical fallas/sketches!
 */
export async function indexJoseSorianoFallaPages(maxNew = 600): Promise<{
  added: number;
  processed: number;
}> {
  const { ids, urls } = getExistingUrlsAndIds('josesoriano');
  const candidates: Array<{
    id: string;
    title: string;
    year: number | null;
    commission: string | null;
    category: FallaCategory;
    pageUrl: string;
    thumbUrl: string;
  }> = [];
  const seen = new Set<string>();

  for (let page = 1; page <= 3; page++) {
    const r = await fetch(
      `https://www.josesorianoizquierdo.es/wp-json/wp/v2/pages?per_page=100&page=${page}&_fields=id,title,link,content`,
      { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(15000) }
    );
    if (!r.ok) break;
    const arr = (await r.json()) as Array<{
      id: number;
      link: string;
      title?: { rendered?: string };
      content?: { rendered?: string };
    }>;
    if (!Array.isArray(arr) || arr.length === 0) break;

    for (const pg of arr) {
      const title = decodeHtml(pg.title?.rendered ?? '').trim();
      if (!/\b19\d\d\b|falla|esb[oòó]s|ninot|convent|jordana|pilar|mercat|ajuntament|boceto/i.test(title)) {
        continue;
      }
      if (/jaimito|guerrero|comic|tbo|tebeo|acudit|chiste|maril[oó]|purk|espadach|cromo|futbol|editorial|carroza/i.test(title)) {
        continue;
      }

      const yrMatch = title.match(/\b(19[1-9]\d)\b/);
      const year = yrMatch ? Number(yrMatch[1]) : null;
      const isInf = /\binfantil\b/i.test(title);

      const content = pg.content?.rendered ?? '';
      const rawImgs = Array.from(
        content.matchAll(/https?:\/\/(?:www\.)?josesorianoizquierdo\.es\/wp-content\/uploads\/[^"'\s)]+\.(?:jpe?g|png|webp)/gi)
      ).map((m) => m[0]);

      let idx = 0;
      for (const raw of rawImgs) {
        const clean = raw.replace(/-\d+x\d+(?=\.(?:jpe?g|png|webp)$)/i, '');
        if (/logo|banner|avatar|icon|cabecera|portada-web|jaimito|guerrero|comic|tebeo|marilo|purk|espadach|cromo|reunio|fundacional/i.test(clean)) {
          continue;
        }
        if (seen.has(clean) || urls.has(clean) || urls.has(raw)) continue;
        seen.add(clean);
        idx++;
        const id = `jsi-pg-${pg.id}-${idx}`;
        if (ids.has(id)) continue;

        const fnYr = clean.match(/\b(19[1-9]\d)\b/)?.[1];
        candidates.push({
          id,
          title: `${title}${idx > 1 ? ` (${idx})` : ''}`,
          year: fnYr ? Number(fnYr) : year,
          commission: null,
          category: isInf ? 'infantil' : 'grande',
          pageUrl: pg.link,
          thumbUrl: clean,
        });
        if (candidates.length >= maxNew) break;
      }
      if (candidates.length >= maxNew) break;
    }
    if (arr.length < 100) break;
  }

  console.log(`[jsi-pages] Found ${candidates.length} new historical falla images in WP pages.`);
  let processed = 0;
  let added = 0;
  await runPool(candidates, 5, async (item) => {
    processed++;
    const buf = await fetchImageBuffer(item.thumbUrl);
    if (!buf) return;
    try {
      const sig = await computeVisualSignatureFromBuffer(buf);
      upsertReferenceImage({
        id: item.id,
        source: 'josesoriano',
        title: item.title,
        year: item.year,
        commission: item.commission,
        artist: 'José Soriano Izquierdo',
        motto: null,
        category: item.category,
        section: 'Archivo Soriano Izquierdo',
        pageUrl: item.pageUrl,
        thumbUrl: item.thumbUrl,
        lat: null,
        lng: null,
        visualSignature: sig,
      });
      added++;
      if (added % 50 === 0) {
        console.log(`[jsi-pages] Progress: +${added}/${candidates.length}`);
      }
    } catch {
      // skip
    }
  });
  console.log(`[jsi-pages] Done: +${added} added (${processed} processed).`);
  return { added, processed };
}

async function main() {
  await loadSeedSnapshotIfEmptyAsync();
  const before = getDatabaseStats();
  console.log('[hist-exp] Initial catalog total:', before.referenceTotal);

  const results: Record<string, { added: number; processed: number }> = {};
  results.bayarri = await indexFotosFallasBayarri(Number(process.env.BAYARRI_LIMIT) || 900);
  results.cendraHist = await indexCendraDigitalHistorical(Number(process.env.CENDRA_HIST_LIMIT) || 1500);
  results.fotosfallas2000_02 = await indexFotosFallas2000to2002();
  results.europeana = await indexEuropeanaExpanded(Number(process.env.EUROPEANA_EXP_LIMIT) || 250);
  results.jsiPages = await indexJoseSorianoFallaPages(Number(process.env.JSI_PG_LIMIT) || 600);

  const after = getDatabaseStats();
  console.log('[hist-exp] Summary:', JSON.stringify(results));
  console.log(`[hist-exp] Total images: ${before.referenceTotal} -> ${after.referenceTotal} (+${after.referenceTotal - before.referenceTotal})`);

  if (process.env.SKIP_EXPORT !== '1') {
    const exp = exportSeedSnapshot();
    console.log(
      `[hist-exp] Exported ${exp.path} (${(exp.bytes / 1024 / 1024).toFixed(2)} MB) — ${exp.referenceTotal} images.`
    );
  }
}

void main();
