// Tube models from published SPICE libraries, worked out without a SPICE program.
// A library is read once into plain data (Flat). At run time a Flat model gives the current into each pin
// for any set of pin voltages, which is all a curve tracer, a load line or a circuit simulator needs.

// ---------- expressions ----------
export type Ex =
  | { k: 'n'; v: number }
  | { k: 'p'; n: string }
  | { k: 'v'; a: string; b: string }
  | { k: 'u'; o: string; x: Ex }
  | { k: 'b'; o: string; a: Ex; b: Ex }
  | { k: 'f'; n: string; a: Ex[] };
const SUFFIX: [RegExp, number][] = [
  [/^MEG/i, 1e6],
  [/^MIL/i, 25.4e-6],
  [/^T/i, 1e12],
  [/^G/i, 1e9],
  [/^K/i, 1e3],
  [/^M/i, 1e-3],
  [/^U/i, 1e-6],
  [/^N/i, 1e-9],
  [/^P/i, 1e-12],
  [/^F/i, 1e-15],
];
/** A SPICE number such as 2.3P, 1MEG or 4.7k. */
export function num(s: string): number {
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)([A-Za-z]*)/.exec(s.trim());
  if (!match) return NaN;
  let v = +match[1];
  for (const [r, k] of SUFFIX)
    if (r.test(match[2])) {
      v *= k;
      break;
    }
  return v;
}
/** Reads a SPICE expression into a tree that can be evaluated without SPICE. */
export function parseEx(src: string): Ex {
  src = src.trim();
  const t: string[] = [];
  const re =
    /\s*(\*\*|<=|>=|==|!=|&&|\|\||[-+*/^(),<>!?:]|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?[A-Za-z]*|[A-Za-z_][A-Za-z0-9_.]*)/y;
  let match: RegExpExecArray | null;
  re.lastIndex = 0;
  let at = 0;
  while (at < src.length) {
    re.lastIndex = at;
    match = re.exec(src);
    if (!match) throw new Error('Cannot read ' + src.slice(at, at + 20));
    t.push(match[1]);
    at = re.lastIndex;
  }
  let i = 0;
  const peek = () => t[i],
    take = (x?: string) => {
      const s = t[i++];
      if (x && s !== x) throw new Error(`Expected ${x} in ${src}`);
      return s;
    };
  const prec: Record<string, number> = {
    '||': 1,
    '&&': 2,
    '==': 3,
    '!=': 3,
    '<': 4,
    '>': 4,
    '<=': 4,
    '>=': 4,
    '+': 5,
    '-': 5,
    '*': 6,
    '/': 6,
    '^': 8,
    '**': 8,
  };
  const atom = (): Ex => {
    const s = take();
    if (s === undefined) throw new Error('Unfinished ' + src);
    if (s === '(') {
      const e = expr(0);
      take(')');
      return e;
    }
    if (s === '-' || s === '+' || s === '!') return { k: 'u', o: s, x: expr(7) };
    if (/^[\d.]/.test(s)) return { k: 'n', v: num(s) };
    if (peek() === '(') {
      take('(');
      const a: Ex[] = [];
      if (peek() !== ')')
        for (;;) {
          a.push(expr(0));
          if (peek() === ',') take(',');
          else break;
        }
      take(')');
      const n = s.toUpperCase();
      if (n === 'V') {
        const nm = (e: Ex) => (e.k === 'p' ? e.n : e.k === 'n' ? String(e.v) : '');
        return { k: 'v', a: nm(a[0]), b: a[1] ? nm(a[1]) : '0' };
      }
      return { k: 'f', n, a };
    }
    return { k: 'p', n: s.toUpperCase() };
  };
  const expr = (min: number): Ex => {
    let a = atom();
    for (;;) {
      const o = peek();
      if (o === '?') {
        if (min > 0) break;
        take('?');
        const y = expr(0);
        take(':');
        const z = expr(0);
        a = { k: 'f', n: 'IF', a: [a, y, z] };
        continue;
      }
      const p = prec[o];
      if (p === undefined || p < min) break;
      take();
      const b = expr(o === '^' || o === '**' ? p : p + 1);
      a = { k: 'b', o, a, b };
    }
    return a;
  };
  const e = expr(0);
  if (i < t.length) throw new Error('Extra text in ' + src);
  return e;
}
const absPow = (x: number, y: number) => Math.pow(Math.abs(x), y);
/** Values some libraries use without defining. */
export const GLOBAL: Record<string, number> = { PI: Math.PI, VCT: 0, RGI: 2000 };
const FUNCTIONS: Record<string, (...a: number[]) => number> = {
  PWR: absPow,
  PWRS: (x, y) => Math.sign(x) * absPow(x, y),
  EXP: x => Math.exp(Math.min(x, 700)),
  LOG: x => Math.log(x),
  LN: x => Math.log(x),
  LOG10: x => Math.log10(x),
  SQRT: x => Math.sqrt(Math.max(0, x)),
  ATAN: Math.atan,
  ARCTAN: Math.atan,
  TANH: Math.tanh,
  ABS: Math.abs,
  COS: Math.cos,
  SIN: Math.sin,
  MIN: Math.min,
  MAX: Math.max,
  SGN: Math.sign,
  IF: (c, a, b) => (c ? a : b),
  LIMIT: (x, a, b) => Math.min(Math.max(x, Math.min(a, b)), Math.max(a, b)),
  URAMP: x => Math.max(0, x),
  STP: x => (x > 0 ? 1 : 0),
  POW: Math.pow,
  PWRB: absPow,
};
/** Turns an expression into a function of the node voltages, with its parameters filled in. */
export function compile(e: Ex, p: Record<string, number>, node: (n: string) => number): (V: Float64Array) => number {
  switch (e.k) {
    case 'n': {
      const v = e.v;
      return () => v;
    }
    case 'p': {
      const v = p[e.n];
      if (v === undefined) throw new Error('Unknown value ' + e.n);
      return () => v;
    }
    case 'v': {
      const a = node(e.a),
        b = node(e.b);
      return V => (a < 0 ? 0 : V[a]) - (b < 0 ? 0 : V[b]);
    }
    case 'u': {
      const x = compile(e.x, p, node);
      return e.o === '-' ? V => -x(V) : e.o === '!' ? V => +!x(V) : x;
    }
    case 'b': {
      const a = compile(e.a, p, node),
        b = compile(e.b, p, node);
      switch (e.o) {
        case '+':
          return V => a(V) + b(V);
        case '-':
          return V => a(V) - b(V);
        case '*':
          return V => a(V) * b(V);
        case '/':
          return V => a(V) / b(V);
        case '^':
        case '**':
          return V => Math.pow(a(V), b(V));
        case '<':
          return V => +(a(V) < b(V));
        case '>':
          return V => +(a(V) > b(V));
        case '<=':
          return V => +(a(V) <= b(V));
        case '>=':
          return V => +(a(V) >= b(V));
        case '==':
          return V => +(a(V) === b(V));
        case '!=':
          return V => +(a(V) !== b(V));
        case '&&':
          return V => +(a(V) && b(V));
        default:
          return V => +(a(V) || b(V));
      }
    }
    case 'f': {
      const f = FUNCTIONS[e.n];
      if (!f) throw new Error('Unknown function ' + e.n);
      const a = e.a.map(x => compile(x, p, node));
      if (a.length === 1) {
        const [x] = a;
        return V => f(x(V));
      }
      if (a.length === 2) {
        const [x, y] = a;
        return V => f(x(V), y(V));
      }
      return V => f(...a.map(g => g(V)));
    }
  }
}
/** Parameter values may themselves be expressions of other parameters. */
const value = (s: string, p: Record<string, number>) => {
  const t = s.replace(/^\{|\}$/g, '');
  const n = num(t);
  if (!isNaN(n) && /^[+-]?[\d.]/.test(t) && !/[-+*/(]/.test(t.replace(/^[+-]|[eE][+-]/g, ''))) return n;
  return compile(parseEx(t), p, () => -1)(new Float64Array(0));
};

// ---------- libraries ----------
interface Sub {
  name: string;
  ports: string[];
  roles: string;
  params: Record<string, string>;
  lines: string[];
  note: string[];
  src: string;
}
/** Element of a flattened model. Nodes: 0..ports-1 are the pins, then internal nodes; -1 is ground. */
export type El =
  | { t: 'E'; n: number; m: number; x: string }
  | { t: 'G'; n: number; m: number; x: string }
  | { t: 'R'; n: number; m: number; r: number }
  | { t: 'D'; n: number; m: number; is: number; nn: number; rs: number };
/** A tube's SPICE model reduced to something the simulator can run: its pins and current expressions. */
export interface Flat {
  name: string;
  src: string;
  pins: string[];
  roles: string[];
  nodes: number;
  params: Record<string, number>;
  els: El[];
  note: string;
  caps: Record<string, number>;
}
/** Reads every subcircuit in a SPICE library file, by name. */
export function readLib(text: string, src: string): Map<string, Sub> {
  const out = new Map<string, Sub>(),
    raw = text.replace(/\r/g, '').split('\n'),
    lines: { s: string; c: string }[] = [];
  for (const l of raw) {
    const t = l.replace(/\t/g, ' ').replace(/(\d)\s+([eE][+-]?\d)/g, '$1$2');
    if (!t.trim()) continue;
    if (/^\s*\+/.test(t) && lines.length) {
      const [s, c = ''] = split(t.replace(/^\s*\+/, ' '));
      lines[lines.length - 1].s += s;
      lines[lines.length - 1].c += c;
    } else {
      const [s, c = ''] = split(t);
      lines.push({ s, c: t.trimStart().startsWith('*') ? t.trim().slice(1) : c });
    }
  }
  let cur: Sub | null = null,
    notes: string[] = [];
  for (const { s, c } of lines) {
    const w = s.trim();
    if (!w) {
      if (!cur && c) notes.push(c.trim());
      continue;
    }
    const u = w.toUpperCase();
    if (u.startsWith('.SUBCKT')) {
      const tk = w.split(/\s+/),
        name = tk[1].toUpperCase(),
        ports: string[] = [],
        params: Record<string, string> = {};
      let i = 2;
      for (; i < tk.length && !/^PARAMS:?$/i.test(tk[i]) && !tk[i].includes('='); i++) ports.push(tk[i].toUpperCase());
      Object.assign(params, keyValues(tk.slice(i).join(' ')));
      cur = { name, ports, roles: c, params, lines: [], note: notes.slice(-12), src };
      notes = [];
      continue;
    }
    if (u.startsWith('.ENDS')) {
      if (cur) out.set(cur.name, cur);
      cur = null;
      continue;
    }
    if (!cur) {
      if (u.startsWith('.')) notes = [];
      continue;
    }
    if (u.startsWith('.PARAM')) {
      Object.assign(cur.params, keyValues(w.slice(6).replace(/^\S*\s/, '')));
      continue;
    }
    if (/^PARAMS:/i.test(w)) {
      Object.assign(cur.params, keyValues(w.slice(7)));
      continue;
    }
    cur.lines.push(w);
    if (c && !cur.roles) cur.roles = c;
  }
  return out;
}
function split(l: string): [string, string] {
  let d = 0;
  for (let i = 0; i < l.length; i++) {
    const ch = l[i];
    if (ch === '{') d++;
    else if (ch === '}') d--;
    else if (ch === ';' && !d) return [l.slice(0, i), l.slice(i + 1)];
  }
  return l.trimStart().startsWith('*') ? ['', l] : [l, ''];
}
function keyValues(s: string): Record<string, string> {
  const o: Record<string, string> = {};
  const re = /([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(\{[^}]*\}|[^\s,]+)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(s.replace(/PARAMS:/i, '')))) o[match[1].toUpperCase()] = match[2];
  return o;
}

