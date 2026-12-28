// A picture into stitches (auto-digitising): the picture's colours are reduced to a few threads, specks smaller than
// a stitch can show are merged into their neighbours, each colour's areas are traced into outlines with their holes,
// and each area becomes a fill: across its length when it's a thin line (so it sews like satin), at an angle
// otherwise. Big areas go first and details on top. The background (the colour round the picture's edge, or
// see-through pixels) isn't stitched unless asked.

import type { EmbObject } from './digitize';
import type { Thread } from './design';
import { areasOf } from './lettering';

type V2 = [number, number];
export interface Picture {
  w: number;
  h: number;
  data: Uint8ClampedArray | Uint8Array;
}
export interface PictureOptions {
  /** Width of the embroidery, mm. */
  width: number;
  /** How many thread colours (2 to 12). */
  colors: number;
  /** Leave the background unstitched. */
  dropBackground?: boolean;
  /** Smallest area kept, mm². */
  minArea?: number;
}
export interface PictureResult {
  objects: EmbObject[];
  threads: Thread[];
  /** mm per traced pixel. */
  res: number;
  /** Which thread was the background (left out), or -1. */
  background: number;
}

// ---------- colours ----------
const lin = (c: number) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
/** sRGB to CIE Lab: distances in it follow what eyes see. */
function lab(r: number, g: number, b: number): [number, number, number] {
  const R = lin(r),
    G = lin(g),
    B = lin(b),
    f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389) / 27 / 116 + 16 / 116),
    x = f((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047),
    y = f(R * 0.2126 + G * 0.7152 + B * 0.0722),
    z = f((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** The picture scaled to the traced size (box-averaged), with a see-through mask. */
function resample(p: Picture, W: number, H: number) {
  const rgb = new Float32Array(W * H * 3),
    clear = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor((x * p.w) / W),
        x1 = Math.max(x0 + 1, Math.floor(((x + 1) * p.w) / W)),
        y0 = Math.floor((y * p.h) / H),
        y1 = Math.max(y0 + 1, Math.floor(((y + 1) * p.h) / H));
      let r = 0,
        g = 0,
        b = 0,
        a = 0,
        n = 0;
      for (let yy = y0; yy < y1; yy++)
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * p.w + xx) * 4,
            al = p.data[i + 3] / 255;
          r += p.data[i] * al;
          g += p.data[i + 1] * al;
          b += p.data[i + 2] * al;
          a += al;
          n++;
        }
      const k = y * W + x;
      if (a / n < 0.5) clear[k] = 1;
      else {
        rgb[k * 3] = r / a;
        rgb[k * 3 + 1] = g / a;
        rgb[k * 3 + 2] = b / a;
      }
    }
  return { rgb, clear };
}

/** k-means in Lab, started k-means++ style from a fixed seed so the same picture always gives the same threads. */
function kmeans(pts: [number, number, number][], k: number): [number, number, number][] {
  let seed = 12345;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
  const d2 = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const c: [number, number, number][] = [pts[Math.floor(rnd() * pts.length)]];
  while (c.length < k) {
    const w = pts.map(p => Math.min(...c.map(q => d2(p, q))));
    const tot = w.reduce((a, b) => a + b, 0);
    if (tot === 0) break;
    let t = rnd() * tot,
      i = 0;
    for (; i < w.length - 1 && t > w[i]; i++) t -= w[i];
    c.push(pts[i]);
  }
  for (let it = 0; it < 20; it++) {
    const sum = c.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let bi = 0,
        bd = Infinity;
      c.forEach((q, j) => {
        const d = d2(p, q);
        if (d < bd) ((bd = d), (bi = j));
      });
      const s = sum[bi];
      s[0] += p[0];
      s[1] += p[1];
      s[2] += p[2];
      s[3]++;
    }
    let moved = 0;
    sum.forEach((s, j) => {
      if (!s[3]) return;
      const n: [number, number, number] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
      moved = Math.max(moved, d2(n, c[j]));
      c[j] = n;
    });
    if (moved < 0.01) break;
  }
  return c;
}

