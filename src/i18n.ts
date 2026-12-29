import type {
  ConfidenceLevel,
  FallaCategory,
  FieldCertainty,
  Language,
  MatchSource,
} from './types';

export interface LanguageOption {
  code: Language;
  shortLabel: string;
  nativeName: string;
  htmlLang: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'es', shortLabel: 'ES', nativeName: 'Español', htmlLang: 'es' },
  { code: 'va', shortLabel: 'VA', nativeName: 'Valencià', htmlLang: 'ca-valencia' },
  { code: 'en', shortLabel: 'EN', nativeName: 'English', htmlLang: 'en' },
  { code: 'fr', shortLabel: 'FR', nativeName: 'Français', htmlLang: 'fr' },
  { code: 'de', shortLabel: 'DE', nativeName: 'Deutsch', htmlLang: 'de' },
  { code: 'it', shortLabel: 'IT', nativeName: 'Italiano', htmlLang: 'it' },
];

export interface Translations {
  appName: string;
  pageTitle: string;
  languageLabel: string;
  heroTitle: string;
  heroDescription: string;
  database: string;
  history: string;
  settings: string;
  apiMissing: string;
  dropTitle: string;
  dropSubtitle: string;
  chooseFile: string;
  takePhoto: string;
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
  missingKeyBannerTitle: string;
  missingKeyBannerBody: string;
  openSettings: string;
  resultYear: string;
  resultArtist: string;
  resultCommission: string;
  unconfirmed: string;
  censusPrefix: string;
  mottoLabel: string;
  categoryLabel: string;
  sectionLabel: string;
  awardLabel: string;
  neighborhoodLabel: string;
  summaryTitle: string;
  cluesTitle: string;
  alternativesTitle: string;
  sourcesTitle: string;
  lensMatchesTitle: string;
  referenceMatchesTitle: string;
  nearbyCommissionsTitle: string;
  detailsToggle: string;
  specialistTag: string;
  copyCard: string;
  copiedCard: string;
  shareCard: string;
  newAnalysis: string;
  forceAiReanalyze: string;
  saveToArchiveTitle: string;
  saveToArchiveSubtitle: string;
  saveToArchiveButton: string;
  savedToArchiveDone: string;
  saveErrorFallback: string;
  notFallaTitle: string;
  notFallaFallback: string;
  historyTitle: string;
  historyEmpty: string;
  historyClearAll: string;
  deleteLabel: string;
  closeLabel: string;
  dbTitle: string;
  dbStatImages: string;
  dbStatRecords: string;
  dbTabReferences: string;
  dbTabArchive: string;
  dbTabCatalog: string;
  dbSyncButton: string;
  dbSyncing: string;
  dbLoading: string;
  dbLoadError: string;
  dbIndexingDefaultMsg: string;
  dbViewSource: string;
  dbViewSketch: string;
  dbHistoricalTitle: string;
  dbOfficialTitle: string;
  dbReferencesEmpty: string;
  dbReferencesSearchPlaceholder: string;
  dbArchiveEmpty: string;
  dbCatalogSearchPlaceholder: string;
  dbCatalogEmpty: string;
  settingsTitle: string;
  settingsGeminiTitle: string;
  settingsGeminiDesc: string;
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
  diagLens: string;
  diagLensNoMatches: string;
  diagLensSkipped: string;
  diagSearch: string;
  diagSearchOn: string;
  diagSearchOff: string;
  diagLocalBank: string;
  diagGps: string;
  diagNoGps: string;
  diagDetective: string;
  categoryNames: Record<FallaCategory, string>;
  confidenceNames: Record<ConfidenceLevel, string>;
  certaintyLabels: Record<FieldCertainty, string>;
  matchSourceLabels: Record<MatchSource, string>;
  exampleNotice: string;
  imageProcessError: string;
  serverConnectError: string;
  verifyTitle: string;
  verifySubtitle: string;
  verifyYourPhoto: string;
  verifyFoundPhoto: string;
  verifyYes: string;
  verifyNo: string;
  verifyOpenSource: string;
  verifyNoneTitle: string;
  verifyNoneBody: string;
  verifyKeepSearching: string;
  verifyWrongMatch: string;
  verifyNoMatchTitle: string;
  verifyNoMatchBody: string;
  galleryTitle: string;
  galleryLoading: string;
  sketchTag: string;
  errorHighDemand: string;
  errorRateLimit: string;
  errorInvalidApiKey: string;
  errorEmptyResponse: string;
  errorMissingApiKey: string;
  retryButton: string;
  aboutTrigger: string;
  aboutCreatedBy: string;
  aboutDesc: string;
  feedbackTitle: string;
  feedbackBug: string;
  feedbackSuggestion: string;
  feedbackPlaceholder: string;
  feedbackSend: string;
  feedbackSending: string;
  feedbackSent: string;
  feedbackError: string;
}

