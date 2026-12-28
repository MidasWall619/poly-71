// Contact sets and the clash (interference) check, as other CAD has them.
// Contact: parts in the set stop where they meet instead of passing through each other, whether moved by hand or by
// a joint (the work is done in Store.keepApart, with ../shared/collide.ts). Clash check: the geometry engine
// intersects every pair of parts exactly and the overlaps are shown in red with their volumes.
import * as THREE from 'three';
import { docStore } from './store';
import { viewport } from './view';
import { toast } from './tools';

/** The parts in the contact set, if it is on. */
export const contactParts = () => (docStore.doc.contact?.on ? docStore.doc.contact.parts : []);

/** Puts the picked parts in the contact set (switching it on), or takes them out if they are all in it already. */
export function toggleContact(ids = docStore.sel) {
  const c = docStore.doc.contact ?? { on: false, parts: [] },
    all = ids.length > 0 && c.on && ids.every(id => c.parts.includes(id));
  if (!all && ids.length + c.parts.filter(id => !ids.includes(id)).length < 2)
    return toast('A contact set needs at least two parts. Pick them, then Contact.', 'bad');
  const parts = all ? c.parts.filter(id => !ids.includes(id)) : [...new Set([...c.parts, ...ids])],
    on = parts.length >= 2;
  docStore.set({ ...docStore.doc, contact: { on, parts } });
  toast(
    on
      ? `${parts.length} parts in the contact set: they stop where they meet instead of passing through each other.`
      : 'Contact is off: parts can pass through each other.',
  );
}
/** Switches the contact set on or off, keeping its parts. */
export function contactOn(on: boolean) {
  const c = docStore.doc.contact;
  if (!c?.parts.length) return toast('Pick two or more parts, then Contact.', 'bad');
  docStore.set({ ...docStore.doc, contact: { ...c, on } });
  toast(on ? 'Contact is on.' : 'Contact is off: parts can pass through each other.');
}

/** The last clash check: what it found, and the red overlaps on the view. */
export const clashes = {
  found: [] as { a: string; b: string; volume: number }[],
  shown: null as THREE.Group | null,
  doc: null as unknown,
};
/** Clears the red overlaps from the view. */
export function clearClashes() {
  if (clashes.shown) {
    viewport.overlay.remove(clashes.shown);
    clashes.shown.traverse(o => (o as any).geometry?.dispose());
  }
  clashes.shown = null;
  clashes.found = [];
  clashes.doc = null;
  viewport.draw();
  docStore.ping();
}
// the overlaps go when the design changes
docStore.on(() => {
  if (clashes.doc && clashes.doc !== docStore.doc) clearClashes();
});

/** Checks the picked parts (or every part) for overlaps, exactly, and shows them in red. */
export async function clashCheck(ids = docStore.sel.length >= 2 ? docStore.sel : docStore.doc.nodes.map(n => n.id)) {
  clearClashes();
  const nodes = docStore.doc.nodes.filter(n => ids.includes(n.id) && !n.hidden && !n.hole);
  if (nodes.length < 2) return toast('There need to be two or more solid parts to check.', 'bad');
  toast(`Checking ${nodes.length} parts for overlaps…`);
  const doc = docStore.doc;
  let r: { a: string; b: string; volume: number; pos: number[]; idx: number[] }[];
  try {
    r = await docStore.call('interfere', { nodes });
  } catch (e: any) {
    return toast(e.message, 'bad');
  }
  if (docStore.doc !== doc) return;
  if (!r.length) return toast(`No overlaps between the ${nodes.length} parts.`);
  const g = new THREE.Group(),
    mat = new THREE.MeshBasicMaterial({ color: '#e0245e', transparent: true, opacity: 0.75, depthTest: false });
  for (const x of r) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(x.pos, 3));
    geo.setIndex(x.idx);
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 30;
    g.add(m);
  }
  viewport.overlay.add(g);
  viewport.draw();
  clashes.shown = g;
  clashes.found = r.map(({ a, b, volume }) => ({ a, b, volume }));
  clashes.doc = docStore.doc;
  const name = (id: string) => docStore.node(id)?.name ?? 'part',
    cc = (v: number) =>
      docStore.doc.units === 'in' ? `${+(v / 16387.064).toFixed(4)} in³` : `${+(v / 1000).toFixed(3)} cm³`;
  toast(
    `${r.length} overlap${r.length === 1 ? '' : 's'}, in red: ` +
      r.map(x => `${name(x.a)} and ${name(x.b)}, ${cc(x.volume)}`).join('; '),
    'bad',
  );
  docStore.ping();
}
