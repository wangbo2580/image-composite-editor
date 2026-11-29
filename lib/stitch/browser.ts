// The stitch pipeline as the browser runs it: decode the visitor's photos,
// estimate how each sits against its neighbour, match each photo's brightness
// to the one it overlaps, lay the roll out, and blend it into one canvas.
// Progress is reported per stage and per photo — the tool's working state
// renders exactly these named steps, so the wait is never silent.

import { estimatePairOffset, toGray, type GrayPlane, type PairOffset } from "./align";
import {
  canvasToBlob,
  layoutPanorama,
  renderPanorama,
  renderScaled,
  type Layout,
  type SourceImage,
} from "./compose";

export type LoadedPhoto = {
  file: File;
  name: string;
  url: string;
  bitmap: ImageBitmap;
  width: number;
  height: number;
};

export type StitchProgress = {
  stage: "read" | "align" | "blend" | "done";
  /** Photo or pair index within the stage, 0-based. */
  index: number;
  total: number;
};

export type PairReport = PairOffset & {
  left: string;
  right: string;
};

export type StitchWarning = {
  pair: number;
  text: string;
};

export type StitchResult = {
  master: HTMLCanvasElement;
  width: number;
  height: number;
  capped: boolean;
  pairs: PairReport[];
  warnings: StitchWarning[];
};

export class StitchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StitchError";
  }
}

export async function loadPhoto(file: File): Promise<LoadedPhoto> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new StitchError(`“${file.name}” could not be read as an image. JPEG, PNG and WebP photos work best.`);
  }
  return {
    file,
    name: file.name,
    url: URL.createObjectURL(file),
    bitmap,
    width: bitmap.width,
    height: bitmap.height,
  };
}

async function planeOf(photo: LoadedPhoto, longEdge: number): Promise<GrayPlane> {
  const scale = Math.min(1, longEdge / Math.max(photo.width, photo.height));
  const w = Math.max(8, Math.round(photo.width * scale));
  const h = Math.max(8, Math.round(photo.height * scale));
  const source: HTMLCanvasElement | OffscreenCanvas =
    typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : document.createElement("canvas");
  const ctx = source.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new StitchError("This browser could not read photo pixels.");
  ctx.drawImage(photo.bitmap, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h);
  return toGray(pixels.data, w, h);
}

function overlapMeanRatio(a: GrayPlane, b: GrayPlane, offset: PairOffset): number {
  // Mean brightness of the shared region on both sides. Offsets arrive in
  // these work planes' own units, matching the alignment step above.
  const dx = Math.round(offset.dx);
  const dy = Math.round(offset.dy);
  const x0 = Math.max(0, dx);
  const y0 = Math.max(0, dy);
  const x1 = Math.min(a.width, dx + b.width);
  const y1 = Math.min(a.height, dy + b.height);
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 16 || h < 16) return 1;
  let sa = 0;
  let sb = 0;
  let n = 0;
  for (let y = y0; y < y1; y += 1) {
    const ar = y * a.width;
    const br = (y - dy) * b.width;
    for (let x = x0; x < x1; x += 1) {
      sa += a.data[ar + x];
      sb += b.data[br + (x - dx)];
      n += 1;
    }
  }
  if (!n) return 1;
  const ratio = sa / n / Math.max(1, sb / n);
  return Math.min(1.35, Math.max(0.75, ratio));
}

