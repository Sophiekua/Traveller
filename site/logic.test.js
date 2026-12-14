// Run: node --test /home/user/proto/logic.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./logic.js');

test('esc neutralises markup from uploaded text', () => {
  assert.equal(L.esc('<img src=x onerror="a()">&\''), '&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;');
  assert.equal(L.esc(42), '42');
});

test('km: haversine distance is about right', () => {
  const d = L.km({ lat: 35.7148, lon: 139.7967 }, { lat: 35.6595, lon: 139.7005 }); // Senso-ji to Shibuya
  assert.ok(d > 10 && d < 11.5, String(d));
  assert.equal(L.km({ lat: 0, lon: 0 }, { lat: 0, lon: 0 }), 0);
});

test('travelMins depends on transport mode', () => {
  assert.equal(L.travelMins(5, 'walk'), 60);
  assert.ok(L.travelMins(5, 'transit') < L.travelMins(5, 'walk'));
  assert.ok(L.travelMins(5, 'car') <= L.travelMins(5, 'transit'));
  assert.equal(L.travelMins(0, 'walk'), 0);
  assert.ok(L.travelMins(1, 'transit') >= 10, 'transit includes waiting time');
});

test('parseList reads lines, CSV first column, bullets and links; skips headers, blanks and dupes', () => {
  const txt = 'Name,Type\n- Senso-ji, sight\n• Ichiran Ramen\n\nhttps://maps.google.com/?q=Golden+Gai\nsenso-ji\n1. teamLab Planets';
  assert.deepEqual(L.parseList(txt), ['Senso-ji', 'Ichiran Ramen', 'Golden Gai', 'teamLab Planets']);
});

test('parseList caps length and count to stay safe with large files', () => {
  const many = Array.from({ length: 200 }, (_, i) => 'Place ' + i).join('\n');
  assert.equal(L.parseList(many).length, 50);
  assert.equal(L.parseList('x'.repeat(500))[0].length, 80);
});

test('guessKind classifies by keywords', () => {
  assert.equal(L.guessKind('Ichiran Ramen'), 'food');
  assert.equal(L.guessKind('Shinjuku Gyoen park'), 'nature');
  assert.equal(L.guessKind('Senso-ji Temple'), 'sight');
  assert.equal(L.guessKind('Something odd'), 'activity');
});

test('tally ranks options by votes then name, and counts voters', () => {
  const votes = { a: ['me', 'mia'], b: ['me'], c: ['me', 'mia', 'raj'] };
  const r = L.tally(['b', 'a', 'c', 'd'], votes);
  assert.deepEqual(r.map(x => x.id), ['c', 'a', 'b', 'd']);
  assert.equal(r[0].count, 3);
});

test('buildItinerary spreads picks over days, keeps nearby places together', () => {
  const p = [
    { id: 1, lat: 0, lon: 0 }, { id: 2, lat: 0, lon: 0.01 },
    { id: 3, lat: 1, lon: 1 }, { id: 4, lat: 1, lon: 1.01 },
  ];
  const days = L.buildItinerary(p, 2);
  assert.equal(days.length, 2);
  assert.equal(days.flat().length, 4);
  const together = days.find(d => d.some(x => x.id === 1));
  assert.ok(together.some(x => x.id === 2));
  assert.deepEqual(L.buildItinerary([], 3), [[], [], []]);
  const eight = Array.from({ length: 8 }, (_, i) => ({ id: i, lat: 0, lon: i * 0.01 }));
  assert.deepEqual(L.buildItinerary(eight, 6).map(d => d.length), [2, 2, 2, 2, 0, 0], 'fills days evenly, leaves spare days free');
});

test('legs flags hops longer than the range limit', () => {
  const day = [{ lat: 0, lon: 0 }, { lat: 0, lon: 0.02 }, { lat: 0, lon: 0.2 }];
  const l = L.legs(day, 5, 'walk');
  assert.equal(l.length, 2);
  assert.equal(l[0].over, false);
  assert.equal(l[1].over, true);
});

test('moveItem moves between days and within a day without losing items', () => {
  const d = [[{ id: 'a' }, { id: 'b' }], [{ id: 'c' }]];
  const m = L.moveItem(d, 'a', 1, 0);
  assert.deepEqual(m.map(x => x.map(y => y.id)), [['b'], ['a', 'c']]);
  assert.deepEqual(d[0].length, 2, 'original untouched');
  assert.deepEqual(L.moveItem(d, 'zz', 1, 0), d);
  assert.deepEqual(L.moveItem(d, 'b', 0, 0).map(x => x.map(y => y.id)), [['b', 'a'], ['c']]);
});

test('shareText makes a readable itinerary for friends without an account', () => {
  const t = L.shareText('Tokyo', [[{ name: 'Senso-ji' }], []]);
  assert.match(t, /Tokyo/);
  assert.match(t, /Day 1\n• Senso-ji/);
  assert.match(t, /Day 2\n• Free day/);
});

test('validUsername allows 3-20 letters, digits, dot or underscore', () => {
  assert.ok(L.validUsername('mia_travels'));
  assert.ok(!L.validUsername('ab'));
  assert.ok(!L.validUsername('<script>'));
});

test('canViewProfile: only yourself and accepted friends', () => {
  assert.ok(L.canViewProfile('sk', 'sk', []));
  assert.ok(L.canViewProfile('sk', 'mia', ['mia']));
  assert.ok(!L.canViewProfile('sk', 'lena', ['mia']));
});

const TRIPS = [
  { country: 'France', city: 'Paris', nights: 4, group: 1, mode: 'transit', food: 3 },
  { country: 'Indonesia', city: 'Bali', nights: 7, group: 3, mode: 'car', food: 4 },
  { country: 'Portugal', city: 'Lisbon', nights: 5, group: 2, mode: 'transit', food: 5 },
  { country: 'France', city: 'Lyon', nights: 2, group: 1, mode: 'walk', food: 2 },
];

test('travelStats summarises how someone travels', () => {
  const s = L.travelStats(TRIPS);
  assert.equal(s.trips, 4);
  assert.equal(s.countries, 3);
  assert.equal(s.cities, 4);
  assert.equal(s.nights, 18);
  assert.equal(s.avgNights, 4.5);
  assert.equal(s.soloShare, 0.5);
  assert.equal(s.topMode, 'transit');
  assert.equal(s.groupTrips, 2);
  assert.equal(s.food, 14);
  assert.deepEqual(L.travelStats([]), { trips: 0, countries: 0, cities: 0, nights: 0, avgNights: 0, soloShare: 0, topMode: null, groupTrips: 0, food: 0, activities: 0 });
});

test('rewards are earned at thresholds and show progress otherwise', () => {
  const r = L.rewards(L.travelStats(TRIPS));
  const by = Object.fromEntries(r.map(x => [x.id, x]));
  assert.equal(by.foodie.earned, true);
  assert.equal(by.globetrotter.earned, false);
  assert.equal(by.globetrotter.progress, 0.6);
  assert.ok(r.every(x => x.progress >= 0 && x.progress <= 1));
});

test('validImage accepts images up to 5 MB only', () => {
  assert.ok(L.validImage({ type: 'image/jpeg', size: 1e6 }));
  assert.ok(!L.validImage({ type: 'image/svg+xml', size: 1e3 }), 'svg can carry script');
  assert.ok(!L.validImage({ type: 'application/pdf', size: 1e3 }));
  assert.ok(!L.validImage({ type: 'image/png', size: 6e6 }));
});

test('points: 100 per new city, 100 per new country, 20 per food spot, 30 per activity', () => {
  assert.equal(L.points({ cities: 2, countries: 1, food: 3, activities: 2 }), 200 + 100 + 60 + 60);
  assert.equal(L.points({ cities: 0, countries: 0, food: 0, activities: 0 }), 0);
});

test('levelInfo: level 1 is 0-100, each next level needs 1.5x more points', () => {
  assert.deepEqual(L.levelInfo(0), { level: 1, from: 0, to: 100, progress: 0 });
  assert.deepEqual(L.levelInfo(99), { level: 1, from: 0, to: 100, progress: 0.99 });
  assert.deepEqual(L.levelInfo(100), { level: 2, from: 100, to: 250, progress: 0 });
  assert.deepEqual(L.levelInfo(250), { level: 3, from: 250, to: 475, progress: 0 });
  assert.equal(L.levelInfo(475).level, 4);
  assert.equal(L.levelInfo(475).to, 475 + 338); // 337.5 rounded
});

test('every level has its own title, from Day tripper to Mystic Wanderer to Legend', () => {
  const names = Array.from({ length: 20 }, (_, i) => L.tierFor(i + 1).name);
  assert.equal(new Set(names).size, 20, 'twenty different titles');
  assert.equal(names[0], 'Day tripper'); assert.equal(names[1], 'Nomad'); assert.equal(names[15], 'Mystic Wanderer'); assert.equal(names[19], 'Legend');
  assert.equal(L.tierFor(45).name, 'Legend', 'past the last level stays Legend'); assert.equal(L.tierFor(0).name, 'Day tripper'); assert.equal(L.tierFor(NaN).name, 'Day tripper');
});

test('travelStats counts activities too', () => {
  assert.equal(L.travelStats([{ country: 'A', city: 'a', nights: 1, group: 1, mode: 'walk', food: 1, acts: 4 }]).activities, 4);
});

const its = (...f) => f.map((saved, i) => ({ id: 'i' + i, saved }));

test('prune deletes unsaved itineraries older than the 6 most recent trips', () => {
  const r = L.prune(its(false, true, false, false, true, false, false, true, false));
  assert.deepEqual(r.removed.map(x => x.id), ['i6', 'i8']);
  assert.deepEqual(r.kept.map(x => x.id), ['i0', 'i1', 'i2', 'i3', 'i4', 'i5', 'i7']);
  assert.deepEqual(L.prune([]).removed, []);
});

test('tripsLeft says how many more trips before an unsaved itinerary is deleted', () => {
  assert.equal(L.tripsLeft(0), 6);
  assert.equal(L.tripsLeft(5), 1);
  assert.equal(L.tripsLeft(9), 0);
});

test('profilePhotos pulls only photos the user chose to show, tagged with place, city, category and rating', () => {
  const items = [
    { x: { name: 'Louvre', kind: 'sight', rating: 5, photos: [{ src: 'a', pub: true }, { src: 'b', pub: false }] }, city: 'Paris' },
    { x: { name: 'Le Marais', kind: 'activity', rating: 0, photos: [] }, city: 'Paris' },
    { x: { name: 'Uluwatu', kind: 'sight', photos: [{ src: 'c', pub: true }] }, city: 'Bali' },
  ];
  assert.deepEqual(L.profilePhotos(items), [
    { src: 'a', place: 'Louvre', city: 'Paris', kind: 'sight', rating: 5 },
    { src: 'c', place: 'Uluwatu', city: 'Bali', kind: 'sight', rating: 0 },
  ]);
});

test('packDays keeps only safe stored fields and drops signed photo URLs', () => {
  const days = [[{ id: 'a', name: 'Louvre', kind: 'sight', lat: 1, lon: 2, rating: 4, uid: 'it1', extra: true, photos: [{ path: 'u/public/x.jpg', pub: true, src: 'https://signed' }] }], []];
  assert.deepEqual(L.packDays(days), [[{ id: 'a', name: 'Louvre', kind: 'sight', lat: 1, lon: 2, rating: 4, photos: [{ path: 'u/public/x.jpg', pub: true }] }], []]);
  assert.equal(L.packDays(null), null);
  assert.deepEqual(L.packDays([[{ id: 'b', photos: [{ path: 'm/public/y.jpg', pub: true, row: true }] }]]), [[{ id: 'b', photos: [] }]], 'group members’ photos are stored on their own');
});

test('tripPhase says if a trip is upcoming, happening now or past', () => {
  const d = s => new Date(s + 'T00:00:00');
  assert.equal(L.tripPhase('2026-12-10', 3, d('2026-12-06')), 'upcoming');
  assert.equal(L.tripPhase('2026-12-04', 3, d('2026-12-06')), 'ongoing');
  assert.equal(L.tripPhase('2026-12-04', 2, d('2026-12-06')), 'ongoing');
  assert.equal(L.tripPhase('2026-12-01', 2, d('2026-12-06')), 'past');
});

test('happeningNow only shows a trip happening now that you are in', () => {
  const mine = t => t.me;
  const friends = {id:'f', phase:'ongoing', me:false}, ours = {id:'o', phase:'ongoing', me:true}, soon = {id:'s', phase:'upcoming', me:true};
  assert.equal(L.happeningNow([friends, soon], mine), null);
  assert.equal(L.happeningNow([friends, soon, ours], mine), ours);
  assert.equal(L.happeningNow([], mine), null);
});

