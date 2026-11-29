// Feature alignment for the panorama stitcher: estimates how each photo sits
// against the previous one (translation + a small rotation) from the pixels
// the two photos share. Coarse scale finds the rough shift by phase
// correlation (FFT), a finer scale refines it by normalized cross
// correlation, and a small rotation search corrects handheld tilt.
//
// Pure array math — no DOM — so the build-time acceptance gate
// (scripts/stitch-acceptance.mts) runs the exact code the browser runs.

import { fft2d, nextPow2 } from "./fft.ts";

export type GrayPlane = { width: number; height: number; data: Float32Array };

export type PairOffset = {
  /** Where photo B's top-left corner sits on photo A's canvas: B's pixel (x, y) shows what A shows at (x + dx, y + dy). */
  dx: number;
  dy: number;
  /** Rotation of B about its own centre, degrees (canvas rotate() convention). */
  rotationDeg: number;
  /** Normalized cross correlation of the overlap at the final estimate (-1..1). */
  score: number;
  /** 0..1: sharpness of the phase peak blended with the overlap NCC. */
  confidence: number;
};

/** Rec. 709 luminance from RGBA pixel data. */
export function toGray(data: Uint8ClampedArray | Uint8Array, width: number, height: number): GrayPlane {
  const out = new Float32Array(width * height);
  for (let i = 0, p = 0; p < out.length; i += 4, p += 1) {
    out[p] = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  }
  return { width, height, data: out };
}

/** Box-average downscale keeping the aspect; `longEdge` caps the longer side. */
export function resizeGray(src: GrayPlane, longEdge: number): GrayPlane {
  const scale = Math.min(1, longEdge / Math.max(src.width, src.height));
  const w = Math.max(8, Math.round(src.width * scale));
  const h = Math.max(8, Math.round(src.height * scale));
  const out = new Float32Array(w * h);
  const fx = src.width / w;
  const fy = src.height / h;
  for (let y = 0; y < h; y += 1) {
    const y0 = Math.floor(y * fy);
    const y1 = Math.min(src.height, Math.max(y0 + 1, Math.floor((y + 1) * fy)));
    for (let x = 0; x < w; x += 1) {
      const x0 = Math.floor(x * fx);
      const x1 = Math.min(src.width, Math.max(x0 + 1, Math.floor((x + 1) * fx)));
      let sum = 0;
      let n = 0;
      for (let yy = y0; yy < y1; yy += 1) {
        const row = yy * src.width;
        for (let xx = x0; xx < x1; xx += 1) { sum += src.data[row + xx]; n += 1; }
      }
      out[y * w + x] = n > 0 ? sum / n : 0;
    }
  }
  return { width: w, height: h, data: out };
}

/**
 * Phase correlation of two same-size planes. Returns the signed shift with
 * B(x, y) ≈ A(x - dx, y - dy), plus the peak's share of the surface's L1 mass
 * (a sharp dominant peak means the pair really overlaps).
 */
