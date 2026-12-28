// Coil maths. Every result carries the formula that made it, so the designer can show its working.
// Lengths in metres inside, millimetres at the edges. Sources: Nagaoka (1909) via exact elliptic integrals; Rosa (1906) round-wire correction
// with Knight's series for Km; Wheeler (1928) multilayer and flat spiral; Medhurst (1947) self-capacitance as fitted by Knight; standard transformer and CRT equations.
export const MU0 = 4e-7 * Math.PI,
  EPS0 = 8.854e-12,
  Q_E = 1.602e-19,
  M_E = 9.109e-31;

// ---------- wire ----------
const SWG = [
  8.23, 7.62, 7.01, 6.401, 5.893, 5.385, 4.877, 4.47, 4.064, 3.658, 3.251, 2.946, 2.642, 2.337, 2.032, 1.829, 1.626,
  1.422, 1.219, 1.016, 0.914, 0.813, 0.711, 0.61, 0.559, 0.508, 0.457, 0.4166, 0.3759, 0.3454, 0.315, 0.2946, 0.2743,
  0.254, 0.2337, 0.2134, 0.193, 0.1727, 0.1524, 0.1321, 0.1219, 0.1118, 0.1016, 0.0914, 0.0813, 0.0711, 0.061, 0.0508,
  0.0406, 0.0305, 0.0254,
];
/** Wire gauge systems: American (AWG), British standard (SWG), or a diameter in millimetres. */
export type System = 'awg' | 'swg' | 'mm';
/** Bare diameter in mm. AWG n: 0.127 × 92^((36 − n)/39). */
export const bare = (sys: System, g: number) =>
  sys === 'awg'
    ? 0.127 * Math.pow(92, (36 - g) / 39)
    : sys === 'swg'
      ? SWG[Math.max(0, Math.min(50, Math.round(g)))]
      : g;
/** Wire insulation: how much each adds to the diameter (mm) and when it was used. */
export const COVER: Record<string, { name: string; add: (d: number) => number; era: string }> = {
  enamel1: { name: 'Enamel, single build', add: d => 0.03 * Math.sqrt(d), era: 'Common from the 1920s' },
  enamel2: { name: 'Enamel, heavy build', add: d => 0.055 * Math.sqrt(d), era: 'Magnet wire today' },
  scc: { name: 'Single cotton covered (SCC)', add: d => 0.09 + 0.02 * d, era: 'Radio coils of the 1920s and 30s' },
  dcc: { name: 'Double cotton covered (DCC)', add: d => 0.18 + 0.04 * d, era: 'Transformers and early radio' },
  ssc: { name: 'Single silk covered (SSC)', add: d => 0.04 + 0.01 * d, era: 'Fine instrument and IF coils' },
  bare: { name: 'Bare, spaced', add: () => 0, era: 'Transmitter tank coils' },
};
/** Wire metals: resistivity rho (ohm·m), its temperature coefficient alpha, density (kg/m³), susceptibility chi. */
export const METAL: Record<string, { name: string; rho: number; alpha: number; dens: number; chi?: number }> = {
  cu: { name: 'Copper', rho: 1.724e-8, alpha: 0.00393, dens: 8960, chi: -9.63e-6 },
  ag: { name: 'Silver', rho: 1.59e-8, alpha: 0.0038, dens: 10490, chi: -2.38e-5 },
  al: { name: 'Aluminium', rho: 2.82e-8, alpha: 0.0039, dens: 2700, chi: 2.2e-5 },
  au: { name: 'Gold', rho: 2.44e-8, alpha: 0.0034, dens: 19300, chi: -3.44e-5 },
  nicr: { name: 'Nichrome (resistance wire)', rho: 1.1e-6, alpha: 0.0004, dens: 8400 },
  cuni: { name: 'Constantan (resistance wire)', rho: 4.9e-7, alpha: 0.00002, dens: 8900 },
};
/** Core materials: relative permeability mu and saturation flux density bsat (tesla). */
export const CORE: Record<string, { name: string; mu: number; bsat: number; note: string }> = {
  air: { name: 'Air or plastic former', mu: 1, bsat: Infinity, note: 'No core losses, no saturation' },
  ferrite: { name: 'Ferrite (MnZn)', mu: 2000, bsat: 0.4, note: 'Set the permeability to the grade you have' },
  powder2: { name: 'Powdered iron, type 2 (red)', mu: 10, bsat: 1.2, note: 'HF tank and filter coils, 0.25 to 10 MHz' },
  powder6: { name: 'Powdered iron, type 6 (yellow)', mu: 8.5, bsat: 1.2, note: '2 to 30 MHz' },
  powder26: { name: 'Powdered iron, type 26 (yellow and white)', mu: 75, bsat: 1.4, note: 'Supply chokes and filters' },
  steel: { name: 'Silicon steel laminations', mu: 4000, bsat: 1.5, note: 'Power and audio transformers, chokes' },
  ironwire: { name: 'Bundle of soft iron wires', mu: 500, bsat: 1.6, note: 'The core of induction and ignition coils' },
  mumetal: { name: 'Mu-metal', mu: 50000, bsat: 0.75, note: 'Microphone and input transformers' },
};

