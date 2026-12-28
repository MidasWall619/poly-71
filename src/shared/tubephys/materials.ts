// Tube-making materials: cathodes, plates, grid wire, glass, lead-throughs and fill gases, from the handbooks, or worked
// out from any element ('el:W', 'el:Cs' …) with estimates marked. Also bulb shapes, bases, getters and kinds of tube.
import { el, type El, workFn, maxRun, emissivity, emission, cteOf, asGas } from '../elements';

/** Cathode materials: work function W (eV), working temperature T (K), emission and notes, from the tube-making literature. */
export const CATHODE: Record<
  string,
  {
    name: string;
    W: number;
    A: number;
    T: number;
    eps: number;
    load: number;
    direct?: boolean;
    cold?: boolean;
    gamma?: number;
    ba?: boolean;
    note: string;
  }
> = {
  oxide: {
    name: 'Oxide-coated (barium-strontium oxide on nickel)',
    W: 1.0,
    A: 0.03,
    T: 1050,
    eps: 0.35,
    load: 0.3,
    ba: true,
    note: 'Most receiving tubes. Runs dull red. Poisoned by gas; strips if overloaded',
  },
  oxidefil: {
    name: 'Oxide-coated filament (directly heated)',
    W: 1.0,
    A: 0.03,
    T: 1050,
    eps: 0.35,
    load: 0.3,
    direct: true,
    ba: true,
    note: 'Power triodes such as the 2A3 and 300B, and rectifiers. Hum comes straight from the filament supply',
  },
  thoriated: {
    name: 'Thoriated tungsten',
    W: 2.63,
    A: 3,
    T: 1950,
    eps: 0.3,
    load: 1,
    direct: true,
    note: 'Transmitting tubes such as the 211 and 813. Runs bright yellow. Deactivates if overloaded, can be rejuvenated',
  },
  tungsten: {
    name: 'Pure tungsten',
    W: 4.52,
    A: 60,
    T: 2500,
    eps: 0.3,
    load: 0.5,
    direct: true,
    note: 'Early and high-power tubes, X-ray tubes. White hot; rugged; costly in heater power',
  },
  dispenser: {
    name: 'Dispenser (barium-impregnated tungsten)',
    W: 2.1,
    A: 120,
    T: 1320,
    eps: 0.4,
    load: 2,
    ba: true,
    note: 'Microwave tubes and long-life CRTs. High current density',
  },
  lab6: {
    name: 'Lanthanum hexaboride',
    W: 2.66,
    A: 29,
    T: 1800,
    eps: 0.75,
    load: 5,
    note: 'Electron guns and research tubes. Survives poor vacuum',
  },
  coldni: {
    name: 'Cold cathode, nickel',
    W: 5.0,
    A: 0,
    T: 300,
    eps: 0.1,
    load: 0,
    cold: true,
    gamma: 0.03,
    note: 'Gas regulators and trigger tubes',
  },
  coldba: {
    name: 'Cold cathode, barium-coated nickel',
    W: 5.0,
    A: 0,
    T: 300,
    eps: 0.1,
    load: 0,
    cold: true,
    gamma: 0.15,
    ba: true,
    note: 'Neon lamps and nixies: low breakdown',
  },
  coldmo: {
    name: 'Cold cathode, molybdenum',
    W: 5.0,
    A: 0,
    T: 300,
    eps: 0.1,
    load: 0,
    cold: true,
    gamma: 0.04,
    note: 'Long-life regulators and dekatrons',
  },
};
/** Plate (anode) materials: emissivity, safe temperature, how much heat each square centimetre can shed. */
export const ANODE: Record<
  string,
  { name: string; eps: number; T: number; dmax: number; em: number; wcm2?: number; note: string }
