// Chassis drilling template from the 3D layout: tube sockets, transformers and can capacitors on the top plate; controls,
// jacks and lamps on the front apron; the fuse on the back. Saved 1:1 as SVG or DXF, or sent to 3D Design as a plate with
// the holes cut, for printing a drilling jig. This is the only path from Circuit into 3D Design, and it runs only when asked.
import { parseVal, type Circuit, type CPart } from '../shared/circuit';
import { baseOf } from './circuit3d/catalog';
import { esc } from './schem';
import { cdlg, saveText, safeName, printHtml } from './cdialog';
import { icon } from './icons';
import { toast } from './tools';

interface Hole {
  x: number;
  y: number;
  d: number;
  ref: string;
  what: string;
}
interface Panel {
  name: string;
  w: number;
  h: number;
  holes: Hole[];
  note: string;
}
const rotp = (x: number, y: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
};
const inchText = (mm: number) => `${(mm / 25.4).toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}″`;
const frac = (mm: number) => {
  const n = Math.round((mm / 25.4) * 64),
    g = (a: number, b: number): number => (b ? g(b, a % b) : a),
    k = g(n, 64);
  return `${n / k}/${64 / k}″`;
};

/** The chassis panels (top and front) with every hole the circuit's 3D layout needs. */
export function panels(circuit: Circuit): Panel[] {
  const top: Hole[] = [],
    front: { x: number; d: number; ref: string; what: string; extra?: Hole[] }[] = [],
    back: typeof front = [],
    seen = new Set<string>();
  const put = (part: CPart, list: [number, number, number, string][]) => {
    for (const [dx, dy, d, what] of list) {
      const [rx, ry] = rotp(dx, dy, part.r3 ?? 0);
      top.push({ x: part.p3[0] + rx, y: part.p3[1] + ry, d, ref: part.ref, what });
    }
  };
  for (const p of circuit.parts) {
    if (/^(triode|pentode|tdiode)$/.test(p.kind)) {
      if (seen.has(p.ref)) continue;
      seen.add(p.ref);
      const b = baseOf(p),
        [d, s, sd] =
          b === 'octal' || b === 'ux4' ? [28.6, 19.05, 3.5] : b === 'b7' ? [15.9, 11.1, 3.2] : [22.2, 14.3, 3.2];
      put(p, [
        [0, 0, d, `${b === 'b7' ? '7-pin' : b === 'ux4' ? '4-pin' : b} socket`],
        [-s, 0, sd, 'socket screw'],
        [s, 0, sd, 'socket screw'],
      ]);
    } else if (p.kind === 'ptx')
      put(p, [
        [-32, -26, 4.5, 'bolt'],
        [32, -26, 4.5, 'bolt'],
        [-32, 26, 4.5, 'bolt'],
        [32, 26, 4.5, 'bolt'],
        [-16, 0, 12.7, 'lead grommet'],
        [16, 0, 12.7, 'lead grommet'],
      ]);
    else if (p.kind === 'xfmr' || p.kind === 'ppxfmr' || (p.kind === 'ind' && parseVal(p.value) >= 0.5)) {
      const big = p.kind !== 'ind';
      put(p, [
        [-(big ? 17 : 13), -(big ? 14 : 10), 4, 'bolt'],
        [big ? 17 : 13, -(big ? 14 : 10), 4, 'bolt'],
        [-(big ? 17 : 13), big ? 14 : 10, 4, 'bolt'],
        [big ? 17 : 13, big ? 14 : 10, 4, 'bolt'],
        [0, 0, 9.5, 'lead grommet'],
      ]);
    } else if (p.kind === 'canecap')
      put(p, [
        [0, 0, 25.4, 'can clamp'],
        [-19, 0, 3.2, 'mounting tab'],
        [19, 0, 3.2, 'mounting tab'],
      ]);
    else if (p.kind === 'relay')
      put(p, [
        [-12, 0, 3.5, 'screw'],
        [12, 0, 3.5, 'screw'],
      ]);
    else if (p.kind === 'tag') put(p, [[0, 0, 3.2, 'tag strip screw']]);
    else if (p.kind === 'pot' || p.kind === 'vcap')
      front.push({ x: p.p3[0], d: 9.5, ref: p.ref, what: p.kind === 'pot' ? 'pot bushing' : 'tuning shaft' });
    else if (p.kind === 'jack')
      front.push({ x: p.p3[0], d: /phone|1\/4|quarter|6\.3/i.test(p.value) ? 9.5 : 6.4, ref: p.ref, what: 'jack' });
    else if (p.kind === 'sw' || p.kind === 'hgsw') front.push({ x: p.p3[0], d: 12, ref: p.ref, what: 'toggle switch' });
    else if (p.kind === 'lamp') front.push({ x: p.p3[0], d: 12.7, ref: p.ref, what: 'pilot lamp jewel' });
    else if (p.kind === 'neon') front.push({ x: p.p3[0], d: 9.5, ref: p.ref, what: 'neon holder' });
    else if (p.kind === 'meter') front.push({ x: p.p3[0], d: 50.8, ref: p.ref, what: 'meter', extra: [] });
    else if (p.kind === 'fuse') back.push({ x: p.p3[0], d: 12.7, ref: p.ref, what: 'fuse holder' });
  }
  if (!top.length && !front.length && !back.length) return [];
  const all = [
    ...top.map(hole => [hole.x - hole.d / 2, hole.y - hole.d / 2, hole.x + hole.d / 2, hole.y + hole.d / 2]),
    ...[...front, ...back].map(h => [h.x - h.d / 2, 0, h.x + h.d / 2, 0]),
  ];
  const x0 = Math.min(...all.map(a => a[0])) - 22,
    x1 = Math.max(...all.map(a => a[2])) + 22,
    y0 = top.length ? Math.min(...top.map(hole => hole.y - hole.d / 2)) - 22 : -40,
    y1 = top.length ? Math.max(...top.map(hole => hole.y + hole.d / 2)) + 22 : 40;
  const W = Math.ceil((x1 - x0) / 5) * 5,
    D = Math.ceil((y1 - y0) / 5) * 5,
    cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2,
    H = 64;
  // spread front-panel holes that would overlap
  const lay = (l: typeof front) => {
    const s = [...l].sort((a, b) => a.x - b.x).map(h => ({ ...h, x: h.x - cx + W / 2 }));
    for (let i = 1; i < s.length; i++) {
      const need = s[i - 1].x + (s[i - 1].d + s[i].d) / 2 + 14;
      if (s[i].x < need) s[i].x = need;
    }
    const over = s.length ? s[s.length - 1].x + s[s.length - 1].d / 2 + 12 - W : 0;
    if (over > 0) for (const h of s) h.x -= over;
    return s.flatMap(h => [
      { x: h.x, y: H / 2, d: h.d, ref: h.ref, what: h.what },
      ...(h.what === 'meter'
        ? [
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
          ].map(([a, b]) => ({ x: h.x + a * 19, y: H / 2 + b * 19, d: 3.2, ref: h.ref, what: 'meter screw' }))
        : []),
    ]);
  };
  const out: Panel[] = [
    {
      name: 'Top plate',
      w: W,
      h: D,
      holes: top.map(hole => ({ ...hole, x: hole.x - cx + W / 2, y: cy - hole.y + D / 2 })),
      note: 'Seen from above, front edge at the bottom.',
    },
  ];
  if (front.length) out.push({ name: 'Front apron', w: W, h: H, holes: lay(front), note: 'Seen from the front.' });
  if (back.length)
    out.push({
      name: 'Back apron',
      w: W,
      h: H,
      holes: lay(back).map(h => ({ ...h, x: W - h.x })),
      note: 'Seen from behind.',
    });
  return out;
}

