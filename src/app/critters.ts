// Who lives in the app. A fursona is a name and a Look (species parts, colours, markings, face, hair,
// clothes; see sona/model.ts). The theme, the corner critter, the 3D figure and the con badge are worked
// out from it. The ears, tail, mark and four colours kept on the Sona itself are the simple summary the
// 3D figure, the badge and the theme use, and what older versions saved.
import { make, uid } from './store';
import type { Fur, Node, Quat, V3 } from '../shared/types';
import type { Look } from './sona/model';
import { copyLook } from './sona/model';
import { speciesById } from './sona/species';
import { headSVG } from './sona/doll';
import { firm, lum, mix } from './sona/colour';
export { firm, mix } from './sona/colour';

/** Ear shapes a critter can have. */
export type Ears = 'round' | 'point' | 'cat' | 'long';
/** Tail shapes a critter can have. */
export type Tail = 'puff' | 'floof' | 'slim';
/** Fur markings. */
export type Mark = 'plain' | 'spots' | 'stripes' | 'tips';
/** eye and snout are only needed when they differ from the beans and tummy, as on a black cat with green eyes. */
export interface Sona {
  id: string;
  name: string;
  kind: string;
  ears: Ears;
  tail: Tail;
  mark: Mark;
  fur: string;
  belly: string;
  bean: string;
  c2: string;
  eye?: string;
  snout?: string;
  /** Everything the fursona studio can change. Missing on critters saved before 1.3. */
  look?: Look;
  pronouns?: string;
}
const critterOf = (
  id: string,
  name: string,
  kind: string,
  ears: Ears,
  tail: Tail,
  mark: Mark,
  fur: string,
  belly: string,
  bean: string,
  c2: string,
): Sona => ({ id, name, kind, ears, tail, mark, fur, belly, bean, c2 });
/** A preset: a species' look with some colours and markings changed. */
function preset(id: string, name: string, kind: string, species: string, change: (l: Look) => void): Sona {
  const look = copyLook(speciesById(species)!.look);
  change(look);
  return { id, name, kind, ...summary(look), look };
}
/** The preset critters. Void, the black cat with green eyes, is first and is the default. */
export const CRITTERS: Sona[] = [
  preset('void', 'Void', 'Black cat', 'cat', l => {
    Object.assign(l.colors, { fur: '#1e1a24', fur2: '#4b4456', fur3: '#4b4456', belly: '#332d3c', inner: '#f58fb0', eye: '#4fdc5e', eye2: '#4fdc5e', nose: '#f58fb0', hair: '#2a2430', hair2: '#4b4456' });
    l.marks = ['belly'];
    l.eyes = 'gem';
    l.hair = 'none';
  }),
  preset('bear', 'Bruno', 'Bear', 'bear', () => {}),
  preset('fox', 'Ember', 'Fox', 'fox', l => {
    l.colors.inner = '#4cc3c9';
  }),
  preset('wolf', 'Juniper', 'Wolf', 'wolf', l => {
    Object.assign(l.colors, { fur: '#6686b8', fur2: '#2d3f66', fur3: '#2d3f66', belly: '#e9f1fb', inner: '#ff8d6b', hair: '#2d3f66', hair2: '#6686b8' });
  }),
  preset('cat', 'Mochi', 'Cat', 'cat', l => {
    Object.assign(l.colors, { fur: '#6b4aa8', fur2: '#2d1a55', fur3: '#2d1a55', belly: '#eadcff', inner: '#ff5fb0', nose: '#ff5fb0', eye: '#ffd23d', eye2: '#ffd23d', hair: '#2d1a55', hair2: '#6b4aa8' });
  }),
  preset('bunny', 'Clover', 'Bunny', 'rabbit', l => {
    Object.assign(l.colors, { fur: '#f7b6cf', fur2: '#ffffff', fur3: '#ffffff', belly: '#fffafc', inner: '#8b6cf0', nose: '#e86a9a', hair: '#ffffff', hair2: '#f7b6cf' });
    l.marks = ['belly', 'spots'];
  }),
  preset('sparkle', 'Zappy', 'Sparkledog', 'dog', l => {
    Object.assign(l.colors, { fur: '#12bfc4', fur2: '#ffd83d', fur3: '#ffd83d', belly: '#ffe9f6', inner: '#ff4fb4', hair: '#ff4fb4', hair2: '#ffd83d' });
    l.marks = ['belly', 'stripes'];
    l.ears = 'point';
    l.tail = 'fox';
    l.hair = 'spiky';
  }),
  preset('unicorn', 'Prism', 'Unicorn', 'unicorn', l => {
    Object.assign(l.colors, { fur: '#fbf7ff', fur2: '#c9b8f2', fur3: '#c9b8f2', belly: '#ffffff', inner: '#ffb3d6', eye: '#8a5cf0', eye2: '#8a5cf0', nose: '#d9a8c8', hair: '#ff7ab8', hair2: '#7ad7ff', horn: '#ffd86b' });
    l.hair = 'mane';
    l.lashes = true;
    l.marks = ['belly', 'socks'];
  }),
  preset('dragon', 'Cinder', 'Dragon', 'dragon', l => {
    Object.assign(l.colors, { fur: '#b8322e', fur2: '#5a1416', fur3: '#5a1416', belly: '#f2c27a', inner: '#ffb05a', eye: '#ffcf3a', eye2: '#ffcf3a', horn: '#f4e6c8', wing: '#7a1c1e' });
  }),
  preset('snake', 'Sly', 'Snake', 'snake', () => {}),
];
let now: Sona = CRITTERS[0];
try {
  const s = JSON.parse(localStorage.getItem('kitty.sona') || '');
  if (s?.fur && s?.ears) now = s.look ? s : { ...s, look: lookOf(s) };
} catch {
  /* first visit */
}

