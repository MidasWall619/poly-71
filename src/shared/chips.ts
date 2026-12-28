// Integrated circuits and discrete semiconductors from an imported design, simulated from their data:
// which family a part is (op-amp, comparator, timer, OTA, regulator, logic gate, analog switch, sample and hold,
// transistor), which pin does what, and the SPICE text each is built from. The pinouts are the makers' published
// DIP pinouts, used only where the design's own pin names and types agree with them; otherwise the part keeps no model
// and the import report says why. The numbers in the SPICE text all come from the part's data (data sheet, maker model
// or the user's own values), never from here.

export type Family =
  | 'opamp'
  | 'comp'
  | 't555'
  | 'ota'
  | 'reg'
  | 'nreg'
  | 'logic'
  | 'asw'
  | 'sh'
  | 'bjt'
  | 'jfet'
  | 'mos'
  | 'heater'
  | 'digital'
  | 'rnet'
  | 'shunt'
  | 'leds'
  | 'nixie'
  | 'ntc'
  | 'darl'
  | 'dac'
  | 'pwm'
  | 'pump';
export type Gate = 'nor' | 'nand' | 'and' | 'or' | 'xor' | 'inv' | 'schmitt' | 'snand';
/** Each family's name, for messages. */
export const FAMILY_NAME: Record<Family, string> = {
  opamp: 'op-amp',
  comp: 'comparator',
  t555: '555 timer',
  ota: 'transconductance amplifier',
  reg: 'voltage regulator',
  nreg: 'negative voltage regulator',
  logic: 'logic gates',
  asw: 'analog switch',
  sh: 'sample and hold',
  bjt: 'transistor',
  jfet: 'JFET',
  mos: 'MOSFET',
  heater: 'tube heater',
  digital: 'logic',
  rnet: 'resistor network',
  shunt: 'shunt voltage reference',
  leds: 'LED display',
  nixie: 'nixie tube',
  ntc: 'thermistor',
  darl: 'transistor array',
  dac: 'digital-to-analog converter',
  pwm: 'switching regulator controller',
  pump: 'charge pump converter',
};
export interface Chip {
  family: Family;
  /** each section's pins by role ("+", "-", "out"; "a", "b", "y"; ...) */
  units: Record<string, string>[];
  /** pins all sections share ("V+", "V-", "VDD", "VSS", "GND") */
  shared: Record<string, string>;
  /** where the pinout comes from */
  from: string;
  gate?: Gate;
  /** an analog switch's channels: on when the control is high (true) or low (false) */
  onHigh?: boolean;
  /** logic: the function in logic.ts; a resistor network: each resistor's two pins; a DAC: its bits */
  fn?: string;
  /** a DAC's bit count, a display's segment kind ('ca' common anode, 'cc' common cathode) */
  n?: number;
  common?: 'ca' | 'cc';
}
export interface PinIn {
  pin: string;
  fn: string;
  type?: string;
}

const T = (fam: Family, units: Record<string, string>[], shared: Record<string, string>, from: string, more: Partial<Chip> = {}): Chip => ({
  family: fam,
  units,
  shared,
  from,
  ...more,
});
const dual = (fam: Family, from: string) =>
  T(fam, [{ out: '1', '-': '2', '+': '3' }, { out: '7', '-': '6', '+': '5' }], { 'V-': '4', 'V+': '8' }, from);
const quad = (fam: Family, from: string) =>
  T(
    fam,
    [
      { out: '1', '-': '2', '+': '3' },
      { out: '7', '-': '6', '+': '5' },
      { out: '8', '-': '9', '+': '10' },
      { out: '14', '-': '13', '+': '12' },
    ],
    { 'V+': '4', 'V-': '11' },
    from,
  );
const gates4000 = (gate: Gate, from: string) =>
  T(
    'logic',
    [
      { a: '1', b: '2', y: '3' },
      { a: '5', b: '6', y: '4' },
      { a: '8', b: '9', y: '10' },
      { a: '12', b: '13', y: '11' },
    ],
    { VDD: '14', VSS: '7' },
    from,
    { gate },
  );
const hex = (gate: Gate, from: string) =>
  T(
    'logic',
    [
      { a: '1', y: '2' },
      { a: '3', y: '4' },
      { a: '5', y: '6' },
      { a: '9', y: '8' },
      { a: '11', y: '10' },
      { a: '13', y: '12' },
    ],
    { VDD: '14', VSS: '7' },
    from,
    { gate },
  );

