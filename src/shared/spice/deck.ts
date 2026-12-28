// Reads a SPICE deck (ngspice's dialect, as makers' model files and the reference circuits are written) and expands
// it into a flat list of elements: every subcircuit instance opened up, with its parameters worked out and its
// nodes named by path ("x1.cp"). Node "0" (and "gnd") is ground. Everything is case-insensitive, as in SPICE.
import { compile, evalParam, parseExpr, spiceNumber, type Compiled } from './expr';

export interface ModelCard {
  name: string;
  /** d, npn, pnp, nmos, pmos, njf, pjf, sw, csw, r, c */
  type: string;
  p: Record<string, number>;
}
/** A time function for an independent source. */
export type Wave =
  | { k: 'dc'; v: number }
  | { k: 'sin'; vo: number; va: number; f: number; td: number; th: number; ph: number }
  | { k: 'pulse'; v1: number; v2: number; td: number; tr: number; tf: number; pw: number; per: number }
  | { k: 'pwl'; t: number[]; v: number[] }
  | { k: 'exp'; v1: number; v2: number; td1: number; tau1: number; td2: number; tau2: number };
export interface Elem {
  /** first letter, lower case: r c l k v i e f g h b d q m j s w */
  type: string;
  /** full name with its path, lower case ("x1.r1") */
  name: string;
  nodes: string[];
  value?: number;
  /** DC value of a source, its time function, and its AC size and phase */
  dc?: number;
  wave?: Wave;
  ac?: [number, number];
  /** B, and E or G with value=: the expression and which side it gives ('v' a voltage, 'i' a current) */
  expr?: Compiled;
  out?: 'v' | 'i';
  /** F and H: the voltage source whose current controls them; K: the two inductors */
  ctl?: string[];
  model?: ModelCard;
  /** instance values (area, w, l, initial state) */
  inst?: Record<string, number>;
  /** S and W: starts on */
  on?: boolean;
}
export interface Deck {
  elems: Elem[];
  /** the analysis and control lines, as written (lower case) */
  control: string[];
  title: string;
  warn: string[];
}

interface Sub {
  name: string;
  ports: string[];
  defaults: [string, string][];
  lines: string[];
}
interface Scope {
  prefix: string;
  params: Record<string, number>;
  models: Map<string, string>;
  subs: Map<string, Sub>;
  map: Map<string, string>;
}

