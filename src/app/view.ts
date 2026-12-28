// The 3D bench: cutting mat, parts, highlights, camera and picking.
import * as THREE from 'three';
import { rendererSettings } from './graphics';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { acceleratedRaycast, MeshBVH, CENTER } from 'three-mesh-bvh';
import { docStore, matrixOf, boundsAll } from './store';
import { fluff, setFluff } from './fur';
import { sona } from './critters';
import type { Built, Node, Quat, V3 } from '../shared/types';

/** A theme colour as plain hex, whatever mix of colours the stylesheet worked it out from. */
let probe: HTMLElement | null = null,
  dab: CanvasRenderingContext2D | null = null;
const known = new Map<string, string>();
/** A CSS custom property's current value (theme colours), cached until the theme changes. */
export function css(n: string): string {
  const c = known.get(n);
  if (c) return c;
  if (!probe) {
    probe = document.createElement('i');
    probe.hidden = true;
    document.body.append(probe);
    dab = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  }
  probe.style.color = `var(${n})`;
  dab!.fillStyle = getComputedStyle(probe).color;
  dab!.fillRect(0, 0, 1, 1);
  const d = dab!.getImageData(0, 0, 1, 1).data,
    h = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('');
  known.set(n, h);
  return h;
}
// Dense meshes get a search tree, so pointing at a million triangles is instant.
THREE.Mesh.prototype.raycast = acceleratedRaycast;
interface Part {
  g: THREE.Group;
  mesh: THREE.Mesh;
  lines: THREE.LineSegments;
  glow?: THREE.Group;
  fur?: THREE.Mesh;
  built?: Built;
  look?: string;
}
/** What the pointer is over in the 3D view: a part, the point, and the face or edge. */
export interface Hit {
  id: string;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  face: number;
  dist: number;
}

class View {
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(40, 1, 1, 5000);
  r!: THREE.WebGLRenderer;
  orbit!: OrbitControls;
  el!: HTMLCanvasElement;
  parts = new Map<string, Part>();
  private mat?: THREE.Group;
  private hi = new THREE.Group();
  overlay = new THREE.Group();
  /** Section view: parts are cut away on the far side of these planes (see section.ts). Changed in place to move the cut. */
  clip: THREE.Plane[] = [];
  flat = false;
  onFrame: (() => void)[] = [];
  private want = false;
  private fat: LineMaterial[] = [];
  private sun!: THREE.DirectionalLight;
  private matKey = '';
  w = 1;
  h = 1;
  private tucked = false;

