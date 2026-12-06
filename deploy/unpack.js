// Build step: join the compressed bundle parts, apply each compressed update in order (text patches and new files), and write the static site to public/.
const fs = require('fs'), z = require('zlib');
const parts = fs.readdirSync('.').filter(f => /^b\d\d$/.test(f)).sort().map(f => fs.readFileSync(f));
const files = JSON.parse(z.brotliDecompressSync(Buffer.concat(parts)).toString('utf8'));
let count = 0;
for (const u of fs.readdirSync('.').filter(f => /^x\d\d$/.test(f)).sort()) {
  const extra = JSON.parse(z.brotliDecompressSync(fs.readFileSync(u)).toString('utf8'));
  for (const [name, from, to] of extra.patches) {
    if (files[name].split(from).length !== 2) throw new Error(`Patch in ${u} does not match exactly once in ${name}`);
    files[name] = files[name].replace(from, () => to); count++;
  }
  Object.assign(files, extra.files);
}
fs.mkdirSync('public', { recursive: true });
for (const [name, body] of Object.entries(files)) {
  if (!/^[a-z]+\.(html|js)$/.test(name)) throw new Error('Unexpected file ' + name);
  fs.writeFileSync('public/' + name, body);
}
console.log('Wrote', Object.keys(files).join(', '), 'with', count, 'patches');
