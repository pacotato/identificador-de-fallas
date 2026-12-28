import { Flame, History, Settings, CheckCircle2, AlertCircle, Database } from 'lucide-react';
import type { Language } from '../types';
import type { Translations } from '../i18n';

interface HeaderProps {
  t: Translations;
  language: Language;
  onLanguageChange: (lang: Language) => void;
  apiConfigured: boolean;
  activeProviderLabel: string;
  dbTotalCount: number;
  historyCount: number;
  onOpenDatabase: () => void;
  onOpenHistory: () => void;
  onOpenSettings: () => void;
}

export function Header({
  t,
  language,
  onLanguageChange,
  apiConfigured,
  activeProviderLabel,
  dbTotalCount,
  historyCount,
  onOpenDatabase,
  onOpenHistory,
  onOpenSettings,
}: HeaderProps) {
  return (
    <header className="site-header">
      <div className="tile-ribbon" aria-hidden="true" />
      <div className="container header-inner">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <Flame size={20} strokeWidth={2.2} />
          </div>
          <div className="brand-text">
            <span className="brand-name">FallaID</span>
            <span className="brand-subtitle">{t.appSubtitle}</span>
          </div>
        </div>

        <div className="header-actions">
          <div className="lang-switch" role="group" aria-label="Idioma">
            <button
              type="button"
              className={`lang-btn ${language === 'es' ? 'active' : ''}`}
              onClick={() => onLanguageChange('es')}
            >
              ES
            </button>
            <button
              type="button"
              className={`lang-btn ${language === 'va' ? 'active' : ''}`}
              onClick={() => onLanguageChange('va')}
            >
              VA
            </button>
          </div>

          <button
            type="button"
            className={`status-pill ${apiConfigured ? 'ready' : 'missing'}`}
            onClick={onOpenSettings}
            title={t.settings}
          >
            {apiConfigured ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
            <span>{apiConfigured ? `${t.apiReady} · ${activeProviderLabel}` : t.apiMissing}</span>
          </button>

          <button
            type="button"
            className="icon-action-btn"
            onClick={onOpenDatabase}
            aria-label={t.database}
          >
            <Database size={16} />
            <span className="btn-label-desktop">{t.database}</span>
            {dbTotalCount > 0 && <span className="count-badge neutral">{dbTotalCount}</span>}
          </button>

          <button
            type="button"
            className="icon-action-btn"
            onClick={onOpenHistory}
            aria-label={t.history}
          >
            <History size={16} />
            <span className="btn-label-desktop">{t.history}</span>
            {historyCount > 0 && <span className="count-badge">{historyCount}</span>}
          </button>

          <button
            type="button"
            className="icon-action-btn"
            onClick={onOpenSettings}
            aria-label={t.settings}
          >
            <Settings size={16} />
            <span className="btn-label-desktop">{t.settings}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
