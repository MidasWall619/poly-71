// Troubleshooting: symptom flowcharts to walk through, where faults usually hide in this circuit, and a fault simulator
// that breaks a part on purpose so you can see what that fault looks like on a meter, and hear it.
import { KIND, nets, type Circuit, type CPart, type Fault } from '../shared/circuit';
import { fmtV, type Check } from '../shared/opcheck';
import type { OpResult } from '../shared/sim/types';
import { simOp, simOps } from './simclient';
import { esc, pinName } from './schem';
import { sockPin, twin } from './circuit3d/catalog';
import { cdlg } from './cdialog';
import { hear } from './workbench';

// ---------- flowcharts: each check in order; Yes means you found it ----------
interface Step {
  q: string;
  yes: string;
  how?: string;
}
interface Chart {
  id: string;
  name: string;
  start: string;
  steps: Step[];
  end: string;
}
/** Symptom flowcharts for troubleshooting. */
export const CHARTS: Chart[] = [
  {
    id: 'dead',
    name: 'Nothing at all: no lights, no glow, no hum',
    start: 'Unplug it first. Every check here starts with the power off.',
    end: 'Still dead with all of these fine: follow the mains wiring point to point from the plug to the transformer primary with an ohmmeter.',
    steps: [
      {
        q: 'Is the fuse blown?',
        yes: "Something drew too much current. Don't fit a bigger fuse. Work through “The fuse blows” before fitting a new one of the same rating.",
        how: 'Pull it and measure it: near 0 Ω is good, open is blown. A blackened glass means a hard short.',
      },
      {
        q: 'Does the cord or power switch read open?',
        yes: 'Replace the cord or switch. Old rubber cords crack inside the plug.',
        how: 'Ohms across the plug pins with the switch on should read the transformer primary, a few ohms.',
      },
      {
        q: 'Is the transformer primary open?',
        yes: 'The power transformer has failed. Check why (shorted rectifier or filter cap) before fitting a new one.',
        how: 'Ohms across the primary leads: a few ohms is normal, open is failed.',
      },
      {
        q: 'Is there a thermal fuse or interlock open?',
        yes: 'Many radios and TVs had a back-cover interlock or a fusible resistor. Restore it.',
      },
    ],
  },
  {
    id: 'nosound',
    name: 'Lights and heaters on, but no sound',
    start: 'Let it warm up a minute. Turn the volume up a little with nothing plugged in.',
    end: 'Voltages all normal and the speaker fine: trace the signal. Clip the scope or a probe at the input, then move forward stage by stage until it disappears. The fault is just before that point.',
    steps: [
      {
        q: 'Is B+ missing or very low at the first filter capacitor?',
        yes: 'Check the rectifier (tube or diodes), then the dropping resistors and any filter capacitor shorted to ground (it will be warm).',
        how: 'Meter on DC volts, black lead to chassis. Compare with “Voltages to expect” on the build sheet.',
      },
      {
        q: 'Does a plate read full B+, with no drop across its plate resistor?',
        yes: 'That tube passes no current: an open cathode resistor, a dead tube, an unlit heater or a broken socket contact.',
        how: 'Measure both ends of each plate resistor. No difference means no current.',
      },
      {
        q: 'Does a plate read near zero?',
        yes: 'Its plate load resistor or the output transformer primary is open, or the plate is shorted to ground.',
        how: 'Power off, then ohms across the plate resistor or the transformer primary.',
      },
      {
        q: 'Is the speaker or output transformer secondary open?',
        yes: 'Replace it. Never run a tube amp with no speaker connected: the output transformer can arc over.',
        how: 'An 8 Ω speaker reads 5 to 7 Ω on an ohmmeter.',
      },
      {
        q: 'Is an input jack, a switching contact or the volume pot open?',
        yes: 'Clean or replace it. Jacks with switching contacts often short the input to ground when dirty.',
      },
    ],
  },
  {
    id: 'hum',
    name: 'Hum or buzz',
    start: 'Turn the volume all the way down, then up, and listen to whether the hum changes.',
    end: 'Still humming: try a different tube in each socket, check the heater wiring is twisted and dressed against the chassis, and check that the input jack grounds to the same point as the first stage.',
    steps: [
      {
        q: 'Is it there with the volume at zero, and steady?',
        yes: 'Filter capacitors. Dried electrolytics are the most common fault in any old set. Replace the main filter caps.',
        how: 'Scope or AC volts on B+: more than a few volts of ripple at the first filter cap means it has dried out.',
      },
      {
        q: 'Is it at the mains frequency (a low 50 or 60 Hz hum, not a buzzier 100 or 120 Hz)?',
        yes: 'Half the rectifier is open, or heater-to-cathode leakage in a tube, or a heater winding with no ground reference.',
        how: 'A full-wave supply ripples at twice the mains frequency; mains-frequency ripple means one half is missing.',
      },
      {
        q: 'Does it rise with the volume control?',
        yes: 'Hum is getting into an early stage: an open grid resistor, a ground loop, or grid wiring running beside the heater wires.',
      },
      { q: 'Does swapping one tube change it?', yes: 'That tube has heater-to-cathode leakage. Replace it.' },
    ],
  },
  {
    id: 'dist',
    name: 'Distorted or fuzzy',
    start: 'Play a clean tone at moderate volume. Compare each tube’s cathode voltage with the expected value.',
    end: 'Voltages right and tubes good: check the speaker cone for rubbing, and look for a loose output transformer lamination.',
    steps: [
      {
        q: "Is a tube's cathode voltage far from expected?",
        yes: 'The bias is off: the cathode resistor has drifted, or its bypass capacitor is open or shorted.',
      },
      {
        q: 'Is there positive DC on a grid that should be near 0 V?',
        yes: 'The coupling capacitor feeding that grid is leaky. Replace it with a film cap. Leaky coupling caps are a classic cause of distortion and red-plating.',
        how: 'DC volts on the grid. More than half a volt positive is a leak.',
      },
      {
        q: 'Has a plate resistor drifted high?',
        yes: 'Old carbon-composition resistors drift up with age, 20% or more. Replace with metal film or carbon film.',
        how: 'Power off, lift one end, measure.',
      },
      { q: 'Does an output tube test weak?', yes: 'Replace the output tubes, as a matched pair in push-pull.' },
    ],
  },
  {
    id: 'fuse',
    name: 'The fuse blows',
    start: 'Fit a fuse of the correct rating only. Use a dim-bulb tester or variac from here on.',
    end: 'Blows only on loud peaks: the fuse may be the wrong rating or a fast-blow where a slow-blow belongs.',
    steps: [
      {
        q: 'Does it blow at once, even with all the tubes out?',
        yes: 'A short in the power supply: a shorted rectifier diode, a shorted filter capacitor, or the power transformer itself.',
        how: 'Ohms from B+ to ground with power off: near zero confirms it.',
      },
      {
        q: 'Does it blow only once the tubes warm up?',
        yes: 'An output tube is drawing too much: missing bias, a shorted tube, or a shorted output transformer.',
      },
      { q: 'Does a tube plate glow red before it blows?', yes: 'Follow “A tube glows red”.' },
    ],
  },
  {
    id: 'red',
    name: 'A tube glows red (red-plating)',
    start: 'Switch off at once. Red plates mean the tube is dissipating far more than its rating.',
    end: 'Still red with good parts: the tube may have an internal short. Try another one.',
    steps: [
      {
        q: 'Is its cathode resistor shorted, or its bypass capacitor shorted?',
        yes: 'No bias: replace the shorted part.',
      },
      {
        q: 'Is its grid positive, or near 0 V in a fixed-bias amp?',
        yes: 'A leaky coupling cap, or a failed bias supply. Check the bias supply’s filter cap and diode.',
      },
      {
        q: 'Is its screen resistor open or missing, or the output transformer primary open on one side?',
        yes: 'With the plate open, the screen takes all the current and melts. Replace the screen resistor and check the transformer.',
      },
    ],
  },
  {
    id: 'noise',
    name: 'Crackles, pops or hiss',
    start: 'Listen with no signal in, then tap each tube gently with a pencil.',
    end: 'Hiss alone that is no worse than before is just the circuit: first-stage tubes and plate resistors set it.',
    steps: [
      {
        q: 'Does tapping one tube make it ring or crackle?',
        yes: 'That tube is microphonic. Replace it, or swap it into a later stage where it matters less.',
      },
      {
        q: 'Is it scratchy only when a knob turns?',
        yes: 'Dirty pot. Clean it with contact cleaner and work it end to end.',
      },
      {
        q: 'Does it crackle on its own, worse when warm?',
        yes: 'Noisy carbon-composition plate resistors, a cold solder joint, or a leaky coupling cap. Wiggle parts with an insulated stick while listening.',
      },
      {
        q: 'Are there loud pops or flashes?',
        yes: 'Arcing: a cracked tube socket, a damp chassis, or a failing capacitor. Find it in a dark room.',
      },
    ],
  },
  {
    id: 'weak',
    name: 'Works, but quiet or weak',
    start:
      'Compare the voltages with the expected ones. Weak sound usually shows up as low B+ or a stage with the wrong cathode voltage.',
    end: 'Everything in range: check the speaker impedance matches the output transformer tap.',
    steps: [
      {
        q: 'Is B+ low everywhere?',
        yes: 'A tired tube rectifier, a high-resistance selenium rectifier, or low mains voltage.',
      },
      {
        q: 'Is one stage’s cathode bypass capacitor dried out?',
        yes: 'That stage loses much of its gain. Replace the bypass electrolytic.',
      },
      { q: 'Does an output or preamp tube test weak?', yes: 'Replace it.' },
      { q: 'Has a cathode resistor drifted high?', yes: 'The stage runs cold and loses gain. Replace the resistor.' },
    ],
  },
];
/** A flowchart as SVG with step at highlighted. */
export function chartSvg(chart: Chart, at: number) {
  const W = 640,
    bw = 290,
    bh = 50,
    gx = 14,
    fx = 350,
    fw = 282,
    dy = 74;
  let y = 16,
    h = '';
  const wrap = (s: string, n: number) => {
    const out: string[] = [];
    let line = '';
    for (const w of s.split(' ')) {
      if ((line + ' ' + w).trim().length > n) {
        out.push(line);
        line = w;
      } else line = (line + ' ' + w).trim();
    }
    if (line) out.push(line);
    return out;
  };
  const tx = (x: number, y0: number, s: string, n: number, cls = '', max = 4) =>
    wrap(s, n)
      .slice(0, max)
      .map((l, i, a) => `<text x="${x}" y="${y0 + (i - (a.length - 1) / 2) * 13 + 4}" class="${cls}">${esc(l)}</text>`)
      .join('');
  h += `<rect x="${gx}" y="${y}" width="${bw}" height="${bh}" rx="23" class="st"/>${tx(gx + bw / 2, y + bh / 2, chart.start, 46)}`;
  y += bh;
  chart.steps.forEach((s, i) => {
    h += `<path d="M${gx + bw / 2} ${y}V${y + 22}" class="ar"/>`;
    y += 24;
    const cy = y + bh / 2,
      cur = i === at;
    h += `<path d="M${gx + bw / 2} ${y}L${gx + bw} ${cy}L${gx + bw / 2} ${y + bh}L${gx} ${cy}Z" class="dq${cur ? ' cur' : ''}"/>${tx(gx + bw / 2, cy, s.q, 34, 'q')}<path d="M${gx + bw} ${cy}H${fx}" class="ar"/><text x="${gx + bw + 6}" y="${cy - 6}" class="yn">Yes</text>`;
    const fl = Math.min(5, wrap(s.yes, 44).length),
      fh = fl * 13 + 14;
    h += `<rect x="${fx}" y="${cy - fh / 2}" width="${fw}" height="${fh}" rx="6" class="fx${cur ? ' cur' : ''}"/>${tx(fx + fw / 2, cy, s.yes, 44, 'f', 5)}<text x="${gx + bw / 2 + 6}" y="${y + bh + 15}" class="yn">No</text>`;
    y += bh + dy - 46 - 24 + 20;
  });
  h += `<path d="M${gx + bw / 2} ${y}V${y + 22}" class="ar"/>`;
  y += 24;
  const el = Math.min(7, wrap(chart.end, 44).length),
    eh = el * 13 + 16;
  h += `<rect x="${gx}" y="${y}" width="${bw}" height="${eh}" rx="6" class="en"/>${tx(gx + bw / 2, y + eh / 2, chart.end, 44, '', 7)}`;
  y += eh + 8;
  return `<svg viewBox="0 0 ${W} ${y}" class="flow" role="img" aria-label="Flowchart: ${esc(chart.name)}"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>${h}</svg>`;
}

