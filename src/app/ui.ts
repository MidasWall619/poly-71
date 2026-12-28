// Panels, bars and menus. The bottom bar only ever shows what makes sense for what's selected.
import { docStore, bounds } from './store';
import { icon } from './icons';
import { sona, figure, badge } from './critters';
import { openStudio } from './sona/studio';
import { actions, Files } from './actions';
import { CMDS, commands } from './commands';
import { sketcher } from './sketchmode';
import { toast } from './tools';
import { drawRuler } from './tools/ruler';
import { openDrawing } from './drawdlg';
import type { Node } from '../shared/types';
import { dialog } from './ui/topbar';
import { panel } from './ui/panel';
import { ctx, opts } from './ui/bottombar';

export const $ = <E extends HTMLElement = HTMLElement>(q: string, r: ParentNode = document) => r.querySelector(q) as E;
export const esc = (s: any) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const mac = /Mac/i.test(navigator.platform),
  K = mac ? '⌘' : 'Ctrl+',
  cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const SWATCH = [
  '#e5483d',
  '#f08a24',
  '#f2c12e',
  '#3aa356',
  '#1f9e93',
  '#2bb7c4',
  '#3d6fe0',
  '#7a55c7',
  '#d95fa8',
  '#8a5a35',
  '#f1f3f2',
  '#8d97a0',
  '#2a3033',
];

commands.help = () => {
  const k: [string, string][] = [
    ['Drag a part', 'Move it. Hold Alt to leave a copy behind'],
    ['Drag empty space', 'Look around'],
    ['Right-drag or middle-drag', 'Slide the view'],
    ['Scroll or pinch', 'Zoom to the pointer'],
    ['Shift-drag empty space', 'Select everything in a box'],
    ['Click a selected part again', 'Pick one face or edge of it'],
    ['Arrow keys', 'Nudge by one snap step. With ' + (mac ? '⌘' : 'Ctrl') + ', up and down lift'],
    [`${K}D`, 'Duplicate, and repeat the last move'],
    [`${K}G`, 'Group. Add Shift to ungroup'],
    ['Any letter', 'Starts typing a command'],
    ['Click the critter', 'Boop'],
  ];
  dialog(
    'Commands and shortcuts',
    `<div class="cmds">${k.map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('')}</div><hr style="border:0;border-top:1px solid var(--rule);margin:14px 0"><div class="cmds">${CMDS.map(c => `<div><b>${esc(c.eg)}</b><span>${esc(c.d)}${c.a.length ? `. Also ${c.a.map(esc).join(', ')}` : ''}</span></div>`).join('')}</div>`,
  );
};
commands.sheet = async () => {
  if (docStore.op) docStore.endOp(true);
  if (!docStore.doc.nodes.some(node => !node.hole && !node.hidden))
    return toast('Add a part first, then make a drawing of it.');
  toast('Drawing the views.');
  try {
    const pk = docStore.picked.filter(node => !node.hole),
      nodes = pk.length ? pk : docStore.doc.nodes;
    await openDrawing(nodes, pk.length === 1 ? pk[0].name : docStore.doc.name);
  } catch (e: any) {
    toast(e.message, 'bad');
  }
};

// ---------- fursona maker ----------
commands.figure = () => actions.bring(o => figure(sona(), o), 70, 80);
commands.badge = () => actions.bring(o => badge(sona(), o), 94, 92);
commands.sona = () => {
  if (docStore.op) docStore.endOp(true);
  openStudio({ figure: commands.figure, badge: commands.badge });
};

/** Brings the top bar up to date: undo and redo, the section, the tool in use. */
export function sync() {
  const b = $('#bar');
  $<HTMLButtonElement>('[data-a=undo]', b).disabled = !sketcher.on && !docStore.canUndo;
  $<HTMLButtonElement>('[data-a=redo]', b).disabled = !sketcher.on && !docStore.canRedo;
  $('[data-a=sketch]', b).classList.toggle('on', sketcher.on);
  $('[data-a=measure]', b).classList.toggle('on', docStore.tool === 'measure');
  const input = $<HTMLInputElement>('.name', b);
  if (document.activeElement !== input) input.value = docStore.doc.name;
  $('[data-a=ruler]', b).classList.toggle('on', docStore.tool === 'ruler' || !!docStore.ruler);
  panel();
  ctx();
  opts();
  drawRuler();
  void cap;
  void bounds;
}
