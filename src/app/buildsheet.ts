// Parts list and build sheet: what to buy, with ratings checked against the simulation, and a step-by-step wiring order
// in the manner of an old kit manual, ending in a table of the voltages to expect when it first powers up.
import { KIND, isLogPot, nets, netNames, parseVal, type Circuit, type CPart } from '../shared/circuit';
import { ratedW, ratedV } from '../shared/sim/values';
import { type OpResult, type TubeSpec } from '../shared/sim/types';
import { pickW, pickV, fmtV, fmtI } from '../shared/opcheck';
import { pinsWorld } from './circuit3d';
import { sockPin, baseOf, twin } from './circuit3d/catalog';
import { pinName, esc } from './schem';
import { simOp } from './simclient';
import { cdlg, saveText, safeName, printHtml } from './cdialog';
import { icon } from './icons';
import { toast } from './tools';

/** One line of the parts list: quantity, what to buy, and ratings checked against the simulation. */
export interface Line {
  pw?: number;
  qty: number;
  part: string;
  value: string;
  rating: string;
  refs: string[];
  note: string;
  group: string;
}
const TUBE = /^(triode|pentode|tdiode)$/;
const norm2 = (s: string) => s.toUpperCase().replace(/[\s\-/.]/g, '');
const refOf = (part: CPart) => part.ref + (part.unit && twin(part) ? part.unit : '');
const GROUP: Record<string, string> = {
  res: 'Resistors',
  pot: 'Controls',
  cap: 'Capacitors',
  ecap: 'Capacitors',
  canecap: 'Capacitors',
  vcap: 'Capacitors',
  ind: 'Transformers and chokes',
  xfmr: 'Transformers and chokes',
  ppxfmr: 'Transformers and chokes',
  bias: 'Power supply modules',
  ptx: 'Transformers and chokes',
  diode: 'Semiconductors and rectifiers',
  led: 'Semiconductors and rectifiers',
  selen: 'Semiconductors and rectifiers',
  triode: 'Tubes',
  pentode: 'Tubes',
  tdiode: 'Tubes',
  crt: 'Tubes',
  neon: 'Lamps and meters',
  lamp: 'Lamps and meters',
  meter: 'Lamps and meters',
  relay: 'Switches and relays',
  sw: 'Switches and relays',
  hgsw: 'Switches and relays',
  fuse: 'Hardware',
  xtal: 'Semiconductors and rectifiers',
  jack: 'Hardware',
  spk: 'Speakers',
  tag: 'Hardware',
  dc: 'Bench equipment (not built in)',
  sig: 'Bench equipment (not built in)',
};

/** Opens the parts list and build sheet for a circuit. */
export async function buildSheet(circuit: Circuit, name: string) {
  const dialog = cdlg(
    'Parts list and build sheet',
    'bsheet',
    '<p class="note">Working out the operating point to check ratings…</p>',
    `<button class="tb" data-print>${icon('print')}Print or save PDF</button><button class="tb" data-html>Save as HTML</button><button class="tb" data-csv>Save parts list (CSV)</button>`,
  );
  let op: OpResult | null = null,
    tubes: Record<string, TubeSpec> = {};
  try {
    const r = await simOp(circuit);
    if (r) {
      op = r.op.ok ? r.op : null;
      tubes = r.tubes;
    }
  } catch {
    /* no simulation: ratings come from values only */
  }
  const cat = await import('./tubelab').then(m => m.catalogue()).catch(() => null),
    norm = (s: string) => s.toUpperCase().replace(/[\s\-/.]/g, ''),
    tub = (v: string) => cat?.tubes.find(tube => norm(tube.n) === norm(v) || tube.aka.some(a => norm(a) === norm(v)));
  const { lines, steps, chart, warn } = compile(circuit, op, tubes, tub);
  const html = page(name, circuit, lines, steps, chart, warn, !!op);
  const body = dialog.querySelector('.body')!;
  body.innerHTML = `<iframe class="paper" title="Build sheet preview"></iframe>`;
  const f = body.querySelector('iframe')!;
  f.srcdoc = html;
  dialog.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.print !== undefined) printHtml(html);
    else if (b.dataset.html !== undefined) saveText(`${safeName(name)} build sheet.html`, html, 'text/html');
    else if (b.dataset.csv !== undefined) {
      const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
      saveText(
        `${safeName(name)} parts.csv`,
        [
          'Group,Qty,Part,Value,Rating,References,Notes',
          ...lines.map(l =>
            [l.group, String(l.qty), l.part, l.value, l.rating, l.refs.join(' '), l.note].map(q).join(','),
          ),
        ].join('\n'),
        'text/csv',
      );
      toast('Parts list saved.');
    }
  });
}

