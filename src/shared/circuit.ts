// One circuit, two views. The schematic and the 3D build both read and write this, so a change in either shows in the other.
import type { Chip } from './chips';
import type { V3 } from './types';
import type { Contacts, Sections } from './importparts';

/**
 * One part in a circuit. x, y and r place its symbol on the schematic (grid units, rotation in degrees); p3 and r3
 * place it in the 3D build (millimetres, turn about the vertical in degrees). value is what's marked on the part
 * ("100k", "12AX7"). unit picks section A or B of a twin tube.
 */
export interface CPart {
  id: string;
  kind: string;
  ref: string;
  value: string;
  unit?: string;
  x: number;
  y: number;
  r: number;
  p3: V3;
  r3: number;
  /** Knob, wiper or switch setting, 0 to 1. */ knob?: number;
  /** A tolerance trial's scale on the part's value (or a tube's emission). */ vary?: number;
  /** This part's own measured values, which win over the library's. */ data?: Record<
    string,
    { v: number | string; src: string }
  >;
  /** A fault put in for troubleshooting practice; never saved by the editor. */ fault?: Fault;
  /** The symbol the part was drawn with in the program it came from ("D_Zener"), kept for what it tells. */ sym?: string;
  /** The sheet of the design it is drawn on ("Audio"), from an imported netlist. */ sheet?: string;
  /** The design's own pin number for each of the part's pins ("k": "1"), for a part brought in from a design. */ pinNo?: Record<
    string,
    string
  >;
  /** A switch's positions and the pins each closes; knob picks the position. */ contacts?: Contacts;
  /** The maker's part number the design gives ("Omron G2RL-2 DC24, 2 changeover, 8 A"), where its value doesn't. */ mpn?: string;
  /** A package of several sections (four op-amps, six gates): each section's pins, and the pins they share. */ sections?: Sections;
}
/** What can go wrong with a part, for troubleshooting practice. */
export type Fault = 'open' | 'short' | 'leaky' | 'dry' | 'drift' | 'weak' | 'dead';
/** One end of a wire: a part's id and the name of one of its pins. */
export interface End {
  part: string;
  pin: string;
}
/** A wire between two pins. Wires that touch the same pin form one net. */
export interface CWire {
  id: string;
  a: End;
  b: End;
  /** The name the design gives the net this wire is part of ("OUT_A"), from an imported netlist. */ net?: string;
}
/** A whole circuit as saved: parts, wires, how it is built (board) and everything kept with it. Plain JSON. */
export interface Circuit {
  /** the room it sits in, for spectrum vision */ env?: Record<string, { v: number | string; src: string }>;
  parts: CPart[];
  wires: CWire[];
  board: 'turret' | 'pcb' | 'chassis';
  /** 3D placement follows the schematic. */ follow: boolean;
  /** Where the board sits in the workspace. */ at: V3;
  /** The board has been given its own spot. */ placed?: boolean;
  /** Workbench probes and generator, saved with the circuit. */ bench?: BenchSet;
  /** Named versions. */ snaps?: Snap[];
  /** Custom part kinds this circuit uses, so the file opens anywhere. */ kinds?: Record<string, MyKind>;
  /** A picture of a schematic under the sheet, to trace over. */ under?: Under;
}
/** A picture placed under the schematic to trace: position and size in sheet units, op is its opacity 0 to 1. */
export interface Under {
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
  op: number;
  lock?: boolean;
  name?: string;
}
/** Where the workbench's scope probes (ch1, ch2) and signal generator (out) are clipped, and how jacks are used. */
export interface BenchSet {
  ch1?: End | null;
  ch2?: End | null;
  out?: End | null;
  jacks?: Record<string, 'in' | 'out' | 'off'>;
}
/** A named snapshot of the circuit, saved inside it (see snaps.ts). at is when, as an ISO date. */
export interface Snap {
  id: string;
  name: string;
  at: string;
  c: Circuit;
}
/** A part kind the user made. */
export interface MyKind {
  name: string;
  pre: string;
  val: string;
  pins: string[];
  acts: 'none' | 'res' | 'cap' | 'ind' | 'diode' | 'lamp' | 'fuse' | 'sw' | 'msw' | 'spice' | 'relay' | 'chip';
  shape: 'box' | 'cyl' | 'can' | 'disc';
  size: [number, number, number];
  color: string;
  note?: string;
  /** Names the design gives the pins ("1": "OUT A"). */ labels?: Record<string, string>;
  /** acts 'spice': a SPICE deck (a maker's model, with every include already in it) and which of its nodes each pin
   *  is, in pin order; a deck with no ports is a whole circuit of its own, grounded at node 0, and its first line is
   *  its title, as in any SPICE deck; with ports the text is a model or subcircuit with no title line. */ spice?: {
    text: string;
    ports: string[];
    /** where the deck came from, shown with every result that uses it */
    from: string;
    label?: string;
  };
  /** acts 'relay': which pins are the coil, and each changeover contact's common, make (NO) and break (NC) pins;
   *  a contact with only a make or only a break pin leaves the other out. */ relay?: {
    coil: [string, string];
    poles: { com: string; no?: string; nc?: string }[];
  };
    /** acts 'chip': an integrated circuit or transistor built from its data: its family and which pin does what. */ chip?: Chip;
    /** Made for an imported design: 'point' is only a place to connect, 'nomodel' has no model yet, 'model' is simulated. */ imported?:
    | 'point'
    | 'nomodel'
    | 'model';
}
/** A new, empty circuit on a turret board, with 3D placement following the schematic. */
export const emptyCircuit = (): Circuit => ({ parts: [], wires: [], board: 'turret', follow: true, at: [0, 0, 0] });
/** Millimetres per schematic grid step when the 3D layout follows the schematic. */
export const MM_PER_GRID = 3;

