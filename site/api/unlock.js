// Checks the AI access key for "Add your own list". The key lives only in the UNLOCK_KEY environment variable.
// A right key gets back a token (an HMAC of the key), which the page keeps and sends to stay unlocked.
const crypto = require('crypto');

const TRIES = 8, WINDOW = 10 * 60 * 1000, fails = new Map();
const sha = s => crypto.createHash('sha256').update(String(s)).digest();
const same = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
const tokenFor = key => crypto.createHmac('sha256', key).update('traveller-ai-unlock-v1').digest('hex');
const ipOf = req => String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim() || 'unknown';

function blocked(ip, now) {
  const f = fails.get(ip); if (!f) return false;
  if (now - f.at > WINDOW) { fails.delete(ip); return false; }
  return f.n >= TRIES;
}
function fail(ip, now) {
  const f = fails.get(ip); fails.set(ip, f && now - f.at <= WINDOW ? { n: f.n + 1, at: f.at } : { n: 1, at: now });
  if (fails.size > 5000) fails.clear();
}

function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'POST only' }); }
  const real = env.UNLOCK_KEY; if (!real) return res.status(503).json({ ok: false, error: 'Unlocking is not set up yet' });
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (x) { b = null; } }
  const key = b && typeof b.key === 'string' ? b.key : null, token = b && typeof b.token === 'string' ? b.token : null;
  if ((!key && !token) || (key && key.length > 100) || (token && token.length > 100)) return res.status(400).json({ ok: false, error: 'Enter your access key' });
  const ip = ipOf(req), now = Date.now();
  if (blocked(ip, now)) return res.status(429).json({ ok: false, error: 'Too many tries. Wait 10 minutes and try again.' });
  const good = tokenFor(real);
  if (key ? same(key, real) : same(token, good)) { fails.delete(ip); return res.status(200).json({ ok: true, token: good }); }
  fail(ip, now);
  return res.status(401).json({ ok: false, error: 'That key didn’t work. Check it and try again.' });
}

module.exports = (req, res) => handler(req, res);
// For other endpoints that sit behind the same key (the Claude place look-up).
const tokenOk = (token, env = process.env) => !!(env.UNLOCK_KEY && typeof token === 'string' && token.length <= 100 && same(token, tokenFor(env.UNLOCK_KEY)));
Object.assign(module.exports, { handler, tokenFor, tokenOk });
