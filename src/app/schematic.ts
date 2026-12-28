// The Circuit section: a schematic and a 3D build of the same circuit, on its own store and engine, apart from 3D Design.
import * as THREE from 'three';
import { icon } from './icons';
import { toast } from './tools';
import { nets, kindsUsed, type Circuit } from '../shared/circuit';
import type { Check } from '../shared/opcheck';
import type { OpResult } from '../shared/sim/types';
import { type Ch } from './workbench';
import { loadMyParts } from './myparts';
import { endOf, physical, pinsWorld, plan } from './circuit3d';
import { crtPinName } from './circuit3d/crt';
import { circuitStore } from './cstore';
import { GRID_PX, SYM, type XY } from './schem';
import { editor, type EditorView } from './schematic/state';
import { currentCircuit, follow, pan, mouse, put, SECKEY, $, cur } from './schematic/common';
import { ensureBench, focus3d, refresh3d } from './schematic/view3d';
import { draw, drawLive, fitSheet, hint, paintHot, paintPal, palHtml, world } from './schematic/sheet';
import { addPart, clickPin, delSel, dupSel, example, turnSel } from './schematic/edit';
import { insp, netlist } from './schematic/inspector';
import { fileAct, importNet, openFile, placeUnder, underAct } from './schematic/files';
import { askQuestion, toggleAsk, toggleBench, toggleSpec, tool, wantEm, wantOp } from './schematic/panels';
import { sockPin } from './circuit3d/catalog';
import { simOp } from './simclient';

