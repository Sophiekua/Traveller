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
