import 'dotenv/config';
import crypto from 'node:crypto';
import sharp from 'sharp';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getIndexingProgress,
  indexFlickrFallas,
  indexOfficialValenciaBocetos,
  indexWikimediaCommonsFallas,
  syncWikipediaHistoricalCatalog,
} from './catalog-indexer.js';
import {
  getTursoKv,
  getTursoMonthlyUsage,
  getTursoVectorCount,
  incrementTursoMonthlyUsage,
  initTursoAndPullIntoLocalDb,
  isTursoConfigured,
  pushCommunityConfirmationToTurso,
  pushCommunityRejectionToTurso,
  pushGalleryPhotoRejectionToTurso,
  searchTursoSemanticVectors,
  setTursoKv,
  upsertTursoReferenceVector,
} from './cloud-store.js';
import {
  deleteArchivedFalla,
  findCommunityRejectionsForPhoto,
  findNearbyOfficialFallas,
  findReferenceImageMatches,
  findRejectedGalleryUrlsForFalla,
  findVerifiedCommunityMatches,
  findVisualArchiveMatches,
  getCommunityStats,
  getDatabaseStats,
  getMonthlyUsageCount,
  incrementMonthlyUsageCount,
  listArchivedFallas,
  listReferenceImages,
  loadSeedSnapshotIfEmptyAsync,
  lookupOfficialCensoByCommission,
  parseUserHintFilters,
  recordCommunityConfirmation,
  recordCommunityRejection,
  recordGalleryPhotoRejection,
  saveArchivedFalla,
  searchCatalogByFilters,
  searchHistoricalFallas,
  searchOfficialCatalog,
  syncValenciaOpenData,
  type CatalogFilteredHit,
  type CommunityConfirmationRecord,
} from './db.js';
import {
  fetchReferenceImageAsBase64,
  findGalleryPhotosForFalla,
  isSafePublicImageUrl,
  searchFallasWebWithSerpApi,
  searchWithGoogleCloudVision,
  searchWithSerpApiLens,
} from './lens.js';
import {
  compareTwoFallaPhotosWithGemini,
  embedImageWithGemini,
  filterGalleryPhotosVisuallyWithGemini,
  identifyWithGemini,
  isCandidateRejected,
  localizeProviderError,
  ProviderError,
  selectTursoFastPathCandidate,
  translateResultFieldsWithGemini,
  verifyAndAttachVisualCandidates,
} from './providers.js';
import { localizeCommissionName } from './valencia-names.js';
import { computeMultiVisualSignaturesFromBuffer, computeVisualSignatureFromBuffer } from './visual.js';
import type {
  AnalysisDiagnostics,
  ArchivedFalla,
  FallaCategory,
  FallaIdentification,
  IdentifyRequest,
  Language,
  LensMatch,
  LensSearchResult,
  NearbyCommission,
  ReferenceImageRecord,
  RejectedCandidate,
  ServerConfigResponse,
  VisualCandidate,
  VisualSignature,
} from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const app = express();
const PORT = Number(process.env.PORT) || 3001;

const GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3-flash',
];

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

app.set('trust proxy', 1);
app.use(express.json({ limit: '16mb' }));

// Lightweight in-memory rate limiter to protect free Gemini/SerpApi quotas in production
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX = Math.max(5, Number(process.env.RATE_LIMIT_MAX) || 40);
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkIdentifyRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const existing = rateBuckets.get(ip);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (existing.count >= RATE_LIMIT_MAX) {
    return { allowed: false, retryAfterSec: Math.ceil((existing.resetAt - now) / 1000) };
  }
  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function isValidVisualSignature(sig: unknown): sig is VisualSignature {
  if (!sig || typeof sig !== 'object') return false;
  const candidate = sig as Partial<VisualSignature>;
  return (
    typeof candidate.dHash === 'string' &&
    candidate.dHash.length === 16 &&
    Array.isArray(candidate.colorVec) &&
    candidate.colorVec.length === 192
  );
}

function localMatchText(lang: Language) {
  const map: Record<
    Language,
    {
      archiveClue: (s: number) => string;
      archiveSummary: (s: number) => string;
      refIncomplete: string;
      refClue: (s: number, title: string, src: string) => string;
      refSummary: (src: string, s: number) => string;
      refAlt: (s: number | undefined, src: string) => string;
      gpsUncertain: string;
      gpsClue: (m: number, c: string) => string;
      gpsDate: (y: number) => string;
      gpsSummary: string;
      gpsAlt: (m: number, cat: string) => string;
    }
  > = {
    es: {
      archiveClue: (s) => `Coincidencia visual directa (${s}%) con tu archivo local.`,
      archiveSummary: (s) => `Identificada al instante desde tu archivo local (${s}% de similitud).`,
      refIncomplete: 'La coincidencia visual local no incluye todos los campos. Puedes reanalizar con IA.',
      refClue: (s, t, src) => `Coincidencia visual (${s}%) con «${t}» en ${src}.`,
      refSummary: (src, s) => `Encontrada en el catálogo visual local (${src}, ${s}% de similitud).`,
      refAlt: (s, src) => `Coincidencia visual (${s ?? '?'}%) en ${src}.`,
      gpsUncertain:
        'Comisión identificada por GPS, pero el año no coincide con el catálogo vigente; dejamos el artista sin confirmar.',
      gpsClue: (m, c) => `Ubicación GPS a ${m} m de ${c} (Open Data València).`,
      gpsDate: (y) => `Fecha de captura del año ${y}.`,
      gpsSummary: 'Identificación basada en el catálogo oficial Open Data de València y el GPS de la foto.',
      gpsAlt: (m, cat) => `Comisión oficial a ${m} m (${cat}).`,
    },
    va: {
      archiveClue: (s) => `Coincidència visual directa (${s}%) amb el teu arxiu local.`,
      archiveSummary: (s) => `Identificada a l’instant des del teu arxiu local (${s}% de similitud).`,
      refIncomplete: 'La coincidència visual local no inclou tots els camps. Pots reanalitzar amb IA.',
      refClue: (s, t, src) => `Coincidència visual (${s}%) amb «${t}» en ${src}.`,
      refSummary: (src, s) => `Trobada en el catàleg visual local (${src}, ${s}% de similitud).`,
      refAlt: (s, src) => `Coincidència visual (${s ?? '?'}%) en ${src}.`,
      gpsUncertain:
        'Comissió identificada per GPS, però l’any no coincidix amb el catàleg vigent; deixem l’artista sense confirmar.',
      gpsClue: (m, c) => `Ubicació GPS a ${m} m de ${c} (Open Data València).`,
      gpsDate: (y) => `Data de captura de l’any ${y}.`,
      gpsSummary: 'Identificació basada en el catàleg oficial Open Data de València i el GPS de la foto.',
      gpsAlt: (m, cat) => `Comissió oficial a ${m} m (${cat}).`,
    },
    en: {
      archiveClue: (s) => `Direct visual match (${s}%) with your local archive.`,
      archiveSummary: (s) => `Instantly identified from your local visual archive (${s}% match).`,
      refIncomplete: 'The local visual match is missing some fields. You can re-analyze with AI.',
      refClue: (s, t, src) => `Visual match (${s}%) with "${t}" in ${src}.`,
      refSummary: (src, s) => `Found in our local visual catalog (${src}, ${s}% similarity).`,
      refAlt: (s, src) => `Visual match (${s ?? '?'}%) in ${src}.`,
      gpsUncertain:
        'Commission matched via GPS, but the year does not match the current catalog; artist left unconfirmed.',
      gpsClue: (m, c) => `GPS location ${m} m from ${c} (Open Data València).`,
      gpsDate: (y) => `Photo capture date from ${y}.`,
      gpsSummary: 'Identified using València Open Data official catalog and photo GPS metadata.',
      gpsAlt: (m, cat) => `Official commission ${m} m away (${cat}).`,
    },
    fr: {
      archiveClue: (s) => `Correspondance visuelle directe (${s} %) avec votre archive locale.`,
      archiveSummary: (s) => `Identifiée instantanément depuis votre archive visuelle locale (${s} %).`,
      refIncomplete: 'La correspondance locale ne contient pas tous les champs. Vous pouvez réanalyser avec l’IA.',
      refClue: (s, t, src) => `Correspondance visuelle (${s} %) avec « ${t} » dans ${src}.`,
      refSummary: (src, s) => `Trouvée dans le catalogue visuel local (${src}, ${s} % de similarité).`,
      refAlt: (s, src) => `Correspondance visuelle (${s ?? '?'} %) dans ${src}.`,
      gpsUncertain:
        'Commission identifiée par GPS, mais l’année diffère du catalogue actuel ; l’artiste reste non confirmé.',
      gpsClue: (m, c) => `Position GPS à ${m} m de ${c} (Open Data València).`,
      gpsDate: (y) => `Date de prise de vue en ${y}.`,
      gpsSummary: 'Identification basée sur le catalogue Open Data de València et les données GPS.',
      gpsAlt: (m, cat) => `Commission officielle à ${m} m (${cat}).`,
    },
    de: {
      archiveClue: (s) => `Direkte visuelle Übereinstimmung (${s} %) mit Ihrem lokalen Archiv.`,
      archiveSummary: (s) => `Sofort anhand Ihres lokalen Bildarchivs erkannt (${s} % Ähnlichkeit).`,
      refIncomplete: 'Der lokale Treffer enthält nicht alle Felder. Sie können mit KI neu analysieren.',
      refClue: (s, t, src) => `Visueller Treffer (${s} %) mit „${t}“ in ${src}.`,
      refSummary: (src, s) => `Im lokalen Bildkatalog gefunden (${src}, ${s} % Ähnlichkeit).`,
      refAlt: (s, src) => `Visueller Treffer (${s ?? '?'} %) in ${src}.`,
      gpsUncertain:
        'Kommission per GPS erkannt, aber das Jahr weicht vom aktuellen Katalog ab; Künstler bleibt unbestätigt.',
      gpsClue: (m, c) => `GPS-Standort ${m} m von ${c} entfernt (Open Data València).`,
      gpsDate: (y) => `Aufnahmedatum aus dem Jahr ${y}.`,
      gpsSummary: 'Identifikation anhand des offiziellen Open-Data-Katalogs von València und der GPS-Daten.',
      gpsAlt: (m, cat) => `Offizielle Kommission in ${m} m Entfernung (${cat}).`,
    },
    it: {
      archiveClue: (s) => `Corrispondenza visiva diretta (${s}%) con il tuo archivio locale.`,
      archiveSummary: (s) => `Identificata all’istante dal tuo archivio visivo locale (${s}% di somiglianza).`,
      refIncomplete: 'La corrispondenza locale non include tutti i campi. Puoi rianalizzare con l’IA.',
      refClue: (s, t, src) => `Corrispondenza visiva (${s}%) con «${t}» in ${src}.`,
      refSummary: (src, s) => `Trovata nel catalogo visivo locale (${src}, ${s}% di somiglianza).`,
      refAlt: (s, src) => `Corrispondenza visiva (${s ?? '?'}%) in ${src}.`,
      gpsUncertain:
        'Commissione identificata via GPS, ma l’anno non coincide con il catalogo attuale; artista non confermato.',
      gpsClue: (m, c) => `Posizione GPS a ${m} m da ${c} (Open Data València).`,
      gpsDate: (y) => `Data di scatto dell’anno ${y}.`,
      gpsSummary: 'Identificazione basata sul catalogo Open Data di València e sui dati GPS della foto.',
      gpsAlt: (m, cat) => `Commissione ufficiale a ${m} m (${cat}).`,
    },
  };
  return map[lang] ?? map.es;
}

