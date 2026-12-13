// Pure helpers behind the admin page (admin.js). The page itself is checked by hand; every admin action is checked again by the database.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const K = require('./admin.js');

test('emailOk accepts real-looking emails only', () => {
  assert.equal(K.emailOk('a.b@example.co.uk'), true);
  assert.equal(K.emailOk(' Friend@Example.com '), true);
  for (const e of ['', 'nope', 'a@b', 'a b@c.com', 'a@@b.com', 'x'.repeat(70) + '@a.com', null]) assert.equal(K.emailOk(e), false, String(e));
});

test('passwordProblem explains what is wrong, in plain words', () => {
  assert.equal(K.passwordProblem('Sunny-beach-42', 'Sunny-beach-42', 'me@x.com'), null);
  assert.match(K.passwordProblem('short1', 'short1'), /at least 10/);
  assert.match(K.passwordProblem('onlyletterslong', 'onlyletterslong'), /number/);
  assert.match(K.passwordProblem('1234567890123', '1234567890123'), /letter/);
  assert.match(K.passwordProblem('Sunny-beach-42', 'Sunny-beach-43'), /match/);
  assert.match(K.passwordProblem('traveller99xx', 'traveller99xx', 'traveller99@x.com'), /email/);
});

test('byPlan: all members, only Plus, or only free', () => {
  const list = [{ username: 'a', plus: true }, { username: 'b', plus: false }, { username: 'c' }];
  assert.deepEqual(K.byPlan(list, 'all').map(m => m.username), ['a', 'b', 'c']);
  assert.deepEqual(K.byPlan(list, 'plus').map(m => m.username), ['a']);
  assert.deepEqual(K.byPlan(list, 'free').map(m => m.username), ['b', 'c']);
  assert.deepEqual(K.byPlan(list, 'nonsense').map(m => m.username), ['a', 'b', 'c']);
});

test('statTiles turns the overview into labelled numbers', () => {
  const t = K.statTiles({ members: 1200, new_7d: 4, new_30d: 10, active_7d: 3, trips: 9, saved_trips: 2, upcoming_trips: 5, group_trips: 1, friendships: 6, places: 70, photos: 8 });
  assert.equal(t[0].label, 'Members'); assert.equal(t[0].value, '1,200'); assert.match(t[0].note, /4 new this week/);
  assert.ok(t.every(x => x.label && typeof x.value === 'string'));
  assert.equal(K.statTiles({})[0].value, '0', 'missing numbers show as 0');
  const plus = K.statTiles({ plus_members: 3, members: 10 }).find(x => x.label === 'Traveller Plus');
  assert.equal(plus.value, '3'); assert.match(plus.note, /30% of members/);
});

test('signupBars scales to the busiest day and labels each day', () => {
  const b = K.signupBars([{ day: '2026-12-06', n: 2 }, { day: '2026-12-07', n: 4 }, { day: '2026-12-08', n: 0 }]);
  assert.deepEqual(b.map(x => x.pct), [50, 100, 0]);
  assert.equal(b[1].label, '7 Dec'); assert.equal(b[1].n, 4);
  assert.deepEqual(K.signupBars([{ day: '2026-12-06', n: 0 }]).map(x => x.pct), [0], 'no divide by zero');
  assert.deepEqual(K.signupBars(null), []);
});

test('ago says how long since someone was last seen', () => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  assert.equal(K.ago(null, now), 'Never');
  assert.equal(K.ago('2026-12-07T11:59:30Z', now), 'Just now');
  assert.equal(K.ago('2026-12-07T09:00:00Z', now), '3 hours ago');
  assert.equal(K.ago('2026-12-06T09:00:00Z', now), 'Yesterday');
  assert.equal(K.ago('2026-11-27T12:00:00Z', now), '10 days ago');
});

test('friendly turns database errors into words, without leaking internals', () => {
  assert.match(K.friendly({ code: '42501', message: 'Admins only' }), /admin/i);
  assert.match(K.friendly({ code: '23514', message: 'new row violates check constraint "admins_email_check"' }), /email/i);
  assert.equal(K.friendly({ code: 'P0001', message: 'You can’t remove yourself. Ask another admin.' }), 'You can’t remove yourself. Ask another admin.');
  assert.match(K.friendly(new Error('Failed to fetch')), /try again/i);
});