// ---------- where faults hide in this circuit ----------
interface Spot {
  p: CPart;
  score: number;
  why: string;
  check: string;
}
function spots(circuit: Circuit, op: OpResult | null, check: Check | null): Spot[] {
  const nm = nets(circuit),
    net = (part: CPart, k: string) => nm.get(`${part.id}.${k}`),
    touches = (part: CPart, kind: RegExp, pins: RegExp) =>
      Object.keys(KIND[part.kind]?.pins ?? {}).some(k =>
        circuit.parts.some(
          t =>
            t.id !== part.id &&
            kind.test(t.kind) &&
            Object.keys(KIND[t.kind].pins).some(tk => pins.test(tk) && net(t, tk) === net(part, k)),
        ),
      );
  const out: Spot[] = [],
    v = (part: CPart) => check?.lines.get(part.id)?.[0] ?? '';
  for (const p of circuit.parts) {
    const s = (score: number, why: string, chk: string) =>
      out.push({ p, score, why, check: chk + (v(p) ? ` Expected: ${v(p)}.` : '') });
    switch (p.kind) {
      case 'ecap':
      case 'canecap':
        if (touches(p, /^(triode|pentode)$/, /^k$/))
          s(
            7,
            'Cathode bypass electrolytic. When it dries out the stage loses gain; when it shorts the tube loses bias.',
            'Compare the cathode voltage with expected.',
          );
        else
          s(
            10,
            'Filter electrolytic. The single most common failure in old equipment: they dry out after 20 to 30 years and hum, or short and blow the fuse.',
            'Scope the ripple, or AC volts on this node.',
          );
        break;
      case 'cap':
        if (touches(p, /^(triode|pentode)$/, /^g1?$/) && touches(p, /^(triode|pentode)$/, /^a$/))
          s(
            8,
            'Coupling capacitor between stages. Old paper and wax caps leak DC onto the next grid, causing distortion and red-plated output tubes.',
            'DC volts on the grid side: it should be near 0 V.',
          );
        break;
      case 'tdiode':
      case 'selen':
        s(
          8,
          p.kind === 'selen'
            ? 'Selenium rectifier: these age, lose voltage and can fail with toxic fumes. Replace with a silicon diode and a series resistor.'
            : 'Tube rectifier: wears out and lets B+ sag.',
          'B+ at the first filter cap.',
        );
        break;
      case 'diode':
        if (
          circuit.parts.some(
            part => part.kind === 'ptx' && Object.keys(KIND.ptx.pins).some(k => net(part, k) === net(p, 'a')),
          )
        )
          s(
            6,
            'Power rectifier diode. Fails shorted (fuse blows) or open (hum at the mains frequency, low B+).',
            'Diode test: about 0.6 V one way, open the other.',
          );
        break;
      case 'pentode':
        s(
          9,
          'Output tube. Works hardest and wears first; can short and take a screen resistor or the fuse with it.',
          'Test it, or compare its cathode voltage with expected.',
        );
        break;
      case 'triode':
        s(5, 'Small-signal tube. Can turn noisy, microphonic or weak.', 'Tap test, swap test.');
        break;
      case 'res':
        if (touches(p, /^pentode$/, /^g2$/))
          s(8, 'Screen-grid resistor. Burns open when an output tube shorts.', 'Ohms, power off; look for scorching.');
        else if (touches(p, /^(triode|pentode)$/, /^a$/))
          s(
            6,
            'Plate load resistor. Carbon-composition ones drift high with age and get noisy.',
            'Lift one end and measure.',
          );
        else if (touches(p, /^(triode|pentode)$/, /^k$/))
          s(5, 'Cathode resistor. Sets the bias; can drift or burn open.', 'Volts across it.');
        break;
      case 'pot':
        s(5, 'Control pot. Gets scratchy and dirty.', 'Listen while turning it; clean it.');
        break;
      case 'jack':
        s(4, 'Jack. Contacts tarnish and switching contacts stick.', 'Wiggle a plug while listening.');
        break;
      case 'xfmr':
        s(3, 'Output transformer. Can open, especially if run with no speaker.', 'Ohms across primary and secondary.');
        break;
      case 'ptx':
        s(
          3,
          'Power transformer. Rarely fails on its own; usually something else shorted first.',
          'Primary and secondary ohms; check for heat.',
        );
        break;
      case 'lamp':
        s(4, 'Pilot lamp. Burns out; harmless, but a dark lamp can hide that the set is on.', 'Ohms across it.');
        break;
      case 'fuse':
        s(3, 'Fuse. A blown one is a symptom, not the cause.', 'Ohms across it.');
        break;
      case 'sw':
      case 'hgsw':
      case 'relay':
        s(3, 'Contacts oxidise and stop making.', 'Ohms across the closed contacts.');
        break;
    }
  }
  for (const f of check?.flags ?? [])
    if (f.part && f.level !== 'info') {
      const s = out.find(x => x.p.id === f.part);
      if (s) {
        s.score += f.level === 'bad' ? 20 : 8;
        s.why = `${f.text} ${s.why}`;
      }
    }
  void op;
  return out.sort((a, b) => b.score - a.score);
}
const FAULTS: Record<string, [Fault, string][]> = {
  res: [
    ['open', 'Burnt open'],
    ['drift', 'Drifted high (2.5×)'],
    ['short', 'Shorted'],
  ],
  ecap: [
    ['dry', 'Dried out (4% left)'],
    ['short', 'Shorted'],
    ['open', 'Open'],
    ['leaky', 'Leaky'],
  ],
  canecap: [
    ['dry', 'Dried out'],
    ['short', 'Shorted'],
    ['leaky', 'Leaky'],
  ],
  cap: [
    ['leaky', 'Leaky'],
    ['short', 'Shorted'],
    ['open', 'Open'],
  ],
  triode: [
    ['weak', 'Weak, 40% emission'],
    ['dead', 'Dead (heater open)'],
  ],
  pentode: [
    ['weak', 'Weak, 40% emission'],
    ['dead', 'Dead (heater open)'],
  ],
  tdiode: [
    ['weak', 'Worn out'],
    ['dead', 'Dead'],
  ],
  diode: [
    ['open', 'Open'],
    ['short', 'Shorted'],
  ],
  selen: [
    ['open', 'Open'],
    ['short', 'Shorted'],
  ],
  pot: [['open', 'Track open']],
  xfmr: [['open', 'Winding open']],
  ind: [['open', 'Open']],
  lamp: [['open', 'Burnt out']],
  jack: [['open', 'Dirty, no contact']],
  sw: [['open', "Contacts don't make"]],
  fuse: [['open', 'Blown']],
  spk: [['open', 'Voice coil open']],
};

