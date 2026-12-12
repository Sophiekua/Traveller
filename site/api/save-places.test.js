const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./save-places.js');
const S = require('./sign.js');
const KEY = 'test-key';
const P = ['Louvre', 'sight', 48.86, 2.33, 'Museum, on OpenStreetMap', ['OpenStreetMap', 'https://www.openstreetmap.org/way/1'], '22 EUR'];
const row = (p = P, c = 'paris') => ({ c, p, s: S.placeSig(KEY, c, p) });
const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
const TOKEN = 'Bearer ' + 'a'.repeat(40);

async function call(body, { auth = TOKEN, env = { PLACES_KEY: KEY }, method = 'POST' } = {}) {
  const saved = global.fetch, calls = [];
  global.fetch = async (u, o) => { calls.push({ u, o }); return { ok: true, status: 200, json: async () => 1 }; };
  const r = res();
  try { await H.handler({ method, headers: auth ? { authorization: auth } : {}, body }, r, env); } finally { global.fetch = saved; }
  return { r, calls };
}

test('only POST', async () => { const { r } = await call({ rows: [row()] }, { method: 'GET' }); assert.equal(r.code, 405); });

test('answers 503 and saves nothing when the signing key is not set', async () => {
  const { r, calls } = await call({ rows: [row()] }, { env: {} });
  assert.equal(r.code, 503); assert.equal(calls.length, 0);
});

test('needs a signed-in traveller', async () => {
  const { r, calls } = await call({ rows: [row()] }, { auth: null });
  assert.equal(r.code, 401); assert.equal(calls.length, 0);
});

test('saves signed places through the database with the derived key and the traveller’s own token', async () => {
  const { r, calls } = await call({ rows: [row()] });
  assert.equal(r.code, 200);
  assert.equal(calls.length, 1);
  assert.match(calls[0].u, /\/rest\/v1\/rpc\/save_signed_places$/);
  assert.equal(calls[0].o.headers.Authorization, TOKEN);
  const sent = JSON.parse(calls[0].o.body);
  assert.equal(sent.k, S.dbKey(KEY));
  assert.doesNotMatch(calls[0].o.body, new RegExp(KEY + '"'), 'raw key never sent');
  assert.deepEqual(sent.rows, [{ city_id: 'paris', name: 'Louvre', name_key: 'louvre', kind: 'sight', lat: 48.86, lon: 2.33,
    url: 'https://www.openstreetmap.org/way/1', cost: '22 EUR', note: 'Museum, on OpenStreetMap' }]);
});

test('drops rows with a wrong or missing signature, an unknown city, or edited fields', async () => {
  const forged = { ...row(), p: ['Louvre', 'sight', 48.86, 2.33, 'x', ['Evil', 'https://evil.example'], null] };
  const { r, calls } = await call({ rows: [forged, { c: 'paris', p: P }, row(P, 'atlantis'), 'junk', null] });
  assert.equal(r.code, 200); assert.equal(r.body.saved, 0); assert.equal(calls.length, 0, 'nothing to save, no database call');
});

test('caps a request at 60 rows', async () => {
  const rows = Array.from({ length: 70 }, (_, i) => row(['Place ' + i, 'food', 48.86, 2.33, '', null, null]));
  const { calls } = await call({ rows });
  assert.equal(JSON.parse(calls[0].o.body).rows.length, 60);
});

test('rejects a body that is not a list', async () => {
  const { r } = await call({ rows: 'x' }); assert.equal(r.code, 400);
  const { r: r2 } = await call('{bad json'); assert.equal(r2.code, 400);
});

test('after saving, activities and workshops are checked for workshops, but eating places are not', async () => {
  const act = ['Pasta class', 'workshop', 48.86, 2.33, '', null, null], food = ['Le Bistro', 'food', 48.86, 2.34, '', null, null];
  const seen = []; const saved = global.fetch; global.fetch = async () => ({ ok: true, status: 200, json: async () => 2 });
  const r = res();
  try { await H.handler({ method: 'POST', headers: { authorization: TOKEN }, body: { rows: [row(act), row(food)] } }, r, { PLACES_KEY: KEY }, { workshops: async (c, keys) => { seen.push([c, keys]); } }); } finally { global.fetch = saved; }
  assert.equal(r.code, 200); assert.deepEqual(seen, [['paris', ['pastaclass']]]);
});

test('a failing workshop check never stops places being saved', async () => {
  const act = ['Pasta class', 'workshop', 48.86, 2.33, '', null, null]; const saved = global.fetch; global.fetch = async () => ({ ok: true, status: 200, json: async () => 1 });
  const r = res();
  try { await H.handler({ method: 'POST', headers: { authorization: TOKEN }, body: { rows: [row(act)] } }, r, { PLACES_KEY: KEY }, { workshops: async () => { throw new Error('boom'); } }); } finally { global.fetch = saved; }
  assert.equal(r.code, 200); assert.equal(r.body.saved, 1);
});