const ES: Translations = {
  appName: 'Identificador de Fallas',
  pageTitle: 'Identificador de Fallas · València',
  languageLabel: 'Idioma',
  heroTitle: 'Descubre qué falla es',
  heroDescription: 'Sube una foto y obtén el año, el artista fallero y la comisión.',
  database: 'Catálogo',
  history: 'Historial',
  settings: 'Ajustes',
  apiMissing: 'Configurar API',
  dropTitle: 'Arrastra una foto de una falla',
  dropSubtitle: 'JPG, PNG o WEBP · También puedes pegar con Ctrl+V',
  chooseFile: 'Elegir foto',
  takePhoto: 'Cámara',
  changePhoto: 'Cambiar',
  uploadAnotherPhoto: 'Subir otra foto',
  reanalyzeWithNewHint: 'Reanalizar',
  pasteAnotherHint: 'O pega otra foto con Ctrl+V',
  clearPhoto: 'Quitar',
  exifDetected: 'Datos de la foto',
  exifToggleLabel: 'Usar fecha y GPS de la foto',
  exifGpsLabel: 'GPS',
  optionalHintLabel: '¿Recuerdas algún detalle? (opcional)',
  optionalHintPlaceholder: 'Ej. Ruzafa, años 90, infantil…',
  analyzeButton: 'Identificar falla',
  analyzingButton: 'Identificando…',
  analyzingSteps: [
    'Buscando coincidencias visuales…',
    'Contrastando con archivos falleros…',
    'Verificando año, artista y comisión…',
  ],
  sampleSectionTitle: 'O prueba con un ejemplo',
  missingKeyBannerTitle: 'Falta la clave gratuita de Gemini',
  missingKeyBannerBody:
    'Añade tu clave de Google AI Studio en Ajustes para activar el reconocimiento visual.',
  openSettings: 'Abrir Ajustes',
  resultYear: 'Año',
  resultArtist: 'Artista fallero',
  resultCommission: 'Comisión fallera',
  unconfirmed: 'Sin confirmar',
  censusPrefix: 'Censo nº',
  mottoLabel: 'Lema',
  categoryLabel: 'Modalidad',
  sectionLabel: 'Sección',
  awardLabel: 'Premio',
  neighborhoodLabel: 'Barrio',
  summaryTitle: 'Resumen',
  cluesTitle: 'Pistas observadas',
  alternativesTitle: 'Posibles candidatas',
  sourcesTitle: 'Fuentes',
  lensMatchesTitle: 'Páginas relacionadas',
  referenceMatchesTitle: 'Imágenes similares en catálogo',
  nearbyCommissionsTitle: 'Comisiones cercanas por GPS',
  detailsToggle: 'Detalles del análisis',
  specialistTag: 'Portal fallero',
  copyCard: 'Copiar',
  copiedCard: 'Copiado',
  shareCard: 'Compartir',
  newAnalysis: 'Nueva foto',
  forceAiReanalyze: 'Reanalizar con IA',
  saveToArchiveTitle: 'Guardar o corregir ficha',
  saveToArchiveSubtitle: 'Guarda los datos verificados para reconocer esta falla al instante.',
  saveToArchiveButton: 'Guardar ficha',
  savedToArchiveDone: 'Ficha guardada en tu archivo',
  saveErrorFallback: 'No se pudo guardar en el archivo.',
  notFallaTitle: 'No parece ser una falla',
  notFallaFallback: 'No hemos reconocido un monumento fallero en esta fotografía.',
  historyTitle: 'Historial',
  historyEmpty: 'Aún no has analizado ninguna falla.',
  historyClearAll: 'Vaciar historial',
  deleteLabel: 'Eliminar',
  closeLabel: 'Cerrar',
  dbTitle: 'Catálogo de Fallas',
  dbStatImages: 'Imágenes',
  dbStatRecords: 'Fichas',
  dbTabReferences: 'Imágenes',
  dbTabArchive: 'Mi Archivo',
  dbTabCatalog: 'Catálogo',
  dbSyncButton: 'Actualizar',
  dbSyncing: 'Actualizando…',
  dbLoading: 'Cargando…',
  dbLoadError: 'No se pudo cargar el catálogo.',
  dbIndexingDefaultMsg: 'Indexando imágenes…',
  dbViewSource: 'Ver fuente',
  dbViewSketch: 'Ver boceto',
  dbHistoricalTitle: 'Histórico (1887–2026)',
  dbOfficialTitle: 'Open Data València',
  dbReferencesEmpty: 'Aún no hay imágenes indexadas.',
  dbReferencesSearchPlaceholder: 'Buscar por comisión, año o título…',
  dbArchiveEmpty: 'Aún no has guardado ninguna ficha verificada.',
  dbCatalogSearchPlaceholder: 'Buscar comisión, artista, lema o sección…',
  dbCatalogEmpty: 'No se encontraron resultados.',
  settingsTitle: 'Ajustes',
  settingsGeminiTitle: 'Google Gemini (gratuito)',
  settingsGeminiDesc: 'Google AI Studio sin tarjeta, con búsqueda web opcional.',
  settingsModel: 'Modelo',
  settingsGrounding: 'Búsqueda web (Google Search)',
  settingsGroundingHelp: 'Contrasta comisiones, lemas y artistas en internet.',
  settingsSerpApiTitle: 'Google Lens · SerpApi (opcional)',
  settingsSerpApiHelp: 'Plan gratuito de 250 búsquedas/mes en serpapi.com.',
  settingsSerpApiToggle: 'Usar Google Lens cuando haya clave',
  settingsApiKey: 'Clave API (opcional si el servidor ya tiene una)',
  settingsApiKeyServerOk: 'Configurada en el servidor. Puedes dejarlo vacío.',
  settingsApiKeyPlaceholder: 'Pega aquí tu API key…',
  settingsApiKeyHelp: 'Se guarda solo en tu navegador.',
  settingsExifDefault: 'Usar fecha y GPS de la foto por defecto',
  settingsSave: 'Guardar',
  settingsClose: 'Cerrar',
  diagLens: 'Google Lens',
  diagLensNoMatches: 'sin resultados',
  diagLensSkipped: 'no usado',
  diagSearch: 'Google Search',
  diagSearchOn: 'activo',
  diagSearchOff: 'inactivo',
  diagLocalBank: 'Catálogo local',
  diagGps: 'GPS',
  diagNoGps: 'sin GPS',
  diagDetective: 'Búsqueda por motivo',
  categoryNames: {
    grande: 'Falla Grande',
    infantil: 'Falla Infantil',
    desconocido: 'Sin determinar',
  },
  confidenceNames: {
    alta: 'Alta fiabilidad',
    media: 'Fiabilidad media',
    baja: 'Sin certeza',
  },
  certaintyLabels: {
    confirmado: 'Confirmado',
    probable: 'Posible',
    desconocido: 'Sin confirmar',
  },
  matchSourceLabels: {
    local_archive: 'Archivo local',
    reference_catalog: 'Catálogo visual',
    ai_with_lens: 'Google Lens + IA',
    ai_with_opendata: 'GPS + IA',
    ai_vision: 'Visión IA',
    local_gps_only: 'GPS Open Data',
  },
  exampleNotice: 'Ficha de ejemplo · Sube una foto real para analizar tu propia falla.',
  imageProcessError: 'No se pudo procesar la imagen seleccionada.',
  serverConnectError: 'Error al conectar con el servidor.',
  verifyTitle: '¿Es esta falla?',
  verifySubtitle: 'Compara tu foto con la falla encontrada antes de ver los datos.',
  verifyYourPhoto: 'Tu foto',
  verifyFoundPhoto: 'Falla encontrada',
  verifyYes: 'Sí, es esta falla',
  verifyNo: 'No es esta',
  verifyOpenSource: 'Ver fuente',
  verifyNoneTitle: 'Ninguna coincide',
  verifyNoneBody:
    'Podemos seguir buscando descartando las anteriores. Si recuerdas el barrio, la década o si era infantil, añádelo como pista.',
  verifyKeepSearching: 'Seguir buscando',
  verifyWrongMatch: '¿No era esta?',
  verifyNoMatchTitle: 'No hemos encontrado esta falla',
  verifyNoMatchBody:
    'No hay ninguna foto coincidente para confirmar este monumento con seguridad. Prueba añadiendo una pista (barrio, año aproximado o modalidad).',
  galleryTitle: 'Fotos de esta falla',
  galleryLoading: 'Buscando más fotos…',
  sketchTag: 'Boceto',
  errorHighDemand:
    'El servicio de IA está teniendo mucha demanda en este momento. Es temporal; inténtalo de nuevo en unos segundos.',
  errorRateLimit:
    'Se ha alcanzado el límite temporal de peticiones. Espera unos segundos e inténtalo de nuevo.',
  errorInvalidApiKey:
    'La clave API de Gemini no es válida o no tiene permisos. Revísala en Ajustes.',
  errorEmptyResponse:
    'No se pudo obtener un análisis para esta imagen. Prueba de nuevo o con otra foto.',
  errorMissingApiKey:
    'Falta configurar la clave API de Gemini en Ajustes para analizar imágenes.',
  retryButton: 'Volver a intentarlo',
  aboutTrigger: 'pacotato · Acerca de',
  aboutCreatedBy: 'Creado por',
  aboutDesc:
    'Identificador gratuito de monumentos de las Fallas de València con Open Data, Wikimedia Commons, búsqueda visual e inteligencia artificial.',
  feedbackTitle: 'Bugs y sugerencias',
  feedbackBug: 'Bug',
  feedbackSuggestion: 'Sugerencia',
  feedbackPlaceholder: 'Cuéntanos qué mejorarías o si encontraste algún fallo…',
  feedbackSend: 'Enviar',
  feedbackSending: 'Enviando…',
  feedbackSent: '¡Gracias! Mensaje enviado correctamente.',
  feedbackError: 'No se pudo enviar. Inténtalo de nuevo.',
};

