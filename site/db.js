/* Traveller data layer: thin wrapper over Supabase. All access is limited by row level security. */
(function () {
  const cfg = window.TRAVELLER_CONFIG;
  if (!cfg || !window.supabase) return;
  // keepalive lets a small save finish even if the tab is closing (browsers cap keepalive bodies at 64 KB).
  const send = (u, o = {}) => fetch(u, typeof o.body === 'string' && o.body.length < 60000 ? { ...o, keepalive: true } : o);
  const sb = window.supabase.createClient(cfg.url, cfg.key, { global: { fetch: send } });
  let tripChannel = null;
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const BUCKET = 'photos';
  // Ask the server to push any new alerts. Who gets what is decided by the database, not by this call.
  const kick = () => { sb.auth.getSession().then(({ data }) => data.session && fetch('/api/push', { method: 'POST', headers: { Authorization: 'Bearer ' + data.session.access_token } })).catch(() => {}); };

  const DB = {
    sb, user: null,
    async session() { const { data } = await sb.auth.getSession(); this.user = data.session ? data.session.user : null; return this.user; },
    onAuth(cb) { sb.auth.onAuthStateChange((event, s) => { this.user = s ? s.user : null; cb(event); }); },
    async usernameFree(u) { return ok(await sb.rpc('username_available', { u })); },
    async signUp({ email, password, username, display }) {
      return ok(await sb.auth.signUp({ email, password, options: { data: { username, display_name: display }, emailRedirectTo: location.origin } }));
    },
    async signIn(email, password) { return ok(await sb.auth.signInWithPassword({ email, password })); },
    // This device stops getting alerts for the account that signs out.
    async signOut() { await this.pushOff().catch(() => {}); await sb.auth.signOut(); this.user = null; },
    // Push alerts (pwa.js). The public key comes from the server; a device row is only ever the traveller's own.
    async pushKey() { const r = await fetch('/api/push'); const j = await r.json().catch(() => ({})); if (!r.ok || typeof j.key !== 'string') throw new Error('push_off'); return j.key; },
    async pushSave(s) { const k = (s && s.keys) || {};
      return ok(await sb.from('push_subscriptions').upsert({ user_id: this.user.id, endpoint: s.endpoint, p256dh: k.p256dh, auth: k.auth }, { onConflict: 'user_id,endpoint', ignoreDuplicates: true })); },
    async pushRemove(endpoint) { return ok(await sb.from('push_subscriptions').delete().eq('endpoint', endpoint)); },
    async pushOff() { const reg = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration(), sub = reg && await reg.pushManager.getSubscription();
      if (sub && this.user) { await this.pushRemove(sub.endpoint); await sub.unsubscribe(); } },
    async resetPassword(email) { return ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin })); },
    async setPassword(password) { return ok(await sb.auth.updateUser({ password })); },
    // Only decides whether to show the Admin button; the admin page and database check again.
    // Traveller Plus: this traveller's own plan (see my_plan). Payments themselves go through /api/checkout.
    async myPlan() { return ok(await sb.rpc('my_plan')); },
    async isAdmin() { for (let i = 0; i < 3; i++) { try { return !!ok(await sb.rpc('is_admin')); } catch (e) { await new Promise(r => setTimeout(r, 800 * (i + 1))); } } return false; },
    // Report a problem (report.js). Row level security only lets a traveller add reports and read their own.
    async report(row) { return ok(await sb.from('problem_reports').insert(row)); },

    async myProfile() { return ok(await sb.from('profiles').select('*').eq('id', this.user.id).single()); },
    async updateProfile(patch) { return ok(await sb.from('profiles').update(patch).eq('id', this.user.id).select().single()); },
    async profiles(ids) { return ids.length ? ok(await sb.from('profiles').select('id,username,display_name,location,style,avatar_path').in('id', ids)) : []; },

    async connections() { return ok(await sb.rpc('my_connections')); },
    async searchUsers(q) { return ok(await sb.rpc('search_users', { q })); },
    async request(addressee) { const r = ok(await sb.from('friendships').insert({ requester: this.user.id, addressee })); kick(); return r; },
    async accept(id) { return ok(await sb.from('friendships').update({ status: 'accepted' }).eq('id', id)); },
    async unfriend(id) { return ok(await sb.from('friendships').delete().eq('id', id)); },

    async trips() { return ok(await sb.from('trips').select('*').order('start_date', { ascending: false })); },
    async members(tripIds) { return tripIds.length ? ok(await sb.from('trip_members').select('*').in('trip_id', tripIds)) : []; },
    async insertTrip(row) { return ok(await sb.from('trips').insert(row).select().single()); },
    async updateTrip(id, patch) { return ok(await sb.from('trips').update(patch).eq('id', id).select().single()); },
    async deleteTrips(ids) { return ids.length ? ok(await sb.from('trips').delete().in('id', ids)) : null; },
    async invite(tripId, userIds) { if (!userIds.length) return null; const r = ok(await sb.from('trip_members').upsert(userIds.map(user_id => ({ trip_id: tripId, user_id })), { ignoreDuplicates: true })); kick(); return r; },
    async uninvite(tripId, userId) { return ok(await sb.from('trip_members').delete().eq('trip_id', tripId).eq('user_id', userId)); },
    async markPicked(tripId, on) { return ok(await sb.from('trip_members').update({ picked_at: on ? new Date().toISOString() : null }).eq('trip_id', tripId).eq('user_id', this.user.id)); },
    async memberOptions(tripId) { return ok(await sb.from('member_options').select('id,added_by,name,kind,lat,lon,blurb,url,cost,area').eq('trip_id', tripId).order('created_at')); },
    async addMemberOptions(tripId, rows) { return rows.length ? ok(await sb.from('member_options').upsert(rows.map(r => ({ ...r, trip_id: tripId, added_by: this.user.id })), { onConflict: 'trip_id,id', ignoreDuplicates: true })) : null; },
    async notify(tripId, userIds, kind, detail) { const to = userIds.filter(u => u && u !== this.user.id); if (!to.length) return null; const r = ok(await sb.from('notices').insert(to.map(user_id => ({ user_id, trip_id: tripId, kind, actor: this.user.id, ...(detail ? { detail: String(detail).slice(0, 200) } : {}) })))); kick(); return r; },
    async removals(tripId) { return ok(await sb.from('removal_requests').select('item_id,requested_by').eq('trip_id', tripId)); },
    async askRemove(tripId, itemId) { return ok(await sb.from('removal_requests').upsert({ trip_id: tripId, item_id: itemId, requested_by: this.user.id }, { onConflict: 'trip_id,item_id,requested_by', ignoreDuplicates: true })); },
    async clearRemoval(tripId, itemId) { return ok(await sb.from('removal_requests').delete().eq('trip_id', tripId).eq('item_id', itemId)); },
    async addRest(tripId, day, kind, lat, lon) { return ok(await sb.rpc('member_add_rest', { t: tripId, day, kind, lat, lon })); },
    async editDays(tripId, days) { return ok(await sb.rpc('member_edit_days', { t: tripId, d: days })); },
    async setTimes(tripId, times) { return ok(await sb.rpc('member_set_times', { t: tripId, tm: times })); },
    async moveDays(tripId, order) { return ok(await sb.rpc('member_move_days', { t: tripId, ids: order })); },
    async stays(tripId) { return ok(await sb.from('trip_stays').select('trip_id,user_id,stop_id,text,lat,lon,label').eq('trip_id', tripId)) || []; },
    async setStay(tripId, stopId, v) { const text = String((v && v.text) || '').trim().slice(0, 120); if (!text) throw new Error('Type where you’re staying');
      const has = typeof v.lat === 'number' && typeof v.lon === 'number';
      return ok(await sb.from('trip_stays').upsert({ trip_id: tripId, user_id: this.user.id, stop_id: stopId, text, lat: has ? v.lat : null, lon: has ? v.lon : null, label: v.label ? String(v.label).slice(0, 120) : null, updated_at: new Date().toISOString() }).select().single()); },
    async clearStay(tripId, stopId) { return ok(await sb.from('trip_stays').delete().eq('trip_id', tripId).eq('user_id', this.user.id).eq('stop_id', stopId)); },
    // Each person's own flights: everyone in the trip can read them (row level security), only their owner changes them.
    async flights(tripId) { return ok(await sb.from('trip_flights').select('id,trip_id,user_id,flight_no,from_code,to_code,dep_date,dep_time,arr_date,arr_time').eq('trip_id', tripId).order('dep_date')) || []; },
    async addFlight(tripId, v) { const r = TL.cleanTripFlight(v); if (!r.ok) throw new Error(r.error);
      return ok(await sb.from('trip_flights').insert({ trip_id: tripId, user_id: this.user.id, ...r.row }).select().single()); },
    async removeFlight(tripId, id) { return ok(await sb.from('trip_flights').delete().eq('trip_id', tripId).eq('id', id).eq('user_id', this.user.id)); },
    async checkins(userIds) { return userIds.length ? ok(await sb.from('trip_checkins').select('trip_id,user_id,day,went,extra').in('user_id', userIds)) || [] : []; },
    async tripPhotos(tripIds) { return tripIds.length ? ok(await sb.from('trip_photos').select('trip_id,user_id,item_id,path').in('trip_id', tripIds)) || [] : []; },
    async addTripPhoto(tripId, itemId, path) { return ok(await sb.from('trip_photos').insert({ trip_id: tripId, item_id: itemId, path }).select().single()); },
    async moveTripPhoto(from, to) { ok(await sb.from('trip_photos').update({ path: to }).eq('path', from)); },
    async removeTripPhoto(path) { ok(await sb.from('trip_photos').delete().eq('path', path)); },
    async saveCheckin(tripId, day, c) { return ok(await sb.from('trip_checkins').upsert({ trip_id: tripId, user_id: this.user.id, day, went: c.went, extra: c.extra }).select().single()); },
    async setDays(tripId, days, sig) { return ok(await sb.rpc('member_set_days', { t: tripId, d: days, sig })); },
    async leave(tripId) { const u = this.user.id;
      for (const tb of ['votes', 'attendance', 'removal_requests']) ok(await sb.from(tb).delete().eq('trip_id', tripId).eq(tb === 'removal_requests' ? 'requested_by' : 'user_id', u));
      return ok(await sb.from('trip_members').delete().eq('trip_id', tripId).eq('user_id', u)); },
    async myUpdates() { return ok(await sb.rpc('my_updates')); },
    async seenUpdates() { return ok(await sb.rpc('seen_updates')); },
    async notices() { return ok(await sb.from('notices').select('id,actor,trip_id,kind,detail,created_at').is('read_at', null).order('created_at', { ascending: false }).limit(20)); },
    async clearNotices() { return ok(await sb.from('notices').update({ read_at: new Date().toISOString() }).eq('user_id', this.user.id).is('read_at', null)); },
    async readNotices(ids) { return ids.length ? ok(await sb.from('notices').update({ read_at: new Date().toISOString() }).in('id', ids)) : null; },
    async join(tripId) { return ok(await sb.from('trip_members').update({ status: 'joined' }).eq('trip_id', tripId).eq('user_id', this.user.id)); },
    async attendance(tripId) { return ok(await sb.from('attendance').select('item_id,user_id,going').eq('trip_id', tripId)); },
    async setGoing(tripId, itemId, going) {
      return going === true || going === false
        ? ok(await sb.from('attendance').upsert({ trip_id: tripId, item_id: itemId, user_id: this.user.id, going }, { onConflict: 'trip_id,item_id,user_id' }))
        : ok(await sb.from('attendance').delete().eq('trip_id', tripId).eq('item_id', itemId).eq('user_id', this.user.id));
    },
    async votes(tripId) { return ok(await sb.from('votes').select('option_id,user_id').eq('trip_id', tripId)); },
    async vote(tripId, optionId, on) {
      return on ? ok(await sb.from('votes').insert({ trip_id: tripId, option_id: optionId, user_id: this.user.id }))
        : ok(await sb.from('votes').delete().eq('trip_id', tripId).eq('option_id', optionId).eq('user_id', this.user.id));
    },

    // One places table: sharing from your list adds the place once and notes that you added it; others see it once 2 travellers did (see community_places).
    async sharePlaces(rows) { return rows.length ? ok(await sb.rpc('share_places', { rows })) : null; },
    async mySharedPlaces(cityId) { return ok(await sb.rpc('my_shared_places', { c: cityId })) || []; },
    async unsharePlace(id) { return ok(await sb.from('place_adders').delete().eq('place_id', id).eq('user_id', this.user.id)); },
    // Places in an itinerary you saved join the database, so later trips need fewer API calls.
    async savePlaces(rows) { return rows.length ? ok(await sb.rpc('save_places', { rows })) : 0; },
    async communityPlaces(cityId) { return ok(await sb.rpc('community_places', { c: cityId })); },

    // Places database: average ratings and public photos for everyone signed in (see place_info).
    async findPlace(cityId, key) { return ok(await sb.from('places').select('id,name,kind,listed').eq('city_id', cityId).eq('name_key', key).maybeSingle()); },
    async listedPlaces(cityId) { return ok(await sb.from('places').select('id,name,name_key,kind,lat,lon,url,cost,note,area,vibes,checked,award,award_year,workshops').eq('city_id', cityId).eq('listed', true).limit(200)) || []; },
    // Coins and the avatar shop: the database awards and spends coins (see coins_and_shop.sql); the page only asks.
    async myCoins() { return ok(await sb.rpc('my_coins')); },
    async buyItem(id) { return ok(await sb.rpc('buy_item', { i: id })); },
    async setLook(look) { return ok(await sb.rpc('set_look', { l: look })); },
    async looks(ids) { return ids.length ? ok(await sb.from('avatar_looks').select('user_id,look').in('user_id', ids)) || [] : []; },
    async contributePlace(p) { return ok(await sb.rpc('contribute_place', { p })); },
    // Hear when someone else changes a trip (votes, places, members, the itinerary). The database sends a bare
    // 'changed' ping, with who made the change, on a private channel only that trip's members can join.
    async watchTrip(id, cb) {
      if (tripChannel) { sb.removeChannel(tripChannel); tripChannel = null; }
      if (!id) return;
      await sb.realtime.setAuth();
      tripChannel = sb.channel('trip:' + id, { config: { private: true } }).on('broadcast', { event: 'changed' }, m => cb((m && m.payload) || {})).subscribe();
    },
    async token() { const { data } = await sb.auth.getSession(); return data.session ? data.session.access_token : null; },
    async ensurePlace(p) { const row = { city_id: p.city_id, name: p.name, name_key: p.name_key, kind: p.kind, lat: p.lat, lon: p.lon, added_by: this.user.id };
      ok(await sb.from('places').upsert(row, { onConflict: 'city_id,name_key', ignoreDuplicates: true }));
      return ok(await sb.from('places').select('id').eq('city_id', p.city_id).eq('name_key', p.name_key).single()).id; },
    async ratePlace(placeId, rating) { return ok(await sb.from('place_ratings').upsert({ place_id: placeId, user_id: this.user.id, rating, updated_at: new Date().toISOString() }, { onConflict: 'place_id,user_id' })); },
    // What you spent per person, in pounds (null clears it). Typical prices come from these (see place_info).
    async spentAt(placeId, gbp) { const me = this.user.id;
      if (gbp != null) return ok(await sb.from('place_ratings').upsert({ place_id: placeId, user_id: me, paid_gbp: Math.round(gbp), updated_at: new Date().toISOString() }, { onConflict: 'place_id,user_id' }));
      ok(await sb.from('place_ratings').delete().eq('place_id', placeId).eq('user_id', me).is('rating', null));
      return ok(await sb.from('place_ratings').update({ paid_gbp: null }).eq('place_id', placeId).eq('user_id', me)); },
    async addPlacePhoto(placeId, path) { return ok(await sb.from('place_photos').insert({ place_id: placeId, user_id: this.user.id, path })); },
    // Take one of your photos off a place's card (the file itself stays in your folder).
    async unsharePhoto(id) { return ok(await sb.from('place_photos').delete().eq('id', id).eq('user_id', this.user.id)); },
    async removePlacePhoto(path) { return ok(await sb.from('place_photos').delete().eq('path', path)); },
    async cityAwards(cityId) { return ok(await sb.from('michelin_awards').select('name_key,award,url').eq('city_id', cityId)) || []; },
    async placeInfo(cityId) { return ok(await sb.rpc('place_info', { c: cityId })); },
    async reportPhoto(photoId) { return ok(await sb.from('photo_reports').upsert({ photo_id: photoId, user_id: this.user.id }, { onConflict: 'photo_id,user_id', ignoreDuplicates: true })); },

    // Photos live in <user id>/<public|private|avatar>/<random>.<ext>; friends can only read public and avatar.
    photoPath(folder, ext) { return `${this.user.id}/${folder}/${crypto.randomUUID()}.${ext}`; },
    async upload(path, file) { return ok(await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false })); },
    async move(from, to) { return ok(await sb.storage.from(BUCKET).move(from, to)); },
    async remove(paths) { return paths.length ? ok(await sb.storage.from(BUCKET).remove(paths)) : null; },
    async sign(paths) {
      if (!paths.length) return {};
      const data = ok(await sb.storage.from(BUCKET).createSignedUrls(paths, 3600));
      return Object.fromEntries(data.filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]));
    },
  };
  window.DB = DB;
})();
