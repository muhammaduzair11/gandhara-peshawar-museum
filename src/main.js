// The director: scroll progress, beats, loader, pointer, sound and the render order.
import Lenis from 'lenis';
import { Engine, Planes } from './gl.js';
import { loadScript, loadCloud, Morph, sampleTitle, sampleMap } from './clouds.js';
import { MapOverlay, ROUTE_ORDER, Colossus, Reliefs, RELIEF_IDS, Ribbon, SITES, Constellation } from './scenes.js';
import { THREE } from './gl.js';
import './visit.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const remap = (v, a, b, c = 0, d = 1) => c + (d - c) * clamp((v - a) / (b - a));
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const html = document.documentElement;
html.classList.add('js');
const touch = matchMedia('(pointer: coarse)').matches || !matchMedia('(hover: hover)').matches;
const mobile = touch || Math.min(innerWidth, innerHeight) < 600;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
html.classList.toggle('touch', touch);
if (/review/.test(location.hash)) html.classList.add('review');

/* ---------- sound: a low drone, wind that follows the scroll, a bowl struck at each chapter ---------- */
class Sound {
  constructor() { this.ctx = null; this.on = false; }
  init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    const ctx = this.ctx = new AC(), m = this.master = ctx.createGain();
    m.gain.value = 0; m.connect(ctx.destination);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 560; lp.Q.value = .5; lp.connect(m);
    for (const [f, type, g] of [[110, 'sine', .3], [164.81, 'triangle', .1], [220.5, 'sine', .12], [329.2, 'sine', .035]]) {
      const o = ctx.createOscillator(), gg = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
      o.type = type; o.frequency.value = f; gg.gain.value = g;
      l.frequency.value = .05 + Math.random() * .07; lg.gain.value = f * .004;
      l.connect(lg).connect(o.frequency); o.connect(gg).connect(lp); o.start(); l.start();
    }
    const lfo = ctx.createOscillator(), lfg = ctx.createGain();
    lfo.frequency.value = .035; lfg.gain.value = 240; lfo.connect(lfg).connect(lp.frequency); lfo.start();
    const len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { b = .97 * b + .03 * (Math.random() * 2 - 1); d[i] = b * 3.2; }
    const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), wg = this.wind = ctx.createGain();
    src.buffer = buf; src.loop = true; bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = .7; wg.gain.value = 0;
    src.connect(bp).connect(wg).connect(m); src.start();
    return true;
  }
  set(v) {
    if (v && !this.ctx && !this.init()) return false;
    if (!this.ctx) return false;
    this.on = v;
    if (v) this.ctx.resume();
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(v ? .55 : 0, t, v ? .9 : .25);
    return v;
  }
  scroll(vel) {
    if (!this.on) return;
    const t = this.ctx.currentTime;
    if (t - (this.windT || 0) < .1) return;
    this.windT = t;
    this.wind.gain.setTargetAtTime(Math.min(.6, Math.abs(vel) * .02), t, .3);
  }
  bell() {
    if (!this.on) return;
    const ctx = this.ctx, t = ctx.currentTime + .02;
    // a fast jump across several chapters rings once, not once per chapter
    if (t - (this.bellT ?? -9) < 1.8) return;
    this.bellT = t;
    for (const [f, a, d] of [[262, 1, 5], [722, .3, 2.6], [1412, .12, 1.4], [393, .25, 3.8]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(a * .07, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + d);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + d + .1);
    }
  }
}
const sound = new Sound();
const sndBtn = $('#sound');
const setSound = v => { const on = sound.set(v); sndBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); };
sndBtn.addEventListener('click', () => setSound(!sound.on));
document.addEventListener('visibilitychange', () => { if (!sound.ctx) return; if (document.hidden) sound.ctx.suspend(); else if (sound.on) sound.ctx.resume(); });

/* ---------- words rise one by one ---------- */
function split(el) {
  let i = 0;
  const walk = node => {
    for (const n of [...node.childNodes]) {
      if (n.nodeType === 3) {
        if (!n.textContent.trim()) continue;
        const frag = document.createDocumentFragment();
        for (const part of n.textContent.split(/(\s+)/)) {
          if (!part) continue;
          if (/^\s+$/.test(part)) { frag.append(part); continue; }
          const s = document.createElement('span');
          s.className = 'w'; s.style.setProperty('--i', i++); s.textContent = part;
          frag.append(s);
        }
        n.replaceWith(frag);
      } else if (n.nodeType === 1) walk(n);
    }
  };
  walk(el);
}

