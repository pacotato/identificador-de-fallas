import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {
  findReferenceImageMatches,
  getDatabaseStats,
  isMonochromeOrSepiaColorVec,
  loadSeedSnapshotIfEmptyAsync,
  parseUserHintFilters,
  searchCatalogByFilters,
} from './db.js';
import { searchFallasWebWithSerpApi, searchWithSerpApiLens } from './lens.js';
import { isTursoConfigured, searchTursoSemanticVectors } from './cloud-store.js';
import { embedImageWithGemini, identifyWithGemini } from './providers.js';
import { computeVisualSignatureFromBuffer } from './visual.js';
import type { ReferenceImageRecord } from './types.js';

interface EvalCase {
  path: string;
  label?: string;
  expectedYear?: number;
  expectedCommission?: string;
  expectedArtist?: string;
  userHint?: string;
}

const args = process.argv.slice(2);
const withLens = args.includes('--with-lens');
const withGemini = args.includes('--with-gemini');
const targetArg = args.find((a) => !a.startsWith('--'));

function matchesExpected(
  rec: { year: number | null; commission?: string | null; title?: string | null; artist?: string | null },
  c: EvalCase
): boolean {
  let ok = false;
  if (c.expectedYear && rec.year === c.expectedYear) ok = true;
  if (c.expectedCommission) {
    const needle = c.expectedCommission.toLowerCase();
    const hay = `${rec.commission ?? ''} ${rec.title ?? ''}`.toLowerCase();
    if (hay.includes(needle)) ok = true;
  }
  if (c.expectedArtist && rec.artist) {
    if (rec.artist.toLowerCase().includes(c.expectedArtist.toLowerCase())) ok = true;
  }
  return ok;
}

function loadCases(target?: string): EvalCase[] {
  if (!target) {
    console.error(
      'Uso: npm.cmd run eval -- <carpeta_de_fotos | manifest.json> [--with-lens] [--with-gemini]\n' +
        'Ejemplo manifest.json: [{"path":"foto1.jpg","expectedYear":1960,"expectedCommission":"Pilar","userHint":"años 60"}]'
    );
    process.exit(1);
  }
  const abs = path.resolve(target);
  const stat = fs.statSync(abs);
  if (stat.isDirectory()) {
    const files = fs
      .readdirSync(abs)
      .filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
      .sort();
    return files.map((f) => ({ path: path.join(abs, f), label: f }));
  }
  if (/\.(jpe?g|png|webp)$/i.test(abs)) {
    return [{ path: abs, label: path.basename(abs) }];
  }
  const raw = JSON.parse(fs.readFileSync(abs, 'utf8')) as EvalCase[];
  const baseDir = path.dirname(abs);
  return raw.map((c) => ({
    ...c,
    label: c.label ?? path.basename(c.path),
    path: path.isAbsolute(c.path) ? c.path : path.join(baseDir, c.path),
  }));
}

