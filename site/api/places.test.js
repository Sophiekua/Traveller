const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('./places.js');

test('knows every city on the globe and nothing else', () => {
  assert.deepEqual(P.CITIES.paris, [48.86, 2.35]);
  assert.equal(P.CITIES['../x'], undefined);
  assert.ok(Object.keys(P.CITIES).length >= 97);
});

test('fromFoursquare reads popular places with a link back', () => {
  const out = P.fromFoursquare({ results: [
    { fsq_place_id: 'abc123', name: 'Le Bistrot', latitude: 48.85, longitude: 2.34, categories: [{ name: 'French Restaurant' }] },
    { fsq_place_id: 'x', name: '', latitude: 1, longitude: 1 },
    { fsq_place_id: 'bad id!', name: 'Odd', latitude: 48.85, longitude: 2.34 },
  ] }, 'food');
  assert.deepEqual(out, [{ name: 'Le Bistrot', kind: 'food', lat: 48.85, lon: 2.34, note: 'French Restaurant, popular on Foursquare', source: 'Foursquare', url: 'https://foursquare.com/v/abc123' }]);
  assert.deepEqual(P.fromFoursquare(null, 'food'), []);
});

test('fromGeoapify sorts places into kinds and links to OpenStreetMap', () => {
  const f = (name, categories, raw) => ({ properties: { name, lat: 48.86, lon: 2.33, categories, datasource: { raw } } });
  const out = P.fromGeoapify({ features: [
    f('Louvre', ['entertainment.museum', 'tourism.attraction'], { osm_type: 'w', osm_id: 123 }),
    f('Jardin du Luxembourg', ['leisure.park'], { osm_type: 'r', osm_id: 9 }),
    f('Eiffel Tower', ['tourism.sights'], { osm_type: 'n', osm_id: 5 }),
    f(undefined, ['leisure.park'], {}),
  ] });
  assert.deepEqual(out.map(x => [x.name, x.kind]), [['Louvre', 'sight'], ['Jardin du Luxembourg', 'nature'], ['Eiffel Tower', 'sight']]);
  assert.equal(out[0].url, 'https://www.openstreetmap.org/way/123');
  assert.equal(out[0].note, 'Museum, on OpenStreetMap');
});

test('mix interleaves sources, drops duplicates, caps at 12', () => {
  const a = Array.from({ length: 10 }, (_, i) => ({ name: 'A' + i })), b = [{ name: 'a0' }, ...Array.from({ length: 10 }, (_, i) => ({ name: 'B' + i }))];
  const m = P.mix(a, b);
  assert.equal(m.length, 12);
  assert.deepEqual(m.slice(0, 5).map(x => x.name), ['A0', 'A1', 'A2', 'A3', 'B0'], 'duplicate a0 skipped');
});

test('fromGeoapify prefers well-known places and skips statues and memorials', () => {
  const f = (name, categories, raw) => ({ properties: { name, lat: 40.4, lon: -3.7, categories, datasource: { raw } } });
  const out = P.fromGeoapify({ features: [
    f('Victor Hugo', ['tourism.sights.memorial', 'memorial'], { osm_type: 'n', osm_id: 1 }),
    f('Small square', ['tourism.attraction'], { osm_type: 'n', osm_id: 2 }),
    f('Museo del Prado', ['entertainment.museum'], { osm_type: 'w', osm_id: 3, wikipedia: 'es:Museo del Prado', wikidata: 'Q160112' }),
    f('Retiro', ['leisure.park'], { osm_type: 'w', osm_id: 4, wikidata: 'Q1' }),
  ] });
  assert.deepEqual(out.map(x => x.name), ['Museo del Prado', 'Retiro', 'Small square']);
});

test('fromGeoapify skips artworks, clocks and code names, and ranks museums and heritage first', () => {
  const f = (name, categories, raw = {}) => ({ properties: { name, lat: 48.86, lon: 2.35, categories, datasource: { raw } } });
  const out = P.fromGeoapify({ features: [
    f('Horizontal', ['tourism.attraction.artwork']),
    f('PA_02', ['tourism.attraction']),
    f('Big clock', ['tourism.attraction.clock']),
    f('Square', ['tourism.attraction']),
    f('Notre-Dame', ['tourism.sights.place_of_worship.cathedral', 'heritage.unesco']),
    f('Centre Pompidou', ['entertainment.museum']),
  ] });
  assert.deepEqual(out.map(x => x.name), ['Notre-Dame', 'Centre Pompidou', 'Square']);
});

