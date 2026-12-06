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
