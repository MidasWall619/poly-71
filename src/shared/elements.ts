// The periodic table, for building tubes out of anything. Estimates are marked: they come from rules of thumb, not measurement.
import data from './elements.json';
/** One chemical element and the properties the tube designer uses. */
export interface El {
  z: number;
  s: string;
  n: string;
  m: number;
  d: number | null;
  mp: number | null;
  bp: number | null;
  hv: number | null;
  hf: number | null;
  vi: number | null;
  k: number | null;
  en: number | null;
  vdw: number | null;
  blk: string;
  ser: number | null;
  rad: boolean;
  hl: number | null;
  yr: number | null;
  W: number | null;
  rho: number | null;
  cte: number | null;
  dmax: number | null;
  haz: string | null;
  glow: string | null;
}
/** The periodic table (from elements.json). */
export const ELEMENTS: El[] = (data as any).elements;
/** Where the element data came from. */
export const ELEMENT_SOURCE: string = (data as any).source;
/** An element by its symbol. */
export const el = (s: string) => ELEMENTS.find(elem => elem.s === s);
const GAS_R = 8.314,
  KB = 8.617e-5;
/** Work function in eV, measured or estimated from electronegativity (Michaelson's rule W ≈ 2.27 χ + 0.34). */
export const workFn = (elem: El) =>
  elem.W != null
    ? { W: elem.W, est: false }
    : elem.en != null
      ? { W: +(2.27 * elem.en + 0.34).toFixed(2), est: true }
      : { W: 4.5, est: true };
/** Resistivity in Ω·m at temperature T, metals scaling about as T^1.2. */
export const rhoAt = (elem: El, T: number) => ({
  v: (elem.rho ?? 1000) * 1e-9 * Math.pow(Math.max(T, 50) / 293, elem.s === 'C' ? 0 : 1.2),
  est: elem.rho == null,
});
/** Linear expansion ×10⁻⁶/K: measured, or about 0.02 / melting point. */
export const cteOf = (elem: El) =>
  elem.cte != null
    ? { v: elem.cte, est: false }
    : { v: +((0.02 / Math.max(elem.mp ?? 1000, 50)) * 1e6).toFixed(1), est: true };
/** Heat of vaporisation (kJ/mol), with Trouton's rule when the table has none. */
const hvap = (elem: El) => elem.hv ?? (elem.bp ? 0.088 * elem.bp : null);
/** Vapour pressure in torr from Clausius-Clapeyron, anchored at the boiling point. Below the melting point the heat of fusion is added (sublimation). */
export function vapTorr(elem: El, T: number) {
  const h = hvap(elem);
  if (!h || !elem.bp) return { v: NaN, est: true };
  const H = (h + (elem.mp && T < elem.mp ? (elem.hf ?? 0) : 0)) * 1000;
  return { v: 760 * Math.exp(-(H / GAS_R) * (1 / T - 1 / elem.bp)), est: elem.hv == null };
}
/** Hours for a surface at temperature T to lose the given thickness by evaporation (Langmuir's free-evaporation rate). */
export function evapHours(elem: El, T: number, thick: number) {
  const p = vapTorr(elem, T).v * 133.32;
  if (!isFinite(p) || !elem.d) return Infinity;
  const flux = p * Math.sqrt(elem.m / 1000 / (2 * Math.PI * GAS_R * T));
  return flux > 0 ? thick / (flux / (elem.d * 1000)) / 3600 : Infinity;
}
/** Total hemispherical emissivity of a clean metal (Davisson and Weeks, from resistivity). */
export function emissivity(elem: El, T: number) {
  const rt = rhoAt(elem, T).v * 100 * T;
  return Math.min(0.6, Math.max(0.03, 0.578 * Math.sqrt(rt) - 0.178 * rt + 0.0584 * Math.pow(rt, 1.5)));
}
/** The highest temperature it can run at: below melting and slow enough to evaporate (1 µm in 1000 hours). */
export function maxRun(elem: El) {
  if (!elem.bp || !elem.mp) return elem.s === 'C' ? 2800 : 300;
  let lo = 200,
    hi = Math.min(elem.mp * 0.95, 4000);
  if (evapHours(elem, lo, 1e-6) < 1000) return lo;
  for (let i = 0; i < 50; i++) {
    const t = (lo + hi) / 2;
    if (evapHours(elem, t, 1e-6) > 1000) lo = t;
    else hi = t;
  }
  return lo;
}
/** A time for people to read (µs to years). */
export const fmtTime = (s: number) =>
  s < 1e-3
    ? `${+(s * 1e6).toPrecision(2)} µs`
    : s < 1
      ? `${+(s * 1e3).toPrecision(2)} ms`
      : s < 3600
        ? `${+(s / 60).toPrecision(2)} minutes`
        : s < 86400 * 2
          ? `${+(s / 3600).toPrecision(2)} hours`
          : s < 3.156e7 * 2
            ? `${+(s / 86400).toPrecision(2)} days`
            : s < 3.156e10
              ? `${+(s / 3.156e7).toPrecision(2)} years`
              : s < 3.156e13
                ? `${+(s / 3.156e10).toPrecision(2)} thousand years`
                : s < 3.156e16
                  ? `${+(s / 3.156e13).toPrecision(2)} million years`
                  : `${+(s / 3.156e16).toPrecision(2)} billion years`;
