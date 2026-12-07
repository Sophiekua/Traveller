const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const S = require('./stripe.js');
const sign = (raw, secret, t) => `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;

test('form encodes nested Stripe parameters', () => {
  assert.equal(S.form({ mode: 'subscription', line_items: [{ price: 'price_1', quantity: 1 }], metadata: { user_id: 'u 1' }, skip: undefined }),
    'mode=subscription&line_items%5B0%5D%5Bprice%5D=price_1&line_items%5B0%5D%5Bquantity%5D=1&metadata%5Buser_id%5D=u%201');
});

test('sigOk checks the v1 HMAC over t.body, within 5 minutes, ignoring v0 and debug entries', () => {
  const raw = '{"id":"evt_1"}', now = 1800000000;
  assert.equal(S.sigOk(raw, sign(raw, 'whsec_a', now), 'whsec_a', now), true);
  assert.equal(S.sigOk(raw, sign(raw, 'whsec_a', now) + ',v0=abc,secret=whsec_***,payload=12', 'whsec_a', now), true);
  assert.equal(S.sigOk(raw, 'v0=x,' + sign(raw, 'whsec_b', now), 'whsec_a', now), false, 'wrong secret');
  assert.equal(S.sigOk(raw + ' ', sign(raw, 'whsec_a', now), 'whsec_a', now), false, 'edited body');
  assert.equal(S.sigOk(raw, sign(raw, 'whsec_a', now - 400), 'whsec_a', now), false, 'too old');
  assert.equal(S.sigOk(raw, `t=${now},v0=${crypto.createHmac('sha256', 'whsec_a').update(`${now}.${raw}`).digest('hex')}`, 'whsec_a', now), false, 'v0 never counts');
  for (const h of ['', null, 't=abc,v1=zz', 'garbage']) assert.equal(S.sigOk(raw, h, 'whsec_a', now), false);
  const two = `t=${now},v1=${'0'.repeat(64)},v1=${crypto.createHmac('sha256', 'whsec_a').update(`${now}.${raw}`).digest('hex')}`;
  assert.equal(S.sigOk(raw, two, 'whsec_a', now), true, 'any v1 can match (secret being rolled)');
});

test('rowOf turns a subscription into what the database keeps, old and new API shapes', () => {
  const u = '11111111-2222-4333-8444-555555555555';
  assert.deepEqual(S.rowOf({ id: 'sub_1', customer: 'cus_1', status: 'active', cancel_at_period_end: false, metadata: { user_id: u }, items: { data: [{ current_period_end: 1800000000 }] } }),
    { u, cust: 'cus_1', sub: 'sub_1', st: 'active', pe: '2027-01-15T08:00:00.000Z', cape: false });
  assert.equal(S.rowOf({ id: 'sub_1', customer: 'cus_1', status: 'active', current_period_end: 1800000000, metadata: { user_id: u } }).pe, '2027-01-15T08:00:00.000Z');
  assert.equal(S.rowOf({ id: 'sub_1', customer: 'cus_1', status: 'active', metadata: {} }, u).u, u, 'falls back to the checkout user');
  assert.equal(S.rowOf({ id: 'sub_1', customer: 'cus_1', status: 'active', metadata: { user_id: 'not-a-uuid' } }), null);
  assert.equal(S.rowOf({ id: 'evil', customer: 'cus_1', status: 'active', metadata: { user_id: u } }), null);
  assert.equal(S.rowOf({ id: 'sub_1', customer: 'cus_1', status: 'weird', metadata: { user_id: u } }), null);
});

test('a Stripe error is logged with its type, field and message (never the key)', async () => {
  const saved = global.fetch, logged = [], err = console.error;
  global.fetch = async () => ({ ok: false, status: 400, json: async () => ({ error: { type: 'invalid_request_error', param: 'line_items[0][price]', message: 'No such price: price_x' } }) });
  console.error = (...a) => logged.push(a.join(' '));
  try { await assert.rejects(S.stripe('checkout/sessions', { STRIPE_SECRET_KEY: 'sk_test_secret' }, { mode: 'subscription' })); }
  finally { global.fetch = saved; console.error = err; }
  assert.match(logged[0], /checkout 400 invalid_request_error line_items\[0\]\[price\] No such price: price_x/);
  assert.doesNotMatch(logged[0], /sk_test_secret/);
});
