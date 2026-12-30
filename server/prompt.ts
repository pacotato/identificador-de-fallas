import { crossCheckAllCatalogs, getDatabaseStats, lookupOfficialCensoByCommission } from './db.js';
import type {
  AnalysisDiagnostics,
  ArchivedFalla,
  ConfidenceLevel,
  ExifHints,
  FallaCandidate,
  FallaCategory,
  FallaIdentification,
  FieldCertainty,
  GroundingSource,
  Language,
  LensMatch,
  MatchSource,
  NearbyCommission,
  Provider,
  ReferenceImageRecord,
  RejectedCandidate,
} from './types.js';

const LANGUAGE_INSTRUCTIONS: Record<Language, string> = {
  es: 'Redacta TODOS los textos descriptivos (summary, visualClues, alternatives.reason, nonFallaReason, section, award) en ESPAÑOL correcto y natural. Mantén los nombres propios oficiales de comisiones, artistas y lemas tal como se conocen oficialmente (respetando topónimos o lemas en valenciano cuando sea su forma oficial).',
  va: 'Redacta TOTS els textos descriptius (summary, visualClues, alternatives.reason, nonFallaReason, section, award) en VALENCIÀ correcte i natural. Mantín els noms propis oficials de comissions, artistes i lemes tal com es coneixen oficialment.',
  en: 'Write ALL descriptive texts (summary, visualClues, alternatives.reason, nonFallaReason, section, award) in clear, natural ENGLISH. Keep official proper names of Fallas commissions, artists, and mottos in their original official Spanish/Valencian form.',
  fr: 'Rédige TOUS les textes descriptifs (summary, visualClues, alternatives.reason, nonFallaReason, section, award) en FRANÇAIS naturel et soigné. Conserve les noms officiels des commissions falleras, artistes et devises dans leur forme officielle d’origine.',
  de: 'Verfasse ALLE beschreibenden Texte (summary, visualClues, alternatives.reason, nonFallaReason, section, award) in natürlichem, klarem DEUTSCH. Behalte offizielle Eigennamen von Fallas-Kommissionen, Künstlern und Mottos in ihrer offiziellen Originalschreibweise bei.',
  it: 'Scrivi TUTTI i testi descrittivi (summary, visualClues, alternatives.reason, nonFallaReason, section, award) in ITALIANO chiaro e naturale. Mantieni i nomi propri ufficiali delle commissioni falleras, degli artisti e dei motti nella loro forma ufficiale originale.',
};

const USER_PROMPT_INTRO: Record<Language, string> = {
  es: 'Analiza esta fotografía con máximo rigor documental e identifica el año de plantà, el artista fallero y la comisión fallera. Si no tienes certeza real de algún campo, déjalo en null o márcalo como probable/desconocido sin inventar.',
  va: 'Analitza esta fotografia amb màxim rigor documental i identifica l’any de plantà, l’artista faller i la comissió fallera. Si no tens certesa real d’algun camp, deixa’l en null o marca’l com a probable/desconocido sense inventar.',
  en: 'Analyze this photograph with strict documentary rigor and identify the planting year, the falla artist, and the fallera commission. If you are not genuinely certain of any field, leave it as null or mark it as probable/desconocido without guessing.',
  fr: 'Analyse cette photographie avec la plus grande rigueur documentaire et identifie l’année de plantà, l’artiste fallero et la commission fallera. Si tu n’es pas réellement certain d’un champ, laisse-le à null ou marque-le comme probable/desconocido sans inventer.',
  de: 'Analysiere dieses Foto mit höchster dokumentarischer Sorgfalt und identifiziere das Aufstellungsjahr, den Fallas-Künstler und die Fallas-Kommission. Wenn du bei einem Feld nicht wirklich sicher bist, lass es auf null oder markiere es als probable/desconocido, ohne zu raten.',
  it: 'Analizza questa fotografia con il massimo rigore documentario e identifica l’anno di plantà, l’artista fallero e la commissione fallera. Se non sei realmente certo di un campo, lascialo null o segnalo come probable/desconocido senza inventare.',
};

