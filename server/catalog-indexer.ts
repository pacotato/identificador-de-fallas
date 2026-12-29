import {
  findNearbyOfficialFallas,
  getAllOfficialRecords,
  getDatabaseStats,
  getExistingReferenceIds,
  replaceHistoricalFallas,
  syncValenciaOpenData,
  upsertReferenceImage,
} from './db.js';
import { computeVisualSignatureFromBuffer } from './visual.js';
import type {
  DatabaseStats,
  FallaCategory,
  HistoricalFallaRecord,
  IndexingProgress,
} from './types.js';

const USER_AGENT =
  'IdentificadorDeFallas/1.0 (https://github.com/pacotato/identificador-de-fallas; Educational Fallas Archive)';

const SKIP_TITLE_PATTERNS = [
  /\bofrena\b/i,
  /\bofrenda\b/i,
  /\bmasclet[àa]\b/i,
  /\bcastell\b/i,
  /\bnit del foc\b/i,
  /\bfuegos\b/i,
  /\bcrida\b/i,
  /\bdespert[àa]\b/i,
  /\bindumentaria\b/i,
  /\bfallera mayor\b/i,
  /\bcabalgata\b/i,
  /\bcavalcada\b/i,
  /\bluces\b/i,
  /\biluminaci[óo]n\b/i,
  /\benllumenat\b/i,
  /\bpaella\b/i,
  /\bchurros\b/i,
  /\bbuñuelos\b/i,
  /\bambiente fallero\b/i,
  /\bcalle iluminada\b/i,
  /\btraca\b/i,
  /\bbanda de m[úu]sica\b/i,
  /\bexposici[óo]n? del ninot\b/i,
  /\bmuseu faller\b/i,
];

const SKIP_SUBCAT_PATTERNS = [
  /\bofrena\b/i,
  /\bofrenda\b/i,
  /\bmasclet/i,
  /\bcrida\b/i,
  /\bdespert/i,
  /\blight displays?\b/i,
  /\biluminaci/i,
  /\benllumenat\b/i,
  /\bcavalcada\b/i,
  /\bcabalgata\b/i,
  /\bnit del foc\b/i,
  /\bcastell\b/i,
  /\bfallera\b/i,
  /\bindumentaria\b/i,
  /\bcrem[àa]\b/i,
];

const FLICKR_TAG_QUERIES = [
  'fallas,valencia',
  'falles,valencia',
  'falla,valencia',
  'ninot,valencia',
  'fallas2026,valencia',
  'fallas2025,valencia',
  'fallas2024,valencia',
  'fallas2023,valencia',
  'fallas2022,valencia',
  'fallas2021,valencia',
  'fallas2019,valencia',
  'fallas2018,valencia',
  'fallas2017,valencia',
  'fallas2016,valencia',
  'fallas2015,valencia',
  'fallas2014,valencia',
  'fallas2013,valencia',
  'fallas2012,valencia',
  'fallas2011,valencia',
  'fallas2010,valencia',
  'fallas2009,valencia',
  'fallas2008,valencia',
  'fallaespecial,valencia',
  'conventojerusalen,fallas',
  'najordana,fallas',
  'plazadelpilar,fallas',
  'ayuntamiento,fallas,valencia',
  'cuba,fallas,valencia',
  'sueca,fallas,valencia',
  'campanar,fallas,valencia',
  'exposicion,fallas,valencia',
  'ruzafa,fallas,valencia',
  'almirantecadarso,fallas',
  'mercatcentral,fallas',
];

let progress: IndexingProgress = {
  running: false,
  source: null,
  processed: 0,
  total: 0,
  added: 0,
  lastMessage: null,
};

export function getIndexingProgress(): IndexingProgress {
  return { ...progress };
}

