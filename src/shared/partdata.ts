// Every number the simulator, the checks and spectrum vision need beyond a part's own value, as data with its source.
// Nothing here is ever assumed: a value that isn't filled in stops whatever needs it, and says which part and value.
// Values come from a library by part type (one entry fills every part of that type), or from the part itself
// (a measured tube, say), which wins.
import { MYK, isLogPot, isZener, type Circuit, type CPart } from './circuit';

/** What a value is used for. 'sim' is any simulation; the rest only when that analysis or setting is in use. */
export type Use = 'sim' | 'sat' | 'hum' | 'noise' | 'em' | 'rating' | 'mc';
/** What each use of part data is called on screen. */
export const USE_NAME: Record<Use, string> = {
  sim: 'simulation',
  sat: 'transformer core saturation',
  hum: 'hum pickup',
  noise: 'noise analysis',
  em: 'spectrum vision',
  rating: 'rating checks',
  mc: 'tolerance runs',
};
/**
 * One value a part can carry: its key, label, unit, which analyses use it (uses), and where it's found (where, shown
 * to the person). when limits it to parts it applies to. zero says what 0 means, where 0 is allowed.
 */
export interface Def {
  key: string;
  label: string;
  unit: string;
  uses: Use[];
  where: string;
  text?: boolean;
  zero?: string;
  /** Never asked for as missing (another value stands in for it), but shown with the part's data to fill in. */
  optional?: boolean;
  when?: (p: CPart, x: Ctx, val: (key: string) => DataVal | undefined) => boolean;
}
/** Facts about a part that decide which values it needs: what its tube model covers, which ratings are known, and so on. */
export interface Ctx {
  model?: { caps: boolean; grid: boolean; any: boolean };
  rated?: { pa: boolean; va: boolean };
  heat?: boolean;
  jack?: string;
  lampKnown?: boolean;
  hv?: number;
  inValue?: (k: string) => boolean;
}
/** A value with where it came from (a datasheet and page, a measurement). Every value has a source. */
export interface DataVal {
  v: number | string;
  src: string;
}
/** A part's values by key. */
export type PartData = Record<string, DataVal>;