/** Which section (3D Design or Circuit) was open last time. */
export const lastSection = () => {
  try {
    return localStorage.getItem(SECKEY);
  } catch {
    return null;
  }
};
const remember = (s: string) => {
  try {
    localStorage.setItem(SECKEY, s);
  } catch {
    /* storage blocked */
  }
};
function paintSecs() {
  const on = document.body.classList.contains('sec-circuit');
  document.querySelectorAll<HTMLElement>('#bar [data-a="design"], #bar [data-a="circuit"]').forEach(b => {
    const me = (b.dataset.a === 'circuit') === on;
    b.classList.toggle('on', me);
    b.setAttribute('aria-selected', String(me));
  });
}
/** Open the Circuit section. 3D Design stays exactly as it was underneath. */
export function circuitMode(v?: EditorView) {
  if (!editor.root) build();
  document.body.classList.add('sec-circuit');
  editor.root!.hidden = false;
  remember('circuit');
  paintSecs();
  setView(v ?? editor.view);
}
/** Switches to 3D Design, hiding the Circuit section. */
export function designMode() {
  if (editor.root) editor.root.hidden = true;
  document.body.classList.remove('sec-circuit');
  editor.place = null;
  editor.wiring = null;
  remember('design');
  paintSecs();
}
export const shown = () => !!editor.root && !editor.root.hidden;
function build() {
  loadMyParts();
  if (!editor.needHooked) {
    editor.needHooked = true;
    addEventListener(
      'kk-needdata',
      e => void import('./partdlg').then(m => m.onRefused((e as CustomEvent).detail, () => wantOp())),
    );
  }
  editor.root = document.createElement('section');
  editor.root.className = 'circ';
  editor.root.setAttribute('aria-label', 'Circuit designer');
  editor.root.innerHTML = `<header><input class="cname" aria-label="Circuit name" spellcheck="false"><div class="fwrap"><button class="tb" data-file aria-haspopup="menu" aria-expanded="false">${icon('file')}File</button><div class="fmenu" role="menu" hidden><button role="menuitem" data-fm="new">New circuit</button><button role="menuitem" data-fm="open">Open a circuit file</button><button role="menuitem" data-fm="save">Save a circuit file</button><button role="menuitem" data-fm="cir">Export SPICE netlist</button><button role="menuitem" data-fm="import">Import a schematic or netlist (KiCad, SPICE)</button><button role="menuitem" data-fm="under">Trace over a schematic picture</button><button role="menuitem" data-fm="pins">Load pin tables for switches (CSV)</button><button role="menuitem" data-fm="specs">Load part values from a data-sheet table (CSV)</button><button role="menuitem" data-fm="pns">Load part numbers for values (CSV)</button><button role="menuitem" data-fm="models">Load makers' model files (with a links table)</button><button role="menuitem" data-fm="vals">Load values for parts by reference (CSV)</button><button role="menuitem" data-fm="mem">Load memory images (with their table)</button></div></div><div class="fwrap"><button class="tb" data-tools aria-haspopup="menu" aria-expanded="false">${icon('tools')}Tools</button><div class="fmenu tmenu" role="menu" hidden><button role="menuitem" data-tm="lessons">Lessons</button><button role="menuitem" data-tm="tpl">Circuit templates</button><button role="menuitem" data-tm="trouble">Troubleshooting</button><button role="menuitem" data-tm="bom">Parts list and build sheet</button><button role="menuitem" data-tm="manual">Service manual</button><button role="menuitem" data-tm="etch">Etch a circuit board</button><button role="menuitem" data-tm="print">Print the schematic</button><button role="menuitem" data-tm="chassis">Chassis drilling template</button><button role="menuitem" data-tm="tester">Tube tester</button><button role="menuitem" data-tm="my">My parts</button><button role="menuitem" data-tm="snaps">Snapshots and compare</button></div></div><button class="ib" data-undo aria-label="Undo">${icon('undo')}</button><button class="ib" data-redo aria-label="Redo">${icon('redo')}</button>
  <div class="seg" role="tablist" aria-label="View"><button role="tab" data-view="2d">Schematic</button><button role="tab" data-view="both">Both</button><button role="tab" data-view="3d">3D</button></div><label class="bd"><span>Built on</span><select data-board><option value="turret">Turret board</option><option value="pcb">Circuit board</option><option value="chassis">Chassis, point to point</option></select></label><label class="fl"><input type="checkbox" data-follow> 3D layout follows the schematic</label><div class="gap"></div><button class="tb" data-example>Start from an example</button><button class="tb" data-netlist>Netlist</button><button class="tb" data-volts aria-pressed="false">${icon('volts')}Voltages</button><button class="tb" data-sim>${icon('volts')}Simulate</button><button class="tb" data-wb aria-pressed="false">${icon('scope')}Workbench</button><button class="tb" data-ask aria-pressed="false">${icon('help')}Ask</button></header>
  <div class="cols"><nav class="pal" aria-label="Parts">${palHtml()}</nav><div class="center" data-v="2d"><div class="cv"><svg class="board" role="application" aria-label="Schematic sheet"><defs><pattern id="sgrid" width="${GRID_PX}" height="${GRID_PX}" patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r=".7" class="gd"/></pattern><pattern id="sgrid5" width="${GRID_PX * 5}" height="${GRID_PX * 5}" patternUnits="userSpaceOnUse"><path d="M0 0H${GRID_PX * 5}M0 0V${GRID_PX * 5}" class="gl"/></pattern></defs><g class="world"><rect x="-40000" y="-40000" width="80000" height="80000" fill="url(#sgrid5)"/><rect x="-40000" y="-40000" width="80000" height="80000" fill="url(#sgrid)"/><g class="under"></g><g class="ink"></g><g class="ops"></g><g class="live"></g></g></svg><p class="hint" role="status"></p></div>
  <div class="v3" aria-label="3D circuit build"><div class="v3tools" role="toolbar" aria-label="3D view"><button data-fit>Fit</button><button data-vw="top">Top</button><button data-vw="front">Front</button><button data-vw="iso">Three-quarter</button><button data-labels aria-pressed="false">Labels</button><button data-bynet aria-pressed="false" title="Colour every wire, trace and tube stem by its net, to follow each signal from the board into the tube electrodes">Nets</button><button data-heat aria-pressed="false">Heat</button><button data-spec aria-pressed="false">Spectrum</button></div><div class="heatkey" hidden><b>Heat</b><span><i style="background:#e8a400"></i>Half its rating</span><span><i style="background:#ff6a00"></i>85%</span><span><i style="background:#ff2a1a"></i>Over</span></div><p class="hint"></p><div class="tip" hidden></div></div></div><aside class="insp"></aside></div>`;
  document.body.append(editor.root);
  editor.root.onclick = e => {
    const q = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!q) return;
    const d = q.dataset;
    if (d.view) setView(d.view as EditorView);
    else if (d.kind) {
      editor.place = { kind: d.kind, r: 0 };
      editor.wiring = null;
      editor.bench?.rubber(null);
      drawLive();
      hint();
      paintPal();
    } else if (d.example !== undefined) example();
    else if (d.netlist !== undefined) netlist();
    else if (d.rot !== undefined) turnSel();
    else if (d.dup !== undefined) dupSel();
    else if (d.del !== undefined) delSel();
    else if (d.tubelab !== undefined) {
      const part = cur();
      if (part) void import('./tubelab').then(m => m.tubeLab(part.value));
    } else if (d.book !== undefined) {
      const part = cur();
      if (part) void import('./books').then(m => m.openTube(part.value));
    } else if (d.see3d !== undefined) {
      if (editor.view === '2d') setView('both');
      focus3d();
    } else if (d.copy !== undefined) {
      const t = editor.root!.querySelector<HTMLTextAreaElement>('.net textarea');
      if (t) void navigator.clipboard?.writeText(t.value).then(() => toast('Netlist copied.'));
    } else if (d.go) {
      editor.sel = { t: 'part', id: d.go };
      refresh();
    } else if (d.undo !== undefined) circuitStore.undo();
    else if (d.redo !== undefined) circuitStore.redo();
    else if (d.file !== undefined) {
      const m = $('.fmenu');
      m.hidden = !m.hidden;
      q.setAttribute('aria-expanded', String(!m.hidden));
    } else if (d.fm) {
      $('.fmenu').hidden = true;
      fileAct(d.fm);
    } else if (d.tools !== undefined) {
      const m = $('.tmenu');
      m.hidden = !m.hidden;
      q.setAttribute('aria-expanded', String(!m.hidden));
    } else if (d.tm) {
      $('.tmenu').hidden = true;
      void tool(d.tm);
    } else if (d.volts !== undefined) {
      editor.volts = !editor.volts;
      q.classList.toggle('on', editor.volts);
      q.setAttribute('aria-pressed', String(editor.volts));
      if (editor.volts) wantOp();
      else refresh();
    } else if (d.sim !== undefined)
      void import('./simulate').then(m =>
        m.simulateWindow({ ...currentCircuit(), kinds: kindsUsed(currentCircuit()) }, circuitStore.name),
      );
    else if (d.wb !== undefined) toggleBench();
    else if (d.knob !== undefined) {
      const part = cur();
      if (part)
        put({
          ...currentCircuit(),
          parts: currentCircuit().parts.map(x =>
            x.id === part.id
              ? { ...x, knob: (x.knob ?? (part.kind === 'sw' ? 1 : part.kind === 'hgsw' ? 0 : 0.5)) >= 0.5 ? 0 : 1 }
              : x,
          ),
        });
    } else if (d.ul) underAct(d.ul);
    else if (d.spec !== undefined) void toggleSpec();
    else if (d.bynet !== undefined) {
      editor.byNet = !editor.byNet;
      q.classList.toggle('on', editor.byNet);
      q.setAttribute('aria-pressed', String(editor.byNet));
      refresh3d();
    } else if (d.heat !== undefined) {
      editor.heat3d = !editor.heat3d;
      q.classList.toggle('on', editor.heat3d);
      q.setAttribute('aria-pressed', String(editor.heat3d));
      $('.heatkey').hidden = !editor.heat3d;
      if (editor.heat3d) wantOp();
      refresh3d();
    } else if (d.ll !== undefined) {
      const part = cur();
      if (part)
        void import('./loadline').then(m =>
          m.loadLine({ ...currentCircuit(), kinds: kindsUsed(currentCircuit()) }, part.id, put),
        );
    } else if (d.pdfill !== undefined)
      void import('./partdlg').then(async m => {
        const st = await m.dataStatus({ ...currentCircuit(), kinds: kindsUsed(currentCircuit()) });
        if (st.list.length) m.needDialog(st.list, 'This circuit', () => wantOp());
        else toast('Every part value is filled in.');
      });
    else if (d.pdsheet !== undefined)
      void import('./partdlg').then(async m => {
        const n = await m.circuitSheet({ ...currentCircuit(), kinds: kindsUsed(currentCircuit()) });
        toast(n ? `Sheet saved with ${n} values to fill in.` : 'Nothing left to fill in: every value is entered.');
      });
    else if (d.room !== undefined) void import('./partdlg').then(m => m.roomDialog());
    else if (d.ask !== undefined) void toggleAsk();
    else if (d.fit !== undefined) editor.bench?.fit();
    else if (d.vw)
      editor.bench?.view(d.vw === 'top' ? [0, -0.02, 1] : d.vw === 'front' ? [0, -1, 0.18] : [0.45, -0.65, 0.6]);
    else if (d.labels !== undefined && editor.bench) {
      editor.bench.labels = !editor.bench.labels;
      q.setAttribute('aria-pressed', String(editor.bench.labels));
      q.classList.toggle('on', editor.bench.labels);
      editor.bench.draw();
    }
  };
  editor.root.onchange = e => {
    const t = e.target as HTMLInputElement | HTMLSelectElement,
      circuit = currentCircuit();
    if (t.dataset.pdimp !== undefined) {
      const f = (t as HTMLInputElement).files?.[0];
      if (f)
        void f.text().then(async x => {
          const m = await import('./partdlg');
          toast(m.importSheet(x));
          wantOp();
        });
      return;
    }
    if (t.classList.contains('cname')) circuitStore.rename(t.value);
    else if (t.dataset.board !== undefined) put({ ...circuit, board: t.value as Circuit['board'] });
    else if (t.dataset.follow !== undefined)
      put({
        ...circuit,
        follow: (t as HTMLInputElement).checked,
        parts: (t as HTMLInputElement).checked
          ? circuit.parts.map(part => follow({ ...circuit, follow: true }, part))
          : circuit.parts,
      });
    else if (t.dataset.pos !== undefined) {
      const part = cur(),
        n = part?.contacts?.positions.length ?? 1;
      if (part)
        put({
          ...circuit,
          parts: circuit.parts.map(q => (q.id === part.id ? { ...q, knob: n > 1 ? +t.value / (n - 1) : 0 } : q)),
        });
    } else if (t.dataset.knob2 !== undefined) {
      const part = cur();
      if (part)
        put({ ...circuit, parts: circuit.parts.map(q => (q.id === part.id ? { ...q, knob: +t.value / 100 } : q)) });
    } else if (t.dataset.uo !== undefined && circuit.under) {
      const u = circuit.under,
        v = +t.value;
      put({ ...circuit, under: t.dataset.uo === 'op' ? { ...u, op: v / 100 } : { ...u, w: v, h: (u.h * v) / u.w } });
    } else if (t.dataset.field) {
      const part = cur();
      if (!part) return;
      const f = t.dataset.field,
        v = t.value.trim();
      if (f === 'ref' && !v) return;
      put({
        ...circuit,
        // the sections of an imported package (a twin triode's halves and heater) share one value
        parts: circuit.parts.map(q =>
          q.id === part.id || (f === 'value' && part.sym && q.sym === part.sym && q.ref === part.ref)
            ? { ...q, [f]: f === 'unit' ? v || undefined : v }
            : q,
        ),
      });
    }
  };
  const svg = $<SVGSVGElement>('svg.board');
  const toGrid = (e: PointerEvent | WheelEvent): XY => {
    const r = svg.getBoundingClientRect();
    return [(e.clientX - r.left - pan.x) / pan.z / GRID_PX, (e.clientY - r.top - pan.y) / pan.z / GRID_PX];
  };
  svg.addEventListener('pointerdown', e => {
    if (e.button === 2) {
      editor.place = null;
      editor.wiring = null;
      drawLive();
      hint();
      paintPal();
      return;
    }
    if (e.button) return;
    const g = toGrid(e),
      sn: XY = [Math.round(g[0]), Math.round(g[1])],
      tg = e.target as Element,
      pin = tg.closest<SVGElement>('[data-pin]')?.dataset.pin,
      part = tg.closest<SVGElement>('[data-part]')?.dataset.part,
      wr = tg.closest<SVGElement>('[data-wire]')?.dataset.wire;
    if (editor.place) {
      addPart(editor.place.kind, sn, editor.place.r);
      return;
    }
    if (pin) {
      clickPin(endOf(pin));
      return;
    }
    if (editor.movingUnder && currentCircuit().under) {
      const u0 = currentCircuit().under!;
      svg.setPointerCapture(e.pointerId);
      const mv = (ev: PointerEvent) => {
          const q = toGrid(ev);
          circuitStore.live({
            ...currentCircuit(),
            under: {
              ...u0,
              x: Math.round((u0.x + q[0] - g[0]) * 10) / 10,
              y: Math.round((u0.y + q[1] - g[1]) * 10) / 10,
            },
          });
        },
        up = () => {
          svg.removeEventListener('pointermove', mv);
          svg.removeEventListener('pointerup', up);
          circuitStore.commit();
        };
      svg.addEventListener('pointermove', mv);
      svg.addEventListener('pointerup', up);
      return;
    }
    if (editor.wiring) {
      editor.wiring = null;
      drawLive();
      hint();
      return;
    }
    if (part) {
      editor.sel = { t: 'part', id: part };
      const circuit = currentCircuit(),
        p = circuit.parts.find(q => q.id === part)!,
        x0 = p.x,
        y0 = p.y;
      let moved = false;
      refresh();
      svg.setPointerCapture(e.pointerId);
      const mv = (ev: PointerEvent) => {
        const q = toGrid(ev),
          dx = Math.round(q[0] - g[0]),
          dy = Math.round(q[1] - g[1]);
        if (!dx && !dy && !moved) return;
        moved = true;
        const circuit = currentCircuit();
        circuitStore.live({
          ...circuit,
          parts: circuit.parts.map(o => (o.id === part ? follow(circuit, { ...o, x: x0 + dx, y: y0 + dy }) : o)),
        });
      };
      const up = () => {
        svg.removeEventListener('pointermove', mv);
        svg.removeEventListener('pointerup', up);
        svg.removeEventListener('pointercancel', up);
        if (moved) circuitStore.commit();
      };
      svg.addEventListener('pointermove', mv);
      svg.addEventListener('pointerup', up);
      svg.addEventListener('pointercancel', up);
      return;
    }
    if (wr) {
      editor.sel = { t: 'wire', id: wr };
      refresh();
      return;
    }
    editor.sel = null;
    refresh();
    const sx = e.clientX,
      sy = e.clientY,
      px = pan.x,
      py = pan.y;
    svg.setPointerCapture(e.pointerId);
    svg.classList.add('panning');
    const mv = (ev: PointerEvent) => {
        pan.x = px + ev.clientX - sx;
        pan.y = py + ev.clientY - sy;
        world();
      },
      up = () => {
        svg.classList.remove('panning');
        svg.removeEventListener('pointermove', mv);
        svg.removeEventListener('pointerup', up);
      };
    svg.addEventListener('pointermove', mv);
    svg.addEventListener('pointerup', up);
  });
  svg.addEventListener('pointermove', e => {
    const g = toGrid(e);
    mouse[0] = g[0];
    mouse[1] = g[1];
    if (editor.place || editor.wiring) drawLive();
    const pin = (e.target as Element).closest<SVGElement>('[data-pin]')?.dataset.pin,
      h = pin ? (nets(currentCircuit()).get(pin) ?? '') : '';
    if (h !== editor.hot) {
      editor.hot = h;
      paintHot();
    }
  });
  svg.addEventListener('contextmenu', e => e.preventDefault());
  svg.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      const r = svg.getBoundingClientRect(),
        mx = e.clientX - r.left,
        my = e.clientY - r.top,
        z = Math.min(8, Math.max(0.4, pan.z * Math.exp(-e.deltaY * 0.0015)));
      pan.x = mx - ((mx - pan.x) * z) / pan.z;
      pan.y = my - ((my - pan.y) * z) / pan.z;
      pan.z = z;
      world();
    },
    { passive: false },
  );
  addEventListener('keydown', keys, true);
  for (const t of ['drop', 'dragover', 'paste'])
    addEventListener(
      t,
      e => {
        if (!shown()) return;
        e.stopImmediatePropagation();
        e.preventDefault();
        if (e.type === 'drop') {
          const f = (e as DragEvent).dataTransfer?.files?.[0];
          if (f && /\.json$/i.test(f.name)) void openFile(f);
          else if (f && /\.(cir|net|sp|spi|spice|ckt|txt)$/i.test(f.name)) void importNet(f);
          else if (f && /^image\//.test(f.type)) void placeUnder(f);
          else if (f)
            toast(
              'Drop a FurForm circuit (.json), a SPICE or KiCad netlist, or a picture of a schematic here. Models go in 3D Design.',
            );
        }
      },
      true,
    );
  circuitStore.on(() => {
    if (shown()) {
      refresh();
      if (editor.volts || editor.wb || editor.heat3d) wantOp();
      if (editor.spec3d) wantEm();
    }
  });
}
export function setView(v: EditorView) {
  const was = editor.view;
  editor.view = v;
  if (!editor.root) return;
  $('.center').dataset.v = v;
  editor.root.querySelectorAll<HTMLElement>('[data-view]').forEach(b => {
    b.classList.toggle('on', b.dataset.view === v);
    b.setAttribute('aria-selected', String(b.dataset.view === v));
  });
  if (v !== '2d') ensureBench();
  requestAnimationFrame(() => {
    if (v !== '3d' && (!editor.fittedSheet || was !== v)) {
      editor.fittedSheet = true;
      fitSheet();
    }
    refresh();
    if (v !== '2d' && was !== v && editor.fitted3d) editor.bench?.fit();
  });
}
export function refresh() {
  if (!editor.root) return;
  if (editor.view !== '3d') draw();
  else {
    editor.wb?.refresh();
    insp();
    hint();
    paintPal();
    const input = $<HTMLInputElement>('.cname');
    if (document.activeElement !== input) input.value = circuitStore.name;
    $<HTMLButtonElement>('[data-undo]').disabled = !circuitStore.canUndo;
    $<HTMLButtonElement>('[data-redo]').disabled = !circuitStore.canRedo;
    circuitStore.sel = editor.sel;
  }
  refresh3d();
}

