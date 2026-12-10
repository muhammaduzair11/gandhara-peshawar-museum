// Cloudflare Pages middleware: one shared password in front of the whole site (HTTP Basic Auth), and
// "noindex" on every response so search engines leave it alone.
// The password is the SITE_PASSWORD secret, set in the Cloudflare dashboard (project > Settings >
// Variables and Secrets) or with:  npx wrangler pages secret put SITE_PASSWORD --project-name <name>
// Any user name is accepted; only the password is checked.

const REALM = 'Gandhara prototype';
const NOINDEX = 'noindex, nofollow';

// constant-time comparison, so the answer time does not leak how much of the password was right
function same(a, b) {
  const enc = new TextEncoder(), x = enc.encode(a), y = enc.encode(b);
  if (x.byteLength !== y.byteLength) { crypto.subtle.timingSafeEqual(x, x); return false; }
  return crypto.subtle.timingSafeEqual(x, y);
}

function passwordFrom(request) {
  const [scheme, data] = (request.headers.get('Authorization') || '').split(' ');
  if (!scheme || scheme.toLowerCase() !== 'basic' || !data) return '';
  try {
    // decode as UTF-8, so passwords with non-ASCII characters work too
    const raw = new TextDecoder().decode(Uint8Array.from(atob(data), c => c.charCodeAt(0)));
    return raw.slice(raw.indexOf(':') + 1);
  } catch { return ''; }
}

// Byte ranges: Safari will not play an MP4 unless Range requests get a 206 answer. If the host already
// answers with 206 this does nothing; otherwise it cuts the requested bytes from the full file (the films
// are small, under 2 MB each).
async function ranged(request, res) {
  const range = request.headers.get('Range');
  if (!range || request.method !== 'GET' || res.status !== 200 || !/^(video|audio)\//.test(res.headers.get('Content-Type') || '')) return res;
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!m || (m[1] === '' && m[2] === '')) return res;
  const body = await res.arrayBuffer(), size = body.byteLength;
  let start, end;
  if (m[1] === '') { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
  const h = new Headers(res.headers);
  h.delete('Content-Encoding');
  if (start >= size || start > end) {
    h.set('Content-Range', `bytes */${size}`); h.delete('Content-Length');
    return new Response(null, { status: 416, headers: h });
  }
  h.set('Content-Range', `bytes ${start}-${end}/${size}`);
  h.set('Content-Length', String(end - start + 1));
  h.set('Accept-Ranges', 'bytes');
  return new Response(body.slice(start, end + 1), { status: 206, headers: h });
}

export async function onRequest({ request, env, next }) {
  const pass = env.SITE_PASSWORD;
  // no password set yet: stay closed rather than open
  if (!pass) {
    return new Response('This site is not open yet.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': NOINDEX } });
  }
  const given = passwordFrom(request);
  if (!given || !same(given, pass)) {
    return new Response('A password is needed to see this prototype.', { status: 401, headers: {
      'WWW-Authenticate': `Basic realm="${REALM}", charset="UTF-8"`,
      'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': NOINDEX,
    } });
  }
  const res = await ranged(request, await next());
  const out = new Response(res.body, res);
  out.headers.set('X-Robots-Tag', NOINDEX);
  if (/^(video|audio)\//.test(out.headers.get('Content-Type') || '')) out.headers.set('Accept-Ranges', 'bytes');
  // the pages were behind a password: shared caches must not keep them
  const fonts = new URL(request.url).pathname.startsWith('/fonts/');
  out.headers.set('Cache-Control', fonts ? 'private, max-age=31536000, immutable' : 'private, max-age=0, must-revalidate');
  return out;
}