export function phaseTranslate(a: GrayPlane, b: GrayPlane): { dx: number; dy: number; peakRatio: number } {
  // Zero-pad to double each side: content then sits inside one quadrant, so
  // the circular correlation is linear and a shift past half the width — real
  // 20–40% overlaps mean shifts of 60–80% — cannot wrap into a wrong sign.
  const pw = nextPow2(2 * Math.max(a.width, b.width));
  const ph = nextPow2(2 * Math.max(a.height, b.height));
  const n = pw * ph;
  const are = new Float32Array(n);
  const aim = new Float32Array(n);
  const bre = new Float32Array(n);
  const bim = new Float32Array(n);
  // Mean-subtract before the transform: the DC bin carries no shift
  // information, and whitening would normalize it to a perfect 1 that
  // dominates the surface toward a false peak at the origin.
  let aMean = 0;
  for (let i = 0; i < a.data.length; i += 1) aMean += a.data[i];
  aMean /= a.data.length;
  let bMean = 0;
  for (let i = 0; i < b.data.length; i += 1) bMean += b.data[i];
  bMean /= b.data.length;
  for (let y = 0; y < a.height; y += 1) {
    const row = y * pw;
    for (let x = 0; x < a.width; x += 1) are[row + x] = a.data[y * a.width + x] - aMean;
  }
  for (let y = 0; y < b.height; y += 1) {
    const row = y * pw;
    for (let x = 0; x < b.width; x += 1) bre[row + x] = b.data[y * b.width + x] - bMean;
  }
  fft2d(pw, ph, are, aim, false);
  fft2d(pw, ph, bre, bim, false);
  let totalMag = 0;
  for (let i = 0; i < n; i += 1) {
    const cr = are[i] * bre[i] + aim[i] * bim[i];
    const ci = aim[i] * bre[i] - are[i] * bim[i];
    totalMag += Math.sqrt(cr * cr + ci * ci);
  }
  // Soft whitening: divide by mag + 5% of the mean magnitude, not by mag
  // alone. Full whitening hands every near-silent high-frequency bin to its
  // residual noise, which decorrelates smooth photos (hazy skies, water);
  // the floor keeps those bins near zero instead of amplifying them.
  const floorMag = (0.05 * totalMag) / n + 1e-9;
  const cre = new Float32Array(n);
  const cim = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    // Fa * conj(Fb)
    const cr = are[i] * bre[i] + aim[i] * bim[i];
    const ci = aim[i] * bre[i] - are[i] * bim[i];
    const denom = Math.sqrt(cr * cr + ci * ci) + floorMag;
    cre[i] = cr / denom;
    cim[i] = ci / denom;
  }
  fft2d(pw, ph, cre, cim, true);
  cre[0] = 0;
  cim[0] = 0;
  let best = -Infinity;
  let bx = 0;
  let by = 0;
  let mass = 0;
  for (let y = 0; y < ph; y += 1) {
    for (let x = 0; x < pw; x += 1) {
      const v = cre[y * pw + x];
      mass += Math.abs(v);
      if (v > best) { best = v; bx = x; by = y; }
    }
  }
  const sx = bx > pw / 2 ? bx - pw : bx;
  const sy = by > ph / 2 ? by - ph : by;
  return { dx: -sx, dy: -sy, peakRatio: best / Math.max(mass, 1e-9) };
}

/** NCC of B placed at (dx, dy) over its overlap with A. `valid` masks B. */
export function ncc(a: GrayPlane, b: GrayPlane, dx: number, dy: number, valid?: Uint8Array): number {
  const bw = b.width;
  const bh = b.height;
  const x0 = Math.max(0, dx);
  const y0 = Math.max(0, dy);
  const x1 = Math.min(a.width, dx + bw);
  const y1 = Math.min(a.height, dy + bh);
  const wOverlap = x1 - x0;
  const hOverlap = y1 - y0;
  if (wOverlap < 24 || hOverlap < 24) return -1;
  let n = 0;
  let sa = 0; let sb = 0; let saa = 0; let sbb = 0; let sab = 0;
  for (let y = y0; y < y1; y += 1) {
    const arow = y * a.width;
    const brow = (y - dy) * bw;
    for (let x = x0; x < x1; x += 1) {
      const bi = brow + (x - dx);
      if (valid && valid[bi] === 0) continue;
      const av = a.data[arow + x];
      const bv = b.data[bi];
      n += 1; sa += av; sb += bv; saa += av * av; sbb += bv * bv; sab += av * bv;
    }
  }
  if (n < 24 * 24) return -1;
  const va = saa - (sa * sa) / n;
  const vb = sbb - (sb * sb) / n;
  if (va <= 1e-6 || vb <= 1e-6) return 0;
  return (sab - (sa * sb) / n) / Math.sqrt(va * vb);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Integer NCC search in a radius, then a 3x3 quadratic subpixel fit. */
export function refineNCC(
  a: GrayPlane,
  b: GrayPlane,
  dx0: number,
  dy0: number,
  radius: number,
  valid?: Uint8Array,
): { dx: number; dy: number; score: number } {
  let bx = dx0;
  let by = dy0;
  let bs = ncc(a, b, dx0, dy0, valid);
  for (let ddy = -radius; ddy <= radius; ddy += 1) {
    for (let ddx = -radius; ddx <= radius; ddx += 1) {
      if (ddx === 0 && ddy === 0) continue;
      const s = ncc(a, b, dx0 + ddx, dy0 + ddy, valid);
      if (s > bs) { bs = s; bx = dx0 + ddx; by = dy0 + ddy; }
    }
  }
  const sxm = ncc(a, b, bx - 1, by, valid);
  const sxp = ncc(a, b, bx + 1, by, valid);
  const sym = ncc(a, b, bx, by - 1, valid);
  const syp = ncc(a, b, bx, by + 1, valid);
  const denX = sxm - 2 * bs + sxp;
  const denY = sym - 2 * bs + syp;
  const subX = denX > 1e-9 ? clamp((0.5 * (sxm - sxp)) / denX, -0.75, 0.75) : 0;
  const subY = denY > 1e-9 ? clamp((0.5 * (sym - syp)) / denY, -0.75, 0.75) : 0;
  return { dx: bx + subX, dy: by + subY, score: bs };
}

/** Bilinear rotate of B about its centre, canvas rotate() convention, with a validity mask. */
export function rotateGray(b: GrayPlane, deg: number): { plane: GrayPlane; valid: Uint8Array } {
  const w = b.width;
  const h = b.height;
  const out = new Float32Array(w * h);
  const valid = new Uint8Array(w * h);
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const rx = x - cx;
      const ry = y - cy;
      const sx = cx + cos * rx + sin * ry;
      const sy = cy - sin * rx + cos * ry;
      if (sx < 0 || sy < 0 || sx > w - 1 || sy > h - 1) continue;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(w - 1, x0 + 1);
      const y1 = Math.min(h - 1, y0 + 1);
      const fx = sx - x0;
      const fy = sy - y0;
      const p00 = b.data[y0 * w + x0];
      const p01 = b.data[y0 * w + x1];
      const p10 = b.data[y1 * w + x0];
      const p11 = b.data[y1 * w + x1];
      out[y * w + x] = p00 * (1 - fx) * (1 - fy) + p01 * fx * (1 - fy) + p10 * (1 - fx) * fy + p11 * fx * fy;
      valid[y * w + x] = 1;
    }
  }
  return { plane: { width: w, height: h, data: out }, valid };
}