/** Turns one subcircuit, calls into other subcircuits included, into a list of simple elements. */
export function flatten(lib: Map<string, Sub>, name: string): Flat | null {
  const top = lib.get(name.toUpperCase());
  if (!top) return null;
  const map = new Map<string, number>(),
    pins = top.ports;
  pins.forEach((p, i) => map.set(p, i));
  let next = pins.length;
  const els: El[] = [],
    params: Record<string, number> = {},
    caps: Record<string, number> = {};
  const go = (
    s: Sub,
    nodes: Map<string, number>,
    given: Record<string, string>,
    outer: Record<string, number>,
    deep: number,
    pre: string,
  ) => {
    if (deep > 6) throw new Error('Too deep');
    const p: Record<string, number> = { ...GLOBAL };
    for (const [k, v] of Object.entries(s.params)) {
      try {
        p[k] = value(v, { ...outer, ...p });
      } catch {
        /* filled in below */
      }
    }
    for (const [k, v] of Object.entries(given)) p[k] = value(v, { ...outer, ...p });
    for (const [k, v] of Object.entries(s.params)) if (p[k] === undefined) p[k] = value(v, { ...outer, ...p });
    if (deep === 0 || !Object.keys(params).length) Object.assign(params, p);
    const at = (n: string) => {
      const u = n.toUpperCase();
      if (u === '0' || u === 'GND') return -1;
      let k = nodes.get(u);
      if (k === undefined) {
        k = next++;
        nodes.set(u, k);
      }
      return k;
    };
    const expr = (x: string) =>
      subst(
        x
          .replace(/^\s*VALUE\s*=\s*/i, '')
          .trim()
          .replace(/^\{([\s\S]*)\}$/, '$1'),
        p,
        nodes,
        at,
      );
    for (const w of s.lines) {
      const tk = w.split(/\s+/),
        k = tk[0][0].toUpperCase();
      if (k === 'X') {
        const rest = w.replace(/^\S+\s+/, ''),
          parts = rest.split(/\s+/);
        let j = 0;
        const conn: string[] = [];
        while (j < parts.length && !parts[j].includes('=') && !/^PARAMS:?$/i.test(parts[j])) conn.push(parts[j++]);
        let subn = conn.pop()!.toUpperCase();
        if (!lib.has(subn) && lib.has(conn[0]?.toUpperCase())) {
          conn.push(subn);
          subn = conn.shift()!.toUpperCase();
        }
        const sub = lib.get(subn);
        if (!sub) throw new Error('Missing ' + subn);
        const m2 = new Map<string, number>();
        sub.ports.forEach((q, i) => m2.set(q, conn[i] === undefined ? at(pre + tk[0] + q) : at(conn[i])));
        go(sub, m2, keyValues(parts.slice(j).join(' ')), p, deep + 1, pre + tk[0] + '.');
        continue;
      }
      if (k === 'E' || k === 'G') {
        const n = at(tk[1]),
          m = at(tk[2]),
          rest = tk.slice(3).join(' ');
        if (/VALUE/i.test(rest) || rest.trim().startsWith('{')) els.push({ t: k, n, m, x: expr(rest) } as El);
        else if (tk.length >= 6) {
          const g = value(tk[5], p);
          els.push({ t: k, n, m, x: `${g}*(${node(at(tk[3]))}-${node(at(tk[4]))})` } as El);
        }
        continue;
      }
      if (k === 'R') {
        const r = value(tk[3], p);
        if (r < 1e8) els.push({ t: 'R', n: at(tk[1]), m: at(tk[2]), r });
        continue;
      }
      if (k === 'D') {
        const mod = (tk[3] || '').toUpperCase(),
          md = findModel(s, mod, lib) || { IS: 1e-9, N: 1, RS: 0 };
        els.push({ t: 'D', n: at(tk[1]), m: at(tk[2]), is: md.IS ?? 1e-14, nn: md.N ?? 1, rs: md.RS ?? 0 });
        continue;
      }
      if (k === 'C' && deep <= 1) {
        const v = value(tk[3], p);
        if (v > 0) caps[`${tk[1]}-${tk[2]}`.toUpperCase()] = v;
      }
    }
  };
  go(top, map, {}, { ...GLOBAL }, 0, '');
  const roles = readRoles(top);
  return {
    name: top.name,
    src: top.src,
    pins,
    roles,
    nodes: next,
    params,
    els,
    note: top.note.join('\n').trim(),
    caps,
  };
}
const models = new Map<string, Record<string, Record<string, number>>>();
function findModel(s: Sub, name: string, lib: Map<string, Sub>): Record<string, number> | null {
  const key = s.src;
  if (!models.has(key)) models.set(key, {});
  const m = models.get(key)!;
  if (m[name]) return m[name];
  for (const q of [s, ...lib.values()])
    for (const l of q.lines) {
      const match = new RegExp(`^\\.MODEL\\s+${name}\\s+D\\s*\\(([^)]*)\\)`, 'i').exec(l);
      if (match) {
        const o: Record<string, number> = {};
        for (const [k, v] of Object.entries(keyValues(match[1]))) o[k] = num(v);
        return (m[name] = o);
      }
    }
  return null;
}
const node = (i: number) => (i < 0 ? 'V(GND)' : `V(N${i})`);
/** Rewrites an expression so it refers to flattened node numbers and plain numbers only. */
function subst(x: string, p: Record<string, number>, nodes: Map<string, number>, at: (n: string) => number): string {
  const e = parseEx(x),
    out = (e: Ex): string => {
      switch (e.k) {
        case 'n':
          return String(e.v);
        case 'p': {
          const v = p[e.n];
          if (v === undefined) throw new Error('Unknown value ' + e.n);
          return String(v);
        }
        case 'v': {
          void nodes;
          const a = at(e.a),
            b = at(e.b);
          return b < 0 ? node(a) : `(${node(a)}-${node(b)})`;
        }
        case 'u':
          return `${e.o}(${out(e.x)})`;
        case 'b':
          return `(${out(e.a)}${e.o === '**' ? '^' : e.o}${out(e.b)})`;
        case 'f':
          return `${e.n}(${e.a.map(out).join(',')})`;
      }
    };
  return out(e);
}
const ROLE: Record<string, string> = {
  P: 'A',
  A: 'A',
  PLATE: 'A',
  ANODE: 'A',
  G: 'G1',
  G1: 'G1',
  GRID: 'G1',
  G2: 'G2',
  SCREEN: 'G2',
  G3: 'G3',
  C: 'K',
  K: 'K',
  CATHODE: 'K',
  H: 'H',
  F: 'H',
};
function readRoles(s: Sub): string[] {
  const c = s.roles.toUpperCase().replace(/\(.*?\)/g, ' '),
    w = c.split(/[\s,;:/]+/).filter(x => ROLE[x]);
  if (w.length >= s.ports.length) return w.slice(0, s.ports.length).map(x => ROLE[x]);
  const byName = s.ports.map(q => ROLE[q]);
  if (byName.every(Boolean)) return byName;
  const d = (
    { 2: ['A', 'K'], 3: ['A', 'G1', 'K'], 4: ['A', 'G2', 'G1', 'K'], 5: ['A', 'G2', 'G1', 'K', 'G3'] } as Record<
      number,
      string[]
    >
  )[s.ports.length];
  return d || s.ports.map(() => '?');
}