function svgOf(ps: Panel[], name: string, inch: boolean) {
  const gap = 18,
    W = Math.max(...ps.map(panel => panel.w)) + 40,
    H = ps.reduce((a, panel) => a + panel.h + gap + 12, 0) + 46;
  let y = 22,
    h = '';
  for (const p of ps) {
    h += `<text x="20" y="${y - 4}" class="t">${esc(p.name)}, ${p.w} × ${p.h} mm</text><text x="${20 + p.w}" y="${y - 4}" class="n" text-anchor="end">${esc(p.note)}</text><rect x="20" y="${y}" width="${p.w}" height="${p.h}" class="pl"/>`;
    for (const hole of p.holes) {
      const X = 20 + hole.x,
        Y = y + hole.y,
        r = hole.d / 2;
      h += `<circle cx="${X}" cy="${Y}" r="${r}" class="ho"/><path d="M${X - r - 2} ${Y}H${X + r + 2}M${X} ${Y - r - 2}V${Y + r + 2}" class="cr"/>${hole.d >= 9 ? `<text x="${X}" y="${Y + r + 4.2}" class="n" text-anchor="middle">${esc(hole.ref)} ${inch ? frac(hole.d) : `⌀${hole.d}`}</text>` : ''}`;
    }
    y += p.h + gap + 12;
  }
  h += `<path d="M20 ${H - 16}h100M20 ${H - 18}v4M70 ${H - 17}v2M120 ${H - 18}v4" class="sc"/><text x="20" y="${H - 6}" class="n">100 mm: measure this after printing. It must be exactly 100 mm.</text>`;
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm" font-family="Lexend, 'Lexend Variable', Arial, sans-serif"><style>.pl{fill:#fff;stroke:#111;stroke-width:.4}.ho{fill:none;stroke:#111;stroke-width:.3}.cr{stroke:#c0392b;stroke-width:.2}.t{font-size:4px;font-weight:600;fill:#111}.n{font-size:2.6px;fill:#444}.sc{stroke:#111;stroke-width:.4;fill:none}</style><rect width="${W}" height="${H}" fill="#fff"/>${h}</svg>`,
    W,
    H,
    name,
  };
}

