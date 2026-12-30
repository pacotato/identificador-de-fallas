import 'dotenv/config';
import {
  ensureTursoVectorSchema,
  getExistingTursoVectorEntries,
  getTursoVectorCount,
  isTursoConfigured,
  upsertTursoReferenceVectorsBatch,
  type TursoVectorEntry,
  type TursoVectorRecord,
} from './cloud-store.js';
import { getDb, loadSeedSnapshotIfEmptyAsync } from './db.js';
import { fetchReferenceImageAsBase64 } from './lens.js';
import { embedImageWithGemini } from './providers.js';
import type { FallaCategory, ReferenceSource } from './types.js';

interface CandidateRow {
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
}

export interface FallaAngleKeyInput {
  year: number | null;
  commission: string | null;
  title: string;
  category: FallaCategory | string;
}

export function buildFallaAngleKey(entry: FallaAngleKeyInput): string {
  return `${entry.year ?? 'x'}|${(entry.commission ?? entry.title).toLowerCase().slice(0, 40)}|${entry.category}`;
}

export function buildExistingAngleCounts(entries: FallaAngleKeyInput[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const key = buildFallaAngleKey(entry);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * Selects high-impact priority monuments from our 65,131-image catalog to embed first:
 * - Reserves VECTOR_HISTORICAL_RESERVE_PCT (default 15%) of every batch for real pre-1995
 *   photos (balanced oldest-first across 1930-1994) so vintage neighborhood fallas are not
 *   buried at the very end of the free-tier queue!
 * - Remaining quota follows:
 *   1) Plaza del Ayuntamiento / Falla Municipal (all years, Grande + Infantil)
 *   2) Sección Especial (all years, Grande + Infantil)
 *   3) 1ªA / 1ª & Ninot Indultat
 *   4) Recent complete records (2020–2026) with real photos (non-bocetos first)
 *   5) Remaining historical & neighborhood real photos (skipping low-res or broken entries)
 */
