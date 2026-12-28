#!/usr/bin/env python3
"""Pull per-type data from data books laid out a type (or a few pages) at a time: Sylvania, GE, Tung-Sol, Raytheon and kin.
The type on a page is the first catalogue tube name in its top lines; a page with none continues the type before it.
Usage: parse_generic.py <ocr dir> <book label> > records.jsonl"""
import sys, os, re, json
D, BOOK = sys.argv[1], sys.argv[2]
CAT = set(json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data', 'catalogue_names.json'))))
NUM = r'(\d+(?:[.,]\d+)?)'
TOK = re.compile(r'(?<![\w.])([0-9]{1,2}[A-Z]{1,3}[0-9]{1,3}[A-Z]{0,3}(?:-[A-Z]{1,2})?|[0-9]{4}[A-Z]?|[A-Z]{2,4}[0-9]{2,4}[A-Z]?)(?![\w])')
def num(s): return float(s.replace(',', '.'))
def fix(t): return ('5' + t[1:]) if re.match(r'^S[A-Z]', t) else t

UNIT = re.compile(r'^\W*(Triode|Pentode|Tetrode|Beam[- ]Power|Diode|Rectifier)\s+(Unit|Section|Units|Sections)\b', re.I)
def kind_of(text):
    t = text.upper(); ks = []
    if re.search(r'TRIODE', t): ks.append('triode')
    if re.search(r'PENTODE|TETRODE|BEAM[- ]POWER', t): ks.append('pentode')
    if re.search(r'RECTIFIER|DIODE', t) and not ks: ks.append('tdiode')
    return ks

pages = sorted(f for f in os.listdir(D) if f.endswith('.txt'))
recs, cur = [], None
def flush():
    if cur and (cur['units'] or 'vh' in cur): recs.append(cur)
for f in pages:
    pg = int(f[1:5]); raw = open(os.path.join(D, f), errors='replace').read()
    raw = re.sub(r'[()/,]', ' ', raw[:400]) + raw[400:]  # glued names like (1H66)IB5/25S
    raw = re.sub(r'(?<![A-Za-z0-9])[Il](?=[A-Z]\d)', '1', raw)  # OCR reads a leading 1 as I or l
    lines = raw.split('\n')
    top = ' '.join(lines[:10])
    found = []
    for m in TOK.finditer(top):
        t = fix(m.group(1))
        if t in CAT and t not in found: found.append(t)
    if not found:  # otherwise the catalogue type named most often on the page, if it's named at least twice
        cnt = {}
        for m in TOK.finditer('\n'.join(lines)):
            t = fix(m.group(1))
            if t in CAT: cnt[t] = cnt.get(t, 0) + 1
        best = sorted(cnt.items(), key=lambda x: -x[1])
        if best and best[0][1] >= 2: found = [best[0][0]]
    cont = re.search(r"cont'?d|continued", top, re.I)
    if found and not (cont and cur and found[0] in cur['types']):
        flush(); cur = {'book': BOOK, 'pdfpage': pg, 'page': pg, 'types': found[:4], 'kinds': kind_of(' '.join(lines[:40])), 'units': {}}
        cap = False; unit = None
    if not cur: continue
    text = '\n'.join(lines)
    if 'vh' not in cur:
        mv = re.search(r'(?:Heater|Filament)\s+Voltage[^\n]*?' + NUM + r'\s*(?:Volts|V\b)', text, re.I)
        mi = re.search(r'(?:Heater|Filament)\s+Current[^\n]*?' + NUM + r'\s*(Amp|A\b|Ma\b|mA)', text, re.I)
        if not (mv and mi):  # Tung-Sol style: HEATER (or FILAMENT) on one line, "6.3 VOLTS 0.45 AMPERE" on the next
            m3 = re.search(r'(?:HEATER|FILAMENT)[^\n]*\n?[^\n]*?' + NUM + r'\s*VOLTS?\s+' + NUM + r'\s*(AMPERES?|AMP|MA\.?)', text, re.I)
            if m3:
                ma = m3.group(3).upper().startswith('MA'); cur['vh'] = num(m3.group(1)); cur['ih'] = num(m3.group(2)) / (1000 if ma else 1); cur['vh_raw'] = m3.group(1); cur['ih_raw'] = 'mA' if ma else m3.group(2)
        if mv and mi:
            ih = num(mi.group(1)) / (1000 if mi.group(2).lower().startswith('m') else 1)
            cur['vh'] = num(mv.group(1)); cur['ih'] = ih; cur['vh_raw'] = mv.group(1); cur['ih_raw'] = 'mA' if mi.group(2).lower().startswith('m') else mi.group(1)
    for l in lines:
        u = UNIT.match(l)
        if u: w = u.group(1).lower(); unit = 'triode' if 'triode' in w else 'tdiode' if ('diode' in w or 'rect' in w) else 'pentode'
        if re.search(r'Interelectrode Capacitances|Capacitances', l, re.I): cap = True; continue
        if cap and re.search(r'TYPICAL|OPERATION|CHARACTERISTICS|RATINGS|APPLICATION', l): cap = False
        k = unit or (cur['kinds'][0] if len(cur['kinds']) == 1 else None)
        if not k: continue
        U = cur['units'].setdefault(k, {})
        low = l.lower()
        if cap:
            body = re.sub(r'\([^)]*\)', ' ', l)  # electrode symbols in brackets, like (G1)
            ns = re.findall(r'(?<![\w.])(\d*\.\d+|\d+)(?![\w.])', body)
            if not ns: continue
            raw = ns[-1]; v = float(raw); mx = bool(re.search(r'max', low))
            key = None
            if re.search(r'grid(?:\s*#?\s*no\.?\s*1|\s*1)?\s+to\s+plate', low): key = 'cgp'
            elif re.match(r'^\W*(input|(?:control\s+)?grid(?:\s*no\.?\s*1)?\s+to\s+(?:cathode|all))', low): key = 'cgk' if k == 'triode' else 'cin'
            elif re.match(r'^\W*(output|plate\s+to\s+(?:cathode|all))', low): key = 'cpk' if k == 'triode' else 'cout'
            if key and key not in U: U[key] = v; U[key + '_max'] = mx; U[key + '_raw'] = raw
            continue
        if re.search(r'plate\s+dissipation', low) and 'pa' not in U:
            m2 = re.search(NUM + r'\s*(?:max\.?\s*)?watts?', l, re.I)
            if m2: U['pa'] = num(m2.group(1)); U['pa_raw'] = m2.group(1)
        elif re.search(r'screen\s+dissipation|grid\s*no\.?\s*2.{0,15}dissipation', low) and 'pg2' not in U:
            m2 = re.search(NUM + r'\s*(?:max\.?\s*)?watts?', l, re.I)
            if m2: U['pg2'] = num(m2.group(1)); U['pg2_raw'] = m2.group(1)
        elif re.search(r'^\W*(maximum\s+)?(dc\s+)?plate\s+voltage', low) and 'va' not in U and re.search(r'maximum|max', low + top.lower()):
            m2 = re.search(NUM + r'\s*volts', l, re.I)
            if m2 and re.search(r'maximum', low): U['va'] = num(m2.group(1))
flush()
for r in recs: print(json.dumps(r))
