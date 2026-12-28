// The coil designer: shape any coil, choose its wire and core, and watch every figure work itself out.
import {
  solve,
  DEFAULT,
  COVER,
  METAL,
  CORE,
  bare,
  wire,
  turnsFor,
  fmtF,
  type Coil,
  type Shape,
  type Wire,
} from '../shared/coil';
import { icon } from './icons';
import { toast } from './tools';

const SHAPES: [Shape, string, string][] = [
  ['solenoid', 'Single-layer solenoid', 'Tuning coils, tank coils, RF chokes'],
  ['multilayer', 'Multilayer coil', 'Chokes, IF coils, relay and solenoid windings'],
  ['pancake', 'Flat spiral (pancake)', 'Tesla secondaries, loop antennas, crystal-set coils'],
  ['toroid', 'Toroid', 'Filters, baluns, supply chokes'],
  ['transformer', 'Transformer', 'Power, output and interstage transformers'],
  ['induction', 'Induction coil', 'Ruhmkorff coils, ignition coils, spark transmitters'],
  ['yoke', 'CRT deflection yoke', 'Magnetic deflection of a cathode ray beam'],
];
const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmtNum = (x: number) =>
  !isFinite(x)
    ? '∞'
    : Math.abs(x) >= 1e4 || (Math.abs(x) < 1e-3 && x !== 0)
      ? x.toExponential(3).replace('e', ' × 10^').replace('^+', '^')
      : +x.toPrecision(4) + '';
/** Picks a readable unit for an inductance in henries. */
export const henry = (L: number) =>
  L >= 1
    ? fmtNum(L) + ' H'
    : L >= 1e-3
      ? fmtNum(L * 1e3) + ' mH'
      : L >= 1e-6
        ? fmtNum(L * 1e6) + ' µH'
        : fmtNum(L * 1e9) + ' nH';

