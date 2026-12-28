// TEST FIXTURE ONLY. The test suites need every part value filled in, and real parts' data isn't something the tests can measure.
// These are the textbook-typical numbers the simulator used to assume before it refused to assume anything; they exist so the
// suites exercise the same circuits as before. Every entry is marked as a test fixture, never as measured or datasheet data.
// Never ship this to users: the app itself has no fallback values.
import { TEMPLATES } from '../src/shared/templates';
import { KIND, parseVal } from '../src/shared/circuit';
import { DEFS, type Library } from '../src/shared/partdata';
import { xfmrOf, ptxOf, lampOf } from '../src/shared/sim/values';
import { writeFileSync } from 'fs';

const SRC = 'TEST FIXTURE: textbook-typical, not measured';
const GM: Record<string, number> = {
  '12AX7': 1.6,
  '12AU7': 2.2,
  '12AT7': 5.5,
  '12AY7': 1.75,
  '12BH7': 3.1,
  EL84: 11.3,
  '6V6': 4.1,
  '6L6': 6,
  EL34: 11,
  '6SN7': 2.6,
  '6SL7': 1.6,
  '6AU6': 5.2,
  '6BA6': 4.4,
  '6BE6': 0.45,
  '6AQ5': 4.1,
  '6K6': 2.3,
  '6F6': 2.5,
  '6SJ7': 1.65,
  '6C4': 2.2,
  '6J5': 2.6,
  '300B': 5.5,
  '2A3': 5.25,
};
const MERC = /^(866|872|83$|82$|816|8008)/;
const NEON =
  '585.2:0.07, 588.2:0.04, 594.5:0.06, 603:0.03, 607.4:0.05, 609.6:0.06, 614.3:0.08, 616.4:0.04, 621.7:0.04, 626.6:0.06, 633.4:0.09, 638.3:0.07, 640.2:0.12, 650.7:0.07, 659.9:0.04, 667.8:0.03, 692.9:0.03, 703.2:0.02';
const HG = '253.7:0.62, 365:0.08, 404.7:0.05, 435.8:0.09, 546.1:0.1, 577:0.03, 579.1:0.03';
const LEDC: Record<string, number> = {
  red: 635,
  orange: 610,
  yellow: 590,
  green: 565,
  blue: 470,
  white: 560,
  ir: 940,
  uv: 395,
};
const PHOS: Record<string, string> = {
  P1: '525±40:1',
  P4: '460±40:0.45, 565±90:0.55',
  P7: '440±40:0.5, 560±80:0.5',
  P31: '530±50:1',
  P22: '450±50:0.3, 530±60:0.4, 626±5:0.3',
};
const ratedW = (v: string) => {
  const m = /(\d+)\s*\/\s*(\d+)\s*W|(\d+(?:\.\d+)?)\s*W\b/i.exec(v);
  return m ? (m[3] ? parseFloat(m[3]) : +m[1] / +m[2]) : NaN;
};

