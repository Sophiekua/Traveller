// Offline mode keeps only the signed-in traveller's own trips, read-only, and wipes them on sign-out.
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('./offline.js');
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, key: i => [...m.keys()][i] || null, get length() { return m.size; }, _m: m }; };
const NOW = Date.parse('2026-12-10T10:00:00Z');
const cap = () => ({
  profile: { id: 'u1', username: 'sam', display_name: 'Sam', location: 'Leeds', style: { vibes: ['Foodie'] }, avatar_path: 'u1/a.png' },
  connections: [{ user_id: 'u2', username: 'kai', display_name: 'Kai', friendship_id: 'f1', status: 'accepted' }, { user_id: 'u9', username: 'zed', display_name: 'Zed', friendship_id: 'f2', status: 'accepted' }],
  profiles: [{ id: 'u2', username: 'kai', display_name: 'Kai', location: 'Oslo', style: { vibes: ['Spa'] }, avatar_path: null }, { id: 'u9', username: 'zed', display_name: 'Zed', location: 'Rome', style: {}, avatar_path: null }],
  trips: [{ id: 't1', owner: 'u1', city: 'lisbon', start_date: '2027-01-01' }],
  members: [{ trip_id: 't1', user_id: 'u2', status: 'joined' }, { trip_id: 'tX', user_id: 'u9', status: 'joined' }],
  checkins: [{ trip_id: 't1', user_id: 'u2', day: 1 }, { trip_id: 'tX', user_id: 'u9', day: 1 }],
  detail: { t1: { votes: [{ option_id: 'o1', user_id: 'u2' }] }, tX: { votes: [{ option_id: 'o2', user_id: 'u9' }] } },
});

test('snapshot keeps only trip-related people and trips, and drops friends’ private profile fields', () => {
  const s = O.buildSnapshot(cap(), 'u1', NOW);
  assert.equal(s.userId, 'u1');
  assert.deepEqual(s.connections.map(c => c.user_id), ['u2'], 'a friend who is not on any trip is not kept');
  assert.deepEqual(s.profiles, [{ id: 'u2', username: 'kai', display_name: 'Kai', avatar_path: null }]);
  assert.deepEqual(s.members.map(m => m.trip_id), ['t1']);
  assert.deepEqual(s.checkins.map(c => c.trip_id), ['t1']);
  assert.deepEqual(Object.keys(s.detail), ['t1']);
});

test('no snapshot without a profile, trips list or matching user', () => {
  assert.equal(O.buildSnapshot({ ...cap(), profile: null }, 'u1', NOW), null);
  assert.equal(O.buildSnapshot({ ...cap(), trips: null }, 'u1', NOW), null);
  assert.equal(O.buildSnapshot(cap(), 'someone-else', NOW), null, 'never saves a different account’s data');
});

test('save and load round-trip; stale, malformed or foreign-version data is ignored', () => {
  const st = mem(), s = O.buildSnapshot(cap(), 'u1', NOW);
  assert.equal(O.save(st, s), true);
  assert.equal(O.load(st, NOW + 864e5).userId, 'u1');
  assert.equal(O.load(st, NOW + 31 * 864e5), null, 'older than 30 days');
  st.setItem(O.KEY, '{nope'); assert.equal(O.load(st, NOW), null);
  st.setItem(O.KEY, JSON.stringify({ ...s, v: 99 })); assert.equal(O.load(st, NOW), null);
  assert.equal(O.load(mem(), NOW), null);
});

test('save fails quietly when storage is full', () => {
  const st = { setItem() { throw new Error('QuotaExceededError'); }, removeItem() {} };
  assert.equal(O.save(st, O.buildSnapshot(cap(), 'u1', NOW)), false);
});

test('clear removes the snapshot only; clearSession also removes the saved sign-in', () => {
  const st = mem(); st.setItem(O.KEY, '1'); st.setItem('sb-abc-auth-token', 'x'); st.setItem('other', 'y');
  O.clear(st); assert.equal(st.getItem(O.KEY), null); assert.equal(st.getItem('sb-abc-auth-token'), 'x');
  st.setItem(O.KEY, '1'); O.clearSession(st);
  assert.deepEqual([...st._m.keys()], ['other']);
});

test('boot: offline with a saved snapshot opens offline; online never does', () => {
  const st = mem(); O.save(st, O.buildSnapshot(cap(), 'u1', NOW));
  assert.equal(O.boot(st, false, NOW).userId, 'u1');
  assert.equal(O.boot(st, true, NOW), null);
  assert.equal(O.boot(mem(), false, NOW), null);
});

