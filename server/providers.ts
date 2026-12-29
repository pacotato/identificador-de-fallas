import {
  buildSystemPrompt,
  buildUserPrompt,
  parseIdentificationResponse,
  type CatalogKeywordHit,
} from './prompt.js';
import { fetchReferenceImageAsBase64, findReferenceImageForFalla } from './lens.js';
import type {
  AnalysisDiagnostics,
  ArchivedFalla,
  ExifHints,
  FallaIdentification,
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
  language: Language;
  useSearchGrounding: boolean;
  userHint?: string;
  exifHints?: ExifHints;
  nearbyCommissions?: NearbyCommission[];
  lensMatches?: LensMatch[];
  detectiveWebMatches?: LensMatch[];
  catalogKeywordHits?: CatalogKeywordHit[];
  referenceMatches?: ReferenceImageRecord[];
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
    const msg = data.error?.message ?? `Error de Gemini (HTTP ${response.status})`;
    if (
      response.status === 401 ||
      (response.status === 403 && msg.toLowerCase().includes('api key')) ||
      msg.toLowerCase().includes('api key not valid')
    ) {
      throw new ProviderError(
        'La clave API de Gemini no es válida o no tiene permisos. Revísala en Ajustes o en el archivo .env.',
        401,
        'INVALID_API_KEY'
      );
    }
    if (response.status === 429) {
      const shortDetail = msg.slice(0, 220);
      throw new ProviderError(
        `Límite de cuota en Gemini (${modelName}${withGrounding ? ' + Google Search' : ''}). Detalle: ${shortDetail}`,
        429,
        'RATE_LIMIT'
      );
    }
    const isModelUnavailable =
      response.status === 404 ||
      /no longer available|not found|not supported|deprecated/i.test(msg);
    throw new ProviderError(
      msg,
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
      'Gemini no devolvió texto de análisis para esta imagen. Prueba con otra foto o desactiva la búsqueda web.',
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
  if (match?.[1] && !/2\.5-flash$/i.test(match[1])) {
    return match[1];
  }
  return null;
}

export async function identifyWithGemini(params: IdentifyParams): Promise<FallaIdentification> {
  const fallbackChain = Array.from(
    new Set([
      params.model,
      'gemini-3.5-flash-lite',
      'gemini-3.5-flash',
      'gemini-3-flash',
      'gemini-2.5-flash-lite',
    ])
  );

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
      if (err instanceof ProviderError && err.code === 'RATE_LIMIT') {
        continue;
      }
      throw err;
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new ProviderError('No se encontró un modelo de Gemini disponible.', 502, 'GEMINI_ERROR');
}

interface PairCompareResult {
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

async function compareTwoFallaPhotosWithGemini(params: {
  apiKey: string;
  model: string;
  userImageBase64: string;
  userMimeType: string;
  candidateImageBase64: string;
  candidateLabel: string;
  language: Language;
}): Promise<PairCompareResult | null> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    params.model
  )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  const langMap: Record<Language, string> = {
    es: 'Spanish',
    va: 'Valencian',
    en: 'English',
    fr: 'French',
    de: 'German',
    it: 'Italian',
  };

  const prompt = `You are a strict visual verifier for Fallas de València monuments.
Compare Image 1 (user's photo) and Image 2 (candidate reference photo of "${params.candidateLabel}").

Are Image 1 and Image 2 showing the EXACT SAME physical falla monument (the same sculpted figures, faces, central remate, colors, or structure — possibly from a different angle, lighting, or distance), OR are they TWO DIFFERENT fallas?

BE EXTREMELY STRICT to prevent false positives:
- Sharing a similar theme (e.g., both have colorful figures, a woman, an animal, or a similar style) is NOT a match -> verdict MUST be "different_monument" (score 0-35).
- Only use "same_monument" (score 75-100) if unmistakable sculpted elements, faces, pose, shapes, or composition clearly belong to the same physical monument.
- Use "possible_match" (score 45-74) ONLY if one photo is a sketch/boceto or opposite angle that plausibly matches the same monument's main structure, colors, and figures.

Write "reason" in ${langMap[params.language] ?? 'Spanish'} (1 concise sentence).
Return ONLY valid JSON:
{"verdict":"same_monument"|"possible_match"|"different_monument","score":0,"reason":"..."}`;

  try {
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
    if (!res.ok) return null;
    const data = (await res.json()) as GeminiResponse;
    const raw = (data.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('\n')
      .trim();
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start === -1 || end <= start) return null;
    const parsed = JSON.parse(raw.slice(start, end + 1)) as Partial<PairCompareResult>;
    const score =
      typeof parsed.score === 'number' && Number.isFinite(parsed.score)
        ? Math.max(0, Math.min(100, Math.round(parsed.score)))
        : 0;
    let verdict: PairCompareResult['verdict'] = 'different_monument';
    if (parsed.verdict === 'same_monument' && score >= 65) {
      verdict = 'same_monument';
    } else if (
      (parsed.verdict === 'same_monument' || parsed.verdict === 'possible_match') &&
      score >= 45
    ) {
      verdict = 'possible_match';
    }
    return {
      verdict,
      score,
      reason: typeof parsed.reason === 'string' ? parsed.reason.trim() : '',
    };
  } catch {
    return null;
  }
}