const VA: Translations = {
  appName: 'Identificador de Fallas',
  pageTitle: 'Identificador de Fallas · València',
  languageLabel: 'Idioma',
  heroTitle: 'Descobrix quina falla és',
  heroDescription: 'Puja una foto i obtín l’any, l’artista faller i la comissió.',
  database: 'Catàleg',
  history: 'Historial',
  settings: 'Ajustos',
  apiMissing: 'Configurar API',
  dropTitle: 'Arrossega una foto d’una falla',
  dropSubtitle: 'JPG, PNG o WEBP · També pots apegar amb Ctrl+V',
  chooseFile: 'Triar foto',
  takePhoto: 'Càmera',
  changePhoto: 'Canviar',
  uploadAnotherPhoto: 'Pujar altra foto',
  reanalyzeWithNewHint: 'Reanalitzar',
  pasteAnotherHint: 'O apega altra foto amb Ctrl+V',
  clearPhoto: 'Llevar',
  exifDetected: 'Dades de la foto',
  exifToggleLabel: 'Usar data i GPS de la foto',
  exifGpsLabel: 'GPS',
  optionalHintLabel: 'Recordes algun detall? (opcional)',
  optionalHintPlaceholder: 'Ex. Russafa, anys 90, infantil…',
  analyzeButton: 'Identificar falla',
  analyzingButton: 'Identificant…',
  analyzingSteps: [
    'Buscant coincidències visuals…',
    'Contrastant amb arxius fallers…',
    'Verificant any, artista i comissió…',
  ],
  sampleSectionTitle: 'O prova amb un exemple',
  missingKeyBannerTitle: 'Falta la clau gratuïta de Gemini',
  missingKeyBannerBody:
    'Afig la teua clau de Google AI Studio en Ajustos per a activar el reconeixement visual.',
  openSettings: 'Obrir Ajustos',
  resultYear: 'Any',
  resultArtist: 'Artista faller',
  resultCommission: 'Comissió fallera',
  unconfirmed: 'Sense confirmar',
  censusPrefix: 'Cens núm.',
  mottoLabel: 'Lema',
  categoryLabel: 'Modalitat',
  sectionLabel: 'Secció',
  awardLabel: 'Premi',
  neighborhoodLabel: 'Barri',
  summaryTitle: 'Resum',
  cluesTitle: 'Pistes observades',
  alternativesTitle: 'Possibles candidates',
  sourcesTitle: 'Fonts',
  lensMatchesTitle: 'Pàgines relacionades',
  referenceMatchesTitle: 'Imatges similars al catàleg',
  nearbyCommissionsTitle: 'Comissions pròximes per GPS',
  detailsToggle: 'Detalls de l’anàlisi',
  specialistTag: 'Portal faller',
  copyCard: 'Copiar',
  copiedCard: 'Copiat',
  shareCard: 'Compartir',
  newAnalysis: 'Nova foto',
  forceAiReanalyze: 'Reanalitzar amb IA',
  saveToArchiveTitle: 'Guardar o corregir fitxa',
  saveToArchiveSubtitle: 'Guarda les dades verificades per a reconéixer esta falla a l’instant.',
  saveToArchiveButton: 'Guardar fitxa',
  savedToArchiveDone: 'Fitxa guardada al teu arxiu',
  saveErrorFallback: 'No s’ha pogut guardar a l’arxiu.',
  notFallaTitle: 'No pareix ser una falla',
  notFallaFallback: 'No hem reconegut cap monument faller en esta fotografia.',
  historyTitle: 'Historial',
  historyEmpty: 'Encara no has analitzat cap falla.',
  historyClearAll: 'Buidar historial',
  deleteLabel: 'Eliminar',
  closeLabel: 'Tancar',
  dbTitle: 'Catàleg de Falles',
  dbStatImages: 'Imatges',
  dbStatRecords: 'Fitxes',
  dbTabReferences: 'Imatges',
  dbTabArchive: 'El meu Arxiu',
  dbTabCatalog: 'Catàleg',
  dbSyncButton: 'Actualitzar',
  dbSyncing: 'Actualitzant…',
  dbLoading: 'Carregant…',
  dbLoadError: 'No s’ha pogut carregar el catàleg.',
  dbIndexingDefaultMsg: 'Indexant imatges…',
  dbViewSource: 'Vore font',
  dbViewSketch: 'Vore esbós',
  dbHistoricalTitle: 'Històric (1887–2026)',
  dbOfficialTitle: 'Open Data València',
  dbReferencesEmpty: 'Encara no hi ha imatges indexades.',
  dbReferencesSearchPlaceholder: 'Buscar per comissió, any o títol…',
  dbArchiveEmpty: 'Encara no has guardat cap fitxa verificada.',
  dbCatalogSearchPlaceholder: 'Buscar comissió, artista, lema o secció…',
  dbCatalogEmpty: 'No s’han trobat resultats.',
  settingsTitle: 'Ajustos',
  settingsGeminiTitle: 'Google Gemini (gratuït)',
  settingsGeminiDesc: 'Google AI Studio sense targeta, amb busca web opcional.',
  settingsModel: 'Model',
  settingsGrounding: 'Busca web (Google Search)',
  settingsGroundingHelp: 'Contrasta comissions, lemes i artistes en internet.',
  settingsSerpApiTitle: 'Google Lens · SerpApi (opcional)',
  settingsSerpApiHelp: 'Pla gratuït de 250 busques/mes en serpapi.com.',
  settingsSerpApiToggle: 'Usar Google Lens quan hi haja clau',
  settingsApiKey: 'Clau API (opcional si el servidor ja en té una)',
  settingsApiKeyServerOk: 'Configurada al servidor. Pots deixar-ho buit.',
  settingsApiKeyPlaceholder: 'Apega ací la teua API key…',
  settingsApiKeyHelp: 'Es guarda només en el teu navegador.',
  settingsExifDefault: 'Usar data i GPS de la foto per defecte',
  settingsSave: 'Guardar',
  settingsClose: 'Tancar',
  diagLens: 'Google Lens',
  diagLensNoMatches: 'sense resultats',
  diagLensSkipped: 'no usat',
  diagSearch: 'Google Search',
  diagSearchOn: 'actiu',
  diagSearchOff: 'inactiu',
  diagLocalBank: 'Catàleg local',
  diagGps: 'GPS',
  diagNoGps: 'sense GPS',
  diagDetective: 'Busca per motiu',
  categoryNames: {
    grande: 'Falla Gran',
    infantil: 'Falla Infantil',
    desconocido: 'Sense determinar',
  },
  confidenceNames: {
    alta: 'Alta fiabilitat',
    media: 'Fiabilitat mitjana',
    baja: 'Sense certesa',
  },
  certaintyLabels: {
    confirmado: 'Confirmat',
    probable: 'Possible',
    desconocido: 'Sense confirmar',
  },
  matchSourceLabels: {
    local_archive: 'Arxiu local',
    reference_catalog: 'Catàleg visual',
    ai_with_lens: 'Google Lens + IA',
    ai_with_opendata: 'GPS + IA',
    ai_vision: 'Visió IA',
    local_gps_only: 'GPS Open Data',
  },
  exampleNotice: 'Fitxa d’exemple · Puja una foto real per a analitzar la teua pròpia falla.',
  imageProcessError: 'No s’ha pogut processar la imatge seleccionada.',
  serverConnectError: 'Error en connectar amb el servidor.',
  verifyTitle: 'És esta falla?',
  verifySubtitle: 'Compara la teua foto amb la falla trobada abans de vore les dades.',
  verifyYourPhoto: 'La teua foto',
  verifyFoundPhoto: 'Falla trobada',
  verifyYes: 'Sí, és esta falla',
  verifyNo: 'No és esta',
  verifyOpenSource: 'Vore font',
  verifyNoneTitle: 'Cap coincidix',
  verifyNoneBody:
    'Podem continuar buscant descartant les anteriors. Si recordes el barri, la dècada o si era infantil, afig-ho com a pista.',
  verifyKeepSearching: 'Continuar buscant',
  verifyWrongMatch: 'No era esta?',
  verifyNoMatchTitle: 'No hem trobat esta falla',
  verifyNoMatchBody:
    'No hi ha cap foto coincident per a confirmar este monument amb seguretat. Prova afegint una pista (barri, any aproximat o modalitat).',
  galleryTitle: 'Fotos d’esta falla',
  galleryLoading: 'Buscant més fotos…',
  sketchTag: 'Esbós',
  errorHighDemand:
    'El servici d’IA té molta demanda en este moment. És temporal; torna-ho a intentar en uns segons.',
  errorRateLimit:
    'S’ha arribat al límit temporal de peticions. Espera uns segons i torna-ho a provar.',
  errorInvalidApiKey:
    'La clau API de Gemini no és vàlida o no té permisos. Revisa-la en Ajustos.',
  errorEmptyResponse:
    'No s’ha pogut obtindre una anàlisi per a esta imatge. Prova de nou o amb una altra foto.',
  errorMissingApiKey:
    'Falta configurar la clau API de Gemini en Ajustos per a analitzar imatges.',
  retryButton: 'Tornar a intentar-ho',
  aboutTrigger: 'pacotato · Quant a',
  aboutCreatedBy: 'Creat per',
  aboutDesc:
    'Identificador gratuït de monuments de les Falles de València amb Open Data, Wikimedia Commons, cerca visual i intel·ligència artificial.',
  feedbackTitle: 'Bugs i suggeriments',
  feedbackBug: 'Bug',
  feedbackSuggestion: 'Suggeriment',
  feedbackPlaceholder: 'Conta’ns què milloraries o si has trobat algun error…',
  feedbackSend: 'Enviar',
  feedbackSending: 'Enviant…',
  feedbackSent: 'Gràcies! Missatge enviat correctament.',
  feedbackError: 'No s’ha pogut enviar. Torna-ho a intentar.',
};

