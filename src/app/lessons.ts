// Guided lessons: short hands-on courses built from the templates, the workbench and the troubleshooting tools, each
// step checked against what you actually did in the circuit.
import { KIND, nets, parseVal, type Circuit, type CPart, type Fault } from '../shared/circuit';
import { TEMPLATES, insertTpl } from '../shared/templates';
import { uid } from './store';
import { esc } from './schem';
import { stats } from './workbench';
import { toast } from './tools';

/** What a lesson can do with the circuit and the workbench. */
export interface LessonApi {
  c(): Circuit;
  put(circuit: Circuit): void;
  load(c: Circuit, name: string): void;
  volts(on: boolean): void;
  bench(on: boolean): void;
  op(): {
    op: import('../shared/sim/types').OpResult;
    tubes: Record<string, import('../shared/sim/types').TubeSpec>;
  } | null;
  sel(): string | null;
  loadLine(id: string): void;
  trouble(): void;
}
interface Step {
  title: string;
  text: string;
  setup?: (api: LessonApi) => void;
  setupLabel?: string;
  check?: (a: LessonApi) => true | string;
  answer?: { prompt: string; ok: (a: LessonApi) => boolean; yes: string; no: string };
}
interface Lesson {
  id: string;
  name: string;
  blurb: string;
  steps: Step[];
}
const fresh = (api: LessonApi, id: string, name: string, f?: (circuit: Circuit) => Circuit) => {
  const t = TEMPLATES.find(x => x.id === id)!,
    r = insertTpl({ parts: [], wires: [], board: api.c().board, follow: true, at: [0, 0, 0] }, t, uid);
  let circuit: Circuit = {
    ...r.c,
    parts: r.c.parts.map(p => ({ ...p, p3: [p.x * 3, -p.y * 3, 0], r3: (360 - p.r) % 360 })),
  };
  if (f) circuit = f(circuit);
  api.load(circuit, name);
};
const part = (circuit: Circuit, f: (p: CPart) => boolean) => circuit.parts.find(f);
const on = (circuit: Circuit, p: CPart | undefined, pin: string) => {
  if (!p) return '';
  return nets(circuit).get(`${p.id}.${pin}`) ?? '';
};
const tube = (circuit: Circuit) => part(circuit, p => /^(triode|pentode)$/.test(p.kind));
const plant = (circuit: Circuit, ref: string, f: Fault): Circuit => ({
  ...circuit,
  parts: circuit.parts.map(p => (p.ref === ref ? { ...p, fault: f } : p)),
});

