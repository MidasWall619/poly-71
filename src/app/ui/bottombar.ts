// The bar along the bottom, which only ever offers what makes sense for what's picked, and the strip of options above
// it for the change in progress.
import { actions, Files } from '../actions';
import { openMotion } from '../motion';
import { patternFor } from '../pattern';
import { embroideryFor } from '../embroidery';
import { fromFace } from '../section';
import { icon } from '../icons';
import { sketcher } from '../sketchmode';
import { KINDS, isSize } from '../sketch/constraints';
import { docStore, fmt } from '../store';
import { clearMeasure, meas, setTool, toast } from '../tools';
import { beginOp } from '../tools/ops';
import { $, K } from '../ui';
import { viewport } from '../view';
import { num } from './panel';
import { menu } from './topbar';
import {
  changeJoint,
  deleteJoint,
  endJoint,
  jointBar,
  jointBoxChange,
  jointBoxes,
  jointUi,
  pickJoint,
  pickedJoint,
  play,
  setType,
  startJoint,
  stopPlaying,
} from '../joints';
import type { JointType } from '../../shared/joints';
import { clashCheck, contactParts, toggleContact } from '../inspect';

/** The sketch tools behind the Shapes and Modify buttons, by name. */
const SHAPES: Record<string, string> = {
  spline: 'Spline',
  ellipse: 'Ellipse',
  polygon: 'Polygon',
  slot: 'Slot',
  crect: 'Centre rect',
  tarc: 'Tangent arc',
};
const MODIFY: Record<string, string> = { trim: 'Trim', extend: 'Extend', fillet: 'Fillet' };
const SHAPE_TIPS: Record<string, string> = {
  spline: 'Click points it runs smoothly through; Enter to finish, or click the first point to close it',
  ellipse: 'Centre, end of one axis, then how wide',
  polygon: 'Centre, then a corner (P)',
  slot: 'Both centres, then the width (S)',
  crect: 'Centre, then a corner',
  tarc: 'From the end of a line or curve, carrying on smoothly',
  trim: 'Click the piece to cut away, up to where it crosses something (T)',
  extend: 'Click near the end of a line to run it on to the next thing (E)',
  fillet: 'Click a corner to round it (F)',
};
const toolMenu = (names: Record<string, string>) =>
  Object.entries(names)
    .map(([k, n]) => `<button data-a="${k}" title="${SHAPE_TIPS[k]}">${n}<small>${SHAPE_TIPS[k]}</small></button>`)
    .join('');

// ---------- the bar that changes with what's picked ----------
export let ctxKey = '';
/** Draws the bottom bar with only the actions that make sense for what's picked. */

