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

test('tierFor names ranks by level', () => {
  assert.equal(L.tierFor(1).name, 'Day tripper');
  assert.equal(L.tierFor(3).name, 'Explorer');
  assert.equal(L.tierFor(12).name, 'Legend');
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
});

test('tripPhase says if a trip is upcoming, happening now or past', () => {
  const d = s => new Date(s + 'T00:00:00');
  assert.equal(L.tripPhase('2026-12-10', 3, d('2026-12-06')), 'upcoming');
  assert.equal(L.tripPhase('2026-12-04', 3, d('2026-12-06')), 'ongoing');
  assert.equal(L.tripPhase('2026-12-04', 2, d('2026-12-06')), 'ongoing');
  assert.equal(L.tripPhase('2026-12-01', 2, d('2026-12-06')), 'past');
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
  assert.deepEqual(out[1][5], ['Your link', 'https://my.blog/x'], 'your own link always shows for you');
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
