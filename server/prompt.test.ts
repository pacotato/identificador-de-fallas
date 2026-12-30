import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSystemPrompt,
  buildUserPrompt,
  filterLinksForIdentifiedFalla,
  parseIdentificationResponse,
} from './prompt.js';
import {
  computeVisualSimilarity,
  decodeHtmlEntitiesInReferenceImages,
  deduplicateReferenceImagesByThumbUrl,
  findCommunityRejectionsForPhoto,
  findReferenceImageByUrl,
  findReferencePhotoByMetadata,
  findRejectedGalleryUrlsForFalla,
  findVerifiedCommunityMatches,
  getDb,
  getMonthlyUsageCount,
  incrementMonthlyUsageCount,
  isMonochromeOrSepiaColorVec,
  listReferenceImages,
  loadSeedSnapshotIfEmpty,
  lookupOfficialCensoByCommission,
  parseUserHintFilters,
  recordCommunityConfirmation,
  recordCommunityRejection,
  recordGalleryPhotoRejection,
  removeGeologicalNoiseRows,
  searchCatalogByFilters,
  searchCatalogByKeywords,
} from './db.js';
import {
  localizeCommissionName,
  matchesBilingualQuery,
} from './valencia-names.js';
import {
  buildDetectiveWebQueries,
  extractFullArticleTextFromHtml,
  extractMatchesFromGoogleCloudVision,
  extractPhotosFromArticleHtml,
  extractReadableSnippet,
  extractVisionHintKeywords,
  isArchiveMediaUrl,
  isArchiveOrExactCandidate,
  isFallaRelevantMatch,
  isLikelySketchImage,
  isSafePublicImageUrl,
  isSpecialistFallaUrl,
  rankLensMatches,
} from './lens.js';
import {
  buildExistingAngleCounts,
  buildFallaAngleKey,
  selectPriorityCandidates,
} from './vectorize-catalog.js';
import { computeMultiVisualSignaturesFromBuffer } from './visual.js';
import {
  isCandidateRejected,
  lensMatchesPrimaryTopic,
  localizeProviderError,
  mergeVerifiedCandidateIntoResult,
  selectTursoFastPathCandidate,
} from './providers.js';

test('parseIdentificationResponse parses fenced JSON with grounding sources', () => {
  const raw = `Aquí tienes la ficha:
\`\`\`json
{
  "isFalla": true,
  "year": "2023",
  "artist": "David Sánchez Llongo",
  "commission": "Exposición - Micer Mascó",
  "motto": "Kromàtica",
  "category": "Falla Grande",
  "section": "Sección Especial",
  "award": "1º Premio",
  "confidence": "alta",
  "confidenceScore": 94.6,
  "fieldCertainty": {
    "year": "confirmado",
    "artist": "confirmado",
    "commission": "confirmado"
  },
  "visualClues": ["Cartel visible", "Estilo cromático"],
  "summary": "Falla ganadora de 2023.",
  "alternatives": []
}
\`\`\`
`;

  const result = parseIdentificationResponse({
    rawText: raw,
    providerUsed: 'gemini',
    modelUsed: 'gemini-2.5-flash',
    searchGrounded: true,
    matchSource: 'ai_with_lens',
    sources: [
      { title: 'Exposición - Micer Mascó 2023 · Kromàtica', url: 'https://www.fallas.com/exposicion-2023' },
      { title: 'Duplicate', url: 'https://www.fallas.com/exposicion-2023' },
    ],
  });

  assert.equal(result.isFalla, true);
  assert.equal(result.year, 2023);
  assert.equal(result.artist, 'David Sánchez Llongo');
  assert.equal(result.commission, 'Exposición - Micer Mascó');
  assert.equal(result.category, 'grande');
  assert.equal(result.confidence, 'alta');
  assert.equal(result.confidenceScore, 95);
  assert.equal(result.fieldCertainty.artist, 'confirmado');
  assert.equal(result.sources.length, 1);
});

test('honesty guardrail prevents uncorroborated overconfidence', () => {
  const raw = JSON.stringify({
    isFalla: true,
    year: 2017,
    artist: 'Artista Adivinado',
    commission: 'Falla Inventada',
    category: 'grande',
    confidence: 'alta',
    confidenceScore: 95,
    fieldCertainty: {
      year: 'confirmado',
      artist: 'confirmado',
      commission: 'confirmado',
    },
    visualClues: ['Figuras coloridas en una calle de València'],
    summary: 'Parece una falla.',
    alternatives: [],
  });

  const result = parseIdentificationResponse({
    rawText: raw,
    providerUsed: 'gemini',
    modelUsed: 'gemini-3.5-flash-lite',
    searchGrounded: false,
    matchSource: 'ai_vision',
    sources: [],
  });

  // Without external corroboration or readable plaque, must downgrade to media & probable!
  assert.equal(result.confidence, 'media');
  assert.ok(result.confidenceScore <= 72);
  assert.equal(result.fieldCertainty.artist, 'probable');
  assert.ok(result.uncertainNotice && result.uncertainNotice.length > 10);
});

test('honesty guardrail clears unconfirmed guesses on low confidence and moves them to alternatives', () => {
  const raw = JSON.stringify({
    isFalla: true,
    year: 2012,
    artist: 'Posible Artista',
    commission: 'Posible Comisión',
    category: 'grande',
    confidence: 'baja',
    confidenceScore: 32,
    fieldCertainty: {
      year: 'probable',
      artist: 'probable',
      commission: 'probable',
    },
    visualClues: ['Foto borrosa sin carteles'],
    summary: 'No es seguro.',
    alternatives: [],
  });

  const result = parseIdentificationResponse({
    rawText: raw,
    providerUsed: 'gemini',
    modelUsed: 'gemini-3.5-flash-lite',
    searchGrounded: false,
    matchSource: 'ai_vision',
    sources: [],
  });

  assert.equal(result.confidence, 'baja');
  assert.equal(result.year, null);
  assert.equal(result.artist, null);
  assert.equal(result.commission, null);
  assert.equal(result.fieldCertainty.commission, 'desconocido');
  assert.equal(result.alternatives.length, 1);
  assert.equal(result.alternatives[0].commission, 'Posible Comisión');
  assert.ok(result.uncertainNotice);
});

test('lens specialist & relevance filter rejects non-Fallas Wikipedia articles like Concorde airplane', () => {
  assert.equal(isSpecialistFallaUrl('https://www.cendradigital.com/2023/falla'), true);
  assert.equal(isSpecialistFallaUrl('https://bdfallas.com/fallas/123'), true);
  assert.equal(isSpecialistFallaUrl('https://es.wikipedia.org/wiki/Concorde'), false);

  assert.equal(
    isFallaRelevantMatch({
      title: 'Concorde - Wikipedia, la enciclopedia libre',
      link: 'https://es.wikipedia.org/wiki/Concorde',
      isSpecialistSource: false,
    }),
    false
  );

  assert.equal(
    isFallaRelevantMatch({
      title: 'Falla Municipal 1981 Concorde - Distrito Fallas',
      link: 'https://www.distritofallas.com/falla-1981/',
      isSpecialistSource: true,
    }),
    true
  );

  const ranked = rankLensMatches([
    { title: 'Falla 2024', link: 'https://example.com/1', isSpecialistSource: false },
    { title: 'Falla Convento 2024', link: 'https://www.cendradigital.com/1', isSpecialistSource: true },
  ]);
  assert.equal(ranked[0].link, 'https://www.cendradigital.com/1');
});

