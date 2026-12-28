// The Simulate window: every analysis on the circuit, from FurForm's own engine, the bundled ngspice, or both side by side.
import { cdlg, saveText, safeName } from './cdialog';
import {
  simOp,
  simAc,
  simNoise,
  simSpice,
  simMonteCarlo,
  simSweep,
  simTran,
  ngspice,
  stopSim,
  stopNg,
  type SimFlags,
  type NgOut,
  type Trial,
} from './simclient';
import { nets, KIND, emptyCircuit, type Circuit } from '../shared/circuit';
import { stats } from '../shared/montecarlo';
import { TEMPLATES, insertTpl } from '../shared/templates';
import type { OpResult } from '../shared/sim/types';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const SI: [number, string][] = [
  [1e9, 'G'],
  [1e6, 'M'],
  [1e3, 'k'],
  [1, ''],
  [1e-3, 'm'],
  [1e-6, 'µ'],
  [1e-9, 'n'],
  [1e-12, 'p'],
  [1e-15, 'f'],
];
/** A number with an SI prefix and unit for people to read ("4.7 kΩ", "22 nF"), d significant figures. */
export const si = (v: number, u = '', d = 4) => {
  if (!isFinite(v)) return '—';
  if (v === 0) return `0 ${u}`;
  const a = Math.abs(v);
  for (const [k, p] of SI) if (a >= k * 0.9995) return `${+(v / k).toPrecision(d)} ${p}${u}`;
  return `${v.toExponential(2)} ${u}`;
};
const toDb = (x: number) => 20 * Math.log10(Math.max(x, 1e-30));
const logspace = (a: number, b: number, perDec: number) => {
  const n = Math.max(2, Math.round(Math.log10(b / a) * perDec) + 1),
    out: number[] = [];
  for (let i = 0; i < n; i++) out.push(+(a * Math.pow(b / a, i / (n - 1))).toPrecision(6));
  return out;
};
const COL = ['#1f8a70', '#c2410c', '#2563eb', '#a21caf', '#ca8a04', '#0f766e', '#be123c', '#4d7c0f'];

// ---------- friendly names for nets ----------
const PIN: Record<string, Record<string, string>> = {
  triode: { a: 'plate', g: 'grid', k: 'cathode' },
  pentode: { a: 'plate', g1: 'grid', g2: 'screen', k: 'cathode' },
  tdiode: { a: 'plate', k: 'cathode' },
  spk: { '+': 'speaker +' },
  sig: { '+': 'input' },
  jack: { tip: 'jack' },
  dc: { '+': 'B+' },
  ptx: { h1: 'HV 1', h2: 'HV 2', ct: 'HV centre tap', f1: 'heater', f2: 'heater' },
  xfmr: { p1: 'OT primary', s1: 'OT secondary' },
  ppxfmr: { p1: 'OT plate 1', p2: 'OT plate 2', ct: 'OT centre tap', s1: 'OT secondary' },
  bias: { out: 'bias' },
  pot: { w: 'wiper' },
};
const RANK = [
  'input',
  'grid',
  'plate',
  'cathode',
  'screen',
  'B+',
  'OT',
  'speaker',
  'jack',
  'bias',
  'wiper',
  'HV',
  'heater',
];
/** One net as listed in the Simulate window: its internal root and the name people see. */
export interface NetRow {
  root: string;
  name: string;
}
/** The circuit's nets for pickers, ground left out. Each is named after its most telling part pin (a plate before a grid, say), and the list is in that order. */
export function netList(circuit: Circuit): NetRow[] {
  const n = nets(circuit),
    g = n.get('GND'),
    best = new Map<string, [number, string]>();
  for (const part of circuit.parts)
    for (const pin of Object.keys(KIND[part.kind]?.pins ?? {})) {
      const r = n.get(`${part.id}.${pin}`);
      if (!r || r === g) continue;
      const lab = PIN[part.kind]?.[pin],
        rank = lab ? RANK.findIndex(k => lab.startsWith(k)) : 99,
        name = lab ? `${part.ref}${part.unit ?? ''} ${lab}` : `${part.ref}${part.unit ?? ''}.${pin}`,
        cur = best.get(r);
      if (!cur || (rank >= 0 ? rank : 98) < cur[0]) best.set(r, [rank >= 0 ? rank : 98, name]);
    }
  const seen = new Map<string, number>();
  return [...best]
    .sort((a, b) => a[1][0] - b[1][0] || a[1][1].localeCompare(b[1][1]))
    .map(([root, [, name]]) => {
      const k = seen.get(name) ?? 0;
      seen.set(name, k + 1);
      return { root, name: k ? `${name} (${k + 1})` : name };
    });
}
const outGuess = (rows: NetRow[]) =>
  (
    rows.find(r => /speaker|OT secondary|jack/.test(r.name)) ??
    [...rows].reverse().find(r => /plate/.test(r.name)) ??
    rows[rows.length - 1]
  )?.root ?? '';

