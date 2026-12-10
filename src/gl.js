// Renderer, cursor trail texture and DOM-synced image planes (halftone prints, sky tear, torn paper).
import * as THREE from 'three';
export { THREE };

// GLSL3 ShaderMaterials must declare their own output
export const OUT = 'layout(location = 0) out highp vec4 pc_fragColor;\n#define gl_FragColor pc_fragColor\n';

export const NOISE = /* glsl */`
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1., 0.)), u.x), mix(h21(i + vec2(0., 1.)), h21(i + vec2(1., 1.)), u.x), u.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
`;

class Trail {
  constructor(size = 256) {
    const c = this.c = document.createElement('canvas');
    c.width = c.height = this.S = size;
    const g = this.g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, size, size);
    this.grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    this.grad.addColorStop(0, 'rgba(255,255,255,0.22)');
    this.grad.addColorStop(1, 'rgba(255,255,255,0)');
    this.tex = new THREE.CanvasTexture(c);
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
    this.tex.generateMipmaps = false;
    this.lx = null;
  }
  update(x, y, W, H, on, dt) {
    const { g, S } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = `rgba(0,0,0,${(1 - Math.pow(0.955, dt * 60)).toFixed(4)})`;
    g.fillRect(0, 0, S, S);
    if (on) {
      const px = x / W * S, py = y / H * S;
      if (this.lx === null) { this.lx = px; this.ly = py; }
      const dx = px - this.lx, dy = py - this.ly, d = Math.hypot(dx, dy) * W / S;
      const steps = Math.min(24, Math.max(1, Math.ceil(d / 14)));
      const R = 58 + Math.min(90, d * 1.6);
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = this.grad;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        g.setTransform(R / W * S, 0, 0, R / H * S, this.lx + dx * t, this.ly + dy * t);
        g.beginPath(); g.arc(0, 0, 1, 0, 6.2832); g.fill();
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      this.lx = px; this.ly = py;
    } else this.lx = null;
    this.tex.needsUpdate = true;
  }
}

export class Engine {
  constructor(canvas, mobile) {
    this.mobile = mobile;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.autoClear = false;
    r.setClearColor(0x0b0c0c, 1);
    this.dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2);
    r.setPixelRatio(this.dpr);
    this.cam = new THREE.PerspectiveCamera(32, 1, 0.01, 80);
    this.ortho = new THREE.OrthographicCamera(0, 1, 0, -1, -10, 10);
    this.world = new THREE.Scene();
    this.trail = new Trail();
    this.off = 0;
    this.resize();
  }
  resize() {
    const W = document.documentElement.clientWidth, H = window.innerHeight;
    // resizing the canvas clears it, so only do it when the size really changed (not on every layout shift)
    if (W !== this.W || H !== this.H) this.renderer.setSize(W, H, false);
    this.W = W; this.H = H;
    this.cam.aspect = this.W / this.H;
    this.off = 0;
    this.cam.clearViewOffset();
    this.ortho.right = this.W; this.ortho.bottom = -this.H;
    this.ortho.updateProjectionMatrix();
  }
  // keep a 3D scene glued to a pinned stage while that stage scrolls in or out;
  // sx slides the picture sideways (a lens shift) so the subject can step aside for the words
  offset(cam, top, sx = 0) {
    if (Math.abs(top) < 0.5 && Math.abs(sx) < 0.5) { if (cam.view && cam.view.enabled) cam.clearViewOffset(); return; }
    cam.setViewOffset(this.W, this.H, -sx, -top, this.W, this.H);
  }
}