/** Splits a line into tokens, keeping (…), {…} and '…' together and "name = value" as one "name=value". */
function tokens(line: string): string[] {
  const out: string[] = [];
  let cur = '',
    depth = 0,
    q = '';
  for (const ch of line) {
    if (q) {
      cur += ch;
      if (ch === q) q = '';
      continue;
    }
    if (ch === "'") {
      q = ch;
      cur += ch;
      continue;
    }
    if (ch === '(' || ch === '{') depth++;
    if (ch === ')' || ch === '}') depth--;
    if (depth === 0 && /[\s,]/.test(ch) && !(ch === ',' && false)) {
      if (cur) out.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur) out.push(cur);
  // join "a = b" and "a =b" and "a= b" into "a=b"
  const j: string[] = [];
  for (let i = 0; i < out.length; i++) {
    if (out[i] === '=' && j.length && i + 1 < out.length) j[j.length - 1] += '=' + out[++i];
    else if (out[i].endsWith('=') && i + 1 < out.length && out[i] !== '=') j.push(out[i] + out[++i]);
    else if (out[i].startsWith('=') && j.length) j[j.length - 1] += out[i];
    else j.push(out[i]);
  }
  // "sin (…)" → "sin(…)"
  const k: string[] = [];
  for (const t of j)
    if (t.startsWith('(') && k.length && /^(sin|pulse|pwl|exp|sffm|am|dc|ac)$/i.test(k[k.length - 1])) k[k.length - 1] += t;
    else k.push(t);
  return k;
}
/** Inside the brackets of "sin(0 1 1k)" or a model card "npn(is=1f bf=100)", split into tokens. */
const inner = (t: string) => tokens(t.slice(t.indexOf('(') + 1, t.lastIndexOf(')')));

/** Reads a deck. include(path) returns the text of an included file (or null if it can't be found). */
/**
 * Reads a deck. A whole deck's first line is its title, as in every SPICE; a model file or a part's subcircuit text
 * (title: false) has none, so its first line is read like the rest.
 */
/**
 * A POLY(n) controlled source as an expression: "poly(2) a b c d p0 p1 ..." with node pairs (by voltage) or
 * "poly(1) vx p0 p1 ..." with voltage sources (by current). The coefficients go in SPICE's order: the constant, then
 * each control, then products of two in order (x1², x1·x2, …, x2², …), then of three.
 */
function poly(rest: string, _out: 'v' | 'i', by: 'v' | 'i'): string {
  const m = /^poly\s*\(\s*(\d+)\s*\)\s*(.*)$/.exec(rest.trim());
  if (!m) throw new Error(`can't read "${rest}"`);
  const n = +m[1],
    tk = m[2].replace(/[(),]/g, ' ').trim().split(/\s+/),
    per = by === 'v' ? 2 : 1,
    xs: string[] = [];
  for (let i = 0; i < n; i++)
    xs.push(by === 'v' ? `V(${tk[2 * i]},${tk[2 * i + 1]})` : `I(${tk[i]})`);
  const cs = tk.slice(n * per);
  if (!cs.length) throw new Error('a POLY source with no coefficients');
  // monomials by degree, each a sorted list of variable indexes
  const terms: number[][] = [[]];
  for (let deg = 1; terms.length < cs.length; deg++) {
    const rec = (start: number, left: number, acc: number[]) => {
      if (!left) return void terms.push(acc);
      for (let i = start; i < n; i++) rec(i, left - 1, [...acc, i]);
    };
    rec(0, deg, []);
    if (deg > 8) break;
  }
  // a single coefficient means the linear one in SPICE's shorthand only for POLY(1) with one value: keep it literal
  return cs
    .map((c, k) => (terms[k] ? `(${c})${terms[k].map(i => `*${xs[i]}`).join('')}` : ''))
    .filter(Boolean)
    .join('+');
}

export function readDeck(
  text: string,
  include: (path: string) => string | null = () => null,
  opts: { title?: boolean } = {},
): Deck {
  const warn: string[] = [],
    control: string[] = [];
  // lines: continuation "+", comments "*", inline "$" and ";" comments, .include expanded, .control kept apart
  const raw: string[] = [];
  const pull = (t: string, depth: number) => {
    const ls = t.split(/\r?\n/);
    let inCtl = false;
    for (let i = 0; i < ls.length; i++) {
      let l = ls[i].replace(/\s(\$|;).*$/, '').replace(/^\s*;.*$/, '');
      if (/^\s*\*/.test(l)) continue;
      if (/^\s*\.control\b/i.test(l)) {
        inCtl = true;
        continue;
      }
      if (/^\s*\.endc\b/i.test(l)) {
        inCtl = false;
        continue;
      }
      if (inCtl) {
        if (l.trim()) control.push(l.trim().toLowerCase());
        continue;
      }
      const inc = /^\s*\.(include|inc|lib)\s+["']?([^"'\s]+)["']?(\s+\S+)?/i.exec(l);
      if (inc && !(inc[1].toLowerCase() === 'lib' && !inc[3] && !/\.(lib|mod|inc|cir|sub)$/i.test(inc[2]))) {
        if (depth > 8) throw new Error('included files go more than eight deep');
        const it = include(inc[2]);
        if (it == null) warn.push(`couldn't find the included file ${inc[2]}`);
        else pull(it, depth + 1);
        continue;
      }
      if (/^\s*\+/.test(l)) {
        if (raw.length) raw[raw.length - 1] += ' ' + l.replace(/^\s*\+/, '');
        continue;
      }
      l = l.trim();
      if (l) raw.push(l);
    }
  };
  const hasTitle = opts.title !== false,
    firstLine = hasTitle ? (text.split(/\r?\n/)[0] ?? '') : '';
  pull(hasTitle ? text.split(/\r?\n/).slice(1).join('\n') : text, 0);
  // definitions: global parameters, models, subcircuits
  const top: Scope = { prefix: '', params: {}, models: new Map(), subs: new Map(), map: new Map() },
    body: string[] = [];
  let open: Sub | null = null,
    nest = 0;
  for (const l of raw) {
    const low = l.toLowerCase(),
      tk = tokens(low);
    if (tk[0] === '.subckt') {
      if (open) {
        nest++;
        open.lines.push(l);
        continue;
      }
      const ports: string[] = [],
        defaults: [string, string][] = [];
      let inParams = false;
      for (const t of tk.slice(2)) {
        if (t === 'params:' || t === 'params') {
          inParams = true;
          continue;
        }
        if (t.startsWith('params:')) {
          inParams = true;
          const r = t.slice(7);
          if (r.includes('=')) defaults.push([r.slice(0, r.indexOf('=')), r.slice(r.indexOf('=') + 1)]);
          continue;
        }
        if (t.includes('=')) defaults.push([t.slice(0, t.indexOf('=')), t.slice(t.indexOf('=') + 1)]);
        else if (!inParams) ports.push(t);
      }
      open = { name: tk[1], ports, defaults, lines: [] };
      continue;
    }
    if (tk[0] === '.ends') {
      if (nest) {
        nest--;
        open!.lines.push(l);
        continue;
      }
      if (open) top.subs.set(open.name, open);
      open = null;
      continue;
    }
    if (open) {
      open.lines.push(l);
      continue;
    }
    body.push(l);
  }
  if (open) warn.push(`the subcircuit ${open.name} has no .ends`);
  const elems: Elem[] = [];
  expand(body, top, elems, warn, 0);
  return { elems, control, title: firstLine.replace(/^\*\s*/, '').trim(), warn };
}

/** Works out .param lines and model and subcircuit definitions of one level, then its elements. */
function expand(lines: string[], sc: Scope, out: Elem[], warn: string[], depth: number) {
  if (depth > 20) throw new Error('subcircuits nest more than 20 deep');
  // local definitions first
  const local: string[] = [];
  let open: Sub | null = null,
    nest = 0;
  for (const l of lines) {
    const tk = tokens(l.toLowerCase());
    if (tk[0] === '.subckt') {
      if (open) {
        nest++;
        open.lines.push(l);
      } else {
        const ports: string[] = [],
          defaults: [string, string][] = [];
        let inParams = false;
        for (const t of tk.slice(2)) {
          if (t === 'params:') {
            inParams = true;
            continue;
          }
          if (t.includes('=')) defaults.push([t.slice(0, t.indexOf('=')).replace(/^params:/, ''), t.slice(t.indexOf('=') + 1)]);
          else if (!inParams) ports.push(t);
        }
        open = { name: tk[1], ports, defaults, lines: [] };
      }
      continue;
    }
    if (tk[0] === '.ends' && open) {
      if (nest) {
        nest--;
        open.lines.push(l);
      } else {
        sc.subs.set(open.name, open);
        open = null;
      }
      continue;
    }
    if (open) {
      open.lines.push(l);
      continue;
    }
    if (tk[0] === '.param') {
      for (const t of tk.slice(1)) {
        const eq = t.indexOf('=');
        if (eq > 0) sc.params[t.slice(0, eq)] = evalParam(t.slice(eq + 1), sc.params);
      }
      continue;
    }
    if (tk[0] === '.model') {
      sc.models.set(tk[1], l.toLowerCase());
      continue;
    }
    if (tk[0].startsWith('.')) {
      if (!/^\.(end|options?|option|temp|global|tran|op|ac|dc|print|plot|probe|save|meas|measure|ic|nodeset|title|backanno|step|four|func|csparam|width)$/.test(tk[0]))
        warn.push(`${tk[0]} lines aren't read`);
      if (tk[0] === '.func') warn.push('.func definitions aren\'t read yet');
      continue;
    }
    local.push(l);
  }
  const node = (n: string) => {
    const k = n.toLowerCase();
    if (k === '0' || k === 'gnd' || k === 'gnd!') return '0';
    return sc.map.get(k) ?? sc.prefix + k;
  };
  const name = (n: string) => sc.prefix + n.toLowerCase();
  const num = (t: string) => evalParam(t.replace(/^[{']|[}']$/g, '').replace(/^\{|\}$/g, ''), sc.params);
  const model = (m: string): ModelCard => {
    const key = m.toLowerCase();
    // look in this scope, then outward (scopes copy their parent's maps)
    const text = sc.models.get(key);
    if (!text) throw new Error(`no model named ${m}`);
    const tk = tokens(text),
      typeTok = tk[2] ?? '',
      type = typeTok.replace(/\(.*$/, ''),
      // the rest of the card, with or without brackets, "is=1e-14 bf=200" or "IS = 1E-14, BF = 200"
      rest = [typeTok.includes('(') ? typeTok.slice(typeTok.indexOf('(')) : '', ...tk.slice(3)].join(' '),
      p: Record<string, number> = {};
    for (const [, k, v] of rest.matchAll(/([a-z_][\w]*)\s*=\s*(\{[^}]*\}|'[^']*'|[^\s,()=]+)/gi)) {
      // libraries add notes that aren't parameters (mfg=OnSemi, Vceo=40, Icrating=200m): kept out of the model
      if (/^(mfg|mfr|type|vceo|icrating|vds|ron|qg|iave|vpk|ipk)$/i.test(k)) continue;
      p[k.toLowerCase()] = num(v);
    }
    return { name: key, type, p };
  };
  const wave = (tk: string[]): { dc: number; wave?: Wave; ac?: [number, number] } => {
    let dc = NaN,
      w: Wave | undefined,
      ac: [number, number] | undefined;
    for (let i = 0; i < tk.length; i++) {
      const t = tk[i];
      if (t === 'dc') dc = num(tk[++i]);
      else if (t === 'ac') {
        const mag = tk[i + 1] && !/^[a-z]/.test(tk[i + 1]) ? num(tk[++i]) : 1;
        const ph = tk[i + 1] && !/^[a-z]/.test(tk[i + 1]) ? num(tk[++i]) : 0;
        ac = [mag, ph];
      } else if (/^sin\(/.test(t)) {
        const a = inner(t).map(num);
        w = { k: 'sin', vo: a[0] ?? 0, va: a[1] ?? 0, f: a[2] ?? 0, td: a[3] ?? 0, th: a[4] ?? 0, ph: a[5] ?? 0 };
      } else if (/^pulse\(/.test(t)) {
        const a = inner(t).map(num);
        w = { k: 'pulse', v1: a[0] ?? 0, v2: a[1] ?? 0, td: a[2] ?? 0, tr: a[3] ?? 0, tf: a[4] ?? 0, pw: a[5] ?? Infinity, per: a[6] ?? Infinity };
      } else if (/^pwl\(/.test(t)) {
        const a = inner(t).map(num),
          ts: number[] = [],
          vs: number[] = [];
        for (let k = 0; k + 1 < a.length; k += 2) {
          ts.push(a[k]);
          vs.push(a[k + 1]);
        }
        w = { k: 'pwl', t: ts, v: vs };
      } else if (/^exp\(/.test(t)) {
        const a = inner(t).map(num);
        w = { k: 'exp', v1: a[0] ?? 0, v2: a[1] ?? 0, td1: a[2] ?? 0, tau1: a[3] ?? 0, td2: a[4] ?? 0, tau2: a[5] ?? 0 };
      } else if (/^(dc\(|\{|'|[-+.\d])/.test(t) || sc.params[t] !== undefined) {
        if (isNaN(dc)) dc = num(t);
      } else warn.push(`a source's "${t}" isn't read`);
    }
    if (isNaN(dc)) dc = w ? waveAt(w, 0) : 0;
    return { dc, ...(w ? { wave: w } : {}), ...(ac ? { ac } : {}) };
  };
  for (const l of local) {
    const low = l.toLowerCase(),
      tk = tokens(low),
      t0 = tk[0],
      type = t0[0];
    try {
      switch (type) {
        case 'r':
        case 'c':
        case 'l': {
          const rest = tk.slice(3).filter(t => !/^(ic|tc|tc1|tc2|m|temp|dtemp|noisy)=/.test(t));
          let v = rest.length ? num(rest[0].replace(/^(r|c|l|value)=/, '')) : NaN;
          // a resistor or capacitor given by a model: "R1 a b rmod 10k"
          if (isNaN(v) && rest.length > 1) v = num(rest[1]);
          if (!isFinite(v)) throw new Error('has no value');
          out.push({ type, name: name(t0), nodes: [node(tk[1]), node(tk[2])], value: v });
          break;
        }
        case 'k': {
          const k = num(tk[tk.length - 1].replace(/^k=/, ''));
          const ls = tk.slice(1, -1).map(name);
          out.push({ type, name: name(t0), nodes: [], value: k, ctl: ls });
          break;
        }
        case 'v':
        case 'i':
          out.push({ type, name: name(t0), nodes: [node(tk[1]), node(tk[2])], ...wave(tk.slice(3)) });
          break;
        case 'e':
        case 'g': {
          const rest = after3(low);
          const vm = /^value\s*=\s*(.*)$/i.exec(rest) ?? /^(?:value)?\s*(\{.*\})\s*$/i.exec(rest);
          if (vm) {
            out.push({
              type,
              name: name(t0),
              nodes: [node(tk[1]), node(tk[2])],
              expr: scoped(compile(parseExpr(vm[1]), sc.params), node, name),
              out: type === 'e' ? 'v' : 'i',
            });
          } else if (/^poly/.test(rest)) {
            const e = poly(rest, type === 'e' ? 'v' : 'i', 'v');
            out.push({ type, name: name(t0), nodes: [node(tk[1]), node(tk[2])], expr: scoped(compile(parseExpr(e), sc.params), node, name), out: type === 'e' ? 'v' : 'i' });
          } else
            out.push({
              type,
              name: name(t0),
              nodes: [node(tk[1]), node(tk[2]), node(tk[3]), node(tk[4])],
              value: num(tk[5]),
            });
          break;
        }
        case 'f':
        case 'h':
          if (/^poly/.test(after3(low))) {
            const e = poly(after3(low), type === 'h' ? 'v' : 'i', 'i');
            out.push({ type, name: name(t0), nodes: [node(tk[1]), node(tk[2])], expr: scoped(compile(parseExpr(e), sc.params), node, name), out: type === 'h' ? 'v' : 'i' });
            break;
          }
          out.push({ type, name: name(t0), nodes: [node(tk[1]), node(tk[2])], ctl: [name(tk[3])], value: num(tk[4]) });
          break;
        case 'b': {
          const rest = after3(low),
            m = /^([vi])\s*=\s*(.*)$/.exec(rest);
          if (!m) throw new Error('needs V= or I=');
          out.push({
            type,
            name: name(t0),
            nodes: [node(tk[1]), node(tk[2])],
            expr: scoped(compile(parseExpr(m[2]), sc.params), node, name),
            out: m[1] as 'v' | 'i',
          });
          break;
        }
        case 'd':
          out.push({ type, name: name(t0), nodes: [node(tk[1]), node(tk[2])], model: model(tk[3]), inst: instVals(tk.slice(4), num) });
          break;
        case 'q': {
          // Q c b e [s] model [area]: the model is the first token that names one
          let mi = 4;
          if (!sc.models.has(tk[4]) && sc.models.has(tk[5] ?? '')) mi = 5;
          out.push({
            type,
            name: name(t0),
            nodes: tk.slice(1, mi).map(node),
            model: model(tk[mi]),
            inst: instVals(tk.slice(mi + 1), num),
          });
          break;
        }
        case 'm':
          out.push({ type, name: name(t0), nodes: tk.slice(1, 5).map(node), model: model(tk[5]), inst: instVals(tk.slice(6), num) });
          break;
        case 'j':
          out.push({ type, name: name(t0), nodes: tk.slice(1, 4).map(node), model: model(tk[4]), inst: instVals(tk.slice(5), num) });
          break;
        case 's':
          out.push({
            type,
            name: name(t0),
            nodes: tk.slice(1, 5).map(node),
            model: model(tk[5]),
            on: tk.slice(6).includes('on'),
          });
          break;
        case 'w':
          out.push({ type, name: name(t0), nodes: tk.slice(1, 3).map(node), ctl: [name(tk[3])], model: model(tk[4]), on: tk.slice(5).includes('on') });
          break;
        case 'x': {
          // nodes, then the subcircuit's name, then name=value pairs
          let si = tk.length - 1;
          while (si > 1 && tk[si].includes('=')) si--;
          if (tk[si] === 'params:') si--;
          const subName = tk[si],
            sub = sc.subs.get(subName);
          if (!sub) throw new Error(`no subcircuit named ${subName}`);
          const actual = tk.slice(1, si);
          if (actual.length !== sub.ports.length)
            throw new Error(`gives ${actual.length} nodes, but ${subName} has ${sub.ports.length}`);
          // parameters: the subcircuit's defaults, overridden by the instance's, each worked out in order
          const given: Record<string, string> = {};
          for (const t of tk.slice(si + 1)) {
            const eq = t.indexOf('=');
            if (eq > 0) given[t.slice(0, eq).replace(/^params:/, '')] = t.slice(eq + 1);
          }
          const params: Record<string, number> = { ...sc.params };
          for (const [k] of sub.defaults) if (given[k] !== undefined) params[k] = num(given[k]);
          for (const [k, v] of sub.defaults) if (given[k] === undefined) params[k] = evalParam(v, params);
          for (const [k, v] of Object.entries(given)) if (!(k in params)) params[k] = num(v);
          const map = new Map<string, string>();
          sub.ports.forEach((p, i) => map.set(p, node(actual[i])));
          expand(
            sub.lines,
            { prefix: `${name(t0)}.`, params, models: new Map(sc.models), subs: new Map(sc.subs), map },
            out,
            warn,
            depth + 1,
          );
          break;
        }
        default:
          warn.push(`${t0}: a "${type}" element isn't read`);
      }
    } catch (e) {
      throw new Error(`${sc.prefix}${t0}: ${(e as Error).message}`);
    }
  }
}

/** What follows a line's first three fields (name and two nodes): a B source's "V=…" or a source's "value=…". */
const after3 = (l: string) => /^\s*\S+\s+\S+\s+\S+\s*(.*)$/.exec(l)?.[1].trim() ?? '';

/** Instance values after a device's model name: a bare number is the area, and name=value pairs. */
function instVals(tk: string[], num: (t: string) => number): Record<string, number> {
  const o: Record<string, number> = {};
  for (const t of tk) {
    if (t === 'off') o.off = 1;
    else if (t.includes('=')) o[t.slice(0, t.indexOf('='))] = num(t.slice(t.indexOf('=') + 1));
    else if (/^[{\d.']/.test(t) && o.area === undefined) o.area = num(t);
  }
  return o;
}

/** An expression's controls with their node and source names put into the scope they were written in. */
function scoped(c: Compiled, node: (n: string) => string, name: (n: string) => string): Compiled {
  c.ctl = c.ctl.map(k =>
    k.k === 'v' ? { k: 'v', a: node(k.a), ...(k.b ? { b: node(k.b) } : {}) } : k.k === 'i' ? { k: 'i', src: name(k.src) } : k,
  );
  return c;
}

/** A source's value at time t (seconds), as ngspice works out SIN, PULSE, PWL and EXP. */
export function waveAt(w: Wave, t: number): number {
  switch (w.k) {
    case 'dc':
      return w.v;
    case 'sin': {
      if (t < w.td) return w.vo + w.va * Math.sin((w.ph * Math.PI) / 180);
      const tt = t - w.td;
      return w.vo + w.va * Math.exp(-tt * w.th) * Math.sin(2 * Math.PI * w.f * tt + (w.ph * Math.PI) / 180);
    }
    case 'pulse': {
      if (t < w.td) return w.v1;
      let tt = t - w.td;
      if (isFinite(w.per) && w.per > 0) tt %= w.per;
      const tr = w.tr || 1e-12,
        tf = w.tf || 1e-12;
      if (tt < tr) return w.v1 + ((w.v2 - w.v1) * tt) / tr;
      if (tt < tr + w.pw) return w.v2;
      if (tt < tr + w.pw + tf) return w.v2 + ((w.v1 - w.v2) * (tt - tr - w.pw)) / tf;
      return w.v1;
    }
    case 'pwl': {
      const { t: ts, v: vs } = w;
      if (!ts.length) return 0;
      if (t <= ts[0]) return vs[0];
      for (let i = 1; i < ts.length; i++)
        if (t <= ts[i]) return vs[i - 1] + ((vs[i] - vs[i - 1]) * (t - ts[i - 1])) / (ts[i] - ts[i - 1]);
      return vs[vs.length - 1];
    }
    case 'exp': {
      const tau1 = w.tau1 || 1e-12,
        tau2 = w.tau2 || 1e-12;
      let v = w.v1;
      if (t >= w.td1) v += (w.v2 - w.v1) * (1 - Math.exp(-(t - w.td1) / tau1));
      if (t >= w.td2) v += (w.v1 - w.v2) * (1 - Math.exp(-(t - w.td2) / tau2));
      return v;
    }
  }
}

export { spiceNumber };