const NO_VISUAL_MATCH_NOTICE: Record<Language, string> = {
  es: 'Las fotos encontradas en el catálogo e internet no coinciden visualmente con tu monumento. Añade una pista (barrio, año aproximado o modalidad) para seguir buscando sin inventar datos.',
  va: 'Les fotos trobades al catàleg i internet no coincidixen visualment amb el teu monument. Afig una pista (barri, any aproximat o modalitat) per a continuar buscant sense inventar dades.',
  en: 'The reference photos found in the catalog and online do not visually match your monument. Add a hint (district, approximate year, or category) to keep searching without guessing.',
  fr: 'Les photos trouvées dans le catalogue et en ligne ne correspondent pas visuellement à votre monument. Ajoutez un indice (quartier, année approximative ou catégorie) pour affiner la recherche.',
  de: 'Die gefundenen Vergleichsfotos stimmen visuell nicht mit deinem Monument überein. Füge einen Hinweis (Viertel, ungefähres Jahr oder Kategorie) hinzu, um weiterzusuchen.',
  it: 'Le foto trovate nel catalogo e online non corrispondono visivamente al tuo monumento. Aggiungi un indizio (quartiere, anno approssimativo o categoria) per continuare la ricerca.',
};

/**
 * Fetches real reference photographs for proposed candidate fallas, visually verifies each one
 * side-by-side against the user's photo with Gemini, drops false positives (`different_monument`),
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
  rejectedCandidates?: RejectedCandidate[];
}): Promise<FallaIdentification> {
  const { result } = params;
  if (!result.isFalla) return result;

  interface DraftCandidate {
    id: string;
    isPrimary: boolean;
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
    const key = `${d.year ?? ''}|${normalizeRejectedKey(d.commission)}|${normalizeRejectedKey(d.motto)}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    drafts.push(d);
  };

  // 1) Primary proposed falla
  pushDraft({
    id: 'cand-primary',
    isPrimary: true,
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

  // 3) Top direct visual Google Lens match with a real thumbnail (in case Gemini overlooked it)
  for (const lm of params.allLensMatches.slice(0, 3)) {
    if (drafts.length >= 4) break;
    if (!lm.thumbnail) continue;
    if (isCandidateRejected({ referenceImageUrl: lm.thumbnail, commission: lm.title }, params.rejectedCandidates)) {
      continue;
    }
    const yrMatch = lm.title.match(/\b(19\d{2}|20[0-3]\d)\b/);
    pushDraft({
      id: `cand-lens-${drafts.length}`,
      isPrimary: false,
      year: yrMatch ? Number(yrMatch[1]) : null,
      artist: null,
      commission: lm.title.slice(0, 90),
      motto: null,
      category: /infantil/i.test(lm.title) ? 'infantil' : result.category,
      summary: lm.pageSnippet?.slice(0, 260) || lm.title,
      visualClues: result.visualClues,
      fieldCertainty: {
        year: yrMatch ? 'probable' : 'desconocido',
        artist: 'desconocido',
        commission: 'probable',
      },
      presetImageUrl: lm.thumbnail,
      presetPageUrl: lm.link,
      presetSourceLabel: lm.source || 'Google Lens',
    });
  }

  const evaluated: Array<{
    draft: DraftCandidate;
    candidate: VisualCandidate | null;
    explicitlyRejectedByVision: boolean;
  }> = await Promise.all(
    drafts.slice(0, 4).map(async (draft) => {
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
        return { draft, candidate: null, explicitlyRejectedByVision: false };
      }

      const refBase64 = await fetchReferenceImageAsBase64(refPhoto.imageUrl);
      let verdict: VisualMatchVerdict = 'unverified';
      let score = 50;
      let reason: string | null = null;

      if (refBase64) {
        const cmp = await compareTwoFallaPhotosWithGemini({
          apiKey: params.apiKey,
          model: params.model,
          userImageBase64: params.userImageBase64,
          userMimeType: params.userMimeType,
          candidateImageBase64: refBase64,
          candidateLabel: [draft.commission, draft.year, draft.motto].filter(Boolean).join(' · '),
          language: params.language,
        });

        if (cmp) {
          if (cmp.verdict === 'different_monument' || cmp.score < 42) {
            return { draft, candidate: null, explicitlyRejectedByVision: true };
          }
          verdict = cmp.verdict;
          score = cmp.score;
          reason = cmp.reason || null;
        }
      }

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
        fieldCertainty: draft.fieldCertainty,
      };
      return { draft, candidate: vc, explicitlyRejectedByVision: false };
    })
  );

  const surviving = evaluated
    .map((e) => e.candidate)
    .filter((c): c is VisualCandidate => c !== null)
    .sort((a, b) => {
      const rank = (v: VisualMatchVerdict) =>
        v === 'same_monument' ? 2 : v === 'possible_match' ? 1 : 0;
      const rDiff = rank(b.visualMatchVerdict) - rank(a.visualMatchVerdict);
      if (rDiff !== 0) return rDiff;
      return b.visualMatchScore - a.visualMatchScore;
    });

  const primaryRejectedByVision = evaluated.some(
    (e) => e.draft.isPrimary && e.explicitlyRejectedByVision
  );

  if (surviving.length > 0) {
    const best = surviving[0];
    result.visualCandidates = surviving;
    result.requiresVisualConfirmation = true;

    // Sync top-level fields with the best visually-verified candidate
    result.year = best.year;
    result.yearRange = best.yearRange ?? result.yearRange;
    result.artist = best.artist;
    result.commission = best.commission;
    result.commissionNumber = best.commissionNumber ?? result.commissionNumber;
    result.motto = best.motto ?? result.motto;
    result.section = best.section ?? result.section;
    result.award = best.award ?? result.award;
    result.neighborhood = best.neighborhood ?? result.neighborhood;
    result.summary = best.summary;
    result.fieldCertainty = best.fieldCertainty;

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
  // If the primary guess was explicitly rejected by 2-image comparison (or had no visual confirmation at all
  // and no readable sign/plaque in the photo), refuse to emit a false positive!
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
