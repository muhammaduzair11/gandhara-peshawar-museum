// Chapter scenes: map overlay, the Colossus, raking-light reliefs, the site ribbon, the constellation.
import { THREE, OUT } from './gl.js';
import { cloudMaterial, makePoints, loadCloud } from './clouds.js';

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/* ---------------- I. map overlay (SVG over the stippled particles) ---------------- */
export const ROUTE_ORDER = ['persia', 'alexander', 'ashoka', 'kushan', 'pilgrims'];
const ROUTE_PATHS = { persia: ['persia'], alexander: ['alexander'], ashoka: ['ashoka'], kushan: ['kushan'], pilgrims: ['faxian', 'xuanzang'] };
const ROUTE_PL = {
  persia: ['behistun', 'persepolis', 'pushkalavati'],
  alexander: ['pella', 'babylon', 'persepolis', 'bactra', 'kapisa', 'pushkalavati', 'hund', 'taxila'],
  ashoka: ['pataliputra', 'mathura', 'taxila', 'shahbazgarhi', 'mansehra'],
  kushan: ['bactra', 'kapisa', 'purushapura', 'taxila', 'mathura'],
  pilgrims: ['changan', 'dunhuang', 'khotan', 'kashgar', 'samarkand', 'bactra', 'bamiyan', 'swat', 'purushapura'],
};
const BASE_PL = new Set(['purushapura', 'changan', 'bactra', 'mathura', 'pataliputra', 'persepolis', 'babylon', 'pella']);
const LBL = { purushapura: [-9, 18, 'end'], pushkalavati: [-9, -8, 'end'], takhtibahi: [0, -11, 'middle'], shahbazgarhi: [8, -9, 'start'], hund: [9, 14, 'start'], taxila: [9, 19, 'start'], mansehra: [9, -7, 'start'], swat: [8, -9, 'start'], kapisa: [-8, -8, 'end'], bamiyan: [-8, 15, 'end'], kashgar: [-8, -8, 'end'] };

