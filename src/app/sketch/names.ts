// Named sizes worked out, and sketch sizes tied to them brought up to date. No screen: see ../named.ts for the list.
import { evalExpr, namesIn } from '../../shared/expr';
import type { Entity } from '../../shared/types';
import { solve } from './solver';
import { isSize, type Constraint } from './constraints';

/** One named size as typed: its name and what it equals (a number, with units, or a sum of other names). */
export interface Named {
  name: string;
  expr: string;
}

/**
 * Works out every named size, in mm. Names can use each other in any order; one that can't be worked out (it uses a
 * name that isn't there, or goes round in a circle) is reported in `bad` with the reason.
 */
export function namedValues(list: Named[], bare = 1): { values: Record<string, number>; bad: Record<string, string> } {
  const values: Record<string, number> = {},
    bad: Record<string, string> = {};
  let left = list.filter(n => n.name);
  for (let pass = 0; pass <= list.length && left.length; pass++) {
    const still: Named[] = [];
    for (const n of left) {
      if (namesIn(n.expr).some(w => !(w in values))) {
        still.push(n);
        continue;
      }
      try {
        values[n.name.toLowerCase()] = evalExpr(n.expr, 1, values) * (/[a-z"']/i.test(n.expr) ? 1 : bare);
      } catch (e: any) {
        bad[n.name] = e.message;
      }
    }
    if (still.length === left.length) break;
    left = still;
  }
  for (const n of left)
    bad[n.name] = namesIn(n.expr).some(w => list.some(x => x.name.toLowerCase() === w))
      ? 'It goes round in a circle through other names'
      : `It uses a name that isn't there: ${namesIn(n.expr).find(w => !list.some(x => x.name.toLowerCase() === w))}`;
  return { values, bad };
}

/** The value a linked size rule should have now, or null if its expression can't be worked out. */
export function linkedValue(rule: Constraint, names: Record<string, number>, bare = 1): number | null {
  if (!isSize(rule) || !rule.x) return null;
  try {
    const v = evalExpr(rule.x, 1, names);
    return rule.t === 'angle' ? v : v * (/[a-z"']/i.test(rule.x) ? 1 : bare);
  } catch {
    return null;
  }
}

/** A sketch's rules and drawing with every linked size brought up to date. Unchanged if nothing moved. */
export function relinkSketch(
  ents: Entity[],
  rules: Constraint[],
  names: Record<string, number>,
  bare = 1,
): { ents: Entity[]; rules: Constraint[]; changed: boolean; failed: boolean } {
  let changed = false;
  const next = rules.map(r => {
    const v = linkedValue(r, names, bare);
    if (v === null || !isSize(r) || Math.abs(v - r.v) < 1e-9) return r;
    changed = true;
    return { ...r, v } as Constraint;
  });
  if (!changed) return { ents, rules, changed: false, failed: false };
  const s = solve(ents, next);
  return s.ok
    ? { ents: s.ents, rules: next, changed: true, failed: false }
    : { ents, rules, changed: false, failed: true };
}