/** A TL494-class controller (else an MC34063 class). */
const isTl494 = (p: CPart) => MYK[p.kind]?.chip?.fn === 'tl494';
/** An adjustable regulator (LM317 class), which has an ADJ pin instead of a fixed output. */
const isAdj = (p: CPart) => /^(LM317|LM338|LM350|LM337)/i.test(p.value.trim());
/** A Schmitt-trigger gate, which switches at two thresholds. */
const isSchmitt = (p: CPart) => ['schmitt', 'snand'].includes(MYK[p.kind]?.chip?.gate ?? '') || MYK[p.kind]?.chip?.fn === 'schmitt6';
const body = (extra = ''): Def[] => [
  {
    key: 'area',
    label: 'Surface area',
    unit: 'cm²',
    uses: ['em'],
    where: `Work it out from the datasheet's body dimensions${extra}.`,
  },
  {
    key: 'rth',
    label: 'Surface temperature rise per watt',
    unit: 'K/W',
    uses: ['em'],
    where: 'Datasheet derating or surface-temperature curve, or measure: watts in, temperature rise at the surface.',
  },
  {
    key: 'emis',
    label: 'Surface emissivity',
    unit: '0–1',
    uses: ['em'],
    where: 'Emissivity table for the body material, or measure against a known-emissivity tape with an IR thermometer.',
  },
];
const ambient = (): Def[] => [
  { key: 'area', label: 'Surface area', unit: 'cm²', uses: ['em'], where: "From the part's dimensions." },
  { key: 'emis', label: 'Surface emissivity', unit: '0–1', uses: ['em'], where: 'Emissivity table for the material.' },
];
const spice = (what: string): Def[] => [
  {
    key: 'is',
    label: 'Saturation current (SPICE IS)',
    unit: 'A',
    uses: ['sim'],
    where: `The manufacturer's SPICE model for the ${what}.`,
  },
  {
    key: 'n',
    label: 'Emission coefficient (SPICE N)',
    unit: '',
    uses: ['sim'],
    where: `The manufacturer's SPICE model for the ${what}.`,
  },
  {
    key: 'rs',
    label: 'Series resistance (SPICE RS)',
    unit: 'Ω',
    uses: ['sim'],
    where: `The manufacturer's SPICE model for the ${what}.`,
  },
];
const tol = (what = 'value'): Def => ({
  key: 'tol',
  label: `Tolerance of the ${what}`,
  unit: '±%',
  uses: ['mc'],
  where: "Datasheet or the part's marking (colour band, letter code).",
});
/** Mercury-vapour rectifiers, which glow blue-violet and give off ultraviolet. */
export const MERCURY = /^(866|872|83$|82$|816|8008|866A)/;
const glass = (): Def[] => [
  {
    key: 'gt',
    label: 'Glass transmission, visible and near infrared',
    unit: '%',
    uses: ['em'],
    where: "Glass maker's data for the bulb glass.",
  },
  {
    key: 'guv',
    label: 'Glass ultraviolet cut-off',
    unit: 'nm',
    uses: ['em'],
    where: "Glass maker's transmission curve: where it falls to half.",
  },
  {
    key: 'gir',
    label: 'Glass infrared cut-off',
    unit: 'µm',
    uses: ['em'],
    where: "Glass maker's transmission curve: where it falls to half.",
  },
];
const tubeT = (k: string): Def[] => [
  ...(k === 'triode'
    ? ([
        {
          key: 'cgk',
          label: 'Grid–cathode capacitance',
          unit: 'pF',
          uses: ['sim'],
          where: 'Datasheet, “direct interelectrode capacitances”.',
          when: (_: CPart, ctx: Ctx) => !ctx.model?.caps,
        },
        {
          key: 'cgp',
          label: 'Grid–plate capacitance',
          unit: 'pF',
          uses: ['sim'],
          where: 'Datasheet, “direct interelectrode capacitances”.',
          when: (_: CPart, ctx: Ctx) => !ctx.model?.caps,
        },
        {
          key: 'cpk',
          label: 'Plate–cathode capacitance',
          unit: 'pF',
          uses: ['sim'],
          where: 'Datasheet, “direct interelectrode capacitances”.',
          when: (_: CPart, ctx: Ctx) => !ctx.model?.caps,
        },
      ] as Def[])
    : []),
  ...(k === 'pentode'
    ? ([
        {
          key: 'cin',
          label: 'Input capacitance (g1 to k, g2, g3)',
          unit: 'pF',
          uses: ['sim'],
          where: 'Datasheet, “direct interelectrode capacitances”.',
          when: (_: CPart, ctx: Ctx) => !ctx.model?.caps,
        },
        {
          key: 'cout',
          label: 'Output capacitance (plate to k, g2, g3)',
          unit: 'pF',
          uses: ['sim'],
          where: 'Datasheet, “direct interelectrode capacitances”.',
          when: (_: CPart, ctx: Ctx) => !ctx.model?.caps,
        },
        {
          key: 'cgp',
          label: 'Grid 1–plate capacitance',
          unit: 'pF',
          uses: ['sim'],
          where: 'Datasheet, “direct interelectrode capacitances”.',
          when: (_: CPart, ctx: Ctx) => !ctx.model?.caps,
        },
      ] as Def[])
    : []),
  ...(k !== 'tdiode'
    ? ([
        {
          key: 'ig1',
          label: 'Grid current at +1 V grid, rated plate voltage',
          unit: 'mA',
          uses: ['sim'],
          where: 'Datasheet grid-current curves, or measure with a meter in the grid lead.',
          when: (_: CPart, ctx: Ctx) => !ctx.model?.grid,
        },
      ] as Def[])
    : []),
  {
    key: 'pa',
    label: 'Plate dissipation rating',
    unit: 'W',
    uses: ['rating'],
    where: 'Datasheet maximum ratings.',
    when: (_, ctx) => !ctx.rated?.pa,
  },
  {
    key: 'va',
    label: 'Plate voltage rating',
    unit: 'V',
    uses: ['rating'],
    where: 'Datasheet maximum ratings.',
    when: (_, ctx) => !ctx.rated?.va,
  },
  ...(k === 'pentode'
    ? ([
        {
          key: 'pg2',
          label: 'Screen (grid 2) dissipation rating',
          unit: 'W',
          uses: ['rating'],
          where: 'Datasheet maximum ratings.',
        },
      ] as Def[])
    : []),
  {
    key: 'vh',
    label: 'Heater voltage',
    unit: 'V',
    uses: ['sim'],
    where: 'Datasheet, heater characteristics.',
    when: (_, ctx) => !ctx.heat,
  },
  {
    key: 'ih',
    label: 'Heater current',
    unit: 'A',
    uses: ['sim'],
    where: 'Datasheet, heater characteristics.',
    when: (_, ctx) => !ctx.heat,
  },
  {
    key: 'req',
    label: 'Equivalent noise resistance',
    unit: 'Ω',
    uses: ['noise'],
    where: "Datasheet (some list it), or measure the tube's noise against a known resistor.",
    when: part => kindFor(part) !== 'tdiode',
  },
  {
    key: 'fc',
    label: 'Flicker (1/f) noise corner',
    unit: 'Hz',
    uses: ['noise'],
    where: 'Measure the noise spectrum: the frequency where it rises 3 dB above the flat part.',
    when: part => kindFor(part) !== 'tdiode',
  },
  {
    key: 'chg',
    label: 'Heater–grid capacitance',
    unit: 'pF',
    uses: ['hum'],
    where: 'Measure with a capacitance meter between heater and grid pins, tube cold, in its socket and wiring.',
    when: part => kindFor(part) !== 'tdiode',
  },
  {
    key: 'rhk',
    label: 'Heater–cathode leakage resistance',
    unit: 'MΩ',
    uses: ['hum'],
    where: "Datasheet heater-cathode leakage at rated voltage, or a tube tester's leakage test.",
    when: part => kindFor(part) !== 'tdiode',
  },
  {
    key: 'tol',
    label: 'Plate current spread',
    unit: '±%',
    uses: ['mc'],
    where: 'Datasheet minimum and maximum plate current at the test point, or your own matched set.',
  },
  {
    key: 'apl',
    label: 'Plate area, both faces, per section',
    unit: 'cm²',
    uses: ['em'],
    where: 'Measure the plate (both sides, fins included).',
  },
  {
    key: 'epl',
    label: 'Plate emissivity',
    unit: '0–1',
    uses: ['em'],
    where: 'Plate material: carbonised nickel, graphite, aluminium-clad steel; from an emissivity table.',
  },
  {
    key: 'tk',
    label: 'Cathode (or filament) temperature',
    unit: 'K',
    uses: ['em'],
    where: "Optical pyrometer through the glass, or the maker's design value.",
  },
  {
    key: 'ak',
    label: 'Cathode (or filament) radiating area, per section',
    unit: 'cm²',
    uses: ['em'],
    where: 'Measure the cathode sleeve or filament.',
  },
  {
    key: 'ek',
    label: 'Cathode emissivity',
    unit: '0–1',
    uses: ['em'],
    where: 'Oxide coating or tungsten, from an emissivity table at its temperature.',
  },
  {
    key: 'kvis',
    label: 'Share of the cathode visible past the plate, per section',
    unit: '%',
    uses: ['em'],
    where: 'Look at the running tube: the share of the glowing cathode you can see.',
  },
  {
    key: 'bulbd',
    label: 'Bulb diameter',
    unit: 'mm',
    uses: ['em'],
    where: 'Datasheet outline drawing (the bulb code, T-6½ = 6.5/8 in).',
  },
  { key: 'bulbh', label: 'Bulb height above the base', unit: 'mm', uses: ['em'], where: 'Datasheet outline drawing.' },
  {
    key: 'rbulb',
    label: 'Bulb temperature rise per watt',
    unit: 'K/W',
    uses: ['em'],
    where: 'Measure the bulb with a thermocouple at a known plate plus heater dissipation.',
  },
  {
    key: 'eg',
    label: 'Glass emissivity (far infrared)',
    unit: '0–1',
    uses: ['em'],
    where: 'Emissivity table for the glass.',
  },
  {
    key: 'gt',
    label: 'Glass transmission, visible and near infrared',
    unit: '%',
    uses: ['em'],
    where: "Glass maker's data for the envelope glass.",
  },
  {
    key: 'guv',
    label: 'Glass ultraviolet cut-off',
    unit: 'nm',
    uses: ['em'],
    where: "Glass maker's transmission curve: where it falls to half.",
  },
  {
    key: 'gir',
    label: 'Glass infrared cut-off',
    unit: 'µm',
    uses: ['em'],
    where: "Glass maker's transmission curve: where it falls to half.",
  },
  {
    key: 'hgeff',
    label: 'Share of the arc power given off as light and ultraviolet',
    unit: '%',
    uses: ['em'],
    where: 'A radiometer at a known plate current, or published efficiency for the gas fill.',
    when: part => MERCURY.test(part.value.toUpperCase().replace(/[\s-]/g, '')),
  },
  {
    key: 'lines',
    label: 'Glow spectrum (nm:share, …)',
    unit: '',
    text: true,
    uses: ['em'],
    where: 'A spectrometer, or published spectra for the gas fill.',
    when: part => MERCURY.test(part.value.toUpperCase().replace(/[\s-]/g, '')),
  },
  {
    key: 'rho',
    label: 'Glass density',
    unit: 'g/cm³',
    uses: ['em'],
    where: "Glass maker's data for the envelope glass.",
    when: (_, ctx) => (ctx.hv ?? 0) > 1000,
  },
  {
    key: 'gthick',
    label: 'Glass wall thickness',
    unit: 'mm',
    uses: ['em'],
    where: "Measure a broken envelope of the same type, or the maker's drawing.",
    when: (_, ctx) => (ctx.hv ?? 0) > 1000,
  },
  {
    key: 'mu',
    label: 'Glass X-ray mass attenuation at 10 keV',
    unit: 'cm²/g',
    uses: ['em'],
    where: 'NIST XCOM for the glass composition.',
    when: (_, ctx) => (ctx.hv ?? 0) > 1000,
  },
  {
    key: 'zpl',
    label: 'Plate material atomic number',
    unit: '',
    uses: ['em'],
    where: 'The plate material (nickel 28, molybdenum 42, tantalum 73, graphite 6).',
    when: (_, ctx) => (ctx.hv ?? 0) > 1000,
  },
];

