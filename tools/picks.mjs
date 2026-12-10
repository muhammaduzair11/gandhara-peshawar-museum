// Collect curation picks from a workflow journal: JSON + text list + one contact sheet of all photo picks.
// usage: node tools/picks.mjs <journal.jsonl> <outDir>
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
const [journal, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const out = [];
for (const line of fs.readFileSync(journal, 'utf8').split(/\r?\n/)) {
  if (!line.trim()) continue;
  const e = JSON.parse(line);
  if (e.type === 'result' && e.result?.picks) out.push(e.result);
}
const photos = [], films = [];
for (const g of out) for (const p of g.picks) (p.film ? films : photos).push({ ...p });
// group key from the order of the workflow (labels are not in result lines); infer from path
photos.forEach((p, i) => { p.id = 'P' + String(i + 1).padStart(3, '0'); });
films.forEach((p, i) => { p.id = 'F' + String(i + 1).padStart(2, '0'); });
fs.writeFileSync('docs/media-picks.json', JSON.stringify({ photos, films }, null, 1));
let txt = photos.map(p => `${p.id} ${p.score} ${p.use} ${p.orientation || ''} | ${p.path.replace(/^.*?(ALL IMAGES|Excavations|book scan|peshawar-hund museum|all-shao)[\\/]/, '$1/')} | ${p.shows.slice(0, 150)}${p.caption ? ' | CAP: ' + p.caption.slice(0, 120) : ''}`).join('\n');
txt += '\n\nFILMS\n' + films.map(f => `${f.id} ${f.score} ${f.film} @${f.start} +${f.seconds}s overlay=${f.overlay_text} | ${f.shows.slice(0, 140)} | ${f.motion || ''}`).join('\n');
fs.writeFileSync('docs/media-picks.txt', txt);
// contact sheet
const TW = 300, TH = 200, COLS = 7;
const per = COLS * 6;
for (let s = 0; s * per < photos.length; s++) {
  const chunk = photos.slice(s * per, (s + 1) * per);
  const tiles = await Promise.all(chunk.map(async (p, k) => {
    let buf;
    try { buf = await sharp(p.path, { failOn: 'none' }).rotate().resize(TW, TH, { fit: 'contain', background: '#111' }).jpeg({ quality: 72 }).toBuffer(); }
    catch { buf = await sharp({ create: { width: TW, height: TH, channels: 3, background: '#500' } }).jpeg().toBuffer(); }
    const tag = Buffer.from(`<svg width="${TW}" height="20"><rect width="${TW}" height="20" fill="#000" opacity=".75"/><text x="5" y="15" font-family="Arial" font-size="13" fill="#ff0">${p.id} ${p.score} ${p.use}</text></svg>`);
    return { input: await sharp(buf).composite([{ input: tag, top: 0, left: 0 }]).toBuffer(), left: (k % COLS) * (TW + 4), top: Math.floor(k / COLS) * (TH + 4) };
  }));
  await sharp({ create: { width: COLS * (TW + 4), height: Math.ceil(chunk.length / COLS) * (TH + 4), channels: 3, background: '#222' } })
    .composite(tiles).jpeg({ quality: 80 }).toFile(path.join(outDir, `picks-${s + 1}.jpg`));
}
console.log('photos', photos.length, 'films', films.length);