/** The simple summary of a look: ear and tail shapes for the 3D figure and badge, a marking, and the theme's colours. */
export function summary(l: Look): Pick<Sona, 'ears' | 'tail' | 'mark' | 'fur' | 'belly' | 'bean' | 'c2' | 'eye'> {
  const ears: Ears = (
    { round: 'round', mouse: 'round', cat: 'cat', tuft: 'cat', long: 'long', lop: 'long' } as Record<string, Ears>
  )[l.ears] || (l.ears === 'none' ? 'round' : 'point');
  const tail: Tail = ['bunny', 'deer', 'none', 'bird'].includes(l.tail)
    ? 'puff'
    : ['cat', 'lion', 'dragon', 'lizard', 'shark', 'kangaroo', 'mouse', 'otter', 'snake'].includes(l.tail) || l.lower === 'coil'
      ? 'slim'
      : 'floof';
  const has = (m: string) => l.marks.includes(m as any),
    mark: Mark = has('spots') || has('rosettes') || has('calico') ? 'spots' : has('stripes') ? 'stripes' : has('tips') ? 'tips' : 'plain';
  return {
    ears,
    tail,
    mark,
    fur: l.colors.fur,
    belly: l.colors.belly,
    bean: l.colors.inner,
    c2: l.colors.fur2,
    eye: ['gem', 'slit', 'anime'].includes(l.eyes) ? l.colors.eye : undefined,
  };
}

/** A critter's look, made up from the simple fields if it was saved before looks existed. */
export function lookOf(s: Sona): Look {
  if (s.look) return s.look;
  const known = CRITTERS.find(c => c.id === s.id && s.id !== 'mine');
  if (known?.look) return copyLook(known.look);
  const species = { cat: 'cat', long: 'rabbit', round: 'bear', point: 'fox' }[s.ears] || 'fox',
    l = copyLook(speciesById(species)!.look);
  l.ears = s.ears === 'point' ? 'point' : s.ears;
  l.tail = ({ puff: 'bunny', floof: 'fox', slim: 'cat' } as const)[s.tail];
  l.marks = s.mark === 'plain' ? ['belly'] : ['belly', s.mark];
  Object.assign(l.colors, {
    fur: s.fur,
    fur2: s.c2,
    fur3: s.c2,
    belly: s.snout || s.belly,
    inner: s.bean,
    eye: s.eye || firm(s.bean, 3),
    eye2: s.eye || firm(s.bean, 3),
    hair: s.c2,
    hair2: mix(s.c2, '#ffffff', 0.3),
  });
  l.eyes = s.eye ? 'gem' : 'round';
  return l;
}
/** The critter currently worn. */
export const sona = () => now;

