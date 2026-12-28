#!/usr/bin/env python3
"""Rebuilds everything FurForm takes from the tube data books, from the PDFs.

    python3 tools/books/pipeline.py            # all steps
    python3 tools/books/pipeline.py ocr        # one step: ocr, parse, merge, seed, index

Steps:
  ocr    every page to text with Tesseract (200 dpi, grayscale). Resumable: finished pages are skipped. About 70
         pages a minute on two cores; the 68 books (13,074 pages) take about three hours.
  parse  each book's text to records (types, heater, capacitances, maximum ratings, page), with the reader that
         suits its layout (data/parsers.json)
  merge  keeps a value only when two different books agree within 2% (see merge.py for the full rules)
  seed   combines data/user_seed.json (the user's own filled sheet, which always wins) with the agreed values into
         src/app/partlib-seed.json, and writes a sheet of the book values to read through
  index  public/books/index.json (titles and each tube's pages, no text) and the text file for the Books window

Needs: python3, poppler-utils (pdftoppm, pdfinfo) and tesseract with the eng, rus and spa languages.
Paths: see paths.py (BOOKS_PDF_DIR, BOOKS_WORK).
"""
import glob, json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paths import HERE, DATA, PDFS, WORK, OCR, REPO, label_key

PARSERS = json.load(open(os.path.join(DATA, 'parsers.json')))
run = lambda *a, **k: subprocess.run(a, check=True, **k)


def pdfs():
    """Every PDF under the PDF folder: (stem, path)."""
    for root, _, names in os.walk(PDFS):
        for f in sorted(names):
            if f.lower().endswith('.pdf'): yield f[:-4], os.path.join(root, f)


def ocr():
    jobs = []
    for stem, path in pdfs():
        pages = int(subprocess.run(['pdfinfo', path], capture_output=True, text=True).stdout.split('Pages:')[1].split()[0])
        lang = PARSERS['languages'].get(label_key(stem), 'eng')
        out = os.path.join(OCR, stem)
        os.makedirs(out, exist_ok=True)
        jobs += [(path, str(p), out, lang) for p in range(1, pages + 1)]
    print(f'{len(jobs)} pages')
    env = {**os.environ, 'OMP_THREAD_LIMIT': '1'}
    with ThreadPoolExecutor(os.cpu_count() or 2) as pool:
        for i, _ in enumerate(pool.map(lambda j: subprocess.run([os.path.join(HERE, 'ocrpage.sh'), *j], env=env), jobs)):
            if i % 500 == 0: print(f'  {i} pages done')


def parse():
    for stem in sorted(os.listdir(OCR)):
        key, src = label_key(stem), os.path.join(OCR, stem)
        for kind, script, prefix in (('rca', 'parse_rca.py', 'rec_'), ('generic', 'parse_generic.py', 'rec_g_'), ('ge', 'parse_ge.py', 'rec_ge_')):
            if key in PARSERS[kind]:
                with open(os.path.join(WORK, f'{prefix}{stem}.jsonl'), 'w') as out:
                    run('python3', os.path.join(HERE, script), src, stem, stdout=out)


def merge():
    run('python3', os.path.join(HERE, 'merge.py'), os.path.join(WORK, 'lib.json'), os.path.join(WORK, 'rep.json'), *sorted(glob.glob(os.path.join(WORK, 'rec_*.jsonl'))))


def seed():
    run('python3', os.path.join(HERE, 'build_seed.py'), os.path.join(WORK, 'FurForm tube data from the books.csv'))


def index():
    run('python3', os.path.join(HERE, 'build_books.py'), os.path.join(REPO, 'public', 'books', 'index.json'), os.path.join(WORK, 'FurForm book text.kkbooks'))


STEPS = {'ocr': ocr, 'parse': parse, 'merge': merge, 'seed': seed, 'index': index}
if __name__ == '__main__':
    os.makedirs(OCR, exist_ok=True)
    for name in sys.argv[1:] or STEPS:
        print(f'== {name}')
        STEPS[name]()
