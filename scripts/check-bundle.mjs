// Post-build guard: a backend-connected build must never ship the question
// pool or answer keys to the browser. Fails the build if it does.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
const files = [];
const walk = (d) => readdirSync(d).forEach((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : files.push(join(d, f))));
walk(dist);

const js = files.filter((f) => f.endsWith('.js'));
const all = js.map((f) => readFileSync(f, 'utf8')).join('\n');
const local = !process.env.VITE_SUPABASE_URL && !readEnvFile().VITE_SUPABASE_URL;
// distinctive strings that only appear in the question pool
const markers = ['Eumillipes persephone', 'Isner vs. Mahut', 'Finnish Environment Institute'];
const leaked = markers.filter((m) => all.includes(m));

if (local) {
  console.log(`check-bundle: LOCAL MODE build (no Supabase configured). Question pool bundled for offline play: ${leaked.length > 0}.`);
} else if (leaked.length) {
  console.error(`check-bundle: FAILED — question data found in a backend build: ${leaked.join(', ')}`);
  process.exit(1);
} else {
  console.log('check-bundle: OK — no question data in the browser bundle.');
}

const sizes = js.map((f) => [f.replace(dist, ''), statSync(f).size]).sort((a, b) => b[1] - a[1]);
for (const [f, s] of sizes.slice(0, 8)) console.log(`  ${(s / 1024).toFixed(1).padStart(8)} KB  ${f}`);

function readEnvFile() {
  const out = {};
  for (const name of ['.env', '.env.production', '.env.local', '.env.production.local']) {
    try {
      for (const line of readFileSync(new URL(`../${name}`, import.meta.url), 'utf8').split('\n')) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
        if (m && m[2]) out[m[1]] = m[2];
      }
    } catch {
      /* missing */
    }
  }
  return out;
}