// ---------- running a model ----------
export interface Run {
  pins: string[];
  roles: string[];
  /** pin currents, positive into the tube, for pin voltages (cathode usually 0) */ at(v: number[]): number[];
}
/** Ready to evaluate. Internal nodes held by resistors and diodes (grid current paths) are solved with Newton's method. */
export function runner(f: Flat): Run {
  const n = f.nodes,
    idx = (i: number) => i,
    nodeOf = (s: string) => {
      const match = /^N(\d+)$/i.exec(s);
      return match ? +match[1] : -1;
    };
  const E = f.els.filter(e => e.t === 'E') as Extract<El, { t: 'E' }>[],
    G = f.els.filter(e => e.t === 'G') as Extract<El, { t: 'G' }>[],
    R = f.els.filter(e => e.t === 'R') as Extract<El, { t: 'R' }>[],
    Dd = f.els.filter(e => e.t === 'D') as Extract<El, { t: 'D' }>[];
  const fn = (x: string) => compile(parseEx(x), {}, nodeOf),
    ef = E.map(e => ({ e, f: fn(e.x) })),
    gf = G.map(e => ({ e, f: fn(e.x) }));
  void idx;
  const driven = new Set(E.map(e => e.n)),
    free: number[] = [];
  for (let i = f.pins.length; i < n; i++) if (!driven.has(i)) free.push(i);
  const V = new Float64Array(n),
    vt = 0.025852;
  const kcl = (I: Float64Array) => {
    I.fill(0);
    for (const { e, f } of gf) {
      const i = f(V);
      if (isFinite(i)) {
        if (e.n >= 0) I[e.n] += i;
        if (e.m >= 0) I[e.m] -= i;
      }
    }
    for (const r of R) {
      const i = ((r.n < 0 ? 0 : V[r.n]) - (r.m < 0 ? 0 : V[r.m])) / r.r;
      if (r.n >= 0) I[r.n] += i;
      if (r.m >= 0) I[r.m] -= i;
    }
    for (const d of Dd) {
      const v = (d.n < 0 ? 0 : V[d.n]) - (d.m < 0 ? 0 : V[d.m]),
        i = d.is * (Math.exp(Math.min(v / (d.nn * vt), 80)) - 1);
      if (d.n >= 0) I[d.n] += i;
      if (d.m >= 0) I[d.m] -= i;
    }
  };
  const setE = () => {
    for (let k = 0; k < 3; k++)
      for (const { e, f } of ef) {
        const v = f(V);
        V[e.n] = (e.m < 0 ? 0 : V[e.m]) + (isFinite(v) ? v : 0);
      }
  };
  const I = new Float64Array(n),
    I2 = new Float64Array(n);
  return {
    pins: f.pins,
    roles: f.roles,
    at(v: number[]) {
      V.fill(0);
      v.forEach((x, i) => (V[i] = x));
      for (const k of free) V[k] = 0;
      // start the free nodes near the pin they hang off, then Newton on each one (they rarely depend on each other)
      for (const k of free) {
        const r = R.find(r => r.n === k || r.m === k);
        if (r) {
          const o = r.n === k ? r.m : r.n;
          V[k] = o < 0 ? 0 : V[o];
        }
      }
      for (let it = 0; it < 60 && free.length; it++) {
        setE();
        kcl(I);
        let worst = 0;
        for (const k of free) {
          const v0 = V[k],
            h = 1e-6;
          V[k] = v0 + h;
          setE();
          kcl(I2);
          const d = (I2[k] - I[k]) / h;
          V[k] = v0;
          let step = d ? -I[k] / d : 0;
          step = Math.max(-1, Math.min(1, step));
          V[k] = v0 + step;
          worst = Math.max(worst, Math.abs(step));
        }
        if (worst < 1e-7) break;
      }
      setE();
      kcl(I);
      return f.pins.map((_, i) => I[i]);
    },
  };
}
