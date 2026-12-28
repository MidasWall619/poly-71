// Etch a circuit board at home, the 1970s way: the circuit's 3D layout becomes a single-sided board, routed with the
// clearance each net's voltage needs and the width its current needs, printed at full size for toner transfer, photo
// film or a resist pen, with a parts overlay, a drilling guide and the steps. Gerber files too, for a board house.
import { nets, KIND, type Circuit } from '../shared/circuit';
import { route, ipcClearance, ipcWidth, type Pad, type NetInfo, type RouteOut } from '../shared/pcbroute';
import { layerSvg, scaleSvg, gerbers, drills, linkNames, DRILL_COL, type Board, type Part2 } from '../shared/pcbart';
import { zip } from '../shared/zip';
import { layoutOf } from './circuit3d';
import { PIN_CIRCLE as SOCKET_R } from './circuit3d/kit';
import { sockPin, baseOf, twin } from './circuit3d/catalog';
import { simOp, simPcb, partLib } from './simclient';
import { valueOf } from '../shared/partdata';
import { netList } from './simulate';
import { pinName } from './schem';
import { cdlg, saveText, safeName, printHtml } from './cdialog';
import { icon } from './icons';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Parts that live on the chassis, not the board: they get a wire pad at the board's edge. */
const OFF = /^(ptx|xfmr|ppxfmr|spk|jack|meter|crt|dc|sig|sw|hgsw|pot|vcap|lamp|fuse|canecap|bias|gnd|tag)$/;
const PADS: Record<string, [number, number]> = {
  tube: [2.4, 1.1],
  octal: [3.4, 1.6],
  ecap: [2.8, 1.1],
  res: [2.4, 0.9],
  cap: [2.4, 0.9],
  diode: [2.6, 1.1],
  led: [2.2, 0.8],
  relay: [2.6, 1.1],
  xtal: [2.2, 0.8],
  ind: [2.8, 1.1],
  off: [3.2, 1.3],
};
/** Etching settings: trace width w and clearance clr (mm), ground pour, wire links, heater wiring, a drilling guide, and coating. */
export interface EtchOpts {
  w: number;
  clr: number;
  pour: boolean;
  jumpers: boolean;
  heaters: boolean;
  guide: boolean;
  coat: boolean;
}
let opts: EtchOpts = { w: 1.27, clr: 0.5, pour: false, jumpers: true, heaters: false, guide: true, coat: true };
try {
  const s = JSON.parse(localStorage.getItem('kk.etch') ?? 'null');
  if (s) opts = { ...opts, ...s };
} catch {
  /* storage off */
}
/** The etching settings in use. */
export const etchOpts = () => opts;
/** The routed board for the 3D view, laid out with the same settings as the etching artwork. */
export async function routedBoard(circuit: Circuit, name: string) {
  const b = await boardOf(circuit, name, opts);
  if ('error' in b) return { error: b.error! };
  const r = await simPcb({
    pads: b.pads,
    nets: b.nets,
    box: b.box,
    base: { w: opts.w, clr: opts.clr },
    pour: opts.pour ? b.gnd : null,
    jumpers: opts.jumpers,
    keepout: b.parts.filter(q => q.round).map(q => [q.at[0], q.at[1], q.round! + 1] as [number, number, number]),
  });
  return { r, offPads: b.off, box: b.box, roots: b.roots };
}

/** A tube's heater voltage and current as the board wires it: a centre-tapped twin (12AX7 and kin) in parallel at its lower rating, any other at its catalogue rating; the part's own Data wins. */
function heatOf(
  part: Circuit['parts'][number],
  tubes: Record<string, import('../shared/sim/types').TubeSpec>,
): [number, number] | null {
  const lib = partLib(),
    val = valueOf(part, 'vh', lib),
    ih = valueOf(part, 'ih', lib);
  if (val && ih) return [+val.v, +ih.v];
  const pairs = [...(tubes[part.value.toUpperCase()]?.heat ?? '').matchAll(/([\d.]+)\s*\/\s*([\d.]+)/g)].map(
    match => [+match[1], +match[2]] as [number, number],
  );
  if (!pairs.length) return null;
  return pairs.reduce((a, b) => (b[0] < a[0] ? b : a));
}
/** Heater pins by socket, for a parallel string: side A, side B. */
function heaterPins(part: Circuit['parts'][number]): [number[], number[]] | null {
  if (part.kind === 'tdiode') return null;
  const b = baseOf(part),
    v = part.value.toUpperCase().replace(/[\s-]/g, '');
  if (/^(2A3|300B|45|71A|10Y|211|845|811|833|572|6B4|5U4|5Y3|5Z3|80|5R4)/.test(v)) return null; // directly heated: the filament is the cathode, wired to its own winding
  if (b === 'noval')
    return /^(12A[XTUY]7|ECC8[1-3]|5751|6189|12AZ7|12BH7|6072|ECC88|6DJ8|6922)/.test(v) && !/^(ECC88|6DJ8|6922)/.test(v)
      ? [[4, 5], [9]]
      : [[4], [5]];
  return b === 'octal' ? [[2], [7]] : b === 'b7' ? [[3], [4]] : b === 'ux4' ? null : [[4], [5]];
}

