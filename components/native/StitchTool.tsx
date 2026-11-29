"use client";

// The stitcher tool itself — one bounded card, one main path: drop photos,
// press the primary, see and download the result beside the settings that
// change it. The pipeline is the site's own code (lib/stitch): phase
// correlation alignment + seam blending, entirely in this tab.
import { useCallback, useEffect, useRef, useState } from "react";
import type { LoadedPhoto, StitchProgress, StitchResult } from "../../lib/stitch/browser";
import {
  StitchError,
  exportPanorama,
  loadPhoto,
  renderOutput,
  stitchPanorama,
} from "../../lib/stitch/browser";
import type { UiStrings } from "../../lib/ui-strings";
import { bucketOf, reportEvent } from "../../lib/events";

type Phase = "ready" | "working" | "done";
type StageKey = "read" | "align" | "blend";
type Thumb = { id: string; name: string; width: number; height: number; url: string };

const STAGES: StageKey[] = ["read", "align", "blend"];
const PREVIEW_WIDTH = 1400;
const MAX_PHOTOS = 10;
const WIDTH_CHOICES = [10000, 8000, 6000, 4000, 2000];

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ""));
}

export default function StitchTool({ t, sampleUrls }: { t: UiStrings; sampleUrls: string[] }) {
  const [phase, setPhase] = useState<Phase>("ready");
  const [thumbs, setThumbs] = useState<Thumb[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [stage, setStage] = useState<StageKey>("read");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState<StitchResult | null>(null);
  const [preview, setPreview] = useState<{ url: string; width: number; height: number } | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [format, setFormat] = useState<"image/jpeg" | "image/png">("image/jpeg");
  const [quality, setQuality] = useState(88);
  const [targetWidth, setTargetWidth] = useState(0);
  const [busy, setBusy] = useState(false);

  const photosRef = useRef<LoadedPhoto[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  const ready = thumbs.length >= 2;

  const revokePreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  };

  useEffect(() => revokePreview, []);

  const addFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const all = Array.from(fileList);
      const images = all.filter((f) => f.type.startsWith("image/"));
      const capped = images.slice(0, MAX_PHOTOS);
      const nextNotes: string[] = [];
      if (images.length > MAX_PHOTOS) nextNotes.push(fill(t.tool.tooMany, { n: images.length }));
      if (all.length > images.length) {
        const rejected = all.find((f) => !f.type.startsWith("image/"));
        if (rejected) nextNotes.push(fill(t.tool.fileRejected, { name: rejected.name }));
      }
      const loaded: LoadedPhoto[] = [];
      const nextThumbs: Thumb[] = [];
      for (const file of capped) {
        try {
          const photo = await loadPhoto(file);
          loaded.push(photo);
          nextThumbs.push({
            id: `${photo.name}-${photo.width}x${photo.height}-${nextThumbs.length}`,
            name: photo.name,
            width: photo.width,
            height: photo.height,
            url: photo.url,
          });
        } catch {
          nextNotes.push(fill(t.tool.fileRejected, { name: file.name }));
        }
      }
      revokePreview();
      photosRef.current = loaded;
      setThumbs(nextThumbs);
      setNotes(nextNotes);
      setResult(null);
      setPreview(null);
      setWarnings([]);
      setError(null);
      setHint(null);
      zoneRef.current?.classList.remove("blocked");
      setPhase("ready");
    },
    [t],
  );

  const start = useCallback(async () => {
    if (thumbs.length < 2) {
      setHint(t.tool.needsPhotos);
      inputRef.current?.focus();
      zoneRef.current?.classList.add("nudge");
      zoneRef.current?.classList.add("blocked");
      window.setTimeout(() => zoneRef.current?.classList.remove("nudge"), 900);
      return;
    }
    setPhase("working");
    setError(null);
    setStage("read");
    setProgress({ done: 0, total: thumbs.length });
    // The plan's measurement (prd.md §5): the core action started, with the
    // photo count and the stitcher's only mode. Nothing about the photos
    // themselves — no name, no content — ever goes out.
    const photoCount = thumbs.length;
    const startedAt = performance.now();
    reportEvent("task_start", { photo_count: photoCount, mode: "auto" });
    try {
      const res = await stitchPanorama(photosRef.current, (u: StitchProgress) => {
        setStage(u.stage === "done" ? "blend" : u.stage);
        setProgress({ done: u.index, total: u.total });
      });
      const previewCanvas = renderOutput(res, Math.min(PREVIEW_WIDTH, res.width));
      const blob = await new Promise<Blob | null>((resolve) =>
        previewCanvas.toBlob(resolve, "image/jpeg", 0.85),
      );
      if (!blob) throw new StitchError("The preview could not be rendered.");
      revokePreview();
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      setResult(res);
      setPreview({ url, width: previewCanvas.width, height: previewCanvas.height });
      setWarnings(
        res.warnings.map((w) => (/tilt|straight/i.test(w.text) ? t.warnings.tilt : t.warnings.lowConfidence)),
      );
      // The result preview is on screen: the core action finished.
      reportEvent("task_complete", {
        photo_count: photoCount,
        duration_bucket: bucketOf(
          (performance.now() - startedAt) / 1000,
          [
            [2, "<2s"],
            [5, "2-5s"],
            [15, "5-15s"],
            [60, "15-60s"],
          ],
          "60s+",
        ),
        fallback: false,
      });
      setPhase("done");
    } catch (err) {
      setError(err instanceof StitchError ? err.message : t.errors.errorGeneric);
      setPhase("ready");
    }
  }, [t, thumbs.length]);

  const download = useCallback(async () => {
    if (!result) return;
    setBusy(true);
    try {
      const out = await exportPanorama(result, format, quality / 100, targetWidth || result.width);
      // The visitor downloaded the watermark-free result.
      reportEvent("export", {
        format: format === "image/png" ? "png" : "jpeg",
        bytes_bucket: bucketOf(
          out.blob.size,
          [
            [1_000_000, "<1MB"],
            [5_000_000, "1-5MB"],
            [20_000_000, "5-20MB"],
          ],
          "20MB+",
        ),
      });
      const url = URL.createObjectURL(out.blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `stitchpano-panorama.${format === "image/png" ? "png" : "jpg"}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } finally {
      setBusy(false);
    }
  }, [format, quality, result, targetWidth]);

  const loadSamples = useCallback(async () => {
    setNotes([t.tool.sampleLoading]);
    try {
      const files: File[] = [];
      for (const url of sampleUrls) {
        const res = await fetch(url);
        if (!res.ok) throw new Error(String(res.status));
        const blob = await res.blob();
        files.push(new File([blob], url.split("/").pop() ?? "sample.jpg", { type: blob.type || "image/jpeg" }));
      }
      await addFiles(files);
      setNotes([]);
    } catch {
      setNotes([t.tool.sampleError]);
    }
  }, [addFiles, sampleUrls, t]);

  const reset = () => {
    revokePreview();
    photosRef.current = [];
    setThumbs([]);
    setNotes([]);
    setResult(null);
    setPreview(null);
    setWarnings([]);
    setError(null);
    setPhase("ready");
  };

  const stageOrder = STAGES.indexOf(stage);
  const overall =
    phase === "done"
      ? 100
      : stage === "read"
        ? Math.round((progress.total ? progress.done / progress.total : 0) * 30)
        : stage === "align"
          ? 30 + Math.round((progress.total ? progress.done / progress.total : 0) * 50)
          : 85;
  const stageState = (key: StageKey): "done" | "active" | "pending" =>
    phase === "done" || STAGES.indexOf(key) < stageOrder
      ? "done"
      : STAGES.indexOf(key) === stageOrder
        ? "active"
        : "pending";
  const progressLine =
    phase === "done"
      ? t.result.doneHeading
      : stage === "read"
        ? fill(t.tool.readProgress, { done: progress.done, total: progress.total })
        : stage === "align"
          ? fill(t.tool.alignProgress, { done: progress.done, total: progress.total })
          : t.tool.blendLabel;
  const stageName = (key: StageKey) =>
    key === "read" ? t.tool.stageRead : key === "align" ? t.tool.stageAlign : t.tool.stageBlend;

  return (
    <>
      <section
      className="tool"
      id="stitch"
      data-tool="stitch-photos"
      data-capability="stitch-photos"
      data-operation="file-transform"
      data-tool-state={phase}
      data-state={phase === "working" ? "working" : result ? "success" : error || hint ? "error" : "empty"}
      aria-label={t.tool.toolAria}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        tabIndex={-1}
        className="hidden-input"
        data-tool-input="photos"
        aria-label={t.tool.chooseFiles}
        onChange={(e) => {
          if (e.target.files?.length) void addFiles(e.target.files);
          e.target.value = "";
        }}
      />

      <div className="tool-col">
        <div className="col-head">
          <strong>{t.tool.inputLabel}</strong>
          <span className="meta">{thumbs.length ? fill(t.tool.countLabel, { count: thumbs.length }) : null}</span>
        </div>

        {phase === "ready" ? (
          <div
            className="zone"
            ref={zoneRef}
            onDrop={(e) => {
              e.preventDefault();
              zoneRef.current?.classList.remove("dragging");
              if (e.dataTransfer.files.length) void addFiles(e.dataTransfer.files);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              zoneRef.current?.classList.add("dragging");
            }}
            onDragLeave={() => zoneRef.current?.classList.remove("dragging")}
          >
            <strong className="zone-title">{t.tool.zoneTitle}</strong>
            <p className="zone-hint">{t.tool.zoneHint}</p>
            <div className="zone-actions">
              <button type="button" className="button button-choose" onClick={() => inputRef.current?.click()}>
                {t.tool.chooseFiles}
              </button>
              <button
                type="button"
                className="button button-primary"
                data-tool-primary
                data-jtbd-action="stitch"
                aria-disabled={!ready}
                onClick={() => void start()}
              >
                {ready ? t.tool.primaryReady : t.tool.primaryNotReady}
              </button>
            </div>
            {hint ? (
              <p className="zone-error" role="alert">{hint}</p>
            ) : null}
          </div>
        ) : null}

        {phase !== "ready" ? (
          <div className="progress" role="progressbar" aria-label={t.tool.progressAria} aria-valuemin={0} aria-valuemax={100} aria-valuenow={overall}>
            <div className="bar">
              <span style={{ width: `${overall}%` }} />
            </div>
            <ol className="stages">
              {STAGES.map((key) => (
                <li key={key} data-stage={stageState(key)}>
                  {stageName(key)}
                </li>
              ))}
            </ol>
            <p className="meta" aria-live="polite">{progressLine}</p>
          </div>
        ) : null}

        {thumbs.length ? (
          <ul className="thumbs">
            {thumbs.map((th) => (
              <li key={th.id}>
                <img src={th.url} alt="" width={76} height={57} loading="lazy" />
                <span className="name">{th.name}</span>
                <span className="dims">
                  {th.width} × {th.height}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        {phase === "done" ? (
          <button type="button" className="button button-secondary" onClick={reset}>
            {t.tool.stitchAgain}
          </button>
        ) : null}

        {notes.length ? (
          <ul className="notes" aria-live="polite">
            {notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        ) : null}

        {phase === "ready" ? (
          <button type="button" className="quiet-link" onClick={() => void loadSamples()}>
            {t.tool.sampleLabel}
          </button>
        ) : null}
      </div>

      <div className="tool-seam" aria-hidden="true" />

      <div className="tool-col bay" data-tool-output="panorama">
        <div className="col-head">
          <strong>{t.tool.resultLabel}</strong>
        </div>

        {phase === "done" && result && preview ? (
          <div className="result">
            <div className="canvasbox">
              <img src={preview.url} alt={t.result.resultAlt} width={preview.width} height={preview.height} />
            </div>
            <p className="meta">
              {fill(t.result.resultMeta, { width: result.width, height: result.height })} ·{" "}
              {result.pairs.length === 1 ? t.result.seamSingular : fill(t.result.seamsPlural, { pairs: result.pairs.length })}
            </p>
            {warnings.length ? (
              <ul className="warnings">
                {warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            ) : null}
            <div className="export">
              <div className="export-field">
                <span className="label" id="format-label">
                  {t.result.formatLabel}
                </span>
                <div className="seg" role="group" aria-labelledby="format-label">
                  <button type="button" aria-pressed={format === "image/jpeg"} onClick={() => setFormat("image/jpeg")}>
                    {t.result.formatJpeg}
                  </button>
                  <button type="button" aria-pressed={format === "image/png"} onClick={() => setFormat("image/png")}>
                    {t.result.formatPng}
                  </button>
                </div>
              </div>
              <div className="export-field slider-field" data-muted={format !== "image/jpeg" || undefined}>
                <label htmlFor="jpeg-quality">{t.result.qualityLabel}</label>
                <input
                  id="jpeg-quality"
                  type="range"
                  min={60}
                  max={100}
                  step={1}
                  value={quality}
                  disabled={format !== "image/jpeg"}
                  onChange={(e) => setQuality(Number(e.target.value))}
                />
                <output htmlFor="jpeg-quality">{quality}</output>
              </div>
              <div className="export-field">
                <label htmlFor="output-width">{t.result.widthLabel}</label>
                <select
                  id="output-width"
                  className="select"
                  value={targetWidth}
                  onChange={(e) => setTargetWidth(Number(e.target.value))}
                >
                  <option value={0}>{t.result.widthFull}</option>
                  {WIDTH_CHOICES.filter((w) => w < result.width).map((w) => (
                    <option key={w} value={w}>
                      {fill(t.result.widthPx, { px: w })}
                    </option>
                  ))}
                </select>
              </div>
              <button type="button" className="button button-primary" data-tool-download onClick={() => void download()} disabled={busy}>
                {busy ? t.result.exporting : t.result.download}
              </button>
            </div>
          </div>
        ) : (
          <div className="canvasbox placeholder">
            <p>{phase === "working" ? t.tool.workingBayHint : t.tool.emptyHint}</p>
          </div>
        )}
      </div>

      {error ? (
        <div className="error-panel" role="alert" data-tool-error>
          <strong>{t.errors.errorTitle}</strong>
          <p>{error}</p>
          <p>{t.errors.errorHelp}</p>
          <ul>
            <li>{t.errors.errorRetryFewer}</li>
            <li>{t.errors.errorReshootTips}</li>
            <li>
              <a href={t.errors.errorContactHref}>{t.errors.errorContact}</a>
            </li>
          </ul>
        </div>
      ) : null}

      </section>
      <p className="tool-note">{t.tool.privacyNote}</p>
    </>
  );
}
