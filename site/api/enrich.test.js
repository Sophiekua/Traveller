const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('./enrich.js');

const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
const req = (body, token = 'eyJhbGciOiJIUzI1NiJ9.test.sig', ip = '1.1.1.' + Math.random()) => ({ method: 'POST', body: { ...body }, headers: { authorization: 'Bearer ' + token, 'x-forwarded-for': ip } });
const env = (fn) => async () => { const k = process.env.ANTHROPIC_API_KEY; process.env.ANTHROPIC_API_KEY = 'test-key'; const f = global.fetch;
  global.fetch = async u => ({ ok: true, status: 200, json: async () => (String(u).endsWith('/rpc/use_claude') ? { ok: true, left: 5 } : { id: 'user-1' }) });
  try { await fn(); } finally { global.fetch = f; if (k === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = k; E.makeClient = E.realClient; } };
const reply = (text, extra = {}) => ({ stop_reason: 'end_turn', content: [{ type: 'web_search_tool_result', content: [] }, { type: 'text', text }], ...extra });

test('enrich looks a place up with Claude and returns checked details', env(async () => {
  let sent;
  E.makeClient = () => ({ beta: { messages: { create: async p => { sent = p; return reply('Here you go: {"found":true,"name":"Pizzarium","kind":"food","lat":41.907,"lon":12.447,"cost":"€6","note":"Roman pizza by the slice","area":"Prati","vibes":["Foodie","Bogus"],"url":"https://www.bonci.it"}'); } } } });
  const r = res(); await E(req({ c: 'rome', name: 'Pizzarium', url: 'https://www.bonci.it' }), r);
  assert.equal(r.code, 200);
  assert.deepEqual(r.body.place, { name: 'Pizzarium', kind: 'food', lat: 41.907, lon: 12.447, url: 'https://www.bonci.it', cost: '€6', note: 'Roman pizza by the slice', area: 'Prati', vibes: ['Foodie'] });
  assert.equal(sent.model, 'claude-sonnet-5-5');
  assert.ok(sent.tools.some(t => t.type === 'web_search_20260318'));
  assert.match(JSON.stringify(sent.messages), /Pizzarium/); assert.match(JSON.stringify(sent.messages), /Rome/);
  assert.equal(r.h['Cache-Control'], 'no-store');
}));

test('enrich says when Claude could not find the place, or it is far from the city', env(async () => {
  E.makeClient = () => ({ beta: { messages: { create: async () => reply('{"found":false}') } } });
  let r = res(); await E(req({ c: 'rome', name: 'Nowhere Cafe' }), r); assert.equal(r.code, 404);
  E.makeClient = () => ({ beta: { messages: { create: async () => reply('{"found":true,"name":"X y","kind":"food","lat":48.8,"lon":2.3}') } } });
  r = res(); await E(req({ c: 'rome', name: 'Xy place' }), r); assert.equal(r.code, 404);
}));

test('enrich continues a paused web search turn', env(async () => {
  let n = 0;
  E.makeClient = () => ({ beta: { messages: { create: async () => (++n === 1 ? { stop_reason: 'pause_turn', content: [{ type: 'server_tool_use' }] } : reply('{"found":true,"name":"Pizzarium","kind":"food","lat":41.9,"lon":12.45}')) } } });
  const r = res(); await E(req({ c: 'rome', name: 'Pizzarium' }), r);
  assert.equal(n, 2); assert.equal(r.code, 200);
}));

test('enrich needs a signed-in traveller, a known city, a name, and the key set', async () => {
  const k = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  let r = res(); await E(req({ c: 'rome', name: 'Pizzarium' }), r); assert.equal(r.code, 503);
  process.env.ANTHROPIC_API_KEY = 'x'; const f = global.fetch;
  global.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
  try {
    r = res(); await E(req({ c: 'rome', name: 'Pizzarium' }), r); assert.equal(r.code, 401);
    global.fetch = async u => ({ ok: true, status: 200, json: async () => (String(u).endsWith('/rpc/use_claude') ? { ok: true, left: 5 } : { id: 'u2' }) });
    r = res(); await E(req({ c: 'atlantis', name: 'Pizzarium' }), r); assert.equal(r.code, 400);
    r = res(); await E(req({ c: 'rome', name: 'x' }), r); assert.equal(r.code, 400);
    r = res(); await E({ method: 'GET', headers: {} }, r); assert.equal(r.code, 405);
  } finally { global.fetch = f; if (k === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = k; }
});

test('enrich only runs for Traveller Plus members; an old access key does nothing', env(async () => {
  let called = 0; E.makeClient = () => ({ beta: { messages: { create: async () => { called++; return reply('{"found":false}'); } } } });
  global.fetch = async u => ({ ok: true, status: 200, json: async () => (String(u).endsWith('/rpc/use_claude') ? { ok: false, reason: 'plus_only', left: 0 } : { id: 'free-user' }) });
  let r = res(); await E(req({ c: 'rome', name: 'Pizzarium' }), r); assert.equal(r.code, 402); assert.equal(r.body.error, 'locked');
  r = res(); await E(req({ c: 'rome', name: 'Pizzarium', unlock: 'f'.repeat(64) }), r); assert.equal(r.code, 402);
  assert.equal(called, 0, 'Claude is never called while locked');
}));

test('enrich stops when the member has used this month’s Claude requests', env(async () => {
  global.fetch = async u => ({ ok: true, status: 200, json: async () => (String(u).endsWith('/rpc/use_claude') ? { ok: false, reason: 'month_cap', left: 0 } : { id: 'cap-user' }) });
  const r = res(); await E(req({ c: 'rome', name: 'Pizzarium' }), r); assert.equal(r.code, 429); assert.equal(r.body.error, 'month_cap');
}));

test('enrich limits each traveller to 15 look-ups an hour', env(async () => {
  global.fetch = async u => ({ ok: true, status: 200, json: async () => (String(u).endsWith('/rpc/use_claude') ? { ok: true, left: 5 } : { id: 'busy-user' }) });
  E.makeClient = () => ({ beta: { messages: { create: async () => reply('{"found":false}') } } });
  let last; for (let i = 0; i < 16; i++) { last = res(); await E(req({ c: 'rome', name: 'Place ' + i }), last); }
  assert.equal(last.code, 429);
}));

test('Traveller Plus members get in without an access key; the plan is checked as them', async () => {
  const k = process.env.ANTHROPIC_API_KEY; process.env.ANTHROPIC_API_KEY = 'test-key'; const f = global.fetch, seen = [];
  global.fetch = async (u, o) => { seen.push({ u, o }); return { ok: true, status: 200, json: async () => u.endsWith('/rpc/use_claude') ? { ok: true, left: 5 } : { id: 'plus-user' } }; };
  E.makeClient = () => ({ beta: { messages: { create: async () => reply('{"found":false}') } } });
  try {
    const r = res(); await E(req({ c: 'rome', name: 'Pizzarium', unlock: undefined }), r);
    assert.notEqual(r.code, 402);
    const plan = seen.find(s => s.u.endsWith('/rpc/use_claude'));
    assert.equal(plan.o.headers.Authorization, 'Bearer eyJhbGciOiJIUzI1NiJ9.test.sig');
  } finally { global.fetch = f; if (k === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = k; E.makeClient = E.realClient; }
});

test('a look-up that finds nothing gives the Claude request back, and a paused one keeps its container', async () => {
  const k = process.env.ANTHROPIC_API_KEY, f = global.fetch, refunds = [], sent = []; process.env.ANTHROPIC_API_KEY = 'test-key';
  global.fetch = async (u, init) => { if (String(u).endsWith('/rpc/refund_claude')) refunds.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => (String(u).endsWith('/rpc/use_claude') ? { ok: true, left: 5 } : { id: 'refund-user' }) }; };
  const saved = console.error; console.error = () => {};
  try {
    E.makeClient = () => ({ beta: { messages: { create: async () => reply('{"found":false}') } } });
    let r = res(); await E(req({ c: 'rome', name: 'Nowhere Cafe' }), r); assert.equal(r.code, 404);
    E.makeClient = () => ({ beta: { messages: { create: async () => { throw Object.assign(new Error('down'), { status: 529 }); } } } });
    r = res(); await E(req({ c: 'rome', name: 'Nowhere Cafe' }), r); assert.equal(r.code, 502);
    assert.equal(refunds.length, 2); assert.equal(refunds[0].k.length, 64);
    E.makeClient = () => ({ beta: { messages: { create: async p => { sent.push(p); return sent.length === 1 ? { stop_reason: 'pause_turn', container: { id: 'cont_9' }, content: [{ type: 'server_tool_use' }] } : reply('{"found":true,"name":"Pizzarium","kind":"food","lat":41.9,"lon":12.45}'); } } } });
    r = res(); await E(req({ c: 'rome', name: 'Pizzarium' }), r);
    assert.equal(r.code, 200); assert.equal(sent[1].container, 'cont_9'); assert.equal(refunds.length, 2, 'not refunded when it worked');
  } finally { console.error = saved; global.fetch = f; if (k === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = k; E.makeClient = E.realClient; }
});

test('enrich returns the workshops a place runs and saves them under the place', env(async () => {
  const calls = []; const f = global.fetch;
  global.fetch = async (u, o) => { calls.push([String(u), o && o.body]); return f(u, o); };
  E.makeClient = () => ({ beta: { messages: { create: async p => { assert.match(p.messages[0].content, /workshops/); return reply('{"found":true,"name":"Cook School","kind":"workshop","lat":41.9,"lon":12.5,"workshops":[{"name":"Pasta making","url":"https://cook.example/pasta"},{"name":"Bad","url":"javascript:x"}]}'); } } } });
  const r = res(); const save = process.env.PLACES_KEY; process.env.PLACES_KEY = 'k'.repeat(24);
  try { await E(req({ c: 'rome', name: 'Cook School' }), r); } finally { global.fetch = f; if (save === undefined) delete process.env.PLACES_KEY; else process.env.PLACES_KEY = save; }
  assert.deepEqual(r.body.place.workshops, [{ name: 'Pasta making', url: 'https://cook.example/pasta' }, { name: 'Bad' }]);
  assert.ok(calls.some(([u, b]) => u.endsWith('/rpc/place_set_workshops') && /"key":"cookschool"/.test(b) && /Pasta making/.test(b)));
}));
