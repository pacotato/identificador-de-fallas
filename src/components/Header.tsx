import { Flame, History, Settings, AlertCircle, Database, Globe } from 'lucide-react';
import type { Language } from '../types';
import { LANGUAGE_OPTIONS, type Translations } from '../i18n';

interface HeaderProps {
  t: Translations;
  language: Language;
  onLanguageChange: (lang: Language) => void;
  apiConfigured: boolean;
  historyCount: number;
  onResetHome: () => void;
  onOpenDatabase: () => void;
  onOpenHistory: () => void;
  onOpenSettings: () => void;
}

export function Header({
  t,
  language,
  onLanguageChange,
  apiConfigured,
  historyCount,
  onResetHome,
  onOpenDatabase,
  onOpenHistory,
  onOpenSettings,
}: HeaderProps) {
  return (
    <header className="site-header">
      <div className="container header-inner">
        <button type="button" className="brand" onClick={onResetHome}>
          <span className="brand-mark" aria-hidden="true">
            <Flame size={18} strokeWidth={2.2} />
          </span>
          <span className="brand-name">{t.appName}</span>
        </button>

        <nav className="header-actions" aria-label="Navegación principal">
          <label className="lang-select-wrap" title={t.languageLabel}>
            <Globe size={15} className="lang-select-icon" aria-hidden="true" />
            <span className="sr-only">{t.languageLabel}</span>
            <select
              className="lang-select"
              value={language}
              onChange={(e) => onLanguageChange(e.target.value as Language)}
              aria-label={t.languageLabel}
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.nativeName}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="nav-btn"
            onClick={onOpenHistory}
            aria-label={t.history}
          >
            <History size={16} />
            <span className="btn-label-desktop">{t.history}</span>
            {historyCount > 0 && <span className="nav-count">{historyCount}</span>}
          </button>

          <button
            type="button"
            className="nav-btn"
            onClick={onOpenDatabase}
            aria-label={t.database}
          >
            <Database size={16} />
            <span className="btn-label-desktop">{t.database}</span>
          </button>

          {!apiConfigured ? (
            <button
              type="button"
              className="status-pill missing"
              onClick={onOpenSettings}
              title={t.settings}
            >
              <AlertCircle size={14} />
              <span>{t.apiMissing}</span>
            </button>
          ) : (
            <button
              type="button"
              className="nav-btn icon-only"
              onClick={onOpenSettings}
              aria-label={t.settings}
              title={t.settings}
            >
              <Settings size={16} />
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
