// POST /api/admin-unlock {key}: an admin sets a new AI access key (the "higher tier" for travellers who paid).
// The key is hashed here with scrypt; the database only ever sees the hash. admin_set_unlock_hash checks the caller
// is an admin (from their own sign-in) and that the call came through this server (the key derived from PLACES_KEY).
const { dbKey } = require('./sign.js');
const U = require('./unlock.js');
const SUPA = 'https://chlaswugctpwtstygsnz.supabase.co', ANON = 'sb_publishable_IdCQoMrlOFqgMznw8Ty4zw_l5W0ytaT';

async function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'POST only' }); }
  if (!env.PLACES_KEY) return res.status(503).json({ ok: false, error: 'The server isn’t set up for this yet' });
  const auth = String((req.headers && req.headers.authorization) || '');
  if (!/^Bearer [A-Za-z0-9._-]{20,4000}$/.test(auth)) return res.status(401).json({ ok: false, error: 'Sign in again to change the key' });
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  const key = b && typeof b.key === 'string' ? b.key : '';
  if (key.length < 12 || key.length > 100) return res.status(400).json({ ok: false, error: 'Use 12 to 100 characters' });
  try {
    const r = await fetch(SUPA + '/rest/v1/rpc/admin_set_unlock_hash', { method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { apikey: ANON, Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ h: U.hashKey(key), k: dbKey(env.PLACES_KEY) }) });
    if (r.status === 401 || r.status === 403) return res.status(403).json({ ok: false, error: 'Only admins can change the key' });
    if (!r.ok) { console.error('admin_set_unlock_hash:', r.status); return res.status(502).json({ ok: false, error: 'Couldn’t save the key' }); }
    U._reset();
    return res.status(200).json({ ok: true });
  } catch (e) { console.error('admin-unlock:', e && e.message); return res.status(502).json({ ok: false, error: 'Couldn’t save the key' }); }
}

module.exports = (req, res) => handler(req, res);
Object.assign(module.exports, { handler });
