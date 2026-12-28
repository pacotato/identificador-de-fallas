import type {
  ConfidenceLevel,
  FallaCategory,
  FieldCertainty,
  Language,
  MatchSource,
} from './types';

export interface Translations {
  appSubtitle: string;
  heroEyebrow: string;
  heroTitle: string;
  heroDescription: string;
  database: string;
  history: string;
  settings: string;
  apiReady: string;
  apiMissing: string;
  dropTitle: string;
  dropSubtitle: string;
  chooseFile: string;
  takePhoto: string;
  pasteHint: string;
  changePhoto: string;
  uploadAnotherPhoto: string;
  reanalyzeWithNewHint: string;
  pasteAnotherHint: string;
  clearPhoto: string;
  exifDetected: string;
  exifToggleLabel: string;
  exifGpsLabel: string;
  optionalHintLabel: string;
  optionalHintPlaceholder: string;
  analyzeButton: string;
  analyzingButton: string;
  analyzingSteps: string[];
  sampleSectionTitle: string;
  sampleBadge: string;
  missingKeyBannerTitle: string;
  missingKeyBannerBody: string;
  openSettings: string;
  resultYear: string;
  resultArtist: string;
  resultCommission: string;
  unconfirmed: string;
  mottoLabel: string;
  categoryLabel: string;
  sectionLabel: string;
  awardLabel: string;
  neighborhoodLabel: string;
  confidenceLabel: string;
  summaryTitle: string;
  cluesTitle: string;
  alternativesTitle: string;
  sourcesTitle: string;
  lensMatchesTitle: string;
  referenceMatchesTitle: string;
  nearbyCommissionsTitle: string;
  verifyBanksTitle: string;
  specialistTag: string;
  groundedBadge: string;
  copyCard: string;
  copiedCard: string;
  newAnalysis: string;
  forceAiReanalyze: string;
  saveToArchiveTitle: string;
  saveToArchiveSubtitle: string;
  saveToArchiveButton: string;
  savedToArchiveDone: string;
  notFallaTitle: string;
  notFallaFallback: string;
  historyTitle: string;
  historyEmpty: string;
  historyClearAll: string;
  dbTitle: string;
  dbTabReferences: string;
  dbTabArchive: string;
  dbTabCatalog: string;
  dbSyncButton: string;
  dbSyncing: string;
  dbIndexWikimedia: string;
  dbIndexBocetos: string;
  dbReferencesEmpty: string;
  dbReferencesSearchPlaceholder: string;
  dbArchiveEmpty: string;
  dbCatalogSearchPlaceholder: string;
  dbCatalogEmpty: string;
  settingsTitle: string;
  settingsProvider: string;
  settingsGeminiDesc: string;
  settingsOpenAIDesc: string;
  settingsModel: string;
  settingsGrounding: string;
  settingsGroundingHelp: string;
  settingsSerpApiTitle: string;
  settingsSerpApiHelp: string;
  settingsSerpApiToggle: string;
  settingsApiKey: string;
  settingsApiKeyServerOk: string;
  settingsApiKeyPlaceholder: string;
  settingsApiKeyHelp: string;
  settingsExifDefault: string;
  settingsSave: string;
  settingsClose: string;
  categoryNames: Record<FallaCategory, string>;
  confidenceNames: Record<ConfidenceLevel, string>;
  certaintyLabels: Record<FieldCertainty, string>;
  matchSourceLabels: Record<MatchSource, string>;
  exampleNotice: string;
}

