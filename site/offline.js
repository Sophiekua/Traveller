/* Traveller offline mode (first step): while online, keeps a read-only copy of the signed-in traveller's own trips in this
   browser. With no signal the app opens from that copy. Nothing else is kept (no search, travel times, photos or other
   people's profiles beyond names on your trips). Sign-out, or 30 days, wipes it. Writes and live lookups are refused. */
(function (root) {
  const KEY = 'traveller-offline-v1', V = 1, MAX_AGE = 30 * 864e5, MAX_CHARS = 2.5e6;
  const DETAIL = ['memberOptions', 'votes', 'removals', 'stays', 'flights', 'attendance'];
  const uniq = (arr, f) => { const seen = new Set(); return arr.filter(x => { const k = f(x); if (seen.has(k)) return false; seen.add(k); return true; }); };

  // What we may keep: your trips, the people on them (name only), and trip-scoped details.
  function buildSnapshot(cap, userId, now) {
    if (!cap || !userId || !cap.profile || cap.profile.id !== userId || !Array.isArray(cap.trips)) return null;
    const ids = new Set(cap.trips.map(t => t.id)), members = (cap.members || []).filter(m => ids.has(m.trip_id));
    const people = new Set([...cap.trips.map(t => t.owner), ...members.map(m => m.user_id)]);
    people.delete(userId);
    return { v: V, savedAt: now, userId, profile: cap.profile, trips: cap.trips, members,
      connections: (cap.connections || []).filter(c => people.has(c.user_id)),
      profiles: (cap.profiles || []).filter(p => people.has(p.id)).map(p => ({ id: p.id, username: p.username, display_name: p.display_name, avatar_path: p.avatar_path || null })),
      checkins: (cap.checkins || []).filter(c => ids.has(c.trip_id)),
      detail: Object.fromEntries(Object.entries(cap.detail || {}).filter(([id]) => ids.has(id))) };
  }
  function save(st, snap) {
    if (!snap) return false;
    try { const s = JSON.stringify(snap); if (s.length > MAX_CHARS) return false; st.setItem(KEY, s); return true; } catch (e) { return false; }
  }
  function load(st, now) {
    let s; try { s = JSON.parse(st.getItem(KEY)); } catch (e) { return null; }
    if (!s || s.v !== V || typeof s.userId !== 'string' || !s.profile || !Array.isArray(s.trips) || typeof s.savedAt !== 'number' || now - s.savedAt > MAX_AGE) return null;
    return s;
  }
  const clear = st => { try { st.removeItem(KEY); } catch (e) { /* nothing to clear */ } };
  function clearSession(st) {
    clear(st);
    const keys = []; try { for (let i = 0; i < st.length; i++) keys.push(st.key(i)); } catch (e) { return; }
    keys.filter(k => /^sb-.+-auth-token/.test(k || '')).forEach(k => { try { st.removeItem(k); } catch (e) { /* ignore */ } });
  }
  // Opens offline only when there is no signal and a saved copy exists.
  const boot = (st, online, now) => (online ? null : load(st, now));

  function offlineError() { const e = new Error('You’re offline. This works again once you’re back online.'); e.offline = true; return e; }
  // A stand-in for the data layer: answers reads from the snapshot and refuses everything else.
  function makeDB(snap, st) {
    const has = (list, f) => list.filter(f), ids = a => new Set(a || []);
    const det = (name) => async tripId => ((snap.detail[tripId] || {})[name]) || [];
    const base = {
      user: { id: snap.userId }, offline: true,
      myProfile: async () => snap.profile, connections: async () => snap.connections, trips: async () => snap.trips,
      profiles: async a => has(snap.profiles, p => ids(a).has(p.id)),
      members: async a => has(snap.members, m => ids(a).has(m.trip_id)),
      checkins: async a => has(snap.checkins, c => ids(a).has(c.user_id)),
      tripPhotos: async () => [], sign: async () => ({}),
      signOut: async () => { clearSession(st); },
    };
    DETAIL.forEach(n => { base[n] = det(n); });
    return new Proxy(base, { get(t, p) {
      if (p in t) return t[p];
      if (typeof p !== 'string' || p === 'then' || /^push/.test(p)) return undefined;
      return async () => { throw offlineError(); };
    } });
  }

  // While online: remember what the app reads, and keep trip edits in step, then save a copy shortly after.
  function record(db, st, nowFn, delay) {
    let cap = null, timer = null;
    const uid = () => (db.user && db.user.id) || null;
    const fresh = () => { if (!cap || cap.uid !== uid()) cap = { uid: uid(), profile: null, trips: null, connections: null, profiles: [], members: [], checkins: [], detail: {} }; return cap; };
    function flush() { clearTimeout(timer); timer = null; const c = fresh(), s = buildSnapshot(c, uid(), nowFn()); if (s) save(st, s); }
    const later = () => { if (delay === 0) return; clearTimeout(timer); timer = setTimeout(flush, delay == null ? 800 : delay); };
    const wrap = (name, fn) => { const orig = db[name]; if (typeof orig !== 'function') return;
      db[name] = async function (...a) { const r = await orig.apply(this, a); try { fn(fresh(), r, a); later(); } catch (e) { /* recording never breaks the app */ } return r; }; };
    wrap('myProfile', (c, r) => { c.profile = r; });
    wrap('connections', (c, r) => { c.connections = r; });
    wrap('profiles', (c, r) => { c.profiles = uniq([...r, ...c.profiles], x => x.id); });
    wrap('trips', (c, r) => { c.trips = r; });
    wrap('members', (c, r, [a]) => { const asked = new Set(a); c.members = [...c.members.filter(m => !asked.has(m.trip_id)), ...r]; });
    wrap('checkins', (c, r) => { c.checkins = uniq([...r, ...c.checkins], x => x.trip_id + '|' + x.user_id + '|' + x.day); });
    DETAIL.forEach(n => wrap(n, (c, r, [tripId]) => { (c.detail[tripId] = c.detail[tripId] || {})[n] = r; }));
    wrap('updateTrip', (c, r, [id]) => { if (c.trips && r) c.trips = c.trips.map(t => (t.id === id ? r : t)); });
    wrap('insertTrip', (c, r) => { if (c.trips && r) c.trips = [r, ...c.trips.filter(t => t.id !== r.id)]; });
    wrap('deleteTrips', (c, r, [a]) => { const gone = new Set(a); if (c.trips) c.trips = c.trips.filter(t => !gone.has(t.id)); });
    return { flush };
  }

  const ago = (t, now) => { const m = Math.floor(Math.max(0, now - t) / 6e4), p = (n, u) => n + ' ' + u + (n === 1 ? '' : 's') + ' ago';
    return m < 1 ? 'just now' : m < 60 ? p(m, 'minute') : m < 1440 ? p(Math.floor(m / 60), 'hour') : p(Math.floor(m / 1440), 'day'); };
  function banner({ online, offlineBoot, savedAt, now }) {
    if (online && !offlineBoot) return null;
    if (online) return { text: 'You’re back online. Reload to see the latest.', button: 'Reload' };
    if (offlineBoot) return { text: 'You’re offline, so this is a read-only view of your trips' + (savedAt ? ', saved ' + ago(savedAt, now) : '') + '. Sign-in, search, travel times, voting and changes need a connection.', button: null };
    return { text: 'You’re offline. Changes, search and voting won’t work until you’re back online.', button: null };
  }

  const O = { KEY, buildSnapshot, save, load, clear, clearSession, boot, makeDB, record, banner, ago };
  if (typeof module !== 'undefined') { module.exports = O; return; }
  root.OFFLINE = O;

  // Browser side: the status banner (a polite live region) and the Reload button.
  let bootSnap = null;
  O.start = snap => { bootSnap = snap; };
  function paint() {
    const bar = document.getElementById('offBar'); if (!bar) return;
    const b = banner({ online: navigator.onLine, offlineBoot: !!bootSnap, savedAt: bootSnap && bootSnap.savedAt, now: Date.now() });
    bar.hidden = !b; if (!b) return;
    bar.querySelector('p').textContent = b.text;
    const btn = bar.querySelector('button'); btn.hidden = !b.button; if (b.button) btn.textContent = b.button;
  }
  O.paint = paint;
  root.addEventListener('online', paint); root.addEventListener('offline', paint);
  document.addEventListener('DOMContentLoaded', () => { const btn = document.querySelector('#offBar button'); if (btn) btn.onclick = () => location.reload(); paint(); });
})(typeof window !== 'undefined' ? window : globalThis);
