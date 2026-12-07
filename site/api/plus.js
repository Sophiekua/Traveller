// /api/plus: every Traveller Plus route in one Vercel function (the Hobby plan allows 12 per deployment).
//   GET                          the price (checkout.js)
//   POST ?do=checkout            start Stripe Checkout (checkout.js)
//   POST ?do=portal              open Stripe's customer portal (billing-portal.js)
//   POST with Stripe-Signature   Stripe's webhook (stripe-webhook.js), which needs the raw body
const C = require('./checkout.js'), B = require('./billing-portal.js'), W = require('./stripe-webhook.js');

// Run a (req, res) handler inside a web-standard function.
async function run(handler, request, env) {
  const out = { code: 200, headers: {}, body: null };
  const res = { setHeader(k, v) { out.headers[k] = v; }, status(c) { out.code = c; return res; }, json(b) { out.body = b; return res; } };
  await handler({ method: request.method, headers: Object.fromEntries(request.headers) }, res, env);
  return new Response(JSON.stringify(out.body), { status: out.code, headers: { 'Cache-Control': 'no-store', ...out.headers, 'Content-Type': 'application/json' } });
}

async function plus(request, env = process.env) {
  const what = new URL(request.url).searchParams.get('do');
  if (request.method === 'POST' && request.headers.has('stripe-signature')) return W.webHandler(request, env);
  if (request.method === 'GET') return run(C.handler, request, env);
  if (request.method === 'POST' && what === 'checkout') return run(C.handler, request, env);
  if (request.method === 'POST' && what === 'portal') return run(B.handler, request, env);
  return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

module.exports = { plus };
