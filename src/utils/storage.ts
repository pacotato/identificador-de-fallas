import type { ClientSettings, HistoryEntry, Language } from '../types';

const SETTINGS_KEY = 'identificador_fallas_settings_v1';
const HISTORY_KEY = 'identificador_fallas_history_v1';
const LANG_KEY = 'identificador_fallas_lang_v1';
const MAX_HISTORY_ITEMS = 20;

const SUPPORTED_LANGUAGES: readonly Language[] = ['es', 'va', 'en', 'fr', 'de', 'it'];

export const DEFAULT_SETTINGS: ClientSettings = {
  geminiModel: 'gemini-3.5-flash-lite',
  geminiApiKey: '',
  serpApiKey: '',
  useSearchGrounding: true,
  useSerpApiLens: true,
  useExifHints: true,
};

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
    const raw =
      localStorage.getItem(LANG_KEY) ??
      localStorage.getItem('reconocedor_fallas_lang_v1') ??
      localStorage.getItem('fallaid_lang_v1');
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

export function loadSettings(): ClientSettings {
  try {
    const raw =
      localStorage.getItem(SETTINGS_KEY) ??
      localStorage.getItem('reconocedor_fallas_settings_v1') ??
      localStorage.getItem('fallaid_settings_v3') ??
      localStorage.getItem('fallaid_settings_v2') ??
      localStorage.getItem('fallaid_settings_v1');
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<ClientSettings>;
    const merged: ClientSettings = {
      geminiModel: parsed.geminiModel || DEFAULT_SETTINGS.geminiModel,
      geminiApiKey: parsed.geminiApiKey ?? '',
      serpApiKey: parsed.serpApiKey ?? '',
      useSearchGrounding: parsed.useSearchGrounding ?? true,
      useSerpApiLens: parsed.useSerpApiLens ?? true,
      useExifHints: parsed.useExifHints ?? true,
    };
    if (
      merged.geminiModel === 'gemini-2.5-flash' ||
      merged.geminiModel === 'gemini-2.5-flash-lite' ||
      merged.geminiModel === 'gemini-2.0-flash'
    ) {
      merged.geminiModel = 'gemini-3.5-flash-lite';
    }
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: ClientSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function loadHistory(): HistoryEntry[] {
  try {
    const raw =
      localStorage.getItem(HISTORY_KEY) ??
      localStorage.getItem('reconocedor_fallas_history_v1') ??
      localStorage.getItem('fallaid_history_v1');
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
