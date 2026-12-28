// Board artwork at exact size: the copper to transfer onto the board (toner, photo-resist film, or by hand with a resist pen),
// the parts overlay, and the drilling guide. Also Gerber and Excellon files, for anyone who'd rather send it to a board house.
import type { Pad, RouteOut } from './pcbroute';

/** A part on the board, for the artwork: reference, value, kind, pads and where it sits (mm). */
export interface Part2 {
  ref: string;
  value: string;
  kind: string;
  pads: Pad[];
  round?: number /* socket radius */;
  at: [number, number];
}
/** A routed board ready for artwork: its name, outline (mm), parts and the router's output. */
export interface Board {
  name: string;
  box: [number, number, number, number];
  parts: Part2[];
  offPads: Pad[];
  netNames: string[];
  r: RouteOut;
}
/** The sheets the artwork can print: copper for transfer, copper to trace with a resist pen, the parts overlay, drilling, preview. */
export type Layer = 'copper' | 'copperPen' | 'overlay' | 'drill' | 'preview';
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const round3 = (v: number) => +v.toFixed(3);
/** Colours used to tell drill sizes apart on the drill sheet. */
export const DRILL_COL = ['#c0392b', '#2471a3', '#1e8449', '#7d3c98', '#b9770e', '#117a65'];
/** Parts-side links are J1, J2…; copper-side insulated wires W1, W2… */
export function linkNames(board: Board): [RouteOut['jumpers'][number], string][] {
  let j = 0,
    w = 0;
  return board.r.jumpers.map(jumper => [jumper, jumper.side === 'copper' ? `W${++w}` : `J${++j}`]);
}
/** The board's drill sizes (mm) and how many holes of each. */
export function drills(board: Board) {
  const m = new Map<number, number>();
  for (const pad of board.r.pads) m.set(pad.drill, (m.get(pad.drill) ?? 0) + 1);
  return [...m].sort((a, c) => a[0] - c[0]);
}

