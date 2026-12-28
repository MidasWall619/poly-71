// The design drawn as thread: each stitch a line as thick as embroidery thread (0.4 mm, shaded at its edges) so rows read as
// thread rather than flat colour. Jumps are drawn faintly dotted (they're trimmed or hidden when sewn).
import { Cmd, bounds, colorBlocks, type Design } from './design';

const hex = (rgb: number) => '#' + rgb.toString(16).padStart(6, '0');
function shade(rgb: number, k: number) {
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return hex((f((rgb >> 16) & 255) << 16) | (f((rgb >> 8) & 255) << 8) | f(rgb & 255));
}

/** SVG of the design in millimetres (viewBox in tenths), with an optional hoop outline (width × height, mm). */
export function designSVG(d: Design, hoop?: [number, number], jumps = true): string {
  const [l, t, r, b] = bounds(d),
    cx = (l + r) / 2,
    cy = (t + b) / 2;
  let x0 = l - 20,
    y0 = t - 20,
    x1 = r + 20,
    y1 = b + 20;
  if (hoop) {
    x0 = Math.min(x0, cx - hoop[0] * 5 - 20);
    x1 = Math.max(x1, cx + hoop[0] * 5 + 20);
    y0 = Math.min(y0, cy - hoop[1] * 5 - 20);
    y1 = Math.max(y1, cy + hoop[1] * 5 + 20);
  }
  const parts: string[] = [];
  if (hoop)
    parts.push(
      `<rect x="${cx - hoop[0] * 5}" y="${cy - hoop[1] * 5}" width="${hoop[0] * 10}" height="${hoop[1] * 10}" rx="40" fill="none" stroke="#9aa" stroke-width="4" stroke-dasharray="20 12"/>`,
    );
  for (const blk of colorBlocks(d)) {
    const runs: string[] = [],
      jumpsD: string[] = [];
    let prev: { x: number; y: number } | null = null,
      path = '';
    for (const s of blk.stitches) {
      if (s.c === Cmd.Stitch) {
        path += prev ? `L${s.x} ${s.y}` : `M${s.x} ${s.y}`;
        prev = s;
      } else if (s.c === Cmd.Jump) {
        if (path) runs.push(path);
        if (prev) jumpsD.push(`M${prev.x} ${prev.y}L${s.x} ${s.y}`);
        path = `M${s.x} ${s.y}`;
        prev = s;
      }
    }
    if (path) runs.push(path);
    const c = blk.thread.rgb;
    parts.push(
      `<path d="${runs.join('')}" fill="none" stroke="${shade(c, 0.7)}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>` +
        `<path d="${runs.join('')}" fill="none" stroke="${hex(c)}" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/>`,
    );
    if (jumps && jumpsD.length)
      parts.push(
        `<path d="${jumpsD.join('')}" fill="none" stroke="#888" stroke-width="1" stroke-dasharray="4 6" opacity="0.6"/>`,
      );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" width="${((x1 - x0) / 10).toFixed(1)}mm" height="${((y1 - y0) / 10).toFixed(1)}mm">${parts.join('')}</svg>`;
}
