// GET /api/details?c=<city>&lat=&lon=&n=<name>: website, opening hours and phone for a place, from Geoapify (OpenStreetMap).
// With b=1 (a place people book: classes, tours, tables), its website is opened safely (see check-link.js) to find the booking page.
// Only answers when the place found at that spot has the same name, so we never show another place's details. Cached a week (5 minutes when there are no hours yet, so hours added later by the admin audit appear soon).
const { CITIES } = require('./places.js');
const { placeKey } = require('../logic.js');

const dist = (a, b) => { const r = Math.PI / 180, h = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const words = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !/^(the|musee|museum|restaurant|cafe|park|garden|church|temple)$/.test(w));

function fromDetails(json, name) {
  const p = ((json && json.features) || []).map(f => f.properties || {}).find(x => x.name) || {};
  const want = words(name), have = new Set(words(p.name));
  if (!want.length || !want.some(w => have.has(w))) return {};
  const out = {};
  if (typeof p.website === 'string' && /^https:\/\/[^\s]{4,300}$/.test(p.website)) out.website = p.website;
  if (typeof p.opening_hours === 'string' && p.opening_hours.length <= 300) out.hours = p.opening_hours;
  const phone = p.contact && p.contact.phone;
  if (typeof phone === 'string' && /^[+\d ()-]{5,25}$/.test(phone)) out.phone = phone;
  return out;
}

// Details we looked up before live in our database (place_details_get / _put, 90 days), so Geoapify is asked once per place.
// Rows read back are checked the same way as fresh ones. Without the server key, the database is skipped.
const clean = d => { const o = {}; if (!d || typeof d !== 'object') return o;
  if (typeof d.website === 'string' && /^https:\/\/[^\s<>"']{4,300}$/.test(d.website)) o.website = d.website;
  if (typeof d.hours === 'string' && d.hours.length <= 300 && !/[<>]/.test(d.hours) && d.hours) o.hours = d.hours;
  if (typeof d.phone === 'string' && /^[+\d ()-]{5,25}$/.test(d.phone)) o.phone = d.phone;
  return o; };
async function dbGet(c, k) { if (!process.env.PLACES_KEY) return null; const S = require('./stripe.js'), rows = await S.rpc('place_details_get', { c, k }); return Array.isArray(rows) ? rows[0] || null : null; }
async function dbPut(c, k, d) { if (!process.env.PLACES_KEY) return; const S = require('./stripe.js'); await S.rpc('place_details_put', { k: S.serverKey(process.env), c, key: k, d }); }

const cacheFor = out => `public, s-maxage=${out.hours ? 604800 : 300}, stale-while-revalidate=${out.hours ? 86400 : 60}`;
async function handler(req, res, deps = {}) {
  const q = req.query || {}, id = String(q.c || ''), name = String(q.n || '').trim().slice(0, 80);
  const fail = (code, error) => { res.setHeader('Cache-Control', 'no-store'); return res.status(code).json({ error }); };
  if (req.method && req.method !== 'GET') return fail(405, 'GET only');
  const city = /^[a-z]{2,20}$/.test(id) && Object.prototype.hasOwnProperty.call(CITIES, id) ? CITIES[id] : null;
  if (!city) return fail(404, 'Unknown city');
  const lat = Math.round(Number(q.lat) * 1e4) / 1e4, lon = Math.round(Number(q.lon) * 1e4) / 1e4;
  if (!name || !isFinite(lat) || !isFinite(lon) || dist(city, [lat, lon]) > 60) return fail(400, 'Give a place name and a spot near the city');
  const key = placeKey(name).slice(0, 80);
  let row = null; try { row = key ? await (deps.cacheGet || dbGet)(id, key) : null; } catch (e) { row = null; }
  if (row && typeof row === 'object') {
    const out = clean(row); await bookingLink(out, q, name, deps);
    res.setHeader('Cache-Control', cacheFor(out));
    return res.status(200).json(out);
  }
  if (!process.env.GEOAPIFY_KEY) return fail(503, 'Details are off');
  try {
    const r = await fetch(`https://api.geoapify.com/v2/place-details?lat=${lat}&lon=${lon}&features=details&lang=en&apiKey=${encodeURIComponent(process.env.GEOAPIFY_KEY)}`, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error('Upstream ' + r.status);
    const out = fromDetails(await r.json(), name);
    res.setHeader('Cache-Control', cacheFor(out));
    if (key) { try { await (deps.cachePut || dbPut)(id, key, { ...out }); } catch (e) { console.error('Saving details:', e && e.message); } }
    await bookingLink(out, q, name, deps);
    return res.status(200).json(out);
  } catch (e) { console.error('Details:', e.message); return fail(502, 'Details lookup failed'); }
}

async function bookingLink(out, q, name, deps) {
  if (!out.website || q.b !== '1') return;
  try { const c = await (deps.check || require('./check-link.js').check)(out.website, name); if (c && c.ok && typeof c.book === 'string' && /^https:\/\//.test(c.book)) out.book = c.book; }
  catch (e) { console.error('Booking link:', e.message); }
}

module.exports = handler;
Object.assign(module.exports, { fromDetails });