/** The board as the router sees it: pads, nets with their clearance and width, and the outline. */
export async function boardOf(circuit: Circuit, name: string, o: EtchOpts) {
  let r: Awaited<ReturnType<typeof simOp>> = null;
  try {
    r = await simOp(circuit, 60, 'etch');
  } catch (e) {
    return {
      error: `the trace widths and spacings come from the simulated voltages and currents, and ${(e as Error).message.replace(/^The operating point/, 'the operating point')}`,
    };
  }
  if (!r) return { error: 'the simulation was replaced by a newer one; try again.' };
  const op = r.op,
    n = nets(circuit),
    gnd = n.get('GND'),
    rows = netList(circuit),
    nameOf = new Map(rows.map(x => [x.root, x.name])),
    idx = new Map<string, number>(),
    infos: NetInfo[] = [],
    warn: string[] = [];
  const netId = (root: string | undefined) => {
    if (!root) return -1;
    if (!idx.has(root)) {
      idx.set(root, infos.length);
      const st = op?.nodes[root],
        v = st ? Math.max(Math.abs(st.min), Math.abs(st.max)) : 0;
      infos.push({
        name: root === gnd ? 'GND' : (nameOf.get(root) ?? `Net ${infos.length + 1}`),
        w: o.w,
        clr: Math.max(o.clr, ipcClearance(v, o.coat)),
        v,
        i: 0,
      });
    }
    return idx.get(root)!;
  };
  const curOf = (id: string) => {
    const q = op?.parts[id]?.q;
    if (!q) return 0;
    return Math.max(...['i', 'ia', 'ik', 'ihv', 'ip', 'ip1', 'ip2', 'is'].map(k => q[k]?.rms ?? 0));
  };
  const used = new Set(circuit.wires.flatMap(wire => [`${wire.a.part}.${wire.a.pin}`, `${wire.b.part}.${wire.b.pin}`]));
  const pads: Pad[] = [],
    parts: Part2[] = [],
    offWant: { pad: Pad; at: [number, number] }[] = [];
  let hA = -1,
    hB = -1,
    hI = 0,
    hV = 0;
  for (const x of layoutOf(circuit)) {
    const part = x.base,
      tube = /^(triode|pentode|tdiode)$/.test(part.kind),
      off =
        OFF.test(part.kind) ||
        (part.kind === 'ind' && (parseFloat(part.value) || 0) >= 0.05 && !/[mµu]H/i.test(part.value));
    if (off) {
      for (const part of x.units)
        for (const pin of Object.keys(KIND[part.kind]?.pins ?? {})) {
          const key = `${part.id}.${pin}`;
          if (!used.has(key) || part.kind === 'gnd' || part.kind === 'tag') continue;
          const at = x.pins[pin] ?? x.origin,
            net = netId(n.get(key));
          infos[net].i = Math.max(infos[net].i ?? 0, curOf(part.id));
          offWant.push({
            pad: {
              id: key,
              net,
              x: at[0],
              y: at[1],
              d: PADS.off[0],
              drill: PADS.off[1],
              off: true,
              part: part.id,
              label: `${part.ref}${part.unit && twin(part) ? part.unit : ''} ${pinName(part, pin)}`,
            },
            at: [at[0], at[1]],
          });
        }
      continue;
    }
    const my: Pad[] = [],
      [d, dr] = tube ? (baseOf(part) === 'octal' ? PADS.octal : PADS.tube) : (PADS[part.kind] ?? PADS.res);
    if (tube) {
      const byS = new Map<number, number>();
      for (const u of x.units)
        for (const pin of Object.keys(KIND[u.kind].pins)) {
          const s = sockPin(u, pin),
            key = `${u.id}.${pin}`;
          if (used.has(key)) {
            const net = netId(n.get(key));
            byS.set(s, net);
            infos[net].i = Math.max(infos[net].i ?? 0, curOf(u.id));
          }
        }
      const hp = o.heaters ? heaterPins(part) : null;
      if (hp) {
        const hv = heatOf(part, r.tubes);
        if (!hv)
          return {
            error: `${part.ref} ${part.value} needs its heater voltage and current (catalogue or Data) for heater traces.`,
          };
        if (hV && Math.abs(hv[0] - hV) > 0.05)
          return {
            error: `the tubes' heaters run at different voltages (${hV} V and ${hv[0]} V), so they can't share heater traces; turn heater traces off and wire them by hand.`,
          };
        hV = hv[0];
        hI += hv[1];
        if (hA < 0) {
          hA = infos.push({ name: 'Heater A', w: o.w, clr: o.clr, v: hV, i: 0 }) - 1;
          hB = infos.push({ name: 'Heater B', w: o.w, clr: o.clr, v: hV, i: 0 }) - 1;
        }
        hp[0].forEach(s => byS.set(s, hA));
        hp[1].forEach(s => byS.set(s, hB));
      }
      // the 3D build shows chassis-socket solder lugs; a board socket's pins sit on the standard pin circle, at the same angles
      const sp = Object.entries(x.pins).filter(([k]) => /^s\d+$/.test(k)),
        cx0 = sp.reduce((a, [, v]) => a + v[0], 0) / sp.length,
        cy0 = sp.reduce((a, [, v]) => a + v[1], 0) / sp.length,
        base = baseOf(part),
        rr = SOCKET_R[base] ?? 5.95;
      for (const [k, at] of sp) {
        const a = Math.atan2(at[1] - cy0, at[0] - cx0);
        my.push({
          id: `${x.id}.${k}`,
          net: byS.get(+k.slice(1)) ?? -1,
          x: cx0 + rr * Math.cos(a),
          y: cy0 + rr * Math.sin(a),
          d,
          drill: dr,
          part: x.id,
          sock: true,
        });
      }
    } else
      for (const u of x.units)
        for (const pin of Object.keys(KIND[u.kind]?.pins ?? {})) {
          const at = x.pins[pin];
          if (!at) continue;
          const key = `${u.id}.${pin}`,
            net = used.has(key) ? netId(n.get(key)) : -1;
          if (net >= 0) infos[net].i = Math.max(infos[net].i ?? 0, curOf(u.id));
          my.push({ id: key, net, x: at[0], y: at[1], d, drill: dr, part: u.id });
        }
    if (!my.length) continue;
    pads.push(...my);
    const cx = my.reduce((a, pad) => a + pad.x, 0) / my.length,
      cy = my.reduce((a, pad) => a + pad.y, 0) / my.length;
    parts.push({
      ref: part.ref,
      value: part.value,
      kind: part.kind,
      pads: my,
      at: [cx, cy],
      round: tube
        ? Math.max(...my.map(pad => Math.hypot(pad.x - cx, pad.y - cy))) + (baseOf(part) === 'octal' ? 8 : 5.2)
        : undefined,
    });
  }
  if (!pads.length)
    return {
      error:
        'There are no parts to put on a board yet. Chassis parts (transformers, controls, jacks, the speaker) get wire pads at the board edge.',
    };
  if (hA >= 0) {
    infos[hA].i = infos[hB].i = hI;
  }
  for (const ni of infos) ni.w = Math.max(o.w, +ipcWidth(ni.i ?? 0).toFixed(2));
  let x0 = Math.min(...pads.map(pad => pad.x - pad.d)) - 6,
    x1 = Math.max(...pads.map(pad => pad.x + pad.d)) + 6,
    y0 = Math.min(...pads.map(pad => pad.y - pad.d)) - 6,
    y1 = Math.max(...pads.map(pad => pad.y + pad.d)) + 6;
  // heater supply and chassis parts: wire pads along the nearest edge, spaced so a soldering iron fits between them
  const off: Pad[] = offWant.map(w => w.pad);
  if (hA >= 0)
    for (const [net, lab] of [
      [hA, `Heater supply A, ${hV} V`],
      [hB, `Heater supply B, ${hV} V`],
    ] as const)
      off.push({ id: `heat.${net}`, net, x: x0, y: y1, d: PADS.off[0], drill: PADS.off[1], off: true, label: lab });
  const edges: Record<'l' | 'r' | 't' | 'b', Pad[]> = { l: [], r: [], t: [], b: [] };
  for (const p of off) {
    const dl = Math.abs(p.x - x0),
      dr = Math.abs(p.x - x1),
      dt = Math.abs(p.y - y1),
      db = Math.abs(p.y - y0),
      m = Math.min(dl, dr, dt, db);
    edges[m === dl ? 'l' : m === dr ? 'r' : m === dt ? 't' : 'b'].push(p);
  }
  const gap = 6.5,
    inset = 4;
  for (const [e, l] of Object.entries(edges) as [keyof typeof edges, Pad[]][]) {
    const along = e === 'l' || e === 'r' ? 'y' : 'x';
    l.sort((pad, b) => pad[along] - b[along]);
    let last = -1e9;
    for (const p of l) {
      if (e === 'l') p.x = x0 + inset;
      else if (e === 'r') p.x = x1 - inset;
      else if (e === 't') p.y = y1 - inset;
      else p.y = y0 + inset;
      const lo = along === 'y' ? y0 + inset + 3 : x0 + inset + 3;
      p[along] = Math.max(p[along], last + gap, lo);
      last = p[along];
    }
    if (l.length) {
      const hi = Math.max(...l.map(pad => pad[along])) + inset + 3;
      if (along === 'y') y1 = Math.max(y1, hi);
      else x1 = Math.max(x1, hi);
    }
  }
  // pads pushed onto the new edges stay put; any on an edge that grew are moved out to it
  for (const p of edges.r) p.x = x1 - inset;
  for (const p of edges.t) p.y = y1 - inset;
  // keep wire pads clear of the parts
  for (const p of off)
    for (const q of pads)
      if (Math.hypot(p.x - q.x, p.y - q.y) < (p.d + q.d) / 2 + 2)
        warn.push(`The wire pad for ${p.label} is crowded by ${q.id}: move that part in from the edge in the 3D view.`);
  const gn = gnd ? (idx.get(gnd) ?? -1) : -1;
  const roots: (string | null)[] = infos.map(() => null);
  for (const [rt, i] of idx) roots[i] = rt; // which circuit net each board net is, for colouring by net
  return {
    pads: [...pads, ...off],
    parts,
    off,
    nets: infos,
    roots,
    box: [x0, y0, x1, y1] as [number, number, number, number],
    gnd: gn,
    warn,
    name,
  };
}

