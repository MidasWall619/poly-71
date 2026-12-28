// Data-sheet tables (one row per value: part, quantity, condition, min, typical, max, unit, label, source) turned into
// library values the simulator uses, each with its source. A value is the typical one where the sheet gives it,
// otherwise the limit it gives, said so in the source; a value worked out from others (a resistance from a voltage
// and a current) says how. Nothing is filled in that the table doesn't hold: those stay empty and are asked for.
import { parseCsv, type DataVal, type Library } from './partdata';

export interface SpecRow {
  part: string;
  quantity: string;
  condition: string;
  min: string;
  typical: string;
  max: string;
  unit: string;
  label: string;
  source: string;
}

/** Reads a data-sheet table (CSV with the columns above). */
export function readSpecs(text: string): SpecRow[] {
  const rows = parseCsv(text),
    h = rows.shift()?.map(x => x.trim().toLowerCase()) ?? [],
    need = ['part', 'quantity', 'condition', 'min', 'typical', 'max', 'unit', 'label', 'source'],
    col = need.map(k => h.indexOf(k));
  if (col.some(c => c < 0))
    throw new Error(`That table is missing a column: it needs ${need.map(k => `“${k}”`).join(', ')}.`);
  return rows
    .filter(r => r.length > 1 && r[col[0]]?.trim())
    .map(r => Object.fromEntries(need.map((k, i) => [k, (r[col[i]] ?? '').trim()])) as unknown as SpecRow);
}

const num = (s: string) => (/^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(s.trim()) ? +s : NaN);
/** The typical value, else the given limit, with which it is. */
function valueOf(r: SpecRow): { v: number; which: string } | null {
  const t = num(r.typical);
  if (isFinite(t)) return { v: t, which: '' };
  const mx = num(r.max),
    mn = num(r.min);
  if (isFinite(mx) && isFinite(mn)) return { v: (mx + mn) / 2, which: 'midway between the minimum and maximum, no typical value given' };
  if (isFinite(mx)) return { v: mx, which: 'the maximum, no typical value given' };
  if (isFinite(mn)) return { v: mn, which: 'the minimum, no typical value given' };
  return null;
}
const SCALE: Record<string, number> = {
  p: 1e-12,
  n: 1e-9,
  u: 1e-6,
  µ: 1e-6,
  m: 1e-3,
  '': 1,
  k: 1e3,
  M: 1e6,
  G: 1e9,
  f: 1e-15,
};
/** Converts between units of one kind ("pA" to "nA", "uA" to "mA", "mohm" to "ohm"). */
function convert(v: number, from: string, to: string): number | null {
  const norm = (u: string) => u.replace(/ohm/i, 'Ω').replace(/^u/, 'µ').trim();
  const f = norm(from),
    t = norm(to);
  if (f === t) return v;
  const split = (u: string) => {
    const m = /^([fpnuµmkMG]?)(A|V|Ω|s|F|Hz|W|S|H)$/.exec(u);
    return m ? [m[1], m[2]] : null;
  };
  const a = split(f),
    b = split(t);
  if (!a || !b || a[1] !== b[1]) return null;
  return (v * SCALE[a[0]]) / SCALE[b[0]];
}

type Out = Record<string, DataVal>;
interface Ctx {
  rows: SpecRow[];
  out: Out;
}
const cite = (r: SpecRow, which = '', how = '') =>
  `${how ? `calculated: ${how}; from ` : ''}${r.label}: ${r.source}${r.condition ? ` (${r.condition}${which ? `; ${which}` : ''})` : which ? ` (${which})` : ''}`;
/** The first row whose quantity matches (and condition, if given). */
const row = (c: Ctx, q: RegExp, cond?: RegExp) => c.rows.find(r => q.test(r.quantity) && (!cond || cond.test(r.condition)));
/** Puts one row's value in, converted to the key's unit. */
function put(c: Ctx, key: string, q: RegExp, unit: string, cond?: RegExp, scale = 1) {
  const r = row(c, q, cond);
  if (!r) return;
  const x = valueOf(r);
  if (!x) return;
  const v = unit === r.unit || unit === '%' || unit === '' ? x.v : convert(x.v, r.unit, unit);
  if (v === null) return;
  c.out[key] = { v: +(v * scale).toPrecision(6), src: cite(r, x.which, scale !== 1 ? `the sheet's value × ${+scale.toPrecision(4)}` : '') };
}
/** A resistance from a voltage drop and the current it is given at: the current read from the condition ("4 mA"). */
function rFrom(c: Ctx, key: string, q: RegExp, cond?: RegExp, drop?: (v: number, r: SpecRow) => number | null) {
  const r = row(c, q, cond);
  if (!r) return;
  const x = valueOf(r);
  const m = /([\d.]+)\s*(uA|µA|mA|A)\b/.exec(r.condition) ?? /([\d.]+)\s*(uA|µA|mA|A)\b/.exec(r.quantity);
  if (!x || !m) return;
  const vv = convert(x.v, r.unit || 'V', 'V');
  if (vv === null) return;
  const dv = drop ? drop(vv, r) : vv,
    i = convert(+m[1], m[2], 'A');
  if (dv === null || !i) return;
  c.out[key] = {
    v: +(dv / i).toPrecision(6),
    src: cite(r, x.which, `${+dv.toPrecision(4)} V over ${m[1]} ${m[2]}`),
  };
}
/** The supply voltage a row's condition names ("VDD=15 V", "15 V"). */
const supplyOf = (r: SpecRow) => +(/V[DC]{2}\s*=\s*([\d.]+)\s*V/.exec(r.condition)?.[1] ?? /^([\d.]+)\s*V\b/.exec(r.condition)?.[1] ?? NaN);

