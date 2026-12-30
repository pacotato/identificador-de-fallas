import type { Language } from './types.js';

/**
 * Bidirectional València street & Fallas commission name localizer and bilingual search helper.
 * - `va` (Valencià): displays official Valencian street/commission names.
 * - `es` and any other language (`en`, `fr`, `de`, `it`): displays Spanish street/commission names.
 * - Search matches BOTH Spanish and Valencian queries regardless of accents or apostrophes.
 */

interface TermPair {
  va: string;
  es: string;
}

// Ordered from most specific multi-word phrases down to single street/title/place words.
const PHRASE_PAIRS: TermPair[] = [
  // Famous plazas & monuments
  { va: "Plaça de l'Ajuntament", es: 'Plaza del Ayuntamiento' },
  { va: 'Plaça Ajuntament', es: 'Plaza del Ayuntamiento' },
  { va: 'Plaça del Mercat Central', es: 'Plaza del Mercado Central' },
  { va: 'Plaça Mercat Central', es: 'Plaza del Mercado Central' },
  { va: 'Plaça Mercat de Russafa', es: 'Plaza del Mercado de Ruzafa' },
  { va: 'Plaça Mercat de Montolivet', es: 'Plaza del Mercado de Monteolivete' },
  { va: "Plaça d'Espanya", es: 'Plaza de España' },
  { va: "Plaça de l'Arbre", es: 'Plaza del Árbol' },
  { va: "Plaça de l'Àngel", es: 'Plaza del Ángel' },
  { va: 'Plaça de la Tenda', es: 'Plaza de la Tienda' },
  { va: 'Plaça del Negret', es: 'Plaza del Negrito' },
  { va: 'Plaça del Poble', es: 'Plaza del Pueblo' },
  { va: 'Plaça Els Furs', es: 'Plaza de los Fueros' },
  { va: 'Plaça Santa Creu', es: 'Plaza Santa Cruz' },
  { va: 'Plaça La Creu', es: 'Plaza de la Cruz' },
  { va: 'Plaça Mercé', es: 'Plaza de la Merced' },
  { va: 'Plaça del Pilar', es: 'Plaza del Pilar' },

  // Famous avenues & multi-word streets
  { va: 'Illes Canàries', es: 'Islas Canarias' },
  { va: "Dama d'Elx", es: 'Dama de Elche' },
  { va: 'Illa Cabrera', es: 'Isla Cabrera' },
  { va: "Avinguda de l'Oest", es: 'Avenida del Oeste' },
  { va: 'Avinguda de l’Oest', es: 'Avenida del Oeste' },
  { va: 'Avinguda del Port', es: 'Avenida del Puerto' },
  { va: 'Avinguda de França', es: 'Avenida de Francia' },
  { va: 'Avinguda França', es: 'Avenida de Francia' },
  { va: 'Avinguda Regne de València', es: 'Avenida Reino de Valencia' },
  { va: 'Regne de València', es: 'Reino de Valencia' },
  { va: 'Avinguda Constitució', es: 'Avenida Constitución' },
  { va: 'Avinguda Catalunya', es: 'Avenida Cataluña' },
  { va: "Avinguda l'Equador", es: 'Avenida Ecuador' },
  { va: 'Avinguda Tarongers', es: 'Avenida de los Naranjos' },
  { va: 'Convent de Jerusalem', es: 'Convento de Jerusalén' },
  { va: 'Convent Jerusalem', es: 'Convento de Jerusalén' },
  { va: 'Convent de Santa Clara', es: 'Convento de Santa Clara' },
  { va: 'Matemàtic Marzal', es: 'Matemático Marzal' },
  { va: 'Matemàtic Marçal', es: 'Matemático Marzal' },
  { va: 'Almirall Cadarso', es: 'Almirante Cadarso' },
  { va: "Comte d'Altea", es: 'Conde de Altea' },
  { va: "Comte d'Alaquàs", es: 'Conde de Alacuás' },
  { va: 'Comte de Salvatierra', es: 'Conde de Salvatierra' },
  { va: 'Comte de Lumiares', es: 'Conde de Lumiares' },
  { va: 'Comte de Torrefiel', es: 'Conde de Torrefiel' },
  { va: 'Duc de Calàbria', es: 'Duque de Calabria' },
  { va: 'Duc de Gaeta', es: 'Duque de Gaeta' },
  { va: 'Duc de Mandas', es: 'Duque de Mandas' },
  { va: 'Baró de Patraix', es: 'Barón de Patraix' },
  { va: 'Baró de San Petrillo', es: 'Barón de San Petrillo' },
  { va: 'Bisbe Jaume Pérez', es: 'Obispo Jaime Pérez' },
  { va: 'Bisbe Amigó', es: 'Obispo Amigó' },
  { va: 'Arquebisbe Olaechea', es: 'Arzobispo Olaechea' },
  { va: 'Arquebisbe Fabián i Fuero', es: 'Arzobispo Fabián y Fuero' },
  { va: 'Arxiduc Carles', es: 'Archiduque Carlos' },
  { va: 'Ferran el Catòlic', es: 'Fernando el Católico' },
  { va: 'Alfons el Magnànim', es: 'Alfonso el Magnánimo' },
  { va: 'Pere III El Gran', es: 'Pedro III el Grande' },
  { va: "Martí l'Humà", es: 'Martín el Humano' },
  { va: 'Mare de Déu de la Cabeça', es: 'Virgen de la Cabeza' },
  { va: 'Mare de Déu del Carme', es: 'Virgen del Carmen' },
  { va: 'Mare de Déu de Lepant', es: 'Virgen de Lepanto' },
  { va: 'Mare de Déu de la Fontsanta', es: 'Virgen de la Fuensanta' },
  { va: 'Mare de Déu de la Vallivana', es: 'Virgen de la Vallivana' },
  { va: 'Mare de Déu', es: 'Virgen' },
  { va: 'Sant Vicent Màrtir', es: 'San Vicente Mártir' },
  { va: 'Sant Vicent de Paül', es: 'San Vicente de Paúl' },
  { va: 'Sant Vicent', es: 'San Vicente' },
  { va: 'Sant Joan Bosco', es: 'San Juan Bosco' },
  { va: 'Sant Joan de Déu', es: 'San Juan de Dios' },
  { va: 'Sant Joan', es: 'San Juan' },
  { va: 'Sant Josep de la Muntanya', es: 'San José de la Montaña' },
  { va: 'Sant Josep de Pignatelli', es: 'San José de Pignatelli' },
  { va: 'Sant Josep', es: 'San José' },
  { va: 'Sant Ignasi de Loiola', es: 'San Ignacio de Loyola' },
  { va: 'Sant Miquel', es: 'San Miguel' },
  { va: 'Sant Pere', es: 'San Pedro' },
  { va: 'Sant Antoni', es: 'San Antonio' },
  { va: 'Sant Roc', es: 'San Roque' },
  { va: 'Sant Ferran', es: 'San Fernando' },
  { va: 'Sant Isidre', es: 'San Isidro' },
  { va: 'Sant Marcel·lí', es: 'San Marcelino' },
  { va: 'Sant Lluís', es: 'San Luis' },
  { va: 'Sant Ramon', es: 'San Ramón' },
  { va: 'Sant Rafael', es: 'San Rafael' },
  { va: 'Sant Tomàs', es: 'San Tomás' },
  { va: 'Sant Valer', es: 'San Valero' },
  { va: 'Sant Guillem', es: 'San Guillermo' },
  { va: 'Sants Just i Pastor', es: 'Santos Justo y Pastor' },
  { va: 'La Creu Coberta', es: 'La Cruz Cubierta' },
  { va: 'Peu de La Creu', es: 'Pie de la Cruz' },
  { va: 'Antiga Senda de Senent', es: 'Antigua Senda de Senent' },
  { va: "Ciutat de l'Artista Faller", es: 'Ciudad del Artista Fallero' },
  { va: 'Ciutat de Córdova', es: 'Ciudad de Córdoba' },
  { va: 'Ciutat de Mula', es: 'Ciudad de Mula' },
  { va: 'Universitat Politècnica', es: 'Universidad Politécnica' },
  { va: 'Universitat Vella', es: 'Universidad Vieja' },
  { va: 'Església del Rosari', es: 'Iglesia del Rosario' },
  { va: 'Monestir de Poblet', es: 'Monasterio de Poblet' },
  { va: 'Teatre de la Marina', es: 'Teatro de la Marina' },
  { va: 'Exposició-Misser Mascó', es: 'Exposición-Micer Mascó' },
  { va: 'Camí Nou de Picanya', es: 'Camino Nuevo de Picanya' },
  { va: 'Camí de Barcelona', es: 'Camino de Barcelona' },
  { va: 'Camí de Montcada', es: 'Camino de Moncada' },
  { va: "Camí d'Alba", es: 'Camino de Alba' },
  { va: 'Tres Camins', es: 'Tres Caminos' },
  { va: "Forn d'Alcedo", es: 'Horno de Alcedo' },
  { va: 'Grup de Peixcadors', es: 'Grupo de Pescadores' },
  { va: 'Blocs Platja', es: 'Bloques Playa' },
  { va: 'Arts i Oficis', es: 'Artes y Oficios' },
  { va: 'Compromís de Casp', es: 'Compromiso de Caspe' },
  { va: 'Vall de la Ballestera', es: 'Valle de la Ballestera' },
  { va: 'La Guàrdia Civil', es: 'La Guardia Civil' },
  { va: 'Els Àngels', es: 'Los Ángeles' },
  { va: 'Els Lleons', es: 'Los Leones' },
  { va: 'El Brasil', es: 'Brasil' },
  { va: "L'Uruguai", es: 'Uruguay' },
  { va: "L'Equador", es: 'Ecuador' },
  { va: 'Barri de La Llum', es: 'Barrio de La Luz' },
  { va: 'Mercat de Castella', es: 'Mercado de Castilla' },
  { va: 'Baix-Mesó de Morella', es: 'Baja-Mesón de Morella' },
  { va: 'Dalt-Sant Tomàs', es: 'Alta-San Tomás' },
  { va: 'Reina-Pau-Sant Vicent', es: 'Reina-Paz-San Vicente' },
  { va: "Agustina d'Aragó", es: 'Agustina de Aragón' },
  { va: 'II República Espanyola', es: 'II República Española' },
];

