// Canvas-side half of the stitcher: turns per-pair alignment offsets into a
// placed layout, blends the photos along their shared edges with feathered
// ramps (the site's amber seam is drawn over exactly these joins), and hands
// back one full-resolution canvas that both the preview and the download
// render from — so what the visitor sees is what they save, no silent crop.
// No React here; the tool component owns the state machine around it.

import type { GrayPlane, PairOffset } from "./align";

export type SourceImage = {
  bitmap: ImageBitmap | HTMLImageElement | HTMLCanvasElement;
  width: number;
  height: number;
};

export type Placement = {
  source: SourceImage;
  /** Where the photo's unrotated top-left corner sits on the layout, full-res px. */
  x: number;
  y: number;
  rotationDeg: number;
  /** Exposure compensation carried over from the neighbours' shared overlap. */
  gain: number;
  /** Which edges meet another photo and are therefore blended. */
  feather: { left: boolean; right: boolean; top: boolean; bottom: boolean };
};

export type Layout = {
  width: number;
  height: number;
  /** Uniform shrink applied when the browser's canvas limits force it. */
  scale: number;
  capped: boolean;
  placements: Placement[];
};

// Canvas area/edge limits: Chrome desktop allows far more than mobile Safari,
// which caps a canvas near 16 MP. A panorama that exceeds the limit is scaled
// down uniformly — never cropped — and the tool says so in its meta line.
export function detectCaps(): { maxEdge: number; maxArea: number } {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const touch = typeof navigator !== "undefined" ? navigator.maxTouchPoints : 0;
  const ios = /iP(hone|od|ad)/.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  return ios ? { maxEdge: 8192, maxArea: 16_000_000 } : { maxEdge: 16384, maxArea: 150_000_000 };
}

function rotatedCorners(x: number, y: number, w: number, h: number, rotationDeg: number): [number, number][] {
  const rad = (rotationDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const pts: [number, number][] = [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ];
  // Same mapping the 2D canvas uses: ctx.rotate(θ) turns drawing clockwise
  // on a y-down canvas, so compose and layout always agree.
  return pts.map(([px, py]) => {
    const dxr = px - cx;
    const dyr = py - cy;
    return [cx + dxr * c - dyr * s, cy + dxr * s + dyr * c] as [number, number];
  });
}

export function layoutPanorama(sources: SourceImage[], offsets: PairOffset[]): Layout {
  const xs: number[] = [];
  const ys: number[] = [];
  const placements: Placement[] = [];
  let sumDx = 0;
  let sumDy = 0;
  for (let i = 0; i < sources.length; i += 1) {
    if (i > 0) {
      const off = offsets[i - 1];
      sumDx += off.dx;
      sumDy += off.dy;
    }
    const horizontal = Math.abs(sumDx) >= Math.abs(sumDy);
    placements.push({
      source: sources[i],
      x: sumDx,
      y: sumDy,
      rotationDeg: i > 0 ? offsets[i - 1].rotationDeg : 0,
      gain: 1,
      feather: {
        left: i > 0 && horizontal,
        right: i < sources.length - 1 && horizontal,
        top: i > 0 && !horizontal,
        bottom: i < sources.length - 1 && !horizontal,
      },
    });
    xs.push(sumDx);
    ys.push(sumDy);
  }
  // Bounds over the rotated corners, then shift everything to start at 0.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of placements) {
    for (const [rx, ry] of rotatedCorners(p.x, p.y, p.source.width, p.source.height, p.rotationDeg)) {
      if (rx < minX) minX = rx;
      if (ry < minY) minY = ry;
      if (rx > maxX) maxX = rx;
      if (ry > maxY) maxY = ry;
    }
  }
  const naturalWidth = maxX - minX;
  const naturalHeight = maxY - minY;
  const caps = detectCaps();
  const scale = Math.min(1, caps.maxEdge / naturalWidth, caps.maxEdge / naturalHeight, caps.maxArea / (naturalWidth * naturalHeight));
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));
  for (const p of placements) {
    p.x -= minX;
    p.y -= minY;
  }
  return { width, height, scale, capped: scale < 1, placements };
}

