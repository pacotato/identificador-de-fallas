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
  'vivelasfallas.es',
  'jcf.es',
  'fallers.es',
  'totfalles.com',
  'fotosfallas.com',
  'fallasvlc.com',
  'fallasdeespecial.com',
  'artistasfallerosgremio.com',
  'josesorianoizquierdo.es',
  'hablemosdefallas.es',
  'fallaloratpenat.com',
  'falladelpilar.com',
  'ciberfallas.com',
];

/**
 * Archive, video, press and collectibles domains that frequently host authentic
 * historical Fallas footage/photos whose title/URL may NOT contain the word "falla"
 * (e.g. RTVE NO-DO reels, Filmoteca, Bivaldi, Europeana, Todocolección, YouTube).
 * Candidates from these hosts are enriched first before applying Fallas relevance filtering.
 */
const ARCHIVE_MEDIA_DOMAINS = [
  'rtve.es',
  'bivaldi.gva.es',
  'europeana.eu',
  'todocoleccion.net',
  'delcampe.net',
  'youtube.com',
  'youtu.be',
  'archive.org',
  'datos.bne.es',
  'hemerotecadigital.bne.es',
  'museufaller.com',
  'valencia.es',
  'cultura.gva.es',
  'filmoteca',
];

const FALLA_RELEVANCE_REGEX =
  /\bfall[ae]s?\b|\bninots?\b|\bplant[àa]\b|\bcrem[àa]\b|\bsecci[óo]n?\s+especial\b|\bjunta\s+central\s+fallera\b|\bcendra\s+digital\b|\bbdfallas\b|\bdistritofallas\b|\bactualidad\s+fallera\b|\bartista\s+faller|\bcomisi[óo]n\s+faller|\bcomissi[óo]\s+faller|\bmuseu\s+faller\b|\bmuseo\s+fallero\b|\bllibret\b|\bmonument[o]?\s+faller/i;

/**
 * Rejects Fallas-world pages that are about people/events/costumes (Falleras Mayores,
 * Corte de Honor, Indumentaria, Exaltación, Ofrenda, Mascletà, Crida) rather than monuments!
 */
