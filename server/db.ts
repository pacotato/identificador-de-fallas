import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { expandBilingualTokenVariants, foldForSearch, matchesBilingualQuery } from './valencia-names.js';
import type {
  ArchivedFalla,
  DatabaseStats,
  FallaCategory,
  HistoricalFallaRecord,
  NearbyCommission,
  OfficialFallaRecord,
  ReferenceImageRecord,
  ReferenceSource,
  VisualSignature,
} from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const dataDir = path.join(projectRoot, 'data');
const dbPath = path.join(dataDir, 'identificador-de-fallas.db');
const seedPath = path.join(projectRoot, 'seed', 'identificador-de-fallas-seed.json.gz');

const VALENCIA_GRANDES_URL =
  'https://geoportal.valencia.es/server/rest/services/OPENDATA/Turismo/MapServer/215/query?where=1=1&outFields=*&f=geojson';
const VALENCIA_INFANTILES_URL =
  'https://geoportal.valencia.es/server/rest/services/OPENDATA/Turismo/MapServer/0/query?where=1=1&outFields=*&f=geojson';

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS official_catalog (
      id TEXT PRIMARY KEY,
      censo_id INTEGER NOT NULL,
      category TEXT NOT NULL,
      year INTEGER,
      commission TEXT NOT NULL,
      artist TEXT,
      motto TEXT,
      section TEXT,
      founding_year INTEGER,
      boceto_url TEXT,
      lat REAL,
      lng REAL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_official_commission ON official_catalog(commission);
    CREATE INDEX IF NOT EXISTS idx_official_artist ON official_catalog(artist);

    CREATE TABLE IF NOT EXISTS historical_fallas (
      id TEXT PRIMARY KEY,
      year INTEGER NOT NULL,
      commission TEXT NOT NULL,
      artist TEXT,
      motto TEXT,
      category TEXT NOT NULL DEFAULT 'grande',
      section TEXT,
      award TEXT,
      source_url TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_hist_year ON historical_fallas(year);
    CREATE INDEX IF NOT EXISTS idx_hist_commission ON historical_fallas(commission);

    CREATE TABLE IF NOT EXISTS archived_fallas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      year INTEGER,
      artist TEXT,
      commission TEXT NOT NULL,
      motto TEXT,
      category TEXT NOT NULL DEFAULT 'grande',
      section TEXT,
      award TEXT,
      neighborhood TEXT,
      notes TEXT,
      thumb_data_url TEXT NOT NULL,
      dhash TEXT NOT NULL,
      color_vec TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reference_images (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      title TEXT NOT NULL,
      year INTEGER,
      commission TEXT,
      artist TEXT,
      motto TEXT,
      category TEXT NOT NULL DEFAULT 'grande',
      section TEXT,
      page_url TEXT NOT NULL,
      thumb_url TEXT NOT NULL,
      lat REAL,
      lng REAL,
      dhash TEXT NOT NULL,
      color_vec TEXT NOT NULL,
      indexed_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ref_source ON reference_images(source);
    CREATE INDEX IF NOT EXISTS idx_ref_year ON reference_images(year);

    CREATE TABLE IF NOT EXISTS community_confirmations (
      id TEXT PRIMARY KEY,
      year INTEGER,
      artist TEXT,
      commission TEXT NOT NULL,
      motto TEXT,
      category TEXT NOT NULL DEFAULT 'grande',
      section TEXT,
      award TEXT,
      neighborhood TEXT,
      summary TEXT,
      reference_image_url TEXT NOT NULL,
      reference_page_url TEXT,
      dhash TEXT NOT NULL,
      color_vec TEXT NOT NULL,
      ai_visual_score INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      confirmations_count INTEGER NOT NULL DEFAULT 1,
      voter_hashes TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_comm_status ON community_confirmations(status);

    CREATE TABLE IF NOT EXISTS community_rejections (
      id TEXT PRIMARY KEY,
      dhash TEXT NOT NULL,
      color_vec TEXT NOT NULL,
      rejected_year INTEGER,
      rejected_commission TEXT,
      rejected_motto TEXT,
      rejected_image_url TEXT,
      rejections_count INTEGER NOT NULL DEFAULT 1,
      voter_hashes TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_rej_dhash ON community_rejections(dhash);

    CREATE TABLE IF NOT EXISTS gallery_photo_rejections (
      id TEXT PRIMARY KEY,
      falla_key TEXT NOT NULL,
      commission TEXT,
      year INTEGER,
      image_url TEXT NOT NULL,
      rejections_count INTEGER NOT NULL DEFAULT 1,
      voter_hashes TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_gal_rej_key ON gallery_photo_rejections(falla_key);
  `);

  // Non-breaking schema upgrade for optional multi-hash columns (vertical vHash + top-60% remate topHash)
  for (const colDef of ['v_dhash TEXT', 'top_dhash TEXT']) {
    try {
      db.exec(`ALTER TABLE reference_images ADD COLUMN ${colDef}`);
    } catch {
      // Column already exists
    }
  }

  removeGeologicalNoiseRows(db);

  dbInstance = db;
  return db;
}

/**
 * Removes exact duplicate `thumb_url` rows (e.g. reused commission shields/news thumbnails
 * on distritofallas), keeping the single row with the richest metadata per URL.
 */
export function deduplicateReferenceImagesByThumbUrl(db?: DatabaseSync): number {
  const target = db ?? getDb();
  const dupUrls = target
    .prepare(
      `SELECT thumb_url
       FROM reference_images
       WHERE thumb_url IS NOT NULL AND thumb_url != ''
       GROUP BY thumb_url
       HAVING COUNT(*) > 1`
    )
    .all() as Array<{ thumb_url: string }>;

  if (dupUrls.length === 0) return 0;

  const getRows = target.prepare(
    `SELECT id, source, title, year, commission, artist, motto, section
     FROM reference_images
     WHERE thumb_url = ?`
  );
  const delRow = target.prepare('DELETE FROM reference_images WHERE id = ?');

  const scoreRow = (r: {
    source: string;
    title: string;
    year: number | null;
    commission: string | null;
    artist: string | null;
    motto: string | null;
    section: string | null;
  }): number => {
    let s = 0;
    if (r.year) s += 3;
    if (r.commission) s += 4;
    if (r.artist) s += 5;
    if (r.motto) s += 3;
    if (r.section) s += 2;
    if (!/\[esb[oòó]s\]|\bbocet/i.test(r.title)) s += 2;
    if (r.source === 'bdfallas' || r.source === 'totfalles' || r.source === 'loratpenat' || r.source === 'jcf') s += 4;
    return s;
  };

  let removed = 0;
  target.exec('BEGIN');
  try {
    for (const d of dupUrls) {
      const rows = getRows.all(d.thumb_url) as Array<{
        id: string;
        source: string;
        title: string;
        year: number | null;
        commission: string | null;
        artist: string | null;
        motto: string | null;
        section: string | null;
      }>;
      if (rows.length <= 1) continue;
      rows.sort((a, b) => scoreRow(b) - scoreRow(a));
      for (let i = 1; i < rows.length; i++) {
        delRow.run(rows[i].id);
        removed += 1;
      }
    }
    target.exec('COMMIT');
  } catch (err) {
    target.exec('ROLLBACK');
    throw err;
  }
  if (removed > 0) invalidateDHashCache();
  return removed;
}

export function upsertReferenceMultiHashesBatch(
  items: Array<{ id: string; vHash: string; topHash: string }>
): number {
  if (items.length === 0) return 0;
  const db = getDb();
  const stmt = db.prepare('UPDATE reference_images SET v_dhash = ?, top_dhash = ? WHERE id = ?');
  db.exec('BEGIN');
  try {
    for (const item of items) {
      stmt.run(item.vHash, item.topHash, item.id);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  invalidateDHashCache();
  return items.length;
}

/**
 * Deletes confirmed non-Falla geological fault entries pulled from Wikimedia Commons
 * (where Spanish "falla" collides with geological "fault" / "falla de la Sierra del Camorro").
 * Leaves authentic València Fallas records (e.g. "Sierra Martés", "Celso Sierra", "Arquitecte") untouched.
 */
export function removeGeologicalNoiseRows(db?: DatabaseSync): number {
  const target = db ?? getDb();
  const res = target
    .prepare(
      `DELETE FROM reference_images
       WHERE (source = 'wikimedia'
         AND (
           lower(title) LIKE '%sierra del camorro%'
           OR lower(title) LIKE '%nootka fault%'
           OR lower(title) LIKE '%riding the fault%'
           OR lower(title) LIKE '%geological fault%'
           OR lower(title) LIKE '%san andreas fault%'
           OR lower(title) LIKE '%fault line%'
           OR lower(title) LIKE '%anticlinal%'
           OR lower(title) LIKE '%cabalgamiento%'
           OR lower(title) LIKE '%casal falla%'
         ))
       OR (source = 'donfalleret'
         AND year IS NULL
         AND (
           lower(title) LIKE '%recepcion a la virgen%'
           OR lower(title) LIKE '%gala %aniversario%'
           OR lower(title) LIKE '%presentacion libro%'
           OR lower(title) LIKE '%proclamacion %'
           OR lower(title) LIKE '%momentos de la actuacion%'
           OR lower(title) LIKE '%semana cultural%'
           OR lower(title) LIKE '%al frente de una falla%'
           OR lower(title) LIKE '%exposicion 150 aniversario%'
           OR lower(title) LIKE '%exposicion 50 aniversario%'
         ))
       OR (source = 'distritofallas'
         AND commission IS NULL
         AND (
           lower(title) LIKE '%maestro mayor%'
           OR lower(title) LIKE '%gremio quiere pasta%'
           OR lower(title) LIKE '%gremio denuncia%'
           OR lower(title) LIKE '%gremio de artistas falleros vuelve a expojove%'
           OR lower(title) LIKE '%gremio lleva%'
           OR lower(title) LIKE '%gremio premiar%'
           OR lower(title) LIKE '%gremio está de fiesta%'
           OR lower(title) LIKE '%gremio esta de fiesta%'
           OR lower(title) LIKE '%saca promesas a vox%'
           OR lower(title) LIKE '%mal rollo entre diputaci%'
           OR lower(title) LIKE '%manual de contrataci%'
           OR lower(title) LIKE '%mig any%'
           OR lower(title) LIKE '%festa per a tots%'
           OR lower(title) LIKE '%se queda con las marcas%'
         ))`
    )
    .run();
  invalidateDHashCache();
  return Number(res.changes ?? 0);
}

/**
 * Decodes numeric HTML entities (e.g. &#8230;, &#34;, &#8217;) left inside reference_images
 * text columns so keyword searches and displayed titles stay clean.
 */
export function decodeHtmlEntitiesInReferenceImages(db?: DatabaseSync): number {
  const target = db ?? getDb();
  const decode = (s: string | null): string | null => {
    if (!s || !s.includes('&#')) return s;
    return s
      .replace(/&#(\d+);/g, (_m, code) => String.fromCodePoint(Number(code)))
      .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/\s+/g, ' ')
      .trim();
  };
  const rows = target
    .prepare(
      `SELECT id, title, commission, artist, motto, section
       FROM reference_images
       WHERE title LIKE '%&#%' OR commission LIKE '%&#%' OR artist LIKE '%&#%' OR motto LIKE '%&#%'`
    )
    .all() as Array<{
    id: string;
    title: string;
    commission: string | null;
    artist: string | null;
    motto: string | null;
    section: string | null;
  }>;
  if (rows.length === 0) return 0;
  const upd = target.prepare(
    'UPDATE reference_images SET title = ?, commission = ?, artist = ?, motto = ?, section = ? WHERE id = ?'
  );
  let updated = 0;
  target.exec('BEGIN');
  try {
    for (const r of rows) {
      const t = decode(r.title) ?? r.title;
      const c = decode(r.commission);
      const a = decode(r.artist);
      const m = decode(r.motto);
      const s = decode(r.section);
      if (t !== r.title || c !== r.commission || a !== r.artist || m !== r.motto || s !== r.section) {
        upd.run(t, c, a, m, s, r.id);
        updated += 1;
      }
    }
    target.exec('COMMIT');
  } catch (err) {
    target.exec('ROLLBACK');
    throw err;
  }
  return updated;
}

interface GeoJsonFeature {
  geometry?: {
    type?: string;
    coordinates?: [number, number];
  } | null;
  properties?: Record<string, unknown>;
}

interface GeoJsonCollection {
  features?: GeoJsonFeature[];
}

function cleanText(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.replace(/\s+/g, ' ').trim();
  if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'null') return null;
  return trimmed;
}

function extractYearFromBoceto(url: string | null): number | null {
  if (!url) return null;
  const match = url.match(/\/(20\d{2})_\d+_/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return parsed >= 2000 && parsed <= 2100 ? parsed : null;
}

function parseGeoJsonLayer(
  collection: GeoJsonCollection,
  category: 'grande' | 'infantil'
): OfficialFallaRecord[] {
  const features = Array.isArray(collection.features) ? collection.features : [];
  const records: OfficialFallaRecord[] = [];

  for (const feature of features) {
    const props = feature.properties ?? {};
    const censoId = Number(props.id_falla);
    const commission = cleanText(props.nombre);
    if (!Number.isFinite(censoId) || !commission) continue;

    const rawBoceto = cleanText(props.boceto);
    const bocetoUrl = rawBoceto ? rawBoceto.replace(/^http:\/\//i, 'https://') : null;
    const year = extractYearFromBoceto(bocetoUrl);
    const coords = feature.geometry?.coordinates;
    const lng = Array.isArray(coords) && typeof coords[0] === 'number' ? coords[0] : null;
    const lat = Array.isArray(coords) && typeof coords[1] === 'number' ? coords[1] : null;

    const foundingYear =
      typeof props.anyo_fundacion === 'number' && props.anyo_fundacion > 1700
        ? props.anyo_fundacion
        : null;

    records.push({
      id: `${category}-${censoId}`,
      censoId,
      category,
      year,
      commission,
      artist: cleanText(props.artista),
      motto: cleanText(props.lema),
      section: cleanText(props.seccion),
      foundingYear,
      bocetoUrl,
      lat,
      lng,
    });
  }

  return records;
}

export async function syncValenciaOpenData(): Promise<DatabaseStats> {
  const [grandesRes, infantilesRes] = await Promise.all([
    fetch(VALENCIA_GRANDES_URL, { signal: AbortSignal.timeout(20000) }),
    fetch(VALENCIA_INFANTILES_URL, { signal: AbortSignal.timeout(20000) }),
  ]);

  if (!grandesRes.ok || !infantilesRes.ok) {
    throw new Error(
      `No se pudo descargar el catálogo oficial del Geoportal de València (HTTP ${grandesRes.status}/${infantilesRes.status}).`
    );
  }

  const [grandesJson, infantilesJson] = (await Promise.all([
    grandesRes.json(),
    infantilesRes.json(),
  ])) as [GeoJsonCollection, GeoJsonCollection];

  const records = [
    ...parseGeoJsonLayer(grandesJson, 'grande'),
    ...parseGeoJsonLayer(infantilesJson, 'infantil'),
  ];

  const db = getDb();
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM official_catalog');
    const insert = db.prepare(`
      INSERT INTO official_catalog (
        id, censo_id, category, year, commission, artist, motto, section,
        founding_year, boceto_url, lat, lng, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const rec of records) {
      insert.run(
        rec.id,
        rec.censoId,
        rec.category,
        rec.year,
        rec.commission,
        rec.artist,
        rec.motto,
        rec.section,
        rec.foundingYear,
        rec.bocetoUrl,
        rec.lat,
        rec.lng,
        now
      );
    }

    db.prepare(`INSERT OR REPLACE INTO meta (key, value) VALUES ('last_official_sync', ?)`).run(now);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return getDatabaseStats();
}

export function replaceHistoricalFallas(records: HistoricalFallaRecord[]): DatabaseStats {
  const db = getDb();
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM historical_fallas');
    const insert = db.prepare(`
      INSERT OR REPLACE INTO historical_fallas (
        id, year, commission, artist, motto, category, section, award, source_url, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const rec of records) {
      insert.run(
        rec.id,
        rec.year,
        rec.commission,
        rec.artist,
        rec.motto,
        rec.category,
        rec.section,
        rec.award,
        rec.sourceUrl,
        now
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return getDatabaseStats();
}

export function searchHistoricalFallas(query: string, limit = 40): HistoricalFallaRecord[] {
  const db = getDb();
  const q = query.trim();

  type HistRow = {
    id: string;
    year: number;
    commission: string;
    artist: string | null;
    motto: string | null;
    category: FallaCategory;
    section: string | null;
    award: string | null;
    source_url: string;
  };

  let rows: HistRow[];
  if (q.length > 0) {
    const allRows = db
      .prepare(
        `SELECT id, year, commission, artist, motto, category, section, award, source_url
         FROM historical_fallas
         ORDER BY year DESC, commission ASC`
      )
      .all() as HistRow[];
    rows = [];
    for (const r of allRows) {
      if (matchesBilingualQuery([r.commission, r.artist, r.motto, r.section, r.year], q)) {
        rows.push(r);
        if (rows.length >= limit) break;
      }
    }
  } else {
    rows = db
      .prepare(
        `SELECT id, year, commission, artist, motto, category, section, award, source_url
         FROM historical_fallas
         ORDER BY year DESC, commission ASC
         LIMIT ?`
      )
      .all(limit) as HistRow[];
  }

  return rows.map((r) => ({
    id: r.id,
    year: r.year,
    commission: r.commission,
    artist: r.artist,
    motto: r.motto,
    category: r.category,
    section: r.section,
    award: r.award,
    sourceUrl: r.source_url,
  }));
}

export interface ParsedUserHintFilters {
  yearMin: number | null;
  yearMax: number | null;
  exactYear: number | null;
  category: FallaCategory | null;
  cleanTokens: string[];
  hasStructuredFilter: boolean;
}

const HINT_FILLER_WORDS = new Set([
  'falla',
  'fallas',
  'falles',
  'valencia',
  'monumento',
  'ninot',
  'ninots',
  'creo',
  'parece',
  'puede',
  'podria',
  'quizas',
  'quiza',
  'sobre',
  'cerca',
  'zona',
  'barrio',
  'barri',
  'calle',
  'carrer',
  'plaza',
  'placa',
  'anos',
  'anys',
  'ano',
  'any',
  'decada',
  'epoc',
  'epoca',
  'años',
  'año',
  'grande',
  'gran',
  'mayor',
  'adulta',
  'principal',
  'infantil',
  'xiqueta',
  'chica',
  'pequena',
  'esta',
  'este',
  'para',
  'entre',
  'unos',
  'unas',
  'desde',
  'hasta',
  'think',
  'maybe',
  'around',
  'near',
  'years',
  'decade',
  'kids',
  'children',
  'large',
  'small',
]);

/**
 * Parses natural-language user hints into hard structured filters (exact year, decade range,
 * modality grande/infantil) plus clean searchable commission/artist/neighborhood tokens.
 */
export function parseUserHintFilters(hint?: string): ParsedUserHintFilters {
  if (!hint || !hint.trim()) {
    return {
      yearMin: null,
      yearMax: null,
      exactYear: null,
      category: null,
      cleanTokens: [],
      hasStructuredFilter: false,
    };
  }

  const norm = normalizeForCompare(hint);
  let yearMin: number | null = null;
  let yearMax: number | null = null;
  let exactYear: number | null = null;
  let category: FallaCategory | null = null;

  // 1) Category (infantil vs grande)
  if (/\b(infantil|infantils|xiqueta|chica|pequena|kids|children|kinder)\b/.test(norm)) {
    category = 'infantil';
  } else if (/\b(grande|gran|mayor|adulta|principal|major)\b/.test(norm)) {
    category = 'grande';
  }

  // 2) Explicit 4-digit year range (e.g. "1980-1985", "entre 1975 y 1982")
  const rangeMatch = norm.match(/\b(18[8-9]\d|19\d{2}|20[0-3]\d)\s*(?:a|y|al|to|and|\s)\s*(18[8-9]\d|19\d{2}|20[0-3]\d)\b/);
  if (rangeMatch) {
    const y1 = Number(rangeMatch[1]);
    const y2 = Number(rangeMatch[2]);
    yearMin = Math.min(y1, y2);
    yearMax = Math.max(y1, y2);
  }

  // 3) Decades (e.g. "años 80", "anys 90", "80s", "1980s", "decada de los 70", "ochenta", "vuitanta")
  if (yearMin === null) {
    const decade4Match = norm.match(/\b(19[3-9]0|20[0-2]0)s\b/);
    const decadePrefixMatch = norm.match(/\b(?:anos|anys|decada|los|els|las|les|epoc|epoca)\s+(?:de\s+)?(?:los\s+|els\s+)?(30|40|50|60|70|80|90|2000|2010|2020)s?\b/);
    const decadeShortSMatch = norm.match(/\b(30|40|50|60|70|80|90)s\b/);
    const wordDecades: Array<[RegExp, number]> = [
      [/\b(cuarenta|quaranta|forties)\b/, 1940],
      [/\b(cincuenta|cinquanta|fifties)\b/, 1950],
      [/\b(sesenta|seixanta|sixties)\b/, 1960],
      [/\b(setenta|setanta|seventies)\b/, 1970],
      [/\b(ochenta|vuitanta|eighties)\b/, 1980],
      [/\b(noventa|noranta|nineties)\b/, 1990],
    ];

    let startDecade: number | null = null;
    if (decade4Match) {
      startDecade = Number(decade4Match[1]);
    } else if (decadePrefixMatch) {
      const n = Number(decadePrefixMatch[1]);
      startDecade = n >= 1900 ? n : 1900 + n;
    } else if (decadeShortSMatch) {
      startDecade = 1900 + Number(decadeShortSMatch[1]);
    } else {
      for (const [re, dec] of wordDecades) {
        if (re.test(norm)) {
          startDecade = dec;
          break;
        }
      }
    }

    if (startDecade !== null) {
      yearMin = startDecade;
      yearMax = startDecade + 9;
    }
  }

  // 4) Exact 4-digit year (e.g. "1981", "2024")
  if (yearMin === null) {
    const exactMatch = norm.match(/\b(18[8-9]\d|19\d{2}|20[0-3]\d)\b/);
    if (exactMatch) {
      exactYear = Number(exactMatch[1]);
      yearMin = exactYear;
      yearMax = exactYear;
    }
  }

  // 5) Short 2-digit year (e.g. "del 92", "ano 84", "en el 78")
  if (yearMin === null) {
    const shortYrMatch = norm.match(/\b(?:del|ano|any|en el|l)\s+(\d{2})\b/);
    if (shortYrMatch) {
      const n = Number(shortYrMatch[1]);
      // Don't treat "del 80" if user didn't say "anos" — wait, "del 92" -> 1992, "del 04" -> 2004
      const fullYear = n <= 30 ? 2000 + n : 1900 + n;
      exactYear = fullYear;
      yearMin = fullYear;
      yearMax = fullYear;
    }
  }

  // 6) Remaining clean tokens for bilingual commission / artist / neighborhood / motto search
  const rawTokens = norm.split(' ').filter((w) => {
    if (w.length < 3) return false;
    if (/^\d{2,4}s?$/.test(w)) return false;
    if (HINT_FILLER_WORDS.has(w)) return false;
    if (/^(cuarenta|quaranta|cincuenta|cinquanta|sesenta|seixanta|setenta|setanta|ochenta|vuitanta|noventa|noranta|forties|fifties|sixties|seventies|eighties|nineties)$/.test(w)) {
      return false;
    }
    return true;
  });

  const cleanTokens = Array.from(new Set(rawTokens)).slice(0, 8);
  const hasStructuredFilter = Boolean(yearMin !== null || category !== null || cleanTokens.length > 0);

  return {
    yearMin,
    yearMax,
    exactYear,
    category,
    cleanTokens,
    hasStructuredFilter,
  };
}

export interface CatalogFilteredHit {
  source: 'Histórico Wikipedia' | 'Open Data València' | 'Banco de Imágenes';
  year: number | null;
  commission: string;
  artist: string | null;
  motto: string | null;
  category: FallaCategory;
  section: string | null;
  url?: string;
  thumbUrl?: string;
}

/**
 * Searches ALL 3 local tables (Historical 1887-2026, Open Data València, AND all 51,000+ reference_images)
 * with optional hard year/decade & modality filters and bilingual ES <-> VA matching.
 */
export function searchCatalogByFilters(params: {
  keywords: string[];
  yearMin?: number | null;
  yearMax?: number | null;
  category?: FallaCategory | null;
  limit?: number;
}): CatalogFilteredHit[] {
  const limit = params.limit ?? 10;
  const STOPWORDS = new Set([
    'falla',
    'fallas',
    'falles',
    'valencia',
    'monumento',
    'ninot',
    'ninots',
    'grande',
    'infantil',
    'figura',
    'figuras',
    'plaza',
    'placa',
    'calle',
    'carrer',
    'edificio',
    'edificios',
    'remate',
    'color',
    'colores',
    'foto',
    'imagen',
    'ano',
    'anos',
    'any',
    'anys',
  ]);

  const tokens = Array.from(
    new Set(
      params.keywords
        .flatMap((k) => normalizeForCompare(k).split(' '))
        .filter((w) => w.length >= 3 && !STOPWORDS.has(w) && !/^\d{1,2}$/.test(w))
    )
  ).slice(0, 10);

  const hasYearFilter = typeof params.yearMin === 'number' && typeof params.yearMax === 'number';
  const hasCatFilter = params.category === 'grande' || params.category === 'infantil';

  if (tokens.length === 0 && !hasYearFilter) return [];

  const db = getDb();
  const scored: Array<CatalogFilteredHit & { score: number }> = [];

  const tokenVariants = tokens.map((tok) => ({
    tok,
    weight: tok.length >= 5 ? 1.5 : 1,
    variants: expandBilingualTokenVariants(tok),
  }));

  const scoreFields = (fields: Array<string | number | null | undefined>, motto?: string | null): number => {
    if (tokenVariants.length === 0) return 1;
    const joined = fields
      .filter((f): f is string | number => f !== null && f !== undefined && String(f).trim().length > 0)
      .map(String)
      .join(' ');
    const hay = foldForSearch(joined);
    if (!hay) return 0;

    let hits = 0;
    for (const tv of tokenVariants) {
      if (tv.variants.some((v) => hay.includes(v))) {
        hits += tv.weight;
      }
    }
    if (hits > 0 && motto) {
      const mNorm = foldForSearch(motto);
      for (const tv of tokenVariants) {
        if (tv.tok.length >= 4 && tv.variants.some((v) => mNorm.includes(v))) {
          hits += 1.5;
        }
      }
    }
    return hits;
  };

  // Build SQL WHERE clauses so SQLite only scans the relevant year/category slice
  const buildWhere = (tableHasCategory = true): { sql: string; args: Array<string | number> } => {
    const clauses: string[] = [];
    const args: Array<string | number> = [];
    if (hasYearFilter) {
      clauses.push('year >= ? AND year <= ?');
      args.push(params.yearMin as number, params.yearMax as number);
    }
    if (tableHasCategory && hasCatFilter) {
      clauses.push('category = ?');
      args.push(params.category as string);
    }
    return {
      sql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
      args,
    };
  };

  // 1) Historical Fallas (4,113 records: 1887–2026)
  const wHist = buildWhere(true);
  const histRows = db
    .prepare(
      `SELECT year, commission, artist, motto, category, section, source_url
       FROM historical_fallas ${wHist.sql}`
    )
    .all(...wHist.args) as Array<{
    year: number;
    commission: string;
    artist: string | null;
    motto: string | null;
    category: FallaCategory;
    section: string | null;
    source_url: string;
  }>;

  for (const r of histRows) {
    const hits = scoreFields([r.commission, r.artist, r.motto, r.year], r.motto);
    if (hits > 0) {
      scored.push({
        score: hits * 3.2 + (r.artist ? 0.6 : 0) + (r.motto ? 0.4 : 0),
        source: 'Histórico Wikipedia',
        year: r.year,
        commission: r.commission,
        artist: r.artist,
        motto: r.motto,
        category: r.category,
        section: r.section,
        url: r.source_url,
      });
    }
  }

  // 2) Official València Open Data catalog (690 records)
  const wOff = buildWhere(true);
  const offRows = db
    .prepare(
      `SELECT year, commission, artist, motto, category, section, boceto_url
       FROM official_catalog ${wOff.sql}`
    )
    .all(...wOff.args) as Array<{
    year: number | null;
    commission: string;
    artist: string | null;
    motto: string | null;
    category: FallaCategory;
    section: string | null;
    boceto_url: string | null;
  }>;

  for (const r of offRows) {
    const hits = scoreFields([r.commission, r.artist, r.motto, r.year], r.motto);
    if (hits > 0) {
      scored.push({
        score: hits * 2.5 + (r.artist ? 0.5 : 0),
        source: 'Open Data València',
        year: r.year,
        commission: r.commission,
        artist: r.artist,
        motto: r.motto,
        category: r.category,
        section: r.section,
        url: r.boceto_url ?? undefined,
        thumbUrl: r.boceto_url ?? undefined,
      });
    }
  }

  // 3) ALL 51,000+ Reference Images across all 14 public sources (BDFallas, Wikimedia, Cendra, TotFalles, Distrito, etc.)
  const wRef = buildWhere(true);
  const refRows = db
    .prepare(
      `SELECT year, title, commission, artist, motto, category, section, page_url, thumb_url, source
       FROM reference_images ${wRef.sql}`
    )
    .all(...wRef.args) as Array<{
    year: number | null;
    title: string;
    commission: string | null;
    artist: string | null;
    motto: string | null;
    category: FallaCategory;
    section: string | null;
    page_url: string;
    thumb_url: string;
    source: ReferenceSource;
  }>;

  for (const r of refRows) {
    const hits = scoreFields([r.commission, r.title, r.artist, r.motto, r.year], r.motto);
    if (hits > 0) {
      const isRealPhoto =
        r.source !== 'valencia_boceto' &&
        !/\[esb[oòó]s\]|\bbocet|\besb[oòó]s/i.test(`${r.title} ${r.thumb_url}`);
      const metaBonus = (r.artist ? 0.8 : 0) + (r.motto ? 0.6 : 0) + (isRealPhoto ? 0.8 : 0);
      scored.push({
        score: hits * 2.4 + metaBonus,
        source: 'Banco de Imágenes',
        year: r.year,
        commission: r.commission ?? r.title,
        artist: r.artist,
        motto: r.motto ?? null,
        category: r.category,
        section: r.section,
        url: r.page_url,
        thumbUrl: r.thumb_url,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const seenKey = new Set<string>();
  const unique: CatalogFilteredHit[] = [];
  for (const item of scored) {
    const key = `${item.year ?? 'x'}-${normalizeForCompare(item.commission)}-${normalizeForCompare(item.motto ?? '')}`;
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    unique.push({
      source: item.source,
      year: item.year,
      commission: item.commission,
      artist: item.artist,
      motto: item.motto,
      category: item.category,
      section: item.section,
      url: item.url,
      thumbUrl: item.thumbUrl,
    });
    if (unique.length >= limit) break;
  }
  return unique;
}

export function searchCatalogByKeywords(
  keywords: string[],
  limit = 8
): CatalogFilteredHit[] {
  return searchCatalogByFilters({ keywords, limit });
}

export function getDatabaseStats(): DatabaseStats {
  const db = getDb();
  const counts = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN category = 'grande' THEN 1 ELSE 0 END) AS grandes,
         SUM(CASE WHEN category = 'infantil' THEN 1 ELSE 0 END) AS infantiles,
         MAX(year) AS max_year
       FROM official_catalog`
    )
    .get() as {
    total: number;
    grandes: number | null;
    infantiles: number | null;
    max_year: number | null;
  };

  const hist = db.prepare('SELECT COUNT(*) AS total FROM historical_fallas').get() as {
    total: number;
  };

  const archived = db.prepare('SELECT COUNT(*) AS total FROM archived_fallas').get() as {
    total: number;
  };

  const refs = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN source = 'wikimedia' THEN 1 ELSE 0 END) AS wikimedia,
         SUM(CASE WHEN source = 'valencia_boceto' THEN 1 ELSE 0 END) AS bocetos,
         SUM(CASE WHEN source = 'flickr' THEN 1 ELSE 0 END) AS flickr
       FROM reference_images`
    )
    .get() as {
    total: number;
    wikimedia: number | null;
    bocetos: number | null;
    flickr: number | null;
  };

  const syncRow = db
    .prepare(`SELECT value FROM meta WHERE key = 'last_official_sync'`)
    .get() as { value: string } | undefined;

  return {
    officialCount: Number(counts?.total ?? 0),
    officialGrandes: Number(counts?.grandes ?? 0),
    officialInfantiles: Number(counts?.infantiles ?? 0),
    officialYear: counts?.max_year ?? null,
    lastOfficialSync: syncRow?.value ?? null,
    historicalCount: Number(hist?.total ?? 0),
    archivedCount: Number(archived?.total ?? 0),
    referenceTotal: Number(refs?.total ?? 0),
    referenceWikimedia: Number(refs?.wikimedia ?? 0),
    referenceBocetos: Number(refs?.bocetos ?? 0),
    referenceFlickr: Number(refs?.flickr ?? 0),
  };
}

export function getAllOfficialRecords(): OfficialFallaRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, censo_id, category, year, commission, artist, motto, section, founding_year, boceto_url, lat, lng
       FROM official_catalog`
    )
    .all() as Array<{
    id: string;
    censo_id: number;
    category: FallaCategory;
    year: number | null;
    commission: string;
    artist: string | null;
    motto: string | null;
    section: string | null;
    founding_year: number | null;
    boceto_url: string | null;
    lat: number | null;
    lng: number | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    censoId: r.censo_id,
    category: r.category,
    year: r.year,
    commission: r.commission,
    artist: r.artist,
    motto: r.motto,
    section: r.section,
    foundingYear: r.founding_year,
    bocetoUrl: r.boceto_url,
    lat: r.lat,
    lng: r.lng,
  }));
}

function normalizeForCompare(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const COMMISSION_GENERIC_TOKENS = new Set([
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
  'avda',
  'av',
  'gran',
  'via',
  'camino',
  'cami',
  'barrio',
  'barri',
  'don',
  'dona',
  'del',
  'els',
  'les',
  'los',
  'las',
  'por',
  'con',
  'sin',
]);

function extractCommissionCoreTokens(name: string): string[] {
  const folded = foldForSearch(name);
  if (!folded) return [];
  return Array.from(
    new Set(
      folded
        .split(' ')
        .filter((w) => w.length >= 3 && !COMMISSION_GENERIC_TOKENS.has(w))
    )
  );
}

function tokenMatchesListBilingual(token: string, list: string[]): boolean {
  const variants = expandBilingualTokenVariants(token);
  return list.some((other) => {
    if (variants.includes(other)) return true;
    const otherVars = expandBilingualTokenVariants(other);
    return variants.some((v) => otherVars.includes(v));
  });
}

function commissionMatchesTarget(candidate: string, target: string): number {
  const rowNorm = normalizeForCompare(candidate);
  const targetNorm = normalizeForCompare(target);
  if (!rowNorm || !targetNorm) return 0;
  if (rowNorm === targetNorm) return 100;
  if (
    (rowNorm.includes('ayuntamiento') || rowNorm.includes('ajuntament') || rowNorm.includes('municipal')) &&
    (targetNorm.includes('ayuntamiento') || targetNorm.includes('ajuntament') || targetNorm.includes('municipal'))
  ) {
    return 95;
  }
  const targetCore = extractCommissionCoreTokens(target);
  const rowCore = extractCommissionCoreTokens(candidate);
  if (targetCore.length === 0 || rowCore.length === 0) return 0;

  let targetHits = 0;
  for (const tok of targetCore) {
    if (tokenMatchesListBilingual(tok, rowCore)) targetHits++;
  }
  let rowHits = 0;
  for (const tok of rowCore) {
    if (tokenMatchesListBilingual(tok, targetCore)) rowHits++;
  }
  const precision = rowHits / rowCore.length;
  const recall = targetHits / targetCore.length;
  if (precision === 0 || recall === 0) return 0;
  const f1 = (2 * precision * recall) / (precision + recall);
  return Math.round(f1 * 96);
}

/**
 * Looks up the official JCF census number (`censo_id`) in `official_catalog` for a given
 * commission name (bilingual Spanish/Valencian, accent-insensitive, strict bidirectional match).
 * Returns null if the name is ambiguous or does not confidently match any official commission.
 */
export function lookupOfficialCensoByCommission(
  commission: string | null | undefined
): { censoId: number; commission: string } | null {
  if (!commission || !commission.trim()) return null;
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT DISTINCT censo_id, commission
       FROM official_catalog
       WHERE censo_id IS NOT NULL AND commission IS NOT NULL`
    )
    .all() as Array<{ censo_id: number; commission: string }>;

  if (rows.length === 0) return null;

  let best: { censoId: number; commission: string; score: number } | null = null;
  let secondScore = 0;

  for (const row of rows) {
    const score = commissionMatchesTarget(row.commission, commission);
    if (!best || score > best.score) {
      if (best && best.censoId !== row.censo_id) {
        secondScore = Math.max(secondScore, best.score);
      }
      best = { censoId: row.censo_id, commission: row.commission, score };
    } else if (row.censo_id !== best.censoId && score > secondScore) {
      secondScore = score;
    }
  }

  if (!best || best.score < 78) return null;
  // Refuse ambiguous ties between two different commissions
  if (secondScore >= best.score - 4 && best.score < 95) return null;
  return { censoId: best.censoId, commission: best.commission };
}

function normalizeUrlForCatalogLookup(rawUrl: string): string {
  return rawUrl
    .trim()
    .replace(/^http:\/\//i, 'https://')
    .replace(/#.*$/, '')
    .replace(/\?.*$/, '')
    .replace(/\/+$/, '')
    .toLowerCase();
}

/**
 * Looks up an authoritative catalog record in `reference_images` by exact `page_url` or `thumb_url`
 * (normalizing http/https, trailing slashes, and BDFallas `-gr.webp` / `-med.webp` variants).
 */
export function findReferenceImageByUrl(
  pageUrl?: string | null,
  thumbUrl?: string | null
): ReferenceImageRecord | null {
  const db = getDb();
  const tryPageUrls: string[] = [];
  if (pageUrl && pageUrl.trim()) {
    const clean = pageUrl.trim().replace(/#.*$/, '').replace(/\?.*$/, '');
    const httpsNoSlash = clean.replace(/^http:\/\//i, 'https://').replace(/\/+$/, '');
    tryPageUrls.push(clean, httpsNoSlash, `${httpsNoSlash}/`, httpsNoSlash.replace(/^https:\/\//i, 'http://'));
  }

  const tryThumbUrls: string[] = [];
  if (thumbUrl && thumbUrl.trim()) {
    const clean = thumbUrl.trim().replace(/#.*$/, '');
    const httpsUrl = clean.replace(/^http:\/\//i, 'https://');
    tryThumbUrls.push(clean, httpsUrl);
    if (/-gr\.webp$/i.test(httpsUrl)) {
      tryThumbUrls.push(httpsUrl.replace(/-gr\.webp$/i, '-med.webp'));
    } else if (/-med\.webp$/i.test(httpsUrl)) {
      tryThumbUrls.push(httpsUrl.replace(/-med\.webp$/i, '-gr.webp'));
    }
  }

  type RefLookupRow = {
    id: string;
    source: ReferenceSource;
    title: string;
    year: number | null;
    commission: string | null;
    artist: string | null;
    motto: string | null;
    category: FallaCategory;
    section: string | null;
    page_url: string;
    thumb_url: string;
    lat: number | null;
    lng: number | null;
  };

  const mapRow = (r: RefLookupRow): ReferenceImageRecord => ({
    id: r.id,
    source: r.source,
    title: r.title,
    year: r.year,
    commission: r.commission,
    artist: r.artist,
    motto: r.motto,
    category: r.category,
    section: r.section,
    pageUrl: r.page_url,
    thumbUrl: r.thumb_url,
    lat: r.lat,
    lng: r.lng,
  });

  // 1) Exact thumb_url match first (most specific — identifies the exact photo!)
  for (const u of Array.from(new Set(tryThumbUrls))) {
    const row = db
      .prepare(
        `SELECT id, source, title, year, commission, artist, motto, category, section,
                page_url, thumb_url, lat, lng
         FROM reference_images
         WHERE thumb_url = ?
         LIMIT 1`
      )
      .get(u) as RefLookupRow | undefined;
    if (row && (row.commission || row.year || row.artist)) {
      return mapRow(row);
    }
  }

  // 2) Exact page_url match (ONLY for single-monument dossier pages like bdfallas.com/falla/...!)
  const isSingleMonumentPage =
    Boolean(pageUrl && /bdfallas\.com\/falla\/[^/]+\/\d+\/?/i.test(pageUrl));
  if (isSingleMonumentPage) {
    for (const u of Array.from(new Set(tryPageUrls))) {
      const row = db
        .prepare(
          `SELECT id, source, title, year, commission, artist, motto, category, section,
                  page_url, thumb_url, lat, lng
           FROM reference_images
           WHERE page_url = ?
           LIMIT 1`
        )
        .get(u) as RefLookupRow | undefined;
      if (row && (row.commission || row.year || row.artist)) {
        return mapRow(row);
      }
    }
  }

  // 3) Fallback normalized BDFallas monument ID lookup from thumb_url (`/fotos/<monId>-...`)
  if (thumbUrl) {
    const bdfPhotoIdMatch = normalizeUrlForCatalogLookup(thumbUrl).match(
      /bdfallas\.com\/static\/public\/fotos\/(\d+)-/
    );
    if (bdfPhotoIdMatch?.[1]) {
      const row = db
        .prepare(
          `SELECT id, source, title, year, commission, artist, motto, category, section,
                  page_url, thumb_url, lat, lng
           FROM reference_images
           WHERE id = ?
           LIMIT 1`
        )
        .get(`bdf-${bdfPhotoIdMatch[1]}`) as RefLookupRow | undefined;
      if (row && (row.commission || row.year || row.artist)) {
        return mapRow(row);
      }
    }
  }

  return null;
}

function artistNamesMatch(a: string, b: string): boolean {
  const a1 = normalizeForCompare(a);
  const a2 = normalizeForCompare(b);
  if (a1.includes(a2) || a2.includes(a1)) return true;
  const a2Tokens = a2.split(' ').filter((w) => w.length >= 4);
  return a2Tokens.some((tok) => a1.includes(tok));
}

export function crossCheckAllCatalogs(params: {
  commission: string | null;
  year: number | null;
  artist: string | null;
  category: FallaCategory;
}): {
  sourceName: 'Open Data València' | 'Histórico Wikipedia' | null;
  matchedYear: number | null;
  matchedCommission: string | null;
  matchedArtist: string | null;
  matchedMotto: string | null;
  artistMatches: boolean | null;
} {
  if (!params.commission || !params.year) {
    return {
      sourceName: null,
      matchedYear: null,
      matchedCommission: null,
      matchedArtist: null,
      matchedMotto: null,
      artistMatches: null,
    };
  }

  const db = getDb();

  // 1) Check official València Open Data catalog
  const officialRows = db
    .prepare(
      `SELECT commission, artist, motto, category, year FROM official_catalog WHERE year = ?`
    )
    .all(params.year) as Array<{
    commission: string;
    artist: string | null;
    motto: string | null;
    category: FallaCategory;
    year: number;
  }>;

  let bestOfficial: (typeof officialRows)[number] | null = null;
  let bestOfficialScore = 0;
  for (const row of officialRows) {
    if (params.category !== 'desconocido' && row.category !== params.category) continue;
    const sc = commissionMatchesTarget(row.commission, params.commission);
    if (sc > bestOfficialScore) {
      bestOfficialScore = sc;
      bestOfficial = row;
    }
  }

  if (bestOfficial && bestOfficialScore >= 65) {
    return {
      sourceName: 'Open Data València',
      matchedYear: bestOfficial.year,
      matchedCommission: bestOfficial.commission,
      matchedArtist: bestOfficial.artist,
      matchedMotto: bestOfficial.motto,
      artistMatches:
        params.artist && bestOfficial.artist
          ? artistNamesMatch(params.artist, bestOfficial.artist)
          : null,
    };
  }

  // 2) Check Wikipedia Historical Fallas (1887–2026)
  const histRows = db
    .prepare(
      `SELECT commission, artist, motto, category, year FROM historical_fallas WHERE year = ?`
    )
    .all(params.year) as Array<{
    commission: string;
    artist: string | null;
    motto: string | null;
    category: FallaCategory;
    year: number;
  }>;

  let bestHist: (typeof histRows)[number] | null = null;
  let bestHistScore = 0;
  for (const row of histRows) {
    if (params.category !== 'desconocido' && row.category !== params.category) continue;
    const sc = commissionMatchesTarget(row.commission, params.commission);
    if (sc > bestHistScore) {
      bestHistScore = sc;
      bestHist = row;
    }
  }

  if (bestHist && bestHistScore >= 65) {
    return {
      sourceName: 'Histórico Wikipedia',
      matchedYear: bestHist.year,
      matchedCommission: bestHist.commission,
      matchedArtist: bestHist.artist,
      matchedMotto: bestHist.motto,
      artistMatches:
        params.artist && bestHist.artist ? artistNamesMatch(params.artist, bestHist.artist) : null,
    };
  }

  return {
    sourceName: null,
    matchedYear: null,
    matchedCommission: null,
    matchedArtist: null,
    matchedMotto: null,
    artistMatches: null,
  };
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearbyOfficialFallas(
  lat: number,
  lng: number,
  maxDistanceMeters = 260,
  limit = 6
): NearbyCommission[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, censo_id, category, year, commission, artist, motto, section, founding_year, boceto_url, lat, lng
       FROM official_catalog
       WHERE lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?`
    )
    .all(lat - 0.004, lat + 0.004, lng - 0.005, lng + 0.005) as Array<{
    id: string;
    censo_id: number;
    category: FallaCategory;
    year: number | null;
    commission: string;
    artist: string | null;
    motto: string | null;
    section: string | null;
    founding_year: number | null;
    boceto_url: string | null;
    lat: number;
    lng: number;
  }>;

  const matches: NearbyCommission[] = [];
  for (const row of rows) {
    const distanceMeters = Math.round(haversineMeters(lat, lng, row.lat, row.lng));
    if (distanceMeters <= maxDistanceMeters) {
      matches.push({
        id: row.id,
        censoId: row.censo_id,
        category: row.category,
        year: row.year,
        commission: row.commission,
        artist: row.artist,
        motto: row.motto,
        section: row.section,
        foundingYear: row.founding_year,
        bocetoUrl: row.boceto_url,
        lat: row.lat,
        lng: row.lng,
        distanceMeters,
      });
    }
  }

  matches.sort((a, b) => a.distanceMeters - b.distanceMeters);
  return matches.slice(0, limit);
}

export function searchOfficialCatalog(query: string, limit = 30): OfficialFallaRecord[] {
  const db = getDb();
  const q = query.trim();

  type OfficialRow = {
    id: string;
    censo_id: number;
    category: FallaCategory;
    year: number | null;
    commission: string;
    artist: string | null;
    motto: string | null;
    section: string | null;
    founding_year: number | null;
    boceto_url: string | null;
    lat: number | null;
    lng: number | null;
  };

  let rows: OfficialRow[];
  if (q.length > 0) {
    const allRows = db
      .prepare(
        `SELECT id, censo_id, category, year, commission, artist, motto, section, founding_year, boceto_url, lat, lng
         FROM official_catalog
         ORDER BY CASE WHEN category = 'grande' THEN 0 ELSE 1 END, commission ASC`
      )
      .all() as OfficialRow[];
    rows = [];
    for (const r of allRows) {
      if (
        matchesBilingualQuery(
          [r.commission, r.artist, r.motto, r.section, r.censo_id, r.year],
          q
        )
      ) {
        rows.push(r);
        if (rows.length >= limit) break;
      }
    }
  } else {
    rows = db
      .prepare(
        `SELECT id, censo_id, category, year, commission, artist, motto, section, founding_year, boceto_url, lat, lng
         FROM official_catalog
         ORDER BY CASE WHEN section IN ('E', 'IE', '1A') THEN 0 ELSE 1 END, category ASC, commission ASC
         LIMIT ?`
      )
      .all(limit) as OfficialRow[];
  }

  return rows.map((r) => ({
    id: r.id,
    censoId: r.censo_id,
    category: r.category,
    year: r.year,
    commission: r.commission,
    artist: r.artist,
    motto: r.motto,
    section: r.section,
    foundingYear: r.founding_year,
    bocetoUrl: r.boceto_url,
    lat: r.lat,
    lng: r.lng,
  }));
}

function hammingDistanceHex(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    const xor = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    if (Number.isNaN(xor)) return 64;
    dist += ((xor >> 0) & 1) + ((xor >> 1) & 1) + ((xor >> 2) & 1) + ((xor >> 3) & 1);
  }
  return dist;
}

function centeredCosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < a.length; i++) {
    meanA += a[i];
    meanB += b[i];
  }
  meanA /= a.length;
  meanB /= b.length;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    dot += da * db;
    normA += da * da;
    normB += db * db;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Color-cast-invariant chroma dispersion over an 8x8 RGB descriptor (192 floats).
 * Distinguishes pure B&W and sepia-tinted historical photos (low dispersion < 0.045,
 * even when sepia has high raw HSV saturation!) from genuine color photos (> 0.09).
 */
export function isMonochromeOrSepiaColorVec(vec: number[]): boolean {
  if (vec.length < 3 || vec.length % 3 !== 0) return false;
  const n = vec.length / 3;
  let sumRG = 0;
  let sumGB = 0;
  for (let i = 0; i < vec.length; i += 3) {
    sumRG += vec[i] - vec[i + 1];
    sumGB += vec[i + 1] - vec[i + 2];
  }
  const meanRG = sumRG / n;
  const meanGB = sumGB / n;
  let disp = 0;
  for (let i = 0; i < vec.length; i += 3) {
    disp += Math.abs(vec[i] - vec[i + 1] - meanRG) + Math.abs(vec[i + 1] - vec[i + 2] - meanGB);
  }
  return disp / n < 0.045;
}

function toLuminanceVec(vec: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < vec.length; i += 3) {
    out.push(0.299 * vec[i] + 0.587 * vec[i + 1] + 0.114 * vec[i + 2]);
  }
  return out;
}

