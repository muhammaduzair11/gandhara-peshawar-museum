// Point clouds: PMP2 decoding, the shared stone shader, and the title -> map -> head morph.
import { THREE, OUT } from './gl.js';

export const loadScript = src => new Promise((res, rej) => {
  const s = document.createElement('script');
  s.src = src; s.async = true;
  s.onload = () => { s.remove(); res(); };
  s.onerror = () => rej(new Error('Could not load ' + src));
  document.head.appendChild(s);
});

export function b64bytes(s) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s);
  const bin = atob(s), n = bin.length, u = new Uint8Array(n);
  for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
  return u;
}

// PMP2: 'PMP2' | u32 n | f32 min[3] | f32 size[3] | u8 order[3] | pad | u32 packed[n] (11/11/10 bit) | i8 octahedral normal[2n]
// Positions come out in the display frame of objects.js (x right, y up, z to the viewer), in metres.
export function decodePMP(u8, obj, scale = 0.001) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const n = dv.getUint32(4, true);
  const mn = [0, 1, 2].map(k => dv.getFloat32(8 + 4 * k, true)), sz = [0, 1, 2].map(k => dv.getFloat32(20 + 4 * k, true));
  const o0 = u8[32], o1 = u8[33], o2 = u8[34];
  const B = obj.basis, O = obj.origin;
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 3), p = [0, 0, 0];
  for (let i = 0, o = 36; i < n; i++, o += 4) {
    const w = dv.getUint32(o, true);
    p[o0] = mn[o0] + (w & 2047) / 2047 * sz[o0];
    p[o1] = mn[o1] + ((w >>> 11) & 2047) / 2047 * sz[o1];
    p[o2] = mn[o2] + ((w >>> 22) & 1023) / 1023 * sz[o2];
    const x = p[0] - O[0], y = p[1] - O[1], z = p[2] - O[2];
    pos[i * 3] = (B[0][0] * x + B[0][1] * y + B[0][2] * z) * scale;
    pos[i * 3 + 1] = (B[1][0] * x + B[1][1] * y + B[1][2] * z) * scale;
    pos[i * 3 + 2] = (B[2][0] * x + B[2][1] * y + B[2][2] * z) * scale;
  }
  for (let i = 0, o = 36 + 4 * n; i < n; i++) {
    let x = dv.getInt8(o++) / 127, y = dv.getInt8(o++) / 127, z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) { const ox = x; x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1); y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1); }
    const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    nor[i * 3] = Math.round((B[0][0] * x + B[0][1] * y + B[0][2] * z) * 127);
    nor[i * 3 + 1] = Math.round((B[1][0] * x + B[1][1] * y + B[1][2] * z) * 127);
    nor[i * 3 + 2] = Math.round((B[2][0] * x + B[2][1] * y + B[2][2] * z) * 127);
  }
  return { pos, nor, n };
}

export async function loadCloud(id, maxParts = 99, onPart) {
  const obj = window.__OBJ[id];
  const k = Math.max(1, Math.min(maxParts, obj.parts));
  const parts = await Promise.all(Array.from({ length: k }, async (_, i) => {
    const key = `${id}-${i}`;
    await loadScript(`data/pts/${key}.js`);
    const d = decodePMP(b64bytes(window.__PTS[key]), obj);
    delete window.__PTS[key];
    if (onPart) onPart(d.n);
    return d;
  }));
  if (parts.length === 1) return { ...parts[0], obj, id };
  const n = parts.reduce((a, d) => a + d.n, 0), pos = new Float32Array(n * 3), nor = new Int8Array(n * 3);
  let o = 0;
  for (const d of parts) { pos.set(d.pos, o * 3); nor.set(d.nor, o * 3); o += d.n; }
  return { pos, nor, n, obj, id };
}

const HASH = /* glsl */`float hash(float n){ return fract(sin(n) * 43758.5453123); }`;