export function ctx() {
  const c = $('#ctx'),
    l = docStore.picked,
    t = (a: string, ic: string, x: string, tip = '', k = '') =>
      `<button class="t ${k}" data-a="${a}" title="${tip || x}">${icon(ic)}${x}</button>`;
  let h = '',
    u = docStore.doc.units;
  if (docStore.sel.length && jointUi.sel) jointUi.sel = null;
  if (docStore.tool === 'joint')
    h =
      `<div class="say">${jointUi.first ? 'Now click where it joins on the other part' : 'Click where the joint goes on the part that moves'}<small>Round edges snap to their centre, flat faces to theirs</small></div>` +
      t('jt:cancel', 'x', 'Cancel', 'Esc');
  else if (pickedJoint()) h = jointBar(t);
  else if (sketcher.on) {
    const a = (x: string, ic: string, n: string, tip: string) =>
        t('sk:' + x, ic, n, tip, sketcher.tool === x ? 'on' : ''),
      z = sketcher.selSize;
    h =
      a('pick', 'pick', 'Edit', 'Move points, select lines, switch areas on or off (V)') +
      a('line', 'line', 'Line', 'Click point to point. Type a length to be exact (L)') +
      a('rect', 'rect', 'Rectangle', 'Two corners, or type 40,20 (R)') +
      a('circle', 'circle', 'Circle', 'Centre then edge, or type a diameter (C)') +
      a('arc', 'arc', 'Arc', 'Start, end, then a point on the curve (A)') +
      t(
        'sk:shapes',
        'grid',
        SHAPES[sketcher.tool] ?? 'Shapes',
        'Spline, ellipse, polygon, slot, rectangle from its centre, tangent arc',
        SHAPES[sketcher.tool] ? 'on' : '',
      ) +
      t(
        'sk:modify',
        'cut',
        MODIFY[sketcher.tool] ?? 'Modify',
        'Trim, extend, round a corner',
        MODIFY[sketcher.tool] ? 'on' : '',
      ) +
      sketchRules(t, z) +
      '<div class="sep"></div>' +
      (sketcher.pic
        ? a('magnet', 'magnet', 'Lasso', 'Magnetic lasso: click an edge and move along it (M)') +
          a('wand', 'wand', 'One tap', 'Outline the part you tap (W)') +
          a('scale', 'ruler', 'Real size', 'Click two points and type the true distance') +
          a('sheet', 'sheet4', 'Straighten', 'Fix a tilted photo using a sheet of paper')
        : '') +
      (sketcher.underEdges.length
        ? t('sk:project', 'flat', 'Project', "Bring the part's edges into the sketch, pinned")
        : '') +
      t(
        'sk:pic',
        'picture',
        sketcher.pic ? 'Picture' : 'Trace',
        sketcher.pic ? 'Swap or remove the picture' : 'Load a picture to trace',
      ) +
      '<div class="sep"></div>' +
      t('sk:lines', 'sweep', 'Lines only', 'Keep it as lines, with nothing solid: a path or guide rail for a sweep') +
      t('sk:rev', 'revolve', 'Revolve', 'Spin the shape around a line') +
      t('sk:ok', 'push', sketcher.editing ? 'Done' : 'Extrude', 'Give it height (Enter)', 'go') +
      t('sk:no', 'x', 'Leave', 'Leave without keeping (Esc)');
  } else if (docStore.tool === 'measure') {
    h =
      `<div class="say">${meas.b ? `${fmt(Math.hypot(...[0, 1, 2].map(i => meas.b![i] - meas.a![i])))} ${u}<small>X ${fmt(Math.abs(meas.b[0] - meas.a![0]))}, Y ${fmt(Math.abs(meas.b[1] - meas.a![1]))}, Z ${fmt(Math.abs(meas.b[2] - meas.a![2]))}</small>` : meas.a ? 'Now click the second point<small>Corners, middles and centres snap</small>' : 'Click the first point<small>Corners, middles and centres snap</small>'}</div>` +
      t('mdone', 'ok', 'Done');
  } else if (docStore.op) h = '';
  else if (docStore.sub) {
    const built = docStore.built.get(docStore.sub.id),
      k = docStore.sub.ids;
    if (docStore.sub.kind === 'edge') {
      const e = k.map(i => built?.edges[i]).filter(Boolean) as any[],
        len = e.reduce((a, x) => a + x.len, 0);
      h =
        `<div class="say">${k.length > 1 ? k.length + ' edges' : e[0]?.r ? 'Round edge' : 'Edge'}<small>${e.length === 1 && e[0].r ? `⌀ ${fmt(e[0].r * 2)} ${u}` : fmt(len) + ' ' + u + (k.length > 1 ? ' in all' : ' long')}</small></div>` +
        t('round', 'round', 'Round', 'Round these edges', 'go') +
        t('bevel', 'bevel', 'Bevel', 'Bevel these edges');
    } else {
      const f = k.map(i => built?.faces[i]).filter(Boolean) as any[],
        flat = f.every(x => x.kind === 'flat');
      h =
        `<div class="say">${k.length > 1 ? k.length + ' faces' : flat ? 'Flat face' : f[0]?.r ? 'Round face' : 'Curved face'}<small>${f.length === 1 && f[0].r ? `⌀ ${fmt(f[0].r * 2)} ${u}` : `${+(f.reduce((a, x) => a + x.area, 0) / (u === 'in' ? 645.16 : 100)).toFixed(2)} ${u === 'in' ? 'in²' : 'cm²'}`}</small></div>` +
        (flat
          ? t('push', 'push', 'Push/pull', 'Move this face in or out', 'go') +
            t('sketch', 'sketch', 'Sketch here', 'Draw on this face')
          : '') +
        t('hollow', 'hollow', 'Hollow', 'Hollow the part, open at this face') +
        (flat ? t('section', 'section', 'Section', 'Cut the view open along this face') : '') +
        (flat
          ? t('round', 'round', 'Round rim', 'Round every edge of this face') +
            t('outline', 'dxf', 'Cut file', 'Save this face as DXF at true size')
          : '');
    }
    h += t('back', 'back', 'Part', 'Back to the whole part');
  } else if (l.length > 1)
    h =
      (l.every(n => n.type === 'sketch')
        ? t('loft', 'loft', 'Loft', 'A solid through these shapes, in the order you picked them') +
          (l.filter(n => n.params.op !== 'lines').length === 1 && l.some(n => n.params.op === 'lines')
            ? t('sweep', 'sweep', 'Sweep', 'Carry the shape along the path. A second path is a guide rail')
            : '') +
          t('embroider', 'needle', 'Embroider', 'Stitch their areas and lines: save for any embroidery machine') +
          '<div class="sep"></div>'
        : '') +
      t('group', 'group', 'Group', `Join parts. Holes cut through solids (${K}G)`, 'go') +
      t('cut', 'cut', 'Cut', 'Cut the others out of the first one you picked') +
      t('overlap', 'overlap', 'Overlap', 'Keep only where they overlap') +
      t('align', 'align', 'Align') +
      (l.length === 2
        ? t('joint', 'turn', 'Joint', 'Join two parts so one moves on the other: hinge, slider and more')
        : '') +
      t(
        'contact',
        'hollow',
        l.every(n => contactParts().includes(n.id)) ? 'No contact' : 'Contact',
        'Make these stop where they meet instead of passing through each other',
      ) +
      t('clash', 'overlap', 'Clash check', 'Find where these overlap, and by how much') +
      (l.some(node => !node.tie) || new Set(l.map(node => node.tie)).size > 1
        ? t('tie', 'tie', 'Stick', 'Stick together, so they move as one')
        : t('tie', 'tie', 'Unstick', 'Let each part move by itself')) +
      '<div class="sep"></div>' +
      t('dup', 'copy', 'Duplicate', `${K}D`) +
      t('drop', 'drop', 'Drop', 'Set down on the mat') +
      t('del', 'trash', 'Delete');
  else if (l.length)
    h =
      (l[0].type === 'group'
        ? t('ungroup', 'ungroup', 'Ungroup', `Take apart (${K}Shift+G)`)
        : l[0].type === 'loft' || l[0].type === 'sweep'
          ? t('sketches', 'sketch', 'Edit sketch', 'Change one of its profiles or its path') +
            t('ungroup', 'ungroup', 'Take apart', 'Back to the sketches it was made from')
          : l[0].type === 'sketch'
            ? t('sketch', 'sketch', 'Edit sketch') +
              (l[0].params.op !== 'lines' ? t('loft', 'loft', 'Loft to a point', 'Narrow this shape to a point') : '')
            : '') +
      t('round', 'round', 'Round', 'Round every edge. Click the part again to pick just some') +
      t('hollow', 'hollow', 'Hollow', 'Hollow out, open at the top') +
      '<div class="sep"></div>' +
      t('grid', 'grid', 'Rows', 'Repeat in rows') +
      t('ring', 'ring', 'Ring', 'Repeat in a circle') +
      t('flip', 'flip', 'Flip') +
      t('slice', 'slice', 'Cut in two', 'Saw it in two with a flat cut') +
      (l.length === 1 && l[0].params.op !== 'lines'
        ? t('pattern', 'sheet', 'Pattern', 'A sewing pattern of its surface: seams, flat pieces to print and cut')
        : '') +
      (l.every(n => n.type === 'sketch')
        ? t('embroider', 'needle', 'Embroider', 'Stitch its areas and lines: save for any embroidery machine')
        : '') +
      '<div class="sep"></div>' +
      t('dup', 'copy', 'Duplicate', `${K}D`) +
      t('drop', 'drop', 'Drop', 'Set down on the mat') +
      t('del', 'trash', 'Delete');
  if (h !== ctxKey) {
    ctxKey = h;
    c.innerHTML = h;
  }
}
/** The sketch's rule buttons for what is picked, the size box, and how settled the drawing is. */
function sketchRules(t: (a: string, ic: string, x: string, tip?: string, k?: string) => string, z: number | null) {
  const rule = sketcher.pickedRule,
    glyph = (g: string) => `<span class="glyph" aria-hidden="true">${g}</span>`;
  if (rule) {
    const k = KINDS[rule.c.t],
      ref = isSize(rule.c) && rule.c.ref;
    return (
      `<div class="say">${k.name}${ref ? ' (reference)' : ''}<small>${k.says}</small></div>` +
      t('sk:del', 'trash', 'Delete', 'Remove this rule (Delete)')
    );
  }
  let h = '';
  if (z !== null)
    h += `<div class="say"><label>Size <input type="text" data-z value="${fmt(z, 3)}" aria-label="Size of the selected line"></label></div>`;
  h += sketcher.ruleOffers
    .map(
      (o, i) =>
        `<button class="t rule" data-a="sk:rule:${i}" title="${KINDS[o.t].says}">${glyph(KINDS[o.t].badge)}${KINDS[o.t].name}</button>`,
    )
    .join('');
  if (z === null)
    h += sketcher.sizeOffers
      .map(
        (o, i) =>
          `<button class="t rule" data-a="sk:size:${i}" title="Keep this size exact${i ? '' : ' (D)'}">${glyph(o.rule.t === 'angle' ? '∠' : '↔')}${o.name}</button>`,
      )
      .join('');
  const es = sketcher.pickedEnts;
  if (es.length) {
    h +=
      t('sk:con', 'line', 'Construction', 'Make these guides that never make an area, or back (X)') +
      t('sk:offset', 'copy', 'Offset', 'A copy a set distance to one side');
    if (es.length >= 2 && es.some(i => sketcher.ents[i].t === 'line'))
      h += t('sk:mirror', 'flip', 'Mirror', 'Mirror across the last straight line picked');
    h += t('sk:del', 'trash', 'Delete');
  }
  const st = sketcher.status;
  if (st && !sketcher.picks.length)
    h += `<div class="say skst${st === 'Fully set' ? ' done' : ''}">${st}<small>${st === 'Fully set' ? 'Every line and size is decided' : 'Blue lines can still move'}</small></div>`;
  return h;
}
/** Sliders for whichever tracing tool is in hand. */
export let optKey = '';
export function opts() {
  const o = $('#opts'),
    s = (k: string, l: string, lo: number, hi: number, v: number, tip: string) =>
      `<label title="${tip}">${l}<input type="range" data-o="${k}" min="${lo}" max="${hi}" value="${v}"></label>`,
    p = sketcher.on && sketcher.pic,
    toolBox = jointBoxes() ?? sketchToolBox();
  if (toolBox !== null) {
    const k = 'tool:' + toolBox;
    if (k !== optKey) {
      optKey = k;
      o.innerHTML = toolBox;
    }
    return;
  }
  const key = !p
    ? ''
    : [
        sketcher.tool,
        sketcher.tracing,
        sketcher.traced,
        sketcher.asking,
        docStore.doc.units,
        sketcher.tool === 'magnet' ? sketcher.opt.width : 0,
      ].join();
  if (key === optKey) return;
  if (
    document.activeElement instanceof HTMLInputElement &&
    document.activeElement.type === 'range' &&
    o.contains(document.activeElement) &&
    key.split(',').slice(0, 5).join() === optKey.split(',').slice(0, 5).join()
  ) {
    optKey = key;
    return;
  }
  optKey = key;
  let h = '';
  if (p) {
    if (sketcher.asking === 'real')
      h = `<form data-ask="real"><label>Real distance<input type="text" inputmode="decimal" aria-label="Real distance"></label><span>${docStore.doc.units}</span><button class="tb hot">Set size</button></form>`;
    else if (sketcher.asking === 'sheet')
      h = `<b>What is it?</b><button class="tb" data-sz="210,297">A4</button><button class="tb" data-sz="215.9,279.4">US Letter</button><button class="tb" data-sz="85.6,53.98">Bank card</button><form data-ask="sheet"><label>Other<input type="text" aria-label="Width and height" placeholder="200, 150"></label><button class="tb hot">Use</button></form>`;
    else if (sketcher.tool === 'magnet')
      h =
        (sketcher.tracing
          ? `<button class="tb" data-o="unpin">${icon('undo')}Last anchor</button><button class="tb hot" data-o="close">${icon('ok')}Close</button>`
          : '') +
        s('width', 'Width', 3, 60, sketcher.opt.width, 'How far it looks for an edge. [ and ] change it too') +
        s('contrast', 'Contrast', 2, 80, sketcher.opt.contrast, 'Ignore edges fainter than this') +
        s('pegs', 'Anchors', 0, 100, sketcher.opt.pegs, 'How often it pins itself down') +
        (sketcher.traced && !sketcher.tracing
          ? s('detail', 'Detail', 0, 100, sketcher.opt.detail, 'How closely the result follows the trace')
          : '');
    else if (sketcher.tool === 'wand')
      h =
        s('tol', 'Tolerance', 4, 110, sketcher.opt.tol, 'How different a colour can be and still count') +
        (sketcher.traced
          ? s('detail', 'Detail', 0, 100, sketcher.opt.detail, 'How closely the result follows the trace')
          : '');
    else if (sketcher.traced && sketcher.tool === 'pick')
      h = s('detail', 'Detail', 0, 100, sketcher.opt.detail, 'How closely the result follows the trace');
    if (!sketcher.asking && !sketcher.tracing)
      h += s('fade', 'Picture', 10, 100, Math.round(sketcher.pic!.fade * 100), 'How strongly the picture shows');
  }
  o.innerHTML = h;
  const input = o.querySelector<HTMLInputElement>('form[data-ask=real] input');
  if (input && matchMedia('(hover:hover)').matches) setTimeout(() => input.focus());
}
/** The box for the sketch tool in hand: polygon sides, corner radius, or the offset distance. null for none. */
function sketchToolBox(): string | null {
  if (!sketcher.on) return null;
  const u = docStore.doc.units,
    box = (ask: string, label: string, v: string, unit: string, extra = '') =>
      `<form data-ask="${ask}"><label>${label}<input type="text" inputmode="decimal" value="${v}" aria-label="${label}"></label><span>${unit}</span>${extra}</form>`;
  if (sketcher.offsetting && sketcher.pickedEnts.length)
    return box(
      'offset',
      'Offset by',
      fmt(sketcher.offsetBy),
      u,
      `<button class="tb hot">Offset</button><button type="button" class="tb" data-o="flip">Other side</button><button type="button" class="tb" data-o="nooffset">Cancel</button>`,
    );
  if (sketcher.tool === 'polygon') return box('sides', 'Sides', String(sketcher.sides), '');
  if (sketcher.tool === 'fillet') return box('fillet', 'Radius', fmt(sketcher.filletR), u);
  return null;
}
/** Handles the option strip above the bottom bar (sliders and boxes of the change in progress). Called once. */