const EN: Translations = {
  appName: 'Identificador de Fallas',
  pageTitle: 'Identificador de Fallas · València',
  languageLabel: 'Language',
  heroTitle: 'Identify any València Falla',
  heroDescription: 'Upload a photo to discover the year, artist, and fallera commission.',
  database: 'Catalog',
  history: 'History',
  settings: 'Settings',
  apiMissing: 'Configure API',
  dropTitle: 'Drop a falla photo here',
  dropSubtitle: 'JPG, PNG or WEBP · You can also paste with Ctrl+V',
  chooseFile: 'Choose photo',
  takePhoto: 'Camera',
  changePhoto: 'Change',
  uploadAnotherPhoto: 'Upload another photo',
  reanalyzeWithNewHint: 'Re-analyze',
  pasteAnotherHint: 'Or paste another photo with Ctrl+V',
  clearPhoto: 'Remove',
  exifDetected: 'Photo metadata',
  exifToggleLabel: 'Use photo date and GPS',
  exifGpsLabel: 'GPS',
  optionalHintLabel: 'Remember any detail? (optional)',
  optionalHintPlaceholder: 'e.g. Ruzafa, 1990s, children’s falla…',
  analyzeButton: 'Identify falla',
  analyzingButton: 'Identifying…',
  analyzingSteps: [
    'Searching visual matches…',
    'Cross-checking Fallas archives…',
    'Verifying year, artist, and commission…',
  ],
  sampleSectionTitle: 'Or try an example',
  missingKeyBannerTitle: 'Free Gemini API key needed',
  missingKeyBannerBody:
    'Add your free Google AI Studio key in Settings to enable visual identification.',
  openSettings: 'Open Settings',
  resultYear: 'Year',
  resultArtist: 'Falla artist',
  resultCommission: 'Commission',
  unconfirmed: 'Unconfirmed',
  censusPrefix: 'Census #',
  mottoLabel: 'Motto',
  categoryLabel: 'Category',
  sectionLabel: 'Section',
  awardLabel: 'Award',
  neighborhoodLabel: 'District',
  summaryTitle: 'Summary',
  cluesTitle: 'Visual clues',
  alternativesTitle: 'Possible candidates',
  sourcesTitle: 'Sources',
  lensMatchesTitle: 'Related pages',
  referenceMatchesTitle: 'Similar catalog images',
  nearbyCommissionsTitle: 'Nearby commissions (GPS)',
  detailsToggle: 'Analysis details',
  specialistTag: 'Fallas portal',
  copyCard: 'Copy',
  copiedCard: 'Copied',
  shareCard: 'Share',
  newAnalysis: 'New photo',
  forceAiReanalyze: 'Re-analyze with AI',
  saveToArchiveTitle: 'Save or correct record',
  saveToArchiveSubtitle: 'Store verified details to recognize this falla instantly next time.',
  saveToArchiveButton: 'Save record',
  savedToArchiveDone: 'Saved to your local archive',
  saveErrorFallback: 'Could not save to archive.',
  notFallaTitle: 'Not a falla monument',
  notFallaFallback: 'We did not recognize a València Fallas monument in this photo.',
  historyTitle: 'History',
  historyEmpty: 'No fallas analyzed yet.',
  historyClearAll: 'Clear history',
  deleteLabel: 'Delete',
  closeLabel: 'Close',
  dbTitle: 'Fallas Catalog',
  dbStatImages: 'Images',
  dbStatRecords: 'Records',
  dbTabReferences: 'Images',
  dbTabArchive: 'My Archive',
  dbTabCatalog: 'Catalog',
  dbSyncButton: 'Refresh',
  dbSyncing: 'Refreshing…',
  dbLoading: 'Loading…',
  dbLoadError: 'Could not load catalog.',
  dbIndexingDefaultMsg: 'Indexing images…',
  dbViewSource: 'View source',
  dbViewSketch: 'View sketch',
  dbHistoricalTitle: 'Historical (1887–2026)',
  dbOfficialTitle: 'Open Data València',
  dbReferencesEmpty: 'No indexed images yet.',
  dbReferencesSearchPlaceholder: 'Search by commission, year, or title…',
  dbArchiveEmpty: 'No verified records saved yet.',
  dbCatalogSearchPlaceholder: 'Search commission, artist, motto, or section…',
  dbCatalogEmpty: 'No results found.',
  settingsTitle: 'Settings',
  settingsGeminiTitle: 'Google Gemini (free)',
  settingsGeminiDesc: 'Google AI Studio free tier with optional web search.',
  settingsModel: 'Model',
  settingsGrounding: 'Web search (Google Search)',
  settingsGroundingHelp: 'Cross-checks commissions, mottos, and artists online.',
  settingsSerpApiTitle: 'Google Lens · SerpApi (optional)',
  settingsSerpApiHelp: 'Free 250 searches/month plan at serpapi.com.',
  settingsSerpApiToggle: 'Use Google Lens when key is available',
  settingsApiKey: 'API Key (optional if already set on server)',
  settingsApiKeyServerOk: 'Configured on server. You can leave this empty.',
  settingsApiKeyPlaceholder: 'Paste your API key here…',
  settingsApiKeyHelp: 'Stored only in your browser.',
  settingsExifDefault: 'Use photo date and GPS by default',
  settingsSave: 'Save',
  settingsClose: 'Close',
  diagLens: 'Google Lens',
  diagLensNoMatches: 'no matches',
  diagLensSkipped: 'not used',
  diagSearch: 'Google Search',
  diagSearchOn: 'active',
  diagSearchOff: 'inactive',
  diagLocalBank: 'Local catalog',
  diagGps: 'GPS',
  diagNoGps: 'no GPS',
  diagDetective: 'Motif lookup',
  categoryNames: {
    grande: 'Main Falla',
    infantil: 'Children’s Falla',
    desconocido: 'Undetermined',
  },
  confidenceNames: {
    alta: 'High confidence',
    media: 'Medium confidence',
    baja: 'Uncertain',
  },
  certaintyLabels: {
    confirmado: 'Confirmed',
    probable: 'Likely',
    desconocido: 'Unconfirmed',
  },
  matchSourceLabels: {
    local_archive: 'Local archive',
    reference_catalog: 'Visual catalog',
    ai_with_lens: 'Google Lens + AI',
    ai_with_opendata: 'GPS + AI',
    ai_vision: 'AI Vision',
    local_gps_only: 'GPS Open Data',
  },
  exampleNotice: 'Sample card · Upload a real photo to identify your own falla.',
  imageProcessError: 'Could not process the selected image.',
  serverConnectError: 'Could not connect to the server.',
  verifyTitle: 'Is this the falla?',
  verifySubtitle: 'Compare your photo with the matched falla before viewing its details.',
  verifyYourPhoto: 'Your photo',
  verifyFoundPhoto: 'Matched falla',
  verifyYes: 'Yes, that’s it',
  verifyNo: 'No, different falla',
  verifyOpenSource: 'View source',
  verifyNoneTitle: 'None of these match',
  verifyNoneBody:
    'We can keep searching while excluding the rejected ones. Adding a hint (district, decade, or category) helps narrow it down.',
  verifyKeepSearching: 'Keep searching',
  verifyWrongMatch: 'Wrong falla?',
  verifyNoMatchTitle: 'No matching falla found',
  verifyNoMatchBody:
    'We couldn’t find a matching photo to confirm this monument reliably. Try adding a hint (district, approximate year, or category).',
  galleryTitle: 'Photos of this falla',
  galleryLoading: 'Loading more photos…',
  sketchTag: 'Sketch',
  errorHighDemand:
    'The AI service is currently experiencing high demand. This is temporary—please try again in a few seconds.',
  errorRateLimit:
    'The temporary request limit has been reached. Please wait a few seconds and try again.',
  errorInvalidApiKey:
    'The Gemini API key is invalid or lacks permissions. Please check it in Settings.',
  errorEmptyResponse:
    'Could not get an analysis for this image. Please try again or upload another photo.',
  errorMissingApiKey:
    'Please configure a Gemini API key in Settings to analyze photos.',
  retryButton: 'Try again',
  aboutTrigger: 'pacotato · About',
  aboutCreatedBy: 'Created by',
  aboutDesc:
    'Free València Fallas monument identifier powered by Open Data, Wikimedia Commons, visual search, and AI.',
  feedbackTitle: 'Bugs & suggestions',
  feedbackBug: 'Bug',
  feedbackSuggestion: 'Suggestion',
  feedbackPlaceholder: 'Tell us what we could improve or if you found a bug…',
  feedbackSend: 'Send',
  feedbackSending: 'Sending…',
  feedbackSent: 'Thanks! Message sent successfully.',
  feedbackError: 'Could not send message. Please try again.',
};

