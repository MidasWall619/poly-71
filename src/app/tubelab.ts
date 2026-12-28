// The Tube Lab: every tube in the catalogue, sorted by job, structure, grade and base, with its spec sheet and,
// where a published model exists, live plate curves with a load line you can play with.
import { RAW } from './tubedata';
import { runner, type Flat, type Run } from '../shared/tubemodel';
import { icon } from './icons';
import { toast } from './tools';
import { commands } from './commands';
import { PARTS, CATS, type Part } from './partsdata';
import { DOCS, TOPICS, RIGHTS, type Doc } from './docsdata';
import * as platform from './platform';
import { designer, saved, asTube } from './tubedesign';

/** A catalogue tube: type n and its other names, structure, job, grade, base, heater, ratings, figures and curve models. */
export interface Tube {
  n: string;
  aka: string[];
  kind: string;
  job: string;
  grade: string;
  base: string;
  heat: string;
  va: string;
  pa: string;
  mu?: number;
  gm?: number;
  rp?: number;
  note: string;
  models: Model[];
}
interface Model extends Flat {
  id: string;
  lib: string;
}
/** Tube structures by catalogue code (T = triode, TT = twin triode…). */
export const KIND: Record<string, string> = {
  D: 'Diode',
  DD: 'Twin diode',
  T: 'Triode',
  TT: 'Twin triode',
  P: 'Pentode',
  BT: 'Beam tetrode',
  TP: 'Triode-pentode',
  DT: 'Diode-triode',
  DDT: 'Twin diode-triode',
  DDP: 'Twin diode-pentode',
  H: 'Pentagrid or heptode',
  TH: 'Triode-heptode',
  GR: 'Gas regulator',
  GTY: 'Gas thyratron',
  VTY: 'Vacuum thyratron',
  IND: 'Tuning eye',
  NX: 'Nixie',
  DK: 'Dekatron',
  VFD: 'Vacuum fluorescent display',
  CRT: 'Cathode ray tube',
  PT: 'Phototube',
  PMT: 'Photomultiplier',
  CAM: 'Camera tube',
  GM: 'Geiger-Müller tube',
  KL: 'Klystron',
  MAG: 'Magnetron',
  TWT: 'Travelling-wave tube',
  EM: 'Electrometer tube',
  NOI: 'Noise diode',
  BAL: 'Ballast',
  KRY: 'Krytron',
  IGN: 'Ignitron',
  BD: 'Beam deflection tube',
  NUV: 'Nuvistor',
  TTET: 'Twin tetrode',
  IOT: 'Inductive output tube (Klystrode)',
  DIA: 'Diacrode',
  GYR: 'Gyrotron',
  XR: 'X-ray tube',
};
/** What tubes are used for, by catalogue code. */
export const JOB: Record<string, string> = {
  pre: 'Audio preamplifier',
  pow: 'Audio power output',
  rf: 'RF and IF amplifier',
  conv: 'Converter and mixer',
  det: 'Detector',
  rect: 'Rectifier',
  defl: 'TV deflection and damper',
  reg: 'Voltage regulator and reference',
  sw: 'Switching and pulse',
  ind: 'Indicator and display',
  tx: 'Transmitting',
  bc: 'Broadcast transmitter (AM, FM, TV)',
  uhf: 'UHF and microwave',
  heat: 'RF and microwave heating',
  accel: 'Accelerators and fusion',
  xray: 'X-ray generation',
  crt: 'Cathode ray display',
  sense: 'Light and radiation sensing',
  comp: 'Computing',
  inst: 'Instrumentation and measurement',
  video: 'Video amplifier',
  osc: 'Oscillator',
  mine: 'My designs',
  mod: 'Modelled, not yet described',
};
/** Tube grades by catalogue code: name and what it means. */
export const GRADE: Record<string, [string, string]> = {
  c: ['Consumer', 'Radios, TVs, hi-fi and musical instruments'],
  i: ['Industrial and premium', 'Long life, tighter tolerances, for instruments, computers and telephone gear'],
  m: ['Military', 'Ruggedised for shock, vibration and temperature (JAN, W, CV and VT types)'],
  s: ['Scientific and laboratory', 'Made for measurement, nuclear physics, optics and research'],
};
const norm = (s: string) => s.toUpperCase().replace(/[\s\-/.]/g, '');
const SECTION = /(_?(TRIODE|PT|P|T|C|L|F|H|D\d?|G3|OLD|TS|SIEM|\d)|-EV|-V|-E|-I|-DR|WA|WB|W|GTB|GTA|GT|GB|GC|G|A|B)$/;

