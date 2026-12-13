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

// Claude is the fallback when the website (or OpenStreetMap) gives nothing.
const NONE = { ...pages, [SITE]: '<a href="/contact">Contact</a>' };
const fp2 = async u => (u in NONE ? { status: 200, headers: { 'content-type': 'text/html' }, body: NONE[u] } : { status: 404, headers: {}, body: '' });
test('Claude is asked only when the website gives no workshops, and its answers are checked', async () => {
  let asked = 0;
  const ask = async () => { asked++; return { site: SITE, workshops: [{ name: 'Pasta making class', url: SITE + 'classes/pasta' }, { name: 'Fake', url: 'https://evil.example/x' }, { name: 'Gone', url: SITE + 'classes/gone' }, { name: 'Bad', url: 'javascript:x' }] }; };
  const r = await W.find({ name: 'Cook School', kind: 'workshop', url: SITE }, { fetchPage: fp2, ask });
  assert.equal(asked, 1);
  assert.deepEqual(r.workshops, [{ name: 'Pasta making class', url: SITE + 'classes/pasta' }]);
  asked = 0; await W.find({ name: 'Cook School', kind: 'workshop', url: SITE }, { fetchPage, ask }); assert.equal(asked, 0, 'website had workshops, so no Claude');
});
test('Claude is asked for the website when none is found, and the site must name the place', async () => {
  const ask = async () => ({ site: SITE, workshops: [{ name: 'Pasta making class', url: SITE + 'classes/pasta' }] });
  const named = { ...pages, [SITE]: '<title>Cook School Rome</title>' };
  const f = async u => (u in named ? { status: 200, headers: { 'content-type': 'text/html' }, body: named[u] } : { status: 404, headers: {}, body: '' });
  assert.equal((await W.find({ name: 'Cook School', kind: 'workshop' }, { fetchPage: f, siteOf: async () => null, ask })).workshops.length, 1);
  const other = { ...named, [SITE]: '<title>Totally different shop</title>' };
  const g = async u => (u in other ? { status: 200, headers: { 'content-type': 'text/html' }, body: other[u] } : { status: 404, headers: {}, body: '' });
  assert.deepEqual(await W.find({ name: 'Cook School', kind: 'workshop' }, { fetchPage: g, siteOf: async () => null, ask }), { workshops: [], checked: true });
});
test('Claude is never asked about eating places, and a Claude failure is retried later', async () => {
  let asked = 0; const ask = async () => { asked++; throw new Error('down'); };
  await W.find({ name: 'Da Enzo', kind: 'food', url: SITE }, { fetchPage: fp2, ask }); assert.equal(asked, 0);
  assert.deepEqual(await W.find({ name: 'Cook School', kind: 'workshop', url: SITE }, { fetchPage: fp2, ask }), { workshops: [], checked: false });
});
test('the default Claude lookup searches the web once, quietly does nothing without a key, and parses JSON', async () => {
  const k = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  assert.equal(await W.claudeAsk({ name: 'X', kind: 'workshop', city: 'rome' }), null);
  process.env.ANTHROPIC_API_KEY = 'x'; let sent;
  W.setClient(() => ({ beta: { messages: { create: async p => { sent = p; return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok {"site":"https://a.example/","workshops":[{"name":"A class","url":"https://a.example/c"}]}' }] }; } } } }));
  try { const j = await W.claudeAsk({ name: 'Cook School', kind: 'workshop', city: 'rome', url: SITE }); assert.equal(j.workshops.length, 1);
    assert.ok(sent.tools.some(t => t.type === 'web_search_20260318')); assert.match(JSON.stringify(sent.messages), /Cook School/);
  } finally { W.setClient(null); if (k === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = k; }
});

// The website can't be read by us (blocks bots, errors, times out): Claude still searches.
const blocked = async () => ({ status: 403, headers: {}, body: '' });
const throws = async () => { throw new Error('timeout'); };
test('when the website cannot be read, Claude still searches and its same-site links are kept', async () => {
  for (const fp of [blocked, throws]) {
    let asked = 0;
    const ask = async () => { asked++; return { site: SITE, workshops: [{ name: 'Pasta making class', url: SITE + 'classes/pasta' }, { name: 'Fake', url: 'https://evil.example/x' }, { name: 'Bad', url: 'http://www.cookschool.example/a' }, { name: 'Bad2', url: 'javascript:x' }] }; };
    const r = await W.find({ name: 'Cook School', kind: 'workshop', url: SITE }, { fetchPage: fp, ask });
    assert.equal(asked, 1);
    assert.deepEqual(r, { workshops: [{ name: 'Pasta making class', url: SITE + 'classes/pasta' }], checked: true });
  }
});
test('when the website cannot be read and Claude finds nothing, it is retried later', async () => {
  assert.deepEqual(await W.find({ name: 'Cook School', kind: 'workshop', url: SITE }, { fetchPage: blocked, ask: async () => ({ site: '', workshops: [] }) }), { workshops: [], checked: false });
  assert.deepEqual(await W.find({ name: 'Cook School', kind: 'workshop', url: SITE }, { fetchPage: blocked, ask: async () => null }), { workshops: [], checked: false });
});
test('an unreadable website never lets Claude save links on another site', async () => {
  const ask = async () => ({ site: 'https://evil.example/', workshops: [{ name: 'Evil class', url: 'https://evil.example/c' }] });
  assert.deepEqual((await W.find({ name: 'Cook School', kind: 'workshop', url: SITE }, { fetchPage: blocked, ask })).workshops, []);
});

test('find reads the website already saved by /api/details before asking Geoapify again', async () => {
  const calls = [];
  const fetchPage = async () => ({ status: 200, headers: { 'content-type': 'text/html' }, body: '<a href="/classes/pottery">Pottery workshop</a>' });
  const r = await W.find({ name: 'Cook School', kind: 'workshop', lat: 1, lon: 2, cid: 'rome', name_key: 'cookschool' }, { fetchPage, savedSite: async (c, k) => (calls.push('saved:' + c + ':' + k), SITE), siteOf: async () => { calls.push('geo'); return null; } });
  assert.deepEqual(calls, ['saved:rome:cookschool'], 'Geoapify not called');
  assert.equal(r.checked, true);
  const none = await W.find({ name: 'Cook School', kind: 'workshop', lat: 1, lon: 2, cid: 'rome', name_key: 'cookschool' }, { fetchPage, savedSite: async () => null, siteOf: async () => { calls.push('geo'); return SITE; } });
  assert.ok(calls.includes('geo'), 'no saved website: Geoapify is still asked');
  assert.equal(none.checked, true);
});
