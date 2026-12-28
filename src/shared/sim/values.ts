// Reading what's written on a part: ratings, signal levels, lamp and meter types, transformer impedances, knob settings.
import { parseVal, CPart } from '../circuit';

export const num = (s: string, re: RegExp, d: number) => {
  const match = re.exec(s);
  return match ? parseFloat(match[1]) : d;
};
/** Reads "22u 450V" style ratings. */
export const ratedV = (v: string) => {
  const match = /(\d+(?:\.\d+)?)\s*V\b/i.exec(v.replace(/^\s*\S+\s*/, ' '));
  return match ? parseFloat(match[1]) : NaN;
};
/** Reads a power rating from a value like "100k 1/2W" or "5W", in watts. NaN if none. */
export const ratedW = (v: string) => {
  const match = /(\d+)\s*\/\s*(\d+)\s*W|(\d+(?:\.\d+)?)\s*W\b/i.exec(v);
  return match ? (match[3] ? parseFloat(match[3]) : +match[1] / +match[2]) : NaN;
};
/** Reads a signal source's value like "100mV 1kHz": peak volts and frequency in Hz. */
export function sigOf(v: string): { a: number; f: number; ok: boolean } {
  const match = v.match(/([\d.]+)\s*(m?)V.*?([\d.]+)\s*(k?)Hz/i);
  return {
    a: match ? parseFloat(match[1]) * (match[2] ? 1e-3 : 1) : NaN,
    f: match ? parseFloat(match[3]) * (match[4] ? 1e3 : 1) : NaN,
    ok: !!match,
  };
}
/** How a jack is used: set on the workbench, or a headphone/speaker jack is an output. */
export const jackRole = (part: CPart, jacks?: Record<string, 'in' | 'out' | 'off'>) =>
  jacks?.[part.id] ?? (/phone|speaker/i.test(part.value) ? 'out' : 'off');
/** Heater current for a catalogue heater rating like “12.6/0.15 or 6.3/0.3”, on a winding of the given voltage. 0 if it doesn't run there. */
export function heaterOf(heat: string | undefined, v: number) {
  const pairs = [...(heat ?? '').matchAll(/([\d.]+)\s*\/\s*([\d.]+)/g)].map(match => [
    parseFloat(match[1]),
    parseFloat(match[2]),
  ]);
  const hit = pairs.find(([V]) => Math.abs(V - v) / v < 0.08);
  return hit ? hit[1] : 0;
}
/** Reads a power transformer's value: high-voltage winding (V) and its current (A), heater winding volts and amps. NaN where not given. */
export function ptxOf(v: string) {
  const match = /([\d.]+)\s*mA/i.exec(v);
  const n = [...v.matchAll(/(\d+(?:\.\d+)?)/g)].map(match => parseFloat(match[1])).filter(x => x > 0);
  const hv = n[0] ?? NaN,
    ht = n.find((x, i) => i > 0 && x < 30 && x !== hv) ?? NaN,
    ha = /([\d.]+)\s*V\s*(?:at\s*|,\s*)?([\d.]+)\s*A\b/i.exec(v.slice(v.indexOf(String(ht))));
  return {
    hvI: match ? parseFloat(match[1]) * 1e-3 : NaN,
    hv,
    ht,
    ha: ha && Math.abs(parseFloat(ha[1]) - ht) < 0.5 ? parseFloat(ha[2]) : NaN,
  };
}
/** Reads a pilot lamp's value ("#47" or "6.3V 0.15A"): volts, amps and hot resistance. known is false if neither could be read. */
export function lampOf(v: string) {
  const t = v.replace(/\s/g, '');
  const known: Record<string, [number, number]> = {
    '#47': [6.3, 0.15],
    '#44': [6.3, 0.25],
    '#1847': [6.3, 0.15],
    '#51': [7.5, 0.22],
    '#40': [6.3, 0.15],
    '#46': [6.3, 0.25],
    '#1891': [14, 0.24],
    '#755': [6.3, 0.15],
  };
  const k = Object.keys(known).find(k => t.startsWith(k));
  const V = k ? known[k][0] : num(v, /([\d.]+)\s*V/i, NaN),
    A = k ? known[k][1] : num(v, /([\d.]+)\s*A/i, NaN) * (/mA/i.test(v) ? 1e-3 : 1);
  return { V, A, R: V / A, known: !!k || (isFinite(V) && isFinite(A)) };
}
/** Reads a panel meter's value ("0-1mA", "0-300V"): its full-scale reading and whether it reads volts. */
export function meterOf(v: string) {
  const match = /([\d.]+)\s*(µ|u|m)?\s*(A|V)/i.exec(v.replace(/^0\s*-\s*/, ''));
  const f = match ? parseFloat(match[1]) * (match[2] === 'm' ? 1e-3 : match[2] ? 1e-6 : 1) : NaN,
    volt = match?.[3].toUpperCase() === 'V';
  return { full: f, volt };
}
/** Reads a fuse's rating in amps ("250mA", "1A"). NaN if none. */
export const fuseOf = (v: string) => num(v, /([\d.]+)\s*(?:A|amp)/i, NaN) * (/mA/i.test(v) ? 1e-3 : 1);
/** "5k:8 5W 60mA": primary and secondary impedance, and optionally rated power and DC current. */
export function xfmrOf(v: string) {
  const [a, b] = v.split(/[:/]/);
  const zp = parseVal(a ?? '') || NaN,
    zs = parseVal(b ?? '') || NaN,
    match = /([\d.]+)\s*W\b/i.exec(v),
    ma = /([\d.]+)\s*mA/i.exec(v);
  return { zp, zs, P: match ? parseFloat(match[1]) : NaN, idc: ma ? parseFloat(ma[1]) * 1e-3 : NaN };
}
/** A knob, wiper or switch setting from 0 to 1, d if never set. */
export const knobOf = (part: CPart, d = 0.5) => Math.min(1, Math.max(0, part.knob ?? d));