export function computeVisualSimilarity(
  a: VisualSignature & { vHash?: string; topHash?: string },
  b: VisualSignature & { vHash?: string; topHash?: string }
): number {
  let hamming = hammingDistanceHex(a.dHash, b.dHash);
  if (hamming > 14 && a.vHash && b.vHash && a.vHash.length === 16 && b.vHash.length === 16) {
    const hv = hammingDistanceHex(a.vHash, b.vHash);
    if (hv <= 10) hamming = hv;
  }
  if (hamming > 14 && a.topHash && b.topHash && a.topHash.length === 16 && b.topHash.length === 16) {
    const ht = hammingDistanceHex(a.topHash, b.topHash);
    if (ht <= 10) hamming = ht;
  }
  const hashSim = Math.max(0, 1 - hamming / 64);

  // If either photo is monochrome or sepia-tinted, compare spatial luminance structure
  // instead of raw RGB so a sepia archive still isn't penalized against neutral B&W or color!
  const hasMatchingVec =
    a.colorVec.length === b.colorVec.length &&
    a.colorVec.length >= 3 &&
    a.colorVec.length % 3 === 0;
  const useLuminance =
    hasMatchingVec &&
    (isMonochromeOrSepiaColorVec(a.colorVec) || isMonochromeOrSepiaColorVec(b.colorVec));
  const rgbCorr = Math.max(0, centeredCosineSimilarity(a.colorVec, b.colorVec));
  const lumCorr =
    hasMatchingVec && (useLuminance || hamming <= 10)
      ? Math.max(0, centeredCosineSimilarity(toLuminanceVec(a.colorVec), toLuminanceVec(b.colorVec)))
      : 0;
  // For very strong structural matches (hamming <= 10), allow luminance structure (×0.92) to
  // rescue night-time sodium-vapor/flash color shifts without raising false positives on unrelated photos.
  const colorCorr = useLuminance
    ? lumCorr
    : hamming <= 10
      ? Math.max(rgbCorr, lumCorr * 0.92)
      : rgbCorr;

  // Strict perceptual gate: two genuinely matching frames have effective Hamming distance <= 14.
  // Unrelated outdoor photos (blue sky + warm monument) have Hamming ~24-38 and must NOT score high.
  if (hamming > 14) {
    return Math.round(Math.min(45, (hashSim * 0.6 + colorCorr * 0.4) * 55));
  }

  return Math.round((hashSim * 0.55 + colorCorr * 0.45) * 100);
}

