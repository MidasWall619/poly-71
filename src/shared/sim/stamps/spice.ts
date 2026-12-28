// SPICE elements in FurForm's solver: a deck (a maker's model, a reference circuit, a subcircuit) laid into the
// simulator as ordinary resistors, capacitors, inductors and sources, plus devices from spice/devices.ts.
import type { Deck, Elem } from '../../spice/deck';
import { readDeck, waveAt } from '../../spice/deck';
import { MYK } from '../../circuit';
import {
  Bjt,
  Controlled,
  CurrentSource,
  Jfet,
  Mos1,
  SpiceDiode,
  VSwitch,
  type Ctl,
  type Device,
} from '../../spice/devices';
import type { VoltageSource } from '../elements';
import type { PartStamp } from './context';

/** Conductance of an ideal voltage source in Norton form, as FurForm's own supplies use. */
const G_IDEAL = 1e6;
/** A 0 V source that another element reads the current of (a maker model's ammeter) is a 1 mOhm resistor, not 1 uOhm:
 *  the current read is G times a voltage, so at 1e6 a microvolt of Newton error read as an ampere, and a POLY source
 *  of that current (the LM13700's input offset, cubic in it) put out kiloamperes. At 1e3 the LM13700 model solves with
 *  no bias current, and the dense and sparse solvers agree to 6 digits where they differed by 0.3 %. The 1 mOhm drops
 *  1 mV per ampere it carries. */
const G_AMMETER = 1e3;

export interface DeckBuilt {
  /** solver node of each named node ("0" is -1) */
  node: Map<string, number>;
  /** each voltage source by name, for currents */
  vsrc: Map<string, VoltageSource>;
  /** each current source and switch by name */
  dev: Map<string, Device>;
  /** the deck's own named nodes (not those inside its subcircuits) and their solver nodes, kept in solving order */
  names: string[];
  at: number[];
  /** the DC value of each independent source, which ALTER changes */
  dcOf: Map<string, { dc: number }>;
}

/**
 * Lays a deck into the simulator. pin(name) gives the solver node for a node that is one of the part's pins (a
 * subcircuit's ports), or undefined for one of the deck's own nodes, which get new nodes.
 */