/** Every value each kind of part needs, beyond its own value. */
export const DEFS: Record<string, Def[]> = {
  res: [
    {
      key: 'pmax',
      label: 'Power rating',
      unit: 'W',
      uses: ['rating'],
      where: 'Datasheet or the body size code.',
      when: (_, ctx) => !ctx.inValue?.('W'),
    },
    { key: 'vmax', label: 'Maximum working voltage', unit: 'V', uses: ['rating'], where: 'Datasheet.' },
    tol(),
    ...body(),
  ],
  pot: [
    {
      key: 'tap50',
      label: 'Resistance at half rotation',
      unit: '% of total',
      uses: ['sim'],
      where: 'Datasheet taper curve (log tapers are often 10% or 15%), or measure at the midpoint.',
      when: part => isLogPot(part),
    },
    { key: 'pmax', label: 'Power rating', unit: 'W', uses: ['rating'], where: 'Datasheet.' },
    tol(),
    ...body(),
  ],
  cap: [
    {
      key: 'vmax',
      label: 'Voltage rating',
      unit: 'V',
      uses: ['rating'],
      where: 'Marked on the body.',
      when: (_, ctx) => !ctx.inValue?.('V'),
    },
    tol(),
    ...body(),
  ],
  ecap: [
    {
      key: 'ileak',
      label: 'Leakage current',
      unit: 'µA',
      uses: ['sim'],
      zero: 'no leakage',
      where: 'Datasheet leakage at the voltage below, or measure through a resistor after it has formed.',
    },
    {
      key: 'vleak',
      label: 'at voltage',
      unit: 'V',
      uses: ['sim'],
      where: 'The voltage the leakage figure is given at.',
    },
    { key: 'esr', label: 'ESR', unit: 'Ω', uses: ['em'], where: 'Datasheet ESR at 100/120 Hz, or an ESR meter.' },
    {
      key: 'vmax',
      label: 'Voltage rating',
      unit: 'V',
      uses: ['rating'],
      where: 'Marked on the can.',
      when: (_, ctx) => !ctx.inValue?.('V'),
    },
    tol(),
    ...body(),
  ],
  canecap: [
    {
      key: 'esr',
      label: 'ESR, each section',
      unit: 'Ω',
      uses: ['em'],
      where: 'Datasheet ESR at 100/120 Hz, or an ESR meter.',
    },
    {
      key: 'ileak',
      label: 'Leakage current, each section',
      unit: 'µA',
      uses: ['sim'],
      zero: 'no leakage',
      where: 'Datasheet, or measure each section.',
    },
    {
      key: 'vleak',
      label: 'at voltage',
      unit: 'V',
      uses: ['sim'],
      where: 'The voltage the leakage figure is given at.',
    },
    {
      key: 'vmax',
      label: 'Voltage rating',
      unit: 'V',
      uses: ['rating'],
      where: 'Marked on the can.',
      when: (_, ctx) => !ctx.inValue?.('V'),
    },
    tol(),
    ...body(),
  ],
  vcap: [
    {
      key: 'cmin',
      label: 'Minimum capacitance',
      unit: 'pF',
      uses: ['sim'],
      where: 'Datasheet, or measure fully open.',
    },
    tol('maximum'),
    ...body(),
  ],
  xtal: [
    {
      key: 'rm',
      label: 'Motional resistance',
      unit: 'Ω',
      uses: ['sim'],
      where: 'Crystal datasheet (ESR), or measure on a crystal impedance meter.',
    },
    { key: 'lm', label: 'Motional inductance', unit: 'mH', uses: ['sim'], where: 'Crystal datasheet, or measure.' },
    { key: 'cm', label: 'Motional capacitance', unit: 'fF', uses: ['sim'], where: 'Crystal datasheet, or measure.' },
    { key: 'c0', label: 'Shunt capacitance', unit: 'pF', uses: ['sim'], where: 'Crystal datasheet.' },
    ...body(),
  ],
  ind: [
    { key: 'dcr', label: 'Winding resistance', unit: 'Ω', uses: ['sim'], where: 'Datasheet, or an ohmmeter.' },
    {
      key: 'stray',
      label: 'Stray field at 10 cm, per amp',
      unit: 'µT/A',
      uses: ['em'],
      where: 'Measure with a gaussmeter 10 cm away, with a known current through it.',
    },
    tol('inductance'),
    ...body(),
  ],
  xfmr: [
    {
      key: 'lp',
      label: 'Primary inductance',
      unit: 'H',
      uses: ['sim'],
      where: 'Datasheet, or an inductance meter across the primary (secondary open).',
    },
    {
      key: 'llk',
      label: 'Leakage inductance, primary side',
      unit: 'mH',
      uses: ['sim'],
      where: 'Measure the primary with the secondary shorted.',
    },
    { key: 'rp', label: 'Primary resistance', unit: 'Ω', uses: ['sim'], where: 'Datasheet (DCR), or an ohmmeter.' },
    { key: 'rs', label: 'Secondary resistance', unit: 'Ω', uses: ['sim'], where: 'Datasheet (DCR), or an ohmmeter.' },
    {
      key: 'cp',
      label: 'Primary self-capacitance',
      unit: 'pF',
      uses: ['sim'],
      where: "Measure the primary's self-resonance with its inductance: C = 1/(4π²f²L).",
    },
    { key: 'pmax', label: 'Rated power', unit: 'W', uses: ['sat'], where: 'Datasheet.' },
    {
      key: 'flow',
      label: 'Lowest frequency at rated power',
      unit: 'Hz',
      uses: ['sat'],
      where: 'Datasheet frequency response at full power.',
    },
    { key: 'idc', label: 'Rated DC current', unit: 'mA', uses: ['sat'], where: 'Datasheet (single-ended types).' },
    {
      key: 'hc',
      label: 'Magnetizing current at zero flux (coercive)',
      unit: 'mA',
      uses: ['sat'],
      where:
        'Measure the B-H loop: drive the primary at low frequency and read the current where the flux crosses zero.',
    },
    {
      key: 'stray',
      label: 'Stray field at 10 cm, per amp of primary current',
      unit: 'µT/A',
      uses: ['em'],
      where: 'Measure with a gaussmeter at 10 cm, with a known signal current in the primary.',
    },
    tol('inductance'),
    ...body(),
  ],
  ptx: [
    {
      key: 'rhv',
      label: 'High-voltage winding resistance, end to end',
      unit: 'Ω',
      uses: ['sim'],
      where: 'Datasheet (DCR), or an ohmmeter.',
    },
    {
      key: 'rht',
      label: 'Heater winding resistance',
      unit: 'Ω',
      uses: ['sim'],
      where: 'Datasheet, or an ohmmeter (four-wire for low values).',
    },
    { key: 'rpri', label: 'Primary resistance', unit: 'Ω', uses: ['sim'], where: 'Datasheet, or an ohmmeter.' },
    {
      key: 'vpri',
      label: 'Primary voltage',
      unit: 'V',
      uses: ['sim'],
      where: "Datasheet: the mains voltage it's wound for.",
    },
    {
      key: 'pcore',
      label: 'Core loss at rated mains voltage',
      unit: 'W',
      uses: ['em'],
      where: 'Measure the primary power with no load (a wattmeter), less the primary copper loss.',
    },
    {
      key: 'stray',
      label: 'Stray field at 10 cm, idling',
      unit: 'µT',
      uses: ['em'],
      where: 'Measure with a gaussmeter at 10 cm, mains on, no load.',
    },
    {
      key: 'h3',
      label: 'Third harmonic of the stray field',
      unit: '%',
      uses: ['em'],
      where: 'Measure the gaussmeter output on a spectrum analyser.',
    },
    {
      key: 'h5',
      label: 'Fifth harmonic of the stray field',
      unit: '%',
      uses: ['em'],
      where: 'Measure the gaussmeter output on a spectrum analyser.',
    },
    ...body(),
  ],
  spk: [
    {
      key: 're',
      label: 'Voice-coil resistance (Re)',
      unit: 'Ω',
      uses: ['sim'],
      where: 'Thiele–Small parameters on the datasheet, or an ohmmeter.',
    },
    {
      key: 'le',
      label: 'Voice-coil inductance (Le)',
      unit: 'mH',
      uses: ['sim'],
      where: 'Thiele–Small parameters, or measure at 1 kHz.',
    },
    {
      key: 'fs',
      label: 'Resonance (Fs)',
      unit: 'Hz',
      uses: ['sim'],
      where: 'Thiele–Small parameters, or measure the impedance peak.',
    },
    { key: 'qms', label: 'Mechanical Q (Qms)', unit: '', uses: ['sim'], where: 'Thiele–Small parameters, or measure.' },
    { key: 'qes', label: 'Electrical Q (Qes)', unit: '', uses: ['sim'], where: 'Thiele–Small parameters, or measure.' },
    {
      key: 'stray',
      label: 'Stray field at 10 cm, per amp',
      unit: 'µT/A',
      uses: ['em'],
      where: 'Measure with a gaussmeter at 10 cm, with a known current in the coil.',
    },
    ...body(' (the cone and frame)'),
  ],
  diode: [
    ...spice('diode').map(d => ({ ...d, when: (_p: CPart, _x: Ctx, val: (k: string) => DataVal | undefined) => !val('model')?.v })),
    {
      key: 'model',
      label: 'SPICE model (a .model D card or a .subckt with pins A K), in place of IS, N and RS',
      unit: '',
      text: true,
      uses: ['sim'],
      where: "The maker's SPICE model, pasted or loaded from its file.",
      optional: true,
    },
    {
      key: 'bv',
      label: 'Reverse breakdown voltage (SPICE BV)',
      unit: 'V',
      uses: ['sim'],
      where: "The manufacturer's SPICE model. For a zener it is close to, but not the same as, the zener voltage on the datasheet.",
      when: (part, _x, val) => isZener(part) && !val('model')?.v,
    },
    {
      key: 'ibv',
      label: 'Current at the breakdown voltage (SPICE IBV)',
      unit: 'A',
      uses: ['sim'],
      where: "The manufacturer's SPICE model, together with BV.",
      when: (part, _x, val) => isZener(part) && !val('model')?.v,
    },
    {
      key: 'nbv',
      label: 'Emission coefficient in breakdown (SPICE NBV)',
      unit: '',
      uses: ['sim'],
      where: "The manufacturer's SPICE model. Leave it empty to use N, as SPICE does.",
      when: () => false,
    },
    { key: 'tt', label: 'Transit time (SPICE TT)', unit: 'ns', uses: ['em'], where: "The manufacturer's SPICE model." },
    { key: 'piv', label: 'Peak reverse voltage rating', unit: 'V', uses: ['rating'], where: 'Datasheet.' },
    ...body(),
  ],
  selen: [
    ...spice('rectifier'),
    {
      key: 'piv',
      label: 'Peak reverse voltage rating',
      unit: 'V',
      uses: ['rating'],
      where: 'Datasheet or the plate count (about 25 V a plate on old stacks; check yours).',
    },
    ...body(),
  ],
  led: [
    ...spice('LED'),
    { key: 'peak', label: 'Peak wavelength', unit: 'nm', uses: ['em'], where: 'Datasheet.' },
    { key: 'fwhm', label: 'Spectral width (half power)', unit: 'nm', uses: ['em'], where: 'Datasheet.' },
    { key: 'mcd', label: 'Luminous intensity', unit: 'mcd', uses: ['em'], where: 'Datasheet.' },
    { key: 'imcd', label: 'at current', unit: 'mA', uses: ['em'], where: 'The current the intensity is given at.' },
    { key: 'view', label: 'Viewing angle (full, half intensity)', unit: '°', uses: ['em'], where: 'Datasheet.' },
    { key: 'imax', label: 'Maximum current', unit: 'mA', uses: ['rating'], where: 'Datasheet.' },
    ...body(),
  ],
  lamp: [
    {
      key: 'vr',
      label: 'Rated voltage',
      unit: 'V',
      uses: ['sim'],
      where: 'Bulb chart.',
      when: (_, ctx) => !ctx.lampKnown,
    },
    {
      key: 'ir',
      label: 'Rated current',
      unit: 'A',
      uses: ['sim'],
      where: 'Bulb chart.',
      when: (_, ctx) => !ctx.lampKnown,
    },
    {
      key: 'ctemp',
      label: 'Colour temperature at rated voltage',
      unit: 'K',
      uses: ['em'],
      where: "Bulb maker's data, or a spectrometer.",
    },
    ...glass(),
    ...body(' (the bulb)'),
  ],
  neon: [
    {
      key: 'roff',
      label: 'Resistance while dark',
      unit: 'GΩ',
      uses: ['sim'],
      where: 'Datasheet insulation resistance, or a megger below the striking voltage.',
    },
    {
      key: 'vs',
      label: 'Striking voltage',
      unit: 'V',
      uses: ['sim'],
      where: 'Datasheet (breakdown voltage), or raise the voltage slowly until it lights.',
    },
    {
      key: 'vm',
      label: 'Maintaining voltage',
      unit: 'V',
      uses: ['sim'],
      where: 'Datasheet, or measure across it while lit at its rated current.',
    },
    {
      key: 'rd',
      label: 'Dynamic resistance while lit',
      unit: 'kΩ',
      uses: ['sim'],
      where: 'Measure the voltage change for a change in current.',
    },
    {
      key: 'iext',
      label: 'Extinguishing current',
      unit: 'µA',
      uses: ['sim'],
      where: 'Lower the current until it goes out.',
    },
    { key: 'lm', label: 'Light output', unit: 'mlm', uses: ['em'], where: 'Datasheet, at the current below.' },
    { key: 'ilm', label: 'at current', unit: 'mA', uses: ['em'], where: 'The current the light output is given at.' },
    {
      key: 'lines',
      label: 'Spectrum (nm:share, …)',
      unit: '',
      text: true,
      uses: ['em'],
      where: 'A spectrometer, or published spectra for the gas fill.',
    },
    { key: 'imax', label: 'Maximum current', unit: 'mA', uses: ['rating'], where: 'Datasheet.' },
    ...body(),
  ],
  // ---------- integrated circuits and transistors from an imported design (chips.ts): each built from its data ----------
  opamp: [
    { key: 'aol', label: 'Open-loop gain', unit: 'V/mV', uses: ['sim'], where: 'Data sheet: large-signal voltage gain (AVD, AOL), typical.' },
    { key: 'gbw', label: 'Gain-bandwidth product', unit: 'MHz', uses: ['sim'], where: 'Data sheet: gain-bandwidth product or unity-gain bandwidth.' },
    { key: 'sr', label: 'Slew rate', unit: 'V/µs', uses: ['sim'], where: 'Data sheet: slew rate, typical.' },
    { key: 'hp', label: 'Output headroom below V+', unit: 'V', uses: ['sim'], where: 'Data sheet: positive supply minus the maximum output swing, at the load you use.' },
    { key: 'hn', label: 'Output headroom above V−', unit: 'V', uses: ['sim'], where: 'Data sheet: the minimum output swing minus the negative supply.' },
    { key: 'ro', label: 'Open-loop output resistance', unit: 'Ω', uses: ['sim'], where: 'Data sheet: open-loop output impedance.' },
    { key: 'vos', label: 'Input offset voltage', unit: 'mV', uses: ['sim'], zero: 'no offset', where: 'Data sheet: input offset voltage, typical (its sign varies part to part).' },
    { key: 'ib', label: 'Input bias current (into the pin)', unit: 'nA', uses: ['sim'], zero: 'none', where: 'Data sheet: input bias current; negative where it flows out of the pin.' },
    { key: 'isup', label: 'Supply current per amplifier', unit: 'mA', uses: ['sim'], where: 'Data sheet: supply or quiescent current, divided by the number of amplifiers.' },
  ],
  comp: [
    { key: 'avd', label: 'Voltage gain', unit: 'V/mV', uses: ['sim'], where: 'Data sheet: large-signal voltage gain.' },
    { key: 'vio', label: 'Input offset voltage', unit: 'mV', uses: ['sim'], zero: 'no offset', where: 'Data sheet: input offset voltage, typical.' },
    { key: 'ib', label: 'Input bias current (into the pin)', unit: 'nA', uses: ['sim'], zero: 'none', where: 'Data sheet: input bias current; negative where it flows out of the pin.' },
    { key: 'ron', label: 'Output on-resistance', unit: 'Ω', uses: ['sim'], where: 'Data sheet: output low voltage divided by the sink current it is given at.' },
    { key: 'ileak', label: 'Output leakage', unit: 'nA', uses: ['sim'], zero: 'none', where: 'Data sheet: output leakage current.' },
    { key: 'tresp', label: 'Response time', unit: 'µs', uses: ['sim'], where: 'Data sheet: response time.' },
    { key: 'isup', label: 'Supply current per comparator', unit: 'mA', uses: ['sim'], where: 'Data sheet: supply current, divided by the number of comparators.' },
  ],
  t555: [
    { key: 'vth', label: 'Threshold voltage', unit: '% of VDD', uses: ['sim'], where: 'Data sheet: threshold (and control) voltage as a share of the supply.' },
    { key: 'vtrig', label: 'Trigger voltage', unit: '% of VDD', uses: ['sim'], where: 'Data sheet: trigger voltage as a share of the supply.' },
    { key: 'rcv', label: 'Control pin source resistance', unit: 'kΩ', uses: ['sim'], where: "Data sheet: the internal divider seen from the control pin, or measure the pin's resistance to a supply." },
    { key: 'vrst', label: 'Reset voltage', unit: 'V', uses: ['sim'], where: 'Data sheet: reset voltage, typical.' },
    { key: 'roh', label: 'Output resistance, high', unit: 'Ω', uses: ['sim'], where: 'Data sheet: supply minus output high voltage, over the current it is given at.' },
    { key: 'rol', label: 'Output resistance, low', unit: 'Ω', uses: ['sim'], where: 'Data sheet: output low voltage over the sink current it is given at.' },
    { key: 'rdis', label: 'Discharge on-resistance', unit: 'Ω', uses: ['sim'], where: 'Data sheet: discharge voltage over the current it is given at.' },
    { key: 'trf', label: 'Output rise and fall time', unit: 'ns', uses: ['sim'], where: 'Data sheet: output rise and fall time.' },
    { key: 'idd', label: 'Supply current', unit: 'µA', uses: ['sim'], where: 'Data sheet: supply current.' },
  ],
  ota: [
    {
      key: 'model',
      label: "Maker's SPICE model (one amplifier: bias, diode bias, +, −, out, V−, buffer in, buffer out, V+)",
      unit: '',
      text: true,
      uses: ['sim'],
      where: "The maker's model file, pasted or loaded (LM13700: National Semiconductor's LM13700.MOD).",
    },
  ],
  reg: [
    { key: 'vref', label: 'Reference voltage (OUT to ADJ)', unit: 'V', uses: ['sim'], where: 'Data sheet: reference voltage.', when: p => isAdj(p) },
    { key: 'iadj', label: 'Adjust pin current', unit: 'µA', uses: ['sim'], where: 'Data sheet: adjustment pin current.', when: p => isAdj(p) },
    { key: 'vo', label: 'Output voltage', unit: 'V', uses: ['sim'], where: 'Data sheet: output voltage.', when: p => !isAdj(p) },
    { key: 'iq', label: 'Quiescent current', unit: 'mA', uses: ['sim'], where: 'Data sheet: quiescent (bias) current.', when: p => !isAdj(p) },
    { key: 'vdo', label: 'Dropout voltage', unit: 'V', uses: ['sim'], where: 'Data sheet: dropout voltage at your load current.' },
  ],
  nreg: [
    { key: 'vo', label: 'Output voltage (negative)', unit: 'V', uses: ['sim'], where: 'Data sheet: output voltage.', when: p => !isAdj(p) },
    { key: 'iq', label: 'Quiescent current', unit: 'mA', uses: ['sim'], where: 'Data sheet: quiescent (bias) current.', when: p => !isAdj(p) },
    { key: 'vref', label: 'Reference voltage (OUT to ADJ, negative)', unit: 'V', uses: ['sim'], where: 'Data sheet: reference voltage.', when: p => isAdj(p) },
    { key: 'iadj', label: 'Adjust pin current', unit: 'µA', uses: ['sim'], where: 'Data sheet: adjustment pin current.', when: p => isAdj(p) },
    { key: 'vdo', label: 'Dropout voltage', unit: 'V', uses: ['sim'], where: 'Data sheet: dropout voltage.' },
  ],
  logic: [
    { key: 'vil', label: 'Input low level, highest', unit: '% of VDD', uses: ['sim'], where: 'Data sheet: highest input low voltage, as a share of the supply.', when: p => !isSchmitt(p) },
    { key: 'vih', label: 'Input high level, lowest', unit: '% of VDD', uses: ['sim'], where: 'Data sheet: lowest input high voltage, as a share of the supply.', when: p => !isSchmitt(p) },
    { key: 'vtp', label: 'Rising threshold', unit: '% of VDD', uses: ['sim'], where: 'Data sheet: positive-going threshold, as a share of the supply.', when: p => isSchmitt(p) },
    { key: 'vtn', label: 'Falling threshold', unit: '% of VDD', uses: ['sim'], where: 'Data sheet: negative-going threshold, as a share of the supply.', when: p => isSchmitt(p) },
    {
      key: 'tpd',
      label: 'Propagation delay',
      unit: 'ns',
      uses: ['sim'],
      where: 'Data sheet: propagation delay at your supply voltage.',
      // registers, counters and the rest switch at once (their delays are far below a simulation step)
      when: p => MYK[p.kind]?.chip?.family !== 'digital',
    },
    { key: 'rout', label: 'Output resistance', unit: 'Ω', uses: ['sim'], where: 'Data sheet: output voltage drop over the output current it is given at.' },
    {
      key: 'vtim',
      label: 'Timing threshold (pulse ends when RxCx reaches it)',
      unit: '% of VDD',
      uses: ['sim'],
      where: "Data sheet: from the pulse width T it gives for Rx and Cx, 100 × (1 − e^(−T/RxCx)).",
      when: p => MYK[p.kind]?.chip?.fn === 'mono',
    },
    { key: 'freq', label: 'Oscillator frequency', unit: 'MHz', uses: ['sim'], where: 'Marked on the can, or the data sheet.', when: p => MYK[p.kind]?.chip?.fn === 'clock' },
    {
      key: 'image',
      label: 'Memory contents (the chip image, as hex)',
      unit: '',
      text: true,
      uses: ['sim'],
      where: 'The programmed image file, loaded in the Data panel. Without one the chip reads as erased (every byte FF), as an unprogrammed part does.',
      optional: true,
      when: p => MYK[p.kind]?.chip?.fn === 'rom',
    },
  ],
  shunt: [
    { key: 'vref', label: 'Reference voltage', unit: 'V', uses: ['sim'], where: 'Data sheet: reference voltage.' },
    { key: 'zka', label: 'Dynamic impedance', unit: 'Ω', uses: ['sim'], where: 'Data sheet: dynamic impedance.' },
    { key: 'iref', label: 'Reference input current', unit: 'µA', uses: ['sim'], zero: 'none', where: 'Data sheet: reference current.' },
    { key: 'ioff', label: 'Off-state cathode current', unit: 'µA', uses: ['sim'], zero: 'none', where: 'Data sheet: off-state current.' },
  ],
  darl: [
    { key: 'v0', label: 'Input voltage where output current starts', unit: 'V', uses: ['sim'], where: 'Data sheet: from two points of input voltage against output current.' },
    { key: 'gm', label: 'Output current per input volt', unit: 'A/V', uses: ['sim'], where: 'Data sheet: from the same two points.' },
    { key: 'vsat', label: 'Saturation voltage at no current', unit: 'V', uses: ['sim'], where: 'Data sheet: from two saturation voltages at two currents.' },
    { key: 'rsat', label: 'Saturation resistance', unit: 'Ω', uses: ['sim'], where: 'Data sheet: from the same two points.' },
    { key: 'rin', label: 'Input resistance', unit: 'kΩ', uses: ['sim'], where: 'Data sheet: input voltage less v0, over the input current.' },
    { key: 'vfc', label: 'Clamp diode forward voltage', unit: 'V', uses: ['sim'], where: 'Data sheet: clamp diode forward voltage.' },
    { key: 'ifc', label: 'at current', unit: 'mA', uses: ['sim'], where: 'The current that forward voltage is given at.' },
  ],
  dac: [
    { key: 'rlad', label: 'Ladder (reference input) resistance', unit: 'kΩ', uses: ['sim'], where: 'Data sheet: reference input resistance.' },
    { key: 'vth', label: 'Logic input threshold', unit: 'V', uses: ['sim'], where: 'Data sheet: halfway between the input low and high voltages.' },
  ],
  pwm: [
    { key: 'kosc', label: 'Oscillator constant (f × RT × CT)', unit: '', uses: ['sim'], where: 'Data sheet: the frequency it gives for an RT and CT, times RT and CT.', when: p => isTl494(p) },
    { key: 'vsaw', label: 'Sawtooth peak (zero duty on FEEDBACK)', unit: 'V', uses: ['sim'], where: 'Data sheet: PWM threshold for zero duty.', when: p => isTl494(p) },
    { key: 'dmax', label: 'Maximum duty, each output', unit: '%', uses: ['sim'], where: 'Data sheet: maximum duty cycle with the dead-time pin at 0 V.', when: p => isTl494(p) },
    { key: 'vref', label: 'Reference voltage', unit: 'V', uses: ['sim'], where: 'Data sheet: reference voltage (TL494: REF pin; MC34063: comparator threshold).' },
    { key: 'aol', label: 'Error amplifier gain', unit: 'dB', uses: ['sim'], where: 'Data sheet: error amplifier open-loop gain.', when: p => isTl494(p) },
    { key: 'gbw', label: 'Error amplifier unity-gain bandwidth', unit: 'kHz', uses: ['sim'], where: 'Data sheet.', when: p => isTl494(p) },
    { key: 'isink', label: 'FEEDBACK sink current', unit: 'mA', uses: ['sim'], where: 'Data sheet: FEEDBACK input sink current.', when: p => isTl494(p) },
    { key: 'vsat', label: 'Output saturation voltage', unit: 'V', uses: ['sim'], where: 'Data sheet: output saturation at the current below.' },
    { key: 'isat', label: 'at current', unit: 'mA', uses: ['sim'], where: 'The current that saturation voltage is given at.' },
    { key: 'iq', label: 'Supply current', unit: 'mA', uses: ['sim'], where: 'Data sheet: supply current.' },
    { key: 'ichg', label: 'Oscillator charge current', unit: 'µA', uses: ['sim'], where: 'Data sheet.', when: p => !isTl494(p) },
    { key: 'idis', label: 'Oscillator discharge current', unit: 'µA', uses: ['sim'], where: 'Data sheet.', when: p => !isTl494(p) },
    { key: 'vosc', label: 'Oscillator swing', unit: 'V', uses: ['sim'], where: 'Data sheet: from the frequency at a CT with the charge and discharge currents.', when: p => !isTl494(p) },
    { key: 'vipk', label: 'Current limit sense voltage', unit: 'mV', uses: ['sim'], where: 'Data sheet.', when: p => !isTl494(p) },
  ],
  pump: [
    { key: 'fosc', label: 'Oscillator frequency (OSC open)', unit: 'kHz', uses: ['sim'], where: 'Data sheet.' },
    { key: 'rout', label: 'Output source resistance', unit: 'Ω', uses: ['sim'], where: 'Data sheet.' },
    { key: 'iq', label: 'Supply current', unit: 'µA', uses: ['sim'], where: 'Data sheet.' },
  ],
  asw: [
    { key: 'ron', label: 'On resistance', unit: 'Ω', uses: ['sim'], where: 'Data sheet: on-state resistance at your supply voltage.' },
    { key: 'roff', label: 'Off resistance', unit: 'MΩ', uses: ['sim'], where: 'Data sheet: off leakage current, as the resistance it means at your voltage.' },
    { key: 'vctl', label: 'Control threshold', unit: 'V', uses: ['sim'], where: 'Data sheet: halfway between the highest low and lowest high control voltage.' },
    { key: 'ton', label: 'Switching time', unit: 'ns', uses: ['sim'], where: 'Data sheet: turn-on or address-to-output delay.' },
  ],
  sh: [
    { key: 'vos', label: 'Offset voltage', unit: 'mV', uses: ['sim'], zero: 'no offset', where: 'Data sheet: offset voltage, typical.' },
    { key: 'ib', label: 'Input bias current', unit: 'nA', uses: ['sim'], zero: 'none', where: 'Data sheet: input bias current.' },
    { key: 'ron', label: 'Sampling switch resistance', unit: 'Ω', uses: ['sim'], where: 'Data sheet: from the acquisition time and the hold capacitor it is given with.' },
    { key: 'ichg', label: 'Hold capacitor charge current', unit: 'mA', uses: ['sim'], where: 'Data sheet: hold capacitor charging current.' },
    { key: 'ileak', label: 'Leakage into the hold capacitor', unit: 'pA', uses: ['sim'], zero: 'none', where: 'Data sheet: input current of the hold capacitor pin.' },
    { key: 'vlt', label: 'Logic threshold (LOGIC above REF)', unit: 'V', uses: ['sim'], where: 'Data sheet: logic threshold.' },
    { key: 'ro', label: 'Output resistance', unit: 'Ω', uses: ['sim'], where: 'Data sheet: output impedance.' },
    { key: 'isup', label: 'Supply current', unit: 'mA', uses: ['sim'], where: 'Data sheet: supply current.' },
  ],
  heater: [
    { key: 'vh', label: 'Heater voltage, halves in series', unit: 'V', uses: ['sim'], where: "The tube's data sheet." },
    { key: 'ih', label: 'Heater current at that voltage', unit: 'A', uses: ['sim'], where: "The tube's data sheet." },
  ],
  bjt: [
    {
      key: 'model',
      label: 'SPICE model (.model NPN/PNP card or a .subckt with pins C B E)',
      unit: '',
      text: true,
      uses: ['sim'],
      where: "The maker's SPICE model, pasted or loaded from its file.",
    },
  ],
  jfet: [
    {
      key: 'model',
      label: 'SPICE model (.model NJF/PJF card or a .subckt with pins D G S)',
      unit: '',
      text: true,
      uses: ['sim'],
      where: "The maker's SPICE model, pasted or loaded from its file.",
    },
  ],
  mos: [
    {
      key: 'model',
      label: 'SPICE model (.model NMOS/PMOS card or a .subckt with pins D G S)',
      unit: '',
      text: true,
      uses: ['sim'],
      where: "The maker's SPICE model, pasted or loaded from its file.",
    },
  ],
  relay: [
    { key: 'rins', label: 'Open-contact insulation resistance', unit: 'MΩ', uses: ['sim'], where: 'Datasheet.' },
    {
      key: 'lcoil',
      label: 'Coil inductance',
      unit: 'mH',
      uses: ['sim'],
      zero: 'a coil with no inductance (a diode across it then changes nothing)',
      where: 'An inductance meter across the coil, armature released; few datasheets give it.',
    },
    {
      key: 'top',
      label: 'Operate time',
      unit: 'ms',
      uses: ['sim'],
      zero: 'contacts that move at once',
      where: 'Datasheet operate time.',
    },
    {
      key: 'trel',
      label: 'Release time',
      unit: 'ms',
      uses: ['sim'],
      zero: 'contacts that move at once',
      where: 'Datasheet release time (measured with no diode across the coil).',
    },
    { key: 'rcoil', label: 'Coil resistance', unit: 'Ω', uses: ['sim'], where: 'Datasheet, or an ohmmeter.' },
    {
      key: 'ipull',
      label: 'Pull-in current',
      unit: 'mA',
      uses: ['sim'],
      where: 'Datasheet must-operate value, or raise the current until it pulls in.',
    },
    {
      key: 'idrop',
      label: 'Drop-out current',
      unit: 'mA',
      uses: ['sim'],
      where: 'Datasheet must-release value, or lower the current until it drops out.',
    },
    {
      key: 'rcon',
      label: 'Contact resistance',
      unit: 'mΩ',
      uses: ['sim'],
      where: 'Datasheet, or a four-wire measurement.',
    },
    ...body(),
  ],
  sw: [
    {
      key: 'rcon',
      label: 'Contact resistance',
      unit: 'mΩ',
      uses: ['sim'],
      zero: 'a perfect contact',
      where: 'Datasheet, or a four-wire measurement.',
    },
    { key: 'rins', label: 'Insulation resistance', unit: 'MΩ', uses: ['sim'], where: 'Datasheet.' },
    ...ambient(),
  ],
  hgsw: [
    {
      key: 'rcon',
      label: 'Contact resistance',
      unit: 'mΩ',
      uses: ['sim'],
      zero: 'a perfect contact',
      where: 'Datasheet, or a four-wire measurement.',
    },
    { key: 'rins', label: 'Insulation resistance', unit: 'MΩ', uses: ['sim'], where: 'Datasheet.' },
    ...ambient(),
  ],
  fuse: [
    {
      key: 'rcold',
      label: 'Cold resistance',
      unit: 'Ω',
      uses: ['sim'],
      where: 'Datasheet, or a four-wire measurement.',
    },
    ...body(),
  ],
  meter: [
    {
      key: 'rm',
      label: 'Internal resistance',
      unit: 'Ω',
      uses: ['sim'],
      where: 'Marked on the dial, or measure with a meter on its lowest current range in series.',
    },
    ...ambient(),
  ],
  dc: [
    {
      key: 'rsrc',
      label: 'Output resistance',
      unit: 'Ω',
      uses: ['sim'],
      zero: 'an ideal supply',
      where: "Your supply's regulation figure, or measure the voltage drop per amp of load.",
    },
  ], // an ideal source: no body to give off heat
  bias: [
    {
      key: 'rsrc',
      label: 'Output resistance',
      unit: 'Ω',
      uses: ['sim'],
      zero: 'an ideal supply',
      where: "The bias network's resistance to ground at its output.",
    },
  ], // an ideal source: no body to give off heat
  sig: [
    {
      key: 'rsrc',
      label: 'Generator output impedance',
      unit: 'Ω',
      uses: ['sim'],
      zero: 'an ideal source',
      where: "Your signal generator's manual (often 50 or 600 Ω).",
    },
  ], // an ideal source: no body to give off heat
  jack: [
    {
      key: 'rsrc',
      label: "Impedance of what's plugged in",
      unit: 'Ω',
      uses: ['sim'],
      where: "The source's output impedance (a guitar pickup, a preamp).",
      when: (_, ctx) => ctx.jack === 'in',
    },
    {
      key: 'rload',
      label: 'Load plugged in',
      unit: 'Ω',
      uses: ['sim'],
      where: "The load's input impedance (headphones, the next stage).",
      when: (_, ctx) => ctx.jack === 'out',
    },
    ...ambient(),
  ],
  crt: [
    {
      key: 'va',
      label: 'Final anode voltage',
      unit: 'kV',
      uses: ['em'],
      where: 'Your circuit, or the datasheet typical operation.',
    },
    {
      key: 'ib',
      label: 'Beam current',
      unit: 'µA',
      uses: ['em'],
      where: 'Measure in the anode lead, or the datasheet.',
    },
    {
      key: 'peff',
      label: 'Phosphor efficiency',
      unit: '%',
      uses: ['em'],
      where: 'Phosphor data (JEDEC) for the screen type.',
    },
    {
      key: 'lines',
      label: 'Phosphor spectrum (nm:share, …)',
      unit: '',
      text: true,
      uses: ['em'],
      where: 'Phosphor data for the screen type, or a spectrometer.',
    },
    { key: 'face', label: 'Faceplate thickness', unit: 'mm', uses: ['em'], where: "Maker's drawing." },
    {
      key: 'mu',
      label: 'Faceplate X-ray mass attenuation at 10 keV',
      unit: 'cm²/g',
      uses: ['em'],
      where: 'NIST XCOM for the faceplate glass composition.',
    },
    {
      key: 'rho',
      label: 'Faceplate glass density',
      unit: 'g/cm³',
      uses: ['em'],
      where: "Glass maker's data (lead glass is denser).",
    },
    {
      key: 'zsc',
      label: 'Screen backing atomic number',
      unit: '',
      uses: ['em'],
      where: 'Aluminium backing 13, bare phosphor about 30.',
    },
    ...body(' (the bulb)'),
  ],
  triode: tubeT('triode'),
  pentode: tubeT('pentode'),
  tdiode: tubeT('tdiode'),
  /** the room the circuit sits in, for spectrum vision */
  env: [
    { key: 'tamb', label: 'Room temperature', unit: '°C', uses: ['em'], where: 'A thermometer.' },
    {
      key: 'hgnd',
      label: 'Height of the wiring above the chassis or earthed surface',
      unit: 'mm',
      uses: ['em'],
      where: 'Measure your build.',
    },
    {
      key: 'wdia',
      label: 'Hook-up wire conductor diameter',
      unit: 'mm',
      uses: ['em'],
      where: "The wire's gauge (AWG 22 solid is 0.64 mm), or calipers on the bare conductor.",
    },
  ],
};