/** Opens the troubleshooting window for a circuit. */
export async function troubleshoot(circuit: Circuit) {
  const dialog = cdlg(
    'Troubleshooting',
    'trouble',
    `<div class="tabs" role="tablist"><button role="tab" data-tab="flow" class="on">By symptom</button><button role="tab" data-tab="spots">Where to look</button><button role="tab" data-tab="read">From your readings</button><button role="tab" data-tab="break">Fault simulator</button></div>
    <section data-p="flow"><div class="flowpick"><label><span>What's wrong?</span><select data-chart>${CHARTS.map(chart => `<option value="${chart.id}">${esc(chart.name)}</option>`).join('')}</select></label><div class="walk"></div></div><div class="chart"></div></section>
    <section data-p="spots" hidden><p class="note">Ranked by how often each part fails in equipment like this, then by what the simulation flags. Expected readings come from the simulated operating point.</p><ol class="spots"><li>Working it out…</li></ol></section>
    <section data-p="read" hidden><p class="note">Measure DC volts to ground at as many of these points as you can, with no signal in, and type them in. FurForm tries every likely fault on every part and ranks the ones that best explain what you measured. Leave blank any you didn't measure.</p><div class="rd"><table class="read rin"><tbody><tr><td>Working it out…</td></tr></tbody></table><div class="res"></div></div><div class="row"><button class="tb pri" data-diag>Find the likely fault</button><button class="tb" data-fill>Fill in the expected values</button><button class="tb" data-clear>Clear</button></div><progress class="dp" max="1" value="0" hidden></progress></section>
    <section data-p="break" hidden><p class="note">Break one part on purpose and see what changes. Nothing here touches your circuit.</p><div class="opts"><label><span>Part</span><select data-bp></select></label><label><span>Fault</span><select data-bf></select></label><button class="tb pri" data-go>Simulate the fault</button><button class="tb" data-hear>Hear it</button></div><div class="diff"></div></section>`,
  );
  let chart = CHARTS[0],
    at = 0;
  const walk = () => {
    const s = chart.steps[at];
    dialog.querySelector('.walk')!.innerHTML =
      at < 0
        ? ''
        : at >= chart.steps.length
          ? `<p class="end"><b>Nothing found yet.</b> ${esc(chart.end)}</p><button class="tb" data-restart>Start again</button>`
          : `<p class="step">Check ${at + 1} of ${chart.steps.length}</p><p class="qq">${esc(s.q)}</p>${s.how ? `<p class="note">${esc(s.how)}</p>` : ''}<div class="row"><button class="tb pri" data-yes>Yes</button><button class="tb" data-no>No</button>${at ? '<button class="tb" data-back>Back</button>' : ''}</div><div class="found" hidden><p><b>Found it.</b> ${esc(s.yes)}</p><button class="tb" data-restart>Start again</button></div>`;
    dialog.querySelector('.chart')!.innerHTML = chartSvg(chart, at);
  };
  walk();
  let base: Awaited<ReturnType<typeof simOp>> = null;
  const ready = simOp(circuit)
    .then(r => {
      base = r;
      const ol = dialog.querySelector('.spots')!;
      const sp = spots(circuit, r?.op ?? null, r?.check ?? null);
      ol.innerHTML = sp.length
        ? sp
            .slice(0, 14)
            .map(
              s =>
                `<li><b>${esc(s.p.ref + (s.p.unit && twin(s.p) ? s.p.unit : ''))} ${esc(s.p.value)}</b><span>${esc(s.why)}</span><em>${esc(s.check)}</em></li>`,
            )
            .join('')
        : '<li>Add some parts first.</li>';
    })
    .catch(() => {
      dialog.querySelector('.spots')!.innerHTML =
        '<li>The simulation could not run, so there are no expected readings.</li>';
    });
  type Row = { key: string; part: string; pin: string; label: string };
  const rows: Row[] = [];
  for (const part of circuit.parts) {
    const r = part.ref + (part.unit && twin(part) ? part.unit : '');
    if (/^(triode|pentode|tdiode)$/.test(part.kind))
      for (const k of Object.keys(KIND[part.kind].pins))
        rows.push({
          key: `${part.id}.${k}`,
          part: part.id,
          pin: k,
          label: `${r} pin ${sockPin(part, k)}, ${pinName(part, k)}`,
        });
    else if (part.kind === 'ecap')
      rows.push({ key: `${part.id}.+`, part: part.id, pin: '+', label: `${part.ref} plus end` });
    else if (part.kind === 'canecap')
      for (const k of ['+1', '+2', '+3'])
        rows.push({ key: `${part.id}.${k}`, part: part.id, pin: k, label: `${part.ref} section ${k.slice(1)}` });
  }
  const val = (op: OpResult | null | undefined, r: Row) => op?.parts[r.part]?.q[`v:${r.pin}`]?.mean;
  void ready.then(() => {
    dialog.querySelector('.rin tbody')!.innerHTML = rows.length
      ? `<tr><th>Where</th><th>Expected</th><th>You read</th></tr>${rows
          .map(r => {
            const v = val(base?.op, r);
            return `<tr><td>${esc(r.label)}</td><td>${v === undefined ? '—' : fmtV(v)}</td><td><input type="number" step="0.1" data-rd="${r.key}" aria-label="Your reading at ${esc(r.label)}" inputmode="decimal"><i>V</i></td></tr>`;
          })
          .join('')}`
      : '<tr><td>Add tubes or electrolytics to measure.</td></tr>';
  });
  const diagnose = async () => {
    const got = rows
      .map(r => ({
        r,
        m: parseFloat(dialog.querySelector<HTMLInputElement>(`[data-rd="${CSS.escape(r.key)}"]`)?.value ?? ''),
      }))
      .filter(x => isFinite(x.m));
    const out = dialog.querySelector('.rd .res')!;
    if (got.length < 2) {
      out.innerHTML =
        '<p class="note">Enter at least two readings. More readings, especially plate and cathode voltages, give a surer answer.</p>';
      return;
    }
    const tries: { name: string; c: Circuit; part?: CPart }[] = [{ name: 'Nothing wrong', c: circuit }];
    for (const part of circuit.parts)
      for (const [f, n] of FAULTS[part.kind] ?? [])
        tries.push({
          name: `${part.ref}${part.unit && twin(part) ? part.unit : ''} ${part.value}: ${n.toLowerCase()}`,
          part: part,
          c: { ...circuit, parts: circuit.parts.map(q => (q.id === part.id ? { ...q, fault: f } : q)) },
        });
    const bar = dialog.querySelector<HTMLProgressElement>('progress.dp')!;
    bar.hidden = false;
    out.innerHTML = `<p class="note">Trying ${tries.length - 1} faults…</p>`;
    let ops: (OpResult | null)[];
    try {
      ops = await simOps(
        tries.map(t => t.c),
        f => (bar.value = f),
      );
    } catch (e) {
      out.innerHTML = `<p class="bad">The search failed: ${esc((e as Error).message)}</p>`;
      return;
    } finally {
      bar.hidden = true;
    }
    const scored = tries
      .map((t, i) => {
        const op = ops[i];
        if (!op?.ok) return { t, s: 0, worst: '' };
        let s = 0,
          worst = '',
          we = -1;
        for (const { r, m } of got) {
          const v = val(op, r) ?? 0,
            nv = val(base?.op, r) ?? v,
            tol = Math.max(1.5, 0.07 * Math.max(Math.abs(m), Math.abs(nv))),
            e = Math.abs(v - m) / tol;
          s += Math.exp(-0.5 * e * e);
          if (e > we) {
            we = e;
            worst = `${r.label}: this fault gives ${fmtV(v)}`;
          }
        }
        return { t, s: s / got.length, worst };
      })
      .sort((a, b) => b.s - a.s);
    const none = scored.find(x => x.t.name === 'Nothing wrong')!,
      top = scored.filter(x => x.t.name !== 'Nothing wrong').slice(0, 6);
    out.innerHTML = `${none === scored[0] ? `<p class="good"><b>Your readings match a healthy circuit (${Math.round(none.s * 100)}%).</b> If it still misbehaves, the fault may only show with signal: try the flowcharts, or listen with the fault simulator.</p>` : `<p><b>Most likely: ${esc(scored[0].t.name)}</b>, a ${Math.round(scored[0].s * 100)}% match to your readings. A healthy circuit matches ${Math.round(none.s * 100)}%.</p>`}<ol class="cands">${top.map(x => `<li><b>${esc(x.t.name)}</b> <span>${Math.round(x.s * 100)}% match</span>${x.s < 0.98 && x.worst ? `<em>Least like your readings: ${esc(x.worst)}</em>` : ''}</li>`).join('')}</ol><p class="note">This compares DC voltages only. Faults that change two readings the same way can tie; measure more points to separate them, then confirm with an ohmmeter before replacing anything.</p>`;
  };
  const select = dialog.querySelector<HTMLSelectElement>('[data-bp]')!,
    bf = dialog.querySelector<HTMLSelectElement>('[data-bf]')!,
    breakable = circuit.parts.filter(part => FAULTS[part.kind]);
  select.innerHTML =
    breakable
      .map(
        part =>
          `<option value="${part.id}">${esc(part.ref + (part.unit && twin(part) ? part.unit : ''))} ${esc(KIND[part.kind].name.toLowerCase())} ${esc(part.value)}</option>`,
      )
      .join('') || '<option>No parts to break yet</option>';
  const faults = () => {
    const part = circuit.parts.find(part => part.id === select.value);
    bf.innerHTML = (part ? FAULTS[part.kind] : []).map(([f, n]) => `<option value="${f}">${esc(n)}</option>`).join('');
  };
  faults();
  select.onchange = faults;
  const broken = () => ({
    ...circuit,
    parts: circuit.parts.map(part => (part.id === select.value ? { ...part, fault: bf.value as Fault } : part)),
  });
  const go = async () => {
    const out = dialog.querySelector('.diff')!;
    out.innerHTML = '<p class="note">Simulating…</p>';
    await ready;
    const r = await simOp(broken());
    if (!base || !r) {
      out.innerHTML = '<p class="note">The simulation could not run.</p>';
      return;
    }
    const rows: string[] = [];
    for (const part of circuit.parts)
      if (/^(triode|pentode|tdiode)$/.test(part.kind))
        for (const k of Object.keys(KIND[part.kind].pins)) {
          const a = base.op.parts[part.id]?.q[`v:${k}`],
            b = r.op.parts[part.id]?.q[`v:${k}`];
          if (!a || !b) continue;
          const ch = Math.abs(b.mean - a.mean),
            rel = ch / Math.max(1, Math.abs(a.mean)),
            rip = (s: typeof a) => s.max - s.min;
          rows.push(
            `<tr class="${rel > 0.15 || ch > 5 ? 'moved' : rel > 0.05 ? 'some' : ''}"><td>${esc(part.ref + (part.unit && twin(part) ? part.unit : ''))} pin ${sockPin(part, k)}</td><td>${esc(pinName(part, k))}</td><td>${fmtV(a.mean)}</td><td>${fmtV(b.mean)}${rip(b) > Math.max(0.5, 2 * rip(a)) ? ` <i>${fmtV(rip(b)).replace(' V', '')} V ripple</i>` : ''}</td></tr>`,
          );
        }
    const nodeRows: string[] = [];
    const seen = new Set<string>();
    for (const [root, a] of Object.entries(base.op.nodes)) {
      const b = r.op.nodes[root];
      if (!b || seen.has(root)) continue;
      seen.add(root);
      const ch = Math.abs(b.mean - a.mean);
      if (ch > Math.max(2, 0.1 * Math.abs(a.mean)) || b.max - b.min > 2 * (a.max - a.min) + 1)
        nodeRows.push(
          `<li>${esc(base.check.volts.get(root) ?? '')} becomes <b>${esc(r.check.volts.get(root) ?? '')}</b></li>`,
        );
    }
    const newFlags = r.check.flags.filter(f => f.level !== 'info' && !base!.check.flags.some(g => g.text === f.text));
    out.innerHTML = `${rows.length ? `<table class="read"><thead><tr><th>Where</th><th>What</th><th>Normal</th><th>With the fault</th></tr></thead><tbody>${rows.join('')}</tbody></table>` : ''}${nodeRows.length ? `<h4>Other nodes that move</h4><ul>${nodeRows.slice(0, 12).join('')}</ul>` : rows.length ? '' : '<p>No DC voltage changes much. This fault shows up in the signal instead: listen to it, or look with the scope.</p>'}${newFlags.length ? `<h4>What else goes wrong</h4><ul class="warn">${newFlags.map(f => `<li>${esc(f.text)}</li>`).join('')}</ul>` : ''}`;
  };
  dialog.addEventListener('change', e => {
    if ((e.target as HTMLElement).dataset.chart !== undefined) {
      chart = CHARTS.find(chart => chart.id === (e.target as HTMLSelectElement).value)!;
      at = 0;
      walk();
    }
  });
  dialog.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    const q = b.dataset;
    if (q.tab) {
      dialog.querySelectorAll<HTMLElement>('[data-tab]').forEach(x => x.classList.toggle('on', x === b));
      dialog.querySelectorAll<HTMLElement>('section[data-p]').forEach(s => (s.hidden = s.dataset.p !== q.tab));
    } else if (q.yes !== undefined) {
      (dialog.querySelector('.found') as HTMLElement).hidden = false;
      dialog.querySelectorAll<HTMLElement>('[data-yes],[data-no]').forEach(x => (x.hidden = true));
    } else if (q.no !== undefined) {
      at++;
      walk();
    } else if (q.back !== undefined) {
      at = Math.max(0, at - 1);
      walk();
    } else if (q.restart !== undefined) {
      at = 0;
      walk();
    } else if (q.diag !== undefined) void diagnose();
    else if (q.fill !== undefined) {
      for (const r of rows) {
        const input = dialog.querySelector<HTMLInputElement>(`[data-rd="${CSS.escape(r.key)}"]`),
          v = val(base?.op, r);
        if (input && v !== undefined) input.value = v.toFixed(Math.abs(v) < 10 ? 2 : 1);
      }
    } else if (q.clear !== undefined)
      dialog.querySelectorAll<HTMLInputElement>('[data-rd]').forEach(input => (input.value = ''));
    else if (q.go !== undefined) void go();
    else if (q.hear !== undefined) void hear(broken());
  });
}