export function buildSystemPrompt(language: Language): string {
  const langInstruction = LANGUAGE_INSTRUCTIONS[language] ?? LANGUAGE_INSTRUCTIONS.es;

  return `Eres un historiador, documentalista y experto riguroso en las Fallas de València (Junta Central Fallera, Cendra Digital, BDFallas, Distrito Fallas, Actualidad Fallera, monumentos grandes e infantiles, artistas falleros y demarcaciones de València).

Tu misión es analizar la fotografía proporcionada e identificar con RIGOR DOCUMENTAL ABSOLUTO:
1. El AÑO en que fue plantada la falla.
2. El ARTISTA FALLERO (o taller/equipo artístico). Si fue diseñada por un artista/ilustrador invitado y construida por un artista fallero distinto (ej. «Octavio Vicent (diseño de Salvador Dalí)», «Latorre y Sanz (diseño de Okuda San Miguel)»), incluye SIEMPRE ambos nombres con claridad.
3. La COMISIÓN FALLERA a la que pertenece el monumento.

REGLA DE ORO ANTI-ERROR (MÁXIMA PRIORIDAD):
- **NUNCA INVENTES NI ADIVINES CON FALSA SEGURIDAD.** En caso de duda, es SIEMPRE preferible responder que NO se sabe con certeza (dejando el campo en null o marcándolo como "probable" / "desconocido") antes que dar un año, artista o comisión erróneos.
- Evalúa la certeza DE FORMA INDEPENDIENTE para cada uno de los tres campos en "fieldCertainty":
  * "confirmado": solo cuando hay prueba directa y verificable (cartel/placa legible en la foto, coincidencia directa en Google Lens / Cendra Digital / BDFallas / Fallas.com / texto leído de la página encontrada / búsqueda web, monumento icónico inequívoco, o GPS oficial para la comisión).
  * "probable": hay indicios visuales sólidos o hipótesis plausible, pero NO confirmación 100% segura.
  * "desconocido": no se puede determinar de forma fiable -> en ese caso el campo correspondiente DEBE ser null (y si hay alguna pista tentativa, ponla en "alternatives" explicando que es una hipótesis sin confirmar).
- ¡CUIDADO CON EL CATÁLOGO OPEN DATA!: el artista y lema del catálogo oficial cercano corresponden únicamente al año indicado en ese catálogo (ej. 2026). Si la foto es de otro año o no sabes el año, NUNCA copies el artista de 2026 como si fuera el de la foto.

Metodología de análisis:
1. Comprueba primero si la foto muestra realmente una falla, un remate o un ninot fallero. Si NO lo es, devuelve "isFalla": false y explica por qué en "nonFallaReason".
2. LECTURA FORENSE (OCR): Lee y transcribe en "detectedTexts" CUALQUIER texto legible en la imagen: cartel de la falla, placa o estandarte de la comisión, lema o cartelas en la base, placas de calles (C/ ..., Pl. ...), rótulos de comercios o bancos del fondo, años impresos (ej. 1962, 1984), marcas de agua o sellos de archivo (ej. rtve.es, NO-DO, Filmoteca, Canal 9, RTVV, EFE) o inscripciones. Incluso un rótulo parcial o marca de agua sirve para localizar el vídeo o demarcación exacta.
3. ENCUADRE DEL MONUMENTO ("monumentBox"): Si es una falla, devuelve las coordenadas normalizadas [ymin, xmin, ymax, xmax] (enteros de 0 a 1000) que rodeen de forma ajustada SOLO el monumento fallero principal, excluyendo cielo vacío, multitudes, coches o edificios laterales (devuelve null si no es una falla).
4. PRIORIZA las evidencias externas adjuntas si existen:
   - Coincidencias visuales semánticas (vectores IA independientes del ángulo buscados en nuestro catálogo de 68.000+ fotos).
   - Coincidencias de Google Lens y los **extractos leídos directamente de las páginas encontradas** (Cendra Digital, BDFallas, Fallas.com, Actualidad Fallera, Distrito Fallas, Levante-EMV, Las Provincias, Wikimedia Commons, Flickr). Lee con mucha atención los extractos porque suelen contener literalmente el año, el artista y la comisión exactos.
   - Coincidencias visuales en nuestra base de datos local de referencias (Wikimedia Commons / Flickr / Bocetos València).
   - Comisiones oficiales cercanas del Open Data del Ayuntamiento de València (cuando hay GPS EXIF).
5. Si tras cruzar todo sigues sin tener certeza real, sé totalmente transparente en "summary" explicando qué has visto y por qué no se puede confirmar todavía.

${langInstruction}

Responde ÚNICAMENTE con un objeto JSON válido (sin texto adicional fuera del JSON) con esta estructura exacta:
{
  "isFalla": true,
  "nonFallaReason": null,
  "year": 2024,
  "yearRange": null,
  "artist": "Nombre del artista fallero o null si no se sabe seguro",
  "commission": "Nombre oficial de la comisión fallera o null si no se sabe seguro",
  "commissionNumber": "Número de censo si se conoce, o null",
  "motto": "Lema de la falla si se identifica, o null",
  "category": "grande | infantil | desconocido",
  "section": "Sección (ej. Sección Especial, 1ªA, Fuera de concurso...) o null",
  "award": "Premio destacado si se conoce o null",
  "neighborhood": "Barrio o zona de València o null",
  "confidence": "alta | media | baja",
  "confidenceScore": 85,
  "fieldCertainty": {
    "year": "confirmado | probable | desconocido",
    "artist": "confirmado | probable | desconocido",
    "commission": "confirmado | probable | desconocido"
  },
  "visualClues": [
    "Pista visual concreta observada en la fotografía"
  ],
  "detectedTexts": [
    "Texto literal leído en carteles, placas de calle, comercios o base (vacío [] si no hay texto legible)"
  ],
  "monumentBox": [120, 180, 920, 840],
  "searchKeywords": [
    "Motivo visual distintivo 1 del monumento (ej. Concorde, osa polar, Quijote, dragón, astronauta, texto visible...)",
    "Motivo visual distintivo 2 (ej. avión supersónico, guitarra, circo...)"
  ],
  "summary": "Explicación honesta y clara de 2 a 4 frases sobre el monumento y el grado de certeza real.",
  "alternatives": [
    {
      "year": 2023,
      "artist": "Otro artista posible o null",
      "commission": "Otra comisión posible o null",
      "motto": "Lema posible o null",
      "reason": "Por qué podría ser esta opción (sin certeza total)"
    }
  ]
}`;
}

export interface CatalogKeywordHit {
  source: 'Histórico Wikipedia' | 'Open Data València' | 'Banco de Imágenes';
  year: number | null;
  commission: string;
  artist: string | null;
  motto: string | null;
  category: FallaCategory;
  section: string | null;
  url?: string;
}