export async function stitchPanorama(
  photos: LoadedPhoto[],
  onProgress?: (update: StitchProgress) => void,
): Promise<StitchResult> {
  if (photos.length < 2) throw new StitchError("Add at least two overlapping photos to stitch.");
  const report = (stage: StitchProgress["stage"], index: number, total: number) =>
    onProgress?.({ stage, index, total });

  // 1. Read — one work-resolution luminance plane per photo.
  const ALIGN_LONG = 640;
  const planes: GrayPlane[] = [];
  const planeFactor: number[] = [];
  for (let i = 0; i < photos.length; i += 1) {
    const plane = await planeOf(photos[i], ALIGN_LONG);
    planes.push(plane);
    planeFactor.push(photos[i].width / plane.width);
    report("read", i, photos.length);
  }

  // 2. Align — each photo against its neighbour, in these planes' own units.
  const offsets: PairOffset[] = [];
  const pairs: PairReport[] = [];
  for (let i = 1; i < photos.length; i += 1) {
    const off = await Promise.resolve(estimatePairOffset(planes[i - 1], planes[i]));
    offsets.push(off);
    pairs.push({
      ...off,
      left: photos[i - 1].name,
      right: photos[i].name,
    });
    report("align", i - 1, photos.length - 1);
  }

  // 3. Exposure — carry each photo's overlap mean across to the next, so a
  // metering jump between shots fades instead of stepping.
  const gains: number[] = [1];
  for (let i = 1; i < photos.length; i += 1) {
    const ratio = overlapMeanRatio(planes[i - 1], planes[i], offsets[i - 1]);
    gains.push(Math.min(1.5, Math.max(0.7, gains[i - 1] * ratio)));
  }

  // 4. Layout — full-resolution placements, scaled only if the browser's
  // canvas limit demands it (uniformly, never cropped).
  const sources: SourceImage[] = photos.map((p) => ({ bitmap: p.bitmap, width: p.width, height: p.height }));
  const fullOffsets: PairOffset[] = offsets.map((off, i) => ({
    ...off,
    dx: off.dx * planeFactor[i],
    dy: off.dy * planeFactor[i],
  }));
  const layout: Layout = layoutPanorama(sources, fullOffsets);
  for (let i = 0; i < layout.placements.length; i += 1) {
    layout.placements[i].gain = i > 0 ? gains[i] : 1;
  }
  report("blend", 0, 1);
  const marginPx = Math.max(12, Math.min(64, Math.round(Math.min(layout.width, layout.height) * 0.05)));
  const first = planes[0].data;
  let graySum = 0;
  for (let i = 0; i < Math.min(4096, first.length); i += 1) graySum += first[i];
  const background = `rgb(${Math.round(graySum / Math.min(4096, first.length))}, ${Math.round(graySum / Math.min(4096, first.length))}, ${Math.round(graySum / Math.min(4096, first.length))})`;
  const master = renderPanorama(layout.placements, {
    width: layout.width,
    height: layout.height,
    scale: layout.scale,
    marginPx,
    background,
  });
  report("done", 0, 1);

  // 5. Advisories only — nothing here blocks the result (P17).
  const warnings: StitchWarning[] = [];
  pairs.forEach((pair, i) => {
    if (pair.confidence < 0.22) {
      warnings.push({
        pair: i,
        text: `“${pair.left}” and “${pair.right}” do not seem to share much detail — check their order, or reshoot that gap.`,
      });
    }
    if (Math.abs(pair.rotationDeg) > 6) {
      warnings.push({
        pair: i,
        text: `“${pair.right}” is tilted about ${Math.abs(Math.round(pair.rotationDeg))}° against “${pair.left}” — the seam there may be soft.`,
      });
    }
  });

  return {
    master,
    width: layout.width,
    height: layout.height,
    capped: layout.capped,
    pairs,
    warnings,
  };
}

/** One render path for preview and download: the exported file is this
 *  exact canvas, encoded. */
export function renderOutput(result: StitchResult, targetWidth: number): HTMLCanvasElement {
  return renderScaled(result.master, targetWidth);
}

export async function exportPanorama(
  result: StitchResult,
  format: "image/jpeg" | "image/png",
  quality: number,
  targetWidth: number,
): Promise<{ blob: Blob; width: number; height: number }> {
  const canvas = renderOutput(result, targetWidth);
  const blob = await canvasToBlob(canvas, format, format === "image/jpeg" ? quality : undefined);
  return { blob, width: canvas.width, height: canvas.height };
}