/** One layer as an SVG sized in real millimetres. 'copper' is drawn as seen through the board from the parts side, which is what toner transfer and photo-resist film want; 'copperPen' is the copper as you look at it, for drawing on by hand. */
export function layerSvg(
  board: Board,
  layer: Layer,
  o: {
    guide?: boolean;
    margin?: number;
    clear?: boolean;
    /** turned a quarter turn, to fit the page */ turn?: boolean;
  } = {},
) {
  const [x0, y0, x1, y1] = board.box,
    m = o.margin ?? 8,
    W = x1 - x0 + 2 * m,
    H = y1 - y0 + 2 * m,
    mir = layer === 'copperPen',
    P = (x: number, y: number): [number, number] => [round3(m + (mir ? x1 - x : x - x0)), round3(m + (y1 - y))];
  const ink = '#000',
    r = board.r;
  let g = '';
  const outline = `<rect x="${m}" y="${m}" width="${round3(x1 - x0)}" height="${round3(y1 - y0)}" fill="none" stroke="${layer === 'preview' ? '#7a6a3a' : ink}" stroke-width="0.15"/>`;
  const corners = (
    [
      [m, m, -1, -1],
      [m + x1 - x0, m, 1, -1],
      [m, m + y1 - y0, -1, 1],
      [m + x1 - x0, m + y1 - y0, 1, 1],
    ] as const
  )
    .map(
      ([x, y, sx, sy]) =>
        `<path d="M${round3(x + sx * 1.5)} ${round3(y)}h${sx * 3}M${round3(x)} ${round3(y + sy * 1.5)}v${sy * 3}" stroke="${ink}" stroke-width="0.2"/>`,
    )
    .join('');
  if (layer === 'copper' || layer === 'copperPen' || layer === 'preview') {
    const cu = layer === 'preview' ? '#c7883a' : ink;
    if (r.pour.length)
      g += `<path fill="${cu}" d="${r.pour
        .map(([a, c, d, e]) => {
          const [p, q] = P(a, e),
            [s, t] = P(d, c);
          const xa = Math.min(p, s),
            ya = Math.min(q, t);
          return `M${xa} ${ya}h${round3(Math.abs(s - p))}v${round3(Math.abs(t - q))}h${round3(-Math.abs(s - p))}z`;
        })
        .join('')}"/>`;
    for (const trace of r.traces)
      g += `<polyline points="${trace.pts.map(p => P(...p).join(',')).join(' ')}" fill="none" stroke="${cu}" stroke-width="${round3(trace.w)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    for (const pad of r.pads) {
      const [x, y] = P(pad.x, pad.y);
      g += `<circle cx="${x}" cy="${y}" r="${round3(pad.d / 2)}" fill="${cu}"/>`;
      if (o.guide !== false)
        g += `<circle cx="${x}" cy="${y}" r="${round3(Math.min(0.35, pad.drill / 3))}" fill="${layer === 'preview' ? '#2b2416' : '#fff'}"/>`;
    }
    if (layer === 'preview') {
      g = `<rect x="${m}" y="${m}" width="${round3(x1 - x0)}" height="${round3(y1 - y0)}" fill="#2b2416"/>` + g;
      for (const u of r.unrouted) {
        const [a, c] = P(u.a.x, u.a.y),
          [d, e] = P(u.b.x, u.b.y);
        g += `<line x1="${a}" y1="${c}" x2="${d}" y2="${e}" stroke="#ff4d6d" stroke-width="0.35" stroke-dasharray="1 0.8"/>`;
      }
      for (const jumper of r.jumpers) {
        const [a, c] = P(jumper.a.x, jumper.a.y),
          [d, e] = P(jumper.b.x, jumper.b.y);
        g += `<line x1="${a}" y1="${c}" x2="${d}" y2="${e}" stroke="${jumper.side === 'copper' ? '#ffb347' : '#d8dde3'}" stroke-width="0.6" stroke-linecap="round"${jumper.side === 'copper' ? ' stroke-dasharray="0.2 1"' : ''} opacity=".95"/>`;
      }
    }
    if (layer === 'copperPen')
      linkNames(board).forEach(([j, nm]) => {
        if (j.side !== 'copper') return;
        const [a, c] = P(j.a.x, j.a.y),
          [d, e] = P(j.b.x, j.b.y);
        g += `<line x1="${a}" y1="${c}" x2="${d}" y2="${e}" stroke="#888" stroke-width="0.3" stroke-dasharray="0.6 0.6"/><text x="${round3((a + d) / 2)}" y="${round3((c + e) / 2 - 0.8)}" font-size="1.8" text-anchor="middle" font-family="Arial" fill="#555">${nm} (insulated wire)</text>`;
      });
    const label =
      layer === 'copperPen'
        ? 'COPPER SIDE, AS YOU SEE IT: FOR RESIST PEN OR RUB-ON TRANSFERS'
        : layer === 'copper'
          ? 'COPPER: PRINT SIDE DOWN ONTO THE BOARD (TONER TRANSFER OR PHOTO FILM)'
          : '';
    if (label)
      g += `<text x="${m}" y="${m - 2.2}" font-size="2.2" font-family="Arial, sans-serif" fill="${ink}">${esc(board.name)} · ${label}</text>`;
  }
  if (layer === 'overlay') {
    for (const p of board.parts) {
      const pts = p.pads.map(pad => P(pad.x, pad.y));
      if (!pts.length) continue;
      const [cx, cy] = P(...p.at);
      if (p.round)
        g += `<circle cx="${cx}" cy="${cy}" r="${round3(p.round)}" fill="none" stroke="${ink}" stroke-width="0.25"/><path d="M${cx - 1.4} ${round3(cy - p.round)}a1.4 1.4 0 0 0 2.8 0" fill="none" stroke="${ink}" stroke-width="0.25"/>`;
      else if (pts.length === 2) {
        const [[a, c], [d, e]] = pts,
          L = Math.hypot(d - a, e - c),
          ang = (Math.atan2(e - c, d - a) * 180) / Math.PI,
          bl = Math.max(2, L - 4.2),
          bw = /ecap|canecap/.test(p.kind) ? Math.min(10, Math.max(5, L * 0.8)) : /cap/.test(p.kind) ? 3.2 : 2.6;
        g += `<g transform="translate(${round3((a + d) / 2)} ${round3((c + e) / 2)}) rotate(${round3(ang)})">${/ecap/.test(p.kind) ? `<circle r="${round3(bw / 2)}" fill="none" stroke="${ink}" stroke-width="0.25"/>` : `<rect x="${round3(-bl / 2)}" y="${round3(-bw / 2)}" width="${round3(bl)}" height="${round3(bw)}" rx="${round3(bw / 2.5)}" fill="none" stroke="${ink}" stroke-width="0.25"/><path d="M${round3(-L / 2 + 1.3)} 0H${round3(-bl / 2)}M${round3(bl / 2)} 0H${round3(L / 2 - 1.3)}" stroke="${ink}" stroke-width="0.2"/>`}${/diode|led|selen/.test(p.kind) ? `<path d="M${round3(bl / 2 - 1)} ${round3(-bw / 2)}v${round3(bw)}" stroke="${ink}" stroke-width="0.45"/>` : ''}${/ecap/.test(p.kind) ? `<text x="${round3(-L / 2 + 0.3)}" y="-1.6" font-size="2" font-family="Arial" fill="${ink}">+</text>` : ''}</g>`;
      } else {
        const xs = pts.map(q => q[0]),
          ys = pts.map(q => q[1]),
          lx = Math.min(...xs) - 2.2,
          ly = Math.min(...ys) - 2.2;
        g += `<rect x="${round3(lx)}" y="${round3(ly)}" width="${round3(Math.max(...xs) - lx + 2.2)}" height="${round3(Math.max(...ys) - ly + 2.2)}" rx="1" fill="none" stroke="${ink}" stroke-width="0.25"/>`;
      }
      g += `<text x="${cx}" y="${round3(cy + (p.round ? p.round + 3 : 4.2))}" font-size="2.3" font-weight="700" text-anchor="middle" font-family="Arial, sans-serif" fill="${ink}">${esc(p.ref)}</text><text x="${cx}" y="${round3(cy + (p.round ? p.round + 5.6 : 6.6))}" font-size="1.8" text-anchor="middle" font-family="Arial, sans-serif" fill="#444">${esc(p.value.slice(0, 18))}</text>`;
    }
    for (const [j, nm] of linkNames(board)) {
      if (j.side === 'copper') continue;
      const [a, c] = P(j.a.x, j.a.y),
        [d, e] = P(j.b.x, j.b.y);
      g += `<line x1="${a}" y1="${c}" x2="${d}" y2="${e}" stroke="${ink}" stroke-width="0.5" stroke-dasharray="1.2 0.7"/><text x="${round3((a + d) / 2)}" y="${round3((c + e) / 2 - 1)}" font-size="2" font-weight="700" text-anchor="middle" font-family="Arial" fill="${ink}">${nm}</text>`;
    }
    for (const p of board.offPads) {
      const [x, y] = P(p.x, p.y),
        dl = p.x - x0,
        dr = x1 - p.x,
        dt = y1 - p.y,
        db = p.y - y0,
        mn = Math.min(dl, dr, dt, db),
        lab = esc(p.label ?? '');
      if (mn === dt || mn === db) {
        const down = mn === dt;
        g += `<text transform="translate(${x} ${round3(y + (down ? 2.6 : -2.6))}) rotate(${down ? 90 : -90})" font-size="1.9" font-family="Arial, sans-serif" fill="${ink}">${lab}</text>`;
      } else {
        const left = mn === dl;
        g += `<text x="${round3(x + (left ? 2.6 : -2.6))}" y="${round3(y + 0.7)}" font-size="1.9" text-anchor="${left ? 'start' : 'end'}" font-family="Arial, sans-serif" fill="${ink}">${lab}</text>`;
      }
    }
    for (const p of board.r.pads) {
      const [x, y] = P(p.x, p.y);
      g += `<circle cx="${x}" cy="${y}" r="${round3(p.d / 2)}" fill="none" stroke="#999" stroke-width="0.15"/>`;
    }
    g += `<text x="${m}" y="${m - 2.2}" font-size="2.2" font-family="Arial, sans-serif" fill="${ink}">${esc(board.name)} · PARTS SIDE</text>`;
  }
  if (layer === 'drill') {
    const ds = drills(board).map(d => d[0]);
    for (const pad of board.r.pads) {
      const [x, y] = P(pad.x, pad.y),
        col = DRILL_COL[ds.indexOf(pad.drill) % DRILL_COL.length];
      g += `<circle cx="${x}" cy="${y}" r="${round3(pad.drill / 2)}" fill="none" stroke="${col}" stroke-width="0.25"/><path d="M${round3(x - 1.2)} ${y}h2.4M${x} ${round3(y - 1.2)}v2.4" stroke="${col}" stroke-width="0.12"/>`;
    }
    g += `<text x="${m}" y="${m - 2.2}" font-size="2.2" font-family="Arial, sans-serif" fill="${ink}">${esc(board.name)} · DRILLING, FROM THE PARTS SIDE</text>`;
  }
  const inner = `${layer === 'preview' || o.clear ? '' : `<rect width="${round3(W)}" height="${round3(H)}" fill="#fff"/>`}${g}${layer === 'preview' ? '' : outline + corners}`;
  if (o.turn)
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${round3(H)}mm" height="${round3(W)}mm" viewBox="0 0 ${round3(H)} ${round3(W)}"><g transform="translate(${round3(H)} 0) rotate(90)">${inner}</g></svg>`,
      W: H,
      H: W,
    };
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${round3(W)}mm" height="${round3(H)}mm" viewBox="0 0 ${round3(W)} ${round3(H)}">${inner}</svg>`,
    W,
    H,
  };
}

