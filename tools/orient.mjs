// Orientation sheet: for each converted cloud, six orthographic views along its PCA axes.
// Rows = objects, columns = views X+ X- Y+ Y- Z+ Z-  (see VIEWS). Pick a view + CCW roll per object.
// usage: node tools/orient.mjs <out.png> id1 id2 ...
import fs from 'node:fs';
import sharp from 'sharp';
import { decodePart, pca, VIEWS } from './pmp.mjs';

const [outPng, ...ids] = process.argv.slice(2);
const T = 170, PAD = 3;
const rows = [];
for (const id of ids) {
  const f = `public/data/pts/${id}-0.js`;
  if (!fs.existsSync(f)) { console.log('missing', id); continue; }
  const { P, N, n } = decodePart(f);
  const { c, e } = pca(P, n);
  const tiles = [];
  for (const [name, dIdx, dSign, uIdx] of VIEWS) {
    const d = e[dIdx].map(v => v * dSign), u = e[uIdx];
    const r = [u[1] * d[2] - u[2] * d[1], u[2] * d[0] - u[0] * d[2], u[0] * d[1] - u[1] * d[0]];
    let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    const X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const px = P[i * 3] - c[0], py = P[i * 3 + 1] - c[1], pz = P[i * 3 + 2] - c[2];
      X[i] = px * r[0] + py * r[1] + pz * r[2]; Y[i] = px * u[0] + py * u[1] + pz * u[2]; Z[i] = px * d[0] + py * d[1] + pz * d[2];
      if (X[i] < minx) minx = X[i]; if (X[i] > maxx) maxx = X[i]; if (Y[i] < miny) miny = Y[i]; if (Y[i] > maxy) maxy = Y[i];
    }
    const s = (T - 16) / Math.max(maxx - minx, maxy - miny);
    const zb = new Float32Array(T * T).fill(-1e9), img = new Float32Array(T * T).fill(-1);
    for (let i = 0; i < n; i++) {
      const x = Math.round(8 + (X[i] - minx) * s + ((T - 16) - (maxx - minx) * s) / 2), y = Math.round(T - 8 - (Y[i] - miny) * s - ((T - 16) - (maxy - miny) * s) / 2);
      let nd = N[i * 3] * d[0] + N[i * 3 + 1] * d[1] + N[i * 3 + 2] * d[2];
      const nu = N[i * 3] * u[0] + N[i * 3 + 1] * u[1] + N[i * 3 + 2] * u[2], nr = N[i * 3] * r[0] + N[i * 3 + 1] * r[1] + N[i * 3 + 2] * r[2];
      const flip = nd < 0 ? -1 : 1; nd *= flip;
      const sh = Math.max(0, 0.55 * nd + 0.35 * nu * flip - 0.25 * nr * flip) + 0.12;
      for (let oy = 0; oy < 2; oy++) for (let ox = 0; ox < 2; ox++) {
        const xx = x + ox, yy = y + oy; if (xx < 0 || yy < 0 || xx >= T || yy >= T) continue;
        const j = yy * T + xx; if (Z[i] > zb[j]) { zb[j] = Z[i]; img[j] = sh; }
      }
    }
    const px = Buffer.alloc(T * T * 3);
    for (let j = 0; j < T * T; j++) { const g = img[j] < 0 ? 24 : Math.min(255, Math.round(255 * img[j])); px[j * 3] = g; px[j * 3 + 1] = g; px[j * 3 + 2] = img[j] < 0 ? 34 : g; }
    const lab = Buffer.from(`<svg width="${T}" height="18"><text x="4" y="14" font-family="Arial" font-size="13" fill="#fc0">${name}</text></svg>`);
    tiles.push(await sharp(px, { raw: { width: T, height: T, channels: 3 } }).composite([{ input: lab, top: 0, left: 0 }]).png().toBuffer());
  }
  const lab = Buffer.from(`<svg width="120" height="${T}"><text x="4" y="${T / 2}" font-family="Arial" font-size="15" fill="#fff">${id}</text></svg>`);
  rows.push({ tiles, lab });
}
const W = 120 + 6 * (T + PAD), H = rows.length * (T + PAD);
const comp = [];
rows.forEach((r, i) => { comp.push({ input: r.lab, left: 0, top: i * (T + PAD) }); r.tiles.forEach((t, k) => comp.push({ input: t, left: 120 + k * (T + PAD), top: i * (T + PAD) })); });
await sharp({ create: { width: W, height: H, channels: 3, background: '#000' } }).composite(comp).png().toFile(outPng);
console.log('sheet', outPng, rows.length, 'rows');