/** The library kind of a part number in a data-sheet table, and how many amplifiers or gates share its supply. */
function kindOf(pn: string): { kind: string; count?: number } | null {
  const p = pn.toUpperCase();
  if (/^(TL0[678]4|LM324)/.test(p)) return { kind: 'opamp', count: 4 };
  if (/^(TL0[678]2|NE5532|LM358|MC1458|RC4558)/.test(p)) return { kind: 'opamp', count: 2 };
  if (/^(OP-?0?7|OP-?2[27])/.test(p)) return { kind: 'opamp', count: 1 };
  if (/^(LM393|LM2903)/.test(p)) return { kind: 'comp', count: 2 };
  if (/^(LM339|LM2901)/.test(p)) return { kind: 'comp', count: 4 };
  if (/^LM311/.test(p)) return { kind: 'comp', count: 1 };
  if (/^(ICM7555|NE555|LM555|TLC555)/.test(p)) return { kind: 't555' };
  if (/^(LM317|LM338|LM350|L78|LM78|MC78|LD1117|MCP1702|REF-?0[12])/.test(p)) return { kind: 'reg' };
  if (/^(MC79L|LM79L|L79|MC79|LM79|LM337)/.test(p)) return { kind: 'nreg' };
  if (/^CD405[13]/.test(p)) return { kind: 'asw' };
  if (/^(CD1?4\d{3,4}B?|SN74HCT?\d+|CD74HCT?\d+|AM26LS3[12]|AT28C\d+)/.test(p)) return { kind: 'logic' };
  if (/^(TL431|LM431)/.test(p)) return { kind: 'shunt' };
  if (/^ULN200[34]/.test(p)) return { kind: 'darl' };
  if (/^(AD|TLC)75(24|41)/.test(p)) return { kind: 'dac' };
  if (/^(TL494|MC3[34]063)/.test(p)) return { kind: 'pwm' };
  if (/^(ICL|MAX|TC)7660/.test(p)) return { kind: 'pump' };
  if (/^(1\.5KE|P6KE|SMBJ|SMAJ|1N\d{4}|1N5\d{3}|BAT\d|SB\d{3}|UF\d{4})/.test(p)) return { kind: 'diode' };
  if (/^LF398/.test(p)) return { kind: 'sh' };
  if (/^(G2RL|G6A|G5V|G5LE|TQ2)/.test(p)) return { kind: 'relay' };
  if (/^(12A[XUT]7|ECC8[123])$/.test(p)) return { kind: 'heater' };
  if (/\b5X20\b|\bFUSE\b/.test(p)) return { kind: 'fuse' };
  if (/^(1120-|2100LL-|RLB\d{4}-)/.test(p)) return { kind: 'ind' };
  return null;
}

