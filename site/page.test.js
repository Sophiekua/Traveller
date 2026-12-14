// The page must work under a Content Security Policy without 'unsafe-inline' scripts:
// all script lives in .js files, and no HTML (static or built in JS templates) carries inline event handlers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const html = read('index.html');
const HANDLER = /\son[a-z]{3,20}\s*=\s*["'\\]/i;

test('index.html has no inline script blocks', () => {
  const tags = html.match(/<script\b[^>]*>/gi) || [];
  assert.ok(tags.length > 0);
  for (const t of tags) assert.match(t, /\ssrc="[a-z]+\.js"/, `inline or external-host script: ${t}`);
});

test('index.html loads app.js last', () => {
  const srcs = (html.match(/<script\b[^>]*src="([a-z]+\.js)"/gi) || []).map(t => /src="([a-z]+\.js)"/.exec(t)[1]);
  assert.equal(srcs[srcs.length - 1], 'app.js');
  assert.ok(fs.existsSync(path.join(__dirname, 'app.js')));
});

test('no inline event handlers in the page or in markup built by app.js', () => {
  assert.doesNotMatch(html, HANDLER);
  assert.doesNotMatch(read('app.js'), HANDLER);
});

test('both vercel.json files send a CSP that blocks inline scripts', () => {
  for (const f of ['vercel.json', '../vercel.json']) {
    const csp = JSON.parse(read(f)).headers[0].headers.find(h => h.key === 'Content-Security-Policy').value;
    const scriptSrc = csp.split(';').map(s => s.trim()).find(s => s.startsWith('script-src'));
    assert.ok(scriptSrc, f + ' has script-src');
    assert.doesNotMatch(scriptSrc, /unsafe-inline|unsafe-eval/, f);
  }
});

test('the profile links to the admin page only after the database says the traveller is an admin', () => {
  const app = read('app.js');
  assert.match(app, /href="admin\.html" id="adminLink" hidden/);
  assert.match(app, /DB\.isAdmin\(\)\.then/);
  assert.match(read('db.js'), /rpc\('is_admin'\)/);
});

test('installed app: the admin check retries when the app wakes up offline, and re-checks when the session arrives', () => {
  const db = read('db.js'), app = read('app.js');
  assert.match(db, /async isAdmin\(\) \{[^\n]*for \(let i = 0; i < 3; i\+\+\)/, 'a failed check is retried, not treated as "not an admin"');
  assert.match(db, /rpc\('is_admin'\)/);
  assert.match(app, /function paintAdminLink/);
  assert.match(app, /ev === 'SIGNED_IN' \|\| ev === 'TOKEN_REFRESHED'[^\n]*paintAdminLink/);
  assert.match(app, /href="admin\.html" id="adminLink" hidden/, 'still hidden until the database says admin');
});

test('the itinerary has one Add a stop button back to options, not one per day', () => {
  const app = read('app.js');
  assert.doesNotMatch(app, /data-addto=/, 'no per-day add menus');
  assert.match(html, /id="itAdd"/);
  assert.match(app, /\$\('#itAdd'\)\.onclick = \(\) => go\('options'\)/);
});

test('the itinerary carousel is keyboard friendly and has an expand-all view', () => {
  const app = read('app.js');
  assert.match(app, /\['carousel', 'Carousel'\]/);
  assert.match(app, /\['full', 'All days'\]/);
  assert.match(app, /ArrowRight/);
  assert.match(html, /id="itRecs"/);
});

test('the itinerary toolbar is a few icon buttons plus a More menu', () => {
  assert.match(html, /<details class="menu tbm" id="itMore">/);
  const more = html.slice(html.indexOf('id="itMore"'), html.indexOf('</details>', html.indexOf('id="itMore"')));
  for (const id of ['rebuild', 'refine', 'itPeople', 'itDel', 'itLeave']) assert.match(more, new RegExp(`id="${id}"`), id + ' is in More');
  assert.match(html, /id="undo"[^>]*aria-label="Undo"/);
  assert.match(html, /id="share"[^>]*aria-label="Share or export"/);
});

test('stops are compact with an expand button and a small price adjust icon', () => {
  const app = read('app.js');
  assert.match(app, /data-xp="\$\{E\(x\.id\)\}" aria-expanded="\$\{open\}" aria-controls="\$\{xid\}"/);
  assert.match(app, /class="adj"/);
  assert.doesNotMatch(app, /Set spend/);
  assert.match(app, /Log spend/, 'asks for actual spend once the day has come');
});

test('the main nav works as a bottom tab bar on phones: labelled icons, big tap targets, clear of the home indicator', () => {
  assert.match(html, /name="viewport" content="[^"]*viewport-fit=cover/);
  const nav = /<nav aria-label="Main"[^>]*>([\s\S]*?)<\/nav>/.exec(html)[1];
  const items = nav.match(/<(a|button)\b[^>]*class="[^"]*\bnt\b[^>]*>[\s\S]*?<\/\1>/g);
  assert.equal(items.length, 4);
  for (const it of items) {
    assert.ok(/class="nl(?: mob)?"[^>]*>\w+/.test(it) || /aria-label="[^"]+"/.test(it), 'every tab has a visible text label: ' + it.slice(0, 60));
    for (const svg of it.match(/<svg\b[^>]*>/g) || []) assert.match(svg, /aria-hidden="true"/);
  }
  assert.match(html, /\.top nav \.nt\{[^}]*min-height:56px/);
  assert.match(html, /env\(safe-area-inset-bottom\)/);
  assert.match(read('app.js'), /TL\.navTab\(v\)/);
});