/** Known parts by number, with the maker's pinout. */
const KNOWN: [RegExp, () => Chip][] = [
  [/^(TL07[2]|TL06[2]|TL08[2]|NE5532|LM358|MC1458|RC4558)/i, () => dual('opamp', "the maker's data sheet (dual op-amp, DIP-8)")],
  [/^(OP-?0?7|OP-?2[27]|OP-?37)/i, () => T('opamp', [{ out: '6', '-': '2', '+': '3' }], { 'V+': '7', 'V-': '4' }, "the maker's data sheet (single op-amp, DIP-8)")],
  [/^(TL07[4]|TL06[4]|TL08[4]|LM324)/i, () => quad('opamp', "the maker's data sheet (quad op-amp, DIP-14)")],
  [/^(LM393|LM2903)/i, () => dual('comp', "the maker's data sheet (dual comparator, DIP-8)")],
  [
    /^(LM339|LM2901)/i,
    () =>
      T(
        'comp',
        [
          { out: '2', '-': '4', '+': '5' },
          { out: '1', '-': '6', '+': '7' },
          { out: '14', '-': '8', '+': '9' },
          { out: '13', '-': '10', '+': '11' },
        ],
        { 'V+': '3', GND: '12' },
        "Texas Instruments LM339 data sheet (DIP-14)",
      ),
  ],
  [/^LM311/i, () => T('comp', [{ out: '7', '+': '2', '-': '3', emit: '1' }], { 'V+': '8', 'V-': '4' }, 'Texas Instruments LM311 data sheet (DIP-8)')],
  [
    /^(ICM7555|NE555|LM555|TLC555|LMC555)/i,
    () =>
      T('t555', [{ trig: '2', out: '3', rst: '4', cont: '5', thres: '6', dis: '7' }], { GND: '1', VDD: '8' }, "the maker's data sheet (555 timer, DIP-8)"),
  ],
  [
    /^LM13700/i,
    () =>
      T(
        'ota',
        [
          { abc: '1', dbias: '2', '+': '3', '-': '4', out: '5', bin: '7', bout: '8' },
          { abc: '16', dbias: '15', '+': '14', '-': '13', out: '12', bin: '10', bout: '9' },
        ],
        { 'V-': '6', 'V+': '11' },
        'Texas Instruments LM13700 data sheet (DIP-16)',
      ),
  ],
  [/^(CD4001|HEF4001|MC14001)(B|BE|BCP|UB)?$/i, () => gates4000('nor', "the maker's data sheet (quad 2-input NOR, DIP-14)")],
  [/^(CD4011|HEF4011|MC14011)(B|BE|BCP|UB)?$/i, () => gates4000('nand', "the maker's data sheet (quad 2-input NAND, DIP-14)")],
  [/^(CD4071|HEF4071|MC14071)(B|BE|BCP|UB)?$/i, () => gates4000('or', "the maker's data sheet (quad 2-input OR, DIP-14)")],
  [/^(CD4081|HEF4081|MC14081)(B|BE|BCP|UB)?$/i, () => gates4000('and', "the maker's data sheet (quad 2-input AND, DIP-14)")],
  [/^(CD4069|HEF4069|MC14069)(B|BE|BCP|UB)?$/i, () => hex('inv', "the maker's data sheet (hex inverter, DIP-14)")],
  [/^(CD40106|HEF40106|MC14106)(B|BE|BCP|UB)?$/i, () => hex('schmitt', "the maker's data sheet (hex Schmitt inverter, DIP-14)")],
  [/^LF398/i, () => T('sh', [{ in: '3', out: '5', ch: '6', logic: '8', ref: '7' }], { 'V+': '1', 'V-': '4' }, 'Texas Instruments LF398 data sheet (DIP-8)')],
];
const DESIGN = 'the pin names in the design';

/** The family and pin roles of a part, from its number and the design's pins; null if it isn't one of these, or a
 *  string saying why its pins can't be trusted. */