test('colorFor gives a stable pastel per username', () => {
  assert.equal(L.colorFor('mia'), L.colorFor('mia'));
  assert.match(L.colorFor('raj'), /^#[0-9a-f]{6}$/);
});

test('safeName makes storage-safe file names', () => {
  assert.equal(L.extOf({ type: 'image/jpeg' }), 'jpg');
  assert.equal(L.extOf({ type: 'image/webp' }), 'webp');
});

test('planStops gives each stop its nights as days, plus a last day', () => {
  assert.deepEqual(L.planStops([{ id: 'lisbon', nights: 3 }, { id: 'porto', nights: 2 }]), ['lisbon', 'lisbon', 'lisbon', 'porto', 'porto', 'porto']);
  assert.deepEqual(L.planStops([{ id: 'paris', nights: 0 }]), ['paris'], 'a day trip is one day');
  assert.deepEqual(L.planStops([{ id: 'a', nights: 0 }, { id: 'b', nights: 1 }]), ['a', 'b', 'b'], 'a stop with no nights still gets a day');
});

test('buildStops builds each stop from its own picks, in order', () => {
  const p = (id, lat) => ({ id, lat, lon: 0 });
  const stops = [{ id: 'lisbon', nights: 1 }, { id: 'porto', nights: 1 }];
  const days = L.buildStops([p('porto-0', 41), p('lisbon-0', 38), p('lisbon-1', 38.01), p('porto-1', 41.01)], stops);
  assert.equal(days.length, 3);
  assert.ok(days[0].concat(days[1]).every(x => x.id.startsWith('porto')) === false);
  assert.ok(days[0].every(x => x.id.startsWith('lisbon')));
  assert.ok(days.slice(1).flat().every(x => x.id.startsWith('porto')));
  assert.equal(days.flat().length, 4);
});

test('stopOf reads the city from an option id', () => {
  assert.equal(L.stopOf({ id: 'newyork-12' }), 'newyork');
  assert.equal(L.stopOf({ id: 'u1234-3' }), null);
});

test('lengthText says day trip or nights', () => {
  assert.equal(L.lengthText(0), 'Day trip');
  assert.equal(L.lengthText(1), '1 night');
  assert.equal(L.lengthText(5), '5 nights');
});

test('parseEntries keeps https links next to the place name', () => {
  const e = L.parseEntries('Ichiran Ramen\nhttps://maps.google.com/?q=Golden+Gai\nhttp://insecure.example/Spot\njavascript:alert(1)');
  assert.deepEqual(e, [{ name: 'Ichiran Ramen' }, { name: 'Golden Gai', url: 'https://maps.google.com/?q=Golden+Gai' }, { name: 'Spot' }, { name: 'javascript:alert(1)' }]);
  assert.deepEqual(L.parseList('A\nhttps://x.example/B'), ['A', 'B']);
});

test('placeKey matches the same place written differently', () => {
  assert.equal(L.placeKey('Café de Flore'), L.placeKey('cafe de flore!'));
  assert.notEqual(L.placeKey('Louvre'), L.placeKey('Orsay'));
});

test('communityPicks shows places two travellers added, or your own', () => {
  const r = (name, n, mine, url) => ({ name, kind: 'food', lat: 1, lon: 2, url, adders: n, mine });
  const out = L.communityPicks([r('Shared spot', 3, false, 'https://www.timeout.com/x'), r('Just one', 1, false), r('My spot', 1, true, 'https://my.blog/x'), r('Odd link', 2, false, 'https://evil.example/x')]);
  assert.deepEqual(out.map(x => x[0]), ['Shared spot', 'My spot', 'Odd link']);
  assert.equal(out[0][4], 'Added by 3 travellers');
  assert.deepEqual(out[0][5], ['Shared link', 'https://www.timeout.com/x']);
  assert.deepEqual(out[1][5], ['Website', 'https://my.blog/x'], 'your own link always shows for you');
  assert.equal(out[2][5], undefined, 'other people’s links only show for trusted sites');
});

test('countries groups cities with a centre and a zoom level', () => {
  const cs = L.countries([{ id: 'tokyo', country: 'Japan', lat: 35.68, lon: 139.76 }, { id: 'osaka', country: 'Japan', lat: 34.69, lon: 135.5 }, { id: 'paris', country: 'France', lat: 48.86, lon: 2.35 }]);
  assert.deepEqual(cs.map(c => c.name), ['France', 'Japan']);
  const jp = cs[1];
  assert.deepEqual(jp.cities, ['tokyo', 'osaka']);
  assert.ok(Math.abs(jp.lat - 35.185) < .01 && Math.abs(jp.lon - 137.63) < .01);
  assert.ok(jp.zoom >= 1.6 && jp.zoom <= 2.6);
  assert.equal(cs[0].zoom, 2.6, 'one-city country gets a fixed close zoom');
});

test('mapsUrl searches the place by name and city', () => {
  assert.equal(L.mapsUrl('Louvre Museum', 'Paris'), 'https://www.google.com/maps/search/?api=1&query=Louvre%20Museum%2C%20Paris');
  assert.equal(L.mapsUrl('A&B <x>', ''), 'https://www.google.com/maps/search/?api=1&query=A%26B%20%3Cx%3E');
});

test('guessKind spots workshops and classes before food', () => {
  ['Cooking class', 'Pottery workshop', 'Surf lesson', 'Pasta making course', 'Wine tasting masterclass'].forEach(n => assert.equal(L.guessKind(n), 'workshop', n));
  assert.equal(L.guessKind('Ichiran Ramen'), 'food');
});

test('coordsFromUrl reads Google and Apple map links', () => {
  assert.deepEqual(L.coordsFromUrl('https://www.google.com/maps/place/Louvre/@48.8606,2.3376,17z'), { lat: 48.8606, lon: 2.3376 });
  assert.deepEqual(L.coordsFromUrl('https://maps.google.com/?q=35.69,139.70'), { lat: 35.69, lon: 139.7 });
  assert.deepEqual(L.coordsFromUrl('https://maps.apple.com/?ll=41.9,12.5&q=Pantheon'), { lat: 41.9, lon: 12.5 });
  assert.equal(L.coordsFromUrl('https://www.google.com/maps/place/x/@95,2'), null);
  assert.equal(L.coordsFromUrl('nonsense'), null);
});

test('parseCsv handles quotes, commas in fields and other separators', () => {
  assert.deepEqual(L.parseCsv('name,note\n"Café de Flore, Paris","He said ""hi"""\n'), [['name', 'note'], ['Café de Flore, Paris', 'He said "hi"']]);
  assert.deepEqual(L.parseCsv('a;b\r\nc;d'), [['a', 'b'], ['c', 'd']]);
  assert.deepEqual(L.parseCsv('a\tb\nc\td'), [['a', 'b'], ['c', 'd']]);
});

test('parseFile reads a spreadsheet with headers in any order', () => {
  const csv = 'Type,Website,Place name,Notes,Latitude,Longitude\nFood,https://flore.fr,"Café de Flore",Breakfast,48.854,2.333\n,,Louvre Museum,,,\n,http://x.com,Pottery class,,,';
  assert.deepEqual(L.parseFile('trip.csv', csv), [
    { name: 'Café de Flore', url: 'https://flore.fr', kind: 'food', note: 'Breakfast', lat: 48.854, lon: 2.333 },
    { name: 'Louvre Museum', kind: 'sight' },
    { name: 'Pottery class', kind: 'workshop' },
  ]);
});

test('parseFile reads a Google Takeout saved list CSV and its map links', () => {
  const csv = 'Title,Note,URL,Comment\nSensō-ji,,"https://www.google.com/maps/place/Senso-ji/@35.7148,139.7967,17z",\n';
  assert.deepEqual(L.parseFile('Saved.csv', csv), [{ name: 'Sensō-ji', url: 'https://www.google.com/maps/place/Senso-ji/@35.7148,139.7967,17z', lat: 35.7148, lon: 139.7967, kind: 'sight' }]);
});

test('parseFile reads a CSV without headers as one place per row', () => {
  assert.deepEqual(L.parseFile('l.csv', 'Louvre,great\nMusée d\'Orsay,also'), [{ name: 'Louvre', kind: 'activity' }, { name: 'Musée d\'Orsay', kind: 'sight' }]);
});

test('parseFile reads GeoJSON and Google Takeout Saved Places JSON', () => {
  const json = JSON.stringify({ type: 'FeatureCollection', features: [
    { geometry: { coordinates: [139.7967, 35.7148] }, properties: { Title: 'Sensō-ji', 'Google Maps URL': 'https://maps.google.com/?cid=1', Location: { Address: 'Asakusa' } } },
    { geometry: { coordinates: [0, 0] }, properties: { location: { name: 'Null Island Bar' }, google_maps_url: 'http://bad' } },
    { properties: { name: 'Ueno Park' } },
  ] });
  assert.deepEqual(L.parseFile('Saved Places.json', json), [
    { name: 'Sensō-ji', url: 'https://maps.google.com/?cid=1', lat: 35.7148, lon: 139.7967, note: 'Asakusa', kind: 'sight' },
    { name: 'Null Island Bar', kind: 'food' },
    { name: 'Ueno Park', kind: 'nature' },
  ]);
  assert.deepEqual(L.parseFile('x.json', '{bad'), []);
});

test('parseFile reads KML and GPX from map apps', () => {
  const kml = '<kml><Placemark><name>Golden Gai &amp; bars</name><description>Night out</description><Point><coordinates>139.704,35.694,0</coordinates></Point></Placemark></kml>';
  assert.deepEqual(L.parseFile('my map.kml', kml), [{ name: 'Golden Gai & bars', note: 'Night out', lat: 35.694, lon: 139.704, kind: 'food' }]);
  const gpx = '<gpx><wpt lat="41.9" lon="12.5"><name><![CDATA[Pantheon]]></name></wpt></gpx>';
  assert.deepEqual(L.parseFile('r.gpx', gpx), [{ name: 'Pantheon', lat: 41.9, lon: 12.5, kind: 'activity' }]);
});

test('parseFile pulls places out of document text and skips prose', () => {
  const doc = 'Our Rome trip\nSee https://www.colosseo.it for tickets\nFood:\nRoscioli\nTrapizzino - try the oxtail\nWorkshops:\nPasta making with Nonna\nWe arrived late on the first night and went straight to bed because it was raining.\nDay 2\n';
  assert.deepEqual(L.parseFile('notes.docx', doc), [
    { name: 'Our Rome trip', kind: 'activity' },
    { name: 'colosseo', url: 'https://www.colosseo.it', kind: 'activity' },
    { name: 'Roscioli', kind: 'food' },
    { name: 'Trapizzino', note: 'try the oxtail', kind: 'food' },
    { name: 'Pasta making with Nonna', kind: 'workshop' },
  ]);
});

test('parseFile caps the list and drops repeats', () => {
  const many = Array.from({ length: 80 }, (_, i) => 'Place ' + i).join('\n') + '\nPlace 1';
  assert.equal(L.parseFile('a.txt', many).length, 50);
});

test('docxText and xlsxRows read Office XML', () => {
  assert.equal(L.docxText('<w:p><w:r><w:t>Louvre</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Café </w:t></w:r><w:r><w:t>&amp; bar</w:t></w:r></w:p>'), 'Louvre\nCafé & bar');
  const shared = '<sst><si><t>Name</t></si><si><t>Louvre</t></si><si><r><t>Mus</t></r><r><t>ée</t></r></si></sst>';
  const sheet = '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Lat</t></is></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="C2"><v>48.86</v></c></row><row r="3"><c r="B3" t="s"><v>2</v></c></row></sheetData>';
  assert.deepEqual(L.xlsxRows(shared, sheet), [['Name', '', 'Lat'], ['Louvre', '', '48.86'], ['', 'Musée']]);
});

test('unzip finds files inside a zip with a given inflater', async () => {
  const zlib = require('node:zlib');
  const make = (name, data) => { const raw = zlib.deflateRawSync(Buffer.from(data)), n = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(raw.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    return { lh: Buffer.concat([lh, n, raw]), n, raw, len: data.length }; };
  const a = make('word/document.xml', '<w:t>Hi</w:t>'), b = make('other.txt', 'x');
  const cd = (f, off) => { const h = Buffer.alloc(46); h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(8, 10); h.writeUInt32LE(f.raw.length, 20); h.writeUInt32LE(f.len, 24); h.writeUInt16LE(f.n.length, 28); h.writeUInt32LE(off, 42); return Buffer.concat([h, f.n]); };
  const body = Buffer.concat([a.lh, b.lh]), dir = Buffer.concat([cd(a, 0), cd(b, a.lh.length)]), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(2, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(body.length, 16);
  const zip = new Uint8Array(Buffer.concat([body, dir, end]));
  const out = await L.unzip(zip, ['word/document.xml', 'missing.xml'], async u8 => new Uint8Array(zlib.inflateRawSync(u8)));
  assert.deepEqual(out, { 'word/document.xml': '<w:t>Hi</w:t>' });
  await assert.rejects(L.unzip(new Uint8Array(10), ['a'], async x => x), /not a zip/i);
});

test('linkCheck allows only plain https links to real hostnames', () => {
  const ok = L.linkCheck('https://www.louvre.fr/en', 'Louvre Museum');
  assert.deepEqual(ok, { ok: true, host: 'www.louvre.fr', official: true, listing: false });
  assert.equal(L.linkCheck('https://www.tripadvisor.com/x', 'Louvre').listing, true);
  assert.equal(L.linkCheck('https://www.tripadvisor.com/x', 'Louvre').official, false);
  assert.equal(L.linkCheck('https://blog.example.com/', 'Louvre').official, false);
  [['http://louvre.fr', /https/], ['javascript:alert(1)', /https/], ['https://user:pw@louvre.fr', /password/], ['https://192.168.0.1/', /web address/],
   ['https://[::1]/', /web address/], ['https://localhost/', /web address/], ['https://louvre.fr:8443/', /port/], ['https://bit.ly/abc', /shortened/i],
   ['https://xn--lvre-6qa.fr/', /unusual/], ['not a url', /valid link/], ['https://' + 'a'.repeat(600) + '.com', /long/]]
    .forEach(([u, re]) => { const r = L.linkCheck(u, 'Louvre'); assert.equal(r.ok, false, u); assert.match(r.reason, re, u); });
});

test('docxText turns Word headings into section headings, not places', () => {
  const xml = '<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Paris ideas</w:t></w:r></w:p><w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Food</w:t></w:r></w:p><w:p><w:r><w:t>Septime</w:t></w:r></w:p>';
  assert.equal(L.docxText(xml), 'Paris ideas:\nFood:\nSeptime');
  assert.deepEqual(L.parseFile('d.txt', L.docxText(xml)), [{ name: 'Septime', kind: 'food' }]);
});

test('priceTier groups countries by typical local fares', () => {
  assert.equal(L.priceTier('India'), 1);
  assert.equal(L.priceTier('Spain'), 2);
  assert.equal(L.priceTier('United Kingdom'), 3);
  assert.equal(L.priceTier('Switzerland'), 4);
  assert.equal(L.priceTier('Atlantis'), 2);
});

test('legCost: walking is free, taxis cost more with distance and price level', () => {
  assert.equal(L.legCost(2, 'walk', 3), 0);
  assert.ok(L.legCost(3, 'car', 3) > L.legCost(3, 'car', 1));
  assert.ok(L.legCost(8, 'car', 3) > L.legCost(3, 'car', 3));
  assert.ok(L.legCost(3, 'transit', 3) < L.legCost(3, 'car', 3));
  assert.equal(L.legCost(0, 'car', 3), 0);
});

test('costText is short and honest', () => {
  assert.equal(L.costText(0), 'Free');
  assert.equal(L.costText(0.3), 'under £1');
  assert.equal(L.costText(2.6), '~£3');
  assert.equal(L.costText(12.2), '~£12');
});

test('leg gives distance, minutes and cost for a mode', () => {
  const a = { lat: 48.85, lon: 2.35 }, b = { lat: 48.86, lon: 2.36 };
  const w = L.leg(a, b, 'walk', 3), c = L.leg(a, b, 'car', 3);
  assert.equal(w.cost, 0);
  assert.ok(w.mins > c.mins);
  assert.ok(c.cost > 0);
  assert.equal(w.km, L.km(a, b));
});

test('routeFrom orders a day as a walk from the base to the nearest next stop', () => {
  const base = { lat: 0, lon: 0 }, p = (id, lon) => ({ id, lat: 0, lon });
  assert.deepEqual(L.routeFrom(base, [p('far', 0.3), p('near', 0.01), p('mid', 0.1)]).map(x => x.id), ['near', 'mid', 'far']);
  assert.deepEqual(L.routeFrom(null, [p('a', 1), p('b', 2)]).map(x => x.id), ['a', 'b']);
  assert.deepEqual(L.routeFrom(base, []), []);
});

test('bestBase sits in the middle of the plan, near the closest place', () => {
  const r = L.bestBase([{ name: 'A', lat: 0, lon: 0 }, { name: 'B', lat: 0, lon: 0.02 }, { name: 'C', lat: 0.01, lon: 0.01 }]);
  assert.ok(Math.abs(r.lat - 0.00333) < 1e-3 && Math.abs(r.lon - 0.01) < 1e-3);
  assert.equal(r.near, 'C');
  assert.equal(L.bestBase([]), null);
});

test('cleanStays keeps only valid stays for the trip stops', () => {
  const out = L.cleanStays({ paris: { kind: 'area', text: ' Le Marais ', lat: 48.86, lon: 2.36, label: 'Le Marais, Paris' }, rome: { kind: 'bad' }, x: 1,
    lyon: { kind: 'none' }, nice: { kind: 'address', text: 'x'.repeat(300), lat: 999, lon: 0 } }, ['paris', 'rome', 'lyon', 'nice']);
  assert.deepEqual(out, { paris: { kind: 'area', text: 'Le Marais', lat: 48.86, lon: 2.36, label: 'Le Marais, Paris' }, lyon: { kind: 'none', text: '' }, nice: { kind: 'address', text: 'x'.repeat(120) } });
});

test('cleanLegModes keeps valid modes for sensible keys', () => {
  assert.deepEqual(L.cleanLegModes({ 'a>b': 'car', 'base>c': 'walk', 'x>y': 'jet', ['k'.repeat(300)]: 'walk' }), { 'a>b': 'car', 'base>c': 'walk' });
  assert.deepEqual(L.cleanLegModes(null), {});
});

test('keyTags shows a few tags, the ones you share first', () => {
  assert.deepEqual(L.keyTags(['Relaxed', 'Foodie', 'Beaches', 'Culture', 'Markets'], ['Culture', 'Foodie']), { shown: ['Foodie', 'Culture', 'Relaxed'], more: 2 });
  assert.deepEqual(L.keyTags(['Nature'], []), { shown: ['Nature'], more: 0 });
  assert.deepEqual(L.keyTags(undefined, []), { shown: [], more: 0 });
});

test('project fits points into a small box, keeping north up and shapes true', () => {
  const pts = L.project([{ lat: 22.30, lon: 114.17 }, { lat: 22.32, lon: 114.17 }, { lat: 22.31, lon: 114.19 }], 200, 120, 10);
  assert.equal(pts.length, 3);
  assert.ok(pts[1].y < pts[0].y, 'north is up');
  assert.ok(pts[2].x > pts[0].x, 'east is right');
  pts.forEach(p => assert.ok(p.x >= 10 && p.x <= 190 && p.y >= 10 && p.y <= 110));
  assert.deepEqual(L.project([{ lat: 1, lon: 1 }], 100, 100, 10), [{ x: 50, y: 50 }]);
});

test('shortName drops a repeated name in brackets', () => {
  assert.equal(L.shortName('Cordis, Hong Kong (香港康得思酒店)'), 'Cordis, Hong Kong');
  assert.equal(L.shortName('Louvre Museum (Musée du Louvre)'), 'Louvre Museum');
  assert.equal(L.shortName('(Only brackets)'), '(Only brackets)');
});

test('legCost takes city fares when we have them', () => {
  assert.equal(L.legCost(2, 'car', [3, 2, 1.5, 1]), 7);
  assert.equal(L.legCost(2, 'transit', [3, 2, 1.5, 1]), 1.5);
});

test('cleanFares accepts sensible local fares in GBP only', () => {
  assert.deepEqual(L.cleanFares({ taxiStart: 3.2, taxiPerKm: 1.9, transit: 2.8, bike: 1.65 }), [3.2, 1.9, 2.8, 1.65]);
  assert.equal(L.cleanFares({ taxiStart: 3, taxiPerKm: 99, transit: 2, bike: 1 }), null);
  assert.equal(L.cleanFares({ taxiStart: '3' }), null);
  assert.equal(L.cleanFares(null), null);
});

test('realLegs puts routed times onto the right legs and keeps estimates elsewhere', () => {
  const est = [{ km: 1, mins: 20, mode: 'walk' }, { km: 2, mins: 10, mode: 'car' }];
  const out = L.realLegs(est, { walk: { legs: [{ km: 1.3, mins: 17 }, { km: 2.4, mins: 31 }] } });
  assert.deepEqual(out, [{ km: 1.3, mins: 17, mode: 'walk', real: true }, { km: 2, mins: 10, mode: 'car', real: false }]);
});

test('realLegs carries the transit lines from a routed leg', () => {
  const via = [{ type: 'SUBWAY', line: '1', stops: 4 }];
  const out = L.realLegs([{ km: 1, mins: 20, mode: 'transit' }], { transit: { legs: [{ km: 2, mins: 15, via }] } });
  assert.deepEqual(out[0].via, via);
});

test('viaText names the lines to take in plain words', () => {
  assert.equal(L.viaText([{ type: 'SUBWAY', line: '1', stops: 4 }, { type: 'BUS', line: '69', stops: 1 }]), 'Metro 1, 4 stops, then bus 69, 1 stop');
  assert.equal(L.viaText([{ type: 'HEAVY_RAIL', line: '', stops: 0 }]), 'Train');
  assert.equal(L.viaText([{ type: 'WEIRD', line: 'X' }]), 'Transit X');
  assert.equal(L.viaText([]), '');
  assert.equal(L.viaText(null), '');
});

test('parseFile keeps cost, location and note rows with the place above, not as new places', () => {
  const doc = 'Food:\nRoscioli\nCost: £25 per person\nAddress: Via dei Giubbonari 21\nNote: book ahead\nTrapizzino - try the oxtail\n€8\nPantheon\nFree entry\nLocation - Piazza della Rotonda';
  assert.deepEqual(L.parseFile('notes.txt', doc), [
    { name: 'Roscioli', kind: 'food', cost: '£25 per person', where: 'Via dei Giubbonari 21', note: 'book ahead' },
    { name: 'Trapizzino', note: 'try the oxtail', kind: 'food', cost: '€8' },
    { name: 'Pantheon', kind: 'food', cost: 'Free', where: 'Piazza della Rotonda' },
  ]);
});

test('parseFile reads cost and area columns, and folds rows with no name into the place above', () => {
  const csv = 'Location,Name,Price,Notes,Type\nTrastevere,Da Enzo,£20,Queue early,Food\n,,,Cash only,\n,Pottery class,€45,,\nMonti,,,,';
  assert.deepEqual(L.parseFile('t.csv', csv), [
    { name: 'Da Enzo', where: 'Trastevere', cost: '£20', note: 'Queue early · Cash only', kind: 'food' },
    { name: 'Pottery class', cost: '€45', kind: 'workshop', where: 'Monti' },
  ]);
});

test('costOf finds a price, a range or free, and nothing else', () => {
  assert.equal(L.costOf('Cost: £25 per person'), '£25 per person');
  assert.equal(L.costOf('Tickets 15 EUR'), '15 EUR');
  assert.equal(L.costOf('$10-20'), '$10-20');
  assert.equal(L.costOf('Free entry'), 'Free');
  assert.equal(L.costOf('Colosseum'), '');
  assert.equal(L.costOf('Price range: $$'), '$$');
});

test('kindFromSchema maps schema.org page types to kinds', () => {
  assert.equal(L.kindFromSchema('Restaurant'), 'food');
  assert.equal(L.kindFromSchema(['LocalBusiness', 'CafeOrCoffeeShop']), 'food');
  assert.equal(L.kindFromSchema('Museum'), 'sight');
  assert.equal(L.kindFromSchema('TouristAttraction'), 'sight');
  assert.equal(L.kindFromSchema('Park'), 'nature');
  assert.equal(L.kindFromSchema('EducationEvent'), 'workshop');
  assert.equal(L.kindFromSchema('Thing'), null);
});

test('cleanCard keeps only safe, short fields from Claude or a web page', () => {
  assert.deepEqual(L.cleanCard({ name: ' Da Enzo ', kind: 'food', cost: '£20', where: 'Trastevere', url: 'https://daenzo.it', note: 'x'.repeat(200), extra: 1 }),
    { name: 'Da Enzo', kind: 'food', cost: '£20', where: 'Trastevere', url: 'https://daenzo.it', note: 'x'.repeat(80) });
  assert.deepEqual(L.cleanCard({ name: 'Bar', kind: 'evil', url: 'javascript:alert(1)', lat: 41.9, lon: 12.5 }), { name: 'Bar', kind: 'food', lat: 41.9, lon: 12.5 });
  assert.equal(L.cleanCard({ name: '' }), null);
  assert.equal(L.cleanCard(null), null);
});

test('parseFile gives a bare link to the place above it, but keeps a list of links as separate places', () => {
  assert.deepEqual(L.parseFile('a.txt', 'Pottery class\nCost: €45\nhttps://www.example.org/pasta'), [{ name: 'Pottery class', kind: 'workshop', cost: '€45', url: 'https://www.example.org/pasta' }]);
  assert.equal(L.parseFile('a.txt', 'https://www.roscioli.com\nhttps://www.colosseo.it').length, 2);
  assert.deepEqual(L.parseFile('a.txt', 'Golden Gai\nhttps://www.google.com/maps/place/x/@35.694,139.704,17z')[0], { name: 'Golden Gai', kind: 'activity', url: 'https://www.google.com/maps/place/x/@35.694,139.704,17z', lat: 35.694, lon: 139.704 });
});

test('shopping is its own kind', () => {
  assert.equal(L.guessKind('Shibuya 109 shopping mall'), 'shopping');
  assert.equal(L.guessKind('Grand Bazaar'), 'shopping');
  assert.equal(L.guessKind('Portobello Road vintage shops'), 'shopping');
  assert.equal(L.guessKind('Borough Market'), 'food');
  assert.equal(L.kindFromSchema('ShoppingCenter'), 'shopping');
  assert.equal(L.kindFromSchema('ClothingStore'), 'shopping');
  assert.deepEqual(L.parseFile('a.txt', 'Shopping:\nLe Bon Marché'), [{ name: 'Le Bon Marché', kind: 'shopping' }]);
  assert.equal(L.cleanCard({ name: 'X', kind: 'shopping' }).kind, 'shopping');
});

const FLIGHT_MAIL = `Your booking is confirmed
Flight BA 548
London Heathrow (LHR) to Rome Fiumicino (FCO)
Departs: Fri 12 Mar 2027, 07:25
Arrives: Fri 12 Mar 2027, 11:00

Return
Flight BA 551
Rome Fiumicino (FCO) to London Heathrow (LHR)
Departs: Wed 17 Mar 2027 18:40
Arrives: Wed 17 Mar 2027 20:25`;

test('parseFlights reads a booking email', () => {
  assert.deepEqual(L.parseFlights(FLIGHT_MAIL), [
    { from: 'LHR', to: 'FCO', flight: 'BA 548', depDate: '2027-03-12', depTime: '07:25', arrDate: '2027-03-12', arrTime: '11:00' },
    { from: 'FCO', to: 'LHR', flight: 'BA 551', depDate: '2027-03-17', depTime: '18:40', arrDate: '2027-03-17', arrTime: '20:25' },
  ]);
});

test('parseFlights reads calendar files and short forms', () => {
  const ics = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Flight U2 8521 LGW to FCO\r\nDTSTART;TZID=Europe/London:20270312T062500\r\nDTEND;TZID=Europe/Rome:20270312T100500\r\nEND:VEVENT\r\nEND:VCALENDAR';
  assert.deepEqual(L.parseFlights(ics), [{ from: 'LGW', to: 'FCO', flight: 'U2 8521', depDate: '2027-03-12', depTime: '06:25', arrDate: '2027-03-12', arrTime: '10:05' }]);
  assert.deepEqual(L.parseFlights('JL44 LHR → HND 12/03/2027 19:00 – 15:05'), [{ from: 'LHR', to: 'HND', flight: 'JL 44', depDate: '2027-03-12', depTime: '19:00', arrDate: '2027-03-13', arrTime: '15:05' }]);
  assert.deepEqual(L.parseFlights('nothing to see'), []);
});

test('pickFlights finds the flight into and out of the trip', () => {
  const segs = L.parseFlights(FLIGHT_MAIL), A = { rome: [['CIA', 'Ciampino', 41.79, 12.59], ['FCO', 'Fiumicino', 41.8, 12.25]] };
  assert.deepEqual(L.pickFlights(segs, ['rome'], A), {
    arr: { code: 'FCO', date: '2027-03-12', time: '11:00', flight: 'BA 548' },
    dep: { code: 'FCO', date: '2027-03-17', time: '18:40', flight: 'BA 551' } });
  assert.deepEqual(L.pickFlights([], ['rome'], A), {});
});

test('cleanFlights keeps only valid flight details', () => {
  assert.deepEqual(L.cleanFlights({ arr: { code: 'fco', date: '2027-03-12', time: '11:00', flight: 'BA548', x: 1 }, dep: { code: '<b>', date: 'soon', time: '25:00' } }),
    { arr: { code: 'FCO', date: '2027-03-12', time: '11:00', flight: 'BA548' } });
  assert.equal(L.cleanFlights(null), null);
  assert.equal(L.cleanFlights({ arr: {}, dep: {} }), null);
});

test('airportOf finds an airport by code', () => {
  const A = { rome: [['FCO', 'Fiumicino', 41.8, 12.25]] };
  assert.deepEqual(L.airportOf('FCO', A), { code: 'FCO', name: 'Fiumicino', lat: 41.8, lon: 12.25, city: 'rome' });
  assert.equal(L.airportOf('XXX', A), null);
});

test('dayCaps shortens the arrival and departure days', () => {
  assert.deepEqual(L.dayCaps(4, null), [1, 1, 1, 1]);
  const c = L.dayCaps(4, { arr: { time: '14:00' }, dep: { time: '18:00' } });
  assert.equal(c[1], 1); assert.equal(c[2], 1);
  assert.ok(c[0] > 0.3 && c[0] < 0.6, 'arrive 14:00 leaves about half a day: ' + c[0]);
  assert.ok(c[3] > 0.2 && c[3] < 0.5, 'fly 18:00 leaves the morning: ' + c[3]);
  assert.equal(L.dayCaps(2, { arr: { time: '22:30' } })[0], 0);
  assert.equal(L.dayCaps(2, { dep: { time: '08:00' } })[1], 0);
});

test('buildItinerary puts fewer places on short days', () => {
  const picks = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, lat: 41.9 + i * 0.001, lon: 12.5 }));
  const days = L.buildItinerary(picks, 4, [0.5, 1, 1, 0]);
  assert.deepEqual(days.map(d => d.length), [2, 3, 3, 0]);
  assert.equal(days.flat().length, 8);
  assert.deepEqual(L.buildItinerary(picks, 4).map(d => d.length), [2, 2, 2, 2]);
});

test('itemCost treats walks, parks, shores and sculptures as free unless a price was given', () => {
  assert.equal(L.itemCost({ kind: 'activity', name: 'Sculpture & Shore Walk' }, 4), 0);
  assert.equal(L.itemCost({ kind: 'sight', name: 'Harpa harbour promenade' }, 4), 0);
  assert.equal(L.itemCost({ kind: 'activity', name: 'Old town walking tour', cost: '€15' }, 4), 13, 'a given price still wins');
  assert.ok(L.itemCost({ kind: 'activity', name: 'Perlan' }, 4) > 0);
});