> = {
  ni: { name: 'Bright nickel', eps: 0.12, T: 800, dmax: 1.3, em: 550, note: 'Small receiving tubes' },
  cni: {
    name: 'Carbonised nickel (black)',
    eps: 0.8,
    T: 850,
    dmax: 1.0,
    em: 400,
    note: 'Blackened to radiate heat and cut secondary emission',
  },
  alfe: {
    name: 'Aluminium-clad steel (grey)',
    eps: 0.6,
    T: 850,
    dmax: 1.1,
    em: 450,
    note: 'Grey plates of the 6L6, EL34 and 6V6',
  },
  graphite: {
    name: 'Graphite',
    eps: 0.9,
    T: 1300,
    dmax: 0.75,
    em: 300,
    note: 'Transmitting and big audio tubes; runs red without outgassing',
  },
  mo: { name: 'Molybdenum', eps: 0.15, T: 1300, dmax: 1.25, em: 375, note: 'Power tubes; can run cherry red' },
  ta: { name: 'Tantalum', eps: 0.2, T: 1500, dmax: 1.3, em: 600, note: 'Runs orange hot and soaks up gas as it does' },
  cuair: {
    name: 'Copper, external, forced air',
    eps: 0.5,
    T: 500,
    dmax: 1.3,
    em: 600,
    wcm2: 30,
    note: 'Anode is part of the envelope with cooling fins',
  },
  cuwater: {
    name: 'Copper, external, water cooled',
    eps: 0.5,
    T: 400,
    dmax: 1.3,
    em: 600,
    wcm2: 100,
    note: 'Broadcast transmitters',
  },
};
/** Grid wire materials: work function W (eV, for grid emission) and safe temperature T (K). */
export const GRIDWIRE: Record<string, { name: string; W: number; T: number; note: string }> = {
  mo: { name: 'Molybdenum', W: 4.6, T: 1300, note: 'The standard grid wire' },
  nimn: { name: 'Nickel-manganese', W: 4.9, T: 900, note: 'Cheap receiving-tube grids' },
  w: { name: 'Tungsten', W: 4.5, T: 2000, note: 'High-temperature transmitting grids' },
  aumo: {
    name: 'Gold-plated molybdenum',
    W: 5.1,
    T: 900,
    note: 'Gold resists barium, so the grid does not start emitting',
  },
  ptmo: { name: 'Platinum-clad molybdenum', W: 5.6, T: 1300, note: 'Transmitting tubes with hot grids' },
  cumo: { name: 'Copper-cored molybdenum', W: 4.6, T: 1000, note: 'Carries heat out to the side rods' },
};
/** Ways of building a grid, with a factor on its amplification and the finest pitch it can be wound at (mm). */
export const GRIDTYPE: Record<string, { name: string; k: number; min: number; note: string }> = {
  helix: { name: 'Helical wound on side rods', k: 1, min: 0.12, note: 'The common receiving-tube grid' },
  frame: {
    name: 'Frame grid',
    k: 1,
    min: 0.04,
    note: 'Very fine wire stretched on a rigid frame: tight spacing, high transconductance (6DJ8, E180F)',
  },
  ladder: { name: 'Ladder (flat) grid', k: 1, min: 0.15, note: 'Flat cathodes' },
  cage: { name: 'Squirrel cage', k: 1, min: 0.5, note: 'Wires parallel to the axis: power triodes' },
  mesh: { name: 'Woven mesh', k: 1.7, min: 0.08, note: 'Planar disk-seal tubes' },
};
/** Envelope glasses: expansion (cte), softening limit, shock resistance, X-ray stopping and notes. */
export const GLASS: Record<
  string,
  { name: string; cte: number; tmax: number; shock: number; allow: number; eps: number; xray: number; note: string }