test('admin.html: no inline scripts or handlers, labelled fields, a main landmark', () => {
  const html = fs.readFileSync(path.join(__dirname, 'admin.html'), 'utf8');
  for (const t of html.match(/<script\b[^>]*>/gi) || []) assert.match(t, /\ssrc="[a-z]+\.js"/, t);
  assert.doesNotMatch(html, /\son[a-z]{3,20}\s*=\s*["']/i);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, 'admin.js'), 'utf8'), /\son[a-z]{3,20}\s*=\s*["'\\]/i);
  assert.match(html, /<main\b/); assert.match(html, /<html lang="en"/);
  for (const [, id] of html.matchAll(/<input[^>]*\sid="([^"]+)"/g)) assert.match(html, new RegExp(`for="${id}"`), 'label for #' + id);
  assert.doesNotMatch(html, /Travell3r|kuasspam/i, 'no admin password or email in the page');
});

test('reportCounts counts reports by status, and the Reports tab says how many are new', () => {
  const c = K.reportCounts({ new: 3, in_progress: 1, resolved: 7 });
  assert.deepEqual(c, { new: 3, in_progress: 1, resolved: 7, open: 4 });
  assert.deepEqual(K.reportCounts(null), { new: 0, in_progress: 0, resolved: 0, open: 0 });
  assert.equal(K.reportsTab(c), 'Reports (3 new)');
  assert.equal(K.reportsTab(K.reportCounts({})), 'Reports');
});

test('reportStatus names each status in words and only allows the three real ones', () => {
  assert.deepEqual(K.REPORT_STATUSES.map(s => s.id), ['new', 'in_progress', 'resolved']);
  assert.equal(K.reportStatus('in_progress'), 'In progress');
  assert.equal(K.reportStatus('resolved'), 'Resolved');
  assert.equal(K.reportStatus('weird'), 'New');
});

test('admin.html has a Reports tab with a status filter, and loads report.js for category names', () => {
  const html = fs.readFileSync(path.join(__dirname, 'admin.html'), 'utf8');
  assert.match(html, /<a href="#reports" data-tab="reports"/);
  assert.match(html, /data-panel="reports"/);
  assert.match(html, /<label for="repShow">/);
  assert.ok(html.indexOf('src="report.js"') > -1 && html.indexOf('src="report.js"') < html.indexOf('src="admin.js"'));
});

test('updateProblem: a site update needs a type, a short title and details', () => {
  const ok = { level: 'minor', title: 'Faster maps', body: 'Maps now load twice as fast.' };
  assert.equal(K.updateProblem(ok), null);
  assert.equal(K.updateProblem({ ...ok, level: 'huge' }), 'Choose major or minor.');
  assert.equal(K.updateProblem({ ...ok, title: '  ' }), 'Add a title.');
  assert.equal(K.updateProblem({ ...ok, title: 'x'.repeat(81) }), 'Keep the title to 80 characters.');
  assert.equal(K.updateProblem({ ...ok, body: 'Hi' }), 'Add a few words about what changed.');
  assert.equal(K.updateProblem({ ...ok, body: 'x'.repeat(601) }), 'Keep the details to 600 characters.');
  assert.equal(K.updateProblem({ ...ok, version: '1.2.0' }), null);
  assert.equal(K.updateProblem({ ...ok, version: 'v1 <b>' }), 'Use a version like 1.4 or 1.4.2, or leave it blank.');
});

test('SHOW_FOR offers set time frames and "until I delete it"; updateProblem only accepts those', () => {
  assert.deepEqual(K.SHOW_FOR.map(o => o.days), [7, 14, 30, 90, null]);
  const ok = { level: 'minor', title: 'Faster maps', body: 'Maps load faster.' };
  assert.equal(K.updateProblem({ ...ok, days: '30' }), null);
  assert.equal(K.updateProblem({ ...ok, days: '' }), null);
  assert.equal(K.updateProblem({ ...ok, days: '5' }), 'Choose how long to show it.');
});

test('expiryText says how long an update stays on the main page', () => {
  const now = Date.parse('2026-12-09T10:00:00Z');
  assert.equal(K.expiryText(null, now), 'Shown until you delete it');
  assert.equal(K.expiryText('2026-12-20T10:00:00Z', now), 'Shown until 20 Dec');
  assert.equal(K.expiryText('2026-12-08T10:00:00Z', now), 'No longer shown');
});

test('page: posting an update asks the server to send alerts, but only after it was saved', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, 'admin.js'), 'utf8');
  const i = src.indexOf("rpc('admin_add_update'");
  assert.ok(i > 0 && src.slice(i, i + 300).includes('sendAlerts()'), 'sendAlerts runs right after the post is saved');
  assert.match(src, /sendAlerts = [^\n]*fetch\('\/api\/push', \{ method: 'POST', headers: \{ Authorization: 'Bearer '/);
});

test('placeProblem checks an edited activity card the same way the database does', () => {
  const ok = { name: 'Pottery class', area: 'Shoreditch', cost: '£45', note: 'Book ahead', url: 'https://example.com/pottery', vibes: 'Creative, Hands-on' };
  assert.equal(K.placeProblem(ok), null);
  assert.equal(K.placeProblem({ name: 'Park' }), null, 'everything but the name is optional');
  assert.equal(K.placeProblem({ ...ok, name: '  ' }), 'Add a name.');
  assert.equal(K.placeProblem({ ...ok, name: 'x'.repeat(81) }), 'Keep the name to 80 characters.');
  assert.equal(K.placeProblem({ ...ok, area: 'x'.repeat(61) }), 'Keep the area to 60 characters.');
  assert.equal(K.placeProblem({ ...ok, cost: 'x'.repeat(31) }), 'Keep the cost to 30 characters.');
  assert.equal(K.placeProblem({ ...ok, note: 'x'.repeat(121) }), 'Keep the note to 120 characters.');
  for (const u of ['http://example.com', 'javascript:alert(1)', 'https://a b.com', 'https://x.com/<b>', 'example.com'])
    assert.equal(K.placeProblem({ ...ok, url: u }), 'Use a full https:// link, or leave it blank.', u);
  assert.equal(K.placeProblem({ ...ok, url: 'https://e.com/' + 'x'.repeat(290) }), 'Use a full https:// link, or leave it blank.');
  assert.equal(K.placeProblem({ ...ok, vibes: 'Fun, Cosy, Arty, Calm, Wild, Lively, Quiet, Foodie, One too many' }), 'Use up to 8 vibes.');
  assert.equal(K.placeProblem({ ...ok, vibes: 'Fun <b>' }), 'Vibes can only use letters, spaces, & and -.');
});

test('placeArgs trims the form into the values the server function takes, blank meaning cleared', () => {
  const a = K.placeArgs({ id: '7', name: '  Pottery  ', area: ' ', cost: '£45', note: '', url: ' https://e.com ', vibes: ' Fun ,Cosy,, ', listed: true });
  assert.deepEqual(a, { p: 7, n: 'Pottery', a: null, c: '£45', t: null, u: 'https://e.com', v: ['Fun', 'Cosy'], l: true });
  assert.deepEqual(K.placeArgs({ id: 1, name: 'A', vibes: '' }).v, []);
});

test('friendly passes on short place-edit messages from the server', () => {
  assert.equal(K.friendly({ code: 'P0001', message: 'That activity no longer exists.' }), 'That activity no longer exists.');
});

test('admin.html has a Places tab with a search and a list; admin.js sends edits only through admin_update_place', () => {
  const html = fs.readFileSync(path.join(__dirname, 'admin.html'), 'utf8'), js = fs.readFileSync(path.join(__dirname, 'admin.js'), 'utf8');
  assert.match(html, /<a href="#places" data-tab="places"/);
  assert.match(html, /data-panel="places"/); assert.match(html, /<label for="plQ">/); assert.match(html, /id="plList"/);
  assert.match(js, /rpc\('admin_update_place'/); assert.match(js, /rpc\('admin_places'/);
  assert.doesNotMatch(js, /\.from\(['"]places['"]\)/, 'never writes the table directly');
});

test('migration: place edits are admin-only, validated, and never touch ownership or location', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '20261213000000_admin_edit_places.sql'), 'utf8');
  for (const fn of ['admin_places', 'admin_update_place']) {
    const body = sql.slice(sql.indexOf('function public.' + fn));
    assert.ok(body.indexOf('private.need_admin()') > 0 && body.indexOf('private.need_admin()') < body.indexOf('$$;'), fn + ' checks admin first');
    assert.match(sql, new RegExp(`revoke execute on function[^;]*${fn}[^;]*from public, anon`));
    assert.match(sql, new RegExp(`grant execute on function[^;]*${fn}[^;]*to authenticated`));
  }
  assert.match(sql, /security definer set search_path = ''/);
  assert.doesNotMatch(sql, /set\s+[^;]*\b(lat|lon|added_by|name_key|kind)\s*=/i, 'only card text fields are updated');
});

test('parseHash reads the tab and an optional search from the address; placeLink builds one for a report', () => {
  assert.deepEqual(K.parseHash('#members'), { tab: 'members', q: '' });
  assert.deepEqual(K.parseHash(''), { tab: 'overview', q: '' });
  assert.deepEqual(K.parseHash('#nonsense'), { tab: 'overview', q: '' });
  assert.deepEqual(K.parseHash('#places?q=Caf%C3%A9%20Lune'), { tab: 'places', q: 'Café Lune' });
  assert.deepEqual(K.parseHash('#places?q=%E0%A4%A'), { tab: 'places', q: '' }, 'a broken search never throws');
  assert.equal(K.parseHash('#places?q=' + 'x'.repeat(200)).q.length, 60, 'search is capped like the server');
  assert.equal(K.placeLink('Café Lune & Co'), '#places?q=Caf%C3%A9%20Lune%20%26%20Co');
  assert.equal(K.placeLink('  '), null, 'no name, no link');
});

test('page: a place report links to its card in the Places tab', () => {
  const js = fs.readFileSync(path.join(__dirname, 'admin.js'), 'utf8');
  assert.match(js, /K\.placeLink\(r\.place_name\)/); assert.match(js, /Edit this card/);
  assert.match(js, /K\.parseHash\(location\.hash\)/);
});

test('auditLine describes each Google result in plain words and flags what needs a person', () => {
  assert.match(K.auditLine({ found: false, name: 'X' }), /No safe match/);
  assert.match(K.auditLine({ found: false, error: true, name: 'X' }), /Couldn’t check/);
  const ok = K.auditLine({ found: true, name: 'Cafe', hours: 'Mo-Su 09:00-17:00', moved: 12, closed: false });
  assert.match(ok, /Mo-Su 09:00-17:00/); assert.doesNotMatch(ok, /Check/);
  assert.match(K.auditLine({ found: true, name: 'Cafe', closed: true, moved: 5 }), /permanently closed/i);
  assert.match(K.auditLine({ found: true, name: 'Park', hours: null, moved: 400 }), /moved 400 m/);
  assert.match(K.auditLine({ found: true, name: 'Park', hours: null, moved: 0 }), /no opening hours/i);
});

test('auditSummary counts what was found, closed and unmatched', () => {
  const s = K.auditSummary([{ found: true, hours: 'Mo 9-5', moved: 3 }, { found: true, closed: true, moved: 1 }, { found: false }, { found: false, error: true }]);
  assert.deepEqual(s, { total: 4, withHours: 1, closed: 1, unmatched: 2 });
  assert.deepEqual(K.auditSummary(null), { total: 0, withHours: 0, closed: 0, unmatched: 0 });
});

test('auditFriendly gives a plain reason for each failure', () => {
  assert.match(K.auditFriendly(429), /monthly limit/);
  assert.match(K.auditFriendly(503), /switched off/);
  assert.match(K.auditFriendly(403), /admins/i);
  assert.match(K.auditFriendly(500), /try again/i);
});

test('hoursText shows saved opening hours, or says none are saved', () => {
  assert.equal(K.hoursText('Mo-Fr 09:00-17:00; Sa 10:00-14:00'), 'Mo-Fr 09:00-17:00; Sa 10:00-14:00');
  assert.equal(K.hoursText('  '), 'No opening hours saved yet.');
  assert.equal(K.hoursText(null), 'No opening hours saved yet.');
  assert.equal(K.hoursText('x'.repeat(400)).length, 300, 'capped like the database');
});

test('page: the Places tab has a Refresh button that reloads from the database and cards show opening hours', () => {
  const html = fs.readFileSync(path.join(__dirname, 'admin.html'), 'utf8'), js = fs.readFileSync(path.join(__dirname, 'admin.js'), 'utf8');
  assert.match(html, /<button[^>]*id="plRefresh"[^>]*>Refresh<\/button>/);
  assert.match(js, /\$\('#plRefresh'\)\.addEventListener\('click', places\)/);
  assert.match(js, /K\.hoursText\(p\.hours\)/);
});

test('migration: admin_places also returns saved hours, still admin-only', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '20261213140000_admin_places_hours.sql'), 'utf8');
  assert.match(sql, /drop function if exists public\.admin_places\(text\)/);
  assert.ok(sql.indexOf('private.need_admin()') > 0 && sql.indexOf('private.need_admin()') < sql.indexOf('return query'));
  assert.match(sql, /hours text/); assert.match(sql, /private\.place_details/);
  assert.match(sql, /revoke execute on function public\.admin_places\(text\) from public, anon/);
  assert.match(sql, /grant execute on function public\.admin_places\(text\) to authenticated/);
});
