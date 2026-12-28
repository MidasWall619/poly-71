// The Circuit section's panels and background work: the operating point (re-run as the circuit changes), spectrum
// vision, the workbench, the question box and the tool windows.
import { physical } from '../circuit3d';
import { kindsUsed, nets } from '../../shared/circuit';
import { designMode, refresh, setView, shown } from '../schematic';
import { toast } from '../tools';
import { $, currentCircuit, put } from './common';
import { editor } from './state';
import { ensureBench, refresh3d } from './view3d';
import { simOp } from '../simclient';
import { benchPanel } from '../workbench';
import { drawLive, hint, paintPalette } from './sheet';
import { circuitStore } from '../cstore';
import { myParts } from '../myparts';
import { templatesPick } from './edit';

// ---------- asking about parts ----------
export async function toggleAsk(on?: boolean) {
  if (!editor.root) return;
  const want = on ?? !(editor.askBox && !editor.askBox.el.hidden),
    b = $('[data-ask]');
  if (want && editor.wb && !editor.wb.el.hidden) {
    editor.wb.el.hidden = true;
    editor.root.querySelector('[data-wb]')?.classList.remove('on');
  }
  if (want && !editor.askBox) {
    const { askPanel } = await import('../ask');
    editor.askBox = askPanel($('.cols'), () => void toggleAsk(false));
  }
  if (editor.askBox) editor.askBox.el.hidden = !want;
  b.classList.toggle('on', want);
  b.setAttribute('aria-pressed', String(want));
  if (want) editor.askBox?.focus();
}
/** Opens the question box and asks q. */