let cache: Promise<{ tubes: Tube[]; sources: { id: string; what: string; url: string }[] }> | null = null;
/** Every tube in the catalogue, with curve models attached where a published one exists. Loaded once. */
export const catalogue = () =>
  (cache ??= (async () => {
    const seen = new Map<string, Tube>();
    for (const l of RAW.trim().split('\n')) {
      const [n, aka, kind, job, grade, base, heat, va, pa, typ = '', note = ''] = l.split('|');
      if (!n || seen.has(norm(n))) continue;
      const [mu, gm, rp] = typ.split(',').map(x => +x || undefined);
      seen.set(norm(n), {
        n,
        aka: aka ? aka.split(',') : [],
        kind,
        job,
        grade,
        base,
        heat,
        va,
        pa: pa === '0' ? '' : pa,
        mu,
        gm,
        rp,
        note,
        models: [],
      });
    }
    let src: any = { sources: [], models: [] };
    try {
      src = await (await fetch(new URL('tubes/models.json', document.baseURI))).json();
    } catch {
      toast('The tube curve models could not be loaded, so curves are missing for now.', 'bad');
    }
    const list = [...seen.values()],
      byName = new Map<string, Tube>();
    for (const tube of list)
      for (const k of [tube.n, ...tube.aka]) {
        const q = norm(k);
        if (!byName.has(q) || norm(tube.n) === q) byName.set(q, tube);
      }
    for (const m of src.models as Model[]) {
      let k = norm(m.name),
        tube = byName.get(k);
      for (let i = 0; !tube && i < 3; i++) {
        const s = k.replace(SECTION, '');
        if (s === k) break;
        k = s;
        tube = byName.get(k);
      }
      if (!tube) {
        const r = m.roles,
          kind = r.length === 2 ? 'D' : r.includes('G2') ? 'P' : 'T';
        tube = {
          n: m.name.replace(/_OLD$/, ''),
          aka: [],
          kind,
          job: 'mod',
          grade: 'c',
          base: '',
          heat: '',
          va: '',
          pa: '',
          note: '',
          models: [],
        };
        seen.set(norm(tube.n) + m.id, tube);
        byName.set(norm(m.name), tube);
        list.push(tube);
      }
      tube.models.push(m);
    }
    return {
      tubes: list.sort((tube, b) => tube.n.localeCompare(b.n, undefined, { numeric: true })),
      sources: src.sources,
    };
  })());

// ---------- curves ----------
const role = (r: Run, va: number, vg: number, vg2: number) =>
  r.roles.map(x => (x === 'A' ? va : x === 'G1' ? vg : x === 'G2' ? vg2 : 0));
/** Plate current in amps. */
export const plate = (r: Run, va: number, vg: number, vg2 = 0) => {
  const i = r.at(role(r, va, vg, vg2)),
    a = r.roles.indexOf('A');
  return Math.max(0, i[a] || 0);
};
const pentode = (m: Model) => m.roles.includes('G2');
/** The Tube Lab's test circuit: supply B+ (V), load (kΩ), grid and screen bias (V), cathode resistor, and the plot's voltage range. */
export interface Setup {
  bplus: number;
  rl: number;
  vg: number;
  vg2: number;
  rk: number;
  vmax: number;
}
function defaults(tube: Tube, m: Model, r: Run): Setup {
  const vmax = Math.min(Math.max(150, (parseFloat(tube.va) || 300) * 1.15), 1200),
    pa = parseFloat(tube.pa) || 1,
    bplus = Math.round(Math.min(300, vmax * 0.85) / 5) * 5;
  const s: Setup = {
    bplus,
    rl: 100,
    vg: -1,
    vg2: pentode(m) ? Math.round(((pa < 3 ? 0.45 : 0.85) * bplus) / 5) * 5 : 0,
    rk: 0,
    vmax: Math.round(vmax / 25) * 25,
  };
  // aim the operating point at about 55% of the supply, at a comfortable share of the plate rating
  const va = bplus * 0.55,
    ia = ((pa < 1.5 ? 0.15 : pa < 5 ? 0.3 : 0.65) * pa) / va;
  s.rl = Math.max(0.1, +((bplus - va) / ia / 1e3).toPrecision(2));
  let lo = cutoff(r, s) * 1.5 - 5,
    hi = 0;
  for (let i = 0; i < 40; i++) {
    const g = (lo + hi) / 2;
    if (plate(r, va, g, s.vg2) > ia) hi = g;
    else lo = g;
  }
  s.vg = Math.round(hi * 10) / 10;
  return s;
}
/** The grid voltage where the tube is nearly cut off at mid-scale plate voltage. */
function cutoff(r: Run, s: Setup) {
  const v = s.vmax / 2,
    top = plate(r, v, 0, s.vg2);
  if (!(top > 0)) return -10;
  let lo = -400,
    hi = 0;
  for (let i = 0; i < 40; i++) {
    const g = (lo + hi) / 2;
    if (plate(r, v, g, s.vg2) > top * 0.01) hi = g;
    else lo = g;
  }
  return hi;
}
const nice = (x: number) => {
  const p = Math.pow(10, Math.floor(Math.log10(x))),
    f = x / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
};
/** Where the load line meets the tube: solved by halving. */
export function qpoint(r: Run, s: Setup, vg: number) {
  let lo = 0,
    hi = s.bplus;
  for (let i = 0; i < 50; i++) {
    const va = (lo + hi) / 2,
      il = (s.bplus - va) / (s.rl * 1e3);
    if (plate(r, va, vg, s.vg2) > il) hi = va;
    else lo = va;
  }
  const va = (lo + hi) / 2;
  return { va, ia: (s.bplus - va) / (s.rl * 1e3) };
}
/** Small-signal figures at an operating point, from the model: transconductance gm, plate resistance rp and mu. */
export function small(r: Run, va: number, vg: number, vg2: number) {
  const h = 0.05,
    gm = (plate(r, va, vg + h, vg2) - plate(r, va, vg - h, vg2)) / (2 * h),
    dv = Math.max(0.5, va * 0.005),
    g = (plate(r, va + dv, vg, vg2) - plate(r, va - dv, vg, vg2)) / (2 * dv),
    rp = g > 0 ? 1 / g : Infinity;
  return { gm, rp, mu: gm * rp };
}

