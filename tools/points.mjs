// Convert a scanner point cloud (.asc text "x y z nx ny nz" or binary .ply with x,y,z,nx,ny,nz)
// into compact, progressively loadable web parts. Source files are only read.
//
// usage: node tools/points.mjs <in> <id> --n=400000 --parts=2 [--out=public/data/pts] [--clip=0.002] [--preview=dir]
//
// Output part file  <out>/<id>-<k>.js :  window.__PTS["<id>-<k>"] = "<base64>"
// Binary layout per part (little endian):
//   'PMP2' | u32 count | f32 min[3] | f32 size[3] | u8 perm[3] (data axis stored in 11,11,10-bit slots) | u8 pad
//   | u32 packedPos[count] | i8 octNormal[count*2]
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import sharp from 'sharp';

const args = process.argv.slice(2);
const opt = Object.fromEntries(args.filter(a => a.startsWith('--')).map(a => { const [k, v] = a.slice(2).split('='); return [k, v ?? '1']; }));
const [inPath, id] = args.filter(a => !a.startsWith('--'));
const TARGET = +(opt.n || 400000), PARTS = +(opt.parts || 2), OUT = opt.out || 'public/data/pts', CLIP = +(opt.clip ?? 0.002);
fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now();

// ---------- read ----------
async function countAscLines(p) {
  let n = 0; const fd = fs.openSync(p, 'r'); const buf = Buffer.alloc(1 << 22); let r;
  while ((r = fs.readSync(fd, buf, 0, buf.length, null)) > 0) for (let i = 0; i < r; i++) if (buf[i] === 10) n++;
  fs.closeSync(fd); return n;
}
async function readAsc(p, target) {
  const lines = await countAscLines(p);
  const stride = Math.max(1, lines / target);
  const P = [], N = []; let idx = 0, next = 0;
  const rl = readline.createInterface({ input: fs.createReadStream(p, { highWaterMark: 1 << 22 }), crlfDelay: Infinity });
  for await (const l of rl) {
    if (idx++ < next) continue;
    next += stride;
    const t = l.trim().split(/\s+/);
    if (t.length < 6) continue;
    P.push(+t[0], +t[1], +t[2]); N.push(+t[3], +t[4], +t[5]);
  }
  return { P: Float32Array.from(P), N: Float32Array.from(N), total: lines };
}
function readPly(p, target) {
  const fd = fs.openSync(p, 'r');
  const head = Buffer.alloc(4096); fs.readSync(fd, head, 0, 4096, 0);
  const hs = head.toString('latin1'); const end = hs.indexOf('end_header') + 'end_header'.length + 1;
  const lines = hs.slice(0, end).split(/\r?\n/);
  if (!/binary_little_endian/.test(hs.slice(0, end))) throw new Error('only binary_little_endian PLY supported');
  let count = 0; const props = []; let inVertex = false;
  for (const l of lines) {
    const t = l.trim().split(/\s+/);
    if (t[0] === 'element') { inVertex = t[1] === 'vertex'; if (inVertex) count = +t[2]; }
    else if (t[0] === 'property' && inVertex) props.push({ type: t[1], name: t[2] });
  }
  const size = { float: 4, float32: 4, double: 8, uchar: 1, uint8: 1, int: 4, uint: 4, short: 2, ushort: 2 };
  let off = 0; const at = {};
  for (const pr of props) { at[pr.name] = { off, type: pr.type }; off += size[pr.type]; }
  const stride = off, step = Math.max(1, count / target);
  const P = [], N = []; const rec = Buffer.alloc(stride);
  const rd = (b, a) => a.type.startsWith('double') ? b.readDoubleLE(a.off) : b.readFloatLE(a.off);
  for (let f = 0; f < count; f += step) {
    const i = Math.floor(f); fs.readSync(fd, rec, 0, stride, end + i * stride);
    P.push(rd(rec, at.x), rd(rec, at.y), rd(rec, at.z));
    if (at.nx) N.push(rd(rec, at.nx), rd(rec, at.ny), rd(rec, at.nz)); else N.push(0, 0, 1);
  }
  fs.closeSync(fd);
  return { P: Float32Array.from(P), N: Float32Array.from(N), total: count };
}

const { P, N, total } = /\.ply$/i.test(inPath) ? readPly(inPath, TARGET * 1.02) : await readAsc(inPath, TARGET * 1.02);
let n = P.length / 3;