const PV = /* glsl */`
out vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;

const PF = OUT + /* glsl */`
in vec2 vUv;
uniform sampler2D uTex, uTex2, uTrail;
uniform vec2 uRes, uImg, uImg2, uView, uMouse;
uniform float uMode, uAlpha, uTime, uP, uHover, uDpr, uDark;
${NOISE}
vec2 cover(vec2 uv, vec2 box, vec2 img){ float br = box.x / box.y, ir = img.x / img.y; vec2 s = br > ir ? vec2(1., ir / br) : vec2(br / ir, 1.); return (uv - .5) * s + .5; }
float lum(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
void main(){
  vec2 uv = vUv;
  vec2 px = vec2(uv.x, 1. - uv.y) * uRes;              // plane pixels from the top-left
  if (uMode < .5) { gl_FragColor = vec4(texture(uTex, cover(uv, uRes, uImg)).rgb, uAlpha); return; }

  if (uMode < 1.5) {                                    // halftone print with a liquid colour reveal
    vec3 paper = uDark > .5 ? vec3(.043, .047, .047) : vec3(.925, .894, .831);
    vec3 ink   = uDark > .5 ? vec3(.86, .83, .78)    : vec3(.106, .102, .09);
    float cs = clamp(uRes.x / 120., 4.5, 7.5);
    float an = .2618; mat2 R = mat2(cos(an), -sin(an), sin(an), cos(an));
    vec2 q = R * px; vec2 cell = (floor(q / cs) + .5) * cs;
    vec2 cpx = transpose(R) * cell;
    vec2 cuv = clamp(vec2(cpx.x / uRes.x, 1. - cpx.y / uRes.y), 0., 1.);
    float L = lum(texture(uTex, cover(cuv, uRes, uImg)).rgb);
    float tone = uDark > .5 ? pow(L, 1.15) : 1. - L;
    float r = sqrt(clamp(tone, 0., 1.)) * cs * .66 * smoothstep(0., 1., uP);
    float d = length(q - cell);
    vec3 ht = mix(paper, ink, 1. - smoothstep(r - .7, r + .7, d));
    vec3 full = texture(uTex, cover(uv, uRes, uImg)).rgb;
    vec2 suv = gl_FragCoord.xy / (uView * uDpr);
    float tr = max(texture(uTrail, suv).r - .04, 0.) * 1.8;
    float wob = fbm(px * .011 + vec2(uTime * .22, -uTime * .17));
    float hb = uHover * (1. - smoothstep(60., 230., length(px - uMouse) + (wob - .5) * 140.));
    float m = clamp(tr + hb, 0., 1.) + (wob - .5) * .3;
    float rev = smoothstep(.36, .5, m);
    float rim = smoothstep(.28, .36, m) - rev;
    vec3 c = mix(ht, full, rev);
    c = mix(c, ink, rim * .55);
    gl_FragColor = vec4(c, uAlpha); return;
  }

  if (uMode < 2.5) {                                    // the sky tears open onto a second image
    float t = uP, x = uv.x, on = step(.001, t);
    float yt = .66 + (fbm(vec2(x * 4.5, 1.7)) - .5) * .16 + (fbm(vec2(x * 38., 4.1)) - .5) * .025;
    float o1 = t * (.62 + .12 * x), o2 = t * (.42 + .1 * (1. - x));
    float fray = abs(fbm(vec2(x * 150., 9.)) - .5) * .016 * on;
    vec2 uT = vec2(uv.x, uv.y - o1), uB = vec2(uv.x, uv.y + o2);   // top piece lifts, bottom piece drops
    float inT = step(yt + fray, uT.y) * step(uT.y, 1.);
    float inB = step(uB.y, yt - fray) * step(0., uB.y);
    vec3 c = texture(uTex2, cover((uv - .5) * (1. - .07 * t) + .5, uRes, uImg2)).rgb * (.5 + .5 * smoothstep(0., .5, t));
    float sh = (1. - smoothstep(0., .07, yt + o1 - uv.y)) + (1. - smoothstep(0., .05, uv.y - (yt - o2)));
    c *= 1. - .35 * clamp(sh, 0., 1.) * on;              // each piece shades the picture behind it
    vec3 a = texture(uTex, cover(clamp(inT > .5 ? uT : uB, 0., 1.), uRes, uImg)).rgb;
    float e = inT > .5 ? uT.y - yt : yt - uB.y;          // distance into the piece from its torn edge
    float fib = fbm(vec2(x * 220., uv.y * 60.));
    a = mix(a, vec3(.95, .93, .88), (1. - smoothstep(0., .011 + fib * .008, e)) * on);
    c = mix(c, a, max(inT, inB));
    gl_FragColor = vec4(c, uAlpha); return;
  }

  // torn paper ground for the archive chapter
  vec3 pc = vec3(.925, .894, .831);
  float g1 = fbm(px * .02), g2 = fbm(px * .7 + 3.);
  vec3 c = pc * (.955 + .06 * g1 + .03 * g2);
  float topE = 34. + 26. * fbm(vec2(px.x * .006, 7.)) + 9. * fbm(vec2(px.x * .07, 2.));
  float botE = uRes.y - (34. + 26. * fbm(vec2(px.x * .006, 17.)) + 9. * fbm(vec2(px.x * .07, 5.)));
  float a = smoothstep(topE - .8, topE + .8, px.y) * (1. - smoothstep(botE - .8, botE + .8, px.y));
  float rim = max(1. - smoothstep(0., 8. + 6. * g2, px.y - topE), 1. - smoothstep(0., 8. + 6. * g2, botE - px.y));
  c = mix(c, vec3(.975, .965, .93), rim * .7);
  gl_FragColor = vec4(c, a * uAlpha);
}`;

// Each plane follows a DOM element. Elements inside a pinned stage follow the stage.
export class Planes {
  constructor(engine) {
    this.e = engine;
    this.bg = new THREE.Scene();
    this.fg = new THREE.Scene();
    this.items = [];
    this.geo = new THREE.PlaneGeometry(1, 1);
    this.loader = new THREE.TextureLoader();
  }
  add(el, mode, o = {}) {
    const V2 = (x = 1, y = 1) => ({ value: new THREE.Vector2(x, y) });
    const u = {
      uTex: { value: null }, uTex2: { value: null }, uTrail: { value: this.e.trail.tex },
      uRes: V2(), uImg: V2(), uImg2: V2(), uView: V2(), uMouse: V2(-1e4, -1e4),
      uMode: { value: mode }, uAlpha: { value: mode === 3 ? 1 : 0 }, uTime: { value: 0 }, uP: { value: 0 },
      uHover: { value: 0 }, uDpr: { value: this.e.dpr }, uDark: { value: o.dark ? 1 : 0 },
    };
    const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: PV, fragmentShader: PF, transparent: true, depthTest: false, depthWrite: false });
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.frustumCulled = false; mesh.visible = false;
    (mode === 3 ? this.bg : this.fg).add(mesh);
    const it = { el, mode, mesh, u, o, ready: mode === 3, want: mode === 3, hov: false, hover: 0, a: 0, sec: null, off: 0, top: 0, left: 0, w: 0, h: 0, ext: o.ext || 0 };
    if (mode === 1) {
      el.addEventListener('pointerenter', () => { it.hov = true; });
      el.addEventListener('pointerleave', () => { it.hov = false; });
    }
    this.items.push(it);
    return it;
  }
  measure(y, sections) {
    for (const it of this.items) {
      const target = it.mode === 1 ? (it.el.querySelector('img') || it.el) : it.el;
      const r = target.getBoundingClientRect();
      it.left = r.left; it.w = r.width; it.h = r.height;
      it.sec = sections.find(s => s.stage && s.stage.contains(it.el)) || null;
      if (it.sec) it.off = r.top - it.sec.stage.getBoundingClientRect().top;
      else it.top = r.top + y;
    }
  }
  load(it) {
    const img = it.el.querySelector('img');
    const src = it.el.dataset.src || (img && (img.currentSrc || img.src));
    const done = () => { it.ready = true; it.el.classList.add('gl-ready'); };
    this.loader.load(src, tex => {
      it.u.uTex.value = tex; it.u.uImg.value.set(tex.image.width, tex.image.height);
      if (it.mode !== 2) return done();
      this.loader.load(it.el.dataset.src2, t2 => { it.u.uTex2.value = t2; it.u.uImg2.value.set(t2.image.width, t2.image.height); done(); });
    });
  }
  update(y, t, dt, ptr) {
    const { W, H } = this.e;
    for (const it of this.items) {
      const top = it.sec ? it.sec.stageTop + it.off : it.top - y;
      const vis = top < H + 40 && top + it.h > -40;
      if (!it.want && top < H * 2.2 && top + it.h > -H) { it.want = true; this.load(it); }
      it.mesh.visible = vis && it.ready;
      if (!it.mesh.visible) continue;
      const u = it.u;
      it.mesh.position.set(it.left + it.w / 2, -(top + it.h / 2), 0);
      it.mesh.scale.set(it.w, it.h, 1);
      u.uRes.value.set(it.w, it.h); u.uView.value.set(W, H); u.uTime.value = t;
      u.uMouse.value.set(ptr.x - it.left, ptr.y - top);
      it.hover += ((it.hov ? 1 : 0) - it.hover) * Math.min(1, dt * 5);
      u.uHover.value = it.hover;
      if (it.mode === 1) { it.a = Math.min(1, it.a + dt * 0.7); u.uAlpha.value = Math.min(1, it.a * 3); u.uP.value = it.a; }
      else if (it.mode === 2) u.uAlpha.value = 1;
    }
  }
}