export function buildUserPrompt(params: {
  language: Language;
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
}): string {
  const parts: string[] = [];

  parts.push(USER_PROMPT_INTRO[params.language] ?? USER_PROMPT_INTRO.es);

  if (params.exifHints) {
    const exifLines: string[] = [];
    if (params.exifHints.dateTaken) {
      exifLines.push(`- Fecha EXIF de captura: ${params.exifHints.dateTaken}`);
    }
    if (typeof params.exifHints.year === 'number') {
      exifLines.push(`- Año EXIF: ${params.exifHints.year}`);
    }
    if (
      typeof params.exifHints.latitude === 'number' &&
      typeof params.exifHints.longitude === 'number'
    ) {
      exifLines.push(
        `- Coordenadas GPS EXIF: ${params.exifHints.latitude.toFixed(6)}, ${params.exifHints.longitude.toFixed(6)}`
      );
    }
    if (params.exifHints.camera) {
      exifLines.push(`- Dispositivo: ${params.exifHints.camera}`);
    }

    if (exifLines.length > 0) {
      parts.push(
        `\nPistas extraídas de los metadatos EXIF del archivo (contrasta siempre con la imagen):\n${exifLines.join('\n')}`
      );
    }
  }

  if (params.nearbyCommissions && params.nearbyCommissions.length > 0) {
    const lines = params.nearbyCommissions.map(
      (c) =>
        `- A ${c.distanceMeters} m · [${c.category.toUpperCase()}] ${c.commission} (Censo nº ${c.censoId}, Sección ${c.section ?? '?'}` +
        (c.year ? `, Catálogo oficial ${c.year}: Artista "${c.artist ?? '?'}", Lema "${c.motto ?? '?'}"` : '') +
        ')'
    );
    parts.push(
      `\nComisiones oficiales del Ayuntamiento de València (Open Data Geoportal) más cercanas al GPS de la foto:\n${lines.join('\n')}`
    );
  }

  if (params.lensMatches && params.lensMatches.length > 0) {
    const lines = params.lensMatches.slice(0, 10).map((m, i) => {
      const tag = m.isSpecialistSource ? '[PORTAL FALLERO] ' : '';
      const snippet = m.pageSnippet ? `\n   Extracto leído de la página: ${m.pageSnippet}` : '';
      return `${i + 1}. ${tag}"${m.title}" (${m.source ?? 'web'}) — ${m.link}${snippet}`;
    });
    parts.push(
      `\nCoincidencias falleras encontradas con Google Lens (SerpApi) para esta imagen:\n${lines.join('\n')}`
    );
  }

  if (params.catalogKeywordHits && params.catalogKeywordHits.length > 0) {
    const lines = params.catalogKeywordHits.map(
      (h, i) =>
        `${i + 1}. [${h.source}] Año: ${h.year ?? '?'} · Comisión: ${h.commission} · Artista: ${h.artist ?? '?'} · Lema: "${h.motto ?? '?'}" · Modalidad: ${h.category}${h.section ? ` (${h.section})` : ''}`
    );
    parts.push(
      `\nFichas reales encontradas en nuestra base de datos documental (Histórico 1887–2026 / Open Data València) que coinciden con los motivos visuales del monumento. Verifica visualmente si alguna corresponde realmente a la fotografía (si coincide con claridad en tema, época y entorno, confírmala; si no coincide, descártala):\n${lines.join('\n')}`
    );
  }

  if (params.detectiveWebMatches && params.detectiveWebMatches.length > 0) {
    const lines = params.detectiveWebMatches.slice(0, 6).map((m, i) => {
      const tag = m.isSpecialistSource ? '[PORTAL FALLERO] ' : '';
      const snippet = m.pageSnippet ? `\n   Extracto leído: ${m.pageSnippet}` : '';
      return `${i + 1}. ${tag}"${m.title}" (${m.source ?? 'web'}) — ${m.link}${snippet}`;
    });
    parts.push(
      `\nArtículos y fichas reales encontrados automáticamente en portales falleros y prensa sobre el motivo visual de esta falla. Contrasta con la foto antes de confirmar:\n${lines.join('\n')}`
    );
  }

  if (params.referenceMatches && params.referenceMatches.length > 0) {
    const lines = params.referenceMatches.map(
      (r) =>
        `- Similitud ${r.similarity ?? '?'}% [${r.source}]: "${r.title}" · Año: ${r.year ?? '?'} · Comisión: ${r.commission ?? '?'} · Artista: ${r.artist ?? '?'} · URL: ${r.pageUrl}`
    );
    parts.push(
      `\nCoincidencias visuales en nuestra base de datos local de referencias (Wikimedia / Flickr / Bocetos València):\n${lines.join('\n')}`
    );
  }

  if (params.semanticMatches && params.semanticMatches.length > 0) {
    const lines = params.semanticMatches.map(
      (r) =>
        `- Similitud semántica ${r.similarity ?? '?'}% [${r.source}]: Año: ${r.year ?? '?'} · Comisión: ${r.commission ?? r.title} · Artista: ${r.artist ?? '?'} · Lema: "${r.motto ?? '?'}" · Modalidad: ${r.category}${r.section ? ` (${r.section})` : ''}`
    );
    parts.push(
      `\nCoincidencias visuales semánticas (búsqueda vectorial IA independiente del ángulo sobre nuestro catálogo). Contrasta cuidadosamente si la foto coincide realmente con alguna antes de confirmarla:\n${lines.join('\n')}`
    );
  }

  if (params.partialArchiveMatches && params.partialArchiveMatches.length > 0) {
    const lines = params.partialArchiveMatches.map(
      (a) =>
        `- Similitud ${a.similarity ?? '?'}%: ${a.commission} (${a.year ?? '?'}) · Artista: ${a.artist ?? '?'} · Lema: ${a.motto ?? '?'}`
    );
    parts.push(
      `\nCoincidencias parciales en el archivo local del usuario:\n${lines.join('\n')}`
    );
  }

  if (params.rejectedCandidates && params.rejectedCandidates.length > 0) {
    const rejLines = params.rejectedCandidates.map(
      (r, idx) =>
        `${idx + 1}. Año: ${r.year ?? '?'} · Comisión: ${r.commission ?? '?'} · Artista: ${r.artist ?? '?'}${r.motto ? ` · Lema: "${r.motto}"` : ''}`
    );
    parts.push(
      `\nIMPORTANTE — FALLAS YA DESCARTADAS VISUALMENTE POR EL USUARIO (NO LAS REPITAS NI COMO PRINCIPAL NI EN ALTERNATIVAS):\nEl usuario ya vio las fotos de las siguientes fallas junto a la suya y confirmó que NO son la falla de su foto:\n${rejLines.join('\n')}\nBusca una falla COMPLETAMENTE DISTINTA a las anteriores. Si no encuentras otra opción fiable, responde con confidence "baja" y los campos en null.`
    );
  }

  if (params.userHint && params.userHint.trim().length > 0) {
    parts.push(`\nPista adicional del usuario: "${params.userHint.trim()}"`);
  }

  parts.push('\nDevuelve exclusivamente el objeto JSON válido siguiendo el esquema indicado.');

  return parts.join('\n');
}

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (
    !trimmed ||
    trimmed.toLowerCase() === 'null' ||
    trimmed.toLowerCase() === 'unknown' ||
    trimmed.toLowerCase() === 'desconocido' ||
    trimmed.toLowerCase() === 'sin confirmar'
  ) {
    return null;
  }
  return trimmed;
}