/** Puts on a critter: sets the theme colours and redraws everything that shows it. keep saves the choice. */
export function wear(critter: Sona, keep = true) {
  now = critter;
  const r = document.documentElement.style;
  for (const k of ['fur', 'belly', 'bean', 'c2'] as const) r.setProperty('--' + k, critter[k]);
  r.setProperty('--deep', firm(mix(critter.fur, '#12060c', 0.66), 11));
  r.setProperty('--pick', firm(critter.eye || critter.bean));
  r.setProperty('--furfirm', firm(critter.fur));
  r.setProperty('--tint', critter.eye ? mix(critter.fur, critter.eye, 0.5) : critter.fur);
  document.documentElement.dataset.ears = critter.ears;
  if (keep)
    try {
      localStorage.setItem('kitty.sona', JSON.stringify(critter));
    } catch {
      /* private window */
    }
  dressed.forEach(f => f());
}
/** Things to redraw when the critter changes. Add a function here to follow the critter's colours. */
export const dressed: (() => void)[] = [];

// ---------- the drawn critter ----------
/** The critter's head drawn as SVG, with its paws in front when paws is true. */
export function portrait(critter: Sona, paws = false): string {
  return headSVG(lookOf(critter), paws);
}

// ---------- the solid critter ----------
const H = Math.SQRT1_2,
  FRONT: Quat = [H, 0, 0, H],
  FLAT: Quat = [-H, 0, 0, H],
  at = (x: number, y: number, z: number): V3 => [x, y, z],
  about = (ax: 0 | 1 | 2, deg: number): Quat => {
    const a = (deg * Math.PI) / 360,
      q: Quat = [0, 0, 0, Math.cos(a)];
    q[ax] = Math.sin(a);
    return q;
  };
const egg = (w: number, d: number, h: number, pos: V3, q?: Quat) =>
  make('sphere', { w, d, h }, { pos, ...(q ? { q } : {}) });
