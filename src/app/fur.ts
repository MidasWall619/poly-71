// Real-time fluff. The surface is drawn many times, each copy pushed a little further out with fewer
// hairs left in it, which the eye reads as fur. It is only a look: exported parts stay smooth.
import * as THREE from 'three';
import type { Fur } from '../shared/types';

/** How many shells the fluff is drawn with: fewer on touch devices, which are usually less powerful. */
export const LAYERS = typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches ? 14 : 22;
/** One shared normal per position, so fluff doesn't split open along sharp edges. */
function softNormals(pos: ArrayLike<number>, nor: ArrayLike<number>): Float32Array {
  const m = new Map<string, [number, number, number]>(),
    key = (i: number) => `${Math.round(pos[i] * 200)},${Math.round(pos[i + 1] * 200)},${Math.round(pos[i + 2] * 200)}`,
    o = new Float32Array(pos.length),
    seen = new Set<string>();
  for (let i = 0; i < pos.length; i += 3) {
    const k = key(i),
      u = `${k}|${nor[i].toFixed(1)},${nor[i + 1].toFixed(1)},${nor[i + 2].toFixed(1)}`;
    if (seen.has(u)) continue;
    seen.add(u);
    const s = m.get(k) ?? [0, 0, 0];
    s[0] += nor[i];
    s[1] += nor[i + 1];
    s[2] += nor[i + 2];
    m.set(k, s);
  }
  for (let i = 0; i < pos.length; i += 3) {
    const s = m.get(key(i))!,
      l = Math.hypot(...s);
    for (let k = 0; k < 3; k++) o[i + k] = l > 0.05 ? s[k] / l : nor[i + k];
  }
  return o;
}
const VERT = `attribute vec3 soft; uniform float len; uniform vec3 wind; varying vec3 vp, vn, wn; varying float vh;
void main(){ vh=(float(gl_InstanceID)+1.)/LAYERS; vp=position; vn=soft; wn=normalize(mat3(modelMatrix)*soft); vec4 w=modelMatrix*vec4(position,1.); w.xyz+=(wn+(vec3(0.,0.,-.55)+wind)*vh*vh)*vh*len; gl_Position=projectionMatrix*viewMatrix*w; }`;
const FRAG = `uniform vec3 c1,c2; uniform float len,cell,mark,lo,hi,size; varying vec3 vp,vn,wn; varying float vh;
float h1(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
vec3 h3(vec3 p){ return vec3(h1(p),h1(p+19.19),h1(p+47.7)); }
float noise(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z); }
void main(){ vec3 n=normalize(vn), q=vp/cell, id=floor(q), r=h3(id); vec3 f=fract(q)-.5-(r-.5)*.5; f-=n*dot(f,n); float tall=mix(.45,1.,r.x*.6+noise(vp/(cell*6.))*.4); if(length(f)>.66*(1.-pow(vh/tall,1.4))) discard;
 float m=0.; if(mark>.5&&mark<1.5){ vec3 g=vp/(size*.17), gi=floor(g); float d=9.; for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){ vec3 o=vec3(x,y,z); d=min(d,length(o+.2+.6*h3(gi+o+3.)-fract(g))); } m=1.-smoothstep(.34,.4,d+(noise(vp/cell*.7)-.5)*.1); }
 else if(mark>1.5&&mark<2.5){ float s=sin((vp.z+vp.x*.18)/(size*.055)+noise(vp/(size*.22))*4.5); m=smoothstep(.45,.62,s+(r.y-.5)*.2); }
 else if(mark>2.5){ m=smoothstep(.0,.07,(vp.z-lo)/(hi-lo)-.79+(noise(vp/(size*.06))-.5)*.14); }
 vec3 c=mix(c1,c2,m)*mix(.42,1.12,pow(vh,.75))*(.86+.28*r.z); float sun=max(0.,dot(wn,normalize(vec3(-.36,-.56,.88)))), sky=.5+.5*wn.z; gl_FragColor=vec4(c*(.42+.3*sky+.52*sun),1.);
 #include <colorspace_fragment>
}`;
const MARK = { plain: 0, spots: 1, stripes: 2, tips: 3 } as const;
/** A fluffy copy of a mesh, drawn as layered shells. Looks only: never part of the exported shape. */
export function fluff(geo: THREE.BufferGeometry, color: string, f: Fur, lo = 0, hi = 1, size = 20): THREE.Mesh {
  const p = geo.attributes.position,
    n = geo.attributes.normal,
    g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', p);
  g.setAttribute('soft', new THREE.BufferAttribute(softNormals(p.array, n.array), 3));
  if (geo.index) g.setIndex(geo.index);
  g.instanceCount = LAYERS;
  const m = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: { LAYERS: LAYERS.toFixed(1) },
    uniforms: {
      c1: { value: new THREE.Color(color) },
      c2: { value: new THREE.Color(f.c2 || '#ffffff') },
      len: { value: f.len },
      cell: { value: Math.max(0.16, f.len * 0.2) },
      mark: { value: MARK[f.mark || 'plain'] },
      lo: { value: lo },
      hi: { value: hi },
      size: { value: size },
      wind: { value: new THREE.Vector3(0.1, -0.12, 0) },
    },
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}
/** Changes the length of existing fluff without rebuilding it. */
export const setFluff = (mesh: THREE.Mesh, len: number) => {
  (mesh.material as THREE.ShaderMaterial).uniforms.len.value = len;
};
