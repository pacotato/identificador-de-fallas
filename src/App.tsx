import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { Header } from './components/Header';
import { UploadZone } from './components/UploadZone';
import { ResultCard, type ManualLocation } from './components/ResultCard';
import { HistoryPanel } from './components/HistoryPanel';
import { DatabaseDrawer } from './components/DatabaseDrawer';
import { AboutBadge } from './components/AboutBadge';
import { EXAMPLE_FALLAS, getExampleResult, type ExampleFalla } from './data/examples';
import { getTranslations, LANGUAGE_OPTIONS, type Translations } from './i18n';
import type {
  DatabaseStats,
  FallaIdentification,
  GalleryPhoto,
  HistoryEntry,
  Language,
  PreparedImage,
  RejectedCandidate,
  ServerConfigResponse,
  VisualCandidate,
} from './types';
import { prepareImageFile } from './utils/image';
import { loadHistory, loadLanguage, saveHistory, saveLanguage } from './utils/storage';

interface AppErrorState {
  code?: string;
  message: string;
}

function resolveLocalizedErrorMessage(err: AppErrorState, t: Translations): string {
  const code = (err.code ?? '').toUpperCase();
  const msg = err.message ?? '';
  if (
    code === 'HIGH_DEMAND' ||
    code === 'MODEL_UNAVAILABLE' ||
    /high demand|spikes in demand|overloaded|try again later|temporarily unavailable|no longer available|please update your code|models\/gemini-|interactions api|503/i.test(
      msg
    )
  ) {
    return t.errorHighDemand;
  }
  if (code === 'RATE_LIMIT' || /rate limit|quota|too many requests|429/i.test(msg)) {
    return t.errorRateLimit;
  }
  if (
    code === 'INVALID_API_KEY' ||
    code === 'MISSING_API_KEY' ||
    /api key not valid|invalid api key/i.test(msg)
  ) {
    return t.serviceUnavailableError;
  }
  if (code === 'EMPTY_RESPONSE') {
    return t.errorEmptyResponse;
  }
  if (code === 'IMAGE_PROCESS_ERROR') {
    return t.imageProcessError;
  }
  if (code === 'SERVER_CONNECT_ERROR' || code === 'INTERNAL_ERROR' || code === 'GEMINI_ERROR') {
    return t.serverConnectError;
  }
  return msg || t.serverConnectError;
}

