import { exportSeedSnapshot, getDatabaseStats, loadSeedSnapshotIfEmpty } from './db.js';
import { indexFlickrFallas, indexWikimediaCommonsFallas } from './catalog-indexer.js';

async function main() {
  loadSeedSnapshotIfEmpty();
  console.log('Initial stats:', getDatabaseStats());

  console.log('Indexing Wikimedia Commons (up to +1400 new photos)...');
  const wm = await indexWikimediaCommonsFallas(1400);
  console.log(`Wikimedia done: +${wm.added} added (${wm.processed} processed)`);

  console.log('Indexing Flickr public feeds (up to +350 new photos)...');
  const fl = await indexFlickrFallas(350);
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