// Geometry lives in map pixels inside one transformed group; dots and words are placed in screen pixels,
// so the map can pan and zoom like a camera while the lettering keeps its size and never collides.
export class MapOverlay {
  constructor(svg, M) {
    this.svg = svg; this.M = M; this.click = null; this.vs = null; this.dirty = true; this.measured = false;
    const f = v => v.toFixed(1), line = pts => 'M' + pts.map(p => f(p[0]) + ' ' + f(p[1])).join('L');
    let h = '<g class="geo">';
    for (const v of M.rivers) h += `<path class="rv" d="${line(v.pts)}"/>`;
    for (const t of M.routes) h += `<path class="rt" data-k="${t.k}" d="${line(t.pts)}"/>`;
    h += '</g><circle class="ring" r="30"/><text class="gd" text-anchor="middle">GANDHARA</text>';
    for (const l of M.labels) h += `<text class="lb" text-anchor="middle">${l.t}</text>`;
    for (const p of M.places) {
      const an = (LBL[p.k] || [8, -8, 'start'])[2];
      h += `<g class="pl rk${p.rank}"><circle r="${p.rank === 1 ? 3.4 : 2.4}"/><text text-anchor="${an}">${p.name}${p.modern ? `<tspan class="mod"> ${p.modern}</tspan>` : ''}</text></g>`;
    }
    h += '<circle class="mk" r="4.5"/>';
    svg.innerHTML = h;
    this.geo = svg.querySelector('.geo'); this.ring = svg.querySelector('.ring'); this.gd = svg.querySelector('.gd'); this.mk = svg.querySelector('.mk');
    this.rt = {};
    for (const el of svg.querySelectorAll('.rt')) {
      const L = el.getTotalLength();
      el.style.strokeDasharray = `${L} ${L}`; el.style.strokeDashoffset = L;
      this.rt[el.dataset.k] = { el, L, t: 0, cls: 'rt' };
    }
    this.lb = [...svg.querySelectorAll('.lb')].map((el, i) => ({ el, x: M.labels[i].x, y: M.labels[i].y, w: 80, h: 11, show: true }));
    this.pl = [...svg.querySelectorAll('.pl')].map((el, i) => {
      const p = M.places[i], o = LBL[p.k] || [8, -8, 'start'];
      return { el, k: p.k, x: p.x, y: p.y, rank: p.rank, c: el.querySelector('circle'), t: el.querySelector('text'), dx: o[0], dy: o[1], an: o[2], w: 60, h: p.rank === 1 ? 17 : 12, on: false, show: true, pri: 0 };
    });
  }
  resize(sw, sh) { this.svg.setAttribute('viewBox', `0 0 ${sw} ${sh}`); this.dirty = true; }
  measureText() {
    for (const p of this.pl) p.w = p.t.getComputedTextLength() || p.w;
    for (const l of this.lb) l.w = l.el.getComputedTextLength() || l.w;
    this.gw = this.gd.getComputedTextLength() || 150;
    this.measured = true;
  }
  // map pixel (x, y) lands on screen at (X + x s, Y + y s)
  view(X, Y, s) {
    const v = this.vs;
    if (!this.dirty && v && Math.abs(v[0] - X) < .15 && Math.abs(v[1] - Y) < .15 && Math.abs(v[2] - s) < 2e-4) return;
    this.vs = [X, Y, s]; this.dirty = false;
    if (!this.measured) this.measureText();
    const f = n => n.toFixed(1);
    this.geo.setAttribute('transform', `matrix(${s.toFixed(5)} 0 0 ${s.toFixed(5)} ${X.toFixed(2)} ${Y.toFixed(2)})`);
    this.geo.style.setProperty('--k', (1 / s).toFixed(4));
    const [gx, gy] = this.M.gandhara, rr = Math.max(24, 30 * s);
    this.gx = X + gx * s; this.gy = Y + gy * s; this.rr = rr;
    this.ring.setAttribute('cx', f(this.gx)); this.ring.setAttribute('cy', f(this.gy)); this.ring.setAttribute('r', f(rr));
    this.gd.setAttribute('x', f(this.gx)); this.gd.setAttribute('y', f(this.gy - rr - 12));
    for (const p of this.pl) {
      p.px = X + p.x * s; p.py = Y + p.y * s;
      p.c.setAttribute('cx', f(p.px)); p.c.setAttribute('cy', f(p.py));
      p.t.setAttribute('x', f(p.px + p.dx)); p.t.setAttribute('y', f(p.py + p.dy));
    }
    for (const l of this.lb) { l.px = X + l.x * s; l.py = Y + l.y * s; l.el.setAttribute('x', f(l.px)); l.el.setAttribute('y', f(l.py)); }
    this.collide();
  }
  // greedy placement: the route's own places first, then by rank; a word that would overlap keeps only its dot
  collide() {
    if (!this.vs) return;
    const boxes = [[this.gx - this.gw / 2 - 4, this.gy - this.rr - 30, this.gx + this.gw / 2 + 4, this.gy - this.rr - 6]];
    const hit = b => boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
    const order = this.pl.filter(p => p.on).sort((a, b) => b.pri - a.pri);
    for (const p of this.pl) if (!p.on) boxes.push([p.px - 1, p.py - 1, p.px + 1, p.py + 1]);
    for (const p of order) boxes.push([p.px - 4, p.py - 4, p.px + 4, p.py + 4]);
    for (const p of order) {
      const x0 = p.an === 'end' ? p.px + p.dx - p.w : p.an === 'middle' ? p.px + p.dx - p.w / 2 : p.px + p.dx;
      const b = [x0 - 3, p.py + p.dy - p.h * .78 - 2, x0 + p.w + 3, p.py + p.dy + p.h * .22 + 2];
      const ok = !hit(b);
      if (ok) boxes.push(b);
      if (ok !== p.show) { p.show = ok; p.el.classList.toggle('nt', !ok); }
    }
    for (const l of this.lb) {
      const b = [l.px - l.w / 2 - 2, l.py - 10, l.px + l.w / 2 + 2, l.py + 3];
      const ok = !hit(b);
      if (ok) boxes.push(b);
      if (ok !== l.show) { l.show = ok; l.el.classList.toggle('nt', !ok); }
    }
  }
  play(k) { this.click = { k, t0: performance.now() }; }
  // which route the map is showing: a replay from the legend wins over the scroll
  active(k, now) {
    if (this.click && (now - this.click.t0) / 2600 > 1.6) this.click = null;
    return this.click ? this.click.k : k;
  }
  // k: route the scroll is on (or null), t: its draw progress, sIdx: how far the scroll has come
  update(k, t, sIdx, now) {
    let K = k, T = t;
    if (this.click) {
      const e = (now - this.click.t0) / 2600;
      if (e > 1.6) this.click = null;
      else { K = this.click.k; T = 1 - Math.pow(1 - clamp(e), 3); }
    }
    for (let i = 0; i < ROUTE_ORDER.length; i++) {
      const key = ROUTE_ORDER[i];
      for (const pk of ROUTE_PATHS[key]) {
        const R = this.rt[pk]; if (!R) continue;
        let tt = 0, cls = 'rt';
        if (key === K) { tt = T; cls = 'rt act'; }
        else if (i < sIdx || (i === sIdx && key !== K)) { tt = 1; cls = 'rt seen'; }
        if (Math.abs(R.t - tt) > 1e-4) { R.t = tt; R.el.style.strokeDashoffset = R.L * (1 - tt); }
        if (R.cls !== cls) { R.cls = cls; R.el.setAttribute('class', cls); }
      }
    }
    const R = K && this.rt[ROUTE_PATHS[K][0]], vs = this.vs;
    if (R && vs && T > 0.002 && T < 0.999) {
      const pt = R.el.getPointAtLength(R.L * T);
      this.mk.setAttribute('cx', (vs[0] + pt.x * vs[2]).toFixed(1)); this.mk.setAttribute('cy', (vs[1] + pt.y * vs[2]).toFixed(1));
      this.mk.classList.add('on');
    } else this.mk.classList.remove('on');
    const list = K ? ROUTE_PL[K] : [];
    let changed = false;
    for (const p of this.pl) {
      const i = list.indexOf(p.k), on = BASE_PL.has(p.k) || i >= 0;
      const pri = i >= 0 ? 100 - i * (p.k === 'purushapura' ? 0 : 1) : 50 - p.rank * 10;
      if (on !== p.on) { p.on = on; p.el.classList.toggle('on', on); changed = true; }
      if (pri !== p.pri) { p.pri = pri; changed = true; }
    }
    if (changed) this.collide();
    return K;
  }
}