// ---------- areas ----------
/** Connected areas (4-neighbour) of each label. */
function components(lab: Int32Array, W: number, H: number) {
  const comp = new Int32Array(W * H).fill(-1),
    sizes: number[] = [],
    labels: number[] = [];
  const stack: number[] = [];
  for (let i = 0; i < W * H; i++) {
    if (comp[i] >= 0) continue;
    const id = sizes.length,
      L = lab[i];
    let n = 0;
    comp[i] = id;
    stack.push(i);
    while (stack.length) {
      const j = stack.pop()!,
        x = j % W,
        y = (j / W) | 0;
      n++;
      for (const k of [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, y > 0 ? j - W : -1, y < H - 1 ? j + W : -1])
        if (k >= 0 && comp[k] < 0 && lab[k] === L) {
          comp[k] = id;
          stack.push(k);
        }
    }
    sizes.push(n);
    labels.push(L);
  }
  return { comp, sizes, labels };
}
/** Areas smaller than `min` pixels take the label they share the most edge with. */
function mergeSpecks(lab: Int32Array, W: number, H: number, min: number) {
  for (let pass = 0; pass < 6; pass++) {
    const { comp, sizes } = components(lab, W, H);
    const small = new Map<number, Map<number, number>>();
    for (let i = 0; i < W * H; i++) {
      const c = comp[i];
      if (sizes[c] >= min) continue;
      const x = i % W,
        y = (i / W) | 0;
      let m = small.get(c);
      if (!m) small.set(c, (m = new Map()));
      for (const k of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1])
        if (k >= 0 && comp[k] !== c) m.set(lab[k], (m.get(lab[k]) ?? 0) + 1);
    }
    if (!small.size) return;
    const to = new Map<number, number>();
    for (const [c, m] of small) {
      let best = -1,
        bn = 0;
      for (const [L, n] of m) if (n > bn) ((bn = n), (best = L));
      if (best >= 0) to.set(c, best);
    }
    if (!to.size) return;
    for (let i = 0; i < W * H; i++) {
      const t = to.get(comp[i]);
      if (t !== undefined) lab[i] = t;
    }
  }
}

/**
 * The outlines of the pixels with label L, along pixel edges (inside on the right going round, in picture
 * coordinates), as closed loops of corner points.
 */
function trace(lab: Int32Array, W: number, H: number, L: number): V2[][] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && lab[y * W + x] === L;
  // directed edges keyed by their start corner; corner id = y * (W + 1) + x
  const out = new Map<number, number[]>(),
    id = (x: number, y: number) => y * (W + 1) + x,
    add = (a: number, b: number) => {
      const l = out.get(a);
      if (l) l.push(b);
      else out.set(a, [b]);
    };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!at(x, y)) continue;
      if (!at(x, y - 1)) add(id(x, y), id(x + 1, y));
      if (!at(x + 1, y)) add(id(x + 1, y), id(x + 1, y + 1));
      if (!at(x, y + 1)) add(id(x + 1, y + 1), id(x, y + 1));
      if (!at(x - 1, y)) add(id(x, y + 1), id(x, y));
    }
  const loops: V2[][] = [],
    pt = (c: number): V2 => [c % (W + 1), Math.floor(c / (W + 1))];
  for (const [start] of out) {
    while (out.get(start)?.length) {
      const loop: number[] = [start];
      let prev = start,
        cur = out.get(start)!.shift()!;
      while (cur !== start) {
        loop.push(cur);
        const nx = out.get(cur);
        if (!nx?.length) break;
        // at a corner where two areas touch diagonally, turn right (keeps diagonal neighbours apart)
        let k = 0;
        if (nx.length > 1) {
          const [px, py] = pt(prev),
            [cx, cy] = pt(cur),
            dx = cx - px,
            dy = cy - py;
          k = nx.findIndex(n => {
            const [qx, qy] = pt(n);
            return qx - cx === -dy && qy - cy === dx;
          });
          if (k < 0) k = 0;
        }
        prev = cur;
        cur = nx.splice(k, 1)[0];
      }
      if (loop.length > 3) loops.push(loop.map(pt));
    }
  }
  return loops;
}