/** Small rotation search: keeps the angle only when it clearly improves NCC. */
function refineRotation(
  a: GrayPlane,
  b: GrayPlane,
  dx: number,
  dy: number,
  baseScore: number,
): { rotationDeg: number; dx: number; dy: number; score: number } {
  let bestDeg = 0;
  let bestScore = baseScore;
  let bestDx = dx;
  let bestDy = dy;
  for (const deg of [-3, -2, -1, 1, 2, 3]) {
    const rot = rotateGray(b, deg);
    const rx = refineNCC(a, rot.plane, Math.round(dx), Math.round(dy), 2, rot.valid);
    if (rx.score > bestScore) {
      bestScore = rx.score;
      bestDeg = deg;
      bestDx = rx.dx;
      bestDy = rx.dy;
    }
  }
  if (bestDeg !== 0 && bestScore > baseScore + 0.03) {
    for (const deg of [bestDeg - 0.5, bestDeg + 0.5]) {
      const rot = rotateGray(b, deg);
      const rx = refineNCC(a, rot.plane, Math.round(bestDx), Math.round(bestDy), 2, rot.valid);
      if (rx.score > bestScore) {
        bestScore = rx.score;
        bestDeg = deg;
        bestDx = rx.dx;
        bestDy = rx.dy;
      }
    }
    return { rotationDeg: bestDeg, dx: bestDx, dy: bestDy, score: bestScore };
  }
  return { rotationDeg: 0, dx, dy, score: baseScore };
}

const COARSE_LONG = 192;
const REFINE_LONG = 512;
const SCAN_LONG = 128;

/**
 * Dense placement scan at a small scale: NCC over the full plausible placement
 * range on both axes. Phase correlation cannot resolve shifts past half a
 * plane's width — real 25-40% overlaps sit beyond it — and can land in the
 * wrong basin on smooth overlaps (sky, water). This sweep cannot miss the true
 * peak's basin, at a resolution where the whole sweep costs milliseconds.
 * Returns the placement in the full planes' pixel units.
 */
