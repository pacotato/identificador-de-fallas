import sharp from 'sharp';
import { findReferenceGalleryByMetadata, findReferencePhotoByMetadata } from './db.js';
import type { FallaCategory, GalleryPhoto, LensMatch, LensSearchResult } from './types.js';

interface SerpApiUploadResponse {
  image_id?: string;
  error?: string;
}

interface SerpApiLensItem {
  title?: string;
  link?: string;
  source?: string;
  thumbnail?: string;
}

interface SerpApiLensResponse {
  exact_matches?: SerpApiLensItem[];
  visual_matches?: SerpApiLensItem[];
  knowledge_graph?: Array<{
    title?: string;
    subtitle?: string;
    link?: string;
  }>;
  error?: string;
}

interface SerpApiGoogleResponse {
  organic_results?: Array<{
    title?: string;
    link?: string;
    snippet?: string;
    displayed_link?: string;
    source?: string;
    thumbnail?: string;
  }>;
  error?: string;
}

interface SerpApiImagesResponse {
  images_results?: Array<{
    title?: string;
    link?: string;
    original?: string;
    thumbnail?: string;
    source?: string;
  }>;
  error?: string;
}

/**
 * ONLY dedicated Fallas de València portals, archives and specialist blogs.
 * Generic domains like wikipedia.org, flickr.com or general newspapers are NOT tagged "Portal fallero".
 */
const DEDICATED_FALLA_DOMAINS = [
  'cendradigital.com',
  'bdfallas.com',
  'fallas.com',
  'distritofallas.com',
  'actualidadfallera.es',
  'donfalleret.com',
  'vivirlasfallas.es',
  'jcf.es',
  'fallers.es',
];

const FALLA_RELEVANCE_REGEX =
  /\bfall[ae]s?\b|\bfaller[oa]s?\b|\bninots?\b|\bplant[àa]\b|\bcrem[àa]\b|\bsecci[óo]n?\s+especial\b|\bjunta\s+central\s+fallera\b|\bcendra\s+digital\b|\bbdfallas\b|\bdistritofallas\b|\bactualidad\s+fallera\b/i;

const PAGE_FETCH_UA =
  'Mozilla/5.0 (compatible; IdentificadorDeFallas/1.0; +https://github.com/pacotato/identificador-de-fallas)';

/**
 * Validates that a URL is an http(s) public URL (prevents SSRF against localhost/private networks).
 */
export function isSafePublicImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isSpecialistFallaUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    return DEDICATED_FALLA_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
  } catch {
    return false;
  }
}

/**
 * Returns true ONLY if the match genuinely relates to Fallas de València
 * (prevents generic non-Fallas pages like Wikipedia's "Concorde airplane" from polluting results).
 */
export function isFallaRelevantMatch(match: LensMatch): boolean {
  if (match.isSpecialistSource || isSpecialistFallaUrl(match.link)) return true;
  const text = `${match.title} ${match.link} ${match.source ?? ''} ${match.pageSnippet ?? ''}`;
  return FALLA_RELEVANCE_REGEX.test(text);
}

export function rankLensMatches(matches: LensMatch[]): LensMatch[] {
  return [...matches].sort((a, b) => {
    // Exact visual matches come first!
    const aExact = a.isExactMatch ? 1 : 0;
    const bExact = b.isExactMatch ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;

    const aSpec = a.isSpecialistSource ? 1 : 0;
    const bSpec = b.isSpecialistSource ? 1 : 0;
    if (aSpec !== bSpec) return bSpec - aSpec;

    const aVal = /val[èe]ncia/i.test(`${a.title} ${a.link}`) ? 1 : 0;
    const bVal = /val[èe]ncia/i.test(`${b.title} ${b.link}`) ? 1 : 0;
    if (aVal !== bVal) return bVal - aVal;

    const aFalla = FALLA_RELEVANCE_REGEX.test(a.title) ? 1 : 0;
    const bFalla = FALLA_RELEVANCE_REGEX.test(b.title) ? 1 : 0;
    return bFalla - aFalla;
  });
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&laquo;/gi, '«')
    .replace(/&raquo;/gi, '»')
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractOgImage(html: string, baseUrl: string): string | null {
  const patterns = [
    /<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*content=["']([^"']+)["'][^>]*>/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*>/i,
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match?.[1]) {
      try {
        const resolved = new URL(decodeHtmlEntities(match[1]), baseUrl).toString();
        if (isSafePublicImageUrl(resolved) && !/logo|icon|avatar|favicon|placeholder/i.test(resolved)) {
          return resolved;
        }
      } catch {
        // ignore invalid url
      }
    }
  }
  return null;
}