function buildLocalArchiveIdentification(
  match: ArchivedFalla,
  nearbyCommissions: NearbyCommission[],
  diagnostics: AnalysisDiagnostics,
  language: Language
): FallaIdentification {
  const similarity = match.similarity ?? 92;
  const copy = localMatchText(language);
  const primaryCenso = lookupOfficialCensoByCommission(match.commission);

  return {
    isFalla: true,
    year: match.year,
    artist: match.artist,
    commission: match.commission,
    commissionNumber: primaryCenso ? String(primaryCenso.censoId) : null,
    motto: match.motto,
    category: match.category,
    section: match.section,
    award: match.award,
    neighborhood: match.neighborhood,
    confidence: similarity >= 90 ? 'alta' : 'media',
    confidenceScore: Math.min(99, similarity),
    fieldCertainty: {
      year: match.year ? 'confirmado' : 'desconocido',
      artist: match.artist ? 'confirmado' : 'desconocido',
      commission: 'confirmado',
    },
    uncertainNotice: null,
    catalogCrossCheck: null,
    visualClues: [copy.archiveClue(similarity), ...(match.notes ? [match.notes] : [])],
    summary: copy.archiveSummary(similarity),
    alternatives: [],
    sources: [],
    nearbyCommissions: nearbyCommissions.length > 0 ? nearbyCommissions : undefined,
    diagnostics,
    matchSource: 'local_archive',
    localArchiveMatchId: match.id,
    providerUsed: 'local',
    modelUsed: 'SQLite Visual Archive',
    searchGrounded: false,
    analyzedAt: new Date().toISOString(),
  };
}

function buildReferenceCatalogIdentification(
  match: ReferenceImageRecord,
  allRefMatches: ReferenceImageRecord[],
  nearbyCommissions: NearbyCommission[],
  diagnostics: AnalysisDiagnostics,
  language: Language
): FallaIdentification {
  const similarity = match.similarity ?? 90;
  const copy = localMatchText(language);
  const sourceLabel =
    match.source === 'valencia_boceto'
      ? 'Open Data València'
      : match.source === 'flickr'
        ? 'Flickr'
        : match.source === 'cendra'
          ? 'Cendra Digital'
          : match.source === 'bdfallas'
            ? 'BDFallas'
            : match.source === 'distritofallas'
              ? 'Distrito Fallas'
              : match.source === 'fallascom'
                ? 'Junta Central Fallera'
                : match.source === 'hablemosdefallas'
                  ? 'Hablemos de Fallas'
                  : match.source === 'totfalles'
                    ? 'TotFalles'
                    : match.source === 'fallasvlc'
                      ? 'Fallas VLC'
                      : match.source === 'fallers'
                        ? 'Fallers'
                        : match.source === 'fotosfallas'
                          ? 'FotosFallas'
                          : match.source === 'donfalleret'
                            ? 'Don Falleret'
                            : match.source === 'vivelasfallas'
                              ? 'Vive las Fallas'
                              : match.source === 'fallasdeespecial'
                                ? 'Federación Especial'
                                : match.source === 'gremioartistas'
                                  ? 'Gremio Artistas Falleros'
                                  : match.source === 'josesoriano'
                                    ? 'Archivo Soriano Izquierdo'
                                    : match.source === 'europeana'
                                      ? 'Europeana'
                                      : match.source === 'loratpenat'
                                        ? 'Falla Lo Rat Penat'
                                        : match.source === 'bayarri'
                                          ? 'Álbumes Fotos Fallas Bayarri'
                                          : 'Wikimedia Commons';

  const primaryCenso = lookupOfficialCensoByCommission(match.commission);

  return {
    isFalla: true,
    year: match.year,
    artist: match.artist,
    commission: match.commission,
    commissionNumber: primaryCenso ? String(primaryCenso.censoId) : null,
    motto: match.motto,
    category: match.category,
    section: match.section,
    confidence: similarity >= 91 ? 'alta' : 'media',
    confidenceScore: Math.min(97, similarity),
    fieldCertainty: {
      year: match.year ? (similarity >= 91 ? 'confirmado' : 'probable') : 'desconocido',
      artist: match.artist ? (similarity >= 91 ? 'confirmado' : 'probable') : 'desconocido',
      commission: match.commission ? (similarity >= 91 ? 'confirmado' : 'probable') : 'desconocido',
    },
    uncertainNotice: !match.artist || !match.commission || !match.year ? copy.refIncomplete : null,
    catalogCrossCheck: null,
    visualClues: [copy.refClue(similarity, match.title, sourceLabel)],
    summary: copy.refSummary(sourceLabel, similarity),
    alternatives: allRefMatches.slice(1, 3).map((m) => ({
      year: m.year,
      artist: m.artist,
      commission: m.commission ?? m.title,
      commissionNumber: (() => {
        const hit = lookupOfficialCensoByCommission(m.commission);
        return hit ? String(hit.censoId) : null;
      })(),
      motto: m.motto,
      reason: copy.refAlt(m.similarity, m.source),
    })),
    sources: [{ title: match.title, url: match.pageUrl }],
    referenceMatches: allRefMatches,
    nearbyCommissions: nearbyCommissions.length > 0 ? nearbyCommissions : undefined,
    visualCandidates: allRefMatches.slice(0, 3).map((m, idx): VisualCandidate => ({
      id: `ref-${idx}-${m.id}`,
      referenceImageUrl: m.thumbUrl,
      referencePageUrl: m.pageUrl,
      referenceSourceLabel:
        m.source === 'valencia_boceto'
          ? 'Open Data València'
          : m.source === 'flickr'
            ? 'Flickr'
            : m.source === 'cendra'
              ? 'Cendra Digital'
              : m.source === 'bdfallas'
                ? 'BDFallas'
                : m.source === 'distritofallas'
                  ? 'Distrito Fallas'
                  : m.source === 'fallascom'
                    ? 'Junta Central Fallera'
                    : m.source === 'hablemosdefallas'
                      ? 'Hablemos de Fallas'
                      : m.source === 'totfalles'
                        ? 'TotFalles'
                        : m.source === 'fallasvlc'
                          ? 'Fallas VLC'
                          : m.source === 'fallers'
                            ? 'Fallers'
                            : m.source === 'fotosfallas'
                              ? 'FotosFallas'
                              : m.source === 'donfalleret'
                                ? 'Don Falleret'
                                : m.source === 'vivelasfallas'
                                  ? 'Vive las Fallas'
                                  : m.source === 'fallasdeespecial'
                                    ? 'Federación Especial'
                                    : m.source === 'gremioartistas'
                                      ? 'Gremio Artistas Falleros'
                                      : m.source === 'josesoriano'
                                        ? 'Archivo Soriano Izquierdo'
                                        : m.source === 'europeana'
                                          ? 'Europeana'
                                          : m.source === 'loratpenat'
                                            ? 'Falla Lo Rat Penat'
                                            : m.source === 'bayarri'
                                              ? 'Álbumes Fotos Fallas Bayarri'
                                              : 'Wikimedia Commons',
      year: m.year,
      artist: m.artist,
      commission: m.commission ?? m.title,
      commissionNumber: (() => {
        const hit = lookupOfficialCensoByCommission(m.commission);
        return hit ? String(hit.censoId) : null;
      })(),
      motto: m.motto,
      category: m.category,
      section: m.section,
      summary: copy.refSummary(sourceLabel, m.similarity ?? similarity),
      visualClues: [copy.refClue(m.similarity ?? similarity, m.title, sourceLabel)],
      visualMatchVerdict: (m.similarity ?? 0) >= 91 ? 'same_monument' : 'possible_match',
      visualMatchScore: m.similarity ?? similarity,
      fieldCertainty: {
        year: m.year ? 'probable' : 'desconocido',
        artist: m.artist ? 'probable' : 'desconocido',
        commission: m.commission ? 'probable' : 'desconocido',
      },
    })),
    requiresVisualConfirmation: true,
    diagnostics,
    matchSource: 'reference_catalog',
    providerUsed: 'local',
    modelUsed: sourceLabel,
    searchGrounded: false,
    analyzedAt: new Date().toISOString(),
  };
}

function buildLocalGpsFallbackIdentification(
  nearby: NearbyCommission[],
  lensResult: LensSearchResult,
  referenceMatches: ReferenceImageRecord[],
  diagnostics: AnalysisDiagnostics,
  exifYear: number | undefined,
  language: Language
): FallaIdentification {
  const best = nearby[0];
  const sameYearAsCatalog = Boolean(exifYear && best.year && exifYear === best.year);
  const copy = localMatchText(language);

  return {
    isFalla: true,
    year: exifYear ?? null,
    artist: sameYearAsCatalog ? best.artist : null,
    commission: best.commission,
    commissionNumber: String(best.censoId),
    motto: sameYearAsCatalog ? best.motto : null,
    category: best.category,
    section: best.section,
    confidence: best.distanceMeters <= 45 && sameYearAsCatalog ? 'alta' : 'media',
    confidenceScore: best.distanceMeters <= 45 ? (sameYearAsCatalog ? 86 : 68) : 58,
    fieldCertainty: {
      year: exifYear ? 'probable' : 'desconocido',
      artist: sameYearAsCatalog && best.artist ? 'confirmado' : 'desconocido',
      commission: best.distanceMeters <= 45 ? 'confirmado' : 'probable',
    },
    uncertainNotice: sameYearAsCatalog ? null : copy.gpsUncertain,
    catalogCrossCheck: null,
    visualClues: [
      copy.gpsClue(best.distanceMeters, best.commission),
      ...(exifYear ? [copy.gpsDate(exifYear)] : []),
    ],
    summary: copy.gpsSummary,
    alternatives: nearby.slice(1, 4).map((c) => ({
      year: exifYear ?? c.year,
      artist: exifYear && c.year === exifYear ? c.artist : null,
      commission: c.commission,
      motto: exifYear && c.year === exifYear ? c.motto : null,
      reason: copy.gpsAlt(c.distanceMeters, c.category),
    })),
    sources: [
      {
        title: 'Geoportal Open Data · Ayuntamiento de València',
        url: 'https://opendata.vlci.valencia.es/',
      },
    ],
    lensMatches: lensResult.matches.length > 0 ? lensResult.matches : undefined,
    referenceMatches: referenceMatches.length > 0 ? referenceMatches : undefined,
    nearbyCommissions: nearby,
    diagnostics,
    matchSource: 'local_gps_only',
    providerUsed: 'local',
    modelUsed: 'Open Data València GPS',
    searchGrounded: false,
    analyzedAt: new Date().toISOString(),
  };
}

app.get('/api/health', async (_req, res) => {
  const semanticVectors = await getTursoVectorCount().catch(() => 0);
  res.json({
    ok: true,
    service: 'identificador-de-fallas',
    cloudPersistence: isTursoConfigured(),
    semanticVectors,
    community: getCommunityStats(),
  });
});

/**
 * Crops the monument tightly using Gemini's normalized [ymin, xmin, ymax, xmax] (0..1000) box
 * ONLY when there is significant background clutter/sky/crowds (box area 8%..78% of image).
 */
/**
 * Detects pure B&W and sepia-tinted vintage photos using color-cast-invariant
 * chroma dispersion (sepia stills have high HSV saturation, so naive saturation fails).
 */
async function detectVintageMonochromeTone(cleanBase64: string): Promise<boolean> {
  try {
    const buf = Buffer.from(cleanBase64, 'base64');
    const raw = await sharp(buf)
      .resize(32, 32, { fit: 'fill' })
      .removeAlpha()
      .toColorspace('srgb')
      .raw()
      .toBuffer();
    const n = raw.length / 3;
    if (n === 0) return false;
    let sumRG = 0;
    let sumGB = 0;
    for (let i = 0; i < raw.length; i += 3) {
      sumRG += (raw[i] - raw[i + 1]) / 255;
      sumGB += (raw[i + 1] - raw[i + 2]) / 255;
    }
    const meanRG = sumRG / n;
    const meanGB = sumGB / n;
    let disp = 0;
    for (let i = 0; i < raw.length; i += 3) {
      disp +=
        Math.abs((raw[i] - raw[i + 1]) / 255 - meanRG) +
        Math.abs((raw[i + 1] - raw[i + 2]) / 255 - meanGB);
    }
    return disp / n < 0.045;
  } catch {
    return false;
  }
}

function detectArchiveSourceHint(texts: string[]): string | null {
  const joined = texts.join(' ');
  if (/\brtve(?:\.es)?\b|\btve\b/i.test(joined)) return 'rtve.es NO-DO';
  if (/\bno-?do\b/i.test(joined)) return 'NO-DO';
  if (/\bfilmoteca\b/i.test(joined)) return 'Filmoteca';
  if (/\bcanal\s*9\b|\brtvv\b|\bpunt\s*2\b/i.test(joined)) return 'RTVV archivo';
  if (/\befe\b|\bhemeroteca\b|\bbivaldi\b|\beuropeana\b/i.test(joined)) return 'archivo histórico';
  return null;
}

