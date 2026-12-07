// Shared helpers for Stripe (payments for Traveller Plus) and the Supabase calls around it.
// STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET live only in the server's environment.
const crypto = require('crypto');
const { dbKey } = require('./sign.js');
const SUPA = 'https://chlaswugctpwtstygsnz.supabase.co', ANON = 'sb_publishable_IdCQoMrlOFqgMznw8Ty4zw_l5W0ytaT';
const SITE = 'https://traveller-rust.vercel.app';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = ['incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'canceled', 'unpaid', 'paused'];

// Stripe's form encoding: a[b][0][c]=d
function form(o, prefix = '', out = []) {
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, key, out); else out.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(v)));
  }
  return out.join('&');
}

async function stripe(path, env, params, idem) {
  const headers = { Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY };
  if (params) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; if (idem) headers['Idempotency-Key'] = idem; }
  const r = await fetch('https://api.stripe.com/v1/' + path, { method: params ? 'POST' : 'GET', headers, body: params ? form(params) : undefined, signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = (j && j.error) || {}, clip = v => String(v || '').replace(/sk_(test|live)_[A-Za-z0-9]+/g, 'sk_…').slice(0, 300);
    console.error('stripe', path.split('/')[0], r.status, ...[e.type, e.code, e.param, e.message].filter(Boolean).map(clip));
    throw Object.assign(new Error('stripe_failed'), { stripeStatus: r.status, code: e.code, param: e.param });
  }
  return j;
}

// Webhook signature (https://docs.stripe.com/webhooks#verify-manually): only t and v1 count; any v1 may match.
function sigOk(raw, header, secret, now = Math.floor(Date.now() / 1000), tolerance = 300) {
  if (typeof header !== 'string' || !secret) return false;
  let t = null; const v1 = [];
  for (const part of header.split(',')) { const i = part.indexOf('='); if (i < 1) continue; const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim(); if (k === 't') t = v; else if (k === 'v1') v1.push(v); }
  if (!/^\d{1,12}$/.test(t || '') || !v1.length || Math.abs(now - Number(t)) > tolerance) return false;
  const want = Buffer.from(crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex'));
  return v1.some(s => /^[0-9a-f]{64}$/.test(s) && crypto.timingSafeEqual(Buffer.from(s), want));
}

// What the database keeps about a subscription. Newer API versions moved current_period_end onto the items.
function rowOf(sub, fallbackUser) {
  if (!sub || !/^sub_[A-Za-z0-9]{1,250}$/.test(sub.id || '') || !STATUSES.includes(sub.status)) return null;
  const cust = typeof sub.customer === 'string' ? sub.customer : sub.customer && sub.customer.id;
  const u = (sub.metadata && sub.metadata.user_id) || fallbackUser;
  if (!UUID.test(u || '') || !/^cus_[A-Za-z0-9]{1,250}$/.test(cust || '')) return null;
  const item = sub.items && sub.items.data && sub.items.data[0], end = Number((item && item.current_period_end) || sub.current_period_end);
  return { u: u.toLowerCase(), cust, sub: sub.id, st: sub.status, pe: end ? new Date(end * 1000).toISOString() : null, cape: !!sub.cancel_at_period_end };
}

const bearer = req => { const a = String((req.headers && (req.headers.authorization || req.headers.Authorization)) || ''); return /^Bearer [A-Za-z0-9._-]{20,4000}$/.test(a) ? a : null; };

// Call a database function. auth: the traveller's own "Bearer …", or null to call as the server only.
async function rpc(name, args, auth) {
  const headers = { apikey: ANON, 'Content-Type': 'application/json' }; if (auth) headers.Authorization = auth;
  const r = await fetch(`${SUPA}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args || {}), signal: AbortSignal.timeout(8000) });
  if (r.status === 401 || r.status === 403) { const e = new Error('auth'); e.status = 401; throw e; }
  if (!r.ok) { console.error('rpc', name, r.status); throw new Error('db_failed'); }
  return r.json().catch(() => null);
}
async function userOf(auth) {
  if (!auth) return null;
  const r = await fetch(SUPA + '/auth/v1/user', { headers: { apikey: ANON, Authorization: auth }, signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (!r || !r.ok) return null; const u = await r.json().catch(() => null);
  return u && UUID.test(u.id || '') ? u : null;
}

// Stripe doesn't know this customer: it was made in test mode (or another account), so it can't be used with this key.
const missingCustomer = e => !!e && e.code === 'resource_missing' && e.param === 'customer';
module.exports = { missingCustomer, SITE, form, stripe, sigOk, rowOf, bearer, rpc, userOf, serverKey: env => dbKey(env.PLACES_KEY) };