export function chipOf(value: string, sym: string, pins: PinIn[]): Chip | string | null {
  const v = value.trim().toUpperCase(),
    s = sym.toUpperCase(),
    have = new Map(pins.map(q => [q.pin, q])),
    byName = new Map(pins.filter(q => q.fn).map(q => [normPin(q.fn), q.pin]));
  // transistors: the symbol names the type and the pins say which is which
  const tri = (fam: Family, roles: string[]) => {
    const u: Record<string, string> = {};
    for (const r of roles) {
      const p = byName.get(r.toUpperCase());
      if (!p) return `its pins (${pins.map(q => q.fn || q.pin).join(', ')}) don't name ${roles.join(', ')}`;
      u[r.toLowerCase()] = p;
    }
    return T(fam, [u], {}, DESIGN);
  };
  if (/^(NPN|PNP|Q_NPN|Q_PNP)/.test(s)) return tri('bjt', ['C', 'B', 'E']);
  if (/^(NJFET|PJFET|Q_NJFET|Q_PJFET)/.test(s)) return tri('jfet', ['D', 'G', 'S']);
  if (/^(NMOS|PMOS|Q_NMOS|Q_PMOS)/.test(s) || (/^IRF/.test(v) && byName.has('G'))) return tri('mos', ['D', 'G', 'S']);
  // regulators: the symbol names the pins
  if (/^(LM317|LM338|LM350)/.test(v)) {
    const u = { adj: byName.get('ADJ'), out: byName.get('OUT') ?? byName.get('VO'), in: byName.get('IN') ?? byName.get('VI') };
    return u.adj && u.out && u.in ? T('reg', [u as Record<string, string>], {}, DESIGN) : "its pins don't name ADJ, OUT and IN";
  }
  if (/^(MC79L|LM79L|L79|MC79|LM79|MC78|LM78|L78)/.test(v)) {
    const u = { gnd: byName.get('GND'), out: byName.get('OUT') ?? byName.get('VO'), in: byName.get('IN') ?? byName.get('VI') };
    return u.gnd && u.out && u.in
      ? T(/79/.test(v) ? 'nreg' : 'reg', [u as Record<string, string>], {}, DESIGN)
      : "its pins don't name GND, OUT and IN";
  }
  // DG211 and DG212: named pins IN1..4, S1..4, D1..4
  if (/^DG21[12]/.test(v)) {
    const units: Record<string, string>[] = [];
    for (let k = 1; k <= 4; k++) {
      const u = { ctl: byName.get(`IN${k}`), a: byName.get(`S${k}`), b: byName.get(`D${k}`) };
      if (!u.ctl || !u.a || !u.b) return `its pins don't name IN${k}, S${k} and D${k}`;
      units.push(u as Record<string, string>);
    }
    const shared: Record<string, string> = {};
    for (const k of ['V+', 'V-', 'GND', 'VL']) if (byName.get(k)) shared[k] = byName.get(k)!;
    // DG211: on for a low input; DG212: on for a high one (Vishay DG211/DG212 data sheet, truth table)
    return T('asw', units, shared, DESIGN + ' (DG211/DG212 truth table)', { onHigh: /^DG212/.test(v) });
  }
  // CD4051B and CD4053B: by their own pin names only
  if (/^CD405[13]/.test(v)) {
    // CD4053B named as in TI's sheet and KiCad's symbol: switch X (X0 or X1) by A, Y by B, Z by C
    const want = /^CD4051/.test(v)
      ? ['X', 'A', 'B', 'C', 'INH', 'VDD', 'VSS', 'VEE', ...Array.from({ length: 8 }, (_, i) => `X${i}`)]
      : ['INH', 'VDD', 'VSS', 'VEE', 'A', 'B', 'C', 'X', 'X0', 'X1', 'Y', 'Y0', 'Y1', 'Z', 'Z0', 'Z1'];
    if (!want.every(k => byName.has(k)))
      return `its pins (${pins.map(q => q.fn || q.pin).join(', ')}) aren't named as in the maker's sheet, so which is which can't be told: send its pinout`;
    const g = (k: string) => byName.get(k)!;
    const shared = { VDD: g('VDD'), VSS: g('VSS'), VEE: g('VEE'), INH: g('INH') };
    if (/^CD4051/.test(v))
      return T('asw', Array.from({ length: 8 }, (_, i) => ({ a: g('X'), b: g(`X${i}`), sel: String(i), A: g('A'), B: g('B'), C: g('C') })), shared, DESIGN, { onHigh: true });
    return T(
      'asw',
      (
        [
          ['X', 'A'],
          ['Y', 'B'],
          ['Z', 'C'],
        ] as const
      ).flatMap(([sw, ctl]) => [
        { a: g(sw), b: g(`${sw}0`), sel: '0', A: g(ctl) },
        { a: g(sw), b: g(`${sw}1`), sel: '1', A: g(ctl) },
      ]),
      shared,
      DESIGN,
      { onHigh: true },
    );
  }
  // 74HC gates: pins named 1A, 1B, 1Y and so on
  const hc = /^(SN|CD|MC)?74(HCT?|LS|AC|ACT|HC)(00|02|04|08|14|32|86|132)\b/.exec(v);
  if (hc) {
    const gate: Gate = ({ '00': 'nand', '02': 'nor', '04': 'inv', '08': 'and', '14': 'schmitt', '32': 'or', '86': 'xor', '132': 'nand' } as Record<string, Gate>)[hc[3]];
    const units: Record<string, string>[] = [];
    for (let k = 1; k <= 6; k++) {
      const a = byName.get(`${k}A`),
        y = byName.get(`${k}Y`);
      if (!a || !y) break;
      units.push({ a, y, ...(byName.get(`${k}B`) ? { b: byName.get(`${k}B`)! } : {}) });
    }
    const vdd = byName.get('VCC') ?? byName.get('VDD'),
      vss = byName.get('GND') ?? byName.get('VSS');
    if (!units.length || !vdd || !vss) return "its pins aren't named 1A, 1B, 1Y …, VCC and GND";
    return T('logic', units, { VDD: vdd, VSS: vss }, DESIGN, { gate: hc[3] === '132' ? 'snand' : gate });
  }
  const known = KNOWN.find(([re]) => re.test(v));
  if (!known) return null;
  const chip = known[1]();
  // the design's pin names and types must agree with the pinout wherever it gives them
  const roleName: Record<string, string[]> = {
    '+': ['+'],
    '-': ['-'],
    'V+': ['V+', 'VCC', 'VDD', 'V+'],
    'V-': ['V-', 'VEE', 'GND', 'VSS'],
    VDD: ['VDD', 'VCC'],
    VSS: ['VSS', 'GND'],
    GND: ['GND', 'V-', 'VSS'],
    trig: ['TRIG', 'TR'],
    out: ['OUT', 'Q'],
    rst: ['RST_N', 'RST', 'RESET', 'RESET_N', 'R'],
    cont: ['CONT', 'CV', 'CTRL'],
    thres: ['THRES', 'THR', 'TH'],
    dis: ['DISCH', 'DIS'],
    dbias: ['DIODE_BIAS'],
  };
  const outRole = /^(out|y|bout)$/,
    inRole = /^(\+|-|a|b|trig|thres|rst|abc|bin|in|logic)$/;
  const bad: string[] = [];
  const check = (role: string, pin: string) => {
    const q = have.get(pin);
    if (!q) return bad.push(`pin ${pin} (${role}) isn't in the design`);
    const fn = normPin(q.fn);
    if (fn && roleName[role] && !roleName[role].includes(fn)) bad.push(`pin ${pin} is named ${q.fn}, the pinout has ${role}`);
    if (q.type && outRole.test(role) && /^input$/.test(q.type)) bad.push(`pin ${pin} is an input in the design, the pinout has an output`);
    if (q.type && inRole.test(role) && /^(output|power_out)$/.test(q.type)) bad.push(`pin ${pin} is an output in the design, the pinout has an input`);
  };
  for (const u of chip.units) for (const [r, p] of Object.entries(u)) check(r, p);
  for (const [r, p] of Object.entries(chip.shared)) check(r, p);
  if (bad.length) return `its pins don't match ${chip.from}: ${bad.slice(0, 3).join('; ')}`;
  return chip;
}