test('search queries are tidied and checked', () => {
  assert.equal(P.cleanQuery('  Pottery   Class '), 'pottery class');
  assert.equal(P.cleanQuery('Café & bar'), 'café & bar');
  assert.equal(P.cleanQuery('a'), null);
  assert.equal(P.cleanQuery('x'.repeat(61)), null);
  assert.equal(P.cleanQuery('<script>'), null);
});

test('kindOf maps Foursquare categories to our kinds', () => {
  assert.equal(P.kindOf('Spa'), 'beauty');
  assert.equal(P.kindOf('Nail Salon'), 'beauty');
  assert.equal(P.kindOf('Massage Studio'), 'beauty');
  assert.equal(P.kindOf('Beauty Store'), 'beauty');
  assert.equal(P.kindOf('Italian Restaurant'), 'food');
  assert.equal(P.kindOf('Art Museum'), 'sight');
  assert.equal(P.kindOf('Cooking School'), 'workshop');
  assert.equal(P.kindOf('Pottery Studio'), 'workshop');
  assert.equal(P.kindOf('Park'), 'nature');
  assert.equal(P.kindOf('Escape Room'), 'activity');
  assert.equal(P.kindOf('Public Art'), 'sight');
  assert.equal(P.kindOf('Exhibit'), 'sight');
  assert.equal(P.kindOf('Pub'), 'food');
});

test('handler searches Foursquare by name near the city when q is given', async () => {
  const saved = global.fetch, key = process.env.FOURSQUARE_KEY; let asked = '';
  process.env.FOURSQUARE_KEY = 'k';
  global.fetch = async u => { asked = u; return { ok: true, json: async () => ({ results: [{ fsq_place_id: 'a1', name: 'Pottery Lab', latitude: 41.9, longitude: 12.5, categories: [{ name: 'Pottery Studio' }] }] }) }; };
  const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } };
  try { await P({ query: { c: 'rome', q: 'Pottery' } }, r); } finally { global.fetch = saved; if (key === undefined) delete process.env.FOURSQUARE_KEY; else process.env.FOURSQUARE_KEY = key; }
  assert.match(asked, /query=pottery&/);
  assert.equal(r.code, 200);
  assert.deepEqual(r.body.picks.map(p => [p.name, p.kind]), [['Pottery Lab', 'workshop']]);
  assert.match(r.h['Cache-Control'], /s-maxage=604800/);
});

test('kindOf puts shops, malls and flea markets under shopping', () => {
  assert.equal(P.kindOf('Shopping Mall'), 'shopping');
  assert.equal(P.kindOf('Clothing Store'), 'shopping');
  assert.equal(P.kindOf('Flea Market'), 'shopping');
  assert.equal(P.kindOf('Farmers Market'), 'food');
  assert.equal(P.kindOf('Bookstore'), 'shopping');
});

test('cleanInterests keeps known interest keys only, sorted, four at most', () => {
  assert.deepEqual(P.cleanInterests('museums,spa,zzz,../x,museums'), ['museums', 'spa']);
  assert.deepEqual(P.cleanInterests('music,beaches,hikes,markets,vegan'), ['beaches', 'hikes', 'markets', 'music']);
  assert.deepEqual(P.cleanInterests(undefined), []);
  assert.deepEqual(P.cleanInterests(['spa']), [], 'only a plain string');
});

