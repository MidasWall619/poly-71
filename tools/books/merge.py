#!/usr/bin/env python3
"""Merge per-book records into the part library. A value is kept only when two different books agree on it
(within 2%), so a misread digit in one scan can't get in; the source names every book and page that agree.
Usage: merge.py out.json report.json rec1.jsonl rec2.jsonl ..."""
import sys, json, re, collections, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paths import DATA, labels

OUT, REP, files = sys.argv[1], sys.argv[2], sys.argv[3:]
cat = set(json.load(open(os.path.join(DATA, 'catalogue_names.json'))))
recs = [json.loads(l) for f in files for l in open(f)]
LABEL = labels()
# plausible ranges: anything outside is a misread
RANGE = {'cgk': (0.3, 40), 'cpk': (0.05, 30), 'cgp': (0.0005, 20), 'cin': (0.5, 60), 'cout': (0.3, 40), 'vh': (0.6, 120), 'ih': (0.01, 25), 'pa': (0.05, 2000), 'va': (10, 20000), 'pg2': (0.05, 200)}

def norm(t): return t.upper().replace(' ', '')
RCA = lambda b: bool(re.search(r'RC|R10|REF_BOOK', b, re.I))
def doubt(key, v, raw):
    # a whole number of 10 or more, read where a decimal point might have been dropped: wants a second, differently printed source
    if key == 'va' or raw is None or not isinstance(raw, str): return False
    return '.' not in raw and ',' not in raw and v >= 10

seen_by_book = collections.defaultdict(set)
for r in recs:
    for t in r['types']: seen_by_book[norm(t)].add(r['book'])
valid = {t for t, b in seen_by_book.items() if t in cat or (len(b) >= 2 and not re.match(r'^\d+[A-Z]?$', t))}

# printed page numbers: only where a book's entries agree on one offset from the PDF page (the older manuals' data
# sections have no page numbers, so for those the PDF page is cited). The Books window uses the same rule.
OFF = {}
for b in {r['book'] for r in recs}:
    c = collections.Counter(r['pdfpage'] - r['page'] for r in recs if r['book'] == b and r.get('page'))
    if c and c.most_common(1)[0][1] >= 20 and c.most_common(1)[0][1] >= 0.6 * sum(c.values()): OFF[b] = c.most_common(1)[0][0]
obs = collections.defaultdict(list)  # (kind, type, key) -> [(value, book, page, max)]
for r in recs:
    page = r['pdfpage'] - OFF.get(r['book'], 0)
    for t in r['types']:
        T = norm(t)
        if T not in valid: continue
        kinds = list(r['units'].keys()) or r['kinds']
        for k, U in r['units'].items():
            for key, v in U.items():
                if key.endswith('_max') or key.endswith('_raw') or key not in RANGE: continue
                lo, hi = RANGE[key]
                if not (lo <= v <= hi): continue
                if key == 'pg2' and U.get('pa') and v > U['pa']: continue
                obs[(k, T, key)].append((v, r['book'], page, U.get(key + '_max', False), doubt(key, v, U.get(key + '_raw'))))
        if 'vh' in r and 'ih' in r:
            for k in kinds or []:
                if RANGE['vh'][0] <= r['vh'] <= RANGE['vh'][1] and RANGE['ih'][0] <= r['ih'] <= RANGE['ih'][1]:
                    obs[(k, T, 'vhih')].append(((r['vh'], r['ih']), r['book'], page, False, doubt('vh', r['vh'], r.get('vh_raw')) or doubt('ih', r['ih'], r.get('ih_raw'))))

lib, held, kept = {}, collections.Counter(), collections.Counter()
def close(a, b):
    if isinstance(a, tuple): return all(close(x, y) for x, y in zip(a, b))
    return abs(a - b) <= 0.02 * max(abs(a), abs(b)) + 1e-12

for (k, T, key), L in obs.items():
    # cluster by value; a cluster needs two different books
    best = None
    for v, *_ in L:
        grp = [o for o in L if close(o[0], v)]
        books = {o[1] for o in grp}
        if len(books) < 2: continue
        # all reads unsure and all from one family of reprints: one misprint-free source isn't enough to rule out the same misread
        if all(o[4] for o in grp) and all(RCA(o[1]) for o in grp) and (len(books) < 3 or key in ('cgk', 'cpk', 'cgp', 'cin', 'cout')): continue
        if best is None or len(books) > len(best[1]): best = (v, books, grp)
    if not best: held[key] += 1; continue
    v, books, grp = best
    first = {}
    for o in grp: first.setdefault(o[1], o[2])
    src = '; '.join(f"{LABEL.get(b, b)}, p. {p}" for b, p in sorted(first.items(), key=lambda x: LABEL.get(x[0], x[0])))
    mx = any(o[3] for o in grp)
    e = lib.setdefault(f'{k}|{T}', {})
    if key == 'vhih':
        e['vh'] = {'v': v[0], 'src': src}; e['ih'] = {'v': v[1], 'src': src}; kept['vh'] += 1
    else:
        e[key] = {'v': v, 'src': src + (' (listed as a maximum)' if mx else '')}; kept[key] += 1
json.dump(lib, open(OUT, 'w'))
json.dump({'types': len({x.split('|')[1] for x in lib}), 'entries': len(lib), 'kept': kept, 'held_single_or_disagreeing': held, 'records': len(recs)}, open(REP, 'w'), indent=1)
print(open(REP).read())
