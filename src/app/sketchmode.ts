// Flat drawing on the mat or on any flat face. Lines snap to ends, middles, centres and the part underneath;
// type a size at any moment to make it exact. Closed areas fill in by themselves.
import * as THREE from 'three';
import { docStore, matrixOf, make, snap, tidy, tidy3, toV3, fmt, unitFactor } from './store';
import { viewport, css } from './view';
import { icon } from './icons';
import { evalExpr, namesIn } from '../shared/expr';
import { docNames, relinkSketch } from './named';
import { regionsOf, arcFrom3, inside } from '../shared/sketch2d';
import { mapNode } from '../shared/history';
import { inside as within, ownerOf } from './sketch/nested';
import { toast, setTool } from './tools';
import { heightOp } from './tools/ops';
import { Edges, Wire, wand, fit, flatten } from '../shared/trace';
import { picture, pixels, repaint } from './picture';
import type { Entity, V2, V3, Quat, Node, Pic } from '../shared/types';
import { pointOn, sampleCurve, slopeOn, rangeOf, isLoop } from '../shared/curves';
import {
  trim,
  extend,
  fillet,
  offset,
  mirror,
  polygon,
  slot,
  centreRect,
  tangentArc,
  projected,
  type Edited,
} from './sketch/edit';
import {
  KINDS,
  isSize,
  offers,
  refsOf,
  withoutEntities,
  type Constraint,
  type Pick,
  type PointRef,
} from './sketch/constraints';
import {
  addRule,
  changeSize,
  freedom,
  measure,
  pointAt,
  sizesFor,
  solve,
  type Drag,
  type Freedom,
} from './sketch/solver';

type Tool =
  | 'line'
  | 'rect'
  | 'crect'
  | 'circle'
  | 'arc'
  | 'tarc'
  | 'spline'
  | 'ellipse'
  | 'polygon'
  | 'slot'
  | 'trim'
  | 'extend'
  | 'fillet'
  | 'pick'
  | 'axis'
  | 'magnet'
  | 'wand'
  | 'scale'
  | 'sheet';
/** Tools that act on what is clicked rather than drawing from points. */
const EDITS: Tool[] = ['trim', 'extend', 'fillet'];
interface Past {
  e: Entity[];
  t: V2[];
  p: Pic | null;
  c: Constraint[];
}
interface Snap {
  p: V2;
  what: string;
  /** The entity whose point was snapped to, for rules made while drawing. */
  of?: number;
  hx?: V2;
  hy?: V2;
}
/** The points of an entity that can be dragged: ends, centres, an arc's middle (m), a spline's fit points (p0, p1…)
 *  and an ellipse's two axis ends (ex, ey). */
type Handle = 'a' | 'b' | 'c' | 'm' | 'ex' | 'ey' | `p${number}`;
function handlesOf(e: Entity): [Handle, V2][] {
  if (e.t === 'circle') return [['c', e.c]];
  if (e.t === 'spline') return e.p.map((p, k) => [`p${k}`, p] as [Handle, V2]);
  if (e.t === 'ellipse')
    return [
      ['c', e.c],
      ['ex', pointOn(e, 0)],
      ['ey', pointOn(e, Math.PI / 2)],
    ];
  if (e.t === 'line')
    return [
      ['a', e.a],
      ['b', e.b],
    ];
  const q = arcFrom3(e.a, e.m, e.b);
  return [['a', e.a], ['b', e.b], ['m', e.m], ...(q ? [['c', q.c] as ['c', V2]] : [])];
}
/** An entity with every point moved by f, and its sizes (radii) times k. */
function mapPoints(e: Entity, f: (p: V2) => V2, k = 1): Entity {
  if (e.t === 'line') return { ...e, a: f(e.a), b: f(e.b) };
  if (e.t === 'arc') return { ...e, a: f(e.a), m: f(e.m), b: f(e.b) };
  if (e.t === 'circle') return { ...e, c: f(e.c), r: e.r * k };
  if (e.t === 'spline') return { ...e, p: e.p.map(f) };
  return { ...e, c: f(e.c), rx: e.rx * k, ry: e.ry * k };
}
/** An ellipse from its centre, the end of its first axis, and a point the second axis reaches. */
function ellipseFrom(c: V2, major: V2, minor: V2): Extract<Entity, { t: 'ellipse' }> | null {
  const rx = Math.hypot(major[0] - c[0], major[1] - c[1]);
  if (rx < 1e-3) return null;
  const u = [(major[0] - c[0]) / rx, (major[1] - c[1]) / rx],
    ry = Math.abs(u[0] * (minor[1] - c[1]) - u[1] * (minor[0] - c[0]));
  if (ry < 1e-3) return null;
  return { t: 'ellipse', c, rx: tidy(rx), ry: tidy(ry), rot: Math.atan2(u[1], u[0]) };
}
const dist2 = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const same = (a: V2, b: V2) => dist2(a, b) < 1e-4;
const tidy2 = (p: V2): V2 => [tidy(p[0]), tidy(p[1])];

class Sketcher {
  on = false;
  tool: Tool = 'line';
  ents: Entity[] = [];
  toggles: V2[] = [];
  pos: V3 = [0, 0, 0];
  q: Quat = [0, 0, 0, 1];
  editing: string | null = null;
  /** The loft or sweep the sketch being edited belongs to, if it is one of its profiles or paths. */
  within: string | null = null;
  target: string | null = null;
  /** The rules the drawing keeps: shape rules (level, parallel, tangent…) and sizes. */
  cons: Constraint[] = [];
  /** What is picked in Edit: lines and curves, single points, or one rule. */
  picks: Pick[] = [];
  private pts: V2[] = [];
  /** How each point in pts was snapped, so drawing can make rules (a point put on the middle of a line stays there). */
  private ptSnaps: (Snap | null)[] = [];
  /** Sizes typed while drawing, turned into size rules on the entity just made (given its index). */
  private typedRules: ((first: number) => Constraint[]) | null = null;
  private cur: Snap | null = null;
  private dragRef: PointRef | null = null;
  private dragArc = -1;
  /** An ellipse axis end being dragged: changes that radius (and, for the first axis, the turn). */
  private dragAxis: { e: number; k: 'ex' | 'ey' } | null = null;
  private settledCache: { ents: Entity[]; cons: Constraint[]; f: Freedom } | null = null;
  /** The one line or curve picked, or -1. */
  get sel(): number {
    return this.picks.length === 1 && 'e' in this.picks[0] ? this.picks[0].e : -1;
  }
  set sel(i: number) {
    this.picks = i >= 0 ? [{ e: i }] : [];
  }
  /** How much freedom the drawing has left under its rules (worked out once per change). */
  get settled(): Freedom {
    const c = this.settledCache;
    if (c && c.ents === this.ents && c.cons === this.cons) return c.f;
    const f = freedom(this.ents, this.cons);
    this.settledCache = { ents: this.ents, cons: this.cons, f };
    return f;
  }
  private hot = -1;
  private hist: Past[] = [];
  private redoHist: Past[] = [];
  private typed = '';
  private g: THREE.Group | null = null;
  private m = new THREE.Matrix4();
  private inv = new THREE.Matrix4();
  private under: V2[] = [];
  /** The part's edges lying in the sketch, for projecting into it. */
  underEdges: { kind: string; a: V2; b: V2; m: V2; c?: V2; r?: number; poly: V2[] }[] = [];
  /** Settings of the drawing tools: polygon sides, corner radius, and offset distance (mm). */
  sides = 6;
  filletR = 2;
  offsetBy = 2;
  /** Whether the offset distance box is open. */
  offsetting = false;
  /** Where a tangent arc starts: the entity it carries on from, and the point. */
  private tarcFrom: { e: number; s: V2 } | null = null;
  private underLines: number[] = [];
  private dragPt: V2 | null = null;
  private camWas: { p: THREE.Vector3; t: THREE.Vector3 } | null = null;
  private hidden: string | null = null;