/** Part kinds the user made, by kind id ("my-…"). Registered into KIND so every view and the simulator know them. */
export const MYK: Record<string, MyKind> = {};
/** Registers the user's own part kinds (from a circuit or their library) so every view and the simulator know them. */
export function useKinds(k?: Record<string, MyKind>) {
  if (!k) return;
  for (const [id, d] of Object.entries(k)) {
    if (!id.startsWith('my-')) continue;
    MYK[id] = d;
    const n = d.pins.length,
      left = Math.ceil(n / 2),
      pins: Record<string, [number, number]> = {};
    d.pins.forEach((name, i) => {
      const side = i < left ? -1 : 1,
        j = side < 0 ? i : i - left,
        m = side < 0 ? left : n - left;
      pins[name] = [side * 4, n === 2 ? 0 : (j - (m - 1) / 2) * 2];
    });
    KIND[id] = { name: d.name, pre: d.pre || 'U', val: d.val, pins, hint: d.note || 'One of your own parts' };
    if (!d.imported && !PALETTE.includes(id)) PALETTE.push(id);
  }
}
/** The custom kinds a circuit uses, to carry inside it. */
export const kindsUsed = (circuit: Circuit) => {
  const o: Record<string, MyKind> = {};
  for (const part of circuit.parts) if (part.kind.startsWith('my-') && MYK[part.kind]) o[part.kind] = MYK[part.kind];
  return Object.keys(o).length ? o : undefined;
};
/** Each kind: its schematic pins (grid units, 1 unit = 10 px), its reference letter, its default value. */
export interface Kind {
  name: string;
  pre: string;
  val: string;
  pins: Record<string, [number, number]>;
  hint: string;
}
/** Every built-in part kind, by id. The schematic, the 3D build and the simulator all start from here. */
export const KIND: Record<string, Kind> = {
  res: {
    name: 'Resistor',
    pre: 'R',
    val: '100k',
    pins: { a: [-3, 0], b: [3, 0] },
    hint: 'Value like 100k, 1.5k or 470',
  },
  pot: {
    name: 'Potentiometer',
    pre: 'VR',
    val: '1M',
    pins: { a: [-3, 0], w: [0, -3], b: [3, 0] },
    hint: 'Track value; ends a and b, wiper w',
  },
  cap: {
    name: 'Capacitor',
    pre: 'C',
    val: '22n',
    pins: { a: [-2, 0], b: [2, 0] },
    hint: 'Value like 22n, 470p or 0.1u',
  },
  ecap: {
    name: 'Electrolytic',
    pre: 'C',
    val: '22u',
    pins: { '+': [-3, 0], '−': [3, 0] },
    hint: 'Value like 22u; the + end has the long lead',
  },
  ind: {
    name: 'Inductor or choke',
    pre: 'L',
    val: '10H',
    pins: { a: [-3, 0], b: [3, 0] },
    hint: 'Value like 10H or 2.5mH',
  },
  diode: { name: 'Diode', pre: 'D', val: '1N4007', pins: { a: [-2, 0], k: [2, 0] }, hint: 'Part number' },
  led: {
    name: 'LED',
    pre: 'D',
    val: 'red',
    pins: { a: [-2, 0], k: [2, 0] },
    hint: 'Colour: red, green, blue, yellow, white',
  },
  triode: {
    name: 'Triode',
    pre: 'V',
    val: '12AX7',
    pins: { a: [0, -4], g: [-4, 0], k: [-1, 4] },
    hint: 'Tube type; twin triodes use unit A and B',
  },
  pentode: {
    name: 'Pentode or beam tube',
    pre: 'V',
    val: 'EL84',
    pins: { a: [0, -4], g2: [4, -1], g1: [-4, 1], k: [-1, 4] },
    hint: 'Tube type',
  },
  tdiode: { name: 'Tube rectifier', pre: 'V', val: '5AR4', pins: { a: [0, -4], k: [0, 4] }, hint: 'Tube type' },
  xfmr: {
    name: 'Transformer',
    pre: 'T',
    val: '5k:8',
    pins: { p1: [-3, -2], p2: [-3, 2], s1: [3, -2], s2: [3, 2] },
    hint: 'Primary:secondary impedance, like 5k:8',
  },
  dc: { name: 'DC supply', pre: 'B', val: '250V', pins: { '+': [0, -3], '−': [0, 3] }, hint: 'Voltage' },
  sig: {
    name: 'Signal source',
    pre: 'IN',
    val: '100mV 1kHz',
    pins: { '+': [0, -3], '−': [0, 3] },
    hint: 'Level and frequency',
  },
  jack: { name: 'Jack', pre: 'J', val: '1/4in', pins: { tip: [-2, 0], sleeve: [2, 0] }, hint: 'Socket type' },
  spk: {
    name: 'Speaker',
    pre: 'LS',
    val: '8Ω 10in',
    pins: { '+': [-2, -2], '−': [-2, 2] },
    hint: 'Impedance and size',
  },
  sw: { name: 'Switch', pre: 'S', val: 'SPST', pins: { a: [-2, 0], b: [2, 0] }, hint: 'Type' },
  ppxfmr: {
    name: 'Push-pull output transformer',
    pre: 'T',
    val: '8k:8',
    pins: { p1: [-3, -3], ct: [-3, 0], p2: [-3, 3], s1: [3, -2], s2: [3, 2] },
    hint: 'Plate-to-plate impedance : speaker, like 8k:8. B+ goes to the centre tap',
  },
  bias: {
    name: 'Bias supply',
    pre: 'BS',
    val: '-45V',
    pins: { com: [0, -3], out: [0, 3] },
    hint: 'Negative grid bias for fixed-bias output tubes. The knob trims it from half to full',
  },
  gnd: { name: 'Ground', pre: 'GND', val: '', pins: { g: [0, -1] }, hint: 'Every ground symbol is the same node' },
  ptx: {
    name: 'Power transformer',
    pre: 'T',
    val: '350-0-350 V, 6.3 V',
    pins: { p1: [-4, -2], p2: [-4, 2], h1: [4, -5], ct: [4, -3], h2: [4, -1], f1: [4, 2], f2: [4, 4] },
    hint: 'High-voltage secondary with centre tap, and a 6.3 V heater winding',
  },
  vcap: {
    name: 'Variable capacitor',
    pre: 'C',
    val: '365p',
    pins: { a: [-3, 0], b: [3, 0] },
    hint: 'Maximum value; b is the rotor and frame',
  },
  relay: {
    name: 'Relay',
    pre: 'K',
    val: '12 V',
    pins: { c1: [-3, -2], c2: [-3, 2], com: [3, 0], no: [3, -2], nc: [3, 2] },
    hint: 'Coil voltage',
  },
  hgsw: {
    name: 'Mercury tilt switch',
    pre: 'S',
    val: 'tilt',
    pins: { a: [-3, 0], b: [3, 0] },
    hint: 'Closes when tipped. Contains mercury',
  },
  neon: {
    name: 'Neon lamp',
    pre: 'NE',
    val: 'NE-2',
    pins: { a: [-2, 0], b: [2, 0] },
    hint: 'NE-2 strikes near 65 to 90 V; needs a series resistor',
  },
  lamp: {
    name: 'Pilot lamp',
    pre: 'PL',
    val: '#47 6.3 V',
    pins: { a: [-2, 0], b: [2, 0] },
    hint: 'Bulb number and voltage',
  },
  meter: {
    name: 'Panel meter',
    pre: 'M',
    val: '0-1 mA',
    pins: { '+': [-3, 0], '−': [3, 0] },
    hint: 'Full-scale reading',
  },
  fuse: { name: 'Fuse', pre: 'F', val: '1 A slow', pins: { a: [-3, 0], b: [3, 0] }, hint: 'Rating' },
  xtal: {
    name: 'Crystal',
    pre: 'Y',
    val: '7.000 MHz',
    pins: { a: [-2, 0], b: [2, 0] },
    hint: 'Frequency; FT-243 holder',
  },
  selen: {
    name: 'Selenium rectifier',
    pre: 'SR',
    val: '130 V 100 mA',
    pins: { a: [-3, 0], k: [3, 0] },
    hint: 'Plate stack; a is the anode',
  },
  canecap: {
    name: 'Can electrolytic',
    pre: 'C',
    val: '40+40+20u 450 V',
    pins: { '+1': [-3, -2], '+2': [-3, 0], '+3': [-3, 2], '−': [3, 0] },
    hint: 'Sections share the can as negative',
  },
  tag: {
    name: 'Tag strip',
    pre: 'TS',
    val: '4 lugs',
    pins: { t1: [-3, 0], t2: [-1, 0], t3: [1, 0], t4: [3, 0] },
    hint: 'Each lug is its own tie point',
  },
  crt: {
    name: 'Cathode ray tube',
    pre: 'V',
    val: '10BP4',
    pins: { k: [-8, 1], g1: [-8, -1], a2: [2, -6], d1: [-4, 5], d2: [-2, 5], d3: [0, 6], d4: [2, 6] },
    hint: 'Type number; magnetic ones get a matching yoke',
  },
};
/** The part kinds offered in the schematic's palette, in order. The user's own kinds are added at the end. */
export const PALETTE = [
  'res',
  'cap',
  'ecap',
  'canecap',
  'vcap',
  'pot',
  'ind',
  'xfmr',
  'ppxfmr',
  'ptx',
  'diode',
  'selen',
  'led',
  'triode',
  'pentode',
  'tdiode',
  'crt',
  'neon',
  'lamp',
  'meter',
  'relay',
  'sw',
  'hgsw',
  'fuse',
  'xtal',
  'dc',
  'bias',
  'sig',
  'jack',
  'spk',
  'tag',
  'gnd',
];
const TWIN =
  /^(12A[XTUYZ]7|ECC8[1-3]|5751|6189|6201|5814|7025|12DW7|6DJ8|ECC88|6922|7308|6N[12]P|12BH7|6CG7|6SN7|6SL7|6N8S|6N9S)/i;
