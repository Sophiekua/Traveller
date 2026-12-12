// /api/push: alerts for the installed app (Web Push).
// GET                 the public VAPID key, so the app can subscribe a device.
// POST (signed in)    sends any new alerts. The app calls it after it notifies trip members, sends a friend request or
//                     invites someone. Who gets what comes only from the database (push_claim), never from the request.
//                     A What's new post from an admin is sent to everyone with alerts on, once each (admin.js calls this after posting).
// GET ?do=remind      Vercel's daily cron (Authorization: Bearer CRON_SECRET): the day-before trip reminders.
// VAPID_PRIVATE_KEY and CRON_SECRET live only in the server's environment.
const crypto = require('crypto');
const S = require('./stripe.js');

const PUSH_HOST = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//;
const clean = (v, n) => String(v || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const city = c => { const s = clean(c, 24).replace(/[^\p{L} -]/gu, ''); return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'your'; };

// The words on the notification. Plain text only; links stay inside the app.
function message(m) {
  if (!m || typeof m !== 'object') return null;
  const who = clean(m.who, 30) || 'Someone', c = city(m.city);
  const body = {
    picked: `${who} finished choosing places for ${c}`,
    built: `${who} made the ${c} itinerary`,
    updated: `${who} rebuilt the ${c} itinerary with new picks`,
    remove: `${who} asked to remove a stop from the ${c} itinerary`,
    left: `${who} left your ${c} trip`,
    friend: `${who} sent you a friend request`,
    invite: `${who} invited you on a trip to ${c}`,
    remind: `Your ${c} trip starts tomorrow. Have a great time!`,
  }[m.kind];
  if (m.kind === 'flight') {
    const no = /^[A-Z0-9]{2} ?\d{1,4}$/.test(m.flight || '') ? m.flight : '', to = /^[A-Z]{3}$/.test(m.to || '') ? m.to : '', at = /^([01]\d|2[0-3]):[0-5]\d$/.test(m.time || '') ? m.time : '';
    return { title: 'Traveller', body: `Your flight${no ? ' ' + no : ''}${to ? ' to ' + to : ''} leaves tomorrow${at ? ' at ' + at : ''}. Safe travels!`, tag: 'flight', url: '/#home' };
  }
  if (m.kind === 'update') return { title: 'Traveller', body: `New on Traveller: ${clean(m.title, 80) || 'there is something new to see'}`.slice(0, 120), tag: 'update', url: '/#home' };
  if (!body) return null;
  return { title: 'Traveller', body: body.slice(0, 120), tag: m.kind, url: m.kind === 'friend' ? '/#friends' : '/#home' };
}

const sameSecret = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

async function send(list, env, wp) {
  wp.setVapidDetails(env.VAPID_SUBJECT || S.SITE, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  const gone = [], jobs = [];
  for (const item of Array.isArray(list) ? list.slice(0, 200) : []) {
    const msg = message(item && item.msg); if (!msg) continue;
    const payload = JSON.stringify(msg), TTL = item.msg.kind === 'remind' || item.msg.kind === 'flight' ? 43200 : 86400;
    for (const s of (item.subs || []).slice(0, 10)) {
      if (!s || !PUSH_HOST.test(s.endpoint || '')) continue;
      jobs.push(wp.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL, urgency: 'normal', timeout: 5000 })
        .then(() => 1, e => { if (e && (e.statusCode === 404 || e.statusCode === 410)) gone.push(s.endpoint); else console.error('push', e && e.statusCode); return 0; }));
    }
  }
  const n = (await Promise.all(jobs)).reduce((a, b) => a + b, 0);
  if (gone.length) await S.rpc('push_drop', { k: S.serverKey(env), endpoints: gone }).catch(() => {});
  return n;
}

async function handler(req, res, env = process.env, wp = require('web-push')) {
  res.setHeader('Cache-Control', 'no-store');
  const ready = env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.PLACES_KEY;
  const q = req.query || {}, auth = String((req.headers && req.headers.authorization) || '');
  if (req.method === 'GET' && q.do !== 'remind') return ready ? res.status(200).json({ key: env.VAPID_PUBLIC_KEY }) : res.status(503).json({ error: 'Alerts aren’t set up yet' });
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ error: 'GET or POST only' }); }
  const remind = req.method === 'GET';
  if (remind) { if (!env.CRON_SECRET || !sameSecret(auth, 'Bearer ' + env.CRON_SECRET)) return res.status(401).json({ error: 'Not allowed' }); }
  else if (!(await S.userOf(S.bearer(req)))) return res.status(401).json({ error: 'Sign in first' });
  if (!ready) return res.status(503).json({ error: 'Alerts aren’t set up yet' });
  try {
    const list = await S.rpc('push_claim', { k: S.serverKey(env), remind });
    return res.status(200).json({ sent: await send(list, env, wp) });
  } catch (e) { console.error('push_claim', e && e.message); return res.status(502).json({ error: 'Couldn’t send alerts' }); }
}

module.exports = (req, res) => handler(req, res);
Object.assign(module.exports, { handler, message });