function extractReadableSnippet(html: string): string | null {
  const parts: string[] = [];

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch?.[1]) {
    const t = decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, ' '));
    if (t.length > 4) parts.push(t);
  }

  const metaRegex =
    /<meta[^>]+(?:name|property)=["'](?:description|og:title|og:description)["'][^>]*content=["']([^"']+)["'][^>]*>/gi;
  const metaRegexRev =
    /<meta[^>]+content=["']([^"']+)["'][^>]*(?:name|property)=["'](?:description|og:title|og:description)["'][^>]*>/gi;

  const seen = new Set<string>();
  for (const re of [metaRegex, metaRegexRev]) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const val = decodeHtmlEntities(m[1]);
      if (val.length > 15 && !seen.has(val.toLowerCase())) {
        seen.add(val.toLowerCase());
        parts.push(val);
      }
    }
  }

  const cleaned = html
    .replace(/<(script|style|noscript|svg|nav|header|footer)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const h1Match = cleaned.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1Match?.[1]) {
    const h1 = decodeHtmlEntities(h1Match[1].replace(/<[^>]+>/g, ' '));
    if (h1.length > 4 && !seen.has(h1.toLowerCase())) {
      seen.add(h1.toLowerCase());
      parts.push(h1);
    }
  }

  const paragraphs: string[] = [];
  const pRegex = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let pm: RegExpExecArray | null;
  while ((pm = pRegex.exec(cleaned)) !== null && paragraphs.length < 3) {
    const pText = decodeHtmlEntities(pm[1].replace(/<[^>]+>/g, ' '));
    if (pText.length >= 35 && !/cookie|privacidad|suscr[íi]bete/i.test(pText)) {
      paragraphs.push(pText);
    }
  }
  if (paragraphs.length > 0) {
    parts.push(paragraphs.join(' '));
  }

  const combined = parts.join(' | ').trim();
  if (!combined) return null;
  return combined.slice(0, 650);
}

async function enrichTopLensMatches(matches: LensMatch[], maxPages = 4): Promise<number> {
  const candidates = matches
    .filter(
      (m) =>
        isSafePublicImageUrl(m.link) && !/\.(jpg|jpeg|png|webp|pdf)(\?|$)/i.test(m.link)
    )
    .slice(0, maxPages);

  let enriched = 0;

  await Promise.all(
    candidates.map(async (match) => {
      try {
        const res = await fetch(match.link, {
          headers: {
            'User-Agent': PAGE_FETCH_UA,
            Accept: 'text/html,application/xhtml+xml',
          },
          redirect: 'follow',
          signal: AbortSignal.timeout(4500),
        });
        if (!res.ok) return;
        const ct = res.headers.get('content-type') ?? '';
        if (!ct.includes('text/html') && !ct.includes('xhtml')) return;

        const html = (await res.text()).slice(0, 120_000);
        const snippet = extractReadableSnippet(html);
        if (snippet) {
          match.pageSnippet = match.pageSnippet
            ? `${match.pageSnippet} — ${snippet}`.slice(0, 720)
            : snippet;
          enriched += 1;
        }
        if (!match.thumbnail) {
          const ogImg = extractOgImage(html, match.link);
          if (ogImg) match.thumbnail = ogImg;
        }
      } catch {
        // Ignore slow/blocked pages
      }
    })
  );

  return enriched;
}

