// Ask about components: plain questions answered from FurForm's own tube, CRT and parts data. Fully offline: nothing leaves the app.
import { RAW } from './tubedata';
import { PARTS, CATS, type Part } from './partsdata';
import { KIND as TKIND, JOB, GRADE } from './tubelab';
import { KIND, bands, parseVal, type CPart } from '../shared/circuit';
import { crtSpec, CRT } from './circuit3d/crt';
import { sockPin, baseOf, twin } from './circuit3d/catalog';
import { circuitStore } from './cstore';

/** An answer from the question box: whether it found one, a title, the text and where it came from. */
export interface Answer {
  ok: boolean;
  title?: string;
  text: string[];
  rows?: [string, string][];
  next?: string[];
}
interface Tube {
  n: string;
  aka: string[];
  st: string;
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
}
const norm = (s: string) => s.toUpperCase().replace(/[\s\-–/]/g, '');
let tubes: Tube[] | null = null;
const byName = new Map<string, Tube>();
function load() {
  if (tubes) return tubes;
  tubes = [];
  for (const l of RAW.trim().split('\n')) {
    const f = l.split('|');
    if (f.length < 6 || !f[0].trim()) continue;
    const [mu, gm, rp] = (f[9] ?? '').split(',').map(x => +x || undefined);
    const t: Tube = {
      n: f[0].trim(),
      aka: f[1]
        ? f[1]
            .split(',')
            .map(s => s.trim())
            .filter(Boolean)
        : [],
      st: f[2],
      job: f[3],
      grade: f[4],
      base: f[5],
      heat: f[6] ?? '',
      va: f[7] ?? '',
      pa: f[8] && f[8] !== '0' ? f[8] : '',
      mu,
      gm,
      rp,
      note: f[10] ?? '',
    };
    if (byName.has(norm(t.n))) continue;
    tubes.push(t);
    for (const k of [t.n, ...t.aka]) if (!byName.has(norm(k))) byName.set(norm(k), t);
  }
  return tubes;
}
/** Tube names in a question: words with a digit, matched exactly, then without a trailing letter suffix. */
function findTubes(q: string): Tube[] {
  load();
  const out: Tube[] = [];
  const words = q.match(/[A-Za-z0-9][A-Za-z0-9\-/]*[A-Za-z0-9]/g) ?? [];
  for (let i = 0; i < words.length; i++) {
    for (const w of [words[i] + (words[i + 1] ?? ''), words[i]]) {
      if (!/\d/.test(w)) continue;
      let t = byName.get(norm(w));
      for (let cut = 1; !t && cut <= 3 && norm(w).length - cut >= 3; cut++) t = byName.get(norm(w).slice(0, -cut));
      if (t && !out.includes(t)) {
        out.push(t);
        break;
      }
    }
  }
  return out;
}
function findCrt(q: string) {
  const n = norm(q);
  return (
    Object.keys(CRT)
      .filter(k => /\d/.test(k) && k.length <= 8)
      .find(k => new RegExp(`(^|[^A-Z0-9])${norm(k)}([^A-Z0-9]|$)`).test(n.replace(/([A-Z0-9]+)/g, ' $1 '))) ??
    q.match(/\b\d{1,2}[A-Z]{1,3}P\d{1,2}\b/i)?.[0]
  );
}
const STOP = new Set([
  'what',
  'which',
  'does',
  'that',
  'with',
  'from',
  'this',
  'tell',
  'about',
  'type',
  'tube',
  'tubes',
  'valve',
  'used',
  'have',
  'there',
  'when',
  'where',
  'into',
  'than',
  'more',
  'some',
  'they',
  'them',
  'work',
  'works',
  'good',
]);
function findPart(q: string): Part | null {
  const words =
    q
      .toLowerCase()
      .match(/[a-z]{4,}/g)
      ?.filter(w => !STOP.has(w)) ?? [];
  let best: Part | null = null,
    bs = 0;
  for (const p of PARTS) {
    const name = (p.n + ' ' + (p.aka ?? []).join(' ')).toLowerCase();
    let s = 0;
    for (const w of words) if (name.includes(w.replace(/s$/, ''))) s += w.length > 6 ? 2 : 1;
    s = s / Math.max(2, name.split(/\s+/).length) + s * 0.01;
    if (s > bs) {
      bs = s;
      best = p;
    }
  }
  return bs >= 0.5 ? best : null;
}
function findKind(q: string) {
  const l = q.toLowerCase();
  return Object.entries(KIND)
    .sort((a, b) => b[1].name.length - a[1].name.length)
    .find(
      ([, k]) =>
        l.includes(k.name.toLowerCase()) ||
        (l.includes(k.name.toLowerCase().split(' ')[0] + ' ') && k.name.split(' ').length === 1),
    )?.[0];
}

