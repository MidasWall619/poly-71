// What the room does to the tube, and what the tube does to the room: light, heat, vibration, radio, magnetism and gravity,
// for a tube sitting in an ordinary room or garage.
import { physics } from './tubephys';
import { type Step, type Design, BEAMWAVE } from './tubephys/design';
import { cathOf } from './tubephys/materials';
import { el, rhoAt, type El } from './elements';
const QE_ = 1.602e-19,
  ME = 9.109e-31,
  MU0 = 4e-7 * Math.PI,
  ETA0 = 376.7,
  C0 = 2.998e8;
/** The room around a tube: temperature, light, radio, vibration, magnetism and gravity. */
export interface Env {
  amb: number;
  lux: number;
  wl: number;
  vibG: number;
  vibF: number;
  rfE: number;
  rfF: number;
  rfTh: number;
  bUT: number;
  bTh: number;
  hum: number;
  g: number;
  orient: 'up' | 'side';
  dist: number;
  bw: number;
  rl: number;
}
/** Typical rooms to start from. */
export const ROOMS: Record<string, [string, Env]> = {
  room: [
    'Room',
    {
      amb: 21,
      lux: 300,
      wl: 560,
      vibG: 0.002,
      vibF: 30,
      rfE: 0.5,
      rfF: 1e6,
      rfTh: 90,
      bUT: 50,
      bTh: 60,
      hum: 2,
      g: 1,
      orient: 'up',
      dist: 1,
      bw: 20000,
      rl: 100000,
    },
  ],
  garage: [
    'Garage workshop',
    {
      amb: 8,
      lux: 600,
      wl: 560,
      vibG: 0.05,
      vibF: 120,
      rfE: 1,
      rfF: 1e6,
      rfTh: 90,
      bUT: 50,
      bTh: 60,
      hum: 30,
      g: 1,
      orient: 'up',
      dist: 1,
      bw: 20000,
      rl: 100000,
    },
  ],
  amp: [
    'On top of a speaker cabinet',
    {
      amb: 35,
      lux: 300,
      wl: 560,
      vibG: 0.5,
      vibF: 110,
      rfE: 0.5,
      rfF: 1e6,
      rfTh: 90,
      bUT: 50,
      bTh: 60,
      hum: 100,
      g: 1,
      orient: 'up',
      dist: 1,
      bw: 20000,
      rl: 100000,
    },
  ],
};
/** Plain-words notes on how big each room quantity usually is. */
export const SOURCES = {
  light: 'Room lighting is about 300 lux; a desk lamp up close is about 1000; a sunny window is about 50 000',
  rf: 'A medium-wave AM station a few kilometres away gives about 0.1 to 1 V/m; FM and TV about 0.1 V/m; a phone or Wi-Fi router at arm’s length up to a few V/m in short bursts',
  mag: 'Earth gives about 50 µT. A mains transformer or motor gives tens to hundreds of µT a few centimetres away, alternating at 50 or 60 Hz',
  vib: 'Footsteps on a wooden floor: about 0.002 to 0.01 g at 10 to 40 Hz. An air compressor or bench grinder: about 0.05 g at 50 to 150 Hz. A guitar speaker cabinet at stage volume: 0.5 g or more',
};
/** One way a tube reacts to its surroundings, worked out for a design. */
export interface Sense {
  name: string;
  key: string;
  rows: Step[];
  verdict: string;
  bad?: boolean;
  polar?: { pick: number[]; leak: number[] };
}
const sig3 = (x: number, p = 3) => +x.toPrecision(p),
  S = (rows: Step[]) => (what: string, eq: string, val: number | string, unit: string, note?: string, bad?: boolean) =>
    rows.push({ what, eq, val, unit, note, bad });
