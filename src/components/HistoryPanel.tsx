import { useEffect } from 'react';
import { Trash2, X, Clock } from 'lucide-react';
import type { HistoryEntry } from '../types';
import type { Translations } from '../i18n';

interface HistoryPanelProps {
  open: boolean;
  t: Translations;
  entries: HistoryEntry[];
  onClose: () => void;
  onSelect: (entry: HistoryEntry) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

export function HistoryPanel({
  open,
  t,
  entries,
  onClose,
  onSelect,
  onDelete,
  onClearAll,
}: HistoryPanelProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="overlay-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <aside className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <h2>{t.historyTitle}</h2>
          <button
            type="button"
            className="icon-close-btn"
            onClick={onClose}
            aria-label={t.closeLabel}
          >
            <X size={17} />
          </button>
        </div>

        <div className="drawer-body">
          {entries.length === 0 ? (
            <div className="empty-history">
              <Clock size={24} strokeWidth={1.6} />
              <p>{t.historyEmpty}</p>
            </div>
          ) : (
            <ul className="history-list">
              {entries.map((entry) => (
                <li key={entry.id} className="history-item">
                  <button
                    type="button"
                    className="history-item-main"
                    onClick={() => {
                      onSelect(entry);
                      onClose();
                    }}
                  >
                    <img
                      src={entry.thumbDataUrl}
                      alt={entry.fileName}
                      className="history-thumb"
                    />
                    <div className="history-meta">
                      <div className="history-top-row">
                        <span className="history-year">
                          {entry.result.year ?? entry.result.yearRange ?? '—'}
                        </span>
                        <span className={`dot-conf ${entry.result.confidence}`} />
                      </div>
                      <strong className="history-commission">
                        {entry.result.commission ?? t.unconfirmed}
                      </strong>
                      <span className="history-artist">
                        {entry.result.artist ?? t.unconfirmed}
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    className="history-delete-btn"
                    onClick={() => onDelete(entry.id)}
                    aria-label={t.deleteLabel}
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {entries.length > 0 && (
          <div className="drawer-footer">
            <button type="button" className="btn btn-ghost btn-sm danger-text" onClick={onClearAll}>
              <Trash2 size={14} />
              {t.historyClearAll}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
