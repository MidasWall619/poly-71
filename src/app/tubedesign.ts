// The tube designer: build a tube from its electrodes, materials, envelope and fill, out of any element, and see what it does,
// from DC to the terahertz, and in a real room.
import { physics } from '../shared/tubephys';
import { sweep, type SweepOpts } from '../shared/tubephys/sweep';
import { fmtHz, BANDS } from '../shared/tubephys/beamwave';
import { PRESETS } from '../shared/tubephys/presets';
import { type Physics, DESIGN, type Design, BEAMWAVE } from '../shared/tubephys/design';
import {
  glowOf,
  gasOf,
  cathOf,
  KINDS,
  GETTER,
  BASE,
  SHAPE,
  GAS,
  LEAD,
  GLASS,
  GRIDTYPE,
  GRIDWIRE,
  ANODE,
  CATHODE,
} from '../shared/tubephys/materials';
import {
  ELEMENTS,
  ELEMENT_SOURCE,
  workFn,
  maxRun,
  emission,
  emissivity,
  cteOf,
  asGas,
  state,
  trouble,
  type El,
} from '../shared/elements';
import { senses, polar, ROOMS, SOURCES, type Env } from '../shared/tubeenv';
import { lab, type Tube } from './tubelab';
import { icon } from './icons';
import { toast } from './tools';

const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const KEY = 'kittykad.tubes';
/** The tube designs saved on this machine. */
export const saved = (): Design[] => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) || '[]') as Design[]).map(design => ({
      ...structuredClone(DESIGN),
      ...design,
      mw: { ...DESIGN.mw, ...(design.mw || {}) },
    }));
  } catch {
    return [];
  }
};
const store = (l: Design[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
    return true;
  } catch {
    return false;
  }
};
const fresh = (k = 'blank'): Design => {
  const p = structuredClone(PRESETS[k][1]);
  return { ...structuredClone(DESIGN), ...p, mw: { ...DESIGN.mw, ...(p.mw || {}) } };
};
const grids = (design: Design) =>
  ['diode', 'gasdiode', 'regulator', 'glow'].includes(design.kind)
    ? 0
    : ['triode', 'thyratron'].includes(design.kind)
      ? 1
      : design.kind === 'pentode'
        ? 3
        : 2;
const glowy = (design: Design) => design.kind === 'regulator' || design.kind === 'glow';
/** A designed tube as the Tube Lab sees it, with its own curve model. */
export function asTube(design: Design, phys = physics(design)): Tube {
  const kind =
    (
      {
        diode: 'D',
        triode: 'T',
        tetrode: 'P',
        beam: 'BT',
        pentode: 'P',
        gasdiode: 'D',
        thyratron: 'GTY',
        regulator: 'GR',
        glow: 'IND',
        reflex: 'KL',
        klystron: 'KL',
        magnetron: 'MAG',
        twt: 'TWT',
        bwo: 'TWT',
        gyrotron: 'KL',
      } as Record<string, string>
    )[design.kind] || 'T';
  const C = cathOf(design.cath, glowy(design)),
    bw = BEAMWAVE.includes(design.kind);
  return {
    n: design.name,
    aka: [],
    kind,
    job: 'mine',
    grade: 'c',
    base: design.base,
    heat:
      !C.cold && !bw
        ? `${design.hv}/${(phys.steps.find(s => /^(Heater|Filament)$/.test(s.what))?.val + '').match(/at ([\d.]+) A/)?.[1] || '?'}`
        : 'none',
    va: String(Math.round(Math.max(design.va * 1.3, 150))),
    pa: String(+phys.pmax.toPrecision(3)),
    mu: +(phys.summary['μ'] || 0) || undefined,
    note: `Designed in FurForm: ${KINDS[design.kind].toLowerCase()}, ${C.name.toLowerCase()}`,
    models:
      phys.run && !bw
        ? [{ name: design.name, lib: 'your design', roles: phys.run.roles, pins: phys.run.roles, run: phys.run } as any]
        : [],
  } as Tube;
}

const elOpts = (v: string, only?: (elem: El) => boolean) =>
  `<optgroup label="Any element">${ELEMENTS.filter(elem => !only || only(elem))
    .map(
      elem =>
        `<option value="el:${elem.s}"${v === 'el:' + elem.s ? ' selected' : ''}>${elem.z} ${elem.s} · ${esc(elem.n)}</option>`,
    )
    .join('')}</optgroup>`;
let editing: Design = fresh(),
  sw: SweepOpts = { rs: 1000, rl: 100000, cl: 10, lead: 25, tank: 0, q: 30 },
  role = 'cathode',
  env: Env = { ...ROOMS.room[1] },
  room = 'room';