async function ensureUnderSerpApiSizeLimit(rawBuffer: Buffer): Promise<Buffer> {
  if (rawBuffer.byteLength <= 460 * 1024) {
    return rawBuffer;
  }
  let shrunk = await sharp(rawBuffer)
    .rotate()
    .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 76 })
    .toBuffer();

  if (shrunk.byteLength > 460 * 1024) {
    shrunk = await sharp(rawBuffer)
      .rotate()
      .resize(640, 640, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 65 })
      .toBuffer();
  }
  return shrunk;
}

async function runLensQuery(
  apiKey: string,
  imageId: string,
  textQuery?: string
): Promise<{ rawMatches: LensMatch[]; error?: string }> {
  const searchUrl = new URL('https://serpapi.com/search.json');
  searchUrl.searchParams.set('engine', 'google_lens');
  searchUrl.searchParams.set('image_id', imageId);
  if (textQuery) {
    searchUrl.searchParams.set('q', textQuery);
  }
  searchUrl.searchParams.set('type', 'all');
  searchUrl.searchParams.set('hl', 'es');
  searchUrl.searchParams.set('country', 'es');
  searchUrl.searchParams.set('api_key', apiKey);

  const lensRes = await fetch(searchUrl.toString(), {
    signal: AbortSignal.timeout(22000),
  });

  const lensJson = (await lensRes.json().catch(() => ({}))) as SerpApiLensResponse;
  if (!lensRes.ok || lensJson.error) {
    return {
      rawMatches: [],
      error: lensJson.error || `Error en Google Lens SerpApi (HTTP ${lensRes.status})`,
    };
  }

  const rawMatches: LensMatch[] = [];
  const seen = new Set<string>();

  for (const item of lensJson.knowledge_graph ?? []) {
    const title = [item.title, item.subtitle].filter(Boolean).join(' — ').trim();
    const link = item.link?.trim();
    if (!title || !link || seen.has(link)) continue;
    seen.add(link);
    rawMatches.push({
      title,
      link,
      source: 'Google Knowledge Graph',
      isSpecialistSource: isSpecialistFallaUrl(link),
    });
  }

  for (const item of lensJson.exact_matches ?? []) {
    const title = item.title?.trim();
    const link = item.link?.trim();
    if (!title || !link || seen.has(link)) continue;
    seen.add(link);
    rawMatches.push({
      title,
      link,
      source: item.source?.trim() || 'Exact match',
      thumbnail: item.thumbnail?.trim(),
      isExactMatch: true,
      isSpecialistSource: isSpecialistFallaUrl(link),
    });
  }

  for (const item of lensJson.visual_matches ?? []) {
    const title = item.title?.trim();
    const link = item.link?.trim();
    if (!title || !link || seen.has(link)) continue;
    seen.add(link);
    rawMatches.push({
      title,
      link,
      source: item.source?.trim(),
      thumbnail: item.thumbnail?.trim(),
      isExactMatch: false,
      isSpecialistSource: isSpecialistFallaUrl(link),
    });
    if (rawMatches.length >= 30) break;
  }

  return { rawMatches };
}

/**
 * Runs PURE visual Google Lens first (no `q` distortion so exact monument matches rank #1!),
 * filters strictly to Fallas-relevant pages, and only falls back to multisearch `q="falla valencia"`
 * if pure visual returns zero Fallas results.
 */
