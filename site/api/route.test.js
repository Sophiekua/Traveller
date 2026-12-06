const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./route.js');

const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
async function call(query, answer) {
  const saved = global.fetch, env = { ...process.env }, asked = [];
  process.env.MAPBOX_TOKEN = 'mb'; process.env.GEOAPIFY_KEY = 'g';
  global.fetch = async u => { asked.push(u); const a = answer(u); return { ok: !!a, status: a ? 200 : 500, json: async () => a }; };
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