export type RenderOptions = {
  width: number;
  height: number;
  scale: number;
  /** Blend-band width in output pixels along interior seams. */
  marginPx: number;
  /** Neutral fill for the tiny wedges a small rotation leaves at the corners. */
  background?: string;
};

export function renderPanorama(placements: Placement[], opts: RenderOptions): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = opts.width;
  canvas.height = opts.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser could not create the stitching canvas.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  if (opts.background) {
    ctx.fillStyle = opts.background;
    ctx.fillRect(0, 0, opts.width, opts.height);
  }
  const filterable = "filter" in ctx;
  for (const p of placements) {
    const bw = Math.max(1, Math.round(p.source.width * opts.scale));
    const bh = Math.max(1, Math.round(p.source.height * opts.scale));
    const corners = rotatedCorners(0, 0, bw, bh, p.rotationDeg);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [rx, ry] of corners) {
      if (rx < minX) minX = rx;
      if (ry < minY) minY = ry;
      if (rx > maxX) maxX = rx;
      if (ry > maxY) maxY = ry;
    }
    const layerW = Math.max(1, Math.ceil(maxX - minX));
    const layerH = Math.max(1, Math.ceil(maxY - minY));
    const layer = document.createElement("canvas");
    layer.width = layerW;
    layer.height = layerH;
    const lc = layer.getContext("2d");
    if (!lc) throw new Error("This browser could not create the stitching canvas.");
    lc.imageSmoothingEnabled = true;
    lc.imageSmoothingQuality = "high";
    lc.translate(bw / 2 - minX, bh / 2 - minY);
    lc.rotate((p.rotationDeg * Math.PI) / 180);
    if (p.gain !== 1 && filterable) lc.filter = `brightness(${p.gain.toFixed(3)})`;
    lc.drawImage(p.source.bitmap as CanvasImageSource, -bw / 2, -bh / 2, bw, bh);
    if (p.gain !== 1 && filterable) lc.filter = "none";
    // Feather only the edges that meet another photo; the panorama's outer
    // border stays opaque so JPEG export has no fringing.
    const m = Math.max(4, Math.min(opts.marginPx, Math.floor(Math.min(layerW, layerH) / 3)));
    lc.globalCompositeOperation = "destination-out";
    const fade = (x0: number, y0: number, x1: number, y1: number, horizontal: boolean) => {
      const g = horizontal
        ? lc.createLinearGradient(x0, 0, x1, 0)
        : lc.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      lc.fillStyle = g;
      lc.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    };
    if (p.feather.left) fade(0, 0, m, 0, true);
    if (p.feather.right) fade(layerW, 0, layerW - m, 0, true);
    if (p.feather.top) fade(0, 0, 0, m, false);
    if (p.feather.bottom) fade(0, layerH, 0, layerH - m, false);
    lc.globalCompositeOperation = "source-over";
    ctx.drawImage(layer, Math.round(p.x * opts.scale + minX), Math.round(p.y * opts.scale + minY));
  }
  return canvas;
}

/** A one-to-one rescaled copy of the master composite for a chosen output
 *  width. The preview element and the download both call this, so the exported
 *  file's pixels are the previewed pixels. */
export function renderScaled(master: HTMLCanvasElement, targetWidth: number): HTMLCanvasElement {
  const width = Math.max(1, Math.round(targetWidth));
  if (width === master.width) return master;
  const scale = width / master.width;
  const out = document.createElement("canvas");
  out.width = width;
  out.height = Math.max(1, Math.round(master.height * scale));
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("This browser could not resize the panorama.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(master, 0, 0, out.width, out.height);
  return out;
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("This browser could not encode the panorama."))),
      type,
      quality,
    );
  });
}

export type { GrayPlane };
