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
  assert.deepEqual(K.pageInfo('<head><meta property="og:site_name" content="Musée du Louvre"><title>Home &amp; tickets</title></head>'), { site: 'Musée du Louvre', title: 'Home & tickets', name: 'Home & tickets' });
  assert.equal(K.pageInfo('<title>Home | Natural History Museum</title>').name, 'Natural History Museum');
  assert.deepEqual(K.pageInfo('<meta content="Roscioli" property="og:site_name">'), { site: 'Roscioli', title: '', name: 'Roscioli' });
  assert.deepEqual(K.pageInfo(''), { site: '', title: '' });
});

const page = (status, headers, body = '') => ({ status, headers, body });

test('check follows up to 3 safe redirects and judges the final page', async () => {
  const pages = { 'https://louvre.fr/': page(301, { location: 'https://www.louvre.fr/en' }), 'https://www.louvre.fr/en': page(200, { 'content-type': 'text/html' }, '<title>Louvre Museum Official Website</title>') };
  const r = await K.check('https://louvre.fr/', 'Louvre Museum', { fetchPage: async u => pages[u] });
  assert.deepEqual(r, { ok: true, url: 'https://www.louvre.fr/en', host: 'www.louvre.fr', official: true, listing: false, title: 'Louvre Museum Official Website', safe: null, name: 'Louvre Museum Official Website' });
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

test('pageInfo reads name, type, cost, area and location from schema.org data', () => {
  const html = '<title>Da Enzo | Rome</title><script type="application/ld+json">{"@context":"https://schema.org","@type":"Restaurant","name":"Da Enzo al 29","priceRange":"££","address":{"streetAddress":"Via dei Vascellari 29","addressLocality":"Roma"},"geo":{"latitude":41.888,"longitude":12.477}}</script>';
  assert.deepEqual(K.pageInfo(html), { site: '', title: 'Da Enzo | Rome', name: 'Da Enzo al 29', kind: 'food', cost: '££', where: 'Via dei Vascellari 29, Roma', lat: 41.888, lon: 12.477 });
  const ev = '<meta property="og:title" content="Pasta class"><script type="application/ld+json">[{"@graph":[{"@type":"EducationEvent","name":"Pasta making class","offers":{"price":"45","priceCurrency":"EUR"},"location":{"name":"Monti"}}]}]</script>';
  assert.deepEqual(K.pageInfo(ev), { site: '', title: '', name: 'Pasta making class', kind: 'workshop', cost: '45 EUR', where: 'Monti' });
  assert.deepEqual(K.pageInfo('<script type="application/ld+json">{bad</script><meta property="og:title" content="Pantheon">'), { site: '', title: '', name: 'Pantheon' });
});

test('check reads a place card from a link given on its own', async () => {
  const html = '<title>Da Enzo</title><script type="application/ld+json">{"@type":"Restaurant","name":"Da Enzo al 29","priceRange":"££","address":"Via dei Vascellari 29"}</script>';
  const r = await K.check('https://www.daenzoal29.com/', '', { fetchPage: async () => page(200, { 'content-type': 'text/html' }, html) });
  assert.deepEqual(r, { ok: true, url: 'https://www.daenzoal29.com/', host: 'www.daenzoal29.com', official: true, listing: false, title: 'Da Enzo', safe: null,
    name: 'Da Enzo al 29', kind: 'food', cost: '££', where: 'Via dei Vascellari 29' });
  const l = await K.check('https://www.tripadvisor.com/x', '', { fetchPage: async () => page(200, { 'content-type': 'text/html' }, '<meta property="og:title" content="Roscioli, Rome">') });
  assert.equal(l.official, false); assert.equal(l.name, 'Roscioli, Rome');
});

test('handler takes a link without a name', async () => {
  let code = 0; const res = { setHeader() {}, status(c) { code = c; return { json() {} }; } };
  await K.handler({ method: 'GET', query: { u: '' } }, res); assert.equal(code, 400);
});

test('check finds the booking page on the place’s own site', async () => {
  const html = '<title>The Weekend Workshop</title><a href="/about">About us</a><a href="/workshops/pearl">Book a class</a>';
  const r = await K.check('https://weekendworkshop.example/', 'The Weekend Workshop', { fetchPage: async () => page(200, { 'content-type': 'text/html' }, html), safeBrowse: async () => false });
  assert.equal(r.book, 'https://weekendworkshop.example/workshops/pearl');
  const none = await K.check('https://weekendworkshop.example/', 'The Weekend Workshop', { fetchPage: async () => page(200, { 'content-type': 'text/html' }, '<title>The Weekend Workshop</title>') });
  assert.equal(none.book, undefined);
});
