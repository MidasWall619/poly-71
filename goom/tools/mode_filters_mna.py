"""
Derive analog transfer functions H(s) of the eight Polymoog Mode filter boards
by modified nodal analysis (ideal op-amps), from component values transcribed
from the Polymoog Technical Service Manual Vol. II (993-042314-001, rev. 3/1978),
drawings 993-040349 .. 993-040650.

Vch (the op-amps' mid-supply reference) is treated as AC ground ("0").
Output: C++ header with s-domain polynomial coefficients (ascending powers of s),
consumed by ModeFilters.h and discretised with the bilinear transform at runtime.
"""
import numpy as np
import sys

k, M, n, p, u = 1e3, 1e6, 1e-9, 1e-12, 1e-6


def solve(netlist, inp='in', out='out'):
    """Numeric MNA: (G + s C) x = b. H(s) = x_out. Numerator and denominator are
    polynomials of degree <= number of capacitors; recovered exactly by evaluating
    Cramer's-rule determinants on a scaled circle and taking an inverse DFT."""
    nodes = sorted({x for e in netlist for x in e[1:4] if isinstance(x, str)} - {'0'})
    idx = {nd: i for i, nd in enumerate(nodes)}
    ops = [e for e in netlist if e[0] == 'OP']
    N = len(nodes); D = N + len(ops) + 1
    G = np.zeros((D, D)); Cm = np.zeros((D, D)); b = np.zeros(D)
    def stamp(Mx, a_, b_, y):
        for (x, sg) in ((a_, 1), (b_, -1)):
            if x == '0': continue
            for (z, sg2) in ((a_, 1), (b_, -1)):
                if z == '0': continue
                Mx[idx[x], idx[z]] += sg * sg2 * y
    for e in netlist:
        if e[0] == 'R': stamp(G, e[1], e[2], 1.0 / e[3])
        elif e[0] == 'C': stamp(Cm, e[1], e[2], e[3])
    for j, (_, o, pl, mi) in enumerate(ops):
        r = N + j
        G[idx[o], r] += 1
        if pl != '0': G[r, idx[pl]] += 1
        if mi != '0': G[r, idx[mi]] -= 1
    r = N + len(ops)
    G[idx[inp], r] += 1; G[r, idx[inp]] = 1; b[r] = 1
    ncap = sum(1 for e in netlist if e[0] == 'C')
    w0 = 2 * np.pi * 1000.0          # frequency scaling for conditioning
    K = 64
    sk = w0 * np.exp(2j * np.pi * np.arange(K) / K)
    dets, nums = [], []
    o = idx[out]
    for sv in sk:
        A = G + sv * Cm
        dA = np.linalg.det(A)
        Ao = A.copy(); Ao[:, o] = b
        dets.append(dA); nums.append(np.linalg.det(Ao))
    dc = np.fft.fft(np.array(dets)) / K   # coefficients of p(w0*z) in z
    nc = np.fft.fft(np.array(nums)) / K
    # fft with + sign convention: value = sum c_m z^m  ->  c_m = (1/K) sum v_k z_k^-m
    dc = np.array([np.sum(np.array(dets) * np.exp(-2j*np.pi*np.arange(K)*m/K))/K for m in range(ncap+1)])
    nc = np.array([np.sum(np.array(nums) * np.exp(-2j*np.pi*np.arange(K)*m/K))/K for m in range(ncap+1)])
    dc = (dc.real / w0 ** np.arange(ncap + 1)); nc = (nc.real / w0 ** np.arange(ncap + 1))
    # trim trailing ~zero coefficients of the denominator
    sc = np.abs(dc * w0 ** np.arange(ncap + 1)); keep = np.max(np.nonzero(sc > sc.max() * 1e-9)[0])
    dc = dc[:keep + 1]; nc = nc[:keep + 1]
    a0 = dc[0]
    return list(nc / a0), list(dc / a0)


def mfb(name, inp, R1, R2, R3, C1, C2, outn):
    """multiple-feedback bandpass: inp-R1-x, x-R2-gnd, x-C1-out, x-C2-inv, inv-R3-out"""
    x, i = name + 'x', name + 'i'
    return [('R', inp, x, R1), ('R', x, '0', R2), ('C', x, outn, C1),
            ('C', x, i, C2), ('R', i, outn, R3), ('OP', outn, '0', i)]


