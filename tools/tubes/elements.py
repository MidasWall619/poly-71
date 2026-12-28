# Builds src/shared/elements.json: every element, for the tube designer.
# Base data: the mendeleev package (MIT licence). Curated: work functions (polycrystalline, Michaelson 1977 and CRC Handbook),
# resistivity at 20 °C and expansion at 25 °C (CRC Handbook), maximum secondary-emission yield (Bruining; Baroody), notable hazards.
import json, math, sys
from mendeleev.fetch import fetch_table
el = fetch_table('elements').set_index('atomic_number'); ph = fetch_table('phasetransitions'); ie = fetch_table('ionizationenergies'); iso = fetch_table('isotopes')
W = dict(Li=2.9,Be=4.98,B=4.45,C=5.0,Na=2.75,Mg=3.66,Al=4.28,Si=4.85,K=2.30,Ca=2.87,Sc=3.5,Ti=4.33,V=4.3,Cr=4.5,Mn=4.1,Fe=4.5,Co=5.0,Ni=5.15,Cu=4.65,Zn=4.33,Ga=4.2,Ge=5.0,As=3.75,Se=5.9,Rb=2.16,Sr=2.59,Y=3.1,Zr=4.05,Nb=4.3,Mo=4.6,Ru=4.71,Rh=4.98,Pd=5.12,Ag=4.26,Cd=4.22,In=4.12,Sn=4.42,Sb=4.55,Te=4.95,Cs=2.14,Ba=2.7,La=3.5,Ce=2.9,Nd=3.2,Sm=2.7,Eu=2.5,Gd=3.1,Tb=3.0,Yb=2.6,Lu=3.3,Hf=3.9,Ta=4.25,W=4.55,Re=4.96,Os=4.83,Ir=5.27,Pt=5.65,Au=5.1,Hg=4.49,Tl=3.84,Pb=4.25,Bi=4.22,Th=3.4,U=3.63)
RHO = dict(Li=92.8,Be=36,Na=47.7,Mg=43.9,Al=26.5,K=72,Ca=33.6,Sc=562,Ti=420,V=197,Cr=125,Mn=1440,Fe=96.1,Co=62.4,Ni=69.3,Cu=16.8,Zn=59,Ga=140,Rb=128,Sr=132,Y=596,Zr=421,Nb=152,Mo=53.4,Ru=71,Rh=43.3,Pd=105,Ag=15.9,Cd=72.7,In=83.7,Sn=115,Sb=417,Cs=205,Ba=332,La=615,Ce=828,Pr=700,Nd=643,Sm=940,Eu=900,Gd=1310,Tb=1150,Dy=926,Ho=814,Er=860,Tm=676,Yb=250,Lu=582,Hf=331,Ta=131,W=52.8,Re=193,Os=81,Ir=47.1,Pt=105,Au=22.1,Hg=961,Tl=180,Pb=208,Bi=1290,Th=157,U=280,Np=1220,Pu=1460,C=8000)
CTE = dict(Li=46,Be=11.3,Na=71,Mg=24.8,Al=23.1,Si=2.6,K=83,Ca=22.3,Sc=10.2,Ti=8.6,V=8.4,Cr=4.9,Mn=21.7,Fe=11.8,Co=13,Ni=13.4,Cu=16.5,Zn=30.2,Ga=18,Ge=6,Rb=90,Sr=22.5,Y=10.6,Zr=5.7,Nb=7.3,Mo=4.8,Ru=6.4,Rh=8.2,Pd=11.8,Ag=18.9,Cd=30.8,In=32.1,Sn=22,Sb=11,Te=18,Cs=97,Ba=20.6,La=12.1,Ce=6.3,Nd=9.6,Sm=12.7,Eu=35,Gd=9.4,Hf=5.9,Ta=6.3,W=4.5,Re=6.2,Os=5.1,Ir=6.4,Pt=8.8,Au=14.2,Tl=29.9,Pb=28.9,Bi=13.4,Th=11,U=13.9)
DELTA = dict(Ag=1.5,Al=1.0,Au=1.4,Ba=0.8,Be=0.5,C=1.0,Cs=0.7,Cu=1.3,Fe=1.3,K=0.7,Li=0.5,Mg=0.95,Mo=1.25,Na=0.82,Ni=1.3,Pb=1.1,Pt=1.8,Rb=0.9,Si=1.1,Ta=1.3,Th=1.1,Ti=0.9,W=1.4,Zr=1.1,Bi=1.2,Co=1.2,Ge=1.15,Sn=1.35,Sb=1.3,Cd=1.14,Nb=1.2,Pd=1.3,Ir=1.5,Re=1.3,Zn=1.1,Ga=1.55,In=1.4,Tl=1.7,Hg=1.3,B=1.2,Se=1.35,Te=1.35,Cr=1.1,V=1.2,Mn=1.1)
HAZ = dict(Be='Beryllium dust and oxide are highly toxic to breathe', Hg='Mercury vapour is toxic', Cd='Cadmium is toxic; its fumes especially', Tl='Thallium is highly toxic', As='Arsenic is toxic', Pb='Lead is toxic', Os='Osmium forms toxic, volatile OsO4 in air', Se='Selenium compounds are toxic', Te='Tellurium compounds are toxic', Sb='Antimony is toxic', Ba='Soluble barium compounds are toxic', Cr='Chromium(VI) compounds are toxic and carcinogenic', Ni='Nickel can cause skin allergy', F='Fluorine is corrosive and highly toxic', Cl='Chlorine is a toxic gas', Br='Bromine is corrosive and toxic', P='White phosphorus ignites in air and is toxic', Na='Sodium burns in water', K='Potassium burns in water', Rb='Rubidium ignites in air', Cs='Caesium ignites in air and explodes in water', Li='Lithium burns in water', O='Oxygen feeds fire; it ruins hot cathodes')
GLOW = dict(H='#ff8ab8',He='#ffb7a3',Li='#ff3b3b',N='#ff6ad5',O='#c8d8ff',F='#f5f0c0',Ne='#ff5a1f',Na='#ffb000',Ar='#b36bff',K='#d580ff',Ca='#ff7a3a',Cu='#4cff9a',Zn='#8a7bff',Kr='#ddd8ff',Rb='#c050a0',Sr='#ff2a2a',Cd='#ff4f6a',In='#5a6bff',Xe='#8fb2ff',Cs='#b0a8ff',Ba='#a8ff6a',Hg='#7fd8ff',Tl='#58ff58',Cl='#d8ff8a',Br='#ff9a4a',I='#b068ff',S='#7aa8ff')
UNIT = dict(sec=1, msec=1e-3, usec=1e-6, nsec=1e-9, psec=1e-12, asec=1e-18, zsec=1e-21, ysec=1e-24, minute=60, hour=3600, day=86400, year=3.156e7, kyear=3.156e10, Myear=3.156e13, Gyear=3.156e16, Tyear=3.156e19, Pyear=3.156e22, Eyear=3.156e25, Zyear=3.156e28, Yyear=3.156e31)
out = []
for z in range(1, 119):
  e = el.loc[z]; s = e['symbol']; p = ph[ph.atomic_number == z]; p = p[p.is_transition.fillna(False).astype(bool) == False] if len(p) > 1 else p
  mp = float(p.melting_point.dropna().iloc[0]) if len(p.melting_point.dropna()) else None; bp = float(p.boiling_point.dropna().iloc[0]) if len(p.boiling_point.dropna()) else None
  v1 = ie[(ie.atomic_number == z) & (ie.ion_charge == 0)].ionization_energy; v1 = float(v1.iloc[0]) if len(v1) and v1.iloc[0] == v1.iloc[0] else None
  ii = iso[iso.atomic_number == z]; stable = bool(((ii.is_radioactive == 0) & (ii.abundance.fillna(0) > 0)).any()) if len(ii) else False
  hl = None
  if not stable and len(ii):
    best = 0
    for _, r in ii.iterrows():
      if r.half_life == r.half_life and r.half_life is not None:
        u = UNIT.get(str(r.half_life_unit).strip(), None)
        if u: best = max(best, float(r.half_life) * u)
    hl = best or None
  f = lambda k: (None if e[k] != e[k] or e[k] is None else float(e[k]))
  vdw = f('vdw_radius')
  out.append(dict(z=z, s=s, n=e['name'], m=round(float(e['atomic_weight']), 4), d=f('density'), mp=mp, bp=bp, hv=f('evaporation_heat') if s != 'C' else 715.0, hf=f('fusion_heat'), vi=round(v1, 3) if v1 else None, k=f('thermal_conductivity'), en=f('en_pauling'),
    vdw=vdw, blk=e['block'], ser=int(e['series_id']) if e['series_id'] == e['series_id'] else None, rad=not stable, hl=hl, yr=int(e['discovery_year']) if e['discovery_year'] == e['discovery_year'] else None,
    W=W.get(s), Wq='h' if s in W else None, rho=RHO.get(s), cte=CTE.get(s), dmax=DELTA.get(s), haz=HAZ.get(s), glow=GLOW.get(s)))
json.dump(dict(source='Element data from the mendeleev package (MIT licence, L. M. Mentel); work functions after Michaelson (1977) and the CRC Handbook; resistivity and expansion from the CRC Handbook; secondary emission after Bruining and Baroody. Values marked estimated are worked out from other properties.', elements=out), open(sys.argv[1], 'w'), separators=(',', ':'))
print(len(out), sum(1 for o in out if o['W']), sum(1 for o in out if o['mp']), sum(1 for o in out if o['hv']), sum(1 for o in out if o['rad']))
