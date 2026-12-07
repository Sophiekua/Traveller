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

    keyProblem(key, again) {
      key = String(key || '');
      if (key.length < 12) return 'Use at least 12 characters.';
      if (key.length > 100) return 'Use 100 characters or fewer.';
      if (key !== again) return 'The two keys don’t match.';
      return null;
    },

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
    only('admin'); tab(); focus('#h-admin');
  }

  // Tabs follow the URL hash, so the back button and links work.
  const TABS = ['overview', 'members', 'admins', 'settings'], loaded = {};
  function tab() {
    const t = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
    document.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== t; });
    document.querySelectorAll('[data-tab]').forEach(a => { if (a.dataset.tab === t) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (!loaded[t]) { loaded[t] = true; ({ overview, members, admins, settings })[t](); }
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
      keyState(o.unlock_key_set);
    } catch (e) { tiles.innerHTML = `<li class="msg bad">${E(K.friendly(e))}</li>`; }
  }
  $('#refresh').addEventListener('click', overview);

  async function members() {
    const q = $('#memQ').value.trim(), rows = $('#memRows');
    $('#memCount').textContent = 'Loading members…';
    try {
      const list = await rpc('admin_members', { q });
      $('#memCount').textContent = `${list.length}${list.length >= 500 ? '+' : ''} member${list.length === 1 ? '' : 's'}${q ? ` matching “${q}”` : ''}.`;
      rows.innerHTML = list.map(m => `<tr><td><b>${E(m.display_name)}</b> ${m.admin ? '<span class="pill">Admin</span>' : ''}${m.plus ? ' <span class="pill warn">Plus</span>' : ''}<br><span class="meta">@${E(m.username)}</span></td>
        <td>${E(m.email)}</td><td>${E(new Date(m.joined).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }))}</td><td>${E(K.ago(m.last_seen))}</td><td>${E(m.trips)}</td></tr>`).join('');
    } catch (e) { rows.innerHTML = ''; $('#memCount').textContent = K.friendly(e); }
  }
  $('#memForm').addEventListener('submit', e => { e.preventDefault(); members(); });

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

  function keyState(set) { const s = $('#keyState'); s.textContent = set ? 'Set on this page' : 'Not set here yet (the server’s original key works)'; s.className = 'pill' + (set ? '' : ' warn'); }
  async function settings() { if (!loaded.overview) { try { keyState((await rpc('admin_overview')).unlock_key_set); } catch (e) { /* shown elsewhere */ } } }

  const showToggle = (box, ids) => box.addEventListener('change', () => ids.forEach(id => { $(id).type = box.checked ? 'text' : 'password'; }));
  showToggle($('#pwShow'), ['#pwOld', '#pwNew', '#pwAgain']);
  showToggle($('#keyShow'), ['#keyNew', '#keyAgain']);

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

  $('#keyForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.currentTarget, msg = $('#keyMsg'), key = $('#keyNew').value;
    const p = K.keyProblem(key, $('#keyAgain').value);
    if (p) { say(msg, p); $('#keyNew').focus(); return; }
    busy(f, true); say(msg, 'Saving…', true);
    try {
      const { data } = await sb.auth.getSession();
      if (!data.session) { say(msg, 'Your sign-in ran out. Sign in again.'); return; }
      const r = await fetch('/api/admin-unlock', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token }, body: JSON.stringify({ key }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) { say(msg, b.error || 'Couldn’t save the key. Try again.'); return; }
      f.reset(); keyState(true); say(msg, 'New access key set. The old one stops working within a minute.', true);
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
