/* Alerts under "Waiting on you" (collapse repeats, say when each was sent) and site updates from admins (pop-up and What's new). Plain functions, tested in notices.test.js. */
(function (root) {
  // One line per person, trip and kind of change, newest first, carrying every id so dismissing it clears them all.
  function collapseNotices(list) { const seen = new Map();
    [...(list || [])].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).forEach(n => { const k = [n.actor, n.trip_id, n.kind].join('|'), g = seen.get(k);
      if (g) { g.ids.push(n.id); g.count++; } else seen.set(k, { ...n, ids: [n.id], count: 1 }); });
    return [...seen.values()]; }
  // When an alert was sent, in words: "Just now", "5 min ago", "3 hr ago", "Yesterday", "4 days ago".
  function agoText(iso, now = Date.now()) { const t = Date.parse(iso); if (isNaN(t)) return '';
    const m = Math.floor(Math.max(0, now - t) / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
    return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : h < 24 ? `${h} hr ago` : d < 2 ? 'Yesterday' : `${d} days ago`; }
  // Site updates from admins. A major one pops up once: the newest major update published after the account last looked.
  const after = (u, seenAt) => !seenAt || Date.parse(u.published_at) > Date.parse(seenAt);
  function updatePopup(list, seenAt, now = Date.now()) { const unseen = whatsNew(list, seenAt, now).filter(u => u.fresh), top = unseen.find(u => u.level === 'major');
    return top ? { update: list.find(u => u.id === top.id), more: unseen.length - 1 } : null; }
  // Every update still showing for "What's new" (not past its show-until time), newest first, marking the ones since the last look.
  function whatsNew(list, seenAt, now = Date.now()) { return (list || []).filter(u => !u.expires_at || Date.parse(u.expires_at) > now).sort((a, b) => String(b.published_at).localeCompare(String(a.published_at))).map(u => ({ ...u, fresh: after(u, seenAt) })); }
  // An update about installing the app offers the install button (or the iPhone hint) in its pop-up, but never inside the installed app.
  function installOffer(u, { installed, canPrompt, ios }) {
    if (!u || installed || !/\binstall/i.test(`${u.title} ${u.body}`)) return null;
    return canPrompt ? { button: 'Install Traveller', text: '' } : { button: null, text: ios ? 'On iPhone or iPad: tap Share, then Add to Home Screen.' : 'To install, look for Install app in your browser menu.' }; }
  const api = { collapseNotices, agoText, updatePopup, whatsNew, installOffer };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TN = api;
})(this);
