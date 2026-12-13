// GET /api/places?c=<city id>[&i=<up to 4 interest keys>][&p=<budget level 1-4>] or ?c=<city id>&q=<search>: popular places plus places for the group’s interests, or a name search when q is given. From Foursquare and Geoapify / OpenStreetMap.
// Keys stay on the server. Answers are cached at the edge for 30 days, so each city costs a few API calls a month at most.
const CITIES = {"tokyo":[35.68,139.76],"kyoto":[35.01,135.77],"seoul":[37.57,126.98],"hanoi":[21.03,105.85],"bangkok":[13.76,100.5],"bali":[-8.65,115.22],"sydney":[-33.87,151.21],"lisbon":[38.72,-9.14],"paris":[48.86,2.35],"rome":[41.9,12.5],"barcelona":[41.39,2.17],"reykjavik":[64.15,-21.94],"marrakech":[31.63,-8],"capetown":[-33.92,18.42],"newyork":[40.71,-74.01],"mexico":[19.43,-99.13],"buenosaires":[-34.6,-58.38],"vancouver":[49.28,-123.12],"london":[51.51,-0.13],"dubai":[25.2,55.27],"crete":[35.34,25.13],"istanbul":[41.01,28.98],"amsterdam":[52.37,4.9],"berlin":[52.52,13.4],"prague":[50.08,14.44],"vienna":[48.21,16.37],"budapest":[47.5,19.04],"athens":[37.98,23.73],"copenhagen":[55.68,12.57],"edinburgh":[55.95,-3.19],"porto":[41.15,-8.61],"seville":[37.39,-5.98],"florence":[43.77,11.26],"dubrovnik":[42.65,18.09],"singapore":[1.35,103.82],"hongkong":[22.32,114.17],"taipei":[25.03,121.57],"osaka":[34.69,135.5],"chiangmai":[18.79,98.99],"cairo":[30.04,31.24],"riodejaneiro":[-22.91,-43.17],"lima":[-12.05,-77.04],"cusco":[-13.53,-71.97],"sanfrancisco":[37.77,-122.42],"losangeles":[34.05,-118.24],"queenstown":[-45.03,168.66],"madrid":[40.42,-3.7],"valencia":[39.47,-0.38],"milan":[45.46,9.19],"venice":[45.44,12.33],"naples":[40.85,14.27],"nice":[43.7,7.27],"lyon":[45.76,4.84],"munich":[48.14,11.58],"zurich":[47.37,8.54],"brussels":[50.85,4.35],"dublin":[53.35,-6.26],"stockholm":[59.33,18.07],"oslo":[59.91,10.75],"helsinki":[60.17,24.94],"tallinn":[59.44,24.75],"krakow":[50.06,19.94],"warsaw":[52.23,21.01],"split":[43.51,16.44],"santorini":[36.39,25.46],"tbilisi":[41.72,44.79],"amman":[31.95,35.93],"doha":[25.29,51.53],"mumbai":[19.08,72.88],"delhi":[28.61,77.21],"jaipur":[26.91,75.79],"kathmandu":[27.72,85.32],"colombo":[6.93,79.85],"male":[4.18,73.51],"kualalumpur":[3.14,101.69],"hochiminh":[10.78,106.7],"siemreap":[13.36,103.86],"manila":[14.6,120.98],"beijing":[39.9,116.4],"shanghai":[31.23,121.47],"melbourne":[-37.81,144.96],"auckland":[-36.85,174.76],"honolulu":[21.31,-157.86],"chicago":[41.88,-87.63],"neworleans":[29.95,-90.07],"miami":[25.76,-80.19],"toronto":[43.65,-79.38],"montreal":[45.5,-73.57],"havana":[23.11,-82.37],"cartagena":[10.39,-75.51],"bogota":[4.71,-74.07],"santiago":[-33.45,-70.67],"nairobi":[-1.29,36.82],"zanzibar":[-6.16,39.19],"accra":[5.6,-0.19],"mauritius":[-20.16,57.5],"victoriafalls":[-17.93,25.83]};
const { cleanPicks } = require('../places.js');
const { placeSig } = require('./sign.js');
const { placeKey } = require('../logic.js');
const FSQ = 'https://places-api.foursquare.com/places/search', GEO = 'https://api.geoapify.com/v2/places';
const cut = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = x => (typeof x === 'number' && isFinite(x) ? x : null);