test('searchCatalogByKeywords finds 1981 Concorde Falla in local SQLite historical DB', () => {
  loadSeedSnapshotIfEmpty();
  const hits = searchCatalogByKeywords(['Concorde', 'avión supersónico'], 5);
  assert.ok(hits.length >= 1, 'Expected at least 1 hit for Concorde');
  assert.equal(hits[0].year, 1981);
  assert.match(hits[0].artist ?? '', /Vicente Luna/i);
});

test('buildUserPrompt includes EXIF, Open Data commissions, Google Lens matches, and user hint', () => {
  const prompt = buildUserPrompt({
    language: 'va',
    userHint: 'Crec que és de Russafa',
    exifHints: {
      dateTaken: '2024-03-17',
      year: 2024,
      latitude: 39.4621,
      longitude: -0.3735,
    },
    nearbyCommissions: [
      {
        id: 'grande-1',
        censoId: 1,
        category: 'grande',
        year: 2026,
        commission: 'Plaça Mercat Central',
        artist: 'Palacio i Serra Artesans',
        motto: 'Indio-tades',
        section: '1A',
        foundingYear: 1797,
        bocetoUrl: null,
        lat: 39.4734,
        lng: -0.378,
        distanceMeters: 18,
      },
    ],
    lensMatches: [
      {
        title: 'Falla Mercat Central 2024 - Cendra Digital',
        link: 'https://www.cendradigital.com/ejemplo',
        source: 'Cendra Digital',
        isSpecialistSource: true,
      },
    ],
  });

  assert.match(prompt, /2024-03-17/);
  assert.match(prompt, /Plaça Mercat Central/);
  assert.match(prompt, /\[PORTAL FALLERO\]/);
  assert.match(prompt, /Russafa/);
});

test('filterLinksForIdentifiedFalla keeps only pages talking about the identified falla', () => {
  const filtered = filterLinksForIdentifiedFalla(
    [
      {
        title: 'Fallas 2026 en Valencia - Cendra Digital',
        link: 'https://www.cendradigital.com/',
        isSpecialistSource: true,
      },
      {
        title: 'Falla Convento Jerusalén 2024 - Cendra Digital',
        link: 'https://www.cendradigital.com/2024/convento',
        isSpecialistSource: true,
        pageSnippet: 'Falla plantada por David Sánchez Llongo en 2024.',
      },
      {
        title: 'La falla del Concorde de 1981 en el Ayuntamiento - Distrito Fallas',
        link: 'https://www.distritofallas.com/1981-concorde/',
        isSpecialistSource: true,
        pageSnippet: 'Obra de Vicente Luna Cerveró bajo el lema Concorde... Concordia.',
      },
      {
        title: 'El avión Concorde en la Plaza del Ayuntamiento (Fallas 1981)',
        link: 'https://www.lasprovincias.es/fallas/concorde-1981.html',
        isSpecialistSource: false,
      },
    ],
    {
      year: 1981,
      commission: 'Plaza del Ayuntamiento (Falla Municipal)',
      artist: 'Vicente Luna Cerveró',
      motto: 'Concorde... Concordia',
      searchKeywords: ['Concorde', 'avión'],
    }
  );

  assert.equal(filtered.length, 2);
  assert.ok(filtered.every((m) => m.link.includes('concorde')));
});

test('computeVisualSimilarity gives 100 for identical and low score (<45) for unrelated outdoor photos', () => {
  const vecA = Array.from({ length: 192 }, (_, i) => (i < 96 ? 0.85 : 0.45));
  // Unrelated daylight photo: similar overall brightness/sky-on-top, different dHash!
  const vecUnrelatedDaylight = Array.from({ length: 192 }, (_, i) => (i < 96 ? 0.82 : 0.48));

  const exact = computeVisualSimilarity(
    { dHash: 'abcdef0123456789', colorVec: vecA },
    { dHash: 'abcdef0123456789', colorVec: vecA }
  );
  const unrelated = computeVisualSimilarity(
    { dHash: 'abcdef0123456789', colorVec: vecA },
    { dHash: '1234567890fedcba', colorVec: vecUnrelatedDaylight }
  );

  assert.equal(exact, 100);
  assert.ok(unrelated <= 45, `Expected unrelated daylight photos <= 45, got ${unrelated}`);
});

test('applyHonestyGuardrails filters out unrelated 2026 sources from result.sources', () => {
  const raw = JSON.stringify({
    isFalla: true,
    year: 1981,
    artist: 'Vicente Luna Cerveró',
    commission: 'Plaza del Ayuntamiento (Falla Municipal)',
    motto: 'Concorde... Concordia',
    category: 'grande',
    confidence: 'alta',
    confidenceScore: 95,
    fieldCertainty: { year: 'confirmado', artist: 'confirmado', commission: 'confirmado' },
    visualClues: ['Avión Concorde en la Plaza del Ayuntamiento'],
    searchKeywords: ['Concorde'],
    summary: 'Falla municipal de 1981.',
    alternatives: [],
  });

  const res = parseIdentificationResponse({
    rawText: raw,
    providerUsed: 'gemini',
    modelUsed: 'gemini-3.5-flash-lite',
    searchGrounded: false,
    matchSource: 'ai_with_lens',
    sources: [
      {
        title: 'Open Data València · Falla Calle X (2026)',
        url: 'https://mapas.valencia.es/2026_123_bm.jpg',
      },
      {
        title: 'Anexo: Fallas municipales de Valencia 1981 Concorde',
        url: 'https://es.wikipedia.org/wiki/Anexo:Fallas_municipales_de_Valencia',
      },
    ],
  });

  assert.equal(res.sources.length, 1);
  assert.match(res.sources[0].title, /1981/);
});

test('multi-language prompts and honesty guardrails support EN, FR, DE, IT', () => {
  assert.match(buildSystemPrompt('en'), /ENGLISH/);
  assert.match(buildSystemPrompt('fr'), /FRANÇAIS/);
  assert.match(buildSystemPrompt('de'), /DEUTSCH/);
  assert.match(buildSystemPrompt('it'), /ITALIANO/);

  const rawLow = JSON.stringify({
    isFalla: true,
    year: 2019,
    artist: 'Unknown',
    commission: 'Unknown',
    category: 'grande',
    confidence: 'baja',
    confidenceScore: 30,
    fieldCertainty: { year: 'probable', artist: 'desconocido', commission: 'desconocido' },
    visualClues: [],
    summary: 'Uncertain.',
    alternatives: [],
  });

  const deRes = parseIdentificationResponse({
    rawText: rawLow,
    language: 'de',
    providerUsed: 'gemini',
    modelUsed: 'gemini-3.5-flash-lite',
    searchGrounded: false,
    matchSource: 'ai_vision',
    sources: [],
  });

  assert.match(deRes.uncertainNotice ?? '', /Sicherheit/);
});

test('visual verification helpers block SSRF URLs and exclude rejected candidates', () => {
  assert.equal(isSafePublicImageUrl('https://upload.wikimedia.org/test.jpg'), true);
  assert.equal(isSafePublicImageUrl('http://127.0.0.1:3001/secret'), false);
  assert.equal(isSafePublicImageUrl('http://localhost/admin'), false);
  assert.equal(isSafePublicImageUrl('http://192.168.1.5/img.jpg'), false);
  assert.equal(isSafePublicImageUrl('file:///etc/passwd'), false);

  const rejected = [
    { year: 2023, commission: 'Exposición - Micer Mascó', motto: 'Kromàtica' },
  ];
  assert.equal(
    isCandidateRejected({ year: 2023, commission: 'Falla Exposición - Micer Mascó' }, rejected),
    true
  );
  assert.equal(
    isCandidateRejected({ year: 2024, commission: 'Exposición - Micer Mascó' }, rejected),
    false
  );
  assert.equal(
    isCandidateRejected({ year: 2023, commission: 'Convento Jerusalén' }, rejected),
    false
  );

  const promptWithRej = buildUserPrompt({
    language: 'es',
    rejectedCandidates: rejected,
  });
  assert.match(promptWithRej, /DESCARTADAS VISUALMENTE/);
  assert.match(promptWithRej, /Exposición - Micer Mascó/);

  loadSeedSnapshotIfEmpty();
  const refPhoto = findReferencePhotoByMetadata({
    commission: 'Plaza del Ayuntamiento (Falla Municipal)',
    year: 2024,
  });
  assert.ok(refPhoto === null || refPhoto.imageUrl.startsWith('http'));
});

