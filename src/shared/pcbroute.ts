// A single-sided circuit board router in the manner of a 1970s hand layout: copper on one side, parts on the other,
// and a wire link where a trace can't get through. Runs on a fine grid with A*, keeping every trace its net's
// clearance from foreign copper (more for high voltage) and wide enough for the current it carries.

export interface Pad {
  id: string;
  net: number;
  x: number;
  y: number;
  d: number;
  drill: number;
  label?: string;
  part?: string;
  off?: boolean;
  jump?: boolean;
  /** under a socket body: no wire link can start here */ sock?: boolean;
}
/** One net to route: its name and trace width (mm). */
export interface NetInfo {
  name: string;
  w: number;
  clr: number;
  v?: number;
  i?: number;
}
/** What the router needs: pads, nets, the board outline, routing grid, trace width and clearance (mm), and options. */
export interface RouteIn {
  pads: Pad[];
  nets: NetInfo[];
  box: [number, number, number, number];
  grid?: number;
  base: { w: number; clr: number };
  pour?: number | null;
  jumpers?: boolean;
  passes?: number;
  /** Part bodies (x, y, radius) that wire links can't land in. */ keepout?: [number, number, number][];
}
/** One routed copper trace: its net, width (mm) and path. */
export interface Trace {
  net: number;
  w: number;
  pts: [number, number][];
}
/** A wire link where copper couldn't get through: its net and the two pads it joins. */
export interface Jumper {
  net: number;
  a: Pad;
  b: Pad;
  /** 'copper': an insulated wire on the copper side, where a link can't land outside a socket */ side?:
    'parts' | 'copper';
}
/** The routed board: traces, jumper links, pads, connections left unrouted, ground pour areas, and how long it took. */
export interface RouteOut {
  traces: Trace[];
  jumpers: Jumper[];
  pads: Pad[];
  unrouted: { net: number; a: Pad; b: Pad }[];
  pour: [number, number, number, number][];
  conns: number;
  ms: number;
  tooClose: [Pad, Pad][];
}

/** IPC-2221 table 6-1: least spacing for a voltage between conductors. Column B4 for a bare board (external, uncoated, sea level), A6 for one with a conformal coat or lacquer. */
export function ipcClearance(v: number, coated = false) {
  const a = Math.abs(v);
  if (coated) return a <= 100 ? 0.13 : a <= 300 ? 0.4 : a <= 500 ? 0.8 : 0.8 + (a - 500) * 0.00305;
  return a <= 15
    ? 0.13
    : a <= 30
      ? 0.25
      : a <= 50
        ? 0.4
        : a <= 100
          ? 0.5
          : a <= 170
            ? 0.8
            : a <= 300
              ? 1.25
              : a <= 500
                ? 2.5
                : 2.5 + (a - 500) * 0.005;
}
/** IPC-2221 trace width for a current, external layer, 1 oz copper (35 µm), 10 °C rise: I = 0.048 ΔT^0.44 A^0.725 (A in square mils). */
export function ipcWidth(i: number, rise = 10, oz = 1) {
  if (!(i > 0)) return 0;
  const area = Math.pow(i / (0.048 * Math.pow(rise, 0.44)), 1 / 0.725);
  return (area / (1.378 * oz)) * 0.0254;
}

class Heap {
  k: Float64Array;
  v: Int32Array;
  n = 0;
  constructor(cap: number) {
    this.k = new Float64Array(cap);
    this.v = new Int32Array(cap);
  }
  push(key: number, val: number) {
    if (this.n >= this.k.length) {
      const k = new Float64Array(this.k.length * 2),
        v = new Int32Array(this.k.length * 2);
      k.set(this.k);
      v.set(this.v);
      this.k = k;
      this.v = v;
    }
    let i = this.n++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.k[p] <= key) break;
      this.k[i] = this.k[p];
      this.v[i] = this.v[p];
      i = p;
    }
    this.k[i] = key;
    this.v[i] = val;
  }
  pop() {
    const top = this.v[0],
      key = this.k[--this.n],
      val = this.v[this.n];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.n) break;
      if (c + 1 < this.n && this.k[c + 1] < this.k[c]) c++;
      if (this.k[c] >= key) break;
      this.k[i] = this.k[c];
      this.v[i] = this.v[c];
      i = c;
    }
    this.k[i] = key;
    this.v[i] = val;
    return top;
  }
}

