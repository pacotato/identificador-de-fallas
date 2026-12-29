import 'dotenv/config';
import { exportSeedSnapshot, getDatabaseStats, loadSeedSnapshotIfEmpty } from './db.js';
import {
  indexFlickrFallas,
  indexFlickrWithApiKey,
  indexWikimediaCommonsFallas,
  syncWikipediaHistoricalCatalog,
} from './catalog-indexer.js';

async function main() {
  loadSeedSnapshotIfEmpty();
  console.log('Initial stats:', getDatabaseStats());

  console.log('Syncing expanded Wikipedia historical catalog (ES + CA Enginy i Gràcia)...');
  try {
    const hist = await syncWikipediaHistoricalCatalog();
    console.log(`Historical synced: ${hist.imported} records`);
  } catch (err) {
    console.warn('Historical sync skipped:', err instanceof Error ? err.message : String(err));
  }

  const wmLimit = Number(process.env.WM_LIMIT) || 1200;
  console.log(`Indexing Wikimedia Commons (up to +${wmLimit} more photos)...`);
  const wm = await indexWikimediaCommonsFallas(wmLimit);
  console.log(`Wikimedia done: +${wm.added} added (${wm.processed} processed)`);

  const flickrKey = process.env.FLICKR_API_KEY?.trim();
  if (flickrKey) {
    const flLimit = Number(process.env.FLICKR_LIMIT) || 2500;
    console.log(`Indexing Flickr via official API key (up to +${flLimit} geo-tagged photos)...`);
    const fl = await indexFlickrWithApiKey(flickrKey, flLimit);
    console.log(`Flickr API done: +${fl.added} added (${fl.processed} processed)`);
  } else {
    console.log('Indexing Flickr public feeds...');
    const fl = await indexFlickrFallas(200);
    console.log(`Flickr public done: +${fl.added} added (${fl.processed} processed)`);
  }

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
