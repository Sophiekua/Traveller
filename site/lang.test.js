// Run: node --test site/lang.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const L = require('./lang.js');

test('every language has exactly the English keys, with no blank text', () => {
  const en = Object.keys(L.STRINGS.en).sort();
  for (const code of Object.keys(L.STRINGS)) {
    assert.deepEqual(Object.keys(L.STRINGS[code]).sort(), en, code);
    for (const v of Object.values(L.STRINGS[code])) assert.ok(v.trim(), code);
  }
});

test('every language is listed by its own name, and English is first', () => {
  assert.equal(L.LANGS[0].code, 'en');
  assert.deepEqual(L.LANGS.map(l => l.code).sort(), Object.keys(L.STRINGS).sort());
  for (const l of L.LANGS) assert.ok(l.name && l.name !== l.code);
});

test('t: gives the chosen language, falls back to English, then to the key', () => {
  assert.equal(L.t('es', 'nav.trips'), L.STRINGS.es['nav.trips']);
  assert.equal(L.t('xx', 'nav.trips'), L.STRINGS.en['nav.trips']);
  assert.equal(L.t('es', 'nope'), 'nope');
});

test('pickLang: a saved choice wins, otherwise the browser language, otherwise English', () => {
  assert.equal(L.pickLang('fr', ['de-DE']), 'fr');
  assert.equal(L.pickLang('zz', ['de-DE', 'en']), 'de');
  assert.equal(L.pickLang(null, ['ja-JP']), 'ja');
  assert.equal(L.pickLang(null, ['xx']), 'en');
  assert.equal(L.pickLang(null, null), 'en');
});

test('dirOf: Arabic reads right to left, the rest left to right', () => {
  assert.equal(L.dirOf('ar'), 'rtl');
  assert.equal(L.dirOf('en'), 'ltr');
});

test('apply: fills data-i18n text and aria-label, sets lang and dir on the page', () => {
  const mk = () => { const a = { attrs: {}, textContent: '', getAttribute(k) { return this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = v; } }; return a; };
  const text = mk(), aria = mk(); text.attrs['data-i18n'] = 'nav.trips'; aria.attrs['data-i18n-aria'] = 'nav.trips';
  const doc = { documentElement: mk(), querySelectorAll: s => s === '[data-i18n]' ? [text] : [aria] };
  L.apply(doc, 'ar');
  assert.equal(text.textContent, L.STRINGS.ar['nav.trips']);
  assert.equal(aria.attrs['aria-label'], L.STRINGS.ar['nav.trips']);
  assert.equal(doc.documentElement.attrs.lang, 'ar');
  assert.equal(doc.documentElement.attrs.dir, 'rtl');
});

test('the page loads lang.js, offers a language picker in the profile, and the shell caches it', () => {
  const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
  assert.ok(/<script src="lang\.js"><\/script>/.test(html));
  assert.ok(/<select id="langSel"/.test(html) && /<label[^>]*for="langSel"/.test(html));
  for (const m of html.matchAll(/data-i18n(?:-aria)?="([^"]+)"/g)) assert.ok(L.STRINGS.en[m[1]], m[1]);
  assert.ok(require('./sw.js').SHELL.includes('/lang.js'));
});

test('Malay and Chinese are offered, by their own names', () => {
  const names = Object.fromEntries(L.LANGS.map(l => [l.code, l.name]));
  assert.equal(names.ms, 'Bahasa Melayu');
  assert.equal(names.zh, '中文（简体）');
  assert.equal(L.pickLang(null, ['zh-CN']), 'zh');
  assert.equal(L.pickLang(null, ['ms-MY']), 'ms');
});

test('t: fills {placeholders}, and every language keeps the same placeholders as English', () => {
  assert.equal(L.t('ms', 'vote.add', { name: 'Satay', votes: '2' }).includes('Satay'), true);
  assert.equal(L.t('en', 'filter.top', { n: 8 }), 'Top 8');
  const ph = s => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const code of Object.keys(L.STRINGS)) for (const k of Object.keys(L.STRINGS.en)) assert.equal(ph(L.STRINGS[code][k]), ph(L.STRINGS.en[k]), `${code} ${k}`);
});

test('activity cards: every T(...) key used in app.js exists, and card words are not hard-coded', () => {
  const app = fs.readFileSync(__dirname + '/app.js', 'utf8');
  const used = [...app.matchAll(/\bT\('([\w.]+)'/g)].map(m => m[1]).filter(k => !k.endsWith('.'));
  assert.ok(used.length >= 20, 'cards use T()');
  for (const k of used) assert.ok(L.STRINGS.en[k], k);
  const card = app.slice(app.indexOf('function optCard'), app.indexOf('function paintOptDlg'));
  for (const w of ['>Details<', 'Vote for', 'Opening hours', 'Photos from travellers', 'No votes yet', 'See the week']) assert.ok(!card.includes(w), w);
});

test('itinerary day cards: their words come from T(), and mode names follow the language', () => {
  const app = fs.readFileSync(__dirname + '/app.js', 'utf8');
  const day = app.slice(app.indexOf('function renderDays'), app.indexOf('// One "Add a stop"'));
  for (const w of ['>Move up<', '>Ask to remove<', 'Free day.', 'Travel day.', 'Getting from', '>Remove<', ' min · ']) assert.ok(!day.includes(w), w);
  assert.ok(/const MODES = \[[^\]]*\]\.map\(k => tPair/.test(app) && /const LEG_MODES = \[[^\]]*\]\.map\(k => tPair/.test(app));
});