export function selectPriorityCandidates(
  existingIds: Set<string>,
  limit: number,
  existingEntries?: FallaAngleKeyInput[]
): TursoVectorRecord[] {
  const db = getDb();
  const mode = process.env.VECTOR_MODE || 'balanced'; // 'balanced' | 'historical' | 'modern'
  const orderSql =
    mode === 'historical'
      ? `CASE
           WHEN year IS NOT NULL AND year < 2000 AND source != 'valencia_boceto' AND (
             lower(COALESCE(commission, '') || ' ' || title) LIKE '%ayuntamiento%'
             OR lower(COALESCE(commission, '') || ' ' || title) LIKE '%ajuntament%'
             OR lower(COALESCE(commission, '') || ' ' || title) LIKE '%municipal%'
             OR lower(COALESCE(section, '') || ' ' || title) LIKE '%especial%'
           ) THEN 1
           WHEN year IS NOT NULL AND year BETWEEN 1920 AND 1999 AND source != 'valencia_boceto'
             AND NOT (source = 'bayarri' AND (commission IS NULL OR commission = '') AND (artist IS NULL OR artist = '')) THEN 2
           WHEN year IS NOT NULL AND year < 1920 AND source != 'valencia_boceto' THEN 3
           WHEN source IN ('josesoriano', 'europeana', 'loratpenat') THEN 4
           ELSE 5
         END ASC,
         CASE WHEN source = 'bdfallas' THEN 0 WHEN source = 'josesoriano' THEN 1 WHEN source = 'cendra' THEN 2 WHEN source = 'wikimedia' THEN 3 ELSE 4 END ASC,
         COALESCE(year, 9999) ASC`
      : `CASE
           WHEN lower(COALESCE(commission, '') || ' ' || title) LIKE '%ayuntamiento%'
             OR lower(COALESCE(commission, '') || ' ' || title) LIKE '%ajuntament%'
             OR lower(COALESCE(commission, '') || ' ' || title) LIKE '%municipal%' THEN 1
           WHEN year IS NOT NULL AND year < 2000 AND source != 'valencia_boceto'
             AND NOT (source = 'bayarri' AND (commission IS NULL OR commission = '') AND (artist IS NULL OR artist = '')) THEN 2
           WHEN lower(COALESCE(section, '') || ' ' || title) LIKE '%especial%'
             OR source = 'fallasdeespecial' THEN 3
           WHEN lower(COALESCE(section, '')) LIKE '1%'
             OR lower(title) LIKE '%ninot indultat%' THEN 4
           WHEN source != 'valencia_boceto' AND year >= 2020 AND artist IS NOT NULL THEN 5
           WHEN source != 'valencia_boceto' AND year >= 2000 AND commission IS NOT NULL THEN 6
           WHEN source != 'valencia_boceto' THEN 7
           ELSE 8
         END ASC,
         CASE WHEN source = 'bdfallas' THEN 0 WHEN source = 'josesoriano' THEN 1 WHEN source = 'wikimedia' THEN 2 WHEN source = 'cendra' THEN 3 ELSE 4 END ASC,
         COALESCE(year, 0) DESC`;

  const rows = db
    .prepare(
      `SELECT id, source, title, year, commission, artist, motto, category, section, page_url, thumb_url
       FROM reference_images
       WHERE thumb_url IS NOT NULL AND thumb_url != ''
       ORDER BY ${orderSql}`
    )
    .all() as unknown as CandidateRow[];

  // Deduplicate so we cover MANY distinct monuments first:
  // Default 1 clean photo per distinct monument in the primary pass (covers 2-3x more unique
  // fallas on free-tier daily quota!); extra angles are configurable via VECTOR_ANGLES_PER_FALLA
  // / VECTOR_ICONIC_ANGLES and fill in via secondaryPass once unique monuments are covered.
  const defaultMaxAngles = Math.max(1, Math.min(4, Number(process.env.VECTOR_ANGLES_PER_FALLA) || 1));
  const iconicMaxAngles = Math.max(defaultMaxAngles, Math.min(4, Number(process.env.VECTOR_ICONIC_ANGLES) || defaultMaxAngles));
  const historicalReservePct = Math.max(0, Math.min(40, Number(process.env.VECTOR_HISTORICAL_RESERVE_PCT) || 15));
  const historicalQuota = Math.round((limit * historicalReservePct) / 100);

  const toRecord = (r: CandidateRow): TursoVectorRecord => ({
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
  });

  const perFallaCount = buildExistingAngleCounts(existingEntries ?? []);
  const pickedIds = new Set<string>();
  const historicalPass: TursoVectorRecord[] = [];
  const primaryPass: TursoVectorRecord[] = [];
  const secondaryPass: TursoVectorRecord[] = [];

  // Pass 0: Reserved quota for real historical photos (year < 1995, pre-1980 prioritized first)
  if (historicalQuota > 0) {
    const historicalRows = rows
      .filter(
        (r) =>
          !existingIds.has(r.id) &&
          r.source !== 'valencia_boceto' &&
          r.year !== null &&
          r.year >= 1900 &&
          r.year < 1995
      )
      .sort((a, b) => {
        const aPre80 = (a.year ?? 9999) < 1980 ? 0 : 1;
        const bPre80 = (b.year ?? 9999) < 1980 ? 0 : 1;
        if (aPre80 !== bPre80) return aPre80 - bPre80;
        return (a.year ?? 9999) - (b.year ?? 9999);
      });

    for (const r of historicalRows) {
      if (historicalPass.length >= historicalQuota) break;
      const key = buildFallaAngleKey(r);
      const seen = perFallaCount.get(key) ?? 0;
      if (seen < defaultMaxAngles) {
        perFallaCount.set(key, seen + 1);
        pickedIds.add(r.id);
        historicalPass.push(toRecord(r));
      }
    }
  }

  for (const r of rows) {
    if (existingIds.has(r.id) || pickedIds.has(r.id)) continue;
    const rec = toRecord(r);

    const metaText = `${r.commission ?? ''} ${r.section ?? ''} ${r.title}`.toLowerCase();
    const isIconic =
      metaText.includes('ayuntamiento') ||
      metaText.includes('ajuntament') ||
      metaText.includes('municipal') ||
      metaText.includes('especial') ||
      r.source === 'fallasdeespecial';
    const maxAngles = isIconic ? iconicMaxAngles : defaultMaxAngles;

    const key = buildFallaAngleKey(r);
    const seen = perFallaCount.get(key) ?? 0;
    if (seen < maxAngles) {
      perFallaCount.set(key, seen + 1);
      primaryPass.push(rec);
    } else {
      secondaryPass.push(rec);
    }
    if (historicalPass.length + primaryPass.length >= limit) break;
  }

  return [...historicalPass, ...primaryPass, ...secondaryPass].slice(0, limit);
}

