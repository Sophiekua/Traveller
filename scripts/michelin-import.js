// Reads one city's Michelin Guide award lists and prints rows for public.places awards.
// Usage: node scripts/michelin-import.js <guide path, e.g. en/gb/greater-london> <locality, e.g. London> [slug ...]
// Only the restaurant name, award and guide link are taken (facts); no text or photos are copied.
// A page also lists recommended restaurants from other countries, so a card only counts when its locality matches.
const { execFileSync } = require('node:child_process');
// curl, not fetch: it honours the HTTPS proxy settings of the machine.
const get = url => { try { return execFileSync('curl', ['-sfL', '-m', '40', url], { encoding: 'utf8', maxBuffer: 1 << 26 }); } catch (e) { return null; } };
const LISTS = ['3-stars-michelin', '2-stars-michelin', '1-star-michelin', 'bib-gourmand'];
const decode = s => s.replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"');
const key = n => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 80);
function parse(html, locality) {
  const out = [];
  for (const card of html.split(/(?=<div class="card__menu )/).slice(1)) {
    const name = (card.match(/data-restaurant-name="([^"]+)"/) || [])[1], loc = (card.match(/card__menu-footer--score pl-text">\s*([^<]+?)\s*</) || [])[1];
    const href = (card.match(/href="(\/en\/[^"{]*)"/) || [])[1];
    if (!name || !loc || !href || !loc.toLowerCase().startsWith(locality.toLowerCase() + ',')) continue;
    const stars = (card.match(/michelin-star[^"]*\.svg" class="michelin-award"/g) || []).length;
    const bib = /MICHELINguide-symboleBibendum[^"]*\.svg" class="michelin-award"/.test(card);
    const award = stars ? 'michelin-' + Math.min(stars, 3) : bib ? 'bib' : null;
    if (award) out.push({ name: decode(name), name_key: key(decode(name)), award, url: 'https://guide.michelin.com' + decode(href) });
  }
  return out;
}
function main(path, locality, slugs) {
  const rows = new Map();
  for (const slug of slugs.length ? slugs : LISTS) {
    for (let page = 1; page <= 30; page++) {
      const html = get(`https://guide.michelin.com/${path}/restaurants/${slug}${page > 1 ? '/page/' + page : ''}`);
      if (!html) break;
      const before = rows.size;
      for (const f of parse(html, locality)) if (f.name_key && !rows.has(f.name_key)) rows.set(f.name_key, f);
      if (rows.size === before) break;
    }
  }
  process.stdout.write(JSON.stringify([...rows.values()], null, 1));
}
// SQL for public.michelin_awards: node scripts/michelin-import.js --sql <city_id> < rows.json
function toSql(city, rows) {
  const q = v => "'" + String(v).replace(/'/g, "''") + "'";
  return `insert into public.michelin_awards (city_id, name_key, name, award, url) values\n` + rows.map(r => `  (${q(city)}, ${q(r.name_key)}, ${q(r.name)}, ${q(r.award)}, ${q(r.url)})`).join(',\n') +
    `\non conflict (city_id, name_key) do update set name = excluded.name, award = excluded.award, url = excluded.url, updated_at = now();\n`;
}
if (process.argv[2] === '--sql') { let d = ''; process.stdin.on('data', c => d += c).on('end', () => process.stdout.write(toSql(process.argv[3], JSON.parse(d)))); }
else if (require.main === module) main(process.argv[2], process.argv[3], process.argv.slice(4));
module.exports = { parse, key, toSql };