const electronSpeed = (V: number) => Math.sqrt((2 * QE_ * Math.max(V, 0.01)) / ME);
/** Plate current of a design at its operating point. */
function plateCurrentOf(design: Design) {
  const phys = physics(design);
  if (!phys.run) return NaN;
  const r = phys.run.roles;
  return phys.run.at(r.map(x => (x === 'A' ? design.va : x === 'G1' ? design.vg : x === 'G2' ? design.vg2 : 0)))[0];
}
/** How a tube design reacts to the room: light, heat, vibration, radio, magnetism, gravity. */
export function senses(design: Design, e: Env): Sense[] {
  if (BEAMWAVE.includes(design.kind) || ['regulator', 'glow', 'gasdiode', 'thyratron'].includes(design.kind)) return [];
  const out: Sense[] = [],
    base = { ...design, amb: e.amb },
    phys = physics(base),
    I0 = plateCurrentOf(base),
    rout = phys.ss ? 1 / (1 / phys.ss.rp + 1 / e.rl) : e.rl,
    C = cathOf(design.cath),
    mm = 1e-3,
    gap = phys.geo.ra - phys.geo.rk,
    out_mV = (di: number) => di * rout * 1e3;
  // ---------- light ----------
  {
    const rows: Step[] = [],
      s = S(rows),
      Eph = 1239.84 / e.wl,
      alk = !!C.el && ['Li', 'Na', 'K', 'Rb', 'Cs'].includes(C.el.s),
      W = C.ba && !C.el ? Math.max(C.W, 1.8) : C.W,
      opaque =
        design.glass === 'steel' ||
        design.glass === 'alumina' ||
        design.glass.startsWith('el:') ||
        design.shape === 'metal',
      cut =
        design.glass === 'quartz'
          ? 160
          : design.glass === 'boro' || design.glass === 'nonex' || design.glass === 'g7052'
            ? 280
            : 310,
      tr = opaque || e.wl < cut ? 0 : 0.9;
    const irr = (e.lux / 683 / Math.max(0.01, Math.exp(-0.5 * ((e.wl - 555) / 45) ** 2))) * 0.5,
      area = phys.geo.Ak * 0.5 * (1 - Math.min(0.9, design.g1.d / 1e3 / design.g1.pitch)),
      alkali = alk,
      qe = Eph > W ? Math.min(0.25, (alkali ? 0.05 : C.ba ? 1e-4 : 1e-3) * (Eph - W) ** 2) : 0,
      iph = (qe * tr * irr * area * QE_) / (Eph * QE_);
    s(
      'Photon energy',
      `E = hc/λ = 1240 / ${e.wl} nm`,
      sig3(Eph),
      'eV',
      `The cathode needs more than ${W} eV to free an electron (threshold ${sig3(1239.84 / W, 4)} nm)`,
    );
    s(
      'Light reaching the cathode',
      `${e.lux} lux ≈ ${sig3(irr)} W/m² at ${e.wl} nm; envelope passes ${opaque ? 'none (opaque)' : `${tr * 100}% (cuts off below about ${cut} nm)`}`,
      sig3(irr * tr * area * 1e6),
      'µW',
      'Half the cathode faces the light, minus the grid’s shadow',
    );
    s(
      'Photocurrent',
      `I = QE × photons × e, QE ≈ ${alkali ? '0.05' : C.ba ? '0.0001' : '0.001'} (E − W)² (Fowler)${C.ba && !C.el ? '; oxide coatings photoemit from about 1.8 eV' : ''}`,
      iph > 1e-9 ? sig3(iph * 1e9) : iph > 0 ? sig3(iph * 1e12) : 0,
      iph > 1e-9 ? 'nA' : 'pA',
      iph > 0
        ? `${sig3((iph / I0) * 1e6)} parts per million of the plate current`
        : 'None: the photons are too weak or can’t get in',
    );
    out.push({
      name: 'Light',
      key: 'light',
      rows,
      verdict:
        iph > I0 * 1e-4
          ? 'Light-sensitive: shade it or paint the bulb'
          : iph > 0
            ? `Lit, but the photocurrent is ${sig3((iph / I0) * 1e6)} ppm: harmless`
            : 'Blind to this light',
      bad: iph > I0 * 1e-4,
    });
  }
  // ---------- heat ----------
  {
    const rows: Step[] = [],
      s = S(rows),
      KBe = 8.617e-5,
      gm = phys.ss?.gm ?? 0,
      Js = (T: number) => C.A * 1e4 * T * T * Math.exp(-C.W / (KBe * T)) * phys.geo.Ak,
      // the space-charge potential minimum sits about (kT/e) ln(Isat/I) in front of the cathode, and moves as the cathode warms
      vm = (T: number) => KBe * T * Math.log(Math.max(1, Js(T) / Math.max(I0, 1e-12))),
      dI = (T: number) => gm * (vm(T) - vm(phys.T)),
      Ta1 = physics({ ...design, amb: e.amb + 10 }).T,
      Th = physics({ ...base, hv: design.hv * 1.05 }).T,
      tc = (dI(Ta1) / I0 / 10) * 100,
      hv = (dI(Th) / I0 / 5) * 100;
    s('Room temperature', 'Sets how fast the bulb and cathode shed heat', e.amb, '°C');
    s('Cathode temperature', 'Heat balance with the room in it', Math.round(phys.T), 'K');
    s('Bulb temperature', 'Convection and radiation to the room', sig3(phys.Tb - 273.15), '°C');
    s(
      'Potential minimum',
      'Vm ≈ (kT/e) ln(Isat / Ia): the space-charge cloud in front of the cathode',
      sig3(vm(phys.T)),
      'V',
      'A hotter cathode pushes it out and the plate current rises',
    );
    s(
      'Plate current drift with the room',
      `ΔIa/Ia per °C, from ${e.amb} to ${e.amb + 10} °C: the cathode warms ${sig3(Ta1 - phys.T, 2)} K`,
      sig3(tc),
      '%/°C',
    );
    s(
      'Plate current drift with heater voltage',
      `ΔIa = gm ΔVm for +5% heater voltage (cathode ${sig3(Th - phys.T, 3)} K hotter), per %`,
      sig3(hv),
      '%/%',
      Math.abs(hv) > 1.5
        ? 'Starved of emission: a weak mains or a tired transformer will show'
        : 'Normal for a space-charge-limited tube: a regulated heater supply removes it',
    );
    s(
      'Garage cold start',
      `At −5 °C the cathode reaches`,
      Math.round(physics({ ...design, amb: -5 }).T),
      'K',
      'Condensation on a cold bulb can track across the base pins: let it warm up first',
    );
    out.push({
      name: 'Heat',
      key: 'heat',
      rows,
      verdict: Math.abs(hv) > 1.5 ? 'Very sensitive to heater voltage' : `${sig3(hv, 2)}% per % of heater voltage`,
      bad: Math.abs(hv) > 1.5,
    });
  }
  // ---------- vibration ----------
  {
    const rows: Step[] = [],
      s = S(rows),
      L = design.len * mm,
      dr = 0.5e-3,
      E = 200e9,
      I = (Math.PI * dr ** 4) / 64,
      rA = (8900 * Math.PI * dr * dr) / 4,
      f1 = (22.37 / (2 * Math.PI)) * Math.sqrt((E * I) / (rA * L ** 4)),
      Q = 60,
      r = e.vibF / f1,
      H = 1 / Math.sqrt((1 - r * r) ** 2 + (r / Q) ** 2),
      a = e.vibG * 9.81,
      x = (a / (2 * Math.PI * f1) ** 2) * H;
    const step = 1e-6,
      i2 = plateCurrentOf({ ...base, g1: { ...design.g1, at: design.g1.at + step / mm } }),
      sens = (i2 - I0) / step,
      dI = Math.abs(sens * x),
      mv = out_mV(dI);
    s(
      'Grid structure resonance',
      `Side rods clamped by the micas: f = (22.4/2π) √(EI / ρA L⁴), nickel rods 0.5 mm, ${design.len} mm long`,
      sig3(f1),
      'Hz',
      'Real tubes also ring at the plate and cathode; a tap on the bulb finds them',
    );
    s('Grid movement', `x = a / ω₁² × resonance gain (Q ≈ ${Q}) for ${e.vibG} g at ${e.vibF} Hz`, sig3(x * 1e9), 'nm');
    s('Plate current change per micrometre', '∂Ia / ∂(grid spacing)', sig3(sens * 1e-6 * 1e6), 'µA/µm');
    s(
      'Microphonic output',
      `ΔV = ΔIa × (rp ∥ ${e.rl / 1000} kΩ load)`,
      sig3(mv * 1000),
      'µV',
      mv > 1 ? 'Audible: a ringing preamp tube. Isolate it, use a damper or a shorter structure' : undefined,
      mv > 1,
    );
    out.push({
      name: 'Vibration',
      key: 'vib',
      rows,
      verdict: mv > 1 ? `Microphonic: ${sig3(mv)} mV out` : `${sig3(mv * 1000)} µV of microphonics`,
      bad: mv > 1,
    });
  }
  // ---------- radio, both ways ----------
  {
    const rows: Step[] = [],
      s = S(rows),
      lead = (design.bulbL * 0.5 + 10) * mm,
      shield = (() => {
        const metal: El | undefined = design.glass.startsWith('el:')
          ? el(design.glass.slice(3))
          : design.glass === 'steel' || design.shape === 'metal'
            ? el('Fe')
            : undefined;
        if (!metal) return { db: 0, what: 'glass: no shielding' };
        const t = 0.5e-3,
          rho = rhoAt(metal, 300).v,
          mu = metal.s === 'Fe' ? 200 : 1,
          delta = Math.sqrt(rho / (Math.PI * e.rfF * MU0 * mu)),
          A = (8.686 * t) / delta,
          R = 168 - 10 * Math.log10((mu * e.rfF) / (1.724e-8 / rho));
        return {
          db: Math.max(0, A + R),
          what: `${metal.n} shell 0.5 mm: absorption ${sig3(A)} dB + reflection ${sig3(R)} dB`,
        };
      })();
    const sh = Math.pow(10, -shield.db / 20),
      vin = ((e.rfE * lead) / 2) * Math.sin((e.rfTh * Math.PI) / 180) * sh,
      h = 0.02,
      i1 = plateCurrentOf({ ...base, vg: design.vg + h }),
      i_1 = plateCurrentOf({ ...base, vg: design.vg - h }),
      d2 = (i1 - 2 * I0 + i_1) / (h * h),
      det = Math.abs(0.25 * d2 * vin * vin),
      demod = out_mV(det);
    s('Shielding', shield.what, sig3(shield.db), 'dB');
    s(
      'RF picked up on the grid',
      `V = E × ℓ/2 × sin θ, leads and electrodes ℓ = ${sig3(lead * 1e3)} mm, field ${e.rfE} V/m at ${e.rfTh}° to the tube`,
      sig3(vin * 1e3),
      'mV',
    );
    s(
      'Detected by the tube',
      `The curve bends, so RF is rectified: ΔIa = ¼ (∂²Ia/∂Vg²) V²`,
      sig3(det * 1e9),
      'nA',
      'This is how a hi-fi “receives” the local AM station',
    );
    s(
      'Heard at the plate',
      `ΔV = ΔIa × (rp ∥ load) — the station's audio, at ${sig3(e.rfF / 1e3)} kHz carrier`,
      sig3(demod * 1000),
      'µV',
      undefined,
      demod > 0.1,
    );
    const shot = Math.sqrt(2 * QE_ * Math.max(I0, 0) * e.bw),
      lam = C0 / Math.max(e.rfF, 1),
      Eleak = ((ETA0 * shot * lead) / (2 * lam * e.dist)) * sh;
    s(
      'Noise the tube radiates',
      `Shot noise √(2 e Ia B) = ${sig3(shot * 1e9)} nA in ${e.bw / 1000} kHz along the leads, as a short dipole: E = η₀ I ℓ / (2λ r) sin θ at ${e.dist} m`,
      sig3(Eleak * 1e9),
      'nV/m',
      'Strongest broadside to the tube, nothing straight off the ends',
    );
    const match = (phys.steps.find(x => /^(Heater|Filament)$/.test(x.what))?.val + '').match(/at ([\d.]+) A/),
      Ih = match ? +match[1] : 0,
      loopA = design.hlen * mm * 2e-3,
      Bh = (MU0 * Ih * loopA) / (2 * Math.PI * e.dist ** 3);
    s(
      'Hum field from the heater',
      `A ${Ih} A loop of about ${sig3(loopA * 1e6)} mm², at ${e.dist} m: B = μ₀ I A / 2π r³`,
      sig3(Bh * 1e12),
      'pT',
      'Twisted heater leads cancel most of it',
    );
    const pick = Array.from({ length: 73 }, (_, i) => Math.abs(Math.sin((i * 5 * Math.PI) / 180))),
      leak = pick.map(x => x);
    out.push({
      name: 'Radio',
      key: 'rf',
      rows,
      verdict: demod > 0.1 ? `Picks up radio: ${sig3(demod * 1000)} µV at the plate` : 'Quiet to radio',
      bad: demod > 0.1,
      polar: { pick, leak },
    });
  }
  // ---------- magnetism ----------
  {
    const rows: Step[] = [],
      s = S(rows),
      ra = phys.geo.ra,
      rk = phys.geo.rk,
      Va = design.va,
      Bc = Math.sqrt((8 * ME * Va) / QE_) / (ra * (1 - (rk / ra) ** 2)),
      B = e.bUT * 1e-6 * Math.sin((e.bTh * Math.PI) / 180),
      rc = (ME * electronSpeed(Va)) / (QE_ * Math.max(B, 1e-12)),
      defl = (gap * gap) / (2 * rc),
      dI = Math.min(1, (B / Bc) ** 2) * I0;
    const ihm = (phys.steps.find(x => /^(Heater|Filament)$/.test(x.what))?.val + '').match(/at ([\d.]+) A/),
      Ih = ihm ? +ihm[1] : 0,
      Bself = (MU0 * Ih) / (2 * Math.PI * Math.max(phys.geo.r1 || phys.geo.ra, 1e-4)),
      humAC = Math.min(1, (Bself / Bc) ** 2) * I0 * 2;
    s(
      'Field that cuts the tube off',
      `Hull: B = √(8 m Va / e) / [rₐ (1 − r꜀²/rₐ²)]`,
      sig3(Bc * 1e3),
      'mT',
      'Above this, electrons curl back before reaching the plate (the magnetron principle)',
    );
    s(
      'Bending in the room’s field',
      `${e.bUT} µT at ${e.bTh}°: the path bends by d²/2r, r = mv/eB`,
      sig3(defl * 1e9),
      'nm',
      `Across a ${sig3(gap * 1e3)} mm gap`,
    );
    s('Plate current change', 'ΔIa ≈ Ia (B/Bc)²', sig3((dI / I0) * 1e6), 'ppm');
    const hm = e.hum * 1e-6,
      hdI = Math.min(1, (hm / Bc) ** 2) * I0 * 2;
    s(
      'Mains hum from a transformer nearby',
      `${e.hum} µT alternating: the current wobbles at twice mains frequency`,
      sig3(out_mV(hdI) * 1000),
      'µV',
      'Point the tube axis along the field, or add a mu-metal can',
      out_mV(hdI) > 0.05,
    );
    s(
      'Hum from its own AC heater',
      `The heater’s field at the grid, B = μ₀ I / 2π r = ${sig3(Bself * 1e6)} µT`,
      sig3(out_mV(humAC) * 1000),
      'µV',
      C.direct
        ? 'Directly heated: the filament voltage also swings the grid bias; a hum-balance pot on the filament centre tap cancels that part'
        : 'Why sensitive preamps run their heaters on DC',
      out_mV(humAC) > 0.05,
    );
    out.push({
      name: 'Magnetic',
      key: 'mag',
      rows,
      verdict: out_mV(hdI) > 0.05 || out_mV(humAC) > 0.05 ? 'Picks up hum' : 'Ignores the room’s fields',
      bad: out_mV(hdI) > 0.05 || out_mV(humAC) > 0.05,
    });
  }
  // ---------- gravity ----------
  {
    const rows: Step[] = [],
      s = S(rows),
      gg = e.g * 9.81,
      Ee = (ME * gg) / QE_,
      Eworking = design.va / gap;
    s(
      'Gravity on the electrons',
      `m g / e = an electric field of`,
      Ee.toExponential(1),
      'V/m',
      `Against about ${sig3(Eworking)} V/m in the tube: ${sig3(Eworking / Ee, 2)} times weaker. Electrons don't notice`,
    );
    if (C.direct) {
      const elx = C.el ?? el('W')!,
        dia = design.hwire * 1e-6,
        L = Math.min(design.hlen, 60) * mm,
        w = (((elx.d ?? 19.3) * 1000 * Math.PI * dia * dia) / 4) * gg,
        Eh = 400e9 * Math.max(0.05, 1 - phys.T / ((elx.mp ?? 3600) * 1.05)),
        Iw = (Math.PI * dia ** 4) / 64,
        sag = (5 * w * L ** 4) / (384 * Eh * Iw);
      s(
        'Filament sag',
        `Hot wire as a beam: δ = 5 w L⁴ / 384 E I, stiffness falls as it nears melting`,
        sig3(sag * 1e3),
        'mm',
        e.orient === 'side'
          ? `Mounted on its side, against a ${sig3(gap * 1e3)} mm gap to the grid`
          : 'Mounted upright, the filament hangs along its length: no sag across the gap',
        e.orient === 'side' && sag > (phys.geo.r1 - phys.geo.rk || gap) * 0.3,
      );
      if (e.orient === 'side' && sag > (phys.geo.r1 - phys.geo.rk || gap) * 0.3)
        rows[rows.length - 1].note +=
          '. It will droop towards the grid and short: mount it upright, as 2A3 and 300B data sheets insist';
    }
    if (design.gas === 'hg')
      s(
        'Mercury',
        'The liquid mercury must pool at the base',
        e.orient === 'up' ? 'upright: fine' : 'on its side: mercury can bridge the electrodes',
        '',
        undefined,
        e.orient !== 'up',
      );
    out.push({
      name: 'Gravity',
      key: 'grav',
      rows,
      verdict: rows.some(r => r.bad) ? 'Mount it upright' : 'Gravity is no concern',
      bad: rows.some(r => r.bad),
    });
  }
  return out;
}
/** A polar diagram: pickup and leakage both follow sin θ about the tube's axis. */
export function polar(pick: number[], label = 'Radio pickup and noise leakage, around the tube') {
  const W = 300,
    H = 300,
    cx = W / 2,
    cy = H / 2 + 8,
    R = 110;
  const pt = (vals: number[]) =>
    'M' +
    vals
      .map((r, i) => {
        const a = ((i * 5 - 90) * Math.PI) / 180;
        return `${(cx + R * r * Math.cos(a)).toFixed(1)},${(cy + R * r * Math.sin(a)).toFixed(1)}`;
      })
      .join('L') +
    'Z';
  return `<svg viewBox="0 0 ${W} ${H}" class="polar" role="img" aria-label="${label}"><text x="10" y="16" class="lbl">${label}</text>${[0.25, 0.5, 0.75, 1].map(r => `<circle cx="${cx}" cy="${cy}" r="${R * r}" class="ring"/>`).join('')}<line x1="${cx}" x2="${cx}" y1="${cy - R - 8}" y2="${cy + R + 8}" class="axis"/><rect x="${cx - 7}" y="${cy - 22}" width="14" height="44" rx="6" class="tubeico"/><path d="${pt(pick)}" class="lobe"/><text x="${cx + 4}" y="${cy - R - 10}" class="lbl">tube axis</text><text x="${cx + R - 30}" y="${cy + 4}" class="lbl">broadside</text></svg>`;
}
