// The service worker only ever keeps the app's own static files. Account data, API answers (sign-in, Stripe checkout
// and webhooks, Claude, places) and anything from another site always go straight to the network.
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('./sw.js');
const O = 'https://traveller-rust.vercel.app';
const kept = (p, m = 'GET') => W.cacheKey(new URL(p, O), m, O);

test('static app files are kept, keyed without query strings', () => {
  assert.equal(kept('/'), '/');
  assert.equal(kept('/index.html'), '/');
  assert.equal(kept('/?plus=done'), '/', 'coming back from Stripe still opens the app offline-safe');
  assert.equal(kept('/app.js'), '/app.js');
  assert.equal(kept('/logic.js?v=2'), '/logic.js');
  assert.equal(kept('/manifest.webmanifest'), '/manifest.webmanifest');
  assert.equal(kept('/icons/icon-192.png'), '/icons/icon-192.png');
});

test('never kept: API routes, Stripe, Supabase, other sites, non-GET, the worker itself, the admin page', () => {
  for (const p of ['/api/plus?do=checkout', '/api/plus?do=portal', '/api/plus', '/api/push', '/api/places?c=paris', '/sw.js', '/admin.html', '/admin.js', '/x/../api/plus'])
    assert.equal(kept(p), null, p);
  assert.equal(kept('/app.js', 'POST'), null);
  for (const u of ['https://checkout.stripe.com/c/pay/cs_1', 'https://chlaswugctpwtstygsnz.supabase.co/rest/v1/trips', 'https://cdn.jsdelivr.net/npm/x.js', 'https://fonts.googleapis.com/css2'])
    assert.equal(W.cacheKey(new URL(u), 'GET', O), null, u);
});

test('shell lists only files that are kept', () => {
  assert.ok(W.SHELL.includes('/') && W.SHELL.includes('/app.js') && W.SHELL.includes('/manifest.webmanifest'));
  for (const p of W.SHELL) assert.equal(kept(p), p, p);
});

test('push: shows plain text and only opens pages on this site', () => {
  assert.deepEqual(W.readPush('{"title":"Traveller","body":"Sam made the Lisbon itinerary","tag":"built","url":"/#home"}'),
    { title: 'Traveller', body: 'Sam made the Lisbon itinerary', tag: 'built', url: '/#home' });
  assert.equal(W.readPush('not json').title, 'Traveller');
  assert.equal(W.readPush('{"url":"https://evil.example/x"}').url, '/');
  assert.equal(W.readPush('{"url":"//evil.example/x"}').url, '/');
  assert.equal(W.readPush('{"url":"javascript:alert(1)"}').url, '/');
  assert.equal(W.readPush('{"body":"' + 'x'.repeat(500) + '"}').body.length, 200);
});

test('the version is filled in at build time', () => {
  assert.equal(typeof W.VERSION, 'string');
  assert.match(require('fs').readFileSync(__dirname + '/sw.js', 'utf8'), /const VERSION = '__VERSION__'/);
});

test('shell covers every script the page loads, plus db.js', () => {
  const html = require('fs').readFileSync(__dirname + '/index.html', 'utf8');
  const srcs = (html.match(/<script\b[^>]*src="([a-z]+\.js)"/gi) || []).map(t => '/' + /src="([a-z]+\.js)"/.exec(t)[1]);
  for (const s of [...srcs, '/db.js']) assert.ok(W.SHELL.includes(s), s + ' is in the shell');
});
