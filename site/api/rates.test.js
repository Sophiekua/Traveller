const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./rates.js');

const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };

test('rates come from Frankfurter (European Central Bank) for £1, numbers only, cached for a day', async () => {
  const saved = global.fetch; let asked = '';
  global.fetch = async u => { asked = u; return { ok: true, json: async () => ({ base: 'GBP', date: '2026-12-04', rates: { EUR: 1.16, USD: 1.31, JPY: 'x', XXX: 3, KRW: -1 } }) }; };
  const r = res();
  try { await R({ query: {} }, r); } finally { global.fetch = saved; }
  assert.match(asked, /^https:\/\/api\.frankfurter\.dev\/v1\/latest\?base=GBP$/);
  assert.equal(r.code, 200);
  assert.deepEqual(r.body, { date: '2026-12-04', rates: { EUR: 1.16, USD: 1.31 }, source: 'European Central Bank via Frankfurter' });
  assert.match(r.h['Cache-Control'], /s-maxage=86400/);
});

test('rates answer 502 and are not cached when the service fails', async () => {
  const saved = global.fetch; global.fetch = async () => ({ ok: false, status: 500 });
  const r = res();
  try { await R({ query: {} }, r); } finally { global.fetch = saved; }
  assert.equal(r.code, 502); assert.equal(r.h['Cache-Control'], 'no-store');
});