/** A design's pin name as a role: braces and markup off ("V^{+}" is V+), a bar as _N ("~{RST}" is RST_N, "CLR_n" CLR_N). */
export const normPin = (n: string) =>
  n
    .replace(/~\{([^}]*)\}/g, '$1_N')
    .replace(/[\^_]\{([^}]*)\}/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/_n$/, '_N')
    .toUpperCase();
/** The pins each section uses, and all of them in the order the SPICE text names them. */
export const chipPins = (c: Chip) => [...new Set([...c.units.flatMap(u => Object.values(u)), ...Object.values(c.shared)])];

// ---------- SPICE text for each family, from the part's data ----------
type D = (key: string) => number;
type Has = (key: string) => boolean;
const LN2 = Math.LN2;
const n = (x: number) => (Object.is(x, -0) ? '0' : String(+x.toPrecision(10)));

/** A factor from 0 to 1 that is 1 once node a is above node b by `over` volts: a transistor in series can only pass
 *  current while it has voltage across it, and a part draws its supply current only once it has a supply. */
const ON = (a: string, b: string, over = 0.1) => `min(max(V(${a},${b})/${over},0),1)`;
/** One op-amp section: offset, bias currents, a gain stage with its dominant pole and slew limit, outputs that stop
 *  short of each supply, and an output stage through the output resistance that sources from V+ and sinks to V−. */
// The output stage sources or sinks only toward the gain node, so an output with nothing on it (an unused section of
// a dual or quad) had no conductance at all where its two halves meet, and Newton chattered between them. A 100 Mohm
// bleed to a copy of the gain node gives every output a defined voltage; against any real load it is nothing.
export function opampText(d: D): string {
  const C = 1e-9,
    gm = 2 * Math.PI * d('gbw') * 1e6 * C,
    imax = d('sr') * 1e6 * C,
    r1 = (d('aol') * 1e3) / gm;
  return `.subckt FFOPAMP inp inn out vp vn
Ibp inp 0 ${n(d('ib') * 1e-9)}
Ibn inn 0 ${n(d('ib') * 1e-9)}
B1 0 x I=max(min((V(inp)-${n(d('vos') * 1e-3)}-V(inn))*${n(gm)},${n(imax)}),${n(-imax)})
C1 x 0 ${C}
R1 x 0 ${n(r1)}
Bcl 0 x I=10*(max(V(vn)+${n(d('hn'))}-V(x),0)-max(V(x)-V(vp)+${n(d('hp'))},0))
Bso vp out I=max(V(x)-V(out),0)/${n(d('ro'))}*${ON('vp', 'out')}
Bsi out vn I=max(V(out)-V(x),0)/${n(d('ro'))}*${ON('out', 'vn')}
Bq vp vn I=${n(d('isup') * 1e-3)}*${ON('vp', 'vn', 1)}
Bxo xo 0 V=V(x)
Rbl xo out 100Meg
.ends
`;
}
/** One open-collector comparator section: offset, bias, a gain stage, the response time as a lag, and the output
 *  transistor as a conductance up to 1/ron, plus its leakage. emit is the output transistor's emitter (GND, or the
 *  LM311's own emitter pin). */
