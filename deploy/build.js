// Vercel build for Git deploys: copy the static site (no tests) into public/. The /api functions live in api/ at the repo root.
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'site'), out = path.join(__dirname, '..', 'public');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const files = fs.readdirSync(src).filter(f => /^[a-z]+\.(html|js)$/.test(f) && !f.endsWith('.test.js'));
for (const f of files) fs.copyFileSync(path.join(src, f), path.join(out, f));
console.log('Copied', files.join(', '));