export function optEvents() {
  const o = $('#opts');
  o.oninput = e => {
    const input = e.target as HTMLInputElement,
      k = input.dataset.o;
    if (!k || input.type !== 'range') return;
    if (k === 'fade') sketcher.setFade(+input.value / 100);
    else sketcher.setOpt(k as any, +input.value);
  };
  o.addEventListener('change', e => {
    const f = (e.target as HTMLElement).closest('form');
    if (f?.dataset.jv !== undefined) return jointBoxChange(f as HTMLFormElement, e.target as HTMLInputElement);
    if (f && (f.dataset.ask === 'sides' || f.dataset.ask === 'fillet')) f.requestSubmit();
    if ((e.target as HTMLInputElement).type === 'range') (e.target as HTMLInputElement).blur();
  });
  o.onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.sz) void sketcher.setSheet(b.dataset.sz.split(',').map(Number) as any);
    if (b.dataset.o === 'unpin') sketcher.unpin();
    if (b.dataset.o === 'close') sketcher.closeTrace();
    if (b.dataset.o === 'nooffset') {
      sketcher.offsetting = false;
      docStore.ping();
    }
    if (b.dataset.o === 'flip') {
      try {
        sketcher.offsetPicked(-num(o.querySelector<HTMLInputElement>('form[data-ask=offset] input')!.value));
      } catch (x: any) {
        toast(x.message, 'bad');
      }
    }
  };
  o.onsubmit = e => {
    e.preventDefault();
    const f = e.target as HTMLFormElement,
      v = f.querySelector('input')!.value;
    if (f.dataset.jv !== undefined) {
      const input = (document.activeElement as HTMLInputElement) ?? f.querySelector('input');
      if (input?.dataset.f) jointBoxChange(f, input);
      input?.blur?.();
      return;
    }
    try {
      if (f.dataset.ask === 'offset') {
        sketcher.offsetBy = num(v);
        sketcher.offsetPicked();
        return;
      }
      if (f.dataset.ask === 'sides') {
        const n = Math.round(+v);
        if (!(n >= 3 && n <= 64)) throw new Error('A polygon has 3 to 64 sides.');
        sketcher.sides = n;
        (f.querySelector('input') as HTMLInputElement).blur();
        return;
      }
      if (f.dataset.ask === 'fillet') {
        const r = num(v);
        if (!(r > 0)) throw new Error('The radius has to be more than zero.');
        sketcher.filletR = r;
        (f.querySelector('input') as HTMLInputElement).blur();
        return;
      }
      if (f.dataset.ask === 'real') sketcher.setReal(num(v));
      else {
        const q = v.split(/[,x×]/).map(z => num(z));
        if (q.length !== 2 || !(q[0] > 0) || !(q[1] > 0)) throw new Error('Type width and height, like 200, 150.');
        void sketcher.setSheet(q as any);
      }
    } catch (x: any) {
      toast(x.message, 'bad');
    }
  };
  o.addEventListener('keydown', e => e.stopPropagation());
}
/** Handles clicks in the bottom bar. Called once. */