// ---------- words ----------
const GLOSS: [RegExp, string, string][] = [
  [
    /\bmu\b|amplification factor|μ/i,
    'Amplification factor (μ)',
    'How much more the grid moves the plate current than the plate voltage does. A 12AX7 has μ of about 100, a 12AU7 about 17. Stage gain can approach μ but never exceeds it.',
  ],
  [
    /transconductance|\bgm\b|mutual conductance/i,
    'Transconductance (gm)',
    'How many milliamps of plate current change for each volt on the grid, in mA/V (millimhos). Higher gm means more gain into a low load and better high-frequency drive.',
  ],
  [
    /plate resistance|\brp\b|\bra\b|internal resistance/i,
    'Plate resistance (rp)',
    "The tube's own AC resistance seen from the plate: how much the plate voltage must change to move the current by one unit. μ = gm × rp ties the three together.",
  ],
  [
    /\bb\+|b plus|high tension|\bht\b/i,
    'B+',
    'The positive high-voltage supply that feeds the plates, often 150 to 450 V in audio gear. It can stay charged in filter capacitors after switch-off.',
  ],
  [
    /grid leak/i,
    'Grid leak',
    'A high-value resistor (often 470k to 1M) from grid to ground or bias, giving the grid a DC path. Without it, charge builds up on the grid and the tube can cut off or run away.',
  ],
  [
    /grid stopper/i,
    'Grid stopper',
    'A small resistor (1k to 68k) in series with the grid, right at the socket, to stop parasitic oscillation and RF getting in.',
  ],
  [
    /cathode bypass|bypass cap/i,
    'Cathode bypass capacitor',
    'A capacitor across the cathode resistor. It removes the AC feedback the resistor causes, raising gain. Its value sets the low-frequency corner: f ≈ 1 / (2π · Rk′ · C), with Rk′ the resistance seen at the cathode.',
  ],
  [
    /cathode bias|self.?bias|auto.?bias/i,
    'Cathode bias',
    'A resistor in the cathode lead lifts the cathode above ground, so the grid sits negative relative to it. Rk = bias voltage ÷ cathode current.',
  ],
  [
    /fixed bias/i,
    'Fixed bias',
    'A separate negative supply sets the grid voltage. More power from output tubes than cathode bias, but each tube needs setting and a failed bias supply can destroy them.',
  ],
  [
    /load line/i,
    'Load line',
    'A straight line across the plate curves showing every combination of plate voltage and current the load allows. The operating point sits on it; the signal swings along it.',
  ],
  [
    /screen grid|\bg2\b/i,
    'Screen grid',
    'The second grid in tetrodes and pentodes, held at a fixed positive voltage. It shields the control grid from the plate, raising gain and cutting Miller capacitance.',
  ],
  [
    /suppressor|\bg3\b/i,
    'Suppressor grid',
    "The third grid in a pentode, usually tied to the cathode. It turns back secondary electrons knocked off the plate so they don't reach the screen.",
  ],
  [
    /beam tetrode|beam power/i,
    'Beam power tube',
    "A tetrode whose aligned grids and beam-forming plates focus the electrons in sheets, doing a suppressor's job without a third grid (6L6, 6V6, KT88).",
  ],
  [
    /getter/i,
    'Getter',
    'A reactive metal, usually barium, flashed inside the bulb after sealing to soak up leftover gas. The silver patch on the glass; if it turns white, air has got in.',
  ],
  [
    /thoriated/i,
    'Thoriated tungsten',
    'Tungsten with a little thorium oxide; a thorium layer on the surface emits far better than bare tungsten. Used in transmitting tubes (811A, 845). Mildly radioactive.',
  ],
  [
    /oxide cathode|indirectly heated|heater\b/i,
    'Oxide cathode and heater',
    'Most small tubes have a nickel sleeve coated with barium and strontium oxides, heated by a separate insulated heater. It emits well at a dull red heat, about 1050 K.',
  ],
  [
    /directly heated|filament/i,
    'Directly heated filament',
    'The filament is itself the cathode (2A3, 300B, 845, battery tubes). Fast warm-up; AC on the filament can add hum.',
  ],
  [
    /\bpiv\b|peak inverse/i,
    'Peak inverse voltage (PIV)',
    'The highest reverse voltage a rectifier can block. In a full-wave centre-tap supply each rectifier sees about twice the peak of half the winding.',
  ],
  [
    /ripple/i,
    'Ripple',
    'What is left of the AC on a rectified supply. Bigger filter capacitors, chokes and higher load resistance reduce it.',
  ],
  [
    /choke input|capacitor input/i,
    'Choke-input and capacitor-input filters',
    'Capacitor input gives a higher voltage (near the peak) but heavier rectifier current pulses. Choke input gives about 0.9 × RMS with better regulation, if the choke is above its critical value.',
  ],
  [
    /miller/i,
    'Miller effect',
    'The grid-to-plate capacitance looks multiplied by (1 + gain) at the input, which rolls off highs in high-gain triode stages.',
  ],
  [
    /phase inverter|splitter/i,
    'Phase inverter',
    'Makes two opposite-phase signals to drive a push-pull output: cathodyne (split load), long-tailed pair, or paraphase.',
  ],
  [
    /push.?pull/i,
    'Push-pull',
    'Two output tubes take turns on opposite halves of the wave into a centre-tapped transformer. Even harmonics and hum cancel; more power than single-ended.',
  ],
  [
    /single.?ended/i,
    'Single-ended',
    'One output tube (or several in parallel) conducting all the time in class A, into a gapped transformer. Simple and low-power.',
  ],
  [/class a\b/i, 'Class A', 'The tube conducts over the whole cycle. Lowest distortion, lowest efficiency.'],
  [
    /class ab|class b\b/i,
    'Class AB and B',
    'Push-pull tubes that each stop conducting for part of the cycle. More power and efficiency than class A.',
  ],
  [
    /class c\b/i,
    'Class C',
    'The tube conducts for less than half the cycle, and a tuned tank restores the sine wave. Very efficient; for RF only.',
  ],
  [
    /neutrali[sz]/i,
    'Neutralisation',
    "Feeding back a little out-of-phase signal to cancel the grid-to-plate capacitance, so a triode RF amplifier doesn't oscillate.",
  ],
  [
    /tank circuit|pi.?network/i,
    'Tank circuit',
    "The tuned LC circuit at an RF amplifier's plate. A pi network also matches the tube's high impedance down to the antenna or load.",
  ],
  [
    /aquadag/i,
    'Aquadag',
    'Graphite coating on a CRT funnel. Inside it carries the anode voltage; outside, grounded, it forms the HV filter capacitor.',
  ],
  [
    /yoke|deflection/i,
    'Deflection yoke',
    'Coils around a CRT neck whose magnetic field steers the beam: one pair horizontal, one vertical. Electrostatic tubes use plates inside the neck instead.',
  ],
  [
    /ion trap/i,
    'Ion trap',
    "A small magnet on early CRT necks that bends the electron beam back on course after a kink in the gun, so heavy ions miss the screen and don't burn a brown spot in it.",
  ],
  [
    /phosphor|\bp4\b|\bp22\b|\bp1\b|\bp7\b/i,
    'Phosphor codes',
    'P1 green (scopes), P4 white (black-and-white TV), P7 blue flash with long yellow afterglow (radar), P22 colour TV triads, P31 green, brighter than P1.',
  ],
  [
    /thyratron/i,
    'Thyratron',
    "A gas-filled tube whose grid can start conduction but can't stop it; the plate voltage must drop to zero first. Used for switching and pulse work.",
  ],
  [
    /nixie/i,
    'Nixie tube',
    'A neon-filled tube with digit-shaped cathodes; the one with voltage on it glows. Needs about 170 V to strike, with a series resistor.',
  ],
  [
    /magic eye|tuning eye/i,
    'Tuning eye',
    'A small triode with a fluorescent target that shows signal strength as a glowing shape (6E5, EM84).',
  ],
];
// ---------- helpers ----------
const COL = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'grey', 'white'],
  HEX: Record<string, string> = {
    '#111111': 'black',
    '#7a4a1e': 'brown',
    '#d42a1e': 'red',
    '#f07a10': 'orange',
    '#f2d21b': 'yellow',
    '#2a9a3a': 'green',
    '#2350c8': 'blue',
    '#8a3ad0': 'violet',
    '#8d8d8d': 'grey',
    '#f4f4f4': 'white',
    '#c9a227': 'gold',
    '#c0c0c0': 'silver',
  };
