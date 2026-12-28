"""Turns downloaded fursuit projects into Cub's library kits. Only projects whose licence, or whose maker in writing,
allows sharing are listed here. python3 -I fetch.py <folder of clones> <work folder>"""
import sys, os, re, json, glob, zipfile, tempfile
import numpy as np, trimesh, manifold3d as mf
SRC, OUT = sys.argv[1], sys.argv[2]
GH = 'https://github.com/'
def nice(f):
    s = os.path.splitext(os.path.basename(f))[0]
    s = re.sub(r'[_-]?V\d+[-_]\d+(_\d)?', lambda m: ' V' + re.findall(r'\d+', m[0])[0] if 'uck' in f else '', s)
    s = re.sub(r'\((PETG[^)]*)\)', '', s); s = s.replace('CylinderFan-', '').replace('palte', 'plate').replace('completed', '')
    s = re.sub(r'([a-z])([A-Z0-9])', r'\1 \2', s); s = re.sub(r'([A-Z]+)([A-Z][a-z])', r'\1 \2', s); s = re.sub(r'[_\-+]+', ' ', s)
    s = re.sub(r'(?<=\D)2 D$', '2D', s); s = re.sub(r'HUB 75', 'HUB75', s); s = re.sub(r'MAX ?7219', 'MAX7219', s); s = re.sub(r'WS ?35', 'WS35', s); s = re.sub(r'\s+', ' ', s).strip()
    return s[:1].upper() + s[1:]
def find(p, *pats, skip=()):
    o = []
    for q in pats: o += sorted(glob.glob(os.path.join(SRC, p, q), recursive=True))
    return [f for f in dict.fromkeys(o) if not any(k in f for k in skip)]
