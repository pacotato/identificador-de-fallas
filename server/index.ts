import 'dotenv/config';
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
  deleteArchivedFalla,
  findNearbyOfficialFallas,
  findReferenceImageMatches,
  findVisualArchiveMatches,
  getDatabaseStats,
  listArchivedFallas,
  listReferenceImages,
  loadSeedSnapshotIfEmpty,
  saveArchivedFalla,
  searchCatalogByKeywords,
  searchHistoricalFallas,
  searchOfficialCatalog,
  syncValenciaOpenData,
} from './db.js';
import { searchFallasWebWithSerpApi, searchWithSerpApiLens } from './lens.js';
import { identifyWithGemini, ProviderError } from './providers.js';
import type {
  AnalysisDiagnostics,
  ArchivedFalla,
  FallaCategory,
  FallaIdentification,
  IdentifyRequest,
  Language,
  LensSearchResult,
  NearbyCommission,
  ReferenceImageRecord,
  ServerConfigResponse,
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
  'gemini-2.5-flash-lite',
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

function buildLocalArchiveIdentification(
  match: ArchivedFalla,
  nearbyCommissions: NearbyCommission[],
  diagnostics: AnalysisDiagnostics,
  language: Language
): FallaIdentification {
  const similarity = match.similarity ?? 92;
  const isVa = language === 'va';
  return {
    isFalla: true,
    year: match.year,
    artist: match.artist,
    commission: match.commission,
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
    visualClues: [
      isVa
        ? `Coincidència visual directa (${similarity}%) amb una falla ja verificada en la teua base de dades local SQLite.`
        : `Coincidencia visual directa (${similarity}%) con una falla ya verificada en tu base de datos local SQLite.`,
      ...(match.notes ? [match.notes] : []),
    ],
    summary: isVa
      ? `Identificada a l'instant i sense consumir cap token d'IA gràcies al teu arxiu visual local (${similarity}% de similitud).`
      : `Identificada al instante y sin consumir ningún token de IA gracias a tu archivo visual local (${similarity}% de similitud).`,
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
  const isVa = language === 'va';
  const sourceLabel =
    match.source === 'valencia_boceto'
      ? 'Catálogo de Bocetos Oficiales (Ajuntament de València)'
      : match.source === 'flickr'
        ? 'Banco Público de Fotos (Flickr)'
        : 'Banco de Fotos de Fallas (Wikimedia Commons)';

  return {
    isFalla: true,
    year: match.year,
    artist: match.artist,
    commission: match.commission,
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
    uncertainNotice:
      !match.artist || !match.commission || !match.year
        ? isVa
          ? 'La coincidència visual en el banc de referència no inclou tots els camps (any, artista o comissió). Polsa «Reanalitzar amb IA» per a completar-los amb rigor.'
          : 'La coincidencia visual en el banco de referencia no incluye todos los campos (año, artista o comisión). Pulsa «Reanalizar con IA» para completarlos con rigor.'
        : null,
    catalogCrossCheck: null,
    visualClues: [
      isVa
        ? `Coincidència visual (${similarity}%) amb «${match.title}» en ${sourceLabel}.`
        : `Coincidencia visual (${similarity}%) con «${match.title}» en ${sourceLabel}.`,
    ],
    summary: isVa
      ? `Imatge trobada directament en el nostre catàleg visual gratuït (${sourceLabel}) amb un ${similarity}% de similitud i 0 tokens consumits.`
      : `Imagen encontrada directamente en nuestro catálogo visual gratuito (${sourceLabel}) con un ${similarity}% de similitud y 0 tokens consumidos.`,
    alternatives: allRefMatches.slice(1, 3).map((m) => ({
      year: m.year,
      artist: m.artist,
      commission: m.commission ?? m.title,
      motto: m.motto,
      reason: isVa
        ? `Coincidència visual (${m.similarity}%) en ${m.source}.`
        : `Coincidencia visual (${m.similarity}%) en ${m.source}.`,
    })),
    sources: [{ title: match.title, url: match.pageUrl }],
    referenceMatches: allRefMatches,
    nearbyCommissions: nearbyCommissions.length > 0 ? nearbyCommissions : undefined,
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
  const isVa = language === 'va';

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
    uncertainNotice: sameYearAsCatalog
      ? null
      : isVa
        ? 'Hem identificat la comissió per GPS (Open Data València), però com que l’any no coincidix amb el catàleg vigent, deixem l’artista sense confirmar per a no cometre errors.'
        : 'Hemos identificado la comisión por GPS (Open Data València), pero como el año no coincide con el catálogo vigente, dejamos el artista sin confirmar para no cometer errores.',
    catalogCrossCheck: null,
    visualClues: [
      isVa
        ? `Ubicació GPS EXIF a ${best.distanceMeters} metres de la demarcació oficial de ${best.commission} (Open Data Ajuntament de València).`
        : `Ubicación GPS EXIF a ${best.distanceMeters} metros de la demarcación oficial de ${best.commission} (Open Data Ayuntamiento de València).`,
      ...(exifYear
        ? [
            isVa
              ? `Data EXIF de captura de l'any ${exifYear}.`
              : `Fecha EXIF de captura del año ${exifYear}.`,
          ]
        : []),
    ],
    summary: isVa
      ? `Identificació 100% gratuïta basada en el catàleg oficial d'Open Data de l'Ajuntament de València i les metadades GPS de la foto.`
      : `Identificación 100% gratuita basada en el catálogo oficial de Open Data del Ayuntamiento de València y los metadatos GPS de la foto.`,
    alternatives: nearby.slice(1, 4).map((c) => ({
      year: exifYear ?? c.year,
      artist: exifYear && c.year === exifYear ? c.artist : null,
      commission: c.commission,
      motto: exifYear && c.year === exifYear ? c.motto : null,
      reason: isVa
        ? `Comissió oficial a ${c.distanceMeters} m (${c.category}).`
        : `Comisión oficial a ${c.distanceMeters} m (${c.category}).`,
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

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'fallaid-valencia' });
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

app.post('/api/database/sync', async (_req, res) => {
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

app.get('/api/database/references', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
  res.json({
    records: listReferenceImages(q, limit),
    stats: getDatabaseStats(),
    indexing: getIndexingProgress(),
  });
});

app.get('/api/database/catalog', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
  res.json({
    records: searchOfficialCatalog(q, limit),
    historical: searchHistoricalFallas(q, limit),
    stats: getDatabaseStats(),
  });
});

app.get('/api/database/archive', (_req, res) => {
  res.json({ entries: listArchivedFallas(100), stats: getDatabaseStats() });
});

app.post('/api/database/archive', (req, res) => {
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
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }
  const deleted = deleteArchivedFalla(id);
  res.json({ ok: deleted, stats: getDatabaseStats() });
});

// --- Multi-layer 100% Free Identification Pipeline ---

app.post('/api/identify', async (req, res) => {
  try {
    const clientIp = req.ip || 'local';
    const usesOwnBrowserKey = Boolean(req.header('x-api-key')?.trim());
    if (!usesOwnBrowserKey) {
      const rl = checkIdentifyRateLimit(clientIp);
      if (!rl.allowed) {
        res.status(429).json({
          error: `Demasiadas consultas seguidas. Espera ${rl.retryAfterSec}s o añade tu propia clave gratuita en Ajustes IA.`,
          code: 'RATE_LIMIT',
        });
        return;
      }
    }

    const body = req.body as Partial<IdentifyRequest> | undefined;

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

    const language: Language = body.language === 'va' ? 'va' : 'es';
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
      const visualMatches = findVisualArchiveMatches(body.visualSignature, 76, 3);
      if (
        !body.skipLocalMatch &&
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

      referenceMatches = findReferenceImageMatches(body.visualSignature, 86, 4);
      if (
        !body.skipLocalMatch &&
        referenceMatches.length > 0 &&
        (referenceMatches[0].similarity ?? 0) >= 92 &&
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

    // Layer 2: Free-Tier SerpApi Google Lens + Deep Page Reader (0 LLM tokens!)
    const serpApiKey = req.header('x-serpapi-key')?.trim() || process.env.SERPAPI_API_KEY?.trim();
    let lensResult: LensSearchResult = {
      matches: [],
      status: 'skipped',
      rawCount: 0,
      specialistCount: 0,
      enrichedPages: 0,
    };

    if (serpApiKey && body.useSerpApiLens !== false) {
      lensResult = await searchWithSerpApiLens({
        apiKey: serpApiKey,
        imageBase64: body.lensImageBase64 || body.imageBase64,
        mimeType: 'image/jpeg',
      });
    }

    const diagnosticsBase: Omit<AnalysisDiagnostics, 'geminiSearchUsed'> = {
      lensStatus: lensResult.status,
      lensMatchesCount: lensResult.rawCount,
      lensSpecialistCount: lensResult.specialistCount,
      lensEnrichedPages: lensResult.enrichedPages,
      lensError: lensResult.errorMessage,
      localImagesChecked,
      gpsNearbyCount: nearbyCommissions.length,
      historicalChecked: dbStats.historicalCount > 0,
    };

    // Layer 3: Google Gemini Free Tier (receives only 1 photo + concise evidence text!)
    const apiKey = req.header('x-api-key')?.trim() || process.env.GEMINI_API_KEY?.trim();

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

    const model =
      typeof body.model === 'string' && body.model.trim().length > 0
        ? body.model.trim()
        : process.env.GEMINI_MODEL?.trim() || GEMINI_MODELS[0];

    const useSearchGrounding = body.useSearchGrounding !== false;
    const cleanBase64 = body.imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

    let result = await identifyWithGemini({
      apiKey,
      model,
      imageBase64: cleanBase64,
      mimeType,
      language,
      useSearchGrounding,
      userHint: typeof body.userHint === 'string' ? body.userHint.slice(0, 400) : undefined,
      exifHints: body.exifHints,
      nearbyCommissions,
      lensMatches: lensResult.matches,
      referenceMatches,
      partialArchiveMatches,
      diagnosticsBase,
    });

    // Stage 2 Automatic Fallas Detective Pass:
    // If Pass 1 didn't achieve confirmed high certainty, search our SQLite Historical/Official DB
    // AND Fallas web portals (via SerpApi Google Search) using the visual motifs Gemini spotted!
    const allConfirmed =
      result.confidence === 'alta' &&
      result.fieldCertainty.year === 'confirmado' &&
      result.fieldCertainty.artist === 'confirmado' &&
      result.fieldCertainty.commission === 'confirmado';

    if (result.isFalla && !allConfirmed) {
      const hintYearMatch = body.userHint?.match(/\b(18[8-9]\d|19\d{2}|20[0-3]\d)\b/);
      const hintYear = hintYearMatch ? Number(hintYearMatch[1]) : null;
      const keywords = [
        ...(body.userHint ? [body.userHint] : []),
        ...(result.searchKeywords ?? []),
        ...(result.motto ? [result.motto] : []),
      ].filter((k) => k.trim().length >= 3);

      if (keywords.length > 0) {
        const catalogKeywordHits = searchCatalogByKeywords(keywords, 8);
        const detectiveWebMatches =
          serpApiKey && body.useSerpApiLens !== false && lensResult.rawCount < 2
            ? await searchFallasWebWithSerpApi({
                apiKey: serpApiKey,
                keywords,
                category: result.category,
                yearHint: body.exifHints?.year ?? hintYear ?? result.year,
              })
            : [];

        if (catalogKeywordHits.length > 0 || detectiveWebMatches.length > 0) {
          const updatedDiagBase = {
            ...diagnosticsBase,
            detectivePassUsed: true,
            detectiveCatalogHits: catalogKeywordHits.length,
            detectiveWebHits: detectiveWebMatches.length,
          };

          try {
            result = await identifyWithGemini({
              apiKey,
              model,
              imageBase64: cleanBase64,
              mimeType,
              language,
              useSearchGrounding,
              userHint:
                typeof body.userHint === 'string' ? body.userHint.slice(0, 400) : undefined,
              exifHints: body.exifHints,
              nearbyCommissions,
              lensMatches: lensResult.matches,
              detectiveWebMatches,
              catalogKeywordHits,
              referenceMatches,
              partialArchiveMatches,
              diagnosticsBase: updatedDiagBase,
            });
          } catch {
            // Keep Pass 1 result if Pass 2 hits a transient rate limit
          }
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

// Instant seed load for ephemeral hosts like Render Free (restores 1,100+ visual refs & 990+ catalogs in <1s)
if (loadSeedSnapshotIfEmpty()) {
  const seeded = getDatabaseStats();
  console.log(
    `[FallaID Seed] Base pre-indexada cargada: ${seeded.referenceTotal} imágenes, ${seeded.officialCount} Open Data, ${seeded.historicalCount} históricas.`
  );
}

// Auto-seed Official València Open Data & Wikipedia Historical Fallas in background if still empty
const initialStats = getDatabaseStats();
if (initialStats.officialCount === 0) {
  syncValenciaOpenData()
    .then((stats) => {
      console.log(
        `[FallaID OpenData] Catálogo oficial sincronizado: ${stats.officialCount} fallas.`
      );
    })
    .catch((err) => {
      console.warn(
        `[FallaID OpenData] Aviso: ${err instanceof Error ? err.message : String(err)}`
      );
    });
}
if (initialStats.historicalCount === 0) {
  syncWikipediaHistoricalCatalog()
    .then((res) => {
      console.log(
        `[FallaID Histórico] Catálogo histórico Wikipedia sincronizado: ${res.imported} fallas (1887–2026).`
      );
    })
    .catch((err) => {
      console.warn(
        `[FallaID Histórico] Aviso: ${err instanceof Error ? err.message : String(err)}`
      );
    });
}

app.listen(PORT, () => {
  console.log(`[FallaID API] Servidor escuchando en http://localhost:${PORT}`);
});
