const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const P = require('./pwa.js');
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

test('iOS: knows iPhones and iPads (which say they are Macs) and whether the app is installed', () => {
  assert.equal(P.isIOS(IPHONE, 0), true);
  assert.equal(P.isIOS(IPAD_DESKTOP, 5), true);
  assert.equal(P.isIOS(IPAD_DESKTOP, 0), false, 'a real Mac');
  assert.equal(P.isIOS(ANDROID, 5), false);
});

test('alerts panel: says what to do in every state', () => {
  const s = o => P.alertState({ supported: true, ios: false, installed: false, permission: 'default', on: false, ...o });
  assert.deepEqual(s({}), { text: 'Get an alert when friends vote, invite you or your itinerary is ready.', button: 'Turn on alerts', pressed: false });
  assert.deepEqual(s({ on: true, permission: 'granted' }), { text: 'Alerts are on for this device.', button: 'Turn off alerts', pressed: true });
  assert.equal(s({ permission: 'denied' }).button, null);
  assert.match(s({ permission: 'denied' }).text, /blocked.*settings/i);
  const ios = s({ ios: true, supported: false });
  assert.equal(ios.button, null); assert.match(ios.text, /Share.*Add to Home Screen/);
  assert.equal(s({ ios: true, installed: true }).button, 'Turn on alerts', 'iOS from the Home Screen can subscribe');
  assert.match(s({ supported: false }).text, /doesn’t support alerts/);
});

test('turns the VAPID key into bytes for subscribe()', () => {
  assert.deepEqual([...P.keyBytes('AQID_-8')], [1, 2, 3, 255, 239]);
});

test('page wiring: manifest, icons, theme colour, pwa.js before app.js, an announced update banner, and an alerts panel', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(html, /<link rel="apple-touch-icon" href="icons\/apple-touch-icon\.png">/);
  assert.match(html, /<meta name="theme-color" content="#[0-9a-f]{6}">/);
  const srcs = (html.match(/src="([a-z]+\.js)"/g) || []).map(s => s.slice(5, -1));
  assert.ok(srcs.indexOf('pwa.js') > -1 && srcs.indexOf('pwa.js') < srcs.indexOf('app.js'));
  const bar = /<div [^>]*id="updBar"[^>]*>[\s\S]*?<\/div>/.exec(html)[0];
  assert.match(bar, /role="status"/); assert.match(bar, /hidden/);
  assert.match(bar, /<button [^>]*id="updGo"/);
  const panel = /<section [^>]*id="prApp"[\s\S]*?<\/section>/.exec(html)[0];
  assert.match(panel, /aria-labelledby="h-app"/);
  assert.match(panel, /id="pushTxt"[^>]*aria-live="polite"/);
  assert.match(panel, /<button [^>]*id="pushBtn"[^>]*aria-pressed/);
});

test('manifest: installable, standalone, all icons exist, maskable icon included', () => {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.display, 'standalone'); assert.equal(m.start_url, '/'); assert.equal(m.scope, '/');
  assert.ok(m.name && m.short_name && m.theme_color && m.background_color);
  for (const i of m.icons) assert.ok(fs.existsSync(path.join(__dirname, i.src)), i.src);
  assert.ok(m.icons.some(i => i.sizes === '512x512' && i.purpose === 'maskable'));
  assert.ok(m.icons.some(i => i.sizes === '192x192'));
});

test('every file the service worker stores exists', () => {
  for (const p of require('./sw.js').SHELL) if (p !== '/') assert.ok(fs.existsSync(path.join(__dirname, p)), p);
});

test('login notice: the right install step for each device, and nothing inside the installed app', () => {
  const n = o => P.loginNotice({ ios: false, android: false, installed: false, canPrompt: false, ...o });
  assert.deepEqual(n({ canPrompt: true }), { text: 'Get the Traveller app for quick access and alerts.', button: 'Install Traveller' });
  assert.deepEqual(n({ ios: true }), { text: 'Get the Traveller app: tap Share, then Add to Home Screen.', button: null });
  assert.deepEqual(n({ android: true }), { text: 'Get the Traveller app: open your browser menu, then tap Install app.', button: null });
  assert.deepEqual(n({}), { text: 'Get the Traveller app: look for the install icon in your browser’s address bar, or its menu.', button: null });
  assert.equal(n({ installed: true, canPrompt: true }), null);
  assert.equal(P.isAndroid(ANDROID), true);
  assert.equal(P.isAndroid(IPHONE), false);
});
