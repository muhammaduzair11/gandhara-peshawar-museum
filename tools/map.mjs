// Build the Crossroads map data: land/coast bit-masks + projected places, rivers and routes.
// Output: public/data/map.js  -> window.__MAP = { w, h, land, coast, places, rivers, routes, labels }
import fs from 'node:fs';
import sharp from 'sharp';
import { geoConicEqualArea, geoPath, geoInterpolate } from 'd3-geo';
import { feature } from 'topojson-client';

const W = 1400;
const land50 = JSON.parse(fs.readFileSync('node_modules/world-atlas/land-50m.json', 'utf8'));
const land = feature(land50, land50.objects.land);
// the frame to fit, as points along its parallels and meridians (a polygon here would be read by winding, and its edges as great circles)
const frame = [];
for (let lon = 18; lon <= 112; lon += 1) frame.push([lon, 4], [lon, 50]);
for (let lat = 4; lat <= 50; lat += 1) frame.push([18, lat], [112, lat]);
const extent = { type: 'Feature', geometry: { type: 'MultiPoint', coordinates: frame } };
const proj = geoConicEqualArea().parallels([22, 44]).rotate([-68, 0]).fitWidth(W, extent);
const b = geoPath(proj).bounds(extent);
proj.translate([proj.translate()[0] - b[0][0], proj.translate()[1] - b[0][1]]);
const H = Math.round(b[1][1] - b[0][1]);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#000"/><path d="${geoPath(proj)(land)}" fill="#fff"/></svg>`;
const raw = await sharp(Buffer.from(svg)).greyscale().raw().toBuffer();
const isLand = i => raw[i] > 127;
const bits = n => new Uint8Array(Math.ceil(n / 8));
const L = bits(W * H), C = bits(W * H);
let nl = 0, nc = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x; if (!isLand(i)) continue;
  L[i >> 3] |= 1 << (i & 7); nl++;
  let coast = false;
  for (let dy = -2; dy <= 2 && !coast; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && !isLand(yy * W + xx)) { coast = true; break; } }
  if (coast) { C[i >> 3] |= 1 << (i & 7); nc++; }
}
const P = (lon, lat) => proj([lon, lat]).map(v => +v.toFixed(1));
const line = pts => { const out = []; for (let i = 0; i < pts.length - 1; i++) { const f = geoInterpolate(pts[i], pts[i + 1]); for (let t = 0; t < 1; t += 0.1) out.push(P(...f(t))); } out.push(P(...pts[pts.length - 1])); return out; };