const CLOUD_VS = /* glsl */`
uniform float uTime, uDpr, uSize, uAssemble, uOut, uAlpha, uAmb, uContrast, uGold, uTrailAmt;
uniform vec3 uLight, uWarm, uCool;
uniform vec4 uBox, uPaintBox;
uniform sampler2D uTrail, uPaint;
out vec3 vC; out float vA;
${HASH}
void main(){
  float id = float(gl_VertexID);
  float r1 = hash(id * .1031 + .11), r2 = hash(id * .2113 + .37), r3 = hash(id * .0571 + .73);
  vec3 p = position;
  float hy = clamp((p.y - uBox.x) / uBox.y, 0., 1.);
  float ta = smoothstep(hy * .6 + r1 * .2, hy * .6 + r1 * .2 + .22, uAssemble);       // rises out of the dust from the base
  vec3 dust = vec3((r1 - .5) * uBox.z * 4., uBox.x - .15 - r2 * uBox.y * .25, (r3 - .5) * uBox.z * 3.);
  p = mix(dust + vec3(0., sin(uTime + r1 * 6.3) * .02, 0.), p, ta);
  float to = smoothstep(r2 * .55, r2 * .55 + .45, uOut);                              // lifts away as ash
  p += vec3((r1 - .5) * .5, .5 + r3, (r3 - .5) * .5) * to * uBox.y * .6;
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  vec4 cp = projectionMatrix * mv;
  float tr = max(texture(uTrail, cp.xy / cp.w * .5 + .5).r - .04, 0.) * uTrailAmt;
  mv.xyz += ((vec3(r1, r2, r3) - .5) * .5 + vec3(.12, .28, 0.) * r2) * tr * uBox.y * .5;
  gl_Position = projectionMatrix * mv;
  vec3 n = normalize(normalMatrix * normal), V = normalize(-mv.xyz);
  n *= dot(n, V) < 0. ? -1. : 1.;
  vec3 L = normalize(uLight);
  float dif = max(dot(n, L), 0.);
  vec3 c = mix(uCool, uWarm, uAmb + (1. - uAmb) * pow(dif, uContrast));
  c += pow(1. - max(dot(n, V), 0.), 3.) * .05 * uWarm;
  float g = uGold * texture(uPaint, (position.xy - uPaintBox.xy) / uPaintBox.zw).r;
  if (g > .002) {
    vec3 H = normalize(L + V);
    float sp = pow(max(dot(n, H), 0.), 30.);
    float glint = step(.988, hash(id * .7 + floor(uTime * 5.) * 1.37)) * dif;
    vec3 gold = vec3(.80, .60, .25) * (.22 + 1.1 * dif) + vec3(1., .88, .58) * (sp * 1.5 + glint * 1.4);
    c = mix(c, gold, clamp(g, 0., 1.));
  }
  c = mix(c, vec3(.95, .72, .36), clamp(tr * 2.5, 0., 1.) * .6);
  vC = c;
  vA = uAlpha * ta * (1. - to) * (1. - clamp(tr * 1.4, 0., .85));
  gl_PointSize = uSize * uDpr / max(-mv.z, .05) * (1. + tr * 1.5) * mix(1.6, 1., ta);
}`;

const DOT_FS = OUT + /* glsl */`
in vec3 vC; in float vA;
void main(){
  vec2 d = gl_PointCoord - .5; float r = dot(d, d);
  if (r > .25 || vA < .01) discard;
  gl_FragColor = vec4(vC, vA * smoothstep(.25, .1, r));
}`;

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blank.needsUpdate = true;
const V3 = a => new THREE.Vector3(...a);

