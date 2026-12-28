# Data from the tube books

These scripts read scanned tube manuals and data sheets and produce three things the app uses:

| Output | Used for |
| --- | --- |
| `src/app/partlib-seed.json` | The part data that ships with the app: heater ratings, capacitances, maximum ratings, each with the books and pages it came from |
| `public/books/index.json` | The Books window's list of books and the pages that hold each tube's entry. Titles and page numbers only, no text from the books |
| `FurForm book text.kkbooks` (in the work folder) | The recognised text of every page, so the Books window can search them. It contains the books' text, so it is the user's to keep, not part of the app |

## Running it

```
python3 tools/books/pipeline.py            # everything: ocr, parse, merge, seed, index
python3 tools/books/pipeline.py merge seed # just some steps
```

Put the PDFs in `Books/` at the top of the project (subfolders are fine) or point `BOOKS_PDF_DIR` at them. Work
files go in `books-work/` (or `BOOKS_WORK`); both folders are ignored by git. Reading the pages is the slow part
(about three hours for 13,000 pages on two cores) and is resumable.

Needs Python 3, poppler-utils (`pdftoppm`, `pdfinfo`) and Tesseract with English, Russian and Spanish.

## How a value gets in

1. **ocr**: `ocrpage.sh` turns each page into text at 200 dpi.
2. **parse**: each book is read by the reader for its layout, listed in `data/parsers.json`:
   - `parse_rca.py` for RCA-style manuals: one entry per type, starting at its description line. Ratings are read
     only inside the MAXIMUM RATINGS block.
   - `parse_generic.py` for page-per-type books (Sylvania, Tung-Sol, Brimar and others).
   - `parse_ge.py` for GE Essential Characteristics tables.
3. **merge** (`merge.py`): a value is kept only when **two different books agree within 2%**, and it is inside the
   plausible range for that quantity. A whole number of 10 or more read without a decimal point might be a dropped
   point ("2.4" read as "24"), so it needs a second maker to confirm it, or three RCA editions for non-capacitance
   values. Where one entry covers several types with a column each, a lone value is dropped unless the columns are
   sections of one tube. The source names every book and page that agree.
4. **seed** (`build_seed.py`): `data/user_seed.json` (the user's own filled sheet) always wins; the agreed values
   fill the rest.
5. **index** (`build_books.py`): titles from `data/books.json`, page counts, and each tube's entry pages: pages a
   parser started an entry on, pages whose heading names the type, and one-tube data sheets.

Page numbers in sources are the printed page where a book's entries agree on one offset from the PDF page; for the
older RCA manuals, whose data sections have no page numbers, the PDF page. The app turns either back into the PDF
page the same way.

## Adding a book

1. Put the PDF in `Books/`.
2. Add its title to `data/books.json`, keyed by its file name without `.pdf`.
3. Add it to the right reader in `data/parsers.json` (and its language if not English).
4. Run the pipeline. Check `books-work/rep.json` and the CSV of book values before shipping.

A book's id in the app is its file name, so renaming a file means users add that book again.