async function run(): Promise<void> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error('[vectorize] Missing GEMINI_API_KEY');
    process.exit(1);
  }
  if (!isTursoConfigured()) {
    console.error('[vectorize] Missing TURSO_DATABASE_URL / TURSO_AUTH_TOKEN');
    process.exit(1);
  }

  const limit = Math.max(1, Number(process.env.VECTOR_LIMIT) || 500);
  const concurrency = Math.max(1, Math.min(6, Number(process.env.VECTOR_CONCURRENCY) || 4));
  const delayMs = Math.max(0, Number(process.env.VECTOR_DELAY_MS) || 120);

  await loadSeedSnapshotIfEmptyAsync();

  const schemaOk = await ensureTursoVectorSchema();
  if (!schemaOk) {
    console.error('[vectorize] Failed to ensure Turso vector schema / idx_ref_vec');
    process.exit(1);
  }

  const existingEntries: TursoVectorEntry[] = await getExistingTursoVectorEntries();
  const existingIds = new Set(existingEntries.map((e) => e.id));
  const candidates = selectPriorityCandidates(existingIds, limit, existingEntries);
  console.log(
    `[vectorize] Turso already has ${existingIds.size} vectors (${buildExistingAngleCounts(existingEntries).size} distinct monument keys). Selected ${candidates.length} new priority monuments (concurrency=${concurrency}).`
  );

  if (candidates.length === 0) {
    console.log('[vectorize] Nothing left to vectorize!');
    return;
  }

  let processed = 0;
  let embedded = 0;
  let uploaded = 0;
  let skippedDownload = 0;
  let failedEmbed = 0;
  let consecutiveEmbedFails = 0;
  let stoppedEarly = false;

  const pendingBatch: Array<{ rec: TursoVectorRecord; embedding: number[] }> = [];

  const flushBatch = async () => {
    if (pendingBatch.length === 0) return;
    const chunk = pendingBatch.splice(0, pendingBatch.length);
    const ok = await upsertTursoReferenceVectorsBatch(chunk);
    uploaded += ok;
  };

  let cursor = 0;
  const worker = async () => {
    while (cursor < candidates.length && !stoppedEarly) {
      const idx = cursor++;
      const rec = candidates[idx];
      processed++;

      const b64 = await fetchReferenceImageAsBase64(rec.thumbUrl, 384);
      if (!b64) {
        skippedDownload++;
        continue;
      }

      const vec = await embedImageWithGemini(b64, 'image/jpeg', apiKey);
      if (!vec) {
        failedEmbed++;
        consecutiveEmbedFails++;
        if (consecutiveEmbedFails >= 12) {
          console.warn(
            `[vectorize] Stopping gracefully after ${consecutiveEmbedFails} consecutive embedding failures (likely free-tier RPM/RPD quota).`
          );
          stoppedEarly = true;
          break;
        }
        // Smart cooldown on RPM bursts before trying again
        const waitMs = consecutiveEmbedFails >= 3 ? 15000 : 2000;
        if (consecutiveEmbedFails === 3) {
          console.warn(`[vectorize] Hit ${consecutiveEmbedFails} consecutive errors — cooling down ${waitMs / 1000}s...`);
        }
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }

      consecutiveEmbedFails = 0;
      embedded++;
      pendingBatch.push({ rec, embedding: vec });

      if (pendingBatch.length >= 15) {
        await flushBatch();
      }

      if (embedded % 50 === 0) {
        console.log(
          `[vectorize] Progress: processed=${processed}/${candidates.length}, embedded=${embedded}, uploaded=${uploaded}, skippedImg=${skippedDownload}, failedEmbed=${failedEmbed}`
        );
      }

      if (delayMs > 0) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  await flushBatch();

  const totalNow = await getTursoVectorCount(true);
  console.log(
    `[vectorize] Done! processed=${processed}, embedded=${embedded}, uploaded=${uploaded}, skippedImg=${skippedDownload}, failedEmbed=${failedEmbed}, totalInTurso=${totalNow}`
  );
}

const isDirectRun =
  typeof process.argv[1] === 'string' &&
  /vectorize-catalog\.(?:ts|js)$/.test(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun) {
  void run();
}