/** True for twin tubes (two sections in one bulb, such as the 12AX7), which take a section letter. */
export const isTwin = (v: string) => TWIN.test(v.replace(/[\s-]/g, ''));

/** Reads values like 100k, 4k7, 22n, 0.1u, 470p, 10H, 2.5mH, 250V. */
/** Zener and suppressor diode families, by part number. */
const ZENER = /^(1N(4[67]\d\d|5[23]\d\d|59\d\d|82[1-9]|62\d\d)|BZ[XVTD]|MMSZ|ZPD|ZMM|ZY\d|P6KE|1\.5KE|SMAJ|SMBJ|SMCJ|5KP|SA\d)/i,
  TWO_WAY = /^(P6KE|1\.5KE|SMAJ|SMBJ|SMCJ|5KP|SA)\d+(\.\d+)?CA\b/i;
/** A diode that is meant to break down backwards: a zener or a suppressor, by its symbol or its part number. */
export const isZener = (part: CPart) =>
  part.kind === 'diode' && (/zener|tvs|transil|suppressor/i.test(part.sym ?? '') || ZENER.test(part.value.trim()));
/** A suppressor that breaks down in both directions (a "CA" part, or a two-way symbol). */
export const isTwoWay = (part: CPart) =>
  isZener(part) && (TWO_WAY.test(part.value.trim()) || /bidir|_bi\b|2way/i.test(part.sym ?? ''));