  init(canvas: HTMLCanvasElement) {
    this.el = canvas;
    const gfx = rendererSettings();
    this.r = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: gfx.antialias,
      alpha: true,
      preserveDrawingBuffer: false,
    });
    this.r.setPixelRatio(gfx.pixelRatio);
    this.r.localClippingEnabled = true;
    this.r.shadowMap.enabled = gfx.shadows;
    this.r.shadowMap.type = THREE.PCFShadowMap;
    this.r.shadowMap.autoUpdate = false;
    this.cam.up.set(0, 0, 1);
    this.cam.position.set(95, -165, 130);
    this.orbit = new OrbitControls(this.cam, canvas);
    Object.assign(this.orbit, {
      enableDamping: false,
      zoomToCursor: true,
      minDistance: 4,
      maxDistance: 40000,
      rotateSpeed: 0.55,
    });
    // as in TinkerCAD: drag the empty ground or the right button to orbit; the middle button, or Shift with the
    // right, to pan; the wheel zooms to the pointer. (Left-dragging a part moves it instead: see tools.ts.)
    this.orbit.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    this.orbit.addEventListener('start', () => this.pivot());
    this.orbit.addEventListener('change', () => this.draw());
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#9fb5ae', 2.1));
    this.sun = new THREE.DirectionalLight('#fff6ea', 2.3);
    this.sun.position.set(-90, -140, 220);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 4;
    this.sun.shadow.normalBias = 0.6;
    const fill = new THREE.DirectionalLight('#dfeaff', 0.7);
    fill.position.set(160, 90, 60);
    this.scene.add(this.sun, this.sun.target, fill, this.hi, this.overlay);
    new ResizeObserver(() => this.size()).observe(canvas.parentElement!);
    this.size();
    this.theme();
  }
  /**
   * Orbit about what's in the middle of the view: the turning point slides along the line of sight to where it
   * meets the plate (or the middle of the design's height), so the view itself doesn't move, but turning it swings
   * round the things you're looking at rather than wherever the last zoom left the pivot.
   */
  pivot() {
    const c = this.cam.position,
      t = this.orbit.target,
      d = t.clone().sub(c).normalize(),
      z = this.middleZ();
    if (Math.abs(d.z) < 0.08) return; // looking across the plate: no good point to swing round
    const k = (z - c.z) / d.z;
    if (!(k > this.orbit.minDistance && k < this.orbit.maxDistance)) return;
    t.copy(c).addScaledVector(d, k);
    this.orbit.update();
  }
  /** Half way up what's in the design (or the plate itself when it's empty), for the orbit's turning point. */
  middleZ() {
    const l = docStore.doc.nodes.filter(n => !n.hidden);
    if (!l.length) return 0;
    const b = boundsAll(l);
    return b.isEmpty() ? 0 : Math.max(0, (b.min.z + b.max.z) / 2);
  }
  /** Picks up a new graphics setting (see graphics.ts). Smoothing changes on next start; the rest at once. */
  applyGraphics() {
    const gfx = rendererSettings();
    this.r.setPixelRatio(gfx.pixelRatio);
    this.r.shadowMap.enabled = gfx.shadows;
    this.r.shadowMap.needsUpdate = true;
    this.scene.traverse(o => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const x of Array.isArray(m) ? m : m ? [m] : []) x.needsUpdate = true;
    });
    this.size();
  }
  size() {
    const b = this.el.parentElement!.getBoundingClientRect();
    this.w = Math.max(1, b.width);
    this.h = Math.max(1, b.height);
    this.r.setSize(this.w, this.h, false);
    this.cam.aspect = this.w / this.h;
    const up = this.w < 561 ? (this.tucked ? this.h * 0.2 : 20) : this.h > 620 ? 34 : 14;
    this.cam.setViewOffset(this.w, this.h, 0, up, this.w, this.h);
    this.cam.updateProjectionMatrix();
    this.fat.forEach(m => m.resolution.set(this.w, this.h));
    this.draw();
  }
  theme() {
    known.clear();
    this.matKey = '';
    this.hiKey = '';
    this.parts.forEach(p => (p.look = ''));
    this.sync();
  }
  draw() {
    if (this.want) return;
    this.want = true;
    requestAnimationFrame(() => {
      this.want = false;
      this.frame();
    });
  }
  frame() {
    const d = this.cam.position.distanceTo(this.orbit.target);
    this.cam.near = Math.max(0.1, d / 60, d - 3000);
    this.cam.far = d + 4000;
    this.cam.updateProjectionMatrix();
    this.r.render(this.scene, this.cam);
    this.onFrame.forEach(f => f());
  }

  // ---------- the cutting mat ----------
  private makeMat(size: number) {
    if (this.mat) {
      this.scene.remove(this.mat);
      this.mat.traverse(o => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        for (const x of [mesh.material].flat() as any[]) {
          x?.map?.dispose();
          x?.dispose();
        }
      });
    }
    const g = new THREE.Group(),
      pad = size * 0.06,
      full = size + pad * 2,
      px = 2048,
      canvas = document.createElement('canvas');
    canvas.width = canvas.height = px;
    const x = canvas.getContext('2d')!,
      k = px / full,
      inch = docStore.doc.units === 'in';
    const ink = css('--mat-line'),
      step = inch ? 25.4 : 10,
      fine = inch ? 25.4 / 8 : size > 300 ? 5 : 1;
    x.fillStyle = css('--mat');
    x.fillRect(0, 0, px, px);
    x.strokeStyle = x.fillStyle = ink;
    x.lineCap = 'butt';
    const X = (v: number) => (v + size / 2 + pad) * k,
      half = size / 2;
    const run = (d: number, w: number, a: number) => {
      x.globalAlpha = a;
      x.lineWidth = w;
      x.beginPath();
      for (let v = 0; v <= half + 1e-6; v += d)
        for (const s of v ? [v, -v] : [v]) {
          x.moveTo(X(s), X(-half));
          x.lineTo(X(s), X(half));
          x.moveTo(X(-half), X(s));
          x.lineTo(X(half), X(s));
        }
      x.stroke();
    };
    if (fine * k > 5) run(fine, 1, 0.16);
    run(step, 2, 0.5);
    x.globalAlpha = 0.95;
    x.lineWidth = 3.5;
    x.beginPath();
    x.moveTo(X(0), X(-half));
    x.lineTo(X(0), X(half));
    x.moveTo(X(-half), X(0));
    x.lineTo(X(half), X(0));
    x.stroke();
    x.strokeRect(X(-half), X(-half), size * k, size * k);
    x.globalAlpha = 0.07;
    const pad0 = (u: number, v: number, a: number, b: number, t = 0) => {
      x.beginPath();
      x.ellipse(X(u * size), X(v * size), a * size * k, b * size * k, t, 0, 7);
      x.fill();
    };
    pad0(0, 0.08, 0.155, 0.125);
    pad0(-0.2, -0.05, 0.058, 0.078, -0.45);
    pad0(-0.075, -0.15, 0.06, 0.085, -0.12);
    pad0(0.075, -0.15, 0.06, 0.085, 0.12);
    pad0(0.2, -0.05, 0.058, 0.078, 0.45);
    x.font = `600 ${Math.round(pad * k * 0.34)}px Lexend, sans-serif`.replace('Lexend', '"Fredoka Variable"');
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.globalAlpha = 0.95;
    const each = inch ? 1 : size > 300 ? 5 : 2;
    for (let i = -Math.floor(half / step); i <= half / step; i++) {
      if (i % each) continue;
      const t = String(inch ? i : docStore.doc.units === 'cm' ? i : i * step);
      // the bottom row's zero names the unit, so the numbers are never bare: "0 mm"
      x.fillText(i ? t : `0 ${docStore.doc.units}`, X(i * step), X(half + pad * 0.42));
      x.fillText(t, X(-half - pad * 0.46), X(-i * step));
    }
    const tx = new THREE.CanvasTexture(canvas);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.anisotropy = this.r.capabilities.getMaxAnisotropy();
    tx.generateMipmaps = true;
    const sh = new THREE.Shape(),
      R = pad * 0.6,
      a = -full / 2,
      b = full / 2;
    sh.moveTo(a + R, a);
    sh.lineTo(b - R, a);
    sh.quadraticCurveTo(b, a, b, a + R);
    sh.lineTo(b, b - R);
    sh.quadraticCurveTo(b, b, b - R, b);
    sh.lineTo(a + R, b);
    sh.quadraticCurveTo(a, b, a, b - R);
    sh.lineTo(a, a + R);
    sh.quadraticCurveTo(a, a, a + R, a);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 2.2, bevelEnabled: false, curveSegments: 10 }),
      uv = geo.attributes.uv as THREE.BufferAttribute,
      p = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) - a) / full, (p.getY(i) - a) / full);
    const top = new THREE.MeshLambertMaterial({ map: tx }),
      side = new THREE.MeshLambertMaterial({ color: css('--mat-side') }),
      m = new THREE.Mesh(geo, [top, side]);
    m.position.z = -2.22;
    m.receiveShadow = true;
    g.add(m);
    this.rug(g, full);
    this.mat = g;
    this.scene.add(g);
  }

  /** The mat is a critter having a lie-down: fluffy rim, ears at the back, paws at the front. */
  private rug(g: THREE.Group, full: number) {
    const critter = sona(),
      h = full / 2,
      rim = full * 0.05,
      R = full * 0.07,
      len = Math.min(9, full * 0.028),
      solid = (sh: THREE.Shape, z: number, depth: number, color: string, hair: number, mark = false) => {
        const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 14 }),
          mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
        mesh.position.z = z;
        mesh.receiveShadow = true;
        g.add(mesh);
        if (hair) {
          const mesh = fluff(
            geo,
            color,
            { len: hair, mark: mark ? (critter.mark === 'tips' ? 'plain' : critter.mark) : 'plain', c2: critter.c2 },
            0,
            depth,
            full * 0.5,
          );
          mesh.position.z = z;
          g.add(mesh);
        }
        return mesh;
      };
    const box = (p: THREE.Path, e: number, r: number) => {
      p.moveTo(-e + r, -e);
      p.lineTo(e - r, -e);
      p.quadraticCurveTo(e, -e, e, -e + r);
      p.lineTo(e, e - r);
      p.quadraticCurveTo(e, e, e - r, e);
      p.lineTo(-e + r, e);
      p.quadraticCurveTo(-e, e, -e, e - r);
      p.lineTo(-e, -e + r);
      p.quadraticCurveTo(-e, -e, -e + r, -e);
    };
    const fur = css('--fur'),
      edge = new THREE.Shape();
    box(edge, h + rim, R + rim);
    const hole = new THREE.Path();
    box(hole, h - full * 0.004, R * 0.5);
    edge.holes.push(hole);
    solid(edge, -2.2, 1.7, fur, len, true);
    const k = full * 0.0062,
      ear = (sg: number, scale: number): THREE.Shape => {
        const e = new THREE.Shape(),
          K = k * scale;
        if (critter.ears === 'round') e.absarc(0, 10 * K, 15 * K, 0, Math.PI * 2, false);
        else if (critter.ears === 'long') {
          e.moveTo(-9 * K, 0);
          e.bezierCurveTo(-16 * K, 26 * K, -11 * K, 52 * K, 0, 54 * K);
          e.bezierCurveTo(11 * K, 52 * K, 16 * K, 26 * K, 9 * K, 0);
        } else {
          const w = critter.ears === 'cat' ? 18 : 16,
            t = critter.ears === 'cat' ? 30 : 38;
          e.moveTo(-w * K, -4 * K);
          e.quadraticCurveTo(-w * 0.8 * K, t * 0.6 * K, sg * 3 * K, t * K);
          e.quadraticCurveTo(w * 0.8 * K, t * 0.6 * K, w * K, -4 * K);
        }
        return e;
      };
    const place = (from: number, f: () => void) => {
      f();
      for (const c of g.children.slice(from)) c.updateMatrix();
    };
    for (const sg of [-1, 1]) {
      let n = g.children.length;
      place(n, () => {
        solid(ear(sg, 1), -2.3, 1.6, fur, len);
      });
      n = g.children.length - 2;
      const inner = solid(ear(sg, 0.56), -0.6, 0.5, css('--bean'), len * 0.35);
      void inner;
      for (const c of g.children.slice(n)) {
        c.position.x += sg * full * 0.34;
        c.position.y += h + rim * 0.6;
        c.rotation.z = -sg * 0.2;
      }
      const px = sg * full * 0.36,
        py = -h - rim * 1.5,
        pr = full * 0.075,
        paw = new THREE.Shape();
      paw.absellipse(0, 0, pr * 1.12, pr, 0, Math.PI * 2, false);
      n = g.children.length;
      solid(paw, -2.3, 1.8, fur, len);
      const dot = (x: number, y: number, rx: number, ry: number) => {
        const b = new THREE.Shape();
        b.absellipse(x * pr, y * pr, rx * pr, ry * pr, 0, Math.PI * 2, false);
        solid(b, -0.5, len * 0.62, css('--bean'), 0);
      };
      dot(0, 0.24, 0.46, 0.36);
      for (const [x, y] of [
        [-0.68, -0.16],
        [-0.26, -0.56],
        [0.26, -0.56],
        [0.68, -0.16],
      ])
        dot(x, y, 0.2, 0.24);
      for (const c of g.children.slice(n)) {
        c.position.x += px;
        c.position.y += py;
      }
    }
  }

  // ---------- parts ----------
  private lookKey(node: Node, sel: boolean) {
    return [
      node.color,
      node.see,
      node.shine,
      node.hole,
      node.hidden,
      sel && Math.min(2, docStore.sel.length),
      node.locked,
      node.fur?.len,
      node.fur?.mark,
      node.fur?.c2,
      this.clip.length,
    ].join();
  }
  sync() {
    const mk = docStore.doc.mat + docStore.doc.units;
    if (mk !== this.matKey && this.r) {
      this.matKey = mk;
      this.makeMat(docStore.doc.mat);
    }
    const tuck = docStore.sel.length > 0 && docStore.tool === 'select';
    if (tuck !== this.tucked && this.r) {
      this.tucked = tuck;
      if (this.w < 561) this.size();
    } // on a phone, slide the scene up out of the panel's way
    const live = new Set<string>();
    let moved = false;
    for (const node of docStore.doc.nodes) {
      live.add(node.id);
      let p = this.parts.get(node.id);
      const built = docStore.built.get(node.id);
      if (!p) {
        const g = new THREE.Group(),
          mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial()),
          lines = new THREE.LineSegments(
            new THREE.BufferGeometry(),
            new THREE.LineBasicMaterial({ transparent: true }),
          );
        mesh.castShadow = mesh.receiveShadow = true;
        g.add(mesh, lines);
        g.matrixAutoUpdate = false;
        mesh.userData.id = node.id;
        this.parts.set(node.id, (p = { g, mesh, lines }));
        this.scene.add(g);
      }
      if (built && p.built !== built) {
        p.built = built;
        p.mesh.geometry.dispose();
        p.lines.geometry.dispose();
        const q = new THREE.BufferGeometry();
        q.setAttribute('position', new THREE.BufferAttribute(built.pos, 3));
        q.setAttribute('normal', new THREE.BufferAttribute(built.nor, 3));
        q.setIndex(new THREE.BufferAttribute(built.idx, 1));
        p.mesh.geometry = q;
        if (built.idx.length > 90000)
          (q as any).boundsTree = new MeshBVH(q, { strategy: CENTER, indirect: true, maxLeafTris: 20 } as any);
        const l = new THREE.BufferGeometry();
        l.setAttribute('position', new THREE.BufferAttribute(built.lines, 3));
        p.lines.geometry = l;
        this.unglow(p);
        p.look = '';
        moved = true;
      }
      p.g.matrix.copy(matrixOf(node));
      p.g.matrixWorldNeedsUpdate = true;
      const sel = docStore.sel.includes(node.id),
        look = this.lookKey(node, sel);
      if (p.look !== look) {
        p.look = look;
        p.g.visible = !node.hidden;
        (p.mesh.material as THREE.Material).dispose();
        p.mesh.material = node.hole
          ? this.holeMat()
          : new THREE.MeshStandardMaterial({
              color: node.color,
              roughness: node.shine ? 0.32 : 0.62,
              metalness: node.shine ? 0.75 : 0.02,
              ...(node.see
                ? { transparent: true, opacity: 1 - node.see, depthWrite: false, side: THREE.DoubleSide }
                : {}),
              polygonOffset: true,
              polygonOffsetFactor: 1,
              polygonOffsetUnits: 1,
              ...(sel && built && !built.lines.length && !node.fur
                ? { emissive: css('--pick'), emissiveIntensity: 0.28 }
                : {}),
            });
        const cut = this.clip.length ? this.clip : null;
        (p.mesh.material as THREE.Material).clippingPlanes = cut;
        if (cut) (p.mesh.material as THREE.Material).side = THREE.DoubleSide; // see into a part with no cut face
        p.mesh.castShadow = !node.hole;
        p.mesh.renderOrder = node.hole ? 5 : 0;
        const lm = p.lines.material as THREE.LineBasicMaterial;
        lm.color.set(node.hole ? css('--hole-edge') : node.color).multiplyScalar(node.hole ? 1 : 0.38);
        lm.opacity = node.hole ? 0.9 : node.see ? 0.12 : 0.75;
        lm.clippingPlanes = cut;
        p.mesh.castShadow = !node.see;
        this.unfur(p);
        if (!cut && node.fur && node.fur.len > 0.01 && !node.hole && built?.idx.length && built.idx.length < 450000) {
          p.fur = fluff(
            p.mesh.geometry,
            node.color,
            node.fur,
            built.min[2],
            built.max[2],
            Math.max(...[0, 1, 2].map(i => built.max[i] - built.min[i])),
          );
          p.g.add(p.fur);
        }
        if (p.fur) setFluff(p.fur, node.fur!.len * (sel && docStore.sel.length === 1 ? 0.3 : 1));
        p.lines.visible = !p.fur; // a lone selected part gets a trim, so its edges and faces can be found
        if (sel && built && built.lines.length && !(p.fur && docStore.sel.length > 1)) {
          if (!p.glow) {
            p.glow = new THREE.Group();
            const under = this.fatLines(built.lines, '#ffffff', 4.4);
            under.renderOrder = 7;
            (under.material as LineMaterial).opacity = 0.75;
            p.glow.add(under, this.fatLines(built.lines, css('--pick'), 2.8));
            if (cut) p.glow.children.forEach(c => ((c as any).material.clippingPlanes = cut));
            p.g.add(p.glow);
          }
        } else this.unglow(p);
        moved = true;
      }
    }
    for (const [id, p] of this.parts)
      if (!live.has(id)) {
        this.unfur(p);
        this.scene.remove(p.g);
        p.mesh.geometry.dispose();
        p.lines.geometry.dispose();
        this.parts.delete(id);
        moved = true;
      }
    void moved;
    this.shade();
    this.highlight();
    this.draw();
  }
  private unfur(p: Part) {
    if (!p.fur) return;
    p.g.remove(p.fur);
    (p.fur.material as THREE.Material).dispose();
    p.fur = undefined;
  }
  private unglow(p: Part) {
    if (!p.glow) return;
    p.g.remove(p.glow);
    p.glow.children.forEach(c => (c as LineSegments2).geometry.dispose());
    p.glow = undefined;
  }
  private shade() {
    const b = boundsAll(docStore.doc.nodes.filter(node => !node.hidden)),
      r = Math.max(60, b.isEmpty() ? 60 : b.getSize(new THREE.Vector3()).length() * 0.75),
      c = b.isEmpty() ? new THREE.Vector3() : b.getCenter(new THREE.Vector3()),
      s = this.sun.shadow.camera;
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).add(new THREE.Vector3(-0.36, -0.56, 0.88).multiplyScalar(r * 3));
    Object.assign(s, { left: -r, right: r, top: r, bottom: -r, near: r * 0.5, far: r * 6 });
    s.updateProjectionMatrix();
    this.r.shadowMap.needsUpdate = true;
  }
  private holeMat() {
    const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const a = new THREE.Color(css('--hole-a')),
      b = new THREE.Color(css('--hole-b'));
    m.onBeforeCompile = s => {
      s.uniforms.ca = { value: a };
      s.uniforms.cb = { value: b };
      s.fragmentShader =
        'uniform vec3 ca,cb;\n' +
        s.fragmentShader.replace(
          '#include <opaque_fragment>',
          'float st=smoothstep(.46,.54,abs(fract((gl_FragCoord.x+gl_FragCoord.y)/18.)-.5)*2.);gl_FragColor=vec4(mix(ca,cb,st),.36);',
        );
    };
    return m;
  }
  fatLines(p: ArrayLike<number>, color: string, width: number, through = false) {
    const g = new LineSegmentsGeometry();
    g.setPositions(p as Float32Array);
    const m = new LineMaterial({
      color: new THREE.Color(color).getHex(),
      linewidth: width,
      transparent: true,
      depthTest: !through,
    });
    m.resolution.set(this.w, this.h);
    this.fat.push(m);
    if (this.fat.length > 80) this.fat.splice(0, 30);
    const l = new LineSegments2(g, m);
    l.renderOrder = 8;
    return l;
  }

  // ---------- face / edge highlight ----------
  hover: { id: string; kind: 'face' | 'edge'; i: number } | null = null;
  private hiKey = '';
  highlight() {
    const l: { id: string; kind: string; ids: number[]; soft: boolean }[] = [];
    if (docStore.sub) l.push({ ...docStore.sub, soft: false });
    if (this.hover && !(docStore.sub?.kind === this.hover.kind && docStore.sub.ids.includes(this.hover.i)))
      l.push({ id: this.hover.id, kind: this.hover.kind, ids: [this.hover.i], soft: true });
    const key =
      JSON.stringify(l) +
      l.map(x => docStore.built.get(x.id)?.key.length + (docStore.node(x.id)?.pos.join() || '')).join();
    if (key === this.hiKey) return;
    this.hiKey = key;
    for (const c of [...this.hi.children]) {
      this.hi.remove(c);
      (c as any).geometry.dispose();
    }
    for (const x of l) {
      const node = docStore.node(x.id),
        built = docStore.built.get(x.id);
      if (!node || !built) continue;
      for (const i of x.ids) {
        let o: THREE.Object3D;
        if (x.kind === 'edge') {
          const e = built.edges[i];
          if (!e) continue;
          o = this.fatLines(
            built.lines.subarray(e.start * 3, (e.start + e.count) * 3),
            css('--pick'),
            x.soft ? 4 : 6,
            !x.soft,
          );
        } else {
          const f = built.faces[i];
          if (!f) continue;
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.BufferAttribute(built.pos, 3));
          g.setIndex(new THREE.BufferAttribute(built.idx.slice(f.start, f.start + f.count), 1));
          o = new THREE.Mesh(
            g,
            new THREE.MeshBasicMaterial({
              color: css('--pick'),
              transparent: true,
              opacity: x.soft ? 0.28 : 0.62,
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: -1,
              polygonOffsetUnits: -1,
              side: THREE.DoubleSide,
            }),
          );
        }
        o.applyMatrix4(matrixOf(node));
        this.hi.add(o);
      }
    }
    this.draw();
  }

  // ---------- picking ----------
  private ray = Object.assign(new THREE.Raycaster(), { firstHitOnly: true });
  private aim(x: number, y: number) {
    this.cam.updateMatrixWorld();
    this.ray.setFromCamera(new THREE.Vector2((x / this.w) * 2 - 1, 1 - (y / this.h) * 2), this.cam);
    return this.ray;
  }
  pick(x: number, y: number, skip: string[] = []): Hit | null {
    const r = this.aim(x, y),
      ms: THREE.Mesh[] = [];
    this.parts.forEach((p, id) => {
      if (p.g.visible && p.built?.idx.length && !skip.includes(id)) {
        p.g.updateMatrixWorld();
        ms.push(p.mesh);
      }
    });
    const hs = r.intersectObjects(ms, false);
    if (!hs.length) return this.lining ? null : this.pickLines(x, y, skip);
    const h = hs[0],
      id = h.object.userData.id as string,
      t = h.faceIndex! * 3; // a solid just behind a see-through hole still belongs to the hole
    const f = this.parts.get(id)!.built!.faces.findIndex(q => t >= q.start && t < q.start + q.count);
    const nrm = h.face!.normal.clone().transformDirection(h.object.matrixWorld);
    if (nrm.dot(r.ray.direction) > 0) nrm.negate();
    const fi = this.parts.get(id)!.built!.faces[f];
    if (fi?.kind === 'flat') {
      const q = new THREE.Vector3(...fi.n).transformDirection(h.object.matrixWorld);
      if (q.dot(nrm) > 0.5) nrm.copy(q);
    }
    return { id, point: h.point, normal: nrm, face: f, dist: h.distance };
  }
  /** Sketches kept as lines have nothing solid to hit, so they are picked by coming within a few pixels of a line. */
  private lining = false;
  private pickLines(x: number, y: number, skip: string[]): Hit | null {
    let best: Hit | null = null,
      bd = 8;
    this.lining = true; // pickEdge looks for a face in front: that look must not come back here
    this.parts.forEach((p, id) => {
      if (!p.g.visible || !p.built?.wire || skip.includes(id)) return;
      const e = this.pickEdge(x, y, id, bd);
      if (!e) return;
      const s = this.screen(e.point),
        d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) {
        bd = d;
        const n = this.cam.position.clone().sub(e.point).normalize();
        best = { id, point: e.point, normal: n, face: -1, dist: e.point.distanceTo(this.cam.position) };
      }
    });
    this.lining = false;
    return best;
  }
  pickEdge(x: number, y: number, id: string, px = 9): { i: number; point: THREE.Vector3 } | null {
    const p = this.parts.get(id);
    if (!p?.built?.edges.length) return null;
    const built = p.built,
      m = p.g.matrix,
      face = this.pick(x, y),
      a = new THREE.Vector3(),
      c = new THREE.Vector3(),
      A = new THREE.Vector2(),
      C = new THREE.Vector2(),
      P = new THREE.Vector2(x, y);
    let best: any = null,
      bd = px;
    built.edges.forEach((e, i) => {
      for (let k = e.start; k < e.start + e.count - 1; k += 2) {
        a.fromArray(built.lines, k * 3).applyMatrix4(m);
        c.fromArray(built.lines, k * 3 + 3).applyMatrix4(m);
        const s = this.screen(a),
          t = this.screen(c);
        A.set(s.x, s.y);
        C.set(t.x, t.y);
        const d = C.clone().sub(A),
          L = d.lengthSq(),
          u = L ? Math.max(0, Math.min(1, P.clone().sub(A).dot(d) / L)) : 0,
          q = A.clone().addScaledVector(d, u).distanceTo(P);
        if (q >= bd) continue;
        const w = a.clone().lerp(c, u);
        if (face && w.distanceTo(this.cam.position) > face.dist + this.px(w) * 10) continue;
        bd = q;
        best = { i, point: w };
      }
    });
    return best;
  }
  screen(v: THREE.Vector3) {
    const p = v.clone().project(this.cam);
    return { x: ((p.x + 1) / 2) * this.w, y: ((1 - p.y) / 2) * this.h, ok: p.z < 1 };
  }
  onPlane(x: number, y: number, o: THREE.Vector3, n: THREE.Vector3) {
    return this.aim(x, y).ray.intersectPlane(
      new THREE.Plane().setFromNormalAndCoplanarPoint(n, o),
      new THREE.Vector3(),
    );
  }
  /** How far along a line (through o, direction d) the pointer is. */
  onLine(x: number, y: number, o: THREE.Vector3, d: THREE.Vector3) {
    const r = this.aim(x, y).ray,
      w = o.clone().sub(r.origin),
      b = d.dot(r.direction),
      den = 1 - b * b;
    if (den < 1e-3) return null;
    return (b * w.dot(r.direction) - w.dot(d)) / den;
  }
  px(at: THREE.Vector3) {
    return (2 * Math.tan((this.cam.fov * Math.PI) / 360) * at.distanceTo(this.cam.position)) / this.h;
  }

  // ---------- camera ----------
  private anim = 0;
  fly(pos: THREE.Vector3, target: THREE.Vector3, ms = 320) {
    cancelAnimationFrame(this.anim);
    const t0 = performance.now(),
      o0 = this.orbit.target.clone(),
      s0 = new THREE.Spherical().setFromVector3(toY(this.cam.position.clone().sub(o0))),
      s1 = new THREE.Spherical().setFromVector3(toY(pos.clone().sub(target)));
    let dt = s1.theta - s0.theta;
    if (s1.phi < 0.002 || s1.phi > Math.PI - 0.002) {
      if (s1.phi < 0.002) s1.phi = 0.0015;
    }
    dt = ((((dt + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) ms = 0;
    const go = () => {
      const k = ms ? Math.min(1, (performance.now() - t0) / ms) : 1,
        e = 1 - (1 - k) ** 3,
        o = o0.clone().lerp(target, e),
        s = new THREE.Spherical(
          s0.radius * (s1.radius / s0.radius) ** e,
          s0.phi + (s1.phi - s0.phi) * e,
          s0.theta + dt * e,
        );
      this.orbit.target.copy(o);
      this.cam.position.copy(o).add(fromY(new THREE.Vector3().setFromSpherical(s)));
      this.orbit.update();
      this.frame();
      if (k < 1) this.anim = requestAnimationFrame(go);
    };
    go();
  }
  look(dir: V3, box?: THREE.Box3) {
    const d = new THREE.Vector3(...dir).normalize();
    if (box && !box.isEmpty()) {
      const c = box.getCenter(new THREE.Vector3()),
        r = Math.max(6, box.getSize(new THREE.Vector3()).length() / 2),
        dist = (r * 1.35) / Math.sin((this.cam.fov * Math.PI) / 360) / Math.min(1, this.cam.aspect * 0.95);
      this.fly(c.clone().addScaledVector(d, dist), c);
    } else {
      const t = this.orbit.target,
        dist = this.cam.position.distanceTo(t);
      this.fly(t.clone().addScaledVector(d, dist), t.clone());
    }
  }
  fit(ids = docStore.sel) {
    const l = docStore.doc.nodes.filter(node => !node.hidden && (!ids.length || ids.includes(node.id))),
      b = boundsAll(l);
    const d = this.cam.position.clone().sub(this.orbit.target).normalize();
    this.look(
      [d.x, d.y, d.z],
      b.isEmpty() ? new THREE.Box3(new THREE.Vector3(-70, -70, 0), new THREE.Vector3(70, 70, 20)) : b,
    );
  }
  setFlat(on: boolean) {
    const f = on ? 4 : 40,
      k = Math.tan((this.cam.fov * Math.PI) / 360) / Math.tan((f * Math.PI) / 360),
      t = this.orbit.target;
    this.flat = on;
    this.cam.position.sub(t).multiplyScalar(k).add(t);
    this.cam.fov = f;
    this.orbit.update();
    this.draw();
  }

  /** Small pictures for the shape shelf, rendered from the real solids. */
  thumbs(list: Built[], color: (t: string) => string): Record<string, string> {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(128, 128);
    const s = new THREE.Scene(),
      c = new THREE.PerspectiveCamera(22, 1, 1, 2000),
      out: Record<string, string> = {};
    c.up.set(0, 0, 1);
    s.add(new THREE.HemisphereLight('#fff', '#93a9a2', 2.3));
    const d = new THREE.DirectionalLight('#fff6ea', 2.4);
    d.position.set(-2, -4, 6);
    s.add(d);
    for (const built of list) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(built.pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(built.nor, 3));
      g.setIndex(new THREE.BufferAttribute(built.idx, 1));
      const mesh = new THREE.Mesh(
          g,
          new THREE.MeshStandardMaterial({
            color: color(built.id),
            roughness: 0.62,
            polygonOffset: true,
            polygonOffsetFactor: 1,
          }),
        ),
        lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.BufferAttribute(built.lines, 3));
      const l = new THREE.LineSegments(
        lg,
        new THREE.LineBasicMaterial({ color: new THREE.Color(color(built.id)).multiplyScalar(0.4) }),
      );
      s.add(mesh, l);
      const q = new THREE.Box3(new THREE.Vector3(...built.min), new THREE.Vector3(...built.max)),
        o = q.getCenter(new THREE.Vector3()),
        R = q.getSize(new THREE.Vector3()).length() / 2;
      c.position
        .copy(o)
        .add(new THREE.Vector3(0.55, -1, 0.72).normalize().multiplyScalar((R * 1.04) / Math.sin((11 * Math.PI) / 180)));
      c.lookAt(o);
      r.render(s, c);
      out[built.id] = r.domElement.toDataURL();
      s.remove(mesh, l);
      g.dispose();
      lg.dispose();
    }
    r.dispose();
    r.forceContextLoss();
    return out;
  }
  /** One picture of several built parts, each where its node puts it: for kits. */
  thumbParts(list: { built: Built; node: { pos: V3; q: Quat; color: string } }[], color: (n: any) => string): string {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(128, 128);
    const s = new THREE.Scene(),
      c = new THREE.PerspectiveCamera(22, 1, 1, 4000),
      all = new THREE.Box3(),
      junk: { dispose(): void }[] = [];
    c.up.set(0, 0, 1);
    s.add(new THREE.HemisphereLight('#fff', '#93a9a2', 2.3));
    const d = new THREE.DirectionalLight('#fff6ea', 2.4);
    d.position.set(-2, -4, 6);
    s.add(d);
    for (const { built, node } of list) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(built.pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(built.nor, 3));
      g.setIndex(new THREE.BufferAttribute(built.idx, 1));
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.BufferAttribute(built.lines, 3));
      const mat = new THREE.MeshStandardMaterial({
          color: color(node),
          roughness: 0.62,
          polygonOffset: true,
          polygonOffsetFactor: 1,
        }),
        lm = new THREE.LineBasicMaterial({ color: new THREE.Color(color(node)).multiplyScalar(0.4) }),
        grp = new THREE.Group();
      grp.add(new THREE.Mesh(g, mat), new THREE.LineSegments(lg, lm));
      grp.matrixAutoUpdate = false;
      grp.matrix.copy(matrixOf(node));
      grp.updateMatrixWorld(true);
      s.add(grp);
      all.expandByObject(grp);
      junk.push(g, lg, mat, lm);
    }
    const o = all.getCenter(new THREE.Vector3()),
      R = all.getSize(new THREE.Vector3()).length() / 2 || 10;
    c.position
      .copy(o)
      .add(new THREE.Vector3(0.55, -1, 0.72).normalize().multiplyScalar((R * 1.04) / Math.sin((11 * Math.PI) / 180)));
    c.lookAt(o);
    r.render(s, c);
    const url = r.domElement.toDataURL();
    junk.forEach(j => j.dispose());
    r.dispose();
    r.forceContextLoss();
    return url;
  }
}
const toY = (v: THREE.Vector3) => new THREE.Vector3(v.x, v.z, -v.y),
  fromY = (v: THREE.Vector3) => new THREE.Vector3(v.x, -v.z, v.y);
/** The 3D Design view: mat, parts, highlights, camera and picking. Draws only when something changes. */
export const viewport = new View();
