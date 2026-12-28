// Sewing patterns in the app: the Body form window (measurements in, six body pieces out) and the Pattern window for
// any part: where the seams go, what's left open, and the pattern itself, to print at full size or save.
import * as THREE from 'three';
import { docStore, matrixOf, uid } from './store';
import { dialog } from './ui/topbar';
import { toast } from './tools';
import { icon } from './icons';
import { viewport } from './view';
import * as platform from './platform';
import { printHtml } from './cdialog';
import type { Node, V3 } from '../shared/types';
import type { SeamPlan } from '../shared/pattern/flatten';
import {
  patternDXF,
  patternPages,
  patternSVG,
  PATTERN_DEFAULTS,
  PAPERS,
  type PatternOptions,
} from '../shared/pattern/layout';
import type { PatternResult } from '../shared/pattern/run';
import {
  BODY_MEASURES,
  BODY_PIECES,
  bodyPiece,
  bodyProblem,
  bodySeams,
  type Body,
  type BodyPiece,
} from '../shared/pattern/bodyform';

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const KEEP = 'kk.body';

/** Where the kernel puts a body piece: it sits it on the mat, centred, so the piece's own origin is here. */
function pieceOrigin(piece: BodyPiece, b: Body): V3 {
  const s = bodyPiece(piece, b),
    lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < s.pos.length; i += 3)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], s.pos[i + k]);
      hi[k] = Math.max(hi[k], s.pos[i + k]);
    }
  return [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]];
}
/** A plan moved by -o (from the body's space into a piece's own). */
function shiftPlan(p: SeamPlan, o: V3): SeamPlan {
  const mv = (q: V3): V3 => [q[0] - o[0], q[1] - o[1], q[2] - o[2]];
  return {
    planes: p.planes.map(x => ({ ...x, p: mv(x.p) })),
    open: p.open.map(x => ({ ...x, p: mv(x.p) })),
    lines: p.lines.map(l => l.map(mv)),
    skip: p.skip.map(mv),
  };
}

// ---------- the Body form window ----------
/** Opens the Body form window: type your measurements, get a torso, arms, legs and a head to make patterns on. */
export function bodyForm() {
  let kept: Partial<Body> = {};
  try {
    kept = JSON.parse(localStorage.getItem(KEEP) || '{}');
  } catch {
    /* nothing kept */
  }
  const groups: [string, (keyof Body)[]][] = [
    [
      'Round',
      [
        'chest',
        'waist',
        'hips',
        'neck',
        'armhole',
        'upperArm',
        'elbow',
        'wrist',
        'thigh',
        'knee',
        'calf',
        'ankle',
        'head',
      ],
    ],
    ['Across and along', ['shoulders', 'shoulderToElbow', 'armLength', 'headHeight']],
    [
      'Up from the floor',
      [
        'ankleHeight',
        'kneeHeight',
        'crotchHeight',
        'hipHeight',
        'waistHeight',
        'chestHeight',
        'shoulderHeight',
        'neckHeight',
      ],
    ],
  ];
  const row = (k: keyof Body) => {
    const m = BODY_MEASURES.find(x => x[0] === k)!;
    return `<label class="bm"><span>${m[1]}<small>${m[2]}</small></span><input type="text" inputmode="decimal" data-m="${k}" value="${kept[k] ?? ''}" placeholder="mm"></label>`;
  };
  const d = dialog(
    'Body form',
    `<div class="bform"><p class="lead">Your measurements, in millimetres, with a tape measure (snug, not tight). You get a torso, two arms, two legs and a head, each the size round you measured at the height you measured it, to make sewing patterns on: pick a piece and choose Pattern. The measurements stay on this computer.</p>${groups
      .map(([g, ks]) => `<h3>${g}</h3><div class="bgrid">${ks.map(row).join('')}</div>`)
      .join('')}<p class="bad" hidden></p></div>`,
    `<button class="tb hot" data-k="make">Make the body form</button>`,
  );
  d.classList.add('bodyform');
  d.querySelector<HTMLButtonElement>('[data-k=make]')!.onclick = () => {
    const b: any = {};
    for (const [k] of BODY_MEASURES)
      b[k] = parseFloat((d.querySelector<HTMLInputElement>(`[data-m=${k}]`)!.value || '').replace(',', '.'));
    const problem = bodyProblem(b),
      bad = d.querySelector<HTMLElement>('.bad')!;
    if (problem) {
      bad.hidden = false;
      bad.textContent = problem;
      return;
    }
    try {
      localStorage.setItem(KEEP, JSON.stringify(b));
    } catch {
      /* storage off */
    }
    const nodes: Node[] = BODY_PIECES.map(({ k, name }) => {
      const o = pieceOrigin(k, b);
      return {
        id: uid(),
        type: 'bodyform',
        name: `Body form: ${name.toLowerCase()}`,
        params: { piece: k, ...b },
        pos: o,
        q: [0, 0, 0, 1],
        color: '#d9c2a6',
        hole: false,
        steps: [],
        pattern: { plan: shiftPlan(bodySeams(k, b, bodyPiece(k, b)), o), opts: {} },
      } as Node;
    });
    docStore.set({ ...docStore.doc, nodes: [...docStore.doc.nodes, ...nodes] });
    docStore.select(nodes.map(n => n.id));
    d.close();
    void docStore.settled().then(() => viewport.fit(docStore.sel));
    toast('Body form made. Pick a piece and choose Pattern for its sewing pattern.');
  };
}

