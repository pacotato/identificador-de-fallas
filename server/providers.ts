import sharp from 'sharp';
import {
  buildSystemPrompt,
  buildUserPrompt,
  filterLinksForIdentifiedFalla,
  parseIdentificationResponse,
  type CatalogKeywordHit,
} from './prompt.js';
import {
  crossCheckAllCatalogs,
  findReferenceGalleryByMetadata,
  findReferenceImageByUrl,
  getDatabaseStats,
  lookupOfficialCensoByCommission,
  type CatalogFilteredHit,
} from './db.js';
import {
  fetchFullArticleText,
  fetchReferenceImageAsBase64,
  findReferenceImageForFalla,
  isLikelySketchImage,
} from './lens.js';
import type {
  AnalysisDiagnostics,
  ArchivedFalla,
  ExifHints,
  FallaIdentification,
  GalleryPhoto,
  GroundingSource,
  Language,
  LensMatch,
  MatchSource,
  NearbyCommission,
  ReferenceImageRecord,
  RejectedCandidate,
  VisualCandidate,
  VisualMatchVerdict,
} from './types.js';

const PROVIDER_ERROR_MESSAGES: Record<
  Language,
  {
    HIGH_DEMAND: string;
    RATE_LIMIT: string;
    INVALID_API_KEY: string;
    EMPTY_RESPONSE: string;
    GEMINI_ERROR: string;
  }
> = {
  es: {
    HIGH_DEMAND:
      'El servicio de IA está teniendo mucha demanda en este momento. Es temporal; inténtalo de nuevo en unos segundos.',
    RATE_LIMIT:
      'Se ha alcanzado el límite temporal de peticiones de IA. Espera unos segundos e inténtalo de nuevo.',
    INVALID_API_KEY:
      'La clave API de Gemini no es válida o no tiene permisos. Revísala en Ajustes.',
    EMPTY_RESPONSE:
      'No se pudo obtener un análisis para esta imagen. Prueba de nuevo o con otra foto.',
    GEMINI_ERROR:
      'No se pudo completar el análisis con IA en este momento. Inténtalo de nuevo en unos segundos.',
  },
  va: {
    HIGH_DEMAND:
      'El servici d’IA té molta demanda en este moment. És temporal; torna-ho a intentar en uns segons.',
    RATE_LIMIT:
      'S’ha arribat al límit temporal de peticions d’IA. Espera uns segons i torna-ho a provar.',
    INVALID_API_KEY:
      'La clau API de Gemini no és vàlida o no té permisos. Revisa-la en Ajustos.',
    EMPTY_RESPONSE:
      'No s’ha pogut obtindre una anàlisi per a esta imatge. Prova de nou o amb una altra foto.',
    GEMINI_ERROR:
      'No s’ha pogut completar l’anàlisi amb IA en este moment. Torna-ho a provar en uns segons.',
  },
  en: {
    HIGH_DEMAND:
      'The AI service is currently experiencing high demand. This is temporary—please try again in a few seconds.',
    RATE_LIMIT:
      'The temporary AI request limit has been reached. Please wait a few seconds and try again.',
    INVALID_API_KEY:
      'The Gemini API key is invalid or lacks permissions. Please check it in Settings.',
    EMPTY_RESPONSE:
      'Could not get an analysis for this image. Please try again or upload another photo.',
    GEMINI_ERROR:
      'Could not complete the AI analysis right now. Please try again in a few seconds.',
  },
  fr: {
    HIGH_DEMAND:
      'Le service d’IA connaît actuellement une forte demande. C’est temporaire, veuillez réessayer dans quelques secondes.',
    RATE_LIMIT:
      'La limite temporaire de requêtes d’IA a été atteinte. Veuillez patienter quelques secondes et réessayer.',
    INVALID_API_KEY:
      'La clé API Gemini n’est pas valide ou manque d’autorisations. Vérifiez-la dans Réglages.',
    EMPTY_RESPONSE:
      'Impossible d’obtenir une analyse pour cette image. Réessayez ou importez une autre photo.',
    GEMINI_ERROR:
      'Impossible de terminer l’analyse par IA pour le moment. Veuillez réessayer dans quelques secondes.',
  },
  de: {
    HIGH_DEMAND:
      'Der KI-Dienst ist derzeit stark ausgelastet. Das ist vorübergehend – bitte versuche es in einigen Sekunden erneut.',
    RATE_LIMIT:
      'Das vorübergehende KI-Anfragelimit wurde erreicht. Bitte warte einige Sekunden und versuche es erneut.',
    INVALID_API_KEY:
      'Der Gemini-API-Schlüssel ist ungültig oder hat keine Berechtigung. Bitte prüfe ihn in den Einstellungen.',
    EMPTY_RESPONSE:
      'Für dieses Bild konnte keine Analyse erstellt werden. Bitte versuche es erneut oder wähle ein anderes Foto.',
    GEMINI_ERROR:
      'Die KI-Analyse konnte derzeit nicht abgeschlossen werden. Bitte versuche es in einigen Sekunden erneut.',
  },
  it: {
    HIGH_DEMAND:
      'Il servizio di IA sta registrando un’elevata richiesta in questo momento. È temporaneo: riprova tra qualche secondo.',
    RATE_LIMIT:
      'È stato raggiunto il limite temporaneo di richieste IA. Attendi qualche secondo e riprova.',
    INVALID_API_KEY:
      'La chiave API di Gemini non è valida o non dispone dei permessi. Controllala nelle Impostazioni.',
    EMPTY_RESPONSE:
      'Impossibile ottenere un’analisi per questa immagine. Riprova o carica un’altra foto.',
    GEMINI_ERROR:
      'Impossibile completare l’analisi IA in questo momento. Riprova tra qualche secondo.',
  },
};

export function localizeProviderError(
  code: 'HIGH_DEMAND' | 'RATE_LIMIT' | 'INVALID_API_KEY' | 'EMPTY_RESPONSE' | 'GEMINI_ERROR',
  language: Language
): string {
  const dict = PROVIDER_ERROR_MESSAGES[language] ?? PROVIDER_ERROR_MESSAGES.es;
  return dict[code];
}

export class ProviderError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = 'PROVIDER_ERROR') {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    this.code = code;
  }
}

interface IdentifyParams {
  apiKey: string;
  model: string;
  imageBase64: string;
  mimeType: string;
  secondaryImageBase64?: string;
  secondaryMimeType?: string;
  language: Language;
  useSearchGrounding: boolean;
  userHint?: string;
  exifHints?: ExifHints;
  nearbyCommissions?: NearbyCommission[];
  lensMatches?: LensMatch[];
  detectiveWebMatches?: LensMatch[];
  catalogKeywordHits?: CatalogKeywordHit[];
  referenceMatches?: ReferenceImageRecord[];
  semanticMatches?: ReferenceImageRecord[];
  partialArchiveMatches?: ArchivedFalla[];
  rejectedCandidates?: RejectedCandidate[];
  diagnosticsBase: Omit<AnalysisDiagnostics, 'geminiSearchUsed'>;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    groundingMetadata?: {
      groundingChunks?: Array<{
        web?: {
          uri?: string;
          title?: string;
        };
      }>;
    };
  }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

function extractGeminiSources(data: GeminiResponse): GroundingSource[] {
  const chunks = data.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const sources: GroundingSource[] = [];

  for (const chunk of chunks) {
    const uri = chunk.web?.uri?.trim();
    if (!uri || (!uri.startsWith('http://') && !uri.startsWith('https://'))) continue;
    let title = chunk.web?.title?.trim();
    if (!title) {
      try {
        title = new URL(uri).hostname.replace(/^www\./, '');
      } catch {
        title = uri;
      }
    }
    sources.push({ title, url: uri });
  }

  return sources;
}

function resolveMatchSource(params: IdentifyParams): MatchSource {
  if (
    (params.lensMatches && params.lensMatches.length > 0) ||
    (params.detectiveWebMatches && params.detectiveWebMatches.length > 0)
  ) {
    return 'ai_with_lens';
  }
  if (params.nearbyCommissions && params.nearbyCommissions.length > 0) return 'ai_with_opendata';
  return 'ai_vision';
}

