import 'dotenv/config';
import { exportSeedSnapshot, getDatabaseStats, loadSeedSnapshotIfEmpty } from './db.js';
import {
  indexBDFallas,
  indexBDFallasHistoricalGalleries,
  indexBDFallasIconicMultiAngle,
  indexCendraDigitalByYears,
  indexCendraDigitalFallas,
  indexDistritoFallas,
  indexDonFalleret,
  indexEuropeanaHistoricalFallas,
  indexFallaLoRatPenat,
  indexFallasComJcf,
  indexFallasDeEspecialAndGremio,
  indexFallasVlc,
  indexFallersEs,
  indexFlickrFallas,
  indexFlickrWithApiKey,
  indexFotosFallas,
  indexFotosFallasHistorical,
  indexHablemosDeFallas,
  indexJoseSorianoIzquierdo,
  indexOpenverseFlickrFallas,
  indexTotFalles,
  indexViveLasFallas,
  indexWikimediaCommonsDeepSearch,
  indexWikimediaCommonsFallas,
  repairExistingBDFallasMetadata,
  syncWikipediaHistoricalCatalog,
} from './catalog-indexer.js';

async function main() {
  loadSeedSnapshotIfEmpty();
  console.log('Initial stats:', getDatabaseStats());

  if (process.env.SKIP_HIST !== '1') {
    console.log('Syncing expanded historical catalog (Wikipedia + Open Data 2017–2025)...');
    try {
      const hist = await syncWikipediaHistoricalCatalog();
      console.log(`Historical synced: ${hist.imported} records`);
    } catch (err) {
      console.warn('Historical sync skipped:', err instanceof Error ? err.message : String(err));
    }
  }

  const wmLimit = Number(process.env.WM_LIMIT ?? 0);
  if (wmLimit > 0) {
    console.log(`Indexing Wikimedia Commons categories (up to +${wmLimit})...`);
    const wm = await indexWikimediaCommonsFallas(wmLimit);
    console.log(`Wikimedia categories done: +${wm.added} added (${wm.processed} processed)`);
  }

  const wmDeepLimit = Number(process.env.WM_DEEP_LIMIT ?? 0);
  if (wmDeepLimit > 0) {
    console.log(`Indexing Wikimedia Commons deep file search (up to +${wmDeepLimit})...`);
    const wmDeep = await indexWikimediaCommonsDeepSearch(wmDeepLimit);
    console.log(`Wikimedia deep done: +${wmDeep.added} added (${wmDeep.processed} processed)`);
  }

  const ovLimit = Number(process.env.OV_LIMIT ?? 0);
  if (ovLimit > 0) {
    console.log(`Indexing Openverse CC Flickr archive (up to +${ovLimit})...`);
    const ov = await indexOpenverseFlickrFallas(ovLimit);
    console.log(`Openverse Flickr done: +${ov.added} added (${ov.processed} processed)`);
  }

  const cendraLimit = Number(process.env.CENDRA_LIMIT ?? 1500);
  if (cendraLimit > 0) {
    console.log(`Indexing Cendra Digital photos & bocetos (up to +${cendraLimit})...`);
    const cd = await indexCendraDigitalFallas(cendraLimit);
    console.log(`Cendra Digital done: +${cd.added} added (${cd.processed} processed)`);
  }

  const dfLimit = Number(process.env.DF_LIMIT ?? 800);
  if (dfLimit > 0) {
    console.log(`Indexing Distrito Fallas monument archive (up to +${dfLimit})...`);
    const df = await indexDistritoFallas(dfLimit);
    console.log(`Distrito Fallas done: +${df.added} added (${df.processed} processed)`);
  }

  if (process.env.FIX_BDF_META === '1') {
    console.log('Repairing existing BDFallas grande/infantil & section metadata...');
    const rep = await repairExistingBDFallasMetadata();
    console.log(
      `BDFallas metadata repaired: ${rep.updated}/${rep.checked} updated (${rep.infantilesFixed} newly tagged as infantil)`
    );
  }

  const bdfLimit = Number(process.env.BDF_LIMIT ?? 2000);
  if (bdfLimit > 0) {
    console.log(`Indexing BDFallas structured monuments & photos (up to +${bdfLimit})...`);
    const bdf = await indexBDFallas(bdfLimit);
    console.log(`BDFallas done: +${bdf.added} added (${bdf.processed} processed)`);
  }

  const jcfLimit = Number(process.env.JCF_LIMIT ?? 0);
  if (jcfLimit > 0) {
    console.log(`Indexing Junta Central Fallera fallas.com (up to +${jcfLimit})...`);
    const jcf = await indexFallasComJcf(jcfLimit);
    console.log(`JCF fallas.com done: +${jcf.added} added (${jcf.processed} processed)`);
  }

  const hdfLimit = Number(process.env.HDF_LIMIT ?? 0);
  if (hdfLimit > 0) {
    console.log(`Indexing Hablemos de Fallas (up to +${hdfLimit})...`);
    const hdf = await indexHablemosDeFallas(hdfLimit);
    console.log(`Hablemos de Fallas done: +${hdf.added} added (${hdf.processed} processed)`);
  }

  const cendraYrLimit = Number(process.env.CENDRA_YR_LIMIT ?? 0);
  if (cendraYrLimit > 0) {
    console.log(`Indexing Cendra Digital 2019–2026 archives (up to +${cendraYrLimit})...`);
    const cy = await indexCendraDigitalByYears(cendraYrLimit);
    console.log(`Cendra 2019–2026 done: +${cy.added} added (${cy.processed} processed)`);
  }

  const tfLimit = Number(process.env.TOTFALLES_LIMIT ?? 0);
  if (tfLimit > 0) {
    console.log(`Indexing TotFalles 2007–2017 Grandes & Infantiles (up to +${tfLimit})...`);
    const tf = await indexTotFalles(tfLimit);
    console.log(`TotFalles done: +${tf.added} added (${tf.processed} processed)`);
  }

  const fvlcLimit = Number(process.env.FALLASVLC_LIMIT ?? 0);
  if (fvlcLimit > 0) {
    console.log(`Indexing Fallas VLC 2013–2025 (up to +${fvlcLimit})...`);
    const fv = await indexFallasVlc(fvlcLimit);
    console.log(`Fallas VLC done: +${fv.added} added (${fv.processed} processed)`);
  }

  const fallersLimit = Number(process.env.FALLERS_LIMIT ?? 0);
  if (fallersLimit > 0) {
    console.log(`Indexing Fallers.es (up to +${fallersLimit})...`);
    const fa = await indexFallersEs(fallersLimit);
    console.log(`Fallers.es done: +${fa.added} added (${fa.processed} processed)`);
  }

  const ffLimit = Number(process.env.FOTOSFALLAS_LIMIT ?? 0);
  if (ffLimit > 0) {
    console.log(`Indexing FotosFallas.com galleries (up to +${ffLimit})...`);
    const ff = await indexFotosFallas(ffLimit);
    console.log(`FotosFallas.com done: +${ff.added} added (${ff.processed} processed)`);
  }

  const dfalLimit = Number(process.env.DONFALLERET_LIMIT ?? 0);
  if (dfalLimit > 0) {
    console.log(`Indexing Don Falleret image sitemaps (up to +${dfalLimit})...`);
    const dfal = await indexDonFalleret(dfalLimit);
    console.log(`Don Falleret done: +${dfal.added} added (${dfal.processed} processed)`);
  }

  const vlfLimit = Number(process.env.VIVELASFALLAS_LIMIT ?? 0);
  if (vlfLimit > 0) {
    console.log(`Indexing Vive las Fallas (up to +${vlfLimit})...`);
    const vlf = await indexViveLasFallas(vlfLimit);
    console.log(`Vive las Fallas done: +${vlf.added} added (${vlf.processed} processed)`);
  }

  const espLimit = Number(process.env.ESPECIAL_GREMIO_LIMIT ?? 0);
  if (espLimit > 0) {
    console.log(`Indexing Federación Especial & Gremio Artistas (up to +${espLimit})...`);
    const esp = await indexFallasDeEspecialAndGremio(espLimit);
    console.log(`Federación Especial & Gremio done: +${esp.added} added (${esp.processed} processed)`);
  }

  if (process.env.BDF_HIST_GAL === '1') {
    const maxYr = Number(process.env.BDF_HIST_MAX_YEAR) || 1999;
    console.log(`Indexing BDFallas pre-${maxYr + 1} multi-angle galleries...`);
    const bg = await indexBDFallasHistoricalGalleries(maxYr);
    console.log(`BDFallas historical galleries done: +${bg.added} added (${bg.processed} pages scanned)`);
  }

  if (process.env.BDF_ICONIC_GAL === '1') {
    const maxExtra = Math.max(1, Math.min(8, Number(process.env.BDF_ICONIC_MAX_EXTRA) || 4));
    console.log(`Indexing BDFallas 2000–2027 Municipal + Especial + 1ªA multi-angle galleries (up to +${maxExtra}/page)...`);
    const bi = await indexBDFallasIconicMultiAngle(maxExtra);
    console.log(`BDFallas iconic galleries done: +${bi.added} added (${bi.processed} pages scanned)`);
  }

  const jsiLimit = Number(process.env.JOSE_SORIANO_LIMIT ?? 0);
  if (jsiLimit > 0) {
    console.log(`Indexing Archivo José Soriano Izquierdo 1923–1999 (up to +${jsiLimit})...`);
    const jsi = await indexJoseSorianoIzquierdo(jsiLimit);
    console.log(`José Soriano Izquierdo done: +${jsi.added} added (${jsi.processed} processed)`);
  }

  const ffHistLimit = Number(process.env.FF_HIST_LIMIT ?? 0);
  if (ffHistLimit > 0) {
    console.log(`Indexing FotosFallas Museo Fallero & 1999 (up to +${ffHistLimit})...`);
    const ffh = await indexFotosFallasHistorical(ffHistLimit);
    console.log(`FotosFallas historical done: +${ffh.added} added (${ffh.processed} processed)`);
  }

  const eurLimit = Number(process.env.EUROPEANA_LIMIT ?? 0);
  if (eurLimit > 0) {
    console.log(`Indexing Europeana historical Fallas (up to +${eurLimit})...`);
    const eur = await indexEuropeanaHistoricalFallas(eurLimit);
    console.log(`Europeana done: +${eur.added} added (${eur.processed} processed)`);
  }

  const lrpLimit = Number(process.env.LORATPENAT_LIMIT ?? 0);
  if (lrpLimit > 0) {
    console.log(`Indexing Falla Lo Rat Penat 1963–2027 (up to +${lrpLimit})...`);
    const lrp = await indexFallaLoRatPenat(lrpLimit);
    console.log(`Lo Rat Penat done: +${lrp.added} added (${lrp.processed} processed)`);
  }

  const flickrKey = process.env.FLICKR_API_KEY?.trim();
  if (flickrKey) {
    const flLimit = Number(process.env.FLICKR_LIMIT) || 2500;
    console.log(`Indexing Flickr via official API key (up to +${flLimit} geo-tagged photos)...`);
    const fl = await indexFlickrWithApiKey(flickrKey, flLimit);
    console.log(`Flickr API done: +${fl.added} added (${fl.processed} processed)`);
  } else if (process.env.SKIP_FLICKR_FEED !== '1') {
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