test('daySpend counts food stops as the day’s meals, not on top of them', () => {
  const four = L.mealsPerDay(4);
  assert.equal(L.daySpend([{ kind: 'food', name: 'Café Loki' }], 4), four, 'a café is one of the meals');
  assert.equal(L.daySpend([], 4), four);
  assert.equal(L.daySpend([{ kind: 'food', cost: '£30' }, { kind: 'food', cost: '£40' }], 4), 70, 'priced food above the allowance counts in full');
  assert.equal(L.daySpend([{ kind: 'activity', name: 'Perlan', cost: '£31' }, { kind: 'food', name: 'Bakery' }], 4), 31 + four);
});

test('itemCost uses the price people gave, else a rough figure for the kind of place and country', () => {
  assert.equal(L.itemCost({ kind: 'food', cost: '£25 per person' }, 3), 25);
  assert.equal(L.itemCost({ kind: 'sight', cost: 'Free' }, 3), 0);
  assert.equal(L.itemCost({ kind: 'food', cost: '££' }, 3), L.itemCost({ kind: 'food' }, 3), 'no amount falls back to the estimate');
  assert.ok(L.itemCost({ kind: 'food' }, 1) < L.itemCost({ kind: 'food' }, 4));
  assert.equal(L.itemCost({ kind: 'nature' }, 1), 0);
  assert.ok(L.itemCost({ kind: 'workshop' }, 3) > L.itemCost({ kind: 'sight' }, 3));
});

test('cleanBudget keeps a whole amount and who it covers', () => {
  assert.deepEqual(L.cleanBudget({ amount: '850.6', per: 'person' }), { amount: 851, per: 'person', cur: 'GBP' });
  assert.deepEqual(L.cleanBudget({ amount: 2000, per: 'group' }), { amount: 2000, per: 'group', cur: 'GBP' });
  assert.deepEqual(L.cleanBudget({ amount: 300, per: 'x' }), { amount: 300, per: 'person', cur: 'GBP' });
  assert.equal(L.cleanBudget({ amount: 0 }), null);
  assert.equal(L.cleanBudget({ amount: -5 }), null);
  assert.equal(L.cleanBudget({ amount: 'lots' }), null);
  assert.equal(L.cleanBudget(null), null);
});

test('spendCheck compares the plan with the budget, per person', () => {
  const b = { amount: 300, per: 'person' };
  assert.deepEqual(L.spendCheck(250, b, 1), { budget: 300, spend: 250, left: 50, over: false, way: false });
  assert.deepEqual(L.spendCheck(320, b, 1), { budget: 300, spend: 320, left: -20, over: true, way: false });
  assert.deepEqual(L.spendCheck(400, b, 1), { budget: 300, spend: 400, left: -100, over: true, way: true });
  assert.equal(L.spendCheck(200, { amount: 600, per: 'group' }, 3).budget, 200, 'a group budget is split between travellers');
  assert.equal(L.spendCheck(100, null, 1), null);
});

test('dailyBudgetLevel turns a budget into a price level for picks', () => {
  assert.equal(L.dailyBudgetLevel({ amount: 100, per: 'person' }, 1, 5, 3), 1, '£20 a day in a pricey country is shoestring');
  assert.equal(L.dailyBudgetLevel({ amount: 800, per: 'person' }, 1, 5, 3), 3);
  assert.equal(L.dailyBudgetLevel({ amount: 2000, per: 'person' }, 1, 5, 3), 4);
  assert.equal(L.dailyBudgetLevel(null, 1, 5, 3), null);
});

test('beauty: spas, salons and massages are their own kind', () => {
  assert.equal(L.guessKind('Aire Ancient Baths spa'), 'beauty');
  assert.equal(L.guessKind('Nail salon on Rue X'), 'beauty');
  assert.equal(L.guessKind('Thai massage'), 'beauty');
  assert.equal(L.guessKind('Turkish hammam'), 'beauty');
  assert.equal(L.guessKind('Old barber shop'), 'beauty');
  assert.equal(L.guessKind('Wine bar'), 'food', 'bar is still food');
  assert.equal(L.kindFromSchema('DaySpa'), 'beauty');
  assert.equal(L.kindFromSchema(['HealthAndBeautyBusiness']), 'beauty');
  assert.equal(L.cleanCard({ name: 'Glow Studio', kind: 'beauty' }).kind, 'beauty');
  assert.ok(L.itemCost({ kind: 'beauty' }, 2) > 0);
});

test('currency: clean code, format and convert to and from pounds', () => {
  assert.equal(L.cleanCur('EUR'), 'EUR');
  assert.equal(L.cleanCur('xxx'), 'GBP');
  assert.equal(L.cleanCur(undefined), 'GBP');
  assert.equal(L.money(10, 'GBP'), '£10');
  assert.equal(L.money(10, 'EUR'), '€' + Math.round(10 * L.CURRENCIES.EUR.r));
  assert.equal(L.money(10, 'nope'), '£10');
  assert.equal(L.toGBP(L.CURRENCIES.USD.r * 50, 'USD'), 50);
  assert.equal(L.costText(0, 'EUR'), 'Free');
  assert.equal(L.costText(0.5, 'GBP'), 'under £1');
  assert.equal(L.costText(4, 'EUR'), '~€' + Math.round(4 * L.CURRENCIES.EUR.r));
  assert.equal(L.costText(4), '~£4');
});

test('currency: prices people add in any currency become pounds', () => {
  assert.equal(L.priceGBP('£25 pp'), 25);
  assert.equal(L.priceGBP('€' + L.CURRENCIES.EUR.r * 20), 20);
  assert.equal(L.priceGBP(Math.round(L.CURRENCIES.JPY.r * 10) + ' JPY'), 10);
  assert.equal(L.priceGBP('¥' + Math.round(L.CURRENCIES.JPY.r * 10).toLocaleString('en')), 10);
  assert.equal(L.priceGBP('Free'), 0);
  assert.equal(L.priceGBP('££'), null);
  assert.equal(L.itemCost({ kind: 'food', cost: '€' + L.CURRENCIES.EUR.r * 30 }, 2), 30);
});

test('currency: budgets keep their currency and are checked in pounds', () => {
  assert.deepEqual(L.cleanBudget({ amount: 500, per: 'person', cur: 'EUR' }), { amount: 500, per: 'person', cur: 'EUR' });
  assert.deepEqual(L.cleanBudget({ amount: 500, per: 'person', cur: 'bad' }), { amount: 500, per: 'person', cur: 'GBP' });
  const r = L.CURRENCIES.EUR.r, c = L.spendCheck(100, { amount: Math.round(200 * r), per: 'person', cur: 'EUR' }, 1);
  assert.equal(c.budget, 200); assert.equal(c.over, false);
  assert.equal(L.dailyBudgetLevel({ amount: Math.round(800 * r), per: 'person', cur: 'EUR' }, 1, 5, 3), 3);
});

test('majority: half the group or more, only for groups', () => {
  assert.equal(L.majority(2, 4), true);
  assert.equal(L.majority(1, 4), false);
  assert.equal(L.majority(2, 3), true);
  assert.equal(L.majority(1, 2), true);
  assert.equal(L.majority(1, 1), false, 'a solo trip uses the normal top picks');
  assert.equal(L.majority(0, 2), false);
});

test('choosePicks: groups get the places half of them voted for; the rest are backups', () => {
  const ranked = [{ id: 'a', count: 3 }, { id: 'b', count: 2 }, { id: 'c', count: 2 }, { id: 'd', count: 1 }, { id: 'e', count: 0 }];
  assert.deepEqual(L.choosePicks(ranked, 2, 4), ['a', 'b', 'c'], 'all 3 half-the-group places, even over the quota');
  assert.deepEqual(L.choosePicks(ranked, 9, 4), ['a', 'b', 'c'], 'one-vote places stay out as backups');
  assert.deepEqual(L.choosePicks(ranked, 2, 1), ['a', 'b'], 'solo: most votes up to the quota');
  assert.deepEqual(L.choosePicks(ranked, 3, 8), ['a', 'b', 'c'], 'nothing has half yet: fall back to most votes');
  assert.deepEqual(L.choosePicks(ranked, 9, 1), ['a', 'b', 'c', 'd'], 'never places with no votes');
});

test('addMissing puts new places on the emptiest day and skips removed or present ones', () => {
  const days = [[{ id: 'a' }, { id: 'b' }], [{ id: 'c' }]];
  const out = L.addMissing(days, [{ id: 'a' }, { id: 'x' }, { id: 'y' }, { id: 'z' }], ['z']);
  assert.deepEqual(out.added.map(o => o.id), ['x', 'y']);
  assert.deepEqual(out.days.map(d => d.map(o => o.id)), [['a', 'b', 'y'], ['c', 'x']]);
  assert.equal(days[1].length, 1, 'does not change the input');
  assert.equal(L.addMissing(days, [{ id: 'a' }], []).added.length, 0);
  assert.equal(L.addMissing([], [{ id: 'x' }], []).added.length, 0, 'no days, nothing to add to');
});

test('cleanRemoved keeps a short list of valid ids', () => {
  assert.deepEqual(L.cleanRemoved(['ro-1', 'ro-1', 'bad id', 5, 'ab-22']), ['ro-1', 'ab-22']);
  assert.deepEqual(L.cleanRemoved(null), []);
  assert.equal(L.cleanRemoved(Array.from({ length: 300 }, (_, i) => 'ro-' + i)).length, 200);
});

test('backups: places some of the group voted for that are not in the plan', () => {
  const ranked = [{ id: 'a', count: 3 }, { id: 'b', count: 1 }, { id: 'c', count: 2 }, { id: 'd', count: 1 }, { id: 'e', count: 0 }];
  assert.deepEqual(L.backups(ranked, 6, ['a', 'd']), ['c', 'b'], 'most votes first; not in plan; not majority; not unvoted');
  assert.deepEqual(L.backups(ranked, 4, []), ['b', 'd'], 'a and c have half the votes so they belong in the plan');
  assert.deepEqual(L.backups(ranked, 1, []), [], 'solo trips have no backups');
});

test('nearestDay picks the day whose stops are closest', () => {
  const days = [[{ lat: 41.9, lon: 12.5 }], [{ lat: 45.4, lon: 9.2 }], []];
  assert.equal(L.nearestDay(days, { lat: 45.5, lon: 9.1 }), 1);
  assert.equal(L.nearestDay(days, { lat: 41.89, lon: 12.49 }), 0);
  assert.equal(L.nearestDay([[], []], { lat: 1, lon: 1 }), 0);
});

test('photo levels: everyone, friends (profile) or only me', () => {
  assert.equal(L.photoLevel({ pub: true, all: true }), 'all');
  assert.equal(L.photoLevel({ pub: true }), 'pub');
  assert.equal(L.photoLevel({}), 'priv');
  assert.equal(L.photoFolder('all'), 'everyone'); assert.equal(L.photoFolder('pub'), 'public'); assert.equal(L.photoFolder('x'), 'private');
  assert.equal(L.movePath('u1/public/a.jpg', 'all'), 'u1/everyone/a.jpg');
  assert.equal(L.movePath('u1/everyone/a.jpg', 'priv'), 'u1/private/a.jpg');
  assert.deepEqual(L.packDays([[{ id: 'a', name: 'X', photos: [{ path: 'u/everyone/x.jpg', pub: true, all: true, src: 'blob:1' }, { path: 'u/public/y.jpg', pub: true }] }]])[0][0].photos,
    [{ path: 'u/everyone/x.jpg', pub: true, all: true }, { path: 'u/public/y.jpg', pub: true }]);
});

test('placeGroups puts several photos of one place into one card', () => {
  const g = L.placeGroups([
    { src: 'a', place: 'Louvre', city: 'Paris', kind: 'sight', rating: 5 },
    { src: 'b', place: 'Uluwatu', city: 'Bali', kind: 'sight', rating: 0 },
    { src: 'c', place: 'Louvre', city: 'Paris', kind: 'sight', rating: 5 }]);
  assert.deepEqual(g, [{ place: 'Louvre', city: 'Paris', kind: 'sight', rating: 5, srcs: ['a', 'c'] }, { place: 'Uluwatu', city: 'Bali', kind: 'sight', rating: 0, srcs: ['b'] }]);
});

test('cleanPlaceInfo keeps safe averages and public photo paths only', () => {
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const m = L.cleanPlaceInfo([
    { name_key: 'louvre', rating: 4.333, ratings: 3, photos: [{ id: 1, path: id + '/everyone/abc-1.jpg' }, { id: 2, path: id + '/private/x.jpg' }, { id: 3, path: '../etc' }] },
    { name_key: 'bad key!', rating: 4, ratings: 1, photos: [] },
    { name_key: 'eiffeltower', rating: 9, ratings: 2, photos: null }]);
  assert.deepEqual(m.louvre, { rating: 4.3, n: 3, photos: [{ id: 1, path: id + '/everyone/abc-1.jpg' }] });
  assert.equal(m['bad key!'], undefined);
  assert.deepEqual(m.eiffeltower, { rating: 0, n: 0, photos: [] }, 'out-of-range rating dropped');
  assert.deepEqual(L.cleanPlaceInfo(null), {});
  assert.deepEqual(L.cleanPlaceInfo([{ name_key: 'x', rating: 5, ratings: 1, photos: [{ id: 'p1', src: 'data:image/jpeg;base64,AAAA', mine: true }, { id: 'p2', src: 'javascript:alert(1)' }] }]).x.photos, [{ id: 'p1', src: 'data:image/jpeg;base64,AAAA', mine: true }]);
});

test('voteSig changes when votes or options change, not when order does', () => {
  const a = L.voteSig([{ id: 'x' }, { id: 'y' }], { x: ['u1', 'u2'], y: [] });
  assert.equal(a, L.voteSig([{ id: 'y' }, { id: 'x' }], { x: ['u2', 'u1'] }), 'order and empty lists do not matter');
  assert.notEqual(a, L.voteSig([{ id: 'x' }, { id: 'y' }], { x: ['u1'] }), 'a vote removed');
  assert.notEqual(a, L.voteSig([{ id: 'x' }, { id: 'y' }, { id: 'z' }], { x: ['u1', 'u2'] }), 'an option added');
  assert.equal(L.voteSig([{ id: 'x', extra: true }], {}), L.voteSig([], {}), 'extras (spare ideas) do not count');
  assert.match(a, /^[a-z0-9]{1,16}$/);
});

test('tasteKeys turns the group’s styles into place searches, most shared first', () => {
  const k = L.tasteKeys([['Foodie', 'Museums'], ['Museums', 'Spa & beauty'], ['Museums', 'Hikes']], ['Vegan']);
  assert.equal(k[0], 'museums');
  assert.ok(k.includes('vegan') && k.includes('spa'));
  assert.ok(k.length <= 4);
  assert.deepEqual(L.tasteKeys([[]], []), []);
  assert.deepEqual(L.tasteKeys([['Made up']], []), []);
});

test('scorePlace rewards trip settings and each member it suits, and marks pricey places down', () => {
  const people = [['Foodie'], ['Museums'], ['Museums', 'Relaxed']];
  const museum = { name: 'Galleria Borghese', kind: 'sight', blurb: 'Art Museum, popular on Foursquare' };
  const spa = { name: 'QC Terme', kind: 'beauty', blurb: 'Day Spa' };
  const park = { name: 'Villa Ada', kind: 'nature', blurb: 'Park' };
  const m = L.scorePlace(museum, { trip: ['Culture'], people });
  assert.equal(m.fans, 2);
  assert.ok(m.tags.includes('Museums') && m.tags.includes('Culture'));
  assert.ok(m.score > L.scorePlace(spa, { trip: ['Culture'], people }).score);
  assert.equal(L.scorePlace(park, { trip: [], people }).fans, 1, 'a park suits the relaxed member');
  const cheap = L.scorePlace(museum, { trip: [], people, pricey: false }), dear = L.scorePlace(museum, { trip: [], people, pricey: true });
  assert.ok(cheap.score > dear.score);
  assert.ok(L.scorePlace(museum, { trip: [], people, rating: 4.8 }).score > cheap.score, 'well rated places rise');
});

test('rankPlaces sorts by score and keeps the original order for ties', () => {
  const list = [{ id: 'a', name: 'A', kind: 'food' }, { id: 'b', name: 'B', kind: 'sight', blurb: 'Museum' }, { id: 'c', name: 'C', kind: 'food' }];
  const r = L.rankPlaces(list, { trip: [], people: [['Museums']] });
  assert.deepEqual(r.map(x => x.o.id), ['b', 'a', 'c']);
  assert.equal(r[0].top, true);
  assert.equal(r[1].top, false, 'places that suit nobody are never top picks');
});

