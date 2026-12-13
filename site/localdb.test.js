// Tests for the in-browser data layer used by the Claude demo (same interface as db.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeLocalDB } = require('./localdb.js');

const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; };
const ACCT = { email: 'me@example.com', password: 'secret123', username: 'new.me', display: 'New Me' };

test('starts signed out with no data', async () => {
  const db = makeLocalDB(memStore());
  assert.equal(await db.session(), null);
});

test('sign up creates a profile and signs in straight away', async () => {
  const db = makeLocalDB(memStore()), events = [];
  db.onAuth(e => events.push(e));
  const r = await db.signUp(ACCT);
  assert.ok(r.session);
  assert.deepEqual(events, ['SIGNED_IN']);
  const p = await db.myProfile();
  assert.equal(p.username, 'new.me');
  assert.equal(p.display_name, 'New Me');
  assert.deepEqual(await db.trips(), []);
  assert.deepEqual(await db.connections(), []);
});

test('usernames must be valid and free, sample people included', async () => {
  const db = makeLocalDB(memStore());
  assert.equal(await db.usernameFree('mia_travels'), false);
  assert.equal(await db.usernameFree('No Caps!'), false);
  assert.equal(await db.usernameFree('new.me'), true);
});

test('account survives a reload and needs the right password', async () => {
  const store = memStore();
  await makeLocalDB(store).signUp(ACCT);
  const again = makeLocalDB(store);
  assert.ok(await again.session());
  await again.signOut();
  await assert.rejects(again.signIn(ACCT.email, 'wrong-pass'));
  await again.signIn(ACCT.email, ACCT.password);
  assert.equal((await again.myProfile()).username, 'new.me');
});

test('friend search finds sample people; a request is accepted and they show as friends', async () => {
  const db = makeLocalDB(memStore());
  await db.signUp(ACCT);
  const found = await db.searchUsers('mia');
  assert.equal(found[0].username, 'mia_travels');
  assert.deepEqual(await db.searchUsers('mi'), []); // at least 3 characters
  await db.request(found[0].id);
  const cons = await db.connections();
  assert.equal(cons.length, 1);
  assert.equal(cons[0].status, 'accepted');
  const [prof] = await db.profiles([found[0].id]);
  assert.equal(prof.username, 'mia_travels');
  await db.unfriend(cons[0].friendship_id);
  assert.deepEqual(await db.connections(), []);
});

test('trips: insert, update, invite, vote and delete', async () => {
  const db = makeLocalDB(memStore());
  await db.signUp(ACCT);
  const row = await db.insertTrip({ city_id: 'bali', start_date: '2027-01-10', nights: 3, people: 2, prefs: {}, mode: 'walk', max_km: 5, options: [], days: null, guests: [], saved: false });
  assert.ok(row.id);
  assert.equal(row.owner, db.user.id);
  await db.updateTrip(row.id, { saved: true });
  assert.equal((await db.trips())[0].saved, true);
  const mia = (await db.searchUsers('mia'))[0];
  await db.invite(row.id, [mia.id]);
  await db.invite(row.id, [mia.id]); // duplicates ignored
  assert.equal((await db.members([row.id])).length, 1);
  await db.vote(row.id, 'bali-0', true);
  assert.deepEqual(await db.votes(row.id), [{ option_id: 'bali-0', user_id: db.user.id }]);
  await db.vote(row.id, 'bali-0', false);
  assert.deepEqual(await db.votes(row.id), []);
  await db.deleteTrips([row.id]);
  assert.deepEqual(await db.trips(), []);
  assert.deepEqual(await db.members([row.id]), []);
});

test('trips are ordered newest start date first', async () => {
  const db = makeLocalDB(memStore());
  await db.signUp(ACCT);
  const base = { nights: 2, people: 1, prefs: {}, mode: 'walk', max_km: 5, options: [], days: null, guests: [], saved: false };
  await db.insertTrip({ ...base, city_id: 'rome', start_date: '2026-01-01' });
  await db.insertTrip({ ...base, city_id: 'oslo', start_date: '2027-01-01' });
  assert.deepEqual((await db.trips()).map(t => t.city_id), ['oslo', 'rome']);
});

test('profile updates are saved', async () => {
  const db = makeLocalDB(memStore());
  await db.signUp(ACCT);
  await db.updateProfile({ display_name: 'Sam', location: 'Leeds', style: { vibes: ['Foodie'] } });
  const p = await db.myProfile();
  assert.equal(p.display_name, 'Sam');
  assert.deepEqual(p.style, { vibes: ['Foodie'] });
});

