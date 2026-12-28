// Physical constants and the small formulas the tube physics is built from: electron speed, the Vogdes and Elder
// amplification factor, mercury vapour pressure, Paschen breakdown and Bruining's secondary emission.
import { gasOf } from './materials';

export const KB = 8.617e-5 /* eV/K */,
  SIG = 5.67e-8,
  E0 = 8.854e-12,
  KCL = 2.334e-6 /* A/V^1.5 per m² over m² */,
  KBJ = 1.381e-23;
export const electronVelocity = (x: number) => 5.93e5 * Math.sqrt(Math.max(x, 0)); // electron speed, m/s
export const softPlus = (x: number, vt: number) => (x / vt > 40 ? x : vt * Math.log1p(Math.exp(x / vt))); // smooth turn-on, thermal width
export const lncosh = (x: number) => (x > 20 ? x - Math.LN2 : Math.log(Math.cosh(x))),
  lncoth = (x: number) => Math.log(1 / Math.tanh(x));
/** Vogdes and Elder: amplification factor of a wire grid. dEff is the grid-to-anode distance (planar) or rg·ln(ra/rg) (cylindrical). */

export const muGrid = (dEff: number, pitch: number, rw: number, k = 1) =>
  Math.max(
    0.3,
    (k * ((2 * Math.PI * dEff) / pitch - lncosh((2 * Math.PI * rw) / pitch))) / lncoth((2 * Math.PI * rw) / pitch),
  );
/** Mercury vapour pressure in torr at a condensation temperature in °C. */

export const hgTorr = (c: number) => Math.pow(10, 10.122 - 3190 / (c + 273.15)) / 133.32;
/** Paschen: breakdown voltage for pressure × distance in torr·cm. */

export function paschen(gas: string, pd: number, gamma: number) {
  const g = gasOf(gas),
    den = Math.log(g.A * pd) - Math.log(Math.log(1 + 1 / gamma));
  return den > 0 ? (g.B * pd) / den : Infinity;
}
/** The lowest breakdown voltage of a gas (the bottom of its Paschen curve). */

export const paschenMin = (gas: string, gamma: number) => {
  const g = gasOf(gas),
    l = Math.log(1 + 1 / gamma);
  return { pd: (Math.E * l) / g.A, v: Math.E * (g.B / g.A) * l };
};
/** Secondary-emission yield for impact energy E in eV (Bruining's universal curve). */
export const delta = (E: number, dmax: number, em: number) =>
  E <= 0 ? 0 : dmax * 1.11 * Math.pow(E / em, -0.35) * (1 - Math.exp(-2.3 * Math.pow(E / em, 1.35)));
export const rhoW = (T: number) => 5.65e-8 * Math.pow(T / 293, 1.2);
