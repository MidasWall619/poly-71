// Section view, as Fusion's Section Analysis: a flat cut through the design, so you can see inside.
// Everything on one side of the cut is hidden on the screen (nothing in the design changes). Where the cut passes
// through a part, the geometry engine works out the exact cut face, which is filled in and its area given.
//
// The cut is a plane square to X, Y or Z, or to a flat face you picked, moved along by an offset. The view clips
// with one THREE.Plane that is changed in place as the offset moves, so dragging the slider costs nothing; the
// cut faces follow a moment later from the worker.
import * as THREE from 'three';
import { docStore, boundsAll, matrixOf, fmt, unitFactor } from './store';
import { viewport } from './view';
import { toast } from './tools';
import { icon } from './icons';
import type { V3 } from '../shared/types';

type Axis = 'x' | 'y' | 'z' | 'face';
export const section = {
  on: false,
  axis: 'z' as Axis,
  /** The plane's direction (world), and a point it passes through at offset 0. */
  n: [0, 0, 1] as V3,
  base: [0, 0, 0] as V3,
  /** How far along n the cut is from base, mm. */
  offset: 0,
  /** Keep the other side. */
  flip: false,
  /** Exact cut face areas by part, from the last finished cut. */
  areas: new Map<string, number>(),
  skipped: 0,
};
const plane = new THREE.Plane();
let caps: THREE.Group | null = null,
  el: HTMLElement | null = null,
  asked = 0,
  timer = 0,
  lastDoc: unknown = null;

const AXES: Record<'x' | 'y' | 'z', V3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const solidNodes = () =>
  docStore.doc.nodes.filter(n => !n.hidden && !n.hole && !(n.type === 'sketch' && n.params.op === 'lines'));

/** The design's extent along the cut's direction: the offsets where the cut just touches it. */
function range(): [number, number] {
  const l = solidNodes();
  if (!l.length) return [-10, 10];
  const b = boundsAll(l),
    n = new THREE.Vector3(...section.n),
    o = new THREE.Vector3(...section.base);
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < 8; i++) {
    const c = new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z),
      d = c.sub(o).dot(n);
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  return [lo, hi];
}
/** The cut, as the view needs it: points kept are those with n·x ≤ n·(base + offset·n), or ≥ when flipped. */
function place() {
  const n = new THREE.Vector3(...section.n),
    at = new THREE.Vector3(...section.base).addScaledVector(n, section.offset);
  plane.setFromNormalAndCoplanarPoint(section.flip ? n : n.clone().negate(), at);
}

/** Switches the section view on (cutting across the middle of the design, square to Z) or off. */
export function toggleSection(on = !section.on) {
  if (on === section.on) return;
  section.on = on;
  if (on) {
    if (!solidNodes().length) {
      section.on = false;
      return toast('There is nothing solid to cut through yet.', 'bad');
    }
    const s = docStore.sub,
      node = s?.kind === 'face' ? docStore.node(s.id) : null,
      f = node ? docStore.built.get(node.id)?.faces[s!.ids[0]] : null;
    if (f?.kind === 'flat') return fromFace();
    setAxis('z');
  } else {
    viewport.clip = [];
    clearCaps();
    restyle();
  }
  draw();
}
/** Cut square to an axis, through the middle of the design. */
export function setAxis(a: 'x' | 'y' | 'z') {
  section.axis = a;
  section.n = AXES[a];
  section.base = [0, 0, 0];
  const [lo, hi] = range();
  section.offset = +((lo + hi) / 2).toFixed(3);
  apply();
}
/** Cut along the picked flat face: the cut starts on the face and goes into the part. */
export function fromFace() {
  const s = docStore.sub,
    node = s?.kind === 'face' ? docStore.node(s.id) : null,
    f = node && docStore.built.get(node.id)?.faces[s!.ids[0]];
  if (!node || f?.kind !== 'flat') return toast('Pick a flat face first (click a part, then click its face).', 'bad');
  const m = matrixOf(node),
    c = new THREE.Vector3(...f.c).applyMatrix4(m),
    n = new THREE.Vector3(...f.n).applyQuaternion(new THREE.Quaternion(...node.q)).normalize();
  section.axis = 'face';
  section.n = [n.x, n.y, n.z];
  section.base = [c.x, c.y, c.z];
  section.offset = 0;
  section.on = true;
  apply();
  draw();
}
/** Moves the cut to this offset (mm along its direction). */
export function setOffset(v: number) {
  section.offset = v;
  place();
  viewport.draw();
  ask();
  draw();
}
/** Keeps the other side of the cut instead. */
export function flipSection() {
  section.flip = !section.flip;
  apply();
}

function apply() {
  place();
  if (viewport.clip[0] !== plane) {
    viewport.clip = [plane];
    restyle();
  }
  viewport.draw();
  ask(true);
  draw();
}
/** Parts pick up (or drop) the clipping on their next restyle. */
function restyle() {
  viewport.sync();
}

