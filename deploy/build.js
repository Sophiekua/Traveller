// Vercel build for Git deploys: copy the static site (no tests) into public/. The /api functions live in api/ at the repo root.
// sw.js gets this deploy's version, so installed apps notice the update and offer Refresh.
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'site'), out = path.join(__dirname, '..', 'public');
const version = String(process.env.VERCEL_GIT_COMMIT_SHA || Date.now().toString(36)).replace(/[^a-z0-9]/gi, '').slice(0, 12);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
const files = fs.readdirSync(src).filter(f => (/^[a-z]+\.(html|js)$/.test(f) && !f.endsWith('.test.js')) || f === 'manifest.webmanifest');
for (const f of files) fs.copyFileSync(path.join(src, f), path.join(out, f));
const sw = fs.readFileSync(path.join(src, 'sw.js'), 'utf8');
if (!sw.includes("'__VERSION__'")) throw new Error('sw.js has no version placeholder');
fs.writeFileSync(path.join(out, 'sw.js'), sw.replace("'__VERSION__'", JSON.stringify(version)));
const icons = fs.readdirSync(path.join(src, 'icons')).filter(f => /^[a-z0-9-]+\.png$/.test(f));
for (const f of icons) fs.copyFileSync(path.join(src, 'icons', f), path.join(out, 'icons', f));
console.log('Copied', files.join(', '), '+', icons.length, 'icons; app version', version);
