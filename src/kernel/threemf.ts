// 3MF, the format Bambu Studio, PrusaSlicer and MakerWorld use. Reads every object where the file puts it, as one mesh.
import { unzip } from '../shared/zip';
type T12 = number[];
const ONE: T12 = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const mul = (a: T12, b: T12): T12 => {
  const o = new Array(12);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 3; c++)
      o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c] + (r === 3 ? b[9 + c] : 0);
  return o;
};
const attr = (s: string, k: string) => new RegExp(`(?:^|[\\s:])${k}\\s*=\\s*["']([^"']*)["']`).exec(s)?.[1],
  mat = (s?: string): T12 => {
    const m = s?.trim().split(/\s+/).map(Number);
    return m && m.length === 12 && m.every(isFinite) ? m : ONE;
  };
interface Obj {
  v?: Float32Array;
  t?: Uint32Array;
  parts: { path: string; id: string; m: T12 }[];
}
const UNIT: Record<string, number> = {
  micron: 0.001,
  millimeter: 1,
  centimeter: 10,
  inch: 25.4,
  foot: 304.8,
  meter: 1000,
};
/** Every object in a 3MF file, placed where the file puts it, as one triangle list. */
export async function read3MF(buf: ArrayBuffer): Promise<Float32Array> {
  const z = unzip(buf),
    models = z.filter(e => /\.model$/i.test(e.name)),
    clean = (p: string) => p.replace(/^\/+/, '').toLowerCase(),
    root =
      models.find(e => /^\/?3d\/3dmodel\.model$/i.test(e.name)) ||
      models.find(e => !/objects\//i.test(e.name)) ||
      models[0];
  if (!root) throw new Error('That 3MF has no model in it.');
  const all = new Map<string, Obj>(),
    dec = new TextDecoder();
  let items: { path: string; id: string; m: T12 }[] = [],
    unit = 1;
  for (const e of models) {
    const s = dec.decode(await e.data()),
      path = clean(e.name),
      head = /<model\b[^>]*>/.exec(s)?.[0] || '';
    if (e === root) unit = UNIT[(attr(head, 'unit') || 'millimeter').toLowerCase()] ?? 1;
    const re = /<object\b([^>]*)>/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(s))) {
      const end = s.indexOf('</object>', re.lastIndex),
        id = attr(match[1], 'id') || '',
        type = attr(match[1], 'type'),
        body = s.slice(re.lastIndex, end < 0 ? s.length : end),
        o: Obj = { parts: [] };
      if (type && !/^(model|solidsupport)$/i.test(type)) continue;
      const v: number[] = [],
        t: number[] = [];
      let q: RegExpExecArray | null;
      const V = /<vertex\b([^>]*?)\/?>/g,
        F = /<triangle\b([^>]*?)\/?>/g,
        pick = /(?:^|\s)([xyz]|v[123])\s*=\s*["']([^"']*)["']/g,
        trio = (a: string, b: string, c: string, d: string): [number, number, number] => {
          let x = 0,
            y = 0,
            w = 0,
            match: RegExpExecArray | null;
          pick.lastIndex = 0;
          while ((match = pick.exec(a))) {
            if (match[1] === b) x = +match[2];
            else if (match[1] === c) y = +match[2];
            else if (match[1] === d) w = +match[2];
          }
          return [x, y, w];
        };
      while ((q = V.exec(body))) v.push(...trio(q[1], 'x', 'y', 'z'));
      while ((q = F.exec(body))) t.push(...trio(q[1], 'v1', 'v2', 'v3'));
      if (t.length) {
        o.v = Float32Array.from(v);
        o.t = Uint32Array.from(t);
      }
      for (const c of body.matchAll(/<component\b([^>]*?)\/?>/g))
        o.parts.push({
          path: clean(attr(c[1], 'path') || path),
          id: attr(c[1], 'objectid') || '',
          m: mat(attr(c[1], 'transform')),
        });
      all.set(path + '#' + id, o);
    }
    if (e === root)
      items = [...s.matchAll(/<item\b([^>]*?)\/?>/g)]
        .filter(match => attr(match[1], 'printable') !== '0')
        .map(match => ({
          path: clean(attr(match[1], 'path') || path),
          id: attr(match[1], 'objectid') || '',
          m: mat(attr(match[1], 'transform')),
        }));
  }
  if (!items.length)
    items = [...all.keys()]
      .filter(k => all.get(k)!.t)
      .map(k => ({ path: k.split('#')[0], id: k.split('#')[1], m: ONE }));
  const out: Float32Array[] = [];
  let budget = 30e6;
  const add = (i: { path: string; id: string; m: T12 }, deep: number) => {
    const o = all.get(i.path + '#' + i.id);
    if (!o || deep > 8) return;
    if (o.v && o.t) {
      if ((budget -= o.t.length / 3) < 0) throw new Error('That 3MF is too big to open here.');
      const p = new Float32Array(o.t.length * 3),
        m = i.m;
      o.t.forEach((k, j) => {
        const x = o.v![k * 3],
          y = o.v![k * 3 + 1],
          w = o.v![k * 3 + 2];
        for (let c = 0; c < 3; c++) p[j * 3 + c] = (x * m[c] + y * m[3 + c] + w * m[6 + c] + m[9 + c]) * unit;
      });
      out.push(p);
    }
    for (const c of o.parts) add({ ...c, m: mul(c.m, i.m) }, deep + 1);
  };
  items.forEach(i => add(i, 0));
  const n = out.reduce((a, p) => a + p.length, 0);
  if (!n) throw new Error('That 3MF has no model in it.');
  const r = new Float32Array(n);
  let o = 0;
  for (const p of out) {
    r.set(p, o);
    o += p.length;
  }
  return r;
}
