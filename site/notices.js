/* Alerts under "Waiting on you": collapse repeats and say when each was sent. Plain functions, tested in notices.test.js. */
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
  const api = { collapseNotices, agoText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TN = api;
})(this);