// Lightweight in-memory exact-image LRU cache (24h TTL, max 250 entries)
// Saves both SerpApi Google Lens credits and Gemini calls on repeated identical uploads.
interface ExactCacheEntry {
  result: FallaIdentification;
  expiresAt: number;
}
const EXACT_IMAGE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const EXACT_IMAGE_CACHE_MAX = 250;
const EXACT_IMAGE_CACHE_VERSION = 'v2';
const exactImageCache = new Map<string, ExactCacheEntry>();

function buildExactImageCacheKey(params: {
  imageBase64: string;
  secondaryImageBase64?: string;
  language: Language;
  userHint?: string;
  exifHints?: IdentifyRequest['exifHints'];
}): string {
  const h = crypto.createHash('sha256');
  h.update(params.imageBase64);
  if (params.secondaryImageBase64) h.update(`|2:${params.secondaryImageBase64}`);
  h.update(`|l:${params.language}`);
  if (params.userHint) h.update(`|h:${params.userHint.trim().toLowerCase()}`);
  if (params.exifHints?.year) h.update(`|y:${params.exifHints.year}`);
  if (typeof params.exifHints?.latitude === 'number' && typeof params.exifHints?.longitude === 'number') {
    h.update(`|g:${params.exifHints.latitude.toFixed(4)},${params.exifHints.longitude.toFixed(4)}`);
  }
  return h.digest('hex');
}

function getCachedExactResult(key: string): FallaIdentification | null {
  const entry = exactImageCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    exactImageCache.delete(key);
    return null;
  }
  // Refresh LRU recency
  exactImageCache.delete(key);
  exactImageCache.set(key, entry);
  return entry.result;
}

function setCachedExactResult(key: string, result: FallaIdentification): void {
  if (!result.isFalla || result.confidence === 'baja') return;
  if (exactImageCache.size >= EXACT_IMAGE_CACHE_MAX) {
    const oldestKey = exactImageCache.keys().next().value;
    if (oldestKey) exactImageCache.delete(oldestKey);
  }
  exactImageCache.set(key, { result, expiresAt: Date.now() + EXACT_IMAGE_CACHE_TTL_MS });
}

function parseYearRangeUpperBound(yearRange?: string | null): number | null {
  if (!yearRange) return null;
  const years = Array.from(yearRange.matchAll(/\b(18[8-9]\d|19\d{2}|20[0-3]\d)\b/g), (m) =>
    Number(m[1])
  );
  if (years.length === 0) return null;
  return Math.max(...years);
}

/**
 * Generates zero-cost alternate local visual signatures (center 80% crop to trim
 * phone screenshots/borders/watermarks + horizontal mirror for flipped vintage scans)
 * so our 56k+ SQLite index catches near-matches missed by a single full-frame dHash.
 */
async function findAlternateLocalReferenceMatches(
  cleanBase64: string,
  existingIds: Set<string>,
  rejectedCandidates: RejectedCandidate[],
  minSimilarity = 87
): Promise<ReferenceImageRecord[]> {
  try {
    const rawBuf = Buffer.from(cleanBase64, 'base64');
    const rotated = await sharp(rawBuf).rotate().toBuffer();
    const meta = await sharp(rotated).metadata();
    const w = meta.width ?? 0;
    const h = meta.height ?? 0;
    const variants: Buffer[] = [await sharp(rotated).flop().toBuffer()];
    if (w >= 160 && h >= 160) {
      const cw = Math.floor(w * 0.8);
      const ch = Math.floor(h * 0.8);
      const left = Math.floor((w - cw) / 2);
      const top = Math.floor((h - ch) / 2);
      variants.push(await sharp(rotated).extract({ left, top, width: cw, height: ch }).toBuffer());
    }

    const found: ReferenceImageRecord[] = [];
    for (const vBuf of variants) {
      const sig = await computeVisualSignatureFromBuffer(vBuf);
      const matches = findReferenceImageMatches(sig, minSimilarity, 3).filter(
        (m) =>
          !existingIds.has(m.id) &&
          !isCandidateRejected(
            { year: m.year, commission: m.commission ?? m.title, motto: m.motto, referenceImageUrl: m.thumbUrl },
            rejectedCandidates
          )
      );
      for (const m of matches) {
        existingIds.add(m.id);
        found.push(m);
      }
      if (found.length >= 3) break;
    }
    return found.slice(0, 3);
  } catch {
    return [];
  }
}

async function cropMonumentWithSharp(
  cleanBase64: string,
  box: [number, number, number, number]
): Promise<string | null> {
  const [ymin, xmin, ymax, xmax] = box;
  const hFrac = (ymax - ymin) / 1000;
  const wFrac = (xmax - xmin) / 1000;
  const areaFrac = hFrac * wFrac;
  if (!Number.isFinite(areaFrac) || areaFrac < 0.08 || areaFrac > 0.78) {
    return null;
  }

  try {
    const buf = Buffer.from(cleanBase64, 'base64');
    const rotatedBuf = await sharp(buf).rotate().toBuffer();
    const meta = await sharp(rotatedBuf).metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;
    if (width < 120 || height < 120) return null;

    // Add 4% breathing room around the monument so top remate & base edges aren't clipped
    const pad = 40;
    const left = Math.max(0, Math.floor(((xmin - pad) / 1000) * width));
    const top = Math.max(0, Math.floor(((ymin - pad) / 1000) * height));
    const right = Math.min(width, Math.ceil(((xmax + pad) / 1000) * width));
    const bottom = Math.min(height, Math.ceil(((ymax + pad) / 1000) * height));
    const cropW = right - left;
    const cropH = bottom - top;
    if (cropW < 80 || cropH < 80) return null;

    const cropped = await sharp(rotatedBuf)
      .extract({ left, top, width: cropW, height: cropH })
      .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 84 })
      .toBuffer();
    return cropped.toString('base64');
  } catch {
    return null;
  }
}

// Safe image proxy for side-by-side reference photos (prevents hotlink/Referer blocking)
app.get('/api/image-proxy', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl || !isSafePublicImageUrl(rawUrl)) {
    res.status(400).send('Invalid image URL');
    return;
  }
  try {
    const fetchImg = (targetUrl: string) =>
      fetch(targetUrl, {
        headers: {
          'User-Agent':
            'IdentificadorDeFallas/1.0 (https://github.com/pacotato/identificador-de-fallas)',
          Accept: 'image/*,*/*;q=0.8',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(9000),
      });

    let upstream = await fetchImg(rawUrl);
    if (
      !upstream.ok &&
      rawUrl.includes('upload.wikimedia.org/wikipedia/commons/thumb/') &&
      /\/\d+px-[^/]+$/.test(rawUrl)
    ) {
      const normalizedWikiUrl = rawUrl.replace(/\/\d+px-([^/]+)$/, '/500px-$1');
      if (normalizedWikiUrl !== rawUrl) {
        upstream = await fetchImg(normalizedWikiUrl);
      }
    }
    if (!upstream.ok) {
      res.status(502).send('Upstream image error');
      return;
    }
    const contentType = upstream.headers.get('content-type') ?? '';
    if (!contentType.startsWith('image/')) {
      res.status(415).send('Not an image');
      return;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.byteLength > 5 * 1024 * 1024) {
      res.status(413).send('Image too large');
      return;
    }
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buf);
  } catch {
    res.status(504).send('Image fetch timeout');
  }
});

// Anti-troll community learning endpoint:
// Re-verifies visual authenticity with Gemini (blind 2-image check), deduplicates voters by salted IP hash,
// and saves to local SQLite + Turso cloud (if configured) so the app improves organically with real confirmations!
app.post('/api/confirm-match', async (req, res) => {
  const body = (req.body ?? {}) as {
    year?: number | null;
    artist?: string | null;
    commission?: string;
    motto?: string | null;
    category?: FallaCategory;
    section?: string | null;
    award?: string | null;
    neighborhood?: string | null;
    summary?: string | null;
    referenceImageUrl?: string;
    referencePageUrl?: string | null;
    visualSignature?: VisualSignature;
    userImageBase64?: string;
    userMimeType?: string;
    language?: Language;
  };

  if (
    !body.commission?.trim() ||
    !body.referenceImageUrl?.trim() ||
    !isSafePublicImageUrl(body.referenceImageUrl) ||
    !isValidVisualSignature(body.visualSignature) ||
    typeof body.userImageBase64 !== 'string' ||
    body.userImageBase64.length < 100
  ) {
    res.status(400).json({ saved: false, reason: 'INVALID_PAYLOAD' });
    return;
  }

  const geminiApiKey = req.header('x-api-key')?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (!geminiApiKey) {
    res.json({ saved: false, reason: 'NO_AI_VERIFIER' });
    return;
  }

  try {
    // Server-side blind 2-image anti-troll verification (NEVER trust client-supplied scores!)
    const refBase64 = await fetchReferenceImageAsBase64(body.referenceImageUrl, 480);
    if (!refBase64) {
      res.json({ saved: false, reason: 'REF_UNAVAILABLE' });
      return;
    }

    const cleanUserB64 = body.userImageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    let userCheckB64 = cleanUserB64;
    if (cleanUserB64.length > 160_000) {
      const shrunk = await sharp(Buffer.from(cleanUserB64, 'base64'))
        .rotate()
        .resize(480, 480, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 78 })
        .toBuffer();
      userCheckB64 = shrunk.toString('base64');
    }

    const cmp = await compareTwoFallaPhotosWithGemini({
      apiKey: geminiApiKey,
      model: process.env.GEMINI_MODEL?.trim() || GEMINI_MODELS[0],
      userImageBase64: userCheckB64,
      userMimeType: 'image/jpeg',
      candidateImageBase64: refBase64,
      language: body.language ?? 'es',
    });

    if (!cmp || !cmp.image2IsMonument || cmp.verdict === 'different_monument' || cmp.score < 70) {
      res.json({ saved: false, reason: 'FAILED_AI_VERIFICATION', aiScore: cmp?.score ?? 0 });
      return;
    }

    const salt = process.env.TURSO_AUTH_TOKEN?.slice(0, 12) || 'identificador-de-fallas-v1';
    const voterHash = crypto
      .createHash('sha256')
      .update(`${salt}:${req.ip || 'local'}`)
      .digest('hex')
      .slice(0, 20);

    const saved = recordCommunityConfirmation({
      year:
        typeof body.year === 'number' && Number.isInteger(body.year) && body.year >= 1850 && body.year <= 2100
          ? body.year
          : null,
      artist: body.artist?.trim() || null,
      commission: body.commission.trim(),
      motto: body.motto?.trim() || null,
      category: body.category ?? 'grande',
      section: body.section?.trim() || null,
      award: body.award?.trim() || null,
      neighborhood: body.neighborhood?.trim() || null,
      summary: body.summary?.trim() || null,
      referenceImageUrl: body.referenceImageUrl.trim(),
      referencePageUrl: body.referencePageUrl?.trim() || null,
      visualSignature: body.visualSignature,
      aiVisualScore: cmp.score,
      voterHash,
    });

    if (!saved) {
      res.json({ saved: false, reason: 'REJECTED' });
      return;
    }

    // Sync asynchronously to Turso cloud (if configured) so confirmations survive Render restarts!
    void pushCommunityConfirmationToTurso(saved);

    // Also auto-index the confirmed photo's 512-dim semantic vector into Turso DiskANN so future
    // uploads from different angles/lighting match immediately!
    if (isTursoConfigured() && saved.status === 'verified') {
      embedImageWithGemini(userCheckB64, 'image/jpeg', geminiApiKey)
        .then((vec) => {
          if (!vec) return;
          return upsertTursoReferenceVector(
            {
              id: `commvec-${saved.id}`,
              source: 'community',
              title: [saved.commission, saved.year].filter(Boolean).join(' · '),
              year: saved.year,
              commission: saved.commission,
              artist: saved.artist,
              motto: saved.motto,
              category: saved.category,
              section: saved.section,
              pageUrl: saved.referencePageUrl ?? saved.referenceImageUrl,
              thumbUrl: saved.referenceImageUrl,
            },
            vec
          );
        })
        .catch(() => {
          // Non-blocking background semantic indexing
        });
    }

    res.json({
      saved: true,
      status: saved.status,
      confirmationsCount: saved.confirmationsCount,
      aiScore: saved.aiVisualScore,
      cloudSynced: isTursoConfigured(),
    });
  } catch {
    res.json({ saved: false, reason: 'ERROR' });
  }
});

