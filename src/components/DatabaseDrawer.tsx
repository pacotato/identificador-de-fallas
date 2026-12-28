import { useEffect, useState } from 'react';
import {
  Database,
  Download,
  ExternalLink,
  History,
  Image as ImageIcon,
  Landmark,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ArchivedFalla,
  DatabaseStats,
  HistoricalFallaRecord,
  IndexingProgress,
  OfficialFallaRecord,
  ReferenceImageRecord,
} from '../types';
import type { Translations } from '../i18n';

interface DatabaseDrawerProps {
  open: boolean;
  t: Translations;
  stats: DatabaseStats | null;
  onStatsChange: (stats: DatabaseStats) => void;
  onClose: () => void;
}

export function DatabaseDrawer({
  open,
  t,
  stats,
  onStatsChange,
  onClose,
}: DatabaseDrawerProps) {
  const [tab, setTab] = useState<'references' | 'catalog' | 'archive'>('references');
  const [query, setQuery] = useState('');
  const [references, setReferences] = useState<ReferenceImageRecord[]>([]);
  const [catalog, setCatalog] = useState<OfficialFallaRecord[]>([]);
  const [historical, setHistorical] = useState<HistoricalFallaRecord[]>([]);
  const [archive, setArchive] = useState<ArchivedFalla[]>([]);
  const [indexing, setIndexing] = useState<IndexingProgress | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTabData = async (currentTab = tab, currentQuery = query) => {
    setLoading(true);
    setError(null);
    try {
      const url =
        currentTab === 'references'
          ? `/api/database/references?q=${encodeURIComponent(currentQuery)}&limit=50`
          : currentTab === 'catalog'
            ? `/api/database/catalog?q=${encodeURIComponent(currentQuery)}&limit=40`
            : '/api/database/archive';

      const res = await fetch(url);
      const data = await res.json();
      if (currentTab === 'references') {
        setReferences(Array.isArray(data.records) ? data.records : []);
      } else if (currentTab === 'catalog') {
        setCatalog(Array.isArray(data.records) ? data.records : []);
        setHistorical(Array.isArray(data.historical) ? data.historical : []);
      } else {
        setArchive(Array.isArray(data.entries) ? data.entries : []);
      }
      if (data.stats) onStatsChange(data.stats);
      if (data.indexing) setIndexing(data.indexing);
    } catch {
      setError('No se pudo cargar la base de datos local.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadTabData(tab, query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab, query]);

  const handleSyncAll = async () => {
    setSyncing(true);
    setError(null);
    try {
      const res = await fetch('/api/database/sync', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al sincronizar catálogos.');
      if (data.stats) onStatsChange(data.stats);
      await loadTabData(tab, query);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al sincronizar.');
    } finally {
      setSyncing(false);
    }
  };

  const handleIndexSource = async (
    endpoint:
      | '/api/database/index-wikimedia'
      | '/api/database/index-flickr'
      | '/api/database/index-bocetos',
    limit: number
  ) => {
    setError(null);
    const source = endpoint.includes('wikimedia')
      ? 'wikimedia'
      : endpoint.includes('flickr')
        ? 'flickr'
        : 'valencia_boceto';

    setIndexing({
      running: true,
      source,
      processed: 0,
      total: limit,
      added: 0,
      lastMessage: 'Descargando e indexando firmas visuales…',
    });

    const pollId = window.setInterval(async () => {
      try {
        const res = await fetch('/api/database/indexing-status');
        const data = await res.json();
        if (data.indexing) setIndexing(data.indexing);
        if (data.stats) onStatsChange(data.stats);
      } catch {
        // ignore transient poll error
      }
    }, 1500);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo completar la indexación.');
      if (data.stats) onStatsChange(data.stats);
      if (data.indexing) setIndexing(data.indexing);
      await loadTabData('references', query);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error durante la indexación.');
      setIndexing((prev) => (prev ? { ...prev, running: false } : null));
    } finally {
      window.clearInterval(pollId);
    }
  };

  const handleDeleteArchive = async (id: number) => {
    try {
      const res = await fetch(`/api/database/archive/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok) {
        setArchive((prev) => prev.filter((item) => item.id !== id));
        if (data.stats) onStatsChange(data.stats);
      }
    } catch {
      // ignore
    }
  };

  if (!open) return null;

  const isIndexing = Boolean(indexing?.running);
  const bocetosDone = Boolean(
    stats && stats.officialCount > 0 && stats.referenceBocetos >= stats.officialCount
  );

  return (
    <div className="overlay-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <aside className="drawer drawer-wide" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="inline-icon-label">
            <Database size={18} />
            <h2>{t.dbTitle}</h2>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="db-stats-strip">
          <div className="db-stat-box">
            <strong>{stats?.referenceTotal ?? 0}</strong>
            <span>Imágenes visuales</span>
          </div>
          <div className="db-stat-box">
            <strong>{(stats?.officialCount ?? 0) + (stats?.historicalCount ?? 0)}</strong>
            <span>Fichas (Open Data + Hist.)</span>
          </div>
          <div className="db-stat-box">
            <strong>{stats?.archivedCount ?? 0}</strong>
            <span>{t.dbTabArchive}</span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleSyncAll}
            disabled={syncing || isIndexing}
          >
            <RefreshCw size={14} className={syncing ? 'spin' : ''} />
            {syncing ? t.dbSyncing : t.dbSyncButton}
          </button>
        </div>

        <div className="drawer-tabs drawer-tabs-3">
          <button
            type="button"
            className={`drawer-tab ${tab === 'references' ? 'active' : ''}`}
            onClick={() => setTab('references')}
          >
            {t.dbTabReferences} ({stats?.referenceTotal ?? 0})
          </button>
          <button
            type="button"
            className={`drawer-tab ${tab === 'catalog' ? 'active' : ''}`}
            onClick={() => setTab('catalog')}
          >
            {t.dbTabCatalog} ({(stats?.officialCount ?? 0) + (stats?.historicalCount ?? 0)})
          </button>
          <button
            type="button"
            className={`drawer-tab ${tab === 'archive' ? 'active' : ''}`}
            onClick={() => setTab('archive')}
          >
            {t.dbTabArchive} ({stats?.archivedCount ?? 0})
          </button>
        </div>

        <div className="drawer-body">
          {error && <div className="db-error">{error}</div>}

          {tab === 'references' && (
            <>
              <div className="indexer-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void handleIndexSource('/api/database/index-wikimedia', 120)}
                  disabled={isIndexing}
                >
                  {isIndexing && indexing?.source === 'wikimedia' ? (
                    <Loader2 size={14} className="spin" />
                  ) : (
                    <Download size={14} />
                  )}
                  Wikimedia (+120) · {stats?.referenceWikimedia ?? 0}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleIndexSource('/api/database/index-flickr', 150)}
                  disabled={isIndexing}
                >
                  {isIndexing && indexing?.source === 'flickr' ? (
                    <Loader2 size={14} className="spin" />
                  ) : (
                    <Download size={14} />
                  )}
                  Flickr Fallas (+150) · {stats?.referenceFlickr ?? 0}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleIndexSource('/api/database/index-bocetos', 200)}
                  disabled={isIndexing || bocetosDone}
                >
                  {isIndexing && indexing?.source === 'valencia_boceto' ? (
                    <Loader2 size={14} className="spin" />
                  ) : (
                    <Download size={14} />
                  )}
                  {bocetosDone
                    ? `Bocetos València (${stats?.referenceBocetos}/${stats?.officialCount} ✓)`
                    : `Bocetos València (${stats?.referenceBocetos ?? 0}/${stats?.officialCount ?? 0})`}
                </button>
              </div>

              {indexing?.lastMessage && (
                <div className="indexing-banner">
                  {isIndexing && <Loader2 size={14} className="spin" />}
                  <span>
                    {indexing.lastMessage}
                    {isIndexing && indexing.total > 0
                      ? ` (${indexing.processed}/${indexing.total})`
                      : ''}
                  </span>
                </div>
              )}

              <div className="search-box">
                <Search size={15} />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.dbReferencesSearchPlaceholder}
                />
              </div>

              {loading ? (
                <p className="muted-center">Cargando banco de imágenes…</p>
              ) : references.length === 0 ? (
                <div className="empty-history">
                  <ImageIcon size={26} strokeWidth={1.6} />
                  <p>{t.dbReferencesEmpty}</p>
                </div>
              ) : (
                <ul className="history-list">
                  {references.map((ref) => (
                    <li key={ref.id} className="history-item">
                      <div className="history-item-main static-row">
                        <img
                          src={ref.thumbUrl}
                          alt={ref.title}
                          className="history-thumb"
                          loading="lazy"
                        />
                        <div className="history-meta">
                          <div className="history-top-row">
                            <span className="history-year">{ref.year ?? '—'}</span>
                            <span className="mini-tag">
                              {ref.source === 'wikimedia'
                                ? 'Wikimedia'
                                : ref.source === 'flickr'
                                  ? 'Flickr'
                                  : 'Boceto València'}
                            </span>
                          </div>
                          <strong className="history-commission">
                            {ref.commission ?? ref.title}
                          </strong>
                          <span className="history-artist">{ref.artist ?? ref.title}</span>
                          <a
                            href={ref.pageUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="boceto-link"
                          >
                            Ver fuente <ExternalLink size={11} />
                          </a>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {tab === 'catalog' && (
            <>
              <div className="search-box">
                <Search size={15} />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.dbCatalogSearchPlaceholder}
                />
              </div>

              {loading ? (
                <p className="muted-center">Cargando catálogo…</p>
              ) : catalog.length === 0 && historical.length === 0 ? (
                <div className="empty-history">
                  <Landmark size={26} strokeWidth={1.6} />
                  <p>{t.dbCatalogEmpty}</p>
                </div>
              ) : (
                <>
                  {historical.length > 0 && (
                    <div className="catalog-group">
                      <div className="catalog-group-title">
                        <History size={14} />
                        <span>Histórico Wikipedia (1887–2026) · {stats?.historicalCount ?? 0}</span>
                      </div>
                      <ul className="catalog-list">
                        {historical.slice(0, 20).map((h) => (
                          <li key={h.id} className="catalog-item">
                            <div className="catalog-item-top">
                              <strong>{h.commission}</strong>
                              <span className="catalog-tags">
                                <span className="mini-tag accent">{h.year}</span>
                                <span className="mini-tag">
                                  {h.category === 'infantil' ? 'Infantil' : 'Grande'}
                                </span>
                              </span>
                            </div>
                            <div className="catalog-item-details">
                              {h.artist && (
                                <span>
                                  Artista: <strong>{h.artist}</strong>
                                </span>
                              )}
                              {h.motto && (
                                <span>
                                  {' '}
                                  · Lema: <em>«{h.motto}»</em>
                                </span>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {catalog.length > 0 && (
                    <div className="catalog-group">
                      <div className="catalog-group-title">
                        <Landmark size={14} />
                        <span>
                          Open Data València ({stats?.officialYear ?? 'Oficial'}) ·{' '}
                          {stats?.officialCount ?? 0}
                        </span>
                      </div>
                      <ul className="catalog-list">
                        {catalog.map((rec) => (
                          <li key={rec.id} className="catalog-item">
                            <div className="catalog-item-top">
                              <strong>{rec.commission}</strong>
                              <span className="catalog-tags">
                                <span className="mini-tag">
                                  {rec.category === 'infantil' ? 'Infantil' : 'Grande'}
                                </span>
                                {rec.section && (
                                  <span className="mini-tag accent">Sec. {rec.section}</span>
                                )}
                                <span className="mini-tag mono">#{rec.censoId}</span>
                              </span>
                            </div>
                            <div className="catalog-item-details">
                              {rec.artist && (
                                <span>
                                  Artista: <strong>{rec.artist}</strong>
                                </span>
                              )}
                              {rec.motto && (
                                <span>
                                  {' '}
                                  · Lema: <em>«{rec.motto}»</em>
                                </span>
                              )}
                            </div>
                            {rec.bocetoUrl && (
                              <a
                                href={rec.bocetoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="boceto-link"
                              >
                                Ver boceto oficial {rec.year ?? ''} <ExternalLink size={11} />
                              </a>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {tab === 'archive' &&
            (loading ? (
              <p className="muted-center">Cargando archivo…</p>
            ) : archive.length === 0 ? (
              <div className="empty-history">
                <Database size={26} strokeWidth={1.6} />
                <p>{t.dbArchiveEmpty}</p>
              </div>
            ) : (
              <ul className="history-list">
                {archive.map((entry) => (
                  <li key={entry.id} className="history-item">
                    <div className="history-item-main static-row">
                      <img
                        src={entry.thumbDataUrl}
                        alt={entry.commission}
                        className="history-thumb"
                      />
                      <div className="history-meta">
                        <div className="history-top-row">
                          <span className="history-year">{entry.year ?? '—'}</span>
                          <span className="mini-tag">
                            {entry.category === 'infantil' ? 'Infantil' : 'Grande'}
                          </span>
                        </div>
                        <strong className="history-commission">{entry.commission}</strong>
                        <span className="history-artist">
                          {entry.artist ?? t.unconfirmed}
                          {entry.motto ? ` · «${entry.motto}»` : ''}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="history-delete-btn"
                      onClick={() => handleDeleteArchive(entry.id)}
                      aria-label="Eliminar"
                    >
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            ))}
        </div>
      </aside>
    </div>
  );
}