export function parseVal(s: string): number {
  const t = s.trim().replace(/^(\d+),(\d)/, '$1.$2'),
    k: Record<string, number> = {
      p: 1e-12,
      n: 1e-9,
      u: 1e-6,
      µ: 1e-6,
      m: 1e-3,
      k: 1e3,
      K: 1e3,
      M: 1e6,
      G: 1e9,
      R: 1,
      meg: 1e6,
      '': 1,
    };
  // a letter in place of the decimal point: "4R7", "R47", "2k2", "4u7"
  const pt = /^(\d*)([pnuµmkKMGR])(\d+)(?![\d.])/.exec(t);
  if (pt && (pt[1] || pt[2] === 'R')) return parseFloat(`${pt[1] || '0'}.${pt[3]}`) * k[pt[2]];
  // A number, then a multiplier written right after it, or after a space when a unit or nothing follows it.
  // Anything after that (a power rating "1W", a voltage "35V", a material "film") is not part of the value,
  // so "1 1W" is 1 ohm and "10 3W wirewound" is 10.
  const match = /^(\d*\.?\d+(?:[eE][+-]?\d+)?)(?:([Mm][Ee][Gg])|([pnuµmkKMGR])|\s+([pnuµmkKMG])(?=[FHΩ]|ohm|\s|$))?/.exec(t);
  if (!match) return NaN;
  return parseFloat(match[1]) * k[match[2] ? 'meg' : (match[3] ?? match[4] ?? '')];
}
const BAND = [
    '#111111',
    '#7a4a1e',
    '#d42a1e',
    '#f07a10',
    '#f2d21b',
    '#2a9a3a',
    '#2350c8',
    '#8a3ad0',
    '#8d8d8d',
    '#f4f4f4',
  ],
  GOLD = '#c9a227',
  SILVER = '#c0c0c0';
