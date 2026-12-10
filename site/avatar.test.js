// Traveller avatar, coins and shop: the level scenes, the shop catalogue and the rules for wearing items.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const A = require('./avatar.js');

const sql = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261209010000_coins_and_shop.sql'), 'utf8');

test('every level has a trip to a different place, shown by its building', () => {
  const s = Array.from({ length: 20 }, (_, i) => A.sceneFor(i + 1));
  assert.equal(new Set(s.map(x => x.place)).size, 20);
  s.forEach(x => { assert.ok(x.land, `${x.place} needs a building`); assert.equal(x.ride, undefined, `${x.place}: no vehicle`); assert.equal(x.sky, undefined, `${x.place}: no coloured sky`); });
});

test('levels past the last trip keep the last trip; bad levels start at the first', () => {
  assert.equal(A.sceneFor(25).place, A.sceneFor(20).place);
  assert.equal(A.sceneFor(0).place, A.sceneFor(1).place);
  assert.equal(A.sceneFor(NaN).place, A.sceneFor(1).place);
});

test('the shop sells every kind of item asked for, from 10 coins up, in every rarity', () => {
  const cats = new Set(A.ITEMS.map(i => i.cat));
  ['accessories', 'clothes', 'pets', 'tools', 'weapons', 'poses'].forEach(c => assert.ok(cats.has(c), c));
  A.ITEMS.forEach(i => { assert.ok(i.price >= 10, i.id); assert.ok(A.RARITIES.includes(i.rarity), i.id); assert.ok(A.SLOTS.includes(i.slot), i.id); });
  assert.equal(Math.min(...A.ITEMS.map(i => i.price)), 10);
  assert.deepEqual([...new Set(A.ITEMS.map(i => i.rarity))].sort(), [...A.RARITIES].sort());
  assert.equal(new Set(A.ITEMS.map(i => i.id)).size, A.ITEMS.length);
});

test('rarer items cost more within a category', () => {
  const rank = r => A.RARITIES.indexOf(r);
  A.ITEMS.forEach(a => A.ITEMS.forEach(b => { if (a.cat === b.cat && rank(a.rarity) < rank(b.rarity)) assert.ok(a.price < b.price, `${a.id} vs ${b.id}`); }));
});

test('the database sells the same items at the same prices as the page shows', () => {
  const rows = [...sql.matchAll(/\('([a-z_]+)', '([a-z]+)', (\d+), '([a-z]+)'\)/g)].map(m => ({ id: m[1], slot: m[2], price: +m[3], rarity: m[4] }));
  assert.equal(rows.length, A.ITEMS.length);
  A.ITEMS.forEach(i => assert.deepEqual(rows.find(r => r.id === i.id), { id: i.id, slot: i.slot, price: i.price, rarity: i.rarity }, i.id));
});

test('coins the page promises match what the database awards', () => {
  Object.entries(A.COIN_RULES).forEach(([k, r]) => assert.match(sql, new RegExp(`'${k}', ${r.coins}\\b`), k));
  assert.match(sql, new RegExp(`daily_cap constant int := ${A.DAILY_CAP}\\b`));
});

test('cleanLook keeps only items you own, each in its own slot', () => {
  const owned = ['sunnies', 'bucket', 'beret', 'map', 'pug'];
  assert.deepEqual(A.cleanLook({ face: 'sunnies', head: 'beret', hand: 'map', pet: 'pug' }, owned), { face: 'sunnies', head: 'beret', hand: 'map', pet: 'pug' });
  assert.deepEqual(A.cleanLook({ head: 'crown', face: 'map', pet: 'pug', x: 'pug' }, owned), { pet: 'pug' }, 'unowned, wrong slot and unknown slot dropped');
  assert.deepEqual(A.cleanLook(null, owned), {});
  assert.deepEqual(A.cleanLook('nope', owned), {});
  assert.deepEqual(A.cleanLook({ head: 'beret' }), {}, 'nothing owned');
});

test('wear puts an item on, swaps out what was in that slot, and takes it off again', () => {
  let l = A.wear({}, 'bucket'); assert.deepEqual(l, { head: 'bucket' });
  l = A.wear(l, 'beret'); assert.deepEqual(l, { head: 'beret' });
  l = A.wear(l, 'map'); assert.deepEqual(l, { head: 'beret', hand: 'map' });
  l = A.wear(l, 'beret'); assert.deepEqual(l, { hand: 'map' });
  assert.deepEqual(A.wear({ hand: 'map' }, 'nothing'), { hand: 'map' });
});

