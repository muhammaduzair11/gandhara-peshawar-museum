// Build dist/: bundle JS and CSS (fonts copied beside), copy media and data, write a full page and an artifact body.
import * as esbuild from 'esbuild';
import fs from 'node:fs';

const dev = process.argv.includes('--dev');
const keep = new Set(['media', 'data']);
if (fs.existsSync('dist')) for (const f of fs.readdirSync('dist')) if (!keep.has(f)) fs.rmSync('dist/' + f, { recursive: true, force: true });
fs.mkdirSync('dist', { recursive: true });

await esbuild.build({
  entryPoints: { app: 'src/main.js' }, bundle: true, minify: !dev, sourcemap: dev, format: 'iife',
  target: ['es2020', 'chrome100', 'safari15', 'firefox100'], outdir: 'dist', legalComments: 'none', logLevel: 'warning',
});
// keep only woff2 sources: every browser that runs WebGL2 reads woff2
const woff2Only = { name: 'woff2-only', setup(b) {
  b.onLoad({ filter: /@fontsource.*\.css$/ }, a => ({ contents: fs.readFileSync(a.path, 'utf8').replace(/,\s*url\([^)]*\.woff\)\s*format\(['"]woff['"]\)/g, ''), loader: 'css', resolveDir: a.path.replace(/[\\/][^\\/]*$/, '') }));
} };
await esbuild.build({
  entryPoints: { app: 'src/style.css' }, bundle: true, minify: !dev, outdir: 'dist', loader: { '.woff2': 'file', '.woff': 'file' },
  assetNames: 'fonts/[name]-[hash]', logLevel: 'warning', plugins: [woff2Only],
});
const page = fs.readFileSync('index.html', 'utf8');
// ship only the media and scans the page uses: by path in the HTML/CSS, or by quoted key in the scripts
const used = page + fs.readdirSync('src').filter(f => /\.(js|css)$/.test(f)).map(f => fs.readFileSync('src/' + f, 'utf8')).join('\n');
const shipped = rel => {
  if (rel.startsWith('data/pts/')) { const id = rel.slice(9).replace(/-\d+\.js$/, ''); return used.includes(`'${id}'`) || used.includes(`"${id}"`); }
  if (!rel.startsWith('media/')) return true;
  const key = rel.slice(6).replace(/\.\w+$/, '');
  return used.includes(rel) || used.includes(`'${key}'`) || used.includes(`"${key}"`);
};
// media and data: copy only what changed, and drop spares left from earlier builds
const copy = rel => {
  for (const e of fs.readdirSync('public/' + rel, { withFileTypes: true })) {
    const r = rel + '/' + e.name, s = 'public/' + r, d = 'dist/' + r;
    if (e.isDirectory()) { fs.mkdirSync(d, { recursive: true }); copy(r); continue; }
    if (r.includes('/pts/') && r.endsWith('.json')) continue;
    if (!shipped(r)) { fs.rmSync(d, { force: true }); continue; }
    if (fs.existsSync(d) && fs.statSync(d).size === fs.statSync(s).size && fs.statSync(d).mtimeMs >= fs.statSync(s).mtimeMs) continue;
    fs.copyFileSync(s, d);
  }
};
for (const dir of ['media', 'data']) { fs.mkdirSync('dist/' + dir, { recursive: true }); copy(dir); }

fs.writeFileSync('dist/index.html', page);
// the artifact host wraps the page in its own document: keep only head extras and body content
const head = page.match(/<head>([\s\S]*?)<\/head>/)[1].replace(/<meta charset[^>]*>\s*/, '').replace(/<meta name="viewport"[^>]*>\s*/, '');
const body = page.match(/<body[^>]*>([\s\S]*?)<\/body>/)[1];
fs.writeFileSync('dist/artifact.html', head.trim() + '\n<script>document.body.classList.add("pre")</script>\n' + body.trim() + '\n');

let n = 0, bytes = 0;
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = d + '/' + e.name; if (e.isDirectory()) walk(p); else { n++; bytes += fs.statSync(p).size; } } };
walk('dist');
console.log(`dist: ${n} files, ${(bytes / 1048576).toFixed(1)} MB; app.js ${(fs.statSync('dist/app.js').size / 1024).toFixed(0)} KB, app.css ${(fs.statSync('dist/app.css').size / 1024).toFixed(0)} KB`);
