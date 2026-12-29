import { useEffect, useState } from 'react';
import {
  Database,
  ExternalLink,
  History,
  Image as ImageIcon,
  Landmark,
  Search,
  X,
} from 'lucide-react';
import type {
  DatabaseStats,
  HistoricalFallaRecord,
  Language,
  OfficialFallaRecord,
  ReferenceImageRecord,
  ReferenceSource,
} from '../types';
import type { Translations } from '../i18n';

interface DatabaseDrawerProps {
  open: boolean;
  t: Translations;
  language: Language;
  stats: DatabaseStats | null;
  onStatsChange: (stats: DatabaseStats) => void;
  onClose: () => void;
}

export function DatabaseDrawer({
  open,
  t,
  language,
  stats,
  onStatsChange,
  onClose,
}: DatabaseDrawerProps) {
  const [tab, setTab] = useState<'catalog' | 'references'>('catalog');
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<ReferenceSource | 'all'>('all');
  const [references, setReferences] = useState<ReferenceImageRecord[]>([]);
  const [catalog, setCatalog] = useState<OfficialFallaRecord[]>([]);
  const [historical, setHistorical] = useState<HistoricalFallaRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTabData = async (
    currentTab = tab,
    currentQuery = query,
    currentSource = sourceFilter
  ) => {
    setLoading(true);
    setError(null);
    try {
      const sourceParam =
        currentTab === 'references' && currentSource !== 'all'
          ? `&source=${encodeURIComponent(currentSource)}`
          : '';
      const url =
        currentTab === 'references'
          ? `/api/database/references?q=${encodeURIComponent(currentQuery)}&limit=50&lang=${encodeURIComponent(language)}${sourceParam}`
          : `/api/database/catalog?q=${encodeURIComponent(currentQuery)}&limit=40&lang=${encodeURIComponent(language)}`;

      const res = await fetch(url);
      const data = await res.json();
      if (currentTab === 'references') {
        setReferences(Array.isArray(data.records) ? data.records : []);
      } else {
        setCatalog(Array.isArray(data.records) ? data.records : []);
        setHistorical(Array.isArray(data.historical) ? data.historical : []);
      }
      if (data.stats) onStatsChange(data.stats);
    } catch {
      setError(t.dbLoadError);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadTabData(tab, query, sourceFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab, query, sourceFilter, language]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const totalRecords = (stats?.officialCount ?? 0) + (stats?.historicalCount ?? 0);
  const totalImages = stats?.referenceTotal ?? 0;

  return (
    <div className="overlay-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <aside className="drawer drawer-wide" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="inline-icon-label">
            <Database size={17} />
            <h2>{t.dbTitle}</h2>
          </div>
          <button
            type="button"
            className="icon-close-btn"
            onClick={onClose}
            aria-label={t.closeLabel}
          >
            <X size={17} />
          </button>
        </div>

        <div className="db-stats-strip">
          <div className="db-stat-box">
            <strong>{totalRecords.toLocaleString()}</strong>
            <span>{t.dbStatRecords}</span>
          </div>
          <div className="db-stat-box">
            <strong>{totalImages.toLocaleString()}</strong>
            <span>{t.dbStatImages}</span>
          </div>
        </div>

        <div className="drawer-tabs">
          <button
            type="button"
            className={`drawer-tab ${tab === 'catalog' ? 'active' : ''}`}
            onClick={() => setTab('catalog')}
          >
            {t.dbTabCatalog}
          </button>
          <button
            type="button"
            className={`drawer-tab ${tab === 'references' ? 'active' : ''}`}
            onClick={() => setTab('references')}
          >
            {t.dbTabReferences}
          </button>
        </div>

        <div className="drawer-body">
          {error && <div className="db-error">{error}</div>}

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
                <p className="muted-center">{t.dbLoading}</p>
              ) : catalog.length === 0 && historical.length === 0 ? (
                <div className="empty-history">
                  <Landmark size={24} strokeWidth={1.6} />
                  <p>{t.dbCatalogEmpty}</p>
                </div>
              ) : (
                <>
                  {historical.length > 0 && (
                    <div className="catalog-group">
                      <div className="catalog-group-title">
                        <History size={13} />
                        <span>
                          {t.dbHistoricalTitle} · {(stats?.historicalCount ?? 0).toLocaleString()}
                        </span>
                      </div>
                      <ul className="catalog-list">
                        {historical.slice(0, 25).map((h) => (
                          <li key={h.id} className="catalog-item">
                            <div className="catalog-item-top">
                              <strong>{h.commission}</strong>
                              <span className="catalog-tags">
                                <span className="mini-tag accent">{h.year}</span>
                                <span className="mini-tag">{t.categoryNames[h.category]}</span>
                              </span>
                            </div>
                            <div className="catalog-item-details">
                              {h.artist && <strong>{h.artist}</strong>}
                              {h.motto && <em> · «{h.motto}»</em>}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {catalog.length > 0 && (
                    <div className="catalog-group">
                      <div className="catalog-group-title">
                        <Landmark size={13} />
                        <span>
                          {t.dbOfficialTitle} ({stats?.officialYear ?? '—'}) ·{' '}
                          {(stats?.officialCount ?? 0).toLocaleString()}
                        </span>
                      </div>
                      <ul className="catalog-list">
                        {catalog.map((rec) => (
                          <li key={rec.id} className="catalog-item">
                            <div className="catalog-item-top">
                              <strong>{rec.commission}</strong>
                              <span className="catalog-tags">
                                <span className="mini-tag">{t.categoryNames[rec.category]}</span>
                                {rec.section && (
                                  <span className="mini-tag accent">{rec.section}</span>
                                )}
                              </span>
                            </div>
                            <div className="catalog-item-details">
                              {rec.artist && <strong>{rec.artist}</strong>}
                              {rec.motto && <em> · «{rec.motto}»</em>}
                            </div>
                            {rec.bocetoUrl && (
                              <a
                                href={rec.bocetoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="boceto-link"
                              >
                                {t.dbViewSketch} <ExternalLink size={11} />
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

          {tab === 'references' && (
            <>
              <div className="indexer-actions">
                <button
                  type="button"
                  className={`btn btn-sm ${
                    sourceFilter === 'all' ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={() => setSourceFilter('all')}
                >
                  {totalImages.toLocaleString()}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    sourceFilter === 'wikimedia' ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={() =>
                    setSourceFilter((prev) => (prev === 'wikimedia' ? 'all' : 'wikimedia'))
                  }
                >
                  Wikimedia ({(stats?.referenceWikimedia ?? 0).toLocaleString()})
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    sourceFilter === 'valencia_boceto' ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={() =>
                    setSourceFilter((prev) =>
                      prev === 'valencia_boceto' ? 'all' : 'valencia_boceto'
                    )
                  }
                >
                  Open Data ({(stats?.referenceBocetos ?? 0).toLocaleString()})
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    sourceFilter === 'flickr' ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={() =>
                    setSourceFilter((prev) => (prev === 'flickr' ? 'all' : 'flickr'))
                  }
                >
                  Flickr ({(stats?.referenceFlickr ?? 0).toLocaleString()})
                </button>
              </div>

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
                <p className="muted-center">{t.dbLoading}</p>
              ) : references.length === 0 ? (
                <div className="empty-history">
                  <ImageIcon size={24} strokeWidth={1.6} />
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
                            {ref.source === 'valencia_boceto' && (
                              <span className="mini-tag sketch">{t.sketchTag}</span>
                            )}
                            {ref.category !== 'desconocido' && (
                              <span className="mini-tag accent">
                                {t.categoryNames[ref.category]}
                              </span>
                            )}
                            <span className="mini-tag">
                              {ref.source === 'wikimedia'
                                ? 'Wikimedia'
                                : ref.source === 'flickr'
                                  ? 'Flickr'
                                  : 'Open Data'}
                            </span>
                          </div>
                          <strong className="history-commission">
                            {ref.commission ?? ref.title}
                          </strong>
                          <span className="history-artist">
                            {ref.artist
                              ? ref.motto
                                ? `${ref.artist} · «${ref.motto}»`
                                : ref.artist
                              : ref.title}
                          </span>
                          <a
                            href={ref.pageUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="boceto-link"
                          >
                            {ref.source === 'valencia_boceto' ? t.dbViewSketch : t.dbViewSource}{' '}
                            <ExternalLink size={11} />
                          </a>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
