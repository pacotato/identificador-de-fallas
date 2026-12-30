import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { getDb, loadSeedSnapshotIfEmptyAsync, upsertReferenceMultiHashesBatch } from './db.js';
import { fetchReferenceImageAsBase64 } from './lens.js';
import { computeMultiVisualSignaturesFromBuffer } from './visual.js';

const SKIP_FILE = path.resolve(process.cwd(), 'data', 'multihash-skip.txt');

function loadSkippedIds(): Set<string> {
  try {
    if (!fs.existsSync(SKIP_FILE)) return new Set();
    const text = fs.readFileSync(SKIP_FILE, 'utf8');
    return new Set(text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
  } catch {
    return new Set();
  }
}

function appendSkippedIds(ids: string[]): void {
  if (ids.length === 0) return;
  try {
    fs.mkdirSync(path.dirname(SKIP_FILE), { recursive: true });
    fs.appendFileSync(SKIP_FILE, ids.join('\n') + '\n', 'utf8');
  } catch {
    // Non-fatal: worst case a dead URL is retried on next run.
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Resumable, 0-token local CPU backfill for vertical `v_dhash` and top-60% remate `top_dhash`.
 * - Incremental batch: `MULTIHASH_LIMIT=5000 npm.cmd run backfill:hashes`
 * - Full automatic run until complete: `MULTIHASH_LIMIT=0 npm.cmd run backfill:hashes`
 */
async function run(): Promise<void> {
  await loadSeedSnapshotIfEmptyAsync();
  const db = getDb();

  const rawLimit = (process.env.MULTIHASH_LIMIT ?? '').trim().toLowerCase();
  const runAll = rawLimit === '0' || rawLimit === 'all';
  const limit = runAll ? 0 : Math.max(10, Number(rawLimit) || 3000);
  const concurrency = Math.max(1, Math.min(12, Number(process.env.MULTIHASH_CONCURRENCY) || 6));
  const delayMs = Math.max(0, Math.min(2000, Number(process.env.MULTIHASH_DELAY_MS) || 0));

  const skippedPreviously = loadSkippedIds();
  const allPending = db
    .prepare(
      `SELECT id, thumb_url
       FROM reference_images
       WHERE (v_dhash IS NULL OR top_dhash IS NULL)
         AND thumb_url IS NOT NULL AND thumb_url != ''
       ORDER BY
         CASE WHEN year IS NOT NULL AND year < 2000 THEN 0
              WHEN lower(COALESCE(section, '')) LIKE '%especial%' THEN 1
              WHEN lower(COALESCE(commission, '')) LIKE '%ayuntamiento%' THEN 1
              ELSE 2 END ASC,
         COALESCE(year, 0) DESC`
    )
    .all() as Array<{ id: string; thumb_url: string }>;

  const actionable = allPending.filter((r) => !skippedPreviously.has(r.id));
  const pending = runAll ? actionable : actionable.slice(0, limit);

  console.log(
    `[multihash] Backfilling ${pending.length} images (actionable: ${actionable.length}, dbNull: ${allPending.length}, prevSkipped: ${skippedPreviously.size}, mode=${runAll ? 'ALL' : `LIMIT=${limit}`}, concurrency=${concurrency}, delayMs=${delayMs}, 0 AI tokens)...`
  );
  if (pending.length === 0) {
    console.log('[multihash] Nothing left to backfill.');
    return;
  }

  let cursor = 0;
  let processed = 0;
  let updated = 0;
  let skipped = 0;
  const startedAt = Date.now();
  const batch: Array<{ id: string; vHash: string; topHash: string }> = [];
  const skipBuffer: string[] = [];

  const flush = () => {
    if (batch.length > 0) {
      updated += upsertReferenceMultiHashesBatch(batch.splice(0, batch.length));
    }
    if (skipBuffer.length > 0) {
      appendSkippedIds(skipBuffer.splice(0, skipBuffer.length));
    }
  };

  const worker = async () => {
    while (cursor < pending.length) {
      const idx = cursor++;
      const row = pending[idx];
      processed++;
      try {
        const b64 = await fetchReferenceImageAsBase64(row.thumb_url, 256);
        if (!b64) {
          skipped++;
          skipBuffer.push(row.id);
        } else {
          const multi = await computeMultiVisualSignaturesFromBuffer(Buffer.from(b64, 'base64'));
          batch.push({ id: row.id, vHash: multi.vHash, topHash: multi.topHash });
        }
      } catch {
        skipped++;
        skipBuffer.push(row.id);
      }
      if (batch.length >= 100 || skipBuffer.length >= 50) {
        flush();
      }
      if (processed % 500 === 0 || processed === pending.length) {
        const elapsedMin = Math.max(0.01, (Date.now() - startedAt) / 60000);
        const ratePerMin = Math.round(processed / elapsedMin);
        const etaMin = ratePerMin > 0 ? Math.round((pending.length - processed) / ratePerMin) : 0;
        console.log(
          `[multihash] Progress: ${processed}/${pending.length} (updated=${updated}, skipped=${skipped}, ~${ratePerMin}/min, ETA ~${etaMin} min)`
        );
      }
      if (delayMs > 0) await sleep(delayMs);
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  flush();

  const remainingAfter = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM reference_images
         WHERE (v_dhash IS NULL OR top_dhash IS NULL)
           AND thumb_url IS NOT NULL AND thumb_url != ''`
      )
      .get() as { c: number }
  ).c;
  const elapsedMin = ((Date.now() - startedAt) / 60000).toFixed(1);
  console.log(
    `[multihash] Done in ${elapsedMin} min! processed=${processed}, updated=${updated}, skipped=${skipped}, dbRemainingNull=${remainingAfter}`
  );
}

void run();
