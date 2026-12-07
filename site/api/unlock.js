// Checks the AI access key for "Add your own list". A right key gets back a token, which the page keeps and sends to stay unlocked.
// Where the key lives: an admin sets it on the admin page, and only its scrypt hash is kept, in the database
// (read through unlock_key_hash with the server key derived from PLACES_KEY). Until an admin sets one, UNLOCK_KEY is used.
// Tokens are tied to the current key, so changing it locks everyone out of the old one.
const crypto = require('crypto');
const { dbKey } = require('./sign.js');
const SUPA = 'https://chlaswugctpwtstygsnz.supabase.co', ANON = 'sb_publishable_IdCQoMrlOFqgMznw8Ty4zw_l5W0ytaT';

const TRIES = 8, WINDOW = 10 * 60 * 1000, CACHE = 60 * 1000, fails = new Map();
const sha = s => crypto.createHash('sha256').update(String(s)).digest();
const same = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
const tokenFor = key => crypto.createHmac('sha256', key).update('traveller-ai-unlock-v1').digest('hex');
const ipOf = req => String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim() || 'unknown';

// scrypt$<salt hex>$<hash hex>
function hashKey(key) {
  const salt = crypto.randomBytes(16);
  return 'scrypt$' + salt.toString('hex') + '$' + crypto.scryptSync(String(key), salt, 64).toString('hex');
}
function verifyKey(key, stored) {
  const m = /^scrypt\$([0-9a-f]{32})\$([0-9a-f]{128})$/.exec(String(stored || '')); if (!m) return false;
  return crypto.timingSafeEqual(crypto.scryptSync(String(key), Buffer.from(m[1], 'hex'), 64), Buffer.from(m[2], 'hex'));
}

// The admin-set hash, cached for a minute. undefined: the database couldn't be reached.
let cached = null;
async function storedHash(env) {
  if (!env.PLACES_KEY) return null;
  if (cached && Date.now() - cached.at < CACHE) return cached.value;
  try {
    const r = await fetch(SUPA + '/rest/v1/rpc/unlock_key_hash', { method: 'POST', signal: AbortSignal.timeout(5000),
      headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ k: dbKey(env.PLACES_KEY) }) });
    if (r.status === 404) { cached = { at: Date.now(), value: null }; return null; } // not set up in the database yet
    if (!r.ok) { console.error('unlock_key_hash:', r.status); return undefined; }
    const v = await r.json(), value = typeof v === 'string' && v ? v : null;
    cached = { at: Date.now(), value }; return value;
  } catch (e) { console.error('unlock_key_hash:', e && e.message); return undefined; }
}

// What the current key is: { check(key), token } or null when none is set, undefined when it can't be told.
async function current(env) {
  const h = await storedHash(env);
  if (h === undefined) return undefined;
  if (h) return { check: k => verifyKey(k, h), token: crypto.createHmac('sha256', String(env.PLACES_KEY)).update('traveller-ai-unlock-v2:' + h).digest('hex') };
  if (env.UNLOCK_KEY) return { check: k => same(k, env.UNLOCK_KEY), token: tokenFor(env.UNLOCK_KEY) };
  return null;
}

function blocked(ip, now) {
  const f = fails.get(ip); if (!f) return false;
  if (now - f.at > WINDOW) { fails.delete(ip); return false; }
  return f.n >= TRIES;
}
function fail(ip, now) {
  const f = fails.get(ip); fails.set(ip, f && now - f.at <= WINDOW ? { n: f.n + 1, at: f.at } : { n: 1, at: now });
  if (fails.size > 5000) fails.clear();
}

async function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'POST only' }); }
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (x) { b = null; } }
  const key = b && typeof b.key === 'string' ? b.key : null, token = b && typeof b.token === 'string' ? b.token : null;
  if ((!key && !token) || (key && key.length > 100) || (token && token.length > 100)) return res.status(400).json({ ok: false, error: 'Enter your access key' });
  const ip = ipOf(req), now = Date.now();
  if (blocked(ip, now)) return res.status(429).json({ ok: false, error: 'Too many tries. Wait 10 minutes and try again.' });
  const cur = await current(env);
  if (!cur) return res.status(503).json({ ok: false, error: cur === null ? 'Unlocking is not set up yet' : 'Couldn’t check your key just now. Try again in a minute.' });
  if (key ? cur.check(key) : same(token, cur.token)) { fails.delete(ip); return res.status(200).json({ ok: true, token: cur.token }); }
  fail(ip, now);
  return res.status(401).json({ ok: false, error: 'That key didn’t work. Check it and try again.' });
}

module.exports = (req, res) => handler(req, res);
// For other endpoints that sit behind the same key (the Claude place look-up).
async function tokenOk(token, env = process.env) {
  if (typeof token !== 'string' || token.length > 100) return false;
  const cur = await current(env); return !!cur && same(token, cur.token);
}
const _reset = () => { cached = null; };
Object.assign(module.exports, { handler, tokenFor, tokenOk, hashKey, verifyKey, _reset });
