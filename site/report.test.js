// "Report a problem": the pure helpers behind the form (report.js). The database checks everything again (see the problem_reports migration).
const test = require('node:test');
const assert = require('node:assert/strict');
const RP = require('./report.js');

test('there are categories for wrong place info and for site problems, each ending with Other', () => {
  for (const kind of ['place', 'site']) {
    const list = RP.CATEGORIES[kind];
    assert.ok(list.length >= 3, kind);
    assert.equal(list[list.length - 1].id, 'other');
    for (const c of list) { assert.match(c.id, /^[a-z_]{2,20}$/); assert.ok(c.label.length > 3); }
  }
  assert.ok(RP.CATEGORIES.place.some(c => c.id === 'closed'));
  assert.ok(RP.CATEGORIES.site.some(c => c.id === 'bug'));
});

test('label names a category in plain words, and falls back safely', () => {
  assert.equal(RP.label('place', 'closed'), 'Closed or doesn’t exist');
  assert.equal(RP.label('site', 'bug'), 'Something isn’t working');
  assert.equal(RP.label('site', 'nope'), 'Other');
  assert.equal(RP.label('nope', 'bug'), 'Other');
});

test('check says which field is wrong, in plain words', () => {
  assert.deepEqual(RP.check({ kind: 'site', category: '', details: 'The map is blank' }), { field: 'category', msg: 'Choose what kind of problem it is.' });
  assert.deepEqual(RP.check({ kind: 'site', category: 'closed', details: 'The map is blank' }), { field: 'category', msg: 'Choose what kind of problem it is.' }, 'place-only category on a site report');
  assert.equal(RP.check({ kind: 'site', category: 'bug', details: '  hi ' }).field, 'details');
  assert.match(RP.check({ kind: 'site', category: 'bug', details: '' }).msg, /Tell us what/);
  assert.match(RP.check({ kind: 'site', category: 'bug', details: 'x'.repeat(1001) }).msg, /1,000/);
  assert.equal(RP.check({ kind: 'place', category: 'closed', details: 'Shut since May' }), null);
  assert.equal(RP.check({ kind: 'nope', category: 'bug', details: 'Something broke' }).field, 'category');
});

test('row trims and caps every field, and keeps only the page part of the address', () => {
  const r = RP.row({ kind: 'place', category: 'wrong_location', details: '  Pin is in the river  ',
    place: { id: 'p-12', name: ' Café Lune ' }, href: 'https://traveller.app/?token=secret#options', ua: 'U'.repeat(400) });
  assert.deepEqual(r, { kind: 'place', category: 'wrong_location', details: 'Pin is in the river', place_id: 'p-12', place_name: 'Café Lune', page: '#options', ua: 'U'.repeat(300) });
  const s = RP.row({ kind: 'site', category: 'bug', details: 'Broken', href: 'https://x.app/', place: { id: 'p', name: 'n' } });
  assert.equal(s.place_id, null, 'site reports carry no place');
  assert.equal(s.place_name, null);
  assert.equal(s.page, '#home');
  assert.equal(RP.row({ kind: 'site', category: 'bug', details: 'B', href: 'https://x.app/#' + 'a'.repeat(300) }).page.length, 200);
});

test('friendly turns database errors into calm, useful messages', () => {
  assert.match(RP.friendly({ code: 'P0001', message: 'Too many reports. Try again later.' }), /lot of reports/);
  assert.match(RP.friendly({ code: 'P0001', message: 'Already sent' }), /already sent/i);
  assert.match(RP.friendly({ code: '42501' }), /Sign in/);
  assert.match(RP.friendly({ code: '23514' }), /Check/);
  assert.match(RP.friendly(new TypeError('Failed to fetch')), /connection/);
  assert.match(RP.friendly(null), /connection/);
});