/** Opens the board etching window for a circuit. */
export async function etchBoard(circuit: Circuit, name: string) {
  const dialog = cdlg(
    'Etch a circuit board',
    'etch',
    `<div class="opts"><label>Trace width <select data-e="w"><option value="0.8">Fine, 0.8 mm</option><option value="1.27">Standard, 1.27 mm (0.05 in)</option><option value="1.8">Bold, 1.8 mm, easiest by hand</option></select></label><label>Least spacing <select data-e="clr"><option value="0.4">0.4 mm, laser toner</option><option value="0.5">0.5 mm</option><option value="0.8">0.8 mm, resist pen</option><option value="1.2">1.2 mm, rub-on transfers</option></select></label><label class="chk"><input type="checkbox" data-e="coat"> Lacquer the finished board (allows closer spacing at high voltage)</label><label class="chk"><input type="checkbox" data-e="pour"> Leave spare copper as ground</label><label class="chk"><input type="checkbox" data-e="jumpers"> Wire links where a trace can't get through</label><label class="chk" title="Off: twist the heater pair and wire it socket to socket above the board, as most builders did; it keeps hum down"><input type="checkbox" data-e="heaters"> Heater traces on the board</label><label class="chk"><input type="checkbox" data-e="guide"> Drill guide holes in the pads</label></div><div class="eres"><p class="note">Laying out the board…</p></div>`,
    `<button class="tb" data-ep>${icon('print')}Print at full size</button><button class="tb" data-es>SVG files</button><button class="tb" data-eg>Gerber and drill files</button>`,
  );
  const res = dialog.querySelector<HTMLElement>('.eres')!;
  let board: Board | null = null;
  for (const el of dialog.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-e]')) {
    const k = el.dataset.e as keyof EtchOpts;
    if (el instanceof HTMLInputElement) el.checked = opts[k] as boolean;
    else el.value = String(opts[k]);
    el.onchange = () => {
      opts = { ...opts, [k]: el instanceof HTMLInputElement ? el.checked : +el.value };
      try {
        localStorage.setItem('kk.etch', JSON.stringify(opts));
      } catch {
        /* storage off */
      }
      void go();
    };
  }
  let seq = 0;
  const go = async () => {
    const me = ++seq;
    res.innerHTML = '<p class="note">Laying out the board…</p>';
    const b = await boardOf(circuit, name, opts);
    if (me !== seq) return;
    if ('error' in b) {
      res.innerHTML = `<p class="bad">${esc(b.error!)}</p>`;
      return;
    }
    const out = await simPcb({
      pads: b.pads,
      nets: b.nets,
      box: b.box,
      base: { w: opts.w, clr: opts.clr },
      pour: opts.pour ? b.gnd : null,
      jumpers: opts.jumpers,
      keepout: b.parts.filter(q => q.round).map(q => [q.at[0], q.at[1], q.round! + 1] as [number, number, number]),
    });
    if (me !== seq) return;
    board = { name, box: b.box, parts: b.parts, offPads: b.off, netNames: b.nets.map(x => x.name), r: out };
    const prev = layerSvg(board, 'preview', { guide: opts.guide }),
      over = layerSvg(board, 'overlay', { clear: true }),
      ln = linkNames(board),
      nJ = ln.filter(([j]) => j.side !== 'copper').length,
      nW = ln.length - nJ;
    const routed = out.conns - out.unrouted.length,
      W = b.box[2] - b.box[0],
      H = b.box[3] - b.box[1],
      hv = b.nets.filter(x => x.clr > opts.clr + 1e-6),
      wide = b.nets.filter(x => x.w > opts.w + 1e-6);
    res.innerHTML = `<div class="ebrd"><div class="eprev" data-mode="cu">${prev.svg}<div class="eover">${over.svg}</div></div><div class="einfo"><div class="kv1"><b>${W.toFixed(0)} × ${H.toFixed(0)} mm</b><span>${(W / 25.4).toFixed(2)} × ${(H / 25.4).toFixed(2)} in, single sided</span></div>
      <p class="${out.unrouted.length ? 'bad' : 'good'}">${routed} of ${out.conns} connections in copper${nJ ? `, ${nJ} wire link${nJ > 1 ? 's' : ''} on the parts side` : ''}${nW ? `, ${nW} insulated wire${nW > 1 ? 's' : ''} on the copper side` : ''}.${out.unrouted.length ? ` ${out.unrouted.length} couldn't be laid: the dashed lines. Spread the parts out in the 3D view, or allow wire links.` : ''}</p>
      <label class="chk"><input type="checkbox" data-ov checked> Show the parts overlay</label>
      ${hv.length ? `<h4>Wider spacing for high voltage</h4><ul>${hv.map(x => `<li>${esc(x.name)}: ${x.v!.toFixed(0)} V, ${x.clr} mm (IPC-2221 ${opts.coat ? 'A6, lacquered' : 'B4, bare'})</li>`).join('')}</ul>` : ''}${wide.length ? `<h4>Wider traces for current</h4><ul>${wide.map(x => `<li>${esc(x.name)}: ${((x.i ?? 0) * 1000).toFixed(0)} mA, ${x.w} mm</li>`).join('')}</ul>` : ''}
      <h4>Drills</h4><ul class="dr">${drills(board)
        .map(
          ([dd, cnt], i) =>
            `<li><i style="background:${DRILL_COL[i % DRILL_COL.length]}"></i>${dd.toFixed(1)} mm (${drillName(dd)}) × ${cnt}</li>`,
        )
        .join('')}</ul>
      ${b.off.length ? `<h4>Wires to the chassis</h4><ul>${b.off.map(pad => `<li>${esc(pad.label ?? '')}</li>`).join('')}</ul>` : ''}${[...b.warn, ...out.tooClose.slice(0, 6).map(([a, q]) => `Pads ${a.id} and ${q.id} are too close for their voltage: move the parts apart in the 3D view.`)].map(w => `<p class="warn">${esc(w)}</p>`).join('')}<p class="note">Laid out from the circuit's 3D build: move parts there to change the board. Routed in ${out.ms} ms.</p></div></div>`;
    res.querySelector<HTMLInputElement>('[data-ov]')!.onchange = e => {
      res.querySelector<HTMLElement>('.eover')!.hidden = !(e.target as HTMLInputElement).checked;
    };
  };
  dialog.querySelector<HTMLButtonElement>('[data-ep]')!.onclick = () => {
    if (board) printHtml(etchDoc(board, opts));
  };
  dialog.querySelector<HTMLButtonElement>('[data-es]')!.onclick = () => {
    if (!board) return;
    const nm = safeName(name);
    saveText(
      `${nm} board artwork.zip`,
      zip([
        { name: `${nm} copper, print side down.svg`, data: layerSvg(board, 'copper', { guide: opts.guide }).svg },
        {
          name: `${nm} copper as seen, for resist pen.svg`,
          data: layerSvg(board, 'copperPen', { guide: opts.guide }).svg,
        },
        { name: `${nm} parts overlay.svg`, data: layerSvg(board, 'overlay').svg },
        { name: `${nm} drilling guide.svg`, data: layerSvg(board, 'drill').svg },
      ]).buffer as ArrayBuffer,
      'application/zip',
    );
  };
  dialog.querySelector<HTMLButtonElement>('[data-eg]')!.onclick = () => {
    if (!board) return;
    saveText(`${safeName(name)} gerbers.zip`, zip(gerbers(board)).buffer as ArrayBuffer, 'application/zip');
  };
  await go();
  return dialog;
}