const FR: Translations = {
  appName: 'Identificador de Fallas',
  pageTitle: 'Identificador de Fallas · València',
  languageLabel: 'Langue',
  heroTitle: 'Identifiez n’importe quelle falla',
  heroDescription: 'Importez une photo pour connaître l’année, l’artiste et la commission.',
  database: 'Catalogue',
  history: 'Historique',
  settings: 'Réglages',
  apiMissing: 'Configurer API',
  dropTitle: 'Glissez une photo de falla ici',
  dropSubtitle: 'JPG, PNG ou WEBP · Vous pouvez aussi coller avec Ctrl+V',
  chooseFile: 'Choisir une photo',
  takePhoto: 'Caméra',
  changePhoto: 'Changer',
  uploadAnotherPhoto: 'Autre photo',
  reanalyzeWithNewHint: 'Réanalyser',
  pasteAnotherHint: 'Ou collez une autre photo avec Ctrl+V',
  clearPhoto: 'Retirer',
  exifDetected: 'Métadonnées photo',
  exifToggleLabel: 'Utiliser la date et le GPS de la photo',
  exifGpsLabel: 'GPS',
  optionalHintLabel: 'Un indice à partager ? (facultatif)',
  optionalHintPlaceholder: 'Ex. Ruzafa, années 90, falla infantil…',
  analyzeButton: 'Identifier la falla',
  analyzingButton: 'Identification…',
  analyzingSteps: [
    'Recherche de correspondances visuelles…',
    'Recoupement avec les archives falleras…',
    'Vérification de l’année, l’artiste et la commission…',
  ],
  sampleSectionTitle: 'Ou essayez un exemple',
  missingKeyBannerTitle: 'Clé gratuite Gemini requise',
  missingKeyBannerBody:
    'Ajoutez votre clé Google AI Studio dans Réglages pour activer l’analyse visuelle.',
  openSettings: 'Ouvrir Réglages',
  resultYear: 'Année',
  resultArtist: 'Artiste fallero',
  resultCommission: 'Commission',
  unconfirmed: 'Non confirmé',
  censusPrefix: 'Recensement n°',
  mottoLabel: 'Devise',
  categoryLabel: 'Catégorie',
  sectionLabel: 'Section',
  awardLabel: 'Prix',
  neighborhoodLabel: 'Quartier',
  summaryTitle: 'Résumé',
  cluesTitle: 'Indices visuels',
  alternativesTitle: 'Pistes possibles',
  sourcesTitle: 'Sources',
  lensMatchesTitle: 'Pages associées',
  referenceMatchesTitle: 'Images similaires du catalogue',
  nearbyCommissionsTitle: 'Commissions proches (GPS)',
  detailsToggle: 'Détails de l’analyse',
  specialistTag: 'Portail fallero',
  copyCard: 'Copier',
  copiedCard: 'Copié',
  shareCard: 'Partager',
  newAnalysis: 'Nouvelle photo',
  forceAiReanalyze: 'Réanalyser avec l’IA',
  saveToArchiveTitle: 'Enregistrer ou corriger',
  saveToArchiveSubtitle: 'Enregistrez cette fiche pour reconnaître cette falla instantanément.',
  saveToArchiveButton: 'Enregistrer',
  savedToArchiveDone: 'Fiche enregistrée dans votre archive',
  saveErrorFallback: 'Impossible d’enregistrer dans l’archive.',
  notFallaTitle: 'Ce ne semble pas être une falla',
  notFallaFallback: 'Aucun monument des Fallas de València n’a été reconnu sur cette photo.',
  historyTitle: 'Historique',
  historyEmpty: 'Aucune falla analysée pour le moment.',
  historyClearAll: 'Vider l’historique',
  deleteLabel: 'Supprimer',
  closeLabel: 'Fermer',
  dbTitle: 'Catalogue des Fallas',
  dbStatImages: 'Images',
  dbStatRecords: 'Fiches',
  dbTabReferences: 'Images',
  dbTabArchive: 'Mon Archive',
  dbTabCatalog: 'Catalogue',
  dbSyncButton: 'Actualiser',
  dbSyncing: 'Actualisation…',
  dbLoading: 'Chargement…',
  dbLoadError: 'Impossible de charger le catalogue.',
  dbIndexingDefaultMsg: 'Indexation des images…',
  dbViewSource: 'Voir la source',
  dbViewSketch: 'Voir l’esquisse',
  dbHistoricalTitle: 'Historique (1887–2026)',
  dbOfficialTitle: 'Open Data València',
  dbReferencesEmpty: 'Aucune image indexée pour le moment.',
  dbReferencesSearchPlaceholder: 'Rechercher par commission, année ou titre…',
  dbArchiveEmpty: 'Aucune fiche vérifiée enregistrée.',
  dbCatalogSearchPlaceholder: 'Rechercher commission, artiste, devise ou section…',
  dbCatalogEmpty: 'Aucun résultat trouvé.',
  settingsTitle: 'Réglages',
  settingsGeminiTitle: 'Google Gemini (gratuit)',
  settingsGeminiDesc: 'Google AI Studio gratuit avec recherche web facultative.',
  settingsModel: 'Modèle',
  settingsGrounding: 'Recherche web (Google Search)',
  settingsGroundingHelp: 'Vérifie les commissions, devises et artistes en ligne.',
  settingsSerpApiTitle: 'Google Lens · SerpApi (facultatif)',
  settingsSerpApiHelp: 'Offre gratuite de 250 recherches/mois sur serpapi.com.',
  settingsSerpApiToggle: 'Utiliser Google Lens si une clé est disponible',
  settingsApiKey: 'Clé API (facultative si configurée sur le serveur)',
  settingsApiKeyServerOk: 'Configurée sur le serveur. Vous pouvez laisser vide.',
  settingsApiKeyPlaceholder: 'Collez votre clé API ici…',
  settingsApiKeyHelp: 'Enregistrée uniquement dans votre navigateur.',
  settingsExifDefault: 'Utiliser la date et le GPS de la photo par défaut',
  settingsSave: 'Enregistrer',
  settingsClose: 'Fermer',
  diagLens: 'Google Lens',
  diagLensNoMatches: 'aucun résultat',
  diagLensSkipped: 'non utilisé',
  diagSearch: 'Google Search',
  diagSearchOn: 'actif',
  diagSearchOff: 'inactif',
  diagLocalBank: 'Catalogue local',
  diagGps: 'GPS',
  diagNoGps: 'sans GPS',
  diagDetective: 'Recherche par motif',
  categoryNames: {
    grande: 'Grande Falla',
    infantil: 'Falla Infantil',
    desconocido: 'Indéterminé',
  },
  confidenceNames: {
    alta: 'Haute fiabilité',
    media: 'Fiabilité moyenne',
    baja: 'Incertain',
  },
  certaintyLabels: {
    confirmado: 'Confirmé',
    probable: 'Probable',
    desconocido: 'Non confirmé',
  },
  matchSourceLabels: {
    local_archive: 'Archive locale',
    reference_catalog: 'Catalogue visuel',
    ai_with_lens: 'Google Lens + IA',
    ai_with_opendata: 'GPS + IA',
    ai_vision: 'Vision IA',
    local_gps_only: 'GPS Open Data',
  },
  exampleNotice: 'Fiche d’exemple · Importez une vraie photo pour analyser votre falla.',
  imageProcessError: 'Impossible de traiter l’image sélectionnée.',
  serverConnectError: 'Erreur de connexion au serveur.',
  verifyTitle: 'Est-ce cette falla ?',
  verifySubtitle: 'Comparez votre photo avec la falla trouvée avant d’afficher la fiche.',
  verifyYourPhoto: 'Votre photo',
  verifyFoundPhoto: 'Falla trouvée',
  verifyYes: 'Oui, c’est celle-ci',
  verifyNo: 'Non, ce n’est pas celle-ci',
  verifyOpenSource: 'Voir la source',
  verifyNoneTitle: 'Aucune ne correspond',
  verifyNoneBody:
    'Nous pouvons poursuivre la recherche en écartant ces pistes. Ajoutez un indice (quartier, décennie ou catégorie) si vous en avez un.',
  verifyKeepSearching: 'Continuer la recherche',
  verifyWrongMatch: 'Ce n’était pas celle-ci ?',
  verifyNoMatchTitle: 'Aucune falla correspondante trouvée',
  verifyNoMatchBody:
    'Aucune photo correspondante n’a permis de confirmer ce monument avec fiabilité. Essayez en ajoutant un indice (quartier, année ou catégorie).',
  galleryTitle: 'Photos de cette falla',
  galleryLoading: 'Recherche d’autres photos…',
  sketchTag: 'Esquisse',
  errorHighDemand:
    'Le service d’IA connaît actuellement une forte demande. C’est temporaire, veuillez réessayer dans quelques secondes.',
  errorRateLimit:
    'La limite temporaire de requêtes a été atteinte. Veuillez patienter quelques secondes et réessayer.',
  errorInvalidApiKey:
    'La clé API Gemini n’est pas valide ou manque d’autorisations. Vérifiez-la dans Réglages.',
  errorEmptyResponse:
    'Impossible d’obtenir une analyse pour cette image. Réessayez ou importez une autre photo.',
  errorMissingApiKey:
    'Veuillez configurer une clé API Gemini dans Réglages pour analyser les photos.',
  retryButton: 'Réessayer',
  aboutTrigger: 'pacotato · À propos',
  aboutCreatedBy: 'Créé par',
  aboutDesc:
    'Identificateur gratuit de monuments des Fallas de València avec Open Data, Wikimedia Commons, recherche visuelle et IA.',
  feedbackTitle: 'Bugs et suggestions',
  feedbackBug: 'Bug',
  feedbackSuggestion: 'Suggestion',
  feedbackPlaceholder: 'Dites-nous ce que vous amélioreriez ou si vous avez trouvé un bug…',
  feedbackSend: 'Envoyer',
  feedbackSending: 'Envoi…',
  feedbackSent: 'Merci ! Message envoyé avec succès.',
  feedbackError: 'Impossible d’envoyer. Veuillez réessayer.',
};

