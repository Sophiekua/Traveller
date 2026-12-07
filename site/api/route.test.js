const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./route.js');

const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
async function call(query, answer, extra = {}) {
  const saved = global.fetch, env = { ...process.env }, asked = [];
  process.env.MAPBOX_TOKEN = 'mb'; process.env.GEOAPIFY_KEY = 'g'; delete process.env.GOOGLE_PLACES_KEY; delete process.env.PLACES_KEY;
  Object.assign(process.env, extra);
  global.fetch = async (u, o) => { asked.push(u); const a = answer(u, o || {}); return { ok: !!a, status: a ? 200 : 500, json: async () => a }; };
  const r = res();
  try { await R({ method: 'GET', query }, r); } finally { global.fetch = saved; process.env = env; }
  return { r, asked };
}
const P = '48.8606,2.3376|48.853,2.3499|48.8738,2.295';

test('parsePoints accepts 2 to 12 points near the city', () => {
  assert.equal(R.parsePoints(P, [48.86, 2.35]).length, 3);
  assert.equal(R.parsePoints('48.86,2.35', [48.86, 2.35]), null);
  assert.equal(R.parsePoints('40,2|48.86,2.35', [48.86, 2.35]), null);
  assert.equal(R.parsePoints('a,b|c,d', [48.86, 2.35]), null);
  assert.equal(R.parsePoints(Array(13).fill('48.86,2.35').join('|'), [48.86, 2.35]), null);
});

test('walking uses Mapbox and returns km and minutes per leg', async () => {
  const { r, asked } = await call({ c: 'paris', m: 'walk', p: P }, u => /mapbox/.test(u) && { routes: [{ legs: [{ distance: 1500, duration: 1200 }, { distance: 3200, duration: 2400 }] }] });
  assert.match(asked[0], /directions\/v5\/mapbox\/walking\/2\.3376,48\.8606;2\.3499,48\.853;2\.295,48\.8738\?/);
  assert.deepEqual(r.body, { legs: [{ km: 1.5, mins: 20 }, { km: 3.2, mins: 40 }], source: 'Mapbox' });
  assert.match(r.h['Cache-Control'], /s-maxage=2592000/);
});

test('public transport uses Geoapify transit, then its approximated transit', async () => {
  const geo = { features: [{ properties: { legs: [{ distance: 2000, time: 900 }, { distance: 5000, time: 1500 }] } }] };
  const { r, asked } = await call({ c: 'paris', m: 'transit', p: P }, u => /mode=approximated_transit/.test(u) && geo);
  assert.match(asked[0], /mode=transit&/);
  assert.match(asked[1], /mode=approximated_transit/);
  assert.deepEqual(r.body, { legs: [{ km: 2, mins: 15 }, { km: 5, mins: 25 }], source: 'Geoapify' });
});

test('if Mapbox fails, Geoapify routes it; if both fail, say so', async () => {
  const geo = { features: [{ properties: { legs: [{ distance: 1000, time: 300 }, { distance: 1000, time: 300 }] } }] };
  const { r } = await call({ c: 'paris', m: 'car', p: P }, u => /geoapify/.test(u) && /mode=drive/.test(u) && geo);
  assert.equal(r.body.source, 'Geoapify');
  const none = await call({ c: 'paris', m: 'cycle', p: P }, () => null);
  assert.equal(none.r.code, 502);
  assert.equal(none.r.h['Cache-Control'], 'no-store');
});

test('bad input is refused', async () => {
  assert.equal((await call({ c: 'paris', m: 'jet', p: P }, () => null)).r.code, 400);
  assert.equal((await call({ c: 'nowhere', m: 'walk', p: P }, () => null)).r.code, 404);
  assert.equal((await call({ c: 'paris', m: 'walk', p: 'x' }, () => null)).r.code, 400);
});

// Google Routes: public transport with real timetables, one call per leg (Google transit has no stops in between).
const GKEYS = { GOOGLE_PLACES_KEY: 'gk', PLACES_KEY: 'pk' };
const gLeg = (m, s, steps) => ({ routes: [{ legs: [{ distanceMeters: m, duration: s + 's', steps }] }] });
const metro = { transitDetails: { stopCount: 4, transitLine: { nameShort: '1', vehicle: { type: 'SUBWAY' } } } };
const bus = { transitDetails: { stopCount: 6, transitLine: { name: 'Bus 69 <b>', vehicle: { type: 'BUS' } } } };