export function buildDeck(ctx: PartStamp, deck: Deck, pin: (name: string) => number | undefined): DeckBuilt {
  const { host, nn, res, cap, src, add, refNow } = ctx;
  const node = new Map<string, number>([['0', -1]]),
    N = (name: string) => {
      if (!node.has(name)) node.set(name, pin(name) ?? nn(name));
      return node.get(name)!;
    };
  const vsrc = new Map<string, VoltageSource>(),
    dev = new Map<string, Device>(),
    dcOf = new Map<string, { dc: number }>(),
    drive = (a: number, b: number, [mag, ph]: [number, number], g: number) => {
      const r = (ph * Math.PI) / 180;
      host.acDrive.push({ a, b, re: g * mag * Math.cos(r), im: g * mag * Math.sin(r) });
    },
    inductors = new Map<string, { a: number; b: number; l: number; e: Elem }>(),
    late: (() => void)[] = [];
  const label = (e: Elem) => `${refNow} ${e.name}`;
  const devices = host.devices;
  const readBy = new Set<string>();
  for (const e of deck.elems) {
    for (const c of e.expr?.ctl ?? []) if (c.k === 'i') readBy.add(c.src.toLowerCase());
    for (const c of e.ctl ?? []) readBy.add(c.toLowerCase());
  }
  for (const e of deck.elems) {
    const n = e.nodes.map(N);
    switch (e.type) {
      case 'r':
        res(n[0], n[1], e.value!, true);
        break;
      case 'c': {
        const c = cap(n[0], n[1], e.value!);
        // a chip model's switching delay (its "Clag"): a timing device, not a stored charge, so a variable step
        // doesn't judge its error; the edges it makes are judged where they land
        if (/(^|\.)clag$/i.test(e.name)) c.lag = true;
        break;
      }
      case 'l':
        inductors.set(e.name, { a: n[0], b: n[1], l: e.value!, e });
        break;
      case 'k':
        break; // after all the inductors are known
      case 'v': {
        const w = e.wave,
          st = { dc: e.dc ?? 0 },
          f = (t: number, isDc: boolean) => (isDc || !w ? st.dc : waveAt(w, t));
        const amm = !w && !e.dc && readBy.has(e.name.toLowerCase()) ? G_AMMETER : G_IDEAL;
        vsrc.set(e.name, src(n[0], n[1], amm, f, `DC ${st.dc}`));
        dcOf.set(e.name, st);
        if (e.ac) drive(n[0], n[1], e.ac, G_IDEAL);
        break;
      }
      case 'i': {
        const w = e.wave,
          st = { dc: e.dc ?? 0 },
          d = new CurrentSource(label(e), n[0], n[1], (t, isDc) => (isDc || !w ? st.dc : waveAt(w, t)));
        devices.push(d);
        dev.set(e.name, d);
        dcOf.set(e.name, st);
        // a SPICE current source drives current from + through itself to −: into the circuit at −
        if (e.ac) drive(n[1], n[0], e.ac, 1);
        break;
      }
      case 'd': {
        const p = e.model!.p,
          area = e.inst?.area ?? 1;
        let a = n[0];
        if ((p.rs ?? 0) > 0) {
          a = nn();
          res(n[0], a, p.rs / area, true);
        }
        devices.push(new SpiceDiode(label(e), a, n[1], p, area));
        break;
      }
      case 'q': {
        const p = e.model!.p,
          area = e.inst?.area ?? 1;
        const inner = (x: number, r: number | undefined) => {
          if (!r) return x;
          const y = nn();
          res(x, y, r / area, true);
          return y;
        };
        // RB as a fixed resistance (RBM and IRB, which vary it with current, are not modelled)
        devices.push(
          new Bjt(label(e), inner(n[0], p.rc), inner(n[1], p.rb), inner(n[2], p.re), p, e.model!.type === 'pnp', area),
        );
        break;
      }
      case 'm': {
        const p = e.model!.p;
        if ((p.level ?? 1) !== 1) throw new Error(`${e.name}: MOSFET level ${p.level} isn't modelled yet; level 1 is`);
        const inner = (x: number, r: number | undefined) => {
          if (!r) return x;
          const y = nn();
          res(x, y, r, true);
          return y;
        };
        devices.push(new Mos1(label(e), inner(n[0], p.rd), n[1], inner(n[2], p.rs), n[3], p, e.model!.type === 'pmos', e.inst ?? {}));
        break;
      }
      case 'j': {
        const p = e.model!.p,
          area = e.inst?.area ?? 1;
        const inner = (x: number, r: number | undefined) => {
          if (!r) return x;
          const y = nn();
          res(x, y, r / area, true);
          return y;
        };
        devices.push(new Jfet(label(e), inner(n[0], p.rd), n[1], inner(n[2], p.rs), p, e.model!.type === 'pjf', area));
        break;
      }
      case 's': {
        const p = e.model!.p,
          d = new VSwitch(
            label(e),
            n[0],
            n[1],
            n[2],
            n[3],
            { vt: p.vt ?? 0, vh: p.vh ?? 0, ron: p.ron ?? 1, roff: p.roff ?? 1e12 },
            !!e.on,
          );
        devices.push(d);
        dev.set(e.name, d);
        break;
      }
      case 'b':
      case 'e':
      case 'g':
      case 'f':
      case 'h':
      case 'w':
        late.push(() => controlled(e, n));
        break;
      default:
        throw new Error(`${e.name}: a "${e.type}" element isn't modelled`);
    }
  }
  // the controlled sources, once every voltage source they may read is in place
  function ctlOf(c: NonNullable<Elem['expr']>['ctl'][number]): Ctl {
    if (c.k === 't') return { k: 't' };
    if (c.k === 'v') return { k: 'v', a: N(c.a), b: c.b ? N(c.b) : -1 };
    const s = vsrc.get(c.src);
    if (!s) throw new Error(`reads the current of ${c.src}, which isn't a voltage source here`);
    return { k: 'i', a: s.a, b: s.b, g: s.g, v: () => s.v };
  }
  function controlled(e: Elem, n: number[]) {
    let d: Device;
    if (e.expr) {
      const ctl = e.expr.ctl.map(ctlOf);
      d = new Controlled(label(e), n[0], n[1], ctl, e.expr.f, e.out!, G_IDEAL);
    } else if (e.type === 'e' || e.type === 'g') {
      const k = e.value!;
      d = new Controlled(
        label(e),
        n[0],
        n[1],
        [{ k: 'v', a: n[2], b: n[3] }],
        (v, dd) => {
          dd[0] = k;
          return k * v[0];
        },
        e.type === 'e' ? 'v' : 'i',
        G_IDEAL,
      );
    } else if (e.type === 'f' || e.type === 'h') {
      const k = e.value!,
        c = ctlOf({ k: 'i', src: e.ctl![0] });
      d = new Controlled(
        label(e),
        n[0],
        n[1],
        [c],
        (v, dd) => {
          dd[0] = k;
          return k * v[0];
        },
        e.type === 'h' ? 'v' : 'i',
        G_IDEAL,
      );
    } else {
      // W: a switch on a voltage source's current
      const s = vsrc.get(e.ctl![0]);
      if (!s) throw new Error(`${e.name} reads the current of ${e.ctl![0]}, which isn't a voltage source here`);
      const p = e.model!.p;
      d = new VSwitch(
        label(e),
        n[0],
        n[1],
        s.a,
        s.b,
        { vt: p.it ?? 0, vh: p.ih ?? 0, ron: p.ron ?? 1, roff: p.roff ?? 1e12 },
        !!e.on,
        { g: s.g, v: () => s.v },
      );
    }
    devices.push(d);
    dev.set(e.name, d);
  }
  for (const f of late) f();
  // inductors, with any coupling: coupled ones become one set of windings with their mutual inductances
  const groups: Set<string>[] = [],
    kOf = new Map<string, number>();
  for (const e of deck.elems)
    if (e.type === 'k') {
      const [l1, l2] = e.ctl!;
      if (!inductors.has(l1) || !inductors.has(l2)) throw new Error(`${e.name} couples an inductor that isn't here`);
      kOf.set(`${l1}|${l2}`, e.value!);
      kOf.set(`${l2}|${l1}`, e.value!);
      const g1 = groups.find(g => g.has(l1)),
        g2 = groups.find(g => g.has(l2));
      if (g1 && g2 && g1 !== g2) {
        for (const x of g2) g1.add(x);
        groups.splice(groups.indexOf(g2), 1);
      } else if (g1) g1.add(l2);
      else if (g2) g2.add(l1);
      else groups.push(new Set([l1, l2]));
    }
  const inGroup = new Set(groups.flatMap(g => [...g]));
  for (const [name, l] of inductors)
    if (!inGroup.has(name)) add(host.inductors, { a: l.a, b: l.b, l: l.l, i: 0, i2: 0 });
  for (const g of groups) {
    const names = [...g],
      Ls = names.map(x => inductors.get(x)!.l),
      m = names.length,
      L = names.map((a, p) => names.map((b, q) => (p === q ? Ls[p] : (kOf.get(`${a}|${b}`) ?? 0) * Math.sqrt(Ls[p] * Ls[q]))));
    add(host.windings, {
      w: names.map(x => [inductors.get(x)!.a, inductors.get(x)!.b] as [number, number]),
      Lw: Ls,
      kc: kOf.values().next().value ?? 0,
      G: invert(L, m),
      i: new Array(m).fill(0),
      i2: new Array(m).fill(0),
      ref: `${refNow} ${names.join(' ')}`,
    });
  }
  const own = [...node].filter(([n]) => n !== '0' && !n.includes('.')),
    names = own.map(([n]) => n),
    at = own.map(([, i]) => i);
  host.probes.push(at);
  return { node, vsrc, dev, dcOf, names, at };
}