/** The guided lessons, in order. */
export const LESSONS: Lesson[] = [
  {
    id: 'gain',
    name: 'Your first gain stage',
    blurb: 'Build intuition for a 12AX7 stage: its voltages, its gain, and what the cathode bypass capacitor does.',
    steps: [
      {
        title: 'Load the circuit',
        text: 'This is the most common stage in tube audio: a 12AX7 triode with a 100k plate resistor and a 1.5k cathode resistor, bypassed by 22µF.',
        setup: api => fresh(api, 'gain', 'Lesson: gain stage'),
        setupLabel: 'Load it',
        check: api => tube(api.c())?.value === '12AX7' || 'Press “Load it” first.',
      },
      {
        title: 'Read the voltages',
        text: 'Turn on Voltages in the header. The plate sits well below the 250 V supply because about 0.9 mA flows through the 100k: that drop is what lets the plate swing both ways.',
        setup: api => api.volts(true),
        setupLabel: 'Turn on Voltages',
        check: api => {
          const o = api.op(),
            t = tube(api.c());
          if (!o || !t) return 'Turn on Voltages and wait a moment for the numbers.';
          const va = o.op.parts[t.id]?.q['v:a']?.mean ?? 0;
          return va > 120 && va < 200
            ? true
            : `The plate reads ${va.toFixed(0)} V; it should be near 158 V. Did a value change?`;
        },
      },
      {
        title: 'Measure the gain',
        text: 'Open the Workbench. Clip channel 1 on the tube’s grid and channel 2 on the far end of the 22n coupling capacitor (the output), then run the scope. Channel 2 should be around 55 to 60 times channel 1.',
        setup: api => api.bench(true),
        setupLabel: 'Open the Workbench',
        check: api => {
          const circuit = api.c(),
            t = tube(circuit),
            b = circuit.bench;
          if (!b?.ch1 || !b?.ch2) return 'Clip both channels on first.';
          if (
            on(
              circuit,
              part(circuit, p => p.id === b.ch1!.part),
              b.ch1.pin,
            ) !== on(circuit, t, 'g')
          )
            return 'Channel 1 should be on the grid.';
          return stats.scope > 0 ? true : 'Now press “Run the scope”.';
        },
      },
      {
        title: 'Remove the bypass capacitor',
        text: 'Delete the 22µF electrolytic across the cathode resistor, then run the scope again. The gain falls to about 35: without the capacitor, the signal current through the 1.5k pushes back against the grid. That is negative feedback, and it lowers distortion too.',
        check: api => {
          const circuit = api.c(),
            t = tube(circuit),
            kn = on(circuit, t, 'k');
          return circuit.parts.some(
            p => p.kind === 'ecap' && (on(circuit, p, '+') === kn || on(circuit, p, '−') === kn),
          )
            ? 'The bypass capacitor is still there: select it and press Delete.'
            : stats.scope > 1
              ? true
              : 'Run the scope again to see the new gain.';
        },
      },
      {
        title: 'Done',
        text: 'You read an operating point, measured gain, and saw cathode feedback at work. Undo brings the capacitor back.',
      },
    ],
  },
  {
    id: 'hum',
    name: 'Find the dried-out filter cap',
    blurb: 'A power supply hums. Track down which part failed using the tools a technician would.',
    steps: [
      {
        title: 'Load the faulty supply',
        text: 'This full-wave supply has a hidden fault. Your job is to find it before you look anything up.',
        setup: api => fresh(api, 'psu', 'Lesson: hum', circuit => plant(circuit, 'C1', 'dry')),
        setupLabel: 'Load it',
      },
      {
        title: 'Look at the ripple',
        text: 'Turn on Voltages. The labels show ripple next to each node, the “~” number. A healthy first filter cap here shows a few volts of ripple; look for far more.',
        setup: api => api.volts(true),
        setupLabel: 'Turn on Voltages',
        check: api => (api.op() ? true : 'Wait for the voltages to appear.'),
      },
      {
        title: 'Name the culprit',
        text: 'Select the part you think has failed, then answer.',
        answer: {
          prompt: 'Is the selected part the faulty one?',
          ok: api => part(api.c(), p => p.id === api.sel())?.ref === 'C1',
          yes: 'Right: C1 had dried out to 4% of its value. Huge ripple at the first filter cap is the classic sign. In a real amp you would replace both filter caps.',
          no: "Not that one. Which node has the most ripple, and which part's job is to smooth it?",
        },
      },
      {
        title: 'Fix it',
        text: 'The repair is a new capacitor. The fault is cleared now; watch the ripple drop back.',
        setup: api => {
          const circuit = api.c();
          api.put({ ...circuit, parts: circuit.parts.map(p => ({ ...p, fault: undefined })) });
        },
        setupLabel: 'Replace C1',
        check: api => api.c().parts.every(p => !p.fault) || 'Press “Replace C1”.',
      },
    ],
  },
  {
    id: 'bias',
    name: 'Bias an output tube with a load line',
    blurb: 'Use the EL84’s own curves to choose its operating point and the cathode resistor that sets it.',
    steps: [
      {
        title: 'Load the output stage',
        text: 'A single-ended EL84 on 280 V into a 5k transformer. Right now it runs close to its 12 W limit.',
        setup: api => {
          fresh(api, 'se', 'Lesson: bias');
          api.volts(true);
        },
        setupLabel: 'Load it',
      },
      {
        title: 'Open the load line',
        text: 'Select the EL84 and press “Load line” in the panel on the right. The green dot is where it sits now; the red curve is its 12 W limit.',
        setup: api => {
          const t = tube(api.c());
          if (t) api.loadLine(t.id);
        },
        setupLabel: 'Open it for me',
      },
      {
        title: 'Move it to about 70%',
        text: 'Drag the point along the load line until the dissipation reads about 70% (around 8.5 W), then press Apply. FurForm picks the nearest standard cathode resistor.',
        check: api => {
          const o = api.op(),
            t = tube(api.c());
          if (!o || !t) return 'Wait for the voltages.';
          const pa = o.op.parts[t.id]?.q.pa?.mean ?? 0,
            PA = o.tubes[t.value.toUpperCase()]?.pa ?? 12,
            f = pa / PA;
          return f > 0.55 && f < 0.82
            ? true
            : `It runs at ${Math.round(f * 100)}% of its rating now. Aim for 60 to 80%.`;
        },
      },
      {
        title: 'Done',
        text: 'Cooler bias trades a little clean power for much longer tube life. Most designers aim for 60 to 70% of the plate rating.',
      },
    ],
  },
  {
    id: 'pp',
    name: 'Push-pull and even harmonics',
    blurb: 'See why a push-pull pair cancels its even harmonics, and what a weak tube does to that.',
    steps: [
      {
        title: 'Load the amp',
        text: 'Two EL84s in push-pull, driven by a split-load phase inverter.',
        setup: api => fresh(api, 'pp', 'Lesson: push-pull'),
        setupLabel: 'Load it',
      },
      {
        title: 'Measure the distortion',
        text: 'Open the Workbench and press “Distortion” in the Analyzer. Look at the harmonics: the 3rd is much bigger than the 2nd. Each tube makes plenty of 2nd harmonic, but the two halves of the transformer cancel it.',
        setup: api => api.bench(true),
        setupLabel: 'Open the Workbench',
        check: () => stats.thd > 0 || 'Press “Distortion” in the Analyzer.',
      },
      {
        title: 'Unbalance it',
        text: 'Now weaken one tube: in Troubleshooting, the Fault simulator can make one EL84 weak and let you hear it. Or select one EL84 and change its value to EL86 and run Distortion again: the 2nd harmonic climbs because the halves no longer cancel.',
        check: () => stats.thd > 1 || 'Run Distortion again after changing one tube.',
      },
    ],
  },
  {
    id: 'fr',
    name: 'Coupling capacitors and bass',
    blurb: 'Measure a stage’s frequency response, and see how the coupling capacitor sets the bass roll-off.',
    steps: [
      {
        title: 'Load the stage',
        text: 'The 12AX7 gain stage again, with its 22n coupling capacitor into 1M.',
        setup: api => fresh(api, 'gain', 'Lesson: frequency response'),
        setupLabel: 'Load it',
      },
      {
        title: 'Measure the response',
        text: 'Open the Workbench and press “Frequency response”. The bass corner sits near 7 Hz: 1 ÷ (2π × 22n × 1M).',
        setup: api => api.bench(true),
        setupLabel: 'Open the Workbench',
        check: () => stats.resp > 0 || 'Press “Frequency response”.',
      },
      {
        title: 'Shrink the capacitor',
        text: 'Select the 22n capacitor, change it to 2.2n, and measure again. The corner moves up ten times, to about 70 Hz: that is how guitar amps tighten the bass.',
        check: api => {
          const circuit = api.c(),
            cap = circuit.parts.find(p => p.kind === 'cap' && parseVal(p.value) > 0);
          return cap && parseVal(cap.value) <= 3e-9
            ? stats.resp > 1
              ? true
              : 'Now measure again.'
            : 'Change the 22n capacitor to 2.2n.';
        },
      },
    ],
  },
];
const KEY = 'kittykad.lessons.v1';
const done = (): Record<string, boolean> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
};
let card: HTMLElement | null = null;
/** Shows the lessons card in host. */
export function lessons(host: HTMLElement, api: LessonApi) {
  void KIND;
  card?.remove();
  card = document.createElement('aside');
  card.className = 'lesson';
  host.append(card);
  let lesson: Lesson | null = null,
    i = 0,
    msg = '';
  const paint = () => {
    const d = done();
    if (!card) return;
    if (!lesson) {
      card.innerHTML = `<header><h3>Lessons</h3><button class="ib" data-close aria-label="Close lessons">×</button></header><div class="ls">${LESSONS.map(lesson => `<button data-l="${lesson.id}"><b>${esc(lesson.name)}${d[lesson.id] ? ' ✓' : ''}</b><span>${esc(lesson.blurb)}</span></button>`).join('')}</div>`;
      return;
    }
    const s = lesson.steps[i];
    card.innerHTML = `<header><h3>${esc(lesson.name)}</h3><button class="ib" data-close aria-label="Close lessons">×</button></header><p class="dots">${lesson.steps.map((_, k) => `<i class="${k < i ? 'd' : k === i ? 'c' : ''}"></i>`).join('')}</p><h4>${esc(s.title)}</h4><p>${esc(s.text)}</p>${s.answer ? `<p><b>${esc(s.answer.prompt)}</b></p>` : ''}${msg ? `<p class="msg">${esc(msg)}</p>` : ''}
      <div class="row">${s.setup ? `<button class="tb" data-setup>${esc(s.setupLabel ?? 'Set it up')}</button>` : ''}${s.answer ? '<button class="tb pri" data-ans>Check my answer</button>' : i < lesson.steps.length - 1 ? `<button class="tb pri" data-next>${s.check ? 'Check and continue' : 'Next'}</button>` : '<button class="tb pri" data-fin>Finish</button>'}${i ? '<button class="tb" data-back>Back</button>' : ''}<button class="tb" data-list>All lessons</button></div>`;
  };
  card.onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b || !card) return;
    const q = b.dataset;
    if (q.close !== undefined) {
      card.remove();
      card = null;
      return;
    }
    if (q.l) {
      lesson = LESSONS.find(lesson => lesson.id === q.l)!;
      i = 0;
      msg = '';
      for (const k of Object.keys(stats) as (keyof typeof stats)[]) stats[k] = 0;
    } else if (q.list !== undefined) lesson = null;
    else if (lesson && q.setup !== undefined) {
      lesson.steps[i].setup!(api);
      msg = '';
    } else if (lesson && q.back !== undefined) {
      i = Math.max(0, i - 1);
      msg = '';
    } else if (lesson && q.next !== undefined) {
      const r = lesson.steps[i].check?.(api) ?? true;
      if (r === true) {
        i++;
        msg = '';
      } else msg = r;
    } else if (lesson && q.ans !== undefined) {
      const s = lesson.steps[i].answer!;
      if (s.ok(api)) {
        msg = '';
        toast(s.yes);
        i++;
      } else msg = s.no;
    } else if (lesson && q.fin !== undefined) {
      const d = done();
      d[lesson.id] = true;
      try {
        localStorage.setItem(KEY, JSON.stringify(d));
      } catch {
        /* storage blocked */
      }
      toast(`Lesson finished: ${lesson.name}.`);
      lesson = null;
    }
    paint();
  };
  paint();
}