C = 'coelacant1_Protogen-3D-Prints/'
COELA = dict(by="Coela Can't!", lic='GPL-3.0')
KITS = [
 dict(id='feline-head', cat='Heads', t='Feline head base', by='TheTridentGuy', lic='Free to share', url=GH+'TheTridentGuy/biblically-accurate-fursuit-head', about='A clean toony cat base, split-free and ready for fur. Share it, change it, sell prints of it. Never sell the model file.', parts=[(f,'Head base') for f in find('TheTridentGuy_biblically-accurate-fursuit-head','cad/headbase/headbase.stl')]+[(f,'Camera case: '+os.path.basename(f)[:-5]) for f in find('TheTridentGuy_biblically-accurate-fursuit-head','cad/camera-case/*.step')]),
 dict(id='skull-cat', cat='Heads', t='Skull Cat head', by='kytulendu', lic='CC BY-SA 3.0', url=GH+'kytulendu/openfur', scale=100, about='A semi-realistic skull mask with a moving jaw and separate fangs. Built on skull scans by Lily Wilson and geolab.unilasalle, with a jaw hinge by gootartsis.', parts=[('/tmp/furlib/skull/07_skullcat_fursuit_head_v1.0_head.stl','Head'),('/tmp/furlib/skull/07_skullcat_fursuit_head_v1.0_jaw.stl','Jaw'),('/tmp/furlib/skull/07_skullcat_fursuit_head_v1.0_fangs.stl','Fangs')]),
 dict(id='claw', cat='Paws and claws', t='Handpaw claw', by='kytulendu', lic='CC BY-SA 3.0', url=GH+'kytulendu/openfur', scale=100, about='A curved claw for handpaws. Print it at 80% infill with a brim.', parts=[('/tmp/furlib/claw/claw.stl','Claw')]),
 dict(id='sigma', cat='Protogen', t='Sigma protogen head', url=GH+'coelacant1/Protogen-3D-Prints', **COELA, about='The newest of the five. Made for TPU and a 250 mm bed, with long or short fins and three kinds of face panel.', parts=[(f,None) for f in find(C+'SigmaProtogen','**/*.stl')]),
 dict(id='epsilon', cat='Protogen', t='Epsilon protogen head', url=GH+'coelacant1/Protogen-3D-Prints', **COELA, about='Big swept fins and a bolt-together helmet. Includes one assembled copy to look at.', parts=[(f,None) for f in find(C+'EpsilonProtogen','**/*.stl')]),
 dict(id='delta', cat='Protogen', t='Delta protogen head', url=GH+'coelacant1/Protogen-3D-Prints', **COELA, about='Smooth and rounded, with round side displays. Fits MAX7219, P3 HUB75 or WS35 panels.', parts=[(f,None) for f in find(C+'DeltaProtogen','**/*.stl')]),
 dict(id='beta', cat='Protogen', t='Beta protogen head', url=GH+'coelacant1/Protogen-3D-Prints', **COELA, about='The original, in pieces small enough for an older printer, with hinge, latch and visor moulds.', parts=[(f,None) for f in find(C+'BetaProtogen','**/*.stl', skip=('_Supports',))+find(C+'BoxCatWS35Adapter','*.stl')]),
 dict(id='p3-proto', cat='Protogen', t='P3 Matrix protogen', by='pario', lic='CC BY-NC', url='https://www.thingiverse.com/thing:5941201', about='A simple helmet for a 64 x 32 LED panel. Needs a 300 mm bed and a vacuum-formed visor. Not for sale.', parts=[(f,None) for f in find('../../bismarx-v1/prtgn/Mechanics/P3 Matrix Protogen - 5941201/files','*.STL')]),
 dict(id='wolfy', cat='Protogen', t='Wolfy protogen helmet', by='Ricky (Freimor)', lic='MIT', url=GH+'Freimor/Protogen_Helmet_1', about='Helmet, ears with board holders, and visor plates for one, two or four LED matrices.', parts=[(f,None) for f in find('Freimor_Protogen_Helmet_1/3d_models','*.3mf')]),
 dict(id='panel-proto', cat='Protogen', t='Panel protogen head', by='WW92030', lic='AGPL-3.0', url=GH+'WW92030-STORAGE/PROTOGEN', about='A plain, boxy head for 64 x 32 panels and a 1 mm visor. A good one to redesign.', parts=[(f,None) for f in find('WW92030-STORAGE_PROTOGEN','**/*.stl')]),
 dict(id='foc-ears', cat='Ears', t='Silent moving ears', by='SabrCat', lic='GPL-3.0', url=GH+'SabrCat/FOC_Ears', about='Motor mounts, ear channel and glasses clips for silent animatronic ears. Motors and code are on the project page.', parts=[(f,None) for f in find('SabrCat_FOC_Ears/printed_parts','*.step')]),
 dict(id='body-armor', cat='Body', t='Protogen body armour', by='Jared Tamana', lic='MIT', url=GH+'OpenSourceProtogenCollection/flexOS', about='Chest, shoulder and hip plates to wear over a bodysuit.', parts=[(f,None) for f in find('OpenSourceProtogenCollection_flexOS/modeling','*.stl')]),
 dict(id='cylinder-fan', cat='Cooling and tech', t='Rechargeable head fan', by='Redstone1024', lic='CC BY 4.0', url=GH+'Redstone1024/Fursuit-CylinderFan', about='A battery fan that blows through a nozzle, for inside a head. Parts list and circuit boards are on the project page.', parts=[(f,None) for f in find('Redstone1024_Fursuit-CylinderFan/STLs','*.stl')]),
 dict(id='usbc-fan', bodies=r'^(SOLID|COMPOUND)', cat='Cooling and tech', t='USB-C head fan', by='RAnders00', lic='CC BY-SA 4.0', url=GH+'RAnders00/usbc-fursuit-fan', about='A fan block that mounts in a head, and a case for its speed control.', parts=[(f,None) for f in find('RAnders00_usbc-fursuit-fan/CAD','*.step')]),
 dict(id='paw-remote', cat='Cooling and tech', t='Handpaw remote', by='NCPlyn', lic='GPL-3.0', url=GH+'NCPlyn/ProtogenHelmet-ESP32', about='A small wireless remote that changes your helmet face from inside a paw. Print seven buttons.', parts=[(f,None) for f in find('../../ncplyn/protogenhelmet-esp32/ProtoESP-Remote/cover/STLs','*.stl')]),
 dict(id='boop', cat='Cooling and tech', t='SynthPass boop shell', by='JackToaster', lic='GPL-3.0', url=GH+'JackToaster/SynthPass', about='Case for a tiny board that notices when two suits boop noses.', parts=[(f,None) for f in find('JackToaster_SynthPass/3d','*.stl')]),
 dict(id='con-badge', cat='Cooling and tech', t='Con-venience badge', by='Qinghuan Liu', lic='MIT', url=GH+'HuanYitiao/con-venience', about='A wearable badge with one button big enough for a paw.', parts=[(f,None) for f in find('HuanYitiao_con-venience/mech','*.stl')]),
]
def load(f, bodies=None):
    e = f.lower().rsplit('.',1)[1]
    if e in ('step','stp'):
        import cascadio; t = tempfile.mktemp('.glb'); cascadio.step_to_glb(f, t, tol_linear=.02, tol_angular=.15); w = trimesh.load(t)
        if bodies: w.delete_geometry([g for g in w.geometry if not re.match(bodies, g)])
        m = w.to_mesh(); m.apply_scale(1000); m.apply_transform(trimesh.transformations.rotation_matrix(0,[1,0,0])); return m
    return trimesh.load(f, force='mesh')