/* ---------------- III. the Colossus ---------------- */
// [progress, camera, target]: far, the feet, back to show the pole, up to the face, back, then the upper body for gilding
const KEYS = [
  [0, [0, .05, 5.7], [0, 0, 0]],
  [.12, [0, 0, 5.1], [0, 0, 0]],
  [.23, [.35, -.88, 1.95], [0, -1.0, 0]],
  [.37, [.62, .05, 4.7], [.32, .02, 0]],
  [.465, [-.16, 1.0, 1.55], [0, .97, 0]],
  [.54, [.9, .3, 4.9], [0, .08, 0]],
  [.62, [0, .5, 3.2], [0, .42, 0]],
  [.9, [0, .5, 3.2], [0, .42, 0]],
  [1, [0, .35, 4.5], [0, .2, 0]],
];
const cr = (p0, p1, p2, p3, t) => .5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
function camPath(p, out, j) {
  let i = 0;
  while (i < KEYS.length - 2 && p > KEYS[i + 1][0]) i++;
  const a = KEYS[Math.max(0, i - 1)], b = KEYS[i], c = KEYS[i + 1], d = KEYS[Math.min(KEYS.length - 1, i + 2)];
  const t = sstep(b[0], c[0], p);
  for (let k = 0; k < 3; k++) out[k] = cr(a[j][k], b[j][k], c[j][k], d[j][k], t);
  return out;
}

