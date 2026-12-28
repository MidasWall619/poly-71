// The printed photo mat: a ring of square markers round a clear middle where the object stands. Each marker has a
// black border and a 4 × 4 pattern of black and white cells that says which marker it is and which way round, so
// every corner found in a photo is a known point on the mat, in millimetres. From those, each photo's camera
// (where it was, which way it looked, its focal length and lens bend) is worked out exactly (see calib.ts).
//
// The mat must be printed at 100% (no "fit to page"): it has a 100 mm line to check against a ruler.

export interface MatSpec {
  /** Paper the mat is laid out for. */
  paper: 'a4' | 'letter' | 'a3';
  /** Radius of the ring of marker centres, mm. */
  ring: number;
  /** Marker side, mm (6 cells: a black border cell each side and 4 code cells). */
  size: number;
  /** How many markers round the ring. */
  count: number;
}
export const MATS: Record<MatSpec['paper'], MatSpec> = {
  a4: { paper: 'a4', ring: 82, size: 18, count: 20 },
  letter: { paper: 'letter', ring: 82, size: 18, count: 20 },
  a3: { paper: 'a3', ring: 120, size: 24, count: 24 },
};
/** Radius of the clear middle where the object goes, mm. */
export const clearRadius = (m: MatSpec) => m.ring - m.size * 0.75;

// ---------- marker codes ----------
/** 16 bits, row by row (top row first, left cell first); 1 = black. */
const rot = (c: number) => {
  // turn a 4 × 4 pattern a quarter clockwise
  let o = 0;
  for (let r = 0; r < 4; r++)
    for (let k = 0; k < 4; k++) if (c & (1 << (15 - (r * 4 + k)))) o |= 1 << (15 - (k * 4 + (3 - r)));
  return o;
};
const bits = (x: number) => {
  let n = 0;
  for (; x; x &= x - 1) n++;
  return n;
};
/**
 * The marker codes: 24 patterns that differ from each other, and from each other turned round, in at least 5 cells,
 * and from themselves turned round in at least 5, so one misread cell can't turn one marker into another and a
 * marker's turn is never in doubt. Picked by a fixed search, so the printed mat and the reader always agree.
 */
export const CODES: number[] = (() => {
  const out: number[] = [];
  let seed = 0x2f6e2b1;
  const next = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return (seed >>> 8) & 0xffff;
  };
  for (let tries = 0; out.length < 24 && tries < 200000; tries++) {
    const c = next(),
      b = bits(c);
    if (b < 5 || b > 11) continue; // not too plain
    const r1 = rot(c),
      r2 = rot(r1),
      r3 = rot(r2);
    if (Math.min(bits(c ^ r1), bits(c ^ r2), bits(c ^ r3)) < 5) continue;
    if (out.some(o => [c, r1, r2, r3].some(x => bits(o ^ x) < 5))) continue;
    out.push(c);
  }
  return out;
})();
/** The code a read pattern is nearest to: marker index and how many quarter turns it was read at; null if none is close. */
export function whichCode(c: number): { id: number; turns: number; err: number } | null {
  let best: { id: number; turns: number; err: number } | null = null;
  CODES.forEach((code, id) => {
    let x = c;
    for (let turns = 0; turns < 4; turns++) {
      const err = bits(x ^ code);
      if (!best || err < best.err) best = { id, turns, err };
      x = rot(x);
    }
  });
  return best && (best as { err: number }).err <= 1 ? best : null;
}

/** The four corners of marker i on the mat (mm, z = 0), in the order top-left, top-right, bottom-right, bottom-left. */
export function markerCorners(m: MatSpec, i: number): [number, number][] {
  const a = (2 * Math.PI * i) / m.count,
    c = [m.ring * Math.cos(a), m.ring * Math.sin(a)],
    up = [Math.cos(a), Math.sin(a)], // "up" in the marker points away from the middle
    right = [Math.sin(a), -Math.cos(a)],
    h = m.size / 2;
  return [
    [-h, h],
    [h, h],
    [h, -h],
    [-h, -h],
  ].map(([x, y]) => [c[0] + right[0] * x + up[0] * y, c[1] + right[1] * x + up[1] * y] as [number, number]);
}

/** The mat as an SVG to print at true size. */
export function matSVG(m: MatSpec): string {
  const [W, H] = m.paper === 'a3' ? [297, 420] : m.paper === 'letter' ? [215.9, 279.4] : [210, 297],
    cx = W / 2,
    cy = H / 2 - (m.paper === 'a3' ? 18 : 14),
    o: string[] = [];
  // mat y goes up the page, SVG y goes down
  const P = (p: [number, number]) => `${(cx + p[0]).toFixed(3)} ${(cy - p[1]).toFixed(3)}`;
  for (let i = 0; i < m.count; i++) {
    const k = markerCorners(m, i),
      cell = (r: number, c: number) => {
        // the cell at row r, column c of the 6 × 6 grid, as a four-cornered shape on the page
        const at = (u: number, v: number): [number, number] => {
          const top = [k[0][0] + (k[1][0] - k[0][0]) * u, k[0][1] + (k[1][1] - k[0][1]) * u],
            bot = [k[3][0] + (k[2][0] - k[3][0]) * u, k[3][1] + (k[2][1] - k[3][1]) * u];
          return [top[0] + (bot[0] - top[0]) * v, top[1] + (bot[1] - top[1]) * v];
        };
        return `M${P(at(c / 6, r / 6))}L${P(at((c + 1) / 6, r / 6))}L${P(at((c + 1) / 6, (r + 1) / 6))}L${P(at(c / 6, (r + 1) / 6))}Z`;
      };
    let d = '';
    for (let r = 0; r < 6; r++)
      for (let c = 0; c < 6; c++) {
        const edge = r === 0 || c === 0 || r === 5 || c === 5,
          black = edge || CODES[i] & (1 << (15 - ((r - 1) * 4 + (c - 1))));
        if (black) d += cell(r, c);
      }
    o.push(`<path d="${d}" fill="#000"/>`);
  }
  const r0 = clearRadius(m);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" font-family="Arial, sans-serif">` +
    `<rect width="${W}" height="${H}" fill="#fff"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r0.toFixed(2)}" fill="none" stroke="#c8c8c8" stroke-width=".3" stroke-dasharray="2 2"/>` +
    o.join('') +
    `<text x="${cx}" y="${cy + 3}" font-size="6" fill="#bbb" text-anchor="middle">Stand the object here</text>` +
    `<path d="M${cx - 50} ${H - 22}h100M${cx - 50} ${H - 25}v6M${cx + 50} ${H - 25}v6" stroke="#000" stroke-width=".4"/>` +
    `<text x="${cx}" y="${H - 13}" font-size="4" text-anchor="middle">Print at 100%. This line must measure exactly 100 mm.</text>` +
    `<text x="${cx}" y="${H - 8}" font-size="3.2" fill="#555" text-anchor="middle">FurForm photo mat, ${m.paper.toUpperCase()}. Keep it flat; walk round taking photos from high and low.</text>` +
    `</svg>`
  );
}