DEFS.ppxfmr = DEFS.xfmr;
/** The data a chip family asks for: logic chips share the gates' values, displays their LEDs' or neon's. */
const chipKind = (f: string) => ({ digital: 'logic', leds: 'led', nixie: 'neon', rnet: '', ntc: '' })[f] ?? f;
/** The kind whose values a part uses: your own parts behave like the built-in kind they act as. */
export const kindFor = (part: CPart) =>
  part.kind.startsWith('my-')
    ? ((
        {
          res: 'res',
          cap: 'cap',
          ind: 'ind',
          diode: 'diode',
          lamp: 'lamp',
          fuse: 'fuse',
          sw: 'sw',
          msw: 'sw',
          spice: '',
          relay: 'relay',
          none: '',
        } as Record<string, string>
      )[MYK[part.kind]?.acts ?? 'none'] ?? (MYK[part.kind]?.acts === 'chip' ? chipKind(MYK[part.kind]?.chip?.family ?? '') : ''))
    : part.kind;
/** The library key: one entry fills every part of this kind and value. */
export const libKey = (part: CPart) => `${kindFor(part)}|${part.value.trim().toUpperCase().replace(/\s+/g, ' ')}`;
/** The part library: values by library key ("triode|12AX7", "res|100K", or "triode|*" for every part of a kind). */
export type Library = Record<string, PartData>;
/** A part's value for a key: its own (measured) value first, then the library's for its kind and value, then the library's for every part of its kind ("kind|*"). */
export function valueOf(part: CPart, key: string, lib: Library): DataVal | undefined {
  if (part.data?.[key]) return part.data[key];
  for (const k of [libKey(part), pnKey(part), ...coilKeys(part), ...mpnKeys(part)]) if (lib[k]?.[key]) return lib[k][key];
  const has = (k: string) => !!lib[k]?.[key],
    ord = [part.mpn ?? '', ...mpnKeys(part).map(k => k.slice(k.indexOf('|') + 1)), part.value.trim().split(/\s+/)[0] ?? ''].reduce<string | null>((hit, code) => hit ?? orderKey(kindFor(part), code, lib, has), null);
  if (ord && lib[ord]?.[key]) return lib[ord][key];
  return lib[`${kindFor(part)}|*`]?.[key];
}
/** A maker's ordering code ("OP07CPZ", "G6A-274P-ST-US-DC5", "CD4051BE") filed under the part it orders: the longest
 *  library name of the same kind that starts it, where what follows is a package or option code (it doesn't go on
 *  with a digit, which would make another part); a coil voltage ("DC5") must be the same in both. "A or B" tries each. */