export async function searchWithSerpApiLens(params: {
  apiKey: string;
  imageBase64: string;
  mimeType: string;
}): Promise<LensSearchResult> {
  try {
    const cleanBase64 = params.imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    const rawBuffer = Buffer.from(cleanBase64, 'base64');
    const buffer = await ensureUnderSerpApiSizeLimit(rawBuffer);

    const form = new FormData();
    const blob = new Blob([new Uint8Array(buffer)], { type: 'image/jpeg' });
    form.append('image', blob, 'falla.jpg');
    form.append('api_key', params.apiKey);

    const uploadRes = await fetch('https://serpapi.com/image', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(15000),
    });

    const uploadJson = (await uploadRes.json().catch(() => ({}))) as SerpApiUploadResponse;
    if (!uploadRes.ok || !uploadJson.image_id) {
      return {
        matches: [],
        status: 'error',
        errorMessage:
          uploadJson.error || `Error al subir imagen a SerpApi (HTTP ${uploadRes.status})`,
        rawCount: 0,
        specialistCount: 0,
        enrichedPages: 0,
      };
    }

    // Pass A: Pure visual search (best for exact same falla photo!)
    const pureRes = await runLensQuery(params.apiKey, uploadJson.image_id);
    if (pureRes.error) {
      return {
        matches: [],
        status: 'error',
        errorMessage: pureRes.error,
        rawCount: 0,
        specialistCount: 0,
        enrichedPages: 0,
      };
    }

    let fallaOnly = rankLensMatches(pureRes.rawMatches.filter(isFallaRelevantMatch)).slice(0, 10);

    // Pass B: If pure visual returned 0 Fallas matches, try Fallas-scoped multisearch
    if (fallaOnly.length === 0) {
      const scopedRes = await runLensQuery(params.apiKey, uploadJson.image_id, 'falla valencia');
      if (!scopedRes.error) {
        fallaOnly = rankLensMatches(scopedRes.rawMatches.filter(isFallaRelevantMatch)).slice(0, 8);
      }
    }

    const specialistCount = fallaOnly.filter((m) => m.isSpecialistSource).length;

    if (fallaOnly.length === 0) {
      return {
        matches: [],
        status: 'no_matches',
        rawCount: 0,
        specialistCount: 0,
        enrichedPages: 0,
      };
    }

    const enrichedPages = await enrichTopLensMatches(fallaOnly, 4);

    return {
      matches: fallaOnly,
      status: 'ok',
      rawCount: fallaOnly.length,
      specialistCount,
      enrichedPages,
    };
  } catch (err) {
    return {
      matches: [],
      status: 'error',
      errorMessage: err instanceof Error ? err.message : 'Error de red con SerpApi.',
      rawCount: 0,
      specialistCount: 0,
      enrichedPages: 0,
    };
  }
}

/**
 * Automatic Stage-2 Fallas Detective Web Search via SerpApi Google Search.
 */
