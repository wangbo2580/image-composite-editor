// Regenerates public/images/merge-two-photos/aligned-vs-stacked.jpg — the
// comparison figure on /merge-two-photos/: the same two sample frames merged
// two ways. The bottom row runs the site's real pipeline — lib/stitch/align.ts
// estimatePairOffset (the exact code the browser tool runs) plus lib/stitch/
// compose.ts layoutPanorama — on two public/samples frames; the canvas draw
// step (compose.ts renderPanorama) needs a DOM canvas, so renderPlacementRgba
// below mirrors it draw-for-draw (scaled layer, exposure gain, destination-out
// feather ramps) on raw RGBA pixels via sharp. The top row is the naive merge:
// the two frames resized to one height and placed edge to edge, no alignment —
// exactly what a collage-style "merge" hands you.
//
// Regenerate: node --experimental-strip-types scripts/make-merge-figure.mts

import { mkdir } from "node:fs/promises";
import sharp from "sharp";
import { estimatePairOffset, toGray, resizeGray } from "../lib/stitch/align.ts";
import { layoutPanorama } from "../lib/stitch/compose.ts";

const OUT_DIR = "public/images/merge-two-photos";
const OUT = `${OUT_DIR}/aligned-vs-stacked.jpg`;
const FRAME_A = "public/samples/panorama-strip-1.jpg";
const FRAME_B = "public/samples/panorama-strip-2.jpg";

const FIG_W = 1600;
const PAD = 26;
const LABEL_H = 64;
const GAP = 30;
const BG = { r: 0x13, g: 0x1a, b: 0x22 }; // the site's slate ground
const INK = { r: 0xed, g: 0xef, b: 0xf2 };
const ACCENT = { r: 0xe4, g: 0xa9, b: 0x3c }; // the site's amber

type Rgba = { data: Uint8ClampedArray; width: number; height: number };
type Placement = {
  source: Rgba;
  x: number;
  y: number;
  rotationDeg: number;
  gain: number;
  feather: { left: boolean; right: boolean; top: boolean; bottom: boolean };
};

function bufferOf(img: Rgba): Buffer {
  return Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength);
}

async function loadRgba(path: string): Promise<Rgba> {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 4) throw new Error(`${path}: expected RGBA, got ${info.channels} channels`);
  return {
    data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength),
    width: info.width,
    height: info.height,
  };
}

// lib/stitch/browser.ts step 1: one work-resolution luminance plane per photo
// — toGray on the full frame, then resizeGray to the aligner's long edge.
async function planeOf(path: string, longEdge = 640) {
  const full = await loadRgba(path);
  const gray = toGray(full.data, full.width, full.height);
  return resizeGray(gray, longEdge);
}

