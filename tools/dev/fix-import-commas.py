#!/usr/bin/env python3
"""Repairs import lists that the TypeScript "Move to file" refactoring sometimes leaves without a comma
(a known quirk when it appends to a multi-line import). Rebuilds each `import { … } from` list cleanly.
    python3 tools/dev/fix-import-commas.py <file.ts> ..."""
import re, sys
pat = re.compile(r'import(\s+type)?\s*\{([^}]*)\}\s*from', re.S)
for f in sys.argv[1:]:
    s = open(f).read()
    def fix(m):
        names = [n.strip() for n in re.split(r'[,\n]', m.group(2)) if n.strip()]
        seen = []
        for n in names:
            if n not in seen: seen.append(n)
        return f"import{m.group(1) or ''} {{ {', '.join(seen)} }} from"
    t = pat.sub(fix, s)
    if t != s: open(f, 'w').write(t); print('fixed', f)

# also drop repeated identical import lines (the refactoring repeats namespace imports)
for f in sys.argv[1:]:
    lines = open(f).read().split('\n'); seen = set(); out = []
    for l in lines:
        if l.startswith('import ') and l.rstrip().endswith(';'):
            if l in seen: continue
            seen.add(l)
        out.append(l)
    if len(out) != len(lines): open(f, 'w').write('\n'.join(out)); print('deduplicated', f)
