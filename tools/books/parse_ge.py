#!/usr/bin/env python3
"""GE Essential Characteristics: one table row per type. Columns: type | classification | base | outline | filament volts |
filament amps | max plate watts | max plate volts | max screen volts | input | output | grid-plate capacitance.
OCR loses decimal points here, so a field is used only when it parses cleanly; the agreement rule does the rest."""
import sys, os, re, json
D, BOOK = sys.argv[1], sys.argv[2]
CAT = set(json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data', 'catalogue_names.json'))))
def kinds(c):
    c = c.upper(); k = []
    if 'TRIODE' in c: k.append('triode')
    if re.search('PENTODE|TETRODE|BEAM', c): k.append('pentode')
    if re.search('RECTIFIER', c) and not k: k.append('tdiode')
    return k
recs = []
for f in sorted(x for x in os.listdir(D) if x.endswith('.txt')):
    pg = int(f[1:5])
    for l in open(os.path.join(D, f), errors='replace'):
        cells = [c.strip() for c in re.split(r'\s*[|\[\]{}]\s*', l.strip()) if c.strip()]
        if len(cells) < 8: continue
        t = re.sub(r'[_—\-\s]+$', '', cells[0]).replace(' ', '')
        t = ('5' + t[1:]) if re.match(r'^S[A-Z]', t) else t
        if t not in CAT: continue
        ks = kinds(cells[1])
        if len(ks) != 1: continue  # multi-section rows put several units in one cell: skip
        nums = []
        for c in cells[2:]:
            m = re.fullmatch(r'(\d+\.\d+|\d+)\s*[@a]?', c)
            nums.append(c if m else None)
        # filament volts, amps, watts, volts, screen, in, out, gp: take from the right end, which is stable
        vals = [c for c in cells[-8:]]
        def f(c):
            m = re.fullmatch(r'(\d*\.\d+|\d+)', c.replace(',', '.').rstrip('@a'))
            return (float(m.group(1)), m.group(1)) if m else (None, None)
        fv, fa, w, v, s, ci, co, cg = [f(c) for c in vals]
        U = {}
        k = ks[0]
        if w[0] is not None and '.' in w[1]: U['pa'] = w[0]; U['pa_raw'] = w[1]
        if v[0] is not None and 20 <= v[0] <= 5000: U['va'] = v[0]
        for key, val in (('cgk' if k == 'triode' else 'cin', ci), ('cpk' if k == 'triode' else 'cout', co), ('cgp', cg)):
            if val[0] is not None and '.' in val[1]: U[key] = val[0]; U[key + '_raw'] = val[1]
        r = {'book': BOOK, 'pdfpage': pg, 'page': pg, 'types': [t], 'kinds': ks, 'units': {k: U}}
        if fv[0] is not None and fa[0] is not None and '.' in fv[1] and '.' in fa[1]: r['vh'] = fv[0]; r['ih'] = fa[0]; r['vh_raw'] = fv[1]; r['ih_raw'] = fa[1]
        if U or 'vh' in r: recs.append(r)
for r in recs: print(json.dumps(r))
