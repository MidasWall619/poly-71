// The top bar: the critter, the sections, the File menu, undo and redo, and the earlier-versions list.
import { spaceMouseDialog } from '../spacedlg';
import { APP } from '../../shared/name';
import { photoScan } from '../photoscan';
import { toggleSection } from '../section';
import { actions, Files } from '../actions';
import { fetchFor } from '../assets';
import { commands, run } from '../commands';
import { icon } from '../icons';
import * as platform from '../platform';
import { sketcher } from '../sketchmode';
import { docStore, fmt } from '../store';
import { $, esc, K, mac } from '../ui';
import { viewport } from '../view';
import { namedSizes } from '../named';

// ---------- top bar ----------

export function bar() {
  const b = $('#bar'),
    t = (id: string, ic: string, l: string, tip: string, sq = false) =>
      `<button class="tb${sq ? ' sq' : ''}" data-a="${id}" title="${tip}" aria-label="${l}">${icon(ic)}${sq ? '' : `<span>${l}</span>`}</button>`;
  b.innerHTML = `<button class="logo" data-a="sona" title="Choose or design your critter"><span>${APP.slice(0, 3)}<b class="pride">${APP.slice(3)}</b></span></button><div class="secs" role="tablist" aria-label="Section"><button role="tab" data-a="design" class="on" aria-selected="true">${icon('solid')}3D Design</button><button role="tab" data-a="circuit" aria-selected="false">${icon('circuit')}Circuit</button></div><input class="name" type="text" aria-label="Design name" spellcheck="false">${t('file', 'file', 'File', 'Open, save, export and settings')}<div class="sep"></div>${t('undo', 'undo', 'Undo', `Undo (${K}Z)`, true)}${t('redo', 'redo', 'Redo', `Redo (${mac ? '⇧⌘Z' : 'Ctrl+Y'})`, true)}<div class="sep"></div>${t('sketch', 'sketch', 'Sketch', 'Draw a flat shape, then give it height')}${t('trace', 'magnet', 'Trace', 'Load a picture and trace it with the magnetic lasso')}${t('scan', 'camera', 'Scan', 'Photos of a real object, made into a 3D part (STL)')}<div class="sep"></div>${t('ruler', 'ruler', 'Ruler', 'Put down a ruler: distances and sizes you can type over')}${t('measure', 'measure', 'Measure', 'Measure between two points')}${t('section', 'section', 'Section', 'Cut the view open to see inside. Nothing in the design changes')}<div class="sep"></div>${t('tubes', 'tube', 'Tubes', 'Tube Lab: every valve, its spec sheet and live plate curves')}${t('books', 'file', 'Books', 'Your tube manuals and data books: search every page, see the real page')}${t('coils', 'coil', 'Coils', 'Coil designer: shape any coil, see its inductance')}<div class="gap"></div>${t('sona', 'paw', 'Fursona', 'Choose or design who lives here')}${t('sheet', 'sheet', 'Drawing', 'Dimensioned drawing with front, top and side views')}${t('lib', 'shelf', 'Library', 'Fursuit heads, protogens, claws, fans and your own files')}${t('print', 'drop', 'Export STL', 'Save for 3D printing')}${t('help', 'help', 'Help', 'All commands and shortcuts', true)}${platform.hosted ? '<claude-share></claude-share>' : ''}`;
  const input = $<HTMLInputElement>('.name', b);
  input.onchange = () => {
    docStore.set({ ...docStore.doc, name: input.value.trim() || 'Untitled' });
    input.blur();
  };
  input.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Enter') input.blur();
  };
  b.onclick = e => {
    const q = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
    if (!q) return;
    const a = q.dataset.a!;
    if (a === 'sona') commands.sona();
    else if (a === 'lib') commands.library();
    else if (a === 'tubes') void import('../tubelab').then(m => m.tubeLab());
    else if (a === 'books') void import('../books').then(m => m.bookshelf());
    else if (a === 'coils') void import('../coils').then(m => m.coilLab());
    else if (a === 'circuit') void import('../schematic').then(m => m.circuitMode());
    else if (a === 'design') void import('../schematic').then(m => m.designMode());
    else if (a === 'file') fileMenu(q);
    else if (a === 'undo') sketcher.on ? sketcher.undo() : docStore.undo();
    else if (a === 'redo') sketcher.on ? sketcher.redo() : docStore.redo();
    else if (a === 'sketch') sketcher.on ? sketcher.close() : actions.sketch();
    else if (a === 'measure') actions.measure();
    else if (a === 'section') toggleSection();
    else if (a === 'ruler') actions.ruler();
    else if (a === 'trace') void actions.trace();
    else if (a === 'scan') photoScan();
    else if (a === 'sheet') commands.sheet();
    else if (a === 'print') void Files.export('stl');
    else if (a === 'help') commands.help();
  };
}
export function menu(at: HTMLElement, html: string, pick: (a: string, el: HTMLElement) => void | boolean) {
  $('.menu')?.remove();
  const m = document.createElement('div');
  m.className = 'menu';
  m.innerHTML = html;
  document.body.append(m);
  const r = at.getBoundingClientRect(),
    h = m.offsetHeight,
    w = m.offsetWidth;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
  m.style.top = (r.bottom + h + 12 > innerHeight ? Math.max(8, r.top - h - 8) : r.bottom + 6) + 'px';
  const close = (e: Event) => {
    if (e.type === 'keydown' ? (e as KeyboardEvent).key === 'Escape' : !m.contains(e.target as any)) {
      m.remove();
      removeEventListener('pointerdown', close, true);
      removeEventListener('keydown', close, true);
    }
  };
  setTimeout(() => {
    addEventListener('pointerdown', close, true);
    addEventListener('keydown', close, true);
  });
  m.onclick = e => {
    const q = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
    if (q && pick(q.dataset.a!, q) !== true) {
      m.remove();
      removeEventListener('pointerdown', close, true);
      removeEventListener('keydown', close, true);
    }
  };
  return m;
}
export const opt = (l: [string | number, string][], v: any) =>
  l.map(([k, t]) => `<option value="${k}"${String(k) === String(v) ? ' selected' : ''}>${t}</option>`).join('');
