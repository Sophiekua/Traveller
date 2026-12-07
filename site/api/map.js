// GET /api/map?c=<city>&lat=&lon=&z=&w=&h=: a plain base map (Mapbox Static Images, light style) for the day view.
// The page draws its own pins and dotted travel lines on top, so the token stays here. Cached at the edge for 30 days.
const { CITIES } = require('./places.js');

const dist = (a, b) => { const r = Math.PI / 180, h = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const num = (v, re) => (re.test(String(v)) ? Number(v) : NaN);

async function handler(req, res) {
  const fail = (code, error) => { res.setHeader('Cache-Control', 'no-store'); return res.status(code).json({ error }); };
  if (req.method && req.method !== 'GET') return fail(405, 'GET only');
  const q = req.query || {}, id = String(q.c || ''), city = /^[a-z]{2,20}$/.test(id) && Object.prototype.hasOwnProperty.call(CITIES, id) ? CITIES[id] : null;
  const lat = num(q.lat, /^-?\d{1,2}(\.\d{1,6})?$/), lon = num(q.lon, /^-?\d{1,3}(\.\d{1,6})?$/), z = num(q.z, /^\d{1,2}(\.\d{1,2})?$/);
  const w = num(q.w, /^\d{2,3}$/), h = num(q.h, /^\d{2,3}$/);
  if (!city || !isFinite(lat) || !isFinite(lon) || dist(city, [lat, lon]) > 60) return fail(400, 'Unknown place');
  if (!(z >= 3 && z <= 17) || !(w >= 100 && w <= 640) || !(h >= 100 && h <= 640)) return fail(400, 'Bad size');
  const token = process.env.MAPBOX_TOKEN; if (!token) return fail(503, 'not_configured');
  try {
    const r = await fetch(`https://api.mapbox.com/styles/v1/mapbox/light-v11/static/${lon},${lat},${z}/${w}x${h}@2x?logo=true&attribution=true&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(7000) });
    const type = r.ok ? String(r.headers.get('content-type') || '') : '';
    if (!/^image\/(png|jpeg|webp)/.test(type)) return fail(502, 'Map not available');
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', type.split(';')[0]); res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=2592000');
    return res.status(200).send(buf);
  } catch (e) { return fail(502, 'Map not available'); }
}

module.exports = handler;
