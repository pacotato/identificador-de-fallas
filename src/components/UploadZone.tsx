import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Crop,
  ImagePlus,
  Loader2,
  MapPin,
  Calendar,
  RotateCw,
  Sparkles,
  Trash2,
  Upload,
  RefreshCw,
  X,
} from 'lucide-react';
import type { Language, OfficialFallaRecord, PreparedImage } from '../types';
import type { Translations } from '../i18n';
import { getExampleLabel, type ExampleFalla } from '../data/examples';
import { cropPreparedImage, rotatePreparedImage } from '../utils/image';

export interface ManualLocation {
  commission: string;
  lat: number;
  lng: number;
}

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface UploadZoneProps {
  t: Translations;
  language: Language;
  image: PreparedImage | null;
  secondaryImage: PreparedImage | null;
  onSecondaryFileSelected: (file: File) => void;
  onClearSecondaryImage: () => void;
  onUpdateImage: (next: PreparedImage) => void;
  manualLocation: ManualLocation | null;
  onManualLocationChange: (loc: ManualLocation | null) => void;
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
  secondaryImage,
  onSecondaryFileSelected,
  onClearSecondaryImage,
  onUpdateImage,
  manualLocation,
  onManualLocationChange,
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
  const secondaryInputRef = useRef<HTMLInputElement>(null);
  const previewImgRef = useRef<HTMLImageElement>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);

  // Manual crop & rotate state
  const [cropMode, setCropMode] = useState(false);
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [transforming, setTransforming] = useState(false);

  // Manual location autocomplete state
  const [locQuery, setLocQuery] = useState('');
  const [locResults, setLocResults] = useState<ManualLocation[]>([]);
  const [locOpen, setLocOpen] = useState(false);

  useEffect(() => {
    setCropMode(false);
    setCropRect(null);
  }, [image?.previewUrl]);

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

  const handleRotate = async () => {
    if (!image || transforming || isAnalyzing) return;
    setTransforming(true);
    try {
      const next = await rotatePreparedImage(image);
      onUpdateImage(next);
    } finally {
      setTransforming(false);
    }
  };

  const getRelPoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = previewImgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleCropPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropMode) return;
    const pt = getRelPoint(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = pt;
    setCropRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handleCropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropMode || !dragStartRef.current) return;
    const pt = getRelPoint(e);
    if (!pt) return;
    const start = dragStartRef.current;
    setCropRect({
      x: Math.min(start.x, pt.x),
      y: Math.min(start.y, pt.y),
      w: Math.abs(pt.x - start.x),
      h: Math.abs(pt.y - start.y),
    });
  };

  const handleCropPointerUp = () => {
    dragStartRef.current = null;
  };

  const handleApplyCrop = async () => {
    if (!image || !cropRect || cropRect.w < 0.08 || cropRect.h < 0.08 || transforming) return;
    setTransforming(true);
    try {
      const next = await cropPreparedImage(image, cropRect);
      onUpdateImage(next);
      setCropMode(false);
      setCropRect(null);
    } finally {
      setTransforming(false);
    }
  };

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
      <input
        ref={secondaryInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onSecondaryFileSelected(f);
          e.target.value = '';
        }}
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
          <div className={`preview-frame ${cropMode ? 'crop-active' : ''}`}>
            <div
              className="preview-crop-surface"
              onPointerDown={handleCropPointerDown}
              onPointerMove={handleCropPointerMove}
              onPointerUp={handleCropPointerUp}
              onPointerCancel={handleCropPointerUp}
            >
              <img
                ref={previewImgRef}
                src={image.previewUrl}
                alt={image.fileName}
                className="preview-img"
                draggable={false}
              />
              {cropMode && cropRect && cropRect.w > 0.01 && cropRect.h > 0.01 && (
                <div
                  className="crop-selection-box"
                  style={{
                    left: `${cropRect.x * 100}%`,
                    top: `${cropRect.y * 100}%`,
                    width: `${cropRect.w * 100}%`,
                    height: `${cropRect.h * 100}%`,
                  }}
                />
              )}
            </div>
          </div>

          {!isExample && !isHistoryView && !isAnalyzing && (
            <div className="image-tools-bar">
              {!cropMode ? (
                <>
                  <button
                    type="button"
                    className="img-tool-btn"
                    onClick={() => void handleRotate()}
                    disabled={transforming}
                  >
                    <RotateCw size={13} />
                    {t.rotatePhoto}
                  </button>
                  <button
                    type="button"
                    className="img-tool-btn"
                    onClick={() => {
                      setCropMode(true);
                      setCropRect(null);
                    }}
                    disabled={transforming}
                  >
                    <Crop size={13} />
                    {t.cropPhoto}
                  </button>
                </>
              ) : (
                <>
                  <span className="crop-hint-text">{t.cropHint}</span>
                  <div className="crop-action-btns">
                    <button
                      type="button"
                      className="img-tool-btn primary"
                      onClick={() => void handleApplyCrop()}
                      disabled={!cropRect || cropRect.w < 0.08 || cropRect.h < 0.08 || transforming}
                    >
                      <Check size={13} />
                      {t.applyCrop}
                    </button>
                    <button
                      type="button"
                      className="img-tool-btn"
                      onClick={() => {
                        setCropMode(false);
                        setCropRect(null);
                      }}
                    >
                      <X size={13} />
                      {t.cancelCrop}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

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

          {!isExample && !isHistoryView && (
            <div className="upload-extras-grid">
              <div className="manual-loc-field">
                <label htmlFor="manual-loc-input">
                  <MapPin size={12} /> {t.manualLocationLabel}
                </label>
                {manualLocation ? (
                  <div className="manual-loc-pill">
                    <span>{manualLocation.commission}</span>
                    <button
                      type="button"
                      onClick={() => {
                        onManualLocationChange(null);
                        setLocQuery('');
                      }}
                      aria-label={t.manualLocationClear}
                      disabled={isAnalyzing}
                    >
                      <X size={13} />
                    </button>
                  </div>
                ) : (
                  <div className="manual-loc-input-wrap">
                    <input
                      id="manual-loc-input"
                      type="text"
                      value={locQuery}
                      onChange={(e) => setLocQuery(e.target.value)}
                      onFocus={() => locResults.length > 0 && setLocOpen(true)}
                      onBlur={() => window.setTimeout(() => setLocOpen(false), 180)}
                      placeholder={t.manualLocationPlaceholder}
                      disabled={isAnalyzing}
                    />
                    {locOpen && locResults.length > 0 && (
                      <ul className="manual-loc-dropdown" role="listbox">
                        {locResults.map((opt) => (
                          <li key={opt.commission}>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                onManualLocationChange(opt);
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

              <div className="secondary-photo-field">
                <span className="secondary-photo-label">{t.secondPhotoLabel}</span>
                {secondaryImage ? (
                  <div className="secondary-photo-chip">
                    <img src={secondaryImage.thumbDataUrl} alt={secondaryImage.fileName} />
                    <span className="secondary-photo-name">{secondaryImage.fileName}</span>
                    <button
                      type="button"
                      onClick={onClearSecondaryImage}
                      aria-label={t.secondPhotoRemove}
                      disabled={isAnalyzing}
                    >
                      <X size={13} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="img-tool-btn secondary-add-btn"
                    onClick={() => secondaryInputRef.current?.click()}
                    disabled={isAnalyzing}
                  >
                    <ImagePlus size={14} />
                    {t.secondPhotoAdd}
                  </button>
                )}
              </div>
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
