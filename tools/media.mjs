// Process curated photos (sharp -> webp) and film clips (ffmpeg -> h264 mp4). Sources are only read.
// usage: node tools/media.mjs [photos|videos|check]
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { execFileSync } from 'node:child_process';

const FF = 'C:/Users/ABC/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin/';
const OUT = 'public/media';
fs.mkdirSync(OUT, { recursive: true });
const picks = JSON.parse(fs.readFileSync('docs/media-picks.json', 'utf8'));
const P = id => picks.photos.find(p => p.id === id).path;

// name, pick id, max width, quality, [crop: {left,top,width,height} as fractions]
const PHOTOS = [
  ['hall-exterior', 'P013', 2400, 72], ['hall-exterior-2', 'P014', 1600, 70], ['hall-main', 'P012', 2200, 72], ['hall-gallery', 'P015', 1600, 70], ['hall-stupa', 'P016', 1600, 70],
  ['bust', 'P011', 2200, 74], ['head-dark', 'P017', 1400, 74], ['standing-flask', 'P048', 1400, 74], ['stucco-head', 'P049', 1400, 74], ['stucco-head-front', 'P050', 1200, 74],
  ['relief-parinirvana', 'P019', 1600, 72], ['relief-family', 'P020', 1600, 72], ['relief-tree', 'P021', 1600, 72],
  ['miracle-case', 'P045', 1600, 72], ['miracle-gold', 'P046', 1800, 76], ['miracle-red', 'P047', 1600, 74], ['miracle-arch', 'P053', 1800, 74], ['miracle-seated', 'P054', 1400, 72],
  ['asi-1911-title', 'P027', 1400, 70], ['asi-1909-title', 'P028', 1400, 70], ['asi-sahribahlol', 'P025', 1500, 72], ['asi-takhtibahi-plan', 'P029', 1800, 70], ['asi-shahji-plan', 'P030', 1800, 70], ['asi-sahribahlol-plan', 'P031', 1800, 70], ['asi-kafirkot', 'P026', 1400, 70],
  ['tb-ridge', 'P057', 2400, 72], ['tb-aerial', 'P058', 2200, 72], ['tb-chapels', 'P060', 2000, 72], ['jg-aerial', 'P059', 1800, 72], ['butkara-sky', 'P061', 2000, 72], ['gumbatuna', 'P033', 1800, 72],
  ['amluk-peaks', 'P087', 2200, 72], ['jahanabad', 'P090', 1600, 72], ['shapola', 'P092', 1600, 72], ['nimogram', 'P035', 1600, 72],
  ['asc-stupa', 'P071', 2000, 72], ['asc-courtyard', 'P072', 2000, 72], ['asc-stair', 'P074', 1600, 72], ['akd-scaffold', 'P073', 2000, 72], ['akd-drum', 'P086', 1600, 72], ['akd-dig', 'P097', 1600, 72],
  ['asc-chatra', 'P077', 1400, 74], ['asc-relief', 'P078', 1400, 74], ['asc-foliate', 'P080', 1400, 74], ['asc-scroll', 'P081', 1400, 74], ['akd-pigment', 'P083', 1100, 76], ['akd-stucco-head', 'P084', 1100, 76],
];
const EXPORT = 'D:/All copied data/KP Arch-DAT 2/Video Footage/export/';
// name, file, start s, duration s
// windows chosen from cut detection + frame grid (single continuous shots, no overlays); output is ping-pong looped
const VIDEOS = [
  ['v-takhtibahi', '01Takht-i-Bahi.mp4', 21.9, 2.1], ['v-jamalgarhi', 'Jamal garhi promo.mp4', 29.0, 1.6], ['v-butkara', 'Butkara promo.mp4', 12.0, 3.3],
  ['v-nimogram', 'nimogram promo.mp4', 15.6, 3.5], ['v-gumbatuna', 'Gumbatuna promo.mp4', 11.9, 3.4], ['v-abbasahib', 'Abbasahib cheena promo.mp4', 27.95, 2.4],
  ['v-jahanabad', 'Jahanabad promo.mp4', 22.0, 1.9], ['v-saidusharif', 'saidu sharif stupa promo.mp4', 19.35, 2.4],
  ['v-odigram', 'ordigram promo.mp4', 15.6, 3.5], ['v-ranigat', 'Rani Gat promo.mp4', 26.05, 2.4],
];

const mode = process.argv[2] || 'all';
const meta = fs.existsSync('docs/media-meta.json') ? JSON.parse(fs.readFileSync('docs/media-meta.json', 'utf8')) : {};
if (mode === 'all' || mode === 'photos') {
  for (const [name, id, w, q] of PHOTOS) {
    const src = P(id), dst = path.join(OUT, name + '.webp');
    const img = sharp(src, { failOn: 'none' }).rotate().resize({ width: w, withoutEnlargement: true });
    const info = await img.webp({ quality: q, effort: 5 }).toFile(dst);
    meta[name] = { w: info.width, h: info.height, kb: Math.round(info.size / 1024), src: src.replace(/^.*?(ALL IMAGES|Excavations|book scan|all-shao)/, '$1') };
    console.log(name, info.width + 'x' + info.height, meta[name].kb + 'KB');
  }
}
if (mode === 'all' || mode === 'videos') {
  for (const [name, file, ss, t] of VIDEOS) {
    const dst = path.join(OUT, name + '.mp4');
    // crop away the burned-in emblem (top-left), then ping-pong for a seamless loop
    execFileSync(FF + 'ffmpeg.exe', ['-v', 'error', '-y', '-ss', String(ss), '-i', EXPORT + file, '-t', String(t), '-an',
      '-filter_complex', 'crop=1760:990:160:90,scale=960:540,setpts=1.3*PTS,fps=25,format=yuv420p,split[a][b];[b]reverse[r];[a][r]concat=n=2:v=1:a=0',
      '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '27', '-movflags', '+faststart', dst]);
    // poster frame + 3-frame check strip
    execFileSync(FF + 'ffmpeg.exe', ['-v', 'error', '-y', '-i', dst, '-vf', 'select=eq(n\\,0)', '-frames:v', '1', '-q:v', '4', path.join(OUT, name + '.jpg')]);
    meta[name] = { kb: Math.round(fs.statSync(dst).size / 1024), src: file, ss, t };
    console.log(name, meta[name].kb + 'KB');
  }
}
if (mode === 'check') {
  // one sheet: first / middle / last frame of every clip
  const tiles = [];
  for (const [name, , , t] of VIDEOS) for (const at of [0.05, t / 2, t - 0.1]) {
    const tmp = path.join(process.env.TEMP, `chk-${name}-${at}.jpg`);
    execFileSync(FF + 'ffmpeg.exe', ['-v', 'error', '-y', '-ss', String(at), '-i', path.join(OUT, name + '.mp4'), '-frames:v', '1', '-vf', 'scale=320:180', tmp]);
    tiles.push(tmp);
  }
  const comp = tiles.map((f, i) => ({ input: f, left: (i % 3) * 324, top: Math.floor(i / 3) * 184 }));
  await sharp({ create: { width: 3 * 324, height: Math.ceil(tiles.length / 3) * 184, channels: 3, background: '#000' } }).composite(comp).jpeg({ quality: 78 }).toFile(process.argv[3] || 'clips-check.jpg');
}
fs.writeFileSync('docs/media-meta.json', JSON.stringify(meta, null, 1));