test('shopView: owned, worn, affordable or short, with the cheapest first in each group', () => {
  const v = A.shopView({ coins: 30, owned: ['sunnies'], look: { face: 'sunnies' } });
  const by = id => v.find(x => x.id === id);
  assert.equal(by('sunnies').state, 'worn');
  assert.equal(by('bucket').state, 'buy');
  assert.equal(by('crown').state, 'short'); assert.equal(by('crown').need, by('crown').price - 30);
  assert.equal(A.shopView({ coins: 0, owned: ['map'], look: {} }).find(x => x.id === 'map').state, 'owned');
  const cats = A.shopView({ coins: 0, cat: 'pets' }); assert.ok(cats.length && cats.every(x => x.cat === 'pets'));
  for (let i = 1; i < cats.length; i++) assert.ok(cats[i - 1].price <= cats[i].price);
});

test('the avatar is one labelled picture with the trip and what is worn, and no markup from outside gets in', () => {
  const s = A.avatarSvg({ level: 2, look: { head: 'beret', pet: 'pug', pose: 'wave' }, name: '<b>Sam</b>' });
  assert.match(s, /^<svg [^>]*role="img"/);
  assert.match(s, /<title>[^<]*&lt;b&gt;Sam&lt;\/b&gt;[^<]*Paris[^<]*beret[^<]*pug/i);
  assert.match(s, /class="[^"]*pose-wave/);
  assert.doesNotMatch(s, /<b>Sam/);
  assert.doesNotMatch(s, /\son[a-z]+=/i);
  assert.doesNotMatch(A.avatarSvg({ level: 1, look: { head: '"><script>' } }), /script/);
});

test('every item has a drawing and each draws on the avatar', () => {
  A.ITEMS.forEach(i => {
    assert.ok(i.art || i.slot === 'pose', i.id);
    const s = A.avatarSvg({ level: 1, look: { [i.slot]: i.id } });
    assert.ok(s.includes(`data-item="${i.id}"`), i.id);
  });
});

test('coinGain says what was earned, and nothing for no change or a spend', () => {
  assert.equal(A.coinGain(10, 15), '+5 coins');
  assert.equal(A.coinGain(10, 11), '+1 coin');
  assert.equal(A.coinGain(10, 10), '');
  assert.equal(A.coinGain(10, 5), '');
  assert.equal(A.coinGain(null, 5), '');
});

test('every shop item has a small picture for its card, hidden from screen readers (the card names it)', () => {
  A.ITEMS.forEach(i => { const s = A.itemThumb(i.id); assert.match(s, /^<svg [^>]*aria-hidden="true"/, i.id); assert.ok(s.includes(`data-item="${i.id}"`), i.id); });
  assert.equal(A.itemThumb('nope'), '');
  assert.equal(A.itemThumb('__proto__'), '');
});

const ALL_LOOK = { outfit: 'sequin', head: 'crown', hand: 'cutlass', pet: 'fox', neck: 'scarf', face: 'sunnies', pose: 'stardust' };
const pictures = () => [...Array.from({ length: 20 }, (_, i) => i + 1).flatMap(level => [6, 12, 18, 22].map(hour => A.avatarSvg({ level, hour, look: ALL_LOOK }))), ...A.ITEMS.map(i => A.itemThumb(i.id))];

test('site-colour ink style: every picture uses the site palette, thin strokes and nothing else', () => {
  const allowed = new Set(A.PALETTE);
  pictures().forEach(s => {
    [...s.matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]{3,6})"/g)].forEach(m => assert.ok(allowed.has(m[1].toLowerCase()), m[1]));
    [...s.matchAll(/stroke-width="([\d.]+)"/g)].forEach(m => assert.ok(+m[1] <= 2.2, m[1]));
  });
});

test('every trip is a journey on foot: one small traveller standing on the circles, a building at the end, no vehicle', () => {
  A.SCENES.forEach((sc, i) => {
    assert.ok(sc.walk && sc.walk.s > 0.1 && sc.walk.s <= 0.4, `${sc.place}: small figure`);
    assert.equal(sc.seat, undefined); assert.equal(sc.rideAt, undefined);
    const svg = A.avatarSvg({ level: i + 1 });
    assert.equal((svg.match(/class="av[ "]/g) || []).length, 1, 'one traveller');
    assert.match(svg, /class="end"/, `${sc.place}: building at the end`);
    assert.doesNotMatch(svg, /data-route|class="extra"|clipPath id="clip/, `${sc.place}: no vehicle or route`);
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map(m => m[1]); assert.equal(new Set(ids).size, ids.length, 'unique ids');
  });
});

