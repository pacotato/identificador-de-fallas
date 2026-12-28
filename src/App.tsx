import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Settings } from 'lucide-react';
import { Header } from './components/Header';
import { UploadZone } from './components/UploadZone';
import { ResultCard } from './components/ResultCard';
import { HistoryPanel } from './components/HistoryPanel';
import { SettingsModal } from './components/SettingsModal';
import { DatabaseDrawer } from './components/DatabaseDrawer';
import { EXAMPLE_FALLAS, getExampleResult, type ExampleFalla } from './data/examples';
import { getTranslations } from './i18n';
import type {
  ClientSettings,
  DatabaseStats,
  FallaCategory,
  FallaIdentification,
  HistoryEntry,
  Language,
  PreparedImage,
  ServerConfigResponse,
} from './types';
import { prepareImageFile } from './utils/image';
import {
  loadHistory,
  loadLanguage,
  loadSettings,
  saveHistory,
  saveLanguage,
  saveSettings,
} from './utils/storage';

export function App() {
  const [language, setLanguage] = useState<Language>(() => loadLanguage());
  const [settings, setSettings] = useState<ClientSettings>(() => loadSettings());
  const [serverConfig, setServerConfig] = useState<ServerConfigResponse | null>(null);
  const [dbStats, setDbStats] = useState<DatabaseStats | null>(null);

  const [image, setImage] = useState<PreparedImage | null>(null);
  const [userHint, setUserHint] = useState('');
  const [lastAnalyzedHint, setLastAnalyzedHint] = useState('');
  const [useExifHints, setUseExifHints] = useState(settings.useExifHints);
  const [lastAnalyzedExif, setLastAnalyzedExif] = useState(settings.useExifHints);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FallaIdentification | null>(null);
  const [activeExample, setActiveExample] = useState<ExampleFalla | null>(null);

  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [databaseOpen, setDatabaseOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const t = getTranslations(language);

  useEffect(() => {
    document.documentElement.lang = language === 'va' ? 'ca-valencia' : 'es';
  }, [language]);

  useEffect(() => {
    let active = true;
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ServerConfigResponse | null) => {
        if (!active || !data) return;
        setServerConfig(data);
        setDbStats(data.database);
        setSettings((prev) => ({
          ...prev,
          geminiModel: prev.geminiModel || data.gemini.defaultModel,
        }));
      })
      .catch(() => {
        // Backend might still be starting up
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
    }
  };

  const handleSaveSettings = (next: ClientSettings) => {
    setSettings(next);
    setUseExifHints(next.useExifHints);
    saveSettings(next);
    setError(null);
  };

  const handleFileSelected = useCallback(async (file: File) => {
    setError(null);
    setActiveExample(null);
    setResult(null);
    setUserHint('');
    setLastAnalyzedHint('');
    try {
      const prepared = await prepareImageFile(file);
      setImage(prepared);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo procesar la imagen seleccionada.'
      );
    }
  }, []);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (settingsOpen || historyOpen || databaseOpen) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            void handleFileSelected(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFileSelected, settingsOpen, historyOpen, databaseOpen]);

  const activeKeyInBrowser = settings.geminiApiKey.trim();
  const activeKeyOnServer = Boolean(serverConfig?.gemini.configuredOnServer);
  const apiConfigured = Boolean(activeKeyInBrowser || activeKeyOnServer);

  const runAnalyze = async (skipLocalMatch = false) => {
    if (!image) return;
    setError(null);
    setActiveExample(null);
    setIsAnalyzing(true);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (activeKeyInBrowser) {
        headers['X-API-Key'] = activeKeyInBrowser;
      }
      if (settings.serpApiKey.trim()) {
        headers['X-SerpApi-Key'] = settings.serpApiKey.trim();
      }

      const response = await fetch('/api/identify', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          imageBase64: image.base64,
          lensImageBase64: image.lensBase64,
          mimeType: image.mimeType,
          language,
          model: settings.geminiModel,
          useSearchGrounding: settings.useSearchGrounding,
          useSerpApiLens: settings.useSerpApiLens,
          skipLocalMatch,
          userHint: userHint.trim() || undefined,
          exifHints: useExifHints && image.exif ? image.exif : undefined,
          visualSignature: image.visualSignature,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as
        | FallaIdentification
        | { error?: string; code?: string };

      if (!response.ok) {
        const errMsg =
          'error' in payload && payload.error
            ? payload.error
            : `Error al analizar la imagen (HTTP ${response.status})`;
        if ('code' in payload && payload.code === 'MISSING_API_KEY') {
          setSettingsOpen(true);
        }
        throw new Error(errMsg);
      }

      const identified = payload as FallaIdentification;
      setResult(identified);
      setLastAnalyzedHint(userHint.trim());
      setLastAnalyzedExif(useExifHints);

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
      setError(
        err instanceof Error ? err.message : 'Error inesperado al conectar con el servidor.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveToArchive = async (payload: {
    year: number | null;
    artist: string | null;
    commission: string;
    motto: string | null;
    category: FallaCategory;
    section: string | null;
  }) => {
    if (!image) return;
    const res = await fetch('/api/database/archive', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        thumbDataUrl: image.thumbDataUrl,
        visualSignature: image.visualSignature,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Error al guardar en la base de datos local.');
    }
    if (data.stats) setDbStats(data.stats);
  };

  const handleClearImage = () => {
    setImage(null);
    setResult(null);
    setActiveExample(null);
    setUserHint('');
    setError(null);
  };

  const handleSelectExample = (example: ExampleFalla) => {
    setImage(null);
    setError(null);
    setActiveExample(example);
    setResult(getExampleResult(example, language));
  };

  const handleSelectHistory = (entry: HistoryEntry) => {
    setError(null);
    setActiveExample(null);
    setImage({
      fileName: entry.fileName,
      mimeType: 'image/jpeg',
      base64: entry.thumbDataUrl.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, ''),
      lensBase64: entry.thumbDataUrl.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, ''),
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

  const showSplitLayout = Boolean(image && result);
  const dbTotalCount =
    (dbStats?.officialCount ?? 0) +
    (dbStats?.historicalCount ?? 0) +
    (dbStats?.archivedCount ?? 0) +
    (dbStats?.referenceTotal ?? 0);

  return (
    <div className="app-shell">
      <Header
        t={t}
        language={language}
        onLanguageChange={handleLanguageChange}
        apiConfigured={apiConfigured}
        activeProviderLabel="Gemini"
        dbTotalCount={dbTotalCount}
        historyCount={history.length}
        onOpenDatabase={() => setDatabaseOpen(true)}
        onOpenHistory={() => setHistoryOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="container main-content">
        {!result && (
          <section className="hero">
            <span className="hero-eyebrow">{t.heroEyebrow}</span>
            <h1 className="hero-title">{t.heroTitle}</h1>
            <p className="hero-description">{t.heroDescription}</p>
          </section>
        )}

        {!apiConfigured && serverConfig !== null && (
          <div className="notice-banner warning">
            <AlertTriangle size={18} className="notice-icon" />
            <div className="notice-body">
              <strong>{t.missingKeyBannerTitle}</strong>
              <p>{t.missingKeyBannerBody}</p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings size={14} />
              {t.openSettings}
            </button>
          </div>
        )}

        {error && (
          <div className="notice-banner error" role="alert">
            <AlertTriangle size={18} className="notice-icon" />
            <div className="notice-body">
              <p>{error}</p>
            </div>
          </div>
        )}

        <div className={`workspace ${showSplitLayout ? 'split' : 'single'}`}>
          {(!result || image) && (
            <div className={showSplitLayout ? 'workspace-left' : 'workspace-center'}>
              <UploadZone
                t={t}
                image={image}
                hasResult={Boolean(result)}
                canReanalyzeWithChanges={
                  userHint.trim() !== lastAnalyzedHint || useExifHints !== lastAnalyzedExif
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
            <div className={showSplitLayout ? 'workspace-right' : 'workspace-center-wide'}>
              <ResultCard
                t={t}
                result={result}
                image={image}
                isExample={Boolean(activeExample)}
                isAnalyzing={isAnalyzing}
                onNewAnalysis={handleClearImage}
                onForceAiReanalyze={() => void runAnalyze(true)}
                onSaveToArchive={handleSaveToArchive}
              />
            </div>
          )}
        </div>
      </main>

      <DatabaseDrawer
        open={databaseOpen}
        t={t}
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

      {settingsOpen && (
        <SettingsModal
          open={settingsOpen}
          t={t}
          settings={settings}
          serverConfig={serverConfig}
          onSave={handleSaveSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