export const snaps = (): [number, string][] =>
  docStore.doc.units === 'in'
    ? [
        [25.4 / 4, '1/4 in'],
        [25.4 / 8, '1/8 in'],
        [25.4 / 16, '1/16 in'],
        [25.4 / 32, '1/32 in'],
        [0, 'Off'],
      ]
    : docStore.doc.units === 'cm'
      ? [
          [10, '1 cm'],
          [5, '0.5 cm'],
          [2, '0.2 cm'],
          [1, '0.1 cm'],
          [0, 'Off'],
        ]
      : [
          [10, '10 mm'],
          [5, '5 mm'],
          [2, '2 mm'],
          [1, '1 mm'],
          [0.5, '0.5 mm'],
          [0.1, '0.1 mm'],
          [0, 'Off'],
        ];
export function fileMenu(at: HTMLElement) {
  const i = (a: string, l: string, k = '') => `<button data-a="${a}">${l}${k ? `<kbd>${k}</kbd>` : ''}</button>`,
    sn = snaps(),
    cur = sn.find(s => Math.abs(s[0] - docStore.doc.snap) < 1e-6);
  if (!cur) sn.unshift([docStore.doc.snap, fmt(docStore.doc.snap) + ' ' + docStore.doc.units]);
  const m = menu(
    at,
    i('new', 'New') +
      i('open', 'Open or import', K + 'O') +
      i('lib', 'Fursuit library') +
      i('save', 'Save', K + 'S') +
      (platform.isDesktop ? i('saveas', 'Save as') : '') +
      i('versions', 'Earlier versions') +
      i('named', 'Named sizes') +
      '<hr>' +
      i('trace', 'Trace a picture') +
      i('stl', 'Export STL, for 3D printing') +
      i('obj', 'Export OBJ, for other 3D apps') +
      i('step', 'Export STEP, for other CAD') +
      i('sheet', 'Drawing sheet, SVG or DXF') +
      i('outline', 'Picked face as DXF, for cutting') +
      '<hr>' +
      i('spacemouse', 'SpaceMouse') +
      `<hr><label class="row">Units<select data-s="units">${opt(
        [
          ['mm', 'Millimetres'],
          ['cm', 'Centimetres'],
          ['in', 'Inches'],
        ],
        docStore.doc.units,
      )}</select></label><label class="row">Snap to<select data-s="snap">${opt(sn, cur ? cur[0] : docStore.doc.snap)}</select></label><label class="row">Rug size<select data-s="mat" aria-label="Rug size">${opt(
        [...new Set([100, 200, 220, 256, 300, 500, 1000, docStore.doc.mat])]
          .sort((a, b) => a - b)
          .map(v => [v, `${v} mm`]),
        docStore.doc.mat,
      )}</select></label>`,
    a => {
      if (a === 'lib') commands.library();
      if (a === 'trace') void actions.trace();
      if (a === 'new') void Files.fresh();
      if (a === 'open') void Files.open();
      if (a === 'save') void Files.save();
      if (a === 'saveas') void Files.save(true);
      if (a === 'stl' || a === 'step' || a === 'obj') void Files.export(a);
      if (a === 'sheet') commands.sheet();
      if (a === 'outline') void Files.outline();
      if (a === 'spacemouse') spaceMouseDialog();
      if (a === 'versions') void versions();
      if (a === 'named') namedSizes(() => sketcher.on && sketcher.relinkNames());
    },
  );
  m.onchange = e => {
    const select = e.target as HTMLSelectElement;
    if (select.dataset.s === 'units') run('units ' + select.value);
    else docStore.set({ ...docStore.doc, [select.dataset.s!]: +select.value });
    if (select.dataset.s === 'units') m.remove();
  };
}
export function dialog(title: string, html: string, buttons = ''): HTMLDialogElement {
  const d = document.createElement('dialog');
  d.innerHTML = `<header><h2>${title}</h2>${buttons}<button class="ib" data-x aria-label="Close">${icon('x')}</button></header><div class="body">${html}</div>`;
  document.body.append(d);
  d.onclose = () => d.remove();
  d.onclick = e => {
    if (e.target === d || (e.target as HTMLElement).closest('[data-x]')) d.close();
  };
  d.onkeydown = e => e.stopPropagation();
  d.showModal();
  return d;
}
export async function versions() {
  const l = await platform.versions(),
    d = dialog(
      'Earlier versions',
      l.length
        ? `<div class="vers">${l.map((version, i) => `<button data-i="${i}"><b>${esc(version.name)}</b><span>${version.parts} part${version.parts === 1 ? '' : 's'}, ${new Date(version.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span></button>`).join('')}</div>`
        : `<p>Nothing yet. ${APP} keeps a copy every couple of minutes while you work, and whenever you start or open another design.</p>`,
    );
  d.addEventListener('click', async e => {
    const q = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
    if (!q) return;
    if (docStore.doc.nodes.length) await platform.keep(docStore.doc);
    const old = l[+q.dataset.i!].doc;
    await fetchFor(old);
    docStore.load(old);
    d.close();
    await docStore.settled();
    viewport.fit([]);
  });
}
