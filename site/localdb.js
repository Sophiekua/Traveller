/* Traveller demo data layer: same interface as db.js, kept in this browser only (for the Claude version, which can't reach Supabase).
   Sample people can be found and accept friend requests straight away. */
(function (root) {
  const KEY = 'traveller-demo-v1';
  const SAMPLE = [['mia_travels', 'Mia', 'Manchester, United Kingdom', ['Foodie', 'Culture', 'Markets']], ['raj.k', 'Raj', 'Leeds, United Kingdom', ['Adventure', 'Hikes']],
    ['lena.w', 'Lena', 'Berlin, Germany', ['Nature']], ['tomo_t', 'Tomo', 'Osaka, Japan', ['Nightlife', 'Live music']], ['ade.o', 'Ade', 'Lagos, Nigeria', ['Museums', 'Relaxed']],
    ['priya', 'Priya', 'Bristol, United Kingdom', ['Beaches']]]
    .map(([username, display_name, location, vibes], i) => ({ id: 'sample-' + i, username, display_name, location, avatar_path: null, style: { vibes } }));
  const empty = () => ({ accounts: [], profiles: [], friendships: [], trips: [], members: [], votes: [], places: [], adders: [], sessionId: null, seq: 0 });
  const fail = message => { throw Object.assign(new Error(message), { message }); };
  const copy = x => JSON.parse(JSON.stringify(x));

  function makeLocalDB(storage, opts = {}) {
    let s;
    try { s = JSON.parse(storage.getItem(KEY)) || empty(); } catch (e) { s = empty(); }
    s.places = s.places || []; s.adders = s.adders || [];
    const save = () => { try { storage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* blocked storage: keep in memory */ } };
    const listeners = [], files = {};
    const emit = ev => listeners.forEach(cb => cb(ev));
    const nextId = p => `${p}-${Date.now().toString(36)}-${++s.seq}`;
    const me = () => DB.user || fail('Not signed in');
    // One places table: a place shared from someone's list is a place row plus a note of who added it.
    const placeFor = (r, extra) => { let x = s.places.find(q => q.city_id === r.city_id && q.name_key === r.name_key);
      if (!x) { x = { id: nextId('place'), city_id: r.city_id, name: r.name, name_key: r.name_key, kind: r.kind, lat: r.lat, lon: r.lon, added_by: null, listed: false, vibes: [], ...extra }; s.places.push(x); }
      return x; };
    // Your feedback on a place: a star rating and what you spent per person (pounds). Either can be empty.
    const feedback = placeId => { const u = me().id; s.placeRatings = s.placeRatings || []; let r = s.placeRatings.find(x => x.place_id === placeId && x.user_id === u);
      if (!r) { r = { place_id: placeId, user_id: u, rating: null, paid: null }; s.placeRatings.push(r); } return r; };
    // Coins, as the database gives them: once per action, up to the day's cap. Prices and rules come from avatar.js.
    const TLG = () => root.TL || require('./logic.js');
    const AVL = () => root.AV || require('./avatar.js');
    const award = (why, ref) => { const u = me().id, A = AVL(); s.coins = s.coins || []; if (s.coins.some(c => c.user_id === u && c.why === why && c.ref === String(ref))) return;
      const today = s.coins.filter(c => c.user_id === u && c.at > Date.now() - 864e5).reduce((a, c) => a + c.n, 0);
      s.coins.push({ user_id: u, why, ref: String(ref), n: Math.max(0, Math.min(A.COIN_RULES[why].coins, A.DAILY_CAP - today)), at: Date.now() }); };
    const coinState = () => { const u = me().id, mine = (s.coins || []).filter(c => c.user_id === u), owned = (s.owned || []).filter(o => o.user_id === u);
      return { coins: mine.reduce((a, c) => a + c.n, 0) - owned.reduce((a, o) => a + o.paid, 0), today: mine.filter(c => c.at > Date.now() - 864e5).reduce((a, c) => a + c.n, 0),
        owned: owned.map(o => o.item_id), look: copy(((s.looks || {})[u]) || {}) }; };
    const tidy = () => { s.placeRatings = s.placeRatings.filter(r => r.rating != null || r.paid != null); save(); };
    // Older copies kept shared places in their own list: move them across once.
    if (Array.isArray(s.shared)) { s.shared.forEach(r => { const x = placeFor(r, { source: 'list' }); if (!s.adders.some(a => a.place_id === x.id && a.user_id === r.added_by)) s.adders.push({ place_id: x.id, user_id: r.added_by, url: r.url || null }); }); delete s.shared; }
    // The trip, if you own it or were invited (joined only, when 'joined' is true). Anyone else gets an error.
    const inTrip = (tripId, joined) => { const t = s.trips.find(x => x.id === tripId), u = me().id;
      if (!t || (t.owner !== u && !s.members.some(m => m.trip_id === tripId && m.user_id === u && (!joined || m.status === 'joined')))) fail('Only people in this trip can do that'); return t; };
    const everyone = () => [...s.profiles, ...SAMPLE];
    const canSee = t => t.owner === me().id || s.members.some(m => m.trip_id === t.id && m.user_id === me().id);
    const objectURL = opts.objectURL || (f => (root.URL && root.URL.createObjectURL ? root.URL.createObjectURL(f) : ''));

    const DB = {
      user: null,
      async session() { const p = s.profiles.find(x => x.id === s.sessionId); this.user = p ? { id: p.id } : null; return this.user; },
      onAuth(cb) { listeners.push(cb); },
      async usernameFree(u) { return /^[a-z0-9._]{3,20}$/.test(u) && !everyone().some(p => p.username === u); },
      async signUp({ email, password, username, display }) {
        if (s.accounts.some(a => a.email === email.toLowerCase())) fail('User already registered');
        if (!(await this.usernameFree(username))) fail('Username taken');
        const id = nextId('me');
        s.accounts.push({ id, email: email.toLowerCase(), password });
        s.profiles.push({ id, username, display_name: display || username, location: null, avatar_path: null, style: {} });
        s.sessionId = id; save(); this.user = { id };
        emit('SIGNED_IN');
        return { session: { user: { id } } };
      },
      // Claude version: no sign-in page. A browser-only account is made on first visit; the person picks a username during profile set-up.
      async start() {
        if (await this.session()) { emit('SIGNED_IN'); return this.user; }
        let u; do { u = 'traveller' + String(Math.floor(1000 + Math.random() * 9000)); } while (!(await this.usernameFree(u)));
        await this.signUp({ email: u + '@browser.local', password: Math.random().toString(36).slice(2) + Date.now(), username: u, display: '' });
        return this.user;
      },
      async setUsername(raw) {
        const u = String(raw || '').trim().toLowerCase(), p = s.profiles.find(x => x.id === me().id);
        if (!/^[a-z0-9._]{3,20}$/.test(u)) fail('Use 3 to 20 letters, numbers, dots or underscores');
        if (u !== p.username && !(await this.usernameFree(u))) fail('That username is taken');
        p.username = u; save(); return copy(p);
      },
      async signIn(email, password) {
        const a = s.accounts.find(x => x.email === String(email).toLowerCase() && x.password === password);
        if (!a) fail('Invalid login credentials');
        s.sessionId = a.id; save(); this.user = { id: a.id }; emit('SIGNED_IN');
      },
      async signOut() { s.sessionId = null; save(); this.user = null; emit('SIGNED_OUT'); },
      async resetPassword() { /* no email in the demo */ },
      async setPassword(password) { const a = s.accounts.find(x => x.id === me().id); a.password = password; save(); },

      async myProfile() { return copy(s.profiles.find(p => p.id === me().id)); },
      async updateProfile(patch) { const p = s.profiles.find(x => x.id === me().id); Object.assign(p, copy(patch)); save(); return copy(p); },
      async profiles(ids) { return copy(everyone().filter(p => ids.includes(p.id))); },

      async connections() {
        const uid = me().id;
        return s.friendships.filter(f => f.requester === uid || f.addressee === uid).map(f => {
          const other = everyone().find(p => p.id === (f.requester === uid ? f.addressee : f.requester));
          return { friendship_id: f.id, user_id: other.id, username: other.username, display_name: other.display_name, status: f.status, incoming: f.addressee === uid };
        });
      },
      async searchUsers(q) {
        q = String(q).toLowerCase();
        if (q.length < 3) return [];
        return everyone().filter(p => p.id !== me().id && p.username.startsWith(q)).slice(0, 10).map(({ id, username, display_name }) => ({ id, username, display_name }));
      },
      async request(addressee) {
        const uid = me().id;
        if (s.friendships.some(f => [f.requester, f.addressee].includes(uid) && [f.requester, f.addressee].includes(addressee))) fail('Already connected');
        // sample people accept straight away so the demo can be tried alone
        s.friendships.push({ id: nextId('fr'), requester: uid, addressee, status: addressee.startsWith('sample-') ? 'accepted' : 'pending' }); save();
      },
      async accept(id) { const f = s.friendships.find(x => x.id === id && x.addressee === me().id); if (f) { f.status = 'accepted'; save(); } },
      async unfriend(id) { s.friendships = s.friendships.filter(f => !(f.id === id && [f.requester, f.addressee].includes(me().id))); save(); },

      async trips() { return copy(s.trips.filter(canSee).sort((a, b) => b.start_date.localeCompare(a.start_date))); },
      async members(tripIds) { return copy(s.members.filter(m => tripIds.includes(m.trip_id))); },
      async insertTrip(row) { const now = new Date().toISOString(), t = { ...copy(row), id: nextId('trip'), owner: me().id, created_at: now, updated_at: now }; s.trips.push(t); save(); return copy(t); },
      async updateTrip(id, patch) { const t = s.trips.find(x => x.id === id && x.owner === me().id) || fail('Trip not found'); Object.assign(t, copy(patch), { updated_at: new Date().toISOString() }); save(); return copy(t); },
      async deleteTrips(ids) {
        const mine = s.trips.filter(t => ids.includes(t.id) && t.owner === me().id).map(t => t.id);
        s.trips = s.trips.filter(t => !mine.includes(t.id)); s.members = s.members.filter(m => !mine.includes(m.trip_id)); s.votes = s.votes.filter(v => !mine.includes(v.trip_id)); s.attendance = (s.attendance || []).filter(a => !mine.includes(a.trip_id)); s.flights = (s.flights || []).filter(f => !mine.includes(f.trip_id)); save();
      },
      async invite(tripId, userIds) { userIds.forEach(user_id => { if (!s.members.some(m => m.trip_id === tripId && m.user_id === user_id)) s.members.push({ trip_id: tripId, user_id, status: 'invited' }); }); save(); },
      async uninvite(tripId, userId) { s.members = s.members.filter(m => !(m.trip_id === tripId && m.user_id === userId)); save(); },
      async markPicked(tripId, on) { const m = s.members.find(x => x.trip_id === tripId && x.user_id === me().id); if (m) { m.picked_at = on ? new Date().toISOString() : null; save(); } },
      async memberOptions(tripId) { return copy((s.memberOptions || []).filter(o => o.trip_id === tripId && canSee({ id: tripId, owner: (s.trips.find(t => t.id === tripId) || {}).owner }))); },
      async addMemberOptions(tripId, rows) { s.memberOptions = s.memberOptions || []; rows.forEach(r => { if (!s.memberOptions.some(o => o.trip_id === tripId && o.id === r.id)) s.memberOptions.push({ ...copy(r), trip_id: tripId, added_by: me().id }); }); save(); },
      // Like the notices_once trigger: an unread alert from the same person, trip and kind moves to the top instead of repeating.
      async notify(tripId, userIds, kind) { s.notices = s.notices || []; const at = new Date().toISOString();
        userIds.filter(u => u !== me().id).forEach(user_id => { const i = s.notices.findIndex(n => n.user_id === user_id && n.actor === me().id && n.trip_id === tripId && n.kind === kind && !n.read_at);
          if (i >= 0) { const [n] = s.notices.splice(i, 1); n.created_at = at; s.notices.push(n); } else s.notices.push({ id: nextId('notice'), user_id, actor: me().id, trip_id: tripId, kind, created_at: at, read_at: null }); }); save(); },
      async removals(tripId) { return copy((s.removals || []).filter(r => r.trip_id === tripId)); },
      async askRemove(tripId, itemId) { s.removals = s.removals || []; if (!s.removals.some(r => r.trip_id === tripId && r.item_id === itemId && r.requested_by === me().id)) s.removals.push({ trip_id: tripId, item_id: itemId, requested_by: me().id }); save(); },
      async clearRemoval(tripId, itemId) { const own = (s.trips.find(t => t.id === tripId) || {}).owner === me().id; s.removals = (s.removals || []).filter(r => !(r.trip_id === tripId && r.item_id === itemId && (own || r.requested_by === me().id))); save(); },
      async setDays(tripId, days, sig) { const t = s.trips.find(x => x.id === tripId), u = me().id; if (!t) throw new Error('Trip not found');
        if (t.owner !== u && !s.members.some(m => m.trip_id === tripId && m.user_id === u && m.status === 'joined')) throw new Error('Only people in this trip can update its itinerary');
        t.days = copy(days); t.prefs = { ...(t.prefs || {}), sig }; save(); },
      async moveDays(tripId, order) { const t = inTrip(tripId, true), old = t.days || [];
        if (!Array.isArray(order) || order.length !== old.length || !order.every(Array.isArray)) fail('The itinerary has changed. Reload to see the latest.');
        const byId = new Map(old.flat().map(x => [x.id, x])), want = order.flat();
        if (want.length !== byId.size || new Set(want).size !== want.length || !want.every(id => byId.has(id))) fail('Stops can only be moved. Ask the organiser to add or remove one.');
        t.days = order.map(d => d.map(id => copy(byId.get(id)))); t.updated_at = new Date().toISOString(); save(); return copy(t.days); },
      async addRest(tripId, day, kind, lat, lon) { const t = inTrip(tripId, true), old = copy(t.days || []), names = { back: 'Back to accommodation', stay: 'Stay in accommodation', free: 'Free time', family: 'Visiting family' };
        if (!Object.prototype.hasOwnProperty.call(names, kind) || !Number.isInteger(day) || day < 0 || day >= old.length || typeof lat !== 'number' || typeof lon !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) fail('That stop is not valid');
        const used = new Set(old.flat().map(x => x.id)); let n = 1; while (used.has('rest-' + kind + '-' + n)) n++;
        old[day].push({ id: 'rest-' + kind + '-' + n, name: names[kind], kind: 'rest', rest: true, lat, lon }); t.days = old; t.updated_at = new Date().toISOString(); save(); return copy(t.days); },
      async stays(tripId) { const u = me().id, t = s.trips.find(x => x.id === tripId);
        if (!t || (t.owner !== u && !s.members.some(m => m.trip_id === tripId && m.user_id === u))) return [];
        return copy((s.stays || []).filter(x => x.trip_id === tripId)); },
      async setStay(tripId, stopId, v) { inTrip(tripId, false); if (!/^[a-z]{2,20}$/.test(String(stopId))) fail('That stay is not valid');
        const text = String((v && v.text) || '').trim().slice(0, 120); if (!text) fail('Type where you’re staying');
        const ok = typeof v.lat === 'number' && typeof v.lon === 'number' && Math.abs(v.lat) <= 90 && Math.abs(v.lon) <= 180;
        const row = { trip_id: tripId, user_id: me().id, stop_id: stopId, text, lat: ok ? v.lat : null, lon: ok ? v.lon : null, label: v.label ? String(v.label).slice(0, 120) : null };
        s.stays = (s.stays || []).filter(x => !(x.trip_id === tripId && x.user_id === row.user_id && x.stop_id === stopId)).concat([row]); save(); return copy(row); },
      async clearStay(tripId, stopId) { const u = me().id; s.stays = (s.stays || []).filter(x => !(x.trip_id === tripId && x.user_id === u && x.stop_id === stopId)); save(); },
      // Each person's own flights in a trip: everyone in the trip can read them, only the owner of a flight changes it.
      async flights(tripId) { const u = me().id, t = s.trips.find(x => x.id === tripId);
        if (!t || (t.owner !== u && !s.members.some(m => m.trip_id === tripId && m.user_id === u))) return [];
        return copy((s.flights || []).filter(x => x.trip_id === tripId)); },
      async addFlight(tripId, v) { inTrip(tripId, false); const r = TLG().cleanTripFlight(v); if (!r.ok) fail(r.error);
        if ((s.flights || []).filter(x => x.trip_id === tripId && x.user_id === me().id).length >= 8) fail('You can add up to 8 flights to a trip.');
        const row = { id: nextId('flight'), trip_id: tripId, user_id: me().id, ...r.row }; (s.flights = s.flights || []).push(row); save(); return copy(row); },
      async removeFlight(tripId, id) { const f = (s.flights || []).find(x => x.id === id && x.trip_id === tripId); if (!f) return;
        if (f.user_id !== me().id) fail('You can only remove your own flights.'); s.flights = s.flights.filter(x => x !== f); save(); },
      async checkins(userIds) { const u = me().id, ids = new Set(userIds || []);
        return copy((s.checkins || []).filter(c => ids.has(c.user_id) && (c.user_id === u || s.trips.some(t => t.id === c.trip_id && (t.owner === u || s.members.some(m => m.trip_id === t.id && m.user_id === u)))
          || s.friendships.some(f => f.status === 'accepted' && ((f.requester === u && f.addressee === c.user_id) || (f.addressee === u && f.requester === c.user_id)))))); },
      async saveCheckin(tripId, day, c) { const t = inTrip(tripId, true); if (!Number.isInteger(day) || day < 0 || day > 60) fail('That check-in is not valid');
        const [y, m, d] = t.start_date.split('-').map(Number); if (new Date(y, m - 1, d + day) > new Date(Date.now() + 864e5)) fail('That day hasn’t happened yet');
        const row = { trip_id: tripId, user_id: me().id, day, went: [...((c && c.went) || [])].slice(0, 30), extra: [...((c && c.extra) || [])].slice(0, 8) };
        s.checkins = (s.checkins || []).filter(x => !(x.trip_id === tripId && x.user_id === row.user_id && x.day === day)).concat([row]); award('checkin', tripId + ':' + day); save(); return copy(row); },
      async tripPhotos(tripIds) { const u = me().id, ids = new Set(tripIds || []);
        return copy((s.tripPhotos || []).filter(r => ids.has(r.trip_id) && (r.user_id === u || (r.path.split('/')[1] !== 'private' && s.trips.some(t => t.id === r.trip_id && (t.owner === u || s.members.some(m => m.trip_id === t.id && m.user_id === u))))))); },
      async addTripPhoto(tripId, itemId, path) { const t = inTrip(tripId, true), u = me().id;
        if (!/^[A-Za-z0-9_-]{1,80}$/.test(String(itemId)) || String(path).split('/')[0] !== u) fail('That photo is not valid');
        const [y, m, d] = t.start_date.split('-').map(Number); if (new Date(y, m - 1, d) > new Date(Date.now() + 864e5)) fail('That trip hasn’t started yet');
        const row = { trip_id: tripId, user_id: u, item_id: itemId, path }; s.tripPhotos = (s.tripPhotos || []).concat([row]); save(); return copy(row); },
      async moveTripPhoto(from, to) { const r = (s.tripPhotos || []).find(x => x.path === from); if (!r || r.user_id !== me().id) fail('You can only change your own photos'); r.path = to; save(); },
      async removeTripPhoto(path) { const r = (s.tripPhotos || []).find(x => x.path === path); if (!r || r.user_id !== me().id) fail('You can only remove your own photos');
        s.tripPhotos = s.tripPhotos.filter(x => x !== r); save(); },
      async leave(tripId) { const u = me().id; s.votes = s.votes.filter(v => !(v.trip_id === tripId && v.user_id === u)); s.attendance = (s.attendance || []).filter(a => !(a.trip_id === tripId && a.user_id === u));
        s.removals = (s.removals || []).filter(r => !(r.trip_id === tripId && r.requested_by === u)); s.members = s.members.filter(m => !(m.trip_id === tripId && m.user_id === u)); save(); },
      // Site updates come from admins on the full site; this browser-only version has none.
      async myUpdates() { return { seen_at: null, updates: [] }; },
      async seenUpdates() {},
      async notices() { return copy((s.notices || []).filter(n => n.user_id === me().id && !n.read_at).reverse().slice(0, 20)); },
      async clearNotices() { const at = new Date().toISOString(); (s.notices || []).forEach(n => { if (n.user_id === me().id && !n.read_at) n.read_at = at; }); save(); },
      async readNotices(ids) { (s.notices || []).forEach(n => { if (ids.includes(n.id) && n.user_id === me().id) n.read_at = new Date().toISOString(); }); save(); },
      async join(tripId) { const m = s.members.find(x => x.trip_id === tripId && x.user_id === me().id); if (m) { m.status = 'joined'; save(); } },
      async sharePlaces(rows) { const u = me().id; rows.forEach(r => { const had = s.places.some(q => q.city_id === r.city_id && q.name_key === r.name_key), x = placeFor(r, { source: 'list', added_by: u }); if (!had) award('list', x.id);
        if (!s.adders.some(a => a.place_id === x.id && a.user_id === u)) s.adders.push({ place_id: x.id, user_id: u, url: r.url || null }); }); save(); },
      async mySharedPlaces(cityId) { const u = me().id; return copy(s.adders.filter(a => a.user_id === u).map(a => ({ a, p: s.places.find(x => x.id === a.place_id) }))
        .filter(({ p }) => p && p.city_id === cityId).map(({ a, p }) => ({ id: p.id, name: p.name, kind: p.kind, url: a.url }))); },
      async unsharePlace(id) { const u = me().id; s.adders = s.adders.filter(a => !(a.place_id === id && a.user_id === u)); save(); },
      // Only you add places in this version, so every shared place is your own.
      async communityPlaces(cityId) { const u = me().id; return s.adders.filter(a => a.user_id === u).map(a => [a, s.places.find(x => x.id === a.place_id)]).filter(([, p]) => p && p.city_id === cityId)
        .map(([a, { name, kind, lat, lon }]) => ({ name, kind, lat, lon, url: a.url || null, adders: 1, mine: true })); },
      async attendance(tripId) { return (s.attendance || []).filter(a => a.trip_id === tripId).map(({ item_id, user_id, going }) => ({ item_id, user_id, going })); },
      async setGoing(tripId, itemId, going) {
        const uid = me().id; s.attendance = (s.attendance || []).filter(a => !(a.trip_id === tripId && a.item_id === itemId && a.user_id === uid));
        if (going === true || going === false) s.attendance.push({ trip_id: tripId, item_id: String(itemId).slice(0, 60), user_id: uid, going });
        save();
      },
      async votes(tripId) { return s.votes.filter(v => v.trip_id === tripId).map(({ option_id, user_id }) => ({ option_id, user_id })); },
      async vote(tripId, optionId, on) {
        const uid = me().id;
        s.votes = s.votes.filter(v => !(v.trip_id === tripId && v.option_id === optionId && v.user_id === uid));
        if (on) s.votes.push({ trip_id: tripId, option_id: optionId, user_id: uid });
        save();
      },

      // Photos stay in this tab's memory only; they are gone after a reload.
      // Places database (kept in this browser): ratings from every account here, and public photos as small data URLs.
      async findPlace(cityId, key) { const x = (s.places || []).find(q => q.city_id === cityId && q.name_key === key); return x ? copy(x) : null; },
      async listedPlaces(cityId) { return copy((s.places || []).filter(q => q.city_id === cityId && q.listed)); },
      async contributePlace(p) { me(); s.places = s.places || []; let x = s.places.find(q => q.city_id === p.city_id && q.name_key === p.name_key);
        const F = ['url', 'cost', 'note', 'area'];
        if (x) { F.forEach(k => { if (!x[k] && p[k]) x[k] = p[k]; }); if (!(x.vibes || []).length && p.vibes) x.vibes = p.vibes; x.listed = true; save(); return { id: x.id, added: false }; }
        x = { id: nextId('place'), city_id: p.city_id, name: p.name, name_key: p.name_key, kind: p.kind, lat: p.lat, lon: p.lon, added_by: me().id, listed: true, vibes: p.vibes || [], checked: p.checked === 'claude' ? 'claude' : 'traveller', source: p.checked === 'claude' ? 'claude' : 'traveller' };
        F.forEach(k => { if (p[k]) x[k] = p[k]; }); s.places.push(x); award('place', x.id); save(); return { id: x.id, added: true }; },
      async ensurePlace(p) { s.places = s.places || []; let x = s.places.find(q => q.city_id === p.city_id && q.name_key === p.name_key);
        if (!x) { x = { id: nextId('place'), city_id: p.city_id, name: p.name, name_key: p.name_key, kind: p.kind, lat: p.lat, lon: p.lon, added_by: me().id }; s.places.push(x); save(); } return x.id; },
      // Places from itineraries people saved: added once, listed for suggestions; existing details are never overwritten.
      // Live updates from friends: nobody else uses this browser's data, so there is nothing to listen for.
      async watchTrip() {},
      async savePlaces(rows) { me(); let n = 0; const F = ['url', 'cost', 'note', 'area'];
        (rows || []).slice(0, 60).forEach(r => { const x = placeFor(r, { source: 'api', added_by: me().id }); if (x.listed) return; F.forEach(k => { if (!x[k] && r[k]) x[k] = r[k]; }); x.listed = true; n++; });
        save(); return n; },
      async ratePlace(placeId, rating) { feedback(placeId).rating = rating; if (rating != null) award('rating', placeId); tidy(); },
      async spentAt(placeId, gbp) { feedback(placeId).paid = gbp == null ? null : Math.round(gbp); tidy(); },
      async addPlacePhoto(placeId, path, src) { s.placePhotos = s.placePhotos || []; s.placePhotos.push({ id: nextId('pp'), place_id: placeId, user_id: me().id, path, src, hidden: false, reports: [] }); award('photo', placeId); save(); },
      async unsharePhoto(id) { const u = me().id; s.placePhotos = (s.placePhotos || []).filter(p => !(p.id === id && p.user_id === u)); save(); },
      async removePlacePhoto(path) { s.placePhotos = (s.placePhotos || []).filter(p => !(p.path === path && p.user_id === me().id)); save(); },
      async cityAwards() { return []; },
      async placeInfo(cityId) { return (s.places || []).filter(p => p.city_id === cityId).map(p => { const all = (s.placeRatings || []).filter(x => x.place_id === p.id), r = all.filter(x => x.rating != null);
        const paid = all.map(x => x.paid).filter(v => v != null).sort((a, b) => a - b), mid = paid.length ? (paid[(paid.length - 1) >> 1] + paid[paid.length >> 1]) / 2 : null;
        return { name_key: p.name_key, rating: r.length ? Math.round(r.reduce((a, x) => a + x.rating, 0) / r.length * 10) / 10 : null, ratings: r.length, paid: mid, paid_n: paid.length,
          photos: (s.placePhotos || []).filter(x => x.place_id === p.id && !x.hidden).reverse().slice(0, 10).map(x => ({ id: x.id, src: x.src, mine: x.user_id === me().id })) }; }); },
      async reportPhoto(photoId) { const p = (s.placePhotos || []).find(x => x.id === photoId); if (!p) return; p.reports = p.reports || []; if (!p.reports.includes(me().id)) p.reports.push(me().id); if (p.reports.length >= 3) p.hidden = true; save(); },
      async myCoins() { return coinState(); },
      async buyItem(id) { const u = me().id, i = AVL().ITEM[id]; if (!i || typeof id !== 'string') fail('That item isn’t in the shop');
        s.owned = s.owned || []; if (s.owned.some(o => o.user_id === u && o.item_id === id)) fail('You already have that');
        const have = coinState().coins; if (have < i.price) fail(`You need ${i.price - have} more coins for that`);
        s.owned.push({ user_id: u, item_id: id, paid: i.price }); save(); return coinState(); },
      async setLook(look) { const u = me().id, clean = AVL().cleanLook(look, coinState().owned); s.looks = s.looks || {}; s.looks[u] = clean; save(); return copy(clean); },
      // Only you use this browser's data, so friends wear the starting look.
      async looks() { return []; },
      photoPath(folder, ext) { return `${me().id}/${folder}/${nextId('ph')}.${ext}`; },
      async upload(path, file) { files[path] = objectURL(file); },
      async move(from, to) { if (files[from]) { files[to] = files[from]; delete files[from]; } },
      async remove(paths) { paths.forEach(p => delete files[p]); },
      async sign(paths) { return Object.fromEntries(paths.filter(p => files[p]).map(p => [p, files[p]])); },
    };
    return DB;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { makeLocalDB };
  else {
    let store;
    try { store = root.localStorage; store.getItem(KEY); } catch (e) { store = { getItem: () => null, setItem() {} }; }
    root.DB = makeLocalDB(store);
  }
})(this);
