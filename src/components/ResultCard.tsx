import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Flag,
  Loader2,
  MapPin,
  Maximize2,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  FallaIdentification,
  GalleryPhoto,
  Language,
  OfficialFallaRecord,
  PreparedImage,
  RejectedCandidate,
  VisualCandidate,
} from '../types';
import type { Translations } from '../i18n';

export interface ManualLocation {
  commission: string;
  lat: number;
  lng: number;
}

interface ResultCardProps {
  t: Translations;
  language: Language;
  result: FallaIdentification;
  image: PreparedImage | null;
  isExample?: boolean;
  isHistoryView?: boolean;
  isAnalyzing?: boolean;
  galleryLoading?: boolean;
  userHint?: string;
  onUserHintChange?: (value: string) => void;
  manualLocation?: ManualLocation | null;
  onManualLocationChange?: (loc: ManualLocation | null) => void;
  onNewAnalysis: () => void;
  onForceAiReanalyze?: () => void;
  onConfirmCandidate?: (candidate: VisualCandidate) => void;
  onRejectCandidate?: (candidate: VisualCandidate) => void;
  onRejectGalleryPhoto?: (photo: GalleryPhoto) => void;
  onKeepSearching?: (rejected: RejectedCandidate[]) => void;
}

function toProxiedImageUrl(rawUrl: string): string {
  return `/api/image-proxy?url=${encodeURIComponent(rawUrl)}`;
}

const DECADE_CHIPS = ['80s', '90s', '2000s', '2010s', '2020s'] as const;
const CATEGORY_CHIP_REGEX: Record<'grande' | 'infantil', RegExp> = {
  grande: /\b(grande|gran|mayor|adulta|principal|major)\b/i,
  infantil: /\b(infantil|infantils|xiqueta|chica|pequeña|pequena|kids|children|kinder)\b/i,
};
const ANY_DECADE_CHIP_REGEX = /\b(?:19)?(?:80|90)s\b|\b20(?:00|10|20)s\b/i;

function isCategoryChipActive(hint: string, category: 'grande' | 'infantil'): boolean {
  return CATEGORY_CHIP_REGEX[category].test(hint);
}

function isDecadeChipActive(hint: string, decade: string): boolean {
  const re = new RegExp(`\\b(?:19)?${decade.replace(/s$/i, '')}s\\b`, 'i');
  return re.test(hint);
}

function toggleHintToken(
  current: string,
  token: string,
  group: 'category' | 'decade'
): string {
  const cleaned = current.trim();
  if (group === 'category') {
    const isSelf = isCategoryChipActive(cleaned, token as 'grande' | 'infantil');
    let next = cleaned
      .replace(new RegExp(CATEGORY_CHIP_REGEX.grande.source, 'gi'), '')
      .replace(new RegExp(CATEGORY_CHIP_REGEX.infantil.source, 'gi'), '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!isSelf) {
      next = next ? `${next} ${token}` : token;
    }
    return next;
  }

  const isSelf = isDecadeChipActive(cleaned, token);
  let next = cleaned
    .replace(new RegExp(ANY_DECADE_CHIP_REGEX.source, 'gi'), '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!isSelf) {
    next = next ? `${next} ${token}` : token;
  }
  return next;
}

interface HintQuickChipsProps {
  t: Translations;
  userHint: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}

function HintQuickChips({ t, userHint, disabled, onChange }: HintQuickChipsProps) {
  return (
    <div className="hint-chips-row">
      <button
        type="button"
        className={`hint-chip ${isCategoryChipActive(userHint, 'grande') ? 'active' : ''}`}
        onClick={() => onChange(toggleHintToken(userHint, 'grande', 'category'))}
        disabled={disabled}
      >
        {t.hintNudgeChipGrande}
      </button>
      <button
        type="button"
        className={`hint-chip ${isCategoryChipActive(userHint, 'infantil') ? 'active' : ''}`}
        onClick={() => onChange(toggleHintToken(userHint, 'infantil', 'category'))}
        disabled={disabled}
      >
        {t.hintNudgeChipInfantil}
      </button>
      <span className="hint-chip-divider" aria-hidden="true" />
      {DECADE_CHIPS.map((decade) => (
        <button
          key={decade}
          type="button"
          className={`hint-chip ${isDecadeChipActive(userHint, decade) ? 'active' : ''}`}
          onClick={() => onChange(toggleHintToken(userHint, decade, 'decade'))}
          disabled={disabled}
        >
          {decade}
        </button>
      ))}
    </div>
  );
}