export function findVisualArchiveMatches(
  signature: VisualSignature,
  minSimilarity = 76,
  limit = 3
): ArchivedFalla[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, year, artist, commission, motto, category, section, award, neighborhood, notes,
              thumb_data_url, dhash, color_vec, created_at
       FROM archived_fallas`
    )
    .all() as Array<{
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
    thumb_data_url: string;
    dhash: string;
    color_vec: string;
    created_at: string;
  }>;

  const scored: ArchivedFalla[] = [];
  for (const row of rows) {
    let colorVec: number[] = [];
    try {
      const parsed = JSON.parse(row.color_vec);
      if (Array.isArray(parsed)) colorVec = parsed;
    } catch {
      continue;
    }
    const similarity = computeVisualSimilarity(signature, {
      dHash: row.dhash,
      colorVec,
    });
    if (similarity >= minSimilarity) {
      scored.push({
        id: row.id,
        year: row.year,
        artist: row.artist,
        commission: row.commission,
        motto: row.motto,
        category: row.category,
        section: row.section,
        award: row.award,
        neighborhood: row.neighborhood,
        notes: row.notes,
        thumbDataUrl: row.thumb_data_url,
        createdAt: row.created_at,
        similarity,
      });
    }
  }

  scored.sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0));
  return scored.slice(0, limit);
}

export function upsertReferenceImage(input: {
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
  visualSignature: VisualSignature;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT OR REPLACE INTO reference_images (
      id, source, title, year, commission, artist, motto, category, section,
      page_url, thumb_url, lat, lng, dhash, color_vec, indexed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    input.id,
    input.source,
    input.title,
    input.year,
    input.commission,
    input.artist,
    input.motto,
    input.category,
    input.section,
    input.pageUrl,
    input.thumbUrl,
    input.lat,
    input.lng,
    input.visualSignature.dHash,
    JSON.stringify(input.visualSignature.colorVec),
    new Date().toISOString()
  );
  invalidateDHashCache();
}

export function getExistingReferenceIds(source?: ReferenceSource): Set<string> {
  const db = getDb();
  const rows = (
    source
      ? db.prepare('SELECT id FROM reference_images WHERE source = ?').all(source)
      : db.prepare('SELECT id FROM reference_images').all()
  ) as Array<{ id: string }>;
  return new Set(rows.map((r) => r.id));
}

/**
 * Compact in-memory multi-hash index (~550 KB RAM base + optional vertical/top hashes).
 * Replaces repeated full SQLite table scans with <0.5ms SWAR popcount search in RAM.
 */
interface DHashRamIndex {
  ids: string[];
  hi: Uint32Array;
  lo: Uint32Array;
  vHi: Uint32Array;
  vLo: Uint32Array;
  tHi: Uint32Array;
  tLo: Uint32Array;
  hasV: Uint8Array;
  hasT: Uint8Array;
  multiCount: number;
}

let dHashRamIndex: DHashRamIndex | null = null;

export function invalidateDHashCache(): void {
  dHashRamIndex = null;
}

function popcount32(x: number): number {
  let v = x | 0;
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24) & 0xff;
}

function getDHashRamIndex(): DHashRamIndex {
  if (dHashRamIndex) return dHashRamIndex;
  const db = getDb();
  const rows = db
    .prepare('SELECT id, dhash, v_dhash, top_dhash FROM reference_images')
    .all() as Array<{ id: string; dhash: string; v_dhash: string | null; top_dhash: string | null }>;
  const n = rows.length;
  const ids = new Array<string>(n);
  const hi = new Uint32Array(n);
  const lo = new Uint32Array(n);
  const vHi = new Uint32Array(n);
  const vLo = new Uint32Array(n);
  const tHi = new Uint32Array(n);
  const tLo = new Uint32Array(n);
  const hasV = new Uint8Array(n);
  const hasT = new Uint8Array(n);
  let len = 0;
  let multiCount = 0;
  for (let i = 0; i < n; i++) {
    const h = rows[i].dhash;
    if (!h || h.length !== 16) continue;
    const h1 = parseInt(h.slice(0, 8), 16);
    const h2 = parseInt(h.slice(8, 16), 16);
    if (Number.isNaN(h1) || Number.isNaN(h2)) continue;
    ids[len] = rows[i].id;
    hi[len] = h1 >>> 0;
    lo[len] = h2 >>> 0;
    const vh = rows[i].v_dhash;
    if (vh && vh.length === 16) {
      const vh1 = parseInt(vh.slice(0, 8), 16);
      const vh2 = parseInt(vh.slice(8, 16), 16);
      if (!Number.isNaN(vh1) && !Number.isNaN(vh2)) {
        vHi[len] = vh1 >>> 0;
        vLo[len] = vh2 >>> 0;
        hasV[len] = 1;
        multiCount++;
      }
    }
    const th = rows[i].top_dhash;
    if (th && th.length === 16) {
      const th1 = parseInt(th.slice(0, 8), 16);
      const th2 = parseInt(th.slice(8, 16), 16);
      if (!Number.isNaN(th1) && !Number.isNaN(th2)) {
        tHi[len] = th1 >>> 0;
        tLo[len] = th2 >>> 0;
        hasT[len] = 1;
      }
    }
    len++;
  }
  dHashRamIndex = {
    ids: len === n ? ids : ids.slice(0, len),
    hi: len === n ? hi : hi.subarray(0, len),
    lo: len === n ? lo : lo.subarray(0, len),
    vHi: len === n ? vHi : vHi.subarray(0, len),
    vLo: len === n ? vLo : vLo.subarray(0, len),
    tHi: len === n ? tHi : tHi.subarray(0, len),
    tLo: len === n ? tLo : tLo.subarray(0, len),
    hasV: len === n ? hasV : hasV.subarray(0, len),
    hasT: len === n ? hasT : hasT.subarray(0, len),
    multiCount,
  };
  return dHashRamIndex;
}

/**
 * Ultra-fast, low-RAM 2-phase visual search (scales cleanly to 70,000+ images on Render 512MB):
 * Phase 1: Scan compact Uint32Array dHash index in RAM (~0.4ms) keeping Hamming <= 14.
 *          When optional `vHash` / `topHash` are available on both sides, also rescues
 *          shifted crops & crowd-blocked lower halves (Hamming <= 10).
 * Phase 2: Load full color_vec + metadata from SQLite ONLY for those <= 32 candidate rows.
 */
export function findReferenceImageMatches(
  signature: VisualSignature & { vHash?: string; topHash?: string },
  minSimilarity = 86,
  limit = 4
): ReferenceImageRecord[] {
  const db = getDb();

  if (!signature.dHash || signature.dHash.length !== 16) return [];
  const qHi = parseInt(signature.dHash.slice(0, 8), 16) >>> 0;
  const qLo = parseInt(signature.dHash.slice(8, 16), 16) >>> 0;
  if (Number.isNaN(qHi) || Number.isNaN(qLo)) return [];

  const index = getDHashRamIndex();
  const useV = Boolean(signature.vHash && signature.vHash.length === 16 && index.multiCount > 0);
  const useT = Boolean(signature.topHash && signature.topHash.length === 16 && index.multiCount > 0);
  const qvHi = useV ? parseInt(signature.vHash!.slice(0, 8), 16) >>> 0 : 0;
  const qvLo = useV ? parseInt(signature.vHash!.slice(8, 16), 16) >>> 0 : 0;
  const qtHi = useT ? parseInt(signature.topHash!.slice(0, 8), 16) >>> 0 : 0;
  const qtLo = useT ? parseInt(signature.topHash!.slice(8, 16), 16) >>> 0 : 0;

  const shortList: Array<{ id: string; hamming: number }> = [];
  const { ids, hi, lo, vHi, vLo, tHi, tLo, hasV, hasT } = index;
  for (let i = 0; i < ids.length; i++) {
    let h = popcount32(qHi ^ hi[i]) + popcount32(qLo ^ lo[i]);
    if (h > 14 && useV && hasV[i]) {
      const hv = popcount32(qvHi ^ vHi[i]) + popcount32(qvLo ^ vLo[i]);
      if (hv <= 10) h = hv;
    }
    if (h > 14 && useT && hasT[i]) {
      const ht = popcount32(qtHi ^ tHi[i]) + popcount32(qtLo ^ tLo[i]);
      if (ht <= 10) h = ht;
    }
    if (h <= 14) {
      shortList.push({ id: ids[i], hamming: h });
    }
  }

  if (shortList.length === 0) return [];
  shortList.sort((a, b) => a.hamming - b.hamming);
  const topIds = shortList.slice(0, 32).map((s) => s.id);

  // Phase 2: Fetch full metadata & color_vec ONLY for the tiny shortlist
  const placeholders = topIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT id, source, title, year, commission, artist, motto, category, section,
              page_url, thumb_url, lat, lng, dhash, v_dhash, top_dhash, color_vec
       FROM reference_images
       WHERE id IN (${placeholders})`
    )
    .all(...topIds) as Array<{
    id: string;
    source: ReferenceSource;
    title: string;
    year: number | null;
    commission: string | null;
    artist: string | null;
    motto: string | null;
    category: FallaCategory;
    section: string | null;
    page_url: string;
    thumb_url: string;
    lat: number | null;
    lng: number | null;
    dhash: string;
    v_dhash: string | null;
    top_dhash: string | null;
    color_vec: string;
  }>;

  const scored: ReferenceImageRecord[] = [];
  for (const row of rows) {
    let colorVec: number[] = [];
    try {
      const parsed = JSON.parse(row.color_vec);
      if (Array.isArray(parsed)) colorVec = parsed;
    } catch {
      continue;
    }
    const similarity = computeVisualSimilarity(signature, {
      dHash: row.dhash,
      vHash: row.v_dhash ?? undefined,
      topHash: row.top_dhash ?? undefined,
      colorVec,
    });
    if (similarity >= minSimilarity) {
      scored.push({
        id: row.id,
        source: row.source,
        title: row.title,
        year: row.year,
        commission: row.commission,
        artist: row.artist,
        motto: row.motto,
        category: row.category,
        section: row.section,
        pageUrl: row.page_url,
        thumbUrl: row.thumb_url,
        lat: row.lat,
        lng: row.lng,
        similarity,
      });
    }
  }

  scored.sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0));
  return scored.slice(0, limit);
}