test('photo paths sit in the user folder and resolve through sign()', async () => {
  const db = makeLocalDB(memStore(), { objectURL: () => 'blob:x' });
  await db.signUp(ACCT);
  const p = db.photoPath('public', 'jpg');
  assert.match(p, new RegExp('^' + db.user.id + '/public/.+\\.jpg$'));
  await db.upload(p, { type: 'image/jpeg' });
  const to = p.replace('/public/', '/private/');
  await db.move(p, to);
  assert.deepEqual(await db.sign([to, 'missing']), { [to]: 'blob:x' });
  await db.remove([to]);
  assert.deepEqual(await db.sign([to]), {});
});

test('a store that throws (blocked storage) still works in memory', async () => {
  const db = makeLocalDB({ getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } });
  await db.signUp(ACCT);
  assert.equal((await db.myProfile()).username, 'new.me');
});

test('shared places: save, list for the city, no duplicates, delete own', async () => {
  const store = memStore(), db = makeLocalDB(store);
  await db.signUp(ACCT);
  const row = { city_id: 'paris', name: 'Café X', name_key: 'cafex', kind: 'food', lat: 48.8, lon: 2.3, url: 'https://www.timeout.com/x' };
  await db.sharePlaces([row, { ...row }, { ...row, city_id: 'rome', name_key: 'other', name: 'Other' }]);
  const mine = await db.mySharedPlaces('paris');
  assert.equal(mine.length, 1);
  const c = await db.communityPlaces('paris');
  assert.deepEqual(c, [{ name: 'Café X', kind: 'food', lat: 48.8, lon: 2.3, url: 'https://www.timeout.com/x', adders: 1, mine: true }]);
  await db.unsharePlace(mine[0].id);
  assert.equal((await db.communityPlaces('paris')).length, 0);
  const again = makeLocalDB(store); await again.session();
  assert.equal((await again.mySharedPlaces('rome')).length, 1, 'kept after reload');
});

test('shared places live in the one places table: sharing adds the place once, unsharing keeps it', async () => {
  const store = memStore(), db = makeLocalDB(store);
  await db.signUp(ACCT);
  await db.sharePlaces([{ city_id: 'paris', name: 'Café X', name_key: 'cafex', kind: 'food', lat: 48.8, lon: 2.3 }]);
  const p = await db.findPlace('paris', 'cafex'); assert.ok(p, 'in the places table');
  assert.equal(p.listed, false, 'not suggested to everyone until 2 travellers add it');
  const mine = await db.mySharedPlaces('paris'); assert.equal(mine[0].id, p.id);
  await db.unsharePlace(p.id); assert.equal((await db.mySharedPlaces('paris')).length, 0);
  assert.ok(await db.findPlace('paris', 'cafex'), 'the place stays for ratings and photos');
});

test('savePlaces stores places from saved itineraries once and never overwrites details', async () => {
  const db = makeLocalDB(memStore()); await db.signUp(ACCT);
  await db.contributePlace({ city_id: 'rome', name: 'Colosseum', name_key: 'colosseum', kind: 'sight', lat: 41.89, lon: 12.49, cost: '€18' });
  const n = await db.savePlaces([{ city_id: 'rome', name: 'Colosseum', name_key: 'colosseum', kind: 'sight', lat: 41.89, lon: 12.49, cost: '€99' },
    { city_id: 'rome', name: 'Trevi Fountain', name_key: 'trevifountain', kind: 'sight', lat: 41.9, lon: 12.48, url: 'https://foursquare.com/v/t' }]);
  assert.equal(n, 1, 'only the new one counts');
  const rows = await db.listedPlaces('rome');
  assert.equal(rows.find(r => r.name_key === 'colosseum').cost, '€18');
  assert.equal(rows.find(r => r.name_key === 'trevifountain').source, 'api');
});

test('spend feedback: the typical price shows once 2 travellers said what they spent', async () => {
  const st = memStore(), db = makeLocalDB(st);
  for (const u of ['a', 'b']) { await db.signUp({ ...ACCT, email: u + '@example.com', username: 'user.' + u }); await db.signOut(); }
  const P = { city_id: 'paris', name: 'Louvre', name_key: 'louvre', kind: 'sight', lat: 48.86, lon: 2.34 };
  await db.signIn('a@example.com', ACCT.password); const id = await db.ensurePlace(P); await db.spentAt(id, 20); await db.spentAt(id, 18);
  let info = (await db.placeInfo('paris'))[0]; assert.equal(info.paid_n, 1); assert.equal(info.ratings, 0, 'a spend is not a rating'); await db.signOut();
  await db.signIn('b@example.com', ACCT.password); await db.ratePlace(id, 4); await db.spentAt(id, 30);
  info = (await db.placeInfo('paris'))[0]; assert.equal(info.paid, 24); assert.equal(info.paid_n, 2); assert.equal(info.rating, 4);
  await db.spentAt(id, null); assert.equal((await db.placeInfo('paris'))[0].paid_n, 1, 'cleared');
  assert.equal((await db.placeInfo('paris'))[0].rating, 4, 'clearing a spend keeps the rating');
});