// Foursquare names often carry emoji, "(CLOSED)", taglines after "|" or SHOUTING, which Google then cannot match.
// Only obvious clutter is removed; real suffixes such as "- Outer Market" stay.
function cleanName(raw) {
  let n = String(raw || '').normalize('NFC')
    .replace(/[\p{Extended_Pictographic}\u200d\ufe0f™®©]/gu, '')
    .replace(/\s*[([](?:temporarily\s+)?closed[^)\]]*[)\]]/gi, '')
    .replace(/\s+[-–—]\s*(?:temporarily\s+|permanently\s+)?closed\s*$/i, '')
    .replace(/\s+\|.*$/, '').replace(/\s+/g, ' ').trim();
  const letters = n.replace(/[^\p{L}]/gu, '');
  if (letters.length > 4 && n === n.toUpperCase()) n = n.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  return n;
}
// Schools, offices and buildings are not things to do; real classes (cooking, pottery, dance) are kept.
const NOT_ACTIVITY_CAT = /language school|high school|elementary|middle school|primary school|preschool|day ?care|driving school|test prep|tutoring|vocational|trade school|university|college|\boffice\b|coworking|co-working|\bbuilding\b|residential|apartment|condo|housing|corporate|business center|\bbank\b|dentist|doctor|hospital|clinic|real estate|government|embassy|law office|insurance/i;
const NOT_ACTIVITY_NAME = /\b(language|english|spanish|french|german|italian|japanese|chinese|korean)\s+(school|academy|institute|centre|center|classes)\b|\buniversit|\bcollege\b|\bcoworking\b|\bbusiness (centre|center)\b|\bapartments?\b/i;
const isNonActivity = (name, cat) => NOT_ACTIVITY_CAT.test(cat || '') || NOT_ACTIVITY_NAME.test(name || '');

function fromFoursquare(json, kind) {
  return ((json && json.results) || []).map(p => {
    const name = cleanName(cut(p.name, 80)).slice(0, 60), lat = num(p.latitude), lon = num(p.longitude), id = String(p.fsq_place_id || '');
    if (!name || lat === null || lon === null || !/^[A-Za-z0-9]{1,40}$/.test(id)) return null;
    const cat = cut(p.categories && p.categories[0] && p.categories[0].name, 40);
    if (isNonActivity(name, cat)) return null;
    return { name, kind: kind || kindOf(cat), lat, lon, note: (cat ? cat + ', p' : 'P') + 'opular on Foursquare', source: 'Foursquare', url: 'https://foursquare.com/v/' + id };
  }).filter(Boolean);
}

// An OpenStreetMap entry price ('charge' tag) as plain text, e.g. "22 EUR" or "€16.50"; 'Free' when it says so.
function cleanCharge(c) {
  if (typeof c !== 'string') return undefined; const t = c.trim();
  if (/^free$/i.test(t)) return 'Free';
  const m = /([£€$¥₹₩฿]\s?\d[\d,]{0,6}(?:\.\d{1,2})?|\d[\d,]{0,6}(?:\.\d{1,2})?\s?[A-Z]{3})/.exec(t);
  return m ? m[1] : undefined;
}
const OSM = { n: 'node', w: 'way', r: 'relation', node: 'node', way: 'way', relation: 'relation' };
const LABEL = [['entertainment.museum', 'Museum', 'sight'], ['heritage', 'Heritage site', 'sight'], ['entertainment.zoo', 'Zoo', 'activity'], ['entertainment.aquarium', 'Aquarium', 'activity'], ['leisure.park', 'Park', 'nature'], ['natural', 'Nature spot', 'nature'], ['beach', 'Beach', 'nature'],
  ['tourism.sights', 'Landmark', 'sight'], ['tourism.attraction', 'Attraction', 'sight'], ['entertainment', 'Things to do', 'activity']];
