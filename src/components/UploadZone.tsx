import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ImagePlus,
  Loader2,
  MapPin,
  Calendar,
  Sparkles,
  Trash2,
  Upload,
  RefreshCw,
} from 'lucide-react';
import type { Language, PreparedImage } from '../types';
import type { Translations } from '../i18n';
import { getExampleLabel, type ExampleFalla } from '../data/examples';

interface UploadZoneProps {
  t: Translations;
  language: Language;
  image: PreparedImage | null;
  hasResult: boolean;
  isExample: boolean;
  isHistoryView: boolean;
  canReanalyzeWithChanges: boolean;
  userHint: string;
  onUserHintChange: (value: string) => void;
  useExifHints: boolean;
  onUseExifHintsChange: (value: boolean) => void;
  isAnalyzing: boolean;
  onFileSelected: (file: File) => void;
  onClearImage: () => void;
  onAnalyze: () => void;
  examples: ExampleFalla[];
  onSelectExample: (example: ExampleFalla) => void;
}

export function UploadZone({
  t,
  language,
  image,
  hasResult,
  isExample,
  isHistoryView,
  canReanalyzeWithChanges,
  userHint,
  onUserHintChange,
  useExifHints,
  onUseExifHintsChange,
  isAnalyzing,
  onFileSelected,
  onClearImage,
  onAnalyze,
  examples,
  onSelectExample,
}: UploadZoneProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!isAnalyzing) {
      setStepIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setStepIdx((prev) => Math.min(prev + 1, t.analyzingSteps.length - 1));
    }, 3000);
    return () => window.clearInterval(timer);
  }, [isAnalyzing, t.analyzingSteps.length]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelected(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isAnalyzing) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  return (
    <section
      className={`panel upload-panel ${isDragging && image ? 'dragging-panel' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        if (!isAnalyzing) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={handleInputChange}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={handleInputChange}
      />

      {!image ? (
        <>
          <div
            className={`dropzone ${isDragging ? 'dragging' : ''}`}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
          >
            <div className="dropzone-icon">
              <ImagePlus size={26} strokeWidth={1.7} />
            </div>
            <h2 className="dropzone-title">{t.dropTitle}</h2>

            <div className="dropzone-buttons" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={16} />
                {t.chooseFile}
              </button>
              <button
                type="button"
                className="btn btn-secondary camera-btn"
                onClick={() => cameraInputRef.current?.click()}
              >
                <Camera size={16} />
                {t.takePhoto}
              </button>
            </div>

            <span className="paste-hint">{t.dropSubtitle}</span>
          </div>

          <div className="examples-inline">
            <span className="examples-inline-label">{t.sampleSectionTitle}:</span>
            <div className="examples-pills">
              {examples.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  className="example-pill"
                  onClick={() => onSelectExample(ex)}
                >
                  {getExampleLabel(ex, language)}
                </button>
              ))}
            </div>
          </div>
        </>
      ) : (
        <div className="preview-stage">
          <div className="preview-frame">
            <img src={image.previewUrl} alt={image.fileName} className="preview-img" />
          </div>

          {image.exif && (
            <label className="exif-row">
              <input
                type="checkbox"
                checked={useExifHints}
                onChange={(e) => onUseExifHintsChange(e.target.checked)}
                disabled={isAnalyzing}
              />
              <span className="exif-row-content">
                <span className="exif-row-label">{t.exifToggleLabel}</span>
                <span className="exif-row-meta">
                  {image.exif.dateTaken && (
                    <span>
                      <Calendar size={12} /> {image.exif.dateTaken}
                    </span>
                  )}
                  {typeof image.exif.latitude === 'number' &&
                    typeof image.exif.longitude === 'number' && (
                      <span>
                        <MapPin size={12} /> {t.exifGpsLabel}
                      </span>
                    )}
                </span>
              </span>
            </label>
          )}

          {!isExample && !isHistoryView && (
            <div className="hint-field">
              <label htmlFor="user-hint-input">{t.optionalHintLabel}</label>
              <input
                id="user-hint-input"
                type="text"
                value={userHint}
                onChange={(e) => onUserHintChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isAnalyzing && (!hasResult || canReanalyzeWithChanges)) {
                    e.preventDefault();
                    onAnalyze();
                  }
                }}
                placeholder={t.optionalHintPlaceholder}
                disabled={isAnalyzing}
                maxLength={300}
              />
            </div>
          )}

          <div className="analyze-bar">
            {!hasResult || isAnalyzing ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={onAnalyze}
                  disabled={isAnalyzing}
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 size={18} className="spin" />
                      {t.analyzingButton}
                    </>
                  ) : (
                    <>
                      <Sparkles size={18} />
                      {t.analyzeButton}
                    </>
                  )}
                </button>
                {!isAnalyzing && (
                  <div className="subtle-actions-row">
                    <button
                      type="button"
                      className="text-action-btn"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <RefreshCw size={13} />
                      {t.changePhoto}
                    </button>
                    <button
                      type="button"
                      className="text-action-btn danger-text"
                      onClick={onClearImage}
                    >
                      <Trash2 size={13} />
                      {t.clearPhoto}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                {!isExample && !isHistoryView && canReanalyzeWithChanges && (
                  <button type="button" className="btn btn-primary" onClick={onAnalyze}>
                    <Sparkles size={16} />
                    {t.reanalyzeWithNewHint}
                  </button>
                )}
                <div className="post-photo-actions">
                  <button
                    type="button"
                    className={`btn ${!isExample && !isHistoryView && canReanalyzeWithChanges ? 'btn-secondary' : 'btn-primary'}`}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={15} />
                    {isExample ? t.uploadOwnPhoto : t.uploadAnotherPhoto}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={onClearImage}>
                    <Trash2 size={15} />
                    {t.clearPhoto}
                  </button>
                </div>
                <span className="paste-hint center-hint">{t.pasteAnotherHint}</span>
              </>
            )}

            {isAnalyzing && (
              <p className="analyzing-status" aria-live="polite">
                {t.analyzingSteps[stepIdx]}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