/** A wire choice: gauge in a system, insulation, metal and how many strands (Litz when more than one). */
export interface Wire {
  sys: System;
  gauge: number;
  cover: string;
  metal: string;
  strands: number;
}
/** Works out a wire's bare and covered diameter, cross-section and metal from a Wire choice. */
export function wire(w: Wire) {
  const d = bare(w.sys, w.gauge) / 1e3,
    s = Math.max(1, Math.round(w.strands)),
    od = (bare(w.sys, w.gauge) + COVER[w.cover].add(bare(w.sys, w.gauge))) / 1e3,
    bundle = s > 1 ? od * Math.sqrt(s) * 1.155 : od;
  return { d, od: bundle, area: (s * Math.PI * d * d) / 4, strands: s, m: METAL[w.metal] };
}

// ---------- elliptic integrals (arithmetic-geometric mean, exact to machine precision) ----------
export function ellipKE(k: number) {
  let a = 1,
    b = Math.sqrt(1 - k * k),
    c = k,
    sum = 0.5 * c * c,
    p = 0.5;
  for (let i = 0; i < 30 && Math.abs(c) > 1e-16; i++) {
    const an = (a + b) / 2;
    c = (a - b) / 2;
    b = Math.sqrt(a * b);
    a = an;
    p *= 2;
    sum += p * c * c;
  }
  const K = Math.PI / (2 * a);
  return { K, E: K * (1 - sum) };
}
/** Nagaoka's coefficient for a current sheet of diameter D and length l. */
export function nagaoka(D: number, l: number) {
  const k = D / Math.sqrt(D * D + l * l),
    kp = l / Math.sqrt(D * D + l * l);
  if (kp < 1e-9) return 0;
  const { K, E } = ellipKE(k);
  return (4 / (3 * Math.PI * kp)) * (((kp * kp) / (k * k)) * (K - E) + E - k);
}
/** Rosa's mutual-inductance correction term, Knight's series. */
const rosaKm = (n: number) =>
  Math.log(2 * Math.PI) -
  1.5 -
  Math.log(n) / (6 * n) -
  0.33084236 / n -
  1 / (120 * n ** 3) +
  1 / (504 * n ** 5) -
  0.0011923 / n ** 7 +
  0.0005068 / n ** 9;

/** One step of the coil working shown to the person: what, the formula, the value and its unit. */
export interface Step {
  what: string;
  eq: string;
  val: number;
  unit: string;
  note?: string;
}
const step = (what: string, eq: string, val: number, unit: string, note?: string): Step => ({
  what,
  eq,
  val,
  unit,
  note,
});

