import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Loader2,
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
  FallaCategory,
  FallaIdentification,
  PreparedImage,
  RejectedCandidate,
  VisualCandidate,
} from '../types';
import type { Translations } from '../i18n';

interface ResultCardProps {
  t: Translations;
  result: FallaIdentification;
  image: PreparedImage | null;
  isExample?: boolean;
  isAnalyzing?: boolean;
  galleryLoading?: boolean;
  onNewAnalysis: () => void;
  onForceAiReanalyze?: () => void;
  onConfirmCandidate?: (candidate: VisualCandidate) => void;
  onRejectCandidate?: (candidate: VisualCandidate) => void;
  onKeepSearching?: (rejected: RejectedCandidate[]) => void;
  onSaveToArchive?: (payload: {
    year: number | null;
    artist: string | null;
    commission: string;
    motto: string | null;
    category: FallaCategory;
    section: string | null;
  }) => Promise<void>;
}

function toProxiedImageUrl(rawUrl: string): string {
  return `/api/image-proxy?url=${encodeURIComponent(rawUrl)}`;
}

export function ResultCard({
  t,
  result,
  image,
  isExample,
  isAnalyzing,
  galleryLoading,
  onNewAnalysis,
  onForceAiReanalyze,
  onConfirmCandidate,
  onRejectCandidate,
  onKeepSearching,
  onSaveToArchive,
}: ResultCardProps) {
  const [copied, setCopied] = useState(false);
  const [showArchiveForm, setShowArchiveForm] = useState(false);
  const [savingArchive, setSavingArchive] = useState(false);
  const [savedArchive, setSavedArchive] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Interactive visual confirmation state ("¿Es esta falla?")
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [rejectedInBatch, setRejectedInBatch] = useState<RejectedCandidate[]>([]);
  const [confirmedVisual, setConfirmedVisual] = useState(false);
  const [imgFallbackDirect, setImgFallbackDirect] = useState<Record<string, boolean>>({});
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [lightboxFallbackStage, setLightboxFallbackStage] = useState<number>(0);

  const [editYear, setEditYear] = useState(result.year ? String(result.year) : '');
  const [editArtist, setEditArtist] = useState(result.artist ?? '');
  const [editCommission, setEditCommission] = useState(result.commission ?? '');
  const [editMotto, setEditMotto] = useState(result.motto ?? '');
  const [editSection, setEditSection] = useState(result.section ?? '');
  const [editCategory, setEditCategory] = useState<FallaCategory>(
    result.category === 'desconocido' ? 'grande' : result.category
  );

  // Reset confirmation stepper only when a fresh analysis arrives
  const galleryPhotos = result.confirmedGallery ?? [];

  useEffect(() => {
    setCandidateIdx(0);
    setRejectedInBatch([]);
    setConfirmedVisual(!result.requiresVisualConfirmation);
    setImgFallbackDirect({});
    setLightboxIdx(null);
    setLightboxFallbackStage(0);
  }, [result.analyzedAt, result.requiresVisualConfirmation]);

  useEffect(() => {
    if (lightboxIdx === null) return;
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

  useEffect(() => {
    setShowArchiveForm(false);
    setSavedArchive(false);
    setSaveError(null);
    setEditYear(result.year ? String(result.year) : '');
    setEditArtist(result.artist ?? '');
    setEditCommission(result.commission ?? '');
    setEditMotto(result.motto ?? '');
    setEditSection(result.section ?? '');
    setEditCategory(result.category === 'desconocido' ? 'grande' : result.category);
  }, [result]);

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
    !isExample && image && visualCandidates.length > 0 && !confirmedVisual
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
              <div className="verify-photo-frame">
                <img src={image!.previewUrl} alt={t.verifyYourPhoto} />
              </div>
              <figcaption className="verify-caption">{t.verifyYourPhoto}</figcaption>
            </figure>

            <figure className="verify-photo-card candidate">
              <div className="verify-photo-frame">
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
              </div>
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
              className="btn btn-primary btn-lg"
              onClick={handleAcceptCurrent}
              disabled={isAnalyzing}
            >
              <Check size={18} />
              {t.verifyYes}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-lg"
              onClick={handleRejectCurrent}
              disabled={isAnalyzing}
            >
              <X size={18} />
              {t.verifyNo}
            </button>
          </div>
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
        <div className="verify-actions-inline">
          {onForceAiReanalyze && image && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onForceAiReanalyze}
              disabled={isAnalyzing}
            >
              {isAnalyzing ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
              {isAnalyzing ? t.analyzingButton : t.reanalyzeWithNewHint}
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

  const handleArchiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveToArchive || !editCommission.trim()) return;
    setSavingArchive(true);
    setSaveError(null);
    try {
      const parsedYear = editYear.trim() ? Number(editYear.trim()) : null;
      await onSaveToArchive({
        year: parsedYear && Number.isInteger(parsedYear) ? parsedYear : null,
        artist: editArtist.trim() || null,
        commission: editCommission.trim(),
        motto: editMotto.trim() || null,
        category: editCategory,
        section: editSection.trim() || null,
      });
      setSavedArchive(true);
      setShowArchiveForm(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t.saveErrorFallback);
    } finally {
      setSavingArchive(false);
    }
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
      result.alternatives.length > 0 ||
      (result.referenceMatches && result.referenceMatches.length > 0) ||
      (result.nearbyCommissions && result.nearbyCommissions.length > 0) ||
      result.diagnostics
  );

  const canSaveToArchive = Boolean(
    !isExample && image && onSaveToArchive && result.matchSource !== 'local_archive'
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

                {result.referenceMatches && result.referenceMatches.length > 0 && (
                  <div className="details-block">
                    <h4>{t.referenceMatchesTitle}</h4>
                    <div className="alternatives-grid">
                      {result.referenceMatches.slice(0, 4).map((ref) => (
                        <a
                          key={ref.id}
                          href={ref.pageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ref-match-card"
                        >
                          <img src={ref.thumbUrl} alt={ref.title} className="ref-match-thumb" />
                          <div className="ref-match-info">
                            <div className="alternative-head">
                              <strong>{ref.commission ?? ref.title}</strong>
                              {ref.similarity && <span className="alt-year">{ref.similarity}%</span>}
                            </div>
                            <div className="alt-artist">{ref.year ?? '—'}</div>
                          </div>
                        </a>
                      ))}
                    </div>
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

                {result.diagnostics && (
                  <div className="diagnostics-inline">
                    <span>{t.matchSourceLabels[result.matchSource]}</span>
                    <span>
                      {t.diagLens}:{' '}
                      {result.diagnostics.lensStatus === 'ok'
                        ? result.diagnostics.lensMatchesCount
                        : result.diagnostics.lensStatus === 'no_matches'
                          ? t.diagLensNoMatches
                          : t.diagLensSkipped}
                    </span>
                    <span>
                      {t.diagSearch}:{' '}
                      {result.diagnostics.geminiSearchUsed ? t.diagSearchOn : t.diagSearchOff}
                    </span>
                    <span>
                      {t.diagLocalBank}: {result.diagnostics.localImagesChecked}
                    </span>
                    {result.diagnostics.detectivePassUsed && <span>{t.diagDetective}</span>}
                    <span>{result.modelUsed}</span>
                  </div>
                )}
              </div>
            </details>
          )}
        </div>

        <div className="secondary-utility-row">
          {canSaveToArchive && !showArchiveForm && (
            savedArchive ? (
              <span className="archive-saved-ok">
                <Check size={14} />
                {t.savedToArchiveDone}
              </span>
            ) : (
              <button
                type="button"
                className="text-action-btn"
                onClick={() => setShowArchiveForm(true)}
              >
                <BookmarkPlus size={14} />
                {t.saveToArchiveTitle}
              </button>
            )
          )}

          {!isExample && image && onKeepSearching && (
            <button
              type="button"
              className="text-action-btn"
              onClick={() => {
                if (visualCandidates.length > candidateIdx + 1) {
                  const cur = visualCandidates[candidateIdx];
                  if (cur) {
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
          )}
        </div>

        {canSaveToArchive && showArchiveForm && (
          <form onSubmit={handleArchiveSubmit} className="archive-edit-form">
            <p className="archive-form-hint">{t.saveToArchiveSubtitle}</p>
            <div className="archive-form-grid">
              <label>
                <span>{t.resultYear}</span>
                <input
                  type="number"
                  min="1850"
                  max="2100"
                  value={editYear}
                  onChange={(e) => setEditYear(e.target.value)}
                  placeholder="2024"
                />
              </label>
              <label>
                <span>{t.categoryLabel}</span>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value as FallaCategory)}
                >
                  <option value="grande">{t.categoryNames.grande}</option>
                  <option value="infantil">{t.categoryNames.infantil}</option>
                </select>
              </label>
              <label>
                <span>{t.resultCommission} *</span>
                <input
                  type="text"
                  required
                  value={editCommission}
                  onChange={(e) => setEditCommission(e.target.value)}
                />
              </label>
              <label>
                <span>{t.resultArtist}</span>
                <input
                  type="text"
                  value={editArtist}
                  onChange={(e) => setEditArtist(e.target.value)}
                />
              </label>
              <label>
                <span>{t.mottoLabel}</span>
                <input
                  type="text"
                  value={editMotto}
                  onChange={(e) => setEditMotto(e.target.value)}
                />
              </label>
              <label>
                <span>{t.sectionLabel}</span>
                <input
                  type="text"
                  value={editSection}
                  onChange={(e) => setEditSection(e.target.value)}
                />
              </label>
            </div>
            {saveError && <p className="archive-error">{saveError}</p>}
            <div className="archive-form-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowArchiveForm(false)}
              >
                {t.closeLabel}
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingArchive}>
                {t.saveToArchiveButton}
              </button>
            </div>
          </form>
        )}
      </div>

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

              <div className="lightbox-stage">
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
                    <span className="mini-tag accent">{t.sketchTag}</span>
                  )}
                  {activePhoto.title ?? activePhoto.sourceLabel ?? ''}
                </span>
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
        );
      })()}
    </section>
  );
}
