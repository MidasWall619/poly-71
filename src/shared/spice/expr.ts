// SPICE expressions, as ngspice reads them in B sources, value= controlled sources and {braced} parameters.
// An expression compiles once into a function of its controlling quantities (node voltages, source currents,
// time) that returns its value and fills in its derivatives, so the solver's Newton steps can use it.

/** A number written the SPICE way: 4.7k, 10meg, 2.2u, 1e-3, 100n, 3mil. */
export function spiceNumber(s: string): number {
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)([a-zA-Zµ]*)/.exec(s.trim());
  if (!m) return NaN;
  const v = parseFloat(m[1]),
    u = m[2].toLowerCase();
  if (!u) return v;
  if (u.startsWith('meg')) return v * 1e6;
  if (u.startsWith('mil')) return v * 25.4e-6;
  const k: Record<string, number> = { t: 1e12, g: 1e9, k: 1e3, m: 1e-3, u: 1e-6, µ: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15, a: 1e-18 };
  return v * (k[u[0]] ?? 1); // a unit with no multiplier ("12V", "100ohm") reads as its number
}

type Node =
  | { k: 'n'; v: number }
  | { k: 'id'; name: string }
  | { k: 'v'; a: string; b?: string }
  | { k: 'i'; src: string }
  | { k: 'op'; op: string; a: Node; b: Node }
  | { k: 'un'; op: string; a: Node }
  | { k: 'fn'; name: string; args: Node[] }
  | { k: 'tern'; c: Node; a: Node; b: Node };

const OPS: [string, number][] = [
  ['||', 1],
  ['&&', 2],
  ['==', 3],
  ['!=', 3],
  ['<=', 4],
  ['>=', 4],
  ['<', 4],
  ['>', 4],
  ['+', 5],
  ['-', 5],
  ['*', 6],
  ['/', 6],
  ['%', 6],
  ['**', 8],
  ['^', 8],
];

