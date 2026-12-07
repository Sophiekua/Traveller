// /api/plus is one Vercel function for all of Traveller Plus (the Hobby plan allows 12 functions per deployment).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const P = require('./plus.js');
const C = require('./checkout.js');

test('the deployment stays within Vercel Hobby’s 12 functions', () => {
  const fns = fs.readdirSync(path.join(__dirname, '..', '..', 'api')).filter(f => /\.(m?js|ts)$/.test(f));
  assert.ok(fns.length <= 12, `${fns.length} functions: ${fns.join(', ')}`);
});

async function call(url, init = {}, env = {}) {
  const r = await P.plus(new Request('https://x' + url, init), env);
  return { code: r.status, body: await r.json(), cc: r.headers.get('cache-control') };
}

test('routes: price, checkout, portal, webhook; anything else is 404', async () => {
  const saved = global.fetch; global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ unit_amount: 299, currency: 'gbp', recurring: { interval: 'month' } }) }); C._reset();
  try {
    const env = { STRIPE_SECRET_KEY: 'sk', STRIPE_PRICE_ID: 'price_1', PLACES_KEY: 'pk', STRIPE_WEBHOOK_SECRET: 'whsec' };
    const g = await call('/api/plus', {}, env);
    assert.equal(g.code, 200); assert.equal(g.body.amount, 299); assert.equal(g.cc, 'no-store');
    assert.equal((await call('/api/plus?do=checkout', { method: 'POST' }, env)).code, 401, 'checkout needs sign-in');
    assert.equal((await call('/api/plus?do=portal', { method: 'POST' }, env)).code, 401, 'portal needs sign-in');
    assert.equal((await call('/api/plus', { method: 'POST', headers: { 'stripe-signature': 't=1,v1=00' }, body: '{}' }, env)).code, 400, 'webhook checks the signature');
    assert.equal((await call('/api/plus?do=curate', { method: 'POST', body: JSON.stringify({ c: 'paris', picks: [] }) }, { ...env, ANTHROPIC_API_KEY: 'k' })).code, 401, 'curate gets its body and needs sign-in');
    assert.equal((await call('/api/plus?do=refine', { method: 'POST', body: '{"days":"x"}' }, { ...env, ANTHROPIC_API_KEY: 'k' })).code, 400, 'refine checks its body');
    assert.equal((await call('/api/plus?do=analyse', { method: 'POST', body: '{"c":"paris","text":"Louvre"}' }, { ...env, ANTHROPIC_API_KEY: 'k' })).code, 401, 'analyse gets its body and needs sign-in');
    assert.equal((await call('/api/plus?do=suggest', { method: 'POST', body: '{"cities":["paris"],"days":[]}' }, { ...env, ANTHROPIC_API_KEY: 'k' })).code, 401, 'suggest gets its body and needs sign-in');
    assert.equal((await call('/api/plus?do=nope', { method: 'POST' }, env)).code, 404);
  } finally { global.fetch = saved; }
});
