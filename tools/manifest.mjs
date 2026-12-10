// Write public/data/objects.js: per object, the rotation (data -> display) and oriented bounds.
import fs from 'node:fs';
import { decodePart, pca, viewBasis } from './pmp.mjs';

// id: [view, rollCCW, label, note]
const O = {
  pm2857: ['Z-', 0, 'Standing Buddha'], pm2870: ['Y+', 0, 'Head of the Buddha'], pm2919: ['Z-', 0, 'Seated Buddha with attendants'],
  pm2981: ['Z-', -80, 'Relief panel'], pm2763: ['Z-', -90, 'Relief panel'], pm3109: ['Z-', -57, 'Relief with seated Buddha'],
  c_pm3121: ['Z-', 0, 'Seated Buddha'], c_pm3147: ['Z-', 0, 'Seated Buddha'], c_pm3117: ['Z-', 0, 'Standing Buddha'], c_pm3094: ['Z-', 0, 'Standing Buddha'],
  c_pm3063: ['Z-', 0, 'Standing bodhisattva'], c_pm3038: ['Z-', 0, 'Standing bodhisattva'], c_pm2750: ['Z+', 0, 'Seated figure under a tree'],
  c_pm3145: ['Z-', 0, 'Seated Buddha'], c_pm2060: ['Z-', 0, 'Seated figure on a lotus'], c_pm3061: ['Z-', 0, 'Seated figure on a throne'],
  c_pm2770: ['Z+', 0, 'Buddha with attendants'], c_pm2769: ['Z+', 0, 'Buddha with attendants'], c_pm2842: ['X+', 90, 'Carved square base'],
  c_pm3084: ['Z+', 0, 'Standing female figure'], c_pm3357: ['Z-', 0, 'Bust in a headdress'], c_pm3291: ['Z-', 0, 'Head in a turban'],
  c_pm2868: ['Z-', 0, 'Head of the Buddha'], c_pm2759: ['Z-', 0, 'Relief in two registers'], c_pm2919: ['Z-', 0, 'Seated Buddha with attendants'],
  c_pm2857: ['Z-', 0, 'Standing Buddha'], c_pm2870: ['Y+', 0, 'Head of the Buddha'], c_pm3144: ['Z-', 0, 'Standing Buddha'],
  c_pm2897: ['Z-', 0, 'Standing bodhisattva'], c_pm2840: ['Z-', 180, 'Arched panel'], c_zardheri: ['Z-', -90, 'Shrine panels, Zar Dheri'],
};
const out = {};
for (const [id, [view, roll, label]] of Object.entries(O)) {
  const meta = JSON.parse(fs.readFileSync(`public/data/pts/${id}.json`, 'utf8'));
  const { P, n } = decodePart(`public/data/pts/${id}-0.js`);
  const { e } = pca(P, n);
  const B = viewBasis(e, view, roll);
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const v = P[i * 3] * B[k][0] + P[i * 3 + 1] * B[k][1] + P[i * 3 + 2] * B[k][2];
    if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v;
  }
  const cR = [0, 1, 2].map(k => (mn[k] + mx[k]) / 2);            // centre in rotated frame
  const origin = [0, 1, 2].map(j => cR[0] * B[0][j] + cR[1] * B[1][j] + cR[2] * B[2][j]); // back to data frame
  out[id] = {
    label, parts: meta.parts.length, points: meta.kept, scanned: meta.totalPoints,
    basis: B.map(r => r.map(v => +v.toFixed(5))), origin: origin.map(v => +v.toFixed(2)),
    size: [0, 1, 2].map(k => +(mx[k] - mn[k]).toFixed(1)),
  };
}
fs.writeFileSync('public/data/objects.js', 'window.__OBJ=' + JSON.stringify(out) + ';');
console.log(Object.keys(out).length, 'objects;', Object.entries(out).map(([k, v]) => `${k} ${v.size.map(Math.round).join('x')}`).join(' | '));
