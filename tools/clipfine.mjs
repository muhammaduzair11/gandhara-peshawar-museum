// Half-second frame rows for doubtful clip windows (source films).
import sharp from 'sharp';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const FF = 'C:/Users/ABC/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin/ffmpeg.exe';
const E = 'D:/All copied data/KP Arch-DAT 2/Video Footage/export/';
const W = [['takhtibahi', '01Takht-i-Bahi.mp4', 21.8], ['jamalgarhi', 'Jamal garhi promo.mp4', 27.6], ['ranigat', 'Rani Gat promo.mp4', 26.0],
  ['azizdheri', '02Aziz dheri promo.mp4', 21.8], ['abbasahib', 'Abbasahib cheena promo.mp4', 25.4], ['jahanabad', 'Jahanabad promo.mp4', 20.5]];
const comp = []; let row = 0;
for (const [name, file, t0] of W) {
  for (let k = 0; k < 10; k++) {
    const tmp = path.join(process.env.TEMP, `cf-${name}-${k}.jpg`);
    execFileSync(FF, ['-v', 'error', '-y', '-ss', String(t0 + k * 0.5), '-i', E + file, '-frames:v', '1', '-vf', 'scale=150:84', tmp]);
    comp.push({ input: tmp, left: 80 + k * 152, top: row * 88 });
  }
  comp.push({ input: Buffer.from(`<svg width="78" height="84"><text x="2" y="40" font-family="Arial" font-size="11" fill="#fff">${name}</text><text x="2" y="56" font-family="Arial" font-size="11" fill="#fc0">${t0}+.5</text></svg>`), left: 0, top: row * 88 });
  row++;
}
await sharp({ create: { width: 80 + 10 * 152, height: row * 88, channels: 3, background: '#000' } }).composite(comp).jpeg({ quality: 80 }).toFile(process.argv[2]);
