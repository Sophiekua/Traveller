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

// Site updates from admins: a major one pops up once per account; every update lists under "What's new".
const UPD = [
  { id: 1, level: 'major', title: 'Group voting', published_at: '2026-12-01T10:00:00Z' },
  { id: 2, level: 'minor', title: 'Faster maps', published_at: '2026-12-03T10:00:00Z' },
  { id: 3, level: 'major', title: 'Offline trips', published_at: '2026-12-05T10:00:00Z' },
  { id: 4, level: 'major', title: 'Photo albums', published_at: '2026-12-04T10:00:00Z' },
];

test('updatePopup: the newest major update not seen yet, and how many other unseen ones there are', () => {
  assert.deepEqual(N.updatePopup(UPD, '2026-12-02T00:00:00Z'), { update: UPD[2], more: 2 });
  assert.deepEqual(N.updatePopup(UPD, null), { update: UPD[2], more: 3 });
});

test('updatePopup: nothing to show when every major one is seen, or there are none', () => {
  assert.equal(N.updatePopup(UPD, '2026-12-05T10:00:00Z'), null);
  assert.equal(N.updatePopup([UPD[1]], null), null);
  assert.equal(N.updatePopup(undefined, null), null);
});

test('whatsNew: newest first, with updates since the last look marked new', () => {
  const w = N.whatsNew(UPD, '2026-12-03T12:00:00Z');
  assert.deepEqual(w.map(u => [u.id, u.fresh]), [[3, true], [4, true], [2, false], [1, false]]);
  assert.equal(UPD[0].fresh, undefined, 'leaves the list it was given alone');
  assert.deepEqual(N.whatsNew(null, null), []);
});

// An update that talks about installing the app offers Install, or the iPhone hint, but never inside the installed app.
test('installOffer: install button, iPhone hint or nothing', () => {
  const app = { title: 'Traveller is now an app', body: 'Install Traveller on your phone.' }, o = (u, d) => N.installOffer(u, { installed: false, canPrompt: false, ios: false, ...d });
  assert.deepEqual(o(app, { canPrompt: true }), { button: 'Install Traveller', text: '' });
  assert.deepEqual(o(app, { ios: true }), { button: null, text: 'On iPhone or iPad: tap Share, then Add to Home Screen.' });
  assert.deepEqual(o(app, {}), { button: null, text: 'To install, look for Install app in your browser menu.' });
  assert.equal(o(app, { installed: true, canPrompt: true }), null, 'already in the app');
  assert.equal(o({ title: 'Faster maps', body: 'Maps load faster.' }, { canPrompt: true }), null, 'not about installing');
  assert.equal(o(null, { canPrompt: true }), null);
});

test('whatsNew and updatePopup leave out updates whose show-until time has passed', () => {
  const list = [{ id: 1, level: 'major', title: 'Old', published_at: '2026-12-01T10:00:00Z', expires_at: '2026-12-08T10:00:00Z' },
    { id: 2, level: 'major', title: 'Live', published_at: '2026-12-02T10:00:00Z', expires_at: '2026-12-20T10:00:00Z' },
    { id: 3, level: 'minor', title: 'Forever', published_at: '2026-12-03T10:00:00Z', expires_at: null }];
  const now = Date.parse('2026-12-09T10:00:00Z');
  assert.deepEqual(N.whatsNew(list, null, now).map(u => u.id), [3, 2]);
  assert.equal(N.updatePopup(list, '2026-12-01T12:00:00Z', now).update.id, 2);
  assert.equal(N.updatePopup([list[0]], null, now), null);
});