/** Routes a single-sided board the way a 1970s hand layout would, using jumpers where it must. */
export function route(o: RouteIn): RouteOut {
  const t0 = Date.now(),
    g = o.grid ?? 0.25,
    [bx0, by0, bx1, by1] = o.box,
    W = Math.ceil((bx1 - bx0) / g) + 1,
    H = Math.ceil((by1 - by0) / g) + 1,
    N = W * H;
  const ci = (x: number) => Math.max(0, Math.min(W - 1, Math.round((x - bx0) / g))),
    cj = (y: number) => Math.max(0, Math.min(H - 1, Math.round((y - by0) / g))),
    X = (k: number) => bx0 + (k % W) * g,
    Y = (k: number) => by0 + Math.floor(k / W) * g;
  const nets = o.nets,
    base = o.base,
    clr = (n: number) => Math.max(base.clr, nets[n]?.clr ?? base.clr),
    wid = (n: number) => Math.max(base.w, nets[n]?.w ?? base.w),
    extra = (n: number) => Math.max(0, (wid(n) - base.w) / 2) + Math.max(0, clr(n) - base.clr);
  const edge = Math.ceil(1.2 / g); // keep copper this far inside the board edge
  // connections: a minimum spanning tree over each net's pads
  const byNet = new Map<number, Pad[]>();
  for (const pad of o.pads) if (pad.net >= 0) byNet.set(pad.net, [...(byNet.get(pad.net) ?? []), pad]);
  const conns: { net: number; a: Pad; b: Pad; len: number }[] = [];
  for (const [net, ps] of byNet) {
    if (ps.length < 2) continue;
    const inT = new Set([0]);
    while (inT.size < ps.length) {
      let best: [number, number, number] | null = null;
      for (const i of inT)
        for (let j = 0; j < ps.length; j++)
          if (!inT.has(j)) {
            const d = Math.hypot(ps[i].x - ps[j].x, ps[i].y - ps[j].y);
            if (!best || d < best[2]) best = [i, j, d];
          }
      inT.add(best![1]);
      conns.push({ net, a: ps[best![0]], b: ps[best![1]], len: best![2] });
    }
  }
  const tooClose: [Pad, Pad][] = [];
  for (let i = 0; i < o.pads.length; i++)
    for (let j = i + 1; j < o.pads.length; j++) {
      const pad = o.pads[i],
        b = o.pads[j];
      if (pad.net === b.net && pad.net >= 0) continue;
      if (Math.hypot(pad.x - b.x, pad.y - b.y) < (pad.d + b.d) / 2 + Math.max(clr(pad.net), clr(b.net)) - 1e-6)
        tooClose.push([pad, b]);
    }
  const D8 = [1, -1, W, -W, W + 1, W - 1, -W + 1, -W - 1],
    C8 = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];

  type State = {
    own: Int32Array;
    cu: Int32Array;
    traces: Trace[];
    jumpers: Jumper[];
    jpads: Pad[];
    fail: typeof conns;
  };
  const disc = (arr: Int32Array, k: number, r: number, net: number) => {
    const i0 = k % W,
      j0 = Math.floor(k / W),
      R = Math.ceil(r),
      r2 = r * r;
    for (let dj = -R; dj <= R; dj++) {
      const j = j0 + dj;
      if (j < 0 || j >= H) continue;
      for (let di = -R; di <= R; di++) {
        if (di * di + dj * dj > r2) continue;
        const i = i0 + di;
        if (i < 0 || i >= W) continue;
        const q = j * W + i,
          v = arr[q];
        arr[q] = v === -1 || v === net ? net : -2;
      }
    }
  };
  const fresh = (): State => {
    const own = new Int32Array(N).fill(-1),
      cu = new Int32Array(N).fill(-1);
    for (let k = 0; k < N; k++) {
      const i = k % W,
        j = Math.floor(k / W);
      if (i < edge || j < edge || i >= W - edge || j >= H - edge) own[k] = -2;
    }
    for (const pad of o.pads) {
      const k = cj(pad.y) * W + ci(pad.x),
        pn = pad.net < 0 ? -2 : pad.net;
      disc(cu, k, pad.d / 2 / g, pn);
      disc(own, k, (pad.d / 2 + clr(pad.net) + base.w / 2) / g, pn);
    }
    return { own, cu, traces: [], jumpers: [], jpads: [], fail: [] };
  };
  const lay = (s: State, net: number, path: number[]) => {
    const w = wid(net),
      rc = w / 2 / g,
      rs = (w / 2 + clr(net) + base.w / 2) / g;
    for (const k of path) {
      disc(s.cu, k, rc, net);
      disc(s.own, k, rs, net);
    }
    // straight runs and 45° runs become single segments, so the artwork is clean
    const clean: [number, number][] = [[X(path[0]), Y(path[0])]];
    for (let i = 1; i < path.length - 1; i++)
      if (path[i + 1] - path[i] !== path[i] - path[i - 1]) clean.push([X(path[i]), Y(path[i])]);
    if (path.length > 1) clean.push([X(path[path.length - 1]), Y(path[path.length - 1])]);
    if (clean.length >= 2) s.traces.push({ net, w, pts: clean });
  };
  /** Foreign copper (with clearance) grown by e cells: a chamfer distance transform. */
  const dT = new Float32Array(N),
    okA = new Uint8Array(N);
  const grown = (own: Int32Array, net: number, e: number, win: [number, number, number, number]) => {
    if (e <= 0) return null;
    const [wi0, wj0, wi1, wj1] = win,
      d = dT;
    for (let j = wj0; j <= wj1; j++)
      for (let i = wi0; i <= wi1; i++) {
        const k = j * W + i;
        d[k] = own[k] !== -1 && own[k] !== net ? 0 : 1e9;
      }
    for (let j = wj0; j <= wj1; j++)
      for (let i = wi0; i <= wi1; i++) {
        const k = j * W + i;
        let v = d[k];
        if (i > wi0) v = Math.min(v, d[k - 1] + 1);
        if (j > wj0) {
          v = Math.min(v, d[k - W] + 1);
          if (i > wi0) v = Math.min(v, d[k - W - 1] + 1.414);
          if (i < wi1) v = Math.min(v, d[k - W + 1] + 1.414);
        }
        d[k] = v;
      }
    for (let j = wj1; j >= wj0; j--)
      for (let i = wi1; i >= wi0; i--) {
        const k = j * W + i;
        let v = d[k];
        if (i < wi1) v = Math.min(v, d[k + 1] + 1);
        if (j < wj1) {
          v = Math.min(v, d[k + W] + 1);
          if (i < wi1) v = Math.min(v, d[k + W + 1] + 1.414);
          if (i > wi0) v = Math.min(v, d[k + W - 1] + 1.414);
        }
        d[k] = v;
      }
    for (let j = wj0; j <= wj1; j++)
      for (let i = wi0; i <= wi1; i++) {
        const k = j * W + i;
        okA[k] = d[k] < e ? 1 : 0;
      }
    return okA;
  };
  // a soft cost near every pad, so traces of other nets don't hug a pin and seal it in
  const soft = new Float32Array(N);
  for (const p of o.pads) {
    const R = (p.d / 2 + 3) / g,
      k0 = cj(p.y) * W + ci(p.x),
      i0 = k0 % W,
      j0 = Math.floor(k0 / W),
      Rc = Math.ceil(R);
    for (let dj = -Rc; dj <= Rc; dj++)
      for (let di = -Rc; di <= Rc; di++) {
        const dd = Math.hypot(di, dj);
        if (dd > R) continue;
        const i = i0 + di,
          j = j0 + dj;
        if (i < 0 || j < 0 || i >= W || j >= H) continue;
        soft[j * W + i] += 1 - dd / R;
      }
  }
  const gS = new Float64Array(N),
    from = new Int32Array(N),
    seen = new Uint32Array(N);
  let stamp = 0;
  /** A* from pad a to pad b. With 'cross', foreign copper may be crossed at a cost (for wire links); pads never. */
  const astar = (s: State, net: number, pad: Pad, b: Pad, cross = false, wide = false): number[] | null => {
    stamp++;
    const sk = cj(pad.y) * W + ci(pad.x),
      tk = cj(b.y) * W + ci(b.x),
      ti = tk % W,
      tj = Math.floor(tk / W),
      si = sk % W,
      sj = Math.floor(sk / W),
      rB = Math.max(0.5, b.d / 2 / g - 0.5);
    // search within a window around the two pads first; the whole board only if that fails
    const mg = wide ? 1e9 : Math.round(30 / g),
      win: [number, number, number, number] = [
        Math.max(0, Math.min(si, ti) - mg),
        Math.max(0, Math.min(sj, tj) - mg),
        Math.min(W - 1, Math.max(si, ti) + mg),
        Math.min(H - 1, Math.max(sj, tj) + mg),
      ];
    const ex = extra(net) / g,
      ok = grown(s.own, net, ex, win),
      relief = (b.d / 2 + extra(net) + wid(net)) / g,
      rel2 = relief * relief;
    const hh = (k: number) => {
      const di = Math.abs((k % W) - ti),
        dj = Math.abs(Math.floor(k / W) - tj);
      return Math.max(di, dj) + 0.414 * Math.min(di, dj);
    };
    const heap = new Heap(4096);
    gS[sk] = 0;
    from[sk] = -1;
    seen[sk] = stamp;
    heap.push(hh(sk), sk);
    let budget = N * 4;
    while (heap.n && budget-- > 0) {
      const fk = heap.k[0],
        u = heap.pop(),
        gu = gS[u];
      if (fk > gu + hh(u) + 1e-6) continue;
      const ui = u % W,
        uj = Math.floor(u / W);
      if ((ui - ti) ** 2 + (uj - tj) ** 2 <= rB * rB) {
        const path: number[] = [];
        for (let k = u; k !== -1; k = from[k]) path.push(k);
        return path.reverse();
      }
      const pd = from[u] >= 0 ? u - from[u] : 0;
      for (let q = 0; q < 8; q++) {
        const v = u + D8[q],
          vi = v % W,
          vj = (v - vi) / W;
        if (v < 0 || v >= N || Math.abs(vi - ui) > 1 || vi < win[0] || vi > win[2] || vj < win[1] || vj > win[3])
          continue;
        const ow = s.own[v];
        let c = C8[q];
        const near = (vi - ti) ** 2 + (vj - tj) ** 2 <= rel2 || (vi - si) ** 2 + (vj - sj) ** 2 <= rel2,
          foreign = (ow !== -1 && ow !== net) || (!near && ok && ok[v] === 1);
        if (foreign) {
          if (!cross || s.cu[v] === -2 || isPadCell(s, v, net)) continue;
          c += 25;
        } else if (s.cu[v] === net) c *= 0.6;
        if (!near) c += 1.5 * soft[v];
        if (pd && D8[q] !== pd) c += 0.35;
        const ng = gu + c;
        if (seen[v] !== stamp || ng < gS[v]) {
          seen[v] = stamp;
          gS[v] = ng;
          from[v] = u;
          heap.push(ng + hh(v), v);
        }
      }
    }
    return wide ? null : astar(s, net, pad, b, cross, true);
  };
  const padAt = new Int32Array(N).fill(-1);
  o.pads.forEach(pad => {
    const k = cj(pad.y) * W + ci(pad.x),
      R = Math.ceil((pad.d / 2 + base.clr) / g);
    for (let dj = -R; dj <= R; dj++)
      for (let di = -R; di <= R; di++) {
        if (di * di + dj * dj > R * R) continue;
        const q = k + dj * W + di;
        if (q >= 0 && q < N) padAt[q] = pad.net === -1 ? -3 : padAt[q] === -1 || padAt[q] === pad.net ? pad.net : -3;
      }
  });
  const isPadCell = (s: State, v: number, net: number) => {
    const p = padAt[v];
    if (p !== -1 && p !== net) return true;
    for (const pad of s.jpads)
      if (pad.net !== net && Math.hypot(X(v) - pad.x, Y(v) - pad.y) < pad.d / 2 + base.clr) return true;
    return false;
  };
  // wire links over the traces that are in the way, the way single-sided boards of the era did it
  const links = (s: State) => {
    const unrouted: RouteOut['unrouted'] = [];
    if (o.jumpers !== false)
      for (const c of s.fail) {
        const p = astar(s, c.net, c.a, c.b, true);
        if (!p) {
          unrouted.push(c);
          continue;
        }
        const free = (k: number) => {
            const ow = s.own[k];
            return ow === -1 || ow === c.net;
          },
          padOk = (k: number) => {
            for (const [kx, ky, kr] of o.keepout ?? [])
              if (Math.hypot(X(k) - kx, Y(k) - ky) < kr + jd / 2) return false;
            for (const pad of o.pads)
              if (Math.hypot(X(k) - pad.x, Y(k) - pad.y) < (pad.d + jd) / 2 + clr(c.net)) return false;
            const R = (jd / 2 + clr(c.net)) / g,
              i0 = k % W,
              j0 = Math.floor(k / W),
              Rc = Math.ceil(R);
            for (let dj = -Rc; dj <= Rc; dj++)
              for (let di = -Rc; di <= Rc; di++) {
                if (di * di + dj * dj > R * R) continue;
                const i = i0 + di,
                  j = j0 + dj;
                if (i < 0 || j < 0 || i >= W || j >= H) return false;
                const cu = s.cu[j * W + i];
                if (cu !== -1 && cu !== c.net) return false;
              }
            return !isPadCell(s, k, c.net);
          };
        const segs: number[][] = [],
          linkL: [number | Pad, number | Pad][] = [];
        let cur: number[] = [],
          i = 0,
          okAll = true,
          first = true;
        while (i < p.length) {
          if (free(p[i])) {
            cur.push(p[i]);
            i++;
            continue;
          }
          let a = cur.length - 1;
          while (a >= 0 && !padOk(cur[a])) a--;
          let e = i;
          while (e < p.length && !free(p[e])) e++;
          let b = e;
          while (b < p.length && !(free(p[b]) && padOk(p[b]))) b++;
          // no room for a link pad: the link starts or ends in the part's own pad
          const from: number | Pad | null = a >= 0 ? cur[a] : first ? c.a : null,
            to: number | Pad | null = b < p.length ? p[b] : c.b;
          if (from === null || to === null) {
            okAll = false;
            break;
          }
          if (a >= 0) {
            const kept = cur.slice(0, a + 1);
            if (kept.length > 1) segs.push(kept);
          }
          linkL.push([from, to]);
          if (b >= p.length) {
            cur = [];
            break;
          }
          cur = [p[b]];
          i = b + 1;
          first = false;
        }
        if (!okAll) {
          unrouted.push(c);
          continue;
        }
        if (cur.length > 1) segs.push(cur);
        for (const sg of segs) lay(s, c.net, sg);
        for (const [ka, kb] of linkL) {
          const mk = (k: number | Pad): Pad => {
            if (typeof k !== 'number') return k;
            const pad: Pad = {
              id: `J${s.jumpers.length + 1}${s.jpads.length % 2 ? 'b' : 'a'}`,
              net: c.net,
              x: X(k),
              y: Y(k),
              d: jd,
              drill: jdr,
              jump: true,
            };
            disc(s.cu, k, jd / 2 / g, c.net);
            disc(s.own, k, (jd / 2 + clr(c.net) + base.w / 2) / g, c.net);
            s.jpads.push(pad);
            return pad;
          };
          const pa = mk(ka),
            pb = mk(kb);
          s.jumpers.push({ net: c.net, a: pa, b: pb, side: pa.sock || pb.sock ? 'copper' : 'parts' });
        }
      }
    else unrouted.push(...s.fail);
    return unrouted;
  };
  const jd = 2.2,
    jdr = 0.8;
  const run = (order: typeof conns) => {
    const s = fresh();
    for (const c of order) {
      const p = astar(s, c.net, c.a, c.b);
      if (p) lay(s, c.net, p);
      else s.fail.push(c);
    }
    const un = links(s);
    return { s, un, score: un.length * 1000 + s.jumpers.length };
  };
  const byLen = [...conns].sort((a, b) => +!!(b.a.sock || b.b.sock) - +!!(a.a.sock || a.b.sock) || a.len - b.len);
  let best = run(byLen),
    fails = best.s.fail;
  // rip up and retry: what failed goes first, which moves the conflict elsewhere, often somewhere a wire link can fix
  for (let pass = 1; pass < (o.passes ?? 5) && best.score >= 1; pass++) {
    const failed = new Set(fails),
      rest = byLen.filter(c => !failed.has(c)),
      t = run(pass % 2 ? [...fails, ...rest] : [...[...fails].reverse(), ...rest]);
    fails = [...new Set([...fails, ...t.s.fail])];
    if (t.score < best.score) best = t;
  }
  const unrouted = best.un;
  // ground fill: spare copper left on the ground net, which also means less to etch away
  const pour: [number, number, number, number][] = [];
  if (o.pour != null && o.pour >= 0) {
    const gn = o.pour,
      s = best.s,
      keep = new Uint8Array(N),
      q: number[] = [];
    for (let k = 0; k < N; k++)
      if (s.cu[k] === gn) {
        keep[k] = 2;
        q.push(k);
      }
    const can = (k: number) => {
      const ow = s.own[k];
      return (ow === -1 || ow === gn) && s.cu[k] !== -2;
    };
    while (q.length) {
      const k = q.pop()!;
      for (const d of [1, -1, W, -W]) {
        const v = k + d;
        if (v < 0 || v >= N || keep[v] || Math.abs((v % W) - (k % W)) > 1 || !can(v)) continue;
        keep[v] = 1;
        q.push(v);
      }
    }
    for (let j = 0; j < H; j++) {
      let i = 0;
      while (i < W) {
        if (keep[j * W + i] !== 1) {
          i++;
          continue;
        }
        const a = i;
        while (i < W && keep[j * W + i] === 1) i++;
        pour.push([bx0 + (a - 0.5) * g, by0 + (j - 0.5) * g, bx0 + (i - 0.5) * g, by0 + (j + 0.5) * g]);
      }
    }
  }
  return {
    traces: best.s.traces,
    jumpers: best.s.jumpers,
    pads: [...o.pads, ...best.s.jpads],
    unrouted,
    pour: mergeRects(pour),
    conns: conns.length,
    ms: Date.now() - t0,
    tooClose,
  };
}
/** Stacks row runs that line up into taller rectangles. */
function mergeRects(r: [number, number, number, number][]) {
  const open = new Map<string, [number, number, number, number]>(),
    out: [number, number, number, number][] = [];
  r.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  for (const x of r) {
    const key = `${x[0].toFixed(3)}|${x[2].toFixed(3)}`,
      o = open.get(key);
    if (o && Math.abs(o[3] - x[1]) < 1e-6) o[3] = x[3];
    else {
      if (o) out.push(o);
      open.set(key, [...x]);
    }
  }
  return [...out, ...open.values()];
}