/** Douglas–Peucker on a closed loop. */
function simplify(loop: V2[], tol: number): V2[] {
  if (loop.length < 5) return loop;
  // split at the two points furthest apart so both halves are open runs
  let far = 0,
    fd = -1;
  for (let i = 1; i < loop.length; i++) {
    const d = (loop[i][0] - loop[0][0]) ** 2 + (loop[i][1] - loop[0][1]) ** 2;
    if (d > fd) ((fd = d), (far = i));
  }
  const dp = (p: V2[]): V2[] => {
    if (p.length < 3) return p;
    const a = p[0],
      b = p[p.length - 1],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      L = Math.hypot(dx, dy) || 1;
    let bi = 0,
      bd = -1;
    for (let i = 1; i < p.length - 1; i++) {
      const d = Math.abs((p[i][0] - a[0]) * dy - (p[i][1] - a[1]) * dx) / L;
      if (d > bd) ((bd = d), (bi = i));
    }
    if (bd <= tol) return [a, b];
    return [...dp(p.slice(0, bi + 1)).slice(0, -1), ...dp(p.slice(bi))];
  };
  const one = dp(loop.slice(0, far + 1)),
    two = dp([...loop.slice(far), loop[0]]);
  return [...one.slice(0, -1), ...two.slice(0, -1)];
}
/** Cuts each corner a little (at most `cut` pixels along each side): takes the pixel steps off curves while real
 *  corners stay sharp. */
