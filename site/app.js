/* Traveller page script: views, rendering and events. Pure logic lives in logic.js (tested); data access in db.js / localdb.js. */
{
const SELF = '~me'; // internal key for the signed-in user (never a valid username)
let LIVE = false;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], E = TL.esc;
// Language: the saved choice (else the browser's) sets menus, headings and activity cards, lang and dir; the picker lives in the profile.
let LANG = 'en'; const T = (k, p) => window.TLang.t(LANG, k, p);
(function () { const L = window.TLang; if (!L) return; try { LANG = L.pickLang(localStorage.getItem('traveller-lang'), navigator.languages); } catch (x) {}
  L.apply(document, LANG); const sel = document.getElementById('langSel'); if (!sel) return;
  L.LANGS.forEach(l => { const o = document.createElement('option'); o.value = l.code; o.lang = l.code; o.textContent = l.name; sel.appendChild(o); });
  sel.value = LANG;
  sel.addEventListener('change', () => { LANG = sel.value; try { localStorage.setItem('traveller-lang', LANG); } catch (x) {} L.apply(document, LANG); document.dispatchEvent(new Event('langchange')); });
})();
// No inline handlers (the CSP blocks them): images marked data-drop-broken vanish if they fail to load, and [data-close-dialog] closes its dialog.
document.addEventListener('error', e => { const t = e.target; if (t && t.matches && t.matches('img[data-drop-broken]')) t.remove(); }, true);
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-close-dialog]'); if (b) b.closest('dialog').close(); });
const CITIES = [['tokyo','Tokyo','Japan',35.68,139.76],['kyoto','Kyoto','Japan',35.01,135.77],['seoul','Seoul','South Korea',37.57,126.98],['hanoi','Hanoi','Vietnam',21.03,105.85],['bangkok','Bangkok','Thailand',13.76,100.5],['bali','Bali','Indonesia',-8.65,115.22],['sydney','Sydney','Australia',-33.87,151.21],['lisbon','Lisbon','Portugal',38.72,-9.14],['paris','Paris','France',48.86,2.35],['rome','Rome','Italy',41.9,12.5],['barcelona','Barcelona','Spain',41.39,2.17],['reykjavik','Reykjavik','Iceland',64.15,-21.94],['marrakech','Marrakech','Morocco',31.63,-8],['capetown','Cape Town','South Africa',-33.92,18.42],['newyork','New York','USA',40.71,-74.01],['mexico','Mexico City','Mexico',19.43,-99.13],['buenosaires','Buenos Aires','Argentina',-34.6,-58.38],['vancouver','Vancouver','Canada',49.28,-123.12],['london','London','United Kingdom',51.51,-0.13],['dubai','Dubai','United Arab Emirates',25.2,55.27],['crete','Crete','Greece',35.34,25.13],['istanbul','Istanbul','Turkey',41.01,28.98],['amsterdam','Amsterdam','Netherlands',52.37,4.9],['berlin','Berlin','Germany',52.52,13.4],['prague','Prague','Czechia',50.08,14.44],['vienna','Vienna','Austria',48.21,16.37],['budapest','Budapest','Hungary',47.5,19.04],['athens','Athens','Greece',37.98,23.73],['copenhagen','Copenhagen','Denmark',55.68,12.57],['edinburgh','Edinburgh','United Kingdom',55.95,-3.19],['porto','Porto','Portugal',41.15,-8.61],['seville','Seville','Spain',37.39,-5.98],['florence','Florence','Italy',43.77,11.26],['dubrovnik','Dubrovnik','Croatia',42.65,18.09],['singapore','Singapore','Singapore',1.35,103.82],['hongkong','Hong Kong','China',22.32,114.17],['taipei','Taipei','Taiwan',25.03,121.57],['osaka','Osaka','Japan',34.69,135.5],['chiangmai','Chiang Mai','Thailand',18.79,98.99],['cairo','Cairo','Egypt',30.04,31.24],['riodejaneiro','Rio de Janeiro','Brazil',-22.91,-43.17],['lima','Lima','Peru',-12.05,-77.04],['cusco','Cusco','Peru',-13.53,-71.97],['sanfrancisco','San Francisco','USA',37.77,-122.42],['losangeles','Los Angeles','USA',34.05,-118.24],['queenstown','Queenstown','New Zealand',-45.03,168.66]].concat(window.MORE_CITIES || []).map(([id,name,country,lat,lon])=>({id,name,country,lat,lon}));
const C = id => CITIES.find(c => c.id === id) || CITIES[0];
const cityOf = o => { const s = TL.stopOf(o); return s && CITIES.some(c => c.id === s) ? C(s) : trip.city; };
const NEWTAB = '<span class="sr"> (opens in a new tab)</span>';
// Map and website links for a place. Website links are https only; others were checked when they were added.
// Small line icons (24px grid, drawn with currentColor). Decorative: always next to text that says the same thing.
const ICON_PATHS = {
  rest:'<path d="M3 18V7M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.6"/>',
  food:'<path d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10M17 21V3c-2 1.5-3 4-3 7v3h3"/>',
  sight:'<path d="M3 21h18M5 21V10M9.5 21V10M14.5 21V10M19 21V10M2.5 10h19L12 3z"/>',
  nature:'<path d="M12 21v-6M12 3l6 8h-3l4 5H5l4-5H6z"/>',
  activity:'<path d="M4 8a2 2 0 0 0 0 4v4h16v-4a2 2 0 0 0 0-4V4H4zM13 4v2M13 10v2M13 16v-2"/>',
  workshop:'<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5S14 15 15.5 15H18a3 3 0 0 0 3-3c0-5-4-9-9-9z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15" cy="8" r="1"/>',
  shopping:'<path d="M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2"/>',
  beauty:'<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  pin:'<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  ticket:'<path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z"/><path d="M14 7v2M14 11v2M14 15v2"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  map:'<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>',
  coin:'<circle cx="12" cy="12" r="9"/><path d="M14.5 9.5a2.5 2 0 0 0-5 0c0 2.5 5 1.5 5 4a2.5 2 0 0 1-5 0M12 6v1.5M12 16.5V18"/>',
  ok:'<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.5L16 9.5"/>',
  warn:'<path d="M12 3l10 18H2zM12 10v5M12 18v.01"/>',
  area:'<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"/>',
  spark:'<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/>',
  list:'<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  star:'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  people:'<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M16 4a3 3 0 0 1 0 6M21 20a6 6 0 0 0-4-5.6"/>',
  lock:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', chev:'<path d="M6 9l6 6 6-6"/>', opt:'<circle cx="12" cy="12" r="8.5" stroke-dasharray="3 3"/><path d="M12 8v8M8 12h8"/>', clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', edit:'<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
  route:'<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>', check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  slides:'<rect x="3" y="5" width="5" height="14" rx="1.5"/><rect x="9.5" y="5" width="5" height="14" rx="1.5"/><rect x="16" y="5" width="5" height="14" rx="1.5"/>',
  oneday:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 9h16M9 13h6"/>', alldays:'<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>',
  today:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>'};
const ico = (k, cls) => `<svg class="gi${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON_PATHS[k] || ICON_PATHS.activity}</svg>`;
// Photo carousel: swipe or scroll on touch, Previous and Next buttons, and a counter for screen readers and sighted users alike.
function carousel(photos, label, report) { if (!photos.length) return ''; const many = photos.length > 1;
  return `<div class="car" role="group" aria-roledescription="carousel" aria-label="${E(label)}"><div class="car-track" tabindex="0" aria-label="${E(label)}. Scroll for more">` +
    photos.map((p, i) => `<figure class="car-slide" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${photos.length}"><img src="${p.src}" alt="${E(p.alt || label)}" loading="lazy">${report && p.id != null ? (p.mine ? `<button type="button" class="car-rep" data-unpp="${E(String(p.id))}" aria-label="Remove your photo ${i + 1} from this place">Remove</button>` : `<button type="button" class="car-rep" data-report="${E(String(p.id))}" aria-label="Report photo ${i + 1}">Report</button>`) : ''}</figure>`).join('') + '</div>' +
    (many ? `<button type="button" class="car-btn prev" data-car="-1" aria-label="Previous photo">‹</button><button type="button" class="car-btn next" data-car="1" aria-label="Next photo">›</button><span class="car-n" aria-live="polite">1 / ${photos.length}</span>` : '') + '</div>'; }
document.addEventListener('click', e => { const b = e.target.closest('[data-car]'); if (!b) return; const tr = b.closest('.car').querySelector('.car-track'); tr.scrollBy({left: +b.dataset.car * tr.clientWidth, behavior: 'smooth'}); });
document.addEventListener('scroll', e => { const tr = e.target; if (!(tr instanceof HTMLElement) || !tr.classList.contains('car-track')) return; const n = tr.parentNode.querySelector('.car-n'); if (!n) return;
  const i = Math.round(tr.scrollLeft / Math.max(1, tr.clientWidth)) + 1, all = tr.children.length; n.textContent = `${Math.min(all, i)} / ${all}`; }, true);
document.addEventListener('click', async e => { const b = e.target.closest('[data-unpp]'); if (!b) return; const id = b.dataset.unpp; b.disabled = true;
  try { await DB.unsharePhoto(/^\d+$/.test(id) ? +id : id); } catch (x) { b.disabled = false; toast('Couldn’t remove it just now. Try again.'); return; }
  const info = Object.values(PINFO).flatMap(m => Object.values(m)).flatMap(v => v.photos).find(p => String(p.id) === id);
  if (info && info.path) itemsAll().forEach(({x}) => (x.photos || []).forEach(p => { if (p.path === info.path && p.all) { delete p.all; queueSave(tripOfItem(x)); } }));
  Object.keys(PINFO).forEach(k => delete PINFO[k]); toast('Photo removed from this place'); if (trip && location.hash === '#options') renderOptions(); });
document.addEventListener('click', async e => { const b = e.target.closest('[data-report]'); if (!b) return; const id = b.dataset.report;
  try { await DB.reportPhoto(/^\d+$/.test(id) ? +id : id); b.disabled = true; b.textContent = 'Reported'; toast('Thanks. Photos reported by 3 travellers are hidden.'); } catch (x) { toast('Couldn’t report it just now. Try again.'); } });
// Places database: average ratings and public photos for the cities on a trip. Cached per city; refreshed after you rate or share.
const PINFO = {}, PINFO_LOADING = {};
// Michelin Guide awards per city, matched to places by name. Loaded once per city, then the open page is redrawn.
const AWARDS = {};
function loadAwards(cid) { if (!LIVE || !window.DB || !DB.cityAwards || AWARDS[cid]) return; AWARDS[cid] = {};
  DB.cityAwards(cid).then(rows => { AWARDS[cid] = TL.awardMap(rows); if (!Object.keys(AWARDS[cid]).length) return; if (location.hash === '#options' && trip) renderOptions(); else if (location.hash === '#itinerary' && trip) renderDays(); }).catch(() => {}); }
const refreshInfo = cid => { delete PINFO[cid]; loadPlaceInfo(cid); };
async function loadPlaceInfo(cid) { if (!LIVE || !window.DB || !DB.placeInfo || PINFO[cid] || PINFO_LOADING[cid]) return; PINFO_LOADING[cid] = true;
  try { const info = TL.cleanPlaceInfo(await DB.placeInfo(cid)), paths = Object.values(info).flatMap(v => v.photos.filter(p => p.path).map(p => p.path)), signed = paths.length ? await DB.sign(paths) : {};
    Object.values(info).forEach(v => { v.photos = v.photos.map(p => ({...p, src: p.src || signed[p.path], mine: !!(p.mine || (p.path && DB.user && p.path.startsWith(DB.user.id + '/')))})).filter(p => p.src); });
    PINFO[cid] = info; if (location.hash === '#options' && trip) renderOptions(); else if (location.hash === '#itinerary' && trip) renderDays(); } catch (x) { PINFO[cid] = {}; } finally { PINFO_LOADING[cid] = false; } }
// Real restaurant prices (from Google Maps, through a shared cache; see prices in api/claude-plus.js) instead of one
// typical price per country. Each restaurant is asked about once per visit; the answer is saved on the trip.
const PRICED = new Set();
async function loadFoodPrices(cid) { if (!apiSite() || !trip || !window.DB || !DB.token) return;
  const all = [...trip.options, ...(trip.days || []).flat()].filter(o => o && o.kind === 'food' && !o.cost && isFinite(o.lat) && isFinite(o.lon) && cityOf(o).id === cid);
  const need = [...new Map(all.map(o => [TL.placeKey(o.name), o])).entries()].filter(([k]) => k && !PRICED.has(cid + '|' + k)).slice(0, 20); if (!need.length) return;
  need.forEach(([k]) => PRICED.add(cid + '|' + k));
  try { const token = await DB.token(); if (!token) return;
    const r = await fetch('/api/plus?do=prices', {method:'POST', headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json'}, body:JSON.stringify({c:cid, places:need.map(([, o]) => ({name:o.name, lat:o.lat, lon:o.lon}))})});
    const got = r.ok ? ((await r.json()) || {}).prices || {} : {}; let n = 0;
    all.forEach(o => { const v = got[TL.placeKey(o.name)]; if (typeof v === 'string' && v && !/[<>]/.test(v)) { o.cost = v.slice(0, 30); n++; } });
    if (n) { if (LIVE) queueSave(trip); if (location.hash === '#options') renderOptions(); else if (location.hash === '#itinerary') renderDays(); } } catch (x) { /* keep the typical price */ } }
const placeInfoOf = o => ((PINFO[cityOf(o).id] || {})[TL.placeKey(o.name)]) || null;
// What travellers typically spent there (from feedback), for price estimates. Your own spend still wins (see TL.itemCost).
const withPaid = o => { const i = placeInfoOf(o); return i && i.paid != null ? {...o, paid:i.paid} : o; };
// Map, Website and Book links for a place (TL.linkList): https only, opened in a new tab without access back to this page.
const placeLinks = o => '<span class="plinks">' + TL.linkList(o, TL.mapsUrl(o.name, cityOf(o).name)).map(l =>
  `<a href="${E(l.url)}" class="pl-${l.t}" target="_blank" rel="noopener noreferrer${l.t === 'map' ? '' : ' nofollow'}">${l.t === 'book' ? ico('ticket') : ''}${E(l.t === 'book' ? 'Book now' : l.label)}<span class="sr"> ${l.t === 'map' ? 'of' : 'for'} ${E(o.name)}</span>${NEWTAB}</a>`).join('') + '</span>';
const TOP3 = ['bali','london','dubai']; // Tripadvisor Travelers' Choice 2026, Top Destinations
const PL = {
 tokyo:[['Senso-ji Temple','sight',35.7148,139.7967,'Tokyo’s oldest temple and its lantern-lit gate'],['Tsukiji Outer Market','food',35.6655,139.7707,'Tamagoyaki, fresh sushi and street snacks'],['Shibuya Crossing','activity',35.6595,139.7005,'The famous scramble, best from above'],['Meiji Jingu','sight',35.6764,139.6993,'Quiet forest shrine next to Harajuku'],['teamLab Planets','activity',35.6491,139.7898,'Walk-through digital art, bare feet'],['Shinjuku Gyoen','nature',35.6852,139.7101,'Big garden, great for a picnic'],['Golden Gai','food',35.694,139.7046,'Tiny bars packed into six alleys'],['Ueno Park','nature',35.7148,139.7731,'Museums, ponds and street food'],['Tokyo Skytree','sight',35.7101,139.8107,'Highest view over the city'],['Yanaka Ginza','food',35.7276,139.7653,'Old-town shopping street with snacks'],['Odaiba Seaside Park','nature',35.63,139.775,'Beach walk with bay views'],['Ichiran Ramen Shibuya','food',35.661,139.701,'Solo ramen booths, open late']],
 lisbon:[['Belém Tower','sight',38.6916,-9.216,'16th-century riverside fort'],['Jerónimos Monastery','sight',38.6979,-9.2068,'Grand Manueline cloisters'],['Pastéis de Belém','food',38.6975,-9.2033,'The custard tarts everyone queues for'],['Alfama walk','activity',38.7118,-9.13,'Steep lanes and fado bars'],['São Jorge Castle','sight',38.7139,-9.1335,'Castle walls over the old town'],['LX Factory','activity',38.7037,-9.1785,'Old mill full of shops and cafés'],['Time Out Market','food',38.7069,-9.1459,'Food hall with local chefs'],['Miradouro da Senhora do Monte','nature',38.7193,-9.1329,'Lisbon’s highest viewpoint'],['Gulbenkian Garden','nature',38.7372,-9.1545,'Calm garden and museum']],
 london:[['British Museum','sight',51.5194,-0.127,'World history under one roof, free entry'],['Borough Market','food',51.5055,-0.091,'London’s best-known food market'],['Tower of London','sight',51.5081,-0.0759,'Crown Jewels and 900 years of history'],['Hyde Park','nature',51.5073,-0.1657,'Boating on the Serpentine'],['Camden Market','food',51.5413,-0.1466,'Street food stalls by the canal'],['Tate Modern','sight',51.5076,-0.0994,'Modern art in a former power station'],['Sky Garden','activity',51.5112,-0.0835,'Free rooftop views, book ahead'],['Columbia Road Flower Market','activity',51.5292,-0.07,'Sunday-only flower market'],['Natural History Museum','sight',51.4967,-0.1764,'Dinosaurs and a blue whale']],
 dubai:[['Burj Khalifa','sight',25.1972,55.2744,'The world’s tallest building'],['Al Fahidi Historical District','sight',25.2637,55.2972,'Old wind-tower houses and museums'],['Gold Souk','activity',25.2697,55.2968,'Glittering market in Deira'],['Abra ride across Dubai Creek','activity',25.265,55.298,'A one-dirham water taxi'],['Dubai Frame','sight',25.2356,55.3003,'Old and new Dubai from a giant frame'],['Museum of the Future','sight',25.2192,55.2819,'Futuristic exhibits in a landmark building'],['Jumeirah Public Beach','nature',25.21,55.24,'Swim with a skyline view'],['Ravi Restaurant','food',25.2346,55.277,'Pakistani curries, open late'],['Dubai Miracle Garden','nature',25.06,55.244,'Huge flower displays, winter season only']],
 bali:[['Tegallalang rice terraces','nature',-8.4335,115.279,'Iconic green terraces near Ubud'],['Uluwatu Temple','sight',-8.8291,115.0849,'Clifftop temple, sunset kecak dance'],['Sacred Monkey Forest Sanctuary','nature',-8.5188,115.2586,'Temples and monkeys in Ubud'],['Tanah Lot','sight',-8.6212,115.0868,'Sea temple on a rock'],['Ubud Art Market','activity',-8.5069,115.2625,'Crafts, sarongs and souvenirs'],['Mount Batur sunrise trek','activity',-8.242,115.375,'Pre-dawn hike up a volcano'],['Tirta Empul','sight',-8.4152,115.3155,'Holy spring water temple'],['Jimbaran Bay seafood dinner','food',-8.7743,115.1641,'Grilled fish on the beach'],['Campuhan Ridge Walk','nature',-8.5032,115.253,'Easy ridge walk in Ubud']],
 paris:[['Louvre','sight',48.8606,2.3376,'Huge art museum, book ahead'],['Eiffel Tower','sight',48.8584,2.2945,'Classic views, go at sunset'],['Montmartre','activity',48.8867,2.3431,'Hilltop village and artists'],['Musée d’Orsay','sight',48.86,2.3266,'Impressionists in an old station'],['Le Marais','activity',48.859,2.362,'Boutiques and falafel'],['Jardin du Luxembourg','nature',48.8462,2.3372,'Palace gardens and pond boats'],['Marché des Enfants Rouges','food',48.8629,2.3615,'Paris’s oldest covered market'],['Canal Saint-Martin','nature',48.871,2.365,'Iron bridges and picnics']]};
const GENERIC = [['Old town walk','activity','Get your bearings on foot'],['Central food market','food','Local snacks and produce'],['City museum','sight','The story of the city'],['Riverside park','nature','Green space for a slow afternoon'],['Street food night market','food','Best after dark'],['Sunset viewpoint','nature','Golden hour over the rooftops'],['Cooking class','workshop','Learn a local dish'],['Local design shops','shopping','Makers, crafts and souvenirs'],['Main cathedral','sight','Landmark at the old square'],['Neighbourhood café crawl','food','Coffee in three districts']];
Object.entries(window.PLACES || {}).forEach(([id, p]) => { PL[id] = p.items.map(([n,k,la,lo,b,s]) => [n,k,la,lo,b,p.src[s]]); });
// Claude version: ask Claude for picks once per city, when the trip starts, and keep them in this browser.
let SAMPLE = null; if (window.claude && claude.use) claude.use('sample').then(s => { SAMPLE = s; }, () => {});
const AI_KEY = id => 'traveller-picks4-' + id, PLBY = {}, PLSIG = {};
try { Object.keys(localStorage).filter(k => k.startsWith('traveller-picks4-')).forEach(k => { const v = JSON.parse(localStorage.getItem(k)); const id = k.slice(17), items = Array.isArray(v) ? v : v && v.items, by = Array.isArray(v) ? 'claude' : v && v.by; if (Array.isArray(items) && items.length && !PL[id]) { PL[id] = items; PLBY[id] = by; PLSIG[id] = Array.isArray(v && v.sigs) ? v.sigs.filter(x => typeof x === 'string') : []; } }); } catch (x) {}
// Picks come from Claude in the Claude version, and from Foursquare and OpenStreetMap (via /api/places) on the live site.
const apiSite = () => LIVE && !window.TRAVELLER_CONFIG.local;
const canFetchPicks = () => !!SAMPLE || apiSite();
// Traveller Plus (see refreshPlus). With Plus on the live site, Claude sorts the map APIs' places for the group and adds a few.
let PLAN = null, PRICE = null;
const plusOn = () => apiSite() && !!(PLAN && PLAN.paid);
async function claudePlus(what, body) {
  const token = window.DB && DB.token ? await DB.token() : null; if (!token) return null;
  const r = await fetch('/api/plus?do=' + what, {method:'POST', headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json'}, body:JSON.stringify(body)});
  if (r.status === 429) { const j = await r.json().catch(() => ({})); if (j.error === 'month_cap') { PLAN = PLAN && {...PLAN, claude_left:0}; paintPlan(); return {capped:true}; } }
  return r.ok ? r.json() : null;
}
const tasteList = t => { const g = groupTastes(t); return [...new Set([...g.trip, ...g.people.flat(), ...g.diet])].filter(x => typeof x === 'string').slice(0, 20); };
// What Claude hears about the group: each traveller's tastes on their own, and dietary needs as must-haves.
const groupOf = t => TL.groupBody(groupTastes(t));
const curateBody = (t, c, picks, q) => ({c:c.id, picks:picks.slice(0, 60), tastes:tasteList(t), group:groupOf(t), budget:t.budget ? budgetLevel(t) || 0 : 0, ...(q ? {q} : {})});
// Everyone's vibes and interests: the trip's settings, then each member's own style.
function groupTastes(t) { const hs = t.friends.filter(f => f.h && f.st !== 'guest').map(f => f.h); if (isMember(t)) hs.push(keyOf(t.ownerId));
  return {trip:[...t.vibes, ...t.prefs], people:[[...ME.vibes, ...ME.prefs], ...[...new Set(hs)].filter(h => h && h !== SELF).map(h => STY[h] || [])], diet:[...t.diet]}; }
// Which interest searches and budget level the live picks were fetched for, e.g. "museums,spa|2".
const pickSig = t => { const g = groupTastes(t); return TL.tasteKeys([g.trip, ...g.people], g.diet).join(',') + '|' + (t.budget ? budgetLevel(t) || '' : '') + (plusOn() ? '|plus' : ''); };
async function fetchPicks(c, sig) {
  if (SAMPLE) return { by:'claude', raw: await SAMPLE.json(picksPrompt(c, trip && trip.budget ? budgetLevel(trip) : undefined)) };
  const [i, p] = (sig || '|').split('|');
  const r = await fetch('/api/places?v=6&c=' + encodeURIComponent(c.id) + (i ? '&i=' + encodeURIComponent(i) : '') + (p ? '&p=' + p : ''));
  if (!r.ok) throw new Error('Places service ' + r.status);
  return { by:'api', raw: await r.json() };
}
// Live picks are fetched again when the group's tastes or budget change, and new places join the list.
const havePicks = (c, sig) => !!PL[c.id] && (!apiSite() || (PLSIG[c.id] || []).includes(sig));
async function aiPicks(c, sig) {
  if (havePicks(c, sig) || !canFetchPicks()) return false;
  let got = await fetchPicks(c, sig);
  if (got.by === 'api' && plusOn() && trip && Array.isArray(got.raw.picks) && got.raw.picks.length && TL.needsClaude({found:got.raw.picks.length, min:12})) {
    try { const cu = await claudePlus('curate', curateBody(trip, c, got.raw.picks)); if (cu && cu.ranked) got = {by:'plus', raw:cu}; } catch (x) {}
  }
  const items = cleanPicks(got.raw, c);
  if (items.length < (PL[c.id] ? 1 : 6)) return false;
  const old = PL[c.id] || [], keys = list => new Set(list.map(i => TL.placeKey(i[0])));
  // Claude's order goes first; other fetches add new places after the ones we have.
  PL[c.id] = (got.by === 'plus' ? [...items, ...old.filter(i => !keys(items).has(TL.placeKey(i[0])))] : [...old, ...items.filter(i => !keys(old).has(TL.placeKey(i[0])))]).slice(0, 60); PLBY[c.id] = got.by; PLSIG[c.id] = [...(PLSIG[c.id] || []), sig].slice(-6);
  try { localStorage.setItem(AI_KEY(c.id), JSON.stringify({by:got.by, items:PL[c.id], sigs:PLSIG[c.id]})); } catch (x) {}
  return true;
}
function loadPicks(t, c) {
  t.ai = t.ai || {}; t.aiSig = t.aiSig || {};
  if (LIVE && DB.listedPlaces && !DBN.has(c.id)) { dbPlaces(c).then(rows => { DBN.set(c.id, rows.length); loadPicks(t, c); }); return; }
  if (DBN.get(c.id) >= 20) return; // enough places travellers added: suggestions come from our database only
  const sig = apiSite() ? pickSig(t) : '';
  if (havePicks(c, sig) || !canFetchPicks() || t.ai[c.id] === 'loading' || (t.ai[c.id] && t.aiSig[c.id] === sig)) return;
  t.ai[c.id] = 'loading'; t.aiSig[c.id] = sig;
  aiPicks(c, sig).then(ok => { t.ai[c.id] = ok ? 'done' : 'failed';
    if (!ok || !t.stops.some(s => s.id === c.id)) return;
    const fresh = placesFor(c);
    if (!stopOpts(t, c.id).some(o => (t.votes[o.id] || []).length)) t.options = t.options.filter(o => TL.stopOf(o) !== c.id).concat(fresh);
    else { const names = new Set(t.options.map(o => TL.placeKey(o.name))), ids = new Set(t.options.map(o => o.id)); t.options = t.options.concat(fresh.filter(o => !o.extra && !names.has(TL.placeKey(o.name)) && !ids.has(o.id))); }
    if (LIVE && t.dbId) queueSave(t);
  }, e => { t.ai[c.id] = e && e.code === 'not_granted' ? 'off' : 'failed'; })
  .finally(() => { if (trip === t && location.hash === '#options') renderOptions(); });
}
// Places other travellers shared for this city (2+ people), plus your own.
const DBP = {}, DBN = new Map(), FED = new Set();
const dbPlaces = c => DBP[c.id] = DBP[c.id] || (LIVE && DB.listedPlaces ? DB.listedPlaces(c.id).catch(() => []) : Promise.resolve([]));
const dbId = (c, key) => `${c.id}-${3000 + [...key].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 900000, 7)}`;
function loadCommunity(t, c) {
  if (!LIVE || !DB.communityPlaces) return;
  dbPlaces(c).then(rows => { if (!rows.length) return; const have = new Set(t.options.map(o => TL.placeKey(o.name))), ids = new Set(t.options.map(o => o.id));
    const add = rows.filter(r => !have.has(TL.placeKey(r.name))).map(r => ({id:dbId(c, r.name_key), name:r.name, kind:r.kind, lat:r.lat, lon:r.lon, blurb:r.note || 'Added by a traveller', src:'db', exact:true,
      ...(r.url ? {source:['Website', r.url]} : {}), ...(r.cost ? {cost:r.cost} : {}), ...(r.area ? {where:r.area} : {}), ...(r.vibes && r.vibes.length ? {vibes:TL.fromDbVibes(r.vibes)} : {}), ...(r.kind === 'food' && TL.awardView(r.award) ? {award:r.award} : {}), ...(Array.isArray(r.workshops) && r.workshops.length ? {workshops:TL.cleanWorkshops(r.workshops)} : {})})).filter(o => !ids.has(o.id));
    if (!add.length) return; t.options = t.options.concat(add); if (t.dbId) queueSave(t); if (trip === t && location.hash === '#options') renderOptions(); });
  DB.communityPlaces(c.id).then(rows => { const have = new Set(t.options.map(o => TL.placeKey(o.name)));
    const add = TL.communityPicks(rows || []).filter(([n]) => !have.has(TL.placeKey(n))).map(([name,kind,lat,lon,blurb,source], i) => ({id:`${c.id}-${500+i}`, name, kind, lat, lon, blurb, src:'community', ...(source ? {source} : {})}));
    if (!add.length) return; t.options = t.options.concat(add); if (t.dbId) queueSave(t);
    if (trip === t && location.hash === '#options') renderOptions(); }, () => {});
}
async function renderMine() { const box = $('#mineBox'); if (!LIVE || !DB.mySharedPlaces || !trip) { box.hidden = true; return; }
  const c = stopFilter !== 'all' ? C(stopFilter) : trip.city; let rows = [];
  try { rows = await DB.mySharedPlaces(c.id); } catch (x) { box.hidden = true; return; }
  box.hidden = !rows.length; $('#mineCity').textContent = c.name;
  $('#mineList').innerHTML = rows.map(r => `<li><span>${E(r.name)}</span><button class="link" type="button" data-unshare="${E(String(r.id))}" aria-label="Stop sharing ${E(r.name)}">Stop sharing</button></li>`).join(''); }
$('#mineList').addEventListener('click', async e => { const b = e.target.closest('[data-unshare]'); if (!b) return; b.disabled = true;
  try { await DB.unsharePlace(isNaN(+b.dataset.unshare) ? b.dataset.unshare : +b.dataset.unshare); toast('No longer shared'); } catch (x) { toast('That didn’t work. Try again.'); }
  renderMine(); $('#paste').focus(); });
const placesFor = c => (PL[c.id] || GENERIC.map(([n,k,b],i)=>[n,k,c.lat+Math.sin(i*2.1)*.025,c.lon+Math.cos(i*2.1)*.03,b])).map(([name,kind,lat,lon,blurb,source,cost,sig],i)=>({id:c.id+'-'+i,name,kind,lat,lon,blurb,src:'rec',extra:i>=(PL[c.id] ? 40 : 8),...(source ? {source} : {}),...(cost ? {cost} : {}),...(sig ? {sig} : {})}));
const USERS = [['mia_travels','Mia','#ffc2cc'],['raj.k','Raj','#ffe08a'],['lena.w','Lena','#b5f0d3'],['tomo_t','Tomo','#d9d3ff'],['ade.o','Ade','#c9ebff'],['priya','Priya','#ffd6a8']].map(([h,n,c])=>({h,n,c}));
const VIBES = ['Relaxed','Adventure','Foodie','Culture','Nightlife','Nature','Romantic','Family'], PREFS = ['Museums','Markets','Hidden gems','Shopping','Spa & beauty','Photo spots','Beaches','Live music','Hikes'], DIET = ['Vegetarian','Vegan','Halal','Kosher','Gluten-free','Nut allergy','Dairy-free'];
// Pairs whose label follows the chosen language (index 1 is a getter, so destructuring reads the current words).
const tPair = (k, key) => { const a = [k]; Object.defineProperty(a, 1, { get: () => T(key), enumerable: true }); return a; };
const MODES = ['walk','cycle','transit','car'].map(k => tPair(k, 'mode.' + k));
// Category names follow the chosen language: each is a getter, so Object.entries(KINDS) and KINDS[k] always give the current words.
const KINDS = {}; ['food','sight','nature','activity','workshop','shopping','beauty'].forEach(k => Object.defineProperty(KINDS, k, { enumerable:true, get: () => T('kind.' + k) }));
const KCOL = {food:'#f2994a',sight:'#9d8df1',nature:'#2a9d8f',activity:'#e9c46a',workshop:'#e76f8a',shopping:'#5b8def',beauty:'#c06bd6',rest:'#8aa1b1'};
const SKIES = {tokyo:'#ffe4cc',reykjavik:'#dcebf5',paris:'#e9e4fb',bali:'#d4efe9',seoul:'#dcebf5',mexico:'#ffe4cc',hanoi:'#d4efe9',marrakech:'#fbefc6'};
const today = new Date(); today.setHours(0,0,0,0);
const dayStr = d => d.toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'});
const isoLocal = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const addDays = (d,n) => { const x = new Date(d); x.setDate(x.getDate()+n); return x; };
const parseDate = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y,m-1,d); };
const user = h => USERS.find(u => u.h === h) || (h ? {h, n:'Traveller', c:'#e3e8f2'} : undefined);
const av = (txt,col,label) => `<span class="av" style="background:${col}" ${label?`aria-label="${E(label)}" role="img"`:'aria-hidden="true"'}>${E(txt.slice(0,2).toUpperCase())}</span>`;

let trip = null, kindFilter = 'all', stopFilter = 'all', tripKind = 'stay', actQuery = '', found = [];
const TRIP_KINDS = [['stay','Holiday','Stay a few nights in one place.'],['day','Day trip','One day out, no overnight stay.'],['multi','Multi-city','Pick your first stop, then add more cities or countries.']];
const syncNights = t => { t.nights = t.stops.reduce((a, s) => a + s.nights, 0); };
const MAX_NIGHTS = 21;
// One city: the end date sets the length. Keep it in step with the start date and the nights.
function showEnd() { const t = trip, n = t.stops[0].nights, end = $('#end');
  end.value = TL.endDate(t.start, n); end.min = t.start || isoLocal(today); end.max = TL.endDate(t.start, MAX_NIGHTS);
  $('#nights').textContent = n ? TL.lengthText(n) : 'Day trip, back the same day'; $('#endErr').textContent = ''; bookAsks(); }
// Flight and hotel questions fold away, and don't show at all on a day trip. Opened ones stay open.
function bookAsks() { const a = TL.bookingAsks(trip);
  [['#flAsk', a.flOpen], ['#stayAsk', a.stayOpen]].forEach(([id, open]) => { const d = $(id); d.hidden = !a.show; if (open) d.open = true; }); }
function endProblem(v) { const n = TL.nightsBetween(trip.start, v);
  return n === null ? (v ? 'Pick an end date on or after the start date.' : 'Pick an end date.') : n > MAX_NIGHTS ? `Trips can be up to ${MAX_NIGHTS} nights. Pick an earlier end date.` : ''; }
const stopOpts = (t, c) => t.options.filter(o => TL.stopOf(o) === c);
function renderKinds() {
  $('#tripKind').innerHTML = TRIP_KINDS.map(([k,l]) => `<button type="button" class="chip" role="radio" aria-checked="${tripKind===k}" tabindex="${tripKind===k?0:-1}" data-tk="${k}">${l}</button>`).join('');
  $('#kindHint').textContent = TRIP_KINDS.find(x => x[0] === tripKind)[2]; }
$('#tripKind').addEventListener('click', e => { const b = e.target.closest('[data-tk]'); if (b) { tripKind = b.dataset.tk; renderKinds(); $(`[data-tk="${tripKind}"]`).focus(); } });
$('#tripKind').addEventListener('keydown', e => { const d = {ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key]; if (!d) return; e.preventDefault();
  const i = TRIP_KINDS.findIndex(x => x[0] === tripKind); tripKind = TRIP_KINDS[(i+d+3)%3][0]; renderKinds(); $(`[data-tk="${tripKind}"]`).focus(); });
function newTrip(city) {
  const fr = planWith ? [{h:planWith, st:LIVE ? 'pending' : 'in'}] : []; planWith = null;
  const nights = tripKind === 'day' ? 0 : tripKind === 'multi' ? 3 : 5;
  return {people:fr.length + 1, friends:fr, city, stops:[{id:city.id, nights}], multi:tripKind === 'multi', start:isoLocal(addDays(today,60)), nights, vibes:new Set(ME.vibes), prefs:new Set(ME.prefs), diet:new Set(ME.diet), mode:ME.mode, maxKm:ME.maxKm, options:placesFor(city), votes:{}, days:null, hist:[], stays:{}, legModes:{}};
}
function seedTokyo() {
  const t = newTrip(C('tokyo')); t.start = isoLocal(addDays(today,98)); t.people = 4;
  t.friends = [{h:'mia_travels',st:'in'},{h:'raj.k',st:'in'},{h:'lena.w',st:'pending'}];
  const seed = {0:['mia_travels','raj.k'],1:['mia_travels','raj.k'],2:['raj.k'],4:['mia_travels'],5:['mia_travels','raj.k'],6:['raj.k'],7:['mia_travels'],8:['raj.k']};
  t.options.forEach((o,i) => t.votes[o.id] = seed[i] ? seed[i].slice() : []);
  return t;
}

/* ---------- toast ---------- */
let tt; const toast = m => { const t = $('#toast'); t.setAttribute('role', /couldn.t|didn.t|can.t|failed|went wrong|try again/i.test(m) ? 'alert' : 'status'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(()=>t.classList.remove('on'), 5000); };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- routing ---------- */
const VIEWS = ['auth','home','friends','profile','past','new-place','new-details','options','itinerary'];
let viewing = SELF, e_prof = false;
function show() {
  let v = location.hash.slice(1) || 'home';
  if (!VIEWS.includes(v)) v = 'home';
  if (LIVE && !DB.user) v = 'auth'; else if (v === 'auth') v = 'home';
  $('.top nav').hidden = v === 'auth'; document.body.classList.toggle('hasnav', v !== 'auth');
  if (v === 'past' && !pastId) { location.hash = 'home'; return; }
  if (!['auth','home','friends','profile','past','new-place'].includes(v) && !trip) { location.hash = 'new-place'; return; }
  if (v === 'itinerary' && !trip.days) build();
  $$('.view').forEach(s => s.classList.toggle('on', s.id === v));
  const tab = TL.navTab(v); $$('[data-nav]').forEach(a => a.dataset.nav === tab ? a.setAttribute('aria-current','page') : a.removeAttribute('aria-current'));
  if (v === 'profile' && e_prof !== true) viewing = SELF; e_prof = false;
  ({auth:()=>{},home:renderHome,friends:renderFriendsPage,profile:renderProfile,past:renderPast,'new-place':startGlobe,'new-details':renderDetails,options:renderOptions,itinerary:renderDays})[v]();
  if (v !== 'new-place') stopGlobe();
  scrollTo(0,0); const h = $('#'+v+' h1'); h && h.focus({preventScroll:true});
}
addEventListener('hashchange', show);
const go = v => location.hash === '#'+v ? show() : (location.hash = v);
function steps() { const labels = ['Place','Details','Options and votes','Itinerary'];
  $$('.steps').forEach(o => { const n = +o.dataset.step; o.setAttribute('aria-label','Trip steps');
    o.innerHTML = labels.map((l,i)=>`<li class="${i+1<n?'done':''}" ${i+1===n?'aria-current="step"':''}><span class="sl">${l}</span></li>`).join(''); }); }

/* ---------- home ---------- */
const IC = {
 tokyo:'<circle cx="34" cy="12" r="6" fill="#f2994a" stroke="none" opacity=".8"/><path d="M6 14c8 2 28 2 36 0M9 20h30M14 14v28M34 14v28M24 20v-6"/>',
 kyoto:'<path d="M24 6v4M12 16h24l-4-6H16zM10 26h28l-5-6H15zM8 36h32l-5-6H13zM17 36v6h14v-6"/><circle cx="24" cy="4" r="1.5" fill="#f2994a"/>',
 paris:'<path d="M24 4v6M20 10h8l2 10h-12zM16 20h16M17 20l-5 22M31 20l5 22M12 34h24M19 42c0-6 10-6 10 0"/>',
 reykjavik:'<path d="M4 40l12-16 7 8 9-14 12 22z" fill="#d4efe9"/><path d="M6 12c6-5 12 4 18-1s12 4 18-1" stroke="#2a9d8f"/><path d="M8 18c6-4 12 3 18-1s10 3 14 0" stroke="#9d8df1"/>',
 bali:'<path d="M20 42c2-10 2-18 0-26"/><path d="M20 16c-6-6-12-4-14 0 6-2 10 0 14 0zM20 16c4-8 12-8 16-4-6-1-10 1-16 4zM20 16c2 2 8 4 10 10-6-4-8-6-10-10z" fill="#d4efe9"/><path d="M4 42c4-3 8 3 12 0s8 3 12 0 8 3 12 0" stroke="#2a9d8f"/><circle cx="38" cy="8" r="4" fill="#f2994a" stroke="none"/>',
 seoul:'<path d="M4 18c8 2 32 2 40 0l-4 6H8zM12 24v16M36 24v16M8 40h32M20 30h8v10h-8zM24 10l-12 8M24 10l12 8"/>',
 mexico:'<path d="M20 42V12a4 4 0 0 1 8 0v30M20 28h-6a3 3 0 0 1-3-3v-7M28 22h6a3 3 0 0 0 3-3v-5" fill="#d4efe9"/><path d="M12 42h24"/><circle cx="24" cy="8" r="2" fill="#f2994a" stroke="none"/>',
 hanoi:'<path d="M4 30L24 10l20 20c-12 4-28 4-40 0z" fill="#fbefc6"/><path d="M14 30c3 6 17 6 20 0"/><path d="M38 6v6" /><rect x="35" y="12" width="6" height="9" rx="3" fill="#f2994a" stroke="none"/>',
 marrakech:'<path d="M12 42V22a12 12 0 0 1 24 0v20M18 42V24a6 6 0 0 1 12 0v18M8 42h32"/><path d="M24 4v4M21 8h6l1 4h-8z" fill="#f2994a"/>',
 lisbon:'<rect x="8" y="14" width="32" height="20" rx="4" fill="#fbefc6"/><path d="M8 24h32M14 14v10M22 14v10M30 14v10M24 14V6M18 6h12M14 34v4M34 34v4M4 40h40"/>',
 bangkok:'<path d="M24 4v6M18 16l6-6 6 6M14 24l10-8 10 8M10 34l14-10 14 10M12 34v8M36 34v8M8 42h32"/>',
 sydney:'<path d="M6 36c4-12 10-18 14-20-2 8-2 14-2 20M18 36c4-12 10-18 14-20-2 8-2 14-2 20M30 36c3-8 7-12 10-14-1 6-1 10-1 14" fill="#e9e4fb"/><path d="M4 36h40M4 42c4-3 8 3 12 0s8 3 12 0 8 3 12 0" stroke="#2a9d8f"/>',
 rome:'<path d="M6 40V18c6-8 30-8 36 0v22M6 26h36M6 33h36M12 26v14M20 26v14M28 26v14M36 26v14"/>',
 newyork:'<path d="M18 42V14l6-8 6 8v28M22 20h4M22 26h4M22 32h4M8 42V26h10M30 30h10v12M4 42h40"/>',
 barcelona:'<path d="M10 42V18l3-10 3 10v24M20 42V14l3-10 3 10v28M30 42V18l3-10 3 10v24M6 42h36"/><circle cx="23" cy="20" r="2" fill="#f2994a" stroke="none"/>',
 seoul2:'', capetown:'<path d="M4 34h40L36 24H12z" fill="#d4efe9"/><path d="M4 40c4-3 8 3 12 0s8 3 12 0 8 3 12 0" stroke="#2a9d8f"/><circle cx="36" cy="12" r="4" fill="#f2994a" stroke="none"/>',
 london:'<path d="M18 42V14l6-8 6 8v28M18 14h12M21 20h6v6h-6zM14 42h20"/><circle cx="24" cy="23" r="2" fill="#f2994a" stroke="none"/><path d="M4 42c4-2 6-2 10 0"/>',
 dubai:'<path d="M24 4v6M22 10h4v8h-4zM20 18h8l1 10h-10zM18 28h12l2 14H16zM8 42h32"/><circle cx="38" cy="10" r="4" fill="#f2994a" stroke="none"/>',
 _:'<path d="M6 30l34-14-10 22-6-8-10 4z" fill="#d4efe9"/><path d="M24 30l16-14"/>'};
const cityIcon = id => `<svg class="ico" viewBox="0 0 48 48" fill="none" stroke="#1e2b2f" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[id]||IC._}</svg>`;
function postcard(c, sub, stamp, data, delId) {
  const card = `<button class="post" type="button" ${data}><span class="pic" style="background:linear-gradient(140deg,${SKIES[c.id]||'#e2f2ef'}cc,${SKIES[c.id]||'#e2f2ef'}33 75%)"><b>${E(c.name)}</b>${cityIcon(c.id)}<span class="stamp">${E(stamp)}</span></span><span class="meta">${E(c.country)}</span><span>${sub}</span></button>`;
  return delId == null ? card : `<div class="pwrap">${card}<button class="pdel" type="button" data-del="${E(String(delId))}" aria-label="Delete ${E(c.name)} trip"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>`;
}
function renderHome() { $("#h-home").textContent = `Hi ${ME.name}, where to next?`;
  if (LIVE) liveHomeCards(); else { const toTokyo = Math.round((addDays(today,98)-today)/864e5);
  $('#upcoming').innerHTML = postcard(C('tokyo'), `<span class="pill hot">Voting open</span> <span class="meta">4 going · 5 nights</span>`, `${toTokyo} days`, 'data-open="tokyo"') +
    postcard(C('reykjavik'), `<span class="pill">Solo</span> <span class="meta">Finish details · 4 nights</span>`, dayStr(addDays(today,70)), 'data-start="reykjavik"');
  $('#recent').innerHTML = postcard(C('paris'), `<span class="meta">Sep 2026 · 12 places visited</span>`, '★ 4.8', 'data-past="paris-2609"') + postcard(C('bali'), `<span class="meta">Jun 2026 · with Mia and Raj</span>`, '★ 4.6', 'data-past="bali-2606"'); }
  $('#recs').innerHTML = [['bali','No. 1 destination of 2026'],['london','No. 2 destination of 2026'],['dubai','No. 3 destination of 2026']]
    .map(([id,why]) => postcard(C(id), `<span class="meta">${E(why)}</span>`, 'Plan it', `data-start="${id}"`)).join('');
  $('#homeStyle').innerHTML = [...ME.vibes, ...ME.prefs, ...ME.diet, `${MODES.find(m=>m[0]===ME.mode)[1]}, up to ${ME.maxKm} km`].map(x => `<span class="pill">${E(x)}</span>`).join('');
  renderHomeSaved();
  $('#waitEmpty').hidden = !LIVE || !!($('#waitCi').children.length + $('#waitTrips').children.length + FR.incoming.length + $('#notices').children.length);
  $('#homeReq').innerHTML = FR.incoming.map(h => `<div class="note">${av(user(h).n,user(h).c)}<p><b>@${E(h)}</b> sent you a friend request</p><span><button class="btn sm" type="button" data-fr="accept" data-h="${E(h)}">Accept</button> <button class="link" type="button" data-fr="decline" data-h="${E(h)}">Decline</button></span></div>`).join('');
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-new],[data-open],[data-start],[data-req]'); if (!t) return;
  if (t.dataset.new !== undefined) { trip = null; planWith = null; go('new-place'); }
  else if (t.dataset.open === 'tokyo') { trip = seedTokyo(); go('options'); }
  else if (t.dataset.open === 'lisbon') { if (LIS) { trip = LIS; go('itinerary'); return; } trip = LIS = newTrip(C('lisbon')); trip.start = isoLocal(addDays(today,-2)); trip.people = 2; trip.friends=[{h:'mia_travels',st:'in'}]; trip.options.forEach(o=>trip.votes[o.id]=['sk']); go('itinerary'); }
  else if (t.dataset.start) { trip = newTrip(C(t.dataset.start)); go('new-details'); }
});

/* ---------- friends ---------- */
const FR = {friends:['mia_travels','raj.k','tomo_t','ade.o'], incoming:['priya'], sent:['lena.w']};
const INFO = {mia_travels:{trips:['Tokyo','Bali','Lisbon'],style:['Foodie','Culture']}, 'raj.k':{trips:['Tokyo','Bali'],style:['Adventure','Hikes']}, tomo_t:{trips:[],style:['Nightlife','Live music']}, 'ade.o':{trips:['Paris'],style:['Museums','Relaxed']}, priya:{trips:[],style:['Beaches']}, 'lena.w':{trips:[],style:['Nature']}};
let planWith = null;
function renderFriendsPage() { const q = $('#frFilter').value.trim().toLowerCase();
  $('#frSub').textContent = `${FR.friends.length} friends · ${FR.incoming.length} request${FR.incoming.length===1?'':'s'} waiting`;
  const list = FR.friends.map(user).filter(u => !q || u.n.toLowerCase().includes(q) || u.h.includes(q));
  $('#frList').innerHTML = list.map(u => { const i = INFO[u.h] || {trips:[],style:[]};
    return `<div class="frow">${av(u.n,u.c)}<div><b>${E(u.n)}</b> <span class="hint">@${E(u.h)}</span><br><span class="meta">${i.trips.length ? 'Trips together: '+E(i.trips.join(', ')) : 'No trips together yet'}</span>${(k => k.shown.length ? `<div class="frst">${styTags(k.shown, `${u.n}’s travel style`, x => ME.vibes.has(x) || ME.prefs.has(x))}${k.more ? `<span class="meta">+${k.more} more</span>` : ''}</div>` : '')(TL.keyTags(i.style, [...ME.vibes, ...ME.prefs]))}</div>
      <div class="acts"><button class="btn sm" type="button" data-prof="${E(u.h)}">View profile</button><button class="btn sm go" type="button" data-fr="plan" data-h="${E(u.h)}">Plan a trip</button><button class="link" type="button" data-fr="remove" data-h="${E(u.h)}" aria-label="Remove ${E(u.n)} from friends">Remove</button></div></div>`; }).join('')
    || `<p class="meta">${FR.friends.length ? 'No friends match that name.' : 'No friends yet. Search for a username to add someone.'}</p>`;
  $('#frReq').innerHTML = (FR.incoming.map(h => `<div class="frow">${av(user(h).n,user(h).c)}<div><b>${E(user(h).n)}</b> <span class="hint">@${E(h)}</span><br><span class="meta">Wants to be friends · profile visible once you accept</span></div><div class="acts"><button class="btn sm go" type="button" data-fr="accept" data-h="${E(h)}">Accept</button><button class="link" type="button" data-fr="decline" data-h="${E(h)}">Decline</button></div></div>`).join('') +
    FR.sent.map(h => `<div class="frow">${av(user(h).n,user(h).c)}<div><b>${E(user(h).n)}</b> <span class="hint">@${E(h)}</span><br><span class="meta">Request sent</span></div><div class="acts"><button class="link" type="button" data-fr="cancel" data-h="${E(h)}">Cancel</button></div></div>`).join(''))
    || '<p class="meta">No requests right now.</p>'; }
async function frSearch() { const q = $('#frQ').value.trim().replace(/^@/,'').toLowerCase(), err = $('#frErr'); $('#frRes').innerHTML = '';
  if (LIVE && TL.validUsername(q)) { try { (await DB.searchUsers(q)).forEach(r => { if (!USERS.some(u => u.h === r.username)) USERS.push({h:r.username, n:r.display_name, c:TL.colorFor(r.username), id:r.id, temp:true}); }); } catch (x) { err.textContent = 'Search failed. Check your connection and try again.'; return; } }
  if (!TL.validUsername(q)) { err.textContent = 'Usernames are 3 to 20 letters, numbers, dots or underscores.'; return; }
  const hits = USERS.filter(u => u.h.includes(q) && !FR.friends.includes(u.h) && !FR.sent.includes(u.h) && !FR.incoming.includes(u.h));
  err.textContent = hits.length ? '' : `No one new called @${q}. They may already be a friend, or not on Traveller yet.`;
  $('#frRes').innerHTML = hits.map(u => `<div class="frow">${av(u.n,u.c)}<div><b>${E(u.n)}</b> <span class="hint">@${E(u.h)}</span></div><div class="acts"><button class="btn sm" type="button" data-fr="add" data-h="${E(u.h)}">Send request</button></div></div>`).join(''); }
$('#frFind').onclick = frSearch;
$('#frQ').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); frSearch(); } });
$('#frFilter').addEventListener('input', renderFriendsPage);
const out = (arr, h) => { const i = arr.indexOf(h); if (i > -1) arr.splice(i, 1); };
document.addEventListener('click', e => { const b = e.target.closest('[data-fr]'); if (!b) return; const h = b.dataset.h, n = user(h).n, a = b.dataset.fr;
  if (LIVE && a !== 'plan') { liveFriend(a, h, n); return; }
  if (a === 'accept') { out(FR.incoming, h); FR.friends.push(h); toast(`You and ${n} are now friends`); }
  if (a === 'decline') { out(FR.incoming, h); toast('Request declined'); }
  if (a === 'cancel') { out(FR.sent, h); toast('Request cancelled'); }
  if (a === 'add') { FR.sent.push(h); $('#frRes').innerHTML = ''; $('#frQ').value = ''; toast(`Request sent to @${h}`); }
  if (a === 'remove') { out(FR.friends, h); toast(`${n} removed from friends`); }
  if (a === 'plan') { planWith = h; trip = null; toast(`Pick a place to go with ${n}`); go('new-place'); return; }
  $('#friends').classList.contains('on') ? renderFriendsPage() : renderHome(); });

/* ---------- globe ---------- */
const cv = $('#globe'), ctx = cv.getContext('2d');
const LANDPTS = (() => { const b = atob(window.LAND), W = 180, pts = [];
  for (let k=0;k<W*90;k++) if (b.charCodeAt(k>>3) & (1<<(k&7))) pts.push([89-2*Math.floor(k/W), -179+2*(k%W)]);
  return pts; })();
const COUNTRIES = TL.countries(CITIES);
let zoom = 1, country = null;
let rot = {lon:-20, lat:-15}, spin = true, raf = 0, drag = null, hover = null, sel = null, tween = null;
const R2 = Math.PI/180;
function proj(lat, lon, W, H, r) {
  const p = lat*R2, l = (lon + rot.lon)*R2, p0 = -rot.lat*R2;
  const cosc = Math.sin(p0)*Math.sin(p) + Math.cos(p0)*Math.cos(p)*Math.cos(l);
  return {x: W/2 + r*Math.cos(p)*Math.sin(l), y: H/2 - r*(Math.cos(p0)*Math.sin(p) - Math.sin(p0)*Math.cos(p)*Math.cos(l)), z: cosc};
}
function draw() {
  const dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== W*dpr) { cv.width = W*dpr; cv.height = H*dpr; }
  ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,W,H);
  const r = Math.min(W,H)*.42*zoom, sea = getComputedStyle(cv).color, land = getComputedStyle(cv.parentNode).color;
  const g = ctx.createRadialGradient(W/2-r*.35,H/2-r*.4,r*.1,W/2,H/2,r);
  g.addColorStop(0,'#ffffff'); g.addColorStop(.35,sea); g.addColorStop(1,sea);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(W/2,H/2,r,0,7); ctx.fill();
  ctx.fillStyle = land;
  for (const [la,lo] of LANDPTS) { const q = proj(la,lo,W,H,r); if (q.z > 0 && q.x > -r*.04 && q.x < W+r*.04 && q.y > -r*.04 && q.y < H+r*.04) { const s = r/zoom*.017*Math.min(zoom,1.6)*(.45+.55*q.z); ctx.globalAlpha = .45+.55*q.z; if (zoom > 1.2) { ctx.beginPath(); ctx.arc(q.x,q.y,s/2,0,7); ctx.fill(); } else ctx.fillRect(q.x-s/2,q.y-s/2,s,s); } }
  ctx.globalAlpha = 1;
  const font = '600 14px Plus Jakarta Sans, sans-serif', boxes = [];
  pins().forEach(c => { const q = proj(c.lat,c.lon,W,H,r); c._q = q; if (q.z < .05) return;
    const big = c === hover || c === sel, b = big ? 9 : 6, label = c.cities ? `${c.name} · ${c.cities.length} ${c.cities.length > 1 ? 'cities' : 'city'}` : c.name;
    ctx.fillStyle = '#e8772e'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(q.x,q.y-b,b,0,7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(q.x-3,q.y-b+5); ctx.lineTo(q.x,q.y+2); ctx.lineTo(q.x+3,q.y-b+5); ctx.fill();
    ctx.font = font; const w = ctx.measureText(label).width + 16, bx = [q.x-w/2, q.y-b*2-34, w, 26];
    if (big || (country && zoom > 1.5 && !boxes.some(o => bx[0] < o[0]+o[2] && o[0] < bx[0]+bx[2] && bx[1] < o[1]+o[3] && o[1] < bx[1]+bx[3]))) { boxes.push(bx); ctx.fillStyle = '#1e2b2f'; ctx.beginPath(); ctx.roundRect(q.x-w/2,q.y-b*2-34,w,26,13); ctx.fill(); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(label,q.x,q.y-b*2-16); }
  });
}
function loop() {
  if (tween) { const k = Math.min(1,(performance.now()-tween.t0)/900), e = k<.5?2*k*k:1-(-2*k+2)**2/2;
    rot.lon = tween.a.lon + (tween.b.lon-tween.a.lon)*e; rot.lat = tween.a.lat + (tween.b.lat-tween.a.lat)*e; zoom = tween.a.zoom + (tween.b.zoom-tween.a.zoom)*e; if (k===1) { tween = null; tween_done && tween_done(); } }
  else if (spin && !drag && !calm.matches) rot.lon += .08;
  draw(); raf = requestAnimationFrame(loop);
}
let tween_done = null;
function flyTo(c, done, z = zoom) { spin = false; let dl = ((-c.lon - rot.lon) % 360 + 540) % 360 - 180;
  tween = {t0:performance.now(), a:{...rot, zoom}, b:{lon:rot.lon+dl, lat:-c.lat, zoom:z}}; tween_done = done; if (calm.matches) { tween.t0 = -1e9; } }
// Country first: one pin per country; picking one zooms in and shows its cities.
const pins = () => country ? CITIES.filter(c => c.country === country.name) : COUNTRIES;
const countryOf = c => COUNTRIES.find(k => k.name === c.country);
function openCountry(k, done) { country = k; hover = null; sel = null; $('#gBack').hidden = false;
  $('#gTip').textContent = `Tap a city in ${k.name}`; renderCityList($('#q').value); flyTo(k, done, k.zoom); }
function allCountries() { country = null; hover = null; $('#gBack').hidden = true; $('#gTip').textContent = 'Drag to spin · tap a country';
  tween = {t0:performance.now(), a:{...rot, zoom}, b:{...rot, zoom:1}}; tween_done = null; if (calm.matches) tween.t0 = -1e9; renderCityList($('#q').value); }
$('#gBack').onclick = () => { allCountries(); cv.focus(); };
function startGlobe() { cancelAnimationFrame(raf); sel = null; spin = true; country = null; zoom = 1; $('#gBack').hidden = true; $('#gTip').textContent = 'Drag to spin · tap a country'; renderKinds(); renderCityList(''); loop(); }
function stopGlobe() { cancelAnimationFrame(raf); }
const hit = (x,y) => pins().find(c => c._q && c._q.z > .05 && Math.hypot(c._q.x-x, c._q.y-6-y) < 16);
const ptrs = new Map(); let pinch = null;
const zoomTo = f => { tween = null; spin = false; zoom = TL.zoomBy(zoom, f); };
const gap = () => { const [a, b] = [...ptrs.values()]; return Math.hypot(a.x-b.x, a.y-b.y) || 1; };
cv.addEventListener('pointerdown', e => { ptrs.set(e.pointerId, {x:e.clientX, y:e.clientY}); cv.setPointerCapture(e.pointerId);
  if (ptrs.size === 2) { drag = null; pinch = {d:gap(), z:zoom}; } else drag = {x:e.clientX, y:e.clientY, moved:0}; });
cv.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); pinch = drag = null; });
cv.addEventListener('wheel', e => { e.preventDefault(); zoomTo(TL.wheelFactor(e.deltaY * (e.deltaMode === 1 ? 16 : 1))); }, {passive:false});
$('#zIn').onclick = () => zoomTo(TL.ZOOM.step); $('#zOut').onclick = () => zoomTo(1/TL.ZOOM.step);
cv.addEventListener('pointermove', e => { const b = cv.getBoundingClientRect();
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, {x:e.clientX, y:e.clientY});
  if (pinch && ptrs.size === 2) { tween = null; spin = false; zoom = TL.zoomBy(pinch.z, gap()/pinch.d); }
  else if (drag) { const dx = e.clientX-drag.x, dy = e.clientY-drag.y; drag.moved += Math.abs(dx)+Math.abs(dy); rot.lon += dx*.35/zoom; rot.lat = Math.max(-80,Math.min(80,rot.lat+dy*.35/zoom)); drag.x = e.clientX; drag.y = e.clientY; spin = false; }
  else { hover = hit(e.clientX-b.left, e.clientY-b.top) || null; cv.style.cursor = hover ? 'pointer' : 'grab'; } });
cv.addEventListener('pointerup', e => { const b = cv.getBoundingClientRect(), wasClick = drag && drag.moved < 6; drag = null; ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null;
  if (wasClick) { const c = hit(e.clientX-b.left, e.clientY-b.top); if (c) c.cities ? openCountry(c) : pick(c); } });
cv.addEventListener('keydown', e => { if (e.key === 'Escape' && country) { e.preventDefault(); allCountries(); return; } if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomTo(TL.ZOOM.step); return; } if (e.key === '-') { e.preventDefault(); zoomTo(1/TL.ZOOM.step); return; } const m = {ArrowLeft:[8,0],ArrowRight:[-8,0],ArrowUp:[0,-8],ArrowDown:[0,8]}[e.key]; if (!m) return; e.preventDefault(); spin = false; rot.lon += m[0]; rot.lat = Math.max(-80,Math.min(80,rot.lat+m[1])); });
function pick(c) { if (!country || country.name !== c.country) { country = countryOf(c); $('#gBack').hidden = false; $('#gTip').textContent = `Tap a city in ${c.country}`; }
  sel = c; flyTo(c, () => {
  $('#cTitle').textContent = `${c.name}, ${c.country}?`;
  $('#cText').textContent = tripKind === 'day' ? `We’ll plan a day trip to ${c.name}.` : tripKind === 'multi' ? `${c.name} will be your first stop. You can add more cities and countries next.` : `We’ll start a trip to ${c.name}. You can add more stops on the next step.`;
  $('#confirm').showModal(); $('#cYes').focus(); }); }
$('#cYes').onclick = () => { $('#confirm').close(); trip = newTrip(sel); stopFilter = 'all'; loadPicks(trip, sel); loadCommunity(trip, sel); go('new-details'); };
$('#cNo').onclick = () => { $('#confirm').close(); sel = null; spin = !country; $('#q').focus(); };
function renderCityList(q) { q = q.trim().toLowerCase();
  const list = q ? CITIES.filter(c => c.name.toLowerCase().includes(q) || c.country.toLowerCase().includes(q)).slice(0, 8) : country ? CITIES.filter(c => c.country === country.name) : [];
  $('#qErr').textContent = !q && country ? `${country.name}: ${list.length} ${list.length > 1 ? 'cities' : 'city'}. Pick one on the globe or below.` : !q ? `${COUNTRIES.length} countries and ${CITIES.length} cities. Tap a country pin or type to search.` : list.length ? `${list.length} match${list.length>1?'es':''}` : 'No matches yet. Try a country, like Japan or Italy.';
  $('#topList').innerHTML = TOP3.map((id,i) => { const c = C(id); return `<button class="chip" type="button" data-city="${c.id}">${i+1}. ${E(c.name)} <span class="hint">${E(c.country)}</span></button>`; }).join('');
  $('#cityList').innerHTML = list.map(c => `<button class="chip" type="button" data-city="${c.id}">${E(c.name)} <span class="hint">${E(c.country)}</span></button>`).join('');
  if (q && list.length) { const k = countryOf(list[0]); if (country !== k) { country = k; $('#gBack').hidden = false; $('#gTip').textContent = `Tap a city in ${k.name}`; } spin = false; flyTo(list[0], null, k.zoom); hover = list[0]; }
}
$('#q').addEventListener('input', e => renderCityList(e.target.value));
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') { const b = $('#cityList button'); b && b.click(); } });
$('#topList').addEventListener('click', e => { const b = e.target.closest('[data-city]'); b && pick(C(b.dataset.city)); });
$('#cityList').addEventListener('click', e => { const b = e.target.closest('[data-city]'); b && pick(C(b.dataset.city)); });

/* ---------- details ---------- */
// Holiday style search: an ARIA 1.2 combobox with a listbox of matches. k is the chip group's data attribute
// (set: trip details, ts: trip settings, ed: edit profile); its sets are read when used, since they're rebuilt on open.
const SF_SETS = {set:() => trip, ts:() => tsDraft, ed:() => draft, gr:() => grDraft};
function styleFind(box) { const k = box.dataset.sf, inp = box.querySelector('input'), ul = box.querySelector('[role=listbox]'), say = box.querySelector('[role=status]'); let res = [], act = -1;
  const close = () => { ul.hidden = true; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); act = -1; };
  const mark = () => { [...ul.querySelectorAll('[role=option]')].forEach((li, i) => li.setAttribute('aria-selected', i === act));
    if (act >= 0) { inp.setAttribute('aria-activedescendant', `${ul.id}-${act}`); ul.children[act].scrollIntoView({block:'nearest'}); } else inp.removeAttribute('aria-activedescendant'); };
  const show = () => { const s = SF_SETS[k](), q = inp.value.trim(); if (!s || !q) { close(); say.textContent = ''; return; }
    res = TL.searchStyles(q, {exclude:[...s.vibes, ...s.prefs]}); act = res.length ? 0 : -1;
    ul.innerHTML = res.length ? res.map((n, i) => `<li role="option" id="${ul.id}-${i}" data-sfv="${E(n)}" aria-selected="false">${E(n)} <span class="hint">${TL.styleGroup(n) === 'vibes' ? 'vibe' : 'interest'}</span></li>`).join('')
      : `<li class="sfnone">No styles match “${E(q)}”. Try a shorter or different word.</li>`;
    ul.hidden = false; inp.setAttribute('aria-expanded', 'true'); mark();
    say.textContent = res.length ? `${res.length} style${res.length === 1 ? '' : 's'} found. Use the up and down arrows to choose, then Enter.` : 'No styles found.'; };
  const pick = n => { const s = SF_SETS[k](), g = TL.styleGroup(n); if (!s || !g) return; s[g].add(n);
    const el = document.querySelector(`[data-${k}="styles"]`); styleChips(el, s); const b = [...el.children].find(c => c.dataset.v === n); if (b) b.classList.add('new');
    inp.value = ''; close(); say.textContent = `Added ${n} to ${k === 'gr' ? 'this place’s vibes' : 'your holiday styles'}.`; inp.focus(); };
  inp.addEventListener('input', show);
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (ul.hidden) show(); else if (res.length) { act = (act + (e.key === 'ArrowDown' ? 1 : -1) + res.length) % res.length; mark(); } }
    else if (e.key === 'Enter' && !ul.hidden) { e.preventDefault(); if (act >= 0) pick(res[act]); }
    else if (e.key === 'Escape' && !ul.hidden) { e.preventDefault(); e.stopPropagation(); close(); } });
  inp.addEventListener('blur', close);
  ul.addEventListener('mousedown', e => e.preventDefault());
  ul.addEventListener('click', e => { const li = e.target.closest('[data-sfv]'); if (li) pick(li.dataset.sfv); }); }
$$('[data-sf]').forEach(styleFind);
// Holiday styles: vibes and interests in one group. Your picks show first, then popular ones, five at most;
// the rest sit behind a "+N more" chip. obj holds the vibes, prefs and diet sets. open: true or false to set, left out to keep.
const STYLE_POP = ['Relaxed', 'Foodie', 'Culture', 'Adventure', 'Nature', 'Hidden gems', 'Markets', 'Beaches', 'Museums', 'Nightlife', 'Romantic', 'Family', 'Shopping', 'Spa & beauty', 'Photo spots', 'Live music', 'Hikes'];
const chipKey = el => ['set', 'ts', 'ed', 'gr'].find(a => el.dataset[a]);
// The set a chip's value lives in: styles split into vibes or prefs; diet is its own set.
const setOf = (obj, k, v) => k === 'styles' ? obj[TL.styleGroup(v)] : obj[k];
function styleChips(el, obj, open) { const k = el.dataset[chipKey(el)]; if (k !== 'styles') return chipSet(el, DIET, obj[k]);
  if (open !== undefined) el.dataset.open = open ? '1' : ''; const isOpen = el.dataset.open === '1', picked = new Set([...obj.vibes, ...obj.prefs]), v = TL.styleView(STYLE_POP, picked, 5, isOpen);
  chipSet(el, v.shown, picked);
  if (v.more || isOpen) el.insertAdjacentHTML('beforeend', `<button type="button" class="chip more" data-more aria-expanded="${isOpen}">${isOpen ? 'Show fewer' : `+${v.more} more${v.hiddenPicked ? ` <span class="meta">(${v.hiddenPicked} picked)</span>` : ''}`}</button>`); }
document.addEventListener('click', e => { const b = e.target.closest('[data-more]'); if (!b) return; const el = b.parentElement, k = chipKey(el), s = k && SF_SETS[k]();
  if (!s) return; styleChips(el, s, el.dataset.open !== '1'); el.querySelector('[data-more]').focus(); });
const ICON0 = TL.styleIcon(''), sIco = k => `<svg class="si" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${(window.SI || {})[k] || ''}</svg>`;
// Travel style tags shown as icons; each one's name slides out on hover, keyboard focus or tap, and screen readers always hear it.
// list: style names, or [name, icon] pairs. same: marks tags you share.
const styTags = (list, label, same) => `<ul class="stys" aria-label="${E(label)}">${list.map(x => { const [n, i] = Array.isArray(x) ? x : [x, TL.styleIcon(x)];
  return `<li class="sty${same && same(n) ? ' same' : ''}" tabindex="0">${sIco(i)}<span class="lbl">${E(n)}${same && same(n) ? '<span class="sr"> (you both like this)</span>' : ''}</span></li>`; }).join('')}</ul>`;
function chipSet(el, all, set) { el.innerHTML = all.map(v => { const i = TL.styleIcon(v); return `<button type="button" class="chip" aria-pressed="${set.has(v)}" data-v="${E(v)}">${i !== ICON0 ? sIco(i) : ''}${E(v)}</button>`; }).join(''); }
function renderDetails() { steps(); const t = trip;
  const multi = t.multi || t.stops.length > 1;
  $('#detSub').textContent = `${multi ? t.stops.map(s => C(s.id).name).join(' → ') : `${t.city.name}, ${t.city.country}`}${t.nights === 0 ? ', day trip' : ''}. We filled this in from your saved travel style.`;
  $('#lenBox').hidden = multi; $('#stopsBox').hidden = !multi; renderStops();
  $('#start').value = t.start; $('#start').min = isoLocal(today); showEnd(); $('#people').textContent = t.people === 1 ? 'Just me' : `${t.people} people`;
  $$('[data-set]').forEach(el => styleChips(el, t, false));
  $('#modes').innerHTML = MODES.map(([k,l]) => `<button type="button" class="chip" role="radio" aria-checked="${t.mode===k}" data-mode="${k}">${l}</button>`).join('');
  $('#range').value = t.maxKm; rangeText(); renderFriends(); renderStays(); renderFlights(); renderBudget(); bookAsks(); }
/* ---------- flights: start day 1 at the airport and end the last day in time to fly ---------- */
const AIRS = window.AIRPORTS || {}, airOf = code => code ? TL.airportOf(code, AIRS) : null;
const hm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
function airOptions(sel, cityId, code) { const list = AIRS[cityId] || [], known = list.some(a => a[0] === code);
  sel.innerHTML = `<option value="">Not set</option>` + list.map(a => `<option value="${a[0]}">${E(a[1])} (${a[0]})</option>`).join('') + (code && !known ? `<option value="${E(code)}">${E(code)} (not near ${E(C(cityId).name)})</option>` : '');
  sel.value = code || ''; }
function renderFlights() { const t = trip, f = t.flights || {}, first = t.stops[0].id, last = t.stops[t.stops.length - 1].id;
  airOptions($('#flArrCode'), first, f.arr && f.arr.code); airOptions($('#flDepCode'), last, f.dep && f.dep.code);
  [['flArrDate','arr','date'],['flArrTime','arr','time'],['flArrNo','arr','flight'],['flDepDate','dep','date'],['flDepTime','dep','time'],['flDepNo','dep','flight']].forEach(([id,k,x]) => { $('#'+id).value = (f[k] && f[k][x]) || ''; });
  flightHint(); }
function flightHint() { const f = trip.flights, h = $('#flHint'); if (!f) { h.textContent = ''; return; } const bits = [];
  const a = f.arr && airOf(f.arr.code), d = f.dep && airOf(f.dep.code), s = f.arr && TL.arrivalStart(f.arr.time), e = f.dep && TL.departureEnd(f.dep.time);
  if (f.arr && f.dep && f.arr.date && f.dep.date && f.dep.date < f.arr.date) { h.textContent = 'Your leaving date is before your arrival date. Check the dates.'; return; }
  if (a && s != null) bits.push(s >= 21 * 60 ? `You land late, so day 1 is just getting to ${f.arr.code === (a && a.code) ? 'your stay' : 'town'}.` : `Day 1 starts at ${a.name} and plans from about ${hm(Math.max(9 * 60 + 30, s))}.`);
  if (d && e != null) bits.push(e <= 9 * 60 + 30 ? 'Your flight is early, so the last day is just getting to the airport.' : `On your last day, plans end by about ${hm(Math.min(21 * 60, e))} so you’re at ${d.name} 2½ hours before take-off.`);
  if (f.arr && f.arr.code && !a) bits.push(`We don’t have a location for ${f.arr.code}, so day 1 starts from your stay.`);
  h.textContent = bits.join(' '); }
function readFlightForm() { const v = id => $('#' + id).value.trim(), f = TL.cleanFlights({arr:{code:v('flArrCode'), date:v('flArrDate'), time:v('flArrTime'), flight:v('flArrNo')}, dep:{code:v('flDepCode'), date:v('flDepDate'), time:v('flDepTime'), flight:v('flDepNo')}});
  trip.flights = f || undefined; applyFlightDates(); flightHint(); }
// The trip's dates follow the flights: start on the landing day, and for one city, the length runs to the leaving day.
function applyFlightDates() { const f = trip.flights; if (!f) return;
  if (f.arr && f.arr.date && f.arr.date >= isoLocal(today)) { trip.start = f.arr.date; $('#start').value = f.arr.date; }
  if (f.arr && f.dep && f.arr.date && f.dep.date && f.dep.date >= f.arr.date && trip.stops.length === 1) {
    const n = Math.round((parseDate(f.dep.date) - parseDate(f.arr.date)) / 864e5); if (n <= 21) { trip.stops[0].nights = n; syncNights(trip); showEnd(); } } }
$('#detForm').addEventListener('change', e => { if (e.target.dataset && e.target.dataset.fl) readFlightForm(); });
$('#flPasteOpen').onclick = () => { const b = $('#flPasteOpen'), box = $('#flPasteBox'), open = box.hidden; box.hidden = !open; b.setAttribute('aria-expanded', open); if (open) $('#flPaste').focus(); };
function useFlights(text) { const msg = $('#flMsg'), t = trip;
  const plain = String(text || '').replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/<(br|\/p|\/tr|\/div|\/td)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  const segs = TL.parseFlights(plain), f = TL.pickFlights(segs, t.stops.map(s => s.id), AIRS);
  if (!segs.length) { msg.textContent = 'We couldn’t find any flights in that. Fill in the details below instead.'; return; }
  if (!f.arr && !f.dep) { msg.textContent = `We found ${segs.map(x => `${x.from} → ${x.to}`).join(', ')}, but none land or leave near ${t.stops.map(s => C(s.id).name).join(' or ')}. Fill in the details below instead.`; return; }
  trip.flights = TL.cleanFlights(f) || undefined; applyFlightDates(); renderFlights();
  const say = (x, verb) => x ? `${x.flight ? x.flight + ' ' : ''}${verb} ${x.code}${x.date ? ' on ' + dayStr(parseDate(x.date)) : ''}${x.time ? ' at ' + x.time : ''}` : '';
  msg.textContent = `Found ${[say(f.arr, 'landing at'), say(f.dep, 'leaving')].filter(Boolean).join(' and ')}. Check the details below.`; $('#flArrCode').focus(); }
$('#flRead').onclick = () => useFlights($('#flPaste').value);
$('#flFile').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const msg = $('#flMsg');
  if (/\.pdf$/i.test(f.name)) { msg.textContent = 'PDFs can’t be read here. Open it, copy the flight details and use “Paste booking email”.'; return; }
  if (f.size > 2e6) { msg.textContent = 'That file is too big. Try the calendar file (.ics) from your airline, or paste the email.'; return; }
  try { useFlights(await f.text()); } catch (x) { msg.textContent = 'We couldn’t read that file. Try pasting the email instead.'; } });
/* ---------- budget ---------- */
const LEVELS = ['', 'a shoestring budget', 'a budget-friendly trip', 'a mid-range trip', 'a comfortable trip with room for treats'];
const tripTier = t => TL.priceTier(C(t.stops[0].id).country), tripDays = t => TL.planStops(t.stops).length;
const CUR = () => TL.cleanCur(trip && trip.cur), M = n => TL.money(n, CUR()), CT = n => TL.costText(n, CUR());
const CUR_NAMES = {GBP:'British pound',EUR:'Euro',USD:'US dollar',CAD:'Canadian dollar',AUD:'Australian dollar',NZD:'New Zealand dollar',JPY:'Japanese yen',CNY:'Chinese yuan',HKD:'Hong Kong dollar',SGD:'Singapore dollar',INR:'Indian rupee',KRW:'South Korean won',THB:'Thai baht',AED:'UAE dirham',CHF:'Swiss franc',SEK:'Swedish krona',NOK:'Norwegian krone',DKK:'Danish krone',MXN:'Mexican peso',ZAR:'South African rand',MYR:'Malaysian ringgit',IDR:'Indonesian rupiah',PHP:'Philippine peso',CZK:'Czech koruna',HUF:'Hungarian forint',PLN:'Polish złoty',TRY:'Turkish lira',ISK:'Icelandic króna',BRL:'Brazilian real',ILS:'Israeli shekel',QAR:'Qatari riyal',JOD:'Jordanian dinar'};
$('#cur').innerHTML = Object.keys(TL.CURRENCIES).map(k => `<option value="${k}">${k} · ${CUR_NAMES[k]}</option>`).join('');
$('#cur').addEventListener('change', () => { trip.cur = TL.cleanCur($('#cur').value); try { localStorage.setItem('traveller-cur', trip.cur); } catch (x) {} readBudget(); });
// Live site: today's exchange rates (European Central Bank), in place of the rough built-in ones.
if (apiSite()) fetch('/api/rates').then(r => r.ok ? r.json() : null).then(j => { if (!j || !TL.setRates(j.rates)) return;
  $('#curHint').textContent = `Prices and estimates show in this currency, using European Central Bank rates${j.date ? ' from ' + j.date : ''}.`;
  if (trip && location.hash === '#options') renderOptions(); else if (trip && location.hash === '#itinerary') renderDays(); }).catch(() => {});
const budgetLevel = t => TL.dailyBudgetLevel(t.budget, t.people, tripDays(t), tripTier(t));
function budgetHint() { const t = trip, b = TL.cleanBudget(t.budget), h = $('#budHint'); if (!b) { h.textContent = ''; return; }
  const each = b.per === 'group' ? b.amount / Math.max(1, t.people) : b.amount, day = TL.toGBP(each, b.cur) / Math.max(1, tripDays(t));
  h.textContent = `About ${M(day)} a day each, which is ${LEVELS[budgetLevel(t)]} in ${C(t.stops[0].id).country}. We’ll suggest places to suit it and warn you if the plan costs much more.`; }
function readBudget() { const v = $('#budget').value, per = ($('[name=budPer]:checked') || {}).value; trip.budget = TL.cleanBudget({amount:v, per, cur:CUR()}) || undefined; $('#budSym').textContent = TL.CURRENCIES[CUR()].s.trim(); budgetHint(); }
$('#budget').addEventListener('input', readBudget); $$('[name=budPer]').forEach(r => r.addEventListener('change', readBudget));
function renderBudget() { const b = TL.cleanBudget(trip.budget); if (b) trip.cur = b.cur; if (!trip.cur) { try { trip.cur = TL.cleanCur(localStorage.getItem('traveller-cur')); } catch (x) {} } $('#cur').value = CUR(); $('#budSym').textContent = TL.CURRENCIES[CUR()].s.trim(); $('#budget').value = b ? b.amount : ''; const r = $(`[name=budPer][value="${b ? b.per : 'person'}"]`); if (r) r.checked = true; budgetHint(); }
function rangeText() { const k = trip.maxKm; $('#rangeOut').textContent = `${k} km`;
  $('#rangeHint').textContent = `About ${TL.travelMins(k, trip.mode)} min by ${MODES.find(m=>m[0]===trip.mode)[1].toLowerCase()} at most between stops.`; }
$('#detForm').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !trip) return;
  if (b.dataset.v !== undefined) { const set = setOf(trip, b.closest('[data-set]').dataset.set, b.dataset.v); set.has(b.dataset.v) ? set.delete(b.dataset.v) : set.add(b.dataset.v); b.setAttribute('aria-pressed', set.has(b.dataset.v)); }
  if (b.dataset.mode) { trip.mode = b.dataset.mode; $$('#modes .chip').forEach(c => c.setAttribute('aria-checked', c === b)); rangeText(); }
  if (b.id === 'toMulti') { trip.multi = true; if (!trip.stops[0].nights) trip.stops[0].nights = 2; syncNights(trip); renderDetails(); $('#sq').focus(); }
  if (b.dataset.stopN) { const [i, d] = b.dataset.stopN.split(',').map(Number); trip.stops[i].nights = Math.max(0, Math.min(21, trip.stops[i].nights + d)); syncNights(trip); renderStops(); $(`[data-stop-n="${i},${d}"]`).focus(); }
  if (b.dataset.stopMv) { const [i, d] = b.dataset.stopMv.split(',').map(Number), s = trip.stops; [s[i], s[i+d]] = [s[i+d], s[i]]; setFirst(); renderDetails(); toast(`${C(s[i+d].id).name} moved ${d < 0 ? 'up' : 'down'}`); }
  if (b.dataset.stopRm) { const id = trip.stops.splice(+b.dataset.stopRm, 1)[0].id; trip.options = trip.options.filter(o => TL.stopOf(o) !== id);
    Object.keys(trip.votes).forEach(k => k.startsWith(id + '-') && delete trip.votes[k]); setFirst(); syncNights(trip); renderDetails(); toast(`${C(id).name} removed`); $('#sq').focus(); }
  if (b.dataset.addStop) { const c = C(b.dataset.addStop); trip.stops.push({id:c.id, nights:2}); trip.options = trip.options.concat(placesFor(c)); syncNights(trip); loadPicks(trip, c); loadCommunity(trip, c);
    $('#sq').value = ''; renderDetails(); toast(`${c.name} added`); $('#sq').focus(); }
  if (b.dataset.stepP) { trip.people = Math.max(1, Math.min(12, trip.people + +b.dataset.stepP)); $('#people').textContent = trip.people === 1 ? 'Just me' : `${trip.people} people`; renderFriends(); }
});
$('#modes').addEventListener('keydown', e => { const i = MODES.findIndex(m=>m[0]===trip.mode), d = {ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key]; if (!d) return; e.preventDefault();
  trip.mode = MODES[(i+d+4)%4][0]; renderDetails(); $(`[data-mode="${trip.mode}"]`).focus(); });
$('#range').addEventListener('input', e => { trip.maxKm = +e.target.value; rangeText(); });
const MAX_STOPS = 6;
function setFirst() { trip.city = C(trip.stops[0].id); }
function renderStops() { const t = trip, n = t.stops.length; bookAsks();
  $('#stopList').innerHTML = t.stops.map((s, i) => { const c = C(s.id), nm = E(c.name);
    return `<li><span><b>${i+1}. ${nm}</b> <span class="hint">${E(c.country)}</span></span>
    <span class="stepper" role="group" aria-label="Nights in ${nm}"><button type="button" data-stop-n="${i},-1" aria-label="One fewer night in ${nm}">−</button><output aria-live="polite">${s.nights ? TL.lengthText(s.nights) : 'Day visit'}</output><button type="button" data-stop-n="${i},1" aria-label="One more night in ${nm}">+</button></span>
    <span>${i ? `<button class="link" type="button" data-stop-mv="${i},-1" aria-label="Move ${nm} earlier">↑</button>` : ''}${i < n-1 ? `<button class="link" type="button" data-stop-mv="${i},1" aria-label="Move ${nm} later">↓</button>` : ''}${n > 1 ? ` <button class="link" type="button" data-stop-rm="${i}">Remove</button>` : ''}</span></li>`; }).join('');
  const countries = new Set(t.stops.map(s => C(s.id).country)).size;
  $('#sqMsg').textContent = `${n} stop${n>1?'s':''} in ${countries} countr${countries>1?'ies':'y'}, ${TL.lengthText(t.nights)} in total.` + (n >= MAX_STOPS ? ` That’s the most stops for one trip.` : '');
  $('#sq').disabled = n >= MAX_STOPS; renderStopSearch(); }
function renderStopSearch() { const q = $('#sq').value.trim().toLowerCase(), have = new Set(trip.stops.map(s => s.id));
  const list = q ? CITIES.filter(c => !have.has(c.id) && (c.name.toLowerCase().includes(q) || c.country.toLowerCase().includes(q))).slice(0, 6) : [];
  $('#sqRes').innerHTML = list.map(c => `<button class="chip" type="button" data-add-stop="${c.id}">+ ${E(c.name)} <span class="hint">${E(c.country)}</span></button>`).join('') || (q ? '<p class="hint">No matches. Try a country name.</p>' : ''); }
$('#sq').addEventListener('input', renderStopSearch);
$('#sq').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = $('#sqRes [data-add-stop]'); b && b.click(); } });
$('#start').addEventListener('change', e => { trip.start = e.target.value; if (!(trip.multi || trip.stops.length > 1)) showEnd(); });
$('#end').addEventListener('change', e => { const msg = endProblem(e.target.value); $('#endErr').textContent = msg; if (msg) return;
  trip.stops[0].nights = TL.nightsBetween(trip.start, e.target.value); syncNights(trip); showEnd();
  $('#detSub').textContent = `${trip.city.name}, ${trip.city.country}${trip.nights === 0 ? ', day trip' : ''}. We filled this in from your saved travel style.`; });
function renderFriends() { const t = trip, box = $('#friendBox'); box.hidden = t.people < 2; if (box.hidden) return;
  const room = t.people - 1 - t.friends.length;
  $('#fList').innerHTML = (t.friends.length ? '' : '<p class="meta" style="margin-top:8px">Nobody added yet.</p>') + t.friends.map((f,i) => { const u = user(f.h);
    const name = u ? u.n : f.name, st = {in:'Joined',pending:'Request sent',guest:'No account · gets the exported itinerary'}[f.st];
    return `<div class="friend">${av(name, u?u.c:'#e3e8f2')}<p><b>${E(name)}</b>${u?` <span class="hint">@${E(u.h)}</span>`:''}<br><span class="hint">${st}</span></p><button class="link" type="button" data-rm="${i}" aria-label="Remove ${E(name)}">Remove</button></div>`; }).join('') +
    `<p class="hint" style="margin-top:6px">${room > 0 ? `Room for ${room} more` : 'Group is full. Add a traveller above to invite more.'}</p>`;
  renderSuggestions(room);
}
// One-tap adds from your friends, the people you travel with most first.
const goneWith = t => [LIVE && t.ownerId ? keyOf(t.ownerId) : SELF, ...t.friends.filter(f => f.h && f.st === 'in').map(f => f.h)];
function renderSuggestions(room) { const t = trip, box = $('#fSug');
  const past = TRIPS.filter(x => x !== t && !(t.dbId && x.dbId === t.dbId)).map(goneWith);
  const sug = room > 0 ? TL.suggestCompanions(FR.friends, past, [SELF, ...t.friends.map(f => f.h).filter(Boolean)]) : [];
  const none = room > 0 && !FR.friends.length; box.hidden = !sug.length && !none; $('#fSugNone').hidden = !none;
  box.querySelector('ul').innerHTML = sug.map(({h, n}) => { const u = user(h), with_ = n ? `${n} trip${n > 1 ? 's' : ''} together` : `@${E(h)}`;
    return `<li><button class="sug" type="button" data-add="${E(h)}" aria-label="Add ${E(u.n)} (@${E(h)}) to this trip${n ? `, ${n} trip${n > 1 ? 's' : ''} together` : ''}">${av(u.n, u.c)}<span><b>${E(u.n)}</b><small>${with_}</small></span><span class="plus" aria-hidden="true">+</span></button></li>`; }).join('');
}
function findFriend() { const q = $('#fq').value.trim().replace(/^@/,''), err = $('#fErr'); $('#fRes').innerHTML = '';
  if (!TL.validUsername(q)) { err.textContent = 'Usernames are 3 to 20 letters, numbers, dots or underscores.'; return; }
  const hits = USERS.filter(u => u.h.includes(q.toLowerCase()) && !trip.friends.some(f => f.h === u.h) && (!LIVE || FR.friends.includes(u.h)));
  err.textContent = hits.length ? '' : LIVE ? `@${q} isn’t one of your friends yet. Add them on My friends first, or add them below without an account.` : `No one called @${q} yet. Add them as a friend without an account below.`;
  $('#fRes').innerHTML = hits.map(u => `<div class="friend">${av(u.n,u.c)}<p><b>${E(u.n)}</b> <span class="hint">@${E(u.h)}</span></p><button class="btn sm" type="button" data-add="${E(u.h)}">Send request</button></div>`).join(''); }
$('#fFind').onclick = findFriend;
$('#fq').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); findFriend(); } });
$('#friendBox').addEventListener('click', e => { const b = e.target.closest('[data-add],[data-rm]'); if (!b) return;
  if (b.dataset.rm) { trip.friends.splice(+b.dataset.rm,1); renderFriends(); return; }
  if (trip.friends.length >= trip.people - 1) { $('#fErr').textContent = 'Your group is full. Add another traveller first.'; return; }
  const fromSug = !!b.closest('#fSug'), f = {h:b.dataset.add, st:'pending'}; trip.friends.push(f); $('#fRes').innerHTML = ''; $('#fq').value = ''; renderFriends();
  if (fromSug) ($('#fSug').hidden ? $('#fq') : $('#fSug .sug')).focus(); // keep keyboard users in place after the list redraws toast(LIVE ? `@${f.h} will be invited when you continue` : `Request sent to @${f.h}`);
  if (!LIVE) setTimeout(() => { if (f.st === 'pending') { f.st = 'in'; trip.options.slice(0,6).forEach((o,i) => { if (i % 2 === trip.friends.indexOf(f) % 2) (trip.votes[o.id] = trip.votes[o.id] || []).push(f.h); }); if (!$('#friendBox').hidden) renderFriends(); toast(`${user(f.h).n} accepted and is voting`); } }, 2500); });
$('#gAdd').onclick = () => { const n = $('#gName').value.trim().slice(0,40);
  if (!n) { $('#fErr').textContent = 'Type their name first.'; return; }
  if (trip.friends.length >= trip.people - 1) { $('#fErr').textContent = 'Your group is full. Add another traveller first.'; return; }
  trip.friends.push({name:n, st:'guest'}); $('#gName').value = ''; $('#fErr').textContent = ''; renderFriends(); };
$('#detForm').addEventListener('submit', async e => { e.preventDefault();
  if (!trip.start || parseDate(trip.start) < today) { toast('Pick a start date from today on'); $('#start').focus(); return; }
  if (!$('#lenBox').hidden) { const msg = endProblem($('#end').value); if (msg) { $('#endErr').textContent = msg; $('#end').focus(); return; } }
  const fl = trip.flights; if (fl && fl.arr && fl.dep && fl.arr.date && fl.dep.date && fl.dep.date < fl.arr.date) { toast('Your leaving flight is before you arrive. Check the dates.'); $('#flDepDate').focus(); return; }
  if (LIVE) { const b = e.submitter; b && (b.disabled = true); try { await liveSaveTrip(trip); } catch (x) { toast('Couldn’t save the trip. Try again.'); return; } finally { b && (b.disabled = false); } }
  t_locateAll(trip); go('options'); });

/* ---------- options and voting ---------- */
const members = () => [SELF, ...trip.friends.filter(f => f.st === 'in').map(f => f.h)];
const dayCaps = t => TL.dayCaps(TL.planStops(t.stops).length, t.flights);
const quota = () => Math.min(trip.options.length, Math.max(1, Math.round(dayCaps(trip).reduce((a, b) => a + b, 0) * 2)));
function renderOptions() { steps(); const t = trip; t.stops.forEach(s => { loadAwards(s.id); loadPlaceInfo(s.id); loadFoodPrices(s.id); });
  if (!isMember(t)) t.stops.forEach(s => loadPicks(t, C(s.id))); // fetched again only when the group's tastes or budget change
  if (!isMember(t)) t.stops.forEach(s => { const k = (t.dbId || t.id) + '|' + s.id; if (!FED.has(k)) { FED.add(k); loadCommunity(t, C(s.id)); } }); // places travellers added, once per visit
  $('#h-opt').textContent = t.stops.length > 1 ? `Things to do on your trip` : `Things to do in ${t.city.name}`;
  $('#optAv').innerHTML = av(ME.name,'#ffe4cc','You') + t.friends.map(f => { const u = user(f.h); return u ? av(u.n,u.c,u.n) : av(f.name,'#e3e8f2',f.name+' (no account)'); }).join('');
  const ai = t.ai || {}, ids = t.stops.map(s => s.id), busy = ids.filter(id => ai[id] === 'loading').map(id => C(id).name);
  $('#aiNote').textContent = busy.length ? (SAMPLE ? `Claude is finding places in ${busy.join(' and ')} from the Michelin Guide, Lonely Planet and travel writers…` : `Finding popular places in ${busy.join(' and ')}…`)
    : ids.some(id => PLBY[id] === 'plus') ? 'Places from Foursquare and OpenStreetMap, picked for your group by Claude, plus a few it found on the web. Check opening times before you go.'
    : ids.some(id => PLBY[id] === 'claude') ? 'Suggested by Claude from the sources shown. Check opening times before you go.'
    : ids.some(id => PLBY[id] === 'api') ? 'Popular places from Foursquare and OpenStreetMap contributors. Check opening times before you go.'
    : ids.some(id => ai[id] === 'failed') ? 'Claude couldn’t find picks just now, so some of these are general ideas. Add your own list any time.' : '';
  if (stopFilter !== 'all' && !ids.includes(stopFilter)) stopFilter = 'all';
  $('#stopChips').hidden = ids.length < 2;
  $('#stopChips').innerHTML = ids.length < 2 ? '' : [['all','All stops'],...ids.map(id => [id, C(id).name])].map(([k,l]) => `<button type="button" class="chip" aria-pressed="${stopFilter===k}" data-stopf="${k}">${E(l)}</button>`).join('');
  const q = TL.placeKey(actQuery), list = t.options.filter(o => !o.extra && (stopFilter === 'all' || TL.stopOf(o) === stopFilter) && (!q || TL.placeKey(o.name).includes(q)));
  $('#gsAsk').innerHTML = groupStayMode(t) ? t.stops.filter(s => s.nights > 0 && (!((t.mstays || {})[s.id] || {})[SELF] || gsEdit === s.id)).map(s => groupStayCard(t, s.id)).join('') : '';
  const mids = {}; ids.forEach(id => { mids[id] = midFor(t, id); });
  const g = groupTastes(t), ranked = TL.rankPlaces(list, g, o => { const m = mids[TL.stopOf(o)]; return {pricey:isPricey(o), rating:(placeInfoOf(o) || {}).rating, ...(m && typeof o.lat === 'number' ? {km:TL.km(m, o)} : {})}; }), size = g.people.length;
  const view = TL.optionView(ranked, kindFilter, q);
  // "Top 8" first, then each category with its count. Empty categories are hidden unless chosen.
  $('#kinds').innerHTML = [['all', !q && ranked.length > TL.TOP_RECS ? T('filter.top', {n:TL.TOP_RECS}) : T('filter.all'), ranked.length], ...Object.entries(KINDS).map(([k, l]) => [k, l, view.counts[k] || 0])]
    .filter(([k, , n]) => k === 'all' || n || kindFilter === k)
    .map(([k, l, n]) => `<button type="button" class="chip" aria-pressed="${kindFilter===k}" data-kind="${k}">${k === 'all' ? '' : ico(k)}${l}${k === 'all' ? '' : ` <span class="cnt">${n}</span>`}</button>`).join('');
  $('#rankNote').hidden = !view.limited && !view.shown.some(r => r.top);
  $('#rankNote').textContent = view.limited ? `Your top ${TL.TOP_RECS}: the best fit for everyone’s vibes, interests and budget. Pick a category to see more.` : 'Sorted so the best fit for everyone’s vibes, interests and budget comes first.';
  $('#optList').innerHTML = view.shown.length ? view.shown.map(r => optCard(r.o, r, size)).join('') : q ? `<p class="meta">None of your trip’s options match “${E(actQuery)}”. Press Search to look further, or add it yourself.</p>` : '<p class="meta">Nothing here yet. Try another filter or add your own list.</p>';
  warmHours(view.shown.map(r => r.o));
  const more = $('#moreKinds'); more.hidden = !view.limited;
  more.innerHTML = view.limited ? `<h3 id="mkH">More by category <span class="meta">${view.hidden} more place${view.hidden === 1 ? '' : 's'}</span></h3><div class="mkgrid">${Object.entries(KINDS).filter(([k]) => view.counts[k]).map(([k, l]) =>
    `<button type="button" class="mk" data-kind="${k}" data-jump="1" style="--kc:${KCOL[k] || KCOL.activity}"><span class="kicon">${ico(k)}</span><span class="mkl">${l}</span><span class="meta">${view.counts[k]} place${view.counts[k] === 1 ? '' : 's'}</span></button>`).join('')}</div>` : '';
  renderPicks(); }
function isPricey(o) { const b = TL.cleanBudget(trip.budget); if (!b) return false;
  const day = TL.toGBP(b.per === 'group' ? b.amount / Math.max(1, trip.people) : b.amount, b.cur) / Math.max(1, tripDays(trip));
  return TL.itemCost(withPaid(o), TL.priceTier(cityOf(o).country)) > day * 0.4; }
function budgetPill(o) { const b = TL.cleanBudget(trip.budget), tier = TL.priceTier(cityOf(o).country), c = TL.itemCost(withPaid(o), tier), own = o.cost && o.src !== 'rec' && c !== 0 && !/^free$/i.test(o.cost.trim()) ? `${E(o.cost)} ` : '', price = c === 0 ? 'Free' : own ? `${own}(~${M(c)} each)` : `~${M(c)} each`;
  if (!b) return `<li>${ico('coin')}<span>${price}${o.cost ? '' : ' <span class="meta">(typical)</span>'}</span></li>`;
  const pricey = isPricey(o);
  return `<li class="${pricey ? 'pricey' : 'fits'}">${ico(pricey ? 'warn' : 'ok')}<span>${price} · ${pricey ? '<b>pricey for your budget</b>' : 'fits your budget'}</span></li>`; }
// A short price for the card: the price, and whether it fits the budget (as an icon, with the words for screen readers).
function priceChip(o) { const b = TL.cleanBudget(trip.budget), c = TL.itemCost(withPaid(o), TL.priceTier(cityOf(o).country)), own = o.cost && o.src !== 'rec' && c !== 0 && !/^free$/i.test(o.cost.trim());
  const price = c === 0 ? 'Free' : own ? E(o.cost) : `~${M(c)}`, pricey = b && isPricey(o);
  return `<p class="oprice${b ? pricey ? ' pricey' : ' fits' : ''}">${ico(b ? pricey ? 'warn' : 'ok' : 'coin')}<span>${price}${b ? pricey ? ' · pricey' : '<span class="sr"> · fits your budget</span>' : ''}</span></p>`; }
const votesOf = o => trip.votes[o.id] || [];
const avsOf = v => v.map(h => faceOf(h, true)).join('');
const votesText = n => T(n === 1 ? 'votes.one' : 'votes.other', {n});
const voteBtn = o => { const v = votesOf(o), mine = v.includes(SELF); return `<button type="button" class="vote" aria-pressed="${mine}" data-vote="${E(o.id)}" aria-label="${E(T(mine ? 'vote.remove' : 'vote.add', {name:o.name, votes:votesText(v.length)}))}">♥ ${v.length}</button>`; };
const awardOf = o => { const m = o.kind === 'food' && (AWARDS[cityOf(o).id] || {})[TL.placeKey(o.name)]; return TL.awardFor(m ? {...o, award:o.award || m.award} : o); };
const ratingChip = o => { const r = TL.ratingView(placeInfoOf(o)); return r ? `<span class="rt" role="img" aria-label="${E(r.label)}"><span aria-hidden="true">★ ${r.text} <small>(${r.n})</small></span></span>` : ''; };
const awardChip = o => { const a = awardOf(o); return a ? `<p class="award"><span class="aw${a.stars ? ' st' : ''}" role="img" aria-label="${E(a.label)}">${a.stars ? '★'.repeat(a.stars) : '🍽'} <span aria-hidden="true">${E(a.short)}</span></span></p>` : ''; };
const optHead = (o, badge) => `<div class="ohead"><span class="kicon">${ico(o.kind)}</span><span class="pill k k-${o.kind}">${KINDS[o.kind]}</span>${badge ? `<span class="vibe top" title="${badge.label}">${ico('star')}<span aria-hidden="true">${badge.text}</span><span class="sr">${badge.label}</span></span>` : ''}</div>`;
// A Book now button on cards for places you eat at or do something at, when we know the booking page (or the workshop's own page).
const BOOK_KINDS = new Set(['food', 'workshop', 'activity']);
const bookNow = o => { if (!BOOK_KINDS.has(o.kind)) return ''; const l = TL.linkList(o, '').find(x => x.t === 'book');
  return l ? `<a href="${E(l.url)}" class="link obook" target="_blank" rel="noopener noreferrer nofollow">${ico('ticket')}${T('link.book')}<span class="sr"> for ${E(o.name)}</span>${NEWTAB}</a>` : ''; };
// Places that run several workshops: tick the ones you want to go to. Each ticked workshop is a vote, like a place; when half
// the group wants one (anyone, on a solo trip) it gets its own card in the itinerary. A native details/checkbox list,
// so it works with a keyboard and a screen reader.
const wsChosen = t => TL.chosenWorkshops(t.options, t.votes, members().length);
function wsPicker(o) { const list = Array.isArray(o.workshops) ? o.workshops : []; if (!list.length) return '';
  const group = members().length > 1, votes = w => trip.votes[TL.workshopVoteId(o.id, w)] || [], mine = list.filter(w => votes(w).includes(SELF)).length, uid = 'ws' + String(o.id).replace(/[^\w-]/g, '');
  return `<details class="ows"${mine ? ' open' : ''}><summary>${ico('workshop')}<span>${mine ? `${mine} of ${list.length} workshops chosen` : `Choose workshops (${list.length})`}</span></summary>
   <fieldset><legend class="sr">Workshops at ${E(o.name)}</legend>${list.map((w, i) => { const vid = TL.workshopVoteId(o.id, w), id = `${uid}-${i}`, n = votes(w).length;
    return `<div class="wsrow"><input type="checkbox" id="${id}" data-ws="${E(vid)}"${votes(w).includes(SELF) ? ' checked' : ''}><label for="${id}">${E(w.name)}${group && n ? ` <span class="meta">${n} vote${n === 1 ? '' : 's'}</span>` : ''}</label>${w.url ? `<a href="${E(w.url)}" class="wslink" target="_blank" rel="noopener noreferrer nofollow">Website<span class="sr"> for ${E(w.name)}</span>${NEWTAB}</a>` : ''}</div>`; }).join('')}</fieldset>
   ${group ? '<p class="meta">Workshops that at least half the group picks get their own card in the itinerary.</p>' : ''}</details>`; }
// Workshops the group chose become their own cards (the organiser's device saves the plan).
function syncWorkshops(t) { if (!t.days || !t.days.length || isMember(t) || (LIVE && !t.isOwner)) return false;
  const d = TL.withWorkshops(t.days, t.options, wsChosen(t), t.removed), ids = x => x.flat().map(i => i.id).join('|'); if (ids(d) === ids(t.days)) return false;
  t.hist = t.hist || []; t.hist.push(t.days); t.days = TL.restoreLocked(t.days, routeDays(t, d), lockedOf(t)); if (ids(t.days) === ids(t.hist[t.hist.length - 1])) { t.hist.pop(); return false; } if (LIVE) queueSave(t); return true; }
function pickWorkshop(vid) { toggleVote(vid); const c = document.querySelector(`input[data-ws="${CSS.escape(vid)}"]`); c && c.focus(); }
document.addEventListener('change', e => { const c = e.target.closest && e.target.closest('input[data-ws]'); if (c) pickWorkshop(c.dataset.ws); });
// Cards keep to the essentials: photo, category, top pick, name, one line about it, price and votes. Everything else is in the details pop-up.
function optCard(o, r, size) { const v = votesOf(o), mine = v.includes(SELF);
  r = r || TL.scorePlace(o, groupTastes(trip)); size = size || 1; OPT_R[o.id] = r;
  const badge = TL.cardBadge(r, size), info = placeInfoOf(o), pics = info ? info.photos.map(p => ({...p, alt:`${o.name}, photo shared by a traveller`})) : [];
  return `<article class="opt ${mine?'voted':''}${pics.length?' has-car':''}" style="--kc:${KCOL[o.kind] || KCOL.activity}" data-ocard="${E(o.id)}">${carousel(pics, `Traveller photos of ${o.name}`, true)}${optHead(o, badge)}
   <h3><button type="button" class="oname" data-odet="${E(o.id)}" aria-haspopup="dialog">${E(o.name)}</button></h3><p class="oblurb">${E(o.blurb)}</p>${ratingChip(o)}${awardChip(o)}${wsPicker(o)}${hoursLine(knownHours(o))}${priceChip(o)}
   <footer><span class="avs">${avsOf(v)}</span><span class="oact">${bookNow(o)}<button type="button" class="link omore" data-odet="${E(o.id)}" aria-haspopup="dialog" aria-label="${E(T('opt.detailsFor', {name:o.name}))}">${T('opt.details')}</button>${voteBtn(o)}</span></footer></article>`; }
// The details pop-up: everything about one option. A native modal dialog: Esc closes it, the page behind can't be reached, and focus goes back to the card.
let optDlgId = null, optDlgFrom = null; const OPT_R = {};
// Price for the details pop-up: the headline price, the detail under it, and whether it fits the budget.
function priceBits(o) { const b = TL.cleanBudget(trip.budget), c = TL.itemCost(withPaid(o), TL.priceTier(cityOf(o).country)), own = o.cost && o.src !== 'rec' && c !== 0 && !/^free$/i.test(o.cost.trim());
  const main = c === 0 ? T('price.free') : own ? E(o.cost) : `~${M(c)}`, each = c === 0 ? '' : own ? T('price.each', {amt:'~' + M(c)}) : T(o.cost ? 'price.plain' : 'price.typical'), pricey = b && isPricey(o);
  return {main, sub:[each, b ? T(pricey ? 'price.pricey' : 'price.fits') : ''].filter(Boolean).join(' · '), cls:b ? pricey ? 'pricey' : 'fits' : '', icon:b ? pricey ? 'warn' : 'ok' : 'coin'}; }
const tile = (icon, label, main, sub, cls) => `<li class="tile${cls ? ' ' + cls : ''}"><span class="ti">${ico(icon)}</span><span class="tt"><small>${label}</small><b>${main}</b>${sub ? `<small>${sub}</small>` : ''}</span></li>`;
const LINK_ICON = {map:'map', web:'globe', book:'ticket', src:'list'};
// Map, Website and Book as buttons: big enough to tap, Book filled so it stands out.
const placeButtons = o => '<div class="obtns">' + TL.linkList(o, TL.mapsUrl(o.name, cityOf(o).name)).map(l =>
  `<a href="${E(l.url)}" class="ob ob-${l.t}" target="_blank" rel="noopener noreferrer${l.t === 'map' ? '' : ' nofollow'}">${ico(LINK_ICON[l.t])}<span>${E(l.t === 'book' ? T('link.book') : l.t === 'map' ? T('link.map') : l.t === 'web' ? T('link.web') : l.label)}</span><span class="sr"> ${l.t === 'map' ? 'of' : 'for'} ${E(o.name)}</span>${NEWTAB}</a>`).join('') + '</div>';
// Opening and closing times, when the place's details have them (OpenStreetMap via /api/details). Today first, the week on request.
function hoursBlock(o) { const d = isFinite(o.lat) && isFinite(o.lon) ? detailsFor(o, cityOf(o).id) : null, v = d && TL.hoursView(d.hours, new Date()); if (!v) return '';
  if (!v.rows.length) return `<div class="ohours">${ico('clock')}<div><b>${T('hours.title')}</b><p>${E(v.raw)}</p></div></div>`;
  return `<details class="ohours"><summary>${ico('clock')}<span><b>${E(v.today)}</b><span class="meta">${T('hours.week')}</span></span></summary>
    <table><caption class="sr">Opening times for ${E(o.name)}</caption><tbody>${v.rows.map(r => `<tr${r.today ? ' class="today" aria-current="date"' : ''}><th scope="row">${r.day}</th><td>${E(r.text)}</td></tr>`).join('')}</tbody></table></details>`; }
function optDetails(o) { const v = votesOf(o), mine = v.includes(SELF), size = members().length, r = OPT_R[o.id] || TL.scorePlace(o, groupTastes(trip)), km = TL.km(trip.city, o), mid = midFor(trip, TL.stopOf(o));
  const why = E(TL.whyText(r, size)), badge = TL.cardBadge(r, size), info = placeInfoOf(o), pics = info ? info.photos.map(p => ({...p, alt:`${o.name}, photo shared by a traveller`})) : [];
  const from = o.src==='list' ? ['list',T('src.list')] : o.src==='community' ? ['people',T('src.people')] : o.src==='db' ? ['people',T('src.db')] : o.src==='added' ? ['list', T(o.by && o.by !== SELF ? 'src.friend' : 'src.you')] : null;
  const pb = priceBits(o), dist = mid ? TL.km(mid, o) : km, place = from && !TL.locationKnown(o) ? tile('pin', T('tile.where'), T('loc.confirm'), o.where ? E(o.where) : T('loc.checkMap')) : tile('pin', T('tile.where'), `${dist.toFixed(1)} km`, `${T(mid ? 'loc.fromStays' : 'loc.fromCentre')}${o.where ? ' · ' + E(o.where) : ''}`);
  return `<div class="odet" style="--kc:${KCOL[o.kind] || KCOL.activity}">
   <div class="ograb" aria-hidden="true"></div><div class="ohero" aria-hidden="true"><span class="hb hb1"></span><span class="hb hb2"></span><span class="hicon">${ico(o.kind)}</span></div>
   <div class="otags"><span class="pill k k-${o.kind}">${ico(o.kind)}${KINDS[o.kind]}</span>${badge ? `<span class="vibe top" title="${badge.label}">${ico('star')}<span aria-hidden="true">${badge.text}</span><span class="sr">${badge.label}</span></span>` : ''}</div>
   <h2 id="odTitle">${E(o.name)}</h2><p class="oblurb2">${E(o.blurb)}</p>${ratingChip(o)}${awardChip(o)}
   ${why ? `<p class="owhy">${ico('people')}<span>${why}</span></p>` : ''}
   <ul class="otiles">${tile(pb.icon, T('tile.price'), pb.main, pb.sub, pb.cls)}${place}${info && info.n ? tile('star', T('tile.rating'), info.rating.toFixed(1), T(info.n > 1 ? 'rate.other' : 'rate.one', {n:info.n}), 'rated') : ''}${from ? tile(from[0], T('tile.found'), from[1], '') : ''}</ul>
   ${hoursBlock(o)}
   ${placeButtons(o)}
   ${pics.length ? `<section class="ophotos" aria-labelledby="odPh"><h3 id="odPh">${ico('slides')}${T('photos.title')} <span class="meta">${pics.length}</span></h3>${carousel(pics, `Traveller photos of ${o.name}`, true)}</section>` : ''}
   <footer class="ofoot"><span class="ovoters"><span class="avs">${avsOf(v)}</span><span class="meta">${v.length ? votesText(v.length) : T('vote.none')}</span></span>
    <button type="button" class="vote big" aria-pressed="${mine}" data-vote="${E(o.id)}" aria-label="${E(T(mine ? 'vote.remove' : 'vote.add', {name:o.name, votes:votesText(v.length)}))}">♥ <span aria-hidden="true">${T(mine ? 'vote.yes' : 'vote.no')}</span></button></footer></div>`; }
function paintOptDlg() { const d = $('#optDlg'), o = d && d.open && trip && trip.options.find(x => x.id === optDlgId); if (!o) return;
  const f = document.activeElement && d.contains(document.activeElement) && document.activeElement.dataset.vote; $('#odBody').innerHTML = optDetails(o);
  if (f) { const b = $(`#odBody [data-vote="${CSS.escape(f)}"]`); b && b.focus(); } }
// Switching language repaints the option cards and any open details pop-up.
document.addEventListener('langchange', () => { try { if (trip && $('#optList')) renderOptions(); if (trip && trip.days && trip.days.length && $('#days')) renderDays(); paintOptDlg(); } catch (x) {} });
function openOptDlg(id, from) { const o = trip.options.find(x => x.id === id); if (!o) return; optDlgId = id; optDlgFrom = from;
  if (isFinite(o.lat) && isFinite(o.lon)) detailsFor(o, cityOf(o).id);
  const d = $('#optDlg'); d.showModal(); paintOptDlg(); $('#odClose').focus(); }
$('#optDlg').addEventListener('close', () => { const id = optDlgId; optDlgId = null;
  const back = optDlgFrom && optDlgFrom.isConnected ? optDlgFrom : id && $(`#optList [data-odet="${CSS.escape(id)}"]`); back && back.focus(); });
// A click on the dimmed backdrop closes it too.
$('#optDlg').addEventListener('click', e => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.currentTarget.close(); } });
// Phones: the pop-up is a sheet. Swipe up to fill the screen, swipe down (from the top of its content) to close. The × button does the same job for everyone.
const SHEET = {y0:null, dy:0, top:0};
const isSheet = () => matchMedia('(max-width:560px)').matches;
$('#optDlg').addEventListener('touchstart', e => { const d = e.currentTarget; if (!isSheet() || e.touches.length !== 1 || e.target.closest('.car-track,a,button,summary')) { SHEET.y0 = null; return; }
  SHEET.y0 = e.touches[0].clientY; SHEET.dy = 0; SHEET.top = d.scrollTop; d.classList.add('dragging'); }, {passive:true});
$('#optDlg').addEventListener('touchmove', e => { if (SHEET.y0 == null) return; const d = e.currentTarget; SHEET.dy = e.touches[0].clientY - SHEET.y0;
  // Pulling down from the top drags the sheet with your finger; anything else scrolls as normal.
  if (SHEET.dy > 0 && SHEET.top <= 0 && d.scrollTop <= 0) { e.preventDefault(); d.style.transform = `translateY(${SHEET.dy}px)`; } }, {passive:false});
$('#optDlg').addEventListener('touchend', e => { if (SHEET.y0 == null) return; const d = e.currentTarget, dy = SHEET.dy; SHEET.y0 = null; d.classList.remove('dragging'); d.style.transform = '';
  const act = TL.sheetSwipe(dy, SHEET.top, d.classList.contains('full'));
  if (act === 'close') d.close(); else if (act === 'full') d.classList.add('full'); });
$('#optDlg').addEventListener('close', e => { e.currentTarget.classList.remove('full'); e.currentTarget.style.transform = ''; });
$('#odBody').addEventListener('click', e => { const b = e.target.closest('[data-vote]'); if (b) { toggleVote(b.dataset.vote); paintOptDlg(); } });
function toggleVote(id) { const v = trip.votes[id] = trip.votes[id] || [], i = v.indexOf(SELF); i < 0 ? v.push(SELF) : v.splice(i,1); if (LIVE) liveVote(id, i < 0);
  syncMajority(trip); renderOptions(); }
let pickAll = false;
$('#pickMore').addEventListener('click', () => { pickAll = !pickAll; renderPicks(); });
// A person's face: their profile photo when we have it, otherwise their initials. quiet: decorative (a label is given nearby).
const faceOf = (h, quiet) => { const me = h === SELF, u = me ? null : user(h) || {}, ph = me ? ME.photo : u.photo, n = me ? 'You' : u.n || h;
  return ph ? `<span class="av" ${quiet ? 'aria-hidden="true"' : `role="img" aria-label="${E(n)}"`}><img src="${E(ph)}" alt=""></span>` : av(me ? ME.name : n, me ? 'var(--peach)' : u.c || '#e3e8f2', quiet ? '' : n); };
function renderPicks() { const t = trip, ids = t.options.filter(o => !o.extra).map(o => o.id), ranked = TL.tally(ids, t.votes).filter(r => r.count > 0), n = quota(), m = members().length, chosen = TL.choosePicks(ranked, n, m);
  $('#pickMeta').textContent = `${ranked.length} places have votes. The top ${n} fit ${t.nights ? TL.lengthText(t.nights) : 'your day trip'}.${m > 1 ? ' Anything at least half the group votes for always goes in.' : ''}`;
  const sp = TL.shortPicks(ranked, chosen), rows = pickAll ? [...sp.shown, ...sp.hidden] : sp.shown;
  $('#pickList').innerHTML = rows.map((r,i) => { const o = t.options.find(x => x.id === r.id), who = (t.votes[r.id] || []).filter(h => members().includes(h));
    return `<li class="${chosen.includes(r.id)?'':'cut'}"><span>${i+1}. ${E(o.name)}${chosen.includes(r.id) ? '' : '<span class="sr"> (not in the plan yet)</span>'}</span><span class="pav"><span class="sr">Picked by ${E(who.map(h => h === SELF ? 'you' : (user(h) || {}).n || h).join(', '))}</span><span class="avs" aria-hidden="true">${who.slice(0, 4).map(h => faceOf(h, true)).join('')}</span>${who.length > 4 ? `<span class="meta" aria-hidden="true">+${who.length - 4}</span>` : ''}${m > 1 ? `<span class="meta" aria-hidden="true">${r.count}/${m}</span>` : ''}</span></li>`; }).join('') || '<li class="meta">No votes yet. Tap ♥ on the places you like.</li>';
  const more = $('#pickMore'); more.hidden = !sp.hidden.length; more.setAttribute('aria-expanded', pickAll); more.textContent = pickAll ? 'Show fewer' : `Show all ${ranked.length}`;
  const waiting = t.friends.filter(f => f.st === 'pending').map(f => user(f.h).n), owner = LIVE && t.dbId && !t.isOwner, ownerName = owner ? (user(keyOf(t.ownerId)) || {}).n || 'The organiser' : '';
  const joined = t.friends.filter(f => f.st === 'in' && f.h && f.h !== keyOf(t.ownerId)), done = joined.filter(f => f.picked);
  $('#voters').innerHTML = `<p class="meta">${m} of ${m + waiting.length} have voted${waiting.length ? `. Waiting on ${E(waiting.join(', '))}.` : '.'}</p>` +
    (LIVE && t.isOwner && joined.length ? `<p class="meta">${done.length} of ${joined.length} finished choosing${done.length < joined.length ? `. Still choosing: ${E(joined.filter(f => !f.picked).map(f => (user(f.h) || {}).n || f.h).join(', '))}` : ''}. You can create the itinerary any time.</p>` : '') +
    (waiting.length ? `<button class="link" type="button" id="nudge">Nudge ${E(waiting[0])}</button>` : '');
  const has = !!(t.days && t.days.length), sv = $('#submitVotes'); $('#backIt').hidden = !has; $('#backItHint').hidden = !has || owner;
  if (owner) { sv.hidden = has; sv.disabled = !!t.myPicked; sv.textContent = t.myPicked ? 'Selection complete ✓' : 'Selection complete'; sv.classList.toggle('go', !has);
    $('#pickHint').hidden = false; $('#pickHint').textContent = has ? `${ownerName} made the itinerary. New places you add or vote for can be added to it.` : t.myPicked ? `We told ${ownerName}. You can still vote and add places until the itinerary is made.` : `When you’re happy with your votes, let ${ownerName} know. They’ll make the itinerary.`; }
  else { sv.hidden = false; sv.disabled = ranked.length < 2; sv.textContent = has ? 'Rebuild itinerary' : 'Create itinerary'; sv.classList.toggle('go', !has); $('#pickHint').hidden = true; } }
$('#options').addEventListener('click', e => { const b = e.target.closest('[data-vote],[data-kind],[data-stopf],#nudge,[data-odet]');
  // Anywhere on a card that isn't a button or link opens its details, for mouse and touch; keyboard users have the name and Details buttons.
  if (!b) { const card = e.target.closest('[data-ocard]'); if (card && !e.target.closest('a,button,input,label,summary,details,.car') && !getSelection().toString()) openOptDlg(card.dataset.ocard, card.querySelector('.oname')); return; }
  if (b.dataset.odet) { openOptDlg(b.dataset.odet, b); return; }
  if (b.dataset.stopf) { stopFilter = b.dataset.stopf; renderOptions(); return; }
  if (b.id === 'nudge') { toast('Reminder sent'); return; }
  if (b.dataset.kind) { const jump = b.dataset.jump; kindFilter = b.dataset.kind; renderOptions();
    const chip = $(`#kinds [data-kind="${CSS.escape(kindFilter)}"]`); if (chip) { chip.focus({preventScroll: !!jump}); if (jump) $('#kinds').scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start'}); } return; }
  const id = b.dataset.vote; toggleVote(id); const nb = $(`#optList [data-vote="${CSS.escape(id)}"]`); nb && nb.focus(); });
$$('[role=tab]').forEach((tab, i, all) => { tab.onclick = () => { all.forEach(x => { const on = x === tab; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; $('#'+x.getAttribute('aria-controls')).hidden = !on; }); tab.focus(); };
  tab.onkeydown = e => { const d = {ArrowRight:1,ArrowLeft:-1}[e.key]; if (d) all[(i+d+all.length)%all.length].click(); }; });
function addList(text) { const t = String(text || '').trim(); if (t) prepare(TL.parseFile('pasted.txt', t), t); }
/* ---------- imports: read, tidy, enrich, then the person confirms before anything is added ---------- */
// Best source first: the file itself, then each link's own page (name, type, price, address), then a map search for the address.
// With Traveller Plus on the live site, Claude reads the whole list once (one of the member's monthly requests) and looks each place up:
// type, map point, area, price and vibe. In the Claude version, the reader's own Claude groups a messy list into one card per place.
let review = null;
const fromLinkName = e => { try { const h = new URL(e.url).hostname.replace(/[^a-z0-9]/gi, '').toLowerCase(), n = TL.placeKey(e.name).replace(/[^a-z0-9]/g, ''); return !!n && h.includes(n); } catch (x) { return false; } };
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({length: Math.min(n, items.length)}, async () => { while (i < items.length) { const x = items[i++]; try { await fn(x); } catch (e) { /* that one keeps what it had */ } } })); }
async function prepare(entries, raw) { const msg = $('#upMsg'), city = stopFilter !== 'all' ? C(stopFilter) : trip.city; let tidied = false;
  $('#upReview').innerHTML = ''; review = null;
  if (!apiSite() && SAMPLE && raw) { msg.textContent = 'Claude is reading your list…';
    try { const j = await SAMPLE.json(`This is a traveller's own list of places for ${city.name}, ${city.country}. Turn it into one card per real place, activity, class, shop, spa, salon or restaurant. Put prices, addresses, areas, opening times and notes on the card of the place they belong to: never make them separate cards. Skip headings, dates and sentences that are not places. Keep the traveller's links exactly. Take kind, cost and area from the list; only add a detail that isn't in the list if you are sure of it, otherwise leave it empty. Reply with JSON only: {"places":[{"name":"","kind":"food|sight|nature|activity|workshop|shopping|beauty","cost":"","where":"","url":"","note":""}]}\n\nThe list:\n${raw.slice(0, 6000)}`);
      const cards = ((j && j.places) || (Array.isArray(j) ? j : [])).map(TL.cleanCard).filter(Boolean).slice(0, 50);
      if (cards.length) { entries = cards; tidied = true; } } catch (x) { /* keep our own reading of the list */ } }
  let looked = false;
  if (plusOn() && entries.length && TL.listNeedsClaude(entries)) { msg.textContent = 'Claude is reading your list and looking up each place. This can take up to a minute…';
    const text = (raw || entries.map(e => [e.name, e.url, e.where, e.cost].filter(Boolean).join(' ')).join('\n')).slice(0, 30000);
    const j = await claudePlus('analyse', {c:city.id, text, tastes:tasteList(trip)}).catch(() => null);
    if (j && Array.isArray(j.places) && j.places.length) { const mine = new Map(entries.map(e => [TL.placeKey(e.name), e]));
      entries = j.places.map(p => { const c = TL.cleanCard({...p, where:p.area}); if (!c) return null; const own = mine.get(TL.placeKey(c.name));
        if (own && own.url) c.url = own.url; if (Array.isArray(p.vibes) && p.vibes.length) c.vibes = p.vibes.filter(v => TL.TASTES[v]).slice(0, 4);
        // The traveller's own price for this place, as we read it from the list, always beats Claude's.
        c.prices = c.cost ? {[PRICE_KEY[p.costFrom] || 'estimate']: c.cost} : {}; if (own && own.cost) c.prices.list = own.cost; return c; }).filter(Boolean);
      looked = true; }
    else if (!(j && j.capped)) toast('Claude couldn’t look your list up just now, so here is what we read from it.'); }
  if (!entries.length) { msg.textContent = 'We couldn’t find any places in that. Put one place or link on each line, or use a spreadsheet with a Name column.'; return; }
  const items = entries.map(e => { const prices = {...(e.prices || (e.cost ? {list: e.cost} : {}))};
    // "188 RM" or a bare "188" becomes "188 MYR", so it converts to pounds instead of falling back to a typical price.
    if (prices.list) prices.list = TL.listPrice(prices.list, city.country) || prices.list; return {...e, on: true, prices}; });
  if (apiSite()) {
    const linked = items.filter(e => e.url && !TL.coordsFromUrl(e.url)).slice(0, 10), lookup = () => items.filter(e => e.where && e.lat === undefined).slice(0, 10);
    if (linked.length) { msg.textContent = `Reading ${linked.length} link${linked.length === 1 ? '' : 's'}…`;
      await pool(linked, 4, async e => { const r = await fetch(`/api/check-link?u=${encodeURIComponent(e.url)}&n=${encodeURIComponent(fromLinkName(e) ? '' : e.name)}`), j = r.ok ? await r.json() : null; if (!j) return;
        if (!j.ok) { e.linkNote = `Link left out: ${j.reason}`; delete e.url; return; }
        const c = TL.cleanCard(j) || {}; e.url = j.url; e.official = !!j.official; if (typeof j.book === 'string' && /^https:\/\//.test(j.book)) e.book = j.book;
        if (c.name && fromLinkName(e)) e.name = c.name;
        if (j.kind) e.kind = c.kind; if (c.where && !e.where) e.where = c.where; if (c.cost) e.prices[e.official ? 'official' : 'web'] = c.cost;
        if (c.lat !== undefined && e.lat === undefined) { e.lat = c.lat; e.lon = c.lon; } }); }
    const find = lookup();
    if (find.length) { msg.textContent = 'Finding locations…';
      await pool(find, 4, async e => { const r = await fetch(`/api/stay?c=${encodeURIComponent(city.id)}&q=${encodeURIComponent(`${e.name}, ${e.where}`.slice(0, 120))}`), j = r.ok ? await r.json() : null, f = j && j.found && j.found[0];
        if (f) { e.lat = f.lat; e.lon = f.lon; } }); }
    await sharedPrices(items, city); }
  items.forEach(e => { const p = TL.pickPrice(e.prices); if (p) { e.cost = p.cost; e.costFrom = p.from; } });
  review = {items, city, tidied, looked}; msg.textContent = ''; renderReview(); const h = $('#rvH'); h && h.focus(); }
// Prices from the places database (two free Supabase reads): what travellers paid there, and prices saved with the place.
const PRICE_KEY = {list:'list', web:'web', estimate:'estimate', 'Google Maps':'google'};
async function sharedPrices(items, city) { if (!LIVE || !window.DB || !DB.placeInfo) return;
  try { const [info, saved] = await Promise.all([DB.placeInfo(city.id).then(TL.cleanPlaceInfo), DB.listedPlaces(city.id)]), byKey = new Map((saved || []).map(p => [p.name_key, p]));
    items.forEach(e => { const k = TL.placeKey(e.name).slice(0, 80), i = info[k], s = byKey.get(k);
      if (i && i.paid !== undefined) e.prices.paid = {gbp: i.paid, n: i.paidN}; if (s && s.cost) e.prices.saved = s.cost; }); } catch (x) { /* keep the other prices */ } }
const rvCount = () => review ? review.items.filter(e => e.on && e.name.trim()).length : 0;
// Distances on review cards are from the traveller's stay in that city when it's on the map, otherwise from the centre.
// "188 MYR" also shows roughly what it is in the trip's currency.
const approx = cost => { const g = TL.priceGBP(cost), code = (/\b([A-Z]{3})\b/.exec(String(cost)) || [])[1]; return g && code && code !== CUR() ? ` (about ${E(TL.money(g, CUR()))})` : ''; };
const factsFrom = c => { const b = baseFor(trip, c.id); return b ? {lat:b.lat, lon:b.lon, label:'your stay'} : {lat:c.lat, lon:c.lon, label:`the centre of ${c.name}`}; };
function renderReview() { const box = $('#upReview'); if (!review) { box.innerHTML = ''; return; } const r = review, n = rvCount(), from = factsFrom(r.city);
  box.innerHTML = `<section class="review" aria-labelledby="rvH"><h3 id="rvH" tabindex="-1">Check ${r.items.length} place${r.items.length === 1 ? '' : 's'} before adding</h3>
    <p class="meta">${r.looked ? 'Claude read your list and looked up each place’s price, area and vibe. ' : r.tidied ? 'Claude grouped prices, areas and notes with their places. ' : ''}Untick anything that isn’t a place and fix any details. Nothing is added until you confirm.</p>
    <ul class="rvlist">${r.items.map((e, i) => `<li class="rv${e.on ? '' : ' off'}"><input type="checkbox" id="rv${i}" data-rvon="${i}" ${e.on ? 'checked' : ''}><label class="sr" for="rv${i}">Include ${E(e.name)}</label>
      <div class="rvb"><input type="text" class="rvname" data-rv="name" data-i="${i}" value="${E(e.name)}" maxlength="80" aria-label="Name" ${e.on ? '' : 'disabled'}>
        <div class="rvrow"><select data-rv="kind" data-i="${i}" aria-label="Type of ${E(e.name)}" ${e.on ? '' : 'disabled'}>${Object.entries(KINDS).map(([k, l]) => `<option value="${k}" ${k === e.kind ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <input type="text" data-rv="cost" data-i="${i}" value="${E(e.cost || '')}" maxlength="30" placeholder="Cost" aria-label="Cost of ${E(e.name)}" ${e.on ? '' : 'disabled'}>
        <input type="text" data-rv="where" data-i="${i}" value="${E(e.where || '')}" maxlength="80" placeholder="Area or address" aria-label="Area or address of ${E(e.name)}" ${e.on ? '' : 'disabled'}></div>
        <p class="meta">${[...(e.lat !== undefined && TL.km(r.city, e) <= 150 ? ['📍 ' + E(TL.placeFacts({lat:e.lat, lon:e.lon}, from)[0])] : ['Location to confirm']), ...(e.cost && e.costFrom ? [`<span id="rvp${i}">${e.costFrom === 'estimate' ? 'Price: Claude’s estimate, please check' : 'Price: ' + E(e.costFrom)}${approx(e.cost)}</span>`] : []), ...TL.placeFacts({vibes:e.vibes}, from).map(E), e.url ? `${e.official ? 'Official site' : 'Link'}: ${E((() => { try { return new URL(e.url).hostname.replace(/^www\./, ''); } catch (x) { return ''; } })())}` : '', e.linkNote ? E(e.linkNote) : '', e.note ? E(e.note) : ''].filter(Boolean).join(' · ')}</p></div></li>`).join('')}</ul>
    <div class="row rvbtns"><button class="btn go" type="button" id="rvAdd" ${n ? '' : 'disabled'}>Add ${n} place${n === 1 ? '' : 's'}</button><button class="btn sm" type="button" id="rvCancel">Cancel</button></div></section>`; }
$('#upReview').addEventListener('input', e => { const t = e.target, i = +t.dataset.i; if (!review || !t.dataset.rv || !review.items[i]) return;
  review.items[i][t.dataset.rv] = t.value; if (t.dataset.rv === 'cost') { review.items[i].costFrom = t.value.trim() ? 'you' : ''; const m = $(`#rvp${i}`); if (m) m.textContent = review.items[i].costFrom ? 'Price: yours' : ''; } if (t.dataset.rv === 'name') { const b = $('#rvAdd'), n = rvCount(); b.textContent = `Add ${n} place${n === 1 ? '' : 's'}`; b.disabled = !n; } });
$('#upReview').addEventListener('change', e => { const t = e.target; if (!review || t.dataset.rvon === undefined) return; const i = +t.dataset.rvon;
  review.items[i].on = t.checked; renderReview(); const c = $(`#rv${i}`); c && c.focus(); });
$('#upReview').addEventListener('click', e => { const b = e.target.closest('#rvAdd,#rvCancel'); if (!b || !review) return;
  if (b.id === 'rvCancel') { review = null; renderReview(); $('#upMsg').textContent = 'Nothing was added.'; $('#paste').focus(); return; }
  const pick = review.items.filter(x => x.on && x.name.trim()).map(x => { const c = TL.cleanCard({...x, name: x.name.trim(), cost: TL.listPrice(x.cost, review.city.country) || x.cost}); return c && {...c, ...(x.official ? {official: true} : {}), ...(x.vibes && x.vibes.length ? {vibes: x.vibes} : {})}; }).filter(Boolean);
  const city = review.city; review = null; renderReview(); addEntries(pick, city); $('#paste').value = ''; const m = $('#upMsg'); m.setAttribute('tabindex', '-1'); m.focus(); });
// Adds confirmed places as options. Real coordinates are kept when they are near the city; otherwise the spot is marked "location to confirm".
function addEntries(entries, listCity) { const msg = $('#upMsg'), shared = [];
  listCity = listCity || (stopFilter !== 'all' ? C(stopFilter) : trip.city);
  if (!entries.length) { msg.textContent = 'Nothing was added.'; return; }
  const have = new Set(trip.options.map(o => TL.placeKey(o.name))); let added = 0, exact = 0, links = 0;
  entries.forEach(e => { const k = TL.placeKey(e.name); if (!k || have.has(k)) return; have.add(k); const h = [...e.name].reduce((a,c) => a*31 + c.charCodeAt(0) >>> 0, 7);
    const near = e.lat !== undefined && TL.km(listCity, e) <= 150, o = {id:'u'+h+'-'+added, name:e.name, kind:e.kind || TL.guessKind(e.name),
      lat: near ? e.lat : listCity.lat+((h%100)-50)/2500, lon: near ? e.lon : listCity.lon+(((h>>8)%100)-50)/2000,
      blurb: e.note || 'Added from your list', src: near ? 'added' : 'list', ...(near ? {exact:true} : {}), ...(e.url ? {source:[e.official ? 'Official site' : 'Website', e.url]} : {}), ...(e.book ? {book:e.book} : {}),
      ...(e.cost ? {cost: e.costFrom === 'estimate' ? `${e.cost} (est.)`.slice(0, 30) : e.cost} : {}), ...(e.where ? {where:e.where} : {}), ...(e.vibes ? {vibes:e.vibes} : {})};
    trip.options.push(o); added++; exact += near ? 1 : 0; links += e.url ? 1 : 0;
    shared.push({city_id:listCity.id, name:o.name, name_key:(k || 'u' + h).slice(0, 80), kind:o.kind, lat:o.lat, lon:o.lon, url:e.url || null}); });
  if (LIVE && shared.length && $('#shareList').checked) DB.sharePlaces(shared).then(() => { toast('Shared with other travellers'); renderMine(); coinCheck(); }, () => toast('Your places are in this trip, but sharing them didn’t work. Try again later.'));
  const kinds = new Set(trip.options.filter(o => o.src === 'list' || o.src === 'added').map(o => o.kind)); let more = 0;
  trip.options.forEach(o => { if (o.extra && kinds.has(o.kind)) { o.extra = false; o.blurb += ' · suggested from your list'; more++; } });
  const extra = [exact && `${exact} with ${exact===1?'an exact location':'exact locations'}`, links && `${links} with ${links===1?'a link':'links'}`].filter(Boolean).join(' and ');
  msg.textContent = added ? `Added ${added} place${added===1?'':'s'}${extra ? ` (${extra})` : ''}${more?`, plus ${more} more like them`:''}. They’re in Recommended for everyone to vote on.` : 'Those places are already in your options.';
  if (added) toast(`Added ${added} from your list`); renderOptions(); if (LIVE) queueSave(trip); }
/* ---------- search activities, or add one with a checked link ---------- */
const searchCity = () => stopFilter !== 'all' ? C(stopFilter) : trip.city;
let qTimer = 0;
$('#actQ').addEventListener('input', e => { clearTimeout(qTimer); qTimer = setTimeout(() => { actQuery = e.target.value.trim(); $('#actRes').innerHTML = ''; renderOptions(); }, 150); });
// Search: places in our own database first, then Foursquare; with Plus, Claude only when those find too little or you ask.
$('#actSearch').addEventListener('submit', e => { e.preventDefault(); actSearch(false); });
async function actSearch(asked) { clearTimeout(qTimer); actQuery = $('#actQ').value.trim(); renderOptions();
  const res = $('#actRes'), q = actQuery, c = searchCity(); let plusFound = false; found = [];
  if (q.length < 2) { res.innerHTML = '<p class="meta">Type at least 2 letters.</p>'; return; }
  const addBtn = `<p class="meta">Can’t find it? <button class="link" type="button" id="aaOpen">Add “${E(q)}” yourself</button></p>`;
  if (!apiSite()) { res.innerHTML = addBtn; return; }
  res.innerHTML = `<p class="meta">Searching ${E(c.name)}…</p>`;
  try { const have = new Set(trip.options.map(o => TL.placeKey(o.name))), qk = TL.placeKey(q), ok = p => p && !have.has(TL.placeKey(p.name)) && Object.keys(KINDS).includes(p.kind);
    const ours = (await dbPlaces(c)).filter(p => typeof p.lat === 'number' && TL.placeKey(p.name).includes(qk)).map(p => ({name:p.name, kind:p.kind, lat:p.lat, lon:p.lon, note:p.note || '', url:p.url || undefined}));
    const r = await fetch(`/api/places?v=6&c=${encodeURIComponent(c.id)}&q=${encodeURIComponent(q.toLowerCase())}`); const j = r.ok ? await r.json() : { picks: [] };
    const seen = new Set(); found = [...ours, ...(j.picks || [])].filter(p => ok(p) && !seen.has(TL.placeKey(p.name)) && seen.add(TL.placeKey(p.name)));
    if (plusOn() && q === actQuery && TL.needsClaude({found:found.length, min:3, asked})) { res.innerHTML = `<p class="meta">Claude is finding the best matches in ${E(c.name)}…</p>`;
      const cu = await claudePlus('curate', curateBody(trip, c, found, q)).catch(() => null);
      if (cu && cu.ranked) { plusFound = true; found = cu.picks.filter(p => p && !have.has(TL.placeKey(p.name)) && Object.keys(KINDS).includes(p.kind)); } }
  } catch (x) { found = []; }
  if (q !== actQuery) return;
  const from = plusFound ? 'picked by Claude from Foursquare and the web' : 'from Traveller and Foursquare';
  res.innerHTML = (found.length ? `<p class="meta">${found.length} more in ${E(c.name)} ${from}:</p><ul class="found">${found.map((p, i) => `<li><span><b>${E(p.name)}</b> <span class="pill k k-${p.kind}">${KINDS[p.kind]}</span>${p.source === 'Claude' ? ' <span class="pill">Found by Claude</span>' : ''}</span><button class="btn sm" type="button" data-found="${i}" style="margin:0">Add<span class="sr"> ${E(p.name)}</span> to options</button></li>`).join('')}</ul>`
    : `<p class="meta">Nothing else called “${E(q)}” found in ${E(c.name)}.</p>`) + (plusOn() && !plusFound ? `<p class="meta"><button class="link" type="button" id="askC">Ask Claude for more like “${E(q)}”</button></p>` : '') + addBtn; }
$('#actRes').addEventListener('click', e => { const b = e.target.closest('[data-found],#aaOpen,#askC'); if (!b) return;
  if (b.id === 'askC') { actSearch(true); return; }
  if (b.id === 'aaOpen') { openAdd(actQuery); return; }
  const p = found[+b.dataset.found], c = searchCity(); if (!p) return;
  const [name, kind, lat, lon, note, source, cost, sig] = cleanPicks({picks:[p]}, c)[0] || [p.name, p.kind, p.lat, p.lon, p.note];
  trip.options.push({id:`${c.id}-${Date.now()}`, name, kind, lat, lon, blurb:note || 'Found in search', src:'rec', ...(source ? {source} : p.url ? {source:[p.source || 'Foursquare', p.url]} : {}), ...(cost ? {cost} : {}), ...(sig && note ? {sig} : {})});
  found.splice(+b.dataset.found, 1); b.closest('li').remove(); toast(`Added ${p.name}`); if (LIVE) queueSave(trip); renderOptions(); $('#actQ').focus(); });
function openAdd(name) { const box = $('#actAdd'); box.hidden = false; $('#aaName').value = name || ''; $('#aaUrl').value = ''; $('#aaMsg').textContent = '';
  $('#aaKind').innerHTML = Object.entries(KINDS).map(([k, l]) => `<option value="${k}">${l}</option>`).join(''); $('#aaKind').value = TL.guessKind(name || '');
  $('#aaShare').closest('label').hidden = !LIVE; (name ? $('#aaUrl') : $('#aaName')).focus(); }
$('#aaCancel').onclick = () => { $('#actAdd').hidden = true; $('#actQ').focus(); };
let aaForce = '';
async function addActivity() { const name = $('#aaName').value.trim().slice(0, 80), kind = $('#aaKind').value, url = $('#aaUrl').value.trim(), msg = $('#aaMsg'), btn = $('#aaAdd'), c = searchCity();
  if (!name) { msg.textContent = 'Give the activity a name.'; $('#aaName').focus(); return; }
  if (trip.options.some(o => TL.placeKey(o.name) === TL.placeKey(name))) { msg.textContent = `${name} is already in your options.`; return; }
  let link = null;
  if (url) { const quick = TL.linkCheck(url, name);
    if (!quick.ok) { msg.textContent = quick.reason; $('#aaUrl').focus(); return; }
    link = { ...quick, url, checked: false };
    if (apiSite()) { msg.textContent = 'Checking the link…'; btn.disabled = true;
      try { const r = await fetch(`/api/check-link?u=${encodeURIComponent(url)}&n=${encodeURIComponent(name)}`), j = await r.json();
        if (!r.ok) throw new Error(); if (!j.ok) { msg.textContent = j.reason; $('#aaUrl').focus(); return; } link = { ...j, checked: true }; }
      catch (x) { msg.textContent = 'We couldn’t check that link just now. Try again in a minute, or add it without a link.'; return; }
      finally { btn.disabled = false; } }
    if (!link.official && aaForce !== url) { aaForce = url;
      msg.textContent = link.listing ? `That’s a listing on ${link.host}, not ${name}’s own website. Press “Check and add” again to add it anyway, or paste the official site.`
        : `That link works, but it doesn’t look like ${name}’s own website (${link.host}). Press “Check and add” again to add it anyway, or paste the official site.`; return; } }
  const at = link && TL.coordsFromUrl(link.url), near = at && TL.km(c, at) <= 150, h = [...name].reduce((a, ch) => a*31 + ch.charCodeAt(0) >>> 0, 7);
  const label = !link ? null : link.official ? (link.checked ? 'Official site' : 'Looks official') : 'Website';
  const o = {id:`${c.id}-${Date.now()}`, name, kind, lat: near ? at.lat : c.lat+((h%100)-50)/2500, lon: near ? at.lon : c.lon+(((h>>8)%100)-50)/2000,
    blurb: link ? (link.official ? `Link checked: ${link.host}` : `Link: ${link.host}`) + (link.checked ? '' : ' (not checked online)') : 'Added by you', src:'added', ...(near ? {exact:true} : {}), ...(link ? {source:[label, link.url]} : {}), ...(link && typeof link.book === 'string' && /^https:\/\//.test(link.book) ? {book:link.book} : {})};
  trip.options.push(o); aaForce = '';
  if (LIVE && $('#aaShare').checked) DB.sharePlaces([{city_id:c.id, name, name_key:(TL.placeKey(name) || 'u' + h).slice(0, 80), kind, lat:o.lat, lon:o.lon, url: link ? link.url : null}]).then(() => { renderMine(); coinCheck(); }, () => toast('Added to this trip, but sharing didn’t work. Try again later.'));
  $('#actAdd').hidden = true; $('#actQ').value = ''; actQuery = ''; $('#actRes').innerHTML = ''; kindFilter = 'all';
  toast(`Added ${name}`); if (LIVE) queueSave(trip); renderOptions(); const card = $(`[data-vote="${CSS.escape(o.id)}"]`); card && card.focus(); }
$('#aaAdd').onclick = addActivity;
$('#aaUrl').addEventListener('input', () => { aaForce = ''; });
$('#t-up').addEventListener('click', renderMine);
$('#pasteBtn').onclick = () => { if (aiOpen) addList($('#paste').value); };
// Word and Excel files are zips: unpack just the XML we need, with a size cap so a crafted file can't fill memory.
async function inflateRaw(u8) { if (!window.DecompressionStream) throw new Error('This browser can’t open zip files');
  const rd = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > 2e7) { rd.cancel(); throw new Error('Too big'); } parts.push(value); }
  const out = new Uint8Array(n); let o = 0; parts.forEach(p => { out.set(p, o); o += p.length; }); return out; }
async function readFile(f) { if (!aiOpen) return; const msg = $('#upMsg');
  if (!f) return; const ext = (/\.([a-z0-9]+)$/i.exec(f.name) || [])[1]?.toLowerCase() || '';
  if (ext === 'pdf') { msg.textContent = `${f.name}: PDFs can’t be read reliably. Open it, select all the text, copy it and paste it in the box below.`; $('#paste').focus(); return; }
  if (/^(xls|doc|pages|numbers|key|ppt|pptx|odt|ods)$/.test(ext)) { msg.textContent = `${f.name}: save it as .xlsx, .docx or .csv first, then add it here.`; return; }
  if (f.size > (/^(xlsx|docx)$/.test(ext) ? 5e6 : 1e6)) { msg.textContent = 'That file is too big. Try a shorter list (up to 1 MB, or 5 MB for Word and Excel).'; return; }
  msg.textContent = `Reading ${f.name}…`;
  try {
    if (ext === 'docx') { const x = await TL.unzip(new Uint8Array(await f.arrayBuffer()), ['word/document.xml'], inflateRaw), t = TL.docxText(x['word/document.xml'] || ''); return prepare(TL.parseFile('doc.txt', t), t); }
    if (ext === 'xlsx') { const x = await TL.unzip(new Uint8Array(await f.arrayBuffer()), ['xl/sharedStrings.xml', 'xl/worksheets/sheet1.xml'], inflateRaw), rows = TL.xlsxRows(x['xl/sharedStrings.xml'], x['xl/worksheets/sheet1.xml'] || '');
      return prepare(TL.parseRows(rows), rows.map(r => r.join('\t')).join('\n')); }
    const t = await f.text(); prepare(TL.parseFile(f.name, t), /^(json|geojson|kml|gpx|xml)$/.test(ext) ? '' : t);
  } catch (x) { msg.textContent = `We couldn’t read ${f.name}. Save it as .csv and try again, or paste the list below.`; } }
$('#file').addEventListener('change', e => readFile(e.target.files[0]));
const drop = $('#drop');
// "Add your own list" and the Claude look-ups are for Traveller Plus members on the live site (the server checks the plan
// on every call). The Claude version of the app, which uses the reader's own Claude, has no plans, so it's always open.
let aiOpen = false;
function paintLock() { $('#lockBox').hidden = aiOpen; $('#upTools').hidden = !aiOpen; }
function restoreLock() { aiOpen = !!(window.claude && !apiSite()) || !!(apiSite() && PLAN && PLAN.paid); paintLock(); }
// Traveller Plus: a monthly subscription through Stripe Checkout. The server and database decide who has it;
// the page only shows the plan and opens Stripe's own pages to pay or manage it.
restoreLock();
async function refreshPlus() {
  if (!LIVE || !apiSite() || !window.DB || !DB.myPlan || !DB.user) { paintPlan(); return; }
  try { PLAN = await DB.myPlan(); } catch (x) { PLAN = null; }
  if (PRICE === null) { try { const r = await fetch('/api/plus'); PRICE = r.ok ? await r.json() : false; } catch (x) { PRICE = false; } }
  restoreLock(); paintRefine();
  paintPlan();
}
function paintPlan() {
  const can = !!(PRICE && LIVE && window.DB && DB.user), price = TL.priceText(PRICE || null);
  $('#plusBox').hidden = !can || !!(PLAN && PLAN.paid); $('#lockOld').hidden = can; $('#plusPrice').textContent = price ? `(${price})` : '';
  const box = $('#prPlan'); if (!box) return; box.hidden = !can && !(PLAN && PLAN.customer);
  if (box.hidden) return;
  const v = TL.planView(PLAN), btn = v.action === 'upgrade' ? `<button class="btn go" type="button" data-plus>${PLAN && PLAN.customer ? 'Get Traveller Plus again' : 'Get Traveller Plus'}${price ? ' · ' + E(price) : ''}</button>` : v.action === 'manage' ? '<button class="btn" type="button" data-portal>Manage subscription</button>' : '';
  $('#prPlanBody').innerHTML = `<p><b>${E(v.title)}</b>${v.plus ? '<span class="pill hot">Plus</span>' : ''}</p><p class="meta" style="margin:6px 0 12px">${E(v.detail)}</p>${btn}`;
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-plus],[data-portal]'); if (!b || !window.DB) return;
  const portal = b.hasAttribute('data-portal'), msg = b.closest('#prPlan') ? $('#planMsg') : $('#plusMsg');
  const token = DB.token ? await DB.token() : null; if (!token) { location.hash = 'auth'; return; }
  b.disabled = true; msg.textContent = portal ? 'Opening your subscription…' : 'Taking you to secure checkout…';
  try {
    const r = await fetch('/api/plus?do=' + (portal ? 'portal' : 'checkout'), {method:'POST', headers:{Authorization:'Bearer ' + token}});
    const j = await r.json().catch(() => ({}));
    if (r.ok && /^https:\/\/(checkout|billing)\.stripe\.com\//.test(j.url || '')) { location.assign(j.url); return; }
    msg.textContent = j.error || 'That didn’t work. Try again in a minute.'; if (r.status === 409) refreshPlus();
  } catch (x) { msg.textContent = 'That didn’t work. Check your connection and try again.'; }
  b.disabled = false;
});
// Back from Stripe: the webhook may take a few seconds, so check a few times.
(function backFromStripe() {
  const q = new URLSearchParams(location.search), how = q.get('plus'); if (!how) return;
  history.replaceState(null, '', location.pathname + location.hash);
  if (how !== 'done') { setTimeout(() => toast('Checkout cancelled. You haven’t been charged.'), 800); return; }
  let n = 0; const tick = async () => { await refreshPlus(); if (PLAN && PLAN.paid) toast('Welcome to Traveller Plus! Your own lists are unlocked.'); else if (++n < 6) setTimeout(tick, 2500); else toast('Payment received. Your plan will show here in a minute.'); };
  setTimeout(tick, 1500);
})();
['dragenter','dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave','drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); if (ev === 'drop') readFile(e.dataTransfer.files[0]); }));
$('#backIt').onclick = async () => { await regenerate(trip); go('itinerary'); };
$('#submitVotes').onclick = async () => { const t = trip;
  if (LIVE && t.dbId && !t.isOwner) { const b = $('#submitVotes'); b.disabled = true;
    try { await syncMemberOptions(t); await DB.markPicked(t.dbId, true); t.myPicked = true; try { await DB.notify(t.dbId, [t.ownerId], 'picked'); } catch (x) { /* their list still shows you're done */ }
      toast(`Selection sent to ${(user(keyOf(t.ownerId)) || {}).n || 'the organiser'}`); } catch (x) { toast('That didn’t send. Try again.'); }
    renderPicks(); $('#submitVotes').focus(); return; }
  build(); if (LIVE) { await liveRegister(t); const ids = t.friends.filter(f => f.h && f.st !== 'guest').map(f => idOf(f.h)).filter(Boolean); try { await DB.notify(t.dbId, ids, 'built'); } catch (x) { /* members still see it when they open the trip */ } }
  else registerIt(); go('itinerary'); toast(t.friends.some(f => f.h) && LIVE ? 'Itinerary ready. Your group has been told.' : 'Itinerary ready'); };

/* ---------- everyone's flights: each person adds their own, all of the trip can see them ---------- */
const FL_MAX = 8; let flTick = 0;
const offOf = code => { const a = code && airOf(code); return a ? TL.utcOffsetGuess(a.lon) : 0; };
function flightRow(f) { const p = TL.flightProgress(f, Date.now(), {from:offOf(f.from_code), to:offOf(f.to_code)}), mine = keyOf(f.user_id) === SELF;
  const bar = p && p.state === 'flying' ? `<div class="flbar"><progress max="100" value="${p.pct}" aria-label="Flight progress">${p.pct}%</progress><span class="meta">${p.minsLeft >= 60 ? Math.floor(p.minsLeft / 60) + ' h ' : ''}${p.minsLeft % 60} min until arrival (estimate), ${p.pct}% of the way</span></div>` : p && p.state === 'landed' ? '<span class="meta">Landed</span>' : '';
  return `<li><span class="flt">${E(TL.flightLine(f))}</span>${mine ? `<button class="link" type="button" data-fldel="${E(f.id)}">Remove<span class="sr"> ${E(TL.flightLine(f))}</span></button>` : ''}${bar}</li>`; }
function renderFlightBox() { const box = $('#flightBox'), t = trip; if (!box) return; box.hidden = !t || !t.dbId; if (box.hidden) return;
  $('#ffAirs').innerHTML = $('#ffAirs').innerHTML || Object.values(AIRS).flat().map(a => `<option value="${E(a[0])}">${E(a[1])}</option>`).join('');
  const g = TL.flightsByPerson(t.mflights || [], members(), SELF, keyOf), mineN = ((g[0] && g[0].list) || []).length;
  box.innerHTML = `<h3 id="flH" class="eyebrow">Flights</h3>` + g.map(x => `<div class="flwho"><p><b>${E(whoName(x.who))}</b></p>${x.list.length ? `<ul class="fllist">${x.list.map(flightRow).join('')}</ul>` : '<p class="meta">No flights added</p>'}</div>`).join('') +
   (mineN >= FL_MAX ? `<p class="meta">You’ve added the most flights (${FL_MAX}).</p>` : `<button class="btn sm" type="button" id="flAdd">Add flight</button>`);
  clearTimeout(flTick); if ((t.mflights || []).some(f => { const p = TL.flightProgress(f, Date.now(), {from:offOf(f.from_code), to:offOf(f.to_code)}); return p && p.state === 'flying'; })) flTick = setTimeout(() => { if (trip === t && !$('#flDlg').open && location.hash === '#itinerary') renderFlightBox(); }, 60000); }
$('#flightBox').addEventListener('click', async e => { const t = trip;
  if (e.target.closest('#flAdd')) { $('#flForm').reset(); $('#ffMsg').textContent = 'Add both times to show a progress bar while you fly.'; $('#flDlg').showModal(); $('#ffFrom').focus(); return; }
  const d = e.target.closest('[data-fldel]'); if (!d) return;
  try { await DB.removeFlight(t.dbId, isNaN(+d.dataset.fldel) ? d.dataset.fldel : +d.dataset.fldel); t.mflights = (t.mflights || []).filter(f => String(f.id) !== d.dataset.fldel); renderFlightBox(); toast('Flight removed.'); } catch (x) { toast('Couldn’t remove that flight. Try again.'); } });
$('#ffCancel').onclick = () => $('#flDlg').close();
$('#flDlg').addEventListener('close', () => { const b = $('#flAdd'); if (b) b.focus(); });
$('#flForm').addEventListener('submit', async e => { e.preventDefault(); const t = trip, v = id => $('#' + id).value.trim(), msg = $('#ffMsg');
  const r = TL.cleanTripFlight({from:v('ffFrom'), to:v('ffTo'), flight:v('ffNo'), depDate:v('ffDD'), depTime:v('ffDT'), arrDate:v('ffAD'), arrTime:v('ffAT')});
  if (!r.ok) { msg.textContent = r.error; return; }
  try { const row = await DB.addFlight(t.dbId, {from:v('ffFrom'), to:v('ffTo'), flight:v('ffNo'), depDate:v('ffDD'), depTime:v('ffDT'), arrDate:v('ffAD'), arrTime:v('ffAT')}); (t.mflights = t.mflights || []).push(row); $('#flDlg').close(); renderFlightBox(); $('#flAdd') && $('#flAdd').focus(); toast('Flight added.'); }
  catch (x) { msg.textContent = x.message || 'Couldn’t save that flight. Try again.'; } });
/* ---------- where you're staying ---------- */
const STAY_OPTS = [['address','I have an address'],['area','I know the area'],['none','Not booked yet']];
const stayName = st => st.text && !/^https?:/i.test(st.text) ? st.text : 'where you’re staying';
const baseFor = (t, id) => { const st = (t.stays || {})[id]; return st && st.lat !== undefined ? {id:'base', lat:st.lat, lon:st.lon, name:stayName(st)} : null; };
// In group trips each person's days start from where they are staying (if they've said); the shared order still uses the trip's base.
const myBase = (t, id) => { if (groupStayMode(t)) { const r = ((t.mstays || {})[id] || {})[SELF]; if (r && typeof r.lat === 'number') return {id:'base', lat:r.lat, lon:r.lon, name:/^https?:/i.test(r.text) ? 'Where you’re staying' : TL.shortName(r.text)}; } return baseFor(t, id); };
const lockedOf = (t, days) => TL.lockedDays(days || t.days, t.times, DAYWIN);
// Routing never touches a locked day.
const routeDays = (t, days) => { const plan = TL.planStops(t.stops); return TL.restoreLocked(days, days.map((d, di) => TL.routeKeepRest(baseFor(t, plan[di] || t.stops[0].id), d)), lockedOf(t, days)); };
function renderStays() { const t = trip; t.stays = t.stays || {};
  $('#stayList').innerHTML = t.stops.map(s => { const c = C(s.id), id = s.id, st = t.stays[id] || {kind:'none', text:''}, k = st.kind;
    return `<fieldset class="stay"><legend class="lbl">${t.stops.length > 1 ? E(c.name) : 'In ' + E(c.name)}</legend><div class="seg">` +
      STAY_OPTS.map(([v,l]) => `<label><input type="radio" name="sk-${id}" value="${v}" data-stayk="${id}" ${k===v?'checked':''}> ${l}</label>`).join('') + '</div>' +
      (k === 'none' ? '<p class="hint">Once you’ve picked what to do, we’ll suggest the most central area for your plan and popular hotels there.</p>'
       : `<label for="sq-${id}" class="sr">${k==='address'?'Address or hotel name':'Area or neighbourhood'} in ${E(c.name)}</label><input id="sq-${id}" type="text" maxlength="120" data-staytext="${id}" value="${E(st.text||'')}" aria-describedby="sh-${id}" placeholder="${k==='address'?'Hotel name, street address or Google Maps link':'e.g. old town, or near the main station'}">` +
         `<p class="hint" id="sh-${id}">${st.label ? 'On the map: ' + E(st.label) : st.miss ? 'We couldn’t find that on the map. Try a fuller address or paste a Google Maps link.' : 'Only used to plan your days. It isn’t shown to other travellers.'}</p>`) + '</fieldset>'; }).join(''); }
$('#stayList').addEventListener('change', e => { const r = e.target.closest('[data-stayk]'); if (!r) return; const id = r.dataset.stayk, old = trip.stays[id] || {};
  trip.stays[id] = {kind:r.value, text: r.value === 'none' ? '' : old.text || ''}; if (r.value !== 'none' && old.lat !== undefined && old.kind !== 'none') Object.assign(trip.stays[id], {lat:old.lat, lon:old.lon, label:old.label});
  renderStays(); const inp = $('#sq-' + id); (inp || $(`[data-stayk="${id}"][value="${r.value}"]`)).focus(); });
$('#stayList').addEventListener('input', e => { const i = e.target.closest('[data-staytext]'); if (!i) return; const st = trip.stays[i.dataset.staytext];
  if (st) { st.text = i.value.slice(0, 120); delete st.lat; delete st.lon; delete st.label; delete st.miss; } });
// Finds the stay on the map: a pasted map link, then the address search (live site) or Claude (Claude version). Must be within 40 km of the city.
async function geocode(id, text) { const c = C(id), link = TL.coordsFromUrl(text); let got = link && TL.km(c, link) <= 40 ? {...link, label:'From your map link'} : null;
  try {
    if (!got && apiSite()) { const r = await fetch(`/api/stay?c=${encodeURIComponent(id)}&q=${encodeURIComponent(text)}`); if (r.ok) got = (await r.json()).found[0] || null; }
    else if (!got && SAMPLE) { const j = await SAMPLE.json(`Where is "${text}" in ${c.name}, ${c.country}? Reply with JSON only: {"lat":0,"lon":0,"label":"short name, area"}. If you are not sure where it is, reply {"lat":null}.`);
      if (j && typeof j.lat === 'number' && typeof j.lon === 'number' && TL.km(c, j) <= 40) got = {lat:j.lat, lon:j.lon, label:String(j.label || text).slice(0, 100) + ' (approximate)'}; }
  } catch (x) { got = null; }
  return got; }
async function locateStay(t, id) { const st = (t.stays || {})[id]; if (!st || st.kind === 'none' || !st.text || st.lat !== undefined) return false;
  const got = await geocode(id, st.text);
  if (t.stays[id] !== st) return false;
  if (got) { Object.assign(st, {lat:got.lat, lon:got.lon, label:got.label}); delete st.miss; } else st.miss = true;
  return !!got; }
function t_locateAll(t) { (t.stops || []).forEach(s => locateStay(t, s.id).then(ok => { if (!ok) return;
  if (t.days) t.days = routeDays(t, t.days); if (LIVE && t.dbId) queueSave(t);
  if (trip === t && location.hash === '#itinerary') renderDays(); if (trip === t && location.hash === '#new-details') renderStays(); })); }
const HOTELS = {};
function hotelsNear(id, b) { const key = `${id}:${b.lat.toFixed(3)},${b.lon.toFixed(3)}`;
  if (!HOTELS[key]) HOTELS[key] = apiSite() ? fetch(`/api/stay?c=${encodeURIComponent(id)}&lat=${b.lat.toFixed(3)}&lon=${b.lon.toFixed(3)}`).then(r => r.ok ? r.json() : {hotels:[]}).catch(() => ({hotels:[]})) : Promise.resolve({hotels:[]});
  return HOTELS[key]; }
// Group trips over a day: everyone says where they're staying. Shown only to people in the trip.
const groupStayMode = t => !!(LIVE && t.dbId && members().length > 1 && tripDays(t) > 1);
const whoName = h => { const u = USERS.find(x => x.h === h); return h === SELF ? 'You' : u ? u.n : trip && h === keyOf(trip.ownerId) ? 'The organiser' : 'A friend'; };
function groupStay(t, id) { const rows = (t.mstays || {})[id] || {};
  const g = TL.groupStays(members().map(h => { const r = rows[h]; return {h, who:whoName(h), text:r ? r.text : '', ...(r && typeof r.lat === 'number' ? {lat:r.lat, lon:r.lon} : {})}; }));
  g.rows = members().map(h => ({h, who:whoName(h), row:rows[h]})); return g; }
const midFor = (t, id) => { if (!groupStayMode(t)) return null; const g = groupStay(t, id); return g.known.length > 1 && g.spread ? g.mid : null; };
function distBits(x, id) { const t = trip; if (!groupStayMode(t) || typeof x.lat !== 'number') return ''; const g = groupStay(t, id); if (g.known.length < 2 || !g.spread) return '';
  return `<p class="dist" style="grid-column:2/4"><span class="sr">Distance from where each of you is staying: </span>${g.known.map(s => `${E(s.who)} ${TL.km(s, x).toFixed(1)} km`).join(' · ')}</p>`; }
let gsEdit = null;
function groupStayCard(t, id) { const c = C(id), g = groupStay(t, id), mine = (g.rows.find(r => r.h === SELF) || {}).row, editing = gsEdit === id || !mine, multi = t.stops.length > 1;
  const items = (t.days || []).flat(), near = g.mid && items.length ? items.reduce((b, x) => TL.km(g.mid, x) < TL.km(g.mid, b) ? x : b) : null;
  const gap = g.known.length > 1 ? Math.max(...g.known.flatMap(a => g.known.map(b => TL.km(a, b)))) : 0;
  return `<div class="staycard gstay" data-gstay="${id}"><p class="eyebrow">Where everyone’s staying${multi ? ' in ' + E(c.name) : ''}</p>
    <ul class="gslist">${g.rows.map(r => `<li>${av(r.who, r.h === SELF ? '#ffe4cc' : (user(r.h) || {}).c || '#e3e8f2')}<span>${E(r.who)}</span>${r.row ? `<b>${/^https?:/i.test(r.row.text) ? 'Map link' : E(TL.shortName(r.row.text))}</b>${typeof r.row.lat !== 'number' ? ' <span class="meta">(not on the map)</span>' : ''}` : '<span class="meta">Not added yet</span>'}${r.h === SELF && r.row && !editing ? `<button class="link" type="button" data-gsedit="${id}">Change<span class="sr"> where you’re staying</span></button>` : ''}</li>`).join('')}</ul>
    ${editing ? `<form class="gsform" data-gsform="${id}"><label for="gs-${id}">Where are you staying in ${E(c.name)}?</label><div class="row"><input id="gs-${id}" type="text" maxlength="120" required value="${E(mine ? mine.text : '')}" placeholder="Hotel name, address or Google Maps link" aria-describedby="gsm-${id}"><button class="btn go" type="submit" style="margin:0">Save</button>${mine ? `<button class="btn sm" type="button" data-gscancel="${id}" style="margin:0">Cancel</button>` : ''}</div><p class="hint" id="gsm-${id}" role="status">Only people in this trip can see it.</p></form>` : ''}
    ${g.known.length > 1 ? (g.spread ? `<p class="meta gsmid">You’re up to ${gap.toFixed(1)} km apart, so suggestions favour places near the middle${near ? `, around ${E(near.name)}` : ''}. Each stop shows how far it is for everyone, and your days start from where you’re staying.${t.isOwner ? ` <button class="link" type="button" data-gsmid="${id}">Start days from the middle</button>` : ''}</p>` : '<p class="meta gsmid">You’re all staying close together.</p>') : ''}</div>`; }
$('#stayBox').addEventListener('submit', async e => { const f = e.target.closest('[data-gsform]'); if (!f) return; e.preventDefault(); const t = trip, id = f.dataset.gsform, inp = f.querySelector('input'), msg = f.querySelector('.hint'), text = inp.value.trim().slice(0, 120);
  if (!text) { msg.textContent = 'Type where you’re staying.'; inp.focus(); return; }
  f.querySelector('[type=submit]').disabled = true; msg.textContent = 'Finding it on the map…';
  const pick = f._pick && f._pick.text === text ? f._pick : null; f._pick = null;
  const got = pick || await geocode(id, text), v = {text, ...(got ? {lat:got.lat, lon:got.lon, label:got.label} : {})};
  try { const row = await DB.setStay(t.dbId, id, v); ((t.mstays = t.mstays || {})[id] = t.mstays[id] || {})[SELF] = row; }
  catch (x) { f.querySelector('[type=submit]').disabled = false; msg.textContent = 'That didn’t save. Try again.'; return; }
  if (t.isOwner && got && !((t.stays || {})[id] || {}).lat) { t.stays = t.stays || {}; t.stays[id] = {kind:'address', text, lat:got.lat, lon:got.lon, label:got.label}; if (t.days) t.days = routeDays(t, t.days); queueSave(t); }
  gsEdit = null; location.hash === '#itinerary' ? renderDays() : renderOptions(); toast(got ? 'Saved. Your group can see where you’re staying.' : 'Saved, but we couldn’t find it on the map'); const n = $(`[data-gstay="${id}"]`); n && n.querySelector('button, input') && n.querySelector('button, input').focus(); });
document.addEventListener('click', e => { const b = e.target.closest('[data-gsedit],[data-gscancel],[data-gsmid]'); if (!b || !trip) return; const t = trip;
  if (b.dataset.gsedit) { gsEdit = b.dataset.gsedit; location.hash === '#itinerary' ? renderDays() : renderOptions(); const i = $('#gs-' + gsEdit); i && i.focus(); }
  else if (b.dataset.gscancel) { const id = b.dataset.gscancel; gsEdit = null; location.hash === '#itinerary' ? renderDays() : renderOptions(); const n = $(`[data-gsedit="${id}"]`); n && n.focus(); }
  else if (b.dataset.gsmid) { const id = b.dataset.gsmid, g = groupStay(t, id); if (!g.mid || !t.isOwner) return; t.stays = t.stays || {};
    t.stays[id] = {kind:'area', text:'The middle of everyone’s stays', lat:g.mid.lat, lon:g.mid.lon}; setDays(routeDays(t, t.days)); toast('Days now start from the middle of everyone’s stays'); } });
let stayEdit = null;
function renderStayBox() { const t = trip, plan = TL.planStops(t.stops);
  if (groupStayMode(t)) { // until someone in the group has a place on the map, also suggest the most central area and hotels
    $('#stayBox').innerHTML = t.stops.filter(s => s.nights > 0).map(s => groupStayCard(t, s.id) + (t.days && !groupStay(t, s.id).known.length ? staySuggest(t, s.id, '', true) : '')).join(''); hydrateStays(); return; }
  $('#stayBox').innerHTML = t.stops.filter(s => s.nights > 0 || (t.stays || {})[s.id]).map(s => { const id = s.id, c = C(id), st = (t.stays || {})[id] || {kind:'none'};
    if (stayEdit === id) return `<div class="staycard"><label for="se-${id}">Where are you staying in ${E(c.name)}?</label><input id="se-${id}" type="text" maxlength="120" value="${E(st.text||'')}" placeholder="Hotel name, address, area or Google Maps link">
      <div style="display:flex;gap:8px;margin-top:8px"><button class="btn go" type="button" data-staysave="${id}" style="margin:0">Save</button><button class="btn sm" type="button" data-staycancel style="margin:0">Cancel</button></div><p class="err" id="se-msg" role="status"></p></div>`;
    if (st.lat !== undefined) { const nm = /^https?:/i.test(st.text || '') ? 'Your map link' : TL.shortName(st.text || st.label), sub = st.label && !/^(Hotel|From your map link)$/i.test(st.label) && st.label !== st.text ? st.label : '';
      return `<div class="staycard sb"><span class="sbi" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" fill="currentColor"/></svg></span><div><p class="eyebrow">Staying${t.stops.length > 1 ? ' in ' + E(c.name) : ''}</p><b>${E(nm)}</b>${sub ? `<span class="meta"> · ${E(sub)}</span>` : ''}</div><button class="link" type="button" data-staych="${id}">Change<span class="sr"> where you’re staying in ${E(c.name)}</span></button></div>`; }
    return staySuggest(t, id, st.kind !== 'none' && st.text ? ` We couldn’t find “${E(st.text)}” on the map.` : '', false); }).join(''); hydrateStays(); }
// "Where to stay": the most central spot for a stop's plan, with nearby hotels. For groups, picking a hotel saves it as where you're staying.
function staySuggest(t, id, missed, group) { const c = C(id), plan = TL.planStops(t.stops), items = t.days.filter((d, di) => (plan[di] || t.stops[0].id) === id).flat(), best = TL.bestBase(items);
    if (!best) return '';
    return `<div class="staycard sv" data-best="${id}"${group ? ' data-group' : ''}><svg class="pmap" viewBox="0 0 220 150" role="img" aria-label="Map of your plan in ${E(c.name)}: ${items.length} places and the suggested area to stay"></svg>
      <div><p class="eyebrow">Where to stay${t.stops.length > 1 ? ' in ' + E(c.name) : ''}</p><h3 data-area-h>Near ${E(best.near)}</h3>
      <p class="meta" style="margin:0" data-sub>The most central spot for ${group ? 'the group’s' : 'your'} plan.${missed}${group ? ' Pick a hotel to say it’s where you’re staying.' : ''}</p>
      <div class="hchips" data-hotels></div>
      <div class="svact">${group ? '' : `<button class="btn sm go" type="button" data-stayuse="${id}" style="margin:0">Plan from here</button><button class="link" type="button" data-staych="${id}">I’ve booked somewhere</button>`}
      <a class="link" href="https://www.google.com/maps/search/hotels/@${best.lat.toFixed(4)},${best.lon.toFixed(4)},15z" target="_blank" rel="noopener noreferrer">More hotels${NEWTAB}</a></div></div></div>`; }
function hydrateStays() { const plan = TL.planStops(trip.stops);
  $$('#stayBox [data-best]').forEach(card => { const id = card.dataset.best, items = trip.days.filter((d, di) => (plan[di] || trip.stops[0].id) === id).flat(), best = TL.bestBase(items);
    drawPlan(card, items, best, []);
    hotelsNear(id, best).then(j => { if (!card.isConnected) return; const hs = (j.hotels || []).slice(0, 4); card._hotels = hs;
      if (j.area) { card.querySelector('[data-area-h]').textContent = j.area; card.querySelector('[data-sub]').textContent = card.hasAttribute('data-group') ? `The most central spot for the group’s plan, near ${best.near}. Pick a hotel to say it’s where you’re staying.` : `The most central spot for your plan, near ${best.near}.`; }
      card.querySelector('[data-hotels]').innerHTML = hs.map((h, i) => `<button class="hchip" type="button" data-hotel="${id}:${i}" aria-label="Stay at ${E(h.name)}"><span class="hn" aria-hidden="true">${i+1}</span><span class="t">${E(TL.shortName(h.name))}</span></button>`).join('');
      drawPlan(card, items, best, hs); }); }); }
// The plan map: your places as coloured dots, the suggested area as a soft circle with a house, hotels as numbered markers.
function drawPlan(card, items, best, hotels) { const pts = TL.project([...items, best, ...hotels], 220, 150, 18), n = items.length, b = pts[n];
  card.querySelector('.pmap').innerHTML = `<circle cx="${b.x}" cy="${b.y}" r="22" fill="#0b7a7c" opacity=".12"/>` +
    items.map((x, i) => `<circle cx="${pts[i].x}" cy="${pts[i].y}" r="4.5" fill="${KCOL[x.kind] || '#999'}" stroke="#fff" stroke-width="1.5"><title>${E(x.name)}</title></circle>`).join('') +
    hotels.map((h, i) => { const p = pts[n + 1 + i]; return `<g><title>${E(h.name)}</title><circle cx="${p.x}" cy="${p.y}" r="7" fill="#1e2b2f"/><text x="${p.x}" y="${p.y + 3.5}" text-anchor="middle" font-size="9" font-weight="700" fill="#fff">${i+1}</text></g>`; }).join('') +
    `<g><title>Suggested area</title><circle cx="${b.x}" cy="${b.y}" r="9" fill="#0b7a7c" stroke="#fff" stroke-width="2"/><path d="M${b.x-4} ${b.y+3}v-3.5l4-3.5 4 3.5v3.5z" fill="#fff"/></g>`; }
$('#stayBox').addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return; const t = trip;
  const replan = (id, msg) => { setDays(routeDays(t, t.days)); toast(msg); };
  if (b.dataset.staych) { stayEdit = b.dataset.staych; renderStayBox(); $('#se-' + stayEdit).focus(); return; }
  if (b.dataset.staycancel !== undefined) { const id = stayEdit; stayEdit = null; renderStayBox(); const f = $(`[data-staych="${id}"]`); f && f.focus(); return; }
  if (b.dataset.staysave) { const id = b.dataset.staysave, text = $('#se-' + id).value.trim().slice(0, 120);
    if (!text) { $('#se-msg').textContent = 'Type where you’re staying, or press Cancel.'; return; }
    t.stays[id] = {kind:'address', text}; b.disabled = true; $('#se-msg').textContent = 'Finding it on the map…';
    const ok = await locateStay(t, id); stayEdit = null;
    if (ok) replan(id, 'Days now start from where you’re staying'); else { renderDays(); toast('Couldn’t find that on the map'); }
    if (LIVE) queueSave(t); return; }
  if (b.dataset.stayuse) { const id = b.dataset.stayuse, plan = TL.planStops(t.stops), best = TL.bestBase(t.days.filter((d, di) => (plan[di] || t.stops[0].id) === id).flat()),
      area = (b.closest('.staycard').querySelector('[data-area-h]').textContent || '').replace(/^Near .*/, '');
    t.stays[id] = {kind:'area', text:`Near ${best.near}${area ? ', ' + area : ''}`, lat:best.lat, lon:best.lon}; replan(id, 'Planning from the most central area'); return; }
  if (b.dataset.hotel) { const [id, i] = b.dataset.hotel.split(':'), card = b.closest('.staycard'), h = (card._hotels || [])[+i]; if (!h) return;
    if (card.hasAttribute('data-group')) { const f = $(`[data-gsform="${id}"]`); if (!f) return; f.querySelector('input').value = h.name; f._pick = {text:h.name, lat:h.lat, lon:h.lon, label:h.note || h.name}; f.requestSubmit(); return; }
    t.stays[id] = {kind:'address', text:h.name, lat:h.lat, lon:h.lon, label:h.note || h.name}; replan(id, `Days now start from ${h.name}`); } });

/* ---------- itinerary ---------- */
function build(keepRemoved) { const t = trip, ids = t.options.filter(o => !o.extra).map(o => o.id), removed = keepRemoved ? (t.removed || []) : [];
  // Rebuilding keeps locked and rest days as they are and puts rest stops back after the stop they followed; only the picks fill the rest.
  const old = t.days && t.days.length === TL.planStops(t.stops).length ? t.days : null, p = old ? TL.replanSplit(old, t.times, DAYWIN, dayCaps(t)) : null, lock = new Set(p ? p.locked.flatMap((l, i) => l ? [i] : []) : []);
  const kept = p ? new Set([...TL.keptOnLocked(old, p.locked), ...p.pinned]) : new Set(), top = TL.choosePicks(TL.tally(ids, t.votes), quota(), members().length).map(id => t.options.find(o => o.id === id)).filter(o => o && !removed.includes(o.id) && !kept.has(o.id));
  const planned = routeDays(t, TL.withWorkshops(openOnly(t, TL.buildStops(top.length ? top : t.options.slice(0, quota()).filter(o => !kept.has(o.id)), t.stops, p ? p.caps : dayCaps(t)), lock), t.options, wsChosen(t), removed));
  t.hist = []; t.removed = removed; t.sig = TL.voteSig(t.options, t.votes); const shed = shedDays(t, p ? TL.joinRest(planned, p, old) : planned, p ? p.locked : []); t.days = withMeals(t, shed.days, p ? p.locked : undefined); }
// Lunch and dinner are placed among the places already in the day (a chosen food stop becomes lunch or dinner). Nothing the group didn't pick is ever added.
function withMeals(t, days, skip) { const wds = weekdaysOf({ days, start: t.start }), plan = TL.planStops(t.stops);
  return TL.ensureMeals(days, [], { skip, openOf: (x, di) => { const w = realSpot(x) && isFinite(x.lat) ? weekOf(x, plan[di] || t.stops[0].id) : null; return w ? w[wds[di]] : undefined; } }).days; }
// A day that would run 45+ minutes past its hours gives stops to other days of the same city (not locked or past days, not stops you timed).
function shedDays(t, days, locked) { const plan = TL.planStops(t.stops), wds = weekdaysOf({ days, start: t.start }), cid = di => plan[di] || t.stops[0].id, start = parseDate(t.start);
  return TL.shedOverrun(days, { bases: days.map((_, di) => baseFor(t, cid(di))), wins: days.map((_, di) => (t.times && t.times.d[di]) || DAYWIN), plan: days.map((_, di) => cid(di)),
    mode: t.mode, timesI: (t.times && t.times.i) || {}, locked, frozen: days.map((_, di) => addDays(start, di) < today),
    canGo: (x, di) => { const w = realSpot(x) && isFinite(x.lat) ? weekOf(x, cid(di)) : null, o = w ? w[wds[di]] : undefined; return !(Array.isArray(o) && !o.length); } }); }
const movedNote = n => n ? ` ${n} stop${n > 1 ? 's were' : ' was'} moved off a day that ran too long.` : '';
// Stops closed on their planned day move to the nearest day they're open (only within the same city), using hours already loaded.
function openOnly(t, days, locked) { const plan = TL.planStops(t.stops), wds = days.map((_, di) => addDays(parseDate(t.start), di).getDay());
  return t.stops.reduce((acc, s) => { const idx = days.map((_, di) => (plan[di] || t.stops[0].id) === s.id && !(locked && locked.has(di)) ? di : -1).filter(di => di >= 0);
    const sub = idx.map(di => acc[di]), moved = TL.openDays(sub, x => weekOf(x, s.id), idx.map(di => wds[di]));
    return moved === sub ? acc : acc.map((d, di) => idx.includes(di) ? moved[idx.indexOf(di)] : d); }, days); }
const isMember = t => !!(LIVE && t.dbId && !t.isOwner);
// Group trips: when anyone has changed the options or votes since the itinerary was made, rebuild it from the latest picks,
// save it for everyone (members through member_set_days), and tell the rest of the group.
const otherMemberIds = t => [t.ownerId, ...t.friends.filter(f => f.st === 'in' && f.h).map(f => idOf(f.h))].filter(id => id && id !== (DB.user || {}).id);
async function regenerate(t) { if (window.DB && DB.offline) return false; if (!t || !t.days || !t.days.length || !t.dbId || members().length < 2) return false;
  if (TL.voteSig(t.options, t.votes) === t.sig) return false;
  build(true);
  try { if (isMember(t)) await DB.setDays(t.dbId, TL.packDays(t.days), t.sig); else await saveNow(t); await DB.notify(t.dbId, otherMemberIds(t), 'updated'); }
  catch (x) { toast('The itinerary was rebuilt here but didn’t save. Try again.'); return true; }
  toast('Itinerary rebuilt with the group’s latest picks. Everyone has been told.'); return true; }
// Group trips: anything at least half the group voted for joins the itinerary (unless the owner took it out).
function syncMajority(t, quiet) { const a = syncMajority0(t, quiet), b = syncWorkshops(t); return a || b; }
function syncMajority0(t, quiet) { if (window.DB && DB.offline) return false; if (!t.days || !t.days.length || isMember(t)) return false; const size = members().length; if (size < 2) return false;
  const must = TL.tally(t.options.filter(o => !o.extra).map(o => o.id), t.votes).filter(r => TL.majority(r.count, size)).map(r => t.options.find(o => o.id === r.id)).filter(Boolean);
  const r = TL.addMissing(t.days, must, t.removed, lockedOf(t)); if (!r.added.length) return false;
  t.hist = t.hist || []; t.hist.push(t.days); t.days = r.days; if (LIVE) queueSave(t);
  if (!quiet) toast(`Added ${r.added.map(o => o.name).join(', ')} to the itinerary. Half the group voted for ${r.added.length > 1 ? 'them' : 'it'}.`); return true; }
// Members can move stops (saved through member_move_days, which only accepts moves); adding or removing needs the organiser.
let moveTimer = null;
function memberMove(t) { clearTimeout(moveTimer); moveTimer = setTimeout(async () => { const order = t.days.map(d => d.map(x => x.id));
  try { await DB.moveDays(t.dbId, order); told(t, TL.editNote('moved')); } catch (x) { toast(/changed/.test(x.message || '') ? 'The itinerary changed. Reload to see the latest.' : 'That move didn’t save. Try again.'); } }, 700); }
function setDays(d) { if (isMember(trip)) { const add = TL.addedOnly(trip.days, d); if (!add) { toast('Ask the organiser to remove stops'); return; }
    const t = trip; t.hist.push(t.days); t.days = d; renderDays();
    if (!add.length) { memberMove(t); return; }
    DB.editDays(t.dbId, TL.packDays(d)).then(() => told(t, add.map(x => TL.editNote('added', x.name, x.day + 1)).join('; '))).catch(x => toast(/changed/.test(x.message || '') ? 'The itinerary changed. Reload to see the latest.' : 'That didn’t save. Try again.')); return; }
  if (LIVE && !trip.isOwner) { toast('Only the person who created the trip can change the itinerary'); return; } trip.hist.push(trip.days); trip.days = d; renderDays(); if (LIVE) queueSave(trip); }
/* ---------- best source for each job: APIs first, Claude last ---------- */
// Travel times: /api/route (Mapbox for walk, cycle, car; Google Routes, then Geoapify, for public transport, with the lines to take). Estimates only while loading or if both fail.
const ROUTES = {}, DETAILS = {}, FARES_CITY = {};
let redrawSoon = 0;
function redrawDays() { clearTimeout(redrawSoon); redrawSoon = setTimeout(() => { if (!trip || !trip.days || location.hash !== '#itinerary') return;
  const a = document.activeElement, leg = a && a.dataset && a.dataset.leg, sum = a && a.closest && a.closest('.item') && a.tagName === 'SUMMARY' ? a.closest('.item').dataset.id : null;
  renderDays(); const back = leg ? $(`select.lm[data-leg="${CSS.escape(leg)}"]`) : sum ? $(`.item[data-id="${CSS.escape(sum)}"] summary`) : null; back && back.focus(); }, 120); }
function routesFor(cid, seq, modes) { const out = {}; if (!apiSite() || seq.length < 2 || seq.length > 12) return out;
  const pts = seq.map(p => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).join('|');
  modes.forEach(m => { const k = `${cid}|${m}|${pts}`;
    if (ROUTES[k] && ROUTES[k].legs) out[m] = ROUTES[k];
    else if (!ROUTES[k]) { ROUTES[k] = 'loading';
      fetch(`/api/route?c=${encodeURIComponent(cid)}&m=${m}&p=${encodeURIComponent(pts)}`).then(r => r.ok ? r.json() : null).catch(() => null)
        .then(j => { ROUTES[k] = j && Array.isArray(j.legs) && j.legs.length === seq.length - 1 ? j : 'failed'; if (ROUTES[k] !== 'failed') redrawDays(); }); } });
  return out; }
// Fares: no API publishes them, so the live site uses price levels by country. The Claude version asks Claude once per city.
function faresFor(cid) { if (FARES_CITY[cid]) return FARES_CITY[cid];
  try { const f = TL.cleanFares(JSON.parse(localStorage.getItem('traveller-fares-' + cid))); if (f) return FARES_CITY[cid] = f; } catch (x) {}
  if (!apiSite() && SAMPLE && !FARES_CITY[cid + ':asked']) { FARES_CITY[cid + ':asked'] = 1; const c = C(cid);
    SAMPLE.json(`What do these cost in ${c.name}, ${c.country} now, converted to British pounds? Use official tariffs where you know them. Reply with JSON only: {"taxiStart":0,"taxiPerKm":0,"transit":0,"bike":0} where transit is one single public transport ticket and bike is one bike-share ride under 30 minutes.`)
      .then(j => { const f = TL.cleanFares(j); if (!f) return; FARES_CITY[cid] = f; try { localStorage.setItem('traveller-fares-' + cid, JSON.stringify({taxiStart:f[0], taxiPerKm:f[1], transit:f[2], bike:f[3]})); } catch (x) {} redrawDays(); }, () => {}); }
  return TL.priceTier(C(cid).country); }
// Details (website, opening hours) from Geoapify / OpenStreetMap, for places with real coordinates and no website yet.
// Places people usually book ahead: their own site is read for a Book link.
const BOOKABLE = new Set(['workshop', 'activity', 'sight', 'beauty', 'food']);
const realSpot = o => TL.realCoords(o);
const detKey = (o, cid) => `${cid}|${o.name}|${o.lat.toFixed(4)},${o.lon.toFixed(4)}`;
// Opening hours we already have for a place, without asking the server (cards on the options page).
// Cards ask for their hours as they appear (a few at a time), then show them in place when they arrive.
const hoursLine = h => h ? `<p class="hrs">${ico('clock')}<span class="sr">${T('opt.hours')} </span>${E(h)}</p>` : '';
function paintCardHours(o) { const c = document.querySelector(`[data-ocard="${CSS.escape(o.id)}"]`), h = knownHours(o); if (!c || !h || c.querySelector('.hrs')) return;
  const at = c.querySelector('.oblurb'); if (at) at.insertAdjacentHTML('afterend', hoursLine(h)); }
// Hours are asked for as each card scrolls near the screen (every card, not just the first few); without IntersectionObserver the first 12.
let HOURS_IO = null;
function warmHours(list) { const by = new Map(list.filter(o => realSpot(o) && isFinite(o.lat) && isFinite(o.lon)).map(o => [o.id, o]));
  if (HOURS_IO) HOURS_IO.disconnect();
  if (typeof IntersectionObserver === 'undefined') { [...by.values()].slice(0, 12).forEach(o => detailsFor(o, cityOf(o).id)); return; }
  HOURS_IO = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; HOURS_IO.unobserve(e.target); const o = by.get(e.target.dataset.ocard); if (o) detailsFor(o, cityOf(o).id); }), { rootMargin: '300px' });
  document.querySelectorAll('[data-ocard]').forEach(c => { if (by.has(c.dataset.ocard)) HOURS_IO.observe(c); }); }
const knownHours = o => { if (!realSpot(o) || !isFinite(o.lat) || !isFinite(o.lon)) return ''; const d = DETAILS[detKey(o, cityOf(o).id)]; return d && d.hours ? TL.hoursShort(TL.parseHours(d.hours)) : ''; };
function detailsFor(o, cid) { if (!apiSite() || !realSpot(o)) return null; const k = detKey(o, cid);
  if (DETAILS[k] === undefined) { DETAILS[k] = null;
    fetch(`/api/details?c=${encodeURIComponent(cid)}&lat=${o.lat.toFixed(4)}&lon=${o.lon.toFixed(4)}&n=${encodeURIComponent(o.name)}${BOOKABLE.has(o.kind) ? '&b=1' : ''}`).then(r => r.ok ? r.json() : {}).catch(() => ({}))
      .then(j => { DETAILS[k] = j || {}; if (j && (j.website || j.hours || j.book)) { if (j.website && !(o.source && /^(Official site|Website|Your link)/.test(o.source[0]))) o.web = j.website; if (j.book && !o.book) o.book = j.book; if (j.hours) hoursArrived(); paintCardHours(o); redrawDays(); paintOptDlg(); } }); }
// Hours that arrive after the plan was made: a stop that's closed on its day moves to the nearest day it's open,
// unless you've already rearranged the days yourself (then the clash note offers the move instead).
function hoursArrived() { const t = trip; if (!t || !t.days || isMember(t) || (t.hist && t.hist.length) || t.phase === 'past') return;
  const lk = lockedOf(t), d2 = openOnly(t, t.days, new Set(lk.flatMap((l, i) => l ? [i] : []))); if (d2 === t.days) return; t.days = routeDays(t, d2); if (LIVE && t.dbId) queueSave(t); toast('Moved a place to a day it’s open'); }
  return DETAILS[k]; }
// A place's week of opening hours (from its details), or null while unknown.
const weekOf = (o, cid) => { const d = detailsFor(o, cid || cityOfItem(o).id); return d && d.hours ? TL.parseHours(d.hours) : null; };
const weekdaysOf = t => t.days.map((_, di) => addDays(parseDate(t.start), di).getDay());
const WDAY = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
// Under a stop's time: a clash with its opening hours, and for a closed day, a one-tap move to the nearest day it's open.
function hoursClash(sl, week, di, wds) { if (!sl.hours) return '';
  if (sl.hours === 'closed') { const j = wds.map((w, k) => k !== di && week[w].length ? k : -1).filter(k => k >= 0).sort((a, b) => Math.abs(a - di) - Math.abs(b - di))[0];
    return `<span class="hclash tight">Closed on ${WDAY[wds[di]]}${j != null ? ` <button type="button" class="link hmv" data-mv="${j},99">Move to day ${j + 1}</button>` : ''}</span>`; }
  return `<span class="hclash tight">${sl.hours === 'notOpen' ? `Not open then${sl.opens != null ? `, opens ${hm(sl.opens % 1440)}` : ''}` : `Closes at ${hm(sl.closes % 1440)}, before you’re done`}</span>`; }
const hoursBit = (o, cid) => { const d = detailsFor(o, cid); return d && d.hours ? `<span class="meta" style="grid-column:2/4">Hours: ${E(d.hours)}</span>` : ''; };
/* ---------- who's going to each stop ---------- */
const asked = id => ((trip.removals || {})[id] || []);
function askBits(x, t) { const who = asked(x.id); if (!who.length) return '';
  const nm = h => h === SELF ? 'You' : (user(h) || {}).n || 'Someone', names = who.map(nm).map(E).join(', ');
  if (isMember(t)) return `<p class="askrm" style="grid-column:2/4">${names} asked to remove this. Waiting for the organiser.</p>`;
  return `<div class="askrm" role="group" aria-label="Removal request for ${E(x.name)}" style="grid-column:2/4"><p>${names} asked to remove this.</p><button class="btn sm" type="button" data-rmok>Remove it</button> <button class="btn sm" type="button" data-rmkeep>Keep it</button></div>`; }
function goingBits(x) { const m = members(); if (m.length < 2 && !trip.friends.length && !(trip.people > 1)) return ''; const g = (trip.going || {})[x.id] || {}, mine = g[SELF];
  const yes = m.filter(h => g[h] === true), no = m.filter(h => g[h] === false), nm = h => h === SELF ? 'You' : (user(h) || {}).n || h;
  return `<div class="rsvp" role="group" aria-label="Are you going to ${E(x.name)}?"><button type="button" data-go="${E(x.id)}" data-v="1" aria-pressed="${mine === true}">Going</button><button type="button" class="no" data-go="${E(x.id)}" data-v="0" aria-pressed="${mine === false}">Not going</button>` +
    (yes.length ? `<span class="avs" aria-hidden="true">${yes.slice(0, 4).map(h => h === SELF ? av(ME.name, '#ffe4cc') : av(nm(h), (user(h) || {}).c || '#e3e8f2')).join('')}</span>` : '') +
    `<span class="meta">${yes.length ? `${yes.length} going${yes.length <= 3 ? ': ' + yes.map(nm).map(E).join(', ') : ''}` : 'No one yet'}${no.length ? ` · ${no.length} not` : ''}</span></div>`; }
async function setGoing(id, yes) { const g = (trip.going = trip.going || {})[id] = trip.going[id] || {}, before = g[SELF], v = before === yes ? null : yes;
  if (v === null) delete g[SELF]; else g[SELF] = v;
  const redraw = () => { renderDays(); const b = $(`[data-go="${CSS.escape(id)}"][data-v="${yes ? 1 : 0}"]`); b && b.focus(); }; redraw();
  if (LIVE && trip.dbId) try { await DB.setGoing(trip.dbId, id, v); } catch (x) { if (before === undefined) delete g[SELF]; else g[SELF] = before; redraw(); toast('That didn’t save. Try again.'); } }
const LEG_MODES = ['walk','cycle','transit','car'].map(k => tPair(k, 'leg.' + k));
$('#days').addEventListener('change', e => { const sel = e.target.closest('select.lm'); if (!sel) return; const key = sel.dataset.leg;
  trip.legModes = trip.legModes || {}; trip.legModes[key] = sel.value; renderDays(); if (LIVE) queueSave(trip);
  const again = $(`select.lm[data-leg="${CSS.escape(key)}"]`); again && again.focus(); });
function renderDays() { renderFlightBox(); steps(); itBanner(); paintDueCheckins(); trip.stops.forEach(s => { loadAwards(s.id); loadPlaceInfo(s.id); loadFoodPrices(s.id); }); $('#itDel').hidden = !trip.dbId || (LIVE && !trip.isOwner); $('#itLeave').hidden = !isMember(trip); $('#itPeople').hidden = !LIVE || !trip.dbId || !trip.isOwner; const started = parseDate(trip.start) <= today && (!LIVE || inTripMe(trip)); const t = trip, start = parseDate(t.start), used = new Set(t.days.flat().map(x => x.id));
  const plan = TL.planStops(t.stops), multi = t.stops.length > 1;
  $('#h-it').textContent = `${t.stops.map(s => C(s.id).name).join(' → ')}${t.nights ? ', ' + TL.lengthText(t.nights) : ' day trip'}`;
  $('#itMode').innerHTML = MODES.map(([k,l]) => `<option value="${k}" ${k===t.mode?'selected':''}>${T('mode.upTo', {mode:l, km:t.maxKm})}</option>`).join('');
  $('#undo').disabled = !t.hist.length;
  renderStayBox();
  let anyReal = false, spendAll = 0; const tier0 = tripTier(t);
  const fl = t.flights || {}, arrA = fl.arr && airOf(fl.arr.code), depA = fl.dep && airOf(fl.dep.code), lastDay = t.days.length - 1;
  $('#days').innerHTML = t.days.map((d,di) => { const cid = plan[di] || t.stops[0].id, base = myBase(t, cid), fares = faresFor(cid); const win = (t.times && t.times.d[di]) || DAYWIN; let mins = win[0], tMins = 0, tCost = 0;
    const inA = di === 0 && arrA ? {id:'air', lat:arrA.lat, lon:arrA.lon, name:`${arrA.name} airport`} : null, outA = di === lastDay && depA ? {id:'air', lat:depA.lat, lon:depA.lon, name:`${depA.name} airport`} : null;
    const from0 = inA || base, landed = inA && TL.arrivalStart(fl.arr.time); if (landed != null && landed !== undefined && inA) mins = Math.max(mins, landed - 45);
    const legFrom = (from, x, key) => { const mode = (t.legModes || {})[key] || t.mode; return {...TL.leg(from, x, mode, fares), key, mode, from: from.name}; };
    const est = d.map((x, i) => { const from = i ? d[i-1] : from0; if (!from) return null; return legFrom(from, x, `${i ? from.id : from0.id === 'air' ? 'air' : 'base'}>${x.id}`); });
    const tail = outA ? (d.length ? legFrom(d[d.length-1], outA, `${d[d.length-1].id}>air`) : from0 && from0 !== outA ? legFrom(from0, outA, `${from0.id === 'air' ? 'air' : 'base'}>air`) : null)
      : inA && !d.length && base ? legFrom(inA, base, 'air>base') : null;
    if (tail) est.push(tail);
    const seq = [...(from0 ? [from0] : []), ...d, ...(tail ? [outA || base] : [])], real = TL.realLegs(est.filter(Boolean), routesFor(cid, seq, [...new Set(est.filter(Boolean).map(l => l.mode))]));
    let ri = 0; const lg = est.map(l => { if (!l) return null; const r = real[ri++], cost = TL.legCost(r.km, r.mode, fares); tMins += r.mins; tCost += cost; anyReal = anyReal || r.real;
      return {...l, km: r.km, mins: r.mins, cost, real: r.real, via: TL.viaText(r.via), over: r.km > t.maxKm && !/(^|>)air/.test(l.key)}; });
    const tl = tail ? lg.pop() : null, legRow = (l, to) => `<li class="leg cmp${l.over?' over':''}"><select class="lm" data-leg="${E(l.key)}" aria-label="${E(T('leg.aria', {from:l.from, to:to}))}">${LEG_MODES.map(([k,n]) => `<option value="${k}" ${k===l.mode?'selected':''}>${n}</option>`).join('')}</select><span>${l.real ? '' : '~'}${T('time.min', {n:l.mins})} · ${CT(l.cost)}${l.over ? ` · ${T('leg.over', {km:l.km.toFixed(1)})}` : ''}${l.via ? `<span class="via" title="${E(l.via)}">${E(l.via)}</span>` : ''}</span></li>`;
    const leaveBy = outA && fl.dep.time ? TL.departureEnd(fl.dep.time) + 45 - (tl ? tl.mins : 0) : null;
    const wds = weekdaysOf(t), weeks = d.map(x => TL.isRest(x) ? null : weekOf(x, cid)), meals = TL.mealOf(d, (x, i) => weeks[i] ? weeks[i][wds[di]] : undefined), tms = TL.dayTimes(lg.map(l => l ? l.mins : 0), d.map((x, i) => ({...(TL.isRest(x) ? {dur:120} : {}), ...((t.times && t.times.i[x.id]) || {}), ...(weeks[i] ? {open: weeks[i][wds[di]]} : {}), ...(meals[i] ? {meal: meals[i]} : {})})), mins, win[1], tl ? tl.mins : 0, landed != null), canT = canTime(t);
    return `<section class="day" data-day="${di}" aria-labelledby="dh${di}"><h3 class="dh" id="dh${di}"><span class="dn">${T('day.n', {n:di+1})}</span> <span class="dd">${dayStr(addDays(start,di))}${multi && plan[di] ? ` · ${E(C(plan[di]).name)}` : ''}</span></h3>` +
     `<div class="dtools">${canLock(t) ? `<button class="chipb lk" type="button" data-lock="${di}" aria-pressed="${!!(t.times && t.times.k && t.times.k.includes(di))}" aria-label="${E(T('day.lockAria', {n:di+1}))}">${ico('lock')}${T(t.times && t.times.k && t.times.k.includes(di) ? 'day.locked' : 'day.lock')}</button>` : ''}${canT ? `<button class="chipb dr" type="button" data-dr="${di}" aria-label="${E(T('day.hoursAria', {n:di+1, from:hm(win[0]), to:hm(win[1])}))}">${ico('clock')}${hm(win[0])}–${hm(win[1])}</button>` : ''}${canCheckin(t, di) ? `<button class="chipb ci" type="button" data-ci="${di}">${ico('check')}${checksOf(t).some(c => c.day === di) ? T('day.editCheckin') : T('day.checkin')}<span class="sr"> ${T('day.forDay', {n:di+1})}</span></button>` : ''}` +
     ((sp => { spendAll += sp; return `<p class="dsum">${d.length > 1 || base ? `<span>${ico('route')}${T('time.min', {n:tMins})}<span class="sr"> ${T('day.travelling')}</span></span>` : ''}<span>${ico('coin')}~${M(sp)}<span class="sr"> ${T('price.plain')}</span></span></p></div>`; })(TL.daySpend(d.map(withPaid), TL.priceTier(C(cid).country)) + tCost)) +
     (tms.over && d.length ? `<p class="meta tight" style="margin:-4px 0 8px">${T('day.runs', {end:hm(tms.end % 1440), limit:hm(win[1])})}</p>` : '') + '<ol>' +
     (inA ? `<li class="base air"><span aria-hidden="true">✈</span><span class="bn">${E(T(fl.arr.time ? 'day.landAt' : 'day.land', {name:arrA.name, code:arrA.code, time:fl.arr.time || ''}))}${fl.arr.flight ? ' · ' + E(fl.arr.flight) : ''}</span></li>`
       : base && d.length ? `<li class="base"><span aria-hidden="true">⌂</span><span class="bn">${E(T('day.start', {name:base.name}))}</span></li>` : '') +
     d.map((x,i) => { const l = lg[i], sl = tms.slots[i], time = `${hm(sl.start % 1440)}–${hm(sl.end % 1440)}`, tightTxt = sl.tight ? T('item.tightTxt', {time:hm(Math.ceil(sl.arrive / 5) * 5 % 1440)}) : '', clash = weeks[i] ? hoursClash(sl, weeks[i], di, wds) : '';
      const lr = (l ? `<li class="leg cmp${l.over?' over':''}"><select class="lm" data-leg="${E(l.key)}" aria-label="${E(T('leg.aria', {from:l.from, to:x.name}))}">${LEG_MODES.map(([k,n]) => `<option value="${k}" ${k===l.mode?'selected':''}>${n}</option>`).join('')}</select><span>${l.real ? '' : '~'}${T('time.min', {n:l.mins})} · ${CT(l.cost)}${l.over ? ` · ${T('leg.over', {km:l.km.toFixed(1)})}` : ''}${l.via ? `<span class="via" title="${E(l.via)}">${E(l.via)}</span>` : ''}</span></li>` : '');
      const open = OPEN.has(x.id), xid = `xp-${di}-${i}`;
      return lr + `<li class="item cmp${TL.isOptional(t.times, x.id) ? ' optl' : ''}" draggable="true" data-id="${E(x.id)}"><span class="dot kdot" style="--kc:${KCOL[x.kind] || KCOL.activity}" title="${KINDS[x.kind] || ''}">${ico(x.kind)}</span>
       <div class="im"><b>${E(x.name)}</b><span class="isub">${canT ? `<button type="button" class="tm${sl.tight ? ' tight' : ''}" data-tm="${di},${i}" aria-label="${E(T('item.timing', {name:x.name, from:hm(sl.start % 1440), to:hm(sl.end % 1440)}) + (sl.set ? ', ' + T('item.setByYou') : '') + (tightTxt ? '. ' + tightTxt : '') + '. ' + T('item.change'))}">${time}${sl.tight ? ` <small>${T('item.tight')}</small>` : ''}</button>` : `<time${sl.tight ? ' class="tight"' : ''}>${time}</time>`}${TL.isRest(x) ? '' : ratingChip(x) + priceBit(t, x, di, i, started)}${clash || (weeks[i] ? `<span class="hrs">${TL.dayHours(weeks[i], wds[di])}</span>` : '')}</span></div>
       <span class="iact">${TL.isRest(x) ? '' : `<button type="button" class="xp" data-xp="${E(x.id)}" aria-expanded="${open}" aria-controls="${xid}" aria-label="${E(T('opt.detailsFor', {name:x.name}))}">${ico('chev')}</button>`}<details class="menu"><summary aria-label="${E(T('item.options', {name:x.name}))}">⋯</summary><div>
       ${TL.isRest(x) || !canT ? '' : itemFlags(t, x, true)}${isMember(t) ? (asked(x.id).includes(SELF) ? `<button type="button" data-unask>${T('menu.cancelAsk')}</button>` : `<button type="button" data-ask>${T('menu.ask')}</button>`) : `<button type="button" data-rmv>${T('menu.remove')}</button>`}
       ${i?`<button type="button" data-mv="${di},${i-1}">${T('menu.up')}</button>`:''}${i<d.length-1?`<button type="button" data-mv="${di},${i+2}">${T('menu.down')}</button>`:''}
       ${t.days.length > 1 ? `<span class="mday" role="group" aria-label="${E(T('menu.moveTo'))}"><span>${T('menu.moveTo')}</span>${t.days.map((_,j) => j===di?'':`<button type="button" data-mv="${j},99" aria-label="${E(T('menu.toDay', {n:j+1}))}">${j+1}</button>`).join('')}</span>` : ''}</div></details></span>${askBits(x, t)}
       ${TL.isRest(x) ? '' : `<div class="ixp" id="${xid}"${open ? '' : ' hidden'}>${priceNote(t, x)}<span>${placeLinks(x)}</span>${hoursBit(x, cid)}${distBits(x, cid)}${goingBits(x)}${started ? rateBits(x) : ''}</div>`}</li>`; }).join('') +
     (tl ? legRow(tl, outA ? outA.name : base.name) + (outA ? `<li class="base air"><span aria-hidden="true">✈</span><span class="bn">${leaveBy != null ? E(T('day.leave', {name:depA.name, time:hm(Math.max(0, Math.floor(leaveBy / 15) * 15))})) : E(T('day.fly', {name:depA.name}))} · ${E(T(fl.dep.time ? 'day.flightAt' : 'day.flight', {time:fl.dep.time || ''}))}${fl.dep.flight ? ' ' + E(fl.dep.flight) : ''}</span></li>`
       : `<li class="base"><span aria-hidden="true">⌂</span><span class="bn">${E(T('day.baseIn', {name:base.name}))}</span></li>`) : '') +
     `</ol>${d.length ? '' : inA || outA ? `<p class="meta">${T('day.travelDay')}</p>` : `<p class="meta">${T('day.free')}</p>`}` + (base ? `<div class="addm"><button class="addbtn" type="button" data-addday="${di}" aria-haspopup="dialog" aria-label="${E(T('rest.add', {n:di+1}))}"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14"/></svg></button></div>` : '') + '</section>'; }).join(''); renderBudBar(spendAll); renderBackups(t); applyView(t); renderIdeas(t); }
// One "Add a stop" for the whole itinerary: back to options and votes, where places are picked.
$('#itAdd').onclick = () => go('options');
// The itinerary toolbar sticks below the header; it gets a backdrop once it is stuck so the days scroll under it cleanly.
{ const top = $('.top'), bar = $('#itinerary .itbar'), setTop = () => document.documentElement.style.setProperty('--toph', getComputedStyle(top).position === 'sticky' ? top.offsetHeight + 'px' : '0px');
  setTop(); addEventListener('resize', setTop); if (window.ResizeObserver) new ResizeObserver(setTop).observe(top);
  addEventListener('scroll', () => { bar.classList.toggle('stuck', bar.getBoundingClientRect().top <= parseFloat(getComputedStyle(bar).top) + 1 && scrollY > 0); }, {passive:true}); }
// Views: "Today" while the trip is on (that day plus a map), "5 at a time" (a carousel of day cards, the default),
// "One day + map", or "See all days" (every card at once).
let itFor = null, itView = 'carousel', itDay = 0, itPage = 0, itDir = 0, itPer = 5;
const OPEN = new Set(), VICO = {today:'today', carousel:'slides', day:'oneday', full:'alldays'};
function todayIndex(t) { const n = (t.days || []).length, i = Math.round((today - parseDate(t.start)) / 864e5); return TL.tripOn(t.start, n, new Date()) && i >= 0 && i < n ? i : -1; }
function applyView(t) { const n = t.days.length, ti = todayIndex(t);
  if (itFor !== t) { itFor = t; itView = ti >= 0 ? 'today' : 'carousel'; itDay = Math.max(0, ti); itPage = TL.carouselPageOf(itDay, itPer); }
  if (itView === 'today' && ti < 0) itView = 'carousel'; if (itView === 'today') itDay = ti; itDay = Math.max(0, Math.min(n - 1, itDay));
  const per = TL.carouselPer($('#days').clientWidth || innerWidth); if (per !== itPer) { itPage = TL.carouselPageOf(TL.carousel(n, itPage, itPer).from, per); itPer = per; }
  const cp = TL.carousel(n, itPage, itPer); itPage = cp.page;
  const views = [...(ti >= 0 ? [['today', 'Today']] : []), ['carousel', 'Carousel'], ['day', 'One day'], ['full', 'All days']];
  const range = cp.to - cp.from > 1 ? `Days ${cp.from + 1}–${cp.to} of ${n}` : `Day ${cp.from + 1} of ${n}`;
  $('#itNav').innerHTML = (n > 1 || ti >= 0 ? `<div class="chips" role="group" aria-label="Show">${views.map(([k, l]) => `<button type="button" class="chip" data-itv="${k}" aria-pressed="${itView === k}">${ico(VICO[k])}${l}</button>`).join('')}</div>` : '') +
    (itView === 'day' ? `<div class="dnav"><button class="btn sm" type="button" data-itd="-1" ${itDay ? '' : 'disabled'} aria-label="Previous day">‹</button><b aria-live="polite">Day ${itDay + 1} of ${n}</b><button class="btn sm" type="button" data-itd="1" ${itDay < n - 1 ? '' : 'disabled'} aria-label="Next day">›</button></div>` : '') +
    (itView === 'carousel' && cp.pages > 1 ? `<div class="dnav cnav" role="group" aria-label="Pages of days. Left and right arrow keys move between pages"><button class="btn sm" type="button" data-itp="-1" ${cp.page ? '' : 'disabled'} aria-label="Previous days">‹</button><b aria-live="polite">${range}</b><button class="btn sm" type="button" data-itp="1" ${cp.page < cp.pages - 1 ? '' : 'disabled'} aria-label="Next days">›</button>` +
      `<span class="pdots">${Array.from({length:cp.pages}, (_, i) => `<button type="button" data-itpg="${i}" aria-label="Days ${i * itPer + 1} to ${Math.min(n, i * itPer + itPer)}" aria-current="${i === cp.page}"></button>`).join('')}</span></div>` : '');
  const one = itView === 'day' || itView === 'today', car = itView === 'carousel', box = $('#days'); box.classList.toggle('one', one); box.classList.toggle('car', car); box.style.setProperty('--per', itPer);
  box.dataset.dir = itDir < 0 ? 'back' : 'fwd'; box.classList.toggle('anim', !!itDir); itDir = 0;
  if (car) { box.setAttribute('aria-roledescription', 'carousel'); box.setAttribute('aria-label', range); } else { box.removeAttribute('aria-roledescription'); box.removeAttribute('aria-label'); }
  $$('#days > section.day').forEach(sec => { const di = +sec.dataset.day; sec.hidden = one ? di !== itDay : car ? di < cp.from || di >= cp.to : false; if (car) sec.style.setProperty('--n', di - cp.from); });
  if (one) box.insertAdjacentHTML('beforeend', dayMap(t, itDay)); }
function itPageBy(step, to) { const cp = TL.carousel(trip.days.length, to != null ? to : itPage + step, itPer); if (cp.page === itPage) return false; itDir = cp.page - itPage; itPage = cp.page; renderDays(); return true; }
$('#itNav').addEventListener('click', e => { const v = e.target.closest('[data-itv]'), d = e.target.closest('[data-itd]'), p = e.target.closest('[data-itp],[data-itpg]'); if (!v && !d && !p) return;
  if (p) { const pg = p.dataset.itpg, st = p.dataset.itp; itPageBy(+st || 0, pg != null ? +pg : null); const f = $(pg != null ? `[data-itpg="${pg}"]` : `[data-itp="${st}"]:not([disabled])`) || $('[data-itp]:not([disabled])'); f && f.focus(); return; }
  if (v) { const was = itView; itView = v.dataset.itv; if (itView === 'day' && todayIndex(trip) >= 0) itDay = todayIndex(trip); else if (itView === 'day' && was === 'carousel') itDay = TL.carousel(trip.days.length, itPage, itPer).from; if (itView === 'carousel' && was !== 'carousel') itPage = TL.carouselPageOf(itDay, itPer); } else itDay += +d.dataset.itd;
  renderDays(); const f = $(v ? `[data-itv="${itView}"]` : `[data-itd="${d.dataset.itd}"]:not([disabled])`) || $('[data-itd]:not([disabled])') || $('[data-itv]'); f && f.focus(); });
// A different screen width can fit a different number of cards.
let itRz = 0; addEventListener('resize', () => { clearTimeout(itRz); itRz = setTimeout(() => { if (trip && location.hash === '#itinerary' && itView === 'carousel' && TL.carouselPer($('#days').clientWidth) !== itPer) renderDays(); }, 200); });
// The More menu closes after a choice; focus goes back to it unless a dialog opened.
$('#itMore').addEventListener('click', e => { if (!e.target.closest('div button')) return; setTimeout(() => { const m = $('#itMore'); m.open = false; if (!document.querySelector('dialog[open]') && !document.activeElement.closest('dialog')) m.querySelector('summary').focus(); }); });
// On touch screens a sideways swipe on the cards pages the carousel.
let swX = null, swY = 0; $('#days').addEventListener('touchstart', e => { swX = itView === 'carousel' && e.touches.length === 1 ? e.touches[0].clientX : null; swY = e.touches[0].clientY; }, {passive:true});
$('#days').addEventListener('touchend', e => { if (swX == null) return; const t = e.changedTouches[0], dx = t.clientX - swX, dy = t.clientY - swY; swX = null; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) itPageBy(dx < 0 ? 1 : -1); }, {passive:true});
// Left and right arrow keys page the carousel from its controls.
$('#itNav').addEventListener('keydown', e => { if (itView !== 'carousel' || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || !e.target.closest('.cnav')) return;
  e.preventDefault(); if (itPageBy(e.key === 'ArrowRight' ? 1 : -1)) { const f = $(`[data-itpg="${itPage}"]`); f && f.focus(); } });
// The day map: a base map (live site) with numbered pins in visiting order and dotted lines for each hop.
// Where you're staying, for the map: the saved point, else that text found on the map once (kept for the visit only).
const MAPGEO = {};
function mapBase(t, cid) { const b = myBase(t, cid); if (b) return b;
  const mine = groupStayMode(t) ? (((t.mstays || {})[cid] || {})[SELF] || {}).text : '', text = mine || ((t.stays || {})[cid] || {}).text || '';
  if (!text) return null; const k = cid + '|' + text;
  if (!(k in MAPGEO)) { MAPGEO[k] = null; geocode(cid, text).then(g => { if (!g) return; MAPGEO[k] = {id:'base', lat:g.lat, lon:g.lon, name:/^https?:/i.test(text) ? 'Where you’re staying' : TL.shortName(text)}; if (trip === t && location.hash === '#itinerary') renderDays(); }); }
  return MAPGEO[k]; }
function dayMap(t, di) { const plan = TL.planStops(t.stops), cid = plan[di] || t.stops[0].id, base = mapBase(t, cid), d = t.days[di] || [];
  const stops = d.filter(x => isFinite(x.lat) && isFinite(x.lon)), pts = [...(base ? [base] : []), ...stops], W = 480, H = 400, c = C(cid);
  const head = `<figure class="daymap" aria-labelledby="dmCap"><div class="mv">`;
  if (!stops.length) return `${head}</div><figcaption id="dmCap">Nothing planned for day ${di + 1} yet.</figcaption></figure>`;
  const v = TL.fitView(pts, W, H, 44), px = pts.map(p => TL.toPx(p, v, W, H)), off = base ? 1 : 0;
  const img = apiSite() ? `<img alt="" src="/api/map?c=${encodeURIComponent(cid)}&lat=${v.lat.toFixed(5)}&lon=${v.lon.toFixed(5)}&z=${v.z.toFixed(2)}&w=${W}&h=${H}" data-drop-broken>` : '';
  const lines = px.slice(1).map((q, i) => `<line x1="${px[i].x.toFixed(1)}" y1="${px[i].y.toFixed(1)}" x2="${q.x.toFixed(1)}" y2="${q.y.toFixed(1)}" stroke="#0b7a7c" stroke-width="2.5" stroke-dasharray="2 7" stroke-linecap="round"/>`).join('');
  const pins = px.map((q, i) => i < off ? `<g><circle cx="${q.x}" cy="${q.y}" r="13" fill="#1f2d3d"/><path d="M${q.x - 6} ${q.y + 1}l6-6 6 6v6h-4v-4h-4v4h-4z" fill="#fff"/><title>${E(base.name)}</title></g>`
    : `<g><circle cx="${q.x}" cy="${q.y}" r="13" fill="${KCOL[stops[i - off].kind] || '#0b7a7c'}" stroke="#fff" stroke-width="2.5"/><text x="${q.x}" y="${q.y + 4.5}" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">${i - off + 1}</text><title>${E(stops[i - off].name)}</title></g>`).join('');
  return `${head}${img}<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${lines}${pins}</svg></div>
    <figcaption id="dmCap">Day ${di + 1} in ${E(c.name)}${base ? `, starting from ${E(base.name)}` : ''}. Dotted lines show each hop.${base ? '' : ` <a href="#stayBox" class="link" data-tostay>Add where you’re staying</a> to start the day from there.`}</figcaption>
    ${base ? `<p class="meta" style="margin:6px 0 0">⌂ Start: ${E(base.name)}</p>` : ''}<ol>${stops.map(x => `<li>${E(x.name)}</li>`).join('')}</ol></figure>`; }
document.addEventListener('click', e => { if (!e.target.closest('[data-tostay]')) return; e.preventDefault(); const box = $('#stayBox'); box.scrollIntoView({block:'start'});
  const f = box.querySelector('input, button'); f && f.focus(); });
// Places some of the group wanted (but not half): ready to swap in if a plan falls through.
function renderBackups(t) { const box = $('#backups'), m = members().length, inPlan = t.days.flat().map(x => x.id);
  const ids = TL.backups(TL.tally(t.options.filter(o => !o.extra).map(o => o.id), t.votes), m, inPlan), list = ids.map(id => t.options.find(o => o.id === id)).filter(Boolean);
  box.hidden = !list.length; if (!list.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<h2 id="bkH">Backup options</h2><p class="meta">Some of the group voted for these, but not half. Swap one in if a plan falls through or you have spare time.</p><ul class="bklist">` +
    list.map(o => { const n = (t.votes[o.id] || []).length, d = TL.nearestDay(t.days, o);
      return `<li><span class="dot kdot" style="--kc:${KCOL[o.kind] || KCOL.activity}">${ico(o.kind)}</span><span><b>${E(o.name)}</b><br><span class="meta">${n} of ${m} voted · ${KINDS[o.kind] || ''} · closest to day ${d + 1}</span></span>` +
        (isMember(t) ? '' : `<button class="btn sm" type="button" data-bk="${E(o.id)}" data-day="${d}">Add to day ${d + 1}</button>`) + '</li>'; }).join('') + '</ul>'; }
$('#backups').addEventListener('click', e => { const b = e.target.closest('[data-bk]'); if (!b) return; const o = trip.options.find(x => x.id === b.dataset.bk), d = +b.dataset.day; if (!o) return;
  trip.removed = (trip.removed || []).filter(id => id !== o.id); setDays(trip.days.map((x, i) => i === d ? [...x, o] : x)); toast(`${o.name} added to day ${d + 1}`); const f = $('#backups button') || $('#days'); f && f.focus(); });
function renderBudBar(spend) { const t = trip, box = $('#budBar'), c = TL.spendCheck(spend, t.budget, t.people);
  if (!c) { box.className = ''; box.innerHTML = `<p class="meta" style="margin:0 0 12px">Estimated spend about ${M(spend)} each for food, things to do and getting around. Add a budget in the trip details to keep an eye on it.</p>`; return; }
  box.className = 'budbar' + (c.way ? ' way' : c.over ? ' over' : '');
  box.innerHTML = `<p><b>About ${M(c.spend)} each</b> of your ${M(c.budget)} budget${c.over ? ` · <b>${M(-c.left)} over</b>` : ` · ${M(c.left)} left`}</p><div class="m" role="img" aria-label="${Math.min(100, Math.round(c.spend / c.budget * 100))}% of budget"><i style="width:${Math.min(100, c.spend / c.budget * 100)}%"></i></div>
    <p class="meta">${c.way ? 'This plan costs a lot more than your budget. Swap a workshop or paid activity for a free sight or park, or remove a stop. ' : c.over ? 'A little over budget. A free sight or park instead of a paid stop would bring it back. ' : ''}Rough estimate: prices you added are converted at rough rates, the rest are typical prices for ${E(C(t.stops[0].id).country)}.</p>`; }
document.addEventListener('toggle', e => { const m = e.target; if (!(m instanceof HTMLDetailsElement) || !m.classList.contains('menu') || !m.open) return; $$('details.menu[open]').forEach(x => { if (x !== m) x.open = false; }); }, true);
document.addEventListener('click', e => { if (!e.target.closest('details.menu')) $$('details.menu[open]').forEach(x => { x.open = false; }); });
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; const m = document.activeElement && document.activeElement.closest && document.activeElement.closest('details.menu[open]'); if (m) { m.open = false; m.querySelector('summary').focus(); } });
// Places the group has looked at that are not in the itinerary yet, offered on the day's "+" so anyone in the group can add one.
function fillSpots(d) { const t = trip, box = $('#addSpots'), cid = TL.planStops(t.stops)[d] || t.stops[0].id, inPlan = new Set(t.days.flat().map(x => x.id)), gone = new Set(t.removed || []);
  const list = t.options.filter(o => !inPlan.has(o.id) && !gone.has(o.id) && Object.keys(KINDS).includes(o.kind) && isFinite(o.lat) && isFinite(o.lon) && cityOf(o).id === cid)
    .sort((a, b) => ((t.votes[b.id] || []).length - (t.votes[a.id] || []).length)).slice(0, 6);
  box.hidden = !list.length; box.innerHTML = list.length ? `<h3 class="meta">${T('rest.spots')}</h3>` + list.map(o => `<button class="btn" type="button" data-spot="${E(o.id)},${d}">${E(o.name)}</button>`).join('') : ''; }
$('#addSpots').addEventListener('click', e => { const b = e.target.closest('[data-spot]'); if (!b || !trip) return; const [id, di] = b.dataset.spot.split(','), d = +di, o = trip.options.find(x => x.id === id); $('#addDlg').close(); if (!o || !trip.days[d]) return;
  setDays(trip.days.map((x, j) => j === d ? [...x, {...o}] : x)); toast(T('rest.added', {name:o.name, n:d + 1})); });
// The "+" dialog lives outside #days (it is a modal), so it handles its own clicks.
$('#addDlg').addEventListener('click', e => { const b = e.target.closest('[data-rest]'); if (!b || !trip) return;
  const [kind, di] = b.dataset.rest.split(','), d = +di; $('#addDlg').close();
  if (kind === 'more') { go('options'); return; }
  const cid = TL.planStops(trip.stops)[d] || trip.stops[0].id, r = TL.restStop(kind, myBase(trip, cid), trip.days.flat().map(x => x.id)); if (!r || !trip.days[d]) return;
  if (isMember(trip)) { DB.addRest(trip.dbId, d, kind, r.lat, r.lon).then(days => { trip.hist.push(trip.days); trip.days = days; renderDays(); toast(T('rest.added', {name:r.name, n:d + 1})); }).catch(() => toast('That didn’t save. Try again.')); return; }
  setDays(trip.days.map((x, j) => j === d ? [...x, r] : x)); toast(T('rest.added', {name:r.name, n:d + 1})); });
$('#days').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const it = b.closest('.item');
  if (b.dataset.addday) { const d = +b.dataset.addday; $('#addTitle').textContent = T('rest.add', {n:d + 1});
    $$('#addDlg [data-rest]').forEach(x => { const k = x.dataset.rest.split(',')[0]; x.dataset.rest = k + ',' + d; x.textContent = T('rest.' + k); });
    $('#addClose').textContent = T('rest.close'); fillSpots(d); $('#addDlg').showModal(); return; }
  if (b.dataset.xp) { const on = b.getAttribute('aria-expanded') !== 'true', panel = document.getElementById(b.getAttribute('aria-controls')); on ? OPEN.add(b.dataset.xp) : OPEN.delete(b.dataset.xp);
    b.setAttribute('aria-expanded', on); if (panel) panel.hidden = !on; return; }
  if (b.dataset.go) { setGoing(b.dataset.go, b.dataset.v === '1'); return; }
  if (b.dataset.mv) { const [d,i] = b.dataset.mv.split(',').map(Number), id = it.dataset.id, cur = trip.days.findIndex(x => x.some(y => y.id === id)), ci = trip.days[cur].findIndex(y => y.id === id);
    moveStop(id, cur, d, d === cur && i > ci ? i-1 : i); }
  else if (b.dataset.rmv !== undefined || b.dataset.rmok !== undefined) { const id = it.dataset.id; trip.removed = TL.cleanRemoved([...(trip.removed || []), id]);
    if (asked(id).length) { delete trip.removals[id]; if (LIVE && trip.dbId) DB.clearRemoval(trip.dbId, id).catch(() => {}); }
    setDays(trip.days.map(d => d.filter(x => x.id !== id))); toast('Stop removed. Undo to bring it back.'); }
  else if (b.dataset.rmkeep !== undefined) { const id = it.dataset.id; delete trip.removals[id]; if (LIVE && trip.dbId) DB.clearRemoval(trip.dbId, id).catch(() => {}); renderDays(); toast('Kept in the itinerary'); }
  else if (b.dataset.ask !== undefined || b.dataset.unask !== undefined) askRemove(it.dataset.id, b.dataset.ask !== undefined);
});
async function askRemove(id, on) { const t = trip, o = t.options.find(x => x.id === id) || {}; t.removals = t.removals || {};
  try { if (on) { await DB.askRemove(t.dbId, id); await DB.notify(t.dbId, [t.ownerId], 'remove'); } else await DB.clearRemoval(t.dbId, id); }
  catch (x) { toast('That didn’t save. Try again.'); return; }
  const w = (t.removals[id] || []).filter(h => h !== SELF); t.removals[id] = on ? [...w, SELF] : w; renderDays();
  toast(on ? `Asked the organiser to remove ${o.name || 'this stop'}` : 'Request cancelled'); }
// Members can leave a group trip: their votes and answers go, and the organiser is told.
$('#itLeave').onclick = () => { $('#lvText').textContent = `Your votes and Going answers for ${trip.city.name} will be removed, and ${(user(keyOf(trip.ownerId)) || {}).n || 'the organiser'} will be told. You’ll need a new invite to rejoin.`; $('#leaveDlg').showModal(); $('#lvNo').focus(); };
$('#lvNo').onclick = () => $('#leaveDlg').close();
$('#lvYes').onclick = async () => { const t = trip; $('#leaveDlg').close();
  try { await DB.notify(t.dbId, [t.ownerId], 'left'); } catch (x) { /* leaving matters more than the notice */ }
  try { await DB.leave(t.dbId); } catch (x) { toast('Couldn’t leave just now. Try again.'); return; }
  TRIPS = TRIPS.filter(x => x !== t); rebuildDerived(); trip = null; location.hash = 'home'; toast(`You left the ${t.city.name} trip`); };
// Owners can add people at any time, even after the itinerary is made.
$('#itPeople').onclick = () => { const t = trip, inTrip = new Set(t.friends.map(f => f.h).filter(Boolean)), list = FR.friends.filter(h => !inTrip.has(h) && h !== SELF);
  $('#pplList').innerHTML = list.length ? list.map((h, i) => `<label class="share"><input type="checkbox" value="${E(h)}" id="ppl${i}"> <span>${E((user(h) || {}).n || h)} <span class="meta">@${E(h)}</span></span></label>`).join('') : '<p class="meta">All your friends are already on this trip. Add friends from your profile first.</p>';
  $('#pplGuest').value = ''; $('#pplMsg').textContent = ''; $('#pplDlg').showModal(); ($('#pplList input') || $('#pplGuest')).focus(); };
$('#pplNo').onclick = () => $('#pplDlg').close();
$('#pplAdd').onclick = async () => { const t = trip, hs = $$('#pplList input:checked').map(c => c.value), guest = $('#pplGuest').value.trim().slice(0, 40);
  if (!hs.length && !guest) { $('#pplMsg').textContent = 'Choose a friend or type a name.'; return; }
  try { const ids = hs.map(idOf).filter(Boolean); if (ids.length) await DB.invite(t.dbId, ids);
    hs.forEach(h => t.friends.push({h, st:'pending'})); if (guest) t.friends.push({name:guest, st:'guest'});
    t.people = Math.min(12, Math.max(t.people || 1, t.friends.length + 1));
    await liveSaveTrip(t); } catch (x) { $('#pplMsg').textContent = 'Couldn’t add them just now. Try again.'; return; }
  const n = hs.length + (guest ? 1 : 0); $('#pplDlg').close(); renderDays(); toast(`Added ${n} ${n > 1 ? 'people' : 'person'}${hs.length ? '. Friends get a request to join and vote' : ''}`); };
// Moving a stop to another day drops the start time set for its old day, so it doesn't clash with its new neighbours.
function moveStop(id, from, to, idx) { const before = trip.days, times = trip.times; if (canLock(trip)) trip.times = TL.timesAfterMove(times, id, from, to);
  setDays(TL.moveItem(trip.days, id, to, idx)); if (trip.days === before) { trip.times = times; return; } toast(`Moved to day ${to+1}`); }
let dragId = null;
$('#days').addEventListener('dragstart', e => { const it = e.target.closest('.item'); if (!it) return; dragId = it.dataset.id; it.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); });
$('#days').addEventListener('dragend', () => { dragId = null; $$('.dragging,.day.over').forEach(x => x.classList.remove('dragging','over')); });
$('#days').addEventListener('dragover', e => { const d = e.target.closest('.day'); if (!d || !dragId) return; e.preventDefault(); $$('.day.over').forEach(x => x !== d && x.classList.remove('over')); d.classList.add('over'); });
$('#days').addEventListener('drop', e => { const d = e.target.closest('.day'); if (!d || !dragId) return; e.preventDefault();
  const items = [...d.querySelectorAll('.item')].filter(x => x.dataset.id !== dragId); let idx = items.findIndex(x => e.clientY < x.getBoundingClientRect().top + x.offsetHeight/2); if (idx < 0) idx = items.length;
  moveStop(dragId, trip.days.findIndex(x => x.some(y => y.id === dragId)), +d.dataset.day, idx); });
$('#undo').onclick = () => { if (!trip.hist.length) return; trip.days = trip.hist.pop(); renderDays(); if (isMember(trip)) memberMove(trip); else if (LIVE) queueSave(trip); toast('Undone'); };
// Re-plan by distance: days that are mostly rest (over 90% accommodation, free time or family) are left alone, other days keep their
// rest stops right after the stop they followed, and only the free time left on a day is filled.
$('#rebuild').onclick = () => { const t = trip, p = TL.replanSplit(t.days, t.times, DAYWIN, t.days.map(() => 1)), lock = new Set(p.locked.flatMap((l, i) => l ? [i] : []));
  const planned = routeDays(t, openOnly(t, TL.buildStops(p.pool, t.stops, p.caps), lock));
  const shed = shedDays(t, TL.joinRest(planned, p, t.days), p.locked); setDays(withMeals(t, shed.days, p.locked));
  toast((lock.size ? `Re-planned by distance. ${lock.size} locked or rest day${lock.size > 1 ? "s were" : " was"} left as they are.` : 'Re-planned by distance.') + movedNote(shed.moved)); };
// Claude's ideas (Traveller Plus): up to 6 extra places that fit the finished plan, shown under the days.
// Asked for only when the traveller presses the button (one Claude request), then kept on this device for the trip.
let ideasFresh = false;
const IDEAS_KEY = t => 'traveller-ideas-' + (t.dbId || t.id);
const ideaCities = t => [...new Set(t.stops.map(s => s.id))];
const ideaHave = t => [...t.days.flat().map(x => x.name), ...t.options.map(o => o.name)];
function savedIdeas(t) { try { const v = JSON.parse(localStorage.getItem(IDEAS_KEY(t)) || 'null'), cities = ideaCities(t);
  return v && Array.isArray(v.ideas) && v.cities === cities.join(',') ? TL.cleanIdeas(v.ideas, ideaHave(t), cities).filter(x => Object.keys(KINDS).includes(x.kind)) : null; } catch (x) { return null; } }
function renderIdeas(t) { const box = $('#itRecs'), show = apiSite() && LIVE && window.DB && DB.user && (PRICE || plusOn()); box.hidden = !show; if (!show) { box.innerHTML = ''; return; }
  if (!plusOn()) { box.innerHTML = `<h2 id="recH">✨ Ideas from Claude</h2><p class="meta">With Traveller Plus, Claude looks at your plan and suggests a few more places that fit it, like a lunch spot near a busy day.</p><a class="btn sm" href="#profile">See Traveller Plus</a>`; return; }
  const ideas = savedIdeas(t), m = isMember(t), plan = TL.planStops(t.stops);
  box.innerHTML = `<div class="recsh"><h2 id="recH">✨ Ideas from Claude</h2><button class="btn sm" type="button" id="recGo">${ideas ? 'New ideas' : 'Get ideas'}<span class="hint"> · uses 1 Claude request</span></button></div><p class="meta" id="recMsg" role="status" aria-live="polite">${ideas ? '' : 'Claude looks at your days and suggests a few places that would fit in.'}</p>` +
    (ideas && ideas.length ? `<ul class="recs${ideasFresh ? ' fresh' : ''}">${ideas.map((x, i) => { const d = TL.nearestDay(t.days.map((dd, di) => plan[di] === x.city || (!plan[di] && t.stops[0].id === x.city) ? dd : []), x);
      return `<li style="--i:${i}"><span class="dot kdot" style="--kc:${KCOL[x.kind] || KCOL.activity}" aria-hidden="true">${ico(x.kind)}</span><div><b>${E(x.name)}</b> <span class="pill k k-${x.kind}">${KINDS[x.kind]}</span><br><span class="meta">${E(x.note || '')}${x.cost ? ' · ' + E(x.cost) : ''}${ideaCities(t).length > 1 ? ' · ' + E(C(x.city).name) : ''}</span>${x.url ? `<br><a class="link" href="${E(x.url)}" target="_blank" rel="noopener noreferrer">Website<span class="sr"> for ${E(x.name)} (opens in a new tab)</span></a>` : ''}</div>` +
        (m ? '' : `<button class="btn sm" type="button" data-idea="${i}" data-day="${d}">Add to day ${d + 1}<span class="sr">: ${E(x.name)}</span></button>`) + '</li>'; }).join('')}</ul>${m ? '<p class="meta">Like one? Ask the organiser to add it.</p>' : ''}` : ''); }
$('#itRecs').addEventListener('click', async e => { const b = e.target.closest('#recGo,[data-idea]'); if (!b) return; const t = trip;
  if (b.dataset.idea != null) { const x = (savedIdeas(t) || [])[+b.dataset.idea], d = +b.dataset.day; if (!x) return;
    const o = {id:`${x.city}-${Date.now()}`, name:x.name, kind:x.kind, lat:x.lat, lon:x.lon, blurb:x.note || 'Suggested by Claude', src:'rec', source:x.url ? ['Claude', x.url] : 'Claude', ...(x.cost ? {cost:x.cost} : {})};
    t.options.push(o); setDays(t.days.map((dd, i) => i === d ? [...dd, o] : dd)); toast(`${x.name} added to day ${d + 1}`); const f = $('#itRecs [data-idea]') || $('#recGo'); f && f.focus(); return; }
  const msg = $('#recMsg'), cities = ideaCities(t), plan = TL.planStops(t.stops);
  b.disabled = true; b.setAttribute('aria-busy', 'true'); msg.textContent = 'Claude is reading your plan…';
  try { const j = await claudePlus('suggest', {cities, days:t.days.slice(0, 31).map((d, di) => ({city:plan[di] || t.stops[0].id, names:d.slice(0, 20).map(x => String(x.name).slice(0, 80))})), tastes:tasteList(t), group:groupOf(t), budget:t.budget ? budgetLevel(t) || 0 : 0});
    if (j && j.capped) { msg.textContent = TL.CLAUDE_CAP_MSG; return; }
    if (!j || !Array.isArray(j.ideas)) { msg.textContent = 'Claude couldn’t find more ideas just now. Try again in a minute.'; return; }
    try { localStorage.setItem(IDEAS_KEY(t), JSON.stringify({cities:cities.join(','), ideas:j.ideas})); } catch (x) { /* storage full: ideas show until the page changes */ }
    if (trip === t) { ideasFresh = true; renderIdeas(t); ideasFresh = false; const f = $('#recGo'); f && f.focus(); $('#recMsg').textContent = `${(savedIdeas(t) || []).length} ideas from Claude.`; }
  } catch (x) { msg.textContent = 'Claude couldn’t find more ideas just now. Try again in a minute.'; }
  finally { b.disabled = false; b.removeAttribute('aria-busy'); } });
// Refine with Claude (Traveller Plus): Claude reorders the stops so each day flows; it can't add, drop or move them between cities.
function paintRefine() { const b = $('#refine'); if (!b) return;
  b.hidden = !(apiSite() && LIVE && window.DB && DB.user && (PRICE || plusOn())); b.textContent = plusOn() ? 'Refine with Claude' : 'Refine with Claude (Plus)'; }
$('#refine').onclick = async () => { const b = $('#refine'), note = $('#refineNote');
  if (!plusOn()) { toast('Refining with Claude is part of Traveller Plus'); location.hash = 'profile'; return; }
  const plan = TL.planStops(trip.stops), lockedD = TL.lockedDays(trip.days, trip.times, DAYWIN), okId = x => /^[A-Za-z0-9_.:-]{1,80}$/.test(String(x.id)) && Object.keys(KINDS).includes(x.kind) && isFinite(x.lat) && isFinite(x.lon);
  if (!trip.days || !trip.days.length || trip.days.length > 31 || trip.days.some(d => d.length > 20 || !d.filter(TL.reviewable).every(okId))) { toast('Claude can’t refine this itinerary. Try Re-plan instead.'); return; }
  const days = trip.days.map((d, di) => ({city:plan[di] || trip.stops[0].id, locked:lockedD[di], items:lockedD[di] ? [] : d.filter(x => TL.reviewable(x) && !TL.isPinned(trip.times, x.id)).map(x => ({id:String(x.id), name:x.name, kind:x.kind, lat:x.lat, lon:x.lon}))}));
  b.disabled = true; b.setAttribute('aria-busy', 'true'); note.hidden = false; note.textContent = 'Claude is refining your days…';
  try { const j = await claudePlus('refine', {days, mode:$('#itMode').value, tastes:tasteList(trip), group:groupOf(trip)});
    if (j && j.capped) { note.textContent = TL.CLAUDE_CAP_MSG; return; }
    if (!j || !Array.isArray(j.order)) { note.textContent = 'Claude couldn’t refine this one. Try again in a minute.'; return; }
    setDays(TL.arrangeDays(trip.days, TL.refineOrder(trip.days, j.order, lockedD, new Set(trip.days.flat().filter(x => TL.isPinned(trip.times, x.id)).map(x => x.id)))));
    const tips = (j.notes || []).map((n, i) => n ? `Day ${i + 1}: ${n}` : '').filter(Boolean);
    note.textContent = 'Refined by Claude. Undo puts it back.' + (tips.length ? ' ' + tips.join(' ') : ''); toast('Refined by Claude');
  } catch (x) { note.textContent = 'Claude couldn’t refine this one. Try again in a minute.'; }
  finally { b.disabled = false; b.removeAttribute('aria-busy'); } };
// "Help us grow our database": a traveller adds a place once. Claude looks it up on the web when the key is set
// (/api/enrich on the live site, Claude in the Claude version); otherwise we use what they typed and find it on the map.
let grDraft = {vibes:new Set(), prefs:new Set()};
document.addEventListener('click', e => { if (!e.target.closest('[data-grow]')) return; if (!LIVE) { toast('Sign in to add places'); return; }
  const def = trip ? (stopFilter !== 'all' ? stopFilter : trip.stops[0].id) : (CITIES.find(c => (ME && ME.loc || '').toLowerCase().includes(c.name.toLowerCase())) || CITIES[0]).id;
  $('#grCity').innerHTML = [...CITIES].sort((a, b) => a.name.localeCompare(b.name)).map(c => `<option value="${c.id}" ${c.id === def ? 'selected' : ''}>${E(c.name)}, ${E(c.country)}</option>`).join('');
  $('#grKind').innerHTML = '<option value="">Not sure</option>' + Object.entries(KINDS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
  grDraft = {vibes:new Set(), prefs:new Set()}; styleChips($('#grVibes'), grDraft, false); $('#sfGr').value = ''; ['#grName', '#grLink', '#grWhere', '#grCost'].forEach(i => { $(i).value = ''; }); $('#grMsg').textContent = '';
  $('#grAi').textContent = aiOpen ? 'Claude will look this place up and fill in anything you leave out.' : 'Adding places by hand is free. With Traveller Plus, Claude fills in the details for you.';
  $('#growDlg').showModal(); $('#grName').focus(); });
$('#grVibes').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; const v = b.dataset.v, set = setOf(grDraft, 'styles', v); if (!set) return; set.has(v) ? set.delete(v) : set.add(v); b.setAttribute('aria-pressed', set.has(v)); });
$('#grClose').onclick = () => $('#growDlg').close();
$('#growForm').addEventListener('input', () => { $('#grMsg').textContent = ''; });
async function lookUp(c, name, url) {
  if (!aiOpen) return null; // Claude look-ups are for Traveller Plus, like "Add your own list"; manual adds are free
  if (apiSite()) { const token = DB.token ? await DB.token() : null;
    const r = await fetch('/api/enrich', {method:'POST', headers:{'Content-Type':'application/json', ...(token ? {Authorization:'Bearer ' + token} : {})}, body:JSON.stringify({c:c.id, name, url})});
    if (r.status === 402) { aiOpen = false; paintLock(); return null; }
    if (r.status === 429) { const e = (await r.json()).error; throw new Error(e === 'month_cap' ? TL.CLAUDE_CAP_MSG : e); } return r.ok ? (await r.json()).place : null; }
  if (SAMPLE) { const j = await SAMPLE.json(`Find "${name}" in ${c.name}, ${c.country}${url ? ` (link: ${url})` : ''}. Reply with JSON only: {"found":true,"name":"","kind":"food|sight|nature|activity|workshop|shopping|beauty","lat":0,"lon":0,"area":"","cost":"adult entry or meal price like 22 EUR, Free, or empty","note":"under 100 characters","vibes":["up to 4 of: ${[...VIBES, ...PREFS].join(', ')}"]}. If you are not sure it exists there, reply {"found":false}.`);
    if (!j || !j.found) return null; try { return TL.cleanPlace({...j, url}, c); } catch (x) { return null; } }
  return null; }
// A photo added with a new place goes straight onto the place's card for everyone (in your "everyone" folder).
async function growPhoto(placeId, file) { try { const path = DB.photoPath(TL.photoFolder('all'), TL.extOf(file)); await DB.upload(path, file);
  await DB.addPlacePhoto(placeId, path, LOCAL_DB() ? await shrink(URL.createObjectURL(file)) : undefined); coinCheck(); return true; } catch (x) { return false; } }
$('#growForm').addEventListener('submit', async e => { e.preventDefault(); const msg = $('#grMsg'), btn = $('#grSave'), c = C($('#grCity').value), name = $('#grName').value.trim(), key = TL.placeKey(name);
  if (name.length < 2 || !key) { msg.textContent = 'Add the place’s name.'; $('#grName').focus(); return; }
  const link = $('#grLink').value.trim(), where = $('#grWhere').value.trim();
  if (link && !/^https:\/\//i.test(link)) { msg.textContent = 'Links need to start with https://'; $('#grLink').focus(); return; }
  btn.disabled = true; msg.className = 'meta'; msg.textContent = 'Checking our database…';
  try {
    const have = await DB.findPlace(c.id, key.slice(0, 80));
    const photo = $('#grPhoto').files[0]; if (photo && !TL.validImage(photo)) { msg.className = 'err'; msg.textContent = 'Use a JPG, PNG, GIF or WebP photo under 5 MB.'; $('#grPhoto').focus(); return; }
    if (have && have.listed) { const added = photo && await growPhoto(have.id, photo); msg.textContent = `${have.name} is already in our database.${added ? ' We added your photo.' : ''} Thanks!`; if (added) $('#grPhoto').value = ''; return; }
    msg.textContent = aiOpen ? 'Looking it up…' : 'Saving…';
    let found = null; try { found = await lookUp(c, name, link); } catch (x) { msg.className = 'err'; msg.textContent = x.message; return; }
    const mine = {kind:$('#grKind').value || undefined, cost:$('#grCost').value.trim() || undefined, vibes:(v => v.length ? v : undefined)([...grDraft.vibes, ...grDraft.prefs]), url:link || undefined, area:!TL.coordsFromUrl(where) ? where.slice(0, 60) || undefined : undefined};
    let point = found ? {lat:found.lat, lon:found.lon} : null;
    if (where) { const g = await geocode(c.id, where); if (g) point = {lat:g.lat, lon:g.lon}; }
    if (!point && !found) { const g = await geocode(c.id, `${name}, ${c.name}`); if (g) point = {lat:g.lat, lon:g.lon}; }
    const p = TL.cleanPlace({...(found || {}), name:(found && found.name) || name, ...Object.fromEntries(Object.entries(mine).filter(([, v]) => v !== undefined)), ...(point || {})}, c);
    const r = await DB.contributePlace({...p, vibes:TL.dbVibes(p.vibes), city_id:c.id, name_key:TL.placeKey(p.name).slice(0, 80), checked:found ? 'claude' : 'traveller'}); coinCheck();
    if (apiSite() && ['activity', 'workshop'].includes(p.kind)) DB.token().then(t => t && fetch('/api/workshops', {method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer ' + t}, body:JSON.stringify({c:c.id, name:p.name})})).catch(() => {}); // find the workshops it runs, from its own website
    const added = photo && r.id != null && await growPhoto(r.id, photo); delete DBP[c.id]; delete PINFO[c.id];
    msg.textContent = (r.added ? `Added ${p.name} to ${c.name}.` : `${p.name} was already there, so we filled in what was missing.`) + (photo ? added ? ' Your photo is on its card.' : ' Your photo didn’t upload, so try again later.' : '') + ' Thanks for helping other travellers!';
    toast(`Added ${p.name}`); ['#grName', '#grLink', '#grWhere', '#grCost', '#grPhoto'].forEach(i => { $(i).value = ''; }); $('#grName').focus();
    if (trip && trip.stops.some(s => s.id === c.id)) loadCommunity(trip, c);
  } catch (x) { msg.className = 'err'; msg.textContent = /map|name|today|Sign in/.test(x.message || '') ? x.message : 'That didn’t save. Try again.'; }
  finally { btn.disabled = false; } });
// Timings: each day has hours (9:30 to 21:00 unless changed) and each stop can have a start time and a length of stay.
const DAYWIN = [570, 1260], DURS = [30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480];
const canTime = t => !LIVE || !t.dbId || t.isOwner || isMember(t), canLock = t => !LIVE || !t.dbId || t.isOwner;
// Tell the rest of the group what changed (alerts merge server-side while unread).
const told = (t, text) => { if (LIVE && t.dbId && members().length > 1) DB.notify(t.dbId, otherMemberIds(t), 'edited', text).catch(() => {}); };
const toHHMM = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const fromHHMM = v => { const m = /^(\d{1,2}):(\d{2})$/.exec(v || ''); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
const durTxt = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m >= 120 ? 's' : ''}${m % 60 ? ' ' + (m % 60) + ' min' : ''}`;
let tmNow = null;
const flagsOf = (tt, id) => { const e = (tt.i && tt.i[id]) || {}; return {...(e.lock ? {lock:true} : {}), ...(e.opt ? {opt:true} : {})}; };
// Per-activity toggles, icon only: lock keeps it on its day and place when re-planning; optional marks it skippable.
const itemFlags = (t, x, menu) => ['lock', 'opt'].map(f => { const on = f === 'lock' ? TL.isPinned(t.times, x.id) : TL.isOptional(t.times, x.id);
  return `<button type="button" class="${menu ? 'mf' : 'xp fl'}${on ? ' on' : ''}" data-flag="${f}" data-fid="${E(x.id)}" aria-pressed="${on}" aria-label="${E(T(f === 'lock' ? 'item.lockAria' : 'item.optAria', {name:x.name}))}">${menu ? ico(f) + ' ' + E(T(f === 'lock' ? 'menu.lock' : 'menu.opt')) : ico(f)}</button>`; }).join('');
document.addEventListener('click', e => { const b = e.target.closest('[data-flag]'); if (!b || !trip || !canTime(trip)) return; const t = trip, id = b.dataset.fid, f = b.dataset.flag, x = t.days.flat().find(y => String(y.id) === id); if (!x) return;
  t.times = TL.cleanTimes(TL.toggleItem(t.times, id, f), t.days.length); const on = f === 'lock' ? TL.isPinned(t.times, id) : TL.isOptional(t.times, id); renderDays(); if (LIVE && t.dbId) queueSave(t);
  toast(T(`item.${f}${on ? 'On' : 'Off'}`, {name:x.name})); const nb = $(`[data-flag="${f}"][data-fid="${CSS.escape(id)}"]`); nb && nb.focus(); });
// Lock a day: Re-plan, Rebuild and Refine with Claude leave it exactly as it is. Owner only (same as day hours); saved with the trip's times.
document.addEventListener('click', e => { const b = e.target.closest('[data-lock]'); if (!b || !trip || !canLock(trip)) return; const t = trip, di = +b.dataset.lock;
  t.times = TL.cleanTimes(TL.toggleLock(t.times, di), t.days.length); const on = !!(t.times.k && t.times.k.includes(di)); renderDays(); if (LIVE && t.dbId) queueSave(t);
  toast(T(on ? 'day.lockOn' : 'day.lockOff', {n:di + 1})); const nb = $(`[data-lock="${di}"]`); nb && nb.focus(); });
document.addEventListener('click', e => { const b = e.target.closest('[data-tm],[data-dr]'); if (!b || !trip) return; const t = trip; t.times = t.times || {d:{}, i:{}};
  if (b.dataset.dr) { const di = +b.dataset.dr, w = t.times.d[di] || DAYWIN; tmNow = {di, b:`[data-dr="${di}"]`};
    $('#tmTitle').textContent = `Day ${di + 1} hours`; $('#tmText').textContent = 'When you want to head out and be back. Stops are timed to fit.'; $('#tmFrom').value = toHHMM(w[0]); $('#tmTo').value = toHHMM(w[1]); }
  else { const [di, i] = b.dataset.tm.split(',').map(Number), x = t.days[di][i], cur = t.times.i[x.id] || {}; tmNow = {di, id:x.id, b:`[data-tm="${di},${i}"]`};
    $('#tmTitle').textContent = x.name; $('#tmText').textContent = `Now ${b.textContent.replace('Tight', '').trim()}.`; $('#tmAt').value = Number.isInteger(cur.at) ? toHHMM(cur.at) : '';
    const rest = TL.isRest(x), m = /(\d{1,2}:\d{2})\D+(\d{1,2}:\d{2})/.exec(b.textContent), shown = m ? fromHHMM(m[1].padStart(5, '0')) : null, shownEnd = m ? fromHHMM(m[2].padStart(5, '0')) : null;
    $('#tmDurBox').hidden = rest; $('#tmEndBox').hidden = !rest; $('#tmAtHint').hidden = rest;
    if (rest) { const st = Number.isInteger(cur.at) ? cur.at : shown; $('#tmAt').value = st != null ? toHHMM(st) : ''; $('#tmEnd').value = Number.isInteger(st) && cur.dur ? toHHMM(Math.min(1439, st + cur.dur)) : shownEnd != null ? toHHMM(shownEnd) : ''; }
    const dur = cur.dur || 90; $('#tmDur').innerHTML = [...new Set([...DURS, dur])].sort((a, z) => a - z).map(m => `<option value="${m}" ${m === dur ? 'selected' : ''}>${durTxt(m)}</option>`).join(''); }
  $('#tmDay').hidden = !!tmNow.id; $('#tmItem').hidden = !tmNow.id; $('#tmMsg').textContent = ''; $('#tmDlg').showModal(); (tmNow.id ? $('#tmAt') : $('#tmFrom')).focus(); });
function tmDone(change) { const t = trip; change(t.times); t.times = TL.cleanTimes(t.times, t.days.length); $('#tmDlg').close(); renderDays();
  const x = tmNow.id && t.days.flat().find(y => y.id === tmNow.id), note = TL.editNote(tmNow.id ? 'timed' : 'hours', x && x.name, tmNow.di + 1);
  if (isMember(t)) DB.setTimes(t.dbId, t.times).then(() => told(t, note)).catch(() => toast('That timing didn’t save. Try again.'));
  else if (LIVE && t.dbId) { queueSave(t); told(t, note); }
  const b = $(tmNow.b); b && b.focus(); }
$('#tmForm').addEventListener('submit', e => { e.preventDefault(); const msg = $('#tmMsg');
  if (!tmNow.id) { const a = fromHHMM($('#tmFrom').value), z = fromHHMM($('#tmTo').value); if (a == null || z == null || a >= z) { msg.textContent = 'The day needs to end after it starts.'; $('#tmTo').focus(); return; }
    tmDone(tt => { tt.d[tmNow.di] = [a, z]; }); toast(`Day ${tmNow.di + 1}: ${hm(a)} to ${hm(z)}`); return; }
  const raw = $('#tmAt').value.trim(), at = raw ? fromHHMM(raw) : null; if (raw && at == null) { msg.textContent = 'Use a time like 14:30.'; $('#tmAt').focus(); return; }
  if (!$('#tmEndBox').hidden) { const end = fromHHMM($('#tmEnd').value.trim()), len = TL.endToDur(at, end);
    if (at == null) { msg.textContent = 'Add a start time.'; $('#tmAt').focus(); return; }
    if (len == null) { msg.textContent = 'The end time needs to be after the start time.'; $('#tmEnd').focus(); return; }
    tmDone(tt => { tt.i[tmNow.id] = {...flagsOf(tt, tmNow.id), at, dur:len}; }); toast('Timing saved'); return; }
  tmDone(tt => { tt.i[tmNow.id] = {...flagsOf(tt, tmNow.id), ...(at != null ? {at} : {}), dur:+$('#tmDur').value}; }); toast('Timing saved'); });
$('#tmAuto').onclick = () => tmDone(tt => { if (tmNow.id) { const f = flagsOf(tt, tmNow.id); if (Object.keys(f).length) tt.i[tmNow.id] = f; else delete tt.i[tmNow.id]; } else delete tt.d[tmNow.di]; });
$('#tmClose').onclick = () => { $('#tmDlg').close(); const b = $(tmNow.b); b && b.focus(); };
// Spend per stop: what you spent (once the day has come) or plan to spend, per person. It replaces our estimate in the day's total,
// and what people actually spent becomes the place's typical price for other travellers.
const dayCome = (t, di) => addDays(parseDate(t.start), di) <= today;
function priceBit(t, x, di, i, started) { const tier = TL.priceTier(cityOfItem(x).country), own = typeof x.spend === 'number', c = TL.itemCost(withPaid(x), tier);
  const txt = c === 0 ? 'Free' : (own ? '' : '~') + M(c), said = own ? `${dayCome(t, di) ? 'You spent' : 'You plan to spend'} ${c === 0 ? 'nothing' : M(c) + ' each'}` : c === 0 ? 'Probably free' : `About ${M(c)} each`;
  const pill = `<span class="pr${own ? ' own' : ''}" title="${said}">${ico('coin')}<span aria-hidden="true">${txt}</span><span class="sr">${said}</span></span>`;
  if (!canLock(t)) return pill;
  if (started && dayCome(t, di) && !own) return pill + `<button type="button" class="logsp" data-sp="${di},${i}">Log spend<span class="sr"> at ${E(x.name)}</span></button>`;
  return pill + `<button type="button" class="adj" data-sp="${di},${i}" aria-label="Adjust price for ${E(x.name)}" title="Adjust price">${ico('edit')}</button>`; }
// In a stop's details: where its price comes from.
function priceNote(t, x) { const src = TL.priceSource(withPaid(x));
  return `<p class="psrc">${ico('coin')}<span>${src.key === 'you' ? 'Your price' : 'Estimate'} from ${E(src.text)}${src.key === 'typical' ? ` in ${E(cityOfItem(x).country)}` : ''}.</span></p>`; }
let spNow = null;
document.addEventListener('click', e => { const b = e.target.closest('[data-sp]'); if (!b || !trip) return; const t = trip, [di, i] = b.dataset.sp.split(',').map(Number), x = t.days[di][i]; if (!x) return;
  spNow = {t, x, di, b:`[data-sp="${di},${i}"]`}; const past = dayCome(t, di), cur = TL.CURRENCIES[CUR()];
  $('#spTitle').textContent = x.name; $('#spLbl').textContent = past ? 'What did you spend there, per person?' : 'What does it really cost, per person?';
  $('#spSym').textContent = cur.s.trim(); $('#spAmt').value = typeof x.spend === 'number' ? String(Math.round(x.spend * cur.r)) : '';
  $('#spHint').textContent = past ? 'Other travellers see a typical price once a few people have said what they spent. Your name is never shown.' : 'Price looks off? Enter the right one and it replaces our estimate. Leave it empty to go back to the estimate.';
  $('#spMsg').textContent = ''; $('#spDlg').showModal(); $('#spAmt').focus(); });
function spDone(v) { const {t, x, di} = spNow; if (v == null) delete x.spend; else x.spend = v; $('#spDlg').close(); renderDays(); if (LIVE && t.dbId) queueSave(t);
  if (LIVE && dayCome(t, di)) placeIdOf(x).then(id => DB.spentAt(id, v == null ? null : v)).then(() => { refreshInfo(cityOfItem(x).id); }).catch(() => {});
  const b = $(spNow.b); b && b.focus(); }
$('#spForm').addEventListener('submit', e => { e.preventDefault(); const raw = $('#spAmt').value.trim(); if (!raw) { spDone(null); toast('Using our estimate'); return; }
  const v = TL.cleanSpend(raw, CUR()); if (v == null) { $('#spMsg').textContent = 'Type an amount, like 25. Use 0 if it was free.'; $('#spAmt').focus(); return; }
  spDone(v); toast(`Saved: ${v === 0 ? 'free' : M(v)} each at ${spNow.x.name}`); });
$('#spClear').onclick = () => { spDone(null); toast('Using our estimate'); };
$('#spClose').onclick = () => { $('#spDlg').close(); const b = $(spNow.b); b && b.focus(); };
// End-of-day check-in, only while the trip is on: from 6pm each day (until the end of the day after the last day), ask which stops you went to and where else you went, then ask for ratings and photos.
const inTripMe = t => t.isOwner || t.myStatus === 'joined' || t.friends.some(f => f.h === keyOf(t.ownerId));
const canCheckin = (t, di) => LIVE && t.dbId && t.days && inTripMe(t) && TL.checkinOpen(t.start, t.days.length, new Date()) && new Date() >= new Date(parseDate(t.start).getFullYear(), parseDate(t.start).getMonth(), parseDate(t.start).getDate() + di, 18);
let ciNow = null;
function askCheckin() { paintDueCheckins(); if (!LIVE || $('dialog[open]')) return; let skip = []; try { skip = JSON.parse(sessionStorage.getItem('traveller-ci-later') || '[]'); } catch (x) {}
  for (const t of TRIPS) { if (!t.dbId || !t.days || t.phase === 'upcoming' || !inTripMe(t)) continue;
    const di = TL.dueCheckin(t.start, t.days.length, checksOf(t).map(c => c.day), new Date()); if (di >= 0 && !skip.includes(t.dbId + ':' + di)) { openCheckin(t, di); return; } } }
// Check-ins that are due (from 6pm on each day, until a week after the trip ends), shown under "Waiting on you" and on the itinerary until done.
const dueCheckins = () => LIVE ? TRIPS.filter(t => t.dbId && t.days && t.phase !== 'upcoming' && inTripMe(t)).map(t => ({t, di:TL.dueCheckin(t.start, t.days.length, checksOf(t).map(c => c.day), new Date())})).filter(x => x.di >= 0) : [];
const ciCity = (t, di) => C(TL.planStops(t.stops)[di] || t.stops[0].id).name;
function paintDueCheckins() { const due = dueCheckins(), w = $('#waitCi');
  w.innerHTML = due.map(({t, di}) => `<div class="note"><span class="av" style="background:var(--sky)" aria-hidden="true">✓</span><p><b>How was day ${di + 1}</b> in ${E(ciCity(t, di))}? Check in so your places count.</p><button class="btn sm go" type="button" data-cit="${E(t.dbId)}" data-cid="${di}">Check in<span class="sr"> for day ${di + 1} in ${E(ciCity(t, di))}</span></button></div>`).join('');
  $('#waitEmpty').hidden = !LIVE || !!(w.children.length + $('#waitTrips').children.length + FR.incoming.length + $('#notices').children.length);
  const b = $('#itCi'), mine = trip && due.find(x => x.t === trip); b.hidden = !mine;
  b.innerHTML = mine ? `<p><b>Day ${mine.di + 1} check-in is ready.</b> Tick the places you went so they count towards your points, then rate them.</p><button class="btn go" type="button" data-cit="${E(trip.dbId)}" data-cid="${mine.di}">Check in</button>` : ''; }
document.addEventListener('click', e => { const b = e.target.closest('[data-cit]'); if (!b) return; const t = TRIPS.find(x => x.dbId === b.dataset.cit); if (t) openCheckin(t, +b.dataset.cid); });
// Your points, worked out the same way as on your profile (only checked-in places count).
const myPts = () => TL.points(TL.travelStats((HIST[SELF] || []).map(t => ({...t, city:t.c, country:C(t.c).country}))));
// After a check-in: a pop-up with your points, a bar that fills up, and confetti (none if you prefer less motion).
function celebrate(g) { if (!g.gained) return; const d = $('#lvDlg'), lv = g.after, tier = TL.tierFor(lv.level).name, back = document.activeElement;
  $('#luTitle').textContent = g.up ? `Level ${lv.level}!` : `+${g.gained} points`;
  $('#luText').textContent = g.up ? (g.newTier ? `You levelled up and you’re now ${/^[aeiou]/i.test(tier) ? 'an' : 'a'} ${tier}. ${g.gained} points from this check-in.` : `You levelled up. ${g.gained} points from this check-in.`)
    : `Nice one! ${lv.to - g.points} more points to reach level ${lv.level + 1}.`;
  $('#lvBadge').textContent = lv.level; $('#lvTier').textContent = tier; d.classList.toggle('up', g.up);
  $('#lvScene').innerHTML = g.up && AV ? AV.levelUpScene({level: lv.level, look: COINS ? COINS.look : {}, title: tier}) : '';
  const bar = $('#lvBar i'), startPct = g.up ? 0 : Math.round(g.before.progress * 100), endPct = Math.round(lv.progress * 100);
  bar.style.transition = 'none'; bar.style.width = startPct + '%'; $('#lvBar').setAttribute('aria-valuenow', endPct);
  $('#lvFx').innerHTML = calm.matches ? '' : Array.from({length: 60}, (_, i) => `<i style="--x:${(Math.random() * 100).toFixed(1)}%;--d:${(Math.random() * .6).toFixed(2)}s;--r:${Math.round(Math.random() * 720 - 360)}deg;--c:${['#f2994a','#2a9d8f','#9d8df1','#ffc2cc','#ffe08a','#0b7a7c'][i % 6]};--w:${6 + Math.round(Math.random() * 6)}px"></i>`).join('');
  d.showModal(); requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = ''; bar.style.width = endPct + '%'; })); $('#lvOk').focus();
  d.addEventListener('close', () => { $('#lvFx').innerHTML = ''; back && back.focus && back.focus(); }, {once:true}); }
function openCheckin(t, di) { const prev = checksOf(t).find(c => c.day === di), day = (t.days[di] || []).filter(TL.reviewable), plan = TL.planStops(t.stops), city = C(plan[di] || t.stops[0].id);
  ciNow = {t, di, extra:prev ? [...prev.extra] : []};
  $('#ciTitle').textContent = `How was day ${di + 1} in ${city.name}?`;
  $('#ciList').innerHTML = day.length ? day.map(x => `<label><input type="checkbox" value="${E(x.id)}" ${!prev || prev.went.includes(x.id) ? 'checked' : ''}> <span>${E(x.name)}</span> <span class="meta x">${KINDS[x.kind] || ''}</span></label>`).join('') : '<p class="meta">Nothing was planned for this day.</p>';
  $('#ciKind').innerHTML = Object.entries(KINDS).map(([k, l]) => `<option value="${k}">${l}</option>`).join(''); $('#ciName').value = ''; $('#ciMsg').textContent = '';
  paintExtra(); $('#ciStep1').hidden = false; $('#ciStep2').hidden = true; $('#ciSave').textContent = 'Save check-in'; $('#ciLater').textContent = 'Not now';
  $('#ciDlg').showModal(); ($('#ciList input') || $('#ciName')).focus(); }
const paintExtra = () => { $('#ciExtra').innerHTML = ciNow.extra.map((x, i) => `<label><span>${E(x.name)}</span><span class="meta">${KINDS[x.kind] || ''}</span><button class="link x" type="button" data-cirm="${i}">Remove<span class="sr"> ${E(x.name)}</span></button></label>`).join(''); };
$('#ciAdd').onclick = () => { const name = $('#ciName').value.trim(); if (!name) { $('#ciMsg').textContent = 'Type the name of the place.'; $('#ciName').focus(); return; }
  if (ciNow.extra.length >= 8) { $('#ciMsg').textContent = 'You can add up to 8 places a day.'; return; }
  ciNow.extra.push({name:name.slice(0, 60), kind:$('#ciKind').value}); $('#ciName').value = ''; $('#ciMsg').textContent = ''; paintExtra(); $('#ciName').focus(); };
$('#ciName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#ciAdd').click(); } });
$('#ciExtra').addEventListener('click', e => { const b = e.target.closest('[data-cirm]'); if (!b) return; ciNow.extra.splice(+b.dataset.cirm, 1); paintExtra(); $('#ciName').focus(); });
$('#ciLater').onclick = () => { if (ciNow && $('#ciStep2').hidden) { try { const k = 'traveller-ci-later', v = JSON.parse(sessionStorage.getItem(k) || '[]'); v.push(ciNow.t.dbId + ':' + ciNow.di); sessionStorage.setItem(k, JSON.stringify(v)); } catch (x) {} } $('#ciDlg').close(); };
async function rateItem(t, x, n) { x.rating = n; if (t.isOwner) queueSave(t); try { const id = await placeIdOf(x); await DB.ratePlace(id, n); refreshInfo(cityOfItem(x).id); coinCheck(); } catch (e) { /* the public average updates next time */ } }
$('#ciForm').addEventListener('submit', async e => { e.preventDefault(); const {t, di} = ciNow;
  if (!$('#ciStep2').hidden) { $('#ciDlg').close(); { trip = t; go('itinerary'); setTimeout(() => { const d = $(`[data-day="${di}"]`); if (d) { d.scrollIntoView({block:'start'}); d.querySelector('h3').setAttribute('tabindex', '-1'); d.querySelector('h3').focus(); } }, 300); } return; }
  const day = (t.days[di] || []).filter(TL.reviewable), c = TL.cleanCheckin({went:$$('#ciList input:checked').map(i => i.value), extra:ciNow.extra}, day.map(x => x.id));
  $('#ciSave').disabled = true; const ptsBefore = myPts();
  try { const row = await DB.saveCheckin(t.dbId, di, c); coinCheck(); const list = ((CI[t.dbId] = CI[t.dbId] || {})[SELF] = (CI[t.dbId][SELF] || []).filter(x => x.day !== di)); list.push({...row, went:c.went, extra:c.extra}); }
  catch (x) { $('#ciSave').disabled = false; $('#ciMsg').textContent = /happened/.test(x.message || '') ? 'You can check in once the day has come.' : 'That didn’t save. Try again.'; return; }
  $('#ciSave').disabled = false; rebuildDerived(); paintDueCheckins(); if (location.hash === '#itinerary' && trip === t) renderDays();
  const went = day.filter(x => c.went.includes(x.id)), n = went.length + c.extra.length;
  $('#ciDone').textContent = n ? `Checked in ${n} place${n > 1 ? 's' : ''}. They now count towards your points.${went.length ? ' How were they?' : ''}` : 'Checked in. Nothing counts for points this day.';
  $('#ciRate').innerHTML = went.map(x => { const u = 'ci-' + uidOf(x); return `<div class="cistar"><b>${E(x.name)}</b><fieldset class="stars"><legend class="sr">Rate ${E(x.name)}</legend>${[1,2,3,4,5].map(k => `<input class="sr" type="radio" name="${u}" id="${u}-${k}" value="${k}" data-cirate="${E(x.id)}" ${x.rating === k ? 'checked' : ''}><label for="${u}-${k}" class="${k <= (x.rating || 0) ? 'lit' : ''}"><span aria-hidden="true">★</span><span class="sr">${k} star${k > 1 ? 's' : ''}</span></label>`).join('')}</fieldset></div>`; }).join('');
  $('#ciStep1').hidden = true; $('#ciStep2').hidden = false; $('#ciSave').textContent = 'Add photos'; $('#ciLater').textContent = 'Close';
  ($('#ciRate input') || $('#ciSave')).focus(); celebrate(TL.levelGain(ptsBefore, myPts())); });
$('#ciRate').addEventListener('change', e => { const i = e.target.closest('[data-cirate]'); if (!i || !ciNow) return; const x = (ciNow.t.days[ciNow.di] || []).find(y => y.id === i.dataset.cirate); if (!x) return;
  rateItem(ciNow.t, x, +i.value); i.closest('fieldset').querySelectorAll('label').forEach((l, k) => l.classList.toggle('lit', k < +i.value)); toast(`Rated ${x.name} ${i.value} out of 5`); });
document.addEventListener('click', e => { const b = e.target.closest('[data-ci]'); if (b && trip) openCheckin(trip, +b.dataset.ci); });
// Trip settings can change while voting or planning. Only the organiser can save them; members see them and shape picks through their own profile.
let tsDraft = null;
document.addEventListener('click', e => { if (!e.target.closest('[data-ts-open]') || !trip) return; const t = trip, b = TL.cleanBudget(t.budget), ro = isMember(t);
  tsDraft = {vibes:new Set(t.vibes), prefs:new Set(t.prefs), diet:new Set(t.diet)};
  $$('[data-ts]').forEach(el => styleChips(el, tsDraft, false));
  $('#tsCur').innerHTML = $('#cur').innerHTML; $('#tsCur').value = CUR(); $('#tsBud').value = b ? b.amount : '';
  $$('[name=tsPer]').forEach(r => { r.checked = r.value === (b ? b.per : 'person'); });
  $('#tsMode').innerHTML = MODES.map(([k,l]) => `<option value="${k}" ${k===t.mode?'selected':''}>${l}</option>`).join('');
  $('#tsKm').value = t.maxKm; $('#tsKmOut').textContent = t.maxKm + ' km';
  $('#tsStart').value = $('#tsStart').dataset.was = t.start; $('#tsEnd').value = isoLocal(addDays(parseDate(t.start), TL.planStops(t.stops).length - 1)); tsDates();
  $('#tsBody').disabled = ro; $('#tsSave').hidden = ro; $('#tsCancel').textContent = ro ? 'Close' : 'Cancel';
  $('#tsSub').innerHTML = ro ? `Only the organiser can change these. Your own vibes and interests also shape the suggestions: <a href="#profile" data-prof="${E(SELF)}">edit your profile</a>.`
    : t.friends.some(f => f.h) ? 'Changes update suggestions and the plan for everyone in the group.' : 'Changes update your suggestions and plan.';
  $('#tsDlg').showModal(); (ro ? $('#tsCancel') : $('#tsDlg [data-ts] .chip')).focus(); });
$('#tsDlg').addEventListener('click', e => { if (e.target.closest('[data-prof]')) $('#tsDlg').close(); const b = e.target.closest('[data-v]'); if (!b || !tsDraft || $('#tsBody').disabled) return; const v = b.dataset.v, set = setOf(tsDraft, b.closest('[data-ts]').dataset.ts, v);
  set.has(v) ? set.delete(v) : set.add(v); b.setAttribute('aria-pressed', set.has(v)); });
// Dates: the last day sets the length. The last stop gains or loses nights; plans on days that no longer exist go back to the options.
function tsDatesRead(t) { const a = $('#tsStart').value, z = $('#tsEnd').value; if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(z)) return {err:'Choose the first and last day.'};
  const days = Math.round((parseDate(z) - parseDate(a)) / 864e5) + 1, minDays = TL.planStops(t.stops.map(s => ({...s, nights:t.stops.length > 1 ? 1 : 0}))).length;
  if (days < 1) return {err:'The last day can’t be before the first.'}; if (days > 31) return {err:'Trips can be up to a month long.'};
  if (days < minDays) return {err:`With ${t.stops.length} stops the trip needs at least ${minDays} days.`};
  const stops = TL.fitNights(t.stops, t.stops.length > 1 ? days - 1 : days - 1), r = TL.resizeDays(t.stops, t.days, stops); return {start:a, stops, r, days}; }
function tsDates() { const t = trip; if (!t) return; const d = tsDatesRead(t), note = $('#tsDateNote');
  note.className = d.err ? 'err' : 'hint'; note.textContent = d.err || `${d.days} day${d.days > 1 ? 's' : ''}${d.r.dropped.length ? `. ${d.r.dropped.length} planned place${d.r.dropped.length > 1 ? 's' : ''} on removed days will go back to your options.` : '.'}`; }
$('#tsStart').addEventListener('change', () => { const st = $('#tsStart'), was = st.dataset.was, ok = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
  if (ok(st.value) && ok(was) && ok($('#tsEnd').value)) $('#tsEnd').value = isoLocal(addDays(parseDate(st.value), Math.max(0, Math.round((parseDate($('#tsEnd').value) - parseDate(was)) / 864e5))));
  if (ok(st.value)) st.dataset.was = st.value; tsDates(); });
$('#tsEnd').addEventListener('change', tsDates);
$('#tsKm').addEventListener('input', e => { $('#tsKmOut').textContent = e.target.value + ' km'; });
$('#tsCancel').onclick = () => $('#tsDlg').close();
$('#tsDlg').addEventListener('close', () => { tsDraft = null; });
$('#tsForm').addEventListener('submit', e => { e.preventDefault(); const t = trip; if (!t || !tsDraft || isMember(t)) return;
  const dt = tsDatesRead(t); if (dt.err) { tsDates(); $('#tsEnd').focus(); return; }
  const redated = dt.start !== t.start || dt.stops.some((s, i) => s.nights !== t.stops[i].nights);
  if (redated) { if (t.days) { t.hist = t.hist || []; t.hist.push(t.days); t.days = dt.r.days; } t.stops = dt.stops; syncNights(t); t.start = dt.start;
    t.times = TL.cleanTimes(t.times, (t.days || []).length); t.phase = TL.tripPhase(t.start, t.nights, today); }
  const cur = TL.cleanCur($('#tsCur').value), amt = $('#tsBud').value, per = ($('[name=tsPer]:checked') || {}).value || 'person', moved = t.mode !== $('#tsMode').value || t.maxKm !== +$('#tsKm').value;
  Object.assign(t, tsDraft, {cur, budget:TL.cleanBudget({amount:amt, per, cur}) || undefined, mode:$('#tsMode').value, maxKm:Math.max(1, Math.min(30, +$('#tsKm').value || t.maxKm))});
  if (moved) t.legModes = {};
  $('#tsDlg').close(); if (LIVE && t.dbId) queueSave(t);
  if (location.hash === '#options') renderOptions(); else if (location.hash === '#itinerary') renderDays();
  toast(redated && dt.r.dropped.length ? `Dates changed. ${dt.r.dropped.length} place${dt.r.dropped.length > 1 ? 's are' : ' is'} back in your options.` : 'Trip settings saved'); });
$('#itMode').onchange = e => { trip.mode = e.target.value; trip.legModes = {}; renderDays(); if (LIVE) queueSave(trip); };
$('#share').onclick = () => { const guests = trip.friends.filter(f => f.st === 'guest').map(f => f.name), app = trip.friends.filter(f => f.st !== 'guest').map(f => user(f.h).n);
  $('#eGuests').textContent = (app.length ? `${app.join(', ')} ${app.length>1?'see':'sees'} this in the app. ` : '') + (guests.length ? `${guests.join(', ')} ${guests.length>1?'don’t':'doesn’t'} have an account, so copy this and send it to them.` : 'Copy this to send it anywhere, even to friends without an account.');
  $('#eText').value = TL.shareText(trip.city.name, trip.days); $('#exportDlg').showModal(); };
$('#eCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#eText').value); toast('Copied to clipboard'); } catch (err) { $('#eText').select(); toast('Select the text and copy it'); } };
$('#eClose').onclick = () => $('#exportDlg').close();

/* ---------- profile ---------- */
const ME = {handle:'sk', name:'sk', photo:null, loc:'London, United Kingdom', vibes:new Set(['Foodie','Culture']), prefs:new Set(['Hidden gems','Markets']), diet:new Set(['Vegetarian']), mode:'transit', maxKm:6};
const it = (name, rating, kind) => ({name, rating, kind, photos:[]});
const HIST = {
 [SELF]:[{c:'lisbon',when:'Now',nights:5,group:2,mode:'transit',food:5,acts:7,items:[it('Pastéis de Belém',5,'food'),it('Jerónimos Monastery',4,'sight'),it('Belém Tower',0,'sight')]},
  {c:'paris',when:'Sep 2026',nights:4,group:1,mode:'transit',food:4,acts:6,items:[it('Louvre',5,'sight'),it('Marché des Enfants Rouges',5,'food'),it('Montmartre',4,'activity'),it('Jardin du Luxembourg',3,'nature')]},
  {c:'bali',when:'Jun 2026',nights:7,group:3,mode:'car',food:5,acts:7,items:[it('Tegallalang rice terraces',5,'nature'),it('Uluwatu Temple',4,'sight')]},
  {c:'newyork',when:'Dec 2025',nights:5,group:2,mode:'transit',food:3,acts:5,items:[]},
  {c:'barcelona',when:'Aug 2025',nights:4,group:1,mode:'walk',food:2,acts:4,items:[]}],
 mia_travels:[{c:'bali',when:'Jun 2026',nights:7,group:3,mode:'car',food:6,acts:8,items:[it('Tegallalang rice terraces',4,'nature'),it('Uluwatu Temple',5,'sight')]},{c:'seoul',when:'Mar 2026',nights:6,group:1,mode:'transit',food:8,acts:10,items:[it('Gwangjang Market',5,'food')]},{c:'hanoi',when:'Oct 2025',nights:5,group:2,mode:'walk',food:7,acts:9,items:[]},{c:'lisbon',when:'Now',nights:5,group:2,mode:'transit',food:4,acts:6,items:[]}],
 'raj.k':[{c:'bali',when:'Jun 2026',nights:7,group:3,mode:'car',food:3,acts:5,items:[]},{c:'capetown',when:'Jan 2026',nights:8,group:2,mode:'car',food:2,acts:4,items:[it('Table Mountain hike',5,'nature')]},{c:'reykjavik',when:'Feb 2025',nights:4,group:1,mode:'car',food:1,acts:3,items:[]}],
 tomo_t:[{c:'kyoto',when:'Apr 2026',nights:3,group:1,mode:'transit',food:4,acts:6,items:[]},{c:'seoul',when:'Nov 2025',nights:4,group:2,mode:'transit',food:5,acts:7,items:[]}],
 'ade.o':[{c:'paris',when:'Sep 2026',nights:4,group:1,mode:'transit',food:3,acts:5,items:[]},{c:'marrakech',when:'May 2026',nights:5,group:2,mode:'walk',food:4,acts:6,items:[]},{c:'mexico',when:'Jan 2026',nights:6,group:1,mode:'transit',food:6,acts:8,items:[]}],
 priya:[{c:'bali',when:'Aug 2025',nights:9,group:2,mode:'car',food:5,acts:7,items:[]}]};
const LOCS = {mia_travels:'Manchester, United Kingdom','raj.k':'Leeds, United Kingdom',tomo_t:'Osaka, Japan','ade.o':'Lagos, Nigeria',priya:'Bristol, United Kingdom'};
const STY = {mia_travels:['Foodie','Culture','Markets'],'raj.k':['Adventure','Hikes'],tomo_t:['Nightlife','Live music'],'ade.o':['Museums','Relaxed'],priya:['Beaches']};
const MODE_N = Object.fromEntries(MODES);
const ICON = {foodie:'<path d="M8 4v8a3 3 0 0 0 6 0V4M11 4v20M20 4c-3 0-4 4-4 8h4v12" />',globetrotter:'<circle cx="14" cy="14" r="10"/><path d="M4 14h20M14 4c4 4 4 16 0 20M14 4c-4 4-4 16 0 20"/>',squad:'<circle cx="9" cy="10" r="3.5"/><circle cx="19" cy="10" r="3.5"/><path d="M3 23c0-4 3-6 6-6s6 2 6 6M13 23c0-4 3-6 6-6s6 2 6 6"/>',cities:'<path d="M3 24h22M6 24V11h6v13M12 24V5h8v19M20 24v-9h4v9"/>',slow:'<path d="M5 20c4-10 14-10 18 0zM9 20v4M19 20v4M14 6v4"/>'};
const avOf = h => h === SELF ? (ME.photo ? `<span class="av" aria-hidden="true"><img src="${ME.photo}" alt=""></span>` : av(ME.name,'var(--peach)')) : av(user(h).n,user(h).c);
function paintMe() { $('#navHandle').textContent = '@' + ME.handle; $('.me').setAttribute('aria-label', `My profile, signed in as ${ME.handle}`); $('#navAv').innerHTML = ME.photo ? `<img src="${ME.photo}" alt="">` : E(ME.name.slice(0,2).toUpperCase()); }
function mapSvg(cities, home) {
  let d = ''; LANDPTS.forEach(([la,lo]) => { if (la < 76 && la > -58 && (la + lo) % 4 === 0) d += `M${lo+180-.8} ${90-la-.8}h1.6v1.6h-1.6z`; });
  const pins = cities.map((c,i) => `<g class="pin" tabindex="0" role="img" aria-label="${E(c.name)}, ${E(c.country)}${c.when?', '+E(c.when):''}" data-tip="${E(c.name)}, ${E(c.country)}" data-sub="${E(c.when||'')}"><circle cx="${c.lon+180}" cy="${90-c.lat}" r="4" fill="#e8772e" stroke="#fff" stroke-width="1.5"/></g>`).join('');
  const hm = home ? `<g class="pin" tabindex="0" role="img" aria-label="Home: ${E(home.name)}" data-tip="${E(home.name)}" data-sub="Home"><circle cx="${home.lon+180}" cy="${90-home.lat}" r="5" fill="none" stroke="var(--act)" stroke-width="2"/><circle cx="${home.lon+180}" cy="${90-home.lat}" r="1.8" fill="var(--act)"/></g>` : '';
  return `<svg class="map" viewBox="0 14 360 134" role="img" aria-label="World map with ${cities.length} visited cities: ${E(cities.map(c => c.name).join(', '))}"><path d="${d}" fill="var(--mint)" opacity=".35"/>${hm}${pins}</svg>`;
}
const HOMES = {'London':[51.51,-0.13],'Manchester':[53.48,-2.24],'Leeds':[53.8,-1.55],'Osaka':[34.69,135.5],'Lagos':[6.52,3.38],'Bristol':[51.45,-2.59]};
function homeOf(loc) { const n = String(loc).split(',')[0].trim(), c = CITIES.find(x => x.name.toLowerCase() === n.toLowerCase());
  if (c) return c; const h = HOMES[n]; return h ? {name:n, lat:h[0], lon:h[1]} : null; }
const stars = r => `<span class="ro" aria-label="${r ? r+' out of 5 stars' : 'Not rated'}">${'★'.repeat(r)}<span>${'★'.repeat(5-r)}</span></span>`;
// Shows the Admin button only when the database says so. Re-run once the session is ready: an installed app that wakes up can ask before it is signed in.
function paintAdminLink() { if (window.DB && DB.isAdmin && $('#adminLink')) DB.isAdmin().then(a => { const l = $('#adminLink'); if (l) l.hidden = !a; }); }
function renderProfile() {
  const h = viewing, mine = h === SELF, ok = TL.canViewProfile(SELF, h, FR.friends), u = mine ? {n:ME.name} : user(h);
  $('#prAv').innerHTML = avOf(h).replace('class="av"', 'class="av xl"');
  $('#h-pr').textContent = mine ? 'My profile' : u.n;
  $('#prLocked').hidden = ok; $('#prBody').hidden = !ok;
  $('#prApp').hidden = !mine; if (mine && window.PWA && PWA.paint) PWA.paint();
  $('#prActs').innerHTML = mine ? '<button class="btn go" type="button" id="edOpen">Edit profile</button>' + (LIVE && !window.TRAVELLER_CONFIG.local ? '<a class="btn" href="admin.html" id="adminLink" hidden>Admin dashboard</a><button class="btn" type="button" id="signOut">Sign out</button>' : '') : `<a class="btn" href="#friends">Back to friends</a>${ok?`<button class="btn go" type="button" data-fr="plan" data-h="${E(h)}">Plan a trip together</button>`:''}`;
  if (mine) paintAdminLink();
  const plan = $('#prPlan'); if (plan) { if (mine) paintPlan(); else plan.hidden = true; }
  if (!ok) { $('#prSub').textContent = '@' + h; return; }
  const loc = mine ? ME.loc : LOCS[h] || '';
  $('#prSub').textContent = `@${mine ? ME.handle : h}${loc ? ' · Based in ' + loc : ''}`;
  const trips = HIST[h] || [], cities = trips.map(t => ({...C(t.c), when:t.when}));
  $('#prMap').innerHTML = mapSvg(cities, homeOf(loc)) + '<div class="mtip" id="mtip" hidden></div>';
  $('#prMapNote').textContent = `${cities.length} cities. Hover or tab to a pin to see where.`;
  const st = TL.travelStats(trips.map(t => ({...t, city:t.c, country:C(t.c).country})));
  const pts = TL.points(st), lv = TL.levelInfo(pts), tier = TL.tierFor(lv.level), fmt = n => n.toLocaleString(), rw = TL.rewards(st);
  $('#h-rw').textContent = mine ? 'Your travels' : `${u.n}’s travels`;
  const got = rw.filter(x => x.earned).length, nx = rw.filter(x => !x.earned).sort((a,b) => b.progress - a.progress)[0];
  $('#prLevel').innerHTML = `<div class="avcard" id="avCard"></div><div class="lvl"><b>Level ${lv.level}</b><span class="pill hot">${tier.name}</span></div>
    <p class="meta"><b>${fmt(pts)} pts</b> · ${fmt(lv.to-pts)} to level ${lv.level+1}</p><div id="avCoins"></div>
    <div class="stats" style="margin-top:16px"><div><b>${st.trips}</b><span class="meta">trips</span></div><div><b>${st.countries}</b><span class="meta">countries</span></div><div><b>${st.nights}</b><span class="meta">nights away</span></div></div>
    <p><b>${Math.round(st.soloShare*100)}% solo</b> · ${100-Math.round(st.soloShare*100)}% with friends</p><div class="split" aria-hidden="true"><i style="width:${st.soloShare*100}%"></i></div>
    <p class="meta" style="margin-top:10px">Usually by <b>${E((MODE_N[st.topMode]||'—').toLowerCase())}</b> · trips last about <b>${st.avgNights} nights</b></p>
    <div class="stk" role="group" aria-label="Stickers">${rw.map(r => `<button type="button" class="sticker ${r.earned?'on':''}" data-stk="${r.id}" aria-label="${r.name} sticker, ${r.earned?'earned':'locked'}. Open details"><svg width="22" height="22" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[r.id]}</svg></button>`).join('')}</div>
    <p class="hint" style="margin-top:8px">${got} of ${rw.length} stickers.${nx ? ` Next: ${nx.name}.` : ' All collected!'} Tap a sticker to see it.</p>`;
  stkData = {rw, mine, name:u.n}; paintAvatar(lv.level, mine, h, u.n, lv.progress); if (mine && LIVE && !COINS) coinCheck(); if (!mine) friendLook(h);
  $('#prSaved').hidden = !mine; if (mine) renderSavedList();
  $('#prStyle').innerHTML = styTags(mine ? [...ME.vibes, ...ME.prefs, ...ME.diet, [`${MODE_N[ME.mode]}, up to ${ME.maxKm} km`, TL.modeIcon(ME.mode)]] : STY[h] || [], 'Travel style');
  const src = mine ? itemsAll() : (HIST[h] || []).flatMap(t => t.items.map(x => ({x, city:C(t.c).name, c:t.c})));
  const pics = mine ? TL.profilePhotos(src) : (FRPH[h] || []);
  $('#h-tr').textContent = mine ? 'Your places' : 'Photos and ratings';
  $('#prTripNote').textContent = mine ? 'Choose a place to change its rating, photos and who can see them.' : `Photos and ratings ${u.n} has shared.`;
  if (mine) { const cards = TL.placeCards(src, SELF);
    $('#prTrips').innerHTML = (cards.length ? `<div class="pcards">${cards.map(c => `<button type="button" class="pcard" data-pc="${uidOf(c.x)}" aria-haspopup="dialog" aria-label="${E(c.x.name)}, ${E(c.city)}. ${c.rating ? c.rating + ' out of 5 stars' : 'Not rated'}, ${c.n} photo${c.n === 1 ? '' : 's'}. Edit">${c.src ? `<img src="${E(c.src)}" alt="">` : `<span class="ph0" aria-hidden="true">${ico(c.x.kind || 'activity')}</span>`}<span class="t"><b>${E(c.x.name)}</b><span class="meta">${E(c.city)}${c.n > 1 ? ` · ${c.n} photos` : ''}</span>${c.rating ? stars(c.rating) : '<span class="meta">Not rated yet</span>'}</span></button>`).join('')}</div>` : '<p class="meta">No places yet. Rate a place or add a photo from any past itinerary.</p>') +
      (ITS.length ? `<p style="margin-top:12px"><button class="link" type="button" data-past="${ITS[0].id}" style="padding:0;min-height:0">Rate your latest itinerary</button></p>` : '');
    return; }
  $('#prTrips').innerHTML = (pics.length ? `<div class="gal">${TL.placeGroups(pics).map(g => `<figure>${carousel(g.srcs.map((src, i) => ({src, alt:`${g.place}, ${g.city}, photo ${i + 1}`})), `Photos of ${g.place}`)}<figcaption><b>${E(g.place)}</b><span class="meta">${E(g.city)}${g.srcs.length > 1 ? ` · ${g.srcs.length} photos` : ''}</span><span><span class="pill k k-${g.kind}">${KINDS[g.kind]}</span> ${g.rating ? stars(g.rating) : ''}</span></figcaption></figure>`).join('')}</div>` : `<p class="meta">${mine ? 'No photos on your profile yet.' : 'No photos shared yet.'}</p>`) +
'';
}
// A profile place card opens a pop-up to change its rating, photos and who can see each photo.
let pcUid = null;
function paintPc() { const x = pcUid && findItem(pcUid); if (!x) { $('#pcDlg').open && $('#pcDlg').close(); return; }
  $('#pcTitle').textContent = x.name; $('#pcBody').innerHTML = rateBits(x); }
$('#prTrips').addEventListener('click', e => { const b = e.target.closest('[data-pc]'); if (!b) return; pcUid = b.dataset.pc; paintPc(); $('#pcDlg').showModal(); });
$('#pcDlg').addEventListener('close', () => { const b = pcUid && $(`[data-pc="${CSS.escape(pcUid)}"]`); pcUid = null; b && b.focus(); });
function tipOn(e) { const g = e.target.closest && e.target.closest('.pin'), tip = $('#mtip'); if (!tip) return;
  if (!g) { tip.hidden = true; return; }
  const w = $('#prMap').getBoundingClientRect(), r = g.getBoundingClientRect();
  tip.innerHTML = `<b>${E(g.dataset.tip)}</b>${g.dataset.sub ? `<span>${E(g.dataset.sub)}</span>` : ''}`; tip.hidden = false;
  const x = Math.max(8, Math.min(w.width - tip.offsetWidth - 8, r.left - w.left + r.width/2 - tip.offsetWidth/2));
  tip.style.left = x + 'px'; tip.style.top = (r.top - w.top - tip.offsetHeight - 8) + 'px'; }
['pointerover','focusin'].forEach(ev => $('#prMap').addEventListener(ev, tipOn));
['pointerleave','focusout'].forEach(ev => $('#prMap').addEventListener(ev, () => { const t = $('#mtip'); if (t) t.hidden = true; }));
/* ---------- saved itineraries ---------- */
// Newest first. Unsaved ones are removed once 6 newer trips exist (TL.prune).
let ITS = [{id:'paris-2609',c:'paris',when:'Sep 2026',nights:4,saved:false},{id:'bali-2606',c:'bali',when:'Jun 2026',nights:7,saved:true},{id:'newyork-2512',c:'newyork',when:'Dec 2025',nights:5,saved:true},{id:'barcelona-2508',c:'barcelona',when:'Aug 2025',nights:4,saved:false},{id:'kyoto-2506',c:'kyoto',when:'Jun 2025',nights:3,saved:true},{id:'rome-2411',c:'rome',when:'Nov 2024',nights:4,saved:false}];
let pastId = null, deletedNote = '';
const itOf = id => ITS.find(x => x.id === id);
function daysOf(e) { if (e.trip) return e.trip.days;
  if (!e.days) { const h = (HIST[SELF] || []).find(t => t.c === e.c && t.when === e.when), named = h && h.items.length ? h.items.map(x => x.name) : [];
    const pool = placesFor(C(e.c)).filter(o => !o.extra), picks = pool.slice(0, Math.min(pool.length, e.nights * 2));
    named.forEach(n => { if (!picks.some(p => p.name === n)) picks.unshift({id:e.id+n, name:n, kind:TL.guessKind(n), lat:C(e.c).lat, lon:C(e.c).lon}); });
    e.days = TL.buildItinerary(picks.slice(0, e.nights * 2), e.nights);
    e.days.flat().forEach(x => { const m = h && h.items.find(y => y.name === x.name); x.rating = m ? m.rating : 0; x.photos = SEEDPH[x.name] ? [{src:samplePhoto(e.c, x.kind), pub:true}] : []; }); }
  return e.days; }
const stops = e => daysOf(e).flat().length;
const leftText = n => n <= 1 ? 'Deleted after your next trip' : `Deleted after ${n} more trips`;
const RULE = `Unsaved itineraries are deleted once you’ve taken ${TL.KEEP} newer trips. Saved ones stay on your profile.`;
function setSaved(id, v) { const e = itOf(id); if (!e) return; e.saved = v; if (LIVE) { e.trip.saved = v; DB.updateTrip(e.trip.dbId, {saved:v}).catch(() => toast('Couldn’t save that change. Try again.')); if (v) savePlacesOf(e.trip); } toast(v ? `${C(e.c).name} itinerary saved` : `${C(e.c).name} itinerary unsaved. ${leftText(TL.tripsLeft(ITS.indexOf(e)))}.`);
  const on = $('.view.on').id; ({home:renderHome, profile:renderProfile, past:renderPast, itinerary:renderDays})[on]?.(); }
function registerIt() { const id = `trip-${trip.city.id}-${trip.start}`;
  ITS = ITS.filter(x => x.id !== id);
  ITS.unshift({id, c:trip.city.id, when:parseDate(trip.start).toLocaleDateString(undefined,{month:'short',year:'numeric'}), nights:trip.nights + 1, saved:false, trip});
  const r = TL.prune(ITS); ITS = r.kept;
  deletedNote = r.removed.length ? `${r.removed.map(x => `${C(x.c).name} (${x.when})`).join(', ')} ${r.removed.length>1?'were':'was'} deleted because ${r.removed.length>1?'they weren’t':'it wasn’t'} saved.` : '';
  if (deletedNote) setTimeout(() => toast(deletedNote), 2800); }
function itBanner() { const e = ITS.find(x => x.trip === trip), b = $('#itSave');
  if (!e || !trip.start || !TL.saveNoticeDue(TL.tripPhase(trip.start, trip.nights, today))) { b.hidden = true; return; } b.hidden = false;
  b.className = 'banner ' + (e.saved ? 'ok' : 'warn');
  b.innerHTML = e.saved ? `<p><b>Saved to your profile.</b> This itinerary will be kept.</p><button class="link" type="button" data-save="${e.id}" data-v="0">Unsave</button>`
    : `<p><b>Want to keep this itinerary?</b> ${RULE}${deletedNote ? ' ' + E(deletedNote) : ''}</p><button class="btn go" type="button" data-save="${e.id}" data-v="1">Save itinerary</button>`; }
function renderHomeSaved() { const saved = ITS.filter(x => x.saved), risk = ITS.map((x,i) => ({x, n:TL.tripsLeft(i)})).filter(o => !o.x.saved && o.n <= 2);
  $('#homeSaved').innerHTML = (saved.length ? `<div class="mini">${saved.slice(0,3).map(x => `<button type="button" data-past="${x.id}"><b>${E(C(x.c).name)}</b><span class="meta">${E(x.when)} · ${x.nights} days</span></button>`).join('')}</div>` : '<p class="meta">Nothing saved yet.</p>') +
    (saved.length > 3 ? `<p class="hint" style="margin-top:6px">+${saved.length-3} more</p>` : '') +
    risk.map(o => `<p class="meta" style="margin-top:8px"><span class="left">${leftText(o.n)}:</span> ${E(C(o.x.c).name)} isn’t saved. <button class="link" type="button" data-save="${o.x.id}" data-v="1" style="min-height:0;padding:0">Save it</button></p>`).join('') +
    (deletedNote ? `<p class="hint" style="margin-top:6px">${E(deletedNote)}</p>` : ''); }
function renderSavedList() { const row = (x, i) => `<div class="srow"><span class="sw" style="background:${SKIES[x.c]||'#e2f2ef'}88">${cityIcon(x.c)}</span><div><button class="t" type="button" data-past="${x.id}">${E(C(x.c).name)}, ${E(C(x.c).country)}</button><br><span class="meta">${E(x.when)} · ${x.nights} days · ${stops(x)} stops</span>${x.saved ? '' : ` · <span class="left">${leftText(TL.tripsLeft(i))}</span>`}</div>
    <span style="display:flex;gap:10px;align-items:center">${x.saved ? `<button class="link" type="button" data-save="${x.id}" data-v="0">Unsave</button>` : `<button class="btn sm go" type="button" data-save="${x.id}" data-v="1">Save</button>`}<button class="link" type="button" data-del="${x.id}">Delete<span class="sr"> ${E(C(x.c).name)} itinerary, ${E(x.when)}</span></button></span></div>`;
  const saved = ITS.map(row).filter((_, i) => ITS[i].saved), unsaved = ITS.map(row).filter((_, i) => !ITS[i].saved);
  $('#svNote').textContent = RULE;
  $('#svList').innerHTML = (saved.join('') || '<p class="meta">No saved itineraries yet.</p>') + (unsaved.length ? `<h3 style="margin:16px 0 4px;font-size:16px">Not saved</h3>${unsaved.join('')}` : ''); }
/* ---------- deleting an itinerary: always asks first ---------- */
let delId = null, delFrom = null, delHome = false;
function askDelete(id, from) { const same = x => x && String(x.dbId) === String(id), tt = same(trip) ? trip : TRIPS.find(same);
  const e = ITS.find(x => String(x.id) === String(id)) || (tt ? {id, c:tt.city.id, when:tripStats(tt).when, trip:tt} : null); if (!e) return;
  delHome = !!(from && from.closest && from.closest('#upcoming'));
  delId = e.id; delFrom = from; const t = e.trip, others = t ? t.friends.filter(f => f.st !== 'guest').length : 0, pics = t ? (t.days || []).flat().reduce((a, i) => a + (i.photos || []).length, 0) : 0;
  $('#dTitle').textContent = `Delete your ${C(e.c).name} ${e.trip && !e.trip.days ? 'trip' : 'itinerary'}?`;
  $('#dText').textContent = `${e.when}. This can’t be undone.` + (pics ? ` Its ${pics} photo${pics === 1 ? '' : 's'} and ratings will be deleted too.` : '') + (others ? ` ${others} friend${others === 1 ? '' : 's'} on this trip will lose it.` : '');
  $('#delDlg').showModal(); $('#dNo').focus(); }
$('#dNo').onclick = () => { $('#delDlg').close(); };
$('#delDlg').addEventListener('close', () => { if (delFrom && delFrom.isConnected) delFrom.focus(); });
$('#dYes').onclick = async () => { const id = delId, b = $('#dYes'); if (id == null) return; b.disabled = true;
  try { const t = TRIPS.find(x => String(x.dbId) === String(id)) || (trip && String(trip.dbId) === String(id) ? trip : null);
    if (LIVE) { const paths = t ? (t.days || []).flat().flatMap(i => (i.photos || []).map(p => p.path).filter(Boolean)) : []; if (paths.length) await DB.remove(paths); await DB.deleteTrips([id]); }
    TRIPS = TRIPS.filter(x => String(x.dbId) !== String(id)); if (!LIVE) ITS = ITS.filter(x => String(x.id) !== String(id)); else rebuildDerived();
    if (trip && String(trip.dbId) === String(id)) trip = null; delFrom = null; $('#delDlg').close();
    if (delHome) { toast('Trip deleted'); renderHome(); setTimeout(() => { const n = $('#upcoming .pdel') || $('#h-up'); if (n) { if (!n.matches('button')) n.setAttribute('tabindex', '-1'); n.focus(); } }, 60); }
    else { toast('Itinerary deleted'); viewing = SELF; location.hash = 'profile'; show(); renderSavedList && renderSavedList(); setTimeout(() => { const h = $('#h-sv'); if (h) { h.setAttribute('tabindex', '-1'); h.focus(); } }, 60); } }
  catch (x) { toast('Couldn’t delete it. Try again.'); }
  finally { b.disabled = false; delId = null; } };
document.addEventListener('click', e => { const b = e.target.closest('[data-del],[data-del-pv],#itDel'); if (!b) return;
  if (b.dataset.del) askDelete(b.dataset.del, b); else if (b.hasAttribute('data-del-pv')) askDelete(pastId, b); else if (trip && trip.dbId) askDelete(trip.dbId, b); });
function renderPast() { const e = itOf(pastId), c = C(e.c), days = daysOf(e);
  $('#h-pv').textContent = `${c.name} itinerary`; $('#pvSub').textContent = `${c.country} · ${e.when} · ${e.nights} days · ${stops(e)} stops`;
  const b = $('#pvBanner'), i = ITS.indexOf(e);
  b.className = 'banner ' + (e.saved ? 'ok' : 'warn');
  b.innerHTML = e.saved ? `<p><b>Saved.</b> This itinerary stays on your profile.</p><button class="link" type="button" data-save="${e.id}" data-v="0">Unsave</button>`
    : `<p><b>Not saved. ${leftText(TL.tripsLeft(i))}.</b> ${RULE}</p><button class="btn go" type="button" data-save="${e.id}" data-v="1">Save itinerary</button>`;
  $('#pvDays').innerHTML = days.map((d, di) => `<section class="day" aria-labelledby="pd${di}"><h3 id="pd${di}">Day ${di+1}</h3><ol>${d.map(x => `<li class="item" style="cursor:default;margin-bottom:8px"><span class="dot" style="background:${KCOL[x.kind]||'#ccc'}" aria-hidden="true"></span><b style="grid-column:2/4">${E(x.name)}</b><span class="meta" style="grid-column:2/4">${KINDS[x.kind]||''}</span><span style="grid-column:2/4">${placeLinks(x)}</span>${rateBits(x)}</li>`).join('')}</ol>${d.length ? '' : '<p class="meta">Free day</p>'}</section>`).join(''); }
document.addEventListener('click', e => { const b = e.target.closest('[data-save],[data-past],[data-goto-saved]'); if (!b) return;
  if (b.dataset.save) { setSaved(b.dataset.save, b.dataset.v === '1'); return; }
  if (b.dataset.past) { pastId = b.dataset.past; go('past'); return; }
  if (b.hasAttribute('data-goto-saved')) { e.preventDefault(); viewing = SELF; go('profile'); setTimeout(() => { $('#prSaved').scrollIntoView({block:'start'}); $('#h-sv').setAttribute('tabindex','-1'); $('#h-sv').focus({preventScroll:true}); }, 50); } });
$('#pvShare').onclick = () => { const e = itOf(pastId); $('#eGuests').textContent = 'Copy this to send it anywhere, even to friends without an account.'; $('#eText').value = TL.shareText(C(e.c).name, daysOf(e)); $('#exportDlg').showModal(); };
$('#pvStart').onclick = () => { trip = newTrip(C(itOf(pastId).c)); go('new-details'); };
/* ---------- photos and ratings (added from itineraries) ---------- */
let LIS = null, UID = 0, phPending = null, thRef = null;
const SEEDPH = {'Louvre':1,'Marché des Enfants Rouges':1,'Tegallalang rice terraces':1,'Uluwatu Temple':1};
const FRPH = {mia_travels:[{src:null,place:'Gwangjang Market',city:'Seoul',kind:'food',rating:5,c:'seoul'},{src:null,place:'Uluwatu Temple',city:'Bali',kind:'sight',rating:5,c:'bali'}], 'raj.k':[{src:null,place:'Table Mountain hike',city:'Cape Town',kind:'nature',rating:5,c:'capetown'}]};
function samplePhoto(c, kind) { const col = SKIES[c] || '#e2f2ef', k = KCOL[kind] || '#2a9d8f';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs><rect width="160" height="120" fill="url(#g)"/><circle cx="124" cy="28" r="12" fill="${k}" opacity=".7"/><path d="M0 92c30-18 60-6 90-16s50-6 70 4v40H0z" fill="${k}" opacity=".35"/><g transform="translate(52 30) scale(1.1)" fill="none" stroke="#1e2b2f" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${IC[c]||IC._}</g></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg); }
Object.values(FRPH).flat().forEach(p => p.src = samplePhoto(p.c, p.kind));
const uidOf = x => x.uid || (x.uid = 'it' + (++UID));
function itemsAll() { const out = [], seen = new Set(), add = (x, c) => { if (seen.has(x)) return; seen.add(x); x.photos = x.photos || []; out.push({x, city:C(c).name}); };
  ITS.forEach(e => daysOf(e).flat().forEach(x => add(x, e.c))); if (LIS && LIS.days) LIS.days.flat().forEach(x => add(x, 'lisbon')); return out; }
const findItem = uid => { const o = itemsAll().find(o => o.x.uid === uid) || (trip && trip.days ? {x:trip.days.flat().find(x => x.uid === uid)} : null); return o && o.x; };
function rateBits(x) { const u = uidOf(x); x.photos = x.photos || []; x.rating = x.rating || 0;
  return `<div class="rb"><fieldset class="stars"><legend class="sr">Rate ${E(x.name)}</legend>${[1,2,3,4,5].map(n => `<input class="sr" type="radio" name="r-${u}" id="r-${u}-${n}" value="${n}" data-rate-u="${u}" ${x.rating===n?'checked':''}><label for="r-${u}-${n}" class="${n<=x.rating?'lit':''}"><span aria-hidden="true">★</span><span class="sr">${n} star${n>1?'s':''}</span></label>`).join('')}</fieldset>` +
    x.photos.map((p,i) => p.by && p.by !== SELF ? `<span class="th"><img src="${p.src}" alt="${E(x.name)}, photo by ${E(((USERS.find(u => u.h === p.by)) || {}).n || 'a group member')}"></span>` : `<span class="th"><img src="${p.src}" alt="">${p.all?'<span class="lock all">Public</span>':p.pub?'':'<span class="lock">Private</span>'}<button type="button" data-th="${u},${i}" aria-label="Photo ${i+1} of ${E(x.name)}, ${p.all?'public to everyone':p.pub?'shown on profile':'private'}. Open"></button></span>`).join('') +
    (x.photos.length < 6 ? `<label class="addph" for="ph-${u}">+ Photo<span class="sr"> of ${E(x.name)}</span></label><input class="sr" type="file" id="ph-${u}" data-phu="${u}" multiple accept="image/jpeg,image/png,image/gif,image/webp">` : '') + '</div>'; }
// Every photo you added (private ones too), so you can change who sees each one or remove it.
const rerender = () => { const on = $('.view.on').id; ({past:renderPast, itinerary:renderDays, profile:renderProfile})[on]?.(); if ($('#pcDlg').open) paintPc(); };
document.addEventListener('change', e => { const t = e.target;
  if (t.dataset.rateU) { const x = findItem(t.dataset.rateU); if (!x) return; x.rating = +t.value; rerender(); if (LIVE) { queueSave(tripOfItem(x)); placeIdOf(x).then(id => DB.ratePlace(id, x.rating)).then(() => { refreshInfo(cityOfItem(x).id); coinCheck(); }).catch(() => {}); } const n = document.getElementById(t.id); n && n.focus(); toast(`Rated ${x.name} ${t.value} out of 5`); }
  if (t.dataset.phu) { const x = findItem(t.dataset.phu); if (!x) return; const files = [...t.files], ok = files.filter(TL.validImage).slice(0, 6 - x.photos.length), bad = files.length - ok.length; t.value = '';
    if (bad) toast(`${bad} file${bad>1?'s':''} skipped. Use JPG, PNG, GIF or WebP under 5 MB, up to 6 per place.`);
    if (!ok.length) return; phPending = {x, files: ok, srcs: ok.map(f => URL.createObjectURL(f))};
    $('#phText').textContent = `Choose who can see ${ok.length > 1 ? 'these photos' : 'this photo'} of ${x.name}. You can change it later.`;
    $('#phPrev').innerHTML = phPending.srcs.map(s => `<img src="${s}" alt="">`).join(''); $('#phDlg').showModal(); $('#phPub').focus(); } });
const LV_DONE = {all:'Added. Every traveller can see it on this place', pub:'Added and shown on your profile', priv:'Added. Only you can see it'};
// The places database row for an itinerary stop (made on first use).
// Places in an itinerary you save join the places database (once each), so later trips need fewer API calls.
const GENERIC_NAMES = new Set(GENERIC.map(g => g[0]));
// Saving an itinerary adds its suggestions to the shared places database. On the live site only places /api/places
// signed can be added (the server checks), so nobody can slip made-up places or links in for other travellers.
async function savePlacesOf(t) { if (!LIVE || !t || !t.days) return; const forget = () => t.stops.forEach(s => { delete DBP[s.id]; });
  if (apiSite()) { const rows = TL.signedRows(t.days.flat(), x => cityOfItem(x).id, GENERIC_NAMES), token = rows.length && DB.token ? await DB.token() : null; if (!token) return;
    fetch('/api/save-places', {method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token}, body:JSON.stringify({rows})}).then(r => r.ok && forget(), () => {}); return; }
  if (!DB.savePlaces) return; const rows = TL.placeRows(t.days.flat(), x => cityOfItem(x).id, GENERIC_NAMES);
  if (rows.length) DB.savePlaces(rows).then(forget, () => {}); }
const cityOfItem = x => { const s = TL.stopOf(x), t = tripOfItem(x); return s && CITIES.some(c => c.id === s) ? C(s) : t ? t.city : trip.city; };
async function placeIdOf(x) { if (TL.isRest(x)) throw new Error('no place'); const c = cityOfItem(x), key = TL.placeKey(x.name); if (!key || !isFinite(x.lat) || !isFinite(x.lon)) throw new Error('no place');
  return DB.ensurePlace({city_id:c.id, name:x.name.slice(0, 80), name_key:key.slice(0, 80), kind:KINDS[x.kind] ? x.kind : 'activity', lat:x.lat, lon:x.lon}); }
// The Claude version keeps public photos in the browser, so they are shrunk to a small JPEG first.
const shrink = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => { const k = Math.min(1, 480 / Math.max(im.width, im.height)), cv = document.createElement('canvas');
  cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); ok(cv.toDataURL('image/jpeg', 0.7)); }; im.onerror = no; im.src = src; });
const LOCAL_DB = () => !!(window.TRAVELLER_CONFIG && window.TRAVELLER_CONFIG.local);
async function sharePhoto(x, p) { const id = await placeIdOf(x); await DB.addPlacePhoto(id, p.path, LOCAL_DB() ? await shrink(p.src) : undefined); delete PINFO[cityOfItem(x).id]; coinCheck(); }
async function phDone(level) { if (!phPending) return; const pub = level !== 'priv';
  if (LIVE) { const P = phPending; phPending = null; $('#phDlg').close(); let shared = true;
    try { for (let i = 0; i < P.files.length; i++) { const path = DB.photoPath(TL.photoFolder(level), TL.extOf(P.files[i])); await DB.upload(path, P.files[i]); const ph = {path, pub, src:P.srcs[i], ...(level === 'all' ? {all:true} : {})}; const tt = tripOfItem(P.x);
        if (tt && tt.dbId && !tt.isOwner) { await DB.addTripPhoto(tt.dbId, P.x.id, path); ph.row = true; ph.by = SELF; }
        P.x.photos.push(ph);
        if (level === 'all') try { await sharePhoto(P.x, ph); } catch (e) { shared = false; } }
      if (tripOfItem(P.x).isOwner) await saveNow(tripOfItem(P.x)); toast(shared ? LV_DONE[level] : 'Added to your profile, but it couldn’t be shared with everyone just now. Try again from the photo.'); } catch (x) { toast('Upload failed. Try again.'); } rerender(); return; }
  phPending.srcs.forEach(src => phPending.x.photos.push({src, pub, ...(level === 'all' ? {all:true} : {})})); toast(LV_DONE[level]); phPending = null; $('#phDlg').close(); rerender(); }
$('#phAll').onclick = () => phDone('all'); $('#phPub').onclick = () => phDone('pub'); $('#phPriv').onclick = () => phDone('priv');
$('#phDlg').addEventListener('cancel', e => { e.preventDefault(); phDone('priv'); });
document.addEventListener('click', e => { const b = e.target.closest('[data-th]'); if (!b) return; const [u, i] = b.dataset.th.split(','), x = findItem(u), p = x.photos[+i]; thRef = {x, i:+i, b};
  $('#thTitle').textContent = x.name; $('#thImg').src = p.src; const lv = TL.photoLevel(p); $('#thText').textContent = LV_TEXT[lv];
  $$('[name=thLv]').forEach(r => { r.checked = r.value === lv; }); $('#thDlg').showModal(); });
const LV_TEXT = {all:'Every traveller can see it on this place’s card, and friends see it on your profile.', pub:'Friends can see it on your profile.', priv:'Private. Only you can see it.'};
$$('[name=thLv]').forEach(r => r.addEventListener('change', async () => { const x = thRef.x, p = x.photos[thRef.i], from = TL.photoLevel(p), to = r.value; if (from === to) return;
  try { if (LIVE && p.path) { const np = TL.movePath(p.path, to); if (from === 'all') await DB.removePlacePhoto(p.path); if (np !== p.path) { await DB.move(p.path, np); if (p.row) await DB.moveTripPhoto(p.path, np); p.path = np; } if (to === 'all') await sharePhoto(x, p); if (from === 'all') delete PINFO[cityOfItem(x).id]; } }
  catch (e) { toast('Couldn’t change that photo. Try again.'); const c = $(`[name=thLv][value="${from}"]`); if (c) c.checked = true; return; }
  p.pub = to !== 'priv'; if (to === 'all') p.all = true; else delete p.all; if (LIVE) queueSave(tripOfItem(x)); $('#thText').textContent = LV_TEXT[to]; toast(LV_DONE[to].replace('Added', 'Done')); rerender(); }));
$('#thRm').onclick = () => { const p = thRef.x.photos.splice(thRef.i, 1)[0]; if (LIVE) { if (p.all) { DB.removePlacePhoto(p.path).catch(() => {}); delete PINFO[cityOfItem(thRef.x).id]; } if (p.row) DB.removeTripPhoto(p.path).catch(() => {}); DB.remove([p.path]).catch(() => {}); if (!p.row) queueSave(tripOfItem(thRef.x)); } if (p.src.startsWith('blob:')) URL.revokeObjectURL(p.src); $('#thDlg').close(); toast('Photo removed'); rerender(); };
$('#thClose').onclick = () => $('#thDlg').close();
let stkData = null;
const STK = {foodie:'Awarded for trying 10 food spots: markets, cafés, street food and restaurants all count.', globetrotter:'Awarded for visiting 5 different countries.', squad:'Awarded for planning 3 trips with friends.', cities:'Awarded for visiting 10 different cities.', slow:'Awarded for spending 30 nights away in total.'};
$('#prLevel').addEventListener('click', e => { const b = e.target.closest('[data-stk]'); if (!b || !stkData) return; const r = stkData.rw.find(x => x.id === b.dataset.stk);
  $('#sBody').innerHTML = `<div class="sticker stk-big ${r.earned?'on':''}" aria-hidden="true"><svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[r.id]}</svg></div>
    <h2 id="sTitle">${r.name}</h2><p class="pill ${r.earned?'hot':''}" style="display:inline-flex">${r.earned ? 'Earned' : 'Locked'}</p><p class="meta" style="margin-top:10px">${STK[r.id]}</p>` +
    (r.earned ? '' : `<div class="lbar" role="progressbar" aria-label="${r.name} progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(r.progress*100)}"><i style="width:${r.progress*100}%"></i></div><p class="meta">${Math.round(r.progress*100)}% there. ${stkData.mine ? 'Goal' : E(stkData.name)+'’s goal'}: ${r.goal.toLowerCase()}.</p>`);
  stkBtn = b; $('#stkDlg').showModal(); $('#sClose').focus(); });
let stkBtn = null;

// Avatar, coins and shop. The database awards and spends coins; the page shows them and asks it to buy or wear items.
let COINS = null, AVLV = 1, shopCat = AV.CATS[0][0], shopArm = null, shopBtn = null;
const LOOKS = {};
const COIN = '<svg class="coin" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="8.5" fill="#f7d154" stroke="#c9a12a" stroke-width="1.5"/><path d="M10 5.2l1.4 3 3.2.4-2.4 2.2.7 3.2-2.9-1.6-2.9 1.6.7-3.2-2.4-2.2 3.2-.4z" fill="#fff6d6" stroke="#c9a12a" stroke-width="1"/></svg>';
const coinsN = n => `${n.toLocaleString()} coin${n === 1 ? '' : 's'}`;
const ICON_BAG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2"/></svg>';
const ICON_INFO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';
const hourNow = () => new Date().getHours();
let earnOpen = false, AVPROG = 0;
const AVSEEN = {};
// The level card: a quiet picture of this level's trip, ten footprints for how far along you are, and (for you) coins and the shop as icons.
function paintAvatar(level, mine, h, name, progress = 0) { const box = $('#avCard'); if (!box) return; if (mine) { AVLV = level; AVPROG = progress; }
  // The progress bar is the trip itself: show where the traveller was last time, then let them walk on to where they are now.
  const key = (mine ? '~' : h) + ':' + level, from = key in AVSEEN ? AVSEEN[key] : progress; AVSEEN[key] = progress;
  const sc = AV.sceneFor(level), look = mine ? (COINS ? COINS.look : {}) : (LOOKS[h] || {});
  const pips = n => Array.from({length: AV.PIPS}, (_, i) => `<i${i < n ? ' class="on"' : ''} style="--i:${i}"></i>`).join('');
  const coins = !mine ? '' : !LIVE ? '<p class="meta">Sign in to earn coins and dress up your traveller.</p>' : !COINS ? '<p class="meta">Counting your coins…</p>' :
    `<div class="coinbar"><p class="coinrow" aria-label="${coinsN(COINS.coins)}">${COIN}<b>${COINS.coins.toLocaleString()}</b></p>
      <button class="btn icon" type="button" id="earnBtn" aria-expanded="${earnOpen}" aria-controls="earnList" aria-label="How to earn coins">${ICON_INFO}</button>
      <button class="btn go" type="button" id="shopOpen" aria-haspopup="dialog" aria-label="Shop for your traveller">${ICON_BAG}<span>Shop</span></button></div>
    <div class="earn" id="earnList"${earnOpen ? '' : ' hidden'}><ul>${Object.values(AV.COIN_RULES).map(r => `<li><span>${E(r.label)}</span><b>+${r.coins}</b></li>`).join('')}</ul><p class="hint">Each place earns once. Up to ${AV.DAILY_CAP} coins a day (${COINS.today} so far).</p></div>`;
  box.innerHTML = `<div class="avpic">${AV.avatarSvg({level, look, name: mine ? 'You' : name, hour: hourNow(), progress: from})}</div>` +
    `<div class="avmeta"><span class="avwhere">${E(sc.place)}</span><div class="pips" role="img" aria-label="${AV.stepsText(level, from)}">${pips(AV.litCount(level, from))}</div></div>`;
  const cb = $('#avCoins'); if (cb) cb.innerHTML = coins;
  if (from !== progress) requestAnimationFrame(() => requestAnimationFrame(() => { const m = AV.move(level, progress), g = box.querySelector('.mover'), n = AV.litCount(level, progress); if (g) g.style.transform = m.css; box.querySelectorAll('.pips i').forEach((d, i) => d.classList.toggle('on', i < n)); const pp = box.querySelector('.pips'); if (pp) pp.setAttribute('aria-label', AV.stepsText(level, progress)); })); }
document.addEventListener('click', e => { const b = e.target.closest('#earnBtn'); if (!b) return; earnOpen = !earnOpen; b.setAttribute('aria-expanded', earnOpen); $('#earnList').hidden = !earnOpen; });
// Ask the database for your coins; if they went up since last time, say so.
async function coinCheck() { if (!LIVE || !window.DB || !DB.myCoins) return; const before = COINS ? COINS.coins : null;
  try { COINS = await DB.myCoins(); } catch (e) { return; }
  const g = AV.coinGain(before, COINS.coins), pop = $('#coinPop');
  if (g && pop) { pop.innerHTML = `${COIN}<span>${g}</span>`; pop.classList.remove('on'); void pop.offsetWidth; pop.classList.add('on'); clearTimeout(pop.t); pop.t = setTimeout(() => pop.classList.remove('on'), 3200); }
  if (location.hash === '#profile' && viewing === SELF && $('#avCard')) paintAvatar(AVLV, true); }
async function friendLook(h) { if (!LIVE || !DB.looks || h in LOOKS) return; const id = idOf(h); if (!id) return;
  try { const r = await DB.looks([id]); LOOKS[h] = (r[0] && r[0].look) || {}; } catch (e) { return; }
  if (viewing === h && $('#avCard')) { const st = TL.travelStats((HIST[h] || []).map(t => ({...t, city:t.c, country:C(t.c).country}))), li = TL.levelInfo(TL.points(st)); paintAvatar(li.level, false, h, user(h).n, li.progress); } }

function shopButton(i) { const n = E(i.name), d = `data-sitem="${i.id}"`;
  if (i.state === 'worn') return `<button class="btn" type="button" ${d} data-act="off" aria-label="Take off ${n}">Take off</button>`;
  if (i.state === 'owned') return `<button class="btn go" type="button" ${d} data-act="wear" aria-label="Wear ${n}">Wear</button>`;
  if (i.state === 'buy') return shopArm === i.id ? `<button class="btn go" type="button" ${d} data-act="buy" aria-label="Confirm: spend ${i.price} coins on ${n}">Spend ${i.price}?</button>`
    : `<button class="btn" type="button" ${d} data-act="arm" aria-label="Buy ${n} for ${i.price} coins">${COIN}${i.price}</button>`;
  return `<button class="btn" type="button" ${d} data-act="short" aria-disabled="true" aria-label="${n}, ${i.price} coins. You need ${i.need} more">${COIN}${i.price}</button>`; }
function paintShop() { const c = COINS; $('#shopCoins').textContent = coinsN(c.coins);
  const arm = shopArm && AV.ITEM[shopArm];
  $('#shopPrev').innerHTML = AV.avatarSvg({level:AVLV, look:arm ? {...c.look, [arm.slot]:arm.id} : c.look, name: arm ? `Trying on ${arm.name}` : 'You', hour: hourNow(), progress: AVPROG});
  $('#shopCats').innerHTML = AV.CATS.map(([k, n]) => `<button type="button" class="chip" data-scat="${k}" aria-pressed="${k === shopCat}">${n}</button>`).join('');
  $('#shopList').innerHTML = AV.shopView({coins:c.coins, owned:c.owned, look:c.look, cat:shopCat}).map(i => `<li class="sitem r-${i.rarity}${i.state === 'worn' ? ' on' : ''}">${AV.itemThumb(i.id)}<b>${E(i.name)}</b><span class="rar">${AV.RARITY_NAME[i.rarity]}${i.state === 'worn' ? ' · wearing' : i.state === 'owned' ? ' · yours' : ''}</span>${shopButton(i)}${i.state === 'short' ? `<span class="meta">${i.need} more</span>` : ''}</li>`).join(''); }
const shopSay = m => { $('#shopSay').textContent = ''; setTimeout(() => { $('#shopSay').textContent = m; }, 50); };
const shopFocus = id => { const b = $(`#shopList [data-sitem="${id}"]`); if (b) b.focus(); };
document.addEventListener('click', e => { const b = e.target.closest('#shopOpen'); if (!b || !COINS) return; shopBtn = b; shopArm = null; paintShop(); $('#shopDlg').showModal(); $('#shopCats [aria-pressed=true]').focus(); });
$('#shopCats').addEventListener('click', e => { const b = e.target.closest('[data-scat]'); if (!b) return; shopCat = b.dataset.scat; shopArm = null; paintShop(); $(`#shopCats [data-scat="${shopCat}"]`).focus(); });
$('#shopList').addEventListener('click', async e => { const b = e.target.closest('[data-sitem]'); if (!b || b.dataset.busy) return; const i = AV.ITEM[b.dataset.sitem], act = b.dataset.act; if (!i) return;
  if (act === 'short') { shopSay(`You need ${i.price - COINS.coins} more coins for the ${i.name}. Add places, photos and ratings to earn them.`); toast(`${i.price - COINS.coins} more coins needed`); return; }
  if (act === 'arm') { shopArm = i.id; paintShop(); shopFocus(i.id); shopSay(`Trying on the ${i.name}. Press again to spend ${i.price} coins.`); return; }
  b.dataset.busy = '1';
  try { if (act === 'buy') { COINS = await DB.buyItem(i.id); shopArm = null; COINS.look = await DB.setLook({...COINS.look, [i.slot]:i.id}); shopSay(`The ${i.name} is yours, and you’re wearing it.`); toast(`${i.name} bought`); }
    else { COINS.look = await DB.setLook(AV.wear(COINS.look, i.id)); shopSay(act === 'off' ? `Took off the ${i.name}.` : `Wearing the ${i.name}.`); }
  } catch (x) { shopSay(x && /more coins|already have|isn’t in the shop/.test(x.message) ? x.message : 'That didn’t work. Try again.'); try { COINS = await DB.myCoins(); } catch (y) { /* keep what we had */ } shopArm = null; }
  paintShop(); shopFocus(i.id); paintAvatar(AVLV, true); });
$('#shopClose').onclick = () => $('#shopDlg').close();
$('#shopDlg').addEventListener('close', () => { shopArm = null; if (shopBtn && document.contains(shopBtn)) shopBtn.focus(); else if ($('#shopOpen')) $('#shopOpen').focus(); });
$('#shopDlg').addEventListener('click', e => { if (e.target === $('#shopDlg')) $('#shopDlg').close(); });
$('#sClose').onclick = () => $('#stkDlg').close();
$('#stkDlg').addEventListener('close', () => stkBtn && stkBtn.focus());
$('#stkDlg').addEventListener('click', e => { if (e.target === $('#stkDlg')) $('#stkDlg').close(); });
const ref = s => s.split(',').map(Number);
document.addEventListener('click', e => { const b = e.target.closest('[data-prof]'); if (!b) return; viewing = b.dataset.prof; e_prof = true; go('profile'); });
/* edit profile */
let draft = null;
function edPaint() { $('#edAv').innerHTML = draft.photo ? `<span class="av xl" aria-hidden="true"><img src="${draft.photo}" alt=""></span>` : av(draft.name || '?','var(--peach)').replace('class="av"','class="av xl"');
  $$('[data-ed]').forEach(el => styleChips(el, draft, false)); $('#edKmOut').textContent = draft.maxKm + ' km'; }
$('#profile').addEventListener('click', e => { if (!e.target.closest('#edOpen')) return;
  draft = {...ME, file:null, vibes:new Set(ME.vibes), prefs:new Set(ME.prefs), diet:new Set(ME.diet)};
  const own = LIVE && window.TRAVELLER_CONFIG.local; $('#edUserBox').hidden = !own; $('#edUser').value = ME.handle || '';
  $('#edName').value = own && ME.name === ME.handle ? '' : ME.name; $('#edLoc').value = ME.loc; $('#edErr').textContent = '';
  $('#locList').innerHTML = CITIES.map(c => `<option value="${E(c.name)}, ${E(c.country)}">`).join('');
  $('#edMode').innerHTML = MODES.map(([k,l]) => `<option value="${k}" ${k===ME.mode?'selected':''}>${l}</option>`).join('');
  $('#edKm').value = ME.maxKm; edPaint(); $('#edTitle').textContent = 'Edit profile'; $('#editDlg').showModal(); (own ? $('#edUser') : $('#edName')).focus(); if (own) $('#edUser').select(); });
// first sign-in: ask for location and travel style straight away
function setupIfNew() { if (!ME.isNew) return; ME.isNew = false; location.hash = 'profile'; show();
  setTimeout(() => { const b = $('#edOpen'); if (!b) return; b.click(); $('#edTitle').textContent = 'Set up your profile'; }, 60); }
$('#editDlg').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; const v = b.dataset.v, set = setOf(draft, b.closest('[data-ed]').dataset.ed, v);
  set.has(v) ? set.delete(v) : set.add(v); b.setAttribute('aria-pressed', set.has(v)); });
$('#edPhoto').addEventListener('change', e => { const f = e.target.files[0]; if (!f) return; draft.file = f;
  if (!TL.validImage(f)) { $('#edErr').textContent = 'Use a JPG, PNG, GIF or WebP image under 5 MB.'; return; }
  $('#edErr').textContent = ''; draft.photo = URL.createObjectURL(f); edPaint(); });
$('#edPhotoRm').onclick = () => { draft.photo = null; draft.file = null; edPaint(); };
$('#edName').addEventListener('input', e => { draft.name = e.target.value; });
$('#edKm').addEventListener('input', e => { draft.maxKm = +e.target.value; $('#edKmOut').textContent = draft.maxKm + ' km'; });
$('#edCancel').onclick = () => $('#editDlg').close();
$('#edForm').addEventListener('submit', async e => { e.preventDefault(); const name = $('#edName').value.trim();
  if (!name) { $('#edErr').textContent = 'Add a display name.'; $('#edName').focus(); return; }
  if (!$('#edUserBox').hidden && $('#edUser').value.trim().toLowerCase() !== ME.handle) {
    try { const p = await DB.setUsername($('#edUser').value); ME.handle = draft.handle = p.username; } catch (x) { $('#edErr').textContent = x.message + '.'; $('#edUser').focus(); return; } }
  if (LIVE) { try { await liveSaveProfile(name); } catch (x) { $('#edErr').textContent = 'Couldn’t save your profile. Try again.'; return; } }
  delete draft.file; Object.assign(ME, draft, {name, loc:$('#edLoc').value.trim().slice(0,60), mode:$('#edMode').value}); $('#editDlg').close(); paintMe(); renderProfile(); toast('Profile saved'); });
/* ---------- live mode: Supabase-backed data ---------- */
let TRIPS = [];
const ID2H = {};
const keyOf = id => id === DB.user.id ? SELF : ID2H[id] || 'id:' + id;
const idOf = h => h === SELF ? DB.user.id : /^id:/.test(h) ? h.slice(3) : (USERS.find(u => u.h === h) || {}).id;
const packOpts = os => os.map(({id,name,kind,lat,lon,blurb,src,extra,source,book,exact,cost,where,vibes,sig,workshops}) => ({id,name,kind,lat,lon,blurb,src,extra:!!extra,...(Array.isArray(workshops) && workshops.length ? {workshops:TL.cleanWorkshops(workshops)} : {}),...(source ? {source} : {}),...(typeof book === 'string' && /^https:\/\//.test(book) ? {book:book.slice(0, 500)} : {}),...(exact ? {exact:true} : {}),...(cost ? {cost:String(cost).slice(0, 30)} : {}),...(where ? {where:String(where).slice(0, 80)} : {}),...(Array.isArray(vibes) && vibes.length ? {vibes:vibes.slice(0, 8)} : {}),...(typeof sig === 'string' && /^[0-9a-f]{32}$/.test(sig) ? {sig} : {})}));
function tripRow(t) {
  return {city_id:t.city.id, stops:t.stops.map(s => ({id:s.id, nights:s.nights})), start_date:t.start, nights:t.nights, people:t.people, mode:t.mode, max_km:t.maxKm,
    prefs:{vibes:[...t.vibes], prefs:[...t.prefs], diet:[...t.diet], stays:TL.cleanStays(t.stays, t.stops.map(s => s.id)), legModes:t.legModes || {}, flights:TL.cleanFlights(t.flights), budget:TL.cleanBudget(t.budget), cur:TL.cleanCur(t.cur), removed:TL.cleanRemoved(t.removed), times:TL.cleanTimes(t.times, (t.days || []).length), ...(t.sig ? {sig:t.sig} : {})}, options:packOpts(t.options), days:TL.packDays(t.days),
    guests:t.friends.filter(f => f.st === 'guest').map(f => f.name), saved:!!t.saved};
}
function rowToTrip(r, mem) {
  const t = {dbId:r.id, ownerId:r.owner, isOwner:r.owner === DB.user.id, city:C(r.city_id), stops:Array.isArray(r.stops) && r.stops.length ? r.stops.filter(s => s && CITIES.some(c => c.id === s.id)) : [{id:r.city_id, nights:r.nights}], start:r.start_date, nights:r.nights, people:r.people,
    vibes:new Set(r.prefs.vibes || []), prefs:new Set(r.prefs.prefs || []), diet:new Set(r.prefs.diet || []), mode:r.mode, maxKm:r.max_km,
    options:r.options && r.options.length ? r.options : placesFor(C(r.city_id)), votes:{}, days:r.days, hist:[], saved:r.saved, myStatus:null};
  t.stays = TL.cleanStays(r.prefs.stays, t.stops.map(s => s.id)); t.legModes = TL.cleanLegModes(r.prefs.legModes); t.flights = TL.cleanFlights(r.prefs.flights) || undefined; t.budget = TL.cleanBudget(r.prefs.budget) || undefined; t.cur = r.prefs.cur ? TL.cleanCur(r.prefs.cur) : undefined; t.removed = TL.cleanRemoved(r.prefs.removed); t.times = TL.cleanTimes(r.prefs.times, (r.days || []).length); t.sig = typeof r.prefs.sig === 'string' && /^[a-z0-9]{1,16}$/.test(r.prefs.sig) ? r.prefs.sig : undefined;
  t.phase = TL.tripPhase(t.start, t.nights, today);
  const others = mem.filter(m => m.trip_id === r.id && m.user_id !== DB.user.id).map(m => ({h:keyOf(m.user_id), st:m.status === 'joined' ? 'in' : 'pending', picked:!!m.picked_at}));
  if (!t.isOwner) others.unshift({h:keyOf(r.owner), st:'in'});
  const mine = mem.find(m => m.trip_id === r.id && m.user_id === DB.user.id); t.myStatus = mine ? mine.status : null; t.myPicked = !!(mine && mine.picked_at);
  t.friends = [...others, ...(r.guests || []).map(name => ({name, st:'guest'}))];
  if (t.days) t.days.forEach(d => d.forEach(x => { x.photos = x.photos || []; }));
  return t;
}
// Points and profile stats count only check-ins: stops people said they went to, and where they went instead.
const CI = {}; // trip id -> user key -> check-in rows
const checksOf = (t, h) => ((CI[t.dbId] || {})[h || SELF]) || [];
const tripStats = (t, h) => { const conf = TL.confirmedStats(t.days || [], checksOf(t, h)); return {c:t.city.id, when:parseDate(t.start).toLocaleDateString(undefined,{month:'short',year:'numeric'}), nights:t.nights, group:t.people, mode:t.mode, food:conf.food, acts:conf.acts, items:conf.items, confirmed:conf.checked > 0}; };
function rebuildDerived() {
  const own = TRIPS.filter(t => t.isOwner && t.days).sort((a,b) => b.start.localeCompare(a.start));
  ITS = own.map(t => ({id:t.dbId, c:t.city.id, when:tripStats(t).when, nights:t.nights + 1, saved:t.saved, trip:t}));
  Object.keys(HIST).forEach(k => delete HIST[k]); Object.keys(FRPH).forEach(k => delete FRPH[k]);
  HIST[SELF] = TRIPS.filter(t => t.phase !== 'upcoming' && t.days).map(t => tripStats(t)).filter(x => x.confirmed);
  TRIPS.filter(t => !t.isOwner && t.phase === 'past' && FR.friends.includes(keyOf(t.ownerId))).forEach(t => { const h = keyOf(t.ownerId), st = tripStats(t, h);
    if (st.confirmed) (HIST[h] = HIST[h] || []).push(st);
    (FRPH[h] = FRPH[h] || []).push(...TL.profilePhotos(t.days.flat().map(x => ({x, city:t.city.name}))).map(p => ({...p, c:t.city.id}))); });
}
// Group members' photos live in their own table: add them to the matching stop on each trip.
function mergeTripPhotos(rows) { rows.forEach(r => { const t = TRIPS.find(x => x.dbId === r.trip_id), x = t && (t.days || []).flat().find(y => y.id === r.item_id); if (!x || x.photos.some(p => p.path === r.path)) return;
  const lv = r.path.split('/')[1]; x.photos.push({path:r.path, pub:lv !== 'private', ...(lv === 'everyone' ? {all:true} : {}), row:true, by:keyOf(r.user_id)}); }); }
async function signAll() {
  const ph = []; TRIPS.forEach(t => (t.days || []).flat().forEach(x => (x.photos || []).forEach(p => p.path && !p.src && ph.push(p))));
  const paths = [...new Set(ph.map(p => p.path))]; if (ME.avatarPath) paths.push(ME.avatarPath); USERS.forEach(u => u.avatarPath && paths.push(u.avatarPath));
  const urls = await DB.sign(paths).catch(() => ({}));
  ph.forEach(p => { p.src = urls[p.path] || ''; }); if (ME.avatarPath) ME.photo = urls[ME.avatarPath] || null; USERS.forEach(u => { u.photo = u.avatarPath ? urls[u.avatarPath] || null : null; });
  Object.values(FRPH).flat().forEach(p => { if (!p.src && p.path) p.src = urls[p.path] || ''; });
}
async function loadAll() {
  refreshPlus();
  const p = await DB.myProfile(), st = p.style || {};
  Object.assign(ME, {isNew:!Object.keys(st).length, id:p.id, handle:p.username, name:p.display_name, loc:p.location || '', avatarPath:p.avatar_path, photo:null,
    vibes:new Set(st.vibes || ['Foodie','Culture']), prefs:new Set(st.prefs || []), diet:new Set(st.diet || []), mode:st.mode || 'transit', maxKm:st.maxKm || 6});
  const cons = await DB.connections();
  USERS.length = 0; FR.friends.length = FR.incoming.length = FR.sent.length = 0; Object.keys(ID2H).forEach(k => delete ID2H[k]);
  cons.forEach(c => { USERS.push({h:c.username, n:c.display_name, c:TL.colorFor(c.username), id:c.user_id, fid:c.friendship_id}); ID2H[c.user_id] = c.username;
    (c.status === 'accepted' ? FR.friends : c.incoming ? FR.incoming : FR.sent).push(c.username); });
  [LOCS, STY, INFO].forEach(o => Object.keys(o).forEach(k => delete o[k]));
  (await DB.profiles(FR.friends.map(idOf))).forEach(f => { const s2 = f.style || {}, u = USERS.find(x => x.h === f.username); if (u) u.avatarPath = f.avatar_path || null; LOCS[f.username] = f.location || ''; STY[f.username] = [...(s2.vibes || []), ...(s2.prefs || [])]; });
  const rows = await DB.trips(), mem = await DB.members(rows.map(r => r.id));
  TRIPS = rows.map(r => rowToTrip(r, mem));
  FR.friends.forEach(h => { const id = idOf(h); INFO[h] = {trips:[...new Set(TRIPS.filter(t => t.ownerId === id || t.friends.some(f => f.h === h)).map(t => t.city.name))], style:STY[h] || []}; });
  Object.keys(CI).forEach(k => delete CI[k]);
  try { (await DB.checkins([DB.user.id, ...FR.friends.map(idOf).filter(Boolean)])).forEach(c => { const h = keyOf(c.user_id); ((CI[c.trip_id] = CI[c.trip_id] || {})[h] = CI[c.trip_id][h] || []).push(c); }); } catch (x) { /* points show once check-ins load */ }
  try { mergeTripPhotos(await DB.tripPhotos(TRIPS.filter(t => t.days && t.phase !== 'upcoming').map(t => t.dbId))); } catch (x) { /* group photos show next time */ }
  rebuildDerived(); await signAll(); paintMe(); setTimeout(askCheckin, 1200); setTimeout(loadUpdates, 1500);
}
/* ---------- site updates from admins: a major one pops up once per account, every one lists under What's new ---------- */
let UPDATES = { seen_at: null, updates: [] };
const DEMO_UPDATES = { seen_at: '2026-12-05T00:00:00Z', updates: [
  { id: 2, level: 'minor', title: 'Opening times on places', body: 'Place details now show when each place is open.', published_at: '2026-12-07T09:00:00Z' },
  { id: 1, level: 'major', title: 'Plan with friends', body: 'Add friends to a trip and vote on places together.', version: '1.0', published_at: '2026-12-01T09:00:00Z' }] };
const NEWS_SHOWN = 3;
function paintUpdates() { const u = LIVE ? UPDATES : DEMO_UPDATES, list = TN.whatsNew(u.updates, u.seen_at), box = $('#newsBox'); if (!box) return;
  box.hidden = !list.length;
  $('#newsList').innerHTML = list.map((x, i) => { const d = new Date(x.published_at);
    return `<li${i >= NEWS_SHOWN ? ' hidden' : ''}><details${x.fresh ? ' open' : ''}><summary><b>${E(x.title)}</b>${x.fresh ? '<span class="pill hot">New</span>' : ''}</summary><p class="meta">${E(x.body)}</p>
      <p class="meta"><time datetime="${E(x.published_at)}">${E(isNaN(d) ? '' : d.toLocaleDateString(undefined, {day:'numeric', month:'short', year:'numeric'}))}</time>${x.version ? ` · Version ${E(x.version)}` : ''}</p></details></li>`; }).join('');
  const more = $('#newsMore'); more.hidden = list.length <= NEWS_SHOWN; more.setAttribute('aria-expanded', 'false'); more.textContent = 'Show older updates'; }
$('#newsMore').onclick = () => { const more = $('#newsMore'), open = more.getAttribute('aria-expanded') !== 'true';
  document.querySelectorAll('#newsList li').forEach((li, i) => { if (i >= NEWS_SHOWN) li.hidden = !open; });
  more.setAttribute('aria-expanded', String(open)); more.textContent = open ? 'Show fewer updates' : 'Show older updates'; };
const seenUpdates = () => DB.seenUpdates().catch(() => { /* shows once more next time */ });
async function loadUpdates() {
  try { UPDATES = (await DB.myUpdates()) || UPDATES; } catch (x) { return; }
  paintUpdates();
  const p = TN.updatePopup(UPDATES.updates, UPDATES.seen_at);
  if (p) showUpdate(p, 0); else if (TN.whatsNew(UPDATES.updates, UPDATES.seen_at).some(x => x.fresh)) seenUpdates();
}
// Waits for any other pop-up (level up, check-in) to close first, then marks updates seen once this one is closed.
function showUpdate(p, tries) { if (document.querySelector('dialog[open]') || location.hash === '#auth') { if (tries < 20) setTimeout(() => showUpdate(p, tries + 1), 3000); return; }
  $('#upTitle').textContent = p.update.title; $('#upText').textContent = p.update.body;
  $('#upVer').textContent = p.update.version ? ` · version ${p.update.version}` : '';
  $('#upMore').textContent = p.more ? `Plus ${p.more} more update${p.more === 1 ? '' : 's'} under What’s new on your home page.` : '';
  const io = window.PWA && PWA.installState ? TN.installOffer(p.update, PWA.installState()) : null, ib = $('#upInst'), it = $('#upInstTxt'), close = $('#updDlg [data-close-dialog]');
  ib.hidden = !(io && io.button); it.hidden = !(io && io.text); it.textContent = io ? io.text : '';
  close.classList.toggle('go', ib.hidden);
  ib.onclick = () => { PWA.install().finally(() => { ib.hidden = true; close.classList.add('go'); close.focus(); }); };
  const d = $('#updDlg'); d.addEventListener('close', seenUpdates, { once: true }); d.showModal(); (ib.hidden ? close : ib).focus(); }
/* ---------- notices: a member finished choosing, or the itinerary is ready ---------- */
let NOTICES = [], noticesAt = 0;
// Repeats of the same alert (same person, trip and change) show as one line; dismissing it clears them all.
async function refreshNotices(force) { if (!LIVE || (!force && Date.now() - noticesAt < 30000)) { paintNotices(); return; } noticesAt = Date.now();
  try { NOTICES = TN.collapseNotices(await DB.notices()); } catch (x) { NOTICES = []; } paintNotices(); }
const fullTime = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString(undefined, {weekday:'short', day:'numeric', month:'short', hour:'numeric', minute:'2-digit'}); };
const sentAt = iso => `<time class="meta" datetime="${E(iso)}" title="${E(fullTime(iso))}" data-ago>${E(TN.agoText(iso))}</time><span class="vh"> (${E(fullTime(iso))})</span>`;
function paintNotices() { const box = $('#notices'); if (!box) return;
  const rows = NOTICES.map(n => { const t = TRIPS.find(x => x.dbId === n.trip_id), h = keyOf(n.actor), u = user(h) || {n:'Someone', c:'#e3e8f2'}; if (!t) return '';
    const what = n.kind === 'built' ? `made the ${E(t.city.name)} itinerary` : n.kind === 'updated' ? `rebuilt the ${E(t.city.name)} itinerary with new picks` : n.kind === 'left' ? `left your ${E(t.city.name)} trip` : n.kind === 'edited' ? `${E(n.detail || 'changed the plan')} in the ${E(t.city.name)} itinerary` : n.kind === 'remove' ? `asked to remove a stop from the ${E(t.city.name)} itinerary` : `finished choosing for ${E(t.city.name)}`;
    return `<div class="note">${av(u.n, u.c)}<p><b>${E(u.n)}</b> ${what}<br>${sentAt(n.created_at)}</p><span><button class="btn sm go" type="button" data-notice="${n.id}">${n.kind === 'built' || n.kind === 'updated' || n.kind === 'edited' ? 'See it' : n.kind === 'remove' ? 'Review' : 'Open'}</button> <button class="btn sm" type="button" data-notice-x="${n.id}" aria-label="Dismiss: ${E(u.n)} ${what}">✕</button></span></div>`; }).filter(Boolean);
  box.innerHTML = rows.length > 1 ? `<p class="noticesTop"><button class="link" type="button" data-notices-clear>Clear all ${rows.length} alerts</button></p>${rows.join('')}` : rows.join('');
  $('#waitEmpty').hidden = !LIVE || !!($('#waitCi').children.length + $('#waitTrips').children.length + FR.incoming.length + box.children.length); }
// Keep "5 min ago" honest while the page stays open.
setInterval(() => document.querySelectorAll('[data-ago]').forEach(el => { el.textContent = TN.agoText(el.getAttribute('datetime')); }), 60000);
document.addEventListener('click', async e => { const b = e.target.closest('[data-notice],[data-notice-x],[data-notices-clear]'); if (!b) return;
  if (b.hasAttribute('data-notices-clear')) { const all = NOTICES; NOTICES = []; paintNotices();
    try { await DB.clearNotices(); toast('Alerts cleared.'); } catch (x) { NOTICES = all; paintNotices(); toast('Couldn’t clear your alerts. Try again.'); }
    const f = $('#notices button') || $('#h-home'); f && f.focus(); return; }
  const id = String(b.dataset.notice || b.dataset.noticeX), n = NOTICES.find(x => String(x.id) === id); if (!n) return;
  NOTICES = NOTICES.filter(x => x !== n); try { await DB.readNotices(n.ids || [n.id]); } catch (x) { /* shows again next time */ }
  if (b.dataset.notice) openTrip(n.trip_id, n.kind === 'options' || n.kind === 'picked' ? 'options' : 'itinerary'); else { paintNotices(); const f = $('#notices button') || $('#h-home'); f && f.focus(); } });
function liveHomeCards() {
  const up = TRIPS.filter(t => t.phase === 'upcoming').sort((a,b) => a.start.localeCompare(b.start));
  const now = TL.happeningNow(TRIPS, inTripMe), past = TRIPS.filter(t => t.isOwner && t.phase === 'past').slice(0, 4);
  const invites = TRIPS.filter(t => t.myStatus === 'invited');
  $('#heroSub').textContent = up.length || now ? `${up.length} upcoming trip${up.length===1?'':'s'}${now ? ' and one happening now' : ''}${invites.length ? `, and ${invites.length} invite${invites.length>1?'s':''} waiting for you` : ''}.` : 'No trips yet. Pick somewhere on the globe to start your first one.';
  $('#nowSec').hidden = !now;
  if (now) { const s0 = parseDate(now.start), day = Math.round((today - s0) / 864e5) + 1, tot = now.nights + 1, d = (now.days || [])[day - 1] || [];
    $('#nowBox').innerHTML = `<div class="ring" style="--p:${Math.round(day/tot*100)}"><b>Day<br>${day}/${tot}</b></div><div><h3>${E(now.city.name)}, ${E(now.city.country)}</h3><p class="meta">${d.length ? 'Today: ' + E(d.map(x => x.name).join(', ')) : 'Nothing planned today.'}</p></div><button class="btn" type="button" data-trip="${now.dbId}">Today’s plan</button>`; }
  $('#upcoming').innerHTML = up.map(t => { const n = Math.round((parseDate(t.start) - today) / 864e5), group = t.friends.length + 1;
    return postcard(t.city, `<span class="pill ${t.days ? '' : 'hot'}">${t.days ? 'Itinerary ready' : 'Voting open'}</span> <span class="meta">${group > 1 ? group + ' going' : 'Solo'} · ${TL.lengthText(t.nights)}</span>`, n === 1 ? 'Tomorrow' : `${n} days`, `data-trip="${t.dbId}"`, !LIVE || t.isOwner ? t.dbId : null); }).join('')
    || `<p class="meta">No upcoming trips. <button class="link" type="button" data-new style="padding:0;min-height:0">Plan one now</button></p>`;
  $('#recentSec').hidden = !past.length;
  $('#recent').innerHTML = past.map(t => { const r = (t.days || []).flat().filter(x => x.rating), avg = r.length ? (r.reduce((a,x) => a + x.rating, 0) / r.length).toFixed(1) : '';
    return postcard(t.city, `<span class="meta">${E(tripStats(t).when)} · ${t.days ? t.days.flat().length + ' places' : 'No itinerary'}</span>`, avg ? '★ ' + avg : 'Rate it', t.days ? `data-past="${t.dbId}"` : `data-trip="${t.dbId}"`); }).join('');
  refreshNotices();
  $('#waitTrips').innerHTML = invites.map(t => { const h = keyOf(t.ownerId), u = user(h); return `<div class="note">${av(u.n,u.c)}<p><b>${E(u.n)}</b> invited you to ${E(t.city.name)}</p><button class="btn sm go" type="button" data-trip="${t.dbId}">Vote</button></div>`; }).join('');
  paintDueCheckins();
}
async function openTrip(id, view, quiet) {
  let t = TRIPS.find(x => x.dbId === id); if (!t) return;
  try { if (t.myStatus === 'invited') { await DB.join(t.dbId); t.myStatus = 'joined'; }
    if (!t.isOwner) { const rows = await DB.trips(), r = rows.find(x => x.id === id); if (r) { const mem = await DB.members([id]), fresh = rowToTrip(r, mem); TRIPS = TRIPS.map(x => x.dbId === id ? fresh : x); t = fresh;
      if (t.days && t.phase !== 'upcoming') try { mergeTripPhotos(await DB.tripPhotos([id])); await signAll(); } catch (x) { /* photos show next time */ } } }
    (await DB.memberOptions(t.dbId)).forEach(o => { if (t.options.some(x => x.id === o.id)) return; const by = keyOf(o.added_by);
      t.options.push({id:o.id, name:o.name, kind:o.kind, lat:o.lat, lon:o.lon, blurb:o.blurb || `Added by ${by === SELF ? 'you' : (user(by) || {}).n || 'a friend'}`, src:'added', by,
        ...(o.url ? {source:['Their link', o.url]} : {}), ...(o.cost ? {cost:o.cost} : {}), ...(o.area ? {where:o.area} : {})}); });
    t.knownIds = new Set(t.options.map(o => o.id));
    t.votes = {}; (await DB.votes(t.dbId)).forEach(v => (t.votes[v.option_id] = t.votes[v.option_id] || []).push(keyOf(v.user_id)));
    t.removals = {}; if (t.days) try { (await DB.removals(t.dbId)).forEach(r => (t.removals[r.item_id] = t.removals[r.item_id] || []).push(keyOf(r.requested_by))); } catch (x) { /* requests show once they load */ }
    t.mstays = {}; try { (await DB.stays(t.dbId)).forEach(r => { (t.mstays[r.stop_id] = t.mstays[r.stop_id] || {})[keyOf(r.user_id)] = r; }); } catch (x) { /* stays show once they load */ }
    t.mflights = []; try { t.mflights = await DB.flights(t.dbId); } catch (x) { /* flights show once they load */ }
    t.going = {}; if (t.days) try { (await DB.attendance(t.dbId)).forEach(a => { (t.going[a.item_id] = t.going[a.item_id] || {})[keyOf(a.user_id)] = !!a.going; }); } catch (x) { /* answers show once they load */ } } catch (x) { if (!quiet) toast('Couldn’t load that trip. Try again.'); return; }
  trip = t; loadedAt = Date.now(); if (!(await regenerate(t))) syncMajority(t); watchTrip(t);
  if (!quiet) go(view || (t.days ? 'itinerary' : 'options'));
  return t;
}
/* ---------- live group updates: friends' votes, places and itinerary changes show up without a reload ---------- */
let loadedAt = 0, watching = null, refreshTimer = 0, refreshWanted = false;
function watchTrip(t) { if (!LIVE || !DB.watchTrip || watching === t.dbId) return; watching = t.dbId;
  DB.watchTrip(t.dbId, p => { if (!p.by || p.by !== (DB.user || {}).id) queueRefresh(); }).catch(() => { watching = null; }); }
const queueRefresh = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => refreshTrip(true), 1500); };
const editing = () => !!$('dialog[open]') || !!(document.activeElement && document.activeElement.matches('input,textarea,select,[contenteditable="true"]'));
async function refreshTrip(announce) {
  const plan = TL.liveRefresh({hasTrip:!!(LIVE && trip && trip.dbId), view:location.hash.slice(1), hidden:document.hidden, editing:editing(), saving:pending.size > 0});
  refreshWanted = plan === 'later'; if (plan !== 'now') return;
  const view = location.hash.slice(1), a = document.activeElement, focusId = a && a.id, x = scrollX, y = scrollY;
  const t = await openTrip(trip.dbId, view, true); if (!t || location.hash.slice(1) !== view) return;
  (view === 'options' ? renderOptions : renderDays)(); scrollTo(x, y);
  const back = focusId && document.getElementById(focusId); if (back && back !== document.activeElement) back.focus({preventScroll:true});
  if (announce) toast('Updated with your group’s latest changes');
}
// Catch up on anything missed while the tab was in the background, and save straight away when it's being hidden or closed.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (pending.size) { clearTimeout(saveTimer); flushSaves(); } return; }
  if (refreshWanted || Date.now() - loadedAt > 30000) refreshTrip(refreshWanted);
});
addEventListener('pagehide', () => { if (pending.size) { clearTimeout(saveTimer); flushSaves(); } });
document.addEventListener('focusout', () => { if (refreshWanted) setTimeout(() => refreshWanted && refreshTrip(true), 400); });
document.addEventListener('click', e => { const b = e.target.closest('[data-trip]'); if (b && LIVE) openTrip(b.dataset.trip); });
async function liveVote(optionId, on) { try { await DB.vote(trip.dbId, optionId, on); } catch (x) { toast('Your vote didn’t save. Try again.'); const v = trip.votes[optionId] || [], i = v.indexOf(SELF); on ? i > -1 && v.splice(i,1) : v.push(SELF); renderOptions(); } }
async function liveSaveTrip(t) {
  if (t.dbId && !t.isOwner) return;
  const row = tripRow(t);
  const r = t.dbId ? await DB.updateTrip(t.dbId, row) : await DB.insertTrip(row);
  if (!t.dbId) { Object.assign(t, {dbId:r.id, ownerId:r.owner, isOwner:true, phase:TL.tripPhase(t.start, t.nights, today), myStatus:null}); TRIPS.unshift(t); }
  const ids = t.friends.filter(f => f.h && f.st === 'pending').map(f => idOf(f.h)).filter(Boolean);
  await DB.invite(t.dbId, ids);
}
const pending = new Map(); let saveTimer = 0;
async function syncMemberOptions(t) { const known = t.knownIds = t.knownIds || new Set(), fresh = t.options.filter(o => !known.has(o.id) && !o.extra); if (!fresh.length) return;
  const rows = fresh.map((o, i) => { const city = TL.stopOf(o) || t.city.id; if (!/^[a-z]{2,20}-\d{1,20}$/.test(o.id)) { const old = o.id; o.id = `${city}-${Date.now()}${i}`; if (t.votes[old]) { t.votes[o.id] = t.votes[old]; delete t.votes[old]; } }
    known.add(o.id); return {id:o.id, name:String(o.name).slice(0, 80), kind:o.kind, lat:o.lat, lon:o.lon, blurb:String(o.blurb || '').slice(0, 120), url:o.source && /^https:\/\//.test(o.source[1]) ? o.source[1] : null, cost:o.cost || null, area:o.where || null}; });
  try { await DB.addMemberOptions(t.dbId, rows); } catch (x) { rows.forEach(r => known.delete(r.id)); toast('Your new places didn’t save. Try again.'); } }
function queueSave(t) { if (t && t.dbId && !t.isOwner) { syncMemberOptions(t); return; } if (!t || !t.dbId || !t.isOwner) return; pending.set(t.dbId, t); clearTimeout(saveTimer); saveTimer = setTimeout(flushSaves, 700); }
async function flushSaves() { const list = [...pending.values()]; pending.clear();
  for (const t of list) { try { await DB.updateTrip(t.dbId, {start_date:t.start, nights:t.nights, stops:t.stops.map(s => ({id:s.id, nights:s.nights})), days:TL.packDays(t.days), options:packOpts(t.options), prefs:tripRow(t).prefs, mode:t.mode, max_km:t.maxKm, saved:!!t.saved}); } catch (x) { toast('Some changes didn’t save. Check your connection.'); } }
  if (refreshWanted) refreshTrip(true); }
async function saveNow(t) { if (t) { pending.set(t.dbId, t); clearTimeout(saveTimer); await flushSaves(); } }
const tripOfItem = x => TRIPS.find(t => (t.days || []).some(d => d.includes(x))) || trip;
async function liveRegister(t) {
  await saveNow(t); t.phase = TL.tripPhase(t.start, t.nights, today); rebuildDerived();
  const r = TL.prune(ITS.map(e => ({id:e.id, saved:e.saved})));
  deletedNote = '';
  if (r.removed.length) { const gone = TRIPS.filter(x => r.removed.some(y => y.id === x.dbId));
    try { await DB.remove(gone.flatMap(x => (x.days || []).flat().flatMap(i => (i.photos || []).map(p => p.path)))); await DB.deleteTrips(gone.map(x => x.dbId)); } catch (x) { return; }
    deletedNote = `${gone.map(x => `${x.city.name} (${tripStats(x).when})`).join(', ')} ${gone.length > 1 ? 'were' : 'was'} deleted because ${gone.length > 1 ? 'they weren’t' : 'it wasn’t'} saved.`;
    TRIPS = TRIPS.filter(x => !gone.includes(x)); rebuildDerived(); setTimeout(() => toast(deletedNote), 2800); }
}
async function liveSaveProfile(name) {
  let avatar_path = ME.avatarPath;
  if (draft.file) { avatar_path = DB.photoPath('avatar', TL.extOf(draft.file)); await DB.upload(avatar_path, draft.file); if (ME.avatarPath) DB.remove([ME.avatarPath]).catch(() => {}); }
  else if (!draft.photo && ME.avatarPath) { DB.remove([ME.avatarPath]).catch(() => {}); avatar_path = null; }
  await DB.updateProfile({display_name:name, location:$('#edLoc').value.trim().slice(0,60) || null, avatar_path,
    style:{vibes:[...draft.vibes], prefs:[...draft.prefs], diet:[...draft.diet], mode:$('#edMode').value, maxKm:draft.maxKm}});
  ME.avatarPath = avatar_path;
}
async function liveFriend(a, h, n) {
  const u = USERS.find(x => x.h === h); if (!u) return;
  try {
    if (a === 'accept') { await DB.accept(u.fid); toast(`You and ${n} are now friends`); }
    if (a === 'decline' || a === 'cancel' || a === 'remove') { await DB.unfriend(u.fid); toast(a === 'remove' ? `${n} removed from friends` : a === 'cancel' ? 'Request cancelled' : 'Request declined'); }
    if (a === 'add') { await DB.request(u.id); $('#frRes').innerHTML = ''; $('#frQ').value = ''; toast(`Request sent to @${h}`); }
  } catch (x) { toast('That didn’t work. Try again.'); }
  await loadAll().catch(() => {});
  if (a === 'add' && FR.friends.includes(h)) toast(`${n} accepted. You’re now friends`);
  $('#friends').classList.contains('on') ? renderFriendsPage() : renderHome();
}
/* auth */
$$('#auth [role=tab]').forEach((tab, i, all) => { tab.onclick = () => { all.forEach(x => { const on = x === tab; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; $('#' + x.getAttribute('aria-controls')).hidden = !on; }); $('#f-new').hidden = true; tab.focus(); };
  tab.onkeydown = e => { const d = {ArrowRight:1,ArrowLeft:-1}[e.key]; if (d) all[(i+d+all.length)%all.length].click(); }; });
const busy = (f, on) => f.querySelectorAll('button').forEach(b => b.disabled = on);
$('#f-in').addEventListener('submit', async e => { e.preventDefault(); const f = e.target, err = $('#inErr'); err.textContent = '';
  const email = $('#inEmail').value.trim(), pass = $('#inPass').value;
  if (!email || !pass) { err.textContent = 'Enter your email and password.'; return; }
  busy(f, true); try { await DB.signIn(email, pass); } catch (x) { err.textContent = /confirm/i.test(x.message) ? 'Please confirm your email first. Check your inbox.' : 'That email and password don’t match.'; } busy(f, false); });
$('#forgot').onclick = async () => { const email = $('#inEmail').value.trim(), err = $('#inErr');
  if (!email) { err.textContent = 'Type your email above first.'; $('#inEmail').focus(); return; }
  try { await DB.resetPassword(email); err.textContent = ''; toast('If that email has an account, a reset link is on its way'); } catch (x) { err.textContent = 'Couldn’t send the email. Try again in a minute.'; } };
$('#f-up').addEventListener('submit', async e => { e.preventDefault(); const f = e.target, err = $('#upErr'); err.textContent = '';
  const username = $('#upUser').value.trim().toLowerCase(), display = $('#upName').value.trim(), email = $('#upEmail').value.trim(), password = $('#upPass').value;
  if (!/^[a-z0-9._]{3,20}$/.test(username)) { err.textContent = 'Usernames are 3 to 20 lowercase letters, numbers, dots or underscores.'; $('#upUser').focus(); return; }
  if (!display) { err.textContent = 'Add a display name.'; $('#upName').focus(); return; }
  if (!/^\S+@\S+\.\S+$/.test(email)) { err.textContent = 'Enter a valid email.'; $('#upEmail').focus(); return; }
  if (password.length < 8) { err.textContent = 'Use at least 8 characters for your password.'; $('#upPass').focus(); return; }
  busy(f, true);
  try { if (!(await DB.usernameFree(username))) { err.textContent = `@${username} is taken. Try another.`; busy(f, false); return; }
    const r = await DB.signUp({email, password, username, display});
    if (!r.session) { err.textContent = ''; f.reset(); $('#t-in').click(); $('#inEmail').value = email; $('#inErr').textContent = 'Check your email to confirm your account, then sign in.'; }
  } catch (x) { err.textContent = /registered/i.test(x.message) ? 'That email already has an account. Sign in instead.' : 'Couldn’t create your account. Try again.'; }
  busy(f, false); });
$('#f-new').addEventListener('submit', async e => { e.preventDefault(); const pw = $('#newPass').value;
  if (pw.length < 8) { $('#newErr').textContent = 'Use at least 8 characters.'; return; }
  try { await DB.setPassword(pw); toast('Password updated'); $('#f-new').hidden = true; go('home'); } catch (x) { $('#newErr').textContent = 'Couldn’t update your password. Try again.'; } });
document.addEventListener('click', async e => { if (!e.target.closest('#signOut')) return; await DB.signOut(); window.OFFLINE && OFFLINE.clear(localStorage); trip = null; TRIPS = []; location.hash = 'auth'; show(); });
function loadScript(src, sri) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; if (sri) { s.integrity = sri; s.crossOrigin = 'anonymous'; } s.onload = res; s.onerror = rej; document.head.append(s); }); }
const SUPA_JS = ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.1/dist/umd/supabase.js', 'sha384-2DeuFKyqIlpZfFmj+jl/+IbM3DwDM4vGKsvK0fI32E0ZDt24W33hB6pka4RAdbz2'];
async function startLive() {
  const local = !!window.TRAVELLER_CONFIG.local;
  // No signal and a saved copy of this traveller's trips: open read-only from it (offline.js), without the sign-in library.
  const snap = !local && window.OFFLINE && OFFLINE.boot(localStorage, navigator.onLine, Date.now());
  if (snap) { window.DB = OFFLINE.makeDB(snap, localStorage); OFFLINE.start(snap); OFFLINE.paint(); }
  else try { if (local) await loadScript('localdb.js'); else { await loadScript(...SUPA_JS); await loadScript('db.js'); } } catch (x) { show(); return; }
  if (!window.DB) { show(); return; }
  if (!snap && !local && window.OFFLINE) OFFLINE.record(DB, localStorage, Date.now);
  LIVE = true; $('#demoNote').textContent = local ? 'This version keeps your account and trips in this browser only. Use the full site to share plans with real friends.' : '';
  // clear demo data
  [HIST, FRPH, LOCS, STY, INFO].forEach(o => Object.keys(o).forEach(k => delete o[k])); ITS = []; LIS = null; USERS.length = 0; paintUpdates();
  FR.friends.length = FR.incoming.length = FR.sent.length = 0;
  let loaded = false;
  if (snap) { try { await loadAll(); } catch (x) { toast('Couldn’t open your saved trips.'); } if (location.hash === '#auth' || !location.hash) location.hash = 'home'; show(); return; }
  DB.onAuth(async ev => {
    if (ev === 'PASSWORD_RECOVERY') { $$('#auth form').forEach(f => f.hidden = true); $('#f-new').hidden = false; location.hash = 'auth'; return; }
    if (ev === 'SIGNED_IN' && !loaded) { loaded = true; try { await loadAll(); } catch (x) { toast('Couldn’t load your data. Refresh to try again.'); } coinCheck(); if (location.hash === '#auth' || !location.hash) location.hash = 'home'; show(); setupIfNew(); }
    if (ev === 'SIGNED_IN' || ev === 'TOKEN_REFRESHED') paintAdminLink();
    if (ev === 'SIGNED_OUT') { loaded = false; window.OFFLINE && OFFLINE.clear(localStorage); }
  });
  if (local) await DB.start();
  else if (await DB.session()) { if (!loaded) { loaded = true; try { await loadAll(); } catch (x) { toast('Couldn’t load your data. Refresh to try again.'); } coinCheck(); } }
  show(); setupIfNew();
}

paintMe(); paintUpdates();

if (window.TRAVELLER_CONFIG) startLive(); else show();
}

/* ---------- form errors: tie each .err message to its fields (WCAG 3.3.1) ---------- */
$$('form p.err[id]').forEach(p => {
  const f = p.closest('form'); if (!f) return;
  new MutationObserver(() => {
    const fields = [...f.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]),select,textarea')];
    if (!p.textContent.trim()) { fields.forEach(x => x.removeAttribute('aria-invalid')); return; }
    let bad = fields.filter(x => !x.checkValidity()); if (!bad.length) bad = fields.filter(x => x.type !== 'search');
    bad.forEach(x => { x.setAttribute('aria-invalid', 'true'); const ids = new Set((x.getAttribute('aria-describedby') || '').split(' ').filter(Boolean)); ids.add(p.id); x.setAttribute('aria-describedby', [...ids].join(' ')); });
    if (bad[0] && (!f.contains(document.activeElement) || document.activeElement.matches('button'))) bad[0].focus();
  }).observe(p, { childList: true, characterData: true, subtree: true });
});
