// Beam-wave tubes, microwave to terahertz: reflex klystrons, klystrons, magnetrons, travelling-wave tubes, backward-wave
// oscillators and gyrotrons, worked out from beam voltage and current and the cavity, helix or magnet.
import { el, rhoAt, trouble } from '../elements';
import { KB, E0 } from './constants';
import { Design, Physics, Step } from './design';
import { cathOf, isEl, E, KINDS } from './materials';

export const CL = 2.998e8,
  QE = 1.602e-19,
  ME = 9.109e-31,
  MC2 = 510999,
  MU0 = 4e-7 * Math.PI;
export const gam = (v: number) => 1 + v / MC2,
  vel = (v: number) => CL * Math.sqrt(1 - 1 / gam(v) ** 2);
/** Bessel J1 by its series: plenty for the bunching parameters used here. */
export const J1 = (x: number) => {
  let s = 0,
    t = x / 2;
  for (let k = 0; k < 30; k++) {
    s += t;
    t *= -((x * x) / 4) / ((k + 1) * (k + 2));
  }
  return s;
};
/** Microwave tube kinds: their frequency range in Hz and what they're used for. */

export const DEVICES: Record<string, [number, number, string]> = {
  reflex: [1e9, 2e11, 'Local oscillators of radar and microwave links'],
  klystron: [3e8, 3e11, 'Radar, UHF TV transmitters, particle accelerators'],
  magnetron: [5e8, 1e11, 'Radar and microwave ovens'],
  twt: [3e8, 1e12, 'Satellite and radar amplifiers, very wide band'],
  bwo: [3e10, 1.5e12, 'Voltage-tuned sources into the terahertz'],
  gyrotron: [2e10, 1.3e12, 'Megawatt sources for fusion heating, terahertz spectroscopy'],
};
/** Radio bands by name, from ELF upwards, with their edges in Hz. */

export const BANDS: [string, number, number][] = [
  ['ELF', 3, 30],
  ['SLF', 30, 300],
  ['ULF', 300, 3e3],
  ['VLF', 3e3, 3e4],
  ['LF', 3e4, 3e5],
  ['MF', 3e5, 3e6],
  ['HF', 3e6, 3e7],
  ['VHF', 3e7, 3e8],
  ['UHF', 3e8, 3e9],
  ['SHF', 3e9, 3e10],
  ['EHF', 3e10, 3e11],
  ['THF', 3e11, 3e12],
  ['Far IR', 3e12, 1e13],
];
export const fmtHz = (f: number) =>
  f >= 1e12
    ? `${+(f / 1e12).toPrecision(3)} THz`
    : f >= 1e9
      ? `${+(f / 1e9).toPrecision(3)} GHz`
      : f >= 1e6
        ? `${+(f / 1e6).toPrecision(3)} MHz`
        : f >= 1e3
          ? `${+(f / 1e3).toPrecision(3)} kHz`
          : `${+f.toPrecision(3)} Hz`;