> = {
  soda: {
    name: 'Soda-lime (soft glass)',
    cte: 9.2,
    tmax: 200,
    shock: 60,
    allow: 6.9,
    eps: 0.9,
    xray: 1,
    note: 'Bulbs of most receiving tubes',
  },
  lead: {
    name: 'Lead glass',
    cte: 9.0,
    tmax: 200,
    shock: 55,
    allow: 6.9,
    eps: 0.9,
    xray: 4,
    note: 'Stems and presses; blocks X-rays better',
  },
  boro: {
    name: 'Borosilicate (7740 type)',
    cte: 3.25,
    tmax: 300,
    shock: 160,
    allow: 6.9,
    eps: 0.9,
    xray: 1,
    note: 'Hard glass for hotter bulbs',
  },
  nonex: {
    name: 'Nonex (7720 type), seals to tungsten',
    cte: 3.6,
    tmax: 300,
    shock: 140,
    allow: 6.9,
    eps: 0.9,
    xray: 1,
    note: 'Transmitting tubes with tungsten lead-ins',
  },
  g7052: {
    name: 'Kovar-sealing glass (7052 type)',
    cte: 4.6,
    tmax: 280,
    shock: 120,
    allow: 6.9,
    eps: 0.9,
    xray: 1,
    note: 'Seals to Kovar',
  },
  alsi: {
    name: 'Aluminosilicate (1720 type)',
    cte: 4.2,
    tmax: 450,
    shock: 200,
    allow: 6.9,
    eps: 0.9,
    xray: 1.5,
    note: 'Very hot bulbs',
  },
  quartz: {
    name: 'Fused quartz',
    cte: 0.55,
    tmax: 900,
    shock: 1000,
    allow: 6.9,
    eps: 0.8,
    xray: 1,
    note: 'Seals only through molybdenum foil',
  },
  alumina: {
    name: 'Alumina ceramic',
    cte: 7.0,
    tmax: 250,
    shock: 200,
    allow: 50,
    eps: 0.8,
    xray: 2,
    note: 'Metal-ceramic tubes; seal brazes set the limit',
  },
  steel: {
    name: 'Steel shell (metal tube)',
    cte: 11,
    tmax: 200,
    shock: 1000,
    allow: 150,
    eps: 0.3,
    xray: 10,
    note: 'The 1935 metal tubes; leads through glass beads',
  },
};
/** Lead-through wires that seal into glass, with their expansion so the seal can be checked against the glass. */
export const LEAD: Record<string, { name: string; cte: number; special?: string; note: string }> = {
  dumet: {
    name: 'Dumet (copper-clad nickel-iron)',
    cte: 9.0,
    note: 'Soft-glass lead-in of nearly all receiving tubes',
  },
  pt: { name: 'Platinum', cte: 9.0, note: 'The original lead-in, until about 1915' },
  w: { name: 'Tungsten', cte: 4.5, note: 'Seals to Nonex and other hard glasses' },
  mo: { name: 'Molybdenum rod', cte: 5.1, note: 'Hard glass' },
  mofoil: { name: 'Molybdenum foil', cte: 5.1, special: 'quartz', note: 'Thin enough to seal in quartz' },
  kovar: { name: 'Kovar', cte: 5.0, note: 'Seals to 7052 glass and brazes to alumina' },
  a52: { name: 'Alloy 52 (nickel-iron)', cte: 9.8, note: 'Soft-glass seals' },
  cufeather: {
    name: 'Copper, feather-edge (Housekeeper)',
    cte: 17,
    special: 'any',
    note: 'Tapered so thin it flexes with any glass',
  },
};
/** Fill gases: ionisation voltage vi, Paschen constants A and B, glow colour and deionisation time. 'vac' is vacuum. */
export const GAS: Record<
  string,
  { name: string; vi: number; A: number; B: number; dia: number; glow: string; deion: number; note: string }