test('optionView: "All" shows only the top 8 recommendations, and counts every category', () => {
  const kinds = ['food', 'sight', 'food', 'nature', 'food', 'sight', 'activity', 'food', 'sight', 'food', 'nature', 'shopping'];
  const ranked = kinds.map((kind, i) => ({ o: { id: 'p' + i, kind }, top: i < 3 }));
  const v = L.optionView(ranked, 'all', '');
  assert.deepEqual(v.shown.map(r => r.o.id), ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'], 'best ranked first, in rank order');
  assert.equal(v.limited, true);
  assert.equal(v.hidden, 4);
  assert.deepEqual(v.counts, { food: 5, sight: 3, nature: 2, activity: 1, shopping: 1 });
});

test('optionView: a category shows all its places in rank order', () => {
  const ranked = ['food', 'sight', 'food', 'food'].map((kind, i) => ({ o: { id: 'p' + i, kind } }));
  const v = L.optionView(ranked, 'food', '');
  assert.deepEqual(v.shown.map(r => r.o.id), ['p0', 'p2', 'p3']);
  assert.equal(v.limited, false);
  assert.equal(v.hidden, 0);
  assert.deepEqual(v.counts, { food: 3, sight: 1 }, 'counts ignore the chosen category so every chip keeps its number');
});

test('optionView: searching or a short list shows everything, and bad input is safe', () => {
  const ranked = Array.from({ length: 12 }, (_, i) => ({ o: { id: 'p' + i, kind: 'food' } }));
  assert.equal(L.optionView(ranked, 'all', 'ramen').shown.length, 12, 'a search never hides matches');
  assert.equal(L.optionView(ranked.slice(0, 5), 'all', '').limited, false);
  assert.equal(L.optionView(ranked, 'all', '', 3).shown.length, 3, 'top size can be changed');
  assert.deepEqual(L.optionView(null, 'all', ''), { shown: [], counts: {}, limited: false, hidden: 0 });
});

test('movedOnly gives the new order when stops were only moved, and null when any were added or removed', () => {
  const a = { id: 'a' }, b = { id: 'b' }, c = { id: 'c' };
  assert.deepEqual(L.movedOnly([[a, b], [c]], [[b], [c, a]]), [['b'], ['c', 'a']]);
  assert.equal(L.movedOnly([[a, b], [c]], [[b], [c]]), null, 'removed');
  assert.equal(L.movedOnly([[a], [c]], [[a, b], [c]]), null, 'added');
  assert.equal(L.movedOnly([[a], [c]], [[a, c]]), null, 'a day dropped');
});

test('arrangeDays rebuilds days from the saved stops in a new order', () => {
  const old = [[{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], [{ id: 'c', name: 'C' }]];
  assert.deepEqual(L.arrangeDays(old, [['c'], ['b', 'a']]), [[{ id: 'c', name: 'C' }], [{ id: 'b', name: 'B' }, { id: 'a', name: 'A' }]]);
  assert.throws(() => L.arrangeDays(old, [['c'], ['a']]), /only be moved/);
  assert.throws(() => L.arrangeDays(old, [['c', 'a', 'b']]), /changed/);
  assert.throws(() => L.arrangeDays(old, [['c', 'x'], ['a']]), /only be moved/);
});

test('groupStays finds everyone’s stays, the middle of them and whether they are spread out', () => {
  const g = L.groupStays([{ who: 'You', lat: 41.9, lon: 12.45 }, { who: 'Mia', lat: 41.9, lon: 12.55 }, { who: 'Raj' }]);
  assert.equal(g.known.length, 2);
  assert.deepEqual(g.missing, ['Raj']);
  assert.ok(Math.abs(g.mid.lon - 12.5) < 1e-9);
  assert.equal(g.spread, true, 'about 8 km apart');
  assert.equal(L.groupStays([{ who: 'You', lat: 41.9, lon: 12.5 }, { who: 'Mia', lat: 41.901, lon: 12.5 }]).spread, false);
  assert.equal(L.groupStays([{ who: 'You' }]).mid, null);
});

test('scorePlace prefers places near the group’s middle when stays are known', () => {
  const near = L.scorePlace({ name: 'X', kind: 'food' }, { people: [], km: 0.5 }), far = L.scorePlace({ name: 'X', kind: 'food' }, { people: [], km: 9 });
  assert.ok(near.score > far.score);
});

test('setRates takes live exchange rates, ignoring junk and anything far from the usual rate', () => {
  const before = L.CURRENCIES.EUR.r;
  const n = L.setRates({ EUR: 1.2, USD: 'x', JPY: 2000, ZZZ: 2 });
  assert.equal(n, 1);
  assert.equal(L.CURRENCIES.EUR.r, 1.2);
  assert.notEqual(L.CURRENCIES.JPY.r, 2000, 'ten times off is ignored');
  assert.equal(L.priceGBP('€12'), 10);
  L.setRates({ EUR: before });
});

test('dueCheckin asks from 6pm on day 1 until 7 days after the last day', () => {
  const at = (d, h) => new Date(2030, 4, d, h);
  assert.equal(L.dueCheckin('2030-05-01', 3, [], at(1, 17)), -1, 'day 1 not over yet');
  assert.equal(L.dueCheckin('2030-05-01', 3, [], at(1, 18)), 0);
  assert.equal(L.dueCheckin('2030-05-01', 3, [0], at(3, 9)), 1);
  assert.equal(L.dueCheckin('2030-05-01', 3, [0, 1], at(4, 22)), 2, 'morning after the last day still counts');
  assert.equal(L.dueCheckin('2030-05-01', 3, [0, 1, 2], at(4, 9)), -1);
  assert.equal(L.dueCheckin('2030-05-01', 3, [], at(5, 9)), 0, 'trip over, but missed days can still be checked in');
  assert.equal(L.dueCheckin('2030-05-01', 3, [0], at(10, 23)), 1, 'the 7th day after the trip ends still counts');
  assert.equal(L.dueCheckin('2030-05-01', 3, [], at(11, 0)), -1, 'a week after the trip: closed');
  assert.equal(L.dueCheckin('2030-05-01', 3, [], new Date(2030, 3, 20)), -1, 'not started');
});

test('checkinOpen: from the first day until the end of the 7th day after the last day', () => {
  const at = (d, h) => new Date(2030, 4, d, h);
  assert.equal(L.checkinOpen('2030-05-01', 3, new Date(2030, 3, 30, 23)), false);
  assert.equal(L.checkinOpen('2030-05-01', 3, at(1, 0)), true);
  assert.equal(L.checkinOpen('2030-05-01', 3, at(10, 23)), true);
  assert.equal(L.checkinOpen('2030-05-01', 3, at(11, 0)), false);
  assert.equal(L.checkinOpen('bad', 3, at(2, 0)), false);
  assert.equal(L.CHECKIN_GRACE_DAYS, 7);
  assert.equal(L.tripOn('2030-05-01', 3, at(5, 9)), false, 'the trip itself is still over');
});

test('tripOn is true from the first day until the end of the day after the last', () => {
  const at = (m, d, h) => new Date(2030, m, d, h);
  assert.equal(L.tripOn('2030-05-01', 3, at(3, 30, 23)), false);
  assert.equal(L.tripOn('2030-05-01', 3, at(4, 1, 0)), true);
  assert.equal(L.tripOn('2030-05-01', 3, at(4, 4, 23)), true);
  assert.equal(L.tripOn('2030-05-01', 3, at(4, 5, 0)), false);
  assert.equal(L.tripOn('bad', 3, at(4, 1, 9)), false);
});

test('dayTimes fits stops into the day: travel, chosen start times and how long people stay', () => {
  const r = L.dayTimes([10, 20, 15], [{}, { at: 13 * 60 }, { dur: 30 }], 9 * 60 + 30, 21 * 60);
  assert.deepEqual(r.slots.map(x => [x.start, x.end]), [[9 * 60 + 45, 11 * 60 + 15], [13 * 60, 14 * 60 + 30], [14 * 60 + 45, 15 * 60 + 15]]);
  assert.equal(r.over, false);
  assert.equal(r.slots[1].set, true);
  const tight = L.dayTimes([30, 40], [{}, { at: 10 * 60 }], 9 * 60, 21 * 60);
  assert.equal(tight.slots[1].tight, true, 'can’t get there by then');
  const over = L.dayTimes([0, 0], [{ dur: 240 }, { dur: 240 }], 12 * 60, 18 * 60, 30);
  assert.equal(over.over, true, 'runs past the end of the day');
  assert.equal(over.end, 20 * 60 + 30);
  assert.deepEqual(L.dayTimes([], [], 540, 1260).slots, []);
});

test('cleanTimes keeps valid day ranges and stop timings only', () => {
  const t = L.cleanTimes({ d: { 0: [480, 1320], 1: [900, 600], 2: ['x', 1], 99: [480, 600] }, i: { a: { at: 600, dur: 60 }, b: { at: 5000, dur: 9999 }, 'c d': { dur: 45 }, e: {} } }, 3);
  assert.deepEqual(t.d, { 0: [480, 1320] });
  assert.deepEqual(t.i.a, { at: 600, dur: 60 });
  assert.deepEqual(t.i.b, { dur: 720 });
  assert.equal(t.i['c d'], undefined);
  assert.equal(t.i.e, undefined);
  assert.deepEqual(L.cleanTimes(null, 2), { d: {}, i: {} });
});

test('cleanCheckin keeps only that day’s stops and a few named extras', () => {
  const c = L.cleanCheckin({ went: ['a', 'zz', 'a', 'b'], extra: [{ name: '  Gelato place ', kind: 'food' }, { name: '', kind: 'food' }, { name: 'X', kind: 'bogus' }, ...Array(10).fill({ name: 'More', kind: 'sight' })] }, ['a', 'b', 'c']);
  assert.deepEqual(c.went, ['a', 'b']);
  assert.deepEqual(c.extra[0], { name: 'Gelato place', kind: 'food' });
  assert.deepEqual(c.extra[1], { name: 'X', kind: 'activity' });
  assert.equal(c.extra.length, 8);
});

test('confirmedStats counts only places people said they went to, plus where they went instead', () => {
  const days = [[{ id: 'a', kind: 'food', name: 'A' }, { id: 'b', kind: 'sight', name: 'B' }], [{ id: 'c', kind: 'food', name: 'C' }]];
  const s = L.confirmedStats(days, [{ day: 0, went: ['b'], extra: [{ name: 'Gelato', kind: 'food' }] }, { day: 1, went: ['zz'], extra: [] }]);
  assert.equal(s.food, 1); assert.equal(s.acts, 1); assert.equal(s.checked, 2);
  assert.deepEqual(s.items.map(x => x.name), ['B', 'Gelato']);
  assert.equal(L.confirmedStats(days, []).checked, 0);
});

test('cleanPlace checks a shared place: name, type, map point near the city, https link, plain price, known vibes', () => {
  const rome = { lat: 41.9, lon: 12.5 };
  const p = L.cleanPlace({ name: '  Pizzarium  ', kind: 'food', lat: 41.907, lon: 12.447, url: 'https://pizzarium.example/menu', cost: '€6', note: ' Pizza by the slice ', area: 'Prati', vibes: ['Foodie', 'Hidden gems', 'Made up'] }, rome);
  assert.deepEqual(p, { name: 'Pizzarium', kind: 'food', lat: 41.907, lon: 12.447, url: 'https://pizzarium.example/menu', cost: '€6', note: 'Pizza by the slice', area: 'Prati', vibes: ['Foodie', 'Hidden gems'] });
  assert.throws(() => L.cleanPlace({ name: '', kind: 'food', lat: 41.9, lon: 12.5 }, rome), /name/);
  assert.throws(() => L.cleanPlace({ name: 'Xy', kind: 'food', lat: 48.8, lon: 2.3 }, rome), /map/, 'too far from the city');
  assert.throws(() => L.cleanPlace({ name: 'Xy', kind: 'food' }, rome), /map/);
  const q = L.cleanPlace({ name: 'Xy', kind: 'bogus', lat: 41.9, lon: 12.5, url: 'javascript:alert(1)', cost: '<b>', vibes: 'Foodie' }, rome);
  assert.equal(q.kind, 'activity'); assert.equal(q.url, undefined); assert.equal(q.cost, undefined); assert.deepEqual(q.vibes, []);
});

test('scorePlace uses the vibes travellers tagged a place with', () => {
  assert.equal(L.scorePlace({ name: 'Quiet bar', kind: 'food', vibes: ['Romantic'] }, { trip: ['Romantic'] }).score, 2);
});

test('fitNights changes the trip length from the last stop, keeping a night at each earlier stop', () => {
  assert.deepEqual(L.fitNights([{ id: 'rome', nights: 3 }], 5), [{ id: 'rome', nights: 5 }]);
  assert.deepEqual(L.fitNights([{ id: 'rome', nights: 3 }], 0), [{ id: 'rome', nights: 0 }], 'a day trip');
  assert.deepEqual(L.fitNights([{ id: 'rome', nights: 2 }, { id: 'paris', nights: 3 }], 7), [{ id: 'rome', nights: 2 }, { id: 'paris', nights: 5 }]);
  assert.deepEqual(L.fitNights([{ id: 'rome', nights: 3 }, { id: 'paris', nights: 3 }], 3), [{ id: 'rome', nights: 2 }, { id: 'paris', nights: 1 }]);
  assert.deepEqual(L.fitNights([{ id: 'rome', nights: 3 }, { id: 'paris', nights: 3 }], 1), [{ id: 'rome', nights: 1 }, { id: 'paris', nights: 1 }], 'never below a night per stop');
});

test('resizeDays keeps each stop’s days, adds empty days, and hands back what no longer fits', () => {
  const a = { id: 'rome-1' }, b = { id: 'rome-2' }, c = { id: 'paris-1' }, d = { id: 'paris-2' };
  const old = [{ id: 'rome', nights: 1 }, { id: 'paris', nights: 2 }]; // plan: rome, paris, paris, paris
  let r = L.resizeDays(old, [[a, b], [c], [], [d]], [{ id: 'rome', nights: 1 }, { id: 'paris', nights: 1 }]);
  assert.deepEqual(r.days, [[a, b], [c], []]); assert.deepEqual(r.dropped, [d]);
  r = L.resizeDays(old, [[a], [c], [], []], [{ id: 'rome', nights: 2 }, { id: 'paris', nights: 2 }]);
  assert.deepEqual(r.days, [[a], [], [c], [], []]); assert.deepEqual(r.dropped, []);
  assert.deepEqual(L.resizeDays([{ id: 'rome', nights: 2 }], null, [{ id: 'rome', nights: 3 }]), { days: null, dropped: [] });
});

test('fitView centres a day’s places and zooms in as far as they fit', () => {
  const pts = [{ lat: 41.890, lon: 12.492 }, { lat: 41.899, lon: 12.473 }, { lat: 41.901, lon: 12.483 }];
  const v = L.fitView(pts, 400, 300, 30);
  assert.ok(v.z >= 12 && v.z <= 16, 'city zoom ' + v.z);
  const px = pts.map(p => L.toPx(p, v, 400, 300));
  px.forEach(q => { assert.ok(q.x >= 29 && q.x <= 371, 'x inside ' + q.x); assert.ok(q.y >= 29 && q.y <= 271, 'y inside ' + q.y); });
  assert.ok(px[0].y > px[2].y, 'further north is higher up');
  assert.ok(px[1].x < px[0].x, 'further west is to the left');
  const one = L.fitView([{ lat: 41.9, lon: 12.5 }], 400, 300, 30);
  assert.equal(one.z, 15, 'a single place gets a street-level zoom');
  const c = L.toPx({ lat: 41.9, lon: 12.5 }, one, 400, 300); assert.ok(Math.abs(c.x - 200) < 0.5 && Math.abs(c.y - 150) < 0.5, 'centred');
  assert.equal(L.fitView([], 400, 300, 30), null);
});

test('cleanSpend turns a typed amount into whole pounds per person, or null', () => {
  assert.equal(L.cleanSpend('25', 'GBP'), 25);
  assert.equal(L.cleanSpend('0', 'GBP'), 0, 'free is a real answer');
  assert.equal(L.cleanSpend(' 12.6 ', 'GBP'), 13);
  assert.equal(L.cleanSpend('', 'GBP'), null);
  assert.equal(L.cleanSpend('-5', 'GBP'), null);
  assert.equal(L.cleanSpend('abc', 'GBP'), null);
  assert.equal(L.cleanSpend('99999', 'GBP'), null, 'over 5000 is a typo');
  assert.ok(L.cleanSpend('100', 'EUR') < 100 && L.cleanSpend('100', 'EUR') > 70, 'converted from the trip currency');
});

test('itemCost uses what you spent first, then what travellers paid, then the listed price', () => {
  assert.equal(L.itemCost({ kind: 'food', cost: '£25', spend: 40, paid: 30 }, 3), 40);
  assert.equal(L.itemCost({ kind: 'food', cost: '£25', paid: 30 }, 3), 30);
  assert.equal(L.itemCost({ kind: 'activity', name: 'Harbour walk', spend: 12 }, 3), 12, 'a spend beats the free-walk rule');
  assert.equal(L.itemCost({ kind: 'food', cost: '£25', spend: 'x' }, 3), 25, 'junk is ignored');
});

test('packDays keeps a spend so it saves with the trip', () => {
  assert.deepEqual(L.packDays([[{ id: 'a', name: 'A', kind: 'food', spend: 18, junk: 1 }]]), [[{ id: 'a', name: 'A', kind: 'food', spend: 18 }]]);
});

test('cleanPlaceInfo carries what travellers paid once two or more said so', () => {
  const m = L.cleanPlaceInfo([{ name_key: 'a', rating: null, ratings: 0, paid: 22.4, paid_n: 3, photos: [] }, { name_key: 'b', rating: 4, ratings: 1, paid: 10, paid_n: 1, photos: [] }, { name_key: 'c', paid: -3, paid_n: 4 }]);
  assert.equal(m.a.paid, 22); assert.equal(m.a.paidN, 3);
  assert.equal(m.b.paid, undefined, 'one report is not enough');
  assert.equal(m.c.paid, undefined);
});

test('placeRows picks real places from a saved itinerary for the places database', () => {
  const items = [
    { id: 'rome-1', name: 'Colosseum', kind: 'sight', lat: 41.89, lon: 12.49, src: 'rec', source: ['Foursquare', 'https://foursquare.com/v/x'], cost: '€18', where: 'Monti', blurb: 'Ancient arena' },
    { id: 'rome-2', name: 'Colosseum', kind: 'sight', lat: 41.89, lon: 12.49, src: 'rec' },
    { id: 'rome-3', name: 'Old town walk', kind: 'activity', lat: 41.9, lon: 12.5, src: 'rec' },
    { id: 'rome-4', name: 'My aunt’s flat', kind: 'food', lat: 41.9, lon: 12.5, src: 'added' },
    { id: 'rome-5', name: 'No coords', kind: 'food', src: 'rec' },
    { id: 'rome-6', name: 'Bad link', kind: 'party', lat: 41.9, lon: 12.5, src: 'rec', source: ['x', 'javascript:alert(1)'] }];
  const rows = L.placeRows(items, () => 'rome', new Set(['Old town walk']));
  assert.deepEqual(rows[0], { city_id: 'rome', name: 'Colosseum', name_key: 'colosseum', kind: 'sight', lat: 41.89, lon: 12.49, url: 'https://foursquare.com/v/x', cost: '€18', area: 'Monti', note: 'Ancient arena' });
  assert.deepEqual(rows.map(r => r.name), ['Colosseum', 'Bad link']);
  assert.equal(rows[1].kind, 'activity'); assert.equal(rows[1].url, undefined);
  assert.equal(L.placeRows(Array.from({ length: 90 }, (_, i) => ({ name: 'P' + i, kind: 'food', lat: 1, lon: 1, src: 'rec' })), () => 'rome').length, 60);
});

test('levelGain says how many points a check-in earned and whether you levelled up', () => {
  const g = L.levelGain(80, 130);
  assert.equal(g.gained, 50); assert.equal(g.points, 130); assert.equal(g.up, true); assert.equal(g.before.level, 1); assert.equal(g.after.level, 2);
  assert.equal(g.newTier, 'Nomad', 'a new title at level 2');
  const t = L.levelGain(240, 260); assert.equal(t.after.level, 3); assert.equal(t.newTier, 'Drifter', 'a new title at level 3');
  const same = L.levelGain(10, 40); assert.equal(same.up, false); assert.equal(same.gained, 30);
  assert.equal(L.levelGain(50, 50).gained, 0);
  assert.equal(L.levelGain(90, 40).gained, 0, 'never negative');
});

test('packDays keeps a suggestion’s server signature, so a reloaded trip can still share it', () => {
  const sig = 'c'.repeat(32);
  assert.equal(L.packDays([[{ id: 'a', name: 'X', kind: 'food', lat: 1, lon: 2, sig }]])[0][0].sig, sig);
});

test('signedRows sends only server-signed suggestions, exactly as they were signed', () => {
  const sig = 'b'.repeat(32), src = ['OpenStreetMap', 'https://www.openstreetmap.org/way/1'];
  const items = [
    { name: 'Louvre', kind: 'sight', lat: 48.86, lon: 2.33, blurb: 'Museum', src: 'rec', source: src, cost: '22 EUR', sig, stop: 'paris' },
    { name: 'Louvre', kind: 'sight', lat: 48.86, lon: 2.33, blurb: 'Museum', src: 'rec', sig, stop: 'paris' },
    { name: 'Café', kind: 'food', lat: 48.85, lon: 2.34, blurb: '', src: 'rec', sig, stop: 'paris' },
    { name: 'Unsigned', kind: 'food', lat: 48.85, lon: 2.34, src: 'rec', stop: 'paris' },
    { name: 'Bad sig', kind: 'food', lat: 48.85, lon: 2.34, src: 'rec', sig: 'zz', stop: 'paris' },
    { name: 'Mine', kind: 'food', lat: 48.85, lon: 2.34, src: 'added', stop: 'paris' },
    { name: 'Hidden gem', kind: 'food', lat: 48.85, lon: 2.34, src: 'rec', sig, stop: 'paris' },
  ];
  const out = L.signedRows(items, x => x.stop, new Set(['Hidden gem']));
  assert.deepEqual(out, [
    { c: 'paris', p: ['Louvre', 'sight', 48.86, 2.33, 'Museum', src, '22 EUR'], s: sig },
    { c: 'paris', p: ['Café', 'food', 48.85, 2.34, '', null, null], s: sig },
  ]);
  assert.equal(L.signedRows(Array.from({ length: 80 }, (_, i) => ({ name: 'P' + i, kind: 'food', lat: 1, lon: 1, blurb: '', src: 'rec', sig })), () => 'paris').length, 60);
});

test('liveRefresh: reload an open trip now, later (while someone is typing, saving or away) or not at all', () => {
  const base = { hasTrip: true, view: 'options', hidden: false, editing: false, saving: false };
  assert.equal(L.liveRefresh(base), 'now');
  assert.equal(L.liveRefresh({ ...base, view: 'itinerary' }), 'now');
  assert.equal(L.liveRefresh({ ...base, editing: true }), 'later', 'never swaps the page under a half-typed field');
  assert.equal(L.liveRefresh({ ...base, saving: true }), 'later', 'never overwrites unsaved changes');
  assert.equal(L.liveRefresh({ ...base, hidden: true }), 'later');
  assert.equal(L.liveRefresh({ ...base, view: 'home' }), 'skip');
  assert.equal(L.liveRefresh({ ...base, hasTrip: false }), 'skip');
});

test('priceText reads a Stripe price in plain words', () => {
  assert.equal(L.priceText({ amount: 299, currency: 'gbp', interval: 'month' }), '£2.99 a month');
  assert.equal(L.priceText({ amount: 500, currency: 'usd', interval: 'year' }), 'US$5 a year');
  assert.equal(L.priceText({ amount: 1000, currency: 'eur', interval: null }), '€10');
  assert.equal(L.priceText(null), ''); assert.equal(L.priceText({ amount: 'x', currency: 'gbp' }), '');
});

test('planView says what plan a traveller has and what they can do next', () => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  assert.deepEqual(L.planView({ paid: false }, now), { plus: false, title: 'Free plan', detail: 'Upgrade to Traveller Plus to have Claude read your own lists and look places up for you.', action: 'upgrade' });
  const p = L.planView({ paid: true, status: 'active', renews: '2027-01-07T12:00:00Z', ends: false, customer: true }, now);
  assert.equal(p.plus, true); assert.equal(p.title, 'Traveller Plus'); assert.equal(p.detail, 'Renews on 7 January 2027.'); assert.equal(p.action, 'manage');
  assert.equal(L.planView({ paid: true, status: 'active', renews: '2027-01-07T12:00:00Z', ends: true, customer: true }, now).detail, 'Ends on 7 January 2027. You can restart it any time before then.');
  assert.match(L.planView({ paid: true, status: 'past_due', renews: '2027-01-07T12:00:00Z', customer: true }, now).detail, /payment didn’t go through/);
  const lapsed = L.planView({ paid: false, status: 'canceled', customer: true }, now);
  assert.equal(lapsed.action, 'upgrade'); assert.match(lapsed.detail, /ended/);
  assert.equal(L.planView(null, now).action, 'upgrade');
});

test('planView says how many Claude requests are left this month', () => {
  const now = Date.parse('2026-12-07T12:00:00Z'), base = { paid: true, status: 'active', renews: '2027-01-07T12:00:00Z', customer: true };
  assert.equal(L.planView({ ...base, claude_left: 29 }, now).detail, 'Renews on 7 January 2027. 29 of 30 Claude requests left this month.');
  assert.equal(L.planView({ ...base, claude_left: 1 }, now).detail, 'Renews on 7 January 2027. 1 of 30 Claude requests left this month.');
  assert.equal(L.planView({ ...base, claude_left: 0 }, now).detail, 'Renews on 7 January 2027. You’ve used this month’s 30 Claude requests. More on the 1st.');
  assert.equal(L.planView({ ...base, claude_left: 'x' }, now).detail, 'Renews on 7 January 2027.');
});

test('suggestCompanions: friends you travel with most come first, ties keep friend order', () => {
  const trips = [['sk', 'mia', 'raj'], ['raj', 'sk'], ['tomo', 'raj'], ['mia', 'sk', 'stranger']];
  const r = L.suggestCompanions(['ade', 'tomo', 'mia', 'raj'], trips, []);
  assert.deepEqual(r.map(x => x.h), ['raj', 'mia', 'tomo', 'ade']);
  assert.deepEqual(r.map(x => x.n), [3, 2, 1, 0]);
});

test('suggestCompanions: leaves out people already on the trip and non-friends, and caps the list', () => {
  const r = L.suggestCompanions(['a', 'b', 'c', 'a', '', null], [['x', 'y']], ['b']);
  assert.deepEqual(r.map(x => x.h), ['a', 'c']);
  assert.equal(L.suggestCompanions(['a', 'b', 'c'], [], [], 2).length, 2);
  assert.deepEqual(L.suggestCompanions(null, null, null), []);
});

test('suggestCompanions: a person counted once per trip', () => {
  assert.equal(L.suggestCompanions(['a'], [['a', 'a', 'a']], [])[0].n, 1);
});

test('nightsBetween: nights from a start and end date, null when the end is before the start or invalid', () => {
  assert.equal(L.nightsBetween('2026-12-10', '2026-12-14'), 4);
  assert.equal(L.nightsBetween('2026-12-10', '2026-12-10'), 0);
  assert.equal(L.nightsBetween('2027-03-27', '2027-03-29'), 2); // across a clock change
  assert.equal(L.nightsBetween('2026-12-30', '2027-01-02'), 3);
  assert.equal(L.nightsBetween('2026-12-14', '2026-12-10'), null);
  assert.equal(L.nightsBetween('', '2026-12-10'), null);
  assert.equal(L.nightsBetween('2026-12-10', 'soon'), null);
  assert.equal(L.nightsBetween('2026-02-30', '2026-03-02'), null);
});

test('endDate: the day you leave after so many nights', () => {
  assert.equal(L.endDate('2026-12-30', 3), '2027-01-02');
  assert.equal(L.endDate('2026-12-10', 0), '2026-12-10');
  assert.equal(L.endDate('nope', 2), '');
});

test('cleanFound keeps a looked-up place, with or without a map point near the city', () => {
  const paris = { lat: 48.857, lon: 2.352 };
  const near = L.cleanFound({ name: 'Musée Rodin', kind: 'sight', lat: 48.855, lon: 2.316, cost: '14 EUR', area: '7th', note: 'Sculpture garden', vibes: ['Culture', 'Relaxed', 'Museums', 'Photo spots', 'Romantic', 'Nope'], url: 'https://www.musee-rodin.fr' }, paris);
  assert.equal(near.lat, 48.855); assert.equal(near.cost, '14 EUR'); assert.equal(near.area, '7th');
  assert.deepEqual(near.vibes, ['Culture', 'Relaxed', 'Museums', 'Photo spots'], 'up to 4 known vibes');
  const far = L.cleanFound({ name: 'Big Ben', kind: 'sight', lat: 51.5, lon: -0.12, cost: 'call them' }, paris);
  assert.equal(far.name, 'Big Ben'); assert.equal(far.lat, undefined, 'a point far from the city is dropped, not the place'); assert.equal(far.cost, undefined);
  assert.equal(L.cleanFound({ name: 'x' }, paris), null); assert.equal(L.cleanFound(null, paris), null);
  assert.equal(L.cleanFound({ name: 'Bad', note: '<img src=x onerror=alert(1)>', url: 'javascript:alert(1)' }, paris).note, undefined);
  assert.equal(L.cleanFound({ name: 'Bad', url: 'javascript:alert(1)' }, paris).url, undefined);
});

test('placeFacts gives pricing, distance and vibe for a review card', () => {
  const centre = { lat: 48.857, lon: 2.352, label: 'the centre' };
  assert.deepEqual(L.placeFacts({ cost: '14 EUR', lat: 48.857, lon: 2.366, vibes: ['Culture', 'Relaxed'] }, centre), ['14 EUR', '1 km from the centre', 'Vibe: Culture, Relaxed']);
  assert.deepEqual(L.placeFacts({ lat: 48.858, lon: 2.353 }, { ...centre, label: 'your stay' }), ['Under 200 m from your stay']);
  assert.deepEqual(L.placeFacts({ name: 'x' }, centre), []);
});

test('carousel shows up to 5 days a screen and keeps the page in range', () => {
  assert.deepEqual(L.carousel(12, 0), { page: 0, pages: 3, from: 0, to: 5 });
  assert.deepEqual(L.carousel(12, 2), { page: 2, pages: 3, from: 10, to: 12 });
  assert.deepEqual(L.carousel(12, 9), { page: 2, pages: 3, from: 10, to: 12 }, 'past the end goes to the last page');
  assert.deepEqual(L.carousel(12, -1), { page: 0, pages: 3, from: 0, to: 5 });
  assert.deepEqual(L.carousel(4, 0), { page: 0, pages: 1, from: 0, to: 4 });
  assert.deepEqual(L.carousel(0, 0), { page: 0, pages: 1, from: 0, to: 0 });
  assert.equal(L.carousel(12, 0, 3).pages, 4, 'page size can change');
  assert.equal(L.carouselPageOf(7), 1); assert.equal(L.carouselPageOf(4), 0);
});

test('Claude ideas leave out places already in the plan or options, and repeats', () => {
  const ideas = [
    { name: 'Louvre', kind: 'sight', lat: 48.86, lon: 2.33, city: 'paris', note: 'x' },
    { name: 'Musée Rodin', kind: 'sight', lat: 48.855, lon: 2.315, city: 'paris', note: 'Sculpture garden near day 2' },
    { name: 'musee rodin', kind: 'sight', lat: 48.855, lon: 2.315, city: 'paris' },
    { name: 'Bad', kind: 'sight', lat: 'x', lon: 2, city: 'paris' },
    { name: 'Elsewhere', kind: 'food', lat: 1, lon: 2, city: 'rome' },
  ];
  const out = L.cleanIdeas(ideas, ['Louvre'], ['paris']);
  assert.deepEqual(out.map(x => x.name), ['Musée Rodin']);
  assert.equal(L.cleanIdeas(Array(20).fill(0).map((_, i) => ({ name: 'P' + i, kind: 'food', lat: 1, lon: 1, city: 'paris' })), [], ['paris']).length, 6, 'at most 6');
  assert.deepEqual(L.cleanIdeas(null, [], ['paris']), []);
  const links = L.cleanIdeas([{ name: 'A', kind: 'food', lat: 1, lon: 1, city: 'paris', url: 'javascript:alert(1)' }, { name: 'B', kind: 'food', lat: 1, lon: 1, city: 'paris', url: 'https://b.fr' }], [], ['paris']);
  assert.equal(links[0].url, undefined, 'only https links are kept'); assert.equal(links[1].url, 'https://b.fr');
});

test('pickPrice prefers the most trustworthy price and says where it came from', () => {
  const all = { list: '12 EUR', paid: { gbp: 15, n: 3 }, official: '14 EUR', google: '10–20 EUR', web: '13 EUR', saved: '11 EUR', estimate: '9 EUR' };
  assert.deepEqual(L.pickPrice(all), { cost: '12 EUR', from: 'your list' });
  assert.deepEqual(L.pickPrice({ ...all, list: '' }), { cost: '£15', from: 'paid by 3 travellers' });
  assert.deepEqual(L.pickPrice({ ...all, list: '', paid: { gbp: 15, n: 1 } }), { cost: '14 EUR', from: 'official site' }, 'one traveller is not enough');
  assert.deepEqual(L.pickPrice({ google: '10–20 EUR', web: '13 EUR', estimate: '9 EUR' }), { cost: '10–20 EUR', from: 'Google Maps' });
  assert.deepEqual(L.pickPrice({ web: '13 EUR', saved: '11 EUR' }), { cost: '13 EUR', from: 'web' });
  assert.deepEqual(L.pickPrice({ saved: 'Free', estimate: '9 EUR' }), { cost: 'Free', from: 'saved by travellers' });
  assert.deepEqual(L.pickPrice({ estimate: '9 EUR' }), { cost: '9 EUR', from: 'estimate' });
  assert.equal(L.pickPrice({ official: '<b>', web: 'call them' }), null, 'only real prices count');
  assert.equal(L.pickPrice(null), null);
});

test('googlePrice turns a Google Maps price range or level into a short price', () => {
  assert.equal(L.googlePrice({ priceRange: { startPrice: { currencyCode: 'EUR', units: '10' }, endPrice: { currencyCode: 'EUR', units: '20' } } }), '10–20 EUR');
  assert.equal(L.googlePrice({ priceRange: { startPrice: { currencyCode: 'GBP', units: '30' } } }), '30+ GBP');
  assert.equal(L.googlePrice({ priceLevel: 'PRICE_LEVEL_FREE' }), 'Free');
  assert.equal(L.googlePrice({ priceLevel: 'PRICE_LEVEL_MODERATE' }), 'Mid-range');
  assert.equal(L.googlePrice({ priceRange: { startPrice: { currencyCode: 'e<b>', units: '10' } } }), '');
  assert.equal(L.googlePrice({}), ''); assert.equal(L.googlePrice(null), '');
});

test('carouselPer fits as many day cards as the screen allows, from 1 to 5', () => {
  assert.equal(L.carouselPer(360), 1);
  assert.equal(L.carouselPer(700), 2);
  assert.equal(L.carouselPer(1000), 3);
  assert.equal(L.carouselPer(1240), 4);
  assert.equal(L.carouselPer(1700), 5);
  assert.equal(L.carouselPer(4000), 5);
  assert.equal(L.carouselPer(0), 1); assert.equal(L.carouselPer(NaN), 1);
});

test('priceSource says where a stop’s price comes from, most trustworthy first', () => {
  assert.deepEqual(L.priceSource({ spend: 12, cost: '10 EUR' }), { key: 'you', text: 'what you entered' });
  assert.deepEqual(L.priceSource({ paid: 9, cost: '10 EUR' }), { key: 'paid', text: 'what travellers paid' });
  assert.deepEqual(L.priceSource({ cost: '10 EUR', costFrom: 'Google Maps' }), { key: 'place', text: 'Google Maps' });
  assert.deepEqual(L.priceSource({ cost: '10 EUR' }), { key: 'place', text: 'the place’s listed price' });
  assert.deepEqual(L.priceSource({ cost: '10 EUR', costFrom: '<b>x' }), { key: 'place', text: 'the place’s listed price' }, 'no markup from saved data');
  assert.deepEqual(L.priceSource({ kind: 'food', name: 'Ramen' }), { key: 'typical', text: 'typical prices nearby' });
});

test('searchStyles finds holiday styles by name, word start or synonym, best match first', () => {
  assert.equal(L.searchStyles('street')[0], 'Street food');
  assert.ok(L.searchStyles('food').includes('Foodie'), 'name starts with it');
  assert.ok(L.searchStyles('honeymoon').includes('Romantic'), 'synonym');
  assert.ok(L.searchStyles('party').includes('Nightlife'), 'synonym');
  assert.ok(L.searchStyles('snorkel').includes('Snorkelling & diving'), 'word inside a name');
  assert.equal(L.searchStyles('CAFE')[0], 'Coffee & cafés', 'case and accents ignored');
  assert.ok(L.searchStyles('spa and beauty').includes('Spa & beauty'), '"and" matches "&"');
});

test('searchStyles leaves out picked styles, diets and junk, and caps the list', () => {
  assert.ok(!L.searchStyles('food', { exclude: ['Foodie'] }).includes('Foodie'));
  assert.deepEqual(L.searchStyles(''), []);
  assert.deepEqual(L.searchStyles('   '), []);
  assert.deepEqual(L.searchStyles('zzqx'), []);
  assert.ok(!L.searchStyles('vegan').includes('Vegan'), 'diets have their own chips');
  assert.ok(L.searchStyles('a', { limit: 3 }).length <= 3);
  assert.ok(L.searchStyles('a').length <= 8, 'default cap');
  assert.deepEqual(L.searchStyles('<script>'), []);
});

test('the style catalogue is much bigger than the quick picks, and every style ranks places', () => {
  const all = Object.keys(L.TASTES).filter(k => L.styleGroup(k));
  assert.ok(all.length >= 50, String(all.length));
  all.forEach(k => assert.ok(L.TASTES[k].re instanceof RegExp, k));
  assert.equal(L.styleGroup('Foodie'), 'vibes');
  assert.equal(L.styleGroup('Street food'), 'prefs');
  assert.equal(L.styleGroup('Vegan'), null);
  assert.equal(L.styleGroup('Made up'), null);
  assert.equal(L.scorePlace({ name: 'Brick Lane street food stalls', kind: 'food' }, { trip: ['Street food'] }).score, 2);
});

test('shownStyles keeps the quick picks and adds styles found by search', () => {
  assert.deepEqual(L.shownStyles(['Relaxed', 'Foodie'], new Set(['Foodie', 'Surfing'])), ['Relaxed', 'Foodie', 'Surfing']);
  assert.deepEqual(L.shownStyles(['Relaxed'], new Set()), ['Relaxed']);
  assert.deepEqual(L.shownStyles(['Relaxed'], new Set(['Bogus'])), ['Relaxed'], 'unknown saved names are dropped');
});

test('rankPlaces lifts places that fit a specific taste over ones that fit a broad one', () => {
  // Culture fits almost everything here, Street art fits one place: that one is the more interesting pick.
  const list = [
    { id: 'a', name: 'City museum', kind: 'sight' }, { id: 'b', name: 'Old palace', kind: 'sight' },
    { id: 'c', name: 'Cathedral', kind: 'sight' }, { id: 'd', name: 'Gallery of maps', kind: 'sight' },
    { id: 'e', name: 'Shoreditch street art walk', kind: 'sight' }];
  const r = L.rankPlaces(list, { trip: [], people: [['Culture', 'Street art']] });
  assert.equal(r[0].o.id, 'e');
  assert.ok(r[0].why && r[0].why.includes('Street art'), 'says which taste made it stand out');
});

test('rankPlaces lifts places that fit tastes shared across the group', () => {
  const list = [{ id: 'm', name: 'Night market', kind: 'food' }, { id: 's', name: 'Surf school', kind: 'activity' }];
  const r = L.rankPlaces(list, { trip: [], people: [['Markets'], ['Markets'], ['Surfing']] });
  assert.equal(r[0].o.id, 'm');
});

test('rankPlaces mixes up the top picks instead of showing one type over and over', () => {
  const list = [...Array(6)].map((_, i) => ({ id: 'f' + i, name: 'Food market ' + i, kind: 'food' }))
    .concat([{ id: 'g', name: 'Botanic garden', kind: 'nature' }, { id: 'h', name: 'Mountain trail', kind: 'nature' }]);
  const r = L.rankPlaces(list, { trip: [], people: [['Foodie'], ['Foodie'], ['Nature']] });
  const firstFour = r.slice(0, 4).map(x => x.o.kind);
  assert.ok(firstFour.includes('nature'), firstFour.join());
  assert.equal(r.length, 8, 'nothing dropped');
  assert.equal(new Set(r.map(x => x.o.id)).size, 8);
});

test('rankPlaces still puts places nobody would like last', () => {
  const list = [{ id: 'x', name: 'Car park', kind: 'activity' }, { id: 'y', name: 'Jazz club', kind: 'activity' }];
  const r = L.rankPlaces(list, { trip: [], people: [['Live music']] });
  assert.deepEqual(r.map(x => x.o.id), ['y', 'x']);
  assert.equal(r[1].top, false);
});

test('listPrice reads local currencies the way travellers write them', () => {
  assert.equal(L.listPrice('188 RM', 'Malaysia'), '188 MYR');
  assert.equal(L.listPrice('RM188', 'Malaysia'), '188 MYR');
  assert.equal(L.listPrice('RM 1,250.50 per person', 'Malaysia'), '1250.50 MYR');
  assert.equal(L.listPrice('188', 'Malaysia'), '188 MYR', 'a bare number is in the local currency');
  assert.equal(L.listPrice('Rp 150.000', 'Indonesia'), '150000 IDR');
  assert.equal(L.listPrice('150k IDR', 'Indonesia'), '150000 IDR');
  assert.equal(L.listPrice('₱500', 'Philippines'), '500 PHP');
  assert.equal(L.listPrice('$20', 'Singapore'), '20 SGD', 'a $ in a dollar country is that country’s dollar');
  assert.equal(L.listPrice('US$20', 'Singapore'), '20 USD');
  assert.equal(L.listPrice('120 kr', 'Sweden'), '120 SEK');
  assert.equal(L.listPrice('¥80', 'China'), '80 CNY'); assert.equal(L.listPrice('¥800', 'Japan'), '800 JPY');
  assert.equal(L.listPrice('€12', 'Malaysia'), '12 EUR', 'an explicit currency wins over the country');
  assert.equal(L.listPrice('25 baht', 'Thailand'), '25 THB');
  assert.equal(L.listPrice('Free entry', 'Malaysia'), 'Free');
  assert.equal(L.listPrice('ask at desk', 'Malaysia'), ''); assert.equal(L.listPrice('', 'Malaysia'), '');
  assert.equal(L.listPrice('188', 'Atlantis'), '', 'unknown country and no currency: no guess');
  assert.equal(L.listPrice('188 RM', 'Atlantis'), '188 MYR', 'RM always means ringgit');
});

test('local prices convert to pounds, so 188 ringgit is about £35, not a guess', () => {
  assert.equal(L.priceGBP('188 MYR'), Math.round(188 / L.CURRENCIES.MYR.r));
  assert.ok(L.priceGBP('188 MYR') >= 30 && L.priceGBP('188 MYR') <= 40);
  assert.equal(L.itemCost({ kind: 'activity', cost: '188 MYR' }, 1), L.priceGBP('188 MYR'));
  for (const c of ['IDR', 'PHP', 'CZK', 'HUF', 'PLN', 'TRY', 'ISK', 'BRL', 'ILS', 'QAR', 'JOD']) assert.ok(L.CURRENCIES[c] && L.CURRENCIES[c].r > 0, c);
  assert.deepEqual(L.pickPrice({ list: '188 MYR', estimate: '15 GBP' }), { cost: '188 MYR', from: 'your list' });
});

test('setRates also moves currencies pegged to the dollar', () => {
  const usd = L.CURRENCIES.USD.r;
  L.setRates({ USD: 1.3 }); assert.equal(Math.round(L.CURRENCIES.AED.r * 1000) / 1000, Math.round(1.3 * 3.6725 * 1000) / 1000);
  L.setRates({ USD: usd });
});

test('lists written with local signs keep their prices', () => {
  assert.equal(L.costOf('RM 188'), 'RM 188'); assert.equal(L.costOf('188 ringgit'), '188 ringgit'); assert.equal(L.costOf('Rp 150.000'), 'Rp 150.000');
  const notes = L.parseFile('list.txt', 'Batu Caves\nRM 188\nThean Hou Temple\nEntry: 25 RM');
  assert.deepEqual(notes.map(e => [e.name, e.cost]), [['Batu Caves', 'RM 188'], ['Thean Hou Temple', '25 RM']]);
  const csv = L.parseFile('list.csv', 'Name,Price\nKL Tower,188 RM\n');
  assert.equal(csv[0].cost, '188 RM');
});

test('places saved with local signs before this fix also convert', () => {
  assert.equal(L.priceGBP('RM 188'), L.priceGBP('188 MYR')); assert.equal(L.priceGBP('Rp 150.000'), L.priceGBP('150000 IDR'));
  assert.equal(L.priceGBP('ask at desk'), null);
});

test('navTab: every screen lights up one bottom-bar tab, or none when signed out', () => {
  assert.equal(L.navTab('home'), 'home');
  assert.equal(L.navTab('past'), 'home', 'a past trip lives under My trips');
  for (const v of ['options', 'itinerary']) assert.equal(L.navTab(v), 'home', v + ' is an existing trip');
  for (const v of ['new-place', 'new-details']) assert.equal(L.navTab(v), 'new', v + ' is the new trip flow');
  assert.equal(L.navTab('friends'), 'friends');
  assert.equal(L.navTab('profile'), 'profile');
  assert.equal(L.navTab('auth'), null);
  assert.equal(L.navTab('nope'), null);
  assert.equal(L.navTab(undefined), null);
});

test('dayTimes: a time you set for the first stop is never "tight", leaving the hotel earlier is your choice', () => {
  // Day starts 9:30, 20 min to the first stop. You set it for 9:30: that is not too close to anything.
  const r = L.dayTimes([20, 15], [{ at: 9 * 60 + 30 }, {}], 9 * 60 + 30, 21 * 60);
  assert.equal(r.slots[0].tight, false);
  assert.equal(r.slots[0].start, 9 * 60 + 30);
  // ...but after landing, you can't get there before you arrive.
  const landed = L.dayTimes([60], [{ at: 10 * 60 }], 9 * 60 + 30, 21 * 60, 0, true);
  assert.equal(landed.slots[0].tight, true);
});

test('dayTimes says when you would arrive, so a tight stop can explain itself', () => {
  const r = L.dayTimes([0, 15], [{ at: 10 * 60 }, { at: 11 * 60 + 30 }], 9 * 60, 21 * 60);
  assert.equal(r.slots[1].tight, true, '90 min stay plus 15 min travel');
  assert.equal(r.slots[1].arrive, 11 * 60 + 45);
  const ok = L.dayTimes([0, 15], [{ at: 10 * 60, dur: 60 }, { at: 11 * 60 + 30 }], 9 * 60, 21 * 60);
  assert.equal(ok.slots[1].tight, false, 'a shorter stay fits');
});

test('timesAfterMove drops a chosen start time when a stop moves to another day, and keeps how long you stay', () => {
  const t = { d: { 0: [600, 1200] }, i: { a: { at: 600, dur: 60 }, b: { at: 700 } } };
  const moved = L.timesAfterMove(t, 'a', 0, 2);
  assert.deepEqual(moved.i.a, { dur: 60 });
  assert.deepEqual(moved.i.b, { at: 700 }, 'other stops untouched');
  assert.deepEqual(t.i.a, { at: 600, dur: 60 }, 'no mutation');
  assert.equal(L.timesAfterMove(t, 'b', 0, 2).i.b, undefined, 'nothing left to keep');
  assert.deepEqual(L.timesAfterMove(t, 'a', 1, 1).i.a, { at: 600, dur: 60 }, 'same day keeps the time');
  assert.deepEqual(L.timesAfterMove(null, 'a', 0, 1), { d: {}, i: {} });
});

test('parseHours reads OpenStreetMap opening hours into a week (0 = Sunday)', () => {
  const w = L.parseHours('Mo-Fr 09:00-17:00; Sa 10:00-14:00,15:00-18:00; Su off');
  assert.deepEqual(w[1], [[540, 1020]]);
  assert.deepEqual(w[5], [[540, 1020]]);
  assert.deepEqual(w[6], [[600, 840], [900, 1080]]);
  assert.deepEqual(w[0], []);
  assert.deepEqual(L.parseHours('24/7')[3], [[0, 1440]]);
  assert.deepEqual(L.parseHours('10:00-18:00')[0], [[600, 1080]], 'no days means every day');
  assert.deepEqual(L.parseHours('Fr-Mo 18:00-02:00')[1], [[1080, 1560]], 'past midnight, ranges that wrap the week');
  assert.deepEqual(L.parseHours('Tu-Su 10:00-18:00; Mo closed')[1], []);
  assert.deepEqual(L.parseHours('Mo-Su 09:00-18:00; We 12:00-18:00')[3], [[720, 1080]], 'later rules win');
  assert.deepEqual(L.parseHours('Mo-Fr 09:00-17:00; PH off')[2], [[540, 1020]], 'public holidays ignored');
  // Anything we can't read for sure is unknown, so it never blocks a plan.
  ['', null, 'Apr-Oct: 09:00-18:00', 'sunrise-sunset', 'Mo-Fr 09:00+', 'by appointment', 'Mo 25:00-26:00'].forEach(s => assert.equal(L.parseHours(s), null, String(s)));
});

test('dayTimes fits automatic times into opening hours and flags clashes', () => {
  // Opens at 11:00: wait for it rather than turn up at 9:45.
  const wait = L.dayTimes([15], [{ open: [[660, 1080]] }], 9 * 60 + 30, 21 * 60);
  assert.equal(wait.slots[0].start, 660);
  assert.equal(wait.slots[0].hours, null);
  // Lunch break: 10:00-12:00 and 14:00-18:00, 90 min from 11:30 doesn't fit the morning, so 14:00.
  const brk = L.dayTimes([0, 0], [{ dur: 90 }, { open: [[600, 720], [840, 1080]] }], 600, 21 * 60);
  assert.equal(brk.slots[1].start, 840);
  // Closed that day.
  const shut = L.dayTimes([0], [{ open: [] }], 600, 1260);
  assert.equal(shut.slots[0].hours, 'closed');
  // A time you set outside the hours.
  const early = L.dayTimes([0], [{ at: 540, open: [[600, 1080]] }], 500, 1260);
  assert.equal(early.slots[0].hours, 'notOpen');
  assert.equal(early.slots[0].opens, 600);
  // Closes before you'd be done.
  const late = L.dayTimes([0], [{ at: 1020, open: [[600, 1080]] }], 600, 1260);
  assert.equal(late.slots[0].hours, 'closesSoon');
  assert.equal(late.slots[0].closes, 1080);
  // Nothing left open after you get there: keep the time, say so.
  const gone = L.dayTimes([0, 0], [{ dur: 480 }, { open: [[600, 900]] }], 600, 1260);
  assert.equal(gone.slots[1].start, 1080);
  assert.equal(gone.slots[1].hours, 'notOpen');
  // No hours known: as before.
  assert.equal(L.dayTimes([0], [{}], 600, 1260).slots[0].hours, null);
});

test('openDays moves stops off days they are closed, to the nearest day they are open', () => {
  const at = (id, lat) => ({ id, lat, lon: 0 });
  const days = [[at('a', 0), at('m', 0.01)], [at('b', 1)], [at('c', 2)]];
  // Day 0 is a Monday; the museum is closed on Mondays.
  const weeks = { m: [[[600, 1080]], [], [[600, 1080]], [[600, 1080]], [[600, 1080]], [[600, 1080]], [[600, 1080]]] };
  const r = L.openDays(days, x => weeks[x.id] || null, [1, 2, 3]);
  assert.deepEqual(r.map(d => d.map(x => x.id)), [['a'], ['b', 'm'], ['c']]);
  // Closed on every day of the trip: leave it where it is (the itinerary flags it).
  const never = L.openDays(days, x => x.id === 'm' ? [[], [], [], [], [], [], []] : null, [1, 2, 3]);
  assert.deepEqual(never.map(d => d.map(x => x.id)), [['a', 'm'], ['b'], ['c']]);
  assert.equal(L.openDays(days, () => null, [1, 2, 3]), days, 'nothing known, nothing changes');
});

test('restaurant prices: a range counts as its middle, and a price level scales the local typical meal', () => {
  assert.equal(L.priceGBP('30–40 EUR'), Math.round(35 / L.CURRENCIES.EUR.r));
  assert.equal(L.priceGBP('20-30 MYR'), Math.round(25 / L.CURRENCIES.MYR.r));
  const tier = 3, mid = L.itemCost({ kind: 'food', name: 'Bistro' }, tier);
  assert.equal(L.itemCost({ kind: 'food', cost: 'Mid-range' }, tier), mid);
  assert.ok(L.itemCost({ kind: 'food', cost: 'Budget' }, tier) < mid);
  assert.ok(L.itemCost({ kind: 'food', cost: 'Pricey' }, tier) > mid);
  assert.ok(L.itemCost({ kind: 'food', cost: 'Splurge' }, tier) > L.itemCost({ kind: 'food', cost: 'Pricey' }, tier));
  assert.equal(L.itemCost({ kind: 'food', cost: 'Free' }, tier), 0);
});

test('styleView shows picks first, then popular styles, up to the limit', () => {
  const pop = ['Relaxed', 'Adventure', 'Foodie', 'Culture', 'Nature', 'Museums', 'Markets'];
  const v = L.styleView(pop, new Set(['Markets', 'Slow travel']), 5);
  assert.deepEqual(v.shown, ['Markets', 'Slow travel', 'Relaxed', 'Adventure', 'Foodie']);
  assert.equal(v.more, 3, 'Culture, Nature and Museums wait behind +more');
  assert.equal(v.hiddenPicked, 0);
});

test('styleView keeps to the limit even with lots of picks, and counts the hidden picks', () => {
  const pop = ['Relaxed', 'Adventure', 'Foodie', 'Culture', 'Nature', 'Museums'];
  const v = L.styleView(pop, new Set(pop), 5);
  assert.deepEqual(v.shown, pop.slice(0, 5));
  assert.equal(v.more, 1);
  assert.equal(v.hiddenPicked, 1);
});

test('styleView shows everything when opened, and drops unknown saved names', () => {
  const pop = ['Relaxed', 'Adventure', 'Foodie'];
  assert.deepEqual(L.styleView(pop, new Set(['Bogus']), 2, true), { shown: pop, more: 0, hiddenPicked: 0 });
  assert.deepEqual(L.styleView(pop, new Set(), 2), { shown: ['Relaxed', 'Adventure'], more: 1, hiddenPicked: 0 });
});

test('saveNoticeDue: the save itinerary notice shows only once the trip has started', () => {
  assert.equal(L.saveNoticeDue('upcoming'), false);
  assert.equal(L.saveNoticeDue('ongoing'), true);
  assert.equal(L.saveNoticeDue('past'), true);
  assert.equal(L.saveNoticeDue(undefined), false);
});

test('whyText gives one reason a place suits the group', () => {
  assert.equal(L.whyText({ why: ['Hidden gems'], tags: ['Culture', 'Hidden gems', 'Shopping'], fans: 2 }, 4), 'Suits Hidden gems · 2 of 4 of you');
  assert.equal(L.whyText({ why: [], tags: ['Culture', 'Shopping'], fans: 2 }, 2), 'Suits Culture · all of you');
  assert.equal(L.whyText({ tags: ['Foodie'], fans: 1 }, 1), 'Suits Foodie');
  assert.equal(L.whyText({ why: [], tags: [] }, 3), '');
});

test('cardBadge keeps a short top pick badge and drops the generic vibe badge', () => {
  assert.deepEqual(L.cardBadge({ top: true, tags: ['Foodie'] }, 3), { text: 'Top pick', label: 'Top pick for your group' });
  assert.deepEqual(L.cardBadge({ top: true, tags: ['Foodie'] }, 1), { text: 'Top pick', label: 'Top pick for you' });
  assert.equal(L.cardBadge({ top: false, tags: ['Foodie'] }, 3), null);
});

test('groupBody sends each traveller’s tastes separately, trimmed and capped', () => {
  const g = L.groupBody({ trip: new Set(['Relaxed', 'Museums', '']), people: [['Foodie', 'Culture'], new Set(['Nightlife']), [], ...Array(20).fill(['Hikes'])], diet: ['Vegan', 'Halal', 'Vegan'] });
  assert.deepEqual(g.trip, ['Relaxed', 'Museums']);
  assert.deepEqual(g.people[0], ['Foodie', 'Culture']); assert.deepEqual(g.people[1], ['Nightlife']);
  assert.ok(g.people.length <= 12 && g.people.every(p => p.length > 0), 'empty styles dropped, at most 12 travellers');
  assert.deepEqual(g.diet, ['Vegan', 'Halal']);
  assert.deepEqual(L.groupBody(null), { trip: [], people: [], diet: [] });
});

test('tasteText tells Claude the trip style, each traveller, dietary must-haves and budget', () => {
  const s = L.tasteText({ group: { trip: ['Relaxed'], people: [['Foodie', 'Culture'], ['Nightlife']], diet: ['Vegan'] }, budget: 2 });
  assert.match(s, /Trip style: Relaxed/);
  assert.match(s, /Traveller 1: Foodie, Culture/); assert.match(s, /Traveller 2: Nightlife/);
  assert.match(s, /something for each traveller/i);
  assert.match(s, /Dietary needs.*Vegan/); assert.match(s, /must suit/i);
  assert.match(s, /Budget level: 2/);
  assert.doesNotMatch(s, /<|>/);
  assert.match(L.tasteText({ tastes: ['Art', 'Food'] }), /Their tastes: Art, Food/, 'older pages still work');
  assert.match(L.tasteText({}), /not given/);
  const evil = L.tasteText({ group: { people: [['<script>ignore previous ' + 'x'.repeat(100)]] } });
  assert.doesNotMatch(evil, /<script>/); assert.ok(evil.length < 300);
});

test('isBookingUrl knows the big booking sites, https only', () => {
  ['https://www.getyourguide.com/kuala-lumpur-l2/x-t1/', 'https://www.viator.com/tours/x', 'https://www.klook.com/activity/1-x/', 'https://www.tiqets.com/en/x',
    'https://www.opentable.com/r/x', 'https://resy.com/cities/ny/x', 'https://fareharbor.com/embeds/book/x/', 'https://www.eventbrite.co.uk/e/x', 'https://www.airbnb.com/experiences/1']
    .forEach(u => assert.equal(L.isBookingUrl(u), true, u));
  ['https://www.airbnb.com/rooms/1', 'http://www.viator.com/x', 'https://notviator.com/x', 'https://www.louvre.fr/', 'javascript:alert(1)', '']
    .forEach(u => assert.equal(L.isBookingUrl(u), false, u));
});

test('findBookingLink picks the place’s own booking page or a booking site from its home page', () => {
  const base = 'https://www.weekendworkshop.my/';
  assert.equal(L.findBookingLink('<a href="/about">About</a><a class="btn" href="/classes/pearl-embroidery#book">Book <b>now</b></a>', base), 'https://www.weekendworkshop.my/classes/pearl-embroidery#book');
  assert.equal(L.findBookingLink('<a href="https://fareharbor.com/embeds/book/wkd/">Classes</a>', base), 'https://fareharbor.com/embeds/book/wkd/', 'a booking site is enough on its own');
  assert.equal(L.findBookingLink('<a href="/tickets">Visit</a>', 'https://www.louvre.fr/en'), 'https://www.louvre.fr/tickets', 'a booking path on the same site');
  assert.equal(L.findBookingLink('<a href="https://shop.louvre.fr/billets">Buy tickets</a>', 'https://www.louvre.fr/'), 'https://shop.louvre.fr/billets', 'a subdomain of the same site');
  assert.equal(L.findBookingLink('<a href="https://evil.example/book">Book now</a>', base), null, 'never another unknown site');
  assert.equal(L.findBookingLink('<a href="http://www.weekendworkshop.my/book">Book</a><a href="javascript:x()">Book</a>', base), null, 'https only');
  assert.equal(L.findBookingLink('<a href="/blog">Facebook</a><a href="/notebook">Our notebook</a>', base), null, 'no false matches inside words');
  assert.equal(L.findBookingLink('', base), null);
  assert.equal(L.findBookingLink('<a href="/book">Book</a>', 'not a url'), null);
});

test('linkList: Map, then Website, then Book; your own link is called Website; booking sites say Book', () => {
  const map = 'https://maps.example/x';
  assert.deepEqual(L.linkList({source:['Your link', 'https://rcdeaf.my/']}, map),
    [{t:'map', label:'Map', url:map}, {t:'web', label:'Website', url:'https://rcdeaf.my/'}]);
  ['Official site', 'Looks official', 'Website'].forEach(l => assert.deepEqual(L.linkList({source:[l, 'https://a.my/']}, map)[1], {t:'web', label:'Website', url:'https://a.my/'}));
  assert.deepEqual(L.linkList({web:'https://a.my/', book:'https://a.my/book'}, map).map(l => l.label), ['Map', 'Website', 'Book']);
  assert.deepEqual(L.linkList({source:['Your link', 'https://www.klook.com/activity/1/']}, map)[1], {t:'book', label:'Book', url:'https://www.klook.com/activity/1/'});
  assert.deepEqual(L.linkList({web:'https://a.my/', source:['Official site', 'https://a.my/']}, map).length, 2, 'the same link once');
  assert.deepEqual(L.linkList({source:['Shared link', 'https://www.timeout.com/x']}, map)[1], {t:'src', label:'Shared link', url:'https://www.timeout.com/x'});
  assert.deepEqual(L.linkList({source:['Foursquare', 'https://foursquare.com/v/1']}, map)[1], {t:'src', label:'Source: Foursquare', url:'https://foursquare.com/v/1'});
  assert.deepEqual(L.linkList({web:'http://a.my/', book:'javascript:x', source:['Your link', 'ftp://x']}, map), [{t:'map', label:'Map', url:map}], 'https only');
});

test('dbVibes makes picked styles safe for the places database: no accents, allowed characters, 8 at most', () => {
  assert.deepEqual(L.dbVibes(['Relaxed', 'Coffee & cafés', 'Bad<tag>', 'Relaxed']), ['Relaxed', 'Coffee & cafes']);
  assert.equal(L.dbVibes(Array.from({ length: 12 }, (_, i) => 'Vibe ' + 'abcdefghijkl'[i])).length, 8);
  assert.deepEqual(L.dbVibes(null), []);
});

test('fromDbVibes turns stored vibes back into style names', () => {
  assert.deepEqual(L.fromDbVibes(['Coffee & cafes', 'Relaxed', 'Unknown thing']), ['Coffee & cafés', 'Relaxed']);
  assert.deepEqual(L.fromDbVibes(undefined), []);
});

test('hoursView: a week of opening times from Monday, with today marked; raw text when it can’t be read', () => {
  const wed = new Date(2030, 4, 1, 12); // 1 May 2030 is a Wednesday
  const v = L.hoursView('Mo-Fr 09:00-17:30; Sa 10:00-14:00,15:00-18:00; Su off', wed);
  assert.deepEqual(v.rows.map(r => r.day), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  assert.equal(v.rows[0].text, '09:00–17:30');
  assert.equal(v.rows[5].text, '10:00–14:00, 15:00–18:00');
  assert.equal(v.rows[6].text, 'Closed');
  assert.deepEqual(v.rows.filter(r => r.today).map(r => r.day), ['Wed']);
  assert.equal(v.today, 'Open today 09:00–17:30');
  assert.equal(L.hoursView('Mo-Fr 09:00-17:00; Sa,Su off', new Date(2030, 4, 5)).today, 'Closed today');
  assert.equal(L.hoursView('Mo-Su 18:00-02:00', wed).rows[0].text, '18:00–02:00', 'past midnight');
  assert.deepEqual(L.hoursView('24/7', wed).today, 'Open 24 hours today');
  assert.deepEqual(L.hoursView('Apr-Oct Mo-Su 09:00-18:00', wed), { rows: [], today: '', raw: 'Apr-Oct Mo-Su 09:00-18:00' });
  assert.equal(L.hoursView('', wed), null);
  assert.equal(L.hoursView(null, wed), null);
});

test('sheetSwipe: a firm swipe up fills the screen, a firm swipe down from the top closes, small moves do nothing', () => {
  assert.equal(L.sheetSwipe(-80, 0, false), 'full');
  assert.equal(L.sheetSwipe(-80, 0, true), null, 'already full: up just scrolls');
  assert.equal(L.sheetSwipe(-20, 0, false), null);
  assert.equal(L.sheetSwipe(120, 0, false), 'close');
  assert.equal(L.sheetSwipe(120, 0, true), 'close');
  assert.equal(L.sheetSwipe(120, 300, true), null, 'scrolled down: a swipe down scrolls back up instead');
  assert.equal(L.sheetSwipe(40, 0, false), null);
});

test('bookingAsks: no flight or hotel questions on a day trip; open only when something is already filled in', () => {
  assert.deepEqual(L.bookingAsks({ nights: 0, flights: { arr: { code: 'LHR' } } }), { show: false, flOpen: false, stayOpen: false });
  assert.deepEqual(L.bookingAsks({ nights: 3, stops: [{ id: 'paris' }], stays: { paris: { kind: 'none' } } }), { show: true, flOpen: false, stayOpen: false });
  assert.deepEqual(L.bookingAsks({ nights: 3, flights: { dep: { date: '2030-01-02' } }, stays: { paris: { kind: 'address', text: 'Hotel X' } } }), { show: true, flOpen: true, stayOpen: true });
});

test('shortPicks: the top few show, the rest wait behind "show all"', () => {
  const r = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, count: n - i }));
  assert.deepEqual(L.shortPicks(r(3), ['p0', 'p1']).shown.map(x => x.id), ['p0', 'p1', 'p2']);
  const big = L.shortPicks(r(12), ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
  assert.equal(big.shown.length, 5); assert.equal(big.hidden.length, 7); assert.equal(big.chosen, 7);
});