// Returns a visually-verified photo gallery of a confirmed falla (only photos that genuinely match THIS falla!)
app.post('/api/falla-gallery', async (req, res) => {
  const body = (req.body ?? {}) as {
    commission?: string;
    year?: number | null;
    motto?: string;
    artist?: string;
    seedImageUrl?: string | null;
    seedPageUrl?: string | null;
    seedSourceLabel?: string | null;
    userImageBase64?: string | null;
    userMimeType?: string | null;
    preVerifiedPhotos?: Array<{
      imageUrl: string;
      fullImageUrl?: string | null;
      pageUrl?: string | null;
      title?: string | null;
      sourceLabel?: string | null;
    }>;
    relatedPages?: Array<{
      url: string;
      title?: string | null;
      thumbnail?: string | null;
      source?: string | null;
    }>;
  };

  const commission = typeof body.commission === 'string' ? body.commission.trim() : '';
  const motto = typeof body.motto === 'string' ? body.motto.trim() : '';
  const artist = typeof body.artist === 'string' ? body.artist.trim() : '';
  const year =
    typeof body.year === 'number' && Number.isInteger(body.year) && body.year >= 1850 && body.year <= 2100
      ? body.year
      : null;
  const relatedPages = Array.isArray(body.relatedPages)
    ? body.relatedPages
        .filter((p) => p && typeof p.url === 'string' && p.url.startsWith('http'))
        .slice(0, 6)
    : [];
  const preVerifiedPhotos = Array.isArray(body.preVerifiedPhotos)
    ? body.preVerifiedPhotos.filter((p) => p && typeof p.imageUrl === 'string' && isSafePublicImageUrl(p.imageUrl))
    : [];

  if (!commission && !motto && !body.seedImageUrl && relatedPages.length === 0) {
    res.json({ photos: [] });
    return;
  }

  const serpApiKey = req.header('x-serpapi-key')?.trim() || process.env.SERPAPI_API_KEY?.trim();
  const geminiApiKey = req.header('x-api-key')?.trim() || process.env.GEMINI_API_KEY?.trim();
  const salt = process.env.VOTER_HASH_SALT || 'identificador-fallas-v1';
  const voterHash = crypto
    .createHash('sha256')
    .update(`${salt}:${req.ip || 'local'}`)
    .digest('hex')
    .slice(0, 24);
  const blockedUrls = findRejectedGalleryUrlsForFalla(commission || null, year, voterHash);
  const isBlockedPhoto = (p: { imageUrl: string; fullImageUrl?: string | null }) =>
    blockedUrls.has(p.imageUrl) || Boolean(p.fullImageUrl && blockedUrls.has(p.fullImageUrl));

  try {
    const rawCandidates = await findGalleryPhotosForFalla({
      commission: commission || null,
      year,
      motto: motto || null,
      artist: artist || null,
      seedImageUrl: body.seedImageUrl ?? null,
      seedPageUrl: body.seedPageUrl ?? null,
      seedSourceLabel: body.seedSourceLabel ?? null,
      relatedPages,
      serpApiKey,
      limit: 10,
    });

    // Combine pre-verified photos (from visual confirmation) + scraped candidates, excluding user/community-rejected URLs
    const combined = preVerifiedPhotos.filter((p) => !isBlockedPhoto(p));
    const seen = new Set(combined.map((p) => p.imageUrl));
    for (const c of rawCandidates) {
      if (!seen.has(c.imageUrl) && !isBlockedPhoto(c)) {
        seen.add(c.imageUrl);
        combined.push(c);
      }
    }

    // Visually filter scraped gallery photos with Gemini Vision so ONLY photos of THIS exact falla appear!
    if (geminiApiKey && combined.length > 1) {
      let refBase64: string | null = null;
      if (typeof body.userImageBase64 === 'string' && body.userImageBase64.length > 100) {
        const cleanUserB64 = body.userImageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
        if (cleanUserB64.length > 120_000) {
          try {
            const shrunk = await sharp(Buffer.from(cleanUserB64, 'base64'))
              .rotate()
              .resize(384, 384, { fit: 'inside', withoutEnlargement: true })
              .jpeg({ quality: 76 })
              .toBuffer();
            refBase64 = shrunk.toString('base64');
          } catch {
            refBase64 = cleanUserB64;
          }
        } else {
          refBase64 = cleanUserB64;
        }
      } else if (body.seedImageUrl) {
        refBase64 = await fetchReferenceImageAsBase64(body.seedImageUrl, 384);
      }

      if (refBase64) {
        const preApprovedUrls = [
          ...(body.seedImageUrl && !blockedUrls.has(body.seedImageUrl) ? [body.seedImageUrl] : []),
          ...preVerifiedPhotos.filter((p) => !isBlockedPhoto(p)).map((p) => p.imageUrl),
        ];
        const filtered = await filterGalleryPhotosVisuallyWithGemini({
          referenceImageBase64: refBase64,
          referenceMimeType: 'image/jpeg',
          candidates: combined,
          preApprovedUrls,
          commission: commission || null,
          year,
          motto: motto || null,
          apiKey: geminiApiKey,
          model: process.env.GEMINI_MODEL?.trim() || GEMINI_MODELS[0],
        });
        res.json({ photos: filtered.filter((p) => !isBlockedPhoto(p)).slice(0, 8) });
        return;
      }
    }

    res.json({ photos: combined.slice(0, 8) });
  } catch {
    res.json({ photos: preVerifiedPhotos.filter((p) => !isBlockedPhoto(p)) });
  }
});

app.get('/api/config', (_req, res) => {
  const payload: ServerConfigResponse = {
    serpApiConfiguredOnServer: Boolean(process.env.SERPAPI_API_KEY?.trim()),
    gemini: {
      configuredOnServer: Boolean(process.env.GEMINI_API_KEY?.trim()),
      defaultModel: process.env.GEMINI_MODEL?.trim() || GEMINI_MODELS[0],
      models: GEMINI_MODELS,
    },
    database: getDatabaseStats(),
    indexing: getIndexingProgress(),
  };
  res.json(payload);
});

// --- 100% Free Local SQLite, Open Data, Wikimedia, Flickr & Wikipedia History ---

app.get('/api/database/stats', (_req, res) => {
  res.json({ stats: getDatabaseStats(), indexing: getIndexingProgress() });
});

app.get('/api/database/indexing-status', (_req, res) => {
  res.json({ indexing: getIndexingProgress(), stats: getDatabaseStats() });
});

const IS_PRODUCTION_HOST =
  process.env.RENDER === 'true' || process.env.NODE_ENV === 'production';

app.post('/api/database/sync', async (_req, res) => {
  if (IS_PRODUCTION_HOST) {
    res.status(403).json({ error: 'Operación administrativa no disponible públicamente.' });
    return;
  }
  try {
    const [stats] = await Promise.all([
      syncValenciaOpenData(),
      syncWikipediaHistoricalCatalog().catch(() => null),
    ]);
    res.json({ ok: true, stats: getDatabaseStats() ?? stats });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'No se pudo sincronizar el catálogo oficial.';
    res.status(502).json({ error: message });
  }
});

app.post('/api/database/sync-history', async (_req, res) => {
  if (IS_PRODUCTION_HOST) {
    res.status(403).json({ error: 'Operación administrativa no disponible públicamente.' });
    return;
  }
  try {
    const result = await syncWikipediaHistoricalCatalog();
    res.json({ ok: true, ...result });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'No se pudo sincronizar el histórico de Wikipedia.';
    res.status(502).json({ error: message });
  }
});

app.post('/api/database/index-wikimedia', async (req, res) => {
  if (IS_PRODUCTION_HOST) {
    res.status(403).json({ error: 'Operación administrativa no disponible públicamente.' });
    return;
  }
  try {
    const limit = Number((req.body as { limit?: number } | undefined)?.limit) || 120;
    const result = await indexWikimediaCommonsFallas(limit);
    res.json({ ok: true, ...result, indexing: getIndexingProgress() });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'No se pudo indexar el banco de Wikimedia Commons.';
    res.status(409).json({ error: message, indexing: getIndexingProgress() });
  }
});

app.post('/api/database/index-flickr', async (req, res) => {
  if (IS_PRODUCTION_HOST) {
    res.status(403).json({ error: 'Operación administrativa no disponible públicamente.' });
    return;
  }
  try {
    const limit = Number((req.body as { limit?: number } | undefined)?.limit) || 150;
    const result = await indexFlickrFallas(limit);
    res.json({ ok: true, ...result, indexing: getIndexingProgress() });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'No se pudo indexar el banco público de Flickr.';
    res.status(409).json({ error: message, indexing: getIndexingProgress() });
  }
});

app.post('/api/database/index-bocetos', async (req, res) => {
  if (IS_PRODUCTION_HOST) {
    res.status(403).json({ error: 'Operación administrativa no disponible públicamente.' });
    return;
  }
  try {
    const limit = Number((req.body as { limit?: number } | undefined)?.limit) || 200;
    const result = await indexOfficialValenciaBocetos(limit);
    res.json({ ok: true, ...result, indexing: getIndexingProgress() });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'No se pudieron indexar los bocetos oficiales.';
    res.status(409).json({ error: message, indexing: getIndexingProgress() });
  }
});

function parseRequestLanguage(raw: unknown): Language {
  const valid = new Set<Language>(['es', 'va', 'en', 'fr', 'de', 'it']);
  return typeof raw === 'string' && valid.has(raw as Language) ? (raw as Language) : 'es';
}

app.get('/api/database/references', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
  const lang = parseRequestLanguage(req.query.lang);
  const rawSource = typeof req.query.source === 'string' ? req.query.source : '';
  const source =
    rawSource === 'wikimedia' ||
    rawSource === 'flickr' ||
    rawSource === 'valencia_boceto' ||
    rawSource === 'cendra' ||
    rawSource === 'bdfallas' ||
    rawSource === 'distritofallas' ||
    rawSource === 'fallascom' ||
    rawSource === 'hablemosdefallas' ||
    rawSource === 'totfalles' ||
    rawSource === 'fallasvlc' ||
    rawSource === 'fallers' ||
    rawSource === 'fotosfallas' ||
    rawSource === 'donfalleret' ||
    rawSource === 'vivelasfallas' ||
    rawSource === 'fallasdeespecial' ||
    rawSource === 'gremioartistas' ||
    rawSource === 'josesoriano' ||
    rawSource === 'europeana' ||
    rawSource === 'loratpenat' ||
    rawSource === 'bayarri'
      ? rawSource
      : undefined;
  const records = listReferenceImages(q, limit, source).map((rec) => ({
    ...rec,
    commission: rec.commission ? localizeCommissionName(rec.commission, lang) : null,
    title: localizeCommissionName(rec.title, lang),
  }));
  res.json({
    records,
    stats: getDatabaseStats(),
    indexing: getIndexingProgress(),
  });
});

app.get('/api/database/catalog', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
  const lang = parseRequestLanguage(req.query.lang);
  const records = searchOfficialCatalog(q, limit).map((rec) => ({
    ...rec,
    commission: localizeCommissionName(rec.commission, lang),
  }));
  const historical = searchHistoricalFallas(q, limit).map((h) => ({
    ...h,
    commission: localizeCommissionName(h.commission, lang),
  }));
  res.json({
    records,
    historical,
    stats: getDatabaseStats(),
  });
});

app.get('/api/database/archive', (_req, res) => {
  if (IS_PRODUCTION_HOST) {
    res.status(403).json({ error: 'Operación administrativa no disponible públicamente.' });
    return;
  }
  res.json({ entries: listArchivedFallas(100), stats: getDatabaseStats() });
});

