// More parts from an imported design: logic chips (by the pin names their symbols give, or the maker's pinout where
// the symbol names nothing), regulators and references by their pin names, resistor networks, LED and nixie
// displays, thermistors, transistor arrays, DACs, switching-regulator controllers and charge pumps.
import type { Chip, PinIn } from './chips';
import { chipOf, normPin } from './chips';

const T = (family: Chip['family'], units: Record<string, string>[], shared: Record<string, string>, from: string, more: Partial<Chip> = {}): Chip => ({
  family,
  units,
  shared,
  from,
  ...more,
});
const DESIGN = 'the pin names in the design';

/** Maps roles to the design's pins by name: each role's candidate names (normalised), case-insensitive. */
function byNames(pins: PinIn[], want: Record<string, string[]>, opt: string[] = []): Record<string, string> | string {
  const by = new Map<string, string>();
  for (const q of pins) if (q.fn) by.set(normPin(q.fn), q.pin);
  const out: Record<string, string> = {};
  for (const [role, names] of Object.entries(want)) {
    const pin = names.map(n => by.get(normPin(n))).find(Boolean);
    if (pin) out[role] = pin;
    else if (!opt.includes(role)) return `its pins don't name ${names[0]}`;
  }
  return out;
}
/** The same, case-sensitively (for symbols that name inputs A–D and segment outputs a–g). */
function byExact(pins: PinIn[], want: Record<string, string>): Record<string, string> | string {
  const out: Record<string, string> = {};
  for (const [role, name] of Object.entries(want)) {
    const q = pins.find(p => p.fn === name);
    if (!q) return `its pins don't name ${name}`;
    out[role] = q.pin;
  }
  return out;
}
/** Roles from a maker pinout by number, checked against whatever names the design gives those pins. */
function byNumbers(pins: PinIn[], map: Record<string, string>, names: Record<string, string[]> = {}): Record<string, string> | string {
  const have = new Map(pins.map(q => [q.pin, q]));
  for (const [role, n] of Object.entries(map)) {
    const q = have.get(n);
    if (!q) return `pin ${n} (${role}) isn't in the design`;
    const ok = names[role.replace(/\..*$/, '')];
    if (q.fn && ok && !ok.map(normPin).includes(normPin(q.fn))) return `pin ${n} is named ${q.fn}, the maker's pinout has ${role}`;
    if (q.type && /^(output|tri_state|open_collector)$/.test(q.type) && /^(A|B|C|D|IN|I)\d*\.|^[abcd]\d*$|^in/i.test(role) && !/^(Q|Y|OUT)/i.test(role))
      return `pin ${n} is an output in the design, the maker's pinout has an input`;
  }
  return { ...map };
}
const range = (pre: string, n: number, from = 0, post = '') => Array.from({ length: n }, (_, k) => `${pre}${k + from}${post}`);
const same = (names: string[]) => Object.fromEntries(names.map(n => [n, [n]]));
const sup = (pins: PinIn[], vdd: string[], vss: string[]) => {
  const r = byNames(pins, { VDD: vdd, VSS: vss });
  return typeof r === 'string' ? null : r;
};
const logic = (fn: string, roles: Record<string, string> | string, pins: PinIn[], from = DESIGN): Chip | string => {
  if (typeof roles === 'string') return roles;
  const s = sup(pins, ['VDD', 'VCC'], ['VSS', 'GND']);
  if (!s) return "its pins don't name its supply (VDD or VCC, and VSS or GND)";
  return T('digital', [roles], s, from, { fn });
};

