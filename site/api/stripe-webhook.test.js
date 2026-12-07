const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const W = require('./stripe-webhook.js');
const S = require('./sign.js');
const ENV = { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_t', PLACES_KEY: 'pk' };
const U = '11111111-2222-4333-8444-555555555555';
const SUB = { id: 'sub_1', customer: 'cus_1', status: 'active', cancel_at_period_end: false, metadata: { user_id: U }, items: { data: [{ current_period_end: 1800000000 }] } };

function req(event, { secret = 'whsec_t', t = Math.floor(Date.now() / 1000), sig } = {}) {
  const raw = JSON.stringify(event);
  const header = sig !== undefined ? sig : `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
  return new Request('https://x/api/stripe-webhook', { method: 'POST', body: raw, headers: header ? { 'stripe-signature': header } : {} });
}
async function call(request, { env = ENV, sub = SUB, db = 204 } = {}) {
  const saved = global.fetch, calls = [];
  global.fetch = async (u, o = {}) => {
    calls.push({ u, o });
    if (u.startsWith('https://api.stripe.com/v1/subscriptions/')) return { ok: true, status: 200, json: async () => sub };
    if (u.endsWith('/rpc/stripe_sync')) return { ok: db < 300, status: db, json: async () => null };
    throw new Error('unexpected ' + u);
  };
  try { const r = await W.webHandler(request, env); return { code: r.status, calls, sync: calls.find(c => c.u.endsWith('stripe_sync')) }; } finally { global.fetch = saved; }
}

test('refuses anything not signed by Stripe', async () => {
  const ev = { id: 'evt_1', type: 'customer.subscription.updated', data: { object: { id: 'sub_1' } } };
  assert.equal((await call(req(ev, { secret: 'whsec_wrong' }))).code, 400);
  assert.equal((await call(req(ev, { sig: '' }))).code, 400);
  assert.equal((await call(req(ev, { t: Math.floor(Date.now() / 1000) - 600 }))).code, 400, 'replayed');
  const { calls } = await call(req(ev, { sig: 'nope' })); assert.equal(calls.length, 0);
});

test('a refused or ignored delivery leaves a log line saying why (without secrets)', async () => {
  const logged = [], warn = console.warn; console.warn = (...a) => logged.push(a.join(' '));
  try {
    await call(req({ id: 'evt_9', type: 'customer.subscription.updated', data: { object: { id: 'sub_1' } } }, { secret: 'whsec_wrong' }));
    await call(req({ id: 'evt_10', type: 'charge.succeeded', data: { object: {} } }));
  } finally { console.warn = warn; }
  assert.match(logged[0], /signature didn’t match STRIPE_WEBHOOK_SECRET/);
  assert.match(logged[1], /ignored charge\.succeeded evt_10/);
  assert.doesNotMatch(logged.join(' '), /whsec_/);
});

test('503 until set up', async () => {
  assert.equal((await call(req({ id: 'e', type: 'x', data: { object: {} } }), { env: {} })).code, 503);
});

test('a finished checkout fetches the subscription from Stripe and saves it for the traveller', async () => {
  const ev = { id: 'evt_2', type: 'checkout.session.completed', data: { object: { mode: 'subscription', subscription: 'sub_1', client_reference_id: U } } };
  const { code, calls, sync } = await call(req(ev));
  assert.equal(code, 200);
  assert.equal(calls[0].u, 'https://api.stripe.com/v1/subscriptions/sub_1');
  assert.equal(calls[0].o.headers.Authorization, 'Bearer sk_test_x');
  const body = JSON.parse(sync.o.body);
  assert.equal(body.k, S.dbKey('pk'));
  assert.deepEqual({ ...body, k: undefined }, { k: undefined, u: U, cust: 'cus_1', sub: 'sub_1', st: 'active', pe: '2027-01-15T08:00:00.000Z', cape: false });
});

test('subscription changes and cancellations use Stripe’s latest state, not the event’s', async () => {
  const ev = { id: 'evt_3', type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', status: 'active' } } };
  const { sync } = await call(req(ev), { sub: { ...SUB, status: 'canceled' } });
  assert.equal(JSON.parse(sync.o.body).st, 'canceled');
});

test('other events and one-off checkouts are acknowledged and ignored', async () => {
  for (const ev of [{ id: 'e4', type: 'charge.succeeded', data: { object: {} } }, { id: 'e5', type: 'checkout.session.completed', data: { object: { mode: 'payment' } } }]) {
    const { code, calls } = await call(req(ev)); assert.equal(code, 200); assert.equal(calls.length, 0);
  }
});

test('a database failure answers 500 so Stripe retries', async () => {
  const ev = { id: 'evt_6', type: 'customer.subscription.updated', data: { object: { id: 'sub_1' } } };
  assert.equal((await call(req(ev), { db: 500 })).code, 500);
});
