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
    if (r.url && r.mine && /^https:\/\//.test(r.url)) item.push(['Website', r.url]); else if (r.url && linkOk(r.url)) item.push(['Shared link', r.url]);
    return item;
  });

  function guessKind(name) {
    const n = name.toLowerCase();
    if (/\bclass|workshop|course|lesson|masterclass|tasting|pottery|making\b/.test(n)) return 'workshop';
    if (/\bspas?\b|salon|massage|hammam|onsen|\bnails?\b|manicure|pedicure|beauty|barber|facial|wellness|sauna|bathhouse|thermal bath|ancient baths/.test(n)) return 'beauty';
    if (/shopping|\bmall\b|boutique|bazaar|\bsouk|flea market|department store|outlet|vintage|\bshops?\b|arcade|antique|design store|concept store/.test(n)) return 'shopping';
    if (/ramen|sushi|caf|restaurant|market|bar|bakery|pastel|food|eat|bistro|izakaya|tapas/.test(n)) return 'food';
    if (/park|garden|beach|hike|trail|lake|mountain|forest|gyoen/.test(n)) return 'nature';
    if (/temple|shrine|museum|castle|tower|palace|cathedral|monastery|-ji\b|gallery|church|mus[eé]e|museo|museu/.test(n)) return 'sight';
    return 'activity';
  }

  function tally(ids, votes) {
    return ids.map(id => ({ id, count: (votes[id] || []).length }))
      .sort((a, b) => b.count - a.count || String(a.id).localeCompare(String(b.id)));
  }

  // Group trips: a place gets in when at least half the group voted for it.
  const majority = (count, size) => size >= 2 && count > 0 && count * 2 >= size;
  // Ids for the itinerary. Groups: the places at least half the group voted for; the rest become backups.
  // Solo trips, or a group where nothing has half the votes yet: the most-voted places up to the quota. Never places with no votes.
  function choosePicks(ranked, quota, size) {
    const voted = ranked.filter(r => r.count > 0), must = voted.filter(r => majority(r.count, size)).map(r => r.id);
    return must.length ? must : voted.slice(0, quota).map(r => r.id);
  }
  // Add places that aren't in the plan yet (and weren't removed) to the emptiest day. Returns new days and what was added.
  function addMissing(days, items, removed, locked) {
    const out = (days || []).map(d => d.slice()), have = new Set(out.flat().map(x => x.base || x.id)), gone = new Set(removed || []), added = [];
    if (!out.length) return { days: out, added };
    items.forEach(o => { if (!o || have.has(o.id) || gone.has(o.id)) return;
      let best = -1; out.forEach((d, i) => { if (locked && locked[i]) return; if (best < 0 || d.length < out[best].length) best = i; });
      if (best < 0) return; out[best].push(o); have.add(o.id); added.push(o); });
    return { days: out, added };
  }
  // Backups: places some of a group voted for, but not half, that aren't in the plan. Most votes first.
  const backups = (ranked, size, inPlan) => size < 2 ? [] : ranked.filter(r => r.count > 0 && !majority(r.count, size) && !(inPlan || []).includes(r.id))
    .sort((a, b) => b.count - a.count).map(r => r.id);
  // The day whose stops are closest on average to a place (0 when no day has stops).
  function nearestDay(days, o) {
    let best = 0, bd = Infinity;
    (days || []).forEach((d, i) => { if (!d.length) return; const k = d.reduce((a, x) => a + km(x, o), 0) / d.length; if (k < bd) { bd = k; best = i; } });
    return best;
  }
  // The itinerary carousel: which days show on a page of `per` (5 by default), with the page kept in range.
  function carousel(n, page, per = 5) {
    const pages = Math.max(1, Math.ceil(Math.max(0, n) / per)), p = Math.min(pages - 1, Math.max(0, Math.floor(Number(page) || 0)));
    return { page: p, pages, from: p * per, to: Math.min(Math.max(0, n), (p + 1) * per) };
  }
  // How many day cards fit across the carousel: about 300px each, between 1 and 5.
  const carouselPer = w => Math.max(1, Math.min(5, Math.floor(((Number(w) || 0) + 16) / 300)));
  // Where a stop's price comes from, in the same order itemCost uses them.
  function priceSource(o) {
    if (o && isGBP(o.spend)) return { key: 'you', text: 'what you entered' };
    if (o && isGBP(o.paid)) return { key: 'paid', text: 'what travellers paid' };
    if (o && priceGBP(o.cost) != null) { const f = String(o.costFrom || '').trim().slice(0, 40); return { key: 'place', text: f && !/[<>]/.test(f) ? f : 'the place’s listed price' }; }
    return { key: 'typical', text: 'typical prices nearby' };
  }
  const carouselPageOf = (di, per = 5) => Math.max(0, Math.floor(di / per));
  // Claude's extra ideas for an itinerary: real map points in one of the trip's cities, nothing already planned, at most 6.
  // The group's tastes for Claude: the trip's style, each traveller's own (no names), and dietary needs. Trimmed and capped.
  function groupBody(g) {
    const list = (x, n) => [...new Set([...(x && typeof x[Symbol.iterator] === 'function' && typeof x !== 'string' ? x : [])]
      .map(v => String(v == null ? '' : v).replace(/[\s<>]+/g, ' ').trim().slice(0, 30)).filter(Boolean))].slice(0, n);
    g = g || {};
    return { trip: list(g.trip, 12), people: [...(Array.isArray(g.people) ? g.people : [])].map(p => list(p, 12)).filter(p => p.length).slice(0, 12), diet: list(g.diet, 8) };
  }
  // What Claude reads about the group. Falls back to the older flat "tastes" list.
  function tasteText(b) {
    b = b || {};
    const g = groupBody(b.group), budget = /^[1-4]$/.test(String(b.budget)) ? Number(b.budget) : 0, out = [];
    if (g.trip.length || g.people.length || g.diet.length) {
      if (g.trip.length) out.push('Trip style: ' + g.trip.join(', ') + '.');
      if (g.people.length) out.push('Each traveller’s tastes (find something for each traveller, not just the majority): ' + g.people.map((p, i) => `Traveller ${i + 1}: ${p.join(', ')}`).join('; ') + '.');
      if (g.diet.length) out.push('Dietary needs: ' + g.diet.join(', ') + '. Food places must suit these.');
    } else {
      const flat = groupBody({ trip: b.tastes }).trip;
      out.push('Their tastes: ' + (flat.join(', ') || 'not given') + '.');
    }
    if (budget) out.push(`Budget level: ${budget} (1 cheap to 4 splurge).`);
    return out.join('\n');
  }
  function cleanIdeas(list, have, cities) {
    const seen = new Set((have || []).map(placeKey)), out = [];
    for (const x of Array.isArray(list) ? list : []) {
      if (!x || typeof x.name !== 'string' || !(cities || []).includes(x.city)) continue;
      const lat = Number(x.lat), lon = Number(x.lon), k = placeKey(x.name);
      if (x.lat == null || x.lon == null || !isFinite(lat) || !isFinite(lon) || !k || seen.has(k)) continue;
      seen.add(k); const { url, ...rest } = x; out.push(typeof url === 'string' && /^https:\/\/[^\s<>"']+$/i.test(url) ? x : rest);
      if (out.length >= 6) break;
    }
    return out;
  }
  // A short fingerprint of a group's options and votes, to tell when the itinerary needs rebuilding.
  function voteSig(options, votes) {
    const ids = (options || []).filter(o => o && !o.extra).map(o => String(o.id)).sort();
    const str = ids.join(',') + '|' + ids.map(id => id + ':' + [...((votes || {})[id] || [])].map(String).sort().join('+')).filter(x => !x.endsWith(':')).join(',');
    let h = 5381; for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
    return h.toString(36) + str.length.toString(36);
  }
  const cleanRemoved = a => [...new Set((Array.isArray(a) ? a : []).filter(x => typeof x === 'string' && /^[A-Za-z0-9_.:-]{1,60}$/.test(x)))].slice(0, 200);

  // Order picks as a nearest-neighbour route, then cut the route into balanced days.
  // caps: optional share of a full day per day (0 to 1), so arrival and departure days get fewer places.
  function buildItinerary(picks, nDays, caps) {
    const left = picks.slice(), route = [];
    let cur = left.shift();
    while (cur) {
      route.push(cur);
      let best = -1, bd = Infinity;
      left.forEach((p, i) => { const d = km(cur, p); if (d < bd) { bd = d; best = i; } });
      cur = best < 0 ? null : left.splice(best, 1)[0];
    }
    const days = Array.from({ length: nDays }, () => []);
    const w = Array.isArray(caps) && caps.length === nDays ? caps.map(c => Math.max(0, Math.min(1, Number(c) || 0))) : null, total = w ? w.reduce((a, b) => a + b, 0) : 0;
    if (w && total > 0) {
      const share = w.map(c => route.length * c / total), count = share.map(Math.floor);
      share.map((x, i) => [x - count[i], i]).sort((a, b) => b[0] - a[0]).slice(0, route.length - count.reduce((a, b) => a + b, 0)).forEach(([, i]) => count[i]++);
      let k = 0; count.forEach((n, i) => { days[i] = route.slice(k, k + n); k += n; });
      return days;
    }
    const per = Math.max(1, Math.ceil(route.length / nDays));
    route.forEach((p, i) => days[Math.min(nDays - 1, Math.floor(i / per))].push(p));
    return days;
  }

  /* ---------- flights ---------- */
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const pad = n => String(n).padStart(2, '0');
  const isoDay = (y, m, d) => { const dt = new Date(Date.UTC(+y, +m - 1, +d)); return dt.getUTCMonth() === +m - 1 && dt.getUTCDate() === +d && +y >= 2000 && +y <= 2100 ? `${y}-${pad(m)}-${pad(d)}` : null; };
  const nextDay = iso => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
  // Booking emails, calendar (.ics) files or short notes ("JL44 LHR → HND 12/03/2027 19:00 – 15:05") to flight legs.
  // Times are as written (local time at each airport, as airlines print them). People check them before saving.
  function parseFlights(text) {
    let t = String(text || '').slice(0, 50000).replace(/\r/g, '');
    t = t.replace(/^DT(START|END)[^:\n]*:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})\d*Z?$/gm, (_, k, y, m, d, h, mi) => ` ${y}-${m}-${d} ${h}:${mi} `);
    const ev = [], add = (re, fn) => { let m; re.lastIndex = 0; while ((m = re.exec(t))) { const v = fn(m); if (v) ev.push({ at: m.index, ...v }); } };
    add(/\(([A-Z]{3})\)[^()\n]{0,80}?(?:\n[^()\n]{0,40})?\(([A-Z]{3})\)/g, m => ({ pair: [m[1], m[2]] }));
    add(/\b([A-Z]{3})\s*(?:→|->|–|—|-|to)\s*([A-Z]{3})\b/g, m => ({ pair: [m[1], m[2]] }));
    add(/\b(\d{4})-(\d{2})-(\d{2})\b/g, m => ({ date: isoDay(m[1], m[2], m[3]) }));
    add(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, m => ({ date: isoDay(m[3], m[2], m[1]) }));
    add(/\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})\b/gi, m => ({ date: isoDay(m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, m[1]) }));
    add(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/gi, m => ({ date: isoDay(m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, m[2]) }));
    add(/\b([01]?\d|2[0-3])[:h]([0-5]\d)\s*(am|pm)?\b/gi, m => { let h = +m[1]; const ap = (m[3] || '').toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; return { time: `${pad(h)}:${m[2]}` }; });
    add(/\b([A-Z][A-Z0-9]|[A-Z0-9][A-Z])\s?(\d{1,4})\b(?!\s*(?:[:\/]|kg|min))/g, m => /^\d+$/.test(m[1]) ? null : ({ flight: `${m[1]} ${m[2]}` }));
    ev.sort((a, b) => a.at - b.at);
    const pairs = ev.filter(e => e.pair && e.pair[0] !== e.pair[1]).filter((e, i, all) => !all.some((o, j) => j < i && Math.abs(o.at - e.at) < 3));
    return pairs.slice(0, 12).map((p, i) => {
      const prev = i ? pairs[i - 1].at : -1, next = i + 1 < pairs.length ? pairs[i + 1].at : Infinity, after = ev.filter(e => e.at > p.at && e.at < next);
      const dates = after.filter(e => e.date).map(e => e.date), times = after.filter(e => e.time).map(e => e.time);
      const fl = (ev.filter(e => e.flight && e.at > prev && e.at < p.at).pop() || after.find(e => e.flight) || {}).flight;
      const seg = { from: p.pair[0], to: p.pair[1] };
      if (fl) seg.flight = fl;
      if (dates[0]) seg.depDate = dates[0];
      if (times[0]) seg.depTime = times[0];
      if (dates[0]) seg.arrDate = dates[1] || (times[1] && times[1] < times[0] ? nextDay(dates[0]) : dates[0]);
      if (times[1]) seg.arrTime = times[1];
      return seg;
    });
  }
  const codesOf = (ids, airports) => new Set(ids.flatMap(id => (airports[id] || []).map(a => a[0])));
  // The flight into the trip (lands at one of its cities) and the flight out (leaves from one).
  function pickFlights(segs, cityIds, airports) {
    const ours = codesOf(cityIds, airports), out = {};
    const a = segs.find(s => ours.has(s.to)), d = segs.slice().reverse().find(s => ours.has(s.from) && s !== a);
    if (a) out.arr = { code: a.to, date: a.arrDate || '', time: a.arrTime || '', flight: a.flight || '' };
    if (d) out.dep = { code: d.from, date: d.depDate || '', time: d.depTime || '', flight: d.flight || '' };
    ['arr', 'dep'].forEach(k => { if (out[k]) Object.keys(out[k]).forEach(f => { if (!out[k][f]) delete out[k][f]; }); });
    return out;
  }
  function cleanFlights(f) {
    if (!f || typeof f !== 'object') return null; const out = {};
    ['arr', 'dep'].forEach(k => { const x = f[k]; if (!x || typeof x !== 'object') return; const o = {}, code = String(x.code || '').trim().toUpperCase();
      if (/^[A-Z]{3}$/.test(code)) o.code = code;
      if (/^\d{4}-\d{2}-\d{2}$/.test(x.date) && isoDay(...x.date.split('-'))) o.date = x.date;
      if (/^([01]\d|2[0-3]):[0-5]\d$/.test(x.time)) o.time = x.time;
      const fl = String(x.flight || '').trim().toUpperCase(); if (/^[A-Z0-9]{2}\s?\d{1,4}$/.test(fl)) o.flight = fl;
      if (Object.keys(o).length) out[k] = o; });
    return Object.keys(out).length ? out : null;
  }
  function airportOf(code, airports) {
    for (const [city, list] of Object.entries(airports || {})) { const a = list.find(x => x[0] === code); if (a) return { code, name: a[1], lat: a[2], lon: a[3], city }; }
    return null;
  }
  // Share of a normal sightseeing day (9:30 to 21:00) left after landing (an hour to get out, ~45 min into town) or before flying (at the airport 2½ hours before, ~45 min there).
  const DAY_START = 570, DAY_END = 1260, mm = t => { const m = /^(\d{2}):(\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const arrivalStart = t => mm(t) === null ? null : mm(t) + 105, departureEnd = t => mm(t) === null ? null : mm(t) - 195;
  function dayCaps(nDays, f) {
    const caps = Array(nDays).fill(1), cap = (a, b) => Math.round(Math.max(0, Math.min(1, (b - a) / (DAY_END - DAY_START))) * 100) / 100;
    if (!f) return caps;
    const s = f.arr && arrivalStart(f.arr.time), e = f.dep && departureEnd(f.dep.time);
    if (s !== null && s !== undefined) caps[0] = cap(Math.max(DAY_START, s), DAY_END);
    if (e !== null && e !== undefined) caps[nDays - 1] = Math.min(caps[nDays - 1], cap(nDays === 1 && s ? Math.max(DAY_START, s) : DAY_START, Math.min(DAY_END, e)));
    return caps;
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

  // Every level has its own title; past the last one you stay a Legend.
  const TITLES = ['Day tripper', 'Nomad', 'Drifter', 'Rambler', 'Wayfarer', 'Pathfinder', 'Explorer', 'Voyager', 'Trailblazer', 'Adventurer', 'Pilgrim', 'Seeker', 'Globetrotter', 'Wanderer', 'Navigator', 'Mystic Wanderer', 'Sage of the Road', 'Dreamwalker', 'Star Voyager', 'Legend'];
  const tierFor = lv => { const n = Math.min(TITLES.length, Math.max(1, Math.floor(lv) || 1)); return { min: n, name: TITLES[n - 1] }; };

  // What a check-in earned: points gained, levels before and after, and a new title if one was reached.
  function levelGain(before, after) {
    const a = levelInfo(Math.max(0, before)), b = levelInfo(Math.max(0, before, after)), ta = tierFor(a.level), tb = tierFor(b.level);
    return { gained: Math.max(0, after - before), points: Math.max(0, before, after), before: a, after: b, up: b.level > a.level, newTier: tb.name !== ta.name ? tb.name : null };
  }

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

  // Who can see a photo: 'all' (every Traveller user, on the place's card), 'pub' (friends, on your profile) or 'priv' (only you).
  const photoLevel = p => p && p.all ? 'all' : p && p.pub ? 'pub' : 'priv';
  const photoFolder = level => level === 'all' ? 'everyone' : level === 'pub' ? 'public' : 'private';
  const movePath = (path, level) => String(path).replace(/\/(public|private|everyone)\//, '/' + photoFolder(level) + '/');
  // Profile: one card per place, with all its photos.
  function placeGroups(pics) {
    const out = [], by = new Map();
    pics.forEach(p => { const k = p.place + '|' + p.city; let g = by.get(k);
      if (!g) { g = { place: p.place, city: p.city, kind: p.kind, rating: p.rating || 0, srcs: [] }; by.set(k, g); out.push(g); }
      g.srcs.push(p.src); g.rating = Math.max(g.rating, p.rating || 0); });
    return out;
  }
  // Shared places database: average rating, how many rated, and public photos, by place key.
  const PUBLIC_PHOTO = /^[0-9a-f-]{36}\/everyone\/[A-Za-z0-9-]{1,64}\.(jpg|jpeg|png|gif|webp)$/;
  const LOCAL_PHOTO = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/; // Claude version: photos kept in the browser
  function cleanPlaceInfo(rows) {
    const out = {};
    (Array.isArray(rows) ? rows : []).forEach(r => {
      if (!r || !/^[a-z0-9]{1,80}$/.test(r.name_key)) return;
      const v = Number(r.rating), n = Math.max(0, Math.round(Number(r.ratings) || 0)), ok = v >= 1 && v <= 5 && n > 0;
      const paid = Number(r.paid), pn = Math.round(Number(r.paid_n) || 0), paidOk = r.paid != null && paid >= 0 && paid <= 5000 && pn >= 2;
      out[r.name_key] = { rating: ok ? Math.round(v * 10) / 10 : 0, n: ok ? n : 0, ...(paidOk ? { paid: Math.round(paid), paidN: pn } : {}),
        photos: (Array.isArray(r.photos) ? r.photos : []).filter(p => p && (PUBLIC_PHOTO.test(p.path) || LOCAL_PHOTO.test(p.src))).slice(0, 10)
          .map(p => ({ ...(PUBLIC_PHOTO.test(p.path) ? { id: p.id, path: p.path } : { id: p.id, src: p.src }), ...(p.mine === true ? { mine: true } : {}) })) };
    });
    return out;
  }
  // Some places run several workshops. Each place keeps a short list (name plus its own https link); a traveller ticks the ones
  // they want, and every ticked workshop becomes its own card in the itinerary.
  const WS_MAX = 12, wsKey = w => placeKey(w.name).slice(0, 40);
  function cleanWorkshops(list) {
    const out = [], seen = new Set();
    (Array.isArray(list) ? list : []).forEach(w => {
      if (!w || typeof w !== 'object') return;
      const name = clip(w.name, 80), key = name && placeKey(name);
      if (!key || /[<>]/.test(name) || seen.has(key)) return; seen.add(key);
      const url = clip(w.url, 300);
      out.push(/^https:\/\/[^\s<>"']+$/i.test(url) ? { name, url } : { name });
    });
    return out.slice(0, WS_MAX);
  }
  // Each workshop is voted for like a place (vote id = place id + workshop key). It joins the plan when half the group wants it.
  const workshopVoteId = (id, w) => `${id}~${wsKey(w)}`.slice(0, 60);
  function chosenWorkshops(options, votes, size) {
    const out = {};
    (options || []).forEach(o => { const ks = (o.workshops || []).filter(w => { const n = ((votes || {})[workshopVoteId(o.id, w)] || []).length; return size < 2 ? n > 0 : majority(n, size); }).map(wsKey);
      if (ks.length) out[o.id] = ks; });
    return out;
  }
  // Rebuild the days so each place with ticked workshops shows one card per workshop. Cards already in the plan (even moved to
  // another day) stay put; unticked ones go; new ones join the place's card. With nothing ticked the place is one card again.
  function withWorkshops(days, options, chosen, removed) {
    const by = new Map((options || []).map(o => [o.id, o])), gone = new Set(removed || []), ch = chosen || {};
    const picked = o => (o.workshops || []).filter(w => (ch[o.id] || []).includes(wsKey(w)));
    const placed = new Set((days || []).flat().filter(x => x.base).map(x => x.id)), plain = new Set(), done = new Set();
    const addNew = (o, sel, out) => sel.forEach(w => { const id = `${o.id}~${wsKey(w)}`; if (placed.has(id) || gone.has(id)) return; placed.add(id);
      out.push({ ...o, id, base: o.id, name: w.name, blurb: `At ${o.name}`, workshops: undefined, book: w.url || o.book }); });
    return (days || []).map(d => { const out = [];
      d.forEach(x => {
        const o = by.get(x.base || x.id), sel = o && (o.workshops || []).length ? picked(o) : null;
        if (!sel) { out.push(x); return; }
        if (!sel.length) { if (!x.base) out.push(x); else if (!plain.has(o.id)) { plain.add(o.id); out.push(o); } return; }
        if (x.base && sel.some(w => `${o.id}~${wsKey(w)}` === x.id)) out.push(x);
        if (!done.has(o.id)) { done.add(o.id); addNew(o, sel, out); }
      });
      return out; });
  }
  // Rest stops: "Back to accommodation", "Stay in accommodation", "Free time" and "Visiting family". They sit in the day like a stop (so travel and times work),
  // but they aren't places: no price, no points, no reviews, no photos, never shared to the places database.
  const REST_NAMES = { back: 'Back to accommodation', stay: 'Stay in accommodation', free: 'Free time', family: 'Visiting family' };
  const isRest = x => !!x && typeof x === 'object' && (x.rest === true || x.kind === 'rest');
  const reviewable = x => !!x && typeof x === 'object' && !isRest(x);
  // Length of stay in minutes from a start and an end time (minutes after midnight): to the nearest 15, 15 min to 12 hrs. null unless the end is after the start.
  function endToDur(start, end) {
    if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start) return null;
    return Math.min(720, Math.max(15, Math.round((end - start) / 15) * 15));
  }
  // Re-planning around rest days. Rest stops last 2 hrs unless timed. A day more than 90% rest (accommodation, free time, family) is
  // locked: neither the built-in planner nor Claude may put anything on it. Other days with rest stops keep them and take fewer activities.
  const REST_MINS = 120, LOCK_ABOVE = 0.9;
  function restShare(day, win, timesI) {
    const len = Array.isArray(win) ? win[1] - win[0] : 0; if (!(len > 0)) return 0;
    const mins = (day || []).filter(isRest).reduce((a, x) => { const d = timesI && timesI[x.id] && Number.isFinite(timesI[x.id].dur) ? timesI[x.id].dur : REST_MINS; return a + Math.max(0, d); }, 0);
    return Math.min(1, mins / len);
  }
  const dayWin = (times, di, defWin) => (times && times.d && Array.isArray(times.d[di]) ? times.d[di] : defWin);
  // Days the user locked (times.k) are locked too, whatever is on them.
  function lockedDays(days, times, defWin) {
    const mine = new Set(times && Array.isArray(times.k) ? times.k : []);
    return (days || []).map((d, di) => mine.has(di) || restShare(d, dayWin(times, di, defWin), times && times.i) > LOCK_ABOVE);
  }
  // Whatever re-plans, reorders or adds: a locked day always comes back exactly as it was.
  const restoreLocked = (before, after, locked) => (after || []).map((d, di) => locked && locked[di] && (before || [])[di] ? before[di].slice() : d);
  // Locks or unlocks a day; returns new times, the input is untouched.
  function toggleLock(times, di) {
    const out = { ...(times || { d: {}, i: {} }) }, k = new Set(out.k || []); k.has(di) ? k.delete(di) : k.add(di);
    if (k.size) out.k = [...k].sort((a, z) => a - z); else delete out.k;
    return out;
  }
  // Per-activity flags live in times.i[id]: lock (a re-plan keeps it on its day and place) and opt (optional, can be skipped).
  const isPinned = (times, id) => !!(times && times.i && times.i[id] && times.i[id].lock);
  const isOptional = (times, id) => !!(times && times.i && times.i[id] && times.i[id].opt);
  function toggleItem(times, id, flag) {
    if (flag !== 'lock' && flag !== 'opt') throw new Error('Unknown flag');
    const out = { ...(times || {}), d: { ...((times && times.d) || {}) }, i: { ...((times && times.i) || {}) } }, e = { ...(out.i[id] || {}) };
    if (e[flag]) delete e[flag]; else e[flag] = true;
    if (Object.keys(e).length) out.i[id] = e; else delete out.i[id];
    return out;
  }
  // Ids of the stops on locked days, so a re-plan does not place them a second time.
  const keptOnLocked = (days, locked) => new Set((days || []).flatMap((d, di) => locked && locked[di] ? d.map(x => x.id) : []));
  // A rest stop remembers the stop it came after (null if it was first). Re-planning puts it straight after that stop wherever
  // the stop lands; if the stop is gone it stays on its own day (first if it had no stop before it, otherwise last).
  function restEntries(days) {
    return (days || []).map((d, di) => { const out = []; let prev = null; (d || []).forEach(x => { if (isRest(x)) out.push({ item: x, after: prev, day: di }); else prev = x.id; }); return out; });
  }
  // planned: days of non-rest stops. entries: restEntries(...) of the original days, flattened. Returns days with the rest stops put back.
  function placeRest(planned, entries) {
    const here = new Set((planned || []).flat().map(x => x.id)), by = {};
    entries.forEach(e => { if (e.after != null && here.has(e.after)) (by[e.after] = by[e.after] || []).push(e.item); });
    return (planned || []).map((d, di) => {
      const out = entries.filter(e => e.day === di && e.after == null).map(e => e.item);
      d.forEach(x => { out.push(x); (by[x.id] || []).forEach(r => out.push(r)); });
      entries.filter(e => e.day === di && e.after != null && !here.has(e.after)).forEach(e => out.push(e.item));
      return out;
    });
  }
  // Splits days for a re-plan: the stops that may move (pool), the rest stops to put back (rest), which days are locked, and
  // each day's share of the usual planning weight (caps: 0 when locked, less when it has rest stops).
  function replanSplit(days, times, defWin, caps) {
    const locked = lockedDays(days, times, defWin), pool = [], all = restEntries(days), pins = [], pinned = new Set();
    const outCaps = (days || []).map((d, di) => {
      if (!locked[di]) (d || []).forEach((x, idx) => { if (isRest(x)) return; if (isPinned(times, x.id)) { pins.push({ di, idx, item: x }); pinned.add(x.id); } else pool.push(x); });
      const base = Array.isArray(caps) && Number.isFinite(caps[di]) ? caps[di] : 1;
      return locked[di] ? 0 : Math.round(base * (1 - restShare(d, dayWin(times, di, defWin), times && times.i)) * 100) / 100;
    });
    return { locked, pool, pins, pinned, rest: all.map((e, di) => locked[di] ? [] : e), caps: outCaps };
  }
  // Puts rest stops back after the stops they followed, and locked days back exactly as they were.
  function joinRest(planned, split, original) {
    const placed = placeRest((original || []).map((_, di) => (planned || [])[di] || []), split.rest.flat());
    return (original || []).map((d, di) => split.locked[di] ? d.slice() : putPins(placed[di], (split.pins || []).filter(p => p.di === di)));
  }
  // Puts locked activities back at their old position on their day (or the end if the day is now shorter).
  const putPins = (list, pins) => { const out = list.slice(); pins.slice().sort((a, z) => a.idx - z.idx).forEach(p => out.splice(Math.min(p.idx, out.length), 0, p.item)); return out; };
  // Orders a day's stops by distance from the stay; each rest stop stays right after the stop it followed.
  function routeKeepRest(base, items) {
    const ent = restEntries([items])[0].map(e => ({ ...e, day: 0 }));
    return placeRest([routeFrom(base, items.filter(x => !isRest(x)))], ent)[0];
  }
  // Turns Claude's reordering (which never saw rest stops or locked days) into a full order for arrangeDays. Throws if it broke the rules.
  function refineOrder(days, order, locked, pinned) {
    const pin = pinned instanceof Set ? pinned : new Set();
    if (!Array.isArray(order) || order.length !== (days || []).length || !order.every(Array.isArray)) throw new Error('The itinerary has changed. Reload to see the latest.');
    const mine = (days || []).flatMap((d, di) => locked && locked[di] ? [] : d.filter(x => !isRest(x) && !pin.has(x.id)).map(x => x.id)), want = order.flat();
    if (order.some((d, di) => locked && locked[di] && d.length)) throw new Error('Claude can’t plan on a locked day.');
    if (want.length !== mine.length || new Set(want).size !== want.length || !want.every(id => mine.includes(id))) throw new Error('Stops can only be moved.');
    const entries = restEntries(days.map((d, di) => locked && locked[di] ? [] : d)).flat(), placed = placeRest(order.map(d => d.map(id => ({ id }))), entries).map(d => d.map(x => x.id));
    return days.map((d, di) => locked && locked[di] ? d.map(x => x.id) : putPins(placed[di], d.flatMap((x, idx) => pin.has(x.id) && !isRest(x) ? [{ idx, item: x.id }] : [])));
  }
  // Overloaded days. dayEnd estimates when a day finishes (straight-line travel from the stay, 90 min a stop, 2 hrs a rest stop, a set
  // start time kept). shedOverrun moves stops off any day that runs 45+ minutes past its limit onto other days of the same city.
  const OVERRUN_MINS = 45;
  function dayEnd(day, base, win, mode, timesI) {
    const t = timesI || {}, d = day || [];
    const items = d.map(x => ({ ...(isRest(x) ? { dur: REST_MINS } : {}), ...(t[x.id] || {}) }));
    const legMins = d.map((x, i) => { const from = i ? d[i - 1] : base; return from && isFinite(from.lat) && isFinite(x.lat) ? travelMins(km(from, x), mode) : 0; });
    return dayTimes(legMins, items, win[0], win[1], 0).end;
  }
  // o: bases, wins and plan (the stop/city id) per day; mode; timesI; locked and frozen (past) days per day, never touched; canGo(x, day).
  // A rest stop moves with the stop it followed; rest stops alone and stops with a start time you set never move. Returns { days, moved }.
  function shedOverrun(days, o) {
    const out = (days || []).map(d => d.slice()), n = out.length, timesI = o.timesI || {}, th = o.threshold || OVERRUN_MINS;
    const blocked = di => !!((o.locked && o.locked[di]) || (o.frozen && o.frozen[di])), fixed = x => !!(timesI[x.id] && Number.isInteger(timesI[x.id].at));
    const over = (day, di) => dayEnd(day, o.bases[di], o.wins[di], o.mode, timesI) - o.wins[di][1];
    let moved = 0, guard = 0;
    for (let di = 0; di < n; di++) {
      if (blocked(di)) continue;
      while (over(out[di], di) >= th && guard++ < 500) {
        let idx = -1; for (let i = out[di].length - 1; i >= 0; i--) { const x = out[di][i]; if (!isRest(x) && !fixed(x)) { idx = i; break; } }
        if (idx < 0) break;
        let j = idx + 1; while (j < out[di].length && isRest(out[di][j])) j++;
        const block = out[di].slice(idx, j); let best = null;
        for (let t = 0; t < n; t++) {
          if (t === di || blocked(t) || o.plan[t] !== o.plan[di] || (o.canGo && !o.canGo(block[0], t))) continue;
          for (let p = 0; p <= out[t].length; p++) {
            if (p < out[t].length && isRest(out[t][p])) continue; // never split a stop from the rest stop after it
            const e = over([...out[t].slice(0, p), ...block, ...out[t].slice(p)], t);
            if (e < th && (!best || e < best.e)) best = { t, p, e };
          }
        }
        if (!best) break;
        out[di].splice(idx, j - idx); out[best.t].splice(best.p, 0, ...block); moved++;
      }
    }
    return { days: out, moved };
  }
  // A place's rating for its card: the average of every traveller's rating (the database averages them, one rating per traveller) and how many.
  function ratingView(info) {
    const v = info && Number(info.rating), n = info && Math.round(Number(info.n));
    if (!(v >= 1 && v <= 5) || !(n > 0)) return null;
    return { avg: Math.round(v * 10) / 10, n, text: v.toFixed(1).replace(/^(\d)\.(\d)\d*$/, '$1.$2'), label: `Rated ${(Math.round(v * 10) / 10).toFixed(1)} out of 5 by ${n} traveller${n === 1 ? '' : 's'}` };
  }
  function restStop(type, base, usedIds) {
    if (!Object.prototype.hasOwnProperty.call(REST_NAMES, type) || !base || !isFinite(base.lat) || !isFinite(base.lon) || typeof base.lat !== 'number' || typeof base.lon !== 'number') return null;
    const used = new Set(usedIds || []); let n = 1; while (used.has('rest-' + type + '-' + n)) n++;
    return { id: 'rest-' + type + '-' + n, name: REST_NAMES[type], kind: 'rest', rest: true, lat: base.lat, lon: base.lon };
  }
  const ITEM_KEYS = ['id', 'name', 'kind', 'lat', 'lon', 'blurb', 'rating', 'cost', 'where', 'source', 'exact', 'spend', 'sig', 'base', 'rest'];
  // Real places from an itinerary, as rows for the places database (at most 60, one per city and name).
  // skip: names of placeholder suggestions that are not real places.
  function placeRows(items, cityOf, skip) {
    const out = [], seen = new Set();
    (items || []).forEach(x => {
      if (!x || isRest(x) || x.src !== 'rec' || (skip && skip.has(x.name)) || !isFinite(x.lat) || !isFinite(x.lon) || typeof x.lat !== 'number' || Math.abs(x.lat) > 90 || Math.abs(x.lon) > 180) return;
      const city_id = cityOf(x), name = String(x.name || '').trim().slice(0, 80), name_key = placeKey(name).slice(0, 80);
      if (!/^[a-z]{2,20}$/.test(city_id || '') || !name_key || seen.has(city_id + '|' + name_key)) return; seen.add(city_id + '|' + name_key);
      const url = x.source && /^https:\/\/[^\s<>"']{1,290}$/.test(x.source[1]) ? x.source[1] : undefined;
      out.push({ city_id, name, name_key, kind: WORD_KINDS.includes(x.kind) ? x.kind : 'activity', lat: x.lat, lon: x.lon,
        ...(url ? { url } : {}), ...(x.cost ? { cost: String(x.cost).slice(0, 30) } : {}), ...(x.where ? { area: String(x.where).slice(0, 60) } : {}), ...(x.blurb ? { note: String(x.blurb).slice(0, 120) } : {}) });
    });
    return out.slice(0, 60);
  }
  // Suggestions from /api/places in a saved itinerary, as /api/save-places wants them: the exact tuple the server signed.
  function signedRows(items, cityOf, skip) {
    const out = [], seen = new Set();
    (items || []).forEach(x => {
      if (!x || typeof x.sig !== 'string' || !/^[0-9a-f]{32}$/.test(x.sig) || (skip && skip.has(x.name))) return;
      const c = cityOf(x), k = c + '|' + placeKey(String(x.name || ''));
      if (!/^[a-z]{2,20}$/.test(c || '') || seen.has(k)) return; seen.add(k);
      out.push({ c, p: [x.name, x.kind, x.lat, x.lon, x.blurb === undefined ? '' : x.blurb, x.source || null, x.cost || null], s: x.sig });
    });
    return out.slice(0, 60);
  }
  // Live group updates: when a friend changes the open trip, reload it now, once the traveller stops typing or saving, or not at all.
  function liveRefresh({ hasTrip, view, hidden, editing, saving }) {
    if (!hasTrip || (view !== 'options' && view !== 'itinerary')) return 'skip';
    return hidden || editing || saving ? 'later' : 'now';
  }
  const packDays = days => days && days.map(d => d.map(x => {
    const o = {};
    ITEM_KEYS.forEach(k => { if (x[k] !== undefined) o[k] = x[k]; });
    if (x.photos) o.photos = x.photos.filter(p => p.path && !p.row).map(p => (p.all ? { path: p.path, pub: true, all: true } : { path: p.path, pub: !!p.pub }));
    return o;
  }));

  // start is YYYY-MM-DD; a trip covers start .. start + nights (departure day)
  function tripPhase(start, nights, today) {
    const [y, m, d] = start.split('-').map(Number), s = new Date(y, m - 1, d), e = new Date(y, m - 1, d + nights);
    return today < s ? 'upcoming' : today > e ? 'past' : 'ongoing';
  }
  // The home page's "Happening now" card: only a trip you are on, never a friend's trip you can see but are not part of.
  const happeningNow = (trips, mine) => trips.find(t => t.phase === 'ongoing' && mine(t)) || null;

  // Multi-stop and day trips: a trip is a list of stops [{id, nights}]. Each stop gets one day per night, the last stop one more.
  const planStops = stops => stops.flatMap((s, i) => Array(Math.max(1, s.nights) + (i === stops.length - 1 && s.nights > 0 ? 1 : 0)).fill(s.id));
  // New trip length: the last stop gains or loses nights; earlier stops keep at least one night each.
  function fitNights(stops, total) {
    const out = stops.map(s => ({ ...s })), min = out.length > 1 ? 1 : 0; let left = Math.max(min * out.length, Math.round(total)) - out.reduce((a, s) => a + s.nights, 0);
    for (let i = out.length - 1; i >= 0 && left !== 0; i--) { const n = Math.max(min, out[i].nights + left); left -= n - out[i].nights; out[i].nights = n; if (left > 0) break; }
    return out;
  }
  // Re-fit planned days to new stop lengths: each stop keeps its days in order, extra days are empty, and stops on days that no longer exist come back.
  function resizeDays(oldStops, days, newStops) {
    if (!days) return { days: null, dropped: [] };
    const oldPlan = planStops(oldStops), newPlan = planStops(newStops), by = {}, dropped = [];
    oldPlan.forEach((id, i) => (by[id] = by[id] || []).push(days[i] || []));
    const used = {}; const out = newPlan.map(id => { const k = used[id] = (used[id] || 0) + 1; return ((by[id] || [])[k - 1] || []).slice(); });
    Object.keys(by).forEach(id => by[id].slice(used[id] || 0).forEach(d => dropped.push(...d)));
    return { days: out, dropped };
  }
  const stopOf = o => { const m = /^([a-z]{2,20})-\d+$/.exec(o.id); return m ? m[1] : null; };
  function buildStops(picks, stops, caps) {
    const plan = planStops(stops), ids = stops.map(s => s.id);
    return stops.flatMap(s => { const at = plan.map((x, i) => x === s.id ? i : -1).filter(i => i >= 0);
      return buildItinerary(picks.filter(p => (ids.includes(stopOf(p)) ? stopOf(p) : ids[0]) === s.id), at.length, caps ? at.map(i => caps[i]) : undefined); });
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

  // Globe zoom: shared limits for the wheel, pinch and +/- buttons.
  const ZOOM = { min: 0.8, max: 4, step: 1.35 };
  const zoomBy = (z, f) => { const n = Number.isFinite(z) ? z : 1, k = Number.isFinite(f) && f > 0 ? f : 1; return Math.min(ZOOM.max, Math.max(ZOOM.min, n * k)); };
  const wheelFactor = dy => Number.isFinite(dy) ? Math.min(1.25, Math.max(0.8, Math.exp(-dy * 0.0015))) : 1;

  // ---------- links ----------
  const mapsUrl = (name, city) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(city ? `${name}, ${city}` : name);

  const SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'rebrand.ly', 'cutt.ly', 'shorturl.at', 'tiny.cc', 'rb.gy', 't.ly', 'lnkd.in'];
  const LISTINGS = LINK_HOSTS.concat(['booking.com', 'getyourguide.com', 'viator.com', 'airbnb.com', 'yelp.com', 'facebook.com', 'instagram.com', 'klook.com', 'opentable.com', 'thefork.com', 'foursquare.com']);
  const GENERIC_WORDS = new Set('the and museum museo musee restaurant cafe park garden gardens market bar hotel tour tours class classes workshop city gallery church temple beach house with from food'.split(' '));
  const onHost = (host, list) => list.some(h => host === h || host.endsWith('.' + h));

  // Quick checks that need no network. The live site also checks the page itself (api/check-link.js).
  function linkCheck(url, name) {
    const no = reason => ({ ok: false, reason });
    if (String(url).length > 500) return no('That link is too long.');
    let u; try { u = new URL(String(url).trim()); } catch (e) { return no('That isn’t a valid link. Paste the full web address.'); }
    if (u.protocol !== 'https:') return no('Use a secure link that starts with https://');
    if (u.username || u.password) return no('Links with a user name or password aren’t allowed.');
    if (u.port) return no('Links with a port number aren’t allowed.');
    const host = u.hostname.toLowerCase();
    if (/^[\d.]+$/.test(host) || host.includes(':') || host.startsWith('[') || !host.includes('.') || /\.(local|internal|localhost|lan)$/.test(host)) return no('Use a website’s web address, not a computer or IP address.');
    if (host !== 'maps.app.goo.gl' && onHost(host, SHORTENERS)) return no('Shortened links hide where they go. Paste the full link.');
    if (host.split('.').some(l => l.startsWith('xn--'))) return no('That web address uses unusual characters. Paste the official link instead.');
    const listing = onHost(host, LISTINGS), flat = host.replace(/[^a-z0-9]/g, ''), key = placeKey(name || '');
    const words = String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !GENERIC_WORDS.has(w));
    const official = !listing && ((key.length >= 4 && flat.includes(key)) || words.some(w => flat.includes(w)));
    return { ok: true, host, official, listing };
  }

  // ---------- website and booking links ----------
  // Sites that sell tickets, classes, tours or tables. A link to one of these is a booking page.
  const BOOK_HOSTS = ['getyourguide.com', 'viator.com', 'klook.com', 'tiqets.com', 'headout.com', 'civitatis.com', 'musement.com', 'kkday.com', 'fareharbor.com',
    'peek.com', 'bokun.io', 'rezdy.com', 'checkfront.com', 'bookeo.com', 'simplybook.me', 'eventbrite.com', 'eventbrite.co.uk', 'eventbrite.com.au', 'eventbrite.sg', 'ticketmaster.com',
    'opentable.com', 'opentable.co.uk', 'resy.com', 'sevenrooms.com', 'tablecheck.com', 'thefork.com', 'quandoo.com', 'exploretock.com', 'fresha.com', 'treatwell.co.uk', 'classpass.com'];
  const httpsUrl = (u, base) => { try { const x = base ? new URL(String(u), base) : new URL(String(u)); return x.protocol === 'https:' && !x.username && !x.password && !x.port ? x : null; } catch (e) { return null; } };
  function isBookingUrl(url) { const u = httpsUrl(url); if (!u) return false; const host = u.hostname.toLowerCase();
    if (onHost(host, ['airbnb.com', 'airbnb.co.uk'])) return /^\/experiences\//.test(u.pathname);
    return onHost(host, BOOK_HOSTS); }
  // The booking link on a place's own page: a link that says Book / Tickets / Reserve, or goes to a booking path, on the same site or on a booking site.
  const BOOK_TEXT = /\b(book(ing)?( now| online| tickets?| a (table|class|session|tour|spot))?|buy tickets?|get tickets?|tickets?|reserve|reservations?)\b/i;
  const BOOK_PATH = /\/(book|booking|bookings|tickets?|reserv\w*|billet\w*|entradas)(\/|$|[?#])/i;
  const siteOf = host => host.toLowerCase().replace(/^www\./, '').split('.').slice(-2).join('.');
  function findBookingLink(html, base) { const b = httpsUrl(base); if (!b) return null;
    const tags = String(html || '').match(/<a\b[^>]*\bhref\s*=\s*["'][^"']+["'][^>]*>[\s\S]*?<\/a>/gi) || []; let fallback = null;
    for (const tag of tags.slice(0, 400)) {
      const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)[1].replace(/&amp;/g, '&'), u = httpsUrl(href, b.href); if (!u) continue;
      const text = tag.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), own = siteOf(u.hostname) === siteOf(b.hostname);
      if (isBookingUrl(u.href)) return u.href;
      if (own && BOOK_TEXT.test(text)) return u.href;
      if (own && !fallback && BOOK_PATH.test(u.pathname + u.hash)) fallback = u.href; }
    return fallback; }
  // A place's links in the order people look for them: Map, Website, Book, then where the place came from.
  const WEB_LABEL = /^(Official site|Your link|Website|Looks official)/;
  function linkList(o, mapUrl) { const out = [{t:'map', label:'Map', url:mapUrl}], seen = new Set([mapUrl]);
    const add = (t, label, url) => { const u = httpsUrl(url); if (!u || seen.has(String(url))) return; seen.add(String(url)); out.push({t: t === 'book' || isBookingUrl(url) ? 'book' : t, label: t === 'book' || isBookingUrl(url) ? 'Book' : label, url:String(url)}); };
    const src = Array.isArray(o.source) ? o.source : null, srcWeb = src && WEB_LABEL.test(src[0]);
    add('web', 'Website', o.web); if (srcWeb) add('web', 'Website', src[1]);
    add('book', 'Book', o.book);
    if (src && !srcWeb) add('src', /^Shared link/.test(src[0]) ? 'Shared link' : 'Source: ' + src[0], src[1]);
    // Two Book links are one too many: keep the first.
    return out.filter((l, i) => l.t !== 'book' || out.findIndex(x => x.t === 'book') === i); }

  // ---------- importing places from files ----------
  const coordsFromUrl = url => {
    const m = /@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/.exec(url) || /[?&](?:q|ll|query)=(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/.exec(url);
    if (!m) return null;
    const lat = +m[1], lon = +m[2];
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
  };

  function parseCsv(text) {
    const t = String(text).replace(/^﻿/, ''), first = t.split('\n')[0];
    const sep = ['\t', ';', ','].map(c => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (q) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"' && cell === '') q = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(c => c.trim()));
  }

  const KIND_WORDS = [[/food|eat|restaurant|drink|cafe|café|bar/, 'food'], [/workshop|class|course|lesson/, 'workshop'], [/beauty|\bspa\b|salon|wellness|pamper|massage/, 'beauty'], [/shop|boutique|souvenir|market stall/, 'shopping'], [/sight|see|museum|landmark|culture/, 'sight'],
    [/nature|outdoor|park|garden|beach|hike/, 'nature'], [/activit|things to do|\bdo\b|experience/, 'activity']];
  const kindWord = s => { const v = String(s || '').toLowerCase().trim(); if (!v) return null; const m = KIND_WORDS.find(([re]) => re.test(v)); return m ? m[1] : null; };
  const clip = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);

  // A price in a line of text: "£25 per person", "15 EUR", "$10-20", "££" or "Free". Empty when there is none.
  const CUR = '(?:GBP|USD|EUR|JPY|AUD|CAD|CHF|THB|IDR|INR|MYR|SGD|HKD|NZD|KRW|CNY|VND|MXN|ZAR|AED|DKK|SEK|NOK|CZK|HUF|PLN|TRY|PHP|ISK|BRL|ILS|QAR|JOD)';
  const MONEY = new RegExp(`(?:[£$€¥₹₩฿]\\s?\\d[\\d.,]*(?:\\s?[-–]\\s?[£$€¥₹₩฿]?\\d[\\d.,]*)?|\\d[\\d.,]*(?:\\s?[-–]\\s?\\d[\\d.,]*)?\\s?${CUR}\\b|${CUR}\\s?\\d[\\d.,]*)(?:\\s(?:per|a|each)\\s(?:person|head|adult|night|ticket|hour|day|class)|\\s?pp\\b)?`, 'i');
  // Local signs and words travellers use (see listPrice, which turns these into "188 MYR").
  const LOCAL_MONEY = /(?:\bRM|\bRp\.?|₱|₺|₪|R\$|S\$|HK\$|NZ\$|A\$|US\$|Kč)\s?\d[\d.,]*|\d[\d.,]*\s?(?:RM|ringgit|rupiah|baht|yen|yuan|pesos?|rupees?|kr|kronor|kroner|zł|Kč|Ft|lira|dirhams?|euros?)\b/i;
  function costOf(text) {
    const t = String(text || ''), m = MONEY.exec(t) || LOCAL_MONEY.exec(t); if (m) return clip(m[0].trim(), 30);
    if (/\bfree\b/i.test(t)) return 'Free';
    const sym = /(?:^|[\s:])([£$€]{1,4})(?=\s|$)/.exec(t); return sym ? sym[1] : '';
  }
  const WORD_KINDS = ['food', 'sight', 'nature', 'activity', 'workshop', 'shopping', 'beauty'];
  // schema.org page types (from a website's structured data) to our kinds.
  function kindFromSchema(type) {
    const t = [].concat(type || []).join(' ').toLowerCase();
    if (/educationevent|course|workshop|class/.test(t)) return 'workshop';
    if (/dayspa|healthandbeauty|beautysalon|hairsalon|nailsalon|\bspa\b/.test(t)) return 'beauty';
    if (/restaurant|food|cafe|coffee|barorpub|\bbar\b|bakery|winery|brewery|distillery|icecream/.test(t)) return 'food';
    if (/museum|landmark|historical|touristattraction|church|placeofworship|monument|gallery|zoo|aquarium|theater|castle/.test(t)) return 'sight';
    if (/store|shoppingcenter|shop\b|outletmall|market\b/.test(t)) return 'shopping';
    if (/park|beach|garden|mountain|lake|natural|campground/.test(t)) return 'nature';
    if (/event|sportsactivity|amusementpark|entertainment|tour/.test(t)) return 'activity';
    return null;
  }
  // A place card from Claude or a web page: keep only known, short, safe fields.
  function cleanCard(o) {
    if (!o || typeof o !== 'object') return null; const name = clip(o.name, 80); if (!name) return null;
    const c = { name, kind: WORD_KINDS.includes(o.kind) ? o.kind : guessKind(name) }, url = clip(o.url, 500);
    [['cost', 30], ['where', 80]].forEach(([k, n]) => { const v = clip(o[k], n); if (v) c[k] = v; });
    if (/^https:\/\//i.test(url)) c.url = url;
    const note = clip(o.note, 80); if (note) c.note = note;
    const lat = Number(o.lat), lon = Number(o.lon);
    if (o.lat != null && o.lon != null && isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon)) { c.lat = lat; c.lon = lon; }
    return c;
  }

  // One tidy entry: name, plus a safe https link, a kind, a short note, cost, area and real coordinates when the file has them.
  function entry(o) {
    const name = clip(o.name, 80); if (!name) return null;
    const e = { name }, url = clip(o.url, 500), note = clip(o.note, 80), cost = costOf(o.cost) || clip(o.cost, 30), where = clip(o.where, 80);
    if (/^https:\/\//i.test(url)) e.url = url;
    if (note) e.note = note;
    if (cost) e.cost = cost;
    if (where) e.where = where;
    let lat = parseFloat(o.lat), lon = parseFloat(o.lon);
    if (!(isFinite(lat) && isFinite(lon)) && e.url) { const c = coordsFromUrl(e.url); if (c) { lat = c.lat; lon = c.lon; } }
    if (isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon)) { e.lat = lat; e.lon = lon; }
    e.kind = kindWord(o.kind) || guessKind(name);
    return e;
  }
  const uniq = (list, max = 50) => { const seen = new Set(), out = [];
    list.forEach(e => { if (!e || out.length >= max) return; const k = e.name.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(e); } }); return out; };

  const HEADS = [['name', /^(name|title|place|place ?name|venue|activity|attraction|what)$/], ['url', /url|link|website|web ?site|^web$/],
    ['kind', /^(type|kind|category|categories)$/], ['cost', /^(cost|costs|price|prices|fee|fees|budget|entry|tickets?)\b/], ['where', /^(address|location|area|where|neighbou?rhood|district)$/],
    ['note', /note|description|comment|details|why|tip/], ['lat', /^(lat|latitude)$/], ['lon', /^(lon|lng|long|longitude)$/]];
  const joinNote = (a, b) => [a, b].map(x => clip(x, 80)).filter(Boolean).join(' · ');
  // Rows with no name (a second line of notes, a price, an area) belong to the place above, not a new place.
  function foldInto(prev, o) {
    if (o.note) prev.note = joinNote(prev.note, o.note);
    ['cost', 'where', 'url', 'kind'].forEach(k => { if (o[k] && !clip(prev[k], 500)) prev[k] = o[k]; });
  }
  function parseRows(rows) {
    if (!rows.length) return [];
    const head = rows[0].map(c => String(c).toLowerCase().trim()), col = {};
    head.forEach((h, i) => { const f = HEADS.find(([k, re]) => col[k] === undefined && re.test(h)); if (f) col[f[0]] = i; });
    if (col.name === undefined && col.where !== undefined) { col.name = col.where; delete col.where; }
    if (col.name === undefined) return uniq(rows.map(r => entry({ name: r.find(c => String(c).trim()) })));
    const raw = [];
    rows.slice(1).forEach(r => { const o = {}; Object.keys(col).forEach(k => { o[k] = clip(r[col[k]], 500); });
      if (o.name) raw.push(o); else if (raw.length) foldInto(raw[raw.length - 1], o); });
    return uniq(raw.map(entry));
  }

  const unxml = s => String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const tag = (s, t) => { const m = new RegExp(`<${t}\\b[^>]*>([\\s\\S]*?)</${t}>`, 'i').exec(s); return m ? unxml(m[1]) : ''; };

  function fromJson(text) {
    let j; try { j = JSON.parse(text); } catch (e) { return []; }
    const feats = Array.isArray(j) ? j : (j && (j.features || j.places)) || [];
    return uniq(feats.map(f => { const p = (f && f.properties) || f || {}, loc = p.location || p.Location || {}, g = f && f.geometry && f.geometry.coordinates;
      return entry({ name: p.Title || p.title || p.name || loc.name || loc.Name, url: p['Google Maps URL'] || p.google_maps_url || p.url || p.website,
        note: loc.Address || loc.address || p.description || p.note, lat: Array.isArray(g) ? g[1] : p.lat, lon: Array.isArray(g) ? g[0] : p.lon }); }));
  }

  function fromXml(text) {
    const out = [];
    (String(text).match(/<Placemark\b[\s\S]*?<\/Placemark>/gi) || []).forEach(pm => {
      const c = tag(pm, 'coordinates').trim().split(/[\s,]+/);
      out.push(entry({ name: tag(pm, 'name'), note: tag(pm, 'description'), lon: c[0], lat: c[1] }));
    });
    (String(text).match(/<(wpt|rtept)\b[\s\S]*?<\/\1>/gi) || []).forEach(w => {
      const at = k => (new RegExp(`\\b${k}="([^"]+)"`).exec(w) || [])[1];
      out.push(entry({ name: tag(w, 'name'), note: tag(w, 'desc'), lat: at('lat'), lon: at('lon') }));
    });
    return uniq(out);
  }

  // Notes and documents: one place per line, "Name - note" splits, "Food:" headings set the kind, sentences are skipped.
  // "Cost: £25", "Address - 12 Via X", "Note: book ahead", "Website: https://…" or a bare "€8" add to the place above.
  const LABELS = [['cost', /^(cost|costs|price|prices|fee|fees|entry|tickets?|budget)\b\s*[:\-–—]?\s*(.+)$/i], ['where', /^(address|location|area|where|neighbou?rhood|district)\b\s*[:\-–—]\s*(.+)$/i],
    ['note', /^(notes?|tips?|comments?|why|hours|opening hours|open)\b\s*[:\-–—]\s*(.+)$/i], ['url', /^(website|web|site|link|url|booking|book)\b\s*[:\-–—]?\s*(https:\/\/\S+)$/i]];
  function detail(s, prev) {
    if (!prev) return false;
    for (const [k, re] of LABELS) { const m = re.exec(s); if (!m || !/\w/.test(m[2])) continue;
      if (k === 'cost' && !/[:\-–—]/.test(s.slice(m[1].length, m[1].length + 3)) && !costOf(m[2])) continue;
      const v = k === 'cost' ? (costOf(m[2]) || clip(m[2], 30)) : k === 'note' && /^(hours|opening|open)/i.test(m[1]) ? 'Open ' + m[2] : m[2];
      if (k === 'note') prev.note = joinNote(prev.note, v); else if (k === 'url') { if (!prev.url) prev.url = clip(v, 500).replace(/[.,;]+$/, ''); } else prev[k] = clip(v, k === 'cost' ? 30 : 80);
      return true; }
    // A bare link straight under a place is that place's link.
    if (/^https:\/\/\S+$/i.test(s) && !prev.url) { prev.url = clip(s, 500).replace(/[.,;]+$/, ''); const at = coordsFromUrl(prev.url); if (at && prev.lat === undefined) { prev.lat = at.lat; prev.lon = at.lon; } return true; }
    const c = costOf(s);
    if (c && /^([£$€¥₹₩฿₱₺₪]|\d|free\b|RM\s?\d|Rp\.?\s?\d|[A-Z]{1,2}\$)/i.test(s) && s.split(/\s+/).length <= 5) { prev.cost = c; return true; }
    return false;
  }
  function fromText(text) {
    const out = []; let section = null;
    String(text).split(/\r?\n/).forEach(line => {
      let s = line.trim().replace(/^([-•*▪◦]|\d+[.)])\s*/, ''); if (!s) return;
      if (detail(s, out[out.length - 1])) return;
      const link = /https:\/\/[^\s<>"')]+/i.exec(s);
      if (link) {
        const url = link[0].replace(/[.,;]+$/, ''), rest = s.replace(link[0], '').replace(/^(see|visit|book|website|link|at)\b:?/i, '').replace(/\b(for|to)\b.*$/i, '').replace(/[\s:–—-]+$/, '').trim();
        let name = rest && rest.split(/\s+/).length <= 6 ? rest : fromUrl(url);
        try { const h = new URL(url).hostname; if (name === h) name = h.replace(/^www\./, '').split('.').slice(0, -1).join(' ') || h; } catch (e) { /* kept as is */ }
        out.push(entry({ name, url, kind: section })); return;
      }
      if (/:$/.test(s) && s.length <= 40) { section = kindWord(s.slice(0, -1)); return; }
      if (/^(day|week|night)\s*\d+\b/i.test(s) || /^https?:/i.test(s)) return;
      const words = s.split(/\s+/).length;
      if (words > 12 || (words > 6 && /[.!?]$/.test(s))) return;
      const m = /^(.+?)(?:\s[-–—]\s|:\s|,\s|\t)(.+)$/.exec(s);
      out.push(entry({ name: m ? m[1] : s, note: m ? m[2] : '', kind: section }));
    });
    return uniq(out);
  }

  function parseFile(name, text) {
    const ext = (/\.([a-z0-9]+)$/i.exec(String(name)) || [])[1] || '';
    if (/^(csv|tsv)$/i.test(ext)) return parseRows(parseCsv(text));
    if (/^(json|geojson)$/i.test(ext)) return fromJson(text);
    if (/^(kml|gpx|xml)$/i.test(ext)) return fromXml(text);
    return fromText(text);
  }

  // Word and Excel files are zips of XML. These read just the text we need.
  const docxText = xml => String(xml).split(/<\/w:p>/).map(p => {
    const t = (p.match(/<w:t\b[^>]*>[\s\S]*?<\/w:t>|<w:tab\/>/g) || []).map(x => x === '<w:tab/>' ? '\t' : unxml(x.replace(/^<w:t\b[^>]*>|<\/w:t>$/g, ''))).join('').trim();
    return t && /<w:pStyle w:val="(Heading|Title|Subtitle)/i.test(p) && !t.endsWith(':') ? t + ':' : t; }).filter(Boolean).join('\n');

  function xlsxRows(sharedXml, sheetXml) {
    const shared = (String(sharedXml || '').match(/<si\b[\s\S]*?<\/si>/g) || []).map(si => (si.match(/<t\b[^>]*>[\s\S]*?<\/t>/g) || []).map(t => unxml(t.replace(/^<t\b[^>]*>|<\/t>$/g, ''))).join(''));
    const colNum = ref => [...(/^[A-Z]+/.exec(ref) || [''])[0]].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    return (String(sheetXml).match(/<row\b[\s\S]*?<\/row>/g) || []).map(r => {
      const row = []; let next = 0;
      (r.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []).forEach(c => {
        const ref = (/\br="([A-Z]+\d+)"/.exec(c) || [])[1], t = (/\bt="(\w+)"/.exec(c) || [])[1], i = ref ? colNum(ref) : next;
        const v = t === 'inlineStr' ? tag(c, 'is') : (/<v>([\s\S]*?)<\/v>/.exec(c) || [])[1];
        while (row.length < i) row.push('');
        row[i] = v === undefined ? '' : t === 's' ? (shared[+v] || '') : unxml(String(v).trim()); next = i + 1;
      });
      return row;
    }).filter(r => r.some(c => c));
  }

  // Reads named files from a zip. inflate(u8) must return the raw-inflated bytes (DecompressionStream in browsers, zlib in tests).
  async function unzip(bytes, names, inflate, maxBytes = 2e7) {
    const b = bytes, u32 = i => (b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24) >>> 0, u16 = i => b[i] | b[i + 1] << 8;
    let end = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(i) === 0x06054b50) { end = i; break; }
    if (end < 0) throw new Error('Not a zip file');
    const out = {}, count = u16(end + 10);
    for (let n = 0, p = u32(end + 16); n < count && p + 46 <= b.length; n++) {
      if (u32(p) !== 0x02014b50) break;
      const method = u16(p + 10), size = u32(p + 20), full = u32(p + 24), nl = u16(p + 28), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)), off = u32(p + 42);
      p += 46 + nl + u16(p + 30) + u16(p + 32);
      if (!names.includes(name) || full > maxBytes) continue;
      const start = off + 30 + u16(off + 26) + u16(off + 28), data = b.subarray(start, start + size);
      const raw = method === 0 ? data : method === 8 ? await inflate(data) : null;
      if (raw && raw.length <= maxBytes) out[name] = new TextDecoder().decode(raw);
    }
    return out;
  }

  // ---------- getting between stops: time and rough cost ----------
  // Price tiers from typical 3 km taxi fares by city (priceoftravel.com world taxi prices and the Carspring taxi price index,
  // both 2017), raised about 30% for 2026. Fares are rough estimates in GBP, shown with "~".
  const TIERS_BY_COUNTRY = {
    1: 'India|Mexico|Morocco|Philippines|Malaysia|Tanzania|Indonesia|Vietnam|Thailand|Egypt|Nepal|Sri Lanka|Cambodia|South Africa|Turkey|Georgia|Ghana|Zimbabwe|Cuba|Argentina|Colombia',
    2: 'China|South Korea|Chile|Poland|Czechia|Hungary|Portugal|Croatia|Greece|Spain|Estonia|Taiwan|Singapore|United Arab Emirates|Qatar|Brazil|Jordan|Kenya|Peru|Mauritius|Maldives',
    3: 'Italy|Ireland|Canada|Australia|New Zealand|USA|Sweden|Belgium|Germany|Austria|Japan|United Kingdom|Netherlands|France|Finland|Denmark',
    4: 'Switzerland|Norway|Iceland',
  };
  const priceTier = country => +(Object.keys(TIERS_BY_COUNTRY).find(t => TIERS_BY_COUNTRY[t].split('|').includes(country)) || 2);
  // [taxi start, taxi per km, transit single ticket, bike-share ride] per tier, in GBP.
  const FARES = { 1: [0.8, 0.35, 0.4, 0.5], 2: [2.5, 0.9, 1.2, 1], 3: [4, 1.8, 2.5, 2], 4: [6, 3, 3.5, 3] };
  function legCost(dist, mode, tier) {
    const f = Array.isArray(tier) ? tier : FARES[tier] || FARES[2];
    if (!(dist > 0) || mode === 'walk') return 0;
    if (mode === 'car') return f[0] + f[1] * dist;
    if (mode === 'transit') return f[2];
    if (mode === 'cycle') return f[3];
    return 0;
  }
  // Rough spend per person (GBP) by kind of place and country price level 1 to 4, for budget checks only.
  // Meals not in the plan are counted per day. People's own prices in £ always win.
  const SPEND = { food: [5, 12, 25, 40], sight: [3, 8, 15, 22], activity: [8, 20, 35, 50], workshop: [15, 35, 60, 85], nature: [0, 2, 4, 6], shopping: [0, 0, 0, 0], beauty: [10, 25, 45, 70] };
  // Rough rates per £1 (December 2026), for showing estimates in the traveller's currency only.
  const CURRENCIES = { GBP: { s: '£', r: 1 }, EUR: { s: '€', r: 1.15 }, USD: { s: '$', r: 1.33 }, CAD: { s: 'C$', r: 1.85 }, AUD: { s: 'A$', r: 2.02 },
    NZD: { s: 'NZ$', r: 2.3 }, JPY: { s: '¥', r: 200 }, CNY: { s: 'CN¥', r: 9.6 }, HKD: { s: 'HK$', r: 10.4 }, SGD: { s: 'S$', r: 1.72 }, INR: { s: '₹', r: 115 },
    KRW: { s: '₩', r: 1850 }, THB: { s: '฿', r: 43 }, AED: { s: 'AED ', r: 4.9 }, CHF: { s: 'CHF ', r: 1.07 }, SEK: { s: 'SEK ', r: 12.7 }, NOK: { s: 'NOK ', r: 13.5 },
    DKK: { s: 'DKK ', r: 8.6 }, MXN: { s: 'MX$', r: 24.5 }, ZAR: { s: 'R', r: 24 },
    // ECB rates for £1 on 7 Dec 2026 (refreshed daily from /api/rates); QAR and JOD follow the US dollar (see PEGS).
    MYR: { s: 'RM', r: 5.41 }, IDR: { s: 'Rp', r: 23860 }, PHP: { s: '₱', r: 83.3 }, CZK: { s: 'CZK ', r: 29.1 }, HUF: { s: 'HUF ', r: 441 },
    PLN: { s: 'PLN ', r: 5.29 }, TRY: { s: '₺', r: 66.3 }, ISK: { s: 'ISK ', r: 164 }, BRL: { s: 'R$', r: 7.39 }, ILS: { s: '₪', r: 4.28 },
    QAR: { s: 'QAR ', r: 4.73 }, JOD: { s: 'JOD ', r: 0.921 } };
  const PEGS = { AED: 3.6725, QAR: 3.64, JOD: 0.709 };
  const SYMBOL_CUR = { '£': 'GBP', '€': 'EUR', '$': 'USD', '¥': 'JPY', '₹': 'INR', '₩': 'KRW', '฿': 'THB' };
  const cleanCur = c => Object.prototype.hasOwnProperty.call(CURRENCIES, c) ? c : 'GBP';
  const money = (gbp, cur) => { const c = CURRENCIES[cleanCur(cur)]; return c.s + Math.round((Number(gbp) || 0) * c.r).toLocaleString('en-GB'); };
  const toGBP = (n, cur) => (Number(n) || 0) / CURRENCIES[cleanCur(cur)].r;
  // A price someone typed, in any currency we know, as pounds. null when there's no amount.
  function priceGBP(text) {
    const t = String(text || '').trim(); if (/^free\b/i.test(t)) return 0;
    const num = x => parseFloat(x.replace(/,/g, ''));
    // A range like "30–40 EUR" (Google's price per person) counts as its middle.
    const range = /^(\d[\d,]*(?:\.\d+)?)\s?[-–]\s?(\d[\d,]*(?:\.\d+)?)\s?([A-Z]{3})\b/.exec(t);
    if (range && CURRENCIES[range[3]]) return Math.round((num(range[1]) + num(range[2])) / 2 / CURRENCIES[range[3]].r);
    let m = /([£€$¥₹₩฿])\s?(\d[\d,]*(?:\.\d+)?)/.exec(t);
    if (m) return Math.round(num(m[2]) / CURRENCIES[SYMBOL_CUR[m[1]]].r);
    m = /(\d[\d,]*(?:\.\d+)?)\s?([A-Z]{3})\b|\b([A-Z]{3})\s?(\d[\d,]*(?:\.\d+)?)/.exec(t);
    if (m) { const code = m[2] || m[3]; if (CURRENCIES[code]) return Math.round(num(m[1] || m[4]) / CURRENCIES[code].r); }
    // Local signs saved before they were tidied, like "RM 188" or "Rp 150.000".
    const l = listPrice(t); if (l && /^[\d.]+(–[\d.]+)? [A-Z]{3}$/.test(l)) return priceGBP(l);
    return null;
  }
  const MEALS = [6, 15, 30, 45];
  const LEVEL_MULT = { Budget: 0.5, 'Mid-range': 1, Pricey: 2, Splurge: 3.5 };
  const tierIx = t => Math.max(1, Math.min(4, Math.round(Number(t) || 2))) - 1;
  // Outdoor places you just walk around are free unless someone gave a price (tours and tickets say so in their price).
  const FREEISH = /\b(walk|walks|walking|trail|shore|coast|beach|park|garden|gardens|promenade|boardwalk|harbou?r|viewpoint|lookout|sculptures?|statues?|street art|square|running track)\b/i;
  const isGBP = v => typeof v === 'number' && isFinite(v) && v >= 0 && v <= 5000;
  // What you spent (or plan to) beats what travellers usually pay, which beats the listed price.
  function itemCost(o, tier) {
    if (isRest(o)) return 0;
    if (o && isGBP(o.spend)) return o.spend;
    if (o && isGBP(o.paid)) return o.paid;
    const p = priceGBP(o && o.cost); if (p != null) return p;
    // A price level from Google Maps scales the typical meal or visit for this country.
    const lv = o && LEVEL_MULT[String(o.cost || '').replace(/\s*\(est\.\)$/, '')]; if (lv) return Math.round((SPEND[o.kind] || SPEND.activity)[tierIx(tier)] * lv);
    if (o && o.kind !== 'food' && o.kind !== 'workshop' && o.kind !== 'beauty' && FREEISH.test(o.name || '') && !/\btour\b/i.test(o.name || '')) return 0;
    return (SPEND[o && o.kind] || SPEND.activity)[tierIx(tier)];
  }
  // An amount someone typed for one place, per person, as whole pounds. null when empty or not believable.
  function cleanSpend(v, cur) {
    const t = String(v == null ? '' : v).trim(); if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return null;
    const g = Math.round(toGBP(parseFloat(t), cur)); return isGBP(g) ? g : null;
  }
  const mealsPerDay = tier => MEALS[tierIx(tier)];
  // A day's spend per person: food stops are some of the day's meals, so they only add when they cost more than the meal allowance.
  function daySpend(items, tier) {
    let food = 0, rest = 0; (items || []).forEach(x => { const c = itemCost(x, tier); if (x && x.kind === 'food') food += c; else rest += c; });
    return rest + Math.max(mealsPerDay(tier), food);
  }
  function cleanBudget(b) {
    if (!b || typeof b !== 'object') return null; const n = Math.round(Number(b.amount));
    if (!isFinite(n) || n <= 0 || n > 1e6) return null;
    return { amount: n, per: b.per === 'group' ? 'group' : 'person', cur: cleanCur(b.cur) };
  }
  // Spend and budget per person. "way" over means more than 20% over.
  function spendCheck(spend, b, people) {
    const c = cleanBudget(b); if (!c) return null;
    const budget = Math.round(toGBP(c.per === 'group' ? c.amount / Math.max(1, people || 1) : c.amount, c.cur)), s = Math.round(spend);
    return { budget, spend: s, left: budget - s, over: s > budget, way: s > budget * 1.2 };
  }
  // 1 (shoestring) to 4 (splurge): what a day's budget buys against a normal day in that country (meals, two paid stops, getting around).
  function dailyBudgetLevel(b, people, days, tier) {
    const c = cleanBudget(b); if (!c) return null; const i = tierIx(tier);
    const perDay = toGBP(c.per === 'group' ? c.amount / Math.max(1, people || 1) : c.amount, c.cur) / Math.max(1, days || 1), normal = MEALS[i] + SPEND.food[i] + SPEND.activity[i] + FARES[i + 1][2] * 4;
    const r = perDay / normal; return r < 0.6 ? 1 : r < 1.2 ? 2 : r < 2.2 ? 3 : 4;
  }
  const costText = (n, cur) => !(n > 0) ? 'Free' : n * CURRENCIES[cleanCur(cur)].r < 1 ? 'under ' + CURRENCIES[cleanCur(cur)].s.trim() + '1' : '~' + money(n, cur);
  const leg = (a, b, mode, tier) => { const d = km(a, b); return { km: d, mins: travelMins(d, mode), cost: legCost(d, mode, tier) }; };

  // Order a day's places as a nearest-next walk starting at the base (where you're staying).
  function routeFrom(base, items) {
    if (!base) return items.slice();
    const left = items.slice(), out = []; let cur = base;
    while (left.length) { let bi = 0; left.forEach((p, i) => { if (km(cur, p) < km(cur, left[bi])) bi = i; }); cur = left.splice(bi, 1)[0]; out.push(cur); }
    return out;
  }

  // The most efficient spot to stay: the middle of the planned places, named after the closest one.
  function bestBase(items) {
    if (!items.length) return null;
    const lat = items.reduce((a, p) => a + p.lat, 0) / items.length, lon = items.reduce((a, p) => a + p.lon, 0) / items.length;
    const near = items.reduce((b, p) => km({ lat, lon }, p) < km({ lat, lon }, b) ? p : b, items[0]);
    return { lat, lon, near: near.name };
  }

  const STAY_KINDS = ['address', 'area', 'none'];
  // One traveller's own flight, added any time after the itinerary exists. Returns {ok, row} or {ok:false, error}.
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function cleanTripFlight(f) {
    const bad = error => ({ ok: false, error });
    if (!f || typeof f !== 'object') return bad('Add the flight details.');
    const s = v => (v === undefined || v === null ? '' : String(v)).trim(), date = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && isoDay(...v.split('-')) ? v : null, time = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null;
    const from = s(f.from).toUpperCase(), to = s(f.to).toUpperCase(), no = s(f.flight).toUpperCase();
    if (!/^[A-Z]{3}$/.test(from)) return bad('Choose the airport you’re leaving from (3 letters, like LHR).');
    if (!/^[A-Z]{3}$/.test(to)) return bad('Choose the airport you’re going to (3 letters, like FCO).');
    if (from === to) return bad('The two airports can’t be the same.');
    if (no && !/^[A-Z0-9]{2}\s?\d{1,4}$/.test(no)) return bad('The flight number looks like BA 548.');
    const dd = date(s(f.depDate)); if (!dd) return bad('Add a valid leaving date.');
    const dt = s(f.depTime) ? time(s(f.depTime)) : null; if (s(f.depTime) && !dt) return bad('Use a time like 09:15.');
    const ad = s(f.arrDate) ? date(s(f.arrDate)) : null; if (s(f.arrDate) && !ad) return bad('Add a valid landing date.');
    const at = s(f.arrTime) ? time(s(f.arrTime)) : null; if (s(f.arrTime) && !at) return bad('Use a time like 12:40.');
    if (ad && ad < dd) return bad('You can’t land before you leave. Check the dates.');
    if (ad === dd && dt && at && at < dt) return bad('You can’t land before you leave. Check the times.');
    return { ok: true, row: { flight_no: no ? no.replace(/^([A-Z0-9]{2})(\d)/, '$1 $2') : null, from_code: from, to_code: to, dep_date: dd, dep_time: dt, arr_date: ad, arr_time: at } };
  }
  const sortTripFlights = list => (list || []).slice().sort((a, b) => (a.dep_date + (a.dep_time || '99:99')).localeCompare(b.dep_date + (b.dep_time || '99:99')));
  const flightLine = f => { const [y, m, d] = f.dep_date.split('-'); return `${f.flight_no ? f.flight_no + ' · ' : ''}${f.from_code} to ${f.to_code} · ${+d} ${MON[+m - 1]} ${y}${f.dep_time ? ', ' + f.dep_time : ''}`; };
  // Everyone in the trip with their own flights, you first.
  const flightsByPerson = (rows, people, me, keyOf) => [...people].sort((a, b) => (b === me) - (a === me)).map(who => ({ who, list: sortTripFlights((rows || []).filter(r => (keyOf ? keyOf(r.user_id) : r.user_id) === who)) }));
  // How far through a flight someone is. Airline times are local, so each airport's UTC offset (hours) is needed; null without both times.
  function flightProgress(f, now, off) {
    if (!f || !f.dep_time || !f.arr_time) return null; off = off || {};
    const utc = (d, t, o) => { const [y, m, dd] = d.split('-'), [h, mi] = t.split(':'); return Date.UTC(+y, +m - 1, +dd, +h, +mi) - (o || 0) * 36e5; };
    const dep = utc(f.dep_date, f.dep_time, off.from); let arr = utc(f.arr_date || f.dep_date, f.arr_time, off.to);
    if (!f.arr_date && arr <= dep) arr += 864e5; if (arr <= dep) return null;
    if (now < dep) return { state: 'before' }; if (now >= arr) return { state: 'landed' };
    return { state: 'flying', pct: Math.round((now - dep) / (arr - dep) * 100), minsLeft: Math.ceil((arr - now) / 6e4) };
  }
  // A rough time zone from longitude (no zone data is bundled), to the nearest half hour. Shown as an estimate.
  const utcOffsetGuess = lon => typeof lon === 'number' ? Math.round(lon / 7.5) / 2 + 0 : 0;
  function cleanStays(raw, ids) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    ids.forEach(id => { const s = raw[id];
      if (!s || typeof s !== 'object' || !STAY_KINDS.includes(s.kind)) return;
      const o = { kind: s.kind, text: String(s.text || '').trim().slice(0, 120) };
      if (typeof s.lat === 'number' && typeof s.lon === 'number' && Math.abs(s.lat) <= 90 && Math.abs(s.lon) <= 180) { o.lat = s.lat; o.lon = s.lon; if (s.label) o.label = String(s.label).slice(0, 120); }
      out[id] = o; });
    return out;
  }
  const cleanLegModes = raw => { const out = {};
    if (raw && typeof raw === 'object') Object.keys(raw).forEach(k => { if (k.length <= 120 && /^[\w-]+>[\w-]+$/.test(k) && SPEED[raw[k]]) out[k] = raw[k]; });
    return out; };

  // A few tags at most, the ones you share listed first, so a row stays easy to scan.
  const keyTags = (tags, mine, max = 3) => { const t = [...new Set(tags || [])], m = new Set(mine || []);
    const sorted = t.filter(x => m.has(x)).concat(t.filter(x => !m.has(x))); return { shown: sorted.slice(0, max), more: Math.max(0, sorted.length - max) }; };

  // Small plan map: fit places into a w x h box with padding, scaling longitude by latitude so shapes stay true.
  function project(points, w, h, pad) {
    if (!points.length) return [];
    const k = Math.cos(points.reduce((a, p) => a + p.lat, 0) / points.length * Math.PI / 180);
    const xs = points.map(p => p.lon * k), ys = points.map(p => p.lat);
    const minX = Math.min(...xs), minY = Math.min(...ys), sx = Math.max(...xs) - minX, sy = Math.max(...ys) - minY;
    const s = Math.min((w - 2 * pad) / (sx || 1e-9), (h - 2 * pad) / (sy || 1e-9));
    if (!sx && !sy) return points.map(() => ({ x: w / 2, y: h / 2 }));
    const ox = (w - sx * s) / 2, oy = (h - sy * s) / 2;
    return points.map((p, i) => ({ x: Math.round((ox + (xs[i] - minX) * s) * 10) / 10, y: Math.round((h - oy - (ys[i] - minY) * s) * 10) / 10 }));
  }
  const shortName = n => { const t = String(n).replace(/\s*\([^)]*\)\s*$/, '').trim(); return t || String(n); };

  // Local fares from Claude (Claude version only, when no API has them): [taxi start, per km, transit ticket, bike ride] in GBP.
  const cleanFares = f => { if (!f || typeof f !== 'object') return null;
    const v = [f.taxiStart, f.taxiPerKm, f.transit, f.bike], max = [15, 6, 10, 10];
    return v.every((x, i) => typeof x === 'number' && x >= 0 && x <= max[i]) ? v.map(x => Math.round(x * 100) / 100) : null; };
  // Swap estimated legs for routed ones where a route for that leg's mode came back.
  const realLegs = (est, byMode) => est.map((l, i) => { const r = byMode[l.mode] && byMode[l.mode].legs && byMode[l.mode].legs[i];
    return r ? { ...l, km: r.km, mins: r.mins, real: true, ...(Array.isArray(r.via) && r.via.length ? { via: r.via } : {}) } : { ...l, real: false }; });
  // Google's transit steps as words: "Metro 1, 4 stops, then bus 69, 6 stops".
  const VEHICLES = { SUBWAY: 'Metro', METRO_RAIL: 'Metro', BUS: 'Bus', INTERCITY_BUS: 'Coach', TROLLEYBUS: 'Trolleybus', TRAM: 'Tram', LIGHT_RAIL: 'Tram',
    RAIL: 'Train', HEAVY_RAIL: 'Train', COMMUTER_TRAIN: 'Train', HIGH_SPEED_TRAIN: 'Train', MONORAIL: 'Monorail', FERRY: 'Ferry',
    CABLE_CAR: 'Cable car', GONDOLA_LIFT: 'Gondola', FUNICULAR: 'Funicular', SHARE_TAXI: 'Shared taxi' };
  const viaText = via => (Array.isArray(via) ? via : []).map((v, i) => {
    const kind = VEHICLES[v && v.type] || 'Transit', s = [i ? kind.toLowerCase() : kind, v.line].filter(Boolean).join(' ');
    return v.stops > 0 ? `${s}, ${v.stops} stop${v.stops === 1 ? '' : 's'}` : s; }).join(', then ');

  const PASTELS = ['#ffc2cc', '#ffe08a', '#b5f0d3', '#d9d3ff', '#c9ebff', '#ffd6a8'];
  const colorFor = u => PASTELS[[...String(u)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % PASTELS.length];
  const extOf = f => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' })[f.type] || 'img';

  const validImage = f => /^image\/(jpeg|png|gif|webp)$/.test(f.type) && f.size <= 5e6;

  // What each vibe, interest and diet looks for: kinds of place, words in its name or description, and the
  // /api/places search key that finds more of them. Used to rank suggestions for the whole group.
  // g: which chip group a style joins (vibes or prefs; diets have none). w: other words people search with.
  const TASTES = {
    Relaxed: { g: 'vibes', w: 'chill calm slow lazy rest unwind peaceful', kinds: ['beauty', 'nature'], re: /\bspa\b|garden|park|beach|tea|bath/i },
    Adventure: { g: 'vibes', w: 'thrill adrenaline outdoors active extreme', kinds: ['activity'], re: /hike|trail|climb|kayak|surf|zip|bike|cycl|dive|adventure/i, key: 'adventure' },
    Foodie: { g: 'vibes', w: 'food eat eating cuisine gastronomy restaurants dining', kinds: ['food'], re: /market|food|restaurant|bistro|tasting/i },
    Culture: { g: 'vibes', w: 'cultural history heritage arts sightseeing', kinds: ['sight', 'workshop'], re: /museum|gallery|temple|church|palace|castle|theatre|theater|historic|heritage/i },
    Nightlife: { g: 'vibes', w: 'party clubbing bars drinks night out', re: /\bbar\b|pub|club|cocktail|night|brewery|wine|live music|jazz/i, key: 'nightlife' },
    Nature: { g: 'vibes', w: 'outdoors countryside scenery green wild', kinds: ['nature'], re: /park|garden|lake|mountain|forest|reserve|beach|trail/i },
    Romantic: { g: 'vibes', w: 'honeymoon couples date anniversary love', re: /rooftop|view|sunset|wine|garden|river|lookout|terrace/i, key: 'romantic' },
    Family: { g: 'vibes', w: 'kids children family friendly toddlers', re: /zoo|aquarium|park|playground|science|theme|kids|children/i, key: 'family' },
    Luxury: { g: 'vibes', w: 'luxe upscale splurge high end five star treat', re: /luxury|michelin|fine dining|grand|palace|champagne|\bspa\b/i },
    'On a budget': { g: 'vibes', w: 'budget cheap backpacking frugal free affordable', re: /\bfree\b|market|street food|cheap|budget|hostel/i },
    Wellness: { g: 'vibes', w: 'retreat health mindful detox self care', kinds: ['beauty'], re: /\bspa\b|yoga|wellness|retreat|onsen|hammam|bath|meditat/i },
    'Off the beaten path': { g: 'vibes', w: 'offbeat local authentic untouristy alternative', re: /hidden|local|secret|lesser|quiet|neighbourhood|neighborhood|village/i },
    'City break': { g: 'vibes', w: 'city urban weekend metropolis', kinds: ['sight', 'shopping'], re: /square|plaza|district|downtown|old town|skyline/i },
    'Slow travel': { g: 'vibes', w: 'slow leisurely unhurried laid back', re: /cafe|café|park|garden|walk|river|village|tea/i },
    'Eco-friendly': { g: 'vibes', w: 'sustainable green eco ethical low impact', kinds: ['nature'], re: /eco|organic|sustainab|reserve|farm|conservation/i },
    Artsy: { g: 'vibes', w: 'creative arty bohemian design makers craft', kinds: ['workshop'], re: /\bart\b|gallery|studio|mural|craft|design|atelier|pottery|workshop/i },
    Cosy: { g: 'vibes', w: 'cozy snug warm intimate hygge comfortable', re: /cafe|café|tea ?room|bookshop|bakery|fireplace|cosy|cozy|bistro/i },
    Lively: { g: 'vibes', w: 'buzzing vibrant energetic busy fun social', re: /market|festival|square|street|bar|club|food hall|night/i },
    Scenic: { g: 'vibes', w: 'views beautiful picturesque panorama landscape', kinds: ['nature'], re: /view|lookout|viewpoint|panoram|lake|bay|waterfall|cliff|tower/i },
    Quirky: { g: 'vibes', w: 'weird unusual odd quaint eccentric novelty', re: /quirky|odd|curiosit|oddit|weird|unusual|novelty|cat cafe|robot|themed/i },
    Sporty: { g: 'vibes', w: 'fitness active sports exercise outdoors games', kinds: ['activity'], re: /sport|gym|stadium|run|golf|tennis|ski|surf|climb|swim|cycl/i },
    Spiritual: { g: 'vibes', w: 'spirituality religious pilgrimage sacred meditation', re: /temple|shrine|church|cathedral|mosque|monaster|abbey|synagogue|sacred/i },
    Museums: { g: 'prefs', w: 'exhibitions galleries', re: /museum|gallery|exhibit/i, key: 'museums' },
    Markets: { g: 'prefs', w: 'bazaar souk flea market stalls', re: /market|bazaar|souk|food hall/i, key: 'markets' },
    'Hidden gems': { g: 'prefs', w: 'secret local spots lesser known', re: /hidden|local|secret|lesser|quiet|neighbourhood|neighborhood/i },
    Shopping: { g: 'prefs', w: 'shops boutiques retail malls', kinds: ['shopping'], re: /shop|boutique|mall|vintage|store/i, key: 'shopping' },
    'Spa & beauty': { g: 'prefs', w: 'massage pamper salon facial', kinds: ['beauty'], re: /\bspa\b|massage|salon|beauty|hammam|onsen|sauna/i, key: 'spa' },
    'Photo spots': { g: 'prefs', w: 'photography instagram views pictures', re: /view|lookout|tower|bridge|skyline|panoram|landmark/i, key: 'photo' },
    Beaches: { g: 'prefs', w: 'beach seaside coast sand sun swimming', re: /beach|coast|bay|seaside/i, key: 'beaches' },
    'Live music': { g: 'prefs', w: 'gigs concerts bands jazz', re: /music|jazz|concert|gig|live|opera/i, key: 'music' },
    Hikes: { g: 'prefs', w: 'hiking trekking walking trails mountains', re: /hike|trail|mountain|hill|walk|summit|ridge/i, key: 'hikes' },
    History: { g: 'prefs', w: 'historic heritage ancient ruins', kinds: ['sight'], re: /historic|history|heritage|ancient|ruin|fort|memorial|old town/i },
    Architecture: { g: 'prefs', w: 'buildings design landmarks', re: /cathedral|palace|tower|basilica|architect|building|bridge/i },
    Art: { g: 'prefs', w: 'galleries painting artists', re: /\bart\b|gallery|galleria|painting|sculpture|studio/i, key: 'museums' },
    'Street food': { g: 'prefs', w: 'hawker stalls food trucks snacks', kinds: ['food'], re: /street food|hawker|stall|food truck|night market|food hall|market/i },
    'Street art': { g: 'prefs', w: 'graffiti murals urban art', re: /street art|graffiti|mural/i },
    'Fine dining': { g: 'prefs', w: 'michelin tasting menu gourmet', re: /michelin|fine dining|tasting menu|gourmet/i },
    'Coffee & cafés': { g: 'prefs', w: 'coffee cafe cafes brunch tea rooms bakery', re: /coffee|caf[eé]|espresso|roaster|bakery|brunch|tea ?room/i },
    'Desserts & sweets': { g: 'prefs', w: 'cake pastry ice cream gelato chocolate', re: /dessert|pastry|pâtisserie|patisserie|gelato|ice cream|chocolate|bakery|sweet/i },
    'Cooking classes': { g: 'prefs', w: 'cookery lessons workshop chef', kinds: ['workshop'], re: /cooking|cookery|culinary|class/i },
    'Wine tasting': { g: 'prefs', w: 'vineyards wineries sommelier', re: /wine|winery|vineyard|enoteca|cellar/i },
    'Craft beer': { g: 'prefs', w: 'breweries brewpub ale', re: /brew|beer|taproom|ale house/i, key: 'nightlife' },
    'Rooftop bars': { g: 'prefs', w: 'rooftop cocktails sky bar views', re: /rooftop|sky ?bar|terrace/i },
    'Theatre & shows': { g: 'prefs', w: 'theater musicals performances opera ballet', re: /theatre|theater|opera|ballet|musical|show|cabaret/i },
    'Theme parks': { g: 'prefs', w: 'rides rollercoasters amusement disney', re: /theme park|amusement|rollercoaster|fun ?fair|world|land\b/i, key: 'family' },
    'Zoos & aquariums': { g: 'prefs', w: 'animals sealife zoo aquarium', re: /zoo|aquarium|safari park|sea life/i, key: 'family' },
    Wildlife: { g: 'prefs', w: 'animals safari birdwatching nature reserves', kinds: ['nature'], re: /wildlife|safari|reserve|sanctuary|bird|national park/i },
    Gardens: { g: 'prefs', w: 'botanical parks flowers', re: /garden|botanic|arboretum|park/i },
    Viewpoints: { g: 'prefs', w: 'views lookouts scenic panoramas sunsets', re: /view|lookout|panoram|observ|summit|tower/i, key: 'photo' },
    'Temples & shrines': { g: 'prefs', w: 'temple shrine pagoda religious sites', re: /temple|shrine|pagoda|wat\b|stupa/i },
    'Castles & palaces': { g: 'prefs', w: 'castle palace royal fortress', re: /castle|palace|fortress|fort|chateau|château|schloss/i },
    'Hot springs': { g: 'prefs', w: 'onsen thermal baths', re: /hot spring|onsen|thermal|bath/i, key: 'spa' },
    Yoga: { g: 'prefs', w: 'meditation pilates retreats', re: /yoga|meditat|pilates/i },
    'Water sports': { g: 'prefs', w: 'kayaking paddleboarding sailing jet ski', kinds: ['activity'], re: /kayak|paddle|sail|canoe|jet ?ski|raft|water ?sport/i, key: 'adventure' },
    'Snorkelling & diving': { g: 'prefs', w: 'snorkeling scuba dive reef', re: /snorkel|scuba|dive|diving|reef/i, key: 'adventure' },
    Surfing: { g: 'prefs', w: 'surf waves bodyboard', re: /surf/i, key: 'adventure' },
    Cycling: { g: 'prefs', w: 'biking bike tours bicycle', re: /cycl|bike|bicycle/i, key: 'adventure' },
    'Climbing': { g: 'prefs', w: 'bouldering rock climbing', re: /climb|boulder/i, key: 'adventure' },
    'Skiing & snow': { g: 'prefs', w: 'ski snowboarding winter snow', re: /\bski|snow|slope|piste/i },
    'Boat trips': { g: 'prefs', w: 'cruises ferries river boats sailing', re: /boat|cruise|ferry|sail|canal|river tour/i },
    Camping: { g: 'prefs', w: 'glamping tents campsite', re: /camp|glamping/i },
    Stargazing: { g: 'prefs', w: 'stars astronomy night sky dark sky', re: /stargaz|observatory|planetarium|dark sky/i },
    'Sports': { g: 'prefs', w: 'football stadium match games', re: /stadium|arena|football|soccer|baseball|cricket|sport/i },
    Bookshops: { g: 'prefs', w: 'books bookstores libraries reading', re: /book|librar/i },
    'Vintage & thrift': { g: 'prefs', w: 'second hand antiques retro flea', kinds: ['shopping'], re: /vintage|thrift|antique|second ?hand|flea|retro/i },
    'Local crafts': { g: 'prefs', w: 'handmade artisans pottery workshops souvenirs', kinds: ['workshop'], re: /craft|artisan|pottery|ceramic|weav|handmade|workshop/i },
    'Pop culture & anime': { g: 'prefs', w: 'anime manga games film tv', re: /anime|manga|game|arcade|film|cinema|studio/i },
    'Festivals & events': { g: 'prefs', w: 'festival events celebrations carnival', re: /festival|carnival|parade|fair\b|event/i },
    Vegan: { food: true, re: /vegan|plant/i, key: 'vegan' },
    Vegetarian: { food: true, re: /vegetarian|vegan|veggie|plant/i, key: 'vegetarian' },
    Halal: { food: true, re: /halal/i, key: 'halal' },
  };
  // Which chip group a style belongs to: 'vibes', 'prefs', or null (diet or unknown).
  const styleGroup = n => (Object.prototype.hasOwnProperty.call(TASTES, n) && TASTES[n].g) || null;
  // Lower case, no accents, "&" read as "and", only letters, digits and spaces.
  const fold = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  const STYLE_INDEX = Object.keys(TASTES).filter(styleGroup).map(n => ({ n, name: fold(n), words: fold(n).split(' ').concat(fold(TASTES[n].w).split(' ')), alt: fold(TASTES[n].w) }));
  // Holiday styles that match what someone typed, best first: the name starts with it, then a word in the name,
  // then one of its other words, then a name or other word that contains it. exclude: styles already picked.
  // Styles as the places database stores vibes: accents dropped, letters, spaces, & , and - only, no repeats, 8 at most.
  const dbVibes = list => [...new Set((list || []).map(v => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()).filter(v => /^[A-Za-z &,-]{1,40}$/.test(v)))].slice(0, 8);
  // And back: stored vibes to style names (unknown ones dropped).
  const fromDbVibes = list => (list || []).map(v => STYLE_INDEX.find(s => s.name === fold(v))).filter(Boolean).map(s => s.n);
  function searchStyles(q, opts) {
    const o = opts || {}, k = fold(q), skip = new Set(o.exclude || []);
    if (!k) return [];
    const score = s => s.name.startsWith(k) ? 4 : s.words.slice(0, s.name.split(' ').length).some(w => w.startsWith(k)) ? 3
      : (' ' + s.alt + ' ').includes(' ' + k) ? 2 : k.length >= 3 && (s.name.includes(k) || s.alt.includes(k)) ? 1 : 0;
    return STYLE_INDEX.map((s, i) => ({ n: s.n, i, sc: skip.has(s.n) ? 0 : score(s) })).filter(x => x.sc > 0)
      .sort((a, b) => b.sc - a.sc || a.i - b.i).slice(0, o.limit || 8).map(x => x.n);
  }
  // The chips to show: the quick picks, then any other known style that's been picked (found by search).
  const shownStyles = (popular, picked) => [...popular, ...[...(picked || [])].filter(v => !popular.includes(v) && styleGroup(v))];
  // The holiday style chips to show: your picks first, then popular ones, at most `limit` until opened.
  // more: how many wait behind the "+N more" chip; hiddenPicked: how many of those are picks.
  function styleView(popular, picked, limit = 5, open = false) {
    const all = shownStyles(popular, picked), has = v => !!(picked && picked.has(v));
    const order = [...all.filter(has), ...all.filter(v => !has(v))], shown = open ? order : order.slice(0, limit);
    return { shown, more: order.length - shown.length, hiddenPicked: order.filter(has).length - shown.filter(has).length };
  }
  // Which hand-drawn icon (in styleicons.js) stands for each holiday style and diet.
  const STYLE_ICONS = { Relaxed: 'relax', Adventure: 'adventure', Foodie: 'food', Culture: 'culture', Nightlife: 'night', Nature: 'nature', Romantic: 'heart', Family: 'family',
    Luxury: 'crown', 'On a budget': 'coin', Wellness: 'lotus', 'Off the beaten path': 'compass', 'City break': 'city', 'Slow travel': 'turtle', 'Eco-friendly': 'sprout', Spiritual: 'candle', Artsy: 'palette', Cosy: 'cup', Lively: 'party', Scenic: 'binoculars', Quirky: 'game', Sporty: 'ball',
    Museums: 'museum', Markets: 'market', 'Hidden gems': 'gem', Shopping: 'bag', 'Spa & beauty': 'spa', 'Photo spots': 'camera', Beaches: 'beach', 'Live music': 'music', Hikes: 'boot',
    History: 'scroll', Architecture: 'city', Art: 'palette', 'Street food': 'food', 'Street art': 'palette', 'Fine dining': 'plate', 'Coffee & cafés': 'cup', 'Desserts & sweets': 'cake',
    'Cooking classes': 'chef', 'Wine tasting': 'wine', 'Craft beer': 'beer', 'Rooftop bars': 'cocktail', 'Theatre & shows': 'ticket', 'Theme parks': 'wheel', 'Zoos & aquariums': 'fish',
    Wildlife: 'paw', Gardens: 'tulip', Viewpoints: 'binoculars', 'Temples & shrines': 'torii', 'Castles & palaces': 'castle', 'Hot springs': 'spa', Yoga: 'lotus', 'Water sports': 'wave',
    'Snorkelling & diving': 'snorkel', Surfing: 'wave', Cycling: 'bike', Climbing: 'adventure', 'Skiing & snow': 'snow', 'Boat trips': 'boat', Camping: 'tent', Stargazing: 'star',
    Sports: 'ball', Bookshops: 'book', 'Vintage & thrift': 'bag', 'Local crafts': 'vase', 'Pop culture & anime': 'game', 'Festivals & events': 'party',
    Vegan: 'sprout', Vegetarian: 'carrot', Halal: 'crescent', Kosher: 'star6', 'Gluten-free': 'wheat', 'Nut allergy': 'peanut', 'Dairy-free': 'milk' };
  const styleIcon = n => (Object.prototype.hasOwnProperty.call(STYLE_ICONS, n) && STYLE_ICONS[n]) || 'tag';
  const modeIcon = m => ({ walk: 'boot', cycle: 'bike', transit: 'bus', car: 'car' })[m] || 'compass';
  // The "Want to keep this itinerary?" notice waits until the trip has started.
  const saveNoticeDue = phase => phase === 'ongoing' || phase === 'past';
  // One short reason a place suits the trip, with how many of the group it suits.
  function whyText(r, size) {
    const tag = [...((r && r.why) || []), ...((r && r.tags) || [])][0]; if (!tag) return '';
    const fans = size > 1 && r.fans ? ` · ${r.fans >= size ? 'all' : `${r.fans} of ${size}`} of you` : '';
    return `Suits ${tag}${fans}`;
  }
  // The one badge on an option card: only the very best fits get one.
  const cardBadge = (r, size) => r && r.top ? { text: 'Top pick', label: `Top pick for ${size > 1 ? 'your group' : 'you'}` } : null;
  const suits = (o, tag) => { const t = TASTES[tag]; if (!t) return false; if ((o.vibes || []).includes(tag)) return true; const text = [o.name, o.blurb, o.note, o.where].filter(Boolean).join(' ');
    if (t.food) return o.kind === 'food' && t.re.test(text); return (t.kinds || []).includes(o.kind) || t.re.test(text); };
  // The four searches most of the group shares. people: each member's vibes and interests; diet: the trip's diet needs.
  function tasteKeys(people, diet) {
    const n = {};
    (people || []).forEach(p => new Set(p || []).forEach(tag => { const k = TASTES[tag] && TASTES[tag].key; if (k) n[k] = (n[k] || 0) + 1; }));
    (diet || []).forEach(tag => { const k = TASTES[tag] && TASTES[tag].key; if (k) n[k] = (n[k] || 0) + 1; });
    return Object.keys(n).sort((a, b) => n[b] - n[a] || (a < b ? -1 : 1)).slice(0, 4);
  }
  // How well a place suits the trip: trip settings count 2, each member it suits 1, a fitting diet 1,
  // a traveller rating nudges it, and a place that's pricey for the budget drops.
  function scorePlace(o, ctx) {
    const c = ctx || {}, tags = new Set(); let score = 0, fans = 0;
    (c.trip || []).forEach(tag => { if (suits(o, tag)) { score += 2; tags.add(tag); } });
    (c.people || []).forEach(p => { const hit = (p || []).filter(tag => suits(o, tag)); if (hit.length) { fans++; score += 1; hit.forEach(h => tags.add(h)); } });
    (c.diet || []).forEach(tag => { if (suits(o, tag)) { score += 1; tags.add(tag); } });
    if (c.rating > 0) score += (c.rating - 3) * 0.5;
    if (c.pricey) score -= 1.5;
    if (c.km > 0) score -= Math.min(2, c.km / 4);
    return { score, fans, tags: [...tags] };
  }
  // Best first; ties keep their order. The top three that suit someone are the group's top picks.
  // Two refinements so the picks feel chosen for this group, not just popular:
  // - A taste that only a few of the places fit (say Street art among lots of museums) is a stronger signal than one
  //   nearly everything fits, so a place gets a bonus for each rarer taste it fits. `why` lists those tastes.
  // - The first `top` places are mixed so one type of place doesn't fill them all.
  function rankPlaces(list, ctx, per, top = 8) {
    const r = (list || []).map((o, i) => ({ o, i, ...scorePlace(o, { ...ctx, ...(per ? per(o) : {}) }) })), n = r.length, seen = {};
    r.forEach(x => x.tags.forEach(t => { seen[t] = (seen[t] || 0) + 1; }));
    r.forEach(x => { x.why = n >= 4 ? x.tags.filter(t => seen[t] / n <= 0.34) : [];
      if (x.tags.length) x.score += Math.min(2, x.tags.reduce((s, t) => s + Math.min(1.5, 0.5 * Math.log2(n / seen[t])), 0)); });
    const rest = r.sort((a, b) => b.score - a.score || a.i - b.i).slice(), out = [], kinds = {};
    while (rest.length && out.length < top && rest[0].tags.length) {
      let best = 0; const adj = x => x.score - 0.75 * (kinds[x.o.kind] || 0);
      rest.forEach((x, j) => { if (x.tags.length && adj(x) > adj(rest[best])) best = j; });
      const [x] = rest.splice(best, 1); kinds[x.o.kind] = (kinds[x.o.kind] || 0) + 1; out.push(x);
    }
    const all = out.concat(rest);
    all.forEach((x, i) => { x.top = i < 3 && x.score > 0 && x.tags.length > 0; });
    return all;
  }

  // What the options grid shows. "All" (with no search) is just the best-ranked few; each category shows all of its places.
  // `ranked` comes from rankPlaces, so rank order (including Claude's order for Plus picks) is kept.
  const TOP_RECS = 8;
  function optionView(ranked, kind, query, top = TOP_RECS) {
    const list = Array.isArray(ranked) ? ranked : [], counts = {};
    list.forEach(r => { const k = r && r.o && r.o.kind; if (k) counts[k] = (counts[k] || 0) + 1; });
    if (kind && kind !== 'all') { const shown = list.filter(r => r.o.kind === kind); return { shown, counts, limited: false, hidden: 0 }; }
    const limited = !query && list.length > top;
    return { shown: limited ? list.slice(0, top) : list, counts, limited, hidden: limited ? list.length - top : 0 };
  }
  // Group trips: members may move stops but not add or remove them. Returns each day's item ids, or null.
  function movedOnly(before, after) {
    if (!Array.isArray(before) || !Array.isArray(after) || before.length !== after.length) return null;
    const ids = d => d.flat().map(x => x.id).sort().join('\n');
    return ids(before) === ids(after) ? after.map(d => d.map(x => x.id)) : null;
  }
  // Group trips: members may add stops but never remove one. Returns the added stops ({id, day, ...}), or null if anything was removed or the shape changed.
  function addedOnly(before, after) {
    if (!Array.isArray(before) || !Array.isArray(after) || before.length !== after.length) return null;
    const old = new Set(before.flat().map(x => x.id)), seen = new Set(), added = [];
    for (let di = 0; di < after.length; di++) for (const x of after[di]) { if (seen.has(x.id)) return null; seen.add(x.id); if (!old.has(x.id)) added.push({ ...x, day: di }); }
    return [...old].every(id => seen.has(id)) ? added : null;
  }
  // One line telling the group what changed: "added X to day 2". Names are plain text (the page escapes them), capped to 200.
  function editNote(kind, name, day) {
    const nm = String(name == null ? '' : name).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const s = kind === 'added' ? `added ${nm} to day ${day}` : kind === 'timed' ? `changed the time of ${nm}` : kind === 'hours' ? `changed the hours of day ${day}` : 'moved stops between days';
    return s.slice(0, 200);
  }
  // Rebuilds days from the saved stops in a new order (the server's member_move_days does the same).
  function arrangeDays(old, order) {
    if (!Array.isArray(order) || order.length !== old.length || !order.every(Array.isArray)) throw new Error('The itinerary has changed. Reload to see the latest.');
    const byId = new Map(old.flat().map(x => [x.id, x])), want = order.flat();
    if (want.length !== byId.size || new Set(want).size !== want.length || !want.every(id => byId.has(id))) throw new Error('Stops can only be moved. Ask the organiser to add or remove one.');
    return order.map(d => d.map(id => JSON.parse(JSON.stringify(byId.get(id)))));
  }
  // Where everyone's staying: the ones we know, who hasn't said, the middle point, and whether they're over 2 km apart.
  function groupStays(list) {
    const known = (list || []).filter(s => typeof s.lat === 'number' && typeof s.lon === 'number'), missing = (list || []).filter(s => !known.includes(s)).map(s => s.who);
    if (!known.length) return { known, missing, mid: null, spread: false };
    const mid = { lat: known.reduce((a, s) => a + s.lat, 0) / known.length, lon: known.reduce((a, s) => a + s.lon, 0) / known.length };
    return { known, missing, mid, spread: known.some(s => km(s, mid) > 1) };
  }

  // Live rates for £1 (from /api/rates). Only known currencies, and only within 3x of the built-in rate, so a bad answer can't wreck prices.
  function setRates(rates) { let n = 0;
    Object.entries(rates || {}).forEach(([k, v]) => { const c = CURRENCIES[k]; if (c && !PEGS[k] && typeof v === 'number' && v > 0 && v / c.r < 3 && c.r / v < 3) { c.r = v; n++; } });
    Object.entries(PEGS).forEach(([k, per]) => { CURRENCIES[k].r = CURRENCIES.USD.r * per; });
    return n; }
  // End-of-day check-ins. A day can be checked in from 6pm that day until CHECKIN_GRACE_DAYS after the trip's last day.
  // A trip is "on" from its first day until the end of the day after its last day (for the last check-in).
  function tripOn(start, nDays, now) {
    const [y, m, d] = String(start).split('-').map(Number); if (!y || !m || !d) return false;
    return now >= new Date(y, m - 1, d) && now < new Date(y, m - 1, d + nDays + 1);
  }
  const CHECKIN_GRACE_DAYS = 7;
  function checkinOpen(start, nDays, now) {
    const [y, m, d] = String(start).split('-').map(Number); if (!y || !m || !d) return false;
    return now >= new Date(y, m - 1, d) && now < new Date(y, m - 1, d + nDays + CHECKIN_GRACE_DAYS);
  }
  // The first day not checked in yet whose 6pm has passed, or -1.
  function dueCheckin(start, nDays, done, now) {
    const [y, m, d] = String(start).split('-').map(Number), seen = new Set(done || []);
    if (!checkinOpen(start, nDays, now)) return -1;
    for (let i = 0; i < nDays; i++) { if (seen.has(i)) continue; return now >= new Date(y, m - 1, d + i, 18) ? i : -1; }
    return -1;
  }
  // Times for a day's stops, in minutes after midnight. legMins[i] is the travel to stop i; a stop can have a chosen
  // start time (at), a length of stay (dur, 90 min by default) and that day's opening hours (open: [[from, to], ...], [] when closed).
  // tail is travel after the last stop. firm: the day can't start earlier than `from` (you land then); otherwise a time you set
  // for the first stop just means leaving earlier, so it is never "tight".
  // Automatic times wait for a place to open and skip a break it can't fit into. Each slot says when you'd get there (arrive)
  // and any clash with the hours: 'closed' that day, 'notOpen' at that time (opens: next opening), 'closesSoon' before you're done (closes).
  // Lunch and dinner. A meal stop is held until its meal time (never earlier), and waits for the kitchen to open.
  const MEAL_FROM = { lunch: 12 * 60, dinner: 18 * 60 + 30 }, MEAL_SPAN = { lunch: [11 * 60 + 30, 15 * 60], dinner: [18 * 60, 22 * 60] };
  const servesMeal = (open, m) => open.some(([a, b]) => a < MEAL_SPAN[m][1] && b > MEAL_SPAN[m][0]);
  // Which food stops of a day are lunch and which dinner ([] entries null for everything else). Opening hours decide when known
  // (open: that day's [from, to] list); otherwise a day's first food stop is lunch and its last is dinner, and a lone one is
  // lunch in the first half of the day and dinner after.
  function mealOf(items, openOf) {
    const list = items || [], res = list.map(() => null), get = openOf || (x => x && x.open), und = [];
    list.forEach((x, i) => { if (!x || x.kind !== 'food') return; const o = get(x, i), lu = Array.isArray(o) && servesMeal(o, 'lunch'), di = Array.isArray(o) && servesMeal(o, 'dinner');
      if (Array.isArray(o) && !lu && !di) return;
      if (Array.isArray(o) && lu !== di) res[i] = lu ? 'lunch' : 'dinner'; else und.push(i); });
    const hasL = res.includes('lunch'), hasD = res.includes('dinner');
    if (!und.length) return res;
    if (!hasL && !hasD) { if (und.length > 1) { res[und[0]] = 'lunch'; res[und[und.length - 1]] = 'dinner'; } else res[und[0]] = und[0] < list.length / 2 ? 'lunch' : 'dinner'; }
    else if (!hasL) res[und[0]] = 'lunch'; else if (!hasD) res[und[und.length - 1]] = 'dinner';
    return res;
  }
  // Give every day with stops a lunch and a dinner. Missing ones come from pool (food not already in the plan), nearest to that day first,
  // preferring a place whose hours fit the meal. Food stops are then set so lunch is mid-day and dinner last. Returns { days, missing }:
  // missing counts meals with nothing left to fill them. Never changes its input.
  function ensureMeals(days, pool, opts) {
    const left = (pool || []).filter(p => p && p.kind === 'food' && isFinite(p.lat) && isFinite(p.lon)), openOf = opts && opts.openOf;
    let missing = 0;
    const skip = opts && opts.skip;
    const out = (days || []).map((day, di) => {
      if (!day || !day.length || (skip && skip[di])) return day || [];
      const getO = x => openOf ? openOf(x, di) : x.open, cs = day.filter(x => isFinite(x.lat) && isFinite(x.lon)), c = cs.length ? { lat: cs.reduce((a, x) => a + x.lat, 0) / cs.length, lon: cs.reduce((a, x) => a + x.lon, 0) / cs.length } : null;
      const meals = mealOf(day, getO), pick = m => day.find((_, i) => meals[i] === m) || null, chosen = { lunch: pick('lunch'), dinner: pick('dinner') };
      ['lunch', 'dinner'].forEach(m => { if (chosen[m]) return;
        const ok = left.filter(p => { const o = getO(p); return !Array.isArray(o) || servesMeal(o, m); }), from = ok.length ? ok : left.filter(p => !Array.isArray(getO(p)) || getO(p).length);
        let best = null, bd = Infinity; from.forEach(p => { const d = c ? km(c, p) : 0; if (d < bd) { bd = d; best = p; } });
        if (!best) { missing++; return; }
        left.splice(left.indexOf(best), 1); chosen[m] = best; });
      const rest = day.filter(x => x !== chosen.lunch && x !== chosen.dinner), plain = rest.filter(x => x.kind !== 'food'), extra = rest.filter(x => x.kind === 'food'), half = Math.ceil(plain.length / 2);
      return [...plain.slice(0, half), ...(chosen.lunch ? [chosen.lunch] : []), ...extra, ...plain.slice(half), ...(chosen.dinner ? [chosen.dinner] : [])];
    });
    return { days: out, missing };
  }
  function dayTimes(legMins, items, from, to, tail, firm) {
    let cur = from; const slots = (items || []).map((x, i) => {
      const arrive = cur + (legMins[i] || 0), set = Number.isInteger(x && x.at), dur = (x && x.dur) || 90, open = x && Array.isArray(x.open) ? x.open : null;
      let start = set ? x.at : Math.max(Math.ceil(arrive / 15) * 15, x && MEAL_FROM[x.meal] || 0);
      if (!set && open) { const q = start, fit = open.find(([a, b]) => Math.max(q, a) + dur <= b) || open.find(([, b]) => b > q);
        if (fit) start = Math.ceil(Math.max(q, fit[0]) / 15) * 15; }
      cur = start + dur;
      const slot = { start, end: cur, set, arrive, tight: set && x.at < arrive && (i > 0 || !!firm), hours: null };
      if (open && !open.length) slot.hours = 'closed';
      else if (open) { const w = open.find(([a, b]) => a <= start && start < b);
        if (!w) { slot.hours = 'notOpen'; const nx = open.find(([a]) => a > start) || open[0]; slot.opens = nx[0]; }
        else if (cur > w[1]) { slot.hours = 'closesSoon'; slot.closes = w[1]; } }
      return slot;
    });
    const end = cur + (slots.length ? tail || 0 : 0);
    return { slots, end, over: end > to };
  }
  // Opening hours from OpenStreetMap's opening_hours tag, as a week of [from, to] minute pairs (0 = Sunday; [] = closed).
  // Reads days, day ranges, times, "off" and 24/7; skips public-holiday rules. Anything else (months, sunrise, "+") gives null:
  // unknown hours never block a plan.
  const OSM_DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  function parseHours(text) {
    const s = String(text == null ? '' : text).trim(); if (!s || s.length > 300) return null;
    if (/^24\/7$/.test(s)) return Array.from({ length: 7 }, () => [[0, 1440]]);
    const week = Array.from({ length: 7 }, () => null);
    for (const raw of s.split(';')) { const rule = raw.trim(); if (!rule) continue;
      if (/^(PH|SH)\b/.test(rule)) continue;
      const m = /^(?:((?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?(?:,(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)*)(?:,PH)?\s+)?(off|closed|\d\d:\d\d-\d\d:\d\d(?:,\d\d:\d\d-\d\d:\d\d)*)$/.exec(rule);
      if (!m) return null;
      const days = new Set();
      if (!m[1]) for (let d = 0; d < 7; d++) days.add(d);
      else for (const part of m[1].split(',')) { const [a, b] = part.split('-').map(d => OSM_DAYS.indexOf(d));
        if (b === undefined) days.add(a); else for (let d = a; ; d = (d + 1) % 7) { days.add(d); if (d === b) break; } }
      let times = [];
      if (!/^(off|closed)$/.test(m[2])) for (const r of m[2].split(',')) {
        const [h1, n1, h2, n2] = r.match(/\d\d/g).map(Number);
        if (h1 > 24 || h2 > 24 || n1 > 59 || n2 > 59) return null;
        const a = h1 * 60 + n1; let b = h2 * 60 + n2; if (b <= a) b += 1440;
        times.push([a, b]); }
      times = times.sort((x, y) => x[0] - y[0]);
      days.forEach(d => { week[d] = times.map(t => t.slice()); });
    }
    return week.some(Boolean) ? week.map(d => d || []) : null;
  }
  // What a vertical swipe on the phone sheet does: dy is how far the finger moved (down is positive), top is how far the sheet was scrolled.
  function sheetSwipe(dy, top, full) {
    if (dy <= -60 && !full) return 'full';
    if (dy >= 100 && top <= 0) return 'close';
    return null;
  }
  // Opening times to show people: Monday first, today marked, and a short line for today. Hours we can't read are shown as written.
  const WEEK_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function hoursView(text, now) {
    const raw = String(text == null ? '' : text).trim().slice(0, 300); if (!raw) return null;
    const week = parseHours(raw); if (!week) return { rows: [], today: '', raw };
    const hm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const span = t => t.map(([a, b]) => a === 0 && b >= 1440 ? 'Open 24 hours' : `${hm(a)}–${hm(b)}`).join(', '), wd = (now || new Date()).getDay();
    const rows = [1, 2, 3, 4, 5, 6, 0].map(d => ({ day: WEEK_NAMES[d], text: week[d].length ? span(week[d]) : 'Closed', today: d === wd }));
    const t = week[wd], today = !t.length ? 'Closed today' : t.length === 1 && t[0][0] === 0 && t[0][1] >= 1440 ? 'Open 24 hours today' : `Open today ${span(t)}`;
    return { rows, today };
  }
  // One day's hours as a short line for a card ('' when unknown).
  const hhmm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const spanText = t => t.map(([a, b]) => `${hhmm(a)}–${hhmm(b)}`).join(', ');
  const allDay = t => t.length === 1 && t[0][0] === 0 && t[0][1] >= 1440;
  function dayHours(week, wd) {
    const t = week && week[wd]; if (!t) return '';
    return !t.length ? 'Closed' : allDay(t) ? 'Open 24 hours' : 'Open ' + spanText(t);
  }
  // The usual hours across the week (the most common span), and the days it's closed.
  function hoursShort(week) {
    if (!week) return '';
    if (week.every(allDay)) return 'Open 24 hours';
    const open = week.map(spanText).filter(Boolean); if (!open.length) return '';
    const n = {}; open.forEach(x => { n[x] = (n[x] || 0) + 1; });
    const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0], closed = [1, 2, 3, 4, 5, 6, 0].filter(d => !week[d].length).map(d => WEEK_NAMES[d]);
    return `${top}${open.length === 7 && n[top] === 7 ? ' daily' : n[top] < open.length ? ' most days' : ''}${closed.length ? ' · closed ' + closed.join(', ') : ''}`;
  }
  // Traveller Plus: our own database and the cheaper map APIs come first. Claude is called only when they found fewer than
  // `min` places, or when the member asked for it (for example "Ask Claude").
  const needsClaude = ({ found = 0, min = 0, asked = false } = {}) => !!asked || found < min;
  // An imported list goes to Claude only when we can't place most of it ourselves (no link, address, area or map point).
  const listNeedsClaude = entries => !(entries || []).length || entries.filter(e => !e.url && !e.where && e.lat === undefined).length > entries.length / 2;
  // Flight and hotel questions: none on a day trip; each starts folded unless something is already filled in.
  function bookingAsks(t) {
    if (!t || !t.nights) return { show: false, flOpen: false, stayOpen: false };
    const f = t.flights || {}, has = o => !!o && Object.values(o).some(Boolean);
    return { show: true, flOpen: has(f.arr) || has(f.dep), stayOpen: Object.values(t.stays || {}).some(s => s && s.kind && s.kind !== 'none') };
  }
  // Top picks: a short list first (up to `max`), the rest behind "Show all".
  function shortPicks(ranked, chosen, max = 5) {
    const list = ranked || [];
    return { shown: list.slice(0, max), hidden: list.slice(max), chosen: (chosen || []).length };
  }
  // Profile place cards: each place you've rated or added your own photos to, once, best rated first.
  function placeCards(src, self) {
    const seen = new Set(), out = [];
    (src || []).forEach(({ x, city }) => { if (!x || seen.has(x)) return; seen.add(x);
      const own = (x.photos || []).filter(p => !p.by || p.by === self);
      if (own.length || x.rating > 0) out.push({ x, city, src: own.length ? own[0].src || '' : '', n: own.length, rating: x.rating || 0 }); });
    return out.sort((a, b) => b.rating - a.rating);
  }
  // When a place is closed on the day it's planned for, move it to the nearest day of the trip it's open (by distance to that
  // day's stops). weekOf(stop) gives a week from parseHours, or null; weekdays[i] is day i's weekday. Returns `days` when nothing moves.
  function openDays(days, weekOf, weekdays) {
    let out = null;
    (days || []).forEach((d, i) => d.forEach(x => {
      const w = weekOf(x); if (!w || !w[weekdays[i]] || w[weekdays[i]].length) return;
      const cur = out || days, ok = cur.map((_, j) => j !== i && w[weekdays[j]] && w[weekdays[j]].length > 0);
      if (!ok.some(Boolean)) return;
      const dist = cur.map((dd, j) => !ok[j] ? Infinity : dd.length ? dd.reduce((a, y) => a + km(y, x), 0) / dd.length : 1e6);
      const to = dist.indexOf(Math.min(...dist));
      out = cur.map((dd, j) => j === i ? dd.filter(y => y !== x) : j === to ? [...dd, x] : dd);
    }));
    return out || days;
  }
  // A start time set for one day means nothing on another, so it goes when a stop changes day; the length of stay stays.
  function timesAfterMove(times, id, fromDay, toDay) {
    const t = { ...(times || {}), d: { ...((times && times.d) || {}) }, i: { ...((times && times.i) || {}) } };
    if (fromDay !== toDay && t.i[id]) { const { at, ...rest } = t.i[id]; if (Object.keys(rest).length) t.i[id] = rest; else delete t.i[id]; }
    return t;
  }
  const isMin = v => Number.isInteger(v) && v >= 0 && v < 1440;
  function cleanTimes(t, nDays) {
    const out = { d: {}, i: {} }; if (!t || typeof t !== 'object') return out;
    Object.entries(t.d || {}).forEach(([k, v]) => { const n = Number(k); if (Number.isInteger(n) && n >= 0 && n < nDays && Array.isArray(v) && isMin(v[0]) && isMin(v[1]) && v[0] < v[1]) out.d[n] = [v[0], v[1]]; });
    Object.entries(t.i || {}).slice(0, 300).forEach(([k, v]) => { if (!/^[\w-]{1,80}$/.test(k) || !v || typeof v !== 'object') return; const o = {};
      if (isMin(v.at)) o.at = v.at; if (Number.isFinite(v.dur)) o.dur = Math.min(720, Math.max(15, Math.round(v.dur / 15) * 15));
      if (v.lock === true) o.lock = true; if (v.opt === true) o.opt = true;
      if (Object.keys(o).length) out.i[k] = o; });
    const k = [...new Set(Array.isArray(t.k) ? t.k : [])].filter(n => Number.isInteger(n) && n >= 0 && n < nDays).sort((a, z) => a - z); if (k.length) out.k = k;
    return out;
  }
  const CHECK_KINDS = ['food', 'sight', 'nature', 'activity', 'workshop', 'shopping', 'beauty'];
  function cleanCheckin(c, dayIds) {
    const ids = new Set(dayIds || []), went = [...new Set((c && c.went) || [])].filter(id => ids.has(id));
    const extra = ((c && c.extra) || []).map(x => ({ name: String((x && x.name) || '').replace(/\s+/g, ' ').trim().slice(0, 60), kind: CHECK_KINDS.includes(x && x.kind) ? x.kind : 'activity' }))
      .filter(x => x.name).slice(0, 8);
    return { went, extra };
  }
  // Points come only from confirmed places: stops people said they went to, and places they went instead.
  function confirmedStats(days, checkins) {
    const items = [];
    (checkins || []).forEach(c => { const day = (days || [])[c.day] || [];
      (c.went || []).forEach(id => { const x = day.find(y => y.id === id); if (x && reviewable(x)) items.push(x); });
      (c.extra || []).forEach(x => items.push({ name: x.name, kind: x.kind, extra: true })); });
    return { items, food: items.filter(x => x.kind === 'food').length, acts: items.filter(x => x.kind !== 'food').length, checked: (checkins || []).length };
  }

  // A place a traveller adds to the shared database. Throws a message for the form when it can't be used.
  function cleanPlace(p, city) {
    const t = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n), name = t(p && p.name, 80);
    if (name.length < 2) throw new Error('Add the place’s name');
    const lat = Number(p.lat), lon = Number(p.lon);
    if (p.lat == null || p.lon == null || !isFinite(lat) || !isFinite(lon) || km(city, { lat, lon }) > 60) throw new Error('We couldn’t find it on the map. Add an address or a Google Maps link.');
    const out = { name, kind: CHECK_KINDS.includes(p.kind) ? p.kind : 'activity', lat, lon };
    const url = t(p.url, 300); if (/^https:\/\/[^\s<>"']+$/i.test(url)) out.url = url;
    const cost = t(p.cost, 30); if (/^(Free|[£€$¥₹₩฿]?\s?\d[\d,.]{0,8}(\s?[A-Z]{3})?)$/i.test(cost)) out.cost = /^free$/i.test(cost) ? 'Free' : cost;
    const note = t(p.note, 120); if (note && !/[<>]/.test(note)) out.note = note;
    const area = t(p.area, 60); if (area && !/[<>]/.test(area)) out.area = area;
    out.vibes = Array.isArray(p.vibes) ? [...new Set(p.vibes)].filter(v => Object.prototype.hasOwnProperty.call(TASTES, v)).slice(0, 8) : [];
    const ws = cleanWorkshops(p.workshops); if (ws.length) out.workshops = ws;
    return out;
  }
  // Web Mercator view for a day map (Mapbox static images use 512px tiles): the zoom where every place fits with padding.
  const merc = (p, z) => { const W = 512 * Math.pow(2, z), s = Math.sin(p.lat * Math.PI / 180);
    return { x: (p.lon + 180) / 360 * W, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * W }; };
  function fitView(pts, w, h, pad) {
    const ok = (pts || []).filter(p => p && isFinite(p.lat) && isFinite(p.lon)); if (!ok.length) return null;
    const lat = Math.min(...ok.map(p => p.lat)), lat2 = Math.max(...ok.map(p => p.lat)), lon = Math.min(...ok.map(p => p.lon)), lon2 = Math.max(...ok.map(p => p.lon));
    const a = merc({ lat: lat2, lon }, 0), b = merc({ lat, lon: lon2 }, 0), dx = b.x - a.x, dy = b.y - a.y;
    const fit = Math.min(dx ? Math.log2((w - 2 * pad) / dx) : 99, dy ? Math.log2((h - 2 * pad) / dy) : 99);
    const z = Math.max(3, Math.min(15, Math.floor(fit * 100) / 100)), mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const W = 512, cy = mid.y / W, cLat = Math.atan(Math.sinh(Math.PI * (1 - 2 * cy))) * 180 / Math.PI;
    return { lat: Math.round(cLat * 1e5) / 1e5, lon: Math.round((mid.x / W * 360 - 180) * 1e5) / 1e5, z };
  }
  const toPx = (p, v, w, h) => { const c = merc(v, v.z), q = merc(p, v.z); return { x: w / 2 + q.x - c.x, y: h / 2 + q.y - c.y }; };
  // Traveller Plus (paid through Stripe). price: {amount in minor units, currency, interval}; plan: from my_plan().
  function priceText(p) {
    if (!p || !Number.isFinite(p.amount) || !/^[a-z]{3}$/.test(p.currency || '')) return '';
    let s; try { s = new Intl.NumberFormat('en-GB', { style: 'currency', currency: p.currency.toUpperCase(), minimumFractionDigits: p.amount % 100 ? 2 : 0 }).format(p.amount / 100); } catch (e) { return ''; }
    return p.interval ? `${s} a ${p.interval}` : s;
  }
  // Each Plus member gets this many Claude requests a month (counted by use_claude in the database).
  const CLAUDE_MONTH = 30, CLAUDE_CAP_MSG = `You’ve used this month’s ${CLAUDE_MONTH} Claude requests. More on the 1st.`;
  function planView(plan, now = Date.now()) {
    const day = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    if (!plan || !plan.paid) return { plus: false, title: 'Free plan',
      detail: plan && plan.customer && plan.status ? 'Your Traveller Plus has ended. Upgrade again any time.' : 'Upgrade to Traveller Plus to have Claude read your own lists and look places up for you.', action: 'upgrade' };
    const when = plan.renews && Date.parse(plan.renews) > now - 864e5 * 3 ? day(plan.renews) : null;
    const detail = plan.status === 'past_due' ? 'Your last payment didn’t go through. Update your card to keep Traveller Plus.'
      : plan.ends ? `Ends on ${when}. You can restart it any time before then.` : when ? `Renews on ${when}.` : 'Active.';
    const left = Number.isInteger(plan.claude_left) ? plan.claude_left : null;
    const uses = left === null ? '' : left > 0 ? ` ${left} of ${CLAUDE_MONTH} Claude requests left this month.` : ` ${CLAUDE_CAP_MSG}`;
    return { plus: true, title: 'Traveller Plus', detail: detail + uses, action: plan.customer ? 'manage' : null };
  }
  // Friends to suggest for a group trip: most shared past trips first, then in friend-list order.
  // trips: each a list of the handles who went. exclude: handles already on this trip.
  function suggestCompanions(friends, trips, exclude, limit = 6) {
    const out = new Set(exclude || []), seen = new Set(), list = [];
    (friends || []).forEach((h, i) => { if (h && !out.has(h) && !seen.has(h)) { seen.add(h); list.push({ h, n: 0, i }); } });
    const by = new Map(list.map(x => [x.h, x]));
    (trips || []).forEach(t => new Set(t || []).forEach(h => { const x = by.get(h); if (x) x.n++; }));
    return list.sort((a, b) => b.n - a.n || a.i - b.i).slice(0, limit).map(({ h, n }) => ({ h, n }));
  }
  // Trip length from a start and end date (YYYY-MM-DD), counted in UTC so clock changes don't matter.
  function utcDay(s) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); if (!m) return null;
    const t = Date.UTC(+m[1], m[2] - 1, +m[3]), d = new Date(t);
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === m[2] - 1 && d.getUTCDate() === +m[3] ? t : null; }
  function nightsBetween(start, end) { const a = utcDay(start), b = utcDay(end); return a === null || b === null || b < a ? null : Math.round((b - a) / 864e5); }
  function endDate(start, nights) { const a = utcDay(start); return a === null ? '' : new Date(a + (nights || 0) * 864e5).toISOString().slice(0, 10); }
  // A place Claude looked up from an uploaded list: like cleanPlace, but a place without a usable map point is kept
  // (the app finds it later or marks it "location to confirm"). At most 4 vibes. null when there is no real name.
  function cleanFound(p, city) {
    if (!p || typeof p !== 'object' || String(p.name == null ? '' : p.name).replace(/\s+/g, ' ').trim().length < 2 || /[<>]/.test(p.name)) return null;
    let out; try { out = cleanPlace(p, city); } catch (e) { out = cleanPlace({ ...p, lat: city.lat, lon: city.lon }, city); delete out.lat; delete out.lon; }
    out.vibes = out.vibes.slice(0, 4); return out;
  }
  // True when a place's location is already known, so the card must not ask the traveller to confirm it: an exact
  // spot, a Foursquare/OpenStreetMap match, or an address or area the traveller typed.
  // realCoords: the map spot is real (so opening hours can be looked up): exact, Foursquare/OpenStreetMap, or saved in our database / by other travellers with coordinates.
  const realCoords = o => !!o && typeof o === 'object' && !!(o.exact || (o.source && /Foursquare|OpenStreetMap/.test(o.source[0])) || ((o.src === 'db' || o.src === 'community') && Number.isFinite(o.lat) && Number.isFinite(o.lon)));
  const locationKnown = o => realCoords(o) || (!!o && typeof o === 'object' && typeof o.where === 'string' && !!o.where.trim());
  // Pricing, distance and vibe for a review card. from: {lat, lon, label} (the stay, or the city centre).
  function placeFacts(p, from) {
    const out = []; if (p.cost) out.push(String(p.cost));
    if (from && isFinite(p.lat) && isFinite(p.lon) && p.lat !== undefined) { const d = km(from, p);
      out.push(d < 0.2 ? `Under 200 m from ${from.label}` : `${d < 10 ? +d.toFixed(1) : Math.round(d)} km from ${from.label}`); }
    if (Array.isArray(p.vibes) && p.vibes.length) out.push('Vibe: ' + p.vibes.join(', '));
    return out;
  }

  // Where a place's price came from, most trustworthy first. paid: travellers' median spend in pounds (needs 2 or more).
  const LEVELS = { PRICE_LEVEL_FREE: 'Free', PRICE_LEVEL_INEXPENSIVE: 'Budget', PRICE_LEVEL_MODERATE: 'Mid-range', PRICE_LEVEL_EXPENSIVE: 'Pricey', PRICE_LEVEL_VERY_EXPENSIVE: 'Splurge' };
  const LEVEL_WORDS = new Set(Object.values(LEVELS));
  const realPrice = x => { const t = String(x == null ? '' : x).trim(); return LEVEL_WORDS.has(t) ? t : /[<>]/.test(t) ? '' : costOf(t); };
  const PRICE_FROM = [['list', 'your list'], ['paid'], ['official', 'official site'], ['google', 'Google Maps'], ['web', 'web'], ['saved', 'saved by travellers'], ['estimate', 'estimate']];
  function pickPrice(c) {
    if (!c || typeof c !== 'object') return null;
    for (const [k, label] of PRICE_FROM) {
      if (k === 'paid') { const p = c.paid; if (p && p.n >= 2 && Number.isFinite(p.gbp) && p.gbp >= 0) return { cost: p.gbp ? '£' + Math.round(p.gbp) : 'Free', from: `paid by ${p.n} travellers` }; continue; }
      const cost = realPrice(c[k]); if (cost) return { cost, from: label };
    }
    return null;
  }
  // A Google Maps (Places API) price: its range when it has one, like "10–20 EUR", else its price level in words.
  function googlePrice(g) {
    if (!g || typeof g !== 'object') return '';
    const r = g.priceRange || {}, a = r.startPrice || {}, b = r.endPrice || {}, cur = a.currencyCode || b.currencyCode, n = x => /^\d{1,6}$/.test(String(x.units)) ? String(Number(x.units)) : '';
    if (/^[A-Z]{3}$/.test(cur || '') && n(a)) return n(b) ? `${n(a)}–${n(b)} ${cur}` : `${n(a)}+ ${cur}`;
    return LEVELS[g.priceLevel] || '';
  }

  // The currency each country's prices are in, for prices written without one ("188") or with a shared sign ($, kr, ¥).
  const EURO = 'Austria|Belgium|Croatia|Estonia|Finland|France|Germany|Greece|Ireland|Italy|Netherlands|Portugal|Spain|Montenegro';
  const COUNTRY_CUR = { Malaysia: 'MYR', Indonesia: 'IDR', Thailand: 'THB', India: 'INR', Mexico: 'MXN', Philippines: 'PHP', 'South Africa': 'ZAR', Turkey: 'TRY',
    China: 'CNY', 'South Korea': 'KRW', Poland: 'PLN', Czechia: 'CZK', Hungary: 'HUF', Singapore: 'SGD', 'United Arab Emirates': 'AED', Qatar: 'QAR', Brazil: 'BRL',
    Jordan: 'JOD', Canada: 'CAD', Australia: 'AUD', 'New Zealand': 'NZD', USA: 'USD', Sweden: 'SEK', Japan: 'JPY', 'United Kingdom': 'GBP', Denmark: 'DKK',
    Switzerland: 'CHF', Norway: 'NOK', Iceland: 'ISK', Israel: 'ILS', 'Hong Kong': 'HKD', Cambodia: 'USD', Maldives: 'USD' };
  EURO.split('|').forEach(c => { COUNTRY_CUR[c] = 'EUR'; });
  const DOLLARS = ['USD', 'SGD', 'AUD', 'NZD', 'CAD', 'HKD'], KRONA = ['SEK', 'NOK', 'DKK', 'ISK'], NO_CENTS = ['IDR', 'KRW', 'JPY', 'HUF', 'ISK'];
  // Signs and words, longest first. A function picks by country.
  const CUR_SIGNS = [[/US\$|USD|US dollars?/i, 'USD'], [/S\$/, 'SGD'], [/HK\$/, 'HKD'], [/NZ\$/, 'NZD'], [/A\$|AU\$/, 'AUD'], [/C\$|CA\$/, 'CAD'], [/MX\$/, 'MXN'], [/R\$/, 'BRL'],
    [/\bRM\b|RM(?=\s?\d)|ringgit/i, 'MYR'], [/\bRp\.?|rupiah/i, 'IDR'], [/₱|\bpesos?\b/i, c => c === 'Mexico' ? 'MXN' : 'PHP'], [/Kč|\bKc\b/, 'CZK'], [/zł|\bzl\b|złoty|zloty/i, 'PLN'],
    [/\bFt\b|forint/i, 'HUF'], [/₺|\bTL\b|lira/i, 'TRY'], [/₪|\bNIS\b|shekels?/i, 'ILS'], [/\bQR\b|riyal/i, 'QAR'], [/\bJD\b|dinar/i, 'JOD'], [/\bDhs?\b|dirhams?/i, 'AED'],
    [/₹|\bRs\.?|rupees?/i, 'INR'], [/฿|\bbaht\b/i, 'THB'], [/₩|\bwon\b/i, 'KRW'], [/€|\beuros?\b/i, 'EUR'], [/£|\bpounds?\b|\bquid\b/i, 'GBP'],
    [/¥|\byen\b|\byuan\b|\bRMB\b/i, c => c === 'China' || /yuan|rmb/i.test(String(c)) ? 'CNY' : 'JPY'], [/\bkr\.?|kronor|kroner|krona|krone/i, c => KRONA.includes(COUNTRY_CUR[c]) ? COUNTRY_CUR[c] : 'SEK'],
    [/\$|dollars?/i, c => DOLLARS.includes(COUNTRY_CUR[c]) ? COUNTRY_CUR[c] : 'USD']];
  // A price from a traveller's own list, as "188 MYR", "10–20 EUR" or "Free". '' when it isn't a price we can read.
  function listPrice(text, country) {
    const t = String(text == null ? '' : text).trim().slice(0, 60); if (!t || /[<>]/.test(t)) return '';
    if (/\bfree\b/i.test(t)) return 'Free';
    let cur = ''; const code = /\b([A-Z]{3})\b/.exec(t);
    if (code && CURRENCIES[code[1]]) cur = code[1];
    else { const hit = CUR_SIGNS.find(([re]) => re.test(t)); if (hit) cur = typeof hit[1] === 'function' ? hit[1](country) : hit[1]; }
    if (!cur) cur = COUNTRY_CUR[country] || '';
    const m = /(\d[\d.,]*)\s*(k)?\b(?:\s*[-–]\s*(\d[\d.,]*)\s*(k)?\b)?/i.exec(t);
    if (!cur || !CURRENCIES[cur] || !m) return '';
    const num = (x, k) => { let v = x.replace(/[.,]$/, '');
      if (NO_CENTS.includes(cur) || /^\d{1,3}([.,]\d{3})+$/.test(v) && !/^\d{1,3}[.,]\d{3}$/.test(v)) v = v.replace(/[.,]/g, '');
      else if (/^\d{1,3}\.\d{3}$/.test(v) && NO_CENTS.includes(cur)) v = v.replace('.', '');
      else v = v.replace(/,/g, '');
      if (!/^\d{1,9}(\.\d{1,2})?$/.test(v)) return '';
      return k ? String(Math.round(Number(v) * 1000)) : v; };
    const a = num(m[1], m[2]), b = m[3] ? num(m[3], m[4]) : '';
    return a ? `${b ? a + '–' + b : a} ${cur}` : '';
  }

  // Which bottom-bar tab a screen belongs to. A trip's options and itinerary sit under My trips; signed out shows none.
  const NAV_TAB = { home: 'home', past: 'home', options: 'home', itinerary: 'home', 'new-place': 'new', 'new-details': 'new', friends: 'friends', profile: 'profile' };
  function navTab(view) { return Object.prototype.hasOwnProperty.call(NAV_TAB, view) ? NAV_TAB[view] : null; }

  // Michelin Guide awards on restaurants. One trusted source is accepted; verified means two different trusted sites agree.
  const AWARDS = { 'michelin-1': 1, 'michelin-2': 2, 'michelin-3': 3, bib: 0 };
  const AWARD_HOSTS = ['guide.michelin.com', 'eater.com', 'theinfatuation.com', 'worlds50best.com', 'cntraveler.com', 'timeout.com', 'theguardian.com', 'lonelyplanet.com', 'fodors.com', 'frommers.com', 'wikipedia.org'];
  function cleanAward(raw) {
    if (!raw || typeof raw !== 'object' || !Object.prototype.hasOwnProperty.call(AWARDS, raw.award) || !Array.isArray(raw.sources)) return null;
    const hosts = new Set();
    for (const u of raw.sources) { try { const h = new URL(u); const m = AWARD_HOSTS.find(x => h.hostname === x || h.hostname.endsWith('.' + x)); if (h.protocol === 'https:' && m) hosts.add(m); } catch (x) { /* ignore bad url */ } }
    if (hosts.size < 1) return null;
    const y = Number(raw.year);
    return { award: raw.award, year: Number.isInteger(y) && y >= 1990 && y <= 2100 ? y : null, verified: hosts.size >= 2 };
  }
  function awardView(a) {
    if (typeof a !== 'string' || !Object.prototype.hasOwnProperty.call(AWARDS, a)) return null;
    const n = AWARDS[a];
    return n ? { short: `${n} Michelin star${n > 1 ? 's' : ''}`, label: `Michelin Guide: ${n} star${n > 1 ? 's' : ''}`, stars: n } : { short: 'Bib Gourmand', label: 'Michelin Guide Bib Gourmand: good quality, good value', stars: 0 };
  }
  // Rows from public.michelin_awards for one city -> { name_key: { award, url? } }.
  function awardMap(rows) {
    const out = {};
    for (const r of Array.isArray(rows) ? rows : []) {
      if (!r || !/^[a-z0-9]{1,80}$/.test(r.name_key) || !awardView(r.award)) continue;
      out[r.name_key] = { award: r.award, ...(typeof r.url === 'string' && /^https:\/\/guide\.michelin\.com\//.test(r.url) ? { url: r.url } : {}) };
    }
    return out;
  }
  const awardFor = o => o && o.kind === 'food' ? awardView(o.award) : null;

  const api = { dayEnd, shedOverrun, OVERRUN_MINS, ratingView, placeRest, restEntries, refineOrder, restShare, lockedDays, restoreLocked, addedOnly, editNote, toggleLock, toggleItem, isPinned, isOptional, keptOnLocked, replanSplit, joinRest, routeKeepRest, endToDur, REST_NAMES, isRest, reviewable, restStop, cleanWorkshops, withWorkshops, wsKey, workshopVoteId, chosenWorkshops, awardMap, cleanAward, awardView, awardFor, AWARD_HOSTS, flightProgress, utcOffsetGuess, cleanTripFlight, sortTripFlights, flightLine, flightsByPerson, needsClaude, listNeedsClaude, dayHours, hoursShort, bookingAsks, shortPicks, placeCards, sheetSwipe, hoursView, dbVibes, fromDbVibes, checkinOpen, CHECKIN_GRACE_DAYS, groupBody, tasteText, isBookingUrl, findBookingLink, linkList, navTab, listPrice, COUNTRY_CUR, carousel, carouselPageOf, carouselPer, priceSource, cleanIdeas, pickPrice, googlePrice, cleanFound, locationKnown, placeFacts, nightsBetween, endDate, suggestCompanions, CLAUDE_CAP_MSG, priceText, planView, liveRefresh, levelGain, cleanSpend, placeRows, signedRows, fitView, toPx, fitNights, resizeDays, daySpend, tripOn, realCoords, dayTimes, mealOf, ensureMeals, MEAL_FROM, parseHours, openDays, timesAfterMove, cleanTimes, cleanPlace, dueCheckin, cleanCheckin, confirmedStats, setRates, movedOnly, arrangeDays, groupStays, TASTES, styleGroup, searchStyles, shownStyles, styleView, styleIcon, modeIcon, saveNoticeDue, whyText, cardBadge, tasteKeys, scorePlace, rankPlaces, voteSig, photoLevel, photoFolder, movePath, placeGroups, cleanPlaceInfo, backups, nearestDay, majority, choosePicks, addMissing, cleanRemoved, CURRENCIES, cleanCur, money, toGBP, priceGBP, itemCost, mealsPerDay, cleanBudget, spendCheck, dailyBudgetLevel, parseFlights, pickFlights, cleanFlights, airportOf, dayCaps, arrivalStart, departureEnd, costOf, kindFromSchema, cleanCard, cleanFares, realLegs, viaText, project, shortName, keyTags, priceTier, legCost, costText, leg, routeFrom, bestBase, cleanStays, cleanLegModes, mapsUrl, linkCheck, coordsFromUrl, parseCsv, parseRows, parseFile, docxText, xlsxRows, unzip, countries, parseEntries, placeKey, communityPicks, linkOk, planStops, stopOf, buildStops, lengthText, ZOOM, zoomBy, wheelFactor, packDays, tripPhase, happeningNow, colorFor, extOf, profilePhotos, prune, tripsLeft, KEEP, points, levelInfo, tierFor, TITLES, canViewProfile, travelStats, rewards, validImage, esc, km, travelMins, parseList, guessKind, tally, buildItinerary, legs, moveItem, shareText, validUsername, SPEED, optionView, TOP_RECS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TL = api;
})(this);