/** The kinds of coil the designer can shape. */
export type Shape = 'solenoid' | 'multilayer' | 'pancake' | 'toroid' | 'transformer' | 'induction' | 'yoke';
/** A coil from the designer: its shape, wire, core and sizes (millimetres), and the frequency and temperature to work at. */
export interface Coil {
  shape: Shape;
  w: Wire;
  turns: number;
  former: number /* mm diameter or toroid ID */;
  length: number /* mm, 0 = close wound */;
  pitch: number /* mm, 0 = touching */;
  od: number /* toroid OD mm */;
  height: number /* toroid height mm */;
  core: string;
  mu: number;
  coreD: number /* rod mm */;
  coreL: number /* rod mm */;
  gap: number /* mm air gap */;
  f: number /* Hz */;
  amps: number;
  volts: number;
  temp: number /* °C */;
  turns2: number;
  w2: Wire;
  area: number /* core cm² */;
  path: number /* magnetic path cm */;
  load: number /* Ω secondary */;
  source: number /* Ω, e.g. tube rp */;
  coupling: number;
  cload: number /* pF on secondary */;
  va: number /* CRT anode V */;
  throw: number /* yoke to screen mm */;
  neck: number /* mm */;
  ylen: number /* yoke length mm */;
}
/** The coil a new design starts from: a small air-cored solenoid in 22 AWG enamelled copper. */
export const DEFAULT: Coil = {
  shape: 'solenoid',
  w: { sys: 'awg', gauge: 22, cover: 'enamel2', metal: 'cu', strands: 1 },
  turns: 40,
  former: 25,
  length: 0,
  pitch: 0,
  od: 40,
  height: 15,
  core: 'air',
  mu: 1,
  coreD: 10,
  coreL: 50,
  gap: 0,
  f: 1e6,
  amps: 0.5,
  volts: 6.3,
  temp: 20,
  turns2: 800,
  w2: { sys: 'awg', gauge: 36, cover: 'enamel2', metal: 'cu', strands: 1 },
  area: 6,
  path: 15,
  load: 8,
  source: 2000,
  coupling: 0.9,
  cload: 20,
  va: 2000,
  throw: 250,
  neck: 29,
  ylen: 40,
};

/** What solve() worked out: inductance L (henries), resistance R (ohms), the winding's geometry, and each step. */
export interface Result {
  steps: Step[];
  L: number;
  R: number;
  geom: {
    turnsPerLayer: number;
    layers: number;
    len: number;
    depth: number;
    outer: number;
    wireLen: number;
    mass: number;
  };
  warn: string[];
}

function resist(w: ReturnType<typeof wire>, len: number, f: number, temp: number) {
  const rho = w.m.rho * (1 + w.m.alpha * (temp - 20)),
    rdc = (rho * len) / w.area,
    delta = Math.sqrt(rho / (Math.PI * f * MU0 * (1 + (w.m.chi || 0)))),
    x = w.d / (2 * delta),
    ratio = x < 1.5 ? 1 + x ** 4 / 48 : x / 2 + 0.25 + 3 / (64 * x);
  return { rdc, delta, rac: f > 0 ? rdc * Math.max(1, ratio) : rdc, rho };
}
/** Effective permeability of an open rod core (demagnetising factor of a long rod). */
const rodMu = (mu: number, m: number) => {
  const nd = m > 1 ? (Math.log(2 * m) - 1) / (m * m) : 0.33;
  return mu / (1 + nd * (mu - 1));
};

