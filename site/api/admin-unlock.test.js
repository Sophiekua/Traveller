const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('./admin-unlock.js');
const U = require('./unlock.js');
const S = require('./sign.js');
const TOKEN = 'Bearer ' + 'a'.repeat(40);
const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };

async function call(body, { auth = TOKEN, env = { PLACES_KEY: 'pk' }, method = 'POST', status = 204 } = {}) {
  const saved = global.fetch, calls = [];
  global.fetch = async (u, o) => { calls.push({ u, o }); return { ok: status < 300, status, json: async () => null }; };
  const r = res();
  try { await A.handler({ method, headers: auth ? { authorization: auth } : {}, body }, r, env); } finally { global.fetch = saved; }
  return { r, calls };
}

test('only POST, signed in, and set up', async () => {
  assert.equal((await call({ key: 'a-good-new-key' }, { method: 'GET' })).r.code, 405);
  assert.equal((await call({ key: 'a-good-new-key' }, { auth: null })).r.code, 401);
  const { r, calls } = await call({ key: 'a-good-new-key' }, { env: {} });
  assert.equal(r.code, 503); assert.equal(calls.length, 0);
});

test('keys must be 12 to 100 characters', async () => {
  for (const key of ['short', 'x'.repeat(101), 42, undefined]) {
    const { r, calls } = await call({ key });
    assert.equal(r.code, 400, String(key)); assert.equal(calls.length, 0);
  }
});

test('sends only a scrypt hash, with the admin’s own sign-in and the server key', async () => {
  const { r, calls } = await call({ key: 'a-good-new-key' });
  assert.equal(r.code, 200); assert.equal(r.body.ok, true); assert.equal(r.h['Cache-Control'], 'no-store');
  assert.match(calls[0].u, /\/rest\/v1\/rpc\/admin_set_unlock_hash$/);
  assert.equal(calls[0].o.headers.Authorization, TOKEN);
  const sent = JSON.parse(calls[0].o.body);
  assert.equal(sent.k, S.dbKey('pk'));
  assert.equal(U.verifyKey('a-good-new-key', sent.h), true);
  assert.doesNotMatch(calls[0].o.body, /a-good-new-key/, 'the key itself never leaves the server');
});

test('a non-admin is refused by the database and told so', async () => {
  for (const status of [401, 403]) assert.equal((await call({ key: 'a-good-new-key' }, { status })).r.code, 403);
  assert.equal((await call({ key: 'a-good-new-key' }, { status: 500 })).r.code, 502);
});