const DE: Translations = {
  appName: 'Identificador de Fallas',
  pageTitle: 'Identificador de Fallas · València',
  languageLabel: 'Sprache',
  heroTitle: 'Erkenne jede Falla aus València',
  heroDescription: 'Lade ein Foto hoch und erfahre Jahr, Künstler und Kommission.',
  database: 'Katalog',
  history: 'Verlauf',
  settings: 'Einstellungen',
  apiMissing: 'API einrichten',
  dropTitle: 'Falla-Foto hier ablegen',
  dropSubtitle: 'JPG, PNG oder WEBP · Oder mit Strg+V einfügen',
  chooseFile: 'Foto wählen',
  takePhoto: 'Kamera',
  changePhoto: 'Ändern',
  uploadAnotherPhoto: 'Anderes Foto',
  reanalyzeWithNewHint: 'Neu analysieren',
  pasteAnotherHint: 'Oder ein weiteres Foto mit Strg+V einfügen',
  clearPhoto: 'Entfernen',
  exifDetected: 'Fotodaten',
  exifToggleLabel: 'Aufnahmedatum und GPS verwenden',
  exifGpsLabel: 'GPS',
  optionalHintLabel: 'Erinnerst du dich an ein Detail? (optional)',
  optionalHintPlaceholder: 'z. B. Ruzafa, 90er Jahre, Kinderfalla…',
  analyzeButton: 'Falla erkennen',
  analyzingButton: 'Wird erkannt…',
  analyzingSteps: [
    'Suche nach visuellen Treffern…',
    'Abgleich mit Fallas-Archiven…',
    'Prüfe Jahr, Künstler und Kommission…',
  ],
  sampleSectionTitle: 'Oder probiere ein Beispiel',
  missingKeyBannerTitle: 'Kostenloser Gemini-API-Schlüssel erforderlich',
  missingKeyBannerBody:
    'Füge deinen Google AI Studio Schlüssel in den Einstellungen hinzu.',
  openSettings: 'Einstellungen öffnen',
  resultYear: 'Jahr',
  resultArtist: 'Fallas-Künstler',
  resultCommission: 'Kommission',
  unconfirmed: 'Unbestätigt',
  censusPrefix: 'Nr.',
  mottoLabel: 'Motto',
  categoryLabel: 'Kategorie',
  sectionLabel: 'Sektion',
  awardLabel: 'Auszeichnung',
  neighborhoodLabel: 'Viertel',
  summaryTitle: 'Zusammenfassung',
  cluesTitle: 'Visuelle Hinweise',
  alternativesTitle: 'Mögliche Kandidaten',
  sourcesTitle: 'Quellen',
  lensMatchesTitle: 'Passende Seiten',
  referenceMatchesTitle: 'Ähnliche Katalogbilder',
  nearbyCommissionsTitle: 'Kommissionen in der Nähe (GPS)',
  detailsToggle: 'Analysedetails',
  specialistTag: 'Fallas-Portal',
  copyCard: 'Kopieren',
  copiedCard: 'Kopiert',
  shareCard: 'Teilen',
  newAnalysis: 'Neues Foto',
  forceAiReanalyze: 'Mit KI neu analysieren',
  saveToArchiveTitle: 'Eintrag speichern oder korrigieren',
  saveToArchiveSubtitle: 'Speichere geprüfte Daten für sofortige Wiedererkennung.',
  saveToArchiveButton: 'Speichern',
  savedToArchiveDone: 'Im lokalen Archiv gespeichert',
  saveErrorFallback: 'Speichern fehlgeschlagen.',
  notFallaTitle: 'Keine Falla erkannt',
  notFallaFallback: 'Auf diesem Foto wurde kein Fallas-Monument aus València erkannt.',
  historyTitle: 'Verlauf',
  historyEmpty: 'Noch keine Fallas analysiert.',
  historyClearAll: 'Verlauf leeren',
  deleteLabel: 'Löschen',
  closeLabel: 'Schließen',
  dbTitle: 'Fallas-Katalog',
  dbStatImages: 'Bilder',
  dbStatRecords: 'Einträge',
  dbTabReferences: 'Bilder',
  dbTabArchive: 'Mein Archiv',
  dbTabCatalog: 'Katalog',
  dbSyncButton: 'Aktualisieren',
  dbSyncing: 'Aktualisiere…',
  dbLoading: 'Wird geladen…',
  dbLoadError: 'Katalog konnte nicht geladen werden.',
  dbIndexingDefaultMsg: 'Bilder werden indexiert…',
  dbViewSource: 'Quelle ansehen',
  dbViewSketch: 'Entwurf ansehen',
  dbHistoricalTitle: 'Historisch (1887–2026)',
  dbOfficialTitle: 'Open Data València',
  dbReferencesEmpty: 'Noch keine Bilder indexiert.',
  dbReferencesSearchPlaceholder: 'Nach Kommission, Jahr oder Titel suchen…',
  dbArchiveEmpty: 'Noch keine geprüften Einträge gespeichert.',
  dbCatalogSearchPlaceholder: 'Kommission, Künstler, Motto oder Sektion suchen…',
  dbCatalogEmpty: 'Keine Ergebnisse gefunden.',
  settingsTitle: 'Einstellungen',
  settingsGeminiTitle: 'Google Gemini (kostenlos)',
  settingsGeminiDesc: 'Google AI Studio kostenlos mit optionaler Websuche.',
  settingsModel: 'Modell',
  settingsGrounding: 'Websuche (Google Search)',
  settingsGroundingHelp: 'Prüft Kommissionen, Mottos und Künstler online.',
  settingsSerpApiTitle: 'Google Lens · SerpApi (optional)',
  settingsSerpApiHelp: 'Kostenloses Kontingent (250 Suchen/Monat) auf serpapi.com.',
  settingsSerpApiToggle: 'Google Lens verwenden, wenn Schlüssel vorhanden',
  settingsApiKey: 'API-Schlüssel (optional, falls am Server gesetzt)',
  settingsApiKeyServerOk: 'Auf dem Server konfiguriert. Kann leer bleiben.',
  settingsApiKeyPlaceholder: 'API-Schlüssel hier einfügen…',
  settingsApiKeyHelp: 'Wird nur in deinem Browser gespeichert.',
  settingsExifDefault: 'Datum und GPS des Fotos standardmäßig nutzen',
  settingsSave: 'Speichern',
  settingsClose: 'Schließen',
  diagLens: 'Google Lens',
  diagLensNoMatches: 'keine Treffer',
  diagLensSkipped: 'nicht genutzt',
  diagSearch: 'Google Search',
  diagSearchOn: 'aktiv',
  diagSearchOff: 'inaktiv',
  diagLocalBank: 'Lokaler Katalog',
  diagGps: 'GPS',
  diagNoGps: 'kein GPS',
  diagDetective: 'Motivsuche',
  categoryNames: {
    grande: 'Große Falla',
    infantil: 'Kinderfalla',
    desconocido: 'Unbekannt',
  },
  confidenceNames: {
    alta: 'Hohe Sicherheit',
    media: 'Mittlere Sicherheit',
    baja: 'Unsicher',
  },
  certaintyLabels: {
    confirmado: 'Bestätigt',
    probable: 'Möglich',
    desconocido: 'Unbestätigt',
  },
  matchSourceLabels: {
    local_archive: 'Lokales Archiv',
    reference_catalog: 'Bildkatalog',
    ai_with_lens: 'Google Lens + KI',
    ai_with_opendata: 'GPS + KI',
    ai_vision: 'KI-Vision',
    local_gps_only: 'GPS Open Data',
  },
  exampleNotice: 'Beispieleintrag · Lade ein echtes Foto hoch, um deine Falla zu erkennen.',
  imageProcessError: 'Das ausgewählte Bild konnte nicht verarbeitet werden.',
  serverConnectError: 'Verbindung zum Server fehlgeschlagen.',
  verifyTitle: 'Ist es diese Falla?',
  verifySubtitle: 'Vergleiche dein Foto mit dem Treffer, bevor die Details angezeigt werden.',
  verifyYourPhoto: 'Dein Foto',
  verifyFoundPhoto: 'Gefundene Falla',
  verifyYes: 'Ja, das ist sie',
  verifyNo: 'Nein, eine andere',
  verifyOpenSource: 'Quelle ansehen',
  verifyNoneTitle: 'Keine passt',
  verifyNoneBody:
    'Wir können weitersuchen und die bisherigen Treffer ausschließen. Ein Hinweis (Viertel, Jahrzehnt oder Kategorie) hilft dabei.',
  verifyKeepSearching: 'Weitersuchen',
  verifyWrongMatch: 'Doch eine andere?',
  verifyNoMatchTitle: 'Keine passende Falla gefunden',
  verifyNoMatchBody:
    'Wir konnten kein passendes Vergleichsfoto finden, um diese Falla sicher zu bestätigen. Versuche es mit einem Hinweis (Viertel, Jahr oder Kategorie).',
  galleryTitle: 'Fotos dieser Falla',
  galleryLoading: 'Weitere Fotos werden geladen…',
  sketchTag: 'Entwurf',
  errorHighDemand:
    'Der KI-Dienst ist derzeit stark ausgelastet. Das ist vorübergehend – bitte versuche es in einigen Sekunden erneut.',
  errorRateLimit:
    'Das vorübergehende Anfragelimit wurde erreicht. Bitte warte einige Sekunden und versuche es erneut.',
  errorInvalidApiKey:
    'Der Gemini-API-Schlüssel ist ungültig oder hat keine Berechtigung. Bitte prüfe ihn in den Einstellungen.',
  errorEmptyResponse:
    'Für dieses Bild konnte keine Analyse erstellt werden. Bitte versuche es erneut oder wähle ein anderes Foto.',
  errorMissingApiKey:
    'Bitte konfiguriere einen Gemini-API-Schlüssel in den Einstellungen, um Fotos zu analysieren.',
  retryButton: 'Erneut versuchen',
  aboutTrigger: 'pacotato · Über',
  aboutCreatedBy: 'Erstellt von',
  aboutDesc:
    'Kostenloser Fallas-Monument-Erkenner für València mit Open Data, Wikimedia Commons, visueller Suche und KI.',
  feedbackTitle: 'Bugs & Vorschläge',
  feedbackBug: 'Bug',
  feedbackSuggestion: 'Vorschlag',
  feedbackPlaceholder: 'Sag uns, was wir verbessern können oder ob du einen Fehler gefunden hast…',
  feedbackSend: 'Senden',
  feedbackSending: 'Wird gesendet…',
  feedbackSent: 'Danke! Nachricht erfolgreich gesendet.',
  feedbackError: 'Senden fehlgeschlagen. Bitte versuche es erneut.',
};

