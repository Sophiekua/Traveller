// Stripe webhook: keeps each traveller's Traveller Plus status in the database.
// Every event is checked against STRIPE_WEBHOOK_SECRET using the raw body. Events can arrive late or out of
// order, so we never trust the event's copy: we fetch the subscription's current state from Stripe and save that.
// Deployed through api/plus.mjs (a web-standard handler, which gives us the raw body).
const S = require('./stripe.js');
const SUB_EVENTS = ['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.paused', 'customer.subscription.resumed'];
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function webHandler(request, env = process.env) {
  if (request.method !== 'POST') return json(405, { error: 'POST only' });
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET || !env.PLACES_KEY) return json(503, { error: 'not_configured' });
  const raw = await request.text();
  if (raw.length > 512000 || !S.sigOk(raw, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET)) {
    console.warn('stripe-webhook: refused, signature didn’t match STRIPE_WEBHOOK_SECRET (or too old)'); return json(400, { error: 'bad signature' });
  }
  let ev; try { ev = JSON.parse(raw); } catch (e) { return json(400, { error: 'bad json' }); }
  const obj = (ev && ev.data && ev.data.object) || {};
  let subId = null, user;
  if (ev.type === 'checkout.session.completed' && obj.mode === 'subscription') { subId = obj.subscription; user = obj.client_reference_id; }
  else if (SUB_EVENTS.includes(ev.type)) subId = obj.id;
  if (typeof subId !== 'string' || !/^sub_[A-Za-z0-9]{1,250}$/.test(subId)) { console.warn('stripe-webhook: ignored', String(ev.type).slice(0, 60), String(ev.id).slice(0, 60)); return json(200, { received: true }); }
  try {
    const row = S.rowOf(await S.stripe('subscriptions/' + subId, env), user);
    if (!row) { console.error('stripe-webhook: subscription without a traveller', subId); return json(200, { received: true }); }
    await S.rpc('stripe_sync', { k: S.serverKey(env), ...row });
    console.log('stripe-webhook: saved', row.sub, row.st);
    return json(200, { received: true });
  } catch (e) { console.error('stripe-webhook:', e && e.message); return json(500, { error: 'retry' }); }
}

module.exports = { webHandler };