export function compText(d: D): string {
  const tau = (d('tresp') * 1e-6) / LN2;
  return `.subckt FFCOMP inp inn out emit vp
Ibp inp 0 ${n(d('ib') * 1e-9)}
Ibn inn 0 ${n(d('ib') * 1e-9)}
Bg 0 gd I=(0.5+0.5*tanh((V(inn)-V(inp)+${n(d('vio') * 1e-3)})*${n(d('avd') * 1e3)}))*1e-3
Rg gd 0 1k
Clag gd 0 ${n(tau / 1e3)}
Bo out emit I=V(gd)*V(out,emit)/${n(d('ron'))}+${n(d('ileak') * 1e-9)}
Bq vp emit I=${n(d('isup') * 1e-3)}*${ON('vp', 'emit', 1)}
.ends
`;
}
/** A 555 timer: the control voltage from a divider, the trigger and threshold comparators, the flip-flop (reset pin
 *  first, then trigger, then threshold), output and discharge transistors, and the switching time as a lag. At the
 *  operating point (before any time has passed) the flip-flop is taken as reset: an astable has no steady state, and
 *  a real part powers up either way. */
export function t555Text(d: D): string {
  // the flip-flop is a latch that changes state only between steps (a switch with hysteresis): a flip-flop inside
  // the Newton solve chattered when trigger or threshold sat at their level, and a smooth one settled the timing
  // capacitor at the threshold. Trigger wins over threshold, reset over both, as in the data sheet's function table.
  const vth = d('vth') / 100,
    k = d('vtrig') / d('vth'),
    tau = (d('trf') * 1e-9) / 2.2,
    rstOn = `V(rst,gnd)>${n(d('vrst'))}`;
  return `.subckt FF555 gnd trig out rst cont thres dis vdd
Bc cv gnd V=V(vdd,gnd)*${n(vth)}
Rcv cv cont ${n(d('rcv') * 1e3)}
${LATCH_MODEL}${latch('q', `(time>0)&&(${rstOn})&&(V(trig,gnd)<V(cont,gnd)*${n(k)})`, `(time<=0)||(V(rst,gnd)<=${n(d('vrst'))})||(V(thres,gnd)>V(cont,gnd))`)}Bq gnd qd I=V(q)*1e-3
Rq qd gnd 1k
Clag qd gnd ${n(tau / 1e3)}
Bh vdd out I=max(min(V(qd,gnd),1),0)*V(vdd,out)/${n(d('roh'))}
Bl out gnd I=max(min(1-V(qd,gnd),1),0)*V(out,gnd)/${n(d('rol'))}
Bd dis gnd I=max(min(1-V(qd,gnd),1),0)*V(dis,gnd)/${n(d('rdis'))}
Biq vdd gnd I=${n(d('idd') * 1e-6)}*${ON('vdd', 'gnd', 1)}
.ends
`;
}
/** A positive regulator: a pass element from IN that holds OUT at vref above ADJ (adjustable) or vo above GND
 *  (fixed), at most the dropout below IN; it sources only, as a series regulator does. ADJ (or GND) gives its current. */
export function regText(d: D, has: Has): string {
  const adj = has('vref'),
    ref = adj ? 'adj' : 'gnd',
    v = adj ? d('vref') : d('vo'),
    iref = adj ? d('iadj') * 1e-6 : d('iq') * 1e-3;
  return `.subckt FFREG in out ${ref}
Bo in out I=max(min(V(${ref})+${n(v)},V(in)-${n(d('vdo'))})-V(out),0)/0.001*${ON('in', 'out')}
Bref ${adj ? 'out adj' : 'in gnd'} I=${n(iref)}*${ON('in', 'out', 1)}
.ends
`;
}
/** A negative regulator (79xx): a pass element to IN that holds OUT at vo (negative) from GND, at least the dropout
 *  above IN; it sinks only. */
export function nregText(d: D, has: Has = () => false): string {
  // adjustable (LM337): OUT held vref (negative) from ADJ, the adjust current out of ADJ; fixed: vo from GND
  const adj = has('vref'),
    ref = adj ? 'adj' : 'gnd';
  return `.subckt FFNREG in out ${ref}
Bo out in I=max(V(out)-max(V(${ref})+${n(adj ? d('vref') : d('vo'))},V(in)+${n(d('vdo'))}),0)/0.001*${ON('out', 'in')}
Bq ${adj ? 'adj out' : 'gnd in'} I=${n(adj ? d('iadj') * 1e-6 : d('iq') * 1e-3)}*${ON(adj ? 'out' : 'gnd', 'in', 1)}
.ends
`;
}
/** A shunt reference (TL431): the cathode sinks as much current as holds REF at vref above the anode, through the
 *  dynamic impedance; it only sinks, and only while the cathode is above the anode. */