const NON_MONUMENT_FALLA_EVENT_REGEX =
  /\bfallera(?:s)?\s+mayor(?:es)?\b|\bcorte\s+de\s+honor\b|\bcort\s+d['’]honor\b|\bexaltaci[óo]n?\b|\bproclamaci[óo]n?\b|\bnombramiento\b|\bindumentaria\b|\btraje\s+de\s+fallera\b|\bvestid[oa]\s+de\s+fallera\b|\bmanteleta|\bpeineta|\baderezo|\bofrenda\b|\bofrena\b|\bmasclet[àa]\b|\bcrida\b|\bdespert[àa]\b|\bcabalgata\b|\bcavalcada\b|\bbesamanos\b|\bpresentaci[óo]n\s+de\s+las?\s+fallera|\belecci[óo]n\s+de\s+las?\s+fallera|\bfotograf[íi]as?\s+oficiales?\s+de\s+las?\s+fallera/i;

const EXPLICIT_MONUMENT_SIGNAL_REGEX =
  /\bmonumento|\bninot|\bboceto|\besb[òo]s|\bremate|\bplant[àa]\b|\bcrem[àa]\b|\bsecci[óo]n\s+especial|\bfalla\s+(?:municipal|grande|gran|infantil|del\s+ayuntamiento|de\s+l['’]ajuntament)/i;

const PAGE_FETCH_UA =
  'Mozilla/5.0 (compatible; IdentificadorDeFallas/1.0; +https://github.com/pacotato/identificador-de-fallas)';

const SKETCH_SIGNAL_REGEX =
  /\bboceto|\besb[oòó]s|\bmaqueta|\bprojecte\b|\bdibujo|\bsketch|_(?:bm|bi)\.(?:jpe?g|png|webp)|fallasvalencia\/\d{4}_\d+_/i;

export function isLikelySketchImage(
  url?: string | null,
  title?: string | null,
  sourceLabel?: string | null
): boolean {
  const hay = `${url ?? ''} ${title ?? ''} ${sourceLabel ?? ''}`;
  return SKETCH_SIGNAL_REGEX.test(hay);
}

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

export function isArchiveMediaUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    return ARCHIVE_MEDIA_DOMAINS.some((domain) =>
      domain.includes('.')
        ? host === domain || host.endsWith(`.${domain}`)
        : host.includes(domain)
    );
  } catch {
    return false;
  }
}

export function isArchiveOrExactCandidate(match: LensMatch): boolean {
  const titleAndUrl = `${match.title} ${match.link}`;
  if (
    NON_MONUMENT_FALLA_EVENT_REGEX.test(titleAndUrl) &&
    !EXPLICIT_MONUMENT_SIGNAL_REGEX.test(titleAndUrl)
  ) {
    return false;
  }
  return Boolean(match.isExactMatch || isArchiveMediaUrl(match.link));
}

/**
 * Returns true ONLY if the match genuinely relates to Fallas de València
 * (prevents generic non-Fallas pages like Wikipedia's "Concorde airplane" from polluting results).
 */
export function isFallaRelevantMatch(match: LensMatch): boolean {
  const titleAndUrl = `${match.title} ${match.link}`;
  // Strictly block pages about Falleras Mayores / Indumentaria / Ofrenda / Mascletà unless clearly about a monument
  if (
    NON_MONUMENT_FALLA_EVENT_REGEX.test(titleAndUrl) &&
    !EXPLICIT_MONUMENT_SIGNAL_REGEX.test(titleAndUrl)
  ) {
    return false;
  }
  if (match.isSpecialistSource || isSpecialistFallaUrl(match.link)) return true;
  const text = `${titleAndUrl} ${match.source ?? ''} ${match.pageSnippet ?? ''}`;
  return FALLA_RELEVANCE_REGEX.test(text);
}

/**
 * Splits raw Lens/Web matches into confirmed Fallas matches and rescue candidates
 * (exact visual matches or archive/video hosts whose titles may omit the word "falla").
 * Enriches rescue candidates FIRST so pages like RTVE/NO-DO are not silently dropped
 * before checking their actual meta description / JSON-LD / body text!
 */
export async function filterAndEnrichLensMatches(
  rawMatches: LensMatch[],
  maxEnrich = 4
): Promise<{ matches: LensMatch[]; enrichedPages: number }> {
  const directMatches: LensMatch[] = [];
  const rescueCandidates: LensMatch[] = [];

  for (const m of rawMatches) {
    if (isFallaRelevantMatch(m)) {
      directMatches.push(m);
    } else if (isArchiveOrExactCandidate(m)) {
      rescueCandidates.push(m);
    }
  }

  let enrichedPages = 0;

  // Enrich rescue candidates BEFORE filtering them out (prioritizing exact matches + archive hosts)
  if (rescueCandidates.length > 0) {
    rescueCandidates.sort((a, b) => {
      const aExact = a.isExactMatch ? 1 : 0;
      const bExact = b.isExactMatch ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      const aArch = isArchiveMediaUrl(a.link) ? 1 : 0;
      const bArch = isArchiveMediaUrl(b.link) ? 1 : 0;
      return bArch - aArch;
    });
    const toProbe = rescueCandidates.slice(0, 4);
    enrichedPages += await enrichTopLensMatches(toProbe, toProbe.length);

    for (const m of toProbe) {
      if (isFallaRelevantMatch(m)) {
        directMatches.push(m);
      } else if (
        m.isExactMatch &&
        isArchiveMediaUrl(m.link) &&
        directMatches.filter((x) => !isFallaRelevantMatch(x)).length < 2
      ) {
        // Keep exact matches on archive/video hosts (e.g. JS-rendered RTVE Play pages
        // whose HTML doesn't include "falla" in the initial payload) so Gemini can inspect them.
        directMatches.push(m);
      }
    }
  }

  const ranked = rankLensMatches(directMatches).slice(0, 10);
  const needsEnrich = ranked.filter((m) => !m.pageSnippet || m.pageSnippet.length < 40);
  if (needsEnrich.length > 0 && maxEnrich > 0) {
    enrichedPages += await enrichTopLensMatches(needsEnrich, maxEnrich);
  }

  return { matches: ranked, enrichedPages };
}

const GENERIC_NON_MONUMENT_PAGE_RE =
  /\/artista\/|\/artistas\/|\/tag\/|\/categoria\/|\/category\/|nos-ha-dejado|fallece|fallecimiento|ha muerto|obituario|en memoria|exposición|exposicion|semana santa/i;

export function rankLensMatches(matches: LensMatch[]): LensMatch[] {
  return [...matches].sort((a, b) => {
    // Exact visual matches come first!
    const aExact = a.isExactMatch ? 1 : 0;
    const bExact = b.isExactMatch ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;

    // Demote generic artist profile/tag/obituary pages below specific monument/archive hits
    const aGen = GENERIC_NON_MONUMENT_PAGE_RE.test(`${a.title} ${a.link}`) ? 1 : 0;
    const bGen = GENERIC_NON_MONUMENT_PAGE_RE.test(`${b.title} ${b.link}`) ? 1 : 0;
    if (aGen !== bGen) return aGen - bGen;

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

const SITE_CHROME_HEADER_RE =
  /\b(?:site-header|main-header|page-header-nav|masthead|navbar|topbar|global-header)\b|role=["']banner["']|data-site-header/i;

const RELATED_SECTION_RE =
  /\b(?:monument-context|related-posts|related-articles|related-works|jp-relatedposts|otras-obras)\b|aria-label=["'][^"']*obras relacionadas[^"']*["']/i;

/**
 * Removes balanced HTML blocks matching `openTagTest` (handles nested tags of the same name,
 * e.g. `<section class="monument-context">...<section>...</section>...</section>`).
 */
function removeBalancedBlocks(
  html: string,
  tagName: string,
  openTagTest: (openTag: string) => boolean
): string {
  const tokenRe = new RegExp(`<(\\/)?${tagName}\\b[^>]*>`, 'gi');
  let out = '';
  let lastIdx = 0;
  let skipping = false;
  let depth = 0;
  let m: RegExpExecArray | null;

  while ((m = tokenRe.exec(html)) !== null) {
    const isClosing = Boolean(m[1]);
    if (!skipping) {
      if (!isClosing && openTagTest(m[0])) {
        out += html.slice(lastIdx, m.index) + ' ';
        skipping = true;
        depth = 1;
      }
    } else {
      if (!isClosing) {
        depth++;
      } else {
        depth--;
        if (depth <= 0) {
          skipping = false;
          lastIdx = m.index + m[0].length;
        }
      }
    }
  }
  if (!skipping) {
    out += html.slice(lastIdx);
  }
  return out;
}

/**
 * Extracts the main article/dossier HTML while preserving content `<header>` elements
 * (such as BDFallas's `<header class="monument-dossier-hero">`) and excluding site chrome
 * (`<header class="site-header">`, `<nav>`, `<footer>`, `<aside>`) and related-works grids.
 */
function extractPrimaryHtmlBody(html: string): string {
  const articleMatch = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = !articleMatch ? html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) : null;
  let scope = articleMatch?.[1] ?? mainMatch?.[1] ?? html;

  scope = scope
    .replace(/<(script|style|noscript|svg|nav|footer|aside|form)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  // Only strip site-level navigation headers, NEVER dossier/article `<header>` blocks!
  scope = removeBalancedBlocks(scope, 'header', (openTag) => SITE_CHROME_HEADER_RE.test(openTag));
  // Strip "Obras relacionadas" / "Otras obras del artista" grids so they never pollute metadata or gallery
  scope = removeBalancedBlocks(scope, 'section', (openTag) => RELATED_SECTION_RE.test(openTag));

  return scope;
}

function extractJsonLdSummaryParts(html: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (val: string) => {
    const clean = decodeHtmlEntities(val).trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean.slice(0, 240));
  };

  const ldRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch: RegExpExecArray | null;
  while ((ldMatch = ldRegex.exec(html)) !== null && out.length < 8) {
    try {
      const rawJson = ldMatch[1].trim();
      if (!rawJson) continue;
      const parsed = JSON.parse(rawJson) as Record<string, unknown> | Array<Record<string, unknown>>;
      const items = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed['@graph'])
          ? (parsed['@graph'] as Array<Record<string, unknown>>)
          : [parsed];
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const itemType = String(item['@type'] ?? '');
        if (/VisualArtwork|Sculpture|CreativeWork|Article|NewsArticle/i.test(itemType)) {
          const name = typeof item.name === 'string' ? decodeHtmlEntities(item.name).trim() : '';
          const dateCreated =
            typeof item.dateCreated === 'string' || typeof item.dateCreated === 'number'
              ? String(item.dateCreated).trim()
              : '';
          const creatorObj = item.creator as { name?: unknown } | string | undefined;
          const authorObj = item.author as { name?: unknown } | string | undefined;
          const creatorName =
            typeof creatorObj === 'string'
              ? decodeHtmlEntities(creatorObj).trim()
              : typeof creatorObj?.name === 'string'
                ? decodeHtmlEntities(creatorObj.name).trim()
                : typeof authorObj === 'string'
                  ? decodeHtmlEntities(authorObj).trim()
                  : typeof authorObj?.name === 'string'
                    ? decodeHtmlEntities(authorObj.name).trim()
                    : '';
          const desc =
            typeof item.description === 'string' ? decodeHtmlEntities(item.description).trim() : '';
          const structured = [
            name ? `Obra/Comisión: ${name}` : '',
            dateCreated ? `Año: ${dateCreated}` : '',
            creatorName ? `Artista: ${creatorName}` : '',
            desc && !/^ficha de la falla\b/i.test(desc) ? `Lema/Descripción: ${desc}` : '',
          ]
            .filter(Boolean)
            .join(' · ');
          if (structured.length >= 8) add(structured);
        }

        for (const key of ['headline', 'name', 'description', 'uploadDate', 'datePublished']) {
          const val = item?.[key];
          if (typeof val === 'string') {
            const clean = decodeHtmlEntities(val).trim();
            if (clean.length >= 8) add(clean);
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return out;
}

export function extractReadableSnippet(html: string): string | null {
  const parts: string[] = [];
  const seen = new Set<string>();
  const addPart = (val: string) => {
    const clean = val.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    parts.push(clean);
  };

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch?.[1]) {
    const t = decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, ' '));
    if (t.length > 4) addPart(t);
  }

  for (const ldPart of extractJsonLdSummaryParts(html).slice(0, 3)) {
    addPart(ldPart);
  }

  const metaRegex =
    /<meta[^>]+(?:name|property)=["'](?:description|og:title|og:description)["'][^>]*content=["']([^"']+)["'][^>]*>/gi;
  const metaRegexRev =
    /<meta[^>]+content=["']([^"']+)["'][^>]*(?:name|property)=["'](?:description|og:title|og:description)["'][^>]*>/gi;

  for (const re of [metaRegex, metaRegexRev]) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const val = decodeHtmlEntities(m[1]);
      if (val.length > 15) addPart(val);
    }
  }

  const cleaned = extractPrimaryHtmlBody(html);

  const h1Match = cleaned.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1Match?.[1]) {
    const h1 = decodeHtmlEntities(h1Match[1].replace(/<[^>]+>/g, ' '));
    if (h1.length > 4) addPart(h1);
  }

  // Extract structured definition lists (<dt>Label</dt><dd>Value</dd>) used by archive dossiers (e.g. BDFallas)
  const dlPairs: string[] = [];
  const dtddRe = /<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi;
  let dm: RegExpExecArray | null;
  while ((dm = dtddRe.exec(cleaned)) !== null && dlPairs.length < 8) {
    const k = decodeHtmlEntities(dm[1].replace(/<[^>]+>/g, ' '));
    const v = decodeHtmlEntities(dm[2].replace(/<[^>]+>/g, ' '));
    if (k && v && k.length <= 40 && v.length <= 120) {
      dlPairs.push(`${k}: ${v}`);
    }
  }
  if (dlPairs.length > 0) {
    addPart(dlPairs.join(' · '));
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
    addPart(paragraphs.join(' '));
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

    let enrichedTotal = 0;
    let filtered = await filterAndEnrichLensMatches(pureRes.rawMatches, 4);
    let fallaOnly = filtered.matches;
    enrichedTotal += filtered.enrichedPages;

    // Pass B: Scoped multisearch costs a SECOND SerpApi credit — only run when extra calls are explicitly allowed
    if (fallaOnly.length === 0 && process.env.SERPAPI_ALLOW_EXTRA_CALLS === 'true') {
      const scopedRes = await runLensQuery(params.apiKey, uploadJson.image_id, 'falla valencia');
      if (!scopedRes.error) {
        filtered = await filterAndEnrichLensMatches(scopedRes.rawMatches, 4);
        fallaOnly = filtered.matches.slice(0, 8);
        enrichedTotal += filtered.enrichedPages;
      }
    }

    const specialistCount = fallaOnly.filter((m) => m.isSpecialistSource).length;

    if (fallaOnly.length === 0) {
      return {
        matches: [],
        status: 'no_matches',
        rawCount: 0,
        specialistCount: 0,
        enrichedPages: enrichedTotal,
      };
    }

    return {
      matches: fallaOnly,
      status: 'ok',
      rawCount: fallaOnly.length,
      specialistCount,
      enrichedPages: enrichedTotal,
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

export interface GoogleCloudVisionWebDetection {
  webEntities?: Array<{ entityId?: string; score?: number; description?: string }>;
  fullMatchingImages?: Array<{ url?: string; score?: number }>;
  partialMatchingImages?: Array<{ url?: string; score?: number }>;
  pagesWithMatchingImages?: Array<{
    url?: string;
    score?: number;
    pageTitle?: string;
    fullMatchingImages?: Array<{ url?: string; score?: number }>;
    partialMatchingImages?: Array<{ url?: string; score?: number }>;
  }>;
  visuallySimilarImages?: Array<{ url?: string; score?: number }>;
  bestGuessLabels?: Array<{ label?: string; languageCode?: string }>;
}

function safeHostnameLabel(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return 'Web';
  }
}

function stripHtmlTags(text: string): string {
  return text.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

const GENERIC_VISION_ENTITY_REGEX =
  /^(facade|statue|sculpture|building|architecture|art|tourism|tourist attraction|street|sky|city|landmark|monument|crowd|people|event|festival|carnival|snapshot|photography|night|day|lighting|urban area|window|balcony|roof|house|town|neighborhood|metropolitan area|public space|plaza|square|spanish|spain|valencia|comunidad valenciana)$/i;

/**
 * Extracts useful Fallas-specific hint keywords from Cloud Vision `bestGuessLabels` & `webEntities`
 * (filters out generic terms like "facade", "statue", "tourism").
 */
export function extractVisionHintKeywords(
  web: GoogleCloudVisionWebDetection | undefined
): string[] {
  if (!web) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (raw: string | undefined) => {
    const clean = (raw ?? '').trim();
    if (clean.length < 3 || clean.length > 60) return;
    if (GENERIC_VISION_ENTITY_REGEX.test(clean)) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };
  for (const label of web.bestGuessLabels ?? []) add(label.label);
  for (const ent of web.webEntities ?? []) {
    if ((ent.score ?? 0) >= 0.45) add(ent.description);
    if (out.length >= 6) break;
  }
  return out.slice(0, 6);
}

/**
 * Converts a Google Cloud Vision `WEB_DETECTION` payload into normalized `LensMatch` candidates.
 */
export function extractMatchesFromGoogleCloudVision(
  web: GoogleCloudVisionWebDetection | undefined
): LensMatch[] {
  if (!web) return [];
  const rawMatches: LensMatch[] = [];
  const seen = new Set<string>();

  for (const page of web.pagesWithMatchingImages ?? []) {
    const link = page.url?.trim();
    if (!link || seen.has(link) || !/^https?:\/\//i.test(link)) continue;
    seen.add(link);
    const title = stripHtmlTags(page.pageTitle ?? '') || safeHostnameLabel(link);
    const hasFull = (page.fullMatchingImages?.length ?? 0) > 0;
    const thumbnail =
      page.fullMatchingImages?.[0]?.url?.trim() ||
      page.partialMatchingImages?.[0]?.url?.trim() ||
      undefined;
    rawMatches.push({
      title,
      link,
      source: safeHostnameLabel(link),
      thumbnail,
      isExactMatch: hasFull,
      isSpecialistSource: isSpecialistFallaUrl(link),
    });
    if (rawMatches.length >= 25) return rawMatches;
  }

  const guessLabel = web.bestGuessLabels?.[0]?.label?.trim() || '';
  for (const item of [
    ...(web.fullMatchingImages ?? []),
    ...(web.partialMatchingImages ?? []),
    ...(web.visuallySimilarImages ?? []),
  ]) {
    const link = item.url?.trim();
    if (!link || seen.has(link) || !/^https?:\/\//i.test(link)) continue;
    if (!isSpecialistFallaUrl(link) && !isArchiveMediaUrl(link)) continue;
    seen.add(link);
    rawMatches.push({
      title: guessLabel || safeHostnameLabel(link),
      link,
      source: safeHostnameLabel(link),
      thumbnail: link,
      isExactMatch: Boolean(web.fullMatchingImages?.includes(item)),
      isSpecialistSource: isSpecialistFallaUrl(link),
    });
    if (rawMatches.length >= 30) break;
  }

  return rawMatches;
}

/**
 * Official Google Cloud Vision API `WEB_DETECTION` reverse image search.
 * Separate free tier: 1,000 units/month (1 request = 1 unit since we only request WEB_DETECTION).
 */
export async function searchWithGoogleCloudVision(params: {
  apiKey: string;
  imageBase64: string;
}): Promise<LensSearchResult> {
  try {
    const cleanBase64 = params.imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    const rawBuffer = Buffer.from(cleanBase64, 'base64');
    const resizedBuffer = await ensureUnderSerpApiSizeLimit(rawBuffer);

    const endpoint = `https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(params.apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          {
            image: { content: resizedBuffer.toString('base64') },
            features: [{ type: 'WEB_DETECTION', maxResults: 15 }],
          },
        ],
      }),
      signal: AbortSignal.timeout(18000),
    });

    const json = (await res.json().catch(() => ({}))) as {
      responses?: Array<{
        webDetection?: GoogleCloudVisionWebDetection;
        error?: { message?: string };
      }>;
      error?: { message?: string };
    };

    const firstResp = json.responses?.[0];
    const apiErr = json.error?.message || firstResp?.error?.message;
    if (!res.ok || apiErr) {
      return {
        matches: [],
        status: 'error',
        errorMessage: apiErr || `Error en Google Cloud Vision (HTTP ${res.status})`,
        rawCount: 0,
        specialistCount: 0,
        enrichedPages: 0,
      };
    }

    const rawMatches = extractMatchesFromGoogleCloudVision(firstResp?.webDetection);
    const hintKeywords = extractVisionHintKeywords(firstResp?.webDetection);
    const filtered = await filterAndEnrichLensMatches(rawMatches, 4);
    const fallaOnly = filtered.matches;
    const specialistCount = fallaOnly.filter((m) => m.isSpecialistSource).length;

    if (fallaOnly.length === 0) {
      return {
        matches: [],
        status: 'no_matches',
        rawCount: 0,
        specialistCount: 0,
        enrichedPages: filtered.enrichedPages,
        hintKeywords,
      };
    }

    return {
      matches: fallaOnly,
      status: 'ok',
      rawCount: fallaOnly.length,
      specialistCount,
      enrichedPages: filtered.enrichedPages,
      hintKeywords,
    };
  } catch (err) {
    return {
      matches: [],
      status: 'error',
      errorMessage: err instanceof Error ? err.message : 'Error de red con Google Cloud Vision.',
      rawCount: 0,
      specialistCount: 0,
      enrichedPages: 0,
    };
  }
}

/**
 * Builds the Stage-2 SerpApi Google query. For historical/archive/sepia images
 * (e.g. RTVE NO-DO stills), drops the strict "artista" requirement and targets
 * archival terms so historic video/postcard pages are not missed.
 */
export function buildDetectiveWebQueries(params: {
  keywords: string[];
  category?: FallaCategory;
  yearHint?: number | null;
  isHistoricalOrArchive?: boolean;
  archiveSourceHint?: string | null;
}): string[] {
  const cleanKeywords = params.keywords
    .map((k) => k.trim())
    .filter((k) => k.length >= 3 && !/^(fallas?|falles|val[èe]ncia|monumento|ninot)$/i.test(k))
    .slice(0, 4);

  const queries: string[] = [];

  if (params.isHistoricalOrArchive || params.archiveSourceHint) {
    const archiveKw = cleanKeywords.filter(
      (k) => !/^(rtve(?:\.es)?|no-?do|tve|archivo|filmoteca|antigua|falla antigua)$/i.test(k)
    ).slice(0, 3);
    const hintParts = ['fallas valencia'];
    if (params.archiveSourceHint && /rtve/i.test(params.archiveSourceHint)) {
      hintParts.push('(site:rtve.es/play/videos/no-do OR "NO-DO" OR "blanco y negro")');
    } else if (params.archiveSourceHint) {
      hintParts.push(params.archiveSourceHint);
    } else {
      hintParts.push('"NO-DO" OR "blanco y negro" OR "foto antigua"');
    }
    if (archiveKw.length > 0) hintParts.push(...archiveKw);
    if (params.yearHint) {
      hintParts.push(String(params.yearHint));
    } else {
      hintParts.push('-2026 -2025 -2024');
    }
    queries.push(hintParts.join(' '));
  }

  if (cleanKeywords.length > 0) {
    const stdKeywords = params.isHistoricalOrArchive
      ? cleanKeywords.filter((k) => !/^(rtve(?:\.es)?|no-?do|tve|archivo|filmoteca)$/i.test(k))
      : cleanKeywords;
    if (stdKeywords.length > 0) {
      const stdParts = ['falla valencia', ...stdKeywords.slice(0, 3)];
      if (params.category === 'infantil') stdParts.push('infantil');
      if (params.yearHint) {
        stdParts.push(String(params.yearHint));
      } else if (params.isHistoricalOrArchive) {
        stdParts.push('-2026 -2025 -2024');
      }
      if (!params.isHistoricalOrArchive) {
        stdParts.push('artista');
      }
      const stdQuery = stdParts.join(' ');
      if (!queries.includes(stdQuery)) {
        queries.push(stdQuery);
      }
    }
  }

  return queries.slice(0, 2);
}

/**
 * Automatic Stage-2 Fallas Detective Web Search via SerpApi Google Search.
 */
export async function searchFallasWebWithSerpApi(params: {
  apiKey: string;
  keywords: string[];
  category?: FallaCategory;
  yearHint?: number | null;
  isHistoricalOrArchive?: boolean;
  archiveSourceHint?: string | null;
}): Promise<LensMatch[]> {
  const allQueries = buildDetectiveWebQueries(params);
  const maxQueries = Math.max(1, Number(process.env.SERPAPI_MAX_DETECTIVE_QUERIES ?? '1'));
  const queries = allQueries.slice(0, maxQueries);
  if (queries.length === 0) return [];

  try {
    const rawCombined: LensMatch[] = [];
    const seen = new Set<string>();

    await Promise.all(
      queries.map(async (q) => {
        try {
          const searchUrl = new URL('https://serpapi.com/search.json');
          searchUrl.searchParams.set('engine', 'google');
          searchUrl.searchParams.set('q', q);
          searchUrl.searchParams.set('hl', 'es');
          searchUrl.searchParams.set('gl', 'es');
          searchUrl.searchParams.set('num', '8');
          searchUrl.searchParams.set('api_key', params.apiKey);

          const res = await fetch(searchUrl.toString(), {
            signal: AbortSignal.timeout(15000),
          });
          if (!res.ok) return;

          const json = (await res.json().catch(() => ({}))) as SerpApiGoogleResponse;
          for (const item of json.organic_results ?? []) {
            const title = item.title?.trim();
            const link = item.link?.trim();
            if (!title || !link || seen.has(link)) continue;
            seen.add(link);
            rawCombined.push({
              title,
              link,
              source: item.source?.trim() || item.displayed_link?.trim(),
              thumbnail: item.thumbnail?.trim(),
              isSpecialistSource: isSpecialistFallaUrl(link),
              pageSnippet: item.snippet?.trim(),
            });
          }
        } catch {
          // Keep results from any other query that succeeded
        }
      })
    );

    if (rawCombined.length === 0) return [];
    const { matches } = await filterAndEnrichLensMatches(rawCombined, 3);
    return matches.slice(0, 6);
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
  // 1) Check already-found Lens/Detective matches — ALWAYS prefer a REAL PHOTO over a sketch/boceto!
  const yearStr = params.year ? String(params.year) : null;
  const commToken = (params.commission ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .find((w) => w.length >= 4 && !['falla', 'plaza', 'placa', 'calle', 'carrer', 'valencia'].includes(w));

  let fallbackSketchPhoto: FoundReferencePhoto | null = null;

  for (const m of params.lensMatches ?? []) {
    if (!m.thumbnail || !isSafePublicImageUrl(m.thumbnail)) continue;
    const text = `${m.title} ${m.link} ${m.pageSnippet ?? ''}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const yearMatch = !yearStr || text.includes(yearStr);
    const commMatch = !commToken || text.includes(commToken);
    if (yearMatch && commMatch) {
      const found: FoundReferencePhoto = {
        imageUrl: m.thumbnail,
        pageUrl: m.link,
        sourceLabel: m.source || 'Google Lens',
      };
      if (!isLikelySketchImage(m.thumbnail, m.title, m.source)) {
        return found;
      }
      if (!fallbackSketchPhoto) fallbackSketchPhoto = found;
    }
  }

  // 2) Check local SQLite catalog (Wikimedia / Flickr / València Bocetos) — real photos first!
  const localPhoto = findReferencePhotoByMetadata({
    commission: params.commission,
    year: params.year,
    motto: params.motto,
  });
  if (localPhoto && isSafePublicImageUrl(localPhoto.imageUrl)) {
    if (!isLikelySketchImage(localPhoto.imageUrl, null, localPhoto.sourceLabel)) {
      return localPhoto;
    }
    if (!fallbackSketchPhoto) fallbackSketchPhoto = localPhoto;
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
      wmUrl.searchParams.set('iiurlwidth', '500');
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

  // 4) SerpApi Google Images fallback (disabled by default to protect the 250/mo free quota)
  if (
    process.env.SERPAPI_ALLOW_EXTRA_CALLS === 'true' &&
    params.serpApiKey &&
    (params.commission || params.motto)
  ) {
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
          if (/logo|escudo|mapa/i.test(combined) && !/falla/i.test(combined)) continue;
          if (
            NON_MONUMENT_FALLA_EVENT_REGEX.test(combined) &&
            !EXPLICIT_MONUMENT_SIGNAL_REGEX.test(combined)
          ) {
            continue;
          }
          const found: FoundReferencePhoto = {
            imageUrl: imgUrl,
            pageUrl: item.link?.trim() || null,
            sourceLabel: item.source?.trim() || 'Google Images',
          };
          if (!isLikelySketchImage(imgUrl, item.title, item.source)) {
            return found;
          }
          if (!fallbackSketchPhoto) fallbackSketchPhoto = found;
        }
      }
    } catch {
      // ignore
    }
  }

  return fallbackSketchPhoto;
}

const JUNK_IMAGE_URL_REGEX =
  /logo|icon|avatar|gravatar|favicon|sprite|badge|banner|pixel|analytics|emoji|spinner|loader|placeholder|blank\.|spacer|share|facebook|twitter|whatsapp|instagram|youtube|tiktok|pinterest|doubleclick|googlesyndication|adserver|wp-includes\/images\/smilies|\.(svg|gif|ico)(\?|$)/i;

function isLikelyContentPhotoUrl(rawUrl: string): boolean {
  if (!isSafePublicImageUrl(rawUrl)) return false;
  if (JUNK_IMAGE_URL_REGEX.test(rawUrl)) return false;
  return true;
}

function normalizeImageDedupKey(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    // Strip WordPress resize suffixes like -300x200.jpg or Wikimedia /thumb/ sizing for dedup
    const cleanPath = u.pathname
      .toLowerCase()
      .replace(/-\d{2,4}x\d{2,4}(\.[a-z0-9]+)$/i, '$1')
      .replace(/^\/wikipedia\/commons\/thumb\/([a-z0-9]+\/[a-z0-9]+\/[^/]+)\/.*$/i, '/$1');
    return `${u.hostname.replace(/^www\./, '')}${cleanPath}`;
  } catch {
    return rawUrl.toLowerCase();
  }
}

function extractBestFromSrcset(srcset: string): string | null {
  let bestUrl: string | null = null;
  let bestScore = -1;
  for (const part of srcset.split(',')) {
    const tokens = part.trim().split(/\s+/);
    const url = tokens[0];
    if (!url) continue;
    const desc = tokens[1] ?? '';
    const num = parseFloat(desc) || 1;
    if (num > bestScore) {
      bestScore = num;
      bestUrl = url;
    }
  }
  return bestUrl;
}

/**
 * Extracts real photographs of the falla directly from an already-verified related webpage HTML
 * (og:image, twitter:image, high-res article <img> tags, and linked full-size WordPress photos).
 */
export function extractPhotosFromArticleHtml(
  html: string,
  baseUrl: string,
  pageTitle?: string | null,
  sourceLabel?: string | null,
  maxPerPage = 3
): GalleryPhoto[] {
  const found: GalleryPhoto[] = [];
  const seen = new Set<string>();

  const pushCandidate = (rawUrl: string, fullRawUrl?: string | null) => {
    if (found.length >= maxPerPage) return;
    try {
      const resolved = new URL(decodeHtmlEntities(rawUrl), baseUrl).toString();
      if (!isLikelyContentPhotoUrl(resolved)) return;
      const fullResolved = fullRawUrl
        ? new URL(decodeHtmlEntities(fullRawUrl), baseUrl).toString()
        : resolved;
      const validFull = isLikelyContentPhotoUrl(fullResolved) ? fullResolved : resolved;

      const key = normalizeImageDedupKey(validFull);
      if (seen.has(key)) return;
      seen.add(key);

      found.push({
        imageUrl: resolved,
        fullImageUrl: validFull,
        pageUrl: baseUrl,
        title: pageTitle ?? null,
        sourceLabel: sourceLabel ?? null,
        isSketch: isLikelySketchImage(validFull, pageTitle, sourceLabel),
      });
    } catch {
      // ignore invalid url
    }
  };

  // 1) og:image / twitter:image first (usually the hero photo of the falla!)
  const ogImg = extractOgImage(html, baseUrl);
  if (ogImg) {
    pushCandidate(ogImg, ogImg);
  }

  // Extract only the primary article/dossier HTML (keeps dossier `<header>`, drops site chrome & related-works grids)
  const bodyHtml = extractPrimaryHtmlBody(html);

  // 2) Linked full-size photos (<a href="...jpg"><img src="..."></a>) — very common on Fallas blogs!
  const linkedImgRe =
    /<a[^>]+href=["']([^"']+\.(?:jpe?g|png|webp)(?:\?[^"']*)?)["'][^>]*>\s*<img[^>]+>/gi;
  let lm: RegExpExecArray | null;
  while ((lm = linkedImgRe.exec(bodyHtml)) !== null && found.length < maxPerPage) {
    const fullHref = lm[1];
    const imgTag = lm[0];
    const thumbMatch = imgTag.match(/(?:data-lazy-src|data-src|src)=["']([^"']+)["']/i);
    pushCandidate(thumbMatch?.[1] ?? fullHref, fullHref);
  }

  // 3) Regular content <img> tags (supporting lazy-loaded attributes & srcset)
  const imgTagRe = /<img\b[^>]*>/gi;
  let im: RegExpExecArray | null;
  while ((im = imgTagRe.exec(bodyHtml)) !== null && found.length < maxPerPage) {
    const tag = im[0];
    // Skip tiny icons/thumbnails based on explicit HTML attributes
    const wMatch = tag.match(/\bwidth=["']?(\d+)/i);
    const hMatch = tag.match(/\bheight=["']?(\d+)/i);
    if ((wMatch && Number(wMatch[1]) < 150) || (hMatch && Number(hMatch[1]) < 120)) {
      continue;
    }

    const srcsetMatch = tag.match(/(?:data-srcset|srcset)=["']([^"']+)["']/i);
    const bestSrcset = srcsetMatch?.[1] ? extractBestFromSrcset(srcsetMatch[1]) : null;
    const lazyMatch = tag.match(/(?:data-large-file|data-orig-file|data-original|data-lazy-src|data-src)=["']([^"']+)["']/i);
    const srcMatch = tag.match(/\bsrc=["']([^"']+)["']/i);

    const thumbCandidate = lazyMatch?.[1] ?? srcMatch?.[1] ?? bestSrcset;
    const fullCandidate = bestSrcset ?? lazyMatch?.[1] ?? srcMatch?.[1];

    if (thumbCandidate && !thumbCandidate.startsWith('data:')) {
      // Strip WordPress -300x200 resize suffix for fullImageUrl when possible
      const unresizedFull = fullCandidate
        ? fullCandidate.replace(/-\d{2,4}x\d{2,4}(\.(?:jpe?g|png|webp))$/i, '$1')
        : thumbCandidate;
      pushCandidate(thumbCandidate, unresizedFull);
    }
  }

  return found;
}

async function fetchPhotosFromRelatedPage(page: {
  url: string;
  title?: string | null;
  source?: string | null;
}): Promise<GalleryPhoto[]> {
  if (!isSafePublicImageUrl(page.url)) return [];
  if (/\.(pdf|zip|mp4|mp3)(\?|$)/i.test(page.url)) return [];
  if (/\.(jpe?g|png|webp)(\?|$)/i.test(page.url)) {
    return isLikelyContentPhotoUrl(page.url)
      ? [
          {
            imageUrl: page.url,
            fullImageUrl: page.url,
            pageUrl: page.url,
            title: page.title ?? null,
            sourceLabel: page.source ?? null,
          },
        ]
      : [];
  }

  try {
    const res = await fetch(page.url, {
      headers: {
        'User-Agent': PAGE_FETCH_UA,
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('text/html') && !ct.includes('xhtml')) return [];
    const html = (await res.text()).slice(0, 180_000);
    return extractPhotosFromArticleHtml(html, res.url || page.url, page.title, page.source, 3);
  } catch {
    return [];
  }
}

/**
 * Fetches a compact photo gallery (up to 8 photos) specifically depicting a confirmed falla:
 * 1) Seed confirmed photo + thumbnails from related pages
 * 2) Real photographs extracted directly from the verified related pages (Cendra, Distrito Fallas, prensa, Wikipedia…)
 * 3) Local SQLite catalog photos (Wikimedia, Flickr, Open Data València)
 * 4) Free Wikimedia Commons search API
 * 5) SerpApi Google Images fallback (when fewer than 4 photos found)
 */
export async function findGalleryPhotosForFalla(params: {
  commission?: string | null;
  year?: number | null;
  motto?: string | null;
  artist?: string | null;
  seedImageUrl?: string | null;
  seedPageUrl?: string | null;
  seedSourceLabel?: string | null;
  relatedPages?: Array<{
    url: string;
    title?: string | null;
    thumbnail?: string | null;
    source?: string | null;
  }>;
  serpApiKey?: string;
  limit?: number;
}): Promise<GalleryPhoto[]> {
  const maxPhotos = Math.min(8, Math.max(1, params.limit ?? 8));
  const photos: GalleryPhoto[] = [];
  const seenKeys = new Set<string>();

  const addPhoto = (p: GalleryPhoto) => {
    if (photos.length >= maxPhotos) return;
    if (!p.imageUrl || !isLikelyContentPhotoUrl(p.imageUrl)) return;
    const key = normalizeImageDedupKey(p.fullImageUrl || p.imageUrl);
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    photos.push({
      ...p,
      fullImageUrl: p.fullImageUrl && isLikelyContentPhotoUrl(p.fullImageUrl) ? p.fullImageUrl : p.imageUrl,
      isSketch:
        p.isSketch ?? isLikelySketchImage(p.fullImageUrl || p.imageUrl, p.title, p.sourceLabel),
    });
  };

  if (params.seedImageUrl) {
    addPhoto({
      imageUrl: params.seedImageUrl,
      fullImageUrl: params.seedImageUrl,
      pageUrl: params.seedPageUrl ?? null,
      title: [params.commission, params.year].filter(Boolean).join(' · ') || null,
      sourceLabel: params.seedSourceLabel ?? null,
    });
  }

  // 1) Extract real photos directly from the already-verified related webpages (in parallel!)
  const pagesToScrape = (params.relatedPages ?? []).slice(0, 5);
  if (pagesToScrape.length > 0) {
    const scrapedGroups = await Promise.all(
      pagesToScrape.map((page) => fetchPhotosFromRelatedPage(page))
    );
    for (let i = 0; i < pagesToScrape.length; i++) {
      const scraped = scrapedGroups[i];
      if (scraped.length > 0) {
        for (const p of scraped) addPhoto(p);
      } else if (pagesToScrape[i].thumbnail) {
        addPhoto({
          imageUrl: pagesToScrape[i].thumbnail!,
          fullImageUrl: pagesToScrape[i].thumbnail!,
          pageUrl: pagesToScrape[i].url,
          title: pagesToScrape[i].title ?? null,
          sourceLabel: pagesToScrape[i].source ?? null,
        });
      }
    }
  }

  // 2) Local SQLite catalog (BDFallas, Wikimedia, Cendra, Distrito Fallas, JCF, Open Data) — instant & 0 API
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

  // 2b) Multi-angle BDFallas gallery extractor: each BDFallas monument page has 3–8 real angles of THAT exact monument!
  const bdfPageUrl =
    (params.seedPageUrl?.includes('bdfallas.com/falla/') ? params.seedPageUrl : null) ??
    localHits.find((h) => h.pageUrl?.includes('bdfallas.com/falla/'))?.pageUrl ??
    null;
  if (bdfPageUrl && photos.length < maxPhotos) {
    const idMatch = bdfPageUrl.match(/\/(\d+)\/?$/);
    if (idMatch?.[1]) {
      const monId = idMatch[1];
      try {
        const bdfRes = await fetch(bdfPageUrl, {
          headers: { 'User-Agent': PAGE_FETCH_UA, Accept: 'text/html' },
          signal: AbortSignal.timeout(5500),
        });
        if (bdfRes.ok) {
          const bdfHtml = await bdfRes.text();
          const fotoRe = new RegExp(
            `(?:https?:\\/\\/www\\.bdfallas\\.com)?\\/static\\/public\\/fotos\\/${monId}-\\d+-\\d+-med\\.webp`,
            'gi'
          );
          const foundMed = Array.from(new Set(bdfHtml.match(fotoRe) ?? []));
          for (const relOrAbs of foundMed.slice(0, 6)) {
            const medUrl = relOrAbs.startsWith('http')
              ? relOrAbs
              : `https://www.bdfallas.com${relOrAbs}`;
            const fullUrl = medUrl.replace(/-med\.webp$/i, '-gr.webp');
            addPhoto({
              imageUrl: medUrl,
              fullImageUrl: fullUrl,
              pageUrl: bdfPageUrl,
              title: [params.commission, params.year].filter(Boolean).join(' · ') || 'BDFallas',
              sourceLabel: 'BDFallas',
            });
          }
        }
      } catch {
        // Non-blocking multi-angle enrichment
      }
    }
  }

  const yearStr = params.year ? String(params.year) : null;
  const cleanCommission = params.commission?.replace(/\(.*?\)/g, '').trim() || null;

  // 3) Wikimedia Commons search API (free, no key)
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
      wmUrl.searchParams.set('iiurlwidth', '500');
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
          const thumb = ii?.thumburl || ii?.url;
          const full = ii?.url || ii?.thumburl;
          if (!thumb || !ii?.mime?.startsWith('image/')) continue;
          const titleClean = (page.title ?? '').replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '');
          if (yearStr && !titleClean.includes(yearStr)) continue;
          addPhoto({
            imageUrl: thumb,
            fullImageUrl: full,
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

  // 4) SerpApi Google Images fallback (disabled by default to protect the 250/mo free quota)
  if (
    process.env.SERPAPI_ALLOW_EXTRA_CALLS === 'true' &&
    photos.length === 0 &&
    params.serpApiKey &&
    (cleanCommission || params.motto)
  ) {
    const imgQuery = ['falla', cleanCommission, yearStr, params.motto, 'valencia']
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
          const thumb = item.thumbnail?.trim() || item.original?.trim();
          const full = item.original?.trim() || item.thumbnail?.trim();
          if (!thumb) continue;
          const hay = `${item.title ?? ''} ${item.link ?? ''}`.toLowerCase();
          if (/logo|escudo|mapa|plano|cartel\s+oficial/i.test(hay)) continue;
          if (
            NON_MONUMENT_FALLA_EVENT_REGEX.test(hay) &&
            !EXPLICIT_MONUMENT_SIGNAL_REGEX.test(hay)
          ) {
            continue;
          }
          if (yearStr && !hay.includes(yearStr) && photos.length >= 2) continue;
          addPhoto({
            imageUrl: thumb,
            fullImageUrl: full,
            pageUrl: item.link?.trim() || null,
            title: item.title?.trim() || null,
            sourceLabel: item.source?.trim() || 'Google Images',
            isSketch: isLikelySketchImage(full || thumb, item.title, item.source),
          });
        }
      }
    } catch {
      // ignore
    }
  }

  // Always order REAL PHOTOGRAPHS first, and BOCETOS / SKETCHES after!
  photos.sort((a, b) => Number(Boolean(a.isSketch)) - Number(Boolean(b.isSketch)));
  return photos;
}

export function extractFullArticleTextFromHtml(html: string): string | null {
  const blocks: string[] = [];
  const titleM = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleM?.[1]) {
    const t = decodeHtmlEntities(titleM[1].replace(/<[^>]+>/g, ' '));
    if (t.length > 3) blocks.push(`TITLE: ${t}`);
  }

  const ldParts = extractJsonLdSummaryParts(html);
  if (ldParts.length > 0) {
    blocks.push(`METADATA: ${ldParts.slice(0, 3).join(' | ')}`);
  }

  const primaryBody = extractPrimaryHtmlBody(html);
  const plain = decodeHtmlEntities(primaryBody.replace(/<[^>]+>/g, ' '));
  if (plain.length > 20) blocks.push(plain);

  const combined = blocks.join('\n').trim();
  return combined ? combined.slice(0, 5500) : null;
}

export async function fetchFullArticleText(pageUrl: string): Promise<string | null> {
  if (!isSafePublicImageUrl(pageUrl)) return null;
  if (/\.(jpe?g|png|webp|pdf|zip|mp4)(\?|$)/i.test(pageUrl)) return null;
  try {
    const res = await fetch(pageUrl, {
      headers: {
        'User-Agent': PAGE_FETCH_UA,
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('text/html') && !ct.includes('xhtml')) return null;

    const html = (await res.text()).slice(0, 220_000);
    return extractFullArticleTextFromHtml(html);
  } catch {
    return null;
  }
}

/**
 * Downloads and resizes an external reference image to a lightweight JPEG base64 for Gemini vision.
 */
export async function fetchReferenceImageAsBase64(
  imageUrl: string,
  maxDim = 512
): Promise<string | null> {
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
      .resize(maxDim, maxDim, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 76 })
      .toBuffer();

    return resized.toString('base64');
  } catch {
    return null;
  }
}
