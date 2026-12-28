// The maker library: every ready-made mechanical part, by section, with a picture and a line on what it's for,
// and kits that put parts together into the classic simple machines. Everything in it is an ordinary part
// afterwards: every size stays editable in the side panel.
import { SHAPES } from '../kernel/shapes';
import type { Node, V3 } from '../shared/types';
import { KITS, turn, type Kit } from './makerkits';
import { docStore, make, uid } from './store';
import { commands } from './commands';
import { viewport } from './view';
import { icon } from './icons';
import { toast } from './tools';

const esc = (s: any) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/** The order the sections come in. */
const SECTIONS = [
  'Simple machines',
  'Gears and motion',
  'Linear motion',
  'Shafts and bearings',
  'Fasteners',
  'Joints and hinges',
  'Frames and brackets',
  'Extrusion',
  'Panel cutouts',
  'Cable management',
  'Motors, boards and power',
  'Knobs and handles',
  'Camera mounts',
];

const kitNodes = (k: Kit, tie = uid()): Node[] =>
  k.parts.map(p =>
    make(p.type, p.params ?? {}, {
      pos: [...p.at] as V3,
      q: turn(p.rx, p.rz, p.spin),
      tie: k.parts.length > 1 ? tie : undefined,
    }),
  );

// ---------- pictures, made once and kept ----------
const pics = new Map<string, string>();
let making: Promise<void> | null = null;
const libTypes = () =>
  Object.entries(SHAPES)
    .filter(([, d]) => d.lib)
    .map(([t]) => t);
async function makePics(paint: () => void) {
  // one at a time, so each picture shows as soon as it's made
  for (const t of libTypes()) {
    if (pics.has(t)) continue;
    try {
      const b = (await docStore.call<any[]>('build', { nodes: [make(t, {}, { id: 'p:' + t })], have: {} }))[0];
      if (!b.fatal) pics.set(t, viewport.thumbs([b], () => SHAPES[t].color)['p:' + t]);
    } catch {
      // a part with no picture still works
    }
    paint();
  }
  for (const k of KITS) {
    if (pics.has('kit:' + k.id)) continue;
    try {
      const ns = kitNodes(k).map((n, i) => ({ ...n, id: `k:${k.id}:${i}` })),
        bs = await docStore.call<any[]>('build', { nodes: ns, have: {} });
      pics.set(
        'kit:' + k.id,
        viewport.thumbParts(
          bs.map((b, i) => ({ built: b, node: ns[i] })).filter(x => !x.built.fatal),
          n => n.color,
        ),
      );
    } catch {
      // no picture
    }
    paint();
  }
}

