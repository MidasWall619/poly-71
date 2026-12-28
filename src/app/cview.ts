// FurForm's circuit engine: its own renderer, camera, lights and scene, separate from the 3D design workspace.
import * as THREE from 'three';
import { rendererSettings } from './graphics';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { V3 } from '../shared/types';
import type { M } from './tube3d';

/** One coloured piece to draw: its mesh in local millimetres, placed at origin. */
export interface Shape {
  id: string;
  group: string;
  key: string;
  origin: V3;
  color: string;
  see?: number;
  shine?: boolean;
  name: string;
  mesh: () => M;
  /** light of its own, for spectrum vision */ emit?: string;
  glow?: number;
}
/** A pin as shown in the circuit's 3D view: its key ("partId.pin") and where it is (mm). */
export interface Pin {
  key: string;
  at: V3;
  color: string;
  label: string;
}
const ACCENT = 0xf58fb0;

/** The Circuit section's own 3D engine: renderer, camera, lights and scene, separate from 3D Design's. */
export class Bench {
  readonly canvas = document.createElement('canvas');
  readonly overlay = document.createElement('div');
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly cam = new THREE.PerspectiveCamera(32, 1, 1, 40000);
  readonly controls: OrbitControls;
  private root = new THREE.Group();
  private meshes = new Map<string, THREE.Mesh>();
  private geos = new Map<string, THREE.BufferGeometry>();
  private used = new Set<string>();
  private mats = new Map<string, THREE.Material>();
  private pinRoot = new THREE.Group();
  private probeRoot = new THREE.Group();
  private pinMeshes = new Map<string, THREE.Mesh>();
  private selBox: THREE.Box3Helper | null = null;
  private key: THREE.DirectionalLight;
  private pending = false;
  private band: THREE.Line | null = null;
  pins: Pin[] = [];
  onFrame?: () => void;
  labels = false;
  constructor(
    readonly host: HTMLElement,
    opts: { floor?: boolean } = {},
  ) {
    this.canvas.className = 'bench';
    this.overlay.className = 'bench-over';
    host.append(this.canvas, this.overlay);
    const gfx = rendererSettings();
    const r = (this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: gfx.antialias,
      preserveDrawingBuffer: true,
    }));
    r.setPixelRatio(gfx.pixelRatio);
    r.shadowMap.enabled = gfx.shadows;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.background = new THREE.Color(
      getComputedStyle(document.documentElement).colorScheme === 'dark' ||
        matchMedia('(prefers-color-scheme: dark)').matches
        ? 0x1a1f1b
        : 0xe9efe7,
    );
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x5a5048, 0.55));
    const k = (this.key = new THREE.DirectionalLight(0xfff4e6, 2.2));
    k.position.set(300, -420, 640);
    k.castShadow = true;
    k.shadow.mapSize.set(2048, 2048);
    k.shadow.bias = -0.0004;
    k.shadow.normalBias = 0.6;
    this.scene.add(k, k.target);
    const f = new THREE.DirectionalLight(0xdde8ff, 0.6);
    f.position.set(-400, 300, 300);
    this.scene.add(f);
    if (opts.floor !== false) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(6000, 6000),
        new THREE.MeshStandardMaterial({ color: 0x9c7a55, roughness: 0.85 }),
      );
      mesh.receiveShadow = true;
      mesh.position.z = -0.05;
      mesh.name = 'floor';
      this.scene.add(mesh);
      const g = new THREE.GridHelper(2000, 200, 0x6e5538, 0x86694a);
      g.rotation.x = Math.PI / 2;
      (g.material as THREE.Material).transparent = true;
      (g.material as THREE.Material).opacity = 0.25;
      this.scene.add(g);
    }
    this.cam.up.set(0, 0, 1);
    this.cam.position.set(260, -380, 300);
    this.controls = new OrbitControls(this.cam, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.addEventListener('change', () => this.draw());
    this.scene.add(this.root, this.pinRoot, this.probeRoot);
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }
  private low = 0;
  /** Keep the bottom of the view for a panel: the scene centres in what's left. */
  inset(px: number) {
    this.low = Math.max(0, px);
    this.resize();
  }
  private resize() {
    const w = this.host.clientWidth,
      h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    const v = Math.max(80, h - this.low);
    this.cam.aspect = w / v;
    if (this.low) this.cam.setViewOffset(w, h + this.low, 0, this.low, w, h);
    else this.cam.clearViewOffset();
    this.cam.updateProjectionMatrix();
    this.draw();
  }
  draw() {
    if (this.pending) return;
    this.pending = true;
    requestAnimationFrame(() => {
      this.pending = false;
      const moving = this.controls.update();
      this.renderer.render(this.scene, this.cam);
      this.place();
      this.onFrame?.();
      if (moving) this.draw();
    });
  }
  /** Smooth where a surface curves, crisp where it folds. */
  private geo(key: string, mesh: () => M) {
    this.used.add(key);
    let g = this.geos.get(key);
    if (!g) {
      const m = mesh(),
        b = new THREE.BufferGeometry();
      b.setAttribute('position', new THREE.Float32BufferAttribute(m.v, 3));
      b.setIndex(m.t);
      g = m.t.length ? toCreasedNormals(b, 0.62) : b;
      b.dispose();
      g.computeBoundingSphere();
      this.geos.set(key, g);
    }
    return g;
  }
  private mat(color: string, see = 0, shine = false, glow = false, emit?: string, gk = 0) {
    const k = `${color}|${see}|${shine}|${glow}|${emit ?? ''}|${gk.toFixed(2)}`;
    let m = this.mats.get(k);
    if (!m && emit) {
      m =
        see > 0
          ? new THREE.MeshStandardMaterial({
              color,
              emissive: new THREE.Color(emit),
              emissiveIntensity: gk,
              transparent: true,
              opacity: 0.35 + Math.min(0.5, gk * 0.2),
              depthWrite: false,
              side: THREE.DoubleSide,
              roughness: 0.4,
            })
          : new THREE.MeshStandardMaterial({
              color,
              emissive: new THREE.Color(emit),
              emissiveIntensity: gk,
              roughness: 0.7,
              metalness: 0,
            });
      this.mats.set(k, m);
    }
    if (!m) {
      m =
        see > 0
          ? new THREE.MeshPhysicalMaterial({
              color,
              transparent: true,
              opacity: Math.max(0.12, 1 - see * 0.9),
              roughness: 0.06,
              metalness: 0,
              clearcoat: 1,
              clearcoatRoughness: 0.05,
              depthWrite: false,
              side: THREE.DoubleSide,
              envMapIntensity: 1.3,
            })
          : shine
            ? new THREE.MeshStandardMaterial({ color, metalness: 0.92, roughness: 0.26, envMapIntensity: 1.1 })
            : new THREE.MeshStandardMaterial({
                color,
                roughness: 0.58,
                metalness: 0.04,
                ...(glow ? { emissive: new THREE.Color(color), emissiveIntensity: 0.9 } : {}),
              });
      this.mats.set(k, m);
    }
    return m;
  }
  show(shapes: Shape[]) {
    this.used.clear();
    const seen = new Set<string>();
    for (const s of shapes) {
      const g = this.geo(s.key, s.mesh),
        m = this.mat(
          s.color,
          s.see,
          s.shine,
          !this.dark && /glow|phosphor|filament/.test(s.name),
          s.emit,
          Math.round((s.glow ?? 0) * 20) / 20,
        );
      let mesh = this.meshes.get(s.id);
      if (!mesh) {
        mesh = new THREE.Mesh(g, m);
        this.root.add(mesh);
        this.meshes.set(s.id, mesh);
      } else {
        mesh.geometry = g;
        mesh.material = m;
      }
      mesh.castShadow = !s.see;
      mesh.receiveShadow = true;
      mesh.renderOrder = s.see ? 2 : 0;
      mesh.position.set(s.origin[0], s.origin[1], s.origin[2]);
      mesh.userData = { group: s.group, name: s.name };
      seen.add(s.id);
    }
    for (const [id, me] of this.meshes)
      if (!seen.has(id)) {
        this.root.remove(me);
        this.meshes.delete(id);
      }
    for (const [k, g] of this.geos)
      if (!this.used.has(k)) {
        g.dispose();
        this.geos.delete(k);
      }
    this.draw();
  }
  private dark = false;
  private saved: {
    bg: THREE.Color | THREE.Texture | null;
    env: THREE.Texture | null;
    li: [THREE.Light, number][];
    exp: number;
  } | null = null;
  /** Spectrum vision: the room goes dark, so only what the parts give off is seen. */
  vision(on: boolean) {
    if (on === this.dark) return;
    this.dark = on;
    const floor = this.scene.getObjectByName('floor'),
      lights = this.scene.children.filter((o): o is THREE.Light => (o as THREE.Light).isLight);
    if (on) {
      this.saved = {
        bg: this.scene.background as THREE.Color,
        env: this.scene.environment,
        li: lights.map(l => [l, l.intensity]),
        exp: this.renderer.toneMappingExposure,
      };
      this.scene.background = new THREE.Color(0x040605);
      this.scene.environment = null;
      for (const l of lights) l.intensity *= 0.035;
      this.renderer.toneMappingExposure = 1.3;
      if (floor) floor.visible = false;
      this.scene.children.forEach(o => {
        if ((o as THREE.GridHelper).isLine && o.name !== 'floor') o.visible = false;
      });
    } else if (this.saved) {
      this.scene.background = this.saved.bg;
      this.scene.environment = this.saved.env;
      for (const [l, i] of this.saved.li) l.intensity = i;
      this.renderer.toneMappingExposure = this.saved.exp;
      if (floor) floor.visible = true;
      this.scene.children.forEach(o => {
        if ((o as THREE.GridHelper).isLine) o.visible = true;
      });
    }
    this.draw();
  }
  get count() {
    return this.meshes.size;
  }
  names() {
    return [...this.meshes.values()].map(mesh => mesh.userData.name as string);
  }
  info() {
    return [...this.meshes.values()].map(mesh => ({
      name: mesh.userData.name as string,
      group: mesh.userData.group as string,
      color: '#' + ((mesh.material as THREE.MeshStandardMaterial).color?.getHexString() ?? ''),
      emissive:
        (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity > 0 &&
        (mesh.material as THREE.MeshStandardMaterial).emissive
          ? '#' + (mesh.material as THREE.MeshStandardMaterial).emissive.getHexString()
          : undefined,
      tris: (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3,
    }));
  }
  groupBox(group: string) {
    const b = new THREE.Box3();
    for (const mesh of this.meshes.values()) if (mesh.userData.group === group) b.expandByObject(mesh);
    return b;
  }
  select(group: string | null) {
    if (this.selBox) {
      this.scene.remove(this.selBox);
      this.selBox.dispose();
      this.selBox = null;
    }
    if (group) {
      const b = this.groupBox(group);
      if (!b.isEmpty()) {
        b.expandByScalar(1.5);
        this.selBox = new THREE.Box3Helper(b, ACCENT);
        this.scene.add(this.selBox);
      }
    }
    this.draw();
  }
  /** Frame everything, or one box. */
  fit(box?: THREE.Box3) {
    const b = box ?? new THREE.Box3().setFromObject(this.root);
    if (b.isEmpty()) return;
    const c = b.getCenter(new THREE.Vector3()),
      r = Math.max(20, b.getSize(new THREE.Vector3()).length() / 2),
      d =
        (r / Math.sin((this.cam.fov * Math.PI) / 360)) *
        1.05 *
        (this.low ? (this.host.clientHeight + this.low) / Math.max(80, this.host.clientHeight - this.low) : 1),
      dir = this.cam.position.clone().sub(this.controls.target).normalize();
    this.controls.target.copy(c);
    this.cam.position
      .copy(c)
      .addScaledVector(dir.lengthSq() ? dir : new THREE.Vector3(0.45, -0.65, 0.6).normalize(), d);
    this.cam.near = Math.max(0.5, d / 200);
    this.cam.far = d * 40;
    this.cam.updateProjectionMatrix();
    const all = new THREE.Box3().setFromObject(this.root),
      s = Math.max(200, all.getSize(new THREE.Vector3()).length()),
      sc = this.key.shadow.camera;
    this.key.target.position.copy(all.getCenter(new THREE.Vector3()));
    this.key.position.copy(this.key.target.position).add(new THREE.Vector3(0.42, -0.58, 0.9).multiplyScalar(s));
    sc.left = sc.bottom = -s * 0.7;
    sc.right = sc.top = s * 0.7;
    sc.near = 1;
    sc.far = s * 3;
    sc.updateProjectionMatrix();
    this.draw();
  }
  view(dir: V3) {
    const t = this.controls.target,
      d = this.cam.position.distanceTo(t);
    this.cam.position.set(t.x + dir[0] * d, t.y + dir[1] * d, t.z + dir[2] * d);
    this.draw();
  }
  private ray(x: number, y: number) {
    const r = this.canvas.getBoundingClientRect(),
      rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, (-(y - r.top) / r.height) * 2 + 1), this.cam);
    return rc;
  }
  /** What is under a screen point: the part group and where it was hit. */
  pick(x: number, y: number): { group: string; name: string; at: V3 } | null {
    const h = this.ray(x, y).intersectObjects(this.root.children, false)[0];
    return h
      ? { group: h.object.userData.group, name: h.object.userData.name, at: [h.point.x, h.point.y, h.point.z] }
      : null;
  }
  /** The part whose middle is nearest a screen point: small parts are easy to grab. */
  nearGroup(x: number, y: number, skip: RegExp, within = 22): string | null {
    const r = this.canvas.getBoundingClientRect(),
      seen = new Set<string>();
    let best: string | null = null,
      bd = within;
    for (const mesh of this.meshes.values()) {
      const g = mesh.userData.group as string;
      if (!g || seen.has(g) || skip.test(g)) continue;
      seen.add(g);
      const b = this.groupBox(g),
        c = b.getCenter(new THREE.Vector3()),
        [sx, sy, front] = this.screen([c.x, c.y, c.z]);
      if (!front) continue;
      const d = Math.hypot(sx - (x - r.left), sy - (y - r.top));
      if (d < bd) {
        bd = d;
        best = g;
      }
    }
    return best;
  }
  onPlane(x: number, y: number, z: number): V3 | null {
    const p = this.ray(x, y).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), new THREE.Vector3());
    return p ? [p.x, p.y, p.z] : null;
  }
  screen(p: V3): [number, number, boolean] {
    const v = new THREE.Vector3(...p).project(this.cam),
      r = this.canvas.getBoundingClientRect();
    return [((v.x + 1) / 2) * r.width, ((1 - v.y) / 2) * r.height, v.z < 1];
  }
  /** Connection points, drawn as small beads. */
  setPins(pins: Pin[], show = true) {
    this.pins = pins;
    const seen = new Set<string>(),
      geo = ((this as any)._pg ??= new THREE.SphereGeometry(1.1, 20, 14));
    if (show)
      for (const p of pins) {
        let mesh = this.pinMeshes.get(p.key);
        if (!mesh) {
          mesh = new THREE.Mesh(
            geo,
            new THREE.MeshStandardMaterial({
              color: p.color,
              roughness: 0.3,
              metalness: 0.2,
              emissive: new THREE.Color(p.color),
              emissiveIntensity: 0.35,
            }),
          );
          this.pinRoot.add(mesh);
          this.pinMeshes.set(p.key, mesh);
        } else (mesh.material as THREE.MeshStandardMaterial).color.set(p.color);
        mesh.position.set(p.at[0], p.at[1], p.at[2]);
        mesh.scale.setScalar(1);
        seen.add(p.key);
      }
    for (const [k, m] of this.pinMeshes)
      if (!seen.has(k)) {
        this.pinRoot.remove(m);
        (m.material as THREE.Material).dispose();
        this.pinMeshes.delete(k);
      }
    this.draw();
  }
  /** Test leads clipped to pins: a coloured hook, a short insulated grabber and a lead rising out of view. */
  setProbes(list: { at: V3; color: string }[]) {
    for (const o of [...this.probeRoot.children]) {
      this.probeRoot.remove(o);
      (o as THREE.Mesh).geometry?.dispose();
      ((o as THREE.Mesh).material as THREE.Material)?.dispose();
    }
    for (const p of list) {
      const mat = () => new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.45, metalness: 0.05 }),
        steel = new THREE.MeshStandardMaterial({ color: '#d7dade', roughness: 0.25, metalness: 0.9 });
      const hook = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.28, 10, 24, Math.PI * 1.4), steel);
      hook.position.set(p.at[0], p.at[1], p.at[2] + 1.2);
      hook.rotation.x = Math.PI / 2;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 1.6, 16, 24), mat());
      body.rotation.x = Math.PI / 2;
      body.position.set(p.at[0], p.at[1], p.at[2] + 11);
      const lead = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3([
            new THREE.Vector3(p.at[0], p.at[1], p.at[2] + 19),
            new THREE.Vector3(p.at[0] + 4, p.at[1] - 6, p.at[2] + 40),
            new THREE.Vector3(p.at[0] + 10, p.at[1] - 20, p.at[2] + 70),
          ]),
          24,
          0.9,
          8,
        ),
        mat(),
      );
      for (const m of [hook, body, lead]) {
        m.castShadow = true;
        this.probeRoot.add(m);
      }
    }
    this.draw();
  }
  hotPin(key: string | null) {
    for (const [k, m] of this.pinMeshes) m.scale.setScalar(k === key ? 2.2 : 1);
    this.draw();
  }
  nearPin(x: number, y: number, within = 14): Pin | null {
    const r = this.canvas.getBoundingClientRect();
    let best: Pin | null = null,
      bd = within;
    for (const p of this.pins) {
      const [sx, sy, front] = this.screen(p.at);
      if (!front) continue;
      const d = Math.hypot(sx - (x - r.left), sy - (y - r.top));
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }
  rubber(from: V3 | null, to?: V3) {
    if (this.band) {
      this.scene.remove(this.band);
      this.band.geometry.dispose();
      this.band = null;
    }
    if (from && to) {
      this.band = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...from), new THREE.Vector3(...to)]),
        new THREE.LineDashedMaterial({ color: ACCENT, dashSize: 3, gapSize: 2 }),
      );
      this.band.computeLineDistances();
      this.scene.add(this.band);
    }
    this.draw();
  }
  /** Reference labels floating over each part. */
  private place() {
    if (!this.labels) {
      if (this.overlay.childElementCount) this.overlay.replaceChildren();
      return;
    }
    const want = new Map<string, V3>();
    for (const mesh of this.meshes.values()) {
      const g = mesh.userData.group as string;
      if (!g || /^(w:|board|bus)/.test(g) || want.has(g)) continue;
      const b = this.groupBox(g);
      want.set(g, [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.max.z + 4]);
    }
    const have = new Map([...this.overlay.querySelectorAll<HTMLElement>('[data-g]')].map(e => [e.dataset.g!, e]));
    for (const [g, p] of want) {
      let e = have.get(g);
      if (!e) {
        e = document.createElement('span');
        e.dataset.g = g;
        this.overlay.append(e);
      }
      have.delete(g);
      const name = [...this.meshes.values()].find(mesh => mesh.userData.group === g)?.userData.name as string;
      e.textContent = name.split(': ')[0];
      const [x, y, front] = this.screen(p);
      e.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      e.hidden = !front;
    }
    for (const e of have.values()) e.remove();
  }
  dispose() {
    this.controls.dispose();
    this.renderer.dispose();
    for (const g of this.geos.values()) g.dispose();
    for (const m of this.mats.values()) m.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