// lon, lat (rounded; schematic only)
const PL = {
  purushapura: [71.58, 34.01], pushkalavati: [71.73, 34.17], takhtibahi: [71.95, 34.29], shahbazgarhi: [72.16, 34.24], hund: [72.43, 34.01],
  taxila: [72.82, 33.75], mansehra: [73.2, 34.33], swat: [72.36, 34.77], bactra: [66.9, 36.76], kapisa: [69.28, 34.97], bamiyan: [67.83, 34.82],
  mathura: [77.67, 27.49], pataliputra: [85.14, 25.61], persepolis: [52.89, 29.93], behistun: [47.44, 34.39], babylon: [44.42, 32.54], pella: [22.52, 40.76],
  samarkand: [66.96, 39.65], kashgar: [75.99, 39.47], khotan: [79.93, 37.11], dunhuang: [94.66, 40.14], changan: [108.94, 34.34], turfan: [89.18, 42.95],
  kucha: [82.96, 41.72], tashkurgan: [75.23, 37.77], termez: [67.28, 37.22], kabul: [69.17, 34.53], herat: [62.2, 34.35], kandahar: [65.7, 31.6], issus: [36.2, 36.8], granicus: [27.3, 40.3], tokmak: [75.29, 42.84],
};
const places = [
  ['purushapura', 'Purushapura', 'Peshawar', 1], ['pushkalavati', 'Pushkalavati', 'Charsadda', 2], ['takhtibahi', 'Takht-i-Bahi', '', 2], ['shahbazgarhi', 'Shahbazgarhi', '', 3],
  ['hund', 'Hund', '', 3], ['taxila', 'Taxila', '', 2], ['mansehra', 'Mansehra', '', 3], ['swat', 'Swat', '', 2], ['bactra', 'Bactra', 'Balkh', 2], ['kapisa', 'Kapisa', 'Begram', 3],
  ['bamiyan', 'Bamiyan', '', 3], ['mathura', 'Mathura', '', 2], ['pataliputra', 'Pataliputra', 'Patna', 2], ['persepolis', 'Persepolis', '', 2], ['behistun', 'Behistun', '', 3],
  ['babylon', 'Babylon', '', 2], ['pella', 'Pella', '', 2], ['samarkand', 'Samarkand', '', 3], ['kashgar', 'Kashgar', '', 3], ['khotan', 'Khotan', '', 3], ['dunhuang', 'Dunhuang', '', 2], ["changan", "Chang'an", "Xi'an", 1],
].map(([k, name, modern, rank]) => ({ k, name, modern, rank, x: P(...PL[k])[0], y: P(...PL[k])[1] }));
const R = (...keys) => keys.map(k => PL[k]);
const routes = [
  { k: 'persia', when: 'c. 518 BCE', pts: line(R('behistun', 'persepolis', 'kandahar', 'kabul', 'pushkalavati')) },
  { k: 'alexander', when: '327–326 BCE', pts: line(R('pella', 'granicus', 'issus', 'babylon', 'persepolis', 'herat', 'bactra', 'kapisa', 'pushkalavati', 'hund', 'taxila')) },
  { k: 'ashoka', when: 'mid-3rd c. BCE', pts: line(R('pataliputra', 'mathura', 'taxila', 'hund', 'shahbazgarhi')) },
  { k: 'kushan', when: 'c. 127 CE', pts: line(R('bactra', 'kapisa', 'purushapura', 'taxila', 'mathura')) },
  { k: 'faxian', when: 'c. 400 CE', pts: line(R('changan', 'dunhuang', 'khotan', 'tashkurgan', 'swat', 'purushapura')) },
  { k: 'xuanzang', when: 'c. 630 CE', pts: line(R('changan', 'dunhuang', 'turfan', 'kucha', 'tokmak', 'samarkand', 'termez', 'bactra', 'bamiyan', 'kapisa', 'purushapura')) },
];
// rivers: schematic polylines through known points
const rivers = [
  { k: 'Indus', pts: line([[81.3, 31.1], [79.9, 32.5], [77.58, 34.15], [75.6, 35.3], [74.6, 35.7], [73.3, 35.5], [72.9, 34.9], [72.7, 34.1], [72.25, 33.9], [71.55, 32.95], [70.9, 31.8], [70.6, 30.0], [69.6, 28.6], [68.85, 27.7], [68.35, 25.4], [67.5, 24.0]]) },
  { k: 'Kabul', pts: line([[69.17, 34.53], [70.45, 34.42], [71.1, 34.25], [71.36, 34.17], [71.98, 34.0], [72.25, 33.9]]) },
  { k: 'Oxus', pts: line([[73.0, 37.0], [71.5, 37.9], [70.2, 37.6], [68.5, 37.1], [67.28, 37.22], [65.2, 38.2], [62.0, 40.2], [60.5, 41.8], [59.5, 43.5]]) },
  { k: 'Ganga', pts: line([[78.3, 30.0], [78.4, 28.2], [80.8, 26.4], [81.8, 25.4], [83.8, 25.4], [85.14, 25.61], [87.0, 25.3], [87.9, 24.8], [88.6, 23.0], [88.4, 21.8]]) },
];
const labels = [
  ['HINDU KUSH', 70.6, 35.9], ['KARAKORAM', 76.2, 35.4], ['PAMIR', 73.6, 38.4], ['HIMALAYA', 82.5, 29.6], ['TAKLAMAKAN', 83.0, 39.0], ['IRANIAN PLATEAU', 56.5, 32.5], ['ARABIAN SEA', 63.0, 18.5], ['BAY OF BENGAL', 89.0, 16.5],
].map(([t, lon, lat]) => ({ t, x: P(lon, lat)[0], y: P(lon, lat)[1] }));
const b64 = u => Buffer.from(u).toString('base64');
const data = { w: W, h: H, land: b64(L), nl, places, routes, rivers, labels, gandhara: P(72.0, 34.2) };
fs.mkdirSync('public/data', { recursive: true });
fs.writeFileSync('public/data/map.js', 'window.__MAP=' + JSON.stringify(data) + ';');
await sharp(raw, { raw: { width: W, height: H, channels: 1 } }).png().toFile(process.argv[2] || 'map-preview.png');
console.log('map', W, H, 'land px', nl, 'coast px', nc, 'bytes', fs.statSync('public/data/map.js').size);
