import { exportSeedSnapshot } from './db.js';

const result = exportSeedSnapshot();
console.log(
  `[FallaID Seed] Exportado ${result.path} (${(result.bytes / 1024).toFixed(1)} KB) — ` +
    `${result.referenceTotal} imágenes, ${result.officialCount} Open Data, ${result.historicalCount} históricas.`
);