export function shuntText(d: D): string {
  return `.subckt FFSHUNT ref a k
Bk k a I=max(V(ref,a)-${n(d('vref'))},0)/${n(d('zka'))}*${ON('k', 'a', 0.5)}+${n(d('ioff') * 1e-6)}
Ir ref a ${n(d('iref') * 1e-6)}
.ends
`;
}
/** One channel of a Darlington array (ULN2003A): input current through its input resistance above v0, output
 *  current rising gm per volt above v0, limited by the saturation line, and the clamp diode to COM. */
export function darlText(d: D): string {
  // the clamp diode through its one data point, as an N = 2 junction (N is generic)
  const nvt = 2 * 0.0258646,
    is = (d('ifc') * 1e-3) / Math.exp(d('vfc') / nvt);
  return `.subckt FFDARL i o gnd com
Bi i gnd I=max(V(i,gnd)-${n(d('v0'))},0)/${n(d('rin') * 1e3)}
Bo o gnd I=min(max(V(i,gnd)-${n(d('v0'))},0)*${n(d('gm'))},max(V(o,gnd)-${n(d('vsat'))},0)/${n(d('rsat'))}+1e-9*V(o,gnd))
Dc o com DCL
.model DCL D(IS=${n(is)} N=2)
.ends
`;
}
/** A current-output DAC (AD7524, AD7541): the ladder draws V(REF)/R from REF and splits it between OUT1 (the code's
 *  share) and OUT2 (the rest); the feedback resistor RFB is R. Each bit is read against the logic threshold; the
 *  AD7524's input latch is taken as transparent. */
export function dacText(d: D, nb: number): string {
  const R = d('rlad') * 1e3,
    vth = d('vth'),
    code = Array.from({ length: nb }, (_, k) => `((V(b${k},gnd)>${vth})?${2 ** k}:0)`).join('+');
  return `.subckt FFDAC out1 out2 ref rfb gnd ${Array.from({ length: nb }, (_, k) => `b${k}`).join(' ')}
Bc c 0 V=(${code})/${2 ** nb}
B1 ref out1 I=V(ref,out1)/${n(R)}*V(c)
B2 ref out2 I=V(ref,out2)/${n(R)}*(1-V(c))
Rf rfb out1 ${n(R)}
.ends
`;
}
/** A set-reset latch whose output node (0 or 1 V) keeps its state from step to step: a switch with hysteresis, its
 *  control 2 V to set, −2 V to reset and 0 V to hold. The state changes after the step that sets or resets it. */
const latch = (q: string, set: string, reset: string) => `B${q}c ${q}c 0 V=(${set})?2:((${reset})?-2:0)
S${q} one ${q} ${q}c 0 FFLATCH
R${q} ${q} 0 1e6
`;
const LATCH_MODEL = `V1one one 0 1
.model FFLATCH SW(VT=0 VH=1 RON=1 ROFF=1e12)
`;
/** A TL494: the oscillator charges CT from RT's current up to the sawtooth peak and then empties it, at f = k/(RT·CT);
 *  the dead-time comparator holds the outputs off while the sawtooth is below DTC plus the inherent dead time; the
 *  PWM comparator holds them off while it is below FEEDBACK; the two error amplifiers (gain and bandwidth) drive
 *  FEEDBACK through diodes, against its sink current; a flip-flop alternates the outputs when OUTCTRL is high (push-pull)
 *  or drives both together when low; each output transistor switches C to E at its saturation; REF is the 5 V
 *  reference. The sawtooth's low end is taken as 0 V. */
