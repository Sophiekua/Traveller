// Run: node --test site/notices.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const N = require('./notices.js');

test('collapseNotices: repeats from the same person, trip and kind show once, newest first, with every id to clear', () => {
  const n = [
    { id: 1, actor: 'keira', trip_id: 'kl', kind: 'updated', created_at: '2026-12-07T20:00:00Z' },
    { id: 5, actor: 'keira', trip_id: 'kl', kind: 'updated', created_at: '2026-12-07T20:30:00Z' },
    { id: 4, actor: 'keira', trip_id: 'kl', kind: 'updated', created_at: '2026-12-07T20:29:00Z' },
    { id: 3, actor: 'sam', trip_id: 'kl', kind: 'updated', created_at: '2026-12-07T20:28:00Z' },
    { id: 2, actor: 'keira', trip_id: 'kl', kind: 'picked', created_at: '2026-12-07T20:27:00Z' },
  ];
  const c = N.collapseNotices(n);
  assert.deepEqual(c.map(x => x.id), [5, 3, 2]);
  assert.deepEqual(c[0].ids, [5, 4, 1]);
  assert.equal(c[0].count, 3);
  assert.equal(c[1].count, 1);
  assert.deepEqual(N.collapseNotices([]), []);
  assert.deepEqual(N.collapseNotices(null), []);
});

test('agoText: short relative times for when an alert was sent', () => {
  const now = Date.parse('2026-12-07T20:30:00Z'), at = s => new Date(now - s * 1000).toISOString();
  assert.equal(N.agoText(at(5), now), 'Just now');
  assert.equal(N.agoText(at(60), now), '1 min ago');
  assert.equal(N.agoText(at(5 * 60), now), '5 min ago');
  assert.equal(N.agoText(at(3600), now), '1 hr ago');
  assert.equal(N.agoText(at(3 * 3600), now), '3 hr ago');
  assert.equal(N.agoText(at(26 * 3600), now), 'Yesterday');
  assert.equal(N.agoText(at(4 * 86400), now), '4 days ago');
  assert.equal(N.agoText(at(-30), now), 'Just now', 'clock skew never shows a future time');
  assert.equal(N.agoText('not a date', now), '');
});