async function callGeminiOnce(
  params: IdentifyParams,
  modelName: string,
  withGrounding: boolean
): Promise<{ rawText: string; sources: GroundingSource[]; grounded: boolean; modelUsed: string }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelName
  )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  const systemPrompt = buildSystemPrompt(params.language);
  const userPrompt = buildUserPrompt({
    language: params.language,
    userHint: params.userHint,
    exifHints: params.exifHints,
    nearbyCommissions: params.nearbyCommissions,
    lensMatches: params.lensMatches,
    detectiveWebMatches: params.detectiveWebMatches,
    catalogKeywordHits: params.catalogKeywordHits,
    referenceMatches: params.referenceMatches,
    semanticMatches: params.semanticMatches,
    partialArchiveMatches: params.partialArchiveMatches,
    rejectedCandidates: params.rejectedCandidates,
  });

  const isGemini3Family = /^gemini-3/i.test(modelName);
  const generationConfig: Record<string, unknown> = {};
  if (!isGemini3Family) {
    generationConfig.temperature = 0.15;
  }
  if (!withGrounding) {
    generationConfig.responseMimeType = 'application/json';
  }

  const body: Record<string, unknown> = {
    system_instruction: {
      parts: [{ text: systemPrompt }],
    },
    contents: [
      {
        role: 'user',
        parts: [
          {
            inline_data: {
              mime_type: params.mimeType,
              data: params.imageBase64,
            },
          },
          ...(params.secondaryImageBase64
            ? [
                {
                  inline_data: {
                    mime_type: params.secondaryMimeType || 'image/jpeg',
                    data: params.secondaryImageBase64,
                  },
                },
                {
                  text: 'IMPORTANT: Two photographs are attached showing the EXACT SAME falla monument (e.g., different angle, detail, or plaque close-up). Combine visual clues and readable OCR text from BOTH images.',
                },
              ]
            : []),
          { text: userPrompt },
        ],
      },
    ],
    ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
  };

  if (withGrounding) {
    body.tools = [{ google_search: {} }];
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = (await response.json().catch(() => ({}))) as GeminiResponse;

  if (!response.ok) {
    const msg = data.error?.message ?? `Gemini error (HTTP ${response.status})`;
    if (
      response.status === 401 ||
      (response.status === 403 && msg.toLowerCase().includes('api key')) ||
      msg.toLowerCase().includes('api key not valid')
    ) {
      throw new ProviderError(
        localizeProviderError('INVALID_API_KEY', params.language),
        401,
        'INVALID_API_KEY'
      );
    }
    if (response.status === 429) {
      throw new ProviderError(
        localizeProviderError('RATE_LIMIT', params.language),
        429,
        'RATE_LIMIT'
      );
    }
    const isHighDemand =
      response.status === 503 ||
      response.status === 500 ||
      data.error?.status === 'UNAVAILABLE' ||
      /high demand|overloaded|temporarily unavailable|try again later|spikes in demand/i.test(msg);
    if (isHighDemand) {
      throw new ProviderError(
        localizeProviderError('HIGH_DEMAND', params.language),
        503,
        'HIGH_DEMAND'
      );
    }
    const isModelUnavailable =
      response.status === 404 ||
      /no longer available|not found|not supported|deprecated/i.test(msg);
    throw new ProviderError(
      isModelUnavailable ? msg : localizeProviderError('GEMINI_ERROR', params.language),
      response.status,
      isModelUnavailable ? 'MODEL_UNAVAILABLE' : 'GEMINI_ERROR'
    );
  }

  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const rawText = parts
    .map((p) => p.text ?? '')
    .join('\n')
    .trim();

  if (!rawText) {
    throw new ProviderError(
      localizeProviderError('EMPTY_RESPONSE', params.language),
      502,
      'EMPTY_RESPONSE'
    );
  }

  const sources = extractGeminiSources(data);
  return {
    rawText,
    sources,
    grounded: withGrounding,
    modelUsed: modelName,
  };
}

function extractSuggestedGeminiModel(errorMessage: string): string | null {
  const match = errorMessage.match(/models\/(gemini-[a-z0-9.-]+)/i);
  if (match?.[1] && !/2\.5-flash/i.test(match[1])) {
    return match[1];
  }
  return null;
}

export async function identifyWithGemini(params: IdentifyParams): Promise<FallaIdentification> {
  const requestedModel = /2\.5-flash|2\.0-flash/i.test(params.model)
    ? 'gemini-3.5-flash-lite'
    : params.model;
  const fallbackChain = Array.from(
    new Set([
      requestedModel,
      'gemini-3.5-flash-lite',
      'gemini-3.5-flash',
      'gemini-3-flash',
    ])
  );

  let lastUserFacingErr: ProviderError | null = null;
  let lastErr: unknown = null;

  for (let i = 0; i < fallbackChain.length; i++) {
    const candidateModel = fallbackChain[i];
    try {
      let result: {
        rawText: string;
        sources: GroundingSource[];
        grounded: boolean;
        modelUsed: string;
      };

      try {
        result = await callGeminiOnce(params, candidateModel, params.useSearchGrounding);
      } catch (err) {
        if (
          params.useSearchGrounding &&
          err instanceof ProviderError &&
          (err.code === 'RATE_LIMIT' ||
            (err.code === 'GEMINI_ERROR' && (err.status === 400 || err.status === 403)))
        ) {
          result = await callGeminiOnce(params, candidateModel, false);
        } else {
          throw err;
        }
      }

      const mergedLensMatches = [
        ...(params.lensMatches ?? []),
        ...(params.detectiveWebMatches ?? []),
      ];
      const uniqueMergedLens: LensMatch[] = [];
      const seenLensUrls = new Set<string>();
      for (const item of mergedLensMatches) {
        if (!item.link || seenLensUrls.has(item.link)) continue;
        seenLensUrls.add(item.link);
        uniqueMergedLens.push(item);
      }

      // Do NOT blindly dump all searched catalogKeywordHits into result.sources —
      // only real grounding sources go here, and prompt.ts strictly filters them to the identified falla.
      return parseIdentificationResponse({
        rawText: result.rawText,
        language: params.language,
        providerUsed: 'gemini',
        modelUsed: result.modelUsed,
        searchGrounded: result.grounded,
        sources: result.sources,
        matchSource: resolveMatchSource(params),
        lensMatches: uniqueMergedLens,
        referenceMatches: params.referenceMatches,
        nearbyCommissions: params.nearbyCommissions,
        diagnostics: {
          ...params.diagnosticsBase,
          geminiSearchUsed: result.grounded,
        },
      });
    } catch (err) {
      lastErr = err;
      if (err instanceof ProviderError && err.code === 'MODEL_UNAVAILABLE') {
        const suggested = extractSuggestedGeminiModel(err.message);
        if (suggested && !fallbackChain.includes(suggested)) {
          fallbackChain.splice(i + 1, 0, suggested);
        }
        continue;
      }
      if (
        err instanceof ProviderError &&
        (err.code === 'RATE_LIMIT' || err.code === 'HIGH_DEMAND')
      ) {
        lastUserFacingErr = err;
        continue;
      }
      throw err;
    }
  }

  if (lastUserFacingErr) {
    throw lastUserFacingErr;
  }
  if (lastErr instanceof ProviderError && lastErr.code !== 'MODEL_UNAVAILABLE') {
    throw lastErr;
  }
  throw new ProviderError(
    localizeProviderError('GEMINI_ERROR', params.language),
    502,
    'GEMINI_ERROR'
  );
}

/**
 * Selects a high-confidence semantic vector match eligible for the Turso-first fast path
 * (skips SerpApi Google Lens when Gemini visually confirms `same_monument`, saving the 250/mo quota).
 */
export function selectTursoFastPathCandidate(
  matches: ReferenceImageRecord[],
  minSimilarity = 78
): ReferenceImageRecord | null {
  if (matches.length === 0) return null;
  const top = matches[0];
  if ((top.similarity ?? 0) < minSimilarity) return null;
  if (top.source === 'valencia_boceto') return null;
  if (/\[esb[oòó]s\]|\bbocet/i.test(`${top.title} ${top.thumbUrl}`)) return null;
  if (!top.commission || !top.year || !top.artist || !top.thumbUrl) return null;
  return top;
}

/**
 * Generates a 512-dimensional L2-normalized multimodal image embedding using Gemini Embedding 2
 * (100% free tier on Google AI Studio). Used for angle-invariant semantic vector search in Turso.
 * Includes a 5-minute 429 circuit breaker so exhausted free-tier quotas don't add wasted latency.
 */
let embeddingCooldownUntilMs = 0;

export async function embedImageWithGemini(
  imageBase64: string,
  mimeType: string,
  apiKey: string
): Promise<number[] | null> {
  if (!apiKey || !imageBase64) return null;
  if (Date.now() < embeddingCooldownUntilMs) return null;

  let cleanB64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
  let finalMime = mimeType || 'image/jpeg';

  // Resize to a crisp 384px JPEG so embedding latency & bandwidth stay tiny
  try {
    const shrunk = await sharp(Buffer.from(cleanB64, 'base64'))
      .rotate()
      .resize(384, 384, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    cleanB64 = shrunk.toString('base64');
    finalMime = 'image/jpeg';
  } catch {
    // Keep original bytes if sharp cannot decode
  }

  const models = ['gemini-embedding-2', 'gemini-embedding-2-preview'];
  for (const modelName of models) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:embedContent?key=${encodeURIComponent(
        apiKey
      )}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: `models/${modelName}`,
          content: {
            parts: [{ inlineData: { mimeType: finalMime, data: cleanB64 } }],
          },
          outputDimensionality: 512,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.status === 404) continue;
      if (res.status === 429) {
        embeddingCooldownUntilMs = Date.now() + 5 * 60_000;
        return null;
      }
      if (!res.ok) return null;

      const data = (await res.json()) as { embedding?: { values?: number[] } };
      const values = data.embedding?.values;
      if (!Array.isArray(values) || values.length !== 512) return null;

      // L2 normalize for exact cosine similarity
      let normSq = 0;
      for (const v of values) normSq += v * v;
      const norm = Math.sqrt(normSq);
      if (!Number.isFinite(norm) || norm === 0) return null;
      return values.map((v) => v / norm);
    } catch {
      continue;
    }
  }
  return null;
}