/** A 100 mm and a 4 inch bar: measure them on the printout before transferring, to be sure it printed at full size. */
export const scaleSvg = () =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="110mm" height="22mm" viewBox="0 0 110 22"><g stroke="#000" stroke-width="0.25" font-family="Arial" font-size="2.4">${Array.from({ length: 11 }, (_, i) => `<path d="M${2 + i * 10} 3v${i % 5 ? 2.5 : 4}"/>`).join('')}<path d="M2 3h100"/><text x="2" y="10.5">0</text><text x="98" y="10.5">100 mm</text>${Array.from({ length: 9 }, (_, i) => `<path d="M${2 + i * 12.7} 19v-${i % 2 ? 2.5 : 4}"/>`).join('')}<path d="M2 19h101.6"/><text x="104" y="19.6">4 in</text></g></svg>`;

// ---------- Gerber (RS-274X) and Excellon ----------
const gerberNum = (v: number) => Math.round(v * 1e6).toString();
/** The board as Gerber and drill files, for a board maker. */
export function gerbers(board: Board): { name: string; data: string }[] {
  const [x0, y0] = board.box,
    X = (x: number) => gerberNum(x - x0),
    Y = (y: number) => gerberNum(y - y0),
    base = board.name.replace(/[^\w-]+/g, '_') || 'board';
  const head = (what: string, pol: 'Positive' | 'Negative' = 'Positive') =>
    `G04 ${what}, made by FurForm*\n%TF.GenerationSoftware,FurForm*%\n%TF.FileFunction,${what}*%\n%TF.FilePolarity,${pol}*%\n%FSLAX46Y46*%\n%MOMM*%\n%LPD*%\n`;
  // copper, on the bottom (solder) side
  const ap = new Map<string, number>(),
    apt = (d: number) => {
      const k = d.toFixed(4);
      if (!ap.has(k)) ap.set(k, 10 + ap.size);
      return ap.get(k)!;
    };
  let body = '';
  for (const trace of board.r.traces) {
    body += `D${apt(trace.w)}*\nX${X(trace.pts[0][0])}Y${Y(trace.pts[0][1])}D02*\n`;
    for (const p of trace.pts.slice(1)) body += `X${X(p[0])}Y${Y(p[1])}D01*\n`;
  }
  for (const pad of board.r.pads) body += `D${apt(pad.d)}*\nX${X(pad.x)}Y${Y(pad.y)}D03*\n`;
  for (const [a, c, d, e] of board.r.pour)
    body += `G36*\nX${X(a)}Y${Y(c)}D02*\nX${X(d)}Y${Y(c)}D01*\nX${X(d)}Y${Y(e)}D01*\nX${X(a)}Y${Y(e)}D01*\nX${X(a)}Y${Y(c)}D01*\nG37*\n`;
  const cu =
    head('Copper,L2,Bot') + [...ap].map(([d, n]) => `%ADD${n}C,${d}*%\n`).join('') + 'G01*\n' + body + 'M02*\n';
  // board edge and the parts outlines
  const [bx0, by0, bx1, by1] = board.box,
    edge =
      head('Profile,NP') +
      '%ADD10C,0.1000*%\nD10*\nG01*\n' +
      `X${X(bx0)}Y${Y(by0)}D02*\nX${X(bx1)}Y${Y(by0)}D01*\nX${X(bx1)}Y${Y(by1)}D01*\nX${X(bx0)}Y${Y(by1)}D01*\nX${X(bx0)}Y${Y(by0)}D01*\nM02*\n`;
  let silk = head('Legend,Top') + '%ADD10C,0.1500*%\nD10*\nG01*\n';
  for (const p of board.parts) {
    if (p.round) {
      const n = 36;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * 2 * Math.PI;
        silk += `X${X(p.at[0] + p.round * Math.cos(a))}Y${Y(p.at[1] + p.round * Math.sin(a))}D0${i ? 1 : 2}*\n`;
      }
      continue;
    }
    const xs = p.pads.map(pad => pad.x),
      ys = p.pads.map(pad => pad.y);
    if (!xs.length) continue;
    const lx = Math.min(...xs) - 2,
      hx = Math.max(...xs) + 2,
      ly = Math.min(...ys) - 2,
      hy = Math.max(...ys) + 2;
    silk += `X${X(lx)}Y${Y(ly)}D02*\nX${X(hx)}Y${Y(ly)}D01*\nX${X(hx)}Y${Y(hy)}D01*\nX${X(lx)}Y${Y(hy)}D01*\nX${X(lx)}Y${Y(ly)}D01*\n`;
  }
  for (const jumper of board.r.jumpers.filter(jumper => jumper.side !== 'copper'))
    silk += `X${X(jumper.a.x)}Y${Y(jumper.a.y)}D02*\nX${X(jumper.b.x)}Y${Y(jumper.b.y)}D01*\n`;
  silk += 'M02*\n';
  const ds = drills(board);
  let drl =
    'M48\n; Drill file made by FurForm\nMETRIC,TZ\n' +
    ds.map(([d], i) => `T${i + 1}C${d.toFixed(3)}\n`).join('') +
    '%\n';
  ds.forEach(([d], i) => {
    drl += `T${i + 1}\n`;
    for (const pad of board.r.pads)
      if (pad.drill === d) drl += `X${(pad.x - x0).toFixed(3)}Y${(pad.y - y0).toFixed(3)}\n`;
  });
  drl += 'M30\n';
  return [
    { name: `${base}-B_Cu.gbl`, data: cu },
    { name: `${base}-Edge_Cuts.gm1`, data: edge },
    { name: `${base}-F_Silkscreen.gto`, data: silk },
    { name: `${base}.drl`, data: drl },
  ];
}