export class Colossus {
  constructor(engine, cloud) {
    this.e = engine;
    const pc = this.pc = document.createElement('canvas');
    pc.width = 256; pc.height = 672;
    this.pg = pc.getContext('2d');
    this.pg.fillStyle = '#000'; this.pg.fillRect(0, 0, 256, 672);
    this.ptex = new THREE.CanvasTexture(pc);
    this.ptex.generateMipmaps = false; this.ptex.minFilter = THREE.LinearFilter;
    this.mat = cloudMaterial(engine.trail.tex, { size: 5.6, amb: .1, contrast: 1.1, paint: this.ptex });
    this.points = makePoints(cloud, this.mat);
    const s = this.size = cloud.obj.size.map(v => v * .001);
    this.mat.uniforms.uPaintBox.value.set(-s[0] / 2, -s[1] / 2, s[0], s[1]);
    this.group = new THREE.Group();
    this.group.add(this.points);
    // ranging pole: 2 m, banded every 50 cm
    const pole = new THREE.Mesh(new THREE.BoxGeometry(.032, 2, .032), new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, transparent: true, uniforms: { uAlpha: { value: 0 } },
      vertexShader: 'out float vY; out vec3 vN; void main(){ vY = position.y; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: OUT + 'uniform float uAlpha; in float vY; in vec3 vN; void main(){ float b = mod(floor((vY + 1.) / .5), 2.); vec3 c = b > .5 ? vec3(.62, .3, .2) : vec3(.9, .87, .8); float l = .35 + .65 * max(dot(normalize(vN), normalize(vec3(-.45, .6, .66))), 0.); gl_FragColor = vec4(c * l, uAlpha); }',
    }));
    pole.position.set(s[0] / 2 + .28, -s[1] / 2 + 1, .05);
    this.pole = pole;
    this.group.add(pole);
    this.ray = new THREE.Raycaster(); this.ndc = new THREE.Vector2(); this.inv = new THREE.Matrix4();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -.12); this.hit = new THREE.Vector3();
    this.last = null; this.auto = 0; this.idle = 0; this.painted = false;
    this.cp = [0, 0, 0]; this.ct = [0, 0, 0];
  }
  brush(x, y, r) {
    const s = this.size, g = this.pg;
    const u = (x + s[0] / 2) / s[0] * 256, v = (1 - (y + s[1] / 2) / s[1]) * 672, R = r / s[0] * 256;
    const steps = this.last ? Math.min(30, Math.ceil(Math.hypot(u - this.last[0], v - this.last[1]) / (R * .3))) : 1;
    g.globalCompositeOperation = 'lighter';
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, cx = this.last ? this.last[0] + (u - this.last[0]) * t : u, cy = this.last ? this.last[1] + (v - this.last[1]) * t : v;
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R);
      gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(.6, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R, 0, 6.2832); g.fill();
    }
    this.last = [u, v];
    this.ptex.needsUpdate = true;
  }
  pick(px, py, cam) {
    const { W, H } = this.e;
    this.ndc.set(px / W * 2 - 1, 1 - py / H * 2);
    this.ray.setFromCamera(this.ndc, cam);
    this.inv.copy(this.group.matrixWorld).invert();
    this.ray.ray.applyMatrix4(this.inv);
    return this.ray.ray.intersectPlane(this.plane, this.hit);
  }
  update(p, t, dt, ptr, stageTop, active, lens = 0) {
    const cam = this.e.cam, u = this.mat.uniforms;
    this.group.visible = active && p < 1;
    if (!this.group.visible) return;
    camPath(p, this.cp, 1); camPath(p, this.ct, 2);
    const tall = this.e.H > this.e.W * 1.15;
    const zf = tall ? 1.18 : 1;
    cam.fov = 32; cam.near = .01; cam.far = 80;
    cam.position.set(this.cp[0] + ptr.sx * .08, this.cp[1] - ptr.sy * .05, this.cp[2] * zf);
    cam.updateProjectionMatrix();
    this.e.offset(cam, stageTop, lens);
    cam.lookAt(this.ct[0], this.ct[1], this.ct[2]);
    this.group.rotation.y = Math.sin(t * .11) * .09;
    u.uTime.value = t; u.uDpr.value = this.e.dpr;
    u.uAssemble.value = sstep(0, .13, p);
    u.uOut.value = sstep(.93, 1, p);
    this.pole.material.uniforms.uAlpha.value = sstep(.18, .24, p) * (1 - sstep(.57, .62, p));
    const gold = sstep(.58, .64, p) * (1 - sstep(.93, .99, p));
    u.uGold.value = gold;
    const painting = p > .6 && p < .9;
    u.uTrailAmt.value = painting ? 0 : 1;
    this.group.updateMatrixWorld();
    // gilding: the visitor draws, or the stone gilds itself slowly while nobody does
    if (painting) {
      const moving = ptr.moving && ptr.inStage;
      if (moving) {
        this.idle = 0;
        const h = this.pick(ptr.x, ptr.y, cam);
        if (h && Math.abs(h.x) < this.size[0] && Math.abs(h.y) < this.size[1] / 2) { this.brush(h.x, h.y, .075); this.painted = true; }
        else this.last = null;
      } else {
        this.idle += dt;
        if (this.idle > 1.6) {
          if (this.idle - dt <= 1.6) this.last = null;
          // nobody is drawing: lay the leaf in rows from the crown down, as a gilder would
          this.auto += dt;
          const a = this.auto, x = .3 * Math.sin(a * 2.1), y = .98 - ((a * .05) % 1.6);
          if (this.ay !== undefined && y > this.ay + .5) this.last = null;   // back to the crown: lift the brush
          this.ay = y;
          this.brush(x, y, .065);
        }
      }
    } else this.last = null;
  }
}

