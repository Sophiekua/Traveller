const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('./details.js');

const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
async function call(query, answer) {
  const saved = global.fetch, env = { ...process.env };
  process.env.GEOAPIFY_KEY = 'g';
  global.fetch = async () => ({ ok: !!answer, status: answer ? 200 : 500, json: async () => answer });
  const r = res();
  try { await D({ method: 'GET', query }, r); } finally { global.fetch = saved; process.env = env; }
  return r;
}

test('fromDetails keeps a safe website, short hours and phone when the name matches', () => {
  const j = { features: [{ properties: { feature_type: 'details', name: 'Musée du Louvre', website: 'https://www.louvre.fr/', opening_hours: 'Mo,Th,Sa,Su 09:00-18:00; We,Fr 09:00-21:00', contact: { phone: '+33 1 40 20 50 50' } } }] };
  assert.deepEqual(D.fromDetails(j, 'Louvre Museum'), { website: 'https://www.louvre.fr/', hours: 'Mo,Th,Sa,Su 09:00-18:00; We,Fr 09:00-21:00', phone: '+33 1 40 20 50 50' });
  assert.deepEqual(D.fromDetails(j, 'Eiffel Tower'), {}, 'a different place is ignored');
  const bad = { features: [{ properties: { name: 'Louvre', website: 'http://x.com', opening_hours: 'x'.repeat(300) } }] };
  assert.deepEqual(D.fromDetails(bad, 'Louvre'), {});
});

test('handler answers with details and caches them', async () => {
  const r = await call({ c: 'paris', lat: '48.8606', lon: '2.3376', n: 'Louvre' }, { features: [{ properties: { name: 'Louvre', website: 'https://www.louvre.fr/' } }] });
  assert.equal(r.code, 200);
  assert.deepEqual(r.body, { website: 'https://www.louvre.fr/' });
  assert.match(r.h['Cache-Control'], /s-maxage=2592000/);
  assert.equal((await call({ c: 'paris', lat: '40', lon: '2', n: 'Louvre' }, null)).code, 400);
  assert.equal((await call({ c: 'paris', lat: '48.86', lon: '2.33', n: '' }, null)).code, 400);
});