test('extractPhotosFromArticleHtml pulls real falla photos and filters out logos/icons', () => {
  const sampleHtml = `
    <html>
      <head>
        <meta property="og:image" content="https://www.distritofallas.com/wp-content/uploads/1981-concorde-hero.jpg" />
      </head>
      <body>
        <header><img src="/img/logo-header.png" width="200" height="60" /></header>
        <article>
          <a href="https://www.distritofallas.com/wp-content/uploads/1981-concorde-2.jpg">
            <img src="https://www.distritofallas.com/wp-content/uploads/1981-concorde-2-300x200.jpg" />
          </a>
          <img src="https://www.distritofallas.com/wp-content/uploads/1981-concorde-3-600x400.jpg" width="600" height="400" />
          <img src="/icons/facebook-share.png" width="32" height="32" />
          <img src="/img/avatar-author.jpg" width="60" height="60" />
        </article>
      </body>
    </html>
  `;

  const photos = extractPhotosFromArticleHtml(
    sampleHtml,
    'https://www.distritofallas.com/falla-1981/',
    'Falla 1981 Concorde',
    'Distrito Fallas',
    5
  );

  assert.equal(photos.length, 3);
  assert.equal(photos[0].fullImageUrl, 'https://www.distritofallas.com/wp-content/uploads/1981-concorde-hero.jpg');
  assert.equal(photos[1].fullImageUrl, 'https://www.distritofallas.com/wp-content/uploads/1981-concorde-2.jpg');
  assert.equal(photos[2].fullImageUrl, 'https://www.distritofallas.com/wp-content/uploads/1981-concorde-3.jpg');
});

test('isFallaRelevantMatch rejects Falleras Mayores / indumentaria / event portrait pages', () => {
  assert.equal(
    isFallaRelevantMatch({
      title: 'Fotografías oficiales de las Falleras Mayores de València 2025 - Cendra Digital',
      link: 'https://www.cendradigital.com/2025/falleras-mayores/',
      isSpecialistSource: true,
    }),
    false
  );
  assert.equal(
    isFallaRelevantMatch({
      title: 'Exaltación y Corte de Honor 2024',
      link: 'https://www.fallas.com/exaltacion-corte-de-honor/',
      isSpecialistSource: true,
    }),
    false
  );
  assert.equal(
    isFallaRelevantMatch({
      title: 'Traje de fallera e indumentaria valenciana',
      link: 'https://example.com/indumentaria-fallera',
      isSpecialistSource: false,
    }),
    false
  );
  assert.equal(
    isFallaRelevantMatch({
      title: 'Falla Plaza del Ayuntamiento 1954 de Octavio Vicent y Dalí',
      link: 'https://www.cendradigital.com/2020/05/29/ano-1954-falla-plaza-del-ayuntamiento/',
      isSpecialistSource: true,
    }),
    true
  );

  assert.equal(
    isLikelySketchImage('https://www.distritofallas.com/wp-content/uploads/2021/08/Falla-El-Foc-1954-Dali-esbos.jpg'),
    true
  );
  assert.equal(
    isLikelySketchImage('https://mapas.valencia.es/WebsMunicipales/layar/img/fallasvalencia/2026_001_bm.jpg'),
    true
  );
  assert.equal(
    isLikelySketchImage('https://www.cendradigital.com/wp-content/uploads/Falla-1954.jpg'),
    false
  );
});

test('anti-troll community confirmations reject low AI scores, deduplicate IP votes, and promote at consensus', () => {
  const db = getDb();
  const cleanup = () => {
    db.prepare(`DELETE FROM community_confirmations WHERE commission = ?`).run(
      'Falla Consenso Test Unit'
    );
  };
  cleanup();

  try {
    const sig = {
      dHash: '0f0f0f0f12345678',
      colorVec: Array.from({ length: 192 }, (_, i) => (i % 3 === 0 ? 0.8 : 0.2)),
    };

    // 1) Low AI score (<70) MUST be rejected (anti-troll!)
    const blocked = recordCommunityConfirmation({
      year: 2024,
      artist: 'Troll Artist',
      commission: 'Falla Inventada Test',
      referenceImageUrl: 'https://example.com/fake.jpg',
      visualSignature: sig,
      aiVisualScore: 45,
      voterHash: 'voter-troll-1',
    });
    assert.equal(blocked, null);

    // 2) Medium AI score (76) stays 'pending' on 1st vote, even if same IP votes twice!
    const firstVote = recordCommunityConfirmation({
      year: 2022,
      artist: null,
      commission: 'Falla Consenso Test Unit',
      referenceImageUrl: 'https://example.com/consenso.jpg',
      visualSignature: sig,
      aiVisualScore: 76,
      voterHash: 'voter-ip-A',
    });
    assert.ok(firstVote);
    assert.equal(firstVote.status, 'pending');
    assert.equal(firstVote.confirmationsCount, 1);

    const duplicateVoteSameIp = recordCommunityConfirmation({
      year: 2022,
      artist: null,
      commission: 'Falla Consenso Test Unit',
      referenceImageUrl: 'https://example.com/consenso.jpg',
      visualSignature: sig,
      aiVisualScore: 76,
      voterHash: 'voter-ip-A',
    });
    assert.ok(duplicateVoteSameIp);
    assert.equal(duplicateVoteSameIp.status, 'pending');
    assert.equal(duplicateVoteSameIp.confirmationsCount, 1);

    // 3) Second independent voter promotes to 'verified' and makes it searchable!
    const secondIndependentVote = recordCommunityConfirmation({
      year: 2022,
      artist: 'Artista Verificado',
      commission: 'Falla Consenso Test Unit',
      referenceImageUrl: 'https://example.com/consenso.jpg',
      visualSignature: sig,
      aiVisualScore: 76,
      voterHash: 'voter-ip-B',
    });
    assert.ok(secondIndependentVote);
    assert.equal(secondIndependentVote.status, 'verified');
    assert.equal(secondIndependentVote.confirmationsCount, 2);

    const hits = findVerifiedCommunityMatches(sig, 89, 2);
    assert.ok(hits.some((h) => h.commission === 'Falla Consenso Test Unit'));
  } finally {
    cleanup();
  }
});

test('localizeProviderError returns localized messages in all 6 languages', () => {
  assert.match(localizeProviderError('HIGH_DEMAND', 'es'), /demanda/i);
  assert.match(localizeProviderError('HIGH_DEMAND', 'va'), /servici d’IA/i);
  assert.match(localizeProviderError('HIGH_DEMAND', 'en'), /high demand/i);
  assert.match(localizeProviderError('HIGH_DEMAND', 'fr'), /forte demande/i);
  assert.match(localizeProviderError('HIGH_DEMAND', 'de'), /stark ausgelastet/i);
  assert.match(localizeProviderError('HIGH_DEMAND', 'it'), /elevata richiesta/i);
});