/* ---------------- IV. reliefs under a raking lamp ---------------- */
export const RELIEF_IDS = ['pm2919', 'pm2763', 'pm2981', 'pm3109'];
const RANGES = [[.12, .46], [.46, .63], [.63, .8], [.8, .97]];
export class Reliefs {
  constructor(engine) { this.e = engine; this.items = []; this.group = new THREE.Group(); this.L = new THREE.Vector3(); this.la = 0; }
  add(cloud, i) {
    const mat = cloudMaterial(this.e.trail.tex, { size: 3, amb: .025, contrast: 1.45, warm: [1, .93, .8], cool: [.028, .032, .036], trail: 0 });
    const pts = makePoints(cloud, mat);
    const s = cloud.obj.size.map(v => v * .001);
    this.items[i] = { pts, mat, w: s[0], h: s[1], n: cloud.n };
    this.group.add(pts);
    this.layout();
  }
  layout() {
    const { W, H } = this.e, visH = 2 * 2.3 * Math.tan(16 * Math.PI / 180), visW = visH * W / H, narrow = W < 760;
    this.lift = narrow ? visH * .1 : visH * .03;
    for (const it of this.items) {
      if (!it) continue;
      const sc = Math.min(visH * (narrow ? .46 : .6) / it.h, visW * (narrow ? .84 : .44) / it.w);
      it.pts.scale.setScalar(sc);
      const areaPx = (it.w * sc / visW * W) * (it.h * sc / visH * H);
      const px = clamp(Math.sqrt(areaPx / (it.n * .55)) * 1.7, 1.1, 4.2);
      it.mat.uniforms.uSize.value = px * 2.3;
      it.mat.uniforms.uBox.value.set(-it.h / 2, it.h, Math.max(it.w, .1) / 2, 0);
    }
  }
  update(p, t, dt, ptr, stageTop, active, lens = 0) {
    this.group.visible = active;
    if (!active) return;
    const cam = this.e.cam;
    cam.fov = 32; cam.position.set(ptr.sx * .05, -ptr.sy * .03, 2.3); cam.updateProjectionMatrix();
    this.e.offset(cam, stageTop, lens);
    cam.lookAt(0, 0, 0);
    this.group.position.y = this.lift || 0;
    // the lamp follows the pointer; when nobody moves it, it circles slowly
    let lx, ly;
    if (ptr.recent) { lx = ptr.nx; ly = -ptr.ny; this.la = Math.atan2(ly, lx); }
    else { this.la += dt * .45; lx = Math.cos(this.la); ly = Math.sin(this.la) * .8; }
    this.L.set(lx * 1.2, ly * 1.2, .3).normalize();
    this.items.forEach((it, i) => {
      if (!it) return;
      const [a, b] = RANGES[i];
      const vin = sstep(a - .01, a + .06, p), vout = i === 3 ? sstep(.97, 1, p) : sstep(b - .03, b + .02, p);
      it.pts.visible = vin > 0 && vout < 1;
      const u = it.mat.uniforms;
      u.uAssemble.value = vin; u.uOut.value = vout; u.uTime.value = t; u.uDpr.value = this.e.dpr;
      u.uLight.value.lerp(this.L, Math.min(1, dt * 6));
      // the panel turns a little as it is scrolled past, so the raking light moves across the carving
      it.pts.rotation.y = ptr.sx * .18 + Math.sin(t * .2 + i) * .05 + (clamp((p - a) / (b - a)) - .5) * .26;
      it.pts.rotation.x = -ptr.sy * .1;
    });
  }
}