/** Room-temperature state. */
export const state = (elem: El) =>
  elem.bp != null && elem.bp < 293
    ? 'gas'
    : elem.mp != null && elem.mp < 293
      ? 'liquid'
      : elem.mp == null && elem.bp == null
        ? 'unknown'
        : 'solid';
/** Can it be an electrode at temperature T? Returns the problems, worst first. */
export function trouble(elem: El, T: number, role: string): string[] {
  const out: string[] = [],
    st = state(elem);
  if (elem.rad && (elem.hl ?? 0) < 3600)
    out.push(
      `${elem.n} has never been made in a usable amount: its longest-lived form lasts ${fmtTime(elem.hl ?? 0)}. Only a few atoms at a time exist.`,
    );
  else if (elem.rad && (elem.hl ?? 0) < 3.156e7 * 30)
    out.push(
      `${elem.n} is intensely radioactive (longest-lived form: half-life ${fmtTime(elem.hl!)}). It would heat itself and destroy the tube, and it is a serious radiation hazard.`,
    );
  else if (elem.rad)
    out.push(`${elem.n} is radioactive (half-life ${fmtTime(elem.hl!)}). Handling it needs licensing and shielding.`);
  if (st === 'gas') out.push(`${elem.n} is a gas at room temperature: it can be a fill, not a ${role}.`);
  else if (st === 'liquid' && role !== 'fill')
    out.push(
      `${elem.n} is liquid at room temperature${elem.s === 'Hg' ? ' (a mercury pool cathode is possible in ignitrons and arc rectifiers)' : ''}.`,
    );
  else if (elem.mp && T >= elem.mp)
    out.push(`${elem.n} melts at ${Math.round(elem.mp)} K; this ${role} would run at ${Math.round(T)} K.`);
  else if (role !== 'fill') {
    const h = evapHours(elem, T, 1e-6);
    if (h < 1000)
      out.push(
        `${elem.n} evaporates at ${Math.round(T)} K: a micrometre of it boils away in ${h < 1 ? `${+(h * 60).toPrecision(2)} minutes` : `${+h.toPrecision(2)} hours`}, coating the glass and the other electrodes.`,
      );
  }
  if (elem.haz) out.push(`${elem.haz}.`);
  return out;
}
/** Paschen constants and the like for any element as a gas fill. Measured where known, otherwise estimated from ionisation energy and atom size. */
const KNOWN: Record<string, [number, number]> = {
  He: [3, 34],
  Ne: [4, 100],
  Ar: [12, 180],
  Kr: [17, 240],
  Xe: [26, 350],
  H: [5, 130],
  N: [12, 342],
  Hg: [20, 370],
  O: [15, 365],
};
/** An element treated as a tube's fill gas. Figures not measured for that gas are estimated, and marked so. */
export function asGas(elem: El) {
  const k = KNOWN[elem.s],
    dia = (((elem.vdw ?? 200) * 2) / 1000) * 0.9,
    A = k ? k[0] : +(15 * (dia / 0.364) ** 2).toFixed(1),
    vi = elem.vi ?? 10;
  return {
    name: `${elem.n}${state(elem) === 'gas' ? '' : ' vapour'}`,
    vi,
    A,
    B: k ? k[1] : +(A * vi * 1.2).toFixed(0),
    dia,
    glow: elem.glow || '#d8d0ff',
    deion: Math.round(40 * Math.sqrt(elem.m)),
    note: k ? 'Measured Paschen constants' : 'Paschen constants estimated from ionisation energy and atom size',
    est: !k,
  };
}
/** Richardson emission from a clean element surface, A ≈ 60 A/cm²K² (half the theoretical 120). */
export const emission = (elem: El, T: number) => 60 * T * T * Math.exp(-workFn(elem).W / (KB * T));
