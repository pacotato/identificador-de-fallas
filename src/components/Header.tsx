import { useEffect, useRef, useState } from 'react';
import {
  Flame,
  History,
  Settings,
  AlertCircle,
  Database,
  ChevronDown,
  Check,
} from 'lucide-react';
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

function LanguageFlag({ code }: { code: Language }) {
  switch (code) {
    case 'es':
      return (
        <svg viewBox="0 0 24 16" className="flag-svg" aria-hidden="true">
          <rect width="24" height="16" fill="#AA151B" />
          <rect y="4" width="24" height="8" fill="#F1BF00" />
        </svg>
      );
    case 'va':
      // Reial Senyera Valenciana
      return (
        <svg viewBox="0 0 24 16" className="flag-svg" aria-hidden="true">
          <rect width="24" height="16" fill="#FCDD09" />
          <rect y="2" width="24" height="1.8" fill="#DA121A" />
          <rect y="5.4" width="24" height="1.8" fill="#DA121A" />
          <rect y="8.8" width="24" height="1.8" fill="#DA121A" />
          <rect y="12.2" width="24" height="1.8" fill="#DA121A" />
          <rect width="6.5" height="16" fill="#0F47AF" />
          <rect x="2" y="5.5" width="2.5" height="5" rx="0.6" fill="#FCDD09" />
        </svg>
      );
    case 'en':
      // Union Jack (UK)
      return (
        <svg viewBox="0 0 24 16" className="flag-svg" aria-hidden="true">
          <rect width="24" height="16" fill="#012169" />
          <path d="M0 0 L24 16 M24 0 L0 16" stroke="#FFFFFF" strokeWidth="3.2" />
          <path d="M0 0 L24 16 M24 0 L0 16" stroke="#C8102E" strokeWidth="1.6" />
          <path d="M12 0 V16 M0 8 H24" stroke="#FFFFFF" strokeWidth="4.8" />
          <path d="M12 0 V16 M0 8 H24" stroke="#C8102E" strokeWidth="2.8" />
        </svg>
      );
    case 'fr':
      return (
        <svg viewBox="0 0 24 16" className="flag-svg" aria-hidden="true">
          <rect width="8" height="16" fill="#002395" />
          <rect x="8" width="8" height="16" fill="#FFFFFF" />
          <rect x="16" width="8" height="16" fill="#ED2939" />
        </svg>
      );
    case 'de':
      return (
        <svg viewBox="0 0 24 16" className="flag-svg" aria-hidden="true">
          <rect width="24" height="5.34" fill="#111111" />
          <rect y="5.33" width="24" height="5.34" fill="#DD0000" />
          <rect y="10.66" width="24" height="5.34" fill="#FFCE00" />
        </svg>
      );
    case 'it':
      return (
        <svg viewBox="0 0 24 16" className="flag-svg" aria-hidden="true">
          <rect width="8" height="16" fill="#009246" />
          <rect x="8" width="8" height="16" fill="#FFFFFF" />
          <rect x="16" width="8" height="16" fill="#CE2B37" />
        </svg>
      );
  }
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
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement>(null);

  const activeLang =
    LANGUAGE_OPTIONS.find((opt) => opt.code === language) ?? LANGUAGE_OPTIONS[0];

  useEffect(() => {
    if (!langMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(event.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLangMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [langMenuOpen]);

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
          <div className="lang-dropdown" ref={langMenuRef}>
            <button
              type="button"
              className="nav-btn lang-trigger"
              onClick={() => setLangMenuOpen((open) => !open)}
              aria-haspopup="listbox"
              aria-expanded={langMenuOpen}
              aria-label={t.languageLabel}
              title={t.languageLabel}
            >
              <LanguageFlag code={activeLang.code} />
              <span className="lang-trigger-name">{activeLang.nativeName}</span>
              <ChevronDown
                size={13}
                className={`lang-chevron ${langMenuOpen ? 'open' : ''}`}
                aria-hidden="true"
              />
            </button>

            {langMenuOpen && (
              <ul className="lang-menu" role="listbox" aria-label={t.languageLabel}>
                {LANGUAGE_OPTIONS.map((opt) => {
                  const selected = opt.code === language;
                  return (
                    <li key={opt.code} role="option" aria-selected={selected}>
                      <button
                        type="button"
                        className={`lang-menu-item ${selected ? 'active' : ''}`}
                        onClick={() => {
                          onLanguageChange(opt.code);
                          setLangMenuOpen(false);
                        }}
                      >
                        <LanguageFlag code={opt.code} />
                        <span>{opt.nativeName}</span>
                        {selected && <Check size={13} className="lang-check" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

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