  // ---------- pictures and tracing ----------
  pic: Pic | null = null;
  private edges: Edges | null = null;
  private img: HTMLCanvasElement | null = null;
  private tex: THREE.CanvasTexture | null = null;
  private wire: Wire | null = null;
  private ink: V2[] = [];
  private live: V2[] = [];
  private pegs: { at: V2; ink: number }[] = [];
  private last: { raw: V2[][]; from: number } | null = null;
  /** Lasso settings, the same three Photoshop has, plus how closely curves are kept. */
  opt = { width: 14, contrast: 12, pegs: 55, tol: 30, detail: 50 };
  get traced() {
    return !!this.last;
  }
  get tracing() {
    return this.tool === 'magnet' && this.pegs.length > 0;
  }
  async setPic(p: Pic | null, keep = false) {
    if (keep) this.push();
    this.pic = p;
    this.edges = null;
    this.img = null;
    this.tex?.dispose();
    this.tex = null;
    this.unpeg();
    if (p) {
      this.img = await picture(p.src);
      this.tex = new THREE.CanvasTexture(this.img);
      this.tex.colorSpace = THREE.SRGBColorSpace;
      this.tex.anisotropy = 4;
    }
    this.draw();
    docStore.ping();
  }
  /** Lay a new picture down, as wide as the part under it or 100 mm. */
  async load(file: Blob) {
    try {
      const src = await repaint(file),
        canvas = await picture(src);
      let w = 100;
      if (this.under.length > 4) {
        const xs = this.under.map(p => p[0]);
        w = Math.max(10, Math.max(...xs) - Math.min(...xs));
      }
      await this.setPic({ src, x: 0, y: 0, w, px: canvas.width, py: canvas.height, fade: 0.9 }, true);
      this.frame(w);
      this.use('magnet');
      toast('Click an edge to start, then just move along it. The line clings by itself.');
    } catch (e: any) {
      toast(e?.message || "That picture couldn't be opened.", 'bad');
    }
  }
  private frame(w: number) {
    const p = this.pic!,
      z = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(...this.q)),
      up = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(...this.q)),
      o = this.world([p.x, p.y]),
      h = (w * p.py) / p.px,
      r = (Math.max(w / Math.min(1, viewport.cam.aspect), h) * 0.68) / Math.tan((viewport.cam.fov * Math.PI) / 360);
    if (Math.abs(z.z) > 0.99) z.addScaledVector(up, -0.0015).normalize();
    viewport.fly(o.clone().addScaledVector(z, r), o);
  }
  private get map() {
    return (this.edges ??= new Edges(pixels(this.img!)));
  }
  private toPx(p: V2): V2 {
    const k = this.pic!.px / this.pic!.w;
    return [(p[0] - this.pic!.x) * k + this.pic!.px / 2 - 0.5, (this.pic!.y - p[1]) * k + this.pic!.py / 2 - 0.5];
  }
  private toMM(p: V2): V2 {
    const k = this.pic!.w / this.pic!.px;
    return [this.pic!.x + (p[0] + 0.5 - this.pic!.px / 2) * k, this.pic!.y - (p[1] + 0.5 - this.pic!.py / 2) * k];
  }
  private inPic(p: V2) {
    return p[0] >= 0 && p[1] >= 0 && p[0] < this.pic!.px && p[1] < this.pic!.py;
  }
  private unpeg() {
    this.wire = null;
    this.ink = [];
    this.live = [];
    this.pegs = [];
  }
  /** How wide the search is, in picture pixels: the setting is in screen pixels, as in Photoshop. */
  private reach(at: V2) {
    return Math.max(2, Math.min(60, (this.opt.width * viewport.px(this.world(at)) * this.pic!.px) / this.pic!.w));
  }
  private cling(mm: V2): V2 {
    const q = this.toPx(mm);
    return (
      this.map.pull(q[0], q[1], this.reach(mm), this.opt.contrast / 100) ?? [
        Math.max(0, Math.min(this.pic!.px - 1, q[0])),
        Math.max(0, Math.min(this.pic!.py - 1, q[1])),
      ]
    );
  }
  private peg(px: V2) {
    this.pegs.push({ at: px, ink: this.ink.length });
    this.wire = new Wire(this.map, px);
    this.live = [];
  }
  private follow(mm: V2, straight = false) {
    if (!this.wire) return;
    const to = straight ? this.toPx(mm) : this.cling(mm),
      a = this.pegs[this.pegs.length - 1].at;
    if (straight) {
      this.live = [a, to];
      return;
    }
    this.live = this.wire.path(to);
    const every =
      Math.max(24, (130 - this.opt.pegs) * 1.4) *
      Math.max(0.4, (viewport.px(this.world(mm)) * this.pic!.px) / this.pic!.w);
    if (this.live.length > every) {
      const k = Math.floor(this.live.length * 0.6),
        at = this.live[k];
      this.ink.push(...this.live.slice(0, k));
      const rest = this.live.slice(k);
      this.peg(at);
      this.live = rest;
    }
  }
  private nearStart(x: number, y: number) {
    if (this.ink.length + this.live.length < 12 || !this.pegs.length) return false;
    const s = viewport.screen(this.world(this.toMM(this.pegs[0].at)));
    return Math.hypot(s.x - x, s.y - y) < 13;
  }
  /** Join back to the first anchor and turn the trace into lines and arcs. */
  closeTrace() {
    if (!this.tracing) return;
    if (this.ink.length + this.live.length < 12) {
      toast('Go a bit further round before closing it.');
      return;
    }
    if (this.live.length > 1) {
      this.ink.push(...this.live);
      this.peg(this.live[this.live.length - 1]);
    }
    this.ink.push(...this.wire!.path(this.pegs[0].at));
    const raw = this.ink.map(p => this.map.refine(p));
    this.unpeg();
    this.keep([raw]);
  }
  /** Photoshop's Backspace: pull out the last anchor and carry on from the one before. */
  unpin() {
    if (!this.pegs.length) return;
    this.pegs.pop();
    const b = this.pegs[this.pegs.length - 1];
    if (!b) {
      this.unpeg();
      this.draw();
      docStore.ping();
      return;
    }
    this.ink.length = b.ink;
    this.wire = new Wire(this.map, b.at);
    this.live = [];
    if (this.cur) this.follow(this.cur.p);
    this.draw();
    docStore.ping();
  }
  private keep(raw: V2[][]) {
    this.push();
    this.last = { raw, from: this.ents.length };
    const n = this.refit();
    if (!n) {
      this.ents = this.hist.pop()!.e;
      this.last = null;
      toast('Nothing to outline there. Try another spot, or change the tolerance.', 'bad');
      return;
    }
    const l = this.ents.slice(this.last.from),
      k = (t: string) => l.filter(e => e.t === t).length,
      w = [
        [k('line'), 'line'],
        [k('arc'), 'curve'],
        [k('circle'), 'circle'],
      ]
        .filter(x => x[0])
        .map(x => `${x[0]} ${x[1]}${x[0] === 1 ? '' : 's'}`)
        .join(', ');
    toast(`Traced as ${w}. Slide Detail to change how closely it follows.`);
    this.draw();
    docStore.ping();
  }
  /** Fit again with the current Detail setting. */
  refit(): number {
    const L = this.last;
    if (!L || !this.pic) return 0;
    const tol = 0.45 * 14 ** ((100 - this.opt.detail) / 100),
      ents = L.raw
        .flatMap(r => fit(r, tol))
        .map((e): Entity => {
          const m = mapPoints(e, p => tidy2(this.toMM(p)), this.pic!.w / this.pic!.px);
          return m.t === 'circle' ? { ...m, r: tidy(m.r) } : m;
        });
    this.ents = [...this.ents.slice(0, L.from), ...ents];
    this.cons = this.cons.filter(c => {
      const r = refsOf(c);
      return [...r.ents, ...r.pts.map(p => p.e)].every(i => i < L.from);
    });
    this.sel = -1;
    this.draw();
    return ents.length;
  }
  setOpt(k: keyof Sketcher['opt'], v: number) {
    this.opt[k] = v;
    if (k === 'detail') this.refit();
    if (this.tracing && this.cur) this.follow(this.cur.p);
    this.draw();
  }
  setFade(v: number) {
    if (this.pic) {
      this.pic = { ...this.pic, fade: v };
      this.draw();
    }
  }
  /** Two clicks and a real distance set the size of the picture, and of anything already drawn over it. */
  setReal(mm: number) {
    const [a, b] = this.pts;
    if (!this.pic || !b) return;
    if (!(mm > 0)) {
      toast('The distance has to be more than zero.', 'bad');
      return;
    }
    const k = mm / dist2(a, b),
      z = (p: V2): V2 => tidy2([a[0] + (p[0] - a[0]) * k, a[1] + (p[1] - a[1]) * k]);
    this.push();
    this.pic = { ...this.pic, w: this.pic.w * k, x: a[0] + (this.pic.x - a[0]) * k, y: a[1] + (this.pic.y - a[1]) * k };
    this.ents = this.ents.map(e => mapPoints(e, z, k));
    this.cons = this.cons.map(c => (isSize(c) && c.t !== 'angle' ? { ...c, v: c.v * k } : c));
    this.use('magnet');
    this.frame(this.pic.w);
    toast(`The picture is now true to size: ${fmt(this.pic.w)} ${docStore.doc.units} across.`);
  }
  /** Four corners of a real sheet straighten a photo taken at an angle, and set its size in one go. */
  async setSheet(size: V2) {
    if (this.pts.length < 4 || !this.pic || !this.img) return;
    try {
      const f = flatten(
          pixels(this.img),
          this.pts.map(p => this.toPx(p)),
          size,
        ),
        canvas = document.createElement('canvas');
      canvas.width = f.pixels.width;
      canvas.height = f.pixels.height;
      canvas.getContext('2d')!.putImageData(new ImageData(f.pixels.data as any, canvas.width, canvas.height), 0, 0);
      const w = canvas.width * f.mmPerPx;
      this.pts = [];
      await this.setPic(
        {
          src: canvas.toDataURL('image/jpeg', 0.9),
          x: 0,
          y: 0,
          w,
          px: canvas.width,
          py: canvas.height,
          fade: this.pic.fade,
        },
        true,
      );
      this.frame(w);
      this.use('magnet');
      toast('Straightened, and true to size. Now trace away.');
    } catch (e: any) {
      this.pts = [];
      this.draw();
      toast(e.message, 'bad');
    }
  }
  get asking(): 'real' | 'sheet' | null {
    return this.tool === 'scale' && this.pts.length === 2
      ? 'real'
      : this.tool === 'sheet' && this.pts.length === 4
        ? 'sheet'
        : null;
  }

  /** Start on the mat, on a picked flat face, or inside an existing sketch. */
  begin() {
    const s = docStore.sub,
      n = s?.kind === 'face' && docStore.node(s.id),
      b = n && docStore.built.get(n.id),
      f = b && b.faces[s!.ids[0]];
    if (n && f && f.kind === 'flat') {
      const m = matrixOf(n),
        c = new THREE.Vector3(...f.c).applyMatrix4(m),
        z = new THREE.Vector3(...f.n).applyQuaternion(new THREE.Quaternion(...n.q)).normalize();
      let x = Math.abs(z.z) > 0.999 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1).cross(z).normalize();
      x.addScaledVector(z, -x.dot(z)).normalize();
      const y = z.clone().cross(x),
        q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      this.open(tidy3(toV3(c)), [q.x, q.y, q.z, q.w], [], [], null, n.id);
    } else {
      if (s) toast('That face is curved, so the sketch starts on the mat instead.');
      this.open([0, 0, 0], [0, 0, 0, 1], [], [], null, null);
    }
  }
  edit(id: string) {
    const top = docStore.node(id),
      owner = top ? null : ownerOf(docStore.doc.nodes, id),
      node = top ?? owner?.child;
    if (node?.type !== 'sketch') return;
    const at = owner ? within(owner.parent, node) : node;
    this.open(
      at.pos,
      at.q,
      node.params.entities || [],
      node.params.toggles || [],
      id,
      null,
      node.params.constraints || [],
    );
    this.within = owner?.parent.id ?? null;
    if (node.pic) void this.setPic(node.pic);
  }
  private open(
    pos: V3,
    q: Quat,
    ents: Entity[],
    toggles: V2[],
    editing: string | null,
    target: string | null,
    cons: Constraint[] = [],
  ) {
    if (docStore.op) docStore.endOp(true);
    Object.assign(this, {
      on: true,
      pos,
      q,
      ents,
      toggles,
      cons,
      ptSnaps: [],
      typedRules: null,
      dragRef: null,
      dragArc: -1,
      editing,
      target,
      tool: ents.length ? 'pick' : 'line',
      pts: [],
      cur: null,
      sel: -1,
      hot: -1,
      hist: [],
      redoHist: [],
      typed: '',
      pic: null,
      edges: null,
      img: null,
      tex: null,
      last: null,
    });
    this.unpeg();
    this.m = matrixOf({ pos, q });
    this.inv = this.m.clone().invert();
    this.under = [[0, 0]];
    this.underLines = [];
    this.underEdges = [];
    this.tarcFrom = null;
    this.offsetting = false;
    this.camWas = { p: viewport.cam.position.clone(), t: viewport.orbit.target.clone() };
    const t = target && docStore.node(target),
      b = t && docStore.built.get(t.id);
    let size = 0;
    if (t && b) {
      const k = this.inv.clone().multiply(matrixOf(t)),
        P = (a: V3) => new THREE.Vector3(...a).applyMatrix4(k);
      for (const e of b.edges) {
        const a = P(e.a),
          c = P(e.b),
          m = P(e.m);
        if (Math.max(Math.abs(a.z), Math.abs(c.z), Math.abs(m.z)) > 1e-3) continue;
        this.under.push([a.x, a.y], [c.x, c.y], [m.x, m.y]);
        const edge: Sketcher['underEdges'][number] = {
          kind: e.kind,
          a: [a.x, a.y],
          b: [c.x, c.y],
          m: [m.x, m.y],
          poly: [],
        };
        if (e.c) {
          const o = P(e.c);
          this.under.push([o.x, o.y]);
          edge.c = [o.x, o.y];
          edge.r = e.r;
        }
        this.underEdges.push(edge);
        for (let i = e.start; i < e.start + e.count; i++) {
          const p = P([b.lines[i * 3], b.lines[i * 3 + 1], b.lines[i * 3 + 2]]);
          this.underLines.push(p.x, p.y, 0.02);
          edge.poly.push([p.x, p.y]);
          size = Math.max(size, Math.abs(p.x), Math.abs(p.y));
        }
      }
    }
    for (const e of ents) for (const p of sample(e)) size = Math.max(size, Math.abs(p[0]), Math.abs(p[1]));
    setTool('sketch');
    docStore.sel = [];
    docStore.sub = null;
    this.within = null;
    if (editing && viewport.parts.get(editing)) {
      this.hidden = editing;
      viewport.parts.get(editing)!.g.visible = false;
    }
    const z = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(...q)),
      o = new THREE.Vector3(...pos),
      up = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(...q)),
      r = Math.max(size * 1.35, 45) / Math.tan((viewport.cam.fov * Math.PI) / 360) / Math.min(1, viewport.cam.aspect);
    if (Math.abs(z.z) > 0.99) z.addScaledVector(up, -0.0015).normalize();
    viewport.fly(o.clone().addScaledVector(z, r), o);
    this.draw();
    docStore.ping();
  }
  close(back = true) {
    this.on = false;
    if (this.g) {
      viewport.scene.remove(this.g);
      this.g = null;
    }
    this.tex?.dispose();
    this.tex = null;
    this.pic = null;
    this.unpeg();
    this.last = null;
    if (this.hidden) {
      const p = viewport.parts.get(this.hidden);
      if (p) p.g.visible = true;
      this.hidden = null;
    }
    setTool('select');
    if (back && this.camWas) viewport.fly(this.camWas.p, this.camWas.t);
    viewport.draw();
  }
  private push() {
    this.hist.push({ e: this.ents, t: this.toggles, p: this.pic, c: this.cons });
    this.redoHist = [];
  }
  private back(h: Past) {
    this.ents = h.e;
    this.toggles = h.t;
    this.cons = h.c;
    this.sel = -1;
    this.last = null;
    if (h.p?.src !== this.pic?.src) void this.setPic(h.p);
    else this.pic = h.p;
    this.draw();
    docStore.ping();
  }
  undo() {
    if (this.tracing) {
      this.unpin();
      return;
    }
    if (this.pts.length) {
      this.pts = [];
      this.draw();
      return;
    }
    const h = this.hist.pop();
    if (h) {
      this.redoHist.push({ e: this.ents, t: this.toggles, p: this.pic, c: this.cons });
      this.back(h);
    }
  }
  redo() {
    const h = this.redoHist.pop();
    if (h) {
      this.hist.push({ e: this.ents, t: this.toggles, p: this.pic, c: this.cons });
      this.back(h);
    }
  }
  use(t: Tool) {
    if (t === 'scale') toast('Click both ends of something you know the length of.');
    if (t === 'sheet') toast('Click the four corners of a sheet of paper, or a bank card, in the photo.');
    if (t === 'wand') toast('Tap the part, or the background behind it.');
    this.unpeg();
    this.tool = t;
    this.pts = [];
    this.ptSnaps = [];
    this.typed = '';
    this.sel = -1;
    this.draw();
    docStore.ping();
  }
  /** Adds entities, and any rules that go with them (each kept only if it doesn't clash). */
  add(...e: Entity[]) {
    this.addWith(e, []);
  }
  private addWith(e: Entity[], rules: Constraint[]) {
    this.last = null;
    this.push();
    this.ents = [...this.ents, ...e];
    for (const r of rules) {
      const out = addRule(this.ents, this.cons, r);
      if (out.ok && !out.note) {
        this.ents = out.ents;
        this.cons = out.rules;
      }
    }
    this.draw();
    docStore.ping();
  }
  get areas() {
    return this.ents.length ? regionsOf(this.ents, this.toggles) : { regions: [], outlines: [] };
  }

  /** Turn the drawing into a solid, ready for a height to be typed or dragged. */
  solid(op: 'extrude' | 'revolve' = 'extrude', axis?: { a: V2; b: V2 }) {
    if (!this.areas.outlines.length) {
      if (this.ents.some(e => !e.con)) {
        this.keepLines();
        toast('Nothing is closed, so the drawing is kept as lines. Use it as a path for a sweep.');
      } else toast('Draw something first.', 'bad');
      return;
    }
    if (op === 'revolve' && !axis) {
      this.use('axis');
      toast('Click the straight line to spin around. The grid axes work too.');
      return;
    }
    const base = {
        entities: this.ents,
        toggles: this.toggles,
        ...(this.cons.length ? { constraints: this.cons } : {}),
      },
      tgt = this.target,
      ed = this.editing;
    let id: string;
    if (ed) {
      this.writeBack({ ...base, op, ...(axis ? { axis } : {}) });
      id = this.within ?? ed;
      this.close();
      docStore.select([id]);
      return;
    }
    const n: Node = make(
      'sketch',
      { ...base, op, ...(axis ? { axis } : {}) },
      {
        pos: this.pos,
        q: this.q,
        ...(this.pic ? { pic: this.pic } : {}),
        ...(tgt ? { color: docStore.node(tgt)?.color || '#3d6fe0' } : {}),
      },
    );
    id = n.id;
    this.close();
    docStore.live({ ...docStore.doc, nodes: [...docStore.doc.nodes, n] });
    if (op === 'revolve') {
      const flat = !tgt && Math.abs(this.pos[2]) < 1e-9;
      void docStore.settled().then(() => {
        const built = docStore.built.get(id);
        if (built?.fatal) {
          docStore.revert();
          toast('The shape crosses the line it spins around. Move the line or the shape.', 'bad');
          return;
        }
        if (flat && built && built.min[2] < -1e-6)
          docStore.live(docStore.patch(id, { pos: [this.pos[0], this.pos[1], tidy(-built.min[2])] }));
        docStore.commit();
        docStore.select([id]);
      });
    } else heightOp(id, tgt || undefined);
  }
  saveEdit() {
    if (this.editing) {
      const node = this.editingNode()!;
      if (node.params.op === 'lines') this.keepLines();
      else this.solid(node.params.op, node.params.axis);
    } else this.solid();
  }
  /** The sketch being edited, wherever it is: on its own, or a profile or path inside a loft or sweep. */
  private editingNode(): Node | undefined {
    return this.editing ? (docStore.node(this.editing) ?? ownerOf(docStore.doc.nodes, this.editing)?.child) : undefined;
  }
  /** Saves the edited sketch's drawing (and op) back where it came from, keeping its place. */
  private writeBack(params: Record<string, any>) {
    const ed = this.editing!,
      node = this.editingNode()!,
      { constraints: _, axis: __, ...kept } = node.params;
    docStore.live(
      mapNode(docStore.doc, ed, n => ({
        ...n,
        params: { ...kept, ...params, ...(params.op === 'revolve' && !params.axis ? { axis: node.params.axis } : {}) },
        pic: this.pic ?? undefined,
      })),
    );
    docStore.commit();
  }
  /**
   * Keeps the drawing as lines only, with nothing solid: a path, guide rail or centre line for a sweep or loft.
   * A closed drawing can be kept this way too (a ring to sweep round).
   */
  keepLines() {
    if (!this.ents.some(e => !e.con)) {
      toast('Draw something first.', 'bad');
      return;
    }
    const base = {
      entities: this.ents,
      toggles: this.toggles,
      op: 'lines',
      ...(this.cons.length ? { constraints: this.cons } : {}),
    };
    if (this.editing) {
      const id = this.editing,
        top = !this.within;
      this.writeBack(base);
      this.close();
      docStore.select([top ? id : this.within!]);
      return;
    }
    const n: Node = make('sketch', base, { pos: this.pos, q: this.q, name: 'Path', color: '#3d6fe0' });
    this.close();
    docStore.live({ ...docStore.doc, nodes: [...docStore.doc.nodes, n] });
    docStore.commit();
    docStore.select([n.id]);
  }

  // ---------- snapping ----------
  private world(p: V2) {
    return new THREE.Vector3(p[0], p[1], 0).applyMatrix4(this.m);
  }
  private plane(x: number, y: number): V2 | null {
    const n = new THREE.Vector3(0, 0, 1).transformDirection(this.m),
      p = viewport.onPlane(x, y, new THREE.Vector3(...this.pos), n)?.applyMatrix4(this.inv);
    return p ? [p.x, p.y] : null;
  }
  private keys(): [V2, string, number?][] {
    const o: [V2, string, number?][] = this.under.map(p => [p, 'Part']);
    for (const [i, e] of this.ents.entries()) {
      if (e.t === 'circle') {
        o.push([e.c, 'Centre', i]);
        for (const [a, b] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          o.push([[e.c[0] + a * e.r, e.c[1] + b * e.r], 'Edge', i]);
      } else if (e.t === 'spline') {
        e.p.forEach((p, k) => o.push([p, k === 0 || k === e.p.length - 1 ? 'End' : 'Point', i]));
        if (!isLoop(e)) {
          const [s0, s1] = rangeOf(e);
          o.push([pointOn(e, s0), 'End', i], [pointOn(e, s1), 'End', i]);
        }
      } else if (e.t === 'ellipse') {
        o.push([e.c, 'Centre', i]);
        for (const t of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) o.push([pointOn(e, t), 'Edge', i]);
        if (e.s !== undefined) o.push([pointOn(e, e.s), 'End', i], [pointOn(e, e.e!), 'End', i]);
      } else {
        o.push([e.a, 'End', i], [e.b, 'End', i]);
        o.push([e.t === 'line' ? [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2] : e.m, 'Middle', i]);
        if (e.t === 'arc') {
          const q = arcFrom3(e.a, e.m, e.b);
          if (q) o.push([q.c, 'Centre', i]);
        }
      }
    }
    for (const p of this.pts) o.push([p, 'Start']);
    return o;
  }
  private snapAt(x: number, y: number): Snap | null {
    const r = this.plane(x, y);
    if (!r) return null;
    const k = viewport.px(this.world(r)),
      near = 10 * k;
    let best: Snap | null = null,
      bd = near;
    const keys = this.keys();
    for (const [p, w, of] of keys) {
      if (this.dragPt && same(p, this.dragPt)) continue;
      const d = dist2(p, r);
      if (d < bd) {
        bd = d;
        best = { p, what: w, of };
      }
    }
    if (best) return best;
    let p: V2 = [snap(r[0]), snap(r[1])];
    const s: Snap = { p, what: '' }; // otherwise lie on the grid, and line up with other points
    for (const [q] of keys) {
      if (!s.hx && Math.abs(q[0] - r[0]) < near * 0.6) {
        p[0] = q[0];
        s.hx = q;
      }
      if (!s.hy && Math.abs(q[1] - r[1]) < near * 0.6) {
        p[1] = q[1];
        s.hy = q;
      }
    }
    return s;
  }
  private nearest(x: number, y: number): number {
    let b = -1,
      bd = 9;
    this.ents.forEach((e, i) => {
      const P = sample(e).map(p => viewport.screen(this.world(p)));
      for (let k = 0; k + 1 < P.length; k++) {
        const a = P[k],
          c = P[k + 1],
          dx = c.x - a.x,
          dy = c.y - a.y,
          L = dx * dx + dy * dy,
          u = L ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L)) : 0,
          d = Math.hypot(a.x + dx * u - x, a.y + dy * u - y);
        if (d < bd) {
          bd = d;
          b = i;
        }
      }
    });
    return b;
  }

  // ---------- pointer ----------
  down(x: number, y: number, e: PointerEvent): boolean {
    if (this.tool === 'magnet' && e.pointerType === 'touch') {
      const p = this.plane(x, y);
      if (p) {
        this.cur = { p, what: '' };
        if (!this.tracing && this.inPic(this.toPx(p))) {
          this.peg(this.cling(p));
          this.touchy = true;
        } else this.follow(p);
        this.draw();
        docStore.ping();
      }
      return true;
    }
    if (this.tool !== 'pick') {
      if (e.pointerType === 'touch') this.move(x, y, e);
      return true;
    }
    const r = this.plane(x, y);
    if (!r) return false;
    const k = viewport.px(this.world(r)) * 10;
    for (const [i, en] of this.ents.entries())
      for (const [key, p] of handlesOf(en))
        if (dist2(p, r) < k) {
          this.push();
          this.dragPt = p;
          this.dragRef = key === 'm' || key === 'ex' || key === 'ey' ? null : { e: i, k: key };
          this.dragArc = key === 'm' ? i : -1;
          this.dragAxis = key === 'ex' || key === 'ey' ? { e: i, k: key } : null;
          return true;
        }
    return this.nearest(x, y) >= 0 || this.picks.length > 0;
  }
  private touchy = false;
  move(x: number, y: number, e: PointerEvent) {
    if (this.tool === 'magnet') {
      const p = this.plane(x, y);
      if (!p) return;
      this.cur = { p, what: this.nearStart(x, y) ? 'Close' : '' };
      this.follow(p, e.altKey);
      this.draw();
      viewport.el.style.cursor = 'crosshair';
      return;
    }
    if (this.tool === 'wand' || this.tool === 'scale' || this.tool === 'sheet') {
      const p = this.plane(x, y);
      if (p) this.cur = { p, what: '' };
      this.draw();
      viewport.el.style.cursor = 'crosshair';
      return;
    }
    if (this.dragAxis && e.buttons) {
      const s = this.snapAt(x, y);
      if (!s) return;
      const { e: i, k } = this.dragAxis,
        el = this.ents[i] as Extract<Entity, { t: 'ellipse' }>,
        t = s.p,
        next = k === 'ex' ? ellipseFrom(el.c, t, pointOn(el, Math.PI / 2)) : ellipseFrom(el.c, pointOn(el, 0), t);
      if (!next) return;
      const ents = this.ents.map((x, n) => (n === i ? { ...el, ...next, ...(k === 'ey' ? { rot: el.rot } : {}) } : x)),
        out = this.cons.length ? solve(ents, this.cons) : { ok: true as const, ents };
      if (out.ok) this.ents = out.ents;
      this.draw();
      return;
    }
    if (this.dragPt && e.buttons) {
      const s = this.snapAt(x, y);
      if (!s) return;
      const f = this.dragPt,
        t = tidy2(s.p),
        mv = (p: V2) => (same(p, f) ? t : p);
      if (this.cons.length || this.dragRef?.k === 'c') {
        this.dragSolve(t);
        return;
      }
      this.ents = this.ents.map(en => mapPoints(en, mv));
      this.dragPt = t;
      this.draw();
      return;
    }
    if (e.buttons && e.pointerType !== 'touch') return;
    const picking = this.tool === 'pick' || this.tool === 'axis' || this.tool === 'trim' || this.tool === 'extend';
    this.hot = picking ? this.nearest(x, y) : -1;
    this.cur = picking ? null : this.snapAt(x, y);
    this.draw();
    viewport.el.style.cursor = picking ? (this.hot >= 0 ? 'pointer' : '') : 'crosshair';
  }
  up(x: number, y: number, _e: PointerEvent, still: boolean) {
    const spot = this.plane(x, y);
    if (this.tool === 'magnet') {
      if (!spot || !this.pic) return;
      const touch = _e.pointerType === 'touch';
      if (!this.tracing) {
        if (this.inPic(this.toPx(spot))) this.peg(this.cling(spot));
        else toast('Start on the picture.');
      } else if (this.nearStart(x, y)) {
        this.closeTrace();
        return;
      } else if (!(touch && this.touchy)) {
        this.follow(spot, _e.altKey);
        if (this.live.length) {
          this.ink.push(...(_e.altKey ? straightPx(this.live[0], this.live[1]) : this.live));
          this.peg(this.live[this.live.length - 1]);
        }
      }
      this.touchy = false;
      this.draw();
      docStore.ping();
      return;
    }
    if (this.tool === 'wand') {
      if (!spot || !this.pic) return;
      const q = this.toPx(spot);
      if (!this.inPic(q)) {
        toast('Tap inside the picture.');
        return;
      }
      this.keep(wand(this.map, q[0], q[1], this.opt.tol));
      return;
    }
    if (this.tool === 'scale' || this.tool === 'sheet') {
      const max = this.tool === 'scale' ? 2 : 4;
      if (!spot) return;
      if (this.pts.length >= max) this.pts = [];
      this.pts.push(spot);
      this.draw();
      docStore.ping();
      return;
    }
    const was = this.dragPt,
      ref = this.dragRef;
    this.dragPt = null;
    this.dragRef = null;
    this.dragArc = -1;
    this.dragAxis = null;
    if (was && !still) {
      docStore.ping();
      this.draw();
      return;
    }
    if (was) this.hist.pop();
    if (!still && this.tool === 'pick') return;
    const adding = _e.shiftKey || _e.metaKey || _e.ctrlKey || _e.pointerType === 'touch';
    if (was && ref && this.tool === 'pick') {
      this.togglePick({ p: ref }, adding);
      return;
    }
    if (EDITS.includes(this.tool)) {
      this.editAt(x, y);
      return;
    }
    if (this.tool === 'axis') {
      const i = this.nearest(x, y),
        en = this.ents[i];
      if (en?.t === 'line') return this.solid('revolve', { a: en.a, b: en.b });
      const r = this.plane(x, y)!,
        k = viewport.px(this.world(r)) * 10;
      if (Math.abs(r[0]) < k) return this.solid('revolve', { a: [0, 0], b: [0, 1] });
      if (Math.abs(r[1]) < k) return this.solid('revolve', { a: [0, 0], b: [1, 0] });
      toast('Click a straight line, or one of the two centre lines of the grid.');
      return;
    }
    if (this.tool === 'pick') {
      const i = this.nearest(x, y);
      if (i >= 0) {
        this.togglePick({ e: i }, adding);
        return;
      } else {
        this.sel = -1;
        const r = this.plane(x, y);
        if (r && this.areas.regions.some(g => inside(r, g.loop.poly) && !g.holes.some(h => inside(r, h.poly)))) {
          this.push();
          this.toggles = [...this.toggles, r];
        }
      }
      this.draw();
      docStore.ping();
      return;
    }
    const s = this.snapAt(x, y);
    if (s) this.place(tidy2(s.p), s);
  }
  /** Picks or unpicks something in Edit. Adding (Shift, or any touch) keeps what is already picked. */
  private togglePick(p: Pick, adding: boolean) {
    const key = JSON.stringify(p),
      has = this.picks.findIndex(q => JSON.stringify(q) === key);
    if (adding)
      this.picks = has >= 0 ? this.picks.filter((_, i) => i !== has) : [...this.picks.filter(q => !('c' in q)), p];
    else this.picks = has >= 0 && this.picks.length === 1 ? [] : [p];
    this.draw();
    docStore.ping();
  }
  /** Picks one rule, from its badge or size box. */
  pickRule(i: number) {
    this.picks = [{ c: i }];
    this.draw();
    docStore.ping();
  }
  /** Drags a point with the rules kept: the point goes where it is asked, as far as the rules allow. */
  private dragSolve(to: V2) {
    let base = this.ents,
      drags: Drag[];
    if (this.dragArc >= 0) {
      const i = this.dragArc,
        e = base[i] as Extract<Entity, { t: 'arc' }>,
        q = arcFrom3(e.a, to, e.b);
      if (!q) return;
      base = base.map((x, n) => (n === i ? { ...e, m: to } : x));
      drags = [
        { p: { e: i, k: 'c' }, to: q.c },
        { p: { e: i, k: 'a' }, to: e.a },
        { p: { e: i, k: 'b' }, to: e.b },
      ];
    } else drags = [{ p: this.dragRef!, to }];
    const s = solve(base, this.cons, drags);
    if (!s.ok) return;
    this.ents = s.ents;
    this.dragPt = to;
    this.draw();
  }
  /** The rules a point placed while drawing picks up from what it snapped to. */
  private snapRules(snap: Snap | null | undefined, at: PointRef): Constraint[] {
    if (!snap || snap.of === undefined) return [];
    const on = this.ents[snap.of];
    if (snap.what === 'Middle' && on?.t === 'line') return [{ t: 'midpoint', p: at, e: snap.of }];
    if (snap.what === 'Edge' && on?.t === 'circle') return [{ t: 'onCurve', p: at, e: snap.of }];
    return [];
  }
  private place(p: V2, snap?: Snap) {
    const P = this.pts,
      n = this.ents.length,
      typed = this.typedRules;
    this.typed = '';
    this.typedRules = null;
    const extra = (first: number) => (typed ? typed(first) : []);
    if (this.tool === 'line') {
      if (P.length && same(P[P.length - 1], p)) {
        this.finishChain();
        return;
      }
      if (P.length) {
        const a = P[P.length - 1],
          level: Constraint[] =
            Math.abs(a[1] - p[1]) < 1e-9
              ? [{ t: 'horizontal', e: n }]
              : Math.abs(a[0] - p[0]) < 1e-9
                ? [{ t: 'vertical', e: n }]
                : [];
        this.addWith(
          [{ t: 'line', a, b: p }],
          [
            ...level,
            ...this.snapRules(this.ptSnaps[P.length - 1], { e: n, k: 'a' }),
            ...this.snapRules(snap, { e: n, k: 'b' }),
            ...extra(n),
          ],
        );
        if (same(p, P[0])) {
          this.pts = [];
          this.ptSnaps = [];
          this.draw();
          return;
        }
      }
      P.push(p);
      this.ptSnaps.push(snap ?? null);
    } else if (this.tool === 'rect') {
      if (!P.length) {
        P.push(p);
        this.ptSnaps = [snap ?? null];
      } else {
        const a = P[0];
        if (Math.abs(a[0] - p[0]) < 1e-4 || Math.abs(a[1] - p[1]) < 1e-4) return;
        const c: V2[] = [a, [p[0], a[1]], p, [a[0], p[1]]];
        this.pts = [];
        this.addWith(
          c.map((q, i): Entity => ({ t: 'line', a: q, b: c[(i + 1) % 4] })),
          [
            { t: 'horizontal', e: n },
            { t: 'vertical', e: n + 1 },
            { t: 'horizontal', e: n + 2 },
            { t: 'vertical', e: n + 3 },
            ...this.snapRules(this.ptSnaps[0], { e: n, k: 'a' }),
            ...this.snapRules(snap, { e: n + 1, k: 'b' }),
            ...extra(n),
          ],
        );
      }
    } else if (this.tool === 'circle') {
      if (!P.length) {
        P.push(p);
        this.ptSnaps = [snap ?? null];
      } else {
        const r = tidy(dist2(P[0], p));
        if (r < 1e-3) return;
        this.pts = [];
        this.addWith(
          [{ t: 'circle', c: P[0], r }],
          [...this.snapRules(this.ptSnaps[0], { e: n, k: 'c' }), ...extra(n)],
        );
      }
    } else if (this.tool === 'spline') {
      if (P.length && same(P[P.length - 1], p)) {
        this.finishChain();
        return;
      }
      if (P.length >= 3 && same(P[0], p)) {
        // back to the start: a closed spline
        this.pts = [];
        this.addWith([{ t: 'spline', p: [...P], closed: true }], []);
        this.draw();
        return;
      }
      P.push(p);
    } else if (this.tool === 'ellipse') {
      if (P.length < 2) {
        if (!P.length || !same(P[0], p)) P.push(p);
      } else {
        const made = ellipseFrom(P[0], P[1], p);
        if (!made) return;
        this.pts = [];
        this.addWith([made], this.snapRules(this.ptSnaps[0], { e: n, k: 'c' }));
      }
    } else if (this.tool === 'polygon' || this.tool === 'crect') {
      if (!P.length) {
        P.push(p);
        this.ptSnaps = [snap ?? null];
      } else {
        if (dist2(P[0], p) < 1e-3) return;
        const made = this.tool === 'polygon' ? polygon(P[0], p, this.sides, n) : centreRect(P[0], p, n);
        if (!made) return;
        this.pts = [];
        this.addWith(made.ents, made.rules);
      }
    } else if (this.tool === 'slot') {
      if (P.length < 2) {
        if (!P.length || !same(P[0], p)) P.push(p);
      } else {
        const [c1, c2] = P,
          d = dist2(c1, c2) || 1,
          w = (2 * Math.abs((c2[0] - c1[0]) * (p[1] - c1[1]) - (c2[1] - c1[1]) * (p[0] - c1[0]))) / d,
          made = slot(c1, c2, w, n);
        if (!made) return;
        this.pts = [];
        this.addWith(made.ents, made.rules);
      }
    } else if (this.tool === 'tarc') {
      if (!P.length) {
        if (!snap || snap.what !== 'End' || snap.of === undefined) {
          toast('Start a tangent arc on the end of a line or curve.');
          return;
        }
        this.tarcFrom = { e: snap.of, s: p };
        P.push(p);
      } else {
        const f = this.tarcFrom!,
          arc = tangentArc(this.ents, f.e, f.s, p);
        if (!arc) return;
        this.pts = [];
        this.tarcFrom = null;
        this.addWith([arc], [{ t: 'tangent', e1: f.e, e2: n, s: 1 }]);
      }
    } else if (this.tool === 'arc') {
      if (P.length < 2) {
        if (!P.length || !same(P[0], p)) {
          P.push(p);
          this.ptSnaps.push(snap ?? null);
        }
      } else {
        const [a, b] = P;
        if (!arcFrom3(a, p, b)) return;
        this.pts = [];
        this.addWith(
          [{ t: 'arc', a, m: p, b }],
          [...this.snapRules(this.ptSnaps[0], { e: n, k: 'a' }), ...this.snapRules(this.ptSnaps[1], { e: n, k: 'b' })],
        );
      }
    }
    this.draw();
  }
  /** Forget the touch in progress (it turned out to be a pinch). */
  drop() {
    this.dragPt = null;
    this.cur = null;
    this.draw();
  }
  finishChain() {
    if (this.tracing) {
      this.closeTrace();
      return;
    }
    if (this.tool === 'spline' && this.pts.length >= 2) this.addWith([{ t: 'spline', p: [...this.pts] }], []);
    this.pts = [];
    this.ptSnaps = [];
    this.typed = '';
    this.draw();
  }

  // ---------- typing exact sizes ----------
  key(e: KeyboardEvent): boolean {
    if (e.metaKey || e.ctrlKey) {
      if (e.key.toLowerCase() === 'z') {
        e.shiftKey ? this.redo() : this.undo();
        return true;
      }
      return false;
    }
    if (this.pic && (e.key === '[' || e.key === ']')) {
      this.opt.width = Math.max(3, Math.min(60, this.opt.width + (e.key === ']' ? 2 : -2)));
      this.draw();
      docStore.ping();
      return true;
    }
    if (this.tracing) {
      if (e.key === 'Backspace' || e.key === 'Delete') {
        this.unpin();
        return true;
      }
      if (e.key === 'Enter') {
        this.closeTrace();
        return true;
      }
      if (e.key === 'Escape') {
        this.unpeg();
        this.draw();
        docStore.ping();
        return true;
      }
    }
    if (e.key === 'Escape') {
      if (this.typed || this.pts.length) this.finishChain();
      else if (this.tool !== 'pick') this.use('pick');
      else if (this.picks.length) {
        this.picks = [];
        this.draw();
        docStore.ping();
      } else this.close();
      return true;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && !this.typed && this.picks.length) {
      this.deleteSel();
      return true;
    }
    if (e.key.toLowerCase() === 'x' && !this.pts.length && this.pickedEnts.length) {
      this.toggleConstruction();
      return true;
    }
    if (e.key.toLowerCase() === 'd' && !this.pts.length && this.sizeOffers.length) {
      this.applySize(0);
      return true;
    }
    if (this.pts.length) {
      if (/^[-0-9.,<x*/+"' ]$/.test(e.key) || (this.typed && /^[imnc]$/.test(e.key))) {
        this.typed += e.key;
        this.draw();
        return true;
      }
      if (e.key === 'Backspace') {
        this.typed = this.typed.slice(0, -1);
        this.draw();
        return true;
      }
      if (e.key === 'Enter') {
        if (this.typed) this.exact();
        else this.finishChain();
        return true;
      }
    } else if (e.key === 'Enter') {
      this.saveEdit();
      return true;
    }
    const t = (
      {
        l: 'line',
        r: 'rect',
        c: 'circle',
        a: 'arc',
        p: 'polygon',
        s: 'slot',
        t: 'trim',
        e: 'extend',
        f: 'fillet',
        v: 'pick',
        ...(this.pic ? { m: 'magnet', w: 'wand' } : {}),
      } as Record<string, Tool>
    )[e.key.toLowerCase()];
    if (t) {
      this.use(t);
      return true;
    }
    return false;
  }
  /** "40" along the way you point, "40<30" at an angle, "40,20" across and up. Circles take a diameter. */
  exact(src = this.typed) {
    const a = this.pts[this.pts.length - 1],
      c = this.cur?.p ?? ([a[0] + 1, a[1]] as V2),
      n = (s: string) => evalExpr(s) * (/[a-z"']/i.test(s) ? 1 : unitFactor());
    try {
      const sx = Math.sign(c[0] - a[0]) || 1,
        sy = Math.sign(c[1] - a[1]) || 1,
        ang = src.split('<'),
        xy = src.split(/[,x]/);
      if (this.tool === 'slot' && this.pts.length === 2) {
        const w = n(src),
          [c1, c2] = this.pts,
          d = dist2(c1, c2) || 1;
        if (!(w > 0)) throw new Error('A slot needs a width above zero.');
        this.place([c1[0] - ((c2[1] - c1[1]) / d) * (w / 2), c1[1] + ((c2[0] - c1[0]) / d) * (w / 2)]);
      } else if (this.tool === 'crect') {
        const w = n(xy[0]),
          h = xy[1] ? n(xy[1]) : w;
        this.place(tidy2([a[0] + w / 2, a[1] + h / 2]));
      } else if (this.tool === 'polygon') {
        // a polygon takes the distance from its centre to a corner
        const r = n(src);
        if (!(r > 0)) throw new Error('A polygon needs a size above zero.');
        this.place([a[0] + r, a[1]]);
      } else if (this.tool === 'circle') {
        const r = n(src) / 2;
        if (!(r > 0)) throw new Error('A circle needs a diameter above zero.');
        this.typedRules = e => [{ t: 'radius', e, dia: true, v: 2 * r }];
        this.place([a[0] + r, a[1]]);
      } else if (this.tool === 'rect') {
        const w = n(xy[0]),
          h = xy[1] ? n(xy[1]) : w;
        this.typedRules = e => [
          { t: 'length', e, v: Math.abs(w) },
          { t: 'length', e: e + 1, v: Math.abs(h) },
        ];
        this.place(tidy2([a[0] + sx * w, a[1] + sy * h]));
      } else if (ang.length === 2) {
        const L = n(ang[0]),
          t = (evalExpr(ang[1]) * Math.PI) / 180;
        if (this.tool === 'line') this.typedRules = e => [{ t: 'length', e, v: Math.abs(L) }];
        this.place(tidy2([a[0] + L * Math.cos(t), a[1] + L * Math.sin(t)]));
      } else if (xy.length === 2) {
        const dx = n(xy[0]),
          dy = n(xy[1]);
        if (this.tool === 'line')
          this.typedRules = e => [
            ...(dx
              ? [
                  {
                    t: 'distance',
                    p1: { e, k: 'a' },
                    p2: { e, k: 'b' },
                    dir: 'x',
                    s: dx > 0 ? 1 : -1,
                    v: Math.abs(dx),
                  } as Constraint,
                ]
              : []),
            ...(dy
              ? [
                  {
                    t: 'distance',
                    p1: { e, k: 'a' },
                    p2: { e, k: 'b' },
                    dir: 'y',
                    s: dy > 0 ? 1 : -1,
                    v: Math.abs(dy),
                  } as Constraint,
                ]
              : []),
          ];
        this.place(tidy2([a[0] + dx, a[1] + dy]));
      } else {
        const L = n(src),
          l = dist2(a, c) || 1;
        if (this.tool === 'line') this.typedRules = e => [{ t: 'length', e, v: Math.abs(L) }];
        this.place(tidy2([a[0] + ((c[0] - a[0]) / l) * L, a[1] + ((c[1] - a[1]) / l) * L]));
      }
    } catch (x: any) {
      toast(x.message, 'bad');
      this.typed = '';
    }
    this.draw();
  }

  // ---------- drawing it ----------
  private draw() {
    if (!this.on) return;
    if (this.g) {
      viewport.scene.remove(this.g);
      this.g.traverse(o => {
        (o as any).geometry?.dispose();
      });
    }
    const g = (this.g = new THREE.Group());
    g.matrixAutoUpdate = false;
    g.matrix.copy(this.m);
    viewport.scene.add(g);
    const flat = (p: V2, z = 0.06) => [p[0], p[1], z];
    const line = (p: number[], c: string, w: number) => {
        if (p.length) {
          const l = viewport.fatLines(p, c, w, true);
          l.renderOrder = 20;
          g.add(l);
        }
      },
      pairs = (P: V2[]) => P.slice(1).flatMap((q, i) => [...flat(P[i]), ...flat(q)]),
      ink = css('--sketch'),
      pick = css('--pick');
    if (this.pic && this.tex) {
      const P = this.pic,
        mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(P.w, (P.w * P.py) / P.px),
          new THREE.MeshBasicMaterial({
            map: this.tex,
            transparent: true,
            opacity: P.fade,
            depthTest: false,
            depthWrite: false,
          }),
        );
      mesh.position.set(P.x, P.y, 0);
      mesh.renderOrder = 9;
      g.add(mesh);
    }
    const trail = [...this.ink, ...this.live];
    if (trail.length > 1) {
      const T0 = trail.filter((_, i) => i % 2 === 0 || i === trail.length - 1).map(p => this.toMM(p));
      line(pairs(T0), '#ffffff', 5);
      line(pairs(T0), pick, 2.6);
    }
    if (this.tool === 'scale' || this.tool === 'sheet') {
      const L = [...this.pts];
      if (this.cur && L.length < (this.tool === 'scale' ? 2 : 4)) L.push(this.cur.p);
      if (this.tool === 'sheet' && L.length > 2) L.push(L[0]);
      line(pairs(L), '#ffffff', 5);
      line(pairs(L), pick, 2.6);
    }
    if (this.underLines.length) line(this.underLines, css('--mat-line'), 2);
    const R = 1000;
    line([-R, 0, 0.01, R, 0, 0.01, 0, -R, 0.01, 0, R, 0.01], css('--mat-line'), 1.2);
    for (const r of this.areas.regions) {
      const s = new THREE.Shape(r.loop.poly.map(p => new THREE.Vector2(...p)));
      s.holes = r.holes.map(h => new THREE.Path(h.poly.map(p => new THREE.Vector2(...p))));
      const mesh = new THREE.Mesh(
        new THREE.ShapeGeometry(s),
        new THREE.MeshBasicMaterial({
          color: r.on ? '#ffd2bd' : '#ffffff',
          transparent: true,
          opacity: r.on ? 0.62 : 0.1,
          side: THREE.DoubleSide,
          depthTest: false,
        }),
      );
      mesh.renderOrder = 12;
      mesh.position.z = 0.03;
      g.add(mesh);
    }
    // Once a sketch has rules, lines still free to move are blue and fully set ones are dark, as in other CAD.
    const ruled = this.cons.length > 0,
      done = ruled ? this.settled.done : [],
      free = css('--free'),
      picked = new Set(this.picks.flatMap(p => ('e' in p ? [p.e] : []))),
      inRule = new Set<number>(),
      rule = this.picks.length === 1 && 'c' in this.picks[0] ? this.cons[this.picks[0].c] : null;
    if (rule) for (const i of refsOf(rule).ents) inRule.add(i);
    const guide = css('--con'),
      dash = viewport.px(this.world([0, 0])) * 7;
    this.ents.forEach((e, i) => {
      const on = picked.has(i) || inRule.has(i);
      if (e.con) line(dashed(sample(e), dash), on || i === this.hot ? pick : guide, on ? 3.5 : 2);
      else line(pairs(sample(e)), on || i === this.hot ? pick : ruled && !done[i] ? free : ink, on ? 5 : 3);
    });
    const c = this.cur?.p,
      P = this.pts;
    if (c && P.length) {
      const a = P[P.length - 1];
      if (this.tool === 'line') line(pairs([a, c]), pick, 2.5);
      if (this.tool === 'rect') line(pairs([a, [c[0], a[1]], c, [a[0], c[1]], a]), pick, 2.5);
      if (this.tool === 'circle') line(pairs(sample({ t: 'circle', c: a, r: dist2(a, c) })), pick, 2.5);
      if (this.tool === 'arc')
        line(pairs(P.length < 2 ? [a, c] : sample({ t: 'arc', a: P[0], m: c, b: P[1] })), pick, 2.5);
      for (const e of this.preview(c)) line(e.con ? dashed(sample(e), dash) : pairs(sample(e)), pick, 2.5);
    }
    if (this.cur) {
      for (const h of [this.cur.hx, this.cur.hy]) if (h) line(pairs([h, this.cur.p]), '#ffffff', 1);
    }
    viewport.draw();
  }
  /** What the shape tools would make if the pointer were let go at c. */
  private preview(c: V2): Entity[] {
    const P = this.pts;
    if (this.tool === 'polygon' && P.length === 1 && dist2(P[0], c) > 1e-3) return polygon(P[0], c, this.sides, 0).ents;
    if (this.tool === 'crect' && P.length === 1) return centreRect(P[0], c, 0)?.ents ?? [];
    if (this.tool === 'slot' && P.length === 1) return [{ t: 'line', a: P[0], b: c, con: true }];
    if (this.tool === 'slot' && P.length === 2) {
      const [c1, c2] = P,
        d = dist2(c1, c2) || 1,
        w = (2 * Math.abs((c2[0] - c1[0]) * (c[1] - c1[1]) - (c2[1] - c1[1]) * (c[0] - c1[0]))) / d;
      return slot(c1, c2, w, 0)?.ents ?? [];
    }
    if (this.tool === 'spline' && P.length) return [{ t: 'spline', p: [...P, c] }];
    if (this.tool === 'ellipse' && P.length === 1) return [{ t: 'line', a: P[0], b: c, con: true }];
    if (this.tool === 'ellipse' && P.length === 2) {
      const el = ellipseFrom(P[0], P[1], c);
      return el ? [el] : [];
    }
    if (this.tool === 'tarc' && P.length === 1 && this.tarcFrom) {
      const arc = tangentArc(this.ents, this.tarcFrom.e, this.tarcFrom.s, c);
      return arc ? [arc] : [];
    }
    return [];
  }
  /** A magnifier beside the pointer, so a fingertip never hides the edge it's following. */
  private lens(P: (k: string, ...a: any[]) => HTMLElement) {
    if (!this.cur || !this.img || !['magnet', 'scale', 'sheet'].includes(this.tool)) return;
    const s = viewport.screen(this.world(this.cur.p)),
      q = this.toPx(this.cur.p);
    if (!this.inPic(q)) return;
    const R = 58,
      e = P(
        'lens',
        'lens',
        {
          x: Math.max(R + 6, Math.min(viewport.w - R - 6, s.x + (s.x > viewport.w / 2 ? -104 : 104))),
          y: Math.max(R + 6, s.y - 92),
          ok: true,
        },
        '<canvas width="232" height="232"></canvas>',
      ),
      c = (e.firstChild as HTMLCanvasElement).getContext('2d')!,
      z = 232 / Math.max(18, this.reach(this.cur.p) * 4.2),
      n = 232 / z;
    c.imageSmoothingEnabled = z < 6;
    c.fillStyle = '#888';
    c.fillRect(0, 0, 232, 232);
    c.drawImage(this.img, q[0] + 0.5 - n / 2, q[1] + 0.5 - n / 2, n, n, 0, 0, 232, 232);
    const X = (p: V2): V2 => [(p[0] - q[0]) * z + 116, (p[1] - q[1]) * z + 116],
      path = [...this.ink.slice(-60), ...this.live];
    c.lineWidth = 5;
    c.strokeStyle = css('--pick');
    c.beginPath();
    path.forEach((p, i) => {
      const v = X(p);
      i ? c.lineTo(...v) : c.moveTo(...v);
    });
    c.stroke();
    if (this.tool === 'magnet') {
      c.lineWidth = 2.5;
      c.strokeStyle = '#ffffffcc';
      c.beginPath();
      c.arc(116, 116, this.reach(this.cur.p) * z, 0, 7);
      c.stroke();
    } else {
      c.lineWidth = 2;
      c.strokeStyle = '#fff';
      c.beginPath();
      c.moveTo(116, 86);
      c.lineTo(116, 146);
      c.moveTo(86, 116);
      c.lineTo(146, 116);
      c.stroke();
    }
  }
  hud(
    P: (k: string, ...a: any[]) => HTMLElement,
    D?: (
      k: string,
      at: THREE.Vector3,
      v: number,
      set: (v: number, typed: string) => void,
      title: string,
      deg?: boolean,
    ) => void,
  ) {
    if (!this.on) return;
    const at = (p: V2) => viewport.screen(this.world(p)),
      u = docStore.doc.units;
    this.ruleHud(P, D);
    if (this.pic) this.lens(P);
    this.pegs.forEach((q, i) => P(`peg${i}`, 'peg' + (i ? '' : ' first'), at(this.toMM(q.at)), ''));
    if (this.tool === 'scale' || this.tool === 'sheet') this.pts.forEach((p, i) => P(`peg${i}`, 'peg', at(p), ''));
    if (this.tool === 'pick') {
      const seen: V2[] = [],
        ruled = this.cons.length > 0,
        f = ruled ? this.settled : null,
        picked = this.picks.flatMap(p => ('p' in p ? [pointAt(this.ents, p.p)] : [])).filter(Boolean) as V2[];
      this.ents.forEach((e, i) => {
        for (const [k, p] of handlesOf(e))
          if (!seen.some(q => same(p, q))) {
            seen.push(p);
            const handle = k === 'm' || k === 'ex' || k === 'ey',
              set = f && (handle ? f.done[i] : f.pointDone({ e: i, k })),
              on = picked.some(q => same(p, q));
            P(`spt${seen.length}`, 'spt' + (handle ? ' mid' : '') + (set ? ' set' : '') + (on ? ' on' : ''), at(p), '');
          }
      });
    }
    if ((this.cur && this.tool !== 'magnet' && this.tool !== 'wand') || this.cur?.what === 'Close') {
      P('scur', 'scur' + (this.cur.what ? ' hit' : ''), at(this.cur.p), '').dataset.t = this.cur.what;
    }
    const c = this.cur?.p,
      a = this.pts[this.pts.length - 1];
    if (a && c && this.tool !== 'sheet') {
      let t = '';
      if (this.tool === 'line') {
        const L = dist2(a, c),
          g = (Math.atan2(c[1] - a[1], c[0] - a[0]) * 180) / Math.PI;
        t = `${fmt(L)} ${u}  ${((g + 360) % 360).toFixed(1).replace('.0', '')}°`;
      } else if (this.tool === 'rect') t = `${fmt(Math.abs(c[0] - a[0]))} × ${fmt(Math.abs(c[1] - a[1]))} ${u}`;
      else if (this.tool === 'circle') t = `⌀ ${fmt(dist2(a, c) * 2)} ${u}`;
      else if (this.pts.length === 2) {
        const q = arcFrom3(this.pts[0], c, this.pts[1]);
        t = q ? `R ${fmt(q.r)} ${u}` : '';
      } else t = `${fmt(dist2(a, c))} ${u}`;
      const s = at(c),
        e = P('sread', 'readout' + (this.typed ? ' typing' : ''), { ...s, y: s.y - 34 }, '');
      e.textContent = this.typed ? this.typed + '▏' : t;
    }
    const e = this.ents[this.sel],
      sized = this.cons.some(c => isSize(c) && !c.ref && (c as any).e === this.sel);
    if (e && !sized) {
      const m =
          e.t === 'circle'
            ? ([e.c[0], e.c[1] + e.r] as V2)
            : e.t === 'arc'
              ? e.m
              : e.t === 'line'
                ? ([(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2] as V2)
                : e.t === 'ellipse'
                  ? pointOn(e, Math.PI / 2)
                  : pointOn(e, (rangeOf(e)[0] + rangeOf(e)[1]) / 2),
        s = at(m),
        x = P('sread', 'readout', { ...s, y: s.y - 30 }, '');
      x.textContent =
        e.t === 'circle'
          ? `⌀ ${fmt(e.r * 2)} ${u}`
          : e.t === 'line'
            ? `${fmt(dist2(e.a, e.b))} ${u}`
            : e.t === 'ellipse'
              ? `${fmt(e.rx * 2)} × ${fmt(e.ry * 2)} ${u}`
              : e.t === 'spline'
                ? `Spline, ${e.p.length} points`
                : `R ${fmt(arcFrom3(e.a, e.m, e.b)?.r || 0)} ${u}`;
    }
    void icon;
  }
  /** The size of the one line (length), circle (diameter) or arc (radius) picked, for retyping. */
  get selSize(): number | null {
    const e = this.ents[this.sel];
    // an ellipse has two sizes and a spline none: their sizes are offered as buttons instead
    if (!e || e.t === 'ellipse' || e.t === 'spline') return null;
    return measure(this.ents, this.sizeRuleFor(this.sel));
  }
  /** The size rule that the size box of an entity sets: length, diameter, or radius. */
  private sizeRuleFor(i: number): Constraint {
    const e = this.ents[i];
    return e.t === 'line'
      ? { t: 'length', e: i, v: 0 }
      : e.t === 'circle'
        ? { t: 'radius', e: i, dia: true, v: 0 }
        : { t: 'radius', e: i, v: 0 };
  }
  /** Retypes the size of the one entity picked. The size is kept as a rule, so it stays exact. */
  resizeSel(v: number) {
    const i = this.sel;
    if (i < 0 || !(v > 0)) return;
    const want = this.sizeRuleFor(i),
      had = this.cons.findIndex(
        c => c.t === want.t && (c as any).e === i && !!(c as any).dia === !!(want as any).dia && !(c as any).ref,
      );
    const out =
      had >= 0 ? changeSize(this.ents, this.cons, had, v) : addRule(this.ents, this.cons, { ...want, v } as Constraint);
    this.settle(out);
  }
  /** Keeps the outcome of a rule change, or explains why it couldn't be made. */
  private settle(out: ReturnType<typeof addRule>) {
    if (!out.ok) {
      toast(out.why, 'bad');
      return false;
    }
    this.push();
    this.ents = out.ents;
    this.cons = out.rules;
    if (out.note) toast(out.note);
    this.draw();
    docStore.ping();
    return true;
  }
  /** Deletes what is picked: a rule, or lines and curves along with the rules on them. */
  deleteSel() {
    const rule = this.picks.find((p): p is { c: number } => 'c' in p);
    if (rule) {
      this.push();
      this.cons = this.cons.filter((_, i) => i !== rule.c);
    } else {
      const gone = this.picks.flatMap(p => ('e' in p ? [p.e] : []));
      if (!gone.length) return;
      this.push();
      this.ents = this.ents.filter((_, i) => !gone.includes(i));
      this.cons = withoutEntities(this.cons, gone);
    }
    this.picks = [];
    this.draw();
    docStore.ping();
  }

  // ---------- changing the geometry ----------
  /** Trim, extend or round a corner where the pointer was let go. */
  private editAt(x: number, y: number) {
    const spot = this.plane(x, y);
    if (!spot) return;
    if (this.tool === 'fillet') {
      const reach = viewport.px(this.world(spot)) * 14;
      let best: V2 | null = null,
        bd = reach;
      for (const e of this.ents)
        if (e.t === 'line' && !e.con)
          for (const p of [e.a, e.b]) {
            const d = dist2(p, spot);
            if (d < bd) {
              bd = d;
              best = p;
            }
          }
      if (!best) {
        toast('Click a corner where two lines meet.');
        return;
      }
      this.applyEdit(fillet(this.ents, this.cons, best, this.filletR));
      return;
    }
    const i = this.nearest(x, y);
    if (i < 0) return;
    this.applyEdit(this.tool === 'trim' ? trim(this.ents, this.cons, i, spot) : extend(this.ents, this.cons, i, spot));
  }
  /** Keeps the result of a geometry change, or explains why it couldn't be made. */
  private applyEdit(out: Edited) {
    if (!out.ok) {
      toast(out.why, 'bad');
      return false;
    }
    this.push();
    this.last = null;
    this.ents = out.ents;
    this.cons = out.rules;
    this.picks = [];
    this.hot = -1;
    this.draw();
    docStore.ping();
    return true;
  }
  /** The lines and curves picked, in the order they were picked. */
  get pickedEnts(): number[] {
    return this.picks.flatMap(p => ('e' in p ? [p.e] : []));
  }
  /** Turns the picked lines and curves into construction pieces (guides that never make an area), or back. */
  toggleConstruction() {
    const es = this.pickedEnts;
    if (!es.length) return;
    const to = !es.every(i => this.ents[i].con);
    this.push();
    this.ents = this.ents.map((e, i) => {
      if (!es.includes(i)) return e;
      const { con: _, ...rest } = e;
      return (to ? { ...rest, con: true } : rest) as Entity;
    });
    this.draw();
    docStore.ping();
  }
  /** Mirrors the picked pieces across the last straight line picked. */
  mirrorPicked() {
    const es = this.pickedEnts,
      axis = [...es].reverse().find(i => this.ents[i].t === 'line');
    if (axis === undefined) {
      toast('Pick the line to mirror across last.', 'bad');
      return;
    }
    this.applyEdit(mirror(this.ents, this.cons, es, axis));
  }
  /** Copies the picked chain of lines and curves, this.offsetBy to one side. */
  offsetPicked(d = this.offsetBy) {
    if (this.applyEdit(offset(this.ents, this.cons, this.pickedEnts, d))) this.offsetting = false;
  }
  /** Copies the part's edges that lie in the sketch into it, pinned where they are. */
  project() {
    const have = (e: Entity) =>
        this.ents.some(o =>
          o.t === 'circle' || e.t === 'circle'
            ? o.t === e.t && same((o as any).c, (e as any).c) && Math.abs((o as any).r - (e as any).r) < 1e-4
            : (o.t === 'line' || o.t === 'arc') &&
              (e.t === 'line' || e.t === 'arc') &&
              ((same(o.a, e.a) && same(o.b, e.b)) || (same(o.a, e.b) && same(o.b, e.a))),
        ),
      add = projected(this.underEdges).filter(e => !have(e));
    if (!add.length) {
      toast(this.underEdges.length ? 'Those edges are in the sketch already.' : 'There are no edges under the sketch.');
      return;
    }
    const n = this.ents.length;
    this.push();
    this.ents = [...this.ents, ...add];
    this.cons = [...this.cons, ...add.map((_, k): Constraint => ({ t: 'fix', e: n + k }))];
    this.draw();
    docStore.ping();
    toast(`${add.length} edge${add.length === 1 ? '' : 's'} brought in and pinned.`);
  }

  // ---------- rules ----------
  /** The shape rules that can be put on what is picked. */
  get ruleOffers() {
    return this.tool === 'pick' ? offers(this.picks, this.ents) : [];
  }
  /** The sizes that can be put on what is picked. */
  get sizeOffers() {
    return this.tool === 'pick' ? sizesFor(this.picks, this.ents) : [];
  }
  /** The one rule picked, if a rule is what is picked. */
  get pickedRule(): { i: number; c: Constraint } | null {
    const p = this.picks.length === 1 && 'c' in this.picks[0] ? this.picks[0].c : -1;
    return p >= 0 && this.cons[p] ? { i: p, c: this.cons[p] } : null;
  }
  /** Puts shape rule number i of ruleOffers on what is picked. */
  applyRule(i: number) {
    const o = this.ruleOffers[i];
    if (o && this.settle(addRule(this.ents, this.cons, o.make(this.ents)))) {
      this.picks = [];
      this.draw();
    }
  }
  /** Puts size number i of sizeOffers on what is picked, then opens its box for typing. */
  applySize(i: number) {
    const o = this.sizeOffers[i];
    if (!o || !this.settle(addRule(this.ents, this.cons, o.rule))) return;
    const n = this.cons.length - 1;
    this.picks = [];
    this.draw();
    if (!(this.cons[n] as any).ref)
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[data-k="dimsk${n}"] input`)?.focus());
  }
  /**
   * Sets size rule number i to v (mm, or degrees for an angle). If it was typed using named sizes, it stays tied to
   * them; typing a plain number unties it.
   */
  setSize(i: number, v: number, typed = '') {
    const out = changeSize(this.ents, this.cons, i, v);
    if (out.ok) {
      const linked = namesIn(typed).length > 0;
      out.rules = out.rules.map((r, n) => {
        if (n !== i || !isSize(r)) return r;
        const { x: _, ...rest } = r;
        return (linked ? { ...rest, x: typed.trim() } : rest) as Constraint;
      });
    }
    this.settle(out);
  }
  /** Brings sizes tied to named sizes up to date, after the names change. */
  relinkNames() {
    const r = relinkSketch(this.ents, this.cons, docNames(), unitFactor());
    if (r.failed) toast("The sketch couldn't follow: the new size fights its rules.", 'bad');
    if (!r.changed) return;
    this.push();
    this.ents = r.ents;
    this.cons = r.rules;
    this.draw();
    docStore.ping();
  }
  /** "Fully set", or how many ways the drawing can still move. Empty when the sketch has no rules. */
  get status(): string {
    if (!this.cons.length || !this.ents.length) return '';
    const n = this.settled.free;
    return n === 0 ? 'Fully set' : n < 0 ? 'Too many rules' : `${n} way${n === 1 ? '' : 's'} left to move`;
  }
  /** Where to show a rule: a point beside the first thing it is on. */
  private anchorOf(e: number): { at: V2; along: V2 } | null {
    const en = this.ents[e];
    if (!en) return null;
    if (en.t === 'line') {
      const d = dist2(en.a, en.b) || 1;
      return {
        at: [(en.a[0] + en.b[0]) / 2, (en.a[1] + en.b[1]) / 2],
        along: [(en.b[0] - en.a[0]) / d, (en.b[1] - en.a[1]) / d],
      };
    }
    if (en.t === 'circle') return { at: [en.c[0], en.c[1] + en.r], along: [-1, 0] };
    if (en.t === 'spline' || en.t === 'ellipse') {
      const [s0, s1] = rangeOf(en),
        t = en.t === 'ellipse' && en.s === undefined ? Math.PI / 2 : (s0 + s1) / 2,
        d = slopeOn(en, t),
        l = Math.hypot(d[0], d[1]) || 1;
      return { at: pointOn(en, t), along: [d[0] / l, d[1] / l] };
    }
    return { at: en.m, along: [1, 0] };
  }
  /** Badges for shape rules and boxes for sizes, beside what they are on. */
  private ruleHud(
    P: (k: string, ...a: any[]) => HTMLElement,
    D?: (
      k: string,
      at: THREE.Vector3,
      v: number,
      set: (v: number, typed: string) => void,
      title: string,
      deg?: boolean,
    ) => void,
  ) {
    const px = (p: V2) => viewport.px(this.world(p)),
      shift = (p: V2, d: V2, n: number): V2 => {
        const k = px(p) * n;
        return [p[0] + d[0] * k, p[1] + d[1] * k];
      },
      picked = this.pickedRule?.i ?? -1,
      stack = new Map<string, number>(),
      placed: { x: number; y: number }[] = [],
      showBadges = this.tool === 'pick' && !this.pts.length;
    // sizes first, so the badges can keep clear of their boxes
    this.cons.forEach((c, i) => {
      if (isSize(c)) {
        const where = this.sizeSpot(c);
        if (!where) return;
        const spot = shift(where.at, where.out, 22),
          v = c.ref ? measure(this.ents, c) : c.v;
        placed.push(viewport.screen(this.world(spot)));
        if (c.ref || !D) {
          const e = P(`skr${i}`, 'readout skref' + (i === picked ? ' on' : ''), viewport.screen(this.world(spot)), '');
          e.textContent = `(${c.t === 'angle' ? +v.toFixed(2) + '°' : fmt(v) + ' ' + docStore.doc.units})`;
          e.title = 'Reference size: shows the size, does not set it. Click to pick it.';
          e.onclick = () => this.pickRule(i);
        } else {
          D(
            `dimsk${i}`,
            this.world(spot),
            v,
            (x, typed) => this.setSize(i, x, typed),
            KINDS[c.t].says + (c.x ? ` = ${c.x}` : ''),
            c.t === 'angle',
          );
          const box = document.querySelector<HTMLElement>(`[data-k="dimsk${i}"]`);
          if (box) {
            box.classList.toggle('skon', i === picked);
            box.classList.toggle('linked', !!c.x);
            box.onpointerdown = () => this.pickRule(i);
          }
        }
      }
    });
    if (!showBadges) return;
    this.cons.forEach((c, i) => {
      if (isSize(c)) return;
      const r = refsOf(c),
        homes: { at: V2; along: V2; key: string }[] = [];
      for (const e of r.ents) {
        const a = this.anchorOf(e);
        if (a) homes.push({ ...a, key: 'e' + e });
      }
      if (!homes.length)
        for (const p of r.pts) {
          const at = pointAt(this.ents, p);
          if (at) homes.push({ at, along: [1, 0], key: 'p' + at.map(v => v.toFixed(4)).join() });
        }
      homes.forEach((h, n) => {
        const k = stack.get(h.key) ?? 0;
        stack.set(h.key, k + 1);
        const normal: V2 = [-h.along[1], h.along[0]];
        let spot = shift(shift(h.at, normal, -16), h.along, 22 * k),
          scr = viewport.screen(this.world(spot));
        // step along until clear of the badges already placed
        for (
          let tries = 0;
          tries < 8 && placed.some(q => Math.abs(q.x - scr.x) < 22 && Math.abs(q.y - scr.y) < 22);
          tries++
        ) {
          spot = shift(spot, h.along, 22);
          scr = viewport.screen(this.world(spot));
        }
        placed.push(scr);
        const e = P(`skc${i}_${n}`, 'skc' + (i === picked ? ' on' : ''), scr, KINDS[c.t].badge);
        e.title = KINDS[c.t].says + '. Click to pick it.';
        e.setAttribute('aria-label', KINDS[c.t].says);
        e.onclick = () => this.pickRule(i);
      });
    });
  }
  /** Where a size's box goes, and which way is outward from the shape. */
  private sizeSpot(c: Constraint): { at: V2; out: V2 } | null {
    const mid = (a: V2, b: V2): V2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
      across = (a: V2, b: V2): V2 => {
        const d = dist2(a, b) || 1;
        return [-(b[1] - a[1]) / d, (b[0] - a[0]) / d];
      };
    if (c.t === 'length') {
      const e = this.ents[c.e];
      return e?.t === 'line' ? { at: mid(e.a, e.b), out: across(e.a, e.b) } : null;
    }
    if (c.t === 'distance') {
      const a = pointAt(this.ents, c.p1),
        b = pointAt(this.ents, c.p2);
      if (!a || !b) return null;
      if (c.dir === 'x') return { at: [(a[0] + b[0]) / 2, Math.min(a[1], b[1])], out: [0, -1] };
      if (c.dir === 'y') return { at: [Math.max(a[0], b[0]), (a[1] + b[1]) / 2], out: [1, 0] };
      return { at: mid(a, b), out: across(a, b) };
    }
    if (c.t === 'pointLine') {
      const e = this.ents[c.e],
        p = pointAt(this.ents, c.p);
      if (e?.t !== 'line' || !p) return null;
      const d = dist2(e.a, e.b) || 1,
        u: V2 = [(e.b[0] - e.a[0]) / d, (e.b[1] - e.a[1]) / d],
        t = (p[0] - e.a[0]) * u[0] + (p[1] - e.a[1]) * u[1],
        foot: V2 = [e.a[0] + u[0] * t, e.a[1] + u[1] * t];
      return { at: mid(p, foot), out: u };
    }
    if (c.t === 'radius') {
      const e = this.ents[c.e];
      if (e?.t === 'ellipse') {
        const t = c.axis === 'y' ? Math.PI / 2 : 0,
          p = pointOn(e, t),
          d = Math.hypot(p[0] - e.c[0], p[1] - e.c[1]) || 1;
        return { at: [(p[0] + e.c[0]) / 2, (p[1] + e.c[1]) / 2], out: [(e.c[1] - p[1]) / d, (p[0] - e.c[0]) / d] };
      }
      if (e?.t === 'circle')
        return { at: [e.c[0] + e.r * Math.SQRT1_2, e.c[1] + e.r * Math.SQRT1_2], out: [Math.SQRT1_2, Math.SQRT1_2] };
      if (e?.t === 'arc') {
        const q = arcFrom3(e.a, e.m, e.b),
          d = q ? dist2(e.m, q.c) || 1 : 1;
        return { at: e.m, out: q ? [(e.m[0] - q.c[0]) / d, (e.m[1] - q.c[1]) / d] : [0, 1] };
      }
      return null;
    }
    if (c.t === 'angle') {
      const a = this.ents[c.e1],
        b = this.ents[c.e2];
      if (a?.t !== 'line' || b?.t !== 'line') return null;
      for (const p of [a.a, a.b])
        for (const q of [b.a, b.b])
          if (same(p, q)) {
            const o1 = same(a.a, p) ? a.b : a.a,
              o2 = same(b.a, q) ? b.b : b.a,
              u = [o1[0] - p[0], o1[1] - p[1]],
              w = [o2[0] - p[0], o2[1] - p[1]],
              lu = Math.hypot(u[0], u[1]) || 1,
              lw = Math.hypot(w[0], w[1]) || 1,
              bis: V2 = [u[0] / lu + w[0] / lw, u[1] / lu + w[1] / lw],
              lb = Math.hypot(bis[0], bis[1]) || 1;
            return { at: p, out: [bis[0] / lb, bis[1] / lb] };
          }
      return { at: mid(mid(a.a, a.b), mid(b.a, b.b)), out: [0, 1] };
    }
    return null;
  }
}
/** A polyline as dashes about `step` long, as segment pairs for drawing. */
function dashed(P: V2[], step: number): number[] {
  const out: number[] = [];
  let on = true,
    left = step;
  for (let i = 0; i + 1 < P.length; i++) {
    let a = P[i];
    const b = P[i + 1];
    let d = dist2(a, b);
    while (d > 1e-9) {
      const k = Math.min(left, d),
        t = k / d,
        q: V2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (on) out.push(a[0], a[1], 0.06, q[0], q[1], 0.06);
      a = q;
      d -= k;
      left -= k;
      if (left <= 1e-9) {
        on = !on;
        left = step;
      }
    }
  }
  return out;
}
const straightPx = (a: V2, b: V2): V2[] => {
  const n = Math.max(2, Math.round(dist2(a, b)));
  return Array.from(
    { length: n },
    (_, i) => [a[0] + ((b[0] - a[0]) * i) / (n - 1), a[1] + ((b[1] - a[1]) * i) / (n - 1)] as V2,
  );
};
function sample(e: Entity): V2[] {
  if (e.t === 'line') return [e.a, e.b];
  if (e.t === 'spline' || e.t === 'ellipse') return sampleCurve(e, undefined, undefined, 0.4);
  if (e.t === 'circle')
    return Array.from(
      { length: 65 },
      (_, i) => [e.c[0] + e.r * Math.cos((i * Math.PI) / 32), e.c[1] + e.r * Math.sin((i * Math.PI) / 32)] as V2,
    );
  const q = arcFrom3(e.a, e.m, e.b);
  if (!q) return [e.a, e.b];
  return Array.from({ length: 41 }, (_, i) => {
    const t = q.s + ((q.e - q.s) * i) / 40;
    return [q.c[0] + q.r * Math.cos(t), q.c[1] + q.r * Math.sin(t)] as V2;
  });
}
/** Flat drawing mode: the one sketcher for 3D Design. */
export const sketcher = new Sketcher();
