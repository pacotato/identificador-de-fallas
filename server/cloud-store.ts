import {
  getDb,
  type CommunityConfirmationRecord,
  type CommunityRejectionRecord,
  type GalleryPhotoRejectionRecord,
} from './db.js';
import type { FallaCategory } from './types.js';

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