/** Colour bands for a resistor value: two digits, multiplier, tolerance. */
export function bands(v: number): string[] {
  if (!(v > 0)) return [BAND[0], BAND[0], BAND[0], GOLD];
  let e = Math.floor(Math.log10(v)) - 1,
    d = Math.round(v / 10 ** e);
  if (d >= 100) {
    d = Math.round(d / 10);
    e++;
  }
  return [BAND[Math.floor(d / 10)], BAND[d % 10], e >= 0 ? BAND[Math.min(9, e)] : e === -1 ? GOLD : SILVER, GOLD];
}

/** Socket pin for each schematic pin of a tube, by type and unit. Twin triodes follow the 12AX7 or 6SN7 layout; power tubes the 6L6 or EL84 layout. */
export function tubePin(kind: string, model: string, unit: string | undefined, pin: string): number {
  const m = model.toUpperCase().replace(/[\s-]/g, ''),
    oct = /^6S[NL]7|6N[89]S/.test(m);
  if (kind === 'triode')
    return oct
      ? ({ a: unit === 'B' ? 5 : 2, g: unit === 'B' ? 4 : 1, k: unit === 'B' ? 6 : 3 } as any)[pin]
      : ({ a: unit === 'B' ? 1 : 6, g: unit === 'B' ? 2 : 7, k: unit === 'B' ? 3 : 8 } as any)[pin];
  if (kind === 'pentode' && /^(EF86|6267|6J8|6Ж32П)/.test(m)) return ({ a: 6, g2: 8, g1: 9, k: 3 } as any)[pin];
  if (kind === 'pentode')
    return /^(EL84|6BQ5|6P14P|7189)/.test(m)
      ? ({ a: 7, g2: 9, g1: 2, k: 3 } as any)[pin]
      : ({ a: 3, g2: 4, g1: 5, k: 8 } as any)[pin];
  return ({ a: 4, k: 8 } as any)[pin];
}
/** Which socket a tube of this kind and type plugs into: 'octal' or 'noval'. */
export const tubeBase = (kind: string, model: string) => {
  const m = model.toUpperCase().replace(/[\s-]/g, '');
  return kind === 'tdiode' || /^6S[NL]7|6N[89]S|EL34|6CA7|6L6|5881|6V6|KT|6550|7027|7591/.test(m) ? 'octal' : 'noval';
};
/** Rough real sizes (diameter, seated height in mm) for common tubes, so the build is to scale. */
export function tubeSize(kind: string, model: string): [number, number] {
  const m = model.toUpperCase().replace(/[\s-]/g, '');
  const t: [RegExp, [number, number]][] = [
    [/^(KT88|6550|KT120|KT150)/, [52, 118]],
    [/^(EL34|6CA7)/, [34, 105]],
    [/^(6L6|5881|7027)/, [38, 108]],
    [/^6V6/, [33, 80]],
    [/^(5AR4|GZ34|5U4|5Y3)/, [37, 110]],
    [/^(EL84|6BQ5|6P14P)/, [22, 66]],
    [/^6S[NL]7/, [33, 80]],
  ];
  for (const [r, s] of t) if (r.test(m)) return s;
  return tubeBase(kind, model) === 'octal' ? [33, 90] : [22, 49];
}

