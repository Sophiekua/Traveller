const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('./checkout.js');
const ENV = { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_PRICE_ID: 'price_123', PLACES_KEY: 'pk' };
const U = '11111111-2222-4333-8444-555555555555', TOKEN = 'Bearer ' + 'a'.repeat(40);
const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };

// Fakes Supabase (user, plan, customer) and Stripe.
async function call({ method = 'POST', auth = TOKEN, env = ENV, plan = { paid: false }, customer = null, user = { id: U, email: 'a@b.com' }, stripe = { id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' } } = {}) {
  const saved = global.fetch, calls = [];
  global.fetch = async (u, o = {}) => {
    calls.push({ u, o });
    if (u.endsWith('/auth/v1/user')) return { ok: !!user, status: user ? 200 : 401, json: async () => user };
    if (u.endsWith('/rpc/my_plan')) return { ok: true, status: 200, json: async () => plan };
    if (u.endsWith('/rpc/my_stripe_customer')) return { ok: true, status: 200, json: async () => customer };
    if (u.startsWith('https://api.stripe.com/v1/prices/')) return { ok: true, status: 200, json: async () => ({ unit_amount: 299, currency: 'gbp', recurring: { interval: 'month' } }) };
    if (u === 'https://api.stripe.com/v1/checkout/sessions') return { ok: !!stripe, status: stripe ? 200 : 500, json: async () => stripe || { error: { message: 'x' } } };
    throw new Error('unexpected ' + u);
  };
  const r = res(); C._reset();
  try { await C.handler({ method, headers: auth ? { authorization: auth } : {}, body: {} }, r, env); } finally { global.fetch = saved; }
  return { r, calls, stripeCall: calls.find(c => c.u.includes('checkout/sessions')) };
}

test('GET shows the price from Stripe, cached', async () => {
  const { r } = await call({ method: 'GET' });
  assert.equal(r.code, 200); assert.deepEqual(r.body, { amount: 299, currency: 'gbp', interval: 'month' });
});

test('answers 503 until Stripe is set up', async () => {
  for (const k of Object.keys(ENV)) { const env = { ...ENV }; delete env[k]; assert.equal((await call({ env })).r.code, 503, k); }
});

test('needs a signed-in traveller', async () => {
  assert.equal((await call({ auth: null })).r.code, 401);
  assert.equal((await call({ user: null })).r.code, 401);
});

test('creates a subscription Checkout Session tied to the traveller', async () => {
  const { r, stripeCall } = await call();
  assert.equal(r.code, 200); assert.equal(r.body.url, 'https://checkout.stripe.com/c/pay/cs_1');
  assert.equal(stripeCall.o.headers.Authorization, 'Bearer sk_test_x');
  assert.match(stripeCall.o.headers['Idempotency-Key'], /^[0-9a-f-]{36}$/);
  const p = new URLSearchParams(stripeCall.o.body);
  assert.equal(p.get('mode'), 'subscription');
  assert.equal(p.get('line_items[0][price]'), 'price_123');
  assert.equal(p.get('client_reference_id'), U);
  assert.equal(p.get('subscription_data[metadata][user_id]'), U);
  assert.equal(p.get('customer_email'), 'a@b.com');
  assert.match(p.get('success_url'), /^https:\/\/traveller-rust\.vercel\.app\/\?plus=done#profile$/);
  assert.match(p.get('cancel_url'), /^https:\/\/traveller-rust\.vercel\.app\//);
});

test('reuses the Stripe customer of someone who paid before', async () => {
  const { stripeCall } = await call({ customer: 'cus_42' });
  const p = new URLSearchParams(stripeCall.o.body);
  assert.equal(p.get('customer'), 'cus_42'); assert.equal(p.get('customer_email'), null);
});

test('won’t sell a second subscription', async () => {
  const { r, stripeCall } = await call({ plan: { paid: true } });
  assert.equal(r.code, 409); assert.equal(stripeCall, undefined);
});

test('a Stripe failure is a 502 without Stripe’s details', async () => {
  const { r } = await call({ stripe: null });
  assert.equal(r.code, 502); assert.doesNotMatch(JSON.stringify(r.body), /sk_test/);
});

test('a customer from Stripe test mode (unknown to the live account) gets a fresh checkout by email', async () => {
  const saved = global.fetch, bodies = [];
  global.fetch = async (u, o = {}) => {
    if (u.endsWith('/auth/v1/user')) return { ok: true, status: 200, json: async () => ({ id: U, email: 'a@b.com' }) };
    if (u.endsWith('/rpc/my_plan')) return { ok: true, status: 200, json: async () => ({ paid: false }) };
    if (u.endsWith('/rpc/my_stripe_customer')) return { ok: true, status: 200, json: async () => 'cus_test1' };
    if (u === 'https://api.stripe.com/v1/checkout/sessions') { const p = new URLSearchParams(o.body); bodies.push(p);
      return p.get('customer') ? { ok: false, status: 400, json: async () => ({ error: { type: 'invalid_request_error', code: 'resource_missing', param: 'customer', message: 'No such customer' } }) }
        : { ok: true, status: 200, json: async () => ({ url: 'https://checkout.stripe.com/c/pay/cs_2' }) }; }
    throw new Error('unexpected ' + u);
  };
  const r = res(); C._reset();
  try { await C.handler({ method: 'POST', headers: { authorization: TOKEN }, body: {} }, r, ENV); } finally { global.fetch = saved; }
  assert.equal(r.code, 200); assert.equal(bodies.length, 2);
  assert.equal(bodies[1].get('customer'), null); assert.equal(bodies[1].get('customer_email'), 'a@b.com');
});