// Mirror of lib/stitch/browser.ts overlapMeanRatio (plane units): the mean
// brightness ratio of the shared region, which becomes the exposure gain.
function overlapMeanRatio(
  a: { width: number; height: number; data: Float32Array },
  b: { width: number; height: number; data: Float32Array },
  off: { dx: number; dy: number },
): number {
  const dx = Math.round(off.dx);
  const dy = Math.round(off.dy);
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

// Mirror of compose.ts renderPanorama's per-placement draw, headless: the
// source scaled to bw×bh, rotated about the layer centre, exposure gain
// applied, feather ramps erased destination-out, then composited at
// (round(p.x*scale + minX), round(p.y*scale + minY)).
async function renderPlacementRgba(
  p: Placement,
  scale: number,
  marginPx: number,
): Promise<{ data: Uint8ClampedArray; width: number; height: number; minX: number; minY: number }> {
  const bw = Math.max(1, Math.round(p.source.width * scale));
  const bh = Math.max(1, Math.round(p.source.height * scale));
  const rad = (p.rotationDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  // compose.ts rotatedCorners(0, 0, bw, bh, rotationDeg): the layer rect's own
  // corners rotated about its centre.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of [[0, 0], [bw, 0], [bw, bh], [0, bh]]) {
    const dx = x - bw / 2;
    const dy = y - bh / 2;
    const rx = bw / 2 + dx * c - dy * s;
    const ry = bh / 2 + dx * s + dy * c;
    if (rx < minX) minX = rx;
    if (ry < minY) minY = ry;
    if (rx > maxX) maxX = rx;
    if (ry > maxY) maxY = ry;
  }
  const layerW = Math.max(1, Math.ceil(maxX - minX));
  const layerH = Math.max(1, Math.ceil(maxY - minY));

  const raw = { raw: { width: p.source.width, height: p.source.height, channels: 4 as const } };
  const resized = await sharp(bufferOf(p.source), raw).resize(bw, bh, { fit: "fill" }).raw().toBuffer();
  // sharp rotates before resizing in its own pipeline, so the rotation runs as
  // a second pass on the already-resized pixels — same order as the canvas.
  const step = Math.abs(p.rotationDeg) > 0.01
    ? sharp(resized, { raw: { width: bw, height: bh, channels: 4 } }).rotate(p.rotationDeg, {
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    : sharp(resized, { raw: { width: bw, height: bh, channels: 4 } });
  const { data, info } = await step.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== layerW || info.height !== layerH) {
    throw new Error(`layer ${info.width}x${info.height} != expected ${layerW}x${layerH}`);
  }
  const layer = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);

  // Exposure gain (canvas brightness() filter equivalent: multiply sRGB).
  if (p.gain !== 1) {
    for (let i = 0; i < layer.length; i += 4) {
      layer[i] = Math.min(255, layer[i] * p.gain);
      layer[i + 1] = Math.min(255, layer[i + 1] * p.gain);
      layer[i + 2] = Math.min(255, layer[i + 2] * p.gain);
    }
  }

  // Feather only the edges that meet another photo; the panorama's outer
  // border stays opaque. destination-out linear ramp, band m, exactly the
  // compose.ts fades.
  const m = Math.max(4, Math.min(marginPx, Math.floor(Math.min(layerW, layerH) / 3)));
  const f = p.feather;
  if (f.left || f.right || f.top || f.bottom) {
    for (let y = 0; y < layerH; y += 1) {
      for (let x = 0; x < layerW; x += 1) {
        let a = 1;
        if (f.left) a = Math.min(a, Math.min(1, x / m));
        if (f.right) a = Math.min(a, Math.min(1, (layerW - x) / m));
        if (f.top) a = Math.min(a, Math.min(1, y / m));
        if (f.bottom) a = Math.min(a, Math.min(1, (layerH - y) / m));
        if (a < 1) layer[(y * layerW + x) * 4 + 3] = Math.round(layer[(y * layerW + x) * 4 + 3] * a);
      }
    }
  }
  return { data: layer, width: layerW, height: layerH, minX, minY };
}

// Source-over composite of a RGBA buffer onto a RGBA master.
function compositeOver(master: Uint8ClampedArray, mw: number, layer: Uint8ClampedArray, lw: number, lh: number, dx: number, dy: number): void {
  for (let y = 0; y < lh; y += 1) {
    const my = dy + y;
    if (my < 0 || my >= master.length / (mw * 4)) continue;
    for (let x = 0; x < lw; x += 1) {
      const mx = dx + x;
      if (mx < 0 || mx >= mw) continue;
      const mi = (my * mw + mx) * 4;
      const li = (y * lw + x) * 4;
      const a = layer[li + 3] / 255;
      if (a <= 0) continue;
      const inv = 1 - a;
      master[mi] = Math.round(layer[li] * a + master[mi] * inv);
      master[mi + 1] = Math.round(layer[li + 1] * a + master[mi + 1] * inv);
      master[mi + 2] = Math.round(layer[li + 2] * a + master[mi + 2] * inv);
      master[mi + 3] = Math.round(layer[li + 3] + master[mi + 3] * inv);
    }
  }
}

// The real merge: estimatePairOffset (the aligner the browser tool runs) →
// full-resolution offsets → layoutPanorama (the real layout code) → exposure
// gains carried across the overlap → the renderPanorama mirror.
async function alignedMerge(a: Rgba, b: Rgba): Promise<Rgba> {
  const pa = await planeOf(FRAME_A);
  const pb = await planeOf(FRAME_B);
  const off = estimatePairOffset(pa, pb);
  console.log(`align: dx=${off.dx.toFixed(1)} dy=${off.dy.toFixed(1)} rot=${off.rotationDeg.toFixed(2)} score=${off.score.toFixed(2)}`);
  const planeFactor = [a.width / pa.width, b.width / pb.width];
  const fullOffsets = [{ ...off, dx: off.dx * planeFactor[0], dy: off.dy * planeFactor[0] }];
  const layout = layoutPanorama(
    [
      { ...a, bitmap: a as never },
      { ...b, bitmap: b as never },
    ],
    fullOffsets,
  );
  if (layout.capped) throw new Error("layout hit browser caps — unexpected for two samples");
  // Exposure gains: carry each photo's overlap mean across to the next
  // (browser.ts step 3), then assign to placements exactly as browser.ts does.
  const gains = [1];
  for (let i = 1; i < 2; i += 1) {
    const ratio = overlapMeanRatio([pa, pb][i - 1], [pa, pb][i], fullOffsets[i - 1]);
    gains.push(Math.min(1.5, Math.max(0.7, gains[i - 1] * ratio)));
  }
  for (const [i, p] of layout.placements.entries()) p.gain = i > 0 ? gains[i] : 1;
  // browser.ts step 5: margin from the layout size, background from the first
  // plane's mean brightness.
  const marginPx = Math.max(12, Math.min(64, Math.round(Math.min(layout.width, layout.height) * 0.05)));
  let mean = 0;
  const n = Math.min(4096, pa.data.length);
  for (let i = 0; i < n; i += 1) mean += pa.data[i];
  const g = Math.round(mean / n);
  const master = new Uint8ClampedArray(layout.width * layout.height * 4);
  for (let i = 0; i < master.length; i += 4) {
    master[i] = g;
    master[i + 1] = g;
    master[i + 2] = g;
    master[i + 3] = 255;
  }
  for (const p of layout.placements as unknown as Placement[]) {
    const layer = await renderPlacementRgba(p, layout.scale, marginPx);
    compositeOver(master, layout.width, layer.data, layer.width, layer.height, Math.round(p.x * layout.scale + layer.minX), Math.round(p.y * layout.scale + layer.minY));
  }
  return { data: master, width: layout.width, height: layout.height };
}

// The naive merge: both frames resized to the same height and placed edge to
// edge — no alignment, no overlap removal.
async function naiveMerge(a: Rgba, b: Rgba): Promise<Rgba> {
  const h = Math.min(a.height, b.height);
  const wA = Math.max(1, Math.round((a.width * h) / a.height));
  const wB = Math.max(1, Math.round((b.width * h) / b.height));
  const w = wA + wB;
  const raw = (img: Rgba) => ({ raw: { width: img.width, height: img.height, channels: 4 as const } });
  const bufA = await sharp(bufferOf(a), raw(a)).resize(wA, h, { fit: "fill" }).raw().toBuffer();
  const bufB = await sharp(bufferOf(b), raw(b)).resize(wB, h, { fit: "fill" }).raw().toBuffer();
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    out.set(bufA.subarray(y * wA * 4, (y + 1) * wA * 4), y * w * 4);
    out.set(bufB.subarray(y * wB * 4, (y + 1) * wB * 4), y * w * 4 + wA * 4);
  }
  return { data: out, width: w, height: h };
}