// Statues, artworks and plaques crowd city centres, so skip them and put heritage, museums and places with a Wikipedia page first.
const SKIP = /(^|\.)(memorial|artwork|clock|fountain|information|bench)(\.|$)/;
const BONUS = [['heritage', 3], ['entertainment.museum', 2], ['tourism.sights', 1], ['entertainment.zoo', 1], ['entertainment.aquarium', 1], ['leisure.park', 1]];
function fromGeoapify(json) {
  return ((json && json.features) || []).map(f => {
    const p = (f && f.properties) || {}, name = cut(p.name, 60), lat = num(p.lat), lon = num(p.lon), cats = p.categories || [];
    if (!name || lat === null || lon === null || cats.some(x => SKIP.test(x)) || /^[A-Z]{1,5}[_ -]?\d+$/.test(name)) return null;
    const hit = LABEL.find(([c]) => cats.some(x => x === c || x.startsWith(c + '.'))) || [null, 'Attraction', 'sight'];
    const raw = (p.datasource && p.datasource.raw) || {}, type = OSM[raw.osm_type], id = Number(raw.osm_id);
    const url = type && Number.isInteger(id) && id > 0 ? `https://www.openstreetmap.org/${type}/${id}` : undefined;
    const score = (raw.wikipedia ? 2 : 0) + (raw.wikidata ? 1 : 0) + BONUS.reduce((a, [c, n]) => a + (cats.some(x => x === c || x.startsWith(c + '.')) ? n : 0), 0);
    const cost = raw.fee === 'no' ? 'Free' : cleanCharge(raw.charge);
    return { score, item: { name, kind: hit[2], lat, lon, note: hit[1] + ', on OpenStreetMap', ...(url ? { source: 'OpenStreetMap', url } : {}), ...(cost ? { cost } : {}) } };
  }).filter(Boolean).sort((a, b) => b.score - a.score).map(x => x.item);
}

// Two picks from one list, one from the other, so food and sights both show; no repeats; 12 at most.
function mix(a, b) {
  const out = [], seen = new Set(), add = x => { const k = x && x.name.toLowerCase(); if (x && !seen.has(k)) { seen.add(k); out.push(x); } };
  for (let i = 0, j = 0; out.length < 12 && (i < a.length || j < b.length);) { add(a[i++]); add(a[i++]); add(b[j++]); }
  return out.slice(0, 12);
}

// Searches for the group's interests (from TL.tasteKeys). Only these keys reach Foursquare.
const INTERESTS = { adventure: 'outdoor adventure', nightlife: 'cocktail bar', romantic: 'rooftop', family: 'aquarium', museums: 'museum', markets: 'market',
  shopping: 'boutique', spa: 'spa', photo: 'scenic lookout', beaches: 'beach', music: 'live music', hikes: 'hiking trail', vegan: 'vegan restaurant', vegetarian: 'vegetarian restaurant', halal: 'halal restaurant' };
