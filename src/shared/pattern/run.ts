// A part's surface to a whole pattern in one go: cut, flatten every panel, lay them out. Run in the kernel's worker.
import { cutPanels, flattenPanel, weld, type Panel, type SeamPlan, type V3 } from './flatten';
import { layOut, type PatternOptions, type Sheet } from './layout';

export interface PatternResult {
  sheet: Sheet;
  /** Seam lines on the part, in its own space: pairs of points. */
  seams: number[];
  /** Middle of each panel on the part (to say which one was clicked in the preview). */
  middles: V3[];
  /** Panels that couldn't be laid flat, and why. */
  problems: string[];
  /** How finely the surface was split, mm. */
  fine: number;
}

/** pos and tri: the part's drawn surface (corners may repeat). */
export function makePattern(a: {
  pos: ArrayLike<number>;
  tri: ArrayLike<number>;
  plan: SeamPlan;
  opts: PatternOptions;
}): PatternResult {
  const s = weld(a.pos, a.tri);
  let lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < s.pos.length; i += 3)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], s.pos[i + k]);
      hi[k] = Math.max(hi[k], s.pos[i + k]);
    }
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]),
    // fine enough for smooth outlines; much finer only makes the flattening slow
    fine = Math.min(20, Math.max(1.5, size / 75)),
    cut = cutPanels(s, a.plan, fine),
    panels: Panel[] = [],
    middles: V3[] = [],
    problems: string[] = [];
  void lo;
  void hi;
  for (let i = 0; i < cut.count; i++) {
    try {
      const p = flattenPanel(cut, i);
      panels.push(p);
      let c: V3 = [0, 0, 0];
      for (const q of p.p3) c = [c[0] + q[0] / p.p3.length, c[1] + q[1] / p.p3.length, c[2] + q[2] / p.p3.length];
      middles.push(c);
    } catch (e: any) {
      problems.push(e?.message || String(e));
    }
  }
  const seams: number[] = [];
  for (const k of cut.seams) {
    const x = Math.floor(k / 4294967296),
      y = k - x * 4294967296;
    seams.push(
      cut.surf.pos[x * 3],
      cut.surf.pos[x * 3 + 1],
      cut.surf.pos[x * 3 + 2],
      cut.surf.pos[y * 3],
      cut.surf.pos[y * 3 + 1],
      cut.surf.pos[y * 3 + 2],
    );
  }
  const sheet = panels.length ? layOut(panels, a.opts) : { pieces: [], width: 140, height: 60, mismatch: [] };
  // the preview needs the middles in the order of the pieces' panels
  return { sheet, seams, middles, problems, fine };
}