/** Runs the tube designer in the Tube Lab's panels; onSave adds the design to the catalogue. */
export function designer(aside: HTMLElement, sheet: HTMLElement, onSave: (tube: Tube) => void, start?: Design) {
  if (start) editing = structuredClone(start);
  aside.className = 'dz';
  const val = (k: string) => k.split('.').reduce((o: any, x) => o?.[x], editing);
  const sel = (k: string, label: string, opts: Record<string, string>, extra = '') => {
    const v = val(k),
      list = Object.entries(opts)
        .map(([a, b]) => `<option value="${esc(a)}"${a === v ? ' selected' : ''}>${esc(b)}</option>`)
        .join('');
    return `<label><span>${label}</span><select data-k="${k}">${extra ? (list ? `<optgroup label="Classic materials">${list}</optgroup>` : '') + extra : list}</select></label>`;
  };
  const num = (k: string, label: string, unit: string, step = 0.01, min = 0) =>
    `<label><span>${label}</span><input type="number" data-k="${k}" value="${val(k)}" step="${step}" min="${min}"><i>${unit}</i></label>`;
  const names = (o: Record<string, { name: string }>) =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.name]));
  const solid = (elem: El) => state(elem) === 'solid';
  const gridBox = (g: 'g1' | 'g2' | 'g3', title: string, open = false) =>
    `<details${open ? ' open' : ''}><summary>${title}</summary>${sel(g + '.type', 'Construction', names(GRIDTYPE))}${sel(g + '.wire', 'Wire', names(GRIDWIRE), elOpts(editing[g].wire, solid))}${num(g + '.d', 'Wire diameter', 'µm', 1, 2)}${num(g + '.pitch', 'Pitch (turn spacing)', 'mm', 0.005, 0.001)}${num(g + '.at', 'Distance from cathode', 'mm', 0.01, 0.01)}${g === 'g1' ? num('g1.remote', 'Share wound at wide pitch (remote cutoff)', '0–1', 0.05, 0) + num('g1.wide', 'Wide pitch multiple', '×', 0.5, 1) : ''}</details>`;
  const save = () =>
    `<div class="dact">${BEAMWAVE.includes(editing.kind) ? '' : `<button class="tb wide" data-3d>${icon('solid')}Build it in 3D</button><button class="tb wide" data-3d="cut">${icon('slice')}Build it cut open</button>`}<button class="tb wide" data-save>${icon('tube')}Save to the Tube Lab</button></div>`;
  const build = () => {
    const bw = BEAMWAVE.includes(editing.kind),
      C = cathOf(editing.cath, glowy(editing)),
      n = grids(editing),
      gas = ['gasdiode', 'thyratron', 'regulator', 'glow'].includes(editing.kind),
      cathodes = Object.fromEntries(
        Object.entries(CATHODE)
          .filter(([, v]) => !!v.cold === glowy(editing))
          .map(([k, v]) => [k, v.name]),
      );
    const head = `<div class="dhead">${sel('preset', 'Start from', Object.fromEntries([['', 'Keep my design'], ...Object.entries(PRESETS).map(([k, v]) => [k, v[0]])]))}<label><span>Name</span><input type="text" data-k="name" value="${esc(editing.name)}"></label><label><span>Type</span><select data-k="kind"><optgroup label="Gridded and gas tubes">${Object.entries(
      KINDS,
    )
      .filter(([k]) => !BEAMWAVE.includes(k))
      .map(([k, v]) => `<option value="${k}"${k === editing.kind ? ' selected' : ''}>${v}</option>`)
      .join(
        '',
      )}</optgroup><optgroup label="Microwave and terahertz">${BEAMWAVE.map(k => `<option value="${k}"${k === editing.kind ? ' selected' : ''}>${KINDS[k]}</option>`).join('')}</optgroup></select></label>${bw ? '' : sel('layout', 'Electrode layout', { cyl: 'Concentric cylinders', plan: 'Flat (planar) electrodes' })}</div>`;
    const cath = `<details open><summary>${bw ? 'Electron gun cathode' : 'Cathode'}</summary>${sel(
      'cath',
      'Material',
      cathodes,
      elOpts(editing.cath, elem => state(elem) !== 'gas'),
    )}<p class="why">${esc(C.note)}.</p>${bw ? num('kr', 'Cathode radius', 'mm', 0.1, 0.05) : C.direct ? '' : editing.layout === 'cyl' ? num('kr', 'Sleeve radius', 'mm', 0.05, 0.05) : num('kw', 'Width', 'mm', 0.1, 0.1) + num('kr', 'Thickness', 'mm', 0.05, 0.05)}${bw ? '' : num('len', 'Active length', 'mm', 0.5, 0.5)}</details>`;
    if (bw) {
      const k = editing.kind,
        m = (key: string, label: string, unit: string, step = 0.01) => num('mw.' + key, label, unit, step, 0);
      aside.innerHTML =
        head +
        cath +
        `<details open><summary>Beam</summary>${m('V', 'Beam voltage', 'V', 10)}${m('I', 'Beam current', 'A', 0.001)}</details><details open><summary>${KINDS[k]}</summary>${k === 'reflex' ? m('f', 'Cavity frequency', 'GHz', 0.1) + m('gap', 'Cavity gap', 'mm', 0.01) + m('L', 'Repeller spacing', 'mm', 0.05) : k === 'klystron' ? m('f', 'Cavity frequency', 'GHz', 0.01) + m('gap', 'Cavity gaps', 'mm', 0.1) + m('L', 'Drift tube length', 'mm', 1) + m('b', 'Beam radius', 'mm', 0.1) + m('V1', 'Input gap voltage', 'V', 10) : k === 'magnetron' ? m('f', 'π-mode cavity frequency', 'GHz', 0.01) + m('ra', 'Anode radius', 'mm', 0.1) + m('rc', 'Cathode radius', 'mm', 0.1) + m('N', 'Number of cavities', '', 2) + m('B', 'Magnetic field', 'T', 0.01) : k === 'twt' ? m('f', 'Signal frequency', 'GHz', 0.1) + m('a', 'Helix radius', 'mm', 0.01) + m('p', 'Helix pitch', 'mm', 0.01) + m('len', 'Interaction length', 'mm', 1) + m('K', 'Interaction impedance', 'Ω', 5) : k === 'bwo' ? m('p', 'Slow-wave period', 'mm', 0.0005) + m('len', 'Interaction length', 'mm', 0.5) + m('K', 'Interaction impedance', 'Ω', 5) : m('B', 'Magnetic field', 'T', 0.1) + m('s', 'Cyclotron harmonic', '', 1)}</details><details open><summary>Cavity and structure walls</summary>${sel('mw.wall', 'Metal', {}, elOpts(editing.mw.wall, solid))}</details>` +
        save();
      return;
    }
    const vap = editing.gas === 'hg' || (editing.gas.startsWith('el:') && state(gasOf(editing.gas).el!) !== 'gas');
    aside.innerHTML =
      head +
      cath +
      `
    ${C.cold ? '' : `<details open><summary>${C.direct ? 'Filament' : 'Heater'}</summary>${num('hv', 'Voltage', 'V', 0.1, 0.1)}${num('hwire', `${C.el ? C.el.n : 'Tungsten'} wire diameter`, 'µm', 1, 5)}${num('hlen', 'Wire length (each strand)', 'mm', 1, 1)}${C.direct ? num('hn', 'Strands in parallel', '', 1, 1) : ''}</details>`}
    ${n >= 1 ? gridBox('g1', n > 1 ? 'Control grid (g1)' : 'Grid', true) : ''}${n >= 2 ? gridBox('g2', 'Screen grid (g2)') : ''}${n >= 3 ? gridBox('g3', 'Suppressor grid (g3)') : ''}
    <details${n ? '' : ' open'}><summary>Plate</summary>${sel('anode', 'Material', names(ANODE), elOpts(editing.anode, solid))}${editing.anode.startsWith('el:') ? `<label class="chk"><input type="checkbox" data-k="black"${editing.black ? ' checked' : ''}> Blackened (carbonised) surface</label>` : ''}${num('ar', 'Distance from cathode', 'mm', 0.05, 0.05)}${num('fins', 'Wings and fins (area ×)', '×', 0.1, 1)}</details>
    <details><summary>Envelope</summary>${sel('glass', 'Material', names(GLASS), elOpts(editing.glass, solid))}${sel('shape', 'Shape', SHAPE)}${num('bulbD', 'Diameter', 'mm', 0.5, 3)}${num('bulbL', 'Height', 'mm', 1, 5)}${num('wall', 'Wall thickness', 'mm', 0.05, 0.1)}</details>
    <details><summary>Lead-ins and base</summary>${sel('lead', 'Lead-in metal', names(LEAD), elOpts(editing.lead, solid))}${sel('base', 'Base', Object.fromEntries(Object.keys(BASE).map(b => [b, b])))}<label class="chk"><input type="checkbox" data-k="cap"${editing.cap ? ' checked' : ''}> Top cap for the plate</label></details>
    <details${gas ? ' open' : ''}><summary>Vacuum and gas</summary>${sel('gas', 'Fill', names(GAS), elOpts(editing.gas))}${vap ? num('hgT', 'Reservoir (coldest point) temperature', '°C', 1, -50) : `<label><span>${editing.gas === 'vac' ? 'Residual pressure' : 'Fill pressure'}</span><input type="text" data-k="torr" value="${editing.torr}" inputmode="decimal"><i>torr</i></label>`}${sel('getter', 'Getter', GETTER)}</details>
    <details open><summary>Operating point</summary>${num('va', gas ? 'Plate voltage (peak)' : 'Plate voltage', 'V', 5, 0)}${n && !gas ? num('vg', 'Grid bias', 'V', 0.1, -1000) : ''}${n > 1 ? num('vg2', 'Screen voltage', 'V', 5, 0) : ''}${gas && !glowy(editing) ? num('ia', 'Plate current', 'mA', 1, 0) : ''}</details>` +
      save();
  };
  const show = () => {
    const phys = physics(editing),
      bw = BEAMWAVE.includes(editing.kind);
    sheet.innerHTML = `<div class="top"><div><h3 class="pn">${esc(editing.name)}</h3><p class="kind">${esc(KINDS[editing.kind])} · ${esc(cathOf(editing.cath, glowy(editing)).name)}${!bw && editing.gas !== 'vac' ? ' · ' + esc(gasOf(editing.gas).name) : ''}</p></div><div class="chips">${Object.entries(
      phys.summary,
    )
      .map(([k, v]) => `<span><b>${esc(v)}</b>${esc(k)}</span>`)
      .join('')}</div></div>
    <nav class="dnav">${['Drawing', bw ? '' : 'Curves', 'Spectrum', bw ? '' : 'Room', 'Working', 'Periodic table']
      .filter(Boolean)
      .map(x => `<a href="#" data-go="${x}">${x}</a>`)
      .join('')}</nav>
    <div class="dpic${bw ? ' one' : ''}" data-at="Drawing">${bw ? beamPic(editing) : drawing(editing, phys)}</div>${phys.warn.length ? `<div class="dwarn" role="status">${phys.warn.map(w => `<p>${esc(w)}</p>`).join('')}</div>` : `<p class="dgood">${esc(phys.good.join(' '))}</p>`}${phys.good.length && phys.warn.length ? `<p class="note">${esc(phys.good.join(' '))}</p>` : ''}
    <div class="bench" data-at="Curves"></div><div class="iv"></div><div class="spec-sweep" data-at="Spectrum"></div><div class="envs" data-at="Room"></div><h4 data-at="Working">Working</h4><table class="work">${phys.steps.map(s => `<tr${s.bad ? ' class="bad"' : ''}><th>${esc(s.what)}</th><td class="v">${typeof s.val === 'number' ? esc(+s.val.toPrecision(4)) : esc(s.val)} ${esc(s.unit)}</td><td class="eq">${esc(s.eq)}${s.note ? `<small>${esc(s.note)}</small>` : ''}</td></tr>`).join('')}</table>
    <div class="ptable" data-at="Periodic table"></div>
    <p class="note">Built from first principles: Richardson-Dushman emission, Child-Langmuir space charge with Langmuir's equivalent diode, Vogdes and Elder's grid formula, Paschen breakdown, Bruining's secondary emission, Llewellyn's transit time, and the standard klystron, magnetron, Pierce TWT and gyrotron equations. Real tubes add edge effects, surface conditions and losses, so expect a real build to land within tens of per cent. ${esc(ELEMENT_SOURCE)}</p>`;
    if (phys.run && grids(editing) && !phys.gasTube && !bw) lab(asTube(editing, phys), sheet.querySelector('.bench')!);
    else if (phys.iv) ivChart(sheet.querySelector('.iv')!, editing, phys);
    spectrum(sheet.querySelector('.spec-sweep')!, phys);
    envPanel(sheet.querySelector('.envs')!);
    ptable(sheet.querySelector('.ptable')!);
    sheet.querySelector<HTMLElement>('.dnav')!.onclick = e => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-go]');
      if (!a) return;
      e.preventDefault();
      sheet
        .querySelector<HTMLElement>(`[data-at="${a.dataset.go}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  };
  const spectrum = (el: HTMLElement, phys: Physics) => {
    const f = (k: keyof SweepOpts, label: string, unit: string, step: number) =>
      `<label><span>${label}</span><input type="number" data-sw="${k}" value="${sw[k]}" step="${step}" min="0"><i>${unit}</i></label>`;
    if (phys.mw) {
      el.innerHTML = `<h4>Across the spectrum</h4>${ruler([[KINDS[editing.kind] + 's', phys.mw.lo, phys.mw.hi]], phys.mw.f)}<p class="note">${esc(phys.mw.what)}. The marker is this design.</p>`;
      return;
    }
    if (!phys.ss) {
      el.innerHTML = '';
      return;
    }
    const r = sweep(phys.ss, sw);
    el.innerHTML = `<h4>Across the spectrum: one common-cathode stage, 1 Hz to 10 THz</h4><div class="ctl swc">${f('rs', 'Source resistance', 'Ω', 10)}${f('rl', 'Plate load', 'Ω', 100)}${f('cl', 'Next stage and wiring', 'pF', 1)}${f('lead', 'Lead length', 'mm', 1)}${f('tank', 'Tuned load at (0 = resistor)', 'Hz', 1e5)}${f('q', 'Tank Q', '', 1)}</div>${sweepChart(r)}
      <p class="note">Midband gain ${+r.mid.toFixed(1)} dB. ${r.unity ? `Gain falls below 1 at ${fmtHz(r.unity)}: above that this tube can't amplify in this circuit.` : ''} Input capacitance with the Miller effect: ${+(r.cin * 1e12).toPrecision(3)} pF. Above a few gigahertz only beam-wave tubes work: try the klystron, TWT, backward-wave oscillator or gyrotron types.</p>`;
    el.oninput = e => {
      const input = e.target as HTMLInputElement;
      if (!input.dataset.sw) return;
      const v = +input.value;
      if (!isFinite(v) || input.value === '') return;
      (sw as any)[input.dataset.sw] = v;
      const chart = el.querySelector('svg.sweep');
      if (chart) chart.outerHTML = sweepChart(sweep(phys.ss!, sw));
    };
  };
  const envPanel = (el: HTMLElement) => {
    const ss = senses(editing, env);
    if (!ss.length) {
      el.innerHTML = '';
      return;
    }
    const f = (k: keyof Env, label: string, unit: string, step: number, min = 0) =>
      `<label><span>${label}</span><input type="number" data-env="${k}" value="${env[k]}" step="${step}" min="${min}"><i>${unit}</i></label>`;
    el.innerHTML = `<h4>In the room</h4><p class="note">How this tube reacts to light, heat, vibration, radio, magnetism and gravity where it sits, and the noise it gives off. Change the room or any reading.</p>
      <div class="ctl swc"><label><span>Room</span><select data-room>${Object.entries(ROOMS)
        .map(([k, v]) => `<option value="${k}"${k === room ? ' selected' : ''}>${v[0]}</option>`)
        .join(
          '',
        )}</select></label>${f('amb', 'Air temperature', '°C', 1, -40)}${f('lux', 'Light', 'lux', 50)}${f('wl', 'Light colour', 'nm', 10, 150)}${f('vibG', 'Vibration', 'g', 0.001)}${f('vibF', 'at', 'Hz', 5)}${f('rfE', 'Radio field', 'V/m', 0.1)}${f('rfF', 'at', 'Hz', 1e5)}${f('rfTh', 'from the axis', '°', 5)}${f('bUT', 'Steady magnetic field', 'µT', 5)}${f('bTh', 'from the axis', '°', 5)}${f('hum', 'Mains field nearby', 'µT', 5)}${f('g', 'Gravity', 'g', 0.1)}<label><span>Mounted</span><select data-orient><option value="up"${env.orient === 'up' ? ' selected' : ''}>Upright</option><option value="side"${env.orient === 'side' ? ' selected' : ''}>On its side</option></select></label>${f('rl', 'Plate load', 'Ω', 1000)}${f('dist', 'Listening distance', 'm', 0.1, 0.05)}</div>
      <div class="sense">${ss.map(s => `<details class="card${s.bad ? ' bad' : ''}"><summary><b>${esc(s.name)}</b><span>${esc(s.verdict)}</span></summary><table class="work">${s.rows.map(r => `<tr${r.bad ? ' class="bad"' : ''}><th>${esc(r.what)}</th><td class="v">${typeof r.val === 'number' ? esc(+r.val.toPrecision(3)) : esc(r.val)} ${esc(r.unit)}</td><td class="eq">${esc(r.eq)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</td></tr>`).join('')}</table>${s.polar ? `<div class="polarw">${polar(s.polar.pick)}<p class="note">${esc(SOURCES.rf)}. The tube picks up and gives off most broadside, and almost nothing straight off its ends: turning it end-on to a source is the cheapest fix.</p></div>` : `<p class="note">${esc((SOURCES as any)[s.key] || '')}</p>`}</details>`).join('')}</div>`;
    const h = (e: Event) => {
      const t = e.target as HTMLInputElement | HTMLSelectElement;
      if ((t as HTMLSelectElement).dataset.room !== undefined) {
        room = t.value;
        env = { ...ROOMS[room][1] };
        envPanel(el);
        return;
      }
      if (t.dataset.orient !== undefined) {
        env.orient = t.value as Env['orient'];
        envPanel(el);
        return;
      }
      const k = t.dataset.env as keyof Env;
      if (!k) return;
      const v = +t.value;
      if (!isFinite(v) || t.value === '') return;
      (env as any)[k] = v;
      if (e.type === 'change') envPanel(el);
    };
    el.oninput = h;
    el.onchange = h;
  };
  const ptable = (el: HTMLElement) => {
    const rare = (elem: El) => elem.rad && (elem.hl ?? 0) < 3.156e9;
    const roles: Record<string, [string, (e: El) => number, (v: number) => string, string, boolean]> = {
      cathode: [
        'Best cathode: emission at the hottest it can run for 1000 hours',
        elem => (state(elem) !== 'solid' || rare(elem) ? NaN : emission(elem, maxRun(elem))),
        v => (v > 0.01 ? `${+v.toPrecision(2)} A/cm²` : v > 1e-12 ? v.toExponential(0) + ' A/cm²' : 'none'),
        'cath',
        true,
      ],
      plate: [
        'Best plate: heat it can radiate per cm² at its hottest safe temperature',
        elem =>
          state(elem) !== 'solid' || rare(elem)
            ? NaN
            : (emissivity(elem, maxRun(elem)) * 5.67e-8 * Math.min(maxRun(elem), (elem.mp ?? 1000) * 0.7) ** 4) / 1e4,
        v => `${+v.toPrecision(2)} W/cm²`,
        'anode',
        true,
      ],
      grid: [
        'Best grid wire: a high work function means little grid emission',
        elem => (state(elem) !== 'solid' || rare(elem) ? NaN : workFn(elem).W),
        v => `${v} eV`,
        'g1.wire',
        false,
      ],
      seal: [
        `Best lead-in for ${GLASS[editing.glass] ? GLASS[editing.glass].name.toLowerCase() : 'this envelope'}: closest expansion match`,
        elem =>
          state(elem) !== 'solid' || rare(elem) ? NaN : -Math.abs(cteOf(elem).v - (GLASS[editing.glass]?.cte ?? 9)),
        v => `${(-v).toFixed(1)} × 10⁻⁶/K off`,
        'lead',
        false,
      ],
      fill: [
        'Easiest gas to strike: lowest Paschen minimum',
        elem => {
          const g = asGas(elem);
          return rare(elem) || !elem.vi ? NaN : ((-Math.E * g.B) / g.A) * Math.log(1 + 1 / 0.05);
        },
        v => `strikes from ${Math.round(-v)} V`,
        'gas',
        false,
      ],
    };
    const [title, score, fmt, key, lg] = roles[role],
      vals = ELEMENTS.map(elem => score(elem)),
      ok = vals.filter(v => isFinite(v) && (!lg || v > 0)),
      lo = lg ? Math.log10(Math.max(Math.min(...ok), 1e-14)) : Math.min(...ok),
      hi = lg ? Math.log10(Math.max(...ok)) : Math.max(...ok);
    const pos = (z: number): [number, number] => {
      const P = [1, 3, 11, 19, 37, 55, 87, 119],
        per = P.findIndex((s, i) => z >= s && z < P[i + 1]) + 1,
        i = z - P[per - 1];
      if (per === 1) return [z === 1 ? 1 : 18, 1];
      if (per <= 3) return [i < 2 ? i + 1 : i + 11, per];
      if (per <= 5) return [i + 1, per];
      if (i < 2) return [i + 1, per];
      if (i < 17) return [i + 1, per + 3];
      return [i - 13, per];
    };
    const cell = (elem: El, v: number) => {
      const t = isFinite(v) && (!lg || v > 0) ? ((lg ? Math.log10(v) : v) - lo) / (hi - lo || 1) : -1,
        [c, r] = pos(elem.z),
        cur = val(key) === 'el:' + elem.s,
        why = isFinite(v) ? fmt(v) : trouble(elem, 300, role)[0] || 'not usable here';
      return `<button data-el="${elem.s}" class="${t < 0 ? 'no' : t > 0.55 ? 'hi' : ''}${cur ? ' cur' : ''}" style="grid-column:${c};grid-row:${r}${t >= 0 ? `;--t:${Math.max(0, Math.min(1, t)).toFixed(2)}` : ''}" title="${esc(elem.n)}: ${esc(why)}"><i>${elem.z}</i>${elem.s}</button>`;
    };
    el.innerHTML = `<h4>Periodic table</h4><div class="ptrole">${Object.entries({
      cathode: 'Cathode',
      plate: 'Plate',
      grid: 'Grid wire',
      seal: 'Lead-in',
      fill: 'Gas fill',
    })
      .map(([k, v]) => `<button data-role="${k}" class="${k === role ? 'on' : ''}">${v}</button>`)
      .join(
        '',
      )}</div><p class="note">${esc(title)}. Darker green is better; grey can't be used. Point at an element for its figure, click to use it.</p><div class="pt">${ELEMENTS.map((elem, i) => cell(elem, vals[i])).join('')}</div>`;
    el.onclick = e => {
      const r = (e.target as HTMLElement).closest<HTMLElement>('[data-role]');
      if (r) {
        role = r.dataset.role!;
        ptable(el);
        return;
      }
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-el]');
      if (!b) return;
      if (BEAMWAVE.includes(editing.kind) && key !== 'cath')
        return toast('Switch to a gridded or gas tube to use that.', 'bad');
      const path = key.split('.'),
        last = path.pop()!;
      (path.reduce((a: any, x) => a[x], editing) as any)[last] = 'el:' + b.dataset.el;
      if (key === 'gas' && state(gasOf(editing.gas).el!) === 'gas' && editing.torr < 1e-3) editing.torr = 10;
      build();
      show();
      sheet.querySelector('[data-at="Periodic table"]')?.scrollIntoView({ block: 'start' });
      toast(
        `${ELEMENTS.find(elem => elem.s === b.dataset.el)!.n} is now the ${({ cath: 'cathode', anode: 'plate', 'g1.wire': 'grid wire', lead: 'lead-in', gas: 'gas fill' } as any)[key]}.`,
      );
    };
  };
  aside.oninput = aside.onchange = e => {
    const input = e.target as HTMLInputElement,
      k = input.dataset.k;
    if (!k) return;
    if (k === 'preset') {
      if (!input.value) return;
      editing = fresh(input.value);
      build();
      show();
      return;
    }
    const path = k.split('.'),
      last = path.pop()!,
      o: any = path.reduce((a: any, x) => a[x], editing);
    const was = o[last];
    if (input.type === 'checkbox') o[last] = input.checked;
    else if (input.type === 'number' || k === 'torr') {
      const v = +input.value;
      if (!isFinite(v) || input.value === '') return;
      o[last] = k === 'torr' ? Math.max(1e-12, v) : v;
    } else o[last] = input.value;
    if (e.type === 'change' && ['kind', 'cath', 'gas', 'layout', 'anode'].includes(k) && was !== o[last]) {
      if (k === 'kind' && BEAMWAVE.includes(editing.kind) && !BEAMWAVE.includes(String(was))) {
        const pk = Object.keys(PRESETS).find(x => PRESETS[x][1].kind === editing.kind);
        if (pk) editing = { ...fresh(pk), name: editing.name };
      }
      if (k === 'kind' && glowy(editing) && !cathOf(editing.cath, true).cold) {
        editing.cath = 'coldni';
        if (editing.gas === 'vac') {
          editing.gas = 'ne';
          editing.torr = 18;
        }
      }
      if (k === 'kind' && ['gasdiode', 'thyratron'].includes(editing.kind) && editing.gas === 'vac') {
        editing.gas = 'xe';
        editing.torr = 0.05;
      }
      if (k === 'kind' && ['diode', 'triode', 'tetrode', 'beam', 'pentode'].includes(editing.kind)) {
        editing.gas = 'vac';
        editing.torr = 1e-7;
        if (CATHODE[editing.cath]?.cold) editing.cath = 'oxide';
      }
      if (
        k === 'gas' &&
        editing.gas.startsWith('el:') &&
        state(gasOf(editing.gas).el!) === 'gas' &&
        editing.torr < 1e-3
      )
        editing.torr = 10;
      build();
    }
    show();
  };
  aside.onclick = e => {
    {
      const b3 = (e.target as HTMLElement).closest<HTMLElement>('[data-3d]');
      if (b3) {
        void import('./tube3d').then(m => m.build3d(structuredClone(editing), b3.dataset['3d'] === 'cut'));
        return;
      }
    }
    if (!(e.target as HTMLElement).closest('[data-save]')) return;
    const l = saved().filter(design => design.name !== editing.name);
    l.push(structuredClone(editing));
    if (!store(l)) return toast('This browser would not save it. Check that it allows site storage.', 'bad');
    onSave(asTube(editing));
    toast(`${editing.name} is saved in the Tube Lab, under My designs.`);
  };
  build();
  show();
}
const bandX = (f: number, W: number, L: number) => L + (Math.log10(f) / 13) * (W - L - 12);
/** The radio spectrum as a ruler, with ranges and a marker. */
function ruler(ranges: [string, number, number][], mark?: number) {
  const W = 720,
    H = 70 + ranges.length * 16;
  return `<svg viewBox="0 0 ${W} ${H}" class="ruler" role="img" aria-label="Radio spectrum">${BANDS.map(([n, a, b], i) => `<rect x="${bandX(a, W, 10)}" y="6" width="${bandX(b, W, 10) - bandX(a, W, 10)}" height="26" class="b${i % 2}"/><text x="${(bandX(a, W, 10) + bandX(b, W, 10)) / 2}" y="24" text-anchor="middle">${n}</text>`).join('')}
    ${[1, 1e3, 1e6, 1e9, 1e12].map(f => `<text x="${bandX(f, W, 10)}" y="46" text-anchor="middle" class="t">${fmtHz(f)}</text>`).join('')}${ranges.map(([n, a, b], i) => `<rect x="${bandX(a, W, 10)}" y="${54 + i * 16}" width="${bandX(b, W, 10) - bandX(a, W, 10)}" height="10" rx="5" class="rg"/><text x="${Math.min(bandX(b, W, 10) + 6, W - 120)}" y="${63 + i * 16}" class="t">${esc(n)}</text>`).join('')}${mark ? `<line x1="${bandX(mark, W, 10)}" x2="${bandX(mark, W, 10)}" y1="4" y2="${H - 4}" class="mk"/><text x="${bandX(mark, W, 10) + 4}" y="${H - 6}" class="t">${fmtHz(mark)}</text>` : ''}</svg>`;
}
function sweepChart(r: ReturnType<typeof sweep>) {
  const W = 720,
    H = 300,
    L = 46,
    T = 40,
    B = 34,
    lo = Math.max(-80, Math.floor(Math.min(...r.db) / 20) * 20),
    hi = Math.max(20, Math.ceil((r.mid + 5) / 20) * 20),
    Y = (v: number) => T + ((hi - Math.max(lo, Math.min(hi, v))) / (hi - lo)) * (H - T - B),
    X = (f: number) => bandX(f, W, L);
  return `<svg viewBox="0 0 ${W} ${H}" class="curves sweep" role="img" aria-label="Gain against frequency">${BANDS.map(([n, a, b], i) => `<rect x="${X(a)}" y="4" width="${X(b) - X(a)}" height="${H - B - 4}" class="b${i % 2}"/><text x="${(X(a) + X(b)) / 2}" y="18" text-anchor="middle" class="bn">${n}</text>`).join('')}
    <g class="ax">${Array.from({ length: (hi - lo) / 20 + 1 }, (_, i) => hi - i * 20)
      .map(
        v =>
          `<line x1="${L}" x2="${W - 12}" y1="${Y(v)}" y2="${Y(v)}"${v === 0 ? ' class="z"' : ''}/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`,
      )
      .join(
        '',
      )}${[1, 1e3, 1e6, 1e9, 1e12].map(f => `<text x="${X(f)}" y="${H - B + 15}" text-anchor="middle">${fmtHz(f)}</text>`).join('')}<text x="12" y="${(T + H - B) / 2}" transform="rotate(-90 12 ${(T + H - B) / 2})" text-anchor="middle" class="t">Gain, dB</text></g>
    ${r.marks.map(([n, f], i) => `<line x1="${X(f)}" x2="${X(f)}" y1="${T}" y2="${H - B}" class="mk"/><text x="${X(f) + 3}" y="${T + 12 + i * 12}" class="mkt">${esc(n)}</text>`).join('')}<path class="c" d="M${r.fs.map((f, i) => `${X(f).toFixed(1)},${Y(r.db[i]).toFixed(1)}`).join('L')}"/></svg>`;
}
/** Current-voltage chart for diodes and gas tubes. */
function ivChart(el: HTMLElement, design: Design, phys: Physics) {
  const vmax = phys.gasTube
      ? Math.max(50, Math.min(design.va, 2 * (+(phys.summary.Strikes || '').replace(/[^\d.]/g, '') || 200)))
      : Math.max(20, design.va),
    N = 160,
    pts = Array.from({ length: N + 1 }, (_, i) => [(vmax * i) / N, Math.max(0, phys.iv!((vmax * i) / N)) * 1e3]),
    imax = Math.max(1e-6, ...pts.map(x => x[1])) * 1.1;
  const W = 640,
    H = 260,
    L = 54,
    B = 34,
    X = (v: number) => L + (v / vmax) * (W - L - 14),
    Y = (i: number) => H - B - (i / imax) * (H - B - 12),
    path = 'M' + pts.map(([v, i]) => `${X(v).toFixed(1)},${Y(i).toFixed(1)}`).join('L');
  el.innerHTML = `<h4>${phys.gasTube ? 'Current and voltage' : 'Plate current against plate voltage'}</h4><svg viewBox="0 0 ${W} ${H}" class="curves" role="img" aria-label="Current against voltage"><g class="ax">${[0, 0.25, 0.5, 0.75, 1].map(f => `<line x1="${X(vmax * f)}" x2="${X(vmax * f)}" y1="12" y2="${H - B}"/><text x="${X(vmax * f)}" y="${H - B + 15}" text-anchor="middle">${+(vmax * f).toPrecision(3)}</text><line x1="${L}" x2="${W - 14}" y1="${Y(imax * f)}" y2="${Y(imax * f)}"/><text x="${L - 6}" y="${Y(imax * f) + 4}" text-anchor="end">${+(imax * f).toPrecision(2)}</text>`).join('')}<text x="${(W + L) / 2}" y="${H - 4}" text-anchor="middle" class="t">Volts</text><text x="14" y="${H / 2}" transform="rotate(-90 14 ${H / 2})" text-anchor="middle" class="t">mA</text></g><path class="c" d="${path}"${phys.glow ? ` style="stroke:${phys.glow}"` : ''}/></svg>${phys.gasTube ? '<p class="note">Off until the gas breaks down, then the voltage stays nearly fixed while the current changes: that is what makes it a regulator or a switch. Past the normal glow the current climbs steeply, so a real lamp or regulator always has a series resistor to hold it in range.</p>' : ''}`;
}
/** A side view of a beam-wave tube. */
function beamPic(design: Design) {
  const W = 720,
    H = 200,
    k = design.kind,
    y = 100,
    gun = `<rect x="20" y="${y - 22}" width="40" height="44" rx="6" class="gun"/><text x="40" y="${y + 40}" text-anchor="middle" class="lbl">gun</text>`,
    beam = (x2 = 660) => `<line x1="60" x2="${x2}" y1="${y}" y2="${y}" class="ebeam"/>`,
    cav = (x: number, n: string) =>
      `<rect x="${x}" y="${y - 40}" width="34" height="80" rx="10" class="cav"/><rect x="${x + 12}" y="${y - 40}" width="10" height="80" class="gapc"/><text x="${x + 17}" y="${y + 56}" text-anchor="middle" class="lbl">${n}</text>`;
  const body =
    k === 'reflex'
      ? gun +
        beam(420) +
        cav(200, 'cavity') +
        `<rect x="430" y="${y - 30}" width="14" height="60" class="rep"/><path d="M420 ${y} Q 470 ${y} 420 ${y - 14} L 236 ${y - 14}" class="ebeam back"/><text x="437" y="${y + 50}" text-anchor="middle" class="lbl">repeller</text>`
      : k === 'klystron'
        ? gun +
          beam() +
          cav(140, 'buncher') +
          `<text x="350" y="${y - 50}" text-anchor="middle" class="lbl">drift tube: bunches form</text>${[0, 1, 2, 3, 4].map(i => `<circle cx="${400 + i * 40}" cy="${y}" r="6" class="bunch"/>`).join('')}` +
          cav(580, 'catcher') +
          `<rect x="660" y="${y - 30}" width="40" height="60" rx="6" class="coll"/>`
        : k === 'magnetron'
          ? `<circle cx="${W / 2}" cy="${y}" r="80" class="cav"/>${Array.from(
              { length: Math.min(design.mw.N, 24) },
              (_, i) => {
                const a = (i / Math.min(design.mw.N, 24)) * 2 * Math.PI;
                return `<circle cx="${W / 2 + 62 * Math.cos(a)}" cy="${y + 62 * Math.sin(a)}" r="9" class="hole"/>`;
              },
            ).join(
              '',
            )}<circle cx="${W / 2}" cy="${y}" r="44" class="hole"/><circle cx="${W / 2}" cy="${y}" r="16" class="gun"/><path d="${Array.from(
              { length: 4 },
              (_, j) => {
                const a0 = (j * Math.PI) / 2;
                return `M${W / 2 + 18 * Math.cos(a0)},${y + 18 * Math.sin(a0)} Q${W / 2 + 40 * Math.cos(a0 + 0.6)},${y + 40 * Math.sin(a0 + 0.6)} ${W / 2 + 30 * Math.cos(a0 + 1.2)},${y + 30 * Math.sin(a0 + 1.2)}`;
              },
            ).join(
              '',
            )}" class="ebeam"/><text x="${W / 2 + 120}" y="${y}" class="lbl">${design.mw.N} cavities, ${design.mw.B} T across</text>`
          : k === 'gyrotron'
            ? gun +
              `<rect x="200" y="${y - 50}" width="260" height="100" rx="12" class="mag"/><text x="330" y="${y - 58}" text-anchor="middle" class="lbl">superconducting magnet, ${design.mw.B} T</text><path d="M60 ${y} ${Array.from({ length: 40 }, (_, i) => `L${200 + i * 6.5},${y + 9 * Math.sin(i * 1.3)}`).join(' ')} L660 ${y}" class="ebeam"/><rect x="290" y="${y - 22}" width="80" height="44" class="cav"/><text x="330" y="${y + 72}" text-anchor="middle" class="lbl">resonator</text><rect x="660" y="${y - 30}" width="40" height="60" rx="6" class="coll"/>`
            : gun +
              beam() +
              `<path d="M120 ${y - 16} ${Array.from({ length: 70 }, (_, i) => `L${120 + i * 7.4},${y + (i % 2 ? 16 : -16)}`).join(' ')}" class="helix"/><text x="380" y="${y - 30}" text-anchor="middle" class="lbl">${k === 'bwo' ? `slow-wave structure, ${design.mw.p} mm period: the wave runs back towards the gun` : `helix, ${design.mw.p} mm pitch: the wave rides along with the beam`}</text><rect x="660" y="${y - 30}" width="40" height="60" rx="6" class="coll"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(KINDS[k])}"><text x="10" y="16" class="lbl">${esc(KINDS[k])}, side view (not to scale)</text>${body}</svg>`;
}
/** Two views to scale: a cut through the electrodes, and the whole tube. */
function drawing(design: Design, phys: Physics): string {
  const g = phys.geo,
    n = grids(design),
    C = cathOf(design.cath, glowy(design)),
    W = 340,
    H = 280,
    Lm = g.L * 1e3,
    R = g.ra * 1e3 + 1,
    k = Math.min((W - 40) / (2 * R + 2), (H - 80) / (Lm + 2)),
    cx = W / 2,
    top = 30,
    bot = top + Lm * k;
  const hot = glowOf(phys.T),
    cath = C.cold ? '#9ba0a8' : hot || '#9ba0a8',
    anCol: Record<string, string> = {
      ni: '#c9ccd1',
      cni: '#34363a',
      alfe: '#8a8d91',
      graphite: '#26272a',
      mo: '#b9bcc4',
      ta: '#aaa9b8',
      cuair: '#c77b30',
      cuwater: '#c77b30',
    },
    an = design.black ? '#34363a' : anCol[design.anode] || '#b0b4bb';
  const wires = (r: number, gg: { d: number; pitch: number }, cls: string) => {
    const rr = Math.max(0.8, (gg.d / 2e3) * k),
      step = gg.pitch * k,
      cnt = Math.floor(Lm / gg.pitch);
    if (cnt > 90 || step < rr * 2.2)
      return `<line class="${cls} ln" x1="${cx - r * k}" x2="${cx - r * k}" y1="${top}" y2="${bot}" stroke-dasharray="2 2"/><line class="${cls} ln" x1="${cx + r * k}" x2="${cx + r * k}" y1="${top}" y2="${bot}" stroke-dasharray="2 2"/>`;
    let o = '';
    for (let i = 0; i <= cnt; i++) {
      const y = top + i * step;
      o += `<circle class="${cls}" cx="${cx - r * k}" cy="${y}" r="${rr}"/><circle class="${cls}" cx="${cx + r * k}" cy="${y}" r="${rr}"/>`;
    }
    return o;
  };
  const ck = C.direct
    ? Math.max(1.5, (design.hwire / 2e3) * k)
    : design.layout === 'cyl'
      ? g.rk * 1e3 * k
      : design.kr * k;
  const gasFill = phys.glow
    ? `<rect x="${cx - R * k}" y="${top}" width="${2 * R * k}" height="${Lm * k}" fill="${phys.glow}" opacity="0.5"/>`
    : '';
  const cut = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cut through the electrodes"><text x="10" y="16" class="lbl">Cut through the electrodes</text>${gasFill}
    <rect x="${cx - ck}" y="${top}" width="${2 * ck}" height="${Lm * k}" fill="${cath}" rx="${Math.min(ck, 2)}"/>${n >= 1 ? wires(g.r1 * 1e3, design.g1, 'g1') : ''}${n >= 2 ? wires(g.r2 * 1e3, design.g2, 'g2') : ''}${n >= 3 ? wires(g.r3 * 1e3, design.g3, 'g3') : ''}
    <rect x="${cx - g.ra * 1e3 * k - 3}" y="${top - 6}" width="3" height="${Lm * k + 12}" fill="${glowOf(phys.Ta) || an}"/><rect x="${cx + g.ra * 1e3 * k}" y="${top - 6}" width="3" height="${Lm * k + 12}" fill="${glowOf(phys.Ta) || an}"/>
    <line class="dim" x1="${cx}" x2="${cx + g.ra * 1e3 * k}" y1="${bot + 16}" y2="${bot + 16}"/><text x="${cx + (g.ra * 1e3 * k) / 2}" y="${bot + 30}" text-anchor="middle" class="lbl">${+design.ar.toPrecision(3)} mm to the plate</text></svg>`;
  const bw = design.bulbD,
    bh = design.bulbL,
    s = Math.min((W - 60) / bw, (H - 60) / (bh + 14)),
    x0 = W / 2 - (bw * s) / 2,
    y0 = 20 + (design.cap ? 10 : 0),
    x1 = x0 + bw * s,
    y1 = y0 + bh * s,
    r = (bw * s) / 2,
    metal = design.glass === 'steel' || design.shape === 'metal' || design.glass.startsWith('el:');
  const glass = metal
    ? '#4a4d52'
    : design.glass === 'alumina' || design.shape === 'ceramic'
      ? '#efe9dc'
      : 'rgba(200,225,235,.28)';
  const body =
    design.shape === 'G'
      ? `M${x0 + r * 0.55},${y1}L${x0 + r * 0.55},${y1 - bh * s * 0.18}A${r} ${bh * s * 0.45} 0 1 1 ${x1 - r * 0.55},${y1 - bh * s * 0.18}L${x1 - r * 0.55},${y1}Z`
      : design.shape === 'ST'
        ? `M${x0 + r * 0.25},${y1}L${x0 + r * 0.25},${y0 + bh * s * 0.55}Q${x0 - r * 0.05},${y0 + bh * s * 0.4} ${x0},${y0 + bh * s * 0.28}L${x0},${y0 + r * 0.5}Q${x0},${y0} ${x0 + r},${y0}Q${x1},${y0} ${x1},${y0 + r * 0.5}L${x1},${y0 + bh * s * 0.28}Q${x1 + r * 0.05},${y0 + bh * s * 0.4} ${x1 - r * 0.25},${y0 + bh * s * 0.55}L${x1 - r * 0.25},${y1}Z`
        : design.shape === 'acorn'
          ? `M${x0},${(y0 + y1) / 2}A${r} ${(bh * s) / 2} 0 1 1 ${x1},${(y0 + y1) / 2}A${r} ${(bh * s) / 2} 0 1 1 ${x0},${(y0 + y1) / 2}Z`
          : design.shape === 'ceramic'
            ? Array.from(
                { length: 5 },
                (_, i) => `M${x0},${y0 + (i * bh * s) / 5}h${bw * s}v${(bh * s) / 5 - 3}h${-bw * s}Z`,
              ).join('')
            : `M${x0},${y1}L${x0},${y0 + Math.min(r, (bh * s) / 3)}A${r} ${Math.min(r, (bh * s) / 3)} 0 0 1 ${x1},${y0 + Math.min(r, (bh * s) / 3)}L${x1},${y1}Z`;
  const ew = Math.min(bw * 0.8, 2 * (g.ra * 1e3 + 1)) * s,
    eh = Math.min(bh * 0.6, Lm + 4) * s,
    ex = W / 2 - ew / 2,
    ey = y0 + (bh * s - eh) * 0.55;
  const pins = Math.min(BASE[design.base] ?? 9, 12),
    pinRow =
      design.base === 'Flying leads'
        ? `<line x1="${W / 2 - 4}" x2="${W / 2 - 4}" y1="${y1}" y2="${H - 4}" class="pin"/><line x1="${W / 2 + 4}" x2="${W / 2 + 4}" y1="${y1}" y2="${H - 4}" class="pin"/>`
        : Array.from({ length: pins }, (_, i) => {
            const x = x0 + bw * s * (0.15 + 0.7 * (pins > 1 ? i / (pins - 1) : 0.5));
            return `<line x1="${x}" x2="${x}" y1="${y1 + (bh > 60 ? 10 : 0)}" y2="${y1 + (bh > 60 ? 22 : 10)}" class="pin"/>`;
          }).join('');
  const base =
    bh > 60 && design.base !== 'Flying leads' && design.shape !== 'acorn'
      ? `<rect x="${x0 + bw * s * 0.05}" y="${y1}" width="${bw * s * 0.9}" height="10" rx="2" fill="#3a2f28"/>`
      : '';
  const getter =
    design.getter === 'ba' && design.gas === 'vac'
      ? `<ellipse cx="${W / 2}" cy="${y0 + Math.min(r, (bh * s) / 3) * 0.6}" rx="${bw * s * 0.32}" ry="${Math.max(3, bh * s * 0.05)}" fill="url(#mirror)"/>`
      : '';
  const whole = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="The whole tube"><defs><linearGradient id="mirror" x1="0" x2="1"><stop offset="0" stop-color="#666"/><stop offset=".5" stop-color="#eee"/><stop offset="1" stop-color="#777"/></linearGradient></defs><text x="10" y="16" class="lbl">The whole tube</text>
    <path d="${body}" fill="${glass}" stroke="${metal ? '#2b2d31' : 'rgba(120,150,165,.9)'}" stroke-width="${Math.max(1, design.wall * s * 0.6)}"/>${phys.glow ? `<path d="${body}" fill="${phys.glow}" opacity="0.55"/>` : ''}
    ${metal ? '' : `<rect x="${ex}" y="${ey}" width="${ew}" height="${eh}" fill="${an}" rx="2"/><rect x="${W / 2 - Math.max(1.5, (ck * s) / k)}" y="${ey + 2}" width="${2 * Math.max(1.5, (ck * s) / k)}" height="${eh - 4}" fill="${cath}"/><line x1="${ex - 2}" x2="${ex + ew + 2}" y1="${ey - 3}" y2="${ey - 3}" class="mica"/><line x1="${ex - 2}" x2="${ex + ew + 2}" y1="${ey + eh + 3}" y2="${ey + eh + 3}" class="mica"/>`}${getter}${base}${pinRow}${design.cap ? `<rect x="${W / 2 - 5}" y="${y0 - 10}" width="10" height="10" rx="2" fill="#b9bcc4"/>` : ''}
    <text x="${W - 10}" y="${H - 6}" text-anchor="end" class="lbl">Ø ${design.bulbD} × ${design.bulbL} mm, ${design.wall} mm wall</text></svg>`;
  return cut + whole;
}
