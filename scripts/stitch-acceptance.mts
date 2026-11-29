// Build-time acceptance gate for the stitcher's alignment core. The browser
// tool must find how each photo sits against the previous one from the pixels
// they share; this gate runs the exact code the browser runs (lib/stitch,
// pure array math) on synthetic pairs with known placement and fails the
// build when an estimate drifts. Wired into the prebuild step:
//   node --experimental-strip-types scripts/stitch-acceptance.mts
//
// Fixtures are smooth structure plus mild grain. Real photos are smooth-
// dominant; pure white noise would decorrelate under any rotation at all and
// would test the fixture, not the aligner.

import { estimatePairOffset } from "../lib/stitch/align.ts";

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Plane = { width: number; height: number; data: Float32Array };

// Smooth random landscape: coarse grid of random values bilinearly upsampled,
// plus a light grain so phase correlation keeps broadband edges to lock onto.
function texture(w: number, h: number, seed: number): Plane {
  const rand = mulberry32(seed);
  const gw = 18;
  const gh = Math.max(6, Math.round((gw * h) / w));
  const grid = new Float32Array((gw + 2) * (gh + 2));
  for (let i = 0; i < grid.length; i += 1) grid[i] = rand();
  const data = new Float32Array(w * h);
  const fx = (gw + 1) / w;
  const fy = (gh + 1) / h;
  for (let y = 0; y < h; y += 1) {
    const gy = y * fy;
    const y0 = Math.floor(gy);
    const ty = gy - y0;
    for (let x = 0; x < w; x += 1) {
      const gx = x * fx;
      const x0 = Math.floor(gx);
      const tx = gx - x0;
      const i00 = y0 * (gw + 2) + x0;
      const smooth =
        grid[i00] * (1 - tx) * (1 - ty) +
        grid[i00 + 1] * tx * (1 - ty) +
        grid[i00 + gw + 2] * (1 - tx) * ty +
        grid[i00 + gw + 3] * tx * ty;
      const grain = rand() * 90;
      data[y * w + x] = smooth * 165 + grain;
    }
  }
  return { width: w, height: h, data };
}

function shifted(a: Plane, S: number, T: number, seed: number): Plane {
  const { width: w, height: h } = a;
  const out = new Float32Array(w * h);
  const rand = mulberry32(seed);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const sx = x - S;
      const sy = y - T;
      out[y * w + x] =
        sx >= 0 && sx < w && sy >= 0 && sy < h ? a.data[sy * w + sx] : rand() * 255;
    }
  }
  return { width: w, height: h, data: out };
}

// Content rotated by `deg` about the plane's centre — the same mapping a
// canvas ctx.rotate(deg) draw produces, which is what compose applies.
function rotated(a: Plane, deg: number, seed: number): Plane {
  const { width: w, height: h } = a;
  const out = new Float32Array(w * h);
  const rand = mulberry32(seed);
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const rx = x - cx;
      const ry = y - cy;
      const sx = cx + c * rx + s * ry;
      const sy = cy - s * rx + c * ry;
      const xi = Math.floor(sx);
      const yi = Math.floor(sy);
      if (xi < 0 || yi < 0 || xi >= w - 1 || yi >= h - 1) {
        out[y * w + x] = rand() * 255;
        continue;
      }
      const tx = sx - xi;
      const ty = sy - yi;
      const i = yi * w + xi;
      out[y * w + x] =
        a.data[i] * (1 - tx) * (1 - ty) +
        a.data[i + 1] * tx * (1 - ty) +
        a.data[i + w] * (1 - tx) * ty +
        a.data[i + w + 1] * tx * ty;
    }
  }
  return { width: w, height: h, data: out };
}

const cases = [
  { name: "pan right", S: 173, T: 41, deg: 0, tol: 3, rotTol: 0.4 },
  { name: "pan left", S: -160, T: 12, deg: 0, tol: 3, rotTol: 0.4 },
  { name: "vertical set", S: 24, T: 190, deg: 0, tol: 3, rotTol: 0.4 },
  { name: "thin overlap 30%", S: 630, T: 8, deg: 0, tol: 5, rotTol: 0.4 },
  { name: "tilted +1.7deg", S: 140, T: 20, deg: 1.7, tol: 6, rotTol: 0.6 },
  { name: "tilted -1.2deg", S: -120, T: 30, deg: -1.2, tol: 6, rotTol: 0.6 },
];

let failed = 0;
const rows: Record<string, string>[] = [];
for (const [i, item] of cases.entries()) {
  const a = texture(900, 640, 1234 + i * 77);
  let b = shifted(a, -item.S, -item.T, 9000 + i);
  if (item.deg) b = rotated(b, item.deg, 7000 + i);
  const t0 = Date.now();
  const off = estimatePairOffset(a, b);
  const ms = Date.now() - t0;
  const err = Math.max(Math.abs(off.dx - item.S), Math.abs(off.dy - item.T));
  // estimatePairOffset returns the canvas angle to apply to B so it undoes its
  // tilt (compose.ts draws B with ctx.rotate(rotationDeg)); the fixture's deg
  // is the tilt itself, so the expected value is its negative.
  const rotErr = Math.abs(off.rotationDeg + item.deg);
  const ok = err <= item.tol && rotErr <= item.rotTol;
  if (!ok) failed += 1;
  rows.push({
    case: item.name,
    dx: off.dx.toFixed(1),
    dy: off.dy.toFixed(1),
    rot: off.rotationDeg.toFixed(2),
    score: off.score.toFixed(2),
    ms: String(ms),
    verdict: ok ? "ok" : `FAIL (truth ${item.S},${item.T},${item.deg} deg)`,
  });
}
console.table(rows);
if (failed) {
  console.error(`stitch-acceptance: ${failed} of ${cases.length} alignment cases failed`);
  process.exitCode = 1;
} else {
  console.log(`stitch-acceptance: all ${cases.length} alignment cases pass`);
}