const TARGET_LANGUAGE_NAMES: Record<Language, string> = {
  es: 'Spanish (Español)',
  va: 'Valencian (Valencià)',
  en: 'English',
  fr: 'French (Français)',
  de: 'German (Deutsch)',
  it: 'Italian (Italiano)',
};

/**
 * Translates the dynamic descriptive fields of an existing FallaIdentification JSON
 * into a new UI language when the user switches languages on screen.
 * Keeps proper names (artists, commissions, mottos, years) intact.
 */
export async function translateResultFieldsWithGemini(params: {
  apiKey: string;
  targetLanguage: Language;
  payload: Record<string, unknown>;
}): Promise<Record<string, unknown> | null> {
  const targetName = TARGET_LANGUAGE_NAMES[params.targetLanguage] ?? 'Spanish';
  const prompt = `Translate ALL string values in the following JSON object into natural, accurate ${targetName}.
Rules:
- Preserve the EXACT JSON structure, keys, arrays, nulls, and types.
- Keep official proper nouns of València Fallas commissions, artists, street names, and original mottos intact when they appear inside sentences.
- Output ONLY valid JSON (no markdown fences, no commentary).

INPUT JSON:
${JSON.stringify(params.payload)}`;

  const models = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3-flash'];
  for (const modelName of models) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelName
      )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        if (res.status === 401) return null;
        continue;
      }
      const data = (await res.json().catch(() => ({}))) as GeminiResponse;
      const text = (data.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('\n')
        .trim();
      if (!text) continue;
      const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
      const parsed = JSON.parse(cleaned) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    } catch {
      continue;
    }
  }
  return null;
}

interface PairCompareResult {
  image2IsMonument: boolean;
  image2IsSketch: boolean;
  sharedExactFeatures: string[];
  verdict: 'same_monument' | 'possible_match' | 'different_monument';
  score: number;
  reason: string;
}