// Single-word street types, titles, places, and given names (matched with Unicode word boundaries).
const WORD_PAIRS: TermPair[] = [
  { va: 'Plaça', es: 'Plaza' },
  { va: 'Avinguda', es: 'Avenida' },
  { va: 'Carrer', es: 'Calle' },
  { va: 'Camí', es: 'Camino' },
  { va: 'Albereda', es: 'Alameda' },
  { va: 'Mercat', es: 'Mercado' },
  { va: 'Barri', es: 'Barrio' },
  { va: 'Baró', es: 'Barón' },
  { va: 'Comte', es: 'Conde' },
  { va: 'Duc', es: 'Duque' },
  { va: 'Bisbe', es: 'Obispo' },
  { va: 'Arquebisbe', es: 'Arzobispo' },
  { va: 'Mestre', es: 'Maestro' },
  { va: 'Enginyer', es: 'Ingeniero' },
  { va: 'Arquitecte', es: 'Arquitecto' },
  { va: 'Gravador', es: 'Grabador' },
  { va: 'Músic', es: 'Músico' },
  { va: 'Literat', es: 'Literato' },
  { va: 'Litògraf', es: 'Litógrafo' },
  { va: 'Ministre', es: 'Ministro' },
  { va: 'Argenter', es: 'Platero' },
  { va: 'Pare', es: 'Padre' },
  { va: 'Fra', es: 'Fray' },
  { va: 'Misser', es: 'Micer' },
  { va: 'Primat', es: 'Primado' },
  { va: 'Erudit', es: 'Erudito' },
  { va: 'Heroi', es: 'Héroe' },
  { va: 'Convent', es: 'Convento' },
  { va: 'Castell', es: 'Castillo' },
  { va: 'Monestir', es: 'Monasterio' },
  { va: 'Església', es: 'Iglesia' },
  { va: 'Universitat', es: 'Universidad' },
  { va: 'Teatre', es: 'Teatro' },
  { va: 'Riu', es: 'Río' },
  { va: 'Serra', es: 'Sierra' },
  { va: 'Pont', es: 'Puente' },
  { va: 'Port', es: 'Puerto' },
  { va: 'Platja', es: 'Playa' },
  { va: 'Illes', es: 'Islas' },
  { va: 'Illa', es: 'Isla' },
  { va: 'Canàries', es: 'Canarias' },
  { va: 'Calàbria', es: 'Calabria' },
  { va: 'Lleons', es: 'Leones' },
  { va: 'Llorers', es: 'Laureles' },
  { va: 'Acàcies', es: 'Acacias' },
  { va: 'Cedre', es: 'Cedro' },
  { va: 'Carabasses', es: 'Calabazas' },
  { va: 'Ferros', es: 'Hierros' },
  { va: 'Carters', es: 'Carteros' },
  { va: 'Sapadors', es: 'Zapadores' },
  { va: 'Guardacostes', es: 'Guardacostas' },
  { va: 'Serrans', es: 'Serranos' },
  { va: 'Cases', es: 'Casas' },
  { va: 'Nord', es: 'Norte' },
  { va: 'Oest', es: 'Oeste' },
  { va: 'Socors', es: 'Socorro' },
  { va: 'Rosari', es: 'Rosario' },
  { va: 'Beneficència', es: 'Beneficencia' },
  { va: 'Miraculosa', es: 'Milagrosa' },
  { va: 'Trinitat', es: 'Trinidad' },
  { va: 'Visitació', es: 'Visitación' },
  { va: 'Assutzena', es: 'Azucena' },
  { va: 'Exposició', es: 'Exposición' },
  { va: 'Constitució', es: 'Constitución' },
  { va: 'França', es: 'Francia' },
  { va: 'Alemanya', es: 'Alemania' },
  { va: 'Catalunya', es: 'Cataluña' },
  { va: 'Castella', es: 'Castilla' },
  { va: 'Aragó', es: 'Aragón' },
  { va: 'Espanya', es: 'España' },
  { va: 'Suïssa', es: 'Suiza' },
  { va: 'Veneçuela', es: 'Venezuela' },
  { va: 'Hondures', es: 'Honduras' },
  { va: 'Xile', es: 'Chile' },
  { va: 'Conca', es: 'Cuenca' },
  { va: 'Cadis', es: 'Cádiz' },
  { va: 'Terol', es: 'Teruel' },
  { va: 'Màlaga', es: 'Málaga' },
  { va: 'Segòvia', es: 'Segovia' },
  { va: 'Castelló', es: 'Castellón' },
  { va: 'Sogorb', es: 'Segorbe' },
  { va: 'Borriana', es: 'Burriana' },
  { va: 'Iecla', es: 'Yecla' },
  { va: 'Xiva', es: 'Chiva' },
  { va: 'Xàtiva', es: 'Játiva' },
  { va: 'Oriola', es: 'Orihuela' },
  { va: 'Russafa', es: 'Ruzafa' },
  { va: 'Alboraia', es: 'Alboraya' },
  { va: 'Montcada', es: 'Moncada' },
  { va: 'Puçol', es: 'Puzol' },
  { va: 'Ajuntament', es: 'Ayuntamiento' },
  { va: 'Pius', es: 'Pío' },
  { va: 'Calixt', es: 'Calixto' },
  { va: 'Ciril', es: 'Cirilo' },
  { va: 'Lluís', es: 'Luis' },
  { va: 'Josep', es: 'José' },
  { va: 'Vicent', es: 'Vicente' },
  { va: 'Carles', es: 'Carlos' },
  { va: 'Francesc', es: 'Francisco' },
  { va: 'Jaume', es: 'Jaime' },
  { va: 'Pere', es: 'Pedro' },
  { va: 'Joan', es: 'Juan' },
  { va: 'Enric', es: 'Enrique' },
  { va: 'Miquel', es: 'Miguel' },
  { va: 'Ferran', es: 'Fernando' },
  { va: 'Ramon', es: 'Ramón' },
  { va: 'Andreu', es: 'Andrés' },
  { va: 'Agustí', es: 'Agustín' },
  { va: 'Joaquim', es: 'Joaquín' },
  { va: 'Nicolau', es: 'Nicolás' },
  { va: 'Maties', es: 'Matías' },
  { va: 'Emili', es: 'Emilio' },
  { va: 'Marià', es: 'Mariano' },
  { va: 'Maximilià', es: 'Maximiliano' },
  { va: 'Hipòlit', es: 'Hipólito' },
  { va: 'Evarist', es: 'Evaristo' },
  { va: 'Frederic', es: 'Federico' },
  { va: 'Alfred', es: 'Alfredo' },
  { va: 'Pasqual', es: 'Pascual' },
  { va: 'Tomàs', es: 'Tomás' },
  { va: 'Llorenç', es: 'Lorenzo' },
  { va: 'Pelai', es: 'Pelayo' },
  { va: 'Empar', es: 'Amparo' },
  { va: 'València', es: 'Valencia' },
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildBoundaryRegex(term: string): RegExp {
  // Match whole term with Unicode-aware non-letter boundaries so accents & hyphenated names work cleanly.
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(term)}(?![\\p{L}\\p{N}])`, 'giu');
}

const VA_TO_ES_RULES = [...PHRASE_PAIRS, ...WORD_PAIRS].map((pair) => ({
  regex: buildBoundaryRegex(pair.va),
  replacement: pair.es,
}));

const ES_TO_VA_RULES = [...PHRASE_PAIRS, ...WORD_PAIRS].map((pair) => ({
  regex: buildBoundaryRegex(pair.es),
  replacement: pair.va,
}));

/** Converts a Valencian street/commission name into natural Spanish. */
export function toSpanishCommissionName(name: string): string {
  let out = name;
  for (const rule of VA_TO_ES_RULES) {
    out = out.replace(rule.regex, rule.replacement);
  }
  return out;
}

/** Converts a Spanish street/commission name into natural Valencian. */
export function toValencianCommissionName(name: string): string {
  let out = name;
  for (const rule of ES_TO_VA_RULES) {
    out = out.replace(rule.regex, rule.replacement);
  }
  return out;
}

/**
 * Formats a València street/commission name for the active UI language:
 * - `va` (Valencià) -> Valencian form
 * - `es` and any other language (`en`, `fr`, `de`, `it`) -> Spanish form
 */
export function localizeCommissionName(name: string | null | undefined, language: Language): string {
  if (!name) return '';
  return language === 'va' ? toValencianCommissionName(name) : toSpanishCommissionName(name);
}

/** Strips accents, apostrophes, and punctuation for fast accent-insensitive search. */
export function foldForSearch(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/·/g, '')
    .replace(/['’`\-_/.,;:()«»"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SEARCH_STOPWORDS = new Set([
  'de',
  'del',
  'la',
  'el',
  'los',
  'las',
  'els',
  'les',
  'l',
  'd',
  'i',
  'y',
  'en',
  'a',
  'al',
  'falla',
]);

