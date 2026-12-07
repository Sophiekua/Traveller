// Vercel function. A web-standard handler gets the raw body, which Stripe's signature check needs.
import hook from '../site/api/stripe-webhook.js';
export async function POST(request) { return hook.webHandler(request); }