def solid(m):
    try:
        g = mf.Mesh(vert_properties=np.asarray(m.vertices,np.float32), tri_verts=np.asarray(m.faces,np.uint32)); g.merge(); s = mf.Manifold(g)
        return s if s.status() == mf.Error.NoError and not s.is_empty() else None
    except Exception: return None
def heal(m):
    """A leaking mesh, piece by piece: drop loose flakes, stitch doubled edges. Kept only if the shape is the same."""
    import pymeshfix; from scipy.spatial import cKDTree
    good = []
    for p in m.split(only_watertight=False):
        if len(p.faces) < 12: continue
        q = solid(p)
        if q is None:
            try:
                f = pymeshfix.MeshFix(np.asarray(p.vertices), np.asarray(p.faces)); f.repair(); k = trimesh.Trimesh(f.points, f.faces); q = solid(k)
                if q is not None:
                    d, _ = cKDTree(k.vertices).query(p.vertices)
                    if (d > max(p.extents) * .01).mean() > .02: q = None
            except Exception: q = None
        if q is None: return None
        good.append(q if q.volume() > 0 else q)
    return mf.Manifold.batch_boolean(good, mf.OpType.Add) if len(good) > 1 else (good[0] if good else None)
def thin(m, size):
    """Drop triangles that add nothing: the surface never moves more than the tolerance."""
    n = len(m.faces); s = solid(m)
    if s is None and n < 600000: s = heal(m)
    tol = .02 if size > 60 else .01
    if s is not None:
        if s.num_tri() > 8000:
            q = s.simplify(tol)
            while q.num_tri() > 160000 and tol < .06: tol *= 1.4; q = s.simplify(tol)
            s = q
        g = s.to_mesh(); return np.asarray(g.vert_properties)[:,:3], np.asarray(g.tri_verts), True, (tol if n > 8000 else 0)
    if n > 160000:
        import fast_simplification as fs
        v, t = fs.simplify(np.asarray(m.vertices,np.float32), np.asarray(m.faces,np.int32), target_count=220000, agg=3); k = trimesh.Trimesh(v, t); s = solid(k); return v, t, s is not None, -1
    return np.asarray(m.vertices), np.asarray(m.faces), False, 0
cat = []
only = set(sys.argv[3:])
for k in KITS:
    if only and k['id'] not in only: continue
    parts = []; blob = []
    for f, name in k['parts']:
        try: m = load(f, k.get('bodies'))
        except Exception as e: print('  could not read', f, e); continue
        m.merge_vertices()
        if k.get('scale'): m.apply_scale(k['scale'])
        size = m.extents; n0 = len(m.faces); v, t, ok, tol = thin(m, max(size)); name = name or nice(f)
        sub = os.path.basename(os.path.dirname(f)); 
        parts.append(dict(n=name, f=os.path.basename(f), g=sub, from_=n0, tris=len(t), closed=bool(ok), tol=round(float(tol),3), size=[round(float(x),1) for x in size], nv=len(v)))
        blob += [np.asarray(v,np.float32).tobytes(), np.asarray(t,np.uint32).tobytes()]
        print(f"{k['id']:13s} {name[:44]:44s} {n0:8d} -> {len(t):7d} {'solid' if ok else 'OPEN'} {tol:.3f} {[round(float(x)) for x in size]}", flush=True)
    open(os.path.join(OUT, k['id']+'.raw'),'wb').write(b''.join(blob)); d = {a:b for a,b in k.items() if a not in ('parts','scale','bodies')}; d['parts'] = parts; json.dump(d, open(os.path.join(OUT, k['id']+'.json'),'w'), ensure_ascii=False)
