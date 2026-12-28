// What an imported part is, from what the design file says about it: its symbol, description, value and pin names.
// Nothing here guesses. A switch gets a contact table only when its pin names or its symbol settle it; otherwise it
// is kept with all its pins and asks for its table. Chip sections come from the pin names, or from the maker's pinout.

/** One pin of an imported part: its number and the name the design gives it. */
export interface PinIn {
  pin: string;
  fn: string;
  /** the pin's electrical type in the design ("input", "output", "power_in") */
  type?: string;
}
/** A switch's positions and, for each, the pairs of pins it closes. */
export interface Contacts {
  positions: string[];
  closed: [string, string][][];
  /** what settled the table */
  from: string;
  /** how the table's values were found, when a loaded table says (calculated, data sheet, measured) */
  label?: string;
}
/** A multi-section part: each section's pins by role, the pins all sections share, and where the pinout comes from. */
export interface Sections {
  units: { name: string; pins: Record<string, string> }[];
  shared: Record<string, string>;
  from: string;
}

/** Position names from a value like "OSC RANGE: 1, 10, 100, 1000 Hz", if it lists exactly n of them. */
function namesFrom(value: string, n: number): string[] | null {
  const after = value.includes(':') ? value.slice(value.indexOf(':') + 1) : '';
  const l = after
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  return l.length === n ? l : null;
}

/** A switch's contact table from its pins, symbol and description; a reason string when they don't settle it. */
export function switchTable(sym: string, desc: string, value: string, pins: PinIn[]): Contacts | string {
  const by = new Map(pins.map(p => [p.fn.toLowerCase(), p.pin]));
  // rotary: a wiper and numbered positions ("pos_1" ... "pos_n"); position k joins the wiper to pos_k
  const pos = pins.filter(p => /^pos_?\d+$/i.test(p.fn)).sort((a, b) => +a.fn.replace(/\D/g, '') - +b.fn.replace(/\D/g, ''));
  const wipers = pins.filter(p => /^wiper/i.test(p.fn));
  if (pos.length >= 2 && wipers.length === 1) {
    const w = wipers[0].pin;
    return {
      positions: namesFrom(value, pos.length) ?? pos.map(p => p.fn.replace(/\D/g, '')),
      closed: pos.map(p => [[w, p.pin]]),
      from: 'pin names: a wiper and numbered positions',
    };
  }
  // poles with a common and named throws ("a_com", "a_override", "a_locked"): each throw name is a position
  const com = pins.filter(p => /^([a-z0-9]+)_com$/i.test(p.fn));
  if (com.length) {
    const poles = com.map(p => p.fn.replace(/_com$/i, '').toLowerCase());
    const throwsOf = (pole: string) => pins.filter(p => p.fn.toLowerCase().startsWith(pole + '_') && !/_com$/i.test(p.fn));
    const names = throwsOf(poles[0]).map(p => p.fn.slice(poles[0].length + 1).toLowerCase());
    const same = poles.every(pl => {
      const t = throwsOf(pl).map(p => p.fn.slice(pl.length + 1).toLowerCase());
      return t.length === names.length && t.every(x => names.includes(x));
    });
    if (names.length >= 2 && same)
      return {
        positions: names,
        closed: names.map(n => poles.map(pl => [by.get(`${pl}_com`)!, by.get(`${pl}_${n}`)!] as [string, string])),
        from: 'pin names: a common and named throws on each pole',
      };
  }
  // BCD thumbwheel: a common and the 1, 2, 4, 8 contacts, which close for a 1
  if (/thumbwheel/i.test(sym + desc) && /BCD/i.test(sym + desc) && by.has('c') && ['1', '2', '4', '8'].every(b => by.has(b)))
    return {
      positions: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
      closed: Array.from({ length: 10 }, (_, d) =>
        [1, 2, 4, 8].filter(b => d & b).map(b => [by.get('c')!, by.get(String(b))!] as [string, string]),
      ),
      from: 'symbol: BCD thumbwheel, contacts close for a 1',
    };
  // KiCad's switched mono jack: with no plug in, the tip touches its normalling contact TN
  const pinNo = new Set(pins.map(p => p.pin));
  if (/^AudioJack2_SwitchT$/i.test(sym) && ['S', 'T', 'TN'].every(p => pinNo.has(p)))
    return {
      positions: ['no plug', 'plug in'],
      closed: [[['T', 'TN']], []],
      from: 'KiCad symbol AudioJack2_SwitchT (the tip is normalled to TN until a plug goes in)',
    };
  // a plain two-pin switch: open or closed
  if (pins.length === 2)
    return { positions: ['open', 'closed'], closed: [[], [[pins[0].pin, pins[1].pin]]], from: 'two pins' };
  return `its pins (${pins.map(p => p.fn || p.pin).join(', ')}) don't say which close in each position. Send its pin table: the positions, and which pins each one joins.`;
}

/** Symbols that are only places to connect: nothing in them to simulate. */
export const isPoint = (sym: string, ref: string) =>
  /^(Conn_|TestPoint|TEST_LOOP|MountingHole|DA15|DB25|DE9|DC37|DIN-5|VGA_SOCKET|CABLE_WIRES|W\d+$|NOVAL_PLUG)/i.test(sym) ||
  /^(TP|H|J|P|W|CN|X)\d/.test(ref) && /^(Conn|TestPoint|MountingHole)/i.test(sym);