/* ---------------- V. the site ribbon ---------------- */
export const SITES = [
  ['v-takhtibahi', 'Takht-i-Bahi', 'Mardan', 34.30, 71.95],
  ['v-jamalgarhi', 'Jamal Garhi', 'Mardan', 34.30, 72.05],
  ['v-ranigat', 'Ranigat', 'Buner', 34.25, 72.45],
  ['v-abbasahib', 'Abba Sahib Cheena', 'Swat', 34.65, 72.25],
  ['v-gumbatuna', 'Gumbatuna', 'Swat', 34.65, 72.20],
  ['v-nimogram', 'Nimogram', 'Swat', 34.75, 72.15],
  ['v-odigram', 'Odigram', 'Swat', 34.75, 72.30],
  ['v-butkara', 'Butkara I', 'Swat', 34.75, 72.35],
  ['v-saidusharif', 'Saidu Sharif stupa', 'Swat', 34.75, 72.35],
  ['v-jahanabad', 'Jahanabad', 'Swat', 34.80, 72.45],
];
const PW = 1.6, PH = .9, PITCH = 1.78;
const RIB_VS = /* glsl */`
uniform float uX0, uOff, uTime;
out vec2 vUv; out float vS;
void main(){
  vUv = uv;
  float x = position.x + uX0 - uOff;
  float th = .34 * sin(x * .5 - uTime * .22);
  vec3 w = vec3(x, position.y * cos(th) + .16 * sin(x * .42 + 1.3), position.y * sin(th) - .1 * x * x);
  vS = (.5 + .5 * cos(th)) * (1. - smoothstep(2.2, 4.6, abs(x)));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.);
}`;
const RIB_FS = OUT + /* glsl */`
uniform sampler2D uTex; uniform float uAlpha;
in vec2 vUv; in float vS;
void main(){
  vec3 c = texture(uTex, vUv).rgb;
  float e = min(min(vUv.x, 1. - vUv.x) * 16., min(vUv.y, 1. - vUv.y) * 9.);
  c *= mix(.25, 1., vS) * (gl_FrontFacing ? 1. : .45) * mix(.7, 1., smoothstep(0., .6, e));
  gl_FragColor = vec4(c, uAlpha);
}`;