app.post('/api/database/archive', (req, res) => {
  if (IS_PRODUCTION_HOST) {
    res.status(403).json({ error: 'Operación administrativa no disponible públicamente.' });
    return;
  }
  const body = req.body as {
    year?: number | null;
    artist?: string | null;
    commission?: string;
    motto?: string | null;
    category?: FallaCategory;
    section?: string | null;
    award?: string | null;
    neighborhood?: string | null;
    notes?: string | null;
    thumbDataUrl?: string;
    visualSignature?: VisualSignature;
  };

  if (!body?.commission || !body.commission.trim()) {
    res.status(400).json({ error: 'Indica al menos el nombre de la comisión fallera.' });
    return;
  }

  if (!body.thumbDataUrl || !isValidVisualSignature(body.visualSignature)) {
    res.status(400).json({
      error: 'Falta la firma visual de la fotografía para guardarla en el archivo.',
    });
    return;
  }

  const saved = saveArchivedFalla({
    year: typeof body.year === 'number' && Number.isFinite(body.year) ? body.year : null,
    artist: body.artist?.trim() || null,
    commission: body.commission.trim(),
    motto: body.motto?.trim() || null,
    category: body.category ?? 'grande',
    section: body.section?.trim() || null,
    award: body.award?.trim() || null,
    neighborhood: body.neighborhood?.trim() || null,
    notes: body.notes?.trim() || null,
    thumbDataUrl: body.thumbDataUrl,
    visualSignature: body.visualSignature,
  });

  res.status(201).json({ entry: saved, stats: getDatabaseStats() });
});

app.delete('/api/database/archive/:id', (req, res) => {
  if (IS_PRODUCTION_HOST) {
    res.status(403).json({ error: 'Operación administrativa no disponible públicamente.' });
    return;
  }
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }
  const deleted = deleteArchivedFalla(id);
  res.json({ ok: deleted, stats: getDatabaseStats() });
});

// --- Feedback Anti-Spam & Email Delivery (matches Bingo Musical & Truc Valenciano) ---
const FEEDBACK_WINDOW_MS = 15 * 60 * 1000;
const FEEDBACK_MAX_PER_IP = 3;
const feedbackBuckets = new Map<string, number[]>();

function sanitizeFeedbackMessage(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 1000);
}

app.post('/api/feedback', async (req, res) => {
  const body = (req.body ?? {}) as {
    type?: unknown;
    message?: unknown;
    lang?: unknown;
    website?: unknown;
  };

  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    res.json({ ok: true });
    return;
  }

  const type = body.type === 'bug' ? 'bug' : 'suggestion';
  const message = sanitizeFeedbackMessage(body.message);
  const lang = typeof body.lang === 'string' ? body.lang.slice(0, 8) : 'es';

  if (message.length < 5) {
    res.status(400).json({ ok: false, code: 'TOO_SHORT' });
    return;
  }

  const ip = req.ip || 'local';
  const now = Date.now();
  const recent = (feedbackBuckets.get(ip) ?? []).filter((ts) => now - ts < FEEDBACK_WINDOW_MS);
  if (recent.length >= FEEDBACK_MAX_PER_IP) {
    res.status(429).json({ ok: false, code: 'RATE_LIMIT' });
    return;
  }

  const formspreeUrl = process.env.FORMSPREE_ENDPOINT?.trim();
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const resendTo = process.env.FEEDBACK_TO_EMAIL?.trim();

  const subject =
    type === 'bug'
      ? '[Identificador de Fallas] Bug reportado'
      : '[Identificador de Fallas] Nueva sugerencia';
  const timestamp = new Date(now).toISOString();

  try {
    if (formspreeUrl) {
      const resp = await fetch(formspreeUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          _subject: subject,
          app: 'Identificador de Fallas',
          tipo: type === 'bug' ? 'Bug' : 'Sugerencia',
          mensaje: message,
          idioma: lang,
          fecha: timestamp,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        console.error('[feedback formspree error]', resp.status);
        res.status(502).json({ ok: false, code: 'DELIVERY_ERROR' });
        return;
      }
    } else if (resendKey && resendTo) {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'Identificador de Fallas <onboarding@resend.dev>',
          to: [resendTo],
          subject,
          text: `Tipo: ${type === 'bug' ? 'Bug' : 'Sugerencia'}\nIdioma: ${lang}\nFecha: ${timestamp}\n\n${message}`,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        console.error('[feedback resend error]', resp.status);
        res.status(502).json({ ok: false, code: 'DELIVERY_ERROR' });
        return;
      }
    } else {
      console.warn('[feedback] No FORMSPREE_ENDPOINT or RESEND_API_KEY configured');
      res.status(503).json({ ok: false, code: 'NOT_CONFIGURED' });
      return;
    }

    recent.push(now);
    feedbackBuckets.set(ip, recent);
    res.json({ ok: true });
  } catch (err) {
    console.error('[feedback error]', err);
    res.status(502).json({ ok: false, code: 'DELIVERY_ERROR' });
  }
});

// --- Live UI Language Translation for Displayed Results ---

app.post('/api/translate-result', async (req, res) => {
  try {
    const body = req.body as {
      targetLanguage?: string;
      result?: Partial<FallaIdentification>;
    };
    const VALID_LANGUAGES = new Set<Language>(['es', 'va', 'en', 'fr', 'de', 'it']);
    const targetLanguage: Language =
      typeof body?.targetLanguage === 'string' &&
      VALID_LANGUAGES.has(body.targetLanguage as Language)
        ? (body.targetLanguage as Language)
        : 'es';

    const apiKey =
      req.header('x-api-key')?.trim() || process.env.GEMINI_API_KEY?.trim() || '';
    if (!apiKey || !body?.result) {
      res.status(400).json({ error: 'Missing translation payload or API key' });
      return;
    }

    const r = body.result;
    const payload: Record<string, unknown> = {
      nonFallaReason: r.nonFallaReason ?? null,
      summary: r.summary ?? null,
      uncertainNotice: r.uncertainNotice ?? null,
      section: r.section ?? null,
      award: r.award ?? null,
      visualClues: Array.isArray(r.visualClues) ? r.visualClues : [],
      alternativesReasons: Array.isArray(r.alternatives)
        ? r.alternatives.map((a) => a.reason ?? '')
        : [],
      candidates: Array.isArray(r.visualCandidates)
        ? r.visualCandidates.map((c) => ({
            id: c.id,
            summary: c.summary ?? '',
            section: c.section ?? null,
            award: c.award ?? null,
            visualMatchReason: c.visualMatchReason ?? null,
            visualClues: Array.isArray(c.visualClues) ? c.visualClues : [],
          }))
        : [],
    };

    const translated = await translateResultFieldsWithGemini({
      apiKey,
      targetLanguage,
      payload,
    });
    if (!translated) {
      res.status(502).json({ error: localizeProviderError('GEMINI_ERROR', targetLanguage) });
      return;
    }

    res.json({ translated });
  } catch {
    res.status(500).json({ error: 'Translation failed' });
  }
});

// --- Anti-Troll Persistent User Rejections ("No es esta") ---
app.post('/api/reject-match', (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      year?: number | null;
      commission?: string | null;
      motto?: string | null;
      referenceImageUrl?: string | null;
      visualSignature?: VisualSignature;
    };
    if (!isValidVisualSignature(body.visualSignature)) {
      res.status(400).json({ ok: false });
      return;
    }

    const salt = process.env.VOTER_HASH_SALT || 'identificador-fallas-v1';
    const voterHash = crypto
      .createHash('sha256')
      .update(`${salt}:${req.ip || 'local'}`)
      .digest('hex')
      .slice(0, 24);

    const saved = recordCommunityRejection({
      visualSignature: body.visualSignature,
      year: typeof body.year === 'number' && Number.isFinite(body.year) ? body.year : null,
      commission: typeof body.commission === 'string' ? body.commission : null,
      motto: typeof body.motto === 'string' ? body.motto : null,
      referenceImageUrl: typeof body.referenceImageUrl === 'string' ? body.referenceImageUrl : null,
      voterHash,
    });

    if (saved) {
      pushCommunityRejectionToTurso(saved).catch(() => {
        // Silent background Turso sync
      });
    }

    res.json({ ok: true, count: saved?.rejectionsCount ?? 0 });
  } catch {
    res.status(500).json({ ok: false });
  }
});

// --- Anti-Troll Persistent Gallery Photo Rejections ("No es esta falla" in Lightbox) ---
app.post('/api/reject-gallery-photo', (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      commission?: string | null;
      year?: number | null;
      imageUrl?: string | null;
    };
    const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    if (!imageUrl || !isSafePublicImageUrl(imageUrl)) {
      res.status(400).json({ ok: false });
      return;
    }

    const salt = process.env.VOTER_HASH_SALT || 'identificador-fallas-v1';
    const voterHash = crypto
      .createHash('sha256')
      .update(`${salt}:${req.ip || 'local'}`)
      .digest('hex')
      .slice(0, 24);

    const saved = recordGalleryPhotoRejection({
      commission: typeof body.commission === 'string' ? body.commission : null,
      year:
        typeof body.year === 'number' && Number.isInteger(body.year) && body.year >= 1850 && body.year <= 2100
          ? body.year
          : null,
      imageUrl,
      voterHash,
    });

    if (saved) {
      pushGalleryPhotoRejectionToTurso(saved).catch(() => {
        // Silent background Turso sync
      });
    }

    res.json({ ok: true, count: saved?.rejectionsCount ?? 0 });
  } catch {
    res.status(500).json({ ok: false });
  }
});

// --- Multi-layer 100% Free Identification Pipeline ---