test('public transport uses Google Routes when the monthly cap allows every leg', async () => {
  const bodies = [];
  const { r, asked } = await call({ c: 'paris', m: 'transit', p: P }, (u, o) => {
    if (/rpc\/use_google_server/.test(u)) { bodies.push(JSON.parse(o.body)); return 2; }
    if (/routes\.googleapis\.com/.test(u)) { const b = JSON.parse(o.body); assert.equal(o.headers['X-Goog-Api-Key'], 'gk'); assert.equal(b.travelMode, 'TRANSIT'); assert.ok(!b.intermediates);
      return b.origin.location.latLng.latitude === 48.8606 ? gLeg(2100, 960, [{}, metro, {}]) : gLeg(5200, 1500, [metro, bus]); }
    return null; }, GKEYS);
  assert.equal(bodies[0].sku, 'routes'); assert.equal(bodies[0].want, 2); assert.ok(/^[0-9a-f]{64}$/.test(bodies[0].k));
  assert.equal(asked.filter(u => /googleapis/.test(u)).length, 2);
  assert.ok(!asked.some(u => /geoapify/.test(u)));
  assert.deepEqual(r.body, { source: 'Google Maps', legs: [
    { km: 2.1, mins: 16, via: [{ type: 'SUBWAY', line: '1', stops: 4 }] },
    { km: 5.2, mins: 25, via: [{ type: 'SUBWAY', line: '1', stops: 4 }, { type: 'BUS', line: 'Bus 69 b', stops: 6 }] }] });
});

test('when the Google cap is used up, public transport falls back to Geoapify without calling Google', async () => {
  const geo = { features: [{ properties: { legs: [{ distance: 2000, time: 900 }, { distance: 5000, time: 1500 }] } }] };
  const { r, asked } = await call({ c: 'paris', m: 'transit', p: P }, u => /use_google_server/.test(u) ? 0 : /geoapify/.test(u) && geo, GKEYS);
  assert.ok(!asked.some(u => /googleapis/.test(u)));
  assert.equal(r.body.source, 'Geoapify');
});

test('if a Google leg fails or the database is down, Geoapify still answers', async () => {
  const geo = { features: [{ properties: { legs: [{ distance: 2000, time: 900 }, { distance: 5000, time: 1500 }] } }] };
  const failed = await call({ c: 'paris', m: 'transit', p: P }, u => /use_google_server/.test(u) ? 2 : /geoapify/.test(u) && geo, GKEYS);
  assert.equal(failed.r.body.source, 'Geoapify');
  const down = await call({ c: 'paris', m: 'transit', p: P }, u => /geoapify/.test(u) && geo, GKEYS);
  assert.equal(down.r.body.source, 'Geoapify');
  assert.ok(!down.asked.some(u => /googleapis/.test(u)));
});

test('Google is only asked for public transport, and only with both server keys set', async () => {
  const walk = await call({ c: 'paris', m: 'walk', p: P }, u => /mapbox/.test(u) && { routes: [{ legs: [{ distance: 1, duration: 60 }, { distance: 1, duration: 60 }] }] }, GKEYS);
  assert.ok(!walk.asked.some(u => /google/.test(u)));
  const nokey = await call({ c: 'paris', m: 'transit', p: P }, () => null, { PLACES_KEY: 'pk' });
  assert.ok(!nokey.asked.some(u => /google/.test(u)));
});

test('departAt asks for the next morning around 10am local time, from the city longitude', () => {
  const now = Date.parse('2026-12-07T15:00:00Z');
  assert.equal(R.departAt(now, 2.35), '2026-12-08T10:00:00.000Z');
  assert.equal(R.departAt(now, 139.7), '2026-12-08T01:00:00.000Z');
  assert.equal(R.departAt(Date.parse('2026-12-07T23:30:00Z'), -74), '2026-12-08T15:00:00.000Z');
});

test('cleanVia keeps short, safe transit steps only', () => {
  assert.deepEqual(R.cleanVia([{}, { transitDetails: { stopCount: 999, transitLine: { nameShort: 'x'.repeat(50), vehicle: { type: 'bad type' } } } }]),
    [{ type: 'TRANSIT', line: 'x'.repeat(24), stops: 0 }]);
  assert.equal(R.cleanVia(null).length, 0);
  assert.equal(R.cleanVia(Array(9).fill(metro)).length, 4);
});