const ohms = (v: number) =>
  v >= 1e6
    ? `${+(v / 1e6).toPrecision(3)} MΩ`
    : v >= 1e3
      ? `${+(v / 1e3).toPrecision(3)} kΩ`
      : `${+v.toPrecision(3)} Ω`;
const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];
const e12 = (v: number) => {
  const d = 10 ** Math.floor(Math.log10(v));
  const n = E12.find(x => (x * d) / 10 >= v);
  return n ? (n * d) / 10 : (100 * d) / 10;
};
function tubeRows(t: Tube): [string, string][] {
  const r: [string, string][] = [
    ['Type', `${TKIND[t.st] ?? t.st} · ${JOB[t.job] ?? t.job}`],
    ['Grade', GRADE[t.grade]?.[0] ?? t.grade],
  ];
  if (t.base) r.push(['Base', t.base]);
  if (t.heat && t.heat !== 'none')
    r.push(['Heater or filament', `${t.heat.replace(/\//g, ' V at ').replace(/ or /, ' A, or ')} A`]);
  if (t.va)
    r.push([
      /PIV/.test(t.va) ? 'Peak inverse voltage' : 'Max plate voltage',
      /PIV/.test(t.va) ? t.va.replace(' PIV', ' V') : `${t.va} V`,
    ]);
  if (t.pa) r.push(['Max plate dissipation', `${t.pa} W`]);
  if (t.mu) r.push(['Amplification factor μ', String(t.mu)]);
  if (t.gm) r.push(['Transconductance gm', `${t.gm} mA/V`]);
  if (t.rp) r.push(['Plate resistance rp', `${t.rp} kΩ`]);
  if (t.aka.length) r.push(['Also sold as', t.aka.join(', ')]);
  return r;
}
function subs(t: Tube) {
  load();
  const same = tubes!.filter(
    x =>
      x !== t &&
      x.st === t.st &&
      x.base.split(' ')[0] === t.base.split(' ')[0] &&
      (!t.mu || !x.mu || Math.abs(Math.log(x.mu / t.mu)) < 0.25) &&
      (!t.pa || !x.pa || Math.abs(Math.log(+x.pa / +t.pa)) < 0.35) &&
      (x.job === t.job || (t.job === 'pre' && x.job === 'rf')),
  );
  return same.slice(0, 8);
}
function pinout(t: Tube): Answer {
  const part = {
    id: 'q',
    kind: /^(T|TT|NUV)$/.test(t.st)
      ? 'triode'
      : /^(P|BT)$/.test(t.st)
        ? 'pentode'
        : /^(D|DD)$/.test(t.st)
          ? 'tdiode'
          : '',
    ref: 'V',
    value: t.n,
    x: 0,
    y: 0,
    r: 0,
    p3: [0, 0, 0],
    r3: 0,
  } as CPart;
  if (!part.kind)
    return {
      ok: true,
      title: `${t.n} pins`,
      text: [
        `FurForm doesn't have a pin map for ${TKIND[t.st]?.toLowerCase() ?? 'this kind of tube'} yet. Its base is ${t.base || 'not recorded'}.`,
        "Check the basing diagram on its datasheet (Radiomuseum or Frank's data sheets).",
      ],
    };
  const b = baseOf(part),
    rows: [string, string][] = [],
    units = part.kind === 'triode' && twin(part) ? ['A', 'B'] : [undefined];
  for (const u of units)
    for (const [pin, name] of Object.entries(
      part.kind === 'pentode'
        ? { a: 'plate', g2: 'screen grid', g1: 'control grid', k: 'cathode' }
        : part.kind === 'tdiode'
          ? { a: 'plate', k: 'cathode or filament' }
          : { a: 'plate', g: 'grid', k: 'cathode' },
    ))
      rows.push([`${u ? `Section ${u} ` : ''}${name}`, `pin ${sockPin({ ...part, unit: u }, pin)}`]);
  return {
    ok: true,
    title: `${t.n} pins`,
    text: [
      `${t.base || ({ noval: 'Noval 9-pin', octal: 'Octal 8-pin', b7: 'Miniature 7-pin', ux4: '4-pin' } as Record<string, string>)[b]} socket, counted clockwise looking at the bottom. Heater pins aren't in FurForm's map: check the datasheet.`,
    ],
    rows,
    next: [`Substitutes for ${t.n}`, `What is ${t.n}?`],
  };
}
function selected(): CPart | undefined {
  const s = circuitStore.sel;
  return s?.t === 'part' ? circuitStore.c.parts.find(part => part.id === s.id) : undefined;
}
function partAnswer(p: Part): Answer {
  const rows: [string, string][] = [...p.spec];
  if (p.tol) rows.push(['Tolerance', p.tol]);
  if (p.id) rows.push(['How to identify it', p.id]);
  if (p.fail) rows.push(['How it fails', p.fail]);
  if (p.era) rows.push(['Era', p.era]);
  return {
    ok: true,
    title: p.n,
    text: [p.use, ...(p.safe ? [`Safety: ${p.safe}`] : [])],
    rows,
    next: [`Other ${CATS[p.cat]?.toLowerCase() ?? 'parts'}`],
  };
}

