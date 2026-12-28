import {
  buildSystemPrompt,
  buildUserPrompt,
  parseIdentificationResponse,
  type CatalogKeywordHit,
} from './prompt.js';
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

      const mergedSources: GroundingSource[] = [
        ...result.sources,
        ...(params.catalogKeywordHits ?? [])
          .filter((h) => Boolean(h.url))
          .map((h) => ({ title: `${h.source} · ${h.commission} (${h.year ?? ''})`, url: h.url! })),
      ];

      return parseIdentificationResponse({
        rawText: result.rawText,
        language: params.language,
        providerUsed: 'gemini',
        modelUsed: result.modelUsed,
        searchGrounded: result.grounded,
        sources: mergedSources,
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
