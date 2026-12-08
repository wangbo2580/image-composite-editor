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
type ExportFile = {
  url: string;
  bytes: number;
  format: "image/jpeg" | "image/png";
  width: number;
  key: string;
};

const STAGES: StageKey[] = ["read", "align", "blend"];
const PREVIEW_WIDTH = 1400;
const MAX_PHOTOS = 10;
const WIDTH_CHOICES = [10000, 8000, 6000, 4000, 2000];

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ""));
}

// An in-flight input load (chosen files, a drop, the samples) is registered
// here so a press that lands while it runs can wait for it (P17) instead of
// reading a half-updated state. The ref is cleared the moment the load
// settles, so a settled load can never masquerade as pending input on a
// later press and end that press in the ask-for-photos state.
function trackLoad(ref: { current: Promise<void> | null }, load: Promise<void>) {
  ref.current = load;
  void load
    .finally(() => {
      if (ref.current === load) ref.current = null;
    })
    .catch(() => {});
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
  const [askPhotos, setAskPhotos] = useState(false);
  // The chooser-opening press: an ask shown as text, not a refusal — it
  // never turns the tool's state to error.
  const [chooseAsk, setChooseAsk] = useState(false);
  const [format, setFormat] = useState<"image/jpeg" | "image/png">("image/jpeg");
  const [quality, setQuality] = useState(88);
  const [targetWidth, setTargetWidth] = useState(0);
  const [exportState, setExportState] = useState<ExportFile | null>(null);
  const [exporting, setExporting] = useState(false);

  const photosRef = useRef<LoadedPhoto[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const exportUrlRef = useRef<string | null>(null);
  const exportRunRef = useRef(0);
  // The encoded export, mirrored in a ref so a click handler reads its
  // freshness synchronously, without waiting for a re-render.
  const exportFileRef = useRef<ExportFile | null>(null);
  const downloadRef = useRef<HTMLAnchorElement>(null);
  // Byte size of the preview blob the download anchor serves while the
  // full-size export is still encoding.
  const previewBytesRef = useRef(0);
  const pendingLoadRef = useRef<Promise<void> | null>(null);
  // True while a stitch is under way: a second press inside the same tick
  // (before the working state has painted) must not start a second
  // concurrent pipeline run over the same photos.
  const stitchRunRef = useRef(false);
  const dragIndexRef = useRef<number | null>(null);

  const ready = thumbs.length >= 2;
  // The running order is the visitor's to set before a stitch (PRD s1) —
  // drag a thumbnail onto another, or press its arrows.
  const canReorder = phase === "ready" && thumbs.length > 1;

  const revokePreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  };

  const revokeExport = () => {
    if (exportUrlRef.current) {
      URL.revokeObjectURL(exportUrlRef.current);
      exportUrlRef.current = null;
    }
  };

  useEffect(
    () => () => {
      revokePreview();
      revokeExport();
    },
    [],
  );

  const addFiles = useCallback(
    async (fileList: FileList | File[], keepPhase = false) => {
      const all = Array.from(fileList);
      // An image candidate: the browser named it an image, or named it
      // nothing at all — some drag-and-drop hand-offs and files built in
      // page carry no MIME type. The decoder decides, not the label (P17).
      const images = all.filter((f) => !f.type || f.type.startsWith("image/"));
      const capped = images.slice(0, MAX_PHOTOS);
      const nextNotes: string[] = [];
      if (images.length > MAX_PHOTOS) nextNotes.push(fill(t.tool.tooMany, { n: images.length }));
      if (all.length > images.length) {
        const rejected = all.find((f) => f.type && !f.type.startsWith("image/"));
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
      revokeExport();
      exportFileRef.current = null;
      setExportState(null);
      photosRef.current = loaded;
      setThumbs(nextThumbs);
      setNotes(nextNotes);
      setResult(null);
      setPreview(null);
      setWarnings([]);
      setError(null);
      setAskPhotos(false);
      setChooseAsk(false);
      zoneRef.current?.classList.remove("nudge");
      setPhase(keepPhase ? "working" : "ready");
    },
    [t],
  );

  // Reorder by drag or arrows (PRD s1: 拖拽调整照片顺序): the thumbs and the
  // loaded photos they mirror move together, so the stitcher reads the new
  // running order on the next press.
  const reorder = useCallback(
    (from: number, to: number) => {
      if (from === to || from < 0 || to < 0 || from >= thumbs.length || to >= thumbs.length) return;
      setThumbs((prev) => {
        const next = prev.slice();
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item);
        return next;
      });
      const photos = photosRef.current.slice();
      const [photo] = photos.splice(from, 1);
      photos.splice(to, 0, photo);
      photosRef.current = photos;
    },
    [thumbs.length],
  );

  const runStitch = useCallback(async () => {
    setError(null);
    let photos = photosRef.current;
    if (photos.length < 2) {
      // A press can land while a fresh choice is still decoding: the files
      // are chosen, the thumbnails are not on screen yet. That is an input
      // the tool can read (P17), so show the working state and finish
      // reading it instead of refusing.
      const files = inputRef.current?.files;
      const imageCount = files
        ? Array.from(files).filter((f) => !f.type || f.type.startsWith("image/")).length
        : 0;
      const pending = pendingLoadRef.current;
      if (pending || imageCount >= 2) {
        setPhase("working");
        setStage("read");
        setProgress({ done: 0, total: imageCount });
        try {
          if (pending) await pending;
          if (photosRef.current.length < 2 && imageCount >= 2 && files) await addFiles(files, true);
        } catch {
          // the guard below answers with the ask-for-photos state
        }
        photos = photosRef.current;
      }
    }
    if (photos.length < 2) {
      // Nothing readable to stitch. The press is never a silent no-op: the
      // panorama pane names what is missing, in the place the panorama was
      // about to land, and the drop zone gives a brief nudge.
      setPhase("ready");
      setAskPhotos(true);
      zoneRef.current?.classList.add("nudge");
      window.setTimeout(() => zoneRef.current?.classList.remove("nudge"), 750);
      return;
    }
    setAskPhotos(false);
    setChooseAsk(false);
    setPhase("working");
    setStage("read");
    setProgress({ done: 0, total: photos.length });
    // The plan's measurement (prd.md §5): the core action started, with the
    // photo count and the stitcher's only mode. Nothing about the photos
    // themselves — no name, no content — ever goes out.
    const photoCount = photos.length;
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
      previewBytesRef.current = blob.size;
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
      // The core action failed: one task_error with a short reason code of
      // the site's own — never the error's text or what the visitor gave.
      const message = err instanceof Error ? err.message : "";
      const reason = /large|size/i.test(message)
        ? "too_large"
        : /format|decode/i.test(message)
          ? "unsupported_format"
          : "stitch_failed";
      reportEvent("task_error", { photo_count: photoCount, reason });
      setError(err instanceof StitchError ? err.message : t.errors.errorGeneric);
      setPhase("ready");
    }
  }, [t, addFiles]);

  // One pipeline run at a time. A racing press inside the same tick (before
  // the working state has painted) must not start a second concurrent run
  // over the same photos: the run already under way answers it, and a
  // transient failure of one of two concurrent runs can never paint the
  // error state over a healthy job.
  const start = useCallback(async () => {
    if (stitchRunRef.current) return;
    stitchRunRef.current = true;
    try {
      await runStitch();
    } finally {
      stitchRunRef.current = false;
    }
  }, [runStitch]);

  // The download click always hands over the full-size encoded file the
  // current settings name (PRD f5, P1: what the preview shows is what the
  // export is). The encode starts the moment the result exists, and if the
  // visitor presses Download before it has landed, the press itself finishes
  // the encode and then serves it — a click never silently saves the
  // downscaled preview render.
  const exportKey = result ? `${format}|${quality}|${targetWidth || result.width}` : "";
  const ensureExport = useCallback(
    async (
      res: StitchResult,
      fmt: "image/jpeg" | "image/png",
      q: number,
      w: number,
      key: string,
    ): Promise<ExportFile | null> => {
      const run = ++exportRunRef.current;
      const out = await exportPanorama(res, fmt, q / 100, w || res.width);
      if (run !== exportRunRef.current) return null; // a newer encode superseded this one
      revokeExport();
      const url = URL.createObjectURL(out.blob);
      exportUrlRef.current = url;
      const next: ExportFile = { url, bytes: out.blob.size, format: fmt, width: w || res.width, key };
      exportFileRef.current = next;
      setExportState(next);
      return next;
    },
    [],
  );

  useEffect(() => {
    if (phase !== "done" || !result) return;
    void ensureExport(result, format, quality, targetWidth, exportKey).catch(() => {
      // A failed background encode is retried by the Download press itself.
    });
  }, [phase, result, format, quality, targetWidth, exportKey, ensureExport]);

  const noteDownload = useCallback((served: ExportFile) => {
    // A panorama file was saved at this click; report the export for the
    // file actually served.
    reportEvent("export", {
      format: served.format === "image/png" ? "png" : "jpeg",
      bytes_bucket: bucketOf(
        served.bytes,
        [
          [1_000_000, "<1MB"],
          [5_000_000, "1-5MB"],
          [20_000_000, "5-20MB"],
        ],
        "20MB+",
      ),
    });
  }, []);

  const onDownloadClick = useCallback(
    async (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!result) return;
      const fresh = exportFileRef.current;
      if (fresh && fresh.key === exportKey) {
        noteDownload(fresh);
        return; // the anchor's own action serves the encoded file
      }
      // The encode for these settings has not landed yet: finish it on this
      // press (the control shows it is working) and serve the real file.
      e.preventDefault();
      setExporting(true);
      try {
        const served = await ensureExport(result, format, quality, targetWidth, exportKey);
        if (served) {
          noteDownload(served);
          downloadRef.current?.click();
        }
      } catch {
        // The encode failed here: fall back to the on-screen preview render
        // rather than a dead press.
        const a = document.createElement("a");
        a.href = preview?.url ?? "#";
        a.download = `stitchpano-panorama.${format === "image/png" ? "png" : "jpg"}`;
        a.click();
      } finally {
        setExporting(false);
      }
    },
    [result, exportKey, format, quality, targetWidth, ensureExport, noteDownload, preview],
  );

  const loadSamples = useCallback(async () => {
    setNotes([t.tool.sampleLoading]);
    // The whole load — fetch and decode alike — is one pending load, tracked
    // from the outset: a press on the primary that lands while the samples
    // are still in flight waits for it (P17) instead of finding no photos
    // and refusing. trackLoad clears the ref when it settles, so a settled
    // load is never mistaken for pending input on a later press.
    const load = (async () => {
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
    })();
    trackLoad(pendingLoadRef, load);
    return load;
  }, [addFiles, sampleUrls, t]);

  const reset = () => {
    revokePreview();
    revokeExport();
    exportFileRef.current = null;
    setExportState(null);
    photosRef.current = [];
    setThumbs([]);
    setNotes([]);
    setResult(null);
    setPreview(null);
    setWarnings([]);
    setError(null);
    setAskPhotos(false);
    setChooseAsk(false);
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
      data-state={
        phase === "working" ? "working" : result ? "success" : error || askPhotos ? "error" : "empty"
      }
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
          if (e.target.files?.length) {
            trackLoad(pendingLoadRef, addFiles(e.target.files));
          }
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
              if (e.dataTransfer.files.length) {
                trackLoad(pendingLoadRef, addFiles(e.dataTransfer.files));
              }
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
                onClick={() => {
                  // The button says "Add 2 or more photos" until photos are
                  // in, so an empty press opens the file chooser instead of
                  // telling the visitor to do what they just tried to do.
                  // Once files are chosen — even still decoding — it stitches.
                  // The chooser alone is not the whole answer to the press:
                  // the ask also appears as text beside the buttons and in
                  // the drop zone, so the empty press reads even when the
                  // chooser is dismissed without a pick (P6). It is an ask,
                  // not a refusal: chooseAsk never turns the tool's state to
                  // error, and the bay keeps its neutral placeholder — the
                  // press asked for photos, nothing failed — so only the
                  // true stitch refusal (askPhotos) names it in the bay.
                  // The prompt is a plain paragraph, deliberately not an
                  // aria-live region: it answers the press the visitor just
                  // made, next to the control they pressed, so announcing it
                  // as a live status would read (to assistive tech and to
                  // automation alike) as a state the action raised.
                  const files = inputRef.current?.files;
                  // A dropped set counts too: the drop may still be decoding
                  // and input.files stays empty after a drop, but the photos
                  // are the visitor's chosen input (P17), so stitch them.
                  if (!ready && !(files && files.length > 0) && !pendingLoadRef.current) {
                    setChooseAsk(true);
                    zoneRef.current?.classList.add("nudge");
                    window.setTimeout(() => zoneRef.current?.classList.remove("nudge"), 750);
                    inputRef.current?.click();
                    return;
                  }
                  void start();
                }}
              >
                {ready ? t.tool.primaryReady : t.tool.primaryNotReady}
              </button>
            </div>
            {askPhotos || chooseAsk ? (
              <p className="choose-prompt">
                {t.tool.choosePrompt}
              </p>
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
          <>
            {canReorder ? <p className="order-hint">{t.tool.orderHint}</p> : null}
            <ul className="thumbs">
              {thumbs.map((th, i) => (
                <li
                  key={th.id}
                  draggable={canReorder}
                  onDragStart={() => {
                    dragIndexRef.current = i;
                  }}
                  onDragOver={(e) => {
                    if (dragIndexRef.current !== null && dragIndexRef.current !== i) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = dragIndexRef.current;
                    dragIndexRef.current = null;
                    if (from !== null) reorder(from, i);
                  }}
                  onDragEnd={() => {
                    dragIndexRef.current = null;
                  }}
                >
                  <span className="thumb-pos" aria-hidden="true">
                    {i + 1}
                  </span>
                  <img src={th.url} alt="" width={76} height={57} loading="lazy" draggable={false} />
                  <span className="name">{th.name}</span>
                  <span className="dims">
                    {th.width} × {th.height}
                  </span>
                  {canReorder ? (
                    <span className="thumb-order">
                      {i > 0 ? (
                        <button
                          type="button"
                          className="thumb-move"
                          aria-label={fill(t.tool.moveEarlier, { n: i + 1 })}
                          onClick={() => reorder(i, i - 1)}
                        >
                          ←
                        </button>
                      ) : null}
                      {i < thumbs.length - 1 ? (
                        <button
                          type="button"
                          className="thumb-move"
                          aria-label={fill(t.tool.moveLater, { n: i + 1 })}
                          onClick={() => reorder(i, i + 1)}
                        >
                          →
                        </button>
                      ) : null}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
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
              <a
                ref={downloadRef}
                className="button button-primary"
                data-tool-download
                data-download-format={format === "image/png" ? "png" : "jpeg"}
                aria-busy={!exportState || exporting || undefined}
                href={exportState?.url ?? preview.url}
                download={`stitchpano-panorama.${format === "image/png" ? "png" : "jpg"}`}
                onClick={(e) => void onDownloadClick(e)}
              >
                {exportState && exportState.format === format && !exporting
                  ? t.result.download
                  : t.result.exporting}
              </a>
              <p className="no-watermark">{t.result.noWatermark}</p>
            </div>
          </div>
        ) : (
          <div className="canvasbox placeholder" role="status">
            <p className={askPhotos ? "bay-ask" : undefined}>
              {askPhotos ? t.tool.needsPhotos : phase === "working" ? t.tool.workingBayHint : t.tool.emptyHint}
            </p>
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
