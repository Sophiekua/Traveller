// Finds the workshops, classes and tours a place runs, and saves them under the place (public.places.workshops).
// Only for activities and workshops: eating places are never looked up. Runs whenever a place enters the shared database:
// POST /api/workshops (a traveller added a place by hand) and /api/save-places (places saved from itineraries).
// Sources: the place's own website (or the one OpenStreetMap lists for it, via Geoapify, when the place has none).
// A workshop is kept only when its link is https, sits on that same website, and its page really opens, so a made-up
// or third-party link is never saved. No Claude call is made here, so it costs no Claude requests.
const { CITIES } = require('./places.js');
const { placeKey, linkCheck } = require('../logic.js');
const check = require('./check-link.js');
const S = require('./stripe.js');

const KINDS = ['activity', 'workshop'], MAX = 12, PAGES = 6, WINDOW = 3600000, LIMIT = 30, used = new Map();
const eligible = kind => KINDS.includes(kind);
const NAV = /^(home|book( now| online)?|contact( us)?|about( us)?|menu|gift( cards?| vouchers?)?|shop|classes|workshops|tours|experiences|courses|read more|learn more|more|see all|view all)$/i;
const WORKSHOP = /\b(workshops?|classes|class|courses?|lessons?|masterclass(es)?|tastings?|tours?|experiences?)\b/i, WORKSHOP_PATH = /\/(workshops?|classes|class|courses?|lessons?|experiences?|tours?|masterclass\w*)(\/|-|$)/i;
const host = u => new URL(u).hostname.toLowerCase().replace(/^www\./, '');
const decode = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&lt;|&gt;/g, '');
// A website only counts as the place's own if it isn't a listing or map page.
const ownSite = u => { const c = linkCheck(u || ''); return c.ok && !c.listing && !/(^|\.)(openstreetmap|foursquare|google|tripadvisor|wikipedia|wikidata)\./.test(c.host) ? c.host : null; };

// Class and workshop links on the page that belong to the same website.
function fromHtml(html, base) {
  const out = [], seen = new Set(); let b; try { b = new URL(base); } catch (e) { return out; }
  for (const tag of (String(html || '').match(/<a\b[^>]*\bhref\s*=\s*["'][^"']+["'][^>]*>[\s\S]*?<\/a>/gi) || []).slice(0, 400)) {
    let u; try { u = new URL(decode(/\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)[1]), b); } catch (e) { continue; }
    if (u.protocol !== 'https:' || u.username || u.password || u.port || host(u.href) !== host(b.href)) continue;
    u.hash = ''; const url = u.href, name = decode(tag.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 80);
    if (url === b.href || seen.has(url) || name.length < 2 || NAV.test(name) || /[<>]/.test(name) || url.length > 290) continue;
    if (!WORKSHOP.test(name) && !WORKSHOP_PATH.test(u.pathname)) continue;
    seen.add(url); out.push({ name, url }); if (out.length >= MAX * 2) break;
  }
  return out;
}

async function geoSite(p) {
  if (!process.env.GEOAPIFY_KEY || !isFinite(p.lat) || !isFinite(p.lon)) return null;
  const r = await fetch(`https://api.geoapify.com/v2/place-details?lat=${p.lat}&lon=${p.lon}&features=details&lang=en&apiKey=${encodeURIComponent(process.env.GEOAPIFY_KEY)}`, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) return null; return require('./details.js').fromDetails(await r.json(), p.name).website || null;
}

// {workshops, checked}: checked is false when we couldn't tell (site down, nothing to look at), so it is tried again later.
async function find(p, deps = {}) {
  if (!eligible(p && p.kind)) return { workshops: [], checked: false };
  const get = deps.fetchPage || check.fetchPage;
  let site = ownSite(p.url) ? p.url : null;
  if (!site) { try { const w = await (deps.siteOf || geoSite)(p); site = ownSite(w) ? w : null; } catch (e) { console.error('Workshop site:', e && e.message); return { workshops: [], checked: false }; } }
  if (!site) return { workshops: [], checked: true };
  let page; try { page = await get(site); } catch (e) { return { workshops: [], checked: false }; }
  if (!page || page.status !== 200) return { workshops: [], checked: false };
  const found = [];
  for (const c of fromHtml(page.body, site).slice(0, PAGES * 2)) {
    if (found.length >= Math.min(MAX, PAGES)) break;
    try { const w = await get(c.url); if (w && w.status === 200 && /html/i.test((w.headers && w.headers['content-type']) || '')) found.push(c); } catch (e) { /* link doesn't open: leave it out */ }
  }
  return { workshops: found, checked: true };
}

// Look up the given places (by name key) in one city. The database says which still need it (see place_set_workshops).
async function run(city, keys, deps = {}) {
  const rpc = deps.rpc || S.rpc, key = deps.key || S.serverKey(process.env), ks = [...new Set(keys)].filter(k => /^[a-z0-9]{1,80}$/.test(k)).slice(0, 5);
  if (!ks.length) return;
  let rows; try { rows = await rpc('places_to_check_workshops', { k: key, c: city, keys: ks }); } catch (e) { console.error('Workshops todo:', e && e.message); return; }
  if (!Array.isArray(rows)) return;
  await Promise.all(rows.slice(0, 5).map(async r => {
    try { const f = await find(r, deps); if (f.checked) await rpc('place_set_workshops', { k: key, c: city, key: r.name_key, w: f.workshops }); }
    catch (e) { console.error('Workshops:', e && e.message); }
  }));
}

const overLimit = id => { const now = Date.now(), l = (used.get(id) || []).filter(t => now - t < WINDOW); if (l.length >= LIMIT) { used.set(id, l); return true; } l.push(now); used.set(id, l); return false; };
async function handler(req, res, env = process.env, deps = {}) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'POST only' }); }
  const auth = S.bearer(req); if (!auth) return res.status(401).json({ error: 'Sign in first' });
  const b = typeof req.body === 'string' ? (() => { try { return JSON.parse(req.body); } catch (e) { return {}; } })() : req.body || {};
  const id = String(b.c || ''), name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 80), key = placeKey(name).slice(0, 80);
  if (!/^[a-z]{2,20}$/.test(id) || !Object.prototype.hasOwnProperty.call(CITIES, id) || name.length < 2 || !key) return res.status(400).json({ error: 'Send a city and the place’s name' });
  const u = await (deps.user || S.userOf)(auth); if (!u) return res.status(401).json({ error: 'Sign in first' });
  if (!env.PLACES_KEY) return res.status(503).json({ error: 'not_configured' });
  if (overLimit(u.id)) return res.status(429).json({ error: 'Try again later' });
  try { await (deps.run || run)(id, [key]); } catch (e) { console.error('Workshops:', e && e.message); }
  return res.status(200).json({ ok: true });
}

module.exports = (req, res) => handler(req, res);
Object.assign(module.exports, { handler, find, run, fromHtml, eligible });