/** Answers a plain question from FurForm's own data. */
export function answer(qRaw: string): Answer {
  const q = qRaw.trim(),
    l = q.toLowerCase();
  if (!q) return { ok: false, text: [] };
  const sel = /\b(this|selected|the part|it)\b/.test(l) ? selected() : undefined,
    tl = findTubes(sel && /triode|pentode|tdiode/.test(sel.kind) ? `${q} ${sel.value}` : q);
  // resistor colour bands, either way
  const cols = l.match(/\b(black|brown|red|orange|yellow|green|blue|violet|purple|gr[ae]y|white)\b/g);
  if (cols && cols.length >= 3) {
    const d = cols.map(c => COL.indexOf(c.replace('purple', 'violet').replace('gray', 'grey')));
    const v = (d[0] * 10 + d[1]) * 10 ** d[2],
      tol = /gold/.test(l) ? '±5%' : /silver/.test(l) ? '±10%' : /none|no band/.test(l) ? '±20%' : '';
    return {
      ok: true,
      title: `${cols.slice(0, 3).join(', ')}`,
      text: [
        `That reads ${ohms(v)}${tol ? `, ${tol}` : ''}: first two bands are digits (${d[0]}, ${d[1]}), the third multiplies by ${10 ** d[2]}.`,
      ],
    };
  }
  if (/colou?r|bands?/.test(l)) {
    const match = q.match(/(\d+(?:[.,]\d+)?\s*[kKmM]?\d*)\s*(?:Ω|ohms?|r\b)?/);
    const v = match ? parseVal(match[1].replace(/\s/g, '').replace(/^(\d+)([kKmM])$/, '$1$2')) : NaN;
    if (v > 0) {
      const b = bands(v).map(x => HEX[x] ?? x);
      return {
        ok: true,
        title: `Colour code for ${ohms(v)}`,
        text: [`${b.slice(0, 3).join(', ')}, then gold for ±5%.`],
      };
    }
  }
  // series resistors for LEDs, neon lamps and nixies
  const V = +(q.match(/(\d+(?:\.\d+)?)\s*v(?:olts?)?\b/i)?.[1] ?? NaN),
    mA = +(q.match(/(\d+(?:\.\d+)?)\s*ma\b/i)?.[1] ?? NaN);
  if (/resistor|series|ballast|how many ohms/.test(l) && /led|neon|ne-?2|nixie/.test(l) && V > 0) {
    const neon = /neon|ne-?2/.test(l),
      nix = /nixie/.test(l),
      vf = nix ? 145 : neon ? 60 : /blue|white/.test(l) ? 3.1 : /green/.test(l) ? 2.2 : 2.0,
      i = (mA > 0 ? mA : nix ? 2 : neon ? 0.5 : 10) / 1000;
    if (V <= vf)
      return {
        ok: true,
        title: 'Not enough voltage',
        text: [`${V} V won't light it: it needs more than about ${vf} V across it.`],
      };
    const r = (V - vf) / i,
      p = i * i * r;
    return {
      ok: true,
      title: `Series resistor for ${nix ? 'a nixie' : neon ? 'a neon lamp' : 'an LED'} on ${V} V`,
      text: [
        `(${V} − ${vf}) V ÷ ${+(i * 1000).toPrecision(3)} mA = ${ohms(r)}. Use the next standard value up, ${ohms(e12(r))}, rated at least ${p < 0.2 ? '1/4' : p < 0.4 ? '1/2' : p < 0.8 ? '1' : Math.ceil(p * 2)} W (it burns ${+(p * 1000).toPrecision(3)} mW).`,
        neon ? 'A neon lamp must always have a series resistor: without one it draws current until it fails.' : '',
      ].filter(Boolean),
    };
  }
  // CRTs
  const crt = findCrt(q);
  if (crt && (!tl.length || tl[0].st === 'CRT')) {
    const s = crtSpec(crt),
      cat = tl[0];
    return {
      ok: true,
      title: crt,
      text: [
        `${s.guess ? 'Not in the CRT list, so these are worked out from the type number: ' : ''}a ${Math.round(s.d / 25.4)}-inch ${s.rect ? 'rectangular' : 'round'} ${s.color ? 'colour' : s.ph === 'P7' ? 'radar' : s.mag ? 'picture' : 'oscilloscope'} tube from about ${s.year}.`,
        ...(cat?.note ? [cat.note] : []),
      ],
      rows: [
        ['Length', `about ${Math.round(s.len)} mm`],
        ['Neck', `${s.neck} mm`],
        ['Deflection', s.mag ? `magnetic, ${s.ang}°, needs a matching yoke` : 'electrostatic plates'],
        ['Phosphor', s.ph],
        ...(s.ion ? [['Ion trap', 'yes'] as [string, string]] : []),
        ...(s.focus ? [['Focus', 'magnetic focus coil'] as [string, string]] : []),
      ],
      next: ['What is an ion trap?', 'What do phosphor codes mean?'],
    };
  }
  // two tubes: compare
  if (tl.length >= 2 && /vs|versus|compare|difference|or\b|better/.test(l)) {
    const [a, b] = tl,
      ra = tubeRows(a),
      rb = tubeRows(b),
      keys = [...new Set([...ra, ...rb].map(r => r[0]))];
    return {
      ok: true,
      title: `${a.n} and ${b.n}`,
      text: [
        a.st === b.st && a.base.split(' ')[0] === b.base.split(' ')[0]
          ? 'Same kind of tube on the same base, so they may swap if the ratings and circuit allow.'
          : 'Different kinds or bases: not a direct swap.',
      ],
      rows: keys.map(k => [k, `${ra.find(r => r[0] === k)?.[1] ?? '—'}  |  ${rb.find(r => r[0] === k)?.[1] ?? '—'}`]),
    };
  }
  if (tl.length) {
    const t = tl[0];
    if (/pin|socket|basing|pinout|wire up|connect/.test(l)) return pinout(t);
    if (/substitut|replace|equivalent|instead|swap|same as|alternative/.test(l)) {
      const s = subs(t);
      return {
        ok: true,
        title: `Substitutes for ${t.n}`,
        text: [
          t.aka.length
            ? `Same tube under other names: ${t.aka.join(', ')}.`
            : `No other names for ${t.n} in FurForm's catalogue.`,
          s.length
            ? `Similar tubes on the same base, worth checking against your circuit: ${s.map(x => x.n).join(', ')}.`
            : 'Nothing close enough on the same base.',
          'Check heater voltage and current, pinout and ratings before swapping.',
        ],
        next: s.slice(0, 3).map(x => `Compare ${t.n} and ${x.n}`),
      };
    }
    const rows = tubeRows(t);
    if (/heater|filament/.test(l))
      return {
        ok: true,
        title: `${t.n} heater`,
        text: [
          t.heat && t.heat !== 'none'
            ? `${t.heat.replace(/\//g, ' V at ').replace(/ or /, ' A, or ')} A.`
            : 'Not recorded, or it has no heater.',
        ],
      };
    if (/max|rating|voltage|dissipat|watts?|power/.test(l) && (t.va || t.pa))
      return {
        ok: true,
        title: `${t.n} ratings`,
        text: [
          [
            t.va && `Plate voltage up to ${t.va.replace(' PIV', ' V PIV')}${/PIV/.test(t.va) ? '' : ' V'}`,
            t.pa && `plate dissipation up to ${t.pa} W`,
          ]
            .filter(Boolean)
            .join(', ') + '. These are design-centre maximums; run below them for long life.',
        ],
        rows,
      };
    if (/safe|danger|hazard|x-?ray|radioactiv/.test(l))
      return {
        ok: true,
        title: `${t.n} safety`,
        text: [
          `${t.va && +t.va.replace(/\D.*/, '') > 1000 ? 'It runs at lethal voltages. ' : 'Tube circuits run at voltages that can kill: discharge capacitors before touching. '}${/X-ray|xray/i.test(t.note) || +t.va.replace(/\D.*/, '') >= 15000 ? 'At its voltage it can give off X-rays: keep it shielded. ' : ''}${/thoriated/i.test(t.note) ? 'Its thoriated filament is mildly radioactive. ' : ''}${/mercury/i.test(t.note) || t.st === 'IGN' ? 'It contains mercury. ' : ''}`.trim(),
        ],
      };
    return {
      ok: true,
      title: t.n,
      text: [t.note || `${TKIND[t.st] ?? t.st} for ${(JOB[t.job] ?? t.job).toLowerCase()}.`],
      rows,
      next: [`Pinout of ${t.n}`, `Substitutes for ${t.n}`],
    };
  }
  // Ohm's law with numbers
  const R = (() => {
    const match = q.match(/(\d+(?:\.\d+)?)\s*([kKmM]?)\s*(?:Ω|ohms?)\b/);
    return match ? +match[1] * (match[2] === 'k' || match[2] === 'K' ? 1e3 : match[2] === 'M' ? 1e6 : 1) : NaN;
  })();
  if (!tl.length && ((V > 0 && mA > 0) || (V > 0 && R > 0) || (mA > 0 && R > 0))) {
    const I = mA > 0 ? mA / 1000 : V / R,
      VV = V > 0 ? V : I * R,
      RR = R > 0 ? R : VV / I,
      P = VV * I;
    return {
      ok: true,
      title: "Ohm's law",
      text: [
        `${+VV.toPrecision(4)} V, ${+(I * 1000).toPrecision(4)} mA, ${ohms(RR)}: the part dissipates ${P < 1 ? `${+(P * 1000).toPrecision(3)} mW` : `${+P.toPrecision(3)} W`}. Pick a resistor rated at least twice that.`,
      ],
    };
  }
  // lists of tubes
  if (
    /\b(which|list|show|find|recommend|suggest)\b/.test(l) &&
    /tubes?|valves?|triodes?|pentodes?|rectifiers?|nixies?/.test(l)
  ) {
    load();
    const want = {
      st: /twin triode/.test(l)
        ? ['TT']
        : /triode/.test(l)
          ? ['T', 'TT']
          : /beam/.test(l)
            ? ['BT']
            : /pentode/.test(l)
              ? ['P', 'BT']
              : /rectifier|diode/.test(l)
                ? ['D', 'DD']
                : /nixie/.test(l)
                  ? ['NX']
                  : /regulator/.test(l)
                    ? ['GR']
                    : /thyratron/.test(l)
                      ? ['GTY', 'VTY']
                      : /magnetron/.test(l)
                        ? ['MAG']
                        : /klystron/.test(l)
                          ? ['KL']
                          : /x-?ray/.test(l)
                            ? ['XR']
                            : /crt|cathode ray|picture/.test(l)
                              ? ['CRT']
                              : null,
      job: /preamp|small signal/.test(l)
        ? 'pre'
        : /power|output/.test(l)
          ? 'pow'
          : /broadcast/.test(l)
            ? 'bc'
            : /transmit|ham|linear/.test(l)
              ? 'tx'
              : /microwave|uhf/.test(l)
                ? 'uhf'
                : /\brf\b|radio frequency|\bif\b/.test(l)
                  ? 'rf'
                  : null,
      base: /noval|9.?pin/.test(l)
        ? /noval/i
        : /octal|8.?pin/.test(l)
          ? /octal/i
          : /7.?pin|miniature/.test(l)
            ? /miniature/i
            : /4.?pin|ux/.test(l)
              ? /4-pin/i
              : null,
      grade: /military|rugged/.test(l) ? 'm' : /industrial|premium|long.?life/.test(l) ? 'i' : null,
    };
    const hits = tubes!.filter(
      t =>
        (!want.st || want.st.includes(t.st)) &&
        (!want.job || t.job === want.job || (want.job === 'pow' && t.job === 'pow')) &&
        (!want.base || want.base.test(t.base)) &&
        (!want.grade || t.grade === want.grade),
    );
    if (want.st || want.job || want.base || want.grade)
      return {
        ok: true,
        title: `${hits.length} tube${hits.length === 1 ? '' : 's'} match`,
        text: [
          hits.length
            ? hits
                .slice(0, 24)
                .map(t => t.n)
                .join(', ') + (hits.length > 24 ? `, and ${hits.length - 24} more in the Tube Lab.` : '.')
            : 'None in the catalogue match all of that.',
        ],
        next: hits.slice(0, 3).map(t => `What is ${t.n}?`),
      };
  }
  // words and ideas
  for (const [re, title, text] of GLOSS) if (re.test(q)) return { ok: true, title, text: [text] };
  // circuit parts and the parts library
  const lp = findPart(q);
  if (lp) return partAnswer(lp);
  const k = findKind(q) ?? (sel ? sel.kind : undefined);
  if (k) {
    const kind = KIND[k],
      p = findPart(kind.name);
    if (p) return partAnswer(p);
    return {
      ok: true,
      title: kind.name,
      text: [`${kind.hint}.`, sel && sel.kind === k ? `The selected one is ${sel.ref}, ${sel.value}.` : ''].filter(
        Boolean,
      ),
    };
  }
  if (sel)
    return {
      ok: true,
      title: `${sel.ref}, ${KIND[sel.kind].name}`,
      text: [`${KIND[sel.kind].hint}. Value: ${sel.value || 'none'}.`],
    };
  return {
    ok: false,
    text: ["FurForm's own data doesn't cover that question."],
    next: ['What is a 6L6?', 'Pinout of 12AX7', 'What is a grid leak?'],
  };
}

