#!/usr/bin/env python3
"""Builds the bookshelf from the OCR text.

  build_books.py <index.json out> <text pack out>

index.json ships with the app: book titles, file sizes, page counts, and for each tube type the pages that are
its entry in each book. It holds no text from the books. The text pack holds every page's recognised text; it is
delivered to the person and stays on their device.
"""
import glob, gzip, json, os, re, sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paths import DATA, PDFS as UP, WORK as HERE, labels, label_key
LABEL = labels()
CAT = {re.sub(r'[\s\-/.]', '', n.upper()) for n in json.load(open(os.path.join(DATA, 'catalogue_names.json')))}
norm = lambda s: re.sub(r'[\s\-/.]', '', s.upper())

# tube-type shapes: American (6L6GC, 12AX7A, 5U4GB, 0A2), European (EL34, ECC83, KT88, PCL86), Russian (6N1P)
AM = re.compile(r'^\d{1,2}[A-Z]{1,3}\d{1,2}[A-Z]{0,4}$')
EU = re.compile(r'^(?:[A-Z]{2,4}\d{2,4}[A-Z]?|KT\d{2,3}[A-Z]?)$')
FOUR = re.compile(r'^\d{3,4}[A-Z]{0,2}$')  # 300B, 6189, 7044: only when the catalogue or an entry knows them
def shape(t):
    if t in CAT: return True
    return bool(AM.match(t) or EU.match(t))

def files():
    out = {}
    for root, _, names in os.walk(UP):  # subfolders too
        for f in names:
            if f.lower().endswith('.pdf'): out[f[:-4]] = os.path.relpath(os.path.join(root, f), UP)
    return out

SINGLE_BY_KEY = {  # one-tube sheets: the whole file is that tube's data sheet
    'pt15_triode': ['PT15'], '829B_curves1': ['829B'], '7236_TS': ['7236'],
    '6AS7G_CH': ['6AS7G', '6AS7'], '7044_GE': ['7044'], 'we300a_b': ['300A', '300B'],
    '814_triode': ['814'], '6189_GE': ['6189'], '8950': ['8950'], '5998_TS': ['5998'],
    'Kenrad6L7': ['6L7'],
}

def main(idx_out, pack_out):
    fs = files(); books = []; pack = {}; hits = defaultdict(dict)  # type -> {(book, page): rank}
    rec_pages = defaultdict(set); offs = defaultdict(list)
    for rf in glob.glob(f'{HERE}/rec_*.jsonl'):
        for l in open(rf):
            r = json.loads(l); b = r['book']
            for t in r.get('types', []): rec_pages[(norm(t))].add((b, r['pdfpage']))
            if r.get('page'): offs[b].append(r['pdfpage'] - r['page'])
    stems = sorted(os.listdir(f'{HERE}/ocr'), key=lambda s: LABEL.get(s, s))
    seen_any = defaultdict(int)
    texts = {}
    for s in stems:
        pages = sorted(glob.glob(f'{HERE}/ocr/{s}/p*.txt'))
        if not pages: continue
        n = max(int(os.path.basename(p)[1:5]) for p in pages)
        tx = [''] * n
        for p in pages: tx[int(os.path.basename(p)[1:5]) - 1] = open(p, errors='replace').read().strip()
        texts[s] = tx
        for pg, t in enumerate(tx, 1):
            for tok in set(norm(x) for x in re.findall(r'[A-Za-z0-9][A-Za-z0-9\-]{1,9}', t)): seen_any[tok] += 1
    for bi, s in enumerate(stems):
        if s not in texts: continue
        f = fs.get(s); size = os.path.getsize(f'{UP}/{f}') if f else 0
        import subprocess
        try: total = int(re.search(r'Pages:\s+(\d+)', subprocess.run(['pdfinfo', f'{UP}/{f}'], capture_output=True, text=True).stdout).group(1))
        except Exception: total = len(texts[s])
        # printed page -> PDF page: the offset most entries agree on (scanned manuals keep one offset through the data section)
        from collections import Counter
        cnt = Counter(offs.get(s, []))
        o2 = cnt.most_common(1)[0][0] if cnt and cnt.most_common(1)[0][1] >= 20 and cnt.most_common(1)[0][1] >= 0.6 * sum(cnt.values()) else 0
        orig = re.sub(r'^[0-9a-f]{8}-', '', os.path.basename(f)) if f else s + '.pdf'
        books.append({'id': s, 't': LABEL.get(s, s), 'file': orig, 'bytes': size, 'pages': total, 'read': len(texts[s]), 'off': o2})
        pack[s] = texts[s]
        for pg, t in enumerate(texts[s], 1):
            lines = [l for l in t.split('\n') if len(re.sub(r'\W', '', l)) >= 3][:8]
            for tok in set(norm(x) for x in re.findall(r'[A-Za-z0-9][A-Za-z0-9\-]{1,9}', ' '.join(lines))):
                if not shape(tok) or (tok not in CAT and seen_any[tok] < 3): continue
                k = (s, pg); hits[tok][k] = min(hits[tok].get(k, 9), 1)
    for t, ps in rec_pages.items():
        for (b, pg) in ps:
            if b in texts: hits[t][(b, pg)] = 0
    for s in texts:
        ts = SINGLE_BY_KEY.get(label_key(s))
        if ts:
            for t in ts: hits[norm(t)][(s, 1)] = 0
    ids = {b['id']: i for i, b in enumerate(books)}
    types = {}
    for t, d in hits.items():
        l = sorted(((r, ids[b], p) for (b, p), r in d.items() if b in ids), key=lambda x: (x[0], x[1], x[2]))
        # a run of neighbouring pages in one book is one entry: keep its first page
        keep = []; last = {}
        for r, b, p in l:
            if b in last and abs(p - last[b]) <= 1 and r >= 1: continue
            last[b] = p; keep.append([b, p, r])
        if keep: types[t] = keep[:40]
    json.dump({'v': 1, 'books': books, 'types': types}, open(idx_out, 'w'), separators=(',', ':'))
    with gzip.open(pack_out, 'wt', compresslevel=9) as g:
        json.dump({'kind': 'kittykad-books', 'v': 1, 'books': pack}, g, separators=(',', ':'), ensure_ascii=False)
    print(len(books), 'books', len(types), 'types', sum(len(v) for v in types.values()), 'entries;', os.path.getsize(idx_out) // 1024, 'KB index,', os.path.getsize(pack_out) // 1024, 'KB text')

if __name__ == '__main__': main(*sys.argv[1:3])
