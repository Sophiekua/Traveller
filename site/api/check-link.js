// GET /api/check-link?u=<https link>&n=<place name>: is a link a real, safe web page, and does it look like the place's own site?
// Safe to call with any input: https only, no IPs or private networks (checked on every connection and redirect),
// at most 3 redirects, 6 seconds, and only the first 150 KB of the page is read. With SAFE_BROWSING_KEY set,
// Google Safe Browsing is asked too. Answers are cached at the edge for a day.
const dns = require('dns'), https = require('https'), net = require('net');
const { linkCheck, kindFromSchema, findBookingLink } = require('../logic.js');

const V4_PRIVATE = [[0, 8], [10, 8], [100.64, 10], [127, 8], [169.254, 16], [172.16, 12], [192.0, 24], [192.168, 16], [198.18, 15], [224, 4], [240, 4]];
const v4num = ip => ip.split('.').reduce((a, x) => a * 256 + Number(x), 0);
const cidr = ([a, bits]) => { const [x, y = 0] = String(a).split('.').map(Number); return [v4num([x, y, 0, 0].join('.')), bits]; };
function isPrivateIp(ip) {
  ip = String(ip).toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip) || /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip);
  if (mapped) ip = mapped[2] ? [parseInt(mapped[1], 16) >> 8, parseInt(mapped[1], 16) & 255, parseInt(mapped[2], 16) >> 8, parseInt(mapped[2], 16) & 255].join('.') : mapped[1];
  if (net.isIPv4(ip)) { const n = v4num(ip); return V4_PRIVATE.map(cidr).some(([base, bits]) => Math.floor(n / 2 ** (32 - bits)) === Math.floor(base / 2 ** (32 - bits))); }
  if (!net.isIPv6(ip)) return true;
  return ip === '::' || ip === '::1' || /^(fc|fd|fe[89ab]|ff)/.test(ip) || ip.startsWith('64:ff9b:') || ip.startsWith('2001:db8:') || ip.startsWith('::');
}

// Used as the socket's DNS lookup, so the address we check is the address we connect to.
function safeLookup(host, opts, cb, lookup = dns.lookup) {
  lookup(host, { all: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!addrs.length || addrs.some(a => isPrivateIp(a.address))) return cb(new Error('Address is private'));
    return opts && opts.all ? cb(null, addrs) : cb(null, addrs[0].address, addrs[0].family);
  });
}

const fetchPage = url => new Promise((resolve, reject) => {
  const req = https.get(url, { lookup: safeLookup, timeout: 6000, headers: { 'User-Agent': 'TravellerLinkCheck/1.0', Accept: 'text/html' } }, r => {
    const page = { status: r.statusCode, headers: r.headers, body: '' };
    if (r.statusCode !== 200 || !/html/i.test(r.headers['content-type'] || '')) { r.destroy(); return resolve(page); }
    r.setEncoding('utf8');
    r.on('data', d => { page.body += d; if (page.body.length > 150000) { r.destroy(); resolve(page); } });
    r.on('end', () => resolve(page)); r.on('error', reject);
  });
  req.on('timeout', () => req.destroy(new Error('Timed out'))); req.on('error', reject);
});

async function safeBrowse(urls) {
  const key = process.env.SAFE_BROWSING_KEY;
  if (!key) return null;
  const r = await fetch('https://safebrowsing.googleapis.com/v4/threatMatches:find?key=' + encodeURIComponent(key), { method: 'POST', signal: AbortSignal.timeout(4000),
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client: { clientId: 'traveller', clientVersion: '1.0' }, threatInfo: {
      threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'], platformTypes: ['ANY_PLATFORM'],
      threatEntryTypes: ['URL'], threatEntries: urls.map(url => ({ url })) } }) });
  if (!r.ok) throw new Error('Safe Browsing ' + r.status);
  const j = await r.json();
  return !!(j.matches && j.matches.length);
}