// ---------- the window ----------
const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = (x: number, d = 3) =>
  !isFinite(x) ? '∞' : Math.abs(x) >= 1000 ? Math.round(x).toLocaleString() : +x.toPrecision(d) + '';
let open: { show: (n?: string) => void } | null = null;
/** Opens the Tube Lab, showing tube name if given. */
export async function tubeLab(name = '') {
  if (open) return open.show(name);
  const dialog = document.createElement('dialog');
  dialog.className = 'lib tlab';
  dialog.innerHTML = `<header><h2>Tube Lab</h2><div class="kind tabs" role="tablist"><button role="tab" class="on" data-mode="tubes">Tubes</button><button role="tab" data-mode="parts">Other parts</button><button role="tab" data-mode="docs">Documents</button><button role="tab" data-mode="design">Designer</button></div><input type="search" aria-label="Search tubes" placeholder="Search 12AX7, EL34, nixie, rectifier" spellcheck="false"><button class="ib" data-x aria-label="Close">${icon('x')}</button></header><div class="tl"><aside><div class="filt"></div><div class="count" role="status"></div><div class="list" role="listbox" aria-label="Tubes"></div><div class="dz" hidden></div></aside><section class="sheet" tabindex="-1"><p class="note">Loading the catalogue.</p></section></div>`;
  document.body.append(dialog);
  dialog.onkeydown = e => e.stopPropagation();
  dialog.onclose = () => {
    dialog.remove();
    open = null;
  };
  dialog.showModal();
  const { tubes, sources } = await catalogue();
  for (let i = tubes.length - 1; i >= 0; i--) if (tubes[i].job === 'mine') tubes.splice(i, 1);
  tubes.push(...saved().map(design => asTube(design)));
  const box = dialog.querySelector('input')!,
    list = dialog.querySelector<HTMLElement>('.list')!,
    sheet = dialog.querySelector<HTMLElement>('.sheet')!,
    count = dialog.querySelector<HTMLElement>('.count')!,
    filt = dialog.querySelector<HTMLElement>('.filt')!;
  const fam = (b: string) =>
    b.match(
      /^(Noval|Octal|Miniature|Subminiature|Nuvistor|Compactron|Novar|Magnoval|Rimlock|Loctal|Acorn|Lighthouse|Disk|Ceramic|Giant|Jumbo|4-pin|5-pin|6-pin|7-pin|Duodecal|Long leads|Special)/i,
    )?.[1] || (b ? 'Other' : 'Unknown');
  const opts = (k: string, label: string, vals: [string, string][]) =>
    `<label><span>${label}</span><select data-f="${k}"><option value="">All</option>${vals.map(([v, t]) => `<option value="${esc(v)}">${esc(t)} (${tubes.filter(tube => get(tube, k) === v).length})</option>`).join('')}</select></label>`;
  const get = (tube: Tube, k: string) =>
    k === 'job'
      ? tube.job
      : k === 'kind'
        ? tube.kind
        : k === 'grade'
          ? tube.grade
          : k === 'base'
            ? fam(tube.base)
            : k === 'curve'
              ? tube.models.length
                ? 'y'
                : 'n'
              : '';
  const used = (k: string) => [...new Set(tubes.map(tube => get(tube, k)))];
  const mkTubeFilt = () =>
    opts(
      'job',
      'Job',
      Object.entries(JOB).filter(([k]) => used('job').includes(k)),
    ) +
    opts(
      'kind',
      'Structure',
      Object.entries(KIND)
        .filter(([k]) => used('kind').includes(k))
        .sort((a, b) => a[1].localeCompare(b[1])),
    ) +
    opts(
      'grade',
      'Grade',
      Object.entries(GRADE).map(([k, v]) => [k, v[0]]),
    ) +
    opts(
      'base',
      'Base',
      used('base')
        .sort()
        .map(b => [b, b]),
    ) +
    opts('curve', 'Curves', [
      ['y', 'Has plate curves'],
      ['n', 'No curves yet'],
    ]);
  filt.innerHTML = mkTubeFilt();
  const f: Record<string, string> = {};
  let q = '',
    cur: Tube | null = null,
    mode = 'tubes',
    curP: Part | null = null;
  const docFilt = `<label><span>Subject</span><select data-f="topic"><option value="">All</option>${Object.entries(
    TOPICS,
  )
    .map(([k, v]) => `<option value="${k}">${esc(v)} (${DOCS.filter(x => x.topics.includes(k)).length})</option>`)
    .join(
      '',
    )}</select></label><label><span>Rights</span><select data-f="rights"><option value="">All</option><option value="free">Public domain</option><option value="linked">Under copyright</option><option value="mine">My documents</option></select></label><button class="tb wide add" data-add>${icon('file')}Add my own PDFs or scans</button>`;
  let mine: platform.MyDoc[] = [],
    curD: Doc | platform.MyDoc | null = null;
  const loadMine = async () => {
    mine = await platform.docsDB.all();
  };
  const drawDocs = () => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean),
      hit = (...x: any[]) => words.every(w => x.join(' ').toLowerCase().includes(w));
    const l =
        f.rights === 'mine'
          ? []
          : DOCS.filter(
              x =>
                (!f.topic || x.topics.includes(f.topic)) &&
                (!f.rights || (f.rights === 'free' ? x.rights !== 'linked' : x.rights === 'linked')) &&
                hit(x.t, x.by, x.about, x.yr),
            ),
      m = !f.rights || f.rights === 'mine' ? mine.filter(doc => hit(doc.name, doc.title, ...doc.tags)) : [];
    count.textContent = `${l.length + m.length} documents`;
    list.innerHTML =
      (m.length
        ? `<h4>My documents</h4>` +
          m
            .map(
              doc =>
                `<button role="option" data-my="${esc(doc.id)}" aria-selected="${doc === curD}"><b>${esc(doc.title || doc.name)}</b><span>${doc.tags.length ? esc(doc.tags.join(', ')) : 'On this device'}</span></button>`,
            )
            .join('') +
          (l.length ? '<h4>Library</h4>' : '')
        : '') +
      l
        .map(
          x =>
            `<button role="option" data-doc="${esc(x.url)}" aria-selected="${x === curD}"><b>${esc(x.t)}</b><span>${x.yr || 'Undated'} · ${x.rights === 'linked' ? 'linked' : 'public domain'}</span></button>`,
        )
        .join('');
  };
  const showDoc = (x: Doc) => {
    curD = x;
    sheet.innerHTML = `<div class="top"><div><h3 class="pn">${esc(x.t)}</h3><p class="kind">${esc(x.by)}${x.yr ? ', ' + x.yr : ''}</p></div><p class="badge ${x.rights === 'linked' ? 'c' : 'm'}">${esc(RIGHTS[x.rights])}</p></div><p class="about">${esc(x.about)}.</p><p class="kind">Subjects: ${x.topics.map(k => esc(TOPICS[k])).join(', ')}</p><button class="tb wide" data-visit-url="${esc(x.url)}">${icon('file')}Open it</button><p class="note">${platform.isDesktop ? 'It opens in a window of its own. If it downloads, it lands in My documents here, with its source noted.' : 'It opens in a new tab. Save the PDF, then add it here with “Add my own PDFs or scans” to keep it with your tubes.'} ${x.rights === 'linked' ? 'This one is still under copyright: it is for your own reading, and stays with its host.' : 'This one is public domain: it is yours to keep and share.'}</p><p class="note">Source: ${esc(new URL(x.url).hostname)}</p>`;
    sheet.scrollTop = 0;
    drawDocs();
  };
  const showMine = (doc: platform.MyDoc) => {
    curD = doc;
    const u = URL.createObjectURL(new Blob([doc.data], { type: doc.type }));
    sheet.innerHTML = `<div class="top"><div><h3 class="pn">${esc(doc.title || doc.name)}</h3><p class="kind">${esc(doc.name)}, added ${new Date(doc.at).toLocaleDateString()}${doc.url ? ` from ${esc(new URL(doc.url).hostname)}` : ''}</p></div></div><label class="tags"><span>Tag it with tubes, parts or circuits</span><input type="text" data-tags value="${esc(doc.tags.join(', '))}" placeholder="6L6GC, power supply, R-390"></label><div class="act"><a class="tb wide" href="${u}" target="_blank" rel="noopener">${icon('file')}Open in a new window</a><button class="tb wide" data-del>${icon('trash')}Remove from this device</button></div>${doc.type === 'application/pdf' ? `<iframe class="pdf" src="${u}" title="${esc(doc.name)}"></iframe>` : doc.type.startsWith('image/') ? `<img class="scan" src="${u}" alt="${esc(doc.name)}">` : ''}`;
    sheet.scrollTop = 0;
    drawDocs();
    sheet.querySelector<HTMLInputElement>('[data-tags]')!.onchange = async e => {
      doc.tags = (e.target as HTMLInputElement).value
        .split(',')
        .map(v => v.trim())
        .filter(Boolean);
      await platform.docsDB.put(doc);
      drawDocs();
    };
    sheet.querySelector<HTMLElement>('[data-del]')!.onclick = async () => {
      if (!confirm(`Remove ${doc.name} from this device? This can't be undone.`)) return;
      await platform.docsDB.del(doc.id);
      await loadMine();
      curD = null;
      drawDocs();
      sheet.innerHTML = '<p class="note">Removed.</p>';
    };
  };
  const addMine = async () => {
    const fs = await platform.openFiles();
    let n = 0;
    for (const x of fs) {
      if (!/\.(pdf|png|jpe?g|webp|gif|tiff?|djvu)$/i.test(x.name)) {
        toast(`${x.name} isn't a PDF or picture, so it was skipped.`, 'bad');
        continue;
      }
      const ext = x.name.split('.').pop()!.toLowerCase();
      await platform.docsDB.put({
        id: `${Date.now()}-${n}-${x.name}`,
        at: Date.now(),
        name: x.name,
        type:
          ext === 'pdf'
            ? 'application/pdf'
            : ext === 'djvu'
              ? 'image/vnd.djvu'
              : `image/${ext === 'jpg' ? 'jpeg' : ext === 'tif' ? 'tiff' : ext}`,
        tags: cur && mode === 'docs' ? [] : [],
        data: x.data,
      });
      n++;
    }
    if (n) {
      await loadMine();
      f.rights = 'mine';
      (filt.querySelector('[data-f="rights"]') as HTMLSelectElement).value = 'mine';
      drawDocs();
      showMine(mine[0]);
      toast(`Added ${n} document${n > 1 ? 's' : ''}. Tag them to find them from each tube.`);
    }
  };
  const partFilt = `<label><span>Kind</span><select data-f="cat"><option value="">All</option>${Object.entries(CATS)
    .map(([k, v]) => `<option value="${k}">${esc(v)} (${PARTS.filter(x => x.cat === k).length})</option>`)
    .join('')}</select></label>`;
  const drawParts = () => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean),
      l = PARTS.filter(
        x =>
          (!f.cat || x.cat === f.cat) &&
          words.every(w => [x.n, x.use, x.id, ...(x.aka || []), CATS[x.cat]].join(' ').toLowerCase().includes(w)),
      );
    count.textContent = `${l.length} of ${PARTS.length} parts`;
    list.innerHTML = l
      .map(
        x =>
          `<button role="option" data-p="${esc(x.n)}" aria-selected="${x === curP}"><b>${esc(x.n)}</b><span>${esc(CATS[x.cat])}</span></button>`,
      )
      .join('');
  };
  const showPart = (x: Part) => {
    curP = x;
    list
      .querySelectorAll('[aria-selected]')
      .forEach(b => b.setAttribute('aria-selected', String((b as HTMLElement).dataset.p === x.n)));
    const row = (k: string, v?: string) => (v ? `<tr><th>${k}</th><td>${esc(v)}</td></tr>` : '');
    sheet.innerHTML = `<div class="top"><div><h3 class="pn">${esc(x.n)}</h3><p class="kind">${esc(CATS[x.cat])}${x.era ? ' · ' + esc(x.era) : ''}</p>${x.aka?.length ? `<p class="aka">Also known as ${x.aka.map(esc).join(', ')}</p>` : ''}</div></div><p class="about">${esc(x.use)}.</p><table class="spec"><tbody>${x.spec.map(([k, v]) => row(k, v)).join('')}${row('Tolerance', x.tol)}${row('How to identify it', x.id)}${row('How it fails', x.fail)}${row('In the simulator', x.sim)}</tbody></table>${x.safe ? `<p class="safe"><b>Safety.</b> ${esc(x.safe)}.</p>` : ''}<p class="note">Figures are typical published values; individual makers differ.</p>${x.sim?.startsWith('Coil designer') || x.sim?.includes('coil designer') ? `<button class="tb wide" data-coil>${icon('coil')}Open the coil designer</button>` : ''}`;
    sheet.scrollTop = 0;
  };
  sheet.addEventListener('click', e => {
    if ((e.target as HTMLElement).closest('[data-coil]')) void import('./coils').then(m => m.coilLab());
  });
  dialog.querySelector<HTMLElement>('.tabs')!.onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-mode]');
    if (!b || b.dataset.mode === mode) return;
    mode = b.dataset.mode!;
    dialog.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
    const dz = dialog.querySelector<HTMLElement>('.dz')!,
      des = mode === 'design';
    dialog.querySelector('aside')!.classList.toggle('designing', des);
    dz.hidden = !des;
    box.hidden = des;
    if (des) {
      designer(
        dz,
        sheet,
        tube => {
          const i = tubes.findIndex(x => x.job === 'mine' && x.n === tube.n);
          if (i >= 0) tubes.splice(i, 1, tube);
          else tubes.push(tube);
        },
        (b as any).start,
      );
      (b as any).start = undefined;
      return;
    }
    for (const k in f) delete f[k];
    box.value = q = '';
    box.placeholder =
      mode === 'tubes'
        ? 'Search 12AX7, EL34, nixie, rectifier'
        : mode === 'parts'
          ? 'Search relay, mercury, neon, mica'
          : 'Search manuals, books, your files';
    filt.innerHTML = mode === 'tubes' ? mkTubeFilt() : mode === 'parts' ? partFilt : docFilt;
    if (mode === 'tubes') {
      draw();
      if (cur) show(cur);
    } else if (mode === 'parts') {
      drawParts();
      showPart(curP || PARTS[0]);
    } else {
      void loadMine().then(() => {
        drawDocs();
        showDoc(DOCS[0]);
      });
    }
  };
  const draw = () => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean),
      l = tubes.filter(
        tube =>
          Object.entries(f).every(([k, v]) => !v || get(tube, k) === v) &&
          words.every(w =>
            [tube.n, ...tube.aka, KIND[tube.kind], JOB[tube.job], tube.note, tube.base]
              .join(' ')
              .toLowerCase()
              .includes(w),
          ),
      );
    count.textContent = `${l.length} of ${tubes.length} tubes`;
    list.innerHTML = l
      .map(
        tube =>
          `<button role="option" data-t="${esc(tube.n)}" aria-selected="${tube === cur}"><b>${esc(tube.n)}</b><span>${esc(KIND[tube.kind] || tube.kind)}${tube.models.length ? ' · curves' : ''}</span><i class="g ${tube.grade}" title="${esc(GRADE[tube.grade]?.[0])}">${esc(GRADE[tube.grade]?.[0][0])}</i></button>`,
      )
      .join('');
  };
  filt.onchange = e => {
    const select = e.target as HTMLSelectElement;
    f[select.dataset.f!] = select.value;
    redraw();
  };
  box.oninput = () => {
    q = box.value.trim();
    redraw();
  };
  const redraw = () => (mode === 'tubes' ? draw() : mode === 'parts' ? drawParts() : drawDocs());
  list.onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-t],[data-p],[data-doc],[data-my]');
    if (b?.dataset.t) show(tubes.find(tube => tube.n === b.dataset.t)!);
    else if (b?.dataset.p) showPart(PARTS.find(x => x.n === b.dataset.p)!);
    else if (b?.dataset.doc) showDoc(DOCS.find(x => x.url === b.dataset.doc)!);
    else if (b?.dataset.my) showMine(mine.find(doc => doc.id === b.dataset.my)!);
  };
  filt.addEventListener('click', e => {
    if ((e.target as HTMLElement).closest('[data-add]')) void addMine();
  });
  sheet.addEventListener('click', e => {
    const ed = (e.target as HTMLElement).closest<HTMLElement>('[data-edit]');
    if (ed) {
      const tab = dialog.querySelector<HTMLElement>('[data-mode="design"]')!;
      (tab as any).start = saved().find(design => design.name === ed.dataset.edit);
      tab.click();
      return;
    }
  });
  sheet.addEventListener('click', e => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-visit],[data-visit-url]');
    if (!a) return;
    e.preventDefault();
    platform.visit(a.dataset.visitUrl || (a as HTMLAnchorElement).href);
  });
  dialog.querySelector<HTMLElement>('[data-x]')!.onclick = () => dialog.close();
  const show = (tube: Tube) => {
    cur = tube;
    void import('./books').then(m => m.fillPages(sheet));
    list
      .querySelectorAll('[aria-selected]')
      .forEach(b => b.setAttribute('aria-selected', String((b as HTMLElement).dataset.t === tube.n)));
    sheet.innerHTML = specs(tube, sources);
    sheet.scrollTop = 0;
    void platform.docsDB.all().then(all => {
      const el = sheet.querySelector<HTMLElement>('[data-mine]');
      if (!el) return;
      const names = el.dataset.mine!.split('|').map(norm),
        hits = all.filter(doc => doc.tags.some(g => names.includes(norm(g))));
      el.innerHTML = hits
        .map(
          doc =>
            ` · <a href="${URL.createObjectURL(new Blob([doc.data], { type: doc.type }))}" target="_blank" rel="noopener">${esc(doc.title || doc.name)}</a>`,
        )
        .join('');
    });
    if (tube.models.length) lab(tube, sheet.querySelector('.bench')!);
  };
  open = {
    show: n => {
      const tube = tubes.find(tube => norm(tube.n) === norm(n || '') || tube.aka.some(a => norm(a) === norm(n || '')));
      if (tube) show(tube);
    },
  };
  draw();
  show(tubes.find(tube => norm(tube.n) === norm(name)) || tubes.find(tube => tube.n === '12AX7')!);
}
function specs(tube: Tube, sources: { id: string; what: string; url: string }[]): string {
  const row = (k: string, v: any) =>
      v === '' || v == null || v === 0 ? '' : `<tr><th>${k}</th><td>${esc(v)}</td></tr>`,
    g = GRADE[tube.grade];
  return `<div class="top"><div><h3>${esc(tube.n)}</h3><p class="kind">${esc(KIND[tube.kind] || tube.kind)} · ${esc(JOB[tube.job])}</p>${tube.aka.length ? `<p class="aka">Also sold as ${tube.aka.map(esc).join(', ')}</p>` : ''}</div><p class="badge ${tube.grade}" title="${esc(g?.[1])}">${esc(g?.[0])}</p></div>
  ${tube.note ? `<p class="about">${esc(tube.note)}.</p>` : ''}${tube.job === 'mine' ? `<button class="tb wide" data-edit="${esc(tube.n)}">${icon('tube')}Open in the designer</button>` : ''}<table class="spec"><tbody>${row('Base', tube.base)}${row('Heater', tube.heat && tube.heat !== 'none' ? tube.heat.replace(/([\d.]+)\/([\d.]+)/g, '$1 V at $2 A') : tube.heat === 'none' ? 'None (cold cathode)' : '')}${row(/PIV|strike/.test(tube.va) ? 'Plate voltage' : 'Max plate voltage', tube.va ? tube.va + (/\d$/.test(tube.va) ? ' V' : '') : '')}${row('Max plate dissipation', tube.pa ? tube.pa + ' W' : '')}${row('Amplification factor μ', tube.mu)}${row('Transconductance gm', tube.gm ? tube.gm + ' mA/V' : '')}${row('Plate resistance rp', tube.rp ? tube.rp + ' kΩ' : '')}</tbody></table>
  <p class="note">Ratings are typical published figures. Check the maker's sheet before running a tube near a limit.</p><p class="links"><a href="https://radiomuseum.org/tubes/tube_${esc(tube.n.toLowerCase().replace(/[^a-z0-9-]/g, ''))}.html" data-visit>Datasheets and equivalents on Radiomuseum</a><span data-mine="${esc([tube.n, ...tube.aka].join('|'))}"></span></p><div class="bookpages" data-bp="${esc([tube.n, ...tube.aka].join('|'))}"></div>
  ${
    tube.models.length
      ? `<div class="bench"></div><p class="note">Curves come from a published model: ${tube.models
          .map(m => {
            const s = sources.find(x => x.id === m.lib);
            return s ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.what)}</a>` : esc(m.lib);
          })
          .filter((v, i, a) => a.indexOf(v) === i)
          .join(', ')}. A model follows a real tube closely inside its fitted range, and less so outside it.</p>`
      : `<p class="nocurve">No published model for this tube yet, so there are no curves. Its spec sheet is above.</p>`
  }`;
}
/** The curve tracer and load line. */
export function lab(tube: Tube, el: HTMLElement) {
  let mi = 0,
    m = tube.models[0],
    r = (m as any).run ?? runner(m),
    s = defaults(tube, m, r),
    co = cutoff(r, s);
  const W = 640,
    H = 420,
    L = 54,
    B = 40,
    T = 14,
    R = 16,
    field = (k: keyof Setup, label: string, unit: string, step: number, min: number, max: number, hide = false) =>
      hide
        ? ''
        : `<label><span>${label}</span><input type="number" data-k="${k}" step="${step}" min="${min}" max="${max}" value="${s[k]}"><i>${unit}</i></label>`;
  const render = () => {
    const p = pentode(m),
      pa = parseFloat(tube.pa) || 0,
      vmax = s.vmax;
    co = cutoff(r, s);
    const steps = Math.max(5, Math.min(10, Math.round(-co / nice(-co / 8)))),
      dg = nice(-co / steps),
      grids: number[] = [];
    for (let g = 0; g >= co - 1e-9 && grids.length < 14; g -= dg) grids.push(+g.toFixed(3));
    const curves = grids.map(g => {
      const pts: [number, number][] = [];
      for (let i = 0; i <= 120; i++) {
        const va = (vmax * i) / 120;
        pts.push([va, plate(r, va, g, s.vg2) * 1e3]);
      }
      return { g, pts };
    });
    const imax = nice(
      Math.max(
        1e-3,
        ...curves
          .flatMap(c => c.pts.map(p => p[1]))
          .filter(v => v < 1e4)
          .sort((a, b) => b - a)
          .slice(0, 1)
          .map(v => Math.min(v, (s.bplus / (s.rl * 1e3)) * 1e3 * 2.2 + 0.5)),
      ),
    );
    const X = (v: number) => L + (v / vmax) * (W - L - R),
      Y = (i: number) => H - B - (Math.min(i, imax * 1.05) / imax) * (H - B - T),
      path = (pts: [number, number][]) => 'M' + pts.map(([v, i]) => `${X(v).toFixed(1)},${Y(i).toFixed(1)}`).join('L');
    const qp = qpoint(r, s, s.vg),
      sm = small(r, qp.va, s.vg, s.vg2),
      lo = qpoint(r, s, Math.min(0, s.vg + Math.abs(s.vg))),
      hi = qpoint(r, s, s.vg - Math.abs(s.vg)),
      up = qp.va - lo.va,
      down = hi.va - qp.va,
      hd2 = up + down > 0 ? (Math.abs(down - up) / (2 * (up + down))) * 100 : 0;
    const rl = s.rl * 1e3,
      rk = s.rk * 1e3,
      gain = (sm.mu * rl) / (rl + sm.rp + (sm.mu + 1) * rk),
      pq = qp.va * qp.ia,
      over = pa && pq > pa;
    const xt = nice(vmax / 8),
      xs: number[] = [];
    for (let v = 0; v <= vmax + 1e-6; v += xt) xs.push(v);
    const yt = nice(imax / 6),
      ys: number[] = [];
    for (let i = 0; i <= imax + 1e-9; i += yt) ys.push(+i.toFixed(6));
    const hyper: [number, number][] = [];
    if (pa)
      for (let i = 1; i <= 120; i++) {
        const va = (vmax * i) / 120,
          ia = (pa / va) * 1e3;
        if (ia <= imax * 1.05) hyper.push([va, ia]);
      }
    el.innerHTML = `<div class="ctl">${tube.models.length > 1 ? `<label class="w"><span>Model</span><select data-model>${tube.models.map((x, i) => `<option value="${i}"${i === mi ? ' selected' : ''}>${esc(x.name)}, ${esc(x.lib)}</option>`).join('')}</select></label>` : ''}${field('bplus', 'Supply B+', 'V', 5, 1, 2000)}${field('rl', 'Plate load', 'kΩ', 0.5, 0.1, 10000)}${field('vg', 'Grid bias', 'V', 0.1, -500, 0)}${field('vg2', 'Screen', 'V', 5, 0, 1000, !p)}${field('rk', 'Unbypassed cathode R', 'kΩ', 0.1, 0, 1000)}${field('vmax', 'Chart to', 'V', 25, 20, 3000)}</div>
    <svg viewBox="0 0 ${W} ${H}" class="curves" role="img" aria-label="Plate curves of ${esc(tube.n)}"><g class="ax">${xs.map(v => `<line x1="${X(v)}" x2="${X(v)}" y1="${T}" y2="${H - B}"/><text x="${X(v)}" y="${H - B + 16}" text-anchor="middle">${fmt(v)}</text>`).join('')}${ys.map(i => `<line x1="${L}" x2="${W - R}" y1="${Y(i)}" y2="${Y(i)}"/><text x="${L - 6}" y="${Y(i) + 4}" text-anchor="end">${fmt(i)}</text>`).join('')}<text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle" class="t">Plate voltage, V</text><text x="14" y="${(T + H - B) / 2}" text-anchor="middle" transform="rotate(-90 14 ${(T + H - B) / 2})" class="t">Plate current, mA</text></g>
    ${hyper.length ? `<path class="pa" d="${path(hyper)}"/><text class="pal" x="${X(hyper[Math.floor(hyper.length * 0.7)][0]) + 4}" y="${Y(hyper[Math.floor(hyper.length * 0.7)][1]) - 4}">${pa} W limit</text>` : ''}
    ${curves.map(c => `<path class="c" d="${path(c.pts)}"/><text class="cl" x="${X(c.pts[c.pts.length - 1][0]) - 2}" y="${Math.max(T + 10, Y(c.pts[c.pts.length - 1][1]) - 3)}" text-anchor="end">${fmt(c.g)} V</text>`).join('')}
    <line class="ll" x1="${X(s.bplus)}" y1="${Y(0)}" x2="${X(0)}" y2="${Y((s.bplus / rl) * 1e3)}"/><line class="sw" x1="${X(lo.va)}" y1="${Y(lo.ia * 1e3)}" x2="${X(hi.va)}" y2="${Y(hi.ia * 1e3)}"/><circle class="q${over ? ' hot' : ''}" cx="${X(qp.va)}" cy="${Y(qp.ia * 1e3)}" r="6"/></svg>
    <div class="maths"><div><b>Operating point</b><p>Va = ${fmt(qp.va)} V, Ia = ${fmt(qp.ia * 1e3)} mA</p><p class="${over ? 'bad' : ''}">Plate dissipation P = Va × Ia = ${fmt(pq)} W${pa ? ` of ${pa} W${over ? '. Too hot' : ''}` : ''}</p></div>
    <div><b>At this point</b><p>gm = ∂Ia/∂Vg = ${fmt(sm.gm * 1e3)} mA/V</p><p>rp = ∂Va/∂Ia = ${fmt(sm.rp / 1e3)} kΩ</p><p>μ = gm × rp = ${fmt(sm.mu)}</p></div>
    <div><b>Voltage gain</b><p>A = μ RL / (RL + rp${s.rk ? ' + (μ + 1) Rk' : ''})</p><p>= ${fmt(sm.mu)} × ${fmt(s.rl)}k / (${fmt(s.rl)}k + ${fmt(sm.rp / 1e3)}k${s.rk ? ` + ${fmt(sm.mu + 1)} × ${fmt(s.rk)}k` : ''}) = <b>${fmt(gain)}</b> (${fmt(20 * Math.log10(Math.max(gain, 1e-9)))} dB)</p></div>
    <div><b>Swing for ±${fmt(Math.abs(s.vg))} V on the grid</b><p>Up ${fmt(up)} V, down ${fmt(down)} V</p><p>Second harmonic ≈ (down − up) / 2(up + down) = ${fmt(hd2, 2)} %</p></div></div>
    <div class="tlact"><button class="tb wide" data-csv>${icon('file')}Save curves as CSV</button></div>`;
    el.querySelector<HTMLElement>('[data-csv]')!.onclick = () => {
      const head = 'Va,' + curves.map(c => `Ia mA at Vg ${c.g}`).join(','),
        rows = curves[0].pts.map((_, i) =>
          [curves[0].pts[i][0].toFixed(2), ...curves.map(c => c.pts[i][1].toFixed(5))].join(','),
        );
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([head + '\n' + rows.join('\n')], { type: 'text/csv' }));
      a.download = `${tube.n} plate curves${p ? `, screen ${s.vg2} V` : ''}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    };
  };
  el.onchange = e => {
    const input = e.target as HTMLInputElement;
    if (input.dataset.model !== undefined) {
      mi = +input.value;
      m = tube.models[mi];
      r = (m as any).run ?? runner(m);
      s = defaults(tube, m, r);
    } else if (input.dataset.k) {
      const v = +input.value;
      if (isFinite(v))
        (s as any)[input.dataset.k] = input.dataset.k === 'vg' ? Math.min(0, v) : Math.max(+input.min, v);
    }
    render();
  };
  // click on the chart to move the operating point along the load line
  el.onclick = e => {
    const svg = (e.target as Element).closest('svg.curves');
    if (!svg) return;
    const b = svg.getBoundingClientRect(),
      x = ((e.clientX - b.left) / b.width) * 640,
      va = Math.max(0, Math.min(s.bplus, ((x - 54) / (640 - 70)) * s.vmax)),
      ia = (s.bplus - va) / (s.rl * 1e3);
    let lo = cutoff(r, s) * 1.5 - 5,
      hi = 0;
    for (let k = 0; k < 40; k++) {
      const g = (lo + hi) / 2;
      if (plate(r, va, g, s.vg2) > ia) hi = g;
      else lo = g;
    }
    s.vg = Math.round(hi * 100) / 100;
    render();
  };
  render();
}
commands.tubes = (n?: string) => void tubeLab(n);
