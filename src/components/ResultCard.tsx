import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookmarkPlus,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Eye,
  ExternalLink,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Landmark,
  MapPin,
  Palette,
  Quote,
  RefreshCw,
  RotateCcw,
  ScanSearch,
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
      `FallaID · Ficha de monumento`,
      `${t.resultYear}: ${yearDisplay} (${t.certaintyLabels[certainty.year]})`,
      `${t.resultArtist}: ${result.artist ?? t.unconfirmed} (${t.certaintyLabels[certainty.artist]})`,
      `${t.resultCommission}: ${result.commission ?? t.unconfirmed} (${t.certaintyLabels[certainty.commission]})`,
    ];
    if (result.motto) lines.push(`${t.mottoLabel}: «${result.motto}»`);
    if (result.section) lines.push(`${t.sectionLabel}: ${result.section}`);
    if (result.award) lines.push(`${t.awardLabel}: ${result.award}`);
    if (result.summary) lines.push('', result.summary);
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
        await navigator.share({ title: 'FallaID · Falla de València', text });
        return;
      } catch {
        // User cancelled or unsupported; fallback to WhatsApp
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
      setSaveError(err instanceof Error ? err.message : 'No se pudo guardar en el archivo.');
    } finally {
      setSavingArchive(false);
    }
  };

  if (!result.isFalla) {
    return (
      <section className="panel result-panel not-falla-card">
        <div className="not-falla-icon">
          <ShieldAlert size={28} />
        </div>
        <h2>{t.notFallaTitle}</h2>
        <p>{result.nonFallaReason || t.notFallaFallback}</p>
        <button type="button" className="btn btn-primary" onClick={onNewAnalysis}>
          <RotateCcw size={16} />
          {t.newAnalysis}
        </button>
      </section>
    );
  }

  return (
    <section className="panel result-panel">
      {isExample && (
        <div className="example-banner">
          <Sparkles size={15} />
          <span>{t.exampleNotice}</span>
        </div>
      )}

      {result.uncertainNotice && (
        <div className={`honesty-banner ${result.confidence === 'baja' ? 'low' : 'medium'}`}>
          <AlertTriangle size={17} className="notice-icon" />
          <span>{result.uncertainNotice}</span>
        </div>
      )}

      {result.catalogCrossCheck && (
        <div className="crosscheck-banner">
          <CheckCircle2 size={16} className="notice-icon" />
          <span>{result.catalogCrossCheck}</span>
        </div>
      )}

      <div className="result-topbar">
        <div className="result-badges">
          <span className={`confidence-pill ${result.confidence}`}>
            {t.confidenceNames[result.confidence]} · {result.confidenceScore}%
          </span>
          <span className="meta-pill">{t.categoryNames[result.category]}</span>
          <span className="meta-pill grounded">
            <Database size={12} />
            {t.matchSourceLabels[result.matchSource]}
          </span>
          {result.searchGrounded && (
            <span className="meta-pill grounded">
              <Globe size={12} />
              {t.groundedBadge}
            </span>
          )}
        </div>

        <div className="result-actions">
          {(result.matchSource === 'local_archive' ||
            result.matchSource === 'reference_catalog') &&
            onForceAiReanalyze &&
            image && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onForceAiReanalyze}
                disabled={isAnalyzing}
              >
                <RefreshCw size={14} className={isAnalyzing ? 'spin' : ''} />
                {t.forceAiReanalyze}
              </button>
            )}
          <button type="button" className="btn btn-ghost" onClick={handleCopy}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? t.copiedCard : t.copyCard}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void handleShare()}
            title="Compartir / WhatsApp"
          >
            <Share2 size={15} />
          </button>
          <button type="button" className="btn btn-secondary" onClick={onNewAnalysis}>
            <RotateCcw size={15} />
            {t.newAnalysis}
          </button>
        </div>
      </div>

      {/* Three primary requested answers with individual certainty indicators */}
      <div className="pillars-grid">
        <article className="pillar-card year-pillar">
          <div className="pillar-head-row">
            <div className="pillar-label">
              <Calendar size={15} />
              <span>{t.resultYear}</span>
            </div>
            <span className={`certainty-tag ${certainty.year}`}>
              {t.certaintyLabels[certainty.year]}
            </span>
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
            <div className="pillar-label">
              <Palette size={15} />
              <span>{t.resultArtist}</span>
            </div>
            <span className={`certainty-tag ${certainty.artist}`}>
              {t.certaintyLabels[certainty.artist]}
            </span>
          </div>
          <div className={`pillar-value ${!result.artist ? 'muted' : ''}`}>
            {result.artist ?? t.unconfirmed}
          </div>
        </article>

        <article className="pillar-card">
          <div className="pillar-head-row">
            <div className="pillar-label">
              <Landmark size={15} />
              <span>{t.resultCommission}</span>
            </div>
            <span className={`certainty-tag ${certainty.commission}`}>
              {t.certaintyLabels[certainty.commission]}
            </span>
          </div>
          <div className={`pillar-value ${!result.commission ? 'muted' : ''}`}>
            {result.commission ?? t.unconfirmed}
          </div>
          {(result.commissionNumber || result.neighborhood) && (
            <span className="pillar-sub">
              {result.commissionNumber ? `Censo nº ${result.commissionNumber}` : ''}
              {result.commissionNumber && result.neighborhood ? ' · ' : ''}
              {result.neighborhood ?? ''}
            </span>
          )}
        </article>
      </div>

      {/* Extra details strip */}
      {(result.motto || result.section || result.award || result.neighborhood) && (
        <div className="details-strip">
          {result.motto && (
            <div className="detail-item">
              <span className="detail-label">
                <Quote size={13} />
                {t.mottoLabel}
              </span>
              <span className="detail-value motto-text">«{result.motto}»</span>
            </div>
          )}
          {result.section && (
            <div className="detail-item">
              <span className="detail-label">{t.sectionLabel}</span>
              <span className="detail-value">{result.section}</span>
            </div>
          )}
          {result.award && (
            <div className="detail-item">
              <span className="detail-label">
                <Award size={13} />
                {t.awardLabel}
              </span>
              <span className="detail-value award-text">{result.award}</span>
            </div>
          )}
          {result.neighborhood && !result.commissionNumber && (
            <div className="detail-item">
              <span className="detail-label">
                <MapPin size={13} />
                {t.neighborhoodLabel}
              </span>
              <span className="detail-value">{result.neighborhood}</span>
            </div>
          )}
        </div>
      )}

      {/* Summary & visual clues */}
      <div className="analysis-columns">
        <div className="analysis-box">
          <h3>{t.summaryTitle}</h3>
          <p className="summary-text">{result.summary}</p>
        </div>

        {result.visualClues.length > 0 && (
          <div className="analysis-box">
            <h3>
              <Eye size={16} />
              {t.cluesTitle}
            </h3>
            <ul className="clues-list">
              {result.visualClues.map((clue, index) => (
                <li key={index}>{clue}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Alternative candidates */}
      {result.alternatives.length > 0 && (
        <div className="sub-section">
          <h3>
            <HelpCircle size={16} />
            {t.alternativesTitle}
          </h3>
          <div className="alternatives-grid">
            {result.alternatives.map((alt, idx) => (
              <div key={idx} className="alternative-card">
                <div className="alternative-head">
                  <strong>{alt.commission ?? t.unconfirmed}</strong>
                  {alt.year && <span className="alt-year">{alt.year}</span>}
                </div>
                {alt.artist && <div className="alt-artist">{alt.artist}</div>}
                {alt.motto && <div className="alt-motto">«{alt.motto}»</div>}
                {alt.reason && <p className="alt-reason">{alt.reason}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Local Reference Image Bank matches (Wikimedia / Bocetos) */}
      {result.referenceMatches && result.referenceMatches.length > 0 && (
        <div className="sub-section">
          <h3>
            <ImageIcon size={16} />
            {t.referenceMatchesTitle}
          </h3>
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
                  <div className="alt-artist">
                    {ref.year ?? '—'} · {ref.source === 'wikimedia' ? 'Wikimedia' : 'Boceto'}
                  </div>
                </div>
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Nearby official València Open Data commissions (when GPS matched) */}
      {result.nearbyCommissions && result.nearbyCommissions.length > 0 && (
        <div className="sub-section">
          <h3>
            <MapPin size={16} />
            {t.nearbyCommissionsTitle}
          </h3>
          <div className="alternatives-grid">
            {result.nearbyCommissions.slice(0, 4).map((c) => (
              <div key={c.id} className="alternative-card">
                <div className="alternative-head">
                  <strong>{c.commission}</strong>
                  <span className="alt-year">{c.distanceMeters} m</span>
                </div>
                <div className="alt-artist">
                  {c.category === 'infantil' ? 'Infantil' : 'Grande'} · Censo #{c.censoId}
                  {c.section ? ` · Sec. ${c.section}` : ''}
                </div>
                {c.artist && (
                  <p className="alt-reason">
                    Catálogo {c.year ?? ''}: {c.artist}
                    {c.motto ? ` («${c.motto}»)` : ''}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SerpApi Google Lens reverse visual matches */}
      {result.lensMatches && result.lensMatches.length > 0 && (
        <div className="sub-section">
          <h3>
            <ScanSearch size={16} />
            {t.lensMatchesTitle}
          </h3>
          <div className="lens-cards-list">
            {result.lensMatches.slice(0, 8).map((m, idx) => (
              <a
                key={idx}
                href={m.link}
                target="_blank"
                rel="noopener noreferrer"
                className={`lens-match-row ${m.isSpecialistSource ? 'specialist' : ''}`}
              >
                <div className="lens-match-head">
                  {m.isSpecialistSource && (
                    <span className="specialist-pill">{t.specialistTag}</span>
                  )}
                  <strong>{m.title}</strong>
                  {m.source && <span className="lens-source-domain">({m.source})</span>}
                  <ExternalLink size={12} className="lens-ext-icon" />
                </div>
                {m.pageSnippet && <p className="lens-page-snippet">{m.pageSnippet}</p>}
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Grounding web sources */}
      {result.sources.length > 0 && (
        <div className="sub-section">
          <h3>
            <Globe size={16} />
            {t.sourcesTitle}
          </h3>
          <div className="sources-list">
            {result.sources.map((src, idx) => (
              <a
                key={idx}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="source-chip"
              >
                <span>{src.title}</span>
                <ExternalLink size={12} />
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Save / train local SQLite visual database */}
      {!isExample && image && onSaveToArchive && result.matchSource !== 'local_archive' && (
        <div className="archive-cta-box">
          {savedArchive ? (
            <div className="archive-saved-ok">
              <Check size={16} />
              <span>{t.savedToArchiveDone}</span>
            </div>
          ) : !showArchiveForm ? (
            <div className="archive-cta-row">
              <div>
                <strong>{t.saveToArchiveTitle}</strong>
                <p>{t.saveToArchiveSubtitle}</p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowArchiveForm(true)}
              >
                <BookmarkPlus size={15} />
                {t.saveToArchiveButton}
              </button>
            </div>
          ) : (
            <form onSubmit={handleArchiveSubmit} className="archive-edit-form">
              <strong>{t.saveToArchiveTitle}</strong>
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
                    placeholder="Ej. Convento Jerusalén - Matemático Marzal"
                  />
                </label>
                <label>
                  <span>{t.resultArtist}</span>
                  <input
                    type="text"
                    value={editArtist}
                    onChange={(e) => setEditArtist(e.target.value)}
                    placeholder="Ej. David Sánchez Llongo"
                  />
                </label>
                <label>
                  <span>{t.mottoLabel}</span>
                  <input
                    type="text"
                    value={editMotto}
                    onChange={(e) => setEditMotto(e.target.value)}
                    placeholder="Lema de la falla"
                  />
                </label>
                <label>
                  <span>{t.sectionLabel}</span>
                  <input
                    type="text"
                    value={editSection}
                    onChange={(e) => setEditSection(e.target.value)}
                    placeholder="Sección Especial, 1ªA…"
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
                  {t.settingsClose}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={savingArchive}
                >
                  <BookmarkPlus size={14} />
                  {t.saveToArchiveButton}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Transparent diagnostics strip so the user sees every free source checked */}
      {result.diagnostics && (
        <div className="diagnostics-strip">
          <span
            className={`diag-pill ${
              result.diagnostics.lensStatus === 'ok'
                ? 'ok'
                : result.diagnostics.lensStatus === 'error'
                  ? 'err'
                  : 'neutral'
            }`}
            title={result.diagnostics.lensError || ''}
          >
            Google Lens Fallas:{' '}
            {result.diagnostics.lensStatus === 'ok'
              ? `${result.diagnostics.lensMatchesCount} falleras (${result.diagnostics.lensEnrichedPages} páginas leídas)`
              : result.diagnostics.lensStatus === 'no_matches'
                ? '0 falleras'
                : result.diagnostics.lensStatus === 'error'
                  ? `Error (${result.diagnostics.lensError?.slice(0, 60) ?? 'SerpApi'})`
                  : 'No usado'}
          </span>
          {result.diagnostics.detectivePassUsed && (
            <span className="diag-pill ok">
              Búsqueda por motivo: {result.diagnostics.detectiveCatalogHits ?? 0} en BD +{' '}
              {result.diagnostics.detectiveWebHits ?? 0} en web fallera
            </span>
          )}
          <span className={`diag-pill ${result.diagnostics.geminiSearchUsed ? 'ok' : 'neutral'}`}>
            Google Search:{' '}
            {result.diagnostics.geminiSearchUsed ? 'Activo' : 'Sin búsqueda (cuota gratuita)'}
          </span>
          <span className="diag-pill neutral">
            Banco local: {result.diagnostics.localImagesChecked} fotos (0 tokens)
          </span>
          <span className={`diag-pill ${result.diagnostics.gpsNearbyCount > 0 ? 'ok' : 'neutral'}`}>
            GPS Open Data:{' '}
            {result.diagnostics.gpsNearbyCount > 0
              ? `${result.diagnostics.gpsNearbyCount} cercanas`
              : 'Sin GPS'}
          </span>
        </div>
      )}

      <footer className="result-footer">
        <span>
          {result.providerUsed === 'local' ? 'Local SQLite' : 'Google Gemini'} · {result.modelUsed}
        </span>
      </footer>
    </section>
  );
}