// ---------- a plot with zoom, pan and two cursors ----------
export interface Series {
  name: string;
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  color?: string;
  dash?: boolean;
}
interface PlotOpts {
  logY?: boolean;
  logX?: boolean;
  xUnit?: string;
  yUnit?: string;
  yLabel?: string;
  h?: number;
  bars?: boolean;
}
/** Draws one or more series as an SVG graph in host. */
export function plot(host: HTMLElement, series: Series[], o: PlotOpts = {}) {
  const W = 900,
    H = o.h ?? 340,
    L = 64,
    R = 14,
    T = 14,
    B = 34,
    xs = series.flatMap(series => Array.from(series.x)).filter(isFinite),
    ys = series.flatMap(series => Array.from(series.y)).filter(isFinite);
  if (!xs.length) {
    host.innerHTML = '<p class="note">Nothing to plot.</p>';
    return;
  }
  const full = { x0: Math.min(...xs), x1: Math.max(...xs) };
  let view = { ...full },
    curA: number | null = null,
    curB: number | null = null;
  const tx = (x: number) => (o.logX ? Math.log10(Math.max(x, 1e-30)) : x);
  const draw = () => {
    const a = tx(view.x0),
      b = tx(view.x1) === a ? a + 1 : tx(view.x1),
      vis = series.map(series => {
        const pts: [number, number][] = [];
        for (let i = 0; i < series.x.length; i++)
          if (series.x[i] >= view.x0 && series.x[i] <= view.x1 && isFinite(series.y[i]))
            pts.push([series.x[i], series.y[i]]);
        return pts;
      });
    const ty = (y: number) => (o.logY ? Math.log10(Math.max(y, 1e-30)) : y);
    let y0 = Infinity,
      y1 = -Infinity;
    for (const p of vis)
      for (const [, y] of p) {
        if (o.logY && !(y > 0)) continue;
        y0 = Math.min(y0, ty(y));
        y1 = Math.max(y1, ty(y));
      }
    if (!isFinite(y0)) {
      y0 = -1;
      y1 = 1;
    }
    if (o.bars) y0 = Math.min(0, y0);
    if (o.logY) {
      y0 -= 0.05;
      y1 += 0.05;
    }
    if (y1 - y0 < 1e-12) {
      y0 -= 0.5;
      y1 += 0.5;
    }
    const pad = (y1 - y0) * 0.06;
    y0 -= pad;
    y1 += pad;
    const X = (x: number) => L + ((tx(x) - a) / (b - a)) * (W - L - R),
      Y = (y: number) => T + ((y1 - ty(y)) / (y1 - y0)) * (H - T - B);
    const ticks = (lo: number, hi: number, n: number) => {
      const st = Math.pow(10, Math.floor(Math.log10((hi - lo) / n))),
        m = [1, 2, 5, 10].find(k => (hi - lo) / (st * k) <= n)! * st,
        out: number[] = [];
      for (let v = Math.ceil(lo / m) * m; v <= hi + m * 1e-9; v += m) out.push(+v.toPrecision(12));
      return out;
    };
    const xt = o.logX
      ? (() => {
          const out: number[] = [];
          for (let d = Math.floor(a); d <= Math.ceil(b); d++)
            for (const k of [1, 2, 5]) {
              const v = k * Math.pow(10, d);
              if (tx(v) >= a && tx(v) <= b) out.push(v);
            }
          return out;
        })()
      : ticks(view.x0, view.x1, 8);
    let g = `<rect class="bg" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}"/>`;
    for (const v of xt)
      g += `<line class="gr" x1="${X(v)}" x2="${X(v)}" y1="${T}" y2="${H - B}"/><text x="${X(v)}" y="${H - B + 16}" text-anchor="middle">${esc(si(v, o.xUnit ?? '', 3))}</text>`;
    for (const v of o.logY
      ? (() => {
          const out: number[] = [];
          for (let dd = Math.floor(y0); dd <= Math.ceil(y1); dd++)
            for (const k of [1, 2, 5]) {
              const v = k * Math.pow(10, dd);
              if (Math.log10(v) >= y0 && Math.log10(v) <= y1) out.push(v);
            }
          return out;
        })()
      : ticks(y0, y1, 6))
      g += `<line class="gr" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${esc(si(v, o.yUnit ?? '', 3))}</text>`;
    vis.forEach((pts, k) => {
      const s = series[k],
        col = s.color ?? COL[k % COL.length];
      if (o.bars) {
        const w = Math.max(1, ((W - L - R) / Math.max(1, pts.length)) * 0.8);
        for (const [x, y] of pts)
          g += `<rect x="${X(x) - w / 2}" y="${Math.min(Y(y), Y(0))}" width="${w}" height="${Math.abs(Y(0) - Y(y))}" fill="${col}" opacity=".8"/>`;
        return;
      }
      // long traces: keep each pixel column's lowest and highest point, so nothing is lost and the path stays small
      let d = '';
      if (pts.length > 4 * W) {
        let col0 = -1,
          lo = 0,
          hi = 0;
        const flush = () => {
          if (col0 >= 0) d += `${d ? 'L' : 'M'}${col0},${Y(lo).toFixed(1)}L${col0},${Y(hi).toFixed(1)}`;
        };
        for (const [x, y] of pts) {
          const c = Math.round(X(x));
          if (c !== col0) {
            flush();
            col0 = c;
            lo = hi = y;
          } else {
            lo = Math.min(lo, y);
            hi = Math.max(hi, y);
          }
        }
        flush();
      } else pts.forEach(([x, y], i) => (d += `${i ? 'L' : 'M'}${X(x).toFixed(1)},${Y(y).toFixed(1)}`));
      g += `<path d="${d}" fill="none" stroke="${col}" stroke-width="1.6"${s.dash ? ' stroke-dasharray="6 4"' : ''}/>`;
    });
    const at = (x: number) =>
      series.map(series => {
        let j = 0,
          best = Infinity;
        for (let i = 0; i < series.x.length; i++) {
          const e = Math.abs(tx(series.x[i]) - tx(x));
          if (e < best) {
            best = e;
            j = i;
          }
        }
        return series.y[j];
      });
    for (const [cx, lab] of [
      [curA, 'A'],
      [curB, 'B'],
    ] as const)
      if (cx !== null && cx >= view.x0 && cx <= view.x1)
        g += `<line x1="${X(cx)}" x2="${X(cx)}" y1="${T}" y2="${H - B}" stroke="var(--ink)" stroke-dasharray="3 3"/><text x="${X(cx) + 4}" y="${T + 12}" style="fill:var(--ink)">${lab}</text>`;
    host.innerHTML = `<svg class="splot" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.yLabel ?? 'Plot')}">${g}<rect class="hit" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent"/></svg><div class="legend">${series.map((series, k) => `<span><i style="background:${series.color ?? COL[k % COL.length]}${series.dash ? ';opacity:.6' : ''}"></i>${esc(series.name)}</span>`).join('')}</div><div class="sread">${
      curA === null
        ? '<span class="note">Click to place cursor A, Shift-click for B. Scroll to zoom, drag to pan, double-click to reset.</span>'
        : (() => {
            const va = at(curA),
              vb = curB !== null ? at(curB) : null;
            return `<b>A</b> ${esc(si(curA, o.xUnit ?? ''))}: ${series.map((series, k) => `${esc(series.name)} ${esc(si(va[k], o.yUnit ?? ''))}`).join(' · ')}${vb ? `<br><b>B</b> ${esc(si(curB!, o.xUnit ?? ''))}: ${series.map((series, k) => `${esc(series.name)} ${esc(si(vb[k], o.yUnit ?? ''))}`).join(' · ')}<br><b>B − A</b> ${esc(si(curB! - curA, o.xUnit ?? ''))}${!o.logX && o.xUnit === 's' && curB !== curA ? ` (${esc(si(1 / Math.abs(curB! - curA), 'Hz'))})` : ''}: ${series.map((series, k) => `${esc(series.name)} ${esc(si(vb[k] - va[k], o.yUnit ?? ''))}`).join(' · ')}` : ''}`;
          })()
    }</div>`;
    const svg = host.querySelector('svg')!,
      toX = (e: MouseEvent) => {
        const r = svg.getBoundingClientRect(),
          px = ((e.clientX - r.left) / r.width) * W,
          f = (px - L) / (W - L - R),
          v = a + f * (b - a);
        return o.logX ? Math.pow(10, v) : v;
      };
    let drag: { x: number; v: typeof view } | null = null,
      moved = false;
    svg.onwheel = e => {
      e.preventDefault();
      const c = tx(toX(e)),
        k = e.deltaY > 0 ? 1.25 : 0.8,
        na = c - (c - a) * k,
        nb = c + (b - c) * k,
        back = (t: number) => (o.logX ? Math.pow(10, t) : t);
      view = { x0: Math.max(full.x0, back(na)), x1: Math.min(full.x1, back(nb)) };
      draw();
    };
    svg.onpointerdown = e => {
      drag = { x: e.clientX, v: { ...view } };
      moved = false;
      svg.setPointerCapture(e.pointerId);
    };
    svg.onpointermove = e => {
      if (!drag) return;
      const r = svg.getBoundingClientRect(),
        dx = ((((e.clientX - drag.x) / r.width) * W) / (W - L - R)) * (tx(drag.v.x1) - tx(drag.v.x0));
      if (Math.abs(e.clientX - drag.x) > 3) moved = true;
      if (!moved) return;
      const back = (t: number) => (o.logX ? Math.pow(10, t) : t);
      let na = tx(drag.v.x0) - dx,
        nb = tx(drag.v.x1) - dx;
      if (na < tx(full.x0)) {
        nb += tx(full.x0) - na;
        na = tx(full.x0);
      }
      if (nb > tx(full.x1)) {
        na -= nb - tx(full.x1);
        nb = tx(full.x1);
      }
      view = { x0: back(na), x1: back(nb) };
      draw();
    };
    svg.onpointerup = e => {
      if (!moved) {
        const x = toX(e);
        if (e.shiftKey) curB = x;
        else curA = x;
        draw();
      }
      drag = null;
    };
    svg.ondblclick = () => {
      view = { ...full };
      curA = curB = null;
      draw();
    };
  };
  draw();
}
const histogram = (v: number[], bins = 24) => {
  const s = stats(v);
  if (!s.n) return { x: [] as number[], y: [] as number[] };
  const lo = s.min,
    w = (s.max - s.min) / bins || 1,
    y = new Array(bins).fill(0);
  for (const x of v) y[Math.min(bins - 1, Math.floor((x - lo) / w))]++;
  return { x: y.map((_, i) => lo + (i + 0.5) * w), y };
};

