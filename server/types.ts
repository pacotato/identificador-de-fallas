export type Provider = 'gemini';
export type Language = 'es' | 'va' | 'en' | 'fr' | 'de' | 'it';
export type FallaCategory = 'grande' | 'infantil' | 'desconocido';
export type ConfidenceLevel = 'alta' | 'media' | 'baja';
export type FieldCertainty = 'confirmado' | 'probable' | 'desconocido';
export type ReferenceSource =
  | 'wikimedia'
  | 'valencia_boceto'
  | 'flickr'
  | 'cendra'
  | 'bdfallas'
  | 'distritofallas'
  | 'fallascom'
  | 'hablemosdefallas'
  | 'totfalles'
  | 'fallasvlc'
  | 'fallers'
  | 'fotosfallas'
  | 'donfalleret'
  | 'vivelasfallas'
  | 'fallasdeespecial'
  | 'gremioartistas'
  | 'josesoriano'
  | 'europeana'
  | 'loratpenat'
  | 'bayarri'
  | 'jcf'
  | 'community';

export type MatchSource =
  | 'local_archive'
  | 'reference_catalog'
  | 'ai_with_lens'
  | 'ai_with_opendata'
  | 'ai_vision'
  | 'local_gps_only';

export interface ExifHints {
  dateTaken?: string;
  year?: number;
  latitude?: number;
  longitude?: number;
  camera?: string;
}

export interface VisualSignature {
  /** 16-char hex string representing 64-bit difference hash (dHash) */
  dHash: string;
  /** Normalized 8x8 RGB grid (192 values in 0..1) */
  colorVec: number[];
}

export interface LensMatch {
  title: string;
  link: string;
  source?: string;
  thumbnail?: string;
  isExactMatch?: boolean;
  isSpecialistSource?: boolean;
  pageSnippet?: string;
}

export type VisualMatchVerdict = 'same_monument' | 'possible_match' | 'unverified';

export interface VisualCandidate {
  id: string;
  referenceImageUrl: string;
  referencePageUrl?: string | null;
  referenceSourceLabel?: string | null;
  year: number | null;
  yearRange?: string | null;
  artist: string | null;
  commission: string | null;
  commissionNumber?: string | null;
  motto?: string | null;
  category: FallaCategory;
  section?: string | null;
  award?: string | null;
  neighborhood?: string | null;
  summary: string;
  visualClues: string[];
  visualMatchVerdict: VisualMatchVerdict;
  visualMatchScore: number;
  visualMatchReason?: string | null;
  isSketch?: boolean;
  fieldCertainty: FieldCertaintyMap;
  verifiedGallery?: GalleryPhoto[];
}

export interface GalleryPhoto {
  imageUrl: string;
  fullImageUrl?: string | null;
  pageUrl?: string | null;
  title?: string | null;
  sourceLabel?: string | null;
  isSketch?: boolean;
}

export interface RejectedCandidate {
  year?: number | null;
  artist?: string | null;
  commission?: string | null;
  motto?: string | null;
  referenceImageUrl?: string | null;
}

export interface LensSearchResult {
  matches: LensMatch[];
  status: 'ok' | 'no_matches' | 'error' | 'skipped';
  errorMessage?: string;
  rawCount: number;
  specialistCount: number;
  enrichedPages: number;
  hintKeywords?: string[];
}

export interface AnalysisDiagnostics {
  lensStatus: 'ok' | 'no_matches' | 'error' | 'skipped';
  lensMatchesCount: number;
  lensSpecialistCount: number;
  lensEnrichedPages: number;
  lensError?: string;
  detectivePassUsed?: boolean;
  detectiveCatalogHits?: number;
  detectiveWebHits?: number;
  semanticSearchUsed?: boolean;
  semanticMatchesCount?: number;
  autoCropUsed?: boolean;
  ocrTextsCount?: number;
  hintFilterUsed?: boolean;
  geminiSearchUsed: boolean;
  localImagesChecked: number;
  gpsNearbyCount: number;
  historicalChecked: boolean;
}

export interface OfficialFallaRecord {
  id: string;
  censoId: number;
  category: FallaCategory;
  year: number | null;
  commission: string;
  artist: string | null;
  motto: string | null;
  section: string | null;
  foundingYear: number | null;
  bocetoUrl: string | null;
  lat: number | null;
  lng: number | null;
}