const IT: Translations = {
  appName: 'Identificador de Fallas',
  pageTitle: 'Identificador de Fallas · València',
  languageLabel: 'Lingua',
  heroTitle: 'Scopri che falla è',
  heroDescription: 'Carica una foto per scoprire anno, artista fallero e commissione.',
  database: 'Catalogo',
  history: 'Cronologia',
  settings: 'Impostazioni',
  apiMissing: 'Configura API',
  dropTitle: 'Trascina qui la foto di una falla',
  dropSubtitle: 'JPG, PNG o WEBP · Puoi anche incollare con Ctrl+V',
  chooseFile: 'Scegli foto',
  takePhoto: 'Fotocamera',
  changePhoto: 'Cambia',
  uploadAnotherPhoto: 'Carica un’altra foto',
  reanalyzeWithNewHint: 'Rianalizza',
  pasteAnotherHint: 'Oppure incolla un’altra foto con Ctrl+V',
  clearPhoto: 'Rimuovi',
  exifDetected: 'Dati della foto',
  exifToggleLabel: 'Usa data e GPS della foto',
  exifGpsLabel: 'GPS',
  optionalHintLabel: 'Ricordi qualche dettaglio? (facoltativo)',
  optionalHintPlaceholder: 'Es. Ruzafa, anni 90, infantil…',
  analyzeButton: 'Identifica falla',
  analyzingButton: 'Identificazione…',
  analyzingSteps: [
    'Ricerca corrispondenze visive…',
    'Verifica negli archivi falleros…',
    'Controllo anno, artista e commissione…',
  ],
  sampleSectionTitle: 'Oppure prova un esempio',
  missingKeyBannerTitle: 'Chiave gratuita Gemini richiesta',
  missingKeyBannerBody:
    'Aggiungi la tua chiave Google AI Studio nelle Impostazioni per attivare il riconoscimento.',
  openSettings: 'Apri Impostazioni',
  resultYear: 'Anno',
  resultArtist: 'Artista fallero',
  resultCommission: 'Commissione',
  unconfirmed: 'Non confermato',
  censusPrefix: 'Censo n.',
  mottoLabel: 'Motto',
  categoryLabel: 'Categoria',
  sectionLabel: 'Sezione',
  awardLabel: 'Premio',
  neighborhoodLabel: 'Quartiere',
  summaryTitle: 'Riepilogo',
  cluesTitle: 'Indizi visivi',
  alternativesTitle: 'Possibili candidate',
  sourcesTitle: 'Fonti',
  lensMatchesTitle: 'Pagine correlate',
  referenceMatchesTitle: 'Immagini simili nel catalogo',
  nearbyCommissionsTitle: 'Commissioni vicine (GPS)',
  detailsToggle: 'Dettagli dell’analisi',
  specialistTag: 'Portale fallero',
  copyCard: 'Copia',
  copiedCard: 'Copiato',
  shareCard: 'Condividi',
  newAnalysis: 'Nuova foto',
  forceAiReanalyze: 'Rianalizza con IA',
  saveToArchiveTitle: 'Salva o correggi scheda',
  saveToArchiveSubtitle: 'Salva i dati verificati per riconoscere questa falla all’istante.',
  saveToArchiveButton: 'Salva scheda',
  savedToArchiveDone: 'Salvata nel tuo archivio locale',
  saveErrorFallback: 'Impossibile salvare nell’archivio.',
  notFallaTitle: 'Non sembra una falla',
  notFallaFallback: 'Non abbiamo riconosciuto un monumento delle Fallas in questa foto.',
  historyTitle: 'Cronologia',
  historyEmpty: 'Nessuna falla analizzata finora.',
  historyClearAll: 'Svuota cronologia',
  deleteLabel: 'Elimina',
  closeLabel: 'Chiudi',
  dbTitle: 'Catalogo Fallas',
  dbStatImages: 'Immagini',
  dbStatRecords: 'Schede',
  dbTabReferences: 'Immagini',
  dbTabArchive: 'Il mio Archivio',
  dbTabCatalog: 'Catalogo',
  dbSyncButton: 'Aggiorna',
  dbSyncing: 'Aggiornamento…',
  dbLoading: 'Caricamento…',
  dbLoadError: 'Impossibile caricare il catalogo.',
  dbIndexingDefaultMsg: 'Indicizzazione immagini…',
  dbViewSource: 'Vedi fonte',
  dbViewSketch: 'Vedi bozzetto',
  dbHistoricalTitle: 'Storico (1887–2026)',
  dbOfficialTitle: 'Open Data València',
  dbReferencesEmpty: 'Nessuna immagine indicizzata.',
  dbReferencesSearchPlaceholder: 'Cerca per commissione, anno o titolo…',
  dbArchiveEmpty: 'Nessuna scheda verificata salvata.',
  dbCatalogSearchPlaceholder: 'Cerca commissione, artista, motto o sezione…',
  dbCatalogEmpty: 'Nessun risultato trovato.',
  settingsTitle: 'Impostazioni',
  settingsGeminiTitle: 'Google Gemini (gratuito)',
  settingsGeminiDesc: 'Google AI Studio gratuito con ricerca web opzionale.',
  settingsModel: 'Modello',
  settingsGrounding: 'Ricerca web (Google Search)',
  settingsGroundingHelp: 'Verifica commissioni, motti e artisti online.',
  settingsSerpApiTitle: 'Google Lens · SerpApi (opzionale)',
  settingsSerpApiHelp: 'Piano gratuito da 250 ricerche/mese su serpapi.com.',
  settingsSerpApiToggle: 'Usa Google Lens se è disponibile una chiave',
  settingsApiKey: 'Chiave API (opzionale se configurata sul server)',
  settingsApiKeyServerOk: 'Configurata sul server. Puoi lasciare vuoto.',
  settingsApiKeyPlaceholder: 'Incolla qui la tua chiave API…',
  settingsApiKeyHelp: 'Salvata solo nel tuo browser.',
  settingsExifDefault: 'Usa data e GPS della foto per impostazione predefinita',
  settingsSave: 'Salva',
  settingsClose: 'Chiudi',
  diagLens: 'Google Lens',
  diagLensNoMatches: 'nessun risultato',
  diagLensSkipped: 'non usato',
  diagSearch: 'Google Search',
  diagSearchOn: 'attivo',
  diagSearchOff: 'inattivo',
  diagLocalBank: 'Catalogo locale',
  diagGps: 'GPS',
  diagNoGps: 'senza GPS',
  diagDetective: 'Ricerca per motivo',
  categoryNames: {
    grande: 'Falla Grande',
    infantil: 'Falla Infantil',
    desconocido: 'Non determinato',
  },
  confidenceNames: {
    alta: 'Alta affidabilità',
    media: 'Affidabilità media',
    baja: 'Incerto',
  },
  certaintyLabels: {
    confirmado: 'Confermato',
    probable: 'Possibile',
    desconocido: 'Non confermato',
  },
  matchSourceLabels: {
    local_archive: 'Archivio locale',
    reference_catalog: 'Catalogo visivo',
    ai_with_lens: 'Google Lens + IA',
    ai_with_opendata: 'GPS + IA',
    ai_vision: 'Visione IA',
    local_gps_only: 'GPS Open Data',
  },
  exampleNotice: 'Scheda di esempio · Carica una foto reale per analizzare la tua falla.',
  imageProcessError: 'Impossibile elaborare l’immagine selezionata.',
  serverConnectError: 'Errore di connessione al server.',
  verifyTitle: 'È questa la falla?',
  verifySubtitle: 'Confronta la tua foto con la falla trovata prima di vedere i dati.',
  verifyYourPhoto: 'La tua foto',
  verifyFoundPhoto: 'Falla trovata',
  verifyYes: 'Sì, è questa',
  verifyNo: 'No, è un’altra',
  verifyOpenSource: 'Vedi fonte',
  verifyNoneTitle: 'Nessuna corrisponde',
  verifyNoneBody:
    'Possiamo continuare a cercare escludendo quelle già scartate. Aggiungere un indizio (quartiere, decennio o categoria) può aiutare.',
  verifyKeepSearching: 'Continua a cercare',
  verifyWrongMatch: 'Non era questa?',
  verifyNoMatchTitle: 'Nessuna falla corrispondente trovata',
  verifyNoMatchBody:
    'Non abbiamo trovato alcuna foto corrispondente per confermare questo monumento con sicurezza. Prova ad aggiungere un indizio.',
  galleryTitle: 'Foto di questa falla',
  galleryLoading: 'Caricamento altre foto…',
  sketchTag: 'Bozzetto',
  errorHighDemand:
    'Il servizio di IA sta registrando un’elevata richiesta in questo momento. È temporaneo: riprova tra qualche secondo.',
  errorRateLimit:
    'È stato raggiunto il limite temporaneo di richieste. Attendi qualche secondo e riprova.',
  errorInvalidApiKey:
    'La chiave API di Gemini non è valida o non dispone dei permessi. Controllala nelle Impostazioni.',
  errorEmptyResponse:
    'Impossibile ottenere un’analisi per questa immagine. Riprova o carica un’altra foto.',
  errorMissingApiKey:
    'Configura una chiave API Gemini nelle Impostazioni per analizzare le foto.',
  retryButton: 'Riprova',
  aboutTrigger: 'pacotato · Info',
  aboutCreatedBy: 'Creato da',
  aboutDesc:
    'Identificatore gratuito di monumenti delle Fallas di València con Open Data, Wikimedia Commons, ricerca visiva e IA.',
  feedbackTitle: 'Bug e suggerimenti',
  feedbackBug: 'Bug',
  feedbackSuggestion: 'Suggerimento',
  feedbackPlaceholder: 'Dicci cosa miglioreresti o se hai trovato un problema…',
  feedbackSend: 'Invia',
  feedbackSending: 'Invio…',
  feedbackSent: 'Grazie! Messaggio inviato correttamente.',
  feedbackError: 'Impossibile inviare. Riprova.',
};

const TRANSLATIONS_MAP: Record<Language, Translations> = {
  es: ES,
  va: VA,
  en: EN,
  fr: FR,
  de: DE,
  it: IT,
};

export function getTranslations(language: Language): Translations {
  return TRANSLATIONS_MAP[language] ?? ES;
}
