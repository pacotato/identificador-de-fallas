import type { ClientSettings, HistoryEntry, Language } from '../types';

const SETTINGS_KEY = 'fallaid_settings_v3';
const HISTORY_KEY = 'fallaid_history_v1';
const LANG_KEY = 'fallaid_lang_v1';
const MAX_HISTORY_ITEMS = 20;

export const DEFAULT_SETTINGS: ClientSettings = {
  geminiModel: 'gemini-3.5-flash-lite',
  geminiApiKey: '',
  serpApiKey: '',
  useSearchGrounding: true,
  useSerpApiLens: true,
  useExifHints: true,
};

export function loadLanguage(): Language {
  try {
    const raw = localStorage.getItem(LANG_KEY);
    return raw === 'va' ? 'va' : 'es';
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
    if (merged.geminiModel === 'gemini-2.5-flash' || merged.geminiModel === 'gemini-2.0-flash') {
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