test('handler adds places for the group’s interests and keeps food within a low budget', async () => {
  const saved = global.fetch, key = process.env.FOURSQUARE_KEY, asked = [];
  process.env.FOURSQUARE_KEY = 'k';
  global.fetch = async u => { asked.push(u); const q = /query=([^&]+)/.exec(u)[1];
    return { ok: true, json: async () => ({ results: [{ fsq_place_id: 'a' + asked.length, name: 'Place ' + decodeURIComponent(q), latitude: 41.9, longitude: 12.5, categories: [{ name: q === 'spa' ? 'Day Spa' : q === 'museum' ? 'Art Museum' : 'Restaurant' }] }] }) }; };
  const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } };
  try { await P({ query: { c: 'rome', i: 'spa,museums', p: '1' } }, r); } finally { global.fetch = saved; if (key === undefined) delete process.env.FOURSQUARE_KEY; else process.env.FOURSQUARE_KEY = key; }
  assert.ok(asked.some(u => /query=spa&/.test(u)), 'asks for spas');
  assert.ok(asked.some(u => /query=museum&/.test(u)), 'asks for museums');
  assert.ok(asked.some(u => /query=restaurant&.*max_price=1/.test(u)), 'cheap food for a shoestring budget');
  const names = r.body.picks.map(p => p.name);
  assert.ok(names.includes('Place spa') && names.includes('Place museum'));
  assert.equal(r.body.picks.find(p => p.name === 'Place spa').kind, 'beauty');
  assert.equal(r.code, 200);
});

test('handler ignores a budget level outside 1 to 4', async () => {
  const saved = global.fetch, key = process.env.FOURSQUARE_KEY, asked = [];
  process.env.FOURSQUARE_KEY = 'k';
  global.fetch = async u => { asked.push(u); return { ok: true, json: async () => ({ results: [] }) }; };
  const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } };
  try { await P({ query: { c: 'rome', p: '9&x=1' } }, r); } finally { global.fetch = saved; if (key === undefined) delete process.env.FOURSQUARE_KEY; else process.env.FOURSQUARE_KEY = key; }
  assert.ok(asked.every(u => !/price/.test(u)));
});

test('fromGeoapify reads entry fees from OpenStreetMap: free places and listed prices', () => {
  const f = (name, categories, raw) => ({ properties: { name, lat: 48.86, lon: 2.33, categories, datasource: { raw } } });
  const out = P.fromGeoapify({ features: [
    f('Notre-Dame', ['tourism.sights'], { fee: 'no' }),
    f('Louvre', ['entertainment.museum'], { fee: 'yes', charge: '22 EUR' }),
    f('Orsay', ['entertainment.museum'], { fee: 'yes', charge: 'see website <b>' }),
    f('Parc', ['leisure.park'], {}),
  ] });
  const by = Object.fromEntries(out.map(x => [x.name, x.cost]));
  assert.equal(by['Notre-Dame'], 'Free');
  assert.equal(by.Louvre, '22 EUR');
  assert.equal(by.Orsay, undefined, 'only a plain price is kept');
  assert.equal(by.Parc, undefined);
  assert.equal(P.cleanCharge('€16.50'), '€16.50');
  assert.equal(P.cleanCharge('adults 20 EUR; children free'), '20 EUR');
  assert.equal(P.cleanCharge('free'), 'Free');
  assert.equal(P.cleanCharge(42), undefined);
});

test('handler falls back to any price when a budget filter finds too few restaurants', async () => {
  const saved = global.fetch, key = process.env.FOURSQUARE_KEY, asked = [];
  process.env.FOURSQUARE_KEY = 'k';
  global.fetch = async u => { asked.push(u); const cheap = /max_price/.test(u), food = /query=restaurant/.test(u);
    return { ok: true, json: async () => ({ results: food && !cheap ? [1, 2, 3, 4].map(i => ({ fsq_place_id: 'f' + i, name: 'Food ' + i, latitude: 41.9, longitude: 12.5, categories: [{ name: 'Restaurant' }] })) : [] }) }; };
  const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } };
  try { await P({ query: { c: 'rome', p: '1' } }, r); } finally { global.fetch = saved; if (key === undefined) delete process.env.FOURSQUARE_KEY; else process.env.FOURSQUARE_KEY = key; }
  assert.equal(r.body.picks.filter(p => p.kind === 'food').length, 4);
});

