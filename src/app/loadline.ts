// Load lines on a tube's own curves, tied to the circuit: the operating point comes from the simulation, and dragging it
// along the load line works out the cathode resistor (or bias voltage) that puts it there, ready to apply.
import { nets, parseVal, KIND, type Circuit, type CPart } from '../shared/circuit';
import { runner, type Run } from '../shared/tubemodel';
import { xfmrOf } from '../shared/sim/values';
import { fmtV, fmtI, fmtW } from '../shared/opcheck';
import { simOp, tubesFor } from './simclient';
import { cdlg } from './cdialog';
import { esc } from './schem';
import { toast } from './tools';

const E24 = [
  1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1,
];
/** The nearest standard E24 value to v. */
export const e24 = (v: number) => {
  const d = Math.pow(10, Math.floor(Math.log10(v)));
  let b = E24[0] * d;
  for (const m of E24) if (Math.abs(m * d - v) < Math.abs(b - v)) b = m * d;
  if (Math.abs(10 * d - v) < Math.abs(b - v)) b = 10 * d;
  return b;
};
/** A resistance for people to read ("4.7k", "1M"). */
export const ohm = (v: number) =>
  v >= 1e6 ? `${+(v / 1e6).toPrecision(3)}M` : v >= 1e3 ? `${+(v / 1e3).toPrecision(3)}k` : `${+v.toPrecision(3)}`;

