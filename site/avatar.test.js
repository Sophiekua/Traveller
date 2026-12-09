// Traveller avatar, coins and shop: the level scenes, the shop catalogue and the rules for wearing items.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const A = require('./avatar.js');

const sql = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261209010000_coins_and_shop.sql'), 'utf8');

test('every level has a trip to a different place, shown by its building', () => {
  const s = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(A.sceneFor);
  assert.equal(new Set(s.map(x => x.place)).size, 10);
  s.forEach(x => { assert.ok(x.land, `${x.place} needs a building`); assert.equal(x.ride, undefined, `${x.place}: no vehicle`); assert.equal(x.sky, undefined, `${x.place}: no coloured sky`); });
});

test('levels past the last trip keep the last trip; bad levels start at the first', () => {
  assert.equal(A.sceneFor(25).place, A.sceneFor(10).place);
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
  assert.match(s, /<title>[^<]*&lt;b&gt;Sam&lt;\/b&gt;[^<]*Amsterdam[^<]*beret[^<]*pug/i);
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
const pictures = () => [...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap(level => [6, 12, 18, 22].map(hour => A.avatarSvg({ level, hour, look: ALL_LOOK }))), ...A.ITEMS.map(i => A.itemThumb(i.id))];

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

test('the scene follows the time of day: sun, low sun at dusk, moon at night', () => {
  const at = hour => A.avatarSvg({ level: 3, hour });
  assert.match(at(12), /data-phase="day"[\s\S]*class="sun"/); assert.doesNotMatch(at(12), /class="moon"/);
  assert.match(at(18), /data-phase="dusk"/); assert.match(at(18), /class="sun"/);
  assert.match(at(23), /data-phase="night"[\s\S]*class="moon"/); assert.doesNotMatch(at(23), /class="sun"/);
  assert.match(at(3), /data-phase="night"/);
  assert.match(A.avatarSvg({ level: 3 }), /data-phase="day"/, 'daytime when no hour is given');
  assert.match(at('x'), /data-phase="day"/); assert.match(at(-5), /data-phase="day"/);
});

test('tripDots shows where you are along the 10 trips: done, here, to come', () => {
  assert.deepEqual(A.tripDots(1), ['here', ...Array(9).fill('next')]);
  assert.deepEqual(A.tripDots(3), ['done', 'done', 'here', ...Array(7).fill('next')]);
  assert.deepEqual(A.tripDots(10), [...Array(9).fill('done'), 'here']);
  assert.deepEqual(A.tripDots(40), A.tripDots(10));
  assert.deepEqual(A.tripDots(NaN), A.tripDots(1));
});

test('the progress bar is the journey: the traveller moves along the trail as points grow', () => {
  A.SCENES.forEach((sc, i) => {
    const pts = [0, 0.25, 0.5, 0.75, 1].map(p => A.trackPoint(sc, p));
    for (let k = 1; k < pts.length; k++) { assert.ok(pts[k].x > pts[k - 1].x, `${sc.place} moves on`); assert.equal(pts[k].k, pts[0].k, `${sc.place} stays the same size on a flat path`); }
    const end = pts[4]; assert.ok(end.x > 190 && end.x < 235, `${sc.place} ends by the building: ${end.x},${end.y}`);
    const a = A.move(i + 1, 0), b = A.move(i + 1, 1); assert.notEqual(a.css, b.css); assert.ok(b.dash > a.dash);
  });
  assert.deepEqual(A.move(3, 7), A.move(3, 1)); assert.deepEqual(A.move(3, -2), A.move(3, 0)); assert.deepEqual(A.move(3, NaN), A.move(3, 0));
});

test('the scene draws the way travelled as a trail line and says how far along you are', () => {
  const at = p => A.avatarSvg({ level: 5, progress: p });
  assert.match(at(0.5), /class="roadclip"[^>]*style="width:\d/);
  assert.notEqual(at(0).match(/class="mover" style="([^"]+)"/)[1], at(1).match(/class="mover" style="([^"]+)"/)[1]);
  assert.match(at(0.5), /<title>[^<]*50% of the way to level 6/);
  assert.doesNotMatch(A.avatarSvg({ level: 3 }), /of the way/, 'no progress, no claim');
  assert.match(A.avatarSvg({ level: 3, progress: 1 }), /<title>[^<]*100% of the way to level 4/);
});

test('the path runs horizontally across the picture and the sky has no colour', () => {
  A.SCENES.forEach(sc => {
    const a = A.trackPoint(sc, 0), b = A.trackPoint(sc, 1);
    assert.ok(b.x - a.x > 170, `${sc.place}: crosses the screen (${a.x} to ${b.x})`);
    assert.ok(Math.abs(b.y - a.y) < 25, `${sc.place}: stays level (${a.y} to ${b.y})`);
    assert.ok(a.x < 90, `${sc.place}: starts on the left`);
  });
  [6, 12, 18, 22].forEach(hour => { const svg = A.avatarSvg({ level: 4, hour }); assert.doesNotMatch(svg, /id="sky/, 'no sky gradient'); assert.match(svg, /<rect width="320" height="190" fill="#ffffff"/, 'plain paper sky'); });
});

test('clean flat shapes: no outlines on the scenery or vehicles, no wobble, no branch', () => {
  A.SCENES.forEach((sc, i) => {
    const svg = A.avatarSvg({ level: i + 1 });
    assert.match(svg, /<g fill="none" stroke="none"/, `${sc.place}: scenery has no outlines`);
    assert.doesNotMatch(svg, /class="(ink|wash)"|feDisplacementMap|feTurbulence|stroke-dasharray/, `${sc.place}: shapes, not lines`);
    assert.doesNotMatch(svg, /M-8 15C20 19/, `${sc.place}: no tree branch`);
  });
});

test('it reads as a Chinese ink painting: misty mountains, with no seal', () => {
  A.SCENES.forEach((sc, i) => {
    const svg = A.avatarSvg({ level: i + 1 });
    assert.match(svg, /class="peaks"/, `${sc.place}: mountains in ink wash`);
    assert.doesNotMatch(svg, /class="seal"/, `${sc.place}: no seal`);
  });
});

test('the progress bar is ten small circles; the traveller stands on top and the ones behind them fill in', () => {
  const at = p => A.avatarSvg({ level: 3, progress: p });
  const clip = p => +at(p).match(/class="roadclip"[^>]*style="width:([\d.]+)px/)[1];
  assert.ok(clip(0) < clip(0.5) && clip(0.5) < clip(1), 'fills as points grow');
  assert.equal((at(0.5).match(/<circle class="dot"/g) || []).length, 10, 'ten circles');
  assert.equal((at(0.5).match(/<circle class="dotfill"/g) || []).length, 10);
  assert.match(at(0.5), /class="dotfill"[^>]*r="4\.5"/, 'small circles');
  [0, 0.5, 1].forEach(p => { const m = A.move(3, p), q = A.trackPoint(A.sceneFor(3), p); assert.equal(q.y, 152, 'feet on the top of the circles'); assert.ok(m.x < q.x); });
  A.SCENES.forEach((sc, i) => assert.match(A.avatarSvg({ level: i + 1, progress: 0.5 }), /class="roadclip"/));
});