const fur = (critter: Sona, len: number, mark = critter.mark): Fur => ({ len, mark, c2: critter.c2 });
/** A little seated figure, about 60 mm tall, facing the front. Every piece is an ordinary editable part. */
export function figure(critter: Sona, o: V3 = [0, 0, 0]): Node[] {
  const tie = uid(),
    n = (node: Node, name: string, color: string, f?: Fur): Node => ({
      ...node,
      name,
      color,
      tie,
      pos: [node.pos[0] + o[0], node.pos[1] + o[1], node.pos[2] + o[2]],
      ...(f ? { fur: f } : {}),
    }),
    G = (kids: Node[]) => make('group', { op: 'bundle' }, { children: kids });
  const ears = [-1, 1].map(i => {
    const t: [string, number, number, number, number, number, number] = (
      {
        round: ['earround', 15, 7, 13, 13, 52, 24],
        point: ['earpoint', 14, 7, 20, 11, 52, 12],
        cat: ['earpoint', 15, 7, 15, 11.5, 52, 18],
        long: ['earround', 9.5, 6, 31, 7, 54, 8],
      } as any
    )[critter.ears];
    return make(t[0], { w: t[1], d: t[2], h: t[3] }, { pos: at(i * t[4], 0, t[5]), q: about(1, i * t[6]) });
  });
  const coat = G([
    egg(30, 26, 32, at(0, 2, 0)),
    egg(42, 36, 35, at(0, 0, 25)),
    ...ears,
    ...[-1, 1].flatMap(i => [
      egg(10, 11, 20, at(i * 14, -6, 9), about(1, i * -24)),
      egg(13, 20, 12, at(i * 10.5, -12, 0)),
    ]),
  ]);
  const front = G([
    egg(21, 10, 23, at(0, -7.5, 4)),
    egg(20, 15, 12.5, at(0, -14, 28.5)),
    egg(9, 8, 8, at(-11.5, -14, 31)),
    egg(9, 8, 8, at(11.5, -14, 31)),
  ]);
  const big = critter.eye ? 1 : 0,
    eyes = G(
      [-1, 1].map(i =>
        egg(
          7.6 + big * 3,
          4.4 + big * 2,
          10 + big * 1.5,
          at(i * 8.8, -15.8 - big * 1.6, 38.6 - big * 0.6),
          about(2, i * 24),
        ),
      ),
    ),
    shine = G([-1, 1].map(i => egg(2.9, 2, 3.2, at(i * 8.8 + 1.5 + big * 0.6, -17.7 - big * 2.7, 43.6))));
  const tail =
    critter.tail === 'puff'
      ? egg(13, 13, 13, at(0, 15, 4))
      : critter.tail === 'slim'
        ? make('tail', { w: 6.5, h: 36, curl: 62 }, { pos: at(0, 12, 4), q: [0, 0, H, H] })
        : make('tail', { w: 18, h: 40, curl: 60 }, { pos: at(0, 11, 6), q: [0, 0, H, H] });
  return [
    n(coat, critter.name, critter.fur, fur(critter, 1.7)),
    n(front, 'Tummy and muzzle', critter.snout || critter.belly, { len: 1.3, mark: 'plain', c2: critter.c2 }),
    n(
      tail,
      'Tail',
      critter.fur,
      fur(critter, critter.tail === 'slim' ? 1.2 : 2.6, critter.mark === 'spots' ? 'plain' : critter.mark),
    ),
    n(eyes, 'Eyes', critter.eye || '#1b0f18'),
    ...(critter.eye
      ? [n(G([-1, 1].map(i => egg(2.5, 1.8, 9, at(i * 9.2, -20.1, 39.3), about(2, i * 24)))), 'Pupils', '#0c0810')]
      : []),
    n(shine, 'Eye shine', '#ffffff'),
    n(
      make('nose', { w: 8, d: 6, h: 4 }, { pos: at(0, -19.5, 37.2), q: FRONT }),
      'Nose',
      lum(critter.fur) < 0.03 ? critter.bean : mix(critter.fur, '#12060c', 0.72),
    ),
    n(
      G([-1, 1].map(i => make('paw', { w: 10.5, h: 2.6, toes: 3 }, { pos: at(i * 10.5, -20.3, 6.4), q: FRONT }))),
      'Beans',
      critter.bean,
    ),
  ];
}
/** A con badge: name in raised letters, ears on top, a slot for the clip. Prints flat. */
export function badge(critter: Sona, o: V3 = [0, 0, 0]): Node[] {
  const tie = uid(),
    w = 88,
    d = 50,
    name = (critter.name || 'Friend').slice(0, 18),
    size = Math.min(15, 98 / Math.max(5, name.length)),
    E = {
      round: ['earround', 26, 21],
      point: ['earpoint', 25, 31],
      cat: ['earpoint', 28, 24],
      long: ['earround', 18, 50],
    }[critter.ears] as [string, number, number];
  const rim = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ].map(([i, j]) => ({
    k: 'LINE',
    n: [i, j, 0.5] as V3,
    p: [(i - 0.5) * w, (j - 0.5) * d, 1.5] as V3,
    d: [0, 0, 1] as V3,
  }));
  const plate = make(
    'group',
    {},
    {
      children: [
        make('box', { w, d, h: 3 }, { steps: [{ type: 'round', refs: rim, v: 12 }] }),
        ...[-1, 1].map(i =>
          make(E[0], { w: E[1], d: 3, h: E[2], scoop: 0.4 }, { pos: at(i * 28, d / 2 - 5, 1.5), q: FLAT }),
        ),
        make('box', { w: 16, d: 4, h: 12 }, { hole: true, pos: at(0, d / 2 - 6.5, -4) }),
      ],
    },
  );
  const n = (node: Node, nm: string, color: string): Node => ({
      ...node,
      name: nm,
      color,
      tie,
      pos: [node.pos[0] + o[0], node.pos[1] + o[1], node.pos[2] + o[2]],
    }),
    words = lum(critter.fur) > 0.4 ? mix(critter.fur, '#12060c', 0.72) : '#fffaf2';
  return [
    n(plate, name + ' badge', critter.fur),
    n(make('text', { text: name, size, h: 1.8 }, { pos: at(0, 0, 2.9) }), 'Name', words),
    n(
      make(
        'group',
        {},
        {
          children: [-1, 1].map(i =>
            make('paw', { w: 11, h: 2.2 }, { pos: at(i * 33, -14.5, 2.9), q: about(2, i * -14) }),
          ),
        },
      ),
      'Paw prints',
      critter.bean,
    ),
    critter.ears === 'cat'
      ? n(
          make(
            'group',
            {},
            {
              pos: at(0, -14.5, 2.9),
              children: [
                make('cylinder', { w: 19, d: 9.5, h: 1.8 }, { pos: at(-3, 0, 0) }),
                make('polygon', { w: 11, h: 1.8, sides: 3 }, { pos: at(8.5, 0, 0), q: about(2, 180) }),
                make('cylinder', { w: 1.6, d: 1.6, h: 4 }, { hole: true, pos: at(-8.6, 1.2, -1) }),
              ],
            },
          ),
          'Fish',
          critter.belly,
        )
      : n(make('bone', { w: 30, d: 9, h: 1.8 }, { pos: at(0, -14.5, 2.9) }), 'Bone', critter.belly),
  ];
}

