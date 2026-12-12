const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('./workshops.js');

const SITE = 'https://www.cookschool.example/';
const HOME = `<a href="/classes/pasta">Pasta making class</a> <a href="https://www.cookschool.example/classes/gelato">Gelato workshop</a>
<a href="https://other.example/classes/x">Partner workshop</a> <a href="/contact">Contact</a> <a href="http://www.cookschool.example/classes/http">Old class</a>
<a href="javascript:alert(1)">Bad class</a> <a href="/classes/pasta">Pasta making class</a> <a href="/book">Book now</a>`;
const pages = { [SITE]: HOME, [SITE + 'classes/pasta']: '<title>Pasta</title>', [SITE + 'classes/gelato']: '<title>Gelato</title>' };
const fetchPage = async u => (u in pages ? { status: 200, headers: { 'content-type': 'text/html' }, body: pages[u] } : { status: 404, headers: {}, body: '' });

test('only activities and workshops are checked, never eating places', () => {
  assert.ok(W.eligible('activity') && W.eligible('workshop'));
  for (const k of ['food', 'sight', 'shopping', 'beauty', 'nature', undefined]) assert.equal(W.eligible(k), false);
});

test('fromHtml keeps class and workshop links on the place’s own https site, once each', () => {
  assert.deepEqual(W.fromHtml(HOME, SITE), [
    { name: 'Pasta making class', url: SITE + 'classes/pasta' }, { name: 'Gelato workshop', url: SITE + 'classes/gelato' }]);
});

test('find returns only workshops whose pages open, from the official site', async () => {
  delete pages[SITE + 'classes/gelato'];
  const r = await W.find({ name: 'Cook School', kind: 'workshop', url: SITE }, { fetchPage });
  assert.deepEqual(r.workshops, [{ name: 'Pasta making class', url: SITE + 'classes/pasta' }]);
  assert.equal(r.checked, true);
  pages[SITE + 'classes/gelato'] = '<title>Gelato</title>';
});

test('find skips eating places and places with no website', async () => {
  let n = 0; const f = async u => { n++; return fetchPage(u); };
  assert.deepEqual(await W.find({ name: 'Da Enzo', kind: 'food', url: SITE }, { fetchPage: f }), { workshops: [], checked: false });
  assert.equal(n, 0, 'nothing fetched for food');
  assert.deepEqual(await W.find({ name: 'Cook School', kind: 'workshop' }, { fetchPage: f, siteOf: async () => null }), { workshops: [], checked: true });
});

test('find looks the website up when the place has none, and uses it', async () => {
  const r = await W.find({ name: 'Cook School', kind: 'activity', lat: 1, lon: 2 }, { fetchPage, siteOf: async () => SITE });
  assert.equal(r.workshops.length, 2);
});

test('find does not treat a website that fails to open as "no workshops"', async () => {
  const r = await W.find({ name: 'Cook School', kind: 'workshop', url: 'https://down.example/' }, { fetchPage });
  assert.deepEqual(r, { workshops: [], checked: false });
});

test('find refuses private or non-https sites', async () => {
  let n = 0; const f = async () => { n++; return { status: 200, headers: {}, body: '' }; };
  for (const u of ['http://cookschool.example/', 'https://127.0.0.1/', 'https://localhost/']) assert.deepEqual((await W.find({ name: 'X', kind: 'workshop', url: u }, { fetchPage: f, siteOf: async () => null })).workshops, []);
  assert.equal(n, 0);
});

test('run checks the places the database says need it, and saves what was found', async () => {
  const calls = [];
  const rpc = async (name, args) => { calls.push([name, args]); return name === 'places_to_check_workshops'
    ? [{ name_key: 'cookschool', name: 'Cook School', kind: 'workshop', url: SITE, lat: 1, lon: 2 }] : null; };
  await W.run('rome', ['cookschool', 'bad key!'], { rpc, fetchPage, key: 'k' });
  assert.deepEqual(calls[0], ['places_to_check_workshops', { k: 'k', c: 'rome', keys: ['cookschool'] }]);
  const set = calls[1]; assert.equal(set[0], 'place_set_workshops'); assert.equal(set[1].key, 'cookschool'); assert.equal(set[1].w.length, 2);
});

test('run does nothing if the database has not been updated yet', async () => {
  await W.run('rome', ['cookschool'], { rpc: async () => { throw new Error('db_failed'); }, fetchPage, key: 'k' });
});

const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
test('the endpoint needs POST, a signed-in traveller, a known city and a name', async () => {
  const env = { PLACES_KEY: 'k'.repeat(32) }; let r = res();
  await W.handler({ method: 'GET', headers: {} }, r, env); assert.equal(r.code, 405);
  r = res(); await W.handler({ method: 'POST', headers: {}, body: {} }, r, env); assert.equal(r.code, 401);
  const auth = 'Bearer ' + 'a'.repeat(30), ok = { user: async () => ({ id: 'u1' }) };
  r = res(); await W.handler({ method: 'POST', headers: { authorization: auth }, body: { c: 'atlantis', name: 'Cook' } }, r, env, ok); assert.equal(r.code, 400);
  r = res(); await W.handler({ method: 'POST', headers: { authorization: auth }, body: { c: 'rome', name: 'Cook School' } }, r, env, { ...ok, run: async (c, keys) => { r.ran = [c, keys]; } });
  assert.equal(r.code, 200); assert.deepEqual(r.ran, ['rome', ['cookschool']]);
  r = res(); await W.handler({ method: 'POST', headers: { authorization: auth }, body: { c: 'rome', name: 'Cook School' } }, r, {}, ok); assert.equal(r.code, 503);
});
