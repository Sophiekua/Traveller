/* Traveller admin page. Who is an admin is decided by the database (private.admins, checked in every admin_* function);
   this page only shows what those functions return. Pure helpers are at the top and tested in admin.test.js. */
(function (root) {
  'use strict';
  const nf = new Intl.NumberFormat('en-GB');
  const n = v => nf.format(Number(v) || 0);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const K = {
    emailOk: e => typeof e === 'string' && /^[^@\s]{1,64}@[^@\s]{1,190}\.[a-z]{2,24}$/i.test(e.trim()),

    passwordProblem(pw, again, email) {
      pw = String(pw || '');
      if (pw.length < 10) return 'Use at least 10 characters.';
      if (!/[a-z]/i.test(pw)) return 'Add at least one letter.';
      if (!/[0-9]/.test(pw)) return 'Add at least one number.';
      const local = String(email || '').split('@')[0].toLowerCase();
      if (local.length >= 4 && pw.toLowerCase().includes(local)) return 'Don’t use your email in your password.';
      if (pw !== again) return 'The two passwords don’t match.';
      return null;
    },

    // Members list filter: 'plus' (paying for Traveller Plus), 'free', or anything else for everyone.
    byPlan(list, f) { return f === 'plus' ? list.filter(m => m.plus === true) : f === 'free' ? list.filter(m => m.plus !== true) : list; },

    statTiles: o => [
      { label: 'Members', value: n(o.members), note: `${n(o.new_7d)} new this week · ${n(o.new_30d)} this month` },
      { label: 'Traveller Plus', value: n(o.plus_members), note: `${o.members ? Math.round((Number(o.plus_members) || 0) / o.members * 100) : 0}% of members pay` },
      { label: 'Active this week', value: n(o.active_7d), note: 'Signed in in the last 7 days' },
      { label: 'Trips planned', value: n(o.trips), note: `${n(o.upcoming_trips)} upcoming · ${n(o.saved_trips)} saved` },
      { label: 'Group trips', value: n(o.group_trips), note: `${n(o.friendships)} friendships` },
      { label: 'Places in database', value: n(o.places), note: 'Shared by every traveller' },
      { label: 'Photos', value: n(o.photos), note: 'On places and trips' },
    ],

    signupBars(list) {
      if (!Array.isArray(list)) return [];
      const max = Math.max(0, ...list.map(d => Number(d.n) || 0));
      return list.map(d => {
        const [, m, day] = String(d.day).split('-').map(Number), v = Number(d.n) || 0;
        return { label: `${day} ${MONTHS[m - 1] || ''}`, n: v, pct: max ? Math.round(v / max * 100) : 0 };
      });
    },

    ago(iso, now = Date.now()) {
      if (!iso) return 'Never';
      const s = (now - Date.parse(iso)) / 1000;
      if (s < 60) return 'Just now';
      if (s < 3600) return `${Math.floor(s / 60)} min ago`;
      if (s < 86400) { const h = Math.floor(s / 3600); return `${h} hour${h > 1 ? 's' : ''} ago`; }
      const d = Math.floor(s / 86400);
      return d === 1 ? 'Yesterday' : `${d} days ago`;
    },

    // Problem reports from travellers (report.js sends them; the problem_reports migration stores them).
    REPORT_STATUSES: [{ id: 'new', label: 'New' }, { id: 'in_progress', label: 'In progress' }, { id: 'resolved', label: 'Resolved' }],
    reportStatus(s) { return (K.REPORT_STATUSES.find(x => x.id === s) || K.REPORT_STATUSES[0]).label; },
    reportCounts(o) { const c = { new: 0, in_progress: 0, resolved: 0 }; for (const k in c) c[k] = Number(o && o[k]) || 0; c.open = c.new + c.in_progress; return c; },
    reportsTab: c => c.new ? `Reports (${c.new} new)` : 'Reports',

    // Site updates: major ones pop up once for every traveller, minor ones only go in "What's new".
    updateProblem({ level, title, body, version, days } = {}) {
      title = String(title || '').trim(); body = String(body || '').trim(); version = String(version || '').trim();
      if (level !== 'major' && level !== 'minor') return 'Choose major or minor.';
      if (!title) return 'Add a title.';
      if (title.length > 80) return 'Keep the title to 80 characters.';
      if (body.length < 5) return 'Add a few words about what changed.';
      if (body.length > 600) return 'Keep the details to 600 characters.';
      if (days !== undefined && days !== '' && days !== null && !K.SHOW_FOR.some(o => String(o.days) === String(days))) return 'Choose how long to show it.';
      if (version && !/^\d{1,4}(\.\d{1,4}){0,2}$/.test(version)) return 'Use a version like 1.4 or 1.4.2, or leave it blank.';
      return null;
    },

    SHOW_FOR: [{ days: 7, label: '1 week' }, { days: 14, label: '2 weeks' }, { days: 30, label: '1 month' }, { days: 90, label: '3 months' }, { days: null, label: 'Until I delete it' }],
    expiryText(iso, now = Date.now()) {
      if (!iso) return 'Shown until you delete it';
      const t = Date.parse(iso); if (t <= now) return 'No longer shown';
      const d = new Date(t); return `Shown until ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
    },

    // Place cards (public.places, any kind). Limits mirror the table's checks; the database enforces them again.
    urlOk: u => /^https:\/\/[^\s<>"']+$/.test(u) && u.length <= 298,
    vibeList: v => String(v || '').split(',').map(x => x.trim()).filter(Boolean),
    placeProblem({ name, area, cost, note, url, vibes } = {}) {
      name = String(name || '').trim(); area = String(area || '').trim(); cost = String(cost || '').trim(); note = String(note || '').trim(); url = String(url || '').trim();
      if (!name) return 'Add a name.';
      if (name.length > 80) return 'Keep the name to 80 characters.';
      if (area.length > 60) return 'Keep the area to 60 characters.';
      if (cost.length > 30) return 'Keep the cost to 30 characters.';
      if (note.length > 120) return 'Keep the note to 120 characters.';
      if (url && !K.urlOk(url)) return 'Use a full https:// link, or leave it blank.';
      const v = K.vibeList(vibes);
      if (v.length > 8) return 'Use up to 8 vibes.';
      if (!/^[A-Za-z &,-]{0,200}$/.test(v.join(','))) return 'Vibes can only use letters, spaces, & and -.';
      return null;
    },
    placeArgs(f) {
      const t = x => String(x == null ? '' : x).trim() || null;
      return { p: Number(f.id), n: String(f.name || '').trim(), a: t(f.area), c: t(f.cost), t: t(f.note), u: t(f.url), v: K.vibeList(f.vibes), l: f.listed === true };
    },

    hoursText: h => String(h || '').trim().slice(0, 300) || 'No opening hours saved yet.',
    TABS: ['overview', 'members', 'reports', 'places', 'updates', 'admins', 'settings'],
    // "#places?q=Café" opens the Places tab already searching for Café.
    parseHash(h) {
      const [t, qs = ''] = String(h || '').replace(/^#/, '').split('?'); let q = '';
      const m = /(?:^|&)q=([^&]*)/.exec(qs); if (m) { try { q = decodeURIComponent(m[1]).slice(0, 60); } catch (e) { q = ''; } }
      return { tab: K.TABS.includes(t) ? t : 'overview', q };
    },
    placeLink: name => { name = String(name || '').trim().slice(0, 60); return name ? '#places?q=' + encodeURIComponent(name) : null; },

    // Google audit button (Places tab): one plain sentence per result, and counts for the summary line.
    auditLine(r) {
      const name = r && r.name ? r.name : 'This place';
      if (!r || !r.found) return r && r.error ? `${name}: Couldn’t check this one. Try again later.` : `${name}: No safe match on Google, so it was left alone.`;
      if (r.closed) return `${name}: Google says it’s permanently closed. Check it, then unlist it if so.`;
      const bits = [r.hours ? `hours ${r.hours}` : 'no opening hours on Google'];
      if (r.moved >= 100) bits.push(`moved ${r.moved} m`);
      return `${name}: ${bits.join(', ')}.`;
    },
    auditSummary(rs) {
      const a = Array.isArray(rs) ? rs : [];
      return { total: a.length, withHours: a.filter(r => r.found && !r.closed && r.hours).length, closed: a.filter(r => r.found && r.closed).length, unmatched: a.filter(r => !r.found).length };
    },
    auditFriendly: code => code === 429 ? 'The monthly limit for Google lookups has been reached.' : code === 503 ? 'Google lookups are switched off.' : code === 401 || code === 403 ? 'Only admins can do that. Try signing in again.' : 'Something went wrong. Please try again.',

    friendly(e) {
      const code = e && e.code, msg = String((e && e.message) || '');
      if (code === '42501') return 'Only admins can do that. Try signing in again.';
      if (code === '23514') return 'That doesn’t look like an email address.';
      if (code === 'P0001' && msg.length < 120) return msg;
      return 'Something went wrong. Check your connection and try again.';
    },
  };

  if (typeof module !== 'undefined' && module.exports) { module.exports = K; return; }
  root.AdminKit = K;
  start(K);
})(typeof window !== 'undefined' ? window : globalThis);

function start(K) {
  const $ = s => document.querySelector(s);
  const E = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SUPA_JS = ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.1/dist/umd/supabase.js', 'sha384-2DeuFKyqIlpZfFmj+jl/+IbM3DwDM4vGKsvK0fI32E0ZDt24W33hB6pka4RAdbz2'];
  let sb, me = null;

  const say = (el, text, ok) => { el.textContent = text || ''; el.className = 'msg' + (text ? (ok ? ' ok' : ' bad') : ''); };
  const only = id => { for (const s of ['loading', 'signin', 'denied', 'admin']) $('#' + s).hidden = s !== id; $('#topNav').hidden = id === 'signin' || id === 'loading'; };
  const focus = sel => setTimeout(() => { const h = $(sel); if (h) h.focus(); }, 30);
  const rpc = async (name, args) => { const { data, error } = await sb.rpc(name, args); if (error) throw error; return data; };
  const busy = (form, on) => form.querySelectorAll('button[type=submit]').forEach(b => { b.disabled = on; });

  function loadScript([src, sri]) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.integrity = sri; s.crossOrigin = 'anonymous'; s.onload = res; s.onerror = rej; document.head.append(s); });
  }

  async function boot() {
    const cfg = window.TRAVELLER_CONFIG;
    try { await loadScript(SUPA_JS); } catch (e) { $('#loading').textContent = 'Couldn’t load. Check your connection and refresh.'; return; }
    sb = window.supabase.createClient(cfg.url, cfg.key);
    const { data } = await sb.auth.getSession();
    me = data.session ? data.session.user : null;
    route();
  }

  async function route() {
    if (!me) { only('signin'); focus('#h-in'); return; }
    let ok = false;
    try { ok = await rpc('is_admin'); } catch (e) { ok = false; }
    if (!ok) { $('#noWho').textContent = me.email; only('denied'); focus('#h-no'); return; }
    $('#whoAmI').textContent = `Signed in as ${me.email}`;
    only('admin'); tab(); focus('#h-admin'); reportBadge();
  }

  // Tabs follow the URL hash, so the back button and links work.
  const loaded = {};
  function tab() {
    const { tab: t, q } = K.parseHash(location.hash);
    if (t === 'places' && q && $('#plQ').value !== q) { $('#plQ').value = q; loaded.places = false; }
    document.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== t; });
    document.querySelectorAll('[data-tab]').forEach(a => { if (a.dataset.tab === t) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (!loaded[t]) { loaded[t] = true; ({ overview, members, reports, places, updates, admins, settings })[t](); }
  }
  window.addEventListener('hashchange', () => { if (!$('#admin').hidden) tab(); });

  async function overview() {
    const tiles = $('#tiles');
    try {
      const o = await rpc('admin_overview');
      tiles.innerHTML = K.statTiles(o).map(t => `<li class="tile pop"><span>${E(t.label)}</span><b>${E(t.value)}</b><small class="meta">${E(t.note)}</small></li>`).join('');
      const bars = K.signupBars(o.signups), total = bars.reduce((a, b) => a + b.n, 0);
      $('#suSum').textContent = `${total} joined in the last two weeks.`;
      $('#suChart').innerHTML = `<div class="bars" role="img" aria-label="${E(bars.map(b => `${b.label}: ${b.n}`).join(', '))}">${bars.map(b => `<div class="bar">${b.n ? `<b>${b.n}</b>` : ''}<i style="height:${b.pct}%"></i></div>`).join('')}</div>
        <div class="days" aria-hidden="true">${bars.map(b => `<span>${E(b.label)}</span>`).join('')}</div>`;
      const top = o.top_cities || [];
      $('#cities').innerHTML = top.length ? top.map(c => `<li><span>${E(c.city)}</span><b>${E(c.n)} trip${c.n == 1 ? '' : 's'}</b></li>`).join('') : '<li class="meta">No trips yet.</li>';
    } catch (e) { tiles.innerHTML = `<li class="msg bad">${E(K.friendly(e))}</li>`; }
  }
  $('#refresh').addEventListener('click', overview);

  let all = [];
  async function members() {
    const q = $('#memQ').value.trim();
    $('#memCount').textContent = 'Loading members…';
    try { all = await rpc('admin_members', { q }); paintMembers(q); }
    catch (e) { all = []; $('#memRows').innerHTML = ''; $('#memCount').textContent = K.friendly(e); }
  }
  function paintMembers(q = $('#memQ').value.trim()) {
    const f = $('#memPlan').value, list = K.byPlan(all, f), paying = all.filter(m => m.plus === true).length;
    const which = f === 'plus' ? ' on Traveller Plus' : f === 'free' ? ' on the free plan' : '';
    $('#memCount').textContent = `${list.length}${all.length >= 500 ? '+' : ''} member${list.length === 1 ? '' : 's'}${which}${q ? ` matching “${q}”` : ''}. ${paying} of ${all.length} shown pay for Plus.`;
    $('#memRows').innerHTML = list.map(m => `<tr><td><b>${E(m.display_name)}</b> ${m.admin ? '<span class="pill">Admin</span>' : ''}<br><span class="meta">@${E(m.username)}</span></td>
        <td>${m.plus ? '<span class="pill warn">Plus</span>' : '<span class="meta">Free</span>'}</td><td>${E(m.email)}</td><td>${E(new Date(m.joined).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }))}</td><td>${E(K.ago(m.last_seen))}</td><td>${E(m.trips)}</td></tr>`).join('');
  }
  $('#memPlan').addEventListener('change', () => paintMembers());
  $('#memForm').addEventListener('submit', e => { e.preventDefault(); members(); });

  // Reports: newest first, filtered by status. Each one can be moved along with an optional note.
  const RL = (kind, cat) => (window.RP ? window.RP.label(kind, cat) : cat);
  async function reportBadge() { try { $('#repTab').textContent = K.reportsTab(K.reportCounts(await rpc('admin_report_counts'))); } catch (e) { /* the tab still works */ } }
  async function reports() {
    const box = $('#repList'), f = $('#repShow').value;
    $('#repCountMsg').textContent = 'Loading reports…';
    try {
      const list = await rpc('admin_reports', { f });
      const which = { open: 'open', all: '', new: 'new', in_progress: 'in progress', resolved: 'resolved' }[f] || '';
      $('#repCountMsg').textContent = `${list.length}${list.length >= 300 ? '+' : ''} ${which ? which + ' ' : ''}report${list.length === 1 ? '' : 's'}.`;
      box.innerHTML = list.length ? list.map(r => `<li class="rep pop"><div class="rephd"><span class="pill${r.status === 'new' ? ' warn' : ''}">${E(K.reportStatus(r.status))}</span>
          <b>${E(RL(r.kind, r.category))}</b><span class="meta">${r.kind === 'place' ? `Place: ${E(r.place_name || 'unknown')}${r.place_id ? ` · id ${E(r.place_id)}` : ''}` : 'Site'}</span></div>
        <p class="repbody">${E(r.details)}</p>
        ${r.kind === 'place' && K.placeLink(r.place_name) ? `<p><a class="btn small" href="${E(K.placeLink(r.place_name))}">Edit this card<span class="sr"> for ${E(r.place_name)}</span></a></p>` : ''}
        <p class="meta">From ${r.username ? `@${E(r.username)}` : 'a deleted account'} · ${E(K.ago(r.created_at))}${r.page ? ` · on ${E(r.page)}` : ''}</p>
        ${r.ua ? `<details class="meta"><summary>Device</summary>${E(r.ua)}</details>` : ''}
        <form class="row repform" data-rep="${E(r.id)}"><div><label for="rs-${E(r.id)}">Status</label><select id="rs-${E(r.id)}">${K.REPORT_STATUSES.map(s => `<option value="${s.id}"${s.id === r.status ? ' selected' : ''}>${s.label}</option>`).join('')}</select></div>
          <div><label for="rn-${E(r.id)}">Note for admins <span class="meta">(optional)</span></label><input id="rn-${E(r.id)}" type="text" maxlength="500" value="${E(r.admin_note || '')}" autocomplete="off"></div>
          <button class="btn small" type="submit">Save</button></form></li>`).join('') : '<li class="meta">Nothing here. All clear!</li>';
    } catch (e) { box.innerHTML = ''; $('#repCountMsg').textContent = K.friendly(e); }
  }
  $('#repShow').addEventListener('change', reports);
  $('#repList').addEventListener('submit', async e => {
    const f = e.target.closest('[data-rep]'); if (!f) return;
    e.preventDefault();
    const id = f.dataset.rep, s = $('#rs-' + id).value, note = $('#rn-' + id).value.trim();
    busy(f, true);
    try { await rpc('admin_set_report', { r: Number(id), s, note: note || null }); say($('#repMsg'), `Report marked ${K.reportStatus(s).toLowerCase()}.`, true); reportBadge(); }
    catch (x) { say($('#repMsg'), K.friendly(x)); } finally { busy(f, false); }
  });

  // Activity cards: search, edit the text fields, save. The server re-checks admin rights and every value.
  let found = [];
  async function places() {
    const q = $('#plQ').value.trim(), box = $('#plList');
    $('#plCount').textContent = 'Loading places…';
    try {
      found = await rpc('admin_places', { q });
      $('#plCount').textContent = `${found.length}${found.length >= 100 ? '+' : ''} place${found.length === 1 ? '' : 's'}${q ? ` matching “${q}”` : ''}.`;
      box.innerHTML = found.length ? found.map(p => `<li class="rep"><form class="plform" data-pl="${E(p.id)}" novalidate>
        <div class="rephd"><b>${E(p.name)}</b><span class="meta">${E(p.city_id)} · ${E(p.kind)}</span></div>
        <div class="row"><div><label for="pn-${E(p.id)}">Name</label><input id="pn-${E(p.id)}" name="name" maxlength="80" required value="${E(p.name)}" autocomplete="off"></div>
          <div><label for="pa-${E(p.id)}">Area</label><input id="pa-${E(p.id)}" name="area" maxlength="60" value="${E(p.area || '')}" autocomplete="off"></div>
          <div><label for="pc-${E(p.id)}">Cost</label><input id="pc-${E(p.id)}" name="cost" maxlength="30" value="${E(p.cost || '')}" autocomplete="off"></div></div>
        <div class="row"><div><label for="pt-${E(p.id)}">Note</label><input id="pt-${E(p.id)}" name="note" maxlength="120" value="${E(p.note || '')}" autocomplete="off"></div>
          <div><label for="pu-${E(p.id)}">Website <span class="meta">(https://)</span></label><input id="pu-${E(p.id)}" name="url" type="url" maxlength="298" value="${E(p.url || '')}" autocomplete="off"></div>
          <div><label for="pv-${E(p.id)}">Vibes <span class="meta">(comma separated)</span></label><input id="pv-${E(p.id)}" name="vibes" value="${E((p.vibes || []).join(', '))}" autocomplete="off"></div></div>
        <p class="meta"><b>Opening hours:</b> ${E(K.hoursText(p.hours))}${p.found_website && !p.url ? `<br>Website found by lookup: ${E(p.found_website)}` : ''}</p>
        <label class="check"><input id="pl-${E(p.id)}" name="listed" type="checkbox"${p.listed ? ' checked' : ''}> Suggest to travellers</label>
        <p class="msg" role="status" aria-live="polite"></p>
        <button class="btn small" type="submit" aria-label="Save changes to ${E(p.name)}">Save</button></form></li>`).join('') : '<li class="meta">No places found.</li>';
    } catch (e) { box.innerHTML = ''; $('#plCount').textContent = K.friendly(e); }
  }
  $('#plRefresh').addEventListener('click', places);
  $('#plForm').addEventListener('submit', e => { e.preventDefault(); places(); });
  $('#plList').addEventListener('submit', async e => {
    const f = e.target.closest('[data-pl]'); if (!f) return;
    e.preventDefault();
    const msg = f.querySelector('.msg'), g = n => f.elements[n], vals = { id: f.dataset.pl, name: g('name').value, area: g('area').value, cost: g('cost').value, note: g('note').value, url: g('url').value, vibes: g('vibes').value, listed: g('listed').checked };
    const p = K.placeProblem(vals);
    if (p) { say(msg, p); const bad = /name/i.test(p) ? 'name' : /area/i.test(p) ? 'area' : /cost/i.test(p) ? 'cost' : /note/i.test(p) ? 'note' : /link/i.test(p) ? 'url' : 'vibes'; g(bad).focus(); return; }
    busy(f, true); say(msg, 'Saving…', true);
    try { await rpc('admin_update_place', K.placeArgs(vals)); say(msg, 'Saved. Travellers will see the change.', true); f.querySelector('.rephd b').textContent = vals.name.trim(); }
    catch (x) { say(msg, K.friendly(x)); } finally { busy(f, false); }
  });

  // Google audit: preview first (saves nothing), then save the same batch. The database backs every row up, so it can be undone.
  let auditN = 5;
  const auditRun = async dry => {
    const msg = $('#auAudMsg'), out = $('#auOut'), { data } = await sb.auth.getSession();
    if (!data.session) return say(msg, 'Sign in again.');
    ['#auPrev', '#auSave'].forEach(i => { $(i).disabled = true; });
    say(msg, dry ? 'Checking with Google…' : 'Saving…', true); out.innerHTML = '';
    try {
      const r = await fetch('/api/plus?do=audit', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token }, body: JSON.stringify({ n: auditN, dry: dry ? '1' : '0' }) });
      if (!r.ok) { say(msg, K.auditFriendly(r.status)); return; }
      const j = await r.json(), s = K.auditSummary(j.results);
      if (j.done || !s.total) { say(msg, 'Every place has been checked. Nothing left.', true); return; }
      out.innerHTML = j.results.map(x => `<li>${E(K.auditLine(x))}</li>`).join('');
      say(msg, dry ? `Preview of ${s.total}: ${s.withHours} with hours, ${s.closed} closed, ${s.unmatched} left alone. Nothing saved yet.` : `Saved ${s.total} places.`, true);
      $('#auSave').hidden = !dry;
    } catch (e) { say(msg, K.auditFriendly(0)); } finally { $('#auPrev').disabled = false; $('#auSave').disabled = false; }
  };
  $('#auPrev').addEventListener('click', () => { auditN = Math.max(1, Math.min(20, parseInt($('#auN').value, 10) || 5)); auditRun(true); });
  $('#auSave').addEventListener('click', () => auditRun(false));

  // Site updates: post one, see what's been posted, delete a mistake (two clicks, like removing an admin).
  async function updates() {
    const ul = $('#updList');
    try {
      const list = await rpc('admin_updates');
      ul.innerHTML = list.length ? list.map(u => `<li class="rep"><div class="rephd"><span class="pill${u.level === 'major' ? ' warn' : ''}">${u.level === 'major' ? 'Major' : 'Minor'}</span><b>${E(u.title)}</b>
          <span class="meta">${E(K.ago(u.published_at))}${u.version ? ` · version ${E(u.version)}` : ''} · ${E(K.expiryText(u.expires_at))}</span></div><p class="repbody">${E(u.body)}</p>
          <button class="btn small" type="button" data-upd-rm="${E(u.id)}" aria-label="Delete update: ${E(u.title)}">Delete</button></li>`).join('') : '<li class="meta">No updates posted yet.</li>';
    } catch (e) { ul.innerHTML = ''; say($('#updMsg'), K.friendly(e)); }
  }
  // Asks the server to send alerts for the post just saved; who gets it comes from the database, and a failure never blocks posting.
  const sendAlerts = () => sb.auth.getSession().then(({ data }) => data.session && fetch('/api/push', { method: 'POST', headers: { Authorization: 'Bearer ' + data.session.access_token } })).catch(() => {});
  $('#updForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.currentTarget, u = { level: (f.querySelector('[name=updLevel]:checked') || {}).value, title: $('#updTitle').value, body: $('#updBody').value, version: $('#updVer').value, days: $('#updDays').value };
    const p = K.updateProblem(u);
    if (p) { say($('#updMsg'), p); ($('#updTitle').value.trim() ? (/version/.test(p) ? $('#updVer') : $('#updBody')) : $('#updTitle')).focus(); return; }
    busy(f, true);
    try { await rpc('admin_add_update', { l: u.level, t: u.title.trim(), b: u.body.trim(), v: u.version.trim() || null, days: u.days === '' ? null : Number(u.days) }); f.reset(); sendAlerts();
      say($('#updMsg'), u.level === 'major' ? 'Posted. Travellers will see it pop up next time they open Traveller.' : 'Posted to What’s new.', true); await updates(); }
    catch (x) { say($('#updMsg'), K.friendly(x)); } finally { busy(f, false); }
  });
  $('#updList').addEventListener('click', async e => {
    const b = e.target.closest('[data-upd-rm]'); if (!b) return;
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Click again to delete'; return; }
    b.disabled = true;
    try { await rpc('admin_delete_update', { u: Number(b.dataset.updRm) }); say($('#updMsg'), 'Update deleted.', true); await updates(); $('#updTitle').focus(); }
    catch (x) { b.disabled = false; say($('#updMsg'), K.friendly(x)); }
  });

  async function admins() {
    const ul = $('#admList');
    try {
      const list = await rpc('admin_list');
      ul.innerHTML = list.map(a => `<li><b>${E(a.email)}</b>${a.you ? '<span class="pill">You</span>' : a.has_account ? '' : '<span class="pill warn">No confirmed account yet</span>'}
        ${a.you ? '' : `<button class="btn small" type="button" data-rm="${E(a.email)}" aria-label="Remove ${E(a.email)} as admin">Remove</button>`}</li>`).join('');
    } catch (e) { say($('#admMsg'), K.friendly(e)); }
  }
  $('#admList').addEventListener('click', async e => {
    const b = e.target.closest('[data-rm]'); if (!b) return;
    const email = b.dataset.rm;
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Click again to remove'; return; }
    b.disabled = true;
    try { await rpc('admin_remove', { e: email }); say($('#admMsg'), `${email} is no longer an admin.`, true); await admins(); $('#admEmail').focus(); }
    catch (x) { b.disabled = false; say($('#admMsg'), K.friendly(x)); }
  });
  $('#admForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.currentTarget, input = $('#admEmail'), email = input.value.trim().toLowerCase();
    if (!K.emailOk(email)) { say($('#admMsg'), 'Enter a full email address, like name@example.com.'); input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
    input.removeAttribute('aria-invalid'); busy(f, true);
    try { await rpc('admin_add', { e: email }); input.value = ''; say($('#admMsg'), `${email} is now an admin.`, true); await admins(); }
    catch (x) { say($('#admMsg'), K.friendly(x)); }
    busy(f, false);
  });

  function settings() { /* nothing to load: just the password form */ }

  const showToggle = (box, ids) => box.addEventListener('change', () => ids.forEach(id => { $(id).type = box.checked ? 'text' : 'password'; }));
  showToggle($('#pwShow'), ['#pwOld', '#pwNew', '#pwAgain']);

  $('#pwForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.currentTarget, msg = $('#pwMsg'), old = $('#pwOld').value, pw = $('#pwNew').value;
    if (!old) { say(msg, 'Enter your current password.'); $('#pwOld').focus(); return; }
    const p = K.passwordProblem(pw, $('#pwAgain').value, me.email);
    if (p) { say(msg, p); $('#pwNew').focus(); return; }
    busy(f, true); say(msg, 'Saving…', true);
    try {
      const chk = await sb.auth.signInWithPassword({ email: me.email, password: old });
      if (chk.error) { say(msg, 'Your current password isn’t right.'); $('#pwOld').focus(); return; }
      const { error } = await sb.auth.updateUser({ password: pw });
      if (error) { say(msg, error.message && error.message.length < 140 ? error.message : 'Couldn’t change your password. Try again.'); return; }
      f.reset(); say(msg, 'Password changed. Use it next time you sign in.', true);
    } catch (x) { say(msg, K.friendly(x)); } finally { busy(f, false); }
  });

  $('#inForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.currentTarget, msg = $('#inMsg'), email = $('#inEmail').value.trim(), pw = $('#inPass').value;
    if (!K.emailOk(email) || !pw) { say(msg, 'Enter your email and password.'); return; }
    busy(f, true); say(msg, '');
    const { data, error } = await sb.auth.signInWithPassword({ email, password: pw });
    busy(f, false);
    if (error) { say(msg, 'That email and password don’t match an account.'); $('#inPass').focus(); return; }
    me = data.user; $('#inPass').value = ''; route();
  });

  $('#signOut').addEventListener('click', async () => { await sb.auth.signOut(); me = null; for (const k in loaded) delete loaded[k]; location.hash = ''; route(); });

  boot();
}