test('bilingual València commission search & language display maps ES <-> VA cleanly', () => {
  assert.equal(
    localizeCommissionName('Illes Canàries-Trafalgar', 'es'),
    'Islas Canarias-Trafalgar'
  );
  assert.equal(
    localizeCommissionName("Illes Canàries-Dama d'Elx", 'es'),
    'Islas Canarias-Dama de Elche'
  );
  assert.equal(
    localizeCommissionName('Illes Canàries-Trafalgar', 'en'),
    'Islas Canarias-Trafalgar'
  );
  assert.equal(
    localizeCommissionName('Islas Canarias-Trafalgar', 'va'),
    'Illes Canàries-Trafalgar'
  );
  assert.equal(
    localizeCommissionName('Plaza del Ayuntamiento', 'va'),
    "Plaça de l'Ajuntament"
  );
  assert.equal(
    matchesBilingualQuery(["Illes Canàries-Dama d'Elx", 2026], 'islas'),
    true
  );
  assert.equal(
    matchesBilingualQuery(["Illes Canàries-Dama d'Elx", 2026], 'dama de elche'),
    true
  );
  assert.equal(
    matchesBilingualQuery(['Falla Islas Canarias 2024'], 'illes'),
    true
  );

  // Verify live SQLite search for "islas" returns multiple Illes Canàries records (Grande & Infantil)
  loadSeedSnapshotIfEmpty();
  const hits = listReferenceImages('islas', 20);
  assert.ok(hits.length >= 4, `Expected >=4 hits for "islas", got ${hits.length}`);
  assert.ok(hits.some((h) => h.category === 'grande'));
  assert.ok(hits.some((h) => h.category === 'infantil'));
});

test('anti-troll community rejections exclude immediately for same user and globally at >=2 independent voters', () => {
  const db = getDb();
  const cleanup = () => {
    db.prepare(`DELETE FROM community_rejections WHERE rejected_commission = ?`).run(
      'Falla Rechazo Test Unit'
    );
  };
  cleanup();

  try {
    const sig = {
      dHash: 'a1b2c3d4e5f60718',
      colorVec: Array.from({ length: 192 }, (_, i) => (i % 2 === 0 ? 0.7 : 0.3)),
    };

    const r1 = recordCommunityRejection({
      visualSignature: sig,
      year: 1962,
      commission: 'Falla Rechazo Test Unit',
      referenceImageUrl: 'https://example.com/wrong.jpg',
      voterHash: 'user-A',
    });
    assert.ok(r1);
    assert.equal(r1.rejectionsCount, 1);

    // Same user sees it excluded immediately; another user does NOT yet (anti-troll!)
    assert.equal(findCommunityRejectionsForPhoto(sig, 'user-A').length, 1);
    assert.equal(findCommunityRejectionsForPhoto(sig, 'user-B').length, 0);

    // Duplicate vote from same user does not increase count
    const r1Dup = recordCommunityRejection({
      visualSignature: sig,
      year: 1962,
      commission: 'Falla Rechazo Test Unit',
      referenceImageUrl: 'https://example.com/wrong.jpg',
      voterHash: 'user-A',
    });
    assert.equal(r1Dup?.rejectionsCount, 1);

    // Second independent user promotes to global exclusion!
    const r2 = recordCommunityRejection({
      visualSignature: sig,
      year: 1962,
      commission: 'Falla Rechazo Test Unit',
      referenceImageUrl: 'https://example.com/wrong.jpg',
      voterHash: 'user-B',
    });
    assert.equal(r2?.rejectionsCount, 2);
    assert.equal(findCommunityRejectionsForPhoto(sig, 'user-C').length, 1);
  } finally {
    cleanup();
  }
});

test('anti-troll gallery photo rejections exclude immediately for reporter and globally at >=2 voters', () => {
  const db = getDb();
  const comm = 'Plaza del Ayuntamiento Test Gallery';
  const badUrl = 'https://example.com/unrelated-1962-photo.jpg';
  const cleanup = () => {
    db.prepare(`DELETE FROM gallery_photo_rejections WHERE image_url = ?`).run(badUrl);
  };
  cleanup();

  try {
    const r1 = recordGalleryPhotoRejection({
      commission: comm,
      year: 1962,
      imageUrl: badUrl,
      voterHash: 'voter-1',
    });
    assert.ok(r1);
    assert.equal(r1.rejectionsCount, 1);

    // Immediately hidden for voter-1; not yet hidden for voter-2 (anti-troll)
    assert.equal(findRejectedGalleryUrlsForFalla(comm, 1962, 'voter-1').has(badUrl), true);
    assert.equal(findRejectedGalleryUrlsForFalla(comm, 1962, 'voter-2').has(badUrl), false);

    // Duplicate from voter-1 does not increment
    const dup = recordGalleryPhotoRejection({
      commission: comm,
      year: 1962,
      imageUrl: badUrl,
      voterHash: 'voter-1',
    });
    assert.equal(dup?.rejectionsCount, 1);

    // Second independent voter hides it globally for everyone
    const r2 = recordGalleryPhotoRejection({
      commission: comm,
      year: 1962,
      imageUrl: badUrl,
      voterHash: 'voter-2',
    });
    assert.equal(r2?.rejectionsCount, 2);
    assert.equal(findRejectedGalleryUrlsForFalla(comm, 1962, 'voter-3').has(badUrl), true);
  } finally {
    cleanup();
  }
});

test('parseIdentificationResponse extracts forensic OCR detectedTexts and validates monumentBox', () => {
  const raw = JSON.stringify({
    isFalla: true,
    year: 1984,
    artist: 'Vicente Agulleiro',
    commission: 'Na Jordana',
    category: 'grande',
    confidence: 'media',
    confidenceScore: 70,
    fieldCertainty: { year: 'probable', artist: 'probable', commission: 'probable' },
    visualClues: ['Cartel en la base'],
    detectedTexts: ['  Na Jordana ', '1984', 'C/ Salvador Giner', 'Na Jordana', 'x'],
    monumentBox: [110.4, 200.2, 890.8, 780.1],
    summary: 'Falla en la plaza.',
    alternatives: [],
  });

  const parsed = parseIdentificationResponse({
    rawText: raw,
    providerUsed: 'gemini',
    modelUsed: 'gemini-3.5-flash-lite',
    searchGrounded: false,
    matchSource: 'ai_vision',
    sources: [],
  });

  assert.deepEqual(parsed.detectedTexts, ['Na Jordana', '1984', 'C/ Salvador Giner']);
  assert.deepEqual(parsed.monumentBox, [110, 200, 891, 780]);

  // Invalid/inverted monumentBox must be dropped to null
  const rawBadBox = JSON.stringify({
    isFalla: true,
    year: null,
    artist: null,
    commission: null,
    category: 'grande',
    confidence: 'baja',
    confidenceScore: 30,
    fieldCertainty: { year: 'desconocido', artist: 'desconocido', commission: 'desconocido' },
    visualClues: [],
    monumentBox: [500, 500, 510, 510],
    summary: 'Sin datos.',
    alternatives: [],
  });
  const parsedBad = parseIdentificationResponse({
    rawText: rawBadBox,
    providerUsed: 'gemini',
    modelUsed: 'gemini-3.5-flash-lite',
    searchGrounded: false,
    matchSource: 'ai_vision',
    sources: [],
  });
  assert.equal(parsedBad.monumentBox, null);
});