// ---------- the window ----------
type Tab = 'op' | 'tran' | 'ac' | 'noise' | 'sweep' | 'mc' | 'val';
const TABS: [Tab, string][] = [
  ['op', 'Operating point'],
  ['tran', 'Transient'],
  ['ac', 'Frequency response'],
  ['noise', 'Noise'],
  ['sweep', 'Sweep'],
  ['mc', 'Tolerances'],
  ['val', 'Validation'],
];
type Engine = 'kk' | 'ng' | 'both';
let last: { tab: Tab; engine: Engine; flags: SimFlags } = {
  tab: 'op',
  engine: 'kk',
  flags: { hum: 0, sat: true, mains: 60 },
};
try {
  const s = JSON.parse(localStorage.getItem('kk.sim') ?? 'null');
  if (s) last = { ...last, ...s };
} catch {
  /* first run, or storage off */
}

/** Opens the Simulate window for a circuit. */
export function simulateWindow(circuit: Circuit, name: string) {
  const rows = netList(circuit),
    opt = (sel: string) =>
      rows
        .map(r => `<option value="${esc(r.root)}"${r.root === sel ? ' selected' : ''}>${esc(r.name)}</option>`)
        .join(''),
    out0 = outGuess(rows);
  const dialog = cdlg(
    'Simulate',
    'simwin',
    `<nav class="tabs stabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" data-tab="${k}">${l}</button>`).join('')}</nav><div class="opts sset"></div><div class="sres" aria-live="polite"></div>`,
    `<label class="eng">Engine <select data-eng><option value="kk">FurForm</option><option value="ng">ngspice</option><option value="both">Both, compared</option></select></label><details class="smore"><summary class="tb">Settings</summary><div class="pop"><label>Mains <select data-mains><option value="60">60 Hz</option><option value="50">50 Hz</option></select></label><label>Hum pickup from heater wiring <select data-hum><option value="0">Off</option><option value="1">On, from each tube's measured heater–grid capacitance and leakage</option></select></label><label class="chk"><input type="checkbox" data-sat> Transformer cores saturate</label></div></details><details class="smore"><summary class="tb">Export</summary><div class="pop"><button class="tb" data-ex="ng">Netlist for ngspice</button><button class="tb" data-ex="lt">Netlist for LTspice</button><button class="tb" data-ex="csv">Results as CSV</button></div></details><button class="tb pri" data-run>Run</button><button class="tb" data-stop hidden>Stop</button>`,
  );
  const set = dialog.querySelector<HTMLElement>('.sset')!,
    res = dialog.querySelector<HTMLElement>('.sres')!,
    eng = dialog.querySelector<HTMLSelectElement>('[data-eng]')!,
    runB = dialog.querySelector<HTMLButtonElement>('[data-run]')!,
    stopB = dialog.querySelector<HTMLButtonElement>('[data-stop]')!;
  eng.value = last.engine;
  dialog.querySelector<HTMLSelectElement>('[data-mains]')!.value = String(last.flags.mains ?? 60);
  dialog.querySelector<HTMLSelectElement>('[data-hum]')!.value = last.flags.hum ? '1' : '0';
  dialog.querySelector<HTMLInputElement>('[data-sat]')!.checked = last.flags.sat !== false;
  const flags = (): SimFlags => ({
    mains: +dialog.querySelector<HTMLSelectElement>('[data-mains]')!.value,
    hum: +dialog.querySelector<HTMLSelectElement>('[data-hum]')!.value,
    sat: dialog.querySelector<HTMLInputElement>('[data-sat]')!.checked,
  });
  const save = () => {
    last = { tab, engine: eng.value as Engine, flags: flags() };
    try {
      localStorage.setItem('kk.sim', JSON.stringify(last));
    } catch {
      /* storage off */
    }
  };
  let tab: Tab = last.tab,
    csv = '';
  const F = (k: string) => (set.querySelector(`[data-o="${k}"]`) as HTMLInputElement | null)?.value ?? '';
  const parts = circuit.parts.filter(part => /^(res|pot|cap|ecap|vcap|ind|dc|bias)$/.test(part.kind));
  const forms: Record<Tab, () => string> = {
    op: () =>
      '<p class="note">DC voltages at every net, and each part\'s currents. With mains power, each value is the average over four cycles once the supply has settled.</p>',
    tran: () =>
      `<label>Length <input data-o="dur" type="number" min="1" max="5000" step="1" value="20"><i>ms</i></label><label>Sample rate <select data-o="fs"><option value="48000">48 kHz</option><option value="96000">96 kHz</option><option value="192000" selected>192 kHz</option></select></label><label class="wide"><span>Nets to show</span><select data-o="nets" multiple size="5">${rows.map((r, i) => `<option value="${esc(r.root)}"${i < 3 || r.root === out0 ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label><label class="chk"><input type="checkbox" data-o="noise"> Thermal and shot noise</label><label class="chk" title="The solver picks each step's size to keep its error under a limit: small steps around edges and switching, large ones where little changes"><input type="checkbox" data-o="adaptive"> Variable time steps (error limit)</label><label class="chk"><input type="checkbox" data-o="fft"> Spectrum (FFT) of the first net</label>`,
    ac: () =>
      `<label>From <input data-o="f0" type="number" value="10"><i>Hz</i></label><label>To <input data-o="f1" type="number" value="100000"><i>Hz</i></label><label>Points per decade <input data-o="pd" type="number" value="40" min="5" max="200"></label><label>Output <select data-o="out">${opt(out0)}</select></label>`,
    noise: () =>
      `<label>Output <select data-o="out">${opt(out0)}</select></label><label>From <input data-o="f0" type="number" value="10"><i>Hz</i></label><label>To <input data-o="f1" type="number" value="100000"><i>Hz</i></label><label>1/f corner of the tubes <input data-o="fc" type="number" value="1000"><i>Hz</i></label>`,
    sweep: () =>
      `<label>Part <select data-o="part">${parts.map(part => `<option value="${part.id}">${esc(part.ref + (part.unit ?? ''))} ${esc(part.value)}</option>`).join('')}</select></label><label>From <input data-o="v0" value=""></label><label>To <input data-o="v1" value=""></label><label>Steps <input data-o="n" type="number" value="15" min="2" max="200"></label><label>Spacing <select data-o="sp"><option value="log">Logarithmic</option><option value="lin">Linear</option></select></label><label>Watch <select data-o="net">${opt(rows.find(r => /plate/.test(r.name))?.root ?? out0)}</select></label><label>Gain to <select data-o="out">${opt(out0)}</select></label>`,
    mc: () =>
      `<label>Trials <input data-o="n" type="number" value="200" min="10" max="5000"></label><label>Seed <input data-o="seed" type="number" value="1"></label><span class="snote">Each part varies within its own tolerance, filled in under Data.</span><label>Watch <select data-o="net">${opt(rows.find(r => /plate/.test(r.name))?.root ?? out0)}</select></label><label>Gain to <select data-o="out">${opt(out0)}</select></label><label>Spec min <input data-o="lo" type="number" placeholder="none"><i>V</i></label><label>Spec max <input data-o="hi" type="number" placeholder="none"><i>V</i></label>`,
    val: () =>
      '<p class="note">Runs this circuit, and every template, through both engines and reports where they disagree. ngspice is the reference engine that LTspice and most commercial simulators are measured against.</p><label class="chk"><input type="checkbox" data-o="all" checked> Include all the templates</label>',
  };
  const show = () => {
    dialog.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(button => {
      button.classList.toggle('on', button.dataset.tab === tab);
      button.setAttribute('aria-selected', String(button.dataset.tab === tab));
    });
    set.innerHTML = forms[tab]();
    res.innerHTML = '';
    if (tab === 'sweep') {
      const sync = () => {
        const part = circuit.parts.find(part => part.id === F('part'));
        if (!part) return;
        const v = part.value.split(/\s/)[0];
        (set.querySelector('[data-o="v0"]') as HTMLInputElement).value = v;
        (set.querySelector('[data-o="v1"]') as HTMLInputElement).value = v;
      };
      set.querySelector('[data-o="part"]')?.addEventListener('change', sync);
      sync();
    }
    eng.disabled = tab === 'val' || tab === 'sweep' || tab === 'mc';
    save();
  };
  dialog.querySelector('.stabs')!.addEventListener('click', e => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tab]');
    if (button) {
      tab = button.dataset.tab as Tab;
      show();
    }
  });
  eng.onchange = save;
  dialog.querySelectorAll('[data-mains],[data-hum],[data-sat]').forEach(x => x.addEventListener('change', save));
  const busy = (on: boolean, msg = '') => {
    runB.hidden = on;
    stopB.hidden = !on;
    if (on) res.innerHTML = `<p class="note prog">${esc(msg)}</p>`;
  };
  const prog = (f: number) => {
    const p = res.querySelector('.prog');
    if (p) p.textContent = `Working… ${Math.round(f * 100)}%`;
  };
  stopB.onclick = () => {
    stopSim();
    stopNg();
    busy(false);
    res.innerHTML = '<p class="note">Stopped.</p>';
  };
  const ngVec = (o: NgOut, n: string) => o.vecs.find(v => v.name === `v(${n})`);
  const warnList = (w: string[]) =>
    w.length ? `<ul class="warn">${[...new Set(w)].map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  const spice = (analysis: string, dialect: 'ngspice' | 'ltspice' = 'ngspice') =>
    simSpice(circuit, { analysis, dialect, title: name }, flags());

  const run: Record<Tab, () => Promise<void>> = {
    async op() {
      const e = eng.value as Engine,
        fl = flags();
      busy(true, 'Finding the operating point…');
      const kk = e !== 'ng' ? await simOp(circuit, fl.mains, 'simwin') : null;
      let ng: NgOut | null = null,
        names: Record<string, string> = {},
        ngErr = '';
      if (e !== 'kk') {
        const T0 = 1.2 + 4 / (fl.mains ?? 60),
          dt = 1 / ((fl.mains ?? 60) * 120),
          sp = await spice(kk?.op.ac ? `.tran ${dt} ${T0} 0 ${dt}` : '.op');
        names = sp.names;
        try {
          ng = await ngspice(sp.text);
          if (ng.errors.length) ngErr = ng.errors.join(' ');
        } catch (er) {
          ngErr = (er as Error).message;
        }
      }
      const ngAt = (root: string) => {
        const v = ng && names[root] ? ngVec(ng, names[root]) : null;
        if (!v) return NaN;
        const t = ng!.vecs.find(x => x.name === 'time')?.re;
        if (!t) return v.re[0];
        const T0 = t[t.length - 1] - 4 / (fl.mains ?? 60);
        let s = 0,
          w = 0;
        for (let i = 1; i < t.length; i++)
          if (t[i] > T0) {
            const dt = t[i] - t[i - 1];
            s += 0.5 * (v.re[i] + v.re[i - 1]) * dt;
            w += dt;
          }
        return s / w;
      };
      busy(false);
      const op = kk?.op;
      csv = 'net,FurForm V,ngspice V\n';
      let worst = 0;
      const tr = rows
        .map(r => {
          const a = op?.nodes[r.root]?.mean ?? NaN,
            b = ngAt(r.root),
            dlt = Math.abs(a - b) / Math.max(1, Math.abs(b));
          if (isFinite(dlt)) worst = Math.max(worst, dlt);
          csv += `"${r.name}",${a},${b}\n`;
          return `<tr><td>${esc(r.name)}</td>${e !== 'ng' ? `<td>${esc(si(a, 'V', 5))}</td>` : ''}${e !== 'kk' ? `<td>${esc(si(b, 'V', 5))}</td>` : ''}${e === 'both' ? `<td class="${dlt > 0.01 ? 'bad' : ''}">${isFinite(dlt) ? (dlt * 100).toFixed(3) + '%' : '—'}</td>` : ''}</tr>`;
        })
        .join('');
      const pt = op
        ? circuit.parts
            .filter(part => /triode|pentode|tdiode/.test(part.kind))
            .map(part => {
              const q = op.parts[part.id]?.q;
              if (!q) return '';
              return `<tr><td>${esc(part.ref + (part.unit ?? ''))} ${esc(part.value)}</td><td>${esc(si(q.ia?.mean ?? NaN, 'A'))}</td><td>${q.ig2 ? esc(si(q.ig2.mean, 'A')) : '—'}</td><td>${esc(si(q.pa?.mean ?? NaN, 'W'))}</td><td>${esc(si(q.gm?.mean ?? NaN, 'S'))}</td></tr>`;
            })
            .join('')
        : '';
      res.innerHTML = `${e === 'both' ? `<p class="${worst > 0.01 ? 'bad' : 'good'}">Largest difference between the engines: ${(worst * 100).toFixed(3)}%.</p>` : ''}${ngErr ? `<p class="bad">ngspice: ${esc(ngErr)}</p>` : ''}<table class="stab"><thead><tr><th>Net</th>${e !== 'ng' ? '<th>FurForm</th>' : ''}${e !== 'kk' ? '<th>ngspice</th>' : ''}${e === 'both' ? '<th>Difference</th>' : ''}</tr></thead><tbody>${tr}</tbody></table>${pt ? `<h4>Tubes</h4><table class="stab"><thead><tr><th>Tube</th><th>Plate current</th><th>Screen current</th><th>Plate dissipation</th><th>gm</th></tr></thead><tbody>${pt}</tbody></table>` : ''}${warnList([...(op?.warn ?? []), ...((kk?.check.flags ?? []) as { text?: string; msg?: string }[]).map(f => f.text ?? f.msg ?? '').filter(Boolean)])}`;
    },
    async tran() {
      const e = eng.value as Engine,
        fl = flags(),
        dur = Math.max(0.001, +F('dur') / 1000),
        fs = +F('fs'),
        want = [...(set.querySelector('[data-o="nets"]') as HTMLSelectElement).selectedOptions]
          .map(o => o.value)
          .slice(0, 8);
      if (!want.length) {
        res.innerHTML = '<p class="bad">Choose at least one net to show.</p>';
        return;
      }
      busy(true, 'Running…');
      const series: Series[] = [];
      let warn: string[] = [],
        stepNote = '';
      const t = (n: number, r: number) => Float64Array.from({ length: n }, (_, i) => i / r);
      if (e !== 'ng') {
        const r = await simTran(
          circuit,
          {
            fs,
            os: fs >= 192000 ? 1 : 2,
            dur,
            gen: { wave: 'part', f: 1000, level: 0.1 },
            probes: [],
            nets: want,
            pre: 0.05,
            noise: (set.querySelector('[data-o="noise"]') as HTMLInputElement).checked,
            adaptive: (set.querySelector('[data-o="adaptive"]') as HTMLInputElement).checked,
          },
          prog,
          fl,
        );
        warn = r.warn;
        if (r.steps) stepNote = `Variable time steps: ${r.steps.taken.toLocaleString()} kept, ${r.steps.again.toLocaleString()} taken again smaller.`;
        r.nets?.forEach((y, k) =>
          series.push({
            name: `${rows.find(x => x.root === want[k])!.name}${e === 'both' ? ' (FurForm)' : ''}`,
            x: t(y.length, fs),
            y,
            color: COL[k % COL.length],
          }),
        );
      }
      if (e !== 'kk') {
        const dt = 1 / fs,
          sp = await spice(`.tran ${dt} ${dur} 0 ${dt}`);
        try {
          const o = await ngspice(sp.text, 180000),
            tv = o.vecs.find(v => v.name === 'time')?.re;
          if (o.errors.length) warn.push('ngspice: ' + o.errors.join(' '));
          if (tv)
            want.forEach((r, k) => {
              const v = ngVec(o, sp.names[r]);
              if (v)
                series.push({
                  name: `${rows.find(x => x.root === r)!.name}${e === 'both' ? ' (ngspice)' : ''}`,
                  x: tv,
                  y: v.re,
                  color: COL[k % COL.length],
                  dash: e === 'both',
                });
            });
          if (e === 'both')
            warn.push(
              'ngspice starts its run from the operating point at time zero; FurForm lets the circuit settle for 50 ms first, so mains-powered circuits differ at the start.',
            );
        } catch (er) {
          warn.push('ngspice: ' + (er as Error).message);
        }
      }
      busy(false);
      csv = 'time,' + series.map(series => `"${series.name}"`).join(',') + '\n';
      const s0 = series[0];
      if (s0)
        for (let i = 0; i < s0.x.length; i++)
          csv += `${s0.x[i]},${series.map(series => series.y[i] ?? '').join(',')}\n`;
      res.innerHTML = `<div class="pl"></div>${(set.querySelector('[data-o="fft"]') as HTMLInputElement).checked && s0 ? '<h4>Spectrum of the first net</h4><div class="pl2"></div>' : ''}${stepNote ? `<p class="note">${esc(stepNote)}</p>` : ''}${warnList(warn)}`;
      plot(res.querySelector('.pl')!, series, { xUnit: 's', yUnit: 'V' });
      if (res.querySelector('.pl2') && s0) {
        const N = 1 << Math.floor(Math.log2(s0.y.length)),
          re = new Float64Array(N),
          im = new Float64Array(N),
          off = s0.y.length - N;
        let m = 0;
        for (let i = 0; i < N; i++) m += s0.y[off + i] / N;
        for (let i = 0; i < N; i++) re[i] = (s0.y[off + i] - m) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
        fft(re, im);
        const fsx = s0.x.length > 1 ? 1 / (s0.x[1] - s0.x[0]) : fs,
          f: number[] = [],
          a: number[] = [];
        for (let k = 1; k < N / 2; k++) {
          f.push((k * fsx) / N);
          a.push(toDb((4 * Math.hypot(re[k], im[k])) / N));
        }
        plot(res.querySelector('.pl2')!, [{ name: 'Level (dBV)', x: f, y: a }], { logX: true, xUnit: 'Hz', h: 260 });
      }
    },
    async ac() {
      const e = eng.value as Engine,
        fl = flags(),
        f0 = +F('f0'),
        f1 = +F('f1'),
        pd = +F('pd'),
        out = F('out'),
        fs = logspace(f0, f1, pd),
        name = rows.find(r => r.root === out)?.name ?? 'output';
      busy(true, 'Solving the small-signal circuit…');
      const mag: Series[] = [],
        ph: Series[] = [];
      const warn: string[] = [];
      if (e !== 'ng') {
        const a = await simAc(circuit, { f: fs, nets: [out] }, fl);
        warn.push(...a.warn);
        mag.push({
          name: `${name}${e === 'both' ? ' (FurForm)' : ''}`,
          x: fs,
          y: fs.map((_, j) => toDb(Math.hypot(a.re[0][j], a.im[0][j]))),
        });
        ph.push({
          name: mag[0].name,
          x: fs,
          y: unwrap(fs.map((_, j) => (Math.atan2(a.im[0][j], a.re[0][j]) * 180) / Math.PI)),
        });
      }
      if (e !== 'kk') {
        const sp = await spice(`.ac dec ${pd} ${f0} ${f1}`);
        try {
          const o = await ngspice(sp.text),
            fv = o.vecs.find(v => v.name === 'frequency')?.re,
            v = ngVec(o, sp.names[out]);
          if (o.errors.length) warn.push('ngspice: ' + o.errors.join(' '));
          if (fv && v) {
            mag.push({
              name: `${name}${e === 'both' ? ' (ngspice)' : ''}`,
              x: fv,
              y: Array.from(fv, (_, j) => toDb(Math.hypot(v.re[j], v.im?.[j] ?? 0))),
              dash: e === 'both',
              color: COL[0],
            });
            ph.push({
              name: mag[mag.length - 1].name,
              x: fv,
              y: unwrap(Array.from(fv, (_, j) => (Math.atan2(v.im?.[j] ?? 0, v.re[j]) * 180) / Math.PI)),
              dash: e === 'both',
              color: COL[0],
            });
          }
        } catch (er) {
          warn.push('ngspice: ' + (er as Error).message);
        }
      }
      busy(false);
      const series = mag[0];
      let info = '';
      if (series) {
        const ys = Array.from(series.y),
          xs = Array.from(series.x),
          j = Math.max(
            0,
            xs.findIndex(f => f >= 1000),
          ),
          ref = ys[j],
          pk = Math.max(...ys),
          jp = ys.indexOf(pk);
        let lo = j,
          hi = j;
        while (lo > 0 && Math.abs(ys[lo - 1] - ref) <= 3) lo--;
        while (hi < ys.length - 1 && Math.abs(ys[hi + 1] - ref) <= 3) hi++;
        info = `<p>Gain at 1 kHz ${ref.toFixed(2)} dB (${si(Math.pow(10, ref / 20), '', 4)}×). Within 3 dB of that from ${lo > 0 ? si(xs[lo], 'Hz') : `below ${si(xs[0], 'Hz')}`} to ${hi < ys.length - 1 ? si(xs[hi], 'Hz') : `above ${si(xs[ys.length - 1], 'Hz')}`}.${pk - ref > 1 ? ` Peak ${pk.toFixed(2)} dB at ${si(xs[jp], 'Hz')}.` : ''}</p>`;
      }
      if (e === 'both' && mag.length === 2) {
        let w = 0;
        for (let j = 0; j < Math.min(mag[0].y.length, mag[1].y.length); j++)
          w = Math.max(w, Math.abs(mag[0].y[j] - mag[1].y[j]));
        info += `<p class="${w > 0.1 ? 'bad' : 'good'}">Largest difference between the engines: ${w.toFixed(4)} dB.</p>`;
      }
      csv =
        'Hz,' +
        mag.map(series => `"${series.name} dB"`).join(',') +
        ',' +
        ph.map(series => `"${series.name} deg"`).join(',') +
        '\n';
      if (series)
        for (let j = 0; j < series.x.length; j++)
          csv += `${series.x[j]},${mag.map(series => series.y[j]).join(',')},${ph.map(series => series.y[j]).join(',')}\n`;
      res.innerHTML = `${info}<p class="note">Gain is relative to the signal source's 1 V, the way SPICE reports it.</p><h4>Gain</h4><div class="pl"></div><h4>Phase</h4><div class="pl2"></div>${warnList(warn)}`;
      plot(res.querySelector('.pl')!, mag, { logX: true, xUnit: 'Hz', yUnit: 'dB', h: 300 });
      plot(res.querySelector('.pl2')!, ph, { logX: true, xUnit: 'Hz', yUnit: '°', h: 220 });
    },
    async noise() {
      const e = eng.value as Engine,
        fl = flags(),
        out = F('out'),
        fs = logspace(+F('f0'), +F('f1'), 20);
      busy(true, 'Adding up every noise source…');
      const warn: string[] = [];
      const z = await simNoise(circuit, { f: fs, out, flicker: +F('fc') } as never, fl);
      warn.push(...z.warn);
      const series: Series[] = [
        { name: 'At the output', x: fs, y: Array.from(z.out) },
        { name: 'Referred to the input', x: fs, y: Array.from(z.inp) },
      ];
      if (e !== 'kk') {
        const zr = await simNoise(circuit, { f: fs, out, only: 'resistors' } as never, fl),
          sp = await spice(`.noise v(${'__OUT__'}) VSRC dec 20 ${+F('f0')} ${+F('f1')}`);
        const src = /^(V\d+) .* AC 1$/m.exec(sp.text)?.[1],
          n = sp.names[out];
        if (!src || !n) warn.push('ngspice needs a signal source to refer the noise to.');
        else
          try {
            const o = await ngspice(sp.text.replace('v(__OUT__)', `v(${n})`).replace(' VSRC ', ` ${src} `)),
              fv = o.vecs.find(v => v.name === 'frequency')?.re,
              on = o.vecs.find(v => /onoise_spectrum/.test(v.name));
            if (fv && on) {
              series.push(
                { name: 'Resistors only (FurForm)', x: fs, y: Array.from(zr.out), color: COL[4] },
                { name: 'Resistors only (ngspice)', x: fv, y: on.re, color: COL[4], dash: true },
              );
              warn.push(
                'ngspice gives the tube models no noise of their own, so the engines are compared on resistor noise alone.',
              );
            }
          } catch (er) {
            warn.push('ngspice: ' + (er as Error).message);
          }
      }
      busy(false);
      csv = 'Hz,' + series.map(series => `"${series.name} V/rtHz"`).join(',') + '\n';
      for (let j = 0; j < fs.length; j++) csv += `${fs[j]},${series.map(series => series.y[j] ?? '').join(',')}\n`;
      res.innerHTML = `<div class="kv"><div><b>${esc(si(z.total, 'V'))}</b><span>Noise at the output, 20 Hz–20 kHz</span></div><div><b>${esc(si(z.aWeighted, 'V'))}</b><span>A-weighted</span></div><div><b>${esc(si(z.totalIn, 'V'))}</b><span>Equivalent input noise</span></div><div><b>${z.total > 0 ? (20 * Math.log10(1 / z.total)).toFixed(1) : '—'} dB</b><span>Below 1 V at the output</span></div></div><h4>Noise density</h4><div class="pl"></div><h4>Where it comes from (20 Hz–20 kHz)</h4><ul class="contrib">${z.top.map(t => `<li><span>${esc(t.name)}</span><i style="width:${Math.max(1, t.share * 100)}%"></i><b>${(t.share * 100).toFixed(1)}%</b></li>`).join('')}</ul>${warnList(warn)}`;
      plot(res.querySelector('.pl')!, series, { logX: true, logY: true, xUnit: 'Hz', yUnit: 'V/√Hz' });
    },
    async sweep() {
      const part = circuit.parts.find(part => part.id === F('part'));
      if (!part) return;
      const unit = (part.value.match(/[A-Za-zΩµ]+$/)?.[0] ?? '').replace(/^[kKMmunpµG]/, ''),
        num = (s: string) => {
          const match = /^([\d.]+)\s*([kKMmunpµG]?)/.exec(s.trim());
          return match
            ? parseFloat(match[1]) *
                (
                  { k: 1e3, K: 1e3, M: 1e6, G: 1e9, m: 1e-3, u: 1e-6, µ: 1e-6, n: 1e-9, p: 1e-12 } as Record<
                    string,
                    number
                  >
                )[match[2]] **
                  (match[2] ? 1 : 0)
            : NaN;
        };
      const a = num(F('v0')),
        b = num(F('v1')),
        n = Math.max(2, +F('n'));
      if (!(a > 0 && b > 0) && F('sp') === 'log') {
        res.innerHTML = '<p class="bad">Give a start and end value, like 47k and 470k.</p>';
        return;
      }
      const vals = Array.from({ length: n }, (_, i) =>
          F('sp') === 'log' ? a * Math.pow(b / a, i / (n - 1)) : a + ((b - a) * i) / (n - 1),
        ),
        strs = vals.map(
          v =>
            si(v, '', 4).replace(/\s/g, '').replace('µ', 'u') +
            unit +
            (part.value.includes(' ') ? part.value.slice(part.value.indexOf(' ')) : ''),
        );
      busy(true, 'Sweeping…');
      const r = await simSweep(circuit, { part: part.id, values: strs, out: F('out') }, prog, flags());
      busy(false);
      const net = F('net'),
        nn = rows.find(x => x.root === net)?.name ?? 'net';
      csv =
        `${part.ref} value,"${nn} V",gain\n` +
        vals.map((v, i) => `${v},${r[i]?.nodes[net] ?? ''},${r[i]?.gain ?? ''}`).join('\n');
      res.innerHTML = `<h4>${esc(nn)} against ${esc(part.ref)}</h4><div class="pl"></div><h4>Gain at 1 kHz</h4><div class="pl2"></div>`;
      const lg = F('sp') === 'log';
      plot(res.querySelector('.pl')!, [{ name: nn, x: vals, y: r.map(t => t?.nodes[net] ?? NaN) }], {
        logX: lg,
        yUnit: 'V',
        h: 260,
      });
      plot(res.querySelector('.pl2')!, [{ name: 'Gain', x: vals, y: r.map(t => t?.gain ?? NaN) }], {
        logX: lg,
        yUnit: '×',
        h: 220,
      });
    },
    async mc() {
      const n = Math.min(5000, Math.max(10, +F('n'))),
        net = F('net'),
        out = F('out'),
        lo = F('lo') === '' ? -Infinity : +F('lo'),
        hi = F('hi') === '' ? Infinity : +F('hi');
      busy(true, `Running ${n} trials…`);
      const r: Trial[] = await simMonteCarlo(circuit, { n, seed: +F('seed') || 1, out }, prog, flags());
      busy(false);
      const v = r.map(t => t?.nodes[net] ?? NaN).filter(isFinite),
        g = r.map(t => t?.gain ?? NaN).filter(isFinite),
        sv = stats(v),
        sg = stats(g),
        pass = v.filter(x => x >= lo && x <= hi).length,
        nn = rows.find(x => x.root === net)?.name ?? 'net',
        hv = histogram(v),
        hg = histogram(g);
      csv = `trial,"${nn} V",gain\n` + r.map((t, i) => `${i + 1},${t?.nodes[net] ?? ''},${t?.gain ?? ''}`).join('\n');
      res.innerHTML = `<table class="stab"><thead><tr><th></th><th>Mean</th><th>Spread (σ)</th><th>Lowest</th><th>Highest</th><th>Expected range (±3σ)</th></tr></thead><tbody><tr><td>${esc(nn)}</td><td>${esc(si(sv.mean, 'V'))}</td><td>${esc(si(sv.sd, 'V'))}</td><td>${esc(si(sv.min, 'V'))}</td><td>${esc(si(sv.max, 'V'))}</td><td>${esc(si(sv.mean - 3 * sv.sd, 'V'))} to ${esc(si(sv.mean + 3 * sv.sd, 'V'))}</td></tr><tr><td>Gain at 1 kHz</td><td>${sg.mean.toFixed(3)}×</td><td>${sg.sd.toFixed(3)}×</td><td>${sg.min.toFixed(3)}×</td><td>${sg.max.toFixed(3)}×</td><td>${(toDb(sg.mean - 3 * sg.sd) - toDb(sg.mean)).toFixed(2)} to +${(toDb(sg.mean + 3 * sg.sd) - toDb(sg.mean)).toFixed(2)} dB</td></tr></tbody></table>${isFinite(lo) || isFinite(hi) ? `<p class="${pass === v.length ? 'good' : 'bad'}">${pass} of ${v.length} builds (${((pass / Math.max(1, v.length)) * 100).toFixed(1)}%) land inside the spec.</p>` : ''}<p class="note">${r.filter(t => !t?.ok).length ? `${r.filter(t => !t?.ok).length} trials didn't converge and are left out. ` : ''}Tolerances are read as three standard deviations, the way parts are binned. Same seed, same results.</p><h4>${esc(nn)}</h4><div class="pl"></div><h4>Gain</h4><div class="pl2"></div>`;
      plot(res.querySelector('.pl')!, [{ name: 'Builds', x: hv.x, y: hv.y }], { bars: true, xUnit: 'V', h: 220 });
      plot(res.querySelector('.pl2')!, [{ name: 'Builds', x: hg.x, y: hg.y }], { bars: true, xUnit: '×', h: 220 });
    },
    async val() {
      busy(true, 'Cross-checking against ngspice…');
      const list: [string, Circuit][] = [[name || 'This circuit', circuit]];
      if ((set.querySelector('[data-o="all"]') as HTMLInputElement).checked) {
        let k = 0;
        for (const t of TEMPLATES) list.push([t.name, insertTpl(emptyCircuit(), t, () => `v${k++}`).c]);
      }
      const out: string[] = [];
      csv = 'circuit,operating point worst %,frequency response worst dB,note\n';
      for (const [i, [nm, cc]] of list.entries()) {
        prog(i / list.length);
        let opw = NaN,
          acw = NaN,
          note = '';
        try {
          const kk = await simOp(cc, 60, 'val');
          if (!kk) continue;
          const T0 = 1.2 + 4 / 60,
            dt = 1 / 7200,
            sp = await simSpice(cc, { analysis: kk.op.ac ? `.tran ${dt} ${T0} 0 ${dt}` : '.op' }),
            o = await ngspice(sp.text, 120000),
            tv = o.vecs.find(v => v.name === 'time')?.re;
          let w = 0;
          const nr = netList(cc),
            floating = new Set(
              cc.parts
                .filter(part => part.kind === 'ptx')
                .flatMap(part => ['f1', 'f2'].map(pin => nets(cc).get(`${part.id}.${pin}`))),
            );
          for (const r of nr) {
            if (floating.has(r.root)) continue;
            const v = ngVec(o, sp.names[r.root]);
            if (!v) continue;
            let b = v.re[0];
            if (tv) {
              let s = 0,
                ww = 0;
              for (let j = 1; j < tv.length; j++)
                if (tv[j] > T0 - 4 / 60) {
                  const dd = tv[j] - tv[j - 1];
                  s += 0.5 * (v.re[j] + v.re[j - 1]) * dd;
                  ww += dd;
                }
              b = s / ww;
            }
            const a = kk.op.nodes[r.root]?.mean;
            if (a === undefined) continue;
            w = Math.max(w, Math.abs(a - b) / Math.max(1, Math.abs(b)));
          }
          opw = w * 100;
          if (tv) note = 'mains supply, averaged over 4 cycles';
          if (!kk.op.ac && cc.parts.some(part => part.kind === 'sig')) {
            const fs = [10, 100, 1000, 10000, 100000],
              outR = outGuess(nr),
              a = await simAc(cc, { f: fs, nets: [outR] }),
              sp2 = await simSpice(cc, { analysis: '.ac dec 1 10 100k' }),
              o2 = await ngspice(sp2.text),
              v = ngVec(o2, sp2.names[outR]);
            if (v) {
              let m = 0;
              fs.forEach((_, j) => {
                m = Math.max(
                  m,
                  Math.abs(toDb(Math.hypot(a.re[0][j], a.im[0][j])) - toDb(Math.hypot(v.re[j], v.im?.[j] ?? 0))),
                );
              });
              acw = m;
            }
          }
        } catch (er) {
          note = (er as Error).message;
        }
        csv += `"${nm}",${opw},${acw},"${note}"\n`;
        out.push(
          `<tr><td>${esc(nm)}</td><td class="${opw > 1 ? 'bad' : ''}">${isFinite(opw) ? opw.toFixed(3) + '%' : '—'}</td><td class="${acw > 0.1 ? 'bad' : ''}">${isFinite(acw) ? acw.toFixed(4) + ' dB' : '—'}</td><td>${esc(note)}</td></tr>`,
        );
      }
      busy(false);
      res.innerHTML = `<table class="stab"><thead><tr><th>Circuit</th><th>Operating point, worst net</th><th>Frequency response, worst point</th><th>Note</th></tr></thead><tbody>${out.join('')}</tbody></table><p class="note">Both engines use the same parts and tube models, so this tests the solver, not the models: how close the models are to real tubes is a separate question, scored against measured curves. Transformer core saturation, hysteresis and hum pickup exist only in FurForm's engine and are left out of this comparison. Save the report with Export.</p>`;
    },
  };
  runB.onclick = async () => {
    try {
      await run[tab]();
    } catch (e) {
      busy(false);
      if ((e as Error).message !== 'stopped') res.innerHTML = `<p class="bad">${esc((e as Error).message)}</p>`;
    }
  };
  dialog.querySelectorAll<HTMLButtonElement>('[data-ex]').forEach(
    button =>
      (button.onclick = async () => {
        const k = button.dataset.ex!;
        (button.closest('details') as HTMLDetailsElement).open = false;
        if (k === 'csv') {
          if (!csv) {
            res.insertAdjacentHTML('afterbegin', '<p class="note">Run an analysis first.</p>');
            return;
          }
          saveText(`${safeName(name)} ${tab}.csv`, csv, 'text/csv');
          return;
        }
        const an =
            tab === 'ac'
              ? `.ac dec ${F('pd') || 40} ${F('f0') || 10} ${F('f1') || 100000}`
              : tab === 'tran'
                ? `.tran ${1 / (+F('fs') || 192000)} ${(+F('dur') || 20) / 1000}`
                : '.op',
          sp = await simSpice(
            circuit,
            { analysis: an, dialect: k === 'lt' ? 'ltspice' : 'ngspice', title: name },
            flags(),
          );
        const legend =
          '* Net names:\n' +
          rows
            .map(r => (sp.names[r.root] ? `*   ${sp.names[r.root]} = ${r.name}` : ''))
            .filter(Boolean)
            .join('\n') +
          (sp.notes.length ? '\n* Notes:\n' + sp.notes.map(n => '*   ' + n).join('\n') : '');
        saveText(
          `${safeName(name)}${k === 'lt' ? ' LTspice' : ''}.cir`,
          sp.text.replace('\n', '\n' + legend + '\n'),
          'text/plain',
        );
      }),
  );
  show();
  return dialog;
}

/** Phase without the jumps at ±180°, centred near zero where it can be. */
function unwrap(p: number[]) {
  const o = p.slice();
  for (let i = 1; i < o.length; i++) {
    while (o[i] - o[i - 1] > 180) o[i] -= 360;
    while (o[i] - o[i - 1] < -180) o[i] += 360;
  }
  const mid = o[Math.floor(o.length / 2)] ?? 0,
    k = Math.round(mid / 360) * 360;
  return o.map(v => v - k);
}
/** In-place radix-2 FFT. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len,
      wr = Math.cos(a),
      wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const ur = re[i + j],
          ui = im[i + j],
          vr = re[i + j + len / 2] * cr - im[i + j + len / 2] * ci,
          vi = re[i + j + len / 2] * ci + im[i + j + len / 2] * cr;
        re[i + j] = ur + vr;
        im[i + j] = ui + vi;
        re[i + j + len / 2] = ur - vr;
        im[i + j + len / 2] = ui - vi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}
export type { OpResult };