export interface HistoricalFallaRecord {
  id: string;
  year: number;
  commission: string;
  artist: string | null;
  motto: string | null;
  category: FallaCategory;
  section: string | null;
  award: string | null;
  sourceUrl: string;
}

export interface NearbyCommission extends OfficialFallaRecord {
  distanceMeters: number;
}

export interface ReferenceImageRecord {
  id: string;
  source: ReferenceSource;
  title: string;
  year: number | null;
  commission: string | null;
  artist: string | null;
  motto: string | null;
  category: FallaCategory;
  section: string | null;
  pageUrl: string;
  thumbUrl: string;
  lat: number | null;
  lng: number | null;
  similarity?: number;
}

export interface ArchivedFalla {
  id: number;
  year: number | null;
  artist: string | null;
  commission: string;
  motto: string | null;
  category: FallaCategory;
  section: string | null;
  award: string | null;
  neighborhood: string | null;
  notes: string | null;
  thumbDataUrl: string;
  createdAt: string;
  similarity?: number;
}

export interface DatabaseStats {
  officialCount: number;
  officialGrandes: number;
  officialInfantiles: number;
  officialYear: number | null;
  lastOfficialSync: string | null;
  historicalCount: number;
  archivedCount: number;
  referenceTotal: number;
  referenceWikimedia: number;
  referenceBocetos: number;
  referenceFlickr: number;
}

export interface IndexingProgress {
  running: boolean;
  source: ReferenceSource | 'wikipedia_history' | null;
  processed: number;
  total: number;
  added: number;
  lastMessage: string | null;
}

export interface IdentifyRequest {
  imageBase64: string;
  secondaryImageBase64?: string;
  secondaryMimeType?: string;
  lensImageBase64?: string;
  mimeType: string;
  language?: Language;
  model?: string;
  useSearchGrounding?: boolean;
  useSerpApiLens?: boolean;
  skipLocalMatch?: boolean;
  userHint?: string;
  exifHints?: ExifHints;
  visualSignature?: VisualSignature;
  rejectedCandidates?: RejectedCandidate[];
}

export interface FallaCandidate {
  year: number | null;
  artist: string | null;
  commission: string | null;
  motto?: string | null;
  reason: string;
}

export interface GroundingSource {
  title: string;
  url: string;
}

export interface FieldCertaintyMap {
  year: FieldCertainty;
  artist: FieldCertainty;
  commission: FieldCertainty;
}

export interface FallaIdentification {
  isFalla: boolean;
  nonFallaReason?: string | null;
  year: number | null;
  yearRange?: string | null;
  artist: string | null;
  commission: string | null;
  commissionNumber?: string | null;
  motto?: string | null;
  category: FallaCategory;
  section?: string | null;
  award?: string | null;
  neighborhood?: string | null;
  confidence: ConfidenceLevel;
  confidenceScore: number;
  fieldCertainty: FieldCertaintyMap;
  uncertainNotice?: string | null;
  catalogCrossCheck?: string | null;
  visualClues: string[];
  searchKeywords?: string[];
  detectedTexts?: string[];
  monumentBox?: [number, number, number, number] | null;
  summary: string;
  alternatives: FallaCandidate[];
  sources: GroundingSource[];
  lensMatches?: LensMatch[];
  referenceMatches?: ReferenceImageRecord[];
  nearbyCommissions?: NearbyCommission[];
  visualCandidates?: VisualCandidate[];
  requiresVisualConfirmation?: boolean;
  confirmedGallery?: GalleryPhoto[];
  diagnostics?: AnalysisDiagnostics;
  matchSource: MatchSource;
  localArchiveMatchId?: number;
  providerUsed: Provider | 'local';
  modelUsed: string;
  searchGrounded: boolean;
  analyzedAt: string;
}

export interface ServerConfigResponse {
  serpApiConfiguredOnServer: boolean;
  gemini: {
    configuredOnServer: boolean;
    defaultModel: string;
    models: string[];
  };
  database: DatabaseStats;
  indexing: IndexingProgress;
}