/** Logic chips. */
function digitalOf(v: string, s: string, pins: PinIn[]): Chip | string | null {
  const is = (re: RegExp) => re.test(v) || re.test(s);
  // two D flip-flops with set and reset: by the maker's pinout (both sections share pin names)
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS|AC)?74\b/))
    return logic(
      'dff74',
      byNumbers(pins, { 'R_N.A': '1', 'D.A': '2', 'C.A': '3', 'S_N.A': '4', 'Q.A': '5', 'Q_N.A': '6', 'Q_N.B': '8', 'Q.B': '9', 'S_N.B': '10', 'C.B': '11', 'D.B': '12', 'R_N.B': '13' }, {
        R_N: ['~{R}', 'R', 'CLR'],
        D: ['D'],
        C: ['C', 'CLK', 'CP'],
        S_N: ['~{S}', 'S', 'PR'],
        Q: ['Q'],
        Q_N: ['~{Q}'],
      }),
      pins,
      "the maker's pinout (dual D flip-flop, DIP-14)",
    );
  if (is(/^(CD|HEF|MC1)?4013/))
    return logic(
      'dff4013',
      byNumbers(pins, { 'Q.A': '1', 'Q_N.A': '2', 'C.A': '3', 'R.A': '4', 'D.A': '5', 'S.A': '6', 'S.B': '8', 'D.B': '9', 'R.B': '10', 'C.B': '11', 'Q_N.B': '12', 'Q.B': '13' }, {
        Q: ['Q'],
        Q_N: ['~{Q}'],
        C: ['C', 'CLK'],
        R: ['R'],
        D: ['D'],
        S: ['S'],
      }),
      pins,
      "the maker's pinout (dual D flip-flop, DIP-14)",
    );
  if (is(/^(CD|HEF|MC1)?4538|^CD14538/))
    return logic(
      'mono',
      byNumbers(pins, { 'RXCX.A': '2', 'R.A': '3', 'CLK+.A': '4', 'CLK-.A': '5', 'Q.A': '6', 'Q_N.A': '7', 'Q_N.B': '9', 'Q.B': '10', 'CLK-.B': '11', 'CLK+.B': '12', 'R.B': '13', 'RXCX.B': '14' }, {
        RXCX: ['RxCx'],
        R: ['R', '~{R}'],
        'CLK+': ['Clk+', '+TR'],
        'CLK-': ['Clk-', '-TR'],
        Q: ['Q'],
        Q_N: ['~{Q}'],
      }),
      pins,
      "the maker's pinout (dual monostable, DIP-16)",
    );
  // registers, counters and the rest by their pin names
  const n = (fn: string, want: Record<string, string[]>, opt: string[] = []) => logic(fn, byNames(pins, want, opt), pins);
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS|AC)?174\b/)) return n('74174', { ...same([...range('D', 6), ...range('Q', 6)]), CP: ['Cp', 'CLK'], MR_N: ['~{Mr}', '~{MR}', 'CLR_n'] });
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS|AC)?273\b/)) return n('74273', { ...same([...range('D', 8), ...range('Q', 8)]), CP: ['Cp', 'CLK'], MR_N: ['~{Mr}', '~{MR}'] });
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS|AC)?374\b/)) return n('74374', { ...same([...range('D', 8), ...range('O', 8)]), CP: ['Cp', 'CLK'], OE: ['OE', '~{OE}'] });
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS|AC)?574\b/)) return n('74574', { ...same([...range('D', 8), ...range('Q', 8)]), CP: ['Cp', 'CLK'], OE: ['OE', '~{OE}'] });
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS|AC)?373\b/)) return n('74373', { ...same([...range('D', 8), ...range('O', 8)]), LE: ['LE'], OE: ['OE', '~{OE}'] });
  if (is(/^(SN|CD|MC)?74(HC|HCT)?595\b/))
    return n('74595', { ...same(['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH', "QH'", 'SER', 'SRCLK', 'RCLK']), SRCLR_N: ['~{SRCLR}'], OE_N: ['~{OE}'] });
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS)?165\b/)) return n('74165', { ...same([...range('D', 8), 'DS', 'CP', 'Q7']), PL_N: ['~{PL}'], CE_N: ['~{CE}'], Q7_N: ['~{Q7}'] });
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS)?164\b/)) return n('74164', { ...same(['A', 'B', 'CLK', 'QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH']), CLR_N: ['CLR_n', '~{CLR}'] });
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS)?161\b/)) return n('74161', { ...same(['CP', 'D0', 'D1', 'D2', 'D3', 'CEP', 'CET', 'Q0', 'Q1', 'Q2', 'Q3', 'TC']), MR_N: ['~{MR}'], PE_N: ['~{PE}'] });
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS)?191\b/)) return n('74191', { ...same(['P0', 'P1', 'P2', 'P3', 'D/U', 'Q0', 'Q1', 'Q2', 'Q3']), PL: ['Pl', '~{PL}'], CE: ['Ce', '~{CE}'], CP: ['Cp', 'CLK'], TC: ['Tc'], RC: ['Rc', '~{RC}'] });
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS)?192\b/)) return n('74192', { ...same(['A', 'B', 'C', 'D', 'UP', 'DOWN', 'CLR', 'QA', 'QB', 'QC', 'QD']), LOAD_N: ['~{LOAD}'], CO_N: ['~{CO}'], BO_N: ['~{BO}'] });
  if (is(/^(CD|HEF|MC1|SN74HC|74HC)?4040/)) {
    const q1 = pins.some(p => p.fn === 'Q12');
    return n(q1 ? '4040q1' : '4040', { ...same(q1 ? range('Q', 12, 1) : range('Q', 12)), CLK: ['CLK', 'CP'], RESET: ['Reset', 'RST', 'MR'] });
  }
  if (is(/^(CD|HEF|MC1)?4060/))
    return n('4060', { ...same(['Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9', 'Q10', 'Q12', 'Q13', 'Q14', 'CLR']), Φ1_N: ['~{Φ1}', 'RS', 'PI'], Φ0: ['Φ0', 'RTC'], Φ0_N: ['~{Φ0}', 'CTC'] }, ['Φ0', 'Φ0_N']);
  if (is(/^(CD|HEF|MC1)?451[06]/)) return n(/4516/.test(v) ? '4516' : '4510', same(['PE', 'CLK', 'U/D', 'CI', 'RST', 'A1', 'A2', 'A3', 'A4', 'Q1', 'Q2', 'Q3', 'Q4', 'CO']));
  if (is(/^(CD)?40110/)) return n('40110', { ...same(['CKU', 'CKD', 'LE', 'RST']), TE_N: ['TE_n'], CARRY_N: ['CARRY_n'], BORROW_N: ['BORROW_n'], A: ['a'], B: ['b'], C: ['c'], D: ['d'], E: ['e'], F: ['f'], G: ['g'] });
  if (is(/^(CD|HEF|MC1)?4511/)) {
    if (pins.some(p => p.fn === 'DA'))
      return n('4511', { DA: ['DA'], DB: ['DB'], DC: ['DC'], DD: ['DD'], LT_N: ['~{LT}'], BL_N: ['~{BI}', '~{BL}'], LE: ['~{EL}', 'LE'], ...Object.fromEntries('ABCDEFG'.split('').map(x => [`Q${x}`, [`Q${x.toLowerCase()}`]])) });
    return logic('4511', byExact(pins, { DA: 'A', DB: 'B', DC: 'C', DD: 'D', LT_N: 'LT_n', BL_N: 'BL_n', LE: 'LE', QA: 'a', QB: 'b', QC: 'c', QD: 'd', QE: 'e', QF: 'f', QG: 'g' }), pins);
  }
  if (is(/^(SN|CD)?74141|^K155ID1/)) return n('74141', same(['A', 'B', 'C', 'D', ...range('', 10)]));
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS)?138\b/)) return n('74138', { ...same(['A0', 'A1', 'A2', 'E2']), E0_N: ['~{E0}', '~{E1}'.replace('1', '0')], E1_N: ['~{E1}'], ...Object.fromEntries(range('', 8).map(k => [`Y${k}_N`, [`~{Y${k}}`]])) });
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS)?154\b/)) return n('74154', same(['A0', 'A1', 'A2', 'A3', 'E0', 'E1', ...range('S', 16)]));
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS)?153\b/)) return n('74153', same(['S0', 'S1', 'EA', 'EB', 'I0A', 'I1A', 'I2A', 'I3A', 'I0B', 'I1B', 'I2B', 'I3B', 'ZA', 'ZB']));
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS)?157\b/)) return n('74157', same(['S', 'E', 'I0A', 'I1A', 'I0B', 'I1B', 'I0C', 'I1C', 'I0D', 'I1D', 'ZA', 'ZB', 'ZC', 'ZD']));
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS)?688\b/)) return n('74688', same(['G', 'P=R', ...range('P', 8), ...range('R', 8)]));
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS)?244\b/)) {
    if (pins.some(p => p.fn === '1OE')) return n('74244', same(['1OE', '2OE', ...range('1A', 4), ...range('2A', 4), ...range('1Y', 4), ...range('2Y', 4)]));
    return n('74244n', same(['OEA', 'OEB', ...range('I', 4, 0, 'A'), ...range('I', 4, 0, 'B'), ...range('O', 4, 0, 'A'), ...range('O', 4, 0, 'B')]));
  }
  if (is(/^(CD|HEF|MC1)?4050/)) return n('4050', same([...range('', 6, 1, 'A'), ...range('', 6, 1, 'Y')]));
  if (is(/^(CD|HEF|MC1)?4078/)) return n('4078', same(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'OR', 'NOR']));
  if (is(/^(CD|HEF|MC1)?4517/)) return n('4517', same(['DA', 'CLA', 'WEA', 'DB', 'CLB', 'WEB', 'Q16A', 'Q32A', 'Q48A', 'Q64A', 'Q16B', 'Q32B', 'Q48B', 'Q64B']));
  if (is(/^(CD|HEF|MC1)?4520/))
    return logic(
      '4520',
      byNumbers(pins, { 'CK.A': '1', 'EN.A': '2', 'Q1.A': '3', 'Q2.A': '4', 'Q3.A': '5', 'Q4.A': '6', 'R.A': '7', 'CK.B': '9', 'EN.B': '10', 'Q1.B': '11', 'Q2.B': '12', 'Q3.B': '13', 'Q4.B': '14', 'R.B': '15' }, {
        CK: ['CK', 'CLK', 'CLOCK'],
        EN: ['Enable', 'EN'],
        Q1: ['Q1'],
        Q2: ['Q2'],
        Q3: ['Q3'],
        Q4: ['Q4'],
        R: ['Reset', 'R', 'RST'],
      }),
      pins,
      "the maker's pinout (dual binary counter, DIP-16)",
    );
  if (is(/^AM26LS31/)) return n('am26ls31', { ...same(['G', '1A', '2A', '3A', '4A', '1Y', '1Z', '2Y', '2Z', '3Y', '3Z', '4Y', '4Z']), G_N: ['~{G}', 'G_n'] });
  if (is(/^AM26LS32/)) return n('am26ls32', { ...same(['G', '1A+', '1B-', '2A+', '2B-', '3A+', '3B-', '4A+', '4B-', '1Y', '2Y', '3Y', '4Y']), G_N: ['G_n', '~{G}'] });
  if (is(/^(27C?\d{2,3}|28C\d+)/))
    return n(
      'rom',
      // a ROM drawn on a static RAM's symbol (28C64 on a 6264): I/O pins are its data, CS1 its chip enable; its WE isn't used
      { ...same(range('A', 15)), ...Object.fromEntries(range('D', 8).map((d, k) => [d, [d, `I/O${k}`]])), CE_N: ['~{CE}', '~{CS1}'], OE_N: ['~{OE}'] },
      range('A', 15).slice(11),
    );
  if (is(/^(HY|HM|CY|IS)?6264|^6264/))
    return n('sram', { ...same([...range('A', 13), ...range('I/O', 8), 'CS2']), CS1_N: ['~{CS1}'], OE_N: ['~{OE}'], WE_N: ['~{WE}'] });
  // gates the symbol leaves unnamed: by the maker's pinout, checked against the design's pin types
  const quad2 = (fn: string) =>
    logic(fn, byNumbers(pins, { 'A.1': '1', 'B.1': '2', 'Y.1': '3', 'A.2': '4', 'B.2': '5', 'Y.2': '6', 'Y.3': '8', 'A.3': '9', 'B.3': '10', 'Y.4': '11', 'A.4': '12', 'B.4': '13' }), pins, "the maker's pinout (quad 2-input gate, DIP-14)");
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS)?86\b/) && !pins.some(p => p.fn === '1A')) return quad2('xor4');
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS)?(14|04)\b/) && !pins.some(p => p.fn === '1A'))
    return logic(
      /14$/.test(v.replace(/\D+$/, '')) || /14\b/.test(s) ? 'schmitt6' : 'inv6',
      byNumbers(pins, { 'A.1': '1', 'Y.1': '2', 'A.2': '3', 'Y.2': '4', 'A.3': '5', 'Y.3': '6', 'Y.4': '8', 'A.4': '9', 'Y.5': '10', 'A.5': '11', 'Y.6': '12', 'A.6': '13' }),
      pins,
      "the maker's pinout (hex inverter, DIP-14)",
    );
  if (is(/^(SN|CD|MC)?74(HC|HCT|LS)?21\b/))
    return logic('and4x2', byNumbers(pins, { 'A.1': '1', 'B.1': '2', 'C.1': '4', 'D.1': '5', 'Y.1': '6', 'Y.2': '8', 'A.2': '9', 'B.2': '10', 'C.2': '12', 'D.2': '13' }), pins, "the maker's pinout (dual 4-input AND, DIP-14)");
  if (/^CXO|OSC/i.test(s)) return n('clock', { EN: ['EN', 'OE'], OUT: ['OUT'] }, ['EN']);
  return null;
}

