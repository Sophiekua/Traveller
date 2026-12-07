// GET /api/plus: the Traveller Plus price, from Stripe (so it's set in one place, the Stripe dashboard).
// POST /api/plus?do=checkout (signed in): starts a Stripe Checkout subscription for this traveller and returns its URL.
// The traveller's id goes on the subscription's metadata, which is how the webhook knows whose plan it is.
const crypto = require('crypto');
const S = require('./stripe.js');
let price = null;

async function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_PRICE_ID || !env.PLACES_KEY) return res.status(503).json({ error: 'Payments aren’t set up yet' });
  if (req.method === 'GET') {
    try {
      if (!price || Date.now() - price.at > 600000) {
        const p = await S.stripe('prices/' + encodeURIComponent(env.STRIPE_PRICE_ID), env);
        price = { at: Date.now(), v: { amount: p.unit_amount, currency: p.currency, interval: p.recurring ? p.recurring.interval : null } };
      }
      return res.status(200).json(price.v);
    } catch (e) { return res.status(502).json({ error: 'Couldn’t load the price' }); }
  }
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ error: 'GET or POST only' }); }
  const auth = S.bearer(req), user = await S.userOf(auth);
  if (!user) return res.status(401).json({ error: 'Sign in to upgrade' });
  try {
    const plan = await S.rpc('my_plan', {}, auth);
    if (plan && plan.paid) return res.status(409).json({ error: 'You already have Traveller Plus' });
    const customer = await S.rpc('my_stripe_customer', { k: S.serverKey(env) }, auth);
    const params = who => ({
      mode: 'subscription',
      line_items: [{ price: env.STRIPE_PRICE_ID, quantity: 1 }],
      client_reference_id: user.id,
      ...(who ? { customer: who } : { customer_email: user.email || undefined }),
      subscription_data: { metadata: { user_id: user.id } },
      metadata: { user_id: user.id },
      allow_promotion_codes: 'true',
      success_url: S.SITE + '/?plus=done#profile',
      cancel_url: S.SITE + '/?plus=cancelled#profile',
    });
    let session;
    // A customer saved while Stripe was in test mode doesn't exist for the live key: start fresh with their email.
    try { session = await S.stripe('checkout/sessions', env, params(customer), crypto.randomUUID()); }
    catch (e) { if (!customer || !S.missingCustomer(e)) throw e; session = await S.stripe('checkout/sessions', env, params(null), crypto.randomUUID()); }
    if (!session || typeof session.url !== 'string' || !session.url.startsWith('https://checkout.stripe.com/')) throw new Error('no url');
    return res.status(200).json({ url: session.url });
  } catch (e) {
    if (e.status === 401) return res.status(401).json({ error: 'Sign in to upgrade' });
    return res.status(502).json({ error: 'Couldn’t start checkout. Try again in a minute.' });
  }
}

module.exports = (req, res) => handler(req, res);
Object.assign(module.exports, { handler, _reset: () => { price = null; } });