const ES: Translations = {
  appSubtitle: 'Identificador de Fallas de València',
  heroEyebrow: '100% gratuito · Rigor documental sin inventar datos',
  heroTitle: 'Sube una foto y descubre qué falla es',
  heroDescription:
    'Cruza tu archivo visual, bancos de fotos (Wikimedia Commons y bocetos oficiales de València), Google Lens en portales falleros y Gemini gratis. Si hay duda, te lo dice claramente.',
  database: 'Base de datos',
  history: 'Historial',
  settings: 'Ajustes IA',
  apiReady: 'IA lista',
  apiMissing: 'Configurar API',
  dropTitle: 'Arrastra aquí la foto de una falla',
  dropSubtitle: 'JPG, PNG o WEBP · Calcula firma visual local y EXIF automáticamente',
  chooseFile: 'Elegir archivo',
  takePhoto: 'Usar cámara',
  pasteHint: 'También puedes pegar una imagen con Ctrl+V',
  changePhoto: 'Cambiar foto',
  uploadAnotherPhoto: 'Subir otra foto',
  reanalyzeWithNewHint: 'Reanalizar con esta pista',
  pasteAnotherHint: 'También puedes arrastrar o pegar otra foto con Ctrl+V',
  clearPhoto: 'Quitar',
  exifDetected: 'Metadatos EXIF detectados',
  exifToggleLabel: 'Usar fecha y GPS EXIF (cruza con Open Data València)',
  exifGpsLabel: 'Ubicación GPS',
  optionalHintLabel: 'Pista opcional (si recuerdas algún detalle)',
  optionalHintPlaceholder: 'Ej. «Creo que era en Ruzafa», «años 2010», «falla infantil»…',
  analyzeButton: 'Identificar falla',
  analyzingButton: 'Analizando con rigor…',
  analyzingSteps: [
    'Buscando coincidencias en tu archivo visual y bancos de referencia (Wikimedia / Bocetos)…',
    'Contrastando en Google Lens (Cendra Digital, BDFallas, Fallas.com) y Open Data València…',
    'Verificando año, artista fallero y comisión sin inventar datos inciertos…',
  ],
  sampleSectionTitle: 'O explora una ficha de ejemplo',
  sampleBadge: 'Ficha de ejemplo',
  missingKeyBannerTitle: 'Añade tu clave gratuita de Gemini (sin tarjeta) para activar la IA visual',
  missingKeyBannerBody:
    'El catálogo oficial de València (Open Data), el banco de imágenes (Wikimedia Commons y bocetos) y tu archivo local ya funcionan gratis. Añade tu clave gratuita de Google AI Studio y opcionalmente SerpApi (Google Lens, 250/mes gratis) en Ajustes IA.',
  openSettings: 'Abrir Ajustes IA',
  resultYear: 'Año de plantà',
  resultArtist: 'Artista fallero',
  resultCommission: 'Comisión fallera',
  unconfirmed: 'Sin certeza',
  mottoLabel: 'Lema',
  categoryLabel: 'Modalidad',
  sectionLabel: 'Sección',
  awardLabel: 'Premio',
  neighborhoodLabel: 'Barrio / Zona',
  confidenceLabel: 'Fiabilidad',
  summaryTitle: 'Análisis del monumento',
  cluesTitle: 'Pistas visuales detectadas',
  alternativesTitle: 'Posibles candidatas / hipótesis sin certeza total',
  sourcesTitle: 'Fuentes contrastadas en la web',
  lensMatchesTitle: 'Páginas relacionadas con esta falla',
  referenceMatchesTitle: 'Coincidencias en bancos de imágenes locales (Wikimedia / Bocetos)',
  nearbyCommissionsTitle: 'Comisiones oficiales cercanas (Open Data València)',
  verifyBanksTitle: 'Contrastar en bancos falleros y Google Imágenes',
  specialistTag: 'Portal fallero',
  groundedBadge: 'Google Search',
  copyCard: 'Copiar ficha',
  copiedCard: 'Ficha copiada',
  newAnalysis: 'Analizar otra foto',
  forceAiReanalyze: 'Reanalizar con IA',
  saveToArchiveTitle: 'Guardar o corregir en mi base de datos local',
  saveToArchiveSubtitle:
    'Guarda esta ficha verificada en SQLite: la próxima vez que subas una foto de esta falla se reconocerá al instante y sin gastar API.',
  saveToArchiveButton: 'Guardar en mi archivo local',
  savedToArchiveDone: 'Guardada en tu base de datos local SQLite',
  notFallaTitle: 'Esta imagen no parece ser una falla',
  notFallaFallback:
    'No hemos reconocido un monumento fallero ni un ninot de las Fallas de València en esta fotografía.',
  historyTitle: 'Historial reciente',
  historyEmpty: 'Todavía no has identificado ninguna falla. Las consultas se guardan en este navegador.',
  historyClearAll: 'Vaciar historial',
  dbTitle: 'Base de datos gratuita (SQLite)',
  dbTabReferences: 'Banco de Imágenes',
  dbTabArchive: 'Mi Archivo',
  dbTabCatalog: 'Catálogo Oficial',
  dbSyncButton: 'Sincronizar Open Data',
  dbSyncing: 'Sincronizando…',
  dbIndexWikimedia: 'Indexar fotos Wikimedia (+120)',
  dbIndexBocetos: 'Indexar bocetos València (+200)',
  dbReferencesEmpty:
    'Pulsa uno de los botones superiores para indexar gratis fotografías reales de Falles de Wikimedia Commons (2005–2024) y bocetos oficiales del Ayuntamiento de València.',
  dbReferencesSearchPlaceholder: 'Buscar foto indexada por comisión, año, título…',
  dbArchiveEmpty:
    'Aún no has guardado ninguna falla verificada. Cuando analices una foto, pulsa «Guardar en mi archivo local» para construir tu propia base de datos de reconocimiento instantáneo.',
  dbCatalogSearchPlaceholder: 'Buscar comisión, artista, lema, sección o nº de censo…',
  dbCatalogEmpty: 'No se encontraron fallas con ese criterio.',
  settingsTitle: 'Ajustes de motores gratuitos e IA',
  settingsProvider: 'Motor de visión IA',
  settingsGeminiDesc: 'GRATIS (Google AI Studio, sin tarjeta) + búsqueda en Google.',
  settingsOpenAIDesc: 'Modelos GPT Vision (requiere saldo de pago por uso).',
  settingsModel: 'Modelo',
  settingsGrounding: 'Activar búsqueda web (Google Search)',
  settingsGroundingHelp:
    'Permite verificar comisiones, lemas y artistas reales en Cendra Digital, BDFallas, Fallas.com y prensa.',
  settingsSerpApiTitle: 'Búsqueda inversa en Google Imágenes / Lens · SerpApi (opcional)',
  settingsSerpApiHelp:
    'Plan gratuito de 250 búsquedas/mes sin tarjeta en serpapi.com. Prioriza automáticamente resultados de Cendra Digital, BDFallas, Fallas.com, Actualidad Fallera, Distrito Fallas, prensa y Flickr.',
  settingsSerpApiToggle: 'Usar Google Lens (SerpApi) cuando haya clave disponible',
  settingsApiKey: 'Clave API (opcional si ya está en .env)',
  settingsApiKeyServerOk: 'El servidor ya tiene una clave configurada en .env. Puedes dejar este campo vacío.',
  settingsApiKeyPlaceholder: 'Pega aquí tu API key…',
  settingsApiKeyHelp:
    'Se guarda solo en tu navegador y se envía por cabecera únicamente al analizar una foto.',
  settingsExifDefault: 'Usar metadatos EXIF (fecha y GPS) por defecto cuando la foto los incluya',
  settingsSave: 'Guardar ajustes',
  settingsClose: 'Cerrar',
  categoryNames: {
    grande: 'Falla Grande',
    infantil: 'Falla Infantil',
    desconocido: 'Sin determinar',
  },
  confidenceNames: {
    alta: 'Confianza alta',
    media: 'Confianza media',
    baja: 'Sin certeza suficiente',
  },
  certaintyLabels: {
    confirmado: 'Confirmado',
    probable: 'Posible · sin certeza',
    desconocido: 'No confirmado',
  },
  matchSourceLabels: {
    local_archive: 'Archivo visual local (0 API)',
    reference_catalog: 'Banco de imágenes local (0 API)',
    ai_with_lens: 'Google Lens + IA',
    ai_with_opendata: 'Open Data València GPS + IA',
    ai_vision: 'Visión IA',
    local_gps_only: 'Open Data València GPS (0 API)',
  },
  exampleNotice: 'Estás viendo una ficha de demostración. Sube una foto real para analizar tu propia falla.',
};