/** Parses an expression into a tree. Throws a plain message on a syntax error. */
export function parseExpr(text: string): Node {
  const s = text.trim().replace(/^[{']|[}']$/g, '');
  let i = 0;
  const ws = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };
  const fail = (why: string): never => {
    throw new Error(`can't read the expression "${text}": ${why}`);
  };
  const primary = (): Node => {
    ws();
    const ch = s[i];
    if (ch === '(') {
      i++;
      const e = ternary();
      ws();
      if (s[i] !== ')') fail('a bracket is not closed');
      i++;
      return e;
    }
    if (ch === '-' || ch === '+' || ch === '!') {
      i++;
      return { k: 'un', op: ch, a: power() };
    }
    const num = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?[a-zA-Zµ]*/.exec(s.slice(i));
    if (num) {
      i += num[0].length;
      return { k: 'n', v: spiceNumber(num[0]) };
    }
    const id = /^[A-Za-z_][\w.$#]*/.exec(s.slice(i));
    if (!id) fail(`unexpected "${s.slice(i, i + 8)}"`);
    i += id![0].length;
    const name = id![0];
    ws();
    if (s[i] === '(') {
      i++;
      const low = name.toLowerCase();
      if (low === 'v' || low === 'i') {
        // V(a) or V(a,b); I(Vname): names, not expressions
        const close = s.indexOf(')', i);
        if (close < 0) fail('a bracket is not closed');
        const parts = s
          .slice(i, close)
          .split(',')
          .map(x => x.trim());
        i = close + 1;
        if (low === 'v') return { k: 'v', a: parts[0], ...(parts[1] ? { b: parts[1] } : {}) };
        return { k: 'i', src: parts[0] };
      }
      const args: Node[] = [];
      ws();
      if (s[i] !== ')')
        for (;;) {
          args.push(ternary());
          ws();
          if (s[i] === ',') {
            i++;
            continue;
          }
          if (s[i] === ')') break;
          fail('expected "," or ")" in a function call');
        }
      i++;
      return { k: 'fn', name: low, args };
    }
    return { k: 'id', name };
  };
  const power = (): Node => {
    const a = primary();
    ws();
    if (s.startsWith('**', i) || s[i] === '^') {
      i += s[i] === '^' ? 1 : 2;
      return { k: 'fn', name: 'pow', args: [a, power()] };
    }
    return a;
  };
  const binary = (minPrec: number): Node => {
    let a = power();
    for (;;) {
      ws();
      const hit = OPS.find(([o]) => s.startsWith(o, i) && o !== '**' && o !== '^');
      if (!hit || hit[1] < minPrec) return a;
      i += hit[0].length;
      const b = binary(hit[1] + 1);
      a = { k: 'op', op: hit[0], a, b };
    }
  };
  const ternary = (): Node => {
    const c = binary(1);
    ws();
    if (s[i] === '?') {
      i++;
      const a = ternary();
      ws();
      if (s[i] !== ':') fail('"?" without ":"');
      i++;
      return { k: 'tern', c, a, b: ternary() };
    }
    return c;
  };
  const e = ternary();
  ws();
  if (i < s.length) fail(`unexpected "${s.slice(i, i + 8)}"`);
  return e;
}

/** What an expression is controlled by: node voltages (a pair of node names), source currents, and time. */
export type Ctl = { k: 'v'; a: string; b?: string } | { k: 'i'; src: string } | { k: 't' };

/** A compiled expression: call with the values of its controls; it returns the value and fills d with derivatives. */
export interface Compiled {
  ctl: Ctl[];
  /** constant (no controls at all) */
  constant: boolean;
  f: (vals: Float64Array, d: Float64Array) => number;
}

/** Folds parameters into numbers, leaving only controls; then compiles to a dual-number function. */
export function compile(tree: Node, params: Record<string, number>): Compiled {
  const ctl: Ctl[] = [],
    key = (c: Ctl) => (c.k === 'v' ? `v:${c.a},${c.b ?? ''}` : c.k === 'i' ? `i:${c.src}` : 't'),
    idx = new Map<string, number>();
  const ctlIndex = (c: Ctl) => {
    const k = key(c);
    if (!idx.has(k)) {
      idx.set(k, ctl.length);
      ctl.push(c);
    }
    return idx.get(k)!;
  };
  // A value with its derivatives (null: constant)
  type D = { v: number; g: Float64Array | null };
  let n = 0; // filled after the controls are known
  const lin = (x: D, k: number) => {
    if (!x.g) return null;
    const g = new Float64Array(n);
    for (let j = 0; j < n; j++) g[j] = x.g[j] * k;
    return g;
  };
  const mix = (x: D, ka: number, y: D, kb: number) => {
    if (!x.g && !y.g) return null;
    const g = new Float64Array(n);
    if (x.g) for (let j = 0; j < n; j++) g[j] += x.g[j] * ka;
    if (y.g) for (let j = 0; j < n; j++) g[j] += y.g[j] * kb;
    return g;
  };
  const un = (x: D, v: number, dv: number): D => ({ v, g: lin(x, dv) });
  type Fn = (vals: Float64Array) => D;
  const build = (e: Node): Fn => {
    switch (e.k) {
      case 'n': {
        const c = { v: e.v, g: null };
        return () => c;
      }
      case 'id': {
        const low = e.name.toLowerCase();
        if (low === 'time') {
          const j = ctlIndex({ k: 't' });
          return vals => {
            const g = new Float64Array(n);
            g[j] = 1;
            return { v: vals[j], g };
          };
        }
        if (low === 'pi') return () => ({ v: Math.PI, g: null });
        if (low === 'temper') return () => ({ v: 27, g: null });
        const p = params[low];
        if (p === undefined) throw new Error(`no parameter named "${e.name}"`);
        return () => ({ v: p, g: null });
      }
      case 'v':
      case 'i': {
        const j = ctlIndex(e.k === 'v' ? { k: 'v', a: e.a, ...(e.b ? { b: e.b } : {}) } : { k: 'i', src: e.src });
        return vals => {
          const g = new Float64Array(n);
          g[j] = 1;
          return { v: vals[j], g };
        };
      }
      case 'un': {
        const a = build(e.a);
        if (e.op === '-') return x => un(a(x), -a(x).v, -1);
        if (e.op === '!') return x => ({ v: a(x).v ? 0 : 1, g: null });
        return a;
      }
      case 'tern': {
        const c = build(e.c),
          a = build(e.a),
          b = build(e.b);
        return x => (c(x).v ? a(x) : b(x));
      }
      case 'op': {
        const a = build(e.a),
          b = build(e.b);
        switch (e.op) {
          case '+':
            return x => {
              const p = a(x),
                q = b(x);
              return { v: p.v + q.v, g: mix(p, 1, q, 1) };
            };
          case '-':
            return x => {
              const p = a(x),
                q = b(x);
              return { v: p.v - q.v, g: mix(p, 1, q, -1) };
            };
          case '*':
            return x => {
              const p = a(x),
                q = b(x);
              return { v: p.v * q.v, g: mix(p, q.v, q, p.v) };
            };
          case '/':
            return x => {
              const p = a(x),
                q = b(x);
              return { v: p.v / q.v, g: mix(p, 1 / q.v, q, -p.v / (q.v * q.v)) };
            };
          case '%':
            return x => ({ v: a(x).v % b(x).v, g: null });
          default: {
            const cmp: Record<string, (p: number, q: number) => boolean> = {
              '<': (p, q) => p < q,
              '>': (p, q) => p > q,
              '<=': (p, q) => p <= q,
              '>=': (p, q) => p >= q,
              '==': (p, q) => p === q,
              '!=': (p, q) => p !== q,
              '&&': (p, q) => !!p && !!q,
              '||': (p, q) => !!p || !!q,
            };
            const f = cmp[e.op];
            return x => ({ v: f(a(x).v, b(x).v) ? 1 : 0, g: null });
          }
        }
      }
      case 'fn': {
        const args = e.args.map(build),
          one = (f: (v: number) => [number, number]) => {
            if (args.length !== 1) throw new Error(`${e.name}() takes one value`);
            return (x: Float64Array) => {
              const p = args[0](x),
                [v, dv] = f(p.v);
              return un(p, v, dv);
            };
          };
        switch (e.name) {
          case 'abs':
            return one(v => [Math.abs(v), v < 0 ? -1 : 1]);
          case 'sqrt':
            return one(v => {
              const r = Math.sqrt(Math.max(v, 0));
              return [r, r > 0 ? 0.5 / r : 0];
            });
          case 'exp':
            return one(v => {
              const r = Math.exp(Math.min(v, 700));
              return [r, r];
            });
          case 'ln':
          case 'log':
            return one(v => [Math.log(v), 1 / v]);
          case 'log10':
            return one(v => [Math.log10(v), 1 / (v * Math.LN10)]);
          case 'sin':
            return one(v => [Math.sin(v), Math.cos(v)]);
          case 'cos':
            return one(v => [Math.cos(v), -Math.sin(v)]);
          case 'tan':
            return one(v => [Math.tan(v), 1 / Math.cos(v) ** 2]);
          case 'atan':
            return one(v => [Math.atan(v), 1 / (1 + v * v)]);
          case 'sinh':
            return one(v => [Math.sinh(v), Math.cosh(v)]);
          case 'cosh':
            return one(v => [Math.cosh(v), Math.sinh(v)]);
          case 'tanh':
            return one(v => {
              const t = Math.tanh(v);
              return [t, 1 - t * t];
            });
          case 'sgn':
          case 'sign':
            return one(v => [Math.sign(v), 0]);
          case 'u':
            return one(v => [v > 0 ? 1 : 0, 0]);
          case 'uramp':
            return one(v => [v > 0 ? v : 0, v > 0 ? 1 : 0]);
          case 'floor':
            return one(v => [Math.floor(v), 0]);
          case 'ceil':
            return one(v => [Math.ceil(v), 0]);
          case 'int':
            return one(v => [Math.trunc(v), 0]);
          case 'nint':
            return one(v => [Math.round(v), 0]);
          case 'min':
          case 'max': {
            const lo = e.name === 'min';
            return x => {
              let best = args[0](x);
              for (const a of args.slice(1)) {
                const p = a(x);
                if (lo ? p.v < best.v : p.v > best.v) best = p;
              }
              return best;
            };
          }
          case 'limit':
            return x => {
              const p = args[0](x),
                lo = args[1](x),
                hi = args[2](x);
              return p.v < lo.v ? lo : p.v > hi.v ? hi : p;
            };
          case 'pow':
          case 'pwr':
            return x => {
              const p = args[0](x),
                q = args[1](x);
              // pwr keeps the sign of its base; pow of a negative base takes a whole-number power, as ngspice does
              const base = e.name === 'pwr' ? Math.abs(p.v) : p.v,
                sg = e.name === 'pwr' ? Math.sign(p.v) || 1 : 1;
              if (!q.g) {
                const k = q.v,
                  v = sg * Math.pow(base, k);
                const dv = base === 0 ? (k === 1 ? 1 : 0) : (k * v) / p.v;
                return { v, g: lin(p, dv) };
              }
              const v = sg * Math.pow(base, q.v),
                lb = base > 0 ? Math.log(base) : 0;
              return { v, g: mix(p, base === 0 ? 0 : (q.v * v) / p.v, q, v * lb) };
            };
          case 'atan2':
            return x => {
              const p = args[0](x),
                q = args[1](x),
                r2 = p.v * p.v + q.v * q.v;
              return { v: Math.atan2(p.v, q.v), g: mix(p, q.v / r2, q, -p.v / r2) };
            };
          case 'if':
            return x => (args[0](x).v ? args[1](x) : args[2](x));
          default:
            throw new Error(`no function named "${e.name}"`);
        }
      }
    }
  };
  const fn = build(tree);
  n = ctl.length;
  const constant = n === 0;
  return {
    ctl,
    constant,
    f: (vals, d) => {
      const r = fn(vals);
      d.fill(0);
      if (r.g) d.set(r.g);
      return r.v;
    },
  };
}

/** Evaluates an expression made only of numbers and parameters. */
export function evalParam(text: string, params: Record<string, number>): number {
  const t = text.trim();
  if (/^[+-]?(\d|\.\d)/.test(t) && !/[-+*/^(){}'<>=!?,]/.test(t.replace(/^[+-]/, '').replace(/[eE][+-]/, ''))) return spiceNumber(t);
  const c = compile(parseExpr(t), params);
  if (!c.constant) throw new Error(`"${text}" depends on voltages or currents where a number is needed`);
  return c.f(new Float64Array(0), new Float64Array(0));
}