test('the ten circles under the picture fill orange as far as the traveller has walked', () => {
  assert.equal(A.PIPS, 10); assert.ok(A.pipX(0) < 10 && A.pipX(9) > 310, 'they span the picture');
  A.SCENES.forEach((sc, i) => {
    const n = p => A.litCount(i + 1, p);
    assert.ok(n(0) <= n(0.25) && n(0.25) <= n(0.5) && n(0.5) <= n(0.75) && n(0.75) <= n(1), 'never goes backwards');
    assert.ok(n(0) <= 1 && n(1) >= 5 && n(1) <= 8, `${sc.place}: ends before the last few circles under the landmark (${n(1)})`);
    for (let k = 0; k < n(0.6); k++) assert.ok(A.pipX(k) <= A.trackPoint(sc, 0.6).x, 'only circles behind the traveller light up');
  });
  assert.equal(A.litCount(3, NaN), A.litCount(3, 0)); assert.equal(A.litCount(3, 9), A.litCount(3, 1));
});

test('the progress bar is the journey: the traveller moves along the trail as points grow', () => {
  A.SCENES.forEach((sc, i) => {
    const pts = [0, 0.25, 0.5, 0.75, 1].map(p => A.trackPoint(sc, p));
    for (let k = 1; k < pts.length; k++) { assert.ok(pts[k].x > pts[k - 1].x, `${sc.place} moves on`); assert.equal(pts[k].k, pts[0].k, `${sc.place} stays the same size on a flat path`); }
    const end = pts[4]; assert.ok(end.x > 180 && end.x < 225, `${sc.place} ends by the building: ${end.x},${end.y}`);
    const a = A.move(i + 1, 0), b = A.move(i + 1, 1); assert.notEqual(a.css, b.css); assert.ok(b.dash > a.dash);
  });
  assert.deepEqual(A.move(3, 7), A.move(3, 1)); assert.deepEqual(A.move(3, -2), A.move(3, 0)); assert.deepEqual(A.move(3, NaN), A.move(3, 0));
});

test('the scene draws the way travelled as a trail line and says how far along you are', () => {
  const at = p => A.avatarSvg({ level: 5, progress: p });
  assert.notEqual(at(0).match(/class="mover" style="([^"]+)"/)[1], at(1).match(/class="mover" style="([^"]+)"/)[1]);
  assert.match(at(0.5), /<title>[^<]*50% of the way to level 6/);
  assert.doesNotMatch(A.avatarSvg({ level: 3 }), /of the way/, 'no progress, no claim');
  assert.match(A.avatarSvg({ level: 3, progress: 1 }), /<title>[^<]*100% of the way to level 4/);
});

test('the progress runs level across the picture, left to right', () => {
  A.SCENES.forEach(sc => {
    const a = A.trackPoint(sc, 0), b = A.trackPoint(sc, 1);
    assert.ok(b.x - a.x > 120, `${sc.place}: crosses the screen (${a.x} to ${b.x})`);
    assert.equal(a.y, b.y, `${sc.place}: stays level`);
    assert.ok(a.x < 40, `${sc.place}: starts on the left`);
  });
});
test('no background at all: just the traveller, the circles and the place\'s structure', () => {
  A.SCENES.forEach((sc, i) => {
    const svg = A.avatarSvg({ level: i + 1, hour: 22 });
    assert.doesNotMatch(svg, /class="(sun|moon|cloud|peaks|mist|stars)"|linearGradient|feGaussianBlur|<rect width="320" height="190"/, `${sc.place}: no sky, hills, mist or ground`);
    assert.match(svg, /class="end"[^>]*stroke="#1e2b2f"/, `${sc.place}: structure in the app's icon style (tint fills, ink outline)`);
  });
});

