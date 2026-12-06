// GET /api/stay?c=<city>&q=<address or area>: find where someone is staying (Geoapify geocoding). Not cached: addresses are private.
// GET /api/stay?c=<city>&lat=&lon=: popular hotels near a spot (Foursquare) and the area's name (Geoapify). Cached for 30 days.
const { CITIES, fromFoursquare } = require('./places.js');
const GEO = 'https://api.geoapify.com/v1/geocode/', FSQ = 'https://places-api.foursquare.com/places/search';

const dist = (a, b) => { const r = Math.PI / 180, h = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const fromGeocode = (json, city) => ((json && json.results) || [])
  .filter(x => typeof x.lat === 'number' && typeof x.lon === 'number' && x.formatted && dist(city, [x.lat, x.lon]) <= 40)
  .slice(0, 3).map(x => ({ label: String(x.formatted).slice(0, 120), lat: x.lat, lon: x.lon }));

async function getJSON(url, headers) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error('Upstream ' + r.status);
  return r.json();
}

async function handler(req, res) {
  const q = req.query || {}, id = String(q.c || ''), city = /^[a-z]{2,20}$/.test(id) && Object.prototype.hasOwnProperty.call(CITIES, id) ? CITIES[id] : null;
  const fail = (code, error) => { res.setHeader('Cache-Control', 'no-store'); return res.status(code).json({ error }); };
  if (req.method && req.method !== 'GET') return fail(405, 'GET only');
  if (!city) return fail(404, 'Unknown city');
  const gk = process.env.GEOAPIFY_KEY, fk = process.env.FOURSQUARE_KEY;
  if (q.q !== undefined) {
    const text = String(q.q).normalize('NFC').replace(/\s+/g, ' ').trim();
    if (!/^[\p{L}\p{N} '&.,#/()-]{2,120}$/u.test(text)) return fail(400, 'Type an address or area (2 to 120 characters)');
    if (!gk) return fail(503, 'Address search is off');
    try {
      const j = await getJSON(`${GEO}search?text=${encodeURIComponent(text)}&filter=circle:${city[1]},${city[0]},40000&bias=proximity:${city[1]},${city[0]}&limit=5&lang=en&format=json&apiKey=${encodeURIComponent(gk)}`);
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(200).json({ found: fromGeocode(j, city) });
    } catch (e) { console.error('Geocode:', e.message); return fail(502, 'Address search failed'); }
  }
  const lat = Math.round(Number(q.lat) * 1000) / 1000, lon = Math.round(Number(q.lon) * 1000) / 1000;
  if (!isFinite(lat) || !isFinite(lon) || dist(city, [lat, lon]) > 40) return fail(400, 'Give a spot within 40 km of the city');
  const [hotels, area] = await Promise.all([
    fk ? getJSON(`${FSQ}?ll=${lat},${lon}&radius=1500&query=hotel&sort=POPULARITY&limit=6&fields=fsq_place_id,name,latitude,longitude,categories`,
      { Authorization: 'Bearer ' + fk, 'X-Places-Api-Version': '2025-06-17', Accept: 'application/json' }).then(j => fromFoursquare(j, 'stay').filter(h => /hotel|hostel|\binn\b|bed and breakfast|b&b|apartment|resort|guest ?house|lodg|motel/i.test(h.note)), e => (console.error('Foursquare stays:', e.message), [])) : [],
    gk ? getJSON(`${GEO}reverse?lat=${lat}&lon=${lon}&lang=en&format=json&apiKey=${encodeURIComponent(gk)}`)
      .then(j => { const r = (j.results || [])[0] || {}; return String(r.suburb || r.district || r.quarter || r.neighbourhood || '').slice(0, 60); }, e => (console.error('Reverse geocode:', e.message), '')) : '',
  ]);
  res.setHeader('Cache-Control', hotels.length || area ? 'public, s-maxage=2592000, stale-while-revalidate=86400' : 'no-store');
  return res.status(200).json({ area, hotels, credit: 'Hotels from Foursquare, areas from OpenStreetMap contributors' });
}

module.exports = handler;
Object.assign(module.exports, { fromGeocode });