function normalizeRejectedKey(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function isCandidateRejected(
  candidate: { year?: number | null; commission?: string | null; motto?: string | null; referenceImageUrl?: string | null },
  rejected: RejectedCandidate[] | undefined
): boolean {
  if (!rejected || rejected.length === 0) return false;
  const cComm = normalizeRejectedKey(candidate.commission);
  const cMotto = normalizeRejectedKey(candidate.motto);
  for (const r of rejected) {
    if (
      candidate.referenceImageUrl &&
      r.referenceImageUrl &&
      candidate.referenceImageUrl === r.referenceImageUrl
    ) {
      return true;
    }
    const rComm = normalizeRejectedKey(r.commission);
    const rMotto = normalizeRejectedKey(r.motto);
    if (rComm && cComm && (cComm.includes(rComm) || rComm.includes(cComm))) {
      if (!r.year || !candidate.year || r.year === candidate.year) {
        return true;
      }
    }
    if (rMotto && cMotto && rMotto.length >= 4 && (cMotto.includes(rMotto) || rMotto.includes(cMotto))) {
      if (!r.year || !candidate.year || r.year === candidate.year) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Strictly BLIND 2-image visual comparison (NO candidate metadata label leaked -> zero confirmation bias!).
 * Rejects immediately if Image 2 is NOT a falla monument (e.g. Falleras posing, portraits, crowds)
 * OR if there are no concrete identical sculpted figures/elements shared by BOTH photos.
 */
export async function compareTwoFallaPhotosWithGemini(params: {
  apiKey: string;
  model: string;
  userImageBase64: string;
  userMimeType: string;
  candidateImageBase64: string;
  language: Language;
}): Promise<PairCompareResult | null> {
  const langMap: Record<Language, string> = {
    es: 'Spanish',
    va: 'Valencian',
    en: 'English',
    fr: 'French',
    de: 'German',
    it: 'Italian',
  };

  const prompt = `You are an ultra-strict, skeptical forensic visual verifier for Fallas de València monuments.
Compare Image 1 and Image 2 purely visually (you have NO metadata — trust ONLY what your eyes literally see).

STEP 1 — Check Image 2:
Does Image 2 actually show a Falla monument sculpture / ninot / falla sketch?
- If Image 2 shows REAL PEOPLE posing (such as Falleras / Falleras Mayores in traditional dress posing for a portrait, politicians, crowds without a clearly visible monument, logos, posters, or non-monument scenes), set "image2IsMonument": false, "image2IsSketch": false, "verdict": "different_monument", "score": 0.
- Set "image2IsSketch": true ONLY if Image 2 is a drawing, watercolor/digital design sketch (boceto/esbós), or scale model (maqueta) rather than a real outdoor photograph of the built monument.

STEP 2 — Describe BOTH images independently:
- "image1Summary": What specific sculpted figures, faces, poses, objects, and architectural structure are in Image 1?
- "image2Summary": What specific sculpted figures, faces, poses, objects, and architectural structure are in Image 2?

STEP 3 — Compare strictly:
Are Image 1 and Image 2 literally the EXACT SAME physical monument sculpture?
- Being from the same historical era (e.g. both black-and-white/sepia 1940s photos) is NOT a match!
- Being in the same square (e.g. Plaza del Ayuntamiento) is NOT a match (different fallas are built there every year)!
- Having a vaguely similar theme (e.g. both have figures or rustic rocks) is NOT a match!
- ONLY set "verdict": "same_monument" (score 80-100) if you can list at least 2 SPECIFIC identical sculpted figures/faces/props/structures visibly recognizable in BOTH Image 1 and Image 2.
- ONLY set "verdict": "possible_match" (score 60-79) if at least 1 specific sculpted element/scene clearly matches across different angles or photo-vs-sketch.
- Otherwise set "verdict": "different_monument" (score 0-40) and "sharedExactFeatures": [].

Write "reason" in ${langMap[params.language] ?? 'Spanish'} (1 concise sentence).
Return ONLY valid JSON:
{
  "image2IsMonument": true,
  "image2IsSketch": false,
  "image1Summary": "...",
  "image2Summary": "...",
  "sharedExactFeatures": ["..."],
  "verdict": "same_monument"|"possible_match"|"different_monument",
  "score": 0,
  "reason": "..."
}`;

  // Prefer stronger vision model for 2-image forensic verification, falling back cleanly if rate-limited
  const modelsToTry = Array.from(
    new Set(['gemini-3.5-flash', 'gemini-3-flash', params.model, 'gemini-3.5-flash-lite'])
  );

  for (const modelName of modelsToTry) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelName
      )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inline_data: {
                    mime_type: params.userMimeType,
                    data: params.userImageBase64,
                  },
                },
                {
                  inline_data: {
                    mime_type: 'image/jpeg',
                    data: params.candidateImageBase64,
                  },
                },
                { text: prompt },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (res.status === 401) return null;
      if (!res.ok) {
        continue;
      }

      const data = (await res.json()) as GeminiResponse;
      const raw = (data.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('\n')
        .trim();
      const start = raw.indexOf('{');
      const end = raw.lastIndexOf('}');
      if (start === -1 || end <= start) return null;

      const parsed = JSON.parse(raw.slice(start, end + 1)) as Partial<PairCompareResult>;
      const image2IsMonument = parsed.image2IsMonument === true;
      const image2IsSketch = parsed.image2IsSketch === true;
      const sharedExactFeatures = Array.isArray(parsed.sharedExactFeatures)
        ? parsed.sharedExactFeatures.filter((s): s is string => typeof s === 'string' && s.trim().length > 3)
        : [];
      const rawScore =
        typeof parsed.score === 'number' && Number.isFinite(parsed.score)
          ? Math.max(0, Math.min(100, Math.round(parsed.score)))
          : 0;

      // Hard anti-false-positive gate: non-monument (e.g. Falleras posing!) or zero concrete shared features -> REJECT!
      if (!image2IsMonument || sharedExactFeatures.length === 0) {
        return {
          image2IsMonument,
          image2IsSketch,
          sharedExactFeatures: [],
          verdict: 'different_monument',
          score: 0,
          reason: typeof parsed.reason === 'string' ? parsed.reason.trim() : '',
        };
      }

      let verdict: PairCompareResult['verdict'] = 'different_monument';
      if (parsed.verdict === 'same_monument' && rawScore >= 78 && sharedExactFeatures.length >= 2) {
        verdict = 'same_monument';
      } else if (
        (parsed.verdict === 'same_monument' || parsed.verdict === 'possible_match') &&
        rawScore >= 60
      ) {
        verdict = 'possible_match';
      }

      return {
        image2IsMonument,
        image2IsSketch,
        sharedExactFeatures,
        verdict,
        score: rawScore,
        reason: typeof parsed.reason === 'string' ? parsed.reason.trim() : '',
      };
    } catch {
      continue;
    }
  }

  return null;
}

const NO_VISUAL_MATCH_NOTICE: Record<Language, string> = {
  es: 'Las fotos encontradas en el catálogo e internet no coinciden visualmente con tu monumento. Añade una pista (barrio, año aproximado o modalidad) para seguir buscando sin inventar datos.',
  va: 'Les fotos trobades al catàleg i internet no coincidixen visualment amb el teu monument. Afig una pista (barri, any aproximat o modalitat) per a continuar buscant sense inventar dades.',
  en: 'The reference photos found in the catalog and online do not visually match your monument. Add a hint (district, approximate year, or category) to keep searching without guessing.',
  fr: 'Les photos trouvées dans le catalogue et en ligne ne correspondent pas visuellement à votre monument. Ajoutez un indice (quartier, année approximative ou catégorie) pour affiner la recherche.',
  de: 'Die gefundenen Vergleichsfotos stimmen visuell nicht mit deinem Monument überein. Füge einen Hinweis (Viertel, ungefähres Jahr oder Kategorie) hinzu, um weiterzusuchen.',
  it: 'Le foto trovate nel catalogo e online non corrispondono visivamente al tuo monumento. Aggiungi un indizio (quartiere, anno approssimativo o categoria) per continuare la ricerca.',
};

function metadataRichness(c: {
  year?: number | null;
  artist?: string | null;
  commission?: string | null;
  motto?: string | null;
}): number {
  let score = 0;
  if (c.year) score += 3;
  if (c.artist) score += 3;
  if (c.commission && !/\s[-|]\s*$/.test(c.commission) && !/\.\.\.$/.test(c.commission)) score += 2;
  if (c.motto) score += 1;
  return score;
}

const LENS_GENERIC_TOKENS = new Set([
  'falla',
  'fallas',
  'falles',
  'valencia',
  'plaza',
  'placa',
  'calle',
  'carrer',
  'avenida',
  'avinguda',
  'municipal',
  'ayuntamiento',
  'ajuntament',
  'especial',
  'seccion',
  'seccio',
  'grande',
  'infantil',
  'artista',
  'comision',
  'comissio',
  'bdfallas',
  'cendra',
  'digital',
]);

const ARTIST_OR_MULTI_FALLA_PAGE_RE =
  /\/artista\/|\/artistas\/|\/tag\/|\/categoria\/|\/category\/|nos-ha-dejado|fallece|obituario|trayectoria|exposici[oó]n/i;

function extractSpecificTokens(text: string | null | undefined): string[] {
  if (!text) return [];
  return Array.from(
    new Set(
      normalizeRejectedKey(text)
        .split(' ')
        .filter((w) => w.length >= 4 && !LENS_GENERIC_TOKENS.has(w))
    )
  );
}

/**
 * Checks whether a Google Lens match genuinely refers to the SAME specific falla (commission/motto + year)
 * as `result`. Never returns true on artist-name overlap alone, nor when title/URL explicitly states a
 * different year or points to an artist biography / multi-falla retrospective page.
 */
export function lensMatchesPrimaryTopic(lm: LensMatch, result: FallaIdentification): boolean {
  if (ARTIST_OR_MULTI_FALLA_PAGE_RE.test(`${lm.title} ${lm.link}`)) {
    return false;
  }

  const titleAndUrl = `${lm.title} ${lm.link}`;
  const titleUrlNorm = normalizeRejectedKey(titleAndUrl);
  const hay = normalizeRejectedKey(`${titleAndUrl} ${lm.pageSnippet ?? ''}`);
  if (!hay) return false;

  // Hard year-conflict guard: if the Lens title or URL explicitly mentions year(s) and none matches result.year, it's a different falla!
  const titleUrlYears = Array.from(
    titleAndUrl.matchAll(/\b(18[8-9]\d|19\d{2}|20[0-3]\d)\b/g),
    (m) => Number(m[1])
  );
  if (result.year && titleUrlYears.length > 0 && !titleUrlYears.includes(result.year)) {
    return false;
  }

  const commTokens = extractSpecificTokens(result.commission);
  const isMunicipal = Boolean(
    result.commission && /ayuntamiento|ajuntament|municipal/i.test(result.commission)
  );
  const commHits = commTokens.filter((t) => hay.includes(t)).length;
  const commMatches =
    (isMunicipal && /ayuntamiento|ajuntament|municipal/.test(hay)) ||
    (commTokens.length === 1 && commHits === 1) ||
    (commTokens.length >= 2 && commHits >= Math.ceil(commTokens.length * 0.5));

  const mottoTokens = extractSpecificTokens(result.motto);
  const mottoNorm = normalizeRejectedKey(result.motto);
  const mottoMatches =
    (mottoNorm.length >= 5 && hay.includes(mottoNorm)) ||
    (mottoTokens.length >= 2 && mottoTokens.filter((t) => hay.includes(t)).length >= 2);

  // If the URL is a single-monument dossier (e.g. bdfallas.com/falla/<slug>/...) whose slug doesn't match `result.commission`, reject!
  const bdfSlugMatch = lm.link.match(/bdfallas\.com\/falla\/([^/]+)\/\d+/i);
  if (bdfSlugMatch?.[1] && result.commission) {
    const slugNorm = normalizeRejectedKey(bdfSlugMatch[1]);
    const slugHasComm =
      (isMunicipal && /ayuntamiento|ajuntament|municipal/.test(slugNorm)) ||
      (commTokens.length > 0 && commTokens.some((t) => slugNorm.includes(t)));
    if (!slugHasComm) return false;
  }

  const yearMatches = Boolean(result.year && (titleUrlNorm.includes(String(result.year)) || hay.includes(String(result.year))));

  // Require commission or motto alignment — NEVER match on artist name alone!
  if (commMatches && (!result.year || yearMatches || titleUrlYears.length === 0)) {
    return true;
  }
  if (mottoMatches && (!result.year || yearMatches || titleUrlYears.length === 0)) {
    return true;
  }
  return false;
}

function pageUrlContradictsCandidate(
  pageUrl: string | null | undefined,
  candidate: Pick<VisualCandidate, 'commission' | 'year'>
): boolean {
  if (!pageUrl) return false;
  const bdfSlugMatch = pageUrl.match(/bdfallas\.com\/falla\/([^/]+)\/\d+/i);
  if (bdfSlugMatch?.[1] && candidate.commission) {
    const slugTokens = extractSpecificTokens(bdfSlugMatch[1]);
    const commTokens = extractSpecificTokens(candidate.commission);
    if (slugTokens.length > 0 && commTokens.length > 0) {
      const overlap = slugTokens.some((t) => commTokens.includes(t));
      if (!overlap) return true;
    }
  }
  return false;
}

function resolveValidatedCenso(
  commission: string | null | undefined,
  fallbackCenso?: string | null
): string | null {
  const hasOfficialCatalog = getDatabaseStats().officialCount > 0;
  if (!hasOfficialCatalog) return fallbackCenso ?? null;
  if (!commission) return null;
  const hit = lookupOfficialCensoByCommission(commission);
  return hit ? String(hit.censoId) : null;
}

/**
 * Merges the visually-verified winning candidate `best` into `result` WITHOUT leaking
 * stale fields (like old `commissionNumber`, `year`, `motto`, `section`, `award`) from an
 * incorrect Pass 1/2 hypothesis when `best` represents a different falla.
 */
export function mergeVerifiedCandidateIntoResult(
  result: FallaIdentification,
  best: VisualCandidate
): FallaIdentification {
  const bestCommTokens = extractSpecificTokens(best.commission);
  const resCommTokens = extractSpecificTokens(result.commission);
  const sameCommission =
    !best.commission ||
    !result.commission ||
    normalizeRejectedKey(best.commission) === normalizeRejectedKey(result.commission) ||
    (bestCommTokens.length > 0 &&
      resCommTokens.length > 0 &&
      bestCommTokens.some((t) => resCommTokens.includes(t)));
  const sameYear = !best.year || !result.year || best.year === result.year;
  const isSameFalla = sameCommission && sameYear;

  result.year = best.year ?? (isSameFalla ? result.year : null);
  result.yearRange = best.yearRange ?? (isSameFalla ? result.yearRange : null);
  result.artist = best.artist ?? (isSameFalla ? result.artist : null);
  result.commission = best.commission ?? (isSameFalla ? result.commission : null);
  result.motto = best.motto ?? (isSameFalla ? result.motto : null);
  result.section = best.section ?? (isSameFalla ? result.section : null);
  result.award = best.award ?? (isSameFalla ? result.award : null);
  result.neighborhood = best.neighborhood ?? (isSameFalla ? result.neighborhood : null);
  result.summary = best.summary || result.summary;
  if (!isSameFalla) {
    result.catalogCrossCheck = null;
  }

  // Always resolve & validate official censo against `official_catalog` for the FINAL commission
  const validatedCenso = resolveValidatedCenso(
    result.commission,
    best.commissionNumber ?? (isSameFalla ? result.commissionNumber : null)
  );
  result.commissionNumber = validatedCenso;
  best.commissionNumber = validatedCenso;

  result.fieldCertainty = {
    year: result.year ? best.fieldCertainty.year : 'desconocido',
    artist: result.artist ? best.fieldCertainty.artist : 'desconocido',
    commission: result.commission ? best.fieldCertainty.commission : 'desconocido',
  };

  return result;
}

/**
 * When a visually verified candidate comes from a webpage whose text contains the year, artist,
 * or commission, reads the full article and uses Gemini (with BOTH photos + page text) to extract
 * ONLY the exact metadata that matches THIS specific monument (ignoring other fallas on the page).
 */
async function enrichCandidateMetadataFromPageWithGemini(params: {
  candidate: VisualCandidate;
  extraPageUrls?: string[];
  userImageBase64: string;
  userMimeType: string;
  candidateImageBase64?: string | null;
  apiKey: string;
  model: string;
  language: Language;
}): Promise<VisualCandidate> {
  const { candidate } = params;

  // 0) Instant authoritative catalog lookup by exact page_url / thumb_url (e.g. BDFallas monument ID)
  const catalogMatch = findReferenceImageByUrl(
    candidate.referencePageUrl,
    candidate.referenceImageUrl
  );
  if (catalogMatch && (catalogMatch.year || catalogMatch.commission || catalogMatch.artist)) {
    const mergedCommission = catalogMatch.commission ?? candidate.commission;
    const mergedYear = catalogMatch.year ?? candidate.year;
    const mergedArtist = catalogMatch.artist ?? candidate.artist;
    const mergedMotto = catalogMatch.motto ?? candidate.motto;
    const mergedSection = catalogMatch.section ?? candidate.section;
    const censo = resolveValidatedCenso(mergedCommission, candidate.commissionNumber);
    return {
      ...candidate,
      referencePageUrl: catalogMatch.pageUrl || candidate.referencePageUrl,
      year: mergedYear,
      artist: mergedArtist,
      commission: mergedCommission,
      commissionNumber: censo,
      motto: mergedMotto,
      category: catalogMatch.category !== 'desconocido' ? catalogMatch.category : candidate.category,
      section: mergedSection,
      fieldCertainty: {
        year: mergedYear ? 'confirmado' : candidate.fieldCertainty.year,
        artist: mergedArtist ? 'confirmado' : candidate.fieldCertainty.artist,
        commission: mergedCommission ? 'confirmado' : candidate.fieldCertainty.commission,
      },
    };
  }

  const hasContradiction = pageUrlContradictsCandidate(candidate.referencePageUrl, candidate);
  const needsEnrichment =
    hasContradiction ||
    !candidate.year ||
    !candidate.artist ||
    !candidate.commission ||
    /\s[-|]\s*$|\.\.\.$|\|/.test(candidate.commission);

  const urlsToRead = Array.from(
    new Set(
      [candidate.referencePageUrl, ...(params.extraPageUrls ?? [])].filter(
        (u): u is string => Boolean(u && u.startsWith('http'))
      )
    )
  ).slice(0, 2);

  if (!needsEnrichment || urlsToRead.length === 0) return candidate;

  const texts = (await Promise.all(urlsToRead.map((u) => fetchFullArticleText(u)))).filter(
    (t): t is string => Boolean(t && t.length >= 40)
  );
  if (texts.length === 0) return candidate;
  const pageText = texts.join('\n\n--- SECOND SOURCE PAGE ---\n\n').slice(0, 7500);

  const langMap: Record<Language, string> = {
    es: 'Spanish',
    va: 'Valencian',
    en: 'English',
    fr: 'French',
    de: 'German',
    it: 'Italian',
  };

  const prompt = `You are a documentary specialist in Fallas de València.
The user uploaded Image 1${params.candidateImageBase64 ? ', which visually matches Image 2' : ''}.
Below is the text of the webpage where this monument photo appeared (${candidate.referencePageUrl}).

TASK:
Carefully read the webpage text and extract the EXACT metadata that belongs specifically to the falla monument shown in the photo(s).
CRITICAL ANTI-MIXUP RULE:
- Some webpages mention MULTIPLE fallas or multiple years/artists in one article.
- ONLY extract a year, artist, commission, or motto if the text clearly refers to the SPECIFIC monument depicted in the photo(s). If unsure which entry on the page matches the photo, leave that field null.
- If the falla was designed by a guest artist/illustrator and built by a falla artist (e.g. "Octavio Vicent (diseño de Salvador Dalí)"), ALWAYS include both names in "artist".
- Write "summary" (2-3 clear sentences) in ${langMap[params.language] ?? 'Spanish'}.

WEBPAGE TEXT:
${pageText}

Return ONLY valid JSON:
{
  "year": 1954,
  "artist": "Full artist name (and designer if applicable) or null",
  "commission": "Official fallera commission name or null",
  "motto": "Motto or null",
  "category": "grande" | "infantil" | "desconocido",
  "section": "Section or null",
  "award": "Award or null",
  "neighborhood": "Neighborhood or null",
  "summary": "2-3 clear sentences describing this monument"
}`;

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      params.model
    )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

    const parts: Array<Record<string, unknown>> = [
      {
        inline_data: {
          mime_type: params.userMimeType,
          data: params.userImageBase64,
        },
      },
    ];
    if (params.candidateImageBase64) {
      parts.push({
        inline_data: {
          mime_type: 'image/jpeg',
          data: params.candidateImageBase64,
        },
      });
    }
    parts.push({ text: prompt });

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
      signal: AbortSignal.timeout(16000),
    });
    if (!res.ok) return candidate;

    const data = (await res.json()) as GeminiResponse;
    const raw = (data.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('\n')
      .trim();
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start === -1 || end <= start) return candidate;

    const parsed = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
    const cleanStr = (v: unknown): string | null => {
      if (typeof v !== 'string') return null;
      const t = v.trim();
      if (!t || /^(null|unknown|desconocido|sin confirmar)$/i.test(t)) return null;
      return t;
    };
    const parsedYear =
      typeof parsed.year === 'number' && parsed.year >= 1850 && parsed.year <= 2100
        ? Math.round(parsed.year)
        : typeof parsed.year === 'string' && /^\d{4}$/.test(parsed.year.trim())
          ? Number(parsed.year.trim())
          : null;

    const year = parsedYear ?? (hasContradiction ? null : candidate.year);
    const artist = cleanStr(parsed.artist) ?? candidate.artist;
    const commission = cleanStr(parsed.commission) ?? (hasContradiction ? null : candidate.commission);
    const motto = cleanStr(parsed.motto) ?? (hasContradiction ? null : candidate.motto);
    const section = cleanStr(parsed.section) ?? (hasContradiction ? null : candidate.section);
    const award = cleanStr(parsed.award) ?? (hasContradiction ? null : candidate.award);
    const neighborhood =
      cleanStr(parsed.neighborhood) ?? (hasContradiction ? null : candidate.neighborhood);
    const summary = cleanStr(parsed.summary) ?? candidate.summary;
    const commissionNumber = resolveValidatedCenso(
      commission,
      hasContradiction ? null : candidate.commissionNumber
    );

    const enriched: VisualCandidate = {
      ...candidate,
      year,
      artist,
      commission,
      commissionNumber,
      motto,
      section,
      award,
      neighborhood,
      summary,
      fieldCertainty: {
        year: year ? 'confirmado' : 'desconocido',
        artist: artist ? 'confirmado' : 'desconocido',
        commission: commission ? 'confirmado' : 'desconocido',
      },
    };

    // Cross-check extracted metadata against local Wikipedia Historical & Open Data València
    if (enriched.commission && enriched.year) {
      const check = crossCheckAllCatalogs({
        commission: enriched.commission,
        year: enriched.year,
        artist: enriched.artist,
        category: enriched.category,
      });
      if (check.matchedArtist && !enriched.artist) {
        enriched.artist = check.matchedArtist;
        enriched.fieldCertainty.artist = 'confirmado';
      }
      if (check.matchedMotto && !enriched.motto) {
        enriched.motto = check.matchedMotto;
      }
    }

    return enriched;
  } catch {
    return candidate;
  }
}