boards = {}

# 1 STRING (993-040349): HP C1/R1, buffer, shelving inverting amp, output coupling
boards['String'] = [
    ('C', 'in', 'a', 0.022 * u), ('R', 'a', '0', 91 * k), ('OP', 'b', 'a', 'b'),
    ('R', 'b', 'i', 680 * k), ('R', 'b', 'c', 33 * k), ('C', 'c', 'i', 0.001 * u),
    ('R', 'i', 'o', 47 * k), ('OP', 'o', '0', 'i'),
    ('C', 'o', 'out', 0.47 * u), ('R', 'out', '0', 1 * M)]

# 2 PIANO (993-040353): two 1st-order HPs, HP, buffered 2-pole LP, RC LP, coupling
boards['Piano'] = [
    ('C', 'in', 'a', 0.068 * u), ('R', 'a', '0', 39 * k), ('OP', 'b', 'a', 'b'),
    ('C', 'b', 'c', 0.068 * u), ('R', 'c', '0', 39 * k), ('OP', 'd', 'c', 'd'),
    ('C', 'd', 'e', 0.12 * u), ('R', 'e', '0', 4.3 * k), ('R', 'e', 'x', 47 * k),
    ('C', 'x', 'o', 0.0033 * u), ('OP', 'xb', 'x', 'xb'), ('R', 'xb', 'y', 47 * k),
    ('C', 'y', '0', 0.0033 * u), ('OP', 'o', 'y', 'o'),
    ('R', 'o', 'z', 4.7 * k), ('C', 'z', '0', 0.01 * u),
    ('C', 'z', 'out', 0.1 * u), ('R', 'out', '0', 1 * M)]

# 3 ORGAN (993-040357): three MFB bandpasses (140/600/2050 Hz) summed, inverting
boards['Organ'] = (
    mfb('f1', 'in', 82 * k, 3.6 * k, 36 * k, 0.1 * u, 0.1 * u, 'o1') +
    mfb('f2', 'in', 430 * k, 5.6 * k, 130 * k, 0.01 * u, 0.01 * u, 'o2') +
    mfb('f3', 'in', 36 * k, 2.7 * k, 22 * k, 0.01 * u, 0.01 * u, 'o3') +
    [('R', 'o1', 's', 22 * k), ('R', 'o2', 's', 22 * k), ('R', 'o3', 's', 22 * k),
     ('R', 's', 'o', 100 * k), ('OP', 'o', '0', 's'),
     ('C', 'o', 'out', 0.47 * u), ('R', 'out', '0', 1 * M)])

# 4 HARPSICHORD (993-040361): bootstrapped 2-pole high-pass (R4 trim at mid), inverting LP stage
boards['Harpsi'] = [
    ('C', 'in', 'p', 0.01 * u), ('R', 'p', 'a', 4.7 * k), ('C', 'p', 'q', 220 * p),
    ('R', 'q', 'r', 220 * k), ('R', 'r', '0', 5 * k), ('R', 'in', 'r', 4.7 * k),
    ('OP', 'a', 'q', 'a'),
    ('C', 'a', 'b', 0.01 * u), ('R', 'b', '0', 1 * M), ('R', 'b', 'i', 24 * k),
    ('R', 'i', 'o', 47 * k), ('C', 'i', 'o', 500 * p), ('OP', 'o', '0', 'i'),
    ('C', 'o', 'out', 0.1 * u), ('R', 'out', '0', 1 * M)]

# 5 FUNK (993-040365): MFB 146 Hz, 1630 Hz, ~3 kHz summed
boards['Funk'] = (
    mfb('f1', 'in', 56 * k, 3.6 * k, 36 * k, 0.1 * u, 0.1 * u, 'o1') +
    mfb('f2', 'in', 1 * M, 2.7 * k, 36 * k, 0.01 * u, 0.01 * u, 'o2') +
    mfb('f3', 'in', 47 * k, 5.6 * k, 470 * k, 0.001 * u, 0.001 * u, 'o3') +
    [('R', 'o1', 's', 22 * k), ('R', 'o2', 's', 22 * k), ('R', 'o3', 's', 110 * k),
     ('R', 's', 'o', 110 * k), ('OP', 'o', '0', 's'),
     ('C', 'o', 'out', 0.47 * u), ('R', 'out', '0', 1 * M)])

