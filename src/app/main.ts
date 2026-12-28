import { Box3, Vector3 } from 'three';
import { docStore, snap, bounds } from './store';
import { pointer } from './tools/state';
import { viewport } from './view';
import { addShape } from './tools/shelf';
import { SHAPES } from '../kernel/shapes';
import * as ui from './ui';
import { command } from './ui/commandbar';
import { ctxEvents, optEvents } from './ui/bottombar';
import { panelEvents } from './ui/panel';
import { shelf, shelfPics, viewTools } from './ui/shelf';
import { bar } from './ui/topbar';
import { attachCanvas, setTool, toast } from './tools';
import { actions, Files, dirty, starter } from './actions';
import { run, commands } from './commands';
import { sketcher } from './sketchmode';
import * as platform from './platform';
import { wear, sona, dressed } from './critters';
import { mascot } from './mascot';
import * as assetStore from './assets';
import { APP } from '../shared/name';
import { isPicture } from './picture';
import { wants, dropped } from './library';
import './makerlib';
import { timeline } from './timeline';
import { endJoint, jointUi, pickJoint, stopPlaying } from './joints';
import { clashes, clearClashes } from './inspect';

const load = document.getElementById('load')!;
wear(sona(), false);
try {
  viewport.init(document.getElementById('view') as HTMLCanvasElement);
} catch (e) {
  load.innerHTML = `<p>${APP} needs 3D graphics, and they are turned off here.</p><small>Turn on hardware acceleration in your browser settings, or try another browser.</small>`;
  throw e;
}
bar();
shelf();
viewTools();
panelEvents();
ctxEvents();
timeline();
optEvents();
const type = command();
attachCanvas();
commands.boop = mascot();
dressed.push(() => viewport.theme());
void document.fonts?.load('600 20px "Fredoka Variable"').then(() => viewport.theme());
docStore.on(() => {
  if (docStore.built.size && load.isConnected) load.remove();
  viewport.sync();
  ui.sync();
  platform.title(docStore.doc.name, dirty());
});
let t = 0;
docStore.saved = () => {
  platform.buzz();
  clearTimeout(t);
  t = window.setTimeout(() => void platform.autosave(docStore.doc), 400);
};
addEventListener('pagehide', () => void platform.autosave(docStore.doc));
docStore.progress = p => {
  (load.querySelector('i') as HTMLElement).style.width = p * 92 + '%';
};
docStore.died = m => {
  load.hidden = false;
  load.innerHTML = `<p>The geometry engine couldn't start. Reload to try again.</p><small></small>`;
  load.querySelector('small')!.textContent = m;
};

const settings = matchMedia('(prefers-color-scheme: dark)');
settings.addEventListener('change', () => viewport.theme());
new MutationObserver(() => viewport.theme()).observe(document.documentElement, { attributeFilter: ['data-theme'] });

(async () => {
  docStore.start();
  let fresh = false;
  void platform.persist();
  const old = await platform.restore().catch(() => null);
  const stale = old?.name === 'My first design' && old.nodes?.map(node => node.name).join() === 'Case,Lid,Knob,Gear';
  if (stale) await platform.keep(old!); // the sample from before the critters moved in
  const lost = old && !stale ? await assetStore.fetchFor(old).catch(() => []) : [];
  if (lost.length) toast('One of your meshes went missing from this browser. Import it again to bring it back.', 'bad');
  setTimeout(
    async () =>
      void assetStore.sweep(
        [...(await platform.versions()).map(version => version.doc), docStore.doc],
        (await platform.findsDB.all()).flatMap(find => find.parts.map(p => p.asset)),
      ),
    20000,
  );
  if (!stale && old?.v === 1 && old.nodes?.length) {
    docStore.load(old);
    Files.mark(old);
  } else {
    fresh = true;
    await starter();
  }
  docStore.sel = [];
  if (fresh) viewport.look([0.3, -0.9, 0.62], new Box3(new Vector3(-84, -84, 0), new Vector3(84, 70, 40)));
  await docStore.settled();
  load.remove();
  if (!fresh) viewport.fit([]);
  docStore.ping();
  document.body.dataset.ready = '1';
  platform.deskReady();
  try {
    const th = await docStore.call<any[]>('thumbs');
    shelfPics(viewport.thumbs(th, k => SHAPES[k].color));
  } catch (e) {
    console.warn(e);
  }
  document.body.dataset.thumbs = '1';
})();

platform.onMenu(c => {
  const typing = document.activeElement instanceof HTMLInputElement;
  if (typing && (c === 'undo' || c === 'redo')) document.execCommand(c);
  else if (c === 'undo') sketcher.on ? sketcher.undo() : docStore.undo();
  else if (c === 'redo') sketcher.on ? sketcher.redo() : docStore.redo();
  else if (c === 'saveas') void Files.save(true);
  else run(c);
});
platform.onOpen(f => void Files.take(f).catch(e => toast(e.message, 'bad')));
for (const g of ['gesturestart', 'gesturechange'])
  document.addEventListener(g, e => e.preventDefault(), { passive: false }); // Safari's own page zoom
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => {
  e.preventDefault();
  const l = [...(e.dataTransfer?.files || [])],
    f = l[0];
  if (l.length && wants(l) && !isPicture(f.name, f.type)) {
    try {
      await dropped(await Promise.all(l.map(async x => ({ name: x.name, data: await x.arrayBuffer() }))));
    } catch (x: any) {
      toast(x.message, 'bad');
    }
    return;
  }
  if (f && isPicture(f.name, f.type)) {
    void actions.trace(f);
    return;
  }
  if (f)
    try {
      await Files.take({ name: f.name, data: await f.arrayBuffer() });
    } catch (x: any) {
      toast(x.message, 'bad');
    }
});