/** Regulators and references named by their pins; resistor networks; displays; arrays; converters. */
export function moreChipOf(value: string, sym: string, pins: PinIn[]): Chip | string | null {
  const v = value.trim().toUpperCase(),
    s = sym.toUpperCase();
  const d = digitalOf(v, s, pins);
  if (d) return d;
  const role = (want: Record<string, string[]>, opt: string[] = []) => byNames(pins, want, opt);
  const IN = ['IN', 'VI', 'VIN'],
    OUT = ['OUT', 'VO', 'VOUT'];
  // fixed and adjustable regulators, references
  if (/^(L?78L?\d\d|LM78|MC78|LD1117|MCP1702|REF-?0[12]|L?79L?\d\d|LM79|MC79|LM337)/.test(v) || /^(L78|L79|LD1117|MCP1702|REF0|LM337)/.test(s)) {
    const neg = /79|337/.test(v + s),
      adj = /337/.test(v + s);
    const r = role(adj ? { in: IN, out: OUT, adj: ['ADJ'] } : { in: IN, out: OUT, gnd: ['GND'] });
    if (typeof r === 'string') return r;
    return T(neg ? 'nreg' : 'reg', [r], {}, DESIGN);
  }
  if (/^TL431|^LM431/.test(v) || /^TL431/.test(s)) {
    const r = role({ ref: ['REF', 'R'], a: ['A', 'ANODE'], k: ['K', 'CATHODE', 'C'] });
    return typeof r === 'string' ? r : T('shunt', [r], {}, DESIGN);
  }
  if (/^TDA20[35]0/.test(v)) {
    const r = role({ '+': ['+'], '-': ['-'], out: [''], 'V+': ['+Vs', 'V+'], 'V-': ['-Vs', 'V-'] }, ['out']);
    if (typeof r === 'string') return r;
    const out = pins.find(p => !p.fn)?.pin;
    if (!out) return "its output pin can't be told";
    return T('opamp', [{ '+': r['+'], '-': r['-'], out }], { 'V+': r['V+'], 'V-': r['V-'] }, DESIGN);
  }
  // resistor networks: separate resistors (Rn.1 to Rn.2) or a row with one common pin
  if (/^R_PACK|^R_NETWORK|^SIP\d+_\d+R/.test(s)) {
    const by = new Map(pins.map(q => [q.fn, q.pin]));
    const units: Record<string, string>[] = [];
    if (pins.some(q => /^R\d+\.1$/.test(q.fn)))
      for (let k = 1; by.has(`R${k}.1`); k++) units.push({ a: by.get(`R${k}.1`)!, b: by.get(`R${k}.2`)! });
    else {
      const com = by.get('common');
      if (!com) return "its pins don't name the common pin";
      for (const q of pins) if (q.pin !== com && q.fn !== 'common') units.push({ a: com, b: q.pin });
    }
    return units.length ? T('rnet', units, {}, DESIGN) : "its pins don't say which form its resistors";
  }
  // 7-segment LED displays: a, b … g and DP against the common pin(s); common anode or cathode by the symbol
  if (/^(HDSP|LTS|SC\d|7SEG|7-SEGMENT)/.test(s) || /7-SEGMENT|DIGIT/.test(v)) {
    const segs = pins.filter(q => /^(A|B|C|D|E|F|G|DP)$/i.test(q.fn));
    const com = pins.filter(q => /^(CA|CC|C\.K\.|C\.A\.|COM|COMMON)$/i.test(q.fn)).map(q => q.pin);
    if (segs.length < 7 || !com.length) return "its pins don't name its segments and common pin";
    const ca = com.length && pins.some(q => /^(CA|C\.A\.)$/i.test(q.fn)) ? 'ca' : 'cc';
    return T('leds', segs.map(q => ({ seg: q.pin })), Object.fromEntries(com.map((p, i) => [`COM${i}`, p])), DESIGN, { common: ca });
  }
  if (/^IN-?\d+|NIXIE/.test(v) || /^IN\d+_SOCKET|NIXIE/.test(s)) {
    const an = pins.find(q => /^anode$/i.test(q.fn))?.pin;
    if (!an) return "its pins don't name the anode";
    return T('nixie', pins.filter(q => q.pin !== an).map(q => ({ k: q.pin, name: q.fn })), { A: an }, DESIGN);
  }
  if (/^THERMISTOR|NTC/.test(s) && pins.length === 2) return T('ntc', [{ a: pins[0].pin, b: pins[1].pin }], {}, 'two pins');
  if (/^ULN200[34]/.test(v)) {
    const units: Record<string, string>[] = [];
    for (let k = 1; k <= 7; k++) {
      const r = role({ i: [`I${k}`, `IN${k}`], o: [`O${k}`, `OUT${k}`] });
      if (typeof r === 'string') return r;
      units.push(r);
    }
    const sh = role({ GND: ['GND', 'E'], COM: ['COM'] });
    return typeof sh === 'string' ? sh : T('darl', units, sh, DESIGN);
  }
  if (/^(AD|TLC)75(24|41)/.test(v)) {
    const nb = /7541/.test(v) ? 12 : 8;
    // bit k (0 = least significant): AD7524 DB0..DB7; AD7541 B1 (MSB) .. B12
    const bitPins: string[] = [];
    for (let k = 0; k < nb; k++) {
      const names = nb === 8 ? [`DB${k}`] : [`B${nb - k}`, `B${nb - k}(MSB)`, ...(k === nb - 1 ? ['B1(MSB)'] : [])];
      const q = pins.find(p => names.map(normPin).includes(normPin(p.fn)));
      if (!q) return `its pins don't name bit ${names[0]}`;
      bitPins.push(q.pin);
    }
    const r = role({ out1: ['OUT1'], out2: ['OUT2'], ref: ['REF', 'VREF'], rfb: ['RFB'], VDD: ['VDD'], GND: ['GND'] });
    if (typeof r === 'string') return r;
    const { VDD, GND, ...u } = r;
    return T('dac', [{ ...u, ...Object.fromEntries(bitPins.map((p, k) => [`b${k}`, p])) }], { VDD, GND }, DESIGN, { n: nb });
  }
  if (/^TL494|^TL594|^KA7500/.test(v)) {
    const r = role({ ...Object.fromEntries(['1IN+', '1IN-', '2IN+', '2IN-', 'FB', 'DTC', 'CT', 'RT', 'C1', 'E1', 'C2', 'E2', 'OUTCTRL', 'REF'].map(x => [x, [x]])) });
    if (typeof r === 'string') return r;
    const sh = role({ VCC: ['VCC'], GND: ['GND'] });
    return typeof sh === 'string' ? sh : T('pwm', [r], sh, DESIGN, { fn: 'tl494' });
  }
  if (/^MC3[34]063/.test(v)) {
    const r = role({ swc: ['SW_C'], swe: ['SW_E'], ct: ['CT'], fb: ['FB'], ipk: ['IPK'], drvc: ['DRV_C'] });
    if (typeof r === 'string') return r;
    const sh = role({ VCC: ['VCC'], GND: ['GND'] });
    return typeof sh === 'string' ? sh : T('pwm', [r], sh, DESIGN, { fn: 'mc34063' });
  }
  if (/^(ICL|MAX|TC)7660/.test(v)) {
    const r = role({ capp: ['CAP+'], capm: ['CAP-'], out: ['VOUT'], osc: ['OSC'], lv: ['LV'] }, ['osc', 'lv']);
    if (typeof r === 'string') return r;
    const sh = role({ VDD: ['V+'], GND: ['GND'] });
    return typeof sh === 'string' ? sh : T('pump', [r], sh, DESIGN);
  }
  return null;
}

/** Why a part that is a computer, a converter or a delay line isn't simulated (nothing here models it). */
export function notModelled(value: string, sym: string): string | null {
  const v = (value + ' ' + sym).toUpperCase();
  if (/65C02|W65C02|6502|65C22|W65C22|6522|68B50|6850|ACIA/.test(v)) return 'a computer chip: it runs a program, and the programs are not written, so it is kept as pins only';
  if (/ADC0804|ICL7107|ICL7135|TC7107/.test(v)) return "an analog-to-digital converter with its own counting logic: FurForm has no model for it yet; its pins are kept";
  if (/MN300\d|MN310\d|BBD/.test(v)) return 'a bucket-brigade delay line and its clock driver: FurForm has no model for these yet; their pins are kept';
  return null;
}

/** Any chip FurForm simulates from its data: the core families first, then these; else the reason it can't. */
export function anyChipOf(value: string, sym: string, pins: PinIn[]): Chip | string | null {
  const a = chipOf(value, sym, pins);
  if (a && typeof a === 'object') return a;
  const b = moreChipOf(value, sym, pins);
  if (b && typeof b === 'object') return b;
  return notModelled(value, sym) ?? (typeof b === 'string' ? b : a);
}
