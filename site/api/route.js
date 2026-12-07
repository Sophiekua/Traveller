// GET /api/route?c=<city>&m=<walk|cycle|transit|car>&p=lat,lon|lat,lon|...: real travel time and distance for each leg.
// Walking, cycling and car use Mapbox Directions (Geoapify routing if Mapbox fails). Public transport uses Google Routes
// (real timetables, and which lines to take) while the month's free allowance lasts, then Geoapify (timetable transit,
// then its OpenStreetMap-based approximation): Mapbox has no transit. Cached at the edge for 30 days.
const { CITIES } = require('./places.js');
const S = require('./stripe.js');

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

// Google transit takes no stops in between, so each leg is its own call. The database grants all the legs or none
// (use_google_server, capped under Google's free monthly calls), so a trip is never half Google, half estimate.
const GOOGLE = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const GMASK = ['distanceMeters', 'duration', 'steps.transitDetails.stopCount', 'steps.transitDetails.transitLine.name',
  'steps.transitDetails.transitLine.nameShort', 'steps.transitDetails.transitLine.vehicle.type'].map(f => 'routes.legs.' + f).join(',');
// The next 10am in the city (time zone from its longitude), at least an hour away: a typical sightseeing departure,
// so a route first asked for at night isn't a night-bus route for the next 30 days.
function departAt(now, lon) {
  const off = Math.round(lon / 15) * 3600e3, local = new Date(now + off);
  let t = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 10) - off;
  if (t < now + 3600e3) t += 864e5;
  return new Date(t).toISOString();
}
const cleanVia = steps => (Array.isArray(steps) ? steps : []).map(s => s && s.transitDetails).filter(Boolean).slice(0, 4).map(d => {
  const l = d.transitLine || {}, type = String((l.vehicle && l.vehicle.type) || ''), n = d.stopCount;
  return { type: /^[A-Z_]{2,30}$/.test(type) ? type : 'TRANSIT', line: String(l.nameShort || l.name || '').replace(/[^\p{L}\p{N} .\-\/]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24),
    stops: Number.isInteger(n) && n >= 0 && n <= 200 ? n : 0 };
});
async function googleLeg(a, b, key, when) {
  const at = p => ({ location: { latLng: { latitude: p[0], longitude: p[1] } } });
  const r = await fetch(GOOGLE, { method: 'POST', signal: AbortSignal.timeout(7000),
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': GMASK },
    body: JSON.stringify({ origin: at(a), destination: at(b), travelMode: 'TRANSIT', departureTime: when }) });
  if (!r.ok) throw new Error('Upstream ' + r.status);
  const j = await r.json(), l = j && j.routes && j.routes[0] && j.routes[0].legs && j.routes[0].legs[0], secs = l && parseInt(l.duration, 10);
  if (!l || !(l.distanceMeters >= 0) || !(secs >= 0)) throw new Error('No transit route');
  return { km: Math.round(l.distanceMeters / 100) / 10, mins: Math.max(1, Math.round(secs / 60)), via: cleanVia(l.steps) };
}
async function google(pts, city, env) {
  const want = pts.length - 1, got = await S.rpc('use_google_server', { k: S.serverKey(env), sku: 'routes', want }, null);
  if (got !== want) return null;
  const when = departAt(Date.now(), city[1]);
  return Promise.all(pts.slice(1).map((b, i) => googleLeg(pts[i], b, env.GOOGLE_PLACES_KEY, when)));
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
  const env = process.env;
  const tries = m === 'transit' ? [['Google Maps', () => google(pts, city, env)], ['Geoapify', () => geoapify('transit', pts, process.env.GEOAPIFY_KEY)], ['Geoapify', () => geoapify('approximated_transit', pts, process.env.GEOAPIFY_KEY)]]
    : [['Mapbox', () => mapbox(m, pts, process.env.MAPBOX_TOKEN)], ['Geoapify', () => geoapify(GEO_MODE[m], pts, process.env.GEOAPIFY_KEY)]];
  for (const [source, run] of tries) {
    if ((source === 'Mapbox' && !env.MAPBOX_TOKEN) || (source === 'Geoapify' && !env.GEOAPIFY_KEY) || (source === 'Google Maps' && !(env.GOOGLE_PLACES_KEY && env.PLACES_KEY))) continue;
    try { const legs = await run(); if (legs) { res.setHeader('Cache-Control', 'public, s-maxage=2592000, stale-while-revalidate=86400'); return res.status(200).json({ legs, source }); } }
    catch (e) { console.error(`Route ${source} ${m}:`, e.message); }
  }
  return fail(502, 'No route found');
}

module.exports = handler;
Object.assign(module.exports, { parsePoints, departAt, cleanVia });
