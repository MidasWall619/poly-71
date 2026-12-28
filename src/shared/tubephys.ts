// Tube physics: from the electrodes, materials, envelope and fill to the tube's characteristics.
// Every figure carries its formula. Sources of the methods: Richardson-Dushman emission; Child-Langmuir space charge with Langmuir's
// equivalent-diode treatment of grids; Vogdes and Elder (1925) amplification factor of wire grids; Llewellyn transit time; Paschen breakdown
// with Townsend's A and B constants; Bruining's universal secondary-emission curve; North's shot-noise resistances. Material figures are typical
// handbook values; flagged ones are estimates.
import { rhoAt, maxRun, trouble, vapTorr, emission, fmtTime, state, type El } from './elements';
import { beamwave, fmtHz } from './tubephys/beamwave';
import {
  delta,
  hgTorr,
  muGrid,
  paschen,
  paschenMin,
  rhoW,
  softPlus,
  electronVelocity,
  KB,
  SIG,
  E0,
  KCL,
  KBJ,
} from './tubephys/constants';
import { BEAMWAVE, Design, Geo, Grid, Physics, SS, Step } from './tubephys/design';
import { anodeOf, BASE, cathOf, E, gasOf, glassOf, gridOf, GRIDTYPE, isEl, KINDS, leadOf } from './tubephys/materials';
/** Works out what a tube design does, from its parts and materials, showing each step. */
export function physics(design: Design): Physics {
  const steps: Step[] = [],
    warn: string[] = [],
    good: string[] = [],
    S = (what: string, eq: string, val: number | string, unit: string, note?: string, bad?: boolean) =>
      steps.push({ what, eq, val, unit, note, bad }),
    f = (x: number, p = 4) => +x.toPrecision(p);
  if (BEAMWAVE.includes(design.kind)) return beamwave(design);
  const glowKind = design.kind === 'regulator' || design.kind === 'glow',
    C = cathOf(design.cath, glowKind),
    An = anodeOf(design.anode, design.black),
    Gl = glassOf(design.glass),
    Ld = leadOf(design.lead),
    gas = gasOf(design.gas),
    mm = 1e-3,
    L = design.len * mm;
  const gasTube = ['gasdiode', 'thyratron', 'regulator', 'glow'].includes(design.kind),
    grids =
      design.kind === 'diode' || design.kind === 'gasdiode' || design.kind === 'regulator' || design.kind === 'glow'
        ? 0
        : design.kind === 'triode' || design.kind === 'thyratron'
          ? 1
          : design.kind === 'pentode'
            ? 3
            : 2;
  const direct = !!C.direct,
    cold = !!C.cold;
  // ---------- geometry ----------
  const rk = direct ? design.hwire / 2e6 : design.kr * mm,
    r1 = rk + design.g1.at * mm,
    r2 = rk + design.g2.at * mm,
    r3 = rk + design.g3.at * mm,
    ra = rk + design.ar * mm;
  const Ak = cold
    ? design.layout === 'cyl'
      ? 2 * Math.PI * design.kr * mm * L
      : 2 * design.kw * mm * L
    : direct
      ? design.hn * Math.PI * (design.hwire / 1e6) * (design.hlen * mm)
      : design.layout === 'cyl'
        ? 2 * Math.PI * rk * L
        : 2 * design.kw * mm * L;
  const Aa =
    (design.layout === 'cyl'
      ? 2 * Math.PI * ra * L * 1.25
      : 2 * (design.kw * mm + 2 * design.ar * mm + 2 * mm) * (L + 3 * mm)) * Math.max(1, design.fins); // plates overhang the cathode
  const dist = (a: number, b: number) => (design.layout === 'cyl' && !direct ? a * Math.log(b / a) : b - a); // effective grid-to-electrode distance
  const geo: Geo = { rk, r1, r2, r3, ra, Ak, Aa, L };
  S(
    'Cathode area',
    direct
      ? `A = n π d l: ${design.hn} × π × ${design.hwire} µm × ${design.hlen} mm`
      : design.layout === 'cyl'
        ? `A = 2π rk l`
        : `A = 2 w l (both faces)`,
    f(Ak * 1e4),
    'cm²',
  );
  // ---------- heater and cathode temperature ----------
  const T0 = (design.amb ?? 20) + 273.15;
  let T = T0,
    Ph = 0,
    Ih = 0,
    Rcold = 0;
  if (!cold) {
    const aw = Math.PI * (design.hwire / 2e6) ** 2,
      lw = design.hlen * mm,
      n = Math.max(1, design.hn),
      rh = (t: number) => (C.el ? rhoAt(C.el, t).v : rhoW(t)),
      R = (t: number) => (rh(t) * lw) / aw / n,
      Arad = direct ? Ak : Ak + (design.layout === 'cyl' ? 0 : 0),
      eps = C.eps,
      eta = direct ? 0.85 : 0.75;
    let lo = 300,
      hi = 3600;
    for (let i = 0; i < 60; i++) {
      const t = (lo + hi) / 2,
        th = direct ? t : t + 150,
        p = design.hv ** 2 / R(th);
      if (p * eta > eps * SIG * Arad * (t ** 4 - T0 ** 4)) lo = t;
      else hi = t;
    }
    T = (lo + hi) / 2;
    const Rh = R(direct ? T : T + 150);
    Ph = design.hv ** 2 / Rh;
    Ih = design.hv / Rh;
    Rcold = R(293);
    S(
      direct ? 'Filament' : 'Heater',
      `R(T) = ρ(T) l / A, ${C.el ? C.el.n : 'tungsten'}, ρ ∝ T^1.2; P = V²/R = ${design.hv}² / ${f(Rh, 3)} Ω`,
      `${f(design.hv, 3)} V at ${f(Ih, 3)} A, ${f(Ph, 3)} W`,
      '',
      `Cold resistance ${f(Rcold, 3)} Ω: switch-on surge is ${f(Rh / Rcold, 2)} times the running current`,
    );
    S(
      'Cathode temperature',
      `Heat balance: ${direct ? 0.85 : 0.75} P = ε σ A (T⁴ − T₀⁴), ε = ${eps}`,
      f(T, 4),
      'K',
      `${f(T - 273, 4)} °C. ${C.name} wants about ${Math.round(C.T)} K`,
      Math.abs(T - C.T) > 120,
    );
    if (T < C.T - 120)
      warn.push(
        `The cathode runs cold (${Math.round(T)} K against about ${Math.round(C.T)} K). Emission will be weak; raise the heater voltage or use thinner or longer heater wire.`,
      );
    if (T > C.T + 150 && !C.el)
      warn.push(
        `The cathode runs hot (${Math.round(T)} K against about ${Math.round(C.T)} K). Short life${C.ba ? ': barium boils off onto the grid' : ''}.`,
      );
    const mass = direct ? (C.el?.d ?? 19.3) * 1000 * aw * lw * n : 8900 * Ak * 5e-5 * 2.2,
      tau = ((mass * (direct ? 140 : 450) * (T - 300)) / Math.max(Ph, 1e-3)) * 2;
    S(
      'Warm-up time',
      `≈ 2 m c ΔT / P`,
      f(tau, 2),
      's',
      direct ? 'Directly heated: nearly instant' : 'Nickel sleeve and insulated heater',
    );
  }
  const kT = KB * T,
    Js = cold ? 0 : C.A * 1e4 * T * T * Math.exp(-C.W / kT),
    Isat = Js * Ak,
    VT = Math.max(kT, 0.025);
  if (!cold)
    S(
      'Saturated emission',
      `J = A T² e^(−W/kT), W = ${C.W} eV, A = ${C.A} A/cm²K²`,
      f(Js / 1e4, 3),
      'A/cm²',
      `Total available ${f(Isat * 1e3, 3)} mA`,
    );
  // ---------- amplification factors ----------
  const mu1 = grids
      ? muGrid(dist(r1, grids > 1 ? r2 : ra), design.g1.pitch * mm, design.g1.d / 2e6, GRIDTYPE[design.g1.type].k)
      : 0,
    mu1w =
      design.g1.remote > 0
        ? muGrid(dist(r1, grids > 1 ? r2 : ra), design.g1.pitch * design.g1.wide * mm, design.g1.d / 2e6)
        : mu1;
  const mu2s =
      grids > 1
        ? muGrid(dist(r2, grids > 2 ? r3 : ra), design.g2.pitch * mm, design.g2.d / 2e6, GRIDTYPE[design.g2.type].k)
        : 1,
    mu3 =
      grids > 2
        ? muGrid(dist(r3, ra), design.g3.pitch * mm, design.g3.d / 2e6, GRIDTYPE[design.g3.type].k)
        : design.kind === 'beam'
          ? 2.5
          : 1,
    mu2 = mu2s * mu3;
  if (grids)
    S(
      grids > 1 ? 'Control grid to screen μ₁₂' : 'Amplification factor μ',
      `μ = [2π d/p − ln cosh(2π r/p)] / ln coth(2π r/p), p = ${design.g1.pitch} mm, wire ${design.g1.d} µm (Vogdes and Elder)`,
      f(mu1, 3),
      '',
      design.g1.remote > 0
        ? `Variable pitch: ${f(design.g1.remote * 100, 2)}% of the grid at ${design.g1.wide}× pitch gives μ ${f(mu1w, 3)} there, for remote cutoff`
        : undefined,
    );
  if (grids > 1)
    S(
      'Screen to plate μ₂',
      grids > 2
        ? `μ₂ = μ(screen) × μ(suppressor) = ${f(mu2s, 3)} × ${f(mu3, 3)}`
        : design.kind === 'beam'
          ? `μ(screen) × about 2.5 for the beam plates' space-charge screen`
          : 'Same formula for the screen grid',
      f(mu2, 3),
      '',
      `Plate sees ${f(mu1 * mu2, 3)} times less than the control grid`,
    );
  for (const [g, n] of [
    [design.g1, 'Control grid'],
    [design.g2, 'Screen grid'],
    [design.g3, 'Suppressor grid'],
  ] as [Grid, string][]) {
    if (
      (n === 'Screen grid' && grids < 2) ||
      (n === 'Suppressor grid' && grids < 3) ||
      (n === 'Control grid' && !grids)
    )
      continue;
    const t = GRIDTYPE[g.type];
    if (g.at < t.min)
      warn.push(
        `${n}: ${g.at} mm from the cathode is closer than a ${t.name.toLowerCase()} can be built reliably (about ${t.min} mm). A frame grid gets closer.`,
      );
    if (g.d / 1000 >= g.pitch * 0.6)
      warn.push(`${n}: the wire (${g.d} µm) nearly fills the pitch (${g.pitch} mm). Electrons won't get through.`);
  }
  const order = [
    design.g1.at,
    ...(grids > 1 ? [design.g2.at] : []),
    ...(grids > 2 ? [design.g3.at] : []),
    design.ar,
  ].slice(0, grids + 1);
  if (grids && order.some((x, i) => i && x <= order[i - 1] + 0.05))
    warn.push('The electrodes overlap or touch: each must sit further out than the one inside it.');
  // ---------- space charge ----------
  const dk1 = grids ? r1 - rk : ra - rk,
    dOut = grids ? (grids > 1 ? r2 : ra) - r1 : 0,
    muEq = grids > 1 ? mu1 : mu1;
  const G0 =
    ((KCL * Ak) /
      dk1 ** 2 /
      (grids ? Math.pow(1 + (1 / Math.max(muEq, 0.3)) * Math.pow((dk1 + dOut) / dk1, 4 / 3), 1.5) : 1)) *
    (design.layout === 'cyl' && !direct ? 1 / (1 + (0.6 * dk1) / rk) : 1);
  if (!cold)
    S(
      'Perveance',
      grids ? `G = 2.334×10⁻⁶ A / [d²gk (1 + (1/μ)(dka/dgk)^4/3)^3/2]` : `G = 2.334×10⁻⁶ A / d² (Child and Langmuir)`,
      f(G0 * 1e6, 3),
      'µA/V^1.5',
      design.layout === 'cyl' ? 'Planar formula with a cylindrical correction' : undefined,
    );
  const shadow = (g: Grid) => Math.min(0.9, (g.d / 1e3 / g.pitch) * GRIDTYPE[g.type].k);
  const sig1 = grids ? shadow(design.g1) : 0,
    sig2 = grids > 1 ? shadow(design.g2) : 0,
    gam = An.dmax;
  const limit = (i: number) => (i <= 0 ? 0 : i / Math.pow(1 + Math.pow(i / Math.max(Isat, 1e-15), 4), 0.25));
  // contact potential and initial velocities: about +0.7 V for oxide cathodes
  const cp = C.ba ? 0.7 : 0.3;
  const ev = (va: number, vg1: number, vg2: number) => {
    if (cold) return { ia: 0, ig1: 0, ig2: 0 };
    if (!grids) {
      const i = limit(G0 * Math.pow(softPlus(va + cp, VT), 1.5));
      return { ia: i, ig1: 0, ig2: 0 };
    }
    const part = (mu: number, frac: number) => {
      const ve = grids > 1 ? vg1 + cp + vg2 / mu + va / (mu * mu2) : vg1 + cp + va / mu;
      return frac * G0 * Math.pow(softPlus(ve, VT), 1.5);
    };
    let ik = design.g1.remote > 0 ? part(mu1, 1 - design.g1.remote) + part(mu1w, design.g1.remote) : part(mu1, 1);
    ik = limit(ik);
    const ig1 = vg1 > -cp ? ((sig1 * KCL * Ak) / dk1 ** 2) * Math.pow(softPlus(vg1 + cp, VT), 1.5) * 0.5 : 0;
    ik = Math.max(0, ik);
    if (grids === 1) return { ia: Math.max(0, ik - Math.min(ig1, ik)), ig1: Math.min(ig1, ik), ig2: 0 };
    const knee = Math.max(
        2,
        (design.kind === 'beam' ? 0.07 : design.kind === 'pentode' ? 0.12 : 0.06) * Math.max(vg2, 10),
      ),
      reach = Math.tanh(Math.max(va, 0) / knee);
    let ia = ik * (1 - sig2) * reach,
      ig2 = ik - ia; // secondaries from the plate go to a higher screen unless a suppressor or beam turns them back
    const esc =
      design.kind === 'tetrode'
        ? 1 / (1 + Math.exp((va - vg2) / 6))
        : design.kind === 'beam'
          ? 0.12 / (1 + Math.exp((va - vg2 * 0.4) / 6))
          : 0;
    const sec = ia * delta(va, An.dmax, An.em) * esc;
    ia -= sec;
    ig2 += sec;
    return { ia, ig1: Math.min(ig1, ik * sig1), ig2 };
  };
  // ---------- gas inside a vacuum tube ----------
  const vapour = design.gas === 'hg' || (isEl(design.gas) && state(E(design.gas)) !== 'gas'),
    press =
      design.gas === 'hg' ? hgTorr(design.hgT) : vapour ? vapTorr(E(design.gas), design.hgT + 273.15).v : design.torr,
    pPa = press * 133.32,
    lam = (KBJ * 300) / (Math.SQRT2 * Math.PI * (gas.dia * 1e-9) ** 2 * Math.max(pPa, 1e-20)),
    lamE = 4 * Math.SQRT2 * lam;
  S(
    design.gas === 'vac' ? 'Residual gas pressure' : 'Fill pressure',
    design.gas === 'hg'
      ? `Mercury vapour at ${design.hgT} °C: log₁₀ p(Pa) = 10.122 − 3190/T`
      : vapour
        ? `${gas.name} over its reservoir at ${design.hgT} °C (Clausius-Clapeyron from its boiling point)`
        : `Set by ${design.gas === 'vac' ? 'pumping and the getter' : 'the fill'}`,
    press.toExponential(2),
    'torr',
  );
  S(
    'Electron mean free path',
    `λe ≈ 4√2 kT / (√2 π d² p), molecule ${gas.dia} nm`,
    lamE > 1000 ? `${f(lamE / 1000, 3)} km` : lamE > 1 ? `${f(lamE, 3)} m` : `${f(lamE * 1e3, 3)} mm`,
    '',
    `Electrode gap ${f((ra - rk) * 1e3, 3)} mm`,
  );
  if (!gasTube) {
    const frac = (ra - rk) / lamE;
    if (design.getter === 'none' && design.gas === 'vac' && press > 1e-6)
      warn.push('No getter: the vacuum will spoil as the parts outgas.');
    if (design.gas !== 'vac')
      warn.push(
        `A ${KINDS[design.kind].toLowerCase()} needs a hard vacuum. With ${gas.name.toLowerCase()} in it, it will glow and lose control.`,
      );
    if (frac > 1e-4)
      warn.push(
        `Gassy: about 1 electron in ${f(1 / frac, 2)} hits a gas molecule on its way. Ions will flow to the grid as reverse current and bombard the cathode.`,
      );
    S(
      'Gas (reverse grid) current',
      `≈ Ia × gap/λe × 0.3, when Va > ${gas.vi} V`,
      f(frac * 0.3 * 100, 2),
      '% of Ia',
      frac < 1e-6 ? 'Negligible: a good vacuum' : undefined,
      frac > 1e-4,
    );
  }
  // ---------- run model for the curve tracer ----------
  let run: Physics['run'], iv: Physics['iv'];
  if (!gasTube) {
    const roles = grids === 0 ? ['A', 'K'] : grids === 1 ? ['A', 'G1', 'K'] : ['A', 'G2', 'G1', 'K'];
    run = {
      roles,
      at: v => {
        const get = (r: string) => v[roles.indexOf(r)] ?? 0,
          k = get('K'),
          o = ev(get('A') - k, get('G1') - k, get('G2') - k);
        return roles.map(r => (r === 'A' ? o.ia : r === 'G1' ? o.ig1 : r === 'G2' ? o.ig2 : -(o.ia + o.ig1 + o.ig2)));
      },
    };
    if (!grids) iv = va => ev(va, 0, 0).ia;
  }
  // ---------- operating point ----------
  const gap = (ra - rk) * 100;
  let pa = 0,
    Ia = 0,
    summary: Record<string, string> = {},
    gmv = 0,
    rpv = Infinity,
    ss: SS | undefined,
    TgOut = 500;
  if (!gasTube && !cold) {
    const o = ev(design.va, design.vg, design.vg2),
      h = 0.02;
    Ia = o.ia;
    pa = design.va * o.ia + (grids > 1 ? design.vg2 * o.ig2 : 0);
    S(
      'Plate current at the operating point',
      grids
        ? `Ik = G (Vg ${grids > 1 ? '+ Vg2/μ₁₂ + Va/(μ₁₂μ₂)' : '+ Va/μ'} + Vcp)^3/2, Vcp ≈ ${cp} V, emission-limited at ${f(Isat * 1e3, 3)} mA`
        : `I = G (Va + Vcp)^3/2`,
      f(o.ia * 1e3, 3),
      'mA',
      `At Va ${design.va} V${grids ? `, Vg ${design.vg} V` : ''}${grids > 1 ? `, Vg2 ${design.vg2} V (screen takes ${f(o.ig2 * 1e3, 3)} mA)` : ''}`,
    );
    const load = (o.ia + o.ig1 + o.ig2) / Ak / 1e4;
    S(
      'Cathode loading',
      `J = Ik / A, safe continuous about ${C.load} A/cm² for this cathode`,
      f(load, 3),
      'A/cm²',
      `${f(Isat > 0 ? ((o.ia + o.ig2) / Isat) * 100 : 0, 2)}% of saturated emission`,
      load > C.load,
    );
    if (load > C.load)
      warn.push(
        `Cathode loading ${f(load, 2)} A/cm² is past the safe ${C.load} A/cm² for ${C.name.toLowerCase()}. Make the cathode bigger or run less current.`,
      );
    if (grids) {
      const gm = (ev(design.va, design.vg + h, design.vg2).ia - ev(design.va, design.vg - h, design.vg2).ia) / (2 * h),
        dv = Math.max(0.5, design.va * 0.01),
        gp = (ev(design.va + dv, design.vg, design.vg2).ia - ev(design.va - dv, design.vg, design.vg2).ia) / (2 * dv),
        rp = gp > 0 ? 1 / gp : Infinity;
      gmv = gm;
      rpv = rp;
      S('Transconductance gm', '∂Ia/∂Vg at the operating point', f(gm * 1e3, 3), 'mA/V');
      S('Plate resistance rp', '∂Va/∂Ia', isFinite(rp) ? f(rp / 1e3, 3) : '∞', 'kΩ');
      S('μ measured on the curves', 'μ = gm rp', isFinite(rp) ? f(gm * rp, 3) : '∞', '');
      const ik = o.ia + o.ig2,
        req =
          grids === 1
            ? 2.5 / Math.max(gm, 1e-9)
            : (o.ia / Math.max(ik, 1e-12)) * (2.5 / Math.max(gm, 1e-9) + (20 * o.ig2) / Math.max(gm, 1e-9) ** 2);
      S(
        'Equivalent noise resistance',
        grids === 1
          ? 'Req ≈ 2.5 / gm (shot noise)'
          : 'Req ≈ (Ia/Ik)(2.5/gm + 20 Ig2/gm²): partition noise makes pentodes noisier',
        f(req / 1e3, 3),
        'kΩ',
      );
      summary = { μ: f(mu1, 3) + '', gm: f(gm * 1e3, 3) + ' mA/V', rp: isFinite(rp) ? f(rp / 1e3, 3) + ' kΩ' : '∞' };
    }
    // capacitances
    const cc = (a: number, b: number) =>
        design.layout === 'cyl' && !direct
          ? (2 * Math.PI * E0 * L) / Math.log(b / a)
          : (E0 * (design.layout === 'cyl' ? 2 * Math.PI * a * L : 2 * design.kw * mm * L)) / (b - a),
      st = 0.4e-12;
    if (grids) {
      const cgk = cc(rk, r1) * (1 - 0.3 * (1 - sig1)) + st,
        cga = (grids > 1 ? cc(r1, r2) / (mu2 * 20) : cc(r1, ra) * 0.8) + (grids > 1 ? 0.005e-12 : st),
        cak = cc(rk, ra) / Math.max(mu1, 1) + st * 0.5;
      S(
        'Capacitances',
        `C = 2π ε₀ l / ln(r₂/r₁) between electrodes, screened by the grids, plus about 0.4 pF of stem`,
        `Cgk ${f(cgk * 1e12, 2)} pF, Cga ${f(cga * 1e12, 2)} pF, Cak ${f(cak * 1e12, 2)} pF`,
        '',
        grids > 1 ? 'The screen grid cuts Cga by about a thousand: the reason tetrodes were invented' : undefined,
      );
      const ve = Math.max(1, design.vg + cp + (grids > 1 ? design.vg2 / mu1 : design.va / mu1)),
        tau = (3 * dk1) / electronVelocity(ve),
        fmax = 1 / (10 * tau),
        tau2 =
          (2 * ((grids > 1 ? r2 : ra) - r1)) /
          (electronVelocity(ve) + electronVelocity(grids > 1 ? design.vg2 : design.va));
      ss = { gm: gmv, rp: rpv, cgk, cga, cak, tau, tau2 };
      S(
        'Transit time, cathode to grid',
        `τ = 3 d / v, v = √(2eV/m) at the grid's equivalent ${f(ve, 3)} V`,
        f(tau * 1e9, 3),
        'ns',
        `Useful to about ${fmax > 1e9 ? f(fmax / 1e9, 3) + ' GHz' : f(fmax / 1e6, 3) + ' MHz'} before input loading sets in`,
      );
    } else {
      const cak = cc(rk, ra) + 0.4e-12;
      S('Capacitance', 'C = 2π ε₀ l / ln(ra/rk)', f(cak * 1e12, 2), 'pF');
      summary = { Perveance: f(G0 * 1e6, 3) + ' µA/V^1.5', 'At Va': f(o.ia * 1e3, 3) + ' mA' };
    }
  }
  // ---------- gas-filled tubes ----------
  let glow = '';
  const gamma = cold ? C.gamma! : 0.05;
  if (gasTube) {
    const pd = press * gap,
      vb = paschen(design.gas, pd, gamma),
      mn = paschenMin(design.gas, gamma);
    glow = gas.glow;
    if (design.gas === 'vac') warn.push('A gas tube needs a gas fill: pick neon, argon, mercury or another gas.');
    S(
      'Paschen breakdown',
      `Vb = B pd / [ln(A pd) − ln ln(1 + 1/γ)], A = ${gas.A}, B = ${gas.B}, γ = ${gamma}`,
      isFinite(vb) ? f(vb, 3) : 'no breakdown',
      isFinite(vb) ? 'V' : '',
      `pd = ${f(pd, 3)} torr·cm; the lowest possible is ${f(mn.v, 3)} V at ${f(mn.pd, 3)} torr·cm`,
    );
    if (design.kind === 'regulator' || design.kind === 'glow') {
      const vm = 0.72 * Math.min(vb, mn.v * 1.3) + 2;
      S(
        'Maintaining voltage',
        'About 0.72 × breakdown once the glow forms (normal cathode fall), estimate',
        f(vm, 3),
        'V',
        'Measure a real tube: cathode surface and gas purity move this',
      );
      S(
        'Glow current range',
        `Normal glow covers the cathode at about j ≈ ${design.gas.startsWith('ne') ? 0.1 : 0.2} mA/cm² × (p/torr)²`,
        `${f(Ak * 1e4 * 0.02 * Math.max(press, 1) ** 2, 2)} to ${f(Ak * 1e4 * 0.15 * Math.max(press, 1) ** 2, 2)}`,
        'mA',
        'Below: flickers out. Above: abnormal glow, then an arc',
        false,
      );
      const imx = (Ak * 1e4 * 0.15 * Math.max(press, 1) ** 2) / 1e3,
        rg = Math.max(1, (Math.min(vb, mn.v * 1.3) * 1.4 - vm) / Math.max(imx, 1e-6));
      iv = v => (v < vb ? 1e-9 * v : Math.max(0, (v - vm) / rg));
      summary = { Strikes: isFinite(vb) ? f(vb, 3) + ' V' : '—', Runs: f(vm, 3) + ' V', Glow: gas.name };
    } else {
      const arc = gas.vi + 3,
        piv = paschen(design.gas, pd, 0.02);
      S('Arc drop', `≈ ionisation potential + 3 V = ${gas.vi} + 3`, f(arc, 3), 'V', 'Nearly the same at any current');
      S(
        'Peak inverse voltage before arc-back',
        'Paschen with a cold anode, γ ≈ 0.02',
        isFinite(piv) ? f(piv, 3) : '> 10 kV',
        isFinite(piv) ? 'V' : '',
      );
      if (design.gas === 'hg')
        good.push(
          `Mercury pressure follows the coldest point: at ${design.hgT} °C it is ${hgTorr(design.hgT).toExponential(1)} torr. Warm the tube before HV, or it arcs back.`,
        );
      S(
        'Deionisation time',
        `Typical for ${gas.name.toLowerCase()}`,
        gas.deion,
        'µs',
        'How long before the grid regains control after the plate current stops: sets the fastest switching',
      );
      if (design.kind === 'thyratron') {
        const vc = -(design.va - arc) / Math.max(mu1, 1);
        S(
          'Critical grid voltage',
          `Vg ≈ −(Va − arc) / μ = −(${design.va} − ${f(arc, 3)}) / ${f(mu1, 3)}`,
          f(vc, 3),
          'V',
          'Above this the tube fires; then the grid loses control until the plate current stops',
        );
        summary = { Fires: `Vg > ${f(vc, 3)} V`, Arc: f(arc, 3) + ' V', Recovers: gas.deion + ' µs' };
      } else
        summary = { Arc: f(arc, 3) + ' V', 'Holds off': isFinite(piv) ? f(piv, 3) + ' V' : '> 10 kV', Fill: gas.name };
      if (C.cold) warn.push('A hot-cathode gas tube needs a heated cathode.');
      const ik = design.ia / 1e3;
      pa = arc * ik;
      if (!cold && ik > Isat * 0.8)
        warn.push(
          `${design.ia} mA asks for more than the cathode can emit (${f(Isat * 1e3, 3)} mA). Positive-ion bombardment will strip it.`,
        );
      iv = v => (v < arc ? 1e-7 * v : (v - arc) / 2);
    }
    if (design.gas === 'vac') glow = '';
  }
  // ---------- heat: anode, envelope ----------
  const Tb0 = T0 + 30;
  let Ta = 300;
  const pmax = An.wcm2 ? An.wcm2 * Aa * 1e4 : An.eps * SIG * Aa * (An.T ** 4 - Tb0 ** 4);
  if (!cold || gasTube) {
    Ta = An.wcm2
      ? An.T * Math.min(1, pa / Math.max(pmax, 1e-6)) + 300 * (1 - Math.min(1, pa / Math.max(pmax, 1e-6)))
      : Math.pow(Math.max(0, pa / (An.eps * SIG * Aa)) + Tb0 ** 4, 0.25);
    S(
      'Plate dissipation limit',
      An.wcm2 ? `${An.wcm2} W/cm² × outside area` : `P = ε σ A (Tmax⁴ − Tbulb⁴), ε = ${An.eps}, Tmax ≈ ${An.T} K`,
      f(pmax, 3),
      'W',
      `Plate area ${f(Aa * 1e4, 3)} cm²${design.fins > 1 ? `, ${design.fins}× with wings or fins` : ''}`,
    );
    if (pa > 0)
      S(
        'Plate temperature now',
        'Solve P = ε σ A (T⁴ − Tbulb⁴)',
        f(Ta, 4),
        'K',
        Ta > 900 ? 'Glowing red' : undefined,
        pa > pmax,
      );
    if (pa > pmax)
      warn.push(
        `The plate dissipates ${f(pa, 3)} W but can shed only ${f(pmax, 3)} W: it will overheat and release gas. Use a bigger, blacker plate, or less current.`,
      );
  }
  const Ab = Math.PI * design.bulbD * mm * design.bulbL * mm + 2 * Math.PI * ((design.bulbD * mm) / 2) ** 2,
    Pt = Ph + pa,
    hconv = 10;
  let lo = T0 - 5,
    hi = 1500;
  for (let i = 0; i < 50; i++) {
    const t = (lo + hi) / 2;
    if (Ab * (hconv * (t - T0) + Gl.eps * SIG * (t ** 4 - T0 ** 4)) < Pt) lo = t;
    else hi = t;
  }
  const Tb = (lo + hi) / 2;
  S(
    'Envelope temperature',
    `P = A (h ΔT + ε σ (T⁴ − T₀⁴)), h ≈ 10 W/m²K still air, ${f(Pt, 3)} W total`,
    f(Tb - 273, 3),
    '°C',
    `${Gl.name}: keep below about ${Gl.tmax} °C`,
    Tb - 273 > Gl.tmax,
  );
  if (Tb - 273 > Gl.tmax)
    warn.push(
      `The envelope reaches ${f(Tb - 273, 3)} °C, past about ${Gl.tmax} °C for ${Gl.name.toLowerCase()}. Use harder glass, a bigger bulb or forced air.`,
    );
  if (!['steel', 'alumina'].includes(design.glass) && design.shape !== 'metal' && design.shape !== 'ceramic') {
    const r = (design.bulbD * mm) / 2,
      t = design.wall * mm,
      hoop = (101325 * r) / t / 1e6;
    S(
      'Wall stress from the atmosphere',
      `σ = p r / t = 101 kPa × ${f(r * 1e3, 3)} mm / ${design.wall} mm (hoop stress)`,
      f(hoop, 3),
      'MPa',
      `Safe long-term stress for annealed glass ≈ ${Gl.allow} MPa: safety factor ${f(Gl.allow / hoop, 2)}`,
      hoop > Gl.allow / 2,
    );
    if (hoop > Gl.allow / 2)
      warn.push(
        `The wall is thin for this diameter: safety factor ${f(Gl.allow / hoop, 2)} against the atmosphere. Thicken it to at least ${f(((101325 * r * 2) / (Gl.allow * 1e6)) * 1e3, 2)} mm.`,
      );
    if (design.wall > 2.5 && design.bulbD < 60)
      warn.push('A very thick wall on a small bulb is hard to work and slow to anneal.');
    S(
      'Cold-splash tolerance',
      'Typical sudden temperature drop the glass survives',
      Gl.shock,
      'K',
      'A drop of water on a hot bulb is a classic way to crack it',
    );
    const ok =
        Ld.special === 'any' ||
        (Ld.special === 'quartz' ? design.glass === 'quartz' : Math.abs(Ld.cte - Gl.cte) <= 1.0),
      strain = !ok && !Ld.special && Math.abs(Ld.cte - Gl.cte) <= 1.6;
    S(
      'Lead-in seal',
      `Expansion: glass ${Gl.cte}, ${Ld.name} ${Ld.cte} × 10⁻⁶ /K`,
      ok ? 'matched' : strain ? 'strained' : 'mismatched',
      '',
      Ld.note,
      !ok,
    );
    if (!ok)
      warn.push(
        Ld.special === 'quartz'
          ? 'Molybdenum foil seals belong in quartz.'
          : strain
            ? `${Ld.name} and ${Gl.name.toLowerCase()} differ a little in expansion. The seal will be strained: anneal it carefully.`
            : `${Ld.name} won't seal to ${Gl.name.toLowerCase()}: the expansions differ by ${f(Math.abs(Ld.cte - Gl.cte), 2)} × 10⁻⁶ /K and it will crack as it cools.`,
      );
  }
  if (design.va >= 5000) {
    const Z =
        An.el?.z ??
        ({ ni: 28, cni: 28, alfe: 26, graphite: 6, mo: 42, ta: 73, cuair: 29, cuwater: 29 } as Record<string, number>)[
          design.anode
        ] ??
        28,
      eta = 1.1e-9 * Z * design.va,
      kev = design.va / 1000,
      Px = eta * design.va * Ia;
    S(
      'X-rays made at the plate',
      `η = 1.1 × 10⁻⁹ · Z · Va (Kramers), Z = ${Z}`,
      f(Px, 3),
      'W',
      `${f(eta * 100, 2)} % of the beam power, photons up to ${f(kev, 3)} keV. ${kev < 10 ? 'Too soft to get through the envelope.' : Gl.xray >= 4 ? 'This envelope absorbs much of it, but not all.' : 'Ordinary glass lets the harder part through.'}`,
      kev >= 10,
    );
    if (kev >= 10)
      warn.push(
        `X-ray hazard: at ${f(kev, 3)} kV the plate gives off about ${f(Px, 2)} W of X-rays with energies up to ${f(kev, 3)} keV, and above roughly 15 kV they get through glass. Keep a running tube inside continuous lead or steel shielding, stay back, and check with an X-ray survey meter. This estimate does not make anything safe.`,
      );
  }
  // ---------- grids heating and emitting ----------
  if (grids && !cold) {
    const gw = gridOf(design.g1.wire),
      Tg = (TgOut = Math.pow((sig1 * 0.6 * Ph) / (0.3 * SIG * 2 * Math.PI * r1 * L) + 300 ** 4, 0.25)),
      Wg = C.ba && !['aumo', 'ptmo'].includes(design.g1.wire) ? 2.5 : gw.W,
      Jg = 120e4 * Tg * Tg * Math.exp(-Wg / (KB * Tg)) * 2 * Math.PI * r1 * L * sig1;
    S(
      'Control grid temperature',
      'Heated by the cathode it faces, estimate',
      f(Tg, 3),
      'K',
      `${gw.name}${Wg < gw.W ? ': barium from the cathode lowers its work function' : ''}`,
      Tg > gw.T,
    );
    S(
      'Grid emission',
      `J = A T² e^(−W/kT), W ≈ ${Wg} eV`,
      Jg < 1e-12 ? 'none' : f(Jg * 1e6, 2),
      Jg < 1e-12 ? '' : 'µA',
      'Flows the wrong way and can make the bias run away',
      Jg > 1e-6,
    );
    if (Jg > 1e-6)
      warn.push(
        `The control grid emits about ${f(Jg * 1e6, 2)} µA. Gold- or platinum-plated grid wire, a cooler cathode or more spacing stops it.`,
      );
  }
  // ---------- elements: what each one is, and whether it can work here ----------
  const facts = (elem: El | undefined, role: string, t: number, what = role.toLowerCase()) => {
    if (!elem) return;
    S(
      `${role}: ${elem.n}`,
      `Z = ${elem.z}, ${elem.m} u, ${elem.d ?? '?'} g/cm³, melts at ${elem.mp ? Math.round(elem.mp) + ' K' : 'unknown'}, boils at ${elem.bp ? Math.round(elem.bp) + ' K' : 'unknown'}${elem.W != null ? `, work function ${elem.W} eV` : ''}${elem.rho != null ? `, ${elem.rho} nΩ·m` : ''}`,
      Math.round(t),
      'K',
      'Its temperature in this tube',
      trouble(elem, t, what).length > 0,
    );
    for (const x of trouble(elem, t, what)) warn.push(`${role}: ${x}`);
  };
  facts(C.el, 'Cathode', T);
  facts(An.el, 'Plate', Ta);
  if (grids) facts(gridOf(design.g1.wire).el, 'Control grid', TgOut, 'grid');
  if (grids > 1) facts(gridOf(design.g2.wire).el, 'Screen grid', TgOut * 0.85, 'grid');
  facts(Ld.el, 'Lead-in', Tb, 'lead-in');
  facts(Gl.el, 'Envelope', Tb, 'envelope');
  if (gas.el) {
    S(
      `Fill: ${gas.el.n}`,
      `Ionises at ${gas.vi} eV; ${(gas as any).est ? (gas as any).note : 'measured Paschen constants'}`,
      press.toExponential(2),
      'torr',
    );
    for (const x of trouble(gas.el, 300, 'fill').filter(x => !/gas at room/.test(x))) warn.push(`Fill: ${x}`);
  }
  if (C.el && !C.cold) {
    const best = maxRun(C.el),
      j = emission(C.el, best);
    S(
      'Best this element can do as a cathode',
      `Emission at the hottest it can run for 1000 hours (${Math.round(best)} K): J = 60 T² e^(−W/kT)`,
      j > 1e-6 ? f(j, 3) : '< 10⁻⁶',
      'A/cm²',
      j < 0.01 ? 'Too little to be a useful cathode' : j > 0.5 ? 'A strong emitter' : 'Usable',
    );
  }
  // ---------- pins ----------
  const need = (direct ? 2 : 3) + grids - (design.kind === 'pentode' ? 1 : 0) + 1 - (design.cap ? 1 : 0),
    have = BASE[design.base] ?? 9;
  S(
    'Pins needed',
    `heater 2${direct ? ' (filament is the cathode)' : ', cathode 1'}, ${grids} grid${grids === 1 ? '' : 's'}${design.kind === 'pentode' ? ' (suppressor joined to the cathode)' : ''}, plate 1${design.cap ? ' on the top cap' : ''}`,
    need,
    '',
    `${design.base} has ${have}`,
    need > have,
  );
  if (need > have)
    warn.push(
      `${design.base} has ${have} pins but this tube needs ${need}. Pick a bigger base or put the plate on a top cap.`,
    );
  if (!warn.length) good.push('Nothing is out of range.');
  return { ss, steps, warn, good, run, iv, geo, T, Ta, Tb, gasTube, glow, pmax, summary };
}

export { fmtHz as hz };