function soften(l: V2[], cut = 0.6): V2[] {
  const out: V2[] = [];
  for (let i = 0; i < l.length; i++) {
    const a = l[i],
      b = l[(i + 1) % l.length],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      t = Math.min(0.25, cut / L);
    out.push(
      [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
      [b[0] - (b[0] - a[0]) * t, b[1] - (b[1] - a[1]) * t],
    );
  }
  return out;
}

/** The direction an area is longest in, degrees (from its second moments). */
function longAxis(l: V2[]): number {
  let cx = 0,
    cy = 0;
  for (const p of l) ((cx += p[0]), (cy += p[1]));
  cx /= l.length;
  cy /= l.length;
  let xx = 0,
    yy = 0,
    xy = 0;
  for (const p of l) {
    const dx = p[0] - cx,
      dy = p[1] - cy;
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  }
  return (0.5 * Math.atan2(2 * xy, xx - yy) * 180) / Math.PI;
}
const perimeter = (l: V2[]) =>
  l.reduce((s, p, i) => s + Math.hypot(l[(i + 1) % l.length][0] - p[0], l[(i + 1) % l.length][1] - p[1]), 0);
const absArea = (l: V2[]) => {
  let a = 0;
  for (let i = 0; i < l.length; i++) {
    const p = l[i],
      q = l[(i + 1) % l.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a / 2);
};

/** The picture as embroidery objects, centred on 0, 0 (mm, y up). */
export function pictureToStitches(p: Picture, o: PictureOptions): PictureResult {
  if (!(o.width > 5)) throw new Error('Make it at least 5 mm wide.');
  const k = Math.max(2, Math.min(12, Math.round(o.colors)));
  // traced at about 0.2 mm a pixel (up to 600 pixels across): finer than a stitch can show
  const W = Math.max(16, Math.min(600, Math.round(o.width / 0.2))),
    res = o.width / W,
    H = Math.max(1, Math.round((W * p.h) / p.w)),
    { rgb, clear } = resample(p, W, H);
  // colours: k-means on up to 20 000 of the picture's pixels
  const idx: number[] = [];
  for (let i = 0; i < W * H; i++) if (!clear[i]) idx.push(i);
  if (!idx.length) throw new Error('The picture is see-through all over.');
  const step = Math.max(1, Math.floor(idx.length / 20000)),
    sample = idx.filter((_, i) => i % step === 0).map(i => lab(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2])),
    centres = kmeans(sample, k),
    labels = new Int32Array(W * H).fill(-1);
  for (const i of idx) {
    const L = lab(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
    let bi = 0,
      bd = Infinity;
    centres.forEach((c, j) => {
      const d = (L[0] - c[0]) ** 2 + (L[1] - c[1]) ** 2 + (L[2] - c[2]) ** 2;
      if (d < bd) ((bd = d), (bi = j));
    });
    labels[i] = bi;
  }
  // each thread's colour: the average of its pixels
  const avg = centres.map(() => [0, 0, 0, 0]);
  for (const i of idx) {
    const a = avg[labels[i]];
    a[0] += rgb[i * 3];
    a[1] += rgb[i * 3 + 1];
    a[2] += rgb[i * 3 + 2];
    a[3]++;
  }
  const CLEAR = centres.length; // see-through pixels are their own label
  for (let i = 0; i < W * H; i++) if (clear[i]) labels[i] = CLEAR;
  mergeSpecks(labels, W, H, Math.max(4, Math.round((o.minArea ?? 1.5) / (res * res))));
  // the background: see-through, or the colour round most of the edge
  let background = -1;
  if (o.dropBackground ?? true) {
    const edge = new Map<number, number>();
    for (let x = 0; x < W; x++)
      for (const y of [0, H - 1]) edge.set(labels[y * W + x], (edge.get(labels[y * W + x]) ?? 0) + 1);
    for (let y = 0; y < H; y++)
      for (const x of [0, W - 1]) edge.set(labels[y * W + x], (edge.get(labels[y * W + x]) ?? 0) + 1);
    let best = -1,
      bn = 0;
    for (const [L, n] of edge) if (n > bn) ((bn = n), (best = L));
    if (bn > 2 * (W + H) * 0.5) background = best;
  }
  // per thread: its areas, biggest threads first
  const count = new Map<number, number>();
  for (let i = 0; i < W * H; i++) count.set(labels[i], (count.get(labels[i]) ?? 0) + 1);
  const order = [...count.keys()]
    .filter(L => L !== CLEAR && L !== background)
    .sort((a, b) => count.get(b)! - count.get(a)!);
  const threads: Thread[] = [],
    objects: EmbObject[] = [],
    toMM = (q: V2): V2 => [(q[0] - W / 2) * res, (H / 2 - q[1]) * res],
    minA = o.minArea ?? 1.5;
  order.forEach((L, n) => {
    const a = avg[L],
      thread: Thread = {
        rgb: (Math.round(a[0] / a[3]) << 16) | (Math.round(a[1] / a[3]) << 8) | Math.round(a[2] / a[3]),
        name: `Colour ${n + 1}`,
      };
    threads.push(thread);
    const loops = trace(labels, W, H, L)
      .map(l => soften(simplify(l, 0.7)).map(toMM))
      .filter(l => l.length >= 3);
    const areas = areasOf(loops).filter(x => absArea(x.outer) - x.holes.reduce((s, h) => s + absArea(h), 0) >= minA);
    // nearest next, from where the last ended, to keep jumps short
    let at: V2 = objects.length ? objects[objects.length - 1].outer[0] : [-1e9, -1e9];
    const left = [...areas];
    while (left.length) {
      let bi = 0,
        bd = Infinity;
      left.forEach((x, i) => {
        const d = Math.hypot(x.outer[0][0] - at[0], x.outer[0][1] - at[1]);
        if (d < bd) ((bd = d), (bi = i));
      });
      const x = left.splice(bi, 1)[0],
        A = absArea(x.outer) - x.holes.reduce((s, h) => s + absArea(h), 0),
        thick = (2 * A) / perimeter(x.outer),
        // a thin line is sewn across its length, like satin; a wide area at an angle that changes per thread
        angle = thick < 2.5 ? longAxis(x.outer) + 90 : [45, 135, 15, 105, 75, 165][n % 6];
      objects.push({
        kind: 'fill',
        thread,
        outer: x.outer,
        holes: x.holes,
        angle,
        spacing: 0.4,
        length: 3,
        underlay: thick >= 2.5,
      });
      at = x.outer[0];
    }
  });
  return { objects, threads, res, background: background === CLEAR ? -1 : background };
}