export function tl494Text(d: D): string {
  const vs = d('vsaw'),
    dead = 1 - d('dmax') / 50, // the share of each period both outputs are off with DTC at 0 V
    A = 10 ** (d('aol') / 20),
    fp = (d('gbw') * 1e3) / A,
    C = 1e-9,
    R = 1 / (2 * Math.PI * fp * C),
    ron = d('vsat') / (d('isat') * 1e-3);
  return `.subckt FF494 in1p in1m in2p in2m fb dtc ct rt c1 e1 c2 e2 oc ref vcc gnd
* reference: 5 V while the supply allows
Bref ref gnd I=max(min(${n(d('vref'))},V(vcc,gnd)-1.5)-V(ref,gnd),0)/0.01*${ON('vcc', 'gnd', 1)}
Bq vcc gnd I=${n(d('iq') * 1e-3)}*${ON('vcc', 'gnd', 1)}
* oscillator: RT held at the voltage that makes f = k/(RT CT) with a ${n(vs)} V sawtooth
Vrs rt rti 0
Brt rti gnd I=(V(rti,gnd)-${n(vs * d('kosc'))})/1
Bct gnd ct I=((V(dis)>0.5)?-V(ct,gnd)/10:max(-I(Vrs),0))*${ON('ref', 'gnd', 1)}
* the discharge transistor can't take CT below its emitter: CT held at 0 V from below
Bcl gnd ct I=max(-V(ct,gnd),0)*1000
${LATCH_MODEL}* the reset: from the sawtooth's peak until CT is empty
${latch('dis', `V(ct,gnd)>${n(vs)}`, 'V(ct,gnd)<0.01')}* error amplifiers: one pole, outputs through diodes onto FEEDBACK
Be1 x1 0 I=(V(in1p)-V(in1m))*${n(A / R)}
R1 x1 0 ${n(R)}
C1 x1 0 ${C}
Be2 x2 0 I=(V(in2p)-V(in2m))*${n(A / R)}
R2 x2 0 ${n(R)}
C2 x2 0 ${C}
Bf1 gnd fb I=max(min(V(x1),V(ref,gnd))-V(fb,gnd),0)/100
Bf2 gnd fb I=max(min(V(x2),V(ref,gnd))-V(fb,gnd),0)/100
Bs fb gnd I=${n(d('isink') * 1e-3)}*min(max(V(fb,gnd)/0.2,0),1)
* comparators: outputs on while the sawtooth is above both DTC (plus the inherent dead time) and FEEDBACK
Bon on 0 V=((V(ct,gnd)>V(dtc,gnd)+${n(dead * vs)})&&(V(ct,gnd)>V(fb,gnd))&&(V(dis)<0.5))?1:0
* flip-flop: toggles at each sawtooth reset (master takes the flip while the reset lasts, the output takes it after)
${latch('mq', '(V(dis)>0.5)&&(V(tq)<0.5)', '(V(dis)>0.5)&&(V(tq)>0.5)')}${latch('tq', '(V(dis)<0.5)&&(V(mq)>0.5)', '(V(dis)<0.5)&&(V(mq)<0.5)')}B1on s1 0 V=V(on)*((V(oc,gnd)>2.5)?((V(tq)>0.5)?1:0):1)
B2on s2 0 V=V(on)*((V(oc,gnd)>2.5)?((V(tq)>0.5)?0:1):1)
Bo1 c1 e1 I=V(s1)*V(c1,e1)/${n(ron)}+1e-9*V(c1,e1)
Bo2 c2 e2 I=V(s2)*V(c2,e2)/${n(ron)}+1e-9*V(c2,e2)
.ends
`;
}
/** An MC34063: CT charges at ichg and empties at idis across the oscillator swing; the comparator (FB below vref)
 *  sets the latch while CT charges, and the latch resets as CT starts to empty; the current limit (VCC above IPK by
 *  vipk) ends a charge early; the output switch (SW_C to SW_E) and its driver (DRV_C) are on with the latch, each at
 *  its saturation. The swing's low end is taken as 0.75 V (the data sheet gives only the swing). */
export function mc34063Text(d: D): string {
  const lo = 0.75,
    hi = lo + d('vosc'),
    ron = d('vsat') / (d('isat') * 1e-3);
  return `.subckt FF34063 swc swe ct fb ipk drvc vcc gnd
Bq vcc gnd I=${n(d('iq') * 1e-3)}*${ON('vcc', 'gnd', 1)}
Bct gnd ct I=((V(dn)>0.5)?-${n(d('idis') * 1e-6)}:${n(d('ichg') * 1e-6)})*${ON('vcc', 'gnd', 2)}
${LATCH_MODEL}* the discharge: from CT's top threshold (or the current limit) down to its bottom one
${latch('dn', `(V(ct,gnd)>${n(hi)})||(V(vcc,ipk)>${n(d('vipk') * 1e-3)})`, `V(ct,gnd)<${n(lo)}`)}* the output latch: set while CT charges and FB is below the reference, reset as the discharge starts
${latch('ld', `(V(dn)<0.5)&&(V(fb,gnd)<${n(d('vref'))})`, 'V(dn)>0.5')}Bsw swc swe I=V(ld)*V(swc,swe)/${n(ron)}+1e-9*V(swc,swe)
Bdr drvc swe I=V(ld)*V(drvc,swe)/${n(ron * 10)}
.ends
`;
}
/** An ICL7660: its oscillator swaps two pairs of switches at fosc: CAP+ to V+ with CAP− to GND, then CAP+ to GND with
 *  CAP− to VOUT. Each switch is a quarter of the output source resistance. OSC and LV are left as they are. */
export function pumpText(d: D): string {
  const r = d('rout') / 4,
    f = d('fosc') * 1e3;
  return `.subckt FF7660 capp capm out vdd gnd
Bq vdd gnd I=${n(d('iq') * 1e-6)}*${ON('vdd', 'gnd', 1)}
Bph p 0 V=(sin(${n(2 * Math.PI * f)}*time)>0)?1:0
B1 vdd capp I=V(p)*V(vdd,capp)/${n(r)}
B3 capm gnd I=V(p)*V(capm,gnd)/${n(r)}
B2 capp gnd I=(1-V(p))*V(capp,gnd)/${n(r)}
B4 out capm I=(1-V(p))*V(out,capm)/${n(r)}
.ends
`;
}
/** One logic gate section: inputs read against a threshold between the low and high input levels (a Schmitt input
 *  against its two thresholds), the propagation delay as a lag, and an output resistance to either supply. */