interface ManualLocationPickerProps {
  t: Translations;
  language: Language;
  inputId: string;
  manualLocation: ManualLocation | null;
  disabled?: boolean;
  onChange: (loc: ManualLocation | null) => void;
}

function ManualLocationPicker({
  t,
  language,
  inputId,
  manualLocation,
  disabled,
  onChange,
}: ManualLocationPickerProps) {
  const [locQuery, setLocQuery] = useState('');
  const [locResults, setLocResults] = useState<ManualLocation[]>([]);
  const [locOpen, setLocOpen] = useState(false);

  useEffect(() => {
    const q = locQuery.trim();
    if (q.length < 2 || manualLocation) {
      setLocResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/database/catalog?q=${encodeURIComponent(q)}&limit=12&lang=${encodeURIComponent(language)}`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { records?: OfficialFallaRecord[] };
        const seen = new Set<string>();
        const opts: ManualLocation[] = [];
        for (const r of data.records ?? []) {
          if (typeof r.lat !== 'number' || typeof r.lng !== 'number') continue;
          const k = r.commission.toLowerCase();
          if (seen.has(k)) continue;
          seen.add(k);
          opts.push({ commission: r.commission, lat: r.lat, lng: r.lng });
          if (opts.length >= 6) break;
        }
        setLocResults(opts);
        setLocOpen(opts.length > 0);
      } catch {
        // Ignore abort/network errors
      }
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [locQuery, language, manualLocation]);

  return (
    <div className="manual-loc-field">
      <label htmlFor={inputId}>
        <MapPin size={12} /> {t.manualLocationLabel}
      </label>
      {manualLocation ? (
        <div className="manual-loc-pill">
          <span>{manualLocation.commission}</span>
          <button
            type="button"
            onClick={() => {
              onChange(null);
              setLocQuery('');
            }}
            aria-label={t.manualLocationClear}
            disabled={disabled}
          >
            <X size={13} />
          </button>
        </div>
      ) : (
        <div className="manual-loc-input-wrap">
          <input
            id={inputId}
            type="text"
            value={locQuery}
            onChange={(e) => setLocQuery(e.target.value)}
            onFocus={() => locResults.length > 0 && setLocOpen(true)}
            onBlur={() => window.setTimeout(() => setLocOpen(false), 180)}
            placeholder={t.manualLocationPlaceholder}
            disabled={disabled}
          />
          {locOpen && locResults.length > 0 && (
            <ul className="manual-loc-dropdown" role="listbox">
              {locResults.map((opt) => (
                <li key={opt.commission}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onChange(opt);
                      setLocQuery(opt.commission);
                      setLocOpen(false);
                    }}
                  >
                    <MapPin size={12} /> {opt.commission}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function ResultCard({
  t,
  language,
  result,
  image,
  isExample,
  isHistoryView,
  isAnalyzing,
  galleryLoading,
  userHint = '',
  onUserHintChange,
  manualLocation = null,
  onManualLocationChange,
  onNewAnalysis,
  onForceAiReanalyze,
  onConfirmCandidate,
  onRejectCandidate,
  onRejectGalleryPhoto,
  onKeepSearching,
}: ResultCardProps) {
  const [copied, setCopied] = useState(false);

  // Interactive visual confirmation state ("¿Es esta falla?")
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [rejectedInBatch, setRejectedInBatch] = useState<RejectedCandidate[]>([]);
  const [confirmedVisual, setConfirmedVisual] = useState(false);
  const [imgFallbackDirect, setImgFallbackDirect] = useState<Record<string, boolean>>({});
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [lightboxFallbackStage, setLightboxFallbackStage] = useState<number>(0);
  const [verifyZoom, setVerifyZoom] = useState<{ src: string; caption: string } | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const galleryPhotos = result.confirmedGallery ?? [];

  useEffect(() => {
    setCandidateIdx(0);
    setRejectedInBatch([]);
    setConfirmedVisual(!result.requiresVisualConfirmation);
    setImgFallbackDirect({});
    setLightboxIdx(null);
    setLightboxFallbackStage(0);
    setVerifyZoom(null);
  }, [result.analyzedAt, result.requiresVisualConfirmation]);

  useEffect(() => {
    if (!verifyZoom) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVerifyZoom(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [verifyZoom]);

  useEffect(() => {
    if (lightboxIdx === null) return;
    if (galleryPhotos.length === 0) {
      setLightboxIdx(null);
      return;
    }
    if (lightboxIdx >= galleryPhotos.length) {
      setLightboxIdx(galleryPhotos.length - 1);
      return;
    }
    setLightboxFallbackStage(0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIdx(null);
      } else if (e.key === 'ArrowRight' && galleryPhotos.length > 1) {
        setLightboxIdx((prev) => (prev === null ? null : (prev + 1) % galleryPhotos.length));
      } else if (e.key === 'ArrowLeft' && galleryPhotos.length > 1) {
        setLightboxIdx((prev) =>
          prev === null ? null : (prev - 1 + galleryPhotos.length) % galleryPhotos.length
        );
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [lightboxIdx, galleryPhotos.length]);

  if (!result.isFalla) {
    return (
      <section className="panel result-panel not-falla-card">
        <div className="not-falla-icon">
          <ShieldAlert size={26} />
        </div>
        <h2>{t.notFallaTitle}</h2>
        <p>{result.nonFallaReason || t.notFallaFallback}</p>
        <button type="button" className="btn btn-primary" onClick={onNewAnalysis}>
          <RotateCcw size={15} />
          {t.newAnalysis}
        </button>
      </section>
    );
  }

  const visualCandidates = result.visualCandidates ?? [];
  const inConfirmationFlow = Boolean(
    !isExample && !isHistoryView && image && visualCandidates.length > 0 && !confirmedVisual
  );

  // --- STATE A: Interactive Side-by-Side Visual Verification ("¿Es esta falla?") ---
  if (inConfirmationFlow) {
    const activeCandidate = visualCandidates[candidateIdx];

    if (activeCandidate) {
      const refSrc = imgFallbackDirect[activeCandidate.id]
        ? activeCandidate.referenceImageUrl
        : toProxiedImageUrl(activeCandidate.referenceImageUrl);

      const handleRejectCurrent = () => {
        onRejectCandidate?.(activeCandidate);
        const nextRejected: RejectedCandidate = {
          year: activeCandidate.year,
          artist: activeCandidate.artist,
          commission: activeCandidate.commission,
          motto: activeCandidate.motto,
          referenceImageUrl: activeCandidate.referenceImageUrl,
        };
        setRejectedInBatch((prev) => [...prev, nextRejected]);
        setCandidateIdx((prev) => prev + 1);
      };

      const handleAcceptCurrent = () => {
        setConfirmedVisual(true);
        onConfirmCandidate?.(activeCandidate);
      };

      return (
        <section className="panel result-panel verify-panel">
          <div className="verify-header">
            <div>
              <h2 className="verify-title">{t.verifyTitle}</h2>
              <p className="verify-subtitle">{t.verifySubtitle}</p>
            </div>
            {visualCandidates.length > 1 && (
              <span className="verify-counter">
                {candidateIdx + 1} / {visualCandidates.length}
              </span>
            )}
          </div>

          <div className="verify-grid">
            <figure className="verify-photo-card">
              <button
                type="button"
                className="verify-photo-frame verify-photo-btn"
                onClick={() =>
                  setVerifyZoom({ src: image!.previewUrl, caption: t.verifyYourPhoto })
                }
                title={t.verifyYourPhoto}
              >
                <img src={image!.previewUrl} alt={t.verifyYourPhoto} />
                <span className="gallery-zoom-badge" aria-hidden="true">
                  <Maximize2 size={12} />
                </span>
              </button>
              <figcaption className="verify-caption">{t.verifyYourPhoto}</figcaption>
            </figure>

            <figure className="verify-photo-card candidate">
              <button
                type="button"
                className="verify-photo-frame verify-photo-btn"
                onClick={() => setVerifyZoom({ src: refSrc, caption: t.verifyFoundPhoto })}
                title={t.verifyFoundPhoto}
              >
                <img
                  src={refSrc}
                  alt={activeCandidate.commission ?? t.verifyFoundPhoto}
                  referrerPolicy="no-referrer"
                  onError={() => {
                    if (!imgFallbackDirect[activeCandidate.id]) {
                      setImgFallbackDirect((prev) => ({ ...prev, [activeCandidate.id]: true }));
                    }
                  }}
                />
                <span className="gallery-zoom-badge" aria-hidden="true">
                  <Maximize2 size={12} />
                </span>
              </button>
              <figcaption className="verify-caption">
                <span>{t.verifyFoundPhoto}</span>
                {activeCandidate.referencePageUrl && (
                  <a
                    href={activeCandidate.referencePageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="verify-source-link"
                  >
                    {t.verifyOpenSource} <ExternalLink size={11} />
                  </a>
                )}
              </figcaption>
            </figure>
          </div>

          {activeCandidate.visualMatchReason && (
            <p className="verify-note">{activeCandidate.visualMatchReason}</p>
          )}

          <div className="verify-actions">
            <button
              type="button"
              className="btn btn-confirm-yes btn-lg"
              onClick={handleAcceptCurrent}
              disabled={isAnalyzing}
            >
              <Check size={18} />
              {t.verifyYes}
            </button>
            <button
              type="button"
              className="btn btn-confirm-no btn-lg"
              onClick={handleRejectCurrent}
              disabled={isAnalyzing}
            >
              <X size={18} />
              {t.verifyNo}
            </button>
          </div>

          {verifyZoom && (
            <div
              className="overlay-backdrop lightbox-backdrop"
              onClick={() => setVerifyZoom(null)}
              role="dialog"
              aria-modal="true"
            >
              <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className="icon-close-btn lightbox-close"
                  onClick={() => setVerifyZoom(null)}
                  aria-label={t.closeLabel}
                >
                  <X size={17} />
                </button>
                <div className="lightbox-stage">
                  <img
                    src={verifyZoom.src}
                    alt={verifyZoom.caption}
                    className="lightbox-img"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="lightbox-caption">
                  <span className="lightbox-caption-text">{verifyZoom.caption}</span>
                </div>
              </div>
            </div>
          )}
        </section>
      );
    }

    // All queued candidates in this batch were rejected by the user
    return (
      <section className="panel result-panel not-falla-card">
        <div className="not-falla-icon">
          <Search size={24} />
        </div>
        <h2>{t.verifyNoneTitle}</h2>
        <p>{t.verifyNoneBody}</p>
        {onUserHintChange && (
          <div className="hint-field verify-hint-inline">
            <label htmlFor="verify-retry-hint">{t.optionalHintLabel}</label>
            <HintQuickChips
              t={t}
              userHint={userHint}
              disabled={isAnalyzing}
              onChange={onUserHintChange}
            />
            <input
              id="verify-retry-hint"
              type="text"
              value={userHint}
              onChange={(e) => onUserHintChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isAnalyzing && onKeepSearching) {
                  e.preventDefault();
                  onKeepSearching(rejectedInBatch);
                }
              }}
              placeholder={t.optionalHintPlaceholder}
              disabled={isAnalyzing}
              maxLength={300}
            />
            {onManualLocationChange && (
              <ManualLocationPicker
                t={t}
                language={language}
                inputId="verify-manual-loc"
                manualLocation={manualLocation}
                disabled={isAnalyzing}
                onChange={onManualLocationChange}
              />
            )}
          </div>
        )}
        <div className="verify-actions-inline">
          {onKeepSearching && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onKeepSearching(rejectedInBatch)}
              disabled={isAnalyzing}
            >
              {isAnalyzing ? <Loader2 size={16} className="spin" /> : <Search size={16} />}
              {isAnalyzing ? t.analyzingButton : t.verifyKeepSearching}
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onNewAnalysis}>
            <RotateCcw size={15} />
            {t.newAnalysis}
          </button>
        </div>
      </section>
    );
  }

  // --- STATE C: Honest No-Match State (instead of hallucinated false positive) ---
  const isEmptyUnmatched =
    !isExample &&
    result.confidence === 'baja' &&
    result.year === null &&
    !result.artist &&
    !result.commission;

  if (isEmptyUnmatched) {
    return (
      <section className="panel result-panel not-falla-card">
        <div className="not-falla-icon">
          <AlertTriangle size={24} />
        </div>
        <h2>{t.verifyNoMatchTitle}</h2>
        <p>{t.verifyNoMatchBody}</p>
        {onUserHintChange && image && !isHistoryView && (
          <div className="hint-field verify-hint-inline">
            <label htmlFor="nomatch-retry-hint">{t.hintNudgeTitle}</label>
            <HintQuickChips
              t={t}
              userHint={userHint}
              disabled={isAnalyzing}
              onChange={onUserHintChange}
            />
            <input
              id="nomatch-retry-hint"
              type="text"
              value={userHint}
              onChange={(e) => onUserHintChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isAnalyzing && onForceAiReanalyze) {
                  e.preventDefault();
                  onForceAiReanalyze();
                }
              }}
              placeholder={t.optionalHintPlaceholder}
              disabled={isAnalyzing}
              maxLength={300}
            />
            {onManualLocationChange && (
              <ManualLocationPicker
                t={t}
                language={language}
                inputId="nomatch-manual-loc"
                manualLocation={manualLocation}
                disabled={isAnalyzing}
                onChange={onManualLocationChange}
              />
            )}
          </div>
        )}
        <div className="verify-actions-inline">
          {onForceAiReanalyze && image && !isHistoryView && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onForceAiReanalyze}
              disabled={isAnalyzing}
            >
              {isAnalyzing ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
              {isAnalyzing ? t.analyzingButton : t.hintNudgeAction}
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onNewAnalysis}>
            <RotateCcw size={15} />
            {t.newAnalysis}
          </button>
        </div>
      </section>
    );
  }

  // --- STATE B: Confirmed / Verified Editorial Ficha ---
  const certainty = result.fieldCertainty ?? {
    year: result.year !== null ? 'probable' : 'desconocido',
    artist: result.artist ? 'probable' : 'desconocido',
    commission: result.commission ? 'probable' : 'desconocido',
  };

  const yearDisplay =
    result.year !== null
      ? String(result.year)
      : result.yearRange
        ? result.yearRange
        : t.unconfirmed;

  const buildShareText = () => {
    const lines = [
      t.appName,
      `${t.resultYear}: ${yearDisplay}`,
      `${t.resultArtist}: ${result.artist ?? t.unconfirmed}`,
      `${t.resultCommission}: ${result.commission ?? t.unconfirmed}`,
    ];
    if (result.motto) lines.push(`${t.mottoLabel}: «${result.motto}»`);
    if (result.section) lines.push(`${t.sectionLabel}: ${result.section}`);
    if (result.award) lines.push(`${t.awardLabel}: ${result.award}`);
    return lines.join('\n');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildShareText());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleShare = async () => {
    const text = buildShareText();
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: t.appName, text });
        return;
      } catch {
        // Fallback to WhatsApp
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const relatedLinks: Array<{ title: string; url: string; source?: string }> = [];
  const seenUrls = new Set<string>();
  for (const m of result.lensMatches ?? []) {
    if (!seenUrls.has(m.link)) {
      seenUrls.add(m.link);
      relatedLinks.push({ title: m.title, url: m.link, source: m.source });
    }
  }
  for (const s of result.sources) {
    if (!seenUrls.has(s.url)) {
      seenUrls.add(s.url);
      relatedLinks.push({ title: s.title, url: s.url });
    }
  }

  const hasSecondaryDetails = Boolean(
    result.visualClues.length > 0 ||
      result.catalogCrossCheck ||
      (result.nearbyCommissions && result.nearbyCommissions.length > 0)
  );

  const showHintNudge = Boolean(
    !isExample &&
      !isHistoryView &&
      image &&
      onUserHintChange &&
      onForceAiReanalyze &&
      (result.confidence === 'baja' ||
        result.confidence === 'media' ||
        Boolean(result.uncertainNotice))
  );

  return (
    <section className="panel result-panel">
      {isExample && (
        <div className="subtle-banner info">
          <Sparkles size={14} />
          <span>{t.exampleNotice}</span>
        </div>
      )}

      <div className="result-topbar">
        <div className="result-badges">
          <span className={`confidence-pill ${result.confidence}`}>
            {t.confidenceNames[result.confidence]} · {result.confidenceScore}%
          </span>
          {result.category !== 'desconocido' && (
            <span className="category-text">{t.categoryNames[result.category]}</span>
          )}
        </div>

        <div className="result-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleCopy}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? t.copiedCard : t.copyCard}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void handleShare()}
            title={t.shareCard}
            aria-label={t.shareCard}
          >
            <Share2 size={14} />
          </button>
          {!image && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onNewAnalysis}>
              <RotateCcw size={14} />
              {t.newAnalysis}
            </button>
          )}
        </div>
      </div>

      {result.uncertainNotice && result.confidence !== 'alta' && (
        <div className={`subtle-banner ${result.confidence === 'baja' ? 'low' : 'medium'}`}>
          <AlertTriangle size={15} className="notice-icon" />
          <span>{result.uncertainNotice}</span>
        </div>
      )}

      {/* The 3 Core Answers */}
      <div className="pillars-grid">
        <article className="pillar-card year-pillar">
          <div className="pillar-head-row">
            <span className="pillar-label">{t.resultYear}</span>
            {certainty.year !== 'confirmado' && (
              <span className={`certainty-dot ${certainty.year}`}>
                {t.certaintyLabels[certainty.year]}
              </span>
            )}
          </div>
          <div className={`pillar-value year-number ${result.year === null ? 'muted' : ''}`}>
            {yearDisplay}
          </div>
          {result.year !== null && result.yearRange && (
            <span className="pillar-sub">{result.yearRange}</span>
          )}
        </article>

        <article className="pillar-card">
          <div className="pillar-head-row">
            <span className="pillar-label">{t.resultArtist}</span>
            {certainty.artist !== 'confirmado' && (
              <span className={`certainty-dot ${certainty.artist}`}>
                {t.certaintyLabels[certainty.artist]}
              </span>
            )}
          </div>
          <div className={`pillar-value ${!result.artist ? 'muted' : ''}`}>
            {result.artist ?? t.unconfirmed}
          </div>
        </article>

        <article className="pillar-card">
          <div className="pillar-head-row">
            <span className="pillar-label">{t.resultCommission}</span>
            {certainty.commission !== 'confirmado' && (
              <span className={`certainty-dot ${certainty.commission}`}>
                {t.certaintyLabels[certainty.commission]}
              </span>
            )}
          </div>
          <div className={`pillar-value ${!result.commission ? 'muted' : ''}`}>
            {result.commission ?? t.unconfirmed}
          </div>
          {(result.commissionNumber || result.neighborhood) && (
            <span className="pillar-sub">
              {result.commissionNumber ? `${t.censusPrefix} ${result.commissionNumber}` : ''}
              {result.commissionNumber && result.neighborhood ? ' · ' : ''}
              {result.neighborhood ?? ''}
            </span>
          )}
        </article>
      </div>

      {(result.motto || result.section || result.award) && (
        <dl className="meta-row">
          {result.motto && (
            <div className="meta-item">
              <dt>{t.mottoLabel}</dt>
              <dd className="motto-text">«{result.motto}»</dd>
            </div>
          )}
          {result.section && (
            <div className="meta-item">
              <dt>{t.sectionLabel}</dt>
              <dd>{result.section}</dd>
            </div>
          )}
          {result.award && (
            <div className="meta-item">
              <dt>{t.awardLabel}</dt>
              <dd className="award-text">{result.award}</dd>
            </div>
          )}
        </dl>
      )}

      {result.summary && <p className="summary-text">{result.summary}</p>}

      {showHintNudge && onUserHintChange && onForceAiReanalyze && (
        <div className="hint-nudge-card">
          <div className="hint-nudge-head">
            <Search size={14} className="hint-nudge-icon" />
            <div>
              <strong className="hint-nudge-title">{t.hintNudgeTitle}</strong>
              <p className="hint-nudge-body">{t.hintNudgeBody}</p>
            </div>
          </div>
          <HintQuickChips
            t={t}
            userHint={userHint}
            disabled={isAnalyzing}
            onChange={onUserHintChange}
          />
          <div className="hint-nudge-controls">
            <input
              id="result-nudge-hint"
              type="text"
              className="hint-nudge-input"
              value={userHint}
              onChange={(e) => onUserHintChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isAnalyzing) {
                  e.preventDefault();
                  onForceAiReanalyze();
                }
              }}
              placeholder={t.optionalHintPlaceholder}
              aria-label={t.hintNudgeTitle}
              disabled={isAnalyzing}
              maxLength={300}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm hint-nudge-btn"
              onClick={onForceAiReanalyze}
              disabled={isAnalyzing}
            >
              {isAnalyzing ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
              <span>{isAnalyzing ? t.analyzingButton : t.hintNudgeAction}</span>
            </button>
          </div>
          {onManualLocationChange && (
            <ManualLocationPicker
              t={t}
              language={language}
              inputId="nudge-manual-loc"
              manualLocation={manualLocation}
              disabled={isAnalyzing}
              onChange={onManualLocationChange}
            />
          )}
        </div>
      )}

      {/* Compact gallery of confirmed falla photographs */}
      {(galleryPhotos.length > 0 || galleryLoading) && (
        <div className="sub-section">
          <div className="gallery-header-row">
            <h3 className="section-heading">{t.galleryTitle}</h3>
            {galleryLoading && (
              <span className="gallery-loading-hint">
                <Loader2 size={12} className="spin" />
                {t.galleryLoading}
              </span>
            )}
          </div>
          {galleryPhotos.length > 0 && (
            <div className="falla-gallery-grid">
              {galleryPhotos.slice(0, 8).map((photo, idx) => {
                const key = `gal-${idx}-${photo.imageUrl}`;
                const src = imgFallbackDirect[key]
                  ? photo.imageUrl
                  : toProxiedImageUrl(photo.imageUrl);
                return (
                  <button
                    key={key}
                    type="button"
                    className="falla-gallery-item"
                    onClick={() => setLightboxIdx(idx)}
                    title={photo.title ?? t.galleryTitle}
                  >
                    <img
                      src={src}
                      alt={photo.title ?? result.commission ?? t.galleryTitle}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() => {
                        if (!imgFallbackDirect[key]) {
                          setImgFallbackDirect((prev) => ({ ...prev, [key]: true }));
                        }
                      }}
                    />
                    {photo.isSketch && <span className="gallery-sketch-badge">{t.sketchTag}</span>}
                    <span className="gallery-zoom-badge" aria-hidden="true">
                      <Maximize2 size={12} />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {relatedLinks.length > 0 && (
        <div className="sub-section">
          <h3 className="section-heading">{t.lensMatchesTitle}</h3>
          <ul className="clean-links-list">
            {relatedLinks.slice(0, 4).map((item, idx) => (
              <li key={idx}>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="clean-link-row"
                >
                  <span className="clean-link-title">{item.title}</span>
                  {item.source && <span className="clean-link-source">{item.source}</span>}
                  <ExternalLink size={13} className="clean-link-icon" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Progressive Disclosure Footer */}
      {(hasSecondaryDetails || (!isExample && !isHistoryView && image && onKeepSearching)) && (
        <div className="result-secondary-bar">
          <div className="secondary-inline-actions">
            {hasSecondaryDetails && (
              <details className="details-disclosure">
                <summary className="details-summary">
                  <span>{t.detailsToggle}</span>
                  <ChevronDown size={15} className="details-chevron" />
                </summary>

                <div className="details-body">
                  {result.catalogCrossCheck && (
                    <div className="crosscheck-inline">
                      <CheckCircle2 size={14} />
                      <span>{result.catalogCrossCheck}</span>
                    </div>
                  )}

                  {result.visualClues.length > 0 && (
                    <div className="details-block">
                      <h4>{t.cluesTitle}</h4>
                      <ul className="clues-list">
                        {result.visualClues.map((clue, index) => (
                          <li key={index}>{clue}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {result.nearbyCommissions && result.nearbyCommissions.length > 0 && (
                    <div className="details-block">
                      <h4>{t.nearbyCommissionsTitle}</h4>
                      <div className="alternatives-grid">
                        {result.nearbyCommissions.slice(0, 4).map((c) => (
                          <div key={c.id} className="alternative-card">
                            <div className="alternative-head">
                              <strong>{c.commission}</strong>
                              <span className="alt-year">{c.distanceMeters} m</span>
                            </div>
                            <div className="alt-artist">
                              {t.categoryNames[c.category]} · #{c.censoId}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </details>
            )}
          </div>

          {!isExample && !isHistoryView && image && onKeepSearching && (
            <div className="secondary-utility-row">
              <button
                type="button"
                className="text-action-btn"
                onClick={() => {
                  if (visualCandidates.length > candidateIdx + 1) {
                    const cur = visualCandidates[candidateIdx];
                    if (cur) {
                      onRejectCandidate?.(cur);
                      setRejectedInBatch((prev) => [
                        ...prev,
                        {
                          year: cur.year,
                          artist: cur.artist,
                          commission: cur.commission,
                          motto: cur.motto,
                          referenceImageUrl: cur.referenceImageUrl,
                        },
                      ]);
                    }
                    setCandidateIdx((prev) => prev + 1);
                    setConfirmedVisual(false);
                  } else {
                    onKeepSearching([
                      {
                        year: result.year,
                        artist: result.artist,
                        commission: result.commission,
                        motto: result.motto,
                      },
                    ]);
                  }
                }}
                disabled={isAnalyzing}
              >
                <RefreshCw size={13} className={isAnalyzing ? 'spin' : ''} />
                {t.verifyWrongMatch}
              </button>
            </div>
          )}
        </div>
      )}

      {lightboxIdx !== null && galleryPhotos[lightboxIdx] && (() => {
        const activePhoto = galleryPhotos[lightboxIdx];
        const fullUrl = activePhoto.fullImageUrl || activePhoto.imageUrl;
        const lightboxSrc =
          lightboxFallbackStage === 0
            ? toProxiedImageUrl(fullUrl)
            : lightboxFallbackStage === 1
              ? fullUrl
              : lightboxFallbackStage === 2
                ? toProxiedImageUrl(activePhoto.imageUrl)
                : activePhoto.imageUrl;

        const handleFlagGalleryPhoto = () => {
          onRejectGalleryPhoto?.(activePhoto);
          if (galleryPhotos.length <= 1) {
            setLightboxIdx(null);
          } else if (lightboxIdx >= galleryPhotos.length - 1) {
            setLightboxIdx(galleryPhotos.length - 2);
          }
          setLightboxFallbackStage(0);
        };

        return (
          <div
            className="overlay-backdrop lightbox-backdrop"
            onClick={() => setLightboxIdx(null)}
            role="dialog"
            aria-modal="true"
          >
            <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="icon-close-btn lightbox-close"
                onClick={() => setLightboxIdx(null)}
                aria-label={t.closeLabel}
              >
                <X size={17} />
              </button>

              <div
                className="lightbox-stage"
                onTouchStart={(e) => {
                  touchStartXRef.current = e.touches[0]?.clientX ?? null;
                }}
                onTouchEnd={(e) => {
                  if (touchStartXRef.current === null || galleryPhotos.length <= 1) return;
                  const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
                  const deltaX = endX - touchStartXRef.current;
                  touchStartXRef.current = null;
                  if (Math.abs(deltaX) >= 48) {
                    setLightboxIdx(
                      deltaX < 0
                        ? (lightboxIdx + 1) % galleryPhotos.length
                        : (lightboxIdx - 1 + galleryPhotos.length) % galleryPhotos.length
                    );
                  }
                }}
              >
                {galleryPhotos.length > 1 && (
                  <button
                    type="button"
                    className="lightbox-nav prev"
                    onClick={() =>
                      setLightboxIdx((lightboxIdx - 1 + galleryPhotos.length) % galleryPhotos.length)
                    }
                    aria-label="Previous"
                  >
                    <ChevronLeft size={20} />
                  </button>
                )}

                <img
                  src={lightboxSrc}
                  alt={activePhoto.title ?? result.commission ?? t.galleryTitle}
                  className="lightbox-img"
                  referrerPolicy="no-referrer"
                  onError={() => {
                    if (lightboxFallbackStage < 3) {
                      setLightboxFallbackStage((s) => s + 1);
                    }
                  }}
                />

                {galleryPhotos.length > 1 && (
                  <button
                    type="button"
                    className="lightbox-nav next"
                    onClick={() => setLightboxIdx((lightboxIdx + 1) % galleryPhotos.length)}
                    aria-label="Next"
                  >
                    <ChevronRight size={20} />
                  </button>
                )}
              </div>

              <div className="lightbox-caption">
                <span className="lightbox-caption-text">
                  {galleryPhotos.length > 1 && (
                    <strong className="lightbox-counter">
                      {lightboxIdx + 1} / {galleryPhotos.length}
                    </strong>
                  )}
                  {activePhoto.isSketch && (
                    <span className="mini-tag sketch">{t.sketchTag}</span>
                  )}
                  <span>{activePhoto.title ?? activePhoto.sourceLabel ?? ''}</span>
                </span>
                <div className="lightbox-actions">
                  {!isExample && onRejectGalleryPhoto && (
                    <button
                      type="button"
                      className="lightbox-reject-btn"
                      onClick={handleFlagGalleryPhoto}
                      title={t.rejectGalleryPhotoTooltip}
                    >
                      <Flag size={12} />
                      <span>{t.rejectGalleryPhoto}</span>
                    </button>
                  )}
                  {activePhoto.pageUrl && (
                    <a
                      href={activePhoto.pageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="verify-source-link"
                    >
                      {t.verifyOpenSource} <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
}