function clearCaps() {
  if (!caps) return;
  viewport.scene.remove(caps);
  caps.traverse(o => {
    (o as any).geometry?.dispose();
    (o as any).material?.dispose();
  });
  caps = null;
  section.areas.clear();
  viewport.draw();
}
/** Asks the worker for the exact cut faces, a moment after the last change. */
function ask(now = false) {
  clearTimeout(timer);
  timer = window.setTimeout(() => void cutFaces(), now ? 0 : 140);
}
async function cutFaces() {
  if (!section.on) return;
  const id = ++asked,
    nodes = solidNodes(),
    n = section.n,
    p: V3 = [0, 1, 2].map(i => section.base[i] + n[i] * section.offset) as V3;
  lastDoc = docStore.doc;
  let r: { caps: { id: string; pos: number[]; idx: number[]; area: number }[]; skipped: string[] };
  try {
    r = await docStore.call('section', { nodes, p, n });
  } catch (e: any) {
    if (id === asked) toast(e.message, 'bad');
    return;
  }
  if (id !== asked || !section.on) return; // a newer cut is on its way
  clearCaps();
  caps = new THREE.Group();
  caps.name = 'section caps';
  // the cut faces sit a hair on the kept side, so they never flicker against the cut-away part
  const nudge = new THREE.Vector3(...n).multiplyScalar(section.flip ? 0.004 : -0.004);
  for (const c of r.caps) {
    const node = docStore.node(c.id),
      geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3));
    geo.setIndex(c.idx);
    geo.translate(nudge.x, nudge.y, nudge.z);
    const col = new THREE.Color(node?.color ?? '#888888').lerp(new THREE.Color('#000000'), 0.35),
      m = new THREE.Mesh(geo, hatched(col));
    m.userData.id = c.id;
    caps.add(m);
    section.areas.set(c.id, c.area);
  }
  section.skipped = r.skipped.length;
  viewport.scene.add(caps);
  viewport.draw();
  draw();
}
/** A cut face's look: the part's colour, darker, with fine diagonal hatching as on a drawing. */
function hatched(c: THREE.Color) {
  const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      'float hl=step(.82,fract((gl_FragCoord.x-gl_FragCoord.y)/9.));outgoingLight=mix(outgoingLight,outgoingLight*1.9+.08,hl);\n#include <opaque_fragment>',
    );
  };
  return m;
}
// a changed design needs its cut faces worked out again (the clipping itself follows the parts on its own)
docStore.on(() => {
  if (section.on && lastDoc !== docStore.doc) {
    lastDoc = docStore.doc;
    ask();
  }
  draw();
});

// ---------- the little card in the view ----------
function draw() {
  if (!el) {
    el = document.createElement('div');
    el.id = 'section';
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', 'Section view');
    document.getElementById('stage')!.append(el);
    el.onclick = e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-s]');
      if (!b) return;
      const k = b.dataset.s!;
      if (k === 'x' || k === 'y' || k === 'z') setAxis(k);
      else if (k === 'face') fromFace();
      else if (k === 'flip') flipSection();
      else if (k === 'close') toggleSection(false);
    };
    el.oninput = e => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.s === 'slide') setOffset(+t.value);
    };
    el.onchange = e => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.s !== 'off') return;
      const v = parseFloat(t.value.replace(',', '.'));
      if (!Number.isFinite(v)) return toast('Type a number for how far along the cut is.', 'bad');
      setOffset(v * unitFactor());
    };
  }
  el.hidden = !section.on;
  if (!section.on) return;
  const [lo, hi] = range(),
    pad = Math.max(1, (hi - lo) * 0.02),
    u = docStore.doc.units,
    area = [...section.areas.values()].reduce((a, b) => a + b, 0),
    sq = String(+(area / unitFactor() ** 2).toFixed(docStore.doc.units === 'mm' ? 2 : 4)),
    b = (k: string, label: string, on = false, tip = '') =>
      `<button data-s="${k}" class="${on ? 'on' : ''}" title="${tip || label}">${label}</button>`;
  const html =
    `<div class="row"><b>${icon('section')}Section</b>` +
    b('x', 'X', section.axis === 'x', 'Cut square to X') +
    b('y', 'Y', section.axis === 'y', 'Cut square to Y') +
    b('z', 'Z', section.axis === 'z', 'Cut square to Z') +
    b('face', 'Face', section.axis === 'face', 'Cut along the flat face you picked') +
    b('flip', 'Flip', section.flip, 'Keep the other side') +
    `<button data-s="close" class="x" title="Close the section view" aria-label="Close">${icon('x')}</button></div>` +
    `<div class="row"><input type="range" data-s="slide" aria-label="Where the cut is" min="${(lo - pad).toFixed(3)}" max="${(hi + pad).toFixed(3)}" step="${((hi - lo) / 400 || 0.01).toPrecision(2)}" value="${section.offset}">` +
    `<label><input type="text" data-s="off" inputmode="decimal" aria-label="How far along" value="${fmt(section.offset)}"> ${u}</label></div>` +
    `<p>${section.areas.size ? `Cut face ${sq} ${u}² across ${section.areas.size} part${section.areas.size > 1 ? 's' : ''}.` : 'The cut misses every part here.'}${section.skipped ? ` ${section.skipped} scanned mesh${section.skipped > 1 ? 'es are' : ' is'} cut open, with no face filled in.` : ''}</p>`;
  if (el.dataset.h === html) return;
  const focus = document.activeElement as HTMLInputElement | null,
    keep = focus && el.contains(focus) ? focus.dataset.s : null;
  el.dataset.h = html;
  if (keep === 'slide' || keep === 'off') {
    // don't rebuild under a finger or a cursor: just refresh the words
    el.querySelector('p')!.outerHTML = html.slice(html.lastIndexOf('<p>'));
    return;
  }
  el.innerHTML = html;
}