export function gateText(d: D, gate: Gate, two: boolean): string {
  // Each input is read as a steep smooth step, 0.5 + 0.5 tanh((V - threshold) / w) with w a two-hundredth of the
  // supply (a gain of about 100 at the threshold, as a CMOS gate's), and the logic is that step's algebra (NAND is
  // 1 - a b). A hard step chattered when an input sat at its threshold (a supply coming up, a slow edge): the output
  // flipped every Newton iteration and the step could only be taken at nanoseconds.
  const vth = gate === 'schmitt' || gate === 'snand' ? 0 : (d('vil') + d('vih')) / 200,
    tau = (d('tpd') * 1e-9) / LN2,
    w = 'max(V(vdd,vss),1)/200',
    st = (x: string, th: string) => `(0.5+0.5*tanh((V(${x},vss)-V(vdd,vss)*${th})/(${w})))`,
    hi = (x: string) => st(x, n(vth));
  let f: string;
  if (gate === 'schmitt') f = `1-${st('a', `((V(qd,vss)>0.5)?${n(d('vtn') / 100)}:${n(d('vtp') / 100)})`)}`;
  else if (gate === 'snand') {
    // Schmitt inputs (74HC132): while the output is low both inputs are high, so they fall at the falling threshold;
    // while it is high they rise at the rising one
    const th = `((V(qd,vss)<0.5)?${n(d('vtn') / 100)}:${n(d('vtp') / 100)})`;
    f = `1-${st('a', th)}*${st(two ? 'b' : 'a', th)}`;
  } else {
    const a = hi('a'),
      b = two ? hi('b') : a;
    f = {
      nor: `(1-${a})*(1-${b})`,
      or: `1-(1-${a})*(1-${b})`,
      nand: `1-${a}*${b}`,
      and: `${a}*${b}`,
      xor: `${a}+${b}-2*${a}*${b}`,
      inv: `1-${a}`,
    }[gate];
  }
  return `.subckt FFGATE ${two ? 'a b' : 'a'} y vdd vss
Bq vss qd I=(${f})*1e-3
Rq qd vss 1k
Clag qd vss ${n(tau / 1e3)}
Bh vdd y I=max(min(V(qd,vss),1),0)*V(vdd,y)/${n(d('rout'))}
Bl y vss I=max(min(1-V(qd,vss),1),0)*V(y,vss)/${n(d('rout'))}
.ends
`;
}
/** One analog switch channel: a conductance between a and b, on for the control above (or below) its threshold. */
export function switchText(d: D, onExpr: string, ctlNodes: string[], name = 'FFSW'): string {
  const tau = (d('ton') * 1e-9) / LN2;
  return `.subckt ${name} a b ${ctlNodes.join(' ')}
Bq 0 qd I=(${onExpr})*1e-3
Rq qd 0 1k
Clag qd 0 ${n(tau / 1e3)}
Bs a b I=(max(min(V(qd),1),0)/${n(d('ron'))}+${n(1 / (d('roff') * 1e6))})*V(a,b)
.ends
`;
}
/** A sample and hold (LF398): input follower, the charging switch into the hold capacitor while LOGIC is above
 *  REF by the threshold, the leak and the output follower. The followers' swing limits aren't in its data sheet's
 *  tables, so the output isn't clipped. */
export function shText(d: D): string {
  return `.subckt FFSH in out ch logic ref vp vn
Ib in 0 ${n(d('ib') * 1e-9)}
Bs ch 0 I=((V(logic,ref)>${n(d('vlt'))})?1:0)*max(min((V(ch)-V(in)+${n(d('vos') * 1e-3)})/${n(d('ron'))},${n(d('ichg') * 1e-3)}),${n(-d('ichg') * 1e-3)})
Il ch 0 ${n(d('ileak') * 1e-12)}
Bso vp out I=max(V(ch)-V(out),0)/${n(d('ro'))}*${ON('vp', 'out')}
Bsi out vn I=max(V(out)-V(ch),0)/${n(d('ro'))}*${ON('out', 'vn')}
Bq vp vn I=${n(d('isup') * 1e-3)}*${ON('vp', 'vn', 1)}
Bxo xo 0 V=V(ch)
Rbl xo out 100Meg
.ends
`;
}

/** A twin triode's heater (noval 9A base: pins 4 and 5, centre tap 9) as its two halves, each a resistor at the
 *  heater's working (hot) resistance: half the series heater voltage over the heater current. Warm-up isn't modelled. */
export function heaterChip(pins: PinIn[]): Chip | null {
  const have = new Set(pins.map(q => q.pin));
  return ['4', '5', '9'].every(p => have.has(p)) && have.size === 3
    ? T('heater', [{ a: '4', ct: '9', b: '5' }], {}, 'the noval 9A base (heater 4 and 5, centre tap 9)')
    : null;
}
