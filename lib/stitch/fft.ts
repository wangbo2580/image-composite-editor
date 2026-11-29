// Radix-2 complex FFT, in place, for the stitcher's phase correlation.
// Row-major 2D transform built from 1D passes over rows and then columns.
// Both dimensions must be powers of two (the aligner pads to them).

export function fft1d(re: Float32Array, im: Float32Array, inverse: boolean): void {
  const n = re.length;
  if (n <= 1) return;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; (j & bit) !== 0; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let base = 0; base < n; base += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k += 1) {
        const i0 = base + k;
        const i1 = i0 + half;
        const ur = re[i0]; const ui = im[i0];
        const vr = re[i1] * cr - im[i1] * ci;
        const vi = re[i1] * ci + im[i1] * cr;
        re[i0] = ur + vr; im[i0] = ui + vi;
        re[i1] = ur - vr; im[i1] = ui - vi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i += 1) { re[i] /= n; im[i] /= n; }
  }
}

export function fft2d(width: number, height: number, re: Float32Array, im: Float32Array, inverse: boolean): void {
  const lineRe = new Float32Array(width);
  const lineIm = new Float32Array(width);
  for (let y = 0; y < height; y += 1) {
    const off = y * width;
    for (let x = 0; x < width; x += 1) { lineRe[x] = re[off + x]; lineIm[x] = im[off + x]; }
    fft1d(lineRe, lineIm, inverse);
    for (let x = 0; x < width; x += 1) { re[off + x] = lineRe[x]; im[off + x] = lineIm[x]; }
  }
  const colRe = new Float32Array(height);
  const colIm = new Float32Array(height);
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) { colRe[y] = re[y * width + x]; colIm[y] = im[y * width + x]; }
    fft1d(colRe, colIm, inverse);
    for (let y = 0; y < height; y += 1) { re[y * width + x] = colRe[y]; im[y * width + x] = colIm[y]; }
  }
}

export function nextPow2(n: number): number {
  let p = 8;
  while (p < n) p <<= 1;
  return p;
}