export function cloudMaterial(trailTex, o = {}) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: CLOUD_VS, fragmentShader: DOT_FS, transparent: true, depthWrite: true, depthTest: true,
    uniforms: {
      uTime: { value: 0 }, uDpr: { value: 1 }, uSize: { value: o.size ?? 5 }, uAssemble: { value: 1 }, uOut: { value: 0 }, uAlpha: { value: 1 },
      uAmb: { value: o.amb ?? .1 }, uContrast: { value: o.contrast ?? 1.1 }, uGold: { value: 0 }, uTrailAmt: { value: o.trail ?? 1 },
      uLight: { value: V3([-.45, .6, .66]) }, uWarm: { value: V3(o.warm ?? [.95, .92, .86]) }, uCool: { value: V3(o.cool ?? [.07, .075, .075]) },
      uBox: { value: new THREE.Vector4(-1, 2, .5, 0) }, uPaintBox: { value: new THREE.Vector4(-.5, -1, 1, 2) },
      uTrail: { value: trailTex }, uPaint: { value: o.paint ?? blank },
    },
  });
}

export function makePoints(cloud, mat) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(cloud.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(cloud.nor, 3, true));
  const p = new THREE.Points(g, mat);
  p.frustumCulled = false;
  const s = cloud.obj.size.map(v => v * .001);
  mat.uniforms.uBox.value.set(-s[1] / 2, s[1], Math.max(s[0], s[2]) / 2, 0);
  return p;
}