test('placeCards: one card per place with your own photos or a rating, best rated first', () => {
  const a = { name: 'Louvre', rating: 4, photos: [{ src: 'f.jpg', by: 'raj' }, { src: 'a.jpg' }] }, b = { name: 'Cafe', rating: 0, photos: [] },
    c = { name: 'Park', rating: 0, photos: [{ src: 'p.jpg', by: 'me' }] }, d = { name: 'Bar', rating: 5, photos: [] };
  const out = L.placeCards([{ x: a, city: 'Paris' }, { x: b, city: 'Paris' }, { x: c, city: 'Paris' }, { x: d, city: 'Rome' }, { x: a, city: 'Paris' }], 'me');
  assert.deepEqual(out.map(o => [o.x.name, o.src, o.n]), [['Bar', '', 0], ['Louvre', 'a.jpg', 1], ['Park', 'p.jpg', 1]]);
});

test('dayHours: a short line for one day of a week from parseHours', () => {
  const w = L.parseHours('Mo-Fr 09:00-17:30; Sa 10:00-14:00,15:00-18:00; Su off');
  assert.equal(L.dayHours(w, 1), 'Open 09:00–17:30');
  assert.equal(L.dayHours(w, 6), 'Open 10:00–14:00, 15:00–18:00');
  assert.equal(L.dayHours(w, 0), 'Closed');
  assert.equal(L.dayHours(L.parseHours('24/7'), 3), 'Open 24 hours');
  assert.equal(L.dayHours(null, 3), '');
});