function keys(e: KeyboardEvent) {
  if (!shown() || document.querySelector('dialog[open]')) return;
  const t = e.target as HTMLElement,
    mod = e.metaKey || e.ctrlKey,
    l = e.key.toLowerCase();
  if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement) {
    e.stopImmediatePropagation();
    if (e.key === 'Enter' && !t.closest('.ask')) t.blur();
    if (e.key === 'Escape' && t.closest('.ask')) void toggleAsk(false);
    return;
  }
  e.stopImmediatePropagation();
  const did = () => e.preventDefault();
  if (mod && l === 's') {
    did();
    fileAct('save');
  } else if (mod && l === 'o') {
    did();
    fileAct('open');
  } else if (mod && l === 'z') {
    did();
    e.shiftKey ? circuitStore.redo() : circuitStore.undo();
  } else if (mod && l === 'y') {
    did();
    circuitStore.redo();
  } else if (mod && l === 'd') {
    did();
    dupSel();
  } else if (l === 'r' && !mod) {
    did();
    if (editor.place) {
      editor.place.r = (editor.place.r + 90) % 360;
      drawLive();
    } else turnSel();
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    did();
    delSel();
  } else if (e.key === 'Escape') {
    did();
    if (editor.probing || editor.movingUnder) {
      editor.probing = null;
      editor.movingUnder = false;
      refresh();
    } else if (editor.place || editor.wiring) {
      editor.place = null;
      editor.wiring = null;
      editor.bench?.rubber(null);
      drawLive();
      paintPal();
    } else {
      editor.sel = null;
      refresh();
    }
    hint();
  } else if (l === 'f' && !mod) {
    did();
    if (editor.view !== '3d') fitSheet();
    if (editor.view !== '2d') editor.bench?.fit();
  }
}
/** The Circuit section's API for tests and other modules (window.cub.circuit). */
export const circuitApi = () => ({
  get emRep() {
    return editor.emRep;
  },
  toggleSpec,
  etchBoardData: async (circuit: Circuit) =>
    (await import('./etch')).boardOf({ ...circuit, kinds: kindsUsed(circuit) }, 'test', {
      w: 1.27,
      clr: 0.5,
      pour: false,
      jumpers: true,
      heaters: true,
      guide: true,
      coat: true,
    }),
  simOp,
  askQuestion,
  CS: circuitStore,
  plan,
  pinsWorld,
  sockPin,
  physical,
  get bench() {
    return editor.bench;
  },
  setView,
  tool,
  toggleBench,
  wantOp,
  get opNow() {
    return editor.opNow;
  },
  setVolts: (v: boolean) => {
    editor.volts = v;
    editor.root?.querySelector('[data-volts]')?.classList.toggle('on', v);
    if (v) wantOp();
    else refresh();
  },
  clickPin,
  startProbe: (ch: Ch) => {
    editor.probing = ch;
  },
  importText: async (text: string, name = 'import.cir') => importNet(new File([text], name)),
  select: (id: string | null) => {
    editor.sel = id ? { t: 'part', id } : null;
    refresh();
  },
  needs: async (uses?: import('../shared/partdata').Use[]) =>
    (await import('./simclient')).needsFor({ ...currentCircuit(), kinds: kindsUsed(currentCircuit()) }, uses).then(l =>
      l.map(missing => ({
        part: missing.part?.ref ?? 'Room',
        value: missing.part?.value ?? '',
        key: missing.def.key,
        uses: missing.uses,
      })),
    ),
  get opNeed() {
    return editor.opNeed;
  },
  partdlg: () => import('./partdlg'),
  simclient: () => import('./simclient'),
});