// ---------- the morph: title letters -> engraved map -> head of the Buddha ----------
const MORPH_VS = /* glsl */`
uniform float uTime, uDpr, uS, uIntro, uOut, uGlow, uAlpha, uSizeT, uSizeM, uSize3;
uniform vec2 uView, uMapSize, uGand;
uniform vec4 uTitleRect, uMapRect;
uniform vec3 uLight;
uniform sampler2D uTrail;
in vec2 aTitle;
in vec3 aMap;
out vec3 vC; out float vA;
${HASH}
vec4 px2clip(vec2 p){ return vec4(p.x / uView.x * 2. - 1., 1. - p.y / uView.y * 2., 0., 1.); }
void main(){
  float id = float(gl_VertexID);
  float r1 = hash(id * .1031 + .11), r2 = hash(id * .2113 + .37), r3 = hash(id * .0571 + .73), r4 = hash(id * .3313 + .91);
  vec2 tP = uTitleRect.xy + aTitle * uTitleRect.zw;
  vec2 mP = uMapRect.xy + aMap.xy / uMapSize * uMapRect.zw;
  vec2 gP = uMapRect.xy + uGand / uMapSize * uMapRect.zw;
  // 0. dust gathers into the title
  float ti = clamp(uIntro * 1.7 - r3 * .7, 0., 1.); ti = ti * ti * (3. - 2. * ti);
  vec2 dust = vec2(r1 * 1.3 - .15, r2 * 1.2 - .1) * uView + vec2(sin(uTime * .3 + r3 * 9.), cos(uTime * .25 + r1 * 9.)) * 30.;
  vec2 p = mix(tP, dust, ti);
  // 1. title -> map, as ash carried on the wind
  float a = clamp(uS, 0., 1.);
  float ta = smoothstep(r1 * .42, r1 * .42 + .58, a);
  float fl = sin(3.14159 * ta);
  vec2 swirl = vec2(sin(r2 * 6.283 + uTime * .7 + aMap.y * .012), cos(r3 * 6.283 + uTime * .6 + aMap.x * .009)) * 130. * fl * (.3 + r4);
  p = mix(p, mP, ta) + swirl + vec2(0., -240. * fl * r2);
  // 2. map -> one seed of gold over Gandhara (b 0..0.5) -> the head (b 0.5..1)
  float b = clamp(uS - 1., 0., 1.);
  float dg = clamp(length(aMap.xy - uGand) / 700., 0., 1.);
  float tb1 = smoothstep(dg * .24 + r1 * .08, dg * .24 + r1 * .08 + .18, b);
  float fl1 = sin(3.14159 * tb1);
  float corona = step(.86, r1);                                         // a few motes orbit wide of the core
  float ang = r4 * 6.283 + uTime * (.3 + r1 * .55) * (r3 > .5 ? 1. : -1.) * (1. - corona * .6);
  float rad = (pow(r2, .62) * 44. + corona * (14. + r3 * r3 * 120.)) * (1. + .07 * sin(uTime * 1.6 + r1 * 2.));
  vec2 gj = gP + vec2(cos(ang), sin(ang) * .92) * rad;
  p = mix(p, gj, tb1) + vec2(r3 - .5, r2 - .5) * 60. * fl1;
  vec4 c2 = px2clip(p);
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  vec4 c3 = projectionMatrix * mv;
  float tb2 = smoothstep(.5 + r4 * .2, .82 + r4 * .18, b);
  vec4 clip = mix(c2, c3, tb2);
  // cursor trail scatters the dust; the exit lifts it away
  float tr = max(texture(uTrail, clip.xy / clip.w * .5 + .5).r - .04, 0.);
  float to = smoothstep(r2 * .6, r2 * .6 + .4, uOut);
  vec2 push = ((vec2(r1, r3) - .5) * 170. + vec2(40., 130.) * r2) * tr + vec2((r3 - .5) * 120., 300. + 260. * r1) * to;
  clip.xy += push / uView * 2. * clip.w;
  gl_Position = clip;
  // colour
  vec3 bone = vec3(.91, .886, .84);
  vec3 n = normalize(normalMatrix * normal), V = normalize(-mv.xyz);
  n *= dot(n, V) < 0. ? -1. : 1.;
  float dif = max(dot(n, normalize(uLight)), 0.);
  vec3 stone = mix(vec3(.06, .065, .065), vec3(.95, .92, .86), .08 + .92 * pow(dif, 1.15)) + pow(1. - max(dot(n, V), 0.), 3.) * .07;
  float hatch = smoothstep(-.3, .7, sin(aMap.y * 1.3));                 // engraved horizontal hatching
  float coast = aMap.z;
  vec2 mu = aMap.xy / uMapSize;
  float edge = smoothstep(0., .07, min(min(mu.x, 1. - mu.x), min(mu.y, 1. - mu.y)));   // the sheet fades out at its borders
  float mA = mix(.16 + .5 * hatch * (.6 + .4 * r4), .95, coast) * edge;
  float glow = uGlow * (1. - smoothstep(10., 90., length(aMap.xy - uGand)));
  vec3 mc = mix(bone, vec3(.86, .69, .35), glow);
  vec3 col = mix(bone, mc, ta);
  col = mix(col, vec3(.98, .84, .52), fl1 * .8);
  float seed = tb1 * (1. - tb2);
  col = mix(col, mix(vec3(1., .78, .4), vec3(1., .93, .72), r4 * r4), seed);
  col = mix(col, stone, tb2);
  col = mix(col, vec3(.95, .72, .36), clamp(tr * 2.5, 0., 1.) * .65);
  vC = col;
  float aT = mix(.92, 1., r4);
  vA = uAlpha * mix(mix(aT, mA + glow * .3, ta), mix(.045 + .6 * corona, 1., tb2), max(max(tb2, fl1), tb1)) * (1. - to) * (1. - clamp(tr * 1.3, 0., .8)) * (1. - ti * (.82 + .16 * r2));
  float s3 = uSize3 / max(-mv.z, .05);
  gl_PointSize = mix(mix(uSizeT, uSizeM, ta) * (1. + fl * .6 + ti * .25) * mix(1., .8, seed), s3, tb2) * uDpr * (1. + tr * 1.6);
}`;

export class Morph {
  constructor(head, title, mapS, M, trailTex) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(head.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(head.nor, 3, true));
    g.setAttribute('aTitle', new THREE.BufferAttribute(title.a, 2));
    g.setAttribute('aMap', new THREE.BufferAttribute(mapS, 3));
    const V2 = (x, y) => ({ value: new THREE.Vector2(x, y) }), V4 = () => ({ value: new THREE.Vector4() });
    this.u = {
      uTime: { value: 0 }, uDpr: { value: 1 }, uS: { value: 0 }, uIntro: { value: 1 }, uOut: { value: 0 }, uGlow: { value: 0 }, uAlpha: { value: 1 },
      uSizeT: { value: 1.6 }, uSizeM: { value: 1.35 }, uSize3: { value: 2.6 },
      uView: V2(1, 1), uMapSize: V2(M.w, M.h), uGand: V2(M.gandhara[0], M.gandhara[1]), uTitleRect: V4(), uMapRect: V4(),
      uLight: { value: new THREE.Vector3(-.5, .55, .7) }, uTrail: { value: trailTex },
    };
    const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, vertexShader: MORPH_VS, fragmentShader: DOT_FS, transparent: true, depthWrite: true, depthTest: true });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.title = title;
    this.n = head.n;
  }
}