function labelSvg(figH: number, labels: { y: number; num: string; text: string }[]): Buffer {
  const spans = labels
    .map(
      (l) =>
        `<text x="${PAD}" y="${l.y}" font-family="'DejaVu Sans','Segoe UI',system-ui,sans-serif" font-size="27" font-weight="600" fill="rgb(${INK.r},${INK.g},${INK.b})"><tspan fill="rgb(${ACCENT.r},${ACCENT.g},${ACCENT.b})">${l.num}</tspan><tspan dx="10">${l.text}</tspan></text>`,
    )
    .join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${FIG_W}" height="${figH}"><g>${spans}</g></svg>`);
}

await mkdir(OUT_DIR, { recursive: true });
const a = await loadRgba(FRAME_A);
const b = await loadRgba(FRAME_B);
const naive = await naiveMerge(a, b);
const aligned = await alignedMerge(a, b);

// Assemble the figure: both rows at one content width, labelled in the site's
// ink and amber on the slate ground.
const contentW = FIG_W - PAD * 2;
const scaleRow = async (img: Rgba) => {
  // raw out — .png() would return PNG file bytes, which compositeOver would
  // read as if they were RGBA pixels (that is what made the first figure
  // noise strips over a dark field).
  const { data, info } = await sharp(bufferOf(img), { raw: { width: img.width, height: img.height, channels: 4 } })
    .resize({ width: contentW })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { buf: data, w: info.width, h: info.height };
};
const row1 = await scaleRow(naive);
const row2 = await scaleRow(aligned);
const figH = PAD + LABEL_H + row1.h + GAP + LABEL_H + row2.h + PAD;
const master = new Uint8ClampedArray(FIG_W * figH * 4);
for (let i = 0; i < master.length; i += 4) {
  master[i] = BG.r;
  master[i + 1] = BG.g;
  master[i + 2] = BG.b;
  master[i + 3] = 255;
}
compositeOver(master, FIG_W, new Uint8ClampedArray(row1.buf.buffer, row1.buf.byteOffset, row1.buf.byteLength), row1.w, row1.h, PAD, PAD + LABEL_H);
compositeOver(master, FIG_W, new Uint8ClampedArray(row2.buf.buffer, row2.buf.byteOffset, row2.buf.byteLength), row2.w, row2.h, PAD, PAD + LABEL_H + row1.h + GAP + LABEL_H);
const svg = labelSvg(figH, [
  { y: PAD + 42, num: "1", text: "Side by side, no alignment — the naive merge" },
  { y: PAD + LABEL_H + row1.h + GAP + 42, num: "2", text: "True alignment — overlap matched and blended (StitchPano's output)" },
]);
await sharp(Buffer.from(master.buffer, master.byteOffset, master.byteLength), { raw: { width: FIG_W, height: figH, channels: 4 } })
  .composite([{ input: svg, top: 0, left: 0 }])
  .jpeg({ quality: 84, mozjpeg: true })
  .toFile(OUT);
console.log(`wrote ${OUT} (${FIG_W}x${figH})`);
