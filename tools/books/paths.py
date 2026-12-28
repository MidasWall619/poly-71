"""Where the book pipeline reads and writes. Override with environment variables.

BOOKS_PDF_DIR  the PDFs (default: the Books folder at the top of the project)
BOOKS_WORK     scratch space for page text and records, about 60 MB (default: books-work at the top of the project)
"""
import os, re

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
DATA = os.path.join(HERE, 'data')
PDFS = os.environ.get('BOOKS_PDF_DIR', os.path.join(REPO, 'Books'))
WORK = os.environ.get('BOOKS_WORK', os.path.join(REPO, 'books-work'))
OCR = os.path.join(WORK, 'ocr')

def label_key(stem: str) -> str:
    """A book's key in data/books.json: its file name without extension, less any 8-character upload prefix."""
    return re.sub(r'^[0-9a-f]{8}-', '', stem)

def labels() -> dict:
    """Book titles by file stem, for every stem under OCR."""
    import json
    by_key = json.load(open(os.path.join(DATA, 'books.json')))
    out = {}
    if os.path.isdir(OCR):
        for stem in os.listdir(OCR):
            if label_key(stem) in by_key: out[stem] = by_key[label_key(stem)]
    return out