// sort an interleaved array by its first component, so left letters fall to the west of the map
function sortByX(a, stride) {
  const n = a.length / stride, idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  idx.sort((i, j) => a[i * stride] - a[j * stride]);
  const out = new Float32Array(a.length);
  for (let k = 0; k < n; k++) for (let c = 0; c < stride; c++) out[k * stride + c] = a[idx[k] * stride + c];
  return out;
}

export function sampleTitle(N, text) {
  const F = 220, sp = .14 * F, c = document.createElement('canvas'), g = c.getContext('2d');
  const font = `400 ${F}px Forum, "Times New Roman", serif`;
  g.font = font;
  const ws = [...text].map(ch => g.measureText(ch).width), total = ws.reduce((x, y) => x + y, 0) + sp * (text.length - 1);
  c.width = Math.ceil(total + 24); c.height = Math.ceil(F * 1.3);
  g.font = font; g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
  let x = 12;
  for (let i = 0; i < text.length; i++) { g.fillText(text[i], x, F); x += ws[i] + sp; }
  const { data } = g.getImageData(0, 0, c.width, c.height), W = c.width;
  const pts = []; let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let xx = 0; xx < W; xx++) if (data[(y * W + xx) * 4 + 3] > 128) {
    pts.push(xx, y);
    if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, M = pts.length / 2, out = new Float32Array(N * 2);
  for (let k = 0; k < N; k++) {
    const j = (Math.random() * M | 0) * 2;
    out[k * 2] = (pts[j] - x0 + Math.random()) / bw;
    out[k * 2 + 1] = (pts[j + 1] - y0 + Math.random()) / bh;
  }
  return { a: sortByX(out, 2), w: bw / F, h: bh / F };
}

export function sampleMap(N, M) {
  const bits = b64bytes(M.land), w = M.w, h = M.h, land = new Uint32Array(M.nl);
  let n = 0;
  for (let i = 0; i < w * h; i++) if ((bits[i >> 3] >> (i & 7)) & 1) land[n++] = i;
  const isL = (x, y) => x >= 0 && y >= 0 && x < w && y < h && ((bits[(y * w + x) >> 3] >> ((y * w + x) & 7)) & 1);
  const out = new Float32Array(N * 3), [gx, gy] = M.gandhara;
  // a quarter of the dust is drawn towards Gandhara, so the map stays dense where the camera closes in
  const pick = () => {
    for (let tries = 0; tries < 30; tries++) {
      const u = Math.random() || 1e-9, a = Math.random() * 6.2832, r = Math.sqrt(-2 * Math.log(u)) * 230;
      const x = Math.round(gx + Math.cos(a) * r), y = Math.round(gy + Math.sin(a) * r * .8);
      if (isL(x, y)) return y * w + x;
    }
    return land[Math.random() * n | 0];
  };
  for (let k = 0; k < N; k++) {
    const i = Math.random() < .26 ? pick() : land[Math.random() * n | 0], x = i % w, y = i / w | 0;
    const coast = isL(x + 2, y) && isL(x - 2, y) && isL(x, y + 2) && isL(x, y - 2) && isL(x + 1, y + 1) && isL(x - 1, y - 1) && isL(x + 1, y - 1) && isL(x - 1, y + 1) ? 0 : 1;
    out[k * 3] = x + Math.random(); out[k * 3 + 1] = y + Math.random(); out[k * 3 + 2] = coast;
  }
  return sortByX(out, 3);
}