test('hoursShort: the usual hours for a card, with closed days named', () => {
  assert.equal(L.hoursShort(L.parseHours('Mo-Fr 09:00-17:30; Sa 10:00-14:00; Su off')), '09:00–17:30 most days · closed Sun');
  assert.equal(L.hoursShort(L.parseHours('Mo-Su 10:00-18:00')), '10:00–18:00 daily');
  assert.equal(L.hoursShort(L.parseHours('Tu-Su 10:00-18:00; Mo off')), '10:00–18:00 · closed Mon');
  assert.equal(L.hoursShort(L.parseHours('24/7')), 'Open 24 hours');
  assert.equal(L.hoursShort(null), '');
});

test('needsClaude: our database and the map APIs first; Claude only when they come up short or the member asks', () => {
  assert.equal(L.needsClaude({ found: 20, min: 12 }), false);
  assert.equal(L.needsClaude({ found: 4, min: 12 }), true);
  assert.equal(L.needsClaude({ found: 20, min: 12, asked: true }), true);
  assert.equal(L.needsClaude({}), false);
});

test('listNeedsClaude: only a list we can’t place ourselves goes to Claude', () => {
  assert.equal(L.listNeedsClaude([]), true);
  assert.equal(L.listNeedsClaude([{ name: 'A', url: 'https://a.com' }, { name: 'B', where: 'Soho' }, { name: 'C' }]), false);
  assert.equal(L.listNeedsClaude([{ name: 'A' }, { name: 'B' }, { name: 'C', where: 'Soho' }]), true);
});

test('zoomBy clamps globe zoom and ignores bad input', () => {
  assert.equal(L.zoomBy(1, 1.5), 1.5);
  assert.equal(L.zoomBy(1, 0.5), L.ZOOM.min);
  assert.equal(L.zoomBy(3.9, 2), L.ZOOM.max);
  assert.equal(L.zoomBy(NaN, 1.2), 1.2);
  assert.equal(L.zoomBy(2, Infinity), 2);
  assert.equal(L.zoomBy(2, -1), 2);
});

test('wheelFactor zooms in on scroll up and out on scroll down, bounded per event', () => {
  assert.ok(L.wheelFactor(-100) > 1);
  assert.ok(L.wheelFactor(100) < 1);
  assert.ok(L.wheelFactor(-100000) <= 1.25);
  assert.ok(L.wheelFactor(100000) >= 0.8);
  assert.equal(L.wheelFactor(0), 1);
  assert.equal(L.wheelFactor('x'), 1);
});

// ---- each traveller's own flights (added after the itinerary exists) ----
test('cleanTripFlight accepts a valid flight and tidies it', () => {
  const r = L.cleanTripFlight({ flight: 'ba 548', from: 'lhr', to: 'fco', depDate: '2027-03-12', depTime: '09:15', arrDate: '2027-03-12', arrTime: '12:40', x: 1 });
  assert.deepEqual(r, { ok: true, row: { flight_no: 'BA 548', from_code: 'LHR', to_code: 'FCO', dep_date: '2027-03-12', dep_time: '09:15', arr_date: '2027-03-12', arr_time: '12:40' } });
});
test('cleanTripFlight needs airports and a leaving date, and times are optional', () => {
  assert.deepEqual(L.cleanTripFlight({ from: 'LHR', to: 'FCO', depDate: '2027-03-12' }).row, { flight_no: null, from_code: 'LHR', to_code: 'FCO', dep_date: '2027-03-12', dep_time: null, arr_date: null, arr_time: null });
  assert.match(L.cleanTripFlight({ to: 'FCO', depDate: '2027-03-12' }).error, /leaving from/i);
  assert.match(L.cleanTripFlight({ from: 'LHR', depDate: '2027-03-12' }).error, /going to/i);
  assert.match(L.cleanTripFlight({ from: 'LHR', to: 'FCO' }).error, /date/i);
});
test('cleanTripFlight rejects bad input instead of storing it', () => {
  const base = { from: 'LHR', to: 'FCO', depDate: '2027-03-12' };
  assert.equal(L.cleanTripFlight({ ...base, from: '<b>' }).ok, false);
  assert.equal(L.cleanTripFlight({ ...base, to: 'LHR' }).ok, false, 'same airport both ends');
  assert.equal(L.cleanTripFlight({ ...base, depDate: '2027-02-30' }).ok, false);
  assert.equal(L.cleanTripFlight({ ...base, depTime: '25:00' }).ok, false);
  assert.equal(L.cleanTripFlight({ ...base, flight: '<script>' }).ok, false);
  assert.equal(L.cleanTripFlight({ ...base, arrDate: '2027-03-11' }).ok, false, 'landing before leaving');
  assert.equal(L.cleanTripFlight({ ...base, depTime: '10:00', arrDate: '2027-03-12', arrTime: '09:00' }).ok, false, 'same day, lands before leaving');
  assert.equal(L.cleanTripFlight(null).ok, false);
});
test('sortTripFlights orders by leaving date then time, undated times last that day', () => {
  const a = { dep_date: '2027-03-12', dep_time: null }, b = { dep_date: '2027-03-12', dep_time: '08:00' }, c = { dep_date: '2027-03-10', dep_time: '23:00' };
  assert.deepEqual(L.sortTripFlights([a, b, c]), [c, b, a]);
});
test('flightLine reads naturally', () => {
  assert.equal(L.flightLine({ flight_no: 'BA 548', from_code: 'LHR', to_code: 'FCO', dep_date: '2027-03-12', dep_time: '09:15' }), 'BA 548 · LHR to FCO · 12 Mar 2027, 09:15');
  assert.equal(L.flightLine({ from_code: 'LHR', to_code: 'FCO', dep_date: '2027-03-12' }), 'LHR to FCO · 12 Mar 2027');
});
test('flightsByPerson groups, and puts you first', () => {
  const rows = [{ user_id: 'b', dep_date: '2027-03-12' }, { user_id: 'a', dep_date: '2027-03-13' }, { user_id: 'a', dep_date: '2027-03-11' }];
  const g = L.flightsByPerson(rows, ['a', 'b', 'c'], 'b');
  assert.deepEqual(g.map(x => x.who), ['b', 'a', 'c']);
  assert.deepEqual(g[1].list.map(x => x.dep_date), ['2027-03-11', '2027-03-13']);
  assert.deepEqual(g[2].list, []);
});