async function run(): Promise<void> {
  const cases = loadCases(targetArg);
  await loadSeedSnapshotIfEmptyAsync();
  const stats = getDatabaseStats();
  console.log(
    `[eval] Catálogo cargado: ${stats.referenceTotal} imágenes, ${stats.historicalCount} históricas, ` +
      `Turso=${isTursoConfigured() ? 'ON' : 'OFF'}, Lens=${withLens ? 'ON' : 'OFF'}, Gemini=${withGemini ? 'ON' : 'OFF'}`
  );
  console.log(`[eval] Evaluando ${cases.length} caso(s)...\n`);

  const serpKey = process.env.SERPAPI_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';

  let localHits = 0;
  let multiCropHits = 0;
  let semanticHits = 0;
  let lensSpecialistHits = 0;
  let geminiConfirmed = 0;

  for (const c of cases) {
    if (!fs.existsSync(c.path)) {
      console.log(`- ${c.label}: SKIP (archivo no encontrado: ${c.path})`);
      continue;
    }
    const buf = fs.readFileSync(c.path);
    const jpegBuf = await sharp(buf).rotate().resize(1024, 1024, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
    const b64 = jpegBuf.toString('base64');

    const sig = await computeVisualSignatureFromBuffer(jpegBuf);
    const isVintage = isMonochromeOrSepiaColorVec(sig.colorVec);
    const hintFilters = parseUserHintFilters(c.userHint);

    // Stage 1: Full-frame local dHash
    const localMatches = findReferenceImageMatches(sig, 86, 4);
    if (localMatches.length > 0) localHits++;

    // Stage 2: Zero-cost center 80% crop + horizontal flip
    let altMatches: ReferenceImageRecord[] = [];
    if (localMatches.length === 0) {
      const meta = await sharp(jpegBuf).metadata();
      const w = meta.width ?? 0;
      const h = meta.height ?? 0;
      const flipSig = await computeVisualSignatureFromBuffer(await sharp(jpegBuf).flop().toBuffer());
      altMatches.push(...findReferenceImageMatches(flipSig, 86, 3));
      if (w >= 160 && h >= 160) {
        const cw = Math.floor(w * 0.8);
        const ch = Math.floor(h * 0.8);
        const cropSig = await computeVisualSignatureFromBuffer(
          await sharp(jpegBuf).extract({ left: Math.floor((w - cw) / 2), top: Math.floor((h - ch) / 2), width: cw, height: ch }).toBuffer()
        );
        altMatches.push(...findReferenceImageMatches(cropSig, 86, 3));
      }
      if (altMatches.length > 0) multiCropHits++;
    }

    // Stage 3: Turso semantic vectors
    let semMatches: ReferenceImageRecord[] = [];
    if (geminiKey && isTursoConfigured()) {
      const vec = await embedImageWithGemini(b64, 'image/jpeg', geminiKey);
      if (vec) {
        semMatches = await searchTursoSemanticVectors(vec, {
          limit: 5,
          yearMin: hintFilters.yearMin,
          yearMax: hintFilters.yearMax,
          category: hintFilters.category,
          minSimilarity: 60,
        });
        if (semMatches.length > 0) semanticHits++;
      }
    }

    // Stage 4: Optional Google Lens
    let lensRes: Awaited<ReturnType<typeof searchWithSerpApiLens>> | null = null;
    if (withLens && serpKey) {
      lensRes = await searchWithSerpApiLens({ apiKey: serpKey, imageBase64: b64, mimeType: 'image/jpeg' });
      if (lensRes.specialistCount > 0 || lensRes.matches.some((m) => m.isExactMatch)) lensSpecialistHits++;
    }

    // Stage 5: Optional Gemini Pass 1 (+ archive web query hint report)
    let geminiSummary = '-';
    if (withGemini && geminiKey) {
      const res = await identifyWithGemini({
        apiKey: geminiKey,
        model,
        imageBase64: b64,
        mimeType: 'image/jpeg',
        language: 'es',
        useSearchGrounding: true,
        userHint: c.userHint,
        nearbyCommissions: [],
        lensMatches: lensRes?.matches ?? [],
        referenceMatches: [...localMatches, ...altMatches].slice(0, 4),
        semanticMatches: semMatches,
        partialArchiveMatches: [],
        rejectedCandidates: [],
        diagnosticsBase: {
          lensStatus: lensRes?.status ?? 'skipped',
          lensMatchesCount: lensRes?.rawCount ?? 0,
          lensSpecialistCount: lensRes?.specialistCount ?? 0,
          lensEnrichedPages: lensRes?.enrichedPages ?? 0,
          localImagesChecked: stats.referenceTotal,
          gpsNearbyCount: 0,
          historicalChecked: stats.historicalCount > 0,
        },
      });
      if (res.confidence === 'alta' && res.commission) geminiConfirmed++;
      const expectedOk = c.expectedYear || c.expectedCommission || c.expectedArtist
        ? matchesExpected(res, c) ? 'MATCH' : 'MISS'
        : 'N/A';
      geminiSummary = `${res.confidence} (${res.confidenceScore}) ${res.year ?? '?'} | ${res.commission ?? '?'} | ${res.artist ?? '?'} [${expectedOk}] OCR=${JSON.stringify(res.detectedTexts ?? [])}`;

      if (withLens && serpKey && (res.searchKeywords?.length ?? 0) > 0 && res.confidence !== 'alta') {
        const archiveHits = await searchFallasWebWithSerpApi({
          apiKey: serpKey,
          keywords: [...(res.detectedTexts ?? []), ...(res.searchKeywords ?? [])],
          yearHint: hintFilters.exactYear ?? res.year,
          isHistoricalOrArchive: isVintage || (res.year !== null && res.year < 1995),
        });
        const catHits = searchCatalogByFilters({
          keywords: [...(res.detectedTexts ?? []), ...hintFilters.cleanTokens, ...(res.searchKeywords ?? [])],
          yearMin: hintFilters.yearMin,
          yearMax: hintFilters.yearMax,
          category: hintFilters.category,
          limit: 3,
        });
        geminiSummary += ` | pass2Web=${archiveHits.length} catHits=${catHits.length}`;
      }
    }

    console.log(`=== ${c.label} ${isVintage ? '[B&W/SEPIA]' : '[COLOR]'} ===`);
    console.log(`  Local dHash:    ${localMatches.length > 0 ? localMatches.map((m) => `${m.similarity}% ${m.year ?? '?'} ${m.commission ?? m.title}`).join(' ; ') : 'none'}`);
    console.log(`  Alt crop/flip:  ${altMatches.length > 0 ? altMatches.map((m) => `${m.similarity}% ${m.year ?? '?'} ${m.commission ?? m.title}`).join(' ; ') : 'none'}`);
    console.log(`  Turso semantic: ${semMatches.length > 0 ? semMatches.map((m) => `${m.similarity}% ${m.year ?? '?'} ${m.commission ?? m.title}`).join(' ; ') : 'none'}`);
    if (lensRes) {
      console.log(`  Google Lens:    status=${lensRes.status} raw=${lensRes.rawCount} spec=${lensRes.specialistCount} enriched=${lensRes.enrichedPages}`);
    }
    if (withGemini) {
      console.log(`  Gemini:         ${geminiSummary}`);
    }
  }

  console.log('\n=== RESUMEN ===');
  console.log({ total: cases.length, localHits, multiCropHits, semanticHits, lensSpecialistHits, geminiConfirmed });
}

void run();