// A merge once dropped navTab from logic.js while app.js still called it: the page threw on load,
// never reached the signed-in data, and left the sample home screen showing.
test('every TL helper app.js calls is exported by logic.js', () => {
  const L = require('./logic.js');
  const used = [...new Set(read('app.js').match(/\bTL\.[A-Za-z_$][\w$]*/g).map(s => s.slice(3)))];
  const missing = used.filter(n => !(n in L));
  assert.deepEqual(missing, [], 'missing from logic.js exports: ' + missing.join(', '));
});

test('the profile side column ends with a Planit card that opens safely in a new tab', () => {
  const prof = html.slice(html.indexOf('<section class="view" id="profile"'), html.indexOf('<!-- FRIENDS -->'));
  const side = prof.slice(prof.indexOf('<aside class="side">'), prof.indexOf('</aside>'));
  const card = side.slice(side.lastIndexOf('<section'));
  assert.match(card, /id="prPlanit"/, 'Planit card is the last panel in the side column');
  assert.match(card, /aria-labelledby="h-planit"/);
  const a = /<a [^>]*href="https:\/\/planit-launcher\.lovable\.app"[^>]*>/.exec(card);
  assert.ok(a, 'links to Planit');
  assert.match(a[0], /target="_blank"/);
  assert.match(a[0], /rel="noopener noreferrer"/);
  assert.match(card, /opens in a new tab/, 'screen readers hear that it opens a new tab');
  assert.match(card, /<svg [^>]*aria-hidden="true"/, 'decorative icon is hidden from screen readers');
});

test('Report a problem: a button in the place details pop-up and on my profile, one shared accessible form', () => {
  const srcs = (html.match(/<script\b[^>]*src="([a-z]+\.js)"/gi) || []).map(t => /src="([a-z]+\.js)"/.exec(t)[1]);
  assert.ok(srcs.includes('report.js') && srcs.indexOf('report.js') < srcs.indexOf('app.js'));
  const opt = /<dialog id="optDlg"[\s\S]*?<\/dialog>/.exec(html)[0];
  assert.match(opt, /<button type="button" class="[^"]*" data-problem="place"[^>]*aria-haspopup="dialog"/);
  const prof = html.slice(html.indexOf('<section class="view" id="profile"'), html.indexOf('<!-- FRIENDS -->'));
  assert.match(prof, /data-problem="site"/);
  const dlg = /<dialog id="repDlg"[\s\S]*?<\/dialog>/.exec(html)[0];
  assert.match(dlg, /aria-labelledby="repTitle"/);
  for (const id of ['repCat', 'repText']) assert.match(dlg, new RegExp(`<label for="${id}"`), 'label for ' + id);
  assert.match(dlg, /id="repText"[^>]*maxlength="1000"/);
  assert.match(dlg, /role="status"/, 'errors and thanks are announced');
  assert.doesNotMatch(read('report.js'), HANDLER);
  assert.doesNotMatch(read('report.js'), /\[data-report\]/, 'data-report already means "report this photo" in app.js');
});

test('installed app: the CSP allows only our own service worker and manifest, and the daily reminder cron is set', () => {
  for (const f of ['vercel.json', '../vercel.json']) {
    const j = JSON.parse(read(f)), csp = j.headers[0].headers.find(h => h.key === 'Content-Security-Policy').value;
    assert.match(csp, /worker-src 'self';/, f); assert.match(csp, /manifest-src 'self';/, f);
    const sw = j.headers.find(h => h.source === '/sw.js').headers;
    assert.ok(sw.some(h => h.key === 'Cache-Control' && h.value === 'no-cache'), f + ': browsers always check for a new worker');
  }
  assert.deepEqual(JSON.parse(read('../vercel.json')).crons, [{ path: '/api/push?do=remind', schedule: '0 8 * * *' }]);
});

test('What\'s new items are native details elements, so each can be minimised and expanded with the keyboard', () => {
  assert.match(read('app.js'), /<details\$\{x\.fresh \? ' open' : ''\}><summary>/);
});