const drillName = (d: number) =>
  d <= 0.8
    ? '#68'
    : d <= 0.9
      ? '#65'
      : d <= 1.0
        ? '#60'
        : d <= 1.1
          ? '#57'
          : d <= 1.3
            ? '#55'
            : d <= 1.8
              ? '#50'
              : '#44';

/** The printed pack: the steps, then each layer at full size. */
export function etchDoc(board: Board, o: EtchOpts) {
  // a letter page leaves about 190 × 240 mm inside its margins: turn the board a quarter turn if that's what makes it fit
  const W = board.box[2] - board.box[0],
    H = board.box[3] - board.box[1],
    turn = W + 16 > 190 && H + 16 <= 190 && W + 16 <= 225,
    big = !turn && (W + 16 > 190 || H + 16 > 225);
  const cu = layerSvg(board, 'copper', { guide: o.guide, turn }),
    pen = layerSvg(board, 'copperPen', { guide: o.guide, turn }),
    ov = layerSvg(board, 'overlay', { turn }),
    dr = layerSvg(board, 'drill', { turn });
  const page = (title: string, note: string, svg: string) =>
    `<section class="pg"><h2>${esc(title)}</h2><p class="note">${note}${turn ? ' Turned a quarter turn to fit the page.' : ''}</p>${scaleSvg()}<div class="art">${svg}</div></section>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(board.name)} board</title><style>@page { size: letter; margin: 12mm } body { font: 10.5pt/1.45 Georgia, serif; color: #111; margin: 0 } h1 { font: 700 24pt Arial, sans-serif; margin: 0 0 4mm } h2 { font: 700 13pt Arial, sans-serif; margin: 0 0 2mm } h3 { font: 700 11pt Arial, sans-serif; margin: 5mm 0 1.5mm } .pg { break-before: page } .note { font-size: 9pt; color: #333; margin: 0 0 3mm } .art svg { display: block } ol li { margin-bottom: 1.6mm } table { border-collapse: collapse; font-size: 9.5pt } td, th { text-align: left; padding: 1mm 4mm 1mm 0; border-bottom: .4pt solid #bbb } .warn { border: 1pt solid #111; padding: 2.5mm; margin: 3mm 0; font-size: 9.5pt }</style></head><body>
  <h1>${esc(board.name)}: etching the board</h1><p>Single-sided, ${W.toFixed(0)} × ${H.toFixed(0)} mm (${(W / 25.4).toFixed(2)} × ${(H / 25.4).toFixed(2)} in). ${board.r.conns - board.r.unrouted.length} connections in copper${board.r.jumpers.length ? `, ${board.r.jumpers.length} wire links` : ''}${board.r.unrouted.length ? `, <b>${board.r.unrouted.length} to wire by hand</b>` : ''}.</p>
  <p class="warn"><b>Print at 100% (“Actual size”), never “Fit to page”.</b> Measure the 100 mm bar on each printed page before you use it. ${big ? 'This board is bigger than a letter page: print on tabloid or A3 paper.' : ''}</p>
  <h3>What you need</h3><p>Single-sided copper-clad board (FR-2 phenolic, as in the 1970s, or FR-4 glass epoxy) at least ${Math.ceil(W + 10)} × ${Math.ceil(H + 10)} mm; fine steel wool or a scouring pad; ferric chloride etchant; a plastic tray; rubber gloves and eye protection; acetone or lacquer thinner; drills (below); solder.</p>
  <h3>Transfer the copper pattern, one of three ways</h3><ol><li><b>Toner transfer.</b> Print the “Copper, print side down” page on a laser printer onto glossy paper. Lay it toner side down on the clean copper and iron it, hot, with firm pressure, for 3 to 4 minutes. Soak in warm water and rub the paper away.</li><li><b>Photo-resist.</b> Print the same page on transparency film, place it ink side down on presensitised board, and expose under UV as the board's maker says. Develop, rinse.</li><li><b>By hand, the 1970s way.</b> Tape the “Copper as seen” page over the board, centre-punch every pad through the paper, then draw the pads and traces on the copper with an etch-resist pen, or lay rub-on pads and tape (Datak, Letraset). This page is the mirror image of the first, because you're looking at the copper side.</li></ol>
  <h3>Etch, clean and drill</h3><ol><li>Float the board copper side down in ferric chloride, warm (40–50 °C) if you can, rocking it now and then. It takes 10 to 30 minutes. Stop when all the bare copper is gone.</li><li>Rinse well. Take the resist off with acetone or steel wool.</li><li>Drill from the parts side using the drilling page; ${o.guide ? 'the small holes left in the pads centre the drill' : 'centre-punch each pad first'}. Drills: ${drills(
    board,
  )
    .map(([d, n]) => `${d.toFixed(1)} mm (${drillName(d)}) × ${n}`)
    .join(
      ', ',
    )}.</li><li>Polish the copper and tin it lightly, or brush on rosin flux, so it solders well and doesn't tarnish.</li>${o.coat ? '<li>After soldering and testing, clean off the flux and spray the copper side with PCB lacquer (conformal coating). The high-voltage spacings on this board assume it.</li>' : ''}<li>Fit the parts using the overlay page${(() => {
    const l = linkNames(board),
      j = l.filter(([x]) => x.side !== 'copper').length,
      w = l.length - j;
    return (
      (j ? `, starting with the ${j} wire link${j > 1 ? 's' : ''} (J1…) of bare tinned wire on the parts side` : '') +
      '.</li>' +
      (w
        ? `<li>Last, solder the ${w} insulated wire${w > 1 ? 's' : ''} (W1…) on the copper side, pad to pad, as shown dotted on the “Copper as seen” page. They reach socket pins a link on the parts side can't get to under the socket.</li>`
        : '')
    );
  })()}</ol>
  <p class="warn"><b>Safety.</b> Ferric chloride is corrosive and stains everything: gloves, eye protection, ventilation. Never pour used etchant down the drain; it's full of dissolved copper. Take it to a hazardous-waste collection point. This board carries mains-derived high voltage: keep the spacings shown, and never work on it powered.</p>
  ${board.offPads.length ? `<h3>Wires to the chassis</h3><table><tbody>${board.offPads.map(pad => `<tr><td>${esc(pad.label ?? '')}</td></tr>`).join('')}</tbody></table>` : ''}
  ${board.r.unrouted.length ? `<h3>Connections to wire by hand</h3><table><tbody>${board.r.unrouted.map(u => `<tr><td>${esc(board.netNames[u.net] ?? '')}</td><td>${esc(u.a.id)} to ${esc(u.b.id)}</td></tr>`).join('')}</tbody></table>` : ''}
  ${page('Copper, print side down', 'For toner transfer and photo-resist film: this is the copper as seen through the board from the parts side, so it comes out right once face down.', cu.svg)}
  ${page('Copper as seen from the copper side', 'For drawing by hand with a resist pen or rub-on transfers, and for checking the etched board against.', pen.svg)}
  ${page('Parts overlay', 'Looking at the parts side. Print it to place parts by, or iron it onto the parts side as a legend.', ov.svg)}
  ${page(
    'Drilling guide',
    `From the parts side. ${drills(board)
      .map(([d, n], i) => `<span style="color:${DRILL_COL[i % DRILL_COL.length]}">●</span> ${d.toFixed(1)} mm × ${n}`)
      .join('  ')}`,
    dr.svg,
  )}</body></html>`;
}