let coilNow: Coil = structuredClone(DEFAULT);
/** A sensible starting coil for each shape. */
const PRESET: Partial<Record<Shape, Partial<Coil>>> = {
  multilayer: { turns: 300, length: 15, former: 12, w: { ...DEFAULT.w, gauge: 30 }, f: 455e3, amps: 0.1 },
  pancake: { turns: 20, former: 20, pitch: 1.5, w: { ...DEFAULT.w, gauge: 18 }, f: 1e6 },
  toroid: { core: 'powder2', mu: 10, former: 12, od: 24, height: 8, turns: 30, f: 7e6 },
  transformer: {
    turns: 2000,
    turns2: 60,
    volts: 250,
    f: 50,
    amps: 0.06,
    core: 'steel',
    mu: 4000,
    length: 40,
    former: 25,
    w: { ...DEFAULT.w, gauge: 34 },
    w2: { ...DEFAULT.w2, gauge: 18 },
  },
  induction: {
    turns: 200,
    turns2: 20000,
    core: 'ironwire',
    mu: 500,
    coreD: 20,
    coreL: 150,
    amps: 3,
    length: 120,
    former: 22,
    f: 0,
    w: { ...DEFAULT.w, gauge: 18 },
    w2: { ...DEFAULT.w2, gauge: 40 },
  },
  yoke: { turns: 60, neck: 29, ylen: 40, former: 30, length: 40, w: { ...DEFAULT.w, gauge: 26 }, f: 15734 },
};
/** Opens the coil designer. */
export function coilLab() {
  const dialog = document.createElement('dialog');
  dialog.className = 'lib clab';
  dialog.innerHTML = `<header><h2>Coil designer</h2><label class="tgt">Turns for<input type="text" data-target placeholder="e.g. 250 µH" aria-label="Target inductance"></label><button class="ib" data-x aria-label="Close">${icon('x')}</button></header><div class="cl"><aside class="ctl"></aside><section><div class="pic"></div><div class="big"></div><div class="warn" role="status"></div><div class="work"></div></section></div>`;
  document.body.append(dialog);
  dialog.onkeydown = e => e.stopPropagation();
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
  const ctl = dialog.querySelector<HTMLElement>('.ctl')!,
    pic = dialog.querySelector<HTMLElement>('.pic')!,
    big = dialog.querySelector<HTMLElement>('.big')!,
    work = dialog.querySelector<HTMLElement>('.work')!,
    warnEl = dialog.querySelector<HTMLElement>('.warn')!;
  const num = (k: string, label: string, unit: string, step = 1, min = 0, max = 1e9) =>
    `<label><span>${label}</span><input type="number" data-k="${k}" value="${(coilNow as any)[k]}" step="${step}" min="${min}" max="${max}"><i>${unit}</i></label>`;
  const wireBox = (key: 'w' | 'w2', title: string) => {
    const w = coilNow[key];
    const gs =
      w.sys === 'awg'
        ? Array.from({ length: 51 }, (_, i) => i)
        : w.sys === 'swg'
          ? Array.from({ length: 51 }, (_, i) => i)
          : null;
    return `<fieldset><legend>${title}</legend><label><span>Gauge system</span><select data-w="${key}.sys"><option value="awg"${w.sys === 'awg' ? ' selected' : ''}>AWG (American)</option><option value="swg"${w.sys === 'swg' ? ' selected' : ''}>SWG (British)</option><option value="mm"${w.sys === 'mm' ? ' selected' : ''}>Metric, mm</option></select></label>
    <label><span>Gauge</span>${gs ? `<select data-w="${key}.gauge">${gs.map(n => `<option value="${n}"${n === w.gauge ? ' selected' : ''}>${n} (${bare(w.sys, n).toFixed(3)} mm)</option>`).join('')}</select>` : `<input type="number" data-w="${key}.gauge" step="0.01" min="0.01" value="${w.gauge}"><i>mm</i>`}</label>
    <label><span>Insulation</span><select data-w="${key}.cover">${Object.entries(COVER)
      .map(
        ([k, v]) =>
          `<option value="${k}"${k === w.cover ? ' selected' : ''} title="${esc(v.era)}">${esc(v.name)}</option>`,
      )
      .join('')}</select></label>
    <label><span>Metal</span><select data-w="${key}.metal">${Object.entries(METAL)
      .map(([k, v]) => `<option value="${k}"${k === w.metal ? ' selected' : ''}>${esc(v.name)}</option>`)
      .join('')}</select></label>
    <label><span>Strands (Litz)</span><input type="number" data-w="${key}.strands" min="1" max="1000" value="${w.strands}"></label></fieldset>`;
  };
  const coreBox = () =>
    `<label><span>Core</span><select data-core>${Object.entries(CORE)
      .map(
        ([k, v]) =>
          `<option value="${k}"${k === coilNow.core ? ' selected' : ''} title="${esc(v.note)}">${esc(v.name)}</option>`,
      )
      .join('')}</select></label>${coilNow.core !== 'air' ? num('mu', 'Permeability μr', '', 1, 1, 1e6) : ''}`;
  const build = () => {
    const s = coilNow.shape,
      rod = s === 'solenoid' || s === 'multilayer' || s === 'induction';
    ctl.innerHTML = `<label><span>Shape</span><select data-shape>${SHAPES.map(([k, n, why]) => `<option value="${k}"${k === s ? ' selected' : ''} title="${esc(why)}">${esc(n)}</option>`).join('')}</select></label><p class="why">${esc(SHAPES.find(x => x[0] === s)![2])}</p>
    <fieldset><legend>${s === 'transformer' || s === 'induction' ? 'Primary' : 'Winding'}</legend>${num('turns', 'Turns', '', 1, 1)}${s === 'toroid' ? num('former', 'Core inside diameter', 'mm', 0.5, 0.5) + num('od', 'Core outside diameter', 'mm', 0.5, 1) + num('height', 'Core height', 'mm', 0.5, 0.5) : num('former', s === 'pancake' ? 'Inside diameter' : 'Former diameter', 'mm', 0.5, 0.5)}${s !== 'toroid' && s !== 'pancake' ? num('length', 'Winding length (0 = close wound)', 'mm', 0.5, 0) : ''}${s === 'solenoid' || s === 'pancake' || s === 'yoke' ? num('pitch', 'Turn spacing (0 = touching)', 'mm', 0.05, 0) : ''}</fieldset>
    ${wireBox('w', s === 'transformer' || s === 'induction' ? 'Primary wire' : 'Wire')}
    ${s === 'transformer' || s === 'induction' ? `<fieldset><legend>Secondary</legend>${num('turns2', 'Turns', '', 1, 1)}${s === 'induction' ? num('coupling', 'Coupling k', '', 0.01, 0.01, 1) + num('cload', 'Secondary capacitance', 'pF', 1, 1) : num('load', 'Load', 'Ω', 1, 0.1) + num('source', 'Source resistance (tube rp)', 'Ω', 10, 0) + num('coupling', 'Coupling k', '', 0.01, 0.01, 1)}</fieldset>${wireBox('w2', 'Secondary wire')}` : ''}
    <fieldset><legend>Core</legend>${coreBox()}${rod && coilNow.core !== 'air' ? num('coreD', 'Rod diameter', 'mm', 0.5, 0.5) + num('coreL', 'Rod length', 'mm', 1, 1) : ''}${s === 'transformer' ? num('area', 'Core cross-section', 'cm²', 0.1, 0.01) + num('path', 'Magnetic path length', 'cm', 0.1, 0.1) + num('gap', 'Air gap', 'mm', 0.01, 0) : ''}</fieldset>
    ${s === 'yoke' ? `<fieldset><legend>Tube</legend>${num('va', 'Anode voltage', 'V', 50, 1)}${num('neck', 'Neck diameter', 'mm', 0.5, 5)}${num('ylen', 'Yoke length', 'mm', 1, 5)}${num('throw', 'Distance to screen', 'mm', 5, 10)}</fieldset>` : ''}
    <fieldset><legend>Running</legend>${num('amps', s === 'induction' ? 'Primary current at break' : 'Current', 'A', 0.01, 0)}${s === 'transformer' ? num('volts', 'Primary voltage (RMS)', 'V', 1, 0) : ''}${num('f', 'Frequency', 'Hz', 1, 0)}${num('temp', 'Wire temperature', '°C', 1, -60, 400)}</fieldset>`;
  };
  const draw = () => {
    const r = solve(coilNow),
      W = wire(coilNow.w),
      s = coilNow.shape;
    warnEl.innerHTML = r.warn.map(esc).join('<br>');
    warnEl.hidden = !r.warn.length;
    big.innerHTML = `<div><b>${henry(r.L)}</b><span>${s === 'transformer' || s === 'induction' ? 'primary inductance' : 'inductance'}</span></div><div><b>${fmtNum(r.R)} Ω</b><span>DC resistance</span></div><div><b>${fmtNum(r.geom.wireLen)} m</b><span>of wire, ${fmtNum(r.geom.mass)} g</span></div><div><b>${fmtNum(r.geom.outer)} mm</b><span>outside diameter</span></div>`;
    work.innerHTML = `<h3>Working</h3><table>${r.steps
      .slice(1)
      .map(
        st =>
          `<tr><th>${esc(st.what)}</th><td class="v">${fmtNum(st.val)} ${esc(st.unit)}</td><td class="eq">${esc(st.eq)}${st.note ? `<small>${esc(st.note)}</small>` : ''}</td></tr>`,
      )
      .join(
        '',
      )}</table><p class="note">Coil figures follow Nagaoka (1909) with Rosa’s round-wire correction, Wheeler (1928) for multilayer and flat coils, and Medhurst (1947) for self-capacitance. Core and induction-coil figures are estimates: real iron varies.</p>`;
    pic.innerHTML = sketch(coilNow, r.geom, W.od * 1e3);
  };
  ctl.oninput = e => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (t.dataset.shape !== undefined) {
      coilNow = { ...structuredClone(DEFAULT), shape: t.value as Shape, ...PRESET[t.value as Shape] };
      build();
    } else if (t.dataset.core !== undefined) {
      coilNow.core = t.value;
      coilNow.mu = CORE[coilNow.core].mu;
      build();
    } else if (t.dataset.w) {
      const [k, f] = t.dataset.w.split('.') as ['w' | 'w2', keyof Wire];
      const w = { ...coilNow[k] } as any;
      w[f] = f === 'sys' || f === 'cover' || f === 'metal' ? t.value : +t.value;
      if (f === 'sys')
        w.gauge = t.value === 'mm' ? +bare(coilNow[k].sys, coilNow[k].gauge).toFixed(3) : t.value === 'swg' ? 24 : 22;
      coilNow[k] = w;
      if (f === 'sys') build();
    } else if (t.dataset.k) {
      const v = +t.value;
      if (!isFinite(v)) return;
      (coilNow as any)[t.dataset.k] = Math.max(+(t as HTMLInputElement).min || 0, v);
    }
    draw();
  };
  dialog.querySelector<HTMLInputElement>('[data-target]')!.onchange = e => {
    const input = e.target as HTMLInputElement,
      match = input.value
        .trim()
        .replace(',', '.')
        .match(/^([\d.]+(?:e-?\d+)?)\s*(n|u|µ|m)?h?$/i);
    if (!match) {
      toast('Type an inductance like 250 µH, 4.7 mH or 20 H.', 'bad');
      return;
    }
    const target =
      +match[1] *
      (({ n: 1e-9, u: 1e-6, µ: 1e-6, m: 1e-3 } as Record<string, number>)[(match[2] || '').toLowerCase()] ?? 1);
    coilNow.turns = turnsFor(coilNow, target);
    build();
    draw();
    toast(`${coilNow.turns} turns gives about ${henry(solve(coilNow).L)}.`);
  };
  dialog.querySelector<HTMLElement>('[data-x]')!.onclick = () => dialog.close();
  build();
  draw();
}
/** A cut-away drawing of the winding, to scale. */
function sketch(
  coil: Coil,
  geo: { layers: number; turnsPerLayer: number; len: number; depth: number; outer: number },
  od: number,
) {
  const W = 520,
    H = 230,
    s = coil.shape;
  if (s === 'pancake') {
    const n = Math.min(coil.turns, 120),
      r0 = coil.former / 2,
      r1 = geo.outer / 2,
      k = Math.min(W, H) / 2.2 / r1;
    let p = '';
    for (let i = 0; i <= n * 36; i++) {
      const a = (i / 36) * 2 * Math.PI,
        r = (r0 + ((r1 - r0) * i) / (n * 36)) * k;
      p += (i ? 'L' : 'M') + (W / 2 + r * Math.cos(a)).toFixed(1) + ',' + (H / 2 + r * Math.sin(a)).toFixed(1);
    }
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Flat spiral coil"><path d="${p}" class="cu" style="stroke-width:${Math.max(0.6, od * k * 0.8)}"/></svg>`;
  }
  if (s === 'toroid') {
    const R = (coil.od + coil.former) / 4,
      a = (coil.od - coil.former) / 4,
      k = Math.min(W, H) / 2.3 / (coil.od / 2 + od),
      n = Math.min(coil.turns, 200);
    let t = '';
    for (let i = 0; i < n; i++) {
      const th = (i / n) * 2 * Math.PI,
        ci = Math.cos(th),
        si = Math.sin(th);
      t += `<line x1="${W / 2 + (coil.former / 2 - od / 2) * k * ci}" y1="${H / 2 + (coil.former / 2 - od / 2) * k * si}" x2="${W / 2 + (coil.od / 2 + od / 2) * k * ci}" y2="${H / 2 + (coil.od / 2 + od / 2) * k * si}" class="cu" style="stroke-width:${Math.max(0.6, od * k * 0.9)}"/>`;
    }
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Toroid"><circle cx="${W / 2}" cy="${H / 2}" r="${R * k}" class="core" style="stroke-width:${a * 2 * k}"/>${t}</svg>`;
  }
  // side cut-away: former, core rod, wire sections above and below
  const len = Math.max(geo.len, 1),
    outer = Math.max(geo.outer, coil.former),
    span = Math.max(len * 1.25, coil.coreL * (coil.core !== 'air' ? 1.05 : 0), 10),
    k = Math.min((W - 40) / span, (H - 30) / outer),
    cx = W / 2,
    cy = H / 2,
    x0 = cx - (len * k) / 2,
    rf = (coil.former / 2) * k;
  let wires = '';
  const per = Math.max(1, geo.turnsPerLayer),
    layers = Math.min(geo.layers, 30),
    r = (od / 2) * k,
    total = coil.turns;
  const draw = per * layers <= 1500 && r > 0.4;
  if (draw) {
    let n = 0;
    for (let L = 0; L < layers; L++)
      for (let i = 0; i < per && n < total; i++, n++) {
        const x = x0 + (i + 0.5) * (len / per) * k,
          y = rf + r + L * 2 * r * 0.95;
        wires += `<circle cx="${x.toFixed(1)}" cy="${(cy - y).toFixed(1)}" r="${r.toFixed(2)}"/><circle cx="${x.toFixed(1)}" cy="${(cy + y).toFixed(1)}" r="${r.toFixed(2)}"/>`;
      }
  } else {
    const dep = Math.max(geo.depth * k, 2);
    wires = `<rect x="${x0}" y="${cy - rf - dep}" width="${len * k}" height="${dep}" class="block"/><rect x="${x0}" y="${cy + rf}" width="${len * k}" height="${dep}" class="block"/>`;
  }
  const rod =
    coil.core !== 'air'
      ? s === 'transformer'
        ? `<rect x="${x0 - 14}" y="${cy - rf * 0.8}" width="${len * k + 28}" height="${rf * 1.6}" class="core"/>`
        : `<rect x="${cx - (coil.coreL * k) / 2}" y="${cy - (coil.coreD / 2) * k}" width="${coil.coreL * k}" height="${coil.coreD * k}" class="core"/>`
      : '';
  const beam = s === 'yoke' ? `<path d="M10 ${cy}H${x0}Q${cx} ${cy} ${W - 10} ${cy - 60}" class="beam"/>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cut-away of the coil"><rect x="${x0 - 6}" y="${cy - rf}" width="${len * k + 12}" height="${rf * 2}" class="former"/>${rod}${beam}<g class="wire">${wires}</g><text x="${W - 8}" y="${H - 8}" text-anchor="end">${coil.turns} turns, ${geo.layers} layer${geo.layers > 1 ? 's' : ''}, ${fmtNum(geo.len)} mm long${coil.f ? ', at ' + fmtF(coil.f) : ''}</text></svg>`;
}
