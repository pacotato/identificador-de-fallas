import 'dotenv/config';
import { getDb, loadSeedSnapshotIfEmptyAsync, upsertReferenceMultiHashesBatch } from './db.js';
import { fetchReferenceImageAsBase64 } from './lens.js';
import { computeMultiVisualSignaturesFromBuffer } from './visual.js';

/**
 * Resumable, 0-token local CPU backfill for vertical `v_dhash` and top-60% remate `top_dhash`.
 * Run incrementally anytime: `MULTIHASH_LIMIT=5000 npm.cmd run backfill:hashes`
 */
async function run(): Promise<void> {
  await loadSeedSnapshotIfEmptyAsync();
  const db = getDb();

  const limit = Math.max(10, Number(process.env.MULTIHASH_LIMIT) || 3000);
  const concurrency = Math.max(1, Math.min(12, Number(process.env.MULTIHASH_CONCURRENCY) || 8));

  const pending = db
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
         COALESCE(year, 0) DESC
       LIMIT ?`
    )
    .all(limit) as Array<{ id: string; thumb_url: string }>;

  const remainingTotal = (
    db
      .prepare('SELECT COUNT(*) as c FROM reference_images WHERE v_dhash IS NULL OR top_dhash IS NULL')
      .get() as { c: number }
  ).c;

  console.log(
    `[multihash] Backfilling ${pending.length} images (total pending: ${remainingTotal}, concurrency=${concurrency}, 0 AI tokens)...`
  );
  if (pending.length === 0) return;

  let cursor = 0;
  let processed = 0;
  let updated = 0;
  let skipped = 0;
  const batch: Array<{ id: string; vHash: string; topHash: string }> = [];

  const flush = () => {
    if (batch.length === 0) return;
    updated += upsertReferenceMultiHashesBatch(batch.splice(0, batch.length));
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
          continue;
        }
        const multi = await computeMultiVisualSignaturesFromBuffer(Buffer.from(b64, 'base64'));
        batch.push({ id: row.id, vHash: multi.vHash, topHash: multi.topHash });
        if (batch.length >= 100) flush();
      } catch {
        skipped++;
      }
      if (processed % 250 === 0) {
        console.log(`[multihash] Progress: processed=${processed}/${pending.length}, updated=${updated}, skipped=${skipped}`);
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  flush();
  console.log(`[multihash] Done! processed=${processed}, updated=${updated}, skipped=${skipped}`);
}

void run();