/** Pins joined into nodes. Every ground symbol is one node. */
export function nets(circuit: Circuit): Map<string, string> {
  const par = new Map<string, string>(),
    key = (end: End) => `${end.part}.${end.pin}`,
    find = (x: string): string => {
      while (par.get(x) !== x) {
        par.set(x, par.get(par.get(x)!)!);
        x = par.get(x)!;
      }
      return x;
    },
    join = (a: string, b: string) => {
      par.set(find(a), find(b));
    };
  for (const part of circuit.parts)
    for (const pin of Object.keys(KIND[part.kind]?.pins ?? {})) par.set(`${part.id}.${pin}`, `${part.id}.${pin}`);
  par.set('GND', 'GND');
  for (const p of circuit.parts) if (p.kind === 'gnd') join(`${p.id}.g`, 'GND');
  for (const wire of circuit.wires) if (par.has(key(wire.a)) && par.has(key(wire.b))) join(key(wire.a), key(wire.b));
  const out = new Map<string, string>();
  for (const k of par.keys()) out.set(k, find(k));
  return out;
}
/** Names a node: GND, B+ (touches a supply's + pin), or N1, N2… */
export function netNames(circuit: Circuit) {
  const n = nets(circuit),
    g = n.get('GND'),
    names = new Map<string, string>();
  let i = 1;
  for (const part of circuit.parts)
    if (part.kind === 'dc') {
      const r = n.get(`${part.id}.+`);
      if (r && r !== g && !names.has(r)) names.set(r, part.value ? `B+ ${part.value}` : 'B+');
    }
  if (g) names.set(g, 'GND');
  for (const r of new Set(n.values())) if (!names.has(r)) names.set(r, `N${i++}`);
  return {
    of: (end: End) => names.get(n.get(`${end.part}.${end.pin}`) ?? '') ?? '',
    root: (end: End) => n.get(`${end.part}.${end.pin}`) ?? '',
  };
}
/** Simple electrical checks. */
export function check(circuit: Circuit): string[] {
  const out: string[] = [],
    used = new Set(circuit.wires.flatMap(wire => [`${wire.a.part}.${wire.a.pin}`, `${wire.b.part}.${wire.b.pin}`]));
  let open = 0;
  for (const part of circuit.parts)
    for (const pin of Object.keys(KIND[part.kind].pins))
      if (
        !used.has(`${part.id}.${pin}`) &&
        !['gnd', 'tag', 'relay', 'canecap', 'ptx', 'crt'].includes(part.kind) &&
        !(part.kind === 'pot' && pin === 'b')
      )
        open++;
  if (open) out.push(`${open} pin${open > 1 ? 's are' : ' is'} not connected to anything.`);
  if (circuit.parts.length && !circuit.parts.some(part => part.kind === 'gnd')) out.push('There is no ground symbol.');
  const refs = new Map<string, number>();
  for (const p of circuit.parts)
    if (p.kind !== 'gnd') {
      const k = p.ref + (p.unit ?? '');
      refs.set(k, (refs.get(k) ?? 0) + 1);
    }
  for (const [k, n] of refs) if (n > 1) out.push(`${k} is used ${n} times.`);
  for (const p of circuit.parts)
    if ((p.kind === 'res' || p.kind === 'cap' || p.kind === 'ecap' || p.kind === 'ind') && !(parseVal(p.value) > 0))
      out.push(`${p.ref} has no value I can read (“${p.value}”).`);
  return out;
}
/** The next free reference, like R3 or V2. */
export function nextRef(circuit: Circuit, kind: string) {
  const pre = KIND[kind].pre;
  if (kind === 'gnd') return 'GND';
  let n = 1;
  const used = new Set(circuit.parts.map(part => part.ref));
  while (used.has(pre + n)) n++;
  return pre + n;
}

/** A log (audio) taper pot: the taper written right after the value ("100k A", "1M log"). A letter further on is a
 *  name ("100k ZERO A" is the trimmer for channel A), and a trimmer drawn as one is linear unless it says "log". */
export const isLogPot = (part: CPart) => {
  const first = part.value.trim().split(/\s+/)[0] ?? '',
    rest = part.value.trim().replace(/^\S+\s*/, '');
  // the taper letter follows a value ("100k A"); after a word ("GRID A", a label for tube A) it is something else
  if (!/^\d/.test(first)) return false;
  if (/trim/i.test(part.sym ?? '') && !/\blog\b/i.test(rest)) return false;
  return /^(A|log|audio)\b/i.test(rest);
};