/** Works out the parts list and wiring order from the circuit and its operating point. */
export function compile(
  circuit: Circuit,
  op: OpResult | null,
  tubes: Record<string, TubeSpec>,
  tub: (v: string) => { aka: string[]; heat: string; base: string } | undefined,
) {
  const q = (part: CPart, k: string) => op?.parts[part.id]?.q[k],
    warn: string[] = [],
    byKey = new Map<string, Line>();
  // ---------- parts list ----------
  const seenTube = new Set<string>();
  for (const p of circuit.parts) {
    if (p.kind === 'gnd') continue;
    const kind = KIND[p.kind];
    if (!kind) continue;
    let rating = '',
      note = '',
      value = p.value;
    if (p.kind === 'res') {
      const W = ratedW(p.value),
        P = Math.abs(q(p, 'p')?.mean ?? 0);
      value = p.value.replace(/\s*[\d/.]+\s*W\b/i, '').trim();
      rating = W > 0 ? `${W} W` : op ? `${pickW(P)} W` : 'run the circuit to size it';
      if (!(W > 0) && op && P >= 0.005)
        note = `burns up to ${P >= 1 ? P.toFixed(2) + ' W' : Math.round(P * 1000) + ' mW'}`;
      if (W > 0 && P > W) warn.push(`${p.ref} is rated ${W} W but burns ${P.toFixed(2)} W.`);
    } else if (/^(cap|ecap|vcap)$/.test(p.kind)) {
      const R = ratedV(p.value),
        a = p.kind === 'ecap' ? ['+', '−'] : ['a', 'b'],
        A = q(p, `v:${a[0]}`),
        B = q(p, `v:${a[1]}`),
        pk = A && B ? Math.max(Math.abs(A.max - B.min), Math.abs(A.min - B.max), Math.abs(A.mean - B.mean)) : 0;
      value = p.value.replace(/\s*\d+(\.\d+)?\s*V\b/i, '').trim();
      rating = R > 0 ? `${R} V` : op && pk > 1 ? `${pickV(pk)} V or more` : '';
      if (p.kind === 'cap') note = parseVal(p.value) >= 1e-8 ? 'film' : 'mica or ceramic';
      if (p.kind === 'ecap') note = 'electrolytic, mind the polarity';
      if (R > 0 && pk > R) warn.push(`${p.ref} is rated ${R} V but sees ${pk.toFixed(0)} V.`);
    } else if (TUBE.test(p.kind)) {
      const key = `${p.ref}|${p.value}`;
      if (seenTube.has(key)) continue;
      seenTube.add(key);
      const t = tub(p.value),
        bs = baseOf(p);
      rating = t?.heat ? `heater ${t.heat.split(' or ')[0]}` : '';
      note = [
        `${bs === 'b7' ? '7-pin miniature' : bs === 'ux4' ? '4-pin' : bs} socket`,
        t?.aka.filter(a => norm2(a) !== norm2(p.value)).length
          ? `also sold as ${t.aka
              .filter(a => norm2(a) !== norm2(p.value))
              .slice(0, 4)
              .join(', ')}`
          : '',
      ]
        .filter(Boolean)
        .join('; ');
    } else if (p.kind === 'pot')
      note = isLogPot(p)
        ? 'audio (log) taper, plus a knob'
        : 'linear taper, plus a knob';
    else if (p.kind === 'xfmr' && q(p, 'ip') && Math.abs(q(p, 'ip')!.mean) > 0.01)
      note = `single-ended, gapped for ${fmtI(Math.abs(q(p, 'ip')!.mean))} DC`;
    else if (p.kind === 'ptx' && op)
      note = `HV about ${fmtI(q(p, 'ihv')?.rms ?? 0)} rms, heaters ${fmtI(q(p, 'ih')?.rms ?? 0)} rms`;
    else if (p.kind === 'fuse') note = 'with a panel holder';
    const pw = p.kind === 'res' ? Math.abs(q(p, 'p')?.mean ?? 0) : 0,
      key = `${p.kind}|${value}|${rating}`,
      l = byKey.get(key);
    if (l) {
      if (pw > (l.pw ?? 0)) {
        l.pw = pw;
        if (l.note.startsWith('burns') || !l.note)
          l.note = pw >= 0.005 ? `burns up to ${pw >= 1 ? pw.toFixed(2) + ' W' : Math.round(pw * 1000) + ' mW'}` : '';
      }
      l.qty++;
      l.refs.push(refOf(p).replace(/[AB]$/, m => (TUBE.test(p.kind) ? '' : m)));
    } else
      byKey.set(key, {
        pw,
        qty: 1,
        part: kind.name,
        value,
        rating,
        refs: [TUBE.test(p.kind) ? p.ref : refOf(p)],
        note,
        group: GROUP[p.kind] ?? (p.kind.startsWith('my-') ? 'Your own parts' : 'Other'),
      });
  }
  // sockets, knobs and wire
  const socks = new Map<string, number>();
  for (const k of seenTube) {
    const part = circuit.parts.find(part => `${part.ref}|${part.value}` === k)!,
      b = baseOf(part);
    socks.set(b, (socks.get(b) ?? 0) + 1);
  }
  for (const [b, n] of socks)
    byKey.set('sock' + b, {
      qty: n,
      part: 'Tube socket',
      value: b === 'b7' ? '7-pin miniature' : b === 'ux4' ? '4-pin (UX4)' : b === 'octal' ? 'Octal' : 'Noval (9-pin)',
      rating: 'chassis mount',
      refs: [],
      note: 'ceramic or mica-filled phenolic',
      group: 'Hardware',
    });
  const pw = pinsWorld(circuit);
  let wl = 0;
  for (const wire of circuit.wires) {
    const A = pw.get(`${wire.a.part}.${wire.a.pin}`),
      B = pw.get(`${wire.b.part}.${wire.b.pin}`);
    if (A && B) wl += Math.hypot(A[0] - B[0], A[1] - B[1]) * 1.4 + 20;
  }
  if (circuit.wires.length)
    byKey.set('wire', {
      qty: 1,
      part: 'Hook-up wire',
      value: '22 AWG solid, 600 V',
      rating: '',
      refs: [],
      note: `about ${Math.max(1, Math.ceil((wl / 1000) * 1.5))} m in several colours: red for B+, black for ground, a twisted pair for heaters`,
      group: 'Hardware',
    });
  if (circuit.board === 'turret') {
    const used = new Set(
      circuit.wires.flatMap(wire => [`${wire.a.part}.${wire.a.pin}`, `${wire.b.part}.${wire.b.pin}`]),
    );
    byKey.set('turret', {
      qty: Math.ceil(used.size * 0.6),
      part: 'Turrets',
      value: 'brass, for a turret board',
      rating: '',
      refs: [],
      note: 'roughly; one per joint',
      group: 'Hardware',
    });
  }
  const order = [
    'Tubes',
    'Resistors',
    'Capacitors',
    'Controls',
    'Transformers and chokes',
    'Semiconductors and rectifiers',
    'Lamps and meters',
    'Switches and relays',
    'Speakers',
    'Your own parts',
    'Hardware',
    'Other',
    'Bench equipment (not built in)',
  ];
  const lines = [...byKey.values()].sort(
    (a, b) =>
      order.indexOf(a.group) - order.indexOf(b.group) ||
      a.part.localeCompare(b.part) ||
      parseVal(a.value) - parseVal(b.value),
  );
  // ---------- build order ----------
  const nm = nets(circuit),
    names = netNames(circuit),
    net = (part: CPart, pin: string) => nm.get(`${part.id}.${pin}`) ?? '',
    gnd = nm.get('GND');
  const rails = new Set<string>([...(gnd ? [gnd] : [])]);
  for (const p of circuit.parts) {
    if (p.kind === 'dc') rails.add(net(p, '+'));
    if (p.kind === 'ptx') for (const k of Object.keys(KIND.ptx.pins)) rails.add(net(p, k));
  }
  for (const p of circuit.parts)
    if (p.kind === 'ecap' || p.kind === 'canecap') {
      const neg = net(p, '−');
      if (neg !== gnd) continue;
      for (const k of Object.keys(KIND[p.kind].pins))
        if (k !== '−') {
          const n = net(p, k),
            v = op?.nodes[n]?.mean ?? 0,
            feeds = circuit.parts.some(
              part =>
                /^(diode|tdiode|selen|ind)$/.test(part.kind) &&
                Object.keys(KIND[part.kind].pins).some(pp => net(part, pp) === n),
            );
          if (v > 30 || feeds) rails.add(n);
        }
    }
  const isPower = (part: CPart) =>
    /^(ptx|tdiode|selen|fuse)$/.test(part.kind) ||
    (/^(diode|ind|ecap|canecap|res|lamp)$/.test(part.kind) &&
      Object.keys(KIND[part.kind].pins).every(k => rails.has(net(part, k)) || !net(part, k)));
  const tubesL = circuit.parts.filter(part => part.kind === 'triode' || part.kind === 'pentode'),
    stageOf = new Map<string, string>();
  // signal order: distance from the inputs through non-rail nets
  const starts = circuit.parts
    .filter(part => part.kind === 'sig' || (part.kind === 'jack' && circuit.bench?.jacks?.[part.id] === 'in'))
    .flatMap(part => Object.keys(KIND[part.kind].pins).map(k => net(part, k)))
    .filter(n => !rails.has(n));
  const dist = new Map<string, number>();
  const queue = [...starts];
  starts.forEach(s => dist.set(s, 0));
  while (queue.length) {
    const n = queue.shift()!,
      dn = dist.get(n)!;
    for (const part of circuit.parts) {
      const pins = Object.keys(KIND[part.kind]?.pins ?? {});
      if (!pins.some(k => net(part, k) === n)) continue;
      for (const k of pins) {
        const m = net(part, k);
        if (!m || rails.has(m) || dist.has(m)) continue;
        if (TUBE.test(part.kind) && !/^(a|k)$/.test(k)) continue;
        dist.set(m, dn + (TUBE.test(part.kind) ? 10 : 1));
        queue.push(m);
      }
    }
  }
  const tubeRank = (part: CPart) =>
    Math.min(...Object.keys(KIND[part.kind].pins).map(k => dist.get(net(part, k)) ?? 1e6)) * 1000 + part.x;
  const stages = [...tubesL].sort((part, b) => tubeRank(part) - tubeRank(b));
  for (const p of circuit.parts) {
    if (p.kind === 'gnd' || TUBE.test(p.kind)) continue;
    if (isPower(p)) {
      stageOf.set(p.id, 'power');
      continue;
    }
    let best = '',
      bd = 1e9;
    for (const part of stages)
      for (const k of Object.keys(KIND[p.kind].pins)) {
        const n = net(p, k);
        if (!n || rails.has(n)) continue;
        if (Object.keys(KIND[part.kind].pins).some(tk => net(part, tk) === n)) {
          const dd = Math.abs(part.x - p.x) + Math.abs(part.y - p.y);
          if (dd < bd) {
            bd = dd;
            best = part.id;
          }
        }
      }
    if (!best)
      for (const t of stages) {
        const dd = Math.abs(t.x - p.x) + Math.abs(t.y - p.y) + 1000;
        if (dd < bd) {
          bd = dd;
          best = t.id;
        }
      }
    stageOf.set(p.id, best || 'other');
  }
  for (const t of stages) stageOf.set(t.id, t.id);
  for (const p of circuit.parts) if (p.kind === 'tdiode') stageOf.set(p.id, 'power');
  const where = (part: CPart, pin: string) => {
    const ref = refOf(part);
    if (TUBE.test(part.kind))
      return `${part.ref} pin ${sockPin(part, pin)} (${pinName(part, pin)}${part.unit && twin(part) ? `, section ${part.unit}` : ''})`;
    if (part.kind === 'gnd') return 'the ground bus';
    const pins = Object.keys(KIND[part.kind].pins);
    return pins.length <= 2 && !/^(ecap|diode|led|selen|dc|sig|meter)$/.test(part.kind)
      ? `${ref} (${part.value})`
      : `${ref} ${pinName(part, pin)}`;
  };
  const wiresBy = new Map<string, string[]>(),
    done = new Set<string>();
  const stageIdx = (id: string) =>
    id === 'power' ? -1 : id === 'other' ? 1e4 : stages.findIndex(part => part.id === id);
  for (const w of circuit.wires) {
    const part = circuit.parts.find(part => part.id === w.a.part),
      pb = circuit.parts.find(part => part.id === w.b.part);
    if (!part || !pb) continue;
    const sa = part.kind === 'gnd' ? stageOf.get(pb.id)! : stageOf.get(part.id)!,
      sb = pb.kind === 'gnd' ? stageOf.get(part.id)! : stageOf.get(pb.id)!,
      s = stageIdx(sa) >= stageIdx(sb) ? sa : sb;
    const [x, y] = pb.kind === 'gnd' || (TUBE.test(pb.kind) && !TUBE.test(part.kind)) ? [part, pb] : [pb, part],
      [ex, ey] = x === part ? [w.a, w.b] : [w.b, w.a],
      key = `${x.id}.${ex.pin}>${names.of(ey)}`;
    if (done.has(key)) continue;
    done.add(key);
    (wiresBy.get(s) ?? wiresBy.set(s, []).get(s)!).push(`Connect ${where(x, ex.pin)} to ${where(y, ey.pin)}.`);
  }
  const steps: { title: string; items: string[] }[] = [];
  const hw = circuit.parts.filter(
    part =>
      /^(ptx|xfmr|ppxfmr|pot|jack|sw|hgsw|fuse|lamp|meter|canecap|tag|spk|vcap|relay|neon)$/.test(part.kind) ||
      TUBE.test(part.kind) ||
      (part.kind === 'ind' && parseVal(part.value) >= 0.5),
  );
  if (hw.length)
    steps.push({
      title: 'Mount the hardware',
      items: [
        ...new Set(
          hw.map(part =>
            TUBE.test(part.kind)
              ? `Mount the ${baseOf(part) === 'b7' ? '7-pin miniature' : baseOf(part) === 'ux4' ? '4-pin' : baseOf(part)} socket for ${part.ref} (${part.value}).`
              : `Mount ${refOf(part)}, ${KIND[part.kind].name.toLowerCase()} ${part.value}.`,
          ),
        ),
        'Put a grommet in every hole that a transformer lead passes through.',
      ],
    });
  const heat = [...seenTube]
    .map(k => {
      const part = circuit.parts.find(part => `${part.ref}|${part.value}` === k)!,
        t = tub(part.value);
      return t?.heat ? `${part.ref} ${part.value}: ${t.heat}.` : '';
    })
    .filter(Boolean);
  if (heat.length)
    steps.push({
      title: 'Wire the heaters',
      items: [
        'Twist a pair of wires and run it from the heater winding to each socket, keeping it tight against the chassis and away from grid wiring.',
        ...heat,
        'Twin triodes on 6.3 V: join pins 4 and 5 for one side, pin 9 is the other. On 12.6 V: pins 4 and 5 only.',
      ],
    });
  if (wiresBy.get('power')?.length) steps.push({ title: 'Build the power supply', items: wiresBy.get('power')! });
  for (const t of stages)
    if (wiresBy.get(t.id)?.length)
      steps.push({
        title: `Wire stage ${steps.filter(s => s.title.startsWith('Wire stage')).length + 1}: ${refOf(t)} ${t.value}`,
        items: wiresBy.get(t.id)!,
      });
  if (wiresBy.get('other')?.length) steps.push({ title: 'Remaining connections', items: wiresBy.get('other')! });
  const hv = op ? Math.max(0, ...Object.values(op.nodes).map(s => Math.abs(s.max))) : 0;
  steps.push({
    title: 'Check it before power goes on',
    items: [
      'Read every connection against the schematic and tick it off on a printout.',
      ...(circuit.parts.filter(part => part.kind === 'ecap' || part.kind === 'canecap').length
        ? [
            `Check the polarity of every electrolytic: ${circuit.parts
              .filter(part => part.kind === 'ecap' || part.kind === 'canecap')
              .map(refOf)
              .join(', ')}.`,
          ]
        : []),
      'Measure resistance from B+ to ground with no tubes in: it should not read near zero.',
      'Bring it up slowly on a variac or through a dim-bulb tester the first time.',
      ...(hv > 50
        ? [
            `It runs at up to ${fmtV(hv)}. That can kill. Work one-handed, and drain the filter capacitors before touching anything.`,
          ]
        : []),
    ],
  });
  // ---------- voltage chart ----------
  const chart: string[][] = [];
  if (op)
    for (const t of [...stages, ...circuit.parts.filter(part => part.kind === 'tdiode')]) {
      for (const k of Object.keys(KIND[t.kind].pins)) {
        const v = op.parts[t.id]?.q[`v:${k}`];
        if (v)
          chart.push([
            refOf(t) + ' ' + t.value,
            String(sockPin(t, k)),
            pinName(t, k),
            fmtV(v.mean) + (op.ac && v.max - v.min > 1 ? ` (${fmtV(v.max - v.min).replace(' V', '')} V ripple)` : ''),
          ]);
      }
    }
  void tubes;
  return { lines, steps, chart, warn };
}