test('handler always looks for shops, spas and workshops, so every trip has some', async () => {
  const saved = global.fetch, key = process.env.FOURSQUARE_KEY, asked = [];
  process.env.FOURSQUARE_KEY = 'k';
  const cat = { restaurant: 'Restaurant', boutique: 'Clothing Store', spa: 'Day Spa', 'cooking class': 'Cooking School', 'craft workshop': 'Pottery Studio', 'shopping': 'Shopping Mall', market: 'Flea Market' };
  global.fetch = async u => { asked.push(u); const q = decodeURIComponent(/query=([^&]+)/.exec(u)[1]);
    return { ok: true, json: async () => ({ results: [1, 2, 3, 4, 5, 6, 7, 8].map(i => ({ fsq_place_id: 'p' + q.replace(/\W/g, '') + i, name: q + ' ' + i, latitude: 41.9, longitude: 12.5, categories: [{ name: cat[q] || 'Thing' }] })) }) }; };
  const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } };
  try { await P({ query: { c: 'rome' } }, r); } finally { global.fetch = saved; if (key === undefined) delete process.env.FOURSQUARE_KEY; else process.env.FOURSQUARE_KEY = key; }
  const kinds = r.body.picks.reduce((a, p) => (a[p.kind] = (a[p.kind] || 0) + 1, a), {});
  assert.ok(kinds.shopping >= 3, 'shops ' + JSON.stringify(kinds)); assert.ok(kinds.beauty >= 2, 'spas'); assert.ok(kinds.workshop >= 2, 'workshops');
  assert.ok(r.body.picks.length <= 28);
});

test('handler signs each pick when PLACES_KEY is set, so travellers can save them later', async () => {
  const S = require('./sign.js'), { cleanPicks } = require('../places.js');
  const saved = global.fetch, env = { f: process.env.FOURSQUARE_KEY, p: process.env.PLACES_KEY };
  process.env.FOURSQUARE_KEY = 'k'; process.env.PLACES_KEY = 'sign-key';
  global.fetch = async () => ({ ok: true, json: async () => ({ results: [{ fsq_place_id: 'abc', name: 'Trattoria', latitude: 41.9, longitude: 12.5, categories: [{ name: 'Restaurant' }] }] }) });
  const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } };
  try { await P({ query: { c: 'rome', q: 'trattoria' } }, r); await P({ query: { c: 'rome' } }, r); } finally {
    global.fetch = saved; for (const [k, n] of [['f', 'FOURSQUARE_KEY'], ['p', 'PLACES_KEY']]) if (env[k] === undefined) delete process.env[n]; else process.env[n] = env[k]; }
  const pick = r.body.picks[0], tuple = cleanPicks({ picks: [pick] }, { lat: 41.9, lon: 12.5 })[0];
  assert.equal(S.sigOk('sign-key', 'rome', tuple.slice(0, 7), pick.sig), true);
});

test('handler leaves picks unsigned when PLACES_KEY is not set', async () => {
  const saved = global.fetch, f = process.env.FOURSQUARE_KEY, p = process.env.PLACES_KEY;
  process.env.FOURSQUARE_KEY = 'k'; delete process.env.PLACES_KEY;
  global.fetch = async () => ({ ok: true, json: async () => ({ results: [{ fsq_place_id: 'abc', name: 'Trattoria', latitude: 41.9, longitude: 12.5, categories: [{ name: 'Restaurant' }] }] }) });
  const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } };
  try { await P({ query: { c: 'rome', q: 'trattoria' } }, r); } finally { global.fetch = saved; if (f === undefined) delete process.env.FOURSQUARE_KEY; else process.env.FOURSQUARE_KEY = f; if (p !== undefined) process.env.PLACES_KEY = p; }
  assert.equal(r.body.picks[0].sig, undefined);
});