/** Every value the part could ask for, by its kind and marking. */
export function fixtureFor(kind: string, value: string): Record<string, number | string> {
  const u = value.toUpperCase().replace(/[\s-]/g, ''),
    v = parseVal(value),
    body = (a: number, rth: number) => ({ area: a, rth, emis: 0.9 }),
    amb = (a: number) => ({ area: a, emis: 0.9 });
  switch (kind) {
    case 'res': {
      const W = ratedW(value) > 0 ? ratedW(value) : 0.5;
      return {
        pmax: W,
        vmax: 350,
        tol: 5,
        ...(W <= 0.25
          ? body(0.6, 250)
          : W <= 0.5
            ? body(1.2, 160)
            : W <= 1
              ? body(2.5, 110)
              : W <= 2
                ? body(4.5, 80)
                : body(12, 30)),
      };
    }
    case 'pot':
      return { tap50: (100 * 9) / 99, pmax: 0.25, tol: 20, ...body(6, 60) };
    case 'cap':
      return { vmax: 400, tol: 20, ...body(1.5, 150) };
    case 'ecap': {
      const C = v > 0 ? v : 22e-6,
        R = Math.max(1e6, 1e2 / C);
      return { ileak: (100 / R) * 1e6, vleak: 100, esr: 1, vmax: 450, tol: 20, ...body(8, 40) };
    }
    case 'canecap':
      return { ileak: 100, vleak: 100, esr: 1, vmax: 450, tol: 20, ...body(30, 15) };
    case 'vcap':
      return { cmin: 0.03 * (v > 0 ? v : 365e-12) * 1e12, tol: 10, ...body(20, 50) };
    case 'xtal': {
      const f = (parseFloat(value) || 7) * (/khz/i.test(value) ? 1e3 : 1e6),
        cm = 10e-15;
      return { rm: 50, lm: (1 / ((2 * Math.PI * f) ** 2 * cm)) * 1e3, cm: cm * 1e15, c0: 5, ...body(1, 200) };
    }
    case 'ind': {
      const L = v > 0 ? v : 10;
      return {
        dcr: L >= 0.05 ? 40 * Math.sqrt(L) : L >= 1e-3 ? 2 : 0.2,
        stray: 9 * Math.sqrt(L / 5),
        tol: 10,
        ...(L < 0.05 ? body(4, 100) : body(60, 8)),
      };
    }
    case 'xfmr':
    case 'ppxfmr': {
      const pp = kind === 'ppxfmr',
        q = xfmrOf(value),
        zp = q.zp > 0 ? q.zp : 5000,
        zs = q.zs > 0 ? q.zs : 8,
        lp = zp / (2 * Math.PI * 30),
        P = isFinite(q.P) ? q.P : pp ? 20 : 5,
        idc = isFinite(q.idc) ? q.idc : 1.7 * Math.sqrt(P / zp),
        L0 = pp ? lp / 4 : lp,
        phis = (Math.SQRT2 * Math.sqrt(P * zp)) / (pp ? 2 : 1) / (2 * Math.PI * 25) + (pp ? 0 : L0 * idc);
      return {
        lp,
        llk: lp * (1 - 0.998 ** 2) * 1e3,
        rp: (pp ? 0.035 : 0.018) * zp,
        rs: 0.06 * zs,
        cp: pp ? 300 : 150,
        pmax: P,
        flow: 25,
        idc: idc * 1e3,
        hc: ((0.015 * phis) / L0) * 1e3,
        stray: 6,
        tol: 10,
        ...body(110, 6),
      };
    }
    case 'ptx': {
      const t = ptxOf(value),
        hv = isFinite(t.hv) ? t.hv : 350,
        rw = isFinite(t.hvI) ? (0.1 * hv) / t.hvI : 0.15 * hv,
        VA = hv * (isFinite(t.hvI) ? t.hvI : 0.1) * 1.4 + (isFinite(t.ht) ? t.ht : 6.3) * 2;
      return {
        rhv: 2 * rw,
        rht: 0.05,
        rpri: 0,
        vpri: 120,
        stray: ((2e-4 * 0.1 * VA) / 100) * 1e6,
        h3: 35,
        h5: 15,
        pcore: 0.05 * hv * 0.1,
        ...body(260, 3),
      };
    }
    case 'spk': {
      const Z = parseFloat(value) || 8;
      return { re: 0.8 * Z, le: 0.5, fs: 60, qms: 5, qes: 0.5, stray: 1, ...body(300, 4) };
    }
    case 'diode':
      return /4148|914/.test(u)
        ? { is: 2.52e-9, n: 1.752, rs: 0.568, tt: 20, piv: 100, ...body(0.3, 300) }
        : /540/.test(u)
          ? { is: 1.4e-8, n: 1.7, rs: 0.012, tt: 4000, piv: 1000, ...body(1, 50) }
          : {
              is: 7.03e-9,
              n: 1.81,
              rs: 0.042,
              tt: 4320,
              piv: /400[1-7]/.test(u) ? [50, 100, 200, 400, 600, 800, 1000][+u.slice(-1) - 1] : 1000,
              ...body(0.3, 100),
            };
    case 'selen':
      return { is: 1e-6, n: 4, rs: 10, piv: 160, ...body(25, 20) };
    case 'led': {
      const col = Object.keys(LEDC).find(k => new RegExp(k, 'i').test(value)) ?? 'red';
      return {
        is: 1e-20,
        n: 1.8,
        rs: 2,
        peak: LEDC[col],
        fwhm: col === 'white' ? 120 : 25,
        mcd: 100,
        imcd: 20,
        view: 30,
        imax: 30,
        ...body(0.2, 300),
      };
    }
    case 'lamp': {
      const L = lampOf(value);
      return { ...(L.known ? {} : { vr: 6.3, ir: 0.15 }), ctemp: 2700, gt: 90, guv: 320, gir: 2.6, ...body(1, 150) };
    }
    case 'neon':
      return { roff: 1, vs: 90, vm: 60, rd: 1, iext: 100, lm: 50, ilm: 0.5, lines: NEON, imax: 2, ...body(0.5, 200) };
    case 'relay': {
      const V = parseFloat(value) || 12,
        R = (V * V) / 0.4;
      return {
        rins: 1000,
        rcoil: R,
        ipull: ((0.7 * V) / R) * 1e3,
        idrop: ((0.4 * 0.7 * V) / R) * 1e3,
        rcon: 50,
        ...body(6, 50),
      };
    }
    case 'sw':
    case 'hgsw':
      return { rcon: 10, rins: 1000, ...amb(2) };
    case 'fuse':
      return { rcold: 0.05, ...body(1, 50) };
    case 'meter': {
      const m = /([\d.]+)\s*(µ|u|m)?\s*(A|V)/i.exec(value.replace(/^0\s*-\s*/, '')),
        f = m ? parseFloat(m[1]) * (m[2] === 'm' ? 1e-3 : m[2] ? 1e-6 : 1) : 1e-3,
        volt = m?.[3].toUpperCase() === 'V';
      return { rm: volt ? f * 1000 : Math.max(0.01, 0.1 / f), ...amb(20) };
    }
    case 'dc':
      return { rsrc: 0.5, ...amb(50) };
    case 'bias':
      return { rsrc: 1000, ...amb(5) };
    case 'sig':
      return { rsrc: 50, ...amb(5) };
    case 'jack':
      return { rsrc: 1e4, rload: /phone/i.test(value) ? 2000 : 1e5, ...amb(3) };
    case 'crt': {
      const ph = /P(\d+)\s*$/i.exec(value)?.[0].toUpperCase() ?? 'P4',
        tv = (parseFloat(value) || 5) >= 10;
      return {
        va: tv ? (/P22/.test(ph) ? 25 : 15) : 2.5,
        ib: tv ? 300 : 50,
        peff: 6,
        lines: PHOS[ph] ?? PHOS.P4,
        face: 10,
        mu: 125,
        rho: 3,
        zsc: 13,
        ...body(tv ? 1500 : 300, tv ? 2 : 6),
      };
    }
    case 'triode':
    case 'pentode':
    case 'tdiode': {
      const gm = GM[u] ?? (kind === 'pentode' ? 8 : 2),
        big = /^(211|845|833|813)/.test(u),
        mid = /^(6L6|EL34|6CA7|KT|6550|5881|6V6|7027|5AR4|GZ34|5U4|5Y3|6SN7|6SL7|6SJ7|6SK7)/.test(u);
      return {
        ...(kind === 'triode'
          ? { cgk: 1.6, cgp: 1.7, cpk: 0.6 }
          : kind === 'pentode'
            ? { cin: 8, cout: 5, cgp: 0.1 }
            : {}),
        ig1: 1,
        vh: 6.3,
        ih: 0.3,
        req: 2.5 / (gm * 1e-3),
        fc: 1000,
        chg: 0.05,
        rhk: 100,
        tol: 20,
        apl: big ? 30 : mid ? 10 : 3,
        epl: 0.85,
        tk: 1050,
        ak: 0.39,
        ek: 0.5,
        kvis: 15,
        bulbd: big ? 52 : mid ? 30 : 22,
        bulbh: big ? 110 : mid ? 70 : 45,
        rbulb: big ? 3 : mid ? 6 : 12,
        eg: 0.9,
        gt: 90,
        guv: 320,
        gir: 2.6,
        gthick: 1,
        mu: 25,
        rho: 2.5,
        zpl: 28,
        ...(MERC.test(u) ? { hgeff: 30, lines: HG } : {}),
      };
    }
    case 'env':
      return { tamb: 23, hgnd: 20, wdia: 0.65 };
    default:
      return {};
  }
}

/** The fixture library: every template part's own entry, plus a whole-kind entry ("kind|*") for parts the tests add. */
export function fixtureLib(): Library {
  const lib: Library = {},
    put = (key: string, kind: string, value: string) => {
      const f = fixtureFor(kind, value),
        keys = new Set((DEFS[kind] ?? []).map(d => d.key));
      const e: Library[string] = {};
      for (const [k, v] of Object.entries(f)) if (keys.has(k)) e[k] = { v, src: SRC };
      if (Object.keys(e).length) lib[key] = e;
    };
  for (const [k, d] of Object.entries(KIND)) put(`${k}|*`, k, (d as { val: string }).val);
  for (const t of TEMPLATES)
    for (const p of t.parts) put(`${p[1]}|${p[2].trim().toUpperCase().replace(/\s+/g, ' ')}`, p[1], p[2]);
  put('env|*', 'env', '');
  return lib;
}

if (process.argv[2]) {
  writeFileSync(process.argv[2], JSON.stringify(fixtureLib()));
  console.log(`Test part-data fixture: ${Object.keys(fixtureLib()).length} entries (test only, not measured).`);
}