/**
 * Batch-filters candidate gallery photos visually using a single multi-image Gemini call:
 * keeps ONLY photos that genuinely depict the EXACT SAME confirmed falla monument
 * (rejecting sidebar/related-post thumbnails, different fallas, logos, and unrelated images).
 */
export async function filterGalleryPhotosVisuallyWithGemini(params: {
  referenceImageBase64: string;
  referenceMimeType?: string;
  candidates: GalleryPhoto[];
  preApprovedUrls?: string[];
  commission?: string | null;
  year?: number | null;
  motto?: string | null;
  apiKey: string;
  model?: string;
}): Promise<GalleryPhoto[]> {
  if (params.candidates.length === 0) return [];

  const preApproved = new Set(params.preApprovedUrls ?? []);
  const alreadyApproved: GalleryPhoto[] = [];
  const toCheck: GalleryPhoto[] = [];

  for (const photo of params.candidates) {
    if (preApproved.has(photo.imageUrl) || (photo.fullImageUrl && preApproved.has(photo.fullImageUrl))) {
      alreadyApproved.push(photo);
    } else {
      toCheck.push(photo);
    }
  }

  if (toCheck.length === 0) return alreadyApproved;

  const limitedToCheck = toCheck.slice(0, 8);
  const downloaded = await Promise.all(
    limitedToCheck.map(async (photo) => {
      const b64 = await fetchReferenceImageAsBase64(photo.imageUrl, 320);
      return { photo, b64 };
    })
  );

  const validItems = downloaded.filter(
    (item): item is { photo: GalleryPhoto; b64: string } => Boolean(item.b64)
  );
  if (validItems.length === 0) return alreadyApproved;

  const fallaDesc = [params.commission, params.year, params.motto].filter(Boolean).join(' · ');
  const prompt = `You are an ULTRA-STRICT visual photo curator for a Fallas de València gallery.
Image 0 is the CONFIRMED photograph of the falla monument${fallaDesc ? ` (${fallaDesc})` : ''}.
Images 1 through ${validItems.length} are candidate images scraped from webpages or image search.

TASK:
For EACH image 1..${validItems.length}, compare the ACTUAL PHYSICAL SCULPTURE (central figure, pose, costume, face, sculpted pedestal/base, ninots) against Image 0.
Separate ONLY 100% CONFIRMED matches into:
- "realPhotoIndices": indices of REAL photographs (color OR vintage black-and-white / sepia film!) that unmistakably depict THIS EXACT SAME physical falla monument (same central sculpture / figures / composition as Image 0).
- "sketchIndices": indices of genuine hand drawings, watercolors, architectural illustrations, 3D concept renders, or tabletop scale models (maquetas) of THIS EXACT SAME falla monument.

CRITICAL ANTI-ERROR RULES:
1. HISTORICAL / B&W PHOTO TRAP: Two DIFFERENT historical fallas from the 1940s–1970s in Plaza del Ayuntamiento share the exact same background buildings and black-and-white/sepia film look! NEVER approve another year's falla just because it is in the same square or has the same vintage B&W look. ONLY approve an image if you can recognize the EXACT SAME sculpted central figure(s) and distinctive shapes from Image 0! When in doubt, REJECT!
2. REAL PHOTO vs SKETCH RULE: A real street/outdoor photograph (even black-and-white, grainy, sepia, or historical!) MUST NEVER be put in "sketchIndices" — put it in "realPhotoIndices" (if it matches) or reject it. ONLY drawings, paintings, illustrations, or miniature maquetas go in "sketchIndices".
3. REJECT any photo of a DIFFERENT falla, website sidebar/related-post thumbnails, Falleras Mayores / people posing without this exact monument, logos, banners, posters, or unrelated scenes.

Return ONLY valid JSON:
{"realPhotoIndices":[1],"sketchIndices":[]}`;

  const parts: Array<Record<string, unknown>> = [
    {
      inline_data: {
        mime_type: params.referenceMimeType || 'image/jpeg',
        data: params.referenceImageBase64,
      },
    },
  ];
  for (const item of validItems) {
    parts.push({
      inline_data: {
        mime_type: 'image/jpeg',
        data: item.b64,
      },
    });
  }
  parts.push({ text: prompt });

  const modelsToTry = Array.from(
    new Set(['gemini-3.5-flash', 'gemini-3-flash', params.model || 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite'])
  );

  for (const modelName of modelsToTry) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelName
    )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(16000),
      });
      if (res.status === 401) {
        return alreadyApproved;
      }
      if (!res.ok) {
        continue;
      }
      const data = (await res.json()) as GeminiResponse;
      const raw = (data.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('\n')
        .trim();
      const start = raw.indexOf('{');
      const end = raw.lastIndexOf('}');
      if (start === -1 || end <= start) return alreadyApproved;
      const parsed = JSON.parse(raw.slice(start, end + 1)) as {
        realPhotoIndices?: unknown;
        sketchIndices?: unknown;
        matchingIndices?: unknown;
      };

      const validIdx = (arr: unknown): number[] =>
        Array.isArray(arr)
          ? arr.filter(
              (n): n is number =>
                typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= validItems.length
            )
          : [];

      const realIdxs = validIdx(parsed.realPhotoIndices ?? parsed.matchingIndices);
      const sketchIdxs = validIdx(parsed.sketchIndices).filter((n) => !realIdxs.includes(n));

      const approvedReal = realIdxs.map((idx) => ({
        ...validItems[idx - 1].photo,
        isSketch: false,
      }));
      const approvedSketches = sketchIdxs.map((idx) => ({
        ...validItems[idx - 1].photo,
        isSketch: true,
      }));

      // Order: real pre-approved photos -> new real photos -> pre-approved sketches -> new sketches
      const preReal = alreadyApproved.filter((p) => !p.isSketch);
      const preSketches = alreadyApproved.filter((p) => Boolean(p.isSketch));
      return [...preReal, ...approvedReal, ...preSketches, ...approvedSketches];
    } catch {
      continue;
    }
  }

  return alreadyApproved;
}