/** Values for one part from its rows. */
function partValues(pn: string, rows: SpecRow[]): { kind: string; out: Out } | null {
  const k = kindOf(pn);
  if (!k) return null;
  const c: Ctx = { rows, out: {} },
    each = (key: string, q: RegExp, unit: string) => {
      const r = row(c, q);
      if (!r) return;
      put(c, key, q, unit);
      const per = /per (amplifier|comparator|gate)/i.test(r.condition + r.quantity);
      if (!per && k.count && k.count > 1 && c.out[key]) {
        const v = c.out[key].v as number;
        c.out[key] = { v: +(v / k.count).toPrecision(6), src: `calculated: the sheet's ${r.quantity.toLowerCase()} for the package over its ${k.count} sections; from ${cite(r)}` };
      }
    };
  switch (k.kind) {
    case 'opamp': {
      put(c, 'aol', /^(AOL\b|AVD\b|Voltage gain|Large-signal)/i, 'V/mV');
      put(c, 'gbw', /^(GBW\b|Gain bandwidth|Gain-bandwidth|Unity-gain bandwidth)/i, 'MHz');
      put(c, 'sr', /^Slew rate/i, 'V/us');
      put(c, 'ro', /output impedance|output resistance/i, 'ohm');
      put(c, 'vos', /^(VOS\b|VIO\b|Offset voltage|Input offset voltage)/i, 'mV');
      put(c, 'ib', /^(IB\b|IIB\b|Input bias current)/i, 'nA');
      each('isup', /^(Supply current|Quiescent current|ICC\b|IDD\b)/i, 'mA');
      // the swing at the load given: "+-13.5" at the sheet's ±15 V test supplies
      const sw = c.rows.find(r => /^Output swing/i.test(r.quantity) && /^\+-[\d.]+$/.test(r.typical));
      if (sw) {
        const h = 15 - +sw.typical.slice(2);
        const src = `calculated: 15 V minus the ±${sw.typical.slice(2)} V swing, at the sheet's ±15 V test supplies; from ${cite(sw)}`;
        c.out.hp = { v: +h.toPrecision(4), src };
        c.out.hn = { v: +h.toPrecision(4), src };
      }
      const lo = row(c, /^Output low voltage/i);
      if (lo && !c.out.hn) put(c, 'hn', /^Output low voltage/i, 'V');
      break;
    }
    case 'comp': {
      put(c, 'avd', /^(AVD\b|Voltage gain)/i, 'V/mV');
      put(c, 'vio', /^(VIO\b|VOS\b|Offset voltage|Input offset voltage)/i, 'mV');
      put(c, 'ib', /^(IIB\b|IB\b|Input bias current)/i, 'nA');
      put(c, 'ileak', /leakage/i, 'nA');
      rFrom(c, 'ron', /^(VOL\b|Output low voltage)/i);
      const rt = c.rows.filter(r => /^Response time/i.test(r.quantity) && isFinite(num(r.typical)));
      if (rt.length) {
        const slow = rt.reduce((a, b) => (convert(num(b.typical), b.unit, 'us')! > convert(num(a.typical), a.unit, 'us')! ? b : a));
        c.out.tresp = { v: +convert(num(slow.typical), slow.unit, 'us')!.toPrecision(6), src: cite(slow, rt.length > 1 ? 'the slower of the two directions' : '') };
      }
      each('isup', /^(ICC\b|Supply current)/i, 'mA');
      break;
    }
    case 't555': {
      // shares of the supply: given as such, or in volts at a stated supply
      for (const [key, q] of [
        ['vth', /^(VTH\b|Threshold voltage)/i],
        ['vtrig', /^(VTRIG\b|Trigger voltage)/i],
      ] as const) {
        const r = c.rows.find(r => q.test(r.quantity) && /15 V/.test(r.condition)) ?? row(c, q);
        const x = r && valueOf(r);
        if (!r || !x) continue;
        if (/% of VDD/i.test(r.unit)) c.out[key] = { v: x.v, src: cite(r, x.which) };
        else if (r.unit === 'V' && isFinite(supplyOf(r)))
          c.out[key] = { v: +((100 * x.v) / supplyOf(r)).toPrecision(4), src: cite(r, x.which, `${x.v} V of a ${supplyOf(r)} V supply`) };
      }
      put(c, 'vrst', /^(VRST\b|Reset voltage)/i, 'V');
      const voh = c.rows.find(r => /^VOH/i.test(r.quantity) && /15 V/.test(r.condition)) ?? row(c, /^VOH/i);
      if (voh) rFrom(c, 'roh', /^VOH/i, new RegExp(voh.condition.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), v => (isFinite(supplyOf(voh)) ? supplyOf(voh) - v : null));
      const vol = c.rows.find(r => /^(VOL\b|Output low)/i.test(r.quantity) && /15 V/.test(r.condition)) ?? row(c, /^(VOL\b|Output low)/i);
      if (vol) rFrom(c, 'rol', /^(VOL\b|Output low)/i, new RegExp(vol.condition.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      rFrom(c, 'rdis', /^(VDIS\b|Discharge)/i);
      put(c, 'trf', /^(tR, tF|Rise time|Output rise)/i, 'ns');
      const idd = c.rows.find(r => /^(IDD\b|Supply current)/i.test(r.quantity) && /15 V/.test(r.condition)) ?? row(c, /^(IDD\b|Supply current)/i);
      if (idd) put(c, 'idd', /^(IDD\b|Supply current)/i, 'uA', new RegExp(idd.condition.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      break;
    }
    case 'reg':
      if (/^(LM317|LM338|LM350)/i.test(pn)) {
        put(c, 'vref', /^(VREF\b|Reference voltage)/i, 'V');
        put(c, 'iadj', /^(IADJ\b|Adjust)/i, 'uA');
      } else {
        put(c, 'vo', /^(VO\b|Output voltage)/i, 'V');
        put(c, 'iq', /^(Quiescent current|Bias current)/i, 'mA');
      }
      put(c, 'vdo', /^Dropout/i, 'V');
      break;
    case 'nreg':
      if (/^LM337/i.test(pn)) {
        put(c, 'vref', /^(VREF\b|Reference voltage)/i, 'V');
        put(c, 'iadj', /^(IADJ\b|Adjust)/i, 'uA');
      } else {
        put(c, 'vo', /^(VO\b|Output voltage)/i, 'V');
        put(c, 'iq', /^(Quiescent current|Bias current)/i, 'mA');
      }
      put(c, 'vdo', /^Dropout/i, 'V');
      break;
    case 'logic': {
      // at the 10 V supply for CMOS 4000 parts (sheets give 5, 10 and 15 V), as given for HC
      const at10 = /(VDD=)?10 V/;
      const tp = c.rows.find(r => /^(tPHL\b|Delay, input to output|Propagation)/i.test(r.quantity) && at10.test(r.condition)) ?? row(c, /^(tPHL\b|Delay, input to output|Propagation)/i);
      if (tp) put(c, 'tpd', /^(tPHL\b|Delay, input to output|Propagation)/i, 'ns', new RegExp(tp.condition.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      const lvl = (key: string, q: RegExp) => {
        const r = row(c, q),
          x = r && valueOf(r);
        if (r && x && isFinite(supplyOf(r)))
          c.out[key] = { v: +((100 * x.v) / supplyOf(r)).toPrecision(4), src: cite(r, x.which, `${x.v} V of a ${supplyOf(r)} V supply`) };
      };
      lvl('vil', /^(Input low voltage|VIL\b)/i);
      lvl('vih', /^(Input high voltage|VIH\b)/i);
      const r10 = (q: RegExp) => c.rows.find(r => q.test(r.quantity) && /10 V/.test(r.condition));
      for (const [key, q] of [
        ['vtp', /^Rising threshold, maximum/i],
        ['vtn', /^Falling threshold/i],
      ] as const) {
        const r = r10(q),
          x = r && valueOf(r);
        if (r && x) c.out[key] = { v: +((100 * x.v) / 10).toPrecision(4), src: cite(r, x.which, `${x.v} V of a 10 V supply`) };
      }
      // HC Schmitt inputs: the thresholds at the supply they're given at
      for (const [key, q] of [
        ['vtp', /^Rising threshold$/i],
        ['vtn', /^Falling threshold$/i],
      ] as const) {
        if (c.out[key]) continue;
        const r = row(c, q),
          x = r && valueOf(r);
        if (r && x && isFinite(supplyOf(r))) c.out[key] = { v: +((100 * x.v) / supplyOf(r)).toPrecision(4), src: cite(r, x.which, `${x.v} V of a ${supplyOf(r)} V supply`) };
      }
      rFrom(c, 'rout', /^(Output low voltage|VOL\b)/i);
      if (!c.out.rout) {
        // display drivers (CD4511, CD40110): the segment output's drop at 20 mA from a 10 V supply
        const r = c.rows.find(r => /^Segment output high voltage$/i.test(r.quantity) && /^10 V supply, 20 mA/.test(r.condition));
        if (r) rFrom(c, 'rout', /^Segment output high voltage$/i, /^10 V supply, 20 mA/, v => 10 - v);
      }
      if (!c.out.rout) {
        // CMOS 4000: the sink current at 10 V with the output held at 0.5 V
        const r = c.rows.find(r => /^Output sink current$/i.test(r.quantity) && /^10 V/.test(r.condition)),
          x = r && valueOf(r),
          m = r && /output ([\d.]+) V/.exec(r.condition);
        if (r && x && m) c.out.rout = { v: +(+m[1] / convert(x.v, r.unit, 'A')!).toPrecision(4), src: cite(r, x.which, `${m[1]} V over ${x.v} ${r.unit}`) };
      }
      // a monostable's timing threshold, from the pulse width it gives for an Rx and Cx
      const pw = c.rows.find(r => /^Pulse width$/i.test(r.quantity) && /10 V/.test(r.condition)) ?? row(c, /^Pulse width$/i);
      const pm = pw && /([\d.]+)\s*(uF|nF|pF)\s*,\s*([\d.]+)\s*(k|M)?/.exec(pw.condition),
        px = pw && valueOf(pw);
      if (pw && pm && px) {
        const rc = +pm[1] * SCALE[pm[2][0]] * +pm[3] * (pm[4] === 'M' ? 1e6 : pm[4] === 'k' ? 1e3 : 1),
          t = convert(px.v, pw.unit, 's')!;
        c.out.vtim = { v: +(100 * (1 - Math.exp(-t / rc))).toPrecision(4), src: cite(pw, px.which, `100 × (1 − e^(−T/RC)) with T ${px.v} ${pw.unit}, RC ${+(rc * 1e3).toPrecision(4)} ms`) };
      }
      break;
    }
    case 'shunt':
      put(c, 'vref', /^Reference voltage$/i, 'V');
      put(c, 'zka', /^Dynamic impedance/i, 'ohm');
      put(c, 'iref', /^Reference current/i, 'uA');
      put(c, 'ioff', /^Off-state current/i, 'uA');
      break;
    case 'darl': {
      // the input: output current against input voltage through two points; the saturation line through two more
      const two = (q: RegExp, xOf: (r: SpecRow) => number, yOf: (r: SpecRow) => number) => {
        const rs = c.rows.filter(r => q.test(r.quantity) && valueOf(r)),
          pts = rs.map(r => ({ r, x: xOf(r), y: yOf(r) })).filter(p => isFinite(p.x) && isFinite(p.y));
        if (pts.length < 2) return null;
        const a = pts[0],
          b = pts[pts.length - 1],
          slope = (b.y - a.y) / (b.x - a.x);
        return { a, b, slope };
      };
      const amps = (s: string) => {
        const m = /([\d.]+)\s*(uA|mA|A)\b/.exec(s);
        return m ? convert(+m[1], m[2], 'A')! : NaN;
      };
      const vin = two(/^Input voltage for/i, r => valueOf(r)!.v, r => amps(r.quantity));
      if (vin) {
        const src = `calculated: the line through ${cite(vin.a.r)} and ${cite(vin.b.r)}`;
        c.out.gm = { v: +vin.slope.toPrecision(4), src };
        c.out.v0 = { v: +(vin.a.x - vin.a.y / vin.slope).toPrecision(4), src };
      }
      const sat = two(/^Saturation voltage$/i, r => amps(r.condition), r => valueOf(r)!.v);
      if (sat) {
        const src = `calculated: the line through ${cite(sat.a.r)} and ${cite(sat.b.r)}`;
        c.out.rsat = { v: +sat.slope.toPrecision(4), src };
        c.out.vsat = { v: +(sat.a.y - sat.a.x * sat.slope).toPrecision(4), src };
      }
      const ii = row(c, /^Input current$/i),
        iv = ii && valueOf(ii),
        at = ii && /([\d.]+)\s*V/.exec(ii.condition);
      if (ii && iv && at && c.out.v0)
        c.out.rin = { v: +((+at[1] - (c.out.v0.v as number)) / convert(iv.v, ii.unit, 'mA')!).toPrecision(4), src: cite(ii, iv.which, `(${at[1]} V − v0) over ${iv.v} ${ii.unit}`) };
      put(c, 'vfc', /^Clamp diode forward voltage/i, 'V');
      const cf = row(c, /^Clamp diode forward voltage/i),
        cm = cf && /([\d.]+)\s*mA/.exec(cf.condition);
      if (cf && cm) c.out.ifc = { v: +cm[1], src: cite(cf) };
      break;
    }
    case 'dac':
      put(c, 'rlad', /^Reference input resistance/i, 'kohm');
      break;
    case 'pwm':
      if (/^TL494/i.test(pn)) {
        const f = c.rows.find(r => /^Frequency$/i.test(r.quantity) && /CT\s*=/.test(r.condition)),
          fx = f && valueOf(f),
          ct = f && /CT\s*=\s*([\d.]+)\s*(uF|nF|pF)/.exec(f.condition),
          rt = f && /RT\s*=\s*([\d.]+)\s*k/.exec(f.condition);
        if (f && fx && ct && rt) {
          const C = +ct[1] * SCALE[ct[2][0]],
            R = +rt[1] * 1e3,
            hz = convert(fx.v, f.unit, 'Hz')!;
          c.out.kosc = { v: +(hz * R * C).toPrecision(4), src: cite(f, fx.which, `${fx.v} ${f.unit} × ${rt[1]} kΩ × ${ct[1]} ${ct[2]}`) };
        }
        put(c, 'vsaw', /^PWM threshold for zero duty/i, 'V');
        put(c, 'dmax', /^Maximum duty cycle/i, '%');
        put(c, 'aol', /^Error amplifier open-loop gain/i, 'dB');
        put(c, 'gbw', /^Error amplifier unity-gain bandwidth/i, 'kHz');
        put(c, 'isink', /^Error amplifier sink current/i, 'mA');
        put(c, 'vref', /^Reference voltage/i, 'V');
        put(c, 'vsat', /^Output saturation, common emitter/i, 'V');
        const s = row(c, /^Output saturation, common emitter/i),
          m = s && /([\d.]+)\s*mA/.exec(s.condition);
        if (s && m) c.out.isat = { v: +m[1], src: cite(s) };
        put(c, 'iq', /^(Average )?supply current/i, 'mA');
      } else {
        put(c, 'ichg', /^Charge current/i, 'uA');
        put(c, 'idis', /^Discharge current/i, 'uA');
        put(c, 'vipk', /^Current limit sense/i, 'mV');
        put(c, 'vref', /^Comparator threshold/i, 'V');
        put(c, 'iq', /^Supply current/i, 'mA');
        // the Darlington connection (driver collector to switch collector), as the maker's application circuits use
        put(c, 'vsat', /^Saturation voltage$/i, 'V', /Darlington/i);
        const s = row(c, /^Saturation voltage$/i, /Darlington/i),
          m = s && /([\d.]+)\s*(mA|A)\b/.exec(s.condition);
        if (s && m) c.out.isat = { v: convert(+m[1], m[2], 'mA')!, src: cite(s) };
        // the swing that gives the sheet's frequency at its CT with these currents: f = 1 / (C V (1/ichg + 1/idis))
        const f = row(c, /^Oscillator frequency/i),
          fx = f && valueOf(f),
          ct = f && /CT\s*=\s*([\d.]+)\s*(uF|nF|pF)/.exec(f.condition);
        const ich = c.out.ichg?.v as number | undefined,
          idi = c.out.idis?.v as number | undefined;
        if (f && fx && ct && ich && idi) {
          const C = +ct[1] * SCALE[ct[2][0]],
            hz = convert(fx.v, f.unit, 'Hz')!;
          c.out.vosc = { v: +(1 / (hz * C * (1 / (ich * 1e-6) + 1 / (idi * 1e-6)))).toPrecision(4), src: cite(f, fx.which, 'the swing that gives this frequency with the charge and discharge currents') };
        }
      }
      break;
    case 'pump':
      put(c, 'fosc', /^Oscillator frequency/i, 'kHz');
      put(c, 'rout', /^Output source resistance/i, 'ohm');
      put(c, 'iq', /^Supply current/i, 'uA');
      break;
    case 'diode': {
      // a zener or suppressor: its breakdown at its test current
      const bq = /^(Breakdown voltage|Zener voltage)/i;
      put(c, 'bv', bq, 'V');
      const b = row(c, bq),
        m = b && /([\d.]+)\s*mA/.exec(b.condition);
      if (b && m) c.out.ibv = { v: +m[1] / 1000, src: cite(b, '', `${m[1]} mA`) };
      // the forward curve: V = n·Vt·ln(I/Is) + I·Rs through the sheet's points (two points give Is and n, three or
      // more give Rs as well, by least squares)
      const pts = c.rows
        .filter(r => /^(Forward voltage|VF)$/i.test(r.quantity) && valueOf(r))
        .map(r => {
          const mm = /([\d.]+)\s*(uA|mA|A)\b/.exec(r.condition);
          return { r, i: mm ? convert(+mm[1], mm[2], 'A')! : NaN, v: convert(valueOf(r)!.v, r.unit, 'V')! };
        })
        .filter(q => q.i > 0 && isFinite(q.v));
      const VTN = 0.0258646;
      // two points only where the lower is at 10 mA or less: higher up the series resistance, which two points can't
      // separate, sets the drop
      if (pts.length > 2 || (pts.length === 2 && Math.min(pts[0].i, pts[1].i) <= 0.01)) {
        const src = `calculated: the diode equation through the sheet's ${pts.length} forward points; from ${pts.map(q => cite(q.r)).join('; ')}`;
        let a: number, bb: number, rs = 0;
        if (pts.length === 2) {
          a = (pts[1].v - pts[0].v) / Math.log(pts[1].i / pts[0].i);
          bb = pts[0].v - a * Math.log(pts[0].i);
        } else {
          // normal equations for V = a·ln I + b + rs·I
          const X = pts.map(q => [Math.log(q.i), 1, q.i]),
            y = pts.map(q => q.v),
            A = [0, 1, 2].map(i => [0, 1, 2].map(j => X.reduce((s, x) => s + x[i] * x[j], 0))),
            B = [0, 1, 2].map(i => X.reduce((s, x, k) => s + x[i] * y[k], 0));
          for (let i = 0; i < 3; i++)
            for (let k = i + 1; k < 3; k++) {
              const f = A[k][i] / A[i][i];
              for (let j = i; j < 3; j++) A[k][j] -= f * A[i][j];
              B[k] -= f * B[i];
            }
          const z = [0, 0, 0];
          for (let i = 2; i >= 0; i--) z[i] = (B[i] - A[i].slice(i + 1).reduce((s, v, j) => s + v * z[i + 1 + j], 0)) / A[i][i];
          [a, bb, rs] = z;
        }
        // a fit outside a junction's emission coefficients (series resistance taken up as n) isn't used
        if (a > 0 && rs >= 0 && a / VTN >= 0.9 && a / VTN <= 2.5) {
          c.out.n = { v: +(a / VTN).toPrecision(4), src };
          c.out.is = { v: +Math.exp(-bb / a).toPrecision(4), src };
          if (pts.length > 2) c.out.rs = { v: +rs.toPrecision(4), src };
        }
      }
      break;
    }
    case 'asw': {
      put(c, 'ron', /^On resistance$/i, 'ohm');
      const lo = row(c, /^Control input low/i),
        hi = row(c, /^Control input high/i),
        l = lo && valueOf(lo),
        h = hi && valueOf(hi);
      if (lo && hi && l && h) c.out.vctl = { v: +((l.v + h.v) / 2).toPrecision(4), src: `calculated: midway between ${l.v} V and ${h.v} V; from ${cite(lo)} and ${cite(hi)}` };
      put(c, 'ton', /^Delay, address to output/i, 'ns');
      break;
    }
    case 'sh':
      put(c, 'vos', /^Offset voltage/i, 'mV');
      put(c, 'ib', /^Input bias current/i, 'nA');
      put(c, 'ichg', /charge current/i, 'mA');
      put(c, 'ileak', /^Leakage into (the )?hold/i, 'pA');
      put(c, 'vlt', /^Logic threshold/i, 'V');
      put(c, 'ro', /^Output impedance/i, 'ohm');
      put(c, 'isup', /^Supply current/i, 'mA');
      break;
    case 'relay': {
      const rated = +(/DC\s*([\d.]+)/i.exec(pn)?.[1] ?? NaN);
      put(c, 'rcoil', /^Coil resistance/i, 'ohm');
      put(c, 'top', /^Operate time/i, 'ms');
      put(c, 'trel', /^Release time/i, 'ms');
      put(c, 'rcon', /^Contact resistance/i, 'mΩ');
      const rc = c.out.rcoil?.v as number | undefined;
      for (const [key, q] of [
        ['ipull', /^Must operate/i],
        ['idrop', /^Must release/i],
      ] as const) {
        const r = row(c, q),
          x = r && valueOf(r);
        if (r && x && rc && isFinite(rated) && /%/.test(r.unit))
          c.out[key] = { v: +((x.v / 100) * (rated / rc) * 1e3).toPrecision(4), src: cite(r, x.which, `${x.v} % of the rated ${rated} V over the ${rc} Ω coil`) };
      }
      break;
    }
    case 'fuse':
      put(c, 'rcold', /^Cold resistance/i, 'ohm');
      break;
    case 'ind':
      put(c, 'dcr', /^(Direct current resistance|DC resistance|RDC\b)/i, 'ohm');
      break;
    case 'heater': {
      const r = c.rows.find(r => /^Heater, halves in series/i.test(r.quantity));
      const m = r && /([\d.]+)\s*V at ([\d.]+)/.exec(r.typical);
      if (r && m) {
        c.out.vh = { v: +m[1], src: cite(r) };
        c.out.ih = { v: +m[2], src: cite(r) };
      }
      break;
    }
  }
  return Object.keys(c.out).length ? { kind: k.kind, out: c.out } : null;
}

/** The names a part number is filed under: itself, and without a grade or package letter the design may leave off
 *  (TL072C as TL072, LF398-N as LF398, OP07C as OP07). */
export function namesOf(pn: string): string[] {
  const p = pn.trim().toUpperCase().split(/\s+/)[0],
    out = [p];
  const m = /^(TL0\d\d|OP-?\d\d|LF\d{3}|LM\d{3})(-?[A-Z])$/.exec(p);
  if (m) out.push(m[1]);
  // op-amps written with or without the maker's hyphen (OP07 as OP-07)
  for (const x of [...out]) {
    const h = /^OP-?(\d\d)$/.exec(x);
    if (h) out.push(`OP${h[1]}`, `OP-${h[1]}`);
  }
  // logic: SN74HC595 or CD74HC595 as 74HC595; CD4520B as CD4520 too
  const lg = /^(?:SN|CD)(74HCT?\d+)$/.exec(p);
  if (lg) out.push(lg[1]);
  const cd = /^(CD1?4\d{3,4})B$/.exec(p);
  if (cd) out.push(cd[1]);
  const ls = /^(AM26LS3[12])A?C$/.exec(p) ?? /^AT(28C\d+)B?(-\d+)?$/.exec(p);
  if (ls) out.push(ls[1]);
  // regulators without their package letters (L7812CV as L7812, L78L12AC as L78L12, TL431C as TL431)
  const rg = /^(L78L?\d\d|L79L?\d\d|LM79L\d\d|LM78L?\d\d|TL431|ULN200[34]|TL494|MC34063|ICL7660)([A-Z]{1,3})$/.exec(p);
  if (rg) out.push(rg[1]);
  return [...new Set(out)];
}

/** The library values a data-sheet table gives: by "kind|PART". Parts the simulator has no use for are counted. */
export function specLibrary(rows: SpecRow[]): { lib: Library; parts: number; values: number; unused: string[] } {
  const by = new Map<string, SpecRow[]>();
  for (const r of rows) {
    if (/not available/i.test(r.label) || /not available/i.test(r.typical)) continue;
    (by.get(r.part) ?? by.set(r.part, []).get(r.part)!).push(r);
  }
  const lib: Library = {},
    unused: string[] = [];
  let values = 0,
    parts = 0;
  for (const [pn, rs] of by) {
    // a relay's number names its coil voltage ("G2RL-2 DC5"), so it keeps its whole name
    const base = pn.split(/[\s(]/)[0],
      whole = /^(relay|fuse)$/.test(kindOf(pn)?.kind ?? kindOf(base)?.kind ?? ''),
      pv = partValues(whole ? pn : base, rs) ?? (whole ? null : partValues(pn, rs));
    if (!pv) {
      unused.push(pn);
      continue;
    }
    parts++;
    for (const name of whole ? [pn.trim().toUpperCase()] : namesOf(pn)) {
      lib[`${pv.kind}|${name}`] = { ...(lib[`${pv.kind}|${name}`] ?? {}), ...pv.out };
    }
    values += Object.keys(pv.out).length;
  }
  return { lib, parts, values, unused };
}

/**
 * A filled value table: one row per value, with the columns kind, part, value key, value, unit, label and source
 * (and optionally condition and note), as FurForm's "values still needed" list comes back filled in. Each value is
 * converted to the unit the part's data takes; volts for a logic level become a share of the supply the condition
 * names ("VDD = 5 V"). Rows marked "not available", with no value, or that can't be converted are listed, not used.
 * A relay's coil inductance is filed by coil voltage ("relay|KH1 DC5"), and a row that names other coil voltages
 * in its note ("if 5 V use 0.20 H") files those too.
 */
export function readValueTable(text: string, defs: Record<string, { key: string; unit: string; text?: boolean }[]>): { lib: Library; used: number; skipped: string[] } {
  const rows = parseCsv(text);
  const lib: Library = {},
    skipped: string[] = [];
  let used = 0;
  if (!rows.length) return { lib, used, skipped: ['the file is empty'] };
  const head = rows[0].map(h => h.trim().toLowerCase()),
    col = (n: string) => head.indexOf(n);
  const iK = col('kind'),
    iP = col('part'),
    iKey = col('value key'),
    iV = col('value'),
    iU = col('unit'),
    iL = col('label'),
    iS = col('source'),
    iC = col('condition'),
    iN = col('note');
  if ([iK, iP, iKey, iV, iL, iS].some(i => i < 0)) return { lib, used, skipped: ['the first row must name the columns kind, part, value key, value, label and source'] };
  const put = (k: string, key: string, v: number | string, src: string) => {
    lib[k] = { ...(lib[k] ?? {}), [key]: { v, src } };
    used++;
  };
  for (const r of rows.slice(1)) {
    const g = (i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
    const kind = g(iK),
      part = g(iP).toUpperCase(),
      key = g(iKey),
      raw = g(iV),
      unit = g(iU),
      label = g(iL),
      cond = g(iC),
      note = g(iN),
      what = `${kind} ${part || '(no part)'} ${key}`;
    if (!kind || !key) continue;
    if (!part) {
      skipped.push(`${what}: no part named`);
      continue;
    }
    if (/not available/i.test(label) || !raw) {
      skipped.push(`${what}: not available${note ? ` (${note})` : ''}`);
      continue;
    }
    const def = defs[kind]?.find(d => d.key === key);
    if (!def) {
      skipped.push(`${what}: FurForm has no such value for a ${kind}`);
      continue;
    }
    const src = `${label}: ${g(iS)}${cond ? ` (${cond})` : ''}${note ? `. ${note}` : ''}`;
    if (def.text || /^\.(model|subckt)\b/i.test(raw)) {
      if (!/^\.(model|subckt)\b/i.test(raw)) {
        skipped.push(`${what}: "${raw}" isn't a model's text (paste the model itself)`);
        continue;
      }
      put(`${kind}|${part}`, key, raw, src);
      continue;
    }
    const x = Number(raw);
    if (!isFinite(x)) {
      skipped.push(`${what}: "${raw}" isn't a number`);
      continue;
    }
    const v = toUnit(x, unit, def.unit, cond);
    if (v === null) {
      skipped.push(`${what}: ${raw} ${unit} can't be put in ${def.unit}`);
      continue;
    }
    if (kind === 'relay' && key === 'lcoil') {
      // by coil voltage: the row's own, and any others its note gives
      const own = /(\d+(?:\.\d+)?)\s*V coil/i.exec(note)?.[1];
      if (!own) {
        skipped.push(`${what}: the coil voltage it is for isn't said`);
        continue;
      }
      put(`relay|${part} DC${own}`, key, v, src);
      for (const m of note.matchAll(/if (\d+(?:\.\d+)?) V use ([\d.]+) H/gi)) {
        const alt = toUnit(+m[2], 'H', def.unit, '');
        if (alt !== null) put(`relay|${part} DC${m[1]}`, key, alt, `${src} (the note's figure for a ${m[1]} V coil)`);
      }
      continue;
    }
    put(`${kind}|${part}`, key, v, src);
  }
  return { lib, used, skipped };
}
/** A value from one unit into another: SI prefixes, gain as V/V into V/mV, slew rate, and volts into a share of the
 *  supply the condition names. */
function toUnit(x: number, from: string, to: string, cond: string): number | null {
  const f = from.trim(),
    t = to.trim();
  if (f === t || (!f && !t) || (t === '' && /^(V\/V|SPICE)$/.test(f))) return x;
  if (t === '% of VDD') {
    const vdd = +(/V(?:DD|CC)\s*=\s*([\d.]+)\s*V/i.exec(cond)?.[1] ?? NaN);
    if (f === '%') return x;
    if (f === 'V' && isFinite(vdd) && vdd > 0) return +((100 * x) / vdd).toPrecision(6);
    return null;
  }
  if (t === 'V/mV' && f === 'V/V') return x / 1000;
  if (t === 'V/µs' && /^V\/(us|µs)$/.test(f)) return x;
  const c = convert(x, f, t);
  return c === null ? null : +c.toPrecision(6);
}