const ORDER = new WeakMap<Library, Map<string, { name: string; key: string; dc: string }[]>>();
export function orderKey(kind: string, code: string, lib: Library, has: (k: string) => boolean = () => true): string | null {
  let byKind = ORDER.get(lib);
  if (!byKind) {
    byKind = new Map();
    for (const k of Object.keys(lib)) {
      const [kd, name] = [k.slice(0, k.indexOf('|')), k.slice(k.indexOf('|') + 1)];
      if (!name || name === '*') continue;
      const dc = /\bDC\s*(\d+(?:\.\d+)?)\b/i.exec(name)?.[1] ?? '';
      (byKind.get(kd) ?? byKind.set(kd, []).get(kd)!).push({ name: norm(name.replace(/\bDC\s*\d+(\.\d+)?\b/i, '')), key: k, dc });
    }
    for (const list of byKind.values()) list.sort((a, b) => b.name.length - a.name.length);
    ORDER.set(lib, byKind);
  }
  const list = byKind.get(kind);
  if (!list) return null;
  for (const one of code.split(/\s+or\s+/i)) {
    const dc = /(?:^|[\s-])DC\s*(\d+(?:\.\d+)?)\b/i.exec(one)?.[1] ?? '',
      c = norm(one.replace(/(?:^|[\s-])DC\s*\d+(\.\d+)?\b/i, ''));
    const hit = list.find(e => e.name.length >= 3 && c.startsWith(e.name) && !/^\d/.test(c.slice(e.name.length)) && e.dc === dc && has(e.key));
    if (hit) return hit.key;
  }
  return null;
}
const norm = (s: string) => s.toUpperCase().replace(/[\s-]+/g, '');
/** A relay's values filed by its coil voltage ("relay|KH1 DC5"), the voltage read from its part number ("… DC5")
 *  or its value ("KH1 tap connect 5V DC"). */
