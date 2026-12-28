#!/usr/bin/env python3
"""Combine your filled sheet (always wins) with the values agreed between data books, for the app's shipped library;
and write the book values out as a sheet you can read through."""
import json, csv, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paths import DATA, WORK, REPO
user = json.load(open(os.path.join(DATA, 'user_seed.json'))); books = json.load(open(os.path.join(WORK, 'lib.json')))
out = {k: dict(v) for k, v in user.items()}; added = 0
for k, e in books.items():
    o = out.setdefault(k, {})
    for key, val in e.items():
        if key not in o: o[key] = val; added += 1
json.dump(out, open(os.path.join(REPO, 'src', 'app', 'partlib-seed.json'), 'w'))
LBL = {'cgk': 'Grid–cathode capacitance (pF)', 'cgp': 'Grid–plate capacitance (pF)', 'cpk': 'Plate–cathode capacitance (pF)', 'cin': 'Input capacitance (pF)', 'cout': 'Output capacitance (pF)', 'vh': 'Heater voltage (V)', 'ih': 'Heater current (A)', 'pa': 'Plate dissipation rating (W)', 'va': 'Plate voltage rating (V)', 'pg2': 'Screen dissipation rating (W)'}
with open(sys.argv[1], 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['part type', 'value name', 'key', 'value', 'source'])
    for k in sorted(books):
        for key, val in sorted(books[k].items()): w.writerow([k, LBL.get(key, key), key, val['v'], val['src']])
print('book values added', added, 'entries', len(out))