addEventListener('paste', e => {
  const f = [...(e.clipboardData?.files || [])].find(x => isPicture(x.name, x.type));
  if (f) {
    e.preventDefault();
    void actions.trace(f);
  }
});
addEventListener('keydown', e => {
  const el = document.activeElement as HTMLElement,
    k = e.key,
    l = k.toLowerCase(),
    mod = e.metaKey || e.ctrlKey;
  if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || document.querySelector('dialog[open]'))
    return;
  if (mod && l === 's') {
    e.preventDefault();
    void Files.save(e.shiftKey);
    return;
  }
  if (mod && l === 'v') return;
  if (mod && l === 'o') {
    e.preventDefault();
    void Files.open();
    return;
  }
  if (sketcher.on) {
    if (sketcher.key(e)) e.preventDefault();
    return;
  }
  const did = () => e.preventDefault();
  if (mod) {
    if (l === 'z') {
      did();
      e.shiftKey ? docStore.redo() : docStore.undo();
    } else if (l === 'y') {
      did();
      docStore.redo();
    } else if (l === 'd') {
      did();
      actions.dup();
    } else if (l === 'g') {
      did();
      e.shiftKey ? actions.ungroup() : actions.group();
    } else if (l === 'a') {
      did();
      actions.all();
    } else if (k === 'ArrowUp' || k === 'ArrowDown') {
      did();
      actions.move([0, 0, (k === 'ArrowUp' ? 1 : -1) * (docStore.doc.snap || 0.1)]);
    }
    return;
  }
  if (k === 'Escape') {
    if (docStore.op) docStore.endOp(false);
    else if (docStore.tool === 'measure') setTool('select');
    else if (docStore.tool === 'joint') endJoint();
    else if (clashes.shown) clearClashes();
    else if (jointUi.sel) {
      stopPlaying();
      pickJoint(null);
    } else if (docStore.sub) {
      docStore.sub = null;
      viewport.highlight();
      docStore.ping();
    } else docStore.select([]);
    return;
  }
  if (k === 'Enter' && docStore.op) {
    did();
    docStore.endOp(true);
    return;
  }
  if (k === 'Delete' || k === 'Backspace') {
    did();
    if (docStore.sel.length) actions.del();
    return;
  }
  if (k.startsWith('Arrow') && docStore.sel.length) {
    did();
    const s = (docStore.doc.snap || 0.1) * (e.shiftKey ? 10 : 1),
      c = viewport.cam.position.clone().sub(viewport.orbit.target),
      q = Math.round(Math.atan2(c.x, -c.y) / (Math.PI / 2)),
      dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[k]!;
    let [x, y] = dir;
    for (let i = 0; i < ((q % 4) + 4) % 4; i++) [x, y] = [-y, x];
    actions.move([x * s, y * s, 0]);
    return;
  }
  if (/^[a-z?/:]$/i.test(k) && !e.altKey && !docStore.op) {
    did();
    type(k === '/' || k === ':' ? '' : k);
  }
});
// Circuits live in their own section now. A design saved by an older version may still hold one: move it out once, and take its 3D parts with it.
docStore.on(() => {
  const doc = docStore.doc;
  if ((!doc.circuit && !doc.nodes.some(node => node.circ)) || docStore.dirty) return;
  void import('./cstore').then(({ circuitStore: CS }) => {
    if (doc.circuit?.parts.length && !CS.c.parts.length) {
      CS.load(doc.circuit);
      toast('Your circuit moved to the Circuit section.');
    }
    if (docStore.doc === doc)
      docStore.amend({ ...doc, circuit: undefined, nodes: doc.nodes.filter(node => !node.circ) });
  });
});
void snap;
(window as any).cub = {
  add: addShape,
  bounds,
  S: docStore,
  V: viewport,
  A: actions,
  Sk: sketcher,
  run,
  Files,
  circuit: null as any,
  // for the tests: the turn in progress, and where a part's bottom and top are
  turnCentre: () => pointer.arcs.get(pointer.turning)?.c.clone(),
  arcCentre: (k: string) => pointer.arcs.get(k)?.c.clone(),
  ringShown: () => !!pointer.ring,
  fine: () => pointer.fine,
  rings: () => [...pointer.rings],
  /** Where on screen (page pixels) a point of an arrow's turning circle is: deg round it, r mm from its centre. */
  arcScreen: (k: string, deg: number, r: number) => {
    const a = pointer.arcs.get(k);
    if (!a) return null;
    const t = (deg * Math.PI) / 180,
      s = viewport.screen(a.c.clone().addScaledVector(a.u, r * Math.cos(t)).addScaledVector(a.v, r * Math.sin(t))),
      b = viewport.el.getBoundingClientRect();
    return [s.x + b.left, s.y + b.top];
  },
  SM: null as any,
  boundsOf: (id: string) => {
    const b = bounds(docStore.node(id)!);
    return [b.min.z, b.max.z];
  },
};
void import('./schematic').then(m => {
  (window as any).cub.circuit = m.circuitApi();
  if (m.lastSection() === 'circuit') m.circuitMode();
});

// the SpaceMouse, once everything else is up
void import('./spacemouse').then(m => {
  (window as any).cub.SM = m;
  return m.init();
});