test('parseUserHintFilters extracts decades, exact/short years, modality, and bilingual tokens', () => {
  const f1 = parseUserHintFilters('Creo que es una falla infantil de los años 80 en Ruzafa');
  assert.equal(f1.yearMin, 1980);
  assert.equal(f1.yearMax, 1989);
  assert.equal(f1.category, 'infantil');
  assert.ok(f1.cleanTokens.includes('ruzafa'));
  assert.equal(f1.hasStructuredFilter, true);

  const f2 = parseUserHintFilters('Falla grande del 92 en Islas Canarias');
  assert.equal(f2.exactYear, 1992);
  assert.equal(f2.yearMin, 1992);
  assert.equal(f2.yearMax, 1992);
  assert.equal(f2.category, 'grande');
  assert.ok(f2.cleanTokens.includes('islas'));
  assert.ok(f2.cleanTokens.includes('canarias'));

  const f3 = parseUserHintFilters('90s Plaza del Pilar');
  assert.equal(f3.yearMin, 1990);
  assert.equal(f3.yearMax, 1999);
  assert.ok(f3.cleanTokens.includes('pilar'));
});

test('searchCatalogByFilters filters across all 51k catalog records with decade + modality + bilingual query', () => {
  loadSeedSnapshotIfEmpty();
  const hits = searchCatalogByFilters({
    keywords: ['islas canarias'],
    yearMin: 2020,
    yearMax: 2026,
    category: 'infantil',
    limit: 10,
  });
  assert.ok(hits.length >= 1, 'Expected at least 1 Infantil hit for Islas Canarias in 2020-2026');
  assert.ok(hits.every((h) => h.category === 'infantil'));
  assert.ok(hits.every((h) => h.year !== null && h.year >= 2020 && h.year <= 2026));
});

test('archive media detection & exact-match rescue preserve RTVE/NO-DO candidates before filtering', () => {
  assert.equal(isArchiveMediaUrl('https://www.rtve.es/play/videos/no-do/test/123/'), true);
  assert.equal(isArchiveMediaUrl('https://bivaldi.gva.es/es/consulta/registro.do?id=1'), true);
  assert.equal(isArchiveMediaUrl('https://www.todocoleccion.net/foto-antigua'), true);
  assert.equal(isArchiveMediaUrl('https://evil-rtve.es.example.com/spam'), false);

  const rtveNoFallaTitle = {
    title: 'NO-DO núm. 690 A',
    link: 'https://www.rtve.es/play/videos/no-do/not-690-a/1234/',
    source: 'rtve.es',
    isExactMatch: true,
  };
  assert.equal(isFallaRelevantMatch(rtveNoFallaTitle), false);
  assert.equal(isArchiveOrExactCandidate(rtveNoFallaTitle), true);

  // Event pages like Fallera Mayor remain strictly blocked even on archive hosts
  assert.equal(
    isArchiveOrExactCandidate({
      title: 'Exaltación de la Fallera Mayor 1960',
      link: 'https://www.rtve.es/play/videos/1234/',
      isExactMatch: true,
    }),
    false
  );

  // Expanded Fallas relevance terms
  assert.equal(
    isFallaRelevantMatch({
      title: 'Archivo del Museu Faller — Llibret 1958',
      link: 'https://example.org/item',
    }),
    true
  );

  // Newly added verified dedicated Fallas portals must be recognized as specialist sources
  for (const domainUrl of [
    'https://www.totfalles.com/detalle_comision_ejercicio.php?id_ejercicio_comision=1',
    'https://www.fotosfallas.com/fallas_info/museo/ninots.htm',
    'https://josesorianoizquierdo.es/2026/06/01/1946-placa-del-mercat-central/',
    'https://fallaloratpenat.com/monumentos/1986',
  ]) {
    assert.equal(isSpecialistFallaUrl(domainUrl), true, `Expected specialist URL: ${domainUrl}`);
  }
});

test('buildDetectiveWebQueries adapts queries for historical/archive stills', () => {
  const archiveQueries = buildDetectiveWebQueries({
    keywords: ['rtve.es', 'luna', 'tejado'],
    yearHint: 1960,
    isHistoricalOrArchive: true,
    archiveSourceHint: 'rtve.es NO-DO',
  });
  assert.ok(archiveQueries.length >= 1);
  assert.ok(archiveQueries[0].includes('NO-DO'));
  assert.ok(archiveQueries[0].includes('luna'));
  assert.ok(archiveQueries[0].includes('1960'));
  assert.ok(!archiveQueries.some((q) => /\bartista\b/i.test(q)));

  const undatedArchiveQueries = buildDetectiveWebQueries({
    keywords: ['rtve.es', 'luna', 'tejado'],
    isHistoricalOrArchive: true,
    archiveSourceHint: 'rtve.es NO-DO',
  });
  assert.ok(undatedArchiveQueries[0].includes('-2026'));

  const ranked = rankLensMatches([
    { title: 'Nos ha dejado el artista José Azpeitia', link: 'https://www.cendradigital.com/2020/12/23/nos-ha-dejado/', isSpecialistSource: true },
    { title: 'JOSÉ BALLESTER | Artista fallero', link: 'https://www.bdfallas.com/artista/jose-ballester/596/', isSpecialistSource: true },
    { title: 'PLAZA DEL PILAR (1966) | BDFallas', link: 'https://www.bdfallas.com/falla/plaza-del-pilar/7222/', isSpecialistSource: true },
  ]);
  assert.equal(ranked[0].link, 'https://www.bdfallas.com/falla/plaza-del-pilar/7222/');

  const modernQueries = buildDetectiveWebQueries({
    keywords: ['kromatica'],
    yearHint: 2023,
    isHistoricalOrArchive: false,
  });
  assert.ok(modernQueries.some((q) => q.includes('artista')));
});

test('sepia/monochrome detection and luminance-based similarity match sepia vs B&W frames', () => {
  const bwVec: number[] = [];
  const sepiaVec: number[] = [];
  const colorVec: number[] = [];

  for (let i = 0; i < 64; i++) {
    const lum = (i % 8) / 10 + 0.1;
    // Neutral B&W
    bwVec.push(lum, lum, lum);
    // Sepia cast (uniform warm offset, high raw HSV saturation but near-zero chroma dispersion)
    sepiaVec.push(Math.min(1, lum + 0.12), Math.min(1, lum + 0.04), Math.max(0, lum - 0.06));
    // Strong alternating color regions (genuine color photo)
    if (i < 32) {
      colorVec.push(0.1, 0.4, 0.9);
    } else {
      colorVec.push(0.9, 0.2, 0.1);
    }
  }

  assert.equal(isMonochromeOrSepiaColorVec(bwVec), true);
  assert.equal(isMonochromeOrSepiaColorVec(sepiaVec), true);
  assert.equal(isMonochromeOrSepiaColorVec(colorVec), false);

  const sim = computeVisualSimilarity(
    { dHash: 'aaaaaaaaaaaaaaaa', colorVec: sepiaVec },
    { dHash: 'aaaaaaaaaaaaaaaa', colorVec: bwVec }
  );
  assert.ok(sim >= 98, `Expected sepia vs B&W with identical luminance layout to score >=98, got ${sim}`);
});

test('selectPriorityCandidates reserves quota for real historical pre-1995 fallas', () => {
  loadSeedSnapshotIfEmpty();
  const candidates = selectPriorityCandidates(new Set(), 100);
  const pre1995 = candidates.filter((c) => c.year !== null && c.year < 1995 && c.source !== 'valencia_boceto');
  assert.ok(
    pre1995.length >= 10,
    `Expected reserved historical pre-1995 candidates in top 100, got ${pre1995.length}`
  );
});

