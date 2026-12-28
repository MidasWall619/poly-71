// Resizing a pattern someone already has (an SVG or PDF they downloaded) to their own size, the way a pattern is
// graded by hand: across by the ratio of round measurements, along by the ratio of lengths. The file never leaves the
// device and is never copied into the app; only the numbers are kept.

export interface Grade {
  /** The measurement the pattern was drafted for, and yours, round the body (sets the width). */
  across?: [number, number];
  /** The same for a length (sets the height). With only one of the two, both directions use it. */
  along?: [number, number];
}

/** Scale factors [across, along], or a sentence saying what's missing or wrong. */
export function gradeScale(g: Grade): [number, number] | string {
  const ok = (p?: [number, number]) => !!p && p.every(x => Number.isFinite(x) && x > 0);
  const a = ok(g.across) ? g.across![1] / g.across![0] : null,
    b = ok(g.along) ? g.along![1] / g.along![0] : null;
  if (a === null && b === null)
    return "Type at least one measurement the pattern was made for (it's usually on the pattern or in its instructions) and yours.";
  const sx = a ?? b!,
    sy = b ?? a!;
  if (sx < 0.3 || sx > 3 || sy < 0.3 || sy > 3)
    return 'That would change the pattern by more than three times: check the two measurements are in the same units.';
  return [sx, sy];
}

const UNIT: Record<string, number> = {
  mm: 1,
  cm: 10,
  in: 25.4,
  pt: 25.4 / 72,
  pc: 25.4 / 6,
  px: 25.4 / 96,
  '': 25.4 / 96,
};
function lengthMm(v: string | null): number | null {
  if (!v) return null;
  const m = /^\s*([0-9.]+)\s*(mm|cm|in|pt|pc|px)?\s*$/.exec(v);
  if (!m) return null;
  return parseFloat(m[1]) * UNIT[m[2] ?? ''];
}
const attr = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`).exec(tag)?.[1] ?? null;

/**
 * The real size of an SVG drawing in millimetres, from its width and height (with units), or its viewBox read as
 * CSS pixels. `sure` is false when the file gives no unit: most pattern programs write mm or inches, but a file in
 * plain pixels may have been drawn at another scale, so the 100 mm line has to be checked.
 */
export function svgSize(
  svg: string,
): { w: number; h: number; vb: [number, number, number, number]; sure: boolean } | null {
  const tag = /<svg\b[^>]*>/i.exec(svg)?.[0];
  if (!tag) return null;
  const vbs = attr(tag, 'viewBox')
      ?.trim()
      .split(/[\s,]+/)
      .map(Number),
    W = attr(tag, 'width'),
    H = attr(tag, 'height'),
    w = lengthMm(W),
    h = lengthMm(H);
  const vb: [number, number, number, number] | null =
    vbs && vbs.length === 4 && vbs.every(Number.isFinite) ? (vbs as [number, number, number, number]) : null;
  const unit = (s: string | null) => !!s && /(mm|cm|in|pt|pc)\s*$/.test(s);
  if (w && h) return { w, h, vb: vb ?? [0, 0, parseFloat(W!), parseFloat(H!)], sure: unit(W) && unit(H) };
  if (vb) {
    // one side given: the other from the viewBox's proportions
    if (w) return { w, h: (w * vb[3]) / vb[2], vb, sure: unit(W) };
    if (h) return { w: (h * vb[2]) / vb[3], h, vb, sure: unit(H) };
    return { w: vb[2] * UNIT.px, h: vb[3] * UNIT.px, vb, sure: false };
  }
  return null;
}

/** The SVG's drawing, stretched to the new size, as SVG content in millimetres from 0,0 (for tiling or saving). */
export function gradedSVGContent(svg: string, sx: number, sy: number): { g: string; w: number; h: number } | null {
  const s = svgSize(svg);
  if (!s) return null;
  const inner = svg.replace(/^[\s\S]*?<svg\b[^>]*>/i, '').replace(/<\/svg>\s*$/i, ''),
    w = s.w * sx,
    h = s.h * sy;
  return {
    g: `<svg x="0" y="0" width="${w.toFixed(3)}" height="${h.toFixed(3)}" viewBox="${s.vb.join(' ')}" preserveAspectRatio="none" overflow="visible">${inner}</svg>`,
    w,
    h,
  };
}

/** A whole SVG file at the new size, with a note of the change. */
export function gradedSVG(svg: string, sx: number, sy: number): string | null {
  const c = gradedSVGContent(svg, sx, sy);
  if (!c) return null;
  const pad = 16,
    note = `<text x="2" y="6" font-size="4" font-family="sans-serif" fill="#c0392b">Resized ${(sx * 100).toFixed(1)}% across, ${(sy * 100).toFixed(1)}% along. Seam allowances drawn on it changed too. Check: this line is 100 mm</text><path d="M2 10h100M2 8v4M102 8v4" stroke="#c0392b" stroke-width="0.4"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${c.w.toFixed(2)}mm" height="${(c.h + pad).toFixed(2)}mm" viewBox="0 0 ${c.w.toFixed(3)} ${(c.h + pad).toFixed(3)}">${note}<g transform="translate(0 ${pad})">${c.g}</g></svg>`;
}