const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
test('every place a search returns is saved to our places database (through the server, not the browser)', async () => {
  const saved = global.fetch, key = process.env.FOURSQUARE_KEY, got = [];
  process.env.FOURSQUARE_KEY = 'k';
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ results: [
    { fsq_place_id: 'a1', name: 'Bottega Pottery', latitude: 41.9, longitude: 12.49, categories: [{ name: 'Arts and Crafts Store' }] },
    { fsq_place_id: 'a2', name: 'Trattoria Da Enzo', latitude: 41.89, longitude: 12.47, categories: [{ name: 'Italian Restaurant' }] }] }) });
  const r = res();
  try { await P.handler({ query: { c: 'rome', q: 'pottery' } }, r, { save: async (c, rows) => { got.push([c, rows]); } }); }
  finally { global.fetch = saved; if (key === undefined) delete process.env.FOURSQUARE_KEY; else process.env.FOURSQUARE_KEY = key; }
  assert.equal(r.code, 200); assert.equal(got.length, 1);
  assert.equal(got[0][0], 'rome');
  assert.deepEqual(got[0][1].map(x => [x.city_id, x.name, x.name_key, x.kind]), [['rome', 'Bottega Pottery', 'bottegapottery', 'shopping'], ['rome', 'Trattoria Da Enzo', 'trattoriadaenzo', 'food']]);
  assert.equal(got[0][1][0].url, 'https://foursquare.com/v/a1');
});

test('saving is best effort: a database error never breaks the search', async () => {
  const saved = global.fetch, key = process.env.FOURSQUARE_KEY; process.env.FOURSQUARE_KEY = 'k';
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ results: [{ fsq_place_id: 'a1', name: 'Bottega Pottery', latitude: 41.9, longitude: 12.49, categories: [] }] }) });
  const r = res();
  try { await P.handler({ query: { c: 'rome', q: 'pottery' } }, r, { save: async () => { throw new Error('db down'); } }); }
  finally { global.fetch = saved; if (key === undefined) delete process.env.FOURSQUARE_KEY; else process.env.FOURSQUARE_KEY = key; }
  assert.equal(r.code, 200); assert.equal(r.body.picks.length, 1);
});

test('placeRowsFor keeps only rows the database accepts', () => {
  const rows = P.placeRowsFor('rome', [{ name: 'Colosseum', kind: 'sight', lat: 41.89, lon: 12.49, url: 'https://www.openstreetmap.org/way/1', cost: '18 EUR', note: 'Landmark, on OpenStreetMap' },
    { name: '!!!', kind: 'sight', lat: 41.89, lon: 12.49 }, { name: 'Far', kind: 'sight', lat: 'x', lon: 1 }]);
  assert.deepEqual(rows, [{ city_id: 'rome', name: 'Colosseum', name_key: 'colosseum', kind: 'sight', lat: 41.89, lon: 12.49, url: 'https://www.openstreetmap.org/way/1', cost: '18 EUR', note: 'Landmark, on OpenStreetMap' }]);
});

test('cleanName turns messy Foursquare names into ones Google can find', () => {
  assert.equal(P.cleanName('Le Bistrot (CLOSED)'), 'Le Bistrot');
  assert.equal(P.cleanName('Ramen Ichiran | Best ramen in town!'), 'Ramen Ichiran');
  assert.equal(P.cleanName('🍣 Sushi Dai ✨'), 'Sushi Dai');
  assert.equal(P.cleanName('CAFÉ DE FLORE'), 'Café De Flore');
  assert.equal(P.cleanName('Pottery Lab - Temporarily Closed'), 'Pottery Lab');
  assert.equal(P.cleanName('  Joe’s™   Pizza  '), 'Joe’s Pizza');
  assert.equal(P.cleanName('Tsukiji - Outer Market'), 'Tsukiji - Outer Market'); // real suffixes stay
  assert.equal(P.cleanName('MoMA'), 'MoMA'); // short acronyms stay
  assert.equal(P.cleanName(''), '');
});

test('isNonActivity drops schools, offices and buildings but keeps real workshops', () => {
  assert.equal(P.isNonActivity('Berlitz', 'Language School'), true);
  assert.equal(P.isNonActivity('Central Tower', 'Building'), true);
  assert.equal(P.isNonActivity('Acme Coworking', 'Coworking Space'), true);
  assert.equal(P.isNonActivity('City University', 'University'), true);
  assert.equal(P.isNonActivity('Sunrise Academy', 'High School'), true);
  assert.equal(P.isNonActivity('Speak Easy English School', 'Cooking School'), true); // name says language school
  assert.equal(P.isNonActivity('La Cucina', 'Cooking School'), false);
  assert.equal(P.isNonActivity('Pottery Lab', 'Pottery Studio'), false);
  assert.equal(P.isNonActivity('Louvre', 'Art Museum'), false);
  assert.equal(P.isNonActivity('Le Bistrot', 'French Restaurant'), false);
});