// ---------- the panel ----------
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const STARTERS = [
  'What is a 6L6?',
  'Pinout of 12AX7',
  'Substitutes for EL84',
  'Red violet yellow',
  'Resistor for a neon lamp on 120 V',
  'What is transconductance?',
  'Which noval power pentodes are there?',
  'Tell me about the selected part',
];
/** The question box: plain questions about tubes, CRTs and parts, answered from the app's own data. Fully offline. */
export function askPanel(host: HTMLElement, onClose: () => void) {
  const box = el('section', 'ask');
  box.setAttribute('aria-label', 'Ask about components');
  const head = el('header');
  head.append(el('h3', '', 'Ask about parts'));
  const button = el('button', 'ib', '×');
  button.setAttribute('aria-label', 'Close');
  button.onclick = onClose;
  head.append(button);
  const log = el('div', 'log');
  log.setAttribute('role', 'log');
  log.setAttribute('aria-live', 'polite');
  const intro = el(
    'p',
    'note',
    "Answers come from FurForm's own tube, CRT and parts data, right here on your machine. Try one of these:",
  );
  const chips = el('div', 'chips');
  const form = el('form');
  const inp = el('input');
  inp.placeholder = 'Ask about a tube, part or term';
  inp.setAttribute('aria-label', 'Question');
  inp.spellcheck = false;
  const go = el('button', 'tb', 'Ask');
  form.append(inp, go);
  box.append(head, log, form);
  log.append(intro, chips);
  host.append(box);
  const chip = (t: string, into: HTMLElement) => {
    const button = el('button', 'chip', t);
    button.type = 'button';
    button.onclick = () => ask(t);
    into.append(button);
  };
  STARTERS.forEach(t => chip(t, chips));
  function ask(q: string) {
    q = q.trim();
    if (!q) return;
    inp.value = '';
    log.append(el('p', 'q', q));
    const a = answer(q),
      card = el('div', 'a');
    if (a.title) card.append(el('h4', '', a.title));
    for (const t of a.text) card.append(el('p', '', t));
    if (a.rows?.length) {
      const tb = el('table');
      for (const [k, v] of a.rows) {
        const tr = el('tr');
        tr.append(el('th', '', k), el('td', '', v));
        tb.append(tr);
      }
      card.append(tb);
    }
    if (a.ok) card.append(el('p', 'src', "From FurForm's data."));
    if (a.next?.length) {
      const n = el('div', 'chips');
      a.next.forEach(t => chip(t, n));
      card.append(n);
    }
    if (!a.ok)
      card.append(
        el(
          'p',
          'note',
          'Try naming a tube type (like 6V6), a part (like a selenium rectifier) or a term (like grid leak).',
        ),
      );
    log.append(card);
    log.scrollTop = log.scrollHeight;
  }
  form.onsubmit = e => {
    e.preventDefault();
    ask(inp.value);
  };
  return { el: box, focus: () => inp.focus(), ask };
}
