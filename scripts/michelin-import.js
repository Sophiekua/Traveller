// Reads one city's Michelin Guide award lists and prints rows for public.michelin_awards.
// Usage: node scripts/michelin-import.js <city_id> <guide path, e.g. en/gb/greater-london> > rows.json
// Only the restaurant name, award and guide link are taken (facts), never text or photos.
const LISTS = [['michelin-3', '3-stars-michelin'], ['michelin-2', '2-stars-michelin'], ['michelin-1', '1-star-michelin'], ['bib', 'bib-gourmand']];
const decode = s => s.replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&eacute;/g, 'é');
const key = n => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 80);
function parse(html) {
  const out = [];
  for (const m of html.matchAll(/data-restaurant-name="([^"]+)"[\s\S]*?href="(\/en\/restaurants\?id=[^"]+|[^"]*\/restaurant\/[^"]+)"/g)) out.push({ name: decode(m[1]), href: m[2] });
  return out;
}
async function main(city, path) {
  const rows = new Map();
  for (const [award, slug] of LISTS) {
    for (let page = 1; page <= 30; page++) {
      const r = await fetch(`https://guide.michelin.com/${path}/restaurants/${slug}${page > 1 ? '/page/' + page : ''}`);
      if (!r.ok) break;
      const found = parse(await r.text());
      const before = rows.size;
      for (const f of found) { const k = key(f.name); if (k && !rows.has(k)) rows.set(k, { city_id: city, name_key: k, name: f.name, award, url: 'https://guide.michelin.com' + (f.href.startsWith('/') ? f.href : new URL(f.href).pathname) }); }
      if (!found.length || rows.size === before) break;
    }
  }
  process.stdout.write(JSON.stringify([...rows.values()], null, 1));
}
if (require.main === module) main(process.argv[2], process.argv[3]).catch(e => { console.error(e); process.exit(1); });
module.exports = { parse, key };
