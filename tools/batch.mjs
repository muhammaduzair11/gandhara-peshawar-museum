// Batch-convert selected scans. Finds the source .asc/.ply for each id in the Nov/Oct trees.
// usage: node tools/batch.mjs   (edit LIST below)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const NOV = 'D:/All copied data/Extreme SSD data/PeshawarMuseum_2';
const OCT = 'D:/All copied data/New folder/Peshawar Museum';
function walk(d, out = []) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, out); else if (/\.(asc|ply)$/i.test(e.name)) out.push(p); } return out; }
const files = [...walk(NOV), ...walk(OCT)];
const find = (folder, pick) => {
  const c = files.filter(f => path.basename(path.dirname(f)).toLowerCase().replace(/[_ ]/g, '') === folder.toLowerCase().replace(/[_ ]/g, ''));
  if (!c.length) return null;
  if (pick) return c.find(f => f.toLowerCase().includes(pick.toLowerCase())) || null;
  // prefer Nov ASC, then the largest file
  const nov = c.filter(f => f.startsWith(path.normalize(NOV)) && /\.asc$/i.test(f));
  const pool = nov.length ? nov : c;
  return pool.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
};

// [id, folder, points, parts, filePick?]
const HERO = [
  ['pm2857', 'PM_2857', 640000, 3],
  ['pm2763', 'PM_2763', 300000, 2],
  ['pm3109', 'PM_3109', 300000, 2, 'PM_3109_Project1'],
  ['pm2981', 'PM_2981', 240000, 2],
  ['pm2919', 'PM_2919', 240000, 2],
];
const SMALL = ['PM_3121', 'PM_3147', 'PM_3117', 'PM_3094', 'PM_3063', 'PM_3038', 'PM_2750', 'PM_2984', 'PM_3145', 'PM_2060', 'PM_3061',
  'PM_2772', 'PM_2770', 'PM_2769', 'PM_2784', 'PM_2842', 'PM_2837', 'PM_2840', 'PM_2838', 'PM_3084', 'PM_3357', 'PM_3291', 'PM_2868',
  'PM_2865', 'PM_2754', 'PM_2759', 'PM_2793', 'PM_2765', 'PM_2763', 'PM_3109', 'PM_2981', 'PM_2919', 'PM_2857', 'PM_2870', 'PM_3144', 'PM_2897'];
const only = process.argv[2];
const jobs = [];
if (!only || only === 'hero') for (const [id, folder, n, parts, pick] of HERO) jobs.push({ id, src: find(folder, pick), n, parts });
if (!only || only === 'small') for (const folder of SMALL) jobs.push({ id: 'c_' + folder.toLowerCase().replace(/[_ ]/g, ''), src: find(folder, folder === 'PM_3109' ? 'PM_3109_Project1' : null), n: 30000, parts: 1 });
jobs.push({ id: 'c_pm2756', src: find('PM_2756', 'PM_2756_Project1'), n: 30000, parts: 1 });
jobs.push({ id: 'c_zardheri', src: find('Zar Dheri_001', 'Zar Dheri_001_all'), n: 30000, parts: 1 });
for (const j of jobs) {
  if (!j.src) { console.log('MISSING', j.id); continue; }
  try {
    const out = execFileSync(process.execPath, ['tools/points.mjs', j.src, j.id, `--n=${j.n}`, `--parts=${j.parts}`, '--out=public/data/pts'], { encoding: 'utf8', maxBuffer: 1 << 24 });
    process.stdout.write(out);
  } catch (e) { console.log('FAIL', j.id, e.message.slice(0, 200)); }
}