// ---------- the Pattern window ----------
const fmtM = (mm: number) => (mm / 1000).toFixed(2);
const tint = (s: number) => (s < 0.01 ? '#bfe3c0' : s < 0.03 ? '#f4e39a' : s < 0.06 ? '#f6b26b' : '#e57373');

/** A default plan for a part with none: cut down the middle, so a closed part opens into two halves. */
function firstPlan(node: Node): SeamPlan {
  const b = docStore.built.get(node.id)!,
    c: V3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  return { planes: [{ p: c, n: [1, 0, 0], name: 'centre line' }], lines: [], open: [], skip: [] };
}

/** Opens the Pattern window for the picked part. */
export function patternFor(id?: string) {
  const node0 = docStore.node(id ?? docStore.sel[0] ?? '');
  if (!node0) return toast('Pick a part first: its surface becomes the pattern.');
  const built = docStore.built.get(node0.id);
  if (!built || !built.idx.length) return toast('That part has nothing to make a pattern from yet.');
  if (built.wire) return toast('A sketch kept as lines has no surface to make a pattern from.');
  const nodeId = node0.id;
  const cur = () => docStore.node(nodeId)!;
  let plan: SeamPlan = structuredClone(cur().pattern?.plan ?? firstPlan(cur())),
    opts: PatternOptions = { ...PATTERN_DEFAULTS, name: cur().name || 'Pattern', ...(cur().pattern?.opts ?? {}) },
    paper = 'a4',
    res: PatternResult | null = null,
    busy = 0;
  const b = built,
    mid: V3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  const d = dialog(
    `Pattern: ${esc(cur().name || 'part')}`,
    `<div class="pat"><div class="pview"><div class="pwait">Working out the pattern…</div></div><div class="pside">
<h3>Seams</h3><ul class="plist" data-l="planes"></ul><ul class="plist" data-l="lines"></ul>
<div class="padd"><button class="tb" data-add="centre">Centre line</button><button class="tb" data-add="sides">Front and back</button><label>Ring round at <input type="text" inputmode="decimal" data-ring placeholder="height"> mm <button class="tb" data-add="ring">Add</button></label><button class="tb" data-add="draw">${icon('sketch')}Draw one on the part</button></div>
<h3>Openings</h3><ul class="plist" data-l="open"></ul>
<div class="padd"><label>Open above <input type="text" inputmode="decimal" data-oa placeholder="height"> mm <button class="tb" data-add="above">Add</button></label><label>Open below <input type="text" inputmode="decimal" data-ob placeholder="height"> mm <button class="tb" data-add="below">Add</button></label><small>Click a piece in the picture to leave it out, or click it again to put it back.</small><ul class="plist" data-l="skip"></ul></div>
<h3>Pattern</h3><div class="popts">
<label>Seam allowance <input type="text" inputmode="decimal" data-o="allowance"> mm</label>
<label>Notch every <input type="text" inputmode="decimal" data-o="notchEvery"> mm</label>
<label>Fabric width <input type="text" inputmode="decimal" data-o="fabric"> mm</label>
<label class="chk"><input type="checkbox" data-o="pairs"> Mirror-image pieces once, cut 2</label>
<label>Paper <select data-paper>${Object.entries(PAPERS)
      .map(([k, p]) => `<option value="${k}">${p.name}</option>`)
      .join('')}</select></label></div>
<div class="pres"></div></div></div>`,
    `<button class="tb hot" data-k="print">${icon('print')}Print at full size</button><button class="tb" data-k="svg">SVG</button><button class="tb" data-k="dxf">DXF</button>`,
  );
  d.classList.add('pattern');
  const $ = <T extends HTMLElement>(s: string) => d.querySelector(s) as T;
  for (const k of ['allowance', 'notchEvery', 'fabric'] as const)
    $<HTMLInputElement>(`[data-o=${k}]`).value = String(opts[k]);
  $<HTMLInputElement>('[data-o=pairs]').checked = opts.pairs;

  // seam lines on the part, while the window is open
  const lines = new THREE.Group();
  viewport.overlay.add(lines);
  const showSeams = (extra: V3[] = []) => {
    for (const c of [...lines.children]) {
      lines.remove(c);
      (c as any).geometry?.dispose();
    }
    const m = matrixOf(cur()),
      w = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(m).toArray();
    if (res?.seams.length) {
      const p: number[] = [];
      for (let i = 0; i < res.seams.length; i += 3) p.push(...w(res.seams[i], res.seams[i + 1], res.seams[i + 2]));
      lines.add(viewport.fatLines(p, '#c0392b', 2.6));
    }
    if (extra.length > 1) {
      const p: number[] = [];
      for (let i = 1; i < extra.length; i++) p.push(...w(...extra[i - 1]), ...w(...extra[i]));
      lines.add(viewport.fatLines(p, '#1f6feb', 3.2, true));
    }
    viewport.draw();
  };

  const save = () =>
    docStore.set(
      docStore.patch(nodeId, {
        pattern: {
          plan: structuredClone(plan),
          opts: { allowance: opts.allowance, notchEvery: opts.notchEvery, fabric: opts.fabric, pairs: opts.pairs },
        },
      }),
    );
  const lists = () => {
    const item = (l: string, i: number, text: string) =>
      `<li>${esc(text)}<button class="ib" data-del="${l}:${i}" aria-label="Remove">${icon('x')}</button></li>`;
    $('[data-l=planes]').innerHTML = plan.planes.map((p, i) => item('planes', i, p.name || 'a seam')).join('');
    $('[data-l=lines]').innerHTML = plan.lines.map((_, i) => item('lines', i, `drawn seam ${i + 1}`)).join('');
    $('[data-l=open]').innerHTML = plan.open.map((p, i) => item('open', i, p.name || 'an opening')).join('');
    $('[data-l=skip]').innerHTML = plan.skip.length
      ? item('skip', -1, `${plan.skip.length} piece${plan.skip.length > 1 ? 's' : ''} left out (put back)`)
      : '';
  };
  const preview = () => {
    const v = $('.pview');
    if (!res) return;
    const sh = res.sheet;
    if (!sh.pieces.length) {
      v.innerHTML = `<p class="bad">${esc(res.problems[0] || 'No pieces: everything is left out.')}</p>`;
      return;
    }
    const fills = sh.pieces
      .map((p, i) => {
        const tris: string[] = [];
        for (let t = 0; t < p.mesh.tri.length; t += 3) {
          const [a, b2, c] = [p.mesh.p[p.mesh.tri[t]], p.mesh.p[p.mesh.tri[t + 1]], p.mesh.p[p.mesh.tri[t + 2]]];
          tris.push(
            `<path d="M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b2[0].toFixed(1)} ${b2[1].toFixed(1)}L${c[0].toFixed(1)} ${c[1].toFixed(1)}Z" fill="${tint(p.mesh.s[t / 3])}"/>`,
          );
        }
        return `<g data-pc="${i}" class="pc">${tris.join('')}</g>`;
      })
      .join('');
    v.innerHTML = `<svg viewBox="0 0 ${sh.width} ${sh.height}" xmlns="http://www.w3.org/2000/svg"><g class="fills" stroke="none">${fills}</g><g pointer-events="none">${patternSVG(sh, opts, true, false)}</g></svg>`;
    const hard = sh.pieces.filter(p => p.stretch > 0.05),
      fabricLen = sh.height;
    $('.pres').innerHTML =
      `<p><b>${sh.pieces.length} piece${sh.pieces.length > 1 ? 's' : ''}</b> (${sh.pieces.reduce((a, p) => a + p.cut, 0)} to cut), ${fmtM(fabricLen)} m of ${(opts.fabric / 10).toFixed(0)} cm wide fabric.</p>` +
      `<p class="note">Colour shows stretch: green under 1%, yellow under 3%, orange under 6%, red more. Fur and stretchy fabric take a few percent; woven fabric doesn't.</p>` +
      hard
        .map(
          p =>
            `<p class="warn">${esc(p.name)} stretches up to ${(p.stretch * 100).toFixed(0)}%: a seam across it would help.</p>`,
        )
        .join('') +
      sh.mismatch
        .map(
          m =>
            `<p class="warn">Seam ${esc(m.seam)}: its two sides are ${m.a.toFixed(0)} and ${m.b.toFixed(0)} mm, so ease one in.</p>`,
        )
        .join('') +
      res.problems.map(p => `<p class="warn">${esc(p)}</p>`).join('');
  };
  const go = async () => {
    const me = ++busy;
    $('.pview').classList.add('busy');
    const bnow = docStore.built.get(nodeId);
    if (!bnow) return;
    try {
      const r = await docStore.call<PatternResult>('pattern', { pos: bnow.pos, tri: bnow.idx, plan, opts });
      if (me !== busy) return;
      res = r;
      preview();
      showSeams();
    } catch (e: any) {
      if (me === busy) $('.pview').innerHTML = `<p class="bad">${esc(e?.message || String(e))}</p>`;
    } finally {
      if (me === busy) $('.pview').classList.remove('busy');
    }
  };
  const changed = () => {
    lists();
    save();
    void go();
  };
  lists();
  void go();

  const num = (sel: string) => parseFloat(($<HTMLInputElement>(sel).value || '').replace(',', '.'));
  // heights typed are from the floor the part stands on (its lowest point)
  const zOf = (h: number) => b.min[2] + h;
  d.addEventListener('click', e => {
    const t = e.target as HTMLElement,
      add = t.closest<HTMLElement>('[data-add]')?.dataset.add,
      del = t.closest<HTMLElement>('[data-del]')?.dataset.del,
      pc = t.closest<SVGElement>('[data-pc]')?.dataset.pc,
      k = t.closest<HTMLElement>('[data-k]')?.dataset.k;
    if (add === 'centre') plan.planes.push({ p: mid, n: [1, 0, 0], name: 'centre line' });
    else if (add === 'sides') plan.planes.push({ p: mid, n: [0, 1, 0], name: 'front and back' });
    else if (add === 'ring') {
      const h = num('[data-ring]');
      if (!(h > 0)) return toast('Type the height for the ring seam, from the bottom of the part.', 'bad');
      plan.planes.push({ p: [mid[0], mid[1], zOf(h)], n: [0, 0, 1], name: `ring round at ${h} mm` });
    } else if (add === 'above' || add === 'below') {
      const h = num(add === 'above' ? '[data-oa]' : '[data-ob]');
      if (!(h > 0)) return toast('Type the height, from the bottom of the part.', 'bad');
      plan.open.push({ p: [mid[0], mid[1], zOf(h)], n: [0, 0, add === 'above' ? 1 : -1], name: `open ${add} ${h} mm` });
    } else if (add === 'draw') return drawSeam();
    else if (del) {
      const [l, i] = del.split(':');
      if (l === 'skip') plan.skip = [];
      else (plan as any)[l].splice(+i, 1);
    } else if (pc !== undefined && res) {
      const p = res.sheet.pieces[+pc];
      for (const i of p.panels) plan.skip.push(res.middles[i]);
    } else if (k === 'print' && res?.sheet.pieces.length) {
      const pg = patternPages(res.sheet, opts, paper);
      printHtml(pg.html);
      toast(
        `${pg.pages} page${pg.pages > 1 ? 's' : ''}. Print at 100% (actual size), then check the 100 mm line with a ruler.`,
      );
      return;
    } else if (k === 'svg' && res?.sheet.pieces.length) {
      void platform
        .saveFile(`${opts.name} pattern.svg`, patternSVG(res.sheet, opts))
        .then(w => w && toast('Pattern saved.'));
      return;
    } else if (k === 'dxf' && res?.sheet.pieces.length) {
      void platform.saveFile(`${opts.name} pattern.dxf`, patternDXF(res.sheet)).then(w => w && toast('Pattern saved.'));
      return;
    } else return;
    changed();
  });
  d.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.paper !== undefined) {
      paper = t.value;
      return;
    }
    const o = t.dataset.o as keyof PatternOptions | undefined;
    if (!o) return;
    if (o === 'pairs') opts = { ...opts, pairs: t.checked };
    else {
      const v = parseFloat(t.value.replace(',', '.'));
      if (!(v >= 0) || (o !== 'allowance' && !(v > 0))) return toast('That needs a number.', 'bad');
      opts = { ...opts, [o]: v };
    }
    changed();
  });
  const close0 = d.onclose;
  d.onclose = e => {
    viewport.overlay.remove(lines);
    viewport.draw();
    (close0 as any)?.call(d, e);
  };

  /** Click points on the part to draw a seam along its surface; Enter keeps it, Escape drops it. */
  function drawSeam() {
    const pts: V3[] = [],
      inv = matrixOf(cur()).invert(),
      el = viewport.el;
    d.onclose = null;
    d.close();
    toast('Click points on the part for the seam to run through. Enter to keep it, Escape to stop.');
    const down = (e: PointerEvent) => {
      const r = el.getBoundingClientRect(),
        h = viewport.pick(e.clientX - r.left, e.clientY - r.top);
      if (!h || h.id !== nodeId) return;
      e.stopPropagation();
      e.preventDefault();
      pts.push(h.point.clone().applyMatrix4(inv).toArray() as V3);
      showSeams(pts);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      el.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
      if (e.key === 'Enter' && pts.length > 1) plan.lines.push(pts);
      document.body.append(d);
      d.showModal();
      d.onclose = () => {
        viewport.overlay.remove(lines);
        viewport.draw();
        d.remove();
      };
      changed();
    };
    el.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
  }
}