export interface CommunityConfirmationRecord {
  id: string;
  year: number | null;
  artist: string | null;
  commission: string;
  motto: string | null;
  category: FallaCategory;
  section: string | null;
  award: string | null;
  neighborhood: string | null;
  summary: string | null;
  referenceImageUrl: string;
  referencePageUrl: string | null;
  dHash: string;
  aiVisualScore: number;
  status: 'pending' | 'verified';
  confirmationsCount: number;
  createdAt: string;
  updatedAt: string;
  similarity?: number;
}

/**
 * Anti-troll community confirmation recorder:
 * - Rejects anything with aiVisualScore < 70 (trolls cannot inject bogus matches).
 * - Deduplicates votes by salted IP hash (1 user cannot vote multiple times to force consensus).
 * - Promotes to 'verified' immediately ONLY if AI 2-image score >= 88 + complete metadata (year+artist+commission),
 *   OR once >= 2 independent users confirm the exact same monument.
 */
export function recordCommunityConfirmation(input: {
  year: number | null;
  artist: string | null;
  commission: string;
  motto?: string | null;
  category?: FallaCategory;
  section?: string | null;
  award?: string | null;
  neighborhood?: string | null;
  summary?: string | null;
  referenceImageUrl: string;
  referencePageUrl?: string | null;
  visualSignature: VisualSignature;
  aiVisualScore: number;
  voterHash: string;
}): (CommunityConfirmationRecord & { colorVecJson: string; voterHashesJson: string }) | null {
  if (input.aiVisualScore < 70 || !input.commission.trim() || !input.referenceImageUrl.trim()) {
    return null;
  }

  const db = getDb();
  const normComm = normalizeForCompare(input.commission).slice(0, 48);
  const id = `comm-${input.visualSignature.dHash}-${input.year ?? '0'}-${normComm.replace(/\s+/g, '_')}`;
  const now = new Date().toISOString();

  const existing = db
    .prepare(
      `SELECT id, year, artist, commission, motto, category, section, award, neighborhood,
              summary, reference_image_url, reference_page_url, dhash, color_vec,
              ai_visual_score, status, confirmations_count, voter_hashes, created_at
       FROM community_confirmations WHERE id = ?`
    )
    .get(id) as
    | {
        id: string;
        year: number | null;
        artist: string | null;
        commission: string;
        motto: string | null;
        category: FallaCategory;
        section: string | null;
        award: string | null;
        neighborhood: string | null;
        summary: string | null;
        reference_image_url: string;
        reference_page_url: string | null;
        dhash: string;
        color_vec: string;
        ai_visual_score: number;
        status: 'pending' | 'verified';
        confirmations_count: number;
        voter_hashes: string;
        created_at: string;
      }
    | undefined;

  let voters: string[] = [];
  if (existing) {
    try {
      const parsed = JSON.parse(existing.voter_hashes);
      if (Array.isArray(parsed)) voters = parsed.filter((v): v is string => typeof v === 'string');
    } catch {
      voters = [];
    }
  }

  if (!voters.includes(input.voterHash)) {
    voters.push(input.voterHash);
  }
  const confirmationsCount = Math.max(existing?.confirmations_count ?? 0, voters.length);
  const bestAiScore = Math.max(existing?.ai_visual_score ?? 0, Math.round(input.aiVisualScore));
  const year = input.year ?? existing?.year ?? null;
  const artist = input.artist?.trim() || existing?.artist || null;
  const commission = input.commission.trim();
  const hasCompleteMetadata = Boolean(year && artist && commission);

  const status: 'pending' | 'verified' =
    existing?.status === 'verified' ||
    confirmationsCount >= 2 ||
    (bestAiScore >= 88 && hasCompleteMetadata)
      ? 'verified'
      : 'pending';

  const colorVecJson = existing?.color_vec ?? JSON.stringify(input.visualSignature.colorVec);
  const voterHashesJson = JSON.stringify(voters.slice(0, 50));
  const createdAt = existing?.created_at ?? now;

  db.prepare(
    `INSERT OR REPLACE INTO community_confirmations (
      id, year, artist, commission, motto, category, section, award, neighborhood,
      summary, reference_image_url, reference_page_url, dhash, color_vec,
      ai_visual_score, status, confirmations_count, voter_hashes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    year,
    artist,
    commission,
    input.motto ?? existing?.motto ?? null,
    input.category ?? existing?.category ?? 'grande',
    input.section ?? existing?.section ?? null,
    input.award ?? existing?.award ?? null,
    input.neighborhood ?? existing?.neighborhood ?? null,
    input.summary ?? existing?.summary ?? null,
    input.referenceImageUrl,
    input.referencePageUrl ?? existing?.reference_page_url ?? null,
    input.visualSignature.dHash,
    colorVecJson,
    bestAiScore,
    status,
    confirmationsCount,
    voterHashesJson,
    createdAt,
    now
  );

  return {
    id,
    year,
    artist,
    commission,
    motto: input.motto ?? existing?.motto ?? null,
    category: input.category ?? existing?.category ?? 'grande',
    section: input.section ?? existing?.section ?? null,
    award: input.award ?? existing?.award ?? null,
    neighborhood: input.neighborhood ?? existing?.neighborhood ?? null,
    summary: input.summary ?? existing?.summary ?? null,
    referenceImageUrl: input.referenceImageUrl,
    referencePageUrl: input.referencePageUrl ?? existing?.reference_page_url ?? null,
    dHash: input.visualSignature.dHash,
    aiVisualScore: bestAiScore,
    status,
    confirmationsCount,
    createdAt,
    updatedAt: now,
    colorVecJson,
    voterHashesJson,
  };
}

export function findVerifiedCommunityMatches(
  signature: VisualSignature,
  minSimilarity = 89,
  limit = 2
): CommunityConfirmationRecord[] {
  const db = getDb();
  const hashRows = db
    .prepare(`SELECT id, dhash FROM community_confirmations WHERE status = 'verified'`)
    .all() as Array<{ id: string; dhash: string }>;

  const shortList = hashRows
    .map((r) => ({ id: r.id, hamming: hammingDistanceHex(signature.dHash, r.dhash) }))
    .filter((r) => r.hamming <= 14)
    .sort((a, b) => a.hamming - b.hamming)
    .slice(0, 16);

  if (shortList.length === 0) return [];
  const placeholders = shortList.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT id, year, artist, commission, motto, category, section, award, neighborhood,
              summary, reference_image_url, reference_page_url, dhash, color_vec,
              ai_visual_score, status, confirmations_count, created_at, updated_at
       FROM community_confirmations
       WHERE id IN (${placeholders})`
    )
    .all(...shortList.map((s) => s.id)) as Array<{
    id: string;
    year: number | null;
    artist: string | null;
    commission: string;
    motto: string | null;
    category: FallaCategory;
    section: string | null;
    award: string | null;
    neighborhood: string | null;
    summary: string | null;
    reference_image_url: string;
    reference_page_url: string | null;
    dhash: string;
    color_vec: string;
    ai_visual_score: number;
    status: 'pending' | 'verified';
    confirmations_count: number;
    created_at: string;
    updated_at: string;
  }>;

  const scored: CommunityConfirmationRecord[] = [];
  for (const r of rows) {
    let colorVec: number[] = [];
    try {
      const parsed = JSON.parse(r.color_vec);
      if (Array.isArray(parsed)) colorVec = parsed;
    } catch {
      continue;
    }
    const similarity = computeVisualSimilarity(signature, { dHash: r.dhash, colorVec });
    if (similarity >= minSimilarity) {
      scored.push({
        id: r.id,
        year: r.year,
        artist: r.artist,
        commission: r.commission,
        motto: r.motto,
        category: r.category,
        section: r.section,
        award: r.award,
        neighborhood: r.neighborhood,
        summary: r.summary,
        referenceImageUrl: r.reference_image_url,
        referencePageUrl: r.reference_page_url,
        dHash: r.dhash,
        aiVisualScore: r.ai_visual_score,
        status: r.status,
        confirmationsCount: r.confirmations_count,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        similarity,
      });
    }
  }

  scored.sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0));
  return scored.slice(0, limit);
}