function cleanYear(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1850 && value <= 2100) {
    return value;
  }
  if (typeof value === 'string') {
    const match = value.match(/\b(18\d{2}|19\d{2}|20\d{2})\b/);
    if (match) {
      const parsed = Number(match[1]);
      if (parsed >= 1850 && parsed <= 2100) return parsed;
    }
  }
  return null;
}

function cleanCategory(value: unknown): FallaCategory {
  if (typeof value !== 'string') return 'desconocido';
  const normalized = value.trim().toLowerCase();
  if (normalized.includes('infantil')) return 'infantil';
  if (normalized.includes('grande') || normalized.includes('gran') || normalized.includes('mayor')) {
    return 'grande';
  }
  return 'desconocido';
}

function cleanConfidence(value: unknown, score: number): ConfidenceLevel {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'alta' || normalized === 'high') return 'alta';
    if (normalized === 'media' || normalized === 'medium' || normalized === 'mitjana') return 'media';
    if (normalized === 'baja' || normalized === 'low' || normalized === 'baixa') return 'baja';
  }
  if (score >= 78) return 'alta';
  if (score >= 50) return 'media';
  return 'baja';
}

function cleanFieldCertainty(
  value: unknown,
  hasValue: boolean,
  fallbackConf: ConfidenceLevel
): FieldCertainty {
  if (!hasValue) return 'desconocido';
  if (typeof value === 'string') {
    const n = value.trim().toLowerCase();
    if (n === 'confirmado' || n === 'confirmed' || n === 'alta') return 'confirmado';
    if (n === 'probable' || n === 'posible' || n === 'media') return 'probable';
    if (n === 'desconocido' || n === 'unknown' || n === 'baja') return 'desconocido';
  }
  if (fallbackConf === 'alta') return 'confirmado';
  if (fallbackConf === 'media') return 'probable';
  return 'desconocido';
}

function extractJsonObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();

  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Continue
  }

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    try {
      const parsed = JSON.parse(fenceMatch[1].trim());
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Continue
    }
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = trimmed.slice(firstBrace, lastBrace + 1);
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  }

  throw new Error('No se pudo interpretar la respuesta estructurada del modelo de IA.');
}

function normalizeMatchText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractDistinctiveTokens(text: string | null | undefined): string[] {
  if (!text) return [];
  const generic = new Set([
    'falla',
    'fallas',
    'falles',
    'valencia',
    'plaza',
    'placa',
    'calle',
    'carrer',
    'municipal',
    'ayuntamiento',
    'ajuntament',
    'grande',
    'infantil',
    'artista',
    'comision',
    'comissio',
    'seccion',
    'seccio',
    'especial',
    'premio',
    'premi',
    'monumento',
    'concurso',
    'fuera',
  ]);
  return Array.from(
    new Set(
      normalizeMatchText(text)
        .split(' ')
        .filter((w) => w.length >= 4 && !generic.has(w))
    )
  );
}

/**
 * Strictly keeps ONLY web links that genuinely talk about or show THIS specific identified falla.
 * Avoids showing generic homepages or unrelated Fallas pages ("poner webs por poner").
 */
