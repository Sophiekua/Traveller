// Holiday style icons: every style, diet and way of getting around has a hand-drawn icon, and the drawings are plain SVG shapes.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./logic.js');
const SI = require('./styleicons.js');

const DIETS = ['Vegetarian', 'Vegan', 'Halal', 'Kosher', 'Gluten-free', 'Nut allergy', 'Dairy-free'];

test('every holiday style and diet points at a drawing that exists', () => {
  [...Object.keys(L.TASTES), ...DIETS].forEach(n => {
    const k = L.styleIcon(n);
    assert.notEqual(k, L.styleIcon('Not a style'), `${n} needs its own icon`);
    assert.ok(SI[k], `${n} uses "${k}", which has no drawing`);
  });
});

test('each way of getting around has a drawing', () => {
  ['walk', 'cycle', 'transit', 'car'].forEach(m => assert.ok(SI[L.modeIcon(m)], m));
  assert.ok(SI[L.modeIcon('rocket')], 'unknown modes fall back to a drawing');
});

test('drawings are only simple shapes, with no scripts or event handlers', () => {
  Object.entries(SI).forEach(([k, svg]) => {
    assert.ok(svg.length > 10, k);
    const tags = svg.match(/<\/?([a-z]+)/g).map(t => t.replace(/[</]/g, ''));
    tags.forEach(t => assert.ok(['path', 'circle', 'rect', 'ellipse'].includes(t), `${k} uses <${t}>`));
    assert.doesNotMatch(svg, /\son[a-z]+=|javascript:|href/i, k);
  });
});