/** A switch symbol, by its name or reference. */
export const isSwitch = (sym: string, ref: string) =>
  /^(SW_|TOGGLE|ROTARY|THUMBWHEEL|AudioJack\d?_Switch)/i.test(sym) || /^SW\d/.test(ref);

// Dual and quad op-amps and comparators share one pinout per family. From the makers' datasheets.
type Pinout = { units: string[][]; shared: Record<string, string> };
const DUAL: Pinout = { units: [['A', '1', '2', '3'], ['B', '7', '6', '5']], shared: { 'V-': '4', 'V+': '8' } };
const QUAD: Pinout = {
  units: [['A', '1', '2', '3'], ['B', '7', '6', '5'], ['C', '8', '9', '10'], ['D', '14', '13', '12']],
  shared: { 'V+': '4', 'V-': '11' },
};
const PINOUTS: [RegExp, Pinout, string][] = [
  [/^(TL072|TL062|TL082|NE5532|LM358|LM393|MC1458|RC4558)/i, DUAL, "the maker's datasheet (standard dual pinout, DIP-8)"],
  [/^(TL074|TL064|TL084|LM324)/i, QUAD, "the maker's datasheet (standard quad pinout, DIP-14)"],
  [
    /^LM339/i,
    {
      units: [['1', '2', '4', '5'], ['2', '1', '6', '7'], ['3', '14', '8', '9'], ['4', '13', '10', '11']],
      shared: { 'V+': '3', 'GND': '12' },
    },
    'Texas Instruments LM339 datasheet (DIP-14)',
  ],
];
/** A package's sections: from the maker's pinout for the op-amps and comparators above, or from pin names such as
 *  "1A", "2Y" (gates) and "R3.1" (resistor networks). null for a part of one piece. */
export function sectionsOf(value: string, pins: PinIn[]): Sections | null {
  const known = PINOUTS.find(([re]) => re.test(value.trim()));
  if (known) {
    const [, p, from] = known,
      have = new Set(pins.map(q => q.pin));
    // the design's own pin names must agree with the pinout: "-" and "+" on the inputs, "V+" and "V-" where shared
    const fnOf = new Map(pins.map(q => [q.pin, q.fn])),
      agrees =
        p.units.every(([, , inm, inp]) => fnOf.get(inm) === '-' && fnOf.get(inp) === '+') &&
        Object.entries(p.shared).every(([k, n]) => !fnOf.get(n) || fnOf.get(n) === k || (k === 'GND' && fnOf.get(n) === 'V-'));
    if (p.units.every(u => u.slice(1).every(n => have.has(n))) && agrees)
      return {
        units: p.units.map(([name, out, inm, inp]) => ({ name, pins: { out, '-': inm, '+': inp } })),
        shared: p.shared,
        from,
      };
  }
  // numbered pin names: "1A", "1B", "1Y" or "R1.1", "R1.2"
  const groups = new Map<string, Record<string, string>>(),
    shared: Record<string, string> = {};
  for (const q of pins) {
    const g = /^(\d+)([A-Z]+\d*)$/i.exec(q.fn) ?? /^R(\d+)\.(\d+)$/i.exec(q.fn);
    if (g) (groups.get(g[1]) ?? groups.set(g[1], {}).get(g[1])!)[g[2]] = q.pin;
    else if (q.fn) shared[q.fn] = q.pin;
  }
  if (groups.size >= 2)
    return {
      units: [...groups].sort((a, b) => +a[0] - +b[0]).map(([name, p]) => ({ name, pins: p })),
      shared,
      from: 'the pin names in the design',
    };
  return null;
}

/** An LED's colour from its value ("RED POWER ON"), or null if it doesn't name one. */
export const ledColour = (value: string) =>
  /\b(red|green|yellow|amber|orange|blue|white)\b/i.exec(value)?.[1].toLowerCase().replace('amber', 'yellow') ?? null;

/** Relay symbols whose pin numbers say which is the coil and which are the contacts: the symbol's own pin names,
 *  or (Omron G2RL and other EN 50005 numbering) A1/A2 the coil and, for contact n, n1 common, n2 break, n4 make. */
export function relaySpec(sym: string, pins: PinIn[]): { coil: [string, string]; poles: { com: string; no?: string; nc?: string }[] } | null {
  const fn = (re: RegExp) => pins.filter(q => re.test(q.fn ?? '')).map(q => q.pin);
  const coil = fn(/^coil$/i);
  if (coil.length === 2) {
    const poles = [];
    for (let k = 1; k <= 4; k++) {
      const com = fn(new RegExp(`^${k}_com$`, 'i'))[0];
      if (!com) break;
      poles.push({ com, no: fn(new RegExp(`^${k}_(on|no)$`, 'i'))[0], nc: fn(new RegExp(`^${k}_(rest|off|nc)$`, 'i'))[0] });
    }
    if (poles.length) return { coil: [coil[0], coil[1]], poles };
  }
  const has = new Set(pins.map(q => q.pin));
  if (has.has('A1') && has.has('A2')) {
    const poles = [];
    for (let k = 1; k <= 4; k++)
      if (has.has(`${k}1`)) poles.push({ com: `${k}1`, ...(has.has(`${k}4`) ? { no: `${k}4` } : {}), ...(has.has(`${k}2`) ? { nc: `${k}2` } : {}) });
    const used = 2 + poles.reduce((n, p) => n + 1 + (p.no ? 1 : 0) + (p.nc ? 1 : 0), 0);
    if (poles.length && used === pins.length) return { coil: ['A1', 'A2'], poles };
  }
  return null;
}