const EXTRA_KINDS = [['shopping', ['boutique', 'market']], ['beauty', ['spa', 'massage']], ['workshop', ['cooking class', 'craft workshop']]];
const cleanInterests = s => typeof s !== 'string' ? [] : [...new Set(s.split(','))].filter(k => Object.prototype.hasOwnProperty.call(INTERESTS, k)).sort().slice(0, 4);
const cleanQuery = q => { const s = String(q || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase(); return /^[\p{L}\p{N} '&.,-]{2,60}$/u.test(s) ? s : null; };
const kindOf = cat => /\bspa\b|salon|massage|beauty|nail|barber|hammam|sauna|wellness|day spa|bathhouse|onsen/i.test(cat) ? 'beauty'
  : /shopping|mall|boutique|clothing|\bstore\b|bookstore|flea market|department|souvenir|antique|gift shop|\bshop\b|vintage|outlet|bazaar|souk/i.test(cat) && !/food|grocery|supermarket|convenience|farmers/i.test(cat) ? 'shopping'
  : /restaurant|caf|bar\b|food|bakery|\bpub\b|bistro|diner|eatery|market/i.test(cat) ? 'food'
  : /school|class|workshop|studio|course|lesson|craft/i.test(cat) ? 'workshop'
  : /museum|exhibit|public art|monument|landmark|church|temple|shrine|castle|palace|gallery|historic|memorial|cathedral|mosque/i.test(cat) ? 'sight'
  : /park|garden|beach|trail|lake|mountain|forest|nature|reserve/i.test(cat) ? 'nature' : 'activity';

async function getJSON(url, headers) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error('Upstream ' + r.status);
  return r.json();
}

// With PLACES_KEY set, each pick carries a signature over the exact tuple the app keeps (see cleanPicks), so a
// traveller's browser can later ask /api/save-places to add it to the shared database without being able to forge places.
function signPicks(list, id, c) {
  const key = process.env.PLACES_KEY; if (!key) return list;
  return list.map(p => { const t = cleanPicks({ picks: [p] }, { lat: c[0], lon: c[1] })[0]; return t ? { ...p, sig: placeSig(key, id, t.slice(0, 7)) } : p; });
}

// Every place we fetch joins our own places database (listed for suggestions), so each city needs the APIs less over time.
// Only this server can write them (server key, see server_save_places); details already there are never overwritten.
function placeRowsFor(id, picks) {
  return (picks || []).map(p => { const name = cut(p && p.name, 80), name_key = placeKey(name).slice(0, 80), lat = num(p && p.lat), lon = num(p && p.lon);
    if (!name || !/^[a-z0-9]{1,80}$/.test(name_key) || lat === null || lon === null) return null;
    return { city_id: id, name, name_key, kind: p.kind, lat, lon, ...(/^https:\/\/[^\s<>"']{1,290}$/.test(p.url || '') ? { url: p.url } : {}), ...(p.cost ? { cost: cut(p.cost, 30) } : {}), ...(p.note ? { note: cut(p.note, 120) } : {}) };
  }).filter(Boolean);
}
async function saveToDb(id, rows) {
  if (!process.env.PLACES_KEY || !rows.length) return;
  const S = require('./stripe.js'); await S.rpc('server_save_places', { k: S.serverKey(process.env), rows });
}
async function remember(deps, id, picks) { try { await (deps.save || saveToDb)(id, placeRowsFor(id, picks)); } catch (e) { console.error('Saving places:', e && e.message); } }

// Each part of a city's list (food at a budget level, sights, shops, and every interest on its own) is saved once in our database and
// reused by every other combination, so a new combination of interests only asks the outside services for what is new.
// Only non-empty lists are saved; a saved part is checked again when read. Without the server key, nothing is saved or read.
const okPart = v => Array.isArray(v) && v.length > 0 && v.length <= 40 && v.every(p => p && typeof p.name === 'string' && p.name.length <= 80 && num(p.lat) !== null && num(p.lon) !== null && typeof p.kind === 'string');
async function dbPartGet(c, k) { if (!process.env.PLACES_KEY) return null; const S = require('./stripe.js'); return await S.rpc('search_part_get', { c, k }); }
async function dbPartPut(c, k, v) { if (!process.env.PLACES_KEY) return; const S = require('./stripe.js'); await S.rpc('search_part_put', { k: S.serverKey(process.env), c, part: k, v }); }
async function part(deps, id, name, make) {
  try { const hit = await (deps.partGet || dbPartGet)(id, name); if (okPart(hit)) return hit; } catch (e) { console.error('Saved part:', e && e.message); }
  const got = await make();
  if (okPart(got)) { try { await (deps.partPut || dbPartPut)(id, name, got); } catch (e) { console.error('Saving part:', e && e.message); } }
  return got;
}

async function handler(req, res, deps = {}) {
  const id = String((req.query && req.query.c) || ''), c = /^[a-z]{2,20}$/.test(id) && Object.prototype.hasOwnProperty.call(CITIES, id) ? CITIES[id] : null;
  if (!c) { res.setHeader('Cache-Control', 'no-store'); return res.status(404).json({ error: 'Unknown city' }); }
  const [lat, lon] = c, fk = process.env.FOURSQUARE_KEY, gk = process.env.GEOAPIFY_KEY, fh = { Authorization: 'Bearer ' + fk, 'X-Places-Api-Version': '2025-06-17', Accept: 'application/json' };
  if (req.query.q !== undefined) {
    const q = cleanQuery(req.query.q);
    if (!q) { res.setHeader('Cache-Control', 'no-store'); return res.status(400).json({ error: 'Search for 2 to 60 letters or numbers' }); }
    const found = fk ? await getJSON(`${FSQ}?ll=${lat},${lon}&radius=30000&query=${encodeURIComponent(q)}&limit=10&fields=fsq_place_id,name,latitude,longitude,categories`, fh)
      .then(j => fromFoursquare(j, null), e => (console.error('Foursquare search:', e.message), null)) : null;
    if (found && found.length) await remember(deps, id, found);
    res.setHeader('Cache-Control', found ? 'public, s-maxage=604800, stale-while-revalidate=86400' : 'no-store');
    return res.status(found ? 200 : 502).json({ picks: signPicks(found || [], id, c), credit: 'Places from Foursquare' });
  }
  const wants = cleanInterests(req.query.i), level = /^[1-4]$/.test(String(req.query.p)) ? Number(req.query.p) : 0;
  const price = level && level <= 2 ? '&max_price=' + level : '';
  const [food, sights, shops, ...liked] = await Promise.all([
    fk ? part(deps, id, 'food' + (price ? level : 0), async () => { const get = pr => getJSON(`${FSQ}?ll=${lat},${lon}&radius=8000&query=restaurant&sort=POPULARITY&limit=8${pr}&fields=fsq_place_id,name,latitude,longitude,categories`, fh).then(j => fromFoursquare(j, 'food'));
      try { const got = await get(price); return price && got.length < 3 ? await get('') : got; } catch (e) { console.error('Foursquare:', e.message); return []; } }) : [],
    gk ? part(deps, id, 'sights', () => getJSON(`${GEO}?categories=tourism.sights,tourism.attraction,entertainment.museum,entertainment.zoo,entertainment.aquarium,heritage,leisure.park&filter=circle:${lon},${lat},8000&bias=proximity:${lon},${lat}&limit=200&lang=en&apiKey=${encodeURIComponent(gk)}`)
      .then(fromGeoapify, e => (console.error('Geoapify:', e.message), []))) : [],
    // Shops, spas and workshops are thin in popular lists, so every trip gets a few of each.
    fk ? part(deps, id, 'shops', () => Promise.all(EXTRA_KINDS.map(([kind, queries]) => Promise.all(queries.map(q => getJSON(`${FSQ}?ll=${lat},${lon}&radius=10000&query=${encodeURIComponent(q)}&sort=RELEVANCE&limit=6&fields=fsq_place_id,name,latitude,longitude,categories`, fh)
      .then(j => fromFoursquare(j, null).filter(p => p.kind === kind), e => (console.error('Foursquare ' + q + ':', e.message), [])))).then(lists => mix(lists[0], lists[1] || []).slice(0, 3)))).then(l => l.flat())) : [],
    ...wants.map(k => fk ? part(deps, id, 'i:' + k + (/restaurant/.test(INTERESTS[k]) && price ? ':' + level : ''), () => getJSON(`${FSQ}?ll=${lat},${lon}&radius=10000&query=${encodeURIComponent(INTERESTS[k])}&sort=RELEVANCE&limit=4${/restaurant/.test(INTERESTS[k]) ? price : ''}&fields=fsq_place_id,name,latitude,longitude,categories`,
      fh).then(j => fromFoursquare(j, null), e => (console.error('Foursquare ' + k + ':', e.message), []))) : []),
  ]);
  // Interest picks first so the group's tastes survive the cap; the app ranks them all again for the group.
  const base = mix(sights, food), seen = new Set(), picks = [...liked.flat(), ...base.slice(0, 8), ...shops, ...base.slice(8)].filter(p => { const k = p.name.toLowerCase(); return seen.has(k) ? false : seen.add(k); }).slice(0, 28);
  if (picks.length) await remember(deps, id, picks);
  res.setHeader('Cache-Control', picks.length ? 'public, s-maxage=2592000, stale-while-revalidate=86400' : 'no-store');
  return res.status(picks.length ? 200 : 502).json({ picks: signPicks(picks, id, c), credit: 'Places from Foursquare and OpenStreetMap contributors' });
}

module.exports = handler;
Object.assign(module.exports, { handler, okPart, placeRowsFor, CITIES, fromFoursquare, fromGeoapify, mix, cleanQuery, cleanInterests, cleanCharge, kindOf, cleanName, isNonActivity });
