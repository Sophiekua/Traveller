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

  function parseEntries(text, max = 50) {
    const seen = new Set(), out = [];
    String(text).split(/\r?\n/).forEach((line, i) => {
      let s = line.trim().replace(/^([-•*]|\d+[.)])\s*/, ''), url;
      if (!s) return;
      if (/^https?:\/\//i.test(s)) { if (/^https:\/\//i.test(s) && s.length <= 500) url = s; s = fromUrl(s); }
      else s = s.split(/[,\t;]/)[0].replace(/^"|"$/g, '');
      s = s.trim().slice(0, 80);
      if (!s || (i === 0 && /^(name|place|title|location)s?$/i.test(s))) return;
      const k = s.toLowerCase();
      if (seen.has(k) || out.length >= max) return;
      seen.add(k); out.push(url ? { name: s, url } : { name: s });
    });
    return out;
  }
  const parseList = (text, max) => parseEntries(text, max).map(e => e.name);

  // Shared places: the same place typed differently gets one key; others see a place once 2 travellers added it.
  const placeKey = name => String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const LINK_HOSTS = ['guide.michelin.com', 'lonelyplanet.com', 'roughguides.com', 'timeout.com', 'cntraveler.com', 'nationalgeographic.com', 'theguardian.com',
    'eater.com', 'atlasobscura.com', 'tripadvisor.com', 'tripadvisor.co.uk', 'google.com', 'maps.app.goo.gl', 'maps.apple.com', 'openstreetmap.org', 'wikipedia.org', 'wikivoyage.org'];
  const linkOk = url => { try { const u = new URL(url); return u.protocol === 'https:' && LINK_HOSTS.some(h => u.hostname === h || u.hostname.endsWith('.' + h)); } catch (e) { return false; } };
  const communityPicks = rows => rows.filter(r => r.mine || r.adders >= 2).map(r => {
    const item = [r.name, r.kind, r.lat, r.lon, r.adders >= 2 ? `Added by ${r.adders} travellers` : 'You added this place'];
    if (r.url && r.mine && /^https:\/\//.test(r.url)) item.push(['Your link', r.url]); else if (r.url && linkOk(r.url)) item.push(['Shared link', r.url]);
    return item;
  });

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

  const canViewProfile = (viewer, owner, friends) => viewer === owner || friends.includes(owner);

  function travelStats(trips) {
    const n = trips.length, count = k => new Set(trips.map(t => t[k])).size;
    const modes = {};
    trips.forEach(t => { modes[t.mode] = (modes[t.mode] || 0) + 1; });
    const nights = trips.reduce((a, t) => a + t.nights, 0), solo = trips.filter(t => t.group === 1).length;
    return {
      trips: n, countries: count('country'), cities: count('city'), nights,
      avgNights: n ? Math.round(nights / n * 10) / 10 : 0, soloShare: n ? solo / n : 0,
      topMode: n ? Object.keys(modes).sort((a, b) => modes[b] - modes[a])[0] : null,
      groupTrips: n - solo, food: trips.reduce((a, t) => a + (t.food || 0), 0), activities: trips.reduce((a, t) => a + (t.acts || 0), 0),
    };
  }

  const REWARDS = [
    ['foodie', 'Food explorer', 'Try 10 food spots', s => s.food, 10],
    ['globetrotter', 'Globetrotter', 'Visit 5 countries', s => s.countries, 5],
    ['squad', 'Squad planner', 'Plan 3 group trips', s => s.groupTrips, 3],
    ['cities', 'City collector', 'Visit 10 cities', s => s.cities, 10],
    ['slow', 'Slow traveller', 'Spend 30 nights away', s => s.nights, 30],
  ];
  const rewards = s => REWARDS.map(([id, name, goal, f, n]) => {
    const progress = Math.min(1, f(s) / n);
    return { id, name, goal, progress, earned: progress >= 1 };
  });

  const points = s => s.cities * 100 + s.countries * 100 + s.food * 20 + s.activities * 30;

  // Level 1 spans 0-100 points; each later level needs 1.5x the points of the one before.
  function levelInfo(pts) {
    let level = 1, from = 0, span = 100;
    while (pts >= from + span) { from += span; span = Math.round(span * 1.5); level++; }
    return { level, from, to: from + span, progress: Math.round((pts - from) / span * 100) / 100 };
  }

  const TIERS = [[1, 'Day tripper'], [3, 'Explorer'], [5, 'Adventurer'], [7, 'Globetrotter'], [10, 'Legend']];
  const tierFor = lv => { let t = TIERS[0]; TIERS.forEach(x => { if (lv >= x[0]) t = x; }); return { min: t[0], name: t[1] }; };

  // Newest first. Saved itineraries stay; unsaved ones go once 6 newer trips exist.
  const KEEP = 6;
  function prune(list, keep = KEEP) {
    const kept = [], removed = [];
    list.forEach((x, i) => (x.saved || i < keep ? kept : removed).push(x));
    return { kept, removed };
  }
  const tripsLeft = (i, keep = KEEP) => Math.max(0, keep - i);

  const profilePhotos = items => items.flatMap(({ x, city }) => (x.photos || []).filter(p => p.pub)
    .map(p => ({ src: p.src, place: x.name, city, kind: x.kind, rating: x.rating || 0 })));

  const ITEM_KEYS = ['id', 'name', 'kind', 'lat', 'lon', 'blurb', 'rating'];
  const packDays = days => days && days.map(d => d.map(x => {
    const o = {};
    ITEM_KEYS.forEach(k => { if (x[k] !== undefined) o[k] = x[k]; });
    if (x.photos) o.photos = x.photos.filter(p => p.path).map(p => ({ path: p.path, pub: !!p.pub }));
    return o;
  }));

  // start is YYYY-MM-DD; a trip covers start .. start + nights (departure day)
  function tripPhase(start, nights, today) {
    const [y, m, d] = start.split('-').map(Number), s = new Date(y, m - 1, d), e = new Date(y, m - 1, d + nights);
    return today < s ? 'upcoming' : today > e ? 'past' : 'ongoing';
  }

  // Multi-stop and day trips: a trip is a list of stops [{id, nights}]. Each stop gets one day per night, the last stop one more.
  const planStops = stops => stops.flatMap((s, i) => Array(Math.max(1, s.nights) + (i === stops.length - 1 && s.nights > 0 ? 1 : 0)).fill(s.id));
  const stopOf = o => { const m = /^([a-z]{2,20})-\d+$/.exec(o.id); return m ? m[1] : null; };
  function buildStops(picks, stops) {
    const plan = planStops(stops), ids = stops.map(s => s.id);
    return stops.flatMap(s => buildItinerary(picks.filter(p => (ids.includes(stopOf(p)) ? stopOf(p) : ids[0]) === s.id), plan.filter(x => x === s.id).length));
  }
  const lengthText = n => n === 0 ? 'Day trip' : `${n} night${n === 1 ? '' : 's'}`;

  // Globe: one pin per country at the middle of its cities; zoom so all its cities fit (wider countries zoom less).
  function countries(cities) {
    const by = new Map();
    cities.forEach(c => { if (!by.has(c.country)) by.set(c.country, []); by.get(c.country).push(c); });
    return [...by].map(([name, cs]) => {
      const lat = cs.reduce((a, c) => a + c.lat, 0) / cs.length, lon = cs.reduce((a, c) => a + c.lon, 0) / cs.length;
      const span = Math.max(...cs.map(c => km({ lat, lon }, c)));
      return { name, lat, lon, cities: cs.map(c => c.id), zoom: cs.length < 2 ? 2.6 : Math.max(1.6, Math.min(2.6, 2200 / (span + 150))) };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }

  const PASTELS = ['#ffc2cc', '#ffe08a', '#b5f0d3', '#d9d3ff', '#c9ebff', '#ffd6a8'];
  const colorFor = u => PASTELS[[...String(u)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % PASTELS.length];
  const extOf = f => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' })[f.type] || 'img';

  const validImage = f => /^image\/(jpeg|png|gif|webp)$/.test(f.type) && f.size <= 5e6;

  const api = { countries, parseEntries, placeKey, communityPicks, linkOk, planStops, stopOf, buildStops, lengthText, packDays, tripPhase, colorFor, extOf, profilePhotos, prune, tripsLeft, KEEP, points, levelInfo, tierFor, TIERS, canViewProfile, travelStats, rewards, validImage, esc, km, travelMins, parseList, guessKind, tally, buildItinerary, legs, moveItem, shareText, validUsername, SPEED };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TL = api;
})(this);
