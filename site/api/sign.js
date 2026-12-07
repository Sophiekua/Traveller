// Signs suggestions from /api/places so /api/save-places can tell them from places a browser made up.
// PLACES_KEY lives only in the server's environment. The database gets a key derived from it (dbKey), never the key itself.
const crypto = require('crypto');

// [name, kind, lat, lon, note, [source, url] | null, cost | null]: the tuple cleanPicks gives the app.
const canon = (c, p) => JSON.stringify([String(c), ...[0, 1, 2, 3, 4, 5, 6].map(i => (p[i] === undefined ? null : p[i]))]);
const placeSig = (key, c, p) => crypto.createHmac('sha256', String(key)).update(canon(c, p)).digest('hex').slice(0, 32);
function sigOk(key, c, p, sig) {
  if (!key || !Array.isArray(p) || typeof sig !== 'string' || !/^[0-9a-f]{32}$/.test(sig)) return false;
  return crypto.timingSafeEqual(Buffer.from(placeSig(key, c, p)), Buffer.from(sig));
}
const dbKey = key => crypto.createHmac('sha256', String(key)).update('traveller-db-v1').digest('hex');

module.exports = { placeSig, sigOk, dbKey };
