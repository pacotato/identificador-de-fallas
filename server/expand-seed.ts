import { exportSeedSnapshot, getDatabaseStats, loadSeedSnapshotIfEmpty } from './db.js';
import {
  indexFlickrFallas,
  indexWikimediaCommonsFallas,
  syncWikipediaHistoricalCatalog,
} from './catalog-indexer.js';

async function main() {
  loadSeedSnapshotIfEmpty();
  console.log('Initial stats:', getDatabaseStats());

  console.log('Syncing expanded Wikipedia historical catalog (ES + CA Enginy i Gràcia)...');
  const hist = await syncWikipediaHistoricalCatalog();
  console.log(`Historical synced: ${hist.imported} records`);

  console.log('Indexing Wikimedia Commons (up to +1000 more photos with polite pacing)...');
  const wm = await indexWikimediaCommonsFallas(1000);
  console.log(`Wikimedia done: +${wm.added} added (${wm.processed} processed)`);

  console.log('Indexing Flickr public feeds (up to +200 more photos)...');
  const fl = await indexFlickrFallas(200);
  console.log(`Flickr done: +${fl.added} added (${fl.processed} processed)`);

  const exp = exportSeedSnapshot();
  console.log(
    `Exported ${exp.path} (${(exp.bytes / 1024).toFixed(1)} KB) — ` +
      `${exp.referenceTotal} images, ${exp.officialCount} Open Data, ${exp.historicalCount} historical.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