/** Works out a coil's inductance, resistance, capacitance and geometry, showing each formula used. */
export function solve(coil: Coil): Result {
  const W = wire(coil.w),
    steps: Step[] = [],
    warn: string[] = [],
    N = Math.max(1, coil.turns),
    fmt = (x: number) => +x.toPrecision(4);
  const pitch = Math.max(W.od, coil.pitch / 1e3),
    Df = coil.former / 1e3;
  let L = 0,
    len = 0,
    depth = W.od,
    layers = 1,
    perLayer = N,
    meanTurn = Math.PI * (Df + W.od),
    outer = Df + 2 * W.od;
  const cm = CORE[coil.core] || CORE.air,
    mu = coil.core === 'air' ? 1 : Math.max(1, coil.mu || cm.mu);
  steps.push(
    step(
      'Wire',
      `d = ${fmt(W.d * 1e3)} mm bare, ${fmt(W.od * 1e3)} mm over insulation${W.strands > 1 ? `, ${W.strands} strands` : ''}`,
      W.d * 1e3,
      'mm',
    ),
  );
  if (coil.shape === 'solenoid' || coil.shape === 'yoke') {
    len = coil.length > 0 ? coil.length / 1e3 : N * pitch;
    const p = len / N,
      D = Df + W.od,
      K = nagaoka(D, len),
      Ls = (MU0 * Math.PI * (D / 2) ** 2 * N * N * K) / len;
    steps.push(
      step(
        'Nagaoka coefficient',
        `K = 4/(3πk′)·[(k′²/k²)(K(k) − E(k)) + E(k) − k], k = D/√(D² + l²)`,
        K,
        '',
        'Exact, using elliptic integrals',
      ),
    );
    steps.push(
      step(
        'Current-sheet inductance',
        `Ls = μ₀ π r² N² K / l = μ₀ π (${fmt(D * 500)} mm)² × ${N}² × ${fmt(K)} / ${fmt(len * 1e3)} mm`,
        Ls * 1e6,
        'µH',
      ),
    );
    const ks = 1.25 - Math.log((2 * p) / W.d),
      kmv = rosaKm(N),
      dL = MU0 * (D / 2) * N * (ks + kmv);
    L = Ls - dL;
    steps.push(
      step(
        'Round-wire correction (Rosa)',
        `ΔL = μ₀ r N (Ks + Km), Ks = 5/4 − ln(2p/d) = ${fmt(ks)}, Km = ${fmt(kmv)}`,
        -dL * 1e6,
        'µH',
      ),
    );
    if (coil.core !== 'air') {
      const m = coil.coreL / Math.max(0.1, coil.coreD),
        me = rodMu(mu, m),
        fill = Math.min(1, (coil.coreD / 1e3 / D) ** 2),
        cover = Math.min(1, coil.coreL / 1e3 / len),
        k = 1 + (me - 1) * fill * Math.sqrt(cover);
      L *= k;
      steps.push(
        step(
          'Rod core',
          `μrod = μ / (1 + Nd(μ − 1)), Nd ≈ (ln 2m − 1)/m², m = ${fmt(m)}; L × (1 + (μrod − 1) × fill × √cover)`,
          k,
          '×',
          'An estimate: an open rod gives far less than its material μ',
        ),
      );
    }
    const ld = len / D,
      C = D * 100 * (0.1126 * ld + 0.08 + 0.27 / Math.sqrt(ld)) * 1e-12;
    steps.push(step('Self-capacitance (Medhurst)', `C ≈ D(cm) × (0.1126 l/D + 0.08 + 0.27/√(l/D)) pF`, C * 1e12, 'pF'));
    steps.push(
      step(
        'Self-resonant frequency',
        `f₀ = 1 / (2π√(L C))`,
        1 / (2 * Math.PI * Math.sqrt(Math.max(L, 1e-15) * C)) / 1e6,
        'MHz',
      ),
    );
    const B =
      ((MU0 * N * coil.amps) / Math.sqrt(len * len + D * D)) *
      (coil.core === 'air' ? 1 : rodMu(mu, coil.coreL / Math.max(0.1, coil.coreD)));
    steps.push(
      step('Field at the centre', `B = μ₀ N I / √(l² + D²)${coil.core === 'air' ? '' : ' × μrod'}`, B * 1e3, 'mT'),
    );
    depth = W.od;
    outer = Df + 2 * W.od;
    meanTurn = Math.PI * D;
    if (coil.pitch > 0 && coil.pitch / 1e3 < W.od)
      warn.push('The pitch is tighter than the wire, so turns would overlap. Using touching turns.');
  } else if (coil.shape === 'multilayer' || coil.shape === 'induction' || coil.shape === 'transformer') {
    len = coil.length > 0 ? coil.length / 1e3 : Math.max(W.od, Math.sqrt(N) * W.od * 2);
    perLayer = Math.max(1, Math.floor(len / W.od));
    layers = Math.ceil(N / perLayer);
    depth = layers * W.od * 1.08;
    const a = (Df / 2 + depth / 2) / 0.0254,
      b = len / 0.0254,
      cc = depth / 0.0254;
    L = ((0.8 * a * a * N * N) / (6 * a + 9 * b + 10 * cc)) * 1e-6;
    outer = Df + 2 * depth;
    meanTurn = Math.PI * (Df + depth);
    steps.push(
      step('Winding', `${perLayer} turns per layer × ${layers} layers, ${fmt(depth * 1e3)} mm deep`, layers, 'layers'),
    );
    if (coil.shape === 'multilayer')
      steps.push(
        step(
          'Wheeler multilayer',
          `L(µH) = 0.8 a² N² / (6a + 9b + 10c), inches: a = ${fmt(a)}, b = ${fmt(b)}, c = ${fmt(cc)}`,
          L * 1e6,
          'µH',
          'Within about 1% when the three terms are similar',
        ),
      );
    if (coil.shape === 'multilayer' && coil.core !== 'air') {
      const me = rodMu(mu, coil.coreL / Math.max(0.1, coil.coreD)),
        fill = Math.min(1, (coil.coreD / coil.former) ** 2);
      L *= 1 + (me - 1) * fill;
      steps.push(step('Rod core', `L × (1 + (μrod − 1) × fill)`, 1 + (me - 1) * fill, '×', 'An estimate'));
    }
  } else if (coil.shape === 'pancake') {
    const inner = Df,
      out = inner + 2 * N * pitch,
      a = (inner + out) / 4 / 0.0254,
      cc = (out - inner) / 2 / 0.0254;
    L = ((a * a * N * N) / (8 * a + 11 * cc)) * 1e-6;
    outer = out;
    depth = (out - inner) / 2;
    len = W.od;
    meanTurn = (Math.PI * (inner + out)) / 2;
    steps.push(
      step(
        'Wheeler flat spiral',
        `L(µH) = a² N² / (8a + 11c), inches: a = ${fmt(a)}, c = ${fmt(cc)}`,
        L * 1e6,
        'µH',
        'Good to a few per cent',
      ),
    );
  } else if (coil.shape === 'toroid') {
    const id = Df,
      od = coil.od / 1e3,
      h = coil.height / 1e3;
    L = (MU0 * mu * N * N * h * Math.log(od / id)) / (2 * Math.PI);
    outer = od + 2 * W.od;
    meanTurn = 2 * (h + (od - id) / 2) + 4 * W.od;
    len = h;
    depth = (od - id) / 2;
    steps.push(
      step(
        'Toroid, rectangular section',
        `L = μ₀ μr N² h ln(OD/ID) / 2π`,
        L * 1e6,
        'µH',
        'Nearly all the field stays inside the core',
      ),
    );
    const le = (Math.PI * (od + id)) / 2,
      H = (N * coil.amps) / le,
      B = MU0 * mu * H;
    steps.push(step('Flux density', `B = μ₀ μr N I / le, le = π(OD + ID)/2 = ${fmt(le * 1e3)} mm`, B * 1e3, 'mT'));
    if (B > cm.bsat)
      warn.push(
        `At ${coil.amps} A the core saturates (${fmt(B)} T against about ${cm.bsat} T). Inductance will collapse.`,
      );
    const innerCirc = Math.PI * id,
      fit = Math.floor(innerCirc / W.od);
    perLayer = fit;
    layers = Math.ceil(N / Math.max(1, fit));
    if (N > fit) warn.push(`Only ${fit} turns fit in one layer round the hole. ${layers} layers are needed.`);
  }
  if (coil.shape === 'transformer' || coil.shape === 'induction') {
    const A = coil.area / 1e4,
      le = coil.path / 100,
      g = coil.gap / 1e3,
      me = coil.shape === 'induction' ? rodMu(mu, coil.coreL / Math.max(0.1, coil.coreD)) : mu / (1 + (mu * g) / le),
      N2 = Math.max(1, coil.turns2),
      Ac = coil.shape === 'induction' ? Math.PI * (coil.coreD / 2e3) ** 2 : A,
      lp = coil.shape === 'induction' ? Math.max(len, coil.coreL / 1e3) : le;
    L = (MU0 * me * N * N * Ac) / lp;
    const L2 = L * (N2 / N) ** 2,
      M = coil.coupling * Math.sqrt(L * L2);
    steps.push(
      step(
        'Effective permeability',
        coil.shape === 'induction'
          ? `Open iron-wire core: μe = μ / (1 + Nd(μ − 1))`
          : `μe = μ / (1 + μ g / le), gap ${coil.gap} mm, path ${coil.path} cm`,
        me,
        '',
      ),
    );
    steps.push(step('Primary inductance', `L₁ = μ₀ μe N₁² A / le`, L, 'H'));
    steps.push(step('Turns ratio', `n = N₂ / N₁ = ${N2} / ${N}`, N2 / N, ':1'));
    steps.push(step('Mutual inductance', `M = k √(L₁ L₂), k = ${coil.coupling}`, M, 'H'));
    if (coil.shape === 'transformer') {
      const B = coil.volts / (4.44 * coil.f * N * A);
      steps.push(
        step(
          'Peak flux density',
          `B = V / (4.44 f N₁ A) = ${coil.volts} / (4.44 × ${coil.f} × ${N} × ${fmt(coil.area)} cm²)`,
          B,
          'T',
        ),
      );
      if (B > cm.bsat * 0.9)
        warn.push(`Peak flux ${fmt(B)} T is near or past saturation (about ${cm.bsat} T). Add turns or core area.`);
      steps.push(step('Secondary voltage', `V₂ = V₁ × N₂/N₁`, (coil.volts * N2) / N, 'V'));
      const Zp = coil.load * (N / N2) ** 2;
      steps.push(
        step(
          'Reflected load',
          `Zp = Zs (N₁/N₂)² = ${coil.load} Ω × (${N}/${N2})²`,
          Zp,
          'Ω',
          'What the tube or source sees',
        ),
      );
      const Rpar = 1 / (1 / Math.max(1e-9, coil.source) + 1 / Zp);
      steps.push(
        step(
          'Low-frequency −3 dB',
          `f = (Rsource ∥ Zp) / (2π L₁), Rsource = ${coil.source} Ω`,
          Rpar / (2 * Math.PI * L),
          'Hz',
          'Set the source to the tube’s plate resistance',
        ),
      );
    } else {
      const W1 = 0.5 * L * coil.amps ** 2,
        C2 = coil.cload * 1e-12,
        V2 = Math.sqrt((2 * W1 * coil.coupling ** 2) / Math.max(C2, 1e-15)),
        Vn = ((coil.coupling * N2) / N) * coil.amps * Math.sqrt(L / Math.max(1e-12, C2 * (N2 / N) ** 2));
      steps.push(step('Energy stored at break', `W = ½ L₁ I² = ½ × ${fmt(L)} H × ${coil.amps}²`, W1 * 1e3, 'mJ'));
      steps.push(
        step(
          'Peak secondary voltage',
          `V₂ ≈ k √(2W / C₂), C₂ = ${coil.cload} pF`,
          Math.min(V2, Vn * 10) / 1e3,
          'kV',
          'Upper bound: real losses and the primary condenser lower it',
        ),
      );
      steps.push(step('Spark in dry air', `gap ≈ V₂ / 3 kV per mm`, (Math.min(V2, Vn * 10) / 3e6) * 1e3, 'mm'));
    }
  }
  if (coil.shape === 'yoke') {
    const g = coil.neck / 1e3,
      B = (MU0 * N * coil.amps) / g,
      l = coil.ylen / 1e3,
      Ls = coil.throw / 1e3,
      v = Math.sqrt((2 * Q_E * coil.va) / M_E),
      r = (M_E * v) / (Q_E * Math.max(B, 1e-12)),
      ang = l < r ? Math.asin(l / r) : Math.PI / 2;
    steps.push(
      step(
        'Yoke field',
        `B ≈ μ₀ N I / g, g = neck ${coil.neck} mm`,
        B * 1e3,
        'mT',
        'Assumes an iron return path, as in a real yoke',
      ),
    );
    steps.push(step('Electron speed', `v = √(2 e Va / m), Va = ${coil.va} V`, v / 1e6, 'Mm/s'));
    steps.push(step('Deflection angle', `sin θ = l / r, r = m v / (e B)`, (ang * 180) / Math.PI, '°'));
    steps.push(step('Spot moves', `y = L tan θ, L = ${coil.throw} mm to the screen`, Ls * Math.tan(ang), 'm'));
    steps.push(
      step(
        'Electrostatic comparison',
        `y = L l Vd / (2 d Va): plates ${coil.ylen} mm long, ${coil.neck / 2} mm apart, 100 V deflecting`,
        (Ls * l * 100) / (2 * (g / 2) * coil.va),
        'm',
      ),
    );
  }
  const wireLen = N * meanTurn + (coil.shape === 'transformer' || coil.shape === 'induction' ? 0 : 0),
    r = resist(W, wireLen, coil.f, coil.temp);
  steps.push(step('Wire length', `≈ N × mean turn = ${N} × ${fmt(meanTurn * 1e3)} mm`, wireLen, 'm'));
  steps.push(step('DC resistance', `R = ρ l / A, ρ = ${fmt(r.rho * 1e8)} × 10⁻⁸ Ωm at ${coil.temp} °C`, r.rdc, 'Ω'));
  if (coil.f > 0 && coil.shape !== 'transformer' && coil.shape !== 'induction') {
    steps.push(step('Skin depth', `δ = √(ρ / π f μ₀ μr) at ${fmtF(coil.f)}`, r.delta * 1e3, 'mm'));
    steps.push(
      step(
        'AC resistance',
        `Rac ≈ Rdc × skin factor for d/2δ = ${fmt(W.d / (2 * r.delta))}`,
        r.rac,
        'Ω',
        'Proximity effect between turns adds more',
      ),
    );
    steps.push(step('Quality factor', `Q = 2π f L / Rac`, (2 * Math.PI * coil.f * L) / r.rac, ''));
    steps.push(step('Reactance', `X = 2π f L`, 2 * Math.PI * coil.f * L, 'Ω'));
  }
  {
    const chi = W.m.chi,
      dLi = (MU0 * (chi || 0) * wireLen) / (8 * Math.PI);
    steps.push(
      step(
        'Magnetism of the wire',
        chi == null
          ? 'A non-magnetic alloy: μr ≈ 1'
          : `χ = ${chi.toExponential(2)} (${chi < 0 ? 'diamagnetic: it pushes the field out very slightly' : 'paramagnetic: it draws the field in very slightly'}), so μr = 1 + χ = ${(1 + chi).toFixed(6)}`,
        1 + (chi || 0),
        'μr',
      ),
    );
    if (chi != null)
      steps.push(
        step(
          'Effect on inductance',
          `Only the field inside the wire changes: ΔL = μ₀ χ l / 8π = ${(dLi * 1e12).toPrecision(2)} pH`,
          L > 0 ? (dLi / L) * 1e6 : 0,
          'ppm',
          'Far below anything you could measure: the wire metal sets resistance, Q and weight, not inductance',
        ),
      );
  }
  const mass = wireLen * W.area * W.m.dens;
  steps.push(
    step(
      `${W.m.name.replace(/ \(.*\)$/, '')} weight`,
      `m = length × area × density, ${W.m.dens} kg/m³`,
      mass * 1e3,
      'g',
    ),
  );
  steps.push(step('Current rating', `I ≈ 3 A/mm² × area (coil interior); 6 A/mm² in open air`, W.area * 1e6 * 3, 'A'));
  if (coil.amps > W.area * 1e6 * 4) warn.push(`${coil.amps} A is a lot for this wire: it will run hot. Go thicker.`);
  steps.push(step('Power lost as heat', `P = I² R`, coil.amps ** 2 * r.rdc, 'W'));
  if (coil.shape === 'induction' || coil.shape === 'transformer') {
    const W2 = wire(coil.w2),
      ml2 = Math.PI * (coil.former / 1e3 + 2 * depth + 0.01),
      r2 = resist(W2, coil.turns2 * ml2, 0, coil.temp);
    steps.push(
      step(
        'Secondary resistance',
        `R₂ = ρ N₂ × mean turn / A₂, ${fmt(bare(coil.w2.sys, coil.w2.gauge))} mm wire`,
        r2.rdc,
        'Ω',
      ),
    );
  }
  steps.unshift(
    step(
      'Inductance',
      coil.shape === 'transformer' || coil.shape === 'induction' ? 'Primary, worked below' : 'Worked below',
      L * 1e6,
      'µH',
    ),
  );
  return {
    steps,
    L,
    R: r.rdc,
    geom: {
      turnsPerLayer: perLayer,
      layers,
      len: len * 1e3,
      depth: depth * 1e3,
      outer: outer * 1e3,
      wireLen,
      mass: mass * 1e3,
    },
    warn,
  };
}
/** A frequency for people to read: Hz, kHz or MHz, four significant figures. */
export const fmtF = (f: number) =>
  f >= 1e6
    ? +(f / 1e6).toPrecision(4) + ' MHz'
    : f >= 1e3
      ? +(f / 1e3).toPrecision(4) + ' kHz'
      : +f.toPrecision(4) + ' Hz';
/** Turns needed for a target inductance in henries, by halving. */
export function turnsFor(coil: Coil, target: number) {
  let lo = 1,
    hi = 1;
  while (solve({ ...coil, turns: hi }).L < target && hi < 1e6) hi *= 2;
  for (let i = 0; i < 40 && hi - lo > 0.5; i++) {
    const m = (lo + hi) / 2;
    if (solve({ ...coil, turns: m }).L < target) lo = m;
    else hi = m;
  }
  return Math.round(hi);
}