> = {
  vac: {
    name: 'Hard vacuum',
    vi: 15.6,
    A: 12,
    B: 342,
    dia: 0.364,
    glow: '',
    deion: 0,
    note: 'Residual gas is mostly CO and nitrogen',
  },
  he: { name: 'Helium', vi: 24.6, A: 3, B: 34, dia: 0.26, glow: '#ffb7a3', deion: 60, note: 'Pinkish peach glow' },
  ne: { name: 'Neon', vi: 21.6, A: 4, B: 100, dia: 0.275, glow: '#ff5a1f', deion: 150, note: 'Orange-red glow' },
  nea: {
    name: 'Neon with 0.5% argon (Penning mix)',
    vi: 15.8,
    A: 4,
    B: 60,
    dia: 0.275,
    glow: '#ff6a2a',
    deion: 150,
    note: 'Low breakdown: neon lamps, nixies (A and B constants approximate)',
  },
  ar: { name: 'Argon', vi: 15.8, A: 12, B: 180, dia: 0.34, glow: '#b36bff', deion: 300, note: 'Violet glow' },
  kr: { name: 'Krypton', vi: 14.0, A: 17, B: 240, dia: 0.36, glow: '#ddd8ff', deion: 400, note: 'Whitish lilac' },
  xe: {
    name: 'Xenon',
    vi: 12.1,
    A: 26,
    B: 350,
    dia: 0.396,
    glow: '#8fb2ff',
    deion: 500,
    note: 'Blue-white; thyratrons that ignore temperature',
  },
  h2: {
    name: 'Hydrogen',
    vi: 15.4,
    A: 5,
    B: 130,
    dia: 0.289,
    glow: '#ff8ab8',
    deion: 25,
    note: 'Fastest recovery: radar modulator thyratrons',
  },
  hg: {
    name: 'Mercury vapour',
    vi: 10.4,
    A: 20,
    B: 370,
    dia: 0.3,
    glow: '#7fd8ff',
    deion: 1000,
    note: 'Pale blue; pressure set by the coldest spot of condensed mercury',
  },
  air: {
    name: 'Air (a leak)',
    vi: 15.6,
    A: 15,
    B: 365,
    dia: 0.364,
    glow: '#e08cff',
    deion: 300,
    note: 'Purple-pink glow of a dead tube',
  },
};
/** Bulb shapes and their letter codes. */
export const SHAPE: Record<string, string> = {
  T: 'Tubular (T)',
  ST: 'Shouldered (ST)',
  G: 'Globe (G)',
  acorn: 'Acorn',
  nuvistor: 'Nuvistor can',
  metal: 'Metal shell',
  ceramic: 'Metal-ceramic stack',
};
/** Bases and their pin counts. */
export const BASE: Record<string, number> = {
  'UX4 4-pin': 4,
  'UX5 5-pin': 5,
  'UX6 6-pin': 6,
  'UX7 7-pin': 7,
  Octal: 8,
  Loctal: 8,
  '7-pin miniature': 7,
  'Noval (9-pin)': 9,
  Magnoval: 9,
  Novar: 9,
  'Compactron (12-pin)': 12,
  'Nuvistor (5)': 5,
  'Flying leads': 99,
};
/** Getter types: what keeps the vacuum clean once the tube is sealed. */
export const GETTER: Record<string, string> = {
  ba: 'Barium flash (silver mirror)',
  zr: 'Zirconium (works hot, power tubes)',
  ti: 'Titanium',
  ta: 'Tantalum anode as getter',
  p: 'Red phosphorus (early tubes)',
  none: 'None',
};
/** Kinds of tube the designer can build, by id. */
export const KINDS: Record<string, string> = {
  diode: 'Diode',
  triode: 'Triode',
  tetrode: 'Tetrode',
  beam: 'Beam tetrode',
  pentode: 'Pentode',
  gasdiode: 'Hot-cathode gas rectifier',
  thyratron: 'Thyratron',
  regulator: 'Glow-discharge regulator',
  glow: 'Neon glow lamp',
  reflex: 'Reflex klystron',
  klystron: 'Two-cavity klystron',
  magnetron: 'Cavity magnetron',
  twt: 'Travelling-wave tube',
  bwo: 'Backward-wave oscillator',
  gyrotron: 'Gyrotron',
};
// ---------- materials: the classic ones above, or any element ('el:W', 'el:Cs' …) ----------
export const isEl = (k: string) => typeof k === 'string' && k.startsWith('el:'),
  E = (k: string) => el(k.slice(3))!;
export const GASEL: Record<string, string> = { He: 'he', Ne: 'ne', Ar: 'ar', Kr: 'kr', Xe: 'xe', H: 'h2', Hg: 'hg' };
/** A cathode material by id, or worked out from an element symbol. Unknown ids fall back to oxide coating. */

