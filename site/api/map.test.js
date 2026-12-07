const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('./map.js');

const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; }, send(b) { r.sent = b; return r; } }; return r; };
const q = o => ({ method: 'GET', query: { c: 'rome', lat: '41.895', lon: '12.48', z: '14.2', w: '480', h: '360', ...o } });
const withEnv = fn => async () => { const k = process.env.MAPBOX_TOKEN, f = global.fetch; process.env.MAPBOX_TOKEN = 'pk.secret';
  try { await fn(); } finally { global.fetch = f; if (k === undefined) delete process.env.MAPBOX_TOKEN; else process.env.MAPBOX_TOKEN = k; } };

test('map returns a cached Mapbox base map for a day, keeping the token on the server', withEnv(async () => {
  let url; global.fetch = async u => { url = u; return { ok: true, headers: { get: () => 'image/png' }, arrayBuffer: async () => new Uint8Array([137, 80, 78, 71]).buffer }; };
  const r = res(); await M(q(), r);
  assert.equal(r.code, 200); assert.equal(r.h['Content-Type'], 'image/png'); assert.match(r.h['Cache-Control'], /s-maxage=2592000/);
  assert.match(url, /\/static\/12\.48,41\.895,14\.2\/480x360@2x\?/); assert.match(url, /access_token=pk\.secret/);
  assert.equal(r.sent.length, 4);
}));

test('map refuses places far from the city, odd sizes and zooms, and says when it is not set up', withEnv(async () => {
  global.fetch = async () => { throw new Error('should not fetch'); };
  for (const bad of [{ c: 'atlantis' }, { lat: '48.85', lon: '2.35' }, { z: '30' }, { w: '5000' }, { h: 'x' }, { lat: '41.8;drop' }]) {
    const r = res(); await M(q(bad), r); assert.equal(r.code, 400, JSON.stringify(bad)); }
  const r = res(); await M({ method: 'POST', query: {} }, r); assert.equal(r.code, 405);
  delete process.env.MAPBOX_TOKEN; const n = res(); await M(q(), n); assert.equal(n.code, 503);
}));

test('map passes on an upstream failure without leaking the token', withEnv(async () => {
  global.fetch = async () => ({ ok: false, status: 401, headers: { get: () => 'application/json' } });
  const r = res(); await M(q(), r); assert.equal(r.code, 502); assert.doesNotMatch(JSON.stringify(r.body), /secret/);
}));