/**
 * Fetches real reference photographs for proposed candidate fallas, visually verifies each one
 * side-by-side against the user's photo with Gemini, drops false positives (`different_monument`),
 * merges/enriches metadata so year/artist/commission are NEVER lost when the webpage has them,
 * and attaches the surviving `visualCandidates` so the UI can ask the user "¿Es esta falla?".
 */
export async function verifyAndAttachVisualCandidates(params: {
  result: FallaIdentification;
  userImageBase64: string;
  userMimeType: string;
  apiKey: string;
  serpApiKey?: string;
  model: string;
  language: Language;
  allLensMatches: LensMatch[];
  referenceMatches?: ReferenceImageRecord[];
  semanticMatches?: ReferenceImageRecord[];
  catalogPhotoCandidates?: CatalogFilteredHit[];
  rejectedCandidates?: RejectedCandidate[];
}): Promise<FallaIdentification> {
  const { result } = params;
  if (!result.isFalla) return result;

  interface DraftCandidate {
    id: string;
    isPrimary: boolean;
    belongsToPrimary: boolean;
    year: number | null;
    yearRange?: string | null;
    artist: string | null;
    commission: string | null;
    commissionNumber?: string | null;
    motto?: string | null;
    category: FallaIdentification['category'];
    section?: string | null;
    award?: string | null;
    neighborhood?: string | null;
    summary: string;
    visualClues: string[];
    fieldCertainty: FallaIdentification['fieldCertainty'];
    presetImageUrl?: string;
    presetPageUrl?: string;
    presetSourceLabel?: string;
  }

  const drafts: DraftCandidate[] = [];
  const seenKeys = new Set<string>();

  const pushDraft = (d: DraftCandidate) => {
    if (!d.commission && !d.artist && !d.motto) return;
    if (isCandidateRejected(d, params.rejectedCandidates)) return;
    const key = d.presetImageUrl
      ? `img|${d.presetImageUrl}`
      : `${d.year ?? ''}|${normalizeRejectedKey(d.commission)}|${normalizeRejectedKey(d.motto)}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    drafts.push(d);
  };

  // 1) Primary proposed falla
  pushDraft({
    id: 'cand-primary',
    isPrimary: true,
    belongsToPrimary: true,
    year: result.year,
    yearRange: result.yearRange,
    artist: result.artist,
    commission: result.commission,
    commissionNumber: result.commissionNumber,
    motto: result.motto,
    category: result.category,
    section: result.section,
    award: result.award,
    neighborhood: result.neighborhood,
    summary: result.summary,
    visualClues: result.visualClues,
    fieldCertainty: result.fieldCertainty,
  });

  // 2) Alternative hypotheses proposed by Gemini
  result.alternatives.forEach((alt, idx) => {
    pushDraft({
      id: `cand-alt-${idx}`,
      isPrimary: false,
      belongsToPrimary: false,
      year: alt.year,
      artist: alt.artist,
      commission: alt.commission,
      motto: alt.motto,
      category: result.category,
      summary: alt.reason || result.summary,
      visualClues: result.visualClues,
      fieldCertainty: {
        year: alt.year ? 'probable' : 'desconocido',
        artist: alt.artist ? 'probable' : 'desconocido',
        commission: alt.commission ? 'probable' : 'desconocido',
      },
    });
  });

  // 3) Top direct visual Google Lens matches with real thumbnails
  for (const lm of params.allLensMatches.slice(0, 4)) {
    if (drafts.length >= 5) break;
    if (!lm.thumbnail) continue;
    if (
      isCandidateRejected(
        { referenceImageUrl: lm.thumbnail, commission: lm.title },
        params.rejectedCandidates
      )
    ) {
      continue;
    }

    // Check if our authoritative local catalog already has this exact photo/monument URL (e.g. BDFallas ID!)
    const dbByUrl = findReferenceImageByUrl(lm.link, lm.thumbnail);
    if (dbByUrl && (dbByUrl.commission || dbByUrl.year || dbByUrl.artist)) {
      const validatedCenso = resolveValidatedCenso(dbByUrl.commission, null);
      pushDraft({
        id: `cand-lens-${drafts.length}`,
        isPrimary: false,
        belongsToPrimary: false,
        year: dbByUrl.year,
        yearRange: null,
        artist: dbByUrl.artist,
        commission: dbByUrl.commission,
        commissionNumber: validatedCenso,
        motto: dbByUrl.motto,
        category: dbByUrl.category !== 'desconocido' ? dbByUrl.category : result.category,
        section: dbByUrl.section,
        award: null,
        neighborhood: null,
        summary: lm.pageSnippet?.slice(0, 260) || dbByUrl.title,
        visualClues: result.visualClues,
        fieldCertainty: {
          year: dbByUrl.year ? 'confirmado' : 'desconocido',
          artist: dbByUrl.artist ? 'confirmado' : 'desconocido',
          commission: dbByUrl.commission ? 'confirmado' : 'desconocido',
        },
        presetImageUrl: lm.thumbnail,
        presetPageUrl: dbByUrl.pageUrl || lm.link,
        presetSourceLabel: lm.source || dbByUrl.source,
      });
      continue;
    }

    const matchesPrimary = lensMatchesPrimaryTopic(lm, result);
    const isArtistOrMultiPage = ARTIST_OR_MULTI_FALLA_PAGE_RE.test(`${lm.title} ${lm.link}`);
    const titleYrMatch = `${lm.title} ${lm.link}`.match(/\b(18[8-9]\d|19\d{2}|20[0-3]\d)\b/);
    const snippetYrMatch = !isArtistOrMultiPage
      ? (lm.pageSnippet ?? '').match(/\b(18[8-9]\d|19\d{2}|20[0-3]\d)\b/)
      : null;
    const yrMatch = titleYrMatch ?? snippetYrMatch;
    const draftCommission = matchesPrimary && result.commission
      ? result.commission
      : isArtistOrMultiPage
        ? null
        : lm.title.slice(0, 90);
    pushDraft({
      id: `cand-lens-${drafts.length}`,
      isPrimary: false,
      belongsToPrimary: matchesPrimary,
      year: matchesPrimary && result.year ? result.year : yrMatch ? Number(yrMatch[1]) : null,
      yearRange: matchesPrimary ? result.yearRange : null,
      artist: matchesPrimary ? result.artist : null,
      commission: draftCommission,
      commissionNumber: resolveValidatedCenso(draftCommission, null),
      motto: matchesPrimary ? result.motto : null,
      category: /infantil/i.test(lm.title) ? 'infantil' : result.category,
      section: matchesPrimary ? result.section : null,
      award: matchesPrimary ? result.award : null,
      neighborhood: matchesPrimary ? result.neighborhood : null,
      summary: matchesPrimary && result.summary ? result.summary : lm.pageSnippet?.slice(0, 260) || lm.title,
      visualClues: result.visualClues,
      fieldCertainty: matchesPrimary
        ? result.fieldCertainty
        : {
            year: yrMatch ? 'probable' : 'desconocido',
            artist: 'desconocido',
            commission: draftCommission ? 'probable' : 'desconocido',
          },
      presetImageUrl: lm.thumbnail,
      presetPageUrl: lm.link,
      presetSourceLabel: lm.source || 'Google Lens',
    });
  }

  // 3b) Top local perceptual matches (dHash + center-crop + flip + monumentBox hits across 68k+ photos!)
  // Ensures high-scoring local catalog hits always compete in visual side-by-side verification.
  let refAdded = 0;
  for (const rm of (params.referenceMatches ?? []).slice(0, 3)) {
    if (refAdded >= 2 || drafts.length >= 10) break;
    if (!rm.thumbUrl) continue;
    if (
      isCandidateRejected(
        {
          year: rm.year,
          commission: rm.commission ?? rm.title,
          motto: rm.motto,
          referenceImageUrl: rm.thumbUrl,
        },
        params.rejectedCandidates
      )
    ) {
      continue;
    }
    const before = drafts.length;
    pushDraft({
      id: `cand-ref-${drafts.length}`,
      isPrimary: false,
      belongsToPrimary: false,
      year: rm.year,
      artist: rm.artist,
      commission: rm.commission ?? rm.title,
      motto: rm.motto,
      category: rm.category,
      section: rm.section,
      summary: result.summary,
      visualClues: result.visualClues,
      fieldCertainty: {
        year: rm.year ? 'probable' : 'desconocido',
        artist: rm.artist ? 'probable' : 'desconocido',
        commission: rm.commission ? 'probable' : 'desconocido',
      },
      presetImageUrl: rm.thumbUrl,
      presetPageUrl: rm.pageUrl,
      presetSourceLabel: `Catálogo local (${rm.source})`,
    });
    if (drafts.length > before) refAdded++;
  }

  // 4) Top cloud semantic vector matches (angle-invariant Turso DiskANN hits!)
  // Reserve dedicated slots so Lens/alternatives cannot starve high-confidence vector hits.
  let semAdded = 0;
  for (const sm of (params.semanticMatches ?? []).slice(0, 4)) {
    if (semAdded >= 3 || drafts.length >= 9) break;
    if (!sm.thumbUrl) continue;
    if (
      isCandidateRejected(
        {
          year: sm.year,
          commission: sm.commission ?? sm.title,
          motto: sm.motto,
          referenceImageUrl: sm.thumbUrl,
        },
        params.rejectedCandidates
      )
    ) {
      continue;
    }
    const before = drafts.length;
    pushDraft({
      id: `cand-sem-${drafts.length}`,
      isPrimary: false,
      belongsToPrimary: false,
      year: sm.year,
      artist: sm.artist,
      commission: sm.commission ?? sm.title,
      motto: sm.motto,
      category: sm.category,
      section: sm.section,
      summary: result.summary,
      visualClues: result.visualClues,
      fieldCertainty: {
        year: sm.year ? 'probable' : 'desconocido',
        artist: sm.artist ? 'probable' : 'desconocido',
        commission: sm.commission ? 'probable' : 'desconocido',
      },
      presetImageUrl: sm.thumbUrl,
      presetPageUrl: sm.pageUrl,
      presetSourceLabel: `Catálogo (${sm.source})`,
    });
    if (drafts.length > before) semAdded++;
  }

  // 5) Top filtered SQLite catalog hits that already have a real photo thumbnail
  let catAdded = 0;
  for (const ch of (params.catalogPhotoCandidates ?? []).slice(0, 4)) {
    if (catAdded >= 2 || drafts.length >= 10) break;
    if (!ch.thumbUrl) continue;
    if (
      isCandidateRejected(
        {
          year: ch.year,
          commission: ch.commission,
          motto: ch.motto,
          referenceImageUrl: ch.thumbUrl,
        },
        params.rejectedCandidates
      )
    ) {
      continue;
    }
    const before = drafts.length;
    pushDraft({
      id: `cand-cat-${drafts.length}`,
      isPrimary: false,
      belongsToPrimary: false,
      year: ch.year,
      artist: ch.artist,
      commission: ch.commission,
      motto: ch.motto,
      category: ch.category,
      section: ch.section,
      summary: result.summary,
      visualClues: result.visualClues,
      fieldCertainty: {
        year: ch.year ? 'probable' : 'desconocido',
        artist: ch.artist ? 'probable' : 'desconocido',
        commission: ch.commission ? 'probable' : 'desconocido',
      },
      presetImageUrl: ch.thumbUrl,
      presetPageUrl: ch.url,
      presetSourceLabel: ch.source,
    });
    if (drafts.length > before) catAdded++;
  }

  const evaluated = await Promise.all(
    drafts.slice(0, 10).map(async (draft) => {
      const refPhoto = draft.presetImageUrl
        ? {
            imageUrl: draft.presetImageUrl,
            pageUrl: draft.presetPageUrl ?? null,
            sourceLabel: draft.presetSourceLabel ?? 'Web',
          }
        : await findReferenceImageForFalla({
            commission: draft.commission,
            year: draft.year,
            motto: draft.motto,
            artist: draft.artist,
            lensMatches: params.allLensMatches,
            serpApiKey: params.serpApiKey,
          });

      if (!refPhoto) {
        return { draft, candidate: null, refBase64: null, explicitlyRejectedByVision: false };
      }

      const refBase64 = await fetchReferenceImageAsBase64(refPhoto.imageUrl);
      // FAIL-CLOSED: never present an unverified photo if we cannot download & visually verify it!
      if (!refBase64) {
        return { draft, candidate: null, refBase64: null, explicitlyRejectedByVision: false };
      }

      const cmp = await compareTwoFallaPhotosWithGemini({
        apiKey: params.apiKey,
        model: params.model,
        userImageBase64: params.userImageBase64,
        userMimeType: params.userMimeType,
        candidateImageBase64: refBase64,
        language: params.language,
      });

      // FAIL-CLOSED: if visual comparison fails, rejects non-monument (e.g. Falleras posing!), or scores < 60 -> DROP IT!
      if (!cmp || !cmp.image2IsMonument || cmp.verdict === 'different_monument' || cmp.score < 60) {
        return {
          draft,
          candidate: null,
          refBase64,
          explicitlyRejectedByVision: Boolean(cmp),
        };
      }

      const verdict: VisualMatchVerdict = cmp.verdict;
      const score = cmp.score;
      const reason: string | null = cmp.reason || null;
      // Trust Gemini's visual judgment for real photo vs sketch! Only force sketch by URL for official Open Data bocetos (_bm/_bi).
      const isOfficialBocetoUrl = /mapas\.valencia\.es\/.*_b[mi]\.(?:jpe?g|png|webp)/i.test(
        refPhoto.imageUrl
      );
      const isSketch = cmp.image2IsSketch || isOfficialBocetoUrl;

      const vc: VisualCandidate = {
        id: draft.id,
        referenceImageUrl: refPhoto.imageUrl,
        referencePageUrl: refPhoto.pageUrl,
        referenceSourceLabel: refPhoto.sourceLabel,
        year: draft.year,
        yearRange: draft.yearRange,
        artist: draft.artist,
        commission: draft.commission,
        commissionNumber: draft.commissionNumber,
        motto: draft.motto,
        category: draft.category,
        section: draft.section,
        award: draft.award,
        neighborhood: draft.neighborhood,
        summary: draft.summary,
        visualClues: draft.visualClues,
        visualMatchVerdict: verdict,
        visualMatchScore: score,
        visualMatchReason: reason,
        isSketch,
        fieldCertainty: draft.fieldCertainty,
        verifiedGallery: [
          {
            imageUrl: refPhoto.imageUrl,
            fullImageUrl: refPhoto.imageUrl,
            pageUrl: refPhoto.pageUrl,
            title: [draft.commission, draft.year].filter(Boolean).join(' · ') || null,
            sourceLabel: refPhoto.sourceLabel,
            isSketch,
          },
        ],
      };
      return { draft, candidate: vc, refBase64, explicitlyRejectedByVision: false };
    })
  );

  // Deduplicate & merge multiple verified photos of the EXACT SAME falla into ONE rich candidate
  // Priority: 1) Real photograph BEFORE sketch/boceto! 2) Higher visual verdict 3) Richer metadata
  const survivingRaw = evaluated
    .filter((e): e is { draft: DraftCandidate; candidate: VisualCandidate; refBase64: string; explicitlyRejectedByVision: boolean } =>
      e.candidate !== null
    )
    .sort((a, b) => {
      // ALWAYS show a REAL PHOTOGRAPH instead of a boceto/sketch when both exist!
      const sketchDiff = Number(Boolean(a.candidate.isSketch)) - Number(Boolean(b.candidate.isSketch));
      if (sketchDiff !== 0) return sketchDiff;

      const rank = (v: VisualMatchVerdict) =>
        v === 'same_monument' ? 2 : v === 'possible_match' ? 1 : 0;
      const rDiff = rank(b.candidate.visualMatchVerdict) - rank(a.candidate.visualMatchVerdict);
      if (rDiff !== 0) return rDiff;
      const richDiff = metadataRichness(b.candidate) - metadataRichness(a.candidate);
      if (richDiff !== 0 && Math.abs(b.candidate.visualMatchScore - a.candidate.visualMatchScore) <= 12) {
        return richDiff;
      }
      return b.candidate.visualMatchScore - a.candidate.visualMatchScore;
    });

  const mergedGroups: Array<{ candidate: VisualCandidate; refBase64: string | null }> = [];
  for (const item of survivingRaw) {
    const existing = mergedGroups.find((g) => {
      const a = g.candidate;
      const b = item.candidate;
      if (item.draft.belongsToPrimary && (a.id === 'cand-primary' || (a.year && a.year === result.year && a.commission === result.commission))) {
        return true;
      }
      const sameComm =
        normalizeRejectedKey(a.commission) !== '' &&
        normalizeRejectedKey(a.commission) === normalizeRejectedKey(b.commission);
      const sameYear = a.year !== null && b.year !== null && a.year === b.year;
      return sameComm && (sameYear || a.year === null || b.year === null);
    });

    if (existing) {
      // Merge verified photo into existing group's verifiedGallery & fill any missing metadata!
      const gal = existing.candidate.verifiedGallery ?? [];
      if (!gal.some((p) => p.imageUrl === item.candidate.referenceImageUrl)) {
        gal.push({
          imageUrl: item.candidate.referenceImageUrl,
          fullImageUrl: item.candidate.referenceImageUrl,
          pageUrl: item.candidate.referencePageUrl ?? null,
          title: [existing.candidate.commission, existing.candidate.year].filter(Boolean).join(' · ') || null,
          sourceLabel: item.candidate.referenceSourceLabel ?? null,
          isSketch: item.candidate.isSketch,
        });
      }
      // Keep real photos before sketches inside verifiedGallery
      gal.sort((p1, p2) => Number(Boolean(p1.isSketch)) - Number(Boolean(p2.isSketch)));
      existing.candidate.verifiedGallery = gal;
      // If existing hero was a sketch and incoming verified match is a REAL photo, promote the REAL photo!
      if (existing.candidate.isSketch && !item.candidate.isSketch) {
        existing.candidate.referenceImageUrl = item.candidate.referenceImageUrl;
        existing.candidate.referencePageUrl = item.candidate.referencePageUrl ?? existing.candidate.referencePageUrl;
        existing.candidate.referenceSourceLabel = item.candidate.referenceSourceLabel ?? existing.candidate.referenceSourceLabel;
        existing.candidate.isSketch = false;
      }
      existing.candidate.visualMatchScore = Math.max(
        existing.candidate.visualMatchScore,
        item.candidate.visualMatchScore
      );
      if (!existing.candidate.year && item.candidate.year) {
        existing.candidate.year = item.candidate.year;
        existing.candidate.fieldCertainty.year = item.candidate.fieldCertainty.year;
      }
      if (!existing.candidate.artist && item.candidate.artist) {
        existing.candidate.artist = item.candidate.artist;
        existing.candidate.fieldCertainty.artist = item.candidate.fieldCertainty.artist;
      }
      if (!existing.candidate.motto && item.candidate.motto) {
        existing.candidate.motto = item.candidate.motto;
      }
    } else {
      mergedGroups.push({ candidate: item.candidate, refBase64: item.refBase64 });
    }
  }

  // Enrich the top candidate(s) from their source webpage if year, artist, or commission is still missing!
  const enrichedCandidates = await Promise.all(
    mergedGroups.slice(0, 3).map(async (g) => {
      const extraPageUrls = (g.candidate.verifiedGallery ?? [])
        .map((p) => p.pageUrl)
        .filter((u): u is string => Boolean(u && u !== g.candidate.referencePageUrl));
      return enrichCandidateMetadataFromPageWithGemini({
        candidate: g.candidate,
        extraPageUrls,
        userImageBase64: params.userImageBase64,
        userMimeType: params.userMimeType,
        candidateImageBase64: g.refBase64,
        apiKey: params.apiKey,
        model: params.model,
        language: params.language,
      });
    })
  );

  const primaryRejectedByVision = evaluated.some(
    (e) => e.draft.isPrimary && e.explicitlyRejectedByVision
  );

  if (enrichedCandidates.length > 0) {
    const best = enrichedCandidates[0];

    // If our local catalog has an official boceto for this exact year + commission, append it to verifiedGallery!
    if (best.commission && best.year) {
      const localItems = findReferenceGalleryByMetadata(
        { commission: best.commission, year: best.year, motto: best.motto },
        4
      );
      const gal = best.verifiedGallery ?? [];
      for (const li of localItems) {
        if (
          isLikelySketchImage(li.imageUrl, li.title, li.sourceLabel) &&
          !gal.some((p) => p.imageUrl === li.imageUrl)
        ) {
          gal.push({
            imageUrl: li.imageUrl,
            fullImageUrl: li.imageUrl,
            pageUrl: li.pageUrl,
            title: li.title,
            sourceLabel: li.sourceLabel,
            isSketch: true,
          });
        }
      }
      gal.sort((p1, p2) => Number(Boolean(p1.isSketch)) - Number(Boolean(p2.isSketch)));
      best.verifiedGallery = gal;
    }

    // Ensure every candidate carries a validated official censo number (never stale/hallucinated!)
    for (const c of enrichedCandidates) {
      c.commissionNumber = resolveValidatedCenso(c.commission, c.commissionNumber);
    }

    result.visualCandidates = enrichedCandidates;
    result.requiresVisualConfirmation = true;

    // Sync top-level fields with the best visually-verified & enriched candidate without carrying over stale fields!
    mergeVerifiedCandidateIntoResult(result, best);

    // Re-filter related links against the FINAL enriched metadata so unrelated pages never leak through
    if (params.allLensMatches.length > 0) {
      const relevant = filterLinksForIdentifiedFalla(params.allLensMatches, result);
      result.lensMatches = relevant.length > 0 ? relevant : result.lensMatches;
    }

    if (best.visualMatchVerdict === 'same_monument') {
      result.confidence = best.visualMatchScore >= 80 ? 'alta' : 'media';
      result.confidenceScore = Math.max(result.confidenceScore, best.visualMatchScore);
    } else {
      result.confidence = 'media';
      result.confidenceScore = Math.min(result.confidenceScore, Math.max(55, best.visualMatchScore));
    }
    return result;
  }

  // Zero candidates survived visual verification!
  const hasReadablePlaque = result.visualClues.some((c) =>
    /cartel|placa|r[óo]tulo|inscripci[óo]n|llegible|legible|sign|plaque|inscription|schild|panneau|targa/i.test(c)
  );

  if (primaryRejectedByVision || (!hasReadablePlaque && result.confidence !== 'baja')) {
    result.confidence = 'baja';
    result.confidenceScore = Math.min(result.confidenceScore, 30);
    result.year = null;
    result.artist = null;
    result.commission = null;
    result.motto = null;
    result.section = null;
    result.award = null;
    result.fieldCertainty = {
      year: 'desconocido',
      artist: 'desconocido',
      commission: 'desconocido',
    };
    result.requiresVisualConfirmation = false;
    result.visualCandidates = undefined;
    result.uncertainNotice = NO_VISUAL_MATCH_NOTICE[params.language] ?? NO_VISUAL_MATCH_NOTICE.es;
  }

  return result;
}