// ---------- the window ----------
let openNow: HTMLDialogElement | null = null;
export function makerLibrary() {
  if (openNow) return openNow.focus();
  const dialog = document.createElement('dialog');
  dialog.className = 'lib mlib';
  dialog.innerHTML = `<header><h2>Maker library</h2><input type="search" aria-label="Search the maker library" placeholder="Search gears, brackets, motor mounts" spellcheck="false"><button class="ib" data-x aria-label="Close">${icon('x')}</button></header><div class="body" tabindex="-1"></div><footer role="status"></footer>`;
  document.body.append(dialog);
  openNow = dialog;
  const body = dialog.querySelector<HTMLElement>('.body')!,
    box = dialog.querySelector('input')!;
  let q = '';
  const hit = (...s: string[]) => {
    const t = s.join(' ').toLowerCase();
    return q
      .toLowerCase()
      .split(/\s+/)
      .every(w => t.includes(w));
  };
  const card = (go: string, pic: string | undefined, name: string, about: string, tag: string) =>
    `<button class="card" data-go="${go}" title="${esc(about)}"><i${pic ? ` style="background-image:url('${pic}')"` : ' class="wait"'}></i><b>${esc(name)}</b><span>${esc(about)}</span><small>${esc(tag)}</small></button>`;
  const draw = () => {
    const kits = KITS.filter(k => !k.lib).filter(k =>
      hit(k.name, k.about, 'simple machine kit', ...k.parts.map(p => SHAPES[p.type].label)),
    );
    const html =
      (kits.length
        ? `<h3>Simple machines, put together</h3><p class="note">Each kit adds its parts already in place and tied together. Click a part twice to pick just that one; every size stays editable.</p><div class="grid">${kits.map(k => card('kit:' + k.id, pics.get('kit:' + k.id), k.name, k.about, `${k.parts.length} part${k.parts.length > 1 ? 's' : ''}`)).join('')}</div>`
        : '') +
      SECTIONS.map(sec => {
        const ts = libTypes().filter(t => SHAPES[t].lib === sec && hit(SHAPES[t].label, SHAPES[t].about || '')),
          ks = KITS.filter(k => k.lib === sec && hit(k.name, k.about, ...k.parts.map(p => SHAPES[p.type].label)));
        return ts.length || ks.length
          ? `<h3>${esc(sec)}</h3><div class="grid">${ks.map(k => card('kit:' + k.id, pics.get('kit:' + k.id), k.name, k.about, k.parts.length > 1 ? `${k.parts.length} parts` : 'A part')).join('')}${ts.map(t => card('part:' + t, pics.get(t), SHAPES[t].label, SHAPES[t].about || '', SHAPES[t].hole ? 'A hole' : 'A part')).join('')}</div>`
          : '';
      }).join('');
    body.innerHTML = html || `<p class="note">Nothing in the maker library matches "${esc(q)}".</p>`;
  };
  let queued = false;
  const paint = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (!dialog.isConnected) return;
      // only the pictures change, so the scroll and focus stay put
      for (const el of body.querySelectorAll<HTMLElement>('.card[data-go]')) {
        const k = el.dataset.go!,
          pic = pics.get(k.startsWith('part:') ? k.slice(5) : k),
          i = el.querySelector('i')!;
        if (pic && i.classList.contains('wait')) {
          i.classList.remove('wait');
          i.style.backgroundImage = `url('${pic}')`;
        }
      }
    });
  };
  draw();
  box.oninput = () => {
    q = box.value.trim();
    draw();
    body.scrollTop = 0;
  };
  dialog.onkeydown = e => e.stopPropagation();
  dialog.onclose = () => {
    dialog.remove();
    openNow = null;
  };
  dialog.onclick = e => {
    const t = e.target as HTMLElement;
    if (t === dialog || t.closest('[data-x]')) return dialog.close();
    const c = t.closest<HTMLElement>('[data-go]');
    if (!c) return;
    const go = c.dataset.go!;
    dialog.close();
    if (go.startsWith('part:')) return addPart(go.slice(5));
    const k = KITS.find(k => 'kit:' + k.id === go);
    if (k) addKit(k);
  };
  dialog.showModal();
  making ??= makePics(paint).finally(() => (making = null));
  void making.then(paint);
}
/** Adds one library part where there's room, picked. */
function addPart(t: string) {
  void import('./tools/shelf').then(({ addShape }) => {
    addShape(t);
    toast(`${SHAPES[t].label} is in. Its sizes are in the side panel.`);
  });
}
/** Adds a kit's parts in place, tied together, beside whatever is already on the rug. */
export function addKit(k: Kit) {
  const ns = kitNodes(k),
    right = docStore.doc.nodes.filter(n => !n.hidden).reduce((m, n) => Math.max(m, n.pos[0] + 60), -Infinity),
    dx = Number.isFinite(right) ? Math.round(right / 10) * 10 : 0;
  for (const n of ns) n.pos = [n.pos[0] + dx, n.pos[1], n.pos[2]];
  docStore.set({ ...docStore.doc, nodes: [...docStore.doc.nodes, ...ns] });
  docStore.select(ns.map(n => n.id));
  toast(`${k.name} is in, ${ns.length > 1 ? `${ns.length} parts tied together` : 'one part'}.`);
}
commands.makerlib = makerLibrary;
