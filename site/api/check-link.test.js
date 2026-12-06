const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('./check-link.js');

test('isPrivateIp blocks local, private and special addresses', () => {
  ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:7f00:1']
    .forEach(ip => assert.equal(K.isPrivateIp(ip), true, ip));
  ['8.8.8.8', '172.32.0.1', '151.101.1.1', '2606:4700::1111'].forEach(ip => assert.equal(K.isPrivateIp(ip), false, ip));
});

test('safeLookup refuses hosts that point inside a network', async () => {
  const dns = addrs => (h, o, cb) => cb(null, addrs);
  const run = (addrs, opts = {}) => new Promise(r => K.safeLookup('x.com', opts, (e, a, f) => r(e ? e.message : [a, f]), dns(addrs)));
  assert.deepEqual(await run([{ address: '93.184.216.34', family: 4 }]), ['93.184.216.34', 4]);
  assert.match(await run([{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.1', family: 4 }]), /private/);
  const all = await new Promise(r => K.safeLookup('x.com', { all: true }, (e, a) => r(a), dns([{ address: '1.1.1.1', family: 4 }])));
  assert.deepEqual(all, [{ address: '1.1.1.1', family: 4 }]);
});

test('pageInfo reads the site name and title', () => {
  assert.deepEqual(K.pageInfo('<head><meta property="og:site_name" content="Musée du Louvre"><title>Home &amp; tickets</title></head>'), { site: 'Musée du Louvre', title: 'Home & tickets' });
  assert.deepEqual(K.pageInfo('<meta content="Roscioli" property="og:site_name">'), { site: 'Roscioli', title: '' });
  assert.deepEqual(K.pageInfo(''), { site: '', title: '' });
});

const page = (status, headers, body = '') => ({ status, headers, body });

test('check follows up to 3 safe redirects and judges the final page', async () => {
  const pages = { 'https://louvre.fr/': page(301, { location: 'https://www.louvre.fr/en' }), 'https://www.louvre.fr/en': page(200, { 'content-type': 'text/html' }, '<title>Louvre Museum Official Website</title>') };
  const r = await K.check('https://louvre.fr/', 'Louvre Museum', { fetchPage: async u => pages[u] });
  assert.deepEqual(r, { ok: true, url: 'https://www.louvre.fr/en', host: 'www.louvre.fr', official: true, listing: false, title: 'Louvre Museum Official Website', safe: null });
});

test('check marks a page official when its title names the place', async () => {
  const r = await K.check('https://www.ilnonnorosso.example/', 'Pasta class with Nonna Rosa', { fetchPage: async () => page(200, { 'content-type': 'text/html' }, '<title>Cook with Nonna Rosa | Rome</title>') });
  assert.equal(r.official, true);
  const r2 = await K.check('https://blog.example.com/x', 'Roscioli', { fetchPage: async () => page(200, { 'content-type': 'text/html' }, '<title>My trip</title>') });
  assert.equal(r2.official, false);
});

test('check refuses bad redirects, dead links and unsafe pages', async () => {
  const to = loc => async () => page(302, { location: loc });
  assert.match((await K.check('https://a.com/', 'A', { fetchPage: to('http://a.com/') })).reason, /https/);
  assert.match((await K.check('https://a.com/', 'A', { fetchPage: to('https://10.0.0.1/') })).reason, /IP address/);
  assert.match((await K.check('https://a.com/', 'A', { fetchPage: to('https://a.com/') })).reason, /redirects/);
  assert.match((await K.check('https://a.com/', 'A', { fetchPage: async () => page(404, {}) })).reason, /404/);
  assert.match((await K.check('https://a.com/', 'A', { fetchPage: async () => { throw new Error('Address is private'); } })).reason, /couldn’t open/);
  assert.match((await K.check('https://a.com/', 'A', { fetchPage: async () => page(200, { 'content-type': 'application/octet-stream' }) })).reason, /web page/);
  const bad = await K.check('https://a.com/', 'A', { fetchPage: async () => page(200, { 'content-type': 'text/html' }), safeBrowse: async () => true });
  assert.match(bad.reason, /unsafe/);
  const good = await K.check('https://a.com/', 'A', { fetchPage: async () => page(200, { 'content-type': 'text/html' }), safeBrowse: async () => false });
  assert.equal(good.safe, true);
});

test('handler validates input and caches answers', async () => {
  const res = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
  const r1 = res(); await K.handler({ method: 'GET', query: { u: 'http://x.com', n: 'X' } }, r1);
  assert.equal(r1.code, 200); assert.equal(r1.body.ok, false);
  const r2 = res(); await K.handler({ method: 'GET', query: { n: 'X' } }, r2);
  assert.equal(r2.code, 400);
  const r3 = res(); await K.handler({ method: 'POST', query: {} }, r3);
  assert.equal(r3.code, 405);
});
