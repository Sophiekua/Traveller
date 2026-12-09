// Checks the city and recommendation data in places.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { MORE_CITIES, PLACES } = require('./places.js');
const P = require('./places.js');
const fs = require('node:fs');

// cities already defined in app.js
const html = fs.readFileSync(__dirname + '/app.js', 'utf8');
const BASE = [...html.match(/const CITIES = \[(.*?)\]\.concat/s)[1].matchAll(/\['([a-z]+)','[^']+','[^']+',(-?[\d.]+),(-?[\d.]+)\]/g)].map(m => ({ id: m[1], lat: +m[2], lon: +m[3] }));
const BASE_NAMES = [...html.match(/const CITIES = \[(.*?)\]\.concat/s)[1].matchAll(/\['([a-z]+)','([^']+)','([^']+)'/g)].map(m => [m[1], m[2], m[3]]);
const ALL = [...BASE, ...MORE_CITIES.map(([id, , , lat, lon]) => ({ id, lat, lon }))];
const KINDS = ['food', 'sight', 'nature', 'activity', 'workshop'];
const km = (a, b) => { const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };

test('destination list has 100+ more cities, each named with a country and no repeats', () => {
  assert.ok(MORE_CITIES.length >= 150, 'expected 150+ extra cities, got ' + MORE_CITIES.length);
  const seen = new Set();
  for (const [id, name, country] of MORE_CITIES) {
    assert.ok(name && country && name.length <= 30 && country.length <= 30, id);
    const k = (name + '|' + country).toLowerCase();
    assert.ok(!seen.has(k), 'repeated city ' + k); seen.add(k);
  }
  const nameOf = new Map(BASE_NAMES.map(([id, n, c]) => [id, [n, c]]));
  for (const [id, n, c] of MORE_CITIES) assert.ok(!nameOf.has(id) && ![...nameOf.values()].some(v => v[0] === n && v[1] === c), 'already in app.js: ' + id);
});

test('app.js cities were found', () => assert.ok(BASE.length > 40));

test('city ids are unique, short lowercase words, with real coordinates', () => {
  const ids = ALL.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate city id');
  for (const c of ALL) {
    assert.match(c.id, /^[a-z]{2,20}$/, c.id); // must also pass the database check on trips.city_id
    assert.ok(Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180, c.id);
  }
});

test('every place list belongs to a known city and is well formed', () => {
  for (const [id, p] of Object.entries(PLACES)) {
    const city = ALL.find(c => c.id === id);
    assert.ok(city, 'unknown city ' + id);
    assert.ok(p.items.length >= 8, id + ' needs at least 8 picks');
    for (const [key, [name, url]] of Object.entries(p.src)) assert.match(url, /^https:\/\//, `${id} source ${key} (${name})`);
    const names = new Set();
    for (const [name, kind, lat, lon, blurb, src] of p.items) {
      assert.ok(name && !names.has(name), `${id}: ${name} missing or repeated`); names.add(name);
      assert.ok(KINDS.includes(kind), `${id}: ${name} kind ${kind}`);
      assert.ok(blurb && blurb.length <= 80, `${id}: ${name} blurb`);
      assert.ok(p.src[src], `${id}: ${name} has unknown source ${src}`);
      assert.ok(km(city, { lat, lon }) < 80, `${id}: ${name} is too far from the city`);
    }
    assert.ok(p.items.some(x => x[1] === 'food'), id + ' needs a food pick');
  }
});

const { picksPrompt, cleanPicks, SOURCE_HOSTS } = require('./places.js');
const LIS = { id: 'lisbon', name: 'Lisbon', country: 'Portugal', lat: 38.72, lon: -9.14 };
const good = (n, extra = {}) => ({ name: 'Place ' + n, kind: 'food', lat: 38.71, lon: -9.13, note: 'Tasty', source: 'Michelin Guide', url: 'https://guide.michelin.com/pt/x', ...extra });

test('picksPrompt names the city and asks for trusted sources as JSON', () => {
  const p = picksPrompt(LIS);
  assert.match(p, /Lisbon, Portugal/);
  assert.match(p, /Michelin/);
  assert.match(p, /JSON/);
});

test('cleanPicks keeps valid items in the app format', () => {
  const out = cleanPicks({ picks: [good(1)] }, LIS);
  assert.deepEqual(out, [['Place 1', 'food', 38.71, -9.13, 'Tasty', ['Michelin Guide', 'https://guide.michelin.com/pt/x']]]);
});

test('cleanPicks drops bad kinds, far places, duplicates and junk', () => {
  const out = cleanPicks({ picks: [good(1), good(1), good(2, { kind: 'bar' }), good(3, { lat: 40 }), null, 'x', good(4, { name: '' })] }, LIS);
  assert.equal(out.length, 1);
  assert.equal(cleanPicks('nonsense', LIS).length, 0);
  assert.equal(cleanPicks(null, LIS).length, 0);
});

test('cleanPicks only links https sources on trusted sites', () => {
  const [a] = cleanPicks({ picks: [good(1, { url: 'javascript:alert(1)' })] }, LIS);
  assert.equal(a[5], undefined);
  const [b] = cleanPicks({ picks: [good(1, { url: 'https://evil.example/michelin' })] }, LIS);
  assert.equal(b[5], undefined);
  const [c] = cleanPicks({ picks: [good(1, { url: 'https://www.lonelyplanet.com/portugal/lisbon' })] }, LIS);
  assert.equal(c[5][1], 'https://www.lonelyplanet.com/portugal/lisbon');
  assert.ok(SOURCE_HOSTS.includes('guide.michelin.com'));
});

test('cleanPicks trims long text and caps the list at 28', () => {
  const many = Array.from({ length: 35 }, (_, i) => good(i, { note: 'n'.repeat(200), name: i + 'N'.repeat(100) }));
  const out = cleanPicks({ picks: many }, LIS);
  assert.equal(out.length, 28);
  assert.ok(out.every(i => i[4].length <= 80 && i[0].length <= 60));
});

test('cleanPicks accepts workshops and the prompt asks for them', () => {
  const c = { name: 'Rome', country: 'Italy', lat: 41.9, lon: 12.5 };
  assert.deepEqual(P.cleanPicks({ picks: [{ name: 'Pasta class', kind: 'workshop', lat: 41.9, lon: 12.49, note: 'Make fresh pasta' }] }, c)[0].slice(0, 2), ['Pasta class', 'workshop']);
  assert.match(P.picksPrompt(c), /workshop/);
});

test('Claude picks can include shopping', () => {
  assert.match(picksPrompt({ name: 'Rome', country: 'Italy' }), /shopping/);
});

test('picksPrompt mentions the budget when there is one', () => {
  const c = { name: 'Rome', country: 'Italy' };
  assert.match(picksPrompt(c, 1), /tight budget/);
  assert.match(picksPrompt(c, 4), /generous budget/);
  assert.doesNotMatch(picksPrompt(c), /budget/);
});

test('cleanPicks keeps a plain entry price', () => {
  const out = cleanPicks({ picks: [good(1, { cost: '22 EUR' }), good(2, { cost: 'Free' }), good(3, { cost: '<script>' }), good(4)] }, LIS);
  assert.deepEqual(out.map(i => i[6]), ['22 EUR', 'Free', undefined, undefined]);
});

test('cleanPicks keeps a server signature as the 8th field, padding link and cost with null', () => {
  const sig = 'a'.repeat(32);
  const [a] = cleanPicks({ picks: [good(1, { sig })] }, LIS);
  assert.equal(a.length, 8); assert.equal(a[7], sig);
  const [b] = cleanPicks({ picks: [good(1, { sig: 'not hex!', url: undefined })] }, LIS);
  assert.ok(b.length <= 7, 'a bad signature is dropped');
});