test('start() makes a browser-only account with a placeholder username, once', async () => {
  const store = memStore(), db = makeLocalDB(store), events = [];
  db.onAuth(e => events.push(e));
  await db.start();
  const p = await db.myProfile();
  assert.match(p.username, /^traveller\d{4}$/);
  assert.deepEqual(events, ['SIGNED_IN']);
  await db.start();
  assert.equal((await db.myProfile()).id, p.id);
  const again = makeLocalDB(store); await again.start();
  assert.equal((await again.myProfile()).id, p.id);
});

test('setUsername checks the format and that nobody else has it', async () => {
  const db = makeLocalDB(memStore());
  await db.start();
  await assert.rejects(db.setUsername('no spaces'), /3 to 20/);
  await assert.rejects(db.setUsername('mia_travels'), /taken/);
  await db.setUsername('Sk.Travels');
  assert.equal((await db.myProfile()).username, 'sk.travels');
  await db.setUsername('sk.travels');
});

test('members say whether they are going to each stop, and can change or clear it', async () => {
  const db = makeLocalDB(memStore()); await db.signUp(ACCT);
  const t = await db.insertTrip({ city_id: 'rome', start_date: '2030-01-01', nights: 2, people: 1, prefs: {}, mode: 'walk', max_km: 5, options: [], days: null, guests: [], saved: false });
  await db.setGoing(t.id, 'rome-1', true); await db.setGoing(t.id, 'rome-2', false);
  assert.deepEqual(await db.attendance(t.id), [{ item_id: 'rome-1', user_id: db.user.id, going: true }, { item_id: 'rome-2', user_id: db.user.id, going: false }]);
  await db.setGoing(t.id, 'rome-1', null);
  assert.deepEqual((await db.attendance(t.id)).map(a => a.item_id), ['rome-2']);
});

test('group trips: picks done, member places and notices', async () => {
  const st = memStore(), owner = makeLocalDB(st); await owner.signUp(ACCT);
  const t = await owner.insertTrip({ city_id: 'rome', start_date: '2030-01-01', nights: 2, people: 2, prefs: {}, mode: 'walk', max_km: 5, options: [], days: null, guests: [], saved: false });
  await owner.addMemberOptions(t.id, [{ id: 'rome-123', name: 'Pottery', kind: 'workshop', lat: 41.9, lon: 12.5, blurb: '' }]);
  assert.deepEqual((await owner.memberOptions(t.id)).map(o => o.name), ['Pottery']);
  await owner.notify(t.id, [owner.user.id, 'someone-else'], 'built');
  assert.deepEqual(await owner.notices(), [], 'you never notify yourself');
});

test('a member marks picks done and the owner is told; the owner tells everyone when the itinerary is made', async () => {
  const st = memStore(), db = makeLocalDB(st);
  await db.signUp({ ...ACCT, email: 'b@example.com', username: 'member.b' }); const memberId = db.user.id; await db.signOut();
  await db.signUp(ACCT); const ownerId = db.user.id;
  const t = await db.insertTrip({ city_id: 'rome', start_date: '2030-01-01', nights: 2, people: 2, prefs: {}, mode: 'walk', max_km: 5, options: [], days: null, guests: [], saved: false });
  await db.invite(t.id, [memberId]); await db.signOut();
  await db.signIn('b@example.com', ACCT.password); await db.join(t.id);
  await db.markPicked(t.id, true); await db.notify(t.id, [ownerId], 'picked');
  await db.addMemberOptions(t.id, [{ id: 'rome-1', name: 'Gelato', kind: 'food', lat: 41.9, lon: 12.5, blurb: '' }]);
  await db.signOut(); await db.signIn(ACCT.email, ACCT.password);
  assert.ok((await db.members([t.id]))[0].picked_at, 'owner sees the member is done');
  const n = await db.notices(); assert.equal(n.length, 1); assert.equal(n[0].kind, 'picked'); assert.equal(n[0].actor, memberId);
  assert.deepEqual((await db.memberOptions(t.id)).map(o => o.added_by), [memberId]);
  await db.readNotices([n[0].id]); assert.deepEqual(await db.notices(), []);
  await db.notify(t.id, [memberId], 'built'); await db.signOut(); await db.signIn('b@example.com', ACCT.password);
  assert.equal((await db.notices())[0].kind, 'built');
});