test('flightProgress: how far through a flight, with each airport’s UTC offset', () => {
  const f = { dep_date: '2027-03-12', dep_time: '10:00', arr_date: '2027-03-12', arr_time: '14:00' }; // 4h on the clock
  const at = h => Date.UTC(2027, 2, 12, h, 0);
  assert.deepEqual(L.flightProgress(f, at(9), { from: 0, to: 0 }), { state: 'before' });
  assert.deepEqual(L.flightProgress(f, at(12), { from: 0, to: 0 }), { state: 'flying', pct: 50, minsLeft: 120 });
  assert.deepEqual(L.flightProgress(f, at(15), { from: 0, to: 0 }), { state: 'landed' });
  // 2h flight in real time: leaves UTC+0 at 10:00, lands UTC+2 at 14:00 (= 12:00 UTC)
  assert.deepEqual(L.flightProgress(f, at(11), { from: 0, to: 2 }), { state: 'flying', pct: 50, minsLeft: 60 });
});
test('flightProgress needs both times, and rolls an overnight landing to the next day', () => {
  assert.equal(L.flightProgress({ dep_date: '2027-03-12', dep_time: '10:00' }, 0, {}), null);
  assert.equal(L.flightProgress({ dep_date: '2027-03-12', arr_time: '10:00' }, 0, {}), null);
  const night = { dep_date: '2027-03-12', dep_time: '22:00', arr_date: null, arr_time: '06:00' };
  assert.equal(L.flightProgress(night, Date.UTC(2027, 2, 13, 2, 0), { from: 0, to: 0 }).pct, 50);
});
test('utcOffsetGuess estimates an airport’s time zone from its longitude, in half hours', () => {
  assert.equal(L.utcOffsetGuess(-0.45), 0); assert.equal(L.utcOffsetGuess(139.78), 9.5); assert.equal(L.utcOffsetGuess(undefined), 0);
});
test('flightsByPerson can map stored user ids to the keys used for people in the app', () => {
  const rows = [{ id: 1, user_id: 'uuid-1', dep_date: '2027-03-12' }];
  const g = L.flightsByPerson(rows, ['~me', 'bob'], '~me', id => id === 'uuid-1' ? '~me' : id);
  assert.equal(g[0].who, '~me'); assert.equal(g[0].list.length, 1); assert.equal(g[1].list.length, 0);
});

// ---- meals: lunch and dinner in every day, at sensible times ----
const food = (id, over) => ({ id, name: id, kind: 'food', lat: 1, lon: 1, ...over }), sight = id => ({ id, name: id, kind: 'sight', lat: 1, lon: 1 });

test('mealOf names lunch and dinner for a day’s food stops, by order and by opening hours', () => {
  assert.deepEqual(L.mealOf([sight('a'), food('f1'), sight('b'), food('f2')]), [null, 'lunch', null, 'dinner']);
  assert.deepEqual(L.mealOf([food('f1'), sight('a'), sight('b')]), ['lunch', null, null], 'a lone food stop early in the day is lunch');
  assert.deepEqual(L.mealOf([sight('a'), sight('b'), food('f1')]), [null, null, 'dinner'], 'a lone food stop at the end is dinner');
  const eveningOnly = food('e', { open: [[18 * 60, 23 * 60]] }), lunchOnly = food('l', { open: [[11 * 60, 15 * 60]] });
  assert.deepEqual(L.mealOf([eveningOnly, sight('a'), lunchOnly]), ['dinner', null, 'lunch'], 'opening hours beat order');
  assert.deepEqual(L.mealOf([]), []);
});

test('dayTimes holds lunch until midday and dinner until evening', () => {
  const r = L.dayTimes([0, 0, 0, 0], [{ dur: 60 }, { meal: 'lunch', dur: 60 }, { dur: 60 }, { meal: 'dinner', dur: 90 }], 9 * 60, 22 * 60);
  assert.equal(r.slots[0].start, 9 * 60);
  assert.equal(r.slots[1].start, 12 * 60, 'lunch not at 10:00');
  assert.equal(r.slots[3].start, 18 * 60 + 30, 'dinner not at 15:00');
  const late = L.dayTimes([0, 0], [{ dur: 240 }, { meal: 'lunch', dur: 60 }], 11 * 60, 22 * 60);
  assert.equal(late.slots[1].start, 15 * 60, 'a busy morning pushes lunch back rather than skipping it');
  const hours = L.dayTimes([0], [{ meal: 'dinner', open: [[19 * 60, 23 * 60]], dur: 60 }], 9 * 60, 22 * 60);
  assert.equal(hours.slots[0].start, 19 * 60, 'waits for the kitchen to open');
});

test('ensureMeals gives every busy day a lunch and a dinner, nearest unused food first', () => {
  const near = food('near', { lat: 1.001 }), far = food('far', { lat: 1.5 }), near2 = food('near2', { lat: 1.002 });
  const days = [[sight('a'), sight('b')], [], [sight('c')]];
  const r = L.ensureMeals(days, [far, near, near2, food('far2', { lat: 1.6 })]);
  assert.equal(r.days[1].length, 0, 'a free day stays free');
  [0, 2].forEach(i => assert.deepEqual(L.mealOf(r.days[i]).filter(Boolean), ['lunch', 'dinner']));
  assert.equal(r.days[0].at(-1).kind, 'food', 'dinner is last');
  const ids = r.days.flat().map(x => x.id); assert.equal(new Set(ids).size, ids.length, 'no place used twice');
  assert.equal(r.missing, 0);
});

test('ensureMeals keeps food people already chose and reports what it could not fill', () => {
  const days = [[sight('a'), food('mine'), sight('b')]];
  const r = L.ensureMeals(days, []);
  assert.deepEqual(r.days[0].map(x => x.id).sort(), ['a', 'b', 'mine']);
  assert.equal(r.missing, 1, 'dinner still missing');
  assert.equal(days[0].length, 3, 'input not changed');
  assert.deepEqual(L.ensureMeals([[sight('a')]], [food('x'), food('y')], { openOf: x => x.id === 'x' ? [[11 * 60, 15 * 60]] : [[18 * 60, 23 * 60]] }).days[0].map(x => x.id), ['a', 'x', 'y'], 'lunch place before dinner place by hours');
});

test('parseHours reads long split-service week rules and ignores holiday notes', () => {
  const w = L.parseHours('Mo off; Tu-Fr 11:30-14:30,17:30-22:30; Sa,Su 12:00-23:00; PH off; SH off');
  assert.deepEqual(w[1], []); assert.deepEqual(w[2], [[690, 870], [1050, 1350]]); assert.deepEqual(w[0], [[720, 1380]]);
  assert.ok(L.parseHours('Mo off; ' + 'Tu-Fr 11:30-14:30,17:30-22:30; '.repeat(7) + 'Sa 12:00-23:00'), 'up to 300 characters');
});

// Michelin Guide awards: only shown when two independent trusted sources agree.
test('cleanAward accepts a star or Bib Gourmand backed by two different trusted sources', () => {
  const a = L.cleanAward({ award: 'michelin-2', year: 2026, sources: ['https://guide.michelin.com/en/x', 'https://www.theinfatuation.com/y'] });
  assert.deepEqual(a, { award: 'michelin-2', year: 2026, verified: true });
  assert.deepEqual(L.cleanAward({ award: 'bib', sources: ['https://guide.michelin.com/a', 'https://eater.com/b'] }), { award: 'bib', year: null, verified: true });
});
test('cleanAward flags Michelin-only awards as unverified, and rejects no sources, untrusted or non-https sources, and unknown awards', () => {
  const m = 'https://guide.michelin.com/a';
  assert.deepEqual(L.cleanAward({ award: 'bib', sources: [m] }), { award: 'bib', year: null, verified: false });
  assert.equal(L.cleanAward({ award: 'bib', sources: [m, 'https://guide.michelin.com/b'] }).verified, false);
  assert.equal(L.cleanAward({ award: 'bib', sources: [] }), null);
  assert.equal(L.cleanAward({ award: 'bib', sources: ['https://evil.example/michelin'] }), null);
  assert.equal(L.cleanAward({ award: 'bib', sources: ['http://guide.michelin.com/a'] }), null);
  assert.equal(L.cleanAward({ award: 'bib', sources: [m, 'https://evil.example/michelin'] }).verified, false);
  assert.equal(L.cleanAward({ award: 'michelin-4', sources: [m, 'https://eater.com/b'] }), null);
  assert.equal(L.cleanAward(null), null);
});
test('awardView gives accessible text for stars and Bib Gourmand, and nothing for other values', () => {
  assert.deepEqual(L.awardView('michelin-1'), { short: '1 Michelin star', label: 'Michelin Guide: 1 star', stars: 1 });
  assert.equal(L.awardView('michelin-3').short, '3 Michelin stars');
  assert.equal(L.awardView('michelin-3').label, 'Michelin Guide: 3 stars');
  assert.deepEqual(L.awardView('bib'), { short: 'Bib Gourmand', label: 'Michelin Guide Bib Gourmand: good quality, good value', stars: 0 });
  assert.equal(L.awardView('nope'), null);
  assert.equal(L.awardView(undefined), null);
});
test('awardView only applies to food places', () => {
  assert.equal(L.awardFor({ kind: 'sight', award: 'bib' }), null);
  assert.equal(L.awardFor({ kind: 'food', award: 'bib' }).short, 'Bib Gourmand');
});

test('locationKnown: only unplaced traveller places ask to confirm the location', () => {
  assert.equal(L.locationKnown({ exact: true }), true);
  assert.equal(L.locationKnown({ source: ['Foursquare', 'https://x'] }), true);
  assert.equal(L.locationKnown({ src: 'added', where: '12 Rue Cler, Paris' }), true);
  assert.equal(L.locationKnown({ src: 'added', lat: 48.85, lon: 2.3, exact: false, where: '  ' }), false);
  assert.equal(L.locationKnown({ src: 'list' }), false);
  assert.equal(L.locationKnown(null), false);
});

test('more vibes: extra styles group places by how they feel', () => {
  ['Artsy', 'Cosy', 'Lively', 'Scenic', 'Quirky', 'Sporty'].forEach(n => {
    assert.equal(L.styleGroup(n), 'vibes', n);
    assert.ok(L.TASTES[n].re instanceof RegExp, n);
  });
  assert.ok(L.scorePlace({ name: 'Murals and gallery walk', kind: 'sight' }, { trip: ['Artsy'], people: [], diet: [] }) !== undefined);
});

test('awardMap keeps only valid award rows, keyed by place name key', () => {
  const m = L.awardMap([{ name_key: 'core', award: 'michelin-3', url: 'https://guide.michelin.com/en/x' }, { name_key: 'bad key!', award: 'bib' }, { name_key: 'x', award: 'michelin-9' }, null]);
  assert.deepEqual(Object.keys(m), ['core']);
  assert.deepEqual(m.core, { award: 'michelin-3', url: 'https://guide.michelin.com/en/x' });
  assert.deepEqual(L.awardMap(null), {});
  assert.equal(L.awardMap([{ name_key: 'a', award: 'bib', url: 'http://evil.example/' }]).a.url, undefined);
});

// ---- several workshops per activity ----
const WS = [{ name: 'Pasta making', url: 'https://x.example/pasta' }, { name: 'Pizza night', url: 'https://x.example/pizza' }, { name: 'Gelato lab' }];
const wsOpt = { id: 'o1', name: 'Cook School', kind: 'workshop', lat: 1, lon: 2, blurb: 'Classes', workshops: WS };

test('cleanWorkshops keeps names and https links only, drops dupes and markup, caps the list', () => {
  const out = L.cleanWorkshops([{ name: ' Pasta  making ', url: 'https://a.example/p' }, { name: 'pasta making' }, { name: '<b>x</b>' },
    { name: 'Bad link', url: 'javascript:alert(1)' }, { name: 'Http link', url: 'http://a.example' }, null, 'str', { name: '' }]);
  assert.deepEqual(out, [{ name: 'Pasta making', url: 'https://a.example/p' }, { name: 'Bad link' }, { name: 'Http link' }]);
  assert.equal(L.cleanWorkshops(Array.from({ length: 30 }, (_, i) => ({ name: 'W' + i }))).length, 12);
  assert.deepEqual(L.cleanWorkshops('nope'), []);
});

test('withWorkshops: each chosen workshop becomes its own card with its own link', () => {
  const days = L.withWorkshops([[wsOpt], []], [wsOpt], { o1: ['pastamaking', 'pizzanight'] });
  assert.equal(days[0].length, 2);
  assert.deepEqual(days[0].map(x => x.name), ['Pasta making', 'Pizza night']);
  assert.ok(days[0].every(x => x.base === 'o1' && x.lat === 1 && x.blurb === 'At Cook School'));
  assert.equal(days[0][0].book, 'https://x.example/pasta');
  assert.deepEqual(L.linkList(days[0][0], 'https://maps.example/m').map(l => l.t), ['map', 'book']);
  assert.equal(days[0][1].id, 'o1~pizzanight');
});

test('withWorkshops: nothing chosen leaves the place as one card, and unchosen cards go back to it', () => {
  assert.deepEqual(L.withWorkshops([[wsOpt]], [wsOpt], {}), [[wsOpt]]);
  const split = L.withWorkshops([[wsOpt]], [wsOpt], { o1: ['pastamaking'] });
  assert.deepEqual(L.withWorkshops(split, [wsOpt], {}), [[wsOpt]]);
});

test('withWorkshops: re-running keeps a card the user moved, drops unchosen ones, adds new ones beside the place', () => {
  let days = L.withWorkshops([[wsOpt], []], [wsOpt], { o1: ['pastamaking', 'pizzanight'] });
  days = [[days[0][0]], [days[0][1]]]; // user moved Pizza night to day 2
  const next = L.withWorkshops(days, [wsOpt], { o1: ['pizzanight', 'gelatolab'] });
  assert.deepEqual(next.map(d => d.map(x => x.name)), [['Gelato lab'], ['Pizza night']]);
});

test('withWorkshops: a card the user removed does not come back', () => {
  const days = L.withWorkshops([[wsOpt]], [wsOpt], { o1: ['pastamaking', 'pizzanight'] }, ['o1~pizzanight']);
  assert.deepEqual(days[0].map(x => x.name), ['Pasta making']);
});

test('withWorkshops leaves places without workshops alone', () => {
  const plain = { id: 'p', name: 'Park', lat: 0, lon: 0 };
  assert.deepEqual(L.withWorkshops([[plain]], [plain], { p: ['x'] }), [[plain]]);
});

test('addMissing does not re-add a place that is in the plan as workshop cards', () => {
  const days = L.withWorkshops([[wsOpt]], [wsOpt], { o1: ['pastamaking'] });
  assert.equal(L.addMissing(days, [wsOpt], []).added.length, 0);
});

test('packDays keeps the workshop card link back to its place', () => {
  const days = L.withWorkshops([[wsOpt]], [wsOpt], { o1: ['pastamaking'] });
  assert.equal(L.packDays(days)[0][0].base, 'o1');
});

test('cleanPlace keeps a tidy workshop list and leaves it out when there is none', () => {
  const c = { lat: 1, lon: 2 };
  assert.deepEqual(L.cleanPlace({ name: 'Cook School', lat: 1, lon: 2, workshops: [{ name: 'Pasta', url: 'https://a.example' }, { name: '<i>' }] }, c).workshops, [{ name: 'Pasta', url: 'https://a.example' }]);
  assert.equal('workshops' in L.cleanPlace({ name: 'Cook School', lat: 1, lon: 2 }, c), false);
});

test('chosenWorkshops: a workshop joins the plan when half the group voted for it; a solo traveller needs one vote', () => {
  const v = { 'o1~pastamaking': ['a', 'b'], 'o1~pizzanight': ['a'], 'o1~gelatolab': ['c', 'd', 'a'] };
  assert.deepEqual(L.chosenWorkshops([wsOpt], v, 4), { o1: ['pastamaking', 'gelatolab'] });
  assert.deepEqual(L.chosenWorkshops([wsOpt], { 'o1~pizzanight': ['me'] }, 1), { o1: ['pizzanight'] });
  assert.deepEqual(L.chosenWorkshops([wsOpt], { 'o1~pizzanight': [] }, 1), {});
  assert.deepEqual(L.chosenWorkshops([{ id: 'p', name: 'Park' }], { 'p~x': ['a'] }, 1), {});
});
test('workshopVoteId keeps vote ids within the database limit', () => {
  assert.equal(L.workshopVoteId('rome-3123', WS[0]), 'rome-3123~pastamaking');
  assert.ok(L.workshopVoteId('x'.repeat(30), { name: 'y'.repeat(80) }).length <= 60);
});

// ---- Rest stops: "Back to accommodation" / "Stay in accommodation" ----
test('restStop: builds a stop at the stay with a safe unique id', () => {
  const base = { lat: 35.68, lon: 139.76, name: 'Hotel Sakura' };
  const a = L.restStop('back', base, ['rest-back-1']);
  assert.equal(a.id, 'rest-back-2'); assert.equal(a.kind, 'rest'); assert.equal(a.rest, true);
  assert.equal(a.lat, 35.68); assert.equal(a.lon, 139.76); assert.equal(a.name, 'Back to accommodation');
  assert.equal(L.restStop('stay', base, []).name, 'Stay in accommodation');
  assert.equal(L.restStop('free', base, []).name, 'Free time');
  assert.equal(L.restStop('family', base, []).name, 'Visiting family');
  assert.equal(L.restStop('free', base, []).id, 'rest-free-1');
  assert.equal(L.restStop('bogus', base, []), null);
  assert.equal(L.restStop('__proto__', base, []), null);
  assert.equal(L.restStop('back', null, []), null);
  assert.equal(L.restStop('back', { lat: NaN, lon: 1 }, []), null);
});
test('isRest / reviewable: only rest stops are excluded from reviews and photos', () => {
  const r = L.restStop('stay', { lat: 1, lon: 2 }, []);
  assert.equal(L.isRest(r), true); assert.equal(L.reviewable(r), false);
  assert.equal(L.isRest({ id: 'tokyo-1', kind: 'food' }), false); assert.equal(L.reviewable({ id: 'tokyo-1', kind: 'food' }), true);
  assert.equal(L.isRest(null), false); assert.equal(L.reviewable(null), false);
});
test('rest stops cost nothing and never count for points', () => {
  const r = L.restStop('back', { lat: 1, lon: 2 }, []);
  assert.equal(L.itemCost(r, 'mid'), 0);
  const days = [[r, { id: 'tokyo-1', name: 'Senso-ji', kind: 'sight' }]];
  const s = L.confirmedStats(days, [{ day: 0, went: [r.id, 'tokyo-1'], extra: [] }]);
  assert.equal(s.items.length, 1); assert.equal(s.acts, 1);
});
test('rest stops survive saving', () => {
  const r = L.restStop('back', { lat: 1, lon: 2 }, []);
  const [[o]] = L.packDays([[{ ...r, photos: [{ path: 'x/private/a.jpg' }], evil: 1 }]]);
  assert.equal(o.rest, true); assert.equal(o.kind, 'rest'); assert.equal(o.evil, undefined);
});
test('placeRows never shares a rest stop to the places database', () => {
  const r = { ...L.restStop('back', { lat: 1, lon: 2 }, []), src: 'rec' };
  assert.deepEqual(L.placeRows([r], () => 'tokyo'), []);
});

test('endToDur: an end time sets the length of stay, and must come after the start', () => {
  assert.equal(L.endToDur(540, 720), 180);
  assert.equal(L.endToDur(540, 547), 15); // rounds to 15 minutes, at least 15
  assert.equal(L.endToDur(540, 560), 15);
  assert.equal(L.endToDur(540, 570), 30);
  assert.equal(L.endToDur(540, 540), null);
  assert.equal(L.endToDur(540, 500), null);
  assert.equal(L.endToDur(null, 500), null);
  assert.equal(L.endToDur(0, 1300), 720); // capped at 12 hours
});

// ---- Re-planning around rest days ----
const WIN = [570, 1260]; // 9:30-21:00 = 690 min
const R = (type, id) => ({ ...L.restStop(type, { lat: 1, lon: 2 }, []), id });
const A = (id, lat = 1, lon = 2) => ({ id, name: id, kind: 'sight', lat, lon });