// ---------- noises, made from scratch ----------
let audio: AudioContext | null = null,
  loud = false;
try {
  loud = localStorage.getItem('cub.sound') === '1';
} catch {
  /* fine */
}
/** Turns the critter's little noises on or off (and returns whether they're on). */
export const sound = (on?: boolean) => {
  if (on !== undefined) {
    loud = on;
    try {
      localStorage.setItem('cub.sound', on ? '1' : '0');
    } catch {
      /* fine */
    }
  }
  return loud;
};
/** Plays one of the critter's noises, unless sounds are off and always is false. */
export function noise(kind: 'boop' | 'mrrp' | 'whine' | 'pop', always = false) {
  if (!loud && !always) return;
  try {
    audio ??= new AudioContext();
    void audio.resume();
    const t = audio.currentTime,
      tone = (f: number[], at: number, len: number, vol: number, wave: OscillatorType = 'triangle', trill = 0) => {
        const o = audio!.createOscillator(),
          g = audio!.createGain();
        o.type = wave;
        f.forEach((v, i) =>
          i
            ? o.frequency.exponentialRampToValueAtTime(v, t + at + (len * i) / (f.length - 1))
            : o.frequency.setValueAtTime(v, t + at),
        );
        g.gain.setValueAtTime(0, t + at);
        g.gain.linearRampToValueAtTime(vol, t + at + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0004, t + at + len);
        if (trill) {
          const l = audio!.createOscillator(),
            a = audio!.createGain();
          l.frequency.value = trill;
          a.gain.value = vol * 0.6;
          l.connect(a).connect(g.gain);
          l.start(t + at);
          l.stop(t + at + len);
        }
        o.connect(g).connect(audio!.destination);
        o.start(t + at);
        o.stop(t + at + len + 0.02);
      };
    if (kind === 'boop') {
      tone([620, 1180, 880], 0, 0.16, 0.14);
      tone([1240, 1760], 0.09, 0.12, 0.05, 'sine');
    } else if (kind === 'mrrp') tone([340, 520, 760], 0, 0.24, 0.1, 'triangle', 28);
    else if (kind === 'whine') tone([720, 560, 380], 0, 0.3, 0.07, 'sine');
    else tone([420, 900], 0, 0.07, 0.07, 'sine');
  } catch {
    /* no sound here */
  }
}