# 6 CLAVINET (993-040369): MFB 4.2 kHz, Sallen-Key BP 450 Hz, MFB low BP, plus direct HP path
boards['Clav'] = (
    mfb('f1', 'in', 27 * k, 24 * k, 110 * k, 0.001 * u, 0.001 * u, 'o1') +
    [('R', 'in', 'b', 56 * k), ('R', 'b', 'o2', 56 * k), ('C', 'b', 'c', 0.012 * u),
     ('R', 'c', '0', 56 * k), ('C', 'c', '0', 0.012 * u),
     ('R', 'o2', 'm', 33 * k), ('R', 'm', '0', 10 * k), ('OP', 'o2', 'c', 'm')] +
    mfb('f3', 'in', 56 * k, 47 * k, 150 * k, 0.033 * u, 0.033 * u, 'o3') +
    [('C', 'in', 'h', 0.0033 * u), ('R', 'h', 's', 47 * k),
     ('R', 'o1', 'j', 6.8 * k), ('R', 'o2', 'j', 15 * k), ('R', 'o3', 'j', 9.1 * k),
     ('R', 'j', 'jj', 47 * k), ('C', 'jj', 's', 0.015 * u),
     ('R', 's', 'o', 47 * k), ('OP', 'o', '0', 's'),
     ('C', 'o', 'out', 0.1 * u), ('R', 'out', '0', 1 * M)])

# 7 VIBES (993-040371): single MFB bandpass on a 741
boards['Vibes'] = (
    mfb('f1', 'in', 11 * k, 5.1 * k, 33 * k, 0.01 * u, 0.01 * u, 'o') +
    [('C', 'o', 'out', 0.1 * u), ('R', 'out', '0', 1 * M)])

# 8 BRASS (993-040650): two MFB bandpasses passively mixed through 4.7k resistors
boards['Brass'] = (
    mfb('f1', 'in', 13 * k, 1 * k, 120 * k, 0.01 * u, 0.01 * u, 'o1') +
    mfb('f2', 'in', 22 * k, 180, 100 * k, 0.0047 * u, 0.0047 * u, 'o2') +
    [('R', 'o1', 'j', 4.7 * k), ('R', 'o2', 'j', 4.7 * k),
     ('C', 'j', 'out', 0.047 * u), ('R', 'out', '0', 1 * M)])


def mag_db(nc, dc, f):
    w = 2j * np.pi * f
    return 20 * np.log10(abs(np.polyval(nc[::-1], w) / np.polyval(dc[::-1], w)))


