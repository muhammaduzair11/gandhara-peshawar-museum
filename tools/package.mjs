// Offline package: release/Gandhara-Peshawar-Museum/{site/, Open Gandhara.bat, serve.ps1, README.txt} and a zip of it.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const name = 'Gandhara-Peshawar-Museum', out = path.join('release', name);
fs.rmSync('release', { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'site'), { recursive: true });
fs.cpSync('dist', path.join(out, 'site'), { recursive: true, filter: s => !s.endsWith('artifact.html') });
for (const f of ['Open Gandhara.bat', 'serve.ps1', 'README.txt']) {
  // Windows tools expect CRLF line endings
  fs.writeFileSync(path.join(out, f), fs.readFileSync(path.join('tools/offline', f), 'utf8').replace(/\r?\n/g, '\r\n'));
}
const zip = path.resolve('release', name + '.zip');
// standard '/' entry names: Windows PowerShell's Compress-Archive, and ZipFile under its old-.NET defaults, write '\',
// which a Mac unpacks into odd file names
execFileSync('powershell', ['-NoProfile', '-Command', `[AppContext]::SetSwitch('Switch.System.IO.Compression.ZipFile.UseBackslash', $false); Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory('${path.resolve(out)}', '${zip}', [IO.Compression.CompressionLevel]::Optimal, $true)`], { stdio: 'inherit' });
console.log('package', zip, (fs.statSync(zip).size / 1048576).toFixed(1) + ' MB');