function stripHtml(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanWikitextCell(raw: string): string {
  return raw
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<ref[^/>]*\/>/gi, '')
    .replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/'''?/g, '')
    .replace(/\{\{[^}]+\}\}/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractYearFromText(text: string): number | null {
  const match = text.match(/\b(18[8-9]\d|19\d{2}|20[0-3]\d)\b/);
  if (!match) return null;
  const y = Number(match[1]);
  return y >= 1880 && y <= 2035 ? y : null;
}

function detectCategoryFromText(text: string): FallaCategory {
  if (/\binfantil\b/i.test(text)) return 'infantil';
  return 'grande';
}

function extractCommissionFromSubcat(subcatTitle: string): string | null {
  const clean = subcatTitle
    .replace(/^Category:/i, '')
    .replace(/\b(in\s+)?(19|20)\d{2}\b/gi, '')
    .replace(/\((?:Val[èe]ncia|Spain|Espanya)\)/gi, '')
    .replace(/^Falles de Val[èe]ncia\s*[-–—]?\s*/i, '')
    .replace(/^Falla\s+(?:infantil\s+)?(?:de\s+|del\s+|d')?/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean.length < 4) return null;
  if (/^ajuntament|ayuntamiento|municipal/i.test(clean)) {
    return "Plaça de l'Ajuntament (Falla Municipal)";
  }
  return clean;
}

function inferCommissionFromTitle(
  title: string,
  description: string,
  subcatCommission: string | null,
  lat: number | null,
  lng: number | null
): string | null {
  if (subcatCommission) return subcatCommission;

  const combined = `${title} ${description}`;

  if (lat !== null && lng !== null) {
    const nearby = findNearbyOfficialFallas(lat, lng, 75, 1);
    if (nearby.length > 0) {
      return nearby[0].commission;
    }
  }

  if (/ajuntament|ayuntamiento|falla municipal/i.test(combined)) {
    return "Plaça de l'Ajuntament (Falla Municipal)";
  }

  const cleanTitle = title
    .replace(/^File:/i, '')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/_/g, ' ')
    .trim();

  const fallaMatch = cleanTitle.match(/falla\s+(?:infantil\s+)?([^,(0-9]{4,60})/i);
  if (fallaMatch?.[1]) {
    const candidate = fallaMatch[1]
      .replace(/\b(de val[èe]ncia|val[èe]ncia|spain|españa)\b/gi, '')
      .trim();
    if (candidate.length >= 4) {
      return candidate;
    }
  }

  return null;
}

async function fetchImageBuffer(url: string): Promise<Buffer | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(12000),
      });
      if (res.status === 429 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 2000));
        continue;
      }
      if (!res.ok) return null;
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.startsWith('image/')) return null;
      const arr = await res.arrayBuffer();
      if (arr.byteLength < 800) return null;
      return Buffer.from(arr);
    } catch {
      return null;
    }
  }
  return null;
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
  delayMs = 0
): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx]);
      if (delayMs > 0) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  });
  await Promise.all(runners);
}

interface WikimediaCategoryMember {
  title: string;
}

interface WikimediaPage {
  pageid?: number;
  title?: string;
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    descriptionurl?: string;
    mime?: string;
    extmetadata?: {
      ImageDescription?: { value?: string };
      DateTimeOriginal?: { value?: string };
      GPSLatitude?: { value?: string };
      GPSLongitude?: { value?: string };
    };
  }>;
}

interface CategoryTarget {
  title: string;
  year: number | null;
  commissionHint: string | null;
}

async function fetchSubcategories(categoryTitle: string, limit = 40): Promise<string[]> {
  try {
    const url = new URL('https://commons.wikimedia.org/w/api.php');
    url.searchParams.set('action', 'query');
    url.searchParams.set('list', 'categorymembers');
    url.searchParams.set('cmtitle', categoryTitle);
    url.searchParams.set('cmtype', 'subcat');
    url.searchParams.set('cmlimit', String(limit));
    url.searchParams.set('format', 'json');

    const res = await fetch(url.toString(), {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      query?: { categorymembers?: WikimediaCategoryMember[] };
    };
    return (json.query?.categorymembers ?? []).map((m) => m.title);
  } catch {
    return [];
  }
}

async function fetchWikimediaCategoryQueue(): Promise<CategoryTarget[]> {
  const queue: CategoryTarget[] = [
    {
      title: "Category:Falla_de_l'Ajuntament",
      year: null,
      commissionHint: "Plaça de l'Ajuntament (Falla Municipal)",
    },
  ];

  // Include all 19+ subcategories of Falla de l'Ajuntament!
  const ajSubs = await fetchSubcategories("Category:Falla_de_l'Ajuntament", 50);
  for (const s of ajSubs) {
    queue.push({
      title: s,
      year: extractYearFromText(s),
      commissionHint: "Plaça de l'Ajuntament (Falla Municipal)",
    });
  }

  const yearCatTitles = await fetchSubcategories('Category:Falles_de_València_by_year', 50);
  const sortedYears = yearCatTitles
    .map((title) => ({ title, year: extractYearFromText(title) }))
    .sort((a, b) => (b.year ?? 0) - (a.year ?? 0));

  for (const yc of sortedYears) {
    queue.push({ title: yc.title, year: yc.year, commissionHint: null });
  }

  // Traverse commission subcategories across ALL available years!
  const subcatLists = await Promise.all(
    sortedYears.map(async (yc) => {
      const subs = await fetchSubcategories(yc.title, 80);
      return subs
        .filter((s) => !SKIP_SUBCAT_PATTERNS.some((re) => re.test(s)))
        .map((s) => ({
          title: s,
          year: yc.year ?? extractYearFromText(s),
          commissionHint: extractCommissionFromSubcat(s),
        }));
    })
  );

  for (const list of subcatLists) {
    queue.push(...list);
  }

  // Also include root & special-section categories
  queue.push(
    { title: 'Category:Falles_de_València', year: null, commissionHint: null },
    { title: 'Category:Falles_de_València_de_secció_especial', year: null, commissionHint: null },
    { title: 'Category:Falles_de_València_by_commission', year: null, commissionHint: null }
  );

  // Also include Falles de València by district & their commission subcategories!
  const districtCats = await fetchSubcategories('Category:Falles_de_València_by_district', 40);
  for (const dc of districtCats) {
    queue.push({ title: dc, year: null, commissionHint: null });
    const dSubs = await fetchSubcategories(dc, 60);
    for (const ds of dSubs) {
      if (SKIP_SUBCAT_PATTERNS.some((re) => re.test(ds))) continue;
      queue.push({
        title: ds,
        year: extractYearFromText(ds),
        commissionHint: extractCommissionFromSubcat(ds),
      });
    }
  }

  // Deduplicate categories by title
  const seenCats = new Set<string>();
  return queue.filter((c) => {
    const key = c.title.toLowerCase();
    if (seenCats.has(key)) return false;
    seenCats.add(key);
    return true;
  });
}

export async function indexWikimediaCommonsFallas(maxNewImages = 120): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('wikimedia');
  const clampedLimit = Math.max(10, Math.min(5000, maxNewImages));

  progress = {
    running: true,
    source: 'wikimedia',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage:
      'Explorando años y subcategorías de comisiones falleras en Wikimedia Commons…',
  };

  try {
    const categories = await fetchWikimediaCategoryQueue();

    interface CandidateFile {
      id: string;
      title: string;
      year: number | null;
      commission: string | null;
      category: FallaCategory;
      pageUrl: string;
      thumbUrl: string;
      lat: number | null;
      lng: number | null;
    }

    const candidates: CandidateFile[] = [];
    const seenIds = new Set<string>(existingIds);

    for (const cat of categories) {
      if (candidates.length >= clampedLimit) break;

      let gcmcontinue: string | undefined;
      for (let pageIdx = 0; pageIdx < 6; pageIdx++) {
        if (candidates.length >= clampedLimit) break;

        const apiUrl = new URL('https://commons.wikimedia.org/w/api.php');
        apiUrl.searchParams.set('action', 'query');
        apiUrl.searchParams.set('generator', 'categorymembers');
        apiUrl.searchParams.set('gcmtitle', cat.title);
        apiUrl.searchParams.set('gcmtype', 'file');
        apiUrl.searchParams.set('gcmlimit', '50');
        if (gcmcontinue) apiUrl.searchParams.set('gcmcontinue', gcmcontinue);
        apiUrl.searchParams.set('prop', 'imageinfo');
        apiUrl.searchParams.set('iiprop', 'url|mime|extmetadata');
        apiUrl.searchParams.set('iiurlwidth', '256');
        apiUrl.searchParams.set('format', 'json');

        let pages: WikimediaPage[] = [];
        let nextContinue: string | undefined;
        try {
          const res = await fetch(apiUrl.toString(), {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(12000),
          });
          if (res.status === 429) {
            await new Promise((r) => setTimeout(r, 2500));
            break;
          }
          if (!res.ok) break;
          const data = (await res.json()) as {
            continue?: { gcmcontinue?: string };
            query?: { pages?: Record<string, WikimediaPage> };
          };
          pages = Object.values(data.query?.pages ?? {});
          nextContinue = data.continue?.gcmcontinue;
        } catch {
          break;
        }

        for (const page of pages) {
          if (candidates.length >= clampedLimit) break;
          const title = page.title?.trim();
          const ii = page.imageinfo?.[0];
          if (!title || !ii?.thumburl || !ii?.descriptionurl) continue;
          if (!ii.mime || !/^image\/(jpeg|png|webp)$/i.test(ii.mime)) continue;

          const id = `wm-${page.pageid ?? title}`;
          if (seenIds.has(id)) continue;

          const desc = stripHtml(ii.extmetadata?.ImageDescription?.value);
          const combined = `${cat.title} ${title} ${desc}`;
          if (SKIP_TITLE_PATTERNS.some((re) => re.test(combined))) continue;

          const rawLat = Number(ii.extmetadata?.GPSLatitude?.value);
          const rawLng = Number(ii.extmetadata?.GPSLongitude?.value);
          const lat = Number.isFinite(rawLat) && rawLat > 38 && rawLat < 41 ? rawLat : null;
          const lng = Number.isFinite(rawLng) && rawLng > -2 && rawLng < 1 ? rawLng : null;

          const dateYear = extractYearFromText(ii.extmetadata?.DateTimeOriginal?.value ?? '');
          const year = cat.year ?? extractYearFromText(title) ?? dateYear;
          const commission = inferCommissionFromTitle(
            title,
            desc,
            cat.commissionHint,
            lat,
            lng
          );
          const cleanTitle = title.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '');

          seenIds.add(id);
          candidates.push({
            id,
            title: cleanTitle,
            year,
            commission,
            category: detectCategoryFromText(combined),
            pageUrl: ii.descriptionurl,
            thumbUrl: ii.thumburl,
            lat,
            lng,
          });
        }

        if (!nextContinue) break;
        gcmcontinue = nextContinue;
        await new Promise((r) => setTimeout(r, 70));
      }
      await new Promise((r) => setTimeout(r, 40));
    }

    progress.total = candidates.length;
    progress.lastMessage = `Calculando firmas visuales de ${candidates.length} fotografías de Wikimedia Commons…`;

    await runWithConcurrency(
      candidates,
      4,
      async (item) => {
        const buf = await fetchImageBuffer(item.thumbUrl);
        progress.processed += 1;
        if (!buf) return;
        try {
          const sig = await computeVisualSignatureFromBuffer(buf);
          upsertReferenceImage({
            id: item.id,
            source: 'wikimedia',
            title: item.title,
            year: item.year,
            commission: item.commission,
            artist: null,
            motto: null,
            category: item.category,
            section: null,
            pageUrl: item.pageUrl,
            thumbUrl: item.thumbUrl,
            lat: item.lat,
            lng: item.lng,
            visualSignature: sig,
          });
          progress.added += 1;
        } catch {
          // Skip undecodable thumbnails
        }
      },
      140
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Wikimedia Commons indexado: +${progress.added} fotografías nuevas (total referencias: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

export async function indexOfficialValenciaBocetos(maxNewImages = 200): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  let official = getAllOfficialRecords();
  if (official.length === 0) {
    await syncValenciaOpenData();
    official = getAllOfficialRecords();
  }

  const existingIds = getExistingReferenceIds('valencia_boceto');
  const clampedLimit = Math.max(10, Math.min(700, maxNewImages));

  const pending = official
    .filter((rec) => Boolean(rec.bocetoUrl) && !existingIds.has(`boceto-${rec.id}`))
    .slice(0, clampedLimit);

  progress = {
    running: true,
    source: 'valencia_boceto',
    processed: 0,
    total: pending.length,
    added: 0,
    lastMessage: `Indexando ${pending.length} bocetos oficiales del Ayuntamiento de València…`,
  };

  try {
    await runWithConcurrency(pending, 6, async (rec) => {
      progress.processed += 1;
      if (!rec.bocetoUrl) return;
      const buf = await fetchImageBuffer(rec.bocetoUrl);
      if (!buf) return;
      try {
        const sig = await computeVisualSignatureFromBuffer(buf);
        upsertReferenceImage({
          id: `boceto-${rec.id}`,
          source: 'valencia_boceto',
          title: `${rec.commission}${rec.motto ? ` — «${rec.motto}»` : ''}`,
          year: rec.year,
          commission: rec.commission,
          artist: rec.artist,
          motto: rec.motto,
          category: rec.category,
          section: rec.section,
          pageUrl: rec.bocetoUrl,
          thumbUrl: rec.bocetoUrl,
          lat: rec.lat,
          lng: rec.lng,
          visualSignature: sig,
        });
        progress.added += 1;
      } catch {
        // Ignore broken boceto image
      }
    });

    const stats = getDatabaseStats();
    progress.lastMessage = `Bocetos oficiales indexados: +${progress.added} imágenes nuevas (total referencias: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

interface FlickrFeedItem {
  title?: string;
  link?: string;
  media?: { m?: string };
  date_taken?: string;
  description?: string;
  tags?: string;
}

/**
 * Indexes real Fallas de València photographs from Flickr's free public JSON feeds (no API key).
 */
export async function indexFlickrFallas(maxNewImages = 150): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('flickr');
  const clampedLimit = Math.max(10, Math.min(600, maxNewImages));

  progress = {
    running: true,
    source: 'flickr',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Consultando bancos públicos de fotos de Fallas en Flickr…',
  };

  try {
    interface FlickrCandidate {
      id: string;
      title: string;
      year: number | null;
      commission: string | null;
      category: FallaCategory;
      pageUrl: string;
      thumbUrl: string;
    }

    const candidates: FlickrCandidate[] = [];
    const seenIds = new Set<string>(existingIds);

    for (const tags of FLICKR_TAG_QUERIES) {
      if (candidates.length >= clampedLimit) break;
      try {
        const url = `https://www.flickr.com/services/feeds/photos_public.gne?format=json&nojsoncallback=1&tags=${encodeURIComponent(tags)}`;
        const res = await fetch(url, {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) continue;
        const json = (await res.json()) as { items?: FlickrFeedItem[] };

        for (const item of json.items ?? []) {
          if (candidates.length >= clampedLimit) break;
          const thumbUrl = item.media?.m?.trim();
          const pageUrl = item.link?.trim();
          if (!thumbUrl || !pageUrl) continue;

          const idMatch = pageUrl.match(/\/photos\/[^/]+\/(\d+)/);
          const id = `flickr-${idMatch?.[1] ?? Buffer.from(pageUrl).toString('base64').slice(0, 16)}`;
          if (seenIds.has(id)) continue;

          const title = (item.title ?? '').trim() || 'Falla de València (Flickr)';
          const desc = stripHtml(item.description);
          const allText = `${title} ${desc} ${item.tags ?? ''}`;
          if (SKIP_TITLE_PATTERNS.some((re) => re.test(allText))) continue;

          const year =
            extractYearFromText(title) ??
            extractYearFromText(item.tags ?? '') ??
            extractYearFromText(item.date_taken ?? '');

          const commission = inferCommissionFromTitle(title, `${desc} ${item.tags ?? ''}`, null, null, null);

          seenIds.add(id);
          candidates.push({
            id,
            title,
            year,
            commission,
            category: detectCategoryFromText(allText),
            pageUrl,
            thumbUrl,
          });
        }
      } catch {
        continue;
      }
    }

    progress.total = candidates.length;
    progress.lastMessage = `Calculando firmas visuales de ${candidates.length} fotografías de Flickr…`;

    await runWithConcurrency(candidates, 5, async (item) => {
      progress.processed += 1;
      const buf = await fetchImageBuffer(item.thumbUrl);
      if (!buf) return;
      try {
        const sig = await computeVisualSignatureFromBuffer(buf);
        upsertReferenceImage({
          id: item.id,
          source: 'flickr',
          title: item.title,
          year: item.year,
          commission: item.commission,
          artist: null,
          motto: null,
          category: item.category,
          section: null,
          pageUrl: item.pageUrl,
          thumbUrl: item.thumbUrl,
          lat: null,
          lng: null,
          visualSignature: sig,
        });
        progress.added += 1;
      } catch {
        // Ignore undecodable image
      }
    });

    const stats = getDatabaseStats();
    progress.lastMessage = `Flickr indexado: +${progress.added} fotografías nuevas (total referencias: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

interface FlickrRestPhoto {
  id: string;
  owner: string;
  title?: string;
  url_m?: string;
  url_n?: string;
  datetaken?: string;
  tags?: string;
  latitude?: string | number;
  longitude?: string | number;
  description?: { _content?: string };
}

/**
 * Full official Flickr API indexer (requires free non-commercial FLICKR_API_KEY):
 * Paginates across València geo-bounded Fallas photos from 2005–2026, extracting GPS coordinates
 * to auto-link each photo to its exact official Open Data València commission!
 * Only stores lightweight visual signatures + URLs + metadata (never downloads/saves image files).
 */
export async function indexFlickrWithApiKey(
  apiKey: string,
  maxNewImages = 2000
): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('flickr');
  const clampedLimit = Math.max(20, Math.min(4000, maxNewImages));

  progress = {
    running: true,
    source: 'flickr',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Consultando API oficial de Flickr (fotos geolocalizadas de Fallas de València)…',
  };

  try {
    interface FlickrApiCandidate {
      id: string;
      title: string;
      year: number | null;
      commission: string | null;
      category: FallaCategory;
      pageUrl: string;
      thumbUrl: string;
      lat: number | null;
      lng: number | null;
    }

    const candidates: FlickrApiCandidate[] = [];
    const seenIds = new Set<string>(existingIds);

    // Search Fallas photos year-by-year inside València bounding box (-0.43,39.43,-0.32,39.51)
    const years = Array.from({ length: 22 }, (_, i) => 2026 - i); // 2026..2005
    for (const yr of years) {
      if (candidates.length >= clampedLimit) break;
      for (let page = 1; page <= 4; page++) {
        if (candidates.length >= clampedLimit) break;
        const url = new URL('https://api.flickr.com/services/rest/');
        url.searchParams.set('method', 'flickr.photos.search');
        url.searchParams.set('api_key', apiKey);
        url.searchParams.set('format', 'json');
        url.searchParams.set('nojsoncallback', '1');
        url.searchParams.set('text', 'falla valencia');
        url.searchParams.set('bbox', '-0.43,39.43,-0.32,39.51');
        url.searchParams.set('min_taken_date', `${yr}-03-10`);
        url.searchParams.set('max_taken_date', `${yr}-03-21`);
        url.searchParams.set('content_type', '1');
        url.searchParams.set('media', 'photos');
        url.searchParams.set('sort', 'relevance');
        url.searchParams.set('per_page', '100');
        url.searchParams.set('page', String(page));
        url.searchParams.set('extras', 'url_m,url_n,date_taken,geo,tags,description');

        try {
          const res = await fetch(url.toString(), {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(12000),
          });
          if (!res.ok) break;
          const json = (await res.json()) as {
            stat?: string;
            photos?: { pages?: number; photo?: FlickrRestPhoto[] };
          };
          if (json.stat !== 'ok' || !json.photos?.photo?.length) break;

          for (const ph of json.photos.photo) {
            if (candidates.length >= clampedLimit) break;
            const thumbUrl = ph.url_n || ph.url_m;
            if (!ph.id || !ph.owner || !thumbUrl) continue;

            const id = `flickr-${ph.id}`;
            if (seenIds.has(id)) continue;

            const title = (ph.title ?? '').trim() || `Falla de València ${yr}`;
            const desc = stripHtml(ph.description?._content);
            const allText = `${title} ${desc} ${ph.tags ?? ''}`;
            if (SKIP_TITLE_PATTERNS.some((re) => re.test(allText))) continue;

            const rawLat = Number(ph.latitude);
            const rawLng = Number(ph.longitude);
            const lat = Number.isFinite(rawLat) && rawLat > 39 && rawLat < 40 ? rawLat : null;
            const lng = Number.isFinite(rawLng) && rawLng > -1 && rawLng < 0 ? rawLng : null;

            const year = extractYearFromText(ph.datetaken ?? '') ?? extractYearFromText(title) ?? yr;
            const commission = inferCommissionFromTitle(title, `${desc} ${ph.tags ?? ''}`, null, lat, lng);

            seenIds.add(id);
            candidates.push({
              id,
              title,
              year,
              commission,
              category: detectCategoryFromText(allText),
              pageUrl: `https://www.flickr.com/photos/${ph.owner}/${ph.id}/`,
              thumbUrl,
              lat,
              lng,
            });
          }

          if (page >= (json.photos.pages ?? 1)) break;
        } catch {
          break;
        }
      }
    }

    progress.total = candidates.length;
    progress.lastMessage = `Calculando firmas visuales de ${candidates.length} fotos geolocalizadas de Flickr…`;

    await runWithConcurrency(
      candidates,
      6,
      async (item) => {
        progress.processed += 1;
        const buf = await fetchImageBuffer(item.thumbUrl);
        if (!buf) return;
        try {
          const sig = await computeVisualSignatureFromBuffer(buf);
          upsertReferenceImage({
            id: item.id,
            source: 'flickr',
            title: item.title,
            year: item.year,
            commission: item.commission,
            artist: null,
            motto: null,
            category: item.category,
            section: null,
            pageUrl: item.pageUrl,
            thumbUrl: item.thumbUrl,
            lat: item.lat,
            lng: item.lng,
            visualSignature: sig,
          });
          progress.added += 1;
        } catch {
          // Ignore undecodable image
        }
      },
      40
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Flickr API indexado: +${progress.added} fotografías nuevas (total referencias: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

function parseWikiTableRows(wikitext: string): string[][] {
  const rows: string[][] = [];
  const tableBlocks = wikitext.match(/\{\|[\s\S]*?\|\}/g) ?? [];

  for (const block of tableBlocks) {
    const rawRows = block.split(/\n\|-/);
    for (const rawRow of rawRows.slice(1)) {
      const lines = rawRow
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.startsWith('|') && !l.startsWith('|}'));

      if (lines.length === 0) continue;

      const cells: string[] = [];
      for (const line of lines) {
        const stripped = line.replace(/^\|+/, '');
        const parts = stripped.split('||');
        for (const p of parts) {
          // Strip optional wiki cell style prefix like `style="..." | value`
          const styleSplit = p.includes('|') && !p.includes('[[') ? p.split('|').slice(1).join('|') : p;
          cells.push(cleanWikitextCell(styleSplit));
        }
      }
      if (cells.length >= 3) {
        rows.push(cells);
      }
    }
  }
  return rows;
}

/**
 * Syncs official historical Fallas tables from Spanish Wikipedia (1887–2026):
 * - Anexo:Fallas municipales de Valencia (Plaza del Ayuntamiento, grandes e infantiles)
 * - Anexo:Fallas (Premios) (1st Prize / Sección Especial winners since 1887)
 */
export async function syncWikipediaHistoricalCatalog(): Promise<{
  stats: DatabaseStats;
  imported: number;
}> {
  const records: HistoricalFallaRecord[] = [];
  const seen = new Set<string>();

  // 1) Fallas Municipales (Plaza del Ayuntamiento)
  try {
    const muniUrl =
      'https://es.wikipedia.org/w/api.php?action=parse&page=Anexo:Fallas_municipales_de_Valencia&prop=wikitext&format=json';
    const res = await fetch(muniUrl, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) {
      const json = (await res.json()) as { parse?: { wikitext?: { '*'?: string } } };
      const wt = json.parse?.wikitext?.['*'] ?? '';
      // Split between mayores and infantiles sections if present
      const sections = wt.split(/==\s*[^=]*infantil[^=]*==/i);
      const parseMuniPart = (part: string, category: FallaCategory) => {
        for (const cells of parseWikiTableRows(part)) {
          const year = extractYearFromText(cells[0] ?? '');
          if (!year) continue;
          const motto = cells[1] || null;
          const artist = cells[2] || null;
          if (!artist && !motto) continue;
          const id = `wiki-muni-${category}-${year}`;
          if (seen.has(id)) continue;
          seen.add(id);
          records.push({
            id,
            year,
            commission: 'Plaza del Ayuntamiento (Falla Municipal)',
            artist,
            motto,
            category,
            section: 'Fuera de concurso (Falla Municipal)',
            award: null,
            sourceUrl: 'https://es.wikipedia.org/wiki/Anexo:Fallas_municipales_de_Valencia',
          });
        }
      };
      parseMuniPart(sections[0] ?? '', 'grande');
      if (sections[1]) parseMuniPart(sections[1], 'infantil');
    }
  } catch {
    // Continue with premios
  }

  // 2) Premios Sección Especial / Primeros premios (1887–2026)
  try {
    const premiosUrl =
      'https://es.wikipedia.org/w/api.php?action=parse&page=Anexo:Fallas_(Premios)&prop=wikitext&format=json';
    const res = await fetch(premiosUrl, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) {
      const json = (await res.json()) as { parse?: { wikitext?: { '*'?: string } } };
      const wt = json.parse?.wikitext?.['*'] ?? '';
      const infSplit = wt.split(/==\s*[^=]*infantil[^=]*==/i);

      const parsePremiosPart = (part: string, category: FallaCategory) => {
        for (const cells of parseWikiTableRows(part)) {
          const year = extractYearFromText(cells[0] ?? '');
          const commission = cells[1] ?? '';
          if (!year || commission.length < 3 || /suspendid|no se plant/i.test(commission)) continue;
          const artist = cells[2] || null;
          const motto = cells[3] || null;
          const id = `wiki-premio-${category}-${year}-${commission.toLowerCase().slice(0, 20)}`;
          if (seen.has(id)) continue;
          seen.add(id);
          records.push({
            id,
            year,
            commission,
            artist,
            motto,
            category,
            section: year >= 1942 ? 'Sección Especial' : 'Primer Premio',
            award: year >= 1942 ? `1º Premio Sección Especial ${year}` : `1º Premio ${year}`,
            sourceUrl: 'https://es.wikipedia.org/wiki/Anexo:Fallas_(Premios)',
          });
        }
      };

      parsePremiosPart(infSplit[0] ?? '', 'grande');
      if (infSplit[1]) parsePremiosPart(infSplit[1], 'infantil');
    }
  } catch {
    // Keep what we parsed
  }

  // 3) Valencian Wikipedia: Premis a les falles (Secció Especial + Enginy i Gràcia Grande & Infantil)
  try {
    const caPremisUrl =
      'https://ca.wikipedia.org/w/api.php?action=parse&page=Premis_a_les_falles&prop=wikitext&format=json';
    const res = await fetch(caPremisUrl, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) {
      const json = (await res.json()) as { parse?: { wikitext?: { '*'?: string } } };
      const wt = json.parse?.wikitext?.['*'] ?? '';

      // Extract Enginy i Gràcia Grande & Infantil sections (rich additional historical fallas!)
      const egGrandeMatch = wt.match(
        /===\s*Secció Especial\s*"?Enginy i Gràcia"?\s*===([\s\S]*?)(?====|$)/i
      );
      const egInfMatch = wt.match(
        /===\s*Secció Especial Infantil\s*"?Enginy i Gràcia"?\s*===([\s\S]*?)(?====|$)/i
      );

      const parseEnginyPart = (part: string, category: FallaCategory) => {
        for (const cells of parseWikiTableRows(part)) {
          const year = extractYearFromText(cells[0] ?? '');
          const commission = cells[1] ?? '';
          if (!year || commission.length < 3 || /suspendid|no se plant|sense premi/i.test(commission)) {
            continue;
          }
          const artist = cells[2] && cells[2].length >= 3 ? cells[2] : null;
          const motto = cells[3] && cells[3].length >= 2 ? cells[3] : null;
          const id = `cawiki-eg-${category}-${year}-${commission.toLowerCase().slice(0, 20)}`;
          if (seen.has(id)) continue;
          seen.add(id);
          records.push({
            id,
            year,
            commission,
            artist,
            motto,
            category,
            section: 'Secció Especial',
            award: `1r Premi Enginy i Gràcia ${year}`,
            sourceUrl: 'https://ca.wikipedia.org/wiki/Premis_a_les_falles',
          });
        }
      };

      if (egGrandeMatch?.[1]) parseEnginyPart(egGrandeMatch[1], 'grande');
      if (egInfMatch?.[1]) parseEnginyPart(egInfMatch[1], 'infantil');
    }
  } catch {
    // Keep Spanish Wikipedia records if ca.wikipedia is transiently unavailable
  }

  // 4) Valencian Wikipedia: Ninot Indultat (Grande & Infantil, 1934–2026)
  try {
    const ninotUrl =
      'https://ca.wikipedia.org/w/api.php?action=parse&page=Ninot_indultat&prop=wikitext&format=json';
    const res = await fetch(ninotUrl, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) {
      const json = (await res.json()) as { parse?: { wikitext?: { '*'?: string } } };
      const wt = json.parse?.wikitext?.['*'] ?? '';
      const infSplit = wt.split(/==\s*[^=]*infantil[^=]*==/i);

      const parseNinotPart = (part: string, category: FallaCategory) => {
        for (const cells of parseWikiTableRows(part)) {
          const year = extractYearFromText(cells[0] ?? '');
          const motto = cells[1] && cells[1].length >= 2 ? cells[1] : null;
          const artist = cells[2] && cells[2].length >= 3 ? cells[2] : null;
          const commission = cells[3] && cells[3].length >= 3 ? cells[3] : '';
          if (!year || !commission || /suspendid|no hi hagu/i.test(commission)) continue;
          const id = `cawiki-ninot-${category}-${year}-${commission.toLowerCase().slice(0, 18)}`;
          if (seen.has(id)) continue;
          seen.add(id);
          records.push({
            id,
            year,
            commission,
            artist,
            motto,
            category,
            section: null,
            award:
              category === 'infantil'
                ? `Ninot Indultat Infantil ${year}`
                : `Ninot Indultat ${year}`,
            sourceUrl: 'https://ca.wikipedia.org/wiki/Ninot_indultat',
          });
        }
      };

      parseNinotPart(infSplit[0] ?? '', 'grande');
      if (infSplit[1]) parseNinotPart(infSplit[1], 'infantil');
    }
  } catch {
    // Continue with Open Data historical archives
  }

  // 5) Official Open Data València historical archives (CC-BY 4.0) from prior years (2017, 2020/2021, 2022, 2024, 2025)
  interface OpenDataArchiveSource {
    year: number;
    category: FallaCategory;
    url: string;
    sourcePage: string;
    kind: 'array' | 'ckan' | 'geojson' | 'geojson_combined';
    overrideYear?: number;
    sectionSuffix?: string;
  }

  const openDataArchives: OpenDataArchiveSource[] = [
    {
      year: 2025,
      category: 'grande',
      url: 'https://raw.githubusercontent.com/danrodgue/FallApp/main/07.datos/raw/falles-fallas.json',
      sourcePage: 'https://valencia.opendatasoft.com/explore/dataset/falles-fallas/',
      kind: 'array',
    },
    {
      year: 2024,
      category: 'grande',
      url: 'https://raw.githubusercontent.com/ramonpardomonterde/pabloseequivoca/main/prueba/prueba/fallas_adultas.json',
      sourcePage: 'https://valencia.opendatasoft.com/explore/dataset/falles-fallas/',
      kind: 'ckan',
    },
    {
      year: 2024,
      category: 'infantil',
      url: 'https://raw.githubusercontent.com/ramonpardomonterde/pabloseequivoca/main/prueba/prueba/fallas_infantiles.json',
      sourcePage:
        'https://valencia.opendatasoft.com/explore/dataset/falles-infantils-fallas-infantiles/',
      kind: 'ckan',
    },
    {
      year: 2022,
      category: 'grande',
      url: 'https://raw.githubusercontent.com/ElliotLuque/exercise-2-javascript/master/resources/fallas.json',
      sourcePage: 'https://valencia.opendatasoft.com/explore/dataset/falles-fallas/',
      kind: 'geojson',
    },
    {
      // Official 2020 Fallas monuments postponed by COVID-19 and planted in September 2021 (Grandes + Infantiles)
      year: 2021,
      overrideYear: 2021,
      sectionSuffix: ' (Fallas 2020–2021)',
      category: 'grande',
      url: 'https://raw.githubusercontent.com/bluongov/flutter-demo-app/main/assets/valenbisiLoc.json',
      sourcePage: 'https://valencia.opendatasoft.com/explore/dataset/falles-fallas/',
      kind: 'geojson_combined',
    },
    {
      // Official 2017 Fallas monuments (Grandes + Infantiles)
      year: 2017,
      category: 'grande',
      url: 'https://raw.githubusercontent.com/Rinkamika/LaFlama/master/platforms/android/assets/www/datos/Monumentos_falleros.JSON',
      sourcePage: 'https://valencia.opendatasoft.com/explore/dataset/falles-fallas/',
      kind: 'geojson_combined',
    },
  ];

  const cleanArchiveField = (val: unknown): string | null => {
    if (typeof val !== 'string') return null;
    const s = val.replace(/\s+/g, ' ').trim();
    if (!s || s === '-' || /^no hay$/i.test(s) || /^null$/i.test(s) || /^sin /i.test(s)) {
      return null;
    }
    return s;
  };

  for (const src of openDataArchives) {
    try {
      const res = await fetch(src.url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) continue;
      const rawJson = (await res.json()) as unknown;

      let rows: Array<Record<string, unknown>> = [];
      if (src.kind === 'array' && Array.isArray(rawJson)) {
        rows = rawJson as Array<Record<string, unknown>>;
      } else if (src.kind === 'ckan' && rawJson && typeof rawJson === 'object') {
        const ckan = rawJson as { result?: { records?: Array<Record<string, unknown>> } };
        rows = Array.isArray(ckan.result?.records) ? ckan.result.records : [];
      } else if (
        (src.kind === 'geojson' || src.kind === 'geojson_combined') &&
        rawJson &&
        typeof rawJson === 'object'
      ) {
        const gj = rawJson as { features?: Array<{ properties?: Record<string, unknown> }> };
        rows = (gj.features ?? [])
          .map((f) => f.properties ?? {})
          .filter((p) => Object.keys(p).length > 0);
      }

      const pushArchiveEntry = (
        row: Record<string, unknown>,
        idx: number,
        category: FallaCategory,
        artistKey: string,
        mottoKey: string,
        sectionKey: string,
        bocetoKey: string
      ) => {
        const commission = cleanArchiveField(row.nombre);
        if (!commission) return;

        const artist = cleanArchiveField(row[artistKey]);
        const motto = cleanArchiveField(row[mottoKey]);
        const rawSection = cleanArchiveField(row[sectionKey]);
        if (!artist && !motto) return;

        const boceto = cleanArchiveField(row[bocetoKey]);
        const yearFromBoceto = boceto ? extractYearFromText(boceto) : null;
        const year = src.overrideYear ?? yearFromBoceto ?? src.year;
        const section = rawSection
          ? `${rawSection}${src.sectionSuffix ?? ''}`
          : src.sectionSuffix
            ? src.sectionSuffix.trim()
            : null;

        const rawAward = cleanArchiveField(row.Premio ?? row.premio);
        let award: string | null = null;
        if (rawAward && /^\d{1,2}$/.test(rawAward)) {
          award = rawSection
            ? `${rawAward}º Premio Sección ${rawSection} ${year}`
            : `${rawAward}º Premio ${year}`;
        }

        const rawCenso = row.id_falla ?? row.id;
        const censo =
          typeof rawCenso === 'number' && Number.isFinite(rawCenso)
            ? String(rawCenso)
            : typeof rawCenso === 'string' && /^\d+$/.test(rawCenso.trim())
              ? rawCenso.trim()
              : `idx${idx}`;
        const id = `odv-${year}-${category}-${censo}`;
        if (seen.has(id)) return;
        seen.add(id);

        records.push({
          id,
          year,
          commission,
          artist,
          motto,
          category,
          section,
          award,
          sourceUrl: src.sourcePage,
        });
      };

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (src.kind === 'geojson_combined') {
          pushArchiveEntry(row, i, 'grande', 'artista', 'lema', 'seccion', 'boceto');
          pushArchiveEntry(row, i, 'infantil', 'artista_i', 'lema_i', 'seccion_i', 'boceto_i');
        } else {
          pushArchiveEntry(row, i, src.category, 'artista', 'lema', 'seccion', 'boceto');
        }
      }
    } catch {
      // Skip unavailable archive source without failing the rest
    }
  }

  if (records.length === 0) {
    throw new Error('No se pudieron descargar los registros históricos de Wikipedia.');
  }

  const stats = replaceHistoricalFallas(records);
  return { stats, imported: records.length };
}
