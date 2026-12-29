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
          <stop offset="0%" stopColor="#cf3d26" />
          <stop offset="100%" stopColor="#8f1f14" />
        </linearGradient>
        <linearGradient id="bonfire-outer" x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stopColor="#ffe580" />
          <stop offset="52%" stopColor="#ff9a2e" />
          <stop offset="100%" stopColor="#f2571b" />
        </linearGradient>
        <linearGradient id="bonfire-core" x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stopColor="#fffbe0" />
          <stop offset="65%" stopColor="#ffd452" />
          <stop offset="100%" stopColor="#ff9e2c" />
        </linearGradient>
      </defs>
      {/* Ceramic tile medallion */}
      <rect x="1.5" y="1.5" width="37" height="37" rx="11" fill="url(#crest-bg)" />
      {/* Subtle golden azulejo inner diamond frame */}
      <path
        d="M20 4.2 L35.8 20 L20 35.8 L4.2 20 Z"
        fill="none"
        stroke="#f5c75c"
        strokeOpacity="0.32"
        strokeWidth="1"
      />
      {/* Tiny corner glints */}
      <circle cx="7.8" cy="7.8" r="1.2" fill="#f5c75c" fillOpacity="0.65" />
      <circle cx="32.2" cy="7.8" r="1.2" fill="#f5c75c" fillOpacity="0.65" />
      <circle cx="7.8" cy="32.2" r="1.2" fill="#f5c75c" fillOpacity="0.65" />
      <circle cx="32.2" cy="32.2" r="1.2" fill="#f5c75c" fillOpacity="0.65" />
      {/* Rising Cremà sparks/embers */}
      <circle cx="13.8" cy="10.4" r="1.15" fill="#ffe68a" />
      <circle cx="26.8" cy="9.6" r="0.95" fill="#ffd86b" />
      <circle cx="22.8" cy="6.8" r="0.85" fill="#fff3b8" />
      {/* Wide multi-tongued roaring Cremà / falla blaze */}
      <path
        d="M20.2 8.4 C22 12.6 21.4 15.8 23.2 18.1 C24.5 16.1 25.6 14.3 25.4 11.8 C28.4 14.5 30.2 18.2 29.6 22.2 C30.8 21.1 31.6 19.7 31.8 18.4 C33.1 21.3 32.7 25.9 29.7 28.9 C27.3 31.3 23.8 32.3 20 32.3 C16.2 32.3 12.7 31.3 10.3 28.9 C7.3 25.9 6.9 21.3 8.2 18.4 C8.5 19.9 9.4 21.3 10.6 22.2 C9.9 18.1 11.7 14.4 14.7 12.2 C14.6 14.7 15.6 16.6 17 18.1 C16.7 14.1 17.9 10.8 20.2 8.4 Z"
        fill="url(#bonfire-outer)"
      />
      {/* Bright flickering inner blaze core */}
      <path
        d="M20 16.2 C21.5 19.1 21.6 21.3 23.1 22.8 C23.9 21.5 24.4 20.3 24.5 19.1 C26.5 21.1 27.1 24.3 25.7 27.2 C24.4 29.6 22.3 30.7 20 30.7 C17.7 30.7 15.6 29.6 14.3 27.2 C12.9 24.3 13.5 21.1 15.6 19.2 C15.7 20.5 16.3 21.7 17.2 22.8 C17.7 20.5 18.6 18.1 20 16.2 Z"
        fill="url(#bonfire-core)"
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