export class Ribbon {
  constructor(engine) {
    this.e = engine;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(30, 1, .1, 60);
    this.group = new THREE.Group();
    this.group.rotation.z = -.05;
    this.scene.add(this.group);
    this.loader = new THREE.TextureLoader();
    this.geo = new THREE.PlaneGeometry(PW, PH, 48, 1);
    this.panels = SITES.map(([key], i) => {
      const u = { uTex: { value: null }, uX0: { value: i * PITCH }, uOff: { value: 0 }, uTime: { value: 0 }, uAlpha: { value: 1 } };
      const mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: RIB_VS, fragmentShader: RIB_FS, side: THREE.DoubleSide, transparent: true }));
      mesh.frustumCulled = false; mesh.visible = false;
      this.group.add(mesh);
      return { key, mesh, u, video: null, vtex: null, ptex: null, poster: false, playing: false, retry: 0 };
    });
    this.cur = -1; this.started = false;
  }
  prepare() {
    if (this.started) return;
    this.started = true;
    for (const p of this.panels) this.loader.load(`media/${p.key}.jpg`, t => { p.ptex = t; if (!p.vtex) p.u.uTex.value = t; p.poster = true; });
  }
  video(p) {
    if (p.video) return;
    const v = p.video = document.createElement('video');
    v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    v.src = `media/${p.key}.mp4`;
    v.addEventListener('loadeddata', () => {
      if (p.video !== v) return;
      p.vtex = new THREE.VideoTexture(v);
      p.vtex.minFilter = THREE.LinearFilter; p.vtex.generateMipmaps = false;
      p.u.uTex.value = p.vtex;
    }, { once: true });
  }
  // a film far off screen gives back its decoder and texture and shows its poster again
  release(p) {
    const v = p.video;
    p.video = null; p.playing = false;
    v.pause(); v.removeAttribute('src'); v.load();
    if (p.vtex) { p.vtex.dispose(); p.vtex = null; }
    p.u.uTex.value = p.ptex;
  }
  update(p, t, stageTop, vis) {
    const n = SITES.length;
    if (!vis) { for (const q of this.panels) if (q.playing) { q.video.pause(); q.playing = false; } return -1; }
    this.prepare();
    const { W, H } = this.e, cam = this.cam;
    cam.aspect = W / H;
    const visW = 2 * Math.tan(15 * Math.PI / 180) * cam.aspect;
    cam.position.set(0, .05, Math.max(4.5, 1.75 / visW));
    cam.updateProjectionMatrix();
    this.e.offset(cam, stageTop);
    cam.lookAt(0, 0, 0);
    // the first film arrives as the words end and is centred by ~0.18; the last one leaves by the closing line
    const off = -2.2 + ((n - 1) * PITCH + 3.4) * clamp((p - .08) / .87);
    let best = -1, bd = 1e9;
    this.panels.forEach((q, i) => {
      const x = i * PITCH - off;
      q.u.uOff.value = off; q.u.uTime.value = t;
      q.mesh.visible = Math.abs(x) < 6 && !!q.u.uTex.value;
      const near = Math.abs(x) < 4.2;
      if (near) {
        this.video(q);
        const now = performance.now();
        // a refused play() (autoplay rules, too many decoders) waits a moment before trying again
        if (!q.playing && now > q.retry) { q.playing = true; const pr = q.video.play(); if (pr) pr.catch(() => { q.playing = false; q.retry = performance.now() + 1500; }); }
      } else {
        if (q.playing) { q.video.pause(); q.playing = false; }
        if (q.video && Math.abs(x) > 7.5) this.release(q);
      }
      if (Math.abs(x) < bd) { bd = Math.abs(x); best = i; }
    });
    return bd < PITCH * .6 && p > .09 && p < .9 ? best : -1;
  }
}

/* ---------------- VII. the constellation of scans ---------------- */
export const GRID = ['c_pm2857', 'c_pm3121', 'c_pm2770', 'c_pm3117', 'c_pm3291', 'c_pm3147', 'c_pm2759', 'c_pm3038', 'c_pm2868', 'c_pm3094', 'c_pm2840', 'c_pm3145',
  'c_pm3357', 'c_pm3063', 'c_pm2769', 'c_pm2750', 'c_pm2842', 'c_pm3084', 'c_pm2060', 'c_pm3061', 'c_pm2870', 'c_pm3144', 'c_zardheri', 'c_pm2897'];
const LABEL = { c_pm3084: 'Standing figure', c_pm2060: 'Seated figure', c_pm3061: 'Seated figure with a halo', c_pm2842: 'Block carved on four sides', c_zardheri: 'Panels from Zar Dheri', c_pm2840: 'Arched panel with a stupa' };