test('buildFallaAngleKey and selectPriorityCandidates deduct already-vectorized Turso angles', () => {
  loadSeedSnapshotIfEmpty();
  const keyA = buildFallaAngleKey({
    year: 2024,
    commission: 'Plaza del Ayuntamiento - Un Nombre Muy Largo De Prueba Para Truncar',
    title: 'Fallback title',
    category: 'grande',
  });
  assert.equal(keyA, '2024|plaza del ayuntamiento - un nombre muy l|grande');

  const keyB = buildFallaAngleKey({
    year: null,
    commission: null,
    title: 'Falla Sin Año',
    category: 'infantil',
  });
  assert.equal(keyB, 'x|falla sin año|infantil');

  const baseline = selectPriorityCandidates(new Set(), 20);
  assert.ok(baseline.length > 0);
  const first = baseline[0];
  const firstKey = buildFallaAngleKey(first);

  // Pretend 3 angles of the top monument are already indexed in Turso
  const existingCounts = buildExistingAngleCounts([
    { year: first.year, commission: first.commission, title: first.title, category: first.category },
    { year: first.year, commission: first.commission, title: first.title, category: first.category },
    { year: first.year, commission: first.commission, title: first.title, category: first.category },
  ]);
  assert.equal(existingCounts.get(firstKey), 3);

  const afterDeduct = selectPriorityCandidates(
    new Set([first.id]),
    20,
    [
      { year: first.year, commission: first.commission, title: first.title, category: first.category },
      { year: first.year, commission: first.commission, title: first.title, category: first.category },
      { year: first.year, commission: first.commission, title: first.title, category: first.category },
    ]
  );
  assert.equal(
    afterDeduct.some((c) => buildFallaAngleKey(c) === firstKey),
    false,
    `Expected already-indexed monument key ${firstKey} to be skipped in primary pass`
  );
});

test('removeGeologicalNoiseRows cleans confirmed geological faults while preserving València Fallas', () => {
  loadSeedSnapshotIfEmpty();
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO reference_images
     (id, source, title, year, commission, artist, motto, category, section, page_url, thumb_url, lat, lng, dhash, color_vec, indexed_at)
     VALUES (?, 'wikimedia', ?, 1951, ?, NULL, NULL, 'grande', NULL, 'https://commons.wikimedia.org/wiki/File:Test.jpg', 'https://example.com/t.jpg', NULL, NULL, '0000000000000000', '[]', ?)`
  ).run('wm-test-camorro', 'IMG 1951. Falla de la Sierra del Camorro', 'la Sierra del Camorro', now);
  db.prepare(
    `INSERT OR REPLACE INTO reference_images
     (id, source, title, year, commission, artist, motto, category, section, page_url, thumb_url, lat, lng, dhash, color_vec, indexed_at)
     VALUES (?, 'wikimedia', ?, 2024, ?, NULL, NULL, 'grande', NULL, 'https://commons.wikimedia.org/wiki/File:Test2.jpg', 'https://example.com/t2.jpg', NULL, NULL, '0000000000000000', '[]', ?)`
  ).run('wm-test-sierra-martes', 'Falla Sierra Martés - Miguel Servet 2024', 'Sierra Martés - Miguel Servet', now);

  removeGeologicalNoiseRows(db);

  assert.equal(
    db.prepare('SELECT id FROM reference_images WHERE id = ?').get('wm-test-camorro'),
    undefined
  );
  assert.ok(
    db.prepare('SELECT id FROM reference_images WHERE id = ?').get('wm-test-sierra-martes')
  );
  db.prepare('DELETE FROM reference_images WHERE id = ?').run('wm-test-sierra-martes');
});

test('selectTursoFastPathCandidate only approves high-confidence complete real photos', () => {
  const base = {
    id: 'bdf-1',
    source: 'bdfallas' as const,
    title: 'Plaza del Pilar 2024',
    year: 2024,
    commission: 'Plaza del Pilar',
    artist: 'Paco Torres',
    motto: 'Test',
    category: 'grande' as const,
    section: 'Sección Especial',
    pageUrl: 'https://www.bdfallas.com/falla/1/',
    thumbUrl: 'https://www.bdfallas.com/static/public/fotos/1.webp',
    lat: null,
    lng: null,
    similarity: 84,
  };
  assert.equal(selectTursoFastPathCandidate([base])?.id, 'bdf-1');
  assert.equal(selectTursoFastPathCandidate([{ ...base, similarity: 70 }]), null);
  assert.equal(selectTursoFastPathCandidate([{ ...base, artist: null }]), null);
  assert.equal(selectTursoFastPathCandidate([{ ...base, source: 'valencia_boceto' }]), null);
  assert.equal(selectTursoFastPathCandidate([{ ...base, title: 'Falla 1946 [Esbós]' }]), null);
});

test('decodeHtmlEntitiesInReferenceImages cleans numeric HTML entities', () => {
  loadSeedSnapshotIfEmpty();
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO reference_images
     (id, source, title, year, commission, artist, motto, category, section, page_url, thumb_url, lat, lng, dhash, color_vec, indexed_at)
     VALUES (?, 'distritofallas', ?, 2024, ?, NULL, ?, 'grande', NULL, 'https://example.com', 'https://example.com/t.jpg', NULL, NULL, '0000000000000000', '[]', ?)`
  ).run('df-test-html-ent', 'Falla &#8217;El Test&#8230;', 'Plaza &#34;Demo&#34;', 'Lema &#8220;Ok&#8221;', now);

  decodeHtmlEntitiesInReferenceImages(db);
  const row = db
    .prepare('SELECT title, commission, motto FROM reference_images WHERE id = ?')
    .get('df-test-html-ent') as { title: string; commission: string; motto: string };
  assert.equal(row.title, 'Falla ’El Test…');
  assert.equal(row.commission, 'Plaza "Demo"');
  assert.equal(row.motto, 'Lema “Ok”');
  db.prepare('DELETE FROM reference_images WHERE id = ?').run('df-test-html-ent');
});

test('deduplicateReferenceImagesByThumbUrl keeps the richest metadata row', () => {
  loadSeedSnapshotIfEmpty();
  const db = getDb();
  const now = new Date().toISOString();
  const sharedUrl = 'https://example.com/shared-test-dup.jpg';
  db.prepare(
    `INSERT OR REPLACE INTO reference_images
     (id, source, title, year, commission, artist, motto, category, section, page_url, thumb_url, lat, lng, dhash, color_vec, indexed_at)
     VALUES (?, 'distritofallas', 'Noticia pobre', 2011, NULL, NULL, NULL, 'grande', NULL, 'https://example.com/1', ?, NULL, NULL, '0000000000000000', '[]', ?)`
  ).run('dup-test-poor', sharedUrl, now);
  db.prepare(
    `INSERT OR REPLACE INTO reference_images
     (id, source, title, year, commission, artist, motto, category, section, page_url, thumb_url, lat, lng, dhash, color_vec, indexed_at)
     VALUES (?, 'bdfallas', 'Ficha completa', 2011, 'Plaza del Pilar', 'José Lafarga', 'Lema Real', 'grande', 'ESPECIAL', 'https://example.com/2', ?, NULL, NULL, '0000000000000000', '[]', ?)`
  ).run('dup-test-rich', sharedUrl, now);

  const removed = deduplicateReferenceImagesByThumbUrl(db);
  assert.ok(removed >= 1);
  assert.equal(db.prepare('SELECT id FROM reference_images WHERE id = ?').get('dup-test-poor'), undefined);
  assert.ok(db.prepare('SELECT id FROM reference_images WHERE id = ?').get('dup-test-rich'));
  db.prepare('DELETE FROM reference_images WHERE id = ?').run('dup-test-rich');
});

