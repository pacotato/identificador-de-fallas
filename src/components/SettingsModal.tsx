import { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Globe, KeyRound, ScanSearch, Sparkles, X } from 'lucide-react';
import type { ClientSettings, ServerConfigResponse } from '../types';
import type { Translations } from '../i18n';

interface SettingsModalProps {
  open: boolean;
  t: Translations;
  settings: ClientSettings;
  serverConfig: ServerConfigResponse | null;
  onSave: (next: ClientSettings) => void;
  onClose: () => void;
}

export function SettingsModal({
  open,
  t,
  settings,
  serverConfig,
  onSave,
  onClose,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<ClientSettings>(settings);
  const [showKey, setShowKey] = useState(false);
  const [showSerpKey, setShowSerpKey] = useState(false);

  if (!open) return null;

  const geminiModels = serverConfig?.gemini.models ?? [
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash',
    'gemini-3-flash',
    'gemini-2.5-flash-lite',
  ];

  const serverHasGeminiKey = Boolean(serverConfig?.gemini.configuredOnServer);
  const serverHasSerpKey = Boolean(serverConfig?.serpApiConfiguredOnServer);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  return (
    <div className="overlay-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{t.settingsTitle}</h2>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          <div className="free-badge-box">
            <Sparkles size={16} />
            <div>
              <strong>Google Gemini (100% gratuito · Google AI Studio)</strong>
              <small>{t.settingsGeminiDesc}</small>
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="model-select">{t.settingsModel}</label>
            <select
              id="model-select"
              value={draft.geminiModel}
              onChange={(e) => setDraft((prev) => ({ ...prev, geminiModel: e.target.value }))}
            >
              {geminiModels.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group toggle-box">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={draft.useSearchGrounding}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, useSearchGrounding: e.target.checked }))
                }
              />
              <span>
                <strong className="inline-icon-label">
                  <Globe size={14} />
                  {t.settingsGrounding}
                </strong>
                <small>{t.settingsGroundingHelp}</small>
              </span>
            </label>
          </div>

          <div className="form-group">
            <label htmlFor="api-key-input" className="inline-icon-label">
              <KeyRound size={14} />
              {t.settingsApiKey}
            </label>
            {serverHasGeminiKey && (
              <div className="server-key-ok">
                <CheckCircle2 size={14} />
                <span>{t.settingsApiKeyServerOk}</span>
              </div>
            )}
            <div className="secret-input-wrap">
              <input
                id="api-key-input"
                type={showKey ? 'text' : 'password'}
                value={draft.geminiApiKey}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, geminiApiKey: e.target.value }))
                }
                placeholder={t.settingsApiKeyPlaceholder}
                autoComplete="off"
              />
              <button
                type="button"
                className="secret-toggle"
                onClick={() => setShowKey((s) => !s)}
                aria-label="Toggle visibility"
              >
                {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <p className="field-help">{t.settingsApiKeyHelp}</p>
          </div>

          {/* Free SerpApi Google Lens reverse image search */}
          <div className="form-group serpapi-box">
            <label htmlFor="serpapi-key-input" className="inline-icon-label">
              <ScanSearch size={14} />
              {t.settingsSerpApiTitle}
            </label>
            <p className="field-help">{t.settingsSerpApiHelp}</p>
            {serverHasSerpKey && (
              <div className="server-key-ok">
                <CheckCircle2 size={14} />
                <span>{t.settingsApiKeyServerOk}</span>
              </div>
            )}
            <div className="secret-input-wrap">
              <input
                id="serpapi-key-input"
                type={showSerpKey ? 'text' : 'password'}
                value={draft.serpApiKey}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, serpApiKey: e.target.value }))
                }
                placeholder={t.settingsApiKeyPlaceholder}
                autoComplete="off"
              />
              <button
                type="button"
                className="secret-toggle"
                onClick={() => setShowSerpKey((s) => !s)}
                aria-label="Toggle visibility"
              >
                {showSerpKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={draft.useSerpApiLens}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, useSerpApiLens: e.target.checked }))
                }
              />
              <span>{t.settingsSerpApiToggle}</span>
            </label>
          </div>

          <div className="form-group">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={draft.useExifHints}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, useExifHints: e.target.checked }))
                }
              />
              <span>{t.settingsExifDefault}</span>
            </label>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              {t.settingsClose}
            </button>
            <button type="submit" className="btn btn-primary">
              {t.settingsSave}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