// ---------- robust bounds (drop stray points) ----------
const lo = [], hi = [];
for (let k = 0; k < 3; k++) {
  const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = P[i * 3 + k];
  a.sort(); const l = a[Math.floor(n * CLIP)], h = a[Math.floor(n * (1 - CLIP)) - 1], pad = (h - l) * 0.01;
  lo.push(l - pad); hi.push(h + pad);
}
const keep = [];
for (let i = 0; i < n; i++) { let ok = true; for (let k = 0; k < 3; k++) { const v = P[i * 3 + k]; if (v < lo[k] || v > hi[k]) { ok = false; break; } } if (ok) keep.push(i); }
// seeded shuffle so any prefix is a uniform sample (progressive parts)
let s = 1234567; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
for (let i = keep.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [keep[i], keep[j]] = [keep[j], keep[i]]; }
if (keep.length > TARGET) keep.length = TARGET;
n = keep.length;
const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
for (const i of keep) for (let k = 0; k < 3; k++) { const v = P[i * 3 + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
const sz = mx.map((v, k) => Math.max(v - mn[k], 1e-6));
// the axis with the smallest extent gets the 10-bit slot
const order = [0, 1, 2].sort((a, b) => sz[b] - sz[a]); // largest first
const bits = [11, 11, 10], maxv = bits.map(b => (1 << b) - 1);

function oct(nx, ny, nz) {
  const l = Math.abs(nx) + Math.abs(ny) + Math.abs(nz) || 1; let x = nx / l, y = ny / l;
  if (nz < 0) { const ox = x; x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1); y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1); }
  return [Math.round(x * 127), Math.round(y * 127)];
}

const per = Math.ceil(n / PARTS); const parts = [];
for (let p = 0; p < PARTS; p++) {
  const idx = keep.slice(p * per, (p + 1) * per), c = idx.length;
  const buf = Buffer.alloc(36 + c * 4 + c * 2);
  buf.write('PMP2', 0, 'latin1'); buf.writeUInt32LE(c, 4);
  for (let k = 0; k < 3; k++) { buf.writeFloatLE(mn[k], 8 + 4 * k); buf.writeFloatLE(sz[k], 20 + 4 * k); }
  for (let k = 0; k < 3; k++) buf.writeUInt8(order[k], 32 + k);
  let o = 36;
  for (const i of idx) {
    const q = order.map((ax, slot) => Math.round((P[i * 3 + ax] - mn[ax]) / sz[ax] * maxv[slot]));
    buf.writeUInt32LE((q[0] | (q[1] << 11) | (q[2] << 22)) >>> 0, o); o += 4;
  }
  for (const i of idx) { const [a, b] = oct(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); buf.writeInt8(a, o++); buf.writeInt8(b, o++); }
  const file = path.join(OUT, `${id}-${p}.js`);
  fs.writeFileSync(file, `(window.__PTS=window.__PTS||{})["${id}-${p}"]="${buf.toString('base64')}";`);
  parts.push({ file: path.basename(file), count: c, bytes: fs.statSync(file).size });
}
const meta = { id, source: inPath, totalPoints: total, kept: n, size_mm: sz.map(v => +v.toFixed(1)), parts };
fs.writeFileSync(path.join(OUT, `${id}.json`), JSON.stringify(meta, null, 1));

// ---------- preview: three orthographic views, shaded by normal ----------
if (opt.preview) {
  const W = 420, views = [[0, 1, 2], [0, 2, 1], [1, 2, 0]]; // (u,v,depth) data axes
  const tiles = [];
  for (const [u, v, d] of views) {
    const img = new Float32Array(W * W).fill(-1), zb = new Float32Array(W * W).fill(-Infinity);
    const scale = (W - 20) / Math.max(sz[u], sz[v]);
    for (const i of keep) {
      const x = Math.floor(10 + (P[i * 3 + u] - mn[u]) * scale), y = Math.floor(W - 10 - (P[i * 3 + v] - mn[v]) * scale);
      if (x < 0 || y < 0 || x >= W || y >= W) continue;
      const z = P[i * 3 + d], j = y * W + x;
      if (z > zb[j]) { zb[j] = z; img[j] = Math.abs(N[i * 3 + d]) * 0.8 + 0.2 * Math.max(0, N[i * 3 + v]); }
    }
    const px = Buffer.alloc(W * W * 3);
    for (let j = 0; j < W * W; j++) { const g = img[j] < 0 ? 20 : Math.round(40 + 215 * img[j]); px[j * 3] = g; px[j * 3 + 1] = g; px[j * 3 + 2] = img[j] < 0 ? 28 : g; }
    const label = Buffer.from(`<svg width="${W}" height="24"><text x="6" y="18" font-family="Arial" font-size="15" fill="#fc0">${id} u=${'xyz'[u]} v=${'xyz'[v]} (looking down ${'xyz'[d]})</text></svg>`);
    tiles.push(await sharp(px, { raw: { width: W, height: W, channels: 3 } }).composite([{ input: label, top: 0, left: 0 }]).png().toBuffer());
  }
  fs.mkdirSync(opt.preview, { recursive: true });
  await sharp({ create: { width: W * 3 + 8, height: W, channels: 3, background: '#000' } })
    .composite(tiles.map((t, k) => ({ input: t, left: k * (W + 4), top: 0 }))).png().toFile(path.join(opt.preview, `${id}.png`));
}
console.log(`${id}: ${total} -> ${n} pts, size(mm)=${meta.size_mm.join(' x ')}, parts=${parts.map(p => (p.bytes / 1048576).toFixed(2) + 'MB').join('+')}, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