test('accessibility: darker text/border tokens, errors link to fields, error toasts are alerts', () => {
  const app = read('app.js');
  assert.match(html, /--bd:#76898a/);
  assert.match(html, /\.stars label\.lit\{color:var\(--sun-ink\)\}/);
  assert.doesNotMatch(html, /font-size:1[01]px/);
  assert.match(app, /aria-invalid/);
  assert.match(app, /setAttribute\('role', \/couldn/);
});

test('rest stops are kept out of reviews, photos, check-ins and the places database', () => {
  const app = read('app.js');
  assert.match(app, /TL\.isRest\(x\) \? '' : `<div class="ixp"/); // no rating or photo controls
  assert.match(app, /\(t\.days\[di\] \|\| \[\]\)\.filter\(TL\.reviewable\)/); // check-in lists skip them
  assert.match(app, /async function placeIdOf\(x\) \{ if \(TL\.isRest\(x\)\)/);
});

test('each day card has a + menu with rest options and a link to add activities', () => {
  const app = read('app.js');
  assert.match(app, /data-addday=/);
  assert.match(read('index.html'), /<dialog id="addDlg"/);
  assert.match(read('index.html'), /data-rest="back,0"[\s\S]*data-rest="free,0"[\s\S]*data-rest="family,0"/);
  assert.match(app, /\$\('#addDlg'\)\.addEventListener\('click'/); // the dialog is outside #days, so it needs its own handler
  assert.match(app, /kind === 'more'\) \{ go\('options'\)/);
});

test('the + button draws its plus as an icon, centred, and its menu overlays the day card', () => {
  assert.match(read('app.js'), /class="addbtn"[^>]*data-addday="[^"]*"[^>]*><svg|data-addday="\$\{di\}"[^>]*><svg/);
  assert.match(read('index.html'), /<dialog id="addDlg"/);
});

test('rest stops are timed by an end time, not a number of hours', () => {
  assert.match(read('index.html'), /id="tmEnd" type="time"/);
  assert.match(read('app.js'), /TL\.endToDur\(at, end\)/);
});

test('re-plan and refine leave rest days alone and keep rest stops after their activity', () => {
  const app = read('app.js');
  assert.match(app, /TL\.replanSplit\(t\.days/);
  assert.match(app, /TL\.joinRest\(planned, p, t\.days\)/);
  assert.match(app, /TL\.refineOrder\(trip\.days, j\.order, lockedD(, |\))/);
  assert.match(app, /TL\.routeKeepRest\(/);
  assert.match(app, /locked:lockedD\[di\]/); // Claude is told which days are locked
});

test('planning never adds eating spots nobody picked, and cards show the shared average rating', () => {
  const app = read('app.js');
  assert.match(app, /TL\.ensureMeals\(days, \[\], \{/);
  assert.doesNotMatch(app, /ensureMeals\(days, t\.options/);
  assert.match(app, /const ratingChip = o =>/);
  assert.equal((app.match(/\$\{ratingChip\(o\)\}/g) || []).length, 2); // option card and details
  assert.match(app, /ratingChip\(x\) \+ priceBit/); // itinerary rows
  assert.match(app, /const refreshInfo = cid =>/); // averages reload after someone rates
});

test('Rebuild itinerary (build) keeps rest days and rest stops', () => {
  const app = read('app.js');
  assert.match(app, /function build\(keepRemoved\)[\s\S]*TL\.replanSplit\(old, t\.times[\s\S]*TL\.joinRest\(planned, p, old\)/);
});

test('Re-plan and Rebuild move stops off days that run 45+ minutes over, leaving rest days and past days alone', () => {
  const app = read('app.js');
  assert.match(app, /function shedDays\(t, days, locked\)/);
  assert.match(app, /frozen: days\.map\(\(_, di\) => addDays\(start, di\) < today\)/);
  assert.match(app, /shedDays\(t, TL\.joinRest\(planned, p, t\.days\), p\.locked\)/); // Re-plan
  assert.match(app, /shedDays\(t, p \? TL\.joinRest\(planned, p, old\) : planned/); // Rebuild
});

test('day lock: owner-only toggle button with pressed state, kept through re-plan, build and refine', () => {
  const app = read('app.js');
  assert.match(app, /data-lock="\$\{di\}"[^`]*aria-pressed/);
  assert.match(app, /TL\.toggleLock\(/);
  assert.match(app, /canLock\(t\) \? `<button[^`]*data-lock=/);
  assert.match(app, /TL\.keptOnLocked\(/);
});

test('group members add spots and change timings; others are told; only the organiser locks and deletes', () => {
  const app = read('app.js'), db = read('db.js');
  assert.match(app, /const canTime = t => [^\n]*isMember\(t\)/);
  assert.match(app, /canLock = t => !LIVE \|\| !t\.dbId \|\| t\.isOwner/);
  assert.match(app, /canLock\(trip\)\) return; const t = trip, di = \+b\.dataset\.lock/);
  assert.match(app, /TL\.addedOnly\(/);
  assert.match(app, /DB\.editDays\(/);
  assert.match(app, /DB\.setTimes\(/);
  assert.match(app, /DB\.notify\([^\n]*'edited'/);
  assert.match(db, /async editDays\(/);
  assert.match(db, /async setTimes\(/);
  assert.match(app, /Ask the organiser to remove stops/);
});
