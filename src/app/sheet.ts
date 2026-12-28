// Lays the projected views out on an A4 sheet (third-angle: top above front, right beside it) with overall sizes,
// and draws the dimensions placed by hand (see ../shared/drawdims.ts and drawdlg.ts).
import { docStore, fmt, UNIT_WORD } from './store';
import type { V2 } from '../shared/types';
import { drawDim, measure, type SheetDim } from '../shared/drawdims';

/** Where a view sits on the sheet: its corner (x, y in sheet mm, y down), scale k, and its own lowest corner. */
export interface Placed {
  x: number;
  y: number;
  k: number;
  min: V2;
}
/** A view's own millimetres to sheet millimetres, and back. */
export const toSheet = (pl: Placed, q: V2): V2 => [pl.x + (q[0] - pl.min[0]) * pl.k, pl.y - (q[1] - pl.min[1]) * pl.k];
export const toView = (pl: Placed, P: V2): V2 => [pl.min[0] + (P[0] - pl.x) / pl.k, pl.min[1] - (P[1] - pl.y) / pl.k];
/** What a dimension says: the size in the design's units, ⌀ or R in front for circles, degrees for angles. */
export const dimLabel = (d: SheetDim, v: number) =>
  !Number.isFinite(v)
    ? '?'
    : d.t === 'ang'
      ? `${+v.toFixed(1)}°`
      : (d.t === 'dia' ? '⌀' : d.t === 'rad' ? 'R' : '') + fmt(v);
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`),
  f = (n: number) => +n.toFixed(3);
/** Lays out front, top, right and 3D views on an A4 sheet with overall sizes, as SVG and DXF layers. */
export function drawSheet(
  views: any[],
  name: string,
  dims: SheetDim[] = [],
  opts: { auto?: boolean; picked?: string | null } = {},
): { svg: string; layers: any[]; place: Record<string, Placed> } {
  const [F, Tp, R, I] = views,
    W = (v: any) => v.max[0] - v.min[0],
    H = (v: any) => v.max[1] - v.min[1],
    gap = 22,
    bx = 24,
    by = 168,
    SC = [20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005],
    s = SC.find(k => (W(F) + W(R)) * k + gap <= 190 && (H(F) + H(Tp)) * k + gap <= 142) ?? 0.002;
  const path = (p: any, X: (q: V2) => V2) => {
      const l: V2[] = p.t === 'line' ? [p.a, p.b] : p.pts;
      return 'M' + l.map(q => X(q).map(f).join(' ')).join('L');
    },
    o: string[] = [];
  const draw = (v: any, x: number, y: number, k: number) => {
    const X = (q: V2): V2 => [x + (q[0] - v.min[0]) * k, y - (q[1] - v.min[1]) * k];
    o.push(
      `<path d="${v.hid.map((p: any) => path(p, X)).join('')}" stroke-width=".18" stroke-dasharray="1.6 .9" stroke="#5d6f6a"/><path d="${v.vis.map((p: any) => path(p, X)).join('')}" stroke-width=".4"/>`,
    );
  };
  const text = (x: number, y: number, t: string, z = 3.4, a = 'middle', r = 0) =>
      o.push(
        `<text x="${f(x)}" y="${f(y)}" font-size="${z}" text-anchor="${a}" stroke="none" fill="#10231f"${r ? ` transform="rotate(${r} ${f(x)} ${f(y)})"` : ''}>${esc(t)}</text>`,
      ),
    tick = (x: number, y: number, dx: number, dy: number) =>
      o.push(
        `<path d="M${f(x)} ${f(y)}l${f(dx * 2 - dy * 0.6)} ${f(dy * 2 + dx * 0.6)}M${f(x)} ${f(y)}l${f(dx * 2 + dy * 0.6)} ${f(dy * 2 - dx * 0.6)}" stroke-width=".2"/>`,
      );
  const dh = (x0: number, x1: number, y: number, from: number, mm: number) => {
      o.push(
        `<path d="M${f(x0)} ${f(from)}V${f(y + 1.5)}M${f(x1)} ${f(from)}V${f(y + 1.5)}M${f(x0)} ${f(y)}H${f(x1)}" stroke-width=".18"/>`,
      );
      tick(x0, y, 1, 0);
      tick(x1, y, -1, 0);
      text((x0 + x1) / 2, y - 1, fmt(mm));
    },
    dv = (y0: number, y1: number, x: number, from: number, mm: number) => {
      o.push(
        `<path d="M${f(from)} ${f(y0)}H${f(x - 1.5)}M${f(from)} ${f(y1)}H${f(x - 1.5)}M${f(x)} ${f(y0)}V${f(y1)}" stroke-width=".18"/>`,
      );
      tick(x, y0, 0, -1);
      tick(x, y1, 0, 1);
      text(x - 1, (y0 + y1) / 2, fmt(mm), 3.4, 'middle', -90);
    };
  const fw = W(F) * s,
    fh = H(F) * s,
    th = H(Tp) * s,
    rx = bx + fw + gap,
    ty = by - fh - gap;
  draw(F, bx, by, s);
  draw(Tp, bx, ty, s);
  draw(R, rx, by, s);
  if (opts.auto !== false) {
    dh(bx, bx + fw, by + 8, by + 1, W(F));
    dv(by, by - fh, bx - 8, bx - 1, H(F));
    dv(ty, ty - th, bx - 8, bx - 1, H(Tp));
    dh(rx, rx + W(R) * s, by + 8, by + 1, W(R));
  }
  const place: Record<string, Placed> = {
    [F.name]: { x: bx, y: by, k: s, min: F.min },
    [Tp.name]: { x: bx, y: ty, k: s, min: Tp.min },
    [R.name]: { x: rx, y: by, k: s, min: R.min },
  };
  // the dimensions placed by hand, each in its own group so it can be picked and dragged
  for (const d of dims) {
    const pl = place[d.view];
    if (!pl) continue;
    const g = drawDim(d, pl.k, dimLabel),
      X = (q: V2) => toSheet(pl, q),
      col = d.lost ? '#c0262d' : d.id === opts.picked ? '#2e8a3a' : '#10231f',
      t = X(g.text.at);
    o.push(
      `<g data-dim="${d.id}" stroke="${col}"><path d="${g.lines.map(([a, b]) => `M${X(a).map(f).join(' ')}L${X(b).map(f).join(' ')}`).join('')}" stroke-width=".18"/>` +
        `<path d="${g.heads.map(h => 'M' + h.map(q => X(q).map(f).join(' ')).join('L') + 'Z').join('')}" fill="${col}" stroke="none"/>` +
        `<text x="${f(t[0])}" y="${f(t[1])}" font-size="3.4" text-anchor="middle" stroke="none" fill="${col}"${g.text.rot ? ` transform="rotate(${f(-g.text.rot)} ${f(t[0])} ${f(t[1])})"` : ''}>${esc(g.text.s)}</text>` +
        `<path class="hit" d="${g.lines.map(([a, b]) => `M${X(a).map(f).join(' ')}L${X(b).map(f).join(' ')}`).join('')}" stroke="transparent" stroke-width="3"/></g>`,
    );
  }
  const ix = Math.max(rx, 120),
    iw = 283 - ix,
    ih = Math.max(30, by - H(R) * s - 16 - 18),
    k = Math.min(iw / W(I), ih / H(I), s * 1.6);
  draw(I, ix + (iw - W(I) * k) / 2, 18 + (ih + H(I) * k) / 2, k);
  const ratio = s >= 1 ? `${s}:1` : `1:${+(1 / s).toFixed(0)}`;
  o.push('<path d="M8 8H289V202H8zM8 186H289M150 186V202M196 186V202M236 186V202" stroke-width=".5"/>');
  text(12, 196.5, name.slice(0, 48), 6, 'start');
  const cell = (x: number, a: string, b: string) => {
    text(x, 191, a, 2.7, 'start');
    text(x, 198, b, 4.2, 'start');
  };
  cell(153, 'Scale', ratio);
  cell(199, 'Units', UNIT_WORD[docStore.doc.units]);
  cell(239, 'Date', new Date().toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' }));
  const at = (v: any, x: number, y: number) =>
      [
        ['HIDDEN', v.hid, 8, true],
        ['VISIBLE', v.vis, 7, false],
      ].map(([name, prims, color, dash]) => ({ name, prims, color, dash, dx: x - v.min[0], dy: y - v.min[1] })),
    G = Math.max(20, W(F) * 0.25),
    off: Record<string, V2> = { [F.name]: [0, 0], [Tp.name]: [0, H(F) + G], [R.name]: [W(F) + G, 0] };
  // the hand-placed dimensions go into the DXF at full size, next to their view, on a layer of their own
  const dimLayers = dims
    .filter(d => off[d.view] && place[d.view])
    .map(d => {
      const v = views.find((x: any) => x.name === d.view),
        g = drawDim(d, place[d.view].k, dimLabel),
        dx = off[d.view][0] - v.min[0],
        dy = off[d.view][1] - v.min[1];
      return {
        name: 'DIMENSIONS',
        color: d.lost ? 1 : 3,
        prims: [
          ...g.lines.map(([a, b]) => ({ t: 'line', a, b })),
          ...g.heads.flatMap(h => [0, 1, 2].map(i => ({ t: 'line', a: h[i], b: h[(i + 1) % 3] }))),
        ],
        texts: [{ at: g.text.at, s: g.text.s, rot: g.text.rot, h: 3.4 / place[d.view].k }],
        dx,
        dy,
      };
    });
  void measure;
  return {
    place,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 297 210" width="297mm" height="210mm" fill="none" stroke="#10231f" stroke-linecap="round" stroke-linejoin="round" font-family="Lexend, 'Lexend Variable', Arial, sans-serif"><path d="M0 0H297V210H0z" fill="#fff" stroke="none"/>${o.join('')}</svg>`,
    layers: [
      ...at(F, 0, 0),
      ...at(Tp, 0, H(F) + G),
      ...at(R, W(F) + G, 0),
      ...at(I, W(F) + G + W(R) + G, 0),
      ...dimLayers,
    ],
  };
}