/**
 * Builds a bilingual folded haystack combining original, Spanish, and Valencian forms
 * so searching "islas" matches "Illes Canàries", "ayuntamiento" matches "Ajuntament", etc.
 */
export function buildBilingualSearchHaystack(fields: Array<string | number | null | undefined>): string {
  const joined = fields
    .filter((f): f is string | number => f !== null && f !== undefined && String(f).trim().length > 0)
    .map(String)
    .join(' ');
  if (!joined) return '';
  const orig = foldForSearch(joined);
  const es = foldForSearch(toSpanishCommissionName(joined));
  const va = foldForSearch(toValencianCommissionName(joined));
  return `${orig} ${es} ${va}`;
}

/**
 * Expands a single folded query token to its folded bilingual (ES <-> VA) equivalents ONCE
 * before scanning thousands of catalog rows (turns 51k-row bilingual scans from ~30s to ~30ms!).
 */
const BILINGUAL_TOKEN_MAP: Map<string, Set<string>> = (() => {
  const map = new Map<string, Set<string>>();
  const addLink = (a: string, b: string) => {
    const fa = foldForSearch(a);
    const fb = foldForSearch(b);
    if (!fa || !fb || fa === fb) return;
    if (!map.has(fa)) map.set(fa, new Set([fa]));
    if (!map.has(fb)) map.set(fb, new Set([fb]));
    map.get(fa)!.add(fb);
    map.get(fb)!.add(fa);
  };
  for (const p of WORD_PAIRS) {
    addLink(p.va, p.es);
  }
  for (const p of PHRASE_PAIRS) {
    addLink(p.va, p.es);
    const vaWords = foldForSearch(p.va).split(' ').filter((w) => w.length >= 3 && !SEARCH_STOPWORDS.has(w));
    const esWords = foldForSearch(p.es).split(' ').filter((w) => w.length >= 3 && !SEARCH_STOPWORDS.has(w));
    if (vaWords.length === esWords.length) {
      for (let i = 0; i < vaWords.length; i++) {
        addLink(vaWords[i], esWords[i]);
      }
    }
  }
  return map;
})();

