// Assemble hosting/public from dist for a static host (Cloudflare Pages): the site without the claude.ai
// artifact page, plus robots.txt and a _headers file that keep it out of search engines.
// The password gate lives beside it in hosting/functions/_middleware.js.
// usage: node tools/build.mjs && node tools/host.mjs
import fs from 'node:fs';
import path from 'node:path';

const out = 'hosting/public';
if (!fs.existsSync('dist/index.html')) throw new Error('build first: node tools/build.mjs');
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync('dist', out, { recursive: true, filter: s => path.resolve(s) !== path.resolve('dist/artifact.html') });
fs.writeFileSync(path.join(out, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
fs.writeFileSync(path.join(out, '_headers'), '/*\n  X-Robots-Tag: noindex, nofollow\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: same-origin\n');
// a real 404 page: without one, Cloudflare Pages answers every unknown path with index.html, so a missing
// data file would load as HTML instead of failing cleanly
fs.writeFileSync(path.join(out, '404.html'), '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Not found</title><style>html{background:#0b0c0c;color:#e8e2d6;font:400 18px/1.5 Georgia,serif}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;text-align:center}a{color:#d8b25a}</style></head><body><p>This page is not here. <a href="/">Back to the story</a>.</p></body></html>\n');

let n = 0, bytes = 0, big = 0;
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { n++; const s = fs.statSync(p).size; bytes += s; big = Math.max(big, s); } } };
walk(out);
// Cloudflare Pages limits: 20,000 files, 25 MiB per file
if (big > 25 * 1048576) throw new Error('a file is over the 25 MiB limit of Cloudflare Pages');
console.log(`hosting/public: ${n} files, ${(bytes / 1048576).toFixed(1)} MB, largest ${(big / 1048576).toFixed(1)} MB`);