app.post('/api/identify', async (req, res) => {
  try {
    const VALID_LANGUAGES = new Set<Language>(['es', 'va', 'en', 'fr', 'de', 'it']);
    const reqBody = req.body as Partial<IdentifyRequest> | undefined;
    const language: Language =
      typeof reqBody?.language === 'string' && VALID_LANGUAGES.has(reqBody.language as Language)
        ? (reqBody.language as Language)
        : 'es';

    const clientIp = req.ip || 'local';
    const usesOwnBrowserKey = Boolean(req.header('x-api-key')?.trim());
    if (!usesOwnBrowserKey) {
      const rl = checkIdentifyRateLimit(clientIp);
      if (!rl.allowed) {
        res.status(429).json({
          error: localizeProviderError('RATE_LIMIT', language),
          code: 'RATE_LIMIT',
        });
        return;
      }
    }

    const body = reqBody;

    if (!body?.imageBase64 || typeof body.imageBase64 !== 'string') {
      res.status(400).json({
        error: 'No se ha recibido ninguna imagen válida.',
        code: 'MISSING_IMAGE',
      });
      return;
    }

    const mimeType =
      typeof body.mimeType === 'string' && ALLOWED_MIME_TYPES.has(body.mimeType.toLowerCase())
        ? body.mimeType.toLowerCase()
        : 'image/jpeg';
    const secondaryImageBase64 =
      typeof body.secondaryImageBase64 === 'string' && body.secondaryImageBase64.trim().length > 100
        ? body.secondaryImageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
        : undefined;
    const secondaryMimeType =
      typeof body.secondaryMimeType === 'string' && ALLOWED_MIME_TYPES.has(body.secondaryMimeType.toLowerCase())
        ? body.secondaryMimeType.toLowerCase()
        : 'image/jpeg';

    const salt = process.env.VOTER_HASH_SALT || 'identificador-fallas-v1';
    const voterHash = crypto
      .createHash('sha256')
      .update(`${salt}:${clientIp}`)
      .digest('hex')
      .slice(0, 24);

    const persistedRejections: RejectedCandidate[] = isValidVisualSignature(body.visualSignature)
      ? findCommunityRejectionsForPhoto(body.visualSignature, voterHash)
      : [];

    const clientRejected: RejectedCandidate[] = Array.isArray(body.rejectedCandidates)
      ? body.rejectedCandidates.slice(0, 12)
      : [];
    const rejectedCandidates: RejectedCandidate[] = [
      ...clientRejected,
      ...persistedRejections,
    ].slice(0, 24);
    const hasRejections = rejectedCandidates.length > 0;
    const dbStats = getDatabaseStats();
    const localImagesChecked = dbStats.archivedCount + dbStats.referenceTotal;

    // Layer 1a: Official València Open Data GPS lookup (100% free, 0 tokens)
    let nearbyCommissions: NearbyCommission[] = [];
    if (
      body.exifHints &&
      typeof body.exifHints.latitude === 'number' &&
      typeof body.exifHints.longitude === 'number'
    ) {
      nearbyCommissions = findNearbyOfficialFallas(
        body.exifHints.latitude,
        body.exifHints.longitude
      );
    }

    // Layer 1b & 1c: Local Visual Archive + Reference Bank (Wikimedia / Flickr / Bocetos) — 0 tokens
    let partialArchiveMatches: ArchivedFalla[] = [];
    let referenceMatches: ReferenceImageRecord[] = [];
    if (isValidVisualSignature(body.visualSignature)) {
      const visualMatches = findVisualArchiveMatches(body.visualSignature, 76, 3).filter(
        (m) => !isCandidateRejected({ year: m.year, commission: m.commission, motto: m.motto }, rejectedCandidates)
      );
      if (
        !body.skipLocalMatch &&
        !hasRejections &&
        visualMatches.length > 0 &&
        (visualMatches[0].similarity ?? 0) >= 89
      ) {
        const diag: AnalysisDiagnostics = {
          lensStatus: 'skipped',
          lensMatchesCount: 0,
          lensSpecialistCount: 0,
          lensEnrichedPages: 0,
          geminiSearchUsed: false,
          localImagesChecked,
          gpsNearbyCount: nearbyCommissions.length,
          historicalChecked: false,
        };
        res.json(buildLocalArchiveIdentification(visualMatches[0], nearbyCommissions, diag, language));
        return;
      }
      partialArchiveMatches = visualMatches;

      // Check verified community confirmations (anti-troll verified matches synced from Turso/SQLite!)
      const commMatches = findVerifiedCommunityMatches(body.visualSignature, 90, 2).filter(
        (m) =>
          !isCandidateRejected(
            { year: m.year, commission: m.commission, motto: m.motto, referenceImageUrl: m.referenceImageUrl },
            rejectedCandidates
          )
      );
      if (!body.skipLocalMatch && !hasRejections && commMatches.length > 0) {
        const best: CommunityConfirmationRecord = commMatches[0];
        const copy = localMatchText(language);
        const sim = best.similarity ?? 92;
        res.json({
          isFalla: true,
          year: best.year,
          artist: best.artist,
          commission: best.commission,
          motto: best.motto,
          category: best.category,
          section: best.section,
          award: best.award,
          neighborhood: best.neighborhood,
          confidence: 'alta',
          confidenceScore: Math.min(99, Math.max(sim, best.aiVisualScore)),
          fieldCertainty: {
            year: best.year ? 'confirmado' : 'desconocido',
            artist: best.artist ? 'confirmado' : 'desconocido',
            commission: 'confirmado',
          },
          uncertainNotice: null,
          catalogCrossCheck: null,
          visualClues: [copy.archiveClue(sim)],
          summary: best.summary || copy.archiveSummary(sim),
          alternatives: [],
          sources: best.referencePageUrl
            ? [{ title: `${best.commission} (${best.year ?? ''})`, url: best.referencePageUrl }]
            : [],
          visualCandidates: [
            {
              id: `community-${best.id}`,
              referenceImageUrl: best.referenceImageUrl,
              referencePageUrl: best.referencePageUrl,
              referenceSourceLabel: 'Comunidad verificada',
              year: best.year,
              artist: best.artist,
              commission: best.commission,
              motto: best.motto,
              category: best.category,
              section: best.section,
              award: best.award,
              neighborhood: best.neighborhood,
              summary: best.summary || copy.archiveSummary(sim),
              visualClues: [copy.archiveClue(sim)],
              visualMatchVerdict: 'same_monument',
              visualMatchScore: Math.max(sim, best.aiVisualScore),
              fieldCertainty: {
                year: best.year ? 'confirmado' : 'desconocido',
                artist: best.artist ? 'confirmado' : 'desconocido',
                commission: 'confirmado',
              },
              verifiedGallery: [
                {
                  imageUrl: best.referenceImageUrl,
                  fullImageUrl: best.referenceImageUrl,
                  pageUrl: best.referencePageUrl,
                  title: [best.commission, best.year].filter(Boolean).join(' · '),
                  sourceLabel: 'Comunidad verificada',
                  isSketch: false,
                },
              ],
            },
          ],
          requiresVisualConfirmation: true,
          diagnostics: {
            lensStatus: 'skipped',
            lensMatchesCount: 0,
            lensSpecialistCount: 0,
            lensEnrichedPages: 0,
            geminiSearchUsed: false,
            localImagesChecked,
            gpsNearbyCount: nearbyCommissions.length,
            historicalChecked: true,
          },
          matchSource: 'local_archive',
          providerUsed: 'local',
          modelUsed: 'Verified Community Cache',
          searchGrounded: false,
          analyzedAt: new Date().toISOString(),
        });
        return;
      }

      let pass1Sig: { dHash: string; colorVec: number[]; vHash?: string; topHash?: string } =
        body.visualSignature;
      try {
        const multi1 = await computeMultiVisualSignaturesFromBuffer(
          Buffer.from(body.imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, ''), 'base64')
        );
        pass1Sig = {
          dHash: body.visualSignature.dHash || multi1.dHash,
          colorVec:
            Array.isArray(body.visualSignature.colorVec) && body.visualSignature.colorVec.length === 192
              ? body.visualSignature.colorVec
              : multi1.colorVec,
          vHash: multi1.vHash,
          topHash: multi1.topHash,
        };
      } catch {
        // Fall back to browser-supplied signature cleanly
      }
      referenceMatches = findReferenceImageMatches(pass1Sig, 86, 4).filter(
        (m) =>
          !isCandidateRejected(
            { year: m.year, commission: m.commission, motto: m.motto, referenceImageUrl: m.thumbUrl },
            rejectedCandidates
          )
      );
      if (
        !body.skipLocalMatch &&
        !hasRejections &&
        referenceMatches.length > 0 &&
        referenceMatches[0].source !== 'valencia_boceto' &&
        (referenceMatches[0].similarity ?? 0) >= 96 &&
        referenceMatches[0].commission &&
        referenceMatches[0].year &&
        referenceMatches[0].artist
      ) {
        const diag: AnalysisDiagnostics = {
          lensStatus: 'skipped',
          lensMatchesCount: 0,
          lensSpecialistCount: 0,
          lensEnrichedPages: 0,
          geminiSearchUsed: false,
          localImagesChecked,
          gpsNearbyCount: nearbyCommissions.length,
          historicalChecked: false,
        };
        res.json(
          buildReferenceCatalogIdentification(
            referenceMatches[0],
            referenceMatches,
            nearbyCommissions,
            diag,
            language
          )
        );
        return;
      }
    }

    // Layer 2a & 2b:
    // - Cloud Semantic Vector Search (Gemini Embedding 2 -> Turso DiskANN 512-dim, angle-invariant!)
    // - SerpApi Google Lens + Deep Page Reader (0 LLM tokens!)
    // Optimization (Turso-first fast path): when Turso is configured and SerpApi is active,
    // check Turso semantic vectors FIRST (~200-400ms). If a high-confidence real monument
    // candidate (>=78% cosine) is visually confirmed side-by-side by Gemini as same_monument,
    // we return immediately and save the monthly SerpApi Google Lens quota (250/mo)!
    const serpApiKey = req.header('x-serpapi-key')?.trim() || process.env.SERPAPI_API_KEY?.trim();
    const gcvApiKey =
      req.header('x-gcv-key')?.trim() || process.env.GOOGLE_CLOUD_VISION_API_KEY?.trim();
    const gcvMonthlyLimit = Math.max(
      0,
      Number.isFinite(Number(process.env.GCV_MONTHLY_LIMIT))
        ? Number(process.env.GCV_MONTHLY_LIMIT)
        : 950
    );
    const allowExtraSerpApi = process.env.SERPAPI_ALLOW_EXTRA_CALLS === 'true';
    const serpApiMaxCalls = Math.max(
      0,
      Number.isFinite(Number(process.env.SERPAPI_MAX_CALLS_PER_IDENTIFY))
        ? Number(process.env.SERPAPI_MAX_CALLS_PER_IDENTIFY)
        : 1
    );
    let serpApiCallsUsed = 0;
    const apiKey = req.header('x-api-key')?.trim() || process.env.GEMINI_API_KEY?.trim();
    const cleanBase64 = body.imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    const hintFilters = parseUserHintFilters(body.userHint);
    const exactCacheKey = buildExactImageCacheKey({
      imageBase64: cleanBase64,
      secondaryImageBase64,
      language,
      userHint: typeof body.userHint === 'string' ? body.userHint : undefined,
      exifHints: body.exifHints,
    });
    if (!hasRejections && !body.skipLocalMatch) {
      let cached = getCachedExactResult(exactCacheKey);
      if (!cached && isTursoConfigured()) {
        try {
          const rawTurso = await getTursoKv(`cache:${EXACT_IMAGE_CACHE_VERSION}:${exactCacheKey}`);
          if (rawTurso) {
            const parsed = JSON.parse(rawTurso) as ExactCacheEntry;
            if (parsed?.result && Date.now() < parsed.expiresAt) {
              cached = parsed.result;
              exactImageCache.set(exactCacheKey, parsed);
            }
          }
        } catch {
          // Ignore corrupt/network cache misses
        }
      }
      if (cached) {
        res.json(cached);
        return;
      }
    }
    const model =
      typeof body.model === 'string' && body.model.trim().length > 0
        ? body.model.trim()
        : process.env.GEMINI_MODEL?.trim() || GEMINI_MODELS[0];

    const runSemanticSearch = (): Promise<{ used: boolean; matches: ReferenceImageRecord[] }> =>
      apiKey && isTursoConfigured()
        ? embedImageWithGemini(body.lensImageBase64 || cleanBase64, mimeType, apiKey)
            .then(async (vec) => {
              if (!vec) return { used: false, matches: [] };
              const hits = await searchTursoSemanticVectors(vec, {
                limit: 6,
                yearMin: hintFilters.yearMin,
                yearMax: hintFilters.yearMax,
                category: hintFilters.category,
                minSimilarity: 60,
              });
              return { used: true, matches: hits };
            })
            .catch(() => ({ used: false, matches: [] }))
        : Promise.resolve({ used: false, matches: [] });

    const runLensSearch = async (): Promise<LensSearchResult> => {
      if (body.useSerpApiLens === false) {
        return {
          matches: [],
          status: 'skipped',
          rawCount: 0,
          specialistCount: 0,
          enrichedPages: 0,
        };
      }

      // Priority 1: Official Google Cloud Vision WEB_DETECTION (1,000 free/month, hard-capped at GCV_MONTHLY_LIMIT=950)
      if (gcvApiKey && gcvMonthlyLimit > 0) {
        const monthKey = `gcv_usage_${new Date().toISOString().slice(0, 7)}`;
        const localCount = getMonthlyUsageCount(monthKey);
        const cloudCount = isTursoConfigured() ? await getTursoMonthlyUsage(monthKey) : 0;
        if (Math.max(localCount, cloudCount) < gcvMonthlyLimit) {
          incrementMonthlyUsageCount(monthKey);
          if (isTursoConfigured()) {
            void incrementTursoMonthlyUsage(monthKey);
          }
          const gcvRes = await searchWithGoogleCloudVision({
            apiKey: gcvApiKey,
            imageBase64: body.lensImageBase64 || cleanBase64,
          });
          if (gcvRes.status === 'ok' && gcvRes.matches.length > 0) {
            return gcvRes;
          }
          if (!serpApiKey || serpApiCallsUsed >= serpApiMaxCalls) {
            return gcvRes;
          }
        }
      }

      // Priority 2: SerpApi Google Lens fallback (strictly capped at SERPAPI_MAX_CALLS_PER_IDENTIFY=1)
      if (!serpApiKey || serpApiCallsUsed >= serpApiMaxCalls) {
        return {
          matches: [],
          status: 'skipped',
          rawCount: 0,
          specialistCount: 0,
          enrichedPages: 0,
        };
      }
      serpApiCallsUsed++;
      return searchWithSerpApiLens({
        apiKey: serpApiKey,
        imageBase64: body.lensImageBase64 || cleanBase64,
        mimeType: 'image/jpeg',
      });
    };

    let semanticInit: { used: boolean; matches: ReferenceImageRecord[] };
    let lensResult: LensSearchResult;

    const tryTursoFirst =
      Boolean(apiKey) &&
      isTursoConfigured() &&
      Boolean(serpApiKey || gcvApiKey) &&
      body.useSerpApiLens !== false &&
      !hasRejections &&
      !body.skipLocalMatch;

    if (tryTursoFirst) {
      semanticInit = await runSemanticSearch();
      const nonRejectedSem = semanticInit.matches.filter(
        (m) =>
          !isCandidateRejected(
            { year: m.year, commission: m.commission ?? m.title, motto: m.motto, referenceImageUrl: m.thumbUrl },
            rejectedCandidates
          )
      );
      const fastCandidate = selectTursoFastPathCandidate(nonRejectedSem, 78);
      if (fastCandidate && apiKey) {
        try {
          const candB64 = await fetchReferenceImageAsBase64(fastCandidate.thumbUrl, 640);
          if (candB64) {
            const cmp = await compareTwoFallaPhotosWithGemini({
              apiKey,
              model,
              userImageBase64: cleanBase64,
              userMimeType: mimeType,
              candidateImageBase64: candB64,
              language,
            });
            if (cmp && cmp.image2IsMonument && cmp.verdict === 'same_monument' && cmp.score >= 82) {
              const diag: AnalysisDiagnostics = {
                lensStatus: 'skipped',
                lensMatchesCount: 0,
                lensSpecialistCount: 0,
                lensEnrichedPages: 0,
                semanticSearchUsed: true,
                semanticMatchesCount: nonRejectedSem.length,
                hintFilterUsed: hintFilters.hasStructuredFilter,
                geminiSearchUsed: false,
                localImagesChecked,
                gpsNearbyCount: nearbyCommissions.length,
                historicalChecked: dbStats.historicalCount > 0,
              };
              const confirmedId = buildReferenceCatalogIdentification(
                { ...fastCandidate, similarity: Math.max(fastCandidate.similarity ?? 80, cmp.score) },
                nonRejectedSem,
                nearbyCommissions,
                diag,
                language
              );
              confirmedId.confidence = 'alta';
              confirmedId.confidenceScore = Math.min(98, Math.max(85, cmp.score));
              if (cmp.reason) confirmedId.visualClues = [cmp.reason, ...confirmedId.visualClues];
              confirmedId.requiresVisualConfirmation = true;
              res.json(confirmedId);
              return;
            }
          }
        } catch {
          // Fall through cleanly to Google Lens
        }
      }
      // Turso did not confirm a definitive match — run Google Lens reusing semanticInit!
      lensResult = await runLensSearch();
    } else {
      [lensResult, semanticInit] = await Promise.all([runLensSearch(), runSemanticSearch()]);
    }

    let semanticMatches: ReferenceImageRecord[] = semanticInit.matches.filter(
      (m) =>
        !isCandidateRejected(
          { year: m.year, commission: m.commission ?? m.title, motto: m.motto, referenceImageUrl: m.thumbUrl },
          rejectedCandidates
        )
    );
    let semanticSearchUsed = semanticInit.used;

    const diagnosticsBase: Omit<AnalysisDiagnostics, 'geminiSearchUsed'> = {
      lensStatus: lensResult.status,
      lensMatchesCount: lensResult.rawCount,
      lensSpecialistCount: lensResult.specialistCount,
      lensEnrichedPages: lensResult.enrichedPages,
      lensError: lensResult.errorMessage,
      semanticSearchUsed,
      semanticMatchesCount: semanticMatches.length,
      hintFilterUsed: hintFilters.hasStructuredFilter,
      localImagesChecked,
      gpsNearbyCount: nearbyCommissions.length,
      historicalChecked: dbStats.historicalCount > 0,
    };

    // Layer 3: Google Gemini Free Tier (receives only 1 photo + concise evidence text!)
    if (!apiKey) {
      const localDiag: AnalysisDiagnostics = {
        ...diagnosticsBase,
        geminiSearchUsed: false,
      };
      if (referenceMatches.length > 0 && (referenceMatches[0].similarity ?? 0) >= 85) {
        res.json(
          buildReferenceCatalogIdentification(
            referenceMatches[0],
            referenceMatches,
            nearbyCommissions,
            localDiag,
            language
          )
        );
        return;
      }

      if (nearbyCommissions.length > 0) {
        res.json(
          buildLocalGpsFallbackIdentification(
            nearbyCommissions,
            lensResult,
            referenceMatches,
            localDiag,
            body.exifHints?.year,
            language
          )
        );
        return;
      }

      res.status(401).json({
        error:
          'Falta la clave gratuita de Gemini. Consíguela sin tarjeta en aistudio.google.com/apikey y añádela en Ajustes IA o en .env.',
        code: 'MISSING_API_KEY',
        lensMatches: lensResult.matches.length > 0 ? lensResult.matches : undefined,
      });
      return;
    }

    const useSearchGrounding = body.useSearchGrounding !== false;

    let result = await identifyWithGemini({
      apiKey,
      model,
      imageBase64: cleanBase64,
      mimeType,
      secondaryImageBase64,
      secondaryMimeType,
      language,
      useSearchGrounding,
      userHint: typeof body.userHint === 'string' ? body.userHint.slice(0, 400) : undefined,
      exifHints: body.exifHints,
      nearbyCommissions,
      lensMatches: lensResult.matches,
      referenceMatches,
      semanticMatches,
      partialArchiveMatches,
      rejectedCandidates,
      diagnosticsBase,
    });

    let allWebMatches: LensMatch[] = [...lensResult.matches];
    let catalogPhotoCandidates: CatalogFilteredHit[] = [];

    // Stage 2 Automatic Fallas Detective Pass:
    // Combines Forensic OCR (detectedTexts), hard user-hint filters (decades/year/category/barrio)
    // across all 51,000+ records, Smart Monument Auto-Cropping (stripping crowds/sky), and web search!
    const allConfirmed =
      !hasRejections &&
      result.confidence === 'alta' &&
      result.fieldCertainty.year === 'confirmado' &&
      result.fieldCertainty.artist === 'confirmado' &&
      result.fieldCertainty.commission === 'confirmado';

    if (result.isFalla && !allConfirmed) {
      const ocrTexts = result.detectedTexts ?? [];
      const ocrYearMatch = ocrTexts.join(' ').match(/\b(18[8-9]\d|19\d{2}|20[0-3]\d)\b/);
      const ocrYear = ocrYearMatch ? Number(ocrYearMatch[1]) : null;

      const keywords = [
        ...ocrTexts,
        ...(lensResult.hintKeywords ?? []),
        ...hintFilters.cleanTokens,
        ...(result.searchKeywords ?? []),
        ...(result.motto ? [result.motto] : []),
      ].filter((k) => k.trim().length >= 3);

      // Only apply HARD year filtering from explicit user hints — an OCR year painted on a sculpture
      // might be a historical commemoration (e.g. "1992" on a 2024 monument), so keep it as a soft keyword!
      const effectiveYearMin = hintFilters.yearMin;
      const effectiveYearMax = hintFilters.yearMax;
      const effectiveCategory =
        hintFilters.category ?? (result.category !== 'desconocido' ? result.category : null);

      let catalogKeywordHits: CatalogFilteredHit[] = [];
      if (keywords.length > 0 || effectiveYearMin !== null || ocrYear !== null) {
        catalogKeywordHits = searchCatalogByFilters({
          keywords,
          yearMin: effectiveYearMin,
          yearMax: effectiveYearMax,
          category: effectiveCategory,
          limit: 10,
        }).filter(
          (h) =>
            !isCandidateRejected(
              { year: h.year, commission: h.commission, motto: h.motto, referenceImageUrl: h.thumbUrl },
              rejectedCandidates
            )
        );
        catalogPhotoCandidates = catalogKeywordHits.filter((h) => Boolean(h.thumbUrl));
      }

      // Detect monochrome/sepia footage & archive watermarks (e.g. rtve.es, NO-DO, Filmoteca)
      const archiveSourceHint = detectArchiveSourceHint([
        ...ocrTexts,
        typeof body.userHint === 'string' ? body.userHint : '',
      ]);
      const isVintageTone = await detectVintageMonochromeTone(cleanBase64);
      const yearRangeUpper = parseYearRangeUpperBound(result.yearRange);
      const isHistoricalOrArchive = Boolean(
        isVintageTone ||
          archiveSourceHint ||
          (effectiveYearMin !== null && effectiveYearMin < 1995) ||
          (result.year !== null && result.year < 1995) ||
          (yearRangeUpper !== null && yearRangeUpper < 1995)
      );
      const hasStrongLensHit =
        lensResult.matches.some((m) => m.isExactMatch) || lensResult.specialistCount > 0;
      const shouldRetryLensWithCrop =
        !hasStrongLensHit || lensResult.rawCount < 2 || hasRejections;

      // Zero-cost local multi-hash & secondary-photo visual rescue (0 API tokens, <1ms RAM index):
      // Checks center-80% crop, horizontal flip, vertical/top-60% hashes (when backfilled),
      // AND the optional 2nd photo if the user supplied one!
      let localMultiCropHits = 0;
      const seenRefIds = new Set(referenceMatches.map((m) => m.id));
      if (referenceMatches.length === 0) {
        try {
          const multiSig = await computeMultiVisualSignaturesFromBuffer(Buffer.from(cleanBase64, 'base64'));
          const multiHits = findReferenceImageMatches(multiSig, 86, 4).filter(
            (m) =>
              !seenRefIds.has(m.id) &&
              !isCandidateRejected(
                { year: m.year, commission: m.commission ?? m.title, motto: m.motto, referenceImageUrl: m.thumbUrl },
                rejectedCandidates
              )
          );
          for (const m of multiHits) seenRefIds.add(m.id);
          if (multiHits.length > 0) {
            referenceMatches = [...referenceMatches, ...multiHits].slice(0, 6);
            localMultiCropHits += multiHits.length;
          }
        } catch {
          // ignore decode error
        }
      }
      if (referenceMatches.length === 0) {
        const altHits = await findAlternateLocalReferenceMatches(
          cleanBase64,
          seenRefIds,
          rejectedCandidates,
          87
        );
        if (altHits.length > 0) {
          referenceMatches = [...referenceMatches, ...altHits].slice(0, 6);
          localMultiCropHits += altHits.length;
        }
      }
      if (secondaryImageBase64) {
        try {
          const secMulti = await computeMultiVisualSignaturesFromBuffer(Buffer.from(secondaryImageBase64, 'base64'));
          const secHits = findReferenceImageMatches(secMulti, 86, 4).filter(
            (m) =>
              !seenRefIds.has(m.id) &&
              !isCandidateRejected(
                { year: m.year, commission: m.commission ?? m.title, motto: m.motto, referenceImageUrl: m.thumbUrl },
                rejectedCandidates
              )
          );
          for (const m of secHits) seenRefIds.add(m.id);
          if (secHits.length > 0) {
            referenceMatches = [...referenceMatches, ...secHits]
              .sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0))
              .slice(0, 6);
            localMultiCropHits += secHits.length;
          }
        } catch {
          // ignore secondary decode error
        }
      }

      // Smart Auto-Crop when the monument occupies a small/cluttered portion of the frame
      // or when Pass 1 Lens found no exact match or specialist Fallas portal (also strips watermarks like rtve.es!)
      let autoCropUsed = false;
      let croppedLensMatches: LensMatch[] = [];
      if (
        result.monumentBox &&
        (shouldRetryLensWithCrop || semanticMatches.length === 0 || referenceMatches.length === 0)
      ) {
        const croppedB64 = await cropMonumentWithSharp(cleanBase64, result.monumentBox);
        if (croppedB64) {
          autoCropUsed = true;
          const croppedLocalPromise = computeVisualSignatureFromBuffer(
            Buffer.from(croppedB64, 'base64')
          )
            .then((cSig) =>
              findReferenceImageMatches(cSig, 86, 4).filter(
                (m) =>
                  !seenRefIds.has(m.id) &&
                  !isCandidateRejected(
                    { year: m.year, commission: m.commission ?? m.title, motto: m.motto, referenceImageUrl: m.thumbUrl },
                    rejectedCandidates
                  )
              )
            )
            .catch(() => []);

          let cropGcvUsed = false;
          let canCropGcv = false;
          if (gcvApiKey && gcvMonthlyLimit > 0 && shouldRetryLensWithCrop && body.useSerpApiLens !== false) {
            const monthKey = `gcv_usage_${new Date().toISOString().slice(0, 7)}`;
            const maxUsed = Math.max(
              getMonthlyUsageCount(monthKey),
              isTursoConfigured() ? await getTursoMonthlyUsage(monthKey) : 0
            );
            if (maxUsed < gcvMonthlyLimit) {
              canCropGcv = true;
              cropGcvUsed = true;
              incrementMonthlyUsageCount(monthKey);
              if (isTursoConfigured()) void incrementTursoMonthlyUsage(monthKey);
            }
          }

          const canCropLens =
            !cropGcvUsed &&
            Boolean(serpApiKey) &&
            body.useSerpApiLens !== false &&
            shouldRetryLensWithCrop &&
            serpApiCallsUsed < serpApiMaxCalls;
          if (canCropLens) serpApiCallsUsed++;

          const [cropLocal, cropLens, cropSem] = await Promise.all([
            croppedLocalPromise,
            canCropGcv && gcvApiKey
              ? searchWithGoogleCloudVision({ apiKey: gcvApiKey, imageBase64: croppedB64 })
              : canCropLens && serpApiKey
                ? searchWithSerpApiLens({
                    apiKey: serpApiKey,
                    imageBase64: croppedB64,
                    mimeType: 'image/jpeg',
                  })
                : Promise.resolve(null),
            isTursoConfigured()
              ? embedImageWithGemini(croppedB64, 'image/jpeg', apiKey)
                  .then((vec) =>
                    vec
                      ? searchTursoSemanticVectors(vec, {
                          limit: 6,
                          yearMin: effectiveYearMin,
                          yearMax: effectiveYearMax,
                          category: effectiveCategory,
                          minSimilarity: 58,
                        })
                      : []
                  )
                  .catch(() => [])
              : Promise.resolve([]),
          ]);

          if (cropLocal.length > 0) {
            for (const m of cropLocal) seenRefIds.add(m.id);
            referenceMatches = [...referenceMatches, ...cropLocal]
              .sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0))
              .slice(0, 6);
            localMultiCropHits += cropLocal.length;
          }
          if (cropLens && cropLens.matches.length > 0) {
            croppedLensMatches = cropLens.matches;
          }
          if (cropSem.length > 0) {
            semanticSearchUsed = true;
            const seenSem = new Set(semanticMatches.map((m) => m.id));
            for (const m of cropSem) {
              if (
                seenSem.has(m.id) ||
                isCandidateRejected(
                  { year: m.year, commission: m.commission ?? m.title, motto: m.motto, referenceImageUrl: m.thumbUrl },
                  rejectedCandidates
                )
              ) {
                continue;
              }
              seenSem.add(m.id);
              semanticMatches.push(m);
            }
            semanticMatches.sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0));
            semanticMatches = semanticMatches.slice(0, 6);
          }
        }
      }

      const cropFoundStrongHit =
        croppedLensMatches.some((m) => m.isExactMatch || m.isSpecialistSource);

      const canDetectiveWeb =
        Boolean(serpApiKey) &&
        body.useSerpApiLens !== false &&
        serpApiCallsUsed < serpApiMaxCalls &&
        (keywords.length > 0 || archiveSourceHint !== null) &&
        ((isHistoricalOrArchive && !cropFoundStrongHit) ||
          (shouldRetryLensWithCrop && croppedLensMatches.length === 0));
      if (canDetectiveWeb) serpApiCallsUsed++;

      const detectiveWebMatches =
        canDetectiveWeb && serpApiKey
          ? await searchFallasWebWithSerpApi({
              apiKey: serpApiKey,
              keywords,
              category: effectiveCategory ?? result.category,
              yearHint: body.exifHints?.year ?? hintFilters.exactYear ?? ocrYear ?? result.year,
              isHistoricalOrArchive,
              archiveSourceHint,
            })
          : [];

      // If the 1st photo (and its crop) got no strong Lens hit AND a 2nd photo was provided,
      // run Google Lens on the 2nd photo only when per-request SerpApi budget allows.
      if (
        secondaryImageBase64 &&
        serpApiKey &&
        body.useSerpApiLens !== false &&
        serpApiCallsUsed < serpApiMaxCalls &&
        !hasStrongLensHit &&
        !cropFoundStrongHit
      ) {
        serpApiCallsUsed++;
        try {
          const secLens = await searchWithSerpApiLens({
            apiKey: serpApiKey,
            imageBase64: secondaryImageBase64,
            mimeType: secondaryMimeType,
          });
          if (secLens.matches.length > 0) {
            croppedLensMatches = [...croppedLensMatches, ...secLens.matches].slice(0, 8);
          }
        } catch {
          // ignore secondary Lens failure
        }
      }

      const combinedPass2Web = [...croppedLensMatches, ...detectiveWebMatches];
      allWebMatches = [...allWebMatches, ...combinedPass2Web];

      if (
        catalogKeywordHits.length > 0 ||
        combinedPass2Web.length > 0 ||
        localMultiCropHits > 0 ||
        autoCropUsed
      ) {
        const updatedDiagBase: Omit<AnalysisDiagnostics, 'geminiSearchUsed'> = {
          ...diagnosticsBase,
          detectivePassUsed: true,
          detectiveCatalogHits: catalogKeywordHits.length,
          detectiveWebHits: combinedPass2Web.length,
          semanticSearchUsed,
          semanticMatchesCount: semanticMatches.length,
          autoCropUsed,
          ocrTextsCount: ocrTexts.length,
          hintFilterUsed: hintFilters.hasStructuredFilter,
        };

        try {
          result = await identifyWithGemini({
            apiKey,
            model,
            imageBase64: cleanBase64,
            mimeType,
            secondaryImageBase64,
            secondaryMimeType,
            language,
            useSearchGrounding,
            userHint:
              typeof body.userHint === 'string' ? body.userHint.slice(0, 400) : undefined,
            exifHints: body.exifHints,
            nearbyCommissions,
            lensMatches: lensResult.matches,
            detectiveWebMatches: combinedPass2Web,
            catalogKeywordHits,
            referenceMatches,
            semanticMatches,
            partialArchiveMatches,
            rejectedCandidates,
            diagnosticsBase: updatedDiagBase,
          });
        } catch {
          // Keep Pass 1 result if Pass 2 hits a transient rate limit
        }
      }
    }

    // Stage 2b: Smart model escalation on hard/uncertain photos!
    // Keeps fast & cheap gemini-3.5-flash-lite for easy photos, and escalates automatically
    // to gemini-3.5-flash (stronger spatial vision + reasoning, separate free quota) when
    // confidence is low and the user didn't explicitly pin a different model.
    const usedLiteModel = /flash-lite/i.test(result.modelUsed || model);
    const shouldEscalateModel =
      result.isFalla &&
      usedLiteModel &&
      !reqBody?.model &&
      (result.confidence === 'baja' ||
        (result.confidence === 'media' && result.fieldCertainty.commission !== 'confirmado'));

    if (shouldEscalateModel) {
      try {
        const escalated = await identifyWithGemini({
          apiKey,
          model: 'gemini-3.5-flash',
          imageBase64: cleanBase64,
          mimeType,
          secondaryImageBase64,
          secondaryMimeType,
          language,
          useSearchGrounding,
          userHint:
            typeof body.userHint === 'string' ? body.userHint.slice(0, 400) : undefined,
          exifHints: body.exifHints,
          nearbyCommissions,
          lensMatches: lensResult.matches,
          detectiveWebMatches: allWebMatches.slice(lensResult.matches.length),
          catalogKeywordHits: catalogPhotoCandidates,
          referenceMatches,
          semanticMatches,
          partialArchiveMatches,
          rejectedCandidates,
          diagnosticsBase: {
            ...diagnosticsBase,
            detectivePassUsed: true,
            semanticSearchUsed,
            semanticMatchesCount: semanticMatches.length,
          },
        });
        const prevScore = result.confidenceScore ?? 0;
        const nextScore = escalated.confidenceScore ?? 0;
        const rankConf = (c: FallaIdentification['confidence']) =>
          c === 'alta' ? 3 : c === 'media' ? 2 : 1;
        if (
          rankConf(escalated.confidence) > rankConf(result.confidence) ||
          (escalated.confidence === result.confidence && nextScore >= prevScore + 5) ||
          (!result.commission && Boolean(escalated.commission))
        ) {
          result = escalated;
        }
      } catch {
        // Keep flash-lite result cleanly if flash quota is unavailable
      }
    }

    // Stage 3: Strict 2-Image Visual Verification Gatekeeper!
    // Fetches real reference photo(s) for proposed candidate(s), compares BOTH images side-by-side
    // with Gemini to eliminate false positives, and attaches visualCandidates for "¿Es esta falla?".
    if (result.isFalla) {
      result = await verifyAndAttachVisualCandidates({
        result,
        userImageBase64: cleanBase64,
        userMimeType: mimeType,
        apiKey,
        serpApiKey: allowExtraSerpApi ? serpApiKey : undefined,
        model: result.modelUsed || model,
        language,
        allLensMatches: allWebMatches,
        referenceMatches,
        semanticMatches,
        catalogPhotoCandidates,
        rejectedCandidates,
      });
    }

    // Format street/commission names in Valencian when `va` is active, Spanish for `es` and other languages
    if (result.commission) {
      result.commission = localizeCommissionName(result.commission, language);
    }
    if (result.alternatives) {
      result.alternatives = result.alternatives.map((a) => ({
        ...a,
        commission: a.commission ? localizeCommissionName(a.commission, language) : a.commission,
      }));
    }
    if (result.visualCandidates) {
      result.visualCandidates = result.visualCandidates.map((c) => ({
        ...c,
        commission: c.commission ? localizeCommissionName(c.commission, language) : c.commission,
      }));
    }
    if (result.nearbyCommissions) {
      result.nearbyCommissions = result.nearbyCommissions.map((n) => ({
        ...n,
        commission: localizeCommissionName(n.commission, language),
      }));
    }

    if (!hasRejections && !body.skipLocalMatch) {
      setCachedExactResult(exactCacheKey, result);
      if (isTursoConfigured() && result.isFalla && result.confidence !== 'baja') {
        try {
          const payload = JSON.stringify({
            result,
            expiresAt: Date.now() + EXACT_IMAGE_CACHE_TTL_MS,
          });
          if (payload.length < 180_000) {
            void setTursoKv(`cache:${EXACT_IMAGE_CACHE_VERSION}:${exactCacheKey}`, payload);
          }
        } catch {
          // Non-fatal
        }
      }
    }

    res.json(result);
  } catch (err) {
    if (err instanceof ProviderError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    const message =
      err instanceof Error ? err.message : 'Error inesperado al analizar la fotografía.';
    res.status(500).json({ error: message, code: 'INTERNAL_ERROR' });
  }
});

