// A printable service manual for the circuit, in the manner of the factory manuals of the tube era, with every figure in it
// measured by the simulator: specifications, schematic with voltages, voltage chart with tolerance ranges, waveforms,
// adjustments, parts list, a fault symptom table and the troubleshooting flowcharts.
import { KIND, type Circuit, type CPart, type Fault } from '../shared/circuit';
import { simOp, simOps, simAc, simNoise, simTran, simMonteCarlo } from './simclient';
import { netList, si } from './simulate';
import { sheetSvg } from './printsheet';
import { compile } from './buildsheet';
import { CHARTS, chartSvg } from './troubleshoot';
import { stats } from '../shared/montecarlo';
import { cdlg, saveText, safeName, printHtml } from './cdialog';
import { icon } from './icons';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const toDb = (x: number) => 20 * Math.log10(Math.max(x, 1e-30));
/** A small, static line chart for paper. */
function lineSvg(
  x: ArrayLike<number>,
  y: ArrayLike<number>,
  o: { logX?: boolean; yUnit?: string; xUnit?: string; w?: number; h?: number } = {},
) {
  const W = o.w ?? 520,
    H = o.h ?? 160,
    L = 52,
    R = 8,
    T = 8,
    B = 22,
    tx = (v: number) => (o.logX ? Math.log10(v) : v),
    xs = Array.from(x),
    ys = Array.from(y).filter(isFinite);
  if (!ys.length) return '';
  const a = tx(xs[0]),
    b = tx(xs[xs.length - 1]);
  let y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  if (y1 - y0 < 1e-9) {
    y0 -= 1;
    y1 += 1;
  }
  const p = (y1 - y0) * 0.08;
  y0 -= p;
  y1 += p;
  const X = (v: number) => L + ((tx(v) - a) / (b - a || 1)) * (W - L - R),
    Y = (v: number) => T + ((y1 - v) / (y1 - y0)) * (H - T - B);
  const d = xs.map((v, i) => `${i ? 'L' : 'M'}${X(v).toFixed(1)},${Y(y[i]).toFixed(1)}`).join('');
  const yt = [y0 + p, (y0 + y1) / 2, y1 - p]
    .map(
      v =>
        `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#ddd"/><text x="${L - 4}" y="${Y(v) + 3}" text-anchor="end">${esc(si(v, o.yUnit ?? '', 3))}</text>`,
    )
    .join('');
  const xt = (
    o.logX
      ? [10, 100, 1e3, 1e4, 1e5].filter(v => tx(v) >= a && tx(v) <= b)
      : [xs[0], xs[Math.floor(xs.length / 2)], xs[xs.length - 1]]
  )
    .map(
      v =>
        `<line x1="${X(v)}" x2="${X(v)}" y1="${T}" y2="${H - B}" stroke="#eee"/><text x="${X(v)}" y="${H - 6}" text-anchor="middle">${esc(si(v, o.xUnit ?? '', 3))}</text>`,
    )
    .join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="fig">${xt}${yt}<rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="none" stroke="#999"/><path d="${d}" fill="none" stroke="#111" stroke-width="1.4"/></svg>`;
}

const FAULTS: [RegExp, Fault[]][] = [
  [/^res$/, ['open', 'drift']],
  [/^(ecap|canecap)$/, ['dry', 'short']],
  [/^cap$/, ['leaky', 'short']],
  [/^(triode|pentode)$/, ['weak']],
  [/^(diode|tdiode)$/, ['open']],
];
const FWORD: Record<string, string> = {
  open: 'opens',
  drift: 'drifts high',
  dry: 'dries out',
  short: 'shorts',
  leaky: 'leaks',
  weak: 'is weak',
};

/** Opens the printable service manual for a circuit. */
export async function serviceManual(circuit: Circuit, name: string) {
  const dialog = cdlg(
    'Service manual',
    'bsheet',
    '<p class="note prog">Measuring the circuit for its service manual…</p>',
    `<button class="tb" data-print>${icon('print')}Print or save PDF</button><button class="tb" data-html>Save as HTML</button>`,
  );
  const say = (s: string) => {
    const p = dialog.querySelector('.prog');
    if (p) p.textContent = s;
  };
  const r = await simOp(circuit, 60, 'manual');
  if (!r) return;
  const op = r.op,
    rows = netList(circuit),
    hasSig = circuit.parts.some(
      part => part.kind === 'sig' || (part.kind === 'jack' && circuit.bench?.jacks?.[part.id] === 'in'),
    );
  const out =
    (rows.find(x => /speaker|OT secondary|jack/.test(x.name)) ?? [...rows].reverse().find(x => /plate/.test(x.name)))
      ?.root ?? '';
  // specifications
  say('Frequency response…');
  const fs: number[] = [];
  for (let f = 10; f <= 100000 * 1.0001; f *= Math.pow(10, 0.05)) fs.push(+f.toPrecision(5));
  let spec = '',
    resp = '';
  if (hasSig && out && !op.ac) {
    const ac = await simAc(circuit, { f: fs, nets: [out] }),
      g = fs.map((_, j) => Math.hypot(ac.re[0][j], ac.im[0][j]) / Math.max(1e-30, Math.hypot(ac.inRe[j], ac.inIm[j]))),
      gd = g.map(toDb),
      j1k = fs.findIndex(f => f >= 1000),
      ref = gd[j1k],
      loI = (() => {
        let i = j1k;
        while (i > 0 && Math.abs(gd[i - 1] - ref) <= 3) i--;
        return i;
      })(),
      hiI = (() => {
        let i = j1k;
        while (i < gd.length - 1 && Math.abs(gd[i + 1] - ref) <= 3) i++;
        return i;
      })(),
      lo = fs[loI],
      dev = Math.max(...gd.filter((_, i) => fs[i] >= 20 && fs[i] <= 20000).map(v => Math.abs(v - ref)));
    say('Noise…');
    const z = await simNoise(circuit, { f: fs.filter((_, i) => i % 2 === 0), out });
    spec = `<tr><td>Voltage gain at 1 kHz</td><td>${g[j1k].toFixed(2)}× (${gd[j1k].toFixed(1)} dB)</td></tr><tr><td>Frequency response, within 3 dB of 1 kHz</td><td>${loI > 0 ? esc(si(lo, 'Hz', 3)) : 'below 10 Hz'} to ${hiI < fs.length - 1 ? esc(si(fs[hiI], 'Hz', 3)) : 'above 100 kHz'}</td></tr><tr><td>Largest departure, 20 Hz–20 kHz</td><td>${dev.toFixed(1)} dB from the 1 kHz level</td></tr><tr><td>Output noise, 20 Hz–20 kHz</td><td>${esc(si(z.total, 'V', 3))} (${esc(si(z.aWeighted, 'V', 3))} A-weighted)</td></tr><tr><td>Equivalent input noise</td><td>${esc(si(z.totalIn, 'V', 3))}</td></tr><tr><td>Largest noise source</td><td>${esc(z.top[0]?.name ?? '—')} (${((z.top[0]?.share ?? 0) * 100).toFixed(0)}%)</td></tr>`;
    resp = lineSvg(fs, gd, { logX: true, yUnit: 'dB', xUnit: 'Hz' });
  }
  const sup = circuit.parts
      .filter(part => part.kind === 'dc' || part.kind === 'ptx')
      .map(part => `<tr><td>Supply ${esc(part.ref)}</td><td>${esc(part.value)}</td></tr>`)
      .join(''),
    heat = r.check.heat;
  // voltage chart with the spread a real build will show
  say('Tolerance runs for the voltage chart…');
  const mc = await simMonteCarlo(circuit, { n: 60, seed: 7 }).catch(() => []);
  const vrows = rows
    .map(x => {
      const v = op.nodes[x.root]?.mean ?? NaN,
        s = stats(mc.map(t => t?.nodes[x.root] ?? NaN));
      return `<tr><td>${esc(x.name)}</td><td><b>${esc(si(v, 'V', 3))}</b></td><td>${s.n ? `${esc(si(s.mean - 2 * s.sd, 'V', 3))} to ${esc(si(s.mean + 2 * s.sd, 'V', 3))}` : '—'}</td></tr>`;
    })
    .join('');
  // tubes
  const tubes = circuit.parts
    .filter(part => /triode|pentode|tdiode/.test(part.kind))
    .map(part => {
      const q = op.parts[part.id]?.q,
        spec = r.tubes[part.value.toUpperCase()],
        pa = q?.pa?.mean ?? NaN;
      return `<tr><td>${esc(part.ref + (part.unit ?? ''))}</td><td>${esc(part.value)}</td><td>${esc(si(q?.['v:a']?.mean ?? NaN, 'V', 3))}</td><td>${esc(si(q?.['v:k']?.mean ?? NaN, 'V', 3))}</td><td>${esc(si(q?.ia?.mean ?? NaN, 'A', 3))}</td><td>${esc(si(pa, 'W', 3))}${spec?.pa ? ` of ${spec.pa} W (${Math.round((pa / spec.pa) * 100)}%)` : ''}</td></tr>`;
    })
    .join('');
  // waveforms at the test points
  let waves = '';
  if (hasSig && !op.ac) {
    say('Waveforms…');
    const tp = rows.filter(x => /input|grid|plate|speaker|OT secondary|jack/.test(x.name)).slice(0, 8),
      run = await simTran(circuit, {
        fs: 192000,
        os: 1,
        dur: 0.003,
        gen: { wave: 'part', f: 1000, level: 0.1 },
        probes: [],
        nets: tp.map(x => x.root),
        pre: 0.05,
        noise: false,
      });
    waves = tp
      .map((x, k) => {
        const y = run.nets?.[k];
        if (!y) return '';
        let lo = Infinity,
          hi = -Infinity;
        for (const v of y) {
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
        return `<figure><figcaption><b>${esc(x.name)}</b> ${esc(si(hi - lo, 'V', 3))} peak to peak</figcaption>${lineSvg(
          Float64Array.from(y, (_, i) => i / 192000),
          y,
          { yUnit: 'V', xUnit: 's', w: 330, h: 120 },
        )}</figure>`;
      })
      .join('');
  }
  // adjustments
  const adj: string[] = [];
  for (const b of circuit.parts.filter(part => part.kind === 'bias')) {
    const outT = circuit.parts.filter(part => part.kind === 'pentode'),
      ia = outT.map(part => op.parts[part.id]?.q.ia?.mean ?? 0);
    adj.push(
      `<li><b>Bias, ${esc(b.ref)}.</b> With no signal, set ${esc(b.ref)} so each output tube draws about ${esc(si(stats(ia).mean, 'A', 2))} of plate current (as simulated here). Measure across a 1 Ω cathode resistor if fitted, or with the transformer-shunt method. Let the amplifier warm up for 10 minutes and check again.</li>`,
    );
  }
  if (heat?.winding)
    adj.push(
      `<li><b>Heaters.</b> The tubes draw ${
        heat.byV
          ? Object.entries(heat.byV)
              .map(([v, a]) => `${esc(si(a, 'A', 3))} at ${v} V`)
              .join(', ')
          : ''
      } from a ${heat.winding.v} V ${heat.winding.a} A winding${heat.over ? ', which is over its rating' : ''}.</li>`,
    );
  for (const p of circuit.parts.filter(part => part.kind === 'pot'))
    adj.push(
      `<li><b>${esc(p.ref)} ${esc(p.value)}.</b> Set as wanted; the voltages in this manual are at its present setting.</li>`,
    );
  // fault symptoms: break each part the way it usually fails and see what moves
  say('Simulating common faults…');
  const cand = circuit.parts
      .flatMap(part => (FAULTS.find(([re]) => re.test(part.kind))?.[1] ?? []).map(f => ({ p: part, f })))
      .slice(0, 48),
    variants = cand.map(({ p, f }) => ({
      ...circuit,
      parts: circuit.parts.map(part =>
        part.id === p.id || (part.ref === p.ref && part.kind === p.kind) ? { ...part, fault: f } : part,
      ),
    }));
  const fops = variants.length ? await simOps(variants).catch(() => []) : [];
  const ftab = cand
    .map(({ p, f }, i) => {
      const o = fops[i];
      if (!o?.ok)
        return `<tr><td>${esc(p.ref + (p.unit ?? ''))} ${FWORD[f]}</td><td colspan="2">The circuit stops working (no stable operating point).</td></tr>`;
      const ch = rows
        .map(x => ({ x, a: op.nodes[x.root]?.mean ?? 0, b: o.nodes[x.root]?.mean ?? 0 }))
        .map(v => ({ ...v, d: Math.abs(v.b - v.a) / Math.max(1, Math.abs(v.a)) }))
        .filter(v => v.d > 0.05)
        .sort((a, b) => b.d - a.d)
        .slice(0, 3);
      return ch.length
        ? `<tr><td>${esc(p.ref + (p.unit ?? ''))} ${esc(KIND[p.kind].name.toLowerCase())} ${FWORD[f]}</td><td>${ch.map(v => `${esc(v.x.name)}: ${esc(si(v.a, 'V', 3))} → <b>${esc(si(v.b, 'V', 3))}</b>`).join('<br>')}</td></tr>`
        : '';
    })
    .join('');
  // parts list
  const { lines } = compile(circuit, op, r.tubes, () => undefined),
    parts = lines
      .map(
        l =>
          `<tr><td>${esc(l.refs.join(', '))}</td><td>${l.qty}</td><td>${esc(l.part)}</td><td>${esc(l.value)}</td><td>${esc(l.rating)}</td></tr>`,
      )
      .join('');
  const date = new Date().toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' }),
    schem = sheetSvg(circuit, name, r.check.volts);
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(name)} service manual</title><style>
  @page { size: letter; margin: 16mm 15mm } body { font: 10.5pt/1.45 Georgia, 'Times New Roman', serif; color: #111; margin: 0 } h1 { font: 700 30pt/1.1 Arial, sans-serif; margin: 0 0 6mm; letter-spacing: -.01em } h2 { font: 700 14pt Arial, sans-serif; margin: 9mm 0 3mm; padding-bottom: 1.5mm; border-bottom: 1.5pt solid #111; break-after: avoid } h3 { font: 700 11pt Arial, sans-serif; margin: 5mm 0 2mm }
  .cover { height: 240mm; display: flex; flex-direction: column; justify-content: space-between; break-after: page } .cover .k { font: 600 11pt Arial, sans-serif; letter-spacing: .02em } .cover p { max-width: 120mm }
  table { border-collapse: collapse; width: 100%; font-size: 9.5pt; margin: 2mm 0 4mm; break-inside: auto } th, td { text-align: left; padding: 1.4mm 2.5mm 1.4mm 0; border-bottom: .5pt solid #bbb; vertical-align: top } th { font: 700 8.5pt Arial, sans-serif; border-bottom: 1pt solid #111 } tr { break-inside: avoid }
  .sch { break-before: page; break-after: page } .sch svg { width: 100%; height: auto } svg.fig { width: 100%; height: auto; font: 8px Arial, sans-serif } svg.fig text { fill: #333 } .waves { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm } figure { margin: 0; break-inside: avoid } figcaption { font: 9pt Arial, sans-serif; margin-bottom: 1mm }
  .flow { width: 100%; max-width: 160mm; height: auto; break-inside: avoid; margin-bottom: 6mm } .flow { color: #555 } .flow text { font: 10px Arial, sans-serif; fill: #111; text-anchor: middle } .flow text.yn { fill: #8a3b00; text-anchor: start; font-weight: 700 } .flow .ar { stroke: #555; fill: none; marker-end: url(#ah) } .flow .st, .flow .en { fill: #f2f2f2; stroke: #555 } .flow .dq { fill: #fff; stroke: #111; stroke-width: 1.2 } .flow .fx { fill: #f2f2f2; stroke: #8a3b00 } .note { font-size: 9pt; color: #444 } ol li, ul li { margin-bottom: 2mm }</style></head><body>
  <section class="cover"><div><div class="k">SERVICE MANUAL</div><h1>${esc(name)}</h1><p>Specifications, schematic, voltage chart, waveforms, adjustments, parts list and troubleshooting.</p></div><p class="note">Every figure in this manual was measured by simulation in FurForm on ${esc(date)}. A real build will differ within the tolerance ranges given in the voltage chart. Dangerous voltages are present in tube equipment, and filter capacitors hold their charge after power is off: discharge them before working inside.</p></section>
  <h2>Specifications</h2><table><tbody>${spec}${sup}${
    heat?.rows.length
      ? `<tr><td>Heater load</td><td>${Object.entries(heat.byV)
          .map(([v, a]) => `${esc(si(a, 'A', 3))} at ${v} V`)
          .join(', ')}</td></tr>`
      : ''
  }</tbody></table>${resp ? `<h3>Frequency response</h3>${resp}` : ''}
  <section class="sch"><h2>Schematic</h2>${schem}</section>
  <h2>Voltage chart</h2><p class="note">DC to ground, no signal, controls as drawn. The range is where 95% of builds land with ±5% resistors, ±20% capacitors and ±20% tube emission (60 simulated builds).</p><table><thead><tr><th>Test point</th><th>Expected</th><th>Normal range</th></tr></thead><tbody>${vrows}</tbody></table>
  ${tubes ? `<h2>Tube complement and operating conditions</h2><table><thead><tr><th>Position</th><th>Type</th><th>Plate</th><th>Cathode</th><th>Plate current</th><th>Dissipation</th></tr></thead><tbody>${tubes}</tbody></table>` : ''}
  ${waves ? `<h2>Waveforms</h2><p class="note">1 kHz test signal at the circuit's own input level. Three cycles at each test point.</p><div class="waves">${waves}</div>` : ''}
  ${adj.length ? `<h2>Adjustments</h2><ol>${adj.join('')}</ol>` : ''}
  <h2>Parts list</h2><table><thead><tr><th>Reference</th><th>Qty</th><th>Part</th><th>Value</th><th>Rating</th></tr></thead><tbody>${parts}</tbody></table>
  ${ftab ? `<h2>Fault symptoms</h2><p class="note">Each part was failed the way that part usually fails, and the circuit simulated again. Compare your voltage readings against these to find the culprit.</p><table><thead><tr><th>Fault</th><th>What moves</th></tr></thead><tbody>${ftab}</tbody></table>` : ''}
  <h2>Troubleshooting</h2>${CHARTS.map(chart => `<h3>${esc(chart.name)}</h3>${chartSvg(chart, -1)}`).join('')}</body></html>`;
  const body = dialog.querySelector('.body')!;
  body.innerHTML = '<iframe class="paper" title="Service manual preview"></iframe>';
  (body.querySelector('iframe') as HTMLIFrameElement).srcdoc = html;
  dialog.querySelector<HTMLButtonElement>('[data-print]')!.onclick = () => printHtml(html);
  dialog.querySelector<HTMLButtonElement>('[data-html]')!.onclick = () =>
    saveText(`${safeName(name)} service manual.html`, html, 'text/html');
  return dialog;
}
export type { CPart };