function page(
  name: string,
  circuit: Circuit,
  lines: Line[],
  steps: { title: string; items: string[] }[],
  chart: string[][],
  warn: string[],
  sim: boolean,
) {
  const groups = [...new Set(lines.map(l => l.group))],
    date = new Date().toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(name)}: build sheet</title><style>
  @page { margin: 16mm 14mm } body { font: 10.5pt/1.45 "Lexend", "Lexend Variable", system-ui, sans-serif; color: #15201b; margin: 24px auto; max-width: 760px; padding: 0 18px } h1 { font-size: 22pt; margin: 0 0 2px; letter-spacing: -.01em } .sub { color: #56625c; margin: 0 0 18px }
  h2 { font-size: 13pt; margin: 26px 0 8px; padding-bottom: 4px; border-bottom: 2px solid #15201b } h3 { font-size: 10.5pt; margin: 14px 0 4px; color: #2c5a3c } table { border-collapse: collapse; width: 100%; margin: 4px 0 8px } td, th { text-align: left; vertical-align: top; padding: 4px 8px 4px 0; border-bottom: 1px solid #d5ddd8 } th { font-size: 9pt; color: #56625c; font-weight: 600 } td.q { width: 2.5em; font-variant-numeric: tabular-nums } td.n { color: #56625c; font-size: 9.5pt }
  ol.steps { padding-left: 0; list-style: none; counter-reset: s } ol.steps > li { break-inside: avoid; margin: 0 0 14px } ol.steps > li > b { counter-increment: s; display: block; font-size: 11.5pt } ol.steps > li > b::before { content: counter(s) ". " } ul { margin: 4px 0; padding-left: 0; list-style: none } ul li { padding: 2px 0 2px 26px; position: relative } ul li::before { content: ""; position: absolute; left: 4px; top: 6px; width: 10px; height: 10px; border: 1.4px solid #15201b; border-radius: 2px }
  .warn { border-left: 4px solid #c0392b; padding: 6px 12px; background: #fbeeec; margin: 10px 0 } .foot { margin-top: 30px; color: #56625c; font-size: 9pt } @media print { body { margin: 0; max-width: none } h2 { break-after: avoid } }</style></head><body>
  <h1>${esc(name)}</h1><p class="sub">Parts list and build sheet, ${esc(date)}. ${circuit.parts.filter(part => part.kind !== 'gnd').length} parts on a ${circuit.board === 'turret' ? 'turret board' : circuit.board === 'pcb' ? 'circuit board' : 'point-to-point chassis'}.${sim ? ' Ratings marked “or more” and wattages without a value of their own come from the simulated operating point, with a 2× margin on power and 25% on voltage.' : ''}</p>
  ${warn.length ? `<div class="warn"><b>Check these first.</b> ${warn.map(esc).join(' ')}</div>` : ''}
  <h2>Parts</h2>${groups
    .map(
      g =>
        `<h3>${esc(g)}</h3><table><thead><tr><th>Qty</th><th>Part</th><th>Value</th><th>Rating</th><th>Where</th><th>Notes</th></tr></thead><tbody>${lines
          .filter(l => l.group === g)
          .map(
            l =>
              `<tr><td class="q">${l.qty}</td><td>${esc(l.part)}</td><td>${esc(l.value)}</td><td>${esc(l.rating)}</td><td>${esc(l.refs.join(', '))}</td><td class="n">${esc(l.note)}</td></tr>`,
          )
          .join('')}</tbody></table>`,
    )
    .join('')}
  <h2>Building it</h2><ol class="steps">${steps.map(s => `<li><b>${esc(s.title)}</b><ul>${s.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></li>`).join('')}</ol>
  ${chart.length ? `<h2>Voltages to expect</h2><p>Measured to ground with a 10 MΩ digital meter, no signal in. Readings within about 10% are normal.</p><table><thead><tr><th>Tube</th><th>Pin</th><th>What</th><th>Voltage</th></tr></thead><tbody>${chart.map(r => `<tr><td>${esc(r[0])}</td><td class="q">${esc(r[1])}</td><td>${esc(r[2])}</td><td>${esc(r[3])}</td></tr>`).join('')}</tbody></table>` : ''}
  <p class="foot">Made with FurForm Circuit. Voltages come from a simulation of this schematic, not from a measured unit.</p></body></html>`;
}
