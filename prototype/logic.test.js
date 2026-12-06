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
