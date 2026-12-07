const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('./billing-portal.js');
const S = require('./sign.js');
const ENV = { STRIPE_SECRET_KEY: 'sk_test_x', PLACES_KEY: 'pk' }, TOKEN = 'Bearer ' + 'a'.repeat(40);
const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };

async function call({ method = 'POST', auth = TOKEN, env = ENV, customer = 'cus_42', dbStatus = 200 } = {}) {
  const saved = global.fetch, calls = [];
  global.fetch = async (u, o = {}) => {
    calls.push({ u, o });
    if (u.endsWith('/rpc/my_stripe_customer')) return { ok: dbStatus === 200, status: dbStatus, json: async () => customer };
    if (u === 'https://api.stripe.com/v1/billing_portal/sessions') return { ok: true, status: 200, json: async () => ({ url: 'https://billing.stripe.com/p/session/x' }) };
    throw new Error('unexpected ' + u);
  };
  const r = res();
  try { await B.handler({ method, headers: auth ? { authorization: auth } : {} }, r, env); } finally { global.fetch = saved; }
  return { r, calls };
}

test('only POST, set up, and signed in', async () => {
  assert.equal((await call({ method: 'GET' })).r.code, 405);
  assert.equal((await call({ env: {} })).r.code, 503);
  assert.equal((await call({ auth: null })).r.code, 401);
  assert.equal((await call({ dbStatus: 401 })).r.code, 401);
});

test('opens the Stripe portal for the traveller’s own customer only', async () => {
  const { r, calls } = await call();
  assert.equal(r.code, 200); assert.equal(r.body.url, 'https://billing.stripe.com/p/session/x');
  assert.equal(calls[0].o.headers.Authorization, TOKEN, 'customer looked up as the traveller');
  assert.equal(JSON.parse(calls[0].o.body).k, S.dbKey('pk'));
  const p = new URLSearchParams(calls[1].o.body);
  assert.equal(p.get('customer'), 'cus_42'); assert.equal(p.get('return_url'), 'https://traveller-rust.vercel.app/#profile');
});

test('someone who never paid gets a 404, not a portal', async () => {
  const { r, calls } = await call({ customer: null });
  assert.equal(r.code, 404); assert.equal(calls.length, 1);
});

test('a plan made in Stripe test mode explains itself instead of failing', async () => {
  const saved = global.fetch;
  global.fetch = async u => u.endsWith('/rpc/my_stripe_customer') ? { ok: true, status: 200, json: async () => 'cus_test1' }
    : { ok: false, status: 400, json: async () => ({ error: { type: 'invalid_request_error', code: 'resource_missing', param: 'customer', message: 'No such customer' } }) };
  const r = res();
  try { await B.handler({ method: 'POST', headers: { authorization: TOKEN } }, r, ENV); } finally { global.fetch = saved; }
  assert.equal(r.code, 404); assert.match(r.body.error, /test/);
});
