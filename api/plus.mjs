// Vercel function for Traveller Plus (see site/api/plus.js). Web-standard handlers give the webhook its raw body.
import P from '../site/api/plus.js';
export async function GET(request) { return P.plus(request); }
export async function POST(request) { return P.plus(request); }