/* ---------- sections ---------- */
const SEC = $$('[data-scene]').map(el => ({ el, key: el.dataset.scene, stage: $('.stage', el), top: 0, h: 0, sh: 1, span: 1, raw: -1, p: 0, vis: false, stageTop: 0, beats: [] }));
const S = Object.fromEntries(SEC.map(s => [s.key, s]));
const CH = { hero: [0, .11], cross: [.11, .63], face: [.63, 1] };
for (const s of SEC) s.beats = $$('[data-in]', s.el).map(el => {
  const r = CH[el.dataset.ch];
  let a = +el.dataset.in, z = +el.dataset.out;
  if (r) { a = r[0] + (r[1] - r[0]) * a; z = r[0] + (r[1] - r[0]) * z; }
  // the two hints a phone pins under the header stay put; rising, they would slide beneath it
  return { el, a, z, on: false, chap: el.classList.contains('chap'), drift: !el.matches('.hero-in, .legend, .hs, .cue, .tip, .paint'), d: 0 };
});
const gal = $('#gallery'), lightEl = $('#light');
let W = innerWidth, H = innerHeight, galTop = 1e9, galH = 0, lightTop = 1e9, goTo = {};

function progress(y) {
  for (const s of SEC) {
    s.raw = (y - s.top) / s.span; s.p = clamp(s.raw);
    s.vis = y + H > s.top && y < s.top + s.h;
    s.stageTop = y < s.top ? s.top - y : y > s.top + s.span ? s.top + s.span - y : 0;
  }
}
function beats() {
  // the words on screen rise a little with the scroll, so every turn of the wheel visibly moves the page.
  // Each beat starts where the layout puts it and only rises, so nothing sinks onto the rail at the foot
  const D = reduced ? 0 : Math.min(40, Math.max(16, H * .045));
  for (const s of SEC) for (const b of s.beats) {
    const on = s.vis && s.p >= b.a && (s.p < b.z || b.z >= 1);
    if (on !== b.on) { b.on = on; b.el.classList.toggle('on', on); if (on && b.chap) sound.bell(); }
    if (on && b.drift && D) {
      // whole pixels: text stays crisp, and the style is only touched when the value really changes
      const d = Math.round(-clamp((s.p - b.a) / Math.max(.001, Math.min(1, b.z) - b.a)) * D);
      if (d !== b.d) { b.d = d; b.el.style.setProperty('--dr', d + 'px'); }
    }
  }
}

/* ---------- fallback without WebGL ---------- */
const canvas = $('#gl');
let engine = null;
try { engine = new Engine(canvas, mobile); html.classList.add('gl'); } catch (e) { console.warn(e); }
function noGL() {
  html.classList.remove('gl', 'fine'); html.classList.add('nogl');
  const l = $('#loader'); if (l) l.remove();
  document.body.classList.remove('pre');
  $$('.beat').forEach(b => b.classList.add('on'));
}
if (!engine) noGL();
else {
  $$('.beat > p, .beat blockquote > p, .chap h2').forEach(el => { if (!el.closest('.legend, .hs, .ev, .hero-in, .data')) split(el); });
  main();
}

