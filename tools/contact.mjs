// Build numbered contact sheets for photo folders (read-only on the source data).
// usage: node tools/contact.mjs <outDir> <label=folder> [<label=folder> ...] [--max=N] [--cols=6] [--rows=5]
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = Object.fromEntries(args.filter(a => a.startsWith('--')).map(a => a.slice(2).split('=')));
const [outDir, ...pairs] = args.filter(a => !a.startsWith('--'));
const MAX = +(opt.max || 400), COLS = +(opt.cols || 6), ROWS = +(opt.rows || 5), TW = +(opt.tw || 300), TH = Math.round(TW * 0.667);
fs.mkdirSync(outDir, { recursive: true });

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (/\.(jpe?g|png|tif)$/i.test(e.name)) out.push(p);
  }
  return out.sort();
}
const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

for (const pair of pairs) {
  const i = pair.indexOf('=');
  const label = pair.slice(0, i), dir = pair.slice(i + 1);
  let files = walk(dir);
  if (files.length > MAX) { const step = files.length / MAX; files = Array.from({ length: MAX }, (_, k) => files[Math.floor(k * step)]); }
  const per = COLS * ROWS, index = [];
  for (let s = 0; s * per < files.length; s++) {
    const chunk = files.slice(s * per, (s + 1) * per);
    const tiles = await Promise.all(chunk.map(async (f, k) => {
      const n = s * per + k + 1;
      index.push(`${n}\t${f}`);
      let buf;
      try {
        buf = await sharp(f, { failOn: 'none' }).rotate().resize(TW, TH, { fit: 'contain', background: '#111' }).jpeg({ quality: 70 }).toBuffer();
      } catch { buf = await sharp({ create: { width: TW, height: TH, channels: 3, background: '#400' } }).jpeg().toBuffer(); }
      const nm = opt.parent ? path.basename(path.dirname(f)) + '/' + path.basename(f).replace(/[^\x20-\x7e]/g, '') : path.basename(f);
      const tag = Buffer.from(`<svg width="${TW}" height="22"><rect width="${TW}" height="22" fill="#000" opacity=".7"/><text x="6" y="16" font-family="Arial" font-size="14" fill="#ff0">${n} ${esc(nm).slice(0, 34)}</text></svg>`);
      return { input: await sharp(buf).composite([{ input: tag, top: 0, left: 0 }]).toBuffer(), left: (k % COLS) * (TW + 4), top: Math.floor(k / COLS) * (TH + 4) };
    }));
    const W = COLS * (TW + 4), H = Math.ceil(chunk.length / COLS) * (TH + 4);
    await sharp({ create: { width: W, height: H, channels: 3, background: '#222' } }).composite(tiles).jpeg({ quality: 78 }).toFile(path.join(outDir, `${label}-${String(s + 1).padStart(2, '0')}.jpg`));
  }
  fs.writeFileSync(path.join(outDir, `${label}-index.txt`), index.sort((a, b) => parseInt(a) - parseInt(b)).join('\n'));
  console.log(`${label}: ${files.length} images -> ${Math.ceil(files.length / per)} sheets`);
}
