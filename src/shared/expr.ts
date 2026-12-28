// Number entry that understands sums and units: "40", "1/4in", "25.4*2", "3cm + 2".
const UNIT: Record<string, number> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
  '"': 25.4,
  ft: 304.8,
  "'": 304.8,
  deg: 1,
  '°': 1,
};

/** Words that can't be names, because they mean something already (units, and x for "times"). */
export const RESERVED = new Set(['mm', 'cm', 'm', 'in', 'ft', 'deg', 'x']);
/** Whether a name can be used for a named size: a letter first, then letters, digits or _, and not a unit. */
export const validName = (n: string) => /^[a-z_][a-z0-9_]*$/i.test(n) && !RESERVED.has(n.toLowerCase());
let namedNow: () => Record<string, number> = () => ({});
/** Tells number entry where to look up named sizes (in mm), so "width/2" works in every box. */
export function setNames(f: () => Record<string, number>) {
  namedNow = f;
}
/** The named sizes used in a typed value, if any (lower case). */
export function namesIn(src: string): string[] {
  return (src.toLowerCase().match(/[a-z_][a-z0-9_]*/g) ?? []).filter(w => !RESERVED.has(w) && !/^\d/.test(w));
}

/**
 * Works out typed sums with units ("1/4in", "25.4*2", "3cm + 2") in the given unit. Named sizes ("width/2") come
 * from `names` (in mm), by default the design's own. Throws on nonsense.
 */
export function evalExpr(src: string, unit = 1, names: Record<string, number> = namedNow()): number {
  const lower: Record<string, number> = {};
  for (const k in names) lower[k.toLowerCase()] = names[k];
  const s = src.trim().toLowerCase();
  let i = 0;
  let sawUnit = false;
  const ws = () => {
    while (s[i] === ' ') i++;
  };
  const fail = (): never => {
    throw new Error(`"${src}" isn't a number`);
  };
  function atom(): number {
    ws();
    if (s[i] === '-') {
      i++;
      return -atom();
    }
    if (s[i] === '+') {
      i++;
      return atom();
    }
    if (s[i] === '(') {
      i++;
      const v = sum();
      ws();
      if (s[i++] !== ')') fail();
      return v;
    }
    const word = /^[a-z_][a-z0-9_]*/.exec(s.slice(i));
    if (word && !RESERVED.has(word[0])) {
      if (!(word[0] in lower)) throw new Error(`There is no named size called "${word[0]}"`);
      i += word[0].length;
      sawUnit = true;
      return lower[word[0]] / unit;
    }
    const match = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (!match) return fail();
    i += match[0].length;
    return +match[0];
  }
  function withUnit(v: number): number {
    ws();
    const match = /^(mm|cm|deg|ft|in|m|"|'|°)/.exec(s.slice(i));
    if (match) {
      i += match[0].length;
      sawUnit = true;
      return (v * UNIT[match[0]]) / unit;
    }
    return v;
  }
  function prod(): number {
    let v = withUnit(atom());
    for (;;) {
      ws();
      const o = s[i];
      if (o === '*' || o === 'x') {
        i++;
        v *= withUnit(atom());
      } else if (o === '/') {
        i++;
        const d = atom();
        if (!d) fail();
        v = withUnit(v / d);
      } else return v;
    }
  }
  function sum(): number {
    let v = prod();
    for (;;) {
      ws();
      const o = s[i];
      if (o === '+') {
        i++;
        v += prod();
      } else if (o === '-') {
        i++;
        v -= prod();
      } else return v;
    }
  }
  const v = sum();
  ws();
  if (i < s.length || !isFinite(v)) fail();
  void sawUnit;
  return v;
}