test('a member asks to remove a stop; only the owner can clear everyone’s requests', async () => {
  const st = memStore(), db = makeLocalDB(st);
  await db.signUp({ ...ACCT, email: 'b@example.com', username: 'member.b' }); const memberId = db.user.id; await db.signOut();
  await db.signUp(ACCT); const ownerId = db.user.id;
  const t = await db.insertTrip({ city_id: 'rome', start_date: '2030-01-01', nights: 2, people: 2, prefs: {}, mode: 'walk', max_km: 5, options: [], days: null, guests: [], saved: false });
  await db.invite(t.id, [memberId]); await db.askRemove(t.id, 'rome-2'); await db.signOut();
  await db.signIn('b@example.com', ACCT.password); await db.join(t.id);
  await db.askRemove(t.id, 'rome-1'); await db.askRemove(t.id, 'rome-1'); await db.notify(t.id, [ownerId], 'remove');
  await db.clearRemoval(t.id, 'rome-2');
  assert.deepEqual((await db.removals(t.id)).map(r => r.item_id).sort(), ['rome-1', 'rome-2'], 'no duplicates, and a member can’t clear the owner’s');
  await db.signOut(); await db.signIn(ACCT.email, ACCT.password);
  assert.equal((await db.notices())[0].kind, 'remove');
  await db.clearRemoval(t.id, 'rome-1');
  assert.deepEqual((await db.removals(t.id)).map(r => r.item_id), ['rome-2']);
});

test('places database: one place per city and name, averaged ratings, public photos, hidden after 3 reports', async () => {
  const st = memStore(), db = makeLocalDB(st); const accts = ['a', 'b', 'c', 'd'];
  const ids = [];
  for (const u of accts) { await db.signUp({ ...ACCT, email: u + '@example.com', username: 'user.' + u }); ids.push(db.user.id); await db.signOut(); }
  const P = { city_id: 'paris', name: 'Louvre', name_key: 'louvre', kind: 'sight', lat: 48.86, lon: 2.34 };
  await db.signIn('a@example.com', ACCT.password); const id = await db.ensurePlace(P); await db.ratePlace(id, 5); await db.ratePlace(id, 4);
  await db.addPlacePhoto(id, 'x/everyone/1.jpg', 'data:image/jpeg;base64,AAAA'); await db.signOut();
  await db.signIn('b@example.com', ACCT.password); assert.equal(await db.ensurePlace(P), id, 'same place, not a copy'); await db.ratePlace(id, 3);
  let info = await db.placeInfo('paris'); assert.equal(info[0].rating, 3.5); assert.equal(info[0].ratings, 2); assert.equal(info[0].photos.length, 1);
  const ph = info[0].photos[0].id; await db.reportPhoto(ph); await db.reportPhoto(ph); await db.signOut();
  await db.signIn('c@example.com', ACCT.password); await db.reportPhoto(ph); await db.signOut();
  await db.signIn('d@example.com', ACCT.password); assert.equal((await db.placeInfo('paris'))[0].photos.length, 1, 'two different people reported so far');
  await db.reportPhoto(ph); assert.equal((await db.placeInfo('paris'))[0].photos.length, 0, 'hidden after 3 different people');
  assert.deepEqual(await db.placeInfo('rome'), []);
});

test('members can save a rebuilt itinerary and leave a group; outsiders cannot', async () => {
  const st = memStore(), db = makeLocalDB(st);
  await db.signUp({ ...ACCT, email: 'b@example.com', username: 'member.b' }); const memberId = db.user.id; await db.signOut();
  await db.signUp({ ...ACCT, email: 'c@example.com', username: 'outsider.c' }); await db.signOut();
  await db.signUp(ACCT);
  const t = await db.insertTrip({ city_id: 'rome', start_date: '2030-01-01', nights: 2, people: 2, prefs: { budget: 1 }, mode: 'walk', max_km: 5, options: [], days: [[]], guests: [], saved: false });
  await db.invite(t.id, [memberId]); await db.signOut();
  await db.signIn('c@example.com', ACCT.password); await assert.rejects(db.setDays(t.id, [[{ id: 'x' }]], 'abc'), /Only people/); await db.signOut();
  await db.signIn('b@example.com', ACCT.password); await assert.rejects(db.setDays(t.id, [[]], 'abc'), /Only people/, 'must join first');
  await db.join(t.id); await db.vote(t.id, 'rome-1', true); await db.setDays(t.id, [[{ id: 'rome-1' }]], 'abc');
  const R = () => JSON.parse(st.getItem('traveller-demo-v1')); let row = R().trips.find(x => x.id === t.id); assert.deepEqual(row.days, [[{ id: 'rome-1' }]]); assert.deepEqual(row.prefs, { budget: 1, sig: 'abc' }, 'other settings kept');
  await db.leave(t.id);
  row = R(); assert.equal(row.members.some(m => m.user_id === memberId), false); assert.equal(row.votes.some(v => v.user_id === memberId), false, 'their votes go too');
});