export function getCommunityStats(): { verifiedCount: number; pendingCount: number } {
  const db = getDb();
  const v = db
    .prepare(`SELECT COUNT(*) as c FROM community_confirmations WHERE status = 'verified'`)
    .get() as { c: number };
  const p = db
    .prepare(`SELECT COUNT(*) as c FROM community_confirmations WHERE status = 'pending'`)
    .get() as { c: number };
  return { verifiedCount: v?.c ?? 0, pendingCount: p?.c ?? 0 };
}

export function listReferenceImages(
  query: string,
  limit = 40,
  source?: ReferenceSource
): ReferenceImageRecord[] {
  const db = getDb();
  const q = query.trim();
  const activeSource = source && source.trim().length > 0 ? source : null;

  type RefRow = {
    id: string;
    source: ReferenceSource;
    title: string;
    year: number | null;
    commission: string | null;
    artist: string | null;
    motto: string | null;
    category: FallaCategory;
    section: string | null;
    page_url: string;
    thumb_url: string;
    lat: number | null;
    lng: number | null;
  };

  let rows: RefRow[];
  if (q.length > 0) {
    const allRows = (
      activeSource
        ? db
            .prepare(
              `SELECT id, source, title, year, commission, artist, motto, category, section,
                      page_url, thumb_url, lat, lng
               FROM reference_images
               WHERE source = ?
               ORDER BY year DESC, CASE WHEN category = 'grande' THEN 0 ELSE 1 END, commission ASC, title ASC`
            )
            .all(activeSource)
        : db
            .prepare(
              `SELECT id, source, title, year, commission, artist, motto, category, section,
                      page_url, thumb_url, lat, lng
               FROM reference_images
               ORDER BY year DESC, CASE WHEN category = 'grande' THEN 0 ELSE 1 END, commission ASC, title ASC`
            )
            .all()
    ) as RefRow[];

    rows = [];
    for (const r of allRows) {
      if (matchesBilingualQuery([r.commission, r.title, r.artist, r.motto, r.year], q)) {
        rows.push(r);
        if (rows.length >= limit) break;
      }
    }
  } else {
    rows = (
      activeSource
        ? db
            .prepare(
              `SELECT id, source, title, year, commission, artist, motto, category, section,
                      page_url, thumb_url, lat, lng
               FROM reference_images
               WHERE source = ?
               ORDER BY year DESC, indexed_at DESC
               LIMIT ?`
            )
            .all(activeSource, limit)
        : db
            .prepare(
              `SELECT id, source, title, year, commission, artist, motto, category, section,
                      page_url, thumb_url, lat, lng
               FROM reference_images
               ORDER BY year DESC, indexed_at DESC
               LIMIT ?`
            )
            .all(limit)
    ) as RefRow[];
  }

  return rows.map((r) => ({
    id: r.id,
    source: r.source,
    title: r.title,
    year: r.year,
    commission: r.commission,
    artist: r.artist,
    motto: r.motto,
    category: r.category,
    section: r.section,
    pageUrl: r.page_url,
    thumbUrl: r.thumb_url,
    lat: r.lat,
    lng: r.lng,
  }));
}

export function saveArchivedFalla(input: {
  year: number | null;
  artist: string | null;
  commission: string;
  motto?: string | null;
  category?: FallaCategory;
  section?: string | null;
  award?: string | null;
  neighborhood?: string | null;
  notes?: string | null;
  thumbDataUrl: string;
  visualSignature: VisualSignature;
}): ArchivedFalla {
  const db = getDb();
  const createdAt = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO archived_fallas (
      year, artist, commission, motto, category, section, award, neighborhood,
      notes, thumb_data_url, dhash, color_vec, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const info = stmt.run(
    input.year,
    input.artist,
    input.commission.trim(),
    input.motto ?? null,
    input.category ?? 'grande',
    input.section ?? null,
    input.award ?? null,
    input.neighborhood ?? null,
    input.notes ?? null,
    input.thumbDataUrl,
    input.visualSignature.dHash,
    JSON.stringify(input.visualSignature.colorVec),
    createdAt
  );

  return {
    id: Number(info.lastInsertRowid),
    year: input.year,
    artist: input.artist,
    commission: input.commission.trim(),
    motto: input.motto ?? null,
    category: input.category ?? 'grande',
    section: input.section ?? null,
    award: input.award ?? null,
    neighborhood: input.neighborhood ?? null,
    notes: input.notes ?? null,
    thumbDataUrl: input.thumbDataUrl,
    createdAt,
  };
}

export function listArchivedFallas(limit = 50): ArchivedFalla[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, year, artist, commission, motto, category, section, award, neighborhood, notes,
              thumb_data_url, created_at
       FROM archived_fallas
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(limit) as Array<{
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
    thumb_data_url: string;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    year: r.year,
    artist: r.artist,
    commission: r.commission,
    motto: r.motto,
    category: r.category,
    section: r.section,
    award: r.award,
    neighborhood: r.neighborhood,
    notes: r.notes,
    thumbDataUrl: r.thumb_data_url,
    createdAt: r.created_at,
  }));
}

export function deleteArchivedFalla(id: number): boolean {
  const db = getDb();
  const info = db.prepare('DELETE FROM archived_fallas WHERE id = ?').run(id);
  return Number(info.changes) > 0;
}

