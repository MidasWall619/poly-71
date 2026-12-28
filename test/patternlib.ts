// The fursuit pattern library: patterns drawn from measurements, and resizing a pattern file someone has. Each check
// is against a sum that can be worked out by hand.
import { PARTS, partChecks, partProblem, partSheet } from '../src/shared/pattern/parts';
import { loopArea, PATTERN_DEFAULTS, patternDXF, patternPages, patternSVG } from '../src/shared/pattern/layout';
import { gradeScale, gradedSVG, gradedSVGContent, svgSize } from '../src/shared/pattern/resize';

let pass = 0,
  fail = 0;
const ok = (name: string, cond: boolean, info = '') => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name} ${info}`);
  cond ? pass++ : fail++;
};
const part = (id: string) => PARTS.find(p => p.id === id)!;
const o = { ...PATTERN_DEFAULTS, name: 'test' };
const box = (l: [number, number][]) => {
  const xs = l.map(p => p[0]),
    ys = l.map(p => p[1]);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};

// ---------- handpaws ----------
{
  const v = { hand: 190, finger: 80, round: 210, wrist: 165, cuff: 60, puff: 0 };
  ok('handpaws: the numbers are accepted', partProblem(part('handpaws'), v) === '');
  const d = part('handpaws').make(v),
    b = box(d[0].sew);
  // snug: half round the knuckles plus 6 mm for the fabric's thickness
  ok('handpaws: as wide as half round the knuckles, plus 6 mm', Math.abs(b.w - (210 / 2 + 6)) < 0.01, b.w.toFixed(2));
  // the longest finger ends at cuff + hand length
  ok('handpaws: as long as the cuff plus the hand', Math.abs(b.h - (60 + 190)) < 0.01, b.h.toFixed(2));
  const [[, a1, a2]] = partChecks('handpaws', d);
  ok('handpaws: back and palm have the same edge to sew together', Math.abs(a1 - a2) < 1e-6, a1.toFixed(1));
  ok('handpaws: a finger longer than the hand is refused', partProblem(part('handpaws'), { ...v, finger: 200 }) !== '');
  ok('handpaws: a missing measurement is named', /Wrist/.test(partProblem(part('handpaws'), { ...v, wrist: NaN })));
}

// ---------- tail ----------
{
  const v = { length: 600, base: 250, widest: 450, at: 40, panels: 4 };
  const d = part('tail').make(v),
    b = box(d[0].sew);
  ok('tail: each of 4 panels is a quarter of the widest round across', Math.abs(b.w - 450 / 4) < 0.5, b.w.toFixed(2));
  ok('tail: as long as the tail', Math.abs(b.h - 600) < 0.01, b.h.toFixed(2));
  const base = d[0].sew.filter(p => Math.abs(p[1]) < 1e-9),
    across = Math.max(...base.map(p => p[0])) - Math.min(...base.map(p => p[0]));
  ok(
    'tail: the base of each panel is a quarter of the base round',
    Math.abs(across - 250 / 4) < 0.01,
    across.toFixed(2),
  );
  ok('tail: 4 panels make two pieces, cut 2 each', d.length === 2 && d.every(x => x.cut === 2));
  ok('tail: 2 panels make one piece, cut 2', part('tail').make({ ...v, panels: 2 }).length === 1);
  ok('tail: 3 panels is refused', partProblem(part('tail'), { ...v, panels: 3 }) !== '');
}

// ---------- ears ----------
{
  const v = { height: 110, base: 90, round: 30, cup: 12 };
  const d = part('ears').make(v),
    f = box(d[0].sew),
    k = box(d[1].sew);
  ok(
    'ears: the front is the size asked',
    Math.abs(f.w - 90) < 0.01 && Math.abs(f.h - 110) < 0.01,
    `${f.w.toFixed(1)} × ${f.h.toFixed(1)}`,
  );
  ok('ears: the back is 12% wider, to cup', Math.abs(k.w - 90 * 1.12) < 0.01, k.w.toFixed(2));
  const sharp = Math.abs(loopArea(part('ears').make({ ...v, round: 0 })[0].sew)),
    round = Math.abs(loopArea(part('ears').make({ ...v, round: 100 })[0].sew));
  // a round ear is half an ellipse: area π·a·b/2
  ok(
    'ears: a fully round ear is half an ellipse',
    Math.abs(round - (Math.PI * 45 * 110) / 2) / round < 0.005,
    round.toFixed(0),
  );
  ok(
    'ears: a pointed ear is slimmer than a round one',
    sharp < round * 0.9,
    `${sharp.toFixed(0)} vs ${round.toFixed(0)}`,
  );
}

// ---------- feetpaws ----------
{
  const v = { length: 270, width: 100, ankle: 230, height: 120, toe: 70, puff: 0 };
  const d = part('feetpaws').make(v),
    s = box(d[0].sew);
  ok(
    'feetpaws: the sole is the foot plus 12 mm each way',
    Math.abs(s.w - 282) < 0.01 && Math.abs(s.h - 112) < 2,
    `${s.w.toFixed(1)} × ${s.h.toFixed(1)}`,
  );
  const [[, sole, sides]] = partChecks('feetpaws', d);
  ok('feetpaws: the two sides fit the sole exactly', Math.abs(sole - sides) < 1e-6, `${sole.toFixed(1)} mm`);
  ok('feetpaws: the side is as tall as asked at the heel', Math.abs(box(d[1].sew).h - 120) < 0.01);
  ok('feetpaws: a toe higher than the heel is refused', partProblem(part('feetpaws'), { ...v, toe: 150 }) !== '');
}

// ---------- the finished sheet ----------
{
  const d = part('tail').make({ length: 600, base: 250, widest: 450, at: 40, panels: 4 }),
    sh = partSheet(d, o),
    p = sh.pieces[0],
    cutA = Math.abs(loopArea(p.cutLine[0])),
    sewA = Math.abs(loopArea(p.sew[0]));
  ok('the cutting line is outside the sewing line', cutA > sewA, `${cutA.toFixed(0)} > ${sewA.toFixed(0)}`);
  const per = p.sew[0].reduce(
    (a, q, i, l) => a + Math.hypot(l[(i + 1) % l.length][0] - q[0], l[(i + 1) % l.length][1] - q[1]),
    0,
  );
  // a 10 mm offset of a convex outline adds 10 × perimeter + π·10²
  ok(
    'the allowance adds 10 mm all round',
    Math.abs(cutA - sewA - (10 * per + Math.PI * 100)) / cutA < 0.01,
    (cutA - sewA).toFixed(0),
  );
  ok('the pieces fit the fabric width', sh.width <= o.fabric + 1e-6, sh.width.toFixed(0));
  ok('notches are marked along the seams', p.notches.length >= 10, String(p.notches.length));
  ok(
    'it saves as SVG and DXF and prints in pages',
    patternSVG(sh, o).includes('<svg') && patternDXF(sh).includes('ENTITIES') && patternPages(sh, o).pages >= 1,
  );
}

// ---------- resizing a pattern you have ----------
{
  ok(
    'grading: rounds set the width, lengths the height',
    JSON.stringify(gradeScale({ across: [200, 220], along: [500, 450] })) === '[1.1,0.9]',
  );
  ok('grading: one measurement scales both ways', JSON.stringify(gradeScale({ across: [200, 250] })) === '[1.25,1.25]');
  ok('grading: nothing typed asks for a measurement', typeof gradeScale({}) === 'string');
  ok('grading: cm against mm is caught', typeof gradeScale({ across: [20, 220] }) === 'string');
  const mm = svgSize('<svg width="210mm" height="297mm" viewBox="0 0 210 297"></svg>'),
    inch = svgSize('<svg width="8.5in" height="11in" viewBox="0 0 816 1056"></svg>'),
    px = svgSize('<svg viewBox="0 0 960 480"></svg>');
  ok('an SVG in millimetres reads at its size', !!mm && mm.w === 210 && mm.h === 297 && mm.sure);
  ok(
    'an SVG in inches reads in millimetres',
    !!inch && Math.abs(inch.w - 215.9) < 1e-9 && Math.abs(inch.h - 279.4) < 1e-9,
  );
  ok('an SVG with no units is read as screen pixels, and flagged', !!px && Math.abs(px.w - 254) < 1e-9 && !px.sure);
  const src =
      '<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="50mm" viewBox="0 0 100 50"><path d="M0 0H100"/></svg>',
    c = gradedSVGContent(src, 1.1, 0.8)!;
  ok('resized drawing is the new size', Math.abs(c.w - 110) < 1e-9 && Math.abs(c.h - 40) < 1e-9);
  ok('the drawing itself is kept', c.g.includes('<path d="M0 0H100"/>') && c.g.includes('viewBox="0 0 100 50"'));
  const out = gradedSVG(src, 1.1, 0.8)!;
  ok('the saved SVG says how it changed', /110\.0% across, 80\.0% along/.test(out) && /width="110\.00mm"/.test(out));
}

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