test('fromFoursquare skips non-activities and cleans names', () => {
  const out = P.fromFoursquare({ results: [
    { fsq_place_id: 'a1', name: 'Berlitz', latitude: 1, longitude: 1, categories: [{ name: 'Language School' }] },
    { fsq_place_id: 'a2', name: 'CAFÉ DE FLORE (CLOSED)', latitude: 1, longitude: 1, categories: [{ name: 'Café' }] },
  ] }, null);
  assert.deepEqual(out.map(p => p.name), ['Café De Flore']);
});

// ---- fewer outside calls: each part of a city's list is saved once and reused by every other combination ----
async function suggest(query, deps) {
  const saved = global.fetch, fk = process.env.FOURSQUARE_KEY, gk = process.env.GEOAPIFY_KEY, urls = [];
  process.env.FOURSQUARE_KEY = 'k'; process.env.GEOAPIFY_KEY = 'g';
  global.fetch = async u => { urls.push(String(u)); const n = urls.length;
    const q = decodeURIComponent((/query=([^&]*)/.exec(String(u)) || [])[1] || ''), cat = /boutique|^market/.test(q) ? 'Boutique' : /spa|massage/.test(q) ? 'Day Spa' : /cooking|craft/.test(q) ? 'Cooking School' : /museum/.test(q) ? 'Museum' : 'Restaurant';
    return { ok: true, status: 200, json: async () => String(u).includes('geoapify') ? { features: [{ properties: { name: 'Old Fort', lat: 41.9, lon: 12.5, categories: ['tourism.sights'], datasource: { raw: { osm_type: 'n', osm_id: 1 } } } }] } : { results: [{ fsq_place_id: 'p' + n, name: 'Place ' + n, latitude: 41.9, longitude: 12.5, categories: [{ name: cat }] }] } }; };
  const r = res();
  try { await P.handler({ query }, r, deps); }
  finally { global.fetch = saved; if (fk === undefined) delete process.env.FOURSQUARE_KEY; else process.env.FOURSQUARE_KEY = fk; if (gk === undefined) delete process.env.GEOAPIFY_KEY; else process.env.GEOAPIFY_KEY = gk; }
  return { r, urls };
}
const memory = () => { const m = new Map(); return { m, partGet: async (c, k) => m.get(c + '|' + k) || null, partPut: async (c, k, v) => { m.set(c + '|' + k, v); }, save: async () => {} }; };

test('a second request for the same city with other interests only asks for the interests it has not seen', async () => {
  const deps = memory();
  const first = await suggest({ c: 'rome', i: 'museums' }, deps);
  assert.ok(first.urls.length >= 9, 'first request fetches food, sights, shops and the interest');
  const second = await suggest({ c: 'rome', i: 'museums,spa' }, deps);
  assert.equal(second.urls.length, 1, 'only the new interest (spa) is fetched');
  assert.match(decodeURIComponent(second.urls[0]), /query=.*(spa|massage)/i);
  const third = await suggest({ c: 'rome', i: 'spa' }, deps);
  assert.equal(third.urls.length, 0, 'everything is already saved');
  assert.equal(third.r.code, 200); assert.ok(third.r.body.picks.length > 0);
});

test('parts that came back empty are not saved, and a broken saved part is ignored', async () => {
  const deps = memory(); deps.m.set('rome|sights', [{ nope: 1 }]);
  const a = await suggest({ c: 'rome' }, deps);
  assert.ok(a.urls.some(u => u.includes('geoapify')), 'a saved part that is not a list of places is fetched again');
  assert.ok([...deps.m.values()].every(v => Array.isArray(v) && v.length), 'nothing empty is saved');
});

test('a different budget level only re-asks for food, not sights or shops', async () => {
  const deps = memory();
  await suggest({ c: 'rome', p: '1' }, deps);
  const again = await suggest({ c: 'rome', p: '3' }, deps);
  assert.ok(again.urls.length >= 1 && again.urls.length <= 2, String(again.urls.length));
  assert.ok(again.urls.every(u => u.includes('query=restaurant')));
});
