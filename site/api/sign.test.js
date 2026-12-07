const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('./sign.js');
const P = ['Louvre', 'sight', 48.86, 2.33, 'Museum, on OpenStreetMap', ['OpenStreetMap', 'https://www.openstreetmap.org/way/1'], null];

test('placeSig is a short hex signature that depends on the key, city and every field', () => {
  const s = S.placeSig('k1', 'paris', P);
  assert.match(s, /^[0-9a-f]{32}$/);
  assert.equal(S.placeSig('k1', 'paris', P), s, 'stable');
  assert.notEqual(S.placeSig('k2', 'paris', P), s);
  assert.notEqual(S.placeSig('k1', 'rome', P), s);
  assert.notEqual(S.placeSig('k1', 'paris', [...P.slice(0, 5), ['OpenStreetMap', 'https://evil.example'], null]), s);
  assert.notEqual(S.placeSig('k1', 'paris', ['Louvre', 'sight', 48.87, 2.33, P[4], P[5], null]), s);
});

test('placeSig treats missing link and cost the same as null', () => {
  assert.equal(S.placeSig('k', 'paris', ['A', 'food', 1, 2, 'x']), S.placeSig('k', 'paris', ['A', 'food', 1, 2, 'x', null, null]));
});

test('sigOk accepts only the right signature', () => {
  const s = S.placeSig('k', 'paris', P);
  assert.equal(S.sigOk('k', 'paris', P, s), true);
  assert.equal(S.sigOk('k', 'paris', P, s.replace(/.$/, c => c === '0' ? '1' : '0')), false);
  assert.equal(S.sigOk('k', 'paris', P, 'short'), false);
  assert.equal(S.sigOk('k', 'paris', P, undefined), false);
  assert.equal(S.sigOk('', 'paris', P, s), false, 'no key, nothing is trusted');
});

test('dbKey derives a separate secret, so the signing key itself never leaves the server', () => {
  assert.match(S.dbKey('k'), /^[0-9a-f]{64}$/);
  assert.notEqual(S.dbKey('k'), 'k');
  assert.notEqual(S.dbKey('k'), S.dbKey('k2'));
});
