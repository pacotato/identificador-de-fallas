import { useEffect, useRef, useState } from 'react';
import {
  Database,
  ExternalLink,
  History,
  Image as ImageIcon,
  Maximize2,
  Search,
  X,
} from 'lucide-react';
import type {
  DatabaseStats,
  HistoricalFallaRecord,
  Language,
  ReferenceImageRecord,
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

function toProxiedUrl(rawUrl: string): string {
  return `/api/image-proxy?url=${encodeURIComponent(rawUrl)}`;
}

export function DatabaseDrawer({
  open,
  t,
  language,
  stats,
  onStatsChange,
  onClose,
}: DatabaseDrawerProps) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [references, setReferences] = useState<ReferenceImageRecord[]>([]);
  const [historical, setHistorical] = useState<HistoricalFallaRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fallbackDirect, setFallbackDirect] = useState<Record<string, boolean>>({});
  const [lightboxRef, setLightboxRef] = useState<{
    ref: ReferenceImageRecord;
    isSketch: boolean;
  } | null>(null);
  const [lightboxDirect, setLightboxDirect] = useState(false);
  const latestReqRef = useRef(0);

  // Debounce user typing (260ms) so rapid keystrokes never fire overlapping searches
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === '') {
      setDebouncedQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!open) {
      setLightboxRef(null);
      return;
    }

    const controller = new AbortController();
    const reqId = ++latestReqRef.current;

    const runSearch = async () => {
      setLoading(true);
      setError(null);
      try {
        const refUrl = `/api/database/references?q=${encodeURIComponent(debouncedQuery)}&limit=50&lang=${encodeURIComponent(language)}`;
        const refPromise = fetch(refUrl, { signal: controller.signal }).then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        });

        const histPromise =
          debouncedQuery.length >= 2
            ? fetch(
                `/api/database/catalog?q=${encodeURIComponent(debouncedQuery)}&limit=15&lang=${encodeURIComponent(language)}`,
                { signal: controller.signal }
              )
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null)
            : Promise.resolve(null);

        const [refData, catData] = await Promise.all([refPromise, histPromise]);
        if (controller.signal.aborted || latestReqRef.current !== reqId) return;

        setReferences(Array.isArray(refData?.records) ? refData.records : []);
        setHistorical(Array.isArray(catData?.historical) ? catData.historical : []);
        if (refData?.stats) onStatsChange(refData.stats);
      } catch (err) {
        if (
          controller.signal.aborted ||
          latestReqRef.current !== reqId ||
          (err instanceof DOMException && err.name === 'AbortError')
        ) {
          return;
        }
        setError(t.dbLoadError);
      } finally {
        if (!controller.signal.aborted && latestReqRef.current === reqId) {
          setLoading(false);
        }
      }
    };

    void runSearch();
    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, debouncedQuery, language]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxRef) {
          setLightboxRef(null);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, lightboxRef, onClose]);

  if (!open) return null;

  const totalImages = stats?.referenceTotal ?? 0;
  const totalRecords = (stats?.officialCount ?? 0) + (stats?.historicalCount ?? 0);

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
            <strong>{totalImages.toLocaleString()}</strong>
            <span>{t.dbStatImages}</span>
          </div>
          <div className="db-stat-box">
            <strong>{totalRecords.toLocaleString()}</strong>
            <span>{t.dbStatRecords}</span>
          </div>
        </div>

        <div className="drawer-body">
          <div className="search-box">
            <Search size={15} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.dbCatalogSearchPlaceholder}
            />
          </div>

          {error && <div className="db-error">{error}</div>}

          {loading ? (
            <p className="muted-center">{t.dbLoading}</p>
          ) : references.length === 0 && historical.length === 0 ? (
            <div className="empty-history">
              <ImageIcon size={24} strokeWidth={1.6} />
              <p>{debouncedQuery ? t.dbCatalogEmpty : t.dbReferencesEmpty}</p>
            </div>
          ) : (
            <>
              {references.length > 0 && (
                <ul className="history-list">
                  {references.map((ref) => {
                    const isSketch =
                      ref.source === 'valencia_boceto' ||
                      /\bbocet|esb[oó]s/i.test(`${ref.title} ${ref.thumbUrl}`);
                    const thumbSrc = fallbackDirect[ref.id]
                      ? ref.thumbUrl
                      : toProxiedUrl(ref.thumbUrl);
                    return (
                      <li key={ref.id} className="history-item">
                        <div className="history-item-main static-row">
                          <button
                            type="button"
                            className="catalog-thumb-btn"
                            onClick={() => {
                              setLightboxDirect(false);
                              setLightboxRef({ ref, isSketch });
                            }}
                            title={ref.commission ?? ref.title}
                          >
                            <img
                              src={thumbSrc}
                              alt={ref.commission ?? ref.title}
                              className="history-thumb"
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={() => {
                                if (!fallbackDirect[ref.id]) {
                                  setFallbackDirect((prev) => ({ ...prev, [ref.id]: true }));
                                }
                              }}
                            />
                            <span className="catalog-thumb-zoom" aria-hidden="true">
                              <Maximize2 size={10} />
                            </span>
                          </button>
                          <div className="history-meta">
                            <div className="history-top-row">
                              <span className="history-year">{ref.year ?? '—'}</span>
                              {isSketch && (
                                <span className="mini-tag sketch">{t.sketchTag}</span>
                              )}
                              {ref.category !== 'desconocido' && (
                                <span className="mini-tag accent">
                                  {t.categoryNames[ref.category]}
                                </span>
                              )}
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
                              {isSketch ? t.dbViewSketch : t.dbViewSource}{' '}
                              <ExternalLink size={11} />
                            </a>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {debouncedQuery.length >= 2 && historical.length > 0 && (
                <div className="catalog-group">
                  <div className="catalog-group-title">
                    <History size={13} />
                    <span>{t.dbHistoricalTitle}</span>
                  </div>
                  <ul className="catalog-list">
                    {historical.map((h) => (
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
                        {h.sourceUrl && (
                          <a
                            href={h.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="boceto-link"
                          >
                            {t.dbViewSource} <ExternalLink size={11} />
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      </aside>

      {lightboxRef && (
        <div
          className="overlay-backdrop lightbox-backdrop catalog-lightbox-layer"
          onClick={(e) => {
            e.stopPropagation();
            setLightboxRef(null);
          }}
          role="dialog"
          aria-modal="true"
        >
          <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="icon-close-btn lightbox-close"
              onClick={() => setLightboxRef(null)}
              aria-label={t.closeLabel}
            >
              <X size={17} />
            </button>

            <div className="lightbox-stage">
              <img
                src={
                  lightboxDirect
                    ? lightboxRef.ref.thumbUrl
                    : toProxiedUrl(lightboxRef.ref.thumbUrl)
                }
                alt={lightboxRef.ref.commission ?? lightboxRef.ref.title}
                className="lightbox-img"
                referrerPolicy="no-referrer"
                onError={() => {
                  if (!lightboxDirect) setLightboxDirect(true);
                }}
              />
            </div>

            <div className="lightbox-caption">
              <span className="lightbox-caption-text">
                {lightboxRef.ref.year && (
                  <strong className="lightbox-counter">{lightboxRef.ref.year}</strong>
                )}
                {lightboxRef.isSketch && (
                  <span className="mini-tag sketch">{t.sketchTag}</span>
                )}
                <span>
                  {lightboxRef.ref.commission ?? lightboxRef.ref.title}
                  {lightboxRef.ref.artist ? ` · ${lightboxRef.ref.artist}` : ''}
                </span>
              </span>
              <a
                href={lightboxRef.ref.pageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="verify-source-link"
              >
                {lightboxRef.isSketch ? t.dbViewSketch : t.dbViewSource}{' '}
                <ExternalLink size={12} />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