/** Inverse of a small square matrix (Gauss-Jordan with pivoting). */
function invert(A: number[][], n: number): number[][] {
  const M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-300) throw new Error('coupled inductors with k = 1 can\'t be solved; use k below 1');
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c];
    for (let j = 0; j < 2 * n; j++) M[c][j] /= d;
    for (let r = 0; r < n; r++)
      if (r !== c) {
        const f = M[r][c];
        for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j];
      }
  }
  return M.map(r => r.slice(n));
}

/** Read decks, by text, so a part used many times reads its model once. */
const decks = new Map<string, Deck>();

/** Part kinds that act as 'spice': a SPICE deck laid in whole, its ports on the part's pins. */
export function stampSpice(ctx: PartStamp): void {
  const { p0, e, need, host } = ctx,
    my = MYK[p0.kind],
    sp = my?.spice;
  need(!!sp, 'has no SPICE model');
  let deck = decks.get(sp!.ports.length + sp!.text);
  if (!deck) {
    deck = readDeck(sp!.text, undefined, { title: !sp!.ports.length });
    decks.set(sp!.ports.length + sp!.text, deck);
  }
  for (const w of deck.warn) host.warn.push(`${ctx.refNow}: ${w}`);
  const pins = my!.pins,
    portPin = new Map(sp!.ports.map((n, i) => [n.toLowerCase(), pins[i]]));
  const built = buildDeck(ctx, deck, name => {
    const pin = portPin.get(name);
    return pin === undefined ? undefined : e(pin);
  });
  host.decks.set(p0.id, built);
  // readouts: the deck's own named nodes (not those inside its subcircuits) and its voltage sources' currents
  const { names, at } = built,
    srcs = [...built.vsrc].filter(([n]) => !n.includes('.'));
  host.meters.push({
    part: p0,
    f: x => {
      const o: Record<string, number> = {},
        X = (i: number) => (i < 0 ? 0 : x[i]);
      names.forEach((n, k) => (o[`v:${n}`] = X(at[k])));
      // SPICE's sign: current into the + node through the source to the − node
      for (const [n, s] of srcs) o[`i:${n}`] = s.g * (X(s.a) - X(s.b) - s.v);
      return o;
    },
  });
}
