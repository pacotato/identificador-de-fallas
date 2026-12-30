import {
  findNearbyOfficialFallas,
  getAllOfficialRecords,
  getDatabaseStats,
  getDb,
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
  /\bcasal\s+falla\b/i,
  /\bnootka\s+fault\b/i,
  /\bsierra\s+del\s+camorro\b/i,
  /\briding\s+the\s+fault\b/i,
  /\bgeological\s+fault\b/i,
  /\bfault\s+line\b/i,
  /\bsan\s+andreas\s+fault\b/i,
  /\banticlinal\b/i,
  /\bcabalgamiento\b/i,
  /\b(?:normal|reverse|thrust|strike-slip)\s+fault\b/i,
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
    // Prioritize Falles Infantils categories first so infantiles are well-represented!
    { title: 'Category:Falles_infantils', year: null, commissionHint: null },
    { title: 'Category:Falles_infantils_2025', year: 2025, commissionHint: null },
    { title: 'Category:Falles_infantils_2019', year: 2019, commissionHint: null },
    {
      title: "Category:Falla_de_l'Ajuntament",
      year: null,
      commissionHint: "Plaça de l'Ajuntament (Falla Municipal)",
    },
  ];

  // Include subcategories of Falles infantils
  const infSubs = await fetchSubcategories('Category:Falles_infantils', 50);
  for (const s of infSubs) {
    if (SKIP_SUBCAT_PATTERNS.some((re) => re.test(s))) continue;
    queue.push({
      title: s,
      year: extractYearFromText(s),
      commissionHint: extractCommissionFromSubcat(s),
    });
  }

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

  // Deep scan: discover ALL individual "Category:Falla <Commission>" (~1,200) and "Category:Falles <Year>" (~166)
  // that are not linked under Falles_de_València_by_year (includes 1944, 1956, 1991, 1995, 2001, 2002 & 2025 commission folders!)
  const WM_SKIP_NON_VALENCIA_CAT =
    /chambas|surname|festival|manuel de falla|de falla\b|torrevieja|elda|d[eé]nia|gandia|burriana|borriana|sueca|alzir|torrent|sagunt|x[aà]tiva|benidorm|cullera|alacant|alicant|carcaixent|ontinyent|paterna|mislata|quart|manises|aldaia|catarroja|picassent|paiporta|sedav[ií]|alfafar|benet[uú]sser|massanassa|albal|silla|almussafes|picanya|alaqu[aà]s|xirivella|burjassot|godella|rocafort|moncada|alboraia|alboraya|tavernes|meliana|foios|puig|pu[cç]ol|ll[ií]ria|b[eé]tera|carlet|algemes[ií]|benicarl[oó]|vinar[oò]s|utiel|requena|bu[nñ]ol|xest|cheste|chiva|tur[ií]s|rib[ae]-roja|la pobla|cullera|oliva|pego|calp/i;

  for (const prefix of ['Falles ', 'Falla ', 'Plantà ']) {
    let accontinue = '';
    for (let page = 0; page < 5; page++) {
      try {
        const u = new URL('https://commons.wikimedia.org/w/api.php');
        u.searchParams.set('action', 'query');
        u.searchParams.set('list', 'allcategories');
        u.searchParams.set('acprefix', prefix);
        u.searchParams.set('aclimit', '500');
        u.searchParams.set('format', 'json');
        if (accontinue) u.searchParams.set('accontinue', accontinue);
        const r = await fetch(u.toString(), {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) break;
        const j = (await r.json()) as {
          query?: { allcategories?: Array<{ '*': string }> };
          continue?: { accontinue?: string };
        };
        for (const entry of j.query?.allcategories ?? []) {
          const name = entry['*'];
          if (!name) continue;
          if (WM_SKIP_NON_VALENCIA_CAT.test(name)) continue;
          if (SKIP_SUBCAT_PATTERNS.some((re) => re.test(name))) continue;
          const catTitle = `Category:${name}`;
          queue.push({
            title: catTitle,
            year: extractYearFromText(name),
            commissionHint:
              prefix === 'Falla ' || /^Plant[àa]\s+Falla\b/i.test(name)
                ? extractCommissionFromSubcat(catTitle.replace(/^Category:Plant[àa]\s+/i, 'Category:'))
                : null,
          });
        }
        accontinue = j.continue?.accontinue ?? '';
        if (!accontinue) break;
      } catch {
        break;
      }
    }
  }

  queue.push(
    { title: 'Category:Ninot_Indultat', year: null, commissionHint: null },
    { title: 'Category:Ninot_indultat', year: null, commissionHint: null },
    { title: 'Category:Museu_Faller_de_València', year: null, commissionHint: null },
    { title: 'Category:Fallas_de_Valencia', year: null, commissionHint: null },
    { title: 'Category:Falles_del_Botànic', year: null, commissionHint: null },
    { title: 'Category:Falles_del_Carme', year: null, commissionHint: null },
    { title: 'Category:Ninots', year: null, commissionHint: null },
    { title: 'Category:Ninots_Fallers', year: null, commissionHint: null },
    { title: 'Category:Comissió_fallera_Rubén_Vela-Doctor_Waksman', year: null, commissionHint: 'Rubén Vela - Doctor Waksman' }
  );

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

/**
 * 100% Free Creative Commons Flickr archive via Openverse API (no Flickr Pro key required!).
 * Searches historical València Fallas monument photos across years and famous commissions.
 */
export async function indexOpenverseFlickrFallas(maxNewImages = 1200): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('flickr');
  const clampedLimit = Math.max(20, Math.min(3000, maxNewImages));

  progress = {
    running: true,
    source: 'flickr',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Consultando archivo Creative Commons de Flickr en Openverse…',
  };

  try {
    interface OpenverseImage {
      id?: string;
      title?: string;
      url?: string;
      thumbnail?: string;
      foreign_landing_url?: string;
      tags?: Array<{ name?: string }>;
    }

    const queries = [
      'fallas valencia',
      'falles valencia',
      'falla valencia',
      'ninot valencia',
      'fallas valencia 2025',
      'fallas valencia 2024',
      'fallas valencia 2023',
      'fallas valencia 2022',
      'fallas valencia 2021',
      'fallas valencia 2019',
      'fallas valencia 2018',
      'fallas valencia 2017',
      'fallas valencia 2016',
      'fallas valencia 2015',
      'fallas valencia 2014',
      'fallas valencia 2013',
      'fallas valencia 2012',
      'fallas valencia 2011',
      'fallas valencia 2010',
      'fallas valencia 2009',
      'fallas valencia 2008',
      'falla ayuntamiento valencia',
      'falla convento jerusalen',
      'falla na jordana',
      'falla plaza pilar valencia',
      'falla nou campanar',
      'falla cuba literato azorin',
      'falla sueca literato azorin',
      'falla ruzafa valencia',
      'falla infantil valencia',
    ];

    interface OvCandidate {
      id: string;
      title: string;
      year: number | null;
      commission: string | null;
      category: FallaCategory;
      pageUrl: string;
      thumbUrl: string;
    }

    const candidates: OvCandidate[] = [];
    const seenIds = new Set<string>(existingIds);

    for (const q of queries) {
      if (candidates.length >= clampedLimit) break;
      const queryYear = extractYearFromText(q);

      for (let page = 1; page <= 5; page++) {
        if (candidates.length >= clampedLimit) break;
        const apiUrl = new URL('https://api.openverse.org/v1/images/');
        apiUrl.searchParams.set('q', q);
        apiUrl.searchParams.set('source', 'flickr');
        apiUrl.searchParams.set('page_size', '20');
        apiUrl.searchParams.set('page', String(page));

        try {
          const res = await fetch(apiUrl.toString(), {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(12000),
          });
          if (res.status === 429) {
            await new Promise((r) => setTimeout(r, 3000));
            break;
          }
          if (!res.ok) break;
          const json = (await res.json()) as { results?: OpenverseImage[]; page_count?: number };
          const items = json.results ?? [];
          if (items.length === 0) break;

          for (const item of items) {
            if (candidates.length >= clampedLimit) break;
            const landing = item.foreign_landing_url?.trim() || '';
            const rawImgUrl = item.url?.trim() || '';
            if (!landing || !rawImgUrl) continue;

            // Extract stable Flickr photo ID so we never duplicate existing Flickr photos
            const flickrIdMatch = landing.match(/\/photos\/[^/]+\/(\d+)/);
            const id = flickrIdMatch?.[1]
              ? `flickr-${flickrIdMatch[1]}`
              : `flickr-ov-${item.id ?? rawImgUrl}`;
            if (seenIds.has(id)) continue;

            const title = (item.title ?? '').replace(/\s+/g, ' ').trim();
            const tagsStr = (item.tags ?? []).map((t) => t.name ?? '').join(' ');
            const combined = `${title} ${tagsStr}`;

            // Strict València Fallas monument filter (skip portraits, fireworks, unrelated cities)
            if (SKIP_TITLE_PATTERNS.some((re) => re.test(combined))) continue;
            if (/\bfogueres\b|\bhogueras\b|\balicante\b|\belda\b|\bbenidorm\b/i.test(combined)) {
              continue;
            }
            if (!/\bfall[ae]s?\b|\bninot\b|\bval[èe]ncia\b/i.test(combined)) continue;

            // Prefer fast medium-size Flickr static CDN thumbnail (`_n.jpg` / `_m.jpg`)
            const thumbUrl = rawImgUrl.replace(/_[bckoh]\.(jpg|jpeg)$/i, '_n.$1');
            const year = extractYearFromText(title) ?? extractYearFromText(tagsStr) ?? queryYear;
            const commission = inferCommissionFromTitle(title, tagsStr, null, null, null);

            seenIds.add(id);
            candidates.push({
              id,
              title: title || `Falla de València${year ? ` ${year}` : ''}`,
              year,
              commission,
              category: detectCategoryFromText(combined),
              pageUrl: landing,
              thumbUrl,
            });
          }

          if (page >= (json.page_count ?? 1)) break;
          await new Promise((r) => setTimeout(r, 200));
        } catch {
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 150));
    }

    progress.total = candidates.length;
    progress.lastMessage = `Calculando firmas visuales de ${candidates.length} fotos CC de Flickr (Openverse)…`;

    await runWithConcurrency(
      candidates,
      5,
      async (item) => {
        const buf = await fetchImageBuffer(item.thumbUrl);
        progress.processed += 1;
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
          // Skip undecodable image
        }
      },
      70
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Openverse Flickr indexado: +${progress.added} fotos nuevas (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Deep Wikimedia Commons File-namespace search (`srnamespace=6`) to capture thousands of
 * real Fallas monument photos uploaded outside the `Falles_de_València_by_year` category tree.
 */
export async function indexWikimediaCommonsDeepSearch(maxNewImages = 1500): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('wikimedia');
  const clampedLimit = Math.max(20, Math.min(3500, maxNewImages));

  progress = {
    running: true,
    source: 'wikimedia',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Buscando fotos adicionales de Fallas en todo Wikimedia Commons…',
  };

  try {
    const queries = [
      '"Fallas" Valencia',
      '"Falla infantil"',
      'Fallas Valencia 2025',
      'Fallas Valencia 2024',
      'Fallas Valencia 2023',
      'Fallas Valencia 2022',
      'Fallas Valencia 2019',
      'Fallas Valencia 2018',
      'Fallas Valencia 2017',
      'Fallas Valencia 2016',
      'Fallas Valencia 2015',
      'Fallas Valencia 2014',
      'Fallas Valencia 2013',
      'Fallas Valencia 2012',
      'Fallas Valencia 2011',
      'Fallas Valencia 2010',
      'Fallas Valencia 2009',
      'Fallas Valencia 2008',
      'Fallas Valencia 2007',
      'Fallas Valencia 2006',
      'Fallas Valencia 2005',
      'Fallas Valencia 1990',
      'Fallas Valencia 1980',
      'Falla Valencia',
      'Falles València',
      'Ninot indultat',
      'Falla Plaza del Ayuntamiento',
      'Falla Convento Jerusalén',
      'Falla Na Jordana',
      'Falla Plaza del Pilar',
      'Falla Nou Campanar',
      'Falla Cuba Literato Azorín',
      'Falla Sueca Literato Azorín',
      'Falla Almirante Cadarso',
      'Falla Exposición Micer Mascó',
      'Falla Reino de Valencia',
      'Falla Antiga de Campanar',
      'Falla Mercat Central',
    ];

    interface WmDeepCandidate {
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

    const candidates: WmDeepCandidate[] = [];
    const seenIds = new Set<string>(existingIds);

    for (const q of queries) {
      if (candidates.length >= clampedLimit) break;

      let sroffset = 0;
      for (let pageIdx = 0; pageIdx < 16; pageIdx++) {
        if (candidates.length >= clampedLimit) break;

        const apiUrl = new URL('https://commons.wikimedia.org/w/api.php');
        apiUrl.searchParams.set('action', 'query');
        apiUrl.searchParams.set('generator', 'search');
        apiUrl.searchParams.set('gsrsearch', q);
        apiUrl.searchParams.set('gsrnamespace', '6');
        apiUrl.searchParams.set('gsrlimit', '50');
        apiUrl.searchParams.set('gsroffset', String(sroffset));
        apiUrl.searchParams.set('prop', 'imageinfo');
        apiUrl.searchParams.set('iiprop', 'url|mime|extmetadata');
        apiUrl.searchParams.set('iiurlwidth', '256');
        apiUrl.searchParams.set('format', 'json');

        let pages: WikimediaPage[] = [];
        let nextOffset: number | undefined;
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
            continue?: { gsroffset?: number };
            query?: { pages?: Record<string, WikimediaPage> };
          };
          pages = Object.values(data.query?.pages ?? {});
          nextOffset = data.continue?.gsroffset;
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
          const combined = `${title} ${desc}`;
          if (SKIP_TITLE_PATTERNS.some((re) => re.test(combined))) continue;
          if (/\bfogueres\b|\bhogueras\b|\balicante\b|\balacant\b|\bcaracas\b|\bvenezuela\b/i.test(combined)) {
            continue;
          }
          // Must actually reference a falla or ninot (not random Valencia buildings!)
          if (!/\bfall[ae]s?\b|\bninot\b/i.test(combined)) continue;

          const rawLat = Number(ii.extmetadata?.GPSLatitude?.value);
          const rawLng = Number(ii.extmetadata?.GPSLongitude?.value);
          const lat = Number.isFinite(rawLat) && rawLat > 38 && rawLat < 41 ? rawLat : null;
          const lng = Number.isFinite(rawLng) && rawLng > -2 && rawLng < 1 ? rawLng : null;

          const dateYear = extractYearFromText(ii.extmetadata?.DateTimeOriginal?.value ?? '');
          const year = extractYearFromText(title) ?? dateYear;
          const commission = inferCommissionFromTitle(title, desc, null, lat, lng);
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

        if (typeof nextOffset !== 'number') break;
        sroffset = nextOffset;
        await new Promise((r) => setTimeout(r, 80));
      }
      await new Promise((r) => setTimeout(r, 60));
    }

    progress.total = candidates.length;
    progress.lastMessage = `Calculando firmas visuales de ${candidates.length} fotos adicionales de Wikimedia Commons…`;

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
    progress.lastMessage = `Wikimedia búsqueda profunda: +${progress.added} fotos nuevas (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&#8211;/g, '–')
    .replace(/&#8212;/g, '—')
    .replace(/&#8216;|&#8217;/g, "'")
    .replace(/&#8220;|&#8221;/g, '"')
    .replace(/&laquo;|&raquo;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseCendraPostMetadata(title: string, postDate: string): {
  commission: string | null;
  artist: string | null;
  year: number | null;
  category: FallaCategory;
} {
  const year = extractYearFromText(title) ?? extractYearFromText(postDate);
  const category = detectCategoryFromText(title);

  let commission: string | null = null;
  let artist: string | null = null;

  // Common Cendra pattern: "La Falla X presenta los bocetos de Y para 2027"
  const m1 = title.match(
    /(?:la\s+)?falla\s+(?:infantil\s+)?([^:,–—]+?)\s+(?:presenta|muestra|desvela|enseña|planta|apuesta|confía|renueva|ficha)\b/i
  );
  if (m1?.[1] && m1[1].trim().length >= 4) {
    commission = m1[1].trim();
  }

  // Pattern: "Boceto Falla X 2023 (Artista)" or "Falla X 2018 - Artista"
  if (!commission) {
    const m2 = title.match(
      /(?:bocetos?\s+(?:de\s+)?(?:la\s+)?)?falla\s+(?:infantil\s+)?([A-ZÁÉÍÓÚÀÈÌÒÙÑ][^.,:;(|]{3,60})/i
    );
    if (m2?.[1]) {
      commission = m2[1]
        .replace(/\b(20\d{2}|19\d{2}|para\s+20\d{2}|en\s+20\d{2}|de\s+val[èe]ncia)\b/gi, '')
        .replace(/\s+[-–—]\s*$/, '')
        .trim();
      if (commission.length < 4) commission = null;
    }
  }

  // Extract artist from "bocetos de <Artist> para 20XX" or "de <Artist> para la Falla"
  const a1 = title.match(
    /(?:bocetos?|falla|monumento|proyecto)\s+(?:infantil\s+)?de\s+([A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚáéíóúñÑçÇ\s.&'-]{3,55}?)(?:\s+(?:para|en|y\s+la|en\s+la|,|\(|20\d{2})|$)/
  );
  if (a1?.[1]) {
    const cand = a1[1].trim();
    if (!/^(?:la\s+falla|las\s+fallas|val[èe]ncia|secci[oó]n|especial|20\d{2})/i.test(cand)) {
      artist = cand;
    }
  }

  return { commission, artist, year, category };
}

function extractBestCendraImageUrl(contentHtml: string): string | null {
  if (!contentHtml) return null;
  const matches = contentHtml.match(/https?:\/\/(?:www\.)?cendradigital\.com\/wp-content\/uploads\/[^"'\s<>]+\.(?:jpe?g|png|webp)/gi);
  if (!matches || matches.length === 0) return null;

  const filtered = matches.filter(
    (u) => !/logo|banner|avatar|icon|cartel-generico|whatsapp|facebook|twitter|instagram/i.test(u)
  );
  if (filtered.length === 0) return null;

  // Prefer a fast medium thumbnail (-300x... or -575x...) or fall back to original
  const medium = filtered.find((u) => /-\d{3}x\d{2,3}\.(?:jpe?g|png|webp)$/i.test(u));
  return medium ?? filtered[0];
}

const OTHER_TOWN_SKIP_REGEX =
  /\bfoguer[ae]s?\b|\bhoguer[ae]s?\b|\balicante\b|\balacant\b|\belda\b|\btorrent\b|\bgandia\b|\balzira\b|\bd[eé]nia\b|\bx[aà]tiva\b|\bburriana\b|\bsagunt|\bcarcaixent\b|\bcullera\b|\bbenicarl[oó]\b|\bpaterna\b|\bmislata\b|\baldaia\b|\bmanises\b|\bpicassent\b|\bcatarroja\b|\bpaiporta\b|\bsilla\b|\bb[eé]tera\b|\bll[ií]ria\b|\balgemes[ií]\b|\bontinyent\b|\bsan vicente del raspeig\b|\btorrevieja\b/i;

/**
 * Indexes real València Plantà photos and official bocetos from Cendra Digital's public WordPress REST API.
 * Uses lightweight `_fields=id,date,link,title,content` (no heavy `_embed` SQL join) and strictly skips
 * Fogueres (Alicante), other towns, and non-monument news posts.
 */
export async function indexCendraDigitalFallas(maxNewImages = 2500): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('cendra');
  const clampedLimit = Math.max(20, Math.min(10000, maxNewImages));

  progress = {
    running: true,
    source: 'cendra',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Consultando archivo público de fotos y bocetos de Cendra Digital…',
  };

  try {
    // Prioritize real Plantà / Fotos Fallas categories first, then Bocetos & full year archives (2010–2027)!
    const categoryTargets: Array<{ id: number; label: string; maxPages: number; requireFallaWord?: boolean }> = [
      { id: 186, label: 'Fotos', maxPages: 12 },
      { id: 269, label: 'Fotos 2', maxPages: 12 },
      { id: 305, label: 'Fotos 2018', maxPages: 6 },
      { id: 295, label: 'Fotos 2017', maxPages: 6 },
      { id: 267, label: 'Fotos 2015', maxPages: 7 },
      { id: 262, label: 'Fotos 2014', maxPages: 6 },
      { id: 247, label: 'Fotos 2013', maxPages: 6 },
      { id: 207, label: 'Fotos Fallas', maxPages: 5 },
      { id: 206, label: 'Plantà 2011', maxPages: 5 },
      { id: 229, label: 'Plantà 2012', maxPages: 5 },
      { id: 245, label: 'Plantà 2013', maxPages: 5 },
      { id: 261, label: 'Plantà 2014', maxPages: 5 },
      // Recent 2024–2027 posts (bocetos + plantà, grandes & infantiles) in Actualidad
      { id: 1, label: 'Actualidad reciente', maxPages: 55, requireFallaWord: true },
      // Full Fallas by year categories (València monuments & bocetos 2010–2025, Grandes & Infantiles)
      { id: 332, label: 'Bocetos 2025', maxPages: 5 },
      { id: 330, label: 'Bocetos 2023', maxPages: 14 },
      { id: 308, label: 'Fallas 2023', maxPages: 40, requireFallaWord: true },
      { id: 303, label: 'Bocetos 2018', maxPages: 18 },
      { id: 301, label: 'Fallas 2018', maxPages: 36, requireFallaWord: true },
      { id: 292, label: 'Fallas 2017', maxPages: 35, requireFallaWord: true },
      { id: 284, label: 'Bocetos 2016', maxPages: 16 },
      { id: 274, label: 'Fallas 2016', maxPages: 32, requireFallaWord: true },
      { id: 263, label: 'Fallas 2015', maxPages: 35, requireFallaWord: true },
      { id: 249, label: 'Fallas 2014', maxPages: 38, requireFallaWord: true },
      { id: 230, label: 'Fallas 2013', maxPages: 45, requireFallaWord: true },
      { id: 208, label: 'Fallas 2012', maxPages: 45, requireFallaWord: true },
      { id: 177, label: 'Fallas 2011', maxPages: 42, requireFallaWord: true },
      { id: 16, label: 'Fallas 2010', maxPages: 10, requireFallaWord: true },
      { id: 281, label: 'Fallas', maxPages: 14, requireFallaWord: true },
      { id: 294, label: 'Bocetos', maxPages: 18 },
      { id: 264, label: 'Bocetos 2015', maxPages: 18 },
      { id: 251, label: 'Bocetos 2014', maxPages: 16 },
      { id: 233, label: 'Bocetos 2013', maxPages: 18 },
      { id: 210, label: 'Bocetos 2012', maxPages: 18 },
      { id: 179, label: 'Bocetos Fallas', maxPages: 16 },
      // Deep-scan categories missed previously (Recopilatorios, Plantà, Fotos Fallas, Artistas, Fallas 2019)
      { id: 325, label: 'Fallas 2019', maxPages: 4, requireFallaWord: true },
      { id: 268, label: '1-Plantà', maxPages: 4 },
      { id: 279, label: 'Plantà', maxPages: 4 },
      { id: 222, label: 'Fotos Fallas', maxPages: 4 },
      { id: 221, label: 'Bocetos extra', maxPages: 4 },
      { id: 191, label: 'Recopilatorio', maxPages: 28, requireFallaWord: true },
      { id: 132, label: 'Artistas', maxPages: 28, requireFallaWord: true },
      { id: 302, label: 'Artistas 2', maxPages: 14, requireFallaWord: true },
      { id: 293, label: 'Artistas 3', maxPages: 12, requireFallaWord: true },
    ];

    interface CendraPost {
      id?: number;
      date?: string;
      link?: string;
      title?: { rendered?: string };
      content?: { rendered?: string };
    }

    interface CendraCandidate {
      id: string;
      title: string;
      year: number | null;
      commission: string | null;
      artist: string | null;
      category: FallaCategory;
      pageUrl: string;
      thumbUrl: string;
    }

    const candidates: CendraCandidate[] = [];
    const seenIds = new Set<string>(existingIds);

    for (const cat of categoryTargets) {
      if (candidates.length >= clampedLimit) break;

      for (let page = 1; page <= cat.maxPages; page++) {
        if (candidates.length >= clampedLimit) break;

        const apiUrl = new URL('https://www.cendradigital.com/wp-json/wp/v2/posts');
        apiUrl.searchParams.set('categories', String(cat.id));
        apiUrl.searchParams.set('per_page', '25');
        apiUrl.searchParams.set('page', String(page));
        apiUrl.searchParams.set('_fields', 'id,date,link,title,content');

        try {
          const res = await fetch(apiUrl.toString(), {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(15000),
          });
          if (!res.ok) break;
          const posts = (await res.json()) as CendraPost[];
          if (!Array.isArray(posts) || posts.length === 0) break;

          for (const post of posts) {
            if (candidates.length >= clampedLimit) break;
            if (!post.id || !post.link) continue;

            const id = `cendra-${post.id}`;
            if (seenIds.has(id)) continue;

            const title = decodeHtmlEntities(post.title?.rendered ?? '');
            if (!title) continue;

            if (OTHER_TOWN_SKIP_REGEX.test(title)) continue;
            if (SKIP_TITLE_PATTERNS.some((re) => re.test(title))) continue;
            if (/\bfichaje|\brenueva|\brenovaci[oó]n|\bcontrataci[oó]n|\bpresidente\b|\bfallera mayor\b|\bexaltaci[oó]n\b|\bnombramiento\b|\bpremio\s+de\s+teatro\b|\bloto\b|\bloter[ií]a\b|\bpodcast\b|\bentrevista\b/i.test(title)) {
              continue;
            }
            if (cat.requireFallaWord && !/\bfalla\b|\bboceto\b|\bplant[àa]\b|\bninot\b/i.test(title)) {
              continue;
            }

            const thumbUrl = extractBestCendraImageUrl(post.content?.rendered ?? '');
            if (!thumbUrl) continue;

            const parsed = parseCendraPostMetadata(title, post.date ?? '');
            seenIds.add(id);
            candidates.push({
              id,
              title,
              year: parsed.year,
              commission: parsed.commission,
              artist: parsed.artist,
              category: parsed.category,
              pageUrl: post.link,
              thumbUrl,
            });
          }

          if (posts.length < 25) break;
          await new Promise((r) => setTimeout(r, 140));
        } catch {
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    progress.total = candidates.length;
    progress.lastMessage = `Calculando firmas visuales de ${candidates.length} imágenes de Cendra Digital…`;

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
            source: 'cendra',
            title: item.title,
            year: item.year,
            commission: item.commission,
            artist: item.artist,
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
          // Skip undecodable image
        }
      },
      90
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Cendra Digital indexado: +${progress.added} imágenes nuevas (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

function extractBestDistritoImageUrl(contentHtml: string): string | null {
  if (!contentHtml) return null;
  const matches = contentHtml.match(
    /https?:\/\/(?:www\.)?distritofallas\.com\/wp-content\/uploads\/[^"'\s<>]+\.(?:jpe?g|png|webp)/gi
  );
  if (!matches || matches.length === 0) return null;
  const filtered = matches.filter(
    (u) => !/logo|banner|avatar|icon|cartel|fallera-mayor|presidente/i.test(u)
  );
  if (filtered.length === 0) return null;
  const medium = filtered.find((u) => /-\d{3}x\d{2,3}\.(?:jpe?g|png|webp)$/i.test(u));
  return medium ?? filtered[0];
}

/**
 * Indexes València Fallas monument photos and sketches from Distrito Fallas (`Fallas y sus artistas`, category 107).
 */
export async function indexDistritoFallas(maxNewImages = 800): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('distritofallas');
  const clampedLimit = Math.max(20, Math.min(5000, maxNewImages));

  progress = {
    running: true,
    source: 'distritofallas',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Consultando archivo de monumentos de Distrito Fallas…',
  };

  try {
    interface DistritoPost {
      id?: number;
      date?: string;
      link?: string;
      title?: { rendered?: string };
      content?: { rendered?: string };
    }

    interface DistritoCandidate {
      id: string;
      title: string;
      year: number | null;
      commission: string | null;
      artist: string | null;
      category: FallaCategory;
      pageUrl: string;
      thumbUrl: string;
    }

    const candidates: DistritoCandidate[] = [];
    const seenIds = new Set<string>(existingIds);

    for (let page = 1; page <= 112; page++) {
      if (candidates.length >= clampedLimit) break;

      const apiUrl = new URL('https://www.distritofallas.com/wp-json/wp/v2/posts');
      apiUrl.searchParams.set('categories', '107'); // Fallas y sus artistas (2,726 posts)
      apiUrl.searchParams.set('per_page', '25');
      apiUrl.searchParams.set('page', String(page));
      apiUrl.searchParams.set('_fields', 'id,date,link,title,content');

      try {
        const res = await fetch(apiUrl.toString(), {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) break;
        const posts = (await res.json()) as DistritoPost[];
        if (!Array.isArray(posts) || posts.length === 0) break;

        for (const post of posts) {
          if (candidates.length >= clampedLimit) break;
          if (!post.id || !post.link) continue;

          const id = `df-${post.id}`;
          if (seenIds.has(id)) continue;

          const title = decodeHtmlEntities(post.title?.rendered ?? '');
          if (!title) continue;

          if (OTHER_TOWN_SKIP_REGEX.test(title)) continue;
          if (SKIP_TITLE_PATTERNS.some((re) => re.test(title))) continue;
          if (
            /\bpol[ií]tic|\bconcejal|\balcalde|\bpresidente|\bfallera mayor|\bexaltaci|\bcurso\b|\bcongreso\b|\bsubvenci|\bpresupuesto\b|\bfallece|\bmuere|\bpremio\s+de\s+teatro|\bloter[ií]a/i.test(
              title
            )
          ) {
            continue;
          }

          const thumbUrl = extractBestDistritoImageUrl(post.content?.rendered ?? '');
          if (!thumbUrl) continue;

          const parsed = parseCendraPostMetadata(title, post.date ?? '');
          seenIds.add(id);
          candidates.push({
            id,
            title,
            year: parsed.year,
            commission: parsed.commission,
            artist: parsed.artist,
            category: parsed.category,
            pageUrl: post.link,
            thumbUrl,
          });
        }

        if (posts.length < 25) break;
        await new Promise((r) => setTimeout(r, 150));
      } catch {
        break;
      }
    }

    progress.total = candidates.length;
    progress.lastMessage = `Calculando firmas visuales de ${candidates.length} imágenes de Distrito Fallas…`;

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
            source: 'distritofallas',
            title: item.title,
            year: item.year,
            commission: item.commission,
            artist: item.artist,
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
          // Skip undecodable image
        }
      },
      90
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Distrito Fallas indexado: +${progress.added} imágenes nuevas (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

function toTitleCaseSpanish(raw: string): string {
  const lowerWords = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'i', 'en', 'a', 'd', 'l']);
  return raw
    .toLowerCase()
    .split(/\s+/)
    .map((word, idx) => {
      if (!word) return '';
      if (idx > 0 && lowerWords.has(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ')
    .trim();
}

/**
 * Indexes real monument photographs and rich structured Schema.org JSON-LD metadata
 * (commission, artist, motto, year, real photo .webp) from BDFallas (21,202 monument pages, robots Allow: /).
 * Uses even striding across the sitemap so all commissions A–Z and decades are covered evenly.
 */
export async function indexBDFallas(maxNewImages = 2000): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('bdfallas');
  const clampedLimit = Math.max(20, Math.min(25000, maxNewImages));

  progress = {
    running: true,
    source: 'bdfallas',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Descargando índice público de monumentos de BDFallas…',
  };

  try {
    const smRes = await fetch('https://www.bdfallas.com/sitemap.xml', {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(20000),
    });
    if (!smRes.ok) {
      throw new Error(`BDFallas sitemap HTTP ${smRes.status}`);
    }
    const smXml = await smRes.text();
    const allFallaUrls = Array.from(
      smXml.matchAll(/<loc>(https:\/\/www\.bdfallas\.com\/falla\/[^<]+)<\/loc>/g),
      (m) => m[1]
    );

    // Filter out already-indexed BDFallas IDs
    const pendingUrls = allFallaUrls.filter((u) => {
      const idMatch = u.match(/\/(\d+)\/?$/);
      if (!idMatch) return false;
      return !existingIds.has(`bdf-${idMatch[1]}`);
    });

    // Even stride across the full A-Z sitemap so every commission & decade gets broad representation
    const selectedUrls: string[] = [];
    if (pendingUrls.length <= clampedLimit) {
      selectedUrls.push(...pendingUrls);
    } else {
      const stride = pendingUrls.length / clampedLimit;
      for (let i = 0; i < clampedLimit; i++) {
        selectedUrls.push(pendingUrls[Math.floor(i * stride)]);
      }
    }

    progress.total = selectedUrls.length;
    progress.lastMessage = `Indexando ${selectedUrls.length} fichas y fotos reales de BDFallas…`;

    await runWithConcurrency(
      selectedUrls,
      8,
      async (pageUrl) => {
        progress.processed += 1;
        const idMatch = pageUrl.match(/\/(\d+)\/?$/);
        if (!idMatch) return;
        const id = `bdf-${idMatch[1]}`;

        try {
          const res = await fetch(pageUrl, {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(12000),
          });
          if (!res.ok) return;
          const html = await res.text();

          const ldMatch = html.match(
            /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i
          );
          if (!ldMatch?.[1]) return;

          const ldJson = JSON.parse(ldMatch[1]) as {
            '@graph'?: Array<Record<string, unknown>>;
            '@type'?: string;
            name?: string;
            description?: string;
            dateCreated?: string | number;
            image?: string;
            creator?: { name?: string };
          };
          const artwork =
            (Array.isArray(ldJson['@graph'])
              ? ldJson['@graph'].find((g) => g['@type'] === 'VisualArtwork')
              : ldJson['@type'] === 'VisualArtwork'
                ? ldJson
                : null) as Record<string, unknown> | null;
          if (!artwork) return;

          const imageUrl = typeof artwork.image === 'string' ? artwork.image.trim() : '';
          if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) return;
          if (/placeholder|no-foto|sin-foto|default|logo|escudo/i.test(imageUrl)) return;

          const rawName = typeof artwork.name === 'string' ? artwork.name.trim() : '';
          if (!rawName) return;
          const commission = toTitleCaseSpanish(rawName);

          const creatorObj = artwork.creator as { name?: string } | undefined;
          const rawArtist = typeof creatorObj?.name === 'string' ? creatorObj.name.trim() : '';
          const artist =
            rawArtist && !/^desconocido$|^sin artista$/i.test(rawArtist)
              ? toTitleCaseSpanish(rawArtist)
              : null;

          // Extract exact slogan from HTML (avoids generic "Ficha de la falla de..." fallback in description)
          const sloganMatch = html.match(
            /class=["'][^"']*monument-identity-row__slogan[^"']*["'][^>]*>([\s\S]*?)<\/p>/i
          );
          const rawSlogan = sloganMatch?.[1]
            ? decodeHtmlEntities(sloganMatch[1].replace(/<[^>]+>/g, ''))
                .replace(/^[«"“]+|[»"”]+$/g, '')
                .trim()
            : '';
          const rawDesc =
            typeof artwork.description === 'string' ? artwork.description.trim() : '';
          const descCandidate =
            rawDesc && !/^ficha de la falla\b|^sin lema$/i.test(rawDesc) ? rawDesc : '';
          const motto =
            (rawSlogan && !/^sin lema$/i.test(rawSlogan) ? rawSlogan : descCandidate) || null;

          const rawYear = Number(artwork.dateCreated);
          const year = Number.isFinite(rawYear) && rawYear >= 1880 && rawYear <= 2035 ? rawYear : null;

          // Exact category detection from BDFallas primary monument identity badge ("Falla infantil" vs "Falla mayor")
          const catMatch = html.match(
            /class=["'][^"']*monument-identity-row__category[^"']*["'][^>]*>([^<]+)<\/span>/i
          );
          const isInfantil = catMatch?.[1]
            ? /infantil/i.test(catMatch[1])
            : /falla\s+infantil/i.test(html.slice(0, 5000));
          const category: FallaCategory = isInfantil ? 'infantil' : 'grande';

          const secMatch = html.match(/Secci[oó]n<\/dt>\s*<dd>([^<]+)<\/dd>/i);
          const section = secMatch?.[1] ? decodeHtmlEntities(secMatch[1]).trim() || null : null;

          const buf = await fetchImageBuffer(imageUrl);
          if (!buf) return;
          const sig = await computeVisualSignatureFromBuffer(buf);

          upsertReferenceImage({
            id,
            source: 'bdfallas',
            title: motto ? `${commission} — ${motto}` : commission,
            year,
            commission,
            artist,
            motto,
            category,
            section,
            pageUrl,
            thumbUrl: imageUrl,
            lat: null,
            lng: null,
            visualSignature: sig,
          });
          progress.added += 1;
        } catch {
          // Ignore individual parse/network failures
        }
      },
      25
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `BDFallas indexado: +${progress.added} monumentos con foto real (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Fast metadata repair pass (no image downloads!) for previously indexed BDFallas rows
 * that lacked `section` or exact `monument-identity-row__category` (`grande` vs `infantil`).
 */
export async function repairExistingBDFallasMetadata(): Promise<{
  checked: number;
  updated: number;
  infantilesFixed: number;
}> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, commission, page_url, category, section, motto
       FROM reference_images
       WHERE source = 'bdfallas' AND section IS NULL`
    )
    .all() as Array<{
    id: string;
    commission: string | null;
    page_url: string;
    category: string;
    section: string | null;
    motto: string | null;
  }>;

  let checked = 0;
  let updated = 0;
  let infantilesFixed = 0;
  const updStmt = db.prepare(
    `UPDATE reference_images SET category = ?, section = ?, motto = ?, title = ? WHERE id = ?`
  );

  await runWithConcurrency(
    rows,
    8,
    async (row) => {
      checked += 1;
      try {
        const res = await fetch(row.page_url, {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) return;
        const html = await res.text();
        const catMatch = html.match(
          /class=["'][^"']*monument-identity-row__category[^"']*["'][^>]*>([^<]+)<\/span>/i
        );
        const category: FallaCategory = catMatch?.[1] && /infantil/i.test(catMatch[1])
          ? 'infantil'
          : 'grande';
        const secMatch = html.match(/Secci[oó]n<\/dt>\s*<dd>([^<]+)<\/dd>/i);
        const section = secMatch?.[1] ? decodeHtmlEntities(secMatch[1]).trim() || null : '';
        const sloganMatch = html.match(
          /class=["'][^"']*monument-identity-row__slogan[^"']*["'][^>]*>([\s\S]*?)<\/p>/i
        );
        const rawSlogan = sloganMatch?.[1]
          ? decodeHtmlEntities(sloganMatch[1].replace(/<[^>]+>/g, ''))
              .replace(/^[«"“]+|[»"”]+$/g, '')
              .trim()
          : '';
        const cleanExistingMotto =
          row.motto && !/^ficha de la falla\b|^sin lema$/i.test(row.motto) ? row.motto : null;
        const motto = (rawSlogan && !/^sin lema$/i.test(rawSlogan) ? rawSlogan : cleanExistingMotto) || null;
        const commission = row.commission || '';
        const title = motto ? `${commission} — ${motto}` : commission;

        updStmt.run(category, section || null, motto, title, row.id);
        updated += 1;
        if (category === 'infantil' && row.category !== 'infantil') {
          infantilesFixed += 1;
        }
      } catch {
        // Ignore single page error
      }
    },
    30
  );

  return { checked, updated, infantilesFixed };
}

function extractFirstWpContentImage(contentHtml: string, domainRegex: RegExp): string | null {
  if (!contentHtml) return null;
  const matches = contentHtml.match(/https?:\/\/[^"'\s<>]+\.(?:jpe?g|png|webp)/gi);
  if (!matches || matches.length === 0) return null;
  const filtered = matches.filter(
    (u) =>
      domainRegex.test(u) &&
      !/logo|banner|avatar|icon|cartel|escudo|fallera-mayor|fmv|presidente|preseleccion|padel|futbol|pilota|teatro|baloncesto/i.test(
        u
      )
  );
  if (filtered.length === 0) return null;
  const medium = filtered.find((u) => /-\d{3}x\d{2,3}\.(?:jpe?g|png|webp)$/i.test(u));
  return medium ?? filtered[0];
}

const NON_MONUMENT_POST_TITLE_RE =
  /\bfichaje|\brenueva|\brenovaci[oó]n|\bpresidente\b|\bfallera mayor\b|\bfmv\b|\bcorte de honor\b|\bexaltaci[oó]n\b|\bnombramiento\b|\bpreselecci[oó]n|\bpreseleccionad|\bp[aá]del\b|\bf[uú]tbol\b|\bpilota\b|\bcampeonato\b|\bteatro\b|\bloter[ií]a\b|\bpodcast\b|\bentrevista\b|\bconcierto\b|\bpasodoble\b|\bgermanor\b|\bofrenda\b|\bmasclet[aà]\b|\bcrida\b|\bdespert[aà]\b|\bcabalgata\b|\bsubvenci[oó]n|\basamblea\b|\bpleno\b|\bjunta\s+central\b|\bindumentaria\b|\bpeineta\b|\btraje\b|\bfallece\b|\bmuere\b|\bp[eé]same\b|\bradio\b|\bprograma\b|\bhorario\b/i;

/**
 * Indexes monument photos, awards, and sketches from the official Junta Central Fallera website (`fallas.com`, 8,321 posts).
 */
export async function indexFallasComJcf(maxNewImages = 800): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('fallascom');
  const clampedLimit = Math.max(20, Math.min(2500, maxNewImages));

  progress = {
    running: true,
    source: 'fallascom',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Consultando archivo oficial de monumentos de Junta Central Fallera (fallas.com)…',
  };

  try {
    interface WpPost {
      id?: number;
      date?: string;
      link?: string;
      title?: { rendered?: string };
      content?: { rendered?: string };
    }
    interface JcfCandidate {
      id: string;
      title: string;
      year: number | null;
      commission: string | null;
      artist: string | null;
      category: FallaCategory;
      pageUrl: string;
      thumbUrl: string;
    }

    const candidates: JcfCandidate[] = [];
    const seenIds = new Set<string>(existingIds);

    const targets: Array<{ param: 'categories' | 'search'; value: string; maxPages: number; forceInfantil?: boolean }> = [
      { param: 'categories', value: '681', maxPages: 3 }, // Premios de Falla 2025
      { param: 'categories', value: '704', maxPages: 3 }, // Premios de Falla 2026
      { param: 'categories', value: '679', maxPages: 3, forceInfantil: true }, // Premios Infantiles 2025
      { param: 'categories', value: '702', maxPages: 3, forceInfantil: true }, // Premios Infantiles 2026
      { param: 'search', value: 'boceto', maxPages: 12 },
      { param: 'search', value: 'falla municipal', maxPages: 8 },
      { param: 'search', value: 'falla infantil', maxPages: 12 },
      { param: 'search', value: 'sección especial', maxPages: 12 },
      { param: 'search', value: 'plantà', maxPages: 12 },
      { param: 'search', value: 'ninot indultat', maxPages: 6 },
    ];

    for (const target of targets) {
      if (candidates.length >= clampedLimit) break;
      for (let page = 1; page <= target.maxPages; page++) {
        if (candidates.length >= clampedLimit) break;
        const apiUrl = new URL('https://www.fallas.com/wp-json/wp/v2/posts');
        apiUrl.searchParams.set(target.param, target.value);
        apiUrl.searchParams.set('per_page', '25');
        apiUrl.searchParams.set('page', String(page));
        apiUrl.searchParams.set('_fields', 'id,date,link,title,content');

        try {
          const res = await fetch(apiUrl.toString(), {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(15000),
          });
          if (!res.ok) break;
          const posts = (await res.json()) as WpPost[];
          if (!Array.isArray(posts) || posts.length === 0) break;

          for (const post of posts) {
            if (candidates.length >= clampedLimit) break;
            if (!post.id || !post.link) continue;
            const id = `jcf-${post.id}`;
            if (seenIds.has(id)) continue;

            const title = decodeHtmlEntities(post.title?.rendered ?? '');
            if (!title) continue;
            if (NON_MONUMENT_POST_TITLE_RE.test(title) || SKIP_TITLE_PATTERNS.some((re) => re.test(title))) {
              continue;
            }
            if (
              target.param === 'search' &&
              !/\bfalla\b|\bboceto\b|\bplant[àa]\b|\bninot\b|\bpremi/i.test(title)
            ) {
              continue;
            }

            const thumbUrl = extractFirstWpContentImage(
              post.content?.rendered ?? '',
              /fallas\.com\/wp-content\/uploads\//i
            );
            if (!thumbUrl) continue;

            const parsed = parseCendraPostMetadata(title, post.date ?? '');
            seenIds.add(id);
            candidates.push({
              id,
              title,
              year: parsed.year,
              commission: parsed.commission,
              artist: parsed.artist,
              category: target.forceInfantil ? 'infantil' : parsed.category,
              pageUrl: post.link,
              thumbUrl,
            });
          }

          if (posts.length < 25) break;
          await new Promise((r) => setTimeout(r, 120));
        } catch {
          break;
        }
      }
    }

    progress.total = candidates.length;
    progress.lastMessage = `Calculando firmas visuales de ${candidates.length} imágenes de Junta Central Fallera (fallas.com)…`;

    await runWithConcurrency(
      candidates,
      5,
      async (item) => {
        const buf = await fetchImageBuffer(item.thumbUrl);
        progress.processed += 1;
        if (!buf) return;
        try {
          const sig = await computeVisualSignatureFromBuffer(buf);
          upsertReferenceImage({
            id: item.id,
            source: 'fallascom',
            title: item.title,
            year: item.year,
            commission: item.commission,
            artist: item.artist,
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
          // Skip undecodable image
        }
      },
      60
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `JCF fallas.com indexado: +${progress.added} imágenes nuevas (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Indexes València city monument photos and sketches from Hablemos de Fallas (`hablemosdefallas.es`, 37,022 posts).
 * Strictly filters out other towns (Dénia, Torrent, Sagunto, Gandía, Bétera…) and social events.
 */
export async function indexHablemosDeFallas(maxNewImages = 1200): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('hablemosdefallas');
  const clampedLimit = Math.max(20, Math.min(3000, maxNewImages));

  progress = {
    running: true,
    source: 'hablemosdefallas',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Consultando archivo de monumentos de Hablemos de Fallas…',
  };

  try {
    interface WpPost {
      id?: number;
      date?: string;
      link?: string;
      title?: { rendered?: string };
      content?: { rendered?: string };
    }
    interface HdfCandidate {
      id: string;
      title: string;
      year: number | null;
      commission: string | null;
      artist: string | null;
      category: FallaCategory;
      pageUrl: string;
      thumbUrl: string;
    }

    const candidates: HdfCandidate[] = [];
    const seenIds = new Set<string>(existingIds);

    const targets: Array<{ param: 'categories' | 'search'; value: string; maxPages: number }> = [
      { param: 'search', value: 'boceto', maxPages: 25 },
      { param: 'search', value: 'plantà', maxPages: 18 },
      { param: 'search', value: 'falla infantil', maxPages: 20 },
      { param: 'search', value: 'sección especial', maxPages: 15 },
      { param: 'categories', value: '1110', maxPages: 28 }, // Artistas Falleros
      { param: 'categories', value: '1224', maxPages: 28 }, // Comisiones
    ];

    for (const target of targets) {
      if (candidates.length >= clampedLimit) break;
      for (let page = 1; page <= target.maxPages; page++) {
        if (candidates.length >= clampedLimit) break;
        const apiUrl = new URL('https://www.hablemosdefallas.es/wp-json/wp/v2/posts');
        apiUrl.searchParams.set(target.param, target.value);
        apiUrl.searchParams.set('per_page', '25');
        apiUrl.searchParams.set('page', String(page));
        apiUrl.searchParams.set('_fields', 'id,date,link,title,content');

        try {
          const res = await fetch(apiUrl.toString(), {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(15000),
          });
          if (!res.ok) break;
          const posts = (await res.json()) as WpPost[];
          if (!Array.isArray(posts) || posts.length === 0) break;

          for (const post of posts) {
            if (candidates.length >= clampedLimit) break;
            if (!post.id || !post.link) continue;
            const id = `hdf-${post.id}`;
            if (seenIds.has(id)) continue;

            const title = decodeHtmlEntities(post.title?.rendered ?? '');
            if (!title) continue;
            if (OTHER_TOWN_SKIP_REGEX.test(title)) continue;
            if (NON_MONUMENT_POST_TITLE_RE.test(title) || SKIP_TITLE_PATTERNS.some((re) => re.test(title))) {
              continue;
            }
            if (!/\bfalla\b|\bboceto\b|\bplant[àa]\b|\bninot\b|\besb[oó]s\b|\bmaqueta\b/i.test(title)) {
              continue;
            }

            const thumbUrl = extractFirstWpContentImage(
              post.content?.rendered ?? '',
              /hablemosdefallas\.es\/wp-content\/uploads\//i
            );
            if (!thumbUrl) continue;

            const parsed = parseCendraPostMetadata(title, post.date ?? '');
            seenIds.add(id);
            candidates.push({
              id,
              title,
              year: parsed.year,
              commission: parsed.commission,
              artist: parsed.artist,
              category: parsed.category,
              pageUrl: post.link,
              thumbUrl,
            });
          }

          if (posts.length < 25) break;
          await new Promise((r) => setTimeout(r, 120));
        } catch {
          break;
        }
      }
    }

    progress.total = candidates.length;
    progress.lastMessage = `Calculando firmas visuales de ${candidates.length} imágenes de Hablemos de Fallas…`;

    await runWithConcurrency(
      candidates,
      5,
      async (item) => {
        const buf = await fetchImageBuffer(item.thumbUrl);
        progress.processed += 1;
        if (!buf) return;
        try {
          const sig = await computeVisualSignatureFromBuffer(buf);
          upsertReferenceImage({
            id: item.id,
            source: 'hablemosdefallas',
            title: item.title,
            year: item.year,
            commission: item.commission,
            artist: item.artist,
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
          // Skip undecodable image
        }
      },
      60
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Hablemos de Fallas indexado: +${progress.added} imágenes nuevas (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Rescues Cendra Digital València Fallas posts from 2019–2026 that live inside `Actualidad`
 * beyond page 55 by querying year-by-year via `after`/`before` date ranges + `search=falla`.
 */
export async function indexCendraDigitalByYears(maxNewImages = 3500): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('cendra');
  const clampedLimit = Math.max(20, Math.min(8000, maxNewImages));

  progress = {
    running: true,
    source: 'cendra',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Rescatando archivos 2019–2026 de Cendra Digital…',
  };

  try {
    interface CendraPost {
      id?: number;
      date?: string;
      link?: string;
      title?: { rendered?: string };
      content?: { rendered?: string };
    }
    interface CendraCandidate {
      id: string;
      title: string;
      year: number | null;
      commission: string | null;
      artist: string | null;
      category: FallaCategory;
      pageUrl: string;
      thumbUrl: string;
    }

    const candidates: CendraCandidate[] = [];
    const seenIds = new Set<string>(existingIds);
    const years = [2026, 2025, 2024, 2022, 2021, 2020, 2019];

    for (const yr of years) {
      if (candidates.length >= clampedLimit) break;
      for (let page = 1; page <= 40; page++) {
        if (candidates.length >= clampedLimit) break;
        const apiUrl = new URL('https://www.cendradigital.com/wp-json/wp/v2/posts');
        apiUrl.searchParams.set('search', 'falla');
        apiUrl.searchParams.set('after', `${yr}-01-01T00:00:00`);
        apiUrl.searchParams.set('before', `${yr}-12-31T23:59:59`);
        apiUrl.searchParams.set('per_page', '25');
        apiUrl.searchParams.set('page', String(page));
        apiUrl.searchParams.set('_fields', 'id,date,link,title,content');

        try {
          const res = await fetch(apiUrl.toString(), {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(15000),
          });
          if (!res.ok) break;
          const posts = (await res.json()) as CendraPost[];
          if (!Array.isArray(posts) || posts.length === 0) break;

          for (const post of posts) {
            if (candidates.length >= clampedLimit) break;
            if (!post.id || !post.link) continue;
            const id = `cendra-${post.id}`;
            if (seenIds.has(id)) continue;

            const title = decodeHtmlEntities(post.title?.rendered ?? '');
            if (!title) continue;
            if (OTHER_TOWN_SKIP_REGEX.test(title)) continue;
            if (NON_MONUMENT_POST_TITLE_RE.test(title) || SKIP_TITLE_PATTERNS.some((re) => re.test(title))) {
              continue;
            }
            if (!/\bfalla\b|\bboceto\b|\bplant[àa]\b|\bninot\b|\besb[oó]s\b/i.test(title)) {
              continue;
            }

            const thumbUrl = extractBestCendraImageUrl(post.content?.rendered ?? '');
            if (!thumbUrl) continue;

            const parsed = parseCendraPostMetadata(title, post.date ?? '');
            seenIds.add(id);
            candidates.push({
              id,
              title,
              year: parsed.year ?? yr,
              commission: parsed.commission,
              artist: parsed.artist,
              category: parsed.category,
              pageUrl: post.link,
              thumbUrl,
            });
          }

          if (posts.length < 25) break;
          await new Promise((r) => setTimeout(r, 120));
        } catch {
          break;
        }
      }
    }

    progress.total = candidates.length;
    progress.lastMessage = `Calculando firmas visuales de ${candidates.length} imágenes 2019–2026 de Cendra Digital…`;

    await runWithConcurrency(
      candidates,
      5,
      async (item) => {
        const buf = await fetchImageBuffer(item.thumbUrl);
        progress.processed += 1;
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
          // Skip undecodable image
        }
      },
      60
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Cendra Digital 2019–2026 indexado: +${progress.added} imágenes nuevas (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

function parseTotFallesMonumentBlock(
  infoHtml: string,
  detailHtml: string
): {
  artist: string | null;
  motto: string | null;
  section: string | null;
  imageUrl: string | null;
} {
  const artistMatch = infoHtml.match(/class=['"]artista_falla['"][^>]*>([^<]+)</i);
  const artist = artistMatch?.[1] ? decodeHtmlEntities(artistMatch[1]).trim() || null : null;

  const mottoMatch = infoHtml.match(/&laquo;\s*<i>([\s\S]*?)<\/i>\s*&raquo;|«\s*<i>([\s\S]*?)<\/i>\s*»/i);
  const rawMotto = mottoMatch?.[1] || mottoMatch?.[2] || '';
  const motto = rawMotto
    ? decodeHtmlEntities(rawMotto.replace(/<[^>]+>/g, '')).trim() || null
    : null;

  const secMatch = infoHtml.match(/\[([^\]|]+)/);
  const section = secMatch?.[1]
    ? decodeHtmlEntities(secMatch[1]).replace(/\s+/g, ' ').trim() || null
    : null;

  const imgMatch = detailHtml.match(
    /(?:\.\/)?(gestor\/ejercicios\/principales\/[^"'\s<>]+\.(?:jpe?g|png|webp))/i
  );
  const imageUrl = imgMatch?.[1]
    ? encodeURI(`https://www.totfalles.com/${imgMatch[1]}`)
    : null;

  return { artist, motto, section, imageUrl };
}

/**
 * Indexes real monument photographs (BOTH Grande & Infantil, 2007–2017) with exact Commission,
 * Year, Artist, Motto, and Section from TotFalles (`totfalles.com`, IDs 1..4300).
 */
export async function indexTotFalles(maxNewImages = 8000): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('totfalles');
  const clampedLimit = Math.max(20, Math.min(10000, maxNewImages));

  progress = {
    running: true,
    source: 'totfalles',
    processed: 0,
    total: 4300,
    added: 0,
    lastMessage: 'Escaneando archivo histórico 2007–2017 de TotFalles (Grandes e Infantiles)…',
  };

  try {
    const pageIds: number[] = [];
    for (let id = 1; id <= 4300; id++) {
      if (!existingIds.has(`tf-${id}-g`) || !existingIds.has(`tf-${id}-i`)) {
        pageIds.push(id);
      }
    }
    progress.total = pageIds.length;

    let addedCount = 0;

    await runWithConcurrency(
      pageIds,
      8,
      async (pageId) => {
        if (addedCount >= clampedLimit) return;
        progress.processed += 1;
        const pageUrl = `https://www.totfalles.com/detalle_comision_ejercicio.php?id_ejercicio_comision=${pageId}`;
        try {
          const res = await fetch(pageUrl, {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(10000),
          });
          if (!res.ok) return;
          const html = await res.text();

          const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
          const rawTitle = titleMatch?.[1]?.trim() ?? '';
          const parts = rawTitle.replace(/\s*-\s*TOTFALLES\s*$/i, '').split('|');
          const commission = decodeHtmlEntities(parts[0] ?? '').trim();
          const year = extractYearFromText(parts[1] ?? '');
          if (!commission || commission.length < 3 || !year) return;

          // Extract Grande block (#info_detalleG + #detalle_detalleG)
          const gInfoMatch = html.match(/<div\s+id=["']info_detalleG["'][^>]*>([\s\S]*?)<\/div>/i);
          const gDetMatch = html.match(
            /<div\s+id=["']detalle_detalleG["'][^>]*>([\s\S]*?)<div\s+id=["']info_detalleG_pi/i
          );
          if (gInfoMatch && gDetMatch && !existingIds.has(`tf-${pageId}-g`) && addedCount < clampedLimit) {
            const parsedG = parseTotFallesMonumentBlock(gInfoMatch[1], gDetMatch[1]);
            if (parsedG.imageUrl) {
              const buf = await fetchImageBuffer(parsedG.imageUrl);
              if (buf) {
                try {
                  const sig = await computeVisualSignatureFromBuffer(buf);
                  upsertReferenceImage({
                    id: `tf-${pageId}-g`,
                    source: 'totfalles',
                    title: parsedG.motto ? `${commission} — ${parsedG.motto}` : commission,
                    year,
                    commission,
                    artist: parsedG.artist,
                    motto: parsedG.motto,
                    category: 'grande',
                    section: parsedG.section,
                    pageUrl,
                    thumbUrl: parsedG.imageUrl,
                    lat: null,
                    lng: null,
                    visualSignature: sig,
                  });
                  addedCount += 1;
                  progress.added += 1;
                } catch {
                  // skip corrupt jpg
                }
              }
            }
          }

          // Extract Infantil block (#info_detalleI + #detalle_detalleI)
          const iInfoMatch = html.match(/<div\s+id=["']info_detalleI["'][^>]*>([\s\S]*?)<\/div>/i);
          const iDetMatch = html.match(
            /<div\s+id=["']detalle_detalleI["'][^>]*>([\s\S]*?)(?:<div\s+id=["']info_detalleI_pi|<\/body>)/i
          );
          if (iInfoMatch && iDetMatch && !existingIds.has(`tf-${pageId}-i`) && addedCount < clampedLimit) {
            const parsedI = parseTotFallesMonumentBlock(iInfoMatch[1], iDetMatch[1]);
            if (parsedI.imageUrl) {
              const buf = await fetchImageBuffer(parsedI.imageUrl);
              if (buf) {
                try {
                  const sig = await computeVisualSignatureFromBuffer(buf);
                  upsertReferenceImage({
                    id: `tf-${pageId}-i`,
                    source: 'totfalles',
                    title: parsedI.motto
                      ? `${commission} (Infantil) — ${parsedI.motto}`
                      : `${commission} (Infantil)`,
                    year,
                    commission,
                    artist: parsedI.artist,
                    motto: parsedI.motto,
                    category: 'infantil',
                    section: parsedI.section,
                    pageUrl,
                    thumbUrl: parsedI.imageUrl,
                    lat: null,
                    lng: null,
                    visualSignature: sig,
                  });
                  addedCount += 1;
                  progress.added += 1;
                } catch {
                  // skip corrupt jpg
                }
              }
            }
          }
        } catch {
          // Ignore single page timeout
        }
      },
      25
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `TotFalles indexado: +${progress.added} monumentos reales (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Indexes València monument photos & sketches from Fallas VLC (`fallasvlc.com`, 1,726 posts across 2013–2025).
 */
export async function indexFallasVlc(maxNewImages = 1500): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('fallasvlc');
  const clampedLimit = Math.max(20, Math.min(3000, maxNewImages));

  progress = {
    running: true,
    source: 'fallasvlc',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Consultando archivo de monumentos de Fallas VLC (fallasvlc.com)…',
  };

  try {
    interface WpPost {
      id?: number;
      date?: string;
      link?: string;
      title?: { rendered?: string };
      content?: { rendered?: string };
    }
    interface Candidate {
      id: string;
      title: string;
      year: number | null;
      commission: string | null;
      artist: string | null;
      category: FallaCategory;
      pageUrl: string;
      thumbUrl: string;
    }

    const candidates: Candidate[] = [];
    const seenIds = new Set<string>(existingIds);

    const targets: Array<{ catId: number; maxPages: number; forceInfantil?: boolean }> = [
      { catId: 48, maxPages: 6, forceInfantil: true }, // Infantiles 2018
      { catId: 135, maxPages: 5 }, // 2025
      { catId: 128, maxPages: 5 }, // 2024
      { catId: 124, maxPages: 10 }, // 2023
      { catId: 121, maxPages: 4 }, // 2021
      { catId: 120, maxPages: 4 }, // 2020
      { catId: 127, maxPages: 3 }, // 2019
      { catId: 43, maxPages: 12 }, // 2018
      { catId: 125, maxPages: 16 }, // 2017
      { catId: 56, maxPages: 10 }, // 2016
      { catId: 113, maxPages: 10 }, // 2015
      { catId: 114, maxPages: 12 }, // 2014
      { catId: 115, maxPages: 7 }, // 2013
      { catId: 14, maxPages: 4 }, // Artistas
    ];

    for (const target of targets) {
      if (candidates.length >= clampedLimit) break;
      for (let page = 1; page <= target.maxPages; page++) {
        if (candidates.length >= clampedLimit) break;
        const apiUrl = new URL('https://fallasvlc.com/wp-json/wp/v2/posts');
        apiUrl.searchParams.set('categories', String(target.catId));
        apiUrl.searchParams.set('per_page', '25');
        apiUrl.searchParams.set('page', String(page));
        apiUrl.searchParams.set('_fields', 'id,date,link,title,content');

        try {
          const res = await fetch(apiUrl.toString(), {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(15000),
          });
          if (!res.ok) break;
          const posts = (await res.json()) as WpPost[];
          if (!Array.isArray(posts) || posts.length === 0) break;

          for (const post of posts) {
            if (candidates.length >= clampedLimit) break;
            if (!post.id || !post.link) continue;
            const id = `fvlc-${post.id}`;
            if (seenIds.has(id)) continue;

            const title = decodeHtmlEntities(post.title?.rendered ?? '');
            if (!title) continue;
            if (OTHER_TOWN_SKIP_REGEX.test(title)) continue;
            if (NON_MONUMENT_POST_TITLE_RE.test(title) || SKIP_TITLE_PATTERNS.some((re) => re.test(title))) {
              continue;
            }
            if (!/\bfalla\b|\bboceto\b|\bplant[àa]\b|\bninot\b|\besb[oó]s\b|\bmaqueta\b/i.test(title)) {
              continue;
            }

            const thumbUrl = extractFirstWpContentImage(
              post.content?.rendered ?? '',
              /fallasvlc\.com\/wp-content\/uploads\//i
            );
            if (!thumbUrl) continue;

            const parsed = parseCendraPostMetadata(title, post.date ?? '');
            seenIds.add(id);
            candidates.push({
              id,
              title,
              year: parsed.year,
              commission: parsed.commission,
              artist: parsed.artist,
              category: target.forceInfantil ? 'infantil' : parsed.category,
              pageUrl: post.link,
              thumbUrl,
            });
          }

          if (posts.length < 25) break;
          await new Promise((r) => setTimeout(r, 110));
        } catch {
          break;
        }
      }
    }

    progress.total = candidates.length;
    progress.lastMessage = `Calculando firmas visuales de ${candidates.length} imágenes de Fallas VLC…`;

    await runWithConcurrency(
      candidates,
      5,
      async (item) => {
        const buf = await fetchImageBuffer(item.thumbUrl);
        progress.processed += 1;
        if (!buf) return;
        try {
          const sig = await computeVisualSignatureFromBuffer(buf);
          upsertReferenceImage({
            id: item.id,
            source: 'fallasvlc',
            title: item.title,
            year: item.year,
            commission: item.commission,
            artist: item.artist,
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
          // Skip undecodable image
        }
      },
      60
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Fallas VLC indexado: +${progress.added} imágenes nuevas (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Indexes València monument photos & historical articles from Fallers (`fallers.es`, 1,407 Fallas posts).
 */
export async function indexFallersEs(maxNewImages = 800): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('fallers');
  const clampedLimit = Math.max(20, Math.min(2000, maxNewImages));

  progress = {
    running: true,
    source: 'fallers',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Consultando archivo de monumentos de Fallers (fallers.es)…',
  };

  try {
    interface WpPost {
      id?: number;
      date?: string;
      link?: string;
      title?: { rendered?: string };
      content?: { rendered?: string };
    }
    interface Candidate {
      id: string;
      title: string;
      year: number | null;
      commission: string | null;
      artist: string | null;
      category: FallaCategory;
      pageUrl: string;
      thumbUrl: string;
    }

    const candidates: Candidate[] = [];
    const seenIds = new Set<string>(existingIds);
    const catIds = [20, 5, 326, 2641, 262]; // Comisiones Falleras, Fallers, Noticias Comisiones, Noticiero Fallero, Valencia Antigua

    for (const catId of catIds) {
      if (candidates.length >= clampedLimit) break;
      for (let page = 1; page <= 18; page++) {
        if (candidates.length >= clampedLimit) break;
        const apiUrl = new URL('https://fallers.es/wp-json/wp/v2/posts');
        apiUrl.searchParams.set('categories', String(catId));
        apiUrl.searchParams.set('per_page', '25');
        apiUrl.searchParams.set('page', String(page));
        apiUrl.searchParams.set('_fields', 'id,date,link,title,content');

        try {
          const res = await fetch(apiUrl.toString(), {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(15000),
          });
          if (!res.ok) break;
          const posts = (await res.json()) as WpPost[];
          if (!Array.isArray(posts) || posts.length === 0) break;

          for (const post of posts) {
            if (candidates.length >= clampedLimit) break;
            if (!post.id || !post.link) continue;
            const id = `fallers-${post.id}`;
            if (seenIds.has(id)) continue;

            const title = decodeHtmlEntities(post.title?.rendered ?? '');
            if (!title) continue;
            if (OTHER_TOWN_SKIP_REGEX.test(title)) continue;
            if (NON_MONUMENT_POST_TITLE_RE.test(title) || SKIP_TITLE_PATTERNS.some((re) => re.test(title))) {
              continue;
            }
            if (!/\bfalla\b|\bboceto\b|\bplant[àa]\b|\bninot\b|\besb[oó]s\b/i.test(title)) {
              continue;
            }

            const thumbUrl = extractFirstWpContentImage(
              post.content?.rendered ?? '',
              /fallers\.es\/wp-content\/uploads\//i
            );
            if (!thumbUrl) continue;

            const parsed = parseCendraPostMetadata(title, post.date ?? '');
            seenIds.add(id);
            candidates.push({
              id,
              title,
              year: parsed.year,
              commission: parsed.commission,
              artist: parsed.artist,
              category: parsed.category,
              pageUrl: post.link,
              thumbUrl,
            });
          }

          if (posts.length < 25) break;
          await new Promise((r) => setTimeout(r, 110));
        } catch {
          break;
        }
      }
    }

    progress.total = candidates.length;
    progress.lastMessage = `Calculando firmas visuales de ${candidates.length} imágenes de Fallers…`;

    await runWithConcurrency(
      candidates,
      5,
      async (item) => {
        const buf = await fetchImageBuffer(item.thumbUrl);
        progress.processed += 1;
        if (!buf) return;
        try {
          const sig = await computeVisualSignatureFromBuffer(buf);
          upsertReferenceImage({
            id: item.id,
            source: 'fallers',
            title: item.title,
            year: item.year,
            commission: item.commission,
            artist: item.artist,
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
          // Skip undecodable image
        }
      },
      60
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Fallers indexado: +${progress.added} imágenes nuevas (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Indexes real multi-angle Fallas monument galleries (Grandes & Infantiles) from FotosFallas.com
 * (`fotosfallas.com/sitemap.xml`, robots.txt Allow: /). Skips English/French duplicate pages (`-i.htm`, `-f.htm`).
 */
export async function indexFotosFallas(maxNewImages = 2500): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('fotosfallas');
  const clampedLimit = Math.max(20, Math.min(5000, maxNewImages));

  progress = {
    running: true,
    source: 'fotosfallas',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Descargando sitemap de galerías de FotosFallas.com…',
  };

  try {
    const smRes = await fetch('https://www.fotosfallas.com/sitemap.xml', {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(15000),
    });
    if (!smRes.ok) {
      throw new Error(`FotosFallas sitemap HTTP ${smRes.status}`);
    }
    const smXml = await smRes.text();
    const allLocs = Array.from(smXml.matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1].trim());

    // Keep unique Spanish monument pages (skip -i.htm English, -f.htm French, videos, consejos, contactar, fuegos, ofrenda)
    const monumentPages = allLocs.filter(
      (u) =>
        /\.htm$/i.test(u) &&
        !/-(?:i|f)\.htm$/i.test(u) &&
        !/contactar|consejos|fuegos|ofrenda|video|recorrido|info_fallas|mascleta|crida|desperta|cabalgata|iluminacion|luces|index\.htm$|fotos\.htm$/i.test(
          u
        ) &&
        /fotos_fallas|fallas\d{2,4}|exponinot/i.test(u)
    );

    progress.total = monumentPages.length;
    let addedCount = 0;

    await runWithConcurrency(
      monumentPages,
      6,
      async (pageUrl) => {
        if (addedCount >= clampedLimit) return;
        progress.processed += 1;
        try {
          const res = await fetch(pageUrl, {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(10000),
          });
          if (!res.ok) return;
          const html = await res.text();

          const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
          const rawTitle = decodeHtmlEntities(titleMatch?.[1] ?? '').replace(/\s+/g, ' ').trim();
          const year = extractYearFromText(pageUrl) ?? extractYearFromText(rawTitle);
          if (!year) return;

          // Extract commission from title like "Fallas Valencia 2024 - Falla Antiga Campanar"
          let commission: string | null = null;
          const dashParts = rawTitle.split(/\s*[-–—|]\s*/);
          if (dashParts.length >= 2) {
            const candidateComm = dashParts
              .slice(1)
              .join(' - ')
              .replace(/^Fallas?\s+(?:de\s+Val[èe]ncia\s+)?/i, '')
              .replace(/\b(?:infantil|grande|20\d{2}|19\d{2})\b/gi, '')
              .replace(/\s+/g, ' ')
              .trim();
            if (candidateComm.length >= 3) commission = candidateComm;
          }

          const isInfantil =
            /-inf\.htm|infantil/i.test(pageUrl) || /\binfantil\b/i.test(rawTitle);
          const category: FallaCategory = isInfantil ? 'infantil' : 'grande';

          // Find monument album photos (skip cabecera, flags, icons, banners)
          const rawSrcs = Array.from(
            new Set(
              Array.from(html.matchAll(/(?:src|href)=["']([^"']+\.(?:jpe?g|png|webp))["']/gi), (m) =>
                m[1].trim()
              )
            )
          ).filter(
            (s) =>
              !/cabecera|flag|bandera|icon|logo|banner|fondo|botones|menu|flecha|volver|twitter|facebook|instagram|youtube/i.test(
                s
              ) && /album|falla|ninot|foto/i.test(s)
          );

          // Index up to 2 distinct angles per monument page
          let perPage = 0;
          for (const relSrc of rawSrcs) {
            if (perPage >= 2 || addedCount >= clampedLimit) break;
            let absUrl: string;
            try {
              absUrl = new URL(relSrc, pageUrl).toString();
            } catch {
              continue;
            }
            const slugKey = absUrl
              .replace(/^https?:\/\/(?:www\.)?fotosfallas\.com\//i, '')
              .replace(/[^a-zA-Z0-9_-]/g, '_')
              .slice(-70);
            const id = `ff-${slugKey}`;
            if (existingIds.has(id)) continue;

            const buf = await fetchImageBuffer(absUrl);
            if (!buf) continue;
            try {
              const sig = await computeVisualSignatureFromBuffer(buf);
              upsertReferenceImage({
                id,
                source: 'fotosfallas',
                title: rawTitle || `${commission ?? 'Falla'} (${year})`,
                year,
                commission,
                artist: null,
                motto: null,
                category,
                section: null,
                pageUrl,
                thumbUrl: absUrl,
                lat: null,
                lng: null,
                visualSignature: sig,
              });
              existingIds.add(id);
              perPage += 1;
              addedCount += 1;
              progress.added += 1;
            } catch {
              // skip corrupt img
            }
          }
        } catch {
          // ignore page error
        }
      },
      40
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `FotosFallas.com indexado: +${progress.added} fotos reales (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Indexes València Fallas monument photos directly from Don Falleret's public Jetpack image sitemaps
 * (`donfalleret.com/image-sitemap-1.xml` .. `45.xml`, robots Allow: /).
 */
export async function indexDonFalleret(maxNewImages = 2500): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('donfalleret');
  const clampedLimit = Math.max(20, Math.min(5000, maxNewImages));

  progress = {
    running: true,
    source: 'donfalleret',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Descargando image-sitemaps públicos de Don Falleret…',
  };

  try {
    const idxRes = await fetch('https://donfalleret.com/image-sitemap-index-1.xml', {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(12000),
    });
    if (!idxRes.ok) {
      throw new Error(`DonFalleret image-sitemap index HTTP ${idxRes.status}`);
    }
    const idxXml = await idxRes.text();
    const smUrls = Array.from(idxXml.matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1].trim()).reverse();

    interface DfImgCandidate {
      id: string;
      title: string;
      year: number | null;
      commission: string | null;
      category: FallaCategory;
      pageUrl: string;
      thumbUrl: string;
    }

    const candidates: DfImgCandidate[] = [];
    const seenIds = new Set<string>(existingIds);

    for (const smUrl of smUrls) {
      if (candidates.length >= clampedLimit) break;
      try {
        const res = await fetch(smUrl, {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(12000),
        });
        if (!res.ok) continue;
        const xml = await res.text();
        const urlBlocks = xml.match(/<url>[\s\S]*?<\/url>/g) ?? [];

        for (const block of urlBlocks) {
          if (candidates.length >= clampedLimit) break;
          const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1]?.trim() ?? '';
          const imgLoc = block.match(/<image:loc>([^<]+)<\/image:loc>/)?.[1]?.trim() ?? '';
          if (!loc || !imgLoc || !/\.(?:jpe?g|png|webp)$/i.test(imgLoc)) continue;

          // Derive readable title from URL slug
          const slug = loc.replace(/\/+$/, '').split('/').pop() ?? '';
          if (!slug || slug.length < 6) continue;
          const readable = decodeURIComponent(slug).replace(/[-_]+/g, ' ').trim();

          if (OTHER_TOWN_SKIP_REGEX.test(readable)) continue;
          if (
            NON_MONUMENT_POST_TITLE_RE.test(readable) ||
            SKIP_TITLE_PATTERNS.some((re) => re.test(readable))
          ) {
            continue;
          }
          if (!/\bfalla\b|\bboceto\b|\bplant[àa]\b|\bninot\b|\besb[oó]s\b|\bmaqueta\b/i.test(readable)) {
            continue;
          }
          if (/logo|banner|cartel|escudo|fmv|fallera|preseleccion/i.test(imgLoc)) continue;

          const id = `dfal-${slug.slice(0, 64)}`;
          if (seenIds.has(id)) continue;

          const year = extractYearFromText(readable) ?? extractYearFromText(loc);
          const parsed = parseCendraPostMetadata(toTitleCaseSpanish(readable), loc);
          seenIds.add(id);
          candidates.push({
            id,
            title: toTitleCaseSpanish(readable),
            year: year ?? parsed.year,
            commission: parsed.commission,
            category: detectCategoryFromText(`${readable} ${imgLoc}`),
            pageUrl: loc,
            thumbUrl: imgLoc,
          });
        }
      } catch {
        // skip single sitemap error
      }
    }

    progress.total = candidates.length;
    progress.lastMessage = `Calculando firmas visuales de ${candidates.length} imágenes de Don Falleret…`;

    await runWithConcurrency(
      candidates,
      6,
      async (item) => {
        const buf = await fetchImageBuffer(item.thumbUrl);
        progress.processed += 1;
        if (!buf) return;
        try {
          const sig = await computeVisualSignatureFromBuffer(buf);
          upsertReferenceImage({
            id: item.id,
            source: 'donfalleret',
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
          // skip corrupt img
        }
      },
      45
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Don Falleret indexado: +${progress.added} imágenes nuevas (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Indexes València city monument photos & sketches from Vive las Fallas (`vivelasfallas.es`, 5,690 Fallas posts).
 */
export async function indexViveLasFallas(maxNewImages = 1500): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('vivelasfallas');
  const clampedLimit = Math.max(20, Math.min(3500, maxNewImages));

  progress = {
    running: true,
    source: 'vivelasfallas',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Consultando archivo de monumentos de Vive las Fallas (vivelasfallas.es)…',
  };

  try {
    interface WpPost {
      id?: number;
      date?: string;
      link?: string;
      title?: { rendered?: string };
      content?: { rendered?: string };
    }
    interface Candidate {
      id: string;
      title: string;
      year: number | null;
      commission: string | null;
      artist: string | null;
      category: FallaCategory;
      pageUrl: string;
      thumbUrl: string;
    }

    const candidates: Candidate[] = [];
    const seenIds = new Set<string>(existingIds);
    const searches = ['boceto', 'plantà', 'falla infantil', 'sección especial', 'ninot indultat', 'falla municipal'];

    for (const term of searches) {
      if (candidates.length >= clampedLimit) break;
      for (let page = 1; page <= 20; page++) {
        if (candidates.length >= clampedLimit) break;
        const apiUrl = new URL('https://www.vivelasfallas.es/wp-json/wp/v2/posts');
        apiUrl.searchParams.set('search', term);
        apiUrl.searchParams.set('per_page', '25');
        apiUrl.searchParams.set('page', String(page));
        apiUrl.searchParams.set('_fields', 'id,date,link,title,content');

        try {
          const res = await fetch(apiUrl.toString(), {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(15000),
          });
          if (!res.ok) break;
          const posts = (await res.json()) as WpPost[];
          if (!Array.isArray(posts) || posts.length === 0) break;

          for (const post of posts) {
            if (candidates.length >= clampedLimit) break;
            if (!post.id || !post.link) continue;
            const id = `vlf-${post.id}`;
            if (seenIds.has(id)) continue;

            const title = decodeHtmlEntities(post.title?.rendered ?? '');
            if (!title) continue;
            if (OTHER_TOWN_SKIP_REGEX.test(title)) continue;
            if (NON_MONUMENT_POST_TITLE_RE.test(title) || SKIP_TITLE_PATTERNS.some((re) => re.test(title))) {
              continue;
            }
            if (!/\bfalla\b|\bboceto\b|\bplant[àa]\b|\bninot\b|\besb[oó]s\b|\bmaqueta\b/i.test(title)) {
              continue;
            }

            const thumbUrl = extractFirstWpContentImage(
              post.content?.rendered ?? '',
              /vivelasfallas\.es\/wp-content\/uploads\//i
            );
            if (!thumbUrl) continue;

            const parsed = parseCendraPostMetadata(title, post.date ?? '');
            seenIds.add(id);
            candidates.push({
              id,
              title,
              year: parsed.year,
              commission: parsed.commission,
              artist: parsed.artist,
              category: parsed.category,
              pageUrl: post.link,
              thumbUrl,
            });
          }

          if (posts.length < 25) break;
          await new Promise((r) => setTimeout(r, 110));
        } catch {
          break;
        }
      }
    }

    progress.total = candidates.length;
    progress.lastMessage = `Calculando firmas visuales de ${candidates.length} imágenes de Vive las Fallas…`;

    await runWithConcurrency(
      candidates,
      5,
      async (item) => {
        const buf = await fetchImageBuffer(item.thumbUrl);
        progress.processed += 1;
        if (!buf) return;
        try {
          const sig = await computeVisualSignatureFromBuffer(buf);
          upsertReferenceImage({
            id: item.id,
            source: 'vivelasfallas',
            title: item.title,
            year: item.year,
            commission: item.commission,
            artist: item.artist,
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
          // Skip undecodable image
        }
      },
      55
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Vive las Fallas indexado: +${progress.added} imágenes nuevas (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Indexes official Sección Especial Federation (`fallasdeespecial.com`) and Gremio de Artistas Falleros (`gremiodeartistasfalleros.com`).
 */
export async function indexFallasDeEspecialAndGremio(maxNewImages = 500): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingEsp = getExistingReferenceIds('fallasdeespecial');
  const existingGrem = getExistingReferenceIds('gremioartistas');
  const clampedLimit = Math.max(20, Math.min(1500, maxNewImages));

  progress = {
    running: true,
    source: 'fallasdeespecial',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Consultando Federación de Sección Especial y Gremio de Artistas Falleros…',
  };

  try {
    interface WpPost {
      id?: number;
      date?: string;
      link?: string;
      title?: { rendered?: string };
      content?: { rendered?: string };
    }
    interface Candidate {
      id: string;
      source: 'fallasdeespecial' | 'gremioartistas';
      title: string;
      year: number | null;
      commission: string | null;
      artist: string | null;
      category: FallaCategory;
      pageUrl: string;
      thumbUrl: string;
    }

    const candidates: Candidate[] = [];
    const sites: Array<{
      baseUrl: string;
      source: 'fallasdeespecial' | 'gremioartistas';
      prefix: string;
      domainRe: RegExp;
      existing: Set<string>;
    }> = [
      {
        baseUrl: 'https://fallasdeespecial.com',
        source: 'fallasdeespecial',
        prefix: 'fesp-',
        domainRe: /fallasdeespecial\.com\/wp-content\/uploads\//i,
        existing: existingEsp,
      },
      {
        baseUrl: 'https://www.gremiodeartistasfalleros.com',
        source: 'gremioartistas',
        prefix: 'grem-',
        domainRe: /gremiodeartistasfalleros\.com\/wp-content\/uploads\//i,
        existing: existingGrem,
      },
    ];

    for (const site of sites) {
      for (let page = 1; page <= 12; page++) {
        if (candidates.length >= clampedLimit) break;
        const apiUrl = new URL(`${site.baseUrl}/wp-json/wp/v2/posts`);
        apiUrl.searchParams.set('per_page', '25');
        apiUrl.searchParams.set('page', String(page));
        apiUrl.searchParams.set('_fields', 'id,date,link,title,content');

        try {
          const res = await fetch(apiUrl.toString(), {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(12000),
          });
          if (!res.ok) break;
          const posts = (await res.json()) as WpPost[];
          if (!Array.isArray(posts) || posts.length === 0) break;

          for (const post of posts) {
            if (candidates.length >= clampedLimit) break;
            if (!post.id || !post.link) continue;
            const id = `${site.prefix}${post.id}`;
            if (site.existing.has(id)) continue;

            const title = decodeHtmlEntities(post.title?.rendered ?? '');
            if (!title) continue;
            if (OTHER_TOWN_SKIP_REGEX.test(title)) continue;
            if (NON_MONUMENT_POST_TITLE_RE.test(title) || SKIP_TITLE_PATTERNS.some((re) => re.test(title))) {
              continue;
            }

            const thumbUrl = extractFirstWpContentImage(post.content?.rendered ?? '', site.domainRe);
            if (!thumbUrl) continue;

            const parsed = parseCendraPostMetadata(title, post.date ?? '');
            site.existing.add(id);
            candidates.push({
              id,
              source: site.source,
              title,
              year: parsed.year,
              commission: parsed.commission,
              artist: parsed.artist,
              category: parsed.category,
              pageUrl: post.link,
              thumbUrl,
            });
          }

          if (posts.length < 25) break;
        } catch {
          break;
        }
      }
    }

    progress.total = candidates.length;
    await runWithConcurrency(
      candidates,
      5,
      async (item) => {
        const buf = await fetchImageBuffer(item.thumbUrl);
        progress.processed += 1;
        if (!buf) return;
        try {
          const sig = await computeVisualSignatureFromBuffer(buf);
          upsertReferenceImage({
            id: item.id,
            source: item.source,
            title: item.title,
            year: item.year,
            commission: item.commission,
            artist: item.artist,
            motto: null,
            category: item.category,
            section: item.source === 'fallasdeespecial' ? 'Sección Especial' : null,
            pageUrl: item.pageUrl,
            thumbUrl: item.thumbUrl,
            lat: null,
            lng: null,
            visualSignature: sig,
          });
          progress.added += 1;
        } catch {
          // skip
        }
      },
      50
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Federación Especial y Gremio indexados: +${progress.added} imágenes nuevas (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Indexes ALL extra multi-angle historical photographs inside existing pre-2000 BDFallas
 * monument pages (1933–1999). Previously only the single LD+JSON cover photo was saved per
 * page, leaving behind 2–8+ authentic alternate angles & details per historical monument!
 */
export async function indexBDFallasHistoricalGalleries(maxYear = 1999): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const db = getDb();
  const existingIds = getExistingReferenceIds('bdfallas');
  const existingThumbs = new Set(
    (
      db
        .prepare("SELECT thumb_url FROM reference_images WHERE source = 'bdfallas'")
        .all() as Array<{ thumb_url: string }>
    ).map((r) => r.thumb_url)
  );

  const pages = db
    .prepare(
      `SELECT id, title, year, commission, artist, motto, category, section, page_url, thumb_url
       FROM reference_images
       WHERE source = 'bdfallas'
         AND year IS NOT NULL AND year <= ?
         AND id NOT LIKE '%-g%'
         AND page_url LIKE 'https://www.bdfallas.com/falla/%'
       ORDER BY year ASC`
    )
    .all(maxYear) as Array<{
    id: string;
    title: string;
    year: number;
    commission: string | null;
    artist: string | null;
    motto: string | null;
    category: FallaCategory;
    section: string | null;
    page_url: string;
    thumb_url: string;
  }>;

  progress = {
    running: true,
    source: 'bdfallas',
    processed: 0,
    total: pages.length,
    added: 0,
    lastMessage: `Buscando galerías históricas multi-ángulo en ${pages.length} fichas de BDFallas (≤ ${maxYear})…`,
  };

  try {
    await runWithConcurrency(
      pages,
      5,
      async (row) => {
        progress.processed += 1;
        const idMatch = row.id.match(/^bdf-(\d+)$/);
        if (!idMatch) return;
        const numId = idMatch[1];

        try {
          const res = await fetch(row.page_url, {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(12000),
          });
          if (!res.ok) return;
          const html = await res.text();

          const photoRe = new RegExp(
            `(?:https?:\\/\\/www\\.bdfallas\\.com)?\\/static\\/public\\/fotos\\/${numId}-\\d+-\\d+-med\\.webp`,
            'gi'
          );
          const foundRel = Array.from(new Set(html.match(photoRe) ?? [])).map((u) =>
            u.startsWith('http') ? u : `https://www.bdfallas.com${u}`
          );

          let galIdx = 1;
          for (const imgUrl of foundRel) {
            if (imgUrl === row.thumb_url || existingThumbs.has(imgUrl)) continue;
            while (existingIds.has(`${row.id}-g${galIdx}`)) galIdx++;
            const newId = `${row.id}-g${galIdx}`;
            galIdx++;

            const buf = await fetchImageBuffer(imgUrl);
            if (!buf) continue;
            try {
              const sig = await computeVisualSignatureFromBuffer(buf);
              existingIds.add(newId);
              existingThumbs.add(imgUrl);
              upsertReferenceImage({
                id: newId,
                source: 'bdfallas',
                title: `${row.title} (foto ${galIdx})`,
                year: row.year,
                commission: row.commission,
                artist: row.artist,
                motto: row.motto,
                category: row.category,
                section: row.section,
                pageUrl: row.page_url,
                thumbUrl: imgUrl,
                lat: null,
                lng: null,
                visualSignature: sig,
              });
              progress.added += 1;
            } catch {
              // skip corrupt frame
            }
          }
        } catch {
          // ignore slow/broken page
        }
      },
      60
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Galerías históricas BDFallas indexadas: +${progress.added} fotos reales (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Indexes the historical Fallas archive of José Soriano Izquierdo (1923–1999):
 * ~410 structured WordPress entries containing authentic Arxiu Junta Central Fallera
 * (AJCF) photographs and original sketches across 60 historical years!
 */
export async function indexJoseSorianoIzquierdo(maxNewImages = 2000): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('josesoriano');
  const clampedLimit = Math.max(20, Math.min(4000, maxNewImages));

  progress = {
    running: true,
    source: 'josesoriano',
    processed: 0,
    total: clampedLimit,
    added: 0,
    lastMessage: 'Descargando categorías y fichas históricas de Archivo Soriano Izquierdo (1923–1999)…',
  };

  try {
    // 1) Fetch WP categories so we know exact year & infantil flags per post
    const catById = new Map<number, string>();
    for (let page = 1; page <= 5; page++) {
      const r = await fetch(
        `https://www.josesorianoizquierdo.es/wp-json/wp/v2/categories?per_page=100&page=${page}`,
        { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(12000) }
      );
      if (!r.ok) break;
      const arr = (await r.json()) as Array<{ id: number; name: string }>;
      if (!Array.isArray(arr) || arr.length === 0) break;
      for (const c of arr) catById.set(c.id, decodeHtmlEntities(c.name).trim());
      if (arr.length < 100) break;
    }

    interface JsiCandidate {
      id: string;
      title: string;
      year: number | null;
      commission: string | null;
      artist: string | null;
      motto: string | null;
      category: FallaCategory;
      section: string | null;
      pageUrl: string;
      thumbUrl: string;
    }

    const candidates: JsiCandidate[] = [];
    const seenImgs = new Set<string>();

    for (let page = 1; page <= 12 && candidates.length < clampedLimit; page++) {
      const r = await fetch(
        `https://www.josesorianoizquierdo.es/wp-json/wp/v2/posts?per_page=50&page=${page}&_embed=1`,
        { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(15000) }
      );
      if (!r.ok) break;
      const posts = (await r.json()) as Array<{
        id: number;
        link: string;
        title?: { rendered?: string };
        content?: { rendered?: string };
        categories?: number[];
        _embedded?: { 'wp:featuredmedia'?: Array<{ source_url?: string }> };
      }>;
      if (!Array.isArray(posts) || posts.length === 0) break;

      for (const post of posts) {
        const rawTitle = decodeHtmlEntities(post.title?.rendered ?? '').trim();
        if (!rawTitle) continue;
        const catNames = (post.categories ?? []).map((id) => catById.get(id) ?? '').filter(Boolean);
        const yearFromCat = catNames.map((n) => n.match(/^(19\d\d|20[0-2]\d)$/)?.[1]).find(Boolean);
        const year = yearFromCat
          ? Number(yearFromCat)
          : extractYearFromText(rawTitle);

        const isInfantil =
          catNames.some((n) => /infantil/i.test(n)) || /\binfantil\b/i.test(rawTitle);
        const category: FallaCategory = isInfantil ? 'infantil' : 'grande';

        const html = post.content?.rendered ?? '';
        const plain = decodeHtmlEntities(html.replace(/<[^>]+>/g, '\n')).replace(/\r/g, '');

        const artistMatch = plain.match(/Artista\s*:\s*([^\n|]{2,90})/i);
        const mottoMatch = plain.match(/Lema\s*:\s*([^\n|]{2,140})/i);
        const sectionMatch = plain.match(/Secci[oó]\s*:\s*([^\n|]{2,80})/i);

        const trimInlineMeta = (val: string | null | undefined): string | null => {
          if (!val) return null;
          const cleaned = val
            .split(/\s+(?:Artista|Lema|Secci[oó]|Premis?|Cost(?:\s+de\s+la\s+falla)?|Publicat|Esb[oòó]s|V[ií]deo|Video|Font|Foto|Arxiu|AJCF)\b\s*:?/i)[0]
            .replace(/\s+/g, ' ')
            .replace(/[:\-–—.,;\s]+$/g, '')
            .trim();
          return cleaned.length >= 2 ? cleaned.slice(0, 120) : null;
        };

        const artist = trimInlineMeta(artistMatch?.[1]);
        const titleMottoMatch = rawTitle.match(/[«"“]([^»"”]{2,100})[»"”]/);
        const motto = trimInlineMeta(mottoMatch?.[1]) || trimInlineMeta(titleMottoMatch?.[1]);
        const section = trimInlineMeta(sectionMatch?.[1]);

        const cleanCommission = rawTitle
          .replace(/^(19\d\d|20[0-2]\d)\s*[-–—]?\s*/, '')
          .replace(/[«"“][^»"”]+[»"”]/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        const commission = cleanCommission.length >= 3 ? cleanCommission : null;

        // Gather all full-size content images + featured image (strip WP -200x250 resized variants)
        const rawImgs: string[] = [];
        const featured = post._embedded?.['wp:featuredmedia']?.[0]?.source_url;
        if (featured) rawImgs.push(featured);
        const contentMatches =
          html.match(/https?:\/\/(?:www\.)?josesorianoizquierdo\.es\/wp-content\/uploads\/[^"'\s)]+\.(?:jpe?g|png|webp)/gi) ?? [];
        rawImgs.push(...contentMatches);

        const uniqueFullImgs = Array.from(
          new Set(
            rawImgs
              .map((u) => u.replace(/-\d+x\d+(?=\.(?:jpe?g|png|webp)$)/i, ''))
              .filter((u) => !/logo|banner|avatar|icon|cabecera|portada-web/i.test(u))
          )
        );

        let imgIdx = 0;
        for (const imgUrl of uniqueFullImgs) {
          if (seenImgs.has(imgUrl)) continue;
          seenImgs.add(imgUrl);
          imgIdx += 1;
          const id = `jsi-${post.id}-${imgIdx}`;
          if (existingIds.has(id)) continue;

          const isSketch = /boceto|esb[oòó]s|llibret|dibuix|dibujo/i.test(imgUrl);
          const displayTitle = isSketch
            ? `${rawTitle} [Esbós]`
            : `${rawTitle}${imgIdx > 1 ? ` (${imgIdx})` : ''}`;

          candidates.push({
            id,
            title: displayTitle,
            year,
            commission,
            artist,
            motto,
            category,
            section,
            pageUrl: post.link,
            thumbUrl: imgUrl,
          });
          if (candidates.length >= clampedLimit) break;
        }
        if (candidates.length >= clampedLimit) break;
      }

      if (posts.length < 50) break;
    }

    progress.total = candidates.length;
    progress.lastMessage = `Indexando ${candidates.length} fotos y esbozos históricos (1923–1999) de Soriano Izquierdo…`;

    await runWithConcurrency(
      candidates,
      5,
      async (item) => {
        progress.processed += 1;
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
          progress.added += 1;
        } catch {
          // skip
        }
      },
      50
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Archivo Soriano Izquierdo indexado: +${progress.added} imágenes históricas (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Indexes FotosFallas.com historical Museo Fallero (Ninots Indultats 1934–1999+)
 * and the Fallas 1999 archive that were outside the main 2003–2026 gallery crawl.
 */
export async function indexFotosFallasHistorical(maxNewImages = 500): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('fotosfallas');
  const seedPages = [
    { url: 'https://www.fotosfallas.com/fallas_info/museo/ninots.htm', category: 'grande' as FallaCategory, label: 'Ninot Indultat' },
    { url: 'https://www.fotosfallas.com/fallas_info/museo/ninots1.htm', category: 'grande' as FallaCategory, label: 'Ninot Indultat' },
    { url: 'https://www.fotosfallas.com/fallas_info/museo/ninots-inf.htm', category: 'infantil' as FallaCategory, label: 'Ninot Indultat Infantil' },
    { url: 'https://www.fotosfallas.com/fotos_fallas1999/', category: 'grande' as FallaCategory, label: 'Fallas 1999' },
  ];

  progress = {
    running: true,
    source: 'fotosfallas',
    processed: 0,
    total: maxNewImages,
    added: 0,
    lastMessage: 'Recorriendo Museo Fallero (Ninots Indultats) y Fallas 1999 en FotosFallas…',
  };

  try {
    interface FfHistItem {
      id: string;
      title: string;
      year: number | null;
      category: FallaCategory;
      pageUrl: string;
      thumbUrl: string;
    }

    const candidates: FfHistItem[] = [];
    const seenImgs = new Set<string>();

    for (const seed of seedPages) {
      try {
        const res = await fetch(seed.url, {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(12000),
        });
        if (!res.ok) continue;
        const html = await res.text();
        const imgRegex = /<img[^>]+src=["']([^"']+\.(?:jpe?g|png|webp))["'][^>]*>/gi;
        let m: RegExpExecArray | null;
        while ((m = imgRegex.exec(html)) !== null && candidates.length < maxNewImages) {
          const rawSrc = m[1];
          if (/logo|banner|boton|btn|ico|flecha|gif|menu|header|footer|publicidad|histats|contador|espacio|pixel/i.test(rawSrc)) {
            continue;
          }
          let absUrl: string;
          try {
            absUrl = new URL(rawSrc, seed.url).toString();
          } catch {
            continue;
          }
          if (seenImgs.has(absUrl)) continue;
          seenImgs.add(absUrl);

          const tag = m[0];
          const altMatch = tag.match(/alt=["']([^"']*)["']/i);
          const altText = altMatch?.[1] ? decodeHtmlEntities(altMatch[1]).trim() : '';
          const fname = absUrl.split('/').pop()?.replace(/\.[a-z]+$/i, '') ?? '';
          const year =
            extractYearFromText(altText) ??
            extractYearFromText(fname) ??
            (seed.url.includes('1999') ? 1999 : null);

          const safeSlug = fname.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48);
          const id = `ffh-${seed.category === 'infantil' ? 'i' : 'g'}-${year ?? 'x'}-${safeSlug}`;
          if (existingIds.has(id)) continue;

          candidates.push({
            id,
            title: altText.length >= 4 ? `${seed.label} — ${altText}` : `${seed.label} ${year ?? ''}`.trim(),
            year,
            category: seed.category,
            pageUrl: seed.url,
            thumbUrl: absUrl,
          });
        }
      } catch {
        // skip
      }
    }

    progress.total = candidates.length;
    await runWithConcurrency(
      candidates,
      5,
      async (item) => {
        progress.processed += 1;
        const buf = await fetchImageBuffer(item.thumbUrl);
        if (!buf || buf.length < 3000) return;
        try {
          const sig = await computeVisualSignatureFromBuffer(buf);
          upsertReferenceImage({
            id: item.id,
            source: 'fotosfallas',
            title: item.title,
            year: item.year,
            commission: null,
            artist: null,
            motto: null,
            category: item.category,
            section: item.title.includes('Ninot Indultat') ? 'Ninot Indultat' : null,
            pageUrl: item.pageUrl,
            thumbUrl: item.thumbUrl,
            lat: null,
            lng: null,
            visualSignature: sig,
          });
          progress.added += 1;
        } catch {
          // skip
        }
      },
      40
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `FotosFallas histórico indexado: +${progress.added} imágenes (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Indexes historical Fallas postcards, posters & archival photographs from Europeana
 * public Search API (api2demo key, TYPE:IMAGE).
 */
export async function indexEuropeanaHistoricalFallas(maxNewImages = 150): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('europeana');
  const queries = ['fallas valencia', 'falles valencia', 'falla valencia'];

  progress = {
    running: true,
    source: 'europeana',
    processed: 0,
    total: maxNewImages,
    added: 0,
    lastMessage: 'Consultando archivo patrimonial Europeana…',
  };

  try {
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
      if (candidates.length >= maxNewImages) break;
      try {
        const u = new URL('https://api.europeana.eu/record/v2/search.json');
        u.searchParams.set('wskey', 'api2demo');
        u.searchParams.set('query', q);
        u.searchParams.set('qf', 'TYPE:IMAGE');
        u.searchParams.set('rows', '100');
        u.searchParams.set('media', 'true');

        const res = await fetch(u.toString(), {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) continue;
        const json = (await res.json()) as {
          items?: Array<{
            id?: string;
            title?: string[];
            year?: string[];
            edmPreview?: string[];
            guid?: string;
            dataProvider?: string[];
          }>;
        };

        for (const item of json.items ?? []) {
          const rawId = item.id?.trim();
          const thumbUrl = item.edmPreview?.[0]?.trim();
          const title = item.title?.[0]?.trim();
          if (!rawId || !thumbUrl || !title) continue;
          if (!/fall[ae]s?|ninot|val[eè]nc/i.test(title)) continue;
          if (/fallera\s+mayor|ofrenda|ofrena|masclet|indumentaria|traje|fuego|pirotecn/i.test(title)) {
            continue;
          }

          const yearStr = item.year?.[0] ?? title;
          const year = extractYearFromText(yearStr);
          // Focus Europeana on historical material (pre-2000 or undated museum items)
          if (year !== null && year >= 2000) continue;

          const id = `eur-${rawId.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`;
          if (existingIds.has(id) || seen.has(id)) continue;
          seen.add(id);

          const provider = item.dataProvider?.[0]?.trim();
          candidates.push({
            id,
            title: provider ? `${title} (${provider})` : title,
            year,
            pageUrl: item.guid?.trim() || `https://www.europeana.eu/item${rawId}`,
            thumbUrl,
          });
          if (candidates.length >= maxNewImages) break;
        }
      } catch {
        // skip
      }
    }

    progress.total = candidates.length;
    await runWithConcurrency(
      candidates,
      4,
      async (item) => {
        progress.processed += 1;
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
          progress.added += 1;
        } catch {
          // skip
        }
      },
      40
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Europeana histórico indexado: +${progress.added} imágenes (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Indexes historical monuments (1963–2027, Grande & Infantil) from Falla Lo Rat Penat
 * (strictly filtering to alt="Falla mayor|infantil ..." so portraits are never indexed).
 */
export async function indexFallaLoRatPenat(maxNewImages = 300): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const existingIds = getExistingReferenceIds('loratpenat');
  progress = {
    running: true,
    source: 'loratpenat',
    processed: 0,
    total: 65,
    added: 0,
    lastMessage: 'Descargando índice histórico de Falla Lo Rat Penat (1963–2027)…',
  };

  try {
    const smRes = await fetch('https://fallaloratpenat.com/sitemap.xml', {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(12000),
    });
    if (!smRes.ok) {
      throw new Error(`Lo Rat Penat sitemap HTTP ${smRes.status}`);
    }
    const smXml = await smRes.text();
    const yearUrls = Array.from(
      new Set(
        Array.from(
          smXml.matchAll(/<loc>(https:\/\/fallaloratpenat\.com\/monumentos\/\d{4})<\/loc>/g),
          (m) => m[1]
        )
      )
    ).sort();

    progress.total = yearUrls.length;

    await runWithConcurrency(
      yearUrls,
      4,
      async (pageUrl) => {
        progress.processed += 1;
        const yearMatch = pageUrl.match(/\/(\d{4})$/);
        if (!yearMatch) return;
        const year = Number(yearMatch[1]);

        try {
          const res = await fetch(pageUrl, {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(12000),
          });
          if (!res.ok) return;
          const html = await res.text();
          const plain = decodeHtmlEntities(
            html
              .replace(/<script[\s\S]*?<\/script>/gi, ' ')
              .replace(/<style[\s\S]*?<\/style>/gi, ' ')
              .replace(/<[^>]+>/g, ' ')
          );

          const imgTags =
            html.match(/<img[^>]+storage\.googleapis\.com\/fallaloratpenat-archivos\/[^>]+>/gi) ?? [];
          const seenSrc = new Set<string>();

          for (const tag of imgTags) {
            if (progress.added >= maxNewImages) break;
            const altMatch = tag.match(/alt=["']([^"']*)["']/i);
            const srcMatch = tag.match(/src=["']([^"']+)["']/i);
            const alt = decodeHtmlEntities(altMatch?.[1] ?? '').trim();
            const src = srcMatch?.[1]?.trim() ?? '';
            if (!src || seenSrc.has(src)) continue;
            // STRICTLY accept only monument photos (never Presidente / Fallera Mayor portraits)
            if (!/^falla\s+(mayor|infantil)\b/i.test(alt)) continue;
            seenSrc.add(src);

            const isInfantil = /^falla\s+infantil\b/i.test(alt);
            const category: FallaCategory = isInfantil ? 'infantil' : 'grande';
            const id = `lrp-${year}-${isInfantil ? 'i' : 'g'}`;
            if (existingIds.has(id)) continue;

            const mottoMatch = alt.match(/[«"“]([^»"”]{2,100})[»"”]/);
            const rawMotto = mottoMatch?.[1]?.trim() ?? null;
            const motto = rawMotto && !/^sin\s+datos$/i.test(rawMotto) ? rawMotto : null;

            const sectionBlock = isInfantil
              ? plain.match(/Falla infantil[\s\S]{0,220}/i)?.[0] ?? ''
              : plain.match(/Falla mayor[\s\S]{0,220}/i)?.[0] ?? '';
            const artistMatch = sectionBlock.match(/Artista\s+([A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÀÈÌÒÙáéíóúàèìòùñçÇ.' -]{2,55}?)(?=\s+(?:Premios|Falla|Máximos|×|$))/);
            const secMatch = sectionBlock.match(/Sección\s+([0-9ªA-Za-z ]{1,25}?)(?=\s+(?:Artista|Premios|Falla|×|$))/);
            const artist = artistMatch?.[1]?.trim() || null;
            const section = secMatch?.[1]?.trim() || null;

            const buf = await fetchImageBuffer(src);
            if (!buf) continue;
            try {
              const sig = await computeVisualSignatureFromBuffer(buf);
              existingIds.add(id);
              upsertReferenceImage({
                id,
                source: 'loratpenat',
                title: `Lo Rat Penat ${year}${isInfantil ? ' (Infantil)' : ''}${motto ? ` — ${motto}` : ''}`,
                year,
                commission: 'Lo Rat Penat',
                artist,
                motto,
                category,
                section,
                pageUrl,
                thumbUrl: src,
                lat: null,
                lng: null,
                visualSignature: sig,
              });
              progress.added += 1;
            } catch {
              // skip corrupt frame
            }
          }
        } catch {
          // ignore slow year page
        }
      },
      40
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Falla Lo Rat Penat indexada: +${progress.added} monumentos históricos (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}

/**
 * Indexes up to `maxExtraAngles` real alternate-angle photographs for the most-photographed
 * 2000–2027 BDFallas monuments (Plaza del Ayuntamiento / Municipal, Sección Especial, and 1ªA).
 * Greatly boosts real-world Day-1 recall when users shoot from a side/rear angle!
 */
export async function indexBDFallasIconicMultiAngle(maxExtraAngles = 4): Promise<{
  stats: DatabaseStats;
  added: number;
  processed: number;
}> {
  if (progress.running) {
    throw new Error('Ya hay una indexación de catálogo en curso. Espera a que termine.');
  }

  const db = getDb();
  const existingIds = getExistingReferenceIds('bdfallas');
  const existingThumbs = new Set(
    (
      db
        .prepare("SELECT thumb_url FROM reference_images WHERE source = 'bdfallas'")
        .all() as Array<{ thumb_url: string }>
    ).map((r) => r.thumb_url)
  );

  const pages = db
    .prepare(
      `SELECT id, title, year, commission, artist, motto, category, section, page_url, thumb_url
       FROM reference_images
       WHERE source = 'bdfallas'
         AND year IS NOT NULL AND year >= 2000
         AND id NOT LIKE '%-g%'
         AND page_url LIKE 'https://www.bdfallas.com/falla/%'
         AND (
           section IN ('ESPECIAL', '1ªA', '1ª A', 'PRIMERA A')
           OR lower(COALESCE(section, '')) LIKE '%especial%'
           OR lower(COALESCE(commission, '')) LIKE '%ayuntamiento%'
           OR lower(COALESCE(commission, '')) LIKE '%municipal%'
         )
       ORDER BY year DESC`
    )
    .all() as Array<{
    id: string;
    title: string;
    year: number;
    commission: string | null;
    artist: string | null;
    motto: string | null;
    category: FallaCategory;
    section: string | null;
    page_url: string;
    thumb_url: string;
  }>;

  progress = {
    running: true,
    source: 'bdfallas',
    processed: 0,
    total: pages.length,
    added: 0,
    lastMessage: `Indexando ángulos extra en ${pages.length} fallas icónicas de BDFallas (2000–2027)…`,
  };

  try {
    await runWithConcurrency(
      pages,
      6,
      async (row) => {
        progress.processed += 1;
        const idMatch = row.id.match(/^bdf-(\d+)$/);
        if (!idMatch) return;
        const numId = idMatch[1];

        try {
          const res = await fetch(row.page_url, {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(12000),
          });
          if (!res.ok) return;
          const html = await res.text();

          const photoRe = new RegExp(
            `(?:https?:\\/\\/www\\.bdfallas\\.com)?\\/static\\/public\\/fotos\\/${numId}-\\d+-\\d+-med\\.webp`,
            'gi'
          );
          const foundRel = Array.from(new Set(html.match(photoRe) ?? [])).map((u) =>
            u.startsWith('http') ? u : `https://www.bdfallas.com${u}`
          );

          let addedForPage = 0;
          let galIdx = 1;
          for (const imgUrl of foundRel) {
            if (addedForPage >= maxExtraAngles) break;
            if (imgUrl === row.thumb_url || existingThumbs.has(imgUrl)) continue;
            while (existingIds.has(`${row.id}-g${galIdx}`)) galIdx++;
            const newId = `${row.id}-g${galIdx}`;
            galIdx++;

            const buf = await fetchImageBuffer(imgUrl);
            if (!buf) continue;
            try {
              const sig = await computeVisualSignatureFromBuffer(buf);
              existingIds.add(newId);
              existingThumbs.add(imgUrl);
              upsertReferenceImage({
                id: newId,
                source: 'bdfallas',
                title: `${row.title} (foto ${galIdx})`,
                year: row.year,
                commission: row.commission,
                artist: row.artist,
                motto: row.motto,
                category: row.category,
                section: row.section,
                pageUrl: row.page_url,
                thumbUrl: imgUrl,
                lat: null,
                lng: null,
                visualSignature: sig,
              });
              addedForPage += 1;
              progress.added += 1;
            } catch {
              // skip corrupt frame
            }
          }
        } catch {
          // ignore slow/broken page
        }
      },
      60
    );

    const stats = getDatabaseStats();
    progress.lastMessage = `Galerías icónicas BDFallas indexadas: +${progress.added} ángulos reales (total: ${stats.referenceTotal}).`;
    return { stats, added: progress.added, processed: progress.processed };
  } finally {
    progress.running = false;
  }
}
