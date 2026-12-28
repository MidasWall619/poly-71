#!/usr/bin/env python3
"""Pull per-type data from the OCR text of an RCA-style tube manual (one description block per type).
Usage: parse_rca.py <ocr dir> <book label> > records.jsonl
Each record: types, kinds by unit, heater, interelectrode capacitances, maximum ratings, outline code, printed page."""
import sys, os, re, json

D = sys.argv[1]; BOOK = sys.argv[2]
NUM = r'(\d+(?:[.,]\d+)?)'
# a tube type: digits then letters then digits, optional suffix letters; OCR often reads a leading 5 as S
TYPE = re.compile(r'(?<![\w.])((?:\d{1,2}|S)[A-Z]{1,3}\d{1,3}[A-Z]{0,3}(?:-[A-Z]{1,2})?|\d{3,4}[A-Z]?|[A-Z]{2,3}\d{2,4}[A-Z]?)(?![\w])')
DESC = re.compile(r'\b(type used|types used|type for use|type designed|type intended|type tube used)\b|^\W{0,3}(Glass|Metal|Miniature|Sub-?miniature|Novar|Compactron|Nuvistor|Magnoval|Lock-in|Loctal|Duodecar|Ceramic|Pencil|Nine-pin|Seven-pin)\b.{0,60}\btypes?\b.{0,80}\b(used|designed|intended)\b', re.I)

def num(s):
    return float(s.replace(',', '.'))

def fix_type(t):
    if t.startswith('S') and len(t) > 1 and t[1].isalpha(): t = '5' + t[1:]
    return t.replace('O', '0') if re.match(r'^\d+O', t) else t

pages = sorted(f for f in os.listdir(D) if f.endswith('.txt'))
lines = []  # (pdf page, printed page, text)
for f in pages:
    pg = int(f[1:5]); txt = open(os.path.join(D, f), errors='replace').read().split('\n')
    printed = None
    for l in txt[:3] + txt[-3:]:
        m = re.search(r'(?:^|\s)(\d{1,4})\s*$', l.strip()) or re.match(r'^\s*(\d{1,4})\s', l)
        if m and re.search(r'[A-Za-z]{4}', l): printed = int(m.group(1)); break
    for l in txt: lines.append((pg, printed, l))

KINDWORDS = [('triode', re.compile(r'TRIODE', re.I)), ('pentode', re.compile(r'PENTODE|TETRODE|BEAM[- ]POWER|BEAM POWER', re.I)), ('tdiode', re.compile(r'RECTIFIER|DIODE', re.I))]

