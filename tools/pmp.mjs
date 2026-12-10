// Shared helpers for PMP2 point files (Node side).
import fs from 'node:fs';

export function decodePart(file) {
  const txt = fs.readFileSync(file, 'utf8');
  const b64 = txt.slice(txt.indexOf('="') + 2, txt.lastIndexOf('"'));
  const buf = Buffer.from(b64, 'base64');
  const n = buf.readUInt32LE(4);
  const mn = [0, 1, 2].map(k => buf.readFloatLE(8 + 4 * k)), sz = [0, 1, 2].map(k => buf.readFloatLE(20 + 4 * k));
  const order = [buf[32], buf[33], buf[34]], maxv = [2047, 2047, 1023], shift = [0, 11, 22];
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
  let o = 36;
  for (let i = 0; i < n; i++, o += 4) {
    const w = buf.readUInt32LE(o);
    for (let s = 0; s < 3; s++) { const ax = order[s]; P[i * 3 + ax] = mn[ax] + ((w >>> shift[s]) & maxv[s]) / maxv[s] * sz[ax]; }
  }
  for (let i = 0; i < n; i++) {
    let x = buf.readInt8(o++) / 127, y = buf.readInt8(o++) / 127, z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) { const ox = x; x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1); y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1); }
    const l = Math.hypot(x, y, z) || 1; N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l;
  }
  return { P, N, n, mn, sz };
}

// PCA: returns centroid and eigenvectors sorted by decreasing variance (Jacobi on 3x3).
export function pca(P, n) {
  const c = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[k] += P[i * 3 + k] / n;
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < n; i++) { const d = [P[i * 3] - c[0], P[i * 3 + 1] - c[1], P[i * 3 + 2] - c[2]]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += d[a] * d[b] / n; }
  const A = C.map(r => r.slice()), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 50; it++) {
    let p = 0, q = 1; for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) if (Math.abs(A[a][b]) > Math.abs(A[p][q])) { p = a; q = b; }
    if (Math.abs(A[p][q]) < 1e-9) break;
    const th = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), cs = Math.cos(th), sn = Math.sin(th);
    for (let k = 0; k < 3; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = cs * akp - sn * akq; A[k][q] = sn * akp + cs * akq; }
    for (let k = 0; k < 3; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = cs * apk - sn * aqk; A[q][k] = sn * apk + cs * aqk; }
    for (let k = 0; k < 3; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = cs * vkp - sn * vkq; V[k][q] = sn * vkp + cs * vkq; }
  }
  const ev = [0, 1, 2].map(i => ({ val: A[i][i], vec: [V[0][i], V[1][i], V[2][i]] })).sort((a, b) => b.val - a.val);
  // make each eigenvector point to a deterministic hemisphere
  for (const e of ev) { const m = e.vec.reduce((a, v, i) => Math.abs(v) > Math.abs(e.vec[a]) ? i : a, 0); if (e.vec[m] < 0) e.vec = e.vec.map(v => -v); }
  return { c, e: ev.map(x => x.vec), val: ev.map(x => x.val) };
}

// [label, view-direction axis, sign, image-up axis]
export const VIEWS = [['X+', 0, 1, 1], ['X-', 0, -1, 1], ['Y+', 1, 1, 0], ['Y-', 1, -1, 0], ['Z+', 2, 1, 0], ['Z-', 2, -1, 0]];

// rotation matrix rows [right, up, toward-viewer] in data coords for a view + CCW roll (degrees)
export function viewBasis(e, view, roll = 0) {
  const v = VIEWS.find(x => x[0] === view);
  const d = e[v[1]].map(x => x * v[2]), u = e[v[3]];
  const r = [u[1] * d[2] - u[2] * d[1], u[2] * d[0] - u[0] * d[2], u[0] * d[1] - u[1] * d[0]];
  const t = roll * Math.PI / 180, cs = Math.cos(t), sn = Math.sin(t);
  const r2 = r.map((x, i) => cs * x - sn * u[i]), u2 = r.map((x, i) => sn * x + cs * u[i]);
  return [r2, u2, d];
}