export function expandBilingualTokenVariants(token: string): string[] {
  const folded = foldForSearch(token);
  if (!folded) return [];
  const variants = new Set<string>([folded]);
  const direct = BILINGUAL_TOKEN_MAP.get(folded);
  if (direct) {
    for (const v of direct) variants.add(v);
  }
  // Prefix lookup for partial typing (e.g. "isla" -> "illes", "ajunt" -> "ayunt")
  if (folded.length >= 4 && !direct) {
    for (const [k, vals] of BILINGUAL_TOKEN_MAP.entries()) {
      if (k.startsWith(folded)) {
        for (const v of vals) variants.add(v);
      }
    }
  }
  return Array.from(variants);
}

/**
 * Checks if all meaningful tokens of `query` match `fields` in either Spanish or Valencian
 * (accent-insensitive, apostrophe-insensitive).
 */
export function matchesBilingualQuery(
  fields: Array<string | number | null | undefined>,
  query: string
): boolean {
  const qFolded = foldForSearch(query);
  if (!qFolded) return true;

  const rawTokens = qFolded.split(' ').filter(Boolean);
  const meaningful = rawTokens.filter((tok) => tok.length >= 2 && !SEARCH_STOPWORDS.has(tok));
  const tokens = meaningful.length > 0 ? meaningful : rawTokens;

  const joined = fields
    .filter((f): f is string | number => f !== null && f !== undefined && String(f).trim().length > 0)
    .map(String)
    .join(' ');
  const haystack = foldForSearch(joined);
  if (!haystack) return false;

  return tokens.every((tok) => {
    const variants = expandBilingualTokenVariants(tok);
    return variants.some((v) => haystack.includes(v));
  });
}