const decode = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const clip = s => decode(String(s || '')).replace(/\s+/g, ' ').trim().slice(0, 120);
function pageInfo(html) {
  const meta = /<meta\b(?=[^>]*\bproperty=["']og:site_name["'])[^>]*\bcontent=["']([^"']*)["']/i.exec(html);
  const title = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const out = { site: clip(meta && meta[1]), title: clip(title && title[1]) }, ld = placeData(html);
  const og = /<meta\b(?=[^>]*\bproperty=["']og:title["'])[^>]*\bcontent=["']([^"']*)["']/i.exec(html);
  const name = clip((ld && ld.name) || tidyTitle(og && og[1]) || tidyTitle(out.title) || out.site).slice(0, 80);
  if (name) out.name = name;
  if (ld) Object.assign(out, ld, { name });
  return out;
}
// "Home | Natural History Museum" -> "Natural History Museum"; "Da Enzo | Rome" -> "Da Enzo".
function tidyTitle(t) { const parts = clip(t).split(/\s+[|–—·-]\s+/).filter(x => x && !/^(home|home ?page|welcome|official (web)?site)$/i.test(x)); return parts[0] || ''; }
// Structured data (schema.org JSON-LD) that many venue and event sites publish: name, type, price, address and map point.
const text = v => typeof v === 'string' || typeof v === 'number' ? clip(String(v)) : '';
function placeData(html) {
  const nodes = [];
  (html.match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || []).slice(0, 10).forEach(tag => {
    let j; try { j = JSON.parse(tag.replace(/^<script\b[^>]*>|<\/script>$/gi, '')); } catch (e) { return; }
    const walk = (x, d) => { if (!x || typeof x !== 'object' || d > 4 || nodes.length > 50) return; if (Array.isArray(x)) return x.forEach(y => walk(y, d + 1));
      nodes.push(x); if (x['@graph']) walk(x['@graph'], d + 1); };
    walk(j, 0); });
  const n = nodes.find(x => text(x.name) && kindFromSchema(x['@type'])) || nodes.find(x => text(x.name) && !/website|webpage|organization|breadcrumb|imageobject|person/i.test([].concat(x['@type'] || []).join(' ')));
  if (!n) return null;
  const o = { name: text(n.name).slice(0, 80) }, kind = kindFromSchema(n['@type']); if (kind) o.kind = kind;
  const offer = [].concat(n.offers || [])[0] || {}, cost = text(n.priceRange) || (text(offer.price) ? `${text(offer.price)} ${text(offer.priceCurrency)}`.trim() : '');
  if (cost) o.cost = cost.slice(0, 30);
  const addr = a => typeof a === 'string' ? clip(a) : a && typeof a === 'object' ? [a.streetAddress, a.addressLocality].map(text).filter(Boolean).join(', ') : '';
  const loc = n.location && typeof n.location === 'object' ? [].concat(n.location)[0] : null, where = addr(n.address) || (loc && (addr(loc.address) || text(loc.name)));
  if (where) o.where = where.slice(0, 80);
  const g = n.geo || (loc && loc.geo), lat = g && Number(g.latitude), lon = g && Number(g.longitude);
  if (g && isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon)) { o.lat = lat; o.lon = lon; }
  return o;
}

const words = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4);
const GENERIC = new Set('with from museum restaurant class classes workshop tour tours park garden market city gallery church temple official website home'.split(' '));

async function check(url, name, deps = {}) {
  const get = deps.fetchPage || fetchPage, sb = deps.safeBrowse || safeBrowse;
  let first = linkCheck(url, name);
  if (!first.ok) return first;
  let cur = String(url).trim(), page;
  for (let hop = 0; ; hop++) {
    try { page = await get(cur); } catch (e) { return { ok: false, reason: 'We couldn’t open that link. Check it works and is a public website.' }; }
    if (page.status >= 300 && page.status < 400 && page.headers.location) {
      if (hop >= 3) return { ok: false, reason: 'That link redirects too many times.' };
      let next; try { next = new URL(page.headers.location, cur).href; } catch (e) { return { ok: false, reason: 'That link redirects somewhere invalid.' }; }
      const c = linkCheck(next, name);
      if (!c.ok) return { ok: false, reason: 'That link redirects somewhere we can’t check. ' + c.reason };
      cur = next; continue;
    }
    break;
  }
  if (page.status !== 200) return { ok: false, reason: `That page didn’t open (error ${page.status}).` };
  if (!/html/i.test(page.headers['content-type'] || '')) return { ok: false, reason: 'That link isn’t a web page.' };
  let unsafe = null;
  try { unsafe = await sb([url, cur]); } catch (e) { console.error('Safe Browsing:', e.message); }
  if (unsafe) return { ok: false, reason: 'That link is flagged as unsafe. Please use a different one.' };
  const fin = linkCheck(cur, name), info = pageInfo(page.body || ''), named = words(name).filter(w => !GENERIC.has(w));
  const pageWords = new Set(words(info.site + ' ' + info.title));
  // With no name given, the page itself names the place, so it's the place's own site unless it's a listing or review site.
  const official = !fin.listing && (!String(name || '').trim() || fin.official || (named.length > 0 && named.filter(w => pageWords.has(w)).length >= Math.min(2, named.length)));
  const card = {}; ['name', 'kind', 'cost', 'where', 'lat', 'lon'].forEach(k => { if (info[k] !== undefined && info[k] !== '') card[k] = info[k]; });
  const book = findBookingLink(page.body || '', cur); if (book) card.book = book;
  return { ok: true, url: cur, host: fin.host, official, listing: fin.listing, title: info.site || info.title, safe: unsafe === false ? true : null, ...card };
}

async function handler(req, res) {
  if (req.method && req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'GET only' }); }
  const q = req.query || {}, u = String(q.u || ''), n = String(q.n || '').slice(0, 80);
  if (!u) { res.setHeader('Cache-Control', 'no-store'); return res.status(400).json({ error: 'Give a link (u), and the place name (n) if you know it' }); }
  const out = await check(u, n);
  res.setHeader('Cache-Control', out.ok ? 'public, s-maxage=86400' : 'public, s-maxage=300');
  return res.status(200).json(out);
}

module.exports = handler;
Object.assign(module.exports, { handler, isPrivateIp, safeLookup, pageInfo, check, fetchPage });