export function beamwave(design: Design): Physics {
  const steps: Step[] = [],
    warn: string[] = [],
    good: string[] = [],
    S = (what: string, eq: string, val: number | string, unit: string, note?: string, bad?: boolean) =>
      steps.push({ what, eq, val, unit, note, bad }),
    f = (x: number, p = 4) => +x.toPrecision(p);
  const m = design.mw,
    mm = 1e-3,
    V0 = m.V,
    I0 = m.I,
    g0 = gam(V0),
    v0 = vel(V0);
  let fr = m.f * 1e9,
    P = 0,
    eta = 0;
  const summary: Record<string, string> = {};
  S(
    'Beam',
    `γ = 1 + V/511 kV = ${f(g0, 5)}; v = c √(1 − 1/γ²)`,
    f(v0 / CL, 4),
    '× c',
    `${f(v0 / 1e6, 4)} Mm/s at ${V0} V`,
  );
  const C = cathOf(design.cath),
    J = C.cold ? 0 : C.A * 1e4 * C.T ** 2 * Math.exp(-C.W / (KB * C.T)),
    area = design.kind === 'magnetron' ? 2 * Math.PI * m.rc * mm * 2 * m.ra * mm : Math.PI * (design.kr * mm) ** 2;
  if (!C.cold)
    S(
      'Gun cathode',
      `Needs J = I / A = ${I0} A / π (${design.kr} mm)²; ${C.name.toLowerCase()} gives up to ${f(J / 1e4, 3)} A/cm² at ${Math.round(C.T)} K`,
      f(I0 / area / 1e4, 3),
      'A/cm²',
      'Gun optics can compress a wider cathode into the beam',
      I0 / area > J * 0.5,
    );
  if (!C.cold && I0 / area > J * 0.5)
    warn.push(
      'The gun cathode cannot supply this beam current: enlarge it (a convergent gun), or pick a stronger emitter.',
    );
  switch (design.kind) {
    case 'reflex': {
      const w = 2 * Math.PI * fr,
        th = (w * m.gap * mm) / v0,
        beta = th > 1e-9 ? Math.sin(th / 2) / (th / 2) : 1;
      S('Gap coupling', `β = sin(θ/2)/(θ/2), θ = ω d / v`, f(beta, 3), '', `Gap transit angle ${f(th, 3)} rad`);
      const rows: string[] = [];
      for (let n = 1; n <= 6; n++) {
        const vt = (2 * m.L * mm * ME * g0 * v0 * w) / (QE * 2 * Math.PI * (n + 0.75)),
          Vr = vt - V0,
          e = 2.5 / (2 * Math.PI * n + 4.712);
        if (Vr > 0) {
          rows.push(`mode ${n}: repeller ${f(Vr, 3)} V, up to ${f(e * 100, 3)}%`);
          if (!eta) {
            eta = e * beta ** 2;
            summary['Repeller'] = `${f(Vr, 3)} V`;
          }
        }
      }
      S(
        'Repeller modes',
        `ω t = 2π(n + ¾), t = 2 L m v / e(V₀ + Vr)`,
        rows.length ? rows.join('; ') : 'none',
        '',
        rows.length
          ? 'Pick the repeller voltage for the mode you want; each mode tunes electronically a little'
          : 'No mode: move the repeller further away or raise the beam voltage',
        !rows.length,
      );
      if (!rows.length) warn.push('No repeller mode fits at this frequency. Increase the repeller spacing.');
      break;
    }
    case 'klystron': {
      const w = 2 * Math.PI * fr,
        th0 = (w * m.L * mm) / v0,
        thg = (w * m.gap * mm) / v0,
        beta = thg > 1e-9 ? Math.sin(thg / 2) / (thg / 2) : 1,
        X = (beta * m.V1 * th0) / (2 * V0),
        rho = I0 / (v0 * Math.PI * (m.b * mm) ** 2),
        wp = Math.sqrt((rho * QE) / (ME * E0)) / g0 ** 1.5,
        wq = 0.5 * wp,
        lq = (Math.PI * v0) / (2 * wq);
      S('Drift angle', `θ₀ = ω L / v`, f(th0, 4), 'rad');
      S(
        'Bunching parameter',
        `X = β V₁ θ₀ / 2V₀`,
        f(X, 3),
        '',
        'Best at X = 1.84: the bunches are tightest there',
        Math.abs(X - 1.84) > 0.6,
      );
      eta = beta * J1(X);
      S(
        'Electronic efficiency',
        `η ≈ β J₁(X) with the output gap swinging the full beam voltage; at most 58%`,
        f(eta * 100, 3),
        '%',
      );
      S(
        'Space-charge limit on drift length',
        `Quarter plasma wavelength λq/4 = π v / 2ωq, ωq ≈ 0.5 ωp, ωp = √(ρe/mε₀)/γ^1.5`,
        f(lq * 1e3, 3),
        'mm',
        'Space charge spreads the bunches if the drift is much longer than this',
        m.L * mm > 1.5 * lq,
      );
      if (m.L * mm > 1.5 * lq)
        warn.push(
          'The drift tube is longer than the space-charge quarter wavelength: bunches will debunch. Shorten it or lower the current.',
        );
      summary['Bunching X'] = f(X, 3) + '';
      break;
    }
    case 'magnetron': {
      const ra = m.ra * mm,
        rc = m.rc * mm,
        BH = ((2 * ra) / (ra * ra - rc * rc)) * Math.sqrt((2 * ME * V0) / QE),
        ws = (2 * 2 * Math.PI * fr) / m.N,
        VH = ((ws * m.B) / 2) * (ra * ra - rc * rc) - (ME / (2 * QE)) * (ws * ra) ** 2;
      S(
        'Hull cutoff field',
        `B = 2rₐ / (rₐ² − r꜀²) × √(2 m V / e)`,
        f(BH * 1e3, 4),
        'mT',
        'Below this, electrons reach the anode without spiralling',
      );
      S('Hartree threshold', `V = (ωs B / 2)(rₐ² − r꜀²) − (m/2e)(ωs rₐ)², ωs = 2ω/N for the π mode`, f(VH, 4), 'V');
      const ok = m.B > BH && V0 > VH;
      S(
        'Oscillates?',
        `Needs B above the Hull field and V above the Hartree threshold`,
        ok ? 'yes, in the π mode' : 'no',
        '',
        undefined,
        !ok,
      );
      if (!ok)
        warn.push(
          m.B <= BH
            ? `The magnet (${m.B} T) is below the Hull cutoff (${f(BH, 3)} T): raise it.`
            : `The voltage is below the Hartree threshold (${f(VH, 3)} V) for the π mode at this field.`,
        );
      eta = ok ? Math.max(0, 1 - (0.5 * ME * (ws * ra) ** 2) / (QE * V0)) : 0;
      S(
        'Electronic efficiency',
        `η = 1 − ½ m (ωs rₐ)² / eV: energy the electron still carries when it lands`,
        f(eta * 100, 3),
        '%',
        'Real magnetrons reach 40 to 80%',
      );
      break;
    }
    case 'twt':
    case 'bwo': {
      const a = m.a * mm,
        p = m.p * mm,
        L = m.len * mm;
      if (design.kind === 'twt') {
        const vp = (CL * p) / Math.sqrt(p * p + (2 * Math.PI * a) ** 2),
          gs = 1 / Math.sqrt(1 - (vp / CL) ** 2),
          Vs = (gs - 1) * MC2,
          Cp = Math.cbrt((m.K * I0) / (4 * V0)),
          N = (L * fr) / v0,
          G = -9.54 + 47.3 * Cp * N,
          mis = Math.abs(v0 - vp) / vp;
        S('Helix wave speed', `vₚ = c p / √(p² + (2πa)²)`, f(vp / CL, 4), '× c');
        S(
          'Synchronous beam voltage',
          `Beam must match the wave: V = (γ − 1) × 511 kV`,
          f(Vs, 4),
          'V',
          `Running at ${V0} V`,
          mis > Cp,
        );
        S('Pierce gain parameter', `C = (K I₀ / 4V₀)^1/3, K = ${m.K} Ω`, f(Cp, 3), '');
        S(
          'Gain',
          `G = −9.54 + 47.3 C N dB, N = ${f(N, 3)} beam wavelengths`,
          mis > Cp ? 'collapses' : f(G, 3),
          mis > Cp ? '' : 'dB',
          'Over about an octave of bandwidth',
        );
        if (mis > Cp)
          warn.push(
            `The beam (${V0} V) is out of step with the helix wave (needs about ${f(Vs, 3)} V). Gain collapses beyond a mismatch of C = ${f(Cp, 2)}.`,
          );
        eta = Math.min(0.5, 2 * Cp);
        summary['Gain'] = mis > Cp ? 'none' : f(G, 3) + ' dB';
      } else {
        fr = 1 / (p * (1 / v0 + 1 / CL));
        const N = (L * fr) / v0,
          Cst = 0.314 / N,
          Ist = (4 * V0 * Cst ** 3) / m.K,
          flo = 1 / (p * (1 / vel(V0 * 0.5) + 1 / CL)),
          fhi = 1 / (p * (1 / vel(V0 * 1.5) + 1 / CL));
        S(
          'Oscillation frequency',
          `Backward space harmonic in step with the beam: f = 1 / [p (1/v + 1/c)], period ${m.p} mm`,
          fmtHz(fr),
          '',
          'Assumes a nearly unloaded slow-wave structure: an estimate',
        );
        S('Voltage tuning', `From half to one and a half times the voltage`, `${fmtHz(flo)} to ${fmtHz(fhi)}`, '');
        S(
          'Efficiency',
          'Typical: about 5% at 30 GHz, falling as 1/f into the terahertz',
          f(Math.min(0.05, (0.05 * 3e10) / fr) * 100, 3),
          '%',
        );
        S(
          'Start-oscillation current',
          `C N = 0.314 (Johnson), I = 4V₀ C³ / K`,
          f(Ist * 1e3, 3),
          'mA',
          `Beam carries ${f(I0 * 1e3, 3)} mA`,
          I0 < Ist,
        );
        if (I0 < Ist)
          warn.push(
            `The beam (${f(I0 * 1e3, 3)} mA) is below the start current (${f(Ist * 1e3, 3)} mA): it won't oscillate. Lengthen the structure or add current.`,
          );
        eta = I0 > Ist ? Math.min(0.05, (0.05 * 3e10) / fr) : 0;
        summary['Tunes'] = `${fmtHz(flo)} – ${fmtHz(fhi)}`;
      }
      break;
    }
    case 'gyrotron': {
      fr = (m.s * QE * m.B) / (2 * Math.PI * g0 * ME);
      const Bthz = (2 * Math.PI * 1e12 * g0 * ME) / (m.s * QE);
      S('Cyclotron frequency', `f = s e B / (2π γ m), harmonic s = ${m.s}`, fmtHz(fr), '', `${m.B} T field`);
      S(
        'Field for 1 THz',
        'Same formula, solved for B',
        f(Bthz, 3),
        'T',
        Bthz > 20
          ? 'Needs a very strong superconducting magnet: that is why terahertz gyrotrons run at harmonics'
          : undefined,
      );
      eta = 0.35;
      S('Efficiency', 'Typical; 50% and more with a depressed collector', 35, '%');
      if (m.B > 5) good.push('Fields above about 5 T need a superconducting magnet.');
      break;
    }
  }
  const lam = CL / fr;
  P = eta * V0 * I0;
  S(
    'Wavelength',
    `λ = c / f`,
    lam > 1e-2 ? `${f(lam * 100, 3)} cm` : lam > 1e-4 ? `${f(lam * 1e3, 3)} mm` : `${f(lam * 1e6, 3)} µm`,
    '',
    'Cavities and slow-wave structures scale with it: at a terahertz they are machined to micrometres',
  );
  const wall = isEl(m.wall) ? E(m.wall) : el('Cu')!,
    rho = rhoAt(wall, 300).v,
    delta = Math.sqrt(rho / (Math.PI * fr * MU0)),
    Rs = Math.sqrt(Math.PI * fr * MU0 * rho),
    ca = (2.405 * CL) / (2 * Math.PI * fr),
    Q0 = (ca * (ca / 2)) / (delta * (ca + ca / 2));
  S(
    `Walls: ${wall.n}`,
    `Skin depth δ = √(ρ / π f μ₀), surface resistance Rs = √(π f μ₀ ρ)`,
    `${f(delta * 1e9, 3)} nm, ${f(Rs * 1e3, 3)} mΩ`,
    '',
    'Conductor loss climbs as √f: one reason power falls off towards the terahertz',
  );
  S(
    'Cavity Q (copper-type pillbox, TM010)',
    `Q₀ = a h / δ (a + h), a = 2.405 c / ωf, h = a/2`,
    f(Q0, 3),
    '',
    `Cavity radius ${f(ca * 1e3, 3)} mm`,
  );
  for (const x of trouble(wall, 350, 'wall').filter(x => !/evaporates/.test(x))) warn.push(`Walls: ${x}`);
  S(
    'Output power',
    `P = η V I = ${f(eta * 100, 3)}% × ${V0} V × ${I0} A`,
    P >= 1e3 ? `${f(P / 1e3, 3)} kW` : P >= 1 ? `${f(P, 3)} W` : `${f(P * 1e3, 3)} mW`,
    '',
  );
  const [lo, hi, what] = DEVICES[design.kind];
  if (fr < lo / 2 || fr > hi * 2)
    warn.push(
      `${fmtHz(fr)} is outside where ${KINDS[design.kind].toLowerCase()}s have been built (${fmtHz(lo)} to ${fmtHz(hi)}).`,
    );
  if (!warn.length) good.push('Nothing is out of range.');
  return {
    steps,
    warn,
    good,
    geo: { rk: 0, r1: 0, r2: 0, r3: 0, ra: 0, Ak: 0, Aa: 0, L: 0 },
    T: C.T,
    Ta: 300,
    Tb: 300,
    gasTube: false,
    glow: '',
    pmax: 0,
    summary: {
      Frequency: fmtHz(fr),
      Power: P >= 1e3 ? `${f(P / 1e3, 3)} kW` : P >= 1 ? `${f(P, 3)} W` : `${f(P * 1e3, 3)} mW`,
      ...summary,
    },
    mw: { f: fr, lo, hi, what },
  };
}