function coilKeys(part: CPart): string[] {
  if (kindFor(part) !== 'relay') return [];
  const v = /(?:^|[\s-])DC\s*(\d+(?:\.\d+)?)\b/i.exec(part.mpn ?? '')?.[1] ?? /(\d+(?:\.\d+)?)\s*V\b/i.exec(part.value)?.[1];
  return v ? [`${pnKey(part)} DC${v}`] : [];
}
/** The library keys of the maker's part number a design gives: up to its first comma, with and without a leading
 *  maker's name ("Omron G2RL-2 DC24, 2 changeover" files under G2RL-2 DC24), and its first word. */
export function mpnKeys(part: CPart): string[] {
  if (!part.mpn) return [];
  const k = kindFor(part),
    head = part.mpn.split(',')[0].trim().toUpperCase(),
    noMaker = head.replace(/^(OMRON|TI|ST|ON|NXP|VISHAY|BOURNS|PANASONIC|NICHICON|KEMET|MURATA|ANALOG DEVICES|MAXIM|MICROCHIP|INTERSIL|RENESAS|FAIRCHILD|ONSEMI|DIODES|NEXPERIA|ROHM|TOSHIBA|HAMLIN|TE|PANJIT|LITTELFUSE)\s+/, '');
  const out = [head, noMaker, noMaker.split(/\s+/)[0]];
  // a description that names the part it is "(Omron G6A-274P type)"; a relay's number then takes the coil voltage
  // the description gives ("5 V" → G6A-274P DC5), as makers order them
  const typ = /\((?:[A-Z][A-Za-z]+\s+)?([A-Z0-9][\w-]*\d[\w-]*)\s+type\)/i.exec(part.mpn);
  if (typ) {
    const pn = typ[1].toUpperCase(),
      v = /(\d+(?:\.\d+)?)\s*V\b(?!\s*(ac|dc))/i.exec(part.mpn)?.[1];
    out.push(pn);
    if (k === 'relay' && v) out.push(`${pn} DC${v}`);
  }
  return [...new Set(out)].map(x => `${k}|${x}`);
}
/** The library key by part number alone: the value's first word ("1N4733A 5.1V" files under 1N4733A). */
export const pnKey = (part: CPart) => `${kindFor(part)}|${part.value.trim().toUpperCase().split(/\s+/)[0]}`;
/** One value an analysis needs that isn't filled in: the part (null for the room), what it is, and what needs it. */
export interface Missing {
  part: CPart | null;
  def: Def;
  uses: Use[];
}
const ENV: CPart = { id: '_env', kind: 'env', ref: 'Room', value: '', x: 0, y: 0, r: 0, p3: [0, 0, 0], r3: 0 };
/** Everything an analysis needs that isn't filled in. */
export function missing(circuit: Circuit, uses: Use[], lib: Library, ctx: (part: CPart) => Ctx): Missing[] {
  const out: Missing[] = [],
    want = new Set(uses);
  for (const part of [...circuit.parts, ...(want.has('em') ? [{ ...ENV, data: circuit.env }] : [])]) {
    if (/^\s*(not fitted|DNF|DNP|NF)\b/i.test(part.value)) continue;
    const k = kindFor(part),
      defs = DEFS[k];
    if (!defs) continue;
    const x = ctx(part);
    for (const def of defs) {
      const u = def.uses.filter(q => want.has(q));
      if (!u.length || def.optional || (def.when && !def.when(part, x, k => valueOf(part, k, lib)))) continue;
      const val = valueOf(part, def.key, lib);
      if (val === undefined || val.v === '' || (typeof val.v === 'number' && !isFinite(val.v)))
        out.push({ part: part.kind === 'env' ? null : part, def: def, uses: u });
    }
  }
  return out;
}
/** All the resolved values for the parts, to hand to the simulator: numbers only, by part id. */
export function resolve(circuit: Circuit, lib: Library): Record<string, Record<string, number | string>> {
  const out: Record<string, Record<string, number | string>> = {};
  for (const part of circuit.parts) {
    const k = kindFor(part),
      defs = DEFS[k] ?? [],
      o: Record<string, number | string> = {};
    for (const def of defs) {
      const val = valueOf(part, def.key, lib);
      if (val !== undefined) o[def.key] = val.v;
    }
    out[part.id] = o;
  }
  const e: CPart = { ...ENV, data: circuit.env },
    eo: Record<string, number | string> = {};
  for (const d of DEFS.env) {
    const val = valueOf(e, d.key, lib);
    if (val !== undefined) eo[d.key] = val.v;
  }
  out._env = eo;
  return out;
}
/** Thrown when an analysis can't run because values are missing. list says which; the app opens a dialog to fill them. */
export class MissingData extends Error {
  constructor(
    readonly list: Missing[],
    readonly what: string,
  ) {
    super(`${what} needs ${list.length} value${list.length > 1 ? "s that aren't" : " that isn't"} filled in yet.`);
  }
}

