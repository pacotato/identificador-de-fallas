import sharp from 'sharp';
import type { FallaCategory, LensMatch, LensSearchResult } from './types.js';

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

async function enrichTopLensMatches(matches: LensMatch[], maxPages = 3): Promise<number> {
  const candidates = matches
    .filter((m) => /^https?:\/\//i.test(m.link) && !/\.(jpg|jpeg|png|webp|pdf)(\?|$)/i.test(m.link))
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

/**
 * Runs a Fallas-targeted Google Lens search via SerpApi (passing `q="falla valencia"`!)
 * and strictly filters out generic non-Fallas matches (like airplane/animal Wikipedia pages).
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

    const searchUrl = new URL('https://serpapi.com/search.json');
    searchUrl.searchParams.set('engine', 'google_lens');
    searchUrl.searchParams.set('image_id', uploadJson.image_id);
    searchUrl.searchParams.set('q', 'falla valencia');
    searchUrl.searchParams.set('type', 'all');
    searchUrl.searchParams.set('hl', 'es');
    searchUrl.searchParams.set('country', 'es');
    searchUrl.searchParams.set('api_key', params.apiKey);

    const lensRes = await fetch(searchUrl.toString(), {
      signal: AbortSignal.timeout(22000),
    });

    const lensJson = (await lensRes.json().catch(() => ({}))) as SerpApiLensResponse;
    if (!lensRes.ok || lensJson.error) {
      return {
        matches: [],
        status: 'error',
        errorMessage:
          lensJson.error || `Error en Google Lens SerpApi (HTTP ${lensRes.status})`,
        rawCount: 0,
        specialistCount: 0,
        enrichedPages: 0,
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
        source: item.source?.trim() || 'Coincidencia exacta',
        thumbnail: item.thumbnail?.trim(),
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
        isSpecialistSource: isSpecialistFallaUrl(link),
      });
      if (rawMatches.length >= 30) break;
    }

    // Strictly keep ONLY Fallas-relevant matches (discard generic airplane/object noise!)
    const fallaOnly = rankLensMatches(rawMatches.filter(isFallaRelevantMatch)).slice(0, 10);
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

    const enrichedPages = await enrichTopLensMatches(fallaOnly, 3);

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
 * Automatic Stage-2 Fallas Detective Web Search via SerpApi Google Search:
 * Takes visual motifs extracted by Gemini (e.g. ["Concorde", "avión"]) and searches specifically
 * for Fallas de València articles (Cendra Digital, BDFallas, Distrito Fallas, Fallas.com, prensa),
 * then reads the top 3 matching pages so Pass 2 can verify year, artist & commission with real proof.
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