test('members can move stops but not add or remove them, and share where they are staying', async () => {
  const st = memStore(), db = makeLocalDB(st);
  await db.signUp({ ...ACCT, email: 'b@example.com', username: 'member.b' }); const memberId = db.user.id; await db.signOut();
  await db.signUp({ ...ACCT, email: 'c@example.com', username: 'outsider.c' }); await db.signOut();
  await db.signUp(ACCT); const ownerId = db.user.id;
  const t = await db.insertTrip({ city_id: 'rome', start_date: '2030-01-01', nights: 2, people: 2, prefs: {}, mode: 'walk', max_km: 5, options: [], days: [[{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], [{ id: 'c', name: 'C' }]], guests: [], saved: false });
  await db.setStay(t.id, 'rome', { text: 'Hotel Roma', lat: 41.9, lon: 12.5, label: 'Via Roma' });
  await db.invite(t.id, [memberId]); await db.signOut();
  await db.signIn('c@example.com', ACCT.password);
  await assert.rejects(db.moveDays(t.id, [['a', 'b'], ['c']]), /Only people/);
  await assert.rejects(db.setStay(t.id, 'rome', { text: 'Hi' }), /Only people/);
  assert.deepEqual(await db.stays(t.id), []);
  await db.signOut();
  await db.signIn('b@example.com', ACCT.password); await db.join(t.id);
  const moved = await db.moveDays(t.id, [['c'], ['b', 'a']]);
  assert.deepEqual(moved, [[{ id: 'c', name: 'C' }], [{ id: 'b', name: 'B' }, { id: 'a', name: 'A' }]]);
  await assert.rejects(db.moveDays(t.id, [['c'], ['b']]), /only be moved/);
  await db.setStay(t.id, 'rome', { text: 'Trastevere flat', lat: 41.88, lon: 12.47 });
  await db.setStay(t.id, 'rome', { text: 'Trastevere flat', lat: 41.881, lon: 12.47 });
  await assert.rejects(db.setStay(t.id, 'rome', { text: '' }), /Type where/);
  await assert.rejects(db.setStay(t.id, '../x', { text: 'x' }), /not valid/);
  const all = await db.stays(t.id);
  assert.equal(all.length, 2);
  assert.deepEqual(all.find(s => s.user_id === memberId), { trip_id: t.id, user_id: memberId, stop_id: 'rome', text: 'Trastevere flat', lat: 41.881, lon: 12.47, label: null });
  assert.equal(all.find(s => s.user_id === ownerId).text, 'Hotel Roma');
  await db.clearStay(t.id, 'rome'); assert.equal((await db.stays(t.id)).length, 1);
});

test('members can add rest stops (visiting family, free time...) but only the fixed kinds', async () => {
  const st = memStore(), db = makeLocalDB(st);
  await db.signUp({ ...ACCT, email: 'b@example.com', username: 'member.b' }); const memberId = db.user.id; await db.signOut();
  await db.signUp({ ...ACCT, email: 'c@example.com', username: 'outsider.c' }); await db.signOut();
  await db.signUp(ACCT);
  const t = await db.insertTrip({ city_id: 'rome', start_date: '2030-01-01', nights: 2, people: 2, prefs: {}, mode: 'walk', max_km: 5, options: [], days: [[{ id: 'a', name: 'A' }], [{ id: 'c', name: 'C' }]], guests: [], saved: false });
  await db.invite(t.id, [memberId]); await db.signOut();
  await db.signIn('c@example.com', ACCT.password);
  await assert.rejects(db.addRest(t.id, 0, 'family', 41.9, 12.5), /Only people/);
  await db.signOut();
  await db.signIn('b@example.com', ACCT.password); await db.join(t.id);
  const days = await db.addRest(t.id, 1, 'family', 41.9, 12.5);
  assert.deepEqual(days[1][1], { id: 'rest-family-1', name: 'Visiting family', kind: 'rest', rest: true, lat: 41.9, lon: 12.5 });
  assert.equal((await db.addRest(t.id, 1, 'family', 41.9, 12.5))[1][2].id, 'rest-family-2', 'ids stay unique');
  await assert.rejects(db.addRest(t.id, 0, 'bogus', 41.9, 12.5), /not valid/);
  await assert.rejects(db.addRest(t.id, 0, '__proto__', 41.9, 12.5), /not valid/);
  await assert.rejects(db.addRest(t.id, 5, 'free', 41.9, 12.5), /not valid/);
  await assert.rejects(db.addRest(t.id, 0, 'free', NaN, 12.5), /not valid/);
  await assert.rejects(db.addRest(t.id, 0, 'free', 91, 12.5), /not valid/);
});

test('people check in a finished day; future days are refused; friends can read check-ins', async () => {
  const st = memStore(), db = makeLocalDB(st);
  await db.signUp({ ...ACCT, email: 'b@example.com', username: 'member.b' }); const memberId = db.user.id; await db.signOut();
  await db.signUp(ACCT);
  const t = await db.insertTrip({ city_id: 'rome', start_date: '2020-01-01', nights: 2, people: 2, prefs: {}, mode: 'walk', max_km: 5, options: [], days: [[{ id: 'a' }], [], []], guests: [], saved: false });
  const f = await db.insertTrip({ city_id: 'rome', start_date: '2999-01-01', nights: 2, people: 1, prefs: {}, mode: 'walk', max_km: 5, options: [], days: [[]], guests: [], saved: false });
  await db.saveCheckin(t.id, 0, { went: ['a'], extra: [{ name: 'Gelato', kind: 'food' }] });
  await db.saveCheckin(t.id, 0, { went: [], extra: [] });
  await assert.rejects(db.saveCheckin(f.id, 0, { went: [], extra: [] }), /hasn’t happened/);
  await assert.rejects(db.saveCheckin(t.id, 99, { went: [], extra: [] }), /not valid/);
  let mine = await db.checkins([db.user.id]); assert.equal(mine.length, 1); assert.deepEqual(mine[0].went, []);
  await db.invite(t.id, [memberId]); await db.signOut();
  await db.signIn('b@example.com', ACCT.password);
  await assert.rejects(db.saveCheckin(t.id, 1, { went: [], extra: [] }), /Only people/, 'must join first');
  await db.join(t.id); await db.saveCheckin(t.id, 1, { went: [], extra: [{ name: 'Museum', kind: 'sight' }] });
  assert.equal((await db.checkins([memberId])).length, 1);
});

test('group members add their own trip photos; private ones stay theirs', async () => {
  const st = memStore(), db = makeLocalDB(st);
  await db.signUp({ ...ACCT, email: 'b@example.com', username: 'bee' }); const memberId = db.user.id; await db.signOut();
  await db.signUp(ACCT);
  const t = await db.insertTrip({ city_id: 'rome', start_date: '2020-01-01', nights: 2, people: 2, prefs: {}, mode: 'walk', max_km: 5, options: [], days: [[{ id: 'a' }], [], []], guests: [], saved: false });
  await db.invite(t.id, [memberId]); await db.signOut();
  await db.signIn('b@example.com', ACCT.password);
  const pub = db.photoPath('public', 'jpg'), priv = db.photoPath('private', 'jpg');
  await assert.rejects(db.addTripPhoto(t.id, 'a', pub), /Only people/, 'must join first');
  await db.join(t.id);
  await db.addTripPhoto(t.id, 'a', pub); await db.addTripPhoto(t.id, 'a', priv);
  await assert.rejects(db.addTripPhoto(t.id, 'bad id!', db.photoPath('public', 'jpg')), /not valid/);
  assert.equal((await db.tripPhotos([t.id])).length, 2);
  const moved = pub.replace('/public/', '/everyone/'); await db.moveTripPhoto(pub, moved);
  await db.signOut(); await db.signIn(ACCT.email, ACCT.password);
  const seen = await db.tripPhotos([t.id]); assert.deepEqual(seen.map(r => r.path), [moved], 'organiser sees shared, not private');
  await assert.rejects(db.removeTripPhoto(moved), /your own/);
  await db.signOut(); await db.signIn('b@example.com', ACCT.password);
  await db.removeTripPhoto(moved); assert.equal((await db.tripPhotos([t.id])).length, 1);
});

test('travellers add places to the shared database once; later adds only fill gaps', async () => {
  const st = memStore(), db = makeLocalDB(st);
  await db.signUp(ACCT);
  const first = await db.contributePlace({ city_id: 'rome', name: 'Pizzarium', name_key: 'pizzarium', kind: 'food', lat: 41.907, lon: 12.447, cost: '€6', vibes: ['Foodie'], checked: 'claude' });
  assert.equal(first.added, true);
  const again = await db.contributePlace({ city_id: 'rome', name: 'Pizzarium', name_key: 'pizzarium', kind: 'sight', lat: 1, lon: 1, cost: '€9', note: 'Slices', vibes: ['Romantic'] });
  assert.equal(again.added, false);
  const [p] = await db.listedPlaces('rome');
  assert.equal(p.kind, 'food'); assert.equal(p.cost, '€6', 'kept'); assert.equal(p.note, 'Slices', 'gap filled'); assert.deepEqual(p.vibes, ['Foodie']); assert.equal(p.checked, 'claude');
  assert.equal((await db.findPlace('rome', 'pizzarium')).name, 'Pizzarium');
  assert.equal(await db.findPlace('rome', 'nothing'), null);
  assert.deepEqual(await db.listedPlaces('paris'), []);
});

test('unsharePhoto takes your own photo off a place, never someone else’s', async () => {
  const st = memStore(), db = makeLocalDB(st);
  for (const u of ['a', 'b']) { await db.signUp({ ...ACCT, email: u + '@example.com', username: 'user.' + u }); await db.signOut(); }
  const P = { city_id: 'paris', name: 'Louvre', name_key: 'louvre', kind: 'sight', lat: 48.86, lon: 2.34 };
  await db.signIn('a@example.com', ACCT.password); const id = await db.ensurePlace(P); await db.addPlacePhoto(id, 'x/everyone/1.jpg', 'data:image/jpeg;base64,AAAA'); await db.signOut();
  await db.signIn('b@example.com', ACCT.password); const ph = (await db.placeInfo('paris'))[0].photos[0];
  await db.unsharePhoto(ph.id); assert.equal((await db.placeInfo('paris'))[0].photos.length, 1, 'not yours'); await db.signOut();
  await db.signIn('a@example.com', ACCT.password); await db.unsharePhoto(ph.id); assert.equal((await db.placeInfo('paris'))[0].photos.length, 0);
});

test('watchTrip exists and does nothing in this browser-only version (there are no other people to hear from)', () => {
  const db = makeLocalDB(memStore());
  assert.equal(typeof db.watchTrip, 'function');
  assert.doesNotThrow(() => db.watchTrip('t1', () => assert.fail('never called')));
  assert.doesNotThrow(() => db.watchTrip(null));
});

test('repeat notices from the same person about the same trip and change only show once until read', async () => {
  const st = memStore(), db = makeLocalDB(st);
  await db.signUp({ ...ACCT, email: 'b@example.com', username: 'member.b' }); const memberId = db.user.id; await db.signOut();
  await db.signUp(ACCT);
  const t = await db.insertTrip({ city_id: 'rome', start_date: '2030-01-01', nights: 2, people: 2, prefs: {}, mode: 'walk', max_km: 5, options: [], days: null, guests: [], saved: false });
  await db.invite(t.id, [memberId]);
  for (let i = 0; i < 5; i++) await db.notify(t.id, [memberId], 'updated');
  await db.notify(t.id, [memberId], 'built');
  await db.signOut(); await db.signIn('b@example.com', ACCT.password);
  let n = await db.notices(); assert.deepEqual(n.map(x => x.kind).sort(), ['built', 'updated']);
  await db.readNotices(n.filter(x => x.kind === 'updated').map(x => x.id));
  await db.signOut(); await db.signIn(ACCT.email, ACCT.password); await db.notify(t.id, [memberId], 'updated');
  await db.signOut(); await db.signIn('b@example.com', ACCT.password);
  n = await db.notices(); assert.equal(n.filter(x => x.kind === 'updated').length, 1, 'a new change after reading alerts again');
});

test('clearNotices marks every unread notice read, only for you', async () => {
  const st = memStore(), db = makeLocalDB(st);
  await db.signUp({ ...ACCT, email: 'b@example.com', username: 'member.b' }); const memberId = db.user.id; await db.signOut();
  await db.signUp(ACCT); const ownerId = db.user.id;
  const t = await db.insertTrip({ city_id: 'rome', start_date: '2030-01-01', nights: 2, people: 2, prefs: {}, mode: 'walk', max_km: 5, options: [], days: null, guests: [], saved: false });
  await db.invite(t.id, [memberId]); await db.notify(t.id, [memberId], 'built'); await db.notify(t.id, [memberId], 'updated');
  await db.signOut(); await db.signIn('b@example.com', ACCT.password); await db.join(t.id); await db.notify(t.id, [ownerId], 'picked');
  await db.clearNotices(); assert.deepEqual(await db.notices(), []);
  await db.signOut(); await db.signIn(ACCT.email, ACCT.password);
  assert.equal((await db.notices()).length, 1, 'other people keep theirs');
});

test('watchTrip returns a promise, like the live database, so callers can chain .catch', async () => {
  const db = makeLocalDB(memStore()); await db.signUp(ACCT);
  const r = db.watchTrip('x', () => {}); assert.ok(r && typeof r.catch === 'function'); await r;
});

test('coins: earned once per place for ratings, shared photos and new places, then spent in the shop', async () => {
  const db = makeLocalDB(memStore()); await db.signUp(ACCT);
  assert.deepEqual(await db.myCoins(), { coins: 0, today: 0, owned: [], look: {} });
  const { id } = await db.contributePlace({ city_id: 'rome', name: 'Café', name_key: 'cafe', kind: 'food', lat: 1, lon: 1 });
  await db.contributePlace({ city_id: 'rome', name: 'Café', name_key: 'cafe', kind: 'food', lat: 1, lon: 1 }); // already there: nothing more
  await db.ratePlace(id, 4); await db.ratePlace(id, 5);
  await db.addPlacePhoto(id, 'a', 'data:,'); await db.addPlacePhoto(id, 'b', 'data:,');
  await db.sharePlaces([{ city_id: 'rome', name: 'Bar', name_key: 'bar', kind: 'food', lat: 1, lon: 1 }]);
  await db.sharePlaces([{ city_id: 'rome', name: 'Bar', name_key: 'bar', kind: 'food', lat: 1, lon: 1 }]);
  assert.equal((await db.myCoins()).coins, 10 + 2 + 5 + 3);
  await assert.rejects(db.buyItem('fox'), /more coins/);
  await assert.rejects(db.buyItem('nope'), /isn’t in the shop/);
  const after = await db.buyItem('sunnies');
  assert.equal(after.coins, 10); assert.deepEqual(after.owned, ['sunnies']);
  await assert.rejects(db.buyItem('sunnies'), /already have/);
  assert.deepEqual(await db.setLook({ face: 'sunnies', head: 'crown' }), { face: 'sunnies' });
  assert.deepEqual((await db.myCoins()).look, { face: 'sunnies' });
});

test('coins: a day’s awards stop at the cap', async () => {
  const db = makeLocalDB(memStore()); await db.signUp(ACCT);
  for (let i = 0; i < 15; i++) await db.contributePlace({ city_id: 'rome', name: 'P' + i, name_key: 'p' + i, kind: 'food', lat: 1, lon: 1 });
  assert.equal((await db.myCoins()).coins, 100);
});

test('each member adds their own flights, everyone in the trip sees them, outsiders see none', async () => {
  const st = memStore(), db = makeLocalDB(st);
  await db.signUp({ ...ACCT, email: 'b@example.com', username: 'member.b' }); const memberId = db.user.id; await db.signOut();
  await db.signUp({ ...ACCT, email: 'c@example.com', username: 'outsider.c' }); await db.signOut();
  await db.signUp(ACCT); const ownerId = db.user.id;
  const t = await db.insertTrip({ city_id: 'rome', start_date: '2030-01-01', nights: 2, people: 2, prefs: {}, mode: 'walk', max_km: 5, options: [], days: [[{ id: 'a', name: 'A' }]], guests: [], saved: false });
  await db.invite(t.id, [memberId]);
  const mine = await db.addFlight(t.id, { flight: 'ba 548', from: 'lhr', to: 'fco', depDate: '2030-01-01', depTime: '09:15' });
  assert.equal(mine.user_id, ownerId); assert.equal(mine.flight_no, 'BA 548');
  await assert.rejects(db.addFlight(t.id, { from: 'LHR', to: 'LHR', depDate: '2030-01-01' }), /can’t be the same/);
  await db.signOut();
  await db.signIn('b@example.com', ACCT.password); await db.join(t.id);
  const theirs = await db.addFlight(t.id, { from: 'MAN', to: 'FCO', depDate: '2030-01-02' });
  assert.equal((await db.flights(t.id)).length, 2, 'members see each other’s flights');
  await assert.rejects(db.removeFlight(t.id, mine.id), /your own/, 'cannot remove someone else’s flight');
  for (let i = 0; i < 7; i++) await db.addFlight(t.id, { from: 'MAN', to: 'FCO', depDate: '2030-01-02' });
  await assert.rejects(db.addFlight(t.id, { from: 'MAN', to: 'FCO', depDate: '2030-01-02' }), /up to 8/);
  await db.removeFlight(t.id, theirs.id); assert.equal((await db.flights(t.id)).length, 8);
  await db.signOut();
  await db.signIn('c@example.com', ACCT.password);
  assert.deepEqual(await db.flights(t.id), []);
  await assert.rejects(db.addFlight(t.id, { from: 'MAN', to: 'FCO', depDate: '2030-01-02' }), /Only people/);
});
