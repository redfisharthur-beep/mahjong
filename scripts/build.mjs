// Cloudflare build: static assets live in public/, worker in worker/.
// No bundling needed; just verify required files exist.
import { existsSync } from 'node:fs';
for (const f of ['public/index.html','worker/index.js','wrangler.toml']) {
  if (!existsSync(f)) { console.error('missing', f); process.exit(1); }
}
console.log('build:cf ok — assets: public/, worker: worker/index.js');