export async function searchFallasWebWithSerpApi(params: {
  apiKey: string;
  keywords: string[];
  category?: FallaCategory;
  yearHint?: number | null;
}): Promise<LensMatch[]> {
  const cleanKeywords = params.keywords
    .map((k) => k.trim())
    .filter((k) => k.length >= 3 && !/^(fallas?|falles|val[èe]ncia|monumento|ninot)$/i.test(k))
    .slice(0, 3);

  if (cleanKeywords.length === 0) return [];

  const queryParts = ['falla valencia', ...cleanKeywords];
  if (params.category === 'infantil') queryParts.push('infantil');
  if (params.yearHint) queryParts.push(String(params.yearHint));
  queryParts.push('artista');

  try {
    const searchUrl = new URL('https://serpapi.com/search.json');
    searchUrl.searchParams.set('engine', 'google');
    searchUrl.searchParams.set('q', queryParts.join(' '));
    searchUrl.searchParams.set('hl', 'es');
    searchUrl.searchParams.set('gl', 'es');
    searchUrl.searchParams.set('num', '8');
    searchUrl.searchParams.set('api_key', params.apiKey);

    const res = await fetch(searchUrl.toString(), {
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return [];

    const json = (await res.json().catch(() => ({}))) as SerpApiGoogleResponse;
    const matches: LensMatch[] = [];
    const seen = new Set<string>();

    for (const item of json.organic_results ?? []) {
      const title = item.title?.trim();
      const link = item.link?.trim();
      if (!title || !link || seen.has(link)) continue;
      seen.add(link);
      const candidate: LensMatch = {
        title,
        link,
        source: item.source?.trim() || item.displayed_link?.trim(),
        thumbnail: item.thumbnail?.trim(),
        isSpecialistSource: isSpecialistFallaUrl(link),
        pageSnippet: item.snippet?.trim(),
      };
      if (isFallaRelevantMatch(candidate)) {
        matches.push(candidate);
      }
    }

    const ranked = rankLensMatches(matches).slice(0, 6);
    if (ranked.length > 0) {
      await enrichTopLensMatches(ranked, 3);
    }
    return ranked;
  } catch {
    return [];
  }
}

export interface FoundReferencePhoto {
  imageUrl: string;
  pageUrl: string | null;
  sourceLabel: string;
}

/**
 * Finds a genuine reference photograph for a proposed falla so we can BOTH:
 * 1) Visually verify it side-by-side with Gemini (eliminating text-only false positives!)
 * 2) Show it side-by-side to the user ("¿Es esta falla?")
 */
export async function findReferenceImageForFalla(params: {
  commission?: string | null;
  year?: number | null;
  motto?: string | null;
  artist?: string | null;
  lensMatches?: LensMatch[];
  serpApiKey?: string;
}): Promise<FoundReferencePhoto | null> {
  // 1) Check already-found Lens/Detective matches that have a thumbnail AND mention this falla
  const yearStr = params.year ? String(params.year) : null;
  const commToken = (params.commission ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .find((w) => w.length >= 4 && !['falla', 'plaza', 'placa', 'calle', 'carrer', 'valencia'].includes(w));

  for (const m of params.lensMatches ?? []) {
    if (!m.thumbnail || !isSafePublicImageUrl(m.thumbnail)) continue;
    const text = `${m.title} ${m.link} ${m.pageSnippet ?? ''}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const yearMatch = !yearStr || text.includes(yearStr);
    const commMatch = !commToken || text.includes(commToken);
    if (yearMatch && commMatch) {
      return {
        imageUrl: m.thumbnail,
        pageUrl: m.link,
        sourceLabel: m.source || 'Google Lens',
      };
    }
  }

  // 2) Check local SQLite catalog (Wikimedia / Flickr / València Bocetos) — instant & 0 API!
  const localPhoto = findReferencePhotoByMetadata({
    commission: params.commission,
    year: params.year,
    motto: params.motto,
  });
  if (localPhoto && isSafePublicImageUrl(localPhoto.imageUrl)) {
    return localPhoto;
  }

  // 3) Free Wikimedia Commons search API (0 tokens, no API key)
  const queryTerms = [
    'falla',
    params.commission?.replace(/\(.*?\)/g, '').trim(),
    params.year ? String(params.year) : null,
    params.motto,
  ]
    .filter((v): v is string => Boolean(v && v.length > 0))
    .join(' ');

  if (queryTerms.length > 6) {
    try {
      const wmUrl = new URL('https://commons.wikimedia.org/w/api.php');
      wmUrl.searchParams.set('action', 'query');
      wmUrl.searchParams.set('generator', 'search');
      wmUrl.searchParams.set('gsrnamespace', '6');
      wmUrl.searchParams.set('gsrsearch', `${queryTerms} valencia`);
      wmUrl.searchParams.set('gsrlimit', '4');
      wmUrl.searchParams.set('prop', 'imageinfo');
      wmUrl.searchParams.set('iiprop', 'url|mime');
      wmUrl.searchParams.set('iiurlwidth', '640');
      wmUrl.searchParams.set('format', 'json');

      const wmRes = await fetch(wmUrl.toString(), {
        headers: { 'User-Agent': PAGE_FETCH_UA },
        signal: AbortSignal.timeout(6000),
      });
      if (wmRes.ok) {
        const wmJson = (await wmRes.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                title?: string;
                imageinfo?: Array<{
                  thumburl?: string;
                  url?: string;
                  descriptionurl?: string;
                  mime?: string;
                }>;
              }
            >;
          };
        };
        for (const page of Object.values(wmJson.query?.pages ?? {})) {
          const ii = page.imageinfo?.[0];
          const imgUrl = ii?.thumburl || ii?.url;
          if (!imgUrl || !ii?.mime?.startsWith('image/')) continue;
          const titleLower = (page.title ?? '').toLowerCase();
          if (yearStr && !titleLower.includes(yearStr)) continue;
          if (isSafePublicImageUrl(imgUrl)) {
            return {
              imageUrl: imgUrl,
              pageUrl: ii.descriptionurl ?? null,
              sourceLabel: 'Wikimedia Commons',
            };
          }
        }
      }
    } catch {
      // ignore Wikimedia search timeout
    }
  }

  // 4) SerpApi Google Images fallback (finds exact photo of the proposed falla on Cendra/BDFallas/press)
  if (params.serpApiKey && (params.commission || params.motto)) {
    const imgQuery = [
      'falla',
      params.commission?.replace(/\(.*?\)/g, '').trim(),
      params.year ? String(params.year) : null,
      params.motto ? `"${params.motto}"` : null,
      'valencia',
    ]
      .filter(Boolean)
      .join(' ');

    try {
      const searchUrl = new URL('https://serpapi.com/search.json');
      searchUrl.searchParams.set('engine', 'google_images');
      searchUrl.searchParams.set('q', imgQuery);
      searchUrl.searchParams.set('hl', 'es');
      searchUrl.searchParams.set('gl', 'es');
      searchUrl.searchParams.set('api_key', params.serpApiKey);

      const res = await fetch(searchUrl.toString(), {
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const json = (await res.json()) as SerpApiImagesResponse;
        for (const item of (json.images_results ?? []).slice(0, 6)) {
          const imgUrl = item.thumbnail?.trim() || item.original?.trim();
          if (!imgUrl || !isSafePublicImageUrl(imgUrl)) continue;
          const combined = `${item.title ?? ''} ${item.link ?? ''}`.toLowerCase();
          if (/logo|escudo|boceto|mapa/i.test(combined) && !/falla/i.test(combined)) continue;
          return {
            imageUrl: imgUrl,
            pageUrl: item.link?.trim() || null,
            sourceLabel: item.source?.trim() || 'Google Images',
          };
        }
      }
    } catch {
      // ignore
    }
  }

  return null;
}

/**
 * Fetches a compact photo gallery (up to 6 photos) specifically depicting a confirmed falla,
 * combining local SQLite catalog photos, Wikimedia Commons search, and SerpApi Google Images.
 */
export async function findGalleryPhotosForFalla(params: {
  commission?: string | null;
  year?: number | null;
  motto?: string | null;
  artist?: string | null;
  seedImageUrl?: string | null;
  seedPageUrl?: string | null;
  seedSourceLabel?: string | null;
  serpApiKey?: string;
  limit?: number;
}): Promise<GalleryPhoto[]> {
  const maxPhotos = Math.min(8, Math.max(1, params.limit ?? 6));
  const photos: GalleryPhoto[] = [];
  const seenUrls = new Set<string>();

  const addPhoto = (p: GalleryPhoto) => {
    if (photos.length >= maxPhotos) return;
    if (!p.imageUrl || !isSafePublicImageUrl(p.imageUrl) || seenUrls.has(p.imageUrl)) return;
    seenUrls.add(p.imageUrl);
    photos.push(p);
  };

  if (params.seedImageUrl) {
    addPhoto({
      imageUrl: params.seedImageUrl,
      pageUrl: params.seedPageUrl ?? null,
      title: [params.commission, params.year].filter(Boolean).join(' · ') || null,
      sourceLabel: params.seedSourceLabel ?? null,
    });
  }

  // 1) Local SQLite catalog (Wikimedia, Flickr, Open Data València) — instant & 0 API
  const localHits = findReferenceGalleryByMetadata(
    {
      commission: params.commission,
      year: params.year,
      motto: params.motto,
    },
    maxPhotos
  );
  for (const hit of localHits) {
    addPhoto(hit);
  }

  const yearStr = params.year ? String(params.year) : null;
  const cleanCommission = params.commission?.replace(/\(.*?\)/g, '').trim() || null;

  // 2) Wikimedia Commons search API (free, no key)
  if (photos.length < maxPhotos && (cleanCommission || params.motto)) {
    const queryTerms = ['falla', cleanCommission, yearStr, params.motto, 'valencia']
      .filter((v): v is string => Boolean(v && v.length > 0))
      .join(' ');
    try {
      const wmUrl = new URL('https://commons.wikimedia.org/w/api.php');
      wmUrl.searchParams.set('action', 'query');
      wmUrl.searchParams.set('generator', 'search');
      wmUrl.searchParams.set('gsrnamespace', '6');
      wmUrl.searchParams.set('gsrsearch', queryTerms);
      wmUrl.searchParams.set('gsrlimit', '8');
      wmUrl.searchParams.set('prop', 'imageinfo');
      wmUrl.searchParams.set('iiprop', 'url|mime');
      wmUrl.searchParams.set('iiurlwidth', '640');
      wmUrl.searchParams.set('format', 'json');

      const wmRes = await fetch(wmUrl.toString(), {
        headers: { 'User-Agent': PAGE_FETCH_UA },
        signal: AbortSignal.timeout(6000),
      });
      if (wmRes.ok) {
        const wmJson = (await wmRes.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                title?: string;
                imageinfo?: Array<{
                  thumburl?: string;
                  url?: string;
                  descriptionurl?: string;
                  mime?: string;
                }>;
              }
            >;
          };
        };
        for (const page of Object.values(wmJson.query?.pages ?? {})) {
          if (photos.length >= maxPhotos) break;
          const ii = page.imageinfo?.[0];
          const imgUrl = ii?.thumburl || ii?.url;
          if (!imgUrl || !ii?.mime?.startsWith('image/')) continue;
          const titleClean = (page.title ?? '').replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '');
          if (yearStr && !titleClean.includes(yearStr)) continue;
          addPhoto({
            imageUrl: imgUrl,
            pageUrl: ii.descriptionurl ?? null,
            title: titleClean,
            sourceLabel: 'Wikimedia Commons',
          });
        }
      }
    } catch {
      // ignore timeout
    }
  }

  // 3) SerpApi Google Images (if we still have fewer than 4 photos and a key is available)
  if (photos.length < 4 && params.serpApiKey && (cleanCommission || params.motto)) {
    const imgQuery = [
      'falla',
      cleanCommission ? `"${cleanCommission}"` : null,
      yearStr,
      params.motto ? `"${params.motto}"` : null,
      'valencia',
    ]
      .filter(Boolean)
      .join(' ');
    try {
      const searchUrl = new URL('https://serpapi.com/search.json');
      searchUrl.searchParams.set('engine', 'google_images');
      searchUrl.searchParams.set('q', imgQuery);
      searchUrl.searchParams.set('hl', 'es');
      searchUrl.searchParams.set('gl', 'es');
      searchUrl.searchParams.set('api_key', params.serpApiKey);

      const res = await fetch(searchUrl.toString(), {
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const json = (await res.json()) as SerpApiImagesResponse;
        for (const item of (json.images_results ?? []).slice(0, 10)) {
          if (photos.length >= maxPhotos) break;
          const imgUrl = item.thumbnail?.trim() || item.original?.trim();
          if (!imgUrl) continue;
          const hay = `${item.title ?? ''} ${item.link ?? ''}`.toLowerCase();
          if (/logo|escudo|mapa|plano|cartel\s+oficial/i.test(hay)) continue;
          if (yearStr && !hay.includes(yearStr) && photos.length >= 2) continue;
          addPhoto({
            imageUrl: imgUrl,
            pageUrl: item.link?.trim() || null,
            title: item.title?.trim() || null,
            sourceLabel: item.source?.trim() || 'Google Images',
          });
        }
      }
    } catch {
      // ignore
    }
  }

  return photos;
}

/**
 * Downloads and resizes an external reference image to a lightweight JPEG base64 for 2-image Gemini verification.
 */
export async function fetchReferenceImageAsBase64(imageUrl: string): Promise<string | null> {
  if (!isSafePublicImageUrl(imageUrl)) return null;
  try {
    const res = await fetch(imageUrl, {
      headers: { 'User-Agent': PAGE_FETCH_UA },
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.startsWith('image/')) return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength < 500 || arr.byteLength > 8 * 1024 * 1024) return null;

    const resized = await sharp(Buffer.from(arr))
      .rotate()
      .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 78 })
      .toBuffer();

    return resized.toString('base64');
  } catch {
    return null;
  }
}