function main() {
  const planes = new Planes(engine);
  $$('[data-gl="print"]').forEach(el => planes.add(el, 1, { dark: el.classList.contains('dark') }));
  const tear = planes.add($('.tearfig'), 2);
  planes.add(gal, 3);

  let morph = null, mapOv = null, colossus = null, reliefs = null, ribbon = null, constel = null;
  const T = { cx: 0, cy: 0, fs: 100 };

  /* the map camera: one framing per beat, eased like a slow dolly */
  let MV = null, mcam = null;
  function mapViews(M, sw, sh, narrow) {
    let s0 = Math.min(sw / M.w, sh * .94 / M.h);
    if (narrow) s0 = Math.max(s0, sh * .5 / M.h);
    const P = Object.fromEntries(M.places.map(p => [p.k, [p.x, p.y]]));
    const R = Object.fromEntries(M.routes.map(r => [r.k, r.pts]));
    const bb = pts => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of pts) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; };
    // where the map may put its subject: above the words and the legend, or left of a quotation
    const up = narrow ? [14, 118, sw - 28, sh * .56 - 118] : [40, sh * .1, sw - 170, sh * .56];
    const left = narrow ? up : [40, sh * .12, sw * .5, sh * .74];
    const fit = (b, r, pad, kmax) => {
      const bw = b[2] - b[0] + pad * 2, bh = b[3] - b[1] + pad * 2;
      const s = clamp(Math.min(r[2] / bw, r[3] / bh), s0, s0 * kmax);
      return { cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, s, ax: r[0] + r[2] / 2, ay: r[1] + r[3] / 2 };
    };
    const G = bb(['purushapura', 'pushkalavati', 'takhtibahi', 'shahbazgarhi', 'hund', 'taxila', 'mansehra', 'swat'].map(k => P[k]));
    const close = fit(G, left, 120, 2.4);
    return {
      s0,
      world: { cx: M.w / 2, cy: M.h / 2, s: s0, ax: sw / 2, ay: sh / 2 },
      gandhara: fit(G, up, 120, 2.4),
      persia: fit(bb(R.persia), up, 34, 2.2),
      alexander: fit(bb(R.alexander), up, 34, 2.2),
      ashoka: fit(bb([...R.ashoka, P.mansehra]), up, 44, 2.2),
      kushan: fit(bb(R.kushan), up, 44, 2.2),
      pilgrims: fit(bb([...R.faxian, ...R.xuanzang]), up, 34, 2.2),
      close,
      seed: { ...close, ax: sw / 2, ay: sh * (narrow ? .58 : .62) },
    };
  }
  // key: a named framing, or one blended from the scroll; rate: how fast the camera follows it
  function mapCam(key, dt, rate = 2.3) {
    const v = typeof key === 'object' ? key : MV[key] || MV.world, M = window.__MAP;
    if (!mcam) mcam = { cx: v.cx, cy: v.cy, ax: v.ax, ay: v.ay, ls: Math.log(v.s) };
    const f = 1 - Math.exp(-dt * rate);
    mcam.cx += (v.cx - mcam.cx) * f; mcam.cy += (v.cy - mcam.cy) * f;
    mcam.ax += (v.ax - mcam.ax) * f; mcam.ay += (v.ay - mcam.ay) * f;
    mcam.ls += (Math.log(v.s) - mcam.ls) * f;
    const s = Math.exp(mcam.ls), w = M.w * s, h = M.h * s;
    let X = mcam.ax - mcam.cx * s, Y = mcam.ay - mcam.cy * s;
    if (w >= W) X = clamp(X, W - w, 0);
    if (h >= H) Y = clamp(Y, H - h, 0);
    return { X, Y, s };
  }

  /* lens shifts: the subject steps aside for the words (wide screens only) */
  const lens = { m: 0, c: 0, r: 0 };
  const easeLens = (k, v, dt) => (lens[k] += (v - lens[k]) * (1 - Math.exp(-dt * 2.2)));
  const faceLens = lf => lf < .1 ? 0 : lf < .31 ? .2 : lf < .42 ? -.2 : lf < .62 ? -.1 : lf < .72 ? .12 : .2;
  const colLens = p => p < .1 ? .14 : p < .2 ? 0 : p < .43 ? .2 : p < .6 ? 0 : p < .9 ? -.17 : 0;
  const relLens = p => p < .29 ? .2 : -.15;

  function measure() {
    engine.resize(); W = engine.W; H = engine.H;
    const y = scrollY;
    for (const s of SEC) { const r = s.el.getBoundingClientRect(); s.top = r.top + y; s.h = r.height; s.sh = s.stage.offsetHeight; s.span = Math.max(1, s.h - s.sh); }
    progress(y);
    planes.measure(y, SEC);
    const st = S.morph.stage, sr = st.getBoundingClientRect(), title = $('#title'), tr = title.getBoundingClientRect();
    T.cx = tr.left + tr.width / 2; T.cy = tr.top - sr.top + tr.height / 2; T.fs = parseFloat(getComputedStyle(title).fontSize);
    const M = window.__MAP;
    if (M) {
      const sw = st.clientWidth, sh = st.clientHeight;
      MV = mapViews(M, sw, sh, sw < 760);
      if (mapOv) mapOv.resize(sw, sh);
    }
    const g = gal.getBoundingClientRect(); galTop = g.top + y; galH = g.height;
    lightTop = lightEl.getBoundingClientRect().top + y;
    const P = S.morph;
    goTo = {
      top: 0, crossroads: P.top + (CH.cross[0] + .012) * P.span, face: P.top + (CH.face[0] + .13 * (CH.face[1] - CH.face[0])) * P.span,
      colossus: S.colossus.top + .012 * S.colossus.span, stories: S.reliefs.top + .01 * S.reliefs.span, sites: S.ribbon.top + .01 * S.ribbon.span,
      // Ground to Gallery opens on the tear ("In 1907 the finds came down from the hills"), where the rail starts it
      gallery: S.tear.top + .05 * S.tear.span, light: lightTop,
    };
    if (reliefs) reliefs.layout();
    railMeasure();
  }

  /* pointer and cursor */
  const ptr = { x: -1e4, y: -1e4, nx: 0, ny: 0, sx: 0, sy: 0, t: -1e4, moving: false, recent: false, inStage: true, ui: false };
  // the first position known: the ring starts there rather than flying in from the corner
  const mv = (x, y, target) => { if (ptr.x < -1e3) { cx = x; cy = y; } ptr.x = x; ptr.y = y; ptr.t = performance.now(); if (target) ptr.ui = !!(target.closest && target.closest('a, button, .bar, .idx, .legend')); };
  addEventListener('pointermove', e => mv(e.clientX, e.clientY, e.target), { passive: true });
  addEventListener('pointerdown', e => mv(e.clientX, e.clientY, e.target), { passive: true });
  addEventListener('touchstart', e => { const t = e.touches[0]; if (t) mv(t.clientX, t.clientY, e.target); }, { passive: true });
  addEventListener('touchmove', e => { const t = e.touches[0]; if (t) mv(t.clientX, t.clientY, null); }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => { ptr.t = -1e4; });
  const cur = $('#cur'), curL = $('.cur-l');
  let cx = -100, cy = -100, curTool = null, curBig = false;
  if (!touch) {
    html.classList.add('fine');
    addEventListener('pointerover', e => {
      // a mouse resting on the page as it loads is first seen here, before it ever moves: put the ring under it at once
      if (ptr.x < -1e3 && e.pointerType === 'mouse') { ptr.x = cx = e.clientX; ptr.y = cy = e.clientY; }
      const big = !!e.target.closest('a, button, .cell, .print'); if (big !== curBig) { curBig = big; cur.classList.toggle('big', big); }
    }, { passive: true });
  }

  /* navigation */
  // smoothing light enough that the page answers each notch of the wheel at once
  const lenis = reduced ? null : new Lenis({ autoRaf: false, lerp: .12, wheelMultiplier: 1, touchMultiplier: 1.2, smoothWheel: true });
  if (lenis) lenis.stop(); else html.style.overflow = 'hidden';
  $$('[data-go]').forEach(a => a.addEventListener('click', e => {
    if (dead) return; // static fallback: the plain anchor jump is right
    e.preventDefault();
    if (!entered) return;
    const y = goTo[a.dataset.go] ?? 0;
    if (lenis) lenis.scrollTo(y, { duration: Math.min(4.5, 1.4 + Math.abs(y - scrollY) / H * .06) }); else scrollTo({ top: y });
  }));
  const navA = $$('.idx a');
  let navCur = -2;
  const legendBtns = $$('.legend button');
  legendBtns.forEach(b => b.addEventListener('click', () => mapOv && mapOv.play(b.dataset.route)));
  let legendK = null;
  const mapSvg = $('#map');
  let mapOn = false;

  /* the chapter rail at the foot of the screen: which chapter, how far through it, and what comes next */
  const prog = $('.prog'), progK = $('.prog-k'), progT = $('.prog-t'), progN = $('.prog-n'), progNT = $('.prog-nt'), progF = $('.prog-f'), progTr = $('.prog-tr');
  const RAIL = [{ k: '', t: 'Gandhara' }, ...navA.map(a => ({ k: $('b', a).textContent, t: $('span', a).textContent }))].map(c => ({ ...c, a: 0, z: 1, ticks: [] }));
  let railI = -1, railF = '', railOn = -1, railTimer = 0, railTop = 1e9, railPaper = false;
  function railMeasure() {
    // where the rail sits on screen (higher on an iPhone with its home bar); captions at the foot keep clear of it
    railTop = prog.getBoundingClientRect().top;
    const P = S.morph, at = (s, f) => s.top + f * s.span, half = H * .5;
    // a mark where each step of the story begins (not the route legend, which stays up across the map)
    const steps = (s, ch) => s.beats.filter(b => b.el.dataset.ch === ch && !b.el.matches('.legend, .keep')).map(b => at(s, b.a));
    const tops = sel => $$(sel).map(el => el.getBoundingClientRect().top + scrollY - H * .7);
    const starts = [0, at(P, CH.cross[0]), at(P, CH.face[0]), S.colossus.top - half, S.reliefs.top - half, S.ribbon.top - half, S.tear.top - half, lightTop - half];
    const marks = [[], steps(P, 'cross'), steps(P, 'face'), steps(S.colossus), steps(S.reliefs), steps(S.ribbon),
      [...steps(S.tear), ...tops('#gallery .p-1907, #gallery .p-arch, #gallery .p-kan, #gallery .p-hall, #gallery .p-field')],
      tops('#light .grid, #light .next, #visit')];
    const end = Math.max(1, document.documentElement.scrollHeight - H);
    RAIL.forEach((c, i) => {
      c.a = starts[i]; c.z = i < RAIL.length - 1 ? starts[i + 1] : end;
      const len = Math.max(1, c.z - c.a);
      c.ticks = marks[i].map(y => (y - c.a) / len).filter(f => f > .015 && f < .985).sort((x, y) => x - y)
        .filter((f, j, all) => !j || f - all[j - 1] > .012);
    });
    railI = -1;
  }
  function railUpdate(y) {
    let i = 0;
    while (i < RAIL.length - 1 && y >= RAIL[i + 1].a) i++;
    const c = RAIL[i], f = clamp((y - c.a) / Math.max(1, c.z - c.a));
    if (i !== railI) {
      const first = railI < 0;
      railI = i; railOn = -1;
      progTr.querySelectorAll('.tk').forEach(t => t.remove());
      for (const t of c.ticks) { const m = document.createElement('i'); m.className = 'tk'; m.style.left = (t * 100).toFixed(2) + '%'; progTr.append(m); }
      const next = RAIL[i + 1];
      const set = () => { progK.textContent = c.k; progT.textContent = c.t; progNT.textContent = next ? next.t : ''; progN.classList.toggle('has', !!next); prog.classList.remove('swap'); };
      clearTimeout(railTimer);
      if (first) set(); else { prog.classList.add('swap'); railTimer = setTimeout(set, 280); }
    }
    const fs = f.toFixed(4);
    if (fs !== railF) { railF = fs; progF.style.transform = `scaleX(${fs})`; }
    const on = c.ticks.reduce((n, t) => n + (t <= f), 0);
    if (on !== railOn) { railOn = on; progTr.querySelectorAll('.tk').forEach((t, j) => t.classList.toggle('on', j < on)); }
  }

  /* film grain */
  const gc = document.createElement('canvas'); gc.width = gc.height = 160;
  const gg = gc.getContext('2d'), gd = gg.createImageData(160, 160);
  for (let i = 0; i < gd.data.length; i += 4) { const v = Math.random() * 255; gd.data[i] = gd.data[i + 1] = gd.data[i + 2] = v; gd.data[i + 3] = 255; }
  gg.putImageData(gd, 0, 0);
  const grain = $('#grain');
  grain.style.backgroundImage = `url(${gc.toDataURL()})`;
  if (!reduced) setInterval(() => { grain.style.transform = `translate(${(Math.random() * 160) | 0}px,${(Math.random() * 160) | 0}px)`; }, 90);

  /* sites */
  const sl = $('.site-label'), slN = $('.sl-name'), slM = $('.sl-meta'), notes = $$('.site-note');
  let curSite = -2, siteTimer = 0;
  slM.style.whiteSpace = 'pre-line';
  function setSite(i) {
    curSite = i;
    clearTimeout(siteTimer);
    notes.forEach(n => n.classList.toggle('on', i >= 0 && n.dataset.site === SITES[i][0]));
    if (i < 0) { sl.classList.remove('on'); return; }
    sl.classList.add('on', 'swap');
    siteTimer = setTimeout(() => {
      const s = SITES[i];
      slN.textContent = s[1];
      slM.textContent = `${s[2]} district\nabout ${s[3].toFixed(2)}° N, ${s[4].toFixed(2)}° E`;
      sl.classList.remove('swap');
    }, 260);
  }

  /* loading */
  const ldN = $('#ld-n'), ldBar = $('#ld-bar'), loader = $('#loader'), ldTip = $('.ld-tip');
  let loaded = 0, expect = 1, shown = 0, entered = false, introT = -1, ready = false, dead = false, wantPending = false;
  async function boot() {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    scrollTo(0, 0);
    await Promise.all([loadScript('data/objects.js'), loadScript('data/map.js'), document.fonts.load('220px Forum').catch(() => {})]);
    const O = window.__OBJ, hp = mobile ? 1 : 2;
    expect = Math.round(O.pm2870.points / O.pm2870.parts * Math.min(hp, O.pm2870.parts));
    try {
      const head = await loadCloud('pm2870', hp, n => { loaded += n; });
      await document.fonts.ready;
      morph = new Morph(head, sampleTitle(head.n, 'GANDHARA'), sampleMap(head.n, window.__MAP), window.__MAP, engine.trail.tex);
      morph.ry = 0;
      engine.world.add(morph.points);
      const d = $('[data-drawn="pm2870"]'); if (d) d.textContent = head.n.toLocaleString('en-US') + ' points';
    } catch (e) { console.warn(e); html.classList.remove('gl'); }
    mapOv = new MapOverlay(mapSvg, window.__MAP);
    ribbon = new Ribbon(engine);
    constel = new Constellation(engine, $('#grid'), touch);
    measure();
    ready = true;
    $('#enter').disabled = false; $('#enter-sound').disabled = false;
    $('#enter-sound').focus({ preventScroll: true });
    // a scroll made while the scans were loading still counts
    if (wantPending) enter(false, true);
  }
  async function loadRest() {
    try {
      const c = await loadCloud('pm2857', mobile ? 1 : 3);
      colossus = new Colossus(engine, c);
      engine.world.add(colossus.group);
      const d = $('[data-drawn="pm2857"]'); if (d) d.textContent = c.n.toLocaleString('en-US') + ' points';
    } catch (e) { console.warn(e); }
    reliefs = new Reliefs(engine);
    engine.world.add(reliefs.group);
    // one missing relief must not take the others with it
    for (let i = 0; i < RELIEF_IDS.length; i++) {
      try { reliefs.add(await loadCloud(RELIEF_IDS[i], mobile ? 1 : 2), i); } catch (e) { console.warn(e); }
    }
  }
  // entered by a scroll: hold the page until the wheel has been quiet a moment (at least 700 ms, at most about 2 s),
  // so the rest of that flick, and a trackpad's momentum after it, doesn't carry past the title
  let hold = 0, heldAt = 0;
  const release = () => { hold = 0; if (lenis) lenis.start(); else html.style.overflow = ''; };
  function enter(withSound, byScroll) {
    if (entered || !ready) return;
    entered = true;
    loader.classList.add('done');
    setTimeout(() => loader.remove(), 1600);
    document.body.classList.remove('pre');
    if (byScroll) { heldAt = performance.now(); hold = setTimeout(release, 700); } else release();
    introT = 0;
    if (withSound) setSound(true);
    loadRest();
  }
  $('#enter').addEventListener('click', () => enter(false));
  // the sound button still brings the sound in if a stray scroll entered first
  $('#enter-sound').addEventListener('click', () => entered ? setSound(true) : enter(true));
  // on the opening screen, the first turn of the wheel, swipe or arrow key enters the story (sound stays off until asked for);
  // one made while the scans are still loading is remembered
  const wantIn = () => {
    if (entered || dead) return;
    if (ready) { enter(false, true); return; }
    if (!wantPending) { wantPending = true; ldTip.textContent = 'Opening as soon as it has loaded.'; }
  };
  addEventListener('wheel', e => {
    if (e.deltaY > 0 && !e.ctrlKey) wantIn(); // Ctrl + wheel, or a pinch, is the browser's zoom
    if (hold) { const t = performance.now() - heldAt; clearTimeout(hold); hold = setTimeout(release, t > 2000 ? 0 : Math.max(200, 700 - t)); }
  }, { passive: true });
  // a swipe, not a tap: the finger has to travel up, so a tap that wobbles on a button stays a tap
  let ty = null;
  addEventListener('touchstart', e => { ty = e.touches.length === 1 ? e.touches[0].clientY : null; }, { passive: true });
  addEventListener('touchmove', e => { const t = e.touches[0]; if (ty !== null && t && ty - t.clientY > 10) wantIn(); }, { passive: true });
  // a focused button keeps Space for itself; Down and Page Down (a presenter's clicker sends Page Down) always enter
  addEventListener('keydown', e => {
    const sp = e.key === ' ' || e.key === 'Spacebar';
    if (!(sp || e.key === 'ArrowDown' || e.key === 'PageDown')) return;
    if (sp && e.target.closest && e.target.closest('button, a')) return;
    wantIn();
  });

  let rt = 0;
  const later = () => { clearTimeout(rt); rt = setTimeout(measure, 150); };
  addEventListener('resize', later);
  new ResizeObserver(later).observe(document.body);

  /* head hotspots (model space of PM-2870, metres) */
  const HS = [[0, .17, .03], [0, .004, .105], [-.104, -.066, .012]];
  const hsEls = $$('.hs'), v3 = new THREE.Vector3();

  let last = performance.now(), time = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now; time += dt;
    if (lenis) lenis.raf(now);
    if (dead) return; // the static fallback only needs smooth scrolling
    const y = scrollY;
    progress(y); beats(); railUpdate(y);
    if (!entered) {
      shown += (loaded - shown) * .12;
      ldN.textContent = Math.round(shown).toLocaleString('en-US');
      ldBar.style.transform = `scaleX(${clamp(shown / expect).toFixed(3)})`;
    }
    // pointer
    ptr.moving = now - ptr.t < 90;
    ptr.recent = now - ptr.t < 2500;
    ptr.inStage = !ptr.ui;
    ptr.nx = clamp(ptr.x / W * 2 - 1, -1, 1); ptr.ny = clamp(ptr.y / H * 2 - 1, -1, 1);
    const k = Math.min(1, dt * 2.5);
    ptr.sx += ((ptr.recent ? ptr.nx : 0) - ptr.sx) * k; ptr.sy += ((ptr.recent ? ptr.ny : 0) - ptr.sy) * k;
    if (!touch) { cx += (ptr.x - cx) * .28; cy += (ptr.y - cy) * .28; cur.style.transform = `translate3d(${cx.toFixed(1)}px,${cy.toFixed(1)}px,0)`; }
    engine.trail.update(ptr.x, ptr.y, W, H, entered && ptr.moving && ptr.inStage, dt);
    if (ready) scenes(now, dt, y);
    render(dt);
    if (lenis) sound.scroll(lenis.velocity);
  }

  function scenes(now, dt, y) {
    const t = time, m = S.morph, c = S.colossus, r = S.reliefs, cam = engine.cam;
    const owner = [m, c, r].find(s => s.vis && s.stageTop <= H * .5 && s.stageTop + s.sh > H * .5) || null;
    const lp = key => (m.raw - CH[key][0]) / (CH[key][1] - CH[key][0]);
    const lh = lp('hero'), lc = lp('cross'), lf = lp('face');
    let tool = '';

    const wide = W >= 760;
    /* which route the scroll is on, and the map framing that goes with it */
    let rk = null, rdraw = 0, sIdx = -1, lead = null;
    if (lc >= .25) {
      const i = Math.min(4, Math.floor((lc - .25) / .12));
      if (lc < .85) {
        // the scroll first carries the camera onto the route, then draws the line, so a fast roll can't draw it off screen
        const rt = ((lc - .25) - i * .12) / .12, k = sstep(0, .25, rt);
        const A = MV && MV[i ? ROUTE_ORDER[i - 1] : 'gandhara'], B = MV && MV[ROUTE_ORDER[i]];
        rk = ROUTE_ORDER[i]; rdraw = clamp((rt - .3) / .55); sIdx = i;
        if (A && B) lead = { cx: A.cx + (B.cx - A.cx) * k, cy: A.cy + (B.cy - A.cy) * k, ax: A.ax + (B.ax - A.ax) * k, ay: A.ay + (B.ay - A.ay) * k, s: A.s * Math.pow(B.s / A.s, k) };
      } else sIdx = 5;
    }
    let view = lf >= 0 ? 'seed' : lc >= .85 ? 'close' : rk || (lc >= .16 && lc < .25 ? 'gandhara' : 'world');
    if (mapOv && mapOn) { const a = mapOv.active(rk, now); if (a && a !== rk) view = a; }
    // on a route the camera follows the scroll closely; elsewhere, and for a replay from the legend, it eases like a slow dolly
    const led = lead && view === rk;
    const mc = MV && m.vis ? mapCam(led ? lead : view, dt, led ? 12 : 2.3) : null;

    /* prologue: title, map, face */
    if (morph) {
      const u = morph.u;
      if (introT >= 0) introT += dt;
      // the dust gathers into the title on its own, and scrolling hurries it, so the title is whole before it turns into the map;
      // once gathered it stays gathered
      u.uIntro.value = introT < 0 ? 1 : Math.min(u.uIntro.value, 1 - sstep(0, 3.4, introT), 1 - sstep(0, .38, lh));
      let s;
      if (lc < 0) s = remap(lh, .42, 1, 0, .7);
      else if (lc < .9) s = .7 + remap(lc, 0, .06, 0, .3);
      else if (lf < 0) s = 1 + remap(lc, .9, 1, 0, .5);
      else s = 1.5 + .5 * sstep(.1, .22, lf);          // the seed holds while the words speak, then opens into a face
      u.uS.value = s;
      u.uOut.value = remap(lf, .88, 1);
      morph.points.visible = m.vis && u.uOut.value < 1;
      u.uTime.value = t; u.uDpr.value = engine.dpr; u.uView.value.set(W, H);
      const st = m.stageTop, tw = morph.title.w * T.fs, th = morph.title.h * T.fs;
      u.uTitleRect.value.set(T.cx - tw / 2, st + T.cy - th / 2, tw, th);
      if (mc) {
        const M = window.__MAP;
        u.uMapRect.value.set(mc.X, st + mc.Y, M.w * mc.s, M.h * mc.s);
        u.uSizeM.value = 1.35 * Math.pow(mc.s / MV.s0, .55);
      }
      u.uGlow.value = sstep(.1, .2, lc) * (1 - sstep(.86, .94, lc));
      if (owner === m) {
        const tall = H > W * 1.15;
        cam.fov = 32; cam.position.set(ptr.sx * .03, tall ? -.04 : 0, tall ? 1.42 : 1.12); cam.updateProjectionMatrix();
        engine.offset(cam, st, easeLens('m', wide ? faceLens(lf) * W : 0, dt));
        cam.lookAt(0, tall ? -.085 : 0, 0);
        const hold = lf > .4 && lf < .74;
        const turn = lf > 0 && !hold ? (lf - .57) * .7 : 0; // scrolling turns the head a little, except while the labels point at it
        const target = (hold ? 0 : Math.sin(t * .23) * .42 + turn) + ptr.sx * (hold ? .08 : .25);
        morph.ry += (target - morph.ry) * Math.min(1, dt * 1.6);
        morph.points.rotation.set(ptr.sy * .05, morph.ry, 0);
        morph.points.updateMatrixWorld();
        cam.updateMatrixWorld();
        for (const el of hsEls) {
          if (!el.classList.contains('on')) continue;
          const h = HS[+el.dataset.hs];
          v3.set(h[0], h[1], h[2]).applyMatrix4(morph.points.matrixWorld).project(cam);
          const x = (v3.x + 1) / 2 * W, yy = (1 - v3.y) / 2 * H - st;
          el.style.transform = `translate(${x.toFixed(1)}px,${yy.toFixed(1)}px)`;
          if (!wide) { const pe = el.querySelector('p'); pe.style.transform = `translate(${(Math.max(W * .05, 16) - x).toFixed(1)}px,${(Math.min(H * .92, railTop - 14) - yy - pe.offsetHeight).toFixed(1)}px)`; }
        }
        if (lf > .18 && lf < .88) tool = 'Scatter';
      }
      const scrim = lc > .04 ? '1' : '0';
      if (scrim !== m.scrim) { m.scrim = scrim; m.stage.style.setProperty('--scrim', scrim); }
    }
    // map overlay and routes
    const wantMap = m.vis && lc > .03 && lc < .9;
    if (wantMap !== mapOn) { mapOn = wantMap; mapSvg.classList.toggle('on', mapOn); }
    if (mapOn && mapOv && mc) {
      mapOv.view(mc.X, mc.Y, mc.s);
      const K = mapOv.update(rk, rdraw, sIdx, now);
      if (K !== legendK) { legendK = K; legendBtns.forEach(b => b.classList.toggle('on', b.dataset.route === K)); }
    }

    /* III, IV */
    if (colossus) {
      colossus.update(c.p, t, dt, ptr, c.stageTop, owner === c, easeLens('c', wide ? colLens(c.p) * W : 0, dt));
      if (owner === c && c.p > .6 && c.p < .9) tool = 'Gild';
    }
    if (reliefs) {
      reliefs.update(r.p, t, dt, ptr, r.stageTop, owner === r, easeLens('r', wide ? relLens(r.p) * W : 0, dt));
      if (owner === r && r.p > .12) tool = 'Lamp';
    }

    /* V */
    if (ribbon) {
      const rb = S.ribbon, site = ribbon.update(rb.p, t, rb.stageTop, rb.vis);
      if (site !== curSite) setSite(site);
    }
    tear.u.uP.value = sstep(.3, .74, S.tear.p);

    /* VI, VII */
    const onPaper = y + 40 > galTop + 30 && y + 40 < galTop + galH - 30;
    document.body.classList.toggle('onpaper', onPaper);
    // the rail sits at the foot, so it takes its colours from what is under it there (the paper's torn edges lie 34-69 px inside)
    const ry = y + railTop + 11, rp = ry > galTop + 50 && ry < galTop + galH - 50;
    if (rp !== railPaper) { railPaper = rp; prog.classList.toggle('on-paper', rp); }
    if (constel && y + H * 2.5 > lightTop) constel.load();

    if (tool !== curTool && !touch) { curTool = tool; cur.classList.toggle('tool', !!tool); curL.textContent = tool; }
    const nk = railI - 1; // the index follows the rail (RAIL[i + 1] is navA[i]), so the two always name the same chapter
    if (nk !== navCur) { navCur = nk; navA.forEach((a, i) => a.classList.toggle('on', i === nk)); }
    planes.update(y, t, dt, ptr);
  }

  function render(dt) {
    const R = engine.renderer;
    R.setViewport(0, 0, W, H);
    R.clear(true, true, false);
    R.render(planes.bg, engine.ortho);
    R.clearDepth();
    R.render(engine.world, engine.cam);
    if (ribbon && S.ribbon.vis) { R.clearDepth(); R.render(ribbon.scene, ribbon.cam); }
    R.render(planes.fg, engine.ortho);
    if (constel && scrollY + H > lightTop - 50) constel.render(R, time, dt, ptr);
  }

  measure();
  requestAnimationFrame(frame);
  boot().catch(e => {
    console.error(e);
    dead = true; noGL();
    if (lenis) lenis.start(); else html.style.overflow = '';
  });
}