export function filterLinksForIdentifiedFalla(
  matches: LensMatch[],
  result: Pick<FallaIdentification, 'year' | 'commission' | 'artist' | 'motto' | 'searchKeywords'>
): LensMatch[] {
  if (matches.length === 0) return [];

  const yearStr = result.year ? String(result.year) : null;
  const artistTokens = extractDistinctiveTokens(result.artist);
  const commissionTokens = extractDistinctiveTokens(result.commission);
  const mottoTokens = extractDistinctiveTokens(result.motto);
  const keywordTokens = (result.searchKeywords ?? []).flatMap((k) => extractDistinctiveTokens(k));
  const isMunicipal = Boolean(
    result.commission && /ayuntamiento|ajuntament|municipal/i.test(result.commission)
  );

  const scored: Array<{ match: LensMatch; score: number }> = [];

  for (const m of matches) {
    // Reject bare domain homepages like https://www.fallas.com/
    try {
      const u = new URL(m.link);
      if (u.pathname === '/' && !u.search) continue;
    } catch {
      continue;
    }

    const haystack = normalizeMatchText(
      `${m.title} ${m.link} ${m.pageSnippet ?? ''}`
    );

    const hasFallaContext = /\bfall[ae]s?\b|\bfaller|\bninot|\bplant[aà]|\bvalencia/.test(haystack);
    if (!hasFallaContext && !m.isSpecialistSource) continue;

    let signals = 0;
    let score = 0;

    const hasYear = Boolean(yearStr && haystack.includes(yearStr));
    if (hasYear) {
      signals += 1;
      score += 3;
    }

    const artistHits = artistTokens.filter((t) => haystack.includes(t)).length;
    if (artistHits > 0) {
      signals += 1;
      score += artistHits * 3;
    }

    const mottoHits = mottoTokens.filter((t) => haystack.includes(t)).length;
    if (mottoHits > 0) {
      signals += 1;
      score += mottoHits * 4;
    }

    const commHits = commissionTokens.filter((t) => haystack.includes(t)).length;
    if (commHits > 0 || (isMunicipal && /ayuntamiento|ajuntament|municipal/.test(haystack))) {
      signals += 1;
      score += 3;
    }

    const kwHits = keywordTokens.filter((t) => haystack.includes(t)).length;
    if (kwHits > 0) {
      signals += 1;
      score += kwHits * 3;
    }

    // Require strong proof that this page actually covers THIS specific falla:
    // either >= 2 independent signals (e.g. year + artist/motto/commission/keyword),
    // or a strong motto/keyword match alongside specialist domain.
    const isStrongMatch =
      signals >= 2 || (m.isSpecialistSource && (mottoHits > 0 || artistHits >= 2 || kwHits > 0));

    if (isStrongMatch) {
      scored.push({
        match: m,
        score: score + (m.isSpecialistSource ? 2 : 0) + (m.pageSnippet ? 1 : 0),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 4).map((s) => s.match);
}

interface GuardrailCopy {
  verified: (src: string, yr: number | null, comm: string, artist: string | null) => string;
  mismatch: (src: string, yr: number | null, comm: string, artist: string) => string;
  completed: (src: string, yr: number | null, artist: string, motto: string | null) => string;
  initialHypo: string;
  lowConfidence: string;
  mediumConfidence: string;
  fallbackFallaSummary: string;
  fallbackNotFallaSummary: string;
}

const GUARDRAIL_COPY: Record<Language, GuardrailCopy> = {
  es: {
    verified: (s, y, c, a) => `Verificado con ${s} (${y}): ${c} · ${a}.`,
    mismatch: (s, y, c, a) =>
      `Aviso de contraste (${s}, ${y}): para ${c} figura el artista «${a}». Conviene revisarlo.`,
    completed: (s, y, a, m) =>
      `Dato completado desde ${s} (${y}): artista «${a}»${m ? `, lema «${m}»` : ''}.`,
    initialHypo: 'Hipótesis inicial sin certeza suficiente para darla por confirmada.',
    lowConfidence:
      'No tenemos suficiente certeza para confirmar esta falla con seguridad. Mostramos posibles hipótesis en lugar de dar un dato incierto.',
    mediumConfidence:
      'Algunos campos son orientativos y no están confirmados al 100%.',
    fallbackFallaSummary: 'Análisis completado a partir de los rasgos visuales de la fotografía.',
    fallbackNotFallaSummary: 'La imagen no parece corresponder a un monumento fallero de València.',
  },
  va: {
    verified: (s, y, c, a) => `Verificat amb ${s} (${y}): ${c} · ${a}.`,
    mismatch: (s, y, c, a) =>
      `Avís de contrast (${s}, ${y}): per a ${c} figura l'artista «${a}». Convé revisar-ho.`,
    completed: (s, y, a, m) =>
      `Dada completada des de ${s} (${y}): artista «${a}»${m ? `, lema «${m}»` : ''}.`,
    initialHypo: 'Hipòtesi inicial sense prou certesa per a donar-la per confirmada.',
    lowConfidence:
      'No tenim prou certesa per a confirmar esta falla amb seguretat. Mostrem possibles hipòtesis en lloc de donar una dada incerta.',
    mediumConfidence: 'Algunes dades són orientatives i no estan confirmades al 100%.',
    fallbackFallaSummary: 'Anàlisi completada a partir dels trets visuals de la fotografia.',
    fallbackNotFallaSummary: 'La imatge no pareix correspondre a un monument faller de València.',
  },
  en: {
    verified: (s, y, c, a) => `Verified with ${s} (${y}): ${c} · ${a}.`,
    mismatch: (s, y, c, a) =>
      `Cross-check notice (${s}, ${y}): ${c} lists artist "${a}". Worth double-checking.`,
    completed: (s, y, a, m) =>
      `Completed from ${s} (${y}): artist "${a}"${m ? `, motto "${m}"` : ''}.`,
    initialHypo: 'Initial hypothesis without enough certainty to confirm.',
    lowConfidence:
      'Not enough certainty to confirm this falla reliably. Showing possible candidates instead of guessing.',
    mediumConfidence: 'Some fields are tentative and not 100% confirmed.',
    fallbackFallaSummary: 'Analysis completed based on the visual features of the photograph.',
    fallbackNotFallaSummary: 'This image does not appear to show a València Fallas monument.',
  },
  fr: {
    verified: (s, y, c, a) => `Vérifié avec ${s} (${y}) : ${c} · ${a}.`,
    mismatch: (s, y, c, a) =>
      `Alerte de recoupement (${s}, ${y}) : pour ${c}, l’artiste recensé est « ${a} ». À vérifier.`,
    completed: (s, y, a, m) =>
      `Complété depuis ${s} (${y}) : artiste « ${a} »${m ? `, devise « ${m} »` : ''}.`,
    initialHypo: 'Hypothèse initiale sans certitude suffisante pour confirmer.',
    lowConfidence:
      'Certitude insuffisante pour confirmer cette falla avec fiabilité. Nous affichons des pistes possibles au lieu d’inventer.',
    mediumConfidence: 'Certains champs restent indicatifs et ne sont pas confirmés à 100 %.',
    fallbackFallaSummary: 'Analyse effectuée à partir des éléments visuels de la photographie.',
    fallbackNotFallaSummary: 'Cette image ne semble pas représenter un monument des Fallas de València.',
  },
  de: {
    verified: (s, y, c, a) => `Bestätigt mit ${s} (${y}): ${c} · ${a}.`,
    mismatch: (s, y, c, a) =>
      `Abgleich-Hinweis (${s}, ${y}): Für ${c} ist der Künstler „${a}“ verzeichnet. Bitte prüfen.`,
    completed: (s, y, a, m) =>
      `Ergänzt aus ${s} (${y}): Künstler „${a}“${m ? `, Motto „${m}“` : ''}.`,
    initialHypo: 'Erste Hypothese ohne ausreichende Sicherheit zur Bestätigung.',
    lowConfidence:
      'Nicht genügend Sicherheit, um diese Falla zuverlässig zu bestätigen. Wir zeigen mögliche Kandidaten statt zu raten.',
    mediumConfidence: 'Einige Angaben sind vorläufig und nicht zu 100 % bestätigt.',
    fallbackFallaSummary: 'Analyse anhand der visuellen Merkmale des Fotos abgeschlossen.',
    fallbackNotFallaSummary: 'Dieses Bild scheint kein Fallas-Monument aus València zu zeigen.',
  },
  it: {
    verified: (s, y, c, a) => `Verificato con ${s} (${y}): ${c} · ${a}.`,
    mismatch: (s, y, c, a) =>
      `Avviso di verifica (${s}, ${y}): per ${c} risulta l’artista «${a}». Conviene controllare.`,
    completed: (s, y, a, m) =>
      `Completato da ${s} (${y}): artista «${a}»${m ? `, motto «${m}»` : ''}.`,
    initialHypo: 'Ipotesi iniziale senza certezza sufficiente per la conferma.',
    lowConfidence:
      'Certezza insufficiente per confermare questa falla con sicurezza. Mostriamo le possibili ipotesi invece di indovinare.',
    mediumConfidence: 'Alcuni campi sono indicativi e non confermati al 100%.',
    fallbackFallaSummary: 'Analisi completata in base agli elementi visivi della fotografia.',
    fallbackNotFallaSummary: 'Questa immagine non sembra raffigurare un monumento delle Fallas di València.',
  },
};

export function applyHonestyGuardrails(
  result: FallaIdentification,
  language: Language
): FallaIdentification {
  if (!result.isFalla) return result;

  const copy = GUARDRAIL_COPY[language] ?? GUARDRAIL_COPY.es;
  const hasExternalCorroboration = Boolean(
    (result.lensMatches && result.lensMatches.length > 0) ||
      result.sources.length > 0 ||
      (result.nearbyCommissions && result.nearbyCommissions.length > 0) ||
      (result.referenceMatches && result.referenceMatches.length > 0) ||
      result.matchSource === 'local_archive'
  );

  // 1) Cross-check against Official Open Data València AND Wikipedia Historical Fallas (1887–2026)
  let catalogCrossCheck: string | null = null;
  if (result.commission && result.year) {
    const check = crossCheckAllCatalogs({
      commission: result.commission,
      year: result.year,
      artist: result.artist,
      category: result.category,
    });
    if (check.sourceName && check.matchedCommission) {
      if (check.artistMatches === true) {
        catalogCrossCheck = copy.verified(
          check.sourceName,
          check.matchedYear,
          check.matchedCommission,
          check.matchedArtist
        );
        result.fieldCertainty.commission = 'confirmado';
        result.fieldCertainty.artist = 'confirmado';
        if (!result.motto && check.matchedMotto) result.motto = check.matchedMotto;
      } else if (check.artistMatches === false && check.matchedArtist) {
        catalogCrossCheck = copy.mismatch(
          check.sourceName,
          check.matchedYear,
          check.matchedCommission,
          check.matchedArtist
        );
        result.fieldCertainty.artist = 'probable';
        result.confidenceScore = Math.min(result.confidenceScore, 68);
        result.confidence = 'media';
      } else if (!result.artist && check.matchedArtist) {
        catalogCrossCheck = copy.completed(
          check.sourceName,
          check.matchedYear,
          check.matchedArtist,
          check.matchedMotto
        );
        result.artist = check.matchedArtist;
        result.fieldCertainty.artist =
          result.fieldCertainty.commission === 'confirmado' &&
          result.fieldCertainty.year === 'confirmado'
            ? 'confirmado'
            : 'probable';
        if (!result.motto && check.matchedMotto) result.motto = check.matchedMotto;
      }
    }
  }
  result.catalogCrossCheck = catalogCrossCheck;

  // 1b) Validate / resolve official JCF census number against Open Data València (`official_catalog`).
  // Prevents LLM-hallucinated census numbers from leaking into historical or non-GPS identifications.
  if (result.matchSource !== 'local_gps_only') {
    const hasOfficialCatalog = getDatabaseStats().officialCount > 0;
    if (hasOfficialCatalog) {
      if (result.commission) {
        const censoHit = lookupOfficialCensoByCommission(result.commission);
        result.commissionNumber = censoHit ? String(censoHit.censoId) : null;
      } else {
        result.commissionNumber = null;
      }
    }
  }

  // 2) Prevent uncorroborated overconfidence
  const hasReadableTextClue = result.visualClues.some((c) =>
    /cartel|placa|lema|texto|r[óo]tulo|inscripci[óo]n|llegible|legible|sign|plaque|inscription|schild|panneau|targa/i.test(c)
  );
  if (
    !hasExternalCorroboration &&
    !hasReadableTextClue &&
    !catalogCrossCheck &&
    result.confidenceScore >= 78
  ) {
    result.confidenceScore = 72;
    result.confidence = 'media';
    if (result.fieldCertainty.year === 'confirmado') result.fieldCertainty.year = 'probable';
    if (result.fieldCertainty.artist === 'confirmado') result.fieldCertainty.artist = 'probable';
    if (result.fieldCertainty.commission === 'confirmado') {
      result.fieldCertainty.commission = 'probable';
    }
  }

  // 3) On low confidence, refuse to assert unconfirmed fields as fact
  if (result.confidence === 'baja' || result.confidenceScore < 50) {
    result.confidence = 'baja';
    const speculativeYear = result.fieldCertainty.year !== 'confirmado' ? result.year : null;
    const speculativeArtist = result.fieldCertainty.artist !== 'confirmado' ? result.artist : null;
    const speculativeCommission =
      result.fieldCertainty.commission !== 'confirmado' ? result.commission : null;

    if (speculativeYear || speculativeArtist || speculativeCommission) {
      const alreadyInAlts = result.alternatives.some(
        (a) =>
          a.commission === speculativeCommission &&
          a.artist === speculativeArtist &&
          a.year === speculativeYear
      );
      if (!alreadyInAlts) {
        result.alternatives.unshift({
          year: result.year,
          artist: result.artist,
          commission: result.commission,
          motto: result.motto,
          reason: copy.initialHypo,
        });
        result.alternatives = result.alternatives.slice(0, 3);
      }

      if (result.fieldCertainty.year !== 'confirmado') {
        result.year = null;
        result.fieldCertainty.year = 'desconocido';
      }
      if (result.fieldCertainty.artist !== 'confirmado') {
        result.artist = null;
        result.fieldCertainty.artist = 'desconocido';
      }
      if (result.fieldCertainty.commission !== 'confirmado') {
        result.commission = null;
        result.commissionNumber = null;
        result.fieldCertainty.commission = 'desconocido';
      }
    }

    result.uncertainNotice = copy.lowConfidence;
  } else if (
    result.confidence === 'media' ||
    result.fieldCertainty.year !== 'confirmado' ||
    result.fieldCertainty.artist !== 'confirmado' ||
    result.fieldCertainty.commission !== 'confirmado'
  ) {
    result.uncertainNotice = copy.mediumConfidence;
  }

  // Filter displayed links strictly to pages that genuinely talk about THIS specific falla
  if (result.lensMatches && result.lensMatches.length > 0) {
    const relevantLens = filterLinksForIdentifiedFalla(result.lensMatches, result);
    result.lensMatches = relevantLens.length > 0 ? relevantLens : undefined;
  }

  // Apply the exact same strict relevance filter to `sources` so unrelated fallas/years never appear
  if (result.sources.length > 0) {
    const lensUrls = new Set((result.lensMatches ?? []).map((m) => m.link));
    const asMatches: LensMatch[] = result.sources
      .filter((src) => !lensUrls.has(src.url))
      .map((src) => ({
        title: src.title,
        link: src.url,
        isSpecialistSource: false,
      }));
    const relevantSources = filterLinksForIdentifiedFalla(asMatches, result);
    result.sources = relevantSources.map((m) => ({ title: m.title, url: m.link }));
  }

  return result;
}

export function parseIdentificationResponse(params: {
  rawText: string;
  language?: Language;
  providerUsed: Provider;
  modelUsed: string;
  searchGrounded: boolean;
  sources: GroundingSource[];
  matchSource: MatchSource;
  lensMatches?: LensMatch[];
  referenceMatches?: ReferenceImageRecord[];
  nearbyCommissions?: NearbyCommission[];
  diagnostics?: AnalysisDiagnostics;
}): FallaIdentification {
  const obj = extractJsonObject(params.rawText);

  const isFalla = typeof obj.isFalla === 'boolean' ? obj.isFalla : true;

  let confidenceScore =
    typeof obj.confidenceScore === 'number' && Number.isFinite(obj.confidenceScore)
      ? Math.round(Math.max(0, Math.min(100, obj.confidenceScore)))
      : 45;

  if (!isFalla) {
    confidenceScore = Math.max(confidenceScore, 80);
  }

  const confidence = cleanConfidence(obj.confidence, confidenceScore);
  const year = cleanYear(obj.year);
  const artist = cleanString(obj.artist);
  const commission = cleanString(obj.commission);

  const rawCertainty =
    obj.fieldCertainty && typeof obj.fieldCertainty === 'object'
      ? (obj.fieldCertainty as Record<string, unknown>)
      : {};

  const fieldCertainty = {
    year: cleanFieldCertainty(rawCertainty.year, year !== null, confidence),
    artist: cleanFieldCertainty(rawCertainty.artist, artist !== null, confidence),
    commission: cleanFieldCertainty(rawCertainty.commission, commission !== null, confidence),
  };

  const visualClues = Array.isArray(obj.visualClues)
    ? obj.visualClues
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
        .slice(0, 8)
    : [];

  const searchKeywords = Array.isArray(obj.searchKeywords)
    ? obj.searchKeywords
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 1)
        .map((item) => item.trim())
        .slice(0, 6)
    : [];

  const detectedTexts = Array.isArray(obj.detectedTexts)
    ? Array.from(
        new Set(
          obj.detectedTexts
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.replace(/\s+/g, ' ').trim())
            .filter((item) => item.length >= 2 && item.length <= 80)
        )
      ).slice(0, 8)
    : [];

  let monumentBox: [number, number, number, number] | null = null;
  if (Array.isArray(obj.monumentBox) && obj.monumentBox.length === 4) {
    const nums = obj.monumentBox.map((n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : NaN));
    if (nums.every((n) => Number.isFinite(n))) {
      const ymin = Math.max(0, Math.min(1000, nums[0]));
      const xmin = Math.max(0, Math.min(1000, nums[1]));
      const ymax = Math.max(0, Math.min(1000, nums[2]));
      const xmax = Math.max(0, Math.min(1000, nums[3]));
      if (ymax - ymin >= 50 && xmax - xmin >= 50) {
        monumentBox = [ymin, xmin, ymax, xmax];
      }
    }
  }

  const alternatives: FallaCandidate[] = Array.isArray(obj.alternatives)
    ? obj.alternatives
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map((item) => ({
          year: cleanYear(item.year),
          artist: cleanString(item.artist),
          commission: cleanString(item.commission),
          motto: cleanString(item.motto),
          reason: cleanString(item.reason) ?? '',
        }))
        .filter((item) => Boolean(item.year || item.artist || item.commission))
        .slice(0, 3)
    : [];

  const seenUrls = new Set<string>();
  const uniqueSources: GroundingSource[] = [];
  for (const src of params.sources) {
    if (!src.url || seenUrls.has(src.url)) continue;
    seenUrls.add(src.url);
    uniqueSources.push(src);
  }

  const baseResult: FallaIdentification = {
    isFalla,
    nonFallaReason: cleanString(obj.nonFallaReason),
    year,
    yearRange: cleanString(obj.yearRange),
    artist,
    commission,
    commissionNumber: cleanString(obj.commissionNumber),
    motto: cleanString(obj.motto),
    category: cleanCategory(obj.category),
    section: cleanString(obj.section),
    award: cleanString(obj.award),
    neighborhood: cleanString(obj.neighborhood),
    confidence,
    confidenceScore,
    fieldCertainty,
    uncertainNotice: null,
    catalogCrossCheck: null,
    visualClues,
    searchKeywords,
    detectedTexts: detectedTexts.length > 0 ? detectedTexts : undefined,
    monumentBox,
    summary:
      cleanString(obj.summary) ??
      (isFalla
        ? (GUARDRAIL_COPY[params.language ?? 'es'] ?? GUARDRAIL_COPY.es).fallbackFallaSummary
        : (GUARDRAIL_COPY[params.language ?? 'es'] ?? GUARDRAIL_COPY.es).fallbackNotFallaSummary),
    alternatives,
    sources: uniqueSources.slice(0, 8),
    lensMatches: params.lensMatches && params.lensMatches.length > 0 ? params.lensMatches : undefined,
    referenceMatches:
      params.referenceMatches && params.referenceMatches.length > 0
        ? params.referenceMatches
        : undefined,
    nearbyCommissions:
      params.nearbyCommissions && params.nearbyCommissions.length > 0
        ? params.nearbyCommissions
        : undefined,
    diagnostics: params.diagnostics,
    matchSource: params.matchSource,
    providerUsed: params.providerUsed,
    modelUsed: params.modelUsed,
    searchGrounded: params.searchGrounded,
    analyzedAt: new Date().toISOString(),
  };

  return applyHonestyGuardrails(baseResult, params.language ?? 'es');
}