test('each place has its own country\'s landmark, detailed, sitting on top of the last few circles', () => {
  const countries = ['England', 'France', 'Italy', 'Greece', 'Egypt', 'India', 'China', 'Australia', 'Brazil', 'USA', 'Spain', 'UAE', 'USA', 'Japan', 'Cambodia', 'Jordan', 'Peru', 'Italy', 'England', 'Russia'];
  assert.deepEqual(A.SCENES.map(sc => sc.country), countries);
  assert.deepEqual(A.SCENES.map(sc => sc.landmark), ['Big Ben', 'the Eiffel Tower', 'the Colosseum', 'the Parthenon', 'the Great Pyramids', 'the Taj Mahal', 'the Great Wall', 'the Opera House', 'Christ the Redeemer', 'the Statue of Liberty', 'the Sagrada Família', 'the Burj Khalifa', 'the Golden Gate Bridge', 'Mount Fuji', 'Angkor Wat', 'the Treasury at Petra', 'Machu Picchu', 'the Leaning Tower', 'Stonehenge', 'St Basil’s Cathedral']);
  A.SCENES.forEach((sc, i) => {
    assert.ok(sc.land.length > 550, `${sc.place}: detailed (${sc.land.length})`);
    const svg = A.avatarSvg({ level: i + 1 });
    const m = svg.match(/class="end" transform="translate\(([-\d.]+) ([-\d.]+)\) scale\(([\d.]+)\)"/);
    assert.ok(m && +m[3] === 0.75, `${sc.place}: 25% smaller than full size`); assert.ok(+m[2] >= 150 && +m[2] <= 154, 'its base is the bottom edge');
    assert.ok(+m[1] >= 245 && +m[1] <= 280, `${sc.place}: over the last few trip dots, at the right end`);
    assert.match(svg, new RegExp(`trip to ${sc.landmark} in ${sc.place}, ${sc.country}`));
  });
});
test('the scene has no circles of its own: the traveller and landmark stand on the trip dots under it', () => {
  const at = p => A.avatarSvg({ level: 3, progress: p });
  assert.doesNotMatch(at(0.5), /class="dot|roadclip|<clipPath/, 'no circles or clip in the picture');
  assert.match(at(0.5), /viewBox="0 0 320 15\d"/, 'cropped so its base is the bottom edge');
  [0, 0.5, 1].forEach(p => { const m = A.move(3, p), q = A.trackPoint(A.sceneFor(3), p); assert.ok(q.y >= 150 && q.y <= 154, 'feet on the base line'); assert.ok(m.x < q.x); });
});

test('the level-up card is a little cut scene of a touristy activity at the landmark', () => {
  assert.equal(A.ACTS.length, A.SCENES.length);
  const kinds = new Set(['sip', 'eat', 'snap', 'swing', 'climb', 'walk', 'surf', 'dance', 'bow', 'wave', 'lean']);
  A.SCENES.forEach((sc, i) => {
    const a = A.ACTS[i];
    assert.ok(kinds.has(a.kind), `${sc.place}: ${a.kind}`); assert.ok(a.say && a.say.length > 8, 'says what they do');
    const svg = A.levelUpScene({ level: i + 1, title: 'Nomad', name: 'Sam' });
    assert.match(svg, /class="lvscene"/); assert.match(svg, new RegExp(`class="actor act-${a.kind}`)); assert.match(svg, /class="end"/);
    assert.match(svg, /class="enter"/, 'walks into the shot first');
    assert.match(svg, new RegExp(`<title>[^<]*Sam[^<]*Nomad[^<]*${a.say.replace(/[()]/g, '')}`), 'described in words');
    assert.equal((svg.match(/class="av[ "]/g) || []).length, 1, 'one traveller');
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map(m => m[1]); assert.equal(new Set(ids).size, ids.length);
    if (a.prop) assert.match(svg, new RegExp(`class="prop prop-${a.prop}"`), `${sc.place}: holds ${a.prop}`);
    if (a.fx) assert.match(svg, new RegExp(`class="fx fx-${a.fx}"`), `${sc.place}: ${a.fx}`);
  });
  assert.match(A.ACTS[1].say, /croissant/i); assert.equal(A.ACTS[1].kind, 'eat'); assert.equal(A.ACTS[1].prop, 'croissant');
  assert.equal(A.ACTS[2].kind, 'swing', 'swings a stick at the Colosseum'); assert.match(A.levelUpScene({ level: 3 }), /class="staff"/);
  assert.equal(A.ACTS[11].kind, 'climb', 'climbs the Burj Khalifa'); assert.match(A.levelUpScene({ level: 2 }), /class="skyline"/, 'with the city behind');
  assert.ok(new Set(A.ACTS.map(a => a.say)).size === 20, 'a different activity each level');
  assert.match(A.levelUpScene({ level: 99 }), /class="lvscene"/, 'past the last level keeps the last scene');
  assert.match(A.levelUpScene({ level: NaN, name: '<b>x</b>' }), /&lt;b&gt;x/);
});

test('the footprints have a text version, so progress is never only colour', () => {
  assert.equal(A.stepsText(3, 0), `${A.litCount(3, 0)} of 10 footsteps taken. 0% of the way to level 4.`);
  assert.match(A.stepsText(3, 0.5), /^\d+ of 10 footsteps taken\. 50% of the way to level 4\.$/);
  assert.match(A.stepsText(3, NaN), /^\d+ of 10 footsteps taken\. 0% /, 'bad progress counts as the start');
  assert.match(A.stepsText(3, 9), / 100% /, 'progress is capped at 100%');
});

test('chibi look: a big round head with two shiny eyes and blushing cheeks, and the picture keeps its text description', () => {
  const s = A.avatarSvg({ level: 1, name: 'Sam' });
  assert.match(s, /<circle cx="50" cy="46" r="11\.5"/, 'big head');
  assert.equal((s.match(/<ellipse cx="(?:44\.5|55\.5)" cy="49\.5"/g) || []).length, 2, 'two eyes');
  assert.match(s, /class="face"/);
  assert.match(s, /aria-label="Sam, level 1 traveller/);
});
