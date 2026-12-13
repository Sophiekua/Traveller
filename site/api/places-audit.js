// POST /api/plus?do=audit with {"n":5,"dry":"1"} (routed from plus.js, which keeps us within Vercel Hobby's 12 functions): admin-only, one-off. Looks up places that have no opening hours on Google
// (Places API, Text Search), then saves the hours and a corrected spot through the server-only database functions in
// 20261213100000_places_audit.sql (each row is backed up first). dry=1 shows what it would save and saves nothing.
// GOOGLE_PLACES_KEY and PLACES_KEY stay in the server's environment. Calls count against the monthly Google cap.
const S = require('./stripe.js');
const URL = 'https://places.googleapis.com/v1/places:searchText';
const MASK = 'places.id,places.displayName,places.location,places.regularOpeningHours.periods,places.businessStatus';
const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'], ORDER = [1, 2, 3, 4, 5, 6, 0];
const t2 = n => String(n).padStart(2, '0'), hm = t => `${t2(t.hour)}:${t2(t.minute || 0)}`;

const dist = (a, b) => { const r = Math.PI / 180, h = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(h)); };
const words = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !/^(the|and|cafe|restaurant)$/.test(w));

// Google's opening periods as an OpenStreetMap-style line ("Mo-Fr 09:00-18:00; Sa 10:00-16:00"), which the app already reads.
function hoursOf(periods) {
  if (!Array.isArray(periods) || !periods.length) return null;
  if (periods.length === 1 && periods[0].open && !periods[0].close) return '24/7';
  const by = {};
  for (const p of periods) { if (!p || !p.open || !p.close || !(p.open.day >= 0 && p.open.day <= 6)) return null; (by[p.open.day] = by[p.open.day] || []).push(`${hm(p.open)}-${hm(p.close)}`); }
  const key = d => (by[d] || []).sort().join(','), groups = [];
  for (const d of ORDER) { if (!by[d]) continue; const g = groups.find(x => x.k === key(d)); if (g) g.d.push(d); else groups.push({ k: key(d), d: [d] }); }
  const name = ds => { const i = ds.map(d => ORDER.indexOf(d)).sort((a, b) => a - b), out = []; let s = 0;
    for (let n = 1; n <= i.length; n++) if (n === i.length || i[n] !== i[n - 1] + 1) { out.push(n - s > 2 ? `${DAYS[ORDER[i[s]]]}-${DAYS[ORDER[i[n - 1]]]}` : i.slice(s, n).map(x => DAYS[ORDER[x]]).join(',')); s = n; }
    return out.join(','); };
  const line = groups.map(g => `${name(g.d)} ${g.k}`).join('; ');
  return line.length <= 300 && !/[<>]/.test(line) ? line : null;
}

// The first Google result with the same name that is within 1.5 km of where we have the place. Anything else is another place.
function pick(results, place) {
  const want = words(place.name);
  return (results || []).find(g => { const have = new Set(words(g.displayName && g.displayName.text)), l = g.location;
    return want.length && want.some(w => have.has(w)) && l && dist([place.lat, place.lon], [l.latitude, l.longitude]) <= 1500; }) || null;
}

function proposal(g, place) {
  const l = g.location, closed = g.businessStatus === 'CLOSED_PERMANENTLY';
  return { gid: String(g.id || '').slice(0, 200), name: place.name, closed, hours: closed ? null : hoursOf(g.regularOpeningHours && g.regularOpeningHours.periods),
    lat: l.latitude, lon: l.longitude, moved: Math.round(dist([place.lat, place.lon], [l.latitude, l.longitude])) };
}

async function search(place, key) {
  const r = await fetch(URL, { method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': MASK },
    body: JSON.stringify({ textQuery: place.name, maxResultCount: 3, locationBias: { circle: { center: { latitude: place.lat, longitude: place.lon }, radius: 1500 } } }) });
  if (!r.ok) throw new Error('Upstream ' + r.status);
  return ((await r.json()) || {}).places || [];
}

async function handler(req, res, deps = {}) {
  const rpc = deps.rpc || S.rpc, q = req.query || req.body || {}, env = process.env;
  const fail = (code, error) => { res.setHeader('Cache-Control', 'no-store'); return res.status(code).json({ error }); };
  if (req.method !== 'POST') return fail(405, 'POST only');
  const auth = S.bearer(req); if (!auth) return fail(401, 'Sign in as an admin');
  if (!env.GOOGLE_PLACES_KEY || !env.PLACES_KEY) return fail(503, 'Google lookups are off');
  try { await rpc('admin_places', { q: '~' }, auth); } catch (e) { return fail(e && e.status === 401 ? 403 : 502, 'Admins only'); }
  const n = Math.max(1, Math.min(20, parseInt(q.n, 10) || 5)), dry = String(q.dry) === '1', k = S.serverKey(env);
  let rows; try { rows = await rpc('places_audit_next', { k, n }); } catch (e) { return fail(502, 'Could not read places'); }
  if (!Array.isArray(rows) || !rows.length) { res.setHeader('Cache-Control', 'no-store'); return res.status(200).json({ dry, results: [], done: true }); }
  const got = await rpc('use_google_server', { k, sku: 'places', want: rows.length }, null).catch(() => 0);
  if (got !== rows.length) return fail(429, 'Google monthly cap reached');
  const results = [];
  for (const place of rows) {
    try {
      const g = pick(await search(place, env.GOOGLE_PLACES_KEY), place);
      if (!g) { // checked, nothing to save: marking it (an empty backup row, no changes) keeps the next batch from picking it again
        if (!dry) await rpc('places_audit_apply', { k, p: place.id, h: null, la: null, lo: null, gid: '' }, null);
        results.push({ id: place.id, name: place.name, found: false }); continue; }
      const o = proposal(g, place);
      if (!dry) await rpc('places_audit_apply', { k, p: place.id, h: o.hours, la: o.lat, lo: o.lon, gid: o.gid }, null);
      results.push({ id: place.id, found: true, ...o });
    } catch (e) { console.error('places-audit', place.id, e.message); results.push({ id: place.id, name: place.name, found: false, error: true }); }
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ dry, results });
}
module.exports = handler;
Object.assign(module.exports, { hoursOf, pick, proposal });
