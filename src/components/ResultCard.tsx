import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { FallaCategory, FallaIdentification, PreparedImage } from '../types';
import type { Translations } from '../i18n';

interface ResultCardProps {
  t: Translations;
  result: FallaIdentification;
  image: PreparedImage | null;
  isExample?: boolean;
  isAnalyzing?: boolean;
  onNewAnalysis: () => void;
  onForceAiReanalyze?: () => void;
  onSaveToArchive?: (payload: {
    year: number | null;
    artist: string | null;
    commission: string;
    motto: string | null;
    category: FallaCategory;
    section: string | null;
  }) => Promise<void>;
}

export function ResultCard({
  t,
  result,
  image,
  isExample,
  isAnalyzing,
  onNewAnalysis,
  onForceAiReanalyze,
  onSaveToArchive,
}: ResultCardProps) {
  const [copied, setCopied] = useState(false);
  const [showArchiveForm, setShowArchiveForm] = useState(false);
  const [savingArchive, setSavingArchive] = useState(false);
  const [savedArchive, setSavedArchive] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [editYear, setEditYear] = useState(result.year ? String(result.year) : '');
  const [editArtist, setEditArtist] = useState(result.artist ?? '');
  const [editCommission, setEditCommission] = useState(result.commission ?? '');
  const [editMotto, setEditMotto] = useState(result.motto ?? '');
  const [editSection, setEditSection] = useState(result.section ?? '');
  const [editCategory, setEditCategory] = useState<FallaCategory>(
    result.category === 'desconocido' ? 'grande' : result.category
  );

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

  // Merge strictly relevant links cleanly without duplication
  const relatedLinks: Array<{ title: string; url: string; source?: string; specialist?: boolean }> = [];
  const seenUrls = new Set<string>();
  for (const m of result.lensMatches ?? []) {
    if (!seenUrls.has(m.link)) {
      seenUrls.add(m.link);
      relatedLinks.push({
        title: m.title,
        url: m.link,
        source: m.source,
        specialist: m.isSpecialistSource,
      });
    }
  }
  for (const s of result.sources) {
    if (!seenUrls.has(s.url)) {
      seenUrls.add(s.url);
      relatedLinks.push({ title: s.title, url: s.url });
    }
  }

  const showAlternativesUpfront = result.confidence === 'baja' && result.alternatives.length > 0;
  const hasSecondaryDetails = Boolean(
    result.visualClues.length > 0 ||
      result.catalogCrossCheck ||
      (!showAlternativesUpfront && result.alternatives.length > 0) ||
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

      {/* Minimal top status & actions */}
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

      {/* Single calm honesty notice if needed */}
      {result.uncertainNotice && (
        <div className={`subtle-banner ${result.confidence === 'baja' ? 'low' : 'medium'}`}>
          <AlertTriangle size={15} className="notice-icon" />
          <span>{result.uncertainNotice}</span>
        </div>
      )}

      {/* The 3 Core Answers — clean editorial hierarchy */}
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

      {/* Quiet inline metadata (Lema, Sección, Premio) */}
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

      {/* Clean summary directly on surface */}
      {result.summary && <p className="summary-text">{result.summary}</p>}

      {/* Candidates upfront ONLY when confidence is low */}
      {showAlternativesUpfront && (
        <div className="sub-section">
          <h3 className="section-heading">{t.alternativesTitle}</h3>
          <div className="alternatives-grid">
            {result.alternatives.map((alt, idx) => (
              <div key={idx} className="alternative-card">
                <div className="alternative-head">
                  <strong>{alt.commission ?? t.unconfirmed}</strong>
                  {alt.year && <span className="alt-year">{alt.year}</span>}
                </div>
                {alt.artist && <div className="alt-artist">{alt.artist}</div>}
                {alt.reason && <p className="alt-reason">{alt.reason}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Strictly relevant pages for this falla (only when present) */}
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

      {/* Progressive Disclosure: Secondary details & Save action */}
      <div className="result-secondary-bar">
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

              {!showAlternativesUpfront && result.alternatives.length > 0 && (
                <div className="details-block">
                  <h4>{t.alternativesTitle}</h4>
                  <div className="alternatives-grid">
                    {result.alternatives.map((alt, idx) => (
                      <div key={idx} className="alternative-card">
                        <div className="alternative-head">
                          <strong>{alt.commission ?? t.unconfirmed}</strong>
                          {alt.year && <span className="alt-year">{alt.year}</span>}
                        </div>
                        {alt.artist && <div className="alt-artist">{alt.artist}</div>}
                        {alt.reason && <p className="alt-reason">{alt.reason}</p>}
                      </div>
                    ))}
                  </div>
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

              {(result.matchSource === 'local_archive' ||
                result.matchSource === 'reference_catalog') &&
                onForceAiReanalyze &&
                image && (
                  <div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={onForceAiReanalyze}
                      disabled={isAnalyzing}
                    >
                      <RefreshCw size={13} className={isAnalyzing ? 'spin' : ''} />
                      {t.forceAiReanalyze}
                    </button>
                  </div>
                )}
            </div>
          </details>
        )}

        {canSaveToArchive && (
          <div className="archive-inline-area">
            {savedArchive ? (
              <span className="archive-saved-ok">
                <Check size={14} />
                {t.savedToArchiveDone}
              </span>
            ) : !showArchiveForm ? (
              <button
                type="button"
                className="text-action-btn"
                onClick={() => setShowArchiveForm(true)}
              >
                <BookmarkPlus size={14} />
                {t.saveToArchiveTitle}
              </button>
            ) : (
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
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={savingArchive}
                  >
                    {t.saveToArchiveButton}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