export function ctxEvents() {
  const c = $('#ctx');
  c.onclick = e => {
    const q = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
    if (!q) return;
    const a = q.dataset.a!;
    if (a.startsWith('jt:')) {
      const k = a.slice(3);
      if (k === 'cancel') endJoint();
      else if (k === 'flip') changeJoint(j => ({ ...j, flip: !j.flip }));
      else if (k === 'play') play();
      else if (k === 'motion') {
        pickJoint(null);
        openMotion();
      } else if (k === 'del') deleteJoint();
      else if (k === 'done') {
        stopPlaying();
        pickJoint(null);
      } else setType(k as JointType);
      return;
    }
    if (a === 'joint') return startJoint();
    if (a === 'contact') return toggleContact();
    if (a === 'clash') return void clashCheck();
    if (a.startsWith('sk:')) {
      const k = a.slice(3);
      if (k === 'ok') sketcher.saveEdit();
      else if (k === 'rev') sketcher.solid('revolve');
      else if (k === 'lines') sketcher.keepLines();
      else if (k === 'no') sketcher.close();
      else if (k === 'del') sketcher.deleteSel();
      else if (k === 'shapes' || k === 'modify')
        menu(q, toolMenu(k === 'shapes' ? SHAPES : MODIFY), v => sketcher.use(v as any));
      else if (k === 'con') sketcher.toggleConstruction();
      else if (k === 'mirror') sketcher.mirrorPicked();
      else if (k === 'project') sketcher.project();
      else if (k === 'offset') {
        sketcher.offsetting = true;
        docStore.ping();
      } else if (k.startsWith('rule:')) sketcher.applyRule(+k.slice(5));
      else if (k.startsWith('size:')) sketcher.applySize(+k.slice(5));
      else if (k === 'pic') {
        if (!sketcher.pic) void actions.trace();
        else
          menu(
            q,
            '<button data-a="swap">Choose another picture</button><button data-a="gone">Remove the picture</button>',
            v => {
              if (v === 'swap') void actions.trace();
              else void sketcher.setPic(null, true).then(() => sketcher.use('pick'));
            },
          );
      } else sketcher.use(k as any);
      return;
    }
    if (a === 'align') {
      menu(
        q,
        `<div class="al">${[
          ['Left', 0, -1],
          ['Center', 0, 0],
          ['Right', 0, 1],
          ['Front', 1, -1],
          ['Middle', 1, 0],
          ['Back', 1, 1],
          ['Bottom', 2, -1],
          ['Half up', 2, 0],
          ['Top', 2, 1],
        ]
          .map(([n, x, w]) => `<button data-a="${x},${w}">${n}</button>`)
          .join('')}</div>`,
        v => {
          const [x, w] = v.split(',').map(Number);
          actions.align(x as any, w as any);
          return true;
        },
      );
      return;
    }
    if (a === 'slice') {
      menu(
        q,
        '<button data-a="z">Across, like a lid</button><button data-a="x">Left and right</button><button data-a="y">Front and back</button>',
        v => actions.slice(v as any),
      );
      return;
    }
    if (a === 'flip') {
      menu(
        q,
        '<button data-a="x">Left to right</button><button data-a="y">Front to back</button><button data-a="z">Top to bottom</button>',
        v => actions.flip(v as any),
      );
      return;
    }
    if (a === 'mdone') {
      clearMeasure();
      setTool('select');
      return;
    }
    if (a === 'back') {
      docStore.sub = null;
      viewport.highlight();
      docStore.ping();
      return;
    }
    if (a === 'round' || a === 'bevel') return actions.edge(a);
    if (a === 'pattern') return patternFor();
    if (a === 'embroider') return embroideryFor();
    if (a === 'push') {
      beginOp('push');
      return;
    }
    if (a === 'outline') {
      void Files.outline();
      return;
    }
    (
      ({
        group: () => actions.group(),
        cut: () => actions.cut(),
        overlap: () => actions.overlap(),
        ungroup: () => actions.ungroup(),
        section: () => fromFace(),
        loft: () => actions.loft(),
        sweep: () => actions.sweep(),
        sketches: () => {
          const n = docStore.picked[0],
            kids = n?.children || [];
          const role = (i: number) =>
            n.type === 'sweep'
              ? (['Profile', 'Path', 'Guide rail'][i] ?? 'Sketch')
              : kids[i].params.op === 'lines'
                ? 'Centre line'
                : `Profile ${i + 1}`;
          menu(q, kids.map((k, i) => `<button data-a="${k.id}">${role(i)}</button>`).join(''), v => sketcher.edit(v));
        },
        hollow: () => actions.hollow(),
        tie: () => actions.tie(),
        grid: () => actions.grid(),
        ring: () => actions.ring(),
        dup: () => actions.dup(),
        drop: () => actions.drop(),
        del: () => actions.del(),
        sketch: () => actions.sketch(),
      }) as Record<string, () => void>
    )[a]?.();
  };
  c.onkeydown = e => {
    const input = e.target as HTMLInputElement;
    if (input.dataset?.z === undefined) return;
    e.stopPropagation();
    if (e.key === 'Enter') {
      try {
        sketcher.resizeSel(num(input.value));
      } catch (x: any) {
        toast(x.message, 'bad');
      }
    }
  };
}