test('replay DB answers reads from the snapshot, filtered by what was asked for', async () => {
  const db = O.makeDB(O.buildSnapshot(cap(), 'u1', NOW), mem());
  assert.equal(db.user.id, 'u1');
  assert.equal((await db.myProfile()).username, 'sam');
  assert.equal((await db.trips()).length, 1);
  assert.equal((await db.members(['t1'])).length, 1);
  assert.equal((await db.members(['nope'])).length, 0);
  assert.deepEqual((await db.profiles(['u2'])).map(p => p.id), ['u2']);
  assert.deepEqual(await db.votes('t1'), [{ option_id: 'o1', user_id: 'u2' }]);
  assert.deepEqual(await db.votes('t2'), []);
  assert.deepEqual(await db.sign(['a']), {});
  assert.deepEqual(await db.tripPhotos(['t1']), []);
});

test('replay DB is read-only: every write, search or other call is refused with a clear error', async () => {
  const db = O.makeDB(O.buildSnapshot(cap(), 'u1', NOW), mem());
  for (const f of ['updateTrip', 'insertTrip', 'vote', 'setGoing', 'signIn', 'searchUsers', 'myPlan', 'placeInfo'])
    await assert.rejects(() => db[f]({}), e => e.offline === true && /offline/i.test(e.message), f);
  assert.equal(db.pushSave, undefined, 'no alerts controls offline');
  assert.equal(db.then, undefined);
});

test('signing out offline wipes the snapshot and the saved sign-in', async () => {
  const st = mem(); st.setItem(O.KEY, '1'); st.setItem('sb-x-auth-token', 't');
  await O.makeDB(O.buildSnapshot(cap(), 'u1', NOW), st).signOut();
  assert.equal(st.length, 0);
});

test('recorder captures reads, applies trip edits, saves once, and ignores other accounts', async () => {
  const st = mem(), c = cap();
  const real = { user: { id: 'u1' }, myProfile: async () => c.profile, connections: async () => c.connections, profiles: async () => c.profiles, trips: async () => c.trips,
    members: async () => c.members, checkins: async () => c.checkins, votes: async () => c.detail.t1.votes,
    updateTrip: async (id, p) => ({ ...c.trips[0], ...p }), insertTrip: async r => ({ id: 't2', ...r }), deleteTrips: async () => null };
  const rec = O.record(real, st, () => NOW);
  await real.myProfile(); await real.connections(); await real.profiles(['u2']); await real.trips(); await real.members(['t1']); await real.checkins(['u1']); await real.votes('t1');
  await real.updateTrip('t1', { city: 'porto' }); await real.insertTrip({ owner: 'u1', city: 'rome' }); await real.deleteTrips(['t2']);
  rec.flush();
  const s = O.load(st, NOW);
  assert.equal(s.trips.length, 1); assert.equal(s.trips[0].city, 'porto', 'edits stay in the snapshot');
  assert.deepEqual(s.detail.t1.votes.length, 1);
  real.user = { id: 'u7' }; await real.trips(); rec.flush();
  assert.equal(O.load(st, NOW).userId, 'u1', 'a different signed-in account never overwrites or mixes in');
});

test('banner words: offline, offline from the start, and back online', () => {
  assert.equal(O.banner({ online: true, offlineBoot: false }), null);
  const a = O.banner({ online: false, offlineBoot: false });
  assert.match(a.text, /offline/i); assert.equal(a.button, null);
  const b = O.banner({ online: false, offlineBoot: true, savedAt: NOW, now: NOW + 3 * 36e5 });
  assert.match(b.text, /read-only|view/i); assert.match(b.text, /3 hours ago/);
  const c = O.banner({ online: true, offlineBoot: true });
  assert.match(c.text, /back online/i); assert.equal(c.button, 'Reload');
});

test('ago is human and never negative', () => {
  assert.equal(O.ago(NOW, NOW), 'just now');
  assert.equal(O.ago(NOW - 5 * 6e4, NOW), '5 minutes ago');
  assert.equal(O.ago(NOW - 36e5, NOW), '1 hour ago');
  assert.equal(O.ago(NOW - 2 * 864e5, NOW), '2 days ago');
  assert.equal(O.ago(NOW + 1e6, NOW), 'just now');
});
