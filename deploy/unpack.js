// Build step: join the compressed bundle parts, apply the compressed update (text patches and new files), and write the static site to public/.
const fs = require('fs'), z = require('zlib');
const parts = fs.readdirSync('.').filter(f => /^b\d\d$/.test(f)).sort().map(f => fs.readFileSync(f));
const files = JSON.parse(z.brotliDecompressSync(Buffer.concat(parts)).toString('utf8'));
const extra = fs.existsSync('x00') ? JSON.parse(z.brotliDecompressSync(fs.readFileSync('x00')).toString('utf8')) : { patches: [], files: {} };
for (const [name, from, to] of extra.patches) {
  if (files[name].split(from).length !== 2) throw new Error('Patch does not match exactly once in ' + name);
  files[name] = files[name].replace(from, () => to);
}
Object.assign(files, extra.files);
fs.mkdirSync('public', { recursive: true });
for (const [name, body] of Object.entries(files)) {
  if (!/^[a-z]+\.(html|js)$/.test(name)) throw new Error('Unexpected file ' + name);
  fs.writeFileSync('public/' + name, body);
}
console.log('Wrote', Object.keys(files).join(', '), 'with', extra.patches.length, 'patches');
