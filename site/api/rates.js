// GET /api/rates: today's exchange rates for £1 from the European Central Bank (via Frankfurter, free, no key).
// Cached at the edge for a day; the app keeps its rough built-in rates if this fails.
const URL_ = 'https://api.frankfurter.dev/v1/latest?base=GBP';
async function handler(req, res) {
  try {
    const r = await fetch(URL_, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error('Upstream ' + r.status);
    const j = await r.json(), rates = {};
    Object.entries((j && j.rates) || {}).forEach(([k, v]) => { if (/^[A-Z]{3}$/.test(k) && typeof v === 'number' && isFinite(v) && v > 0 && k !== 'XXX') rates[k] = v; });
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=86400');
    return res.status(200).json({ date: /^\d{4}-\d{2}-\d{2}$/.test(j.date) ? j.date : null, rates, source: 'European Central Bank via Frankfurter' });
  } catch (e) {
    console.error('Rates:', e.message); res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'Rates unavailable' });
  }
}
module.exports = handler;
