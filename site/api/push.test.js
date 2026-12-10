const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('./push.js');

const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
const ENV = { VAPID_PUBLIC_KEY: 'BPub', VAPID_PRIVATE_KEY: 'priv', PLACES_KEY: 'pk', CRON_SECRET: 'c'.repeat(32) };
const TOKEN = 'Bearer ' + 'a'.repeat(40);
const sub = e => ({ endpoint: e, p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) });

// Fakes Supabase (claim/drop/user) and the push library; records what was sent.
async function call(req, { claim = [], sendFails = {}, env = ENV, user = true } = {}) {
  const saved = global.fetch, rpcs = [], sent = [];
  global.fetch = async (u, o) => {
    if (/\/auth\/v1\/user$/.test(u)) return { ok: user, status: user ? 200 : 401, json: async () => ({ id: '00000000-0000-4000-8000-000000000001' }) };
    const name = /rpc\/(\w+)/.exec(u)[1]; rpcs.push([name, JSON.parse(o.body), o.headers.Authorization]);
    return { ok: true, status: 200, json: async () => (name === 'push_claim' ? claim : null) };
  };
  const wp = { setVapidDetails() {}, async sendNotification(s, payload, opts) {
    if (sendFails[s.endpoint]) throw Object.assign(new Error('x'), { statusCode: sendFails[s.endpoint] });
    sent.push({ to: s.endpoint, msg: JSON.parse(payload), opts }); } };
  const r = res();
  try { await P.handler({ headers: {}, query: {}, ...req }, r, env, wp); } finally { global.fetch = saved; }
  return { r, rpcs, sent };
}

test('message: short plain text for each kind, never HTML, no trip details beyond the city', () => {
  assert.equal(P.message({ kind: 'built', who: 'Sam', city: 'lisbon' }).body, 'Sam made the Lisbon itinerary');
  assert.equal(P.message({ kind: 'picked', who: 'Sam', city: 'paris' }).body, 'Sam finished choosing places for Paris');
  assert.equal(P.message({ kind: 'friend', who: 'Lee' }).body, 'Lee sent you a friend request');
  assert.equal(P.message({ kind: 'friend', who: 'Lee' }).url, '/#friends');
  assert.equal(P.message({ kind: 'invite', who: 'Lee', city: 'rome' }).body, 'Lee invited you on a trip to Rome');
  assert.equal(P.message({ kind: 'remind', city: 'rome' }).body, 'Your Rome trip starts tomorrow. Have a great time!');
  assert.equal(P.message({ kind: 'nope' }), null);
  const odd = P.message({ kind: 'left', who: 'Ev\u0000il\n<b>' + 'x'.repeat(60), city: 'Paris"><' });
  assert.doesNotMatch(odd.body, /[\u0000-\u001f]/); assert.ok(odd.body.length <= 120);
  assert.equal(odd.title, 'Traveller');
});

test('GET returns only the public key, and says when push isn’t set up', async () => {
  const { r } = await call({ method: 'GET' });
  assert.equal(r.code, 200); assert.deepEqual(r.body, { key: 'BPub' });
  assert.equal((await call({ method: 'GET' }, { env: {} })).r.code, 503);
});

test('POST needs a signed-in traveller, then sends each claimed alert to every device and drops gone ones', async () => {
  assert.equal((await call({ method: 'POST' })).r.code, 401);
  assert.equal((await call({ method: 'POST', headers: { authorization: TOKEN } }, { user: false })).r.code, 401);
  const claim = [{ msg: { kind: 'built', who: 'Sam', city: 'lisbon' }, subs: [sub('https://fcm.googleapis.com/a'), sub('https://web.push.apple.com/b')] },
    { msg: { kind: 'friend', who: 'Lee' }, subs: [sub('https://fcm.googleapis.com/gone')] }];
  const { r, rpcs, sent } = await call({ method: 'POST', headers: { authorization: TOKEN } }, { claim, sendFails: { 'https://fcm.googleapis.com/gone': 410 } });
  assert.equal(r.code, 200); assert.deepEqual(r.body, { sent: 2 });
  assert.equal(r.h['Cache-Control'], 'no-store');
  assert.deepEqual(sent.map(s => s.to), ['https://fcm.googleapis.com/a', 'https://web.push.apple.com/b']);
  assert.equal(sent[0].msg.body, 'Sam made the Lisbon itinerary');
  assert.ok(sent[0].opts.TTL > 0);
  const claimCall = rpcs.find(x => x[0] === 'push_claim');
  assert.equal(claimCall[1].remind, false); assert.match(claimCall[1].k, /^[0-9a-f]{64}$/, 'derived db key, never PLACES_KEY itself');
  assert.equal(claimCall[2], undefined, 'claims as the server, not as the traveller');
  assert.deepEqual(rpcs.find(x => x[0] === 'push_drop')[1].endpoints, ['https://fcm.googleapis.com/gone']);
});

test('never posts to a non-push-service address, even if the database returned one', async () => {
  const { sent } = await call({ method: 'POST', headers: { authorization: TOKEN } }, { claim: [{ msg: { kind: 'friend', who: 'x' }, subs: [sub('https://169.254.169.254/latest'), sub('http://fcm.googleapis.com/a')] }] });
  assert.equal(sent.length, 0);
});

test('the daily reminder run needs Vercel’s cron secret', async () => {
  assert.equal((await call({ method: 'GET', query: { do: 'remind' }, headers: { authorization: 'Bearer wrong' } })).r.code, 401);
  assert.equal((await call({ method: 'GET', query: { do: 'remind' }, headers: { authorization: 'Bearer ' + ENV.CRON_SECRET } }, { env: { ...ENV, CRON_SECRET: '' } })).r.code, 401, 'no secret set means no run');
  const { r, rpcs } = await call({ method: 'GET', query: { do: 'remind' }, headers: { authorization: 'Bearer ' + ENV.CRON_SECRET } }, { claim: [{ msg: { kind: 'remind', city: 'rome' }, subs: [sub('https://fcm.googleapis.com/a')] }] });
  assert.equal(r.code, 200); assert.equal(rpcs[0][1].remind, true);
});

test('other methods are refused', async () => {
  assert.equal((await call({ method: 'DELETE' })).r.code, 405);
});

test('message: flight reminder uses only a validated flight number, airport and time', () => {
  const m = P.message({ kind: 'flight', flight: 'BA 548', to: 'FCO', time: '09:15' });
  assert.equal(m.body, 'Your flight BA 548 to FCO leaves tomorrow at 09:15. Safe travels!');
  assert.equal(m.url, '/#home'); assert.equal(m.tag, 'flight');
  assert.equal(P.message({ kind: 'flight', to: 'FCO' }).body, 'Your flight to FCO leaves tomorrow. Safe travels!');
  const bad = P.message({ kind: 'flight', flight: '<b>x', to: 'F<>', time: 'soon' });
  assert.equal(bad.body, 'Your flight leaves tomorrow. Safe travels!');
});

test('message: a What\u2019s new post shows its title as plain text and opens home', () => {
  const m = P.message({ kind: 'update', title: 'Flights are here' });
  assert.equal(m.body, 'New on Traveller: Flights are here');
  assert.equal(m.url, '/#home'); assert.equal(m.tag, 'update');
  const odd = P.message({ kind: 'update', title: '<b>Hi\u0000</b>' + 'x'.repeat(200) });
  assert.ok(!/[<>\u0000]/.test(odd.body) && odd.body.length <= 120);
  assert.equal(P.message({ kind: 'update' }).body, 'New on Traveller: there is something new to see');
});
