// An embroidery design as machines see it: a list of needle positions in tenths of a millimetre (y down, as in
// every machine format), each with what happens there, and the threads in sewing order.

export const enum Cmd {
  Stitch = 0,
  Jump = 1,
  Trim = 2,
  /** Stop and change to the next thread. */
  Color = 3,
  End = 4,
}
export interface Stitch {
  x: number;
  y: number;
  c: Cmd;
}
export interface Thread {
  /** 0xRRGGBB */
  rgb: number;
  name: string;
}
export interface Design {
  name: string;
  stitches: Stitch[];
  threads: Thread[];
}

/** Left, top, right, bottom of the needle positions (tenths of a mm). */
export function bounds(d: Design): [number, number, number, number] {
  let l = Infinity,
    t = Infinity,
    r = -Infinity,
    b = -Infinity;
  for (const s of d.stitches) {
    if (s.c === Cmd.End) continue;
    l = Math.min(l, s.x);
    t = Math.min(t, s.y);
    r = Math.max(r, s.x);
    b = Math.max(b, s.y);
  }
  return Number.isFinite(l) ? [l, t, r, b] : [0, 0, 0, 0];
}
export const stitchCount = (d: Design) => d.stitches.filter(s => s.c === Cmd.Stitch).length;
export const colorChanges = (d: Design) => d.stitches.filter(s => s.c === Cmd.Color).length;

/**
 * The design made ready for one format: whole units, every move no longer than the format allows (long stitches
 * split into equal shorter ones, long jumps into several jumps), one thread per colour block, and an End.
 */
export function normalize(d: Design, maxStitch: number, maxJump: number): Design {
  const out: Stitch[] = [];
  let x = 0,
    y = 0;
  const add = (tx: number, ty: number, c: Cmd) => {
    tx = Math.round(tx);
    ty = Math.round(ty);
    if (c === Cmd.Stitch || c === Cmd.Jump) {
      const max = c === Cmd.Stitch ? maxStitch : maxJump,
        n = Math.max(1, Math.ceil(Math.max(Math.abs(tx - x), Math.abs(ty - y)) / max));
      for (let i = 1; i <= n; i++) {
        const px = i === n ? tx : Math.round(x + ((tx - x) * i) / n),
          py = i === n ? ty : Math.round(y + ((ty - y) * i) / n);
        out.push({ x: px, y: py, c });
      }
      // keep the split steps' own rounding honest: each step is from where the last one actually landed
      x = tx;
      y = ty;
      return;
    }
    out.push({ x, y, c });
  };
  for (const s of d.stitches) {
    if (s.c === Cmd.End) break;
    add(s.x, s.y, s.c);
  }
  out.push({ x, y, c: Cmd.End });
  // a thread for every colour block
  const blocks = out.filter(s => s.c === Cmd.Color).length + 1,
    threads = d.threads.slice(0, blocks);
  while (threads.length < blocks) threads.push({ rgb: 0x000000, name: 'Thread ' + (threads.length + 1) });
  return { name: d.name, stitches: out, threads };
}

/** Thread blocks: the stitches sewn with each thread, in order (for previews and machines that list them). */
export function colorBlocks(d: Design): { thread: Thread; stitches: Stitch[] }[] {
  const out: { thread: Thread; stitches: Stitch[] }[] = [];
  let cur: Stitch[] = [];
  let k = 0;
  for (const s of d.stitches) {
    if (s.c === Cmd.Color) {
      out.push({ thread: d.threads[k] ?? { rgb: 0, name: '' }, stitches: cur });
      k++;
      cur = [];
      continue;
    }
    cur.push(s);
  }
  out.push({ thread: d.threads[k] ?? { rgb: 0, name: '' }, stitches: cur });
  return out;
}

/** Colour distance after compuphase.com/cmetric.htm (the "red mean" formula machines' software uses). */
export function colorDistance(a: number, b: number) {
  const r1 = (a >> 16) & 255,
    g1 = (a >> 8) & 255,
    b1 = a & 255,
    r2 = (b >> 16) & 255,
    g2 = (b >> 8) & 255,
    b2 = b & 255,
    rm = Math.round((r1 + r2) / 2),
    r = r1 - r2,
    g = g1 - g2,
    bb = b1 - b2;
  return (((512 + rm) * r * r) >> 8) + 4 * g * g + (((767 - rm) * bb * bb) >> 8);
}
/** The nearest chart entry (ties go to the later one, as in pyembroidery). */
export function nearest(rgb: number, chart: ({ 0: number } | null)[]): number {
  let best = -1,
    bd = Infinity;
  chart.forEach((t, i) => {
    if (!t) return;
    const d = colorDistance(rgb, t[0]);
    if (d <= bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}
