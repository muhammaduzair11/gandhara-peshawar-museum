// Frame grid for candidate clip windows: one row per film, frames every second.
import sharp from 'sharp';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const FF = 'C:/Users/ABC/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin/ffmpeg.exe';
const E = 'D:/All copied data/KP Arch-DAT 2/Video Footage/export/';
export const WINDOWS = [
  ['takhtibahi', '01Takht-i-Bahi.mp4', 19.0], ['jamalgarhi', 'Jamal garhi promo.mp4', 18.0], ['butkara', 'Butkara promo.mp4', 22.4],
  ['nimogram', 'nimogram promo.mp4', 16.1], ['gumbatuna', 'Gumbatuna promo.mp4', 22.4], ['abbasahib', 'Abbasahib cheena promo.mp4', 24.0],
  ['ranigat', 'Rani Gat promo.mp4', 17.0], ['jahanabad', 'Jahanabad promo.mp4', 18.2], ['azizdheri', '02Aziz dheri promo.mp4', 18.4],
  ['saidusharif', 'saidu sharif stupa promo.mp4', 15.8], ['hund', 'Hund promo.mp4', 18.2], ['odigram', 'ordigram promo.mp4', 16.1],
];
const out = process.argv[2];
const comp = [];
let row = 0;
for (const [name, file, t0] of WINDOWS) {
  for (let k = 0; k < 6; k++) {
    const tmp = path.join(process.env.TEMP, `cc-${name}-${k}.jpg`);
    execFileSync(FF, ['-v', 'error', '-y', '-ss', String(t0 + k), '-i', E + file, '-frames:v', '1', '-vf', 'scale=240:135', tmp]);
    comp.push({ input: tmp, left: 90 + k * 244, top: row * 139 });
  }
  comp.push({ input: Buffer.from(`<svg width="88" height="135"><text x="2" y="60" font-family="Arial" font-size="12" fill="#fff">${name}</text><text x="2" y="78" font-family="Arial" font-size="12" fill="#fc0">${t0}s</text></svg>`), left: 0, top: row * 139 });
  row++;
}
await sharp({ create: { width: 90 + 6 * 244, height: row * 139, channels: 3, background: '#000' } }).composite(comp).jpeg({ quality: 78 }).toFile(out);
