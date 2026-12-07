const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('./unlock.js');

const call = (body, env = { UNLOCK_KEY: 'right-key' }, ip = '1.2.3.4', method = 'POST') => new Promise(resolve => {
  const res = { headers: {}, statusCode: 0, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ code: this.statusCode, body: b, headers: this.headers }); } };
  U.handler({ method, body, headers: { 'x-forwarded-for': ip } }, res, env);
});

test('the right key returns a token, which is then accepted', async () => {
  const r = await call({ key: 'right-key' });
  assert.equal(r.code, 200); assert.equal(r.body.ok, true); assert.match(r.body.token, /^[a-f0-9]{64}$/);
  assert.equal(r.headers['Cache-Control'], 'no-store');
  const t = await call({ token: r.body.token });
  assert.equal(t.body.ok, true);
});

test('a wrong key or token is refused without saying why', async () => {
  const r = await call({ key: 'wrong' }, undefined, '5.5.5.5');
  assert.equal(r.code, 401); assert.equal(r.body.ok, false); assert.equal(r.body.token, undefined);
  assert.equal((await call({ token: 'a'.repeat(64) }, undefined, '5.5.5.6')).code, 401);
  assert.equal((await call({}, undefined, '5.5.5.7')).code, 400);
  assert.equal((await call({ key: 'x'.repeat(200) }, undefined, '5.5.5.8')).code, 400);
});

test('only POST, and it fails closed when no key is set', async () => {
  assert.equal((await call({ key: 'right-key' }, undefined, '6.6.6.6', 'GET')).code, 405);
  assert.equal((await call({ key: 'right-key' }, {}, '6.6.6.7')).code, 503);
});

test('too many wrong tries from one address are slowed down', async () => {
  for (let i = 0; i < 8; i++) await call({ key: 'nope' }, undefined, '9.9.9.9');
  const r = await call({ key: 'right-key' }, undefined, '9.9.9.9');
  assert.equal(r.code, 429);
});

// With PLACES_KEY set, an admin-set key (its scrypt hash, kept in the database) takes over from UNLOCK_KEY.
const S = require('./sign.js');
const DBENV = { PLACES_KEY: 'pk', UNLOCK_KEY: 'old-env-key' };
async function withDb(hash, fn) {
  const saved = global.fetch, calls = [];
  global.fetch = async (u, o) => { calls.push({ u, o }); return { ok: true, status: 200, json: async () => hash }; };
  U._reset();
  try { await fn(calls); } finally { global.fetch = saved; U._reset(); }
}
const callEnv = (body, ip) => call(body, DBENV, ip);

test('hashKey and verifyKey: scrypt with a random salt, never the key itself', () => {
  const h = U.hashKey('a-new-access-key');
  assert.match(h, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.notEqual(h, U.hashKey('a-new-access-key'), 'salted');
  assert.equal(U.verifyKey('a-new-access-key', h), true);
  assert.equal(U.verifyKey('a-new-access-kez', h), false);
  assert.equal(U.verifyKey('x', 'junk'), false);
});

test('an admin-set key unlocks, the old env key no longer does, and the token works for enrich', async () => {
  const hash = U.hashKey('admin-set-key');
  await withDb(hash, async calls => {
    const r = await callEnv({ key: 'admin-set-key' }, '7.7.7.1');
    assert.equal(r.code, 200); assert.match(r.body.token, /^[a-f0-9]{64}$/);
    assert.match(calls[0].u, /\/rest\/v1\/rpc\/unlock_key_hash$/);
    assert.equal(JSON.parse(calls[0].o.body).k, S.dbKey('pk'), 'sends the derived server key, not PLACES_KEY');
    assert.equal((await callEnv({ key: 'old-env-key' }, '7.7.7.2')).code, 401);
    assert.equal(await U.tokenOk(r.body.token, DBENV), true);
    assert.equal(await U.tokenOk(U.tokenFor('old-env-key'), DBENV), false, 'old unlocks stop working');
    assert.equal(calls.length, 1, 'the hash is cached between calls');
  });
});

test('changing the key signs everyone out of the old one', async () => {
  let token;
  await withDb(U.hashKey('first-key-1234'), async () => { token = (await callEnv({ key: 'first-key-1234' }, '7.7.7.3')).body.token; });
  await withDb(U.hashKey('second-key-1234'), async () => { assert.equal(await U.tokenOk(token, DBENV), false); });
});

test('with no admin-set key yet, UNLOCK_KEY still works', async () => {
  await withDb(null, async () => { assert.equal((await callEnv({ key: 'old-env-key' }, '7.7.7.4')).code, 200); });
});

test('when the database can’t be reached it fails closed', async () => {
  const saved = global.fetch; global.fetch = async () => { throw new Error('down'); }; U._reset();
  try {
    const r = await callEnv({ key: 'old-env-key' }, '7.7.7.5');
    assert.equal(r.code, 503);
  } finally { global.fetch = saved; U._reset(); }
});

test('before the admin migration runs (function not found), UNLOCK_KEY keeps working', async () => {
  const saved = global.fetch; global.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) }); U._reset();
  try { assert.equal((await callEnv({ key: 'old-env-key' }, '7.7.7.6')).code, 200); } finally { global.fetch = saved; U._reset(); }
});