// ---------- fill-in sheets ----------
const csvq = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
/** A sheet to fill in: one row per value per part type (or per part, where it's the part's own). */
export function sheet(list: Missing[]): string {
  const seen = new Set<string>(),
    rows = ['part type,applies to,value name,key,unit,value,source,where to find it,needed for'];
  for (const m of list) {
    const part = m.part,
      lk = part ? libKey(part) : 'env|',
      id = `${lk}#${m.def.key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    rows.push(
      [
        lk,
        part ? `${part.ref}${part.unit ?? ''} ${part.value}` : 'the room',
        m.def.label,
        m.def.key,
        m.def.unit,
        '',
        '',
        m.def.where,
        m.uses.map(u => USE_NAME[u]).join('; '),
      ]
        .map(csvq)
        .join(','),
    );
  }
  return rows.join('\n') + '\n';
}
export function parseCsv(t: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [],
    f = '',
    q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') {
        if (t[i + 1] === '"') {
          f += '"';
          i++;
        } else q = false;
      } else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      row.push(f);
      f = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      row.push(f);
      rows.push(row);
      row = [];
      f = '';
    } else f += ch;
  }
  if (f || row.length) {
    row.push(f);
    rows.push(row);
  }
  return rows;
}
/** Reads a filled-in sheet (or our JSON) back: rows with a value and a source go into the library; the room into the circuit. Rows without a source are refused. */
export function readSheet(text: string): { lib: Library; env: PartData; skipped: string[] } {
  const lib: Library = {},
    env: PartData = {},
    skipped: string[] = [];
  if (text.trim().startsWith('{')) {
    const j = JSON.parse(text);
    return { lib: j.lib ?? j, env: j.env ?? {}, skipped };
  }
  const rows = parseCsv(text),
    h = rows.shift()?.map(x => x.trim().toLowerCase()) ?? [],
    col = (n: string) => h.indexOf(n),
    [ct, ck, cv, cs] = [col('part type'), col('key'), col('value'), col('source')];
  if (ct < 0 || ck < 0 || cv < 0 || cs < 0)
    throw new Error('That sheet is missing a column: it needs “part type”, “key”, “value” and “source”.');
  for (const r of rows) {
    const type = r[ct]?.trim(),
      key = r[ck]?.trim(),
      raw = r[cv]?.trim(),
      src = r[cs]?.trim();
    if (!type || !key || !raw) continue;
    if (!src) {
      skipped.push(`${type} ${key}: no source given`);
      continue;
    }
    const kind = type.split('|')[0],
      def = DEFS[kind]?.find(def => def.key === key);
    if (!def) {
      skipped.push(`${type} ${key}: not a value FurForm uses`);
      continue;
    }
    const v = def.text ? raw : Number(raw.replace(/[^\d.eE+-]/g, ''));
    if (!def.text && !isFinite(v as number)) {
      skipped.push(`${type} ${key}: “${raw}” isn't a number`);
      continue;
    }
    if (kind === 'env') env[key] = { v, src };
    else (lib[type] ??= {})[key] = { v, src };
  }
  return { lib, env, skipped };
}
