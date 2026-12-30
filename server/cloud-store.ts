import {
  getDb,
  type CommunityConfirmationRecord,
  type CommunityRejectionRecord,
  type GalleryPhotoRejectionRecord,
} from './db.js';
import type { FallaCategory, ReferenceImageRecord, ReferenceSource } from './types.js';

interface TursoArg {
  type: 'text' | 'integer' | 'null';
  value?: string;
}

interface TursoPipelineResponse {
  results?: Array<{
    type?: string;
    response?: {
      type?: string;
      result?: {
        cols?: Array<{ name?: string }>;
        rows?: Array<Array<{ type?: string; value?: string | null }>>;
      };
    };
    error?: { message?: string };
  }>;
}

function getTursoConfig(): { endpoint: string; token: string } | null {
  const rawUrl = process.env.TURSO_DATABASE_URL?.trim();
  const token = process.env.TURSO_AUTH_TOKEN?.trim();
  if (!rawUrl || !token) return null;

  const httpsUrl = rawUrl.replace(/^libsql:\/\//i, 'https://').replace(/\/+$/, '');
  if (!httpsUrl.startsWith('https://')) return null;
  return { endpoint: `${httpsUrl}/v2/pipeline`, token };
}

export function isTursoConfigured(): boolean {
  return getTursoConfig() !== null;
}

function toArg(v: string | number | null | undefined): TursoArg {
  if (v === null || v === undefined) return { type: 'null' };
  if (typeof v === 'number' && Number.isInteger(v)) {
    return { type: 'integer', value: String(v) };
  }
  return { type: 'text', value: String(v) };
}

async function execTurso(
  statements: Array<{ sql: string; args?: Array<string | number | null | undefined> }>
): Promise<TursoPipelineResponse | null> {
  const cfg = getTursoConfig();
  if (!cfg) return null;

  const requests = [
    ...statements.map((st) => ({
      type: 'execute',
      stmt: {
        sql: st.sql,
        ...(st.args && st.args.length > 0 ? { args: st.args.map(toArg) } : {}),
      },
    })),
    { type: 'close' },
  ];

  try {
    const res = await fetch(cfg.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    return (await res.json()) as TursoPipelineResponse;
  } catch {
    return null;
  }
}

/**
 * Ensures Turso cloud tables exist and pulls all persisted community confirmations
 * into the local SQLite database on startup (making Render Free restarts lossless!).
 */
export async function initTursoAndPullIntoLocalDb(): Promise<{
  enabled: boolean;
  pulledConfirmations: number;
}> {
  if (!isTursoConfigured()) {
    return { enabled: false, pulledConfirmations: 0 };
  }

  const res = await execTurso([
    {
      sql: `CREATE TABLE IF NOT EXISTS community_confirmations (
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
      )`,
    },
    {
      sql: `SELECT id, year, artist, commission, motto, category, section, award, neighborhood,
                   summary, reference_image_url, reference_page_url, dhash, color_vec,
                   ai_visual_score, status, confirmations_count, voter_hashes, created_at, updated_at
            FROM community_confirmations`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS community_rejections (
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
      )`,
    },
    {
      sql: `SELECT id, dhash, color_vec, rejected_year, rejected_commission, rejected_motto,
                   rejected_image_url, rejections_count, voter_hashes, created_at, updated_at
            FROM community_rejections`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS gallery_photo_rejections (
        id TEXT PRIMARY KEY,
        falla_key TEXT NOT NULL,
        commission TEXT,
        year INTEGER,
        image_url TEXT NOT NULL,
        rejections_count INTEGER NOT NULL DEFAULT 1,
        voter_hashes TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    },
    {
      sql: `SELECT id, falla_key, commission, year, image_url, rejections_count, voter_hashes, created_at, updated_at
            FROM gallery_photo_rejections`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS reference_vectors (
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
        embedding F16_BLOB(512) NOT NULL,
        indexed_at TEXT NOT NULL
      )`,
    },
    {
      sql: `CREATE INDEX IF NOT EXISTS idx_ref_vec
            ON reference_vectors (libsql_vector_idx(embedding, 'metric=cosine', 'compress_neighbors=float8'))`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS app_kv (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    },
  ]);

  const rows = res?.results?.[1]?.response?.result?.rows ?? [];
  const rejRows = res?.results?.[3]?.response?.result?.rows ?? [];
  const galRejRows = res?.results?.[5]?.response?.result?.rows ?? [];
  if (rows.length === 0 && rejRows.length === 0 && galRejRows.length === 0) {
    return { enabled: true, pulledConfirmations: 0 };
  }

  const db = getDb();
  const ins = db.prepare(`
    INSERT OR REPLACE INTO community_confirmations (
      id, year, artist, commission, motto, category, section, award, neighborhood,
      summary, reference_image_url, reference_page_url, dhash, color_vec,
      ai_visual_score, status, confirmations_count, voter_hashes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insRej = db.prepare(`
    INSERT OR REPLACE INTO community_rejections (
      id, dhash, color_vec, rejected_year, rejected_commission, rejected_motto,
      rejected_image_url, rejections_count, voter_hashes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insGalRej = db.prepare(`
    INSERT OR REPLACE INTO gallery_photo_rejections (
      id, falla_key, commission, year, image_url, rejections_count, voter_hashes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let pulled = 0;
  db.exec('BEGIN');
  try {
    for (const r of rows) {
      const val = (idx: number) => (r[idx]?.type === 'null' ? null : (r[idx]?.value ?? null));
      const id = val(0);
      const commission = val(3);
      const refImg = val(10);
      const dhash = val(12);
      if (!id || !commission || !refImg || !dhash) continue;

      ins.run(
        id,
        val(1) !== null ? Number(val(1)) : null,
        val(2),
        commission,
        val(4),
        (val(5) as FallaCategory) || 'grande',
        val(6),
        val(7),
        val(8),
        val(9),
        refImg,
        val(11),
        dhash,
        val(13) ?? '[]',
        Number(val(14) ?? 0),
        val(15) ?? 'pending',
        Number(val(16) ?? 1),
        val(17) ?? '[]',
        val(18) ?? new Date().toISOString(),
        val(19) ?? new Date().toISOString()
      );
      pulled += 1;
    }
    for (const r of rejRows) {
      const val = (idx: number) => (r[idx]?.type === 'null' ? null : (r[idx]?.value ?? null));
      const id = val(0);
      const dhash = val(1);
      if (!id || !dhash) continue;
      insRej.run(
        id,
        dhash,
        val(2) ?? '[]',
        val(3) !== null ? Number(val(3)) : null,
        val(4),
        val(5),
        val(6),
        Number(val(7) ?? 1),
        val(8) ?? '[]',
        val(9) ?? new Date().toISOString(),
        val(10) ?? new Date().toISOString()
      );
    }
    for (const r of galRejRows) {
      const val = (idx: number) => (r[idx]?.type === 'null' ? null : (r[idx]?.value ?? null));
      const id = val(0);
      const fallaKey = val(1);
      const imageUrl = val(4);
      if (!id || !fallaKey || !imageUrl) continue;
      insGalRej.run(
        id,
        fallaKey,
        val(2),
        val(3) !== null ? Number(val(3)) : null,
        imageUrl,
        Number(val(5) ?? 1),
        val(6) ?? '[]',
        val(7) ?? new Date().toISOString(),
        val(8) ?? new Date().toISOString()
      );
    }
    db.exec('COMMIT');
  } catch {
    db.exec('ROLLBACK');
  }

  return { enabled: true, pulledConfirmations: pulled };
}

export async function pushGalleryPhotoRejectionToTurso(
  rec: GalleryPhotoRejectionRecord
): Promise<boolean> {
  if (!isTursoConfigured()) return false;
  const res = await execTurso([
    {
      sql: `INSERT OR REPLACE INTO gallery_photo_rejections (
        id, falla_key, commission, year, image_url, rejections_count, voter_hashes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        rec.id,
        rec.fallaKey,
        rec.commission,
        rec.year,
        rec.imageUrl,
        rec.rejectionsCount,
        rec.voterHashesJson,
        rec.createdAt,
        rec.updatedAt,
      ],
    },
  ]);
  return Boolean(res && !res.results?.[0]?.error);
}

export async function pushCommunityRejectionToTurso(
  rec: CommunityRejectionRecord
): Promise<boolean> {
  if (!isTursoConfigured()) return false;
  const res = await execTurso([
    {
      sql: `INSERT OR REPLACE INTO community_rejections (
        id, dhash, color_vec, rejected_year, rejected_commission, rejected_motto,
        rejected_image_url, rejections_count, voter_hashes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        rec.id,
        rec.dHash,
        rec.colorVecJson,
        rec.rejectedYear,
        rec.rejectedCommission,
        rec.rejectedMotto,
        rec.rejectedImageUrl,
        rec.rejectionsCount,
        rec.voterHashesJson,
        rec.createdAt,
        rec.updatedAt,
      ],
    },
  ]);
  return Boolean(res && !res.results?.[0]?.error);
}

export async function pushCommunityConfirmationToTurso(
  rec: CommunityConfirmationRecord & { colorVecJson: string; voterHashesJson: string }
): Promise<boolean> {
  if (!isTursoConfigured()) return false;
  const res = await execTurso([
    {
      sql: `INSERT OR REPLACE INTO community_confirmations (
        id, year, artist, commission, motto, category, section, award, neighborhood,
        summary, reference_image_url, reference_page_url, dhash, color_vec,
        ai_visual_score, status, confirmations_count, voter_hashes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        rec.id,
        rec.year,
        rec.artist,
        rec.commission,
        rec.motto,
        rec.category,
        rec.section,
        rec.award,
        rec.neighborhood,
        rec.summary,
        rec.referenceImageUrl,
        rec.referencePageUrl,
        rec.dHash,
        rec.colorVecJson,
        rec.aiVisualScore,
        rec.status,
        rec.confirmationsCount,
        rec.voterHashesJson,
        rec.createdAt,
        rec.updatedAt,
      ],
    },
  ]);
  return Boolean(res && !res.results?.[0]?.error);
}

// --- Cloud Semantic Vector Search (Turso F16_BLOB(512) + LM-DiskANN, 0 MB local RAM!) ---

export interface TursoVectorRecord {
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
}

function formatVectorJson(embedding: number[]): string {
  return `[${embedding.map((n) => (Number.isFinite(n) ? Number(n.toFixed(6)) : 0)).join(',')}]`;
}

export async function ensureTursoVectorSchema(): Promise<boolean> {
  if (!isTursoConfigured()) return false;
  const res = await execTurso([
    {
      sql: `CREATE TABLE IF NOT EXISTS reference_vectors (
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
        embedding F16_BLOB(512) NOT NULL,
        indexed_at TEXT NOT NULL
      )`,
    },
    {
      sql: `CREATE INDEX IF NOT EXISTS idx_ref_vec
            ON reference_vectors (libsql_vector_idx(embedding, 'metric=cosine', 'compress_neighbors=float8'))`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS app_kv (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    },
  ]);
  return Boolean(res && !res.results?.[0]?.error && !res.results?.[1]?.error);
}

export async function upsertTursoReferenceVector(
  rec: TursoVectorRecord,
  embedding512: number[]
): Promise<boolean> {
  if (!isTursoConfigured() || embedding512.length !== 512) return false;
  const vecStr = formatVectorJson(embedding512);
  const res = await execTurso([
    {
      sql: `INSERT OR REPLACE INTO reference_vectors (
        id, source, title, year, commission, artist, motto, category, section,
        page_url, thumb_url, embedding, indexed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, vector16(?), ?)`,
      args: [
        rec.id,
        rec.source,
        rec.title,
        rec.year,
        rec.commission,
        rec.artist,
        rec.motto,
        rec.category,
        rec.section,
        rec.pageUrl,
        rec.thumbUrl,
        vecStr,
        new Date().toISOString(),
      ],
    },
  ]);
  return Boolean(res && !res.results?.[0]?.error);
}

export async function upsertTursoReferenceVectorsBatch(
  items: Array<{ rec: TursoVectorRecord; embedding: number[] }>
): Promise<number> {
  if (!isTursoConfigured() || items.length === 0) return 0;
  const valid = items.filter((it) => it.embedding.length === 512);
  if (valid.length === 0) return 0;
  const now = new Date().toISOString();
  const res = await execTurso(
    valid.map(({ rec, embedding }) => ({
      sql: `INSERT OR REPLACE INTO reference_vectors (
        id, source, title, year, commission, artist, motto, category, section,
        page_url, thumb_url, embedding, indexed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, vector16(?), ?)`,
      args: [
        rec.id,
        rec.source,
        rec.title,
        rec.year,
        rec.commission,
        rec.artist,
        rec.motto,
        rec.category,
        rec.section,
        rec.pageUrl,
        rec.thumbUrl,
        formatVectorJson(embedding),
        now,
      ],
    }))
  );
  if (!res?.results) return 0;
  return res.results.filter((r) => r.type === 'ok' && !r.error).length;
}

export async function searchTursoSemanticVectors(
  embedding512: number[],
  opts?: {
    limit?: number;
    yearMin?: number | null;
    yearMax?: number | null;
    category?: FallaCategory | null;
    minSimilarity?: number;
  }
): Promise<ReferenceImageRecord[]> {
  if (!isTursoConfigured() || embedding512.length !== 512) return [];
  const limit = opts?.limit ?? 6;
  const minSimilarity = opts?.minSimilarity ?? 58;
  const hasFilters = Boolean(
    opts?.yearMin != null || opts?.yearMax != null || (opts?.category && opts.category !== 'desconocido')
  );
  const topK = hasFilters ? Math.max(limit * 6, 36) : Math.max(limit * 2, 12);
  const vecStr = formatVectorJson(embedding512);

  const res = await execTurso([
    {
      sql: `SELECT rv.id, rv.source, rv.title, rv.year, rv.commission, rv.artist, rv.motto,
                   rv.category, rv.section, rv.page_url, rv.thumb_url,
                   vector_distance_cos(rv.embedding, vector16(?)) AS dist
            FROM vector_top_k('idx_ref_vec', vector16(?), ?) AS vt
            JOIN reference_vectors AS rv ON rv.rowid = vt.id`,
      args: [vecStr, vecStr, topK],
    },
  ]);

  const rows = res?.results?.[0]?.response?.result?.rows ?? [];
  if (rows.length === 0) return [];

  const matches: ReferenceImageRecord[] = [];
  for (const r of rows) {
    const val = (idx: number) => (r[idx]?.type === 'null' ? null : (r[idx]?.value ?? null));
    const id = val(0);
    const source = (val(1) as ReferenceSource) || 'bdfallas';
    const title = val(2) ?? '';
    const year = val(3) !== null ? Number(val(3)) : null;
    const commission = val(4);
    const artist = val(5);
    const motto = val(6);
    const category = (val(7) as FallaCategory) || 'grande';
    const section = val(8);
    const pageUrl = val(9) ?? '';
    const thumbUrl = val(10) ?? '';
    const distRaw = val(11);
    const dist = distRaw !== null ? Number(distRaw) : 1;
    if (!id || !thumbUrl || !Number.isFinite(dist)) continue;

    if (opts?.yearMin != null && year !== null && year < opts.yearMin) continue;
    if (opts?.yearMax != null && year !== null && year > opts.yearMax) continue;
    if (
      opts?.category &&
      opts.category !== 'desconocido' &&
      category !== 'desconocido' &&
      category !== opts.category
    ) {
      continue;
    }

    const similarity = Math.round(Math.max(0, Math.min(1, 1 - dist)) * 100);
    if (similarity < minSimilarity) continue;

    matches.push({
      id,
      source,
      title,
      year,
      commission,
      artist,
      motto,
      category,
      section,
      pageUrl,
      thumbUrl,
      lat: null,
      lng: null,
      similarity,
    });
  }

  matches.sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0));
  return matches.slice(0, limit);
}

let cachedVectorCount: { count: number; fetchedAt: number } | null = null;

export async function getTursoVectorCount(forceRefresh = false): Promise<number> {
  if (!isTursoConfigured()) return 0;
  if (!forceRefresh && cachedVectorCount && Date.now() - cachedVectorCount.fetchedAt < 60_000) {
    return cachedVectorCount.count;
  }
  const res = await execTurso([{ sql: `SELECT COUNT(*) AS c FROM reference_vectors` }]);
  const raw = res?.results?.[0]?.response?.result?.rows?.[0]?.[0]?.value;
  const count = raw ? Number(raw) : 0;
  cachedVectorCount = { count: Number.isFinite(count) ? count : 0, fetchedAt: Date.now() };
  return cachedVectorCount.count;
}

export interface TursoVectorEntry {
  id: string;
  year: number | null;
  commission: string | null;
  title: string;
  category: FallaCategory;
}

export async function getExistingTursoVectorIds(): Promise<Set<string>> {
  const ids = new Set<string>();
  if (!isTursoConfigured()) return ids;
  const res = await execTurso([{ sql: `SELECT id FROM reference_vectors` }]);
  const rows = res?.results?.[0]?.response?.result?.rows ?? [];
  for (const r of rows) {
    const v = r[0]?.value;
    if (v) ids.add(v);
  }
  return ids;
}

export async function getExistingTursoVectorEntries(): Promise<TursoVectorEntry[]> {
  const entries: TursoVectorEntry[] = [];
  if (!isTursoConfigured()) return entries;
  const res = await execTurso([
    { sql: `SELECT id, year, commission, title, category FROM reference_vectors` },
  ]);
  const rows = res?.results?.[0]?.response?.result?.rows ?? [];
  for (const r of rows) {
    const val = (idx: number) => (r[idx]?.type === 'null' ? null : (r[idx]?.value ?? null));
    const id = val(0);
    if (!id) continue;
    const yearRaw = val(1);
    const parsedYear = yearRaw !== null ? Number(yearRaw) : null;
    entries.push({
      id,
      year: parsedYear !== null && Number.isFinite(parsedYear) ? parsedYear : null,
      commission: val(2),
      title: val(3) ?? '',
      category: (val(4) as FallaCategory) || 'grande',
    });
  }
  return entries;
}

export async function getTursoKv(key: string): Promise<string | null> {
  if (!isTursoConfigured()) return null;
  const res = await execTurso([
    { sql: `SELECT value FROM app_kv WHERE key = ? LIMIT 1`, args: [key] },
  ]);
  const cell = res?.results?.[0]?.response?.result?.rows?.[0]?.[0];
  if (!cell || cell.type === 'null') return null;
  return cell.value ?? null;
}

export async function setTursoKv(key: string, value: string): Promise<boolean> {
  if (!isTursoConfigured()) return false;
  const res = await execTurso([
    {
      sql: `INSERT OR REPLACE INTO app_kv (key, value, updated_at) VALUES (?, ?, ?)`,
      args: [key, value, new Date().toISOString()],
    },
  ]);
  return Boolean(res && !res.results?.[0]?.error);
}

export async function getTursoMonthlyUsage(key: string): Promise<number> {
  const raw = await getTursoKv(key);
  const parsed = Number(raw ?? '0');
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

export async function incrementTursoMonthlyUsage(key: string): Promise<number> {
  if (!isTursoConfigured()) return 0;
  const nowIso = new Date().toISOString();
  const res = await execTurso([
    {
      sql: `INSERT INTO app_kv (key, value, updated_at) VALUES (?, '1', ?)
            ON CONFLICT(key) DO UPDATE SET
              value = CAST(CAST(value AS INTEGER) + 1 AS TEXT),
              updated_at = excluded.updated_at`,
      args: [key, nowIso],
    },
    { sql: `SELECT value FROM app_kv WHERE key = ? LIMIT 1`, args: [key] },
  ]);
  const raw = res?.results?.[1]?.response?.result?.rows?.[0]?.[0]?.value;
  const count = Number(raw ?? '0');
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}