export function App() {
  const [language, setLanguage] = useState<Language>(() => loadLanguage());
  const [dbStats, setDbStats] = useState<DatabaseStats | null>(null);

  const [image, setImage] = useState<PreparedImage | null>(null);
  const [secondaryImage, setSecondaryImage] = useState<PreparedImage | null>(null);
  const [manualLocation, setManualLocation] = useState<ManualLocation | null>(null);
  const [userHint, setUserHint] = useState('');
  const [lastAnalyzedHint, setLastAnalyzedHint] = useState('');
  const [useExifHints, setUseExifHints] = useState(true);
  const [lastAnalyzedExif, setLastAnalyzedExif] = useState(true);
  const [lastAnalyzedLocationKey, setLastAnalyzedLocationKey] = useState('');
  const [lastAnalyzedSecondaryKey, setLastAnalyzedSecondaryKey] = useState('');

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorState, setErrorState] = useState<AppErrorState | null>(null);
  const [result, setResult] = useState<FallaIdentification | null>(null);
  const [activeExample, setActiveExample] = useState<ExampleFalla | null>(null);
  const [viewingHistory, setViewingHistory] = useState(false);
  const [rejectedCandidates, setRejectedCandidates] = useState<RejectedCandidate[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const resultAnchorRef = useRef<HTMLDivElement>(null);
  const translationCacheRef = useRef<Map<string, FallaIdentification>>(new Map());
  const latestLangRequestRef = useRef<number>(0);

  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [databaseOpen, setDatabaseOpen] = useState(false);

  const t = getTranslations(language);

  useEffect(() => {
    const langMeta = LANGUAGE_OPTIONS.find((opt) => opt.code === language);
    document.documentElement.lang = langMeta?.htmlLang ?? 'es';
    document.title = t.pageTitle;
  }, [language, t.pageTitle]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!result) return;
    if (typeof window !== 'undefined' && window.innerWidth <= 920) {
      window.requestAnimationFrame(() => {
        resultAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }, [result?.analyzedAt, activeExample?.id]);

  useEffect(() => {
    let active = true;
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ServerConfigResponse | null) => {
        if (!active || !data) return;
        setDbStats(data.database);
      })
      .catch(() => {
        // Backend might still be waking up on free tier
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLanguageChange = (nextLang: Language) => {
    setLanguage(nextLang);
    saveLanguage(nextLang);
    if (activeExample) {
      setResult(getExampleResult(activeExample, nextLang));
      return;
    }
    if (!result) return;

    const cacheKey = `${result.analyzedAt}:${nextLang}`;
    const cached = translationCacheRef.current.get(cacheKey);
    if (cached) {
      setResult(cached);
      return;
    }

    const reqId = ++latestLangRequestRef.current;
    const sourceResult = result;

    fetch('/api/translate-result', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetLanguage: nextLang,
        result: sourceResult,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { translated?: Record<string, unknown> } | null) => {
        if (latestLangRequestRef.current !== reqId) return;
        const tr = data?.translated;
        if (!tr || typeof tr !== 'object') return;

        const candMap = new Map<string, Record<string, unknown>>();
        if (Array.isArray(tr.candidates)) {
          for (const c of tr.candidates as Array<Record<string, unknown>>) {
            if (typeof c?.id === 'string') candMap.set(c.id, c);
          }
        }
        const altReasons = Array.isArray(tr.alternativesReasons)
          ? (tr.alternativesReasons as unknown[])
          : [];

        setResult((prev) => {
          if (!prev || prev.analyzedAt !== sourceResult.analyzedAt) return prev;
          const updated: FallaIdentification = {
            ...prev,
            nonFallaReason:
              typeof tr.nonFallaReason === 'string' ? tr.nonFallaReason : prev.nonFallaReason,
            summary: typeof tr.summary === 'string' ? tr.summary : prev.summary,
            uncertainNotice:
              typeof tr.uncertainNotice === 'string' ? tr.uncertainNotice : prev.uncertainNotice,
            section: typeof tr.section === 'string' ? tr.section : prev.section,
            award: typeof tr.award === 'string' ? tr.award : prev.award,
            visualClues:
              Array.isArray(tr.visualClues) && tr.visualClues.every((x) => typeof x === 'string')
                ? (tr.visualClues as string[])
                : prev.visualClues,
            alternatives: prev.alternatives.map((alt, idx) => ({
              ...alt,
              reason: typeof altReasons[idx] === 'string' ? (altReasons[idx] as string) : alt.reason,
            })),
            visualCandidates: prev.visualCandidates?.map((cand) => {
              const tc = candMap.get(cand.id);
              if (!tc) return cand;
              return {
                ...cand,
                summary: typeof tc.summary === 'string' ? tc.summary : cand.summary,
                section: typeof tc.section === 'string' ? tc.section : cand.section,
                award: typeof tc.award === 'string' ? tc.award : cand.award,
                visualMatchReason:
                  typeof tc.visualMatchReason === 'string'
                    ? tc.visualMatchReason
                    : cand.visualMatchReason,
                visualClues:
                  Array.isArray(tc.visualClues) && tc.visualClues.every((x) => typeof x === 'string')
                    ? (tc.visualClues as string[])
                    : cand.visualClues,
              };
            }),
          };
          translationCacheRef.current.set(cacheKey, updated);
          return updated;
        });
      })
      .catch(() => {
        // Keep current text silently if offline/rate-limited
      });
  };

  const handleFileSelected = useCallback(
    async (file: File) => {
      setErrorState(null);
      setActiveExample(null);
      setViewingHistory(false);
      setResult(null);
      setSecondaryImage(null);
      setManualLocation(null);
      setUserHint('');
      setLastAnalyzedHint('');
      setRejectedCandidates([]);
      try {
        const prepared = await prepareImageFile(file);
        setImage(prepared);
      } catch (err) {
        setErrorState({
          code: 'IMAGE_PROCESS_ERROR',
          message: err instanceof Error ? err.message : t.imageProcessError,
        });
      }
    },
    [t.imageProcessError]
  );

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (historyOpen || databaseOpen || isAnalyzing) return;
      // Don't hijack paste inside an open modal (e.g., About feedback dialog)
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl?.closest('.about-modal')) return;

      const clipboard = event.clipboardData;
      if (!clipboard) return;

      let imageFile: File | null = null;
      if (clipboard.items) {
        for (const item of Array.from(clipboard.items)) {
          if (item.type.startsWith('image/')) {
            const candidate = item.getAsFile();
            if (candidate) {
              imageFile = candidate;
              break;
            }
          }
        }
      }
      if (!imageFile && clipboard.files) {
        for (const file of Array.from(clipboard.files)) {
          if (file.type.startsWith('image/')) {
            imageFile = file;
            break;
          }
        }
      }

      if (imageFile) {
        event.preventDefault();
        void handleFileSelected(imageFile);
      }
    };
    document.addEventListener('paste', onPaste, true);
    return () => document.removeEventListener('paste', onPaste, true);
  }, [handleFileSelected, historyOpen, databaseOpen, isAnalyzing]);

  const runAnalyze = async (
    skipLocalMatch = false,
    extraRejected?: RejectedCandidate[]
  ) => {
    if (!image || activeExample || viewingHistory || !image.base64) return;
    setErrorState(null);
    setIsAnalyzing(true);

    const effectiveRejected = extraRejected ?? [];

    try {
      const response = await fetch('/api/identify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: image.base64,
          lensImageBase64: image.lensBase64,
          mimeType: image.mimeType,
          secondaryImageBase64: secondaryImage?.base64,
          secondaryMimeType: secondaryImage?.mimeType,
          language,
          useSearchGrounding: true,
          useSerpApiLens: true,
          skipLocalMatch,
          userHint: userHint.trim() || undefined,
          exifHints:
            manualLocation
              ? {
                  ...(useExifHints && image.exif ? image.exif : {}),
                  latitude: manualLocation.lat,
                  longitude: manualLocation.lng,
                }
              : useExifHints && image.exif
                ? image.exif
                : undefined,
          visualSignature: image.visualSignature,
          rejectedCandidates: effectiveRejected.length > 0 ? effectiveRejected : undefined,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as
        | FallaIdentification
        | { error?: string; code?: string };

      if (!response.ok) {
        const errCode = 'code' in payload ? payload.code : undefined;
        const errMsg =
          'error' in payload && payload.error
            ? payload.error
            : `${t.serverConnectError} (HTTP ${response.status})`;
        setErrorState({ code: errCode, message: errMsg });
        return;
      }

      const identified = payload as FallaIdentification;
      translationCacheRef.current.clear();
      translationCacheRef.current.set(`${identified.analyzedAt}:${language}`, identified);
      setResult(identified);
      setLastAnalyzedHint(userHint.trim());
      setLastAnalyzedExif(useExifHints);
      setLastAnalyzedLocationKey(manualLocation?.commission ?? '');
      setLastAnalyzedSecondaryKey(secondaryImage ? `${secondaryImage.fileName}:${secondaryImage.base64.length}` : '');

      const newEntry: HistoryEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: identified.analyzedAt,
        fileName: image.fileName,
        thumbDataUrl: image.thumbDataUrl,
        result: identified,
      };
      setHistory((prev) => {
        const next = [newEntry, ...prev].slice(0, 20);
        saveHistory(next);
        return next;
      });
    } catch (err) {
      setErrorState({
        code: 'SERVER_CONNECT_ERROR',
        message: err instanceof Error ? err.message : t.serverConnectError,
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleClearImage = () => {
    setImage(null);
    setSecondaryImage(null);
    setManualLocation(null);
    setResult(null);
    setActiveExample(null);
    setViewingHistory(false);
    setUserHint('');
    setLastAnalyzedHint('');
    setLastAnalyzedLocationKey('');
    setLastAnalyzedSecondaryKey('');
    setRejectedCandidates([]);
    setErrorState(null);
  };

  const handleConfirmCandidate = (candidate: VisualCandidate) => {
    const initialPhoto: GalleryPhoto = {
      imageUrl: candidate.referenceImageUrl,
      fullImageUrl: candidate.referenceImageUrl,
      pageUrl: candidate.referencePageUrl ?? null,
      title: [candidate.commission, candidate.year].filter(Boolean).join(' · ') || null,
      sourceLabel: candidate.referenceSourceLabel ?? null,
    };

    // Start ONLY with already visually-verified photos (never unverified thumbnails!)
    const preVerifiedPhotos: GalleryPhoto[] = [];
    const seenPre = new Set<string>();
    for (const p of [initialPhoto, ...(candidate.verifiedGallery ?? [])]) {
      if (p.imageUrl && !seenPre.has(p.imageUrl)) {
        seenPre.add(p.imageUrl);
        preVerifiedPhotos.push(p);
      }
    }

    // Collect related pages from the current result to scrape & visually verify photos from them
    const relatedPages: Array<{
      url: string;
      title?: string | null;
      thumbnail?: string | null;
      source?: string | null;
    }> = [];
    const seenPageUrls = new Set<string>();

    if (result) {
      for (const m of result.lensMatches ?? []) {
        if (!seenPageUrls.has(m.link)) {
          seenPageUrls.add(m.link);
          relatedPages.push({
            url: m.link,
            title: m.title,
            thumbnail: m.thumbnail ?? null,
            source: m.source ?? null,
          });
        }
      }
      for (const s of result.sources) {
        if (!seenPageUrls.has(s.url)) {
          seenPageUrls.add(s.url);
          relatedPages.push({ url: s.url, title: s.title });
        }
      }
    }

    const confirmedAnalyzedAt = result?.analyzedAt ?? '';
    translationCacheRef.current.clear();

    setResult((prev) => {
      if (!prev) return prev;
      const normKey = (s: string | null | undefined) =>
        (s ?? '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, ' ')
          .trim();
      const sameComm =
        !candidate.commission ||
        !prev.commission ||
        normKey(candidate.commission) === normKey(prev.commission);
      const sameYear = !candidate.year || !prev.year || candidate.year === prev.year;
      const isSameFalla = sameComm && sameYear;

      const updated: FallaIdentification = {
        ...prev,
        year: candidate.year ?? (isSameFalla ? prev.year : null),
        yearRange: candidate.yearRange ?? (isSameFalla ? prev.yearRange : null),
        artist: candidate.artist ?? (isSameFalla ? prev.artist : null),
        commission: candidate.commission ?? (isSameFalla ? prev.commission : null),
        commissionNumber: candidate.commissionNumber ?? (sameComm ? prev.commissionNumber : null),
        motto: candidate.motto ?? (isSameFalla ? prev.motto : null),
        category: candidate.category,
        section: candidate.section ?? (isSameFalla ? prev.section : null),
        award: candidate.award ?? (isSameFalla ? prev.award : null),
        neighborhood: candidate.neighborhood ?? (isSameFalla ? prev.neighborhood : null),
        catalogCrossCheck: isSameFalla ? prev.catalogCrossCheck : null,
        summary: candidate.summary || prev.summary,
        visualClues: candidate.visualClues.length > 0 ? candidate.visualClues : prev.visualClues,
        fieldCertainty: candidate.fieldCertainty,
        confidence: 'alta',
        confidenceScore: Math.max(prev.confidenceScore, candidate.visualMatchScore, 90),
        uncertainNotice: null,
        requiresVisualConfirmation: false,
        confirmedGallery: preVerifiedPhotos,
      };
      setHistory((hist) => {
        if (hist.length === 0) return hist;
        const next = [{ ...hist[0], result: updated }, ...hist.slice(1)];
        saveHistory(next);
        return next;
      });
      return updated;
    });

    // Record anti-troll server-verified community confirmation (grows cloud catalog organically!)
    if (image && candidate.commission && candidate.referenceImageUrl) {
      fetch('/api/confirm-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          year: candidate.year,
          artist: candidate.artist,
          commission: candidate.commission,
          motto: candidate.motto,
          category: candidate.category,
          section: candidate.section,
          award: candidate.award,
          neighborhood: candidate.neighborhood,
          summary: candidate.summary,
          referenceImageUrl: candidate.referenceImageUrl,
          referencePageUrl: candidate.referencePageUrl ?? null,
          visualSignature: image.visualSignature,
          userImageBase64: image.lensBase64 || image.base64,
          userMimeType: image.mimeType,
          language,
        }),
      }).catch(() => {
        // Silent background community learning
      });
    }

    // Fetch & visually filter additional full-size photos of THIS exact falla
    setGalleryLoading(true);
    fetch('/api/falla-gallery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commission: candidate.commission,
        year: candidate.year,
        motto: candidate.motto,
        artist: candidate.artist,
        seedImageUrl: candidate.referenceImageUrl,
        seedPageUrl: candidate.referencePageUrl ?? null,
        seedSourceLabel: candidate.referenceSourceLabel ?? null,
        userImageBase64: image?.lensBase64 || image?.base64 || null,
        userMimeType: image?.mimeType || 'image/jpeg',
        preVerifiedPhotos,
        relatedPages,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { photos?: GalleryPhoto[] } | null) => {
        const fetched = Array.isArray(data?.photos) ? data.photos : [];
        if (fetched.length === 0) return;
        setResult((prev) => {
          if (!prev || (confirmedAnalyzedAt && prev.analyzedAt !== confirmedAnalyzedAt)) {
            return prev;
          }
          const updated = { ...prev, confirmedGallery: fetched };
          setHistory((hist) => {
            if (hist.length === 0 || hist[0].result.analyzedAt !== prev.analyzedAt) return hist;
            const next = [{ ...hist[0], result: updated }, ...hist.slice(1)];
            saveHistory(next);
            return next;
          });
          return updated;
        });
      })
      .catch(() => {
        // Keep pre-verified gallery photos on transient error
      })
      .finally(() => {
        setGalleryLoading(false);
      });
  };

  const handleRejectCandidate = (candidate: VisualCandidate) => {
    if (!image || activeExample || viewingHistory) return;
    fetch('/api/reject-match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        year: candidate.year,
        commission: candidate.commission,
        motto: candidate.motto,
        referenceImageUrl: candidate.referenceImageUrl,
        visualSignature: image.visualSignature,
      }),
    }).catch(() => {
      // Silent background anti-troll rejection persistence
    });
  };

  const handleRejectGalleryPhoto = (photo: GalleryPhoto) => {
    if (!result || activeExample) return;
    const targetCommission = result.commission;
    const targetYear = result.year;

    // 1. Immediately remove the flagged photo from the gallery in UI & local history
    setResult((prev) => {
      if (!prev) return prev;
      const nextGallery = (prev.confirmedGallery ?? []).filter(
        (p) => p.imageUrl !== photo.imageUrl && p.fullImageUrl !== photo.imageUrl
      );
      const updated: FallaIdentification = { ...prev, confirmedGallery: nextGallery };
      setHistory((hist) => {
        const next = hist.map((entry) =>
          entry.result.analyzedAt === prev.analyzedAt ? { ...entry, result: updated } : entry
        );
        saveHistory(next);
        return next;
      });
      return updated;
    });

    setToastMessage(t.galleryPhotoRemovedToast);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2600);

    // 2. Persist rejection to SQLite + Turso (anti-troll: hidden immediately for this user, globally at >=2 voters)
    const urlsToFlag = [photo.imageUrl];
    if (photo.fullImageUrl && photo.fullImageUrl !== photo.imageUrl) {
      urlsToFlag.push(photo.fullImageUrl);
    }
    for (const url of urlsToFlag) {
      fetch('/api/reject-gallery-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commission: targetCommission,
          year: targetYear,
          imageUrl: url,
        }),
      }).catch(() => {
        // Silent background Turso persistence
      });
    }
  };

  const handleKeepSearching = (newlyRejected: RejectedCandidate[]) => {
    const merged = [...rejectedCandidates, ...newlyRejected].slice(0, 12);
    setRejectedCandidates(merged);
    void runAnalyze(true, merged);
  };

  const handleSelectExample = (example: ExampleFalla) => {
    const proxiedUrl = `/api/image-proxy?url=${encodeURIComponent(example.photoUrl)}`;
    setErrorState(null);
    setActiveExample(example);
    setViewingHistory(false);
    setRejectedCandidates([]);
    setUserHint('');
    setLastAnalyzedHint('');
    setImage({
      fileName: `${example.id}.jpg`,
      mimeType: 'image/jpeg',
      base64: '',
      lensBase64: '',
      previewUrl: proxiedUrl,
      thumbDataUrl: proxiedUrl,
      width: 500,
      height: 375,
      exif: null,
      visualSignature: { dHash: '0000000000000000', colorVec: new Array(192).fill(0) },
    });
    setResult(getExampleResult(example, language));
  };

  const handleSelectHistory = (entry: HistoryEntry) => {
    setErrorState(null);
    setActiveExample(null);
    setViewingHistory(true);
    setRejectedCandidates([]);
    setUserHint('');
    setLastAnalyzedHint('');
    setImage({
      fileName: entry.fileName,
      mimeType: 'image/jpeg',
      base64: '',
      lensBase64: '',
      previewUrl: entry.thumbDataUrl,
      thumbDataUrl: entry.thumbDataUrl,
      width: 280,
      height: 280,
      exif: null,
      visualSignature: { dHash: '0000000000000000', colorVec: new Array(192).fill(0) },
    });
    setResult(entry.result);
  };

  const handleDeleteHistory = (id: string) => {
    setHistory((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveHistory(next);
      return next;
    });
  };

  const handleClearHistory = () => {
    setHistory([]);
    saveHistory([]);
  };

  const isVisualVerificationActive = Boolean(
    !activeExample &&
      !viewingHistory &&
      image &&
      result?.isFalla &&
      result.requiresVisualConfirmation &&
      (result.visualCandidates?.length ?? 0) > 0
  );
  const showSplitLayout = Boolean(image && result && !isVisualVerificationActive);
  const showUploadPanel = Boolean((!result || image) && !isVisualVerificationActive);

  return (
    <div className="app-shell">
      <Header
        t={t}
        language={language}
        onLanguageChange={handleLanguageChange}
        historyCount={history.length}
        onResetHome={handleClearImage}
        onOpenDatabase={() => setDatabaseOpen(true)}
        onOpenHistory={() => setHistoryOpen(true)}
      />

      <main className="container main-content">
        {!result && !image && (
          <section className="hero">
            <h1 className="hero-title">{t.heroTitle}</h1>
            <p className="hero-description">{t.heroDescription}</p>
          </section>
        )}

        {errorState && (
          <div className="notice-banner error" role="alert">
            <AlertTriangle size={17} className="notice-icon" />
            <div className="notice-body">
              <p>{resolveLocalizedErrorMessage(errorState, t)}</p>
            </div>
            {image && !activeExample && !viewingHistory && !isAnalyzing && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void runAnalyze(false, rejectedCandidates)}
              >
                <RefreshCw size={14} />
                {t.retryButton}
              </button>
            )}
          </div>
        )}

        <div className={`workspace ${showSplitLayout ? 'split' : 'single'}`}>
          {showUploadPanel && (
            <div className={showSplitLayout ? 'workspace-left' : 'workspace-center'}>
              <UploadZone
                t={t}
                language={language}
                image={image}
                secondaryImage={secondaryImage}
                onSecondaryFileSelected={(file) => {
                  void prepareImageFile(file)
                    .then((prep) => setSecondaryImage(prep))
                    .catch(() => undefined);
                }}
                onClearSecondaryImage={() => setSecondaryImage(null)}
                onUpdateImage={(next) => {
                  setImage(next);
                  setResult(null);
                  setRejectedCandidates([]);
                }}
                hasResult={Boolean(result)}
                isExample={Boolean(activeExample)}
                isHistoryView={viewingHistory}
                canReanalyzeWithChanges={
                  !activeExample &&
                  !viewingHistory &&
                  (userHint.trim() !== lastAnalyzedHint ||
                    useExifHints !== lastAnalyzedExif ||
                    (manualLocation?.commission ?? '') !== lastAnalyzedLocationKey ||
                    (secondaryImage ? `${secondaryImage.fileName}:${secondaryImage.base64.length}` : '') !==
                      lastAnalyzedSecondaryKey)
                }
                userHint={userHint}
                onUserHintChange={setUserHint}
                useExifHints={useExifHints}
                onUseExifHintsChange={setUseExifHints}
                isAnalyzing={isAnalyzing}
                onFileSelected={handleFileSelected}
                onClearImage={handleClearImage}
                onAnalyze={() => void runAnalyze(false)}
                examples={EXAMPLE_FALLAS}
                onSelectExample={handleSelectExample}
              />
            </div>
          )}

          {result && (
            <div
              ref={resultAnchorRef}
              className={showSplitLayout ? 'workspace-right' : 'workspace-center-wide'}
            >
              <ResultCard
                t={t}
                language={language}
                result={result}
                image={image}
                isExample={Boolean(activeExample)}
                isHistoryView={viewingHistory}
                isAnalyzing={isAnalyzing}
                galleryLoading={galleryLoading}
                userHint={userHint}
                onUserHintChange={setUserHint}
                manualLocation={manualLocation}
                onManualLocationChange={setManualLocation}
                onNewAnalysis={handleClearImage}
                onForceAiReanalyze={() => void runAnalyze(true, rejectedCandidates)}
                onConfirmCandidate={handleConfirmCandidate}
                onRejectCandidate={handleRejectCandidate}
                onRejectGalleryPhoto={handleRejectGalleryPhoto}
                onKeepSearching={handleKeepSearching}
              />
            </div>
          )}
        </div>
      </main>

      {toastMessage && (
        <div className="toast-pill" role="status" aria-live="polite">
          <CheckCircle2 size={15} />
          <span>{toastMessage}</span>
        </div>
      )}

      <DatabaseDrawer
        open={databaseOpen}
        t={t}
        language={language}
        stats={dbStats}
        onStatsChange={setDbStats}
        onClose={() => setDatabaseOpen(false)}
      />

      <HistoryPanel
        open={historyOpen}
        t={t}
        entries={history}
        onClose={() => setHistoryOpen(false)}
        onSelect={handleSelectHistory}
        onDelete={handleDeleteHistory}
        onClearAll={handleClearHistory}
      />

      <AboutBadge t={t} language={language} />
    </div>
  );
}

export default App;
