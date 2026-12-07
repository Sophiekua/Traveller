// POST /api/plus?do=portal (signed in): opens Stripe's customer portal, where travellers change their card,
// see receipts or cancel Traveller Plus. The customer id is looked up as the traveller, so it's always their own.
const S = require('./stripe.js');

async function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'POST only' }); }
  if (!env.STRIPE_SECRET_KEY || !env.PLACES_KEY) return res.status(503).json({ error: 'Payments aren’t set up yet' });
  const auth = S.bearer(req);
  if (!auth) return res.status(401).json({ error: 'Sign in to manage your plan' });
  try {
    const customer = await S.rpc('my_stripe_customer', { k: S.serverKey(env) }, auth);
    if (typeof customer !== 'string' || !/^cus_[A-Za-z0-9]+$/.test(customer)) return res.status(404).json({ error: 'You don’t have a plan to manage yet' });
    const s = await S.stripe('billing_portal/sessions', env, { customer, return_url: S.SITE + '/#profile' });
    return res.status(200).json({ url: s.url });
  } catch (e) {
    if (S.missingCustomer(e)) return res.status(404).json({ error: 'That plan was made in Stripe test mode, so there’s nothing to manage. Get Traveller Plus again to start a real one.' });
    if (e.status === 401) return res.status(401).json({ error: 'Sign in to manage your plan' });
    return res.status(502).json({ error: 'Couldn’t open your plan. Try again in a minute.' });
  }
}

module.exports = (req, res) => handler(req, res);
Object.assign(module.exports, { handler });