export function findReferenceGalleryByMetadata(
  params: {
    commission?: string | null;
    year?: number | null;
    motto?: string | null;
  },
  limit = 6
): Array<{ imageUrl: string; pageUrl: string | null; title: string; sourceLabel: string }> {
  const db = getDb();
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const stop = new Set([
    'falla',
    'fallas',
    'falles',
    'plaza',
    'placa',
    'calle',
    'carrer',
    'valencia',
    'municipal',
  ]);
  const commTokens = params.commission
    ? normalize(params.commission)
        .split(' ')
        .filter((w) => w.length >= 4 && !stop.has(w))
    : [];
  const mottoTokens = params.motto
    ? normalize(params.motto)
        .split(' ')
        .filter((w) => w.length >= 4 && !stop.has(w))
    : [];
  const isMuni = Boolean(
    params.commission && /ayuntamiento|ajuntament|municipal/i.test(params.commission)
  );

  if (!params.year && commTokens.length === 0 && mottoTokens.length === 0) return [];

  const rows = params.year
    ? (db
        .prepare(
          `SELECT source, title, year, commission, motto, page_url, thumb_url
           FROM reference_images
           WHERE year = ?`
        )
        .all(params.year) as Array<{
        source: ReferenceSource;
        title: string;
        year: number | null;
        commission: string | null;
        motto: string | null;
        page_url: string;
        thumb_url: string;
      }>)
    : [];

  const scored: Array<{
    score: number;
    imageUrl: string;
    pageUrl: string | null;
    title: string;
    sourceLabel: string;
  }> = [];
  const seen = new Set<string>();

  for (const r of rows) {
    if (!r.thumb_url || seen.has(r.thumb_url)) continue;
    const hay = normalize(`${r.title} ${r.commission ?? ''} ${r.motto ?? ''}`);
    let score = 0;
    for (const t of commTokens) {
      if (hay.includes(t)) score += 3;
    }
    for (const t of mottoTokens) {
      if (hay.includes(t)) score += 4;
    }
    if (isMuni && /ayuntamiento|ajuntament|municipal/.test(hay)) score += 4;
    if (score >= 3) {
      seen.add(r.thumb_url);
      const isSketchRef =
        r.source === 'valencia_boceto' || /\bbocet|esb[oó]s/i.test(`${r.title} ${r.thumb_url}`);
      const photoBonus = isSketchRef ? 0 : 2;
      scored.push({
        score: score + photoBonus,
        imageUrl: r.thumb_url,
        pageUrl: r.page_url || null,
        title: r.title,
        sourceLabel:
          r.source === 'wikimedia'
            ? 'Wikimedia Commons'
            : r.source === 'flickr'
              ? 'Flickr'
              : r.source === 'bdfallas'
                ? 'BDFallas'
                : r.source === 'cendra'
                  ? 'Cendra Digital'
                  : r.source === 'distritofallas'
                    ? 'Distrito Fallas'
                    : r.source === 'fallascom'
                      ? 'Junta Central Fallera'
                      : r.source === 'hablemosdefallas'
                        ? 'Hablemos de Fallas'
                        : r.source === 'totfalles'
                          ? 'TotFalles'
                          : r.source === 'fallasvlc'
                            ? 'Fallas VLC'
                            : r.source === 'fallers'
                              ? 'Fallers'
                              : r.source === 'fotosfallas'
                                ? 'FotosFallas'
                                : r.source === 'donfalleret'
                                  ? 'Don Falleret'
                                  : r.source === 'vivelasfallas'
                                    ? 'Vive las Fallas'
                                    : r.source === 'fallasdeespecial'
                                      ? 'Federación Especial'
                                      : r.source === 'gremioartistas'
                                        ? 'Gremio Artistas Falleros'
                                        : r.source === 'josesoriano'
                                          ? 'Archivo Soriano Izquierdo'
                                          : r.source === 'europeana'
                                            ? 'Europeana'
                                            : r.source === 'loratpenat'
                                              ? 'Falla Lo Rat Penat'
                                              : r.source === 'bayarri'
                                                ? 'Álbum Bayarri'
                                                : r.source === 'jcf'
                                                  ? 'JCF · Museu Faller'
                                                  : 'Open Data València',
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const results = scored.slice(0, limit).map(({ imageUrl, pageUrl, title, sourceLabel }) => ({
    imageUrl,
    pageUrl,
    title,
    sourceLabel,
  }));

  if (results.length < limit && params.year && commTokens.length > 0) {
    const officialRows = db
      .prepare(
        `SELECT commission, motto, boceto_url FROM official_catalog WHERE year = ? AND boceto_url IS NOT NULL`
      )
      .all(params.year) as Array<{ commission: string; motto: string | null; boceto_url: string }>;
    for (const o of officialRows) {
      if (results.length >= limit) break;
      if (!o.boceto_url || seen.has(o.boceto_url)) continue;
      const hay = normalize(`${o.commission} ${o.motto ?? ''}`);
      if (commTokens.some((t) => hay.includes(t))) {
        seen.add(o.boceto_url);
        results.push({
          imageUrl: o.boceto_url,
          pageUrl: o.boceto_url,
          title: o.commission,
          sourceLabel: 'Open Data València',
        });
      }
    }
  }

  return results;
}

export function findReferencePhotoByMetadata(params: {
  commission?: string | null;
  year?: number | null;
  motto?: string | null;
}): { imageUrl: string; pageUrl: string | null; sourceLabel: string } | null {
  const gallery = findReferenceGalleryByMetadata(params, 1);
  if (gallery.length === 0) return null;
  return {
    imageUrl: gallery[0].imageUrl,
    pageUrl: gallery[0].pageUrl,
    sourceLabel: gallery[0].sourceLabel,
  };
}


interface SeedSnapshot {
  exportedAt: string;
  officialCatalog: Array<Record<string, unknown>>;
  historicalFallas: Array<Record<string, unknown>>;
  referenceImages: Array<Record<string, unknown>>;
}

/**
 * Exports the current local SQLite catalogs & visual reference signatures to a compact
 * gzipped NDJSON stream (`seed/identificador-de-fallas-seed.json.gz`) so Render Free
 * boots pre-indexed in ~1-2 seconds with minimal RAM even at 40,000+ images.
 */
export function exportSeedSnapshot(): {
  path: string;
  bytes: number;
  officialCount: number;
  historicalCount: number;
  referenceTotal: number;
} {
  const db = getDb();
  const exportedAt = new Date().toISOString();
  const lines: string[] = [JSON.stringify({ t: 'meta', exportedAt })];

  const officialRows = db.prepare('SELECT * FROM official_catalog').all() as Array<
    Record<string, unknown>
  >;
  for (const r of officialRows) {
    lines.push(
      JSON.stringify({
        t: 'off',
        r: [
          r.id,
          r.censo_id,
          r.category,
          r.year,
          r.commission,
          r.artist,
          r.motto,
          r.section,
          r.founding_year,
          r.boceto_url,
          r.lat,
          r.lng,
          r.updated_at,
        ],
      })
    );
  }

  const historicalRows = db.prepare('SELECT * FROM historical_fallas').all() as Array<
    Record<string, unknown>
  >;
  for (const r of historicalRows) {
    lines.push(
      JSON.stringify({
        t: 'hist',
        r: [
          r.id,
          r.year,
          r.commission,
          r.artist,
          r.motto,
          r.category,
          r.section,
          r.award,
          r.source_url,
          r.updated_at,
        ],
      })
    );
  }

  const refRows = db.prepare('SELECT * FROM reference_images').all() as Array<
    Record<string, unknown>
  >;
  for (const r of refRows) {
    const arr: unknown[] = [
      r.id,
      r.source,
      r.title,
      r.year,
      r.commission,
      r.artist,
      r.motto,
      r.category,
      r.section,
      r.page_url,
      r.thumb_url,
      r.lat,
      r.lng,
      r.dhash,
      r.color_vec,
      r.indexed_at,
    ];
    if (r.v_dhash != null || r.top_dhash != null) {
      arr.push(r.v_dhash ?? null, r.top_dhash ?? null);
    }
    lines.push(JSON.stringify({ t: 'ref', r: arr }));
  }

  fs.mkdirSync(path.dirname(seedPath), { recursive: true });
  const compressed = zlib.gzipSync(Buffer.from(lines.join('\n') + '\n', 'utf8'), { level: 9 });
  fs.writeFileSync(seedPath, compressed);

  return {
    path: seedPath,
    bytes: compressed.byteLength,
    officialCount: officialRows.length,
    historicalCount: historicalRows.length,
    referenceTotal: refRows.length,
  };
}

/**
 * Loads `seed/identificador-de-fallas-seed.json.gz` automatically on startup if the SQLite database is fresh/empty.
 * Streams line-by-line from the gzipped NDJSON buffer (zero giant V8 object arrays — scales cleanly to 50,000+ images on Render 512MB)
 * while staying backward-compatible with legacy monolithic JSON snapshots.
 */
export function loadSeedSnapshotIfEmpty(): boolean {
  if (!fs.existsSync(seedPath)) return false;

  const stats = getDatabaseStats();
  if (stats.officialCount > 0 && stats.historicalCount > 0 && stats.referenceTotal > 0) {
    return false;
  }

  const rawBuf = zlib.gunzipSync(fs.readFileSync(seedPath));
  const db = getDb();
  const nowIso = new Date().toISOString();

  const insOff = db.prepare(`
    INSERT OR IGNORE INTO official_catalog (
      id, censo_id, category, year, commission, artist, motto, section,
      founding_year, boceto_url, lat, lng, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insHist = db.prepare(`
    INSERT OR IGNORE INTO historical_fallas (
      id, year, commission, artist, motto, category, section, award, source_url, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insRef = db.prepare(`
    INSERT OR IGNORE INTO reference_images (
      id, source, title, year, commission, artist, motto, category, section,
      page_url, thumb_url, lat, lng, dhash, color_vec, indexed_at, v_dhash, top_dhash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const firstNewline = rawBuf.indexOf(10);
  const firstLine =
    firstNewline > 0 ? rawBuf.toString('utf8', 0, Math.min(firstNewline, 256)) : '';
  const isNdjson = firstLine.startsWith('{"t":"meta"');

  db.exec('BEGIN');
  try {
    if (isNdjson) {
      let offset = 0;
      while (offset < rawBuf.length) {
        let end = rawBuf.indexOf(10, offset);
        if (end === -1) end = rawBuf.length;
        if (end > offset) {
          const rec = JSON.parse(rawBuf.toString('utf8', offset, end)) as {
            t?: string;
            exportedAt?: string;
            r?: unknown[];
          };
          if (rec.t === 'meta' && rec.exportedAt && stats.officialCount === 0) {
            db.prepare(
              `INSERT OR REPLACE INTO meta (key, value) VALUES ('last_official_sync', ?)`
            ).run(rec.exportedAt);
          } else if (rec.t === 'off' && stats.officialCount === 0 && Array.isArray(rec.r)) {
            const r = rec.r;
            insOff.run(
              String(r[0]),
              Number(r[1]),
              String(r[2]),
              r[3] == null ? null : Number(r[3]),
              String(r[4]),
              r[5] == null ? null : String(r[5]),
              r[6] == null ? null : String(r[6]),
              r[7] == null ? null : String(r[7]),
              r[8] == null ? null : Number(r[8]),
              r[9] == null ? null : String(r[9]),
              r[10] == null ? null : Number(r[10]),
              r[11] == null ? null : Number(r[11]),
              String(r[12] ?? nowIso)
            );
          } else if (rec.t === 'hist' && stats.historicalCount === 0 && Array.isArray(rec.r)) {
            const r = rec.r;
            insHist.run(
              String(r[0]),
              Number(r[1]),
              String(r[2]),
              r[3] == null ? null : String(r[3]),
              r[4] == null ? null : String(r[4]),
              String(r[5] ?? 'grande'),
              r[6] == null ? null : String(r[6]),
              r[7] == null ? null : String(r[7]),
              String(r[8] ?? ''),
              String(r[9] ?? nowIso)
            );
          } else if (rec.t === 'ref' && stats.referenceTotal === 0 && Array.isArray(rec.r)) {
            const r = rec.r;
            insRef.run(
              String(r[0]),
              String(r[1]),
              String(r[2]),
              r[3] == null ? null : Number(r[3]),
              r[4] == null ? null : String(r[4]),
              r[5] == null ? null : String(r[5]),
              r[6] == null ? null : String(r[6]),
              String(r[7] ?? 'grande'),
              r[8] == null ? null : String(r[8]),
              String(r[9] ?? ''),
              String(r[10] ?? ''),
              r[11] == null ? null : Number(r[11]),
              r[12] == null ? null : Number(r[12]),
              String(r[13] ?? ''),
              String(r[14] ?? '[]'),
              String(r[15] ?? nowIso),
              r[16] == null ? null : String(r[16]),
              r[17] == null ? null : String(r[17])
            );
          }
        }
        offset = end + 1;
      }
    } else {
      const snapshot = JSON.parse(rawBuf.toString('utf8')) as Partial<SeedSnapshot>;
      if (stats.officialCount === 0 && Array.isArray(snapshot.officialCatalog)) {
        for (const r of snapshot.officialCatalog) {
          insOff.run(
            String(r.id),
            Number(r.censo_id),
            String(r.category),
            r.year == null ? null : Number(r.year),
            String(r.commission),
            r.artist == null ? null : String(r.artist),
            r.motto == null ? null : String(r.motto),
            r.section == null ? null : String(r.section),
            r.founding_year == null ? null : Number(r.founding_year),
            r.boceto_url == null ? null : String(r.boceto_url),
            r.lat == null ? null : Number(r.lat),
            r.lng == null ? null : Number(r.lng),
            String(r.updated_at ?? nowIso)
          );
        }
        if (snapshot.exportedAt) {
          db.prepare(
            `INSERT OR REPLACE INTO meta (key, value) VALUES ('last_official_sync', ?)`
          ).run(snapshot.exportedAt);
        }
      }

      if (stats.historicalCount === 0 && Array.isArray(snapshot.historicalFallas)) {
        for (const r of snapshot.historicalFallas) {
          insHist.run(
            String(r.id),
            Number(r.year),
            String(r.commission),
            r.artist == null ? null : String(r.artist),
            r.motto == null ? null : String(r.motto),
            String(r.category ?? 'grande'),
            r.section == null ? null : String(r.section),
            r.award == null ? null : String(r.award),
            String(r.source_url ?? ''),
            String(r.updated_at ?? nowIso)
          );
        }
      }

      if (stats.referenceTotal === 0 && Array.isArray(snapshot.referenceImages)) {
        for (const r of snapshot.referenceImages) {
          insRef.run(
            String(r.id),
            String(r.source),
            String(r.title),
            r.year == null ? null : Number(r.year),
            r.commission == null ? null : String(r.commission),
            r.artist == null ? null : String(r.artist),
            r.motto == null ? null : String(r.motto),
            String(r.category ?? 'grande'),
            r.section == null ? null : String(r.section),
            String(r.page_url ?? ''),
            String(r.thumb_url ?? ''),
            r.lat == null ? null : Number(r.lat),
            r.lng == null ? null : Number(r.lng),
            String(r.dhash ?? ''),
            String(r.color_vec ?? '[]'),
            String(r.indexed_at ?? nowIso),
            null,
            null
          );
        }
      }
    }

    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    console.warn('[Identificador de Fallas Seed] Error cargando snapshot:', err);
    return false;
  }
}

/**
 * True constant-RAM streaming seed loader for Render Free (512MB):
 * pipes `createReadStream -> createGunzip -> readline` (~64 KB buffer regardless of catalog size,
 * scaling effortlessly to 60,000-100,000+ images!). Falls back to sync loader for legacy JSON files.
 */
export async function loadSeedSnapshotIfEmptyAsync(): Promise<boolean> {
  if (!fs.existsSync(seedPath)) return false;

  const stats = getDatabaseStats();
  if (stats.officialCount > 0 && stats.historicalCount > 0 && stats.referenceTotal > 0) {
    return false;
  }

  const db = getDb();
  const nowIso = new Date().toISOString();

  const insOff = db.prepare(`
    INSERT OR IGNORE INTO official_catalog (
      id, censo_id, category, year, commission, artist, motto, section,
      founding_year, boceto_url, lat, lng, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insHist = db.prepare(`
    INSERT OR IGNORE INTO historical_fallas (
      id, year, commission, artist, motto, category, section, award, source_url, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insRef = db.prepare(`
    INSERT OR IGNORE INTO reference_images (
      id, source, title, year, commission, artist, motto, category, section,
      page_url, thumb_url, lat, lng, dhash, color_vec, indexed_at, v_dhash, top_dhash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const gunzip = zlib.createGunzip();
  const stream = fs.createReadStream(seedPath).pipe(gunzip);
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

  let sawFirstLine = false;
  let isLegacyFormat = false;
  let inTx = false;

  try {
    for await (const line of rl) {
      if (!line) continue;
      if (!sawFirstLine) {
        sawFirstLine = true;
        if (!line.startsWith('{"t":"meta"')) {
          isLegacyFormat = true;
          rl.close();
          stream.destroy();
          break;
        }
        db.exec('BEGIN');
        inTx = true;
      }

      const rec = JSON.parse(line) as {
        t?: string;
        exportedAt?: string;
        r?: unknown[];
      };

      if (rec.t === 'meta' && rec.exportedAt && stats.officialCount === 0) {
        db.prepare(
          `INSERT OR REPLACE INTO meta (key, value) VALUES ('last_official_sync', ?)`
        ).run(rec.exportedAt);
      } else if (rec.t === 'off' && stats.officialCount === 0 && Array.isArray(rec.r)) {
        const r = rec.r;
        insOff.run(
          String(r[0]),
          Number(r[1]),
          String(r[2]),
          r[3] == null ? null : Number(r[3]),
          String(r[4]),
          r[5] == null ? null : String(r[5]),
          r[6] == null ? null : String(r[6]),
          r[7] == null ? null : String(r[7]),
          r[8] == null ? null : Number(r[8]),
          r[9] == null ? null : String(r[9]),
          r[10] == null ? null : Number(r[10]),
          r[11] == null ? null : Number(r[11]),
          String(r[12] ?? nowIso)
        );
      } else if (rec.t === 'hist' && stats.historicalCount === 0 && Array.isArray(rec.r)) {
        const r = rec.r;
        insHist.run(
          String(r[0]),
          Number(r[1]),
          String(r[2]),
          r[3] == null ? null : String(r[3]),
          r[4] == null ? null : String(r[4]),
          String(r[5] ?? 'grande'),
          r[6] == null ? null : String(r[6]),
          r[7] == null ? null : String(r[7]),
          String(r[8] ?? ''),
          String(r[9] ?? nowIso)
        );
      } else if (rec.t === 'ref' && stats.referenceTotal === 0 && Array.isArray(rec.r)) {
        const r = rec.r;
        insRef.run(
          String(r[0]),
          String(r[1]),
          String(r[2]),
          r[3] == null ? null : Number(r[3]),
          r[4] == null ? null : String(r[4]),
          r[5] == null ? null : String(r[5]),
          r[6] == null ? null : String(r[6]),
          String(r[7] ?? 'grande'),
          r[8] == null ? null : String(r[8]),
          String(r[9] ?? ''),
          String(r[10] ?? ''),
          r[11] == null ? null : Number(r[11]),
          r[12] == null ? null : Number(r[12]),
          String(r[13] ?? ''),
          String(r[14] ?? '[]'),
          String(r[15] ?? nowIso),
          r[16] == null ? null : String(r[16]),
          r[17] == null ? null : String(r[17])
        );
      }
    }

    if (isLegacyFormat) {
      return loadSeedSnapshotIfEmpty();
    }
    if (inTx) {
      db.exec('COMMIT');
    }
    return sawFirstLine;
  } catch (err) {
    if (inTx) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
    }
    console.warn('[Identificador de Fallas Seed] Error cargando snapshot en streaming:', err);
    return false;
  }
}

export interface CommunityRejectionRecord {
  id: string;
  dHash: string;
  colorVecJson: string;
  rejectedYear: number | null;
  rejectedCommission: string | null;
  rejectedMotto: string | null;
  rejectedImageUrl: string | null;
  rejectionsCount: number;
  voterHashesJson: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Records a user's "No es esta" rejection for a specific photo + candidate.
 * Anti-troll rule:
 * - Same IP cannot vote twice on the same rejection (deduplicated by salted voterHash).
 * - Immediately excludes that candidate for the same user, and globally excludes it
 *   once >= 2 independent voters confirm it's a wrong match.
 */
export function recordCommunityRejection(input: {
  visualSignature: VisualSignature;
  year?: number | null;
  commission?: string | null;
  motto?: string | null;
  referenceImageUrl?: string | null;
  voterHash: string;
}): CommunityRejectionRecord | null {
  if (!input.commission && !input.referenceImageUrl && !input.motto) return null;
  const db = getDb();
  const now = new Date().toISOString();

  const normKey = `${(input.commission ?? '').toLowerCase().trim()}|${input.year ?? ''}|${(input.referenceImageUrl ?? '').trim()}`;
  const existingRows = db
    .prepare(
      `SELECT id, dhash, color_vec, rejected_year, rejected_commission, rejected_motto,
              rejected_image_url, rejections_count, voter_hashes, created_at, updated_at
       FROM community_rejections`
    )
    .all() as Array<{
    id: string;
    dhash: string;
    color_vec: string;
    rejected_year: number | null;
    rejected_commission: string | null;
    rejected_motto: string | null;
    rejected_image_url: string | null;
    rejections_count: number;
    voter_hashes: string;
    created_at: string;
    updated_at: string;
  }>;

  for (const row of existingRows) {
    const rowKey = `${(row.rejected_commission ?? '').toLowerCase().trim()}|${row.rejected_year ?? ''}|${(row.rejected_image_url ?? '').trim()}`;
    if (rowKey !== normKey) continue;
    if (hammingDistanceHex(input.visualSignature.dHash, row.dhash) > 10) continue;

    let colorVec: number[] = [];
    try {
      colorVec = JSON.parse(row.color_vec) as number[];
    } catch {
      continue;
    }
    if (computeVisualSimilarity(input.visualSignature, { dHash: row.dhash, colorVec }) < 88) {
      continue;
    }

    let voters: string[] = [];
    try {
      voters = JSON.parse(row.voter_hashes) as string[];
    } catch {
      voters = [];
    }
    if (!voters.includes(input.voterHash)) {
      voters.push(input.voterHash);
    }
    const count = voters.length;
    const voterHashesJson = JSON.stringify(voters.slice(-50));

    db.prepare(
      `UPDATE community_rejections
       SET rejections_count = ?, voter_hashes = ?, updated_at = ?
       WHERE id = ?`
    ).run(count, voterHashesJson, now, row.id);

    return {
      id: row.id,
      dHash: row.dhash,
      colorVecJson: row.color_vec,
      rejectedYear: row.rejected_year,
      rejectedCommission: row.rejected_commission,
      rejectedMotto: row.rejected_motto,
      rejectedImageUrl: row.rejected_image_url,
      rejectionsCount: count,
      voterHashesJson,
      createdAt: row.created_at,
      updatedAt: now,
    };
  }

  const id = `rej-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const colorVecJson = JSON.stringify(input.visualSignature.colorVec);
  const voterHashesJson = JSON.stringify([input.voterHash]);

  db.prepare(
    `INSERT INTO community_rejections (
      id, dhash, color_vec, rejected_year, rejected_commission, rejected_motto,
      rejected_image_url, rejections_count, voter_hashes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.visualSignature.dHash,
    colorVecJson,
    input.year ?? null,
    input.commission?.trim() || null,
    input.motto?.trim() || null,
    input.referenceImageUrl?.trim() || null,
    1,
    voterHashesJson,
    now,
    now
  );

  return {
    id,
    dHash: input.visualSignature.dHash,
    colorVecJson,
    rejectedYear: input.year ?? null,
    rejectedCommission: input.commission?.trim() || null,
    rejectedMotto: input.motto?.trim() || null,
    rejectedImageUrl: input.referenceImageUrl?.trim() || null,
    rejectionsCount: 1,
    voterHashesJson,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Returns candidates previously rejected for this photo:
 * - Globally excluded when >= 2 independent users confirmed "No es esta" (anti-troll!).
 * - Immediately excluded for the same user (matching voterHash).
 */
export function findCommunityRejectionsForPhoto(
  sig: VisualSignature,
  voterHash?: string
): Array<{
  year?: number | null;
  commission?: string | null;
  motto?: string | null;
  referenceImageUrl?: string | null;
}> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT dhash, color_vec, rejected_year, rejected_commission, rejected_motto,
              rejected_image_url, rejections_count, voter_hashes
       FROM community_rejections`
    )
    .all() as Array<{
    dhash: string;
    color_vec: string;
    rejected_year: number | null;
    rejected_commission: string | null;
    rejected_motto: string | null;
    rejected_image_url: string | null;
    rejections_count: number;
    voter_hashes: string;
  }>;

  const out: Array<{
    year?: number | null;
    commission?: string | null;
    motto?: string | null;
    referenceImageUrl?: string | null;
  }> = [];

  for (const row of rows) {
    if (hammingDistanceHex(sig.dHash, row.dhash) > 10) continue;
    let voters: string[] = [];
    try {
      voters = JSON.parse(row.voter_hashes) as string[];
    } catch {
      voters = [];
    }
    const isConsensus = row.rejections_count >= 2;
    const isSameVoter = Boolean(voterHash && voters.includes(voterHash));
    if (!isConsensus && !isSameVoter) continue;

    let colorVec: number[] = [];
    try {
      colorVec = JSON.parse(row.color_vec) as number[];
    } catch {
      continue;
    }
    if (computeVisualSimilarity(sig, { dHash: row.dhash, colorVec }) >= 88) {
      out.push({
        year: row.rejected_year,
        commission: row.rejected_commission,
        motto: row.rejected_motto,
        referenceImageUrl: row.rejected_image_url,
      });
    }
  }

  return out;
}

export interface GalleryPhotoRejectionRecord {
  id: string;
  fallaKey: string;
  commission: string | null;
  year: number | null;
  imageUrl: string;
  rejectionsCount: number;
  voterHashesJson: string;
  createdAt: string;
  updatedAt: string;
}

export function normalizeFallaGalleryKey(
  commission: string | null | undefined,
  year: number | null | undefined
): string {
  const normComm = (commission ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return `${normComm || 'unknown'}|${year ?? ''}`;
}

export function recordGalleryPhotoRejection(input: {
  commission?: string | null;
  year?: number | null;
  imageUrl: string;
  voterHash: string;
}): GalleryPhotoRejectionRecord | null {
  const cleanUrl = input.imageUrl.trim();
  if (!cleanUrl) return null;

  const db = getDb();
  const now = new Date().toISOString();
  const fallaKey = normalizeFallaGalleryKey(input.commission, input.year);

  const existing = db
    .prepare(
      `SELECT id, falla_key, commission, year, image_url, rejections_count, voter_hashes, created_at
       FROM gallery_photo_rejections
       WHERE falla_key = ? AND image_url = ?
       LIMIT 1`
    )
    .get(fallaKey, cleanUrl) as
    | {
        id: string;
        falla_key: string;
        commission: string | null;
        year: number | null;
        image_url: string;
        rejections_count: number;
        voter_hashes: string;
        created_at: string;
      }
    | undefined;

  if (existing) {
    let voters: string[] = [];
    try {
      voters = JSON.parse(existing.voter_hashes) as string[];
    } catch {
      voters = [];
    }
    if (!voters.includes(input.voterHash)) {
      voters.push(input.voterHash);
    }
    const count = voters.length;
    const voterHashesJson = JSON.stringify(voters.slice(-50));

    db.prepare(
      `UPDATE gallery_photo_rejections
       SET rejections_count = ?, voter_hashes = ?, updated_at = ?
       WHERE id = ?`
    ).run(count, voterHashesJson, now, existing.id);

    return {
      id: existing.id,
      fallaKey: existing.falla_key,
      commission: existing.commission,
      year: existing.year,
      imageUrl: existing.image_url,
      rejectionsCount: count,
      voterHashesJson,
      createdAt: existing.created_at,
      updatedAt: now,
    };
  }

  const id = `grej-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const voterHashesJson = JSON.stringify([input.voterHash]);

  db.prepare(
    `INSERT INTO gallery_photo_rejections (
      id, falla_key, commission, year, image_url, rejections_count, voter_hashes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    fallaKey,
    input.commission?.trim() || null,
    input.year ?? null,
    cleanUrl,
    1,
    voterHashesJson,
    now,
    now
  );

  return {
    id,
    fallaKey,
    commission: input.commission?.trim() || null,
    year: input.year ?? null,
    imageUrl: cleanUrl,
    rejectionsCount: 1,
    voterHashesJson,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Returns gallery photo URLs rejected for this falla:
 * - Immediately excluded for the same user (matching voterHash).
 * - Globally excluded once >= 2 independent users flag the photo (anti-troll).
 */
export function findRejectedGalleryUrlsForFalla(
  commission: string | null | undefined,
  year: number | null | undefined,
  voterHash?: string
): Set<string> {
  const db = getDb();
  const fallaKey = normalizeFallaGalleryKey(commission, year);
  const rows = db
    .prepare(
      `SELECT image_url, rejections_count, voter_hashes
       FROM gallery_photo_rejections
       WHERE falla_key = ?`
    )
    .all(fallaKey) as Array<{
    image_url: string;
    rejections_count: number;
    voter_hashes: string;
  }>;

  const blocked = new Set<string>();
  for (const row of rows) {
    let voters: string[] = [];
    try {
      voters = JSON.parse(row.voter_hashes) as string[];
    } catch {
      voters = [];
    }
    const isConsensus = row.rejections_count >= 2;
    const isSameVoter = Boolean(voterHash && voters.includes(voterHash));
    if (isConsensus || isSameVoter) {
      blocked.add(row.image_url);
    }
  }
  return blocked;
}

/**
 * Reads an integer monthly counter stored in the `meta` table (e.g., `gcv_usage_2026-12`).
 */
export function getMonthlyUsageCount(key: string): number {
  const db = getDb();
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  const parsed = Number(row?.value ?? '0');
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

/**
 * Atomically increments an integer monthly counter stored in the `meta` table and returns the new value.
 */
export function incrementMonthlyUsageCount(key: string): number {
  const db = getDb();
  const next = getMonthlyUsageCount(key) + 1;
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(key, String(next));
  return next;
}
