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
      <circle cx="14.2" cy="10.2" r="1.15" fill="#ffe68a" />
      <circle cx="26.5" cy="9.4" r="0.95" fill="#ffd86b" />
      <circle cx="22.8" cy="6.8" r="0.85" fill="#fff3b8" />
      {/* Crossed timber / pyre base of the falla */}
      <path
        d="M11 31.2 L29 28.4 M11 28.4 L29 31.2"
        stroke="#4f120b"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M11.6 31.1 L28.4 28.5 M11.6 28.5 L28.4 31.1"
        stroke="#d96b27"
        strokeOpacity="0.5"
        strokeWidth="0.9"
        strokeLinecap="round"
      />
      {/* Wide multi-tongued roaring bonfire / Cremà blaze */}
      <path
        d="M20.2 8.2 C21.9 12.1 21.4 15.1 23.1 17.2 C24.3 15.4 25.4 13.7 25.2 11.4 C28.1 13.9 29.8 17.4 29.2 21.1 C30.4 20.1 31.1 18.8 31.3 17.6 C32.6 20.2 32.3 24.4 29.5 27.1 C27.2 29.2 23.8 29.9 20 29.9 C16.2 29.9 12.8 29.2 10.5 27.1 C7.7 24.4 7.4 20.2 8.7 17.6 C9 19 9.8 20.3 11 21.1 C10.3 17.3 12 13.8 14.9 11.8 C14.8 14.1 15.7 15.9 17.1 17.2 C16.8 13.5 18 10.4 20.2 8.2 Z"
        fill="url(#bonfire-outer)"
      />
      {/* Bright flickering inner bonfire core */}
      <path
        d="M20 15.4 C21.4 18.1 21.5 20.1 22.9 21.5 C23.7 20.3 24.2 19.2 24.3 18.1 C26.2 19.9 26.8 22.8 25.5 25.5 C24.3 27.7 22.2 28.6 20 28.6 C17.8 28.6 15.7 27.7 14.5 25.5 C13.2 22.8 13.8 19.9 15.8 18.2 C15.9 19.4 16.5 20.5 17.3 21.5 C17.8 19.4 18.6 17.2 20 15.4 Z"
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
