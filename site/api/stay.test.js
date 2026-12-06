const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('./stay.js');

const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
async function call(query, answers) {
  const saved = global.fetch, env = { ...process.env }, asked = [];
  process.env.FOURSQUARE_KEY = 'f'; process.env.GEOAPIFY_KEY = 'g';
  global.fetch = async u => { asked.push(u); const a = answers.find(([re]) => re.test(u)); return { ok: !!a, status: a ? 200 : 500, json: async () => a && a[1] }; };
  const r = res();
  try { await S({ method: 'GET', query }, r); } finally { global.fetch = saved; process.env = env; }
  return { r, asked };
}

test('fromGeocode keeps results near the city with a readable label', () => {
  const out = S.fromGeocode({ results: [{ formatted: '12 Rue X, 75004 Paris, France', lat: 48.857, lon: 2.36, result_type: 'building' }, { formatted: 'Far', lat: 40, lon: 2 }, { lat: 1 }] }, [48.86, 2.35]);
  assert.deepEqual(out, [{ label: '12 Rue X, 75004 Paris, France', lat: 48.857, lon: 2.36 }]);
});

test('geocode search: tidy input, private answers', async () => {
  const { r, asked } = await call({ c: 'paris', q: '  Le Marais ' }, [[/geocode\/search/, { results: [{ formatted: 'Le Marais, Paris', lat: 48.859, lon: 2.362 }] }]]);
  assert.equal(r.code, 200);
  assert.deepEqual(r.body.found, [{ label: 'Le Marais, Paris', lat: 48.859, lon: 2.362 }]);
  assert.match(asked[0], /text=Le%20Marais/);
  assert.equal(r.h['Cache-Control'], 'private, no-store');
  assert.equal((await call({ c: 'paris', q: '<b>' }, [])).r.code, 400);
  assert.equal((await call({ c: 'nowhere', q: 'abc' }, [])).r.code, 404);
});

test('stays near a point: popular hotels and the area name, cached', async () => {
  const { r } = await call({ c: 'paris', lat: '48.8601', lon: '2.3522' }, [
    [/places\/search/, { results: [{ fsq_place_id: 'h1', name: 'Hôtel Y', latitude: 48.86, longitude: 2.35, categories: [{ name: 'Hotel' }] },
      { fsq_place_id: 'c1', name: 'Café Z', latitude: 48.86, longitude: 2.35, categories: [{ name: 'French Restaurant' }] },
      { fsq_place_id: 'h2', name: 'Hostel W', latitude: 48.86, longitude: 2.35, categories: [{ name: 'Hostel' }] }] }],
    [/geocode\/reverse/, { results: [{ suburb: 'Le Marais', city: 'Paris' }] }]]);
  assert.equal(r.code, 200);
  assert.equal(r.body.area, 'Le Marais');
  assert.deepEqual(r.body.hotels.map(h => [h.name, h.url]), [['Hôtel Y', 'https://foursquare.com/v/h1'], ['Hostel W', 'https://foursquare.com/v/h2']]);
  assert.match(r.h['Cache-Control'], /s-maxage=2592000/);
  assert.equal((await call({ c: 'paris', lat: '40', lon: '2' }, [])).r.code, 400);
});
