import { useEffect, useState } from 'react';
import { Bug, CheckCircle2, Lightbulb, X } from 'lucide-react';
import type { Language } from '../types';
import type { Translations } from '../i18n';

interface AboutBadgeProps {
  t: Translations;
  language: Language;
}

export function AboutBadge({ t, language }: AboutBadgeProps) {
  const [open, setOpen] = useState(false);
  const [feedbackType, setFeedbackType] = useState<'bug' | 'suggestion'>('suggestion');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleClose = () => {
    setOpen(false);
    setErrorMsg(null);
    if (sent) {
      setSent(false);
      setMessage('');
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, sent]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = message.trim();
    if (clean.length < 5 || submitting) return;

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: feedbackType,
          message: clean,
          lang: language,
          website: honeypot,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(t.feedbackError);
      } else {
        setSent(true);
        setMessage('');
      }
    } catch {
      setErrorMsg(t.feedbackError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <footer className="about-footer">
        <button
          type="button"
          className="about-trigger"
          onClick={() => setOpen(true)}
        >
          <span className="about-trigger-avatar">
            <img src="/pacotato.png" alt="pacotato" />
          </span>
          <span>{t.aboutTrigger}</span>
        </button>
      </footer>

      {open && (
        <div
          className="overlay-backdrop"
          onClick={handleClose}
          role="dialog"
          aria-modal="true"
          aria-label={t.aboutTrigger}
        >
          <div className="about-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="about-close-icon"
              onClick={handleClose}
              aria-label={t.closeLabel}
            >
              <X size={16} />
            </button>

            <div className="about-avatar">
              <img src="/pacotato.png" alt="pacotato" />
            </div>

            <h3 className="about-title">{t.appName}</h3>
            <p className="about-author">
              {t.aboutCreatedBy} <strong>pacotato</strong>
            </p>
            <p className="about-desc">{t.aboutDesc}</p>

            {/* Discreet Bugs & Suggestions Form (no email exposed) */}
            <div className="about-feedback-section">
              <div className="about-feedback-heading">{t.feedbackTitle}</div>

              {sent ? (
                <div className="about-feedback-sent">
                  <CheckCircle2 size={16} />
                  <span>{t.feedbackSent}</span>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="about-feedback-form">
                  <div className="about-type-grid">
                    <button
                      type="button"
                      onClick={() => setFeedbackType('suggestion')}
                      className={`about-type-btn ${
                        feedbackType === 'suggestion' ? 'active-suggestion' : ''
                      }`}
                    >
                      <Lightbulb size={14} />
                      <span>{t.feedbackSuggestion}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFeedbackType('bug')}
                      className={`about-type-btn ${feedbackType === 'bug' ? 'active-bug' : ''}`}
                    >
                      <Bug size={14} />
                      <span>{t.feedbackBug}</span>
                    </button>
                  </div>

                  {/* Invisible anti-bot honeypot */}
                  <input
                    type="text"
                    name="website"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    className="about-honeypot"
                  />

                  <textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    rows={3}
                    maxLength={1000}
                    placeholder={t.feedbackPlaceholder}
                    className="about-textarea"
                  />

                  {errorMsg && <p className="about-error">{errorMsg}</p>}

                  <button
                    type="submit"
                    disabled={message.trim().length < 5 || submitting}
                    className="btn btn-primary about-submit-btn"
                  >
                    {submitting ? t.feedbackSending : t.feedbackSend}
                  </button>
                </form>
              )}
            </div>

            <button
              type="button"
              onClick={handleClose}
              className="btn btn-secondary about-close-btn"
            >
              {t.closeLabel}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
