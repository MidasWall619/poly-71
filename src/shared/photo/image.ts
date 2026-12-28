// Photos as plain arrays, so the same code runs in a worker, in the app and in tests.
export interface RGBA {
  w: number;
  h: number;
  /** Four bytes a pixel, red, green, blue, alpha, row by row. */
  data: Uint8ClampedArray | Uint8Array;
}
export interface Gray {
  w: number;
  h: number;
  /** Brightness 0 to 255, row by row. */
  v: Float32Array;
}
export function toGray(im: RGBA): Gray {
  const v = new Float32Array(im.w * im.h),
    d = im.data;
  for (let i = 0, j = 0; i < v.length; i++, j += 4) v[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
  return { w: im.w, h: im.h, v };
}
/** Brightness between pixels (pixel centres at whole numbers); edges are held. */
export function sample(g: Gray, x: number, y: number): number {
  const X = Math.max(0, Math.min(g.w - 1.0001, x)),
    Y = Math.max(0, Math.min(g.h - 1.0001, y)),
    i = Math.floor(X),
    j = Math.floor(Y),
    fx = X - i,
    fy = Y - j,
    o = j * g.w + i,
    v = g.v;
  return (v[o] * (1 - fx) + v[o + 1] * fx) * (1 - fy) + (v[o + g.w] * (1 - fx) + v[o + g.w + 1] * fx) * fy;
}
/** A smaller copy (by a whole factor k, averaging each k × k block). */
export function shrink(im: RGBA, k: number): RGBA {
  if (k <= 1) return im;
  const w = Math.floor(im.w / k),
    h = Math.floor(im.h / k),
    out = new Uint8ClampedArray(w * h * 4),
    n = k * k;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let r = 0,
        g = 0,
        b = 0;
      for (let j = 0; j < k; j++)
        for (let i = 0; i < k; i++) {
          const o = ((y * k + j) * im.w + x * k + i) * 4;
          r += im.data[o];
          g += im.data[o + 1];
          b += im.data[o + 2];
        }
      const o = (y * w + x) * 4;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
      out[o + 3] = 255;
    }
  return { w, h, data: out };
}
/** Sums over rectangles in constant time: the running total of everything above and to the left. */
export function integral(g: Gray): Float64Array {
  const W = g.w + 1,
    S = new Float64Array(W * (g.h + 1));
  for (let y = 0; y < g.h; y++) {
    let row = 0;
    for (let x = 0; x < g.w; x++) {
      row += g.v[y * g.w + x];
      S[(y + 1) * W + x + 1] = S[y * W + x + 1] + row;
    }
  }
  return S;
}
