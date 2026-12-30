import type { ConfidenceLevel, FallaCategory, FieldCertainty, Language } from './types';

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
  dropTitle: string;
  dropSubtitle: string;
  chooseFile: string;
  takePhoto: string;
  changePhoto: string;
  uploadAnotherPhoto: string;
  uploadOwnPhoto: string;
  reanalyzeWithNewHint: string;
  pasteAnotherHint: string;
  clearPhoto: string;
  exifToggleLabel: string;
  exifGpsLabel: string;
  optionalHintLabel: string;
  optionalHintPlaceholder: string;
  hintNudgeTitle: string;
  hintNudgeBody: string;
  hintNudgeChipGrande: string;
  hintNudgeChipInfantil: string;
  hintNudgeAction: string;
  rotatePhoto: string;
  cropPhoto: string;
  applyCrop: string;
  cancelCrop: string;
  cropHint: string;
  secondPhotoLabel: string;
  secondPhotoAdd: string;
  secondPhotoRemove: string;
  manualLocationLabel: string;
  manualLocationPlaceholder: string;
  manualLocationClear: string;
  analyzeButton: string;
  analyzingButton: string;
  analyzingSteps: string[];
  sampleSectionTitle: string;
  resultYear: string;
  resultArtist: string;
  resultCommission: string;
  unconfirmed: string;
  censusPrefix: string;
  mottoLabel: string;
  sectionLabel: string;
  awardLabel: string;
  cluesTitle: string;
  lensMatchesTitle: string;
  nearbyCommissionsTitle: string;
  detailsToggle: string;
  copyCard: string;
  copiedCard: string;
  shareCard: string;
  newAnalysis: string;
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
  dbLoading: string;
  dbLoadError: string;
  dbViewSource: string;
  dbViewSketch: string;
  dbHistoricalTitle: string;
  dbReferencesEmpty: string;
  dbCatalogSearchPlaceholder: string;
  dbCatalogEmpty: string;
  categoryNames: Record<FallaCategory, string>;
  confidenceNames: Record<ConfidenceLevel, string>;
  certaintyLabels: Record<FieldCertainty, string>;
  exampleNotice: string;
  imageProcessError: string;
  serverConnectError: string;
  serviceUnavailableError: string;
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
  rejectGalleryPhoto: string;
  rejectGalleryPhotoTooltip: string;
  galleryPhotoRemovedToast: string;
  sketchTag: string;
  errorHighDemand: string;
  errorRateLimit: string;
  errorEmptyResponse: string;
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
  dropTitle: 'Arrastra una foto de una falla',
  dropSubtitle: 'JPG, PNG o WEBP · También puedes pegar con Ctrl+V',
  chooseFile: 'Elegir foto',
  takePhoto: 'Cámara',
  changePhoto: 'Cambiar',
  uploadAnotherPhoto: 'Subir otra foto',
  uploadOwnPhoto: 'Subir mi foto',
  reanalyzeWithNewHint: 'Reanalizar',
  pasteAnotherHint: 'O pega otra foto con Ctrl+V',
  clearPhoto: 'Quitar',
  exifToggleLabel: 'Usar fecha y GPS de la foto',
  exifGpsLabel: 'GPS',
  optionalHintLabel: '¿Recuerdas algún detalle? (opcional)',
  optionalHintPlaceholder: 'Ej. Ruzafa, años 90, infantil…',
  hintNudgeTitle: '¿Recuerdas algún dato para afinar?',
  hintNudgeBody: 'Marca una década, la modalidad o escribe barrio/comisión y reanalizamos esta misma foto.',
  hintNudgeChipGrande: 'Grande',
  hintNudgeChipInfantil: 'Infantil',
  hintNudgeAction: 'Reanalizar con pista',
  rotatePhoto: 'Rotar 90°',
  cropPhoto: 'Recortar',
  applyCrop: 'Aplicar recorte',
  cancelCrop: 'Cancelar',
  cropHint: 'Arrastra sobre la foto para encuadrar solo la falla',
  secondPhotoLabel: '2.ª foto opcional (otro ángulo o cartel)',
  secondPhotoAdd: 'Añadir 2.ª foto',
  secondPhotoRemove: 'Quitar 2.ª foto',
  manualLocationLabel: '¿Dónde la hiciste? (opcional, si no hay GPS)',
  manualLocationPlaceholder: 'Busca calle o comisión (ej. Pilar, Na Jordana…)',
  manualLocationClear: 'Quitar ubicación',
  analyzeButton: 'Identificar falla',
  analyzingButton: 'Identificando…',
  analyzingSteps: [
    'Buscando coincidencias visuales…',
    'Contrastando con archivos falleros…',
    'Verificando año, artista y comisión…',
    'El servidor gratuito puede tardar unos segundos al arrancar…',
  ],
  sampleSectionTitle: 'O prueba con un ejemplo',
  resultYear: 'Año',
  resultArtist: 'Artista fallero',
  resultCommission: 'Comisión fallera',
  unconfirmed: 'Sin confirmar',
  censusPrefix: 'Censo nº',
  mottoLabel: 'Lema',
  sectionLabel: 'Sección',
  awardLabel: 'Premio',
  cluesTitle: 'Pistas observadas',
  lensMatchesTitle: 'Páginas relacionadas',
  nearbyCommissionsTitle: 'Comisiones cercanas por GPS',
  detailsToggle: 'Detalles del análisis',
  copyCard: 'Copiar',
  copiedCard: 'Copiado',
  shareCard: 'Compartir',
  newAnalysis: 'Nueva foto',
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
  dbLoading: 'Cargando…',
  dbLoadError: 'No se pudo cargar el catálogo.',
  dbViewSource: 'Ver fuente',
  dbViewSketch: 'Ver boceto',
  dbHistoricalTitle: 'Histórico (1887–2026)',
  dbReferencesEmpty: 'Aún no hay imágenes indexadas.',
  dbCatalogSearchPlaceholder: 'Buscar comisión, artista, lema o año…',
  dbCatalogEmpty: 'No se encontraron resultados.',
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
  exampleNotice: 'Ficha de ejemplo · Sube una foto real para analizar tu propia falla.',
  imageProcessError: 'No se pudo procesar la imagen seleccionada.',
  serverConnectError: 'Error al conectar con el servidor.',
  serviceUnavailableError:
    'El servicio de reconocimiento no está disponible en este momento. Inténtalo de nuevo en unos minutos.',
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
  rejectGalleryPhoto: '¿Esta foto no es de esta falla?',
  rejectGalleryPhotoTooltip: 'Quitar esta foto de la galería y avisar de que no corresponde a esta falla',
  galleryPhotoRemovedToast: 'Foto descartada · ¡Gracias por avisar!',
  sketchTag: 'Boceto',
  errorHighDemand:
    'El servicio de IA está teniendo mucha demanda en este momento. Es temporal; inténtalo de nuevo en unos segundos.',
  errorRateLimit:
    'Se ha alcanzado el límite temporal de peticiones. Espera unos segundos e inténtalo de nuevo.',
  errorEmptyResponse:
    'No se pudo obtener un análisis para esta imagen. Prueba de nuevo o con otra foto.',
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
  dropTitle: 'Arrossega una foto d’una falla',
  dropSubtitle: 'JPG, PNG o WEBP · També pots apegar amb Ctrl+V',
  chooseFile: 'Triar foto',
  takePhoto: 'Càmera',
  changePhoto: 'Canviar',
  uploadAnotherPhoto: 'Pujar altra foto',
  uploadOwnPhoto: 'Pujar la meua foto',
  reanalyzeWithNewHint: 'Reanalitzar',
  pasteAnotherHint: 'O apega altra foto amb Ctrl+V',
  clearPhoto: 'Llevar',
  exifToggleLabel: 'Usar data i GPS de la foto',
  exifGpsLabel: 'GPS',
  optionalHintLabel: 'Recordes algun detall? (opcional)',
  optionalHintPlaceholder: 'Ex. Russafa, anys 90, infantil…',
  hintNudgeTitle: 'Recordes alguna dada per a afinar?',
  hintNudgeBody: 'Marca una dècada, la modalitat o escriu barri/comissió i reanalitzem esta mateixa foto.',
  hintNudgeChipGrande: 'Gran',
  hintNudgeChipInfantil: 'Infantil',
  hintNudgeAction: 'Reanalitzar amb pista',
  rotatePhoto: 'Rotar 90°',
  cropPhoto: 'Retallar',
  applyCrop: 'Aplicar retall',
  cancelCrop: 'Cancel·lar',
  cropHint: 'Arrossega sobre la foto per a enquadrar només la falla',
  secondPhotoLabel: '2a foto opcional (un altre angle o cartell)',
  secondPhotoAdd: 'Afegir 2a foto',
  secondPhotoRemove: 'Llevar 2a foto',
  manualLocationLabel: 'On la vas fer? (opcional, si no hi ha GPS)',
  manualLocationPlaceholder: 'Cerca carrer o comissió (ex. Pilar, Na Jordana…)',
  manualLocationClear: 'Llevar ubicació',
  analyzeButton: 'Identificar falla',
  analyzingButton: 'Identificant…',
  analyzingSteps: [
    'Buscant coincidències visuals…',
    'Contrastant amb arxius fallers…',
    'Verificant any, artista i comissió…',
    'El servidor gratuït pot tardar uns segons en arrancar…',
  ],
  sampleSectionTitle: 'O prova amb un exemple',
  resultYear: 'Any',
  resultArtist: 'Artista faller',
  resultCommission: 'Comissió fallera',
  unconfirmed: 'Sense confirmar',
  censusPrefix: 'Cens núm.',
  mottoLabel: 'Lema',
  sectionLabel: 'Secció',
  awardLabel: 'Premi',
  cluesTitle: 'Pistes observades',
  lensMatchesTitle: 'Pàgines relacionades',
  nearbyCommissionsTitle: 'Comissions pròximes per GPS',
  detailsToggle: 'Detalls de l’anàlisi',
  copyCard: 'Copiar',
  copiedCard: 'Copiat',
  shareCard: 'Compartir',
  newAnalysis: 'Nova foto',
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
  dbLoading: 'Carregant…',
  dbLoadError: 'No s’ha pogut carregar el catàleg.',
  dbViewSource: 'Vore font',
  dbViewSketch: 'Vore esbós',
  dbHistoricalTitle: 'Històric (1887–2026)',
  dbReferencesEmpty: 'Encara no hi ha imatges indexades.',
  dbCatalogSearchPlaceholder: 'Buscar comissió, artista, lema o any…',
  dbCatalogEmpty: 'No s’han trobat resultats.',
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
  exampleNotice: 'Fitxa d’exemple · Puja una foto real per a analitzar la teua pròpia falla.',
  imageProcessError: 'No s’ha pogut processar la imatge seleccionada.',
  serverConnectError: 'Error en connectar amb el servidor.',
  serviceUnavailableError:
    'El servici de reconeixement no està disponible en este moment. Torna-ho a intentar en uns minuts.',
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
  rejectGalleryPhoto: 'Esta foto no és d’esta falla?',
  rejectGalleryPhotoTooltip: 'Llevar esta foto de la galeria i avisar que no correspon a esta falla',
  galleryPhotoRemovedToast: 'Foto descartada · Gràcies per avisar!',
  sketchTag: 'Esbós',
  errorHighDemand:
    'El servici d’IA té molta demanda en este moment. És temporal; torna-ho a intentar en uns segons.',
  errorRateLimit:
    'S’ha arribat al límit temporal de peticions. Espera uns segons i torna-ho a provar.',
  errorEmptyResponse:
    'No s’ha pogut obtindre una anàlisi per a esta imatge. Prova de nou o amb una altra foto.',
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
  dropTitle: 'Drop a falla photo here',
  dropSubtitle: 'JPG, PNG or WEBP · You can also paste with Ctrl+V',
  chooseFile: 'Choose photo',
  takePhoto: 'Camera',
  changePhoto: 'Change',
  uploadAnotherPhoto: 'Upload another photo',
  uploadOwnPhoto: 'Upload my photo',
  reanalyzeWithNewHint: 'Re-analyze',
  pasteAnotherHint: 'Or paste another photo with Ctrl+V',
  clearPhoto: 'Remove',
  exifToggleLabel: 'Use photo date and GPS',
  exifGpsLabel: 'GPS',
  optionalHintLabel: 'Remember any detail? (optional)',
  optionalHintPlaceholder: 'e.g. Ruzafa, 1990s, children’s falla…',
  hintNudgeTitle: 'Remember a detail to narrow it down?',
  hintNudgeBody: 'Pick a decade, category, or type a neighborhood/commission and re-analyze this photo.',
  hintNudgeChipGrande: 'Main',
  hintNudgeChipInfantil: 'Children’s',
  hintNudgeAction: 'Re-analyze with hint',
  rotatePhoto: 'Rotate 90°',
  cropPhoto: 'Crop',
  applyCrop: 'Apply crop',
  cancelCrop: 'Cancel',
  cropHint: 'Drag over the photo to frame only the falla',
  secondPhotoLabel: 'Optional 2nd photo (other angle or plaque)',
  secondPhotoAdd: 'Add 2nd photo',
  secondPhotoRemove: 'Remove 2nd photo',
  manualLocationLabel: 'Where was it taken? (optional, no GPS)',
  manualLocationPlaceholder: 'Search street or commission (e.g. Pilar…)',
  manualLocationClear: 'Clear location',
  analyzeButton: 'Identify falla',
  analyzingButton: 'Identifying…',
  analyzingSteps: [
    'Searching visual matches…',
    'Cross-checking Fallas archives…',
    'Verifying year, artist, and commission…',
    'Waking up the free server—this may take a few seconds…',
  ],
  sampleSectionTitle: 'Or try an example',
  resultYear: 'Year',
  resultArtist: 'Falla artist',
  resultCommission: 'Commission',
  unconfirmed: 'Unconfirmed',
  censusPrefix: 'Census #',
  mottoLabel: 'Motto',
  sectionLabel: 'Section',
  awardLabel: 'Award',
  cluesTitle: 'Visual clues',
  lensMatchesTitle: 'Related pages',
  nearbyCommissionsTitle: 'Nearby commissions (GPS)',
  detailsToggle: 'Analysis details',
  copyCard: 'Copy',
  copiedCard: 'Copied',
  shareCard: 'Share',
  newAnalysis: 'New photo',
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
  dbLoading: 'Loading…',
  dbLoadError: 'Could not load catalog.',
  dbViewSource: 'View source',
  dbViewSketch: 'View sketch',
  dbHistoricalTitle: 'Historical (1887–2026)',
  dbReferencesEmpty: 'No indexed images yet.',
  dbCatalogSearchPlaceholder: 'Search commission, artist, motto, or year…',
  dbCatalogEmpty: 'No results found.',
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
  exampleNotice: 'Sample card · Upload a real photo to identify your own falla.',
  imageProcessError: 'Could not process the selected image.',
  serverConnectError: 'Could not connect to the server.',
  serviceUnavailableError:
    'The identification service is temporarily unavailable. Please try again in a few minutes.',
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
  rejectGalleryPhoto: 'Wrong photo for this falla?',
  rejectGalleryPhotoTooltip: 'Remove this photo from the gallery and report that it belongs to another falla',
  galleryPhotoRemovedToast: 'Photo removed · Thanks for letting us know!',
  sketchTag: 'Sketch',
  errorHighDemand:
    'The AI service is currently experiencing high demand. This is temporary—please try again in a few seconds.',
  errorRateLimit:
    'The temporary request limit has been reached. Please wait a few seconds and try again.',
  errorEmptyResponse:
    'Could not get an analysis for this image. Please try again or upload another photo.',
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
  dropTitle: 'Glissez une photo de falla ici',
  dropSubtitle: 'JPG, PNG ou WEBP · Vous pouvez aussi coller avec Ctrl+V',
  chooseFile: 'Choisir une photo',
  takePhoto: 'Caméra',
  changePhoto: 'Changer',
  uploadAnotherPhoto: 'Autre photo',
  uploadOwnPhoto: 'Importer ma photo',
  reanalyzeWithNewHint: 'Réanalyser',
  pasteAnotherHint: 'Ou collez une autre photo avec Ctrl+V',
  clearPhoto: 'Retirer',
  exifToggleLabel: 'Utiliser la date et le GPS de la photo',
  exifGpsLabel: 'GPS',
  optionalHintLabel: 'Un indice à partager ? (facultatif)',
  optionalHintPlaceholder: 'Ex. Ruzafa, années 90, falla infantil…',
  hintNudgeTitle: 'Un détail pour affiner la recherche ?',
  hintNudgeBody: 'Choisissez une décennie, la catégorie ou indiquez le quartier/la commission et réanalysez cette photo.',
  hintNudgeChipGrande: 'Grande',
  hintNudgeChipInfantil: 'Infantil',
  hintNudgeAction: 'Réanalyser avec indice',
  rotatePhoto: 'Pivoter 90°',
  cropPhoto: 'Recadrer',
  applyCrop: 'Appliquer',
  cancelCrop: 'Annuler',
  cropHint: 'Faites glisser pour cadrer uniquement la falla',
  secondPhotoLabel: '2e photo optionnelle (autre angle ou panneau)',
  secondPhotoAdd: 'Ajouter une 2e photo',
  secondPhotoRemove: 'Retirer la 2e photo',
  manualLocationLabel: 'Où a-t-elle été prise ? (optionnel, sans GPS)',
  manualLocationPlaceholder: 'Rechercher une rue ou commission…',
  manualLocationClear: 'Retirer le lieu',
  analyzeButton: 'Identifier la falla',
  analyzingButton: 'Identification…',
  analyzingSteps: [
    'Recherche de correspondances visuelles…',
    'Recoupement avec les archives falleras…',
    'Vérification de l’année, l’artiste et la commission…',
    'Démarrage du serveur gratuit, cela peut prendre quelques secondes…',
  ],
  sampleSectionTitle: 'Ou essayez un exemple',
  resultYear: 'Année',
  resultArtist: 'Artiste fallero',
  resultCommission: 'Commission',
  unconfirmed: 'Non confirmé',
  censusPrefix: 'Recensement n°',
  mottoLabel: 'Devise',
  sectionLabel: 'Section',
  awardLabel: 'Prix',
  cluesTitle: 'Indices visuels',
  lensMatchesTitle: 'Pages associées',
  nearbyCommissionsTitle: 'Commissions proches (GPS)',
  detailsToggle: 'Détails de l’analyse',
  copyCard: 'Copier',
  copiedCard: 'Copié',
  shareCard: 'Partager',
  newAnalysis: 'Nouvelle photo',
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
  dbLoading: 'Chargement…',
  dbLoadError: 'Impossible de charger le catalogue.',
  dbViewSource: 'Voir la source',
  dbViewSketch: 'Voir l’esquisse',
  dbHistoricalTitle: 'Historique (1887–2026)',
  dbReferencesEmpty: 'Aucune image indexée pour le moment.',
  dbCatalogSearchPlaceholder: 'Rechercher commission, artiste, devise ou année…',
  dbCatalogEmpty: 'Aucun résultat trouvé.',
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
  exampleNotice: 'Fiche d’exemple · Importez une vraie photo pour analyser votre falla.',
  imageProcessError: 'Impossible de traiter l’image sélectionnée.',
  serverConnectError: 'Erreur de connexion au serveur.',
  serviceUnavailableError:
    'Le service d’identification est temporairement indisponible. Réessayez dans quelques minutes.',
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
  rejectGalleryPhoto: 'Cette photo ne correspond pas ?',
  rejectGalleryPhotoTooltip: 'Retirer cette photo de la galerie et signaler qu’elle ne correspond pas à cette falla',
  galleryPhotoRemovedToast: 'Photo retirée · Merci pour votre signalement !',
  sketchTag: 'Esquisse',
  errorHighDemand:
    'Le service d’IA connaît actuellement une forte demande. C’est temporaire, veuillez réessayer dans quelques secondes.',
  errorRateLimit:
    'La limite temporaire de requêtes a été atteinte. Veuillez patienter quelques secondes et réessayer.',
  errorEmptyResponse:
    'Impossible d’obtenir une analyse pour cette image. Réessayez ou importez une autre photo.',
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
  dropTitle: 'Falla-Foto hier ablegen',
  dropSubtitle: 'JPG, PNG oder WEBP · Oder mit Strg+V einfügen',
  chooseFile: 'Foto wählen',
  takePhoto: 'Kamera',
  changePhoto: 'Ändern',
  uploadAnotherPhoto: 'Anderes Foto',
  uploadOwnPhoto: 'Eigenes Foto hochladen',
  reanalyzeWithNewHint: 'Neu analysieren',
  pasteAnotherHint: 'Oder ein weiteres Foto mit Strg+V einfügen',
  clearPhoto: 'Entfernen',
  exifToggleLabel: 'Aufnahmedatum und GPS verwenden',
  exifGpsLabel: 'GPS',
  optionalHintLabel: 'Erinnerst du dich an ein Detail? (optional)',
  optionalHintPlaceholder: 'z. B. Ruzafa, 90er Jahre, Kinderfalla…',
  hintNudgeTitle: 'Ein Detail, um die Suche einzugrenzen?',
  hintNudgeBody: 'Wähle ein Jahrzehnt, die Kategorie oder ein Viertel/eine Kommission und analysiere dieses Foto erneut.',
  hintNudgeChipGrande: 'Große',
  hintNudgeChipInfantil: 'Kinder',
  hintNudgeAction: 'Mit Hinweis erneut prüfen',
  rotatePhoto: '90° drehen',
  cropPhoto: 'Zuschneiden',
  applyCrop: 'Übernehmen',
  cancelCrop: 'Abbrechen',
  cropHint: 'Ziehen Sie über das Foto, um nur die Falla einzurahmen',
  secondPhotoLabel: 'Optionale 2. Aufnahme (anderer Winkel / Schild)',
  secondPhotoAdd: '2. Foto hinzufügen',
  secondPhotoRemove: '2. Foto entfernen',
  manualLocationLabel: 'Wo aufgenommen? (optional, ohne GPS)',
  manualLocationPlaceholder: 'Straße oder Kommission suchen…',
  manualLocationClear: 'Ort entfernen',
  analyzeButton: 'Falla erkennen',
  analyzingButton: 'Wird erkannt…',
  analyzingSteps: [
    'Suche nach visuellen Treffern…',
    'Abgleich mit Fallas-Archiven…',
    'Prüfe Jahr, Künstler und Kommission…',
    'Der kostenlose Server startet gerade – einen Moment bitte…',
  ],
  sampleSectionTitle: 'Oder probiere ein Beispiel',
  resultYear: 'Jahr',
  resultArtist: 'Fallas-Künstler',
  resultCommission: 'Kommission',
  unconfirmed: 'Unbestätigt',
  censusPrefix: 'Nr.',
  mottoLabel: 'Motto',
  sectionLabel: 'Sektion',
  awardLabel: 'Auszeichnung',
  cluesTitle: 'Visuelle Hinweise',
  lensMatchesTitle: 'Passende Seiten',
  nearbyCommissionsTitle: 'Kommissionen in der Nähe (GPS)',
  detailsToggle: 'Analysedetails',
  copyCard: 'Kopieren',
  copiedCard: 'Kopiert',
  shareCard: 'Teilen',
  newAnalysis: 'Neues Foto',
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
  dbLoading: 'Wird geladen…',
  dbLoadError: 'Katalog konnte nicht geladen werden.',
  dbViewSource: 'Quelle ansehen',
  dbViewSketch: 'Entwurf ansehen',
  dbHistoricalTitle: 'Historisch (1887–2026)',
  dbReferencesEmpty: 'Noch keine Bilder indexiert.',
  dbCatalogSearchPlaceholder: 'Kommission, Künstler, Motto oder Jahr suchen…',
  dbCatalogEmpty: 'Keine Ergebnisse gefunden.',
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
  exampleNotice: 'Beispieleintrag · Lade ein echtes Foto hoch, um deine Falla zu erkennen.',
  imageProcessError: 'Das ausgewählte Bild konnte nicht verarbeitet werden.',
  serverConnectError: 'Verbindung zum Server fehlgeschlagen.',
  serviceUnavailableError:
    'Der Erkennungsdienst ist vorübergehend nicht verfügbar. Bitte versuche es in einigen Minuten erneut.',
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
  rejectGalleryPhoto: 'Passt dieses Foto nicht?',
  rejectGalleryPhotoTooltip: 'Dieses Foto aus der Galerie entfernen und als unpassend melden',
  galleryPhotoRemovedToast: 'Foto entfernt · Danke für den Hinweis!',
  sketchTag: 'Entwurf',
  errorHighDemand:
    'Der KI-Dienst ist derzeit stark ausgelastet. Das ist vorübergehend – bitte versuche es in einigen Sekunden erneut.',
  errorRateLimit:
    'Das vorübergehende Anfragelimit wurde erreicht. Bitte warte einige Sekunden und versuche es erneut.',
  errorEmptyResponse:
    'Für dieses Bild konnte keine Analyse erstellt werden. Bitte versuche es erneut oder wähle ein anderes Foto.',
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
  dropTitle: 'Trascina qui la foto di una falla',
  dropSubtitle: 'JPG, PNG o WEBP · Puoi anche incollare con Ctrl+V',
  chooseFile: 'Scegli foto',
  takePhoto: 'Fotocamera',
  changePhoto: 'Cambia',
  uploadAnotherPhoto: 'Carica un’altra foto',
  uploadOwnPhoto: 'Carica la mia foto',
  reanalyzeWithNewHint: 'Rianalizza',
  pasteAnotherHint: 'Oppure incolla un’altra foto con Ctrl+V',
  clearPhoto: 'Rimuovi',
  exifToggleLabel: 'Usa data e GPS della foto',
  exifGpsLabel: 'GPS',
  optionalHintLabel: 'Ricordi qualche dettaglio? (facoltativo)',
  optionalHintPlaceholder: 'Es. Ruzafa, anni 90, infantil…',
  hintNudgeTitle: 'Ricordi un dettaglio per affinare la ricerca?',
  hintNudgeBody: 'Seleziona un decennio, la categoria o scrivi quartiere/commissione e rianalizza questa foto.',
  hintNudgeChipGrande: 'Grande',
  hintNudgeChipInfantil: 'Infantil',
  hintNudgeAction: 'Rianalizza con indizio',
  rotatePhoto: 'Ruota 90°',
  cropPhoto: 'Ritaglia',
  applyCrop: 'Applica ritaglio',
  cancelCrop: 'Annulla',
  cropHint: 'Trascina sulla foto per inquadrare solo la falla',
  secondPhotoLabel: '2ª foto opzionale (altro angolo o cartello)',
  secondPhotoAdd: 'Aggiungi 2ª foto',
  secondPhotoRemove: 'Rimuovi 2ª foto',
  manualLocationLabel: 'Dove è stata scattata? (opzionale, senza GPS)',
  manualLocationPlaceholder: 'Cerca via o commissione…',
  manualLocationClear: 'Rimuovi luogo',
  analyzeButton: 'Identifica falla',
  analyzingButton: 'Identificazione…',
  analyzingSteps: [
    'Ricerca corrispondenze visive…',
    'Verifica negli archivi falleros…',
    'Controllo anno, artista e commissione…',
    'Avvio del server gratuito, potrebbe richiedere qualche secondo…',
  ],
  sampleSectionTitle: 'Oppure prova un esempio',
  resultYear: 'Anno',
  resultArtist: 'Artista fallero',
  resultCommission: 'Commissione',
  unconfirmed: 'Non confermato',
  censusPrefix: 'Censo n.',
  mottoLabel: 'Motto',
  sectionLabel: 'Sezione',
  awardLabel: 'Premio',
  cluesTitle: 'Indizi visivi',
  lensMatchesTitle: 'Pagine correlate',
  nearbyCommissionsTitle: 'Commissioni vicine (GPS)',
  detailsToggle: 'Dettagli dell’analisi',
  copyCard: 'Copia',
  copiedCard: 'Copiato',
  shareCard: 'Condividi',
  newAnalysis: 'Nuova foto',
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
  dbLoading: 'Caricamento…',
  dbLoadError: 'Impossibile caricare il catalogo.',
  dbViewSource: 'Vedi fonte',
  dbViewSketch: 'Vedi bozzetto',
  dbHistoricalTitle: 'Storico (1887–2026)',
  dbReferencesEmpty: 'Nessuna immagine indicizzata.',
  dbCatalogSearchPlaceholder: 'Cerca commissione, artista, motto o anno…',
  dbCatalogEmpty: 'Nessun risultato trovato.',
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
  exampleNotice: 'Scheda di esempio · Carica una foto reale per analizzare la tua falla.',
  imageProcessError: 'Impossibile elaborare l’immagine selezionata.',
  serverConnectError: 'Errore di connessione al server.',
  serviceUnavailableError:
    'Il servizio di riconoscimento non è disponibile in questo momento. Riprova tra qualche minuto.',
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
  rejectGalleryPhoto: 'Questa foto non corrisponde?',
  rejectGalleryPhotoTooltip: 'Rimuovi questa foto dalla galleria e segnala che non appartiene a questa falla',
  galleryPhotoRemovedToast: 'Foto rimossa · Grazie per la segnalazione!',
  sketchTag: 'Bozzetto',
  errorHighDemand:
    'Il servizio di IA sta registrando un’elevata richiesta in questo momento. È temporaneo: riprova tra qualche secondo.',
  errorRateLimit:
    'È stato raggiunto il limite temporaneo di richieste. Attendi qualche secondo e riprova.',
  errorEmptyResponse:
    'Impossibile ottenere un’analisi per questa immagine. Riprova o carica un’altra foto.',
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
