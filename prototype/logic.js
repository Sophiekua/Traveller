/* Traveller prototype: pure logic, unit tested in logic.test.js */
(function (root) {
  const SPEED = { walk: 5, cycle: 15, transit: 20, car: 30 }; // average km/h while moving
  const WAIT = { walk: 0, cycle: 2, transit: 8, car: 5 }; // minutes to wait, park or unlock

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function km(a, b) {
    const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  const travelMins = (dist, mode) => dist <= 0 ? 0 : Math.round(dist / (SPEED[mode] || SPEED.walk) * 60 + (WAIT[mode] || 0));

  function fromUrl(s) {
    try {
      const u = new URL(s);
      const q = u.searchParams.get('q') || u.searchParams.get('query');
      if (q) return q;
      const seg = u.pathname.split('/').filter(Boolean).pop() || u.hostname;
      return decodeURIComponent(seg).replace(/[-_+]/g, ' ');
    } catch (e) { return ''; }
  }

  function parseList(text, max = 50) {
    const seen = new Set(), out = [];
    String(text).split(/\r?\n/).forEach((line, i) => {
      let s = line.trim().replace(/^([-•*]|\d+[.)])\s*/, '');
      if (!s) return;
      s = /^https?:\/\//i.test(s) ? fromUrl(s) : s.split(/[,\t;]/)[0].replace(/^"|"$/g, '');
      s = s.trim().slice(0, 80);
      if (!s || (i === 0 && /^(name|place|title|location)s?$/i.test(s))) return;
      const k = s.toLowerCase();
      if (seen.has(k) || out.length >= max) return;
      seen.add(k); out.push(s);
    });
    return out;
  }

  function guessKind(name) {
    const n = name.toLowerCase();
    if (/ramen|sushi|caf|restaurant|market|bar|bakery|pastel|food|eat|bistro|izakaya|tapas/.test(n)) return 'food';
    if (/park|garden|beach|hike|trail|lake|mountain|forest|gyoen/.test(n)) return 'nature';
    if (/temple|shrine|museum|castle|tower|palace|cathedral|monastery|-ji\b|gallery|church/.test(n)) return 'sight';
    return 'activity';
  }

  function tally(ids, votes) {
    return ids.map(id => ({ id, count: (votes[id] || []).length }))
      .sort((a, b) => b.count - a.count || String(a.id).localeCompare(String(b.id)));
  }

  // Order picks as a nearest-neighbour route, then cut the route into balanced days.
  function buildItinerary(picks, nDays) {
    const left = picks.slice(), route = [];
    let cur = left.shift();
    while (cur) {
      route.push(cur);
      let best = -1, bd = Infinity;
      left.forEach((p, i) => { const d = km(cur, p); if (d < bd) { bd = d; best = i; } });
      cur = best < 0 ? null : left.splice(best, 1)[0];
    }
    const days = Array.from({ length: nDays }, () => []);
    const per = Math.max(1, Math.ceil(route.length / nDays));
    route.forEach((p, i) => days[Math.min(nDays - 1, Math.floor(i / per))].push(p));
    return days;
  }

  function legs(day, maxKm, mode) {
    return day.slice(1).map((p, i) => {
      const d = km(day[i], p);
      return { km: d, mins: travelMins(d, mode), over: d > maxKm };
    });
  }

  function moveItem(days, id, toDay, toIndex) {
    const from = days.findIndex(d => d.some(x => x.id === id));
    if (from < 0 || !days[toDay]) return days;
    const next = days.map(d => d.slice());
    const item = next[from].splice(next[from].findIndex(x => x.id === id), 1)[0];
    next[toDay].splice(Math.max(0, Math.min(toIndex, next[toDay].length)), 0, item);
    return next;
  }

  const shareText = (city, days) => `My ${city} itinerary (made with Traveller)\n\n` +
    days.map((d, i) => `Day ${i + 1}\n` + (d.length ? d.map(x => '• ' + x.name).join('\n') : '• Free day')).join('\n\n');

  const validUsername = u => /^[a-z0-9._]{3,20}$/i.test(u);

  const api = { esc, km, travelMins, parseList, guessKind, tally, buildItinerary, legs, moveItem, shareText, validUsername, SPEED };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TL = api;
})(this);
