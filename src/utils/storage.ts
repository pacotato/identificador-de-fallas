import type { HistoryEntry, Language } from '../types';

const HISTORY_KEY = 'identificador_fallas_history_v1';
const LANG_KEY = 'identificador_fallas_lang_v1';
const MAX_HISTORY_ITEMS = 20;

const SUPPORTED_LANGUAGES: readonly Language[] = ['es', 'va', 'en', 'fr', 'de', 'it'];

function detectBrowserLanguage(): Language {
  try {
    const raw = (navigator.language || 'es').toLowerCase();
    if (raw.startsWith('ca') || raw.includes('val')) return 'va';
    if (raw.startsWith('en')) return 'en';
    if (raw.startsWith('fr')) return 'fr';
    if (raw.startsWith('de')) return 'de';
    if (raw.startsWith('it')) return 'it';
    return 'es';
  } catch {
    return 'es';
  }
}

export function loadLanguage(): Language {
  try {
    const raw = localStorage.getItem(LANG_KEY);
    if (raw && SUPPORTED_LANGUAGES.includes(raw as Language)) {
      return raw as Language;
    }
    return detectBrowserLanguage();
  } catch {
    return 'es';
  }
}

export function saveLanguage(lang: Language): void {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // ignore storage errors
  }
}

export function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveHistory(entries: HistoryEntry[]): void {
  const trimmed = entries.slice(0, MAX_HISTORY_ITEMS);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed.slice(0, 6)));
    } catch {
      // ignore
    }
  }
}
