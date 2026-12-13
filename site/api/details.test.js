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
  const bad = { features: [{ properties: { name: 'Louvre', website: 'http://x.com', opening_hours: 'x'.repeat(301) } }] };
  assert.deepEqual(D.fromDetails(bad, 'Louvre'), {});
});

test('handler answers with details and caches them', async () => {
  const r = await call({ c: 'paris', lat: '48.8606', lon: '2.3376', n: 'Louvre' }, { features: [{ properties: { name: 'Louvre', website: 'https://www.louvre.fr/' } }] });
  assert.equal(r.code, 200);
  assert.deepEqual(r.body, { website: 'https://www.louvre.fr/' });
  assert.match(r.h['Cache-Control'], /s-maxage=\d+/);
  assert.equal((await call({ c: 'paris', lat: '40', lon: '2', n: 'Louvre' }, null)).code, 400);
  assert.equal((await call({ c: 'paris', lat: '48.86', lon: '2.33', n: '' }, null)).code, 400);
});

test('bookable places get their booking page from their own website', async () => {
  const saved = global.fetch, env = { ...process.env }; process.env.GEOAPIFY_KEY = 'g';
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ features: [{ properties: { name: 'Louvre', website: 'https://www.louvre.fr/' } }] }) });
  const asked = [], check = async (u, n) => { asked.push([u, n]); return { ok: true, book: 'https://www.louvre.fr/tickets' }; };
  try {
    const r = res(); await D({ method: 'GET', query: { c: 'paris', lat: '48.8606', lon: '2.3376', n: 'Louvre', b: '1' } }, r, { check });
    assert.deepEqual(r.body, { website: 'https://www.louvre.fr/', book: 'https://www.louvre.fr/tickets' });
    assert.deepEqual(asked, [['https://www.louvre.fr/', 'Louvre']]);
    const r2 = res(); await D({ method: 'GET', query: { c: 'paris', lat: '48.8606', lon: '2.3376', n: 'Louvre' } }, r2, { check });
    assert.deepEqual(r2.body, { website: 'https://www.louvre.fr/' }, 'not bookable: the site is not opened');
    const r3 = res(); await D({ method: 'GET', query: { c: 'paris', lat: '48.8606', lon: '2.3376', n: 'Louvre', b: '1' } }, r3, { check: async () => { throw new Error('down'); } });
    assert.deepEqual(r3.body, { website: 'https://www.louvre.fr/' }, 'a failed check still answers');
    assert.equal(asked.length, 1);
  } finally { global.fetch = saved; process.env = env; }
});

async function cached(query, { row, answer = { features: [{ properties: { name: 'Louvre', website: 'https://www.louvre.fr/', opening_hours: 'Mo-Su 09:00-18:00' } }] } } = {}) {
  const saved = global.fetch, env = { ...process.env }, calls = [], puts = [];
  process.env.GEOAPIFY_KEY = 'g';
  global.fetch = async u => { calls.push(String(u)); return { ok: true, status: 200, json: async () => answer }; };
  const r = res();
  try { await D({ method: 'GET', query }, r, { cacheGet: async (c, k) => (calls.push('db:' + c + ':' + k), row), cachePut: async (c, k, d) => { puts.push([c, k, d]); } }); }
  finally { global.fetch = saved; process.env = env; }
  return { r, calls, puts };
}

test('details come from our database first, so Geoapify is only asked once per place', async () => {
  const hit = await cached({ c: 'paris', lat: '48.8606', lon: '2.3376', n: 'Louvre' }, { row: { hours: 'Tu-Su 09:00-18:00', website: 'https://www.louvre.fr/', phone: '' } });
  assert.deepEqual(hit.r.body, { hours: 'Tu-Su 09:00-18:00', website: 'https://www.louvre.fr/' });
  assert.deepEqual(hit.calls, ['db:paris:louvre'], 'no Geoapify call');
  const miss = await cached({ c: 'paris', lat: '48.8606', lon: '2.3376', n: 'Louvre' });
  assert.deepEqual(miss.r.body, { website: 'https://www.louvre.fr/', hours: 'Mo-Su 09:00-18:00' });
  assert.equal(miss.calls.filter(u => u.startsWith('https://api.geoapify.com/')).length, 1);
  assert.deepEqual(miss.puts, [['paris', 'louvre', { website: 'https://www.louvre.fr/', hours: 'Mo-Su 09:00-18:00' }]], 'saved for next time');
  const none = await cached({ c: 'paris', lat: '48.8606', lon: '2.3376', n: 'Louvre' }, { answer: { features: [] } });
  assert.deepEqual(none.puts, [['paris', 'louvre', {}]], '“nothing found” is saved too');
  const bad = await cached({ c: 'paris', lat: '48.8606', lon: '2.3376', n: 'Louvre' }, { row: { website: 'javascript:alert(1)', hours: '<b>' } });
  assert.deepEqual(bad.r.body, {}, 'cached rows are checked again before use');
});

test('fromDetails keeps long opening hours (split lunch and dinner services) up to 300 characters', () => {
  const h = 'Mo ' + 'off; ' + ['Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => `${d} 11:30-14:30,17:30-22:30`).join('; ');
  assert.ok(h.length > 120 && h.length < 300);
  const j = { features: [{ properties: { name: 'Trattoria Roma', opening_hours: h } }] };
  assert.equal(D.fromDetails(j, 'Trattoria Roma').hours, h);
  const j2 = { features: [{ properties: { name: 'Trattoria Roma', opening_hours: 'x'.repeat(301) } }] };
  assert.equal(D.fromDetails(j2, 'Trattoria Roma').hours, undefined);
});

test('answers without opening hours are only cached briefly, so hours added later (admin Google audit) show up', async () => {
  const none = await cached({ c: 'paris', lat: '48.8606', lon: '2.3376', n: 'Louvre' }, { row: { hours: '', website: 'https://www.louvre.fr/' } });
  assert.match(none.r.h['Cache-Control'], /s-maxage=300\b/);
  const have = await cached({ c: 'paris', lat: '48.8606', lon: '2.3376', n: 'Louvre' }, { row: { hours: 'Tu-Su 09:00-18:00' } });
  assert.match(have.r.h['Cache-Control'], /s-maxage=604800\b/);
  const fresh = await cached({ c: 'paris', lat: '48.8606', lon: '2.3376', n: 'Louvre' }, { answer: { features: [] } });
  assert.match(fresh.r.h['Cache-Control'], /s-maxage=300\b/);
});