test('computeMultiVisualSignaturesFromBuffer produces valid dHash, vHash, topHash, and colorVec', async () => {
  const sharp = (await import('sharp')).default;
  const buf = await sharp({
    create: { width: 120, height: 160, channels: 3, background: { r: 40, g: 120, b: 220 } },
  })
    .png()
    .toBuffer();
  const sig = await computeMultiVisualSignaturesFromBuffer(buf);
  assert.match(sig.dHash, /^[0-9a-f]{16}$/);
  assert.match(sig.vHash, /^[0-9a-f]{16}$/);
  assert.match(sig.topHash, /^[0-9a-f]{16}$/);
  assert.equal(sig.colorVec.length, 192);
});

test('computeVisualSimilarity rescues vHash/topHash matches and night-cast luminance shifts', () => {
  const vec = Array.from({ length: 192 }, (_, i) => (i % 3 === 0 ? 0.6 : i % 3 === 1 ? 0.35 : 0.2));
  // Primary dHash totally different (hamming = 64), but topHash matches identically
  const topRescued = computeVisualSimilarity(
    { dHash: '0000000000000000', topHash: 'a5a5a5a5a5a5a5a5', colorVec: vec },
    { dHash: 'ffffffffffffffff', topHash: 'a5a5a5a5a5a5a5a5', colorVec: vec }
  );
  assert.ok(topRescued >= 95, `Expected topHash rescue >= 95, got ${topRescued}`);

  // Night-time orange sodium cast vs neutral daylight with identical structure (hamming = 2)
  const dayVec = Array.from({ length: 192 }, (_, i) => {
    const lum = 0.25 + ((i / 3) % 8) * 0.08;
    return lum;
  });
  const nightVec = dayVec.map((v, i) => (i % 3 === 0 ? Math.min(1, v * 1.15) : i % 3 === 1 ? v * 0.9 : v * 0.5));
  const nightScore = computeVisualSimilarity(
    { dHash: '1234567890abcdef', colorVec: dayVec },
    { dHash: '1234567890abcdec', colorVec: nightVec }
  );
  assert.ok(nightScore >= 85, `Expected night-cast luminance match >= 85, got ${nightScore}`);
});

test('extractMatchesFromGoogleCloudVision maps pages & archive matches cleanly', () => {
  const matches = extractMatchesFromGoogleCloudVision({
    bestGuessLabels: [{ label: 'falla valencia luna antigua' }],
    pagesWithMatchingImages: [
      {
        url: 'https://www.bdfallas.com/falla/1995/plaza-del-pilar',
        pageTitle: '<b>Falla</b> Plaza del Pilar 1995',
        fullMatchingImages: [{ url: 'https://www.bdfallas.com/img/pilar95.jpg' }],
      },
    ],
    partialMatchingImages: [
      { url: 'https://www.rtve.es/play/videos/no-do/fallas-1962/12345/' },
      { url: 'https://unrelated-blog.example/cat.jpg' },
    ],
  });
  assert.equal(matches.length, 2);
  assert.equal(matches[0].title, 'Falla Plaza del Pilar 1995');
  assert.equal(matches[0].isExactMatch, true);
  assert.equal(matches[0].isSpecialistSource, true);
  assert.equal(matches[1].link, 'https://www.rtve.es/play/videos/no-do/fallas-1962/12345/');
});

test('extractMatchesFromGoogleCloudVision rescues trusted visuallySimilarImages and filters generic entities', () => {
  const matches = extractMatchesFromGoogleCloudVision({
    visuallySimilarImages: [
      { url: 'https://www.bdfallas.com/falla/1989/convento-jerusalen' },
      { url: 'https://random-photo-blog.example/statue.jpg' },
    ],
  });
  assert.equal(matches.length, 1);
  assert.equal(matches[0].isSpecialistSource, true);

  const hints = extractVisionHintKeywords({
    bestGuessLabels: [{ label: 'facade' }, { label: 'falla plaza del pilar' }],
    webEntities: [
      { description: 'Statue', score: 0.9 },
      { description: 'Fallas of Valencia', score: 0.85 },
      { description: 'Low score entity', score: 0.2 },
    ],
  });
  assert.deepEqual(hints, ['falla plaza del pilar', 'Fallas of Valencia']);
});

test('monthly usage counters increment cleanly in SQLite meta table', () => {
  const key = '__test_gcv_usage_counter__';
  const db = getDb();
  db.prepare('DELETE FROM meta WHERE key = ?').run(key);
  assert.equal(getMonthlyUsageCount(key), 0);
  assert.equal(incrementMonthlyUsageCount(key), 1);
  assert.equal(incrementMonthlyUsageCount(key), 2);
  assert.equal(getMonthlyUsageCount(key), 2);
  db.prepare('DELETE FROM meta WHERE key = ?').run(key);
});

test('BDFallas dossier HTML keeps <header class="monument-dossier-hero"> and strips site chrome & monument-context', () => {
  const bdfHtml = `<!doctype html><html><head>
    <title>PLAZA DEL PILAR (1973) | BDFallas</title>
    <meta property="og:image" content="https://www.bdfallas.com/static/public/fotos/18339-1-med.webp" />
    <script type="application/ld+json">
      {"@type":"VisualArtwork","name":"PLAZA DEL PILAR","description":"PROGRÉS","dateCreated":"1973","creator":{"name":"ALFREDO RUIZ FERRER"}}
    </script>
  </head><body>
    <header class="site-header" data-site-header><nav>Inicio · Buscador</nav></header>
    <main id="main-content">
      <article class="archive-detail monument-detail-page">
        <header class="monument-dossier-hero" aria-label="Identidad de la obra">
          <section class="monument-hero-archive">
            <img src="https://www.bdfallas.com/static/public/fotos/18339-2-med.webp" width="500" height="600" />
          </section>
          <h1>PLAZA DEL PILAR</h1>
          <section class="monument-dossier-facts">
            <dl>
              <dt>Año</dt><dd>1973</dd>
              <dt>Sección</dt><dd>ESPECIAL</dd>
              <dt>Artista</dt><dd>ALFREDO RUIZ FERRER</dd>
              <dt>Premios</dt><dd>4º SECCIÓN</dd>
            </dl>
          </section>
        </header>
        <section class="monument-context" aria-label="Obras relacionadas">
          <section>
            <h2>Otras obras del artista</h2>
            <p>2008 · 4ªA CONCEPTO, PERCEPTO Y AFECTO MOSEN SORELL-CORONA ALFREDO RUIZ FERRER</p>
            <img src="https://www.bdfallas.com/static/public/fotos/4152-other-gr.webp" width="500" height="600" />
          </section>
        </section>
      </article>
    </main>
  </body></html>`;

  const snippet = extractReadableSnippet(bdfHtml) ?? '';
  assert.ok(snippet.includes('1973'), `Expected snippet to contain 1973: ${snippet}`);
  assert.ok(snippet.includes('ALFREDO RUIZ FERRER'), `Expected snippet to contain artist: ${snippet}`);
  assert.ok(snippet.includes('PROGRÉS'), `Expected snippet to contain motto: ${snippet}`);
  assert.ok(!snippet.includes('CONCEPTO, PERCEPTO'), `Related work leaked into snippet: ${snippet}`);

  const fullText = extractFullArticleTextFromHtml(bdfHtml) ?? '';
  assert.ok(fullText.includes('PLAZA DEL PILAR'));
  assert.ok(fullText.includes('1973'));
  assert.ok(fullText.includes('ALFREDO RUIZ FERRER'));
  assert.ok(fullText.includes('4º SECCIÓN'));
  assert.ok(!fullText.includes('MOSEN SORELL-CORONA'), `Related work leaked into fullText: ${fullText}`);
  assert.ok(!fullText.includes('Inicio · Buscador'), `Site header leaked into fullText: ${fullText}`);

  const photos = extractPhotosFromArticleHtml(
    bdfHtml,
    'https://www.bdfallas.com/falla/plaza-del-pilar/18339/',
    'PLAZA DEL PILAR (1973)',
    'BDFallas',
    5
  );
  assert.equal(photos.length, 2);
  assert.ok(photos.every((p) => p.imageUrl.includes('/18339-')));
});