function dxfOf(ps: Panel[]) {
  const o: string[] = [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$INSUNITS',
    '70',
    '4',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
  ];
  let oy = 0;
  const line = (a: number, b: number, c: number, d: number, layer: string) =>
    o.push('0', 'LINE', '8', layer, '10', a.toFixed(3), '20', b.toFixed(3), '11', c.toFixed(3), '21', d.toFixed(3));
  for (const panel of ps) {
    const Y = (y: number) => oy + panel.h - y;
    line(0, Y(0), panel.w, Y(0), 'OUTLINE');
    line(panel.w, Y(0), panel.w, Y(panel.h), 'OUTLINE');
    line(panel.w, Y(panel.h), 0, Y(panel.h), 'OUTLINE');
    line(0, Y(panel.h), 0, Y(0), 'OUTLINE');
    for (const hole of panel.holes) {
      o.push(
        '0',
        'CIRCLE',
        '8',
        'HOLES',
        '10',
        hole.x.toFixed(3),
        '20',
        Y(hole.y).toFixed(3),
        '40',
        (hole.d / 2).toFixed(3),
      );
      o.push(
        '0',
        'TEXT',
        '8',
        'LABELS',
        '10',
        (hole.x + hole.d / 2 + 1).toFixed(3),
        '20',
        Y(hole.y).toFixed(3),
        '40',
        '2.5',
        '1',
        `${hole.ref} D${hole.d}`,
      );
    }
    o.push('0', 'TEXT', '8', 'LABELS', '10', '0', '20', (oy + panel.h + 3).toFixed(3), '40', '4', '1', panel.name);
    oy -= panel.h + 30;
  }
  o.push('0', 'ENDSEC', '0', 'EOF');
  return o.join('\n');
}

/** Opens the chassis drilling template. toDesign sends a panel to 3D Design as a part. */
export function chassisTemplate(circuit: Circuit, name: string, toDesign: (panel: Panel) => void) {
  const ps = panels(circuit);
  if (!ps.length) {
    toast('Nothing in this circuit mounts on a chassis yet: add tubes, transformers, pots or jacks.');
    return;
  }
  let inch = false;
  const dialog = cdlg(
    'Chassis drilling template',
    'chassis',
    '<div class="opts"><label class="chk"><input type="checkbox" data-inch> Hole sizes in inches</label><p class="note">Hole positions come from the 3D layout. Move parts in the 3D view to change them. Check sizes against your actual sockets and pots before drilling.</p></div><div class="paper"></div><table class="holes"></table>',
    `<button class="tb" data-print>${icon('print')}Print 1:1</button><button class="tb" data-svg>Save SVG</button><button class="tb" data-dxf>Save DXF</button><button class="tb" data-3d>${icon('solid')}Make a drilling jig in 3D Design</button>`,
  );
  const draw = () => {
    const s = svgOf(ps, name, inch);
    dialog.querySelector('.paper')!.innerHTML = s.svg;
    const rows = ps.flatMap(panel =>
      panel.holes
        .filter(hole => !/screw|bolt|tab/.test(hole.what))
        .map(
          hole =>
            `<tr><td>${esc(panel.name)}</td><td>${esc(hole.ref)}</td><td>${esc(hole.what)}</td><td>${hole.d} mm</td><td>${inchText(hole.d)} (${frac(hole.d)})</td></tr>`,
        ),
    );
    dialog.querySelector('.holes')!.innerHTML =
      `<thead><tr><th>Panel</th><th>For</th><th>What</th><th>Hole</th><th>Inches</th></tr></thead><tbody>${rows.join('')}</tbody>`;
  };
  dialog.addEventListener('change', e => {
    if ((e.target as HTMLInputElement).dataset.inch !== undefined) {
      inch = (e.target as HTMLInputElement).checked;
      draw();
    }
  });
  dialog.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    const s = svgOf(ps, name, inch);
    if (b.dataset.svg !== undefined) saveText(`${safeName(name)} chassis template.svg`, s.svg, 'image/svg+xml');
    else if (b.dataset.dxf !== undefined) saveText(`${safeName(name)} chassis.dxf`, dxfOf(ps), 'application/dxf');
    else if (b.dataset.print !== undefined)
      printHtml(
        `<!doctype html><html><head><meta charset="utf-8"><title>Chassis template</title><style>@page{size:${Math.max(216, s.W)}mm ${Math.max(279, s.H)}mm;margin:0}body{margin:0}svg{display:block}</style></head><body>${s.svg}</body></html>`,
      );
    else if (b.dataset['3d'] !== undefined) {
      dialog.close();
      toDesign(ps[0]);
    }
  });
  draw();
}
export type { Panel };