const VA: Translations = {
  appSubtitle: 'Identificador de Falles de València',
  heroEyebrow: '100% gratuït · Rigor documental sense inventar dades',
  heroTitle: 'Puja una foto i descobrix quina falla és',
  heroDescription:
    'Creua el teu arxiu visual, bancs de fotos (Wikimedia Commons i esbossos oficials de València), Google Lens en portals fallers i Gemini gratis. Si hi ha dubte, t’ho diu clarament.',
  database: 'Base de dades',
  history: 'Historial',
  settings: 'Ajustos IA',
  apiReady: 'IA preparada',
  apiMissing: 'Configurar API',
  dropTitle: 'Arrossega ací la foto d’una falla',
  dropSubtitle: 'JPG, PNG o WEBP · Calcula firma visual local i EXIF automàticament',
  chooseFile: 'Triar arxiu',
  takePhoto: 'Usar càmera',
  pasteHint: 'També pots apegar una imatge amb Ctrl+V',
  changePhoto: 'Canviar foto',
  uploadAnotherPhoto: 'Pujar altra foto',
  reanalyzeWithNewHint: 'Reanalitzar amb esta pista',
  pasteAnotherHint: 'També pots arrossegar o apegar altra foto amb Ctrl+V',
  clearPhoto: 'Llevar',
  exifDetected: 'Metadades EXIF detectades',
  exifToggleLabel: 'Usar data i GPS EXIF (creua amb Open Data València)',
  exifGpsLabel: 'Ubicació GPS',
  optionalHintLabel: 'Pista opcional (si recordes algun detall)',
  optionalHintPlaceholder: 'Ex. «Crec que era a Russafa», «anys 2010», «falla infantil»…',
  analyzeButton: 'Identificar falla',
  analyzingButton: 'Analitzant amb rigor…',
  analyzingSteps: [
    'Buscant coincidències al teu arxiu visual i bancs de referència (Wikimedia / Esbossos)…',
    'Contrastant en Google Lens (Cendra Digital, BDFallas, Fallas.com) i Open Data València…',
    'Verificant any, artista faller i comissió sense inventar dades incertes…',
  ],
  sampleSectionTitle: 'O explora una fitxa d’exemple',
  sampleBadge: 'Fitxa d’exemple',
  missingKeyBannerTitle: 'Afig la teua clau gratuïta de Gemini (sense targeta) per a activar la IA visual',
  missingKeyBannerBody:
    'El catàleg oficial de València (Open Data), el banc d’imatges (Wikimedia Commons i esbossos) i el teu arxiu local ja funcionen gratis. Afig la teua clau gratuïta de Google AI Studio i opcionalment SerpApi (Google Lens, 250/mes gratis) en Ajustos IA.',
  openSettings: 'Obrir Ajustos IA',
  resultYear: 'Any de plantà',
  resultArtist: 'Artista faller',
  resultCommission: 'Comissió fallera',
  unconfirmed: 'Sense certesa',
  mottoLabel: 'Lema',
  categoryLabel: 'Modalitat',
  sectionLabel: 'Secció',
  awardLabel: 'Premi',
  neighborhoodLabel: 'Barri / Zona',
  confidenceLabel: 'Fiabilitat',
  summaryTitle: 'Anàlisi del monument',
  cluesTitle: 'Pistes visuals detectades',
  alternativesTitle: 'Possibles candidates / hipòtesis sense certesa total',
  sourcesTitle: 'Fonts contrastades en la web',
  lensMatchesTitle: 'Pàgines relacionades amb esta falla',
  referenceMatchesTitle: 'Coincidències en bancs d’imatges locals (Wikimedia / Esbossos)',
  nearbyCommissionsTitle: 'Comissions oficials pròximes (Open Data València)',
  verifyBanksTitle: 'Contrastar en bancs fallers i Google Imàtgens',
  specialistTag: 'Portal faller',
  groundedBadge: 'Google Search',
  copyCard: 'Copiar fitxa',
  copiedCard: 'Fitxa copiada',
  newAnalysis: 'Analitzar altra foto',
  forceAiReanalyze: 'Reanalitzar amb IA',
  saveToArchiveTitle: 'Guardar o corregir en la meua base de dades local',
  saveToArchiveSubtitle:
    'Guarda esta fitxa verificada en SQLite: la pròxima vegada que puges una foto d’esta falla es reconeixerà a l’instant i sense gastar API.',
  saveToArchiveButton: 'Guardar al meu arxiu local',
  savedToArchiveDone: 'Guardada en la teua base de dades local SQLite',
  notFallaTitle: 'Esta imatge no pareix ser una falla',
  notFallaFallback:
    'No hem reconegut cap monument faller ni ninot de les Falles de València en esta fotografia.',
  historyTitle: 'Historial recent',
  historyEmpty: 'Encara no has identificat cap falla. Les consultes es guarden en este navegador.',
  historyClearAll: 'Buidar historial',
  dbTitle: 'Base de dades gratuïta (SQLite)',
  dbTabReferences: 'Banc d’Imatges',
  dbTabArchive: 'El meu Arxiu',
  dbTabCatalog: 'Catàleg Oficial',
  dbSyncButton: 'Sincronitzar Open Data',
  dbSyncing: 'Sincronitzant…',
  dbIndexWikimedia: 'Indexar fotos Wikimedia (+120)',
  dbIndexBocetos: 'Indexar esbossos València (+200)',
  dbReferencesEmpty:
    'Prem un dels botons superiors per a indexar gratis fotografies reals de Falles de Wikimedia Commons (2005–2024) i esbossos oficials de l’Ajuntament de València.',
  dbReferencesSearchPlaceholder: 'Buscar foto indexada per comissió, any, títol…',
  dbArchiveEmpty:
    'Encara no has guardat cap falla verificada. Quan analitzes una foto, prem «Guardar al meu arxiu local» per a construir la teua pròpia base de dades de reconeixement instantani.',
  dbCatalogSearchPlaceholder: 'Buscar comissió, artista, lema, secció o núm. de cens…',
  dbCatalogEmpty: 'No s’han trobat falles amb eixe criteri.',
  settingsTitle: 'Ajustos de motors gratuïts i IA',
  settingsProvider: 'Motor de visió IA',
  settingsGeminiDesc: 'GRATIS (Google AI Studio, sense targeta) + busca en Google.',
  settingsOpenAIDesc: 'Models GPT Vision (requerix saldo de pagament per ús).',
  settingsModel: 'Model',
  settingsGrounding: 'Activar busca web (Google Search)',
  settingsGroundingHelp:
    'Permet verificar comissions, lemes i artistes reals en Cendra Digital, BDFallas, Fallas.com i premsa.',
  settingsSerpApiTitle: 'Busca inversa en Google Imàtgens / Lens · SerpApi (opcional)',
  settingsSerpApiHelp:
    'Pla gratuït de 250 busques/mes sense targeta en serpapi.com. Prioritza automàticament resultats de Cendra Digital, BDFallas, Fallas.com, Actualidad Fallera, Distrito Fallas, premsa i Flickr.',
  settingsSerpApiToggle: 'Usar Google Lens (SerpApi) quan hi haja clau disponible',
  settingsApiKey: 'Clau API (opcional si ja està en .env)',
  settingsApiKeyServerOk: 'El servidor ja té una clau configurada en .env. Pots deixar este camp buit.',
  settingsApiKeyPlaceholder: 'Apega ací la teua API key…',
  settingsApiKeyHelp:
    'Es guarda només en el teu navegador i s’envia per capçalera únicament en analitzar una foto.',
  settingsExifDefault: 'Usar metadades EXIF (data i GPS) per defecte quan la foto les incloga',
  settingsSave: 'Guardar ajustos',
  settingsClose: 'Tancar',
  categoryNames: {
    grande: 'Falla Gran',
    infantil: 'Falla Infantil',
    desconocido: 'Sense determinar',
  },
  confidenceNames: {
    alta: 'Confiança alta',
    media: 'Confiança mitjana',
    baja: 'Sense certesa suficient',
  },
  certaintyLabels: {
    confirmado: 'Confirmat',
    probable: 'Possible · sense certesa',
    desconocido: 'No confirmat',
  },
  matchSourceLabels: {
    local_archive: 'Arxiu visual local (0 API)',
    reference_catalog: 'Banc d’imatges local (0 API)',
    ai_with_lens: 'Google Lens + IA',
    ai_with_opendata: 'Open Data València GPS + IA',
    ai_vision: 'Visió IA',
    local_gps_only: 'Open Data València GPS (0 API)',
  },
  exampleNotice: 'Estàs veient una fitxa de demostració. Puja una foto real per a analitzar la teua pròpia falla.',
};

export function getTranslations(language: Language): Translations {
  return language === 'va' ? VA : ES;
}