if __name__ == '__main__':
    res = {}
    for name, net in boards.items():
        res[name] = solve(net)
        nc, dc = res[name]
        fr = [50, 100, 200, 500, 1000, 2000, 4000, 8000, 16000]
        print(name, 'order', len(dc) - 1, ' '.join(f'{f}:{mag_db(nc, dc, f):+.1f}' for f in fr), file=sys.stderr)
    out = sys.argv[1] if len(sys.argv) > 1 else '/dev/stdout'
    w0 = 2 * np.pi * 1000.0
    with open(out, 'w') as fh:
        fh.write('// Generated by tools/mode_filters_mna.py from the Polymoog Technical Service Manual\n')
        fh.write('// Vol. II schematics (Mode filter boards 1-8). Analog second-order sections:\n')
        fh.write('// H(s) = gain * prod (b0 + b1 s + b2 s^2) / (1 + a1 s + a2 s^2)\n#pragma once\n\n')
        fh.write('namespace poly::modecoef {\n')
        fh.write('struct AnalogSOS { double b0, b1, b2, a1, a2; };\n')
        fh.write('struct Board { const char* name; int nsec; double gain; AnalogSOS sec[6]; };\n')
        fh.write('static const Board kBoards[8] = {\n')
        for name in boards:
            nc, dc = map(np.array, res[name])
            sc = w0 ** np.arange(len(nc))
            ncs = nc * sc
            ncs[np.abs(ncs) < np.abs(ncs).max() * 1e-8] = 0.0
            nc = ncs / sc
            zeros = np.roots((nc)[::-1][np.argmax(np.abs(nc[::-1]) > 0):]) if np.any(nc) else np.array([])
            nz0 = int(np.argmax(np.abs(nc) > 0))
            poles = np.roots(dc[::-1])
            # leading coefficient of numerator relative to factored form
            def pair(rts):
                rts = list(rts); secs = []
                cpx = [r for r in rts if r.imag > 1e-6 * abs(r)]
                real = sorted([r.real for r in rts if abs(r.imag) <= 1e-6 * abs(r) + 1e-30])
                for r in cpx: secs.append([abs(r) ** 2, -2 * r.real])  # s^2 - 2Re s + |r|^2
                while len(real) >= 2:
                    a, b_ = real.pop(0), real.pop(0); secs.append([a * b_, -(a + b_)])
                if real: secs.append([-real[0], 1.0, 'first'])
                return secs
            zs = [z for z in zeros if abs(z) > 1e-3]
            psecs = pair(poles)
            # zero sections: origin zeros + finite zeros
            zsecs = pair(zs)
            nsec = len(psecs)
            # build normalized analog sections: den = 1 + a1 s + a2 s^2
            S = []
            for ps in psecs:
                if len(ps) == 3: S.append([None, None, None, 1.0 / ps[0], 0.0])
                else: S.append([None, None, None, ps[1] / ps[0], 1.0 / ps[0]])
            # distribute numerator factors: s (origin) and finite zero sections
            numf = [('s', None)] * nz0 + [('z', z) for z in zsecs]
            for sec in S: sec[0], sec[1], sec[2] = 1.0, 0.0, 0.0
            order_cap = [2 if s_[4] != 0 else 1 for s_ in S]
            used = [0] * nsec
            def mult(sec, poly):  # multiply sec numerator by poly (ascending)
                cur = [sec[0], sec[1], sec[2]]
                outp = [0.0, 0.0, 0.0]
                for i_, c in enumerate(cur):
                    for j_, d in enumerate(poly):
                        if i_ + j_ < 3: outp[i_ + j_] += c * d
                sec[0], sec[1], sec[2] = outp
            for kind, z in numf:
                if kind == 's': poly, deg = [0.0, 1.0], 1
                elif len(z) == 3: poly, deg = [1.0, -1.0 / z[0] * -1 if False else 1.0 / (-z[0]) * -1], 1
                else: poly, deg = [1.0, z[1] / z[0], 1.0 / z[0]], 2
                if kind == 'z' and len(z) == 3:
                    poly = [1.0, -1.0 / (-z[0]) * -1]  # (1 - s/zr) with zr = -z[0]? handled below
                    zr = -z[0]  # pair() stored [-r, 1] for single real root r
                    poly = [1.0, -1.0 / zr]
                for si in range(nsec):
                    if used[si] + deg <= order_cap[si]:
                        mult(S[si], poly); used[si] += deg; break
                else:
                    raise RuntimeError('numerator order exceeds denominator in ' + name)
            # overall gain: match H at 1 kHz
            def evalS(f):
                sv = 2j * np.pi * f; h = 1.0
                for b0, b1, b2, a1, a2 in S: h *= (b0 + b1 * sv + b2 * sv * sv) / (1 + a1 * sv + a2 * sv * sv)
                return h
            fref = 1000.0
            href = np.polyval(nc[::-1], 2j * np.pi * fref) / np.polyval(dc[::-1], 2j * np.pi * fref)
            g = (href / evalS(fref)).real
            for f in (100, 3000, 10000):
                hh = np.polyval(nc[::-1], 2j*np.pi*f) / np.polyval(dc[::-1], 2j*np.pi*f)
                assert abs(abs(g * evalS(f)) / abs(hh) - 1) < 1e-4, (name, f)
            fh.write(f'  {{ "{name}", {nsec}, {g:.12e}, {{\n')
            for b0, b1, b2, a1, a2 in S:
                fh.write(f'      {{ {b0:.12e}, {b1:.12e}, {b2:.12e}, {a1:.12e}, {a2:.12e} }},\n')
            fh.write('  } },\n')
        fh.write('};\n}\n')
