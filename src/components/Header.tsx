import { useEffect, useRef, useState } from 'react';
import {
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

function ValencianCrest() {
  return (
    <svg viewBox="0 0 40 40" className="brand-crest-svg" aria-hidden="true">
      <defs>
        <linearGradient id="crest-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#d4472d" />
          <stop offset="100%" stopColor="#a72c1c" />
        </linearGradient>
        <linearGradient id="flame-grad" x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stopColor="#ffe07d" />
          <stop offset="55%" stopColor="#f6b235" />
          <stop offset="100%" stopColor="#ffffff" />
        </linearGradient>
      </defs>
      {/* Ceramic tile medallion */}
      <rect x="1.5" y="1.5" width="37" height="37" rx="11" fill="url(#crest-bg)" />
      {/* Subtle golden azulejo inner diamond frame */}
      <path
        d="M20 4.5 L35.5 20 L20 35.5 L4.5 20 Z"
        fill="none"
        stroke="#f5c75c"
        strokeOpacity="0.34"
        strokeWidth="1"
      />
      {/* Tiny Mediterranean cobalt corner glints */}
      <circle cx="8" cy="8" r="1.4" fill="#f5c75c" fillOpacity="0.7" />
      <circle cx="32" cy="8" r="1.4" fill="#f5c75c" fillOpacity="0.7" />
      <circle cx="8" cy="32" r="1.4" fill="#f5c75c" fillOpacity="0.7" />
      <circle cx="32" cy="32" r="1.4" fill="#f5c75c" fillOpacity="0.7" />
      {/* Stylised Cremà flame rising from Valencian arch */}
      <path
        d="M20.6 8.8 C21.8 14.3 17.3 16.7 17.3 21.1 C17.3 23.6 19.1 25.3 21.2 25.3 C23.6 25.3 25.3 23.1 25.3 19.8 C25.3 18.1 24.7 16.4 23.9 15.1 C27.2 17.5 29.2 21.3 29.2 25.1 C29.2 29.8 25.2 32.8 20 32.8 C14.8 32.8 10.8 29.8 10.8 25.1 C10.8 19.2 15.2 13.7 20.6 8.8 Z"
        fill="url(#flame-grad)"
      />
      {/* Inner warm spark */}
      <path
        d="M20 21.8 C21.5 24 22.8 25.6 22.8 27.4 C22.8 29.1 21.5 30.3 20 30.3 C18.5 30.3 17.2 29.1 17.2 27.4 C17.2 25.6 18.5 24 20 21.8 Z"
        fill="#c83e2b"
        fillOpacity="0.55"
      />
    </svg>
  );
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
            <ValencianCrest />
          </span>
          <span className="brand-text">
            <span className="brand-name">{t.appName}</span>
            <span className="brand-origin">València</span>
          </span>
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
