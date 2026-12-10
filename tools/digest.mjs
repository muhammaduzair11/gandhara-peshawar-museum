// Condense a fact-research workflow journal into a compact digest (claim | conf | verdict).
// usage: node tools/digest.mjs <journal.jsonl> <out.json> <out.txt>
import fs from 'node:fs';
const [inFile, outJson, outTxt] = process.argv.slice(2);
const label = {}, res = {};
for (const line of fs.readFileSync(inFile, 'utf8').split(/\r?\n/)) {
  if (!line.trim()) continue;
  const e = JSON.parse(line);
  if (e.type === 'started') label[e.key] = e.label;
  if (e.type === 'result') res[e.key] = e.result;
}
const byLabel = {};
for (const k in res) byLabel[label[k]] = res[k];
const topics = Object.keys(byLabel).filter(l => l.startsWith('research:')).map(l => ({ ...byLabel[l], key: l.slice(9), verification: byLabel['verify:' + l.slice(9)] }));
fs.writeFileSync(outJson, JSON.stringify(topics, null, 1));
const norm = s => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const words = s => new Set(norm(s).split(' ').filter(w => w.length > 3));
const sim = (a, b) => { const A = words(a), B = words(b); let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.max(1, Math.min(A.size, B.size)); };
let out = '';
for (const t of topics) {
  out += `\n######## ${t.key.toUpperCase()}\n`;
  const checks = t.verification?.checks || [];
  const used = new Set();
  for (const f of t.facts) {
    let best = -1, bs = 0.45;
    checks.forEach((c, i) => { const s = sim(f.claim, c.claim); if (s > bs) { bs = s; best = i; } });
    const c = best >= 0 ? checks[best] : null; if (c) used.add(best);
    const v = c ? c.verdict.toUpperCase() : (f.confidence === 'low' ? 'LOW' : 'UNCHECKED');
    out += `- [${f.confidence[0]}|${v}] ${f.claim}`;
    if (c && c.verdict !== 'confirmed') out += `\n    => ${c.corrected_claim || ''} ${c.source ? '(' + c.source.slice(0, 160) + ')' : ''}`;
    if (f.note) out += `\n    note: ${f.note.slice(0, 350)}`;
    out += '\n';
  }
  if (t.quotes?.length) out += 'QUOTES:\n' + t.quotes.map(q => `  "${q.text}" — ${q.source} ${q.public_domain ? '(PD)' : ''}`).join('\n') + '\n';
  if (t.misconceptions?.length) out += 'MISCONCEPTIONS:\n' + t.misconceptions.map(m => '  * ' + m).join('\n') + '\n';
  const extra = checks.filter((k, i) => !used.has(i) && k.verdict !== 'confirmed');
  if (extra.length) out += 'OTHER VERIFIER NOTES:\n' + extra.map(k => `  * [${k.verdict}] ${k.claim} => ${k.corrected_claim || ''}`).join('\n') + '\n';
}
fs.writeFileSync(outTxt, out);
console.log('topics', topics.length, 'chars', out.length);
