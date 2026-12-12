// /api/plus: every Traveller Plus route in one Vercel function (the Hobby plan allows 12 per deployment).
//   GET                          the price (checkout.js)
//   POST ?do=checkout            start Stripe Checkout (checkout.js)
//   POST ?do=portal              open Stripe's customer portal (billing-portal.js)
//   POST ?do=curate              Claude ranks map picks and adds extras (claude-plus.js, Plus members)
//   POST ?do=refine              Claude rearranges an itinerary (claude-plus.js, Plus members)
//   POST ?do=suggest             Claude suggests extra places beside a finished itinerary (claude-plus.js, Plus members)
//   POST ?do=analyse             Claude turns an uploaded list into place cards (claude-plus.js, Plus members)
//   POST ?do=prices              restaurant prices: shared cache, then Google Maps within the monthly cap (claude-plus.js)
//   POST ?do=audit               admin only: fill in opening hours and fix locations from Google, in small checked batches (places-audit.js)
//   POST with Stripe-Signature   Stripe's webhook (stripe-webhook.js), which needs the raw body
const C = require('./checkout.js'), B = require('./billing-portal.js'), W = require('./stripe-webhook.js'), AI = require('./claude-plus.js'), AU = require('./places-audit.js');

// Run a (req, res) handler inside a web-standard function.
async function run(handler, request, env) {
  const out = { code: 200, headers: {}, body: null };
  const res = { setHeader(k, v) { out.headers[k] = v; }, status(c) { out.code = c; return res; }, json(b) { out.body = b; return res; } };
  let body = null;
  if (request.method === 'POST') { const raw = await request.text(); if (raw.length > 200000) return new Response('{"error":"Too big"}', { status: 413, headers: { 'Content-Type': 'application/json' } }); try { body = raw ? JSON.parse(raw) : null; } catch (e) { body = null; } }
  await handler({ method: request.method, headers: Object.fromEntries(request.headers), body }, res, env);
  return new Response(JSON.stringify(out.body), { status: out.code, headers: { 'Cache-Control': 'no-store', ...out.headers, 'Content-Type': 'application/json' } });
}

async function plus(request, env = process.env) {
  const what = new URL(request.url).searchParams.get('do');
  if (request.method === 'POST' && request.headers.has('stripe-signature')) return W.webHandler(request, env);
  if (request.method === 'GET') return run(C.handler, request, env);
  if (request.method === 'POST' && what === 'checkout') return run(C.handler, request, env);
  if (request.method === 'POST' && what === 'portal') return run(B.handler, request, env);
  if (request.method === 'POST' && what === 'curate') return run(AI.curate, request, env);
  if (request.method === 'POST' && what === 'refine') return run(AI.refine, request, env);
  if (request.method === 'POST' && what === 'suggest') return run(AI.suggest, request, env);
  if (request.method === 'POST' && what === 'prices') return run(AI.prices, request, env);
  if (request.method === 'POST' && what === 'analyse') return run(AI.analyse, request, env);
  if (request.method === 'POST' && what === 'audit') return run(AU, request, env);
  return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

module.exports = { plus };