starts = [i for i, (_, _, l) in enumerate(lines) if DESC.search(l)]
recs = []
for si, s in enumerate(starts):
    e = starts[si + 1] if si + 1 < len(starts) else len(lines)
    head = [lines[j][2] for j in range(max(0, s - 10), s + 1)]
    body = [lines[j][2] for j in range(s, min(e, s + 140))]
    # type names: header lines (often with the structure words), plus "Refer to" lines excluded
    types = []
    for l in head + body[:2]:
        if re.search(r'refer to|replacement', l, re.I): continue
        for m in TYPE.finditer(l):
            t = fix_type(m.group(1))
            if len(t) < 3 or t.startswith('92C') or (re.match(r'^\d+[A-Z]?$', t) and not re.match(r'^\d{4}[A-Z]?$', t)): continue
            if re.match(r'^(\d{2,4}[A-Z]?)$', t) and not re.search(r'[A-Z]', t): continue
            if t not in types: types.append(t)
    hh = head[-8:]
    for q in range(len(hh) - 1, -1, -1):
        if re.search(r'refer to|replacement|megohm|volts|ampere', hh[q], re.I): hh = hh[q + 1:]; break
    hdr = ' '.join(hh)
    kinds = [k for k, rx in KINDWORDS if rx.search(hdr)]
    r = {'book': BOOK, 'pdfpage': lines[s][0], 'page': lines[s][1], 'types': types[:6], 'header': re.sub(r'\s+', ' ', hdr)[-160:], 'kinds': kinds, 'units': {}}
    text = '\n'.join(body)
    m = re.search(r'Outlines? section,?\s*([0-9]{1,2}[A-Z]?(?:-\d+)?)', text)
    if m: r['outline'] = m.group(1)
    # heater / filament
    m = re.search(r'(Heater|Filament)[^\n]{0,30}?volts?[^\n\d]{0,25}' + NUM + r'[^\n\d]{0,20}amperes?[,:]?\s*' + NUM, text, re.I)
    if m: r['vh'] = num(m.group(2)); r['ih'] = num(m.group(3)); r['vh_raw'] = m.group(2); r['ih_raw'] = m.group(3)
    else:
        mv = re.search(r'(?:Heater|Filament) (?:Voltage|volts)[^\n]*?' + NUM + r'(?:\s+' + NUM + r')?\s*volts', text, re.I)
        mi = re.search(r'(?:Heater|Filament) Current[^\n]*?' + NUM + r'(?:\s+' + NUM + r')?\s*(?:amperes?|ampere|amp|mA)', text, re.I)
        if mv and mi:
            vs = [num(x) for x in mv.groups() if x]; is_ = [num(x) for x in mi.groups() if x]
            ma = 'mA' in mi.group(0)
            if ma: is_ = [x / 1000 for x in is_]
            if len(vs) == len(is_) and (len(vs) == 1 or len(r['types']) == 1):  # columns for different types can't be told apart
                k = min(range(len(vs)), key=lambda q: vs[q]); r['vh'] = vs[k]; r['ih'] = is_[k]; r['vh_raw'] = [x for x in mv.groups() if x][k]; r['ih_raw'] = 'mA' if ma else [x for x in mi.groups() if x][k]
    # sections by unit
    cur = None
    cap = False
    inmax = False
    columnar = [False]
    # a capacitance label that wraps: join it with the next line, which holds the value
    joined = []
    for l in body:
        if joined and re.search(r'(,|\band|\bNo\.?\s*\d)\s*$', joined[-1]) and not re.search(r'\d\s*(?:max\.?\s*)?(?:p[A-Za-z]|vF|uuf)\b', joined[-1]): joined[-1] += ' ' + l
        else: joined.append(l)
    body = joined
    ncol = len(types[:6])
    def cols(seg):
        toks = re.findall(r'(\d+(?:[.,]\d+)?)\s*[*#t]?\s*(?:max\.?)?', seg)
        return toks
    for l in body:
        u = re.match(r'^\s*(Triode|Pentode|Tetrode|Beam[- ]Power|Diode|Rectifier)\s+(Unit|Section)s?\b', l, re.I) or re.match(r'^\s*(Triode|Pentode|Diode)\s+Units?\b', l, re.I)
        if u:
            w = u.group(1).lower(); cur = 'triode' if 'triode' in w else 'tdiode' if ('diode' in w or 'rect' in w) else 'pentode'
        if re.search(r'Interelectrode Capacitances', l, re.I): cap = True; continue
        if cap and re.search(r'MAXIMUM|TYPICAL|CHARACTERISTICS|RATINGS', l): cap = False
        unit = cur or (r['kinds'][0] if len(r['kinds']) == 1 else None)
        if not unit: continue
        U = r['units'].setdefault(unit, {})
        if cap:
            mv = re.search(r'(?<![\d.,])((?:\d+(?:[.,]\d+)?[*#]?\s*(?:max\.?)?\s+){0,3}\d+(?:[.,]\d+)?)[*#]?\s*(max\.?)?\s*(?:p[A-Za-z]|vF|DF|uuf|µµf|μμf|ppf|puf|mmf|μμ[fF]|uu[fF])\b', l)
            if not mv: continue
            toks = [t for t in re.findall(r'\d+(?:[.,]\d+)?', mv.group(1)) if re.search(r'[1-9]', t)] or ['0']; vals = [num(t) for t in toks]  # dot leaders read as 0.0.0 are noise
            # several columns (twin units, shield or no shield): keep it only if they agree; a column ten times another lost its decimal point
            dec = [t for t in toks if '.' in t or ',' in t]
            if len(set(vals)) > 1:
                base = [num(t) for t in dec] or vals
                if all(any(abs(x - b * f) < 1e-9 for b in base for f in (1, 10, 100)) for x in vals) and len(set(base)) == 1: vals = [base[0]]; toks = [dec[0]] if dec else toks[:1]
                else: columnar[0] = True; continue
            v = vals[0]; mx = bool(mv.group(2)); low = l.lower(); raw = toks[0]
            key = None
            if re.search(r'grid(?: no\.? ?1| no\. ?l| no1)? to plate', low) or re.search(r'grid[- ]?(?:no\.?\s?1)?[- ]to[- ]plate', low): key = 'cgp'
            elif re.search(r'^\s*grid(?: no\.? ?1)? to (?:triode )?cathode', low): key = 'cgk' if unit == 'triode' else 'cin'
            elif re.search(r'^\s*plate to (?:triode )?cathode', low): key = 'cpk' if unit == 'triode' else 'cout'
            elif re.search(r'^\s*(?:grid(?: no\.? ?1)? to all|input)', low) and unit == 'pentode': key = 'cin'
            elif re.search(r'^\s*(?:plate to all|output)', low) and unit == 'pentode': key = 'cout'
            if key and key not in U: U[key] = v; U[key + '_max'] = mx; U[key + '_raw'] = raw
            continue
        if re.search(r'MAXIMUM RATINGS', l): inmax = True
        elif re.search(r'TYPICAL OPERATION|CHARACTERISTICS|TYPICAL OPERATING', l): inmax = False
        if not inmax: continue
        mm = re.search(r'(?<![\d.,])((?:\d+(?:[.,]\d+)?\s*(?:max\.?)?\s+){0,3}\d+(?:[.,]\d+)?)\s*(?:max\.?\s*)?(?:watts?|volts)\b', l, re.I)
        mcol = [t for t in re.findall(r'\d+(?:[.,]\d+)?', mm.group(1)) if re.search(r'[1-9]', t)] if mm else []
        if len(set(mcol)) > 1 and re.search(r'watts?|volts', l, re.I): columnar[0] = True; continue  # several columns: can't tell which type each is
        if re.search(r'Plate Dissipation', l, re.I) and 'pa' not in U:
            m2 = re.search(NUM + r'\s*(?:max\.?\s*)?watts?', l, re.I)
            if m2: U['pa'] = num(m2.group(1)); U['pa_raw'] = m2.group(1)
        if re.search(r'^\s*(?:DC )?Plate (?:Voltage|Supply Voltage)\b', l, re.I) and 'va' not in U:
            m2 = re.search(NUM + r'\s*(?:max\.?\s*)?volts', l, re.I)
            if m2: U['va'] = num(m2.group(1))
        if re.search(r'Grid[- ]No\.?\s?2.{0,20}(Input|Dissipation)', l, re.I) and 'pg2' not in U:
            m2 = re.search(NUM + r'\s*(?:max\.?\s*)?watts?', l, re.I)
            if m2: U['pg2'] = num(m2.group(1)); U['pg2_raw'] = m2.group(1)
    unitcols = re.search(r'Unit\s*No\.?\s*[1lI]\b.{0,30}Unit\s*No|Triode\s+Unit\s+Pentode\s+Unit|Pentode\s+Unit\s+Triode\s+Unit|Each\s+Unit|Unit\s+No\.?\s*1', '\n'.join(body), re.I)
    if columnar[0] and len(types) > 1 and not unitcols:  # values differ by type in this entry: a lone value is a column that lost its neighbour
        for U in r['units'].values():
            for a in [a for a in U if a.split('_')[0] in ('cgp', 'cgk', 'cpk', 'cin', 'cout', 'pa', 'pg2', 'va')]: del U[a]
    per = r.pop('per', None)
    if per:
        for t, ku in per.items():
            rr = {k: v for k, v in r.items() if k not in ('units', 'types')}; rr['types'] = [t]; rr['units'] = {}
            # the entry gives a column per type, so a lone value there is a misread column: keep only the per-type ones
            for k, U in r['units'].items(): rr['units'][k] = {a: b for a, b in U.items() if a.split('_')[0] not in ('cgp', 'cgk', 'cpk', 'cin', 'cout', 'pa', 'pg2', 'va')}
            for k, kv in ku.items():
                for key, (v, raw) in kv.items(): rr['units'].setdefault(k, {})[key] = v; rr['units'][k][key + '_raw'] = raw; rr['units'][k][key + '_max'] = False
            recs.append(rr)
        continue
    if r['types'] and (r['units'] or 'vh' in r): recs.append(r)
for r in recs: print(json.dumps(r))
