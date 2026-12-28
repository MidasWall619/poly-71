// Tube tester: compare readings from a real tester or curve tracer with the tube's curve model, and match sets of tubes.
import { runner, type Run } from '../shared/tubemodel';
import { esc } from './schem';
import { cdlg } from './cdialog';
import { toast } from './tools';

type Tube = import('./tubelab').Tube;
const norm = (s: string) => s.toUpperCase().replace(/[\s\-/.]/g, '');
const form = { type: '12AX7', va: 250, vg: -2, vs: 250, ia: '', gm: '', match: '', csv: '' };
const plateCurrent = (r: Run, va: number, vg: number, vs: number) => {
  const v = r.roles.map(x => (x === 'A' ? va : x === 'G1' ? vg : x === 'G2' ? vs : 0));
  try {
    const I = r.at(v);
    return Math.max(0, I[r.roles.indexOf('A')] || 0);
  } catch {
    return 0;
  }
};

/** Opens the tube tester, for type start if given. */
export async function tubeTester(start?: string) {
  if (start) form.type = start;
  const { catalogue } = await import('./tubelab'),
    { tubes } = await catalogue(),
    withModel = tubes.filter(tube => tube.models.length && /^(T|TT|P|BT|TP|DT|DDT|DDP)$/.test(tube.kind));
  const dialog = cdlg(
    'Tube tester',
    'tester',
    `<div class="opts"><label><span>Tube</span><input data-t="type" list="tt-list" spellcheck="false"></label><datalist id="tt-list">${withModel.map(tube => `<option value="${esc(tube.n)}">`).join('')}</datalist><p class="note tinfo"></p></div>
    <div class="tabs" role="tablist"><button role="tab" data-tab="one" class="on">One reading</button><button role="tab" data-tab="trace">Curve tracer</button><button role="tab" data-tab="match">Matching</button></div>
    <section data-p="one"><div class="opts"><label><span>Plate</span><input data-t="va" type="number"><i>V</i></label><label><span>Grid</span><input data-t="vg" type="number" step="0.1"><i>V</i></label><label class="scr"><span>Screen</span><input data-t="vs" type="number"><i>V</i></label><label><span>Plate current read</span><input data-t="ia" type="number" step="0.01" placeholder="mA"><i>mA</i></label><label><span>Transconductance read</span><input data-t="gm" type="number" step="0.01" placeholder="optional"><i>mA/V</i></label></div><div class="out one"></div></section>
    <section data-p="trace" hidden><p class="note">Paste readings from a curve tracer: one row each of plate volts, grid volts and plate milliamps (a screen voltage column after that is used for pentodes). Commas, tabs or spaces all work; header lines are skipped.</p><textarea data-t="csv" rows="7" spellcheck="false" placeholder="250, -2, 1.1&#10;200, -2, 0.62&#10;150, -1, 0.9"></textarea><div class="row"><button class="tb" data-load>Load a file</button></div><div class="out trace"></div></section>
    <section data-p="match" hidden><p class="note">Test each tube at the same settings as “One reading”, then list each one's plate current, one per line, with a name if you like: “A 1.21”.</p><textarea data-t="match" rows="6" spellcheck="false" placeholder="A 1.21&#10;B 1.18&#10;C 1.34&#10;D 1.20"></textarea><div class="out match"></div></section>`,
  );
  const find = (): Tube | undefined =>
    withModel.find(tube => norm(tube.n) === norm(form.type) || tube.aka.some(a => norm(a) === norm(form.type)));
  const sync = () => {
    for (const i of dialog.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-t]'))
      if (document.activeElement !== i) i.value = String((form as any)[i.dataset.t!]);
  };
  let run: Run | null = null,
    pen = false;
  const pick = (reset: boolean) => {
    const tube = find();
    run = tube ? runner(tube.models.find(m => !/_OLD$/.test(m.name)) ?? tube.models[0]) : null;
    pen = !!run?.roles.includes('G2');
    (dialog.querySelector('.scr') as HTMLElement).hidden = !pen;
    dialog.querySelector('.tinfo')!.textContent = tube
      ? `${tube.n}: ${tube.va ? `${tube.va} V plate maximum, ` : ''}${tube.pa ? `${tube.pa} W plate` : ''}${tube.mu ? `, μ ${tube.mu}` : ''}${tube.gm ? `, gm ${tube.gm} mA/V` : ''}. Model: ${run ? ((tube.models[0] as any).lib ?? 'measured curves') : 'none'}.`
      : 'Pick a tube that has a curve model (start typing a type number).';
    if (tube && run && reset) {
      const va = Math.round(Math.min(250, (parseFloat(tube.va) || 300) * 0.8) / 10) * 10,
        pa = parseFloat(tube.pa) || 1,
        want = Math.min((0.65 * pa) / va, 0.08);
      let lo = -150,
        hi = 0;
      for (let k = 0; k < 40; k++) {
        const m = (lo + hi) / 2;
        if (plateCurrent(run, va, m, pen ? va : 0) > want) hi = m;
        else lo = m;
      }
      form.va = va;
      form.vs = pen ? va : 0;
      form.vg = Math.round(lo * 10) / 10;
    }
    sync();
    one();
    trace();
    match();
  };
  const one = () => {
    const o = dialog.querySelector('.out.one')!;
    if (!run) {
      o.innerHTML = '';
      return;
    }
    const i0 = plateCurrent(run, form.va, form.vg, form.vs),
      g0 =
        (plateCurrent(run, form.va, form.vg + 0.05, form.vs) - plateCurrent(run, form.va, form.vg - 0.05, form.vs)) /
        0.1,
      mi = parseFloat(form.ia) / 1000,
      mg = parseFloat(form.gm) / 1000;
    const pct = isFinite(mg) && mg > 0 && g0 > 0 ? mg / g0 : isFinite(mi) && mi > 0 && i0 > 0 ? mi / i0 : NaN,
      by = isFinite(mg) && mg > 0 ? 'transconductance' : 'plate current';
    const [cls, verdict] = !isFinite(pct)
      ? ['', 'Enter what your tester read.']
      : pct >= 0.85 && pct <= 1.3
        ? ['good', 'Strong: reads like a new tube.']
        : pct > 1.3
          ? ['warn', 'Reads well above a new tube. Check the settings, or the tube may be a different type or gassy.']
          : pct >= 0.7
            ? ['good', 'Good: plenty of life left.']
            : pct >= 0.55
              ? ['warn', 'Weak: usable where it is not working hard, such as a phase inverter or a low-gain stage.']
              : ['bad', 'Replace: it has lost much of its emission.'];
    o.innerHTML = `<table class="read"><tr><th>New tube, from the model</th><td>${(i0 * 1000).toFixed(2)} mA</td><td>${(g0 * 1000).toFixed(2)} mA/V</td></tr>${isFinite(mi) ? `<tr><th>Your reading</th><td>${(mi * 1000).toFixed(2)} mA</td><td>${isFinite(mg) ? (mg * 1000).toFixed(2) + ' mA/V' : '—'}</td></tr>` : ''}</table>${isFinite(pct) ? `<p class="big ${cls}">${Math.round(pct * 100)}% of new, by ${by}</p>` : ''}<p class="${cls}">${verdict}</p><p class="note">A new tube can read 20% either side of the model and still be normal; testers of the era called 60 to 70% of new the end of useful life.</p>`;
  };
  const trace = () => {
    const o = dialog.querySelector('.out.trace')!;
    const rows = form.csv
      .split(/\r?\n/)
      .map(l =>
        l
          .trim()
          .split(/[\s,;]+/)
          .map(Number),
      )
      .filter(r => r.length >= 3 && r.slice(0, 3).every(isFinite));
    if (!run || !rows.length) {
      o.innerHTML = rows.length ? '' : '';
      return;
    }
    const ratio: number[] = [];
    let se = 0;
    for (const r of rows) {
      const m = plateCurrent(run, r[0], r[1], pen ? (r[3] ?? form.vs) : 0) * 1000;
      if (m > 0.05) ratio.push(r[2] / m);
      se += (r[2] - m) ** 2;
    }
    ratio.sort((a, b) => a - b);
    const med = ratio.length ? ratio[ratio.length >> 1] : NaN,
      rms = Math.sqrt(se / rows.length);
    const vgs = [...new Set(rows.map(r => r[1]))].sort((a, b) => b - a),
      vmax = Math.max(...rows.map(r => r[0])) * 1.1,
      imax =
        Math.max(...rows.map(r => r[2]), ...vgs.map(g => plateCurrent(run!, vmax, g, pen ? form.vs : 0) * 1000)) * 1.1,
      W = 560,
      H = 300,
      X = (v: number) => 46 + (v / vmax) * (W - 60),
      Y = (i: number) => H - 30 - (i / imax) * (H - 46),
      cols = ['#3d7bd9', '#e67e22', '#2e9e4a', '#9b59d0', '#c0392b', '#1abc9c', '#e84393', '#7f8c8d'];
    let svg = `<svg viewBox="0 0 ${W} ${H}" class="plot" role="img" aria-label="Measured readings against the model curves"><path d="M46 ${H - 30}H${W - 14}M46 ${H - 30}V14" class="ax"/>`;
    for (let k = 0; k <= 4; k++)
      svg += `<text x="${X((vmax * k) / 4)}" y="${H - 14}" text-anchor="middle">${Math.round((vmax * k) / 4)} V</text><text x="40" y="${Y((imax * k) / 4) + 4}" text-anchor="end">${((imax * k) / 4).toFixed(imax < 4 ? 1 : 0)}</text>`;
    vgs.forEach((g, j) => {
      const c = cols[j % cols.length];
      let p = '';
      for (let k = 0; k <= 60; k++) {
        const v = (vmax * k) / 60;
        p += `${k ? 'L' : 'M'}${X(v).toFixed(1)} ${Y(plateCurrent(run!, v, g, pen ? form.vs : 0) * 1000).toFixed(1)}`;
      }
      svg += `<path d="${p}" stroke="${c}" class="mc"/>`;
      for (const r of rows.filter(r => r[1] === g))
        svg += `<circle cx="${X(r[0])}" cy="${Y(r[2])}" r="3.4" fill="${c}"/>`;
      svg += `<text x="${W - 16}" y="${20 + j * 14}" text-anchor="end" style="fill:${c}">grid ${g} V</text>`;
    });
    svg += `<text x="50" y="22">mA</text></svg>`;
    o.innerHTML = `${svg}<p class="big">${isFinite(med) ? `${Math.round(med * 100)}% of the model's current, typically` : ''}</p><p class="note">Lines are the model; dots are your readings. ${rows.length} readings, ${rms.toFixed(2)} mA rms from the model.${isFinite(med) && med < 0.7 ? ' The tube is well down on emission.' : isFinite(med) && med > 1.3 ? ' Readings run high: check the grid voltages and the tube type.' : ''}</p>`;
  };
  const match = () => {
    const o = dialog.querySelector('.out.match')!;
    const l = form.match
      .split(/\r?\n/)
      .map((s, i) => {
        const match = /^\s*(.*?)[\s,:]*(-?\d+(?:\.\d+)?)\s*(?:mA)?\s*$/.exec(s);
        return match ? { n: match[1] || `Tube ${i + 1}`, v: parseFloat(match[2]) } : null;
      })
      .filter(Boolean) as { n: string; v: number }[];
    if (l.length < 2) {
      o.innerHTML = '';
      return;
    }
    const pairs: [number, number, number][] = [];
    for (let i = 0; i < l.length; i++)
      for (let j = i + 1; j < l.length; j++) pairs.push([i, j, Math.abs(l[i].v - l[j].v) / ((l[i].v + l[j].v) / 2)]);
    pairs.sort((a, b) => a[2] - b[2]);
    const used = new Set<number>(),
      best: typeof pairs = [];
    for (const p of pairs)
      if (!used.has(p[0]) && !used.has(p[1])) {
        best.push(p);
        used.add(p[0]);
        used.add(p[1]);
      }
    o.innerHTML = `<table class="read"><thead><tr><th>Pair</th><th>Readings</th><th>Difference</th><th></th></tr></thead><tbody>${best.map(([a, b, q]) => `<tr><td>${esc(l[a].n)} + ${esc(l[b].n)}</td><td>${l[a].v} and ${l[b].v} mA</td><td>${(q * 100).toFixed(1)}%</td><td class="${q <= 0.05 ? 'good' : q <= 0.1 ? 'warn' : 'bad'}">${q <= 0.05 ? 'Matched' : q <= 0.1 ? 'Close enough for most amps' : 'Not a match'}</td></tr>`).join('')}</tbody></table><p class="note">Push-pull pairs are usually matched within 5% of plate current at the same bias.</p>`;
  };
  dialog.addEventListener('input', e => {
    const input = e.target as HTMLInputElement;
    const k = input.dataset.t;
    if (!k) return;
    (form as any)[k] = /^(va|vg|vs)$/.test(k) ? parseFloat(input.value) || 0 : input.value;
    if (k === 'type') {
      if (find()) pick(true);
      else pick(false);
    } else {
      one();
      trace();
      match();
    }
  });
  dialog.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.tab) {
      dialog.querySelectorAll<HTMLElement>('[data-tab]').forEach(x => x.classList.toggle('on', x === b));
      dialog.querySelectorAll<HTMLElement>('section[data-p]').forEach(s => (s.hidden = s.dataset.p !== b.dataset.tab));
    } else if (b.dataset.load !== undefined) {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.csv,.txt,.dat,text/*';
      input.onchange = async () => {
        const f = input.files?.[0];
        if (!f) return;
        form.csv = await f.text();
        sync();
        trace();
        toast(`Read ${f.name}.`);
      };
      input.click();
    }
  });
  pick(true);
}