/** Opens the load line window for one tube in the circuit; put saves changes made there. */
export async function loadLine(circuit: Circuit, partId: string, put: (c: Circuit) => void) {
  const part = circuit.parts.find(part => part.id === partId);
  if (!part || !/^(triode|pentode)$/.test(part.kind)) return;
  const pen = part.kind === 'pentode';
  const [tubes, res] = await Promise.all([tubesFor(circuit), simOp(circuit)]);
  const spec = tubes[part.value.toUpperCase()];
  if (!spec?.flat) {
    toast(`There's no curve model for ${part.value}, so a load line can't be drawn.`);
    return;
  }
  if (!res?.op.ok) {
    toast("The operating point didn't solve, so there's no load line to draw.");
    return;
  }
  const run: Run = runner(spec.flat),
    q = res.op.parts[part.id].q,
    vk = q['v:k'].mean,
    VA = q['v:a'].mean - vk,
    IA = q.ia.mean,
    VG = q[pen ? 'v:g1' : 'v:g'].mean - vk,
    VS = pen ? q['v:g2'].mean - vk : 0;
  const ia = (va: number, vg: number) => {
    const v = run.roles.map(r => (r === 'A' ? va : r === 'G1' ? vg : r === 'G2' ? (pen ? VS : va) : 0));
    try {
      const I = run.at(v);
      return Math.max(0, I[run.roles.indexOf('A')] || 0);
    } catch {
      return 0;
    }
  };
  // what loads the plate, what sits in the cathode, and where the supply is
  const nm = nets(circuit),
    net = (part: CPart, pin: string) => nm.get(`${part.id}.${pin}`),
    plateNet = net(part, 'a'),
    kNet = net(part, 'k'),
    gnd = nm.get('GND'),
    touching = (n: string | undefined) =>
      circuit.parts.filter(x => x.id !== part.id && Object.keys(KIND[x.kind]?.pins ?? {}).some(k => net(x, k) === n));
  let RL = 0,
    rlPart: CPart | undefined,
    vSup = VA + vk + IA * 0,
    trans = false,
    rac = 0;
  for (const x of touching(plateNet)) {
    if (x.kind === 'res') {
      const other = net(x, net(x, 'a') === plateNet ? 'b' : 'a'),
        v = other ? (res.op.nodes[other]?.mean ?? 0) : 0;
      if (v > q['v:a'].mean + 1) {
        RL = parseVal(x.value);
        rlPart = x;
        vSup = v;
      }
    } else if (x.kind === 'xfmr' || x.kind === 'ppxfmr') {
      const z = xfmrOf(x.value).zp;
      trans = true;
      rac = x.kind === 'ppxfmr' ? z / 4 : z;
      const tap = net(x, x.kind === 'ppxfmr' ? 'ct' : 'p1');
      vSup = tap ? (res.op.nodes[tap]?.mean ?? vSup) : vSup;
    }
  }
  const rkPart = circuit.parts.find(
      part =>
        part.kind === 'res' &&
        [net(part, 'a'), net(part, 'b')].includes(kNet) &&
        [net(part, 'a'), net(part, 'b')].includes(gnd),
    ),
    Rk = rkPart ? parseVal(rkPart.value) : 0,
    fixed = !rkPart && vk < 0.5;
  const biasPart = fixed ? circuit.parts.find(part => part.kind === 'bias') : undefined;
  if (!trans) {
    // the next stage's grid resistor, through the coupling capacitor, loads the plate for signal
    let next = Infinity;
    for (const part of touching(plateNet))
      if (part.kind === 'cap') {
        const far = net(part, net(part, 'a') === plateNet ? 'b' : 'a');
        for (const y of touching(far))
          if (y.kind === 'res' && [net(y, 'a'), net(y, 'b')].includes(gnd)) next = Math.min(next, parseVal(y.value));
      }
    rac = RL && isFinite(next) ? (RL * next) / (RL + next) : RL;
  }
  const PA = spec.pa ?? 0,
    vmax = Math.max(vSup * 1.15, VA * 2, 100),
    imax = Math.max(
      IA * 2.6,
      trans ? ((2 * vSup) / Math.max(rac, 1)) * 0.6 : (vSup / Math.max(RL + Rk, 1)) * 1.3,
      1e-4,
    );
  let cut = -1;
  while (cut > -600 && ia(VA, cut) > Math.max(IA, 1e-4) * 0.002) cut *= 1.3;
  const step =
    Math.pow(10, Math.floor(Math.log10(-cut / 8))) *
    ([1, 2, 5].find(m => Math.pow(10, Math.floor(Math.log10(-cut / 8))) * m >= -cut / 8) ?? 1);
  const grids: number[] = [];
  for (let g = 0; g >= cut && grids.length < 14; g -= step) grids.push(+g.toFixed(3));
  let rlNew = RL,
    sel = { va: VA, ia: IA, vg: VG };
  const dialog = cdlg(
    `Load line: ${esc(part.ref + (part.unit ?? ''))} ${esc(part.value)}`,
    'loadline',
    `<div class="ll"><svg viewBox="0 0 640 420" class="plot" role="img" aria-label="Plate curves with load lines"></svg><div class="side"><p class="note">${trans ? `Transformer load: ${ohm(rac)} Ω for signal${pen ? '' : ''}.` : `Plate load ${ohm(RL)} Ω on ${fmtV(vSup)}${rac && rac !== RL ? `, ${ohm(rac)} Ω for signal with the next grid resistor` : ''}.`} ${rkPart ? `Cathode resistor ${rkPart.ref} ${ohm(Rk)} Ω.` : fixed ? 'Fixed bias.' : ''}${pen ? ` Screen at ${fmtV(VS)}.` : ''}</p>
    ${rlPart ? `<label class="knob"><span>Plate load</span><input type="range" min="0" max="100" data-rl><b class="rlv"></b></label>` : ''}<table class="read"></table><p class="note">${trans ? 'Drag up or down to change the bias: with a transformer the plate stays near the supply, and the dashed line shows the signal swing for that point.' : 'Drag the point along the load line.'} The green dot is where the circuit sits now.</p><div class="row"><button class="tb pri" data-apply>Apply</button></div></div></div>`,
  );
  const svg = dialog.querySelector<SVGSVGElement>('svg.plot')!,
    L = 56,
    Rr = 620,
    T = 18,
    B = 380,
    X = (v: number) => L + (v / vmax) * (Rr - L),
    Y = (i: number) => B - (i / imax) * (B - T),
    iv = (y: number) => ((B - y) / (B - T)) * imax,
    vv = (x: number) => ((x - L) / (Rr - L)) * vmax;
  const lineI = (va: number) =>
    trans ? sel.ia - (va - sel.va) / Math.max(rac, 1) : (vSup - va) / Math.max(rlNew + Rk, 1);
  const vgFor = (va: number, target: number) => {
    let lo = cut * 1.5,
      hi = 5;
    for (let k = 0; k < 50; k++) {
      const m = (lo + hi) / 2;
      if (ia(va, m) > target) hi = m;
      else lo = m;
    }
    return (lo + hi) / 2;
  };
  const draw = () => {
    let h = `<rect x="${L}" y="${T}" width="${Rr - L}" height="${B - T}" class="bg"/>`;
    for (let k = 0; k <= 5; k++) {
      h += `<path d="M${X((vmax * k) / 5)} ${T}V${B}M${L} ${Y((imax * k) / 5)}H${Rr}" class="gr"/><text x="${X((vmax * k) / 5)}" y="${B + 16}" text-anchor="middle">${Math.round((vmax * k) / 5)} V</text><text x="${L - 6}" y="${Y((imax * k) / 5) + 4}" text-anchor="end">${((imax * 1000 * k) / 5).toFixed(imax < 0.01 ? 1 : 0)}</text>`;
    }
    h += `<text x="${L - 6}" y="${T - 4}" text-anchor="end">mA</text>`;
    for (const g of grids) {
      let path = '';
      for (let k = 0; k <= 80; k++) {
        const v = (vmax * k) / 80,
          i = ia(v, g);
        path += `${k ? 'L' : 'M'}${X(v).toFixed(1)} ${Math.max(T, Y(i)).toFixed(1)}`;
      }
      h += `<path d="${path}" class="cv"/>`;
      const vl = Math.min(vmax * 0.97, vmax * 0.9),
        il = ia(vl, g);
      if (Y(il) > T + 8) h += `<text x="${X(vl) + 2}" y="${Y(il) - 3}" class="cl">${g} V</text>`;
    }
    if (PA) {
      let path = '';
      for (let k = 1; k <= 80; k++) {
        const v = (vmax * k) / 80,
          i = PA / v;
        path += `${path ? 'L' : 'M'}${X(v).toFixed(1)} ${Math.max(T, Y(i)).toFixed(1)}`;
      }
      h += `<path d="${path}" class="pa"/><text x="${Rr - 4}" y="${Math.max(T + 12, Y(PA / vmax) - 6)}" text-anchor="end" class="pal">${PA} W maximum</text>`;
    }
    if (trans) {
      h += `<path d="M${X(VA)} ${Y(0)}L${X(VA)} ${T}" class="ld"/>`;
      const a0 = Math.max(0, sel.va - (imax - sel.ia) * rac),
        a1 = Math.min(vmax, sel.va + sel.ia * rac);
      h += `<path d="M${X(a0)} ${Y(lineI(a0))}L${X(a1)} ${Y(Math.max(0, lineI(a1)))}" class="ac"/>`;
    } else h += `<path d="M0 0"/><path d="M${X(0)} ${Y(lineI(0))}L${X(vSup)} ${Y(0)}" class="ld"/>`;
    if (!trans && rac && Math.abs(rac - rlNew) > 1) {
      const s = 1 / rac,
        i0 = sel.ia,
        v0 = sel.va;
      h += `<path d="M${X(Math.max(0, v0 - (i0 / s) * 0 - (imax - i0) / s))} ${Y(imax)}L${X(Math.min(vmax, v0 + i0 / s))} ${Y(0)}" class="ac"/>`;
    }
    h += `<circle cx="${X(VA)}" cy="${Y(IA)}" r="6" class="now"/><circle cx="${X(sel.va)}" cy="${Y(sel.ia)}" r="8" class="q"/>`;
    svg.innerHTML = h;
    const pa = sel.va * sel.ia,
      gm = (ia(sel.va, sel.vg + 0.02) - ia(sel.va, sel.vg - 0.02)) / 0.04,
      rp = 0.2 / Math.max(1e-9, ia(sel.va + 0.1, sel.vg) - ia(sel.va - 0.1, sel.vg)),
      mu = gm * rp,
      load = rac || rlNew,
      gain = (mu * load) / (load + rp);
    const rkNeed = -sel.vg / Math.max(1e-9, sel.ia * (pen ? 1.15 : 1));
    dialog.querySelector('table.read')!.innerHTML =
      `<tr><th>Operating point</th><td>${fmtV(sel.va)}, ${fmtI(sel.ia)}, grid ${fmtV(sel.vg)}</td></tr><tr><th>Plate dissipation</th><td class="${PA && pa > PA ? 'bad' : PA && pa > 0.85 * PA ? 'warn' : ''}">${fmtW(pa)}${PA ? ` of ${PA} W (${Math.round((pa / PA) * 100)}%)` : ''}</td></tr><tr><th>Here the tube has</th><td>gm ${(gm * 1000).toFixed(2)} mA/V, rp ${ohm(rp)} Ω, μ ${mu.toFixed(1)}</td></tr><tr><th>Stage gain</th><td>about ${gain.toFixed(1)}× ${rkPart && !circuit.parts.some(part => part.kind === 'ecap' && [net(part, '+'), net(part, '−')].includes(kNet)) ? 'with a bypassed cathode (less without the bypass cap)' : ''}</td></tr><tr><th>${fixed ? 'Grid bias needed' : 'Cathode resistor needed'}</th><td>${fixed ? fmtV(sel.vg) : `${ohm(rkNeed)} Ω, nearest standard ${ohm(e24(rkNeed))} Ω`}</td></tr>`;
    const rv = dialog.querySelector('.rlv');
    if (rv) rv.textContent = `${ohm(rlNew)} Ω`;
  };
  const slider = dialog.querySelector<HTMLInputElement>('[data-rl]');
  if (slider) {
    slider.value = String(Math.round((Math.log(RL / 1e3) / Math.log(1000)) * 100));
    slider.oninput = () => {
      rlNew = e24(1e3 * Math.pow(1000, +slider.value / 100));
      const va = sel.va,
        i = lineI(va);
      sel = { va, ia: Math.max(0, i), vg: vgFor(va, Math.max(0, i)) };
      draw();
    };
  }
  const drag = (ev: PointerEvent) => {
    const r = svg.getBoundingClientRect(),
      x = ((ev.clientX - r.left) / r.width) * 640,
      y = ((ev.clientY - r.top) / r.height) * 420;
    let va = Math.min(vmax, Math.max(1, vv(x)));
    let i = Math.max(0, lineI(va));
    if (trans) {
      va = VA;
      i = Math.min(imax, Math.max(0, iv(y)));
    }
    sel = { va, ia: i, vg: vgFor(va, i) };
    draw();
  };
  svg.addEventListener('pointerdown', e => {
    svg.setPointerCapture(e.pointerId);
    drag(e);
    const mv = (ev: PointerEvent) => drag(ev),
      up = () => {
        svg.removeEventListener('pointermove', mv);
        svg.removeEventListener('pointerup', up);
      };
    svg.addEventListener('pointermove', mv);
    svg.addEventListener('pointerup', up);
  });
  dialog.querySelector('[data-apply]')!.addEventListener('click', () => {
    let nc = circuit;
    const rkNeed = -sel.vg / Math.max(1e-9, sel.ia * (pen ? 1.15 : 1)),
      changes: string[] = [];
    if (rlPart && rlNew !== RL) {
      nc = {
        ...nc,
        parts: nc.parts.map(part =>
          part.id === rlPart!.id ? { ...part, value: part.value.replace(/^\s*[\d.]+\s*[kKMm]?/, ohm(rlNew)) } : part,
        ),
      };
      changes.push(`${rlPart.ref} to ${ohm(rlNew)}`);
    }
    if (rkPart && rkNeed > 0 && isFinite(rkNeed)) {
      const v = ohm(e24(rkNeed));
      nc = {
        ...nc,
        parts: nc.parts.map(part =>
          part.id === rkPart.id ? { ...part, value: part.value.replace(/^\s*[\d.]+\s*[kKMm]?/, v) } : part,
        ),
      };
      changes.push(`${rkPart.ref} to ${v}`);
    } else if (biasPart) {
      const full = Math.abs(parseFloat(biasPart.value) || 45),
        knob = Math.min(1, Math.max(0, (Math.abs(sel.vg) / full - 0.5) / 0.5));
      nc = { ...nc, parts: nc.parts.map(part => (part.id === biasPart.id ? { ...part, knob } : part)) };
      changes.push(`${biasPart.ref} trimmed to ${fmtV(-(full * (0.5 + 0.5 * knob)))}`);
    }
    if (!changes.length) {
      toast('Nothing to change.');
      return;
    }
    put(nc);
    dialog.close();
    toast(`Set ${changes.join(' and ')}. The voltages update in a moment.`);
  });
  draw();
}