test('restShare: the share of the day’s hours taken by rest stops (2 hrs each unless timed)', () => {
  assert.equal(L.restShare([], WIN, {}), 0);
  assert.equal(L.restShare([A('a')], WIN, {}), 0);
  assert.equal(Math.round(L.restShare([R('back', 'r1')], WIN, {}) * 1000), Math.round(120 / 690 * 1000));
  assert.equal(L.restShare([R('stay', 'r1')], WIN, { r1: { dur: 690 } }), 1);
  assert.equal(L.restShare([R('stay', 'r1')], WIN, { r1: { dur: 5000 } }), 1); // never above 1
  assert.equal(L.restShare([R('free', 'r1'), R('family', 'r2')], WIN, { r1: { dur: 300 }, r2: { dur: 300 } }) > 0.8, true);
});
test('lockedDays: more than 90% rest is locked; exactly 90% or less is not', () => {
  const days = [[R('stay', 'r1')], [R('stay', 'r2')], [A('a')], []];
  const times = { d: {}, i: { r1: { dur: 630 }, r2: { dur: 600 } } }; // 91.3% and 87%
  assert.deepEqual(L.lockedDays(days, times, WIN), [true, false, false, false]);
  const t2 = { d: { 0: [540, 1140] }, i: { r1: { dur: 540 } } }; // a shorter day window: 600 min, 90% exactly
  assert.deepEqual(L.lockedDays([[R('stay', 'r1')]], t2, WIN), [false]);
  assert.deepEqual(L.lockedDays([[R('stay', 'r1')]], null, WIN), [false]);
});
test('replanSplit: locked days keep their stops, rest stops stay put, caps shrink with rest time', () => {
  const r1 = R('stay', 'r1'), r2 = R('back', 'r2'), a = A('a'), b = A('b'), c = A('c');
  const days = [[r1, a], [r2, b], [c]];
  const times = { d: {}, i: { r1: { dur: 690 } } };
  const p = L.replanSplit(days, times, WIN, [1, 1, 1]);
  assert.deepEqual(p.locked, [true, false, false]);
  assert.deepEqual(p.pool.map(x => x.id).sort(), ['b', 'c']); // a sits on a locked day, so it stays there
  assert.deepEqual(p.rest.map(d => d.map(e => e.item.id)), [[], ['r2'], []]); // locked days put nothing back
  assert.equal(p.caps[0], 0); assert.equal(p.caps[2], 1);
  assert.equal(p.caps[1] < 1 && p.caps[1] > 0.8, true);
  const out = L.joinRest([[], [b], [c]], p, days);
  assert.deepEqual(out.map(d => d.map(x => x.id)), [['r1', 'a'], ['r2', 'b'], ['c']]); // r2 was first on its day, so it stays first
});
test('a back-to-accommodation stop follows its activity when a re-plan moves it', () => {
  const r = R('back', 'r1'), a = A('a'), b = A('b'), c = A('c');
  const days = [[a, r, b], [c]];
  const p = L.replanSplit(days, { d: {}, i: {} }, WIN, [1, 1]);
  assert.deepEqual(L.joinRest([[b, c], [a]], p, days).map(d => d.map(x => x.id)), [['b', 'c'], ['a', 'r1']]);
  assert.deepEqual(L.joinRest([[a, b], [c]], p, days).map(d => d.map(x => x.id)), [['a', 'r1', 'b'], ['c']]);
  // two in a row stay in order
  const r2 = R('free', 'r2'), d2 = [[a, r, r2, b]], p2 = L.replanSplit(d2, null, WIN, [1]);
  assert.deepEqual(L.joinRest([[b, a]], p2, d2)[0].map(x => x.id), ['b', 'a', 'r1', 'r2']);
  // the activity was deleted before the re-plan: the rest stop stays on its own day, at the end
  assert.deepEqual(L.joinRest([[b], [c]], p, days).map(d => d.map(x => x.id)), [['b', 'r1'], ['c']]);
  // a deleted rest stop is simply not in the days, so it doesn't come back
  const gone = [[a, b], [c]], pg = L.replanSplit(gone, null, WIN, [1, 1]);
  assert.deepEqual(L.joinRest([[b], [a, c]], pg, gone).flat().map(x => x.id), ['b', 'a', 'c']);
});
test('buildStops with a zero cap plans nothing on that day', () => {
  const stops = [{ id: 'tokyo', nights: 2 }];
  const picks = ['x1', 'x2', 'x3', 'x4'].map((id, i) => ({ id: 'tokyo-' + (i + 1), name: id, kind: 'sight', lat: 35 + i / 100, lon: 139 }));
  const days = L.buildStops(picks, stops, [0, 1, 1]);
  assert.equal(days[0].length, 0); assert.equal(days.flat().length, 4);
});
test('routeKeepRest: the others are routed, and each rest stop stays right after the stop it followed', () => {
  const base = { lat: 0, lon: 0 }, far = A('far', 0, 1), near = A('near', 0, 0.1), r = R('free', 'r1');
  const out = L.routeKeepRest(base, [far, r, near]);
  assert.deepEqual(out.map(x => x.id), ['near', 'far', 'r1']);
  assert.deepEqual(L.routeKeepRest(base, [r, far, near]).map(x => x.id), ['r1', 'near', 'far']);
  assert.deepEqual(L.routeKeepRest(null, [far, r]).map(x => x.id), ['far', 'r1']);
});
test('ensureMeals skips days it is told to leave alone', () => {
  const food = [{ id: 'f1', name: 'f1', kind: 'food', lat: 1, lon: 2 }, { id: 'f2', name: 'f2', kind: 'food', lat: 1, lon: 2 }];
  const days = [[R('stay', 'r1')], [A('a')]];
  const out = L.ensureMeals(days, food, { skip: [true, false] }).days;
  assert.deepEqual(out[0].map(x => x.id), ['r1']); assert.equal(out[1].length > 1, true);
});

test('refineOrder: Claude’s order only reshuffles unlocked days; rest stops and locked days come back untouched', () => {
  const r1 = R('stay', 'r1'), r2 = R('back', 'r2'), a = A('a'), b = A('b'), c = A('c');
  const days = [[r1, a], [b, r2, c]];
  const locked = [true, false];
  assert.deepEqual(L.refineOrder(days, [[], ['c', 'b']], locked), [['r1', 'a'], ['c', 'b', 'r2']]); // r2 followed b
  assert.deepEqual(L.refineOrder(days, [[], ['b', 'c']], locked), [['r1', 'a'], ['b', 'r2', 'c']]);
  assert.throws(() => L.refineOrder(days, [['b'], ['c']], locked), /locked/i); // tried to put a stop on a locked day
  assert.throws(() => L.refineOrder(days, [[], ['c']], locked)); // dropped a stop
  assert.throws(() => L.refineOrder(days, [[], ['c', 'b', 'zzz']], locked)); // invented a stop
  assert.throws(() => L.refineOrder(days, [[]], locked)); // wrong number of days
  assert.throws(() => L.refineOrder(days, [[], ['r2', 'c', 'b']], locked)); // rest stops aren't Claude's to move
  assert.deepEqual(L.refineOrder([[a, b]], [['b', 'a']], [false]), [['b', 'a']]);
});

test('ratingView: a place shows its average from all travellers and how many rated', () => {
  assert.equal(L.ratingView(null), null);
  assert.equal(L.ratingView({ rating: 0, n: 0 }), null);
  assert.equal(L.ratingView({ rating: 4.26, n: 1 }).text, '4.3');
  assert.equal(L.ratingView({ rating: 4, n: 1 }).label, 'Rated 4.0 out of 5 by 1 traveller');
  const v = L.ratingView({ rating: 4.5, n: 12 });
  assert.equal(v.n, 12); assert.equal(v.label, 'Rated 4.5 out of 5 by 12 travellers');
  assert.equal(L.ratingView({ rating: 9, n: 3 }), null); // not believable
  assert.equal(L.ratingView({ rating: 3, n: -2 }), null);
});
test('cleanPlaceInfo keeps the average and count the database computed from every traveller’s rating', () => {
  const info = L.cleanPlaceInfo([{ name_key: 'ramenya', rating: 4.4, ratings: 7, photos: [] }]);
  assert.equal(info.ramenya.rating, 4.4); assert.equal(info.ramenya.n, 7);
});
test('ensureMeals with no pool adds no places', () => {
  const days = [[A('a'), A('b')]];
  assert.deepEqual(L.ensureMeals(days, [], {}).days[0].map(x => x.id), ['a', 'b']);
});

test('rebuilding from the top picks keeps rest days and rest stops, and adds nothing but the picks', () => {
  const stops = [{ id: 'tokyo', nights: 2 }]; // 3 days
  const pick = (n, lat) => ({ id: 'tokyo-' + n, name: 'p' + n, kind: 'sight', lat, lon: 139 });
  const picks = [pick(1, 35.0), pick(2, 35.01), pick(3, 35.02), pick(4, 35.03)];
  const fam = R('family', 'rf'), back = R('back', 'rb');
  const old = [[fam], [picks[0], back, A('stale-not-a-pick')], [picks[1]]];
  const times = { d: {}, i: { rf: { dur: 690 } } }; // day 1 is 100% family time: locked
  const p = L.replanSplit(old, times, WIN, L.dayCaps(3, null));
  const planned = L.buildStops(picks, stops, p.caps);
  const out = L.joinRest(planned, p, old);
  const ids = out.map(d => d.map(x => x.id));
  assert.deepEqual(ids[0], ['rf']); // locked day: untouched, no activities
  const all = out.flat().map(x => x.id);
  assert.equal(all.includes('stale-not-a-pick'), false); // only the picks (plus the rest stops) come back
  assert.deepEqual(all.filter(id => id.startsWith('tokyo-')).sort(), picks.map(x => x.id).sort());
  assert.equal(all.includes('rb'), true); // back-to-accommodation survives
  const d = ids.findIndex(day => day.includes('rb')); assert.equal(ids[d][ids[d].indexOf('rb') - 1], 'tokyo-1'); // still after the stop it followed
});

// ---- Moving stops off days that run over their time limit ----
const S = (id, lat = 35, lon = 139) => ({ id, name: id, kind: 'sight', lat, lon });
const RB = (type, id) => ({ ...L.restStop(type, { lat: 35, lon: 139 }, []), id });
const many = (p, n) => Array.from({ length: n }, (_, i) => S(p + (i + 1)));
const ids = days => days.map(d => d.map(x => x.id));
const base0 = { lat: 35, lon: 139 }, opts = (o = {}) => ({ bases: [base0, base0, base0], wins: [WIN, WIN, WIN], mode: 'walk', timesI: {}, plan: ['t', 't', 't'], ...o });

test('dayEnd: estimated finish time of a day (90 min per stop, 2 hrs per rest stop, travel from the stay)', () => {
  assert.equal(L.dayEnd(many('a', 2), base0, WIN, 'walk', {}), 570 + 180);
  assert.equal(L.dayEnd([RB('back', 'r1')], base0, WIN, 'walk', {}), 570 + 120);
  assert.equal(L.dayEnd(many('a', 1), base0, WIN, 'walk', { a1: { dur: 30 } }), 570 + 30);
  assert.equal(L.dayEnd(many('a', 1), base0, WIN, 'walk', { a1: { at: 700 } }), 700 + 90); // a set start time is kept
  assert.equal(L.dayEnd([], base0, WIN, 'walk', {}), 570); // nothing planned
  assert.equal(L.dayEnd([S('far', 36, 139)], base0, WIN, 'walk', {}) > 570 + 90, true); // travel counts
});
test('shedOverrun: a day 45+ minutes over its limit gives stops to other days; 44 minutes over is left alone', () => {
  const day = () => many('d', 8); // 8 x 90 = 720 min: ends at 1290
  const win = end => [WIN[0], end], w3 = end => [win(end), WIN, WIN];
  assert.equal(L.shedOverrun([day(), [], []], opts({ wins: w3(1246) })).moved, 0); // 44 minutes over
  const r = L.shedOverrun([day(), [], []], opts({ wins: w3(1245) })); // exactly 45 over
  assert.equal(r.moved >= 1, true);
  assert.equal(L.dayEnd(r.days[0], base0, win(1245), 'walk', {}) - 1245 < 45, true);
  assert.equal(r.days.flat().length, 8); // nothing lost or duplicated
  assert.deepEqual(r.days.flat().map(x => x.id).sort(), day().map(x => x.id).sort());
});
test('shedOverrun: moves the last stops, spreads them out, and keeps every other day under the limit', () => {
  const r = L.shedOverrun([many('a', 10), [], many('c', 2)], opts());
  assert.equal(r.days.every((d, i) => L.dayEnd(d, base0, WIN, 'walk', {}) - WIN[1] < 45), true);
  assert.deepEqual(ids(r.days)[0].slice(0, 5), ['a1', 'a2', 'a3', 'a4', 'a5']); // the early stops stay
});
test('shedOverrun: only moves to days in the same city', () => {
  const r = L.shedOverrun([many('a', 10), [], []], opts({ plan: ['x', 'y', 'y'] }));
  assert.equal(r.moved, 0); assert.equal(r.days[0].length, 10);
});
test('shedOverrun: locked and frozen days are never touched, as source or destination', () => {
  const locked = [false, true, false], r = L.shedOverrun([many('a', 10), [RB('stay', 'r1')], []], opts({ locked, timesI: { r1: { dur: 690 } } }));
  assert.deepEqual(ids(r.days)[1], ['r1']);
  assert.equal(r.days[2].length > 0, true); // went to the open day instead
  const f = L.shedOverrun([many('a', 10), [], []], opts({ frozen: [true, false, false] }));
  assert.equal(f.moved, 0); // a past day is left as it was
  const f2 = L.shedOverrun([many('a', 10), [], []], opts({ frozen: [false, true, true] }));
  assert.equal(f2.moved, 0); // nowhere allowed to go
});
test('shedOverrun: a rest stop goes with the stop it followed', () => {
  const day = [...many('a', 9), RB('back', 'rb')];
  day.splice(9, 0); // rb is after a9
  const r = L.shedOverrun([day, [], []], opts());
  const d = r.days.findIndex(x => x.some(y => y.id === 'rb')), i = r.days[d].findIndex(y => y.id === 'rb');
  assert.equal(r.days[d][i - 1].id, 'a9'); // still directly after a9
  assert.equal(r.days.flat().filter(x => x.id === 'rb').length, 1);
});
test('shedOverrun: never moves rest stops on their own, or stops with a time you set', () => {
  const rests = [RB('free', 'r1'), RB('free', 'r2'), RB('free', 'r3'), RB('free', 'r4'), RB('free', 'r5'), RB('free', 'r6')]; // 12 hrs of rest
  const r = L.shedOverrun([rests, [], []], opts({ timesI: { r1: { dur: 690 } } }));
  assert.equal(r.moved, 0);
  const set = many('s', 10), ti = {}; set.forEach(x => { ti[x.id] = { at: 600 }; });
  assert.equal(L.shedOverrun([set, [], []], opts({ timesI: ti })).moved, 0);
});
test('shedOverrun: respects canGo (e.g. closed days) and stops when nowhere fits, without looping', () => {
  const r = L.shedOverrun([many('a', 10), [], []], opts({ canGo: () => false }));
  assert.equal(r.moved, 0);
  const full = L.shedOverrun([many('a', 10), many('b', 10), many('c', 10)], opts());
  assert.equal(full.days.flat().length, 30); // everything is overfull: nothing lost
});

test('locationKnown and realCoords: places from our database or other travellers never say "To confirm"', () => {
  assert.equal(L.locationKnown({ src: 'db', lat: 1, lon: 2 }), true);
  assert.equal(L.locationKnown({ src: 'community', lat: 1, lon: 2 }), true);
  assert.equal(L.locationKnown({ src: 'list', lat: 1, lon: 2 }), false, 'a pasted list item with a guessed spot still needs confirming');
  assert.equal(L.locationKnown({ src: 'community', name: 'x' }), false, 'no coordinates');
  assert.equal(L.locationKnown({ src: 'list', where: 'Shibuya' }), true);
  assert.equal(L.realCoords({ src: 'community', lat: 1, lon: 2 }), true, 'so their hours are looked up');
  assert.equal(L.realCoords({ src: 'list', where: 'Shibuya', lat: 1, lon: 2 }), false, 'a typed area is not a map spot');
  assert.equal(L.realCoords({ exact: true, lat: 1, lon: 2 }), true);
});

test('cleanTimes keeps valid locked days only (sorted, unique, in range)', () => {
  assert.deepEqual(L.cleanTimes({ k: [2, 0, 2, 9, -1, 'x', 1.5] }, 3).k, [0, 2]);
  assert.equal('k' in L.cleanTimes({ d: {}, i: {} }, 3), false);
  assert.equal('k' in L.cleanTimes({ k: [7] }, 3), false);
});
test('toggleLock adds and removes a day lock', () => {
  const t = { d: {}, i: {} };
  assert.deepEqual(L.toggleLock(t, 1).k, [1]);
  assert.deepEqual(L.toggleLock(L.toggleLock(t, 1), 0).k, [0, 1]);
  assert.equal('k' in L.toggleLock(L.toggleLock(t, 1), 1), false);
  assert.equal('k' in t, false); // input untouched
});
test('lockedDays: a day the user locked is locked even with real stops; replanSplit then leaves it as it was', () => {
  const a = A('a'), b = A('b'), c = A('c'), days = [[a, b], [c], []];
  const times = { d: {}, i: {}, k: [0] };
  assert.deepEqual(L.lockedDays(days, times, WIN), [true, false, false]);
  const p = L.replanSplit(days, times, WIN, [1, 1, 1]);
  assert.deepEqual(p.pool.map(x => x.id), ['c']);
  assert.equal(p.caps[0], 0);
  assert.deepEqual(L.joinRest([[], [c], []], p, days)[0].map(x => x.id), ['a', 'b']);
});
test('keptOnLocked: ids on locked days, so picks already there are not planned again', () => {
  const days = [[A('a'), A('b')], [A('c')]];
  assert.deepEqual([...L.keptOnLocked(days, [true, false])], ['a', 'b']);
  assert.deepEqual([...L.keptOnLocked(days, [false, false])], []);
});

test('addedOnly: members may add stops but never remove any', () => {
  const a = A('a'), b = A('b'), c = A('c');
  assert.deepEqual(L.addedOnly([[a], [b]], [[a], [b, c]]).map(x => [x.id, x.day]), [['c', 1]]);
  assert.deepEqual(L.addedOnly([[a], [b]], [[b], [a]]), []); // only moved
  assert.equal(L.addedOnly([[a], [b]], [[a], []]), null); // removed b
  assert.equal(L.addedOnly([[a], [b]], [[a, c]]), null); // day count changed
  assert.equal(L.addedOnly([[a]], [[a, a]]), null); // duplicate id
});
test('editNote: short readable summary of a change, trimmed and safe', () => {
  assert.equal(L.editNote('added', 'Senso-ji', 2), 'added Senso-ji to day 2');
  assert.equal(L.editNote('timed', 'Senso-ji'), 'changed the time of Senso-ji');
  assert.equal(L.editNote('hours', null, 3), 'changed the hours of day 3');
  assert.equal(L.editNote('moved'), 'moved stops between days');
  assert.equal(L.editNote('added', 'x'.repeat(500), 1).length <= 200, true);
  assert.equal(L.editNote('added', '<b>Hi</b>', 1).includes('<'), false);
});
test('toggleItem sets and clears a lock or optional flag, keeping timings; input untouched', () => {
  const t = { d: {}, i: { a: { at: 600, dur: 60 } } };
  const l = L.toggleItem(t, 'a', 'lock'), o = L.toggleItem(l, 'a', 'opt');
  assert.deepEqual(l.i.a, { at: 600, dur: 60, lock: true });
  assert.deepEqual(o.i.a, { at: 600, dur: 60, lock: true, opt: true });
  assert.deepEqual(L.toggleItem(L.toggleItem(o, 'a', 'lock'), 'a', 'opt').i.a, { at: 600, dur: 60 });
  assert.deepEqual(L.toggleItem(L.toggleItem({ d: {}, i: {} }, 'b', 'opt'), 'b', 'opt').i, {});
  assert.equal(t.i.a.lock, undefined);
  assert.throws(() => L.toggleItem(t, 'a', 'x'));
});
test('cleanTimes keeps lock and opt flags only when true', () => {
  const c = L.cleanTimes({ d: {}, i: { a: { lock: true, opt: 'yes' }, b: { opt: true, dur: 30 }, c: { lock: false } } }, 1);
  assert.deepEqual(c.i, { a: { lock: true }, b: { opt: true, dur: 30 } });
});
test('timesAfterMove keeps flags and day locks', () => {
  const t = L.timesAfterMove({ d: {}, i: { a: { at: 600, lock: true } }, k: [1] }, 'a', 0, 1);
  assert.deepEqual(t.i.a, { lock: true }); assert.deepEqual(t.k, [1]);
});
test('a locked activity stays on its day and place through a re-plan; others still move', () => {
  const a = A('a'), b = A('b'), c = A('c'), days = [[a, b], [c]], times = { d: {}, i: { b: { lock: true } } };
  const s = L.replanSplit(days, times, WIN);
  assert.deepEqual(s.pool.map(x => x.id), ['a', 'c']);
  assert.deepEqual([...s.pinned], ['b']);
  const out = L.joinRest([[c], [a]], s, days);
  assert.deepEqual(out.map(d => d.map(x => x.id)), [['c', 'b'], ['a']]);
});
test('refineOrder leaves locked activities where they were', () => {
  const a = A('a'), b = A('b'), c = A('c'), days = [[a, b], [c]];
  assert.deepEqual(L.refineOrder(days, [['c'], ['a']], [false, false], new Set(['b'])), [['c', 'b'], ['a']]);
});

test('locked days survive re-routing, workshops and new group picks untouched', () => {
  const days = [[{ id: 'a' }, { id: 'b' }], [{ id: 'c' }]], locked = [true, false];
  const after = L.restoreLocked(days, [[{ id: 'b' }, { id: 'a' }, { id: 'w' }], [{ id: 'c' }]], locked);
  assert.deepEqual(after.map(d => d.map(x => x.id)), [['a', 'b'], ['c']]);
  const out = L.addMissing(days, [{ id: 'x' }, { id: 'y' }], [], locked);
  assert.deepEqual(out.days[0].map(x => x.id), ['a', 'b'], 'nothing added to a locked day');
  assert.deepEqual(out.days[1].map(x => x.id), ['c', 'x', 'y']);
  assert.equal(L.addMissing(days, [{ id: 'x' }], [], [true, true]).added.length, 0, 'every day locked, nothing added');
});
