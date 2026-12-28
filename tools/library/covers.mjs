// Pictures for the library: one cover per kit, and a strip of small pictures for its parts. Also marks which parts go together.
import { p, save, done } from './look.mjs';
import fs from 'fs';
const A = '#f3a6c0',
  B = '#f7d9c4',
  C = '#6b4a5e',
  D = '#8fd0c8',
  E = '#f2c12e';
const f = 'public/library/index.json',
  ix = JSON.parse(fs.readFileSync(f));
// [test on "group/name", colour]: the parts that sit together in the maker's own position, else the biggest few are lined up
const SETS = {
  'feline-head': [[/Head base/, B]],
  'skull-cat': [
    [/Head/, B],
    [/Jaw/, B],
    [/Fangs/, '#fffdf5'],
  ],
  sigma: [
    [/^ShortFins\/(Fin (left|right)|Forehead|Rear helmet)$/i, A],
    [/HUB75 ?face/i, C],
  ],
  wolfy: [
    [/^.*Helmet main/, A],
    [/Helmet rim|Ear (left|right) (main|plate)/, B],
    [/Visor shell/, C],
  ],
  'panel-proto': [
    [/section/, A],
    [/^\/Visor$/, C],
  ],
  'p3-proto': [
    [/^\/(Base|Frame|Headphone)$/, A],
    [/^\/Visor$/, C],
  ],
  'cylinder-fan': [
    [/Master (body|fan mount|battery mount)/i, A],
    [/Battery (shell|body)|Electronic (body type C|knob|screw)/i, C],
  ],
  'body-armor': null,
};
const VIEW = { 'cylinder-fan': [-0.9, -1, 0.25], claw: [-1, -0.35, 0.3] };
for (const k of ix) {
  if (!k.parts.length) continue;
  await p.evaluate(i => kit(i), k.id);
  const nm = k.parts.map(q => (q.g || '') + '/' + q.n),
    set = SETS[k.id],
    whole = set
      ? nm.flatMap((n, i) => {
          const s = set.find(s => s[0].test(n));
          return s ? [[i, s[1]]] : [];
        })
      : [];
  let list = whole,
    spread = false;
  const full = nm.findIndex(n => /assembled/.test(n));
  if (full >= 0) list = [[full, A]];
  if (k.id === 'delta') {
    list = nm.flatMap((n, i) =>
      /^Frame\/(Right head|Left back mid)$/.test(n)
        ? [
            [
              i,
              [A, B, D, C][
                Math.min(3, nm.slice(0, i).filter(x => /^Frame\/(Left|Right) (head|back mid)$/.test(x)).length)
              ],
            ],
          ]
        : [],
    );
    spread = true;
  }
  if (!list.length) {
    list = k.parts
      .map((q, i) => [i, Math.max(...q.s)])
      .filter(([i]) => !/Puck|reference|infill|mould|buck/i.test(nm[i]))
      .sort((a, b) => b[1] - a[1])
      .slice(0, k.parts.length > 12 ? 4 : 5)
      .map(([i], j) => [i, [A, B, D, C, E][j % 5]]);
    spread = true;
  }
  k.whole = whole.length > 1 ? whole.map(x => x[0]) : undefined;
  save(
    `public/library/${k.id}.webp`,
    await p.evaluate(([l, s, d]) => shot(l, 480, 340, d, 0.86, s), [list, spread, VIEW[k.id] || [-0.62, -1, 0.45]]),
  );
  save(`public/library/${k.id}-parts.webp`, await p.evaluate(() => sprite(112)));
  console.log(
    k.id,
    list
      .map(([i]) => nm[i])
      .join(' | ')
      .slice(0, 150),
  );
}
fs.writeFileSync(f, JSON.stringify(ix));
await done();