function scanSeed(aFull: GrayPlane, bFull: GrayPlane): { dx: number; dy: number } {
  const a1 = resizeGray(aFull, SCAN_LONG);
  const b1 = resizeGray(bFull, SCAN_LONG);
  const f = Math.max(aFull.width, aFull.height) / Math.max(a1.width, a1.height);
  let best = { dx: 0, dy: 0, score: -1 };
  const sweep = (axis: "x" | "y") => {
    const reachMain = (axis === "x" ? a1.width : a1.height) - 28;
    for (let cross = -12; cross <= 12; cross += 2) {
      for (let main = -reachMain; main <= reachMain; main += 2) {
        const dx = axis === "x" ? main : cross;
        const dy = axis === "y" ? main : cross;
        const s = ncc(a1, b1, dx, dy);
        if (s > best.score) best = { dx, dy, score: s };
      }
    }
  };
  sweep("x");
  sweep("y");
  return { dx: Math.round(best.dx * f), dy: Math.round(best.dy * f) };
}

/**
 * Full pipeline for one consecutive pair, in the planes' own pixel units.
 * Coarse phase correlation finds the rough shift, a 512px refine pins it with
 * subpixel NCC, and a small rotation search corrects handheld tilt.
 */
export function estimatePairOffset(aFull: GrayPlane, bFull: GrayPlane): PairOffset {
  const a2 = resizeGray(aFull, REFINE_LONG);
  const b2 = resizeGray(bFull, REFINE_LONG);
  const radius = Math.max(4, Math.round(2.5 * (REFINE_LONG / COARSE_LONG)));
  // Coarse phase correlation seeds the refine from two scales; the better
  // overlap NCC wins. One scale can land in the wrong basin on low-texture
  // overlaps (sky, water), the other usually does not.
  let dx = 0;
  let dy = 0;
  let score = -1;
  const consider = (refined: { dx: number; dy: number; score: number }) => {
    if (refined.score > score) {
      dx = refined.dx;
      dy = refined.dy;
      score = refined.score;
    }
  };
  for (const coarseLong of [COARSE_LONG, COARSE_LONG / 2]) {
    const a1 = resizeGray(aFull, coarseLong);
    const b1 = resizeGray(bFull, coarseLong);
    const phase = phaseTranslate(a1, b1);
    const f1 = Math.max(a2.width, a2.height) / Math.max(a1.width, a1.height);
    // phaseTranslate reports where B's CONTENT sits: B(x, y) ≈ A(x-dx, y-dy).
    // The layout needs the opposite — where to PLACE B so it lines up with a —
    // which flips the sign. ncc() peaks in this same placement convention.
    consider(refineNCC(a2, b2, Math.round(-phase.dx * f1), Math.round(-phase.dy * f1), radius));
  }
  // The scan seed rescues what the phase seeds miss: shifts past half a
  // plane's width (real 25-40% overlaps) and low-texture overlaps (sky,
  // water) where the phase peak sits in the wrong basin. Scanned at 128px,
  // refined up through 192 to 512 so the final score compares like with like.
  const scan = scanSeed(aFull, bFull);
  const aC = resizeGray(aFull, COARSE_LONG);
  const bC = resizeGray(bFull, COARSE_LONG);
  const fToCoarse = Math.max(aC.width, aC.height) / Math.max(aFull.width, aFull.height);
  const fCoarseToRefine = Math.max(a2.width, a2.height) / Math.max(aC.width, aC.height);
  const mid = refineNCC(aC, bC, Math.round(scan.dx * fToCoarse), Math.round(scan.dy * fToCoarse), 4);
  consider(refineNCC(a2, b2, Math.round(mid.dx * fCoarseToRefine), Math.round(mid.dy * fCoarseToRefine), radius));
  let rotationDeg = 0;
  if (score > 0.12) {
    const rot = refineRotation(a2, b2, dx, dy, score);
    rotationDeg = rot.rotationDeg;
    dx = rot.dx;
    dy = rot.dy;
    score = rot.score;
  }
  const fullScale = Math.max(aFull.width, aFull.height) / REFINE_LONG;
  // The refined overlap NCC is the trustworthy confidence: 1 for a pixel-exact
  // match, falling toward 0 as alignment or exposure degrade. The phase peak
  // only bootstraps the refine window, so it does not enter the score.
  const confidence = clamp(score, 0, 1);
  return { dx: dx * fullScale, dy: dy * fullScale, rotationDeg, score, confidence };
}