test('lensMatchesPrimaryTopic rejects artist-only overlap and year/commission conflicts', () => {
  const wrongGuess = parseIdentificationResponse({
    rawText: JSON.stringify({
      isFalla: true,
      year: 1971,
      artist: 'Alfredo Ruiz Ferrer',
      commission: 'Pie de la Cruz - D. Juan de Villarrasa',
      commissionNumber: '29',
      motto: 'BRUIXERIES',
      category: 'grande',
      confidence: 'media',
      confidenceScore: 70,
      fieldCertainty: { year: 'probable', artist: 'confirmado', commission: 'probable' },
      summary: 'Hipótesis inicial.',
    }),
    providerUsed: 'gemini',
    modelUsed: 'gemini-3.5-flash-lite',
    searchGrounded: false,
    sources: [],
    matchSource: 'ai_with_lens',
  });

  // Real Lens hit for Plaza del Pilar 1973 shares ONLY artist ("Alfredo Ruiz Ferrer") -> MUST NOT match primary!
  assert.equal(
    lensMatchesPrimaryTopic(
      {
        title: 'PLAZA DEL PILAR (1973) | BDFallas',
        link: 'https://www.bdfallas.com/falla/plaza-del-pilar/18339/',
        pageSnippet: 'Obra: PLAZA DEL PILAR · Año: 1973 · Artista: ALFREDO RUIZ FERRER · Lema: PROGRÉS',
        isSpecialistSource: true,
      },
      wrongGuess
    ),
    false
  );

  // Artist profile page MUST NEVER match primary topic
  assert.equal(
    lensMatchesPrimaryTopic(
      {
        title: 'ALFREDO RUIZ FERRER | Artista fallero | BDFallas',
        link: 'https://www.bdfallas.com/artista/alfredo-ruiz-ferrer/416/',
        pageSnippet: 'Pie de la Cruz 1971 Alfredo Ruiz Ferrer',
        isSpecialistSource: true,
      },
      wrongGuess
    ),
    false
  );

  // Exact same commission & year DOES match
  assert.equal(
    lensMatchesPrimaryTopic(
      {
        title: 'PIE DE LA CRUZ - D. JUAN DE VILLARRASA (1971) | BDFallas',
        link: 'https://www.bdfallas.com/falla/pie-de-la-cruz-d-juan-de-villarrasa/18233/',
        pageSnippet: 'Artista: ALFREDO RUIZ FERRER · BRUIXERIES',
        isSpecialistSource: true,
      },
      wrongGuess
    ),
    true
  );
});

test('official censo validation, URL catalog lookup, and mergeVerifiedCandidateIntoResult prevent stale/wrong metadata', () => {
  loadSeedSnapshotIfEmpty();

  // Bilingual censo lookup
  const pilarEs = lookupOfficialCensoByCommission('Plaza del Pilar');
  const pilarVa = lookupOfficialCensoByCommission('Plaça del Pilar');
  assert.equal(pilarEs?.censoId, 34);
  assert.equal(pilarVa?.censoId, 34);

  // Authoritative catalog lookup by BDFallas page URL and by BDFallas image URL on an artist page
  const byPage = findReferenceImageByUrl('https://www.bdfallas.com/falla/plaza-del-pilar/18339/', null);
  assert.equal(byPage?.year, 1973);
  assert.equal(byPage?.commission, 'Plaza del Pilar');
  assert.equal(byPage?.artist, 'Alfredo Ruiz Ferrer');

  const byThumbOnArtistPage = findReferenceImageByUrl(
    'https://www.bdfallas.com/artista/alfredo-ruiz-ferrer/416/',
    'https://www.bdfallas.com/static/public/fotos/18339-1741012591-3849995-gr.webp'
  );
  assert.equal(byThumbOnArtistPage?.year, 1973);
  assert.equal(byThumbOnArtistPage?.commission, 'Plaza del Pilar');

  // Hallucinated censo from Gemini gets automatically corrected to official censo 34
  const parsedWithWrongCenso = parseIdentificationResponse({
    rawText: JSON.stringify({
      isFalla: true,
      year: 1973,
      artist: 'Alfredo Ruiz Ferrer',
      commission: 'Plaza del Pilar',
      commissionNumber: '999',
      motto: 'PROGRÉS',
      category: 'grande',
      confidence: 'alta',
      confidenceScore: 90,
      fieldCertainty: { year: 'confirmado', artist: 'confirmado', commission: 'confirmado' },
      summary: 'Plaza del Pilar 1973.',
    }),
    providerUsed: 'gemini',
    modelUsed: 'gemini-3.5-flash-lite',
    searchGrounded: false,
    sources: [],
    matchSource: 'ai_with_lens',
  });
  assert.equal(parsedWithWrongCenso.commissionNumber, '34');

  // Merging a verified candidate from a DIFFERENT falla clears stale censo/motto/award and resolves real censo 34
  const initialWrong = parseIdentificationResponse({
    rawText: JSON.stringify({
      isFalla: true,
      year: 1971,
      artist: 'Alfredo Ruiz Ferrer',
      commission: 'Pie de la Cruz - D. Juan de Villarrasa',
      commissionNumber: '29',
      motto: 'BRUIXERIES',
      section: '1ªA',
      award: 'Ninot Indultat',
      category: 'grande',
      confidence: 'media',
      confidenceScore: 72,
      fieldCertainty: { year: 'probable', artist: 'confirmado', commission: 'probable' },
      summary: 'Hipótesis inicial errónea.',
    }),
    providerUsed: 'gemini',
    modelUsed: 'gemini-3.5-flash-lite',
    searchGrounded: false,
    sources: [],
    matchSource: 'ai_with_lens',
  });

  const merged = mergeVerifiedCandidateIntoResult(initialWrong, {
    id: 'cand-lens-1',
    referenceImageUrl: 'https://www.bdfallas.com/static/public/fotos/18339-1741012591-3849995-med.webp',
    referencePageUrl: 'https://www.bdfallas.com/falla/plaza-del-pilar/18339/',
    referenceSourceLabel: 'BDFallas',
    year: 1973,
    artist: 'Alfredo Ruiz Ferrer',
    commission: 'Plaza del Pilar',
    commissionNumber: null,
    motto: 'PROGRÉS',
    category: 'grande',
    section: 'ESPECIAL',
    award: null,
    summary: 'Plaza del Pilar 1973.',
    visualClues: [],
    visualMatchVerdict: 'same_monument',
    visualMatchScore: 95,
    fieldCertainty: { year: 'confirmado', artist: 'confirmado', commission: 'confirmado' },
  });

  assert.equal(merged.year, 1973);
  assert.equal(merged.commission, 'Plaza del Pilar');
  assert.equal(merged.commissionNumber, '34');
  assert.equal(merged.motto, 'PROGRÉS');
  assert.equal(merged.section, 'ESPECIAL');
  assert.equal(merged.award, null);
});