export const askQuestion = async (q: string) => {
  await toggleAsk(true);
  editor.askBox?.ask(q);
};
// ---------- spectrum vision ----------
export async function toggleSpec(on = !editor.spec3d) {
  if (!editor.root) return;
  editor.spec3d = on;
  const button = editor.root.querySelector<HTMLButtonElement>('[data-spec]');
  button?.classList.toggle('on', on);
  button?.setAttribute('aria-pressed', String(on));
  if (on) {
    if (editor.view === '2d') setView('both');
    ensureBench();
    const m = await import('../vision');
    if (!editor.spec3d) return;
    editor.vis = Object.assign(
      m.visionPanel(
        $('.v3'),
        () => refresh3d(),
        () => wantEm(0),
      ),
      { tints: m.tints },
    );
    editor.bench?.vision(true);
    requestAnimationFrame(() => {
      editor.bench?.inset((editor.vis?.el.offsetHeight ?? 0) + 14);
      editor.bench?.fit();
    });
    wantEm(0);
  } else {
    editor.vis?.close();
    editor.vis = null;
    editor.emRep = null;
    editor.bench?.vision(false);
    editor.bench?.inset(0);
  }
  refresh3d();
}
export function wantEm(delay = 500) {
  clearTimeout(editor.emTimer);
  editor.emTimer = window.setTimeout(async () => {
    if (!editor.spec3d || !editor.vis) return;
    const me = ++editor.emSeq,
      circuit = currentCircuit(),
      ph = physical(circuit),
      groupOf: Record<string, string> = {},
      names: Record<string, string> = {};
    for (const x of ph.list) {
      names[x.id] = `${x.base.ref} ${x.base.value}`.trim();
      for (const part of x.units) groupOf[part.id] = x.id;
    }
    editor.vis.setReport(null);
    try {
      const { simEm } = await import('../simclient');
      const { geomOf } = await import('../circuit3d'),
        r = await simEm(
          { ...circuit, kinds: kindsUsed(circuit) },
          { r: editor.vis.r, groupOf, names, geom: geomOf(circuit, circuit.board === 'pcb' ? editor.pcbShow : null) },
        );
      if (me !== editor.emSeq || !editor.vis) return;
      editor.emRep = r;
      editor.vis.setReport(r);
      refresh3d();
    } catch (e) {
      const m = (e as Error).message;
      if (me === editor.emSeq && m !== 'stopped' && !(e as { list?: unknown }).list)
        toast(`Spectrum vision couldn't run: ${m}`, 'bad');
    }
  }, delay);
}
export function wantOp() {
  editor.opNeed = 0;
  clearTimeout(editor.opTimer);
  editor.opTimer = window.setTimeout(async () => {
    const circuit = currentCircuit();
    if (!circuit.parts.some(part => part.kind !== 'gnd')) {
      editor.opNow = null;
      refresh();
      return;
    }
    try {
      const r = await simOp({ ...circuit, kinds: kindsUsed(circuit) }, 60, 'sheet');
      if (!r) return;
      editor.opNow = { op: r.op, check: r.check, tubes: r.tubes };
      if (shown()) refresh();
    } catch (e) {
      editor.opNow = null;
      const l = (e as { list?: unknown[] }).list;
      if (l) {
        editor.opNeed = l.length;
        refresh();
      } else toast(`The simulator couldn't run: ${(e as Error).message}`, 'bad');
    }
  }, 220);
}
export function toggleBench(on?: boolean) {
  if (!editor.root) return;
  const want = on ?? !(editor.wb && !editor.wb.el.hidden),
    b = $('[data-wb]');
  if (want && !editor.wb)
    editor.wb = benchPanel(
      $('.cols'),
      {
        c: () => ({ ...currentCircuit(), kinds: kindsUsed(currentCircuit()) }),
        set: circuit => put({ ...circuit, kinds: currentCircuit().kinds }),
        probe: ch => {
          editor.probing = ch;
          editor.place = null;
          editor.wiring = null;
          drawLive();
          hint();
          toast(`Click the pin for ${ch === 'ch1' ? 'channel 1' : 'channel 2'}.`);
        },
        dc: end => {
          const r = nets(currentCircuit()).get(`${end.part}.${end.pin}`);
          return r && editor.opNow ? (editor.opNow.op.nodes[r]?.mean ?? 0) : null;
        },
      },
      () => toggleBench(false),
    );
  if (editor.wb) editor.wb.el.hidden = !want;
  if (want) {
    editor.askBox && (editor.askBox.el.hidden = true);
    editor.root.querySelector('[data-ask]')?.classList.remove('on');
    wantOp();
  }
  b.classList.toggle('on', want);
  b.setAttribute('aria-pressed', String(want));
  refresh();
}
export async function tool(t: string) {
  const circuit = currentCircuit(),
    name = circuitStore.name;
  if (t === 'lessons')
    return void import('../lessons').then(m =>
      m.lessons($('.cols'), {
        c: currentCircuit,
        put,
        load: (circuit, nm) => {
          circuitStore.load(circuit, nm);
          editor.sel = null;
          editor.fitted3d = false;
          editor.fittedSheet = false;
          setView(editor.view);
        },
        volts: v => {
          editor.volts = v;
          editor.root?.querySelector('[data-volts]')?.classList.toggle('on', v);
          if (v) wantOp();
          refresh();
        },
        bench: v => toggleBench(v),
        op: () => editor.opNow,
        sel: () => (editor.sel?.t === 'part' ? editor.sel.id : null),
        loadLine: id =>
          void import('../loadline').then(m =>
            m.loadLine({ ...currentCircuit(), kinds: kindsUsed(currentCircuit()) }, id, put),
          ),
        trouble: () => void tool('trouble'),
      }),
    );
  if (t === 'tpl') return templatesPick();
  if (t === 'etch')
    return void import('../etch').then(m => m.etchBoard({ ...circuit, kinds: kindsUsed(circuit) }, circuitStore.name));
  if (t === 'manual')
    return void import('../servicemanual').then(m =>
      m.serviceManual({ ...circuit, kinds: kindsUsed(circuit) }, circuitStore.name),
    );
  if (t === 'trouble') return (await import('../troubleshoot')).troubleshoot({ ...circuit, kinds: kindsUsed(circuit) });
  if (t === 'bom') return (await import('../buildsheet')).buildSheet({ ...circuit, kinds: kindsUsed(circuit) }, name);
  if (t === 'print') return (await import('../printsheet')).printSheet(circuit, name);
  if (t === 'tester') {
    const part = circuit.parts.find(part => part.id === editor.sel?.id && /triode|pentode/.test(part.kind));
    return (await import('../tester')).tubeTester(part?.value);
  }
  if (t === 'my')
    return myParts(() => {
      paintPalette();
      refresh();
    });
  if (t === 'snaps') return (await import('../snaps')).snapshots(circuit, circuit => put(circuit), name);
  if (t === 'chassis')
    return (await import('../chassis')).chassisTemplate(circuit, name, async panel => {
      const { docStore: S, make, group } = await import('../store');
      const plate = make(
          'box',
          { w: panel.w, d: panel.h, h: 3 },
          { name: `${name} drilling jig`, color: '#9aa0a6', pos: [0, 0, 0] },
        ),
        holes = panel.holes.map(hole =>
          make(
            'cylinder',
            { w: hole.d, d: hole.d, h: 8 },
            { hole: true, name: `${hole.ref} ${hole.what}`, pos: [hole.x - panel.w / 2, panel.h / 2 - hole.y, -2] },
          ),
        );
      S.live({ ...S.doc, nodes: [...S.doc.nodes, plate, ...holes] });
      const g = group([plate.id, ...holes.map(node => node.id)]);
      S.commit();
      designMode();
      S.select(g ? [g] : []);
      toast(
        `${panel.w} × ${panel.h} mm drilling jig added to 3D Design, with ${panel.holes.length} holes. Export it as an STL to print.`,
      );
    });
}
