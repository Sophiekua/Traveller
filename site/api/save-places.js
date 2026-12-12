// POST /api/save-places {rows: [{c: city id, p: [name, kind, lat, lon, note, [source, url] | null, cost | null], s: signature}]}
// Adds suggestions from a saved itinerary to the shared places database, so later trips need fewer API calls.
// Only places /api/places signed are accepted (see sign.js), so a browser can't add made-up places or links.
// The database function checks a key derived from PLACES_KEY and the traveller's own sign-in (for its daily limit).
const { CITIES } = require('./places.js');
const { placeKey } = require('../logic.js');
const { sigOk, dbKey } = require('./sign.js');
const SUPA = 'https://chlaswugctpwtstygsnz.supabase.co', ANON = 'sb_publishable_IdCQoMrlOFqgMznw8Ty4zw_l5W0ytaT';
const KINDS = ['food', 'sight', 'nature', 'activity', 'workshop', 'shopping', 'beauty'], MAX = 60;

// A signed tuple, as a row for public.save_signed_places. Null when anything about it is off.
function toRow(key, r) {
  if (!r || typeof r !== 'object' || typeof r.c !== 'string' || !Array.isArray(r.p) || r.p.length > 7) return null;
  const c = r.c, p = r.p;
  if (!/^[a-z]{2,20}$/.test(c) || !Object.prototype.hasOwnProperty.call(CITIES, c) || !sigOk(key, c, p, r.s)) return null;
  const [name, kind, lat, lon, note, source, cost] = p, name_key = placeKey(String(name || '')).slice(0, 80);
  if (typeof name !== 'string' || !name_key || !KINDS.includes(kind) || typeof lat !== 'number' || typeof lon !== 'number') return null;
  const url = Array.isArray(source) && typeof source[1] === 'string' && /^https:\/\/[^\s<>"']{1,290}$/.test(source[1]) ? source[1] : null;
  return { city_id: c, name: name.slice(0, 80), name_key, kind, lat, lon, url, cost: typeof cost === 'string' ? cost.slice(0, 30) : null, note: typeof note === 'string' ? note.slice(0, 120) : null };
}

// Activities and workshops just saved are checked for the workshops they run (never eating places). It's best effort and
// stops after 6 seconds, so a slow website can't hold up or break saving.
async function checkWorkshops(rows, run) {
  const by = {}; rows.filter(r => ['activity', 'workshop'].includes(r.kind)).slice(0, 5).forEach(r => { (by[r.city_id] = by[r.city_id] || []).push(r.name_key); });
  const work = Promise.all(Object.entries(by).map(([c, keys]) => Promise.resolve().then(() => run(c, keys)).catch(e => console.error('Workshops:', e && e.message))));
  await Promise.race([work, new Promise(ok => setTimeout(ok, 6000).unref())]);
}

async function handler(req, res, env = process.env, deps = {}) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'POST only' }); }
  const key = env.PLACES_KEY; if (!key) return res.status(503).json({ error: 'not_configured' });
  const auth = String((req.headers && req.headers.authorization) || '');
  if (!/^Bearer [A-Za-z0-9._-]{20,4000}$/.test(auth)) return res.status(401).json({ error: 'Sign in to save places' });
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || !Array.isArray(b.rows)) return res.status(400).json({ error: 'Send a list of places' });
  const seen = new Set(), rows = [];
  for (const r of b.rows.slice(0, MAX * 2)) {
    const row = toRow(key, r); if (!row || seen.has(row.city_id + '|' + row.name_key)) continue;
    seen.add(row.city_id + '|' + row.name_key); rows.push(row); if (rows.length >= MAX) break;
  }
  if (!rows.length) return res.status(200).json({ saved: 0 });
  try {
    const r = await fetch(SUPA + '/rest/v1/rpc/save_signed_places', { method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { apikey: ANON, Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ rows, k: dbKey(key) }) });
    if (r.status === 401 || r.status === 403) return res.status(401).json({ error: 'Sign in to save places' });
    if (!r.ok) { console.error('save_signed_places:', r.status); return res.status(502).json({ error: 'Couldn’t save places' }); }
    const saved = Number(await r.json()) || 0;
    if (saved) await checkWorkshops(rows, deps.workshops || require('./workshops.js').run);
    return res.status(200).json({ saved });
  } catch (e) { console.error('save-places:', e && e.message); return res.status(502).json({ error: 'Couldn’t save places' }); }
}

module.exports = (req, res) => handler(req, res);
Object.assign(module.exports, { handler, toRow });