export function cathOf(k: string, coldKind = false): (typeof CATHODE)[string] & { el?: El } {
  if (!isEl(k)) return CATHODE[k] ?? CATHODE.oxide;
  const elem = E(k),
    w = workFn(elem),
    T = Math.min(maxRun(elem), 3500),
    gamma = Math.min(0.3, Math.max(0.005, 0.02 + 0.06 * (4.5 - w.W)));
  return coldKind
    ? {
        name: `${elem.n} (cold)`,
        W: w.W,
        A: 0,
        T: 300,
        eps: 0.1,
        load: 0,
        cold: true,
        gamma: +gamma.toFixed(3),
        note: `Secondary yield γ ≈ ${gamma.toFixed(3)}, estimated from its work function`,
        el: elem,
      }
    : {
        name: `${elem.n} filament`,
        W: w.W,
        A: 60,
        T,
        eps: emissivity(elem, T),
        load: Math.max(0.01, emission(elem, T) * 0.3),
        direct: true,
        note: `Work function ${w.W} eV${w.est ? ' (estimated)' : ''}; runs up to about ${Math.round(T)} K before evaporating`,
        el: elem,
      };
}
/** A plate material by id, or from an element symbol. black adds a carbonised surface. */

export function anodeOf(k: string, black = false): (typeof ANODE)[string] & { el?: El } {
  if (!isEl(k)) return ANODE[k] ?? ANODE.ni;
  const elem = E(k),
    T = Math.min(maxRun(elem), (elem.mp ?? 1000) * 0.7);
  return {
    name: elem.n,
    eps: black ? 0.85 : emissivity(elem, Math.max(T, 600)),
    T,
    dmax: elem.dmax ?? 1.2,
    em: 400,
    note: `Emissivity from its resistivity (Davisson and Weeks)${black ? ', blackened' : ''}`,
    el: elem,
  };
}
/** A grid wire material by id, or from an element symbol. */

export function gridOf(k: string): (typeof GRIDWIRE)[string] & { el?: El } {
  if (!isEl(k)) return GRIDWIRE[k] ?? GRIDWIRE.mo;
  const elem = E(k);
  return { name: elem.n, W: workFn(elem).W, T: Math.min(maxRun(elem), (elem.mp ?? 1000) * 0.8), note: '', el: elem };
}
/** A lead-through wire by id, or from an element symbol. */

export function leadOf(k: string): (typeof LEAD)[string] & { el?: El } {
  if (!isEl(k)) return LEAD[k] ?? LEAD.dumet;
  const elem = E(k);
  return {
    name: elem.n,
    cte: cteOf(elem).v,
    note: cteOf(elem).est ? 'Expansion estimated from its melting point' : '',
    el: elem,
  };
}
/** An envelope glass by id, or from an element symbol. */

export function glassOf(k: string): (typeof GLASS)[string] & { el?: El } {
  if (!isEl(k)) return GLASS[k] ?? GLASS.soda;
  const elem = E(k);
  return {
    name: `${elem.n} shell`,
    cte: cteOf(elem).v,
    tmax: Math.min(600, (elem.mp ?? 600) * 0.45 - 273),
    shock: 1000,
    allow: 100,
    eps: emissivity(elem, 400),
    xray: Math.max(1, (elem.d ?? 1) / 2),
    note: 'A metal envelope; leads pass through glass beads',
    el: elem,
  };
}
/** A fill gas by id, or from an element symbol (est marks figures estimated from the element). */

export function gasOf(k: string): (typeof GAS)[string] & { el?: El; est?: boolean } {
  if (!isEl(k)) return GAS[k] ?? GAS.vac;
  const elem = E(k);
  return GASEL[elem.s] ? { ...GAS[GASEL[elem.s]], el: elem } : { ...asGas(elem), el: elem };
}
/** The colour hot metal glows at a temperature in kelvin ('' below visible heat). */

export const glowOf = (T: number) =>
  T < 780
    ? ''
    : T < 1000
      ? '#8a1c0c'
      : T < 1200
        ? '#d2401a'
        : T < 1500
          ? '#ff7a2a'
          : T < 2000
            ? '#ffb14a'
            : T < 2400
              ? '#ffd88a'
              : '#fff4d8';
