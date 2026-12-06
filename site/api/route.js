// GET /api/route?c=<city>&m=<walk|cycle|transit|car>&p=lat,lon|lat,lon|...: real travel time and distance for each leg.
// Walking, cycling and car use Mapbox Directions (Geoapify routing if Mapbox fails). Public transport uses Geoapify
// (timetable transit, then its OpenStreetMap-based approximation): Mapbox has no transit. Cached at the edge for 30 days.
const { CITIES } = require('./places.js');

const MAPBOX = { walk: 'walking', cycle: 'cycling', car: 'driving' };
const GEO_MODE = { walk: 'walk', cycle: 'bicycle', car: 'drive' };
const dist = (a, b) => { const r = Math.PI / 180, h = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };

function parsePoints(p, city) {
  const parts = String(p || '').split('|');
  if (parts.length < 2 || parts.length > 12) return null;
  const pts = parts.map(s => { const m = /^(-?\d{1,2}(?:\.\d{1,6})?),(-?\d{1,3}(?:\.\d{1,6})?)$/.exec(s.trim()); return m ? [+m[1], +m[2]] : null; });
  return pts.every(x => x && dist(city, x) <= 60) ? pts : null;
}

const legsOut = (legs, n, metres, secs) => Array.isArray(legs) && legs.length === n - 1
  ? legs.map(l => ({ km: Math.round(l[metres] / 100) / 10, mins: Math.max(1, Math.round(l[secs] / 60)) })) : null;

async function getJSON(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(7000) });
  if (!r.ok) throw new Error('Upstream ' + r.status);
  return r.json();
}

async function mapbox(mode, pts, token) {
  const j = await getJSON(`https://api.mapbox.com/directions/v5/mapbox/${MAPBOX[mode]}/${pts.map(([la, lo]) => `${lo},${la}`).join(';')}?overview=false&steps=false&access_token=${encodeURIComponent(token)}`);
  return legsOut(j && j.routes && j.routes[0] && j.routes[0].legs, pts.length, 'distance', 'duration');
}
async function geoapify(mode, pts, key) {
  const j = await getJSON(`https://api.geoapify.com/v1/routing?waypoints=${pts.map(p => p.join(',')).join('|')}&mode=${mode}&apiKey=${encodeURIComponent(key)}`);
  return legsOut(j && j.features && j.features[0] && j.features[0].properties && j.features[0].properties.legs, pts.length, 'distance', 'time');
}

async function handler(req, res) {
  const q = req.query || {}, id = String(q.c || ''), m = String(q.m || '');
  const fail = (code, error) => { res.setHeader('Cache-Control', 'no-store'); return res.status(code).json({ error }); };
  if (req.method && req.method !== 'GET') return fail(405, 'GET only');
  const city = /^[a-z]{2,20}$/.test(id) && Object.prototype.hasOwnProperty.call(CITIES, id) ? CITIES[id] : null;
  if (!city) return fail(404, 'Unknown city');
  if (!['walk', 'cycle', 'transit', 'car'].includes(m)) return fail(400, 'Mode must be walk, cycle, transit or car');
  const pts = parsePoints(q.p, city);
  if (!pts) return fail(400, 'Give 2 to 12 points within 60 km of the city');
  const tries = m === 'transit' ? [['Geoapify', () => geoapify('transit', pts, process.env.GEOAPIFY_KEY)], ['Geoapify', () => geoapify('approximated_transit', pts, process.env.GEOAPIFY_KEY)]]
    : [['Mapbox', () => mapbox(m, pts, process.env.MAPBOX_TOKEN)], ['Geoapify', () => geoapify(GEO_MODE[m], pts, process.env.GEOAPIFY_KEY)]];
  for (const [source, run] of tries) {
    if ((source === 'Mapbox' && !process.env.MAPBOX_TOKEN) || (source === 'Geoapify' && !process.env.GEOAPIFY_KEY)) continue;
    try { const legs = await run(); if (legs) { res.setHeader('Cache-Control', 'public, s-maxage=2592000, stale-while-revalidate=86400'); return res.status(200).json({ legs, source }); } }
    catch (e) { console.error(`Route ${source} ${m}:`, e.message); }
  }
  return fail(502, 'No route found');
}

module.exports = handler;
Object.assign(module.exports, { parsePoints });