export class Constellation {
  constructor(engine, gridEl, touch) {
    this.e = engine; this.cells = []; this.loading = false; this.touch = touch;
    const O = window.__OBJ;
    gridEl.innerHTML = GRID.map(id => {
      const o = O[id], h = o.size[1], cm = Math.round(h / 10);
      // round first, so 99.5 cm reads "1.00 m", not "100 cm"
      const ht = cm >= 100 ? (h / 1000).toFixed(2) + ' m' : cm + ' cm';
      // the Zar Dheri scan is several pieces set out together: its height is the group's, not an object's, so none is given
      const group = id === 'c_zardheri', num = group ? 'Zar Dheri scan' : 'PM-' + id.slice(4);
      return `<div class="cell" tabindex="0" data-id="${id}"><p><b>${LABEL[id] || o.label}</b>${num}${group ? '' : `<br>${ht} tall`}</p></div>`;
    }).join('');
    for (const el of gridEl.querySelectorAll('.cell')) {
      const c = { el, id: el.dataset.id, scene: null, pts: null, cam: new THREE.PerspectiveCamera(30, .75, .01, 50), hov: false, h: 0, spin: 0, rot: 0, a: 0 };
      el.addEventListener('pointerenter', () => { c.hov = true; el.classList.add('on'); });
      el.addEventListener('pointerleave', () => { c.hov = false; el.classList.remove('on'); });
      el.addEventListener('focus', () => { c.hov = true; el.classList.add('on'); });
      el.addEventListener('blur', () => { c.hov = false; el.classList.remove('on'); });
      el.addEventListener('click', () => { c.spin = 1; });
      this.cells.push(c);
    }
  }
  async load() {
    if (this.loading) return; this.loading = true;
    const queue = [...this.cells];
    const worker = async () => {
      while (queue.length) {
        const c = queue.shift();
        try {
          const cloud = await loadCloud(c.id, 1);
          const mat = cloudMaterial(this.e.trail.tex, { size: 3, amb: .09, contrast: 1.15, trail: 0 });
          c.pts = makePoints(cloud, mat); c.mat = mat; c.n = cloud.n;
          c.size = cloud.obj.size.map(v => v * .001);
          c.scene = new THREE.Scene(); c.scene.add(c.pts);
        } catch (err) { console.warn(err); }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }
  render(R, t, dt, ptr) {
    const { W, H } = this.e;
    let any = false;
    for (const c of this.cells) {
      if (!c.scene) continue;
      const r = c.el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > H || r.width < 4) continue;
      if (!any) { R.setScissorTest(true); any = true; }
      // the object gets the part of the cell above its caption, so the words never sit on the carving
      const cap = c.el.firstElementChild.offsetHeight + 18;
      const w = r.width, h = Math.max(8, r.height - cap), cam = c.cam, [sw, sh, sd] = c.size;
      cam.aspect = w / h;
      const th = Math.tan(15 * Math.PI / 180), fitH = sh * .5 / th, fitW = (Math.max(sw, sd) * .5) / (th * cam.aspect);
      const dist = Math.max(fitH, fitW) * 1.14 + sd * .5;
      cam.position.set(0, 0, dist); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
      c.a = Math.min(1, c.a + dt * .8);
      const u = c.mat.uniforms;
      const px = clamp(Math.sqrt(w * h * .3 / (c.n * .5)) * 1.6, 1, 2.6);
      u.uSize.value = px * dist; u.uDpr.value = this.e.dpr; u.uTime.value = t; u.uAssemble.value = sstep(0, 1, c.a);
      u.uWarm.value.set(c.hov ? 1 : .93, c.hov ? .9 : .9, c.hov ? .74 : .85);
      let target = Math.sin(t * .35 + r.left * .01) * .55;
      if (c.hov && !this.touch) target = (ptr.x - (r.left + w / 2)) / w * 1.6;
      if (c.spin > 0) { c.spin = Math.max(0, c.spin - dt * .45); target += (1 - c.spin) * Math.PI * 2; }
      c.rot += (target - c.rot) * Math.min(1, dt * 3);
      c.pts.rotation.y = c.rot;
      const x = r.left, y = H - r.bottom + cap;
      R.setViewport(x, y, w, h); R.setScissor(x, y, w, h);
      R.render(c.scene, cam);
    }
    if (any) { R.setScissorTest(false); R.setViewport(0, 0, W, H); }
  }
}
