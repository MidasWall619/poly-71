// The inspector beside the sheet: the picked part's or wire's details and data, the operating point's figures and
// warnings, and the SPICE netlist.
import { KIND, MYK, netNames, check, nets, type End, parseVal, type CPart } from '../../shared/circuit';
import { pinsWorld } from '../circuit3d';
import { tubeInfo, tubeNames, twin, sockPin } from '../circuit3d/catalog';
import { crtSpec, CRT } from '../circuit3d/crt';
import { circuitStore } from '../cstore';
import { icon } from '../icons';
import { box, esc, pinAt, GRID_PX, pinName, rot } from '../schem';
import { setView, refresh } from '../schematic';
import { underInsp } from './files';
import { type Ch, PROBE_COLOR } from '../workbench';
import { currentCircuit, $, cur } from './common';
import { editor } from './state';

export function insp() {
  if (!editor.root) return;
  const circuit = currentCircuit(),
    el = $('.insp'),
    part = cur();
  const fo = document.activeElement;
  if (part && fo && el.querySelector('.pdhost')?.contains(fo) && el.dataset.pid === part.id) return;
  el.dataset.pid = part?.id ?? '';
  if (part) {
    editor.showNet = false;
    const kind = KIND[part.kind],
      tube = /triode|pentode|tdiode/.test(part.kind),
      info = tube ? tubeInfo(part.value) : undefined,
      names = netNames(circuit),
      w3 = pinsWorld(circuit);
    el.innerHTML = `<h3>${esc(kind.name)}</h3><label><span>Reference</span><input data-field="ref" value="${esc(part.ref)}" spellcheck="false"></label>${part.kind === 'gnd' ? '' : `<label><span>Value</span><input data-field="value" value="${esc(part.value)}" spellcheck="false"${tube ? ` list="tubes-${part.kind}"` : part.kind === 'crt' ? ' list="crts"' : ''}></label><p class="note">${esc(kind.hint)}</p>`}${
      tube
        ? `<datalist id="tubes-${part.kind}">${tubeNames(part.kind)
            .map(n => `<option value="${esc(n)}">`)
            .join('')}</datalist>`
        : ''
    }
    ${twin(part) ? `<label><span>Section</span><select data-field="unit"><option value="A"${part.unit === 'A' ? ' selected' : ''}>A (pins 6, 7, 8 on a 12AX7)</option><option value="B"${part.unit === 'B' ? ' selected' : ''}>B (pins 1, 2, 3 on a 12AX7)</option></select></label><p class="note">Two sections with the same reference are one tube in 3D.</p>` : ''}
    ${info ? `<p class="note">${esc(info.name)}: ${esc(info.base)}.</p>` : tube ? '<p class="note">Not in the catalogue, so the socket is a guess.</p>' : ''}${
      part.kind === 'crt'
        ? (() => {
            const c = crtSpec(part.value);
            return `<datalist id="crts">${Object.keys(CRT)
              .map(n => `<option value="${esc(n)}">`)
              .join(
                '',
              )}</datalist><p class="note">${c.guess ? 'Not in the CRT list, so its size is worked out from the type number. ' : ''}About ${c.year}: ${Math.round(c.d / 25.4)} in ${c.rect ? 'rectangular' : 'round'}, ${Math.round(c.len)} mm long, ${c.neck} mm neck, ${c.mag ? `${c.ang}° magnetic deflection with a matching yoke${c.ion ? ', ion trap' : ''}${c.focus ? ', focus coil' : ''}${c.color ? ', purity and convergence' : ''}` : 'electrostatic deflection plates'}, ${c.ph} phosphor. Sizes are approximate.</p>`;
          })()
        : ''
    }
    <table class="pins"><thead><tr><th>Pin</th>${tube ? '<th>Socket</th>' : ''}<th>Net</th></tr></thead><tbody>${Object.keys(
      kind.pins,
    )
      .map(
        k =>
          `<tr><td>${esc(pinName(part, k))}</td>${tube ? `<td>${sockPin(part, k)}</td>` : ''}<td>${esc(names.of({ part: part.id, pin: k }) || 'open')}</td></tr>`,
      )
      .join('')}</tbody></table>
    <p class="note">In 3D: ${
      w3.size
        ? (() => {
            const q = w3.get(`${part.id}.${Object.keys(kind.pins)[0]}`);
            return q ? `x ${part.p3[0].toFixed(1)}, y ${part.p3[1].toFixed(1)} mm on the board` : 'not built yet';
          })()
        : 'not built yet'
    }.</p>
    <div class="row"><button class="tb" data-rot>${icon('redo')}Turn</button><button class="tb" data-dup>Copy</button><button class="tb" data-see3d>Show in 3D</button>${tube ? '<button class="tb" data-tubelab>Tube Lab</button><button class="tb" data-book>Data sheet</button>' : ''}${part.kind === 'triode' || part.kind === 'pentode' ? '<button class="tb" data-ll>Load line</button>' : ''}<button class="tb bad" data-del>Delete</button></div><div class="pdhost"></div>${opInsp(part)}`;
    const ph = el.querySelector<HTMLElement>('.pdhost')!;
    void import('../partdlg').then(m => m.dataSection(ph, part));
    return;
  }
  if (editor.sel?.t === 'wire') {
    const wire = circuit.wires.find(wire => wire.id === editor.sel!.id)!,
      names = netNames(circuit),
      part = circuit.parts.find(part => part.id === wire.a.part),
      pb = circuit.parts.find(part => part.id === wire.b.part);
    el.innerHTML = `<h3>Wire</h3><p>From ${esc(part ? part.ref + ' ' + pinName(part, wire.a.pin) : '?')} to ${esc(pb ? pb.ref + ' ' + pinName(pb, wire.b.pin) : '?')}.</p><p class="note">Net ${esc(names.of(wire.a))}.</p><div class="row"><button class="tb bad" data-del>Delete wire</button></div>`;
    return;
  }
  const warn = check(circuit),
    nm = nets(circuit),
    nn = new Set(circuit.wires.map(wire => nm.get(`${wire.a.part}.${wire.a.pin}`))).size;
  el.innerHTML = `<h3>This circuit</h3><p>${circuit.parts.filter(part => part.kind !== 'gnd').length} parts, ${circuit.wires.length} wires${circuit.wires.length ? `, ${nn} nodes` : ''}.</p>${circuit.parts.length ? (warn.length ? `<ul class="warn">${warn.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : '<p class="good">Every pin is connected.</p>') : ''}
  ${circuit.parts.length ? `<h4>Part data</h4><p class="note">Every value beyond a part's marking comes from your datasheets or measurements.${editor.opNeed ? ` ${editor.opNeed} still needed for voltages.` : ''}</p><div class="row"><button class="tb" data-pdfill>Fill in part data</button><button class="tb" data-pdsheet>Download data sheet</button><label class="tb file">Import sheet<input type="file" data-pdimp accept=".csv,.json" hidden></label><button class="tb" data-room>Room</button></div>` : ''}${opInsp(undefined)}${underInsp()}<p class="note">The schematic and the 3D build are one circuit. Change either and the other follows. Nothing here touches your 3D Design work.</p>
  ${
    circuit.parts.length
      ? `<h4>Parts</h4><ul class="plist">${circuit.parts
          .filter(part => part.kind !== 'gnd')
          .map(
            part =>
              `<li><button data-go="${part.id}"><b>${esc(part.ref + (part.unit && twin(part) ? part.unit : ''))}</b> ${esc(part.value)}</button></li>`,
          )
          .join('')}</ul>`
      : ''
  }<div class="net">${editor.showNet ? `<h4>SPICE netlist</h4><textarea readonly rows="10" spellcheck="false">${esc(netlistText())}</textarea><button class="tb" data-copy>Copy</button>` : ''}</div>`;
}
export function netlistText() {
  const circuit = currentCircuit(),
    names = netNames(circuit),
    nn = (end: End) => {
      const s = names.of(end);
      return s === 'GND' ? '0' : s.replace(/^B\+.*/, 'BPLUS').replace(/[^\w]/g, '_') || 'NC';
    },
    v = (s: string) => {
      const x = parseVal(s);
      return isFinite(x) ? String(+x.toPrecision(6)) : s;
    },
    ln: string[] = [
      `* ${circuitStore.name} circuit, from FurForm`,
      '* Tube lines call Koren-style subcircuits by type name: include your tube model library.',
    ];
  for (const part of circuit.parts) {
    const e = (k: string) => nn({ part: part.id, pin: k }),
      r = part.ref + (part.unit && twin(part) ? part.unit : '');
    if (part.kind === 'res') ln.push(`R${r} ${e('a')} ${e('b')} ${v(part.value)}`);
    else if (part.kind === 'pot') {
      const t = parseVal(part.value);
      ln.push(
        `R${r}A ${e('a')} ${e('w')} ${+(t / 2).toPrecision(6)}`,
        `R${r}B ${e('w')} ${e('b')} ${+(t / 2).toPrecision(6)}`,
      );
    } else if (part.kind === 'cap') ln.push(`C${r} ${e('a')} ${e('b')} ${v(part.value)}`);
    else if (part.kind === 'ecap') ln.push(`C${r} ${e('+')} ${e('−')} ${v(part.value)}`);
    else if (part.kind === 'ind') ln.push(`L${r} ${e('a')} ${e('b')} ${v(part.value)}`);
    else if (part.kind === 'diode' || part.kind === 'led')
      ln.push(`D${r} ${e('a')} ${e('k')} ${part.kind === 'led' ? 'LED' : part.value.replace(/\W/g, '')}`);
    else if (part.kind === 'triode') ln.push(`X${r} ${e('a')} ${e('g')} ${e('k')} ${part.value.replace(/\W/g, '')}`);
    else if (part.kind === 'pentode')
      ln.push(`X${r} ${e('a')} ${e('g2')} ${e('g1')} ${e('k')} ${part.value.replace(/\W/g, '')}`);
    else if (part.kind === 'tdiode') ln.push(`X${r} ${e('a')} ${e('k')} ${part.value.replace(/\W/g, '')}`);
    else if (part.kind === 'dc') ln.push(`V${r} ${e('+')} ${e('−')} DC ${v(part.value)}`);
    else if (part.kind === 'sig') {
      const match = part.value.match(/([\d.]+)\s*(m?)V.*?([\d.]+)\s*(k?)Hz/i),
        a = match ? parseFloat(match[1]) * (match[2] ? 1e-3 : 1) : 0.1,
        f = match ? parseFloat(match[3]) * (match[4] ? 1e3 : 1) : 1000;
      ln.push(`V${r} ${e('+')} ${e('−')} SIN(0 ${a} ${f}) AC ${a}`);
    } else if (part.kind === 'spk') ln.push(`R${r} ${e('+')} ${e('−')} ${parseFloat(part.value) || 8}`);
    else if (part.kind === 'xfmr')
      ln.push(
        `* ${r} ${part.value}: primary ${e('p1')}-${e('p2')}, secondary ${e('s1')}-${e('s2')} (add coupled inductors to simulate)`,
      );
    else if (part.kind !== 'gnd')
      ln.push(`* ${r} ${KIND[part.kind].name} ${part.value}: ${Object.keys(KIND[part.kind].pins).map(e).join(' ')}`);
  }
  ln.push('.end');
  return ln.join('\n');
}
export function netlist() {
  editor.showNet = true;
  editor.sel = null;
  if (editor.view === '3d') setView('both');
  else refresh();
}
/** Voltages, flags, probe clips and the tracing picture, drawn over and under the schematic. */

export function paintOps() {
  if (!editor.root) return;
  const circuit = currentCircuit(),
    u = circuit.under;
  $('.under').innerHTML =
    u && !editor.underHidden
      ? `<image href="${u.src}" x="${u.x * GRID_PX}" y="${u.y * GRID_PX}" width="${u.w * GRID_PX}" height="${u.h * GRID_PX}" opacity="${u.op}" preserveAspectRatio="none"${editor.movingUnder ? ' class="moving"' : ''}/>`
      : '';
  let h = '';
  const n = nets(circuit),
    names = netNames(circuit);
  if (editor.volts && editor.opNow) {
    const seen = new Set<string>();
    for (const wire of circuit.wires) {
      const r = n.get(`${wire.a.part}.${wire.a.pin}`) ?? '';
      if (seen.has(r) || names.of(wire.a) === 'GND') continue;
      const v = editor.opNow.check.volts.get(r);
      if (!v) continue;
      seen.add(r);
      const part = circuit.parts.find(part => part.id === wire.a.part);
      if (!part) continue;
      const [x, y] = pinAt(part, wire.a.pin),
        txt = v.replace(/, ([\d.]+) V ripple/, ' ~$1');
      h += `<g class="vt" transform="translate(${x * GRID_PX + 4} ${y * GRID_PX - 5})"><rect x="-1.5" y="-8.5" width="${txt.length * 5.4 + 3}" height="11" rx="2"/><text>${esc(txt)}</text></g>`;
    }
  }
  if (editor.opNow && (editor.volts || editor.wb))
    for (const f of editor.opNow.check.flags)
      if (f.part && f.level !== 'info') {
        const part = circuit.parts.find(part => part.id === f.part);
        if (!part) continue;
        const [x0, y0, x1, y1] = box(part.kind),
          a = rot([x0, y0], part.r),
          b = rot([x1, y1], part.r);
        h += `<rect class="flag ${f.level}" x="${(part.x + Math.min(a[0], b[0]) - 0.7) * GRID_PX}" y="${(part.y + Math.min(a[1], b[1]) - 0.7) * GRID_PX}" width="${(Math.abs(b[0] - a[0]) + 1.4) * GRID_PX}" height="${(Math.abs(b[1] - a[1]) + 1.4) * GRID_PX}" rx="6"><title>${esc(f.text)}</title></rect>`;
      }
  for (const ch of ['ch1', 'ch2'] as Ch[]) {
    const end = circuit.bench?.[ch],
      part = end && circuit.parts.find(part => part.id === end.part);
    if (!end || !part || !(end.pin in (KIND[part.kind]?.pins ?? {}))) continue;
    const [x, y] = pinAt(part, end.pin);
    h += `<g class="clip" transform="translate(${x * GRID_PX} ${y * GRID_PX})"><path d="M0 0l7 -9h9v-7h-9" fill="none" stroke="${PROBE_COLOR[ch]}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle r="3.4" fill="none" stroke="${PROBE_COLOR[ch]}" stroke-width="2"/><text x="11" y="-18" fill="${PROBE_COLOR[ch]}">${ch === 'ch1' ? '1' : '2'}</text></g>`;
  }
  $('.ops').innerHTML = h;
  editor.wb?.refresh();
}
export function opInsp(part: CPart | undefined): string {
  const circuit = currentCircuit();
  let h = '';
  if (part && /^(pot|vcap)$/.test(part.kind))
    h += `<label class="knob"><span>${part.kind === 'pot' ? 'Knob' : 'Tuning'}</span><input type="range" min="0" max="100" value="${Math.round((part.knob ?? 0.5) * 100)}" data-knob2><b>${Math.round((part.knob ?? 0.5) * 100)}%</b></label>`;
  if (part?.contacts) {
    const t = part.contacts,
      at = Math.round((part.knob ?? 0) * (t.positions.length - 1));
    h += `<label><span>Position</span><select data-pos>${t.positions
      .map((p, i) => `<option value="${i}"${i === at ? ' selected' : ''}>${esc(p)}</option>`)
      .join('')}</select></label><p class="note">Which pins each position joins comes from ${esc(t.from)}.${
      t.label && !/data ?sheet|measured/i.test(t.label) ? ' Not from a chosen switch: check it when the switch is picked.' : ''
    }</p>`;
  }
  if (part && (part.sym || part.sections || MYK[part.kind]?.imported)) {
    const my = MYK[part.kind],
      pins = Object.keys(KIND[part.kind]?.pins ?? {});
    h += `<h4>From the design</h4>${part.sym ? `<p class="note">Symbol ${esc(part.sym)}.</p>` : ''}${
      my?.imported === 'nomodel'
        ? `<p class="bad">No model yet. It keeps all ${pins.length} of its pins on the sheet, and the simulator leaves it out and says so in every result.</p>`
        : my?.imported === 'point'
          ? '<p class="note">A place to connect: nothing in it to simulate.</p>'
          : ''
    }${
      part.sections
        ? `<p>${part.sections.units.length} sections: ${part.sections.units
            .map(u => `${esc(u.name)} (${Object.entries(u.pins)
              .map(([k, n]) => `${esc(k)} ${esc(n)}`)
              .join(', ')})`)
            .join('; ')}${
            Object.keys(part.sections.shared).length
              ? `. Shared: ${Object.entries(part.sections.shared)
                  .map(([k, n]) => `${esc(k)} pin ${esc(n)}`)
                  .join(', ')}`
              : ''
          }. From ${esc(part.sections.from)}.</p>`
        : ''
    }${
      my?.labels || part.pinNo
        ? `<p class="note">Pins: ${pins
            .map(k => `${esc(part.pinNo?.[k] ?? k)}${my?.labels?.[k] ? ` ${esc(my.labels[k])}` : part.pinNo ? ` (${esc(k)})` : ''}`)
            .join(', ')}</p>`
        : ''
    }`;
  }
  if (part && /^(sw|hgsw)$/.test(part.kind)) {
    const on = (part.knob ?? (part.kind === 'sw' ? 1 : 0)) >= 0.5;
    h += `<div class="row"><button class="tb${on ? ' on' : ''}" data-knob aria-pressed="${on}">${part.kind === 'sw' ? (on ? 'Closed: click to open' : 'Open: click to close') : on ? 'Tipped: contacts closed' : 'Level: contacts open'}</button></div>`;
  }
  if (!editor.opNow || !(editor.volts || editor.wb))
    return (
      h +
      (part
        ? ''
        : `<p class="note">Turn on <b>Voltages</b> to simulate the operating point and check every part against its rating.</p>`)
    );
  if (part) {
    const l = editor.opNow.check.lines.get(part.id),
      fl = editor.opNow.check.flags.filter(f => f.part === part.id);
    return (
      h +
      (l?.length || fl.length
        ? `<h4>Operating point</h4>${l?.length ? `<ul class="opl">${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${fl.length ? `<ul class="warn">${fl.map(f => `<li class="${f.level}">${esc(f.text)}</li>`).join('')}</ul>` : ''}`
        : '')
    );
  }
  const f = editor.opNow.check.flags,
    ht = editor.opNow.check.heat;
  void circuit;
  return (
    h +
    `${
      ht && ht.rows.length
        ? `<h4>Heaters</h4><p>${Object.entries(ht.byV)
            .map(([v, a]) => `${a.toFixed(2)} A at ${v} V`)
            .join(
              ', ',
            )}${ht.winding ? ` from a ${ht.winding.a} A winding` : ''}.${ht.missing.length ? ` No heater data for ${esc(ht.missing.join(', '))}.` : ''}</p>`
        : ''
    }<h4>Operating point</h4>${
      f.length
        ? `<ul class="warn">${f
            .slice(0, 12)
            .map(
              x =>
                `<li class="${x.level}">${x.part ? `<button class="lnk" data-go="${x.part}">${esc(x.text)}</button>` : esc(x.text)}</li>`,
            )
            .join('')}</ul>`
        : '<p class="good">Every part is within its rating.</p>'
    }`
  );
}