// Serve built frontend in production if dist/ exists
const distDir = path.join(projectRoot, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

async function bootstrap(): Promise<void> {
  // Constant-RAM streaming seed load for ephemeral hosts like Render Free (512MB)
  if (await loadSeedSnapshotIfEmptyAsync()) {
    const seeded = getDatabaseStats();
    console.log(
      `[Identificador de Fallas Seed] Base pre-indexada cargada (streaming): ${seeded.referenceTotal} imágenes, ${seeded.officialCount} Open Data, ${seeded.historicalCount} históricas.`
    );
  }

  // Auto-seed Official València Open Data & Wikipedia Historical Fallas in background if still empty
  const initialStats = getDatabaseStats();
  if (initialStats.officialCount === 0) {
    syncValenciaOpenData()
      .then((stats) => {
        console.log(
          `[Identificador de Fallas OpenData] Catálogo oficial sincronizado: ${stats.officialCount} fallas.`
        );
      })
      .catch((err) => {
        console.warn(
          `[Identificador de Fallas OpenData] Aviso: ${err instanceof Error ? err.message : String(err)}`
        );
      });
  }
  if (initialStats.historicalCount === 0) {
    syncWikipediaHistoricalCatalog()
      .then((res) => {
        console.log(
          `[Identificador de Fallas Histórico] Catálogo histórico Wikipedia sincronizado: ${res.imported} fallas (1887–2026).`
        );
      })
      .catch((err) => {
        console.warn(
          `[Identificador de Fallas Histórico] Aviso: ${err instanceof Error ? err.message : String(err)}`
        );
      });
  }

  // Pull persisted verified community confirmations & rejections from Turso cloud (if configured)
  initTursoAndPullIntoLocalDb()
    .then((res) => {
      if (res.enabled) {
        console.log(
          `[Identificador de Fallas Turso] Persistencia en la nube activa (${res.pulledConfirmations} confirmaciones cargadas).`
        );
      }
    })
    .catch((err) => {
      console.warn(
        `[Identificador de Fallas Turso] Aviso: ${err instanceof Error ? err.message : String(err)}`
      );
    });

  app.listen(PORT, () => {
    console.log(`[Identificador de Fallas API] Servidor escuchando en http://localhost:${PORT}`);
  });
}

void bootstrap();
