const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('./places-audit.js');

const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
const p = (d, h, m, d2, h2, m2) => ({ open: { day: d, hour: h, minute: m }, close: { day: d2, hour: h2, minute: m2 } });

test('hoursOf writes Google periods as an opening_hours line the app reads', () => {
  const wk = [1, 2, 3, 4, 5].map(d => p(d, 9, 0, d, 18, 0));
  assert.equal(A.hoursOf(wk), 'Mo-Fr 09:00-18:00');
  assert.equal(A.hoursOf([...wk, p(6, 10, 30, 6, 16, 0)]), 'Mo-Fr 09:00-18:00; Sa 10:30-16:00');
  assert.equal(A.hoursOf([p(5, 18, 0, 6, 2, 0)]), 'Fr 18:00-02:00', 'overnight keeps the closing time');
  assert.equal(A.hoursOf([p(1, 9, 0, 1, 12, 0), p(1, 17, 0, 1, 22, 0)]), 'Mo 09:00-12:00,17:00-22:00');
  assert.equal(A.hoursOf([{ open: { day: 0, hour: 0, minute: 0 } }]), '24/7');
  assert.equal(A.hoursOf([]), null);
  assert.equal(A.hoursOf(undefined), null);
});

test('pick only trusts a result with the same name that is close to where we have the place', () => {
  const place = { name: 'Borough Market', lat: 51.5055, lon: -0.0904 };
  const good = { id: 'g1', displayName: { text: 'Borough Market' }, location: { latitude: 51.5056, longitude: -0.0905 } };
  const far = { id: 'g2', displayName: { text: 'Borough Market' }, location: { latitude: 51.6, longitude: -0.09 } };
  const other = { id: 'g3', displayName: { text: 'Tesco Express' }, location: { latitude: 51.5055, longitude: -0.0904 } };
  assert.equal(A.pick([other, far, good], place).id, 'g1');
  assert.equal(A.pick([other, far], place), null);
  assert.equal(A.pick([], place), null);
});

test('proposal keeps hours, a moved spot and closures apart', () => {
  const place = { name: 'Borough Market', lat: 51.5055, lon: -0.0904 };
  const g = { id: 'g1', displayName: { text: 'Borough Market' }, location: { latitude: 51.5060, longitude: -0.0910 }, regularOpeningHours: { periods: [p(1, 10, 0, 1, 17, 0)] } };
  const o = A.proposal(g, place);
  assert.equal(o.hours, 'Mo 10:00-17:00'); assert.equal(o.gid, 'g1'); assert.ok(o.moved > 50);
  assert.equal(A.proposal({ ...g, businessStatus: 'CLOSED_PERMANENTLY' }, place).closed, true);
});

async function call(over = {}, o = {}) {
  const saved = global.fetch, env = { ...process.env }, calls = [];
  process.env.GOOGLE_PLACES_KEY = 'gk'; process.env.PLACES_KEY = 'pk';
  const deps = { rpc: async (name, args, auth) => { calls.push([name, args]);
      if (name === 'admin_places') { if (o.notAdmin) { const e = new Error('auth'); e.status = 401; throw e; } return []; }
      if (name === 'use_google_server') return o.cap === undefined ? args.want : o.cap;
      if (name === 'places_audit_next') return [{ id: 7, city_id: 'london', name: 'Borough Market', name_key: 'boroughmarket', lat: 51.5055, lon: -0.0904 }];
      return null; } };
  global.fetch = async (url, init) => { calls.push(['google', init.headers['X-Goog-FieldMask']]);
    return { ok: true, json: async () => o.google ? { places: o.google } : ({ places: [{ id: 'g1', displayName: { text: 'Borough Market' }, location: { latitude: 51.5056, longitude: -0.0905 }, regularOpeningHours: { periods: [p(1, 10, 0, 1, 17, 0)] } }] }) }; };
  const r = res();
  try { await A({ method: 'POST', query: o.query || { n: '1' }, headers: o.noAuth ? {} : { authorization: 'Bearer ' + 'a'.repeat(30) } }, r, deps); } finally { global.fetch = saved; process.env = env; }
  return { r, calls };
}

test('only a signed-in admin can run it', async () => {
  assert.equal((await call({}, { noAuth: true })).r.code, 401);
  assert.equal((await call({}, { notAdmin: true })).r.code, 403);
});

test('a dry run asks Google for hours but saves nothing', async () => {
  const { r, calls } = await call({}, { query: { n: '1', dry: '1' } });
  assert.equal(r.code, 200); assert.equal(r.body.dry, true);
  assert.equal(r.body.results[0].hours, 'Mo 10:00-17:00');
  assert.ok(calls.some(c => c[0] === 'google' && /regularOpeningHours/.test(c[1])));
  assert.ok(!calls.some(c => c[0] === 'places_audit_apply'));
});

test('a real run saves each checked place and respects the monthly cap', async () => {
  const { r, calls } = await call({}, { query: { n: '1' } });
  assert.equal(r.code, 200); assert.ok(calls.some(c => c[0] === 'places_audit_apply' && c[1].h === 'Mo 10:00-17:00'));
  const full = await call({}, { cap: 0 });
  assert.equal(full.r.code, 429); assert.ok(!full.calls.some(c => c[0] === 'google'));
});

test('the Google key is never in the answer', async () => {
  assert.ok(!JSON.stringify((await call()).r.body).includes('gk'));
});

test('a place Google cannot match is marked as checked, so the next batch moves on instead of repeating it', async () => {
  const { r, calls } = await call({}, { google: [], query: { n: '1' } });
  assert.equal(r.body.results[0].found, false);
  const a = calls.find(c => c[0] === 'places_audit_apply');
  assert.ok(a, 'saved a checked marker'); assert.deepEqual([a[1].p, a[1].h, a[1].la, a[1].lo], [7, null, null, null]);
  const dry = await call({}, { google: [], query: { n: '1', dry: '1' } });
  assert.ok(!dry.calls.some(c => c[0] === 'places_audit_apply'), 'a dry run still saves nothing');
});

test('a Google error is not marked as checked, so that place is tried again', async () => {
  const saved = global.fetch; global.fetch = async () => ({ ok: false, status: 500 });
  const calls = []; process.env.GOOGLE_PLACES_KEY = 'gk'; process.env.PLACES_KEY = 'pk';
  const deps = { rpc: async (name, args) => { calls.push(name); return name === 'use_google_server' ? args.want : name === 'places_audit_next' ? [{ id: 7, name: 'X Place', lat: 51.5, lon: -0.1 }] : []; } };
  const r = res(); try { await A({ method: 'POST', query: { n: '1' }, headers: { authorization: 'Bearer ' + 'a'.repeat(30) } }, r, deps); } finally { global.fetch = saved; }
  assert.equal(r.body.results[0].error, true); assert.ok(!calls.includes('places_audit_apply'));
});
