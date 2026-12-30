// Encrypts the site for the public repository: PASSWORD=... node lock.mjs <site dir> <out dir> [salt]
// Same password, salt and content give the same bytes, so unchanged files stay unchanged in git. The password is never written anywhere.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'; import { dirname, join } from 'node:path';
import { pbkdf2Sync, createHmac, createCipheriv, randomBytes } from 'node:crypto'; import { gzipSync } from 'node:zlib';
const [site, out, given] = process.argv.slice(2), rounds = 1000000, word = process.env.PASSWORD;
if (!word || !out) throw new Error('PASSWORD=... node lock.mjs <site dir> <out dir> [salt]');
const old = existsSync(join(out, 'index.html')) && /salt = '([^']{20,})'/.exec(readFileSync(join(out, 'index.html'), 'utf8'))?.[1];
const salt = given || old || randomBytes(16).toString('base64'), key = pbkdf2Sync(word, Buffer.from(salt, 'base64'), rounds, 32, 'sha256');
let n = 0, size = 0;
function lock(name, data) {
  const iv = createHmac('sha256', key).update(name).update('\0').update(data).digest().subarray(0, 12), c = createCipheriv('aes-256-gcm', key, iv);
  const b = Buffer.concat([iv, c.update(data), c.final(), c.getAuthTag()]), f = join(out, name + '.bin');
  mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, b); n++; size += b.length;
}
const pages = { 'index.html': 'page', 'preview.html': 'preview' }; // preview.html: proposal with profiles and nationalities
const open = /^(board\.js|people\.js|fonts\.css|fonts\/.*|flags\.webp|favicon\.ico|icon\.png|apple-touch-icon\.png)$/; // nothing private in these
for (const e of readdirSync(site, { recursive: true, withFileTypes: true })) {
  if (!e.isFile()) continue;
  const f = join(e.parentPath, e.name), name = f.slice(join(site, '/').length), data = readFileSync(f);
  if (open.test(name)) { mkdirSync(dirname(join(out, name)), { recursive: true }); writeFileSync(join(out, name), data); }
  else if (pages[name]) lock(pages[name], gzipSync(data.toString().replace(/<meta name="claude:search"[^\n]*\n/, ''), { level: 9 }));
  else lock(name, name.endsWith('.gz') ? data : gzipSync(data, { level: 9 }));
}
for (const [f, p] of Object.entries(pages)) if (existsSync(join(site, f))) writeFileSync(join(out, f), readFileSync(new URL('lock.html', import.meta.url), 'utf8').replace('SALT', salt).replace('ROUNDS', rounds).replace('PAGE', p));
console.log(n, 'files locked', (size / 1e6).toFixed(1), 'MB');
